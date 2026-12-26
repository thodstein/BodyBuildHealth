/**
 * arm-exercises-en.ts — EN-данные каталога ARM (167 упражнений: 94 базовых +
 * 73 ARM-R14 expansion из `src/core/exercise-catalog-arm.ts`).
 *
 * Источник: faithful EN-перевод полей каталога ARM (name / targetMuscle /
 * technique / comments) с терминологией армрестлинга и армлифтинга (hook /
 * toproll / press, pronation / supination / cupping / rising, back / side
 * pressure, Rolling Thunder / Apollon Axle / Saxon Bar и др. снаряды).
 * Новых фактов, норм и медицинских рекомендаций здесь нет.
 *
 * Модуль без времени, случайности и storage; locale по умолчанию следует
 * текущему `getLocale()` (RU при отсутствии/ошибке).
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { getLocale } from '../../data/interactions-labels';

export type ArmLocale = 'ru' | 'en';

export interface ArmExerciseEnFields {
  name: string;
  targetMuscle: string;
  technique: string;
  comments: string;
}

/** Локаль вывода: явный аргумент важнее текущей локали приложения. */
export function armExerciseLocale(locale?: ArmLocale): ArmLocale {
  if (locale === 'en') return 'en';
  if (locale === 'ru') return 'ru';
  try {
    return getLocale() === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
}

export const ARM_EXERCISES_EN: Record<string, ArmExerciseEnFields> = {
  // ——— 94 базовых упражнения каталога ARM ———
  wrist_curl_belt: {
    name: 'Wrist curl through a strap (belt)',
    targetMuscle: 'Wrist flexors (cup)',
    technique: 'Strap over the proximal phalanx of the index finger. The wrist does not collapse — keep it locked.',
    comments: 'Kuznetsov: strap over the phalanx, elbow angle <=120, wrist locked.',
  },
  wrist_curl_bb: {
    name: 'Wrist curl with barbell',
    targetMuscle: 'Wrist flexors',
    technique: 'Forearm on the bench, wrist hanging off. Curl toward yourself.',
    comments: 'Cup base. 4x6-8 heavy + 2x15 pump.',
  },
  wrist_curl_db: {
    name: 'Wrist curl with dumbbell',
    targetMuscle: 'Wrist flexors',
    technique: 'One arm at a time, forearm on the knee.',
    comments: 'One-sided cup.',
  },
  wrist_ext_bb: {
    name: 'Wrist extension with barbell',
    targetMuscle: 'Wrist extensors',
    technique: 'Palms down, extend toward yourself. High-rep for the burn.',
    comments: 'Flex/ext balance. High reps.',
  },
  riser_lift: {
    name: 'Riser lift (Judo belt + pin)',
    targetMuscle: 'Rising (fingers)',
    technique: 'Vertical handle, lift through the fingers (Devon Larratt).',
    comments: 'Rising — holding above the opponent.',
  },
  wrist_roller: {
    name: 'Wrist roller',
    targetMuscle: 'Wrist flexors/extensors',
    technique: 'Wind the weight up by rotating the wrists. Up and down = 1 set.',
    comments: 'Old-school forearm work.',
  },
  ulnar_dev: {
    name: 'Ulnar deviation',
    targetMuscle: 'Ulnar deviators',
    technique: 'Dumbbell along the body, wrist toward the pinky.',
    comments: 'Ulnar deviation.',
  },
  radial_dev: {
    name: 'Radial deviation',
    targetMuscle: 'Radial deviators',
    technique: 'Wrist toward the thumb.',
    comments: 'Radial deviation.',
  },
  pronation_cable: {
    name: 'Cable pronation (90°)',
    targetMuscle: 'Pronators',
    technique: 'Elbow at 90° by the torso, rotate inward. 5x5 heavy.',
    comments: 'Toproll. Does not replace supination!',
  },
  pronation_sledge: {
    name: 'Sledgehammer pronation',
    targetMuscle: 'Pronators',
    technique: 'Sledgehammer/lever, micro range, hold.',
    comments: 'Tendon density.',
  },
  pronation_pulses: {
    name: 'Pronation pulses (tendon)',
    targetMuscle: 'Pronators (tendon)',
    technique: 'Micro range, 15-20 pulses.',
    comments: 'Tendon conditioning.',
  },
  pronation_strap: {
    name: 'Strap pronation at the table',
    targetMuscle: 'Pronators',
    technique: 'Strap over the wrist, rotate toward the table.',
    comments: 'Table specificity.',
  },
  supination_cable: {
    name: 'Cable supination (drag to hip)',
    targetMuscle: 'Supinators',
    technique: 'Pull the elbow toward the hip + supination.',
    comments: 'Hook. Drag to hip.',
  },
  supination_hammer: {
    name: 'Hammer supination',
    targetMuscle: 'Supinators',
    technique: 'Hammer, rotate outward.',
    comments: 'Hook support.',
  },
  indian_clubs: {
    name: 'Indian clubs — pron/sup',
    targetMuscle: 'Pronators/supinators',
    technique: 'Light clubs 5 lbs, high-rep.',
    comments: 'Balance + blood flow.',
  },
  lever_top: {
    name: 'Levertop hold',
    targetMuscle: 'Pronators/supinators',
    technique: 'Hold the lever horizontal.',
    comments: 'Static hold.',
  },
  hammer_curl_thick: {
    name: 'Hammer curl with thick bar',
    targetMuscle: 'Brachialis',
    technique: 'Neutral grip, spine neutral as at the table.',
    comments: 'Hammer — brachialis.',
  },
  hammer_belt: {
    name: 'Strap hammer curl (over the phalanx)',
    targetMuscle: 'Brachialis + wrist',
    technique: 'Strap over the phalanx, elbow angle <=120, wrist locked.',
    comments: 'Kuznetsov: locking the wrist is mandatory.',
  },
  reverse_ez_curl: {
    name: 'EZ reverse curl',
    targetMuscle: 'Brachioradialis',
    technique: 'Pronated grip, strict.',
    comments: 'Double effect — wrist ext.',
  },
  incline_curl_db: {
    name: 'Incline dumbbell curl (emphasis: long head)',
    targetMuscle: 'Biceps (long head)',
    technique: 'Shoulder extended back on the incline, supinate upward.',
    comments:
      'Stretched position; Zabaleta-Korta 2023 (PMID 37559762): incline did not beat Scott for regional growth — the emphasis is conditional.',
  },
  preacher_curl_db: {
    name: 'Preacher curl (emphasis: short head)',
    targetMuscle: 'Biceps (short head)',
    technique: 'Shoulder on the pad, peak contraction without cheating.',
    comments:
      'Shortened position; Zabaleta-Korta 2023 (PMID 37559762): distal growth in the Scott group, but no difference between regions.',
  },
  zottman_curl: {
    name: 'Zottman curl',
    targetMuscle: 'Biceps + forearm',
    technique: 'Supinate up, pronate down.',
    comments: 'Biceps + brachioradialis.',
  },
  preacher_hammer: {
    name: 'Preacher hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Isolated, without cheating.',
    comments: 'Strict hammer.',
  },
  incline_hammer: {
    name: 'Incline hammer curl',
    targetMuscle: 'Biceps long head',
    technique: 'Stretched position.',
    comments: 'Lengthened.',
  },
  side_press_cable: {
    name: 'Cable side pressure',
    targetMuscle: 'Side pressure',
    technique: 'Elbow on the pad at table height, press perpendicular. Slowly! Humerus risk.',
    comments: 'Dangerous — progression <=10%/week, RIR>=2.',
  },
  side_press_table: {
    name: 'Side pressure at the table (isometric)',
    targetMuscle: 'Side pressure',
    technique: 'Push against a fixed rail for 10 s.',
    comments: 'Isometrics are safer than the cable.',
  },
  lat_drag_belt: {
    name: 'Lat drag with strap (to the wrist)',
    targetMuscle: 'Lats (back pressure)',
    technique: 'Strap around the wrist, pull toward yourself like a toproll start.',
    comments: 'Back pressure.',
  },
  row_strap_hip: {
    name: 'Strap row to the hip',
    targetMuscle: 'Lats',
    technique: 'Hand to the pocket, elbow tucked.',
    comments: 'Hook drag.',
  },
  landmine_row_under: {
    name: 'One-arm landmine row (supinated)',
    targetMuscle: 'Lats',
    technique: 'Supinated grip, mix heavy 5 + 12.',
    comments: 'Rising back pressure.',
  },
  internal_rotation_band: {
    name: 'Shoulder internal rotation (band)',
    targetMuscle: 'Rotator cuff',
    technique: 'High-rep 12-20, not to failure.',
    comments: 'Shoulder protection.',
  },
  external_rotation_band: {
    name: 'External rotation (band)',
    targetMuscle: 'Rotator cuff',
    technique: 'High-rep, controlled.',
    comments: 'Antagonist.',
  },
  table_pushdown_iso: {
    name: 'Isometric at the table 10 s',
    targetMuscle: 'Side pressure + wrist',
    technique: 'Elbow on the pad, press into a fixed stop for 10 s max.',
    comments: 'Isometric hold.',
  },
  hook_drag_cable: {
    name: 'Cable hook drag',
    targetMuscle: 'Brachialis + wrist',
    technique: 'Supination + pull toward yourself.',
    comments: 'Hook.',
  },
  anti_rotation_hold: {
    name: 'Anti-rotation (split stance)',
    targetMuscle: 'Core',
    technique: 'Cable pulls to the side, keep the torso square.',
    comments: 'Anchor.',
  },
  rolling_thunder: {
    name: 'Rolling Thunder (rotating handle)',
    targetMuscle: 'Support grip',
    technique: '60 mm rotating handle, DOH, no straps. One-arm pull.',
    comments: 'Support grip. WR 130.5 kg.',
  },
  apollon_axle: {
    name: 'Apollon Axle deadlift (2″ = 51 mm)',
    targetMuscle: 'Support grip',
    technique: '51 mm (2″) DOH, no straps/mixed grip. Weight is lower than a regular pull.',
    comments: 'Axle. 1x/week.',
  },
  saxon_bar: {
    name: 'Saxon Bar pull (3″ pinch)',
    targetMuscle: 'Pinch grip',
    technique: '3″ rectangle, two-hand pinch.',
    comments: 'Pinch.',
  },
  hub_pinch: {
    name: 'Hub pinch (IronMind Hub)',
    targetMuscle: 'Pinch grip',
    technique: 'Pinch the hub and hold.',
    comments: 'Hub.',
  },
  plate_pinch_hold: {
    name: 'Plate pinch hold',
    targetMuscle: 'Pinch grip',
    technique: 'Two plates smooth side out, hold 10-20 s.',
    comments: 'Pinch endurance.',
  },
  coc_gripper: {
    name: 'CoC gripper (crush)',
    targetMuscle: 'Crush grip',
    technique: 'Squeeze until the handles touch.',
    comments: 'Crush.',
  },
  silver_bullet_hold: {
    name: 'Silver Bullet hold',
    targetMuscle: 'Crush grip',
    technique: 'Hold a gripper with a pin loaded.',
    comments: 'Crush hold.',
  },
  farmer_walk_fat: {
    name: 'Farmer walk with Fat Gripz',
    targetMuscle: 'Support grip',
    technique: '20-30 m with thick handles.',
    comments: 'Support + legs.',
  },
  fat_gripz_curl: {
    name: 'Curl with Fat Gripz',
    targetMuscle: 'Grip + biceps',
    technique: 'Any curl with thick sleeves.',
    comments: 'Cheap armlifting start.',
  },
  towel_pullup: {
    name: 'Towel pull-up',
    targetMuscle: 'Support grip + lats',
    technique: 'Towel over the bar, DOH, no straps.',
    comments: 'Crush + brachioradialis.',
  },
  fat_bar_deadlift: {
    name: 'Fat bar deadlift 50 mm',
    targetMuscle: 'Support grip',
    technique: '50 mm bar, DOH, no straps/mixed grip.',
    comments: 'Axle lite.',
  },
  pinch_block_80: {
    name: 'Pinch Block 80 mm two-hand',
    targetMuscle: 'Pinch grip',
    technique: 'Wooden 80 mm block, two-hand pinch, pull.',
    comments: 'Pinch 80 — Saxon substitute when unavailable.',
  },
  excalibur_handle: {
    name: 'Excalibur 50 mm rotating',
    targetMuscle: 'Support grip',
    technique: 'One arm, 50 mm rotating handle, like RT but 50 mm.',
    comments: 'Excalibur.',
  },
  little_big_horn: {
    name: 'Little Big Horn cone',
    targetMuscle: 'Pinch grip',
    technique: 'Cone 76→50 mm, pinch, hold.',
    comments: 'Horn pinch.',
  },
  coc_trainer: {
    name: 'CoC Trainer (100 lb)',
    targetMuscle: 'Crush grip',
    technique: 'Trainer 100 lb, close.',
    comments: 'Crush level 1.',
  },
  coc_no1: {
    name: 'CoC No.1 (140 lb)',
    targetMuscle: 'Crush grip',
    technique: 'No.1 140 lb.',
    comments: 'Crush level 2.',
  },
  coc_no1_5: {
    name: 'CoC No.1.5 (167.5 lb)',
    targetMuscle: 'Crush grip',
    technique: 'No.1.5 167.5 lb.',
    comments: 'Crush level 3.',
  },
  coc_no2: {
    name: 'CoC No.2 (195 lb)',
    targetMuscle: 'Crush grip',
    technique: 'No.2 195 lb, competitive.',
    comments: 'Crush level 4, competitive.',
  },
  finger_containment_band: {
    name: 'Finger containment (band)',
    targetMuscle: 'Rising + fingers',
    technique: 'Band around the fingers, spread against resistance.',
    comments: 'Containment — do not let the fingers open.',
  },
  wrist_curl_behind: {
    name: 'Behind-the-back wrist curl',
    targetMuscle: 'Wrist flexors',
    technique: 'Standing, barbell behind the back, wrists curl toward yourself.',
    comments: 'Behind-back cup (StrengthLog).',
  },
  hammer_rope_cable: {
    name: 'Cable rope hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Rope, neutral grip.',
    comments: 'Rope hammer.',
  },
  reverse_curl_cable: {
    name: 'Cable reverse curl',
    targetMuscle: 'Brachioradialis',
    technique: 'Rope/straight bar, pronated.',
    comments: 'Cable reverse.',
  },
  side_belt_table: {
    name: 'Table side pressure with strap (safe)',
    targetMuscle: 'Side pressure',
    technique: 'Strap at the table, vector as in a match, not on the cable (champions moved away from the cable).',
    comments: 'Safe side — strap, not cable.',
  },
  cup_to_little: {
    name: 'Cup toward the pinky (working direction)',
    targetMuscle: 'Wrist flexors',
    technique: 'Wrist curl with a bias toward the pinky (Kuznetsov working direction).',
    comments: 'Working direction toward the little finger.',
  },
  cup_to_thumb: {
    name: 'Cup toward the thumb (working direction)',
    targetMuscle: 'Wrist flexors',
    technique: 'Wrist curl toward the thumb (working direction).',
    comments: 'Working direction toward the thumb.',
  },
  pron_high_strap: {
    name: 'High-torque strap pronation',
    targetMuscle: 'Pronators',
    technique: 'Strap, maximum rotation, 5×5 heavy.',
    comments: 'High torque pronation.',
  },
  sup_high_strap: {
    name: 'High-torque strap supination',
    targetMuscle: 'Supinators',
    technique: 'Strap, outward rotation, hook.',
    comments: 'High torque supination.',
  },
  ulnar_dev_heavy: {
    name: 'Ulnar heavy (dumbbell)',
    targetMuscle: 'Ulnar deviators',
    technique: 'Heavy dumbbell, toward the pinky, 6-8 reps.',
    comments: 'Ulnar heavy.',
  },
  radial_dev_heavy: {
    name: 'Radial heavy (dumbbell)',
    targetMuscle: 'Radial deviators',
    technique: 'Toward the thumb, heavy.',
    comments: 'Radial heavy.',
  },
  country_crush_2: {
    name: 'Country Crush 2" (ArmliftingUSA)',
    targetMuscle: 'Pinch grip',
    technique: '2" block, two-hand pinch, DOH.',
    comments: 'Country Crush 2" — WR Saxon 133 kg.',
  },
  country_crush_3: {
    name: 'Monster Crush 3" (ArmliftingUSA)',
    targetMuscle: 'Pinch grip',
    technique: '3" block, wide pinch.',
    comments: 'Monster Crush 3".',
  },
  grandfather_clock: {
    name: 'Grandfather Clock (vertical)',
    targetMuscle: 'Support grip',
    technique: 'Vertical pipe, DOH, no rotation.',
    comments: 'Grandfather Clock.',
  },
  raptor_3: {
    name: 'Raptor 3" (thick grip)',
    targetMuscle: 'Support grip',
    technique: '3" Raptor, DOH, thick.',
    comments: 'Raptor 3".',
  },
  inch_dumbbell: {
    name: 'Thomas Inch Dumbbell 78 kg',
    targetMuscle: 'Support grip',
    technique: '78 kg dumbbell, 2 3/8", one arm, no straps, 1 s hold.',
    comments: 'Inch — a classic.',
  },
  wrist_wrench_60: {
    name: 'Wrist Wrench 60 mm (2 3/8")',
    targetMuscle: 'Support grip',
    technique: 'Rotating 60 mm handle, like RT.',
    comments: 'Wrist Wrench.',
  },
  euro_pinch_2h: {
    name: 'Euro Pinch 2H (Armlifting)',
    targetMuscle: 'Pinch grip',
    technique: 'Two-hand pinch on Euro plates.',
    comments: 'Euro 2H.',
  },
  blockbuster_pinch: {
    name: 'Blockbuster Pinch (GripSport)',
    targetMuscle: 'Pinch grip',
    technique: '2 3/8" block, pinch.',
    comments: 'Blockbuster.',
  },
  anvil_hub: {
    name: 'Anvil Hub (Rogue Anvil)',
    targetMuscle: 'Pinch grip',
    technique: 'Anvil pinch, hub variation.',
    comments: 'Anvil.',
  },
  flask_1h: {
    name: 'The Flask 1H (Armlifting)',
    targetMuscle: 'Support grip',
    technique: 'One-hand Flask, rotating.',
    comments: 'Flask 1H.',
  },
  napalm_handle_60: {
    name: 'Napalm Nightmare 60 mm rolling',
    targetMuscle: 'Support grip',
    technique: '60 mm rolling handle, thumbless optional.',
    comments: 'Napalm 60 mm.',
  },
  sledge_choke: {
    name: 'Sledge Hammer Choke (GripTopz)',
    targetMuscle: 'Pronators',
    technique: 'Sledgehammer held at the end, hold horizontally (choke).',
    comments: 'Sledge Choke.',
  },
  wrist_ext_db: {
    name: 'Wrist extension with dumbbell',
    targetMuscle: 'Wrist extensors',
    technique: 'Forearm on the bench, palm down, extend toward yourself. 12–20 reps.',
    comments: 'One-arm ext — flex/ext balance and elbow injury prevention.',
  },
  wrist_ext_band: {
    name: 'Resistance band wrist extension',
    targetMuscle: 'Wrist extensors',
    technique: 'Band under the foot, extend with a 2 s control.',
    comments: 'Home extensor minimum (daily, not to failure).',
  },
  kingsmove_wrist_back: {
    name: 'Kingsmove: wrist back on cable',
    targetMuscle: 'Wrist extensors',
    technique: 'Strap over the wrist, extend (wrist back) under load — kingsmove position. Micro range, 2 s hold.',
    comments: 'Kingsmove specificity: the arm does not open up, the wrist holds extension. Combine with containment.',
  },
  kingsmove_hold_iso: {
    name: 'Kingsmove isometric (wrist back)',
    targetMuscle: 'Wrist extensors',
    technique: 'Hold the extended wrist against a band for 20–30 s, elbow on the pad.',
    comments: 'Kingsmove isometric — safer than the cable with elbow pain.',
  },
  riser_lift_db: {
    name: 'Dumbbell riser lift',
    targetMuscle: 'Rising (fingers)',
    technique: 'Dumbbell by the head, lift through the finger extensors, wrist level.',
    comments: 'Rising without a strap — accessible variation (StrengthLog).',
  },
  rising_hold_iso: {
    name: 'Rising hold (isometric)',
    targetMuscle: 'Rising (fingers)',
    technique: 'Band over the fingers, hold 20–30 s, wrist above elbow level.',
    comments: 'Rising isometric: hold the line at the start.',
  },
  finger_containment_hold: {
    name: 'Finger containment (hold)',
    targetMuscle: 'Rising + fingers',
    technique: 'Band opens the fingers, hold with closed fingers for 15–25 s (do not let them open).',
    comments: 'Containment: do not let the opponent open your fingers — the base of defense.',
  },
  scott_hook_curl: {
    name: 'Scott hook curl',
    targetMuscle: 'Supinators + biceps',
    technique: 'EZ/bar, supinated grip, pull toward the shoulder — the angle as in a table hook.',
    comments: 'Hook specificity: elbow flexor isolation + supination.',
  },
  hook_hold_iso: {
    name: 'Hook isometric (drag to hip)',
    targetMuscle: 'Supinators + wrist',
    technique: 'Band, supination + drag to the hip, hold 15–20 s.',
    comments: 'Hook drag isometric without a partner.',
  },
  side_press_db_bench: {
    name: 'Dumbbell side pressure (bench)',
    targetMuscle: 'Side pressure',
    technique:
      'Elbow on the bench at table height, press the dumbbell sideways along the attack vector. Slowly, RIR≥2.',
    comments: 'Safer than the cable: free weight + bench, lower humerus risk.',
  },
  side_hold_iso_pulley: {
    name: 'Cable side isometric hold',
    targetMuscle: 'Side pressure',
    technique: 'Hold 8–12 s in the starting vector, moderate weight (not maximum).',
    comments: 'Side isometric — axis control, fewer injuries than dynamic cable work.',
  },
  back_pressure_low_row: {
    name: 'Low row in table position',
    targetMuscle: 'Lats (back pressure)',
    technique:
      'Seated at the low pulley, strap over the wrist, pull to the hip with supination — back pressure vector.',
    comments: 'Back pressure without a friend: pull vector as in a toproll start.',
  },
  back_hold_table_iso: {
    name: 'Back-pressure hold (isometric)',
    targetMuscle: 'Lats (back pressure)',
    technique: 'Band anchored, pull toward yourself, hold 15–25 s.',
    comments: 'Back isometric — keep the elbow close to the torso.',
  },
  machine_wrist_curl: {
    name: 'Machine wrist curl',
    targetMuscle: 'Wrist flexors',
    technique: 'Forearm machine (or cable with a pad), full range, 12–15 reps.',
    comments: 'Gym cup variation without free weight (for beginners).',
  },
  machine_reverse_curl: {
    name: 'Machine reverse curl',
    targetMuscle: 'Brachioradialis',
    technique: 'Pronated grip, 12–15 reps, no swinging.',
    comments: 'Ext + brachioradialis, available in any gym.',
  },
  press_chain_pushdown: {
    name: 'Press chain: side pushdown',
    targetMuscle: 'Triceps (press chain)',
    technique: 'Cable at table height, elbow fixed, extend along the pressure vector (triceps push).',
    comments: 'Press strength = triceps + side pressure (Akimov school).',
  },
  kettlebell_hold: {
    name: 'Kettlebell handle hold',
    targetMuscle: 'Support grip',
    technique: 'Kettlebell by the handle, hold 30–60 s, shoulder relaxed.',
    comments: 'Support hold without special equipment (a kettlebell is in any gym).',
  },
  bodyweight_dead_hang: {
    name: 'Towel dead hang (grip)',
    targetMuscle: 'Support grip',
    technique: 'Towel over the bar, hang 20–40 s, keep the grip closed (do not slip).',
    comments: 'Bodyweight support-endurance — zero equipment.',
  },
  thumb_opposition_band: {
    name: 'Thumb opposition and abduction with band',
    targetMuscle: 'Thumb',
    technique: 'Gentle band abduction, full range, thumb control.',
    comments: 'Joint mobility for pinch implements.',
  },
  // ——— 73 упражнения ARM-R14 expansion ———
  hook_table_drag_band: {
    name: 'Hook: hip drag with band',
    targetMuscle: 'Supinators + lats (hook)',
    technique:
      'Band anchored to the side, elbow on support; supination and drag the elbow toward the hip as in a hook drag.',
    comments: 'Hook vector: supination and drag to the pocket without a partner.',
  },
  toproll_start_pull_cable: {
    name: 'Toproll: starting pull on cable',
    targetMuscle: 'Pronators + wrist (toproll)',
    technique:
      'Elbow at 90° on the pad, pronation against the cable; controlled starting pull for 5–8 reps with a 2-second pause at the top.',
    comments: 'Toproll start: pull from a pronated starting angle with moderate weight, no jerking.',
  },
  press_lock_barbell: {
    name: 'Press: elbow lock with barbell',
    targetMuscle: 'Triceps + side pressure (press)',
    technique:
      'Bar at table height, elbow on the pad; controlled short press into the lock for 6–8 reps with a 2-second pause.',
    comments: 'Press vector: triceps and elbow lock without long dynamic cable work.',
  },
  balanced_start_iso_band: {
    name: 'Balanced: start isometric (band)',
    targetMuscle: 'Core and wrist (balanced start)',
    technique:
      'Band pulls to the side, stance as at the table; hold the axis with the torso for 15–20 seconds without rotating.',
    comments: 'Balanced start: torso and wrist hold the axis in any vector.',
  },
  hook_wrist_lock_iso_band: {
    name: 'Hook: wrist lock (band)',
    targetMuscle: 'Wrist flexors + supinators (hook)',
    technique: 'Band pulls the wrist into extension, elbow on support; hold the flexed lock for 10–15 seconds.',
    comments: 'Hook lock: the wrist does not collapse, the elbow stays on support.',
  },
  toproll_rising_lock_band: {
    name: 'Toproll: rising lock (band)',
    targetMuscle: 'Rising + fingers (toproll)',
    technique: 'Band over the fingers, wrist above the elbow line; hold 10–15 seconds without lifting the shoulder.',
    comments: 'Toproll lock: rising without a strap, fingers hold the handle.',
  },
  press_chain_band_pushdown: {
    name: 'Press chain: band pushdown',
    targetMuscle: 'Triceps (press chain)',
    technique: 'Band anchored to the side, elbow close to the torso; extend along the pressure vector for 12–15 reps.',
    comments: 'Press chain at home: triceps works in the side vector.',
  },
  balanced_back_band_row: {
    name: 'Balanced: band hip row',
    targetMuscle: 'Lats (back pressure)',
    technique: 'Band anchored in front, supinated grip; pull to the hip with a 1-second hold, torso square.',
    comments: 'Balanced vector: pull and torso without leaning to one side.',
  },
  wrist_curl_rope_cable: {
    name: 'Cable rope wrist curl',
    targetMuscle: 'Wrist flexors',
    technique: 'Forearm on support, rope in the hands; wrist curl toward yourself through the full range.',
    comments: 'Cable cup: even load and a stretched phase at the bottom.',
  },
  wrist_curl_band: {
    name: 'Band wrist curl',
    targetMuscle: 'Wrist flexors',
    technique:
      'Band under the foot or in the hand, forearm on support; curl toward yourself with a 1-second pause, no jerking.',
    comments: 'Home cup: high-rep work not to failure.',
  },
  wrist_flex_fat_grip_db: {
    name: 'Wrist curl with Fat Gripz',
    targetMuscle: 'Wrist flexors + grip',
    technique: 'Thick Fat Gripz sleeve on the dumbbell, forearm on the bench; wrist control without rotation.',
    comments: 'Thick grip adds wrist stability.',
  },
  wrist_roller_db: {
    name: 'Dumbbell wrist roller',
    targetMuscle: 'Wrist flexors/extensors',
    technique: 'Strap on a bar with a dumbbell; wind up and unwind by rotating the wrists.',
    comments: 'Home forearm roller: wrist endurance.',
  },
  wrist_ext_rope_cable: {
    name: 'Cable rope wrist extension',
    targetMuscle: 'Wrist extensors',
    technique: 'Elbow on the bench, rope in a pronated grip; extend the wrist toward yourself with a 1-second pause.',
    comments: 'Cable flex/ext balance: high-rep volume.',
  },
  wrist_ext_plate_db: {
    name: 'Plate wrist extension',
    targetMuscle: 'Wrist extensors',
    technique: 'Hold a plate by the edge, forearm on the bench; extend the wrist without jerking.',
    comments: 'Accessible extensor volume: 15–20 reps.',
  },
  wrist_ext_kettlebell_bottom_up: {
    name: 'Kettlebell bottom-up hold (wrist)',
    targetMuscle: 'Wrist extensors + stabilizers',
    technique: 'Kettlebell bottom-up in a bent arm; hold vertical with the wrist for 10–20 seconds.',
    comments: 'Wrist stability in extension under load.',
  },
  wrist_ext_machine: {
    name: 'Machine wrist extension',
    targetMuscle: 'Wrist extensors',
    technique: 'Forearm on the machine pad; extend the wrist through full range.',
    comments: 'Gym extensor variation for beginners.',
  },
  pronation_db_rotations: {
    name: 'Pronation: short dumbbell rotations',
    targetMuscle: 'Pronators',
    technique:
      'Dumbbell by the head, elbow at 90° by the torso; short controlled inward rotations for 6–8 reps with a 1-second pause.',
    comments: 'Accessible pronation work with a dumbbell instead of a sledgehammer.',
  },
  pronation_machine_wrist: {
    name: 'Machine wrist pronation',
    targetMuscle: 'Pronators',
    technique: 'Machine handle, elbow on support; rotate inward with a controlled return.',
    comments: 'Gym pronation for technique control.',
  },
  pronation_kettlebell_bottom_up: {
    name: 'Pronation: kettlebell bottom-up',
    targetMuscle: 'Pronators + stabilizers',
    technique: 'Kettlebell bottom-up, elbow close to the torso; hold with a pronated wrist for 10–15 seconds.',
    comments: 'Pronation stability under load.',
  },
  supination_band_elbow: {
    name: 'Band supination by the torso',
    targetMuscle: 'Supinators',
    technique: 'Elbow at 90° by the torso, band in the hand; rotate outward with a 1-second pause.',
    comments: 'Home hook support: supination without free weight.',
  },
  supination_machine_handle: {
    name: 'Machine supination',
    targetMuscle: 'Supinators',
    technique: 'Machine handle, elbow on support; rotate outward with a controlled return.',
    comments: 'Gym supination for steady volume.',
  },
  cup_hold_iso_table: {
    name: 'Cup: wrist hold isometric',
    targetMuscle: 'Wrist flexors (cup)',
    technique: 'Band pulls the wrist into extension, elbow on the pad; hold the flexed wrist for 15–20 seconds.',
    comments: 'Cup isometric: do not let the wrist collapse into extension.',
  },
  cup_to_middle_cable: {
    name: 'Cable cup to the center',
    targetMuscle: 'Wrist flexors',
    technique: 'High pulley, forearm on support; wrist curl toward the center with a 1-second hold.',
    comments: 'Cup along your working angle: direction toward the center for your technique.',
  },
  cup_single_arm_cable: {
    name: 'One-arm cable cup',
    targetMuscle: 'Wrist flexors',
    technique: 'One hand on the cable handle, forearm on the bench; wrist curl through full range.',
    comments: 'One-arm cup: remove flexor asymmetry.',
  },
  rising_rope_cable: {
    name: 'Cable rising (finger pull)',
    targetMuscle: 'Rising (fingers)',
    technique: 'Cable in a finger loop, elbow on the pad; lift the wrist above the elbow line with a 2-second pause.',
    comments: 'Cable rising vector: finger pull without a strap.',
  },
  rising_kettlebell_fingers: {
    name: 'Rising: finger pull on kettlebell handle',
    targetMuscle: 'Rising (fingers)',
    technique:
      'Kettlebell by the handle, grip with the first phalanges; short wrist lifts for 6–8 reps with a 2-second pause.',
    comments: 'Rising finger endurance without special equipment.',
  },
  pron_sup_band_roll: {
    name: 'Band pronation/supination',
    targetMuscle: 'Pronators/supinators',
    technique: 'Band in the hand, elbow close to the torso; alternate inward and outward rotation with control.',
    comments: 'Home pron/sup warm-up and balance.',
  },
  hammer_cross_body_db: {
    name: 'Cross-body hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Neutral grip, curl toward the opposite shoulder without rotating the torso.',
    comments: 'Brachialis: cross-body hammer, isolated without jerking.',
  },
  hammer_curl_kettlebell: {
    name: 'Kettlebell hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Kettlebell by the handle with a neutral grip, elbow close to the torso; curl with a 1-second pause.',
    comments: 'Kettlebell hammer: brachialis and grip.',
  },
  hammer_machine_curl: {
    name: 'Machine hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Neutral handles, pads under the elbows; curl without swinging the torso.',
    comments: 'Gym brachialis isolation.',
  },
  hammer_band_curl: {
    name: 'Band hammer curl',
    targetMuscle: 'Brachialis',
    technique: 'Band under the foot, neutral grip; curl to the shoulder with a controlled return.',
    comments: 'Home hammer: brachialis without free weight.',
  },
  biceps_curl_barbell: {
    name: 'Barbell biceps curl',
    targetMuscle: 'Biceps',
    technique: 'Straight bar, elbows close to the torso; full curl without cheating with the lower back.',
    comments: 'Elbow flexor base: 8–12 reps.',
  },
  biceps_curl_cable: {
    name: 'Cable biceps curl',
    targetMuscle: 'Biceps',
    technique: 'Straight handle on the low pulley, elbows close to the torso; even load through the full range.',
    comments: 'Cable biceps: steady load without swinging.',
  },
  biceps_curl_band: {
    name: 'Band biceps curl',
    targetMuscle: 'Biceps',
    technique: 'Band under the feet, straight grip; curl without leaning the torso.',
    comments: 'Home biceps base: 12–20 reps.',
  },
  biceps_curl_ez_barbell: {
    name: 'EZ-bar biceps curl',
    targetMuscle: 'Biceps',
    technique: 'EZ bar, wrists turned comfortably, elbows close to the torso; curl without swinging.',
    comments: 'Elbow-friendly grip: base biceps volume.',
  },
  concentration_curl_db: {
    name: 'Concentration curl (dumbbell)',
    targetMuscle: 'Biceps (short head)',
    technique: 'Elbow against the inner thigh; curl to the peak without swinging.',
    comments: 'Shortened position: strict biceps isolation.',
  },
  spider_curl_db: {
    name: 'Spider curls',
    targetMuscle: 'Biceps (long head)',
    technique: 'Chest on an incline bench, arms hanging; strict curl without help from the shoulder.',
    comments: 'Stretched position without torso assistance.',
  },
  reverse_curl_db: {
    name: 'Dumbbell reverse curl',
    targetMuscle: 'Brachioradialis',
    technique: 'Pronated grip, elbows close to the torso; curl without rotating the wrist.',
    comments: 'Brachioradialis and wrist extensors.',
  },
  reverse_curl_band: {
    name: 'Band reverse curl',
    targetMuscle: 'Brachioradialis',
    technique: 'Band under the foot, pronated grip; curl with a 1-second pause, no jerking.',
    comments: 'Home brachioradialis volume.',
  },
  seated_back_pressure_cable: {
    name: 'Seated cable back pressure',
    targetMuscle: 'Lats (back pressure)',
    technique: 'Seated, knees braced; pull the handle to the hip with supination and a 1-second hold.',
    comments: 'Back pressure without a strap: pull vector to the hip.',
  },
  chest_supported_row_db_underhand: {
    name: 'Chest-supported dumbbell row (supinated)',
    targetMuscle: 'Lats + supination',
    technique: 'Chest on the bench, supinated grip; pull the elbow to the hip without rotating the torso.',
    comments: 'Supported back pressure: less load on the lower back.',
  },
  back_pressure_kettlebell_row: {
    name: 'Kettlebell row to the hip (back pressure)',
    targetMuscle: 'Lats (back pressure)',
    technique: 'Elbow on the bench, kettlebell in the hand; supinate and pull to the pocket with a 1-second pause.',
    comments: 'Back pressure with a kettlebell in the gym or at home.',
  },
  side_press_landmine_barbell: {
    name: 'Landmine side pressure (barbell)',
    targetMuscle: 'Side pressure',
    technique:
      'Elbow on the bench, barbell in the landmine; press sideways along the attack vector with RIR no lower than 2.',
    comments: 'Free weight: lower shoulder risk than the cable, but moderate progression.',
  },
  side_press_band_slow: {
    name: 'Band side pressure (slow tempo)',
    targetMuscle: 'Side pressure',
    technique: 'Band anchored to the side, elbow on support; slow sideways press for 3 seconds.',
    comments: 'Slow tempo reduces jerky shoulder load.',
  },
  side_press_machine: {
    name: 'Machine side pressure',
    targetMuscle: 'Side pressure',
    technique: 'Elbow on the machine pad; press along the vector with moderate weight, RIR no lower than 2.',
    comments: 'The machine sets the pressure axis — a safe start.',
  },
  shoulder_er_db_side_lying: {
    name: 'Side-lying external rotation (dumbbell)',
    targetMuscle: 'Rotator cuff',
    technique: 'Side-lying, elbow at 90° by the torso; rotate outward with a light dumbbell without lifting the elbow.',
    comments: 'ER:IR balance: external rotation lags behind in armwrestlers.',
  },
  shoulder_er_cable_90: {
    name: 'Cable external rotation (90°)',
    targetMuscle: 'Rotator cuff',
    technique: 'Elbow at 90° by the torso, cable to the side; rotate outward with a 2-second control.',
    comments: 'Cable ER: even load, not to failure.',
  },
  shoulder_face_pull_band: {
    name: 'Band face pull',
    targetMuscle: 'Rear delt + rotators',
    technique: 'Band at face height; pull to the chin while spreading the wrists, shoulder blades squeezed.',
    comments: 'Shoulder stability and posture: light high-rep volume.',
  },
  shoulder_ir_db_side_lying: {
    name: 'Side-lying internal rotation (dumbbell)',
    targetMuscle: 'Rotator cuff',
    technique: 'Side-lying, elbow at 90°; rotate inward with a 1-second pause in a comfortable range.',
    comments: 'IR emphasis: control without pain or failure.',
  },
  shoulder_ir_cable_90: {
    name: 'Cable internal rotation (90°)',
    targetMuscle: 'Rotator cuff',
    technique: 'Elbow at 90° by the torso, cable toward the belly; rotate inward slowly.',
    comments: 'Cable IR: moderate load, no jerking.',
  },
  pallof_press_cable: {
    name: 'Pallof press (cable anti-rotation)',
    targetMuscle: 'Core',
    technique: 'Standing side-on to the cable, press the handle forward and keep the torso square for 2 seconds.',
    comments: 'Core anchor: resist rotation during the press.',
  },
  anti_rot_band_press: {
    name: 'Band anti-rotation (standing)',
    targetMuscle: 'Core',
    technique: 'Band to the side, hands in front of the chest; hold 15–20 seconds without rotating the pelvis.',
    comments: 'Home core anchor: the band replaces the cable.',
  },
  hanging_knee_raise: {
    name: 'Hanging knee raise',
    targetMuscle: 'Core (abs) + grip',
    technique: 'Hang from the bar with an overhand grip; raise the knees to the chest without swinging.',
    comments: 'Core anchor and bar grip without extra weight.',
  },
  legs_anchor_goblet_squat: {
    name: 'Goblet squat (legs anchor)',
    targetMuscle: 'Legs and core (anchor)',
    technique: 'Kettlebell at the chest, feet shoulder-width; squat to a comfortable depth with a neutral spine.',
    comments: 'Legs anchor: basic stability and tone without specific wrist load.',
  },
  legs_anchor_deadlift_barbell: {
    name: 'Deadlift (legs anchor)',
    targetMuscle: 'Posterior chain (legs anchor)',
    technique: 'Pull the barbell from the floor or blocks with a neutral spine; grip without straps as tolerated.',
    comments: 'Legs and back anchor for side stability.',
  },
  legs_anchor_split_squat_db: {
    name: 'Dumbbell split squat (legs anchor)',
    targetMuscle: 'Legs (legs anchor)',
    technique: 'Dumbbells in hanging arms, step forward; lower the rear knee under control.',
    comments: 'One-sided base of legs and balance for the stance.',
  },
  rolling_thunder_thumbless: {
    name: 'Rolling Thunder thumbless (no thumb)',
    targetMuscle: 'Support grip',
    technique: 'Rolling Thunder 60 mm handle, thumb does not wrap; overhand pull without straps.',
    comments: 'Rolling Thunder without the thumb — harder on four fingers.',
  },
  rolling_thunder_deadlift: {
    name: 'Rolling Thunder deadlift (two hands)',
    targetMuscle: 'Support grip',
    technique: 'Two Rolling Thunder handles, overhand pull without straps; spine neutral.',
    comments: 'Support pull on the classic rotating handle.',
  },
  apollon_axle_fat_gripz: {
    name: 'Fat Gripz bar pull',
    targetMuscle: 'Support grip',
    technique: 'Fat Gripz sleeves on the bar, overhand grip without straps; weight lower than a regular pull.',
    comments: 'Fat Gripz turns a regular bar into a thick implement.',
  },
  apollon_axle_paused_pull: {
    name: 'Apollon Axle: paused pull at the top',
    targetMuscle: 'Support grip',
    technique: 'Thick 51 mm bar (Apollon Axle), overhand pull without straps; 2-second pause at the top on every rep.',
    comments: 'Axle with a top pause: grip at the peak without a mixed grip.',
  },
  double_overhand_barbell_dl: {
    name: 'Double-overhand barbell deadlift without straps',
    targetMuscle: 'Support grip',
    technique:
      'Barbell with an overhand grip and no straps; pull with moderate weight for 5–8 reps with a lockout hold at the top.',
    comments: 'Support base: regular bar, moderate weight and high volume.',
  },
  towel_hang_one_arm: {
    name: 'One-arm towel hang',
    targetMuscle: 'Support grip',
    technique: 'Towel over the bar, hang on one arm for 10–20 seconds; shoulder active.',
    comments: 'One-sided support hang on a towel.',
  },
  excalibur_double_pull: {
    name: 'Excalibur 50 mm two-hand pull',
    targetMuscle: 'Support grip',
    technique: 'Two Excalibur 50 mm handles, overhand pull without straps; control handle rotation on every rep.',
    comments: 'Two-hand Excalibur: total support volume.',
  },
  raptor_3_thumbless: {
    name: 'Raptor 3″ thumbless (no thumb)',
    targetMuscle: 'Support grip',
    technique: 'Raptor 3″ implement, thumb does not wrap; overhand pull without straps.',
    comments: 'Raptor 3″ without the thumb — four-finger training.',
  },
  ironmind_block_pinch: {
    name: 'IronMind Block pinch',
    targetMuscle: 'Pinch grip',
    technique: 'IronMind block, two-hand pinch; hold 5–10 seconds without slipping.',
    comments: 'IronMind Block — a pinch implement for the thumb.',
  },
  saxon_bar_1h: {
    name: 'One-arm Saxon Bar',
    targetMuscle: 'Pinch grip',
    technique: 'Saxon Bar with one arm, pinch by the edge; pull with a 2-second pause at the top.',
    comments: 'One-arm Saxon: one-sided pinch and tilt control.',
  },
  pinch_block_60: {
    name: 'Pinch Block 60 mm',
    targetMuscle: 'Pinch grip',
    technique: 'Wooden 60 mm block, two-hand pinch; pull or hold for 10 seconds.',
    comments:
      'Pinch Block 60 mm — an intermediate step to the 80 mm block; the IronMind Hub gives a similar pinch vector.',
  },
  plate_pinch_1h: {
    name: 'One-hand plate pinch',
    targetMuscle: 'Pinch grip',
    technique: 'Hold a plate by the edge with one hand; pinch and hold for 10–15 seconds.',
    comments: 'One-sided plate pinch: control thumb asymmetry.',
  },
  country_crush_1h: {
    name: 'One-arm Country Crush 2″',
    targetMuscle: 'Pinch grip',
    technique: 'Country Crush 2″ roller with one hand, pinch; pull with a hold at the top.',
    comments: 'One-arm Country Crush: independent implement stability.',
  },
  silver_bullet_no2: {
    name: 'Silver Bullet with CoC No.2 gripper',
    targetMuscle: 'Crush grip',
    technique: 'Silver Bullet pin in a CoC No.2 gripper; short squeezes with a 2–3 second hold, 6–8 reps.',
    comments: 'Crush work on the Silver Bullet with a working gripper.',
  },
  coc_no2_5: {
    name: 'CoC No.2.5 gripper (237.5 lb)',
    targetMuscle: 'Crush grip',
    technique: 'CoC No.2.5 gripper 237.5 lb; close until the handles touch with a 1-second hold.',
    comments: 'Crush step between No.2 and No.3: no frequent maxima.',
  },
  coc_no3: {
    name: 'CoC No.3 gripper (280 lb)',
    targetMuscle: 'Crush grip',
    technique: 'CoC No.3 gripper 280 lb; full-close technique with wrist control.',
    comments: 'Crush step No.3: only after a stable No.2.5.',
  },
  thumb_pinch_block: {
    name: 'Thumb pinch (block)',
    targetMuscle: 'Thumb',
    technique: 'The block is clamped with the thumb and palm; hold for 10 seconds.',
    comments: 'Thumb isolation for pinch implements.',
  },
};

const CATALOG_BY_ID = new Map(ARM_EXERCISES.map((e) => [e.id, e] as const));

/** EN-поля упражнения; null — если id неизвестен. */
export function armExerciseEn(id: string): ArmExerciseEnFields | null {
  if (typeof id !== 'string' || !id) return null;
  if (!ARM_EXERCISES_EN[id] || !CATALOG_BY_ID.has(id)) return null;
  return ARM_EXERCISES_EN[id];
}

/** Имя упражнения ARM: EN при locale==='en' (RU-фолбэк из каталога), иначе RU. */
export function armExerciseName(id: string, locale?: ArmLocale): string {
  const ex = CATALOG_BY_ID.get(id);
  const en = ARM_EXERCISES_EN[id];
  if (armExerciseLocale(locale) === 'en') return en?.name || ex?.name || '';
  return ex?.name || en?.name || '';
}

/** Целевая мышца/зона упражнения ARM: EN при locale==='en' (RU-фолбэк из каталога), иначе RU. */
export function armExerciseTargetMuscle(id: string, locale?: ArmLocale): string {
  const ex = CATALOG_BY_ID.get(id);
  const en = ARM_EXERCISES_EN[id];
  if (armExerciseLocale(locale) === 'en') return en?.targetMuscle || ex?.targetMuscle || '';
  return ex?.targetMuscle || en?.targetMuscle || '';
}
