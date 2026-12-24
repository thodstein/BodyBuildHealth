/**
 * strength-sport-load-calc.engine.ts — офлайн-калькуляторы нагрузки для планировщика ТА/стронгмена.
 *
 * Состав: оценка 1ПМ по подходу (Epley 1985 / Brzycki 1993), таблица тренировочных процентов,
 * ступени разминки (делегирует в существующий warmupRampFor) и раскладка блинов (делегирует в
 * strength-sport-plates.engine: гриф 20/15 кг, замки 2×2.5 кг, диски IWF 25…0.5 кг).
 * Чистые функции без Date.now/Math.random/localStorage; вес округляется к шагу 0.5 кг.
 *
 * Важно: это ориентиры для планирования, не результат и не медицинская рекомендация.
 * Формулы 1ПМ — классические приближения; при >5 повторах точность падает (тем более при 10+).
 */

import { platesFor, type PlateLoadResult } from './strength-sport-plates.engine';
import { warmupRampFor, type WarmSet } from './strength-sport-warmup';

export type OneRmFormula = 'epley' | 'brzycki';

/** Стандартные грифы, которые использует калькулятор (IWF: 20 кг мужской, 15 кг женский; 7 кг — тех. гриф). */
export const CALC_BARS_KG = [20, 15, 7] as const;

/** Ступени таблицы процентов (от 100% вниз к лёгким). */
export const TRAINING_PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60, 50] as const;

/** Округление к 0.5 кг — минимальный практический шаг дисков/замков в зале. */
export function roundHalfKg(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 2) / 2;
}

/**
 * Оценка 1ПМ по рабочему подходу.
 * - reps = 1 → сам вес (обе формулы дают 1ПМ без поправки).
 * - репсы ограничены 1..15; вне диапазона/невалидный вес → null (не выдумываем число).
 */
export function estimateOneRepMax(weightKg: number, reps: number, formula: OneRmFormula = 'epley'): number | null {
  const weight = Number(weightKg);
  const r = Math.floor(Number(reps));
  if (!Number.isFinite(weight) || weight <= 0) return null;
  if (!Number.isFinite(r) || r < 1 || r > 15) return null;
  if (r === 1) return roundHalfKg(weight);
  const raw = formula === 'brzycki' ? (weight * 36) / (37 - r) : weight * (1 + r / 30);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return roundHalfKg(raw);
}

/** Вес для процента от 1ПМ (0.5 кг шаг); pct вне 1..150 → null. */
export function percentOfOneRm(oneRmKg: number, pct: number): number | null {
  const max = Number(oneRmKg);
  const p = Number(pct);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(p) || p <= 0 || p > 150) return null;
  return roundHalfKg((max * p) / 100);
}

export interface TrainingPercentRow {
  pct: number;
  kg: number | null;
}

export function trainingPercentTable(
  oneRmKg: number,
  percents: readonly number[] = TRAINING_PERCENTS,
): TrainingPercentRow[] {
  const max = Number(oneRmKg);
  if (!Number.isFinite(max) || max <= 0) return percents.map((pct) => ({ pct, kg: null }));
  return percents.map((pct) => ({ pct, kg: percentOfOneRm(max, pct) }));
}

export interface WarmupCalcStep extends WarmSet {
  /** Доля от рабочего веса, % (целое). */
  pctOfWorking: number;
  /** Раскладка дисков для этого веса (если вес ≥ бара; иначе null). */
  plates: PlateLoadResult | null;
}

export interface PlateOpts {
  sex?: 'male' | 'female' | string | null;
  barKg?: number;
  collars?: boolean;
  plates?: number[];
}

/** Ступени разминки до рабочего веса + блины на каждой ступени (единый warmupRampFor). */
export function warmupCalcSteps(
  workingKg: number,
  liftId?: string,
  level?: string,
  opts?: PlateOpts,
): WarmupCalcStep[] {
  const working = Number(workingKg);
  if (!Number.isFinite(working) || working <= 0) return [];
  const steps = warmupRampFor(working, liftId, level);
  return steps.map((s) => ({
    ...s,
    pctOfWorking: Math.round((s.weight / working) * 100),
    plates: s.weight >= 7 ? platesFor(s.weight, opts) : null,
  }));
}

/** Раскладка блинов для целевого веса (обёртка над platesFor для UI/тестов). */
export function plateBreakdown(targetKg: number, opts?: PlateOpts): PlateLoadResult {
  return platesFor(targetKg, opts);
}
