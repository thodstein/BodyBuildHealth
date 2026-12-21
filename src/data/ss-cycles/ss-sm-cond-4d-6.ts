/**
 * ss-sm-cond-4d-6.ts — Стронг кондиция-объём, 6 недель (4 д/нед).
 * Вводный объёмный блок: база штанги 3x5 → 4x5 (62→74%) + кондиция
 * (сани/покрышка) и фермер 20м. Делод нед.4.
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

const MAIN = [0.62, 0.65, 0.68, 0.58, 0.71, 0.74];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const m = MAIN[w - 1];
  const deload = DELOAD.includes(w);
  const sets = deload ? 2 : w <= 3 ? 3 : 4;
  return [
    day(
      'squat_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(m, 5, sets)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.5, m - 0.08), 5, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('bulgarian_split', 'Сплит-выпад (нога)', 'legs', 0.7, [s(0.5, 8, deload ? 2 : 3)], {
        base: 'backSquat',
        baseMult: 0.5,
        role: 'accessory',
      }),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('ohp', 'Жим стоя', 'shoulders', 1.2, [s(m, 5, sets)]),
      ex('push_press', 'Жимовой швунг', 'shoulders', 1.0, [s(Math.max(0.56, m - 0.05), 5, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.35, 12, 3)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
    ),
    day(
      'deadlift_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(m, 5, sets)]),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.7, [s(0.38, 8, 3)], { base: 'deadlift', role: 'accessory' }),
      ex('rdl', 'Румынская тяга', 'legs', 0.8, [s(Math.max(0.52, m - 0.15), 8, deload ? 2 : 3)], { role: 'accessory' }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'памп',
      ex('farmers_walk_heavy', 'Фермер 20м', 'strongman', 1.0, [
        s(Math.max(0.6, m), 1, deload ? 2 : 3, { distanceM: 20, timeCapS: 60 }),
      ]),
      ex('sled_push_sprint', 'Сани-спринт 25м', 'legs', 0.8, [
        s(0.65, 1, deload ? 2 : 4, { distanceM: 25, timeCapS: 30 }),
      ]),
      ex('tire_flip', 'Покрышка (60с)', 'legs', 1.0, [s(0.68, 1, deload ? 2 : 3, { timeCapS: 60 })]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 6 }, (_, i) => buildWeek(i + 1));

export const SS_SM_COND_4D_6: SSCycleTemplate = {
  meta: {
    id: 'ss-sm-cond-4d-6',
    title: 'Стронг кондиция-объём — 6 недель (4 д/нед)',
    mode: 'strongman',
    weeks: 6,
    sessionsPerWeek: 4,
    level: ['beginner', 'intermediate'],
    period: 'base',
    equipment: ['barbell', 'sled', 'tire', 'farmers'],
    needsSpecialty: true,
    description:
      'Объёмный блок с кондицией: штанга 3x5 → 4x5 (62→74%), ивент-день — фермер 20м, сани-спринт 25м, покрышка 60с. Делод нед.4.',
    howItWorks:
      'Каждая неделя = 4 дня: присед / жим / тяга / ивенты-кондиция. Объём 3x5 → 4x5, % умеренные; прогрессия вшита.',
    conditions: [
      'Новичок или средний в стронге',
      '4 д/нед',
      'Спец-снаряды (сани/покрышка/фермер) или фолбэк',
      'Делод нед.4',
    ],
    tags: ['strongman', 'conditioning', 'base', 'sled', 'tire', '4d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Втягивание 3x5, делод нед.4' },
      { weekStart: 5, weekEnd: 6, phase: 'build', title: 'Объём 4x5, % до 74%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
