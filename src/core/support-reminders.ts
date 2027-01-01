/**
 * support-reminders.ts — напоминания дневника поддержки БАД (F-10/F-17).
 *
 * Чистая логика: слоты напоминаний (два основных времени + пользовательские
 * времена слотов приёма), пропущенные сегодня напоминания (для честного
 * баннера «при следующем открытии»), атомарное сохранение настроек.
 * Планирование:
 *  • APK и Windows desktop — системные ежедневные напоминания через
 *    native-bridge (APK — LocalNotifications, desktop — планировщик main;
 *    свои id 43000..43005, не конфликтуют с 41000/42000);
 *  • web/TG — таймеры в открытом приложении + web push (если включён и
 *    доступен) + баннер о пропущенном напоминании при следующем открытии.
 *
 * Медицинских инструкций/интервалов здесь нет: времена задаёт пользователь.
 * F-17: времена слотов (утро/день/вечер/ночь) — только явно заданные
 * пользователем ЧЧ:ММ; пустое поле = слот выключен; никаких «за 30 минут до еды»
 * из каталожного текста не выводим.
 *
 * medTimer-расширение (волна 28, D-01): опциональные поля настроек —
 * остаток/порог «заканчивается» (`refill`), срок годности (`expiresAt`),
 * выходной режим (`weekendDays` + окно `[weekendStart, weekendEnd)` → перенос
 * на конец окна), окно-интервал (`windowStart/windowEnd` + шаг в часах) и
 * snooze (`snoozeMinutes`). Без этих полей планирование работает ровно как
 * раньше; ключи localStorage (`he_sup_reminder_v1`/`he_sup_reminder_state_v1`)
 * и `rescheduleStoredReminderAlarms` не меняются.
 */
import { isDesktopApp, isNativeApp } from './app-platform';
import { cancelScheduledReminders, scheduleDailyReminders, type DailyReminder } from './native-bridge';
import type { WebPushJob } from './web-push';
import { SUPPORT_DOSE_SLOT_IDS, type SupportDoseSlotId } from './support-diary-units';
import { formatHm, isQuietActive, quietShiftNoResurrect, shiftDailyTime, type QuietHoursPrefs } from './quiet-hours';

export const SUP_REMINDER_KEY = 'he_sup_reminder_v1';
export const SUP_REMINDER_STATE_KEY = 'he_sup_reminder_state_v1';
/** База id системных уведомлений поддержки (не пересекается с 41000/42000). */
export const SUPPORT_REMINDER_ID_BASE = 43000;
/** id слотов приёма: 43002 утро, 43003 день, 43004 вечер, 43005 ночь. */
export const SUPPORT_SLOT_REMINDER_IDS: Record<SupportDoseSlotId, number> = {
  morning: 43002,
  afternoon: 43003,
  evening: 43004,
  night: 43005,
};
export const SUPPORT_REMINDER_IDS: readonly number[] = [43000, 43001, 43002, 43003, 43004, 43005];
/** id оконных слотов (окно-интервал): 43010..43057, не пересекаются с 43000..43005. */
export const SUPPORT_WINDOW_REMINDER_ID_BASE = 43010;
/** Границы параметров medTimer-расширения (продуктовые клэмпы, не медицина). */
export const SUP_WINDOW_MIN_HOURS = 1;
export const SUP_WINDOW_MAX_HOURS = 24;
export const SUP_WINDOW_MAX_SLOTS = 48;
export const SUP_SNOOZE_MIN_MINUTES = 1;
export const SUP_SNOOZE_MAX_MINUTES = 240;
/** За сколько календарных дней до `expiresAt` включается предупреждение «истекает». */
export const SUP_EXPIRY_WARN_DAYS = 7;
/** Дни недели выходного режима по умолчанию (0 = воскресенье, 6 = суббота). */
export const SUP_WEEKEND_DEFAULT_DAYS: readonly number[] = [0, 6];

export const SUPPORT_WINDOW_REMINDER_IDS: readonly number[] = Array.from(
  { length: SUP_WINDOW_MAX_SLOTS },
  (_, i) => SUPPORT_WINDOW_REMINDER_ID_BASE + i,
);

export type SupportReminderChannel = 'primary' | 'smart' | SupportDoseSlotId;

