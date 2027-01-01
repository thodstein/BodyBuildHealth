/**
 * posture-reminder.ts — D-15: локальное напоминание «сядь ровно» без камеры.
 *
 * Чистый детерминированный движок (без React/UI, без Notification API и без
 * запросов разрешений ОС): напоминание живёт только внутри открытого приложения.
 *
 *  - настройки в localStorage `he_joints_posture_reminder_v1`: вкл/выкл, интервал
 *    `everyMin` (клэмп 15–120, по умолчанию 45), тихие часы `quietStart`–`quietEnd`
 *    (HH:MM, с переходом через полночь; равные значения — тихие часы выключены);
 *    битый JSON / чужие типы санитизируются к дефолту;
 *  - `nextPostureReminderAt(now, settings)` — ближайшее разрешённое время
 *    (выключено → null, попадание в тихие часы переносится на их конец);
 *  - `shouldShowPostureReminder(now, settings, lastShownAt, snoozedUntil?)` — можно ли
 *    показать баннер: не чаще `everyMin`, не в тихие часы, не при выключенном
 *    напоминании; `snoozedUntil` («Отложить») срабатывает сразу по истечении срока;
 *  - `snoozePostureReminder(now, minutes?)` — момент возврата после отсрочки
 *    (клэмп 5–60 мин, по умолчанию 10).
 *
 * Это бытовое напоминание об осанке, не диагноз и не лечение.
 *
 * @module posture-reminder
 */

export const POSTURE_REMINDER_KEY = 'he_joints_posture_reminder_v1';

export const POSTURE_REMINDER_EVERY_MIN_MIN = 15;
export const POSTURE_REMINDER_EVERY_MIN_MAX = 120;
export const POSTURE_REMINDER_DEFAULT_EVERY_MIN = 45;
export const POSTURE_REMINDER_EVERY_OPTIONS_MIN = [15, 30, 45, 60, 90, 120] as const;

export const POSTURE_REMINDER_DEFAULT_QUIET_START = '22:00';
export const POSTURE_REMINDER_DEFAULT_QUIET_END = '08:00';

export const POSTURE_REMINDER_SNOOZE_MIN = 5;
export const POSTURE_REMINDER_SNOOZE_MAX = 60;
export const POSTURE_REMINDER_DEFAULT_SNOOZE_MIN = 10;

/** Нейтральная микро-пауза для баннера (не медицинская рекомендация). */
export const POSTURE_REMINDER_TIP_RU = 'Встань, сведи лопатки, 10 медленных повторов — без рывков.';

export interface PostureReminderSettings {
  enabled: boolean;
  /** Интервал между напоминаниями, минуты (клэмп 15–120). */
  everyMin: number;
  /** Начало тихих часов HH:MM (локальное время). */
  quietStart?: string;
  /** Конец тихих часов HH:MM (локальное время). */
  quietEnd?: string;
}

export interface PostureReminderState extends PostureReminderSettings {
  /** Время последнего показа баннера, epoch ms (или ручной проверки). */
  lastShownAt?: number;
  /** До какого момента (epoch ms) напоминание отложено кнопкой «Отложить». */
  snoozedUntil?: number;
}

export type PostureTimeInput = Date | number;

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MINUTE_MS = 60_000;

export function isValidPostureQuietTime(value: unknown): value is string {
  return typeof value === 'string' && HHMM_RE.test(value);
}

/** Клэмп интервала напоминания: 15–120 мин, по умолчанию 45. */
export function clampPostureEveryMin(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return POSTURE_REMINDER_DEFAULT_EVERY_MIN;
  return Math.max(POSTURE_REMINDER_EVERY_MIN_MIN, Math.min(POSTURE_REMINDER_EVERY_MIN_MAX, Math.round(value)));
}

/** Клэмп отсрочки: 5–60 мин, по умолчанию 10. */
export function clampPostureSnoozeMin(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return POSTURE_REMINDER_DEFAULT_SNOOZE_MIN;
  return Math.max(POSTURE_REMINDER_SNOOZE_MIN, Math.min(POSTURE_REMINDER_SNOOZE_MAX, Math.round(value)));
}

export function defaultPostureReminderSettings(): PostureReminderSettings {
  return {
    enabled: false,
    everyMin: POSTURE_REMINDER_DEFAULT_EVERY_MIN,
    quietStart: POSTURE_REMINDER_DEFAULT_QUIET_START,
    quietEnd: POSTURE_REMINDER_DEFAULT_QUIET_END,
  };
}

function sanitizeTimestamp(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value);
}

/** Санитизация состояния из хранилища: мусор → дефолт, без исключений. */
export function sanitizePostureReminderState(raw: unknown): PostureReminderState {
  const base = defaultPostureReminderSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const out: PostureReminderState = {
    enabled: r.enabled === true,
    everyMin: clampPostureEveryMin(r.everyMin),
    quietStart: isValidPostureQuietTime(r.quietStart) ? r.quietStart : base.quietStart,
    quietEnd: isValidPostureQuietTime(r.quietEnd) ? r.quietEnd : base.quietEnd,
  };
  const lastShownAt = sanitizeTimestamp(r.lastShownAt);
  if (lastShownAt != null) out.lastShownAt = lastShownAt;
  const snoozedUntil = sanitizeTimestamp(r.snoozedUntil);
  if (snoozedUntil != null) out.snoozedUntil = snoozedUntil;
  return out;
}

