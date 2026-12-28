/**
 * arm-exercise-guide.ts — полный структурированный гайд по каждому из 167
 * упражнений каталога ARM (армрестлинг и армлифтинг): RU по умолчанию и EN.
 *
 * Что внутри одного гайда:
 *  - summary / targetMuscles / equipmentLabel / difficultyLabel / movementLabel;
 *  - setup, пошаговые executionSteps, breathing, tempo, rest;
 *  - cues, mistakes, safety (честное правило «боль → стоп/врач», юниоры — под наблюдением);
 *  - alternatives (локализованные названия из canReplace/той же семьи),
 *    progression/regression, evidence/sources (PMID/DOI сохраняются из why-слоя);
 *  - video: описание демо-ролика (20 exact) или локальной
 *    технической анимации-схемы (147), фазы, whatToWatch, честный disclaimer.
 *
 * Источники контента — только существующие слои проекта: каталог ARM
 * (`exercise-catalog-arm.ts`), EN-перевод (`arm-exercises-en.ts`) и
 * «что/зачем/ошибка» (`arm-exercise-why.ts`) + методические тексты этого
 * модуля. Новых медицинских фактов, доз, диагнозов и нормативов нет:
 * это практика/эвристика, не медицинская норма.
 *
 * Чистый детерминированный модуль: без времени, случайности, storage и UI.
 * Локаль по умолчанию — RU (явный аргумент 'en' включает английский).
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { isArm3dDemoKind } from '../../data/exercise-arm-media';
import { ARM_EXERCISES_EN, armExerciseName, armExerciseTargetMuscle, type ArmLocale } from './arm-exercises-en';
import { armExerciseWhy } from './arm-exercise-why';

export type ArmVideoKind = 'licensed' | 'tech_animation';

export interface ArmExerciseGuideChapter {
  /** Подпись фазы: исходное положение / рабочая фаза / фиксация / возврат. */
  label: string;
  /** Что происходит в этой фазе именно у этого упражнения. */
  text: string;
}

export interface ArmExerciseGuideVideo {
  /** licensed — 20 exact-демо из лицензированных ассетов; tech_animation — локальная схема для остальных 147. */
  kind: ArmVideoKind;
  title: string;
  description: string;
  chapters: ArmExerciseGuideChapter[];
  whatToWatch: string[];
  disclaimer: string;
}

export interface ArmExerciseGuide {
  id: string;
  name: string;
  /** 2–3 содержательных предложения: что развивает, зачем в ARM, ключевой вектор. */
  summary: string;
  /** Конкретные мышцы/звенья из targetMuscle, substitutionGroup и movementPattern. */
  targetMuscles: string[];
  equipmentLabel: string;
  difficultyLabel: string;
  /** Паттерн/вектор движения. */
  movementLabel: string;
  /** Исходное положение: опора, локоть/предплечье, кисть/хват, снаряд. */
  setup: string;
  /** 3–5 шагов: подготовка → старт/натяжение → рабочая фаза → фиксация/пауза → возврат. */
  executionSteps: string[];
  breathing: string;
  tempo: string;
  rest: string;
  cues: string[];
  mistakes: string[];
  safety: string[];
  alternatives: string[];
  progression: string;
  regression: string;
  /** Уровень опоры словами (практика с PMID/DOI или методика проекта), без raw enum. */
  evidence: string;
  /** Источники из why/quality-слоёв; PMID/DOI сохраняются как есть. */
  sources: string[];
  video: ArmExerciseGuideVideo;
}

type Localized = { ru: string; en: string };

interface GroupCopy {
  movement: string;
  muscles: string[];
  setup: string;
  start: string;
  work: string;
  holdWork?: string;
  lock: string;
  ret: string;
  cues: string[];
  mistakes: string[];
  watch: string[];
  safety: string;
  regression: string;
  progression: string;
}

const EQUIPMENT_BASE: Record<string, Localized> = {
  dumbbell: { ru: 'гантель', en: 'dumbbell' },
  cable: { ru: 'блок / трос', en: 'cable' },
  barbell: { ru: 'штанга', en: 'barbell' },
  band: { ru: 'резиновая лента', en: 'resistance band' },
  grip_tool: { ru: 'спец-снаряд хвата', en: 'grip-specific implement' },
  bodyweight: { ru: 'собственный вес', en: 'bodyweight' },
  kettlebell: { ru: 'гиря', en: 'kettlebell' },
  machine: { ru: 'тренажёр', en: 'machine' },
};

/** Уточнение снаряда для конкретных упражнений (без raw enum). */
const EQUIPMENT_SPECIFIC: Record<string, Localized> = {
  lever_top: { ru: 'Levertop — рычаг для удержания', en: 'Levertop — horizontal lever' },
  rolling_thunder: { ru: 'Rolling Thunder — вращающаяся ручка 60 мм', en: 'Rolling Thunder — 60 mm rotating handle' },
  hub_pinch: { ru: 'IronMind Hub — хаб для щипка', en: 'IronMind Hub — pinch hub' },
  coc_gripper: { ru: 'эспандер Captains of Crush', en: 'Captains of Crush gripper' },
  silver_bullet_hold: { ru: 'Silver Bullet — патрон в эспандере', en: 'Silver Bullet — pin in a gripper' },
  pinch_block_80: { ru: 'Pinch Block 80 мм — деревянный блок', en: 'Pinch Block 80 mm — wooden block' },
  excalibur_handle: { ru: 'Excalibur — вращающаяся ручка 50 мм', en: 'Excalibur — 50 mm rotating handle' },
  little_big_horn: { ru: 'Little Big Horn — конус 76→50 мм', en: 'Little Big Horn — 76→50 mm cone' },
  coc_trainer: { ru: 'эспандер CoC Trainer (100 lb)', en: 'CoC Trainer gripper (100 lb)' },
  coc_no1: { ru: 'эспандер CoC No.1 (140 lb)', en: 'CoC No.1 gripper (140 lb)' },
  coc_no1_5: { ru: 'эспандер CoC No.1.5 (167.5 lb)', en: 'CoC No.1.5 gripper (167.5 lb)' },
  coc_no2: { ru: 'эспандер CoC No.2 (195 lb)', en: 'CoC No.2 gripper (195 lb)' },
  coc_no2_5: { ru: 'эспандер CoC No.2.5 (237.5 lb)', en: 'CoC No.2.5 gripper (237.5 lb)' },
  coc_no3: { ru: 'эспандер CoC No.3 (280 lb)', en: 'CoC No.3 gripper (280 lb)' },
  country_crush_2: { ru: 'Country Crush 2″ — блок для щипка', en: 'Country Crush 2″ — pinch block' },
  country_crush_3: { ru: 'Monster Crush 3″ — широкий блок', en: 'Monster Crush 3″ — wide pinch block' },
  country_crush_1h: { ru: 'Country Crush 2″ — одной рукой', en: 'Country Crush 2″ — one hand' },
  grandfather_clock: { ru: 'Grandfather Clock — вертикальная труба', en: 'Grandfather Clock — vertical pipe' },
  raptor_3: { ru: 'Raptor 3″ — толстая ручка', en: 'Raptor 3″ — thick handle' },
  raptor_3_thumbless: { ru: 'Raptor 3″ — без большого пальца', en: 'Raptor 3″ — thumbless' },
  wrist_wrench_60: { ru: 'Wrist Wrench — вращающаяся ручка 60 мм', en: 'Wrist Wrench — 60 mm rotating handle' },
  euro_pinch_2h: { ru: 'Euro Pinch 2H — евро-пластины', en: 'Euro Pinch 2H — Euro plates' },
  blockbuster_pinch: { ru: 'Blockbuster Pinch — блок 2 3/8″', en: 'Blockbuster Pinch — 2 3/8″ block' },
  anvil_hub: { ru: 'Anvil Hub — наковальня-хаб', en: 'Anvil Hub — anvil hub' },
  flask_1h: { ru: 'The Flask 1H — вращающаяся ручка', en: 'The Flask 1H — rotating handle' },
  napalm_handle_60: { ru: 'Napalm Nightmare — вращающаяся ручка 60 мм', en: 'Napalm Nightmare — 60 mm rolling handle' },
  rolling_thunder_thumbless: {
    ru: 'Rolling Thunder 60 мм — без большого пальца',
    en: 'Rolling Thunder 60 mm — thumbless',
  },
  rolling_thunder_deadlift: { ru: 'две ручки Rolling Thunder 60 мм', en: 'two Rolling Thunder 60 mm handles' },
  excalibur_double_pull: { ru: 'две ручки Excalibur 50 мм', en: 'two Excalibur 50 mm handles' },
  ironmind_block_pinch: { ru: 'IronMind Block — блок для щипка', en: 'IronMind Block — pinch block' },
  saxon_bar_1h: { ru: 'Saxon Bar — одной рукой', en: 'Saxon Bar — one hand' },
  pinch_block_60: { ru: 'Pinch Block 60 мм — деревянный блок', en: 'Pinch Block 60 mm — wooden block' },
  silver_bullet_no2: { ru: 'Silver Bullet + эспандер CoC No.2', en: 'Silver Bullet + CoC No.2 gripper' },
  thumb_pinch_block: { ru: 'Pinch Block — щипок большим пальцем', en: 'Pinch Block — thumb pinch' },
};

/** Полная подпись снаряда там, где поле equipment каталога слишком общее (не grip_tool). */
const EQUIPMENT_FULL: Record<string, Localized> = {
  saxon_bar: { ru: 'Saxon Bar 3″ — щипковая штанга', en: 'Saxon Bar 3″ — pinch bar' },
  plate_pinch_hold: { ru: 'два блина гладкими наружу', en: 'two plates smooth side out' },
  plate_pinch_1h: { ru: 'блин за ребро одной рукой', en: 'plate by the edge, one hand' },
  wrist_ext_plate_db: { ru: 'блин за край', en: 'plate by the edge' },
  pronation_sledge: { ru: 'кувалда или рычаг', en: 'sledgehammer or lever' },
  sledge_choke: { ru: 'кувалда, хват у конца рукояти', en: 'sledgehammer, end-of-handle grip' },
  inch_dumbbell: { ru: 'Thomas Inch Dumbbell 2 3/8″ (78 кг)', en: 'Thomas Inch Dumbbell 2 3/8″ (78 kg)' },
  wrist_roller: { ru: 'ролик для запястья', en: 'wrist roller' },
  wrist_roller_db: { ru: 'ролик для запястья с гантелью', en: 'wrist roller with dumbbell' },
  fat_gripz_curl: { ru: 'гантель + толстые накладки Fat Gripz', en: 'dumbbell + Fat Gripz sleeves' },
  farmer_walk_fat: { ru: 'гантели + толстые накладки Fat Gripz', en: 'dumbbells + Fat Gripz sleeves' },
  towel_pullup: { ru: 'свой вес + полотенце на перекладине', en: 'bodyweight + towel over the bar' },
  fat_bar_deadlift: { ru: 'толстый гриф Fat Bar 50 мм', en: '50 mm Fat Bar' },
  apollon_axle: { ru: 'толстый гриф Apollon Axle 51 мм (2″)', en: 'Apollon Axle 51 mm (2″) thick bar' },
  apollon_axle_fat_gripz: { ru: 'штанга + накладки Fat Gripz', en: 'barbell + Fat Gripz sleeves' },
  apollon_axle_paused_pull: { ru: 'толстый гриф Apollon Axle 51 мм', en: 'Apollon Axle 51 mm thick bar' },
  double_overhand_barbell_dl: { ru: 'штанга хватом сверху без лямок', en: 'barbell, double overhand, no straps' },
  bodyweight_dead_hang: { ru: 'свой вес + полотенце на перекладине', en: 'bodyweight + towel over the bar' },
  towel_hang_one_arm: { ru: 'свой вес + полотенце, одна рука', en: 'bodyweight + towel, one arm' },
  hanging_knee_raise: { ru: 'свой вес + перекладина', en: 'bodyweight + pull-up bar' },
  legs_anchor_goblet_squat: { ru: 'гиря у груди', en: 'kettlebell at the chest' },
  legs_anchor_deadlift_barbell: { ru: 'штанга', en: 'barbell' },
  legs_anchor_split_squat_db: { ru: 'две гантели', en: 'two dumbbells' },
  kettlebell_hold: { ru: 'гиря за ручку', en: 'kettlebell by the handle' },
  hammer_curl_kettlebell: { ru: 'гиря за ручку', en: 'kettlebell by the handle' },
  rising_kettlebell_fingers: { ru: 'гиря за ручку', en: 'kettlebell by the handle' },
  pronation_kettlebell_bottom_up: { ru: 'гиря дном вверх', en: 'kettlebell bottom-up' },
  wrist_ext_kettlebell_bottom_up: { ru: 'гиря дном вверх', en: 'kettlebell bottom-up' },
  wrist_flex_fat_grip_db: { ru: 'гантель + Fat Gripz', en: 'dumbbell + Fat Gripz' },
};

const DIFFICULTY: Record<string, Localized> = {
  beginner: { ru: 'новичок', en: 'beginner' },
  intermediate: { ru: 'средний', en: 'intermediate' },
  advanced: { ru: 'продвинутый', en: 'advanced' },
};

/** 20 exact-демо из лицензированных ассетов (остальные 147 — локальная анимация-схема). */
const LICENSED_DEMO: Record<string, 'talktofit' | 'namnq'> = {
  wrist_curl_bb: 'talktofit',
  wrist_curl_db: 'namnq',
  wrist_ext_bb: 'namnq',
  incline_curl_db: 'talktofit',
  preacher_hammer: 'namnq',
  hammer_rope_cable: 'talktofit',
  reverse_curl_cable: 'talktofit',
  wrist_ext_db: 'talktofit',
  bodyweight_dead_hang: 'talktofit',
  hammer_cross_body_db: 'talktofit',
  biceps_curl_barbell: 'namnq',
  biceps_curl_cable: 'namnq',
  biceps_curl_band: 'talktofit',
  concentration_curl_db: 'namnq',
  shoulder_er_cable_90: 'namnq',
  shoulder_face_pull_band: 'talktofit',
  pallof_press_cable: 'talktofit',
  hanging_knee_raise: 'talktofit',
  legs_anchor_goblet_squat: 'namnq',
  legs_anchor_deadlift_barbell: 'namnq',
};

const RELATED_GROUPS: Record<string, string[]> = {
  cup_iso: ['wrist_ext', 'wrist_roll', 'pronation'],
  wrist_ext: ['cup_iso', 'ulnar_iso', 'radial_iso'],
  rising: ['cup_iso', 'wrist_ext', 'thumb_iso'],
  wrist_roll: ['cup_iso', 'wrist_ext'],
  ulnar_iso: ['radial_iso', 'cup_iso', 'wrist_ext'],
  radial_iso: ['ulnar_iso', 'cup_iso', 'wrist_ext'],
  pronation: ['pron_sup', 'supination', 'cup_iso'],
  supination: ['pron_sup', 'pronation', 'hook_drag'],
  pron_sup: ['pronation', 'supination', 'cup_iso'],
  hammer: ['reverse_curl', 'bicep_curl', 'bicep_curl_long'],
  reverse_curl: ['hammer', 'bicep_curl', 'wrist_ext'],
  bicep_curl: ['bicep_curl_long', 'bicep_curl_short', 'hammer'],
  bicep_curl_long: ['bicep_curl', 'bicep_curl_short', 'hammer'],
  bicep_curl_short: ['bicep_curl', 'bicep_curl_long', 'hammer'],
  side_press: ['back_drag', 'shoulder_int', 'shoulder_ext'],
  back_drag: ['side_press', 'hook_drag', 'core_anti'],
  shoulder_int: ['shoulder_ext', 'side_press'],
  shoulder_ext: ['shoulder_int', 'side_press'],
  hook_drag: ['supination', 'back_drag', 'hammer'],
  core_anti: ['legs_anchor', 'back_drag'],
  legs_anchor: ['core_anti', 'back_drag'],
  grip_support: ['grip_pinch', 'grip_crush'],
  grip_pinch: ['grip_crush', 'thumb_iso', 'grip_support'],
  grip_crush: ['grip_pinch', 'grip_support', 'thumb_iso'],
  thumb_iso: ['grip_pinch', 'grip_crush', 'grip_support'],
};

