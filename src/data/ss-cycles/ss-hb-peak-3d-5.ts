/**
 * ss-hb-peak-3d-5.ts — Гибрид пик-лайт, 5 недель (3 д/нед).
 * Подводка к старту: классика и штанга 80→90% (дубли → синглы),
 * ивенты (фермер/камни) на соревновательных весах; нед.5 — тейпер 70-74%.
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

const OLY = [0.8, 0.84, 0.88, 0.9, 0.7];
const MAIN = [0.82, 0.85, 0.88, 0.9, 0.72];

function buildWeek(w: number): SSDaySpec[] {
  const o = OLY[w - 1];
  const m = MAIN[w - 1];
  const taper = w === 5;
  const reps = taper ? 2 : w <= 2 ? 2 : 1;
  const sets = taper ? 2 : w <= 2 ? 3 : 2;
  return [
    day(
      'oly_day',
      taper ? 'лёг' : 'тяж',
      ex('snatch', 'Рывок классический', 'olympic', 1.4, [s(o, reps, sets)]),
      ex('clean_and_jerk', 'Толчок классический', 'olympic', 1.4, [s(o, reps, sets)]),
      ex('front_squat', 'Фронтальный присед (поддержание)', 'legs', 1.0, [
        s(Math.max(0.66, m - 0.12), taper ? 3 : 2, taper ? 2 : 2),
      ]),
    ),
    day(
      'overhead_day',
      taper ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(m, reps, sets)]),
      ex(
        'push_press',
        'Жимовой швунг (подсобка)',
        'shoulders',
        1.0,
        [s(Math.max(0.66, m - 0.08), taper ? 3 : 2, taper ? 2 : 2)],
        { role: 'accessory' },
      ),
      ex('pin_press', 'Дожим с пинов', 'chest', 0.7, [s(0.68, 5, taper ? 2 : 2)], { base: 'bench', role: 'accessory' }),
    ),
    day(
      'event_day',
      taper ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.92, m), reps, sets)]),
      ex('farmers_walk_heavy', 'Фермер 20м', 'strongman', 1.2, [
        s(taper ? 0.74 : Math.max(0.76, m - 0.02), 1, taper ? 2 : 2, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('atlas_stone_load', 'Камень — загрузка', 'legs', 1.0, [
        s(taper ? 0.65 : Math.max(0.72, m - 0.08), 2, taper ? 2 : 2, { timeCapS: 60 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 5 }, (_, i) => buildWeek(i + 1));

export const SS_HB_PEAK_3D_5: SSCycleTemplate = {
  meta: {
    id: 'ss-hb-peak-3d-5',
    title: 'Гибрид пик-лайт — 5 недель (3 д/нед)',
    mode: 'hybrid',
    weeks: 5,
    sessionsPerWeek: 3,
    level: ['intermediate', 'advanced'],
    period: 'peak',
    equipment: ['barbell', 'log', 'farmers', 'stone'],
    needsSpecialty: true,
    description:
      'Короткий гибридный пик на 3 дня: классика 80→90% (дубли → синглы), лог/становая и ивенты (фермер 20м, камни); нед.5 — тейпер 70-74%.',
    howItWorks:
      'Каждая неделя = 3 дня: олимпийка (рывок+толчок) / лог+швунг / тяга+ивенты. Нед.3-4 — синглы 88-90%, нед.5 — тейпер 2 подхода. Прогрессия вшита.',
    conditions: ['База гибрида 6+ недель', '3 д/нед', 'Спец-снаряды или фолбэк', 'Тейпер нед.5'],
    tags: ['hybrid', 'peak', 'taper', 'events', '3d'],
    phases: [
      { weekStart: 1, weekEnd: 2, phase: 'build', title: 'Подвод 80-85%' },
      { weekStart: 3, weekEnd: 4, phase: 'peak', title: 'Пик 88-90%' },
      { weekStart: 5, weekEnd: 5, phase: 'taper', title: 'Тейпер 70-74%' },
    ],
    taperWeeks: [5],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
