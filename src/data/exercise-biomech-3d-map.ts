/**
 * exercise-biomech-3d-map.ts — catalogId основного каталога → slug упражнения
 * 3D-каталога биомеханики.
 *
 * - `EXERCISE_BIOMECH_3D_MAP` сохраняет обратную совместимость (25 прямых связей
 *   с флагманскими конфигурациями из `public/biomechanics/exercises.json`).
 * - `resolveBiomech3DSlugForCatalog(catalogId)` покрывает 100% основного каталога
 *   (`EXERCISE_CATALOG_FULL`) и каталога армспорта: возвращает точный флагманский slug,
 *   если он есть в `exercises.json`, или канонический slug упражнения для детерминированного
 *   3D-синтеза через `catalog-3d-adapter.ts`.
 */
import rawExercises from './biomechanics/exercises.json';

interface BuiltinExercisesStub {
  exercises?: Array<{ slug?: string }>;
}

const BUILTIN_SLUGS: ReadonlySet<string> = new Set(
  ((rawExercises as unknown as BuiltinExercisesStub).exercises ?? [])
    .map((e) => (typeof e?.slug === 'string' ? e.slug : ''))
    .filter(Boolean),
);

/**
 * Прямой словарь 25 базовых упражнений каталога → флагманские slug из exercises.json.
 * Не удалять и не добавлять несуществующие в `exercises.json` slug (проверяется тестом).
 */
export const EXERCISE_BIOMECH_3D_MAP: Record<string, string> = {
  squat: 'barbell_back_squat_high_bar',
  front_squat: 'front_squat',
  deadlift: 'conventional_deadlift',
  sumo_dl: 'sumo_deadlift',
  deadlift_romanian: 'romanian_deadlift',
  bulgarian_split_db: 'bulgarian_split_squat_dumbbell',
  bench_bar: 'barbell_bench_press_flat',
  incline_bar: 'incline_bench_press_30_45',
  ohp: 'overhead_press_standing',
  row_bar: 'barbell_row_bent_over',
  pullup: 'pull_up_pronated',
  dips_chest: 'parallel_bar_dip',
  lateral_raise: 'dumbbell_lateral_raise',
  curl_bar: 'barbell_curl_standing',
  tricep_pushdown_bar: 'triceps_pushdown_cable',
  lateral_raise_cable: 'cable_lateral_raise_lower_wrist',
  leg_ext: 'leg_extension_machine',
  seated_leg_curl: 'leg_curl_seated',
  lying_leg_curl: 'leg_curl_lying',
  pulldown: 'lat_pulldown_chest',
  push_press: 'push_press',
  clean_pull: 'clean_pull',
  snatch_pull: 'snatch_pull',
  split_jerk: 'split_jerk',
  snatch: 'snatch',
};

/**
 * Расширенные алиасы catalogId → кандидат(ы) флагманских slug (текущие 32 + расширяемые 64+).
 * Кандидат выбирается ТОЛЬКО если реально присутствует в актуальном `exercises.json`.
 */
