/**
 * desktop-bridge.ts — типизированный доступ к мосту Windows-версии (Electron).
 *
 * Main-процесс (desktop/main.cjs) через preload (desktop/preload.cjs) отдаёт
 * `window.heDesktop`; здесь — единая безопасная обёртка. На web/Telegram/APK
 * моста нет: функции возвращают null/false, ничего не бросают наружу.
 */
import {
  normalizeDesktopNoteId,
  normalizeDesktopReminderId,
  normalizeDesktopWorkspaceId,
  sanitizeDesktopQuickText,
} from './desktop-deep-link-target';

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

/** Маршрут вкладки для вторичного окна Windows-версии (мультиокно, W5-52). */
export interface DesktopWindowRoute {
  tab: string;
  subTab: string | null;
  title?: string;
}

/** Диагностический бандл локальных журналов Windows (userData/diagnostics). */
export interface DesktopDiagnosticsBundle {
  ok: boolean;
  text?: string;
  dir?: string;
  error?: string;
}

/** Результат открытия папки диагностики в проводнике Windows. */
export interface DesktopDiagnosticsFolderResult {
  ok: boolean;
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
  version?: string;
}

/** Сохранённый установщик предыдущей версии (для отката) и пауза автообновления. */
export interface DesktopUpdateRollbackInfo {
  version: string;
  installerName: string;
  size: number;
}

export interface DesktopUpdateRollbackState {
  rollback: DesktopUpdateRollbackInfo | null;
  heldVersion: string;
}

/** Событие истории автообновлений Windows (userData/update-history.json). */
export interface DesktopUpdateHistoryEvent {
  at: number;
  phase: string;
  fromVersion: string;
  latestVersion: string;
  errorCode: string;
  signatureStatus: string;
  installerName: string;
  bytes: number;
  message: string;
}

