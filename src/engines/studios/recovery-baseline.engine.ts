/**
 * recovery-baseline.engine.ts — D-06: персональная база восстановления («unstrap»).
 *
 * Чистый движок без React и хранилища: сравнение утренних сигналов с СОБСТВЕННОЙ
 * базой (медиана + 1.4826·MAD, окно до 60 ночей, минимум 7 значений, полы MAD
 * по метрикам), dead zone ±0.5σ, перевод z → score 0–100, фазы обучения,
 * sleep balance (14 дней, затухание 0.906/ночь, кэп ±2 ч), SRI по минутным стадиям
 * (слоты 12:00–12:00, 8 дней, порог 120 ч валидных пар) и Energy 0–100.
 *
 * Все числа — wellness-эвристика для самонаблюдения, НЕ диагноз и не медицинская норма.
 * Источник формул: docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md §12.1 (sayed0am/unstrap,
 * Apache-2.0/MIT, docs/algorithms/calculations.md v1.2.0); SRI — Phillips 2017;
 * полосы SRI — UK Biobank / Windred 2024.
 */

export const RECOVERY_METRICS = ['hrv', 'rhr', 'respiration', 'skinTemp', 'spo2'] as const;
export type RecoveryMetric = (typeof RECOVERY_METRICS)[number];

export const RECOVERY_METRIC_LABEL_RU: Record<RecoveryMetric, string> = {
  hrv: 'HRV',
  rhr: 'Пульс покоя',
  respiration: 'Дыхание',
  skinTemp: 'Температура кожи',
  spo2: 'SpO2',
};

/** Полы MAD: при «плоской» базе разброс не вырождается в ноль. */
export const RECOVERY_MAD_FLOORS: Record<RecoveryMetric, number> = {
  hrv: 0.05,
  rhr: 2,
  respiration: 0.5,
  skinTemp: 0.15,
  spo2: 0.5,
};

/** Направление метрики: true — рост значения хуже (для RHR/дыхания/температуры). */
export const RECOVERY_METRIC_HIGHER_IS_WORSE: Record<RecoveryMetric, boolean> = {
  hrv: false,
  rhr: true,
  respiration: true,
  skinTemp: true,
  spo2: false,
};

export const RECOVERY_BASELINE_WINDOW = 60;
export const RECOVERY_BASELINE_MIN_VALUES = 7;
export const RECOVERY_DEAD_ZONE = 0.5;
export const RECOVERY_SCORE_SLOPE = 1.19;
export const RECOVERY_SCORE_OFFSET = Math.log(4);
export const RECOVERY_RED_FLAG_SCORE = 40;

export const SLEEP_BALANCE_WINDOW_DAYS = 14;
export const SLEEP_BALANCE_DECAY = 0.906;
export const SLEEP_BALANCE_CAP_HOURS = 2;
export const SLEEP_BALANCE_DEFAULT_TARGET_HOURS = 8;

export const SRI_WINDOW_DAYS = 8;
export const SRI_SLOT_MINUTES = 1440;
export const SRI_MIN_PAIRS_HOURS = 120;

export const WELLNESS_DISCLAIMER_RU = 'wellness-эвристика, не диагноз';

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

const finiteOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function metricValue(metric: RecoveryMetric, raw: number): number | null {
  if (!Number.isFinite(raw)) return null;
  if (metric === 'hrv') return raw > 0 ? Math.log(raw) : null;
  return raw;
}

/* ── Baseline: медиана + 1.4826·MAD ─────────────────────────────────────── */

export interface RecoveryBaseline {
  metric: RecoveryMetric;
  /** Число валидных значений в окне (≤ 60). */
  n: number;
  /** Медиана (для HRV — в ln-шкале). */
  center: number;
  /** MAD (медиана абсолютных отклонений). */
  mad: number;
  /** 1.4826·MAD с полом по метрике. */
  spread: number;
  floor: number;
  /** true — значений ≥ 7, z и score можно считать. */
  ready: boolean;
}