export const CATALOG_FLAGSHIP_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // Существующие 32 флагмана, у которых id каталога отличается от slug
  bench_board: ['board_press'],
  deadlift_deficit: ['deficit_deadlift'],
  rack_pull: ['block_pull_deadlift'],
  leg_curl: ['leg_curl_lying'],
  leg_curl_seated_v2: ['leg_curl_seated'],
  squat_low_bar: ['barbell_back_squat_low_bar'],
  pause_squat: ['paused_back_squat'],
  paused_squat: ['paused_back_squat'],
  bench_pause: ['competition_bench_press_paused'],
  paused_bench: ['competition_bench_press_paused'],
  // Расширение Wave 2 (32 → 69 флагманов, активируются автоматически при появлении в exercises.json)
  leg_press: ['leg_press_45', 'leg_press'],
  hack_squat: ['hack_squat_machine', 'hack_squat'],
  goblet_squat: ['goblet_squat', 'goblet_squat_dumbbell'],
  hip_thrust: ['hip_thrust_barbell', 'barbell_hip_thrust', 'hip_thrust'],
  bench_db: ['dumbbell_bench_press_flat', 'dumbbell_bench_press'],
  incline_db: ['dumbbell_incline_press', 'incline_dumbbell_press', 'dumbbell_incline_bench_press'],
  fly_db: ['dumbbell_chest_fly', 'dumbbell_fly'],
  cable_fly: ['cable_crossover_fly', 'cable_crossover_high', 'cable_crossover', 'cable_fly'],
  pec_deck: ['pec_deck_fly', 'pec_deck'],
  decline_bar: ['decline_bench_press', 'barbell_decline_bench_press'],
  seated_row: ['seated_cable_row', 'cable_row_seated'],
  cable_row: ['seated_cable_row', 'cable_row_seated'],
  tbar_row: ['t_bar_row'],
  t_bar_row: ['t_bar_row'],
  row_db: ['dumbbell_one_arm_row', 'dumbbell_row_single_arm', 'dumbbell_row'],
  face_pull: ['face_pull_cable', 'face_pull'],
  rear_delt_fly: ['rear_delt_fly_dumbbell', 'rear_delt_fly'],
  upright_row: ['upright_row_barbell', 'upright_row'],
  curl_db: ['dumbbell_biceps_curl', 'dumbbell_curl_standing', 'dumbbell_curl'],
  hammer_curl: ['hammer_curl_dumbbell', 'hammer_curl'],
  preacher_curl: ['preacher_curl_ez', 'preacher_curl'],
  skullcrusher: ['skullcrusher_ez', 'skullcrusher'],
  french_press: ['skullcrusher_ez', 'overhead_triceps_extension_cable'],
  tricep_overhead: ['overhead_triceps_extension_cable', 'overhead_tricep_extension_cable', 'overhead_tricep_extension'],
  calf_raise: ['standing_calf_raise', 'calf_raise_standing'],
  calf_seated: ['seated_calf_raise', 'calf_raise_seated'],
  shrug_bar: ['barbell_shrug', 'shrug_barbell'],
  back_ext: ['hyperextension_45', 'hyperextension'],
  hyperextension: ['hyperextension_45', 'hyperextension'],
  hanging_leg: ['hanging_leg_raise'],
  lunge_walk: ['walking_lunge_dumbbell', 'walking_lunge'],
  step_up: ['step_up_dumbbell', 'step_up'],
  hang_snatch: ['hang_snatch'],
  power_clean: ['power_clean'],
  push_jerk: ['push_jerk'],
  wrist_curl_bb: ['barbell_wrist_curl', 'wrist_curl_barbell', 'wrist_curl'],
  pronation_belt: ['pronation_belt_pull'],
  pronation_strap: ['pronation_belt_pull'],
  rolling_thunder: ['rolling_thunder_lift', 'rolling_thunder'],
  axle_deadlift: ['apollon_axle_deadlift', 'axle_deadlift'],
  log_press: ['strongman_log_press', 'log_press'],
  atlas_stone_load: ['atlas_stone_load', 'atlas_stone'],
};

/** Нормализует произвольный идентификатор каталога в безопасный slug `[a-z0-9_]`. */
export function normalizeCatalogSlug(rawId: string): string {
  return String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Разрешает ЛЮБОЙ `catalogId` из `EXERCISE_CATALOG_FULL` / `ARM_EXERCISES` в валидный 3D-slug
 * (100% покрытие, никогда не возвращает null/пустую строку).
 *
 * Приоритет:
 * 1) Точное совпадение в `EXERCISE_BIOMECH_3D_MAP` (сохраняет все 25 исходных связей);
 * 2) Точное совпадение с флагманским slug в `exercises.json`;
 * 3) Активный кандидат из `CATALOG_FLAGSHIP_ALIASES`, присутствующий в `exercises.json`;
 * 4) Канонический нормализованный slug (`catalogId`) для универсального синтеза в `catalog-3d-adapter.ts`.
 */
export function resolveBiomech3DSlugForCatalog(catalogId: string, extraFlagshipSlugs?: ReadonlySet<string>): string {
  const raw = String(catalogId || '').trim();
  if (!raw) return 'barbell_back_squat_high_bar';

  const mapped = EXERCISE_BIOMECH_3D_MAP[raw];
  if (mapped) return mapped;

  const normalized = normalizeCatalogSlug(raw);
  if (!normalized) return 'barbell_back_squat_high_bar';

  if (EXERCISE_BIOMECH_3D_MAP[normalized]) return EXERCISE_BIOMECH_3D_MAP[normalized];

  const hasSlug = (s: string) => BUILTIN_SLUGS.has(s) || Boolean(extraFlagshipSlugs?.has(s));

  if (hasSlug(raw)) return raw;
  if (hasSlug(normalized)) return normalized;

  const candidates = CATALOG_FLAGSHIP_ALIASES[raw] ?? CATALOG_FLAGSHIP_ALIASES[normalized];
  if (candidates) {
    for (const cand of candidates) {
      if (hasSlug(cand)) return cand;
    }
  }

  return normalized;
}
