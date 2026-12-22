/**
 * strength-sport-lab-map.ts — SS-локальный слой алиасов к Exercise Lab приложения.
 *
 * Зачем: у ТА/стронга свои id (snatch, back_squat, farmers_walk_heavy…), а
 * справочники приложения (`EXERCISE_BIOMECHANICS_DB`, `TARGET_MUSCLE_DB`) —
 * общие BB-ключи. Прямой маппинг (`EXERCISE_ID_MAP`/`EXERCISE_TO_MUSCLE_KEY`)
 * покрывает только часть SS-id; здесь — честные алиасы на УЖЕ существующие
 * записи этих справочников для остальных.
 *
 * Правила:
 *  - никаких новых чисел/фактов: значения — только реальные id/ключи из
 *    `EXERCISE_BIOMECHANICS_DB` и `TARGET_MUSCLE_DB` (проверяется тестом);
 *  - соответствие — по семейству движения/паттерну/группе (не по названию
 *    «на глаз»): варианты приседа → back_squat/front_squat, тяги → deadlift_conventional,
 *    жимы → overhead_press/bench_press, переноски → farmer_walk, подъёмы с пола → deadlift_conventional;
 *  - нет разумного соответствия → записи нет (честный null): чистый рывок и его
 *    варианты (в справочнике нет записи рывка — не подменяем взятием), box_jump
 *    в биомеханике (нет плиометрической записи), plate_pinch в целевой мышце
 *    (в TARGET_MUSCLE_DB нет региона предплечья/хвата).
 */

/** SS id → id записи в EXERCISE_BIOMECHANICS_DB (только существующие id). */
export const SS_BIO_ALIAS: Record<string, string> = {
  // Взятие/толчок: в справочнике есть только power_clean из семейства взятия.
  clean_and_jerk: 'power_clean',
  hang_clean: 'power_clean',
  muscle_clean: 'power_clean',
  deficit_clean: 'power_clean',
  block_clean: 'power_clean',
  low_block_clean: 'power_clean',
  pause_clean: 'power_clean',
  sandbag_shoulder: 'power_clean',
  // Классические тяги — паттерн становой.
  snatch_pull: 'deadlift_conventional',
  clean_pull: 'deadlift_conventional',
  pause_pull: 'deadlift_conventional',
  deficit_pull: 'deadlift_conventional',
  // Швунги/жимы стоя — вертикальный жим; жим с пинов — горизонтальный жим.
  push_jerk: 'overhead_press',
  split_jerk: 'overhead_press',
  behind_neck_jerk: 'overhead_press',
  pause_jerk: 'overhead_press',
  log_press: 'overhead_press',
  axle_press: 'overhead_press',
  viking_press: 'overhead_press',
  circus_db_press: 'overhead_press',
  circus_db_medley: 'overhead_press',
  pin_press: 'bench_press',
  // Приседы/подседы.
  pause_squat: 'back_squat',
  tempo_squat: 'back_squat',
  jerk_dip: 'back_squat',
  jerk_recovery: 'back_squat',
  overhead_squat_v2: 'front_squat',
  snatch_balance: 'front_squat',
  // Становые варианты.
  axle_deadlift: 'deadlift_conventional',
  car_deadlift_18: 'deadlift_conventional',
  car_deadlift_side: 'deadlift_conventional',
  deadlift_max: 'deadlift_conventional',
  // Стронгмен: подъём/загрузка с пола — паттерн становой.
  atlas_stone_load: 'deadlift_conventional',
  atlas_stone_over_bar: 'deadlift_conventional',
  natural_stone_shoulder: 'deadlift_conventional',
  stone_lift: 'deadlift_conventional',
  sandbag_load: 'deadlift_conventional',
  sandbag_over_bar: 'deadlift_conventional',
  keg_over_bar: 'deadlift_conventional',
  keg_load: 'deadlift_conventional',
  tire_flip: 'deadlift_conventional',
  // Броски — взрывной hip-hinge (ближайшая запись — мах гирей).
  keg_toss: 'kettlebell_swing',
  sandbag_toss: 'kettlebell_swing',
  // Переноски (carry) — ближайшая запись farmer_walk; канат сидя — горизонтальная тяга.
  farmers_walk_heavy: 'farmer_walk',
  frame_carry: 'farmer_walk',
  husafell_carry: 'farmer_walk',
  conan_wheel: 'farmer_walk',
  shield_carry: 'farmer_walk',
  duck_walk: 'farmer_walk',
  truck_pull: 'farmer_walk',
  yoke_walk: 'farmer_walk',
  zercher_carry: 'farmer_walk',
  sandbag_carry: 'farmer_walk',
  sled_push_sprint: 'farmer_walk',
  plate_pinch: 'farmer_walk',
  arm_over_arm: 'seated_cable_row',
  dead_hang: 'pull_up',
  // Why-only аксессуары.
  db_shrug: 'shrug',
  rope_climb: 'pull_up',
  ab_rollout: 'ab_wheel',
  plank_walkout: 'plank',
  // PAR-7: аксессуары/прехаб — на существующие записи справочника.
  front_squat_pause: 'front_squat',
  clean_deadlift: 'deadlift_conventional',
  snatch_grip_rdl: 'romanian_deadlift',
  clean_high_pull: 'power_clean',
  split_squat: 'bulgarian_split_squat',
  step_down: 'step_up',
  glute_ham_raise: 'leg_curl',
  landmine_press_standing: 'overhead_press',
  renegade_row: 'single_arm_row',
  scapular_pullup: 'pull_up',
  reverse_fly: 'rear_delt_fly',
  cable_pullover_standing: 'lat_pulldown',
  hip_abduction_band: 'glute_bridge',
  band_pull_apart_overhead: 'face_pull',
  external_rotation: 'face_pull',
  toes_to_bar: 'hanging_leg_raise',
  overhead_carry: 'farmer_walk',
  front_rack_carry: 'farmer_walk',
  farmer_hold: 'farmer_walk',
  fat_grip_hold: 'farmer_walk',
};

