/**
 * desktop-lock.ts — блокировка Windows-приложения (Electron) локальным PIN
 * и единым выбором дополнительного способа разблокировки: `pin`, `webauthn`
 * (Windows Hello через WebAuthn/native-bridge) или `native` (нативный WinRT
 * UserConsentVerifier). PIN всегда остаётся запасным.
 *
 * ЗАЧЕМ. Ноутбук/ПК может остаться открытым без присмотра. PIN защищает экран
 * приложения от «взял посмотреть» и не претендует на шифрование данных: файлы
 * на диске по-прежнему доступны тому, у кого есть доступ к системе.
 *
 * КАК ХРАНИМ:
 *  • ключ `he_desktop_lock_v1` — свойство устройства (в data-space.ts он
 *    device-level, поэтому не переключается вместе с атлетом и не уезжает в
 *    облако);
 *  • вместо PIN хранится только PBKDF2-SHA256 (WebCrypto), соль и число
 *    итераций — открытого PIN в localStorage нет;
 *  • `unlockMethod: 'pin' | 'webauthn' | 'native'` — единственный источник
 *    правды для локскрина; `hello` (WebAuthn-ключ зарегистрирован) и
 *    `helloNative` (нативный Hello включён) держатся в синхроне с ним;
 *  • обратная совместимость: старая запись без `unlockMethod` с `hello:true`
 *    читается как `unlockMethod:'webauthn'`; без `hello` — как `'pin'`;
 *  • после 5 неверных попыток — пауза 30 секунд (счётчик и срок паузы хранятся
 *    в `he_desktop_lock_throttle_v1`, переживают Reload/перезапуск и сбрасываются
 *    при успешном входе или смене/выключении PIN);
 *  • автоблокировка по бездействию Windows — поле `autoLockMinutes` (0, 5, 15,
 *    30 или 60 минут; по умолчанию 15), действует только при включённом замке.
 *
 * ЧЕСТНАЯ ГРАНИЦА: без WebCrypto (`crypto.subtle`) PIN не сохраняется — мы не
 * подменяем его слабым хэшем и не пишем открытый текст. WebAuthn Hello зависит
 * от поддержки платформенным аутентификатором (в `app://`-origin Electron может
 * быть недоступен), нативный Hello — от WinRT UserConsentVerifier (PowerShell,
 * доступность проверяется в `desktop/hello-consent.cjs` с кешем); в любом
 * случае вход по PIN продолжает работать, а UI честно говорит о недоступности.
 */

import { authenticateWithBiometrics, disableBiometrics, isBiometricAvailable } from './native-bridge';

export const DESKTOP_LOCK_KEY = 'he_desktop_lock_v1';
export const DESKTOP_LOCK_STORAGE_KEY = DESKTOP_LOCK_KEY;
export const DESKTOP_LOCK_THROTTLE_KEY = 'he_desktop_lock_throttle_v1';
export const DESKTOP_LOCK_VERSION = 1;
export const DESKTOP_PIN_ALGO = 'PBKDF2-SHA256' as const;
export const DESKTOP_PIN_MIN = 4;
export const DESKTOP_PIN_MAX = 8;
export const DESKTOP_PIN_ITERATIONS = 100_000;
export const DESKTOP_PIN_MAX_ATTEMPTS = 5;
export const DESKTOP_PIN_COOLDOWN_MS = 30_000;
export const DESKTOP_AUTO_LOCK_DEFAULT = 15;
export const DESKTOP_AUTO_LOCK_OPTIONS = [0, 5, 15, 30, 60] as const;

export type DesktopAutoLockMinutes = (typeof DESKTOP_AUTO_LOCK_OPTIONS)[number];

/** Защита от испорченного/поддельного числа итераций (не продуктовый лимит). */
const MIN_ITERATIONS = 1;
const MAX_ITERATIONS = 1_000_000;

export type DesktopPinAlgo = typeof DESKTOP_PIN_ALGO;

