/**
 * exercise-media-map.ts — соответствие 121 упражнения ТА/стронга (strength-sport) к медиа-источникам.
 * Приоритет: видео namnq → 2 кадра LibreFit WebP; variant=true — базовая/вариантная демонстрация,
 * а не точная копия упражнения (подпись показывается в UI).
 */
export interface StrengthExerciseMediaRef {
  kind: 'namnq' | 'librefit';
  ref: string;
  variant?: boolean;
  note?: string;
}
export const STRENGTH_EXERCISE_MEDIA_MAP: Record<string, StrengthExerciseMediaRef> = {
  ab_rollout: {
    kind: 'namnq',
    ref: 'abdominal-barbell-rollouts',
  },
  arm_over_arm: {
    kind: 'librefit',
    ref: 'Seated_One-arm_Cable_Pulley_Rows',
    variant: true,
    note: 'тяга к себе сидя (база)',
  },
  atlas_stone_load: {
    kind: 'librefit',
    ref: 'Atlas_Stone_Trainer',
    variant: true,
    note: 'атлас-камень',
  },
  atlas_stone_over_bar: {
    kind: 'librefit',
    ref: 'Atlas_Stones',
    variant: true,
    note: 'атлас-камень',
  },
  axle_deadlift: {
    kind: 'librefit',
    ref: 'Axle_Deadlift',
  },
  axle_press: {
    kind: 'librefit',
    ref: 'Push_Press',
    variant: true,
    note: 'жимовой швунг (база для акселя)',
  },
  back_squat: {
    kind: 'namnq',
    ref: 'barbell-back-squat',
  },
  band_pull_apart_overhead: {
    kind: 'librefit',
    ref: 'Band_Pull_Apart',
    variant: true,
    note: 'разведение эспандера (вариант)',
  },
  behind_neck_jerk: {
    kind: 'librefit',
    ref: 'Push_Press_-_Behind_the_Neck',
    variant: true,
    note: 'жим из-за головы (база)',
  },
  bench_bar: {
    kind: 'namnq',
    ref: 'barbell-bench-press',
  },
  block_clean: {
    kind: 'librefit',
    ref: 'Clean_from_Blocks',
  },
  block_snatch: {
    kind: 'librefit',
    ref: 'Snatch_from_Blocks',
  },
  box_jump: {
    kind: 'librefit',
    ref: 'Box_Jump_Multiple_Response',
    variant: true,
    note: 'прыжок на тумбу (серия)',
  },
  bulgarian_split: {
    kind: 'namnq',
    ref: 'bulgarian-split-squat',
  },
  cable_pullover_standing: {
    kind: 'namnq',
    ref: 'straight-arm-lat-pull-down',
    variant: true,
    note: 'прямые руки на блоке',
  },
  calf_raise: {
    kind: 'namnq',
    ref: 'standing-machine-calf-raise',
  },
  car_deadlift_18: {
    kind: 'librefit',
    ref: 'Car_Deadlift',
  },
  car_deadlift_side: {
    kind: 'librefit',
    ref: 'Car_Deadlift',
    variant: true,
    note: 'автодедлифт (база)',
  },
  circus_db_medley: {
    kind: 'librefit',
    ref: 'Circus_Bell',
    variant: true,
    note: 'цирковая гантель (база)',
  },
  circus_db_press: {
    kind: 'librefit',
    ref: 'Circus_Bell',
    variant: true,
    note: 'цирковая гантель (база)',
  },
  clean_and_jerk: {
    kind: 'librefit',
    ref: 'Clean_and_Jerk',
  },
  clean_deadlift: {
    kind: 'librefit',
    ref: 'Clean_Deadlift',
  },
  clean_high_pull: {
    kind: 'librefit',
    ref: 'Clean_Pull',
    variant: true,
    note: 'толчковая тяга (база)',
  },
  clean_pull: {
    kind: 'librefit',
    ref: 'Clean_Pull',
  },
  conan_wheel: {
    kind: 'librefit',
    ref: 'Conans_Wheel',
  },
  db_press: {
    kind: 'namnq',
    ref: 'dumbbell-bench-press',
    variant: true,
    note: 'жим гантелей лёжа',
  },
  db_shrug: {
    kind: 'namnq',
    ref: 'dumbbell-shrug',
  },
  dead_hang: {
    kind: 'librefit',
    ref: 'Hanging_Leg_Raise',
    variant: true,
    note: 'вис на перекладине (база)',
  },
  deadlift: {
    kind: 'namnq',
    ref: 'deadlifts',
  },
  deadlift_max: {
    kind: 'namnq',
    ref: 'deadlifts',
    variant: true,
    note: 'становая тяга (макс-усилие)',
  },
  deficit_clean: {
    kind: 'librefit',
    ref: 'Clean_Deadlift',
    variant: true,
    note: 'толчковая тяга с дефицита',
  },
  deficit_pull: {
    kind: 'librefit',
    ref: 'Deficit_Deadlift',
    variant: true,
    note: 'тяга с дефицита',
  },
  deficit_snatch: {
    kind: 'librefit',
    ref: 'Snatch_Deadlift',
    variant: true,
    note: 'рывковая тяга (дефицит)',
  },
  duck_walk: {
    kind: 'librefit',
    ref: 'Bear_Crawl_Sled_Drags',
    variant: true,
    note: 'низкая локомоция с нагрузкой',
  },
  external_rotation: {
    kind: 'namnq',
    ref: 'bench-supported-dumbbell-external-rotation',
  },
  face_pull: {
    kind: 'namnq',
    ref: 'cable-face-pull',
  },
  farmer_hold: {
    kind: 'librefit',
    ref: 'Farmers_Walk',
    variant: true,
    note: 'удержание фермерского снаряда',
  },
  farmers_walk_heavy: {
    kind: 'namnq',
    ref: 'farmers-walk',
  },
  fat_grip_hold: {
    kind: 'librefit',
    ref: 'Standing_Olympic_Plate_Hand_Squeeze',
    variant: true,
    note: 'удержание блина кистью',
  },
  frame_carry: {
    kind: 'librefit',
    ref: 'Rickshaw_Carry',
    variant: true,
    note: 'переноска рамы',
  },
  front_rack_carry: {
    kind: 'librefit',
    ref: 'Front_Squat_Clean_Grip',
    variant: true,
    note: 'фронт-стойка',
  },
  front_squat: {
    kind: 'namnq',
    ref: 'front-squat',
  },
  front_squat_clean_grip: {
    kind: 'librefit',
    ref: 'Front_Squat_Clean_Grip',
  },
  front_squat_pause: {
    kind: 'librefit',
    ref: 'Front_Barbell_Squat',
    variant: true,
    note: 'фронтальный присед (пауза)',
  },
  glute_ham_raise: {
    kind: 'namnq',
    ref: 'glute-ham-raise',
  },
  good_morning: {
    kind: 'namnq',
    ref: 'good-mornings',
  },
  hack_squat: {
    kind: 'namnq',
    ref: 'machine-hack-squat',
  },
  hammer_curl: {
    kind: 'namnq',
    ref: 'standing-hammer-curl',
  },
  hang_clean: {
    kind: 'librefit',
    ref: 'Hang_Clean',
  },
  hang_snatch: {
    kind: 'librefit',
    ref: 'Hang_Snatch',
  },
  hanging_leg_raise: {
    kind: 'librefit',
    ref: 'Hanging_Leg_Raise',
  },
  high_hang_snatch: {
    kind: 'librefit',
    ref: 'Hang_Snatch',
    variant: true,
    note: 'рывок с виса (высокий вис)',
  },
  hip_abduction_band: {
    kind: 'namnq',
    ref: 'cable-hip-abduction',
    variant: true,
    note: 'отведение бедра (вариант: блок)',
  },
  hip_thrust: {
    kind: 'namnq',
    ref: 'barbell-hip-thrust',
  },
  husafell_carry: {
    kind: 'librefit',
    ref: 'Suitcase_Carry',
    variant: true,
    note: 'переноска снаряда (база)',
  },
  jerk_dip: {
    kind: 'librefit',
    ref: 'Jerk_Dip_Squat',
  },
  jerk_recovery: {
    kind: 'librefit',
    ref: 'Split_Jerk',
    variant: true,
    note: 'вставание из ножниц (база)',
  },
  keg_load: {
    kind: 'librefit',
    ref: 'Keg_Load',
  },
  keg_over_bar: {
    kind: 'librefit',
    ref: 'Keg_Load',
    variant: true,
    note: 'бочка (база)',
  },
  keg_toss: {
    kind: 'librefit',
    ref: 'Keg_Load',
    variant: true,
    note: 'бочка (база)',
  },
  kettlebell_swing: {
    kind: 'librefit',
    ref: 'One-Arm_Kettlebell_Swings',
    variant: true,
    note: 'мах гирей одной рукой',
  },
  landmine_press_standing: {
    kind: 'librefit',
    ref: 'Landmine_Linear_Jammer',
    variant: true,
    note: 'жим лэндмайна (база)',
  },
  lateral_raise: {
    kind: 'namnq',
    ref: 'dumbbell-lateral-raise',
  },
  leg_press: {
    kind: 'namnq',
    ref: 'leg-press',
  },
  log_press: {
    kind: 'librefit',
    ref: 'Log_Lift',
  },
  low_block_clean: {
    kind: 'librefit',
    ref: 'Clean_from_Blocks',
    variant: true,
    note: 'взятие с блоков (низкие)',
  },
  muscle_clean: {
    kind: 'librefit',
    ref: 'Power_Clean',
    variant: true,
    note: 'силовое взятие (база)',
  },
  muscle_snatch: {
    kind: 'librefit',
    ref: 'Muscle_Snatch',
  },
  natural_stone_shoulder: {
    kind: 'librefit',
    ref: 'Atlas_Stone_Trainer',
    variant: true,
    note: 'атлас-камень (база)',
  },
  ohp: {
    kind: 'namnq',
    ref: 'military-press',
  },
  ohp_seated: {
    kind: 'librefit',
    ref: 'Seated_Barbell_Military_Press',
  },
  overhead_carry: {
    kind: 'librefit',
    ref: 'Suitcase_Carry',
    variant: true,
    note: 'переноска снаряда (база)',
  },
  overhead_squat_v2: {
    kind: 'librefit',
    ref: 'Overhead_Squat',
  },
  pause_clean: {
    kind: 'librefit',
    ref: 'Clean',
    variant: true,
    note: 'взятие (пауза у колен)',
  },
  pause_jerk: {
    kind: 'librefit',
    ref: 'Split_Jerk',
    variant: true,
    note: 'толчок в ножницы (пауза)',
  },
  pause_pull: {
    kind: 'librefit',
    ref: 'Clean_Pull',
    variant: true,
    note: 'толчковая тяга (пауза)',
  },
  pause_snatch: {
    kind: 'librefit',
    ref: 'Snatch',
    variant: true,
    note: 'рывок (пауза)',
  },
  pause_squat: {
    kind: 'librefit',
    ref: 'Barbell_Squat',
    variant: true,
    note: 'присед (пауза внизу)',
  },
  pin_press: {
    kind: 'librefit',
    ref: 'Pin_Presses',
  },
  plank: {
    kind: 'librefit',
    ref: 'Plank',
  },
  plank_walkout: {
    kind: 'librefit',
    ref: 'Plank',
    variant: true,
    note: 'планка (выходы)',
  },
  plate_pinch: {
    kind: 'librefit',
    ref: 'Plate_Pinch',
  },
  power_clean: {
    kind: 'librefit',
    ref: 'Power_Clean',
  },
  power_snatch: {
    kind: 'librefit',
    ref: 'Power_Snatch',
  },
  pullup: {
    kind: 'namnq',
    ref: 'wide-grip-pull-up',
  },
  push_jerk: {
    kind: 'librefit',
    ref: 'Power_Jerk',
    variant: true,
    note: 'толчковый швунг (power jerk)',
  },
  push_press: {
    kind: 'librefit',
    ref: 'Push_Press',
  },
  rdl: {
    kind: 'librefit',
    ref: 'Romanian_Deadlift',
  },
  renegade_row: {
    kind: 'librefit',
    ref: 'Alternating_Renegade_Row',
  },
  reverse_fly: {
    kind: 'namnq',
    ref: 'dumbbell-reverse-fly-on-incline-bench',
    variant: true,
    note: 'разводка на заднюю дельту (вариант)',
  },
  rope_climb: {
    kind: 'librefit',
    ref: 'Rope_Climb',
  },
  row_bar: {
    kind: 'namnq',
    ref: 'bent-over-row',
  },
  row_db: {
    kind: 'namnq',
    ref: 'tripod-dumbbell-row',
  },
  sandbag_carry: {
    kind: 'librefit',
    ref: 'Sandbag_Load',
    variant: true,
    note: 'мешок (база)',
  },
  sandbag_load: {
    kind: 'librefit',
    ref: 'Sandbag_Load',
  },
  sandbag_over_bar: {
    kind: 'librefit',
    ref: 'Sandbag_Load',
    variant: true,
    note: 'мешок через планку',
  },
  sandbag_shoulder: {
    kind: 'librefit',
    ref: 'Sandbag_Load',
    variant: true,
    note: 'мешок на плечо',
  },
  sandbag_toss: {
    kind: 'librefit',
    ref: 'Sandbag_Load',
    variant: true,
    note: 'мешок (база)',
  },
  scapular_pullup: {
    kind: 'librefit',
    ref: 'Scapular_Pull-Up',
  },
  shield_carry: {
    kind: 'librefit',
    ref: 'Suitcase_Carry',
    variant: true,
    note: 'переноска снаряда (база)',
  },
  sled_drag: {
    kind: 'librefit',
    ref: 'Sled_Drag_-_Harness',
  },
  sled_push: {
    kind: 'librefit',
    ref: 'Sled_Push',
  },
  sled_push_sprint: {
    kind: 'librefit',
    ref: 'Prowler_Sprint',
  },
  snatch: {
    kind: 'librefit',
    ref: 'Snatch',
  },
  snatch_balance: {
    kind: 'librefit',
    ref: 'Snatch_Balance',
  },
  snatch_grip_rdl: {
    kind: 'librefit',
    ref: 'Snatch_Deadlift',
    variant: true,
    note: 'рывковая тяга рывковым хватом',
  },
  snatch_pull: {
    kind: 'librefit',
    ref: 'Snatch_Pull',
  },
  split_jerk: {
    kind: 'librefit',
    ref: 'Split_Jerk',
  },
  split_squat: {
    kind: 'librefit',
    ref: 'Split_Squat_with_Dumbbells',
    variant: true,
    note: 'сплит-присед (с гантелями)',
  },
  squat: {
    kind: 'librefit',
    ref: 'Barbell_Squat',
  },
  step_down: {
    kind: 'librefit',
    ref: 'Dumbbell_Step_Ups',
    variant: true,
    note: 'шаги на тумбу (обратное движение)',
  },
  stone_lift: {
    kind: 'librefit',
    ref: 'Atlas_Stone_Trainer',
    variant: true,
    note: 'камень (база)',
  },
  sumo_dl: {
    kind: 'librefit',
    ref: 'Sumo_Deadlift',
  },
  tempo_squat: {
    kind: 'librefit',
    ref: 'Barbell_Squat',
    variant: true,
    note: 'присед (темп 3-0-1)',
  },
  tire_flip: {
    kind: 'librefit',
    ref: 'Tire_Flip',
  },
  toes_to_bar: {
    kind: 'librefit',
    ref: 'Hanging_Leg_Raise',
    variant: true,
    note: 'подъём ног в висе (база)',
  },
  tricep_pushdown: {
    kind: 'namnq',
    ref: 'cable-tricep-extension-with-v-bar',
  },
  truck_pull: {
    kind: 'librefit',
    ref: 'Backward_Drag',
    variant: true,
    note: 'тяга с упряжью (база)',
  },
  viking_press: {
    kind: 'librefit',
    ref: 'Machine_Shoulder_Military_Press',
    variant: true,
    note: 'жим в тренажёре (база)',
  },
  yoke_walk: {
    kind: 'librefit',
    ref: 'Yoke_Walk',
  },
  zercher_carry: {
    kind: 'librefit',
    ref: 'Zercher_Squats',
    variant: true,
    note: 'зерчер-присед (хват/база)',
  },
} as const;
export const STRENGTH_EXERCISE_MEDIA_TOTAL = 121;
