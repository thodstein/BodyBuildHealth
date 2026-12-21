/**
 * ss-hb-tech-4d-6.ts — Гибрид техника-база, 6 недель (4 д/нед).
 * Вводно-технический гибрид: висовые варианты классики, присед/жим/тяга
 * 4x4 → 3x3 (60→80%), лог и мешок (загрузка/переноска). Делод нед.4.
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

const CLASSIC = [0.6, 0.63, 0.66, 0.58, 0.7, 0.74];
const STRONG = [0.66, 0.69, 0.72, 0.62, 0.76, 0.8];
const DELOAD = [4];

function buildWeek(w: number): SSDaySpec[] {
  const c = CLASSIC[w - 1];
  const st = STRONG[w - 1];
  const deload = DELOAD.includes(w);
  const reps = w <= 3 ? 4 : 3;
  const sets = deload ? 2 : w <= 3 ? 4 : 3;
  return [
    day(
      'technique_day',
      'памп',
      ex('hang_snatch', 'Рывок с виса (техника)', 'olympic', 1.0, [s(c, 3, deload ? 2 : 4)]),
      ex('hang_clean', 'Взятие с виса (техника)', 'olympic', 1.0, [s(c, 3, deload ? 2 : 4)]),
      ex(
        'overhead_squat_v2',
        'Присед оверхед (техника)',
        'legs',
        0.8,
        [s(Math.max(0.45, c - 0.12), 3, deload ? 2 : 3)],
        { role: 'accessory' },
      ),
      ex('snatch_balance', 'Рывковый баланс', 'olympic', 0.7, [s(Math.max(0.42, c - 0.14), 3, deload ? 2 : 3)], {
        role: 'accessory',
      }),
    ),
    day(
      'strength_day',
      deload ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед со штангой', 'legs', 1.2, [s(st, reps, sets)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.5, st - 0.1), 4, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('row_bar', 'Тяга штанги в наклоне', 'back', 0.6, [s(0.4, 8, 3)], { role: 'accessory' }),
    ),
    day(
      'overhead_day',
      deload ? 'лёг' : 'тяж',
      ex('log_press', 'Лог-пресс', 'strongman', 1.4, [s(Math.min(0.8, st), reps, sets)]),
      ex('ohp', 'Жим стоя (подсобка)', 'shoulders', 1.0, [s(Math.max(0.55, st - 0.1), 5, deload ? 2 : 3)], {
        role: 'accessory',
      }),
      ex('face_pull', 'Тяга к лицу (плечо)', 'shoulders', 0.4, [s(0.35, 12, 3)], {
        base: 'overheadPress',
        baseMult: 1,
        role: 'accessory',
      }),
    ),
    day(
      'event_day',
      deload ? 'лёг' : 'тяж',
      ex('deadlift', 'Становая тяга', 'back', 1.4, [s(Math.min(0.82, st + 0.04), reps, sets)]),
      ex('sandbag_load', 'Мешок — загрузка', 'legs', 1.0, [
        s(Math.max(0.58, st - 0.06), 2, deload ? 2 : 3, { timeCapS: 60 }),
      ]),
      ex('sandbag_carry', 'Мешок на груди 25м', 'strongman', 0.9, [
        s(Math.max(0.58, st - 0.08), 1, deload ? 2 : 3, { distanceM: 25, timeCapS: 60 }),
      ]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 6 }, (_, i) => buildWeek(i + 1));

export const SS_HB_TECH_4D_6: SSCycleTemplate = {
  meta: {
    id: 'ss-hb-tech-4d-6',
    title: 'Гибрид техника-база — 6 недель (4 д/нед)',
    mode: 'hybrid',
    weeks: 6,
    sessionsPerWeek: 4,
    level: ['beginner', 'intermediate'],
    period: 'mixed',
    equipment: ['barbell', 'log', 'sandbag'],
    needsSpecialty: true,
    description:
      'Технический гибрид: висовые варианты классики, присед/жим/тяга 4x4 → 3x3 (60→80%), лог и мешок (загрузка/переноска 25м). Делод нед.4.',
    howItWorks:
      'Каждая неделя = 4 дня: техника (вис/баланс/OHS) / присед+тяга / лог+жим / тяга+мешок. Без максимумов, прогрессия вшита.',
    conditions: ['Новичок или средний в гибриде', '4 д/нед', 'Спец-снаряды (лог/мешок) или фолбэк', 'Делод нед.4'],
    tags: ['hybrid', 'technique', 'mixed', 'snatch', 'events', '4d'],
    phases: [
      { weekStart: 1, weekEnd: 4, phase: 'base', title: 'Техника и объём 4x4, делод нед.4' },
      { weekStart: 5, weekEnd: 6, phase: 'build', title: '3x3, % до 80%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
