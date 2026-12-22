/**
 * strength-sport-exercise-instructions.engine.ts — пошаговая техника, cue, ошибки,
 * инвентарь, альтернативы и профиль техники (stretch/peak/mmc/tempo/order/progression)
 * для упражнений ТА/стронга (паритет с BB-Auto: у ББ есть bb-exercise-instructions.engine.ts,
 * у нас — карточка техники).
 *
 * Источники — только существующие методические записи репозитория:
 *  - SS_EX_META / SS_TECHNIQUE (strength-sport-pool.engine.ts);
 *  - exercise-why (what/why/technique/mistakes/order/progression, strength-sport-exercise-why.ts);
 *  - CUE_LIBRARY / listCuesForLift (strength-sport-cue-library.engine.ts);
 *  - SS-алиасы к Exercise Lab (strength-sport-lab-map.ts → EXERCISE_BIOMECHANICS_DB/TARGET_MUSCLE_DB);
 *  - альтернативы с причинами/приоритетом — suggestExerciseAlternatives
 *    (strength-sport-exercise-replace.engine.ts).
 * Профиль stretch/peak/mmc/tempo строится по паттерну + точечные overrides для ключевых
 * лифтов/ивентов.
 *
 * Новых PMID/исследований здесь нет: уровень — экспертное/методическое правило
 * (РКИ по технике в соревновательной ТА нет). Чистый движок, без UI/storage.
 */
import { SS_EX_META, SS_TECHNIQUE, getExerciseMeta, isStrong } from './strength-sport-pool.engine';
import { exerciseWhy, exerciseWhyIds, type ExerciseWhy } from './strength-sport-exercise-why';
import { listCuesForLift, type CueEntry, type CueLift } from './strength-sport-cue-library.engine';
import { evidenceTagText, type StrengthSportEvidenceTag } from './strength-sport-evidence';
import { getExerciseBio, hasExerciseBioEntry } from '../../data/exercise-biomechanics-db';
import { getMappedBioId } from '../../data/exercise-id-mapping';
import { getTargetMuscleForExercise, TARGET_MUSCLE_DB } from '../../data/target-muscle-db';
import { SS_BIO_ALIAS, SS_TARGET_MUSCLE_ALIAS } from './strength-sport-lab-map';
import { suggestExerciseAlternatives, type ExerciseAlternative } from './strength-sport-exercise-replace.engine';

export interface SSExerciseBiomech {
  category?: string;
  difficulty?: number;
  cnsDemand?: number;
  riskProfile?: string;
  jointStress?: {
    knee?: number;
    hip?: number;
    spine?: number;
    shoulder?: number;
    elbow?: number;
    ankle?: number;
  };
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  stabilizers?: string[];
  romRequirements?: Record<string, number>;
  techniqueCues?: string[];
  substitutions?: string[];
}

export interface SSExerciseTargetMuscle {
  nameRu?: string;
  group?: string;
  mmc?: string;
  techniqueCues?: string[];
  commonMistakes?: string[];
}

export interface SSInstructionOptions {
  restSeconds?: number;
  tempo?: string;
}

export interface SSExerciseInstruction {
  exerciseId: string;
  name: string;
  pattern: string;
  group: string;
  /** Пошаговая техника (≥2 шагов для известных id). */
  steps: string[];
  /** Короткие cue на выполнение (≥1). */
  cues: string[];
  /** Типичные ошибки (≥1). */
  mistakes: string[];
  /** Общий инвентарь по паттерну/группе (без выдуманных характеристик). */
  equipment: string[];
  /** Названия других id того же паттерна/группы из SS_EX_META. */
  alternatives: string[];
  /**
   * Те же альтернативы с причинами/приоритетом (suggestExerciseAlternatives):
   * порядок совпадает с `alternatives`; у generic — пустой массив.
   */
  alternativeDetails?: ExerciseAlternative[];
  /** Общие «проверьте с тренером»/техника-ориентир. */
  safety?: string[];
  /** Что подготовить/растянуть перед движением (методический ориентир). */
  stretch: string;
  /** Ключевое положение/пик движения. */
  peak: string;
  /** Фокус ощущения (mind-muscle cue); ориентир, не диагноз. */
  mmc: string;
  /** Где тормозить/контролировать фазу (темп) — методический guidance профиля; темп плана — в planTempo. */
  tempo: string;
  /** Место в сессии/порядок по семейству (из exercise-why). */
  order: string;
  /** Логика прогрессии по семейству/паттерну (из exercise-why). */
  progression: string;
  /** Биомеханика из справочника приложения (EXERCISE_BIOMECHANICS_DB через EXERCISE_ID_MAP); null — нет записи. */
  biomech?: SSExerciseBiomech | null;
  /** Целевая мышца из справочника приложения (TARGET_MUSCLE_DB); null — нет записи. */
  targetMuscle?: SSExerciseTargetMuscle | null;
  /** Отдых из opts (если передан конечный > 0); null — не задано. */
  restSeconds?: number | null;
  /** Темп из opts плана (если передан непустой, trim); null — не задано; профильный guidance — в tempo. */
  planTempo?: string | null;
  source: 'ss-meta' | 'methodology' | 'generic';
  sourceNote: string;
  evidence: StrengthSportEvidenceTag;
}

type PoolMeta = { name: string; group: string; pattern: string };
const META = SS_EX_META as Record<string, PoolMeta>;
const TECHNIQUE = SS_TECHNIQUE as Record<string, string>;

const KNOWN_IDS: string[] = Array.from(new Set([...Object.keys(SS_EX_META), ...exerciseWhyIds()])).sort();
const KNOWN_SET = new Set(KNOWN_IDS);

const KNOWN_SOURCE_NOTE =
  'Методика приложения: SS_TECHNIQUE / exercise-why / cue-library (репозиторий); экспертный уровень, РКИ в соревновательной ТА нет';
const GENERIC_SOURCE_NOTE = 'нет данных каталога — общий ориентир';
const SAFETY_NOTE = [
  'Техника — ориентир; сложные движения разучивайте с тренером. При боли — остановитесь и обратитесь к врачу.',
];

const KNOWN_EVIDENCE: StrengthSportEvidenceTag = {
  source: 'Методика приложения: SS_TECHNIQUE/exercise-why/cue-library (репозиторий)',
  design: 'методическое правило (экспертное; РКИ в соревновательной ТА нет)',
  level: 'expert',
  note: 'ориентир и подсказка, не диагноз; при боли — к тренеру/врачу',
};

const GENERIC_EVIDENCE: StrengthSportEvidenceTag = {
  source: 'Общий ориентир приложения (методика ТА/стронг, экспертный уровень; РКИ нет)',
  design: 'нет данных каталога — общий ориентир по паттерну',
  level: 'heuristic',
  note: 'ориентир и подсказка, не диагноз; при боли — к тренеру/врачу',
};

