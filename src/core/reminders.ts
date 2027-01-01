/**
 * reminders.ts — ежедневные напоминания АПК: взвешивание, приёмы пищи, тренировка, вода.
 *
 * Чистая логика: префы, id, слоты расписания — покрыто тестами.
 * Шедулинг — `native-bridge` (LocalNotifications), сам экран — `RemindersCard`.
 *
 * Почему отдельно от `pharma-reminders`: там недельные дни инъекций со своей
 * базой id (41000). Здесь ежедневные слоты и своя база (42000), чтобы отмена
 * одного типа не снимала другой.
 */
import { isDesktopApp, isNativeApp } from './app-platform';
import {
  cancelScheduledReminders,
  jsDayToCapacitorWeekday,
  scheduleDailyReminders,
  type DailyReminder,
} from './native-bridge';
import { labOrderState, readCoachLabOrders } from '../engines/coach/coach-lab-order.engine';
import {
  getDueToday,
  getInjectionSchedule,
  getMissedInjections,
  localDateKey,
} from '../engines/injection-schedule.engine';
import { getInjectionDiary } from '../engines/injection-diary.engine';
import {
  WATER_LOG_STORAGE_KEY,
  WATER_REMINDER_DEFAULT,
  WATER_REMINDER_MAX_HOURS,
  WATER_REMINDER_MAX_SLOTS,
  WATER_REMINDER_MIN_HOURS,
  computeWaterStreak,
  nextWaterReminder,
  normalizeWaterReminderSettings,
  readWaterLogDays,
  waterReminderSlots,
  type WaterIntakeDay,
  type WaterLogEntry,
  type WaterReminderSettings,
  type WaterReminderSlot,
  type WaterStreak,
  type WaterStreakOptions,
} from '../engines/water-intake.engine';
import {
  dedupeWeeklySlots,
  formatHm,
  isQuietActive,
  loadQuietHoursPrefs,
  parseHm,
  shiftDailyTime,
  shiftWeeklySlot,
  type QuietHoursPrefs,
} from './quiet-hours';

export const REMINDERS_KEY = 'he_reminders_v1';
/** База id: 0 — вес, 1..3 — приёмы пищи, 4..10 — дни тренировки, 11..34 — вода. */
export const REMINDERS_ID_BASE = 42000;

// Реэкспорт чистой логики воды для потребителей core/reminders (и тестов).
export {
  WATER_LOG_STORAGE_KEY,
  WATER_REMINDER_DEFAULT,
  WATER_REMINDER_MAX_HOURS,
  WATER_REMINDER_MAX_SLOTS,
  WATER_REMINDER_MIN_HOURS,
  computeWaterStreak,
  nextWaterReminder,
  normalizeWaterReminderSettings,
  readWaterLogDays,
  waterReminderSlots,
};
export type { WaterIntakeDay, WaterLogEntry, WaterReminderSlot, WaterStreak, WaterStreakOptions };

export interface WeightReminder {
  enabled: boolean;
  /** 'HH:MM'. */
  time: string;
}

export interface MealsReminder {
  enabled: boolean;
  /** Три времени: завтрак, обед, ужин. */
  times: string[];
}

export interface WorkoutReminder {
  enabled: boolean;
  time: string;
  /** Дни Пн=0…Вс=6. */
  days: number[];
}

/** Водяное напоминание: окно дня + шаг в часах (1..6). */
export type WaterReminder = WaterReminderSettings;

export interface ReminderPrefs {
  weigh: WeightReminder;
  meals: MealsReminder;
  workout: WorkoutReminder;
  water: WaterReminder;
}

export const REMINDER_DAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const TIME_RE = /^(\d{1,2}):(\d{2})$/;

export function defaultReminderPrefs(): ReminderPrefs {
  return {
    weigh: { enabled: false, time: '08:00' },
    meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
    workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
    water: { ...WATER_REMINDER_DEFAULT },
  };
}

