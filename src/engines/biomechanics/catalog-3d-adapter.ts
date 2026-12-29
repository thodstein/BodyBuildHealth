/**
 * catalog-3d-adapter.ts — универсальный детерминированный адаптер 3D-биомеханики
 * для ВСЕХ упражнений BodyBuildHealth (флагманы `exercises.json` + все 681+ упражнений
 * `EXERCISE_CATALOG_FULL` + весь каталог армспорта/армлифтинга `ARM_EXERCISES`).
 *
 * Гарантии (R1–R3):
 * - 0 Python, 100% офлайн, 0 сетевых вызовов;
 * - без случайности и системных часов — полностью детерминированный синтез;
 * - Все мышечные пучки берутся исключительно из реального `MUSCLE_CATALOG` (`muscles.ts`);
 * - Каждая синтезированная конфигурация проходит `validateExerciseConfig()` и `simulateExercise()`
 *   с конечными углами, моментами и активациями без NaN/Infinity;
 * - Быстрая ленивая мемоизация (O(1) повторные обращения).
 */
import { EXERCISE_CATALOG_FULL } from '../../core/exercise-catalog';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { EXERCISE_BIOMECHANICS_DB, type ExerciseBio } from '../../data/exercise-biomechanics-db';
import {
  CATALOG_FLAGSHIP_ALIASES,
  EXERCISE_BIOMECH_3D_MAP,
  normalizeCatalogSlug,
  resolveBiomech3DSlugForCatalog,
} from '../../data/exercise-biomech-3d-map';
import { getExerciseCatalog } from './exercises';
import { MUSCLE_BY_ID } from './muscles';
import type {
  DisciplineProfile,
  ExerciseBiomechanicsConfig,
  ExerciseKinematicModel,
  GeometryModifiers,
  JointAngle,
  JointCurve,
  LoadSourceType,
  MuscleBundleConfig,
  Plane,
  PlaneView,
} from './types';

export type EquipmentArchetype3D =
  | 'barbell'
  | 'dumbbell'
  | 'ez_bar'
  | 'kettlebell'
  | 'flat_bench'
  | 'incline_bench'
  | 'decline_bench'
  | 'cable_high'
  | 'cable_low'
  | 'cable_mid'
  | 'lat_pulldown'
  | 'leg_extension'
  | 'seated_leg_curl'
  | 'lying_leg_curl'
  | 'leg_press'
  | 'smith_hack'
  | 'preacher_bench'
  | 'pec_deck'
  | 'hyperextension'
  | 'calf_block'
  | 'pullup_rig'
  | 'dip_station'
  | 'split_squat_stand'
  | 'deficit_platform'
  | 'pull_blocks'
  | 'board_press'
  | 'plyo_platform'
  | 'arm_implement'
  | 'strongman_log'
  | 'atlas_stone'
  | 'bodyweight';

export const ALL_EQUIPMENT_ARCHETYPES_3D: readonly EquipmentArchetype3D[] = [
  'barbell',
  'dumbbell',
  'ez_bar',
  'kettlebell',
  'flat_bench',
  'incline_bench',
  'decline_bench',
  'cable_high',
  'cable_low',
  'cable_mid',
  'lat_pulldown',
  'leg_extension',
  'seated_leg_curl',
  'lying_leg_curl',
  'leg_press',
  'smith_hack',
  'preacher_bench',
  'pec_deck',
  'hyperextension',
  'calf_block',
  'pullup_rig',
  'dip_station',
  'split_squat_stand',
  'deficit_platform',
  'pull_blocks',
  'board_press',
  'plyo_platform',
  'arm_implement',
  'strongman_log',
  'atlas_stone',
  'bodyweight',
] as const;

export type Catalog3DDiscipline = 'BODYBUILDING' | 'POWERLIFTING' | 'WEIGHTLIFTING' | 'STRONGMAN' | 'ARM' | 'REHAB';

export interface Catalog3DEntry {
  id: string;
  slug: string;
  nameRu: string;
  nameEn: string;
  discipline: Catalog3DDiscipline;
  pattern: string;
  muscleGroup: string;
  equipmentArchetype: EquipmentArchetype3D;
  isFlagship: boolean;
  isUnilateral: boolean;
  catalogId?: string;
}

export type ResolvedBiomechConfig = ExerciseBiomechanicsConfig & {
  equipmentArchetype: EquipmentArchetype3D;
};

interface CatalogSourceItem {
  exercise: Exercise;
  source: 'main' | 'arm';
}

const GEOMETRY_MODIFIERS_DEFAULT: GeometryModifiers = {
  stance_width: { narrow_mult: 0.85, wide_mult: 1.25, target_bundle: 'adductor_magnus' },
  foot_flare_deg: { flare_0_mult: 0.9, flare_30_mult: 1.15, target_bundle: 'gluteus_maximus_inferior' },
  grip_width: { narrow_triceps_mult: 1.2, wide_pectoral_mult: 1.15 },
  bench_incline_deg: { incline_30_clavicular_mult: 1.35, flat_sternocostal_mult: 1.2 },
  forearm_rotation: { supinated_biceps_mult: 1.3, pronated_brachialis_mult: 1.25 },
};

const SCORING_WEIGHTS_DEFAULT = {
  trajectory: 0.25,
  safety: 0.25,
  rom: 0.2,
  load_distribution: 0.15,
  tempo_control: 0.15,
};

const EN_TOKEN_EXPANSIONS: Readonly<Record<string, string>> = {
  db: 'Dumbbell',
  bb: 'Barbell',
  kb: 'Kettlebell',
  ez: 'EZ-Bar',
  ohp: 'Overhead Press',
  rdl: 'Romanian Deadlift',
  dl: 'Deadlift',
  ext: 'Extension',
  iso: 'Isometric',
  incl: 'Incline',
  decl: 'Decline',
  alt: 'Alternating',
  rev: 'Reverse',
  str: 'Straight',
  bar: 'Barbell',
  mach: 'Machine',
  trx: 'TRX',
  ghd: 'GHD',
  bw: 'Bodyweight',
  abs: 'Abs',
  ab: 'Ab',
  lat: 'Lat',
  delt: 'Delt',
  tri: 'Tricep',
  bi: 'Bicep',
  quad: 'Quad',
  ham: 'Hamstring',
  glute: 'Glute',
  sl: 'Single-Leg',
  sa: 'Single-Arm',
  v2: '(Var. 2)',
  v3: '(Var. 3)',
  v4: '(Var. 4)',
  pron: 'Pronation',
  sup: 'Supination',
  dev: 'Deviation',
  rot: 'Rotation',
  int: 'Internal',
  pulldown: 'Pulldown',
  pullup: 'Pull-Up',
  pushup: 'Push-Up',
  chinup: 'Chin-Up',
  tbar: 'T-Bar',
  closegrip: 'Close-Grip',
  widegrip: 'Wide-Grip',
};

function equipmentTextOf(rawEq: unknown): string {
  if (Array.isArray(rawEq))
    return rawEq
      .map((x) => String(x || ''))
      .join(' ')
      .toLowerCase();
  return String(rawEq || '').toLowerCase();
}

