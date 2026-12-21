/**
 * ss-ta-tech-start-4.ts — ТА старт техники, 4 недели (3 д/нед).
 * Вводный блок для новичка: позиционная техника рывка и взятия, присед 5x5,
 * тяги 3x3. Классика 50→68%, без максимумов и проходок.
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

const TECH = [0.5, 0.56, 0.6, 0.66];
const SQUAT = [0.58, 0.62, 0.66, 0.7];

function buildWeek(w: number): SSDaySpec[] {
  const t = TECH[w - 1];
  const sq = SQUAT[w - 1];
  return [
    day(
      'technique_day',
      'памп',
      ex('hang_snatch', 'Рывок с виса (техника)', 'olympic', 1.0, [s(t, 3, 4)]),
      ex('high_hang_snatch', 'Рывок с высокого виса', 'olympic', 0.9, [s(Math.max(0.42, t - 0.05), 3, 3)], {
        role: 'accessory',
      }),
      ex('muscle_snatch', 'Рывок силой рук', 'olympic', 0.6, [s(Math.max(0.38, t - 0.12), 3, 3)], {
        role: 'accessory',
      }),
      ex('snatch_balance', 'Рывковый баланс', 'olympic', 0.7, [s(Math.max(0.4, t - 0.1), 3, 3)], { role: 'accessory' }),
    ),
    day(
      'technique_day',
      'памп',
      ex('hang_clean', 'Взятие с виса (техника)', 'olympic', 1.0, [s(t, 3, 4)]),
      ex('power_clean', 'Взятие в полуприсед', 'olympic', 0.9, [s(Math.max(0.42, t - 0.05), 3, 3)], {
        role: 'accessory',
      }),
      ex('push_press', 'Жимовой швунг (техника)', 'shoulders', 0.7, [s(0.52, 5, 3)], { role: 'accessory' }),
      ex('jerk_dip', 'Полуприсед толчковый', 'olympic', 0.6, [s(0.55, 5, 3)], { role: 'accessory' }),
    ),
    day(
      'strength_day',
      'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(sq, 5, 4)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.48, sq - 0.12), 5, 3)], { role: 'accessory' }),
      ex('snatch_pull', 'Рывковая тяга (техника)', 'olympic', 1.0, [s(Math.min(0.78, t + 0.14), 3, 3)]),
      ex('clean_pull', 'Толчковая тяга (техника)', 'olympic', 1.0, [s(Math.min(0.78, t + 0.14), 3, 3)], {
        role: 'accessory',
      }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 4 }, (_, i) => buildWeek(i + 1));

export const SS_TA_TECH_START_4: SSCycleTemplate = {
  meta: {
    id: 'ss-ta-tech-start-4',
    title: 'ТА старт техники — 4 недели (3 д/нед)',
    mode: 'weightlifting',
    weeks: 4,
    sessionsPerWeek: 3,
    level: ['beginner'],
    period: 'base',
    equipment: ['barbell'],
    description:
      'Вводный 4-недельный блок для новичка: позиционная техника рывка и взятия, присед 5x5, тяги 3x3. Классика 50→68%, без максимумов. 3 д/нед.',
    howItWorks:
      'Каждая неделя = 3 дня: рывок-техника / взятие-техника / сила (присед + тяги). Прогрессия вшита лестницей; техника важнее веса.',
    conditions: ['Новичок в ТА или возврат после паузы', '3 д/нед', 'Штанга и стойка', 'Без максимумов'],
    tags: ['beginner', 'technique', 'snatch', 'clean-jerk', 'squat', 'base'],
    phases: [
      { weekStart: 1, weekEnd: 2, phase: 'base', title: 'Вводная техника 50-56%' },
      { weekStart: 3, weekEnd: 4, phase: 'build', title: 'Закрепление 60-68%, присед растёт' },
    ],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