export function parseReminderTime(time: string, fallbackHour = 9): { hour: number; minute: number } {
  const m = TIME_RE.exec((time || '').trim());
  if (!m) return { hour: fallbackHour, minute: 0 };
  return {
    hour: Math.max(0, Math.min(23, parseInt(m[1], 10))),
    minute: Math.max(0, Math.min(59, parseInt(m[2], 10))),
  };
}

function normalizeTime(time: unknown, fallback: string): string {
  return typeof time === 'string' && TIME_RE.test(time.trim()) ? time.trim() : fallback;
}

/** Терпит битый/частичный storage: недостающее берём из дефолтов. */
export function loadReminderPrefs(): ReminderPrefs {
  const d = defaultReminderPrefs();
  try {
    const raw = localStorage.getItem(REMINDERS_KEY);
    if (!raw) return d;
    const p = JSON.parse(raw) as Partial<ReminderPrefs> | null;
    if (!p || typeof p !== 'object') return d;
    const times = Array.isArray(p.meals?.times)
      ? p.meals!.times.map((t, i) => normalizeTime(t, d.meals.times[i] ?? '12:00')).slice(0, 3)
      : d.meals.times;
    while (times.length < 3) times.push(d.meals.times[times.length]);
    return {
      weigh: { enabled: p.weigh?.enabled === true, time: normalizeTime(p.weigh?.time, d.weigh.time) },
      meals: { enabled: p.meals?.enabled === true, times },
      workout: {
        enabled: p.workout?.enabled === true,
        time: normalizeTime(p.workout?.time, d.workout.time),
        days: Array.isArray(p.workout?.days)
          ? [...new Set(p.workout!.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort((a, b) => a - b)
          : d.workout.days,
      },
      water: normalizeWaterReminderSettings(p.water),
    };
  } catch {
    return d;
  }
}

/**
 * Честная запись префов: true — только если хранилище реально приняло ровно
 * записанное (setItem не бросил, а при доступном getItem чтение совпало).
 * false — квота/приватный режим/нет storage/значение не сохранилось; прежняя
 * запись при этом не перетирается.
 */
export function saveReminderPrefsChecked(p: ReminderPrefs): boolean {
  try {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!storage || typeof storage.setItem !== 'function') return false;
    const raw = JSON.stringify(p);
    storage.setItem(REMINDERS_KEY, raw);
    if (typeof storage.getItem === 'function') {
      const stored = storage.getItem(REMINDERS_KEY);
      if (stored !== raw) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Совместимая обёртка: ничего не возвращает и не сообщает об ошибке записи. */
export function saveReminderPrefs(p: ReminderPrefs): void {
  saveReminderPrefsChecked(p);
}

export function weighId(): number {
  return REMINDERS_ID_BASE;
}

export function mealId(index: number): number {
  return REMINDERS_ID_BASE + 1 + index;
}

export function workoutId(dayIdx: number): number {
  return REMINDERS_ID_BASE + 4 + dayIdx;
}

/** База id водяных слотов: 42011..42034 (до 24 слотов). */
export const WATER_REMINDER_ID_BASE = REMINDERS_ID_BASE + 11;

export function waterReminderId(slotIndex: number): number {
  const i = Number.isFinite(slotIndex) ? Math.trunc(slotIndex) : 0;
  const clamped = Math.max(0, Math.min(WATER_REMINDER_MAX_SLOTS - 1, i));
  return WATER_REMINDER_ID_BASE + clamped;
}

export function allWaterReminderIds(): number[] {
  return Array.from({ length: WATER_REMINDER_MAX_SLOTS }, (_, i) => WATER_REMINDER_ID_BASE + i);
}

/** Все id этого блока — чтобы снять старые перед постановкой новых. */
export function allReminderIds(): number[] {
  return [
    weighId(),
    mealId(0),
    mealId(1),
    mealId(2),
    ...([0, 1, 2, 3, 4, 5, 6] as const).map(workoutId),
    ...allWaterReminderIds(),
  ];
}

export interface DailySlot {
  id: number;
  kind: 'weigh' | 'meal';
  /** Индекс приёма пищи (0..2); для взвешивания — 0. */
  index: number;
  hour: number;
  minute: number;
}

export interface WeeklySlot {
  id: number;
  weekday: number;
  hour: number;
  minute: number;
}

/** Ежедневные слоты из префов (взвешивание + включённые приёмы пищи). */
export function dailySlots(p: ReminderPrefs): DailySlot[] {
  const out: DailySlot[] = [];
  if (p.weigh.enabled) {
    const t = parseReminderTime(p.weigh.time, 8);
    out.push({ id: weighId(), kind: 'weigh', index: 0, hour: t.hour, minute: t.minute });
  }
  if (p.meals.enabled) {
    p.meals.times.slice(0, 3).forEach((time, i) => {
      const t = parseReminderTime(time, 12);
      out.push({ id: mealId(i), kind: 'meal', index: i, hour: t.hour, minute: t.minute });
    });
  }
  return out;
}

/** Недельные слоты тренировки: один повтор на каждый выбранный день. */
export function weeklySlots(p: ReminderPrefs): WeeklySlot[] {
  if (!p.workout.enabled || p.workout.days.length === 0) return [];
  const t = parseReminderTime(p.workout.time, 18);
  return p.workout.days.map((day) => ({
    id: workoutId(day),
    weekday: jsDayToCapacitorWeekday(day),
    hour: t.hour,
    minute: t.minute,
  }));
}

/**
 * Ежедневные слоты с учётом тихих часов: времена, попавшие в окно, переносятся
 * на его окончание (id/kind/index сохраняются; выключенные тихие часы → как есть).
 */
export function effectiveDailySlots(p: ReminderPrefs, quiet: QuietHoursPrefs | null | undefined): DailySlot[] {
  return dailySlots(p).map((s) => {
    const t = shiftDailyTime(s.hour, s.minute, quiet);
    return { ...s, hour: t.hour, minute: t.minute };
  });
}

/**
 * Недельные слоты тренировки с учётом тихих часов: каждый слот сдвигается
 * (Вс 23:30 → Пн 08:00), слившиеся повторы дедуплицируются (остаётся первый id).
 */
export function effectiveWeeklySlots(p: ReminderPrefs, quiet: QuietHoursPrefs | null | undefined): WeeklySlot[] {
  return dedupeWeeklySlots(
    weeklySlots(p).map((s) => {
      const t = shiftWeeklySlot(s.weekday, s.hour, s.minute, quiet);
      return { ...s, weekday: t.weekday, hour: t.hour, minute: t.minute };
    }),
  );
}

export interface WaterDailySlot {
  id: number;
  /** Индекс слота в окне (0..23). */
  index: number;
  hour: number;
  minute: number;
  /** Время слота HH:MM (после тихих часов — эффективное). */
  time: string;
}

/** Эталонная дата нужна только для времени суток; сам слот — ежедневный повтор. */
const WATER_SLOT_REF_DATE = '2026-01-05';

/**
 * Ежедневные водяные слоты из `water` настроек (в пределах окна, шаг 1..6 ч,
 * не более 24). Выключенное напоминание → [].
 */
export function waterSlots(p: ReminderPrefs): WaterDailySlot[] {
  const settings = normalizeWaterReminderSettings(p?.water);
  if (!settings.enabled) return [];
  return waterReminderSlots(settings, WATER_SLOT_REF_DATE)
    .slice(0, WATER_REMINDER_MAX_SLOTS)
    .map((s, index) => ({
      id: waterReminderId(index),
      index,
      hour: s.hour,
      minute: s.minute,
      time: s.time,
    }));
}

/**
 * Водяные слоты с учётом тихих часов: время внутри окна переносится на его
 * окончание; совпавшие времена схлопываются (остаётся первый id).
 */
export function effectiveWaterSlots(p: ReminderPrefs, quiet: QuietHoursPrefs | null | undefined): WaterDailySlot[] {
  const seen = new Set<string>();
  const out: WaterDailySlot[] = [];
  for (const s of waterSlots(p)) {
    const t = shiftDailyTime(s.hour, s.minute, quiet);
    const key = `${t.hour}|${t.minute}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...s, hour: t.hour, minute: t.minute, time: formatHm({ hour: t.hour, minute: t.minute }) });
  }
  return out;
}

export interface WaterReminderSyncResult {
  /** Платформа умеет системные напоминания (APK/Windows desktop). */
  native: boolean;
  scheduled: number;
  error?: 'permission' | 'failed';
}

/**
 * Синхронизировать системные ежедневные водяные напоминания (id 42011..42034):
 * APK — LocalNotifications, Windows desktop — планировщик main-процесса.
 * Вне native/desktop — no-op. Всегда снимает старые id, затем ставит активные
 * слоты с учётом тихих часов. Интервал реализован конечным набором слотов
 * окна (не более 24), а не бесконечным таймером.
 */
export async function syncWaterReminderAlarms(
  prefs?: ReminderPrefs,
  quiet?: QuietHoursPrefs | null,
): Promise<WaterReminderSyncResult> {
  if (!isNativeApp() && !isDesktopApp()) return { native: false, scheduled: 0 };
  let p: ReminderPrefs;
  try {
    p = prefs ?? loadReminderPrefs();
  } catch {
    p = defaultReminderPrefs();
  }
  const q = quiet === undefined ? loadQuietHoursPrefs() : quiet;
  try {
    await cancelScheduledReminders(allWaterReminderIds());
  } catch {
    /* отмена старого не должна блокировать постановку нового */
  }
  const slots = effectiveWaterSlots(p, q);
  if (slots.length === 0) return { native: true, scheduled: 0 };
  try {
    const items: DailyReminder[] = slots.map((s) => ({
      id: s.id,
      hour: s.hour,
      minute: s.minute,
      title: 'Вода',
      body: 'Пора выпить воды — отметьте в дневнике питания',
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

/* ── Другие каналы напоминаний (честная сводка для центра) ── */

export interface OtherReminderSummary {
  /** Напоминания о днях инъекций курса (`he_pharma_remind_v1`, канал 41000+). */
  pharma: { enabled: boolean; days: number; time: string };
  /** Напоминания о приёме добавок (`he_sup_reminder_v1`): работают, пока приложение открыто. */
  supplements: { enabled: boolean; count: number; times: string[] };
  /** Расписание инъекций из дневника (`he_injection_schedule`) и пропуски за 7 дней. */
  injections: { active: number; dueToday: number; missed: number };
  /** Назначения анализов тренера (`he_coach_lab_orders`): открытые и просроченные. */
  labOrders: { open: number; overdue: number };
  /** Напоминания о задачах в «Неделе» тренера (`he_coach_reminders`, канал 730000+). */
  coachTasks: { enabled: boolean };
  /** Отслеживаемые напоминания силового плана (`he_ss_reminder_ids_v1`, канал 640000+). */
  strengthSport: { scheduled: number };
}

function readJsonValue(key: string): unknown {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function normalizeSummaryTime(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return fallback;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return fallback;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parsePharmaSummary(raw: unknown): { enabled: boolean; days: number; time: string; dayList: number[] } {
  if (!raw || typeof raw !== 'object') return { enabled: false, days: 0, time: '09:00', dayList: [] };
  const p = raw as Record<string, unknown>;
  const time = normalizeSummaryTime(p.time, '09:00');
  const dayList = Array.isArray(p.days)
    ? [
        ...new Set(
          p.days
            .filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6)
            .map((d) => d as number),
        ),
      ].sort((a, b) => a - b)
    : [0, 3]; // как loadRemindPrefs: дни по умолчанию [0, 3]
  return { enabled: p.enabled === true, days: dayList.length, time, dayList };
}

function parseSupplementsSummary(raw: unknown): { enabled: boolean; count: number; times: string[] } {
  if (!raw || typeof raw !== 'object') return { enabled: false, count: 0, times: [] };
  const s = raw as Record<string, unknown>;
  const times: string[] = [];
  if (s.enabled === true) times.push(normalizeSummaryTime(s.time, '08:00'));
  if (s.smartEnabled === true) times.push(normalizeSummaryTime(s.smartTime, '08:00'));
  return { enabled: times.length > 0, count: times.length, times };
}

/**
 * Сводка по остальным каналам напоминаний для центра уведомлений.
 * Только чтение: ничего не планирует и не меняет; битые/пустые ключи → нули.
 */
export function summarizeOtherReminderChannels(now: Date = new Date()): OtherReminderSummary {
  const safeNow = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const today = localDateKey(safeNow);

  const pharmaBase = parsePharmaSummary(readJsonValue('he_pharma_remind_v1'));
  const supplementsBase = parseSupplementsSummary(readJsonValue('he_sup_reminder_v1'));
  let pharma = { enabled: pharmaBase.enabled, days: pharmaBase.days, time: pharmaBase.time };
  let supplements = { enabled: supplementsBase.enabled, count: supplementsBase.count, times: supplementsBase.times };
  // Тихие часы (he_notify_prefs_v1): сводка показывает фактические времена
  // срабатывания, а не сырые настройки. Выключено → значения как раньше.
  const quiet = loadQuietHoursPrefs();
  if (isQuietActive(quiet)) {
    if (pharmaBase.dayList.length > 0) {
      const hm = parseHm(pharmaBase.time);
      if (hm) {
        const shifted = shiftWeeklySlot(jsDayToCapacitorWeekday(pharmaBase.dayList[0]), hm.hour, hm.minute, quiet);
        pharma = { ...pharma, time: formatHm({ hour: shifted.hour, minute: shifted.minute }) };
      }
    }
    if (supplementsBase.times.length > 0) {
      const times: string[] = [];
      for (const raw of supplementsBase.times) {
        const hm = parseHm(raw);
        if (!hm) continue;
        const shifted = shiftDailyTime(hm.hour, hm.minute, quiet);
        const text = formatHm({ hour: shifted.hour, minute: shifted.minute });
        if (!times.includes(text)) times.push(text);
      }
      supplements = { enabled: supplements.enabled, count: times.length, times };
    }
  }

  let injections = { active: 0, dueToday: 0, missed: 0 };
  try {
    const schedule = getInjectionSchedule();
    const entries = getInjectionDiary();
    injections = {
      active: schedule.filter((e) => e && e.active !== false).length,
      dueToday: getDueToday(schedule, today).length,
      missed: getMissedInjections(entries, schedule, 7, today).length,
    };
  } catch {
    injections = { active: 0, dueToday: 0, missed: 0 };
  }

  let labOrders = { open: 0, overdue: 0 };
  try {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    const store = readCoachLabOrders(storage);
    for (const order of store.items) {
      const state = labOrderState(order, today);
      if (state === 'done') continue;
      labOrders.open += 1;
      if (state === 'overdue') labOrders.overdue += 1;
    }
  } catch {
    labOrders = { open: 0, overdue: 0 };
  }

  const rawCoach = readJsonValue('he_coach_reminders');
  const coachTasks = {
    enabled:
      !!rawCoach &&
      typeof rawCoach === 'object' &&
      (rawCoach as Record<string, unknown>).version === 1 &&
      (rawCoach as Record<string, unknown>).enabled === true,
  };

  const rawSS = readJsonValue('he_ss_reminder_ids_v1');
  const strengthSport = {
    scheduled: Array.isArray(rawSS)
      ? new Set(
          rawSS.filter((x): x is number => Number.isInteger(x) && (x as number) >= 640_000 && (x as number) < 640_200),
        ).size
      : 0,
  };

  return { pharma, supplements, injections, labOrders, coachTasks, strengthSport };
}
