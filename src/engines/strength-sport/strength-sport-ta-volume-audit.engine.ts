/**
 * strength-sport-ta-volume-audit.engine.ts — объём и интенсивность ТА по неделям.
 *
 * Зачем: тоннаж и «сеты» не показывают, сколько атлет реально делает рывка/толчка
 * и какая доля работы идёт на 90%+. Haff 2011 (PMID 21116196) описывает high/low
 * недели как ≥200 / ≤100 сетов; для планов приложения это относительные ориентиры,
 * поэтому high/low считаются от среднего самого плана. Классика считается повторами,
 * присед/тяги — сетами.
 */

import { basePmFor } from './strength-sport-pool.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportVolumeAudit,
  StrengthSportVolumeWeek,
  StrengthSportWorkMax,
} from './strength-sport.types';

const SNATCH_IDS = new Set([
  'snatch',
  'hang_snatch',
  'power_snatch',
  'muscle_snatch',
  'deficit_snatch',
  'block_snatch',
  'pause_snatch',
  'high_hang_snatch',
]);
const CLEAN_IDS = new Set([
  'clean_and_jerk',
  'hang_clean',
  'power_clean',
  'muscle_clean',
  'deficit_clean',
  'block_clean',
  'low_block_clean',
  'pause_clean',
]);
const JERK_IDS = new Set([
  'clean_and_jerk',
  'push_jerk',
  'split_jerk',
  'pause_jerk',
  'jerk_dip',
  'jerk_recovery',
  'behind_neck_jerk',
  'push_press',
]);
const SQUAT_IDS = new Set([
  'back_squat',
  'front_squat',
  'front_squat_clean_grip',
  'squat',
  'pause_squat',
  'tempo_squat',
  'overhead_squat_v2',
]);
const PULL_IDS = new Set(['snatch_pull', 'clean_pull', 'pause_pull', 'deficit_pull', 'rdl', 'deadlift', 'sumo_dl']);

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function exerciseReps(ex: StrengthSportExercise): number {
  const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
  if (sets.length > 0) {
    return sets.reduce((a, s) => a + Math.max(0, num((s as StrengthSportSet)?.reps)), 0);
  }
  const perSet = Math.max(0, num(String(ex.reps ?? '').match(/\d+/)?.[0]));
  return perSet * Math.max(0, num(ex.sets));
}

function setPct(ex: StrengthSportExercise, ws: StrengthSportSet, wm: StrengthSportWorkMax): number | null {
  // Конечный ws.pct — приоритетный источник: builder/цикл/инъекция уже пересчитали
  // его с variant-фактором и недельной прогрессией (а для инъекций — от своей базы).
  // Fallback — прежний расчёт от веса и basePmFor для legacy-сетов без pct.
  const raw = num((ws as StrengthSportSet)?.pct);
  if (raw > 0) {
    const pct = raw <= 1.2 ? raw * 100 : raw;
    return Math.round(pct * 100) / 100;
  }
  const weight = num((ws as StrengthSportSet)?.weight);
  const base = basePmFor(ex.id, wm);
  if (weight > 0 && base > 0) {
    return Math.round(((100 * weight) / base) * 100) / 100;
  }
  return null;
}

function auditWeek(wk: StrengthSportPlan['weeksData'][number], wm: StrengthSportWorkMax): StrengthSportVolumeWeek {
  let snatchReps = 0;
  let cleanReps = 0;
  let jerkReps = 0;
  let squatSets = 0;
  let pullSets = 0;
  let totalSets = 0;
  let pctReps = 0;
  let pctWeighted = 0;
  let pct70_80 = 0;
  let pct80_90 = 0;
  let pct90plus = 0;
  let exposures90 = 0;

  for (const sess of Array.isArray(wk.sessions) ? wk.sessions : []) {
    for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
      const reps = exerciseReps(ex);
      totalSets += Math.max(0, num(ex.sets));
      if (SNATCH_IDS.has(ex.id)) snatchReps += reps;
      if (CLEAN_IDS.has(ex.id)) cleanReps += reps;
      if (JERK_IDS.has(ex.id)) jerkReps += reps;
      if (SQUAT_IDS.has(ex.id)) squatSets += Math.max(0, num(ex.sets));
      if (PULL_IDS.has(ex.id)) pullSets += Math.max(0, num(ex.sets));

      const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
      for (const ws of sets) {
        const pct = setPct(ex, ws, wm);
        if (pct == null) continue;
        const r = Math.max(0, num(ws?.reps));
        pctReps += r;
        pctWeighted += pct * r;
        if (pct >= 90) {
          pct90plus += r;
          exposures90 += 1;
        } else if (pct >= 80) {
          pct80_90 += r;
        } else if (pct >= 70) {
          pct70_80 += r;
        }
      }
    }
  }

  return {
    week: num(wk.week),
    phase: String(wk.phase ?? ''),
    deload: !!wk.deload,
    snatchReps,
    cleanReps,
    jerkReps,
    squatSets,
    pullSets,
    totalSets,
    avgPct: pctReps > 0 ? Math.round((pctWeighted / pctReps) * 10) / 10 : null,
    pct70_80,
    pct80_90,
    pct90plus,
    exposures90,
  };
}

export function auditVolumeAndIntensity(plan: StrengthSportPlan): StrengthSportVolumeAudit {
  const weeksData = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const wm = plan?.workMax ?? {};
  const weeks = weeksData.map((wk) => auditWeek(wk, wm));

  // Делод не участвует ни в среднем, ни в high/low: иначе каждая разгрузка была бы «low».
  const workWeeks = weeks.filter((w) => !w.deload);
  const mean = workWeeks.length ? workWeeks.reduce((a, w) => a + w.totalSets, 0) / workWeeks.length : 0;
  const highWeeks = mean > 0 ? workWeeks.filter((w) => w.totalSets > mean * 1.15).map((w) => w.week) : [];
  const lowWeeks = mean > 0 ? workWeeks.filter((w) => w.totalSets < mean * 0.85).map((w) => w.week) : [];

  return {
    weeks,
    highWeeks,
    lowWeeks,
    note: 'относительные high/low, не абсолютные пороги Haff 2011; классика считается повторами.',
  };
}
