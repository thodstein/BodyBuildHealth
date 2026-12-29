/**
 * types.ts — общие типы ядра биомеханики (без DOM и React).
 * Единицы: СИ внутри расчётов (м, кг, с, Н, Н·м), наружу плечи сил отдаются в см.
 */

export type Sex = 'MALE' | 'FEMALE';
export type DisciplineProfile = 'BODYBUILDING' | 'POWERLIFTING' | 'WEIGHTLIFTING';
export type Plane = 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'BOTH';
export type LoadSourceType = 'FREE_WEIGHT' | 'CABLE_PULLEY' | 'LEVER_MACHINE';
/** 7 исходных суставов движка (основные кривые каталога упражнений). */
export const LEGACY_JOINT_KEYS = ['ANKLE', 'KNEE', 'HIP', 'LUMBAR_L4_L5', 'SHOULDER', 'ELBOW', 'WRIST'] as const;
export type LegacyJointKey = (typeof LEGACY_JOINT_KEYS)[number];
/** Все 35 суставов/DOF-групп полного тела (синхронно с src/data/biomechanics/full-body-joints.json). */
export type FullBodyJointKey =
  | 'TEMPOROMANDIBULAR'
  | 'CRANIO_CERVICAL'
  | 'ATLANTO_AXIAL'
  | 'CERVICAL_SPINE'
  | 'THORACIC_SPINE'
  | 'LUMBAR_SPINE'
  | 'LUMBAR_L4_L5'
  | 'COSTOVERTEBRAL'
  | 'SACROILIAC'
  | 'PUBIC_SYMPHYSIS'
  | 'STERNOCLAVICULAR'
  | 'ACROMIOCLAVICULAR'
  | 'SCAPULOTHORACIC'
  | 'SHOULDER'
  | 'ELBOW'
  | 'PROXIMAL_RADIOULNAR'
  | 'DISTAL_RADIOULNAR'
  | 'WRIST'
  | 'THUMB_CMC'
  | 'THUMB_MCP'
  | 'THUMB_IP'
  | 'FINGER_MCP'
  | 'FINGER_PIP'
  | 'FINGER_DIP'
  | 'HIP'
  | 'KNEE'
  | 'PATELLOFEMORAL'
  | 'PROXIMAL_TIBIOFIBULAR'
  | 'DISTAL_TIBIOFIBULAR'
  | 'ANKLE'
  | 'SUBTALAR'
  | 'MIDTARSAL'
  | 'TARSOMETATARSAL'
  | 'MTP'
  | 'TOE_IP';
/** Совместимый алиас: теперь включает все 35 суставов полного тела (7 исходных — подмножество). */
export type JointKey = FullBodyJointKey;
export type MuscleLayer = 'SUPERFICIAL' | 'DEEP';
export type MuscleMode = 'ECCENTRIC' | 'ISOMETRIC' | 'CONCENTRIC';
export type PlaneView = 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL';
export type FrameTimestampsMode = 'PTS_VFR';
export type SyncStatus = 'LOCAL_ONLY' | 'PENDING_SYNC' | 'SYNCED';
export type ScreenSide = 'LEFT' | 'RIGHT';

export interface Vec2 {
  x: number;
  y: number;
}
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Точка MediaPipe Pose (33 точки). x/y — нормализованные пиксели кадра, z — относительная глубина, world — метры. */
export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
  presence?: number;
}

export interface PoseFrame {
  /** Аппаратный PTS кадра в миллисекундах (НЕ номер кадра / fps). */
  tMs: number;
  landmarks: PoseLandmark[];
  /** 3D-координаты в метрах (MediaPipe world_landmarks), начало — центр таза. */
  worldLandmarks?: PoseLandmark[];
  width?: number;
  height?: number;
}