function humanizeIdToEn(id: string): string {
  const parts = normalizeCatalogSlug(id).split('_').filter(Boolean);
  if (!parts.length) return 'Exercise';
  return parts.map((p) => EN_TOKEN_EXPANSIONS[p] ?? p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

function broadMuscleGroupOf(rawGroup?: string | null): string {
  const g = String(rawGroup || '')
    .toLowerCase()
    .trim();
  if (g === 'triceps' || g === 'biceps' || g === 'forearms' || g === 'arms') return 'arms';
  if (
    g === 'calves' ||
    g === 'quadriceps' ||
    g === 'quads' ||
    g === 'hamstrings' ||
    g === 'glutes' ||
    g === 'adductors' ||
    g === 'legs'
  )
    return 'legs';
  if (g === 'chest') return 'chest';
  if (g === 'back' || g === 'lats' || g === 'traps' || g === 'spinal_erectors') return 'back';
  if (g === 'shoulders' || g === 'deltoids') return 'shoulders';
  if (g === 'core' || g === 'abs') return 'core';
  return 'legs';
}

function isUnilateralText(text: string): boolean {
  return /\b(single|one_arm|one_leg|unilateral|bulgarian|split_squat|lunge|step_up|pistol|suitcase|concentration|kickback|sa_|sl_)\b|одной рук|одной ног|поочерёд|поочеред|болгарск|выпад|чемодан|унилатерал/i.test(
    text,
  );
}

// ── Ленивые статические индексы (детерминированные, без побочных эффектов при импорте) ──

let cachedCatalogItems: Map<string, CatalogSourceItem> | null = null;
let cachedBioById: Map<string, ExerciseBio> | null = null;
let cachedArmIds: Set<string> | null = null;

function getArmIdSet(): Set<string> {
  if (!cachedArmIds) {
    cachedArmIds = new Set(ARM_EXERCISES.map((e) => e.id));
  }
  return cachedArmIds;
}

function getBioMap(): Map<string, ExerciseBio> {
  if (!cachedBioById) {
    cachedBioById = new Map();
    for (const bio of EXERCISE_BIOMECHANICS_DB) {
      cachedBioById.set(bio.id, bio);
    }
  }
  return cachedBioById;
}

function findBioForExercise(ex: Exercise): ExerciseBio | undefined {
  const map = getBioMap();
  const direct = map.get(ex.id);
  if (direct) return direct;
  const alias: Record<string, string> = {
    squat: 'back_squat',
    deadlift: 'deadlift_conventional',
    sumo_dl: 'sumo_deadlift',
    deadlift_romanian: 'romanian_deadlift',
    bulgarian_split_db: 'bulgarian_split_squat',
    bench_bar: 'bench_press',
    incline_bar: 'incline_bench_press',
    ohp: 'overhead_press',
    row_bar: 'barbell_row',
    pullup: 'pull_up',
    dips_chest: 'dip',
    curl_bar: 'barbell_curl',
    leg_ext: 'leg_extension',
    seated_leg_curl: 'leg_curl',
    lying_leg_curl: 'leg_curl',
    pulldown: 'lat_pulldown',
  };
  const mappedId = alias[ex.id];
  return mappedId ? map.get(mappedId) : undefined;
}

function getCatalogSourceMap(): Map<string, CatalogSourceItem> {
  if (!cachedCatalogItems) {
    cachedCatalogItems = new Map();
    for (const ex of EXERCISE_CATALOG_FULL) {
      if (!cachedCatalogItems.has(ex.id)) {
        cachedCatalogItems.set(ex.id, { exercise: ex, source: 'main' });
      }
    }
    for (const ex of ARM_EXERCISES) {
      if (!cachedCatalogItems.has(ex.id)) {
        cachedCatalogItems.set(ex.id, { exercise: ex, source: 'arm' });
      }
    }
  }
  return cachedCatalogItems;
}

// ── Мемоизация поверх динамического `getExerciseCatalog()` (поддерживает 32 → 64+ флагманов и OTA/custom) ──

let cachedCatalogStamp = '';
let cachedFlagshipBySlug: Map<string, ExerciseBiomechanicsConfig> = new Map();
let cachedFlagshipSlugs: Set<string> = new Set();
let cachedAllEntries: readonly Catalog3DEntry[] | null = null;
const synthesizedConfigCache = new Map<string, ResolvedBiomechConfig>();
const enrichedFlagshipCache = new Map<string, ResolvedBiomechConfig>();

function syncFlagshipSnapshot(): {
  catalog: ExerciseBiomechanicsConfig[];
  bySlug: Map<string, ExerciseBiomechanicsConfig>;
  slugSet: Set<string>;
} {
  const catalog = getExerciseCatalog();
  const last = catalog[catalog.length - 1];
  const first = catalog[0];
  const stamp = `${catalog.length}|${first?.id ?? ''}:${first?.version ?? 0}|${last?.id ?? ''}:${last?.version ?? 0}`;
  if (stamp !== cachedCatalogStamp) {
    cachedCatalogStamp = stamp;
    cachedFlagshipBySlug = new Map();
    cachedFlagshipSlugs = new Set();
    for (const cfg of catalog) {
      cachedFlagshipBySlug.set(cfg.slug, cfg);
      cachedFlagshipSlugs.add(cfg.slug);
    }
    cachedAllEntries = null;
    enrichedFlagshipCache.clear();
  }
  return { catalog, bySlug: cachedFlagshipBySlug, slugSet: cachedFlagshipSlugs };
}

/** Принудительно сбрасывает мемоизированные кэши адаптера (полезно в тестах при смене custom/OTA). */
export function invalidateCatalog3DCache(): void {
  cachedCatalogStamp = '';
  cachedAllEntries = null;
  synthesizedConfigCache.clear();
  enrichedFlagshipCache.clear();
}

// ── Определение EquipmentArchetype3D (все 31 архетип) ──

function classifyEquipmentArchetypeFromText(
  id: string,
  name: string,
  equipmentRaw: string,
  pattern: string,
  source: 'main' | 'arm' | 'flagship',
  loadSourceType?: LoadSourceType,
  pulleyOriginY?: number,
): EquipmentArchetype3D {
  const idLow = id.toLowerCase();
  const combined = `${idLow} ${name.toLowerCase()} ${equipmentRaw} ${pattern.toLowerCase()}`;

  // 1. Strongman камни/бревно
  if (
    /atlas_stone|stone_lift|natural_stone|sandbag_load|sandbag_over_bar|sandbag_shoulder|sandbag_toss|husafell|keg_load|keg_over_bar|keg_toss|атлас|камень/.test(
      combined,
    )
  ) {
    return 'atlas_stone';
  }
  if (
    /strongman_log|log_press|viking_press|axle_press|axle_deadlift|apollon_axle|yoke_walk|tire_flip|conan_wheel|frame_carry|лог-пресс|бревно/.test(
      combined,
    )
  ) {
    return 'strongman_log';
  }

  // 2. Армрестлинг / армлифтинг / хват
  const isArmPattern =
    /^(cupping|wrist_extension|rising|ulnar_deviation|radial_deviation|pronation|supination|side_press|back_drag|grip_support|grip_pinch|grip_crush)$/.test(
      pattern.toLowerCase(),
    );
  const isArmKeyword =
    /rolling_thunder|hub_pinch|plate_pinch|wrist_roller|wrist_curl|wrist_ext|pronation|supination|riser_lift|lever_top|sledgehammer|armwrestl|toproll|hook_drag|side_press|grip_tool|raptor|inch_db|flask_pinch|gripper|fat_grip|pinch_block|thumb_opposition|пронац|супинац|щипк|армрестл|армлифт|кист.*ремен/.test(
      combined,
    );
  if ((source === 'arm' && (isArmPattern || isArmKeyword || equipmentRaw.includes('grip_tool'))) || isArmKeyword) {
    // Исключение: обычные бицепсовые/молотковые сгибания на скамье Скотта из ARM_EXERCISES
    if (!/preacher|скотт/.test(combined)) {
      return 'arm_implement';
    }
  }

  // 3. Специализированные платформы и станции ПЛ / ТА / плиометрики
  if (/board_press|bench_board|с досок/.test(combined)) return 'board_press';
  if (
    /deficit_deadlift|deadlift_deficit|deficit_snatch|deficit_clean|deficit_pull|pushup_deficit|дефицит/.test(combined)
  )
    return 'deficit_platform';
  if (/block_pull|rack_pull|block_clean|block_snatch|low_block|с плинтов|с блоков/.test(combined)) return 'pull_blocks';
  if (/plyo|box_jump|depth_jump|step_up|зашагиван|прыжок на тумб|плиометр/.test(combined)) return 'plyo_platform';

  // 4. Специализированные тренажёры ног и верха
  if (/leg_press|жим ногами/.test(combined)) return 'leg_press';
  if (/smith|hack_squat|\bhack\b|belt_squat|pendulum_squat|в смите|гакк/.test(combined)) return 'smith_hack';
  if (/leg_ext|leg_extension|разгибани[ея] ног/.test(combined)) return 'leg_extension';
  if (/leg_curl_seated|seated_leg_curl|сгибани[ея] ног сидя|сидя.*сгибан.*ног/.test(combined)) return 'seated_leg_curl';
  if (/leg_curl|ham_curl|nordic_curl|сгибани[ея] ног|бицепс бедра.*тренаж/.test(combined)) return 'lying_leg_curl';
  if (/pec_deck|butterfly|reverse_pec|бабочк|пек-дек/.test(combined)) return 'pec_deck';
  if (/preacher|scott|скамь[ея] скотт|скотт/.test(combined)) return 'preacher_bench';
  if (/hyperextension|back_ext|reverse_hyper|\bghd\b|glute_ham|гиперэкстенз/.test(combined)) return 'hyperextension';
  if (/calf|soleus|tibialis|donkey_calf|икр|подъ[её]м на носки/.test(combined)) return 'calf_block';
  if (/bulgarian|split_squat|болгарск|сплит-присед/.test(combined)) return 'split_squat_stand';

  // 5. Турник / брусья / верхний блок
  if (/lat_pulldown|pulldown|тяга верхнего блока|вертикальн.*тяг.*блок/.test(combined)) return 'lat_pulldown';
  if (
    /pull_up|pullup|chin_up|chinup|muscle_up|hanging_leg|hanging_knee|knee_raise|toes_to_bar|dead_hang|towel_pullup|подтягиван|в висе|турник/.test(
      combined,
    )
  ) {
    return 'pullup_rig';
  }
  if (/\bdip\b|dips_|parallel_bar_dip|bench_dips|tricep_bench_dip|брусь|обратные отжимания/.test(combined))
    return 'dip_station';

  // 6. Скамьи (отрицательная / наклонная / горизонтальная)
  if (/decline|отрицательн.*уклон|отрицательн.*наклон|головой вниз/.test(combined)) return 'decline_bench';
  if (/incline|наклонн.*скамь|на наклонной/.test(combined) && !/cable|блок|кроссовер/.test(combined)) {
    return 'incline_bench';
  }
  if (
    /bench_press|bench_bar|bench_db|bench_closegrip|competition_bench|spoto|hip_thrust|glute_bridge|skullcrusher|skull_crusher|fly_db|chest_fly|pullover|dragon_flag|жим.*л[её]жа|разводк.*л[её]жа|ягодичн.*мост/.test(
      combined,
    )
  ) {
    if (/skullcrusher|skull_crusher/.test(combined) && !/db|гантел/.test(combined)) return 'ez_bar';
    return 'flat_bench';
  }

  // 7. Блоки и тросы (верх / низ / середина)
  const isCable =
    loadSourceType === 'CABLE_PULLEY' ||
    equipmentRaw.includes('cable') ||
    /cable|crossover|pushdown|face_pull|кроссовер|на блоке|блочн/.test(combined);
  if (isCable) {
    if (
      (typeof pulleyOriginY === 'number' && pulleyOriginY >= 165) ||
      /pushdown|face_pull|cable_fly(?!_low)|crossover|wood_chop|cable_crunch|straight_arm|high_pulley|верхн.*блок|сверху/.test(
        combined,
      )
    ) {
      return 'cable_high';
    }
    if (
      (typeof pulleyOriginY === 'number' && pulleyOriginY <= 65) ||
      /cable_lateral|cable_curl|cable_row|seated_row|cable_fly_low|pull_through|kickback|cable_upright|cable_shrug|cable_hip|low_pulley|нижн.*блок|снизу|горизонтальн.*блок/.test(
        combined,
      )
    ) {
      return 'cable_low';
    }
    return 'cable_mid';
  }

  // 8. EZ-гриф и гиря
  if (/\bez\b|ez_bar|ez_curl|reverse_ez|ez-гриф|w-гриф|французск.*жим/.test(combined)) return 'ez_bar';
  if (/kettlebell|\bkb_|гир[яиею]/.test(combined) || equipmentRaw.includes('kettlebell')) return 'kettlebell';

  // 9. Свободные веса (гантели / штанга) и тренажёры
  if (
    equipmentRaw.includes('dumbbell') ||
    /\bdb\b|_db\b|^db_|dumbbell|гантел|hammer_curl|lateral_raise|concentration_curl|zottman|arnold_press|goblet/.test(
      combined,
    )
  ) {
    return 'dumbbell';
  }
  if (
    equipmentRaw.includes('barbell') ||
    equipmentRaw.includes('plate') ||
    /\bbb\b|_bb\b|_bar\b|barbell|штанг|squat|deadlift|snatch|clean|jerk|good_morning|t_bar|tbar|landmine|overhead_press|\bohp\b|push_press|shrug/.test(
      combined,
    )
  ) {
    // Различаем приседания/отжимания/выпады с собственным весом
    if (equipmentRaw.includes('bodyweight') || /air_squat|bodyweight_squat|pistol_squat|собственн/.test(combined)) {
      return 'bodyweight';
    }
    return 'barbell';
  }
  if (equipmentRaw.includes('machine') || loadSourceType === 'LEVER_MACHINE') {
    if (/press|жим/.test(combined) && /chest|груд/.test(combined)) return 'flat_bench';
    if (/row|тяг/.test(combined)) return 'cable_low';
    if (/squat|присед/.test(combined)) return 'smith_hack';
    return 'cable_mid';
  }
  if (equipmentRaw.includes('band')) {
    return 'cable_mid';
  }

  return 'bodyweight';
}

/**
 * Детерминированно определяет 3D-архетип оборудования (`EquipmentArchetype3D`)
 * по slug/catalogId, объекту `ExerciseBiomechanicsConfig` или записи `Exercise` из каталога.
 */
export function getEquipmentArchetypeForExercise(
  slugOrConfig: string | ExerciseBiomechanicsConfig | Exercise,
): EquipmentArchetype3D {
  if (typeof slugOrConfig === 'string') {
    const raw = slugOrConfig.trim();
    const { bySlug } = syncFlagshipSnapshot();
    const canonical = resolveBiomech3DSlug(raw);
    const flagship = bySlug.get(raw) ?? bySlug.get(canonical);
    if (flagship) {
      return getEquipmentArchetypeForExercise(flagship);
    }
    const src = getCatalogSourceMap().get(raw) ?? getCatalogSourceMap().get(normalizeCatalogSlug(raw));
    if (src) {
      return classifyEquipmentArchetypeFromText(
        src.exercise.id,
        src.exercise.name || '',
        equipmentTextOf(src.exercise.equipment),
        String(src.exercise.movementPattern || ''),
        src.source,
      );
    }
    return classifyEquipmentArchetypeFromText(raw, '', '', '', 'main');
  }

  if ('kinematic_model' in slugOrConfig) {
    const cfg = slugOrConfig as ExerciseBiomechanicsConfig & { equipmentArchetype?: EquipmentArchetype3D };
    if (cfg.equipmentArchetype) return cfg.equipmentArchetype;
    return classifyEquipmentArchetypeFromText(
      cfg.slug,
      `${cfg.name_ru || ''} ${cfg.name_en || ''}`,
      cfg.category || '',
      cfg.kinematic_model?.pattern || '',
      'flagship',
      cfg.load_source?.type,
      cfg.load_source?.pulley_origin_cm?.y,
    );
  }

  const ex = slugOrConfig as Exercise;
  const source: 'main' | 'arm' = getArmIdSet().has(ex.id) ? 'arm' : 'main';
  return classifyEquipmentArchetypeFromText(
    ex.id,
    ex.name || '',
    equipmentTextOf(ex.equipment),
    String(ex.movementPattern || ''),
    source,
  );
}

// ── Определение дисциплины Catalog3DDiscipline ──

function classifyDiscipline(
  id: string,
  name: string,
  pattern: string,
  source: 'main' | 'arm' | 'flagship',
  bio?: ExerciseBio,
  flagshipDisciplines?: DisciplineProfile[],
): Catalog3DDiscipline {
  const combined = `${id.toLowerCase()} ${name.toLowerCase()} ${pattern.toLowerCase()}`;

  if (source === 'arm') return 'ARM';
  if (
    /rolling_thunder|hub_pinch|wrist_roller|armwrestl|toproll|hook_drag|pronation_belt|pronation_strap|apollon_axle|армрестл|армлифт/.test(
      combined,
    )
  ) {
    return 'ARM';
  }
  if (
    bio?.category === 'rehab' ||
    /rehab|rotator|external_rotation|internal_rotation|bird_dog|dead_bug|clamshell|mcgill|face_pull_band|band_pull_apart|реабилитац|ротаторн|лфк/.test(
      combined,
    )
  ) {
    return 'REHAB';
  }
  if (
    bio?.category === 'strongman' ||
    /atlas_stone|stone_lift|natural_stone|log_press|strongman_log|yoke_walk|farmer_walk|farmers_walk|farmer_hold|sled_push|sled_drag|tire_flip|keg_|sandbag_|husafell|frame_carry|axle_press|axle_deadlift|circus_db|conan_wheel|duck_walk|viking_press|стронгмен|атлас|лог-пресс/.test(
      combined,
    )
  ) {
    return 'STRONGMAN';
  }
  if (
    bio?.category === 'weightlifting' ||
    /snatch|\bclean\b|clean_pull|clean_and_jerk|power_clean|hang_clean|split_jerk|push_jerk|push_press|overhead_squat|sots_press|рывок|толчок|взятие на грудь/.test(
      combined,
    ) ||
    (flagshipDisciplines &&
      flagshipDisciplines.includes('WEIGHTLIFTING') &&
      !flagshipDisciplines.includes('BODYBUILDING'))
  ) {
    return 'WEIGHTLIFTING';
  }
  if (
    bio?.category === 'powerlifting' ||
    /barbell_back_squat|conventional_deadlift|sumo_deadlift|sumo_dl|barbell_bench_press_flat|competition_bench|paused_back_squat|board_press|bench_board|deficit_deadlift|deadlift_deficit|block_pull|rack_pull|pin_squat|box_squat|spoto_press|paused_deadlift|good_morning|^squat$|^deadlift$|^bench_bar$/.test(
      combined,
    ) ||
    (flagshipDisciplines &&
      flagshipDisciplines.includes('POWERLIFTING') &&
      !flagshipDisciplines.includes('BODYBUILDING'))
  ) {
    return 'POWERLIFTING';
  }
  return 'BODYBUILDING';
}

// ── Синтез мышечных пучков из реального MUSCLE_CATALOG ──

function makeBundle(bundleId: string, weight: number): MuscleBundleConfig | null {
  const def = MUSCLE_BY_ID[bundleId];
  if (!def) return null;
  return {
    bundle_id: def.id,
    group_id: def.groupId,
    layer: def.layer,
    joints: [...def.joints],
    pcsa_weight: Math.max(0.05, Math.round(weight * 100) / 100),
    moment_arm_curve: def.defaultMomentArm.map((p) => ({ jointAngle: p.jointAngle, armCm: p.armCm })),
    length_tension_curve: def.defaultLengthTension.map((p) => ({
      normLength: p.normLength,
      forceFactor: p.forceFactor,
    })),
    biarticular_flag: def.biarticular,
  };
}

function buildMuscleBundles(ex: Exercise, archetype: EquipmentArchetype3D, bio?: ExerciseBio): MuscleBundleConfig[] {
  const weights = new Map<string, number>();
  const add = (id: string, w: number) => {
    if (!MUSCLE_BY_ID[id]) return;
    weights.set(id, Math.max(weights.get(id) ?? 0, w));
  };

  const pat = String(ex.movementPattern || '').toLowerCase();
  const group = broadMuscleGroupOf(ex.group);
  const text = `${ex.id} ${ex.name || ''} ${ex.targetMuscle || ''}`.toLowerCase();

  // 1. Точная маршрутизация по паттерну и целевой зоне
  if (pat === 'incline_push' || archetype === 'incline_bench') {
    add('pectoralis_major_clavicularis', 0.36);
    add('pectoralis_major_sternocostalis', 0.24);
    add('deltoideus_anterior', 0.24);
    add('triceps_brachii_lateralis', 0.16);
    add('triceps_brachii_longum', 0.14);
    add('triceps_brachii_medialis', 0.12);
  } else if (
    pat === 'decline_push' ||
    pat === 'dip_push' ||
    archetype === 'decline_bench' ||
    archetype === 'dip_station'
  ) {
    add('pectoralis_major_abdominalis', 0.34);
    add('pectoralis_major_sternocostalis', 0.3);
    add('deltoideus_anterior', 0.16);
    add('triceps_brachii_lateralis', 0.24);
    add('triceps_brachii_longum', 0.2);
    add('triceps_brachii_medialis', 0.16);
    if (/tricep|трицепс/.test(text)) {
      add('triceps_brachii_lateralis', 0.38);
      add('triceps_brachii_longum', 0.32);
      add('triceps_brachii_medialis', 0.26);
    }
  } else if (pat === 'isolation_chest' || archetype === 'pec_deck') {
    add('pectoralis_major_sternocostalis', 0.42);
    add('pectoralis_major_clavicularis', 0.26);
    add('pectoralis_major_abdominalis', 0.2);
    add('deltoideus_anterior', 0.16);
  } else if (pat === 'horizontal_push') {
    add('pectoralis_major_sternocostalis', 0.36);
    add('pectoralis_major_clavicularis', 0.22);
    add('pectoralis_major_abdominalis', 0.14);
    add('deltoideus_anterior', 0.2);
    add('triceps_brachii_lateralis', 0.18);
    add('triceps_brachii_longum', 0.16);
    add('triceps_brachii_medialis', 0.12);
    if (/close|узк|трицепс/.test(text)) {
      add('triceps_brachii_lateralis', 0.36);
      add('triceps_brachii_medialis', 0.26);
      add('triceps_brachii_longum', 0.28);
    }
  } else if (pat === 'vertical_push') {
    add('deltoideus_anterior', 0.38);
    add('deltoideus_lateralis', 0.28);
    add('triceps_brachii_longum', 0.22);
    add('triceps_brachii_lateralis', 0.2);
    add('triceps_brachii_medialis', 0.14);
    add('trapezius_upper', 0.16);
    add('pectoralis_major_clavicularis', 0.14);
  } else if (pat === 'vertical_pull' || archetype === 'lat_pulldown' || archetype === 'pullup_rig') {
    if (group === 'core' || /hanging_leg|knee_raise|toes_to_bar|пресс|ног в висе/.test(text)) {
      add('rectus_femoris', 0.32);
      add('erector_spinae_lumbar', 0.28);
      add('latissimus_dorsi_inferior', 0.2);
      add('gluteus_medius', 0.18);
    } else {
      add('latissimus_dorsi_inferior', 0.38);
      add('latissimus_dorsi_superior', 0.32);
      add('trapezius_lower', 0.18);
      add('trapezius_middle', 0.16);
      add('biceps_brachii_longum', 0.18);
      add('brachialis', 0.16);
      add('deltoideus_posterior', 0.14);
    }
  } else if (pat === 'horizontal_pull') {
    add('latissimus_dorsi_superior', 0.34);
    add('latissimus_dorsi_inferior', 0.24);
    add('trapezius_middle', 0.3);
    add('trapezius_lower', 0.18);
    add('deltoideus_posterior', 0.22);
    add('erector_spinae_thoracicus', 0.22);
    add('erector_spinae_lumbar', 0.18);
    add('biceps_brachii_longum', 0.16);
    add('brachialis', 0.16);
  } else if (pat === 'isolation_back') {
    if (/shrug|шраг|трапец/.test(text)) {
      add('trapezius_upper', 0.48);
      add('trapezius_middle', 0.26);
      add('erector_spinae_thoracicus', 0.18);
    } else if (/pullover|пуловер|straight_arm|прямыми рук/.test(text)) {
      add('latissimus_dorsi_inferior', 0.4);
      add('latissimus_dorsi_superior', 0.32);
      add('triceps_brachii_longum', 0.18);
      add('pectoralis_major_sternocostalis', 0.14);
    } else {
      add('erector_spinae_lumbar', 0.42);
      add('erector_spinae_thoracicus', 0.32);
      add('trapezius_middle', 0.24);
      add('latissimus_dorsi_superior', 0.22);
      add('gluteus_maximus_superior', 0.22);
    }
  } else if (pat === 'isolation_shoulders' || pat === 'shoulder_internal') {
    if (/rear|face_pull|reverse|задн|ротатор|external_rot|internal_rot/.test(text)) {
      add('deltoideus_posterior', 0.44);
      add('trapezius_middle', 0.26);
      add('trapezius_lower', 0.18);
      add('deltoideus_lateralis', 0.14);
    } else if (/front|передн/.test(text)) {
      add('deltoideus_anterior', 0.46);
      add('deltoideus_lateralis', 0.22);
      add('pectoralis_major_clavicularis', 0.16);
    } else {
      add('deltoideus_lateralis', 0.48);
      add('deltoideus_anterior', 0.2);
      add('deltoideus_posterior', 0.16);
      add('trapezius_upper', 0.2);
    }
  } else if (pat === 'squat' || pat === 'glute_squat' || archetype === 'leg_press' || archetype === 'smith_hack') {
    add('vastus_lateralis', 0.36);
    add('vastus_medialis', 0.26);
    add('vastus_intermedius', 0.16);
    add('rectus_femoris', 0.18);
    add('gluteus_maximus_superior', pat === 'glute_squat' ? 0.44 : 0.34);
    add('gluteus_maximus_inferior', pat === 'glute_squat' ? 0.46 : 0.38);
    add('adductor_magnus', 0.28);
    add('erector_spinae_lumbar', archetype === 'leg_press' ? 0.18 : 0.44);
    add('erector_spinae_thoracicus', archetype === 'leg_press' ? 0.12 : 0.28);
    add('biceps_femoris_longum', 0.14);
  } else if (pat === 'lunge' || archetype === 'split_squat_stand') {
    add('vastus_lateralis', 0.34);
    add('vastus_medialis', 0.26);
    add('rectus_femoris', 0.2);
    add('gluteus_maximus_superior', 0.38);
    add('gluteus_maximus_inferior', 0.36);
    add('gluteus_medius', 0.28);
    add('adductor_magnus', 0.22);
    add('biceps_femoris_longum', 0.18);
  } else if (pat === 'hinge' || archetype === 'hyperextension') {
    if (/hip_thrust|glute_bridge|мост|ягодичн/.test(text)) {
      add('gluteus_maximus_superior', 0.46);
      add('gluteus_maximus_inferior', 0.46);
      add('gluteus_medius', 0.26);
      add('biceps_femoris_longum', 0.24);
      add('semitendinosus_semimembranosus', 0.2);
      add('erector_spinae_lumbar', 0.24);
    } else {
      add('biceps_femoris_longum', 0.32);
      add('semitendinosus_semimembranosus', 0.32);
      add('gluteus_maximus_superior', 0.4);
      add('gluteus_maximus_inferior', 0.4);
      add('adductor_magnus', 0.24);
      add('erector_spinae_lumbar', 0.54);
      add('erector_spinae_thoracicus', 0.34);
      add('vastus_lateralis', 0.12);
    }
  } else if (pat === 'isolation_legs_quad' || archetype === 'leg_extension') {
    add('vastus_lateralis', 0.38);
    add('vastus_medialis', 0.3);
    add('rectus_femoris', 0.28);
    add('vastus_intermedius', 0.2);
  } else if (pat === 'isolation_legs_ham' || archetype === 'seated_leg_curl' || archetype === 'lying_leg_curl') {
    add('biceps_femoris_longum', 0.34);
    add('biceps_femoris_breve', 0.26);
    add('semitendinosus_semimembranosus', 0.36);
    add('gastrocnemius_medialis', 0.14);
    add('gastrocnemius_lateralis', 0.12);
  } else if (pat === 'isolation_glutes') {
    add('gluteus_maximus_superior', 0.44);
    add('gluteus_maximus_inferior', 0.42);
    add('gluteus_medius', 0.34);
    add('biceps_femoris_longum', 0.18);
  } else if (pat === 'adduction') {
    add('adductor_magnus', 0.54);
    add('gluteus_medius', 0.22);
    add('vastus_medialis', 0.18);
    add('gluteus_maximus_inferior', 0.16);
  } else if (pat === 'isolation_calves' || archetype === 'calf_block') {
    if (/tibialis|передн.*большеберц/.test(text)) {
      add('tibialis_anterior', 0.52);
      add('soleus', 0.2);
      add('gastrocnemius_medialis', 0.14);
    } else if (/seated|сидя/.test(text)) {
      add('soleus', 0.48);
      add('gastrocnemius_medialis', 0.22);
      add('gastrocnemius_lateralis', 0.2);
      add('tibialis_anterior', 0.12);
    } else {
      add('gastrocnemius_medialis', 0.38);
      add('gastrocnemius_lateralis', 0.34);
      add('soleus', 0.34);
      add('tibialis_anterior', 0.12);
    }
  } else if (pat === 'isolation_arms' || pat === 'bicep_curl' || pat === 'hammer_curl') {
    if (/tricep|pushdown|skull|french|kickback|разгибан.*рук|трицепс|французск/.test(text)) {
      add('triceps_brachii_longum', 0.36);
      add('triceps_brachii_lateralis', 0.34);
      add('triceps_brachii_medialis', 0.26);
    } else if (/hammer|reverse|brachial|wrist|forearm|молот|обратн|предплеч|кист/.test(text)) {
      add('brachialis', 0.42);
      add('biceps_brachii_longum', 0.28);
      add('biceps_brachii_breve', 0.22);
    } else {
      add('biceps_brachii_longum', 0.36);
      add('biceps_brachii_breve', 0.3);
      add('brachialis', 0.28);
    }
  } else if (
    /^(cupping|wrist_extension|rising|ulnar_deviation|radial_deviation|pronation|supination|grip_support|grip_pinch|grip_crush)$/.test(
      pat,
    )
  ) {
    add('brachialis', 0.4);
    add('biceps_brachii_longum', 0.3);
    add('biceps_brachii_breve', 0.24);
    add('triceps_brachii_medialis', 0.14);
  } else if (pat === 'side_press') {
    add('pectoralis_major_sternocostalis', 0.34);
    add('deltoideus_anterior', 0.26);
    add('brachialis', 0.28);
    add('biceps_brachii_breve', 0.22);
    add('latissimus_dorsi_superior', 0.18);
  } else if (pat === 'back_drag') {
    add('latissimus_dorsi_superior', 0.36);
    add('latissimus_dorsi_inferior', 0.26);
    add('brachialis', 0.3);
    add('biceps_brachii_longum', 0.26);
    add('deltoideus_posterior', 0.18);
  } else if (pat === 'carry') {
    add('trapezius_upper', 0.36);
    add('erector_spinae_lumbar', 0.34);
    add('erector_spinae_thoracicus', 0.28);
    add('gluteus_medius', 0.26);
    add('brachialis', 0.24);
    add('vastus_lateralis', 0.22);
  } else if (pat === 'core' || pat === 'anti_rotation' || pat === 'rotation' || pat === 'core_anchor') {
    add('erector_spinae_lumbar', 0.36);
    add('erector_spinae_thoracicus', 0.28);
    add('rectus_femoris', 0.24);
    add('gluteus_medius', 0.22);
    add('latissimus_dorsi_inferior', 0.18);
    add('deltoideus_anterior', 0.14);
  } else if (pat === 'legs_anchor') {
    add('vastus_lateralis', 0.34);
    add('gluteus_maximus_superior', 0.34);
    add('gluteus_medius', 0.26);
    add('soleus', 0.2);
  } else {
    // Fallback по широкой группе мышц
    switch (group) {
      case 'chest':
        add('pectoralis_major_sternocostalis', 0.36);
        add('pectoralis_major_clavicularis', 0.22);
        add('deltoideus_anterior', 0.2);
        add('triceps_brachii_lateralis', 0.18);
        break;
      case 'back':
        add('latissimus_dorsi_superior', 0.32);
        add('latissimus_dorsi_inferior', 0.28);
        add('trapezius_middle', 0.24);
        add('erector_spinae_lumbar', 0.24);
        break;
      case 'shoulders':
        add('deltoideus_lateralis', 0.36);
        add('deltoideus_anterior', 0.28);
        add('deltoideus_posterior', 0.22);
        add('trapezius_upper', 0.18);
        break;
      case 'arms':
        add('biceps_brachii_longum', 0.32);
        add('brachialis', 0.28);
        add('triceps_brachii_lateralis', 0.24);
        break;
      case 'core':
        add('erector_spinae_lumbar', 0.36);
        add('erector_spinae_thoracicus', 0.28);
        add('rectus_femoris', 0.22);
        add('gluteus_medius', 0.2);
        break;
      default:
        add('vastus_lateralis', 0.34);
        add('gluteus_maximus_superior', 0.34);
        add('biceps_femoris_longum', 0.24);
        add('erector_spinae_lumbar', 0.24);
        break;
    }
  }

  // 2. Уточнение из EXERCISE_BIOMECHANICS_DB (если есть профиль)
  if (bio) {
    const joinedBio = [...bio.primaryMuscles, ...bio.secondaryMuscles].join(' ').toLowerCase();
    if (/квадрицепс/.test(joinedBio)) add('vastus_lateralis', 0.32);
    if (/ягодич/.test(joinedBio)) add('gluteus_maximus_superior', 0.34);
    if (/бицепс бедра|хамстринг/.test(joinedBio)) add('biceps_femoris_longum', 0.28);
    if (/приводящ/.test(joinedBio)) add('adductor_magnus', 0.26);
    if (/широчайш/.test(joinedBio)) add('latissimus_dorsi_superior', 0.3);
    if (/трапец/.test(joinedBio)) add('trapezius_upper', 0.24);
    if (/груд/.test(joinedBio)) add('pectoralis_major_sternocostalis', 0.3);
    if (/дельт/.test(joinedBio)) add('deltoideus_anterior', 0.24);
    if (/трицепс/.test(joinedBio)) add('triceps_brachii_lateralis', 0.24);
    if (/бицепс(?! бедра)/.test(joinedBio)) add('biceps_brachii_longum', 0.26);
    if (/икр|камбаловид/.test(joinedBio)) add('gastrocnemius_medialis', 0.28);
  }

  const out: MuscleBundleConfig[] = [];
  for (const [id, w] of weights.entries()) {
    const cfg = makeBundle(id, w);
    if (cfg) out.push(cfg);
  }
  if (!out.length) {
    const fb = makeBundle('vastus_lateralis', 0.35);
    if (fb) out.push(fb);
  }
  return out;
}

// ── Синтез кинематической модели и суставных кривых ──

interface KinematicTemplate {
  pattern: string;
  primaryPlane: PlaneView;
  planes: Plane[];
  planeSupport: 'SAGITTAL' | 'FRONTAL' | 'BOTH';
  barAttach: ExerciseKinematicModel['barAttach'];
  barHeights: [number, number, number];
  joints: JointAngle[];
  curves: JointCurve[];
  barPath: Array<{ phasePct: number; xCm: number; yCm: number }>;
  guideAngleDeg?: number;
  defaultLoadRatio: number;
}

function buildKinematicTemplate(
  ex: Exercise,
  archetype: EquipmentArchetype3D,
  discipline: Catalog3DDiscipline,
): KinematicTemplate {
  const pat = String(ex.movementPattern || '').toLowerCase();
  const text = `${ex.id} ${ex.name || ''}`.toLowerCase();

  // Olympic lifts
  if (discipline === 'WEIGHTLIFTING' && /snatch|clean|jerk|рывок|толчок|взятие/.test(text)) {
    return {
      pattern: 'olympic',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: 'HANDS',
      barHeights: [23, 175, 195],
      joints: [
        { joint: 'ANKLE', min_deg: 70, max_deg: 135, target_bottom_deg: 88 },
        { joint: 'KNEE', min_deg: 55, max_deg: 180, target_bottom_deg: 82 },
        { joint: 'HIP', min_deg: 45, max_deg: 180, target_bottom_deg: 72 },
        { joint: 'LUMBAR_L4_L5', min_deg: 160, max_deg: 180, target_bottom_deg: 171 },
        { joint: 'SHOULDER', min_deg: 25, max_deg: 185, target_bottom_deg: 165 },
        { joint: 'ELBOW', min_deg: 60, max_deg: 180, target_bottom_deg: 175 },
      ],
      curves: [
        { joint: 'ANKLE', startDeg: 95, bottomDeg: 88, endDeg: 112 },
        { joint: 'KNEE', startDeg: 112, bottomDeg: 82, endDeg: 172 },
        { joint: 'HIP', startDeg: 78, bottomDeg: 72, endDeg: 172 },
        { joint: 'LUMBAR_L4_L5', startDeg: 174, bottomDeg: 171, endDeg: 178 },
        { joint: 'SHOULDER', startDeg: 40, bottomDeg: 165, endDeg: 175 },
        { joint: 'ELBOW', startDeg: 175, bottomDeg: 168, endDeg: 178 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 35, xCm: -3.0, yCm: 4 },
        { phasePct: 65, xCm: 2.5, yCm: 6 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: 0.9,
    };
  }

  // Squat / Leg Press / Hack Squat
  if (pat === 'squat' || pat === 'glute_squat' || archetype === 'leg_press' || archetype === 'smith_hack') {
    const isFront = /front|goblet|зерхер|zercher|фронтальн|кубков/.test(text);
    const isLegPress = archetype === 'leg_press';
    const isHack = archetype === 'smith_hack';
    return {
      pattern: 'squat',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: isLegPress ? 'ANKLES' : isFront ? 'CLAVICLES' : isHack ? 'SHOULDERS' : 'TRAPEZIUS_C7',
      barHeights: isLegPress ? [95, 55, 95] : [118, 80, 118],
      joints: [
        { joint: 'ANKLE', min_deg: 65, max_deg: 115, target_bottom_deg: 82 },
        { joint: 'KNEE', min_deg: 50, max_deg: 180, target_bottom_deg: isLegPress ? 75 : 66 },
        { joint: 'HIP', min_deg: 45, max_deg: 180, target_bottom_deg: isLegPress ? 82 : 70 },
        { joint: 'LUMBAR_L4_L5', min_deg: 160, max_deg: 180, target_bottom_deg: 173 },
      ],
      curves: [
        { joint: 'ANKLE', startDeg: 108, bottomDeg: 82, endDeg: 108 },
        { joint: 'KNEE', startDeg: 174, bottomDeg: isLegPress ? 75 : 66, endDeg: 174 },
        { joint: 'HIP', startDeg: 170, bottomDeg: isLegPress ? 82 : 70, endDeg: 170 },
        { joint: 'LUMBAR_L4_L5', startDeg: 178, bottomDeg: 173, endDeg: 178 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: 1.0, yCm: -1.5 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      guideAngleDeg: isLegPress || isHack ? 45 : undefined,
      defaultLoadRatio: isLegPress ? 1.6 : 1.0,
    };
  }

  // Lunge / Split squat / Step-up
  if (pat === 'lunge' || archetype === 'split_squat_stand' || archetype === 'plyo_platform') {
    return {
      pattern: 'lunge',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: archetype === 'barbell' ? 'TRAPEZIUS_C7' : 'HANDS',
      barHeights: [85, 52, 85],
      joints: [
        { joint: 'ANKLE', min_deg: 68, max_deg: 118, target_bottom_deg: 84 },
        { joint: 'KNEE', min_deg: 55, max_deg: 180, target_bottom_deg: 78 },
        { joint: 'HIP', min_deg: 50, max_deg: 180, target_bottom_deg: 82 },
        { joint: 'LUMBAR_L4_L5', min_deg: 162, max_deg: 180, target_bottom_deg: 174 },
      ],
      curves: [
        { joint: 'ANKLE', startDeg: 108, bottomDeg: 84, endDeg: 108 },
        { joint: 'KNEE', startDeg: 172, bottomDeg: 78, endDeg: 172 },
        { joint: 'HIP', startDeg: 168, bottomDeg: 82, endDeg: 168 },
        { joint: 'LUMBAR_L4_L5', startDeg: 178, bottomDeg: 174, endDeg: 178 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: 1.5, yCm: -1.0 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: 0.45,
    };
  }

  // Hinge / Deadlift / RDL / Hip Thrust / Hyperextension / Atlas Stone
  if (pat === 'hinge' || archetype === 'hyperextension' || archetype === 'atlas_stone') {
    const isHipThrust = /hip_thrust|glute_bridge|мост/.test(text);
    const isBackLoaded = /good_morning|гуд морнинг|наклон.*штанг/.test(text);
    return {
      pattern: 'hinge',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: isHipThrust ? 'HIPS' : isBackLoaded ? 'TRAPEZIUS_C7' : 'HANDS',
      barHeights: isHipThrust ? [48, 72, 48] : [76, 32, 76],
      joints: [
        { joint: 'ANKLE', min_deg: 72, max_deg: 120, target_bottom_deg: 95 },
        { joint: 'KNEE', min_deg: 90, max_deg: 180, target_bottom_deg: isHipThrust ? 95 : 148 },
        { joint: 'HIP', min_deg: 40, max_deg: 180, target_bottom_deg: isHipThrust ? 105 : 68 },
        { joint: 'LUMBAR_L4_L5', min_deg: 160, max_deg: 180, target_bottom_deg: 170 },
      ],
      curves: [
        { joint: 'ANKLE', startDeg: 105, bottomDeg: 95, endDeg: 105 },
        {
          joint: 'KNEE',
          startDeg: isHipThrust ? 95 : 170,
          bottomDeg: isHipThrust ? 95 : 148,
          endDeg: isHipThrust ? 95 : 170,
        },
        {
          joint: 'HIP',
          startDeg: isHipThrust ? 175 : 172,
          bottomDeg: isHipThrust ? 105 : 68,
          endDeg: isHipThrust ? 175 : 172,
        },
        { joint: 'LUMBAR_L4_L5', startDeg: 178, bottomDeg: 170, endDeg: 178 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: 1.5, yCm: -1.0 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: 1.1,
    };
  }

  // Horizontal / Incline / Decline / Dip / Overhead Press / Strongman Log
  if (
    pat === 'horizontal_push' ||
    pat === 'incline_push' ||
    pat === 'decline_push' ||
    pat === 'dip_push' ||
    pat === 'vertical_push' ||
    archetype === 'strongman_log'
  ) {
    const isVertical = pat === 'vertical_push' || archetype === 'strongman_log';
    const isDip = pat === 'dip_push' || archetype === 'dip_station';
    return {
      pattern: 'press',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: 'HANDS',
      barHeights: isVertical ? [142, 198, 142] : isDip ? [118, 92, 118] : [115, 76, 115],
      joints: [
        { joint: 'SHOULDER', min_deg: 25, max_deg: 185, target_bottom_deg: isVertical ? 168 : 72 },
        { joint: 'ELBOW', min_deg: 40, max_deg: 180, target_bottom_deg: isVertical ? 170 : 88 },
        { joint: 'WRIST', min_deg: 150, max_deg: 200, target_bottom_deg: 178 },
        { joint: 'LUMBAR_L4_L5', min_deg: 162, max_deg: 180, target_bottom_deg: 175 },
      ],
      curves: [
        {
          joint: 'SHOULDER',
          startDeg: isVertical ? 58 : 148,
          bottomDeg: isVertical ? 168 : 72,
          endDeg: isVertical ? 58 : 148,
        },
        {
          joint: 'ELBOW',
          startDeg: isVertical ? 75 : 165,
          bottomDeg: isVertical ? 170 : 88,
          endDeg: isVertical ? 75 : 165,
        },
        { joint: 'WRIST', startDeg: 180, bottomDeg: 178, endDeg: 180 },
        { joint: 'LUMBAR_L4_L5', startDeg: 178, bottomDeg: 175, endDeg: 178 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: isVertical ? -1.5 : 2.0, yCm: 0 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: isVertical ? 0.6 : 0.85,
    };
  }

  // Pulls (vertical / horizontal / back drag)
  if (pat === 'vertical_pull' || pat === 'horizontal_pull' || pat === 'back_drag') {
    const isVert = pat === 'vertical_pull' || archetype === 'lat_pulldown' || archetype === 'pullup_rig';
    return {
      pattern: 'pull',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: 'HANDS',
      barHeights: isVert ? [195, 138, 195] : [68, 96, 68],
      joints: [
        { joint: 'SHOULDER', min_deg: 20, max_deg: 185, target_bottom_deg: isVert ? 78 : 55 },
        { joint: 'ELBOW', min_deg: 40, max_deg: 180, target_bottom_deg: 72 },
        { joint: 'HIP', min_deg: 80, max_deg: 180, target_bottom_deg: isVert ? 168 : 118 },
        { joint: 'LUMBAR_L4_L5', min_deg: 162, max_deg: 180, target_bottom_deg: 174 },
      ],
      curves: [
        { joint: 'SHOULDER', startDeg: isVert ? 168 : 102, bottomDeg: isVert ? 78 : 55, endDeg: isVert ? 168 : 102 },
        { joint: 'ELBOW', startDeg: 168, bottomDeg: 72, endDeg: 168 },
        { joint: 'HIP', startDeg: isVert ? 172 : 122, bottomDeg: isVert ? 168 : 118, endDeg: isVert ? 172 : 122 },
        { joint: 'LUMBAR_L4_L5', startDeg: 176, bottomDeg: 174, endDeg: 176 },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: -1.5, yCm: 1.0 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: 0.75,
    };
  }

  // Curls / Armwrestling / Grip
  if (
    pat === 'bicep_curl' ||
    pat === 'hammer_curl' ||
    archetype === 'preacher_bench' ||
    archetype === 'ez_bar' ||
    archetype === 'arm_implement' ||
    (pat === 'isolation_arms' && !/tricep|pushdown|kickback|разгибан.*рук|трицепс/.test(text))
  ) {
    return {
      pattern: 'curl',
      primaryPlane: 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: 'HANDS',
      barHeights: [78, 128, 78],
      joints: [
        { joint: 'ELBOW', min_deg: 30, max_deg: 175, target_bottom_deg: 46 },
        { joint: 'SHOULDER', min_deg: 10, max_deg: 110, target_bottom_deg: 28 },
        { joint: 'WRIST', min_deg: 145, max_deg: 210, target_bottom_deg: 172 },
      ],
      curves: [
        { joint: 'ELBOW', startDeg: 160, bottomDeg: 46, endDeg: 160 },
        { joint: 'SHOULDER', startDeg: 18, bottomDeg: 28, endDeg: 18 },
        { joint: 'WRIST', startDeg: 180, bottomDeg: 172, endDeg: 180 },
      ],
      barPath: [
        { phasePct: 0, xCm: 8, yCm: 0 },
        { phasePct: 50, xCm: 20, yCm: 4 },
        { phasePct: 100, xCm: 8, yCm: 0 },
      ],
      defaultLoadRatio: 0.35,
    };
  }

  // Leg Extension / Leg Curl / Calves / Adduction
  if (
    pat === 'isolation_legs_quad' ||
    pat === 'isolation_legs_ham' ||
    pat === 'isolation_calves' ||
    pat === 'adduction' ||
    pat === 'isolation_glutes'
  ) {
    const isCalf = pat === 'isolation_calves' || archetype === 'calf_block';
    const isKneeIso = pat === 'isolation_legs_quad' || pat === 'isolation_legs_ham';
    return {
      pattern: 'isolation',
      primaryPlane: pat === 'adduction' ? 'FRONTAL' : 'SAGITTAL',
      planes: ['SAGITTAL', 'FRONTAL'],
      planeSupport: 'BOTH',
      barAttach: isCalf ? 'SHOULDERS' : 'ANKLES',
      barHeights: isCalf ? [146, 154, 146] : [45, 72, 45],
      joints: [
        { joint: 'ANKLE', min_deg: 65, max_deg: 140, target_bottom_deg: isCalf ? 128 : 96 },
        { joint: 'KNEE', min_deg: 45, max_deg: 180, target_bottom_deg: isKneeIso ? 82 : 168 },
        { joint: 'HIP', min_deg: 70, max_deg: 180, target_bottom_deg: isKneeIso ? 105 : 168 },
      ],
      curves: [
        { joint: 'ANKLE', startDeg: isCalf ? 82 : 96, bottomDeg: isCalf ? 128 : 96, endDeg: isCalf ? 82 : 96 },
        {
          joint: 'KNEE',
          startDeg: isKneeIso ? 170 : 172,
          bottomDeg: isKneeIso ? 82 : 168,
          endDeg: isKneeIso ? 170 : 172,
        },
        {
          joint: 'HIP',
          startDeg: isKneeIso ? 105 : 172,
          bottomDeg: isKneeIso ? 105 : 168,
          endDeg: isKneeIso ? 105 : 172,
        },
      ],
      barPath: [
        { phasePct: 0, xCm: 0, yCm: 0 },
        { phasePct: 50, xCm: 0.5, yCm: 2 },
        { phasePct: 100, xCm: 0, yCm: 0 },
      ],
      defaultLoadRatio: 0.5,
    };
  }

  // Isolation Chest / Shoulders / Triceps / Core / Carry / Rotation
  const isFrontal = pat === 'isolation_shoulders' || pat === 'isolation_chest' || archetype === 'pec_deck';
  return {
    pattern: 'isolation',
    primaryPlane: isFrontal ? 'FRONTAL' : 'SAGITTAL',
    planes: ['SAGITTAL', 'FRONTAL'],
    planeSupport: 'BOTH',
    barAttach: 'HANDS',
    barHeights: [92, 132, 92],
    joints: [
      { joint: 'SHOULDER', min_deg: 15, max_deg: 175, target_bottom_deg: 92 },
      { joint: 'ELBOW', min_deg: 45, max_deg: 180, target_bottom_deg: 145 },
      { joint: 'LUMBAR_L4_L5', min_deg: 162, max_deg: 180, target_bottom_deg: 176 },
    ],
    curves: [
      { joint: 'SHOULDER', startDeg: 22, bottomDeg: 92, endDeg: 22 },
      { joint: 'ELBOW', startDeg: 155, bottomDeg: 145, endDeg: 155 },
      { joint: 'LUMBAR_L4_L5', startDeg: 178, bottomDeg: 176, endDeg: 178 },
    ],
    barPath: [
      { phasePct: 0, xCm: 10, yCm: 0 },
      { phasePct: 50, xCm: 18, yCm: 2 },
      { phasePct: 100, xCm: 10, yCm: 0 },
    ],
    defaultLoadRatio: 0.3,
  };
}

function loadSourceForArchetype(
  archetype: EquipmentArchetype3D,
  rawEq: string,
): ExerciseBiomechanicsConfig['load_source'] {
  if (archetype === 'cable_high' || archetype === 'lat_pulldown') {
    return {
      type: 'CABLE_PULLEY',
      supported_types: ['CABLE_PULLEY', 'FREE_WEIGHT', 'LEVER_MACHINE'],
      pulley_origin_cm: { x: 15, y: 215 },
    };
  }
  if (archetype === 'cable_low') {
    return {
      type: 'CABLE_PULLEY',
      supported_types: ['CABLE_PULLEY', 'FREE_WEIGHT', 'LEVER_MACHINE'],
      pulley_origin_cm: { x: 35, y: 25 },
    };
  }
  if (archetype === 'cable_mid') {
    return {
      type: 'CABLE_PULLEY',
      supported_types: ['CABLE_PULLEY', 'FREE_WEIGHT', 'LEVER_MACHINE'],
      pulley_origin_cm: { x: 45, y: 120 },
    };
  }
  if (
    archetype === 'leg_press' ||
    archetype === 'smith_hack' ||
    archetype === 'leg_extension' ||
    archetype === 'seated_leg_curl' ||
    archetype === 'lying_leg_curl' ||
    archetype === 'pec_deck' ||
    rawEq.includes('machine') ||
    rawEq.includes('smith')
  ) {
    return {
      type: 'LEVER_MACHINE',
      supported_types: ['LEVER_MACHINE', 'CABLE_PULLEY', 'FREE_WEIGHT'],
      pulley_origin_cm: archetype === 'leg_press' || archetype === 'smith_hack' ? { x: -20, y: 80 } : { x: 0, y: 55 },
    };
  }
  return {
    type: 'FREE_WEIGHT',
    supported_types: ['FREE_WEIGHT', 'CABLE_PULLEY', 'LEVER_MACHINE'],
  };
}

function categoryForArchetype(archetype: EquipmentArchetype3D, rawEq: string): string {
  if (archetype === 'bodyweight' || archetype === 'pullup_rig' || archetype === 'dip_station') return 'bodyweight';
  if (
    archetype === 'cable_high' ||
    archetype === 'cable_low' ||
    archetype === 'cable_mid' ||
    archetype === 'lat_pulldown'
  )
    return 'cable';
  if (
    archetype === 'leg_press' ||
    archetype === 'smith_hack' ||
    archetype === 'leg_extension' ||
    archetype === 'seated_leg_curl' ||
    archetype === 'lying_leg_curl' ||
    archetype === 'pec_deck'
  ) {
    return 'machine';
  }
  if (archetype === 'dumbbell') return 'dumbbell';
  if (archetype === 'kettlebell') return 'kettlebell';
  if (archetype === 'arm_implement') return 'arm';
  if (archetype === 'strongman_log' || archetype === 'atlas_stone') return 'strongman';
  if (rawEq.includes('dumbbell')) return 'dumbbell';
  return 'barbell';
}

function supportedDisciplinesFor(discipline: Catalog3DDiscipline): DisciplineProfile[] {
  if (discipline === 'WEIGHTLIFTING') return ['WEIGHTLIFTING', 'BODYBUILDING', 'POWERLIFTING'];
  if (discipline === 'POWERLIFTING') return ['POWERLIFTING', 'BODYBUILDING'];
  return ['BODYBUILDING', 'POWERLIFTING'];
}

function synthesizeConfigFromExercise(ex: Exercise, slug: string, source: 'main' | 'arm'): ResolvedBiomechConfig {
  const bio = findBioForExercise(ex);
  const rawEq = equipmentTextOf(ex.equipment);
  const archetype = classifyEquipmentArchetypeFromText(
    ex.id,
    ex.name || '',
    rawEq,
    String(ex.movementPattern || ''),
    source,
  );
  const discipline = classifyDiscipline(ex.id, ex.name || '', String(ex.movementPattern || ''), source, bio);
  const km = buildKinematicTemplate(ex, archetype, discipline);
  const loadSource = loadSourceForArchetype(archetype, rawEq);
  const bundles = buildMuscleBundles(ex, archetype, bio);
  const unilateral = bio?.isUnilateral ?? isUnilateralText(`${ex.id} ${ex.name || ''}`);

  const cfg: ResolvedBiomechConfig = {
    id: `ex_cat_${slug}_001`,
    slug,
    version: 1,
    name_ru: ex.name || humanizeIdToEn(slug),
    name_en: humanizeIdToEn(ex.id || slug),
    category: categoryForArchetype(archetype, rawEq),
    planes: km.planes,
    plane_support: km.planeSupport,
    bar_attachment: km.barAttach,
    default_load_ratio: km.defaultLoadRatio,
    load_source: loadSource,
    supported_disciplines: supportedDisciplinesFor(discipline),
    active_joints: km.joints,
    muscle_bundles: bundles,
    error_rules: {
      butt_wink_delta_deg: 7.5,
      bar_drift_max_cm: 4.5,
      heel_lift_max_cm: 1.5,
      good_morning_hip_rise_ratio: 1.75,
      knee_valgus_max_deg: 5.0,
      max_shear_force_newtons: 1800.0,
      max_shear_force_rehab_newtons: 1200.0,
      elbow_flare_max_deg: 75.0,
      forearm_stack_max_deg: 12.0,
      wrist_extension_max_deg: 25.0,
      thoracic_kyphosis_max_delta_deg: 10.0,
      pelvic_tilt_max_delta_deg: 10.0,
      cervical_hyperextension_max_deg: 15.0,
      scapular_elevation_max_cm: 3.0,
      ankle_pronation_max_deg: 8.0,
    },
    geometry_modifiers: GEOMETRY_MODIFIERS_DEFAULT,
    scoring_weights: { ...SCORING_WEIGHTS_DEFAULT },
    what_if_knobs: {
      heel_elevation_cm: { min: 0.0, max: 3.5, step: 0.5 },
      bar_position: km.pattern === 'squat' ? ['HIGH_BAR', 'LOW_BAR', 'FRONT'] : ['STANDARD'],
      stance_width: ['NARROW', 'SHOULDER_WIDTH', 'WIDE'],
    },
    bb_profile: {
      target_eccentric_sec: [2.0, 4.0],
      min_pause_stretch_ms: 500,
      bounce_accel_threshold_mps2: 4.5,
      smh_fiber_length_threshold: 0.7,
      max_momentum_ratio_pct: 20.0,
      supports_lengthened_partials: true,
    },
    pl_profile: {
      federation_ruleset: 'IPF_STANDARD',
      require_parallel_depth: km.pattern === 'squat',
      min_bench_pause_ms: 500,
      max_pause_velocity_mps: 0.02,
      detect_hitching_or_ramping: km.pattern === 'hinge',
      enable_audio_commands: discipline === 'POWERLIFTING',
    },
    wl_profile: {
      bar_path_mode: 'S_CURVE',
      max_bar_loop_cm: 6.0,
      early_arm_bend_max_deg: 15.0,
      max_catch_drop_cm: 12.0,
      detect_press_out_iwf: discipline === 'WEIGHTLIFTING',
    },
    rehab_safe_limits: {
      max_shear_force_rehab_newtons: 1200.0,
      max_knee_flexion_rehab_deg: 95.0,
    },
    kinematic_model: {
      pattern: km.pattern,
      ...(typeof km.guideAngleDeg === 'number' ? { guideAngleDeg: km.guideAngleDeg } : {}),
      primaryPlane: km.primaryPlane,
      jointCurves: km.curves,
      barPath: km.barPath,
      barAttach: km.barAttach,
      barStartHeightCm: km.barHeights[0],
      barBottomHeightCm: km.barHeights[1],
      barEndHeightCm: km.barHeights[2],
      bilateral: !unilateral,
    },
    equipmentArchetype: archetype,
  };

  return cfg;
}

function enrichFlagship(cfg: ExerciseBiomechanicsConfig): ResolvedBiomechConfig {
  const key = `${cfg.slug}:${cfg.version}:${cfg.id}`;
  const hit = enrichedFlagshipCache.get(key);
  if (hit) return hit;
  const archetype = getEquipmentArchetypeForExercise(cfg);
  const enriched: ResolvedBiomechConfig = { ...cfg, equipmentArchetype: archetype };
  enrichedFlagshipCache.set(key, enriched);
  return enriched;
}

// ── Публичный API ──

/**
 * Разрешает любой `catalogId` из `EXERCISE_CATALOG_FULL` / `ARM_EXERCISES` в валидный 3D-slug
 * (100% покрытие, 0 null).
 */
export function resolveBiomech3DSlug(catalogId: string): string {
  const { slugSet } = syncFlagshipSnapshot();
  return resolveBiomech3DSlugForCatalog(catalogId, slugSet);
}

/**
 * Возвращает конфигурацию упражнения, ТОЛЬКО если `slugOrCatalogId` соответствует
 * флагманской/пользовательской конфигурации или известному упражнению из
 * `EXERCISE_CATALOG_FULL` / `ARM_EXERCISES`. Для несуществующих строк возвращает `undefined`.
 */
export function resolveKnownCatalogExerciseToBiomechConfig(slugOrCatalogId: string): ResolvedBiomechConfig | undefined {
  const raw = String(slugOrCatalogId || '').trim();
  if (!raw) return undefined;

  const { bySlug, slugSet } = syncFlagshipSnapshot();

  // 1. Прямое совпадение с флагманом/custom/OTA
  const directFlagship = bySlug.get(raw);
  if (directFlagship) return enrichFlagship(directFlagship);

  // 2. Разрешение через карту 3D-алиасов → флагман
  const resolvedSlug = resolveBiomech3DSlugForCatalog(raw, slugSet);
  const mappedFlagship = bySlug.get(resolvedSlug);
  if (mappedFlagship) return enrichFlagship(mappedFlagship);

  // 3. Поиск в основном каталоге и каталоге армспорта
  const catalogMap = getCatalogSourceMap();
  const normalized = normalizeCatalogSlug(raw);
  const src = catalogMap.get(raw) ?? catalogMap.get(normalized) ?? catalogMap.get(resolvedSlug);
  if (!src) return undefined;

  const cacheKey = resolvedSlug;
  const cached = synthesizedConfigCache.get(cacheKey);
  if (cached) return cached;

  const synthesized = synthesizeConfigFromExercise(src.exercise, resolvedSlug, src.source);
  synthesizedConfigCache.set(cacheKey, synthesized);
  return synthesized;
}

/**
 * Универсальный резолвер 3D-конфигурации для любого slug или catalogId:
 * - если соответствует флагману в `getExerciseCatalog()` — возвращает его (с `equipmentArchetype`);
 * - если соответствует упражнению из `EXERCISE_CATALOG_FULL` или `ARM_EXERCISES` — детерминированно
 *   синтезирует полную физически валидную конфигурацию;
 * - для произвольной неизвестной строки — детерминированно синтезирует безопасную базовую конфигурацию.
 */
export function resolveAnyExerciseToBiomechConfig(slugOrCatalogId: string): ResolvedBiomechConfig {
  const known = resolveKnownCatalogExerciseToBiomechConfig(slugOrCatalogId);
  if (known) return known;

  const cleanSlug = normalizeCatalogSlug(slugOrCatalogId) || 'barbell_back_squat_high_bar';
  const cached = synthesizedConfigCache.get(`__fallback__:${cleanSlug}`);
  if (cached) return cached;

  const syntheticExercise: Exercise = {
    id: cleanSlug,
    name: humanizeIdToEn(cleanSlug),
    group: 'legs',
    type: 'compound',
    equipment: 'barbell',
    difficulty: 'intermediate',
    jointStress: 'med',
    fatigueCost: 5,
    targetMuscle: '',
    order: 1,
    substitutionGroup: 'general',
    movementPattern: 'squat',
    canReplace: [],
    cannotReplace: [],
    technique: '',
    pauseSeconds: 0,
    peakContraction: false,
    stretchPhase: false,
    comments: '',
  };
  const cfg = synthesizeConfigFromExercise(syntheticExercise, cleanSlug, 'main');
  synthesizedConfigCache.set(`__fallback__:${cleanSlug}`, cfg);
  return cfg;
}

/**
 * Объединённый каталог всех 3D-упражнений BodyBuildHealth:
 * все флагманские конфигурации из `getExerciseCatalog()` (32 → 64+)
 * + все 681+ упражнений из `EXERCISE_CATALOG_FULL`
 * + все уникальные упражнения из `ARM_EXERCISES`,
 * чисто дедуплицированные по каноническому slug с сохранением всех 32 исходных slug.
 */
export function listAll3DBiomechExercises(): readonly Catalog3DEntry[] {
  const { catalog, slugSet } = syncFlagshipSnapshot();
  if (cachedAllEntries) return cachedAllEntries;

  const entries: Catalog3DEntry[] = [];
  const seenSlugs = new Set<string>();

  // Обратная карта флагманский slug → основной catalogId (для привязки catalogId к флагману)
  const flagshipToCatalogId = new Map<string, string>();
  for (const [catId, fSlug] of Object.entries(EXERCISE_BIOMECH_3D_MAP)) {
    if (!flagshipToCatalogId.has(fSlug)) flagshipToCatalogId.set(fSlug, catId);
  }
  for (const [catId, candidates] of Object.entries(CATALOG_FLAGSHIP_ALIASES)) {
    for (const cand of candidates) {
      if (slugSet.has(cand) && !flagshipToCatalogId.has(cand)) {
        flagshipToCatalogId.set(cand, catId);
      }
    }
  }

  // 1. Все флагманы из getExerciseCatalog() (с сохранением всех исходных slug)
  for (const cfg of catalog) {
    if (seenSlugs.has(cfg.slug)) continue;
    seenSlugs.add(cfg.slug);
    const primaryBundleGroup = cfg.muscle_bundles[0]?.group_id ?? 'legs';
    const archetype = getEquipmentArchetypeForExercise(cfg);
    const discipline = classifyDiscipline(
      cfg.slug,
      `${cfg.name_ru || ''} ${cfg.name_en || ''}`,
      cfg.kinematic_model.pattern,
      'flagship',
      undefined,
      cfg.supported_disciplines,
    );
    const catalogId = flagshipToCatalogId.get(cfg.slug) ?? (getCatalogSourceMap().has(cfg.slug) ? cfg.slug : undefined);

    entries.push({
      id: cfg.id,
      slug: cfg.slug,
      nameRu: cfg.name_ru,
      nameEn: cfg.name_en || humanizeIdToEn(cfg.slug),
      discipline,
      pattern: cfg.kinematic_model.pattern,
      muscleGroup: broadMuscleGroupOf(primaryBundleGroup),
      equipmentArchetype: archetype,
      isFlagship: true,
      isUnilateral: cfg.kinematic_model.bilateral === false || isUnilateralText(`${cfg.slug} ${cfg.name_ru}`),
      ...(catalogId ? { catalogId } : {}),
    });
  }

  // 2. Все упражнения из EXERCISE_CATALOG_FULL + ARM_EXERCISES (дедупликация по каноническому slug)
  for (const { exercise: ex, source } of getCatalogSourceMap().values()) {
    const slug = resolveBiomech3DSlugForCatalog(ex.id, slugSet);
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const bio = findBioForExercise(ex);
    const archetype = classifyEquipmentArchetypeFromText(
      ex.id,
      ex.name || '',
      equipmentTextOf(ex.equipment),
      String(ex.movementPattern || ''),
      source,
    );
    const discipline = classifyDiscipline(ex.id, ex.name || '', String(ex.movementPattern || ''), source, bio);
    const unilateral = bio?.isUnilateral ?? isUnilateralText(`${ex.id} ${ex.name || ''}`);

    entries.push({
      id: `ex_cat_${slug}_001`,
      slug,
      nameRu: ex.name || humanizeIdToEn(slug),
      nameEn: humanizeIdToEn(ex.id),
      discipline,
      pattern: String(ex.movementPattern || 'isolation'),
      muscleGroup: broadMuscleGroupOf(ex.group),
      equipmentArchetype: archetype,
      isFlagship: false,
      isUnilateral: unilateral,
      catalogId: ex.id,
    });
  }

  cachedAllEntries = entries;
  return cachedAllEntries;
}
