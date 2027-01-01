/**
 * pain-correlation.engine.ts — B4 «Связь боли с тренировками» студии «Здоровье»
 * (Training Ledger v2, волна 23 / HS-2).
 *
 * Честное наблюдение (не доказательство причины): сравнивает среднюю боль за
 * день в дни тренировок, в дни отдыха и на следующий день после тренировки по
 * реальным данным: `he_health_diary` (дневник здоровья) + `he_workout_log_v2`
 * (журнал тренировок).
 *
 * Правила расчёта (явно зафиксированы и покрыты тестами):
 *  • Боль дня 0–10 = `dailyPainScore` из `health-episodes.ts`: максимум по зонам
 *    (как в эпизодах), иначе `totalScore`, с клампом 0..10; нет записи о боли — null.
 *  • Окно наблюдения: последние `days` календарных дней включительно (по умолчанию
 *    30, кламп 1..365, локальная «сегодня» из `opts.now`).
 *  • День тренировки — уникальная дата сессии из журнала тренировок внутри окна
 *    (несколько сессий в один день = один день). Дни отдыха = даты дневника
 *    здоровья внутри окна, в которые тренировки нет.
 *  • `avgPain` — среднее только по дням с записью боли (0 учитывается, если запись
 *    с болью 0 есть). Дни без записи боли не превращаются в нули. Если учитывать
 *    нечего — `avgPain: null`, `n: 0` (никогда не подставляем 0 вместо «нет данных»).
 *  • `trainingDays.days` — число уникальных дней тренировок в окне;
 *    `trainingDays.n` — сколько из них имеют запись боли.
 *    `restDays.days` — число дней дневника без тренировки; `restDays.n` — сколько
 *    из них имеют запись боли.
 *  • `nextDayAfterTraining` — записи боли на календарный день d+1 после дня
 *    тренировки d (в пределах окна); `null`, если в окне нет ни одного дня тренировок.
 *  • Дубли записей на одну дату сливаются: боль дня — максимум, зоны — максимум,
 *    триггеры/упражнения — объединение; день считается один раз.
 *  • Зоны раскладываются через `normalizeZonesToDetail` (легаси-9 → 95 зон без потерь),
 *    подписи — из `BODY_ZONE_BY_ID`; в `byZone` попадают только зоны со средней > 0,
 *    сортировка по средней боли (топ первыми).
 *  • `note` всегда равен `PAIN_CORRELATION_DISCLAIMER`.
 *
 * Чистая функция `correlatePainWithTraining` не читает storage; сборщик
 * `collectPainCorrelation` читает реальные ключи (`he_health_diary`,
 * `he_workout_log_v2`) с защитой от исключений.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../health-diary.engine';
import { loadSessions, type WorkoutSession } from '../workout-logger.engine';
import { BODY_ZONE_BY_ID, normalizeZonesToDetail } from './health-body-map.engine';
import { dailyPainScore } from './health-episodes';

/** Обязательный дисклеймер (показывается пользователю дословно). */
export const PAIN_CORRELATION_DISCLAIMER = 'Связь боли с тренировками — наблюдение, а не доказанная причина.';

export const PAIN_CORRELATION_DEFAULT_DAYS = 30;
export const PAIN_CORRELATION_MAX_DAYS = 365;

export interface PainCorrelationOptions {
  /** Окно наблюдения в днях; невалидное/≤0 → 30, кламп 1..365. */
  days?: number;
  /** Точка отсчёта «сегодня» (для детерминированных тестов). */
  now?: Date;
}

export interface PainTrainingBucket {
  /** Дней категории в окне (тренировки — из журнала; отдых — даты дневника без тренировки). */
  days: number;
  /** Средняя боль 0–10 по дням с записью боли; null — нет таких дней. */
  avgPain: number | null;
  /** Число дней с записью боли, вошедших в среднее. */
  n: number;
}

export interface PainZoneCorrelation {
  zone: string;
  label: string;
  avgPain: number;
  n: number;
  trainingAvg: number | null;
  restAvg: number | null;
}

export interface PainTriggerStat {
  trigger: string;
  count: number;
  avgPain: number;
}

export interface PainExerciseStat {
  name: string;
  count: number;
  avgPain: number;
}

