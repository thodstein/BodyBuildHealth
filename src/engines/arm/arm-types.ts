/**
 * arm-types.ts — канонические типы армрестлинг/армлифтинг PRO-планировщика.
 * Изолирован: не импортирует bb-builder (разрыв циклов), только shared.
 */
import type { SplitPattern } from '../bb/bb-split-patterns';
import type { VolumeLandmarkRow } from '../volume-landmarks.engine';
import type { ArmPainMonitorInput } from './arm-pain-monitor.engine';
import type { ArmMevCalibrationResult } from './arm-mev-calibration.engine';

export type ArmDiscipline = 'armwrestling' | 'armlifting' | 'hybrid';
export type ArmTechnique = 'hook' | 'toproll' | 'press' | 'balanced';
export type ArmGripType = 'support' | 'pinch' | 'crush' | 'hub';
export type ArmImplement =
  | 'rolling_thunder'
  | 'apollon_axle'
  | 'saxon_bar'
  | 'hub'
  | 'pinch_block'
  | 'ironmind_block'
  | 'coc_bullet'
  | 'farmer_handles'
  | 'fat_gripz'
  | 'none';

/** Человекочитаемые названия имплементов для UI/отчётов (без сырых id).
 *  Покрывает `ArmImplement`, все ключи `PLATFORM_WR` и события medley/платформы. */
export const ARM_IMPLEMENT_LABEL: Record<string, string> = {
  rolling_thunder: 'Rolling Thunder',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  hub: 'IronMind Hub',
  pinch_block: 'Pinch Block',
  ironmind_block: 'IronMind Block',
  coc_bullet: 'CoC Silver Bullet',
  coc_gripper: 'CoC (No.3 = 280 lb)',
  silver_bullet: 'Silver Bullet',
  farmer_handles: 'Farmer Handles',
  fat_gripz: 'Fat Gripz',
  grandfather_clock: 'Grandfather Clock',
  anvil: 'SSE Anvil',
  country_crush: 'Country Crush 2"',
  raptor_175: 'Raptor 1.75"',
  saxon_medley: 'Saxon 2×5 Medley',
  excalibur: 'Excalibur 50мм',
  none: '—',
};

/** Стиль прогрессии плана: auto (цикл/линейная по ставке), linear (%/нед),
 *  double (повторы в блоке + вес между блоками), wave (тяж/сред/лёгк внутри блока). */
export type ArmProgressionStyle = 'auto' | 'linear' | 'double' | 'wave';

/** Старт внутри одного плана (мульти-пиковость). A — главный (3-нед тейпер),
 *  B — контрольный (2-нед), C — тренировочный (шарпенинг 1 нед). */
export interface ArmPeakInput {
  week: number;
  priority: 'A' | 'B' | 'C';
  name?: string;
}

/** Запись дневника для контура «план ↔ факт» (структурный паритет HubDiarySession). */
export interface ArmDiarySetFact {
  weightKg?: number;
  weight?: number;
  reps?: number;
  rpe?: number;
  /** Фактический RIR подхода (0 — отказ; отсутствие поля ≠ 0). */
  rir?: number;
  /** Явный маркер отсутствия RIR: канон core/rir-honesty → null (не «отказ»). */
  rirMissing?: boolean;
  isWarmup?: boolean;
}
export interface ArmDiaryExerciseFact {
  exerciseId?: string;
  exerciseName?: string;
  name?: string;
  muscle?: string;
  muscleGroup?: string;
  sets?: ArmDiarySetFact[];
}
export interface ArmDiarySessionFact {
  date: string;
  exercises: ArmDiaryExerciseFact[];
}

/** Недельный чек-ин атлета (P1-10): вес/сон/энергия/боль + заметка. */
export interface ArmWeeklyCheckin {
  id: string;
  week: number;
  dateIso: string;
  weightKg?: number;
  sleepHours?: number;
  energy010?: number;
  elbowPain010?: number;
  note?: string;
}