export type SupportSlotReminderTimes = Partial<Record<SupportDoseSlotId, string>>;

/** Остаток/порог «заканчивается» (medTimer-стиль). */
export interface SupReminderRefill {
  /** Сколько осталось (в unit); отрицательное клэмпится к 0. */
  amount: number;
  /** Порог «заканчивается»: amount <= threshold; отрицательное клэмпится к 0. */
  threshold: number;
  /** Подпись единицы (таб., капс., мл …), необязательная. */
  unit?: string;
}

export interface SupReminderSettings {
  enabled: boolean;
  time: string;
  smartEnabled: boolean;
  smartTime: string;
  /** Пользовательские времена слотов приёма (F-17); отсутствие ключа = выкл. */
  slotReminders?: SupportSlotReminderTimes;
  /** Остаток/порог предупреждения «заканчивается». */
  refill?: SupReminderRefill;
  /** Срок годности, локальная дата YYYY-MM-DD. */
  expiresAt?: string;
  /** Дни недели выходного режима (0 = Вс … 6 = Сб, как Date.getDay()). */
  weekendDays?: number[];
  /** Начало окна выходного режима ЧЧ:ММ (включительно). */
  weekendStart?: string;
  /** Конец окна выходного режима ЧЧ:ММ (исключительно): время внутри → на конец окна. */
  weekendEnd?: string;
  /** Начало окна-интервала ЧЧ:ММ (включительно); пусто/битое = окно выкл. */
  windowStart?: string;
  /** Конец окна-интервала ЧЧ:ММ; окно допускает переход через полночь. */
  windowEnd?: string;
  /** Шаг окна-интервала в часах, клэмп 1–24. */
  windowEveryHours?: number;
  /** Snooze: на сколько минут отложить, клэмп 1–240. */
  snoozeMinutes?: number;
}

/** Нормализованная конфигурация выходного режима. */
export interface SupWeekendConfig {
  days: number[];
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
}

/** Нормализованная конфигурация окна-интервала. */
export interface SupWindowConfig {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  everyHours: number;
}

export type SupExpirationStatus = 'none' | 'ok' | 'expiring' | 'expired';

export interface SupExpirationInfo {
  status: SupExpirationStatus;
  expiresAt: string | null;
  /** Календарных дней до истечения (0 = сегодня, <0 = уже истёк). */
  daysLeft: number | null;
  /** Момент, когда пора показать предупреждение (за warnDays до даты). */
  warnAt: Date | null;
  /** Готовое RU-предупреждение или null. */
  message: string | null;
}

export const SUP_REMINDER_DEFAULT: SupReminderSettings = {
  enabled: false,
  time: '08:00',
  smartEnabled: false,
  smartTime: '08:00',
};

export interface SupReminderState {
  lastFiredPrimaryDate?: string;
  lastFiredSmartDate?: string;
  /** Даты последнего срабатывания слотовых напоминаний по слотам. */
  lastFiredSlotDates?: Partial<Record<SupportDoseSlotId, string>>;
  dismissedDate?: string;
}

const HHMM_RE = /^(\d{2}):(\d{2})$/;

const SLOT_LABEL_RU: Record<SupportDoseSlotId, string> = {
  morning: 'утро',
  afternoon: 'день',
  evening: 'вечер',
  night: 'ночь',
};

