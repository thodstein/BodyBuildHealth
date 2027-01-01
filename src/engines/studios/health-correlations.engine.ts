/**
 * health-correlations.engine.ts — W2 «Корреляции» студии «Здоровье» (волна 23 / HS-3).
 *
 * Честная статистика связей «метрика × метрика» по дням:
 *  • r Пирсона (n ≥ 3, нулевая дисперсия → null, кламп в [-1, 1]);
 *  • лаги 0–3 дня: b в день d+lag сопоставляется с a в день d;
 *  • порог достаточности MIN_N = 6 пар (мало данных → строка остаётся с r=null и note,
 *    ничего не скрываем и не подставляем 0);
 *  • «корреляция ≠ причина» — это ориентир, не диагноз и не прогноз.
 *
 * Источники (реальные ключи localStorage):
 *  • `he_wearable_history_v1` + `he_wearable_daily` — morningHRV, restingHR, sleepHours, steps;
 *  • `he_sleep_diary` — часы сна (приоритетнее носимого);
 *  • `he_health_diary` — боль по дням (pain.totalScore);
 *  • `he_weight_log` — вес (weight, кг);
 *  • `he_food_log` — калории (сумма kcal за день);
 *  • `he_workout_log_v2` — объём тренировок (totalVolume, иначе вес × повторы подходов).
 *
 * Чистые функции (pearsonR / alignDailySeries / laggedCorrelations) не читают storage;
 * `buildCorrelationSeries()` собирает серии из localStorage, `computeHealthCorrelations()`
 * фильтрует окно 14/30/90 дней и возвращает строки для таблицы/диаграммы.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  WEARABLE_DAILY_KEY,
  loadWearableHistory,
  type WearableTelemetryPayload,
} from '../../core/health-telemetry-bridge';
import { readDiaryEntries } from '../diary-storage';
import { getUnifiedHealthEntries } from '../health-diary.engine';
import { loadFoodLog } from '../nutrition-tracker.engine';
import { loadSessions, type WorkoutSession } from '../workout-logger.engine';

/** Обязательный дисклеймер карточки (показывается пользователю дословно). */
export const CORRELATION_DISCLAIMER =
  'Корреляция ≠ причина: связь может быть случайной или объясняться третьим фактором.';

/** Минимум пар «день × день» для осмысленного r (меньше — только «недостаточно данных»). */
export const CORRELATION_MIN_N = 6;

/** Максимальный лаг пары (дней): 0..3. */
export const CORRELATION_MAX_LAG = 3;

/** Доступные окна наблюдения (дней) и окно по умолчанию. */
export const CORRELATION_WINDOWS = [14, 30, 90] as const;
export type CorrelationWindowDays = (typeof CORRELATION_WINDOWS)[number];
export const CORRELATION_DEFAULT_WINDOW: CorrelationWindowDays = 30;

export type CorrelationStrength = 'none' | 'weak' | 'moderate' | 'strong';
export type CorrelationDirection = 'positive' | 'negative' | 'none';

export const CORRELATION_STRENGTH_LABELS: Record<CorrelationStrength, string> = {
  none: 'связи нет',
  weak: 'слабая',
  moderate: 'умеренная',
  strong: 'сильная',
};

export const CORRELATION_DIRECTION_LABELS: Record<CorrelationDirection, string> = {
  none: '',
  positive: 'положительная',
  negative: 'отрицательная',
};

export interface LagCorrelation {
  lag: number;
  r: number | null;
  n: number;
}

export type HealthCorrelationSeriesKey =
  'sleep' | 'hrv' | 'restingHr' | 'steps' | 'weight' | 'kcal' | 'workoutVolume' | 'pain';

/** Дневные серии метрик: ISO-дата (YYYY-MM-DD) → значение. */
export interface HealthCorrelationSeries {
  sleep: Map<string, number>;
  hrv: Map<string, number>;
  restingHr: Map<string, number>;
  steps: Map<string, number>;
  weight: Map<string, number>;
  kcal: Map<string, number>;
  workoutVolume: Map<string, number>;
  pain: Map<string, number>;
}