const GENERIC_STEPS: Record<string, string[]> = {
  squat: [
    'Поставьте стопы устойчиво, носки слегка наружу',
    'Опуститесь под контролем, сохраняя нейтраль корпуса',
    'Встаньте, толкаясь всей стопой',
  ],
  hinge: [
    'Зафиксируйте нейтральную спину и натяг перед стартом',
    'Ведите снаряд близко к телу, таз — шарнир',
    'Завершите движение полным разгибанием без переразгиба',
  ],
  carry: [
    'Возьмите снаряд с brace и ровной спиной',
    'Идите короткими контролируемыми шагами, кор напряжён',
    'Финишируйте без потери темпа и положения корпуса',
  ],
  vertical_push: [
    'Стойте устойчиво, кор напряжён, рёбра вниз',
    'Вытолкните снаряд вверх ногами и корпусом',
    'Зафиксируйте над головой с прямыми локтями',
  ],
  horizontal_push: [
    'Сведите лопатки и удерживайте корпус жёстким',
    'Опустите снаряд под контролем к груди',
    'Выжмите вверх без отбива и потери позиции',
  ],
  horizontal_pull: [
    'Зафиксируйте корпус и нейтральную спину',
    'Тяните снаряд к корпусу локтями, сводя лопатки',
    'Верните под контролем, сохраняя напряжение',
  ],
  vertical_pull: [
    'Возьмитесь за перекладину, корпус жёсткий',
    'Тянитесь грудью вверх без раскачки',
    'Опуститесь под контролем до полного выпрямления',
  ],
  lunge: [
    'Примите устойчивое положение, корпус вертикально',
    'Опуститесь под контролем в выпаде',
    'Вернитесь вверх, отталкиваясь всей стопой',
  ],
  isolation: [
    'Займите устойчивое положение, целевая мышца под нагрузкой',
    'Выполните движение по амплитуде без рывков',
    'Вернитесь под контролем, не теряя напряжение',
  ],
  custom: [
    'Займите устойчивое положение и проверьте инвентарь',
    'Выполните движение под контролем, без рывков',
    'Работайте в комфортной амплитуде с запасом',
  ],
};

const GENERIC_CUES: Record<string, string> = {
  squat: 'Колени по носкам, вес на всей стопе',
  hinge: 'Спина одним углом, снаряд близко к телу',
  carry: 'Короткие шаги, кор напряжён, грудь вверх',
  vertical_push: 'Кор напряжён, выталкивай ногами',
  horizontal_push: 'Лопатки сведены, без отбива',
  horizontal_pull: 'Тяните локтями, лопатки к позвоночнику',
  vertical_pull: 'Тянитесь грудью к перекладине, без раскачки',
  lunge: 'Корпус вертикально, колено по носку',
  isolation: 'Контролируйте амплитуду, без рывков',
  custom: 'Контролируйте темп и положение корпуса',
};

const GENERIC_MISTAKES: Record<string, string[]> = {
  squat: ['колени внутрь', 'отрыв пяток', 'потеря глубины'],
  hinge: ['круглая спина', 'снаряд далеко от тела', 'потеря контроля/темпа при усталости'],
  carry: ['сутулость и раскачка', 'потеря хвата', 'рваный темп'],
  vertical_push: ['прогиб в пояснице', 'потеря жёсткости корпуса', 'неполная фиксация'],
  horizontal_push: ['отрыв таза или лопаток', 'отбив от груди', 'неполная амплитуда'],
  horizontal_pull: ['рывок корпусом', 'тяга руками вместо спины', 'неполное сведение лопаток'],
  vertical_pull: ['раскачка', 'неполная амплитуда', 'рывки руками'],
  lunge: ['завал колена внутрь', 'наклон корпуса', 'неустойчивая постановка'],
  isolation: ['рывки и махи', 'работа корпусом', 'неполная амплитуда'],
  custom: ['потеря контроля/темпа при усталости', 'рывки вместо контролируемого движения'],
};

const EQUIPMENT_BY_PATTERN: Record<string, string[]> = {
  squat: ['штанга/гриф', 'блины, замки'],
  hinge: ['штанга/гриф', 'блины, замки'],
  carry: ['снаряд ивента (йок/фермер/рама — по плану)'],
  vertical_push: ['штанга/лог/аксель по упражнению'],
  horizontal_push: ['штанга/гриф', 'скамья/стойка', 'блины, замки'],
  horizontal_pull: ['штанга/гантель', 'скамья/опора', 'блины, замки'],
  vertical_pull: ['перекладина', 'дополнительный вес (по плану)'],
  lunge: ['гантели/штанга (по плану)', 'скамья/опора'],
  isolation: ['тренажёр/гантели/трос (по плану)'],
  custom: ['инвентарь по упражнению (по плану)'],
};

const EQUIPMENT_OVERRIDES: Record<string, string[]> = {
  // классика/силовые с не-штангой
  axle_deadlift: ['толстый гриф (аксель)', 'блины, замки'],
  axle_press: ['толстый гриф (аксель)', 'блины, замки'],
  viking_press: ['машина/рама «викинг» (по плану)'],
  circus_db_press: ['толстая гантель (по плану)'],
  circus_db_medley: ['набор гантелей (по плану)'],
  car_deadlift_18: ['рама автодедлифта (по плану)'],
  car_deadlift_side: ['рама автодедлифта (по плану)'],
  pin_press: ['штанга/гриф', 'стойка с пинами', 'блины, замки'],
  // аксессуары/машины
  hack_squat: ['тренажёр (по плану)'],
  leg_press: ['тренажёр (по плану)'],
  calf_raise: ['тренажёр/платформа (по плану)'],
  lateral_raise: ['гантели/трос (по плану)'],
  face_pull: ['трос/блок (по плану)'],
  db_press: ['гантели (по плану)'],
  row_db: ['гантель/скамья (по плану)'],
  bulgarian_split: ['гантели/штанга (по плану)', 'скамья/опора'],
  hip_thrust: ['штанга/гриф', 'скамья/опора', 'блины, замки'],
  // стронг-ивенты
  yoke_walk: ['йок-рама (по плану)', 'блины/замки'],
  farmers_walk_heavy: ['фермерские ручки или тяжёлые чемоданы (по плану)'],
  frame_carry: ['рама для переноски (по плану)'],
  husafell_carry: ['хусафелл (по плану)'],
  conan_wheel: ['колесо Конана (по плану)'],
  shield_carry: ['щит (по плану)'],
  duck_walk: ['собственный вес или отягощение (по плану)'],
  truck_pull: ['упряжь/канат (по плану)', 'грузовик/сани (по плану)'],
  arm_over_arm: ['канат (по плану)'],
  zercher_carry: ['штанга/гриф', 'блины, замки'],
  atlas_stone_load: ['камень (атлас-камень/натуральный — по плану)'],
  atlas_stone_over_bar: ['камень (атлас-камень/натуральный — по плану)', 'планка/барьер (по плану)'],
  natural_stone_shoulder: ['камень (атлас-камень/натуральный — по плану)'],
  stone_lift: ['камень (атлас-камень/натуральный — по плану)'],
  sandbag_shoulder: ['мешок (по плану)'],
  sandbag_load: ['мешок (по плану)', 'платформа (по плану)'],
  sandbag_over_bar: ['мешок (по плану)', 'планка/барьер (по плану)'],
  sandbag_carry: ['мешок (по плану)'],
  sandbag_toss: ['мешок (по плану)'],
  keg_toss: ['бочка (по плану)'],
  keg_over_bar: ['бочка (по плану)', 'планка/барьер (по плану)'],
  keg_load: ['бочка (по плану)', 'платформа (по плану)'],
  tire_flip: ['покрышка (по плану)'],
  sled_push_sprint: ['сани/волокуша (по плану)'],
  sled_drag: ['сани/волокуша (по плану)', 'упряжь/канат (по плану)'],
  sled_push: ['сани/волокуша (по плану)'],
  // why-only (вне SS_EX_META)
  ohp_seated: ['штанга/гантели (по плану)', 'скамья/стойка'],
  db_shrug: ['гантели (по плану)'],
  hammer_curl: ['гантели (по плану)'],
  tricep_pushdown: ['блок/трос (по плану)'],
  rope_climb: ['канат (по плану)'],
  ab_rollout: ['валик для пресса/коврик (по плану)'],
  plank: ['коврик (по плану)'],
  plank_walkout: ['коврик (по плану)'],
  hanging_leg_raise: ['перекладина (по плану)'],
  kettlebell_swing: ['гиря (по плану)'],
  box_jump: ['тумба/бокс (по плану)'],
  // PAR-7: инвентарь новых аксессуаров/прехаба.
  front_squat_pause: ['штанга/гриф', 'стойка/рама', 'блины, замки'],
  clean_deadlift: ['штанга/гриф', 'блины, замки'],
  snatch_grip_rdl: ['штанга/гриф', 'блины, замки'],
  clean_high_pull: ['штанга/гриф', 'блины, замки'],
  split_squat: ['штанга/гриф', 'стойка/рама', 'блины, замки'],
  step_down: ['тумба/бокс (по плану)', 'гантели (по плану)'],
  glute_ham_raise: ['GHD-станок (по плану)'],
  landmine_press_standing: ['штанга/гриф', 'лэндмайн-насадка (по плану)', 'блины, замки'],
  renegade_row: ['гантели/гири (по плану)', 'коврик (по плану)'],
  scapular_pullup: ['перекладина (по плану)'],
  reverse_fly: ['гантели (по плану)'],
  cable_pullover_standing: ['блок/трос (по плану)'],
  hip_abduction_band: ['эспандер/резиновая лента (по плану)'],
  band_pull_apart_overhead: ['эспандер/резиновая лента (по плану)'],
  external_rotation: ['гантель (по плану)'],
  toes_to_bar: ['перекладина (по плану)'],
  overhead_carry: ['гиря/гантель (по плану)'],
  front_rack_carry: ['гири/штанга (по плану)'],
  farmer_hold: ['фермерские ручки или тяжёлые чемоданы (по плану)'],
  fat_grip_hold: ['толстый гриф/накладки (по плану)', 'блины/замки'],
};