export const DESKTOP_UNLOCK_METHODS = ['pin', 'webauthn', 'native'] as const;
export type DesktopUnlockMethod = (typeof DESKTOP_UNLOCK_METHODS)[number];
export const DESKTOP_UNLOCK_METHOD_DEFAULT: DesktopUnlockMethod = 'pin';

export interface DesktopPinRecord {
  salt: string;
  hash: string;
  iterations: number;
  algo: DesktopPinAlgo;
}

export interface DesktopLockSettings {
  version: 1;
  enabled: boolean;
  pin: DesktopPinRecord | null;
  /** WebAuthn Windows Hello (native-bridge): true только при unlockMethod 'webauthn'. */
  hello: boolean;
  /** Нативный WinRT UserConsentVerifier Hello включён: true только при unlockMethod 'native'. */
  helloNative: boolean;
  /** Единый выбор дополнительного способа разблокировки; PIN всегда остаётся запасным. */
  unlockMethod: DesktopUnlockMethod;
  autoLockMinutes: DesktopAutoLockMinutes;
  updatedAt: string;
}

/** Минимальный набор полей для чистых селекторов способа разблокировки. */
export type DesktopUnlockSettingsView = Partial<
  Pick<DesktopLockSettings, 'enabled' | 'pin' | 'hello' | 'helloNative' | 'unlockMethod'>
>;

export interface DesktopUnlockPolicy {
  method: DesktopUnlockMethod;
  /** Замок включён и PIN сохранён: вход по PIN разрешён всегда. */
  pin: boolean;
  /** WebAuthn-кнопка разрешена настройками (до проверки доступности в ОС). */
  webauthn: boolean;
  /** Кнопка нативного Hello разрешена настройками (до проверки доступности в ОС). */
  nativeHello: boolean;
}

export type DesktopPinError = 'short' | 'long' | 'nondigit' | 'weak-storage' | 'storage' | null;
export type DesktopHelloError = 'no-pin' | 'unavailable' | 'failed' | null;
export type DesktopUnlockMethodError = DesktopHelloError | 'invalid' | 'storage';

export interface DesktopUnlockMethodResult {
  ok: boolean;
  error: DesktopUnlockMethodError;
  settings: DesktopLockSettings;
}

export interface DesktopPinVerifyResult {
  ok: boolean;
  /** true — идёт пауза после серии неверных попыток (или она только что началась). */
  locked: boolean;
  /** Синоним `locked` в терминах coach-lock (совместимость с UI-паттерном). */
  throttled: boolean;
  /** Сколько ещё ждать (мс); 0 — можно пробовать. */
  remainingMs: number;
  /** Сколько попыток осталось до паузы. */
  attemptsLeft: number;
  remainingAttempts: number;
}

export interface DesktopPinSetResult {
  ok: boolean;
  error: DesktopPinError;
  settings: DesktopLockSettings;
}

export interface DesktopHelloResult {
  ok: boolean;
  error: DesktopHelloError;
  settings: DesktopLockSettings;
}

export interface DesktopAutoLockResult {
  ok: boolean;
  settings: DesktopLockSettings;
}

interface LockStorage {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function defaultStorage(): LockStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? (localStorage as unknown as LockStorage) : null;
  } catch {
    return null;
  }
}

export function emptyDesktopLock(): DesktopLockSettings {
  return {
    version: 1,
    enabled: false,
    pin: null,
    hello: false,
    helloNative: false,
    unlockMethod: DESKTOP_UNLOCK_METHOD_DEFAULT,
    autoLockMinutes: DESKTOP_AUTO_LOCK_DEFAULT,
    updatedAt: '',
  };
}

interface DesktopUnlockState {
  unlockMethod: DesktopUnlockMethod;
  hello: boolean;
  helloNative: boolean;
}

const PIN_ONLY_UNLOCK_STATE: Readonly<DesktopUnlockState> = Object.freeze({
  unlockMethod: 'pin',
  hello: false,
  helloNative: false,
});