/**
 * База по валидным значениям (хронологический порядок, старые → новые).
 * Берёт последние `RECOVERY_BASELINE_WINDOW` (60) значений; для HRV — ln-шкала.
 * Возвращает null, если валидных значений нет.
 */
export function computeMetricBaseline(
  metric: RecoveryMetric,
  values: readonly number[] | null | undefined,
): RecoveryBaseline | null {
  const valid: number[] = [];
  if (Array.isArray(values)) {
    for (const raw of values) {
      if (typeof raw !== 'number') continue;
      const v = metricValue(metric, raw);
      if (v !== null) valid.push(v);
    }
  }
  if (valid.length === 0) return null;
  const windowed = valid.slice(-RECOVERY_BASELINE_WINDOW);
  const center = median(windowed);
  const mad = median(windowed.map((v) => Math.abs(v - center)));
  const floor = RECOVERY_MAD_FLOORS[metric];
  const spread = Math.max(1.4826 * mad, floor);
  return {
    metric,
    n: windowed.length,
    center,
    mad,
    spread,
    floor,
    ready: windowed.length >= RECOVERY_BASELINE_MIN_VALUES,
  };
}

/** z-оценка значения против личной базы (null, если базы < 7 значений). */
export function metricZ(
  metric: RecoveryMetric,
  value: number | null | undefined,
  baseline: RecoveryBaseline | null | undefined,
): number | null {
  if (!baseline || !baseline.ready) return null;
  const raw = finiteOrNull(value);
  if (raw === null) return null;
  const v = metricValue(metric, raw);
  if (v === null) return null;
  if (!(baseline.spread > 0)) return null;
  return (v - baseline.center) / baseline.spread;
}

/* ── Dead zone и z → score ──────────────────────────────────────────────── */

/** Dead zone: z_eff = sign(z)·max(0, |z| − 0.5). */
export function deadZone(z: number): number {
  if (!Number.isFinite(z)) return 0;
  const out = Math.sign(z) * Math.max(0, Math.abs(z) - RECOVERY_DEAD_ZONE);
  return out === 0 ? 0 : out;
}

/** Сырой score (0–100, без округления): 100 / (1 + e^(−(1.19·z_eff + ln 4))). */
export function rawScoreFromZ(z: number): number {
  if (!Number.isFinite(z)) return 0;
  const zEff = deadZone(z);
  const raw = 100 / (1 + Math.exp(-(RECOVERY_SCORE_SLOPE * zEff + RECOVERY_SCORE_OFFSET)));
  return clamp(raw, 0, 100);
}

/**
 * Score 0–100 (целое) из z. Обычная ночь (z = 0) даёт 80, а не 100 — так задана
 * формула (100 / (1 + e^(−ln 4)) = 100 / 1.25 = 80).
 */
export function scoreFromZ(z: number): number {
  return Math.round(rawScoreFromZ(z));
}

/** Score метрики с учётом направления (выше-хуже инвертируется). */
export function metricScoreFromZ(metric: RecoveryMetric, z: number | null | undefined): number | null {
  const value = finiteOrNull(z);
  if (value === null) return null;
  return scoreFromZ(RECOVERY_METRIC_HIGHER_IS_WORSE[metric] ? -value : value);
}

/* ── Фазы обучения ──────────────────────────────────────────────────────── */

export type LearningPhase = 'insufficient' | 'stabilizing' | 'calibrating' | 'calibrated';

export const LEARNING_PHASE_LABEL_RU: Record<LearningPhase, string> = {
  insufficient: 'данных мало',
  stabilizing: 'стабилизация',
  calibrating: 'калибровка',
  calibrated: 'полная',
};

/** Фазы по числу ночей: 0–6 — мало данных, 7–13 — стабилизация, 14–27 — калибровка, 28+ — полная. */
export function learningPhase(nights: number): LearningPhase {
  if (!Number.isFinite(nights) || nights <= 6) return 'insufficient';
  if (nights <= 13) return 'stabilizing';
  if (nights <= 27) return 'calibrating';
  return 'calibrated';
}