interface TechniqueProfile {
  stretch: string;
  peak: string;
  mmc: string;
  tempo: string;
}

/**
 * Профиль техники по паттерну — методический ориентир (уровень expert, РКИ по
 * технике в соревновательной ТА нет). Без новых чисел/дозировок/PMID.
 */
const STRETCH_BY_PATTERN: Record<string, string> = {
  squat: 'Подготовьте голеностоп и тазобедренные суставы, разогрейте колени и кор.',
  hinge: 'Подготовьте тазобедренный шарнир, заднюю цепь и грудной отдел, разогрейте хват.',
  carry: 'Подготовьте кор, хват и стопы; настройте жёсткий brace до старта.',
  vertical_push: 'Подготовьте плечевой пояс, грудной отдел и кор; проверьте оверхед-позицию.',
  horizontal_push: 'Подготовьте плечи, лопатки и локти; настройте жёсткий кор.',
  horizontal_pull: 'Подготовьте лопатки и заднюю цепь, разогрейте локти и хват.',
  vertical_pull: 'Подготовьте плечи и хват, разогрейте лопатки и кор.',
  lunge: 'Подготовьте таз, колени и голеностоп; проверьте устойчивость стопы.',
  isolation: 'Подготовьте целевой сустав и связку движения, разогрейте рабочую зону.',
  custom: 'Подготовьте рабочие суставы и кор; проверьте инвентарь и амплитуду.',
};

const PEAK_BY_PATTERN: Record<string, string> = {
  squat: 'Пик — вставание из глубины: таз и грудь поднимаются вместе, колени по носкам, без отбива.',
  hinge: 'Пик — финальное разгибание таза и коленей с нейтральной спиной и снарядом у тела.',
  carry: 'Пик — фиксация корпуса на каждом шаге: грудь вверх, таз под корпусом, без раскачки.',
  vertical_push: 'Пик — фиксация снаряда над головой: локти прямые, кор напряжён, рёбра вниз.',
  horizontal_push: 'Пик — жим до прямых рук без отбива, лопатки сведены и опущены.',
  horizontal_pull: 'Пик — сведение лопаток с локтями у корпуса, без рывка корпусом.',
  vertical_pull: 'Пик — подъём грудью к перекладине, лопатки сведены, без раскачки.',
  lunge: 'Пик — возврат вверх через всю стопу, корпус вертикально, колено по носку.',
  isolation: 'Пик — сокращение целевой мышцы в конечной точке без рывка и потери позиции.',
  custom: 'Пик — контролируемая конечная точка без рывка и потери положения корпуса.',
};

const MMC_BY_PATTERN: Record<string, string> = {
  squat: 'Фокус — давление всей стопой и работа бёдер/ягодиц на подъёме; ориентир, не диагноз.',
  hinge: 'Фокус — натяжение задней цепи и жёсткая спина при шарнире; ориентир, не диагноз.',
  carry: 'Фокус — жёсткий кор и хват без сутулости на каждом шаге; ориентир, не диагноз.',
  vertical_push: 'Фокус — усилие от ног и корпуса в фиксацию над головой; ориентир, не диагноз.',
  horizontal_push: 'Фокус — давление лопатками в опору и работа груди/плеч; ориентир, не диагноз.',
  horizontal_pull: 'Фокус — тяга локтями и сведение лопаток, а не рывок руками; ориентир, не диагноз.',
  vertical_pull: 'Фокус — тяга грудью и локтями вниз, а не махи ногами; ориентир, не диагноз.',
  lunge: 'Фокус — устойчивая стопа и работа передней ноги без завала колена; ориентир, не диагноз.',
  isolation: 'Фокус — сокращение целевой мышцы по всей амплитуде без инерции; ориентир, не диагноз.',
  custom: 'Фокус — контроль траектории и напряжения без рывков; ориентир, не диагноз.',
};

const TEMPO_BY_PATTERN: Record<string, string> = {
  squat: 'Контролируйте опускание вниз без отбива; вставайте мощно, но без потери позиции.',
  hinge: 'Контролируйте эксцентрику до пола или растяжения задней цепи; подрыв — после натяга.',
  carry: 'Держите ровный темп коротких шагов; не ускоряйтесь ценой потери корпуса.',
  vertical_push: 'Контролируйте опускание снаряда и паузу перед выталкиванием; без отбива.',
  horizontal_push: 'Контролируйте опускание к груди без отбива; жмите после короткой паузы.',
  horizontal_pull: 'Контролируйте возврат и паузу в сокращении; без рывков корпусом.',
  vertical_pull: 'Контролируйте опускание до полного выпрямления; подъём без раскачки.',
  lunge: 'Контролируйте опускание в выпад и паузу внизу; вверх — через всю стопу.',
  isolation: 'Контролируйте негатив и паузу в пике; без махов и инерции.',
  custom: 'Контролируйте обе фазы и паузу в конечной точке; без рывков.',
};