export type ArmGoal = 'strength' | 'peaking' | 'hypertrophy' | 'endurance' | 'maintenance';
export type ArmGoalBB = ArmGoal; // alias для совместимости
export type ArmPhase = 'accumulation' | 'intensification' | 'deload' | 'peaking';
export type ArmLevel = 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
export type ArmDayCharacter = 'тяж' | 'памп' | 'техника' | 'лёг';

export type ArmMuscle =
  | 'wrist_flexors'
  | 'wrist_extensors'
  | 'pronators'
  | 'supinators'
  | 'risers'
  | 'ulnar_deviators'
  | 'radial_deviators'
  | 'brachialis'
  | 'biceps_long'
  | 'biceps_short'
  | 'brachioradialis'
  | 'back_pressure'
  | 'side_pressure'
  | 'grip_support'
  | 'grip_pinch'
  | 'grip_crush'
  | 'thumb'
  | 'shoulder_stab'
  | 'core_anchor';

export const ARM_MUSCLES: readonly ArmMuscle[] = [
  'wrist_flexors',
  'wrist_extensors',
  'pronators',
  'supinators',
  'risers',
  'ulnar_deviators',
  'radial_deviators',
  'brachialis',
  'biceps_long',
  // 'biceps_short' НЕ входит в планируемый список: обе головки — один объём
  // сгибателей локтя (аудит 2026-11, §5 п.4). Legacy-данные с biceps_short
  // канонизируются в biceps_long (arm-tendon-sets), поэтому не теряются;
  // отдельная запись давала «мышцу без единого упражнения» на каждом плане.
  'brachioradialis',
  'back_pressure',
  'side_pressure',
  'grip_support',
  'grip_pinch',
  'grip_crush',
  'thumb',
  'shoulder_stab',
  'core_anchor',
] as const;

export function isArmMuscle(v: string): v is ArmMuscle {
  return (ARM_MUSCLES as readonly string[]).includes(v);
}

export type ArmWorkingDirection = 'to_little' | 'to_middle' | 'to_thumb';
export interface ArmWorkingAngle {
  elbowDeg: 90 | 110 | 120;
  wrist: 'flexed' | 'neutral' | 'extended';
  forearm: 'pronated' | 'supinated' | 'neutral';
  direction: ArmWorkingDirection;
}

/** Верхние границы возврата к нагрузке (результат resolveArmReturnToLoad, практика/эвристика;
 *  не медицинское назначение). Применяются к плану при передаче в ArmBuilderInput.returnToLoad. */
export interface ArmReturnToLoadApply {
  phase: 'hold' | 'isometric' | 'low_load' | 'build' | 'return' | 'load';
  allowed: boolean;
  maxLoadPct: number;
  minRir: number;
  maxHoldSeconds: number;
}

