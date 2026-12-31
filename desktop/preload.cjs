'use strict';

/**
 * Preload для Windows desktop-версии Health Engine.
 *
 * Renderer остаётся в песочнице (contextIsolation + sandbox, без Node.js).
 * Наружу отдаётся только типизированный мост `window.heDesktop`; доступ к
 * файловой системе — через системные диалоги main-процесса, сеть/шелл — с
 * белым списком схем.
 */

const { contextBridge, ipcRenderer } = require('electron');

let info = {
  version: '',
  name: 'Health Engine',
  platform: process.platform,
  arch: process.arch,
  osVersion: '',
  electron: '',
  chrome: '',
  isPackaged: false,
  userData: '',
};
try {
  const syncInfo = ipcRenderer.sendSync('he:get-info-sync');
  if (syncInfo && typeof syncInfo === 'object') info = { ...info, ...syncInfo };
} catch {
  /* ignore */
}

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, payload) => {
    try {
      callback(payload);
    } catch {
      /* ignore */
    }
  };
  ipcRenderer.on(channel, handler);
  return () => {
    try {
      ipcRenderer.removeListener(channel, handler);
    } catch {
      /* ignore */
    }
  };
}

// Мультиокно (W5-52): маршрут вкладки, который main присылает вторичному окну
// после загрузки (`he:window-route`). Событие может прийти раньше подписки
// renderer'а — последний маршрут придерживаем до первого подписчика.
const windowRouteListeners = new Set();
let pendingWindowRoute = null;
ipcRenderer.on('he:window-route', (_event, route) => {
  try {
    if (!route || typeof route !== 'object') return;
    if (windowRouteListeners.size === 0) {
      pendingWindowRoute = route;
      return;
    }
    for (const listener of Array.from(windowRouteListeners)) {
      try {
        listener(route);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
});

function onWindowRoute(callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (route) => callback(route);
  windowRouteListeners.add(listener);
  if (pendingWindowRoute) {
    const route = pendingWindowRoute;
    pendingWindowRoute = null;
    try {
      callback(route);
    } catch {
      /* ignore */
    }
  }
  return () => {
    try {
      windowRouteListeners.delete(listener);
    } catch {
      /* ignore */
    }
  };
}

// Поиск по странице (Ctrl+F): main вызывает webContents.findInPage и присылает
// результаты из события `found-in-page`. Запросы сопоставляем по requestId,
// который вернул main (он же requestId события Electron).
const FIND_IN_PAGE_TIMEOUT_MS = 1500;
const FIND_EARLY_RESULTS_MAX = 32;
let findRequestSeq = 0;
const pendingFindRequests = new Map();
const earlyFindResults = new Map();

function settleFindRequest(requestId, result) {
  const pending = pendingFindRequests.get(requestId);
  if (pending) {
    pendingFindRequests.delete(requestId);
    clearTimeout(pending.timer);
    pending.resolve(result);
    return;
  }
  if (earlyFindResults.size >= FIND_EARLY_RESULTS_MAX) {
    const oldest = earlyFindResults.keys().next().value;
    if (oldest !== undefined) earlyFindResults.delete(oldest);
  }
  earlyFindResults.set(requestId, result);
}

ipcRenderer.on('he:found-in-page', (_event, payload) => {
  try {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.requestId !== 'number' || !Number.isFinite(payload.requestId)) return;
    const matches = Number(payload.matches);
    const activeMatchOrdinal = Number(payload.activeMatchOrdinal);
    settleFindRequest(payload.requestId, {
      matches: Number.isFinite(matches) && matches > 0 ? Math.floor(matches) : 0,
      activeMatchOrdinal:
        Number.isFinite(activeMatchOrdinal) && activeMatchOrdinal > 0 ? Math.floor(activeMatchOrdinal) : 0,
    });
  } catch {
    /* ignore */
  }
});

async function findInPage(text, options) {
  if (typeof text !== 'string' || text.trim().length === 0) return null;
  const requestId = ++findRequestSeq;
  const forward = !(options && options.forward === false);
  const findNext = Boolean(options && options.findNext === true);
  try {
    const response = await ipcRenderer.invoke('he:find-in-page', { requestId, text, forward, findNext });
    if (!response || typeof response !== 'object') return null;
    if (typeof response.requestId !== 'number' || !Number.isFinite(response.requestId)) return null;
    const electronRequestId = response.requestId;
    const early = earlyFindResults.get(electronRequestId);
    if (early) {
      earlyFindResults.delete(electronRequestId);
      return { matches: early.matches, activeMatchOrdinal: early.activeMatchOrdinal };
    }
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingFindRequests.delete(electronRequestId);
        resolve(null);
      }, FIND_IN_PAGE_TIMEOUT_MS);
      pendingFindRequests.set(electronRequestId, { resolve, timer });
    });
  } catch {
    return null;
  }
}

async function stopFindInPage(action) {
  const validAction = action === 'keepSelection' || action === 'activateSelection' ? action : 'clearSelection';
  try {
    return (await ipcRenderer.invoke('he:stop-find-in-page', validAction)) === true;
  } catch {
    return false;
  }
}

