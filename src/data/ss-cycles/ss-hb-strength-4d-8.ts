/**
 * ss-hb-strength-4d-8.ts — Гибрид сила+ивенты, 8 недель (4 д/нед).
 * Штанга 4x5 → 3x3 (70→88%) + power-классика + лог/переноски/камни.
 * Делод нед.4.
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

const MAIN = [0.7, 0.73, 0.76, 0.68, 0.79, 0.82, 0.85, 0.88];
const OLY = [0.68, 0.71, 0.74, 0.66, 0.77, 0.8, 0.83, 0.86];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const m = MAIN[w - 1];
  const o = OLY[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 4 ? 5 : 3;
  const sets = deload ? 2 : w <= 4 ? 4 : 3;
  return [
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(Math.min(0.88, m), reps, sets)]),
      ex('bench_bar', 'Жим лёжа', 'chest', 1.0, [s(Math.max(0.62, m - 0.08), reps, deload ? 2 : 3)]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.7, [s(0.4, 8, 3)], { base: 'deadlift', role: 'accessory' }),
    ),
    day(
      'oly_day',
      deload ? 'лёг' : 'памп',
      ex('power_snatch', 'Рывок в полуприсед', 'olympic', 1.1, [s(o, 3, deload ? 2 : 4)]),
      ex('power_clean', 'Взятие в полуприсед', 'olympic', 1.1, [s(o, 3, deload ? 2 : 4)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.58, o - 0.05), 4, deload ? 2 : 3)]),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(Math.min(0.88, m + 0.02), reps, sets)]),
      ex('ohp', 'Жим стоя (подсобка)', 'shoulders', 1.0, [s(Math.max(0.6, m - 0.1), 6, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('pin_press', 'Дожим с пинов', 'chest', 0.7, [s(0.65, 6, 3)], { base: 'bench', role: 'accessory' }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.9, m + 0.02), reps, sets)]),
      ex('farmers_walk_heavy', 'Фермер 30м', 'strongman', 1.2, [
        s(Math.max(0.72, m), 1, deload ? 2 : 2, { distanceM: 30, timeCapS: 60 }),
      ]),
      ex('yoke_walk', 'Йок 20м', 'strongman', 1.1, [
        s(Math.max(0.7, m - 0.02), 1, deload ? 2 : 2, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('atlas_stone_load', 'Камень — загрузка', 'legs', 1.0, [
        s(Math.max(0.66, m - 0.06), 2, deload ? 2 : 2, { timeCapS: 60 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 8 }, (_, i) => buildWeek(i + 1));

export const SS_HB_STRENGTH_4D_8: SSCycleTemplate = {
  meta: {
    id: 'ss-hb-strength-4d-8',
    title: 'Гибрид сила+ивенты — 8 недель (4 д/нед)',
    mode: 'hybrid',
    weeks: 8,
    sessionsPerWeek: 4,
    level: ['intermediate', 'advanced'],
    period: 'build',
    equipment: ['barbell', 'log', 'yoke', 'farmers', 'stone'],
    needsSpecialty: true,
    description:
      'Гибридная сила: штанга 4x5 → 3x3 (70→88%), power-классика, лог и ивенты (фермер 30м, йок 20м, камни). Делод нед.4.',
    howItWorks:
      'Каждая неделя = 4 дня: сила (присед+жим+тяга) / олимпийка power / лог+дожим / ивенты (тяга, переноски, камни). Объём 4x5 → 3x3, прогрессия вшита.',
    conditions: ['База ТА/стронга поставлена', '4 д/нед', 'Спец-снаряды или фолбэк', 'Делод нед.4'],
    tags: ['hybrid', 'strength', 'build', 'events', '4d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Объём 4x5, делод нед.4' },
      { weekStart: 5, weekEnd: 8, phase: 'build', title: '3x3, % до 88%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
