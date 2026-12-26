/**
 * arm-programs-en.ts — EN-словарь каталога готовых ARM-программ (64) и
 * единой библиотеки ARM-программ (27 циклов + 20 сплитов = 47 записей).
 *
 * RU остаётся источником/дефолтом: этот модуль только отдаёт EN-тексты и
 * helper-функции с fallback на RU, не меняя данные движка и не добавляя
 * медицинских фактов/доз. Все строки — тренировочная терминология
 * армрестлинга/армлифтинга; provenance-пометки сохраняют честный статус
 * «практика/методика проекта, не медицинская норма и не клиническое исследование».
 */
import type { ArmGoal, ArmLevel, ArmPhase, ArmTechnique } from '../engines/arm/arm-types';
import type {
  ArmProgramEquipmentProfile,
  ArmProgramProvenanceKind,
  ArmReadyProgramSegment,
} from '../engines/arm/arm-ready-program.types';

export type ArmUiLocale = 'ru' | 'en';

export interface ArmReadyProgramSessionEn {
  title: string;
  focus: string;
}

export interface ArmReadyProgramEn {
  id: string;
  segment: ArmReadyProgramSegment;
  title: string;
  subtitle: string;
  description: string;
  focus: string;
  whyForWhom: string[];
  tradeoffs: string[];
  provenance: { kind: ArmProgramProvenanceKind; note: string };
  provenanceNote: string;
  tags: string[];
  weeks: number;
  daysPerWeek: number;
  sessionMinutes: number;
  goals: ArmGoal[];
  levels: ArmLevel[];
  techniques: ArmTechnique[];
  equipmentProfiles: ArmProgramEquipmentProfile[];
  sessions: ArmReadyProgramSessionEn[];
}

export interface ArmProgramLibraryEntryEn {
  id: string;
  title: string;
  /** Алиас title (исходное поле цикла/сплита — name). */
  name: string;
  description: string;
  tags: string[];
}

export type ArmProgramEntryLike =
  | {
      id: string;
      title?: string;
      description?: string;
      tags?: string[];
      titleEn?: string;
      descriptionEn?: string;
      tagsEn?: string[];
    }
  | string;

/** EN-названия мышц: все ARM_MUSCLES + legacy `biceps_short` (тот же набор, что в WorkMax-редакторе). */
export const ARM_MUSCLE_EN: Record<string, string> = {
  wrist_flexors: 'Wrist flexors (cup)',
  wrist_extensors: 'Wrist extensors',
  pronators: 'Pronators',
  supinators: 'Supinators',
  risers: 'Finger extensors (rising)',
  ulnar_deviators: 'Ulnar deviators',
  radial_deviators: 'Radial deviators',
  brachialis: 'Brachialis',
  biceps_long: 'Biceps / elbow flexors',
  biceps_short: 'Biceps (short head)',
  brachioradialis: 'Brachioradialis',
  back_pressure: 'Back pressure',
  side_pressure: 'Side pressure',
  grip_support: 'Grip — support',
  grip_pinch: 'Grip — pinch',
  grip_crush: 'Grip — crush',
  thumb: 'Thumb',
  shoulder_stab: 'Shoulder stabilizers',
  core_anchor: 'Core / anchor',
};

/** EN-теги из RU-тегов каталога/библиотеки (для поиска и EN-фильтров без raw-токенов). */
export const ARM_TAG_EN: Record<string, string> = {
  '12 недель': '12 weeks',
  '2 дня': '2 days',
  '4 недели': '4 weeks',
  '40+': '40+',
  '5 дней': '5 days',
  '6 дней': '6 days',
  '6 недель': '6 weeks',
  '8 недель': '8 weeks',
  '6×': '6×',
  apollon_axle: 'Apollon Axle',
  arm_5_specialized: 'specialization',
  armlifting: 'armlifting',
  armwrestling: 'armwrestling',
  axle: 'axle',
  balanced: 'balanced',
  block: 'block',
  coc: 'CoC',
  crush: 'crush',
  endurance: 'endurance',
  enhanced: 'enhanced',
  female: 'female',
  home: 'home',
  home_minimal: 'home minimal',
  hook: 'hook',
  hub: 'hub',
  hub_pinch: 'hub pinch',
  hybrid: 'hybrid',
  hypertrophy: 'hypertrophy',
  ironmind_block: 'IronMind Block',
  maintenance: 'maintenance',
  masters: 'masters',
  masters40: 'masters 40+',
  medley: 'medley',
  peaking: 'peaking',
  pinch: 'pinch',
  press: 'press',
  return: 'return',
  return_to_load: 'return to load',
  rolling_thunder: 'Rolling Thunder',
  rt: 'RT',
  saxon: 'Saxon',
  silver_bullet: 'Silver Bullet',
  special: 'special',
  strength: 'strength',
  toproll: 'toproll',
  travel: 'travel',
  women: 'women',
  армлифтинг: 'armlifting',
  армрестлинг: 'armwrestling',
  возврат: 'return',
  выносливость: 'endurance',
  гибрид: 'hybrid',
  дом: 'home',
  дробление: 'crush',
  женский: 'women',
  комбинированная: 'combined',
  масса: 'volume',
  минимум: 'minimal',
  новичок: 'beginner',
  отель: 'hotel',
  пик: 'peaking',
  поддержание: 'maintenance',
  поездка: 'travel',
  предплечье: 'forearm',
  пресс: 'press',
  продвинутый: 'advanced',
  сбалансированный: 'balanced',
  сила: 'strength',
  средний: 'intermediate',
  стол: 'table',
  суперматч: 'supermatch',
  топролл: 'toproll',
  хват: 'grip',
  хук: 'hook',
  щипок: 'pinch',
  синглы: 'singles',
};

export interface ArmExerciseTextEn {
  name: string;
  technique: string;
  comments: string;
}

/**
 * EN-тексты упражнений, реально встречающихся в 64 готовых программах (59 id):
 * имя для детали/поиска, technique (cues[0]) и comments (cues[1]/note).
 * Источник — поля каталога ARM; перевод без новых фактов, PMID сохранены.
 */
export const ARM_READY_EXERCISES_EN: Record<string, ArmExerciseTextEn> = {
  anti_rotation_hold: {
    name: 'Anti-rotation (split stance)',
    technique: 'Cable pulls sideways, torso stays square.',
    comments: 'Anchor.',
  },
  anvil_hub: {
    name: 'Anvil Hub (Rogue Anvil)',
    technique: 'Anvil pinch, hub variant.',
    comments: 'Anvil.',
  },
  apollon_axle: {
    name: 'Apollon Axle pull (2″ = 51 mm)',
    technique: '51 mm (2″) DOH, no straps/mixed grip. Weight is lower than a regular pull.',
    comments: 'Axle. 1x/week.',
  },
  back_hold_table_iso: {
    name: 'Back-pressure hold (isometric)',
    technique: 'Band fixed, pull toward yourself, hold 15–25 s.',
    comments: 'Back isometric — keep the elbow by the torso.',
  },
  back_pressure_low_row: {
    name: 'Row in table position (low row)',
    technique:
      'Seated at a low pulley, strap around the wrist, pull toward the hip with supination — back pressure vector.',
    comments: 'Back pressure without a friend: pull vector like in a toproll start.',
  },
  blockbuster_pinch: {
    name: 'Blockbuster Pinch (GripSport)',
    technique: '2 3/8" block, pinch.',
    comments: 'Blockbuster.',
  },
  coc_gripper: {
    name: 'CoC gripper (crush)',
    technique: 'Squeeze until the handles touch.',
    comments: 'Crush.',
  },
  coc_no1_5: {
    name: 'CoC No.1.5 (167.5 lb)',
    technique: 'No.1.5 167.5 lb.',
    comments: 'Crush level 3.',
  },
  coc_trainer: {
    name: 'CoC Trainer (100 lb)',
    technique: 'Trainer 100 lb, close.',
    comments: 'Crush level 1.',
  },
  country_crush_2: {
    name: 'Country Crush 2" (ArmliftingUSA)',
    technique: '2" block, two-hand pinch, DOH.',
    comments: 'Country Crush 2" — WR Saxon 133 kg.',
  },
  cup_to_little: {
    name: 'Cup toward little finger (working hand)',
    technique: 'Wrist curl toward the little finger (Kuznetsov working hand).',
    comments: 'Working hand — toward little finger.',
  },
  cup_to_thumb: {
    name: 'Cup toward thumb (working hand)',
    technique: 'Wrist curl toward the thumb (working hand).',
    comments: 'Working hand — toward thumb.',
  },
  external_rotation_band: {
    name: 'Band external rotation',
    technique: 'High-rep, controlled.',
    comments: 'Antagonist.',
  },
  farmer_walk_fat: {
    name: 'Farmer walk with Fat Gripz',
    technique: '20–30 m with thick handles.',
    comments: 'Support + legs.',
  },
  fat_bar_deadlift: {
    name: 'Fat bar deadlift 50 mm',
    technique: '50 mm bar, DOH, no straps/mixed grip.',
    comments: 'Axle lite.',
  },
  fat_gripz_curl: {
    name: 'Curls with Fat Gripz',
    technique: 'Any curl with Fat Gripz sleeves.',
    comments: 'Cheap entry into armlifting.',
  },
  finger_containment_band: {
    name: 'Finger containment (band)',
    technique: 'Band around the fingers, spread against resistance.',
    comments: 'Containment — do not let the fingers open.',
  },
  finger_containment_hold: {
    name: 'Finger containment (hold)',
    technique: 'Band tries to open the fingers, hold closed 15–25 s (do not let them open).',
    comments: 'Containment: prevent the opponent from opening your fingers — defense base.',
  },
  hammer_belt: {
    name: 'Hammer curl with belt (phalanx)',
    technique: 'Strap over the phalanx, elbow angle ≤120°, wrist fixed.',
    comments: 'Kuznetsov: wrist fixation is mandatory.',
  },
  hammer_curl_thick: {
    name: 'Thick-bar hammer curl',
    technique: 'Neutral grip, torso neutral like at the table.',
    comments: 'Hammer — brachialis.',
  },
  hook_drag_cable: {
    name: 'Cable hook drag',
    technique: 'Supination + pull toward yourself.',
    comments: 'Hook.',
  },
  hook_hold_iso: {
    name: 'Hook isometric (drag to hip)',
    technique: 'Band, supination + drag toward the hip, hold 15–20 s.',
    comments: 'Hook drag isometric without a partner.',
  },
  hub_pinch: {
    name: 'Hub pinch (IronMind Hub)',
    technique: 'Hub pinch, hold.',
    comments: 'Hub.',
  },
  incline_curl_db: {
    name: 'Incline curl (long-head emphasis)',
    technique: 'Shoulder extended back on an incline bench, supinate as you curl up.',
    comments:
      'Stretched position; Zabaleta-Korta 2023 (PMID 37559762): incline did not outperform Scott for regional hypertrophy — emphasis is conditional.',
  },
  internal_rotation_band: {
    name: 'Band internal shoulder rotation',
    technique: 'High-rep 12–20, not to failure.',
    comments: 'Shoulder protection.',
  },
  kettlebell_hold: {
    name: 'Kettlebell handle hold',
    technique: 'Kettlebell by the handle, hold 30–60 s, shoulder relaxed.',
    comments: 'Support hold without special equipment (a kettlebell is in any gym).',
  },
  lat_drag_belt: {
    name: 'Strap lat drag (wrist pull)',
    technique: 'Strap around the wrist, pull toward yourself like a toproll start.',
    comments: 'Back pressure.',
  },
  little_big_horn: {
    name: 'Little Big Horn cone',
    technique: 'Cone 76→50 mm, pinch, hold.',
    comments: 'Horn pinch.',
  },
  pinch_block_80: {
    name: 'Two-hand Pinch Block 80 mm',
    technique: 'Wooden 80 mm block, two-hand pinch, pull.',
    comments: 'Pinch 80 — substitute for Saxon when unavailable.',
  },
  plate_pinch_hold: {
    name: 'Plate pinch hold',
    technique: 'Two plates smooth side out, hold 10–20 s.',
    comments: 'Pinch endurance.',
  },
  preacher_hammer: {
    name: 'Preacher hammer curl',
    technique: 'Isolated, no cheating.',
    comments: 'Strict hammer.',
  },
  press_chain_pushdown: {
    name: 'Press chain: side extension',
    technique: 'Cable at table height, elbow fixed, extend along the pressure vector (triceps push).',
    comments: 'Press strength = triceps + side pressure (Akimov/school).',
  },
  pronation_cable: {
    name: 'Cable pronation (90°)',
    technique: 'Elbow at 90° by the torso, rotate inward. 5x5 heavy.',
    comments: 'Toproll. Does not replace supination!',
  },
  pronation_pulses: {
    name: 'Pronation pulses (tendon)',
    technique: 'Micro-range, 15–20 pulses.',
    comments: 'Tendon conditioning.',
  },
  pronation_strap: {
    name: 'Strap pronation at the table',
    technique: 'Strap across the wrist, rotate toward the table.',
    comments: 'Table specificity.',
  },
  radial_dev: {
    name: 'Radial deviation',
    technique: 'Wrist toward the thumb.',
    comments: 'Radial deviation.',
  },
  reverse_curl_cable: {
    name: 'Cable reverse curl',
    technique: 'Rope/straight bar, pronated.',
    comments: 'Cable reverse.',
  },
  reverse_ez_curl: {
    name: 'Reverse EZ curl',
    technique: 'Pronated grip, strict.',
    comments: 'Dual effect — wrist extension.',
  },
  riser_lift: {
    name: 'Riser lift (Judo belt + pin)',
    technique: 'Vertical handle, lift through the fingers (Devon Larratt).',
    comments: 'Rising — holding position above the opponent.',
  },
  riser_lift_db: {
    name: 'Dumbbell riser lift',
    technique: 'Dumbbell by the head, lift through the finger extensors, wrist level.',
    comments: 'Rising without a strap — accessible option (StrengthLog).',
  },
  rising_hold_iso: {
    name: 'Rising hold (isometric)',
    technique: 'Band over the fingers, hold 20–30 s, hand above elbow level.',
    comments: 'Rising isometric: hold the line at the start.',
  },
  rolling_thunder: {
    name: 'Rolling Thunder (rotating handle)',
    technique: '60 mm rotating handle, DOH, no straps. One-arm pull.',
    comments: 'Support grip. WR 130.5 kg.',
  },
  row_strap_hip: {
    name: 'Strap row to hip',
    technique: 'Hand toward the pocket, elbow tucked.',
    comments: 'Hook drag.',
  },
  saxon_bar: {
    name: 'Saxon Bar pull (3″ pinch)',
    technique: 'Rectangle 3″, two-hand pinch.',
    comments: 'Pinch.',
  },
  scott_hook_curl: {
    name: 'Scott hook curl',
    technique: 'EZ/bar, supinated grip, pull to the shoulder — angle like in a hook at the table.',
    comments: 'Hook specificity: flexor isolation + supination.',
  },
  side_belt_table: {
    name: 'Strap side pressure at the table (safe)',
    technique: 'Strap at the table, vector like in a match, not on a cable (champions abandoned the cable).',
    comments: 'Safe side — strap, not cable.',
  },
  side_press_db_bench: {
    name: 'Dumbbell side pressure (bench)',
    technique: 'Elbow on the bench at table height, press the dumbbell sideways along the attack vector. Slow, RIR≥2.',
    comments: 'Safer than a cable: free weight + bench, lower humerus risk.',
  },
  silver_bullet_hold: {
    name: 'Silver Bullet hold',
    technique: 'Hold a gripper with a loading pin.',
    comments: 'Crush hold.',
  },
  supination_cable: {
    name: 'Cable supination (drag to hip)',
    technique: 'Pull the elbow toward the hip + supinate.',
    comments: 'Hook. Drag to hip.',
  },
  supination_hammer: {
    name: 'Hammer supination',
    technique: 'Hammer hold, rotate outward.',
    comments: 'Hook support.',
  },
  table_pushdown_iso: {
    name: 'Table isometric pushdown 10 s',
    technique: 'Elbow on a pad, press into an immovable stop for up to 10 s.',
    comments: 'Isometric hold.',
  },
  thumb_opposition_band: {
    name: 'Band thumb opposition and abduction',
    technique: 'Gentle abduction with a band, full range, thumb control.',
    comments: 'Joint mobility for pinch implements.',
  },
  ulnar_dev: {
    name: 'Ulnar deviation',
    technique: 'Dumbbell along the body, wrist toward the little finger.',
    comments: 'Ulnar deviation.',
  },
  wrist_curl_bb: {
    name: 'Barbell wrist curl',
    technique: 'Forearm on a bench, wrist hanging off. Curl toward yourself.',
    comments: 'Cup base. 4x6-8 heavy + 2x15 pump.',
  },
  wrist_curl_belt: {
    name: 'Wrist curl with belt (strap)',
    technique: 'Strap over the proximal phalanx of the index finger. Do not let the wrist collapse — keep it locked.',
    comments: 'Kuznetsov: strap on the phalanx, elbow angle ≤120°, wrist fixation.',
  },
  wrist_curl_db: {
    name: 'Dumbbell wrist curl',
    technique: 'One arm at a time, forearm on the knee.',
    comments: 'Unilateral cup.',
  },
  wrist_ext_band: {
    name: 'Band wrist extension',
    technique: 'Band under the foot, extend with a controlled 2 s.',
    comments: 'Home extensor minimum (daily, not to failure).',
  },
  wrist_ext_db: {
    name: 'Dumbbell wrist extension',
    technique: 'Forearm on a bench, palm down, extend toward yourself. 12–20 reps.',
    comments: 'Unilateral ext — flex/ext balance and elbow prevention.',
  },
  wrist_roller: {
    name: 'Wrist roller',
    technique: 'Wind the weight by rotating the wrists. Up-down = 1 set.',
    comments: 'Old-school forearm work.',
  },
};