/** Точечные overrides для ключевых лифтов/ивентов (остальные — по паттерну). */
const PROFILE_OVERRIDES: Record<string, Partial<TechniqueProfile>> = {
  snatch: {
    stretch: 'Подготовьте тазобедренный шарнир, голеностоп, плечи и грудной отдел под оверхед-позицию.',
    peak: 'Пик — фиксация над головой в седе: локти прямые, кор напряжён, вес по всей стопе.',
    mmc: 'Фокус — уход под гриф и жёсткая оверхед-позиция, а не жим руками; ориентир, не диагноз.',
    tempo: 'Контролируйте старт до колен, затем ускоряйте подрыв и уходите под гриф без паузы.',
  },
  clean_and_jerk: {
    stretch: 'Подготовьте тазобедренный шарнир, голеностоп, плечи и грудной отдел под взятие и толчок.',
    peak: 'Пик — фиксация в толчке: локти прямые, кор напряжён, вес по всей стопе.',
    mmc: 'Фокус — подрыв бёдрами, быстрый уход в сед и фиксация над головой; ориентир, не диагноз.',
    tempo: 'Контролируйте первую тягу; подрыв и уход — быстро, в толчке — пауза в подседе перед выталкиванием.',
  },
  back_squat: {
    stretch: 'Подготовьте голеностоп, тазобедренные суставы и колени, разогрейте кор.',
    peak: 'Пик — вставание из глубины: таз и грудь вместе, колени по носкам, гриф на трапециях.',
    mmc: 'Фокус — давление всей стопой и работа ног/ягодиц на подъёме; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание до глубины без отбива; вставайте мощно, сохраняя позицию.',
  },
  squat: {
    stretch: 'Подготовьте голеностоп, тазобедренные суставы и колени, разогрейте кор.',
    peak: 'Пик — вставание из глубины с коленями по носкам и весом по всей стопе.',
    mmc: 'Фокус — давление всей стопой и работа ног/ягодиц на подъёме; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание без отбива; вставайте мощно, сохраняя позицию.',
  },
  front_squat: {
    stretch: 'Подготовьте голеностоп, таз и грудной отдел под вертикальный корпус с грифом на груди.',
    peak: 'Пик — вставание с высокими локтями и вертикальным корпусом, гриф на груди.',
    mmc: 'Фокус — удержание локтей высоко и давления через всю стопу; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание без заваливания корпуса вперёд; вверх — локти вверх.',
  },
  overhead_squat_v2: {
    stretch: 'Подготовьте плечи, грудной отдел, голеностоп и таз под оверхед-позицию в седе.',
    peak: 'Пик — вставание из глубокого седа со штангой над головой и жёстким кором.',
    mmc: 'Фокус — активное давление в гриф вверх и стабильные плечи; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание в сед без потери оверхед-позиции; вверх — без прогиба.',
  },
  deadlift: {
    stretch: 'Подготовьте тазобедренный шарнир, заднюю цепь, спину и хват перед стартом.',
    peak: 'Пик — финальное разгибание таза и коленей со снарядом у тела, без переразгиба.',
    mmc: 'Фокус — натяг и давление ногами до колен, спина одним углом; ориентир, не диагноз.',
    tempo: 'Контролируйте старт от пола без рывка; опускайте под контролем, сохраняя нейтраль.',
  },
  sumo_dl: {
    stretch: 'Подготовьте тазобедренные суставы, приводящие мышцы, голеностоп и спину.',
    peak: 'Пик — финальное разгибание таза и коленей с грифом у тела, колени по носкам.',
    mmc: 'Фокус — давление ногами в пол и разведение коленей под грифом; ориентир, не диагноз.',
    tempo: 'Контролируйте старт из широкой стойки без рывка; опускание — под контролем.',
  },
  rdl: {
    stretch: 'Подготовьте тазобедренный шарнир и заднюю цепь, разогрейте кор и хват.',
    peak: 'Пик — разгибание таза до вертикали с напряжённой задней цепью, без переразгиба.',
    mmc: 'Фокус — растяжение бицепса бедра внизу и сокращение ягодиц вверху; ориентир, не диагноз.',
    tempo: 'Контролируйте эксцентрику до растяжения задней цепи; вверх — за счёт таза, не поясницы.',
  },
  good_morning: {
    stretch: 'Подготовьте тазобедренный шарнир, заднюю цепь и грудной отдел, разогрейте кор.',
    peak: 'Пик — разгибание таза из наклона с нейтральной спиной и штангой на трапециях.',
    mmc: 'Фокус — шарнир тазом и натяжение задней цепи при нейтрали; ориентир, не диагноз.',
    tempo: 'Контролируйте наклон с нейтральной спиной; разгибание — без рывка и переразгиба.',
  },
  push_press: {
    stretch: 'Подготовьте плечи, грудной отдел, голеностоп и кор под вертикальный жим.',
    peak: 'Пик — фиксация над головой с прямыми локтями и жёстким кором после толчка ногами.',
    mmc: 'Фокус — импульс от ног и корпуса в жим, а не жим только руками; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание в полуприсед и короткую паузу перед выталкиванием; без отбива.',
  },
  ohp: {
    stretch: 'Подготовьте плечи, грудной отдел, кор и голеностоп под вертикальный жим стоя.',
    peak: 'Пик — фиксация над головой с прямыми локтями, кор напряжён, без прогиба.',
    mmc: 'Фокус — жёсткий кор и давление вверх через плечи, а не прогиб; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание к плечам без отбива; выжимайте после короткой паузы.',
  },
  bench_bar: {
    stretch: 'Подготовьте плечи, лопатки, грудной отдел и локти под жим лёжа.',
    peak: 'Пик — жим до прямых рук с лопатками на опоре и без отрыва таза.',
    mmc: 'Фокус — давление лопатками в скамью и работа груди/плеч; ориентир, не диагноз.',
    tempo: 'Контролируйте опускание к груди без отбива; жмите после короткой паузы.',
  },
  log_press: {
    stretch: 'Подготовьте плечи, грудной отдел, локти и кор под жим бревна.',
    peak: 'Пик — фиксация бревна над головой с прямыми локтями и жёстким кором.',
    mmc: 'Фокус — высокие локти в забросе и передача импульса от ног; ориентир, не диагноз.',
    tempo: 'Контролируйте заброс на грудь и паузу перед выталкиванием; без отбива.',
  },
  axle_press: {
    stretch: 'Подготовьте плечи, локти, грудной отдел и хват под толстый гриф.',
    peak: 'Пик — фиксация акселя над головой с прямыми локтями и жёстким кором.',
    mmc: 'Фокус — хват толстого грифа и импульс от ног в жим; ориентир, не диагноз.',
    tempo: 'Контролируйте заброс на грудь без потери хвата; выталкивание — после паузы.',
  },
  axle_deadlift: {
    stretch: 'Подготовьте хват под толстый гриф, тазобедренный шарнир и заднюю цепь.',
    peak: 'Пик — финальное разгибание таза и коленей с толстым грифом у тела, без переразгиба.',
    mmc: 'Фокус — хват и давление ногами, спина одним углом; ориентир, не диагноз.',
    tempo: 'Контролируйте старт и опускание с толстым грифом; без рывка и срыва хвата.',
  },
  yoke_walk: {
    stretch: 'Подготовьте кор, стопы, хват/плечи и трапеции под осевую нагрузку.',
    peak: 'Пик — ровный жёсткий корпус на каждом шаге: грудь вверх, шаги короткие, без округления.',
    mmc: 'Фокус — стабильный кор и ровная спина под нагрузкой йока; ориентир, не диагноз.',
    tempo: 'Держите ровный темп коротких шагов; не ускоряйтесь ценой потери корпуса.',
  },
  farmers_walk_heavy: {
    stretch: 'Подготовьте хват, кор, плечи и стопы перед тяжёлой переноской.',
    peak: 'Пик — жёсткая осанка на каждом шаге: грудь вверх, плечи под контролем, хват без лямок.',
    mmc: 'Фокус — кор и хват без сутулости на протяжении дистанции; ориентир, не диагноз.',
    tempo: 'Держите контролируемый короткий шаг; ускорение — только без потери корпуса и хвата.',
  },
  atlas_stone_load: {
    stretch: 'Подготовьте тазобедренный шарнир, спину, хват и грудной отдел под обхват камня.',
    peak: 'Пик — мощное разгибание таза после lap: камень идёт вверх через колени, без подъёма спиной.',
    mmc: 'Фокус — обхват и давление через колени/бёдра в lap и загрузку; ориентир, не диагноз.',
    tempo: 'Контролируйте обхват и паузу в lap; загрузку выполняйте взрывным разгибанием.',
  },
  stone_lift: {
    stretch: 'Подготовьте тазобедренный шарнир, спину, хват и кор под подъём камня.',
    peak: 'Пик — подъём камня через колени и разгибание таза без округления спины.',
    mmc: 'Фокус — плотный обхват и работа ног/бёдер, а не спины; ориентир, не диагноз.',
    tempo: 'Контролируйте обхват и отрыв камня от пола; подъём — после натяга.',
  },
  tire_flip: {
    stretch: 'Подготовьте тазобедренный шарнир, спину, плечи и кор под переворот покрышки.',
    peak: 'Пик — разгибание таза и толчок коленом после приседа, покрышка идёт вверх.',
    mmc: 'Фокус — усилие ног и бёдер в покрышку, а не только руками; ориентир, не диагноз.',
    tempo: 'Контролируйте присед под покрышку; переворот — взрывным разгибанием.',
  },
  zercher_carry: {
    stretch: 'Подготовьте кор, спину, локти и ноги под переноску с нагрузкой на сгибах локтей.',
    peak: 'Пик — вертикальный корпус с нагрузкой у груди и ровный короткий шаг.',
    mmc: 'Фокус — жёсткий кор и высокое положение локтей без наклона вперёд; ориентир, не диагноз.',
    tempo: 'Держите контролируемый короткий шаг; не наклоняйтесь вперёд под нагрузкой.',
  },
  sandbag_load: {
    stretch: 'Подготовьте тазобедренный шарнир, спину, хват и кор под загрузку мешка.',
    peak: 'Пик — разгибание таза после lap с мешком, уходящим на платформу через колени.',
    mmc: 'Фокус — плотный обхват и давление бёдрами вверх, а не спиной; ориентир, не диагноз.',
    tempo: 'Контролируйте обхват и lap; загрузку выполняйте взрывным разгибанием.',
  },
};