export interface HealthCorrelationRow {
  id: string;
  aKey: HealthCorrelationSeriesKey;
  bKey: HealthCorrelationSeriesKey;
  labelA: string;
  labelB: string;
  unitA?: string;
  unitB?: string;
  windowDays: number;
  /** r на выбранном лаге (2 знака), null — мало данных или нет разброса. */
  r: number | null;
  /** Число пар на выбранном лаге. */
  n: number;
  /** Лаг с максимальным |r| (0..3); 0 — если связь не значима (|r| < 0.3) или данных мало. */
  lag: number;
  /** Лучший по |r| r среди лагов с достаточным n (даже если |r| < 0.3), иначе null. */
  bestLagR: number | null;
  byLag: LagCorrelation[];
  strength: CorrelationStrength;
  direction: CorrelationDirection;
  /** Достаточно ли пар (n ≥ CORRELATION_MIN_N) на выбранном лаге. */
  sufficient: boolean;
  note: string;
  /** Пары [a, b] на выбранном лаге в пределах окна — точки для scatter-графика. */
  points: Array<[number, number]>;
}

export interface HealthCorrelationInput {
  /** Окно в днях (обычно 14/30/90); невалидное → 30. */
  windowDays?: number;
  /** Готовые серии (для чистых тестов/интеграции); без них читается localStorage. */
  series?: Partial<HealthCorrelationSeries>;
  /** Локальная «сегодня» YYYY-MM-DD (для детерминированных тестов). */
  today?: string;
}

/** Порог «значимой» связи для выбора лага: |r| >= 0.3 (weak и выше). */
const LAG_SIGNIFICANCE_ABS = 0.3;

interface PairDef {
  id: string;
  aKey: HealthCorrelationSeriesKey;
  bKey: HealthCorrelationSeriesKey;
  labelA: string;
  labelB: string;
  unitA: string;
  unitB: string;
}

const PAIR_DEFS: PairDef[] = [
  { id: 'sleep_hrv', aKey: 'sleep', bKey: 'hrv', labelA: 'Сон', labelB: 'HRV', unitA: 'ч', unitB: 'мс' },
  {
    id: 'sleep_rhr',
    aKey: 'sleep',
    bKey: 'restingHr',
    labelA: 'Сон',
    labelB: 'Пульс покоя',
    unitA: 'ч',
    unitB: 'уд/мин',
  },
  { id: 'sleep_pain', aKey: 'sleep', bKey: 'pain', labelA: 'Сон', labelB: 'Боль', unitA: 'ч', unitB: 'баллы' },
  { id: 'hrv_pain', aKey: 'hrv', bKey: 'pain', labelA: 'HRV', labelB: 'Боль', unitA: 'мс', unitB: 'баллы' },
  { id: 'steps_pain', aKey: 'steps', bKey: 'pain', labelA: 'Шаги', labelB: 'Боль', unitA: 'шаги', unitB: 'баллы' },
  {
    id: 'load_pain',
    aKey: 'workoutVolume',
    bKey: 'pain',
    labelA: 'Объём тренировок',
    labelB: 'Боль',
    unitA: 'кг',
    unitB: 'баллы',
  },
  { id: 'weight_kcal', aKey: 'weight', bKey: 'kcal', labelA: 'Вес', labelB: 'Калории', unitA: 'кг', unitB: 'ккал' },
  { id: 'weight_steps', aKey: 'weight', bKey: 'steps', labelA: 'Вес', labelB: 'Шаги', unitA: 'кг', unitB: 'шаги' },
];

/* ── Чистая математика ─────────────────────────────────────────────────── */

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2OrNull(value: number | null): number | null {
  return value === null || !Number.isFinite(value) ? null : round2(value);
}

/**
 * Коэффициент корреляции Пирсона по парам (x[i], y[i]).
 * null — если валидных пар < 3 или нулевая дисперсия (нет разброса хотя бы одной оси).
 * Нечисловые значения в парах отбрасываются; результат клампится в [-1, 1].
 */
