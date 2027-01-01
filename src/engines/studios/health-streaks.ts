/**
 * health-streaks.ts — X3 «Стрики и бейджи» студии «Здоровье» (HS-волна 23).
 *
 * Регулярность без очков и соревнований:
 *  - серия дневника — подряд идущие календарные дни с любой записью
 *    `he_health_diary`; якорь — сегодня или вчера (если сегодня ещё не заполнено,
 *    серия не обрывается);
 *  - серия замеров — дни с весом (`he_weight_log`), АД (`he_bp_diary`) или
 *    анализами (`he_lab_diary`). Правило простое и честное: между соседними
 *    замерами допускается пропуск не более одного дня (разница дат ≤ 2 дня),
 *    якорь — сегодня или вчера; «длина» серии — число дней с замерами в цепочке;
 *  - свежие анализы — хотя бы один бланк за последние 90 дней (включая сегодня).
 *
 * Бейджи: дневник 3/7/30 дней, серия замеров 3/7, свежие анализы за 90 дней.
 * Прогресс бейджа считается по лучшей серии (выданный бейдж не отбирается).
 *
 * Чистая `computeHealthStreaks(input)` отделена от чтения localStorage
 * (`readHealthStreaks`). Никаких выдуманных дат: нет записей — серия 0.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { getUnifiedHealthEntries } from '../health-diary.engine';
import { getWeightLog } from '../profile-store';
import { getBpEntries } from '../../core/bp-hr-data';
import { getLabDiary } from '../lab-diary.engine';
import { RU_DAYS, ruForm } from '../ru-plural';

/** Сколько пропущенных дней допускается между замерами в серии (1 = разница дат ≤ 2). */
export const MEASURE_STREAK_MAX_SKIP_DAYS = 1;
/** Окно «свежих анализов» для бейджа, дней. */
export const FRESH_LABS_WINDOW_DAYS = 90;

export interface HealthStreakBadge {
  id: string;
  title: string;
  hint: string;
  earned: boolean;
  /** Прогресс 0..1 (не меньше 0, не больше 1). */
  progress: number;
  /** Достигнутое значение (лучшая серия / число свежих бланков). */
  value: number;
  target: number;
}

export interface HealthStreaks {
  currentDiaryStreak: number;
  longestDiaryStreak: number;
  /** Текущая цепочка дней с замерами (допуск пропуска ≤ 1 дня, якорь сегодня/вчера). */
  currentMeasureStreak: number;
  /** Самая длинная цепочка дней с замерами за всё время (для бейджей). */
  longestMeasureStreak: number;
  badges: HealthStreakBadge[];
}

export interface HealthStreaksInput {
  diaryDates?: readonly string[] | null;
  measureDates?: readonly string[] | null;
  labDates?: readonly string[] | null;
  /** Сегодняшняя дата YYYY-MM-DD; по умолчанию — из `now`/системная. */
  today?: string;
  now?: Date;
}

function normalizeDateSet(dates: readonly string[] | null | undefined, today: string): string[] {
  const set = new Set<string>();
  for (const raw of Array.isArray(dates) ? dates : []) {
    const d = typeof raw === 'string' ? raw.slice(0, 10) : '';
    if (!isIsoDate(d) || d > today) continue;
    set.add(d);
  }
  return Array.from(set).sort();
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.NaN;
  return Math.round((to - from) / 86400000);
}

/**
 * Серия по отсортированным по возрастанию датам:
 *  - current: якорь сегодня/вчера, идём назад по списку с допуском `maxSkipDays`;
 *  - longest: максимальная цепочка, где между соседними датами пропуск ≤ maxSkipDays.
 */
function computeDateStreaks(
  sortedDates: string[],
  today: string,
  maxSkipDays: number,
): { current: number; longest: number } {
  if (sortedDates.length === 0) return { current: 0, longest: 0 };

  // Самая длинная цепочка.
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sortedDates.length; i += 1) {
    const gap = daysBetweenIso(sortedDates[i - 1], sortedDates[i]) - 1;
    if (Number.isFinite(gap) && gap <= maxSkipDays) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }

  // Текущая серия: последний замер должен быть сегодня или вчера.
  const last = sortedDates[sortedDates.length - 1];
  const yesterday = shiftIsoDate(today, -1);
  if (last !== today && last !== yesterday) return { current: 0, longest };
  let current = 1;
  for (let i = sortedDates.length - 1; i > 0; i -= 1) {
    const gap = daysBetweenIso(sortedDates[i - 1], sortedDates[i]) - 1;
    if (!Number.isFinite(gap) || gap > maxSkipDays) break;
    current += 1;
  }
  return { current, longest };
}

