/**
 * arm-load-prescription.ts — ARM-R02: округление нагрузки до доступного шага и
 * оценка кг от workMax. Не создаёт новых физиологических констант.
 */
import type { ArmPlan } from './arm-types';

export function roundArmLoad(kg: number, increment = 0.5): number {
  const step = Number.isFinite(Number(increment)) && Number(increment) > 0 ? Number(increment) : 0.5;
  const n = Number(kg);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const rounded = Math.round(n / step) * step;
  return Math.round(rounded * 1000) / 1000;
}

export function estimateArmLoadFromWorkMax(workMax: number, pct: number, weekMult = 1, increment = 0.5): number {
  const w = Number(workMax);
  const p = Number(pct);
  const m = Number.isFinite(Number(weekMult)) ? Number(weekMult) : 1;
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(p) || p <= 0) return 0;
  return roundArmLoad(w * p * m, increment);
}

/** Округление всех рабочих весов плана до шага (0.5 кг по умолчанию — как в builder). */
export function applyArmLoadIncrementToPlan(plan: ArmPlan, increment?: number): ArmPlan {
  const step = Number(increment);
  if (!Number.isFinite(step) || step <= 0) return plan;
  let changed = 0;
  for (const wk of plan.weeks) {
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        for (const set of ex.workSets) {
          if (Number.isFinite(set.weight) && set.weight > 0) {
            const next = roundArmLoad(set.weight, step);
            if (next !== set.weight) {
              set.weight = next;
              changed++;
            }
          }
        }
      }
    }
  }
  if (changed > 0) {
    plan.rationale = [...(plan.rationale || []), `Нагрузка округлена до шага ${step} кг (изменено весов: ${changed}).`];
  }
  return plan;
}
