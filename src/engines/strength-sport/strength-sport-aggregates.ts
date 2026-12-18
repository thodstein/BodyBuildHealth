/**
 * strength-sport-aggregates.ts — единые пересчёты недельных/упражнениевых сумм.
 *
 * Нужны после любой мутации workSets (DUP, taper, финализация, правка сета):
 * ex.sets/weight/reps и week.totalSets/totalTonnage обязаны совпадать с workSets.
 */
import type { StrengthSportExercise, StrengthSportWeek } from './strength-sport.types';

export function recomputeWeekTotals(wk: StrengthSportWeek): void {
  if (!wk || typeof wk !== 'object') return;
  let sets = 0;
  let tonnage = 0;
  // Устойчивость к структурно битому плану (живая валидация проверяет его до пересчёта):
  // null/не-массивы в sessions/exercises/workSets и null-элементы пропускаются, а не бросают TypeError.
  const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const exercises = Array.isArray(s.exercises) ? s.exercises : [];
    for (const e of exercises) {
      if (!e || typeof e !== 'object') continue;
      sets += Math.max(0, Number(e.sets) || 0);
      const workSets = Array.isArray(e.workSets) ? e.workSets : [];
      for (const ws of workSets) {
        if (!ws || typeof ws !== 'object') continue;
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

/**
 * Пересчитать pct сетов из фактического веса и ПМ недели.
 *
 * Нужно после любой мутации веса (тейпер, делод, DUP, инъекция): вес срезан,
 * а pct оставался исходным — UI/печать/INOL показывали «90%» на 50-килограммовом
 * сете. baseOf возвращает ПМ движения ДЛЯ ЭТОЙ недели (с прогрессией), 0 —
 * упражнение без внешнего веса.
 */
export function refreshPctFromWeights(
  weeks: StrengthSportWeek[],
  baseOf: (ex: StrengthSportExercise, week: StrengthSportWeek) => number,
): void {
  for (const wk of weeks || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const base = Number(baseOf(ex, wk));
        if (!(base > 0)) continue;
        ex.workSets = (ex.workSets || []).map((ws) => {
          const w = Number(ws.weight);
          if (!(w > 0)) return ws;
          const pct = Math.round((w / base) * 1000) / 10;
          return pct === ws.pct ? ws : { ...ws, pct };
        });
      }
    }
  }
}
