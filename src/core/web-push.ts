/**
 * web-push.ts — Web Push (web/TG) для фоновых напоминаний.
 *
 * APK использует системные LocalNotifications (Capacitor) — web push там не нужен.
 * Для web/TG: подписка PushManager → RPC `web_push_register` (Supabase), клиент
 * загружает ближайшие запланированные уведомления через `web_push_sync_jobs`, а
 * edge-функция `push-dispatch` (cron) рассылает их через VAPID и `web-push`.
 *
 * Без VAPID-ключа/облака/привязки модуль честно сообщает `unavailable` и ничего
 * не имитирует. Секреты (VAPID private) на клиент не попадают — только public key
 * из `VITE_WEB_PUSH_PUBLIC_KEY`.
 */
import { isDesktopApp, isNativeApp } from './app-platform';
import { getActiveSyncToken, isKvCloudConfigured } from './cloud-kv';

// Читаем env лениво (не const на импорте), чтобы тесты могли подменять env через vi.stubEnv.
const supabaseUrl = (): string => String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const supabaseAnon = (): string => String(import.meta.env.VITE_SUPABASE_ANON_KEY || '');
const vapidPublicKey = (): string => String(import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY || '').trim();

export const WEB_PUSH_PREFS_KEY = 'he_web_push_v1';
export const WEB_PUSH_SYNC_SIG_KEY = 'he_web_push_sync_sig_v1';
/**
 * Окно дедупа идентичной загрузки заданий. Небольшое (1 мин): сервер удаляет
 * незавершённые задания владельца при clear/unregister с другого устройства, и
 * подпись этого не видит — окно ограничивает возможный пропуск напоминаний.
 */
export const WEB_PUSH_SYNC_MIN_INTERVAL_MS = 60_000;
export const WEB_PUSH_SW_URL = '/push-sw.js';
export const WEB_PUSH_EVENT = 'he-web-push';
export const WEB_PUSH_JOBS_LIMIT = 200;

export type WebPushUnavailableReason = 'native' | 'desktop' | 'unsupported' | 'no-config' | 'no-token';

export interface WebPushCapability {
  supported: boolean;
  reason: 'ok' | WebPushUnavailableReason;
  hasVapidKey: boolean;
  cloudConfigured: boolean;
  hasToken: boolean;
}

export interface WebPushPrefs {
  enabled: boolean;
  endpoint: string | null;
  subscribedAt: number | null;
  lastSyncAt: number | null;
  lastError: string | null;
}

export interface WebPushJob {
  key: string;
  title: string;
  body: string;
  atMs: number;
}

export type WebPushError =
  WebPushUnavailableReason | 'permission-denied' | 'subscribe-failed' | 'no-keys' | 'server' | 'exception';

export interface WebPushActionResult {
  ok: boolean;
  error?: WebPushError;
  detail?: string;
}

export interface WebPushSyncResult {
  ok: boolean;
  uploaded: number;
  skipped?: 'disabled' | 'unavailable';
  error?: string;
}

interface FetchLike {
  (input: string, init?: RequestInit): Promise<Response>;
}

const DEFAULT_PREFS: WebPushPrefs = {
  enabled: false,
  endpoint: null,
  subscribedAt: null,
  lastSyncAt: null,
  lastError: null,
};

