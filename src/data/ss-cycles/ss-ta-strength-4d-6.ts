/**
 * ss-ta-strength-4d-6.ts — ТА силовая волна, 6 недель (4 д/нед).
 * Силовой акцент для среднего уровня: присед/тяга/жим 5x5 → 3x3,
 * классика — только power-варианты в поддержку. Делод нед.4.
 * Источник не указан — методика приложения/открытый шаблон.
 */
import type { SSCycleTemplate, SSDaySpec, SSExerciseSpec, SSSetSpec } from './ss-types';

const s = (pct: number, reps: number, sets = 1, extra?: Partial<SSSetSpec>): SSSetSpec => ({
  pct,
  reps,
  sets,
  ...extra,
});
const ex = (
  id: string,
  name: string,
  group: string,
  _coef: number,
  sets: SSSetSpec[],
  extra?: Partial<SSExerciseSpec>,
): SSExerciseSpec => ({ id, name, group, sets, ...extra });
const day = (tag: SSDaySpec['tag'], character: SSDaySpec['character'], ...exercises: SSExerciseSpec[]): SSDaySpec => ({
  tag,
  character,
  exercises,
});

const SQUAT = [0.72, 0.75, 0.78, 0.68, 0.82, 0.86];
const DEAD = [0.76, 0.79, 0.82, 0.72, 0.86, 0.9];
const PRESS = [0.68, 0.7, 0.72, 0.64, 0.74, 0.78];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const sq = SQUAT[w - 1];
  const dl = DEAD[w - 1];
  const pr = PRESS[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 3 ? 5 : 3;
  const sets = deload ? 2 : w <= 3 ? 5 : 4;
  return [
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(sq, reps, sets)]),
      ex('front_squat', 'Фронтальный присед (объём)', 'legs', 1.0, [s(Math.max(0.5, sq - 0.1), 4, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('pause_squat', 'Присед с паузой', 'legs', 0.9, [s(Math.max(0.48, sq - 0.15), 3, 3)], { role: 'accessory' }),
    ),
    day(
      'deadlift_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(dl, reps, sets)]),
      ex('rdl', 'Румынская тяга', 'legs', 0.8, [s(Math.max(0.55, dl - 0.18), 6, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.6, [s(Math.max(0.38, dl - 0.35), 8, 3)], {
        base: 'deadlift',
        role: 'accessory',
      }),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('ohp', 'Жим стоя', 'shoulders', 1.4, [s(pr, reps, sets)]),
      ex('push_press', 'Жимовой швунг', 'shoulders', 1.0, [s(Math.min(0.85, pr + 0.05), 3, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('pin_press', 'Жим с пинов (локаут)', 'chest', 0.7, [s(0.62, 6, 3)], { base: 'bench', role: 'accessory' }),
    ),
    day(
      'oly_day',
      'памп',
      ex('power_snatch', 'Рывок в полуприсед (поддержка)', 'olympic', 1.0, [s(0.7, 2, deload ? 2 : 4)]),
      ex('power_clean', 'Взятие в полуприсед (поддержка)', 'olympic', 1.0, [s(0.7, 2, deload ? 2 : 4)]),
      ex('overhead_squat_v2', 'Присед оверхед (техника)', 'legs', 0.8, [s(Math.max(0.45, pr - 0.12), 3, 3)], {
        role: 'accessory',
      }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 6 }, (_, i) => buildWeek(i + 1));

export const SS_TA_STRENGTH_4D_6: SSCycleTemplate = {
  meta: {
    id: 'ss-ta-strength-4d-6',
    title: 'ТА силовая волна — 6 недель (4 д/нед)',
    mode: 'weightlifting',
    weeks: 6,
    sessionsPerWeek: 4,
    level: ['intermediate'],
    period: 'build',
    equipment: ['barbell'],
    description:
      'Силовой блок для среднего уровня: присед 5x5 → 4x3 (72→86%), тяга 5x5 → 4x3 (76→90%), жим 5x5 → 4x3 (68→78%). Классика — power-варианты. Делод нед.4.',
    howItWorks:
      'Каждая неделя = 4 дня: присед-сила / тяга-сила / жим-сила / классика-поддержка (power snatch/clean 70%). Объём 5x5 → 4x3, прогрессия вшита.',
    conditions: ['ПМ приседа/тяги/жима известны', '4 д/нед', 'База классики для поддержки', 'Делод нед.4'],
    tags: ['strength', 'squat', 'deadlift', 'press', 'build', '4d'],
    phases: [
      { weekStart: 1, weekEnd: 3, phase: 'base', title: 'Объём 5x5' },
      { weekStart: 4, weekEnd: 6, phase: 'build', title: 'Сила 4x3, делод нед.4' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
