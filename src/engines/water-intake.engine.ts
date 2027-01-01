/**
 * water-intake.engine.ts — чистая логика воды: серия дней достижения цели
 * и интервальные напоминания внутри активного окна дня.
 *
 * Хранилище — канонический `he_water_log` (`{ date, amountMl }[]`, допускаются
 * legacy-одиночка `{ date, amountMl }` и карта `{ [YYYY-MM-DD]: мл }`).
 * Медицинских рекомендаций здесь нет: цель приходит из водного ориентира,
 * интервал и окно задаёт пользователь.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../core/local-date';

export const WATER_LOG_STORAGE_KEY = 'he_water_log';

export interface WaterIntakeDay {
  /** Локальная календарная дата YYYY-MM-DD. */
  date: string;
  /** Выпито за день, мл. */
  ml: number;
}

export interface WaterLogEntry {
  date: string;
  amountMl: number;
}

export interface WaterStreak {
  current: number;
  best: number;
}

export interface WaterStreakOptions {
  /** Сегодняшняя локальная дата YYYY-MM-DD; по умолчанию — текущая дата. */
  today?: string;
}

export interface WaterReminderSettings {
  enabled: boolean;
  /** Шаг между напоминаниями, часов (клэмп 1..6). */
  everyHours: number;
  /** Начало активного окна, HH:MM (включительно). */
  windowStart: string;
  /** Конец активного окна, HH:MM (включительно, если попадает на шаг). */
  windowEnd: string;
}

export interface WaterReminderSlot {
  /** Локальная дата слота YYYY-MM-DD (окно через полночь даёт +1 день). */
  date: string;
  /** Локальное время HH:MM. */
  time: string;
  hour: number;
  minute: number;
  /** Абсолютный момент срабатывания в локальном времени. */
  at: Date;
}

export const WATER_REMINDER_MIN_HOURS = 1;
export const WATER_REMINDER_MAX_HOURS = 6;
export const WATER_REMINDER_MAX_SLOTS = 24;
export const WATER_REMINDER_DEFAULT: WaterReminderSettings = {
  enabled: false,
  everyHours: 2,
  windowStart: '09:00',
  windowEnd: '21:00',
};

const CLOCK_RE = /^(\d{1,2}):(\d{2})$/;

function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Нормализация времени `HH:MM`: битое/вне диапазона → fallback. */
export function normalizeWaterClock(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const m = CLOCK_RE.exec(value.trim());
  if (!m) return fallback;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return fallback;
  }
  return formatClock(hour, minute);
}

/** Шаг напоминаний: клэмп 1..6 ч; нечисловое → значение по умолчанию (2 ч). */
export function normalizeWaterEveryHours(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return WATER_REMINDER_DEFAULT.everyHours;
  return Math.min(WATER_REMINDER_MAX_HOURS, Math.max(WATER_REMINDER_MIN_HOURS, Math.round(n)));
}

/**
 * Терпимая нормализация настроек водяного напоминания: недостающее/битое
 * берётся из дефолтов; поддерживаются алиасы полей (`windowEveryHours`,
 * `intervalHours`, `start`/`end`).
 */
export function normalizeWaterReminderSettings(raw: unknown): WaterReminderSettings {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const everyRaw = r.everyHours ?? r.windowEveryHours ?? r.intervalHours;
  const startRaw = r.windowStart ?? r.start ?? r.startTime;
  const endRaw = r.windowEnd ?? r.end ?? r.endTime;
  return {
    enabled: r.enabled === true,
    everyHours: normalizeWaterEveryHours(everyRaw),
    windowStart: normalizeWaterClock(startRaw, WATER_REMINDER_DEFAULT.windowStart),
    windowEnd: normalizeWaterClock(endRaw, WATER_REMINDER_DEFAULT.windowEnd),
  };
}

/**
 * Прочитать дневник воды `he_water_log` в массив дней `{ date, ml }`
 * (по возрастанию даты, без дублей — на дату берётся максимум).
 * Битый JSON/чужой формат/нет хранилища → [].
 */
