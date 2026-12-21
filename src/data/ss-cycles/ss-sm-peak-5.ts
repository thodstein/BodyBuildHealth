/**
 * ss-sm-peak-5.ts — Стронг пик-тейпер, 5 недель (4 д/нед).
 * Подводка к старту: нед.1 тройки 85%, нед.2 двойки 88%, нед.3 синглы 91%,
 * нед.4 mock-симуляция ивентов, нед.5 тейпер 70-72%.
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

const PRESS = [0.85, 0.88, 0.91, 0.8, 0.72];
const DEAD = [0.85, 0.88, 0.91, 0.82, 0.72];
const SQUAT = [0.82, 0.85, 0.88, 0.8, 0.7];

function buildWeek(w: number): SSDaySpec[] {
  const pr = PRESS[w - 1];
  const dl = DEAD[w - 1];
  const sq = SQUAT[w - 1];
  const mock = w === 4;
  const taper = w === 5;
  const reps = taper ? 3 : mock ? 1 : w <= 1 ? 3 : w <= 2 ? 2 : 1;
  const sets = taper ? 2 : mock ? 1 : w <= 1 ? 3 : 2;
  const evSets = taper ? 2 : mock ? 1 : 3;
  return [
    day(
      'squat_day',
      taper ? 'лёг' : 'тяж',
      ex('deadlift', mock ? 'Становая — mock-сингл' : 'Становая тяга', 'back', 1.4, [s(dl, reps, sets)]),
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(sq, reps, sets)]),
    ),
    day(
      'overhead_day',
      taper ? 'лёг' : 'тяж',
      ex('log_press', mock ? 'Лог-пресс — mock-сингл' : 'Лог-пресс', 'strongman', 1.4, [s(pr, reps, sets)]),
      ex(
        'axle_press',
        'Аксель-пресс (подсобка)',
        'strongman',
        1.0,
        [s(Math.max(0.62, pr - 0.08), taper ? 3 : 2, taper ? 2 : 2)],
        { role: 'accessory' },
      ),
      ex('pin_press', 'Дожим с пинов', 'chest', 0.7, [s(0.66, 5, taper ? 2 : 2)], { base: 'bench', role: 'accessory' }),
    ),
    day(
      'event_day',
      taper ? 'лёг' : 'тяж',
      ex('farmers_walk_heavy', mock ? 'Mock: фермер 20м' : 'Фермер 20м', 'strongman', 1.2, [
        s(mock ? 0.84 : taper ? 0.74 : Math.max(0.76, pr - 0.02), 1, evSets, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('yoke_walk', mock ? 'Mock: йок 20м' : 'Йок 20м', 'strongman', 1.1, [
        s(mock ? 0.82 : taper ? 0.72 : Math.max(0.74, pr - 0.04), 1, evSets, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('atlas_stone_load', mock ? 'Mock: камни 60с' : 'Камень — загрузка', 'legs', 1.0, [
        s(mock ? 0.78 : taper ? 0.65 : Math.max(0.7, pr - 0.08), 2, evSets, { timeCapS: 60 }),
      ]),
    ),
    day(
      'deadlift_day',
      'лёг',
      ex('ohp', 'Жим стоя (техника)', 'shoulders', 0.6, [s(taper ? 0.55 : 0.62, 6, taper ? 2 : 3)]),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.3, 15, 2)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
      ex('plank', 'Кор — планка', 'core', 0.3, [s(0, 30, 2)], { bodyweight: true, role: 'accessory' }),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 5 }, (_, i) => buildWeek(i + 1));

export const SS_SM_PEAK_5: SSCycleTemplate = {
  meta: {
    id: 'ss-sm-peak-5',
    title: 'Стронг пик-тейпер — 5 недель (4 д/нед)',
    mode: 'strongman',
    weeks: 5,
    sessionsPerWeek: 4,
    level: ['intermediate', 'advanced', 'enhanced'],
    period: 'peak',
    equipment: ['barbell', 'log', 'yoke', 'farmers', 'stone'],
    needsSpecialty: true,
    description:
      'Подводка к старту: тройки 85% → двойки 88% → синглы 91% → mock-симуляция ивентов (нед.4) → тейпер 70-72% (нед.5).',
    howItWorks:
      'Каждая неделя = 4 дня: тяга+присед / лог+аксель / ивенты (фермер/йок/камни) / лёгкое восстановление. Объём падает, % растут; нед.4 — mock, нед.5 — тейпер.',
    conditions: [
      'База 8+ недель',
      'Знать 1ПМ и веса ивентов',
      '4 д/нед',
      'Спец-снаряды или фолбэк',
      'Mock нед.4, тейпер нед.5',
    ],
    tags: ['strongman', 'peak', 'mock', 'taper', 'events'],
    phases: [
      { weekStart: 1, weekEnd: 1, phase: 'build', title: 'Тройки 85%' },
      { weekStart: 2, weekEnd: 4, phase: 'peak', title: 'Двойки → синглы → mock' },
      { weekStart: 5, weekEnd: 5, phase: 'taper', title: 'Тейпер 70-72%' },
    ],
    taperWeeks: [5],
    mockWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
