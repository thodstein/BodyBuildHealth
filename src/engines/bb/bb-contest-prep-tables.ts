/**
 * bb-contest-prep-tables.ts — статические справочники категорий, пик-недели
 * и фаз подготовки Contest Prep, вынесенные из `bb-contest-prep.engine.ts`.
 */

import type {
  BBContestCategory,
  CarbLoadStrategy,
  ContestSpecialization,
  PeakDayPhase,
  PrepPhaseKey,
} from './bb-contest-prep.engine';

export const CONTEST_SPECIALIZATION_LABELS: Record<ContestSpecialization, string> = {
  none: 'Без специализации',
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  arms: 'Руки (бицепс+трицепс)',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  abs: 'Пресс',
  traps: 'Трапеции',
};

export interface CategoryProfile {
  label: string;
  sex: 'male' | 'female';
  targetBodyFatPct: number;
  carbLoadGPerKg: { front: [number, number]; moderate: [number, number]; back: [number, number] };
  carbTotalBudgetGPerKg: [number, number];
  depleteCarbsGPerKg: number;
  proteinGPerKg: number;
  light: boolean;
}

export const CATEGORY_PROFILES: Record<BBContestCategory, CategoryProfile> = {
  mens_bb:          { label: 'Bodybuilding (открытая)', sex: 'male',   targetBodyFatPct: 5,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [9, 12], depleteCarbsGPerKg: 1.2, proteinGPerKg: 2.5, light: false },
  bb_212:           { label: '212 Olympia',             sex: 'male',   targetBodyFatPct: 5,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [9, 12], depleteCarbsGPerKg: 1.2, proteinGPerKg: 2.5, light: false },
  classic_physique: { label: 'Classic Physique',        sex: 'male',   targetBodyFatPct: 6,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [8, 11], depleteCarbsGPerKg: 1.3, proteinGPerKg: 2.4, light: false },
  mens_physique:    { label: "Men's Physique",          sex: 'male',   targetBodyFatPct: 7,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [6, 9], depleteCarbsGPerKg: 1.5, proteinGPerKg: 2.3, light: false },
  womens_bb:        { label: "Women's Bodybuilding",    sex: 'female', targetBodyFatPct: 8,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [6, 9], depleteCarbsGPerKg: 1.4, proteinGPerKg: 2.2, light: false },
  womens_physique:  { label: "Women's Physique",        sex: 'female', targetBodyFatPct: 9,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [5, 8], depleteCarbsGPerKg: 1.5, proteinGPerKg: 2.2, light: false },
  figure:           { label: 'Figure',                  sex: 'female', targetBodyFatPct: 11, carbLoadGPerKg: { front: [4, 5], moderate: [3, 4], back: [2, 3] }, carbTotalBudgetGPerKg: [4.5, 7], depleteCarbsGPerKg: 1.6, proteinGPerKg: 2.2, light: false },
  bikini:           { label: 'Bikini',                  sex: 'female', targetBodyFatPct: 13, carbLoadGPerKg: { front: [3, 4], moderate: [2.5, 3], back: [2, 2.5] }, carbTotalBudgetGPerKg: [3.5, 5.5], depleteCarbsGPerKg: 1.8, proteinGPerKg: 2.0, light: true },
  wellness:         { label: 'Wellness',                sex: 'female', targetBodyFatPct: 14, carbLoadGPerKg: { front: [3, 4], moderate: [2.5, 3], back: [2, 2.5] }, carbTotalBudgetGPerKg: [3.5, 5.5], depleteCarbsGPerKg: 1.8, proteinGPerKg: 2.0, light: true },
};

export const CARB_DISTRIBUTION: Record<CarbLoadStrategy, number[]> = {
  front: [0.42, 0.35, 0.23],
  moderate: [0.25, 0.35, 0.40],
  back: [0.35, 0.65],
  undulating: [0.30, 0.20, 0.50],
  linear: [0.33, 0.33, 0.34],
  direct: [0.30, 0.28, 0.24, 0.18],
};

export const PHASES_BY_STRATEGY: Record<CarbLoadStrategy, PeakDayPhase[]> = {
  front: ['deplete_1', 'deplete_2', 'load_1', 'load_2', 'load_3', 'peak', 'show'],
  moderate: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  back: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'peak', 'show'],
  undulating: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  linear: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  direct: ['load_1', 'load_2', 'load_3', 'load_4', 'peak', 'peak_2', 'show'],
};

export const CONTEST_CATEGORY_LABELS: Record<BBContestCategory, string> = Object.fromEntries(
  (Object.keys(CATEGORY_PROFILES) as BBContestCategory[]).map((k) => [k, CATEGORY_PROFILES[k].label]),
) as Record<BBContestCategory, string>;

export const TAPER_VS_DELOAD_NOTE =
  '📉 Тапер держит вес (≥85%) и режет только объём — готовность к сцене. Делод роняет всё (вес ×0.6, RIR+3) — восстановление внутри цикла. У вас наложен тапер (Bell 2025).';

export const PREP_PHASE_LABELS: Record<PrepPhaseKey, string> = {
  preparation: 'Подготовка',
  final_preparation: 'Финальная подготовка',
  taper: 'Taper',
  peak_week: 'Peak week',
  show_day: 'Show day',
  post_show: 'Post-show',
};

export const PREP_PHASE_COLORS: Record<PrepPhaseKey, string> = {
  preparation: '#3b82f6',
  final_preparation: '#8b5cf6',
  taper: '#f59e0b',
  peak_week: '#ec4899',
  show_day: '#fbbf24',
  post_show: '#22c55e',
};