export interface Anthropometry {
  sex: Sex;
  heightCm: number;
  bodyWeightKg: number;
  shankCm: number;
  thighCm: number;
  torsoCm: number;
  upperArmCm: number;
  forearmCm: number;
  /** Опциональные ширины для фронтальной геометрии, см. */
  shoulderWidthCm?: number;
  hipWidthCm?: number;
  footLengthCm?: number;
  apeIndex?: number | null;
  source?: 'MANUAL' | 'CV_CALIBRATED';
  updatedAt?: number;
}

export interface MobilityLimits {
  /** Дорсифлексия голеностопа, градусы от нейтрали (0 — нет, 45 — максимум). */
  ankleDorsiflexionDeg: number;
  /** Предел сгибания ТБС (угол бедро–туловище), градусы. */
  hipFlexionMaxDeg: number;
  /** Мобильность грудного отдела/плечевого пояса, градусы. */
  thoracicShoulderMobilityDeg: number;
}

export interface RehabRestrictions {
  zones: Array<'L4_L5' | 'L5_S1' | 'PATELLOFEMORAL' | 'KNEE' | 'SHOULDER_IMPINGEMENT' | 'ELBOW_LIGAMENTS'>;
  /** Пользовательские лимиты (перекрывают дефолтные rehab_safe_limits). */
  maxShearForceRehabN?: number;
  maxCompressionRehabN?: number;
  maxKneeFlexionRehabDeg?: number;
  active?: boolean;
}

export interface EquipmentConfig {
  belt?: boolean;
  kneeSleeves?: boolean;
  wristStraps?: boolean;
  barType?: 'STIFF_POWER_BAR' | 'DEADLIFT_WHIP_BAR' | 'WL_OLYMPIC_BAR';
  benchInclineDeg?: number;
  heelElevationCm?: number;
  stanceWidth?: 'NARROW' | 'SHOULDER_WIDTH' | 'WIDE';
  footFlareDeg?: number;
  gripWidthCm?: number;
  forearmRotation?: 'SUPINATED' | 'NEUTRAL' | 'PRONATED';
  barPosition?: string;
}

export interface JointAngle {
  joint: JointKey;
  min_deg: number;
  max_deg: number;
  target_bottom_deg?: number;
}

export interface CurvePoint {
  jointAngle?: number;
  normLength?: number;
  armCm?: number;
  forceFactor?: number;
}

export interface MuscleBundleConfig {
  bundle_id: string;
  group_id: string;
  layer: MuscleLayer;
  joints: JointKey[];
  pcsa_weight: number;
  moment_arm_curve: Array<{ jointAngle: number; armCm: number }>;
  length_tension_curve: Array<{ normLength: number; forceFactor: number }>;
  biarticular_flag: boolean;
}

export interface ErrorRules {
  butt_wink_delta_deg: number;
  bar_drift_max_cm: number;
  heel_lift_max_cm: number;
  good_morning_hip_rise_ratio: number;
  knee_valgus_max_deg: number;
  max_shear_force_newtons: number;
  max_shear_force_rehab_newtons?: number;
  elbow_flare_max_deg?: number;
  forearm_stack_max_deg?: number;
  wrist_extension_max_deg?: number;
  thoracic_kyphosis_max_delta_deg?: number;
  pelvic_tilt_max_delta_deg?: number;
  cervical_hyperextension_max_deg?: number;
  scapular_elevation_max_cm?: number;
  ankle_pronation_max_deg?: number;
}