export function normalizeSupReminderTime(v: unknown, fallback = '08:00'): string {
  if (typeof v !== 'string') return fallback;
  const m = HHMM_RE.exec(v.trim());
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Необязательное время слота: '' = выключено, валидное ЧЧ:ММ — как есть, мусор — ''. */
export function normalizeOptionalSupReminderTime(v: unknown): string {
  if (typeof v !== 'string') return '';
  const m = HHMM_RE.exec(v.trim());
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeSlotReminders(raw: unknown): SupportSlotReminderTimes | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: SupportSlotReminderTimes = {};
  for (const slot of SUPPORT_DOSE_SLOT_IDS) {
    const time = normalizeOptionalSupReminderTime((raw as Record<string, unknown>)[slot]);
    if (time) out[slot] = time;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function toFiniteNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function parseHmParts(time: string): { hour: number; minute: number } | null {
  const m = HHMM_RE.exec(time);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** Нормализация остатка/порога: amount обязателен и >= 0, threshold >= 0 (по умолчанию 0). */
export function normalizeSupRefill(raw: unknown): SupReminderRefill | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const amount = toFiniteNumber(r.amount);
  if (amount === undefined) return undefined;
  const thresholdRaw = toFiniteNumber(r.threshold);
  const out: SupReminderRefill = {
    amount: Math.max(0, amount),
    threshold: Math.max(0, thresholdRaw ?? 0),
  };
  if (typeof r.unit === 'string') {
    const unit = r.unit.trim().slice(0, 16);
    if (unit) out.unit = unit;
  }
  return out;
}

/** Строгий разбор локальной даты срока годности YYYY-MM-DD (реальный календарный день). */
export function normalizeSupExpiryDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(raw.trim());
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return undefined;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Дни недели выходного режима: целые 0..6, без дублей, по возрастанию. */
export function normalizeWeekendDays(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const set = new Set<number>();
  for (const v of raw) {
    const n = toFiniteNumber(v);
    if (n === undefined) continue;
    const day = Math.trunc(n);
    if (day !== n || day < 0 || day > 6) continue;
    set.add(day);
  }
  if (set.size === 0) return undefined;
  return Array.from(set).sort((a, b) => a - b);
}

/** Шаг окна-интервала: целые часы 1..24 (клэмп), нечисловое → undefined (окно выкл). */
export function clampWindowHours(raw: unknown): number | undefined {
  const n = toFiniteNumber(raw);
  if (n === undefined) return undefined;
  return Math.min(SUP_WINDOW_MAX_HOURS, Math.max(SUP_WINDOW_MIN_HOURS, Math.trunc(n)));
}

/** Snooze: целые минуты 1..240 (клэмп), нечисловое → undefined (выкл). */
export function clampSnoozeMinutes(raw: unknown): number | undefined {
  const n = toFiniteNumber(raw);
  if (n === undefined) return undefined;
  return Math.min(SUP_SNOOZE_MAX_MINUTES, Math.max(SUP_SNOOZE_MIN_MINUTES, Math.trunc(n)));
}

function normalizeReminderSettings(raw: unknown): SupReminderSettings {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: SupReminderSettings = {
    enabled: s.enabled === true,
    time: normalizeSupReminderTime(s.time, '08:00'),
    smartEnabled: s.smartEnabled === true,
    smartTime: normalizeSupReminderTime(s.smartTime, '08:00'),
  };
  const slots = normalizeSlotReminders(s.slotReminders);
  if (slots) out.slotReminders = slots;
  const refill = normalizeSupRefill(s.refill);
  if (refill) out.refill = refill;
  const expiresAt = normalizeSupExpiryDate(s.expiresAt);
  if (expiresAt) out.expiresAt = expiresAt;
  const weekendDays = normalizeWeekendDays(s.weekendDays);
  const weekendStart = normalizeOptionalSupReminderTime(s.weekendStart);
  const weekendEnd = normalizeOptionalSupReminderTime(s.weekendEnd);
  if (weekendDays && weekendStart && weekendEnd && weekendStart !== weekendEnd) {
    out.weekendDays = weekendDays;
    out.weekendStart = weekendStart;
    out.weekendEnd = weekendEnd;
  }
  const windowStart = normalizeOptionalSupReminderTime(s.windowStart);
  const windowEnd = normalizeOptionalSupReminderTime(s.windowEnd);
  const windowEveryHours = clampWindowHours(s.windowEveryHours);
  if (windowStart && windowEnd && windowStart !== windowEnd && windowEveryHours !== undefined) {
    out.windowStart = windowStart;
    out.windowEnd = windowEnd;
    out.windowEveryHours = windowEveryHours;
  }
  const snoozeMinutes = clampSnoozeMinutes(s.snoozeMinutes);
  if (snoozeMinutes !== undefined) out.snoozeMinutes = snoozeMinutes;
  return out;
}

export function loadSupReminderSettings(storage?: Storage | null): SupReminderSettings {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    const raw = store?.getItem(SUP_REMINDER_KEY);
    if (!raw) return { ...SUP_REMINDER_DEFAULT };
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    return normalizeReminderSettings(s);
  } catch {
    return { ...SUP_REMINDER_DEFAULT };
  }
}

/** Честная запись настроек: true только если хранилище приняло ровно записанное. */
export function saveSupReminderSettingsChecked(settings: SupReminderSettings, storage?: Storage | null): boolean {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    if (!store || typeof store.setItem !== 'function') return false;
    const payload = normalizeReminderSettings(settings);
    const raw = JSON.stringify(payload);
    store.setItem(SUP_REMINDER_KEY, raw);
    if (typeof store.getItem === 'function') {
      const back = store.getItem(SUP_REMINDER_KEY);
      if (back !== null && back !== raw) return false;
    }
    return true;
  } catch {
    return false;
  }
}

// ── medTimer-декораторы: выходной режим, окно-интервал, остаток, срок, snooze ──

/** Валидная конфигурация выходного режима или null (выкл/битые значения). */
export function resolveWeekendConfig(settings: SupReminderSettings | null | undefined): SupWeekendConfig | null {
  if (!settings) return null;
  const days = normalizeWeekendDays(settings.weekendDays);
  if (!days) return null;
  const start = parseHmParts(normalizeOptionalSupReminderTime(settings.weekendStart));
  const end = parseHmParts(normalizeOptionalSupReminderTime(settings.weekendEnd));
  if (!start || !end) return null;
  if (start.hour * 60 + start.minute === end.hour * 60 + end.minute) return null;
  return {
    days,
    startHour: start.hour,
    startMinute: start.minute,
    endHour: end.hour,
    endMinute: end.minute,
  };
}

/** Валидная конфигурация окна-интервала или null (выкл/битые значения). */
export function resolveWindowConfig(settings: SupReminderSettings | null | undefined): SupWindowConfig | null {
  if (!settings) return null;
  const everyHours = clampWindowHours(settings.windowEveryHours);
  if (everyHours === undefined) return null;
  const start = parseHmParts(normalizeOptionalSupReminderTime(settings.windowStart));
  const end = parseHmParts(normalizeOptionalSupReminderTime(settings.windowEnd));
  if (!start || !end) return null;
  if (start.hour * 60 + start.minute === end.hour * 60 + end.minute) return null;
  return {
    startHour: start.hour,
    startMinute: start.minute,
    endHour: end.hour,
    endMinute: end.minute,
    everyHours,
  };
}

/**
 * Выходной режим: если день недели входит в `weekendDays`, а время лежит в окне
 * `[weekendStart, weekendEnd)` — перенести на конец окна. Окно может пересекать
 * полночь (`start > end`): вечерняя часть → конец на следующий день, утренняя →
 * в этот же день. Ровно `weekendEnd` уже не в окне; `start === end` — выкл.
 * Входная дата не мутируется; при выключенном/битом режиме возвращается копия.
 */
export function applyWeekendShift(date: Date, settings: SupReminderSettings | null | undefined): Date {
  const base = new Date(date.getTime());
  if (!Number.isFinite(base.getTime())) return base;
  const cfg = resolveWeekendConfig(settings);
  if (!cfg) return base;
  if (!cfg.days.includes(base.getDay())) return base;
  const curMs = (base.getHours() * 60 + base.getMinutes()) * 60_000 + base.getSeconds() * 1000 + base.getMilliseconds();
  const startMs = (cfg.startHour * 60 + cfg.startMinute) * 60_000;
  const endMs = (cfg.endHour * 60 + cfg.endMinute) * 60_000;
  const overnight = startMs > endMs;
  const inWindow = overnight ? curMs >= startMs || curMs < endMs : curMs >= startMs && curMs < endMs;
  if (!inWindow) return base;
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), cfg.endHour, cfg.endMinute, 0, 0);
  if (overnight && curMs >= startMs) end.setDate(end.getDate() + 1);
  return end;
}