/** Только настройки (без runtime-меток последнего показа/отсрочки). */
export function sanitizePostureReminderSettings(raw: unknown): PostureReminderSettings {
  const state = sanitizePostureReminderState(raw);
  return {
    enabled: state.enabled,
    everyMin: state.everyMin,
    quietStart: state.quietStart,
    quietEnd: state.quietEnd,
  };
}

export function loadPostureReminderState(): PostureReminderState {
  try {
    if (typeof localStorage === 'undefined') return defaultPostureReminderSettings();
    const raw = localStorage.getItem(POSTURE_REMINDER_KEY);
    if (!raw) return defaultPostureReminderSettings();
    return sanitizePostureReminderState(JSON.parse(raw));
  } catch {
    return defaultPostureReminderSettings();
  }
}

/** Сохранить состояние; true — только если запись подтверждена обратным чтением. */
export function savePostureReminderState(state: PostureReminderState): boolean {
  const clean = sanitizePostureReminderState(state);
  try {
    if (typeof localStorage === 'undefined') return false;
    const payload = JSON.stringify(clean);
    localStorage.setItem(POSTURE_REMINDER_KEY, payload);
    return localStorage.getItem(POSTURE_REMINDER_KEY) === payload;
  } catch {
    return false;
  }
}

function toMs(now: PostureTimeInput | null | undefined): number {
  if (now instanceof Date) return now.getTime();
  return typeof now === 'number' && Number.isFinite(now) ? now : NaN;
}

function parseHm(value: string | undefined): number | null {
  if (typeof value !== 'string') return null;
  const m = HHMM_RE.exec(value);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function resolveQuietWindow(settings: PostureReminderSettings): { start: number; end: number } | null {
  const start = parseHm(settings.quietStart);
  const end = parseHm(settings.quietEnd);
  if (start == null || end == null || start === end) return null;
  return { start, end };
}

/**
 * Попадает ли момент в тихие часы. Поддерживает окно через полночь
 * (например 22:00–08:00); границы включительно-исключительные: [start, end).
 * Равные start/end означают, что тихие часы выключены.
 */
export function isPostureQuietTime(now: PostureTimeInput, settings: PostureReminderSettings): boolean {
  const ms = toMs(now);
  if (!Number.isFinite(ms)) return false;
  const s = sanitizePostureReminderSettings(settings);
  const win = resolveQuietWindow(s);
  if (!win) return false;
  const d = new Date(ms);
  const minuteOfDay = d.getHours() * 60 + d.getMinutes();
  if (win.start < win.end) return minuteOfDay >= win.start && minuteOfDay < win.end;
  return minuteOfDay >= win.start || minuteOfDay < win.end;
}

/** Ближайший конец тихих часов после момента `fromMs` (локальный календарь). */
function quietEndAfter(fromMs: number, quietEnd: string | undefined): Date {
  const endMin = parseHm(quietEnd) ?? 0;
  const d = new Date(fromMs);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(endMin / 60), endMin % 60, 0, 0);
  if (end.getTime() <= fromMs) end.setDate(end.getDate() + 1);
  return end;
}

/**
 * Ближайшее разрешённое время напоминания относительно `now`:
 *  - выключено / некорректное время → null;
 *  - кандидат = now + everyMin (с клэмпом 15–120);
 *  - если кандидат попадает в тихие часы — перенос на конец тихих часов.
 */
export function nextPostureReminderAt(now: PostureTimeInput, settings: PostureReminderSettings): Date | null {
  const ms = toMs(now);
  if (!Number.isFinite(ms)) return null;
  const s = sanitizePostureReminderSettings(settings);
  if (!s.enabled) return null;
  const candidateMs = ms + s.everyMin * MINUTE_MS;
  if (!isPostureQuietTime(candidateMs, s)) return new Date(candidateMs);
  return quietEndAfter(candidateMs, s.quietEnd);
}

/**
 * Пора ли показывать баннер «сядь ровно»:
 *  - выключено → false;
 *  - тихие часы → false;
 *  - идёт отсрочка (`now < snoozedUntil`) → false;
 *  - отсрочка истекла и была назначена позже последнего показа → true
 *    (отсрочка срабатывает сразу, не дожидаясь общего интервала);
 *  - иначе — не чаще `everyMin` от `lastShownAt`; без `lastShownAt` → true.
 */
export function shouldShowPostureReminder(
  now: PostureTimeInput,
  settings: PostureReminderSettings,
  lastShownAt?: PostureTimeInput | null,
  snoozedUntil?: PostureTimeInput | null,
): boolean {
  const ms = toMs(now);
  if (!Number.isFinite(ms)) return false;
  const s = sanitizePostureReminderSettings(settings);
  if (!s.enabled) return false;
  if (isPostureQuietTime(ms, s)) return false;
  const lastMs = toMs(lastShownAt);
  const snoozeMs = toMs(snoozedUntil);
  const hasLast = Number.isFinite(lastMs);
  const hasSnooze = Number.isFinite(snoozeMs);
  if (hasSnooze) {
    if (ms < snoozeMs) return false;
    if (!hasLast || snoozeMs > lastMs) return true;
  }
  if (!hasLast) return true;
  if (ms < lastMs) return false;
  return ms - lastMs >= s.everyMin * MINUTE_MS;
}

/** Момент возврата после «Отложить на N мин» (клэмп 5–60, по умолчанию 10). */
export function snoozePostureReminder(now: PostureTimeInput, minutes?: number): Date {
  const ms = toMs(now);
  return new Date(ms + clampPostureSnoozeMin(minutes) * MINUTE_MS);
}
