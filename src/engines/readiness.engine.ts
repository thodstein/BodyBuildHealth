import { ReadinessInput, ReadinessScores } from '../core/types';

export function calcReadiness(i: ReadinessInput): ReadinessScores {
  const sleepH = Math.min(i.sleepHours, 9);
  const durScore = (sleepH / 8) * 40;

  const q = Math.min(10, Math.max(1, i.sleepQuality));
  const qualScore = (q / 10) * 30;

  const awak = Math.min(i.nightAwakenings, 10);
  const contScore = Math.max(0, 20 - awak * 4);

  let chronoScore = 10;
  if (i.chronotype === 'lark' && i.bedtime && i.bedtime > '23:00') chronoScore = 5;
  if (i.chronotype === 'owl' && i.wakeTime && i.wakeTime < '07:00') chronoScore = 5;

  const sleepScore = durScore + qualScore + contScore + chronoScore;

  const hrv = Math.max(0.5, Math.min(1.5, i.hrvRatio));
  let rec = sleepScore * 0.4 + hrv * 100 * 0.3 - i.doms * 2 - i.stress;
  if (i.doms > 8) rec *= 0.9;
  rec = Math.max(0, Math.min(100, rec));

  const cal = Math.min(1, Math.max(0.5, i.calRatio));
  const pro = Math.min(1, i.proteinRatio);
  const wat = Math.min(1, i.waterRatio);
  const fib = Math.min(1, i.fiberRatio);
  const nut = (cal * 0.3 + pro * 0.25 + wat * 0.2 + fib * 0.15 + (i.omega3Flag ? 0.1 : 0)) * 100;

  let prod = 1;
  (Object.values(i.riskCoverageMap || {}) as number[]).forEach((c) => (prod *= 1 - Math.max(0, Math.min(1, c))));
  const sup = Math.max(0, Math.min(100, 100 * (1 - prod)));

  const tl = Math.min(1, Math.max(0, i.trainingLoadRatio));
  const sf = Math.min(1, Math.max(0, i.subjFatigue / 10));
  const hr = Math.min(1, Math.max(0, i.hrIncrease));
  let fat = Math.max(0, Math.min(100, (tl * 0.5 + sf * 0.3 + hr * 0.2) * 100));

  // Mix quality modifier: хороший микс → +восстановление, −усталость
  if (i.mixQualityScore !== undefined) {
    if (i.mixQualityScore > 80) {
      rec = Math.min(100, rec + 3);
      fat = Math.max(0, fat - 3);
    } else if (i.mixQualityScore > 0 && i.mixQualityScore < 40) {
      rec = Math.max(0, rec - 3);
      fat = Math.min(100, fat + 3);
    }
  }

  let cons = false,
    reason = '';
  if (rec < 40) {
    cons = true;
    reason = 'Восстановление < 40';
  } else if (fat > 70) {
    cons = true;
    reason = 'Усталость > 70';
  } else if (nut < 50) {
    cons = true;
    reason = 'Питание < 50';
  }

  return {
    recovery: Math.round(rec),
    nutrition: Math.round(nut),
    support: Math.round(sup),
    fatigue: Math.round(fat),
    sleep: Math.round(sleepScore),
    isConservative: cons,
    conservativeReason: reason,
  };
}

/* ───────────────────────── Readiness v2 (D-06) ─────────────────────────
 *
 * Персональная готовность 0–100 по сигналам, уже переведённым в score 0–100
 * против личной базы (recovery-baseline.engine.ts: z → score).
 * Веса: HRV 30 / пульс покоя 22 / сон 16 / sleep balance 12 / температура 6 /
 * дыхание 4 / нагрузка 4 / SpO2 3 — нормируются по доступным сигналам
 * (сумма весов 97, поэтому нормализация обязательна).
 * Red-flag: любой доступный сигнал ниже 40 ограничивает итог значением ≤ 30
 * (min(score, 30)); статус Alert при итоге ≤ 54.
 * Wellness-эвристика для самонаблюдения, не диагноз.
 * Источник модели: docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md §12.1 (unstrap).
 */