export interface MetricEvaluation {
  metric: RecoveryMetric;
  value: number | null;
  baseline: RecoveryBaseline | null;
  /** Сырой z (положительный — значение выше обычного). */
  z: number | null;
  /** z после dead zone и разворота направления (используется в score). */
  zEffective: number | null;
  score: number | null;
  phase: LearningPhase;
  nights: number;
}

/** Полная оценка метрики: база по истории + z + score + фаза обучения. */
export function evaluateRecoveryMetric(
  metric: RecoveryMetric,
  todayValue: number | null | undefined,
  historyValues: readonly number[] | null | undefined,
): MetricEvaluation {
  const baseline = computeMetricBaseline(metric, historyValues);
  const nights = baseline?.n ?? 0;
  const phase = learningPhase(nights);
  const rawValue = finiteOrNull(todayValue);
  const z = rawValue === null ? null : metricZ(metric, rawValue, baseline);
  const directional = z === null ? null : RECOVERY_METRIC_HIGHER_IS_WORSE[metric] ? -z : z;
  const zEffective = directional === null ? null : deadZone(directional);
  const score = directional === null ? null : scoreFromZ(directional);
  return { metric, value: rawValue, baseline, z, zEffective, score, phase, nights };
}

/* ── Sleep balance: 14 дней, затухание 0.906, кэп ±2 ч ──────────────────── */

export interface SleepNight {
  date: string;
  hours: number;
}

export interface SleepBalanceResult {
  hasData: boolean;
  /** 0–100 (целое) или null без данных. */
  score: number | null;
  /** Число валидных ночей в 14-дневном окне. */
  nights: number;
  /** Средневзвешенное отклонение от цели, ч (минус — недосып, плюс — пересып). */
  weightedDeviationH: number;
  targetHours: number;
}

function isoDayNumber(iso: unknown): number | null {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const t = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(t)) return null;
  const check = new Date(t);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return Math.round(t / 86_400_000);
}

/** Разница календарных дней между ISO-датами (to − from), null при невалидной дате. */
export function daysBetweenIsoDates(fromIso: string, toIso: string): number | null {
  const from = isoDayNumber(fromIso);
  const to = isoDayNumber(toIso);
  if (from === null || to === null) return null;
  return to - from;
}

/**
 * Sleep balance: средневзвешенное отклонение сна от цели за 14 дней.
 * Вес ночи — 0.906^возраст (0 — последняя ночь), отклонение каждой ночи
 * зажимается в ±2 ч (кэп недосыпа/пересыпа). score = round(100·(1 − |dev| / 2)).
 * Опорная дата — `referenceDate`, иначе самая поздняя дата во входе.
 */
export function computeSleepBalance(
  nights: readonly SleepNight[] | null | undefined,
  options?: { targetHours?: number; referenceDate?: string },
): SleepBalanceResult {
  const rawTarget = finiteOrNull(options?.targetHours);
  const targetHours =
    rawTarget !== null && rawTarget > 0 && rawTarget <= 14 ? rawTarget : SLEEP_BALANCE_DEFAULT_TARGET_HOURS;
  const referenceDay = options?.referenceDate ? isoDayNumber(options.referenceDate) : null;

  const byDay = new Map<number, number>();
  if (Array.isArray(nights)) {
    for (const night of nights) {
      if (!night || typeof night !== 'object') continue;
      const day = isoDayNumber(night.date);
      const hours = Number(night.hours);
      if (day === null || !Number.isFinite(hours) || hours <= 0 || hours > 24) continue;
      byDay.set(day, hours);
    }
  }
  if (byDay.size === 0) {
    return { hasData: false, score: null, nights: 0, weightedDeviationH: 0, targetHours };
  }
  const refDay = referenceDay ?? Math.max(...byDay.keys());

  let weightSum = 0;
  let weighted = 0;
  let count = 0;
  for (const [day, hours] of byDay) {
    const age = refDay - day;
    if (age < 0 || age >= SLEEP_BALANCE_WINDOW_DAYS) continue;
    const weight = SLEEP_BALANCE_DECAY ** age;
    const deviation = clamp(hours - targetHours, -SLEEP_BALANCE_CAP_HOURS, SLEEP_BALANCE_CAP_HOURS);
    weightSum += weight;
    weighted += weight * deviation;
    count += 1;
  }
  if (count === 0 || weightSum <= 0) {
    return { hasData: false, score: null, nights: 0, weightedDeviationH: 0, targetHours };
  }
  const weightedDeviationH = weighted / weightSum;
  const raw = 100 * (1 - Math.min(1, Math.abs(weightedDeviationH) / SLEEP_BALANCE_CAP_HOURS));
  return {
    hasData: true,
    score: Math.round(clamp(raw, 0, 100)),
    nights: count,
    weightedDeviationH: Math.round(weightedDeviationH * 100) / 100,
    targetHours,
  };
}

