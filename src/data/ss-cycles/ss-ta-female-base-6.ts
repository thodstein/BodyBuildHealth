/**
 * ss-ta-female-base-6.ts — ТА база-лайт (женская), 6 недель (4 д/нед).
 * Умеренная база: классика 62→76%, присед 64→78%, объём 4x3, техника-день;
 * без максимумов, делод нед.4. Не медицинская программа.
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

const CLASSIC = [0.62, 0.65, 0.68, 0.58, 0.72, 0.76];
const SQUAT = [0.64, 0.67, 0.7, 0.6, 0.74, 0.78];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const c = CLASSIC[w - 1];
  const sq = SQUAT[w - 1];
  const deload = DELOAD.includes(w);
  const sets = deload ? 2 : 4;
  return [
    day(
      'snatch_day',
      deload ? 'лёг' : 'тяж',
      ex('snatch', 'Рывок классический', 'olympic', 1.4, [s(c, 3, sets)]),
      ex('snatch_pull', 'Рывковая тяга', 'olympic', 1.0, [s(Math.min(0.86, c + 0.1), 3, deload ? 2 : 3)]),
      ex('overhead_squat_v2', 'Присед оверхед (техника)', 'legs', 0.8, [s(Math.max(0.45, c - 0.15), 3, 3)], {
        role: 'accessory',
      }),
    ),
    day(
      'clean_day',
      deload ? 'лёг' : 'тяж',
      ex('clean_and_jerk', 'Толчок классический', 'olympic', 1.4, [s(c, 3, sets)]),
      ex('push_jerk', 'Толчок со стоек', 'olympic', 1.0, [s(Math.min(0.85, c + 0.05), 3, deload ? 2 : 3)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.52, sq - 0.1), 3, deload ? 2 : 3)]),
    ),
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед (сила)', 'legs', 1.2, [s(sq, 3, sets)]),
      ex('rdl', 'Румынская тяга', 'legs', 0.8, [s(Math.max(0.5, sq - 0.2), 6, deload ? 2 : 3)], { role: 'accessory' }),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.6, [s(0.4, 8, 3)], { role: 'accessory' }),
    ),
    day(
      'technique_day',
      'памп',
      ex('hang_snatch', 'Рывок с виса', 'olympic', 1.0, [s(Math.max(0.5, c - 0.08), 3, 3)]),
      ex('hang_clean', 'Взятие с виса', 'olympic', 1.0, [s(Math.max(0.5, c - 0.08), 3, 3)]),
      ex('snatch_balance', 'Рывковый баланс', 'olympic', 0.7, [s(Math.max(0.42, c - 0.12), 3, 3)], {
        role: 'accessory',
      }),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.3, 12, 3)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 6 }, (_, i) => buildWeek(i + 1));

export const SS_TA_FEMALE_BASE_6: SSCycleTemplate = {
  meta: {
    id: 'ss-ta-female-base-6',
    title: 'ТА женская база — 6 недель (4 д/нед)',
    mode: 'weightlifting',
    weeks: 6,
    sessionsPerWeek: 4,
    level: ['beginner'],
    period: 'base',
    equipment: ['barbell'],
    description:
      'База ТА с умеренной интенсивностью: классика 62→76%, присед 64→78%, объём 4x3, техника-день; делод нед.4. Без максимумов; не медицинская программа.',
    howItWorks:
      'Каждая неделя = 4 дня: рывок / взятие+толчок / сила (присед+тяги) / техника-памп. Женские коэффициенты веса движок применяет по полу профиля; прогрессия вшита.',
    conditions: [
      'База ТА, старт (новичок)',
      '4 д/нед',
      'Без максимумов',
      'Индивидуально по самочувствию (не медицинская программа)',
    ],
    tags: ['female', 'base', 'snatch', 'clean-jerk', 'squat', 'technique'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'База: объём 4x3, делод нед.4' },
      { weekStart: 5, weekEnd: 6, phase: 'build', title: 'Наращивание 3x3 до 76-78%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