function ls(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function getWebPushPrefs(): WebPushPrefs {
  const storage = ls();
  if (!storage) return { ...DEFAULT_PREFS };
  try {
    const raw = JSON.parse(storage.getItem(WEB_PUSH_PREFS_KEY) || 'null') as Partial<WebPushPrefs> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
    return {
      enabled: raw.enabled === true,
      endpoint: typeof raw.endpoint === 'string' ? raw.endpoint : null,
      subscribedAt: typeof raw.subscribedAt === 'number' && Number.isFinite(raw.subscribedAt) ? raw.subscribedAt : null,
      lastSyncAt: typeof raw.lastSyncAt === 'number' && Number.isFinite(raw.lastSyncAt) ? raw.lastSyncAt : null,
      lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writeWebPushPrefs(next: WebPushPrefs): void {
  const storage = ls();
  if (!storage) return;
  try {
    storage.setItem(WEB_PUSH_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* quota — состояние подписки остаётся в браузере */
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(WEB_PUSH_EVENT, { detail: next }));
    }
  } catch {
    /* no-op */
  }
}

interface WebPushSyncSigRecord {
  sig: string;
  at: number;
  /** Хэш token+endpoint+URL: подпись одного устройства/подписки, не общая на аккаунт. */
  scope: string;
}

function readStoredSyncSig(): WebPushSyncSigRecord | null {
  const storage = ls();
  if (!storage) return null;
  try {
    const raw = JSON.parse(storage.getItem(WEB_PUSH_SYNC_SIG_KEY) || 'null') as Partial<WebPushSyncSigRecord> | null;
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.sig !== 'string' || !raw.sig) return null;
    if (typeof raw.at !== 'number' || !Number.isFinite(raw.at)) return null;
    if (typeof raw.scope !== 'string' || !raw.scope) return null;
    return { sig: raw.sig, at: raw.at, scope: raw.scope };
  } catch {
    return null;
  }
}

function writeStoredSyncSig(sig: string, at: number, scope: string): void {
  const storage = ls();
  if (!storage) return;
  try {
    storage.setItem(WEB_PUSH_SYNC_SIG_KEY, JSON.stringify({ sig, at, scope }));
  } catch {
    /* quota — повторная загрузка того же payload не критична */
  }
}

function clearStoredSyncSig(): void {
  try {
    ls()?.removeItem(WEB_PUSH_SYNC_SIG_KEY);
  } catch {
    /* no-op */
  }
}

export function isWebPushEnabled(): boolean {
  return getWebPushPrefs().enabled === true;
}

export function getWebPushCapability(): WebPushCapability {
  const hasVapidKey = vapidPublicKey().length > 0;
  const cloudConfigured = !!supabaseUrl() && !!supabaseAnon() && isKvCloudConfigured();
  const hasToken = !!getActiveSyncToken();
  const base = { hasVapidKey, cloudConfigured, hasToken };
  if (isNativeApp()) {
    return { supported: false, reason: 'native', ...base };
  }
  // Windows desktop: Service Worker снимается (main.tsx), push не используется —
  // напоминания идут через системные уведомления Windows и Планировщик задач.
  if (isDesktopApp()) {
    return { supported: false, reason: 'desktop', ...base };
  }
  if (!cloudConfigured || !hasVapidKey) {
    return { supported: false, reason: 'no-config', ...base };
  }
  if (!hasToken) {
    return { supported: false, reason: 'no-token', ...base };
  }
  const swOk =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    typeof Notification !== 'undefined';
  if (!swOk) {
    return { supported: false, reason: 'unsupported', ...base };
  }
  return { supported: true, reason: 'ok', ...base };
}

/** Base64url VAPID public key → байты для PushManager.subscribe. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = typeof atob === 'function' ? atob(base64) : '';
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function rpcHeaders(token: string): Record<string, string> {
  return {
    apikey: supabaseAnon(),
    Authorization: `Bearer ${supabaseAnon()}`,
    'Content-Type': 'application/json',
    'x-user-token': token,
  };
}

async function readError(resp: Response): Promise<string> {
  let text = '';
  try {
    text = await resp.text();
  } catch {
    text = '';
  }
  const trimmed = text.trim().slice(0, 200);
  return trimmed ? `HTTP ${resp.status}: ${trimmed}` : `HTTP ${resp.status}`;
}

function errorDetail(reason: WebPushError, capability?: WebPushCapability): string {
  switch (reason) {
    case 'native':
      return 'APK использует системные локальные уведомления — web push не требуется.';
    case 'desktop':
      return 'В Windows-версии web push не используется: напоминания идут через системные уведомления Windows и Планировщик задач.';
    case 'unsupported':
      return 'Браузер или WebView не поддерживает Service Worker Push.';
    case 'no-config':
      return capability && !capability.cloudConfigured
        ? 'Облако Supabase не настроено в сборке.'
        : 'Не задан VITE_WEB_PUSH_PUBLIC_KEY — сервер web push не сконфигурирован.';
    case 'no-token':
      return 'Облако не привязано: привяжите синхронизацию, чтобы получать фоновые push.';
    case 'permission-denied':
      return 'Разрешение на уведомления не выдано.';
    case 'no-keys':
      return 'Браузер не вернул ключи push-подписки.';
    case 'subscribe-failed':
      return 'Не удалось создать push-подписку.';
    case 'server':
      return 'Сервер push отклонил запрос.';
    default:
      return 'Не удалось включить web push.';
  }
}

export interface EnableWebPushOptions {
  fetchImpl?: FetchLike;
  requestPermission?: () => Promise<NotificationPermission>;
  registration?: ServiceWorkerRegistration;
}

/** Включить web push: разрешение → SW → PushManager.subscribe → RPC регистрации. */
export async function enableWebPush(opts: EnableWebPushOptions = {}): Promise<WebPushActionResult> {
  const capability = getWebPushCapability();
  if (!capability.supported) {
    return {
      ok: false,
      error: capability.reason === 'ok' ? 'exception' : capability.reason,
      detail: errorDetail(capability.reason === 'ok' ? 'exception' : capability.reason, capability),
    };
  }
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    let permission: NotificationPermission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
    if (permission !== 'granted') {
      permission = opts.requestPermission ? await opts.requestPermission() : await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return { ok: false, error: 'permission-denied', detail: errorDetail('permission-denied') };
    }
    const regPromise: Promise<ServiceWorkerRegistration> = opts.registration
      ? Promise.resolve(opts.registration)
      : navigator.serviceWorker
          .register(WEB_PUSH_SW_URL, { scope: '/' })
          .then((reg) => (reg.pushManager ? reg : navigator.serviceWorker.ready));
    const registration = await regPromise;
    const pushManager = registration.pushManager;
    if (!pushManager) {
      return { ok: false, error: 'subscribe-failed', detail: errorDetail('unsupported') };
    }
    let subscription = await pushManager.getSubscription();
    if (!subscription) {
      subscription = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) as unknown as BufferSource,
      });
    }
    const p256dhRaw = subscription.getKey ? subscription.getKey('p256dh') : null;
    const authRaw = subscription.getKey ? subscription.getKey('auth') : null;
    if (!p256dhRaw || !authRaw) {
      return { ok: false, error: 'no-keys', detail: errorDetail('no-keys') };
    }
    const token = getActiveSyncToken();
    if (!token) {
      return { ok: false, error: 'no-token', detail: errorDetail('no-token') };
    }
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/web_push_register`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({
        p_token: token,
        p_endpoint: subscription.endpoint,
        p_p256dh: toBase64Url(p256dhRaw),
        p_auth: toBase64Url(authRaw),
        p_ua: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 200) : null,
      }),
    });
    if (!resp.ok) {
      const detail = await readError(resp);
      writeWebPushPrefs({ ...getWebPushPrefs(), enabled: false, lastError: detail });
      return { ok: false, error: 'server', detail };
    }
    const now = Date.now();
    writeWebPushPrefs({
      enabled: true,
      endpoint: subscription.endpoint,
      subscribedAt: now,
      lastSyncAt: null,
      lastError: null,
    });
    clearStoredSyncSig();
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    writeWebPushPrefs({ ...getWebPushPrefs(), lastError: detail.slice(0, 200) });
    return { ok: false, error: 'exception', detail: detail.slice(0, 200) };
  }
}

export interface DisableWebPushOptions {
  fetchImpl?: FetchLike;
  registration?: ServiceWorkerRegistration;
}

/** Выключить web push: отписка в браузере + RPC снятия подписки с честной ошибкой. */
export async function disableWebPush(opts: DisableWebPushOptions = {}): Promise<WebPushActionResult> {
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  const prev = getWebPushPrefs();
  let endpoint = prev.endpoint;
  let browserUnsubscribed = false;
  let failure: { error: WebPushError; detail: string } | null = null;
  try {
    const registration =
      opts.registration ??
      (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.getRegistration
        ? await navigator.serviceWorker.getRegistration(WEB_PUSH_SW_URL)
        : undefined);
    const subscription = registration ? await registration.pushManager?.getSubscription() : null;
    if (subscription) {
      endpoint = subscription.endpoint || endpoint;
      try {
        await subscription.unsubscribe();
        browserUnsubscribed = true;
      } catch (err) {
        failure = {
          error: 'exception',
          detail: (err instanceof Error ? err.message : String(err)).slice(0, 200),
        };
      }
    } else {
      // Браузерной подписки уже нет — считаем браузерную часть снятой.
      browserUnsubscribed = true;
    }
    const token = getActiveSyncToken();
    if (!failure && token && endpoint && supabaseUrl() && supabaseAnon()) {
      const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/web_push_unregister`, {
        method: 'POST',
        headers: rpcHeaders(token),
        body: JSON.stringify({ p_token: token, p_endpoint: endpoint }),
      });
      if (!resp.ok) failure = { error: 'server', detail: await readError(resp) };
    }
  } catch (err) {
    failure = {
      error: 'exception',
      detail: (err instanceof Error ? err.message : String(err)).slice(0, 200),
    };
  }
  if (failure) {
    // Если браузерная подписка снята — доставка уже невозможна, но ошибку сервера
    // показываем честно; если нет — оставляем enabled для повтора.
    if (browserUnsubscribed) {
      writeWebPushPrefs({ ...DEFAULT_PREFS, lastError: failure.detail.slice(0, 200) });
    } else {
      writeWebPushPrefs({ ...prev, enabled: true, lastError: failure.detail.slice(0, 200) });
    }
    return { ok: false, error: failure.error, detail: failure.detail };
  }
  writeWebPushPrefs({ ...DEFAULT_PREFS, lastError: null });
  clearStoredSyncSig();
  return { ok: true };
}

