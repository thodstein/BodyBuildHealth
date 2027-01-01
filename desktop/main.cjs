'use strict';

/**
 * Health Engine — Windows desktop (Electron) main process.
 *
 * Оболочка повторяет подход Capacitor: тот же web-билд `dist/` (офлайн-ассеты,
 * IndexedDB, OCR, 3D, WebGL), но в нативном окне Windows 10/11 x64.
 * Renderer работает в песочнице (contextIsolation + sandbox, без Node.js),
 * нативные возможности отдаёт узкий мост `window.heDesktop` (desktop/preload.cjs).
 *
 * Загрузка web-билда идёт через привилегированную схему `app://healthengine.local`
 * (secure context, без file://-протокола: иначе приложение приняло бы себя за
 * Capacitor WebView). Все нативные операции валидируют аргументы и не дают
 * renderer'у доступ к произвольным путям/URL.
 */

const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  crashReporter,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  powerMonitor,
  powerSaveBlocker,
  protocol,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { Readable } = require('node:stream');
const ipcValidators = require('./ipc-validators.cjs');
const { nextOccurrence } = require('./schedule.cjs');
const {
  loadEntries: loadReminderEntries,
  saveEntries: saveReminderEntries,
  planRestore: planReminderRestore,
} = require('./reminder-store.cjs');
const {
  parseFireReminderArg,
  isReminderLateDue,
  shouldIgnoreDuplicateFire,
  syncReminderTasks,
  unregisterAllReminderTasks,
  defaultShouldRunTaskScheduler,
  planRestoreReminderScheduler,
} = require('./reminder-tasks.cjs');
const reminderSyncLog = require('./reminder-sync-log.cjs');
const notificationActions = require('./notification-actions.cjs');
const windowsShell = require('./windows-shell.cjs');
const { createDiagnosticsLog, buildDiagnosticsBundle, listCrashDumps } = require('./diagnostics-log.cjs');
const updater = require('./updater.cjs');
const updateHistory = require('./update-history.cjs');
const speechCaps = require('./speech-caps.cjs');
const { parseDeepLinkArg, parseDeepLinkUrl } = require('./deep-links.cjs');
const {
  AUTOSTART_FLAG,
  loadSettings: loadDesktopSettingsFile,
  saveSettings: saveDesktopSettingsFile,
} = require('./desktop-settings.cjs');
const helloConsent = require('./hello-consent.cjs');

const APP_ID = 'com.healthengine.app';
const APP_NAME = 'Health Engine';
const APP_SCHEME = 'app';
const APP_HOST = 'healthengine.local';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const MAX_TIMER_DELAY = 2147483647;
const MAX_TEXT_BYTES = 512 * 1024 * 1024;
const MAX_SPEECH_WAV_BASE64 = 32 * 1024 * 1024;
const DEEP_LINK_SCHEME = 'healthengine';
const UPDATE_AUTO_DELAY_MS = 15000;
const UPDATE_RETRY_MS = 30 * 60 * 1000;
const REMINDER_SYNC_DEBOUNCE_MS = 250;
const ROLLBACK_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const ROLLBACK_HOLD_FILE = 'update-rollback-hold.json';
const REMINDER_FAILURE_NOTIFY_THRESHOLD = 3;
const CONTENT_WINDOW_STATE_FILE = 'content-window-state.json';
const MAX_PRINT_HTML_BYTES = 20 * 1024 * 1024;
// Глобальный хоткей Quick Capture (W5-22): регистрируется main-процессом
// только при включённой настройке quickCaptureHotkey (desktop-settings.json).
const QUICK_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+Space';
// Allowlist команд нативного меню/трея → renderer (`he:desktop-command`, W5-25).
const DESKTOP_COMMAND_IDS = new Set(['new-tab', 'close-tab', 'reopen-tab', 'split-toggle', 'quick-capture', 'palette']);
// Мультиокно (W5-52): вторичные окна открывают разрешённый маршрут вкладки.
const MAX_CONTENT_WINDOWS = 5;
const WINDOW_ROUTE_TABS = new Set([
  'home',
  'training',
  'nutrition',
  'labs',
  'risks',
  'pharma',
  'support',
  'profile',
  'notes',
  'calendar',
  'journal',
  'coach',
  'articles',
  'marketplace',
  'health',
  'start',
]);
const WINDOW_ROUTE_SUBTAB_MAX = 120;
const WINDOW_ROUTE_TITLE_MAX = 80;
// Синтетические id для «Отложить 10 мин»: 2e9..2^31-1 (не пересекаются с id
// напоминаний приложения 4xxx/6xxxxx/7xxxxx).
const SNOOZE_ID_BASE = 2000000000;
const SNOOZE_ID_LIMIT = 2147483647 - SNOOZE_ID_BASE;
const FIRED_REMINDER_CACHE_MAX = 50;

// Отдельная userData-папка для e2e-смоука (не трогает данные пользователя).
if (process.env.HE_DESKTOP_USER_DATA) {
  try {
    app.setPath('userData', path.resolve(process.env.HE_DESKTOP_USER_DATA));
  } catch {
    /* ignore */
  }
}

app.setName(APP_NAME);
if (process.platform === 'win32') {
  try {
    app.setAppUserModelId(APP_ID);
  } catch {
    /* ignore */
  }
}

// D-18: локальный crashReporter — дампы падений main/renderer/child пишутся в
// userData/crashes, на сервер ничего не отправляется (uploadToServer:false).
try {
  const crashesDir = crashDumpsDir();
  fs.mkdirSync(crashesDir, { recursive: true });
  app.setPath('crashDumps', crashesDir);
} catch {
  /* каталог дампов недоступен — crashReporter использует путь по умолчанию */
}
try {
  crashReporter.start({
    productName: APP_NAME,
    uploadToServer: false,
    compress: true,
    globalExtra: { appVersion: app.getVersion() },
  });
} catch {
  /* crashReporter недоступен в урезанной среде — приложение работает без дампов */
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.zip': 'application/zip',
  '.traineddata': 'application/octet-stream',
  '.tflite': 'application/octet-stream',
  '.task': 'application/octet-stream',
};

// CSP (D-16): приложение локальное (app:); script-src без eval и inline-токенов —
// хэши инлайн-скриптов index.html (boot-тема/watchdog) подставляются при отдаче
// документа; connect-src — allowlist фактических хостов renderer'а (Supabase,
// Vercel food-vision/update-asset, GitHub/ungh/зеркала, OpenFoodFacts, NCBI/FDA,
// CDN OCR/MediaPipe, OpenAI). style-src 'unsafe-inline' оставлен для инлайн-стилей
// React. Для JS/CSS/JSON — строгий STATIC_ASSET_CSP (defense-in-depth при прямой
// навигации на ассет; подгрузку модулей не ограничивает).
const CONTENT_SECURITY_POLICY = ipcValidators.buildContentSecurityPolicy({
  inlineScriptHashes: [],
  connectHosts: ipcValidators.RENDERER_CONNECT_HOSTS,
  appScheme: APP_SCHEME,
});
const STATIC_ASSET_CSP = ipcValidators.STATIC_ASSET_CSP;
const STATIC_CSP_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.json', '.webmanifest']);

let mainWindow = null;
// Открытые вторичные окна-контент (W5-52); закрываются при реальном выходе.
const contentWindows = new Set();
let tray = null;
let desktopSettings = null;
let isQuitting = false;
let wakeLockBlockerId = null;
let wakeLockWanted = false;
let updateStatus = null;
let updateInstaller = null;
let updateCheckPromise = null;
let updateRestorePromise = Promise.resolve();
let updateAutoTimer = null;
let updateIntervalTimer = null;
let updateSpawned = false;
let updateInstallPromise = null;
let rollbackInstallPromise = null;
let rollbackSkippedVersion = '';
let lastTrayProgressAt = 0;
let reminderFailureNotified = false;
const firedReminderCache = new Map();
let pendingReminderFireId = null;
let reminderSyncTimer = null;
let reminderSyncRunning = false;
let reminderSyncDirty = false;
let reminderSyncRetryTimer = null;
let reminderSyncWaiters = [];
let reminderSyncFailures = 0;
let lastReminderSyncOk = null;
let remindersRestored = false;
let speechCapsPromise = null;
let pendingDeepLink = null;
let quickCaptureShortcutRegistered = false;
// Готовность renderer к приёму he:deep-link. webContents.isLoading() после
// перезагрузки страницы (reload) может остаться true — поэтому ведём
// собственный флаг по did-start-loading / did-finish-load.
let desktopRendererReady = false;
const startedFromAutostart = process.argv.includes(AUTOSTART_FLAG);
const isTestProfile = Boolean(process.env.HE_DESKTOP_USER_DATA);
const fireReminderArg = parseFireReminderArg(process.argv);
const deepLinkArg = fireReminderArg === null ? parseDeepLinkArg(process.argv) : null;

/* ------------------------------------------------------------------ */
/* app:// protocol: отдаём dist/ с MIME, Range и защитой от traversal   */
/* ------------------------------------------------------------------ */

function distDir() {
  return path.join(app.getAppPath(), 'dist');
}

function resolveBundledFile(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: 400 };
  }
  if (parsed.host !== APP_HOST) return { error: 404 };
  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch {
    return { error: 400 };
  }
  if (pathname.includes('\0')) return { error: 400 };
  const root = distDir();
  let relative = pathname.replace(/^\/+/, '');
  if (!relative) relative = 'index.html';
  const candidate = path.resolve(root, relative);
  const safePrefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (candidate !== root && !candidate.startsWith(safePrefix)) return { error: 403 };

  try {
    const stat = fs.statSync(candidate);
    if (stat.isFile()) return { file: candidate, size: stat.size, mtimeMs: stat.mtimeMs };
    if (stat.isDirectory()) {
      const indexFile = path.join(candidate, 'index.html');
      const indexStat = fs.statSync(indexFile);
      if (indexStat.isFile()) return { file: indexFile, size: indexStat.size, mtimeMs: indexStat.mtimeMs };
    }
  } catch {
    /* ниже — SPA-фолбэк/404 */
  }
  const hasExtension = path.extname(relative) !== '';
  if (!hasExtension) {
    const indexFile = path.join(root, 'index.html');
    try {
      const stat = fs.statSync(indexFile);
      if (stat.isFile()) return { file: indexFile, size: stat.size, mtimeMs: stat.mtimeMs, spa: true };
    } catch {
      /* ignore */
    }
  }
  return { error: 404 };
}

function parseRange(rangeHeader, size) {
  if (!rangeHeader || !/^bytes=/.test(rangeHeader)) return null;
  const spec = rangeHeader
    .replace(/^bytes=/, '')
    .split(',')[0]
    .trim();
  const [startRaw, endRaw] = spec.split('-');
  let start;
  let end;
  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    end = endRaw === '' ? size - 1 : Number(endRaw);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || start >= size || end < start) return null;
  return { start, end: Math.min(end, size - 1) };
}

let contentSecurityPolicyCacheKey = '';

/** D-16: CSP документа с SHA-256-хэшами инлайн-скриптов index.html. */
function contentSecurityPolicyForHtml(html) {
  return ipcValidators.buildContentSecurityPolicy({
    inlineScriptHashes: ipcValidators.extractInlineScriptHashes(html),
    connectHosts: ipcValidators.RENDERER_CONNECT_HOSTS,
    appScheme: APP_SCHEME,
  });
}

