/**
 * desktop-bridge.ts — типизированный доступ к мосту Windows-версии (Electron).
 *
 * Main-процесс (desktop/main.cjs) через preload (desktop/preload.cjs) отдаёт
 * `window.heDesktop`; здесь — единая безопасная обёртка. На web/Telegram/APK
 * моста нет: функции возвращают null/false, ничего не бросают наружу.
 */

export interface DesktopInfo {
  version: string;
  name: string;
  platform: string;
  arch: string;
  osVersion: string;
  electron: string;
  chrome: string;
  isPackaged: boolean;
  userData: string;
}

export interface DesktopFileResult {
  saved: boolean;
  canceled?: boolean;
  path?: string;
  error?: string;
}

export interface DesktopPrintResult {
  printed: boolean;
  canceled?: boolean;
  error?: string;
}

export type DesktopUpdatePhase =
  'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'verifying' | 'ready' | 'installing' | 'error';

export interface DesktopUpdateStatus {
  phase: DesktopUpdatePhase;
  currentVersion: string;
  latestVersion: string;
  percent: number;
  receivedBytes: number;
  totalBytes: number;
  error: string;
  errorCode: string;
  releaseNotes: string;
  publishedAt: string;
  checkedAt: number;
  readyAt: number;
  installerName: string;
  checksumVerified: boolean;
  signatureStatus: 'valid' | 'unsigned' | 'unknown' | 'invalid' | '';
  canRestart: boolean;
  mandatory: true;
}

export interface DesktopInstallResult {
  ok: boolean;
  error?: string;
  dryRun?: boolean;
}

/** Настройки Windows-оболочки (хранятся в userData/desktop-settings.json). */
export interface DesktopSettings {
  closeToTray: boolean;
  startAtLogin: boolean;
}

export interface DesktopRecurringSpec {
  id: number;
  title: string;
  body: string;
  repeat: 'daily' | 'weekly';
  hour: number;
  minute: number;
  /** Capacitor-нумерация: 1 = воскресенье … 7 = суббота. */
  weekday?: number;
}

export interface DesktopApi {
  isDesktop: boolean;
  platform: string;
  arch: string;
  version: string;
  versions?: { electron?: string; chrome?: string };
  getInfo(): Promise<DesktopInfo>;
  saveTextFile(suggestedName: string, text: string): Promise<DesktopFileResult>;
  saveBinaryFile(suggestedName: string, base64: string): Promise<DesktopFileResult>;
  writeAppDataFile(name: string, text: string): Promise<boolean>;
  readAppDataFile(name: string): Promise<string | null>;
  notify(title: string, body: string): Promise<boolean>;
  scheduleNotification(id: number, title: string, body: string, atMs: number): Promise<boolean>;
  scheduleRecurringNotification(spec: DesktopRecurringSpec): Promise<boolean>;
  cancelNotifications(ids: number[]): Promise<boolean>;
  printHtml(html: string): Promise<DesktopPrintResult>;
  openExternal(url: string): Promise<boolean>;
  openDataFolder(): Promise<boolean>;
  getUpdateState(): Promise<DesktopUpdateStatus | null>;
  checkUpdate(): Promise<DesktopUpdateStatus | null>;
  installUpdate(): Promise<DesktopInstallResult>;
  onUpdateStatus(callback: (status: DesktopUpdateStatus) => void): () => void;
  onToggleNav?(callback: () => void): () => void;
  getDesktopSettings?(): Promise<DesktopSettings | null>;
  setDesktopSettings?(patch: Partial<DesktopSettings>): Promise<DesktopSettings | null>;
  setWakeLock?(active: boolean): Promise<boolean>;
  onWindowVisibility?(callback: (state: 'visible' | 'hidden') => void): () => void;
  getIdleSeconds?(): Promise<number>;
  onSystemLock?(callback: () => void): () => void;
  onLockNow?(callback: () => void): () => void;
}

declare global {
  interface Window {
    heDesktop?: DesktopApi;
  }
}

