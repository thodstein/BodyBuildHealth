/**
 * arm-weight-recalibration.engine.ts — ARM-R16: шаг «Реальные веса» —
 * перекалибровка workMaxByExercise по факту (вес × повторы / холд).
 *
 * Оценка e1RM — существующие helper'ы arm-load-quant (Epley ≤10 повторов, holdE1RM).
 * Без новых физиологических констант; результат — предложение с источником и откатом.
 */
import { armEpley1RM, holdE1RM } from './arm-load-quant.engine';

export interface ArmWeightFactRow {
  exerciseId: string;
  weightKg?: number;
  reps?: number;
  rir?: number;
  holdSec?: number;
  dateIso?: string;
}

export interface ArmWeightCalibrationResult {
  workMaxByExercise: Record<string, number>;
  applied: Array<{ exerciseId: string; previous?: number; next: number; source: 'reps' | 'hold'; note: string }>;
  skipped: Array<{ exerciseId: string; reason: string }>;
  rationale: string[];
}

export function recalibrateArmWeights(input: {
  workMaxByExercise?: Record<string, number>;
  facts: ArmWeightFactRow[];
  merge?: 'max' | 'replace';
}): ArmWeightCalibrationResult {
  const current = { ...(input.workMaxByExercise || {}) };
  const out: Record<string, number> = { ...current };
  const applied: ArmWeightCalibrationResult['applied'] = [];
  const skipped: ArmWeightCalibrationResult['skipped'] = [];
  const rationale: string[] = [];

  const facts = Array.isArray(input.facts) ? input.facts : [];
  // Группируем по упражнению; берём лучшую оценку среди фактов (детерминированно: max e1RM).
  const best = new Map<string, { e1rm: number; source: 'reps' | 'hold'; note: string }>();
  for (const row of facts) {
    if (!row || typeof row.exerciseId !== 'string' || !row.exerciseId) continue;
    const weight = Number(row.weightKg);
    if (!(weight > 0)) {
      skipped.push({ exerciseId: row.exerciseId, reason: 'нет веса' });
      continue;
    }
    let e1rm: number | null = null;
    let source: 'reps' | 'hold' = 'reps';
    let note = '';
    if (Number(row.holdSec) > 0) {
      e1rm = holdE1RM(weight, Number(row.holdSec));
      source = 'hold';
      note = `${weight} кг × ${row.holdSec} с → ${e1rm != null ? e1rm.toFixed(1) : '—'} кг (оценка)`;
    } else {
      const reps = Math.max(1, Math.min(10, Math.round(Number(row.reps || 1))));
      e1rm = armEpley1RM(weight, reps);
      source = 'reps';
      note = `${weight} кг × ${reps} повт. (RIR ${row.rir ?? '—'}) → ${e1rm != null ? e1rm.toFixed(1) : '—'} кг (Epley, оценка)`;
    }
    if (e1rm == null || !Number.isFinite(e1rm) || e1rm <= 0) {
      skipped.push({ exerciseId: row.exerciseId, reason: 'не удалось оценить e1RM' });
      continue;
    }
    const rounded = Math.round(e1rm * 2) / 2;
    const prevBest = best.get(row.exerciseId);
    if (!prevBest || rounded > prevBest.e1rm) best.set(row.exerciseId, { e1rm: rounded, source, note });
  }

  for (const [exerciseId, b] of Array.from(best.entries()).sort((a, b2) => a[0].localeCompare(b2[0]))) {
    const previous = current[exerciseId];
    const next = input.merge === 'replace' ? b.e1rm : Math.max(b.e1rm, Number(previous) || 0);
    out[exerciseId] = next;
    applied.push({ exerciseId, previous, next, source: b.source, note: b.note });
  }
  if (applied.length) {
    rationale.push(
      `Реальные веса: перекалибровано упражнений — ${applied.length} (источник: факт, оценка e1RM; не замер 1ПМ).`,
    );
  } else {
    rationale.push('Реальные веса: подходящих фактов нет — workMax не изменён.');
  }
  return { workMaxByExercise: out, applied, skipped, rationale };
}

/** Применение результата к копии входа (без мутации исходного). */
export function applyArmWeightCalibration<T extends { workMaxByExercise?: Record<string, number> }>(
  input: T,
  result: ArmWeightCalibrationResult,
): T {
  return { ...input, workMaxByExercise: { ...(input.workMaxByExercise || {}), ...result.workMaxByExercise } };
}
