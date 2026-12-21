/**
 * ss-ta-masters-3d-8.ts — ТА Masters 40+, 8 недель (3 д/нед).
 * Щадящий 3-дневный блок: классика с блоков/виса и паузы, без максимумов,
 * 3 подхода 3→2 повтора, % 66→82%. Делод нед.4.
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

const CLASSIC = [0.66, 0.68, 0.7, 0.62, 0.73, 0.75, 0.78, 0.82];
const SQUAT = [0.68, 0.7, 0.72, 0.64, 0.75, 0.77, 0.8, 0.84];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const c = CLASSIC[w - 1];
  const sq = SQUAT[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 4 ? 3 : 2;
  const sets = deload ? 2 : 3;
  return [
    day(
      'snatch_day',
      deload ? 'лёг' : 'тяж',
      ex('block_snatch', 'Рывок с блоков (выше колен)', 'olympic', 1.2, [s(c, reps, sets)]),
      ex('hang_snatch', 'Рывок с виса', 'olympic', 1.0, [s(Math.max(0.58, c - 0.06), 3, 3)], { role: 'accessory' }),
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(sq, 4, deload ? 2 : 3)]),
    ),
    day(
      'clean_day',
      deload ? 'лёг' : 'тяж',
      ex('block_clean', 'Взятие с блоков', 'olympic', 1.2, [s(c, reps, sets)]),
      ex('power_clean', 'Взятие в полуприсед', 'olympic', 1.0, [s(Math.max(0.58, c - 0.06), 3, 3)], {
        role: 'accessory',
      }),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.56, sq - 0.12), 4, deload ? 2 : 3)]),
      ex('push_press', 'Жимовой швунг', 'shoulders', 0.8, [s(Math.min(0.82, c + 0.04), 4, 3)], { role: 'accessory' }),
    ),
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой (сила)', 'legs', 1.2, [s(sq, 4, deload ? 2 : 3)]),
      ex('pause_squat', 'Присед с паузой (контроль)', 'legs', 0.9, [s(Math.max(0.52, sq - 0.15), 3, 3)], {
        role: 'accessory',
      }),
      ex('snatch_pull', 'Рывковая тяга (умеренно)', 'olympic', 1.0, [s(Math.min(0.82, sq - 0.02), 3, deload ? 1 : 3)], {
        role: 'accessory',
      }),
      ex('clean_pull', 'Толчковая тяга (умеренно)', 'olympic', 1.0, [s(Math.min(0.82, sq - 0.04), 3, deload ? 1 : 3)], {
        role: 'accessory',
      }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 8 }, (_, i) => buildWeek(i + 1));

export const SS_TA_MASTERS_3D_8: SSCycleTemplate = {
  meta: {
    id: 'ss-ta-masters-3d-8',
    title: 'ТА Masters 40+ (3 д/нед) — 8 недель',
    mode: 'weightlifting',
    weeks: 8,
    sessionsPerWeek: 3,
    level: ['beginner', 'intermediate', 'advanced'],
    period: 'base',
    equipment: ['barbell'],
    description:
      'Щадящий блок 40+ на 3 дня в неделю: классика с блоков/виса 66→82%, присед 68→84%, объём 3 подхода, без максимумов. Делод нед.4.',
    howItWorks:
      'Каждая неделя = 3 дня: рывок с блоков+вис / взятие с блоков+толчок / присед-сила+тяги. Блочная классика снижает нагрузку на поясницу, прогрессия вшита.',
    conditions: ['Возраст 40+', '3 д/нед', 'Суставы — приоритет', 'Без максимумов'],
    tags: ['masters', '40+', 'snatch', 'clean', 'joint-friendly', 'base', '3d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Адаптация 3-ки, делод нед.4' },
      { weekStart: 5, weekEnd: 8, phase: 'build', title: 'Наращивание 2-ки до 82-84%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