/**
 * RU-имя упражнения → EN-имя (внутренняя таблица для перевода имён в
 * предупреждениях/диффах компилятора: 59 упражнений программ + замены,
 * которые реально появляются при адаптации оборудования).
 */
const EXERCISE_REFERENCE_EN: Record<string, string> = {
  'Сгибание кисти через ремень (пояс)': 'Wrist curl with belt (strap)',
  'Сгибание кисти со штангой': 'Barbell wrist curl',
  'Сгибание кисти с гантелью': 'Dumbbell wrist curl',
  'Riser lift (Judo belt + pin)': 'Riser lift (Judo belt + pin)',
  'Ролик для запястья': 'Wrist roller',
  'Локтевое отведение (ulnar)': 'Ulnar deviation',
  'Лучевое отведение (radial)': 'Radial deviation',
  'Пронация на блоке (90)': 'Cable pronation (90°)',
  'Пронация — пульсы (tendon)': 'Pronation pulses (tendon)',
  'Пронация ремнем на столе': 'Strap pronation at the table',
  'Супинация на блоке (drag к бедру)': 'Cable supination (drag to hip)',
  'Супинация молотком': 'Hammer supination',
  'Молот с толстым грифом': 'Thick-bar hammer curl',
  'Молот через ремень (на фалангу)': 'Hammer curl with belt (phalanx)',
  'Обратные сгибания EZ': 'Reverse EZ curl',
  'Сгибания на наклонной (акцент: длинная головка)': 'Incline curl (long-head emphasis)',
  'Молот на скамье Скотта': 'Preacher hammer curl',
  'Тяга широчайших ремнём (к запястью)': 'Strap lat drag (wrist pull)',
  'Тяга к бедру с ремнём': 'Strap row to hip',
  'Внутренняя ротация плеча (резина)': 'Band internal shoulder rotation',
  'Наружная ротация (резина)': 'Band external rotation',
  'Изометрия у стола 10с': 'Table isometric pushdown 10 s',
  'Hook drag на блоке': 'Cable hook drag',
  'Антиротация (split-stance)': 'Anti-rotation (split stance)',
  'Rolling Thunder (вращающаяся ручка)': 'Rolling Thunder (rotating handle)',
  'Apollon Axle тяга (2″ = 51 мм)': 'Apollon Axle pull (2″ = 51 mm)',
  'Saxon Bar тяга (3 щипок)': 'Saxon Bar pull (3″ pinch)',
  'Хаб щипок (IronMind Hub)': 'Hub pinch (IronMind Hub)',
  'Щипок блинов (удержание)': 'Plate pinch hold',
  'Эспандер CoC (дробление)': 'CoC gripper (crush)',
  'Silver Bullet hold': 'Silver Bullet hold',
  'Фермер с Fat Gripz': 'Farmer walk with Fat Gripz',
  'Сгибания с Fat Gripz': 'Curls with Fat Gripz',
  'Становая с Fat Bar 50мм': 'Fat bar deadlift 50 mm',
  'Pinch Block 80мм двуручный': 'Two-hand Pinch Block 80 mm',
  'Little Big Horn конус': 'Little Big Horn cone',
  'CoC Trainer (100 lb)': 'CoC Trainer (100 lb)',
  'CoC No.1.5 (167.5 lb)': 'CoC No.1.5 (167.5 lb)',
  'Finger containment (резина)': 'Finger containment (band)',
  'Обратные сгибания на блоке': 'Cable reverse curl',
  'Боковое ремнём на столе (safe)': 'Strap side pressure at the table (safe)',
  'Cup к мизинцу (РН)': 'Cup toward little finger (working hand)',
  'Cup к большому (РН)': 'Cup toward thumb (working hand)',
  'Country Crush 2" (ArmliftingUSA)': 'Country Crush 2" (ArmliftingUSA)',
  'Blockbuster Pinch (GripSport)': 'Blockbuster Pinch (GripSport)',
  'Anvil Hub (Rogue Anvil)': 'Anvil Hub (Rogue Anvil)',
  'Разгибание кисти с гантелью': 'Dumbbell wrist extension',
  'Разгибание кисти резиной': 'Band wrist extension',
  'Riser lift с гантелью': 'Dumbbell riser lift',
  'Удержание rising (изометрия)': 'Rising hold (isometric)',
  'Containment пальцев (удержание)': 'Finger containment (hold)',
  'Хук-сгибание на скамье Скотта': 'Scott hook curl',
  'Хук-изометрия (тяга к бедру)': 'Hook isometric (drag to hip)',
  'Боковое давление с гантелью (скамья)': 'Dumbbell side pressure (bench)',
  'Тяга в позиции стола (low row)': 'Row in table position (low row)',
  'Удержание back-pressure (изометрия)': 'Back-pressure hold (isometric)',
  'Жимовая цепь: разгибание в сторону': 'Press chain: side extension',
  'Удержание гири за ручку': 'Kettlebell handle hold',
  'Оппозиция и отведение большого пальца на резинке': 'Band thumb opposition and abduction',
  'Balanced: изометрия старта (резина)': 'Balanced: start isometric (band)',
  'Balanced: тяга к бедру резиной': 'Balanced: hip drag with band',
  'Hook: drag к бедру на резине': 'Hook: hip drag with band',
  'Боковое у стола (изометрия)': 'Side pressure at the table (isometric)',
  'Молот с резиной': 'Hammer with band',
  'Молот через корпус (cross-body)': 'Cross-body hammer',
  'Обратные сгибания резиной': 'Reverse curls with band',
  'Обратные сгибания с гантелями': 'Reverse curls with dumbbells',
  'Пронация: короткие вращения гантели': 'Pronation: short dumbbell rotations',
  'Ролик для запястья с гантелью': 'Wrist roller with dumbbell',
  'Сгибание кисти резиной': 'Band wrist curl',
  'Сгибание кисти с Fat Gripz': 'Wrist curl with Fat Gripz',
  'Сгибание рук с резиной': 'Band arm curl',
  'Супинация резиной у корпуса': 'Band supination at the torso',
  'Тяга гантели лёжа на скамье (супинация)': 'Dumbbell row on bench (supination)',
  'Щипок блина одной рукой': 'Single-hand plate pinch',
};

export function armReadyExerciseName(exerciseId: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') {
    const hit = ARM_READY_EXERCISES_EN[exerciseId]?.name;
    if (hit) return hit;
  }
  return fallback || exerciseId;
}

export function armReadyExerciseCues(
  exerciseId: string,
  locale: ArmUiLocale = 'ru',
  fallback: string[] = [],
): string[] {
  if (locale !== 'en') return Array.isArray(fallback) ? fallback.slice() : [];
  const ex = ARM_READY_EXERCISES_EN[exerciseId];
  if (!ex) return Array.isArray(fallback) ? fallback.slice() : [];
  const out: string[] = [];
  const technique = String(ex.technique || '').trim();
  const comments = String(ex.comments || '').trim();
  if (technique) out.push(technique);
  if (comments && out.length < 2) out.push(comments);
  if (out.length === 0) out.push(`Technique: ${ex.name}`);
  return out.slice(0, 5);
}

export function armReadyExerciseNote(exerciseId: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale !== 'en') return fallback;
  const ex = ARM_READY_EXERCISES_EN[exerciseId];
  if (!ex) return fallback;
  return String(ex.comments || ex.technique || `ARM catalog exercise: ${ex.name}`).trim();
}