export interface ArmBuilderInput {
  discipline: ArmDiscipline;
  patternId: string;
  level: string;
  goal: ArmGoal;
  technique: ArmTechnique;
  weeks: number;
  daysPerWeek?: number;
  gripFocus?: ArmGripType;
  gripImplement?: ArmImplement;
  workMax?: Record<string, number>;
  weakPoints?: string[];
  /** Сильные стороны (ключи ARM_MUSCLES): поддерживающий объём ×0.9, приоритет слабым зонам. */
  strongPoints?: string[];
  focusGroup?: string;
  specialization?: boolean;
  specializationSchedule?: ArmSpecializationBlock[];
  tableTimeRatio?: number;
  equipment?: string[];
  injuries?: ArmInjury[];
  mobilityRestrictions?: string[];
  favoriteExercises?: string[];
  excludedExercises?: string[];
  planStartWeek?: string;
  sex?: 'male' | 'female';
  weightClass?: string;
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  labMrvMultiplier?: number;
  labWarnings?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: 'mild' | 'moderate' | 'heavy';
  calorieSurplus?: number;
  proteinPerKg?: number;
  previousPlan?: ArmPlan;
  enableHumerusGuard?: boolean;
  // ── PRO A–J (все опциональны, движок обратно совместим) ──
  ageYears?: number;
  bodyWeightKg?: number;
  arm?: 'left' | 'right' | 'both';
  dominantArm?: 'left' | 'right';
  leftKg?: number; // сила левой (RT/прон/cup — одна метрика)
  rightKg?: number; // сила правой
  paraClass?: string; // WAF para: none|PID|PIU|PIDH|PIUH|VI|HI|CPD|CPU
  competitionDateIso?: string; // дата старта → тейпер/весогонка/фаза
  targetWeightKg?: number; // целевой вес (потолок категории)
  /** P0-2: методы весогонки (запрещённые — sauna/fluid_restriction/... — гейт блокирует). */
  weightCutMethods?: string[];
  /** P0-2: сгонка под наблюдением врача/квалифицированного тренера (для <18 обязательно). */
  weightCutSupervised?: boolean;
  /** P0-2: согласие родителей/опекуна на сгонку <18 (вместе с наблюдением). */
  weightCutGuardianConsent?: boolean;
  supermatch?: boolean; // режим best-of-5/6 (эпик C)
  sparring?: { intensityPct?: 70 | 90 | 100; partnerDeltaKg?: number; sessionsThisWeek?: number };
  strapExpected?: boolean; // ожидается судейский ремень
  diary?: Array<{
    dateIso: string;
    srpe?: number;
    elbowPain?: number;
    wristPain?: number;
    velocityLossPct?: number | null;
  }>;
  trackCsv?: string; // Kinovea-трекинг кисти (эпик I)
  bench?: {
    wristCurlLb?: number;
    pronHoldSec?: number;
    cupHoldSec?: number;
    cocLevel?: number;
    rtKg?: number;
    axleKg?: number;
    pinchKg?: number;
    /** IronMind Hub кг (канон мышцы — grip_pinch, как у щипка; в workMax — min с pinchKg). */
    hubKg?: number;
    sideKg?: number;
  };
  // ── TOP T1–T8 (все опциональны, движок обратно совместим) ──
  oppStyle?: string; // стиль оппонента: hook/toproll/press/balanced/unknown
  oppHand?: string; // рука оппонента: high/low/neutral/unknown
  weightDeltaKg?: number; // + = оппонент тяжелее
  rfd?: boolean; // RFD speed-блок в intensification
  explosivePct?: number; // F100/Fmax % (из динамики)
  fastPct?: number; // F500/Fmax %
  slowIndex?: number; // медленная сила кг/с
  gripWeek?: number; // неделя grip-RPE мезоцикла
  gripPhase?: string; // volume/intensification/peak/deload
  gripAuto?: boolean; // авто-волна: объём→интенс→делоад по неделям плана
  ladderFrom?: string; // текущий имплемент лестницы
  ladderValue?: number; // текущий результат (кг/с)
  contestSim?: boolean; // contest-sim неделя вместо техники
  foulIds?: string[]; // история фолов для sim-фокуса
  tableSession?: boolean; // сегодня стол → tendon-fuel тайминг
  tendonFuel?: boolean; // явно включить tendon-fuel строку
  cnsCheck?: boolean; // явно проверить CNS-guard
  heavyGripThisWeek?: number;
  plannedHeavy?: boolean;
  hoursSinceHeavyPull?: number;
  bouts?: Array<{
    fouls?: number;
    slip?: boolean;
    strap?: boolean;
    centerHoldSec?: number;
    win?: boolean;
    finishSec?: number;
  }>; // Table-IQ журнал
  calStartIso?: string; // календарь: дата старта (дубль competitionDateIso для явности)
  calPriority?: string; // A/B/C
  calSeries?: string; // waf_worlds/east_vs_west/super_series/local
  // ── CYCLES (интернет-библиотека, все опциональны, дефолт = как раньше) ──
  cycleId?: string; // strengthlog_8 | tableready_12 | toproll_6 | src_toproll_12 | kuznica_6_8 | dobrorezov_44 | grinder_hybrid_12 | coc_8 | coc_12 | for_7 | brzenk_1_1 | larratt_table_bloodflow
  cycleConsent?: boolean; // согласие на extend/shrink (fit proposed_*)
  correctionPct?: number; // %/нед прогрессии весов (СРЦ-дефолт 0.5)
  cocWorking?: string; // текущий CoC-уровень (guide..no4) для лестницы
  flatPyramid?: boolean; // Bompa flat pyramid 3→5→7×5 для лифтов хвата
  flatPyramidWeightKg?: number; // стартовый вес пирамиды
  bloodflow?: boolean; // Larratt bloodflow-слой (вне MRV)
  pumpkinArm?: 'left' | 'right'; // Larratt pumpkin-рука
  neverFail?: boolean; // Larratt/школа: RIR≥1, без PR в цикле
  heavySingles?: boolean; // Larratt 17–18 heavy singles
  brzenkMode?: boolean; // Brzenk 1+1 минимализм
  akimovHook?: boolean; // Акимов-блок крюка (Скотт + лямка + резина)
  compPeriod?: boolean; // для Акимова: true — соревновательный
  medleyId?: string; // worlds_2026 | arnold_2026 | super_series_2026 | rt_saxon_hub
  medleyAttempts?: Array<{ eventIdx: number; weightKg: number; success: boolean }>; // факт попыток → сводка simulateMedley
  forMode?: boolean; // FOR-7 overreach (гейт advanced/enhanced)
  forSpecialization?: 'crush' | 'support' | 'pinch' | 'open' | 'wrist';
  axisCheck?: {
    trunkRotatedTowardAttack?: boolean;
    wristElbowShoulderAligned?: boolean;
    wristBehindShoulder?: boolean;
    wristExtendedDorsally?: boolean;
    coldNoWarmup?: boolean;
    fightingFromDefense?: boolean;
    sideMaxAttempt?: boolean;
  }; // humerus-axis 2026
  // ── PRO-5 (все опциональны, движок обратно совместим) ──
  cyclePctPerWeek?: number; // PRO-5: внутрицикловой %/нед (распил correctionPct)
  mesoRatePct?: number; // PRO-5: кросс-мезо ставка %/мезоцикл (распил correctionPct)
  warmupDone?: boolean; // PRO-5: разминка 10–15 мин выполнена (warmup-gate)
  hookCapSets?: number; // PRO-5: недельный кап hook-объёма (дефолт 12)
  elbowPain?: number; // PRO-5: боль медиального локтя 0–10 (hook-cap)
  rpeParity?: boolean; // PRO-5: RIR по карте StrengthLog (дефолт выкл)
  larrattStepKg?: number; // PRO-5: микрошаг синглов (дефолт 0.57)
  // ── PRO-PLAN (профессиональный контур периодизации, всё опционально) ──
  progressionStyle?: ArmProgressionStyle; // дефолт auto: цикл-ставка → линейная, иначе ровно
  peaks?: ArmPeakInput[]; // мульти-старты внутри плана (тейпер-окна + восстановление)
  legsAnchor?: boolean; // база-якорь 1×/нед: присед/тяга/фермер (LegsCore-сессия)
  /** Контур «план ↔ факт»: сессии живого дневника (только с previousPlan — кросс-мезо
   *  ставка становится per-muscle: beat → ставка, on_track → 1.0, stalled → −2%). */
  diarySessions?: ArmDiarySessionFact[];
  /** P1-5: ротация упражнений по неделям внутри группы замены (3 варианта, детерминированно). */
  rotationMode?: boolean;
  /** P1-8: готовность (из UI PRO-7) — red делает первую неделю разгрузочной. */
  readinessStatus?: 'green' | 'yellow' | 'red' | 'unknown';
  /** Opt-in: жёлтая готовность применяет практику авторегуляции к неделе 1
   *  (объём ×0.85, RIR+1; arm-diary-autoreg sRPE≥8/velocity loss 20–29 — практика, не мед. норма). */
  readinessAutoApply?: boolean;
  /** Возврат к нагрузке (resolveArmReturnToLoad): верхние границы веса/RIR/холда на все недели. */
  returnToLoad?: ArmReturnToLoadApply;
  /** Opt-in: канонические ARM-мышцы, для которых MEV-floor добивает 0-сетовые недели. */
  mevFloorZeroMuscles?: string[];
  /** P1-9: интенсификационные техники гипертрофии (drop-set на памп-изоляции). */
  intensityTechniques?: boolean;
  /** P1-10: недельные чек-ины — боль ≥4 две недели → разгрузка, вес-тренд в rationale. */
  checkins?: ArmWeeklyCheckin[];
  /** 26.10.2026 (§8 п.1): перекос ротаторов плеча из диагностики (ER:IR risk) —
   *  shoulder_stab получает приоритет объёма (баланс ротаторов, Gonzaga/Pascoa 2026, PMID 41696553). */
  shoulderPriority?: boolean;
  // ── Аудит 2026-11: калибровка и тестовая неделя ──
  /** Замеры для калибровки workMax (5–8 повт @RIR 2 / холд / сингл). */
  calibration?: ArmCalibrationEntry[];
  /** Неделя 1 — калибровочная: тестовый подход, workMax ещё не задан. */
  calibrationPending?: boolean;
  /** Тестовая неделя каждые N недель (0/undefined = выкл). */
  testWeekEvery?: number;
  /** Приоритет покрытия: +1 упражнение/+2 сета к лимиту сессии, чтобы дать
   *  вторую сессию отстающим мышцам (частота 2×/нед). По умолчанию выкл — канон 6/24. */
  coveragePriority?: boolean;
  /** Акценты головок бицепса: чётные/нечётные недели чередуют наклон (длинная)
   *  и скамью Скотта (короткая). Объём один — меняется вариант упражнения. */
  bicepsEmphasis?: boolean;
  // ── Волна 20: данные хаба/факта реально участвуют в сборке плана ──
  /** Боль-монитор 24/48ч (Silbernagel, как BB pain-monitor): движок пересчитывает
   *  вердикт (`armPainMonitor`); stop/deload → неделя 1 разгрузочная (как
   *  readiness red), caution — честная строка в rationale. */
  painMonitor?: ArmPainMonitorInput;
  /** Per-muscle ACWR danger из хаба (канонические ARM-мышцы): объём ×0.8 первые
   *  2 недели — тот же коэффициент, что diary-перегрузка (`armPerMuscleLoadAlerts`). */
  acwrDangerMuscles?: string[];
  /** Калибровка MEV по факту подходов (`arm-mev-calibration`): `mevSuggested`
   *  меняет нижний клэмп цели и MEV-floor финализатора (кламп [0; mrv] — понижение
   *  ниже базового MEV допускается). */
  mevCalibration?: ArmMevCalibrationResult;
  /** Адаптивный тейпер (`arm-adaptive-taper`): к хвостовому окну taper/deload/peaking
   *  применяются `volumeMult`/`intensityMult` по готовности (`readinessStatus`) и ACWR. */
  adaptiveTaper?: boolean;
  /** Явный ACWR-ratio из UI (`arm-acwr`/readiness) — вход адаптивного тейпера;
   *  не пересчитывается из дневника (в отличие от diary-множителя ACWR). */
  acwrRatio?: number;
  /** Фактические веса по `exerciseId` (`workMaxByExercise` профиля): перекрывают
   *  мышцевую базу workMax для конкретного упражнения (как BB autoCalibrateFromStored). */
  workMaxByExercise?: Record<string, number>;