function profileFor(id: string, pattern: string): TechniqueProfile {
  const base: TechniqueProfile = {
    stretch: STRETCH_BY_PATTERN[pattern] || STRETCH_BY_PATTERN.custom,
    peak: PEAK_BY_PATTERN[pattern] || PEAK_BY_PATTERN.custom,
    mmc: MMC_BY_PATTERN[pattern] || MMC_BY_PATTERN.custom,
    tempo: TEMPO_BY_PATTERN[pattern] || TEMPO_BY_PATTERN.custom,
  };
  const ov = PROFILE_OVERRIDES[id];
  if (!ov) return base;
  return {
    stretch: (ov.stretch || '').trim() || base.stretch,
    peak: (ov.peak || '').trim() || base.peak,
    mmc: (ov.mmc || '').trim() || base.mmc,
    tempo: (ov.tempo || '').trim() || base.tempo,
  };
}

const ORDER_FALLBACK = 'в конце сессии: подсобка/кор по плану';
const PROGRESSION_FALLBACK = 'объём и повторы по плану, без выхода на отказ вне тейпера';

function knownName(id: string): string {
  const metaName = META[id]?.name;
  if (metaName) return metaName;
  const why = exerciseWhy(id);
  return why?.what || why?.name || id;
}

function resolvePatternGroup(id: string, why: ExerciseWhy | null): { pattern: string; group: string } {
  const meta = META[id];
  if (meta) return { pattern: meta.pattern, group: meta.group };
  const gm = getExerciseMeta(id);
  const pattern = gm && gm.pattern && gm.pattern !== 'unknown' ? gm.pattern : 'custom';
  const group = why?.family || (gm && gm.group && gm.group !== 'legs' ? gm.group : 'custom');
  return { pattern, group };
}

function cleanStep(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/^[,;·.\s]+|[,;·.\s]+$/g, '')
    .trim();
}

function buildSteps(technique: string, pattern: string): string[] {
  const generic = GENERIC_STEPS[pattern] || GENERIC_STEPS.custom;
  const raw = cleanStep(technique);
  if (!raw) return [...generic];
  let parts = raw
    .split(/[,;·]+/)
    .map(cleanStep)
    .filter(Boolean);
  if (parts.length < 2) {
    const bySentence = raw.split(/\.\s+/).map(cleanStep).filter(Boolean);
    if (bySentence.length >= 2) parts = bySentence;
  }
  if (parts.length < 2 && raw.includes(':')) {
    const idx = raw.indexOf(':');
    const head = cleanStep(raw.slice(0, idx));
    const tail = cleanStep(raw.slice(idx + 1));
    if (head && tail) parts = [head, tail];
  }
  if (parts.length < 2) {
    const extra =
      generic.find((g) => g.toLowerCase() !== raw.toLowerCase()) || 'Контролируйте темп и положение корпуса';
    parts = [raw, extra];
  }
  return parts.slice(0, 3);
}

function liftsForId(id: string, pattern: string): CueLift[] {
  const lifts: CueLift[] = [];
  // PAR-7: тяговые аксессуары с «clean/snatch/pull» в id не должны получать
  // чужие cue классики — их cue берётся из собственной техники (fallback).
  if (id === 'clean_deadlift' || id === 'clean_high_pull' || id === 'snatch_grip_rdl') return lifts;
  const add = (lift: CueLift) => {
    if (!lifts.includes(lift)) lifts.push(lift);
  };
  if (id === 'clean_and_jerk') {
    add('clean');
    add('jerk');
  } else if (id.includes('clean')) {
    add('clean');
  }
  if (id.includes('snatch')) add('snatch');
  if (id.includes('jerk') || id === 'push_press') add('jerk');
  if (id.includes('squat')) add('squat');
  if (
    id.includes('pull') ||
    [
      'deadlift',
      'sumo_dl',
      'rdl',
      'good_morning',
      'axle_deadlift',
      'deadlift_max',
      'car_deadlift_18',
      'car_deadlift_side',
    ].includes(id)
  ) {
    add('pull');
  }
  if (isStrong(id) || pattern === 'carry') add('strongman');
  return lifts;
}

function cueEntriesFor(lifts: CueLift[]): CueEntry[] {
  const lists = lifts.map((l) => listCuesForLift(l));
  const out: CueEntry[] = [];
  const seen = new Set<string>();
  const maxLen = lists.reduce((m, l) => Math.max(m, l.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const entry = list[i];
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry);
    }
  }
  return out;
}

