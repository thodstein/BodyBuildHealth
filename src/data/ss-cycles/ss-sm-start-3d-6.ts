/**
 * ss-sm-start-3d-6.ts — Стронг старт-3, 6 недель (3 д/нед).
 * Короткий вводный блок: база со штангой (присед/жим/тяга 3x5 → 4x5, 60→74%)
 * + знакомство с ивентами (лог, фермер, мешок) без максимумов. Делод нед.4.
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

const MAIN = [0.6, 0.63, 0.66, 0.58, 0.7, 0.74];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const m = MAIN[w - 1];
  const deload = DELOAD.includes(w);
  const sets = deload ? 2 : w <= 3 ? 3 : 4;
  return [
    day(
      'squat_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(m, 5, sets)]),
      ex('front_squat', 'Фронтальный присед (техника)', 'legs', 1.0, [s(Math.max(0.5, m - 0.08), 5, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('plank', 'Планка (кор)', 'core', 0.3, [s(0, 30, deload ? 2 : 3)], { bodyweight: true, role: 'accessory' }),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('ohp', 'Жим стоя строго', 'shoulders', 1.2, [s(m, 5, sets)]),
      ex('log_press', 'Лог-жим (техника)', 'strongman', 1.0, [s(Math.max(0.55, m - 0.05), 5, deload ? 2 : 3)]),
      ex('push_press', 'Жимовой швунг', 'shoulders', 1.0, [s(Math.max(0.56, m - 0.08), 5, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.35, 12, 3)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.8, m + 0.02), 5, deload ? 2 : 3)]),
      ex('farmers_walk_heavy', 'Фермер 20м (техника)', 'strongman', 1.0, [
        s(Math.max(0.6, m), 1, deload ? 2 : 3, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('sandbag_load', 'Мешок — загрузка (техника)', 'legs', 0.9, [
        s(Math.max(0.58, m - 0.02), 2, deload ? 2 : 3, { timeCapS: 60 }),
      ]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.6, [s(0.35, 8, 3)], { base: 'deadlift', role: 'accessory' }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 6 }, (_, i) => buildWeek(i + 1));

export const SS_SM_START_3D_6: SSCycleTemplate = {
  meta: {
    id: 'ss-sm-start-3d-6',
    title: 'Стронг старт-3 — 6 недель (3 д/нед)',
    mode: 'strongman',
    weeks: 6,
    sessionsPerWeek: 3,
    level: ['beginner'],
    period: 'base',
    equipment: ['barbell', 'log', 'farmers'],
    needsSpecialty: true,
    description:
      'Короткий старт стронга: база со штангой 3x5 → 4x5 (60→74%) + знакомство с ивентами (лог, фермер 20м, мешок) без максимумов. Делод нед.4.',
    howItWorks:
      'Каждая неделя = 3 дня: присед / жим стоя+лог / тяга+ивенты. Объём 3x5 → 4x5, % лёгкие. Прогрессия вшита.',
    conditions: ['Новичок в стронге', '3 д/нед', 'Спец-снаряды (лог/фермер) или фолбэк', 'Без максимумов'],
    tags: ['strongman', 'beginner', 'base', 'log', 'farmers', '3d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Техника и база 3x5, делод нед.4' },
      { weekStart: 5, weekEnd: 6, phase: 'build', title: 'Объём 4x5, % до 74%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