export function pearsonR(xs: number[], ys: number[]): number | null {
  const a = Array.isArray(xs) ? xs : [];
  const b = Array.isArray(ys) ? ys : [];
  const len = Math.min(a.length, b.length);
  const fx: number[] = [];
  const fy: number[] = [];
  for (let i = 0; i < len; i += 1) {
    const x = a[i];
    const y = b[i];
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      fx.push(x);
      fy.push(y);
    }
  }
  const n = fx.length;
  if (n < 3) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += fx[i];
    sumY += fy[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = fx[i] - meanX;
    const dy = fy[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (!(varX > 1e-12) || !(varY > 1e-12)) return null;
  const raw = cov / Math.sqrt(varX * varY);
  if (!Number.isFinite(raw)) return null;
  const clamped = Math.max(-1, Math.min(1, raw));
  return Object.is(clamped, -0) ? 0 : clamped;
}

/**
 * Сопоставить дневные серии с лагом: b в день d+lag сравнивается с a в день d.
 * lag = 0 — один и тот же день; lag = 1 — b на следующий день после a.
 * Возвращает пары [a, b] в порядке возрастания даты a; нечисловые/невалидные даты пропускаются.
 */
export function alignDailySeries(
  a: Map<string, number>,
  b: Map<string, number>,
  lagDays: number,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (!a || typeof a.get !== 'function' || !b || typeof b.get !== 'function') return out;
  const lag = Number.isFinite(lagDays) ? Math.trunc(lagDays) : 0;
  const dates = Array.from(a.keys())
    .filter((date) => isIsoDate(date))
    .sort((x, y) => x.localeCompare(y));
  for (const date of dates) {
    const va = a.get(date);
    if (typeof va !== 'number' || !Number.isFinite(va)) continue;
    const target = lag === 0 ? date : shiftIsoDate(date, lag);
    if (!isIsoDate(target)) continue;
    const vb = b.get(target);
    if (typeof vb !== 'number' || !Number.isFinite(vb)) continue;
    out.push([va, vb]);
  }
  return out;
}

/**
 * Корреляции по лагам 0..maxLag (по умолчанию 0..3).
 * r — сырой Пирсон (не округляется), null при n < 3 или нулевой дисперсии; n — число пар.
 */
export function laggedCorrelations(
  a: Map<string, number>,
  b: Map<string, number>,
  maxLag: number = CORRELATION_MAX_LAG,
): LagCorrelation[] {
  const cap = Number.isFinite(maxLag) ? Math.max(0, Math.min(30, Math.trunc(maxLag))) : CORRELATION_MAX_LAG;
  const out: LagCorrelation[] = [];
  for (let lag = 0; lag <= cap; lag += 1) {
    const pairs = alignDailySeries(a, b, lag);
    const xs = pairs.map((pair) => pair[0]);
    const ys = pairs.map((pair) => pair[1]);
    out.push({ lag, r: pearsonR(xs, ys), n: pairs.length });
  }
  return out;
}

/** Сила связи по |r|: <0.3 — none, 0.3–0.5 — weak, 0.5–0.7 — moderate, ≥0.7 — strong. */
export function strengthFromR(r: number | null): CorrelationStrength {
  if (r === null || !Number.isFinite(r)) return 'none';
  const abs = Math.abs(r);
  if (abs < 0.3) return 'none';
  if (abs < 0.5) return 'weak';
  if (abs < 0.7) return 'moderate';
  return 'strong';
}

/** Направление связи — знак r: positive/negative; none — только если r null или 0. */
export function directionFromR(r: number | null): CorrelationDirection {
  if (r === null || !Number.isFinite(r) || r === 0) return 'none';
  return r > 0 ? 'positive' : 'negative';
}

/* ── Сбор серий из localStorage ─────────────────────────────────────────── */

function safeRead<T>(reader: () => T, fallback: T): T {
  try {
    return reader();
  } catch {
    return fallback;
  }
}

function finiteNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function isoDay(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const day = raw.trim().slice(0, 10);
  return isIsoDate(day) ? day : null;
}

function readWearableDaily(): WearableTelemetryPayload | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEARABLE_DAILY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as WearableTelemetryPayload;
    }
    return null;
  } catch {
    return null;
  }
}

function sessionVolume(session: WorkoutSession): number {
  const total = finiteNumber((session as unknown as { totalVolume?: unknown })?.totalVolume);
  if (total !== null && total > 0) return total;
  let sum = 0;
  const exercises = Array.isArray(session?.exercises) ? session.exercises : [];
  for (const ex of exercises) {
    const sets = Array.isArray(ex?.sets) ? ex.sets : [];
    for (const set of sets) {
      const rec = set as unknown as Record<string, unknown>;
      const weight = finiteNumber(rec?.weightKg ?? rec?.weight);
      const reps = finiteNumber(rec?.reps);
      if (weight !== null && weight > 0 && reps !== null && reps > 0) sum += weight * reps;
    }
  }
  return sum;
}

/**
 * Собрать дневные серии метрик из localStorage (все чтения guarded, битый JSON → пустая серия).
 * Окно (14/30/90) здесь не применяется — фильтрация в `computeHealthCorrelations`.
 */