/* ── SRI: Sleep Regularity Index по минутным стадиям ────────────────────── */

export type SleepStage = 'wake' | 'light' | 'deep' | 'rem';

export interface SriNight {
  date: string;
  /** Минутные стадии за сутки 12:00–12:00 (1440 слотов; null/undefined — нет данных). */
  minutes: readonly (SleepStage | null)[];
}

export type SriBand = 'irregular' | 'moderately_irregular' | 'regular' | 'highly_regular';

export const SRI_BAND_LABEL_RU: Record<SriBand, string> = {
  irregular: 'нерегулярный',
  moderately_irregular: 'умеренно нерегулярный',
  regular: 'регулярный',
  highly_regular: 'высоко регулярный',
};

/** Полосы UK Biobank / Windred 2024: <72, 72–78, 79–86, 87+. */
export function sriBand(sri: number): SriBand {
  if (!Number.isFinite(sri) || sri < 72) return 'irregular';
  if (sri < 79) return 'moderately_irregular';
  if (sri < 87) return 'regular';
  return 'highly_regular';
}

export interface SriResult {
  /** −100..100, целое. */
  sri: number;
  validPairs: number;
  validHours: number;
  nights: number;
  band: SriBand;
}

const VALID_STAGES: ReadonlySet<string> = new Set(['wake', 'light', 'deep', 'rem']);

function readStage(minutes: readonly (SleepStage | null)[], index: number): SleepStage | null {
  const raw: unknown = minutes[index];
  return typeof raw === 'string' && VALID_STAGES.has(raw) ? (raw as SleepStage) : null;
}

/**
 * SRI (Phillips 2017): −100 + 200 × (совпавшие минутные слоты / валидные пары).
 * Слоты 12:00–12:00 (1440 минут), последние 8 дней с минутными стадиями,
 * сравниваются все пары дней. Без минутных стадий или при < 120 ч валидных пар
 * возвращает null — честно «не считается».
 */
export function computeSri(nights: readonly SriNight[] | null | undefined): SriResult | null {
  if (!Array.isArray(nights)) return null;
  const byDate = new Map<string, readonly (SleepStage | null)[]>();
  for (const night of nights) {
    if (!night || typeof night !== 'object') continue;
    if (typeof night.date !== 'string' || !night.date.trim()) continue;
    if (!Array.isArray(night.minutes)) continue;
    let hasStage = false;
    for (let m = 0; m < SRI_SLOT_MINUTES && m < night.minutes.length; m += 1) {
      if (readStage(night.minutes, m) !== null) {
        hasStage = true;
        break;
      }
    }
    if (!hasStage) continue;
    byDate.set(night.date, night.minutes);
  }
  const ordered = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-SRI_WINDOW_DAYS)
    .map((entry) => entry[1]);
  if (ordered.length < 2) return null;

  let validPairs = 0;
  let matched = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      const a = ordered[i];
      const b = ordered[j];
      const limit = Math.min(SRI_SLOT_MINUTES, Math.max(a.length, b.length));
      for (let m = 0; m < SRI_SLOT_MINUTES && m < limit; m += 1) {
        const sa = readStage(a, m);
        if (sa === null) continue;
        const sb = readStage(b, m);
        if (sb === null) continue;
        validPairs += 1;
        if (sa === sb) matched += 1;
      }
    }
  }
  if (validPairs < SRI_MIN_PAIRS_HOURS * 60) return null;
  const raw = -100 + 200 * (matched / validPairs);
  const sri = Math.round(clamp(raw, -100, 100));
  return {
    sri,
    validPairs,
    validHours: Math.round((validPairs / 60) * 10) / 10,
    nights: ordered.length,
    band: sriBand(sri),
  };
}

