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
  dialog,
  ipcMain,
  nativeImage,
  net,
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
const { Readable } = require('node:stream');
const { nextOccurrence } = require('./schedule.cjs');
const {
  loadEntries: loadReminderEntries,
  saveEntries: saveReminderEntries,
  planRestore: planReminderRestore,
} = require('./reminder-store.cjs');
const {
  AUTOSTART_FLAG,
  loadSettings: loadDesktopSettingsFile,
  saveSettings: saveDesktopSettingsFile,
} = require('./desktop-settings.cjs');

const APP_ID = 'com.healthengine.app';
const APP_NAME = 'Health Engine';
const APP_SCHEME = 'app';
const APP_HOST = 'healthengine.local';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const MAX_TIMER_DELAY = 2147483647;
const MAX_TEXT_BYTES = 512 * 1024 * 1024;
const MENU_CHECK_UPDATES = 'he:menu-check-updates';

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

// CSP: приложение полностью локальное (app:), сеть только https для API
// (Supabase, Vercel, GitHub) и ws для realtime. Blob/data нужны для worker'ов
// OCR/PDF/3D и превью. Inline-скрипты/стили — встроенный boot-watchdog и
// инлайн-стили React.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self' app: data: blob: https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' app: https://telegram.org",
  "style-src 'self' 'unsafe-inline' app:",
  "img-src 'self' app: data: blob: https:",
  "media-src 'self' app: data: blob: https:",
  "font-src 'self' app: data:",
  "connect-src 'self' app: data: blob: https: http: ws: wss:",
  "worker-src 'self' app: blob: data:",
  "child-src 'self' app: blob: data:",
  "frame-src 'self' app: blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