const GROUP_COPY: Record<string, { ru: GroupCopy; en: GroupCopy }> = {
  cup_iso: {
    ru: {
      movement: 'Сгибание кисти · cup-вектор',
      muscles: ['Сгибатели запястья', 'Сгибатели пальцев', 'Хват пальцами'],
      setup: 'Предплечье лежит на скамье или колене, кисть свободно свисает за край, локоть зафиксирован.',
      start: 'Уберите люфт: кисть в нейтральном стартовом угле, хват плотный, локоть не отрывается от опоры.',
      work: 'Сгибайте кисть к себе (ладонное сгибание) на контролируемую амплитуду, не проваливая кисть в разгибание.',
      holdWork: 'Удерживайте согнутую кисть, не давая ей провалиться в разгибание; локоть остаётся на опоре.',
      lock: 'В верхней точке задержите согнутое положение кисти без расслабления хвата.',
      ret: 'Опускайте кисть обратно медленно, до растянутой фазы, сохраняя контроль над снарядом.',
      cues: [
        'Предплечье на опоре неподвижно',
        'Кисть не проваливается в разгибание',
        'Работает сгибание кисти, а не тяга корпусом',
      ],
      mistakes: ['Кисть проваливается в разгибание', 'Локоть отрывается от опоры', 'Помощь корпусом и предплечьем'],
      watch: [
        'Угол кисти в верхней точке — полное сгибание без завала в сторону',
        'Положение предплечья и локтя на опоре',
        'Хват: кисть и пальцы держат снаряд без соскальзывания',
      ],
      safety: 'Нагрузка на кисть и локоть: разогрейте запястье перед рабочими подходами и не работайте через боль.',
      regression: 'меньший вес или сопротивление, опора под предплечье и сокращённая амплитуда',
      progression: 'Следующий шаг — вес или сопротивление и пауза в верхней точке; темп без рывка.',
    },
    en: {
      movement: 'Wrist curl · cup vector',
      muscles: ['Wrist flexors', 'Finger flexors', 'Finger grip'],
      setup: 'The forearm rests on the bench or knee, the wrist hangs off the edge, the elbow is locked in place.',
      start: 'Take up the slack: wrist at a neutral starting angle, grip firm, elbow stays on support.',
      work: 'Curl the wrist toward yourself (palmar flexion) through a controlled range without letting it collapse into extension.',
      holdWork: 'Hold the flexed wrist without letting it collapse into extension; the elbow stays on support.',
      lock: 'At the top, hold the flexed wrist without relaxing the grip.',
      ret: 'Lower the wrist slowly into the stretched phase while keeping control of the implement.',
      cues: [
        'Forearm stays still on support',
        'The wrist does not collapse into extension',
        'The wrist flexes — the torso does not pull',
      ],
      mistakes: [
        'The wrist collapses into extension',
        'The elbow lifts off support',
        'Torso and forearm cheat the movement',
      ],
      watch: [
        'Wrist angle at the top — full flexion without sideways collapse',
        'Forearm and elbow position on support',
        'Grip: wrist and fingers hold the implement without slipping',
      ],
      safety: 'Load on the wrist and elbow: warm up the wrist before working sets and do not train through pain.',
      regression: 'less weight or resistance, forearm support and a shorter range',
      progression: 'Next step — weight or resistance and a pause at the top; tempo without jerking.',
    },
  },
  wrist_ext: {
    ru: {
      movement: 'Разгибание кисти · тыльный вектор',
      muscles: ['Разгибатели запястья', 'Локтевой разгибатель запястья', 'Стабилизаторы локтя'],
      setup: 'Предплечье на скамье, ладонь направлена вниз, кисть свисает за край, локоть неподвижен.',
      start: 'Зафиксируйте предплечье и локоть на опоре, кисть в нейтральном положении, хват плотный.',
      work: 'Разгибайте кисть от себя (тыльное разгибание) в контролируемой амплитуде, не разворачивая плечо.',
      holdWork: 'Удерживайте разогнутую кисть против нагрузки, не давая ей прогнуться в сгибание.',
      lock: 'В верхней точке задержите разогнутую кисть без рывка и без разворота предплечья.',
      ret: 'Возвращайте кисть медленно, сохраняя контроль и не роняя снаряд.',
      cues: [
        'Ладонь вниз, движение только в лучезапястном суставе',
        'Локоть и предплечье неподвижны',
        'Высокоповторный объём важнее большого веса',
      ],
      mistakes: ['Слишком тяжёлый вес и работа в отказ', 'Локти в стороны, рывки', 'Разгибание за счёт предплечья'],
      watch: [
        'Амплитуда разгибания кисти без рывка',
        'Локоть и предплечье на опоре без движения',
        'Хват: ладонь вниз, кисть ровно',
      ],
      safety: 'Разгибатели устают от объёма: не идите в отказ и контролируйте локоть на всей амплитуде.',
      regression: 'меньший вес или сопротивление, подушка под предплечье и короткая амплитуда',
      progression:
        'Следующий шаг — вес или сопротивление и высокий объём без отказа; пауза в верхней точке по самочувствию.',
    },
    en: {
      movement: 'Wrist extension · back-of-hand vector',
      muscles: ['Wrist extensors', 'Extensor carpi ulnaris', 'Elbow stabilizers'],
      setup: 'Forearm on the bench, palm facing down, wrist hanging off the edge, elbow still.',
      start: 'Fix the forearm and elbow on support, wrist neutral, grip firm.',
      work: 'Extend the wrist away from you (dorsiflexion) through a controlled range without rotating the shoulder.',
      holdWork: 'Hold the extended wrist against the load without letting it collapse into flexion.',
      lock: 'At the top, hold the extended wrist without jerking or rotating the forearm.',
      ret: 'Return the wrist slowly, keeping control and never dropping the implement.',
      cues: [
        'Palm down, movement only at the wrist joint',
        'Elbow and forearm stay still',
        'High-rep volume matters more than heavy weight',
      ],
      mistakes: [
        'Too heavy and training to failure',
        'Elbows flaring, jerking',
        'Extending with the forearm instead of the wrist',
      ],
      watch: [
        'Wrist extension range without jerking',
        'Elbow and forearm still on support',
        'Grip: palm down, wrist level',
      ],
      safety: 'Extensors fatigue from volume: do not go to failure and keep the elbow controlled through the range.',
      regression: 'less weight or resistance, a pad under the forearm and a shorter range',
      progression: 'Next step — weight or resistance and high volume short of failure; add a top pause as tolerated.',
    },
  },
  rising: {
    ru: {
      movement: 'Rising · подъём кисти пальцами',
      muscles: [
        'Разгибатели пальцев',
        'Короткий разгибатель большого пальца',
        'Лучезапястные стабилизаторы',
        'Хват пальцами',
      ],
      setup: 'Кисть на опоре или у стола, пальцы захватывают ручку или ремень, локоть зафиксирован ниже кисти.',
      start: 'Натяните снаряд пальцами, кисть в стартовом положении над линией локтя, плечо опущено.',
      work: 'Поднимайте кисть над линией локтя за счёт разгибателей пальцев и rising-вектора; плечо не поднимать.',
      holdWork: 'Удерживайте кисть над линией локтя за счёт пальцев, плечо не поднимается.',
      lock: 'В верхней точке задержите кисть над локтем, не разжимая пальцы.',
      ret: 'Опускайте кисть медленно, сохраняя натяжение пальцев и не роняя снаряд.',
      cues: ['Тянут пальцы, а не плечо', 'Кисть выше линии локтя', 'Хват пальцами без провала'],
      mistakes: [
        'Тяга рукой и корпусом вместо пальцев',
        'Кисть заваливается вниз',
        'Плечо поднимается вместе с кистью',
      ],
      watch: [
        'Линия кисти относительно локтя',
        'Пальцы на ручке или ремне, хват не размыкается',
        'Плечо остаётся опущенным',
      ],
      safety: 'Rising нагружает пальцы и лучезапястный сустав: без рывка, умеренная прогрессия и без боли.',
      regression: 'меньшее сопротивление, помощь второй рукой на старте и короткая амплитуда',
      progression: 'Сначала чистая линия кисти над локтем, затем вес или сопротивление и время удержания.',
    },
    en: {
      movement: 'Rising · finger-driven lift',
      muscles: ['Finger extensors', 'Extensor pollicis brevis', 'Wrist stabilizers', 'Finger grip'],
      setup: 'Wrist on support or at the table, fingers gripping the handle or strap, elbow fixed below the wrist.',
      start: 'Take tension through the fingers, wrist at the starting position above the elbow line, shoulder down.',
      work: 'Lift the wrist above the elbow line using the finger extensors and the rising vector; do not lift the shoulder.',
      holdWork: 'Hold the wrist above the elbow line with the fingers, without lifting the shoulder.',
      lock: 'At the top, hold the wrist above the elbow without opening the fingers.',
      ret: 'Lower the wrist slowly while keeping finger tension and not dropping the implement.',
      cues: ['Fingers pull, not the shoulder', 'Wrist above the elbow line', 'Finger grip does not collapse'],
      mistakes: [
        'Pulling with the arm and torso instead of the fingers',
        'The wrist drops',
        'The shoulder rises with the wrist',
      ],
      watch: [
        'Wrist line relative to the elbow',
        'Fingers on the handle or strap, grip stays closed',
        'Shoulder stays down',
      ],
      safety: 'Rising loads the fingers and wrist: no jerking, moderate progression and no training through pain.',
      regression: 'less resistance, help from the other hand at the start and a shorter range',
      progression: 'First a clean wrist line above the elbow, then weight or resistance and hold time.',
    },
  },
  wrist_roll: {
    ru: {
      movement: 'Вращение кистей · ролик для запястья',
      muscles: ['Сгибатели запястья', 'Разгибатели запястья', 'Мышцы предплечья'],
      setup: 'Возьмите ролик обеими руками хватом сверху, предплечья перед собой, вес висит на ремне.',
      start: 'Выпрямите руки перед собой, ремень натянут, вес не раскачивается.',
      work: 'Накручивайте вес вращением кистей вверх, затем раскручивайте вниз под контролем; вверх-вниз — один подход.',
      lock: 'В верхней точке не отпускайте ролик: короткая фиксация и контроль веса.',
      ret: 'Раскручивайте вес медленно, не давая ему падать и раскачивать корпус.',
      cues: ['Работают кисти, а не плечи', 'Вращение полной амплитудой', 'Снаряд не раскачивается'],
      mistakes: ['Работа одними плечами', 'Вращение в пол-оборота', 'Потеря контроля веса'],
      watch: ['Амплитуда вращения кистей', 'Плечи и локти неподвижны', 'Ровный темп накрутки и раскрутки'],
      safety: 'Длительная работа на предплечья: делайте паузы для хвата и не работайте через боль в локте.',
      regression: 'меньший вес на ролике, короткий отрезок накрутки и пауза для отдыха кисти',
      progression: 'Сначала ровный темп и полная накрутка, затем вес или дополнительные отрезки накрутки.',
    },
    en: {
      movement: 'Wrist rolling · forearm roller',
      muscles: ['Wrist flexors', 'Wrist extensors', 'Forearm muscles'],
      setup: 'Grip the roller with both hands overhand, forearms in front, the weight hangs on the strap.',
      start: 'Extend the arms in front, strap taut, the weight does not swing.',
      work: 'Wind the weight up by rotating the wrists, then unwind it down under control; up and down is one set.',
      lock: 'At the top, do not let go of the roller: brief lock and control of the weight.',
      ret: 'Unwind the weight slowly without letting it drop or swing the torso.',
      cues: ['The wrists work, not the shoulders', 'Full-range rotation', 'The implement does not swing'],
      mistakes: ['Working with the shoulders only', 'Half-turn rotation', 'Losing control of the weight'],
      watch: ['Wrist rotation range', 'Shoulders and elbows stay still', 'Even winding and unwinding tempo'],
      safety: 'Long forearm work: pause for the grip and do not train through elbow pain.',
      regression: 'less weight on the roller, a shorter winding segment and a rest pause for the wrist',
      progression: 'First an even tempo and full wind-up, then weight or extra winding segments.',
    },
  },
  ulnar_iso: {
    ru: {
      movement: 'Локтевое отведение кисти (ulnar)',
      muscles: ['Локтевой сгибатель запястья', 'Локтевой разгибатель запястья', 'Локтевые девиаторы'],
      setup: 'Гантель или ручка вдоль тела, предплечье на опоре, кисть в нейтральном положении.',
      start: 'Зафиксируйте предплечье на опоре, кисть в нейтральном стартовом положении, хват плотный.',
      work: 'Отводите кисть к мизинцу (локтевая девиация) на контролируемую амплитуду, предплечье неподвижно.',
      lock: 'В конечной точке задержите кисть у мизинца без раскачки корпуса.',
      ret: 'Возвращайте кисть в нейтральное положение медленно, не разворачивая предплечье.',
      cues: ['Кисть идёт к мизинцу', 'Предплечье не разворачивается', 'Пауза в конечной точке'],
      mistakes: ['Корпус раскачивается', 'Амплитуда за счёт предплечья', 'Нет паузы в конечной точке'],
      watch: ['Направление кисти к мизинцу', 'Предплечье на опоре неподвижно', 'Пауза и контроль возврата'],
      safety: 'Лучезапястный сустав под боковой нагрузкой: умеренный вес, без рывка и без боли.',
      regression: 'меньший вес гантели, опора под предплечье и укороченная амплитуда',
      progression: 'Сначала чистая локтевая девиация без раскачки, затем вес или пауза в конечной точке.',
    },
    en: {
      movement: 'Ulnar deviation of the wrist',
      muscles: ['Flexor carpi ulnaris', 'Extensor carpi ulnaris', 'Ulnar deviators'],
      setup: 'Dumbbell or handle along the body, forearm on support, wrist in a neutral position.',
      start: 'Fix the forearm on support, wrist in a neutral starting position, grip firm.',
      work: 'Move the wrist toward the pinky (ulnar deviation) through a controlled range while the forearm stays still.',
      lock: 'At the end point, hold the wrist toward the pinky without swaying the torso.',
      ret: 'Return the wrist to neutral slowly without rotating the forearm.',
      cues: ['Wrist moves toward the pinky', 'Forearm does not rotate', 'Pause at the end point'],
      mistakes: ['Torso sways', 'Range comes from the forearm', 'No pause at the end point'],
      watch: ['Wrist direction toward the pinky', 'Forearm still on support', 'Pause and controlled return'],
      safety: 'Side load on the wrist joint: moderate weight, no jerking and no training through pain.',
      regression: 'less dumbbell weight, forearm support and a shorter range',
      progression: 'First clean ulnar deviation without swaying, then weight or an end-point pause.',
    },
  },
  radial_iso: {
    ru: {
      movement: 'Лучевое отведение кисти (radial)',
      muscles: ['Лучевой сгибатель запястья', 'Длинный и короткий лучевые разгибатели', 'Лучевые девиаторы'],
      setup: 'Гантель или ручка перед корпусом, предплечье на опоре, кисть в нейтральном положении.',
      start: 'Зафиксируйте предплечье и локоть, кисть в нейтральном стартовом положении, хват плотный.',
      work: 'Отводите кисть к большому пальцу (лучевая девиация), не разворачивая плечо и предплечье.',
      lock: 'В конечной точке задержите кисть у большого пальца без рывка.',
      ret: 'Возвращайте кисть в нейтральное положение медленно и под контролем.',
      cues: ['Кисть идёт к большому пальцу', 'Предплечье зафиксировано', 'Без рывка и раскачки'],
      mistakes: ['Рывковое движение', 'Слишком большой вес', 'Разворот плеча'],
      watch: ['Направление кисти к большому пальцу', 'Плечо и предплечье неподвижны', 'Контроль амплитуды без рывка'],
      safety: 'Лучезапястный сустав под нагрузкой: умеренный вес, без рывка и без боли.',
      regression: 'меньший вес, опора под предплечье и короткая амплитуда',
      progression: 'Сначала чистая лучевая девиация без разворота плеча, затем вес или пауза.',
    },
    en: {
      movement: 'Radial deviation of the wrist',
      muscles: ['Flexor carpi radialis', 'Long and short radial extensors', 'Radial deviators'],
      setup: 'Dumbbell or handle in front of the body, forearm on support, wrist in a neutral position.',
      start: 'Fix the forearm and elbow, wrist in a neutral starting position, grip firm.',
      work: 'Move the wrist toward the thumb (radial deviation) without rotating the shoulder or forearm.',
      lock: 'At the end point, hold the wrist toward the thumb without jerking.',
      ret: 'Return the wrist to neutral slowly and under control.',
      cues: ['Wrist moves toward the thumb', 'Forearm stays fixed', 'No jerking or swinging'],
      mistakes: ['Jerky movement', 'Too much weight', 'Shoulder rotating'],
      watch: [
        'Wrist direction toward the thumb',
        'Shoulder and forearm stay still',
        'Controlled range without jerking',
      ],
      safety: 'Load on the wrist joint: moderate weight, no jerking and no training through pain.',
      regression: 'less weight, forearm support and a shorter range',
      progression: 'First clean radial deviation without shoulder rotation, then weight or a pause.',
    },
  },
  pronation: {
    ru: {
      movement: 'Пронация · вращение внутрь',
      muscles: ['Квадратный пронатор', 'Круглый пронатор', 'Стабилизаторы локтя'],
      setup: 'Локоть согнут примерно до 90° и прижат к корпусу или лежит на подушке; предплечье — ось вращения.',
      start:
        'Возьмите снаряд так, чтобы кисть была в нейтральном или слегка супинированном стартовом угле, локоть на опоре.',
      work: 'Вращайте предплечье внутрь (пронация) вокруг его оси; корпус и плечо не помогают, амплитуда рабочая.',
      holdWork: 'Удерживайте пронацию под нагрузкой, локоть на опоре; корпус не помогает.',
      lock: 'В конечной точке пронации — короткая фиксация и пауза без расслабления хвата.',
      ret: 'Возвращайте предплечье в стартовый угол медленно, не разворачивая плечо.',
      cues: [
        'Вращает предплечье, а не плечо',
        'Локоть 90° и не отрывается от опоры',
        'Кисть держит снаряд без разворота',
      ],
      mistakes: [
        'Движение плечом и корпусом вместо вращения предплечья',
        'Локоть отрывается',
        'Слишком резкий вес или большая амплитуда',
      ],
      watch: [
        'Ось вращения — предплечье, а не плечо',
        'Угол локтя и его положение на опоре',
        'Амплитуда пронации и фиксация в конце',
      ],
      safety: 'Средняя суставная нагрузка: прогрессия умеренная, без рывка, при боли в локте — остановиться.',
      regression: 'меньший вес или сопротивление, локоть на опоре и укороченная амплитуда',
      progression: 'Сначала чистая пронация без помощи плеча, затем вес, пауза или время удержания.',
    },
    en: {
      movement: 'Pronation · inward rotation',
      muscles: ['Pronator quadratus', 'Pronator teres', 'Elbow stabilizers'],
      setup: 'Elbow bent to about 90° and tucked by the torso or resting on a pad; the forearm is the rotation axis.',
      start: 'Take the implement so the wrist starts neutral or slightly supinated, elbow on support.',
      work: 'Rotate the forearm inward (pronation) around its axis; the torso and shoulder do not help, range stays working.',
      holdWork: 'Hold pronation under load, elbow on support; the torso does not help.',
      lock: 'At the end of pronation — a brief lock and pause without relaxing the grip.',
      ret: 'Return the forearm to the starting angle slowly without rotating the shoulder.',
      cues: [
        'The forearm rotates, not the shoulder',
        'Elbow at 90° stays on support',
        'The wrist holds the implement without rolling',
      ],
      mistakes: [
        'Moving with the shoulder and torso instead of forearm rotation',
        'Elbow lifting off support',
        'Weight too abrupt or range too large',
      ],
      watch: [
        'Rotation axis is the forearm, not the shoulder',
        'Elbow angle and position on support',
        'Pronation range and lock at the end',
      ],
      safety: 'Medium joint load: moderate progression, no jerking, and stop if elbow pain appears.',
      regression: 'less weight or resistance, elbow on support and a shorter range',
      progression: 'First clean pronation without shoulder help, then weight, a pause or hold time.',
    },
  },
  supination: {
    ru: {
      movement: 'Супинация · вращение наружу',
      muscles: ['Супинатор предплечья', 'Двуглавая мышца плеча (супинация)', 'Плечелучевая мышца'],
      setup: 'Локоть согнут до 90° и зафиксирован у корпуса или на подушке, предплечье работает как ось вращения.',
      start:
        'Возьмите снаряд пронированным или нейтральным хватом, локоть на опоре, предплечье готово к вращению наружу.',
      work: 'Вращайте предплечье наружу (супинация), сохраняя локоть на опоре; в hook-векторе добавляйте тягу локтя к бедру.',
      holdWork: 'Удерживайте супинацию и тягу локтя к бедру, не отпуская натяжение.',
      lock: 'В конечной точке супинации — фиксация и пауза без расслабления хвата.',
      ret: 'Возвращайте предплечье медленно, не теряя контроля локтя.',
      cues: [
        'Вращение наружу идёт из предплечья',
        'Локоть 90° и прижат к опоре',
        'Хват плотный, кисть не выскальзывает',
      ],
      mistakes: ['Тяга рукой без супинации', 'Локоть уходит от корпуса', 'Вращение плечом вместо предплечья'],
      watch: ['Направление вращения — наружу', 'Локоть на опоре, угол 90°', 'Тяга локтя к бедру в hook-варианте'],
      safety: 'Средняя нагрузка на локоть и предплечье: без рывка, умеренная прогрессия, при боли — остановиться.',
      regression: 'меньшее сопротивление, локоть на опоре и короткая амплитуда',
      progression: 'Сначала чистая супинация без помощи плеча, затем вес или пауза в конечной точке.',
    },
    en: {
      movement: 'Supination · outward rotation',
      muscles: ['Forearm supinator', 'Biceps brachii (supination)', 'Brachioradialis'],
      setup: 'Elbow bent to 90° and fixed by the torso or on a pad; the forearm works as the rotation axis.',
      start: 'Take the implement with a pronated or neutral grip, elbow on support, forearm ready to rotate outward.',
      work: 'Rotate the forearm outward (supination) while keeping the elbow on support; add a hip drag in the hook vector.',
      holdWork: 'Hold supination and the hip drag without releasing the tension.',
      lock: 'At the end of supination — a lock and pause without relaxing the grip.',
      ret: 'Return the forearm slowly without losing control of the elbow.',
      cues: [
        'Outward rotation comes from the forearm',
        'Elbow at 90° stays on support',
        'Grip firm, the wrist does not slip',
      ],
      mistakes: [
        'Pulling with the arm without supination',
        'Elbow drifting from the torso',
        'Rotating with the shoulder instead of the forearm',
      ],
      watch: ['Rotation direction — outward', 'Elbow on support at 90°', 'Hip drag in the hook variation'],
      safety: 'Medium load on the elbow and forearm: no jerking, moderate progression, stop if pain appears.',
      regression: 'less resistance, elbow on support and a short range',
      progression: 'First clean supination without shoulder help, then weight or an end-point pause.',
    },
  },
  pron_sup: {
    ru: {
      movement: 'Пронация / супинация · баланс вращений',
      muscles: ['Круглый и квадратный пронаторы', 'Супинатор предплечья', 'Мышцы предплечья'],
      setup: 'Локоть согнут до 90° у корпуса или на опоре, кисть держит снаряд, предплечье — ось вращения.',
      start: 'Зафиксируйте локоть, возьмите снаряд нейтральным хватом, снимите слабину.',
      work: 'Попеременно вращайте предплечье внутрь и наружу под контролем, не разворачивая плечо.',
      holdWork: 'Удерживайте рычаг или предплечье в заданном угле, не давая ему опуститься.',
      lock: 'В крайней точке вращения — короткая фиксация без рывка.',
      ret: 'Возвращайте предплечье в нейтральное положение медленно, под контролем.',
      cues: ['Ось вращения — предплечье', 'Локоть у корпуса или на опоре', 'Ровный темп без рывка'],
      mistakes: ['Вращение плечом', 'Потеря контроля локтя', 'Слишком тяжёлый снаряд ради амплитуды'],
      watch: ['Ровная ось вращения предплечья', 'Локоть неподвижен', 'Симметрия пронации и супинации'],
      safety: 'Умеренная нагрузка на предплечье: лёгкий снаряд, высокий объём и без боли в локте.',
      regression: 'более лёгкие булавы или резина, локоть на опоре и короткая амплитуда',
      progression: 'Сначала ровный ритм вращений без рывка, затем вес или больше повторов.',
    },
    en: {
      movement: 'Pronation / supination · rotation balance',
      muscles: ['Pronator teres and pronator quadratus', 'Forearm supinator', 'Forearm muscles'],
      setup: 'Elbow bent to 90° by the torso or on support, wrist holding the implement, forearm as the rotation axis.',
      start: 'Fix the elbow, take the implement with a neutral grip and remove the slack.',
      work: 'Alternate inward and outward forearm rotation under control without rotating the shoulder.',
      holdWork: 'Hold the lever or forearm at the target angle without letting it drop.',
      lock: 'At the end of the rotation — a brief lock without jerking.',
      ret: 'Return the forearm to neutral slowly and under control.',
      cues: ['Rotation axis is the forearm', 'Elbow by the torso or on support', 'Even tempo without jerking'],
      mistakes: ['Rotating with the shoulder', 'Losing control of the elbow', 'Implement too heavy for the range'],
      watch: ['Even forearm rotation axis', 'Elbow stays still', 'Pronation and supination symmetry'],
      safety: 'Moderate forearm load: light implement, high volume and no elbow pain.',
      regression: 'lighter clubs or band, elbow on support and a shorter range',
      progression: 'First an even rotation rhythm without jerking, then weight or more reps.',
    },
  },
  hammer: {
    ru: {
      movement: 'Молот · нейтральный хват',
      muscles: ['Плечевая мышца (брахиалис)', 'Плечелучевая мышца', 'Сгибатели локтя', 'Хват'],
      setup: 'Стоя или сидя, локоть у корпуса, кисть в нейтральном положении (ладонь к ладони), спина нейтральна.',
      start: 'Зафиксируйте локоть у корпуса, кисть нейтрально, плечи опущены, спина нейтральна.',
      work: 'Сгибайте руку в локте нейтральным хватом к плечу, не разворачивая кисть и не раскачивая корпус.',
      lock: 'В верхней точке — пауза и пиковое сокращение без разворота кисти.',
      ret: 'Разгибайте локоть медленно, сохраняя нейтральный хват и контроль снаряда.',
      cues: ['Нейтральный хват до конца подхода', 'Локоть у корпуса', 'Без раскачки корпусом'],
      mistakes: ['Раскачка корпусом', 'Разворот кисти', 'Потеря нейтрального хвата'],
      watch: [
        'Нейтральный хват и положение кисти',
        'Локоть у корпуса без выноса вперёд',
        'Амплитуда сгибания и контроль возврата',
      ],
      safety: 'Локоть и поясница под нагрузкой: держите спину нейтральной и не читингуйте корпусом.',
      regression: 'меньший вес, опора спины и укороченная амплитуда',
      progression: 'Сначала строгий нейтральный хват, затем вес или пауза в пиковом сокращении.',
    },
    en: {
      movement: 'Hammer curl · neutral grip',
      muscles: ['Brachialis', 'Brachioradialis', 'Elbow flexors', 'Grip'],
      setup: 'Standing or seated, elbow by the torso, wrist neutral (palm to palm), spine neutral.',
      start: 'Fix the elbow by the torso, wrist neutral, shoulders down, spine neutral.',
      work: 'Curl the elbow toward the shoulder with a neutral grip without rotating the wrist or swinging the torso.',
      lock: 'At the top — a pause and peak contraction without rotating the wrist.',
      ret: 'Extend the elbow slowly, keeping the neutral grip and control of the implement.',
      cues: ['Neutral grip throughout the set', 'Elbow by the torso', 'No swinging the torso'],
      mistakes: ['Swinging the torso', 'Rotating the wrist', 'Losing the neutral grip'],
      watch: [
        'Neutral grip and wrist position',
        'Elbow by the torso without drifting forward',
        'Curl range and controlled return',
      ],
      safety: 'Load on the elbow and lower back: keep the spine neutral and do not cheat with the torso.',
      regression: 'less weight, back support and a shorter range',
      progression: 'First a strict neutral grip, then weight or a pause at peak contraction.',
    },
  },
  reverse_curl: {
    ru: {
      movement: 'Обратное сгибание · пронированный хват',
      muscles: ['Плечелучевая мышца (брахиорадиалис)', 'Разгибатели запястья', 'Сгибатели локтя'],
      setup: 'Локоть у корпуса, кисть развёрнута ладонью вниз (пронированный хват), спина нейтральна.',
      start: 'Зафиксируйте локоть у корпуса, кисть ладонью вниз, снимите слабину снаряда.',
      work: 'Сгибайте локоть пронированным хватом без разворота кисти и без рывка корпусом.',
      lock: 'В верхней точке — короткая фиксация без разворота кисти.',
      ret: 'Разгибайте локоть медленно, сохраняя пронированный хват.',
      cues: ['Пронированный хват не меняется', 'Локти у корпуса', 'Строгая амплитуда без раскачки'],
      mistakes: ['Читинг спиной', 'Неполная амплитуда', 'Кисть заваливается внутрь'],
      watch: ['Хват ладонью вниз', 'Локти у корпуса', 'Кисть не разворачивается по ходу движения'],
      safety: 'Лучезапястный сустав и локоть под нагрузкой: умеренный вес, без рывка и боли.',
      regression: 'меньший вес или сопротивление, спина с опорой и короткая амплитуда',
      progression: 'Сначала чистая амплитуда без разворота кисти, затем вес или пауза в верхней точке.',
    },
    en: {
      movement: 'Reverse curl · pronated grip',
      muscles: ['Brachioradialis', 'Wrist extensors', 'Elbow flexors'],
      setup: 'Elbow by the torso, wrist turned palm down (pronated grip), spine neutral.',
      start: 'Fix the elbow by the torso, palm down, take up the slack on the implement.',
      work: 'Curl the elbow with a pronated grip without rotating the wrist or jerking the torso.',
      lock: 'At the top — a brief lock without rotating the wrist.',
      ret: 'Extend the elbow slowly while keeping the pronated grip.',
      cues: ['Pronated grip does not change', 'Elbows by the torso', 'Strict range without swinging'],
      mistakes: ['Cheating with the lower back', 'Partial range', 'The wrist collapses inward'],
      watch: ['Palm-down grip', 'Elbows by the torso', 'The wrist does not rotate during the movement'],
      safety: 'Load on the wrist and elbow: moderate weight, no jerking and no pain.',
      regression: 'less weight or resistance, back support and a short range',
      progression: 'First a clean range without wrist rotation, then weight or a top pause.',
    },
  },
  bicep_curl: {
    ru: {
      movement: 'Сгибание локтя · бицепс',
      muscles: ['Двуглавая мышца плеча (бицепс)', 'Плечевая мышца', 'Сгибатели локтя'],
      setup: 'Стоя или сидя, локти у корпуса, хват на ширине плеч, спина нейтральна.',
      start: 'Выпрямите руки внизу, локти у корпуса, плечи опущены, хват плотный.',
      work: 'Сгибайте локти с супинацией к плечу, не раскачивая корпус и не вынося локти вперёд.',
      lock: 'В верхней точке — пиковое сокращение и пауза без читинга корпусом.',
      ret: 'Разгибайте локти медленно до полной амплитуды, не роняя снаряд.',
      cues: ['Локти у корпуса', 'Полная амплитуда без читинга', 'Корпус и поясница неподвижны'],
      mistakes: ['Читинг корпусом и поясницей', 'Локти уходят вперёд', 'Неполная амплитуда'],
      watch: ['Положение локтей у корпуса', 'Амплитуда сгибания и супинация кисти', 'Корпус без раскачки'],
      safety: 'Нагрузка на локоть и поясницу: не читингуйте корпусом, контролируйте локоть на всей амплитуде.',
      regression: 'меньший вес, опора спины и сокращённая амплитуда',
      progression: 'Сначала строгая амплитуда, затем вес или пауза в пиковом сокращении.',
    },
    en: {
      movement: 'Elbow flexion · biceps',
      muscles: ['Biceps brachii', 'Brachialis', 'Elbow flexors'],
      setup: 'Standing or seated, elbows by the torso, shoulder-width grip, spine neutral.',
      start: 'Arms straight down, elbows by the torso, shoulders down, grip firm.',
      work: 'Curl the elbows with supination toward the shoulder without swinging the torso or letting the elbows drift forward.',
      lock: 'At the top — peak contraction and a pause without cheating with the torso.',
      ret: 'Extend the elbows slowly through full range without dropping the implement.',
      cues: ['Elbows by the torso', 'Full range without cheating', 'Torso and lower back stay still'],
      mistakes: ['Cheating with the torso and lower back', 'Elbows drifting forward', 'Partial range'],
      watch: ['Elbow position by the torso', 'Curl range and wrist supination', 'Torso without swinging'],
      safety: 'Load on the elbow and lower back: do not cheat with the torso and control the elbow through the range.',
      regression: 'less weight, back support and a shorter range',
      progression: 'First a strict range, then weight or a pause at peak contraction.',
    },
  },
  bicep_curl_long: {
    ru: {
      movement: 'Сгибание локтя · бицепс (длинная головка)',
      muscles: ['Длинная головка двуглавой мышцы плеча', 'Плечевая мышца', 'Сгибатели локтя'],
      setup: 'Плечо разогнуто назад на наклонной скамье, руки свисают вниз, локти неподвижны.',
      start: 'Ложитесь грудью на наклонную скамью, плечи разогнуты, руки внизу, хват плотный.',
      work: 'Сгибайте локти с супинацией из растянутого положения, не поднимая плечи от скамьи.',
      lock: 'В верхней точке — супинация и пауза без помощи плечом.',
      ret: 'Опускайте руки медленно в растянутую позицию, сохраняя контроль.',
      cues: ['Плечо остаётся разогнутым', 'Супинация кисти на подъёме', 'Без рывка телом'],
      mistakes: ['Плечо поднимается от скамьи', 'Рывок телом', 'Чрезмерная амплитуда в плече'],
      watch: ['Положение плеча на скамье', 'Растянутая позиция внизу', 'Супинация кисти на подъёме'],
      safety: 'Растянутая позиция бицепса: умеренный вес, без рывка и без боли в локте или плече.',
      regression: 'меньший вес, меньший угол наклона и укороченная амплитуда',
      progression: 'Сначала контроль растянутой позиции, затем вес или пауза в верхней точке.',
    },
    en: {
      movement: 'Elbow flexion · biceps (long head)',
      muscles: ['Biceps brachii long head', 'Brachialis', 'Elbow flexors'],
      setup: 'Shoulder extended back on an incline bench, arms hanging down, elbows still.',
      start: 'Lie chest on the incline bench, shoulders extended, arms down, grip firm.',
      work: 'Curl the elbows with supination from the stretched position without lifting the shoulders off the bench.',
      lock: 'At the top — supination and a pause without shoulder help.',
      ret: 'Lower the arms slowly into the stretched position, keeping control.',
      cues: ['Shoulder stays extended back', 'Wrist supination on the way up', 'No jerking with the body'],
      mistakes: ['Shoulder lifting off the bench', 'Jerking with the body', 'Excessive shoulder range'],
      watch: ['Shoulder position on the bench', 'Stretched position at the bottom', 'Wrist supination on the lift'],
      safety: 'Stretched biceps position: moderate weight, no jerking and no elbow or shoulder pain.',
      regression: 'less weight, a smaller incline angle and a shorter range',
      progression: 'First control the stretched position, then weight or a top pause.',
    },
  },
  bicep_curl_short: {
    ru: {
      movement: 'Сгибание локтя · бицепс (короткая головка)',
      muscles: ['Короткая головка двуглавой мышцы плеча', 'Плечевая мышца', 'Сгибатели локтя'],
      setup: 'Плечо на подушке скамьи Скотта или локоть у внутренней стороны бедра, рука работает изолированно.',
      start: 'Зафиксируйте плечо на опоре, локоть неподвижен, кисть супинирована, хват плотный.',
      work: 'Сгибайте локоть в укороченной позиции с супинацией, не отрывая плечо от опоры.',
      lock: 'В верхней точке — пиковое сокращение и пауза без читинга.',
      ret: 'Разгибайте локоть медленно, не до конца расслабляя бицепс.',
      cues: ['Плечо на опоре', 'Пиковое сокращение без читинга', 'Локоть неподвижен'],
      mistakes: ['Подрыв тазом', 'Отрыв локтя от подушки', 'Неполное разгибание'],
      watch: ['Положение плеча на опоре', 'Пиковое сокращение вверху', 'Контроль возврата'],
      safety: 'Укороченная позиция под нагрузкой: умеренный вес и без рывка в нижней точке.',
      regression: 'меньший вес, подушка под плечо и сокращённая амплитуда',
      progression: 'Сначала чистое пиковое сокращение, затем вес или пауза в верхней точке.',
    },
    en: {
      movement: 'Elbow flexion · biceps (short head)',
      muscles: ['Biceps brachii short head', 'Brachialis', 'Elbow flexors'],
      setup: 'Shoulder on the Scott bench pad or elbow against the inner thigh, the arm works in isolation.',
      start: 'Fix the shoulder on support, elbow still, wrist supinated, grip firm.',
      work: 'Curl the elbow in the shortened position with supination without lifting the shoulder off support.',
      lock: 'At the top — peak contraction and a pause without cheating.',
      ret: 'Extend the elbow slowly without fully relaxing the biceps.',
      cues: ['Shoulder on support', 'Peak contraction without cheating', 'Elbow stays still'],
      mistakes: ['Hipping the weight up', 'Elbow lifting off the pad', 'Incomplete extension'],
      watch: ['Shoulder position on support', 'Peak contraction at the top', 'Controlled return'],
      safety: 'Shortened position under load: moderate weight and no jerking at the bottom.',
      regression: 'less weight, a pad under the shoulder and a shorter range',
      progression: 'First a clean peak contraction, then weight or a top pause.',
    },
  },
  side_press: {
    ru: {
      movement: 'Боковое давление · side pressure / press',
      muscles: ['Боковая группа плеча', 'Трицепс', 'Вращательная манжета плеча', 'Кор-стабилизация'],
      setup: 'Локоть на подушке на высоте стола, плечо над локтем, предплечье по вектору давления.',
      start: 'Встаньте или сядьте устойчиво, локоть на подушке, кисть и предплечье зафиксированы, корпус квадратом.',
      work: 'Давите в сторону перпендикулярно подушке или столу по вектору атаки; движение медленное, без рывка.',
      holdWork: 'Удерживайте боковое давление по вектору, локоть на подушке, корпус квадратом.',
      lock: 'В конечной точке — короткая фиксация без провала плеча; при изометрии удерживайте заданное время.',
      ret: 'Возвращайте предплечье в стартовое положение медленно, не теряя ось давления.',
      cues: [
        'Локоть на подушке на высоте стола',
        'Давление перпендикулярно, медленно',
        'Корпус квадратом, без разворота',
      ],
      mistakes: ['Рывок и резкий старт', 'Локоть уходит с подушки', 'Разворот корпуса и плеча'],
      watch: [
        'Высота локтя и положение плеча над ним',
        'Вектор давления — перпендикулярно опоре',
        'Скорость: медленно, без рывка',
      ],
      safety: 'Боковое давление нагружает плечо и локоть: работайте медленно, без рывка и с запасом сил.',
      regression: 'меньший вес или сопротивление, изометрия у стола и медленный темп',
      progression:
        'Прибавка веса или сопротивления умеренная (для плеча — около ≤10% в неделю по практике каталога), RIR не ниже 2.',
    },
    en: {
      movement: 'Side pressure · side pressure / press',
      muscles: ['Lateral shoulder group', 'Triceps', 'Rotator cuff', 'Core stabilization'],
      setup: 'Elbow on the pad at table height, shoulder over the elbow, forearm along the pressure vector.',
      start: 'Stand or sit stably, elbow on the pad, wrist and forearm fixed, torso square.',
      work: 'Press sideways perpendicular to the pad or table along the attack vector; move slowly, without jerking.',
      holdWork: 'Hold the side pressure along the vector, elbow on the pad, torso square.',
      lock: 'At the end point — a brief lock without the shoulder collapsing; for isometrics hold for the target time.',
      ret: 'Return the forearm to the starting position slowly without losing the pressure axis.',
      cues: ['Elbow on the pad at table height', 'Press perpendicular, slowly', 'Torso square, no rotation'],
      mistakes: ['Jerking and a sudden start', 'Elbow lifting off the pad', 'Torso and shoulder rotating'],
      watch: [
        'Elbow height and shoulder position above it',
        'Pressure vector — perpendicular to support',
        'Speed: slow, without jerking',
      ],
      safety: 'Side pressure loads the shoulder and elbow: work slowly, without jerking and with a reserve.',
      regression: 'less weight or resistance, isometrics at the table and a slow tempo',
      progression:
        'Weight or resistance increases moderately (for the shoulder about ≤10% per week per catalog practice), RIR no lower than 2.',
    },
  },
  back_drag: {
    ru: {
      movement: 'Тяга к бедру · back pressure (широчайшие)',
      muscles: ['Широчайшие мышцы спины', 'Большая круглая мышца', 'Сгибатели локтя', 'Супинаторы (drag)'],
      setup: 'Локоть на опоре или у корпуса, ремень или рукоять у запястья, спина нейтральна, корпус квадратом.',
      start: 'Натяните трос или ремень, локоть у корпуса или на опоре, корпус квадратом, спина нейтральна.',
      work: 'Тяните локоть к бедру или карману с супинацией, включая широчайшие; корпус не разворачивается.',
      holdWork: 'Удерживайте тягу к бедру, локоть у корпуса, корпус квадратом.',
      lock: 'В конечной точке — фиксация и пауза с локтем у бедра, без разворота корпуса.',
      ret: 'Возвращайте руку вперёд медленно, сохраняя натяжение и нейтральную спину.',
      cues: ['Тяга локтем к бедру, а не кистью', 'Локоть прижат к корпусу', 'Корпус квадратом без перекоса'],
      mistakes: ['Тяга рукой без широчайших', 'Разворот корпуса', 'Локоть отрывается от корпуса'],
      watch: ['Локоть идёт к бедру или карману', 'Корпус и плечи квадратом', 'Супинация кисти в финале тяги'],
      safety: 'Нагрузка на широчайшие и поясницу: держите спину нейтральной и не тяните за счёт поясницы.',
      regression: 'меньший вес или сопротивление, опора локтя на скамью и короткая амплитуда',
      progression: 'Сначала тяга локтем без разворота корпуса, затем вес или пауза в конечной точке.',
    },
    en: {
      movement: 'Hip drag · back pressure (lats)',
      muscles: ['Latissimus dorsi', 'Teres major', 'Elbow flexors', 'Supinators (drag)'],
      setup: 'Elbow on support or by the torso, strap or handle at the wrist, spine neutral, torso square.',
      start: 'Take tension on the cable or band, elbow by the torso or on support, torso square, spine neutral.',
      work: 'Pull the elbow to the hip or pocket with supination, engaging the lats; the torso does not rotate.',
      holdWork: 'Hold the hip drag, elbow by the torso, torso square.',
      lock: 'At the end point — a lock and pause with the elbow at the hip, without rotating the torso.',
      ret: 'Return the arm forward slowly while keeping tension and a neutral spine.',
      cues: [
        'Pull with the elbow to the hip, not the hand',
        'Elbow stays close to the torso',
        'Torso square without leaning',
      ],
      mistakes: ['Pulling with the arm without the lats', 'Rotating the torso', 'Elbow drifting from the torso'],
      watch: [
        'Elbow moves to the hip or pocket',
        'Torso and shoulders square',
        'Wrist supination at the end of the pull',
      ],
      safety: 'Load on the lats and lower back: keep the spine neutral and do not pull with the lower back.',
      regression: 'less weight or resistance, elbow support on a bench and a shorter range',
      progression: 'First an elbow pull without torso rotation, then weight or an end-point pause.',
    },
  },
  shoulder_int: {
    ru: {
      movement: 'Внутренняя ротация плеча',
      muscles: ['Подлопаточная мышца', 'Вращательная манжета плеча', 'Широчайшая мышца', 'Передняя дельта'],
      setup: 'Локоть согнут до 90° и прижат к корпусу, плечо на уровне тела; резина или трос идут от корпуса.',
      start: 'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните резину или трос.',
      work: 'Медленно вращайте плечо внутрь (кисть к животу), локоть остаётся прижатым к корпусу; не в отказ.',
      holdWork: 'Удерживайте внутреннюю ротацию, локоть прижат к корпусу.',
      lock: 'В конечной точке — короткая фиксация без разворота корпуса.',
      ret: 'Возвращайте кисть наружу медленно, сохраняя локоть у корпуса.',
      cues: ['Локоть 90° и прижат к корпусу', 'Вращение медленное, без рывка', 'Высокоповторный объём, не в отказ'],
      mistakes: ['Локоть отрывается от корпуса', 'Работа через боль', 'Слишком тяжёлое сопротивление'],
      watch: [
        'Локоть 90° и прижат к корпусу',
        'Амплитуда внутренней ротации',
        'Плечо не поднимается и не уходит вперёд',
      ],
      safety: 'Манжетные мышцы: только умеренная нагрузка и высокое число повторов, без отказа и боли.',
      regression: 'меньшее сопротивление, короткая амплитуда и лёгкая гантель или резина',
      progression: 'Сначала медленное вращение без отрыва локтя, затем сопротивление или повторы без отказа.',
    },
    en: {
      movement: 'Shoulder internal rotation',
      muscles: ['Subscapularis', 'Rotator cuff', 'Latissimus dorsi', 'Anterior deltoid'],
      setup: 'Elbow bent to 90° and tucked by the torso, shoulder at body level; band or cable comes from the torso.',
      start: 'Tuck the elbow by the torso, shoulder at body level, take light tension on the band or cable.',
      work: 'Slowly rotate the shoulder inward (hand toward the belly), elbow stays tucked; do not train to failure.',
      holdWork: 'Hold internal rotation with the elbow tucked by the torso.',
      lock: 'At the end point — a brief lock without rotating the torso.',
      ret: 'Return the hand outward slowly while keeping the elbow by the torso.',
      cues: ['Elbow at 90° tucked by the torso', 'Slow rotation without jerking', 'High-rep volume, not to failure'],
      mistakes: ['Elbow lifting from the torso', 'Training through pain', 'Resistance too heavy'],
      watch: ['Elbow at 90° tucked by the torso', 'Internal rotation range', 'Shoulder does not rise or drift forward'],
      safety: 'Rotator cuff muscles: moderate load and high reps only, no failure and no pain.',
      regression: 'less resistance, a shorter range and a light dumbbell or band',
      progression: 'First slow rotation without lifting the elbow, then resistance or reps short of failure.',
    },
  },
  shoulder_ext: {
    ru: {
      movement: 'Наружная ротация плеча',
      muscles: ['Подостная мышца', 'Малая круглая мышца', 'Задняя дельта', 'Вращательная манжета плеча'],
      setup: 'Локоть 90° у корпуса, плечо на уровне тела; резина, трос или гантель направлены к корпусу.',
      start: 'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните снаряд.',
      work: 'Вращайте плечо наружу, не отрывая локоть от корпуса; лопатки сведены, движение медленное.',
      holdWork: 'Удерживайте наружную ротацию, локоть 90° у корпуса, лопатки сведены.',
      lock: 'В конечной точке — короткая фиксация с сведёнными лопатками.',
      ret: 'Возвращайте кисть к корпусу медленно, не теряя контроля локтя.',
      cues: ['Локоть 90° у корпуса', 'Кисть вращается наружу, локоть не уходит', 'Лопатки сведены, без рывка'],
      mistakes: ['Отрыв локтя от корпуса', 'Разворот корпуса', 'Слишком тяжёлый вес'],
      watch: ['Локоть 90° и прижат', 'Вращение наружу без разворота корпуса', 'Лопатки и плечо стабильны'],
      safety: 'Манжетные мышцы: умеренная нагрузка, без отказа; при боли в плече остановиться.',
      regression: 'меньшее сопротивление или лёгкая гантель, короткая амплитуда',
      progression: 'Сначала медленная наружная ротация без отрыва локтя, затем сопротивление или повторы.',
    },
    en: {
      movement: 'Shoulder external rotation',
      muscles: ['Infraspinatus', 'Teres minor', 'Posterior deltoid', 'Rotator cuff'],
      setup: 'Elbow at 90° by the torso, shoulder at body level; band, cable or dumbbell pulls toward the torso.',
      start: 'Tuck the elbow by the torso, shoulder at body level, take light tension on the implement.',
      work: 'Rotate the shoulder outward without lifting the elbow from the torso; shoulder blades squeezed, movement slow.',
      holdWork: 'Hold external rotation, elbow at 90° by the torso, shoulder blades squeezed.',
      lock: 'At the end point — a brief lock with the shoulder blades squeezed.',
      ret: 'Return the hand toward the torso slowly without losing control of the elbow.',
      cues: [
        'Elbow at 90° by the torso',
        'Hand rotates outward, elbow stays tucked',
        'Shoulder blades squeezed, no jerking',
      ],
      mistakes: ['Elbow lifting from the torso', 'Torso rotating', 'Too much weight'],
      watch: [
        'Elbow at 90° and tucked',
        'Outward rotation without torso rotation',
        'Shoulder blades and shoulder stable',
      ],
      safety: 'Rotator cuff muscles: moderate load, no failure; stop if shoulder pain appears.',
      regression: 'less resistance or a light dumbbell, a shorter range',
      progression: 'First slow external rotation without lifting the elbow, then resistance or reps.',
    },
  },
  hook_drag: {
    ru: {
      movement: 'Hook drag · супинация + тяга',
      muscles: ['Супинаторы', 'Сгибатели локтя', 'Широчайшие мышцы', 'Хват'],
      setup: 'Локоть на опоре или у корпуса, кисть в супинированном стартовом угле, трос или ремень натянуты.',
      start: 'Возьмите рукоять супинированным хватом, локоть на опоре, корпус квадратом, натяните трос.',
      work: 'Супинируйте предплечье и тяните локоть к бедру, как в hook drag; корпус квадратом, без рывка.',
      holdWork: 'Удерживайте супинацию и тягу локтя к бедру, корпус квадратом.',
      lock: 'В конечной точке — фиксация с локтем у бедра и супинированной кистью.',
      ret: 'Возвращайте предплечье в стартовое положение медленно, не отпуская корпус.',
      cues: ['Супинация + тяга локтя к бедру', 'Локоть на опоре', 'Хват плотный'],
      mistakes: ['Тяга плечом без супинации', 'Рывок корпусом', 'Кисть выскальзывает'],
      watch: ['Супинация кисти и тяга локтя к бедру', 'Локоть на опоре', 'Корпус без разворота'],
      safety: 'Средняя нагрузка на локоть и предплечье: умеренный вес и без рывка.',
      regression: 'меньшее сопротивление, локоть на опоре и короткая амплитуда',
      progression: 'Сначала чистая супинация с тягой локтя, затем вес или пауза в конечной точке.',
    },
    en: {
      movement: 'Hook drag · supination + pull',
      muscles: ['Supinators', 'Elbow flexors', 'Latissimus dorsi', 'Grip'],
      setup: 'Elbow on support or by the torso, wrist at a supinated starting angle, cable or band taut.',
      start: 'Take the handle with a supinated grip, elbow on support, torso square, tighten the cable.',
      work: 'Supinate the forearm and drag the elbow toward the hip as in a hook drag; torso square, no jerking.',
      holdWork: 'Hold supination and the hip drag, torso square.',
      lock: 'At the end point — a lock with the elbow at the hip and the wrist supinated.',
      ret: 'Return the forearm to the starting position slowly without losing the torso position.',
      cues: ['Supination + elbow drag to the hip', 'Elbow on support', 'Grip firm'],
      mistakes: ['Pulling with the shoulder without supination', 'Jerking the torso', 'The wrist slips'],
      watch: ['Wrist supination and elbow drag to the hip', 'Elbow on support', 'Torso without rotation'],
      safety: 'Medium load on the elbow and forearm: moderate weight and no jerking.',
      regression: 'less resistance, elbow on support and a short range',
      progression: 'First clean supination with the elbow drag, then weight or an end-point pause.',
    },
  },
  core_anti: {
    ru: {
      movement: 'Кор-якорь · антиротация',
      muscles: ['Косые мышцы живота', 'Поперечная мышца живота', 'Квадратная мышца поясницы', 'Кор-стабилизация'],
      setup:
        'Стойка устойчивая, как за столом, или вис на перекладине; таз и плечи в одной плоскости, корпус квадратом.',
      start:
        'Займите устойчивую стойку, стопы на ширине плеч, таз и плечи в одной плоскости, слегка натяните резину или трос.',
      work: 'Удерживайте корпус квадратом, сопротивляясь развороту и наклону; движение ровное, без раскачки.',
      holdWork: 'Удерживайте корпус квадратом, сопротивляясь боковой тяге или развороту.',
      lock: 'В конечной точке — фиксация корпуса без разворота таза и плеч.',
      ret: 'Возвращайтесь в исходное положение медленно, не теряя ось корпуса.',
      cues: ['Корпус и таз квадратом', 'Без разворота и раскачки', 'Дыхание ровное, не тужиться'],
      mistakes: ['Разворот таза и корпуса', 'Раскачка', 'Задержка дыхания и натуживание'],
      watch: ['Корпус и таз в одной плоскости', 'Плечи не разворачиваются', 'Ровное дыхание без задержки'],
      safety: 'Кор-стабилизация: без натуживания и задержки дыхания; при боли в спине или поясе остановиться.',
      regression: 'меньшее сопротивление или амплитуда, устойчивее стойка и короче время удержания',
      progression: 'Сначала ровная ось корпуса без разворота, затем сопротивление или время удержания.',
    },
    en: {
      movement: 'Core anchor · anti-rotation',
      muscles: ['Obliques', 'Transverse abdominis', 'Quadratus lumborum', 'Core stabilization'],
      setup: 'Stable stance as at the table or hanging from a bar; pelvis and shoulders in one plane, torso square.',
      start:
        'Take a stable stance, feet shoulder-width, pelvis and shoulders in one plane, take light tension on the band or cable.',
      work: 'Keep the torso square, resisting rotation and leaning; move evenly without swinging.',
      holdWork: 'Keep the torso square, resisting the side pull or rotation.',
      lock: 'At the end point — a torso lock without rotating the pelvis or shoulders.',
      ret: 'Return to the starting position slowly without losing the torso axis.',
      cues: ['Torso and pelvis square', 'No rotation or swinging', 'Steady breathing, no straining'],
      mistakes: ['Pelvis and torso rotating', 'Swinging', 'Holding the breath and straining'],
      watch: ['Torso and pelvis in one plane', 'Shoulders do not rotate', 'Even breathing without breath-holding'],
      safety: 'Core stabilization: no straining or breath-holding; stop if lower-back pain appears.',
      regression: 'less resistance or range, a more stable stance and a shorter hold',
      progression: 'First a level torso axis without rotation, then resistance or hold time.',
    },
  },
  legs_anchor: {
    ru: {
      movement: 'Ноги-якорь · базовая стойкость',
      muscles: ['Квадрицепсы', 'Ягодичные мышцы', 'Задняя цепь бедра', 'Кор-стабилизация'],
      setup: 'Стопы устойчиво на полу, спина нейтральна, снаряд у груди или в руках, взгляд вперёд.',
      start:
        'Займите устойчивую стойку, стопы всей плоскостью на полу, спина нейтральна, хват или положение снаряда зафиксированы.',
      work: 'Опускайтесь или тяните под контролем, сохраняя нейтральную спину и равновесие; корпус не заваливается в сторону.',
      holdWork: 'Удерживайте устойчивую стойку с нейтральной спиной и снарядом под контролем.',
      lock: 'В конечной точке — короткая фиксация без потери равновесия.',
      ret: 'Возвращайтесь в исходное положение медленно, через стопы и корпус.',
      cues: ['Спина нейтральна', 'Колени по направлению носков', 'Стопы всей плоскостью на полу'],
      mistakes: ['Округление спины', 'Завал коленей внутрь', 'Потеря равновесия'],
      watch: ['Нейтральная спина и положение таза', 'Колени по линии носков', 'Равновесие и полная стопа на полу'],
      safety: 'Ноги-якорь: сначала техника и равновесие, затем вес; при боли в спине или колене остановиться.',
      regression: 'меньший вес, дополнительная опора и сокращённая глубина',
      progression: 'Сначала чистая техника и равновесие, затем вес или глубина амплитуды.',
    },
    en: {
      movement: 'Legs anchor · base stability',
      muscles: ['Quadriceps', 'Glutes', 'Posterior thigh chain', 'Core stabilization'],
      setup: 'Feet firmly on the floor, spine neutral, implement at the chest or in the hands, eyes forward.',
      start: 'Take a stable stance, feet flat on the floor, spine neutral, grip or implement position locked.',
      work: 'Lower or pull under control while keeping a neutral spine and balance; the torso does not lean sideways.',
      holdWork: 'Hold a stable stance with a neutral spine and the implement under control.',
      lock: 'At the end point — a brief lock without losing balance.',
      ret: 'Return to the starting position slowly through the feet and torso.',
      cues: ['Spine neutral', 'Knees follow the toes', 'Feet flat on the floor'],
      mistakes: ['Rounding the back', 'Knees caving inward', 'Losing balance'],
      watch: ['Neutral spine and pelvis position', 'Knees in line with the toes', 'Balance and full foot contact'],
      safety: 'Legs anchor: technique and balance first, then weight; stop if back or knee pain appears.',
      regression: 'less weight, extra support and a shallower depth',
      progression: 'First clean technique and balance, then weight or range depth.',
    },
  },
  grip_support: {
    ru: {
      movement: 'Хват-поддержка · удержание снаряда',
      muscles: [
        'Сгибатели пальцев (хват-поддержка)',
        'Мышцы предплечья',
        'Стабилизаторы хвата',
        'Широчайшие (в тягах)',
      ],
      setup: 'Возьмите снаряд хватом сверху без лямок, кисть обхватывает ручку, спина нейтральна, плечи над снарядом.',
      start: 'Возьмите снаряд хватом сверху без лямок, кисть обхватывает ручку, спина нейтральна, плечи над снарядом.',
      work: 'Поднимайте или удерживайте снаряд за счёт хвата-поддержки, не раскрывая пальцы; корпус и спина — жёсткая опора.',
      holdWork: 'Удерживайте снаряд за счёт хвата-поддержки, пальцы не раскрываются, спина нейтральна.',
      lock: 'В верхней точке или в удержании — фиксация хвата без раскрытия пальцев.',
      ret: 'Опускайте снаряд под контролем, не роняя его и не раскрывая хват раньше времени.',
      cues: [
        'Хват сверху без лямок',
        'Пальцы обхватывают ручку, кисть не раскрывается',
        'Спина нейтральна, плечи над снарядом',
      ],
      mistakes: ['Лямки или разнохват вместо хвата-поддержки', 'Раскрытие пальцев на подъёме', 'Округление спины'],
      watch: [
        'Хват: пальцы обхватывают снаряд, кисть не раскрывается',
        'Положение спины и плеч над снарядом',
        'Снаряд не вращается бесконтрольно',
      ],
      safety: 'Хват-снаряды: проверьте состояние ручек и ремня, ладони сухие; без рывка и без работы через боль.',
      regression: 'меньший вес или диаметр ручки, помощь второй рукой и сокращённое время удержания',
      progression: 'Сначала чистое удержание или подъём без лямок, затем вес или время удержания.',
    },
    en: {
      movement: 'Support grip · holding the implement',
      muscles: ['Finger flexors (support grip)', 'Forearm muscles', 'Grip stabilizers', 'Lats (in pulls)'],
      setup:
        'Take the implement with an overhand grip and no straps, hand wraps the handle, spine neutral, shoulders over the implement.',
      start:
        'Take the implement with an overhand grip and no straps, hand wraps the handle, spine neutral, shoulders over the implement.',
      work: 'Lift or hold the implement with the support grip without opening the fingers; the torso and spine stay rigid.',
      holdWork: 'Hold the implement with the support grip, fingers do not open, spine neutral.',
      lock: 'At the top or in the hold — a grip lock without opening the fingers.',
      ret: 'Lower the implement under control without dropping it or opening the grip early.',
      cues: [
        'Overhand grip, no straps',
        'Fingers wrap the handle, the hand does not open',
        'Spine neutral, shoulders over the implement',
      ],
      mistakes: ['Straps or mixed grip instead of support grip', 'Fingers opening on the lift', 'Rounding the back'],
      watch: [
        'Grip: fingers wrap the implement, the hand does not open',
        'Spine and shoulder position over the implement',
        'The implement does not rotate out of control',
      ],
      safety: 'Grip implements: check handles and strap, keep hands dry; no jerking and no training through pain.',
      regression: 'less weight or a thinner handle, help from the other hand and a shorter hold',
      progression: 'First a clean hold or lift without straps, then weight or hold time.',
    },
  },
  grip_pinch: {
    ru: {
      movement: 'Хват-щипок · pinch grip',
      muscles: [
        'Большой палец (сгибатели и противопоставление)',
        'Межкостные мышцы',
        'Ладонные мышцы',
        'Сгибатели пальцев',
      ],
      setup: 'Захватите снаряд щипком: большой палец с одной стороны, четыре пальца с другой, кисть ровно.',
      start:
        'Поставьте большой палец против четырёх, кисть ровно, снимите слабину и проверьте, что снаряд не соскальзывает.',
      work: 'Сжимайте и удерживайте снаряд щипком, не давая ему соскользнуть; поднимайте или тяните плавно, без рывка.',
      holdWork: 'Удерживайте щипок, не давая снаряду соскользнуть; большой палец противостоит четырём.',
      lock: 'В верхней точке — фиксация щипка без соскальзывания и без рывка.',
      ret: 'Опускайте снаряд медленно, сохраняя щипок до касания опоры.',
      cues: ['Большой палец противостоит четырём пальцам', 'Кисть ровно, без разворота', 'Снаряд не соскальзывает'],
      mistakes: ['Снаряд соскальзывает из щипка', 'Кисть заваливается в сторону', 'Рывок корпусом'],
      watch: [
        'Положение большого пальца и четырёх пальцев',
        'Снаряд не соскальзывает и не вращается',
        'Плавность подъёма и удержания',
      ],
      safety: 'Щипок нагружает большой палец и ладонь: проверьте поверхность снаряда, без рывка и боли.',
      regression: 'меньший вес, более узкий или удобный блок и короткое время удержания',
      progression: 'Сначала чистое удержание без соскальзывания, затем вес или время удержания.',
    },
    en: {
      movement: 'Pinch grip',
      muscles: ['Thumb (flexors and opposition)', 'Interosseous muscles', 'Palmar muscles', 'Finger flexors'],
      setup: 'Take the implement in a pinch: thumb on one side, four fingers on the other, wrist level.',
      start:
        'Set the thumb against the four fingers, wrist level, remove the slack and check that the implement does not slip.',
      work: 'Squeeze and hold the implement in a pinch without letting it slip; lift or pull smoothly without jerking.',
      holdWork: 'Hold the pinch without letting the implement slip; the thumb opposes the four fingers.',
      lock: 'At the top — a pinch lock without slipping and without jerking.',
      ret: 'Lower the implement slowly, keeping the pinch until it touches support.',
      cues: ['Thumb opposes the four fingers', 'Wrist level, no rotation', 'The implement does not slip'],
      mistakes: ['The implement slips out of the pinch', 'The wrist collapses sideways', 'Jerking with the torso'],
      watch: [
        'Position of the thumb and four fingers',
        'The implement does not slip or rotate',
        'Smooth lift and hold',
      ],
      safety: 'Pinch loads the thumb and palm: check the implement surface, no jerking and no pain.',
      regression: 'less weight, a narrower or more comfortable block and a shorter hold',
      progression: 'First a clean hold without slipping, then weight or hold time.',
    },
  },
  grip_crush: {
    ru: {
      movement: 'Хват-дробление · crush grip',
      muscles: ['Сгибатели пальцев (дробление)', 'Сгибатели большого пальца', 'Ладонные мышцы', 'Мышцы предплечья'],
      setup: 'Возьмите эспандер или ручку в ладонь, ручки у основания пальцев, предплечье на опоре или у корпуса.',
      start: 'Посадите эспандер в ладонь ручками к основанию пальцев, предплечье зафиксируйте, хват готов.',
      work: 'Сжимайте эспандер до касания ручек, затем контролируемо разжимайте; без рывка и без потери посадки в ладони.',
      holdWork: 'Удерживайте сжатие эспандера или патрона, не разжимая ручки.',
      lock: 'В сжатом положении — фиксация ручек без рывка и проскальзывания.',
      ret: 'Разжимайте эспандер медленно, до полной амплитуды, не роняя его.',
      cues: ['Ручки эспандера у основания пальцев', 'Сжатие до касания ручек', 'Разжимание под контролем'],
      mistakes: ['Эспандер сползает с ладони', 'Рывковое сжатие', 'Работа через боль в пальцах'],
      watch: ['Посадка эспандера в ладони', 'Полное сжатие до касания ручек', 'Контролируемое разжимание'],
      safety: 'Дробящий хват: без частых максимумов и через боль; следите за кожей ладони и суставами пальцев.',
      regression: 'более лёгкий эспандер или неполное сжатие с короткой амплитудой',
      progression: 'Сначала полное закрытие с фиксацией, затем ступень эспандера или время удержания.',
    },
    en: {
      movement: 'Crush grip',
      muscles: ['Finger flexors (crush)', 'Thumb flexors', 'Palmar muscles', 'Forearm muscles'],
      setup:
        'Take the gripper or handle in the palm, handles at the base of the fingers, forearm on support or by the torso.',
      start: 'Seat the gripper in the palm with the handles at the base of the fingers, fix the forearm, grip ready.',
      work: 'Squeeze the gripper until the handles touch, then open under control; no jerking and no losing the palm seat.',
      holdWork: 'Hold the gripper or pin squeeze without opening the handles.',
      lock: 'In the closed position — a handle lock without jerking or slipping.',
      ret: 'Open the gripper slowly through full range without dropping it.',
      cues: ['Gripper handles at the base of the fingers', 'Squeeze until the handles touch', 'Controlled opening'],
      mistakes: ['The gripper slips off the palm', 'Jerky squeeze', 'Training through finger pain'],
      watch: ['Gripper seat in the palm', 'Full close until the handles touch', 'Controlled opening'],
      safety: 'Crush grip: no frequent maxima and no training through pain; watch palm skin and finger joints.',
      regression: 'an easier gripper or a partial squeeze with a short range',
      progression: 'First a full close with a lock, then a gripper step or hold time.',
    },
  },
  thumb_iso: {
    ru: {
      movement: 'Большой палец · оппозиция и щипок',
      muscles: [
        'Мышца, противопоставляющая большой палец',
        'Короткий сгибатель большого пальца',
        'Короткая отводящая мышца большого пальца',
        'Тенар',
      ],
      setup:
        'Кисть на опоре, большой палец свободно двигается; резина или блок фиксированы для изолированной работы пальца.',
      start: 'Положите кисть на опору, зафиксируйте запястье, наденьте резину или поставьте блок под большой палец.',
      work: 'Отводите или противопоставляйте большой палец против сопротивления либо удерживайте блок щипком, не помогая кистью.',
      holdWork: 'Удерживайте блок щипком большого пальца, не помогая кистью.',
      lock: 'В конечной точке — короткая фиксация большого пальца без рывка.',
      ret: 'Возвращайте большой палец в исходное положение медленно, под контролем.',
      cues: [
        'Работает большой палец, а не кисть',
        'Полная контролируемая амплитуда',
        'Без рывка и боли в основании пальца',
      ],
      mistakes: ['Помощь кистью и запястьем', 'Рывковое движение', 'Слишком тугая резина'],
      watch: ['Изолированное движение большого пальца', 'Кисть и запястье неподвижны', 'Контроль амплитуды и возврата'],
      safety: 'Большой палец чувствителен к перегрузке: умеренное сопротивление, без боли в основании пальца.',
      regression: 'более мягкая резина или меньший блок и короткая амплитуда',
      progression: 'Сначала изолированное движение без помощи кисти, затем сопротивление или время удержания.',
    },
    en: {
      movement: 'Thumb · opposition and pinch',
      muscles: ['Opponens pollicis', 'Flexor pollicis brevis', 'Abductor pollicis brevis', 'Thenar'],
      setup: 'Hand on support, thumb free to move; band or block fixed for isolated thumb work.',
      start: 'Place the hand on support, fix the wrist, put the band on or set the block under the thumb.',
      work: 'Abduct or oppose the thumb against resistance or hold the block in a thumb pinch without help from the hand.',
      holdWork: 'Hold the block in a thumb pinch without help from the hand.',
      lock: 'At the end point — a brief thumb lock without jerking.',
      ret: 'Return the thumb to the starting position slowly and under control.',
      cues: ['The thumb works, not the hand', 'Full controlled range', 'No jerking or pain at the thumb base'],
      mistakes: ['Help from the hand and wrist', 'Jerky movement', 'Band too tight'],
      watch: ['Isolated thumb movement', 'Hand and wrist stay still', 'Controlled range and return'],
      safety: 'The thumb is sensitive to overload: moderate resistance, no pain at the thumb base.',
      regression: 'a softer band or a smaller block and a short range',
      progression: 'First isolated movement without hand help, then resistance or hold time.',
    },
  },
};