/** EN-тексты всех уникальных сессий 64 готовых программ (95 пар title/focus). */
const SESSION_EN: ArmReadyProgramSessionEn[] = [
  { title: 'Table — hook, heavy (beginner)', focus: 'Supination, cup and back pressure in a gentle volume' },
  {
    title: 'Table — hook technique',
    focus: 'Wrist control, hook isometrics and finger containment',
  },
  {
    title: 'Support — hook',
    focus: 'Posterior chain, elbow flexor and shoulder stability without the table',
  },
  { title: 'Table — hook, heavy', focus: 'Supination, cup and back pressure in the hook vector' },
  {
    title: 'Back pressure — hook',
    focus: 'Back pressure and hook drag: pulling the elbow to the hip under load',
  },
  { title: 'Table — cup and engagement', focus: 'Cup vector and supination at the table angle' },
  { title: 'Hammer — elbow flexor', focus: 'Brachialis and forearm: engagement and lift strength' },
  {
    title: 'Full arm — hook, endurance',
    focus: 'High-rep wrist capacity, supination and containment for long matches',
  },
  {
    title: 'Support — press',
    focus: 'Posterior chain, extensors and shoulder without extra side volume',
  },
  {
    title: 'Table — toproll, heavy (beginner)',
    focus: 'Pronation, rising and back pressure in a gentle volume',
  },
  {
    title: 'Table — toproll technique',
    focus: 'Pronation pulses, rising isometrics and finger containment',
  },
  { title: 'Support — toproll', focus: 'Posterior chain and elbow flexor to hold the line' },
  {
    title: 'Table — pronation, heavy',
    focus: 'Pronation and rising under load, wrist line control',
  },
  {
    title: 'Grip — heavy',
    focus: 'Grip support, brachialis/brachioradialis and back pressure',
  },
  { title: 'Table — toproll, endurance', focus: 'High-rep pronation, rising and containment' },
  {
    title: 'Side pressure — base (beginner)',
    focus: 'Safe strap side pressure and press chain without maxes',
  },
  { title: 'Armwrestling base', focus: 'Cup, pronation and drag without side pressure' },
  {
    title: 'Side pressure — heavy',
    focus: 'Strap side pressure at the table + press chain, RIR≥2',
  },
  {
    title: 'Table — press emphasis',
    focus: 'Dumbbell side pressure on a bench + pronation/cup base under load',
  },
  {
    title: 'Table — press technique',
    focus: 'Side isometrics, wrist and thumb control',
  },
  {
    title: 'Side pressure — endurance',
    focus: 'High-rep strap side pressure and press chain for long matches',
  },
  { title: 'Grip — base', focus: 'Support, pinch and forearm for wrist stability' },
  {
    title: 'Table — base, heavy (beginner)',
    focus: 'Cup, pronation/supination and drag in a gentle volume',
  },
  {
    title: 'Table — base technique',
    focus: 'Cup, rotations, rising and radial in technical mode',
  },
  { title: 'Support — base', focus: 'Posterior chain, shoulder, core and extensors' },
  {
    title: 'Table — base, heavy',
    focus: 'Cup + pronation + supination + back pressure',
  },
  { title: 'Full arm — base', focus: 'All table vectors in one session' },
  { title: 'Hammer — base', focus: 'Brachialis, brachioradialis and extensors' },
  {
    title: 'Base — endurance',
    focus: 'High-rep capacity for cup/pronation/supination/rising',
  },
  {
    title: 'Grip — support (PRO)',
    focus: 'Grip support, pinch and drag without maximal singles',
  },
  {
    title: 'Home — full arm',
    focus: 'Cup/pronation/supination/rising with dumbbells and bands',
  },
  {
    title: 'Home — drag and wrist',
    focus: 'Back pressure isometrics, cup and fingers with a band',
  },
  { title: 'Home — support', focus: 'Drag, biceps, shoulder, radial and thumb' },
  {
    title: 'Rolling Thunder — base',
    focus: 'Grip support on a rotating handle and forearm',
  },
  {
    title: 'Thick bar + support',
    focus: 'Fat bar, farmer and forearm for a general grip base',
  },
  {
    title: 'Grip — technique',
    focus: 'RT in technical mode, extensors and containment',
  },
  { title: 'Rolling Thunder — heavy', focus: 'RT pulls for 3–5 reps, RIR 1–2' },
  {
    title: 'Pinch — base',
    focus: 'Saxon bar and plate holds in moderate volume',
  },
  {
    title: 'Home — grip base',
    focus: 'Fat Gripz, farmer and forearm without special equipment',
  },
  {
    title: 'Home — support',
    focus: 'Fat Gripz curls, farmer, plates and forearm',
  },
  {
    title: 'Home — pinch',
    focus: 'Plates, thumb, extensors and containment with a band',
  },
  {
    title: 'Rolling Thunder — endurance',
    focus: 'Long RT sets, roller and containment',
  },
  {
    title: 'Apollon Axle — base',
    focus: 'Thick 2″ bar without straps, moderate reps',
  },
  { title: 'Axle — support', focus: 'Thick bar, farmer and elbow flexors' },
  {
    title: 'Axle — technique',
    focus: 'Technical sets on a 2″ bar and extensors',
  },
  {
    title: 'Apollon Axle — heavy',
    focus: 'Axle 3–5 reps + fat bar as volume base',
  },
  { title: 'Pinch — support', focus: 'Plate holds, forearm and thumb' },
  {
    title: 'Pinch — heavy Saxon',
    focus: 'Saxon bar for 3–5 reps + plate holds',
  },
  {
    title: 'Pinch — 80 mm block',
    focus: 'Pinch Block 80 mm and holds, finger control',
  },
  { title: 'Hub — base', focus: 'Hub pinch and plates, moderate holds' },
  { title: 'Hub — support', focus: 'Anvil Hub, forearm and elbow flexor' },
  {
    title: 'Hub — heavy',
    focus: 'Hub and Little Big Horn: maximum-density holds',
  },
  {
    title: 'Hub — endurance',
    focus: 'Long Hub/plate holds, kettlebell and roller',
  },
  {
    title: 'IronMind Block — base',
    focus: 'Country Crush and Blockbuster in basic volume',
  },
  {
    title: 'IronMind Block — support',
    focus: 'Plates, forearm, elbow flexor and thumb',
  },
  {
    title: 'IronMind Block — heavy',
    focus: 'Pinch Block 80 and Blockbuster for tight pinch',
  },
  {
    title: 'CoC — base',
    focus: 'CoC Trainer, forearm and extensors without failure',
  },
  {
    title: 'CoC — support',
    focus: 'CoC Trainer, forearm and shoulder without elbow overload',
  },
  {
    title: 'CoC — crush strength',
    focus: 'CoC Gripper for 3–5 reps + brachioradialis',
  },
  {
    title: 'CoC — heavy',
    focus: 'CoC No.1.5/No.2 and Gripper: crush strength',
  },
  {
    title: 'Silver Bullet — hold',
    focus: 'Silver Bullet hold and CoC Gripper for grip density',
  },
  {
    title: 'Medley — support (RT)',
    focus: 'Rolling Thunder and drag in table position',
  },
  { title: 'Medley — pinch (Saxon)', focus: 'Saxon bar and plate holds' },
  { title: 'Medley — crush (CoC)', focus: 'CoC Gripper, forearm and extensors' },
  { title: 'Medley — Hub', focus: 'Hub and plates: pinch and thumb' },
  {
    title: 'Medley — base and core',
    focus: 'Axle, drag, hammer and core for a general base',
  },
  {
    title: 'Table — heavy base',
    focus: 'Cup, pronation/supination, drag and hammer in one table session',
  },
  {
    title: 'Platform — support',
    focus: 'Fat bar, plates and forearm without maximal singles',
  },
  {
    title: 'Support — posterior chain and shoulder',
    focus: 'Drag, extensors, biceps, core and a little side pressure',
  },
  {
    title: 'Armwrestling base',
    focus: 'Cup, pronation, rising and drag in basic volume',
  },
  {
    title: 'Table — hook emphasis',
    focus: 'Cup, supination and hook drag + hammer',
  },
  {
    title: 'Table — technique',
    focus: 'Cup, rotations, rising and radial in technical mode',
  },
  {
    title: 'Table — toproll emphasis',
    focus: 'Pronation, rising, back pressure and brachioradialis',
  },
  {
    title: 'Table — press emphasis',
    focus: 'Strap side pressure and press chain + wrist base',
  },
  {
    title: 'Platform — pinch',
    focus: 'Saxon bar, plates, thumb and extensors',
  },
  {
    title: 'Table — competition emphasis',
    focus: 'Heavy cup/pronation/supination and back pressure for the start',
  },
  {
    title: 'Platform — light support',
    focus: 'Fat Gripz, plates and forearm in technical volume',
  },
  {
    title: 'Platform — crush',
    focus: 'CoC Gripper, CoC Trainer and forearm',
  },
  {
    title: 'Base — endurance',
    focus: 'High-rep capacity for cup/rotations/rising and drag',
  },
  {
    title: 'Platform — Apollon Axle',
    focus: 'Thick 2″ bar and pinch as an auxiliary grip day',
  },
  {
    title: 'Table — base (women)',
    focus: 'Cup, supination/pronation and drag in moderate volume',
  },
  {
    title: 'Table — technique (women)',
    focus: 'Cup, rotations, rising, radial and containment',
  },
  {
    title: 'Support (women)',
    focus: 'Posterior chain, shoulder, biceps, core and thumb',
  },
  {
    title: 'Grip and forearm (women)',
    focus: 'Fat Gripz, plates and forearm without maxes',
  },
  {
    title: 'Table — 40+, moderate',
    focus: 'Cup, supination/pronation and drag without maxes',
  },
  {
    title: 'Table — technique 40+',
    focus: 'Technical reps and containment without heavy weights',
  },
  {
    title: 'Support 40+',
    focus: 'Posterior chain, shoulder, biceps, core and thumb',
  },
  {
    title: 'Return — isometrics and control',
    focus: 'Gentle isometric holds and shoulder without external load',
  },
  {
    title: 'Return — bands and light dumbbells',
    focus: 'Cup, pronation/supination and containment in a gentle mode',
  },
  {
    title: 'Return — recovery',
    focus: 'Extensors, shoulder rotators, thumb and back pressure',
  },
  {
    title: 'Home — full arm',
    focus: 'Cup, pronation/supination, rising and hammer with dumbbells and bands',
  },
  {
    title: 'Home — drag and wrist',
    focus: 'Back pressure with a band, cup, hammer, radial and thumb',
  },
  {
    title: 'Home — support',
    focus: 'Drag, biceps, shoulder, extensors and containment',
  },
  {
    title: 'Travel — full arm with bands',
    focus: 'Pronation, supination, rising, containment and shoulder',
  },
  {
    title: 'Travel — support and recovery',
    focus: 'Extensors, shoulder rotators, thumb and back pressure with a band',
  },
];

interface ArmReadyProgramDef {
  id: string;
  segment: ArmReadyProgramSegment;
  weeks: number;
  daysPerWeek: number;
  sessionMinutes: number;
  goals: ArmGoal[];
  levels: ArmLevel[];
  techniques: ArmTechnique[];
  equipmentProfiles: ArmProgramEquipmentProfile[];
  provenanceKind: ArmProgramProvenanceKind;
  tags: string[];
  title: string;
  subtitle: string;
  focus: string;
  sessionIds: number[];
}