export type ReadinessV2SignalKey = 'hrv' | 'rhr' | 'sleep' | 'sleepBalance' | 'temp' | 'respiration' | 'load' | 'spo2';

export const READINESS_V2_WEIGHTS: Record<ReadinessV2SignalKey, number> = {
  hrv: 30,
  rhr: 22,
  sleep: 16,
  sleepBalance: 12,
  temp: 6,
  respiration: 4,
  load: 4,
  spo2: 3,
};

export const READINESS_V2_SIGNAL_LABEL_RU: Record<ReadinessV2SignalKey, string> = {
  hrv: 'HRV',
  rhr: 'Пульс покоя',
  sleep: 'Сон',
  sleepBalance: 'Sleep balance',
  temp: 'Температура',
  respiration: 'Дыхание',
  load: 'Нагрузка',
  spo2: 'SpO2',
};

export const READINESS_V2_RED_FLAG_THRESHOLD = 40;
export const READINESS_V2_RED_FLAG_CAP = 30;
export const READINESS_V2_ALERT_THRESHOLD = 54;

export type ReadinessV2Status = 'ok' | 'alert' | 'insufficient';

export interface ReadinessV2Input {
  hrv?: number | null;
  rhr?: number | null;
  sleep?: number | null;
  sleepBalance?: number | null;
  temp?: number | null;
  respiration?: number | null;
  load?: number | null;
  spo2?: number | null;
}

export interface ReadinessV2Result {
  /** Итог 0–100 или null, если нет ни одного доступного сигнала. */
  score: number | null;
  status: ReadinessV2Status;
  alert: boolean;
  redFlag: boolean;
  redFlagSignals: ReadinessV2SignalKey[];
  usedSignals: ReadinessV2SignalKey[];
  /** Доля доступного веса от общего (0..1). */
  coverage: number;
  /** true — сработал red-flag cap (итог ограничен 30). */
  capped: boolean;
}

const READINESS_V2_KEYS: readonly ReadinessV2SignalKey[] = [
  'hrv',
  'rhr',
  'sleep',
  'sleepBalance',
  'temp',
  'respiration',
  'load',
  'spo2',
];

const TOTAL_READINESS_V2_WEIGHT = READINESS_V2_KEYS.reduce((sum, key) => sum + READINESS_V2_WEIGHTS[key], 0);

function clampSignal(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, v));
}

/**
 * Readiness v2: взвешенный итог доступных сигналов 0–100 + red-flag cap 30 + Alert ≤ 54.
 * Не меняет существующую `calcReadiness` — отдельная функция для персональной базы.
 */
export function computeReadinessV2(input: ReadinessV2Input | null | undefined): ReadinessV2Result {
  const usedSignals: ReadinessV2SignalKey[] = [];
  const redFlagSignals: ReadinessV2SignalKey[] = [];
  let weightSum = 0;
  let acc = 0;
  if (input && typeof input === 'object') {
    for (const key of READINESS_V2_KEYS) {
      const score = clampSignal((input as Record<string, unknown>)[key]);
      if (score === null) continue;
      usedSignals.push(key);
      const weight = READINESS_V2_WEIGHTS[key];
      weightSum += weight;
      acc += weight * score;
      if (score < READINESS_V2_RED_FLAG_THRESHOLD) redFlagSignals.push(key);
    }
  }
  if (weightSum <= 0) {
    return {
      score: null,
      status: 'insufficient',
      alert: false,
      redFlag: false,
      redFlagSignals: [],
      usedSignals: [],
      coverage: 0,
      capped: false,
    };
  }
  const weighted = Math.round(Math.max(0, Math.min(100, acc / weightSum)));
  const redFlag = redFlagSignals.length > 0;
  const score = redFlag ? Math.min(weighted, READINESS_V2_RED_FLAG_CAP) : weighted;
  const alert = score <= READINESS_V2_ALERT_THRESHOLD;
  return {
    score,
    status: alert ? 'alert' : 'ok',
    alert,
    redFlag,
    redFlagSignals,
    usedSignals,
    coverage: Math.round((weightSum / TOTAL_READINESS_V2_WEIGHT) * 1000) / 1000,
    capped: redFlag,
  };
}
