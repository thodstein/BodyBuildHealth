/**
 * ss-sm-moving-5d-8.ts — Стронг moving 5×/нед, 8 недель.
 * Локомоция: йок/фермер/мешок — дистанция 20→40м, плюс тяга, жим, присед
 * и восстановительный день. Делод нед.4, тейпер нед.8 (дистанция 20м).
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

const PCT = [0.74, 0.77, 0.8, 0.7, 0.82, 0.85, 0.88, 0.72];
const DIST = [20, 20, 25, 15, 30, 35, 40, 20];
const DELOAD = [4];
const TAPER = [8];

function buildWeek(w: number): SSDaySpec[] {
  const p = PCT[w - 1];
  const d = DIST[w - 1];
  const deload = DELOAD.includes(w);
  const taper = TAPER.includes(w);
  const light = deload || taper;
  const sets = light ? 2 : w <= 4 ? 3 : 4;
  const cs = (pct: number, dist: number): SSSetSpec[] => [{ pct, reps: 1, sets, distanceM: dist, timeCapS: 60 }];
  return [
    day(
      'deadlift_day',
      light ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.88, p), w <= 4 ? 5 : 3, light ? 2 : 4)]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.7, [s(0.38, 8, sets)], { base: 'deadlift', role: 'accessory' }),
      ex('rdl', 'Румынская тяга', 'legs', 0.8, [s(Math.max(0.55, p - 0.18), 6, sets)], { role: 'accessory' }),
    ),
    day(
      'overhead_day',
      light ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(Math.min(0.88, p), w <= 4 ? 5 : 3, light ? 2 : 4)]),
      ex('push_press', 'Жимовой швунг (подсобка)', 'shoulders', 1.0, [s(Math.max(0.6, p - 0.1), 3, sets)], {
        role: 'accessory',
      }),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.35, 12, sets)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
    ),
    day(
      'event_day',
      light ? 'лёг' : 'тяж',
      ex('yoke_walk', `Йок ${d}м`, 'strongman', 1.2, cs(p, d)),
      ex('farmers_walk_heavy', `Фермер ${d}м`, 'strongman', 1.2, cs(p, d)),
      ex(
        'sandbag_carry',
        `Мешок на груди ${Math.max(15, d - 5)}м`,
        'strongman',
        0.9,
        cs(Math.max(0.6, p - 0.08), Math.max(15, d - 5)),
      ),
    ),
    day(
      'squat_day',
      light ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой (ножной драйв)', 'legs', 1.2, [
        s(Math.min(0.88, p), w <= 4 ? 5 : 3, light ? 2 : 4),
      ]),
      ex('bulgarian_split', 'Болгарский сплит', 'legs', 0.7, [s(0.5, 8, light ? 2 : 3)], {
        base: 'backSquat',
        baseMult: 0.5,
        role: 'accessory',
      }),
      ex('calf_raise', 'Подъёмы на носки (голень под йок)', 'legs', 0.5, [s(0.55, 10, light ? 2 : 3)], {
        base: 'backSquat',
        baseMult: 1.1,
        role: 'accessory',
      }),
    ),
    day(
      'accessory_day',
      'лёг',
      ex('pullup', 'Подтягивания', 'back', 0.6, [s(0, 8, sets)], { bodyweight: true, role: 'accessory' }),
      ex('plank_walkout', 'Планка-ходьба (кор)', 'core', 0.3, [s(0, 10, sets)], {
        bodyweight: true,
        role: 'accessory',
      }),
      ex('hanging_leg_raise', 'Подносы ног в висе', 'core', 0.3, [s(0, 12, sets)], {
        bodyweight: true,
        role: 'accessory',
      }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 8 }, (_, i) => buildWeek(i + 1));

export const SS_SM_MOVING_5D_8: SSCycleTemplate = {
  meta: {
    id: 'ss-sm-moving-5d-8',
    title: 'Стронг moving 5×/нед — 8 недель',
    mode: 'strongman',
    weeks: 8,
    sessionsPerWeek: 5,
    level: ['advanced'],
    period: 'build',
    equipment: ['barbell', 'yoke', 'farmers', 'sandbag', 'sled'],
    needsSpecialty: true,
    description:
      'Блок локомоции на 5 дней: йок/фермер/мешок — дистанция 20→40м, плюс тяга, лог, присед и восстановительный день. % 74→88%. Делод нед.4, тейпер нед.8 (20м).',
    howItWorks:
      'Каждая неделя = 5 дней: тяга / лог / переноски / присед+голень / восстановление (подтягивания, кор). Дистанция растёт 20→40м, нед.8 — тейпер. Прогрессия вшита.',
    conditions: ['Опытный стронгмен', '5 д/нед', 'Спец-снаряды (йок/фермер/сани) или фолбэк', 'Тейпер нед.8'],
    tags: ['strongman', 'moving', 'carry', 'yoke', 'farmers', 'build', '5d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Дистанция 20м, делод нед.4' },
      { weekStart: 5, weekEnd: 7, phase: 'build', title: 'Дистанция 30-40м' },
      { weekStart: 8, weekEnd: 8, phase: 'taper', title: 'Тейпер: техника, 20м' },
    ],
    deloadWeeks: [4],
    taperWeeks: [8],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