function isUnlockMethod(value: unknown): value is DesktopUnlockMethod {
  return typeof value === 'string' && (DESKTOP_UNLOCK_METHODS as readonly string[]).includes(value);
}

function unlockStateFor(method: DesktopUnlockMethod): DesktopUnlockState {
  switch (method) {
    case 'webauthn':
      return { unlockMethod: 'webauthn', hello: true, helloNative: false };
    case 'native':
      return { unlockMethod: 'native', hello: false, helloNative: true };
    default:
      return { ...PIN_ONLY_UNLOCK_STATE };
  }
}

/**
 * Нормализация способа разблокировки из сохранённых полей:
 *  • валидный unlockMethod — канонический; 'webauthn' без hello:true
 *    (не зарегистрирован ключ) → fail-safe 'pin';
 *  • старая запись без unlockMethod: hello:true → 'webauthn', как раньше;
 *    helloNative:true → 'native'; иначе 'pin'.
 */
function normalizeUnlockState(rawMethod: unknown, rawHello: unknown, rawHelloNative: unknown): DesktopUnlockState {
  if (isUnlockMethod(rawMethod)) {
    if (rawMethod === 'webauthn' && rawHello !== true) return { ...PIN_ONLY_UNLOCK_STATE };
    return unlockStateFor(rawMethod);
  }
  if (rawHello === true) return unlockStateFor('webauthn');
  if (rawHelloNative === true) return unlockStateFor('native');
  return { ...PIN_ONLY_UNLOCK_STATE };
}

function withUnlockMethod(
  base: DesktopLockSettings,
  method: DesktopUnlockMethod,
  updatedAt: string,
): DesktopLockSettings {
  return { ...base, ...unlockStateFor(method), updatedAt };
}

function isAutoLockMinutes(value: unknown): value is DesktopAutoLockMinutes {
  return typeof value === 'number' && (DESKTOP_AUTO_LOCK_OPTIONS as readonly number[]).includes(value);
}

function normalizeAutoLockMinutes(value: unknown): DesktopAutoLockMinutes {
  return isAutoLockMinutes(value) ? value : DESKTOP_AUTO_LOCK_DEFAULT;
}

export function desktopPinPolicyError(pin: string): DesktopPinError {
  if (typeof pin !== 'string' || !/^\d+$/.test(pin)) return 'nondigit';
  if (pin.length < DESKTOP_PIN_MIN) return 'short';
  if (pin.length > DESKTOP_PIN_MAX) return 'long';
  return null;
}

export function desktopPinPolicyErrorText(error: DesktopPinError): string {
  switch (error) {
    case 'short':
      return `PIN короче ${DESKTOP_PIN_MIN} цифр — такой подбирается слишком легко.`;
    case 'long':
      return `PIN длиннее ${DESKTOP_PIN_MAX} цифр — запомнить сложно, а защита та же.`;
    case 'nondigit':
      return 'PIN — только цифры (0–9).';
    case 'weak-storage':
      return 'На этом устройстве недоступен WebCrypto — PIN нельзя сохранить безопасно.';
    case 'storage':
      return 'Не удалось сохранить настройку в хранилище. Освободите место и повторите.';
    default:
      return '';
  }
}

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

function subtleCrypto(): SubtleCrypto | null {
  try {
    const c = globalThis.crypto;
    if (!c || !c.subtle) return null;
    if (typeof c.subtle.importKey !== 'function' || typeof c.subtle.deriveBits !== 'function') return null;
    return c.subtle;
  } catch {
    return null;
  }
}

function randomSalt(): string {
  try {
    const arr = new Uint8Array(16);
    globalThis.crypto.getRandomValues(arr);
    return hex(arr);
  } catch {
    return '';
  }
}

async function derivePinHash(pin: string, salt: string, iterations: number): Promise<string | null> {
  const subtle = subtleCrypto();
  if (!subtle) return null;
  try {
    const enc = new TextEncoder();
    const key = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' },
      key,
      256,
    );
    return hex(new Uint8Array(bits));
  } catch {
    return null;
  }
}