/**
 * Снять все незавершённые задания владельца на push-сервере (пустой sync).
 * Нужно при выключении уведомлений, даже если браузерная подписка уже недоступна.
 */
export async function clearWebPushJobs(opts: SyncWebPushJobsOptions = {}): Promise<WebPushSyncResult> {
  const prefs = getWebPushPrefs();
  if (!prefs.enabled) return { ok: false, uploaded: 0, skipped: 'disabled' };
  const token = getActiveSyncToken();
  if (!token || !supabaseUrl() || !supabaseAnon()) {
    return { ok: false, uploaded: 0, skipped: 'unavailable', error: 'no-token' };
  }
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/web_push_sync_jobs`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token, p_jobs: [] }),
    });
    if (!resp.ok) {
      const detail = await readError(resp);
      writeWebPushPrefs({ ...prefs, lastError: detail });
      return { ok: false, uploaded: 0, error: detail };
    }
    writeWebPushPrefs({ ...prefs, lastSyncAt: Date.now(), lastError: null });
    clearStoredSyncSig();
    return { ok: true, uploaded: 0 };
  } catch (err) {
    const detail = (err instanceof Error ? err.message : String(err)).slice(0, 200);
    writeWebPushPrefs({ ...prefs, lastError: detail });
    return { ok: false, uploaded: 0, error: detail };
  }
}

export interface SyncWebPushJobsOptions {
  fetchImpl?: FetchLike;
  now?: number;
}

/**
 * Провайдеры дополнительных push-задач (F-10): модули (например, дневник
 * поддержки БАД) регистрируют функцию, возвращающую ближайшие задачи; общий
 * syncDueNotifications подмешивает их к своему плану при включённом web push.
 */
export type WebPushJobProvider = (nowMs: number) => WebPushJob[];

const webPushJobProviders = new Set<WebPushJobProvider>();

export function registerWebPushJobProvider(provider: WebPushJobProvider): () => void {
  if (typeof provider !== 'function') return () => {};
  webPushJobProviders.add(provider);
  return () => {
    webPushJobProviders.delete(provider);
  };
}

/** Собрать задачи всех зарегистрированных провайдеров (дедуп по key, валидные atMs>now). */
export function collectWebPushProviderJobs(nowMs: number = Date.now()): WebPushJob[] {
  const out: WebPushJob[] = [];
  const seen = new Set<string>();
  for (const provider of Array.from(webPushJobProviders)) {
    let jobs: WebPushJob[] = [];
    try {
      jobs = provider(nowMs) || [];
    } catch {
      continue;
    }
    if (!Array.isArray(jobs)) continue;
    for (const job of jobs) {
      if (!job || typeof job !== 'object') continue;
      const key = String(job.key ?? '')
        .trim()
        .slice(0, 120);
      const atMs = Number(job.atMs);
      if (!key || seen.has(key) || !Number.isFinite(atMs) || atMs <= nowMs) continue;
      seen.add(key);
      out.push({
        key,
        title: String(job.title ?? '')
          .trim()
          .slice(0, 120),
        body: String(job.body ?? '')
          .trim()
          .slice(0, 200),
        atMs: Math.round(atMs),
      });
      if (out.length >= WEB_PUSH_JOBS_LIMIT) return out;
    }
  }
  return out;
}

export function _resetWebPushJobProvidersForTests(): void {
  webPushJobProviders.clear();
}

type CleanWebPushJob = { job_key: string; title: string; body: string; at_ms: number };

function hashSyncPayload(payload: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i += 1) {
    const code = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function webPushJobsSignature(jobs: readonly CleanWebPushJob[]): string {
  return hashSyncPayload(JSON.stringify(jobs));
}

/** Загрузить ближайшие запланированные уведомления на сервер (идемпотентно по job_key). */
export async function syncWebPushJobs(
  jobs: readonly WebPushJob[],
  opts: SyncWebPushJobsOptions = {},
): Promise<WebPushSyncResult> {
  const prefs = getWebPushPrefs();
  if (!prefs.enabled) return { ok: false, uploaded: 0, skipped: 'disabled' };
  const capability = getWebPushCapability();
  if (!capability.supported) return { ok: false, uploaded: 0, skipped: 'unavailable', error: capability.reason };
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = Number.isFinite(opts.now) ? Number(opts.now) : Date.now();
  const seen = new Set<string>();
  const clean: CleanWebPushJob[] = [];
  for (const job of jobs) {
    if (!job || typeof job !== 'object') continue;
    const key = String(job.key ?? '')
      .trim()
      .slice(0, 120);
    const title = String(job.title ?? '')
      .trim()
      .slice(0, 120);
    const body = String(job.body ?? '')
      .trim()
      .slice(0, 200);
    const atMs = Number(job.atMs);
    if (!key || seen.has(key) || !Number.isFinite(atMs) || atMs <= now) continue;
    seen.add(key);
    clean.push({ job_key: key, title: title || 'Напоминание', body, at_ms: Math.round(atMs) });
    if (clean.length >= WEB_PUSH_JOBS_LIMIT) break;
  }
  const token = getActiveSyncToken();
  if (!token) return { ok: false, uploaded: 0, skipped: 'unavailable', error: 'no-token' };
  const sig = webPushJobsSignature(clean);
  // Подпись привязана к токену, endpoint и URL проекта: смена аккаунта/подписки
  // не должна пропускать нужную загрузку заданий из-за совпадения payload.
  const scope = hashSyncPayload(`${token}\u0000${getWebPushPrefs().endpoint || ''}\u0000${supabaseUrl()}`);
  const storedSig = readStoredSyncSig();
  if (storedSig && storedSig.scope === scope && storedSig.sig === sig) {
    const age = now - storedSig.at;
    if (age >= 0 && age < WEB_PUSH_SYNC_MIN_INTERVAL_MS) return { ok: true, uploaded: 0 };
  }
  try {
    const resp = await fetchImpl(`${supabaseUrl()}/rest/v1/rpc/web_push_sync_jobs`, {
      method: 'POST',
      headers: rpcHeaders(token),
      body: JSON.stringify({ p_token: token, p_jobs: clean }),
    });
    if (!resp.ok) {
      const detail = await readError(resp);
      writeWebPushPrefs({ ...prefs, lastError: detail });
      return { ok: false, uploaded: 0, error: detail };
    }
    writeWebPushPrefs({ ...prefs, lastSyncAt: now, lastError: null });
    writeStoredSyncSig(sig, now, scope);
    return { ok: true, uploaded: clean.length };
  } catch (err) {
    const detail = (err instanceof Error ? err.message : String(err)).slice(0, 200);
    writeWebPushPrefs({ ...prefs, lastError: detail });
    return { ok: false, uploaded: 0, error: detail };
  }
}

/** Тестовый сброс локального состояния (не трогает браузерную подписку). */
export function _resetWebPushForTests(): void {
  webPushJobProviders.clear();
  try {
    ls()?.removeItem(WEB_PUSH_PREFS_KEY);
  } catch {
    /* no-op */
  }
  clearStoredSyncSig();
}

/** Текстовое пояснение причины недоступности (RU/EN для UI-карточки). */
export function describeWebPushReason(
  reason: WebPushCapability['reason'] | WebPushError,
  capability: WebPushCapability,
  locale: 'ru' | 'en',
): string {
  const ru: Record<string, string> = {
    ok: 'Push готов к включению.',
    native: 'В APK фоновые напоминания идут через системные уведомления — web push не нужен.',
    desktop:
      'В Windows-версии web push не используется: напоминания идут через системные уведомления Windows и Планировщик задач.',
    unsupported: 'Браузер или WebView не поддерживает Service Worker Push.',
    'no-config': !capability.cloudConfigured
      ? 'Облако Supabase не настроено в сборке.'
      : 'Не задан VAPID public key (VITE_WEB_PUSH_PUBLIC_KEY) — push-сервер не сконфигурирован.',
    'no-token': 'Облако не привязано: привяжите синхронизацию, чтобы получать фоновые push.',
    'permission-denied': 'Разрешение на уведомления не выдано.',
    'subscribe-failed': 'Не удалось создать push-подписку.',
    'no-keys': 'Браузер не вернул ключи push-подписки.',
    server: 'Сервер push отклонил запрос.',
    exception: 'Не удалось выполнить действие web push.',
  };
  const en: Record<string, string> = {
    ok: 'Push is ready to enable.',
    native: 'APK uses system notifications — web push is not needed.',
    desktop:
      'Web push is not used in the Windows version: reminders use Windows system notifications and Task Scheduler.',
    unsupported: 'This browser or WebView does not support Service Worker Push.',
    'no-config': !capability.cloudConfigured
      ? 'Supabase cloud is not configured in this build.'
      : 'VAPID public key (VITE_WEB_PUSH_PUBLIC_KEY) is missing — push server is not configured.',
    'no-token': 'Cloud is not linked: link sync to receive background push.',
    'permission-denied': 'Notification permission was not granted.',
    'subscribe-failed': 'Could not create a push subscription.',
    'no-keys': 'Browser did not return push subscription keys.',
    server: 'Push server rejected the request.',
    exception: 'Web push action failed.',
  };
  return (locale === 'en' ? en : ru)[reason] ?? (locale === 'en' ? en.exception : ru.exception);
}