/* ── Energy 0–100 (упрощённая wellness-эвристика) ───────────────────────── */

export const ENERGY_WEIGHTS = {
  sleep: 35,
  hrv: 30,
  rhr: 20,
  load: 15,
} as const;

export type EnergyPartKey = keyof typeof ENERGY_WEIGHTS;

export interface EnergyInput {
  /** Часы сна за прошлую ночь. */
  sleepHours?: number | null;
  /** Качество сна 1..5 (опционально, ±5 баллов к части сна). */
  sleepQuality?: number | null;
  /** z HRV (выше — лучше). */
  hrvZ?: number | null;
  /** z пульса покоя (выше — хуже). */
  rhrZ?: number | null;
  /** Вчерашняя нагрузка 0..100 (выше — тяжелее). */
  load?: number | null;
}

export interface EnergyResult {
  /** 0–100 или null без данных. */
  energy: number | null;
  status: 'ok' | 'no_data';
  note: string;
  parts: Record<EnergyPartKey, number | null>;
}

/** Оценка длительности сна 0–100: цель = 100, −20 за каждый час отклонения. */
export function sleepDurationScore(
  hours: number | null | undefined,
  targetHours: number = SLEEP_BALANCE_DEFAULT_TARGET_HOURS,
): number | null {
  const h = finiteOrNull(hours);
  if (h === null || h <= 0 || h > 24) return null;
  const t = finiteOrNull(targetHours);
  if (t === null || t <= 0) return null;
  return Math.round(clamp(100 - 20 * Math.abs(h - t), 0, 100));
}

/**
 * Energy (body battery) 0–100 — упрощённая эвристика по сну, HRV, пульсу покоя
 * и вчерашней нагрузке. Не является медицинской оценкой.
 */
export function computeEnergy(input: EnergyInput | null | undefined): EnergyResult {
  const parts: Record<EnergyPartKey, number | null> = { sleep: null, hrv: null, rhr: null, load: null };
  if (input && typeof input === 'object') {
    const duration = sleepDurationScore(input.sleepHours);
    if (duration !== null) {
      const quality = finiteOrNull(input.sleepQuality);
      const adjusted =
        quality !== null && quality >= 1 && quality <= 5 ? clamp(duration + (quality - 3) * 5, 0, 100) : duration;
      parts.sleep = Math.round(adjusted);
    }
    const hrvZ = finiteOrNull(input.hrvZ);
    if (hrvZ !== null) parts.hrv = scoreFromZ(hrvZ);
    const rhrZ = finiteOrNull(input.rhrZ);
    if (rhrZ !== null) parts.rhr = scoreFromZ(-rhrZ);
    const load = finiteOrNull(input.load);
    if (load !== null && load >= 0 && load <= 100) parts.load = Math.round(clamp(100 - load, 0, 100));
  }

  let weightSum = 0;
  let acc = 0;
  (Object.keys(ENERGY_WEIGHTS) as EnergyPartKey[]).forEach((key) => {
    const part = parts[key];
    if (part === null) return;
    const weight = ENERGY_WEIGHTS[key];
    weightSum += weight;
    acc += weight * part;
  });
  if (weightSum <= 0) {
    return { energy: null, status: 'no_data', note: WELLNESS_DISCLAIMER_RU, parts };
  }
  const energy = Math.round(clamp(acc / weightSum, 0, 100));
  return { energy, status: 'ok', note: WELLNESS_DISCLAIMER_RU, parts };
}