async function serveAppProtocol(request) {
  const resolved = resolveBundledFile(request.url);
  if (resolved.error) {
    return new Response(resolved.error === 404 ? 'Not found' : 'Bad request', {
      status: resolved.error,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const { file, size, mtimeMs = 0 } = resolved;
  const ext = path.extname(file).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const headers = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
  };
  if (ext === '.html') {
    const cacheKey = `${file}:${size}:${mtimeMs}`;
    if (cacheKey !== contentSecurityPolicyCacheKey) {
      try {
        CONTENT_SECURITY_POLICY = contentSecurityPolicyForHtml(fs.readFileSync(file, 'utf8'));
        contentSecurityPolicyCacheKey = cacheKey;
      } catch {
        /* не удалось прочитать документ — остаётся базовая политика без хэшей */
      }
    }
    headers['content-security-policy'] = CONTENT_SECURITY_POLICY;
  } else if (STATIC_CSP_EXTENSIONS.has(ext)) {
    headers['content-security-policy'] = STATIC_ASSET_CSP;
  }

  const rangeHeader = request.headers.get('range');
  const range = rangeHeader ? parseRange(rangeHeader, size) : null;
  if (rangeHeader && !range) {
    return new Response('Range Not Satisfiable', {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${size}` },
    });
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  headers['content-length'] = String(Math.max(0, end - start + 1));
  if (range) headers['content-range'] = `bytes ${start}-${end}/${size}`;

  if (request.method === 'HEAD') {
    return new Response(null, { status: range ? 206 : 200, headers });
  }
  const stream = fs.createReadStream(file, { start, end });
  return new Response(Readable.toWeb(stream), { status: range ? 206 : 200, headers });
}

/* ------------------------------------------------------------------ */
/* Вспомогательные функции                                             */
/* ------------------------------------------------------------------ */

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function safeFileName(name, fallback = 'file.txt') {
  return ipcValidators.safeFileName(name, fallback);
}

function backupFileName(name) {
  return ipcValidators.backupFileName(name);
}

function saveDialogFilters(fileName) {
  const ext = path.extname(fileName).toLowerCase().replace(/^\./, '');
  const labels = {
    txt: 'Текст',
    json: 'JSON',
    csv: 'CSV',
    html: 'HTML',
    htm: 'HTML',
    ics: 'Календарь iCalendar',
    xlsx: 'Excel',
    xls: 'Excel',
    pdf: 'PDF',
    png: 'PNG-изображение',
    jpg: 'JPEG-изображение',
    jpeg: 'JPEG-изображение',
    webp: 'WebP-изображение',
    zip: 'ZIP-архив',
    tc: 'Файл',
  };
  const filters = [];
  if (ext) filters.push({ name: labels[ext] || ext.toUpperCase(), extensions: [ext] });
  filters.push({ name: 'Все файлы', extensions: ['*'] });
  return filters;
}

function iconPath() {
  const candidates = [
    path.join(app.getAppPath(), 'desktop', 'build', 'icon.png'),
    path.join(__dirname, 'build', 'icon.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/* ------------------------------------------------------------------ */
/* Настройки оболочки, трей и автозапуск                               */
/* ------------------------------------------------------------------ */

function desktopSettingsPath() {
  return path.join(app.getPath('userData'), 'desktop-settings.json');
}

function remindersStorePath() {
  return path.join(app.getPath('userData'), 'scheduled-notifications.json');
}

function getDesktopSettings() {
  if (!desktopSettings) desktopSettings = loadDesktopSettingsFile(desktopSettingsPath());
  return desktopSettings;
}

function applyLoginItemSettings(settings) {
  // В тестовом профиле (HE_DESKTOP_USER_DATA) и dev не трогаем реестр автозапуска.
  if (isTestProfile || !app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.startAtLogin === true,
      path: process.execPath,
      args: settings.startAtLogin === true ? [AUTOSTART_FLAG] : [],
    });
  } catch {
    /* ignore */
  }
}

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const isRu = (app.getLocale() || '').toLowerCase().startsWith('ru');
  const t = (ru, en) => (isRu ? ru : en);
  const settings = getDesktopSettings();
  const phase = updateStatus ? updateStatus.phase : 'idle';
  const updVersion = updateStatus && updateStatus.latestVersion ? updateStatus.latestVersion : '';
  let updateLabel = t('Проверить обновления', 'Check for updates');
  let updateClick = () => {
    void runUpdateCheck({ manual: true });
  };
  if (phase === 'ready' && updVersion) {
    updateLabel = t(`Перезапустить и обновить ${updVersion}`, `Restart and update to ${updVersion}`);
    updateClick = () => {
      void installUpdateNow({ restart: true }).then((res) => {
        if (res && res.ok === false) {
          showNotification(APP_NAME, res.error || t('Не удалось установить обновление', 'Could not install update'));
        }
      });
    };
  } else if (phase === 'downloading' || phase === 'verifying' || phase === 'installing') {
    const pct = Math.round((Number(updateStatus.percent) || 0) * 100);
    updateLabel =
      phase === 'verifying'
        ? t(`Проверка обновления ${updVersion}…`, `Verifying update ${updVersion}…`)
        : phase === 'installing'
          ? t(`Установка обновления ${updVersion}…`, `Installing update ${updVersion}…`)
          : t(`Скачивание обновления ${updVersion}… ${pct}%`, `Downloading update ${updVersion}… ${pct}%`);
    updateClick = undefined;
  } else if (phase === 'checking') {
    updateLabel = t('Проверяем обновления…', 'Checking for updates…');
    updateClick = undefined;
  }
  const updateItem = {
    label: updateLabel,
    ...(updateClick ? { click: updateClick } : { enabled: false }),
  };
  const menu = Menu.buildFromTemplate([
    {
      label: t('Открыть Health Engine', 'Open Health Engine'),
      click: focusMainWindow,
    },
    updateItem,
    {
      label: t('Заблокировать приложение', 'Lock app'),
      click: () => {
        windowsShell.broadcastToWindows(mainWindow, contentWindows, 'he:lock-now');
      },
    },
    {
      label: t('Открыть папку данных', 'Open data folder'),
      click: () => {
        shell.openPath(app.getPath('userData')).catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: t('Сворачивать в трей при закрытии', 'Close to tray'),
      type: 'checkbox',
      checked: settings.closeToTray === true,
      click: (item) => updateDesktopSettings({ closeToTray: item.checked === true }),
    },
    {
      label: t('Запускать при входе в Windows', 'Start with Windows'),
      type: 'checkbox',
      checked: settings.startAtLogin === true,
      click: (item) => updateDesktopSettings({ startAtLogin: item.checked === true }),
    },
    { type: 'separator' },
    {
      label: t('Выход', 'Exit'),
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray && !tray.isDestroyed()) return;
  const source = iconPath();
  if (!source) return;
  try {
    const image = nativeImage.createFromPath(source);
    if (image.isEmpty()) return;
    const trayImage = image.resize({ width: 16, height: 16 });
    tray = new Tray(trayImage.isEmpty() ? image : trayImage);
    tray.setToolTip(APP_NAME);
    rebuildTrayMenu();
    tray.on('click', focusMainWindow);
    tray.on('double-click', focusMainWindow);
  } catch {
    tray = null;
  }
}

function updateDesktopSettings(patch) {
  const safePatch = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  desktopSettings = saveDesktopSettingsFile(desktopSettingsPath(), safePatch);
  if (typeof safePatch.quickCaptureHotkey === 'boolean') {
    const want = safePatch.quickCaptureHotkey === true;
    if (!applyQuickCaptureShortcut(want) && want) {
      // Сочетание занято/недоступно в ОС — не сохраняем настройку включённой.
      desktopSettings = saveDesktopSettingsFile(desktopSettingsPath(), { quickCaptureHotkey: false });
    }
  }
  applyLoginItemSettings(desktopSettings);
  rebuildTrayMenu();
  return desktopSettings;
}

/** Включить/выключить глобальный хоткей Quick Capture; true — целевое состояние достигнуто. */
function applyQuickCaptureShortcut(enabled) {
  const want = enabled === true;
  if (!want) {
    try {
      if (globalShortcut.isRegistered(QUICK_CAPTURE_SHORTCUT)) globalShortcut.unregister(QUICK_CAPTURE_SHORTCUT);
    } catch {
      /* ignore */
    }
    quickCaptureShortcutRegistered = false;
    return true;
  }
  if (quickCaptureShortcutRegistered) return true;
  try {
    const registered = globalShortcut.register(QUICK_CAPTURE_SHORTCUT, () => {
      focusMainWindow();
      sendDesktopCommand('quick-capture');
    });
    quickCaptureShortcutRegistered = registered === true;
    return quickCaptureShortcutRegistered;
  } catch {
    quickCaptureShortcutRegistered = false;
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Панель задач Windows: thumbar-кнопки и overlay-значок (W5-50)       */
/* ------------------------------------------------------------------ */

const TASKBAR_ICON_SIZE = 16;
const TASKBAR_DEEP_LINK_TARGETS = new Set(['training_run', 'nutrition_add', 'notes']);
let lastTaskbarIntegrationKey = '';

/** Текущий язык оболочки (ru/en) для подписей Windows-элементов. */
function currentUiLocale() {
  const locale = String(app.getLocale() || '').toLowerCase();
  if (!locale) return 'ru';
  return locale.startsWith('ru') ? 'ru' : 'en';
}

/** Иконка 16×16 из иконки приложения для thumbar/overlay; null — иконки нет. */
function taskbarIcon() {
  try {
    const source = iconPath();
    if (!source) return null;
    const image = nativeImage.createFromPath(source);
    if (image.isEmpty()) return null;
    const resized = image.resize({ width: TASKBAR_ICON_SIZE, height: TASKBAR_ICON_SIZE });
    return resized.isEmpty() ? image : resized;
  } catch {
    return null;
  }
}

/**
 * Клик по кнопке панели задач: «Быстрый ввод» — команда renderer'а
 * (`he:desktop-command`), остальные цели — обычный deep link `healthengine://`
 * через существующий разбор/доставку. Свёрнутое/скрытое окно восстанавливает
 * focusMainWindow / handleDeepLinkUrl.
 */
function onTaskbarAction(target) {
  const action = typeof target === 'string' ? target.trim() : '';
  if (action === 'quick') {
    focusMainWindow();
    sendDesktopCommand('quick-capture');
    return;
  }
  if (TASKBAR_DEEP_LINK_TARGETS.has(action)) {
    handleDeepLinkUrl(`healthengine://open?target=${action}`, 'taskbar');
  }
}

/**
 * Применяет интеграцию с панелью задач Windows: ≤ 4 кнопки thumbar и
 * overlay-значок «обновление готово»/«ошибка обновления» (в остальных фазах
 * значок снимается). Повторный вызов с тем же окном/локалью/фазой — no-op.
 */
function updateTaskbarIntegration(win, status) {
  const targetWindow = win;
  if (!targetWindow || (typeof targetWindow.isDestroyed === 'function' && targetWindow.isDestroyed())) return false;
  const locale = currentUiLocale();
  const updateReady = Boolean(status && status.phase === 'ready');
  const updateError = Boolean(status && status.phase === 'error');
  const winId = typeof targetWindow.id === 'number' ? targetWindow.id : 0;
  const key = `${winId}:${locale}:${updateReady ? 'ready' : updateError ? 'error' : 'none'}`;
  if (key === lastTaskbarIntegrationKey) return true;

  const icon = taskbarIcon();
  const thumbarOk = windowsShell.applyThumbarButtons(targetWindow, {
    icon,
    locale,
    onClick: (target) => onTaskbarAction(target),
  });
  const overlayState = { updateReady, updateError, locale };
  const descriptor = windowsShell.overlayDescriptorForState(overlayState);
  const overlayIcons = {};
  if (descriptor.key) overlayIcons[descriptor.key] = icon;
  const overlayOk = windowsShell.applyOverlayIcon(targetWindow, overlayState, overlayIcons);
  // На win32 не кэшируем неудачное применение thumbar (окно могло быть ещё не
  // готово): следующий вызов (did-finish-load/смена статуса) повторит попытку.
  if (process.platform !== 'win32' || thumbarOk) lastTaskbarIntegrationKey = key;
  return thumbarOk || overlayOk;
}

/* ------------------------------------------------------------------ */
/* Локальная диагностика Windows: JSONL-журнал и экспорт (W5-53)       */
/* ------------------------------------------------------------------ */

let diagnosticsLog = null;

function diagnosticsDir() {
  try {
    return path.join(app.getPath('userData'), 'diagnostics');
  } catch {
    return '';
  }
}

/** D-18: каталог локальных crash-дампов (userData/crashes). */
function crashDumpsDir() {
  try {
    return path.join(app.getPath('userData'), 'crashes');
  } catch {
    return '';
  }
}

/** URL webContents без исключений (уничтоженный renderer/окно). */
function safeWebContentsUrl(wc) {
  try {
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return '';
    return typeof wc.getURL === 'function' ? String(wc.getURL() || '') : '';
  } catch {
    return '';
  }
}

/**
 * Ленивая запись события в userData/diagnostics/app-YYYYMMDD.jsonl (после
 * app.ready). Ошибки ФС/инициализации не влияют на приложение; санитизация
 * секретов и лимиты — внутри diagnostics-log.cjs.
 */
function diagLog(event, data) {
  try {
    if (!app.isReady()) return false;
    if (!diagnosticsLog) {
      const dir = diagnosticsDir();
      if (!dir) return false;
      diagnosticsLog = createDiagnosticsLog({ dir, now: () => Date.now() });
    }
    return diagnosticsLog.log(event, data) === true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Автообновления Windows-версии (main-процесс, обязательно)            */
/* ------------------------------------------------------------------ */

function updatesDir() {
  return path.join(app.getPath('userData'), 'updates');
}

function updateStateStorePath() {
  return path.join(app.getPath('userData'), 'update-state.json');
}

function updateHistoryPath() {
  return path.join(app.getPath('userData'), 'update-history.json');
}

function currentVersionInstallerName() {
  return `HealthEngine-Setup-${app.getVersion()}-windows-x64.exe`;
}

/**
 * Повторы одинаковых «up-to-date»/ошибок (каждые 6 ч / 30 мин) не засоряют
 * историю: пропускаем событие, если предыдущее совпало по фазе/версии/коду.
 */
function isRepeatedUpdateEvent(event) {
  try {
    const history = updateHistory.readHistory(updateHistoryPath());
    const last = history[history.length - 1];
    if (!last) return false;
    const phase = String(event.phase || '');
    if (phase !== 'up-to-date' && phase !== 'error') return false;
    return (
      last.phase === phase &&
      String(last.latestVersion || '') === String(event.latestVersion || '') &&
      String(last.errorCode || '') === String(event.errorCode || '')
    );
  } catch {
    return false;
  }
}

/** Пишет событие в историю обновлений (userData/update-history.json); ошибки не критичны. */
function recordUpdateEvent(event) {
  try {
    if (isRepeatedUpdateEvent(event)) return;
    updateHistory.appendHistory(updateHistoryPath(), event);
  } catch {
    /* история обновлений не должна влиять на установку */
  }
}

function rollbackHoldPath() {
  return path.join(app.getPath('userData'), ROLLBACK_HOLD_FILE);
}

function readRollbackHold() {
  try {
    const saved = updater.readState(rollbackHoldPath());
    const version = saved && typeof saved.skipVersion === 'string' ? saved.skipVersion.trim().slice(0, 64) : '';
    return version && updater.parseVersion(version) ? version : '';
  } catch {
    return '';
  }
}

function writeRollbackHold(skipVersion) {
  try {
    if (!updater.parseVersion(skipVersion)) return false;
    return updater.writeState(rollbackHoldPath(), {
      version: 1,
      skipVersion: String(skipVersion),
      createdAt: Date.now(),
    });
  } catch {
    return false;
  }
}

async function clearRollbackHold() {
  rollbackSkippedVersion = '';
  try {
    await fsp.unlink(rollbackHoldPath());
  } catch {
    /* файла могло не быть */
  }
}

/** Версия из имени установщика `HealthEngine-Setup-<ver>-windows-x64.exe` или ''. */
function installerFileVersion(name) {
  const match = /^HealthEngine-Setup-(.+)-windows-x64\.exe$/i.exec(String(name || ''));
  return match ? match[1] : '';
}

/** Кандидаты-установщики в папке обновлений: [{ name, version, size, mtimeMs }]. */
async function listUpdateInstallers(dir) {
  const out = [];
  try {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry || !entry.isFile() || !updater.INSTALLER_NAME_RE.test(entry.name)) continue;
      const version = installerFileVersion(entry.name);
      if (!version || !updater.parseVersion(version)) continue;
      try {
        const st = await fsp.stat(path.join(dir, entry.name));
        out.push({ name: entry.name, version, size: st.size, mtimeMs: st.mtimeMs });
      } catch {
        /* файл мог исчезнуть */
      }
    }
  } catch {
    /* папки обновлений может не быть */
  }
  return out;
}

/**
 * Имена установщиков, которые сохраняем при уборке: текущая установленная
 * версия (копия для отката) + самая свежая предыдущая версия (≤ 30 дней и при
 * достатнем месте на диске: ≥ 2× размера файла).
 */
async function rollbackKeepNames(dir) {
  const keep = new Set([currentVersionInstallerName()]);
  const all = await listUpdateInstallers(dir);
  const now = Date.now();
  const candidates = all
    .filter((item) => updater.isNewerVersion(app.getVersion(), item.version))
    .sort((a, b) => updater.compareVersions(b.version, a.version));
  for (const item of candidates) {
    if (keep.has(item.name)) continue;
    if (now - item.mtimeMs > ROLLBACK_MAX_AGE_MS) continue;
    try {
      const space = await updater.checkDiskSpace(dir, Math.max(0, item.size) * 2);
      if (!space.ok) continue;
    } catch {
      /* нет данных о месте — копию не сохраняем */
      continue;
    }
    keep.add(item.name);
    break;
  }
  return [...keep];
}

/**
 * Копия предыдущего установщика для отката (та же политика, что у уборки).
 * D-10: кандидат без sidecar с сохранённым SHA-256/подписью не предлагается —
 * откат без ожидаемого хеша небезопасен.
 */
async function scanRollbackInstaller() {
  const dir = updatesDir();
  const all = await listUpdateInstallers(dir);
  const current = app.getVersion();
  const now = Date.now();
  const older = all
    .filter((item) => updater.isNewerVersion(current, item.version) && now - item.mtimeMs <= ROLLBACK_MAX_AGE_MS)
    .sort((a, b) => updater.compareVersions(b.version, a.version));
  for (const item of older) {
    const installerPath = path.join(dir, item.name);
    const meta = updater.readInstallerMeta(installerPath);
    if (!meta) continue;
    try {
      const space = await updater.checkDiskSpace(dir, Math.max(0, item.size) * 2);
      if (!space.ok) continue;
    } catch {
      continue;
    }
    return {
      version: item.version,
      installerName: item.name,
      path: installerPath,
      size: item.size,
      meta,
    };
  }
  return null;
}

async function getUpdateRollbackInfo() {
  const rollback = await scanRollbackInstaller();
  return {
    rollback: rollback
      ? { version: rollback.version, installerName: rollback.installerName, size: rollback.size }
      : null,
    heldVersion: rollbackSkippedVersion || '',
  };
}

function readPublicUpdateHistory(limit = updateHistory.PUBLIC_LIMIT) {
  try {
    return updateHistory.publicHistory(updateHistory.readHistory(updateHistoryPath()), { limit });
  } catch {
    return [];
  }
}

function updateFeedUrl() {
  const override = process.env.HE_DESKTOP_UPDATE_FEED;
  if (override && (isTestProfile || !app.isPackaged)) return override;
  return updater.DEFAULT_FEED_URL;
}

function allowLoopbackUpdates() {
  return isTestProfile || !app.isPackaged;
}

function updateDryRun() {
  return isTestProfile && process.env.HE_DESKTOP_UPDATE_DRY_RUN === '1';
}

function updateFetchImpl(url, init = {}) {
  const headers = {
    ...(init && typeof init.headers === 'object' ? init.headers : {}),
    'User-Agent': `HealthEngine-Desktop/${app.getVersion()}`,
  };
  return net.fetch(String(url), { ...init, headers });
}

/**
 * URL blockmap текущей (устанавливаемой) версии для дифференциальной загрузки:
 * выводится из URL нового установщика заменой версии/имени файла. Если релиз
 * текущей версии не публиковал blockmap — загрузка просто пойдёт целиком.
 */
function oldBlockmapUrlFor(release) {
  const url = release && release.installer && typeof release.installer.url === 'string' ? release.installer.url : '';
  if (!url) return '';
  const current = app.getVersion();
  const oldName = `HealthEngine-Setup-${current}-windows-x64.exe.blockmap`;
  const github =
    /^(https:\/\/github\.com\/thodstein\/BodyBuildHealth\/releases\/download\/)v[^/]+\/HealthEngine-Setup-[^/]+-windows-x64\.exe$/i.exec(
      url,
    );
  if (github) return `${github[1]}v${current}/${oldName}`;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return '';
    const base = parsed.pathname.replace(/[^/]*$/, '');
    return `${parsed.origin}${base}${oldName}`;
  } catch {
    return '';
  }
}

function baseUpdateStatus() {
  return {
    phase: 'idle',
    currentVersion: app.getVersion(),
    latestVersion: '',
    percent: 0,
    receivedBytes: 0,
    totalBytes: 0,
    error: '',
    errorCode: '',
    releaseNotes: '',
    publishedAt: '',
    checkedAt: 0,
    readyAt: 0,
    installerName: '',
    checksumVerified: false,
    signatureStatus: '',
    canRestart: false,
    mandatory: true,
  };
}

function publicUpdateStatus() {
  return updater.publicStatus(updateStatus || baseUpdateStatus());
}

function sendUpdateStatus() {
  if (!updateStatus) return;
  try {
    // D-13: статус обновления получают все окна (main + вторичные).
    windowsShell.broadcastToWindows(mainWindow, contentWindows, 'he:update-status', publicUpdateStatus());
  } catch {
    /* окно закрывается */
  }
}

function persistUpdateState(extra = {}) {
  try {
    updater.writeState(updateStateStorePath(), {
      version: 1,
      status: publicUpdateStatus(),
      installerPath: updateInstaller ? updateInstaller.path : '',
      sha256: updateInstaller ? updateInstaller.sha256 : '',
      ...extra,
    });
  } catch {
    /* состояние обновления не критично для работы приложения */
  }
}

let lastTaskbarProgressKey = '';

function setUpdateStatus(patch) {
  const prev = updateStatus || baseUpdateStatus();
  updateStatus = { ...prev, currentVersion: app.getVersion(), mandatory: true, ...patch };
  updateStatus.canRestart = updateStatus.phase === 'ready' && updateStatus.checksumVerified === true;
  // Прогресс обновления в панели задач Windows (0..1 / indeterminate / error).
  const progressKey = `${updateStatus.phase}:${Math.round((updateStatus.percent || 0) * 100)}`;
  if (progressKey !== lastTaskbarProgressKey) {
    lastTaskbarProgressKey = progressKey;
    windowsShell.applyTaskbarProgress(mainWindow, updateStatus);
  }
  sendUpdateStatus();
  updateTaskbarIntegration(mainWindow, updateStatus);
  return updateStatus;
}

function emitUpdateStatus(patch) {
  const prevPhase = updateStatus ? updateStatus.phase : '';
  const next = setUpdateStatus(patch);
  if (next.phase !== prevPhase) {
    if (
      next.phase === 'available' ||
      next.phase === 'downloading' ||
      next.phase === 'verifying' ||
      next.phase === 'ready' ||
      next.phase === 'installing' ||
      next.phase === 'up-to-date' ||
      next.phase === 'error'
    ) {
      recordUpdateEvent({
        phase: next.phase,
        fromVersion: app.getVersion(),
        latestVersion: next.latestVersion,
        errorCode: next.errorCode,
        signatureStatus: next.signatureStatus,
        installerName: next.installerName,
        bytes: next.receivedBytes || next.totalBytes,
        message: next.error,
      });
    }
    if (
      next.phase === 'ready' ||
      next.phase === 'error' ||
      next.phase === 'up-to-date' ||
      next.phase === 'downloading' ||
      next.phase === 'verifying' ||
      next.phase === 'installing'
    ) {
      lastTrayProgressAt = Date.now();
      rebuildTrayMenu();
    }
  }
  return next;
}

function updateErrorStatus(errorCode, error, latestVersion) {
  updateInstaller = null;
  diagLog('update-error', {
    errorCode: errorCode || 'unknown',
    error: cleanText(error, 400),
    latestVersion: latestVersion !== undefined ? String(latestVersion) : '',
  });
  const next = emitUpdateStatus({
    phase: 'error',
    errorCode: errorCode || 'unknown',
    error: cleanText(error, 400),
    canRestart: false,
    percent: 0,
    checkedAt: Date.now(),
    ...(latestVersion !== undefined ? { latestVersion } : {}),
  });
  persistUpdateState();
  scheduleNextAutoUpdateCheck(UPDATE_RETRY_MS);
  return next;
}

async function resolveExpectedSha256(release) {
  if (release.checksums && release.checksums.url) {
    const fetched = await updater.fetchChecksum({
      url: release.checksums.url,
      fileName: release.installer.name,
      fetchImpl: updateFetchImpl,
      allowLoopback: allowLoopbackUpdates(),
    });
    if (fetched.ok && fetched.hash) return fetched.hash;
    // Файл контрольных сумм не скачался — пробуем digest из GitHub API
    // (release.sha256), и только без него сообщаем об ошибке.
    if (!fetched.ok && !release.sha256) return { error: fetched.error };
  }
  if (release.sha256) return release.sha256;
  return { error: 'В релизе нет контрольной суммы SHA-256 для установщика' };
}

async function downloadReleaseUpdate(release) {
  if (!release || !release.installer) {
    return updateErrorStatus('feed', 'В релизе нет подходящего Windows-установщика', release?.version || '');
  }
  emitUpdateStatus({
    phase: 'downloading',
    latestVersion: release.version,
    error: '',
    errorCode: '',
    percent: 0,
    receivedBytes: 0,
    totalBytes: Number(release.installer.size) || 0,
    releaseNotes: cleanText(release.notes, 4000),
    publishedAt: cleanText(release.publishedAt, 64),
    installerName: release.installer.name,
    checksumVerified: false,
    signatureStatus: '',
    canRestart: false,
  });
  if (!updater.isAllowedInstallerUrl(release.installer.url, { allowLoopback: allowLoopbackUpdates() })) {
    return updateErrorStatus('url', 'Ссылка на установщик обновления отклонена', release.version);
  }
  const expected = await resolveExpectedSha256(release);
  if (typeof expected !== 'string') {
    return updateErrorStatus(
      'checksum-missing',
      (expected && expected.error) || 'Не удалось получить контрольную сумму установщика',
      release.version,
    );
  }
  const dir = updatesDir();
  const dest = path.join(dir, release.installer.name);
  // Папка обновлений могла ещё не существовать (свежая установка): создаём до
  // проверки места, иначе statfs по отсутствующему пути молча пропустит префлайт.
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch {
    /* ошибку создания папки вернёт сама загрузка (errorCode io) */
  }
  const expectedSize = Number(release.installer.size) || 0;
  if (expectedSize > 0) {
    const required = updater.estimateRequiredDiskBytes(expectedSize);
    const space = await updater.checkDiskSpace(dir, required);
    if (!space.ok) {
      return updateErrorStatus('disk-space', 'Недостаточно места на диске для загрузки обновления', release.version);
    }
  }
  try {
    // Во время загрузки держим только новый установщик и текущую версию (она же
    // источник блоков для дифференциальной загрузки); прочие старые копии
    // убираем — политика «текущий + предыдущий» применяется после установки.
    const keepNames = [release.installer.name, currentVersionInstallerName()];
    await updater.cleanupOldInstallers(dir, keepNames);
  } catch {
    /* уборка старых файлов не должна блокировать загрузку */
  }
  let existingInstallerPath = '';
  try {
    const currentPath = path.join(dir, currentVersionInstallerName());
    await fsp.access(currentPath);
    existingInstallerPath = currentPath;
  } catch {
    existingInstallerPath = '';
  }
  const oldBlockmapUrl = existingInstallerPath ? oldBlockmapUrlFor(release) : '';
  const newBlockmapUrl = release.blockmap && typeof release.blockmap.url === 'string' ? release.blockmap.url : '';
  const result = await updater.downloadInstaller({
    url: release.installer.url,
    destPath: dest,
    expectedSha256: expected,
    expectedSize: Number(release.installer.size) || undefined,
    allowLoopback: allowLoopbackUpdates(),
    fetchImpl: updateFetchImpl,
    existingInstallerPath,
    oldBlockmapUrl,
    newBlockmapUrl,
    onProgress: (p) => {
      if (!updateStatus || updateStatus.phase !== 'downloading') return;
      setUpdateStatus({
        percent: Number.isFinite(p?.percent) ? Math.min(1, Math.max(0, p.percent)) : 0,
        receivedBytes: Number(p?.received) || 0,
        totalBytes: Number(p?.total) || Number(release.installer.size) || 0,
      });
      const now = Date.now();
      if (now - lastTrayProgressAt >= 1000) {
        lastTrayProgressAt = now;
        rebuildTrayMenu();
      }
    },
  });
  if (!result.ok) {
    const code =
      result.errorCode === 'checksum'
        ? 'checksum'
        : result.errorCode === 'url' || result.errorCode === 'redirect'
          ? 'url'
          : result.errorCode === 'disk-space'
            ? 'disk-space'
            : result.errorCode === 'io'
              ? 'io'
              : 'download';
    return updateErrorStatus(code, result.error || 'Не удалось скачать установщик', release.version);
  }
  if (result.differential === true) {
    recordUpdateEvent({
      phase: 'info',
      fromVersion: app.getVersion(),
      latestVersion: release.version,
      installerName: release.installer.name,
      bytes: Number(result.downloadedBytes) || 0,
      message: `Дифференциальная загрузка: скачано ${Number(result.downloadedBytes) || 0} Б, скопировано ${Number(result.copiedBytes) || 0} Б из ${result.bytes} Б`,
    });
  }
  emitUpdateStatus({ phase: 'verifying', percent: 1, checksumVerified: false, signatureStatus: '' });
  const signature = await updater.verifyAuthenticode(dest);
  const publisher = updater.evaluatePublisherPolicy(signature);
  if (signature.status === 'invalid' || !publisher.allowed) {
    try {
      await fsp.unlink(dest);
    } catch {
      /* файл мог быть уже удалён */
    }
    diagLog('update-signature-rejected', {
      latestVersion: release.version,
      signatureStatus: signature.status,
      publisher: publisher.publisher,
      reason: publisher.reason,
    });
    return updateErrorStatus(
      'signature',
      signature.status === 'invalid'
        ? 'Подпись установщика повреждена или недействительна — установка отклонена'
        : 'Издатель установщика не входит в список доверенных — установка отклонена',
      release.version,
    );
  }
  updateInstaller = {
    path: dest,
    sha256: result.sha256,
    version: release.version,
    signatureStatus: signature.status,
  };
  // D-10: сохраняем ожидаемые SHA-256/подпись рядом с установщиком — откат
  // обязан перепроверить их перед запуском сохранённой копии.
  try {
    const stat = await fsp.stat(dest);
    updater.writeInstallerMeta(dest, {
      installerVersion: release.version,
      sha256: result.sha256,
      signature,
      publisher: publisher.publisher,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      verifiedAt: Date.now(),
    });
  } catch {
    /* без sidecar откат на эту копию будет недоступен (безопасный отказ) */
  }
  emitUpdateStatus({
    phase: 'ready',
    percent: 1,
    receivedBytes: result.bytes,
    totalBytes: result.bytes,
    checksumVerified: true,
    signatureStatus: signature.status,
    readyAt: Date.now(),
    canRestart: true,
    error: '',
    errorCode: '',
  });
  persistUpdateState();
  return updateStatus;
}

async function runUpdateCheck(options = {}) {
  const manual = options.manual === true;
  try {
    await updateRestorePromise;
  } catch {
    /* восстановление состояния не должно блокировать проверку */
  }
  if (!updateStatus) updateStatus = baseUpdateStatus();
  if (['downloading', 'verifying', 'ready', 'installing'].includes(updateStatus.phase)) {
    if (manual) {
      sendUpdateStatus();
      const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
      const version = updateStatus.latestVersion ? ` ${updateStatus.latestVersion}` : '';
      if (updateStatus.phase === 'ready') {
        showNotification(
          APP_NAME,
          ru
            ? `Обновление${version} готово к установке — перезапустите приложение`
            : `Update${version} is ready to install — restart the app`,
        );
      } else if (updateStatus.phase === 'installing') {
        showNotification(APP_NAME, ru ? 'Обновление устанавливается…' : 'The update is being installed…');
      } else {
        showNotification(
          APP_NAME,
          ru ? `Обновление${version} уже скачивается…` : `Update${version} is already downloading…`,
        );
      }
    }
    return updateStatus;
  }
  if (updateCheckPromise) {
    if (!manual) return updateCheckPromise;
    const inFlight = await updateCheckPromise.catch(() => updateStatus);
    if (inFlight && (inFlight.phase === 'up-to-date' || inFlight.phase === 'error')) {
      const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
      if (inFlight.phase === 'up-to-date') {
        showNotification(
          APP_NAME,
          ru ? `Установлена последняя версия ${app.getVersion()}` : `You have the latest version ${app.getVersion()}`,
        );
      } else if (inFlight.errorCode === 'network') {
        showNotification(
          APP_NAME,
          ru
            ? 'Не удалось проверить обновления — нет связи с сервером'
            : 'Could not check for updates — server unreachable',
        );
      }
    }
    return inFlight;
  }
  updateCheckPromise = (async () => {
    if (manual && rollbackSkippedVersion) {
      await clearRollbackHold();
      recordUpdateEvent({
        phase: 'info',
        fromVersion: app.getVersion(),
        message: 'Ручная проверка обновлений — пауза после отката снята',
      });
    }
    emitUpdateStatus({ phase: 'checking', error: '', errorCode: '' });
    const feed = await updater.fetchReleaseFeed({
      feedUrl: updateFeedUrl(),
      currentVersion: app.getVersion(),
      fetchImpl: updateFetchImpl,
      allowLoopback: allowLoopbackUpdates(),
      includePrerelease: getDesktopSettings().betaChannel === true,
    });
    if (!feed.ok) {
      if (manual) {
        const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
        showNotification(
          APP_NAME,
          ru
            ? 'Не удалось проверить обновления — нет связи с сервером'
            : 'Could not check for updates — server unreachable',
        );
      }
      return updateErrorStatus(
        'network',
        feed.error || 'Нет связи с сервером обновлений',
        updateStatus ? updateStatus.latestVersion : '',
      );
    }
    const now = Date.now();
    if (!feed.release) {
      const next = emitUpdateStatus({
        phase: 'up-to-date',
        latestVersion: '',
        checkedAt: now,
        error: '',
        errorCode: '',
        percent: 0,
        receivedBytes: 0,
        totalBytes: 0,
        installerName: '',
        checksumVerified: false,
        signatureStatus: '',
        canRestart: false,
      });
      persistUpdateState();
      if (manual) {
        const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
        showNotification(
          APP_NAME,
          ru ? `Установлена последняя версия ${app.getVersion()}` : `You have the latest version ${app.getVersion()}`,
        );
      }
      return next;
    }
    const release = feed.release;
    if (!manual && rollbackSkippedVersion) {
      if (updater.compareVersions(release.version, rollbackSkippedVersion) <= 0) {
        recordUpdateEvent({
          phase: 'info',
          fromVersion: app.getVersion(),
          latestVersion: release.version,
          message: `Автообновление на ${release.version} приостановлено после отката`,
        });
        const next = emitUpdateStatus({
          phase: 'up-to-date',
          latestVersion: '',
          checkedAt: now,
          error: '',
          errorCode: '',
          percent: 0,
          receivedBytes: 0,
          totalBytes: 0,
          installerName: '',
          checksumVerified: false,
          signatureStatus: '',
          canRestart: false,
        });
        persistUpdateState();
        return next;
      }
      // Вышла версия новее откатанной — пауза снимается, обновляемся.
      await clearRollbackHold();
    }
    emitUpdateStatus({
      phase: 'available',
      latestVersion: release.version,
      checkedAt: now,
      releaseNotes: cleanText(release.notes, 4000),
      publishedAt: cleanText(release.publishedAt, 64),
      installerName: release.installer.name,
      error: '',
      errorCode: '',
      percent: 0,
      receivedBytes: 0,
      totalBytes: Number(release.installer.size) || 0,
      checksumVerified: false,
      signatureStatus: '',
      canRestart: false,
    });
    void downloadReleaseUpdate(release).catch((error) => {
      if (!isQuitting) updateErrorStatus('unknown', String(error?.message || error), release.version);
    });
    return updateStatus;
  })();
  try {
    return await updateCheckPromise;
  } finally {
    updateCheckPromise = null;
  }
}

function scheduleNextAutoUpdateCheck(delayMs) {
  if (updateAutoTimer) clearTimeout(updateAutoTimer);
  updateAutoTimer = setTimeout(
    () => {
      if (!isQuitting) void runUpdateCheck({ manual: false });
    },
    Math.max(1000, Number(delayMs) || UPDATE_AUTO_DELAY_MS),
  );
  if (typeof updateAutoTimer.unref === 'function') updateAutoTimer.unref();
}

function installUpdateNow(options = {}) {
  if (updateInstallPromise) return updateInstallPromise;
  updateInstallPromise = installUpdateNowInner(options).finally(() => {
    updateInstallPromise = null;
  });
  return updateInstallPromise;
}

async function installUpdateNowInner(options = {}) {
  const restart = options.restart !== false;
  if (
    !updateStatus ||
    updateStatus.phase !== 'ready' ||
    updateStatus.checksumVerified !== true ||
    updateStatus.canRestart !== true ||
    !updateInstaller ||
    updateInstaller.version === ''
  ) {
    return { ok: false, error: 'Обновление ещё не готово к установке' };
  }
  try {
    await fsp.access(updateInstaller.path);
  } catch {
    updateInstaller = null;
    updateErrorStatus('install', 'Скачанный установщик обновления не найден', updateStatus.latestVersion);
    return { ok: false, error: 'Установщик обновления не найден' };
  }
  if (updateDryRun()) {
    return { ok: true, dryRun: true };
  }
  if (updateSpawned) return { ok: true };
  try {
    const child = spawn(updateInstaller.path, updater.installerArgs(restart), {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    // Ждём реального spawn: при ENOENT/EACCES (антивирус удалил установщик)
    // приложение не должно закрываться с фазой 'installing'.
    const spawned = await new Promise((resolve) => {
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      child.once('spawn', () => done(true));
      child.once('error', () => done(false));
    });
    if (!spawned) {
      updateSpawned = false;
      const status = updateErrorStatus(
        'install',
        'Не удалось запустить установщик обновления',
        updateStatus.latestVersion,
      );
      return { ok: false, error: 'Не удалось запустить установщик обновления', status };
    }
    child.on('error', () => {
      updateSpawned = false;
    });
    child.unref();
    updateSpawned = true;
    emitUpdateStatus({ phase: 'installing', canRestart: false });
    persistUpdateState();
    if (restart) {
      isQuitting = true;
      setTimeout(() => {
        try {
          app.quit();
        } catch {
          /* приложение уже закрывается */
        }
      }, 400);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

function installRollbackNow() {
  if (rollbackInstallPromise) return rollbackInstallPromise;
  rollbackInstallPromise = installRollbackNowInner().finally(() => {
    rollbackInstallPromise = null;
  });
  return rollbackInstallPromise;
}

/**
 * Откат на сохранённый установщик предыдущей версии. Перед запуском пишется
 * пауза автообновления на текущую (откатываемую) версию: иначе после отката
 * приложение сразу снова скачало бы ту же версию. Ручная проверка обновлений
 * или выход версии новее снимают паузу.
 */
async function installRollbackNowInner() {
  if (updateSpawned) return { ok: false, error: 'Установка уже запущена' };
  const info = await scanRollbackInstaller();
  if (!info) return { ok: false, error: 'Предыдущий установщик для отката не найден' };
  try {
    await fsp.access(info.path);
  } catch {
    return { ok: false, error: 'Установщик предыдущей версии не найден' };
  }
  if (updateDryRun()) return { ok: true, dryRun: true, version: info.version };
  // D-10: перед spawn отката заново проверяем SHA-256 файла и Authenticode
  // по сохранённому при загрузке эталону; подменённый установщик отклоняем.
  const verification = await updater.verifyRollbackInstaller({ filePath: info.path, meta: info.meta });
  if (!verification.ok) {
    diagLog('rollback-rejected', {
      installerName: info.installerName,
      version: info.version,
      errorCode: verification.errorCode || 'signature',
      error: cleanText(verification.error, 400),
      signatureStatus: verification.signature ? verification.signature.status : '',
      publisher: verification.publisher ? verification.publisher.publisher : '',
    });
    recordUpdateEvent({
      phase: 'error',
      fromVersion: app.getVersion(),
      latestVersion: info.version,
      errorCode: verification.errorCode === 'checksum' ? 'checksum' : 'signature',
      signatureStatus: verification.signature ? verification.signature.status : '',
      installerName: info.installerName,
      message: cleanText(verification.error, 300),
    });
    const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
    showNotification(
      APP_NAME,
      ru
        ? 'Установщик отката не прошёл проверку целостности/подписи — откат отменён'
        : 'Rollback installer failed integrity/signature verification — rollback cancelled',
    );
    return {
      ok: false,
      error: verification.error || 'Установщик отката не прошёл проверку',
      errorCode: verification.errorCode || 'signature',
    };
  }
  const fromVersion = app.getVersion();
  if (!writeRollbackHold(fromVersion)) {
    return { ok: false, error: 'Не удалось сохранить паузу автообновления для отката' };
  }
  rollbackSkippedVersion = fromVersion;
  try {
    const child = spawn(info.path, updater.installerArgs(true), {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    const spawned = await new Promise((resolve) => {
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      child.once('spawn', () => done(true));
      child.once('error', () => done(false));
    });
    if (!spawned) {
      await clearRollbackHold();
      return { ok: false, error: 'Не удалось запустить установщик предыдущей версии' };
    }
    child.on('error', () => {});
    child.unref();
    updateSpawned = true;
    recordUpdateEvent({
      phase: 'info',
      fromVersion,
      latestVersion: info.version,
      installerName: info.installerName,
      bytes: info.size,
      message: `Откат на версию ${info.version}; автообновление на ${fromVersion} приостановлено`,
    });
    isQuitting = true;
    setTimeout(() => {
      try {
        app.quit();
      } catch {
        /* приложение уже закрывается */
      }
    }, 400);
    return { ok: true, version: info.version };
  } catch (error) {
    await clearRollbackHold();
    return { ok: false, error: String(error?.message || error) };
  }
}

/**
 * D-19/D-11: проверка сохранённого установщика с кешем по mtime/size.
 * Свежий sidecar (SHA-256 + Authenticode) позволяет пропустить повторное
 * хеширование ~500 МБ и PowerShell при старте; при изменении файла кеш
 * игнорируется и проверка выполняется заново. Политика издателя применяется
 * и к кешированной подписи.
 */
async function verifyCachedOrFreshInstaller(filePath, expectedSha256, options = {}) {
  const installerVersion = typeof options.installerVersion === 'string' ? options.installerVersion : '';
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return { ok: false, errorCode: 'io' };
  }
  if (!stat.isFile() || stat.size <= 0) return { ok: false, errorCode: 'io' };
  const cached = updater.readInstallerMeta(filePath);
  if (cached && updater.isInstallerMetaFresh(cached, stat) && updater.verifyChecksum(expectedSha256, cached.sha256)) {
    const publisher = updater.evaluatePublisherPolicy(cached.signature);
    if (!publisher.allowed) return { ok: false, errorCode: 'signature', signature: cached.signature, publisher };
    return { ok: true, sha256: cached.sha256, signature: cached.signature, publisher, cached: true };
  }
  let actual;
  try {
    actual = await updater.sha256File(filePath);
  } catch {
    return { ok: false, errorCode: 'io' };
  }
  if (!updater.verifyChecksum(expectedSha256, actual)) return { ok: false, errorCode: 'checksum' };
  const signature = await updater.verifyAuthenticode(filePath);
  const publisher = updater.evaluatePublisherPolicy(signature);
  if (!publisher.allowed) return { ok: false, errorCode: 'signature', signature, publisher };
  try {
    updater.writeInstallerMeta(filePath, {
      installerVersion,
      sha256: actual,
      signature,
      publisher: publisher.publisher,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      verifiedAt: Date.now(),
    });
  } catch {
    /* кеш не критичен для запуска */
  }
  return { ok: true, sha256: actual, signature, publisher, cached: false };
}

async function restoreUpdateState() {
  updateStatus = baseUpdateStatus();
  rollbackSkippedVersion = readRollbackHold();
  const saved = updater.readState(updateStateStorePath());
  const dir = updatesDir();
  if (!saved || typeof saved !== 'object' || !saved.status || typeof saved.status !== 'object') {
    await updater.cleanupOldInstallers(dir, await rollbackKeepNames(dir));
    if (saved) {
      try {
        await fsp.unlink(updateStateStorePath());
      } catch {
        /* файла могло не быть */
      }
    }
    return;
  }
  const savedStatus = updater.publicStatus(saved.status);
  const latest = typeof savedStatus.latestVersion === 'string' ? savedStatus.latestVersion : '';
  const newer = latest && updater.isNewerVersion(latest, app.getVersion());
  const installerPath = typeof saved.installerPath === 'string' ? saved.installerPath : '';
  const expected = typeof saved.sha256 === 'string' ? saved.sha256 : '';
  const safeDir = path.resolve(dir) + path.sep;
  const safePath = installerPath ? path.resolve(installerPath) : '';
  const safeInstaller =
    safePath.startsWith(safeDir) &&
    updater.INSTALLER_NAME_RE.test(path.basename(safePath)) &&
    /^[a-f0-9]{64}$/i.test(expected);
  if (!newer) {
    // Обновление уже установлено (или версия новее). Если сохранённый
    // установщик относится к установленной версии и прошёл проверку —
    // пишем событие «installed» в историю и оставляем файл как копию для
    // ручного отката (следующая загрузка обновления уберёт лишние файлы).
    if (latest && updater.compareVersions(app.getVersion(), latest) === 0 && safeInstaller) {
      try {
        const verified = await verifyCachedOrFreshInstaller(safePath, expected, { installerVersion: latest });
        if (verified.ok) {
          recordUpdateEvent({
            phase: 'installed',
            fromVersion: savedStatus.currentVersion,
            latestVersion: latest,
            signatureStatus: verified.signature.status || savedStatus.signatureStatus,
            installerName: path.basename(safePath),
            bytes: savedStatus.receivedBytes || savedStatus.totalBytes || 0,
          });
        } else {
          try {
            await fsp.unlink(safePath);
          } catch {
            /* файл мог быть уже удалён */
          }
        }
      } catch {
        /* повреждённый файл удалит уборка */
      }
    }
    await updater.cleanupOldInstallers(dir, await rollbackKeepNames(dir));
    try {
      await fsp.unlink(updateStateStorePath());
    } catch {
      /* файла могло не быть */
    }
    return;
  }
  // Сохранённое состояние «installing» (установка запускалась, но приложение
  // не обновилось — например, установщик не смог записать файлы) возвращаем в
  // «ready», чтобы не скачивать установщик заново.
  const readySaved = (savedStatus.phase === 'ready' || savedStatus.phase === 'installing') && safeInstaller;
  if (readySaved) {
    try {
      const verified = await verifyCachedOrFreshInstaller(safePath, expected, { installerVersion: latest });
      if (verified.ok) {
        updateInstaller = {
          path: safePath,
          sha256: verified.sha256,
          version: latest,
          signatureStatus: verified.signature.status,
        };
        updateStatus = {
          ...baseUpdateStatus(),
          ...savedStatus,
          phase: 'ready',
          currentVersion: app.getVersion(),
          latestVersion: latest,
          percent: 1,
          checksumVerified: true,
          signatureStatus: verified.signature.status,
          canRestart: true,
          mandatory: true,
        };
        return;
      }
      if (verified.errorCode === 'signature') {
        const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
        updateInstaller = null;
        try {
          await fsp.unlink(safePath);
        } catch {
          /* файл мог быть уже удалён */
        }
        updateErrorStatus(
          'signature',
          ru
            ? 'Подпись установщика повреждена или недействительна либо издатель не доверен'
            : 'Installer signature is invalid or the publisher is not trusted',
          latest,
        );
        return;
      }
    } catch {
      /* повреждённый/удалённый файл — чистим */
    }
  }
  await updater.cleanupOldInstallers(dir, await rollbackKeepNames(dir));
  try {
    await fsp.unlink(updateStateStorePath());
  } catch {
    /* файла могло не быть */
  }
  updateStatus = {
    ...baseUpdateStatus(),
    checkedAt: Number(savedStatus.checkedAt) || 0,
  };
}

function setupUpdateChecks() {
  powerMonitor.on('resume', () => {
    scheduleNextAutoUpdateCheck(5000);
    if (remindersRestored) scheduleReminderTaskSync();
  });
  const notifySystemLock = () => {
    try {
      // D-13: системная блокировка/сон — во все окна приложения.
      windowsShell.broadcastToWindows(mainWindow, contentWindows, 'he:system-lock');
    } catch {
      /* ignore */
    }
  };
  powerMonitor.on('lock-screen', notifySystemLock);
  powerMonitor.on('suspend', notifySystemLock);
  scheduleNextAutoUpdateCheck(isTestProfile ? 1500 : UPDATE_AUTO_DELAY_MS);
  updateIntervalTimer = setInterval(() => {
    if (!isQuitting) void runUpdateCheck({ manual: false });
  }, updater.UPDATE_CHECK_INTERVAL_MS);
  if (typeof updateIntervalTimer.unref === 'function') updateIntervalTimer.unref();
}

/* ------------------------------------------------------------------ */
/* Wake Lock: экран не гаснет во время активной тренировки            */
/* ------------------------------------------------------------------ */

function stopWakeLockBlocker() {
  if (wakeLockBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(wakeLockBlockerId)) powerSaveBlocker.stop(wakeLockBlockerId);
    } catch {
      /* ignore */
    }
    wakeLockBlockerId = null;
  }
  return false;
}

function startWakeLockBlocker() {
  try {
    if (wakeLockBlockerId !== null && powerSaveBlocker.isStarted(wakeLockBlockerId)) return true;
    wakeLockBlockerId = powerSaveBlocker.start('prevent-display-sleep');
    return powerSaveBlocker.isStarted(wakeLockBlockerId);
  } catch {
    wakeLockBlockerId = null;
    return false;
  }
}

/** Держим блокировку сна, только пока окно видимо и тренировка активна. */
function syncWakeLockBlocker() {
  const visible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  if (wakeLockWanted && visible) return startWakeLockBlocker();
  return stopWakeLockBlocker();
}

function setWakeLock(active) {
  wakeLockWanted = active === true;
  return syncWakeLockBlocker();
}

function resetWakeLockState() {
  wakeLockWanted = false;
  stopWakeLockBlocker();
}

/* ------------------------------------------------------------------ */
/* Уведомления и отложенные/повторяющиеся напоминания                  */
/* ------------------------------------------------------------------ */

const scheduledNotifications = new Map();
const liveNotifications = new Set();

function firedRemindersStorePath() {
  return path.join(app.getPath('userData'), 'fired-reminders.json');
}

function persistFiredReminderCache() {
  try {
    const items = Array.from(firedReminderCache.entries()).map(([id, value]) => ({
      id,
      title: value.title,
      body: value.body,
      at: value.at,
    }));
    updater.writeState(firedRemindersStorePath(), { version: 1, items });
  } catch {
    /* кэш последних сработавших напоминаний не критичен */
  }
}

/** Поднимает кэш сработавших напоминаний (нужен для «Отложить» после перезапуска). */
function loadFiredReminderCache() {
  try {
    const saved = updater.readState(firedRemindersStorePath());
    const items = saved && Array.isArray(saved.items) ? saved.items : [];
    for (const item of items) {
      if (!item || !Number.isInteger(item.id) || item.id < 0) continue;
      const title = String(item.title || APP_NAME).slice(0, 200);
      const body = String(item.body || '').slice(0, 1000);
      const at = Number.isFinite(Number(item.at)) && Number(item.at) > 0 ? Number(item.at) : 0;
      firedReminderCache.set(item.id, { title, body, at });
      if (firedReminderCache.size >= FIRED_REMINDER_CACHE_MAX) break;
    }
  } catch {
    /* битый/отсутствующий файл — пустой кэш */
  }
}

/**
 * file://-URL иконки для toastXml. В установленном приложении иконка лежит
 * внутри app.asar — Windows-тост такой путь не читает, поэтому копируем файл в
 * userData/notification-assets один раз (при изменении размера/времени).
 */
function ensureToastIconFileUrl(icon) {
  if (!icon) return '';
  try {
    if (!String(icon).toLowerCase().includes('app.asar')) return pathToFileURL(icon).toString();
    const dir = path.join(app.getPath('userData'), 'notification-assets');
    const ext = path.extname(icon) || '.png';
    const dest = path.join(dir, `app-icon${ext}`);
    fs.mkdirSync(dir, { recursive: true });
    let copy = true;
    try {
      const srcStat = fs.statSync(icon);
      const destStat = fs.statSync(dest);
      copy = destStat.size !== srcStat.size || destStat.mtimeMs < srcStat.mtimeMs;
    } catch {
      copy = true;
    }
    if (copy) fs.copyFileSync(icon, dest);
    return pathToFileURL(dest).toString();
  } catch {
    return '';
  }
}

function rememberFiredReminder(id, title, body) {
  if (!Number.isInteger(id) || id < 0) return;
  firedReminderCache.set(id, {
    title: String(title || APP_NAME).slice(0, 200),
    body: String(body || '').slice(0, 1000),
    at: Date.now(),
  });
  while (firedReminderCache.size > FIRED_REMINDER_CACHE_MAX) {
    const oldest = firedReminderCache.keys().next().value;
    firedReminderCache.delete(oldest);
  }
  persistFiredReminderCache();
}

/**
 * Нативное уведомление. Для напоминаний (`options.reminderId`) на Windows
 * используется toastXml с кнопками «Отложить 10 мин»/«Открыть»; обработка
 * нажатий — `action`-событие и `Notification.handleActivation` (холодный старт).
 */
function showNotification(title, body, options = {}) {
  const safeTitle = cleanText(title, 200) || APP_NAME;
  const safeBody = cleanText(body, 1000);
  const reminderId = Number.isInteger(options?.reminderId) && options.reminderId >= 0 ? options.reminderId : null;
  try {
    if (typeof Notification.isSupported === 'function' && !Notification.isSupported()) return false;
    const icon = iconPath();
    let notification = null;
    if (reminderId !== null) {
      rememberFiredReminder(reminderId, safeTitle, safeBody);
      if (process.platform === 'win32') {
        try {
          const en = !(app.getLocale() || '').toLowerCase().startsWith('ru');
          const iconFileUrl = ensureToastIconFileUrl(icon);
          const toastXml = notificationActions.buildReminderToastXml({
            title: safeTitle,
            body: safeBody,
            reminderId,
            en,
            iconFileUrl,
          });
          notification = new Notification({ toastXml });
          notification.on('action', (event, index) => {
            try {
              // Electron 45 кладёт индекс в event.actionIndex; старый positional
              // аргумент поддерживаем как фолбэк.
              const rawIndex =
                event && typeof event.actionIndex === 'number'
                  ? event.actionIndex
                  : typeof index === 'number'
                    ? index
                    : typeof event === 'number'
                      ? event
                      : -1;
              const action = notificationActions.actionFromIndex(rawIndex);
              if (action) handleReminderToastAction(action, reminderId);
            } catch {
              /* действие тоста не должно ронять приложение */
            }
          });
        } catch {
          notification = null;
        }
      }
    }
    if (!notification) {
      notification = new Notification({
        title: safeTitle,
        body: safeBody,
        ...(icon ? { icon } : {}),
      });
    }
    liveNotifications.add(notification);
    const release = () => liveNotifications.delete(notification);
    notification.on('click', focusMainWindow);
    notification.on('close', release);
    notification.on('failed', release);
    notification.show();
    return true;
  } catch {
    return false;
  }
}

let lastToastAction = { key: '', at: 0 };

function snoozeIdFor(id) {
  if (!Number.isInteger(id) || id < 0) return null;
  // Повторный snooze уже синтетического id переиспользует тот же id — цепочка
  // не растёт, и cancelNotifications(исходный id) снимает и отложенное.
  if (id >= SNOOZE_ID_BASE) return id;
  const offset = id < SNOOZE_ID_LIMIT ? id : id % SNOOZE_ID_LIMIT;
  return SNOOZE_ID_BASE + offset;
}

function handleReminderToastAction(action, reminderId) {
  if (action !== notificationActions.ACTION_OPEN && action !== notificationActions.ACTION_SNOOZE) return;
  const id = Number.isInteger(reminderId) && reminderId >= 0 ? reminderId : null;
  // Один и тот же клик может прийти и из 'action' события, и из
  // Notification.handleActivation — гасим дубль в пределах 1,5 с.
  const now = Date.now();
  const key = `${action}:${id === null ? '' : id}`;
  if (lastToastAction.key === key && now - lastToastAction.at < 1500) return;
  lastToastAction = { key, at: now };
  if (action === notificationActions.ACTION_OPEN) {
    const url = id !== null ? `healthengine://open?target=reminder&id=${id}` : 'healthengine://open?target=notes';
    const launch = parseDeepLinkUrl(url);
    if (launch) dispatchDeepLink(launch);
    focusMainWindow();
    return;
  }
  snoozeReminder(id);
}

/** Отложить напоминание на SNOOZE_MINUTES минут (синтетическое разовое напоминание). */
function snoozeReminder(reminderId) {
  const id = Number.isInteger(reminderId) && reminderId >= 0 ? reminderId : null;
  const snoozeId = snoozeIdFor(id);
  if (id === null || snoozeId === null) return false;
  let info = null;
  const live = scheduledNotifications.get(id);
  if (live) info = { title: live.title, body: live.body };
  if (!info) {
    const cached = firedReminderCache.get(id);
    if (cached) info = { title: cached.title, body: cached.body };
  }
  if (!info) {
    const persisted = loadReminderEntries(remindersStorePath()).find((entry) => entry.id === id);
    if (persisted) info = { title: persisted.title || APP_NAME, body: persisted.body || '' };
  }
  const title = info?.title || APP_NAME;
  const body = info?.body || '';
  return scheduleOneShot(snoozeId, title, body, Date.now() + notificationActions.SNOOZE_MINUTES * 60 * 1000);
}

function clearScheduled(id) {
  const entry = scheduledNotifications.get(id);
  if (!entry) return;
  if (entry.timer) clearTimeout(entry.timer);
  scheduledNotifications.delete(id);
}

function collectReminderEntries() {
  const entries = [];
  for (const [id, entry] of scheduledNotifications) {
    if (entry.kind === 'once') {
      entries.push({
        id,
        kind: 'once',
        title: entry.title,
        body: entry.body,
        atMs: entry.atMs,
        createdAt: entry.createdAt,
        ...(Number.isFinite(entry.lastFiredAt) ? { lastFiredAt: entry.lastFiredAt } : {}),
      });
    } else if (entry.kind === 'recurring') {
      entries.push({
        id,
        kind: 'recurring',
        title: entry.title,
        body: entry.body,
        ...entry.spec,
        createdAt: entry.createdAt,
        ...(Number.isFinite(entry.lastFiredAt) ? { lastFiredAt: entry.lastFiredAt } : {}),
      });
    }
  }
  return entries;
}

/**
 * Фоновые напоминания при полностью закрытом приложении: задачи Планировщика
 * Windows запускают `<exe> --fire-reminder <id>` (папка \HealthEngine\).
 * В тестовом профиле реестр/Планировщик не трогаем без явного opt-in.
 */
function reminderTaskSchedulerEnabled() {
  return (
    app.isPackaged &&
    defaultShouldRunTaskScheduler({
      isTestProfile,
      env: process.env,
    })
  );
}

/** Сохраняет статус/журнал синхронизации фоновых задач (диагностика в userData). */
function recordReminderSyncResult(result) {
  try {
    const dir = app.getPath('userData');
    const status = reminderSyncLog.buildStatusFromResult(result, Date.now());
    reminderSyncLog.writeStatus(dir, reminderSyncLog.publicTaskStatus(status));
    if (!status.ok || lastReminderSyncOk === false) {
      reminderSyncLog.appendSyncLog(dir, status);
    }
    if (!status.ok) {
      diagLog('reminder-sync-error', {
        error: cleanText(status.error, 400),
        expected: status.expected,
        registered: status.registered,
        missing: status.missing,
        skipped: status.skipped === true,
      });
    }
    lastReminderSyncOk = status.ok;
    return status;
  } catch {
    /* диагностика не должна ломать напоминания */
    return null;
  }
}

function scheduleReminderSyncRetry() {
  if (reminderSyncRetryTimer) return;
  const delays = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
  const delay = delays[Math.min(reminderSyncFailures, delays.length - 1)];
  reminderSyncFailures += 1;
  reminderSyncRetryTimer = setTimeout(() => {
    reminderSyncRetryTimer = null;
    if (!isQuitting) void flushReminderTaskSync();
  }, delay);
  if (typeof reminderSyncRetryTimer.unref === 'function') reminderSyncRetryTimer.unref();
}

/** Общая обработка результата синхронизации: статус/журнал, ретрай, уведомление о серии сбоев. */
function applyReminderSyncOutcome(result) {
  const status = recordReminderSyncResult(result);
  if (status && status.ok) {
    reminderSyncFailures = 0;
    reminderFailureNotified = false;
    if (reminderSyncRetryTimer) {
      clearTimeout(reminderSyncRetryTimer);
      reminderSyncRetryTimer = null;
    }
    return status;
  }
  if (!isQuitting) scheduleReminderSyncRetry();
  if (reminderSyncFailures >= REMINDER_FAILURE_NOTIFY_THRESHOLD && !reminderFailureNotified && !isTestProfile) {
    reminderFailureNotified = true;
    const ru = (app.getLocale() || '').toLowerCase().startsWith('ru');
    showNotification(
      APP_NAME,
      ru
        ? 'Фоновые напоминания: не удалось создать задачи Планировщика Windows. Напоминания работают, пока приложение открыто; повтор выполнится автоматически.'
        : 'Background reminders: could not create Windows Task Scheduler tasks. Reminders work while the app is open; retry is automatic.',
    );
  }
  return status;
}

function readReminderTaskInfo() {
  return {
    enabled: reminderTaskSchedulerEnabled(),
    status: reminderSyncLog.publicTaskStatus(reminderSyncLog.readStatus(app.getPath('userData'))),
  };
}

/** Немедленная синхронизация задач напоминаний по кнопке «Пересинхронизировать». */
async function syncReminderTasksNow() {
  if (!reminderTaskSchedulerEnabled()) return readReminderTaskInfo();
  if (reminderSyncRunning) {
    // Идёт фоновая синхронизация — встаём в очередь и дожидаемся её конца,
    // чтобы не запускать Register/Unregister-ScheduledTask параллельно.
    reminderSyncDirty = true;
    await new Promise((resolve) => reminderSyncWaiters.push(resolve));
    return readReminderTaskInfo();
  }
  reminderSyncRunning = true;
  try {
    const result = await syncReminderTasks({
      entries: collectReminderEntries(),
      exePath: process.execPath,
      skip: false,
    });
    applyReminderSyncOutcome(result);
    // Изменения напоминаний, пришедшие во время ручного синка (dirty от
    // debounced flush), догоняем вторым проходом — до 3 итераций.
    let rounds = 0;
    while (reminderSyncDirty && rounds < 3 && !isQuitting && reminderTaskSchedulerEnabled()) {
      reminderSyncDirty = false;
      rounds += 1;
      const again = await syncReminderTasks({
        entries: collectReminderEntries(),
        exePath: process.execPath,
        skip: false,
      });
      applyReminderSyncOutcome(again);
    }
  } finally {
    reminderSyncRunning = false;
    reminderSyncDirty = false;
    const waiters = reminderSyncWaiters;
    reminderSyncWaiters = [];
    for (const resolve of waiters) resolve();
  }
  return readReminderTaskInfo();
}

async function flushReminderTaskSync() {
  if (!remindersRestored || !reminderTaskSchedulerEnabled()) return;
  if (reminderSyncRunning) {
    reminderSyncDirty = true;
    return;
  }
  reminderSyncRunning = true;
  try {
    do {
      reminderSyncDirty = false;
      const result = await syncReminderTasks({
        entries: collectReminderEntries(),
        exePath: process.execPath,
        skip: false,
      });
      applyReminderSyncOutcome(result);
    } while (reminderSyncDirty && !isQuitting && reminderTaskSchedulerEnabled());
  } finally {
    reminderSyncRunning = false;
    const waiters = reminderSyncWaiters;
    reminderSyncWaiters = [];
    for (const resolve of waiters) resolve();
    if (reminderSyncDirty && !isQuitting) scheduleReminderTaskSync();
  }
}

function scheduleReminderTaskSync() {
  if (!remindersRestored) return;
  if (!reminderTaskSchedulerEnabled()) return;
  if (reminderSyncTimer) clearTimeout(reminderSyncTimer);
  reminderSyncTimer = setTimeout(() => {
    reminderSyncTimer = null;
    if (isQuitting) return;
    void flushReminderTaskSync();
  }, REMINDER_SYNC_DEBOUNCE_MS);
}

function persistReminders(options = {}) {
  const entries = collectReminderEntries();
  saveReminderEntries(remindersStorePath(), entries);
  if (options.syncTasks !== false) scheduleReminderTaskSync();
}

function armAt(id, atMs, onFire) {
  const entry = scheduledNotifications.get(id);
  if (!entry) return;
  if (entry.timer) clearTimeout(entry.timer);
  const remaining = atMs - Date.now();
  if (remaining <= 0) {
    try {
      onFire();
    } catch {
      /* ignore */
    }
    return;
  }
  entry.timer = setTimeout(() => armAt(id, atMs, onFire), Math.min(remaining, MAX_TIMER_DELAY));
}

function armRecurring(id, atMs) {
  const current = scheduledNotifications.get(id);
  if (!current || current.kind !== 'recurring') return;
  armAt(id, atMs, () => {
    const live = scheduledNotifications.get(id);
    if (!live || live.kind !== 'recurring') return;
    const now = Date.now();
    if (!shouldIgnoreDuplicateFire(live, now)) {
      live.lastFiredAt = now;
      showNotification(live.title, live.body, { reminderId: id });
      persistReminders();
    }
    const next = nextOccurrence(now, live.spec);
    if (next) armRecurring(id, next);
  });
}

function scheduleOneShot(id, title, body, atMs) {
  if (!Number.isInteger(id) || id < 0) return false;
  if (!Number.isFinite(atMs)) return false;
  const now = Date.now();
  if (atMs <= now) return false;
  const safeTitle = cleanText(title, 200) || APP_NAME;
  const safeBody = cleanText(body, 1000);
  clearScheduled(id);
  scheduledNotifications.set(id, {
    timer: null,
    kind: 'once',
    title: safeTitle,
    body: safeBody,
    atMs,
    createdAt: now,
  });
  armAt(id, atMs, () => {
    const live = scheduledNotifications.get(id);
    if (live && live.kind === 'once') scheduledNotifications.delete(id);
    showNotification(safeTitle, safeBody, { reminderId: id });
    persistReminders();
  });
  persistReminders();
  return true;
}

function scheduleRecurring(id, spec) {
  if (!Number.isInteger(id) || id < 0) return false;
  if (spec?.repeat !== 'daily' && spec?.repeat !== 'weekly') return false;
  const title = cleanText(spec.title, 200) || APP_NAME;
  const body = cleanText(spec.body, 1000);
  const baseSpec = {
    repeat: spec.repeat,
    hour: Number(spec.hour),
    minute: Number(spec.minute),
    weekday: Number(spec.weekday),
  };
  const firstAt = nextOccurrence(Date.now(), baseSpec);
  if (!firstAt) return false;
  clearScheduled(id);
  scheduledNotifications.set(id, {
    timer: null,
    kind: 'recurring',
    title,
    body,
    spec: baseSpec,
    createdAt: Date.now(),
  });
  armRecurring(id, firstAt);
  persistReminders();
  return true;
}

function reminderDueShape(id, entry) {
  if (!entry) return null;
  if (entry.kind === 'once') return { id, kind: 'once', atMs: entry.atMs, lastFiredAt: entry.lastFiredAt };
  return {
    id,
    kind: 'recurring',
    repeat: entry.spec.repeat,
    hour: entry.spec.hour,
    minute: entry.spec.minute,
    weekday: entry.spec.weekday,
    lastFiredAt: entry.lastFiredAt,
  };
}

/** Второй экземпляр получил `--fire-reminder <id>` от Планировщика Windows. */
function handleSecondInstanceReminder(id) {
  if (!Number.isInteger(id) || id < 0) return false;
  const live = scheduledNotifications.get(id);
  if (!live) return false;
  const now = Date.now();
  const shape = reminderDueShape(id, live);
  if (!shape || !isReminderLateDue(shape, now)) return false;
  if (live.kind === 'once') {
    clearScheduled(id);
  } else {
    live.lastFiredAt = now;
  }
  showNotification(live.title, live.body, { reminderId: id });
  persistReminders();
  return true;
}

/** Первый экземпляр, запущенный Планировщиком без окна: `<exe> --fire-reminder <id>`. */
function handleHeadlessReminderFire(id) {
  if (!Number.isInteger(id) || id < 0) return false;
  const now = Date.now();
  const entries = loadReminderEntries(remindersStorePath());
  const index = entries.findIndex((entry) => entry.id === id);
  if (index < 0) return false;
  const entry = entries[index];
  if (!isReminderLateDue(entry, now)) return false;
  if (entry.kind === 'once') {
    entries.splice(index, 1);
  } else {
    entries[index] = { ...entry, lastFiredAt: now };
  }
  saveReminderEntries(remindersStorePath(), entries);
  showNotification(entry.title, entry.body, { reminderId: id });
  return true;
}

/**
 * D-17/D-09: снять оставшиеся задачи Планировщика \HealthEngine\Reminder-*,
 * если напоминаний больше нет, а прошлый статус синхронизации говорит, что
 * задачи могли остаться (например, после аварийного выхода).
 */
async function cleanupStaleReminderTasks() {
  if (!reminderTaskSchedulerEnabled()) {
    return { ok: true, skipped: true, expected: 0, registered: 0, missing: [], error: '' };
  }
  if (reminderSyncRunning) return null;
  reminderSyncRunning = true;
  try {
    const result = await unregisterAllReminderTasks();
    const normalized = {
      ok: result.ok === true,
      skipped: false,
      expected: 0,
      registered: 0,
      missing: result.ok === true ? [] : ['Reminder-*'],
      error: result.ok === true ? '' : result.error || 'Reminder task cleanup failed',
    };
    applyReminderSyncOutcome(normalized);
    return normalized;
  } finally {
    reminderSyncRunning = false;
    const waiters = reminderSyncWaiters;
    reminderSyncWaiters = [];
    for (const resolve of waiters) resolve();
  }
}

function restorePersistedReminders() {
  const entries = loadReminderEntries(remindersStorePath());
  if (entries.length) {
    const plan = planReminderRestore(entries, Date.now(), nextOccurrence);
    for (const item of plan.recurring) {
      if (!Number.isInteger(item.id) || item.id < 0) continue;
      const title = cleanText(item.title, 200) || APP_NAME;
      const body = cleanText(item.body, 1000);
      const baseSpec = {
        repeat: item.repeat,
        hour: item.hour,
        minute: item.minute,
        weekday: item.weekday,
      };
      scheduledNotifications.set(item.id, {
        timer: null,
        kind: 'recurring',
        title,
        body,
        spec: baseSpec,
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        ...(Number.isFinite(item.lastFiredAt) ? { lastFiredAt: item.lastFiredAt } : {}),
      });
      armRecurring(item.id, item.nextAt);
    }
    for (const item of plan.once) {
      if (!Number.isInteger(item.id) || item.id < 0) continue;
      const title = cleanText(item.title, 200) || APP_NAME;
      const body = cleanText(item.body, 1000);
      scheduledNotifications.set(item.id, {
        timer: null,
        kind: 'once',
        title,
        body,
        atMs: item.fireAt,
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        ...(Number.isFinite(item.lastFiredAt) ? { lastFiredAt: item.lastFiredAt } : {}),
      });
      armAt(item.id, item.fireAt, () => {
        const live = scheduledNotifications.get(item.id);
        if (live && live.kind === 'once') scheduledNotifications.delete(item.id);
        showNotification(title, body, { reminderId: item.id });
        persistReminders();
      });
    }
  }
  remindersRestored = true;
  // D-19: убираем с диска истёкшие/битые записи; при наличии напоминаний
  // синхронизируем задачи Планировщика. При нуле напоминаний PowerShell на
  // старте не запускаем — только чистим оставшиеся задачи, если прошлый
  // статус синхронизации указывает на их наличие (D-17).
  const restorePlan = planRestoreReminderScheduler({
    entryCount: collectReminderEntries().length,
    lastStatus: reminderSyncLog.readStatus(app.getPath('userData')),
  });
  if (restorePlan.syncTasks) {
    persistReminders();
  } else {
    saveReminderEntries(remindersStorePath(), collectReminderEntries());
    if (restorePlan.cleanupStaleTasks) void cleanupStaleReminderTasks();
  }
  if (pendingReminderFireId !== null) {
    const id = pendingReminderFireId;
    pendingReminderFireId = null;
    handleSecondInstanceReminder(id);
  }
}

/* ------------------------------------------------------------------ */
/* Диктовка Windows: системный распознаватель System.Speech            */
/* ------------------------------------------------------------------ */

function getSpeechCapabilities() {
  if (!speechCapsPromise) {
    // Кэшируем только успешный ответ: транзиентный сбой PowerShell не должен
    // навсегда скрывать диктовку до перезапуска приложения.
    const pending = speechCaps.querySpeechRecognizers().catch(() => ({
      ok: false,
      recognizers: [],
      error: 'query-failed',
    }));
    speechCapsPromise = pending;
    pending.then(
      (caps) => {
        // Кэшируем только непустой успешный список: после установки языкового
        // пакета «Речь Windows» UI должен увидеть распознаватель без перезапуска.
        const hasRecognizers =
          caps && caps.ok === true && Array.isArray(caps.recognizers) && caps.recognizers.length > 0;
        if (!hasRecognizers && speechCapsPromise === pending) speechCapsPromise = null;
      },
      () => {
        if (speechCapsPromise === pending) speechCapsPromise = null;
      },
    );
  }
  return speechCapsPromise;
}

async function recognizeSpeechWav(payload) {
  const base64 = typeof payload?.wavBase64 === 'string' ? payload.wavBase64.trim() : '';
  if (!base64) return { ok: false, text: '', error: 'empty-audio' };
  if (base64.length > MAX_SPEECH_WAV_BASE64) return { ok: false, text: '', error: 'too-large' };
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64)) return { ok: false, text: '', error: 'bad-audio' };
  const caps = await getSpeechCapabilities();
  if (!caps.ok) return { ok: false, text: '', error: caps.error || 'unavailable' };
  if (!Array.isArray(caps.recognizers) || caps.recognizers.length === 0) {
    return { ok: false, text: '', error: 'no-recognizer' };
  }
  const wanted = speechCaps.normalizeCulture(payload?.lang);
  const culture = wanted || caps.recognizers[0].culture;
  const dir = path.join(app.getPath('userData'), 'speech-tmp');
  const file = path.join(dir, `dictation-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);
  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(file, Buffer.from(base64, 'base64'));
    const res = await speechCaps.recognizeWavFile({ filePath: file, culture });
    return {
      ok: res.ok === true,
      text: res.ok === true && typeof res.text === 'string' ? res.text : '',
      error: res.ok === true ? '' : String(res.error || 'recognition-failed').slice(0, 300),
    };
  } catch (error) {
    return { ok: false, text: '', error: String(error?.message || error).slice(0, 300) };
  } finally {
    try {
      await fsp.unlink(file);
    } catch {
      /* временный WAV мог не создаться */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Deep links: healthengine://open?target=…                            */
/* ------------------------------------------------------------------ */

/**
 * Команда оболочке из нативного меню/трея/глобального хоткея (W5-25):
 * только id из allowlist `DESKTOP_COMMAND_IDS`; renderer выполняет действие
 * (вкладки/сплит/Quick Capture/палитра). Без фокуса и без дублей клавиш —
 * акселераторы остаются за renderer'ом.
 */
function sendDesktopCommand(id) {
  if (typeof id !== 'string' || !DESKTOP_COMMAND_IDS.has(id)) return false;
  try {
    // D-13: команда оболочки (меню/трей/хоткей) — во все окна приложения.
    return windowsShell.broadcastToWindows(mainWindow, contentWindows, 'he:desktop-command', id) > 0;
  } catch {
    /* окно закрывается */
    return false;
  }
}

function sendDeepLink(launch) {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed() && desktopRendererReady) {
      mainWindow.webContents.send('he:deep-link', launch);
      return true;
    }
  } catch {
    /* окно закрывается */
  }
  return false;
}

function dispatchDeepLink(launch) {
  if (!launch) return false;
  pendingDeepLink = launch;
  // Живому окну ссылка доставлена событием — не держим её в pending, иначе
  // после reload приложение снова откроет старый экран. При холодном старте
  // (окно ещё грузится) pending остаётся до did-finish-load/consumeDeepLink.
  if (sendDeepLink(launch)) pendingDeepLink = null;
  return true;
}

function handleDeepLinkUrl(rawUrl, source = 'url') {
  const launch = parseDeepLinkUrl(rawUrl);
  diagLog('deep-link', {
    ok: Boolean(launch),
    target: launch ? launch.target : '',
    source,
  });
  if (!launch) return false;
  dispatchDeepLink(launch);
  focusMainWindow();
  return true;
}

/** Регистрирует протокол healthengine:// в HKCU (только установленное приложение). */
function registerDeepLinkProtocol() {
  if (process.platform !== 'win32' || !app.isPackaged || isTestProfile) return false;
  try {
    if (process.defaultApp) return false;
    return app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME) === true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* IPC: мост window.heDesktop                                          */
/* ------------------------------------------------------------------ */

function appInfo() {
  return {
    version: app.getVersion(),
    name: APP_NAME,
    platform: process.platform,
    arch: process.arch,
    osVersion: os.release(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    isPackaged: app.isPackaged,
    userData: app.getPath('userData'),
  };
}

const TITLEBAR_THEMES = new Set(['dark', 'light', 'amoled']);
let currentTitleBarTheme = 'dark';
// Текущий масштаб интерфейса (he:set-ui-zoom): применяется и к новым
// вторичным окнам, чтобы у contentWindow был собственный актуальный zoom (D-21).
let currentUiZoomPercent = 100;
const UI_ZOOM_PERCENTS = [100, 110, 125, 150, 200];

const FIND_IN_PAGE_ACTIONS = new Set(['clearSelection', 'keepSelection', 'activateSelection']);
const FIND_IN_PAGE_TEXT_MAX = 200;
const findInPageForwardingWired = new WeakSet();

/** Один раз на webContents: пересылаем результаты findInPage в renderer. */
function ensureFindInPageForwarding(wc) {
  if (!wc || findInPageForwardingWired.has(wc)) return;
  findInPageForwardingWired.add(wc);
  wc.on('found-in-page', (event, result) => {
    try {
      const sender = event?.sender;
      if (!sender || (typeof sender.isDestroyed === 'function' && sender.isDestroyed())) return;
      sender.send('he:found-in-page', {
        requestId: result?.requestId,
        matches: result?.matches,
        activeMatchOrdinal: result?.activeMatchOrdinal,
        finalUpdate: result?.finalUpdate === true,
      });
    } catch {
      /* окно уже закрывается */
    }
  });
}

/** Одно окно: overlay-цвета кнопок окна + фон под тему приложения (D-13/D-20). */
function applyTitleBarThemeToWindow(win, theme) {
  let applied = false;
  try {
    if (!windowsShell.isWindowAlive(win)) return false;
    if (typeof win.setTitleBarOverlay === 'function') {
      win.setTitleBarOverlay(windowsShell.titleBarOverlayForTheme(theme));
      applied = true;
    }
    if (typeof win.setBackgroundColor === 'function') {
      win.setBackgroundColor(windowsShell.windowBackgroundForTheme(theme));
    }
  } catch {
    /* старые версии Electron/не-Windows — просто нет overlay */
  }
  return applied;
}

/** Цвета кнопок окна (Window Controls Overlay) под тему приложения — для всех окон. */
function applyTitleBarTheme(rawTheme) {
  const theme = String(rawTheme || '').toLowerCase();
  if (!TITLEBAR_THEMES.has(theme)) return false;
  currentTitleBarTheme = theme;
  let applied = false;
  for (const win of windowsShell.liveWindows(mainWindow, contentWindows)) {
    if (applyTitleBarThemeToWindow(win, theme)) applied = true;
  }
  try {
    updateTaskbarIntegration(mainWindow, updateStatus);
  } catch {
    /* ignore */
  }
  return applied;
}

/**
 * D-20: системная тема ОС изменилась (`nativeTheme.on('updated')`). Окнам с
 * выбранным режимом «Системная» (`data-theme-mode="system"` в renderer'е)
 * overlay и фон применяются сразу из main-процесса, даже если рендерер скрыт
 * в трее и ещё не успел обработать prefers-color-scheme.
 */
function refreshSystemThemeWindows() {
  const theme = windowsShell.resolveSystemWindowTheme('system', nativeTheme.shouldUseDarkColors);
  if (!theme) return;
  for (const win of windowsShell.liveWindows(mainWindow, contentWindows)) {
    let pending;
    try {
      const wc = win.webContents;
      if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) continue;
      pending = wc.executeJavaScript("document.documentElement.getAttribute('data-theme-mode')", true);
    } catch {
      continue;
    }
    Promise.resolve(pending)
      .then((mode) => {
        const resolved = windowsShell.resolveSystemWindowTheme(mode, nativeTheme.shouldUseDarkColors);
        if (!resolved || !windowsShell.isWindowAlive(win)) return;
        currentTitleBarTheme = resolved;
        applyTitleBarThemeToWindow(win, resolved);
      })
      .catch(() => {
        /* окно закрывается/страница не готова */
      });
  }
}

/** IPC принимаем только из окна приложения (точный origin app://healthengine.local). */
function isTrustedIpcSender(event) {
  return ipcValidators.isTrustedIpcSenderEvent(event, isAppOriginUrl);
}

function registerIpc() {
  // Единственное исключение D-15: синхронный he:get-info-sync вызывается
  // preload'ом в момент загрузки окна, когда senderFrame.url ещё пуст;
  // канал отдаёт только несекретные сведения о сборке (appInfo).
  ipcMain.on('he:get-info-sync', (event) => {
    event.returnValue = appInfo();
  });
  const ipcGate = ipcValidators.createIpcGate({ ipcMain, isTrusted: isTrustedIpcSender });
  // D-15: handleTrusted — единая обёртка доверенного IPC (точный origin app://).
  const handleTrusted = ipcGate.handle;
  handleTrusted('he:get-info', () => appInfo(), null);

  handleTrusted(
    'he:save-file',
    async (event, payload) => {
      const validated = ipcValidators.validateSaveFilePayload(payload, { maxBytes: MAX_TEXT_BYTES });
      if (!validated.ok) return { saved: false, error: validated.error };
      const fileName = validated.fileName;
      const encoding = validated.encoding;
      const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      try {
        const result = await dialog.showSaveDialog(win, {
          title: 'Сохранить файл',
          defaultPath: path.join(app.getPath('documents'), fileName),
          filters: saveDialogFilters(fileName),
        });
        if (result.canceled || !result.filePath) return { saved: false, canceled: true };
        if (encoding === 'base64') {
          await fsp.writeFile(result.filePath, Buffer.from(validated.data, 'base64'));
        } else {
          await fsp.writeFile(result.filePath, validated.data, 'utf8');
        }
        return { saved: true, path: result.filePath };
      } catch (error) {
        return { saved: false, error: String(error?.message || error) };
      }
    },
    { saved: false, error: 'forbidden' },
  );

  handleTrusted(
    'he:app-data-write',
    async (_event, payload) => {
      if (typeof payload?.text !== 'string') return false;
      if (payload.text.length > MAX_TEXT_BYTES) return false;
      try {
        const dir = path.join(app.getPath('userData'), 'backups');
        await fsp.mkdir(dir, { recursive: true });
        await fsp.writeFile(path.join(dir, backupFileName(payload?.name)), payload.text, 'utf8');
        return true;
      } catch {
        return false;
      }
    },
    false,
  );

  handleTrusted(
    'he:app-data-read',
    async (_event, payload) => {
      try {
        const dir = path.join(app.getPath('userData'), 'backups');
        const text = await fsp.readFile(path.join(dir, backupFileName(payload?.name)), 'utf8');
        return text;
      } catch {
        return null;
      }
    },
    null,
  );

  handleTrusted(
    'he:notify',
    (_event, payload) => {
      return showNotification(payload?.title, payload?.body);
    },
    false,
  );

  handleTrusted(
    'he:schedule-notification',
    (_event, payload) => {
      return scheduleOneShot(Number(payload?.id), payload?.title, payload?.body, Number(payload?.atMs));
    },
    false,
  );

  handleTrusted(
    'he:schedule-recurring-notification',
    (_event, payload) => {
      return scheduleRecurring(Number(payload?.id), {
        repeat: payload?.repeat,
        hour: Number(payload?.hour),
        minute: Number(payload?.minute),
        weekday: Number(payload?.weekday),
        title: payload?.title,
        body: payload?.body,
      });
    },
    false,
  );

  handleTrusted(
    'he:cancel-notifications',
    (_event, payload) => {
      const ids = Array.isArray(payload?.ids) ? payload.ids.slice(0, 1000) : [];
      for (const rawId of ids) {
        const id = Number(rawId);
        if (!Number.isInteger(id)) continue;
        clearScheduled(id);
        // Снимаем и производное «отложенное» напоминание (Отложить 10 мин).
        const snoozeId = snoozeIdFor(id);
        if (snoozeId !== null) clearScheduled(snoozeId);
      }
      persistReminders();
      return true;
    },
    false,
  );

  handleTrusted('he:get-desktop-settings', () => getDesktopSettings(), null);
  handleTrusted('he:set-desktop-settings', (_event, patch) => updateDesktopSettings(patch), null);
  handleTrusted('he:set-wake-lock', (_event, payload) => setWakeLock(payload?.active === true), false);
  handleTrusted(
    'he:set-titlebar-theme',
    (_event, payload) => {
      const theme = payload && typeof payload === 'object' ? String(payload.theme || '') : '';
      return applyTitleBarTheme(theme);
    },
    false,
  );
  // Масштаб интерфейса окна: только 100/110/125/150/200%, остальное — отказ.
  handleTrusted(
    'he:set-ui-zoom',
    (event, percent) => {
      if (!ipcValidators.isAllowedUiZoom(percent, UI_ZOOM_PERCENTS)) return { ok: false };
      try {
        const sender = event && event.sender;
        if (!sender || (typeof sender.isDestroyed === 'function' && sender.isDestroyed())) return { ok: false };
        sender.setZoomFactor(percent / 100);
        currentUiZoomPercent = percent;
        return { ok: true, percent };
      } catch {
        return { ok: false };
      }
    },
    { ok: false },
  );

  // Мультиокно (W5-52): открыть маршрут вкладки в отдельном окне. Только
  // доверенный renderer (app://, проверка в handleTrusted), строгий белый список и лимит окон.
  handleTrusted(
    'he:open-new-window',
    (_event, route) => {
      const normalized = normalizeContentWindowRoute(route);
      if (!normalized) return { ok: false, error: 'invalid-route' };
      for (const win of Array.from(contentWindows)) {
        if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) contentWindows.delete(win);
      }
      if (contentWindows.size >= MAX_CONTENT_WINDOWS) return { ok: false, error: 'limit' };
      try {
        const win = openContentWindow(normalized);
        return win ? { ok: true } : { ok: false, error: 'open-failed' };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { ok: false, error: 'forbidden' },
  );

  handleTrusted(
    'he:print-html',
    async (_event, payload) => {
      const validated = ipcValidators.validatePrintHtmlPayload(payload, { maxBytes: MAX_PRINT_HTML_BYTES });
      if (!validated.ok) return { printed: false, error: validated.error };
      const html = validated.html;
      const tmpFile = path.join(app.getPath('temp'), `he-print-${Date.now()}-${crypto.randomUUID()}.html`);
      try {
        await fsp.writeFile(tmpFile, html, 'utf8');
      } catch (error) {
        return { printed: false, error: String(error?.message || error) };
      }
      return new Promise((resolve) => {
        let printWindow = null;
        let settled = false;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          try {
            if (printWindow && !printWindow.isDestroyed()) printWindow.close();
          } catch {
            /* ignore */
          }
          fsp.unlink(tmpFile).catch(() => {});
          resolve(result);
        };
        try {
          printWindow = new BrowserWindow({
            show: false,
            width: 900,
            height: 800,
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
          });
          printWindow.webContents.once('did-finish-load', () => {
            setTimeout(() => {
              try {
                printWindow.webContents.print({ silent: false, printBackground: true }, (success, failureReason) => {
                  finish({
                    printed: Boolean(success),
                    ...(success ? {} : { canceled: /cancel/i.test(String(failureReason || '')) }),
                  });
                });
              } catch (error) {
                finish({ printed: false, error: String(error?.message || error) });
              }
            }, 150);
          });
          printWindow.webContents.once('did-fail-load', (_e, code, description) => {
            finish({ printed: false, error: `${code}: ${description}` });
          });
          printWindow
            .loadFile(tmpFile)
            .catch((error) => finish({ printed: false, error: String(error?.message || error) }));
        } catch (error) {
          finish({ printed: false, error: String(error?.message || error) });
        }
      });
    },
    { printed: false, error: 'forbidden' },
  );

  handleTrusted(
    'he:open-external',
    async (_event, payload) => {
      const url = ipcValidators.normalizeExternalUrl(payload?.url);
      if (!url) return false;
      try {
        await shell.openExternal(url);
        return true;
      } catch {
        return false;
      }
    },
    false,
  );

  handleTrusted(
    'he:open-data-folder',
    async () => {
      try {
        const err = await shell.openPath(app.getPath('userData'));
        return !err;
      } catch {
        return false;
      }
    },
    false,
  );

  // Локальная диагностика (W5-53): текст бандла JSONL-журналов и открытие
  // папки userData/diagnostics в проводнике. Сети нет; только origin приложения.
  handleTrusted(
    'he:diag-bundle',
    () => {
      try {
        const dir = diagnosticsDir();
        return {
          ok: true,
          text: buildDiagnosticsBundle(dir, {
            appVersion: app.getVersion(),
            platform: process.platform,
            crashDumps: listCrashDumps(crashDumpsDir()),
          }),
          dir,
        };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { ok: false, error: 'forbidden' },
  );
  handleTrusted(
    'he:diag-open-folder',
    async () => {
      try {
        const dir = diagnosticsDir();
        fs.mkdirSync(dir, { recursive: true });
        const err = await shell.openPath(dir);
        return { ok: !err, error: err || '' };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { ok: false, error: 'forbidden' },
  );

  // Нативный Windows Hello (WinRT UserConsentVerifier, W5-51): доступность и
  // подтверждение личности. Только из окна приложения (app://); PIN и WebAuthn
  // остаются, Hello — дополнительный фактор и не шифрует IndexedDB.
  handleTrusted(
    'he:hello-availability',
    async () => {
      const r = await helloConsent.runHelloAvailability();
      return { status: r.status, ok: r.ok };
    },
    { status: 'unknown', ok: false },
  );
  handleTrusted(
    'he:hello-verify',
    async (_event, reason) => {
      const r = await helloConsent.runHelloVerify(typeof reason === 'string' ? reason : '');
      return { status: r.status, ok: r.ok };
    },
    { status: 'unknown', ok: false },
  );

  handleTrusted('he:get-update-state', () => publicUpdateStatus(), null);
  handleTrusted('he:get-update-history', () => readPublicUpdateHistory(), []);
  handleTrusted(
    'he:check-update',
    async () => {
      try {
        return await runUpdateCheck({ manual: true });
      } catch (error) {
        return updateErrorStatus('unknown', String(error?.message || error), updateStatus?.latestVersion || '');
      }
    },
    null,
  );
  handleTrusted(
    'he:install-update',
    async () => {
      try {
        return await installUpdateNow({ restart: true });
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { ok: false, error: 'forbidden' },
  );
  handleTrusted(
    'he:get-update-rollback',
    async () => {
      try {
        return await getUpdateRollbackInfo();
      } catch {
        return { rollback: null, heldVersion: rollbackSkippedVersion || '' };
      }
    },
    { rollback: null, heldVersion: '' },
  );
  handleTrusted(
    'he:install-rollback',
    async () => {
      try {
        return await installRollbackNow();
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { ok: false, error: 'forbidden' },
  );
  handleTrusted(
    'he:get-idle-seconds',
    () => {
      try {
        const value = powerMonitor.getSystemIdleTime();
        return Number.isFinite(value) && value >= 0 ? value : 0;
      } catch {
        return 0;
      }
    },
    0,
  );

  handleTrusted(
    'he:consume-deep-link',
    () => {
      const launch = pendingDeepLink;
      pendingDeepLink = null;
      return launch;
    },
    null,
  );

  handleTrusted('he:get-reminder-task-status', () => readReminderTaskInfo(), null);
  handleTrusted(
    'he:sync-reminder-tasks',
    async () => {
      try {
        return await syncReminderTasksNow();
      } catch {
        return readReminderTaskInfo();
      }
    },
    null,
  );

  handleTrusted(
    'he:speech-caps',
    async () => {
      const caps = await getSpeechCapabilities();
      return {
        ok: caps.ok === true,
        recognizers:
          Array.isArray(caps.recognizers) && caps.recognizers.length > 0
            ? caps.recognizers.slice(0, speechCaps.MAX_RECOGNIZERS).map((r) => ({
                culture: String(r.culture || ''),
                name: String(r.name || '').slice(0, 120),
              }))
            : [],
        error: String(caps.error || '').slice(0, 300),
      };
    },
    { ok: false, recognizers: [], error: 'forbidden' },
  );

  handleTrusted('he:speech-recognize', async (_event, payload) => recognizeSpeechWav(payload), {
    ok: false,
    text: '',
    error: 'forbidden',
  });

  handleTrusted(
    'he:find-in-page',
    (event, payload) => {
      try {
        const request = ipcValidators.validateFindInPagePayload(payload, FIND_IN_PAGE_TEXT_MAX);
        if (!request.ok) return { requestId: null };
        const sender = event?.sender;
        const win = sender ? BrowserWindow.fromWebContents(sender) : null;
        if (!win || win.isDestroyed()) return null;
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) return null;
        ensureFindInPageForwarding(wc);
        const requestId = wc.findInPage(request.text, {
          forward: request.forward,
          findNext: request.findNext,
        });
        return { requestId: Number.isFinite(requestId) ? requestId : null };
      } catch {
        return null;
      }
    },
    null,
  );

  handleTrusted(
    'he:stop-find-in-page',
    (event, action) => {
      try {
        const sender = event?.sender;
        const win = sender ? BrowserWindow.fromWebContents(sender) : null;
        if (!win || win.isDestroyed()) return false;
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) return false;
        const validAction = ipcValidators.normalizeFindAction(action, FIND_IN_PAGE_ACTIONS);
        wc.stopFindInPage(validAction);
        return true;
      } catch {
        return false;
      }
    },
    false,
  );
}

/* ------------------------------------------------------------------ */
/* Меню                                                                */
/* ------------------------------------------------------------------ */

function buildMenu() {
  const isRu = (app.getLocale() || '').toLowerCase().startsWith('ru');
  const t = (ru, en) => (isRu ? ru : en);
  const template = [
    {
      label: t('Файл', 'File'),
      submenu: [
        {
          label: t('Открыть папку данных', 'Open data folder'),
          click: () => {
            shell.openPath(app.getPath('userData')).catch(() => {});
          },
        },
        {
          label: t('Заблокировать приложение', 'Lock app'),
          click: () => {
            windowsShell.broadcastToWindows(mainWindow, contentWindows, 'he:lock-now');
          },
        },
        { type: 'separator' },
        { label: t('Выход', 'Exit'), role: 'quit' },
      ],
    },
    {
      label: t('Правка', 'Edit'),
      submenu: [
        { label: t('Отменить', 'Undo'), role: 'undo' },
        { label: t('Повторить', 'Redo'), role: 'redo' },
        { type: 'separator' },
        { label: t('Вырезать', 'Cut'), role: 'cut' },
        { label: t('Копировать', 'Copy'), role: 'copy' },
        { label: t('Вставить', 'Paste'), role: 'paste' },
        { label: t('Выделить всё', 'Select all'), role: 'selectAll' },
      ],
    },
    {
      label: t('Вид', 'View'),
      submenu: [
        {
          label: t('Свернуть / развернуть навигацию', 'Toggle navigation sidebar'),
          accelerator: 'CmdOrCtrl+B',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('he:toggle-nav');
            }
          },
        },
        { type: 'separator' },
        { label: t('Обновить', 'Reload'), role: 'reload' },
        { label: t('Во весь экран', 'Toggle fullscreen'), role: 'togglefullscreen' },
        { type: 'separator' },
        { label: t('Увеличить', 'Zoom in'), role: 'zoomIn' },
        { label: t('Уменьшить', 'Zoom out'), role: 'zoomOut' },
        { label: t('Сбросить масштаб', 'Reset zoom'), role: 'resetZoom' },
        ...(app.isPackaged
          ? []
          : [
              { type: 'separator' },
              { label: t('Инструменты разработчика', 'Toggle developer tools'), role: 'toggleDevTools' },
            ]),
      ],
    },
    {
      label: t('Вкладки', 'Tabs'),
      submenu: [
        {
          label: t('Новая вкладка', 'New tab'),
          click: () => sendDesktopCommand('new-tab'),
        },
        {
          label: t('Закрыть вкладку', 'Close tab'),
          click: () => sendDesktopCommand('close-tab'),
        },
        {
          label: t('Вернуть закрытую вкладку', 'Reopen closed tab'),
          click: () => sendDesktopCommand('reopen-tab'),
        },
        { type: 'separator' },
        {
          label: t('Разделить / закрыть сплит', 'Toggle split'),
          click: () => sendDesktopCommand('split-toggle'),
        },
        { type: 'separator' },
        {
          label: t('Быстрый ввод', 'Quick capture'),
          click: () => sendDesktopCommand('quick-capture'),
        },
        {
          label: t('Поиск и команды', 'Search and commands'),
          click: () => sendDesktopCommand('palette'),
        },
      ],
    },
    {
      label: t('Справка', 'Help'),
      submenu: [
        {
          label: t('Проверить обновления', 'Check for updates'),
          click: () => {
            void runUpdateCheck({ manual: true });
          },
        },
        { type: 'separator' },
        {
          label: t('О программе', 'About'),
          click: () => {
            const info = appInfo();
            dialog
              .showMessageBox(mainWindow, {
                type: 'info',
                title: t('О программе', 'About'),
                message: `${APP_NAME} ${info.version}`,
                detail: [
                  t('Нативная версия для Windows (Electron)', 'Native Windows build (Electron)'),
                  `Electron ${info.electron} · Chromium ${info.chrome}`,
                  `${info.platform} ${info.arch} · Windows ${info.osVersion}`,
                ].join('\n'),
                buttons: ['OK'],
              })
              .catch(() => {});
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------------ */
/* Окно, состояние, безопасность                                       */
/* ------------------------------------------------------------------ */

function windowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

/** D-21: атомарная запись JSON (tmp + rename) — окно не оставит битый файл. */
function writeFileAtomicSync(filePath, text) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, filePath);
    return true;
  } catch {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* временный файл не создан или уже удалён */
    }
    return false;
  }
}

/** Окно целиком в пределах хотя бы одного монитора (иначе координаты не восстанавливаем). */
function isWindowBoundsVisible(bounds) {
  try {
    const displays = screen.getAllDisplays();
    return displays.some((display) => {
      const area = display.workArea;
      return (
        bounds.x < area.x + area.width &&
        bounds.x + bounds.width > area.x &&
        bounds.y < area.y + area.height &&
        bounds.y + bounds.height > area.y
      );
    });
  } catch {
    return false;
  }
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(windowStatePath(), 'utf8');
    const state = JSON.parse(raw);
    const bounds = ipcValidators.normalizeWindowBoundsState(state, { minWidth: 420, minHeight: 520 });
    if (!bounds) return null;
    if (!isWindowBoundsVisible(bounds))
      return { width: bounds.width, height: bounds.height, isMaximized: bounds.isMaximized };
    return bounds;
  } catch {
    return null;
  }
}

function saveWindowState(win) {
  try {
    if (!win || win.isDestroyed()) return;
    const bounds = win.getNormalBounds();
    const state = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: win.isMaximized(),
    };
    writeFileAtomicSync(windowStatePath(), JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

/* D-13: сохранение/восстановление геометрии каждого вторичного окна (ключ — tab). */
function contentWindowStatesPath() {
  return path.join(app.getPath('userData'), CONTENT_WINDOW_STATE_FILE);
}

function readContentWindowStates() {
  try {
    const parsed = JSON.parse(fs.readFileSync(contentWindowStatesPath(), 'utf8'));
    const windows =
      parsed && typeof parsed === 'object' && parsed.windows && typeof parsed.windows === 'object'
        ? parsed.windows
        : {};
    const out = {};
    for (const key of Object.keys(windows)) {
      if (!WINDOW_ROUTE_TABS.has(key)) continue;
      const bounds = ipcValidators.normalizeWindowBoundsState(windows[key], { minWidth: 720, minHeight: 540 });
      if (bounds) out[key] = bounds;
    }
    return out;
  } catch {
    return {};
  }
}

function loadContentWindowState(key) {
  if (typeof key !== 'string' || !WINDOW_ROUTE_TABS.has(key)) return null;
  const states = readContentWindowStates();
  const bounds = states[key];
  if (!bounds) return null;
  return isWindowBoundsVisible(bounds)
    ? bounds
    : { width: bounds.width, height: bounds.height, isMaximized: bounds.isMaximized };
}

function saveContentWindowState(key, win) {
  try {
    if (typeof key !== 'string' || !WINDOW_ROUTE_TABS.has(key)) return;
    if (!windowsShell.isWindowAlive(win)) return;
    const bounds = win.getNormalBounds();
    const states = readContentWindowStates();
    states[key] = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: win.isMaximized() === true,
    };
    writeFileAtomicSync(contentWindowStatesPath(), JSON.stringify({ version: 1, windows: states }));
  } catch {
    /* геометрия вторичного окна не критична */
  }
}

function openExternalSafe(url) {
  const safeUrl = ipcValidators.normalizeExternalUrl(url, { allowMsSettings: false });
  if (!safeUrl) return false;
  shell.openExternal(safeUrl).catch(() => {});
  return true;
}

/** Точная проверка origin приложения (не путать с app://healthengine.local.evil). */
function isAppOriginUrl(raw) {
  return ipcValidators.isAppOriginUrl(raw, { scheme: APP_SCHEME, host: APP_HOST });
}

/** D-13: сообщить конкретному окну о скрытии/возврате (своё событие каждому). */
function notifyWindowVisibility(win, state) {
  try {
    if (!windowsShell.isWindowAlive(win)) return;
    const wc = win.webContents;
    if (wc && !wc.isDestroyed()) wc.send('he:window-visibility', state);
  } catch {
    /* окно уже закрывается */
  }
}

/** D-14: popup-окна запрещены; внешние ссылки — в системный браузер. */
function wireWindowOpenHandler(win) {
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    const decision = ipcValidators.classifyWindowOpen(url, { isAppOrigin: isAppOriginUrl });
    if (decision.externalUrl) openExternalSafe(decision.externalUrl);
    return { action: 'deny' };
  });
}

/** Общие guard'ы навигации окна: will-navigate и запрет webview. */
function wireWindowNavigationGuards(win) {
  wireWindowOpenHandler(win);
  const wc = win.webContents;
  wc.on('will-navigate', (event, url) => {
    if (typeof url !== 'string' || !isAppOriginUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  wc.on('will-attach-webview', (event) => event.preventDefault());
}

/** D-18: неотвечающий renderer пишем в JSONL (для главного и вторичных окон). */
function wireUnresponsiveDiagnostics(win) {
  win.on('unresponsive', () => {
    diagLog('unresponsive', {
      url: safeWebContentsUrl(win.webContents),
      windowId: typeof win.id === 'number' ? win.id : 0,
    });
  });
}

function configureSession() {
  const allowedPermissions = new Set(['notifications', 'media', 'fullscreen', 'clipboard-read']);
  const permissionAllowed = (webContents, permission) => {
    if (!allowedPermissions.has(permission)) return false;
    try {
      const url = typeof webContents?.getURL === 'function' ? webContents.getURL() : '';
      return typeof url === 'string' && isAppOriginUrl(url);
    } catch {
      return false;
    }
  };
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permissionAllowed(webContents, permission));
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
    permissionAllowed(webContents, permission),
  );
  // <a download> (веб-экспорт) в Electron должен предлагать «Сохранить как».
  session.defaultSession.on('will-download', (_event, item) => {
    try {
      const downloads = app.getPath('downloads');
      item.setSaveDialogOptions({ defaultPath: path.join(downloads, safeFileName(item.getFilename(), 'download')) });
    } catch {
      /* ignore */
    }
  });
}

/**
 * Валидация маршрута вкладки для вторичного окна (W5-52): tab — только из
 * белого списка разделов рабочего пространства, subTab ≤ 120, title ≤ 80.
 * Любое нарушение → null (`invalid-route`).
 */
function normalizeContentWindowRoute(raw) {
  return ipcValidators.normalizeWindowRoute(raw, {
    allowedTabs: WINDOW_ROUTE_TABS,
    maxSubTab: WINDOW_ROUTE_SUBTAB_MAX,
    maxTitle: WINDOW_ROUTE_TITLE_MAX,
  });
}

/**
 * Вторичное окно с тем же web-билдом и preload (W5-52). Маршрут отдаётся
 * renderer'у событием `he:window-route` после загрузки; окно учитывается в
 * реестре `contentWindows`, чтобы лимит и закрытие при выходе работали.
 * D-13: своя геометрия (сохраняется/восстанавливается по tab), события
 * visibility, overlay-тема и общий zoom; D-14: popup-окна запрещены.
 */
function openContentWindow(route) {
  const stateKey = route && typeof route.tab === 'string' ? route.tab : '';
  const savedState = loadContentWindowState(stateKey);
  const geometry = savedState
    ? {
        width: savedState.width,
        height: savedState.height,
        ...(typeof savedState.x === 'number' ? { x: savedState.x } : {}),
        ...(typeof savedState.y === 'number' ? { y: savedState.y } : {}),
      }
    : { width: 1100, height: 760 };
  const win = new BrowserWindow({
    ...geometry,
    minWidth: 720,
    minHeight: 540,
    show: false,
    backgroundColor: windowsShell.windowBackgroundForTheme(currentTitleBarTheme),
    icon: iconPath(),
    title: (route && route.title) || APP_NAME,
    autoHideMenuBar: true,
    // Та же схема окна, что у главного: внутренний DesktopTitleBar рисует
    // заголовок/крошки, системные кнопки — titleBarOverlay (без двойной полосы).
    titleBarStyle: 'hidden',
    titleBarOverlay: windowsShell.titleBarOverlayForTheme(currentTitleBarTheme),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // D-19: вторичные окна не держат рендерер активным в фоне — троттлинг
      // Chromium включён (таймеры тренировок/напоминаний живут в главном окне и main).
      backgroundThrottling: true,
    },
  });
  contentWindows.add(win);
  try {
    win.webContents.setZoomFactor(currentUiZoomPercent / 100);
  } catch {
    /* окно ещё не готово — zoom применится при следующем set-ui-zoom */
  }
  const payload = {
    tab: route.tab,
    subTab: route.subTab === undefined ? null : route.subTab,
    ...(route.title ? { title: route.title } : {}),
  };
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      if (savedState && savedState.isMaximized) win.maximize();
      win.show();
    }
  });
  win.webContents.on('did-finish-load', () => {
    try {
      if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('he:window-route', payload);
      }
    } catch {
      /* окно закрывается */
    }
  });
  let contentSaveTimer = null;
  const scheduleContentSave = () => {
    if (contentSaveTimer) clearTimeout(contentSaveTimer);
    contentSaveTimer = setTimeout(() => {
      contentSaveTimer = null;
      saveContentWindowState(stateKey, win);
    }, 400);
  };
  win.on('resize', scheduleContentSave);
  win.on('move', scheduleContentSave);
  win.on('maximize', scheduleContentSave);
  win.on('unmaximize', scheduleContentSave);
  win.on('close', () => {
    if (contentSaveTimer) {
      clearTimeout(contentSaveTimer);
      contentSaveTimer = null;
    }
    saveContentWindowState(stateKey, win);
  });
  win.on('closed', () => {
    contentWindows.delete(win);
  });
  wireWindowNavigationGuards(win);
  wireUnresponsiveDiagnostics(win);
  // D-13: видимость конкретного вторичного окна — в его собственный renderer.
  win.on('hide', () => notifyWindowVisibility(win, 'hidden'));
  win.on('minimize', () => notifyWindowVisibility(win, 'hidden'));
  win.on('show', () => notifyWindowVisibility(win, 'visible'));
  win.on('restore', () => notifyWindowVisibility(win, 'visible'));
  win.loadURL(`${APP_ORIGIN}/index.html`).catch((error) => {
    console.error('[desktop] failed to load content window:', error);
    diagLog('app-load-error', { error: String(error?.message || error) });
  });
  return win;
}

function createWindow() {
  const state = loadWindowState();
  mainWindow = new BrowserWindow({
    width: state?.width ?? 1280,
    height: state?.height ?? 860,
    ...(state && typeof state.x === 'number' ? { x: state.x } : {}),
    ...(state && typeof state.y === 'number' ? { y: state.y } : {}),
    minWidth: 420,
    minHeight: 520,
    show: false,
    backgroundColor: windowsShell.windowBackgroundForTheme(currentTitleBarTheme),
    title: APP_NAME,
    icon: iconPath(),
    // Собственная строка заголовка (48px) с нативными кнопками окна через
    // Window Controls Overlay: приложение рисует поиск/команды/историю, а
    // свернуть/развернуть/закрыть остаются системными (Aero Snap и т.д.).
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: windowsShell.titleBarOverlayForTheme(currentTitleBarTheme),
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // D-19: главное окно держим без троттлинга фоновых таймеров — в нём идут
      // таймеры тренировок/отдыха и напоминаний, а сворачивание в трей не должно
      // их тормозить; вторичные окна (openContentWindow) троттлятся.
      backgroundThrottling: false,
    },
  });

  if (state?.isMaximized) mainWindow.maximize();

  let saveTimer = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(mainWindow), 400);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('maximize', scheduleSave);
  mainWindow.on('unmaximize', scheduleSave);
  mainWindow.on('close', (event) => {
    saveWindowState(mainWindow);
    if (!isQuitting && getDesktopSettings().closeToTray === true && tray && !tray.isDestroyed()) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // Автозапуск при входе в Windows: стартуем свёрнутыми в трей.
    if (startedFromAutostart && getDesktopSettings().closeToTray === true && tray && !tray.isDestroyed()) return;
    mainWindow.show();
  });

  const wc = mainWindow.webContents;
  wc.on('destroyed', () => {
    resetWakeLockState();
  });
  wireUnresponsiveDiagnostics(mainWindow);
  // backgroundThrottling:false держит visibilityState='visible' даже в трее,
  // поэтому о скрытии/возврате окна сообщаем из main-процесса.
  mainWindow.on('hide', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility(mainWindow, 'hidden');
  });
  mainWindow.on('minimize', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility(mainWindow, 'hidden');
  });
  mainWindow.on('show', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility(mainWindow, 'visible');
  });
  mainWindow.on('restore', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility(mainWindow, 'visible');
  });
  wireWindowNavigationGuards(mainWindow);
  const markRendererReady = () => {
    desktopRendererReady = true;
    if (pendingDeepLink) sendDeepLink(pendingDeepLink);
    // Thumbar/overlay могли не примениться до готовности окна — повторяем
    // (идемпотентно: updateTaskbarIntegration кэширует ключ состояния).
    updateTaskbarIntegration(mainWindow, updateStatus);
  };
  wc.on('did-start-loading', () => {
    desktopRendererReady = false;
  });
  wc.on('dom-ready', markRendererReady);
  wc.on('did-finish-load', markRendererReady);
  wc.on('did-stop-loading', markRendererReady);

  updateTaskbarIntegration(mainWindow, updateStatus);
  mainWindow.loadURL(`${APP_ORIGIN}/index.html`).catch((error) => {
    console.error('[desktop] failed to load app:', error);
    diagLog('app-load-error', { error: String(error?.message || error) });
  });
}

// Один экземпляр приложения: второй запуск фокусирует уже открытое окно
// (или, если это запуск Планировщиком `--fire-reminder <id>`, показывает напоминание).
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const reminderId = parseFireReminderArg(commandLine);
    if (reminderId !== null) {
      if (remindersRestored) handleSecondInstanceReminder(reminderId);
      else pendingReminderFireId = reminderId;
      return;
    }
    const deepLink = parseDeepLinkArg(commandLine);
    if (deepLink && handleDeepLinkUrl(deepLink, 'second-instance')) return;
    focusMainWindow();
  });
  // Диагностика падений процессов Electron/WinRT (W5-53): пишем только
  // причину/код/URL без пользовательских данных; см. diagnostics-log.cjs.
  app.on('render-process-gone', (_event, webContents, details) => {
    const exitCode = Number(details?.exitCode);
    const payload = {
      reason: details?.reason || '',
      exitCode: Number.isFinite(exitCode) ? exitCode : 0,
      url: safeWebContentsUrl(webContents),
    };
    diagLog('render-process-gone', payload);
    // D-18: предлагаем перезагрузить окно после падения renderer-процесса.
    const dialogContent = ipcValidators.buildCrashDialogContent(payload, {
      isQuitting,
      locale: app.getLocale(),
    });
    if (!dialogContent.offerReload) return;
    let owner = null;
    try {
      owner = webContents ? BrowserWindow.fromWebContents(webContents) : null;
    } catch {
      owner = null;
    }
    const parent = owner && !owner.isDestroyed() ? owner : null;
    let pending;
    try {
      pending = parent
        ? dialog.showMessageBox(parent, dialogContent.options)
        : dialog.showMessageBox(dialogContent.options);
    } catch {
      return;
    }
    Promise.resolve(pending)
      .then((result) => {
        if (!result || result.response !== 0) return;
        try {
          if (owner && !owner.isDestroyed()) owner.webContents.reload();
        } catch {
          /* окно уже закрыто */
        }
      })
      .catch(() => {
        /* диалог недоступен (headless/закрытие) — приложение продолжает работу */
      });
  });
  app.on('child-process-gone', (_event, details) => {
    const exitCode = Number(details?.exitCode);
    diagLog('child-process-gone', {
      type: details?.type || '',
      reason: details?.reason || '',
      exitCode: Number.isFinite(exitCode) ? exitCode : 0,
      serviceName: details?.serviceName || '',
      name: details?.name || '',
    });
  });
  app.on('will-quit', () => {
    try {
      globalShortcut.unregisterAll();
    } catch {
      /* ignore */
    }
    quickCaptureShortcutRegistered = false;
  });
  app.on('before-quit', () => {
    isQuitting = true;
    // Мультиокно (W5-52): при реальном выходе закрываем и вторичные окна
    // (свёрнутое в трей главное окно выход не инициирует — isQuitting=false).
    for (const win of Array.from(contentWindows)) {
      try {
        if (win && !win.isDestroyed()) win.close();
      } catch {
        /* окно уже закрывается */
      }
    }
    if (updateSpawned) return;
    if (
      updateInstaller &&
      updateStatus &&
      updateStatus.phase === 'ready' &&
      updateStatus.checksumVerified === true &&
      updateStatus.canRestart === true &&
      !updateDryRun()
    ) {
      try {
        const child = spawn(updateInstaller.path, updater.installerArgs(false), {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.on('error', () => {});
        child.unref();
        updateSpawned = true;
      } catch {
        /* установка при выходе не должна мешать закрытию приложения */
      }
    }
  });

  app.whenReady().then(async () => {
    if (fireReminderArg !== null) {
      // Запуск из Планировщика Windows при полностью закрытом приложении:
      // показываем уведомление без окна, обновляем задания (снятая разовая запись
      // не должна остаться в Планировщике), даём Windows показать тост и выходим.
      const fired = handleHeadlessReminderFire(fireReminderArg);
      const finish = () => {
        isQuitting = true;
        app.quit();
      };
      if (fired && reminderTaskSchedulerEnabled()) {
        const startedAt = Date.now();
        void syncReminderTasks({
          entries: loadReminderEntries(remindersStorePath()),
          exePath: process.execPath,
          skip: false,
        })
          .then((result) => recordReminderSyncResult(result))
          .catch((error) =>
            recordReminderSyncResult({
              ok: false,
              expected: 0,
              registered: 0,
              missing: [],
              error: String(error?.message || error),
            }),
          )
          .finally(() => {
            setTimeout(finish, Math.max(0, 1800 - (Date.now() - startedAt)));
          });
      } else {
        setTimeout(finish, 1800);
      }
      return;
    }
    protocol.handle(APP_SCHEME, serveAppProtocol);
    configureSession();
    registerIpc();
    updateStatus = baseUpdateStatus();
    buildMenu();
    desktopSettings = loadDesktopSettingsFile(desktopSettingsPath());
    applyLoginItemSettings(desktopSettings);
    if (desktopSettings.quickCaptureHotkey === true) applyQuickCaptureShortcut(true);
    registerDeepLinkProtocol();
    if (deepLinkArg) {
      const launch = parseDeepLinkUrl(deepLinkArg);
      diagLog('deep-link', {
        ok: Boolean(launch),
        target: launch ? launch.target : '',
        source: 'startup',
      });
      if (launch) pendingDeepLink = launch;
    }
    createTray();
    createWindow();
    // D-20: тема «Системная» — при смене схемы Windows сразу пересчитываем
    // titleBarOverlay/фон окон, выбравших системный режим.
    try {
      nativeTheme.on('updated', refreshSystemThemeWindows);
    } catch {
      /* nativeTheme недоступен */
    }
    // Jump List Windows: правый клик по иконке в панели задач → быстрые переходы.
    windowsShell.applyJumpList(app, { execPath: process.execPath, iconPath: process.execPath });
    restorePersistedReminders();
    loadFiredReminderCache();
    // Единый обработчик активаций тостов Windows регистрируем ПОСЛЕ
    // восстановления напоминаний: Electron вызывает его сразу, если активация
    // уже произошла (холодный старт из тоста), а «Отложить» перезаписывает
    // scheduled-notifications.json — до restore это стёрло бы остальные записи.
    if (process.platform === 'win32' && typeof Notification.handleActivation === 'function') {
      try {
        Notification.handleActivation((details) => {
          try {
            const resolved = notificationActions.resolveToastActivation({ details });
            if (resolved.action) handleReminderToastAction(resolved.action, resolved.id);
            else focusMainWindow();
          } catch {
            /* активация уведомления не должна ронять приложение */
          }
        });
      } catch {
        /* старые версии Electron без handleActivation */
      }
    }
    // Подчищаем временные WAV диктовки, оставшиеся после аварийного выхода.
    void fsp.rm(path.join(app.getPath('userData'), 'speech-tmp'), { recursive: true, force: true }).catch(() => {
      /* папки могло не быть */
    });
    // Восстановление проверенного установщика (SHA-256 + Authenticode) может
    // занимать секунды на большом файле — окно и трей уже созданы, запуск не ждём.
    updateRestorePromise = restoreUpdateState()
      .then(() => {
        sendUpdateStatus();
        rebuildTrayMenu();
        updateTaskbarIntegration(mainWindow, updateStatus);
      })
      .catch(() => {
        /* состояние обновления останется idle — следующая проверка повторит */
      });
    setupUpdateChecks();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

module.exports = { APP_ID, APP_NAME, APP_ORIGIN, nextOccurrence };