export function readWaterLogDays(storage?: Pick<Storage, 'getItem'> | null): WaterIntakeDay[] {
  const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
  if (!store || typeof store.getItem !== 'function') return [];
  let parsed: unknown;
  try {
    const raw = store.getItem(WATER_LOG_STORAGE_KEY);
    if (!raw) return [];
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  const byDate = new Map<string, number>();
  const add = (date: unknown, amount: unknown) => {
    if (typeof date !== 'string' || !isIsoDate(date)) return;
    const ml = Math.round(Number(amount));
    if (!Number.isFinite(ml) || ml <= 0) return;
    byDate.set(date, Math.max(byDate.get(date) ?? 0, ml));
  };
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      add(r.date, r.amountMl ?? r.ml);
    }
  } else if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.date === 'string') {
      // Legacy-одиночка { date, amountMl }.
      add(rec.date, rec.amountMl ?? rec.ml);
    } else {
      // Карта { [YYYY-MM-DD]: мл }.
      for (const [date, amount] of Object.entries(rec)) add(date, amount);
    }
  }
  return [...byDate.entries()]
    .map(([date, ml]) => ({ date, ml }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Серия дней достижения цели воды `{ current, best }`.
 *
 *  • `days` — `{ date: 'YYYY-MM-DD', ml }` (или строки лога `{ date, amountMl }`);
 *  • день засчитан, если выпито `ml >= targetMl` (дубли даты — максимум);
 *  • сегодняшний день не рвёт серию: если цель сегодня ещё не достигнута,
 *    `current` считается до вчера; достигнута — включается в серию;
 *  • будущие даты и битые записи игнорируются; пустые данные → `{ 0, 0 }`;
 *  • `best` — самая длинная последовательность подряд идущих засчитанных дней.
 */
export function computeWaterStreak(
  days: readonly (WaterIntakeDay | WaterLogEntry)[] | null | undefined,
  targetMl: number,
  opts: WaterStreakOptions = {},
): WaterStreak {
  const empty: WaterStreak = { current: 0, best: 0 };
  const target = Number(targetMl);
  if (!Number.isFinite(target) || target <= 0) return empty;
  if (!Array.isArray(days) || days.length === 0) return empty;
  const todayRaw = opts?.today;
  const today = typeof todayRaw === 'string' && isIsoDate(todayRaw) ? todayRaw : localIsoDate();

  const byDate = new Map<string, number>();
  for (const row of days) {
    if (!row || typeof row !== 'object') continue;
    const r = row as { date?: unknown; ml?: unknown; amountMl?: unknown };
    if (typeof r.date !== 'string' || !isIsoDate(r.date)) continue;
    if (r.date > today) continue; // будущее не влияет на серию
    const mlRaw = r.ml !== undefined ? r.ml : r.amountMl;
    const ml = Math.round(Number(mlRaw));
    if (!Number.isFinite(ml) || ml <= 0) continue;
    byDate.set(r.date, Math.max(byDate.get(r.date) ?? 0, ml));
  }
  const hitDates = [...byDate.entries()]
    .filter(([, ml]) => ml >= target)
    .map(([date]) => date)
    .sort();
  if (hitDates.length === 0) return empty;
  const hits = new Set(hitDates);

  let current = 0;
  let cursor = hits.has(today) ? today : shiftIsoDate(today, -1);
  while (hits.has(cursor)) {
    current += 1;
    cursor = shiftIsoDate(cursor, -1);
  }

  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const date of hitDates) {
    run = prev !== null && shiftIsoDate(prev, 1) === date ? run + 1 : 1;
    if (run > best) best = run;
    prev = date;
  }
  return { current, best: Math.max(best, current) };
}

function referenceDate(date: Date | string | undefined): Date | null {
  if (date === undefined) return new Date();
  if (date instanceof Date) return Number.isFinite(date.getTime()) ? date : null;
  if (typeof date === 'string') {
    if (isIsoDate(date)) return parseLocalIsoDate(date);
    const parsed = new Date(date);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
}

function clockMinutes(time: string): number | null {
  const m = CLOCK_RE.exec(time);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/**
 * Времена слотов напоминания на дату: от `windowStart` с шагом `everyHours`
 * до `windowEnd` (включительно, если конец попадает на шаг). Окно может
 * пересекать полночь (`start > end`): слоты после полуночи получают +1 день
 * в поле `date`. Шаг клэмпится 1..6 ч, не более 24 слотов. Выкл/битое окно → [].
 */
export function waterReminderSlots(
  settings: WaterReminderSettings | null | undefined,
  date: Date | string = new Date(),
): WaterReminderSlot[] {
  const normalized = normalizeWaterReminderSettings(settings);
  if (!normalized.enabled) return [];
  const ref = referenceDate(date);
  if (!ref) return [];
  const startMin = clockMinutes(normalized.windowStart);
  const endMin = clockMinutes(normalized.windowEnd);
  if (startMin === null || endMin === null || startMin === endMin) return [];
  const spanMin = endMin > startMin ? endMin - startMin : 24 * 60 - startMin + endMin;
  const stepMin = normalized.everyHours * 60;
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const d = ref.getDate();
  const out: WaterReminderSlot[] = [];
  for (let offset = 0; offset <= spanMin && out.length < WATER_REMINDER_MAX_SLOTS; offset += stepMin) {
    const total = startMin + offset;
    const dayOffset = Math.floor(total / 1440);
    const minuteOfDay = total % 1440;
    const hour = Math.floor(minuteOfDay / 60);
    const minute = minuteOfDay % 60;
    const at = new Date(y, m, d + dayOffset, hour, minute, 0, 0);
    if (!Number.isFinite(at.getTime())) continue;
    out.push({ date: localIsoDate(at), time: formatClock(hour, minute), hour, minute, at });
  }
  return out;
}

/**
 * Ближайшее будущее срабатывание водяного напоминания после `now` (строго
 * позже). Учитывает слоты вчерашнего окна, перешедшие через полночь, и
 * завтрашнее окно, если сегодня слотов больше нет. Выкл/нет слотов → null.
 */
export function nextWaterReminder(
  settings: WaterReminderSettings | null | undefined,
  now: Date = new Date(),
): WaterReminderSlot | null {
  const normalized = normalizeWaterReminderSettings(settings);
  if (!normalized.enabled) return null;
  const base = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const nowMs = base.getTime();
  const y = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const candidates: WaterReminderSlot[] = [];
  for (const offset of [-1, 0, 1]) {
    // Полдень как якорь — без сюрпризов перехода на летнее время.
    candidates.push(...waterReminderSlots(normalized, new Date(y, m, d + offset, 12, 0, 0, 0)));
  }
  let best: WaterReminderSlot | null = null;
  for (const slot of candidates) {
    const t = slot.at.getTime();
    if (!Number.isFinite(t) || t <= nowMs) continue;
    if (!best || t < best.at.getTime()) best = slot;
  }
  return best;
}
