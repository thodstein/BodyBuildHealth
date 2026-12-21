/**
 * ss-sm-static-4d-8.ts — Стронг статика 4×/нед, 8 недель.
 * Статическая сила: лог/аксель-жим, становая/аксель, присед 4x5 → 3x3
 * (70→91%), ивенты — автодедлифт, камни, холды рамы/хусафелл. Делод нед.4.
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

const PRESS = [0.7, 0.73, 0.76, 0.66, 0.79, 0.82, 0.85, 0.88];
const DEAD = [0.76, 0.79, 0.82, 0.7, 0.85, 0.87, 0.89, 0.91];
const SQUAT = [0.74, 0.77, 0.8, 0.68, 0.83, 0.85, 0.87, 0.89];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const pr = PRESS[w - 1];
  const dl = DEAD[w - 1];
  const sq = SQUAT[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 4 ? 5 : 3;
  const sets = deload ? 2 : w <= 4 ? 4 : 3;
  return [
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(pr, reps, sets)]),
      ex(
        'axle_press',
        'Аксель-пресс (подсобка)',
        'strongman',
        1.0,
        [s(Math.max(0.58, pr - 0.08), reps, deload ? 2 : 3)],
        { role: 'accessory' },
      ),
      ex('pin_press', 'Дожим с пинов (локаут)', 'chest', 0.7, [s(0.62, 6, 3)], { base: 'bench', role: 'accessory' }),
    ),
    day(
      'deadlift_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(dl, reps, sets)]),
      ex(
        'axle_deadlift',
        'Становая аксель (толстый гриф)',
        'strongman',
        1.1,
        [s(Math.max(0.6, dl - 0.08), reps, deload ? 2 : 3)],
        { role: 'accessory' },
      ),
      ex('frame_carry', 'Рама — холд 20с', 'strongman', 1.0, [
        s(Math.max(0.68, dl - 0.05), 1, deload ? 2 : 3, { timeCapS: 20 }),
      ]),
    ),
    day(
      'squat_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(sq, reps, sets)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.56, sq - 0.12), 4, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('good_morning', 'Наклон со штангой (гудморнинг)', 'legs', 0.6, [s(0.4, 8, 3)], { role: 'accessory' }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'тяж',
      ex('car_deadlift_18', 'Автодедлифт 18″ (синглы)', 'strongman', 1.1, [
        s(Math.min(0.9, 0.8 + w * 0.01), 1, deload ? 2 : 3),
      ]),
      ex('atlas_stone_load', 'Атлас-камень (загрузка)', 'legs', 1.0, [
        s(deload ? 0.62 : 0.74, 2, deload ? 2 : 3, { timeCapS: 60 }),
      ]),
      ex('husafell_carry', 'Хусафелл — холд 30с', 'back', 0.9, [
        s(Math.max(0.62, dl - 0.18), 1, deload ? 2 : 3, { timeCapS: 30 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 8 }, (_, i) => buildWeek(i + 1));

export const SS_SM_STATIC_4D_8: SSCycleTemplate = {
  meta: {
    id: 'ss-sm-static-4d-8',
    title: 'Стронг статика 4×/нед — 8 недель',
    mode: 'strongman',
    weeks: 8,
    sessionsPerWeek: 4,
    level: ['intermediate', 'advanced'],
    period: 'build',
    equipment: ['barbell', 'log', 'stone', 'farmers'],
    needsSpecialty: true,
    description:
      'Статический блок: лог 4x5 → 3x3 (70→88%), тяга 4x5 → 3x3 (76→91%), присед (74→89%). Ивенты — автодедлифт, камни, холды рамы/хусафелл. Делод нед.4.',
    howItWorks:
      'Каждая неделя = 4 дня: лог-пресс / тяга+аксель+рама / присед / статические ивенты. Объём 4x5 → 3x3, прогрессия вшита.',
    conditions: ['Знать ПМ лога/тяги/приседа', '4 д/нед', 'Спец-снаряды (лог/камень/рама) или фолбэк', 'Делод нед.4'],
    tags: ['strongman', 'static', 'log', 'deadlift', 'events', 'build', '4d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Объём статики 4x5, делод нед.4' },
      { weekStart: 5, weekEnd: 8, phase: 'build', title: 'Сила 3x3, % до 88-91%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