export interface PainCorrelationResult {
  windowDays: number;
  trainingDays: PainTrainingBucket;
  restDays: PainTrainingBucket;
  nextDayAfterTraining: { avgPain: number | null; n: number } | null;
  byZone: PainZoneCorrelation[];
  triggers: PainTriggerStat[];
  exercises: PainExerciseStat[];
  note: string;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clampPain(v: number): number {
  return round1(Math.max(0, Math.min(10, v)));
}

function avgOrNull(sum: number, n: number): number | null {
  return n > 0 ? round1(sum / n) : null;
}

/** Окно наблюдения: невалидное/≤0 → 30, иначе кламп 1..365 (целое). */
export function resolvePainCorrelationWindowDays(days?: number): number {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return PAIN_CORRELATION_DEFAULT_DAYS;
  return Math.min(PAIN_CORRELATION_MAX_DAYS, Math.max(1, Math.floor(n)));
}

interface DayPainRecord {
  date: string;
  score: number;
  zones: Map<string, number>;
  triggers: Set<string>;
  exercises: Set<string>;
}

function cleanStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = typeof item === 'string' ? item.trim() : '';
    if (s) out.push(s);
  }
  return out;
}

/**
 * Наблюдение «боль × тренировки» по переданным записям дневника и сессиям.
 * Чистая функция: не читает localStorage и не бросает исключений.
 */
