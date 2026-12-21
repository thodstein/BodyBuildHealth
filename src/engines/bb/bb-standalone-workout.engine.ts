/**
 * bb-standalone-workout.engine.ts — «Разовая тренировка» (D-03, 2026-12-21).
 *
 * Одна детерминированная сессия под фокус/время/оборудование через тот же buildBBPlan
 * (без отдельного «второго движка»): кастомный однодневный сплит + неделя 1.
 * Возвращает BBPlan (1 неделя, 1 сессия) — совместим с serializePlanToPlayerDays/runtime.
 */
import { buildBBPlan, type BBBuilderInput, type BBPlan } from './bb-builder.engine';
import { createCustomSplitPattern } from './bb-split-patterns';

export type BBStandaloneFocus =
  'full' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'chest' | 'back' | 'shoulders' | 'arms';

export const BB_STANDALONE_FOCUSES: Array<{ id: BBStandaloneFocus; labelRu: string }> = [
  { id: 'full', labelRu: 'Всё тело' },
  { id: 'upper', labelRu: 'Верх' },
  { id: 'lower', labelRu: 'Низ' },
  { id: 'push', labelRu: 'Push' },
  { id: 'pull', labelRu: 'Pull' },
  { id: 'legs', labelRu: 'Ноги' },
  { id: 'chest', labelRu: 'Грудь' },
  { id: 'back', labelRu: 'Спина' },
  { id: 'shoulders', labelRu: 'Плечи' },
  { id: 'arms', labelRu: 'Руки' },
];

const FOCUS_META: Record<BBStandaloneFocus, { tag: string; labelRu: string; weak?: string[] }> = {
  full: { tag: 'FullBody', labelRu: 'Всё тело' },
  upper: { tag: 'Upper', labelRu: 'Верх тела' },
  lower: { tag: 'Lower', labelRu: 'Низ тела' },
  push: { tag: 'Push', labelRu: 'Push' },
  pull: { tag: 'Pull', labelRu: 'Pull' },
  legs: { tag: 'Legs', labelRu: 'Ноги' },
  chest: { tag: 'Chest', labelRu: 'Грудь' },
  back: { tag: 'Back', labelRu: 'Спина' },
  shoulders: { tag: 'Shoulders', labelRu: 'Плечи' },
  arms: { tag: 'Arms', labelRu: 'Руки' },
};

export interface BBStandaloneWorkoutOpts {
  focus?: BBStandaloneFocus | string;
  level?: string;
  goal?: BBBuilderInput['goal'];
  minutes?: number;
  equipment?: string[];
  workMax?: Record<string, number>;
  trainingYears?: number;
  sex?: 'male' | 'female';
  dateIso?: string;
}

export function buildBBStandaloneWorkout(opts: BBStandaloneWorkoutOpts = {}): BBPlan {
  const rawFocus = String(opts.focus || 'full') as BBStandaloneFocus;
  const focus: BBStandaloneFocus = rawFocus in FOCUS_META ? rawFocus : 'full';
  const meta = FOCUS_META[focus];
  const minutes =
    Number.isFinite(Number(opts.minutes)) && Number(opts.minutes) > 0
      ? Math.max(20, Math.min(120, Math.round(Number(opts.minutes))))
      : 60;
  const custom = createCustomSplitPattern(
    `Разовая: ${meta.labelRu}`,
    [{ kind: 'тренировка', character: 'тяж', sessionTag: meta.tag }],
    { id: `standalone_${focus}_1d`, level: ['beginner', 'intermediate', 'advanced', 'enhanced'] },
  );
  const equipment =
    Array.isArray(opts.equipment) && opts.equipment.length > 0
      ? opts.equipment
      : ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'];
  const plan = buildBBPlan({
    patternId: custom.id,
    customPattern: custom,
    level: opts.level || 'intermediate',
    goal: opts.goal || 'mass',
    weeks: 1,
    workMax: opts.workMax,
    equipment,
    trainingYears: opts.trainingYears,
    sex: opts.sex,
    weakPoints: meta.weak,
    maxSessionMinutes: minutes,
    autoDeload: false,
    planStartWeek: opts.dateIso,
  });
  // Пометка провенанса: тот же движок, но режим «разовая».
  plan.mode = 'standalone';
  plan.standaloneFocus = focus;
  plan.rationale = [
    `⚡ Разовая тренировка: ${meta.labelRu} (${minutes} мин, тот же движок и safety-гейты; не мезоцикл).`,
    ...(plan.rationale || []),
  ];
  return plan;
}
