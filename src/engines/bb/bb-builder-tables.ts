/**
 * bb-builder-tables.ts — статические таблицы соответствий, весовых ориентиров
 * и приоритетов инвентаря, вынесенные из `bb-builder.engine.ts`.
 */

/** Приоритет инвентаря по фазе периодизации. */
export const PHASE_EQUIPMENT_PREF: Record<string, string[]> = {
  accumulation: ['cable', 'dumbbell', 'machine', 'barbell'],
  intensification: ['barbell', 'machine', 'dumbbell', 'cable'],
  peaking: ['barbell', 'machine', 'dumbbell', 'cable'],
  deload: ['cable', 'bodyweight', 'dumbbell', 'machine'],
  resensitization: ['cable', 'dumbbell', 'machine', 'barbell'],
  metabolite: ['cable', 'dumbbell', 'machine'],
};

/** Маппинг гранулярных зон отстающих мышц к каноническим ключам BB-объёма. */
export const WEAK_TO_MUSCLE: Record<string, string> = {
  chest: 'chest',
  chest_upper: 'chest',
  chest_lower: 'chest',
  chest_mid: 'chest',
  upper_back: 'back',
  rear_delts: 'shoulders',
  back: 'back',
  back_width: 'back',
  back_thickness: 'back',
  shoulders: 'shoulders',
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
  quads: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  abs: 'abs',
  traps: 'traps',
  lower_back: 'hamstrings',
  neck: 'traps',
  adductor: 'glutes',
};

/** Реалистичные значения workMax по умолчанию (кг) при отсутствии пользовательского ввода. */
export const DEFAULT_WORKMAX: Record<string, number> = {
  chest: 100,
  back: 120,
  shoulders: 70,
  arms: 50,
  quads: 140,
  hamstrings: 100,
  glutes: 150,
  calves: 90,
  abs: 80,
  traps: 90,
  delt_front: 70,
  delt_mid: 70,
  delt_rear: 70,
  forearms: 45,
  biceps: 45,
  triceps: 50,
  lower_back: 120,
  neck: 70,
  legs: 140,
  core: 80,
};