/**
 * Пора докупать: остаток <= порога.
 *  • объект остатка `{ amount, threshold }` (порог < 0 клэмпится к 0, порог по умолчанию 0);
 *  • число — трактуется как остаток без порога (<= 0).
 * Битые/отсутствующие значения — false.
 */
export function needsRefill(remaining: number | { amount?: unknown; threshold?: unknown } | null | undefined): boolean {
  if (typeof remaining === 'number') return Number.isFinite(remaining) && remaining <= 0;
  if (!remaining || typeof remaining !== 'object' || Array.isArray(remaining)) return false;
  const amount = toFiniteNumber(remaining.amount);
  if (amount === undefined) return false;
  const thresholdRaw = toFiniteNumber(remaining.threshold);
  const threshold = thresholdRaw !== undefined && thresholdRaw > 0 ? thresholdRaw : 0;
  return amount <= threshold;
}

interface WindowSlotSpec {
  hour: number;
  minute: number;
  time: string;
  dayOffset: number;
}

function windowSlotSpecs(settings: SupReminderSettings | null | undefined): WindowSlotSpec[] {
  const cfg = resolveWindowConfig(settings);
  if (!cfg) return [];
  const startMin = cfg.startHour * 60 + cfg.startMinute;
  const endMin = cfg.endHour * 60 + cfg.endMinute;
  const spanMin = endMin > startMin ? endMin - startMin : 24 * 60 - startMin + endMin;
  const stepMin = cfg.everyHours * 60;
  const out: WindowSlotSpec[] = [];
  for (let offset = 0; offset <= spanMin && out.length < SUP_WINDOW_MAX_SLOTS; offset += stepMin) {
    const total = startMin + offset;
    const dayOffset = Math.floor(total / 1440);
    const minuteOfDay = total % 1440;
    const hour = Math.floor(minuteOfDay / 60);
    const minute = minuteOfDay % 60;
    out.push({ hour, minute, time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, dayOffset });
  }
  return out;
}