export function buildCorrelationSeries(): HealthCorrelationSeries {
  const sleep = new Map<string, number>();
  const hrv = new Map<string, number>();
  const restingHr = new Map<string, number>();
  const steps = new Map<string, number>();
  const weight = new Map<string, number>();
  const kcal = new Map<string, number>();
  const workoutVolume = new Map<string, number>();
  const pain = new Map<string, number>();
  const wearableSleep = new Map<string, number>();

  // 1) Носимое: скользящая история (до 30 дней) + текущий дневной снимок (перекрывает поля дня).
  const wearableRecords: WearableTelemetryPayload[] = safeRead(() => {
    const history = loadWearableHistory();
    const list = Array.isArray(history) ? [...history] : [];
    const daily = readWearableDaily();
    if (daily) list.push(daily);
    return list;
  }, [] as WearableTelemetryPayload[]);
  for (const rec of wearableRecords) {
    if (!rec || typeof rec !== 'object') continue;
    const day = isoDay(rec.date);
    if (!day) continue;
    const hrvValue = finiteNumber(rec.morningHRV);
    if (hrvValue !== null && hrvValue >= 5 && hrvValue <= 300) hrv.set(day, hrvValue);
    const rhrValue = finiteNumber(rec.restingHR);
    if (rhrValue !== null && rhrValue >= 20 && rhrValue <= 220) restingHr.set(day, rhrValue);
    const stepsValue = finiteNumber(rec.steps);
    if (stepsValue !== null && stepsValue >= 0) steps.set(day, stepsValue);
    const sleepValue = finiteNumber(rec.sleepHours);
    if (sleepValue !== null && sleepValue > 0 && sleepValue <= 24) wearableSleep.set(day, sleepValue);
  }

  // 2) Дневник сна — приоритетный источник часов сна; носимый сон — фолбэк по недостающим дням.
  const sleepDiary = safeRead(
    () => readDiaryEntries<{ date?: unknown; hours?: unknown }>('he_sleep_diary'),
    [] as Array<{ date?: unknown; hours?: unknown }>,
  );
  const sleepRows = (Array.isArray(sleepDiary) ? sleepDiary : [])
    .map((entry) => ({ day: isoDay(entry?.date), hours: finiteNumber(entry?.hours) }))
    .filter((row): row is { day: string; hours: number } => {
      return row.day !== null && row.hours !== null && row.hours > 0 && row.hours <= 24;
    })
    .sort((x, y) => x.day.localeCompare(y.day));
  for (const row of sleepRows) sleep.set(row.day, row.hours);
  for (const [day, hours] of wearableSleep) {
    if (!sleep.has(day)) sleep.set(day, hours);
  }

  // 3) Дневник здоровья — боль по дням (totalScore; дни без записи боли не выдумываем).
  const healthEntries = safeRead(() => getUnifiedHealthEntries(), [] as ReturnType<typeof getUnifiedHealthEntries>);
  const healthRows = (Array.isArray(healthEntries) ? [...healthEntries] : []).sort((x, y) =>
    String(x?.date || '').localeCompare(String(y?.date || '')),
  );
  for (const entry of healthRows) {
    const day = isoDay(entry?.date);
    if (!day) continue;
    const total = entry?.pain ? finiteNumber(entry.pain.totalScore) : null;
    if (total !== null && total >= 0) pain.set(day, total);
  }

  // 4) Вес (he_weight_log): [{ date, weight }]; на одну дату — последняя валидная запись.
  const weightRows = safeRead(
    () => readDiaryEntries<{ date?: unknown; weight?: unknown; kg?: unknown }>('he_weight_log'),
    [] as Array<{ date?: unknown; weight?: unknown; kg?: unknown }>,
  );
  const sortedWeights = (Array.isArray(weightRows) ? [...weightRows] : []).sort((x, y) =>
    String(x?.date || '').localeCompare(String(y?.date || '')),
  );
  for (const row of sortedWeights) {
    const day = isoDay(row?.date);
    if (!day) continue;
    const value = finiteNumber(row?.weight ?? row?.kg);
    if (value !== null && value > 0 && value <= 500) weight.set(day, value);
  }

  // 5) Калории (he_food_log): сумма kcal за день.
  const foods = safeRead(() => loadFoodLog(), [] as ReturnType<typeof loadFoodLog>);
  if (Array.isArray(foods)) {
    for (const food of foods) {
      const day = isoDay(food?.date);
      const value = finiteNumber(food?.kcal);
      if (!day || value === null || value <= 0) continue;
      kcal.set(day, (kcal.get(day) ?? 0) + value);
    }
  }

  // 6) Тренировки (he_workout_log_v2): суммарный объём за день (totalVolume, иначе вес × повторы).
  const sessions = safeRead(() => loadSessions(), [] as WorkoutSession[]);
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      const day = isoDay(session?.date);
      if (!day) continue;
      const volume = sessionVolume(session);
      if (volume > 0) workoutVolume.set(day, (workoutVolume.get(day) ?? 0) + volume);
    }
  }

  return { sleep, hrv, restingHr, steps, weight, kcal, workoutVolume, pain };
}