function readApi(): DesktopApi | null {
  try {
    if (typeof window === 'undefined') return null;
    const api = (window as unknown as { heDesktop?: DesktopApi }).heDesktop;
    if (!api || api.isDesktop !== true) return null;
    return api;
  } catch {
    return null;
  }
}

export function getDesktopApi(): DesktopApi | null {
  return readApi();
}

export function hasDesktopApi(): boolean {
  return readApi() !== null;
}

export function isDesktopShell(): boolean {
  return hasDesktopApi();
}

export function desktopInfoSync(): Pick<DesktopInfo, 'version' | 'platform' | 'arch' | 'electron' | 'chrome'> | null {
  const api = readApi();
  if (!api) return null;
  return {
    version: String(api.version || ''),
    platform: String(api.platform || ''),
    arch: String(api.arch || ''),
    electron: String(api.versions?.electron || ''),
    chrome: String(api.versions?.chrome || ''),
  };
}

export async function desktopGetInfo(): Promise<DesktopInfo | null> {
  const api = readApi();
  if (!api?.getInfo) return null;
  try {
    const info = await api.getInfo();
    return info && typeof info === 'object' ? info : null;
  } catch {
    return null;
  }
}

export async function desktopNotify(title: string, body: string): Promise<boolean> {
  const api = readApi();
  if (!api?.notify) return false;
  try {
    return (await api.notify(title, body)) === true;
  } catch {
    return false;
  }
}

export async function desktopScheduleNotification(
  id: number,
  title: string,
  body: string,
  atMs: number,
): Promise<boolean> {
  const api = readApi();
  if (!api?.scheduleNotification) return false;
  try {
    return (await api.scheduleNotification(id, title, body, atMs)) === true;
  } catch {
    return false;
  }
}

export async function desktopScheduleRecurringNotification(spec: DesktopRecurringSpec): Promise<boolean> {
  const api = readApi();
  if (!api?.scheduleRecurringNotification) return false;
  try {
    return (await api.scheduleRecurringNotification(spec)) === true;
  } catch {
    return false;
  }
}

export async function desktopCancelNotifications(ids: number[]): Promise<boolean> {
  const api = readApi();
  if (!api?.cancelNotifications || ids.length === 0) return false;
  try {
    return (await api.cancelNotifications(ids)) === true;
  } catch {
    return false;
  }
}

