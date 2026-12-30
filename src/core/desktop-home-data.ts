/**
 * desktop-home-data.ts — read-only снапшот для домашнего «Пульта» Windows-десктопа.
 *
 * Только чтение существующих хранилищ через канонические помощники (дневник питания,
 * журнал тренировок, напоминания, симптомы/приверженность, профиль). Ничего не пишет,
 * не бросает на битых/отсутствующих данных и не придумывает цели: нет данных — честные
 * нули/пустые списки.
 *
 * Все календарные даты — локальные `YYYY-MM-DD` (`core/local-date`); точка отсчёта —
 * переданный `now` (по умолчанию — текущее время).
 */
import { isIsoDate, localIsoDate, localIsoDateOffset } from './local-date';
import { getProfile } from './profile-manager';
import {
  effectiveDailySlots,
  effectiveWeeklySlots,
  loadReminderPrefs,
  summarizeOtherReminderChannels,
  type OtherReminderSummary,
} from './reminders';
import { loadQuietHoursPrefs } from './quiet-hours';
import { getDailyMacros, getNutritionStats, getWeeklyHistory } from '../engines/nutrition-tracker.engine';
import { loadSessions } from '../engines/workout-logger.engine';
import { getSymptomDiaryStats } from '../engines/symptom-diary.engine';
import { getAdherenceStats } from '../engines/symptom-adherence.engine';

export interface DesktopHomeMacros {
  date: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  waterMl: number;
  entries: number;
}

export interface DesktopHomeWorkout {
  /** Сессии с датой в последних 7 днях, включая сегодня. */
  weekSessions: number;
  /** Сумма totalVolume этих сессий (округлённая). */
  weekVolumeKg: number;
  trainedToday: boolean;
  lastSession: { date: string; focus: string; totalVolume: number; durationMin: number } | null;
}

export interface DesktopHomeReminder {
  /** 'HH:MM' или '' — когда время неизвестно. */
  time: string;
  /** Русский заголовок: 'Взвешивание' | 'Завтрак' | 'Обед' | 'Ужин' | 'Тренировка' | 'БАДы' | 'Инъекция' | 'Анализы'. */
  title: string;
  kind: 'weigh' | 'meal' | 'workout' | 'supplement' | 'injection' | 'labs';
}

export interface DesktopHomeAlerts {
  activeSymptoms: number;
  adherence7d: number;
  drugWarnings: number;
  drugHigh: number;
}

export interface DesktopHomeData {
  /** Локальная дата `YYYY-MM-DD`. */
  date: string;
  /** <5 ночь, <12 утро, <17 день, <22 вечер, иначе ночь. */
  greetingKey: 'morning' | 'day' | 'evening' | 'night';
  /** Имя из профиля (trimmed) или ''. */
  name: string;
  macros: DesktopHomeMacros;
  workout: DesktopHomeWorkout;
  /** Напоминания на сегодня: по времени по возрастанию, без времени — в конце. */
  reminders: DesktopHomeReminder[];
  alerts: DesktopHomeAlerts;
  /** Серия дней с записями питания (если доступна), иначе 0. */
  streakDays: number;
  /** 7 чисел от самого старого дня к сегодняшнему, 0 где нет данных. */
  weekKcal: number[];
  weekProtein: number[];
}