/**
 * Слоты окна-интервала на дату `date`: от `windowStart` с шагом `windowEveryHours`
 * до `windowEnd` (включительно, если конец попадает на шаг). Окно может
 * пересекать полночь (`start > end`): слоты после полуночи получают +1 день.
 * Шаг клэмпится 1–24 ч; не более `SUP_WINDOW_MAX_SLOTS` слотов. Выкл/битое → [].
 */
export function windowedSlots(settings: SupReminderSettings, date: Date = new Date()): Date[] {
  if (!date || !Number.isFinite(date.getTime())) return [];
  return windowSlotSpecs(settings).map(
    (s) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + s.dayOffset, s.hour, s.minute, 0, 0),
  );
}

/**
 * Предупреждение по сроку годности (`expiresAt`, локальная дата YYYY-MM-DD):
 *  • `expired` — дата уже прошла;
 *  • `expiring` — до даты осталось <= `warnDays` календарных дней (включая сегодня);
 *  • `ok` — до истечения больше `warnDays`;
 *  • `none` — срок не задан/битый.
 * `warnAt` — локальная полночь дня, с которого пора предупреждать.
 */
export function expirationScheduling(
  settings: SupReminderSettings | null | undefined,
  now: Date = new Date(),
  warnDays: number = SUP_EXPIRY_WARN_DAYS,
): SupExpirationInfo {
  const expiresAt = settings ? normalizeSupExpiryDate(settings.expiresAt) : undefined;
  const empty: SupExpirationInfo = {
    status: 'none',
    expiresAt: null,
    daysLeft: null,
    warnAt: null,
    message: null,
  };
  if (!expiresAt || !now || !Number.isFinite(now.getTime())) return empty;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiresAt);
  if (!m) return empty;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const wdRaw = toFiniteNumber(warnDays);
  const wd = wdRaw === undefined ? SUP_EXPIRY_WARN_DAYS : Math.min(365, Math.max(0, Math.trunc(wdRaw)));
  const daysLeft = Math.round(
    (Date.UTC(y, mo - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000,
  );
  const warnAt = new Date(y, mo - 1, d - wd, 0, 0, 0, 0);
  if (daysLeft < 0) {
    return {
      status: 'expired',
      expiresAt,
      daysLeft,
      warnAt,
      message: `Срок годности истёк: ${expiresAt}`,
    };
  }
  if (daysLeft <= wd) {
    return {
      status: 'expiring',
      expiresAt,
      daysLeft,
      warnAt,
      message:
        daysLeft === 0
          ? `Срок годности истекает сегодня: ${expiresAt}`
          : `Срок годности истекает через ${daysLeft} дн.: ${expiresAt}`,
    };
  }
  return { status: 'ok', expiresAt, daysLeft, warnAt, message: null };
}

/**
 * Отложить напоминание на `minutes` минут (клэмп 1–240; нечисловое → 1).
 * Входная дата не мутируется; битая дата → битая копия.
 */
export function snoozeUntil(now: Date, minutes: number): Date {
  const base = new Date(now.getTime());
  if (!Number.isFinite(base.getTime())) return base;
  const mins = clampSnoozeMinutes(minutes) ?? SUP_SNOOZE_MIN_MINUTES;
  return new Date(base.getTime() + mins * 60_000);
}

/**
 * Ближайшее срабатывание для времени ЧЧ:ММ от момента `from` с учётом
 * выходного сдвига (перенос из выходного окна на его конец). Ищет до 8 дней
 * вперёд (окно выходного режима может переносить через полночь на +1 день).
 * Ровно `from` считается прошедшим (как nextSupReminderDate).
 */
export function nextSupportReminderFire(
  settings: SupReminderSettings | null | undefined,
  time: string,
  from: Date = new Date(),
): Date | null {
  const norm = normalizeSupReminderTime(time, '');
  if (!norm) return null;
  const fromMs = from.getTime();
  if (!Number.isFinite(fromMs)) return null;
  const [hour, minute] = norm.split(':').map(Number);
  for (let offset = 0; offset <= 8; offset++) {
    const raw = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset, hour, minute, 0, 0);
    const eff = applyWeekendShift(raw, settings);
    if (eff.getTime() > fromMs) return eff;
  }
  return null;
}