/** Сравнение без раннего выхода по длине/символам. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function normalizePin(raw: unknown): DesktopPinRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<DesktopPinRecord>;
  if (r.algo !== DESKTOP_PIN_ALGO) return null;
  const salt = typeof r.salt === 'string' ? r.salt : '';
  const hash = typeof r.hash === 'string' ? r.hash : '';
  const iterations = Number(r.iterations);
  if (!salt || !hash) return null;
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) return null;
  return { salt, hash, iterations, algo: DESKTOP_PIN_ALGO };
}

/** Терпимый разбор: битый JSON/чужая версия/неполный PIN → выключенный замок. */
export function parseDesktopLock(raw: string | null | undefined): DesktopLockSettings {
  if (!raw) return emptyDesktopLock();
  try {
    const parsed = JSON.parse(raw) as Partial<DesktopLockSettings> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== DESKTOP_LOCK_VERSION) {
      return emptyDesktopLock();
    }
    const pin = normalizePin(parsed.pin);
    const enabled = parsed.enabled === true && pin !== null;
    const unlockState = enabled
      ? normalizeUnlockState(parsed.unlockMethod, parsed.hello, parsed.helloNative)
      : { ...PIN_ONLY_UNLOCK_STATE };
    return {
      version: 1,
      enabled,
      pin,
      hello: unlockState.hello,
      helloNative: unlockState.helloNative,
      unlockMethod: unlockState.unlockMethod,
      autoLockMinutes: normalizeAutoLockMinutes(parsed.autoLockMinutes),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return emptyDesktopLock();
  }
}

export function loadDesktopLock(storage: LockStorage | null = defaultStorage()): DesktopLockSettings {
  if (!storage || typeof storage.getItem !== 'function') return emptyDesktopLock();
  try {
    return parseDesktopLock(storage.getItem(DESKTOP_LOCK_KEY));
  } catch {
    return emptyDesktopLock();
  }
}