/** 6-точечная модель центра давления стоп (ТЗ §6.2): пятки, 1-я и 5-я плюсневые кости × 2 ноги. */
export interface FootCop6Point {
  heelLeftPct: number;
  meta1LeftPct: number;
  meta5LeftPct: number;
  heelRightPct: number;
  meta1RightPct: number;
  meta5RightPct: number;
  /** Индекс пронации/супинации (−100 супинация .. 0 нейтраль .. +100 пронация). */
  pronationIndex: number;
  /** Расчётный угол пронации голеностопа/стопы (градусы; скрининговая модель). */
  anklePronationDeg: number;
  balanceStatus: 'NEUTRAL' | 'PRONATED' | 'SUPINATED' | 'TOE_DIVE' | 'HEEL_HEAVY';
  /** Нормированные веса 0..1 для 3D-маркеров `Biomechanics3DView.footCop6`. */
  weights01: {
    heelL: number;
    heelR: number;
    meta1L: number;
    meta1R: number;
    meta5L: number;
    meta5R: number;
  };
  /** Позиции 6 опорных точек на полу (м) и доля нагрузки (%) — для 3D-маркеров CoP. */
  pointsM: {
    heelL: { x: number; z: number; loadPct: number };
    meta1L: { x: number; z: number; loadPct: number };
    meta5L: { x: number; z: number; loadPct: number };
    heelR: { x: number; z: number; loadPct: number };
    meta1R: { x: number; z: number; loadPct: number };
    meta5R: { x: number; z: number; loadPct: number };
  };
}

export interface GeometryModifiers {
  stance_width?: { narrow_mult: number; wide_mult: number; target_bundle: string };
  foot_flare_deg?: { flare_0_mult: number; flare_30_mult: number; target_bundle: string };
  grip_width?: { narrow_triceps_mult: number; wide_pectoral_mult: number };
  bench_incline_deg?: { incline_30_clavicular_mult: number; flat_sternocostal_mult: number };
  forearm_rotation?: { supinated_biceps_mult: number; pronated_brachialis_mult: number };
}

export interface ScoringWeights {
  trajectory: number;
  safety: number;
  rom: number;
  load_distribution: number;
  tempo_control: number;
}

export interface BbProfile {
  target_eccentric_sec: [number, number];
  min_pause_stretch_ms: number;
  bounce_accel_threshold_mps2: number;
  smh_fiber_length_threshold: number;
  max_momentum_ratio_pct: number;
  supports_lengthened_partials: boolean;
}

export interface PlProfile {
  federation_ruleset: string;
  require_parallel_depth: boolean;
  min_bench_pause_ms: number;
  max_pause_velocity_mps: number;
  detect_hitching_or_ramping: boolean;
  enable_audio_commands: boolean;
}

export interface WlProfile {
  bar_path_mode: string;
  max_bar_loop_cm: number;
  early_arm_bend_max_deg: number;
  max_catch_drop_cm: number;
  detect_press_out_iwf: boolean;
}

export interface RehabSafeLimits {
  max_shear_force_rehab_newtons: number;
  max_knee_flexion_rehab_deg: number;
}

/** Кривая кинематики для симулятора: угол сустава (%) в фазе 0..100. */
export interface JointCurve {
  joint: JointKey;
  /** 0% — старт, 50% — нижняя точка/максимальная флексия, 100% — финиш. */
  startDeg: number;
  bottomDeg: number;
  endDeg: number;
  /** Доп. ключевые точки (фазa 0..100 → градусы), опционально. */
  keys?: Array<{ phasePct: number; deg: number }>;
  /** Направление: увеличение угла в фазе 50% (например, сгибание колена в приседе). */
  note?: string;
}

export interface ExerciseKinematicModel {
  /** Тип движения: squat/hinge/press/pull/curl/isolation/olympic. */
  pattern: string;
  /** Угол наклона направляющих/рычага (0–90°) для кастомных тренажёров (Custom Builder). */
  guideAngleDeg?: number;
  /** Плоскость основной съёмки/симуляции. */
  primaryPlane: PlaneView;
  jointCurves: JointCurve[];
  /** Как движется центр грифа относительно таза по фазе 0..100, см. */
  barPath?: Array<{ phasePct: number; xCm: number; yCm: number }>;
  /** Точка крепления/нагрузки: трапеция, дельты, кисти, стопа и т.д. */
  barAttach: 'TRAPEZIUS_C7' | 'REAR_DELTS' | 'CLAVICLES' | 'HANDS' | 'HIPS' | 'SHOULDERS' | 'ANKLES';
  /** Стартовая/финишная высота грифа относительно пола, см (для расчёта ROM/траектории). */
  barStartHeightCm: number;
  barBottomHeightCm: number;
  barEndHeightCm: number;
  /** Двустороннее упражнение (две ноги/две руки) — по умолчанию true. */
  bilateral?: boolean;
}

