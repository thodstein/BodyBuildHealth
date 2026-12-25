/**
 * exercise-biomech-3d-map.ts — catalogId основного каталога → slug упражнения
 * 3D-каталога биомеханики (public/biomechanics/exercises.json, 32 конфигурации).
 * Используется чипом «3D-разбор» в ExerciseMedia (deep-link на biomechanics_lab).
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
  clean: 'clean',
  snatch: 'snatch',
};
