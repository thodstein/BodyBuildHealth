/**
 * ss-hb-start-3d-4.ts — Гибрид старт, 4 недели (3 д/нед).
 * Вводный гибридный блок: power-классика, присед/жим стоя/тяга и стронг-ивенты
 * (лог, фермер 20м) в лёгком объёме 3x5, % 60→72%, без максимумов.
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

const MAIN = [0.6, 0.64, 0.68, 0.72];

function buildWeek(w: number): SSDaySpec[] {
  const m = MAIN[w - 1];
  return [
    day(
      'oly_day',
      'памп',
      ex('power_snatch', 'Рывок в полуприсед (техника)', 'olympic', 1.0, [s(m, 5, 3)]),
      ex('power_clean', 'Взятие в полуприсед (техника)', 'olympic', 1.0, [s(m, 5, 3)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.5, m - 0.08), 5, 3)]),
    ),
    day(
      'strength_day',
      'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(m, 5, 3)]),
      ex('ohp', 'Жим стоя', 'shoulders', 1.2, [s(m, 5, 3)]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.6, [s(0.35, 8, 3)], { base: 'deadlift', role: 'accessory' }),
    ),
    day(
      'event_day',
      'памп',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.76, m + 0.02), 5, 3)]),
      ex('log_press', 'Лог-жим (техника)', 'strongman', 1.0, [s(Math.max(0.55, m - 0.04), 5, 3)]),
      ex('farmers_walk_heavy', 'Фермер 20м (техника)', 'strongman', 1.0, [
        s(Math.max(0.6, m), 1, 3, { distanceM: 20, timeCapS: 60 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 4 }, (_, i) => buildWeek(i + 1));

export const SS_HB_START_3D_4: SSCycleTemplate = {
  meta: {
    id: 'ss-hb-start-3d-4',
    title: 'Гибрид старт — 4 недели (3 д/нед)',
    mode: 'hybrid',
    weeks: 4,
    sessionsPerWeek: 3,
    level: ['beginner'],
    period: 'base',
    equipment: ['barbell', 'log', 'farmers'],
    needsSpecialty: true,
    description:
      'Вводный гибрид: power-классика, присед/жим/тяга и ивенты (лог, фермер 20м) в объёме 3x5, % 60→72%, без максимумов. 3 д/нед.',
    howItWorks:
      'Каждая неделя = 3 дня: олимпийка-техника (power) / сила (присед+жим+тяга) / ивенты (тяга, лог, фермер). Прогрессия вшита.',
    conditions: ['Новичок в гибриде', '3 д/нед', 'Спец-снаряды (лог/фермер) или фолбэк', 'Без максимумов'],
    tags: ['hybrid', 'beginner', 'base', 'snatch', 'events', '3d'],
    phases: [
      { weekStart: 1, weekEnd: 2, phase: 'base', title: 'Вводная база 3x5, 60-64%' },
      { weekStart: 3, weekEnd: 4, phase: 'build', title: 'Закрепление 68-72%' },
    ],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