export interface ExerciseBiomechanicsConfig {
  id: string;
  slug: string;
  version: number;
  name_ru: string;
  name_en?: string;
  category: string;
  planes: Plane[];
  plane_support: 'SAGITTAL' | 'FRONTAL' | 'BOTH';
  bar_attachment: string;
  default_load_ratio: number;
  load_source: {
    type: LoadSourceType;
    supported_types: LoadSourceType[];
    pulley_origin_cm?: { x: number; y: number };
  };
  supported_disciplines: DisciplineProfile[];
  active_joints: JointAngle[];
  muscle_bundles: MuscleBundleConfig[];
  error_rules: ErrorRules;
  geometry_modifiers: GeometryModifiers;
  scoring_weights: ScoringWeights;
  what_if_knobs: {
    heel_elevation_cm: { min: number; max: number; step: number };
    bar_position: string[];
    stance_width: string[];
  };
  bb_profile: BbProfile;
  pl_profile: PlProfile;
  wl_profile: WlProfile;
  rehab_safe_limits: RehabSafeLimits;
  kinematic_model: ExerciseKinematicModel;
  /** Пользовательский пресет из Custom Exercise Builder. */
  isCustom?: boolean;
  createdAt?: number;
}

/** Состояние сегмента/сустава для обратной динамики (СИ). */
export interface SegmentDynamicState {
  id: string;
  /** Классификация для top-down отбора «выше сустава». */
  massKg: number;
  /** Центр масс сегмента в сагиттальной плоскости, м. x — вперёд, y — вверх. */
  comX: number;
  comY: number;
  /** Ускорение ЦМ сегмента, м/с². */
  accelX: number;
  accelY: number;
  /** Угол сегмента (от вертикали/горизонтали — задаётся сегментом), рад. */
  angleRad: number;
  /** Угловое ускорение, рад/с². */
  alphaRad: number;
  /** Момент инерции относительно ЦМ (сагиттальная ось), кг·м². */
  inertiaKgM2: number;
  /** Сустав, ниже которого сегмент считается дистальным (исключается из Above). */
  distalOf: JointKey | null;
}

export interface InverseDynamicsInput {
  anthropometry: Anthropometry;
  /** Суставные координаты в сагиттальной плоскости, м. */
  joints: Partial<Record<JointKey, Vec2>>;
  segments: SegmentDynamicState[];
  bar: {
    massKg: number;
    x: number;
    y: number;
    accelX: number;
    accelY: number;
    /** Единичный вектор внешней силы (направление тяги); по умолчанию (0,−1) — вниз. */
    forceDirection?: Vec2;
    /** Ускорение вдоль линии тяги (для троса/рычага), м/с². */
    accelAlong?: number;
  };
  /** Угол наклона туловища к горизонтали, градусы (0 — горизонтально). */
  trunkAngleToHorizontalDeg: number;
  kneeFlexionDeg: number;
  equipment?: EquipmentConfig;
  /** Дополнительные внутренние моменты (наколенники/бинты), Н·м. */
  externalAssistMomentsNm?: Partial<Record<'KNEE' | 'HIP', number>>;
}

export interface JointDynamics {
  momentNm: number;
  leverArmCm: number;
  compressionN?: number;
  shearN?: number;
}

export interface InverseDynamicsResult {
  joints: Record<'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5', JointDynamics>;
  l4l5: {
    momentNm: number;
    leverArmCm: number;
    compressionN: number;
    shearN: number;
    erectorForceN: number;
    beltReliefPct: number;
  };
  knee: {
    momentNm: number;
    leverArmCm: number;
    pfjN: number;
    tibiofemoralShearN: number;
    quadricepsForceN: number;
    hamstringsForceN: number;
  };
  barWhipCorrectionCm: number;
  gravity: number;
}