const MEAL_TITLES: readonly string[] = ['Завтрак', 'Обед', 'Ужин'];
const WEEK_DAYS = 7;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Конечное неотрицательное число; всё остальное (NaN/мусор/минус) → 0. */
function nonNeg(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Целое неотрицательное число из сохранённого значения; мусор → 0. */
function nonNegInt(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 'HH:MM' из валидных часов/минут; невалидное — '' (время неизвестно). */
function clock(hour: unknown, minute: unknown): string {
  const h = Number(hour);
  const m = Number(minute);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return '';
  return `${pad2(h)}:${pad2(m)}`;
}

/** 'HH:MM' из строки 'H:MM'/'HH:MM'; мусор/вне диапазона — ''. */
function parseClockText(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!m) return '';
  return clock(Number(m[1]), Number(m[2]));
}

function resolveNow(now?: Date): Date {
  return now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
}

function greetingFor(now: Date): DesktopHomeData['greetingKey'] {
  const hour = now.getHours();
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'day';
  if (hour < 22) return 'evening';
  return 'night';
}

function readName(): string {
  try {
    const profile = getProfile();
    const name = profile && typeof profile === 'object' ? (profile as { name?: unknown }).name : '';
    return typeof name === 'string' ? name.trim() : '';
  } catch {
    return '';
  }
}

function emptyMacros(date: string): DesktopHomeMacros {
  return { date, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 };
}

function readMacros(date: string): DesktopHomeMacros {
  try {
    const m = getDailyMacros(date);
    return {
      date,
      kcal: nonNeg(m.kcal),
      protein: nonNeg(m.protein),
      fat: nonNeg(m.fat),
      carbs: nonNeg(m.carbs),
      waterMl: nonNeg(m.waterMl),
      entries: nonNegInt(m.entries),
    };
  } catch {
    return emptyMacros(date);
  }
}

function readWorkout(now: Date, today: string): DesktopHomeWorkout {
  const empty: DesktopHomeWorkout = {
    weekSessions: 0,
    weekVolumeKg: 0,
    trainedToday: false,
    lastSession: null,
  };
  const weekStart = localIsoDateOffset(-(WEEK_DAYS - 1), now);
  let weekSessions = 0;
  let weekVolume = 0;
  let trainedToday = false;
  let lastSession: DesktopHomeWorkout['lastSession'] = null;
  let lastRank = '';

  try {
    for (const s of loadSessions()) {
      if (!s || typeof s !== 'object') continue;
      const date = typeof s.date === 'string' ? s.date : '';
      if (!isIsoDate(date)) continue;

      if (date >= weekStart && date <= today) {
        weekSessions += 1;
        weekVolume += nonNeg(s.totalVolume);
        if (date === today) trainedToday = true;
      }

      const startTime = typeof s.startTime === 'string' ? s.startTime : '';
      const rank = `${date}|${startTime}`;
      if (!lastSession || rank > lastRank) {
        lastRank = rank;
        lastSession = {
          date,
          focus: typeof s.focus === 'string' ? s.focus.trim() : '',
          totalVolume: nonNeg(s.totalVolume),
          durationMin: nonNeg(s.durationMin),
        };
      }
    }
  } catch {
    return empty;
  }

  return {
    weekSessions,
    weekVolumeKg: Math.round(weekVolume),
    trainedToday,
    lastSession,
  };
}

function readWeek(now: Date): { weekKcal: number[]; weekProtein: number[] } {
  const dates: string[] = [];
  for (let offset = -(WEEK_DAYS - 1); offset <= 0; offset++) {
    dates.push(localIsoDateOffset(offset, now));
  }
  const byDate = new Map<string, { kcal: number; protein: number }>();
  try {
    const history = getWeeklyHistory();
    if (Array.isArray(history)) {
      for (const row of history) {
        if (!row || typeof row.date !== 'string') continue;
        byDate.set(row.date, { kcal: nonNeg(row.kcal), protein: nonNeg(row.protein) });
      }
    }
  } catch {
    /* битый дневник питания — честные нули */
  }
  return {
    weekKcal: dates.map((d) => byDate.get(d)?.kcal ?? 0),
    weekProtein: dates.map((d) => byDate.get(d)?.protein ?? 0),
  };
}

function compareReminders(a: DesktopHomeReminder, b: DesktopHomeReminder): number {
  if (a.time === b.time) return 0;
  if (a.time === '') return 1;
  if (b.time === '') return -1;
  return a.time < b.time ? -1 : 1;
}

function readReminders(now: Date): DesktopHomeReminder[] {
  const out: DesktopHomeReminder[] = [];
  // Тихие часы (`he_notify_prefs_v1`): пульт показывает фактические времена
  // срабатывания; выключено/битые префы → времена как в настройках.
  const quiet = loadQuietHoursPrefs();

  try {
    const prefs = loadReminderPrefs();
    for (const slot of effectiveDailySlots(prefs, quiet)) {
      if (slot.kind === 'weigh') {
        out.push({ time: clock(slot.hour, slot.minute), title: 'Взвешивание', kind: 'weigh' });
      } else if (slot.kind === 'meal') {
        const title = MEAL_TITLES[slot.index] ?? 'Приём пищи';
        out.push({ time: clock(slot.hour, slot.minute), title, kind: 'meal' });
      }
    }
    // Тренировка на сегодня: недельные слоты уже сдвинуты с учётом тихих часов
    // (слот «вчера 23:30» после переноса может прийтись на сегодняшние 08:00).
    const todayCapacitorWeekday = now.getDay() + 1;
    for (const slot of effectiveWeeklySlots(prefs, quiet)) {
      if (slot.weekday === todayCapacitorWeekday) {
        out.push({ time: clock(slot.hour, slot.minute), title: 'Тренировка', kind: 'workout' });
      }
    }
  } catch {
    /* префы недоступны — остальные каналы всё равно собираем */
  }

  let summary: OtherReminderSummary | null = null;
  try {
    summary = summarizeOtherReminderChannels(now);
  } catch {
    summary = null;
  }
  if (summary) {
    try {
      if (summary.supplements.enabled) {
        for (const time of summary.supplements.times) {
          out.push({ time: parseClockText(time), title: 'БАДы', kind: 'supplement' });
        }
      }
      if (summary.injections.dueToday > 0) {
        out.push({ time: '', title: 'Инъекция', kind: 'injection' });
      }
      if (summary.labOrders.open > 0) {
        out.push({ time: '', title: 'Анализы', kind: 'labs' });
      }
    } catch {
      /* частично битая сводка — уже собранные пункты остаются */
    }
  }

  return out.sort(compareReminders);
}

function readAlerts(): DesktopHomeAlerts {
  const alerts: DesktopHomeAlerts = { activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 };

  try {
    const stats = getSymptomDiaryStats();
    alerts.activeSymptoms = nonNegInt(stats?.activeSymptoms);
  } catch {
    /* битый дневник симптомов — 0 */
  }

  try {
    const stats = getAdherenceStats();
    // Без активных назначений приверженность не о чем считать: помощник отдаёт 100
    // при нуле доз, но для пустого пульта это была бы выдуманная цифра.
    alerts.adherence7d = stats && stats.activeCount > 0 ? Math.min(100, Math.round(nonNeg(stats.adherence7d))) : 0;
  } catch {
    /* битые назначения/лог приёма — 0 */
  }

  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_drug_warnings') : null;
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const d = parsed as { count?: unknown; highCount?: unknown };
      alerts.drugWarnings = nonNegInt(d.count);
      alerts.drugHigh = nonNegInt(d.highCount);
    }
  } catch {
    /* битый JSON — 0 */
  }

  return alerts;
}

function readStreak(): number {
  try {
    const stats = getNutritionStats();
    return stats ? nonNegInt(stats.streak) : 0;
  } catch {
    return 0;
  }
}

/** Чистый read-only снимок домашнего «Пульта»; `now` задаёт «сегодня» и приветствие. */
export function loadDesktopHomeData(now?: Date): DesktopHomeData {
  const base = resolveNow(now);
  const date = localIsoDate(base);
  const week = readWeek(base);
  return {
    date,
    greetingKey: greetingFor(base),
    name: readName(),
    macros: readMacros(date),
    workout: readWorkout(base, date),
    reminders: readReminders(base),
    alerts: readAlerts(),
    streakDays: readStreak(),
    weekKcal: week.weekKcal,
    weekProtein: week.weekProtein,
  };
}