/**
 * SS id → ключ региона в TARGET_MUSCLE_DB (только существующие ключи).
 * Регион выбирается по группе/паттерну движения из SS_EX_META и существующей
 * карте EXERCISE_TO_MUSCLE_KEY (сгибание/разгибание/тяга/жим).
 */
export const SS_TARGET_MUSCLE_ALIAS: Record<string, string> = {
  // Взятие: задняя цепь/hip-hinge (как rdl/sumo_dl → hamstrings).
  clean_and_jerk: 'hamstrings',
  hang_clean: 'hamstrings',
  power_clean: 'hamstrings',
  muscle_clean: 'hamstrings',
  deficit_clean: 'hamstrings',
  block_clean: 'hamstrings',
  low_block_clean: 'hamstrings',
  pause_clean: 'hamstrings',
  // Тяги классики — разгибатели спины (как deadlift/deadlift_snatch_grip → erector).
  snatch_pull: 'erector',
  clean_pull: 'erector',
  pause_pull: 'erector',
  deficit_pull: 'erector',
  // Вертикальный жим — передняя дельта; жим с пинов — грудь (как bench_bar → pec_mid).
  push_jerk: 'delt_anterior',
  split_jerk: 'delt_anterior',
  behind_neck_jerk: 'delt_anterior',
  pause_jerk: 'delt_anterior',
  log_press: 'delt_anterior',
  axle_press: 'delt_anterior',
  viking_press: 'delt_anterior',
  circus_db_press: 'delt_anterior',
  circus_db_medley: 'delt_anterior',
  pin_press: 'pec_mid',
  // Приседы/подседы и прыжок — квадрицепс (как squat/front_squat/leg_press → quad_lateralis).
  back_squat: 'quad_lateralis',
  front_squat_clean_grip: 'quad_lateralis',
  pause_squat: 'quad_lateralis',
  tempo_squat: 'quad_lateralis',
  jerk_dip: 'quad_lateralis',
  jerk_recovery: 'quad_lateralis',
  overhead_squat_v2: 'quad_lateralis',
  snatch_balance: 'quad_lateralis',
  box_jump: 'quad_lateralis',
  // Становые варианты/подъёмы с пола — разгибатели спины (как deadlift → erector).
  axle_deadlift: 'erector',
  car_deadlift_18: 'erector',
  car_deadlift_side: 'erector',
  deadlift_max: 'erector',
  atlas_stone_load: 'erector',
  atlas_stone_over_bar: 'erector',
  natural_stone_shoulder: 'erector',
  stone_lift: 'erector',
  sandbag_shoulder: 'erector',
  sandbag_load: 'erector',
  sandbag_over_bar: 'erector',
  keg_over_bar: 'erector',
  keg_load: 'erector',
  tire_flip: 'erector',
  // Броски — задняя цепь/hip-hinge.
  keg_toss: 'hamstrings',
  sandbag_toss: 'hamstrings',
  // Переноски — трапеции/хват (как farmer_walk bio: трапеции/предплечья/кор).
  farmers_walk_heavy: 'trap_upper',
  frame_carry: 'trap_upper',
  husafell_carry: 'trap_upper',
  conan_wheel: 'trap_upper',
  shield_carry: 'trap_upper',
  duck_walk: 'trap_upper',
  truck_pull: 'trap_upper',
  yoke_walk: 'trap_upper',
  zercher_carry: 'trap_upper',
  sandbag_carry: 'trap_upper',
  // Канат/сани: тяга — широчайшие, толкание — квадрицепс.
  arm_over_arm: 'lat_lower',
  sled_drag: 'lat_lower',
  sled_push_sprint: 'quad_lateralis',
  sled_push: 'quad_lateralis',
  dead_hang: 'lat_upper',
  // Why-only аксессуары.
  db_shrug: 'trap_upper',
  tricep_pushdown: 'triceps_lateral',
  rope_climb: 'lat_upper',
  ab_rollout: 'abs_lower',
  plank: 'abs_upper',
  plank_walkout: 'abs_upper',
  hanging_leg_raise: 'abs_lower',
  kettlebell_swing: 'hamstrings',
  // PAR-7: аксессуары/прехаб — целевые регионы из TARGET_MUSCLE_DB.
  front_squat_pause: 'quad_lateralis',
  clean_deadlift: 'erector',
  snatch_grip_rdl: 'hamstrings',
  clean_high_pull: 'trap_upper',
  split_squat: 'quad_lateralis',
  step_down: 'quad_lateralis',
  glute_ham_raise: 'hamstrings',
  landmine_press_standing: 'delt_anterior',
  renegade_row: 'lat_lower',
  scapular_pullup: 'rhomboid',
  reverse_fly: 'delt_posterior',
  cable_pullover_standing: 'lat_upper',
  hip_abduction_band: 'glutes',
  band_pull_apart_overhead: 'delt_posterior',
  external_rotation: 'delt_posterior',
  toes_to_bar: 'abs_lower',
  overhead_carry: 'trap_upper',
  front_rack_carry: 'trap_upper',
  farmer_hold: 'trap_upper',
  fat_grip_hold: 'trap_upper',
};
