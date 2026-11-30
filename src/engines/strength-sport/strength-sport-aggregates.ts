/**
 * strength-sport-aggregates.ts — единые пересчёты недельных/упражнениевых сумм.
 *
 * Нужны после любой мутации workSets (DUP, taper, финализация, правка сета):
 * ex.sets/weight/reps и week.totalSets/totalTonnage обязаны совпадать с workSets.
 */
import type { StrengthSportExercise, StrengthSportWeek } from './strength-sport.types';

export function recomputeWeekTotals(wk: StrengthSportWeek): void {
  let sets = 0;
  let tonnage = 0;
  for (const s of wk.sessions || []) {
    for (const e of s.exercises || []) {
      sets += Math.max(0, Number(e.sets) || 0);
      for (const ws of e.workSets || []) {
        const w = Number(ws.weight);
        const r = Number(ws.reps);
        if (Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0) tonnage += w * r;
      }
    }
  }
  wk.totalSets = sets;
  wk.totalTonnage = tonnage;
}

/** Синхронизировать агрегаты упражнения с фактическими workSets. */
export function syncExerciseFromSets(ex: StrengthSportExercise): void {
  const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
  if (!sets.length) return;
  ex.sets = sets.length;
  const weights = sets.map((s) => Number(s.weight)).filter((v) => Number.isFinite(v) && v > 0);
  if (weights.length) ex.weight = Math.max(...weights);
  const reps = sets.map((s) => Math.max(0, Math.round(Number(s.reps) || 0))).filter((v) => v > 0);
  if (reps.length) {
    const min = Math.min(...reps);
    const max = Math.max(...reps);
    ex.reps = min === max ? String(min) : `${min}-${max}`;
  }
  const rirs = sets.map((s) => Number(s.rir)).filter((v) => Number.isFinite(v));
  if (rirs.length) ex.rir = Math.min(...rirs);
}

export function recomputeAllWeekTotals(weeks: StrengthSportWeek[]): void {
  for (const wk of weeks || []) recomputeWeekTotals(wk);
}
