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
  getUpdateState: () => ipcRenderer.invoke('he:get-update-state'),
  getUpdateHistory: () => ipcRenderer.invoke('he:get-update-history'),
  checkUpdate: () => ipcRenderer.invoke('he:check-update'),
  installUpdate: () => ipcRenderer.invoke('he:install-update'),
  getUpdateRollback: () => ipcRenderer.invoke('he:get-update-rollback'),
  installRollback: () => ipcRenderer.invoke('he:install-rollback'),
  onUpdateStatus: (callback) => subscribe('he:update-status', callback),
  onToggleNav: (callback) => subscribe('he:toggle-nav', callback),
  getDesktopSettings: () => ipcRenderer.invoke('he:get-desktop-settings'),
  setDesktopSettings: (patch) =>
    ipcRenderer.invoke(
      'he:set-desktop-settings',
      patch && typeof patch === 'object' ? { closeToTray: patch.closeToTray, startAtLogin: patch.startAtLogin } : {},
    ),
  setWakeLock: (active) => ipcRenderer.invoke('he:set-wake-lock', { active: active === true }),
  setTitleBarTheme: (theme) => ipcRenderer.invoke('he:set-titlebar-theme', { theme: String(theme ?? '') }),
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
});