/** Сохранить настройку. true — запись реально прошла (ошибку хранилища UI должен показать). */
export function saveDesktopLock(
  settings: DesktopLockSettings,
  storage: LockStorage | null = defaultStorage(),
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(DESKTOP_LOCK_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function isDesktopLockEnabled(storage: LockStorage | null = defaultStorage()): boolean {
  const settings = loadDesktopLock(storage);
  return settings.enabled === true && settings.pin !== null;
}

/* ------------------------------------------------------------------ */
/* Единая модель способа разблокировки (чистые селекторы)               */
/* ------------------------------------------------------------------ */

/**
 * Что разрешено показывать/использовать на локскрине по текущим настройкам
 * (без учёта доступности ОС — её проверяют UI/мост отдельно).
 */
export function desktopUnlockPolicy(settings: DesktopUnlockSettingsView | null | undefined): DesktopUnlockPolicy {
  if (!settings || settings.enabled !== true || !settings.pin) {
    return { method: DESKTOP_UNLOCK_METHOD_DEFAULT, pin: false, webauthn: false, nativeHello: false };
  }
  const state = normalizeUnlockState(settings.unlockMethod, settings.hello, settings.helloNative);
  return {
    method: state.unlockMethod,
    pin: true,
    webauthn: state.unlockMethod === 'webauthn',
    nativeHello: state.unlockMethod === 'native',
  };
}

/** Действующий способ разблокировки; при выключенном замке всегда 'pin'. */
export function getDesktopUnlockMethod(settings: DesktopUnlockSettingsView | null | undefined): DesktopUnlockMethod {
  return desktopUnlockPolicy(settings).method;
}

/** Разрешено ли настройками разблокировать приложение этим способом (до проверки ОС). */
export function isDesktopUnlockMethodAllowed(
  settings: DesktopUnlockSettingsView | null | undefined,
  method: DesktopUnlockMethod,
): boolean {
  if (!isUnlockMethod(method)) return false;
  const policy = desktopUnlockPolicy(settings);
  if (!policy.pin) return false;
  if (method === 'pin') return true;
  return method === 'webauthn' ? policy.webauthn : policy.nativeHello;
}

/** Можно ли показывать на локскрине кнопку WebAuthn Windows Hello. */
export function canShowDesktopWebAuthnUnlock(settings: DesktopUnlockSettingsView | null | undefined): boolean {
  return desktopUnlockPolicy(settings).webauthn;
}

/** Можно ли показывать на локскрине кнопку нативного UserConsentVerifier Hello. */
export function canShowDesktopNativeHelloUnlock(settings: DesktopUnlockSettingsView | null | undefined): boolean {
  return desktopUnlockPolicy(settings).nativeHello;
}

/* ------------------------------------------------------------------ */
/* Throttle неверных попыток (переживает Reload/перезапуск)            */
/* ------------------------------------------------------------------ */

interface DesktopThrottleState {
  failed: number;
  lockedUntil: number;
}

let failedAttempts = 0;
let lockedUntilMs = 0;

function normalizeThrottle(raw: unknown): DesktopThrottleState {
  if (!raw || typeof raw !== 'object') return { failed: 0, lockedUntil: 0 };
  const r = raw as { failed?: unknown; lockedUntil?: unknown };
  const failed =
    typeof r.failed === 'number' && Number.isFinite(r.failed)
      ? Math.max(0, Math.min(DESKTOP_PIN_MAX_ATTEMPTS, Math.trunc(r.failed)))
      : 0;
  const lockedUntil =
    typeof r.lockedUntil === 'number' && Number.isFinite(r.lockedUntil) ? Math.max(0, Math.trunc(r.lockedUntil)) : 0;
  return { failed, lockedUntil };
}

function readThrottle(storage: LockStorage | null = defaultStorage()): DesktopThrottleState {
  if (storage && typeof storage.getItem === 'function') {
    try {
      const raw = storage.getItem(DESKTOP_LOCK_THROTTLE_KEY);
      if (raw) return normalizeThrottle(JSON.parse(raw));
    } catch {
      /* битый JSON — падаем в память процесса */
    }
  }
  return normalizeThrottle({ failed: failedAttempts, lockedUntil: lockedUntilMs });
}

function writeThrottle(state: DesktopThrottleState, storage: LockStorage | null = defaultStorage()): void {
  const next = normalizeThrottle(state);
  failedAttempts = next.failed;
  lockedUntilMs = next.lockedUntil;
  if (!storage) return;
  try {
    if (next.failed === 0 && next.lockedUntil === 0) {
      storage.removeItem?.(DESKTOP_LOCK_THROTTLE_KEY);
    } else {
      storage.setItem?.(DESKTOP_LOCK_THROTTLE_KEY, JSON.stringify(next));
    }
  } catch {
    /* хранилище недоступно — остаётся память процесса */
  }
}

export function resetDesktopPinThrottle(storage: LockStorage | null = defaultStorage()): void {
  failedAttempts = 0;
  lockedUntilMs = 0;
  try {
    storage?.removeItem?.(DESKTOP_LOCK_THROTTLE_KEY);
  } catch {
    /* ignore */
  }
}

/** Текущее состояние паузы (для UI/тестов); 0 мс — можно пробовать. */
export function getDesktopPinLockout(
  nowMs: number = Date.now(),
  storage: LockStorage | null = defaultStorage(),
): { locked: boolean; remainingMs: number } {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const state = readThrottle(storage);
  const remainingMs = Math.max(0, state.lockedUntil - now);
  return { locked: remainingMs > 0, remainingMs };
}

function lockedResult(remainingMs: number): DesktopPinVerifyResult {
  return {
    ok: false,
    locked: true,
    throttled: true,
    remainingMs,
    attemptsLeft: 0,
    remainingAttempts: 0,
  };
}

/* ------------------------------------------------------------------ */
/* PIN: установка / проверка / снятие                                   */
/* ------------------------------------------------------------------ */

/**
 * Задать или сменить PIN (4–8 цифр). Включает блокировку. Открытый PIN не
 * сохраняется — только соль и PBKDF2-SHA256-хэш в WebCrypto.
 */
export async function setDesktopPin(
  pin: string,
  opts: { now?: string; storage?: LockStorage | null } = {},
): Promise<DesktopPinSetResult> {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const current = loadDesktopLock(storage);
  const policy = desktopPinPolicyError(pin);
  if (policy) return { ok: false, error: policy, settings: current };
  if (!subtleCrypto()) return { ok: false, error: 'weak-storage', settings: current };
  const salt = randomSalt();
  if (!salt) return { ok: false, error: 'weak-storage', settings: current };
  const hash = await derivePinHash(pin, salt, DESKTOP_PIN_ITERATIONS);
  if (!hash) return { ok: false, error: 'weak-storage', settings: current };
  const next: DesktopLockSettings = {
    version: 1,
    enabled: true,
    pin: { salt, hash, iterations: DESKTOP_PIN_ITERATIONS, algo: DESKTOP_PIN_ALGO },
    // Выбранный способ разблокировки — дополнение к PIN: смена PIN его сохраняет.
    ...unlockStateFor(desktopUnlockPolicy(current).method),
    // Автоблокировка имеет смысл только у включённого замка; при первом включении — значение по умолчанию.
    autoLockMinutes: current.enabled && current.pin !== null ? current.autoLockMinutes : DESKTOP_AUTO_LOCK_DEFAULT,
    updatedAt: opts.now ?? new Date().toISOString(),
  };
  if (!saveDesktopLock(next, storage)) return { ok: false, error: 'storage', settings: current };
  resetDesktopPinThrottle(storage);
  return { ok: true, error: null, settings: next };
}

/**
 * Проверить PIN с паузой после 5 неверных попыток подряд (30 с). Счётчик и
 * срок паузы хранятся в `he_desktop_lock_throttle_v1` (переживают Reload и
 * перезапуск приложения); открытый PIN в localStorage не хранится.
 */
export async function verifyDesktopPin(
  pin: string,
  nowMs: number = Date.now(),
  storage: LockStorage | null = defaultStorage(),
): Promise<DesktopPinVerifyResult> {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const settings = loadDesktopLock(storage);
  const record = settings.enabled ? settings.pin : null;
  let state = readThrottle(storage);
  if (state.lockedUntil > 0 && state.lockedUntil <= now) {
    state = { failed: 0, lockedUntil: 0 };
    writeThrottle(state, storage);
  }
  if (!record) {
    resetDesktopPinThrottle(storage);
    return {
      ok: false,
      locked: false,
      throttled: false,
      remainingMs: 0,
      attemptsLeft: DESKTOP_PIN_MAX_ATTEMPTS,
      remainingAttempts: DESKTOP_PIN_MAX_ATTEMPTS,
    };
  }
  const waitMs = Math.max(0, state.lockedUntil - now);
  if (waitMs > 0) return lockedResult(waitMs);
  // Некорректный формат не проверяем криптографией и не тратим попытку.
  if (desktopPinPolicyError(pin)) {
    const left = Math.max(0, DESKTOP_PIN_MAX_ATTEMPTS - state.failed);
    return {
      ok: false,
      locked: false,
      throttled: false,
      remainingMs: 0,
      attemptsLeft: left,
      remainingAttempts: left,
    };
  }
  const derived = await derivePinHash(pin, record.salt, record.iterations);
  const ok = derived !== null && safeEqual(derived, record.hash);
  if (ok) {
    writeThrottle({ failed: 0, lockedUntil: 0 }, storage);
    return {
      ok: true,
      locked: false,
      throttled: false,
      remainingMs: 0,
      attemptsLeft: DESKTOP_PIN_MAX_ATTEMPTS,
      remainingAttempts: DESKTOP_PIN_MAX_ATTEMPTS,
    };
  }
  state = { failed: state.failed + 1, lockedUntil: 0 };
  if (state.failed >= DESKTOP_PIN_MAX_ATTEMPTS) {
    const lockedState = { failed: 0, lockedUntil: now + DESKTOP_PIN_COOLDOWN_MS };
    writeThrottle(lockedState, storage);
    return lockedResult(DESKTOP_PIN_COOLDOWN_MS);
  }
  writeThrottle(state, storage);
  const left = DESKTOP_PIN_MAX_ATTEMPTS - state.failed;
  return {
    ok: false,
    locked: false,
    throttled: false,
    remainingMs: 0,
    attemptsLeft: left,
    remainingAttempts: left,
  };
}

export interface DesktopDisableResult {
  ok: boolean;
  settings: DesktopLockSettings;
}

/** Выключить блокировку: снять PIN, Windows Hello (WebAuthn и нативный) и WebAuthn-ключ. */
export function disableDesktopLock(opts: { now?: string; storage?: LockStorage | null } = {}): DesktopDisableResult {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const current = loadDesktopLock(storage);
  const next: DesktopLockSettings = {
    version: 1,
    enabled: false,
    pin: null,
    ...unlockStateFor('pin'),
    autoLockMinutes: DESKTOP_AUTO_LOCK_DEFAULT,
    updatedAt: opts.now ?? new Date().toISOString(),
  };
  // Сначала фиксируем отключение: если запись не удалась, старый замок и
  // WebAuthn-ключ должны остаться согласованными.
  if (!saveDesktopLock(next, storage)) return { ok: false, settings: current };
  try {
    disableBiometrics();
  } catch {
    /* ключ мог не существовать — снятие замка важнее */
  }
  resetDesktopPinThrottle(storage);
  return { ok: true, settings: next };
}

/* ------------------------------------------------------------------ */
/* Windows Hello: единый выбор способа разблокировки                    */
/* ------------------------------------------------------------------ */

/**
 * Выбрать способ разблокировки помимо PIN:
 *  • 'pin' — только PIN; WebAuthn-ключ (если был) снимается;
 *  • 'webauthn' — WebAuthn Windows Hello (проверка доступности + подтверждение);
 *    `hello:true` сохраняется ТОЛЬКО после успеха;
 *  • 'native' — нативный WinRT UserConsentVerifier (только при подтверждённой
 *    доступности: `nativeAvailable:true`); требует включённого PIN.
 * Ошибка/недоступность/отмена не меняют сохранённую настройку и никогда не
 * блокируют вход по PIN.
 */
export async function setDesktopUnlockMethod(
  method: DesktopUnlockMethod,
  opts: { now?: string; storage?: LockStorage | null; nativeAvailable?: boolean } = {},
): Promise<DesktopUnlockMethodResult> {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const settings = loadDesktopLock(storage);
  const now = opts.now ?? new Date().toISOString();
  if (!isUnlockMethod(method)) return { ok: false, error: 'invalid', settings };
  if (method !== 'pin' && (!settings.enabled || !settings.pin)) {
    return { ok: false, error: 'no-pin', settings };
  }
  if (method === 'webauthn') {
    let available = false;
    try {
      available = await isBiometricAvailable();
    } catch {
      available = false;
    }
    if (!available) return { ok: false, error: 'unavailable', settings };
    let confirmed = false;
    try {
      confirmed = await authenticateWithBiometrics('Подключение Windows Hello для Health Engine');
    } catch {
      confirmed = false;
    }
    if (!confirmed) return { ok: false, error: 'failed', settings };
    const next = withUnlockMethod(settings, 'webauthn', now);
    if (!saveDesktopLock(next, storage)) return { ok: false, error: 'storage', settings };
    return { ok: true, error: null, settings: next };
  }
  if (method === 'native' && opts.nativeAvailable !== true) {
    return { ok: false, error: 'unavailable', settings };
  }
  const next = withUnlockMethod(settings, method, now);
  if (!saveDesktopLock(next, storage)) return { ok: false, error: 'storage', settings };
  // Уход с WebAuthn: после успешной записи снимаем зарегистрированный ключ,
  // чтобы активным остался один способ.
  if (settings.hello || settings.unlockMethod === 'webauthn') {
    try {
      disableBiometrics();
    } catch {
      /* ключа могло не быть */
    }
  }
  return { ok: true, error: null, settings: next };
}

/**
 * Совместимость со старым контрактом `setHello`: включение = способ 'webauthn';
 * выключение снимает WebAuthn-ключ и переводит активный 'webauthn' на 'pin'
 * (нативный способ 'native' при этом сохраняется).
 */
export async function setDesktopHello(
  on: boolean,
  opts: { now?: string; storage?: LockStorage | null } = {},
): Promise<DesktopHelloResult> {
  if (on) {
    const res = await setDesktopUnlockMethod('webauthn', opts);
    return {
      ok: res.ok,
      error: res.error === 'invalid' || res.error === 'storage' ? 'failed' : res.error,
      settings: res.settings,
    };
  }
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const settings = loadDesktopLock(storage);
  const now = opts.now ?? new Date().toISOString();
  const currentMethod = desktopUnlockPolicy(settings).method;
  const nextMethod: DesktopUnlockMethod = currentMethod === 'webauthn' ? 'pin' : currentMethod;
  const next = withUnlockMethod(settings, nextMethod, now);
  if (!saveDesktopLock(next, storage)) return { ok: false, error: 'failed', settings };
  try {
    disableBiometrics();
  } catch {
    /* ключа могло не быть */
  }
  return { ok: true, error: null, settings: next };
}

/* ------------------------------------------------------------------ */
/* Автоблокировка по бездействию (порог в минутах, 0 — выключена)        */
/* ------------------------------------------------------------------ */

/** Порог автоблокировки в мс; 0 — выключена или значение невалидно. */
export function desktopAutoLockThresholdMs(
  settings: Pick<DesktopLockSettings, 'autoLockMinutes'> | null | undefined,
): number {
  const minutes = settings?.autoLockMinutes;
  if (!isAutoLockMinutes(minutes) || minutes <= 0) return 0;
  return minutes * 60_000;
}

/** Пора ли блокировать экран: выключенная/невалидная настройка никогда не срабатывает. */
export function isDesktopAutoLockDue(
  settings: Pick<DesktopLockSettings, 'autoLockMinutes'> | null | undefined,
  idleSeconds: number,
): boolean {
  const thresholdMs = desktopAutoLockThresholdMs(settings);
  if (thresholdMs <= 0) return false;
  if (typeof idleSeconds !== 'number' || !Number.isFinite(idleSeconds) || idleSeconds < 0) return false;
  return idleSeconds * 1000 >= thresholdMs;
}

/**
 * Задать автоблокировку по бездействию (минуты из DESKTOP_AUTO_LOCK_OPTIONS).
 * Настройка имеет смысл только у включённого замка: при выключенном замке или
 * без PIN возвращаем {ok:false} и не меняем сохранённое.
 */
export function setDesktopAutoLock(
  minutes: number,
  opts: { now?: string; storage?: LockStorage | null } = {},
): DesktopAutoLockResult {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const current = loadDesktopLock(storage);
  if (!isAutoLockMinutes(minutes)) return { ok: false, settings: current };
  if (!current.enabled || current.pin === null) return { ok: false, settings: current };
  const next: DesktopLockSettings = {
    ...current,
    autoLockMinutes: minutes,
    updatedAt: opts.now ?? new Date().toISOString(),
  };
  if (!saveDesktopLock(next, storage)) return { ok: false, settings: current };
  return { ok: true, settings: next };
}

/* Псевдонимы по коротким именам контракта (load/save/isEnabled/setPin/verifyPin/disable/setHello). */
export const load = loadDesktopLock;
export const save = saveDesktopLock;
export const isEnabled = isDesktopLockEnabled;
export const setPin = setDesktopPin;
export const verifyPin = verifyDesktopPin;
export const disable = disableDesktopLock;
export const setHello = setDesktopHello;
export const setUnlockMethod = setDesktopUnlockMethod;
