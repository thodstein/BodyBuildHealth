/**
 * strength-sport-ta-inol.engine.ts — INOL-аудит соревновательной нагрузки ТА.
 *
 * INOL = reps / (100 − intensity%). Для сессии считаем отдельно Comp
 * (рывок + толчок, общий бюджет) и STR (приседы/тяги/жимы). Источник формулы и
 * диапазонов: Hristov 2005 (INOL), Prilepin 1974 / Siff 2003; практическая
 * сводка и phase-targets — OlyLiftPlan «INOL Load Scoring» (2026).
 *
 * Это ориентир тренера, не медицинская норма: диапазоны — эвристика, не допуск.
 */

import type { StrengthSportPlan, StrengthSportSet } from './strength-sport.types';
import { isBodyweightExerciseSS } from './strength-sport-load-model';

const COMP_SNATCH = new Set([
  'snatch',
  'hang_snatch',
  'power_snatch',
  'muscle_snatch',
  'deficit_snatch',
  'block_snatch',
  'pause_snatch',
  'high_hang_snatch',
  'snatch_balance',
]);
const COMP_CJ = new Set([
  'clean_and_jerk',
  'hang_clean',
  'power_clean',
  'muscle_clean',
  'deficit_clean',
  'block_clean',
  'low_block_clean',
  'pause_clean',
  'push_jerk',
  'split_jerk',
  'pause_jerk',
  'behind_neck_jerk',
]);
const STRENGTH_IDS = new Set([
  'back_squat',
  'front_squat',
  'front_squat_clean_grip',
  'squat',
  'pause_squat',
  'tempo_squat',
  'overhead_squat_v2',
  'snatch_pull',
  'clean_pull',
  'pause_pull',
  'deficit_pull',
  'rdl',
  'deadlift',
  'sumo_dl',
  'ohp',
  'push_press',
  'bench_bar',
  'log_press',
  'axle_press',
]);

export interface StrengthSportInolSession {
  week: number;
  day: number;
  sessionTag: string;
  compInol: number;
  strengthInol: number;
  compReps: number;
  warnings: string[];
}

export interface StrengthSportInolWeek {
  week: number;
  phase: string;
  compInol: number;
  target: [number, number] | null;
  status: 'low' | 'ok' | 'high' | 'no-target';
  sessions: StrengthSportInolSession[];
}

export interface StrengthSportInolAudit {
  weeks: StrengthSportInolWeek[];
  note: string;
  source: string;
}

export const INOL_SOURCE =
  'INOL = reps/(100−intensity%) — Hristov 2005; Prilepin 1974 / Siff 2003; phase-targets — OlyLiftPlan «INOL Load Scoring» 2026 (эвристика, не мед. норма)';

const PHASE_TARGET: Record<string, [number, number]> = {
  accumulation: [2.0, 3.0],
  base: [2.0, 3.0],
  intensification: [1.5, 2.5],
  build: [1.5, 2.5],
  integration: [1.5, 2.5],
  peaking: [0.8, 1.5],
  peak: [0.8, 1.5],
  test: [0.8, 1.5],
  deload: [0.4, 0.8],
  taper: [0.4, 0.8],
  transition: [0.4, 0.8],
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pctOf(ws: StrengthSportSet): number | null {
  const raw = num((ws as any)?.pct);
  if (raw > 0) return raw <= 1.2 ? raw * 100 : raw;
  return null;
}

function inolOf(ws: StrengthSportSet): number {
  const pct = pctOf(ws);
  const reps = num((ws as any)?.reps);
  if (pct == null || pct <= 0 || pct >= 100 || reps <= 0) return 0;
  return reps / (100 - pct);
}

export function auditInol(plan: Pick<StrengthSportPlan, 'weeksData'>): StrengthSportInolAudit {
  const weeks: StrengthSportInolWeek[] = [];
  for (const wk of plan.weeksData || []) {
    const sessions: StrengthSportInolSession[] = [];
    let weekComp = 0;
    for (const sess of wk.sessions || []) {
      let comp = 0;
      let strength = 0;
      let compReps = 0;
      const warnings: string[] = [];
      for (const ex of sess.exercises || []) {
        const id = String(ex.id || '').toLowerCase();
        // bodyweight (метаданные каталога) не даёт %1RM — INOL считает только внешний вес.
        if (isBodyweightExerciseSS(id)) continue;
        const isComp = COMP_SNATCH.has(id) || COMP_CJ.has(id);
        const isStrength = STRENGTH_IDS.has(id);
        if (!isComp && !isStrength) continue;
        for (const ws of ex.workSets || []) {
          if (!(num((ws as any)?.weight) > 0) || !(num((ws as any)?.reps) > 0)) continue;
          const pct = pctOf(ws);
          if (pct == null || pct >= 100) continue;
          const v = inolOf(ws);
          if (isComp) {
            comp += v;
            compReps += Math.max(0, num((ws as any)?.reps));
          } else {
            strength += v;
          }
        }
      }
      if (comp > 1.0)
        warnings.push(
          `Comp INOL ${comp.toFixed(2)} > 1.0 — тяжёлая сессия; для peaking/taper проверь объём (OlyLiftPlan).`,
        );
      if (comp > 2.0)
        warnings.push(`Comp INOL ${comp.toFixed(2)} > 2.0 — very hard, нужна полная восстановительная пауза.`);
      if (comp > 3.0) warnings.push(`Comp INOL ${comp.toFixed(2)} > 3.0 — overreach risk, пересмотри сессию.`);
      weekComp += comp;
      sessions.push({
        week: wk.week,
        day: sess.day,
        sessionTag: sess.sessionTag,
        compInol: Math.round(comp * 100) / 100,
        strengthInol: Math.round(strength * 100) / 100,
        compReps,
        warnings,
      });
    }
    const target = PHASE_TARGET[String(wk.phase || '')] || null;
    const status: StrengthSportInolWeek['status'] = !target
      ? 'no-target'
      : weekComp < target[0]
        ? 'low'
        : weekComp > target[1]
          ? 'high'
          : 'ok';
    weeks.push({
      week: wk.week,
      phase: String(wk.phase || ''),
      compInol: Math.round(weekComp * 100) / 100,
      target,
      status,
      sessions,
    });
  }
  return {
    weeks,
    note: 'Comp = рывок + толчок (общий бюджет), STR = приседы/тяги/жимы. Диапазоны — ориентир по фазе, не медицинская норма.',
    source: INOL_SOURCE,
  };
}