  // ── ARM-R01/R02 (2026-12-22): контракт входа v2 ──────────────────────────────
  mode?: ArmPlannerMode;
  path?: ArmPlannerPath;
  autoSplit?: boolean;
  volumeGoal?: ArmVolumeGoal;
  volumeRamp?: ArmVolumeRamp;
  volumeWave?: boolean;
  maxSessionMinutes?: number;
  loadStrategy?: ArmLoadStrategy;
  autoDeload?: boolean;
  deloadType?: ArmDeloadType;
  trainingYears?: number;
  recoveryMultOverride?: number;
  hrvBaselineMs?: number;
  hrvBaselineZ?: number;
  soreness010?: number;
  vbt?: { exerciseId?: string; velocityLossPct?: number };
  gymProfileId?: 'full_gym' | 'home_minimal' | 'travel';
  loadIncrementKg?: number;
  avoidAxialLoad?: boolean;
  fewerCompound?: boolean;
  previousPlans?: ArmPlan[];
  cooldownHistory?: string[];
  readyProgramId?: string;
  adaptationMode?: 'faithful' | 'adapt';
  targetWeeks?: number;
  pedContext?: any;
  pedStatus?: 'none' | 'declared' | 'declined';
  pharmaPhase?: 'off' | 'on_course' | 'cruise' | 'trt' | 'pct' | 'unknown';
  linkedSubstances?: Array<{
    id?: string;
    name?: string;
    class?: string;
    dose?: number;
    unit?: string;
    frequency?: string;
    source?: string;
  }>;
  platformOrg?: 'waf_2026' | 'ausa_2026' | 'ironmind' | 'local';
  explanationLevel?: 'brief' | 'standard' | 'full';
  inputVersion?: 2;
}

