/**
 * ss-ta-peak-5d-4.ts — ТА пик 5×/нед, 4 недели (5 д/нед).
 * Короткий подводящий блок без проходки 100%+: классика 80→90% (дубли → синглы),
 * присед 83→90%, техника-памп и лёгкие дубли; нед.4 — разгрузка 66-70%.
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

const CLASSIC = [0.8, 0.85, 0.9, 0.66];
const SQUAT = [0.83, 0.86, 0.9, 0.7];

function buildWeek(w: number): SSDaySpec[] {
  const c = CLASSIC[w - 1];
  const sq = SQUAT[w - 1];
  const deload = w === 4;
  const taper = deload; // финальная неделя — разгрузка (без тейпер-флага в meta)
  const peak = w === 3;
  const reps = peak ? 1 : taper ? 3 : 2;
  const sets = taper ? 2 : 3;
  return [
    day(
      'snatch_day',
      taper ? 'лёг' : 'тяж',
      ex('snatch', 'Рывок — синглы/дубли', 'olympic', 1.4, [s(c, reps, sets)]),
      ex('snatch_pull', 'Рывковая тяга', 'olympic', 1.0, [s(Math.min(0.92, c + 0.05), 2, 2)]),
      ex('back_squat', 'Присед задний', 'legs', 1.2, [s(sq, 3, taper ? 2 : 3)]),
    ),
    day(
      'clean_day',
      taper ? 'лёг' : 'тяж',
      ex('clean_and_jerk', 'Толчок — синглы/дубли', 'olympic', 1.4, [s(c, reps, sets)]),
      ex('push_jerk', 'Толчок со стоек', 'olympic', 1.0, [s(Math.min(0.9, c + 0.04), 2, 2)]),
      ex('front_squat', 'Фронтальный присед', 'legs', 1.0, [s(Math.max(0.65, sq - 0.08), 3, taper ? 2 : 3)]),
    ),
    day(
      'strength_day',
      taper ? 'лёг' : 'тяж',
      ex('back_squat', 'Присед (сила)', 'legs', 1.2, [s(sq, 2, taper ? 2 : 3)]),
      ex('clean_pull', 'Тяга толчковая', 'olympic', 1.0, [s(Math.min(0.92, c + 0.02), 2, 2)]),
      ex('pause_squat', 'Присед с паузой', 'legs', 0.9, [s(Math.max(0.58, sq - 0.12), 3, 2)], { role: 'accessory' }),
    ),
    day(
      'technique_day',
      'памп',
      ex('power_snatch', 'Рывок силовой — скорость', 'olympic', 0.9, [s(taper ? 0.62 : 0.72, 2, 3)]),
      ex('power_clean', 'Взятие силовое — скорость', 'olympic', 0.9, [s(taper ? 0.62 : 0.72, 2, 3)]),
      ex('jerk_dip', 'Полуприсед толчковый', 'olympic', 0.5, [s(0.75, 3, 2)], { role: 'accessory' }),
      ex('overhead_squat_v2', 'Присед оверхед', 'legs', 0.7, [s(taper ? 0.55 : 0.66, 3, 2)], { role: 'accessory' }),
    ),
    day(
      'pull_day',
      taper ? 'лёг' : 'тяж',
      ex('snatch', 'Рывок — дубли (техника)', 'olympic', 1.3, [s(Math.min(0.87, c), 2, 2)]),
      ex('clean_and_jerk', 'Толчок — дубли (техника)', 'olympic', 1.3, [s(Math.min(0.87, c), 2, 2)]),
    ),
  ];
}

const weeks: SSDaySpec[][] = Array.from({ length: 4 }, (_, i) => buildWeek(i + 1));

export const SS_TA_PEAK_5D_4: SSCycleTemplate = {
  meta: {
    id: 'ss-ta-peak-5d-4',
    title: 'ТА пик 5×/нед — 4 недели (без проходки)',
    mode: 'weightlifting',
    weeks: 4,
    sessionsPerWeek: 5,
    level: ['intermediate', 'advanced', 'enhanced'],
    period: 'peak',
    equipment: ['barbell'],
    description:
      'Короткий пиковый блок: классика 80→90% (дубли → синглы 90%), присед 83→90%, техника-памп и лёгкие дубли; нед.4 — разгрузка 66-70%. Без проходки 100%+.',
    howItWorks:
      'Каждая неделя = 5 дней: рывок / толчок / сила + тяги / техника-памп / лёгкие дубли. Нед.3 — синглы 90%, нед.4 — разгрузка: 2 подхода 66-70%. Прогрессия вшита.',
    conditions: ['База 6+ недель', 'Знать ПМ рывка/толчка/приседа', '5 д/нед', 'Разгрузка нед.4'],
    tags: ['weightlifting', 'peak', 'singles', 'peaking', 'taper'],
    phases: [
      { weekStart: 1, weekEnd: 2, phase: 'build', title: 'Подвод 80-85%' },
      { weekStart: 3, weekEnd: 3, phase: 'peak', title: 'Синглы 90%' },
      { weekStart: 4, weekEnd: 4, phase: 'deload', title: 'Разгрузка 66-70%' },
    ],
    deloadWeeks: [4],
    sourcePhaseSource: 'inferred',
  },
  week1: weeks[0],
  weeks,
};