function splitMistakes(text: string): string[] {
  return String(text || '')
    .split(/[;,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function equipmentFor(id: string, pattern: string): string[] {
  const override = EQUIPMENT_OVERRIDES[id];
  if (override) return [...override];
  const byPattern = EQUIPMENT_BY_PATTERN[pattern];
  if (byPattern) return [...byPattern];
  return ['инвентарь по упражнению (по плану)'];
}

interface AlternativesResolution {
  names: string[];
  details: ExerciseAlternative[];
}

/** Старый алгоритм (fallback, если suggestExerciseAlternatives ничего не вернул). */
function legacyAlternativeNames(id: string, pattern: string, group: string): string[] {
  const entries = Object.entries(META);
  const samePatternGroup = entries
    .filter(([cid, m]) => cid !== id && m.pattern === pattern && m.group === group)
    .map(([cid, m]) => m.name || knownName(cid));
  const samePattern = entries
    .filter(([cid, m]) => cid !== id && m.pattern === pattern)
    .map(([cid, m]) => m.name || knownName(cid));
  const ordered: string[] = [];
  for (const name of [...samePatternGroup, ...samePattern]) {
    if (name && !ordered.includes(name)) ordered.push(name);
  }
  if (ordered.length > 0) return ordered.slice(0, 5);
  const meta = META[id];
  if (!meta) return [];
  const sameGroup = entries
    .filter(([cid, m]) => cid !== id && m.group === meta.group)
    .map(([cid, m]) => m.name || knownName(cid));
  return sameGroup.slice(0, 5);
}

/**
 * Альтернативы с причинами/приоритетом (suggestExerciseAlternatives, тот же
 * движок, что у замены упражнения). `names` — обратно-совместимый список имён
 * в том же порядке; при пустой выдаче — старый алгоритм по паттерну/группе.
 */
function alternativesFor(id: string, name: string, pattern: string, group: string): AlternativesResolution {
  const details = suggestExerciseAlternatives({ id, name, group, pattern }, { max: 5 });
  if (details.length > 0) {
    return { names: details.map((d) => d.name), details };
  }
  return { names: legacyAlternativeNames(id, pattern, group), details: [] };
}

const CACHE = new Map<string, SSExerciseInstruction>();

/** Биомеханика из существующего справочника: SS-алиас → BB-маппинг → прямой id. */
function biomechFor(id: string): SSExerciseBiomech | null {
  const alias = SS_BIO_ALIAS[id];
  const mapped = getMappedBioId(id);
  const bioId =
    alias && hasExerciseBioEntry(alias)
      ? alias
      : mapped && hasExerciseBioEntry(mapped)
        ? mapped
        : hasExerciseBioEntry(id)
          ? id
          : null;
  if (!bioId) return null;
  const bio = getExerciseBio(bioId);
  if (!bio) return null;
  return {
    category: bio.category,
    difficulty: bio.difficulty,
    cnsDemand: bio.cnsDemand,
    riskProfile: bio.riskProfile,
    jointStress: bio.jointStress ? { ...bio.jointStress } : undefined,
    primaryMuscles: bio.primaryMuscles ? [...bio.primaryMuscles] : [],
    secondaryMuscles: bio.secondaryMuscles ? [...bio.secondaryMuscles] : [],
    stabilizers: bio.stabilizers ? [...bio.stabilizers] : [],
    romRequirements: bio.romRequirements ? { ...bio.romRequirements } : {},
    techniqueCues: bio.techniqueCues ? [...bio.techniqueCues] : [],
    substitutions: bio.substitutions ? [...bio.substitutions] : [],
  };
}

/** Целевая мышца: SS-алиас (ключ TARGET_MUSCLE_DB) → BB-карта EXERCISE_TO_MUSCLE_KEY; null — записи нет. */
function targetMuscleFor(id: string): SSExerciseTargetMuscle | null {
  const aliasKey = SS_TARGET_MUSCLE_ALIAS[id];
  const entry = (aliasKey ? TARGET_MUSCLE_DB[aliasKey] : undefined) || getTargetMuscleForExercise(id);
  if (!entry) return null;
  return {
    nameRu: entry.nameRu,
    group: entry.group,
    mmc: entry.mmc,
    techniqueCues: [...entry.techniqueCues],
    commonMistakes: [...entry.commonMistakes],
  };
}

function cloneBiomech(b: SSExerciseBiomech | null | undefined): SSExerciseBiomech | null {
  if (!b) return null;
  return {
    ...b,
    jointStress: b.jointStress ? { ...b.jointStress } : b.jointStress,
    primaryMuscles: b.primaryMuscles ? [...b.primaryMuscles] : b.primaryMuscles,
    secondaryMuscles: b.secondaryMuscles ? [...b.secondaryMuscles] : b.secondaryMuscles,
    stabilizers: b.stabilizers ? [...b.stabilizers] : b.stabilizers,
    romRequirements: b.romRequirements ? { ...b.romRequirements } : b.romRequirements,
    techniqueCues: b.techniqueCues ? [...b.techniqueCues] : b.techniqueCues,
    substitutions: b.substitutions ? [...b.substitutions] : b.substitutions,
  };
}

function cloneTargetMuscle(t: SSExerciseTargetMuscle | null | undefined): SSExerciseTargetMuscle | null {
  if (!t) return null;
  return {
    ...t,
    techniqueCues: t.techniqueCues ? [...t.techniqueCues] : t.techniqueCues,
    commonMistakes: t.commonMistakes ? [...t.commonMistakes] : t.commonMistakes,
  };
}

function cloneInstruction(instr: SSExerciseInstruction): SSExerciseInstruction {
  return {
    ...instr,
    steps: [...instr.steps],
    cues: [...instr.cues],
    mistakes: [...instr.mistakes],
    equipment: [...instr.equipment],
    alternatives: [...instr.alternatives],
    alternativeDetails: instr.alternativeDetails ? instr.alternativeDetails.map((a) => ({ ...a })) : undefined,
    safety: instr.safety ? [...instr.safety] : undefined,
    biomech: cloneBiomech(instr.biomech),
    targetMuscle: cloneTargetMuscle(instr.targetMuscle),
    restSeconds: instr.restSeconds ?? null,
    planTempo: instr.planTempo ?? null,
    evidence: { ...instr.evidence },
  };
}

function buildForKnownId(id: string): SSExerciseInstruction {
  const why = exerciseWhy(id);
  const meta = META[id];
  const { pattern, group } = resolvePatternGroup(id, why);
  const name = knownName(id);
  const technique = String(TECHNIQUE[id] || why?.technique || getExerciseMeta(id)?.technique || '').trim();
  const steps = buildSteps(technique, pattern);

  const lifts = liftsForId(id, pattern);
  const entries = lifts.length > 0 ? cueEntriesFor(lifts) : [];
  const cues =
    entries.length > 0
      ? entries.slice(0, 3).map((e) => e.cue)
      : [technique || GENERIC_CUES[pattern] || GENERIC_CUES.custom];

  const cueMistakes = entries.slice(0, 3).map((e) => e.label);
  const whyMistakes = splitMistakes(why?.mistakes || '');
  const mistakes = (
    cueMistakes.length > 0
      ? cueMistakes
      : whyMistakes.length > 0
        ? whyMistakes
        : GENERIC_MISTAKES[pattern] || GENERIC_MISTAKES.custom
  ).slice(0, 3);
  const profile = profileFor(id, pattern);
  const alternatives = alternativesFor(id, name, pattern, group);

  return {
    exerciseId: id,
    name,
    pattern,
    group,
    steps,
    cues,
    mistakes,
    equipment: equipmentFor(id, pattern),
    alternatives: alternatives.names,
    alternativeDetails: alternatives.details,
    safety: [...SAFETY_NOTE],
    stretch: profile.stretch,
    peak: profile.peak,
    mmc: profile.mmc,
    tempo: profile.tempo,
    order: String(why?.order || '').trim() || ORDER_FALLBACK,
    progression: String(why?.progression || '').trim() || PROGRESSION_FALLBACK,
    biomech: biomechFor(id),
    targetMuscle: targetMuscleFor(id),
    restSeconds: null,
    planTempo: null,
    source: meta ? 'ss-meta' : 'methodology',
    sourceNote: KNOWN_SOURCE_NOTE,
    evidence: { ...KNOWN_EVIDENCE },
  };
}

function knownInstruction(id: string): SSExerciseInstruction {
  const hit = CACHE.get(id);
  if (hit) return cloneInstruction(hit);
  const built = buildForKnownId(id);
  CACHE.set(id, built);
  return cloneInstruction(built);
}

function genericInstruction(raw: string): SSExerciseInstruction {
  return {
    exerciseId: raw,
    name: raw,
    pattern: 'custom',
    group: 'custom',
    steps: [...GENERIC_STEPS.custom],
    cues: [GENERIC_CUES.custom],
    mistakes: [...GENERIC_MISTAKES.custom],
    equipment: ['инвентарь по упражнению (по плану)'],
    alternatives: [],
    alternativeDetails: [],
    safety: [...SAFETY_NOTE],
    // Нет данных каталога — не выдумываем профиль техники (UI скрывает пустые поля).
    stretch: '',
    peak: '',
    mmc: '',
    tempo: '',
    order: '',
    progression: '',
    biomech: null,
    targetMuscle: null,
    restSeconds: null,
    planTempo: null,
    source: 'generic',
    sourceNote: GENERIC_SOURCE_NOTE,
    evidence: { ...GENERIC_EVIDENCE },
  };
}

const NAME_INDEX = new Map<string, string>();
for (const id of Object.keys(META)) {
  const name = META[id]?.name;
  if (name) {
    const key = name.trim().toLowerCase();
    if (!NAME_INDEX.has(key)) NAME_INDEX.set(key, id);
  }
}
for (const id of KNOWN_IDS) {
  const key = id.trim().toLowerCase();
  if (!NAME_INDEX.has(key)) NAME_INDEX.set(key, id);
  const nameKey = knownName(id).trim().toLowerCase();
  if (nameKey && !NAME_INDEX.has(nameKey)) NAME_INDEX.set(nameKey, id);
}

/**
 * Применить opts (restSeconds/tempo) к готовой копии инструкции, не мутируя вход и кэш.
 * Профильный методический `instr.tempo` не перезаписывается: темп плана идёт в `planTempo`.
 */
function withInstructionOptions(
  instr: SSExerciseInstruction,
  opts?: SSInstructionOptions | null,
): SSExerciseInstruction {
  if (!opts || typeof opts !== 'object') return instr;
  const rest =
    typeof opts.restSeconds === 'number' && Number.isFinite(opts.restSeconds) && opts.restSeconds > 0
      ? opts.restSeconds
      : null;
  const planTempo = typeof opts.tempo === 'string' ? opts.tempo.trim() : '';
  if (rest === null && planTempo.length === 0) return instr;
  return {
    ...instr,
    restSeconds: rest !== null ? rest : (instr.restSeconds ?? null),
    planTempo: planTempo.length > 0 ? planTempo : (instr.planTempo ?? null),
  };
}

/** Инструкция по id или названию (точный id → id/name case-insensitive → generic). */
export function getExerciseInstructions(
  idOrName: string | null | undefined,
  opts?: SSInstructionOptions,
): SSExerciseInstruction | null {
  if (typeof idOrName !== 'string') return null;
  const key = idOrName.trim();
  if (!key) return null;
  if (KNOWN_SET.has(key)) return withInstructionOptions(knownInstruction(key), opts);
  const resolved = NAME_INDEX.get(key.toLowerCase());
  if (resolved) return withInstructionOptions(knownInstruction(resolved), opts);
  return withInstructionOptions(genericInstruction(key), opts);
}

/** Все известные id (union SS_EX_META и exercise-why), отсортированы. */
export function listInstructionIds(): string[] {
  return [...KNOWN_IDS];
}

/** Есть ли id в каталоге известных инструкций (union SS_EX_META и exercise-why). */
export function isKnownInstructionId(id: string): boolean {
  return typeof id === 'string' && KNOWN_SET.has(id);
}

export interface SSInstructionSummary {
  id: string;
  name: string;
  pattern: string;
  group: string;
}

/** Все известные инструкции (id/name/pattern/group) в стабильном порядке. */
export function listAllInstructionSummaries(): SSInstructionSummary[] {
  return KNOWN_IDS.map((id) => {
    const { pattern, group } = resolvePatternGroup(id, exerciseWhy(id));
    return { id, name: knownName(id), pattern, group };
  });
}

function normalizeSearchText(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Синонимы русских названий для поиска (без чисел; только подсказки для совпадения). */
const SEARCH_SYNONYMS: Record<string, string[]> = {
  рывок: ['рывок', 'рывк'],
  рывка: ['рывок', 'рывк'],
  толчок: ['толчок', 'толчк'],
  толчка: ['толчок', 'толчк'],
  присед: ['присед', 'squat'],
  приседа: ['присед', 'squat'],
  тяга: ['тяга', 'тяг', 'deadlift'],
  тяги: ['тяга', 'тяг', 'deadlift'],
  жим: ['жим', 'press'],
  жима: ['жим', 'press'],
  штанга: ['штанга', 'штанг'],
  штангой: ['штанга', 'штанг'],
  штанги: ['штанга', 'штанг'],
  йок: ['йок', 'yoke'],
  фермер: ['фермер', 'farmers'],
  фермера: ['фермер', 'farmers'],
  камень: ['камень', 'камн', 'камен', 'stone'],
  камня: ['камень', 'камн', 'камен', 'stone'],
  бревно: ['бревно', 'лог', 'log'],
  бочка: ['бочка', 'бочк', 'keg'],
  мешок: ['мешок', 'мешк', 'sandbag'],
  сани: ['сани', 'саней', 'sled'],
  покрышка: ['покрышка', 'покрышк', 'tire'],
  гантель: ['гантел', 'db', 'dumbbell'],
  гантели: ['гантел', 'db', 'dumbbell'],
  гиря: ['гиря', 'гир', 'kettlebell'],
  гирей: ['гиря', 'гир', 'kettlebell'],
  канат: ['канат', 'rope'],
  аксель: ['аксель', 'axle'],
  оверхед: ['оверхед', 'overhead', 'ohs'],
  ножницы: ['ножницы', 'сплит', 'jerk'],
  сплит: ['сплит', 'split', 'lunge', 'болгар'],
  блок: ['блок', 'block'],
  вис: ['вис', 'hang'],
  пауза: ['пауза', 'пауз', 'pause'],
  дефицит: ['дефицит', 'deficit'],
  пресс: ['пресс', 'plank', 'ab_rollout', 'кор'],
  спина: ['спина', 'спины', 'row', 'rdl', 'good_morning', 'back_extension', 'deadlift'],
  плечи: ['плеч', 'shoulders', 'press', 'raise'],
  ноги: ['ног', 'legs', 'squat', 'lunge'],
};

let SEARCH_INDEX: Array<{ id: string; hay: string }> | null = null;

function getSearchIndex(): Array<{ id: string; hay: string }> {
  if (!SEARCH_INDEX) {
    SEARCH_INDEX = listAllInstructionSummaries().map((s) => ({
      id: s.id,
      hay: normalizeSearchText(`${s.id} ${s.name} ${s.pattern} ${s.group}`),
    }));
  }
  return SEARCH_INDEX;
}

/**
 * Синонимы матчим по границе токена: «pull» не цепляет «pullup», а кириллический
 * префикс «тяг» — «подтягивания» (совпадение с начала слова, окончание любое).
 */
function searchSynonymMatches(hay: string, needle: string): boolean {
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/.test(needle)) {
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(hay);
  }
  if (/^[а-яё]+$/.test(needle)) {
    return new RegExp(`(^|[^a-zа-яё0-9])${escaped}`).test(hay);
  }
  return hay.includes(needle);
}

/**
 * Поиск по известным инструкциям: case-insensitive substring по id/name/pattern/group
 * (нормализация ё→е, trim; несколько слов — через AND; пустой запрос → []).
 * Синонимы русских названий: кириллица — substring, латиница — по границе токена.
 */
export function searchInstructionIds(query: string, opts?: { limit?: number }): string[] {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];
  const rawLimit = opts && typeof opts.limit === 'number' && Number.isFinite(opts.limit) ? Math.floor(opts.limit) : 50;
  const limit = Math.max(0, Math.min(rawLimit, KNOWN_IDS.length));
  if (limit === 0) return [];
  const out: string[] = [];
  for (const entry of getSearchIndex()) {
    const matched = tokens.every((token) => {
      if (entry.hay.includes(token)) return true;
      const syn = SEARCH_SYNONYMS[token];
      if (!syn) return false;
      return syn.some((needle) => searchSynonymMatches(entry.hay, needle));
    });
    if (matched) {
      out.push(entry.id);
      if (out.length >= limit) break;
    }
  }
  return out;
}

const FORMAT_CATEGORY_RU: Record<string, string> = {
  powerlifting: 'пауэрлифтинг',
  bodybuilding: 'бодибилдинг',
  weightlifting: 'тяжёлая атлетика',
  strongman: 'силовой экстрим',
  accessory: 'вспомогательное',
  rehab: 'реабилитация',
  cardio: 'кардио',
  conditioning: 'кондиционирование',
};
const FORMAT_RISK_RU: Record<string, string> = { low: 'низкий', medium: 'средний', high: 'высокий' };
const FORMAT_MUSCLE_GROUP_RU: Record<string, string> = {
  chest: 'грудь',
  back: 'спина',
  legs: 'ноги',
  shoulders: 'плечи',
  arms: 'руки',
  core: 'кор',
};
const FORMAT_JOINT_KEYS = ['knee', 'hip', 'spine', 'shoulder', 'elbow', 'ankle'] as const;
const FORMAT_JOINT_LABELS: Record<string, string> = {
  knee: 'колено',
  hip: 'бедро',
  spine: 'спина',
  shoulder: 'плечо',
  elbow: 'локоть',
  ankle: 'голеностоп',
  wrist: 'запястье',
};

function cleanList(values?: string[] | null): string[] {
  return (values || []).map((v) => String(v ?? '').trim()).filter(Boolean);
}

/** Человекочитаемый текст инструкции для копирования/печати. */
export function formatExerciseInstruction(instr: SSExerciseInstruction): string {
  const lines: string[] = [];
  lines.push(instr.pattern && instr.pattern !== 'custom' ? `${instr.name} (${instr.pattern})` : instr.name);
  lines.push('Техника:');
  instr.steps.forEach((step, i) => lines.push(`${i + 1}. ${step}`));
  if (instr.cues.length > 0) {
    lines.push('Cue:');
    instr.cues.forEach((cue) => lines.push(`→ ${cue}`));
  }
  if (instr.mistakes.length > 0) {
    lines.push('Ошибки:');
    instr.mistakes.forEach((mistake) => lines.push(`⚠ ${mistake}`));
  }
  lines.push(`Альтернативы: ${instr.alternatives.length > 0 ? instr.alternatives.join(', ') : 'нет данных'}`);
  if (instr.equipment.length > 0) lines.push(`Инвентарь: ${instr.equipment.join('; ')}`);
  const profileRows: Array<[string, string]> = [
    ['Растяжка/подготовка', instr.stretch],
    ['Пик движения', instr.peak],
    ['Фокус (MMC)', instr.mmc],
    ['Темп', instr.tempo],
    ['Порядок', instr.order],
    ['Прогрессия', instr.progression],
  ];
  const filledProfile = profileRows.filter(([, value]) => String(value || '').trim().length > 0);
  if (filledProfile.length > 0) {
    filledProfile.forEach(([label, value]) => lines.push(`${label}: ${value.trim()}`));
  }
  // Отдых из opts плана (если передан) — без выдуманных чисел.
  const restSeconds =
    typeof instr.restSeconds === 'number' && Number.isFinite(instr.restSeconds) && instr.restSeconds > 0
      ? instr.restSeconds
      : null;
  if (restSeconds !== null) lines.push(`Отдых: ${restSeconds} с`);
  // Темп плана из opts (если передан) — отдельной строкой, не подменяет профильный guidance.
  const planTempo = String(instr.planTempo ?? '').trim();
  if (planTempo.length > 0) lines.push(`Темп плана: ${planTempo}`);

  // Биомеханика — только непустые поля справочника, детерминированный порядок.
  const biomech = instr.biomech || null;
  if (biomech) {
    const bioLines: string[] = [];
    const category = String(biomech.category || '').trim();
    if (category) bioLines.push(`Категория: ${FORMAT_CATEGORY_RU[category] || category}`);
    if (typeof biomech.difficulty === 'number' && Number.isFinite(biomech.difficulty)) {
      bioLines.push(`Сложность: ${biomech.difficulty}/5`);
    }
    if (typeof biomech.cnsDemand === 'number' && Number.isFinite(biomech.cnsDemand)) {
      bioLines.push(`CNS: ${biomech.cnsDemand}/5`);
    }
    const risk = String(biomech.riskProfile || '').trim();
    if (risk) bioLines.push(`Риск: ${FORMAT_RISK_RU[risk] || risk}`);
    if (biomech.jointStress) {
      const stress = biomech.jointStress as Record<string, unknown>;
      const jointPairs: string[] = [];
      const seen = new Set<string>();
      for (const key of [...FORMAT_JOINT_KEYS, ...Object.keys(stress).sort()]) {
        if (seen.has(key)) continue;
        seen.add(key);
        const value = stress[key];
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          jointPairs.push(`${FORMAT_JOINT_LABELS[key] || key} ${value}/10`);
        }
      }
      if (jointPairs.length > 0) bioLines.push(`Нагрузка на суставы: ${jointPairs.join(' · ')}`);
    }
    const primary = cleanList(biomech.primaryMuscles);
    if (primary.length > 0) bioLines.push(`Первичные мышцы: ${primary.join(', ')}`);
    const secondary = cleanList(biomech.secondaryMuscles);
    if (secondary.length > 0) bioLines.push(`Вторичные мышцы: ${secondary.join(', ')}`);
    const stabilizers = cleanList(biomech.stabilizers);
    if (stabilizers.length > 0) bioLines.push(`Стабилизаторы: ${stabilizers.join(', ')}`);
    if (biomech.romRequirements) {
      const romRaw = biomech.romRequirements as Record<string, unknown>;
      const keys = Object.keys(romRaw);
      const ordered = [
        ...FORMAT_JOINT_KEYS.filter((k) => keys.includes(k)),
        ...keys.filter((k) => !(FORMAT_JOINT_KEYS as readonly string[]).includes(k)).sort(),
      ];
      const romPairs: string[] = [];
      for (const key of ordered) {
        const value = romRaw[key];
        if (typeof value === 'number' && Number.isFinite(value)) {
          romPairs.push(`${FORMAT_JOINT_LABELS[key] || key}: ${value}°`);
        }
      }
      if (romPairs.length > 0) bioLines.push(`ROM: ${romPairs.join(' · ')}`);
    }
    const bioCues = cleanList(biomech.techniqueCues);
    if (bioCues.length > 0) bioLines.push(`Cue справочника: ${bioCues.join(' → ')}`);
    const subs = cleanList(biomech.substitutions).map((sub) => (KNOWN_SET.has(sub) ? knownName(sub) : sub));
    if (subs.length > 0) bioLines.push(`Замены: ${subs.join(', ')}`);
    if (bioLines.length > 0) {
      lines.push('Биомеханика (справочник):');
      bioLines.forEach((line) => lines.push(line));
    }
  }

  // Целевая мышца — MMC/cues/ошибки из справочника, только непустые поля.
  const target = instr.targetMuscle || null;
  if (target) {
    const targetLines: string[] = [];
    const nameRu = String(target.nameRu || '').trim();
    const group = String(target.group || '').trim();
    if (nameRu || group) {
      const groupRu = group ? FORMAT_MUSCLE_GROUP_RU[group] || group : '';
      targetLines.push([nameRu, groupRu].filter(Boolean).join(' · '));
    }
    const mmc = String(target.mmc || '').trim();
    if (mmc) targetLines.push(`MMC: ${mmc}`);
    const targetCues = cleanList(target.techniqueCues);
    if (targetCues.length > 0) targetLines.push(`Cue справочника: ${targetCues.join(' → ')}`);
    const targetMistakes = cleanList(target.commonMistakes);
    if (targetMistakes.length > 0) targetLines.push(`Ошибки справочника: ${targetMistakes.join('; ')}`);
    if (targetLines.length > 0) {
      lines.push('Целевая мышца (справочник):');
      targetLines.forEach((line) => lines.push(line));
    }
  }

  if (instr.safety && instr.safety.length > 0) lines.push(`Безопасность: ${instr.safety.join(' ')}`);
  lines.push(`Источник: ${instr.sourceNote} · ${evidenceTagText(instr.evidence)}`);
  return lines.join('\n');
}