let mainWindow = null;
let tray = null;
let updateDownloadInFlight = false;
let desktopSettings = null;
let isQuitting = false;
let wakeLockBlockerId = null;
let wakeLockWanted = false;
const startedFromAutostart = process.argv.includes(AUTOSTART_FLAG);
const isTestProfile = Boolean(process.env.HE_DESKTOP_USER_DATA);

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
    if (stat.isFile()) return { file: candidate, size: stat.size };
    if (stat.isDirectory()) {
      const indexFile = path.join(candidate, 'index.html');
      const indexStat = fs.statSync(indexFile);
      if (indexStat.isFile()) return { file: indexFile, size: indexStat.size };
    }
  } catch {
    /* ниже — SPA-фолбэк/404 */
  }
  const hasExtension = path.extname(relative) !== '';
  if (!hasExtension) {
    const indexFile = path.join(root, 'index.html');
    try {
      const stat = fs.statSync(indexFile);
      if (stat.isFile()) return { file: indexFile, size: stat.size, spa: true };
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

async function serveAppProtocol(request) {
  const resolved = resolveBundledFile(request.url);
  if (resolved.error) {
    return new Response(resolved.error === 404 ? 'Not found' : 'Bad request', {
      status: resolved.error,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const { file, size } = resolved;
  const ext = path.extname(file).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const headers = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
  };
  if (ext === '.html') headers['content-security-policy'] = CONTENT_SECURITY_POLICY;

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
  const raw = String(name || '').replace(/\\/g, '/');
  const base = path.posix.basename(raw);
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/[\s.]+$/g, '')
    .trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned.slice(0, 160) : fallback;
}

function backupFileName(name) {
  const safe = safeFileName(name, 'backup.json');
  return /^[A-Za-z0-9._-]{1,120}$/.test(safe) ? safe : safe.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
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
  const menu = Menu.buildFromTemplate([
    {
      label: t('Открыть Health Engine', 'Open Health Engine'),
      click: focusMainWindow,
    },
    {
      label: t('Проверить обновления', 'Check for updates'),
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(MENU_CHECK_UPDATES);
        }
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
  desktopSettings = saveDesktopSettingsFile(desktopSettingsPath(), patch && typeof patch === 'object' ? patch : {});
  applyLoginItemSettings(desktopSettings);
  rebuildTrayMenu();
  return desktopSettings;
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

function showNotification(title, body) {
  const safeTitle = cleanText(title, 200) || APP_NAME;
  const safeBody = cleanText(body, 1000);
  try {
    if (typeof Notification.isSupported === 'function' && !Notification.isSupported()) return false;
    const icon = iconPath();
    const notification = new Notification({
      title: safeTitle,
      body: safeBody,
      ...(icon ? { icon } : {}),
    });
    notification.on('click', focusMainWindow);
    notification.show();
    return true;
  } catch {
    return false;
  }
}

function clearScheduled(id) {
  const entry = scheduledNotifications.get(id);
  if (!entry) return;
  if (entry.timer) clearTimeout(entry.timer);
  scheduledNotifications.delete(id);
}

function persistReminders() {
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
      });
    } else if (entry.kind === 'recurring') {
      entries.push({
        id,
        kind: 'recurring',
        title: entry.title,
        body: entry.body,
        ...entry.spec,
        createdAt: entry.createdAt,
      });
    }
  }
  saveReminderEntries(remindersStorePath(), entries);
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
    showNotification(live.title, live.body);
    const next = nextOccurrence(Date.now(), live.spec);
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
    showNotification(safeTitle, safeBody);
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

function restorePersistedReminders() {
  const entries = loadReminderEntries(remindersStorePath());
  if (!entries.length) return;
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
    });
    armAt(item.id, item.fireAt, () => {
      const live = scheduledNotifications.get(item.id);
      if (live && live.kind === 'once') scheduledNotifications.delete(item.id);
      showNotification(title, body);
      persistReminders();
    });
  }
  // Убираем с диска истёкшие/битые записи, оставляя актуальные.
  persistReminders();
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

function registerIpc() {
  ipcMain.on('he:get-info-sync', (event) => {
    event.returnValue = appInfo();
  });
  ipcMain.handle('he:get-info', () => appInfo());

  ipcMain.handle('he:save-file', async (event, payload) => {
    const fileName = safeFileName(payload?.suggestedName);
    const encoding = payload?.encoding === 'base64' ? 'base64' : 'utf8';
    if (typeof payload?.data !== 'string') return { saved: false, error: 'Нет данных для сохранения' };
    if (payload.data.length > MAX_TEXT_BYTES) return { saved: false, error: 'Файл слишком большой' };
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    try {
      const result = await dialog.showSaveDialog(win, {
        title: 'Сохранить файл',
        defaultPath: path.join(app.getPath('documents'), fileName),
        filters: saveDialogFilters(fileName),
      });
      if (result.canceled || !result.filePath) return { saved: false, canceled: true };
      if (encoding === 'base64') {
        await fsp.writeFile(result.filePath, Buffer.from(payload.data, 'base64'));
      } else {
        await fsp.writeFile(result.filePath, payload.data, 'utf8');
      }
      return { saved: true, path: result.filePath };
    } catch (error) {
      return { saved: false, error: String(error?.message || error) };
    }
  });

  ipcMain.handle('he:app-data-write', async (_event, payload) => {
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
  });

  ipcMain.handle('he:app-data-read', async (_event, payload) => {
    try {
      const dir = path.join(app.getPath('userData'), 'backups');
      const text = await fsp.readFile(path.join(dir, backupFileName(payload?.name)), 'utf8');
      return text;
    } catch {
      return null;
    }
  });

  ipcMain.handle('he:notify', (_event, payload) => {
    return showNotification(payload?.title, payload?.body);
  });

  ipcMain.handle('he:schedule-notification', (_event, payload) => {
    return scheduleOneShot(Number(payload?.id), payload?.title, payload?.body, Number(payload?.atMs));
  });

  ipcMain.handle('he:schedule-recurring-notification', (_event, payload) => {
    return scheduleRecurring(Number(payload?.id), {
      repeat: payload?.repeat,
      hour: Number(payload?.hour),
      minute: Number(payload?.minute),
      weekday: Number(payload?.weekday),
      title: payload?.title,
      body: payload?.body,
    });
  });

  ipcMain.handle('he:cancel-notifications', (_event, payload) => {
    const ids = Array.isArray(payload?.ids) ? payload.ids.slice(0, 1000) : [];
    for (const rawId of ids) {
      const id = Number(rawId);
      if (Number.isInteger(id)) clearScheduled(id);
    }
    persistReminders();
    return true;
  });

  ipcMain.handle('he:get-desktop-settings', () => getDesktopSettings());
  ipcMain.handle('he:set-desktop-settings', (_event, patch) => updateDesktopSettings(patch));
  ipcMain.handle('he:set-wake-lock', (_event, payload) => setWakeLock(payload?.active === true));

  ipcMain.handle('he:print-html', async (_event, payload) => {
    const html = typeof payload?.html === 'string' ? payload.html : '';
    if (!html) return { printed: false, error: 'Нет HTML для печати' };
    const tmpFile = path.join(
      app.getPath('temp'),
      `he-print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`,
    );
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
  });

  ipcMain.handle('he:open-external', async (_event, payload) => {
    const url = typeof payload?.url === 'string' ? payload.url.trim() : '';
    if (!/^(https?:|mailto:|tel:)/i.test(url)) return false;
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('he:open-data-folder', async () => {
    try {
      const err = await shell.openPath(app.getPath('userData'));
      return !err;
    } catch {
      return false;
    }
  });

  ipcMain.handle('he:download-update', async (event, payload) => {
    const url = typeof payload?.url === 'string' ? payload.url.trim() : '';
    if (!isAllowedUpdateUrl(url)) {
      return { ok: false, error: 'Разрешены только установщики Health Engine из GitHub Releases' };
    }
    if (!app.isPackaged) {
      try {
        await shell.openExternal(url);
        return { ok: true, external: true };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    }
    if (updateDownloadInFlight) return { ok: false, error: 'Загрузка обновления уже идёт' };
    updateDownloadInFlight = true;
    try {
      const response = await net.fetch(url, { redirect: 'follow' });
      if (!response.ok || !response.body) {
        return { ok: false, error: `Сервер обновлений ответил HTTP ${response.status}` };
      }
      try {
        const finalUrl = new URL(response.url || url);
        if (finalUrl.protocol !== 'https:' || !isAllowedReleaseAssetHost(finalUrl.hostname)) {
          return { ok: false, error: 'Редирект обновления на недоверенный хост отклонён' };
        }
      } catch {
        return { ok: false, error: 'Некорректный адрес обновления' };
      }
      const total = Number(response.headers.get('content-length') || 0);
      let rawName = 'HealthEngine-Setup.exe';
      try {
        rawName = decodeURIComponent(new URL(url).pathname.split('/').pop() || rawName);
      } catch {
        /* ignore */
      }
      const safeName = safeFileName(rawName, 'HealthEngine-Setup.exe');
      const fileName = /\.exe$/i.test(safeName) ? safeName : `${safeName}.exe`;
      const dir = path.join(app.getPath('temp'), 'HealthEngine-Update');
      await fsp.mkdir(dir, { recursive: true });
      const dest = path.join(dir, fileName);
      const out = fs.createWriteStream(dest);
      let writeError = null;
      out.on('error', (error) => {
        writeError = error;
      });
      const reader = response.body.getReader();
      let received = 0;
      let lastSentAt = 0;
      const sender = event.sender;
      const sendProgress = (force = false) => {
        const now = Date.now();
        if (!force && now - lastSentAt < 200) return;
        lastSentAt = now;
        try {
          if (!sender.isDestroyed()) {
            sender.send('he:update-progress', {
              received,
              total,
              percent: total > 0 ? Math.min(1, received / total) : 0,
            });
          }
        } catch {
          /* окно закрылось */
        }
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          received += chunk.length;
          if (writeError) throw writeError;
          if (!out.write(chunk)) {
            await new Promise((resolve, reject) => {
              out.once('drain', resolve);
              out.once('error', reject);
            });
          }
          sendProgress();
        }
        if (writeError) throw writeError;
        await new Promise((resolve, reject) => {
          out.end((error) => (error ? reject(error) : resolve()));
        });
      } catch (error) {
        try {
          out.destroy();
        } catch {
          /* ignore */
        }
        return { ok: false, error: String(error?.message || error) };
      }
      sendProgress(true);
      const stat = await fsp.stat(dest);
      if (!stat.size) return { ok: false, error: 'Скачанный установщик пуст' };
      const openError = await shell.openPath(dest);
      if (openError) return { ok: false, error: openError };
      // Установщик должен заменить файлы приложения — закрываемся после его запуска.
      setTimeout(() => {
        isQuitting = true;
        try {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
        } catch {
          /* ignore */
        }
        app.quit();
      }, 1500);
      return { ok: true, path: dest };
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    } finally {
      updateDownloadInFlight = false;
    }
  });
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
      label: t('Справка', 'Help'),
      submenu: [
        {
          label: t('Проверить обновления', 'Check for updates'),
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send(MENU_CHECK_UPDATES);
            }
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

function loadWindowState() {
  try {
    const raw = fs.readFileSync(windowStatePath(), 'utf8');
    const state = JSON.parse(raw);
    if (!state || typeof state !== 'object') return null;
    const width = Number(state.width);
    const height = Number(state.height);
    const x = Number(state.x);
    const y = Number(state.y);
    if (![width, height, x, y].every(Number.isFinite)) return null;
    if (width < 420 || height < 520) return null;
    // Проверяем, что окно не уехало за пределы всех мониторов.
    const displays = screen.getAllDisplays();
    const visible = displays.some((display) => {
      const area = display.workArea;
      return x < area.x + area.width && x + width > area.x && y < area.y + area.height && y + height > area.y;
    });
    if (!visible) return { width, height, isMaximized: state.isMaximized === true };
    return { width, height, x, y, isMaximized: state.isMaximized === true };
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
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(windowStatePath(), JSON.stringify(state), 'utf8');
  } catch {
    /* ignore */
  }
}

function openExternalSafe(url) {
  if (!/^(https?:|mailto:|tel:)/i.test(String(url || ''))) return false;
  shell.openExternal(url).catch(() => {});
  return true;
}

/** Ссылка на обновление — только установщик Health Engine из GitHub Releases. */
function isAllowedUpdateUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return false;
    if (!url.pathname.startsWith('/thodstein/BodyBuildHealth/releases/download/')) return false;
    const base = path.posix.basename(url.pathname);
    return /^HealthEngine-Setup-[A-Za-z0-9._-]+\.exe$/i.test(base);
  } catch {
    return false;
  }
}

function isAllowedReleaseAssetHost(hostname) {
  return (
    hostname === 'github.com' ||
    hostname === 'objects.githubusercontent.com' ||
    hostname.endsWith('.githubusercontent.com')
  );
}

function configureSession() {
  const allowedPermissions = new Set(['notifications', 'media', 'fullscreen', 'clipboard-read']);
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => allowedPermissions.has(permission));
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
    backgroundColor: '#050b16',
    title: APP_NAME,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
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
  const notifyWindowVisibility = (state) => {
    try {
      if (!wc.isDestroyed()) wc.send('he:window-visibility', state);
    } catch {
      /* окно уже закрывается */
    }
  };
  // backgroundThrottling:false держит visibilityState='visible' даже в трее,
  // поэтому о скрытии/возврате окна сообщаем из main-процесса.
  mainWindow.on('hide', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility('hidden');
  });
  mainWindow.on('minimize', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility('hidden');
  });
  mainWindow.on('show', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility('visible');
  });
  mainWindow.on('restore', () => {
    syncWakeLockBlocker();
    notifyWindowVisibility('visible');
  });
  wc.setWindowOpenHandler(({ url }) => {
    const target = String(url || '');
    if (target === '' || target === 'about:blank' || target.startsWith(`${APP_ORIGIN}/`) || target === APP_ORIGIN) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 900,
          height: 800,
          backgroundColor: '#0a1628',
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    openExternalSafe(target);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    if (typeof url !== 'string' || !url.startsWith(APP_ORIGIN)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  wc.on('will-attach-webview', (event) => event.preventDefault());

  mainWindow.loadURL(`${APP_ORIGIN}/index.html`).catch((error) => {
    console.error('[desktop] failed to load app:', error);
  });
}

// Один экземпляр приложения: второй запуск фокусирует уже открытое окно.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', focusMainWindow);
  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.whenReady().then(async () => {
    protocol.handle(APP_SCHEME, serveAppProtocol);
    configureSession();
    registerIpc();
    buildMenu();
    desktopSettings = loadDesktopSettingsFile(desktopSettingsPath());
    applyLoginItemSettings(desktopSettings);
    createTray();
    createWindow();
    restorePersistedReminders();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

module.exports = { APP_ID, APP_NAME, APP_ORIGIN, nextOccurrence };
