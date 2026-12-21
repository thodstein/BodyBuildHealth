/**
 * ss-hb-power-5d-8.ts — Гибрид мощность-5, 8 недель (5 д/нед).
 * Пять дней: рывок / толчок / сила / лог+аксель / ивенты.
 * Штанга 4x5 → 3x3 (72→90%), классика 70→88%, делод нед.4.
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

const MAIN = [0.72, 0.75, 0.78, 0.7, 0.81, 0.84, 0.87, 0.9];
const OLY = [0.7, 0.73, 0.76, 0.68, 0.79, 0.82, 0.85, 0.88];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const m = MAIN[w - 1];
  const o = OLY[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 4 ? 5 : 3;
  const sets = deload ? 2 : w <= 4 ? 4 : 3;
  return [
    day(
      'snatch_day',
      deload ? 'лёг' : 'тяж',
      ex('snatch', 'Рывок классический', 'olympic', 1.4, [s(o, w <= 4 ? 4 : 3, deload ? 2 : 4)]),
      ex('snatch_pull', 'Рывковая тяга', 'olympic', 1.0, [s(Math.min(0.92, o + 0.15), 3, deload ? 2 : 3)]),
      ex('back_squat', 'Присед (объём)', 'legs', 1.2, [s(m, reps, sets)]),
    ),
    day(
      'clean_day',
      deload ? 'лёг' : 'тяж',
      ex('clean_and_jerk', 'Толчок классический', 'olympic', 1.4, [s(o, w <= 4 ? 4 : 3, deload ? 2 : 4)]),
      ex('clean_pull', 'Толчковая тяга', 'olympic', 1.0, [s(Math.min(0.92, o + 0.15), 3, deload ? 2 : 3)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.6, m - 0.1), 4, deload ? 2 : 3)]),
    ),
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.9, m + 0.02), reps, sets)]),
      ex('bench_bar', 'Жим лёжа', 'chest', 1.0, [s(Math.max(0.64, m - 0.08), reps, deload ? 2 : 3)]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.7, [s(0.42, 8, 3)], { base: 'deadlift', role: 'accessory' }),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(Math.min(0.88, m + 0.02), reps, sets)]),
      ex('axle_press', 'Аксель-пресс', 'strongman', 1.0, [s(Math.max(0.62, m - 0.08), reps, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('push_press', 'Жимовой швунг', 'shoulders', 1.0, [s(Math.max(0.6, m - 0.12), 5, 3)], { role: 'accessory' }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'тяж',
      ex('farmers_walk_heavy', 'Фермер 25м', 'strongman', 1.2, [
        s(Math.max(0.74, m), 1, deload ? 2 : 3, { distanceM: 25, timeCapS: 60 }),
      ]),
      ex('yoke_walk', 'Йок 20м', 'strongman', 1.1, [
        s(Math.max(0.72, m - 0.02), 1, deload ? 2 : 3, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('sandbag_load', 'Мешок — загрузка', 'legs', 1.0, [
        s(Math.max(0.68, m - 0.06), 2, deload ? 2 : 3, { timeCapS: 60 }),
      ]),
      ex('sled_push_sprint', 'Сани-спринт 25м', 'legs', 0.8, [
        s(0.7, 1, deload ? 2 : 3, { distanceM: 25, timeCapS: 30 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 8 }, (_, i) => buildWeek(i + 1));

export const SS_HB_POWER_5D_8: SSCycleTemplate = {
  meta: {
    id: 'ss-hb-power-5d-8',
    title: 'Гибрид мощность-5 — 8 недель (5 д/нед)',
    mode: 'hybrid',
    weeks: 8,
    sessionsPerWeek: 5,
    level: ['advanced', 'enhanced'],
    period: 'build',
    equipment: ['barbell', 'log', 'yoke', 'farmers', 'stone', 'sled'],
    needsSpecialty: true,
    description:
      'Пятидневный гибрид: классика 70→88%, штанга 4x5 → 3x3 (72→90%), лог/аксель и ивенты (фермер, йок, мешок, сани). Делод нед.4.',
    howItWorks:
      'Каждая неделя = 5 дней: рывок / толчок / сила / лог+аксель / ивенты. Объём 4x5 → 3x3, прогрессия вшита; нед.4 — делод.',
    conditions: ['Опытный гибрид (advanced+)', '5 д/нед', 'Спец-снаряды или фолбэк', 'Делод нед.4'],
    tags: ['hybrid', 'power', 'build', 'events', '5d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Объём 4x5 → 4x4, делод нед.4' },
      { weekStart: 5, weekEnd: 8, phase: 'build', title: 'Тройки, % до 90%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