type CopyPatch = Partial<GroupCopy>;

/** Точечные уточнения, где групповая схема не совпадает с конкретным упражнением. */
const EXERCISE_COPY_OVERRIDES: Record<string, { ru: CopyPatch; en: CopyPatch }> = {
  hanging_knee_raise: {
    ru: {
      movement: 'Кор-якорь · подъём коленей в висе',
      muscles: ['Прямая мышца живота', 'Подвздошно-поясничная мышца', 'Хват на перекладине'],
      start: 'Повисните на перекладине хватом сверху, плечи активны, корпус без раскачки.',
      work: 'Поднимайте колени к груди без раскачки и разворота таза, затем контролируемо опускайте.',
      lock: 'В верхней точке — короткая пауза с поднятыми коленями без раскачки.',
      ret: 'Опускайте колени медленно, не раскачивая корпус.',
      cues: ['Хват сверху, плечи активны', 'Подъём коленей без раскачки', 'Таз не разворачивается'],
      mistakes: ['Раскачка корпусом', 'Подъём за счёт маха ногами', 'Задержка дыхания'],
      watch: [
        'Подъём коленей к груди без раскачки',
        'Хват на перекладине и активные плечи',
        'Таз и корпус без разворота',
      ],
      safety: 'Вис и подъём коленей нагружают хват и кор: без раскачки и без натуживания.',
    },
    en: {
      movement: 'Core anchor · hanging knee raise',
      muscles: ['Rectus abdominis', 'Hip flexors', 'Bar grip'],
      start: 'Hang from the bar with an overhand grip, shoulders active, torso without swinging.',
      work: 'Raise the knees toward the chest without swinging or rotating the pelvis, then lower under control.',
      lock: 'At the top — a brief pause with the knees raised and no swinging.',
      ret: 'Lower the knees slowly without swinging the torso.',
      cues: ['Overhand grip, shoulders active', 'Knee raise without swinging', 'Pelvis does not rotate'],
      mistakes: ['Swinging the torso', 'Lifting with leg momentum', 'Holding the breath'],
      watch: [
        'Knee raise toward the chest without swinging',
        'Bar grip and active shoulders',
        'Pelvis and torso without rotation',
      ],
      safety: 'Hanging and knee raises load the grip and core: no swinging and no straining.',
    },
  },
  press_chain_pushdown: {
    ru: {
      movement: 'Press-цепь · разгибание по вектору давления',
      work: 'Разгибайте локоть по вектору бокового давления, локоть зафиксирован на опоре или у корпуса; корпус квадратом.',
      cues: ['Трицепс разгибает локоть по вектору давления', 'Локоть зафиксирован', 'Корпус квадратом, без рывка'],
      mistakes: ['Рывок и разворот корпуса', 'Локоть уходит с опоры', 'Давление не по вектору'],
      watch: [
        'Разгибание локтя по вектору давления',
        'Локоть на опоре или у корпуса',
        'Корпус квадратом без разворота',
      ],
    },
    en: {
      movement: 'Press chain · extension along the pressure vector',
      work: 'Extend the elbow along the side-pressure vector, elbow fixed on support or by the torso; torso square.',
      cues: ['Triceps extends the elbow along the pressure vector', 'Elbow stays fixed', 'Torso square, no jerking'],
      mistakes: ['Jerking and rotating the torso', 'Elbow leaving support', 'Pressing off the vector'],
      watch: [
        'Elbow extension along the pressure vector',
        'Elbow on support or by the torso',
        'Torso square without rotation',
      ],
    },
  },
  press_chain_band_pushdown: {
    ru: {
      movement: 'Press-цепь · разгибание по вектору давления',
      work: 'Разгибайте локоть по вектору бокового давления, локоть зафиксирован у корпуса; корпус квадратом.',
      cues: [
        'Трицепс разгибает локоть по вектору давления',
        'Локоть зафиксирован у корпуса',
        'Корпус квадратом, без рывка',
      ],
      mistakes: ['Рывок и разворот корпуса', 'Локоть уходит вперёд', 'Давление не по вектору'],
      watch: ['Разгибание локтя по вектору давления', 'Локоть у корпуса', 'Корпус квадратом без разворота'],
    },
    en: {
      movement: 'Press chain · extension along the pressure vector',
      work: 'Extend the elbow along the side-pressure vector, elbow fixed by the torso; torso square.',
      cues: [
        'Triceps extends the elbow along the pressure vector',
        'Elbow stays by the torso',
        'Torso square, no jerking',
      ],
      mistakes: ['Jerking and rotating the torso', 'Elbow drifting forward', 'Pressing off the vector'],
      watch: ['Elbow extension along the pressure vector', 'Elbow by the torso', 'Torso square without rotation'],
    },
  },
  press_lock_barbell: {
    ru: {
      movement: 'Press-цепь · замок локтя по вектору давления',
      work: 'Разгибайте локоть по вектору бокового давления в коротком замке, локоть на подушке; корпус квадратом.',
      cues: ['Короткий замок локтя по вектору давления', 'Локоть на подушке', 'Корпус квадратом, без рывка'],
      mistakes: ['Рывок и разворот корпуса', 'Локоть уходит с подушки', 'Давление не по вектору'],
      watch: ['Замок локтя по вектору давления', 'Локоть на подушке', 'Корпус квадратом без разворота'],
    },
    en: {
      movement: 'Press chain · short elbow lock along the pressure vector',
      work: 'Extend the elbow into a short lock along the side-pressure vector, elbow on the pad; torso square.',
      cues: ['Short elbow lock along the pressure vector', 'Elbow on the pad', 'Torso square, no jerking'],
      mistakes: ['Jerking and rotating the torso', 'Elbow leaving the pad', 'Pressing off the vector'],
      watch: ['Elbow lock along the pressure vector', 'Elbow on the pad', 'Torso square without rotation'],
    },
  },
  finger_containment_band: {
    ru: {
      movement: 'Rising · containment пальцев',
      muscles: ['Разгибатели пальцев', 'Стабилизаторы пальцев', 'Хват'],
      start: 'Наденьте резину на пальцы, кисть на опоре, локоть зафиксирован.',
      work: 'Разводите пальцы против резины, не давая пальцам распахнуться (containment).',
      lock: 'В конечной точке — короткая фиксация пальцев без раскрытия.',
      ret: 'Возвращайте пальцы в исходное положение под контролем резины.',
      cues: ['Пальцы не распахиваются', 'Резина натянута ровно', 'Кисть и локоть на опоре'],
      mistakes: ['Пальцы раскрываются', 'Помощь кистью и плечом', 'Рывок резиной'],
      watch: ['Containment: пальцы не распахиваются', 'Натяжение резины на пальцах', 'Кисть на опоре неподвижна'],
      safety: 'Пальцы и лучезапястный сустав: мягкая резина, без рывка и боли.',
    },
    en: {
      movement: 'Rising · finger containment',
      muscles: ['Finger extensors', 'Finger stabilizers', 'Grip'],
      start: 'Put the band over the fingers, wrist on support, elbow fixed.',
      work: 'Spread the fingers against the band without letting them open (containment).',
      lock: 'At the end point — a brief finger lock without opening.',
      ret: 'Return the fingers to the start under band control.',
      cues: ['Fingers do not spread open', 'Band tension is even', 'Wrist and elbow on support'],
      mistakes: ['Fingers opening', 'Help from the hand and shoulder', 'Jerking the band'],
      watch: ['Containment: fingers do not open', 'Band tension on the fingers', 'Wrist still on support'],
      safety: 'Fingers and wrist: a light band, no jerking and no pain.',
    },
  },
  finger_containment_hold: {
    ru: {
      movement: 'Rising · containment пальцев (удержание)',
      muscles: ['Разгибатели пальцев', 'Стабилизаторы пальцев', 'Хват'],
      start: 'Резина раскрывает пальцы, кисть на опоре, локоть зафиксирован.',
      work: 'Удерживайте пальцы закрытыми против резины, не давая им распахнуться (containment).',
      holdWork: 'Удерживайте пальцы закрытыми против резины, не давая им распахнуться.',
      lock: 'В удержании — фиксация пальцев без раскрытия.',
      ret: 'Плавно отпустите резину и верните пальцы в исходное положение.',
      cues: ['Пальцы не распахиваются', 'Резина натянута ровно', 'Кисть и локоть на опоре'],
      mistakes: ['Пальцы раскрываются', 'Помощь кистью и плечом', 'Рывок резиной'],
      watch: ['Containment: пальцы не распахиваются', 'Натяжение резины на пальцах', 'Кисть на опоре неподвижна'],
      safety: 'Пальцы и лучезапястный сустав: мягкая резина, без рывка и боли.',
    },
    en: {
      movement: 'Rising · finger containment (hold)',
      muscles: ['Finger extensors', 'Finger stabilizers', 'Grip'],
      start: 'The band opens the fingers, wrist on support, elbow fixed.',
      work: 'Hold the fingers closed against the band without letting them open (containment).',
      holdWork: 'Hold the fingers closed against the band without letting them open.',
      lock: 'In the hold — a finger lock without opening.',
      ret: 'Release the band smoothly and return the fingers to the start.',
      cues: ['Fingers do not spread open', 'Band tension is even', 'Wrist and elbow on support'],
      mistakes: ['Fingers opening', 'Help from the hand and shoulder', 'Jerking the band'],
      watch: ['Containment: fingers do not open', 'Band tension on the fingers', 'Wrist still on support'],
      safety: 'Fingers and wrist: a light band, no jerking and no pain.',
    },
  },
  shoulder_face_pull_band: {
    ru: {
      movement: 'Face pull · задняя дельта и ротаторы',
      muscles: ['Задняя дельта', 'Ротаторная манжета плеча', 'Мышцы лопаток'],
      start: 'Резина закреплена на уровне лица, кисти держат концы, корпус устойчив.',
      work: 'Тяните резину к подбородку, разводя кисти и сводя лопатки; корпус не раскачивается.',
      lock: 'В конечной точке сведите лопатки и задержите кисти у лица.',
      ret: 'Возвращайте руки вперёд медленно, сохраняя натяжение резины.',
      cues: ['Лопатки сведены', 'Кисти расходятся у лица', 'Лёгкий высокоповторный объём'],
      mistakes: ['Раскачка корпусом', 'Слишком тяжёлая резина', 'Плечи поднимаются к ушам'],
      watch: ['Лопатки сведены, плечи опущены', 'Кисти расходятся у лица', 'Корпус без раскачки'],
      safety: 'Плечевой пояс: лёгкая резина и высокое число повторов, без рывка и боли.',
    },
    en: {
      movement: 'Face pull · rear delt and rotators',
      muscles: ['Rear delt', 'Rotator cuff', 'Scapular muscles'],
      start: 'Band anchored at face height, hands hold the ends, torso stable.',
      work: 'Pull the band toward the chin while spreading the wrists and squeezing the shoulder blades; torso stays still.',
      lock: 'At the end point, squeeze the shoulder blades and hold the hands by the face.',
      ret: 'Return the hands forward slowly while keeping band tension.',
      cues: ['Shoulder blades squeezed', 'Hands spread by the face', 'Light high-rep volume'],
      mistakes: ['Swinging the torso', 'Band too heavy', 'Shoulders rising to the ears'],
      watch: ['Shoulder blades squeezed, shoulders down', 'Hands spread by the face', 'Torso without swinging'],
      safety: 'Shoulder girdle: light band and high reps, no jerking and no pain.',
    },
  },
  lever_top: {
    ru: {
      movement: 'Levertop · статическое удержание рычага',
      muscles: ['Пронаторы предплечья', 'Супинаторы предплечья', 'Стабилизаторы кисти'],
      start: 'Возьмите рычаг за рукоять, локоть на опоре, кисть в нейтральном положении, рычаг горизонтально.',
      work: 'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении, плечо не помогает.',
      holdWork:
        'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении.',
      lock: 'Держите линию рычага ровно, без качания и провала кисти.',
      ret: 'Плавно опустите рычаг на опору, не роняя его.',
      cues: ['Рычаг горизонтально', 'Плечо не помогает', 'Кисть не проваливается'],
      mistakes: ['Рычаг опускается до вертикали', 'Нет фиксации кисти', 'Слишком тяжёлый рычаг'],
      watch: ['Горизонталь рычага', 'Кисть и предплечье в статике', 'Плечо и корпус не помогают'],
      safety: 'Статическая нагрузка на предплечье: умеренный рычаг, без рывка и боли в локте.',
    },
    en: {
      movement: 'Levertop · static lever hold',
      muscles: ['Forearm pronators', 'Forearm supinators', 'Wrist stabilizers'],
      start: 'Grip the lever handle, elbow on support, wrist neutral, lever horizontal.',
      work: 'Hold the lever horizontal without letting it drop; wrist and forearm stay under static tension, the shoulder does not help.',
      holdWork: 'Hold the lever horizontal without letting it drop; wrist and forearm stay under static tension.',
      lock: 'Keep the lever line steady without swaying or wrist collapse.',
      ret: 'Lower the lever onto the support smoothly without dropping it.',
      cues: ['Lever horizontal', 'Shoulder does not help', 'Wrist does not collapse'],
      mistakes: ['Lever dropping toward vertical', 'No wrist lock', 'Lever too heavy'],
      watch: ['Lever horizontal line', 'Wrist and forearm under static load', 'Shoulder and torso do not help'],
      safety: 'Static forearm load: moderate lever, no jerking and no elbow pain.',
    },
  },
  sledge_choke: {
    ru: {
      movement: 'Sledge Choke · удержание кувалды горизонтально',
      muscles: ['Пронаторы предплечья', 'Стабилизаторы кисти', 'Хват'],
      start: 'Возьмите кувалду за конец рукояти, локоть на опоре, кисть в пронированном положении.',
      work: 'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься; пронаторы работают статически.',
      holdWork: 'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься.',
      lock: 'Держите горизонталь без качания и проворота кисти.',
      ret: 'Плавно опустите кувалду на опору.',
      cues: ['Хват у конца рукояти', 'Горизонталь без качания', 'Локоть на опоре'],
      mistakes: ['Кувалда заваливается', 'Помощь плечом', 'Слишком тяжёлая кувалда'],
      watch: ['Горизонталь кувалды', 'Хват у конца рукояти', 'Кисть не проворачивается'],
      safety: 'Рычаг давит на кисть и локоть: умеренный вес и без рывка.',
    },
    en: {
      movement: 'Sledge Choke · horizontal sledgehammer hold',
      muscles: ['Forearm pronators', 'Wrist stabilizers', 'Grip'],
      start: 'Grip the sledgehammer at the end of the handle, elbow on support, wrist pronated.',
      work: 'Hold the sledgehammer horizontal with the end grip without letting it drop; the pronators work statically.',
      holdWork: 'Hold the sledgehammer horizontal with the end grip without letting it drop.',
      lock: 'Keep the horizontal line steady without swaying or wrist rolling.',
      ret: 'Lower the sledgehammer onto the support smoothly.',
      cues: ['Grip at the end of the handle', 'Horizontal line without swaying', 'Elbow on support'],
      mistakes: ['The sledgehammer dropping', 'Shoulder helping', 'Sledgehammer too heavy'],
      watch: ['Sledgehammer horizontal line', 'End-of-handle grip', 'The wrist does not roll'],
      safety: 'The lever loads the wrist and elbow: moderate weight and no jerking.',
    },
  },
  scott_hook_curl: {
    ru: {
      movement: 'Хук-сгибание · супинация + сгибатель локтя',
      muscles: ['Супинаторы предплечья', 'Двуглавая мышца плеча', 'Плечевая мышца'],
      start: 'Локоть на скамье Скотта, хват супинированный, предплечье на подушке.',
      work: 'Сгибайте локоть супинированным хватом к плечу, как в hook на столе; плечо не поднимается.',
      lock: 'В верхней точке — супинация и пиковое сокращение без отрыва локтя.',
      ret: 'Разгибайте локоть медленно, сохраняя супинацию.',
      cues: ['Супинированный хват', 'Локоть на подушке', 'Без читинга плечом'],
      mistakes: ['Оторванный локоть', 'Читинг плечом', 'Неполная амплитуда'],
      watch: ['Супинация кисти на подъёме', 'Локоть на скамье Скотта', 'Плечо не поднимается'],
      safety: 'Локоть на подушке: без рывка и без читинга, умеренный вес.',
    },
    en: {
      movement: 'Hook curl · supination + elbow flexor',
      muscles: ['Forearm supinators', 'Biceps brachii', 'Brachialis'],
      start: 'Elbow on the Scott bench, supinated grip, forearm on the pad.',
      work: 'Curl the elbow with a supinated grip toward the shoulder, as in a table hook; the shoulder stays down.',
      lock: 'At the top — supination and peak contraction without lifting the elbow.',
      ret: 'Extend the elbow slowly while keeping supination.',
      cues: ['Supinated grip', 'Elbow on the pad', 'No shoulder cheating'],
      mistakes: ['Elbow lifting', 'Shoulder cheating', 'Partial range'],
      watch: ['Wrist supination on the lift', 'Elbow on the Scott bench', 'Shoulder stays down'],
      safety: 'Elbow on the pad: no jerking and no cheating, moderate weight.',
    },
  },
  silver_bullet_hold: {
    ru: {
      movement: 'Silver Bullet · удержание патрона',
      muscles: ['Сгибатели пальцев (дробление)', 'Сгибатели большого пальца', 'Хват'],
      start: 'Зажмите ручки эспандера, патрон Silver Bullet удерживайте пальцами в сжатом эспандере.',
      work: 'Сжимайте ручки эспандера с патроном Silver Bullet и удерживайте патрон, не давая ему выпасть.',
      holdWork: 'Сжимайте ручки эспандера с патроном Silver Bullet и удерживайте патрон, не давая ему выпасть.',
      lock: 'Держите патрон на весу заданное время, не разжимая ручки.',
      ret: 'Медленно разожмите эспандер и снимите патрон.',
      cues: ['Патрон зажат в эспандере', 'Ручки сомкнуты', 'Без рывка и проскальзывания'],
      mistakes: ['Патрон выпадает', 'Неполное сжатие ручек', 'Рывковое удержание'],
      watch: ['Патрон удерживается в эспандере', 'Ручки сомкнуты', 'Кисть и предплечье стабильны'],
      safety: 'Дробящее удержание: без частых максимумов и через боль; следите за кожей ладони.',
    },
    en: {
      movement: 'Silver Bullet · pin hold',
      muscles: ['Finger flexors (crush)', 'Thumb flexors', 'Grip'],
      start: 'Squeeze the gripper handles, holding the Silver Bullet pin with the fingers inside the closed gripper.',
      work: 'Squeeze the gripper handles with the Silver Bullet pin and hold the pin without letting it drop.',
      holdWork: 'Squeeze the gripper handles with the Silver Bullet pin and hold the pin without letting it drop.',
      lock: 'Hold the pin for the target time without opening the handles.',
      ret: 'Slowly open the gripper and remove the pin.',
      cues: ['Pin held inside the gripper', 'Handles closed', 'No jerking or slipping'],
      mistakes: ['The pin drops', 'Incomplete handle close', 'Jerky hold'],
      watch: ['Pin stays in the gripper', 'Handles closed', 'Wrist and forearm stable'],
      safety: 'Crush hold: no frequent maxima and no training through pain; watch palm skin.',
    },
  },
  wrist_ext_kettlebell_bottom_up: {
    ru: {
      movement: 'Удержание гири дном вверх · стабилизация кисти',
      muscles: ['Разгибатели запястья', 'Стабилизаторы кисти', 'Хват'],
      start: 'Возьмите гирю за ручку дном вверх, локоть согнут у корпуса, кисть в нейтральном положении.',
      work: 'Удерживайте гирю дном вверх, не давая ей наклониться; кисть и предплечье стабилизируют вертикаль.',
      holdWork: 'Удерживайте гирю дном вверх, не давая ей наклониться; кисть и предплечье стабилизируют вертикаль.',
      lock: 'Держите вертикаль без качания, плечо расслаблено.',
      ret: 'Плавно опустите гирю на опору.',
      cues: ['Гиря дном вверх', 'Кисть держит вертикаль', 'Плечо расслаблено'],
      mistakes: ['Гиря заваливается', 'Кисть прогибается', 'Слишком тяжёлая гиря'],
      watch: ['Вертикаль гири', 'Положение кисти и предплечья', 'Плечо не поднимается'],
      safety: 'Стабилизация кисти: умеренный вес гири, без рывка и боли в запястье.',
    },
    en: {
      movement: 'Bottom-up kettlebell hold · wrist stabilization',
      muscles: ['Wrist extensors', 'Wrist stabilizers', 'Grip'],
      start: 'Take the kettlebell by the handle bottom-up, elbow bent by the torso, wrist neutral.',
      work: 'Hold the kettlebell bottom-up without letting it tilt; the wrist and forearm stabilize the vertical.',
      holdWork: 'Hold the kettlebell bottom-up without letting it tilt; the wrist and forearm stabilize the vertical.',
      lock: 'Keep the vertical steady without swaying, shoulder relaxed.',
      ret: 'Lower the kettlebell onto the support smoothly.',
      cues: ['Kettlebell bottom-up', 'Wrist holds the vertical', 'Shoulder relaxed'],
      mistakes: ['The kettlebell tilts', 'The wrist bends back', 'Kettlebell too heavy'],
      watch: ['Kettlebell vertical line', 'Wrist and forearm position', 'Shoulder does not rise'],
      safety: 'Wrist stabilization: moderate kettlebell weight, no jerking and no wrist pain.',
    },
  },
  pronation_kettlebell_bottom_up: {
    ru: {
      movement: 'Пронация · гиря дном вверх',
      muscles: ['Пронаторы предплечья', 'Стабилизаторы кисти', 'Хват'],
      start: 'Возьмите гирю за ручку дном вверх, локоть у корпуса, кисть пронирована.',
      work: 'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться; локоть у корпуса.',
      holdWork: 'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться.',
      lock: 'Держите вертикаль без качания, корпус не помогает.',
      ret: 'Плавно опустите гирю на опору.',
      cues: ['Кисть пронирована', 'Гиря дном вверх', 'Локоть у корпуса'],
      mistakes: ['Кисть разворачивается', 'Гиря заваливается', 'Помощь корпусом'],
      watch: ['Пронация кисти', 'Вертикаль гири', 'Локоть у корпуса'],
      safety: 'Пронация под нагрузкой: умеренный вес гири и без рывка.',
    },
    en: {
      movement: 'Pronation · bottom-up kettlebell',
      muscles: ['Forearm pronators', 'Wrist stabilizers', 'Grip'],
      start: 'Take the kettlebell by the handle bottom-up, elbow by the torso, wrist pronated.',
      work: 'Hold the kettlebell bottom-up with a pronated wrist without letting it tilt; elbow stays by the torso.',
      holdWork: 'Hold the kettlebell bottom-up with a pronated wrist without letting it tilt.',
      lock: 'Keep the vertical steady without swaying, torso does not help.',
      ret: 'Lower the kettlebell onto the support smoothly.',
      cues: ['Wrist pronated', 'Kettlebell bottom-up', 'Elbow by the torso'],
      mistakes: ['The wrist rotates', 'The kettlebell tilts', 'Torso helping'],
      watch: ['Wrist pronation', 'Kettlebell vertical line', 'Elbow by the torso'],
      safety: 'Pronation under load: moderate kettlebell weight and no jerking.',
    },
  },
  farmer_walk_fat: {
    ru: {
      start: 'Возьмите гантели Fat Gripz хватом сверху без лямок, спина нейтральна, плечи над снарядом.',
      work: 'Идите с гантелями Fat Gripz 20–30 м, не раскрывая пальцы; корпус и спина жёсткие, шаг ровный.',
      holdWork: 'Удерживайте гантели Fat Gripz хватом сверху, пальцы не раскрываются, спина нейтральна.',
      lock: 'В конце отрезка — фиксация хвата без раскрытия пальцев и без наклона корпуса.',
    },
    en: {
      start:
        'Take the Fat Gripz dumbbells with an overhand grip and no straps, spine neutral, shoulders over the implements.',
      work: 'Walk 20–30 m with the Fat Gripz dumbbells without opening the fingers; torso and spine stay rigid, steps even.',
      holdWork: 'Hold the Fat Gripz dumbbells with an overhand grip, fingers do not open, spine neutral.',
      lock: 'At the end of the walk — a grip lock without opening the fingers or leaning the torso.',
    },
  },
  towel_pullup: {
    ru: {
      start: 'Возьмитесь за полотенце на перекладине хватом сверху, плечи активны, ноги не раскачиваются.',
      work: 'Подтягивайтесь на полотенце хватом сверху без лямок, не раскрывая пальцы; корпус без раскачки.',
      holdWork: 'Удерживайте хват на полотенце, пальцы не раскрываются, плечи активны.',
    },
    en: {
      start: 'Grip the towel over the bar with an overhand grip, shoulders active, legs do not swing.',
      work: 'Pull up on the towel with an overhand grip and no straps, without opening the fingers; torso without swinging.',
      holdWork: 'Hold the towel grip, fingers do not open, shoulders active.',
    },
  },
  bodyweight_dead_hang: {
    ru: {
      start: 'Повисните на полотенце, перекинутом через перекладину, хватом сверху; плечи активны, хват закрыт.',
      work: 'Удерживайте вис на полотенце, не раскрывая пальцы и не соскальзывая; плечи активны.',
      holdWork: 'Удерживайте хват на полотенце, пальцы не раскрываются, плечи активны.',
    },
    en: {
      start: 'Hang on the towel over the bar with an overhand grip; shoulders active, grip closed.',
      work: 'Hold the towel hang without opening the fingers or slipping; shoulders active.',
      holdWork: 'Hold the towel grip, fingers do not open, shoulders active.',
    },
  },
  towel_hang_one_arm: {
    ru: {
      start: 'Повисните на полотенце одной рукой, плечо активно, хват закрыт, корпус без раскачки.',
      work: 'Удерживайте вис на полотенце одной рукой, не раскрывая пальцы; плечо активно.',
      holdWork: 'Удерживайте хват на полотенце одной рукой, пальцы не раскрываются, плечо активно.',
    },
    en: {
      start: 'Hang on the towel with one arm, shoulder active, grip closed, torso without swinging.',
      work: 'Hold the one-arm towel hang without opening the fingers; shoulder active.',
      holdWork: 'Hold the one-arm towel grip, fingers do not open, shoulder active.',
    },
  },
  kettlebell_hold: {
    ru: {
      start: 'Возьмите гирю за ручку, плечо расслаблено, кисть обхватывает ручку.',
      work: 'Удерживайте гирю за ручку 30–60 с, не раскрывая пальцы; плечо расслаблено, корпус ровный.',
      holdWork: 'Удерживайте гирю за ручку, не раскрывая пальцы; плечо расслаблено.',
    },
    en: {
      start: 'Take the kettlebell by the handle, shoulder relaxed, hand wraps the handle.',
      work: 'Hold the kettlebell by the handle for 30–60 s without opening the fingers; shoulder relaxed, torso level.',
      holdWork: 'Hold the kettlebell by the handle without opening the fingers; shoulder relaxed.',
    },
  },
  pallof_press_cable: {
    ru: {
      work: 'Выжмите рукоять блока вперёд и удерживайте корпус квадратом, сопротивляясь развороту; руки прямые.',
      cues: ['Рукоять выжата вперёд', 'Корпус квадратом, без разворота', 'Руки прямые, дыхание ровное'],
      mistakes: ['Разворот корпуса', 'Сгибание рук', 'Раскачка и задержка дыхания'],
      watch: ['Рукоять выжата вперёд', 'Корпус квадратом, плечи не разворачиваются', 'Руки прямые, дыхание ровное'],
    },
    en: {
      work: 'Press the cable handle forward and keep the torso square, resisting rotation; arms straight.',
      cues: ['Handle pressed forward', 'Torso square, no rotation', 'Arms straight, steady breathing'],
      mistakes: ['Torso rotating', 'Bending the arms', 'Swinging and holding the breath'],
      watch: ['Handle pressed forward', 'Torso square, shoulders do not rotate', 'Arms straight, steady breathing'],
    },
  },
};