export function correlatePainWithTraining(
  entries: UnifiedHealthEntry[] | null | undefined,
  sessions: WorkoutSession[] | null | undefined,
  opts: PainCorrelationOptions = {},
): PainCorrelationResult {
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const windowDays = resolvePainCorrelationWindowDays(safeOpts.days);
  const now = safeOpts.now instanceof Date && Number.isFinite(safeOpts.now.getTime()) ? safeOpts.now : new Date();
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(windowDays - 1));

  // Даты дневника (любые записи в окне) — по ним считаются дни отдыха.
  const diaryDates = new Set<string>();
  const byDate = new Map<string, DayPainRecord>();

  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e) continue;
    const rawDate = typeof e.date === 'string' ? e.date.slice(0, 10) : '';
    if (!rawDate || !isIsoDate(rawDate) || rawDate < from || rawDate > today) continue;
    diaryDates.add(rawDate);

    const score = dailyPainScore(e.pain);
    if (score == null) continue;

    let rec = byDate.get(rawDate);
    if (!rec) {
      rec = {
        date: rawDate,
        score,
        zones: new Map<string, number>(),
        triggers: new Set<string>(),
        exercises: new Set<string>(),
      };
      byDate.set(rawDate, rec);
    } else if (score > rec.score) {
      rec.score = score;
    }

    if (e.pain?.zones) {
      const normalized = normalizeZonesToDetail(e.pain.zones);
      for (const [zone, rawValue] of Object.entries(normalized)) {
        const value = Number(rawValue);
        if (!Number.isFinite(value)) continue;
        const clamped = clampPain(value);
        const prev = rec.zones.get(zone);
        rec.zones.set(zone, prev == null ? clamped : Math.max(prev, clamped));
      }
    }
    for (const trigger of cleanStrings(e.pain?.triggers)) rec.triggers.add(trigger);
    const linked = typeof e.pain?.linkedExercise === 'string' ? e.pain.linkedExercise.trim() : '';
    if (linked) rec.exercises.add(linked);
  }

  // Дни тренировок — уникальные даты сессий в окне.
  const trainingDates = new Set<string>();
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s) continue;
    const rawDate = typeof s.date === 'string' ? s.date.slice(0, 10) : '';
    if (!rawDate || !isIsoDate(rawDate) || rawDate < from || rawDate > today) continue;
    trainingDates.add(rawDate);
  }

  // Средняя боль: тренировки vs отдых (только дни с записью боли).
  let trSum = 0;
  let trN = 0;
  let restSum = 0;
  let restN = 0;
  for (const rec of byDate.values()) {
    if (trainingDates.has(rec.date)) {
      trSum += rec.score;
      trN += 1;
    } else {
      restSum += rec.score;
      restN += 1;
    }
  }
  let restDayCount = 0;
  for (const date of diaryDates) {
    if (!trainingDates.has(date)) restDayCount += 1;
  }

  // Боль на следующий день после тренировки (день d+1 в пределах окна).
  let nextDayAfterTraining: { avgPain: number | null; n: number } | null = null;
  if (trainingDates.size > 0) {
    let sum = 0;
    let n = 0;
    for (const date of trainingDates) {
      const target = shiftIsoDate(date, 1);
      if (!isIsoDate(target) || target > today) continue;
      const rec = byDate.get(target);
      if (!rec) continue;
      sum += rec.score;
      n += 1;
    }
    nextDayAfterTraining = { avgPain: avgOrNull(sum, n), n };
  }

  // Зоны: средняя по дням, отдельно в дни тренировок и отдыха.
  const zoneAcc = new Map<
    string,
    { sum: number; n: number; trSum: number; trN: number; restSum: number; restN: number }
  >();
  for (const rec of byDate.values()) {
    const isTraining = trainingDates.has(rec.date);
    for (const [zone, value] of rec.zones) {
      let acc = zoneAcc.get(zone);
      if (!acc) {
        acc = { sum: 0, n: 0, trSum: 0, trN: 0, restSum: 0, restN: 0 };
        zoneAcc.set(zone, acc);
      }
      acc.sum += value;
      acc.n += 1;
      if (isTraining) {
        acc.trSum += value;
        acc.trN += 1;
      } else {
        acc.restSum += value;
        acc.restN += 1;
      }
    }
  }
  const byZone: PainZoneCorrelation[] = [...zoneAcc.entries()]
    .map(([zone, acc]) => ({
      zone,
      label: BODY_ZONE_BY_ID[zone]?.label || zone,
      avgPain: round1(acc.sum / acc.n),
      n: acc.n,
      trainingAvg: avgOrNull(acc.trSum, acc.trN),
      restAvg: avgOrNull(acc.restSum, acc.restN),
    }))
    .filter((row) => row.avgPain > 0)
    .sort(
      (a, b) =>
        b.avgPain - a.avgPain || b.n - a.n || a.label.localeCompare(b.label, 'ru') || a.zone.localeCompare(b.zone),
    );

  // Триггеры боли: число дней с триггером и средняя боль этих дней.
  const triggerAcc = new Map<string, { count: number; sum: number }>();
  for (const rec of byDate.values()) {
    for (const trigger of rec.triggers) {
      const acc = triggerAcc.get(trigger) || { count: 0, sum: 0 };
      acc.count += 1;
      acc.sum += rec.score;
      triggerAcc.set(trigger, acc);
    }
  }
  const triggers: PainTriggerStat[] = [...triggerAcc.entries()]
    .map(([trigger, acc]) => ({
      trigger,
      count: acc.count,
      avgPain: round1(acc.sum / acc.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgPain - a.avgPain || a.trigger.localeCompare(b.trigger, 'ru'));

  // Связанные упражнения: число дней и средняя боль этих дней.
  const exerciseAcc = new Map<string, { count: number; sum: number }>();
  for (const rec of byDate.values()) {
    for (const name of rec.exercises) {
      const acc = exerciseAcc.get(name) || { count: 0, sum: 0 };
      acc.count += 1;
      acc.sum += rec.score;
      exerciseAcc.set(name, acc);
    }
  }
  const exercises: PainExerciseStat[] = [...exerciseAcc.entries()]
    .map(([name, acc]) => ({
      name,
      count: acc.count,
      avgPain: round1(acc.sum / acc.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgPain - a.avgPain || a.name.localeCompare(b.name, 'ru'));

  return {
    windowDays,
    trainingDays: {
      days: trainingDates.size,
      avgPain: avgOrNull(trSum, trN),
      n: trN,
    },
    restDays: {
      days: restDayCount,
      avgPain: avgOrNull(restSum, restN),
      n: restN,
    },
    nextDayAfterTraining,
    byZone,
    triggers,
    exercises,
    note: PAIN_CORRELATION_DISCLAIMER,
  };
}

/**
 * Сборщик для UI: читает реальные `he_health_diary` и `he_workout_log_v2`
 * (любая ошибка чтения → пустые данные, без выдуманных значений).
 */
export function collectPainCorrelation(opts: PainCorrelationOptions = {}): PainCorrelationResult {
  let entries: UnifiedHealthEntry[] = [];
  try {
    entries = getUnifiedHealthEntries();
  } catch {
    entries = [];
  }
  let sessions: WorkoutSession[] = [];
  try {
    sessions = loadSessions();
  } catch {
    sessions = [];
  }
  return correlatePainWithTraining(entries, sessions, opts);
}