/** Настройки Windows-оболочки (хранятся в userData/desktop-settings.json). */
export interface DesktopSettings {
  closeToTray: boolean;
  startAtLogin: boolean;
  /** Глобальный хоткей Quick Capture (Ctrl+Shift+Space), main-процесс. */
  quickCaptureHotkey?: boolean;
  /** Бета-канал обновлений (prerelease-релизы GitHub), main-процесс. */
  betaChannel?: boolean;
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

/** Цель deep-link запуска Windows-версии (`healthengine://`). */
export interface DesktopDeepLink {
  target: string;
  dayIndex: number;
  exercise: string;
  summaryPeriod: 'week' | 'month' | 'year' | 'all' | '';
  /** Необязательный id напоминания из `?id=<n>` (иначе null). */
  reminderId: number | null;
  /** id заметки из `healthengine://note?id=<id>`: строка `n_…` или число ≤ 1e9. */
  noteId: string | number | null;
  /** Текст Quick Capture из `healthengine://quick?text=…` (пусто — не передан). */
  quickText: string;
  /** id сохранённого рабочего пространства из `healthengine://workspace?id=…`. */
  workspaceId: string | null;
}

/** Установленный системный распознаватель речи Windows (System.Speech). */
export interface DesktopSpeechRecognizer {
  culture: string;
  name: string;
}

export interface DesktopSpeechCaps {
  ok: boolean;
  recognizers: DesktopSpeechRecognizer[];
  error: string;
}

export interface DesktopSpeechResult {
  ok: boolean;
  text: string;
  error: string;
}

/** Результат поиска по странице (Ctrl+F, Electron findInPage). */
export interface DesktopFindInPageResult {
  matches: number;
  activeMatchOrdinal: number;
}

/** Статус фоновых задач напоминаний в Планировщике Windows. */
export interface DesktopReminderTaskStatus {
  lastSyncAt: number;
  ok: boolean;
  skipped: boolean;
  expected: number;
  registered: number;
  missing: number;
  error: string;
}

export interface DesktopReminderTaskInfo {
  enabled: boolean;
  status: DesktopReminderTaskStatus;
}

/** Доступность системного Windows Hello (WinRT UserConsentVerifier). */
export type NativeHelloAvailability = 'available' | 'unavailable' | 'unknown';

/** Результат нативного подтверждения личности Windows Hello. */
export type NativeHelloResult = 'verified' | 'not-verified' | 'unavailable' | 'unknown';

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
  getDiagnosticsBundle?(): Promise<DesktopDiagnosticsBundle>;
  openDiagnosticsFolder?(): Promise<DesktopDiagnosticsFolderResult>;
  getUpdateState(): Promise<DesktopUpdateStatus | null>;
  getUpdateHistory?(): Promise<DesktopUpdateHistoryEvent[]>;
  checkUpdate(): Promise<DesktopUpdateStatus | null>;
  installUpdate(): Promise<DesktopInstallResult>;
  getUpdateRollback?(): Promise<DesktopUpdateRollbackState | null>;
  installRollback?(): Promise<DesktopInstallResult | null>;
  onUpdateStatus(callback: (status: DesktopUpdateStatus) => void): () => void;
  onToggleNav?(callback: () => void): () => void;
  /** Команды нативного меню/трея/глобального хоткея (`he:desktop-command`). */
  onDesktopCommand?(callback: (id: string) => void): () => void;
  /** Открыть маршрут вкладки в отдельном окне (`he:open-new-window`, W5-52). */
  openNewWindow?(route: DesktopWindowRoute): Promise<{ ok: boolean; error?: string }>;
  /** Маршрут, переданный main вторичному окну (`he:window-route`, W5-52). */
  onWindowRoute?(callback: (route: DesktopWindowRoute) => void): () => void;
  /** Включить/выключить глобальный хоткей Quick Capture (Electron globalShortcut). */
  setGlobalShortcut?(enabled: boolean): Promise<{ ok: boolean; enabled: boolean }>;
  getDesktopSettings?(): Promise<DesktopSettings | null>;
  setDesktopSettings?(patch: Partial<DesktopSettings>): Promise<DesktopSettings | null>;
  setWakeLock?(active: boolean): Promise<boolean>;
  setTitleBarTheme?(theme: string): Promise<boolean>;
  setUiZoom?(percent: number): Promise<{ ok: boolean; percent?: number }>;
  onWindowVisibility?(callback: (state: 'visible' | 'hidden') => void): () => void;
  getIdleSeconds?(): Promise<number>;
  onSystemLock?(callback: () => void): () => void;
  onLockNow?(callback: () => void): () => void;
  getReminderTaskStatus?(): Promise<DesktopReminderTaskInfo | null>;
  syncReminderTasks?(): Promise<DesktopReminderTaskInfo | null>;
  consumeDeepLink?(): Promise<DesktopDeepLink | null>;
  onDeepLink?(callback: (launch: DesktopDeepLink) => void): () => void;
  getSpeechCapabilities?(): Promise<DesktopSpeechCaps | null>;
  recognizeSpeech?(wavBase64: string, lang?: string): Promise<DesktopSpeechResult | null>;
  /** Системная доступность Windows Hello (WinRT UserConsentVerifier). */
  helloAvailability?(): Promise<{ status: NativeHelloAvailability; ok: boolean }>;
  /** Нативное подтверждение личности Windows Hello (отмена/отказ → not-verified). */
  helloVerify?(reason?: string): Promise<{ status: NativeHelloResult; ok: boolean }>;
  findInPage?(
    text: string,
    options?: { forward?: boolean; findNext?: boolean },
  ): Promise<DesktopFindInPageResult | null>;
  stopFindInPage?(action?: 'clearSelection' | 'keepSelection' | 'activateSelection'): Promise<boolean>;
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

/** Диагностический бандл локальных журналов Windows (JSONL, без сети). */
export async function desktopGetDiagnosticsBundle(): Promise<DesktopDiagnosticsBundle> {
  const api = readApi();
  if (!api?.getDiagnosticsBundle) return { ok: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.getDiagnosticsBundle();
    if (!res || typeof res !== 'object') return { ok: false };
    if (res.ok !== true) {
      return { ok: false, ...(typeof res.error === 'string' && res.error ? { error: res.error } : {}) };
    }
    return {
      ok: true,
      ...(typeof res.text === 'string' ? { text: res.text } : {}),
      ...(typeof res.dir === 'string' ? { dir: res.dir } : {}),
    };
  } catch (error) {
    return { ok: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

/** Открыть папку журналов диагностики (userData/diagnostics) в проводнике. */
export async function desktopOpenDiagnosticsFolder(): Promise<DesktopDiagnosticsFolderResult> {
  const api = readApi();
  if (!api?.openDiagnosticsFolder) return { ok: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.openDiagnosticsFolder();
    if (!res || typeof res !== 'object') return { ok: false };
    const error = typeof res.error === 'string' && res.error ? res.error : undefined;
    return error ? { ok: res.ok === true, error } : { ok: res.ok === true };
  } catch (error) {
    return { ok: false, error: String((error as { message?: unknown })?.message ?? error) };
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

function normalizeHistoryEvent(raw: unknown): DesktopUpdateHistoryEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const at = Number(source.at);
  const phase = typeof source.phase === 'string' ? source.phase : '';
  if (!Number.isFinite(at) || at <= 0 || !phase) return null;
  const bytes = Number(source.bytes);
  return {
    at,
    phase,
    fromVersion: typeof source.fromVersion === 'string' ? source.fromVersion : '',
    latestVersion: typeof source.latestVersion === 'string' ? source.latestVersion : '',
    errorCode: typeof source.errorCode === 'string' ? source.errorCode : '',
    signatureStatus: typeof source.signatureStatus === 'string' ? source.signatureStatus : '',
    installerName: typeof source.installerName === 'string' ? source.installerName : '',
    bytes: Number.isFinite(bytes) && bytes >= 0 ? bytes : 0,
    message: typeof source.message === 'string' ? source.message.slice(0, 300) : '',
  };
}

/** История автообновлений Windows (новые события первыми). */
export async function desktopGetUpdateHistory(): Promise<DesktopUpdateHistoryEvent[]> {
  const api = readApi();
  if (!api?.getUpdateHistory) return [];
  try {
    const list = await api.getUpdateHistory();
    if (!Array.isArray(list)) return [];
    const out: DesktopUpdateHistoryEvent[] = [];
    for (const item of list) {
      const event = normalizeHistoryEvent(item);
      if (event) out.push(event);
    }
    return out.slice(0, 50);
  } catch {
    return [];
  }
}

function normalizeRollbackState(raw: unknown): DesktopUpdateRollbackState | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const heldVersion = typeof source.heldVersion === 'string' ? source.heldVersion.trim().slice(0, 64) : '';
  const r = source.rollback;
  let rollback: DesktopUpdateRollbackInfo | null = null;
  if (r && typeof r === 'object') {
    const info = r as Record<string, unknown>;
    const version = typeof info.version === 'string' ? info.version.trim().slice(0, 64) : '';
    const installerName =
      typeof info.installerName === 'string' ? info.installerName.replace(/^.*[\\/]/, '').slice(0, 260) : '';
    const sizeRaw = Number(info.size);
    if (version && installerName) {
      rollback = { version, installerName, size: Number.isFinite(sizeRaw) && sizeRaw >= 0 ? sizeRaw : 0 };
    }
  }
  return { rollback, heldVersion };
}

/** Сохранённый установщик предыдущей версии и пауза автообновления после отката. */
export async function desktopGetUpdateRollback(): Promise<DesktopUpdateRollbackState | null> {
  const api = readApi();
  if (!api?.getUpdateRollback) return null;
  try {
    return normalizeRollbackState(await api.getUpdateRollback());
  } catch {
    return null;
  }
}

/** Запуск отката на сохранённый установщик предыдущей версии (приложение перезапустится). */
export async function desktopInstallRollback(): Promise<DesktopInstallResult> {
  const api = readApi();
  if (!api?.installRollback) return { ok: false, error: 'desktop-bridge-unavailable' };
  try {
    const res = await api.installRollback();
    if (!res || typeof res !== 'object') return { ok: false };
    return {
      ok: res.ok === true,
      ...(typeof res.error === 'string' ? { error: res.error } : {}),
      ...(res.dryRun === true ? { dryRun: true } : {}),
      ...(typeof res.version === 'string' ? { version: res.version } : {}),
    };
  } catch (error) {
    return { ok: false, error: String((error as { message?: unknown })?.message ?? error) };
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

/**
 * Команды нативного меню/трея/глобального хоткея Windows (`he:desktop-command`):
 * main присылает id команды (`new-tab`, `close-tab`, `reopen-tab`, `split-toggle`,
 * `quick-capture`, `palette`), оболочка выполняет действие. Возвращает
 * unsubscribe; без моста — no-op.
 */
export function desktopOnDesktopCommand(callback: (id: string) => void): () => void {
  const api = readApi();
  if (!api?.onDesktopCommand) return () => {};
  try {
    const off = api.onDesktopCommand((id) => {
      const command = typeof id === 'string' ? id.trim() : '';
      if (command) callback(command);
    });
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

function normalizeWindowRoute(raw: unknown): DesktopWindowRoute | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const tab = typeof source.tab === 'string' ? source.tab.trim().slice(0, 64) : '';
  if (!tab) return null;
  const subTabRaw = typeof source.subTab === 'string' ? source.subTab : '';
  const subTab = subTabRaw ? subTabRaw.slice(0, 200) : null;
  const titleRaw = typeof source.title === 'string' ? source.title.trim().slice(0, 80) : '';
  return {
    tab,
    subTab,
    ...(titleRaw ? { title: titleRaw } : {}),
  };
}

/**
 * Открыть маршрут вкладки в отдельном окне Windows-версии (W5-52).
 * Main проверяет доверенный renderer, белый список разделов и лимит окон;
 * без моста/ошибка IPC → `{ ok: false, ... }` (не бросает).
 */
export async function desktopOpenNewWindow(route: DesktopWindowRoute): Promise<{ ok: boolean; error?: string }> {
  const api = readApi();
  if (!api?.openNewWindow) return { ok: false, error: 'desktop-bridge-unavailable' };
  const payload: DesktopWindowRoute = {
    tab: typeof route?.tab === 'string' ? route.tab : '',
    subTab: typeof route?.subTab === 'string' ? route.subTab : null,
    ...(typeof route?.title === 'string' ? { title: route.title } : {}),
  };
  try {
    const res = await api.openNewWindow(payload);
    if (!res || typeof res !== 'object') return { ok: false };
    return {
      ok: res.ok === true,
      ...(typeof res.error === 'string' && res.error ? { error: res.error } : {}),
    };
  } catch (error) {
    return { ok: false, error: String((error as { message?: unknown })?.message ?? error) };
  }
}

/**
 * Маршрут вкладки, переданный main вторичному окну (`he:window-route`, W5-52).
 * Возвращает unsubscribe; без моста — no-op. Некорректные payload'ы отбрасываются.
 */
export function desktopOnWindowRoute(callback: (route: DesktopWindowRoute) => void): () => void {
  const api = readApi();
  if (!api?.onWindowRoute) return () => {};
  try {
    const off = api.onWindowRoute((raw) => {
      const route = normalizeWindowRoute(raw);
      if (route) callback(route);
    });
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/**
 * Включить/выключить глобальный хоткей Quick Capture (Ctrl+Shift+Space).
 * Main проверяет регистрацию в ОС и возвращает фактическое состояние
 * `{ ok, enabled }`; без моста — `{ ok: false, enabled: false }`.
 */
export async function desktopSetGlobalShortcut(enabled: boolean): Promise<{ ok: boolean; enabled: boolean }> {
  const api = readApi();
  if (!api?.setGlobalShortcut) return { ok: false, enabled: false };
  try {
    const res = await api.setGlobalShortcut(enabled === true);
    if (!res || typeof res !== 'object') return { ok: false, enabled: false };
    return { ok: res.ok === true, enabled: res.enabled === true };
  } catch {
    return { ok: false, enabled: false };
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
 * Цвета нативной Window Controls Overlay (кнопки окна в кастомной строке
 * заголовка) под тему приложения. Main проверяет значение по белому списку.
 */
export async function desktopSetTitleBarTheme(theme: 'dark' | 'light' | 'amoled' | string): Promise<boolean> {
  const api = readApi();
  if (!api?.setTitleBarTheme) return false;
  try {
    return (await api.setTitleBarTheme(String(theme || 'dark'))) === true;
  } catch {
    return false;
  }
}

/**
 * Масштаб интерфейса Windows-версии (zoom окна 100/110/125/150%). Main
 * проверяет допустимые значения и возвращает фактически применённый процент.
 */
export async function desktopSetUiZoom(percent: number): Promise<{ ok: boolean; percent?: number }> {
  const api = readApi();
  if (!api?.setUiZoom) return { ok: false };
  try {
    const res = await api.setUiZoom(percent);
    if (!res || typeof res !== 'object' || res.ok !== true) return { ok: false };
    const applied = typeof res.percent === 'number' && Number.isFinite(res.percent) ? res.percent : undefined;
    return applied === undefined ? { ok: true } : { ok: true, percent: applied };
  } catch {
    return { ok: false };
  }
}

/** Короткий алиас имени канала для вызовов из UI. */
export const setUiZoom = desktopSetUiZoom;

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

/** Статус фоновых задач напоминаний (Планировщик Windows) и включённость. */
export async function desktopGetReminderTaskStatus(): Promise<DesktopReminderTaskInfo | null> {
  const api = readApi();
  if (!api?.getReminderTaskStatus) return null;
  try {
    const res = await api.getReminderTaskStatus();
    if (!res || typeof res !== 'object') return null;
    const raw = (res as { status?: unknown }).status;
    const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const count = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    };
    const at = Number(source.lastSyncAt);
    return {
      enabled: res.enabled === true,
      status: {
        lastSyncAt: Number.isFinite(at) && at >= 0 ? Math.floor(at) : 0,
        ok: source.ok === true,
        skipped: source.skipped === true,
        expected: count(source.expected),
        registered: count(source.registered),
        missing: count(source.missing),
        error: typeof source.error === 'string' ? source.error.slice(0, 400) : '',
      },
    };
  } catch {
    return null;
  }
}

/** Немедленная пересинхронизация фоновых задач напоминаний (Планировщик Windows). */
export async function desktopSyncReminderTasks(): Promise<DesktopReminderTaskInfo | null> {
  const api = readApi();
  if (!api?.syncReminderTasks) return null;
  try {
    const res = await api.syncReminderTasks();
    if (!res || typeof res !== 'object') return null;
    const raw = (res as { status?: unknown }).status;
    const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const count = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    };
    const at = Number(source.lastSyncAt);
    return {
      enabled: res.enabled === true,
      status: {
        lastSyncAt: Number.isFinite(at) && at >= 0 ? Math.floor(at) : 0,
        ok: source.ok === true,
        skipped: source.skipped === true,
        expected: count(source.expected),
        registered: count(source.registered),
        missing: count(source.missing),
        error: typeof source.error === 'string' ? source.error.slice(0, 400) : '',
      },
    };
  } catch {
    return null;
  }
}

function normalizeDeepLink(raw: unknown): DesktopDeepLink | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const target = typeof source.target === 'string' ? source.target.trim() : '';
  if (!target) return null;
  const rawDay = Number(source.dayIndex);
  const dayIndex = Number.isFinite(rawDay) && rawDay >= 0 ? Math.min(366, Math.round(rawDay)) : -1;
  const exercise = typeof source.exercise === 'string' ? source.exercise.trim().slice(0, 120) : '';
  const period = source.summaryPeriod;
  const summaryPeriod = period === 'week' || period === 'month' || period === 'year' || period === 'all' ? period : '';
  return {
    target,
    dayIndex,
    exercise,
    summaryPeriod,
    reminderId: normalizeDesktopReminderId(source.reminderId),
    noteId: normalizeDesktopNoteId(source.noteId),
    quickText: sanitizeDesktopQuickText(source.quickText),
    workspaceId: normalizeDesktopWorkspaceId(source.workspaceId),
  };
}

/** One-shot deep link `healthengine://` (холодный старт или второй экземпляр). */
export async function desktopConsumeDeepLink(): Promise<DesktopDeepLink | null> {
  const api = readApi();
  if (!api?.consumeDeepLink) return null;
  try {
    return normalizeDeepLink(await api.consumeDeepLink());
  } catch {
    return null;
  }
}

/** События deep link `healthengine://` из main-процесса, пока приложение открыто. */
export function desktopOnDeepLink(callback: (launch: DesktopDeepLink) => void): () => void {
  const api = readApi();
  if (!api?.onDeepLink) return () => {};
  try {
    const off = api.onDeepLink((raw) => {
      const launch = normalizeDeepLink(raw);
      if (launch) callback(launch);
    });
    return typeof off === 'function' ? off : () => {};
  } catch {
    return () => {};
  }
}

/** Установленные распознаватели речи Windows (System.Speech) для диктовки. */
export async function desktopGetSpeechCapabilities(): Promise<DesktopSpeechCaps | null> {
  const api = readApi();
  if (!api?.getSpeechCapabilities) return null;
  try {
    const res = await api.getSpeechCapabilities();
    if (!res || typeof res !== 'object') return null;
    const recognizers = Array.isArray(res.recognizers)
      ? res.recognizers
          .filter((r) => r && typeof r.culture === 'string' && typeof r.name === 'string')
          .map((r) => ({ culture: r.culture, name: r.name }))
      : [];
    return { ok: res.ok === true, recognizers, error: typeof res.error === 'string' ? res.error : '' };
  } catch {
    return null;
  }
}

/** Распознать WAV (base64) системным движком Windows. */
export async function desktopRecognizeSpeech(wavBase64: string, lang?: string): Promise<DesktopSpeechResult | null> {
  const api = readApi();
  if (!api?.recognizeSpeech) return null;
  try {
    const res = await api.recognizeSpeech(String(wavBase64 ?? ''), typeof lang === 'string' ? lang : '');
    if (!res || typeof res !== 'object') return null;
    return {
      ok: res.ok === true,
      text: typeof res.text === 'string' ? res.text : '',
      error: typeof res.error === 'string' ? res.error : '',
    };
  } catch {
    return null;
  }
}

/**
 * Системная доступность Windows Hello (WinRT UserConsentVerifier).
 * Без моста/ошибка IPC → `{ status: 'unknown', ok: false }`; `ok: true` только
 * при `status: 'available'`.
 */
export async function desktopHelloAvailability(): Promise<{ status: NativeHelloAvailability; ok: boolean }> {
  const api = readApi();
  if (!api?.helloAvailability) return { status: 'unknown', ok: false };
  try {
    const res = await api.helloAvailability();
    if (!res || typeof res !== 'object') return { status: 'unknown', ok: false };
    const status: NativeHelloAvailability =
      res.status === 'available' || res.status === 'unavailable' ? res.status : 'unknown';
    return { status, ok: res.ok === true && status === 'available' };
  } catch {
    return { status: 'unknown', ok: false };
  }
}

/**
 * Нативное подтверждение личности Windows Hello (`UserConsentVerifier`).
 * Причина — короткая строка для системного диалога; без моста/ошибка IPC →
 * `{ status: 'unknown', ok: false }`; `ok: true` только при `verified`.
 */
export async function desktopHelloVerify(reason = ''): Promise<{ status: NativeHelloResult; ok: boolean }> {
  const api = readApi();
  if (!api?.helloVerify) return { status: 'unknown', ok: false };
  try {
    const res = await api.helloVerify(typeof reason === 'string' ? reason : '');
    if (!res || typeof res !== 'object') return { status: 'unknown', ok: false };
    const status: NativeHelloResult =
      res.status === 'verified' || res.status === 'not-verified' || res.status === 'unavailable'
        ? res.status
        : 'unknown';
    return { status, ok: res.ok === true && status === 'verified' };
  } catch {
    return { status: 'unknown', ok: false };
  }
}

/** Поиск текста на странице (Ctrl+F, Electron webContents.findInPage). */
export async function desktopFindInPage(
  text: string,
  options?: { forward?: boolean; findNext?: boolean },
): Promise<DesktopFindInPageResult | null> {
  const api = readApi();
  if (!api?.findInPage) return null;
  const query = typeof text === 'string' ? text.trim() : '';
  if (query.length < 1 || query.length > 200) return null;
  try {
    const res = await api.findInPage(query, {
      forward: options?.forward !== false,
      findNext: options?.findNext === true,
    });
    if (!res || typeof res !== 'object') return null;
    const matches = Number(res.matches);
    const activeMatchOrdinal = Number(res.activeMatchOrdinal);
    if (!Number.isFinite(matches) || !Number.isFinite(activeMatchOrdinal) || matches < 0 || activeMatchOrdinal < 0) {
      return null;
    }
    return { matches: Math.floor(matches), activeMatchOrdinal: Math.floor(activeMatchOrdinal) };
  } catch {
    return null;
  }
}

/** Снять подсветку/выделение поиска по странице (Electron webContents.stopFindInPage). */
export async function desktopStopFindInPage(
  action?: 'clearSelection' | 'keepSelection' | 'activateSelection',
): Promise<boolean> {
  const api = readApi();
  if (!api?.stopFindInPage) return false;
  const validAction = action === 'keepSelection' || action === 'activateSelection' ? action : 'clearSelection';
  try {
    return (await api.stopFindInPage(validAction)) === true;
  } catch {
    return false;
  }
}