export type ArmPlannerMode = 'fast' | 'standard' | 'pro';
export type ArmPlannerPath = 'ready' | 'data';
export type ArmVolumeGoal = 'mev' | 'mav' | 'mrv';
export type ArmVolumeRamp = 'standard' | 'preloaded' | 'flat';
export type ArmLoadStrategy =
  'auto' | 'linear' | 'double' | 'wave' | 'double_progression' | 'rpe_based' | 'top_set_backoff' | 'mixed_weekly';
export type ArmDeloadType = 'volume' | 'neural' | 'mini' | 'full_rest';

export type ArmCalibrationExercise =
  | 'wrist_curl'
  | 'pronation_hold'
  | 'cup_hold'
  | 'rolling_thunder'
  | 'apollon_axle'
  | 'plate_pinch_hold'
  | 'side_press'
  | 'coc';

export interface ArmCalibrationEntry {
  exercise: ArmCalibrationExercise;
  weightKg?: number;
  reps?: number;
  rir?: number;
  holdSec?: number;
  /** CoC-уровень (0 Trainer … 4 No.4) для exercise='coc'. */
  cocLevel?: number;
}

export interface ArmInjury {
  muscle: string;
  from?: string;
  to?: string;
  exclude?: boolean;
  volumePct?: number;
  weightPct?: number;
  repsCap?: number;
}