export async function desktopSaveTextFile(suggestedName: string, text: string): Promise<DesktopFileResult> {
  const api = readApi();
  if (!api?.saveTextFile) return { saved: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.saveTextFile(suggestedName, text);
    return res && typeof res === 'object' ? res : { saved: false };
  } catch (error) {
    return { saved: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

export async function desktopSaveBinaryFile(suggestedName: string, base64: string): Promise<DesktopFileResult> {
  const api = readApi();
  if (!api?.saveBinaryFile) return { saved: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.saveBinaryFile(suggestedName, base64);
    return res && typeof res === 'object' ? res : { saved: false };
  } catch (error) {
    return { saved: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

export async function desktopWriteAppDataFile(name: string, text: string): Promise<boolean> {
  const api = readApi();
  if (!api?.writeAppDataFile) return false;
  try {
    return (await api.writeAppDataFile(name, text)) === true;
  } catch {
    return false;
  }
}

export async function desktopReadAppDataFile(name: string): Promise<string | null> {
  const api = readApi();
  if (!api?.readAppDataFile) return null;
  try {
    const res = await api.readAppDataFile(name);
    return typeof res === 'string' ? res : null;
  } catch {
    return null;
  }
}

export async function desktopPrintHtml(html: string): Promise<DesktopPrintResult> {
  const api = readApi();
  if (!api?.printHtml) return { printed: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.printHtml(html);
    return res && typeof res === 'object' ? res : { printed: false };
  } catch (error) {
    return { printed: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

export async function desktopOpenExternal(url: string): Promise<boolean> {
  const api = readApi();
  if (!api?.openExternal) return false;
  try {
    return (await api.openExternal(url)) === true;
  } catch {
    return false;
  }
}

export async function desktopOpenDataFolder(): Promise<boolean> {
  const api = readApi();
  if (!api?.openDataFolder) return false;
  try {
    return (await api.openDataFolder()) === true;
  } catch {
    return false;
  }
}

/** Состояние автоматического обновления Windows-версии (main-процесс). */
export async function desktopGetUpdateState(): Promise<DesktopUpdateStatus | null> {
  const api = readApi();
  if (!api?.getUpdateState) return null;
  try {
    const res = await api.getUpdateState();
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

/** Ручная проверка обновлений (скачивание запускается автоматически). */
export async function desktopCheckUpdate(): Promise<DesktopUpdateStatus | null> {
  const api = readApi();
  if (!api?.checkUpdate) return null;
  try {
    const res = await api.checkUpdate();
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

/** Перезапуск с установкой проверенного обновления. */
export async function desktopInstallUpdate(): Promise<DesktopInstallResult> {
  const api = readApi();
  if (!api?.installUpdate) return { ok: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.installUpdate();
    return res && typeof res === 'object' ? res : { ok: false };
  } catch (error) {
    return { ok: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

export function desktopOnUpdateStatus(callback: (status: DesktopUpdateStatus) => void): () => void {
  const api = readApi();
  if (!api?.onUpdateStatus) return () => {};
  try {
    const off = api.onUpdateStatus(callback);
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/** Нативное меню «Вид → Свернуть/развернуть навигацию» (Ctrl+B). */
export function desktopOnToggleNav(callback: () => void): () => void {
  const api = readApi();
  if (!api?.onToggleNav) return () => {};
  try {
    const off = api.onToggleNav(callback);
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/** Настройки Windows-оболочки: трей и автозапуск. */
export async function desktopGetSettings(): Promise<DesktopSettings | null> {
  const api = readApi();
  if (!api?.getDesktopSettings) return null;
  try {
    const res = await api.getDesktopSettings();
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

export async function desktopSetSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings | null> {
  const api = readApi();
  if (!api?.setDesktopSettings) return null;
  try {
    const res = await api.setDesktopSettings(patch);
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

/** Экран не гаснет на время активной тренировки (Electron powerSaveBlocker). */
export async function desktopSetWakeLock(active: boolean): Promise<boolean> {
  const api = readApi();
  if (!api?.setWakeLock) return false;
  try {
    return (await api.setWakeLock(active === true)) === true;
  } catch {
    return false;
  }
}

/**
 * События скрытия/возврата окна из main-процесса (при backgroundThrottling:false
 * Page Visibility API не меняет visibilityState в трее).
 */
export function desktopOnWindowVisibility(callback: (state: 'visible' | 'hidden') => void): () => void {
  const api = readApi();
  if (!api?.onWindowVisibility) return () => {};
  try {
    const off = api.onWindowVisibility((state) => {
      callback(state === 'hidden' ? 'hidden' : 'visible');
    });
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/** Бездействие Windows в секундах (powerMonitor.getSystemIdleTime) — для автоблокировки. */
export async function desktopGetIdleSeconds(): Promise<number | null> {
  const api = readApi();
  if (!api?.getIdleSeconds) return null;
  try {
    const res = Number(await api.getIdleSeconds());
    return Number.isFinite(res) && res >= 0 ? res : null;
  } catch {
    return null;
  }
}

/** Системная блокировка/сон Windows из main-процесса (powerMonitor). */
export function desktopOnSystemLock(callback: () => void): () => void {
  const api = readApi();
  if (!api?.onSystemLock) return () => {};
  try {
    const off = api.onSystemLock(callback);
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/** Пункт трея/меню «Заблокировать приложение». */
export function desktopOnLockNow(callback: () => void): () => void {
  const api = readApi();
  if (!api?.onLockNow) return () => {};
  try {
    const off = api.onLockNow(callback);
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}
