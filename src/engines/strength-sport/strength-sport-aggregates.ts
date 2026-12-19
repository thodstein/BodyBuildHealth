/**
 * strength-sport-aggregates.ts — единые пересчёты недельных/упражнениевых сумм.
 *
 * Нужны после любой мутации workSets (DUP, taper, финализация, правка сета):
 * ex.sets/weight/reps и week.totalSets/totalTonnage обязаны совпадать с workSets.
 *
 * Политика F-5 (event-сеты, см. strength-sport-event-units.engine.ts): силовой тоннаж
 * (week.totalTonnage, plannedTonnageForExerciseSS) считается только по обычным workSets;
 * event-сеты с конечными distanceM>0 / timeCapS>0 дают плановые сеты/слоты
 * (plannedSetsForExerciseSS), но 0 тоннажа. Event-логи журнала (actualDistanceM/actualTimeSec>0)
 * исключаются из фактического тоннажа в plan-history.
 */
import type { StrengthSportExercise, StrengthSportWeek } from './strength-sport.types';

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Плановое число сетов упражнения ТА/стронга: длина workSets-массива,
 * иначе конечное целое `sets` ≥ 0 (дробные/NaN/Infinity/отрицательные → 0).
 * Общая политика для recomputeWeekTotals, weekPlannedStats (buildWeekProgress)
 * и planned-агрегации log-progress.
 */
export function plannedSetsForExerciseSS(ex: unknown): number {
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return 0;
  const e = ex as { workSets?: unknown; sets?: unknown };
  if (Array.isArray(e.workSets)) return e.workSets.length;
  const n = finiteNum(e.sets);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * Плановый силовой тоннаж упражнения ТА/стронга: только валидные workSets
 * (конечные weight>0 и reps>0). Если workSets — массив (в т.ч. пустой `[]`),
 * тоннаж считается только по нему: пустой массив → 0 (та же семантика, что
 * plannedSetsForExerciseSS: 0 сетов ↔ 0 тоннажа).
 *
 * F-5: event-unit сет (конечные distanceM>0 или timeCapS>0) даёт сет/попытку, но не
 * силовой тоннаж — weight × reps не суммируется. Политика — strength-sport-event-units.engine.ts
 * (isEventWorkSet/plannedStrengthTonnageForExercise); проверка локальная, т.к. импорт event-units
 * создал бы цикл aggregates → event-units → plan-history → aggregates.
 *
 * Legacy-фолбэк sets*reps*weight — только когда workSets отсутствует/не массив (undefined/null);
 * если у самого упражнения конечные distanceM>0 или timeCapS>0, это event-упражнение → 0.
 */
export function plannedTonnageForExerciseSS(ex: unknown): number {
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return 0;
  const e = ex as {
    workSets?: unknown;
    sets?: unknown;
    reps?: unknown;
    weight?: unknown;
    distanceM?: unknown;
    timeCapS?: unknown;
  };
  if (Array.isArray(e.workSets)) {
    let tonnage = 0;
    for (const raw of e.workSets) {
      if (!raw || typeof raw !== 'object') continue;
      const s = raw as { weight?: unknown; reps?: unknown; distanceM?: unknown; timeCapS?: unknown };
      // F-5: event-unit сет (дистанция/время) не смешивается с силовым тоннажем.
      const d = finiteNum(s.distanceM);
      const t = finiteNum(s.timeCapS);
      if ((d !== null && d > 0) || (t !== null && t > 0)) continue;
      const w = finiteNum(s.weight);
      const r = finiteNum(s.reps);
      if (w !== null && r !== null && w > 0 && r > 0) tonnage += w * r;
    }
    return tonnage;
  }
  // workSets отсутствует/не массив — legacy-фолбэк по полям упражнения.
  const exDistance = finiteNum(e.distanceM);
  const exTimeCap = finiteNum(e.timeCapS);
  if ((exDistance !== null && exDistance > 0) || (exTimeCap !== null && exTimeCap > 0)) return 0;
  const setsRaw = finiteNum(e.sets);
  const sets = setsRaw !== null && Number.isInteger(setsRaw) && setsRaw > 0 ? setsRaw : 0;
  const reps = finiteNum(e.reps);
  const weight = finiteNum(e.weight);
  if (sets > 0 && reps !== null && reps > 0 && weight !== null && weight > 0) return sets * reps * weight;
  return 0;
}

export function recomputeWeekTotals(wk: StrengthSportWeek): void {
  if (!wk || typeof wk !== 'object') return;
  let sets = 0;
  let tonnage = 0;
  // Устойчивость к структурно битому плану (живая валидация проверяет его до пересчёта):
  // null/не-массивы в sessions/exercises/workSets и null-элементы пропускаются, а не бросают TypeError.
  // Единая политика planned sets/тоннажа — та же, что в buildWeekProgress и log-progress:
  // totalSets включает слоты event-упражнений (plannedSetsForExerciseSS), totalTonnage — только силовой.
  const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const exercises = Array.isArray(s.exercises) ? s.exercises : [];
    for (const e of exercises) {
      if (!e || typeof e !== 'object') continue;
      sets += plannedSetsForExerciseSS(e);
      tonnage += plannedTonnageForExerciseSS(e);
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