export interface ArmSpecializationBlock {
  id: string;
  weekStart: number;
  weekEnd: number;
  targets: string[];
  tradeoff?: ArmTradeoffPolicy;
}

export interface ArmTradeoffPolicy {
  mode: 'none' | 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor';
  donorMuscles: string[];
  preserveIndirect?: boolean;
}

export interface ArmSpecializationSchedule {
  blocks: ArmSpecializationBlock[];
  rationale: string;
  active: boolean;
}

export interface ArmSet {
  reps: number | 'AMRAP';
  rir: number;
  weight: number;
  holdSeconds?: number;
  tempo?: string;
  restSeconds?: number;
  technique?: 'isometric' | 'static_endurance' | 'stress_single' | 'none';
}

export interface ArmExercise {
  muscle: ArmMuscle | string;
  name: string;
  role: 'primary' | 'accessory';
  character: ArmDayCharacter;
  sets: number;
  repsRange: [number, number];
  rir: number;
  workSets: ArmSet[];
  workingAngle?: ArmWorkingAngle;
  isTable?: boolean;
  isStatic?: boolean;
  holdSeconds?: number;
  tempoSpec?: string;
  restSeconds?: number;
  comment?: string;
  rationale?: string;
  /** Ссылки на структурированные объяснения (arm-rationale.engine). */
  rationaleRefs?: string[];
  movementPattern?: string;
  substitutionGroup?: string;
  warmupSets?: { load: number; reps: number }[];
  supersetWith?: string;
  supersetGroup?: number;
  supersetSlot?: 0 | 1;
  exerciseId?: string;
  equipment?: string;
  loadMode?: 'bodyweight' | 'tool' | 'band' | 'isometric' | 'external';
  provenance?: 'catalog' | 'finalizer' | 'diagnostic' | 'manual' | 'annual';
  provenanceSource?: string;
}