const PROGRAM_DEFS: ArmReadyProgramDef[] = [
  // ── Armwrestling (28) ──
  {
    id: 'aw_hook_beginner_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 55,
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'hook', 'beginner', 'strength', 'table', '4 weeks'],
    title: 'Hook: beginner base (4 wk)',
    subtitle: 'Hook — starting technique',
    focus: 'Gentle entry into the hook: cup, supination and back pressure without maximal loads',
    sessionIds: [0, 1, 2],
  },
  {
    id: 'aw_hook_strength_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'hook', 'intermediate', 'strength', 'table', '8 weeks'],
    title: 'Hook: strength block (8 wk)',
    subtitle: 'Hook — strength and drag',
    focus: 'Heavy table + technique + back pressure and hammer: hook strength over 8 weeks',
    sessionIds: [3, 1, 4, 2],
  },
  {
    id: 'aw_hook_hypertrophy_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 55,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'hook', 'intermediate', 'volume', 'forearm', '6 weeks', 'hypertrophy'],
    title: 'Hook: forearm volume (6 wk)',
    subtitle: 'Hook — hypertrophy',
    focus: 'Cup, hammer and back pressure in a volume-oriented mode with tendon control',
    sessionIds: [5, 1, 6, 2],
  },
  {
    id: 'aw_hook_peaking_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 59,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'hook', 'advanced', 'peaking', 'table', '6 weeks'],
    title: 'Hook: meet peaking (6 wk)',
    subtitle: 'Hook — peak',
    focus: 'Classic 6-week peaking block: 4 weeks of work, deload and peak week',
    sessionIds: [3, 5, 2],
  },
  {
    id: 'aw_hook_endurance_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'hook', 'intermediate', 'endurance', 'supermatch', '8 weeks'],
    title: 'Hook: supermatch endurance (8 wk)',
    subtitle: 'Hook — long match',
    focus: 'High-rep wrist capacity and containment combined with table technique',
    sessionIds: [7, 1, 3, 2],
  },
  {
    id: 'aw_hook_advanced_12w',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 59,
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'hook', 'advanced', 'enhanced', 'strength', '12 weeks'],
    title: 'Hook: 12-week advanced block',
    subtitle: 'Hook — advanced volume',
    focus: '5 days per week: heavy table, cup, technique, support and press support',
    sessionIds: [3, 5, 1, 2, 8],
  },
  {
    id: 'aw_toproll_beginner_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 57,
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'toproll', 'beginner', 'strength', 'table', '4 weeks'],
    title: 'Toproll: beginner base (4 wk)',
    subtitle: 'Toproll — start',
    focus: 'Pronation, rising and finger containment in a gentle volume',
    sessionIds: [9, 10, 11],
  },
  {
    id: 'aw_toproll_strength_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'toproll', 'intermediate', 'strength', 'table', '8 weeks'],
    title: 'Toproll: strength block (8 wk)',
    subtitle: 'Toproll — pronation and rising strength',
    focus: 'Heavy pronation + rising + grip and posterior chain to hold the line',
    sessionIds: [12, 13, 10, 11],
  },
  {
    id: 'aw_toproll_hypertrophy_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'toproll', 'intermediate', 'volume', 'forearm', '6 weeks', 'hypertrophy'],
    title: 'Toproll: forearm volume (6 wk)',
    subtitle: 'Toproll — hypertrophy',
    focus: 'Volume for pronation, rising, grip and brachioradialis with table technique',
    sessionIds: [12, 13, 10, 11],
  },
  {
    id: 'aw_toproll_peaking_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'toproll', 'advanced', 'peaking', 'table', '8 weeks'],
    title: 'Toproll: meet peaking (8 wk)',
    subtitle: 'Toproll — peak',
    focus: '8-week toproll peaking: accumulation, intensification, deload, peak',
    sessionIds: [12, 13, 10, 11],
  },
  {
    id: 'aw_toproll_endurance_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 62,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'toproll', 'intermediate', 'endurance', '6 weeks'],
    title: 'Toproll: endurance (6 wk)',
    subtitle: 'Toproll — long match',
    focus: 'High-rep pronation/rising and containment for long matches',
    sessionIds: [14, 10, 13, 11],
  },
  {
    id: 'aw_toproll_maintenance_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 59,
    goals: ['maintenance'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'toproll', 'intermediate', 'maintenance', '4 weeks'],
    title: 'Toproll: maintenance (4 wk, 3 days)',
    subtitle: 'Toproll — maintaining form',
    focus: 'Compact toproll maintenance: 1 heavy table + technique + support',
    sessionIds: [12, 11, 10],
  },
  {
    id: 'aw_press_beginner_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'press', 'beginner', 'strength', '4 weeks'],
    title: 'Press: safe beginner base (4 wk)',
    subtitle: 'Press — start without maxes',
    focus: 'Side pressure only with a strap at the table, RIR≥2, no cable maxes',
    sessionIds: [15, 8, 16],
  },
  {
    id: 'aw_press_strength_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 57,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'press', 'intermediate', 'strength', '6 weeks'],
    title: 'Press: strength block (6 wk)',
    subtitle: 'Press — side pressure',
    focus: 'Strap side pressure and dumbbell work + press chain, shoulder-axis control',
    sessionIds: [17, 18, 8, 16],
  },
  {
    id: 'aw_press_hypertrophy_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 50,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'press', 'intermediate', 'volume', '8 weeks', 'hypertrophy'],
    title: 'Press: volume and technique (8 wk)',
    subtitle: 'Press — hypertrophy',
    focus: 'Side pressure + isometrics + arm base; volume capped by the humerus guard',
    sessionIds: [17, 19, 8, 16],
  },
  {
    id: 'aw_press_peaking_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 50,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'press', 'advanced', 'peaking', '6 weeks'],
    title: 'Press: meet peaking (6 wk)',
    subtitle: 'Press — peak',
    focus: '6-week press peaking: 2 working table days, technique, deload and peak',
    sessionIds: [17, 19, 8],
  },
  {
    id: 'aw_press_endurance_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 59,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'press', 'intermediate', 'endurance', '8 weeks'],
    title: 'Press: endurance (8 wk)',
    subtitle: 'Press — long match',
    focus: 'High-rep strap side pressure and press chain with a strict cap on side sets',
    sessionIds: [20, 16, 8, 18],
  },
  {
    id: 'aw_press_advanced_12w',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 57,
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'press', 'advanced', 'enhanced', 'strength', '12 weeks'],
    title: 'Press: 12-week advanced block',
    subtitle: 'Press — advanced volume',
    focus: '5 days: side pressure, technique, support, base and grip; side sets within the cap',
    sessionIds: [17, 19, 8, 16, 21],
  },
  {
    id: 'aw_balanced_beginner_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 56,
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'balanced', 'beginner', 'strength', 'table', '4 weeks'],
    title: 'Balanced: beginner base (4 wk)',
    subtitle: 'Balanced start',
    focus: 'Cup, pronation and supination in equal shares — a base for choosing a style',
    sessionIds: [22, 23, 24],
  },
  {
    id: 'aw_balanced_strength_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 57,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'balanced', 'intermediate', 'strength', '8 weeks'],
    title: 'Balanced: strength block (8 wk)',
    subtitle: 'Balanced strength',
    focus: 'Heavy table + technique + grip + full arm: all vectors without imbalance',
    sessionIds: [25, 23, 21, 26],
  },
  {
    id: 'aw_balanced_hypertrophy_12w',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 57,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'balanced', 'intermediate', 'volume', 'forearm', '12 weeks', 'hypertrophy'],
    title: 'Balanced: forearm volume (12 wk)',
    subtitle: 'Hypertrophy without imbalance',
    focus: '5 days of volume work: table, technique, grip, hammer and support',
    sessionIds: [25, 23, 21, 27, 24],
  },
  {
    id: 'aw_balanced_peaking_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 57,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'balanced', 'advanced', 'peaking', '6 weeks'],
    title: 'Balanced: meet peaking (6 wk)',
    subtitle: 'Balanced peak',
    focus: 'Peaking without imbalance: table, technique, grip and support with a deload',
    sessionIds: [25, 23, 21, 24],
  },
  {
    id: 'aw_balanced_maintenance_4w',
    segment: 'armwrestling',
    weeks: 4,
    daysPerWeek: 2,
    sessionMinutes: 57,
    goals: ['maintenance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'balanced', 'intermediate', 'maintenance', '2 days', '4 weeks'],
    title: 'Balanced: maintaining form (4 wk, 2 days)',
    subtitle: 'Minimal maintenance volume',
    focus: '2 sessions per week: heavy table and support — maintenance when time is short',
    sessionIds: [25, 24],
  },
  {
    id: 'aw_balanced_endurance_8w',
    segment: 'armwrestling',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 55,
    goals: ['endurance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'balanced', 'endurance', '8 weeks'],
    title: 'Balanced: endurance (8 wk)',
    subtitle: 'Long matches without imbalance',
    focus: 'High-rep base for all vectors + technique + support + hammer',
    sessionIds: [28, 23, 24, 27],
  },
  {
    id: 'aw_pro_table_grip_6d_12w',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 6,
    sessionMinutes: 59,
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'balanced', 'advanced', 'enhanced', '6 days', 'table', 'grip', '12 weeks', 'strength'],
    title: 'PRO: table + grip 6×/wk (12 wk)',
    subtitle: 'Advanced 6-day block',
    focus: '6 sessions: 2 heavy table days + technique + 2 grip days + support; only with good recovery',
    sessionIds: [25, 21, 23, 12, 29, 24],
  },
  {
    id: 'aw_home_minimal_6w',
    segment: 'armwrestling',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 52,
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['home_minimal', 'full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'balanced', 'home', 'minimal', 'volume', '6 weeks', 'hypertrophy'],
    title: 'Home/minimal: armwrestling with dumbbells and bands (6 wk)',
    subtitle: 'Home minimal',
    focus: 'Dumbbells, bands and bodyweight only: cup, rotations, drag and support without a gym',
    sessionIds: [30, 31, 32],
  },
  {
    id: 'aw_balanced_peaking_12w',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 57,
    goals: ['peaking'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armwrestling', 'balanced', 'advanced', 'enhanced', 'peaking', '12 weeks'],
    title: 'Balanced: long meet peaking (12 wk)',
    subtitle: '12-week peak',
    focus: 'Long periodization: accumulation → intensification → deload → peak',
    sessionIds: [25, 23, 21, 24, 26],
  },
  {
    id: 'aw_toproll_strength_12w_enhanced',
    segment: 'armwrestling',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 59,
    goals: ['strength'],
    levels: ['enhanced'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armwrestling', 'toproll', 'enhanced', 'strength', '5 days', '12 weeks'],
    title: 'Toproll: 12-week high-volume block',
    subtitle: 'Toproll — enhanced',
    focus: '5 days of toproll: pronation, rising, grip, support and full-arm base',
    sessionIds: [12, 13, 10, 11, 21],
  },
  // ── Armlifting (22) ──
  {
    id: 'al_rt_base_4w',
    segment: 'armlifting',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 46,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'Rolling Thunder', 'RT', 'beginner', 'strength', '4 weeks', 'balanced'],
    title: 'Rolling Thunder: base (4 wk)',
    subtitle: 'RT — start',
    focus: 'Entry into Rolling Thunder: rotating handle technique and forearm base',
    sessionIds: [33, 34, 35],
  },
  {
    id: 'al_rt_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 49,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'Rolling Thunder', 'RT', 'intermediate', 'strength', '8 weeks', 'balanced'],
    title: 'Rolling Thunder: strength block (8 wk)',
    subtitle: 'RT — strength',
    focus: 'Heavy RT + thick bar, technique and pinch as support',
    sessionIds: [36, 34, 35, 37],
  },
  {
    id: 'al_rt_peaking_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'Rolling Thunder', 'RT', 'advanced', 'peaking', '6 weeks', 'balanced'],
    title: 'Rolling Thunder: meet peaking (6 wk)',
    subtitle: 'RT — peak',
    focus: '6-week RT peaking: volume, deload and peak week',
    sessionIds: [36, 34, 35],
  },
  {
    id: 'al_home_minimal_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['home_minimal', 'full_gym'],
    provenanceKind: 'project_method',
    tags: ['armlifting', 'home', 'minimal', 'volume', '6 weeks', 'hypertrophy', 'balanced'],
    title: 'Home/minimal: armlifting without special equipment (6 wk)',
    subtitle: 'Home minimal',
    focus: 'Dumbbells and bands only: support, pinch and forearm without RT/Axle/CoC',
    sessionIds: [38, 39, 40],
  },
  {
    id: 'al_rt_endurance_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 3,
    sessionMinutes: 46,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'Rolling Thunder', 'RT', 'intermediate', 'endurance', '8 weeks', 'balanced'],
    title: 'Rolling Thunder: endurance (8 wk)',
    subtitle: 'RT — long sets',
    focus: 'Long RT sets, roller and containment for grip capacity',
    sessionIds: [41, 33, 35],
  },
  {
    id: 'al_axle_base_4w',
    segment: 'armlifting',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 47,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'axle', 'Apollon Axle', 'beginner', 'strength', '4 weeks', 'balanced'],
    title: 'Apollon Axle: base (4 wk)',
    subtitle: 'Axle — start',
    focus: 'Thick 2″ bar: moderate reps, technique and forearm base',
    sessionIds: [42, 43, 44],
  },
  {
    id: 'al_axle_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 49,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'axle', 'Apollon Axle', 'intermediate', 'strength', '8 weeks', 'balanced'],
    title: 'Apollon Axle: strength block (8 wk)',
    subtitle: 'Axle — strength',
    focus: 'Heavy Axle and fat bar + technique + pinch as auxiliary volume',
    sessionIds: [45, 42, 44, 46],
  },
  {
    id: 'al_axle_peaking_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'axle', 'Apollon Axle', 'advanced', 'peaking', '6 weeks', 'balanced'],
    title: 'Apollon Axle: meet peaking (6 wk)',
    subtitle: 'Axle — peak',
    focus: '6-week Axle peaking: volume, deload and peak',
    sessionIds: [45, 43, 44],
  },
  {
    id: 'al_axle_hypertrophy_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 49,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armlifting', 'axle', 'Apollon Axle', 'intermediate', 'volume', '6 weeks', 'hypertrophy', 'balanced'],
    title: 'Apollon Axle: volume and pinch (6 wk)',
    subtitle: 'Axle — hypertrophy',
    focus: 'Axle, technique and pinch: grip and forearm volume without overloading',
    sessionIds: [45, 44, 46, 37],
  },
  {
    id: 'al_pinch_base_4w',
    segment: 'armlifting',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 46,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'pinch', 'Saxon', 'beginner', 'strength', '4 weeks', 'balanced'],
    title: 'Pinch: Saxon and plates — base (4 wk)',
    subtitle: 'Pinch — start',
    focus: 'Pinch base: Saxon bar, plate holds, thumb and extensors',
    sessionIds: [37, 46, 33],
  },
  {
    id: 'al_pinch_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 47,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'pinch', 'Saxon', 'intermediate', 'strength', '8 weeks', 'balanced'],
    title: 'Pinch: strength block (8 wk)',
    subtitle: 'Pinch — strength',
    focus: 'Heavy Saxon + support + Axle/technique without excessive pinch volume',
    sessionIds: [47, 46, 42, 35],
  },
  {
    id: 'al_pinch_peaking_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 47,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'pinch', 'Saxon', 'advanced', 'peaking', '6 weeks', 'balanced'],
    title: 'Pinch: meet peaking (6 wk)',
    subtitle: 'Pinch — peak',
    focus: 'Pinch peak: Saxon + 80 mm block, deload and peak week',
    sessionIds: [47, 48, 42, 35],
  },
  {
    id: 'al_hub_base_4w',
    segment: 'armlifting',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 46,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'hub', 'hub pinch', 'beginner', 'strength', '4 weeks', 'balanced'],
    title: 'IronMind Hub: base (4 wk)',
    subtitle: 'Hub — start',
    focus: 'Hub pinch with moderate holds, thumb and forearm',
    sessionIds: [49, 50, 33],
  },
  {
    id: 'al_hub_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 47,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'hub', 'hub pinch', 'intermediate', 'strength', '8 weeks', 'balanced'],
    title: 'IronMind Hub: strength block (8 wk)',
    subtitle: 'Hub — strength',
    focus: 'Hub + Little Big Horn, support and grip base',
    sessionIds: [51, 50, 42, 35],
  },
  {
    id: 'al_hub_endurance_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 2,
    sessionMinutes: 48,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['armlifting', 'hub', 'hub pinch', 'intermediate', 'endurance', '2 days', '6 weeks', 'balanced'],
    title: 'IronMind Hub: endurance (6 wk, 2 days)',
    subtitle: 'Hub — long holds',
    focus: '2 days per week: long Hub/plate holds, kettlebell and roller',
    sessionIds: [52, 46],
  },
  {
    id: 'al_block_base_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 46,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'block', 'IronMind Block', 'pinch', 'beginner', 'strength', '6 weeks', 'balanced'],
    title: 'IronMind Block: base (6 wk)',
    subtitle: 'Block — start',
    focus: 'Block pinch: Country Crush, Blockbuster and plate holds',
    sessionIds: [53, 54, 33],
  },
  {
    id: 'al_block_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 47,
    goals: ['strength'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'block', 'IronMind Block', 'pinch', 'advanced', 'strength', '8 weeks', 'balanced'],
    title: 'IronMind Block: strength block (8 wk)',
    subtitle: 'Block — strength',
    focus: 'Heavy 80 mm block + Blockbuster, support and Axle technique',
    sessionIds: [55, 54, 42, 35],
  },
  {
    id: 'al_coc_base_4w',
    segment: 'armlifting',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['strength'],
    levels: ['beginner'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'CoC', 'crush', 'beginner', 'strength', '4 weeks', 'balanced'],
    title: 'CoC: crush base (4 wk)',
    subtitle: 'CoC — start',
    focus: 'CoC Trainer and forearm base: closing technique without failure',
    sessionIds: [56, 57, 33],
  },
  {
    id: 'al_coc_strength_8w',
    segment: 'armlifting',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 48,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'CoC', 'crush', 'intermediate', 'strength', '8 weeks', 'balanced'],
    title: 'CoC: strength block (8 wk)',
    subtitle: 'CoC — crush strength',
    focus: 'CoC Gripper + forearm support and pinch for balance',
    sessionIds: [58, 57, 33, 46],
  },
  {
    id: 'al_coc_peaking_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 49,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'CoC', 'crush', 'advanced', 'peaking', '6 weeks', 'balanced'],
    title: 'CoC: meet peaking (6 wk)',
    subtitle: 'CoC — peak',
    focus: 'CoC peaking: heavy closes, technique and deload',
    sessionIds: [59, 57, 35],
  },
  {
    id: 'al_silver_bullet_6w',
    segment: 'armlifting',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 47,
    goals: ['strength'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['armlifting', 'Silver Bullet', 'CoC', 'crush', 'advanced', 'strength', '6 weeks', 'balanced'],
    title: 'Silver Bullet: hold and crush (6 wk)',
    subtitle: 'Silver Bullet — specialization',
    focus: 'Silver Bullet hold as the main stimulus, CoC Gripper and base',
    sessionIds: [60, 57, 35],
  },
  {
    id: 'al_combo_medley_12w',
    segment: 'armlifting',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 49,
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: [
      'armlifting',
      'medley',
      'combined',
      'Rolling Thunder',
      'axle',
      'pinch',
      'hub',
      'CoC',
      'advanced',
      'enhanced',
      '5 days',
      '12 weeks',
      'strength',
      'balanced',
    ],
    title: 'Medley: RT + Axle + pinch + Hub + CoC (12 wk)',
    subtitle: 'Combined preparation',
    focus: '5 implement days: RT, Saxon pinch, CoC, Hub and general base — medley preparation',
    sessionIds: [61, 62, 63, 64, 65],
  },
  // ── Hybrid (8) ──
  {
    id: 'hyb_balanced_base_6w',
    segment: 'hybrid',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 58,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['hybrid', 'table', 'grip', 'armlifting', 'beginner', 'strength', '6 weeks', 'balanced'],
    title: 'Hybrid: table + grip — base (6 wk)',
    subtitle: 'Table and platform 50/50',
    focus: 'Equal base: 2 table days, 1 platform day and 1 support day',
    sessionIds: [66, 67, 68, 69],
  },
  {
    id: 'hyb_hook_8w',
    segment: 'hybrid',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 54,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['hook'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['hybrid', 'hook', 'table', 'grip', 'intermediate', 'strength', '8 weeks'],
    title: 'Hybrid: hook + grip support (8 wk)',
    subtitle: 'Hook with grip insurance',
    focus: 'Hook table + technique + platform support and posterior chain',
    sessionIds: [70, 71, 67, 68],
  },
  {
    id: 'hyb_toproll_8w',
    segment: 'hybrid',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 54,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['toproll'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['hybrid', 'toproll', 'table', 'grip', 'intermediate', 'strength', '8 weeks'],
    title: 'Hybrid: toproll + platform (8 wk)',
    subtitle: 'Toproll and grip',
    focus: 'Toproll table + technique + fat bar/plates + support',
    sessionIds: [72, 67, 71, 68],
  },
  {
    id: 'hyb_press_6w',
    segment: 'hybrid',
    weeks: 6,
    daysPerWeek: 4,
    sessionMinutes: 51,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['press'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['hybrid', 'press', 'pinch', 'intermediate', 'volume', '6 weeks', 'hypertrophy'],
    title: 'Hybrid: press + pinch (6 wk)',
    subtitle: 'Press and pinch',
    focus: 'Strap side pressure + Saxon pinch + table base; side sets within the cap',
    sessionIds: [73, 74, 68, 69],
  },
  {
    id: 'hyb_peaking_6w',
    segment: 'hybrid',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 54,
    goals: ['peaking'],
    levels: ['advanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['hybrid', 'table', 'grip', 'advanced', 'peaking', '6 weeks', 'balanced'],
    title: 'Hybrid: armwrestling meet peaking (6 wk)',
    subtitle: 'Peak with grip support',
    focus: '3 days: competition table, technique and light platform support',
    sessionIds: [75, 71, 76],
  },
  {
    id: 'hyb_hypertrophy_8w',
    segment: 'hybrid',
    weeks: 8,
    daysPerWeek: 5,
    sessionMinutes: 58,
    goals: ['hypertrophy'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['hybrid', 'table', 'grip', 'intermediate', 'volume', '5 days', '8 weeks', 'hypertrophy', 'balanced'],
    title: 'Hybrid: table and grip volume (8 wk, 5 days)',
    subtitle: 'Hypertrophy + grip',
    focus: '5 days: table base, hook emphasis, technique, platform and crush',
    sessionIds: [66, 70, 71, 67, 77],
  },
  {
    id: 'hyb_endurance_8w',
    segment: 'hybrid',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 54,
    goals: ['endurance'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['hybrid', 'table', 'grip', 'intermediate', 'endurance', '8 weeks', 'balanced'],
    title: 'Hybrid: table and grip endurance (8 wk)',
    subtitle: 'Long matches + grip',
    focus: 'High-rep table base + technique + light platform + support',
    sessionIds: [78, 71, 76, 68],
  },
  {
    id: 'hyb_enhanced_12w',
    segment: 'hybrid',
    weeks: 12,
    daysPerWeek: 5,
    sessionMinutes: 58,
    goals: ['strength'],
    levels: ['advanced', 'enhanced'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['hybrid', 'table', 'grip', 'advanced', 'enhanced', '5 days', '12 weeks', 'strength', 'balanced'],
    title: 'Hybrid: 12-week high-volume block',
    subtitle: 'Table + Axle + CoC',
    focus: '5 days: 3 table days + Axle and CoC, long 12-week periodization',
    sessionIds: [66, 72, 71, 79, 77],
  },
  // ── Special (6) ──
  {
    id: 'spec_female_base_4w',
    segment: 'special',
    weeks: 4,
    daysPerWeek: 3,
    sessionMinutes: 58,
    goals: ['strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'project_method',
    tags: ['women', 'female', 'special', 'beginner', 'strength', 'armwrestling', '4 weeks', 'balanced'],
    title: "Women's base block (4 wk)",
    subtitle: "Women's — armwrestling base",
    focus: 'Gentle entry: table, technique and support focused on control and recovery',
    sessionIds: [80, 81, 82],
  },
  {
    id: 'spec_female_strength_8w',
    segment: 'special',
    weeks: 8,
    daysPerWeek: 4,
    sessionMinutes: 58,
    goals: ['strength'],
    levels: ['intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: ['women', 'female', 'special', 'intermediate', 'strength', 'armwrestling', '8 weeks', 'balanced'],
    title: "Women's strength block (8 wk)",
    subtitle: "Women's — strength and volume",
    focus: 'Table, technique, support and grip: 4 days without maxes and with RIR control',
    sessionIds: [80, 82, 81, 83],
  },
  {
    id: 'spec_masters40_6w',
    segment: 'special',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 47,
    goals: ['strength', 'maintenance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['full_gym'],
    provenanceKind: 'practice',
    tags: [
      '40+',
      'masters 40+',
      'masters',
      'special',
      'strength',
      'maintenance',
      'armwrestling',
      '6 weeks',
      'balanced',
    ],
    title: 'Masters 40+: moderate block (6 wk)',
    subtitle: '40+ — 2 heavy sessions max',
    focus: 'More recovery: 2–3 sets, RIR 3, no maximal efforts',
    sessionIds: [84, 85, 86],
  },
  {
    id: 'spec_return_to_load_6w',
    segment: 'special',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 36,
    goals: ['maintenance', 'strength'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['home_minimal', 'full_gym'],
    provenanceKind: 'project_method',
    tags: ['return', 'return to load', 'special', 'maintenance', 'armwrestling', '6 weeks', 'strength', 'balanced'],
    title: 'Return to load: gentle re-entry (6 wk)',
    subtitle: 'Return-to-load — low volume',
    focus:
      'Isometrics, bands and light dumbbells: RIR 4, low volume, no maximal efforts; stop and consult a specialist if pain occurs',
    sessionIds: [87, 88, 89],
  },
  {
    id: 'spec_home_minimal_6w',
    segment: 'special',
    weeks: 6,
    daysPerWeek: 3,
    sessionMinutes: 53,
    goals: ['hypertrophy'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['home_minimal'],
    provenanceKind: 'project_method',
    tags: [
      'home',
      'home minimal',
      'minimal',
      'special',
      'volume',
      'armwrestling',
      '6 weeks',
      'hypertrophy',
      'balanced',
    ],
    title: 'Home/minimal: dumbbells and bands only (6 wk)',
    subtitle: 'Home minimal',
    focus: '6 weeks at home: cup, rotations, drag, hammer and support without a gym or special implements',
    sessionIds: [90, 91, 92],
  },
  {
    id: 'spec_travel_4w',
    segment: 'special',
    weeks: 4,
    daysPerWeek: 2,
    sessionMinutes: 45,
    goals: ['maintenance'],
    levels: ['beginner', 'intermediate'],
    techniques: ['balanced'],
    equipmentProfiles: ['travel', 'full_gym'],
    provenanceKind: 'project_method',
    tags: ['travel', 'hotel', 'special', 'maintenance', '2 days', 'armwrestling', '4 weeks', 'balanced'],
    title: 'Travel/hotel: bands and maintaining form (4 wk, 2 days)',
    subtitle: 'Travel — 2 days per week',
    focus: 'Bands only: 2 sessions per week maintain table vectors while travelling',
    sessionIds: [93, 94],
  },
];

/** EN-записи библиотеки ARM_PROGRAM_LIBRARY: 27 циклов + 20 сплитов (ключ = entry.id). */
const RAW_PROGRAM_LIBRARY_EN: Record<string, Omit<ArmProgramLibraryEntryEn, 'name'>> = {
  'cycle:strengthlog_8': {
    id: 'cycle:strengthlog_8',
    title: 'StrengthLog 8-week (table + base)',
    description:
      'Phase 1 (1–4): base at moderate effort; phase 2 (5–8): +5–10% on base exercises once target reps are completed. Table 1×/week for 20–30 min, not to failure.',
    tags: ['armwrestling', 'table'],
  },
  'cycle:tableready_12': {
    id: 'cycle:tableready_12',
    title: 'Table-Ready 12-week (tendons → table)',
    description:
      'Phase 1: 2×/week tendon conditioning + light table work; phase 2: 3×/week movement-pattern loading; phase 3: table power (explosive + 10–15 s pin holds).',
    tags: ['armwrestling', 'table'],
  },
  'cycle:toproll_6': {
    id: 'cycle:toproll_6',
    title: 'Toproll 6-week (adapt/breakdown/power)',
    description:
      'Toproll: pronation + rising + back pressure. Table 1×/week hard, after gym (fatigued — like in a match).',
    tags: ['armwrestling', 'table', 'toproll', 'press'],
  },
  'cycle:src_toproll_12': {
    id: 'cycle:src_toproll_12',
    title: 'SRC No.4 toproll (12 microcycles, strength)',
    description:
      'Mon Tue Thu Sat. Variety + wave-like cycling. 1RM accuracy 1–3 kg. Requires block + strap/thick/angle handles.',
    tags: ['armwrestling', 'table', 'toproll'],
  },
  'cycle:kuznica_6_8': {
    id: 'cycle:kuznica_6_8',
    title: 'Kuznitsa/Antonov (6 base + 8 pre-contest)',
    description: 'Base 6 wk 3×/week → pre-contest + contest 8 wk 4×/week. MSMK — individually only.',
    tags: ['armwrestling', 'table'],
  },
  'cycle:dobrorezov_44': {
    id: 'cycle:dobrorezov_44',
    title: 'Dobrorezov 12-month (12+12+8+12)',
    description:
      'Annual framework beginner→intermediate: prep 12 + base 12 + strength 8 + specialization 12. For an annual plan.',
    tags: ['armwrestling', 'table'],
  },
  'cycle:grinder_hybrid_12': {
    id: 'cycle:grinder_hybrid_12',
    title: 'Grinder Hybrid 12 (full-body + grip)',
    description:
      'Pull+grip / legs+grip / push+grip + 1–2 grip-mini sessions. Plus deficit/block/tempo work in the strength block.',
    tags: ['hybrid', 'grip'],
  },
  'cycle:coc_8': {
    id: 'cycle:coc_8',
    title: 'CoC 8-week (Trainer–#1 → #1.5/#2)',
    description:
      'Volume base + intensity peak. Extensors with grippers every session. Pinch/thick bar is mandatory assistance, not an accessory.',
    tags: ['armlifting', 'peaking', 'coc', 'pinch'],
  },
  'cycle:coc_12': {
    id: 'cycle:coc_12',
    title: 'CoC 12-week (#1.5/#2 → #2.5/#3)',
    description: 'Certification track. Heavy/volume days at 3×/week. Chalk only, no liquid chalk (IronMind rules).',
    tags: ['armlifting', 'coc'],
  },
  'cycle:for_7': {
    id: 'cycle:for_7',
    title: 'FOR 7-day (overreach + rebound)',
    description:
      'Advanced/enhanced athletes only, with clean CNS/tendons. Specialization — one domain, everything else maintenance.',
    tags: ['hybrid'],
  },
  'cycle:brzenk_1_1': {
    id: 'cycle:brzenk_1_1',
    title: 'Brzenk 1+1 (table + light gym)',
    description:
      'Elite minimalism: strength on the table, even maintenance in the gym. Genetics/technique > volume. Not for beginners without a base.',
    tags: ['armwrestling', 'table'],
  },
  'cycle:larratt_table_bloodflow': {
    id: 'cycle:larratt_table_bloodflow',
    title: 'Larratt (table 2× + blood flow)',
    description:
      'Rising pressure/pronation/back pressure/wrist rise + thumb. Pump hand in same-gender competition. Never jerk — keep technique clean.',
    tags: ['armwrestling', 'table'],
  },
  'cycle:kta_singles': {
    id: 'cycle:kta_singles',
    title: 'KTA singles (Kinney/Horne, 6 days/week)',
    description:
      'Classic CoC certification: negatives + overcrushes + strap holds 5–7 s. 6 days in a row only with clean tendons, otherwise tendinopathy risk.',
    tags: ['armlifting', 'press', 'coc', 'singles'],
  },
  'cycle:schoolboy_push_pull': {
    id: 'cycle:schoolboy_push_pull',
    title: 'Schoolboy PULL/PUSH (Beziazykov 2025)',
    description:
      'Mon PULL / Tue PUSH / Wed GPP / Thu PULL / Fri PUSH / Sun table. Side press wrist-wrench 3×10–15, pressing/army press as a pyramid.',
    tags: ['armwrestling', 'table', 'press'],
  },
  'cycle:ivakin_arm_hand': {
    id: 'cycle:ivakin_arm_hand',
    title: 'Ivakin ARM/HAND 4× (toproll gold standard)',
    description:
      "Taras Ivakin (Larratt's gold standard for toproll): arms and hand on separate days. Triceps 4×6–8 is mandatory (elbow antagonist).",
    tags: ['armwrestling', 'table', 'toproll'],
  },
  'cycle:gog_rt_6': {
    id: 'cycle:gog_rt_6',
    title: 'GodsOfGrip RT-6 (% of max)',
    description:
      'Paid spreadsheet method: enter your max — get working weights (warm-up + work). Holds are lighter than reps — reduce weight for rep sets.',
    tags: ['armlifting', 'grip'],
  },
  'cycle:horne_basic_12': {
    id: 'cycle:horne_basic_12',
    title: 'Horne basic 12 (3×/week pinch/curl/wrist)',
    description:
      'David Horne (multiple-time grip world champion): 4 exercises after a regular workout or separately. Minimal equipment.',
    tags: ['armlifting', 'pinch', 'grip'],
  },
  'cycle:levan_pyramid_4': {
    id: 'cycle:levan_pyramid_4',
    title: 'Levan pyramid 4× (%1RM, 3 h)',
    description:
      'Saginashvili: base unchanged since the 2010s — biceps+wrist+pronation with heavy pyramids. Elite volume: scale it down; deadlifts load the wrists.',
    tags: ['armwrestling'],
  },
  'cycle:donatif_adv_8': {
    id: 'cycle:donatif_adv_8',
    title: 'Donatif advanced 8 (max/dynamic/endurance)',
    description:
      'Sessions with a precise goal (pronation / back pressure / hook isometric), angles as at the start. Medial elbow is the frequency limiter.',
    tags: ['armwrestling', 'table', 'hook', 'press'],
  },
  'cycle:offseason_base_10': {
    id: 'cycle:offseason_base_10',
    title: 'Off-season 10 (GPP → base → strength)',
    description:
      'Off-season framework: 3 wk GPP (tendons/technique/recovery) → 4 wk base (volume, legs/core anchor base) → ramp into strength. No singles or failure sets.',
    tags: ['armwrestling', 'table', 'singles'],
  },
  'cycle:kingsmove_8': {
    id: 'cycle:kingsmove_8',
    title: 'Kingsmove 8 (defense: back-wrist + containment)',
    description:
      'Defense specialization: wrist extensors (kingsmove), finger containment, back pressure. 2 table days/week — one defensive (resistance), one sparring. Elbow is the limiter: with pain ≥4 use isometrics only.',
    tags: ['armwrestling', 'table', 'press'],
  },
  'cycle:hook_press_8': {
    id: 'cycle:hook_press_8',
    title: 'Hook + Press 8 (inside + side)',
    description:
      'Hybrid attack: hook (cup+supination+brachialis) and press chain (side pressure, triceps, shoulder). Humerus guard is active: side ≤ cap, RIR≥2. Table 1×/week focused on the start from the hook.',
    tags: ['armwrestling', 'table', 'hook', 'press'],
  },
  'cycle:waf_season_16': {
    id: 'cycle:waf_season_16',
    title: 'WAF season 16 (base → specificity → taper → peak)',
    description:
      'Full season to Worlds: base 6 wk (GPP+volume) → specificity 8 wk (start angles, matchups) → taper 1 wk + peak. 2 table days/week in specificity, 1 in base. After a competition — a recovery week instead of W1 of the next cycle.',
    tags: ['armwrestling', 'table', 'peaking'],
  },
  'cycle:rt_ladder_8': {
    id: 'cycle:rt_ladder_8',
    title: 'RT ladder 8 (% of max, Rolling Thunder)',
    description:
      'Classic percentage ladder for Rolling Thunder from your current max: volume → intensity → singles → test. Every pull DOH without straps, chalk; wrist extensors and pinch are mandatory assistance, not an accessory.',
    tags: ['armlifting', 'singles', 'pinch', 'grip'],
  },
  'cycle:axle_pinch_10': {
    id: 'cycle:axle_pinch_10',
    title: 'Axle + Pinch 10 (two-implement block)',
    description:
      'Two-implement Axle + Saxon/Pinch preparation: two incompatible adaptations (support DOH and pinch) develop in parallel on different days. Hub/Euro are assistance. Test both implements in W10 after 72 h rest.',
    tags: ['armlifting', 'pinch', 'axle'],
  },
  'cycle:women_base_8': {
    id: 'cycle:women_base_8',
    title: "Women's base 8 (forearm + grip)",
    description:
      "Starting women's base: table technique, cup/supination/grip without failure sets, anchor base for the side chain. If on a deficit (stage prep) — volume at the lower bound, protein ≥2 g/kg, iron/ferritin monitoring.",
    tags: ['armwrestling', 'table', 'women', 'grip'],
  },
  'cycle:post_injury_return_6': {
    id: 'cycle:post_injury_return_6',
    title: 'Post-injury return 6 (tendon-first)',
    description:
      'Return after elbow/wrist injury: isometrics and light isotonic work, 3 s eccentrics, no maxes and no table. Progress = pain-free repetition; if symptoms recur — see a doctor, do not "push through".',
    tags: ['armwrestling', 'return'],
  },
  'split:arm_2_table_support': {
    id: 'split:arm_2_table_support',
    title: 'Arm 2×/week — Table + Support',
    description: 'Beginner: heavy table 1× + support 1×. Tendon adaptation, 3 months without 100% sparring.',
    tags: ['table'],
  },
  'split:arm_3_full': {
    id: 'split:arm_3_full',
    title: 'Arm 3×/week — Full arm',
    description: 'Table + grip + support. 48 h between heavy sessions.',
    tags: ['table', 'grip'],
  },
  'split:arm_4_upper_lower': {
    id: 'split:arm_4_upper_lower',
    title: 'Arm 4×/week — Table/Grip/Technique/Support',
    description: 'StrengthLog classic: 2 table days (heavy+technique) + grip + support. 1–2 rest days.',
    tags: ['table', 'grip'],
  },
  'split:arm_5_specialized': {
    id: 'split:arm_5_specialized',
    title: 'Arm 5×/week — PRO specialization',
    description:
      'PRO: heavy table + hammer + heavy grip + table technique + support. For advanced athletes with good recovery.',
    tags: ['table', 'grip'],
  },
  'split:arm_rolling_3_1': {
    id: 'split:arm_rolling_3_1',
    title: 'Rolling 3/1 (4 days)',
    description: '3/1 rolling: table/grip/support/rest. Not tied to a week, like bb rolling.',
    tags: ['table', 'grip'],
  },
  'split:grip_3_support': {
    id: 'split:grip_3_support',
    title: 'Grip 3× — Support/Pinch/Crush',
    description: 'Armlifting: support (Rolling Thunder/Axle) + pinch (Saxon/Hub) + crush (CoC).',
    tags: ['grip', 'armlifting'],
  },
  'split:grip_4_mixed': {
    id: 'split:grip_4_mixed',
    title: 'Grip 4× — Mixed',
    description: 'Armlifting 4×: support 2× + pinch + crush. For competitions.',
    tags: ['grip', 'armlifting'],
  },
  'split:hybrid_4_arm_pl': {
    id: 'split:hybrid_4_arm_pl',
    title: 'Hybrid 4× — Arm + Support + Legs',
    description: 'Hybrid: table + grip + support + legs/core (anchor).',
    tags: ['table', 'grip', 'hybrid'],
  },
  'split:arm_6_pro_table_grip': {
    id: 'split:arm_6_pro_table_grip',
    title: 'Arm 6×/week — PRO table + grip',
    description:
      'PRO 6×/week: 2 heavy table days (heavy table + pronation table) + table technique + 2 grip days (heavy grip + support grip) + support. Only advanced/enhanced with good recovery — practice, not a medical standard.',
    tags: ['table', 'grip', '6×'],
  },
  'split:arm_2_maintenance': {
    id: 'split:arm_2_maintenance',
    title: 'Arm 2×/week — Maintenance',
    description:
      'Maintenance 2×/week: 1 heavy table + 1 support when time is short. Volume below developmental — maintenance practice, not a medical standard.',
    tags: ['table', 'grip'],
  },
  'split:arm_1_travel': {
    id: 'split:arm_1_travel',
    title: 'Arm 1×/week — Travel/high life load',
    description:
      '1×/week: full arm for a business trip or high life load. Maintenance, not development; when possible return to 2–3 days.',
    tags: ['travel'],
  },
  'split:arm_3_home_minimal': {
    id: 'split:arm_3_home_minimal',
    title: 'Arm 3×/week — Home/minimal equipment',
    description:
      '3×/week at home with minimal equipment (bands/expander): armwrestling base + support + hammer. No table required — practice, not a medical standard.',
    tags: ['table', 'home'],
  },
  'split:arm_4_women_base': {
    id: 'split:arm_4_women_base',
    title: "Arm 4×/week — Women's base (table/grip/support/technique)",
    description:
      "Women's base 4×/week: heavy table + grip + support + table technique. Volume and intensity — individual by recovery; practice, not a medical recommendation.",
    tags: ['table', 'grip', 'women'],
  },
  'split:arm_3_masters40': {
    id: 'split:arm_3_masters40',
    title: 'Arm 3×/week — 40+ (max 2 heavy sessions)',
    description:
      '40+: no more than 2 heavy sessions (table + grip) and support, more recovery days. Not a medical recommendation — with limitations coordinate load with a doctor.',
    tags: ['table', 'grip', '40+'],
  },
  'split:arm_4_press_triceps': {
    id: 'split:arm_4_press_triceps',
    title: 'Arm 4×/week — Press emphasis (side/press)',
    description:
      'Press emphasis 4×/week: side pressure/press (side press + support) + heavy table + armwrestling base. Triceps works in the press chain; the model has no separate muscle for it — practice, not a medical standard.',
    tags: ['table', 'press'],
  },
  'split:arm_4_toproll_grip': {
    id: 'split:arm_4_toproll_grip',
    title: 'Arm 4×/week — Toproll/rising/pronation',
    description:
      'Toproll emphasis 4×/week: pronation table, heavy grip, rising base and support. For the chosen toproll technique; practice, not a medical standard.',
    tags: ['table', 'grip', 'toproll'],
  },
  'split:arm_4_hook_inside': {
    id: 'split:arm_4_hook_inside',
    title: 'Arm 4×/week — Hook/cup/back pressure',
    description:
      'Hook emphasis 4×/week: cup table, back pressure, supination table and hammer. For the chosen hook technique; practice, not a medical standard.',
    tags: ['table', 'press', 'hook'],
  },
  'split:arm_3_armlifting': {
    id: 'split:arm_3_armlifting',
    title: 'Arm 3×/week — Armlifting',
    description:
      'Armlifting 3×/week: support (Rolling Thunder/Axle) + pinch (Saxon/Hub) + general grip base. Practice, not a medical standard.',
    tags: ['grip', 'armlifting'],
  },
  'split:arm_4_armlifting_hybrid': {
    id: 'split:arm_4_armlifting_hybrid',
    title: 'Arm 4×/week — Armlifting + table (hybrid)',
    description:
      'Hybrid 4×/week: armlifting (support + pinch) + heavy table + hybrid session (table/grip/side). Combining armlifting and armwrestling; practice, not a medical standard.',
    tags: ['table', 'grip', 'armlifting', 'hybrid'],
  },
  'split:arm_3_peaking': {
    id: 'split:arm_3_peaking',
    title: 'Arm 3×/week — Peaking/contest cycle',
    description:
      'Peak/contest cycle 3×/week: heavy table + table technique + light support, less volume. For advanced/enhanced during peaking; practice, not a medical guarantee of results.',
    tags: ['table', 'peaking'],
  },
};

export const ARM_PROGRAM_LIBRARY_EN: Record<string, ArmProgramLibraryEntryEn> = Object.fromEntries(
  Object.values(RAW_PROGRAM_LIBRARY_EN).map((entry) => [entry.id, { ...entry, name: entry.title }] as const),
);

const DISCIPLINE_EN: Record<string, string> = {
  armwrestling: 'armwrestling',
  armlifting: 'armlifting',
  hybrid: 'hybrid (table + platform)',
};

const LEVEL_EN: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  enhanced: 'enhanced',
};

const GOAL_EN: Record<string, string> = {
  strength: 'strength',
  peaking: 'meet peaking',
  hypertrophy: 'forearm hypertrophy',
  endurance: 'endurance',
  maintenance: 'maintenance',
};

const TECHNIQUE_EN: Record<string, string> = {
  balanced: 'balanced',
  hook: 'hook',
  toproll: 'toproll',
  press: 'press',
};

const EQUIPMENT_EN: Record<string, string> = {
  full_gym: 'full gym',
  home_minimal: 'home/minimal',
  travel: 'travel (bands/bodyweight)',
};

function provenanceNoteEn(segment: ArmReadyProgramSegment, kind: ArmProgramProvenanceKind): string {
  if (kind === 'project_method') {
    if (segment === 'hybrid') {
      return 'Project methodology: hybrid structure assembled from ARM planner phases and catalog exercises; not a medical standard and not a clinical study.';
    }
    if (segment === 'special') {
      return 'Project methodology: special structure assembled from ARM planner phases and catalog exercises; not a medical standard and not a clinical study.';
    }
    return 'Project methodology: structure assembled from ARM planner phases and the exercise catalog; not a medical standard and not a clinical study.';
  }
  if (segment === 'armlifting') {
    return 'Armlifting practice: implement protocols and training schemes using ARM catalog exercises; not a medical standard and not a clinical study.';
  }
  if (segment === 'hybrid') {
    return 'Hybrid training practice (table + platform/grip): training schemes using ARM catalog exercises; not a medical standard and not a clinical study.';
  }
  if (segment === 'special') {
    return 'Armwrestling/armlifting practice: training schemes using ARM catalog exercises; not a medical standard and not a clinical study.';
  }
  return 'Armwrestling practice: training schemes and ARM catalog exercises; not a medical standard and not a clinical study.';
}

function segmentDiscipline(segment: ArmReadyProgramSegment): 'armwrestling' | 'armlifting' | 'hybrid' {
  if (segment === 'hybrid') return 'hybrid';
  if (segment === 'armlifting') return 'armlifting';
  return 'armwrestling';
}

function defaultDescriptionEn(def: ArmReadyProgramDef): string {
  const levels = def.levels.map((l) => LEVEL_EN[l] || l).join('/');
  const goals = def.goals.map((g) => GOAL_EN[g] || g).join('/');
  const techs = def.techniques.map((t) => TECHNIQUE_EN[t] || t).join('/');
  const equip = def.equipmentProfiles.map((e) => EQUIPMENT_EN[e] || e).join(' or ');
  const discipline = DISCIPLINE_EN[segmentDiscipline(def.segment)] || def.segment;
  return `${def.title}: ${def.weeks}-week ready-made program (${def.daysPerWeek} days/week, ~${def.sessionMinutes} min/session) in ${discipline}; goal — ${goals}, level — ${levels}, style — ${techs}; equipment — ${equip}. ${def.focus}. Each week contains specific ARM catalog exercises with sets, reps or holds, RIR and load specification; at compile time kilograms are calculated only from your working max (without a working max external weights are 0 kg, no made-up numbers).`;
}

function defaultWhyForWhomEn(def: ArmReadyProgramDef): string[] {
  const levels = def.levels.map((l) => LEVEL_EN[l] || l).join('/');
  const goals = def.goals.map((g) => GOAL_EN[g] || g).join('/');
  const equip = def.equipmentProfiles.map((e) => EQUIPMENT_EN[e] || e).join(' / ');
  const blockKind =
    def.weeks <= 4 ? 'short block or peaking prep' : def.weeks <= 6 ? 'medium mesocycle' : 'full mesocycle';
  return [
    `Who it is for: athletes at level ${levels} in ${DISCIPLINE_EN[segmentDiscipline(def.segment)]} with the goal of ${goals}.`,
    `Format: ${def.weeks} wk × ${def.daysPerWeek} days/wk — ${blockKind}; equipment: ${equip}.`,
    `Program focus: ${def.focus}.`,
  ];
}

function defaultTradeoffsEn(def: ArmReadyProgramDef): string[] {
  const out: string[] = [
    'A ready-made program is a training template, not a medical prescription: with pain, injury or limitations use adaptation/substitution and consult a specialist.',
  ];
  if (def.equipmentProfiles.includes('full_gym')) {
    out.push(
      'Requires access to «full gym» equipment or exercise substitution via equipment adaptation (with diff/warning).',
    );
  } else if (def.equipmentProfiles.includes('home_minimal')) {
    out.push(
      'Home-minimal setup limits implement choice: some table/platform-specific exercises are substituted by equipment.',
    );
  } else {
    out.push(
      'Travel format is limited to bands/bodyweight: table strength specificity is supported, but maximal loads are not reproduced.',
    );
  }
  if (def.goals.includes('peaking')) {
    out.push('Peak week requires freshness: do not combine it with heavy unrelated load and monitor recovery.');
  } else {
    out.push(
      'Progress requires regular diary logging and honest RIR; without a working max, external weights are not calculated (0 kg / guidance).',
    );
  }
  return out;
}

function buildArmReadyProgramEn(def: ArmReadyProgramDef): ArmReadyProgramEn {
  const sessions = def.sessionIds.map((id) => SESSION_EN[id]).filter(Boolean);
  const provenanceNote = provenanceNoteEn(def.segment, def.provenanceKind);
  return {
    id: def.id,
    segment: def.segment,
    title: def.title,
    subtitle: def.subtitle,
    description: defaultDescriptionEn(def),
    focus: def.focus,
    whyForWhom: defaultWhyForWhomEn(def),
    tradeoffs: defaultTradeoffsEn(def),
    provenance: { kind: def.provenanceKind, note: provenanceNote },
    provenanceNote,
    tags: def.tags.slice(),
    weeks: def.weeks,
    daysPerWeek: def.daysPerWeek,
    sessionMinutes: def.sessionMinutes,
    goals: def.goals.slice(),
    levels: def.levels.slice(),
    techniques: def.techniques.slice(),
    equipmentProfiles: def.equipmentProfiles.slice(),
    sessions,
  };
}

/** EN-данные всех 64 готовых ARM-программ (ключ — id программы). */
export const ARM_READY_PROGRAMS_EN: Record<string, ArmReadyProgramEn> = Object.fromEntries(
  PROGRAM_DEFS.map((def) => [def.id, buildArmReadyProgramEn(def)] as const),
);

export function getArmReadyProgramEn(id: string): ArmReadyProgramEn | undefined {
  return ARM_READY_PROGRAMS_EN[String(id ?? '')];
}

function readyEn(id: string): ArmReadyProgramEn | undefined {
  return ARM_READY_PROGRAMS_EN[String(id ?? '')];
}

export function armReadyProgramTitle(id: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') return readyEn(id)?.title || fallback || id;
  return fallback || id;
}

export function armReadyProgramSubtitle(id: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') return readyEn(id)?.subtitle || fallback;
  return fallback;
}

export function armReadyProgramDescription(id: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') return readyEn(id)?.description || fallback;
  return fallback;
}

export function armReadyProgramFocus(id: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') return readyEn(id)?.focus || fallback;
  return fallback;
}

export function armReadyProgramWhyForWhom(id: string, locale: ArmUiLocale = 'ru', fallback: string[] = []): string[] {
  if (locale === 'en') {
    const hit = readyEn(id)?.whyForWhom;
    if (hit?.length) return hit.slice();
  }
  return Array.isArray(fallback) ? fallback.slice() : [];
}

export function armReadyProgramTradeoffs(id: string, locale: ArmUiLocale = 'ru', fallback: string[] = []): string[] {
  if (locale === 'en') {
    const hit = readyEn(id)?.tradeoffs;
    if (hit?.length) return hit.slice();
  }
  return Array.isArray(fallback) ? fallback.slice() : [];
}

export function armReadyProgramProvenanceNote(id: string, locale: ArmUiLocale = 'ru', fallback = ''): string {
  if (locale === 'en') {
    const hit = readyEn(id);
    if (hit) return hit.provenance.note || hit.provenanceNote || fallback;
  }
  return fallback;
}

/**
 * EN-текст недели (focus/note) по тем же правилам, что expandBlueprintWeeks:
 * префикс фазы + focus программы; note старта/разгрузки/пика.
 * Для locale !== 'en' возвращает переданные fallback-поля без изменений.
 */
export function armReadyProgramWeekText(
  programId: string,
  week: { week?: number; phase?: ArmPhase | string; focus?: string; note?: string },
  locale: ArmUiLocale = 'en',
): { focus: string; note?: string } {
  const fallbackFocus = typeof week?.focus === 'string' ? week.focus : '';
  const fallbackNote = typeof week?.note === 'string' ? week.note : undefined;
  if (locale !== 'en') {
    return fallbackNote != null ? { focus: fallbackFocus, note: fallbackNote } : { focus: fallbackFocus };
  }
  const en = readyEn(programId);
  if (!en) {
    return fallbackNote != null ? { focus: fallbackFocus, note: fallbackNote } : { focus: fallbackFocus };
  }
  const phase = String(week?.phase || 'accumulation');
  const weekNo = Math.max(1, Math.round(Number(week?.week) || 1));
  const prefix =
    phase === 'deload'
      ? `Deload (volume −40%, RIR +2): `
      : phase === 'peaking'
        ? `Peaking/taper: `
        : phase === 'intensification'
          ? `Intensification: `
          : `Accumulation: `;
  const focus = `${prefix}${en.focus}`;
  const notes: string[] = [];
  if (weekNo === 1) notes.push(`Start of program «${en.title}»: ${en.focus}.`);
  if (phase === 'deload') {
    notes.push(`Deload week ${weekNo}: sets ×0.6, RIR +2, load ×0.82 — recovery before the next block.`);
  } else if (phase === 'peaking' && weekNo === en.weeks) {
    notes.push(`Peak week ${weekNo}: taper to the start, minimal volume, technique and freshness.`);
  }
  return notes.length ? { focus, note: notes.join(' ') } : { focus };
}

/** EN-текст сессии по порядковому индексу в weeksPlan (fallback — RU-поля для неизвестных id). */
export function armReadyProgramSessionText(
  programId: string,
  sessionIndex: number,
  locale: ArmUiLocale = 'en',
  fallback?: { title?: string; focus?: string },
): { title: string; focus: string } {
  if (locale === 'en') {
    const hit = readyEn(programId)?.sessions[Number(sessionIndex)];
    if (hit) return { title: hit.title, focus: hit.focus };
  }
  return {
    title: typeof fallback?.title === 'string' ? fallback.title : '',
    focus: typeof fallback?.focus === 'string' ? fallback.focus : '',
  };
}

function libraryEnFor(id: string): ArmProgramLibraryEntryEn | undefined {
  const key = String(id ?? '');
  return (
    ARM_PROGRAM_LIBRARY_EN[key] || ARM_PROGRAM_LIBRARY_EN[`cycle:${key}`] || ARM_PROGRAM_LIBRARY_EN[`split:${key}`]
  );
}

function entryId(entry: ArmProgramEntryLike): string {
  return typeof entry === 'string' ? entry : String(entry?.id ?? '');
}

export function armProgramEntryTitle(entry: ArmProgramEntryLike, locale: ArmUiLocale = 'ru'): string {
  const id = entryId(entry);
  if (locale === 'en') {
    const direct = typeof entry === 'string' ? '' : entry.titleEn || '';
    return direct || libraryEnFor(id)?.title || (typeof entry === 'string' ? id : entry.title || id);
  }
  return typeof entry === 'string' ? libraryEnFor(id)?.title || id : entry.title || id;
}

export function armProgramEntryDescription(entry: ArmProgramEntryLike, locale: ArmUiLocale = 'ru'): string {
  const id = entryId(entry);
  if (locale === 'en') {
    const direct = typeof entry === 'string' ? '' : entry.descriptionEn || '';
    return direct || libraryEnFor(id)?.description || (typeof entry === 'string' ? '' : entry.description || '');
  }
  return typeof entry === 'string' ? libraryEnFor(id)?.description || '' : entry.description || '';
}

export function armProgramEntryTags(entry: ArmProgramEntryLike, locale: ArmUiLocale = 'ru'): string[] {
  const id = entryId(entry);
  if (locale === 'en') {
    const direct = typeof entry === 'string' ? undefined : entry.tagsEn;
    const hit = direct?.length ? direct : libraryEnFor(id)?.tags;
    if (hit?.length) return hit.slice();
    if (typeof entry !== 'string' && Array.isArray(entry.tags)) {
      return entry.tags.map((t) => ARM_TAG_EN[t] || t);
    }
    return [];
  }
  return typeof entry === 'string' ? [] : Array.isArray(entry.tags) ? entry.tags.slice() : [];
}

export function armProgramLibraryEntryEn(id: string): ArmProgramLibraryEntryEn | undefined {
  return libraryEnFor(id);
}

/* ── EN-локаль предупреждений/диффов компилятора готовых программ ── */

const SESSION_TAG_EN: Record<string, string> = {
  TableHeavy: 'Table · heavy',
  TableTech: 'Table · technique',
  TableCup: 'Table · cup',
  TablePronation: 'Table · pronation',
  TableSupination: 'Table · supination',
  GripHeavy: 'Grip · heavy',
  GripTech: 'Grip · technique',
  Support: 'Support / GPP',
  SupportGrip: 'Grip · support',
  LegsCore: 'Legs & core (anchor)',
  Test: 'Test session',
  Recovery: 'Recovery',
  BackPress: 'Back pressure',
  SidePress: 'Side pressure',
  Hammer: 'Hammer · brachialis',
  CrushGrip: 'Grip · crush',
  PinchGrip: 'Pinch grip',
  HubPinch: 'Hub / pinch',
  FullArm: 'Arms · full volume',
  HybridArm: 'Hybrid · ARM',
  ArmWrestlingBase: 'Armwrestling · base',
  ArmLiftingBase: 'Armlifting · base',
};

const PROVENANCE_EN: Record<string, string> = {
  faithful: 'Faithful protocol',
  catalog: 'ARM catalog',
  finalizer: 'Auto-picked',
  coach: 'Coach',
  manual: 'Manual',
  imported: 'Imported',
  official_rules: 'Official rules',
  evidence: 'Evidence-informed',
  practice: 'Practice',
  project_method: 'Project method',
};

const MUSCLE_TOKEN_RE_EN = new RegExp(
  `\\b(${Object.keys(ARM_MUSCLE_EN)
    .sort((a, b) => b.length - a.length)
    .join('|')})\\b`,
  'g',
);

const lv = (v: string): string =>
  LEVEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const gl = (v: string): string =>
  GOAL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const tc = (v: string): string =>
  TECHNIQUE_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const pv = (v: string): string =>
  PROVENANCE_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const tg = (v: string): string => SESSION_TAG_EN[String(v ?? '').trim()] || String(v ?? '');
const msc = (v: string): string => ARM_MUSCLE_EN[String(v ?? '').trim()] || String(v ?? '');
const ename = (v: string): string => EXERCISE_REFERENCE_EN[String(v ?? '').trim()] || String(v ?? '');
// Подписи для fallback-токенов — те же EN-метки, что в arm-labels-ru (арм-метки UI).
const EQUIP_LABEL_EN: Record<string, string> = {
  full_gym: 'Full gym',
  home_minimal: 'Home / minimal',
  travel: 'Travel / minimal',
};
const DISC_LABEL_EN: Record<string, string> = {
  armwrestling: 'Armwrestling',
  armlifting: 'Armlifting',
  hybrid: 'Hybrid',
};
const GOAL_LABEL_EN: Record<string, string> = {
  strength: 'Strength',
  peaking: 'Meet peaking',
  hypertrophy: 'Hypertrophy',
  endurance: 'Endurance',
  maintenance: 'Maintenance',
};
const TECH_LABEL_EN: Record<string, string> = {
  balanced: 'Balanced',
  hook: 'Hook',
  toproll: 'Toproll',
  press: 'Press',
};
const LEVEL_LABEL_EN: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  enhanced: 'enhanced',
};
const equipLabel = (v: string): string =>
  EQUIP_LABEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const discLabel = (v: string): string =>
  DISC_LABEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const goalLabel = (v: string): string =>
  GOAL_LABEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const techLabel = (v: string): string =>
  TECH_LABEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const levelLabel = (v: string): string =>
  LEVEL_LABEL_EN[
    String(v ?? '')
      .trim()
      .toLowerCase()
  ] || String(v ?? '');
const lvList = (v: string): string =>
  String(v ?? '')
    .split(',')
    .map((x) => lv(x.trim()))
    .join(', ');
type ReadyMessageRule = { re: RegExp; fn: (m: RegExpExecArray) => string };

const READY_MESSAGE_RULES: ReadyMessageRule[] = [
  {
    re: /^Уровень «(.+)» не распознан — используется «(.+)»\.$/,
    fn: (m) => `Level "${m[1]}" not recognized — using "${lv(m[2])}".`,
  },
  {
    re: /^Уровень переопределён: (.+) → (.+)\.$/,
    fn: (m) => `Level overridden: ${lv(m[1])} → ${lv(m[2])}.`,
  },
  {
    re: /^Уровень изменён на «(.+)» \(программа заявлена для уровней: (.*)\)\.$/,
    fn: (m) => `Level changed to "${lv(m[1])}" (program is listed for levels: ${lvList(m[2])}).`,
  },
  {
    re: /^Уровень поднят до минимального для программы: (.+) → (.+)\.$/,
    fn: (m) => `Level raised to the program minimum: ${lv(m[1])} → ${lv(m[2])}.`,
  },
  {
    re: /^Программа требует минимальный уровень «(.+)» — уровень поднят с «(.+)»\.$/,
    fn: (m) => `Program requires minimum level "${lv(m[1])}" — level raised from "${lv(m[2])}".`,
  },
  {
    re: /^Цель «(.+)» не распознана — используется «(.+)»\.$/,
    fn: (m) => `Goal "${gl(m[1])}" not recognized — using "${gl(m[2])}".`,
  },
  {
    re: /^Цель переопределена: (.+) → (.+)\.$/,
    fn: (m) => `Goal overridden: ${gl(m[1])} → ${gl(m[2])}.`,
  },
  {
    re: /^Цель изменена на «(.+)» \(режим adapt\)\.$/,
    fn: (m) => `Goal changed to "${gl(m[1])}" (adapt mode).`,
  },
  {
    re: /^faithful: цель (.+) не применяется — сохранена (.+)\.$/,
    fn: (m) => `faithful: goal ${gl(m[1])} not applied — kept ${gl(m[2])}.`,
  },
  {
    re: /^Режим faithful: цель «(.+)» сохранена, «(.+)» проигнорирована\.$/,
    fn: (m) => `faithful mode: goal "${gl(m[1])}" kept, "${gl(m[2])}" ignored.`,
  },
  {
    re: /^Стиль «(.+)» не распознан — используется «(.+)»\.$/,
    fn: (m) => `Style "${tc(m[1])}" not recognized — using "${tc(m[2])}".`,
  },
  {
    re: /^Стиль переопределён: (.+) → (.+)\.$/,
    fn: (m) => `Style overridden: ${tc(m[1])} → ${tc(m[2])}.`,
  },
  {
    re: /^Стиль изменён на «(.+)» \(режим adapt\)\.$/,
    fn: (m) => `Style changed to "${tc(m[1])}" (adapt mode).`,
  },
  {
    re: /^faithful: стиль (.+) не применяется — сохранён (.+)\.$/,
    fn: (m) => `faithful: style ${tc(m[1])} not applied — kept ${tc(m[2])}.`,
  },
  {
    re: /^Режим faithful: стиль «(.+)» сохранён, «(.+)» проигнорирован\.$/,
    fn: (m) => `faithful mode: style "${tc(m[1])}" kept, "${tc(m[2])}" ignored.`,
  },
  {
    re: /^targetWeeks=(.+) не распознан — длительность (\d+) нед сохранена\.$/,
    fn: (m) => `targetWeeks=${m[1]} not recognized — duration ${m[2]} wk kept.`,
  },
  {
    re: /^faithful: targetWeeks=(\S+) не применяется — структура сохранена \((\d+) нед\)\.$/,
    fn: (m) => `faithful: targetWeeks=${m[1]} not applied — structure kept (${m[2]} wk).`,
  },
  {
    re: /^Режим faithful: длительность (\d+) нед сохранена, targetWeeks=(\S+) проигнорирован\.$/,
    fn: (m) => `faithful mode: duration ${m[1]} wk kept, targetWeeks=${m[2]} ignored.`,
  },
  {
    re: /^targetWeeks=(\S+) ограничен диапазоном \[(\d+); (\d+)\] → (\d+)\.$/,
    fn: (m) => `targetWeeks=${m[1]} clamped to range [${m[2]}; ${m[3]}] → ${m[4]}.`,
  },
  {
    re: /^targetWeeks=(\S+) вне допустимого диапазона \[(\d+); (\d+)\] — использовано (\d+) нед\.$/,
    fn: (m) => `targetWeeks=${m[1]} outside allowed range [${m[2]}; ${m[3]}] — using ${m[4]} wk.`,
  },
  {
    re: /^Длительность адаптирована: (\d+) → (\d+) нед \(недели сопоставлены детерминированно: (.*)\)\.$/,
    fn: (m) => `Duration adapted: ${m[1]} → ${m[2]} wk (weeks mapped deterministically: ${m[3]}).`,
  },
  {
    re: /^Длительность изменена: (\d+) → (\d+) нед \(режим adapt\)\.$/,
    fn: (m) => `Duration changed: ${m[1]} → ${m[2]} wk (adapt mode).`,
  },
  {
    re: /^daysPerWeek=(.+) не распознан — сохранено (\d+) дн\/нед\.$/,
    fn: (m) => `daysPerWeek=${m[1]} not recognized — kept ${m[2]} days/week.`,
  },
  {
    re: /^faithful: daysPerWeek=(\S+) не применяется — сохранено (\d+) дн\/нед\.$/,
    fn: (m) => `faithful: daysPerWeek=${m[1]} not applied — kept ${m[2]} days/week.`,
  },
  {
    re: /^Режим faithful: число дней (\d+) сохранено, daysPerWeek=(\S+) проигнорирован\.$/,
    fn: (m) => `faithful mode: ${m[1]} days kept, daysPerWeek=${m[2]} ignored.`,
  },
  {
    re: /^daysPerWeek=(\S+) больше числа сессий программы \((\d+)\) — оставлено (\d+)\.$/,
    fn: (m) => `daysPerWeek=${m[1]} exceeds program sessions (${m[2]}) — kept ${m[3]}.`,
  },
  {
    re: /^В программе (\d+) сессий\/нед — daysPerWeek=(\S+) ограничен до (\d+)\.$/,
    fn: (m) => `Program has ${m[1]} sessions/wk — daysPerWeek=${m[2]} capped to ${m[3]}.`,
  },
  {
    re: /^Число дней сокращено: (\d+) → (\d+) дн\/нед \(сессии сняты по порядку\)\.$/,
    fn: (m) => `Days reduced: ${m[1]} → ${m[2]} days/week (sessions removed in order).`,
  },
  {
    re: /^Адаптация: дней в неделю (\d+) → (\d+) \(лишние сессии сняты\)\.$/,
    fn: (m) => `Adaptation: days per week ${m[1]} → ${m[2]} (extra sessions removed).`,
  },
  {
    re: /^planStartDate «(.+)» не ISO YYYY-MM-DD — дата старта не применена\.$/,
    fn: (m) => `planStartDate "${m[1]}" is not ISO YYYY-MM-DD — start date not applied.`,
  },
  {
    re: /^Упражнение «(.+)» отсутствует в каталоге — пропущено\.$/,
    fn: (m) => `Exercise "${ename(m[1])}" is missing from the catalog — skipped.`,
  },
  {
    re: /^Упражнение «(.+)» отсутствует в каталоге ARM — пропущено\.$/,
    fn: (m) => `Exercise "${ename(m[1])}" is missing from the ARM catalog — skipped.`,
  },
  {
    re: /^Травма \((.+)\): упражнение «(.+)» исключено \(exclude\)\.$/,
    fn: (m) => `Injury (${msc(m[1])}): exercise "${ename(m[2])}" excluded (exclude).`,
  },
  {
    re: /^Травма \((.+)\): упражнение «(.+)» исключено из программы \(exclude\) — безопасная замена автоматически не назначается\.$/,
    fn: (m) =>
      `Injury (${msc(m[1])}): exercise "${ename(m[2])}" excluded from the program (exclude) — a safe replacement is not assigned automatically.`,
  },
  {
    re: /^Травма \((.+)\): объём «(.+)» снижен ×(\d+(?:\.\d+)?) \((\d+)%\)\.$/,
    fn: (m) => `Injury (${msc(m[1])}): volume of "${ename(m[2])}" reduced ×${m[3]} (${m[4]}%).`,
  },
  {
    re: /^Травма \((.+)\): объём упражнения «(.+)» снижен до (\d+)%\.$/,
    fn: (m) => `Injury (${msc(m[1])}): volume of "${ename(m[2])}" reduced to ${m[3]}%.`,
  },
  {
    re: /^Травма \((.+)\): повторы «(.+)» ограничены ≤(\d+)\.$/,
    fn: (m) => `Injury (${msc(m[1])}): reps of "${ename(m[2])}" capped at ≤${m[3]}.`,
  },
  {
    re: /^Травма \((.+)\): повторы упражнения «(.+)» ограничены до (\d+)\.$/,
    fn: (m) => `Injury (${msc(m[1])}): reps of "${ename(m[2])}" capped at ${m[3]}.`,
  },
  {
    re: /^Травма \((.+)\): вес «(.+)» снижен до (\d+)% \(weightPct\)\.$/,
    fn: (m) => `Injury (${msc(m[1])}): weight of "${ename(m[2])}" reduced to ${m[3]}% (weightPct).`,
  },
  {
    re: /^Травма \((.+)\): вес упражнения «(.+)» ограничен (\d+)%\.$/,
    fn: (m) => `Injury (${msc(m[1])}): weight of "${ename(m[2])}" capped at ${m[3]}%.`,
  },
  {
    re: /^Н(\d+) (\S+): сессия сокращена под лимит (\d+) мин \(итог ~(\d+) мин; сеты\/упражнения урезаны\)\.$/,
    fn: (m) =>
      `W${m[1]} ${tg(m[2])}: session trimmed to the ${m[3]} min limit (total ~${m[4]} min; sets/exercises reduced).`,
  },
  {
    re: /^Лимит времени (\d+) мин: Н(\d+) (\S+) сокращена \(~(\d+) мин\)\.$/,
    fn: (m) => `Time limit ${m[1]} min: W${m[2]} ${tg(m[3])} trimmed (~${m[4]} min).`,
  },
  {
    re: /^Н(\d+) (\S+): минимальный объём \(~(\d+) мин\) не укладывается в лимит (\d+) мин\.$/,
    fn: (m) => `W${m[1]} ${tg(m[2])}: minimum volume (~${m[3]} min) does not fit the ${m[4]} min limit.`,
  },
  {
    re: /^Оборудование: «(.+)» недоступно → замена «(.+)» \((.+)\)\.$/,
    fn: (m) => `Equipment: "${ename(m[1])}" unavailable → replacement "${ename(m[2])}" (same muscle/family).`,
  },
  {
    re: /^Оборудование недоступно: «(.+)» заменено на «(.+)» \(та же мышца\/семейство\)\.$/,
    fn: (m) => `Equipment unavailable: "${ename(m[1])}" replaced with "${ename(m[2])}" (same muscle/family).`,
  },
  {
    re: /^Оборудование: «(.+)» недоступно, замены той же мышцы нет — упражнение снято\.$/,
    fn: (m) => `Equipment: "${ename(m[1])}" unavailable, no replacement for the same muscle — exercise removed.`,
  },
  {
    re: /^Оборудование недоступно: «(.+)» снято \(нет замены в профиле\)\.$/,
    fn: (m) => `Equipment unavailable: "${ename(m[1])}" removed (no replacement in this profile).`,
  },
  {
    re: /^Н(\d+) (\S+): сессия снята — после safety-фильтров не осталось упражнений\.$/,
    fn: (m) => `W${m[1]} ${tg(m[2])}: session removed — no exercises left after safety filters.`,
  },
  {
    re: /^Н(\d+) (\S+): сессия снята после фильтров травмы\/оборудования\.$/,
    fn: (m) => `W${m[1]} ${tg(m[2])}: session removed after injury/equipment filters.`,
  },
  {
    re: /^Н(\d+): после фильтров не осталось сессий\.$/,
    fn: (m) => `W${m[1]}: no sessions left after filters.`,
  },
  {
    re: /^Н(\d+): все сессии недели сняты safety-фильтрами\.$/,
    fn: (m) => `W${m[1]}: all sessions of the week were removed by safety filters.`,
  },
];

/**
 * Переводит сообщения компилятора/предупреждения в EN (known templates),
 * а для неизвестных строк мягко заменяет raw-токены (мышцы/уровни/цели/стили/
 * оборудование/сессии/provenance) на человекочитаемые EN-подписи.
 */
export function armLocalizeReadyMessageEn(raw: unknown): string {
  const s = String(raw ?? '');
  if (!s.trim()) return s;
  for (const rule of READY_MESSAGE_RULES) {
    const m = rule.re.exec(s);
    if (m) return rule.fn(m);
  }
  return s
    .replace(/\bwrist_ext\b/g, 'wrist extensors')
    .replace(MUSCLE_TOKEN_RE_EN, (m) => ARM_MUSCLE_EN[m] || m)
    .replace(/\b(beginner|intermediate|advanced|enhanced)\b/g, (m) => levelLabel(m))
    .replace(/\b(full_gym|home_minimal|travel)\b/g, (m) => equipLabel(m))
    .replace(/\b(armwrestling|armlifting|hybrid)\b/g, (m) => discLabel(m))
    .replace(/\b(strength|peaking|hypertrophy|endurance|maintenance)\b/g, (m) => goalLabel(m))
    .replace(/\b(balanced|hook|toproll|press)\b/g, (m) => techLabel(m))
    .replace(
      /\b(official_rules|evidence|practice|project_method|faithful|catalog|finalizer|coach|manual|imported)\b/g,
      (m) => pv(m),
    )
    .replace(
      /\b(TableHeavy|TableTech|TableCup|TablePronation|TableSupination|GripHeavy|GripTech|SupportGrip|LegsCore|BackPress|SidePress|CrushGrip|PinchGrip|HubPinch|FullArm|HybridArm|ArmWrestlingBase|ArmLiftingBase|Support|Hammer|Recovery)\b/g,
      (m) => tg(m),
    );
}