export function loadSupReminderState(storage?: Storage | null): SupReminderState {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    const raw = store?.getItem(SUP_REMINDER_STATE_KEY);
    if (!raw) return {};
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') return {};
    const out: SupReminderState = {};
    if (typeof s.lastFiredPrimaryDate === 'string') out.lastFiredPrimaryDate = s.lastFiredPrimaryDate;
    if (typeof s.lastFiredSmartDate === 'string') out.lastFiredSmartDate = s.lastFiredSmartDate;
    if (typeof s.dismissedDate === 'string') out.dismissedDate = s.dismissedDate;
    if (s.lastFiredSlotDates && typeof s.lastFiredSlotDates === 'object' && !Array.isArray(s.lastFiredSlotDates)) {
      const fired: Partial<Record<SupportDoseSlotId, string>> = {};
      for (const slot of SUPPORT_DOSE_SLOT_IDS) {
        const v = (s.lastFiredSlotDates as Record<string, unknown>)[slot];
        if (typeof v === 'string' && v) fired[slot] = v;
      }
      if (Object.keys(fired).length > 0) out.lastFiredSlotDates = fired;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSupReminderState(state: SupReminderState, storage?: Storage | null): void {
  try {
    const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
    store?.setItem(SUP_REMINDER_STATE_KEY, JSON.stringify(state));
  } catch {
    /* quota/private — состояние пропущенных напоминаний просто не запомнится */
  }
}

export interface SupportReminderSlot {
  id: number;
  channel: SupportReminderChannel;
  time: string;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/**
 * Активные ежедневные слоты: primary=43000, smart=43001, слоты=43002..43005.
 * Если задано валидное окно-интервал (`windowStart/windowEnd/windowEveryHours`),
 * основное напоминание (канал primary, включённое `enabled`) раскладывается на
 * слоты окна с id 43010..43057; без окна — ровно как раньше (43000).
 * `quiet` — тихие часы: время слота в окне переносится на его окончание
 * (например, 23:30 → 08:00); id/канал сохраняются. Без quiet/выключено — как есть.
 * Выходной сдвиг здесь не применяется: он зависит от даты (см. buildSupportWebPushJobs,
 * missedSupportReminders и SchedulingSimulator).
 */
export function supportReminderSlotItems(
  settings: SupReminderSettings,
  quiet?: QuietHoursPrefs | null,
): SupportReminderSlot[] {
  const out: SupportReminderSlot[] = [];
  const quietActive = isQuietActive(quiet);
  const push = (id: number, channel: SupportReminderChannel, rawTime: string, body: string) => {
    const time = normalizeSupReminderTime(rawTime, '');
    if (!time) return;
    const [h, m] = time.split(':').map(Number);
    if (quietActive) {
      const t = shiftDailyTime(h, m, quiet);
      const effective = formatHm({ hour: t.hour, minute: t.minute });
      out.push({ id, channel, time: effective, hour: t.hour, minute: t.minute, title: 'BodyBuildHealth', body });
      return;
    }
    out.push({ id, channel, time, hour: h, minute: m, title: 'BodyBuildHealth', body });
  };
  if (settings.enabled) {
    const windowSpecs = windowSlotSpecs(settings);
    if (windowSpecs.length > 0) {
      windowSpecs.forEach((spec, idx) => {
        push(SUPPORT_WINDOW_REMINDER_ID_BASE + idx, 'primary', spec.time, 'Пора принять БАДы!');
      });
    } else {
      push(SUPPORT_REMINDER_ID_BASE, 'primary', settings.time, 'Пора принять БАДы!');
    }
  }
  if (settings.smartEnabled) {
    push(SUPPORT_REMINDER_ID_BASE + 1, 'smart', settings.smartTime, 'Напоминание: пора принять БАДы!');
  }
  const slotTimes = normalizeSlotReminders(settings.slotReminders);
  if (slotTimes) {
    for (const slot of SUPPORT_DOSE_SLOT_IDS) {
      const time = slotTimes[slot];
      if (!time) continue;
      push(SUPPORT_SLOT_REMINDER_IDS[slot], slot, time, `Пора принять БАДы: ${SLOT_LABEL_RU[slot]}`);
    }
  }
  return out;
}

export interface NativeSupportScheduleResult {
  native: boolean;
  scheduled: number;
  error?: 'permission' | 'failed';
}

/**
 * Синхронизировать системные ежедневные напоминания (id 43000..43005):
 * APK — LocalNotifications, Windows desktop — планировщик main-процесса
 * (обе ветки внутри native-bridge). Вне native/desktop — no-op.
 * Всегда снимает старые id, затем ставит активные слоты.
 */
export async function syncSupportDiaryNativeReminders(
  settings: SupReminderSettings,
  quiet?: QuietHoursPrefs | null,
): Promise<NativeSupportScheduleResult> {
  const native = isNativeApp() || isDesktopApp();
  if (!native) return { native: false, scheduled: 0 };
  try {
    await cancelScheduledReminders([...SUPPORT_REMINDER_IDS]);
    // Оконные слоты (если когда-либо ставились) — отдельный диапазон id 43010..43057.
    await cancelScheduledReminders([...SUPPORT_WINDOW_REMINDER_IDS]);
  } catch {
    /* отмена старого не должна блокировать постановку нового */
  }
  const slots = supportReminderSlotItems(settings, quiet);
  if (slots.length === 0) return { native: true, scheduled: 0 };
  try {
    const items: DailyReminder[] = slots.map((s) => ({
      id: s.id,
      hour: s.hour,
      minute: s.minute,
      title: s.title,
      body: s.body,
    }));
    const scheduled = await scheduleDailyReminders(items);
    if (scheduled < slots.length) {
      return { native: true, scheduled, error: scheduled === 0 ? 'permission' : 'failed' };
    }
    return { native: true, scheduled };
  } catch {
    return { native: true, scheduled: 0, error: 'failed' };
  }
}

export interface MissedSupportReminder {
  channel: SupportReminderChannel;
  time: string;
}

/**
 * Будущие web-push задачи дневника поддержки (F-10): ближайшие `horizonDays`
 * ежедневных срабатываний для активных слотов. Ключи стабильны по дате/времени,
 * поэтому повторная синхронизация идемпотентна на сервере.
 * Порядок сдвигов на каждый день: тихие часы → выходное окно (applyWeekendShift).
 * При выходном переносе возможны совпадения фактических моментов — ключи
 * дедуплицируются (первое срабатывание выигрывает).
 */
export function buildSupportWebPushJobs(
  settings: SupReminderSettings,
  nowMs: number = Date.now(),
  horizonDays = 7,
  quiet?: QuietHoursPrefs | null,
): WebPushJob[] {
  const slots = supportReminderSlotItems(settings);
  if (slots.length === 0) return [];
  const days = Math.max(1, Math.min(14, Math.trunc(horizonDays) || 7));
  const base = new Date(nowMs);
  const jobs: WebPushJob[] = [];
  const seenKeys = new Set<string>();
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    for (const slot of slots) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute, 0, 0);
      let atMs = at.getTime();
      // Тихие часы: срабатывание в окне переносится на его конец (без воскрешения
      // уже прошедших слотов); ключ задачи строится по фактическому моменту.
      atMs = quietShiftNoResurrect(atMs, quiet, nowMs);
      // Выходной режим: время внутри окна выходного дня переносится на конец окна.
      atMs = applyWeekendShift(new Date(atMs), settings).getTime();
      if (!Number.isFinite(atMs) || atMs <= nowMs) continue;
      const eff = new Date(atMs);
      const dateKey = `${eff.getFullYear()}-${String(eff.getMonth() + 1).padStart(2, '0')}-${String(eff.getDate()).padStart(2, '0')}`;
      const hm = formatHm({ hour: eff.getHours(), minute: eff.getMinutes() });
      const key = `support:${slot.channel}:${dateKey}:${hm}`.slice(0, 120);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      jobs.push({
        key,
        title: slot.title,
        body: slot.body,
        atMs,
      });
    }
  }
  return jobs;
}