contextBridge.exposeInMainWorld('heDesktop', {
  isDesktop: true,
  platform: info.platform,
  arch: info.arch,
  version: info.version,
  versions: { electron: info.electron, chrome: info.chrome },
  getInfo: () => ipcRenderer.invoke('he:get-info'),
  saveTextFile: (suggestedName, text) =>
    ipcRenderer.invoke('he:save-file', { suggestedName, data: String(text ?? ''), encoding: 'utf8' }),
  saveBinaryFile: (suggestedName, base64) =>
    ipcRenderer.invoke('he:save-file', { suggestedName, data: String(base64 ?? ''), encoding: 'base64' }),
  writeAppDataFile: (name, text) =>
    ipcRenderer.invoke('he:app-data-write', { name: String(name ?? ''), text: String(text ?? '') }),
  readAppDataFile: (name) => ipcRenderer.invoke('he:app-data-read', { name: String(name ?? '') }),
  notify: (title, body) => ipcRenderer.invoke('he:notify', { title: String(title ?? ''), body: String(body ?? '') }),
  scheduleNotification: (id, title, body, atMs) =>
    ipcRenderer.invoke('he:schedule-notification', {
      id: Number(id),
      title: String(title ?? ''),
      body: String(body ?? ''),
      atMs: Number(atMs),
    }),
  scheduleRecurringNotification: (spec) =>
    ipcRenderer.invoke('he:schedule-recurring-notification', {
      id: Number(spec?.id),
      title: String(spec?.title ?? ''),
      body: String(spec?.body ?? ''),
      repeat: spec?.repeat,
      hour: Number(spec?.hour),
      minute: Number(spec?.minute),
      weekday: spec?.weekday === undefined ? undefined : Number(spec?.weekday),
    }),
  cancelNotifications: (ids) =>
    ipcRenderer.invoke('he:cancel-notifications', {
      ids: Array.isArray(ids) ? ids.map((id) => Number(id)) : [],
    }),
  printHtml: (html) => ipcRenderer.invoke('he:print-html', { html: String(html ?? '') }),
  openExternal: (url) => ipcRenderer.invoke('he:open-external', { url: String(url ?? '') }),
  openDataFolder: () => ipcRenderer.invoke('he:open-data-folder'),
  getDiagnosticsBundle: () => ipcRenderer.invoke('he:diag-bundle'),
  openDiagnosticsFolder: () => ipcRenderer.invoke('he:diag-open-folder'),
  getUpdateState: () => ipcRenderer.invoke('he:get-update-state'),
  getUpdateHistory: () => ipcRenderer.invoke('he:get-update-history'),
  checkUpdate: () => ipcRenderer.invoke('he:check-update'),
  installUpdate: () => ipcRenderer.invoke('he:install-update'),
  getUpdateRollback: () => ipcRenderer.invoke('he:get-update-rollback'),
  installRollback: () => ipcRenderer.invoke('he:install-rollback'),
  onUpdateStatus: (callback) => subscribe('he:update-status', callback),
  onToggleNav: (callback) => subscribe('he:toggle-nav', callback),
  // Команды нативного меню/трея/глобального хоткея (main → renderer): id строкой.
  onDesktopCommand: (callback) => subscribe('he:desktop-command', (id) => callback(String(id ?? ''))),
  // Глобальный хоткей Quick Capture (Ctrl+Shift+Space) — регистрация в main.
  setGlobalShortcut: (enabled) => ipcRenderer.invoke('he:set-global-shortcut', enabled === true),
  getDesktopSettings: () => ipcRenderer.invoke('he:get-desktop-settings'),
  setDesktopSettings: (patch) =>
    ipcRenderer.invoke(
      'he:set-desktop-settings',
      patch && typeof patch === 'object'
        ? {
            closeToTray: patch.closeToTray,
            startAtLogin: patch.startAtLogin,
            quickCaptureHotkey: patch.quickCaptureHotkey,
            betaChannel: patch.betaChannel,
          }
        : {},
    ),
  setWakeLock: (active) => ipcRenderer.invoke('he:set-wake-lock', { active: active === true }),
  setTitleBarTheme: (theme) => ipcRenderer.invoke('he:set-titlebar-theme', { theme: String(theme ?? '') }),
  setUiZoom: (percent) => ipcRenderer.invoke('he:set-ui-zoom', percent),
  onWindowVisibility: (callback) => subscribe('he:window-visibility', callback),
  getIdleSeconds: () => ipcRenderer.invoke('he:get-idle-seconds'),
  onSystemLock: (callback) => subscribe('he:system-lock', callback),
  onLockNow: (callback) => subscribe('he:lock-now', callback),
  getReminderTaskStatus: () => ipcRenderer.invoke('he:get-reminder-task-status'),
  syncReminderTasks: () => ipcRenderer.invoke('he:sync-reminder-tasks'),
  consumeDeepLink: () => ipcRenderer.invoke('he:consume-deep-link'),
  onDeepLink: (callback) => subscribe('he:deep-link', callback),
  getSpeechCapabilities: () => ipcRenderer.invoke('he:speech-caps'),
  recognizeSpeech: (wavBase64, lang) =>
    ipcRenderer.invoke('he:speech-recognize', {
      wavBase64: String(wavBase64 ?? ''),
      lang: String(lang ?? ''),
    }),
  // Нативный Windows Hello (WinRT UserConsentVerifier, W5-51): доступность и
  // подтверждение личности; PIN/WebAuthn остаются запасными способами.
  helloAvailability: () => ipcRenderer.invoke('he:hello-availability'),
  helloVerify: (reason) => ipcRenderer.invoke('he:hello-verify', typeof reason === 'string' ? reason : ''),
  findInPage: (text, options) => findInPage(text, options),
  stopFindInPage: (action) => stopFindInPage(action),
  // Мультиокно (W5-52): открыть маршрут вкладки в отдельном окне и принять
  // маршрут, переданный main при загрузке вторичного окна.
  openNewWindow: (route) =>
    ipcRenderer.invoke(
      'he:open-new-window',
      route && typeof route === 'object'
        ? {
            tab: String(route.tab ?? ''),
            subTab: route.subTab === null || route.subTab === undefined ? null : String(route.subTab),
            title: route.title === null || route.title === undefined ? '' : String(route.title),
          }
        : null,
    ),
  onWindowRoute: (callback) => onWindowRoute(callback),
});