/* ── Расчёт строк корреляций ────────────────────────────────────────────── */

function resolveWindowDays(raw: unknown): number {
  const n = finiteNumber(raw);
  if (n === null || n <= 0) return CORRELATION_DEFAULT_WINDOW;
  return Math.min(365, Math.max(1, Math.round(n)));
}

function windowMap(map: Map<string, number> | undefined, from: string, to: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!map || typeof map.get !== 'function' || typeof map.forEach !== 'function') return out;
  for (const [date, value] of map) {
    if (!isIsoDate(date)) continue;
    if (date < from || date > to) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    out.set(date, value);
  }
  return out;
}

function buildRow(
  def: PairDef,
  series: Partial<HealthCorrelationSeries> | undefined,
  from: string,
  to: string,
  windowDays: number,
): HealthCorrelationRow {
  const aWin = windowMap(series?.[def.aKey], from, to);
  const bWin = windowMap(series?.[def.bKey], from, to);

  const byLag: LagCorrelation[] = laggedCorrelations(aWin, bWin, CORRELATION_MAX_LAG).map((entry) => ({
    lag: entry.lag,
    r: round2OrNull(entry.r),
    n: entry.n,
  }));

  // Лучший лаг среди тех, где пар достаточно и r посчитан.
  let bestLag = 0;
  let bestR: number | null = null;
  let bestN = 0;
  let bestAbs = -1;
  for (const entry of byLag) {
    if (entry.n < CORRELATION_MIN_N || entry.r === null) continue;
    const abs = Math.abs(entry.r);
    if (abs > bestAbs) {
      bestAbs = abs;
      bestLag = entry.lag;
      bestR = entry.r;
      bestN = entry.n;
    }
  }

  const lag0 = byLag[0] ?? { lag: 0, r: null, n: 0 };
  let chosenLag = 0;
  let chosenR: number | null = lag0.r;
  let chosenN = lag0.n;
  if (bestR !== null && bestAbs >= LAG_SIGNIFICANCE_ABS) {
    chosenLag = bestLag;
    chosenR = bestR;
    chosenN = bestN;
  }

  const sufficient = chosenN >= CORRELATION_MIN_N;
  const r = sufficient ? chosenR : null;
  const strength: CorrelationStrength = r === null ? 'none' : strengthFromR(r);
  const direction: CorrelationDirection = r === null ? 'none' : directionFromR(r);

  let note: string;
  if (!sufficient) {
    note = `недостаточно данных (n=${chosenN} из ${CORRELATION_MIN_N})`;
  } else if (r === null) {
    note = `нет разброса данных (n=${chosenN})`;
  } else {
    const strengthLabel = CORRELATION_STRENGTH_LABELS[strength];
    const dirLabel = CORRELATION_DIRECTION_LABELS[direction];
    const relation = strength === 'none' ? 'значимой связи нет' : `${strengthLabel} ${dirLabel} связь`;
    note = `${relation} · лаг ${chosenLag} дн · r = ${r.toFixed(2)} · n = ${chosenN}`;
  }

  return {
    id: def.id,
    aKey: def.aKey,
    bKey: def.bKey,
    labelA: def.labelA,
    labelB: def.labelB,
    unitA: def.unitA,
    unitB: def.unitB,
    windowDays,
    r,
    n: chosenN,
    lag: chosenLag,
    bestLagR: bestR,
    byLag,
    strength,
    direction,
    sufficient,
    note,
    points: alignDailySeries(aWin, bWin, chosenLag),
  };
}

/**
 * Посчитать корреляции по парам метрик за окно `windowDays` (14/30/90, по умолчанию 30).
 * Все 8 пар возвращаются всегда и в детерминированном порядке; при нехватке данных строка
 * остаётся с `sufficient: false`, `r: null` и честным `note` (не скрываем и не подставляем 0).
 */
export function computeHealthCorrelations(input: HealthCorrelationInput = {}): HealthCorrelationRow[] {
  const safeInput: HealthCorrelationInput = input && typeof input === 'object' ? input : {};
  const todayRaw = typeof safeInput.today === 'string' ? safeInput.today.trim() : '';
  const today = isIsoDate(todayRaw) ? todayRaw : localIsoDate();
  const windowDays = resolveWindowDays(safeInput.windowDays);
  const from = shiftIsoDate(today, -(windowDays - 1));
  const series = safeInput.series ?? buildCorrelationSeries();
  return PAIR_DEFS.map((def) => buildRow(def, series, from, today, windowDays));
}