function clampProgress(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(1, value / target));
}

function badge(id: string, title: string, hint: string, value: number, target: number): HealthStreakBadge {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
  return {
    id,
    title,
    hint,
    earned: safeValue >= target,
    progress: clampProgress(safeValue, target),
    value: safeValue,
    target,
  };
}

/** Чистый расчёт серий и бейджей. Детерминирован при фиксированном `today`. */
export function computeHealthStreaks(input: HealthStreaksInput = {}, now?: Date): HealthStreaks {
  const data = input && typeof input === 'object' ? input : {};
  const validNow = data.now instanceof Date && Number.isFinite(data.now.getTime()) ? data.now : null;
  const validArg = now instanceof Date && Number.isFinite(now.getTime()) ? now : null;
  const today =
    typeof data.today === 'string' && isIsoDate(data.today)
      ? data.today
      : localIsoDate(validArg || validNow || new Date());

  const diaryDates = normalizeDateSet(data.diaryDates, today);
  const measureDates = normalizeDateSet(data.measureDates, today);
  const labDates = normalizeDateSet(data.labDates, today);

  const diary = computeDateStreaks(diaryDates, today, 0);
  const measure = computeDateStreaks(measureDates, today, MEASURE_STREAK_MAX_SKIP_DAYS);

  const freshCutoff = shiftIsoDate(today, -FRESH_LABS_WINDOW_DAYS);
  const freshLabsCount = labDates.filter((d) => d >= freshCutoff && d <= today).length;

  const badges: HealthStreakBadge[] = [
    badge('diary-3', `Дневник · 3 ${ruForm(3, RU_DAYS)}`, 'Заполняйте дневник здоровья 3 дня подряд', diary.longest, 3),
    badge(
      'diary-7',
      `Дневник · 7 ${ruForm(7, RU_DAYS)}`,
      'Неделя записей в дневнике здоровья подряд',
      diary.longest,
      7,
    ),
    badge(
      'diary-30',
      `Дневник · 30 ${ruForm(30, RU_DAYS)}`,
      'Месяц записей в дневнике здоровья подряд',
      diary.longest,
      30,
    ),
    badge(
      'measure-3',
      `Замеры · 3 ${ruForm(3, RU_DAYS)}`,
      'Вес, давление или анализы 3 дня серии (пропуск не более 1 дня)',
      measure.longest,
      3,
    ),
    badge(
      'measure-7',
      `Замеры · 7 ${ruForm(7, RU_DAYS)}`,
      'Вес, давление или анализы 7 дней серии (пропуск не более 1 дня)',
      measure.longest,
      7,
    ),
    badge(
      'labs-90',
      'Свежие анализы',
      `Хотя бы один бланк анализов за последние ${FRESH_LABS_WINDOW_DAYS} дней`,
      freshLabsCount,
      1,
    ),
  ];

  return {
    currentDiaryStreak: diary.current,
    longestDiaryStreak: diary.longest,
    currentMeasureStreak: measure.current,
    longestMeasureStreak: measure.longest,
    badges,
  };
}

/** Даты с замерами из локальных дневников: вес + АД + анализы (только валидные ISO). */
function collectMeasureDates(): string[] {
  const out: string[] = [];
  try {
    for (const w of getWeightLog()) {
      if (typeof w?.date === 'string') out.push(w.date);
    }
  } catch {
    /* дневник веса недоступен/повреждён */
  }
  try {
    for (const b of getBpEntries()) {
      if (typeof b?.date === 'string') out.push(b.date);
    }
  } catch {
    /* дневник АД недоступен */
  }
  try {
    for (const d of getLabDiary()) {
      if (typeof d?.date === 'string') out.push(d.date);
    }
  } catch {
    /* дневник анализов недоступен */
  }
  return out;
}

function collectLabDates(): string[] {
  try {
    return getLabDiary()
      .map((d) => (typeof d?.date === 'string' ? d.date : ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Собрать серии и бейджи из реальных локальных дневников. */
export function readHealthStreaks(now?: Date): HealthStreaks {
  let diaryDates: string[] = [];
  try {
    diaryDates = getUnifiedHealthEntries()
      .map((e) => (typeof e?.date === 'string' ? e.date : ''))
      .filter(Boolean);
  } catch {
    diaryDates = [];
  }
  return computeHealthStreaks(
    {
      diaryDates,
      measureDates: collectMeasureDates(),
      labDates: collectLabDates(),
      today: localIsoDate(now),
    },
    now,
  );
}