function dateKeyOf(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function firedDateForChannel(state: SupReminderState, channel: SupportReminderChannel): string | undefined {
  if (channel === 'primary') return state.lastFiredPrimaryDate;
  if (channel === 'smart') return state.lastFiredSmartDate;
  return state.lastFiredSlotDates?.[channel];
}

/**
 * Какие напоминания уже прошли сегодня, но не были отработаны/закрыты
 * (приложение было закрыто). Нужны для баннера при следующем открытии.
 * Учитывает выходной перенос: время внутри выходного окна наступает в конец
 * окна (в т.ч. ночное окно, перенесённое со вчера на сегодня). Состояние
 * «отработало» по-прежнему дневное (дата на канал), порядок — как в слотах.
 */
export function missedSupportReminders(
  settings: SupReminderSettings,
  state: SupReminderState,
  now: Date = new Date(),
  quiet?: QuietHoursPrefs | null,
): MissedSupportReminder[] {
  const today = dateKeyOf(now);
  if (state.dismissedDate === today) return [];
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return [];
  const missed: MissedSupportReminder[] = [];
  const seen = new Set<string>();
  const pushMissed = (channel: SupportReminderChannel, time: string) => {
    const key = `${channel}|${time}`;
    if (seen.has(key)) return;
    seen.add(key);
    missed.push({ channel, time });
  };
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  for (const slot of supportReminderSlotItems(settings, quiet)) {
    if (firedDateForChannel(state, slot.channel) === today) continue; // уже отработало
    // Вчерашнее срабатывание могло перенестись на сегодня (ночное выходное окно).
    const prev = applyWeekendShift(new Date(y, m, d - 1, slot.hour, slot.minute, 0, 0), settings);
    if (dateKeyOf(prev) === today && prev.getTime() <= nowMs) {
      pushMissed(slot.channel, formatHm({ hour: prev.getHours(), minute: prev.getMinutes() }));
    }
    const eff = applyWeekendShift(new Date(y, m, d, slot.hour, slot.minute, 0, 0), settings);
    if (dateKeyOf(eff) === today && eff.getTime() <= nowMs) {
      pushMissed(slot.channel, formatHm({ hour: eff.getHours(), minute: eff.getMinutes() }));
    }
  }
  return missed;
}

export function markSupReminderFired(
  state: SupReminderState,
  channel: SupportReminderChannel,
  now: Date = new Date(),
): SupReminderState {
  const today = dateKeyOf(now);
  if (channel === 'primary') return { ...state, lastFiredPrimaryDate: today };
  if (channel === 'smart') return { ...state, lastFiredSmartDate: today };
  return {
    ...state,
    lastFiredSlotDates: { ...(state.lastFiredSlotDates || {}), [channel]: today },
  };
}

export function dismissSupportRemindersToday(state: SupReminderState, now: Date = new Date()): SupReminderState {
  return { ...state, dismissedDate: dateKeyOf(now) };
}