const CATALOG_BY_ID = new Map<string, Exercise>(ARM_EXERCISES.map((e) => [e.id, e] as const));

function uniq(list: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const s = String(raw ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function asSentence(text: string): string {
  const s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

function firstSentence(text: string): string {
  const s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  const m = s.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
}

function stripEndPunct(text: string): string {
  return String(text ?? '')
    .replace(/[.;:,]+$/g, '')
    .trim();
}

function capFirst(text: string): string {
  const s = String(text ?? '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Убирает случайные raw-токены (snake_case) и локализует to_little/to_thumb из why-слоя. */
function sanitize(text: unknown, locale: ArmLocale): string {
  let s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  if (locale === 'ru') {
    s = s.replace(/\bto_little\b/gi, 'к мизинцу').replace(/\bto_thumb\b/gi, 'к большому пальцу');
  } else {
    s = s.replace(/\bto_little\b/gi, 'toward the pinky').replace(/\bto_thumb\b/gi, 'toward the thumb');
  }
  s = s
    .replace(/\b[a-z][a-z0-9]*_[a-z0-9_]+\b/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s;
}

function normalizeLocale(locale?: ArmLocale): ArmLocale {
  return locale === 'en' ? 'en' : 'ru';
}

function equipmentLabel(ex: Exercise, locale: ArmLocale): string {
  const full = EQUIPMENT_FULL[ex.id]?.[locale];
  if (full) return full;
  const raw = String(ex.equipment || '').trim();
  const base = EQUIPMENT_BASE[raw]?.[locale];
  const specific = EQUIPMENT_SPECIFIC[ex.id]?.[locale];
  if (base && specific) return `${base} (${specific})`;
  if (specific) return specific;
  if (base) return base;
  return locale === 'en' ? 'implement' : 'снаряд';
}

function difficultyLabel(ex: Exercise, locale: ArmLocale): string {
  const raw = String(ex.difficulty || '').trim();
  return DIFFICULTY[raw]?.[locale] || (locale === 'en' ? 'intermediate' : 'средний');
}

function isHoldExercise(ex: Exercise): boolean {
  const id = String(ex.id || '').toLowerCase();
  const pause = Number(ex.pauseSeconds);
  if (Number.isFinite(pause) && pause >= 3) return true;
  return /(?:^|_)(?:iso|hold)(?:_|$)|bottom_up|hook_wrist_lock|toproll_rising_lock|lever_top|sledge_choke/.test(id);
}

interface GuideContext {
  ex: Exercise;
  loc: ArmLocale;
  en: boolean;
  id: string;
  name: string;
  target: string;
  copy: GroupCopy;
  why: ReturnType<typeof armExerciseWhy>;
  technique: string;
  equipment: string;
  movement: string;
  difficulty: string;
  hold: boolean;
  pause: number;
  peak: boolean;
  stretch: boolean;
}

function buildSummary(ctx: GuideContext): string {
  const { en, name, copy, why, technique, equipment, movement, target } = ctx;
  const what =
    firstSentence(sanitize(why?.what, ctx.loc)) || (en ? `Strength for ${target}` : `Сила на зону «${target}»`);
  const purpose =
    firstSentence(sanitize(why?.why, ctx.loc)) ||
    (en ? `Supporting the armwrestling and armlifting pattern of ${name}` : `Поддержка армрестлинг-паттерна «${name}»`);
  const tech = stripEndPunct(firstSentence(technique));
  if (en) {
    return `"${name}" develops: ${asSentence(what)} In armwrestling and armlifting: ${asSentence(purpose)} Vector — ${movement.toLowerCase()}; implement — ${equipment}; technique: ${tech}.`;
  }
  return `«${name}» развивает: ${asSentence(what)} В армрестлинге и армлифтинге: ${asSentence(purpose)} Вектор — ${movement.toLowerCase()}; снаряд — ${equipment}; техника: ${tech}.`;
}

function buildSetup(ctx: GuideContext): string {
  const { en, copy, technique, equipment } = ctx;
  const tech = asSentence(technique);
  return en ? `${tech} ${copy.setup} Implement: ${equipment}.` : `${tech} ${copy.setup} Снаряд: ${equipment}.`;
}

function buildSteps(ctx: GuideContext): string[] {
  const { en, name, copy, technique, equipment, target, hold, pause, peak, stretch } = ctx;
  const tech = stripEndPunct(firstSentence(technique));
  const work = hold ? copy.holdWork || copy.work : copy.work;

  const step1 = en ? `Setup for "${name}": ${tech}. ${copy.setup}` : `Подготовка «${name}»: ${tech}. ${copy.setup}`;
  const step2 = en
    ? `Start: ${copy.start} Implement — ${equipment}.`
    : `Старт: ${copy.start} Инвентарь — ${equipment}.`;
  const step3 = en
    ? `${hold ? 'Working phase (hold)' : 'Working phase'} of "${name}": ${work} Target — ${target}.`
    : `${hold ? 'Рабочая фаза (удержание)' : 'Рабочая фаза'} «${name}»: ${work} Цель — ${target}.`;

  const accents: string[] = [];
  if (pause > 0) {
    accents.push(
      en
        ? hold
          ? `Catalog field: pause ${pause} s (reference, not a norm); hold time follows the technique above.`
          : `Pause at the target point — ${pause} s (catalog reference, not a norm).`
        : hold
          ? `Поле каталога: пауза ${pause} с (ориентир, не норматив); время удержания — по технике выше.`
          : `Пауза в целевой точке — ${pause} с (ориентир каталога, не норматив).`,
    );
  }
  if (peak) {
    accents.push(en ? 'Emphasis on the peak contraction.' : 'Акцент на пиковом сокращении.');
  }
  if (stretch) {
    accents.push(en ? 'Stretched phase — under control.' : 'Растянутая фаза — под контролем.');
  }
  if (accents.length === 0) {
    accents.push(en ? 'Brief lock without relaxing.' : 'Короткая фиксация без расслабления.');
  }
  const step4 = en
    ? `Lock of "${name}": ${copy.lock} ${accents.join(' ')}`
    : `Фиксация «${name}»: ${copy.lock} ${accents.join(' ')}`;

  const step5 = hold
    ? en
      ? `Return: ease out of the "${name}" hold without dropping the implement and return to the starting position.`
      : `Возврат: плавно выйдите из удержания «${name}», не роняя снаряд, и вернитесь в исходное положение.`
    : en
      ? `Return: ${copy.ret} Start the next rep of "${name}" from the same starting point.`
      : `Возврат: ${copy.ret} Следующий повтор «${name}» начинайте из той же исходной точки.`;
  return [step1, step2, step3, step4, step5];
}

function buildBreathing(ctx: GuideContext): string {
  const { en, name, hold } = ctx;
  if (en) {
    return hold
      ? `Keep breathing steady without straining or holding your breath: inhale on relaxation, exhale on effort in the "${name}" hold.`
      : `Inhale on the setup or lowering phase, exhale on the working phase of "${name}"; do not hold your breath on a rep.`;
  }
  return hold
    ? `Дыхание ровное, без натуживания и задержки: вдох на расслаблении, выдох на усилии в удержании «${name}».`
    : `Вдох на подготовке или опускании, выдох на рабочей фазе «${name}»; не задерживать дыхание на повторе.`;
}

function buildTempo(ctx: GuideContext): string {
  const { en, name, why, pause, peak, stretch } = ctx;
  const ref = sanitize(why?.tempo, ctx.loc) || (en ? 'no pause' : 'без паузы');
  const parts: string[] = [];
  if (pause > 0) parts.push(en ? `pause ${pause} s at the target point` : `пауза ${pause} с в целевой точке`);
  if (peak) parts.push(en ? 'peak contraction' : 'пиковое сокращение');
  if (stretch) parts.push(en ? 'stretched phase under control' : 'растянутая фаза под контролем');
  const flags = parts.length > 0 ? parts.join(' · ') : en ? 'no pronounced emphasis' : 'без выраженных акцентов';
  if (en) {
    return `Tempo of "${name}": ${flags}. Catalog reference: ${ref}; no jerking.`;
  }
  return `Темп «${name}»: ${flags}. Ориентир каталога: ${ref}; без рывка.`;
}

function buildRest(ctx: GuideContext): string {
  const { en, name, ex } = ctx;
  const fatigueRaw = Number(ex.fatigueCost);
  const fatigue = Number.isFinite(fatigueRaw) && fatigueRaw > 0 ? fatigueRaw : 0;
  const sg = String(ex.substitutionGroup || '');
  const heavySideOrGrip = sg === 'side_press' || sg.startsWith('grip_');
  let rangeRu = '60–90 с';
  let rangeEn = '60–90 s';
  if (heavySideOrGrip && fatigue >= 7) {
    rangeRu = '120–180 с';
    rangeEn = '120–180 s';
  } else if (fatigue >= 7) {
    rangeRu = '90–120 с';
    rangeEn = '90–120 s';
  } else if (fatigue >= 5) {
    rangeRu = '60–90 с';
    rangeEn = '60–90 s';
  } else if (fatigue >= 3) {
    rangeRu = '45–60 с';
    rangeEn = '45–60 s';
  } else if (fatigue > 0) {
    rangeRu = '30–45 с';
    rangeEn = '30–45 s';
  }
  return en
    ? `Rest between sets of "${name}": ${rangeEn} (exercise-fatigue heuristic, not a norm).`
    : `Отдых между подходами «${name}»: ${rangeRu} (эвристика по усталости упражнения, не норматив).`;
}

function buildCues(ctx: GuideContext): string[] {
  const { en, name, why, copy } = ctx;
  const whyCues = (why?.cues || [])
    .map((c) => sanitize(c, ctx.loc))
    .filter((c) => c.length > 0 && !/\b[a-z][a-z0-9]*_[a-z0-9_]+\b/.test(c));
  const out = uniq([
    ...whyCues.slice(0, 2).map((c) => capFirst(c)),
    ...copy.cues.map((c) => capFirst(sanitize(c, ctx.loc))),
  ]).slice(0, 5);
  if (out.length < 3) {
    out.push(en ? `Control the "${name}" range without jerking` : `Контролируйте амплитуду «${name}» без рывка`);
  }
  if (out.length < 3) {
    out.push(en ? `Keep the "${name}" technique clean` : `Держите технику «${name}» чистой`);
  }
  return uniq(out).slice(0, 5);
}

function buildMistakes(ctx: GuideContext): string[] {
  const { en, copy, why } = ctx;
  const raw = sanitize(why?.mistakes, ctx.loc);
  const parts = raw
    .split(/;\s*|,\s*/)
    .map((s) => capFirst(s.replace(/[.;]+$/g, '').trim()))
    .filter((s) => s.length > 0);
  const groupMistake = copy.mistakes.map((m) => capFirst(sanitize(m, ctx.loc))).filter(Boolean);
  const out: string[] = [];
  const add = (item: string) => {
    const s = item.trim();
    if (!s) return;
    const low = s.toLowerCase();
    if (
      out.some((x) => {
        const xl = x.toLowerCase();
        return xl === low || xl.includes(low) || low.includes(xl);
      })
    )
      return;
    out.push(s);
  };
  parts.slice(0, 3).forEach(add);
  for (const m of groupMistake) {
    if (out.length >= 4) break;
    add(m);
  }
  if (out.length < 2)
    add(en ? 'Jerky work and loss of technique control' : 'Работа на рывке и потеря контроля техники');
  if (out.length < 2) add(en ? 'Chasing weight instead of clean technique' : 'Погоня за весом в ущерб чистой технике');
  return out.slice(0, 4);
}

function buildSafety(ctx: GuideContext): string[] {
  const { en, name, copy, ex } = ctx;
  const out: string[] = [];
  out.push(en ? `"${name}": ${copy.safety}` : `«${name}»: ${copy.safety}`);
  const joint = String(ex.jointStress || '').toLowerCase();
  const difficulty = String(ex.difficulty || '').toLowerCase();
  if (joint === 'high') {
    out.push(
      en
        ? `High joint load in "${name}": moderate progression (about ≤10% per week per catalog practice) and RIR no lower than 2, no jerking.`
        : `Высокая нагрузка на сустав в «${name}»: умеренная прогрессия (около ≤10% в неделю по практике каталога) и RIR не ниже 2, без рывка.`,
    );
  } else if (difficulty === 'advanced') {
    out.push(
      en
        ? `Advanced level: first master a lighter preparatory version of "${name}".`
        : `Продвинутый уровень: сначала освойте облегчённый подготовительный вариант «${name}».`,
    );
  }
  out.push(
    en
      ? `No sharp pain or numbness: if sharp or persistent pain appears in the elbow, wrist or shoulder, stop "${name}" and consult a doctor.`
      : `Без резкой боли и онемения: при острой или стойкой боли в локте, кисти или плече — остановить «${name}» и обратиться к врачу.`,
  );
  out.push(
    en
      ? 'Juniors and teenagers — only under coach or adult supervision.'
      : 'Юниоры и подростки — только под наблюдением тренера или взрослого.',
  );
  return uniq(out).slice(0, 4);
}

function localizedExerciseName(id: string, locale: ArmLocale): string {
  const en = ARM_EXERCISES_EN[id];
  if (locale === 'en') return en?.name || '';
  return CATALOG_BY_ID.get(id)?.name || '';
}

function buildAlternatives(ctx: GuideContext): string[] {
  const { ex, loc, id } = ctx;
  const sg = String(ex.substitutionGroup || '');
  const mp = String(ex.movementPattern || '');
  const seen = new Set<string>([id]);
  const ids: string[] = [];
  const push = (candidateId: string) => {
    const candidate = CATALOG_BY_ID.get(candidateId);
    if (!candidate || seen.has(candidateId)) return;
    if (ids.length >= 5) return;
    seen.add(candidateId);
    ids.push(candidateId);
  };
  for (const raw of ex.canReplace || []) push(String(raw));
  for (const candidate of ARM_EXERCISES) {
    if (candidate.substitutionGroup === sg) push(candidate.id);
  }
  for (const related of RELATED_GROUPS[sg] || []) {
    for (const candidate of ARM_EXERCISES) {
      if (candidate.substitutionGroup === related) push(candidate.id);
      if (ids.length >= 5) break;
    }
    if (ids.length >= 5) break;
  }
  for (const candidate of ARM_EXERCISES) {
    if (candidate.movementPattern === mp) push(candidate.id);
    if (ids.length >= 5) break;
  }
  for (const candidate of ARM_EXERCISES) {
    if (candidate.equipment === ex.equipment) push(candidate.id);
    if (ids.length >= 5) break;
  }
  const names = uniq(ids.map((altId) => localizedExerciseName(altId, loc)).filter(Boolean));
  return names.slice(0, 5);
}

function buildProgression(ctx: GuideContext): string {
  const { en, name, copy, why } = ctx;
  const base =
    sanitize(why?.progression, ctx.loc) ||
    (en
      ? 'Increase the weight when all sets at the top of the rep range with RIR 1–2 are completed for two sessions in a row.'
      : 'Повышайте вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.');
  return en
    ? `Progression for "${name}": ${asSentence(base)} ${copy.progression}`
    : `Прогрессия «${name}»: ${asSentence(base)} ${copy.progression}`;
}

function buildRegression(ctx: GuideContext): string {
  const { en, name, copy } = ctx;
  return en
    ? `Regression for "${name}": ${asSentence(copy.regression)}`
    : `Регрессия «${name}»: ${asSentence(copy.regression)}`;
}

function buildEvidence(ctx: GuideContext): string {
  const { en, why } = ctx;
  const hasCitation = /PMID|doi/i.test(String(why?.source || ''));
  if (en) {
    return hasCitation
      ? 'practice with PMID/DOI + ARM catalog (not a medical norm)'
      : 'project method and ARM catalog practice (heuristic, not a medical norm)';
  }
  return hasCitation
    ? 'практика с PMID/DOI + каталог ARM (не медицинская норма)'
    : 'методика проекта и практика каталога ARM (эвристика, не медицинская норма)';
}

function buildSources(ctx: GuideContext): string[] {
  const { en, why } = ctx;
  const whySource = sanitize(why?.source, ctx.loc);
  const qualitySource = en
    ? 'ARM catalog + practice/heuristic (not a medical norm)'
    : 'каталог ARM + практика/эвристика (не медицинская норма)';
  return uniq([whySource, qualitySource].filter(Boolean));
}

/**
 * Подписи лицензированного демо: TalkToFit и Brick — 3D-анимация, namnq — видео-демонстрация.
 * 3D-признак берётся из общего `isArm3dDemoKind`, чтобы гайд и UI не расходились.
 */
export function armLicensedDemoLabels(kind: string): { demoRu: string; demoEn: string } {
  const is3d = isArm3dDemoKind(kind);
  return {
    demoRu: is3d ? '3D-анимация упражнения' : 'Видео-демонстрация',
    demoEn: is3d ? '3D exercise animation' : 'Video demonstration',
  };
}

function buildVideo(ctx: GuideContext, steps: string[], cues: string[], copy: GroupCopy): ArmExerciseGuideVideo {
  const { en, id, name, target, technique, equipment } = ctx;
  const licensedKind = LICENSED_DEMO[id];
  const kind: ArmVideoKind = licensedKind ? 'licensed' : 'tech_animation';
  const chapterLabels = en
    ? ['Starting position', 'Working phase', 'Lock / peak', 'Return']
    : ['Исходное положение', 'Рабочая фаза', 'Фиксация / пик', 'Возврат'];
  const chapterTexts = [steps[0], steps[2], steps[3], steps[4]];
  const chapters = chapterLabels.map((label, i) => ({ label, text: chapterTexts[i] }));

  const watchBase = uniq(copy.watch.map((w) => sanitize(w, ctx.loc)).filter(Boolean));
  const whatToWatch = uniq(
    en
      ? [`"${name}" vector: ${watchBase[0] || 'control the movement'}`.trim(), ...watchBase.slice(1, 3)]
      : [`Вектор «${name}»: ${watchBase[0] || 'контроль движения'}`.trim(), ...watchBase.slice(1, 3)],
  ).slice(0, 4);

  if (licensedKind) {
    const { demoRu, demoEn } = armLicensedDemoLabels(licensedKind);
    const watchText = watchBase.slice(0, 2).join('; ');
    const title = en ? `${demoEn}: "${name}"` : `${demoRu}: «${name}»`;
    const description = en
      ? `${demoEn} shows the movement of "${name}" for ${target} with the implement: ${equipment}. Watch the key points: ${watchText}. This clip demonstrates the general movement pattern, not individual range of motion.`
      : `${demoRu} показывает движение «${name}» на зону «${target}» со снарядом: ${equipment}. Смотрите на ключевые точки: ${watchText}. Ролик демонстрирует общую схему движения, а не индивидуальную амплитуду.`;
    const disclaimer = en
      ? 'Movement demonstration: not individual coaching or medical advice.'
      : 'Демонстрация движения: это не индивидуальная техника и не медицинская рекомендация.';
    return { kind, title, description, chapters, whatToWatch, disclaimer };
  }

  const cueShort =
    stripEndPunct(firstSentence(cues[0] || copy.cues[0] || '')) ||
    (en ? 'controlled technique' : 'контролируемая техника');
  const techShort = stripEndPunct(firstSentence(technique));
  const title = en ? `Technical animation scheme: "${name}"` : `Техническая анимация-схема: «${name}»`;
  const description = en
    ? `Local technical animation scheme (640×640, 24 fps, 3.0 s) for "${name}" (${target}), implement: ${equipment}. The frame shows the phases "Start → Movement → Lock", a direction arrow, a joint-angle arc in degrees, the implement caption, the RU/EN exercise name and the key cue "${cueShort}". It illustrates the movement vector and working range (${techShort}); this is a scheme, not video footage and not a norm.`
    : `Локальная техническая анимация-схема (640×640, 24 fps, 3.0 с) для упражнения «${name}» (${target}), снаряд: ${equipment}. В кадре — фазы «Исходное → Движение → Фиксация», стрелка направления, дуга угла сустава с градусами, подпись снаряда, RU/EN-имя и ключевая подсказка «${cueShort}». Схема показывает вектор и рабочую амплитуду (${techShort}); это не видео-съёмка и не норматив.`;
  const disclaimer = en
    ? 'Technical animation scheme: this is not video footage and not a norm; it shows movement direction and joint angle, not individual coaching or medical advice.'
    : 'Техническая анимация-схема: это не видео-съёмка и не норматив; показаны направление движения и угол сустава, а не индивидуальная техника и не медицинская рекомендация.';
  return { kind, title, description, chapters, whatToWatch, disclaimer };
}

function buildGuide(ex: Exercise, locale: ArmLocale): ArmExerciseGuide {
  const loc = normalizeLocale(locale);
  const en = loc === 'en';
  const id = ex.id;
  const name = armExerciseName(id, loc) || localizedExerciseName(id, loc) || id;
  const target = armExerciseTargetMuscle(id, loc) || (en ? 'ARM zone' : 'зона ARM');
  const groupKey = String(ex.substitutionGroup || '');
  const baseGroup = GROUP_COPY[groupKey] || GROUP_COPY.grip_support;
  const patch = EXERCISE_COPY_OVERRIDES[id]?.[loc] || {};
  const copy: GroupCopy = { ...baseGroup[loc], ...patch };
  const why = armExerciseWhy(id, loc);
  const enFields = ARM_EXERCISES_EN[id];
  const techniqueRaw = en ? enFields?.technique || ex.technique : ex.technique;
  const technique =
    sanitize(techniqueRaw, loc) ||
    (en
      ? `Controlled technique for "${name}" targeting ${target}.`
      : `Контролируемая техника «${name}» на зону «${target}».`);
  const equipment = equipmentLabel(ex, loc);
  const movement = sanitize(copy.movement, loc) || (en ? 'controlled vector' : 'контролируемый вектор');
  const difficulty = difficultyLabel(ex, loc);
  const pauseRaw = Number(ex.pauseSeconds);
  const pause = Number.isFinite(pauseRaw) && pauseRaw > 0 ? pauseRaw : 0;
  const ctx: GuideContext = {
    ex,
    loc,
    en,
    id,
    name,
    target: sanitize(target, loc),
    copy,
    why,
    technique,
    equipment,
    movement,
    difficulty,
    hold: isHoldExercise(ex),
    pause,
    peak: ex.peakContraction === true,
    stretch: ex.stretchPhase === true,
  };

  const targetMuscles = uniq([ctx.target, ...copy.muscles.map((m) => sanitize(m, loc))]).slice(0, 5);
  const summary = buildSummary(ctx);
  const setup = buildSetup(ctx);
  const executionSteps = buildSteps(ctx);
  const breathing = buildBreathing(ctx);
  const tempo = buildTempo(ctx);
  const rest = buildRest(ctx);
  const cues = buildCues(ctx);
  const mistakes = buildMistakes(ctx);
  const safety = buildSafety(ctx);
  const alternatives = buildAlternatives(ctx);
  const progression = buildProgression(ctx);
  const regression = buildRegression(ctx);
  const evidence = buildEvidence(ctx);
  const sources = buildSources(ctx);
  const video = buildVideo(ctx, executionSteps, cues, copy);

  return {
    id,
    name,
    summary,
    targetMuscles,
    equipmentLabel: equipment,
    difficultyLabel: difficulty,
    movementLabel: movement,
    setup,
    executionSteps,
    breathing,
    tempo,
    rest,
    cues,
    mistakes,
    safety,
    alternatives,
    progression,
    regression,
    evidence,
    sources,
    video,
  };
}

const GUIDE_CACHE: Record<ArmLocale, Record<string, ArmExerciseGuide>> = { ru: {}, en: {} };

/** Полный гайд по id; null — если id неизвестен или пустой. Локаль по умолчанию — RU. */
export function armExerciseGuide(id: string, locale?: ArmLocale): ArmExerciseGuide | null {
  if (typeof id !== 'string' || !id) return null;
  const cat = CATALOG_BY_ID.get(id);
  if (!cat) return null;
  const loc = normalizeLocale(locale);
  const cache = GUIDE_CACHE[loc];
  if (!cache[id]) cache[id] = buildGuide(cat, loc);
  return cache[id];
}

/** Все id, для которых есть гайд (167 упражнений каталога ARM). */
export function armExerciseGuideIds(): string[] {
  return ARM_EXERCISES.map((ex) => ex.id);
}