export interface ArmSession {
  day: number;
  weekOffset: number;
  character: ArmDayCharacter;
  sessionTag: string;
  tableTime?: boolean;
  tableRatio?: number;
  durationMin?: number;
  exercises: ArmExercise[];
  note?: string;
}

export interface ArmWeek {
  week: number;
  phase: ArmPhase;
  deload?: boolean;
  taper?: boolean;
  tableRatio?: number;
  /** Аудит 2026-10: множитель микро-цикла (moderate 1.0 / heavy 0.85 / stress 0.55 /
   *  deload 0.6 / peaking 0.45). Сохраняется, чтобы гварды (humerus-прогрессия) сравнивали
   *  ЦЕЛЕВОЙ объём, а не промодулированный вывод недели — иначе возврат со stress на moderate
   *  даёт ложное «+82% >10%/нед». */
  weekMult?: number;
  sessions: ArmSession[];
  note?: string;
  /** Мезо-блок недели (профессиональный контур периодизации). */
  block?: string;
  /** Старт в этой неделе (мульти-пиковость). */
  peak?: { priority: 'A' | 'B' | 'C'; name: string };
  /** Фактический вид недели Table 3/2/1 после safety-замен (moderate/heavy/stress). */
  tableKind?: string;
}

export interface ArmPlan {
  pattern: SplitPattern;
  weeks: ArmWeek[];
  rotationMuscleVolume: Record<string, number>;
  rationale: string[];
  level?: string;
  discipline?: ArmDiscipline;
  technique?: ArmTechnique;
  goal?: ArmGoal;
  volumeLandmarks?: VolumeLandmarkRow[];
  muscleFrequency?: Record<string, number>;
  volumeTargets?: Record<string, any>;
  weeklyVolume?: Record<
    number,
    Record<string, { directSets: number; effectiveSets: number; tendonSets: number; fatigueWeightedSets: number }>
  >;
  /** Недельный tendon-бюджет: кондиционирование отдельно от спортивной работы
   *  (arm-tendon-budget.engine; лимит уровня применяется только к кондиционированию). */
  tendonBudget?: Record<
    number,
    {
      conditioningSets: number;
      sportSets: number;
      totalSets: number;
      limit: number;
      overConditioning: boolean;
      note: string;
    }
  >;
  /** Технический курикулум по неделям (arm-technique-curriculum.engine). */
  techniqueCurriculum?: Array<{
    week: number;
    drillId: string;
    name: string;
    stage: 0 | 1 | 2 | 3;
    label: string;
    focus: string;
    cues: string[];
    errors: string[];
    embeddedIn?: string;
  }>;
  validation?: ArmValidationResult;
  report?: ArmReport;
  metrics?: ArmMetrics;
  inputSnapshot?: Partial<ArmBuilderInput>;
  specializationSchedule?: ArmSpecializationSchedule;
  mrvByMuscle?: Record<string, number>;
  /** Мультипликатор восстановления (сон/стресс/HRV) — финализатор держит те же
   *  лимиты сессии, что билдер (аудит 2026-12). */
  recoveryMult?: number;
  safetyWarnings?: string[];
  planSnapshotId?: string;
  /** Мезо-блоки плана (профессиональный контур периодизации). */
  blocks?: Array<{ id: string; name: string; objective: string; weekStart: number; weekEnd: number }>;
  progressionStyle?: ArmProgressionStyle;
  /** Тейпер-окна стартов внутри плана (для UI/печати). */
  peakWindows?: Array<{
    week: number;
    priority: 'A' | 'B' | 'C';
    name: string;
    leadWeeks: number[];
    recoveryWeek: number | null;
    skippedReason?: string;
  }>;
  /** Применённая практика авторегуляции по жёлтой готовности (opt-in readinessAutoApply). */
  readinessAdjustment?: { status: string; volumeMult: number; rirShift: number; applied: boolean };
  /** Верхние границы возврата к нагрузке, применённые к плану (если передан returnToLoad). */
  returnToLoadApplied?: ArmReturnToLoadApply & { applied: boolean };
  /** ARM-R05: структурированные объяснения плана/недель/сессий/упражнений/терминов. */
  explanations?: any[];
  /** ARM-R02: метаданные генерации v2 (resolved input, factors, applied rules). */
  generationMeta?: {
    version: 2;
    mode?: ArmPlannerMode;
    path?: ArmPlannerPath;
    factors?: string[];
    appliedRules?: string[];
    autoSplitReason?: string;
    readiness?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

export interface ArmValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  blocked?: string[];
  status?: 'ok' | 'warning' | 'blocked';
  mrvOverflow?: Array<{ muscle: string; sets: number; mrv: number }>;
  humerusWarnings?: string[];
  balanceWarnings?: string[];
  tendonWarnings?: string[];
}

export interface ArmReport {
  summary: string;
  phaseRationale: string[];
  volumeSummary: string[];
  techniqueRationale?: string[];
  gripRationale?: string[];
  warnings: string[];
}

export interface ArmMetrics {
  totalSetsPerWeek: Record<number, number>;
  avgIntensity: number;
  tableTimePct: number;
  tableSessionShare: number;
  tableMinutesShare: number | null;
  tableVolumeShare: number;
  tendonLoad: number;
  sidePressureLoad: number;
}

export interface ArmVolumeTarget {
  muscle: string;
  frequency: number;
  mev: number;
  mav: number;
  mrv: number;
  targetSets: number;
  minSetsPerSession: number;
  maxSetsPerSession: number;
  rationale: string;
}

export const ARM_TECHNIQUE_LABEL: Record<ArmTechnique, string> = {
  hook: 'Хук (inside)',
  toproll: 'Топролл (outside)',
  press: 'Пресс (press)',
  balanced: 'Сбалансировано',
};

export const ARM_DISCIPLINE_LABEL: Record<ArmDiscipline, string> = {
  armwrestling: 'Армрестлинг',
  armlifting: 'Армлифтинг',
  hybrid: 'Гибрид',
};

export const ARM_GOAL_LABEL: Record<ArmGoal, string> = {
  strength: 'Сила',
  peaking: 'Пик к старту',
  hypertrophy: 'Масса предплечья',
  endurance: 'Выносливость (supermatch)',
  maintenance: 'Поддержание',
};

export const ARM_MUSCLE_RU: Record<string, string> = {
  wrist_flexors: 'Сгибатели кисти (cup)',
  wrist_extensors: 'Разгибатели кисти',
  pronators: 'Пронаторы',
  supinators: 'Супинаторы',
  risers: 'Разгибатели пальцев (rising)',
  ulnar_deviators: 'Локтевые девиаторы',
  radial_deviators: 'Лучевые девиаторы',
  brachialis: 'Брахиалис',
  biceps_long: 'Бицепс / сгибатели локтя',
  biceps_short: 'Бицепс (короткая)',
  brachioradialis: 'Брахиорадиалис',
  back_pressure: 'Тяга на себя (back pressure)',
  side_pressure: 'Боковое давление',
  grip_support: 'Хват — поддержка',
  grip_pinch: 'Хват — щипок',
  grip_crush: 'Хват — дробление',
  thumb: 'Большой палец',
  shoulder_stab: 'Стабилизаторы плеча',
  core_anchor: 'Кор / якорь',
};
