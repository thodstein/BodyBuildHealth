/**
 * bb-builder.engine.ts — генератор бодибилдинг-плана из раскладки ротации (Этап BB6, полный рефактор 3.1).
 * Связывает: bb-split-patterns (расписание) + bb-day-types (тяж/памп/первичная-добивка) +
 * volume-landmarks (MEV/MAV/MRV) + rir-matrix (RIR-прогрессия по неделям) + selection/volume/loading слои.
 *
 * Логика (обновлена):
 *  - MAV мышц берётся из volume-landmarks, масштабируется под длину ротации + trainingVolumeMode high (+25% даже для макса).
 *  - Каждая мышца в ротации: одна сессия = первичная (тяж, ~65% MAV), другие = добивка (памп, ~35%).
 *    forearms/traps (forceDayType) — всегда тяж; ноги теперь МОГУТ быть памп-днём (P0-4 audit 2026-07).
 *    Ноги 2×/нед: тяж quads+памп hams+икры / тяж hams+памп quads+икры для всех уровней.
 *  - Сеты/репы/RIR по характеру: тяж 5-8/RIR1-2; памп 12-20/RIR3; лёг 10-15/RIR4.
 *  - PPL: Push → памп махи средняя дельта 3×15-20 3-2-1-1 optional, Pull → лёжа на наклонной 3×15-20 3-2-1-1 optional.
 *  - Вес = workMax × %1RM(RIR, reps). Недели 2..N: RIR ↓ (rir-matrix) → вес ↑.
 */

import { SPLIT_PATTERNS, getPattern, sessionsOf, type SplitPattern, type ScheduleDay } from './bb-split-patterns';
import { resolveCharacter, TAG_MUSCLES, type DayCharacter } from './bb-day-types';
import {
  getAllVolumeLandmarks,
  getVolumeLandmarks,
  normLevel,
  type TrainingLevel,
  type MuscleVolumeLandmarks,
} from '../volume-landmarks.engine';
import { calibratedLandmarksFor, loadMEVCalibration, type MEVCalibration } from './bb-mev-calibration.engine';
import { applyRehabToPlan, rehabNotes, tonnageProgression, overreachingCheck } from './bb-recovery.engine';
import { applyPlateRoundingToPlan } from './bb-plates.engine';
import { cycleVolumeFactor } from './bb-cycle.engine';
import { mergeWearableIntoRecovery, wearableRecoveryFactor, type WearableDaily } from './bb-wearable.engine';
import { bodyCompVolumeFactor } from './bb-bodycomp.engine';
import { tempoFor, type TempoProfile } from './bb-tempo-rest';
import { aggregateBBVolume, computeMuscleBalance, IGNORE_BUDGET_MUSCLES } from './bb-volume.engine';
import { ruCount, RU_SETS, RU_SESSIONS, RU_MUSCLES, RU_APPROACHES } from '../ru-plural';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { selectExercisesSmart, isAxialLoadExercise } from '../exercise-selector.engine';
import { trueMuscleOf, musclesForRole, derivePattern } from '../movement-pattern';
import {
  findPatternAlternative,
  cooldownBlockedNames as cooldownBlockedForMuscle,
  recordCooldownUse,
  type CooldownHistory,
} from './bb-exercise-rotation.engine';
import { S_MRV_FACTOR } from '../rir-table';
import type { PEDAdaptation, CourseIntensity } from './bb-ped-adaptation.engine';
import { adaptForPEDs, computeAASEquivDose, parseDose, assessFemalePedSafety } from './bb-ped-adaptation.engine';
import { volumeRegimeOf, type VolumeRegime } from './bb-ped-profile';
import type { Injury } from '../manual-plan-builder';
import {
  prescribeLoad,
  applyPostPhaseProcessing,
  taperWindowOf,
  type LoadStrategy,
  type IntensityTechnique,
  type DeloadType,
} from './bb-autocoach.engine';
import {
  applyFeedbackToBuild,
  autoUpdateWeakPoints,
  autoReplaceOnPlateau,
  computePerMuscleACWR,
  applyDiaryVolumeCorrection,
  applyRegressedMuscleRelief,
} from './bb-progression-feedback.engine';
import {
  extractMesocycleProgression,
  applyWeightProgression,
  applyVolumeProgression,
} from './bb-mesocycle-progression.engine';
import { buildExerciseInstructions, cleanInstructionsText, tempoExplain } from './bb-exercise-instructions.engine';
import { loadSessions as loadWorkoutSessions } from '../workout-logger.engine';
import { warmupRampFor } from '../warmup-ramp.engine';
import { getExcludedMuscles, getGradedInjuries, getInjuryVolumeFactor } from '../manual-plan-builder';
import { findGentleSubstitutions } from '../exercise-substitution.engine';
import { isPoolAllowed, isLevelAllowed, isCandidateAllowed, isSkillEccentric } from './bb-exercise-levels.engine';
import {
  packingCapFor,
  distributePackingSets,
  planPackingDrops,
  strictKeysFor,
  packingPatternOf,
  PACKING_MUSCLES,
} from './bb-packing.engine';
import { computeVolumeLandmarks, type VolumeLandmarkRow } from '../volume-landmarks.engine';
import { FEMALE_POSTERIOR_BOOST } from './bb-demographics';
import { applyRecoveryRelief, type PainLevel } from './bb-recovery-relief.engine';

/**
 * Возрастной множитель MRV (opt-in в BBBuilderInput.age).
 * 1.0 при отсутствии возраста и до 40 лет — поведение без изменений.
 * Пороги: 40+ ×0.95, 50+ ×0.88, 60+ ×0.80 (mastersAdjust, bb-demographics).
 */
function mastersMrvMult(age?: number): number {
  if (!Number.isFinite(age as number) || (age as number) <= 0) return 1;
  const a = age as number;
  if (a >= 60) return 0.8;
  if (a >= 50) return 0.88;
  if (a >= 40) return 0.95;
  return 1;
}
// Фазовая периодизация (distributePhases) — ЕДИНЫЙ источник RIR/фаз/deload для ББ-плана.
// Импорт distributePhases/getPhaseVolumeMult из UI-модуля намеренный: это каноническая
// реализация, которую использует и ручной конструктор (phase-periodization).
import { distributePhases, PHASE_CONFIGS, PHASE_LABELS, getPhaseConfig, getPhaseVolumeMult, getVolumeWaveFactor, type BBPhase } from '../periodization';
import {
  orderSessionExercises,
  arrangeSupersetBlocks,
  shouldInterleave,
  axialCostOf,
  isCompoundEx,
  MUSCLE_EX_CAP,
  type SessionMethodology,
} from './bb-session-order.engine';
import { methodologySpecFor, applyMethodologyRest } from './bb-methodology-spec';
import { type BBTrainingFocus, FOCUS_RIR_TABLE } from './bb-goal-types';
import { clampRir } from './bb-utils';
import { isInappropriateBB, bbExerciseTier } from './bb-exercise-tier.engine';
import {
  ANGLE_CLASSES,
  lengthenedBonus,
  lengthenedBonusForExercise,
  ensureStrictGroupCoverage,
} from './bb-exercise-selection.engine';
import { sfrSelectionBonus, sfrOf } from './bb-sfr-db';
import { loadSRPESessions } from '../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../engines/pro/training-load.engine';
import type { Macrocycle, MacroPhase, BBMacrocycle } from '../lms/macrocycle.engine';
import { syncBBPlanSetShape, validateBBPlan } from './bb-validator.engine';
import {
  finalizeBBPlan,
  prioritizeBackSessions,
  reconcileVolumeTargets,
  pplWeeklyFloorFor,
  reconcileSchemeComments,
  normalizePlanMuscleTags,
  ensureFemaleHamstringFloor,
  ensureBodybuildingMinimums,
  assignProgressionRules,
  stampBBPlanFinalizeSignature,
  repairSingleSetExercises,
  enforceFinalEffectiveMrv,
  enforceExerciseLevels,
} from './bb-finalize.engine';
import { normalizeEquipmentIds, equipmentAllows } from './bb-equipment';
import { applyDUPOverlay, type DUPMode } from './bb-dup.engine';
import { refreshBBPlanSnapshots, validationRationaleLines, VALIDATION_LINE_PREFIX } from './bb-plan-snapshot.engine';
import {
  buildBBVolumeTarget,
  type BBVolumeTarget,
  computeMrvMult,
  regimeMrvMultFor,
  computeBBRecoveryScore,
  computeBBWeeklyBudget,
  sessionLimitsFor,
  computeBBRecoveryMultiplier,
  computeBBNutritionMultiplier,
  perExerciseCap,
  perSessionMuscleCap,
  sessionMrvRotCap,
  sessionMuscleRealismCap,
  sessionMuscleExerciseCap,
  sessionDensityExerciseCap,
  resolveMrvCap,
  weeklyCapFor,
  distributeSetsByRole,
  USER_ANCHOR_CAPS,
  BB_MRV_TOLERANCE,
  FEMALE_GLUTE_HIGH_CAP,
  FEMALE_GLUTE_TARGET_CAP,
} from './bb-volume.engine';
import { buildBBExpandedSummary } from './bb-summary.engine';
import { jointGuardScorePenalty, jointGuardActive } from './bb-joint-guard.engine';
import { insulinWindowActive, applyInsulinWindowToPlan } from './bb-insulin-window.engine';
import { recommendPEDMethodology, applyPEDMethodologyToPlan } from './bb-ped-methodology.engine';
import { REP_SCHEMES, schemeFor, applySchemeToPlan, applyBfrPattern } from './bb-rep-schemes.engine';
import { bbVbtRecommendation } from './bb-vbt.engine';
import type { BBRotationReport } from './bb-rotation.engine';
import { estimateSessionTimeWithSupersets, applySupersetPairsToSession, type BBSessionCost } from './bb-fatigue.engine';
import type { BBPlanReport } from './bb-report.engine';

import type { BBPlanValidationResult } from './bb-validator.engine';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from './bb-mobility.engine';
import {
  resolveSpecialization,
  specializationEmphasisFactor,
  specializationMrvFactor,
  isSpecializationWeak,
  isSpecializationFocus,
  canonicalMuscle,
  buildSpecializationSchedule,
  specResForWeekSchedule,
  tradeoffForWeek,
  specializationScheduleText,
  type SpecializationResolution,
  type SpecializationBlock,
} from './bb-specialization.engine';
import { applyTradeoffToPlan } from './bb-tradeoff.engine';

export type BBExtendedPhase = BBPhase | 'resensitization' | 'metabolite';

export function resolveBBPhaseConfig(phase: string, focus?: BBTrainingFocus) {
  if (phase === 'resensitization') {
    const base = getPhaseConfig('accumulation', focus);
    return {
      ...base,
      volumeMultiplier: 0.65,
      rirRange: [3, 2] as [number, number],
      repRange: [10, 14] as [number, number],
      restBase: 90,
      intensityMultiplier: 0.78,
      tempo: '3-1-1-0',
      exerciseMix: { compound: 0.55, isolation: 0.3, cable: 0.15, machine: 0 },
      recoveryPriority: 'high' as const,
    };
  }
  if (phase === 'metabolite') {
    const base = getPhaseConfig('accumulation', focus);
    return {
      ...base,
      volumeMultiplier: 1.05,
      rirRange: [2, 1] as [number, number],
      repRange: [15, 25] as [number, number],
      restBase: 40,
      intensityMultiplier: 0.68,
      tempo: '2-0-1-0',
      exerciseMix: { compound: 0.25, isolation: 0.45, cable: 0.2, machine: 0.1 },
      recoveryPriority: 'medium' as const,
    };
  }
  return getPhaseConfig(phase as BBPhase, focus);
}

export function resolveBBPhaseVolumeMult(phase: string, focus?: BBTrainingFocus): number {
  return resolveBBPhaseConfig(phase, focus).volumeMultiplier ?? 1.0;
}

// P7: приоритет equipment по фазе (формирует пропорцию compound/isolation/cable/machine из PHASE_CONFIGS)
export const PHASE_EQUIPMENT_PREF: Record<string, string[]> = {
  accumulation: ['cable', 'dumbbell', 'machine', 'barbell'],
  intensification: ['barbell', 'machine', 'dumbbell', 'cable'],
  peaking: ['barbell', 'machine', 'dumbbell', 'cable'],
  deload: ['cable', 'bodyweight', 'dumbbell', 'machine'],
  resensitization: ['cable', 'dumbbell', 'machine', 'barbell'],
  metabolite: ['cable', 'dumbbell', 'machine'],
};

export type BBGoal = 'mass' | 'cut' | 'recomp' | 'maintenance' | 'strength_mass';
export type BBVolumeGoal = 'mev' | 'mav' | 'mrv';

export interface MusclePlan {
  muscle: string;
  resolved: string;
  role: 'primary' | 'accessory';
  sets: number;
  exerciseCount: number;
  rir: number;
  reps: number;
  weight: number;
  pool: any[];
  exDatas: any[];
  selType: string;
  rationaleMap: Map<string, string>;
  phaseEquip?: string[];
}

export interface BBBuilderInput {
  patternId: string;
  level: string; // beginner/intermediate/advanced/enhanced
  /** Реальный стаж силовых тренировок. Не заменяется ярлыком level. */
  trainingYears?: number;
  /**
   * G5: боль-мониторинг (Silbernagel) - вердикт + локация. Opt-in: без поля
   * поведение байт-в-байт. Красный = объём x0.6/RIR+2, жёлтый = x0.85/RIR+1,
   * применительно к мышцам локации (колено -> квадрицепс, а не весь план).
   */
  painLevel?: PainLevel;
  /** Локация боли (patellar/achilles/elbow/shoulder/lower_back/other). */
  painLocation?: string | null;
  /** Крепатура/усталость 0-10 (wellness-чек, readiness). >=7 -> объём x0.9. */
  soreness010?: number | null;
  /**
   * Возраст (полных лет). Opt-in: без поля поведение байт-в-байт.
   * Аудит 2026-10: `mastersAdjust`/`adjustVolumeForDemographic` (bb-demographics)
   * существовали, но НЕ имели вызовов — 55-летний и 25-летний получали
   * идентичные MRV-капы и объём. Подключено МЯГКО (только к целевой карте,
   * 40+ → MRV×0.95/0.88/0.8), чтобы возраст влиял на объём, но не ломал
   * калиброванные минимумы. Возраст ≤15 — доп. rationale про технику.
   */
  age?: number;
  /** Способность к bodyweight-упражнениям. Если нет данных — подтягивания
   *  не ставятся как primary; используется pulldown/assisted вместо них. */
  bodyweightCapability?: {
    pullUpsStrict?: number;
    chinUpsStrict?: number;
    dipsStrict?: number;
    pushUpsStrict?: number;
    weightedPullUpLoad?: number;
    assistedPullUpLoad?: number;
  };
  goal: BBGoal;
  weeks: number; // длительность мезоцикла
  workMax?: Record<string, number>; // рабочий максимум на мышцу/движение (кг)
  weakPoints?: string[]; // отстающие группы → MAV↑
  focusGroup?: string; // группа специализации → MAV↑↑
  volumeGoal?: BBVolumeGoal; // цель по объёму: MEV | MAV | MRV
  /**
   * G1: сценарий входа в мезоцикл (где начинает объём относительно цели).
   *
   * - `standard` (дефолт, поведение прежнее): 0.85 → 1.10 — прогрессивная
   *   перегрузка, «разминка» мезоцикла. Первые недели легче цели, чтобы был
   *   запас под рост веса/повторов.
   * - `preloaded`: 1.0 → 1.10 — начать СРАЗУ на цели. Для спортсмена, который
   *   уже знает свою переносимость (возврат после перерыва, короткий блок,
   *   повторный мезо) — разминочные недели только тратят время.
   * - `flat`: 1.0 постоянно — без рампа вообще.
   *
   * Важно (честно): мышцы, запертые на МИНИМУМАХ (PPL-минимумы рук,
   * MEV-гарантии, мелкие группы), этот выбор НЕ двигает — 16 сетов бицепса
   * одинаковы при любом режиме. Замерено пробой.
   */
  volumeRamp?: 'standard' | 'preloaded' | 'flat';
  /**
   * G1-полный (opt-in): Israetel-волна объёма внутри фазы поверх плоского
   * рампа (1.0 → 1.15 → 0.75 → 1.05 + 2.5% за 4 недели). Дефолт выкл —
   * недельные множители остаются прежними.
   *
   * UI: `BbAutoConstructor` → `bb-step-params` («🌊 Волна внутри фазы»),
   * передаётся в generic-путь сборки. Аудит 2026-11 закрыт.
   */
  volumeWave?: boolean;
  specialization?: boolean; // true = слабые на MAV+10%, остальные на MEV
  /** Явное расписание блоков специализации (недели + цели 1-2 мышцы; [] = баланс).
   *  Без него: один блок 6-10 нед, затем возврат к балансу. */
  specializationSchedule?: SpecializationBlock[];
  injuries?: Injury[]; // травмы — группы с активной травмой исключаются из плана
  planStartWeek?: string; // ISO-дата начала мезоцикла (неделя 1) — для per-week оценки травм (fix F)
  favoriteExercises?: string[]; // Любимые упражнения — +15 приоритет при отборе
  excludedExercises?: string[]; // Нелюбимые упражнения — полностью исключаются из пула
  avoidAxialLoad?: boolean; // Убрать осевую нагрузку (присед/становая/жим стоя/гудморнинг)
  /** Меньше многосуставных: заменять присед→гакк/жим ногами, тягу штанги→Смит,
   *  тягу гантелей→на лавке и т.д. (машина/поддержанные вместо свободных). */
  fewerCompound?: boolean;
  /** Режим вариативности упражнений:
   *  - forbid (запрет): строго одни и те же упражнения каждую неделю;
   *  - strict (строгий): смена раз в 4 недели;
   *  - variety (разнообразие): смена упражнения между сессиями, сохраняя нагрузку и паттерн. */
  rotationMode?: 'forbid' | 'strict' | 'variety';
  /** A/B-ротация паттернов (opt-in, только generic-путь): sibling-сессии
   *  одного тега в неделе получают РАЗНЫЕ паттерны (горизонталь vs
   *  вертикаль), а не копии. Недельный объём цел (меняются только имена).
   *  Дефолт выкл — legacy 1-в-1. */
  abPatternRotation?: boolean;
  /** Packing-v2 (opt-in): заливка упражнений до индивидуальных капов
   *  (терпеливые 6 / средние 5 / фикс 3–4) вместо ровного дележа.
   *  Мышцы — PACKING_MUSCLES (спина/грудь; ноги исключены доказанно —
   *  любое изменение формы флиппует MEV-фидеры через косвенный микс).
   *  Недельный объём цел (меняется только нарезка). Дефолт выкл. */
  packingV2?: boolean;
  /** Интенсивность тренинга — управляет отдыхом/плотностью/восстановлением:
   *  - light: отдых +20% (низкая плотность, больше восстановление);
   *  - moderate: ×1.0 (стандарт);
   *  - high: отдых −20% (высокая плотность). */
  intensityLevel?: 'light' | 'moderate' | 'high';
  /** Профиль темпа исполнения (auto по упражнениям/фазе или ручной пресет). */
  tempoProfile?: TempoProfile;
  /** Архитектура мезоцикла: классика / ресенситизация на старте / метаболитный финал. */
  mesoTemplate?: 'classic' | 'resensitization' | 'metabolite';
  /** Жёсткий бюджет времени тренировки (мин): триггерит суперсеты и, при нехватке, подрезку подсобки. */
  maxSessionMinutes?: number;
  /** Пользовательский шаблон сплита (из конструктора Шага 3). */
  customPattern?: SplitPattern;
  /** Разрешить силовые лифты (становая/сумо/жим стоя/армейский) — ТОЛЬКО в
   *  силовом цикле (goal=strength_mass) и только по кнопке пользователя. */
  allowStrengthLifts?: boolean;
  sex?: 'male' | 'female'; // Пол — для приоритета glutes в ножные дни (женский сплит)
  intensityTechnique?: IntensityTechnique; // П6: техника интенсивности для каждого primary
  autoDeload?: boolean; // авто-делод по ACWR
  deloadType?: DeloadType; // тип делода (pump/strength/rest)
  loadStrategy?: LoadStrategy; // стратегия прогрессии нагрузки
  autoRegResult?: {
    // результат авторегуляции (объём/вес/RIR)
    volumeMultiplier: number;
    topSetPctMultiplier: number;
    rirShift: number;
    /** Readiness-сигнал: нужна разгрузка, а не просто снижение объёма. */
    deload?: boolean;
  };
  /** Дозы PED (мг/нед или МЕ/день или мкг). Ключи: 'AAS','insulin','MGF','IGF1','GH'.
   *  Dose-aware: 250 мг ААС ≠ 2000 мг ААС по влиянию на MRV. */
  pedDoses?: Record<string, number>;
  /** Активные PED по классам ('AAS'|'insulin'|'MGF'|'IGF1'|'GH') — вход правила
   *  режима объёма (`bb-ped-profile.volumeRegimeOf`): курс — AAS/GH/инсулин,
   *  пептиды (MGF/IGF-1) — отдельный тир со своей дозо-кривой. Раньше списка не
   *  было, и билдер считал курсом любую положительную дозу. */
  peds?: string[];
  /** Явный режим фармы: true — курс, false — фаза off (гасит и профиль, и пептиды). */
  onCourse?: boolean;
  /** Интенсивность курса — дополнительный MRV boost (mild 1.0 / moderate 1.04 / heavy 1.08). */
  courseIntensity?: CourseIntensity;
  /** Доступное оборудование (штанга/гантели/блок/машина/гири/свой вес) — фильтр отбора упражнений. */
  equipment?: string[];
  /** Методика порядка упражнений в сессии (compound_first по умолчанию; pre_exhaust — изоляция основной мышцы первой). */
  methodology?: SessionMethodology;
  /** P0-5 (audit 2026-07): множитель MRV по данным лаборатории (0.7-1.0).
   *  Источник: labTrainingAdjust(linked.labAnalysis).mrvMultiplier (UI-side).
   *  Применяется ПОСЛЕ PED-множителя: effectiveMrvMult = pedMrvMult × labMrvMultiplier.
   *  ALT↑/CRP↑/HCT↑/низкий тестостерон → снижение допустимого объёма. */
  labMrvMultiplier?: number;
  /** P0-5: текстовые предупреждения лаборатории (пробрасываются в rationale плана). */
  labWarnings?: string[];
  /** P0-5: рекомендация по интенсивности из лаборатории (пробрасывается в rationale). */
  labIntensityNote?: string;
  /** Фаза 4.28: ручной оверрайд множителя восстановления (0.6–1.5) из визарда.
   *  Умножает недельный бюджет и MRV-капы поверх метрик восстановления (сон/HRV/стресс). */
  recoveryMultOverride?: number;
  /** Тип тренировки: strength/hypertrophy/endurance. Влияет на RIR/reps/tempo по Schoenfeld 2021/2022. */
  trainingFocus?: BBTrainingFocus;
  /** % жира в теле (0-50). Влияет на восстановление: >25% → MRV×0.9 (Helms 2022). */
  bodyFat?: number;
  /** Жировая масса тела в кг. Чем выше LBM, тем больше объём способен восстановить (Helms 2022). */
  leanMass?: number;
  /** HRV (мс) — сегодняшний RMSSD. Оценивается ТОЛЬКО против личной базы (Plews 2013,
   *  PMID 23535808: абсолютные пороги между людьми не переносимы; норма 20–100 мс).
   *  База — `hrvBaseline`/`hrvBaselineZ` явно, иначе из `he_hrv_log`; без базы объём не трогаем. */
  hrvMs?: number;
  /** Личная HRV-база (среднее RMSSD, мс). */
  hrvBaseline?: number;
  /**
   * Отклонение lnRMSSD от базы в единицах SWC — предпочтительный способ.
   * UI пока не имеет источника SWC: `BbAutoConstructor` передаёт только
   * `hrvBaseline`; поле остаётся API-входом для дневника/импорта.
   */
  hrvBaselineZ?: number;
  /** Часы сна за ночь. >7 = high, 6-7 = medium, <6 = low (Watson 2022). */
  sleepHours?: number;
  /** Субъективный стресс 1-10. Low(1-3)=high readiness, Medium(4-6)=medium, High(7-10)=low (Kreher 2022). */
  stressLevel?: number;
  /** Множитель эксцентрической нагрузки. 1.0 = норма, 1.1-1.2 = eccentric overload (Schoenfeld 2021). */
  eccentricMult?: number;
  /** Профицит калорий (ккал/день). 250-500 = оптимальный рост (Helms 2014). */
  calorieSurplus?: number;
  /** Белок г/кг. 1.6-2.2 = оптимально (Helms 2022). <1.0 → снижение MRV. */
  proteinPerKg?: number;
  /** PRO: ограничения мобильности — фильтр упражнений по биомеханике.
   *  'shoulder' — ограниченная плечевая мобильность → исключить overhead press, behind neck.
   *  'hip' — ограниченная тазобедренная мобильность → исключить deep squats, prefer hack squat.
   *  'ankle' — ограниченная голеностопная мобильность → prefer leg press over squat.
   *  'lower_back' — проблемы с поясницей → исключить conventional deadlift, barbell row.
   *  'wrist' — проблемы с запястьями → исключить straight-bar curl, prefer cable. */
  mobilityRestrictions?: string[];
  /** P0-19: запрещённые шаблоны движений (ступень возврата после травмы) — фильтруются в пуле. */
  bannedPatterns?: string[];
  /** PRO: предыдущий мезоцикл — для auto-progress весов, ротации упражнений, объёмной прогрессии.
   *  Если передан, buildBBPlan извлекает из него: peak-week веса → стартовые веса +2.5-5кг,
   *  список упражнений → ротация (избегаем повторов), per-muscle volume → +1-2 сета. */
  previousPlan?: BBPlan;
  /**
   * Фаза 2.7: cooldown-история упражнений (имена + паттерны), недавно
   * использованных в прошлых планах/дневнике. Подаётся в buildSession как
   * ротационное «понижение приоритета» (мягкое избегание повторов в течение
   * cooldown-окна), совместимо с cross-meso rotation.
   *
   * UI: `BbAutoConstructor` собирает историю из последней недели сохранённого
   * плана (`previousPlan`) и передаёт её в generic-путь. Аудит 2026-11 закрыт.
   */
  cooldownHistory?: Array<{ exerciseName: string; pattern?: string }>;
  /**
   * Волна-3.12: VBT-вход из дневника/хаба — потеря скорости лучший→последний
   * повтор прошлой сессии. Порог ≥25% → объём ×0.9/RIR+1; ≥40% → ×0.8/RIR+2
   * (Pareja-Blanco 2020: дальше только усталость без прибавки). Не мутирует
   * капы; без входа план байт-в-байт прежний.
   */
  vbt?: { lift?: string; bestVelocity: number; lastVelocity: number; weightKg?: number };
  /**
   * Волна-3.13: readiness до/после последней разгрузки (из дневника/хаба).
   * Если overreachingCheck не «очищен» — после первой разгрузки плана ставится
   * вторая микро-разгрузка (−20% объём, RIR+2) с rationale.
   *
   * @unsupported-in-ui (аудит 2026-11, BB-10) — источника before/after в UI нет,
   * поэтому поле сознательно не передаётся и не имитируется. Включать только
   * вместе с реальным дневниковым источником замеров до/после разгрузки.
   */
  deloadReadiness?: { before: number; after: number; soreness?: number };
  /** Суперсеты-антагонисты (грудь↔спина, бицепс↔трицепс, квадры↔хамсы). */
  supersetMode?: 'none' | 'antagonist' | 'same_muscle' | 'giant';
  /** Схема объёма памп-изоляций: GVT 10×10 / FST-7 / 8×8 Gironda. */
  volumeScheme?: 'standard' | 'gvt' | 'fst7' | 'gironda';
  /** DUP-волна тяж/лёг (проф-методика): чередование характера дня и диапазона
   *  повторов. Накладывается в конце сборки — ДО финального снимка, поэтому
   *  weeklyVolume/validation/report описывают уже DUP-план, а `dupMode` попадает
   *  в `inputSnapshot` (иначе replan терял выбор: UI накладывал DUP снаружи, а
   *  снимок билдера оставался пустым). Новичку не применяется. */
  dupMode?: DUPMode;
  /** Мышцы, к primary которых применяется DUP (пусто = ко всем primary). */
  dupMuscles?: string[];
  /** Ручной оверрайд MGF/IGF1-фазы (UI-селектор): 'auto' — по стеку.
   *  Форсит pedPhase/pedPhaseByWeek целиком (схемы, пометки, превью). */
  pedPhaseOverride?: 'auto' | 'proliferation' | 'differentiation';
  /** DC-лайт (Dante): ротация-3 primary, widowmaker 1×20 квадрам, круиз-каденс.
   *  Гейт: AAS heavy (≥750) + advanced/enhanced, иначе игнорируется с пометкой. */
  dcMode?: boolean;
  /** Объёмный vs обычный — кнопка с пояснением, капы от уровня */
  trainingVolumeMode?: 'standard' | 'high';
  /** BFR-режим: окклюзия 20-30% 1RM, 30-15-15-15, 30с. Только для памп-изоляций, тяж не трогает. */
  bfrMode?: boolean;
  /** Blast/Cruise: 8н blast (×1.15) / 4н cruise (×0.85, RIR +1), повторяется. Только на курсе. */
  blastCruiseEnabled?: boolean;
  blastWeeks?: number; // по умолчанию 8
  cruiseWeeks?: number; // по умолчанию 4
  /** Фаза активного курса: auto / course (или 'on') / cruise (×0.85, RIR+1) / pct (natural, восст ×0.80, RIR+1) / off (natural). */
  pedPhase?: 'auto' | 'on' | 'course' | 'cruise' | 'pct' | 'off';
  /** Эстрадиол (пг/мл) из анализов: <15 активирует суставной гард. */
  estradiolPgMl?: number;
  /** Epic A: персональная калибровка MEV (bb-mev-calibration.engine). Оверрайд
   *  популяционных landmarks внутри существующих капов (потолок MRV не растёт выше +30%).
   *  Если не передан — buildBBPlan автоматически читает из хранилища he_bb_mev_calibration. */
  mevCalibration?: MEVCalibration | null;
  /** R1: явный rehab-возврат мышц (прогрессивная рампа объёма/веса/RIR по неделям).
   *  Отдельно от graded-травм (те уже имеют date-рампу getInjuryVolumeFactor) —
   *  применяется ТОЛЬКО к перечисленным мышцам, не стекаясь с ними. */
  rehabMuscles?: string[];
  /** Неделя старта rehab-рампы (по умолчанию 1). */
  rehabWeekStart?: number;
  /** R2: серия предыдущих мезо для тоннаж-прогрессии (Fitbod-парадигма): целевой
   *  объём следующего мезо масштабируется фактическим ростом тоннажа (кап 0.9..1.15).
   *  ≥2 планов включают множитель; один/нет — без изменений. */
  previousPlans?: BBPlan[];
  /** P1: набор пластин для реалистичного округления весов (микрозагрузка per-gym).
   *  Если передан — все рабочие веса плана округляются к достижимым на этом наборе. */
  availablePlates?: number[];
  /** P1: женский цикл — день цикла (1-based). В лютеиновую фазу для женщин — лёгкая
   *  модуляция объёма (×0.95) вне prep. */
  cycleDay?: number;
  cycleLength?: number;
  /** P2 D: дневные данные носимого (he_wearable_daily). Перекрывают ручной HRV/сон в recovery. */
  wearable?: WearableDaily | null;
  /** P1: целевой % жира — уточняет агрессивность cut/recomp (далеко от цели → объём ближе к MEV). */
  targetBodyFat?: number;
}

/**
 * Объёмный профиль спины для продвинутых атлетов.
 * В старой версии enhanced менял в основном число упражнений, но не имел
 * отдельного недельного бюджета back. Здесь стаж ограничивает доступный
 * enhanced-объём: PED не превращает новичка в pro автоматически.
 */
function backVolumeProfile(
  level: string,
  trainingYears?: number,
): { targetMult: number; capMult: number; extraExercises: number } {
  const years = Number.isFinite(trainingYears) ? Math.max(0, trainingYears as number) : 0;
  if (level !== 'enhanced') return { targetMult: 1, capMult: 1, extraExercises: 0 };
  if (years >= 6) return { targetMult: 2.2, capMult: 2.2, extraExercises: 3 };
  if (years >= 3) return { targetMult: 1.8, capMult: 1.8, extraExercises: 2 };
  if (years >= 1) return { targetMult: 1.15, capMult: 1.15, extraExercises: 0 };
  return { targetMult: 1, capMult: 1, extraExercises: 0 };
}

/**
 * Объёмный профиль ног для продвинутых атлетов.
 */
function legVolumeProfile(
  level: string,
  trainingYears?: number,
): { targetMult: number; capMult: number; extraExercises: number } {
  const years = Number.isFinite(trainingYears) ? Math.max(0, trainingYears as number) : 0;
  if (level !== 'enhanced') return { targetMult: 1, capMult: 1, extraExercises: 0 };
  if (years >= 6) return { targetMult: 1.8, capMult: 1.8, extraExercises: 2 };
  if (years >= 3) return { targetMult: 1.45, capMult: 1.45, extraExercises: 1 };
  if (years >= 1) return { targetMult: 1.15, capMult: 1, extraExercises: 0 };
  return { targetMult: 1, capMult: 1, extraExercises: 0 };
}

/**
 * Объёмный профиль груди/плеч для продвинутых атлетов.
 * Грудь требует разных углов (плоский/наклонный/растянутый), а плечи —
 * разделения front/mid/rear с учётом косвенной нагрузки от жимов.
 */
function torsoVolumeProfile(
  level: string,
  trainingYears?: number,
): { targetMult: number; capMult: number; extraExercises: number } {
  const years = Number.isFinite(trainingYears) ? Math.max(0, trainingYears as number) : 0;
  if (level !== 'enhanced') return { targetMult: 1, capMult: 1, extraExercises: 0 };
  if (years >= 6) return { targetMult: 1.6, capMult: 1.6, extraExercises: 1 };
  if (years >= 3) return { targetMult: 1.35, capMult: 1.35, extraExercises: 1 };
  if (years >= 1) return { targetMult: 1.12, capMult: 1.12, extraExercises: 0 };
  return { targetMult: 1, capMult: 1, extraExercises: 0 };
}

export interface BBSet {
  reps: number;
  rir: number;
  weight: number; // кг
  technique?: string;
  tempo?: string; // PRO: нотация темпа (напр. "2-1-1-0")
  restSeconds?: number; // PRO: отдых между подходами
}

export interface BBExercise {
  muscle: string;
  name: string; // Добавлено: конкретное упражнение из каталога
  role: 'primary' | 'accessory';
  character: DayCharacter;
  sets: number;
  repsRange: [number, number];
  rir: number;
  workSets: BBSet[];
  exerciseName?: string;
  exerciseType?: string; // 'compound' | 'isolation' | 'cable' | 'machine' etc. — для prescribeLoad
  tempoSpec?: string; // PRO: нотация темпа из bb-tempo-rest
  restSeconds?: number; // PRO: отдых между подходами
  comment?: string; // PRO: тренерский комментарий (роль/слабые/фаза/нагрузка)
  warmupSets?: { load: number; reps: number }[]; // PRO: разминочные подходы (для compounds)
  rationale?: string; // PRO: почему выбрано именно это упражнение
  /** Структурированная инструкция из Exercise Lab, без необходимости парсить comment. */
  executionProfile?: import('./bb-exercise-instructions.engine').ExerciseInstructionProfile;
  backSubgroup?: 'back_width' | 'back_thickness' | 'upper_back' | 'rear_delts' | 'traps' | 'erectors';
  /** Детальная подгруппа для UI-детализации (клик по мышце → подгруппы). Опционально, не влияет на логику отбора. */
  subgroup?: string;
  chestSubgroup?: 'chest_upper' | 'chest_mid' | 'chest_lower';
  movementPattern?: string;
  /** Разминочное упражнение на целевую группу (3×10-15 лёгких). Не входит в объём/бюджет. */
  warmupActivator?: boolean;
  /** Суперсет-антагонист: имя партнёра по паре (грудь↔спина, бицепс↔трицепс и т.д.). */
  supersetWith?: string;
  /** Фаза 2.8: номер суперсет-группы (общий у партнёров) — плеер чередует A1/B1/A2/B2. */
  supersetGroup?: number;
  /** Фаза 2.8: позиция в паре (0=первый, 1=второй) — чередование A/B. */
  supersetSlot?: 0 | 1;
  /** Опциональные сеты «при наличии сил» (⚡): задняя дельта +4, бицепс +3.
   *  Не входят в целевой минимум и в MRV-гарантию; срезаются первыми бюджетом. */
  optional?: boolean;
  /** PRO-4 S4: унилатеральная работа слабой стороны первой (структура, не клон комментария). */
  side?: 'left' | 'right';
  unilateral?: boolean;
  /** Волна 5.3 (BB-AUTO-EXHAUSTIVE-PRO): структурный тег техники, выставленный
   *  кодом (не парсинг комментария). Сейчас: 'widowmaker' — добивочный DC 1×20
   *  в финализаторе. Комментарий остаётся для UI/печати; потребители читают тег
   *  с legacy-фолбэком на комментарий (`isWidowmakerExercise` в bb-rep-schemes). */
  techniqueTag?: 'widowmaker';
  /** D-1 (итерация C): правило прогрессии для этого упражнения — «что делать,
   *  когда верх диапазона достигнут». Заполняется финализатором для ВСЕХ путей
   *  сборки (сплит/цикл/программа), поэтому не зависит от парсинга комментария. */
  progressionRule?: string;
}

export interface BBSession {
  day: number; // 1-based в ротации
  weekOffset: number; // абсолютный день с учётом повторов ротации
  character: DayCharacter;
  sessionTag?: string;
  exercises: BBExercise[];
}

export interface BBWeek {
  /** Волна 0, п. 0.5: неделя уже прошла авто-taper финализатора — повторная
   *  финализация её пропускает (идемпотентность revalidate). */
  taperApplied?: boolean;
  week: number;
  phase?: BBPhase;
  deload?: boolean;
  taper?: boolean;
  /** Волна 5.3: структурный флаг «неделя-разгрузка» (фаза deload / deload-флаг /
   *  второй overreaching-делод). Потребители (finalize) читают флаг, а не парсят
   *  комментарии; комментарий остаётся для UI/печати. */
  isDeloadLike?: boolean;
  /** G1: недельные потолки рампа «Вход в мезоцикл» (мышца → cap сетов).
   *  Считаются в недельном цикле и переживают клонирование финализатора
   *  (`...week`), поэтому финальное применение в конце buildBBPlan не
   *  пересчитывает множители заново. Делод-недели поля не несут (ramп их не режет). */
  rampCap?: Record<string, number>;
  /** G1: недельный множитель объёма (ramp × blast/cruise × волна) — база
   *  пересчёта капов в финальном применении от СОГЛАСОВАННЫХ целей. */
  rampMult?: number;
  sessions: BBSession[];
}

/** Детальная подгруппа упражнения — display-only, не влияет на отбор/MRV. */
export function deriveExerciseSubgroup(muscle: string, name: string, backSubgroup?: string): string | undefined {
  const n = String(name || '').toLowerCase();
  const m = String(muscle || '').toLowerCase();
  if (m === 'chest') {
    if (/наклон.*верх|верх.*груд|incline.*press|incline.*dumbbell|жим.*наклон/i.test(n)) return 'chest_upper';
    if (/отрицат|decline|брусь|dip/i.test(n)) return 'chest_lower';
    return 'chest_mid';
  }
  if (m === 'back') {
    if (backSubgroup) return String(backSubgroup);
    if (/подтяг|pull.?up|chin|тяга.*верх|lat.?pull|вертикаль/i.test(n)) return 'back_width';
    if (/тяга.*гантел|тяга.*штан|row|горизонт/i.test(n)) return 'back_thickness';
    if (/шраг|shrug/i.test(n)) return 'traps';
    if (/задн.*дельт|rear.?delt|face.?pull/i.test(n)) return 'rear_delts';
    if (/разгиб|extension|good.?morning|гиперэкстенз/i.test(n)) return 'erectors';
    return 'upper_back';
  }
  if (m === 'shoulders') {
    if (/жим|press|армей|overhead|военный/i.test(n) && !/мах/i.test(n)) return 'delt_front';
    if (/задн|rear|обратн/i.test(n)) return 'delt_rear';
    if (/мах|lateral|отведение|raise|подъем/i.test(n)) return 'delt_mid';
    return 'delt_mid';
  }
  if (m === 'biceps') {
    if (/молот|hammer/i.test(n)) return 'biceps_brachialis';
    if (/наклон|incline/i.test(n)) return 'biceps_long';
    if (/скотт|проповед|preacher|концентр/i.test(n)) return 'biceps_short';
    return 'biceps_long';
  }
  if (m === 'triceps') {
    if (/над.*голов|overhead|француз/i.test(n)) return 'triceps_long';
    if (/канат|верёвк|pushdown|блок/i.test(n)) return 'triceps_lateral';
    return 'triceps_medial';
  }
  if (m === 'quads') {
    if (/разгиб|extension/i.test(n)) return 'quads_rectus';
    if (/фронт|front/i.test(n)) return 'quads_vastus';
    return 'quads_mid';
  }
  if (m === 'hamstrings') {
    if (/сгиб|curl|лежа|сидя/i.test(n)) return 'ham_biceps';
    if (/румын|rdl|мёртв|мертв/i.test(n)) return 'ham_semi';
    return 'ham_mid';
  }
  if (m === 'glutes') {
    if (/ягодич.*мост|hip.?thrust|glute.?bridge/i.test(n)) return 'glutes_max';
    if (/отведение|abduct/i.test(n)) return 'glutes_med';
    return 'glutes_max';
  }
  if (m === 'calves') return 'calves_soleus';
  if (m === 'abs') return 'abs_upper';
  if (m === 'forearms') return 'forearms_flex';
  if (m === 'traps') return 'traps_upper';
  return undefined;
}

export interface BBPlan {
  pattern: SplitPattern;
  weeks: BBWeek[];
  rotationMuscleVolume: Record<string, number>; // MAV×ротация на мышцу
  rationale: string[];
  /** ISO-дата старта мезоцикла (YYYY-MM-DD), синхронизируется с календарём/ICS/рантаймом. */
  planStartWeek?: string;
  /** P2-4: уровень пользователя (для bb-metrics без duck-typing). */
  level?: string;
  /** Volume-landmarks (MEV/MAV/MRV) по пиковой неделе — единый источник, как в PL/ручном. */
  volumeLandmarks?: VolumeLandmarkRow[];
  /** Частота тренировок каждой мышцы в неделю (1×/2×/3×) — ключевой фактор гипертрофии. */
  muscleFrequency?: Record<string, number>;
  volumeTargets?: Record<string, BBVolumeTarget>;
  rotationReport?: BBRotationReport;
  fatigueReport?: Array<{ week: number; sessions: Array<BBSessionCost> }>;
  weeklyVolume?: Record<
    number,
    Record<string, { directSets: number; effectiveSets: number; fatigueWeightedSets: number }>
  >;
  report?: BBPlanReport;
  balanceReport?: import('./bb-balance.engine').BBBalanceReport;
  validation?: BBPlanValidationResult;
  /** Фактический per-muscle MRV-кап после всех множителей (PED/recovery/lab/стаж).
   *  Используется валидатором вместо landmarks.mrv, который не учитывает
   *  enhanced/стажевые множители. */
  mrvByMuscle?: Record<string, number>;
  /** Ф1.1 (CYCLE-SYSTEM-FULL-AUDIT): источник управляет своей периодизацией
   *  (cycle-convert с meta.deloadWeeks) — авто-taper финализатора поверх не
   *  накладывается (taper-окно «3 недели перед делодом» резало рабочий блок
   *  после серединного делода cycle-bb-08). */
  sourceDeloads?: boolean;
  /** PED-адаптация (дозы → MRV/восстановление) — сохраняется в плане для
   *  injury-предупреждений: суставная нагрузка при PED-интенсификации выше
   *  (сухожилия/связки не успевают за мышечным ростом). */
  pedAdaptation?: {
    combinedMrvMultiplier: number;
    combinedRecoveryMultiplier: number;
    activePEDs: string[];
    pedDoses: Record<string, number>;
    risks: string[];
  };
  safetyConstraints?: {
    equipment?: string[];
    excludedExercises?: string[];
    excludedMuscles?: string[];
    avoidAxialLoad?: boolean;
  };
  /** Контекст специализации и лимитов — сохраняется в плане, чтобы повторная
   *  финализация (после ручных правок в «Коррекции») не теряла донорскую
   *  политику и не возвращала объём донорам. */
  specializationSchedule?: import('./bb-specialization.engine').SpecializationSchedule;
  priorityMuscles?: string[];
  mrvMultiplier?: number;
  maxWorkingSets?: number;
  maxExercises?: number;
  gradedMuscles?: string[];
  mobilityRestrictions?: string[];
  /** Волна 0 follow-up (аудит-2): контекст финализации (ПЕД/стаж/сессионные
   *  капы) — повторная финализация (revalidate) читает его и не считает капы
   *  как у натурала. См. finalizeBBPlan. */
  buildContext?: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    /** Проход 17: режим объёма (пептиды/курс/натурал) — revalidate масштабирует
     *  MRV по той же кривой, что сборка. */
    volumeRegime?: VolumeRegime;
    doseAwareMrv?: number;
    courseIntensity?: string;
    maxWorkingSets?: number;
    maxExercises?: number;
    priorityMuscles?: string[];
    specializationSchedule?: any;
    mrvMultiplier?: number;
    gradedMuscles?: string[];
    mobilityRestrictions?: string[];
    sex?: 'male' | 'female';
    patternId?: string;
    autoTaper?: boolean;
    trainingVolumeMode?: 'standard' | 'high';
    autoIntensityTechniques?: boolean;
    inputWarnings?: string[];
  };
  /** Расширенная недельная сводка сетов (по мышцам: сессии/рабочие/разминочные/паттерны). */
  expandedSummary?: import('./bb-summary.engine').BBExpandedSummary;
  // Полный слепок выбранных кнопок — чтобы отчёт соответствовал реальным настройкам (а не «от новичка»)
  trainingVolumeMode?: 'standard' | 'high';
  volumeGoal?: string;
  goal?: string;
  trainingFocus?: string;
  methodology?: string;
  methodologyApplied?: boolean;
  supersetMode?: string;
  volumeScheme?: string;
  dupMode?: string;
  /** Мышцы per-muscle DUP (пусто = все primary). */
  dupMuscles?: string[];
  trainingYears?: number;
  courseIntensity?: string;
  bfrMode?: boolean;
  blastCruiseEnabled?: boolean;
  blastWeeks?: number;
  cruiseWeeks?: number;
  inputSnapshot?: {
    level?: string;
    goal?: string;
    trainingVolumeMode?: 'standard' | 'high';
    volumeGoal?: string;
    trainingFocus?: string;
    methodology?: string;
    supersetMode?: string;
    volumeScheme?: string;
    dupMode?: string;
    /** Мышцы per-muscle DUP (пусто = все primary). */
    dupMuscles?: string[];
    trainingYears?: number;
    courseIntensity?: string;
    fewerCompound?: boolean;
    rotationMode?: string;
    /** A/B-ротация паттернов (opt-in): sibling-сессии — разные движения. */
    abPatternRotation?: boolean;
    /** Packing-v2 заливка (opt-in, пилот back). */
    packingV2?: boolean;
    intensityLevel?: string;
    avoidAxialLoad?: boolean;
    equipment?: string[];
    injuries?: any[];
    mobilityRestrictions?: string[];
    favoriteExercises?: string[];
    excludedExercises?: string[];
    autoDeload?: boolean;
    deloadType?: string;
    loadStrategy?: string;
    eccentricMult?: number;
    calorieSurplus?: number;
    proteinPerKg?: number;
    labMrvMultiplier?: number;
    bodyFat?: number;
    leanMass?: number;
    hrvMs?: number;
    sleepHours?: number;
    stressLevel?: number;
    weakPoints?: string[];
    focusGroup?: string;
    /** Полный контракт replan: всё, что влияет на пересборку остатка. */
    sex?: 'male' | 'female';
    pedDoses?: Record<string, number>;
    /** Проход 17: классы препаратов и явный режим — replan обязан сохранять
     *  «пептиды/натурал/курс», иначе пересборка остатка меняла тир объёма. */
    peds?: string[];
    onCourse?: boolean;
    intensityTechnique?: string;
    autoIntensityTechniques?: boolean;
    autoRegResult?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number; deload?: boolean };
    volumeRamp?: string;
    volumeWave?: boolean;
    age?: number;
    cycleDay?: number;
    cycleLength?: number;
    painLevel?: any;
    painLocation?: string | null;
    soreness010?: number | null;
    rehabMuscles?: string[];
    rehabWeekStart?: number;
    bodyweightCapability?: BBBuilderInput['bodyweightCapability'];
    availablePlates?: number[];
    planStartWeek?: string;
    mesoTemplate?: BBBuilderInput['mesoTemplate'];
    maxSessionMinutes?: number;
    customPattern?: SplitPattern;
  };
}

/** Пучок дельты для упражнения: в плане плечевые движения помечены 'shoulders'
 *  (каталог отдаёт delt_mid/delt_rear только у части записей), поэтому пучок
 *  определяется по названию. Единое правило для отчёта объёма
 *  (`getBBVolumeLandmarks`) и auto-MEV-фидера — иначе фидер добивает не ту
 *  головку, которую показывает отчёт. Не-плечевые ключи возвращаются как есть. */
export function bbShoulderHeadOf(ex: {
  muscle?: string;
  name?: string;
  exerciseName?: string;
  targetMuscle?: string;
}): string {
  const muscle = String(ex.muscle || '');
  if (muscle !== 'shoulders') return collapseKey(muscle);
  const tgt = String(ex.targetMuscle || '').toLowerCase();
  if (/задн/.test(tgt) && !/средн|передн/.test(tgt)) return 'delt_rear';
  const nm = String(ex.name || ex.exerciseName || '').toLowerCase();
  // Задняя дельта: face pull («тяга к лицу»), разведения/махи в НАКЛОНЕ (в т.ч. «сидя в наклоне»),
  // обратные разведения, «задняя дельта».
  if (/задн|rear|обратн|тяга.*лиц|face.?pull|наклон.*(разводк|мах|сведен)|(разводк|мах|сведен).*наклон/i.test(nm))
    return 'delt_rear';
  if (/жим|press|армей|overhead|военный/i.test(nm) && !/мах|lateral|отведен/i.test(nm)) return 'delt_front';
  if (/мах|lateral|отведен|raise|подъем/i.test(nm)) return 'delt_mid';
  return 'shoulders';
}

/** Задняя дельта по НАЗВАНИЮ, независимо от текущей метки мышцы: до поздней
 *  нормализации задняя дельта часто живёт в теге `back` («Разведение на заднюю
 *  дельту», «Тяга к лицу»), поэтому счётчик по метке видел 0–2 сета при 4
 *  реальных и фидер добивал ещё раз (bro_5: задняя дельта 8 при MEV 4). */
export function isRearDeltNamed(name?: string): boolean {
  return /задн\w*\s*дельт|наклон\w*\s*дельт|на заднюю дельт|тяга.*лиц|face.?pull|обратн\w*\s*(сведен|бабоч)|rear.?\s*delt/i.test(
    String(name || ''),
  );
}

/**
 * Агрегация объёма BB-плана по группам мышц и сравнение с volume-landmarks (MEV/MAV/MRV).
 * Берётся пиковая по суммарному объёму неделя (наиболее нагруженная) — «худший случай».
 * PRO-ключи мышц (delt_front/mid/rear и т.п.) коллапсируются к каноническому EN-ключу.
 */
export function getBBVolumeLandmarks(plan: BBPlan, level: string, pedMrvMult = 1): VolumeLandmarkRow[] {
  let peakIdx = 0,
    peakTotal = -1;
  const weekGroups: Record<number, Record<string, number>> = {};
  plan.weeks.forEach((wk, i) => {
    const g: Record<string, number> = {};
    for (const s of wk.sessions)
      for (const ex of s.exercises) {
        const ck = bbShoulderHeadOf(ex);
        g[ck] = (g[ck] || 0) + (ex.sets || 0);
      }
    weekGroups[i] = g;
    const total = Object.values(g).reduce((a, b) => a + b, 0);
    if (total > peakTotal) {
      peakTotal = total;
      peakIdx = i;
    }
  });
  const peak = weekGroups[peakIdx] || {};
  return computeVolumeLandmarks(peak, level, { labMult: pedMrvMult, peakWeek: peakIdx + 1 });
}

// sessionTag -> мышцы (канонические EN-ключи) — импортированы из bb-day-types (FIX-8, единый источник)

/** Проверить, является ли упражнение задней дельтой (rear delt).
 *  Включает и «чистые» rear-delt движения, и комбинированные средняя+задняя
 *  (Lu raise, Y-raise) — они по факту нагружают заднюю дельту наравне со средней
 *  и должны исключаться из Push/Chest-дней так же, как face pull/rear delt fly. */
export function isRearDeltExercise(name: string): boolean {
  return /наклон.*дельт|rear|тяга.*лиц|face.*pull|бабочка|задн.*дельт|обратн.*сведен|обратн.*бабоч|lu.?raise|y-raise|y raise/i.test(
    name || '',
  );
}
/** Проверить, является ли день Push/Chest/Shoulders (не Pull/Back). */
function isPushDayTag(sessionTag: string): boolean {
  const t = (sessionTag || '').toLowerCase();
  return t.includes('push') || t === 'chest' || (t.includes('shoulders') && !t.includes('pull'));
}

/**
 * Гранулярные слабые группы → конкретные упражнения для приоритета.
 * При выборе weakPoint='delt_mid' — махи в стороны получают +20 к скору.
 * При выборе weakPoint='back_width' — подтягивания/пуллдауны получают +20.
 * При выборе weakPoint='chest_upper' — жимы на наклонной получают +20.
 */
const WEAK_EXERCISE_BONUS: Record<string, (name: string) => boolean> = {
  chest_upper: (n) => /жим.*(наклон|incline|верх)|incline.*press/i.test(n),
  chest_lower: (n) => /жим.*(сниз|decline|отриц)|decline.*press/i.test(n),
  back_width: (n) => /подтяг|pull.?up|тяга.*верх|lat.?pull|пуллдаун/i.test(n),
  back_thickness: (n) => /тяга.*(наклон|штанг|гантел|груд|пояс)|row/i.test(n) && !/верх|подтяг/i.test(n),
  delt_front: (n) => /жим.*(стоя|сидя|армей|overhead)|кубическ/i.test(n),
  delt_mid: (n) => /мах.*(сторону|гантел|блок|кроссов)|lateral.*raise|отведение/i.test(n),
  delt_rear: (n) => isRearDeltExercise(n),
  glutes: (n) => /ягодичн.*мост|hip.?thrust|glute.?bridge|отведен.*ног|kick.?back/i.test(n),
  hamstrings: (n) => /сгибан.*ног|leg.?curl|румын|rdl/i.test(n),
  quads: (n) => /присед|squat|жим.*ног|leg.?press|разгибан.*ног/i.test(n),
  calves: (n) => /подъём.*носк|подъем.*носк|calf/i.test(n),
  biceps: (n) => /сгибан.*рук|бицепс|curl|молот/i.test(n),
  triceps: (n) => /разгибан.*рук|трицепс|pushdown|француз/i.test(n),
  forearms: (n) => /запяст|предплеч|wrist|пронац/i.test(n),
  traps: (n) => /шраг/i.test(n),
  abs: (n) => /скручиван|crunch|пресс|подъём.*ног|подъем.*ног/i.test(n),
};

/** Получить бонус к скору для упражнения по гранулярной слабой группе. */
function weakExerciseBonus(exName: string, weakPoints: string[]): number {
  let bonus = 0;
  for (const wp of weakPoints) {
    const matcher = WEAK_EXERCISE_BONUS[wp];
    if (matcher && matcher(exName)) bonus += 20;
  }
  return bonus;
}

/** Маппинг гранулярных слабых групп в канонические мышцы (для объёма/MRV).
 *  P0-3 (audit 2026-08): экспортирован для переиспользования в cycle-to-plan / bb-weakpoint / bb-selector,
 *  чтобы гранулярные слабые группы (chest_upper, back_width, delt_mid) корректно
 *  маппились в канонические мышцы (chest, back, shoulders) при проверках. */
export const WEAK_TO_MUSCLE: Record<string, string> = {
  chest: 'chest',
  chest_upper: 'chest',
  chest_lower: 'chest',
  // Волна 5.2 (BB-AUTO-EXHAUSTIVE-PRO): зоны WEAK_PATTERN_REQ (chest_mid/upper_back/rear_delts)
  // раньше падали в фолбэк «каноническая = сама зона» → гарантия паттерна была молча мёртвой.
  chest_mid: 'chest',
  upper_back: 'back',
  rear_delts: 'shoulders',
  back: 'back',
  back_width: 'back',
  back_thickness: 'back',
  shoulders: 'shoulders',
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
  quads: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  abs: 'abs',
  traps: 'traps',
  // Нижняя спина (зона WEAK_PATTERN_REQ, паттерн — гиперэкстензия): в ББ-классификации
  // гиперэкстензия/back-extension = hamstrings (hinge-ветка), поэтому гарантия должна
  // искаться в ham-сессиях, а не в 'back' (иначе кандидатов нет и паттерн молчит).
  lower_back: 'hamstrings',
  neck: 'traps',
  // Аддукторы (K1 CORR-HUB): отдельной мышцы в BB-модели нет — тазовая зона,
  // ведём через glutes (учёт объёма/сессия/вес инъекции); сила-тест — сигнал add-weak.
  adductor: 'glutes',
};

/** Для каких мышц в BB-контексте ВСЕГДА брать только изоляцию (нет compound аналогов). */
const ALWAYS_ISOLATION: Set<string> = new Set(['calves', 'forearms', 'abs']);

/** P0-1: arms muscle set — используется в buildSession (budget reserve) и buildBBPlan (arm guarantee). */
const ARM_MUSCLES_SET = new Set(['biceps', 'triceps', 'forearms']);

// "Золотой стандарт" ББ-упражнений (максимально эффективные для гипертрофии).
// Приоритизируются в generic-планах (без специализации/слабых точек).
// ББ-логика: наклонный жим > плоский (верх груди — отстающая у большинства),
// гакк/Смит-присед > свободный присед (безопасность поясницы, изоляция квадрицепса).
// ВНИМАНИЕ: ID должны совпадать с реальными id в exercise-catalog.ts. Ранее здесь были
// выдуманные ID (barbell_row/t_bar_row/lat_pulldown/overhead_press/dumbbell_lateral_raise/
// barbell_curl/dumbbell_curl/tricep_pushdown/bench_press/incline_barbell_press/...),
// из-за чего буст +50 никогда не срабатывал — реальный каталог использует
// row_bar/row_tbar/pulldown/ohp/lateral_raise/curl_bar/curl_db/tricep_pushdown_*/bench_bar/incline_bar/...
const PREFERRED_BB_EXERCISES = new Set([
  // Грудь — наклонные приоритет (верх груди растёт хуже, чем средняя/нижняя).
  // Брусья НЕ приоритет: для растяжки/изоляции приоритетны разводки и кроссовер.
  'incline_bar',
  'incline_db',
  'bench_bar',
  'bench_db',
  'machine_chest_press',
  'machine_incline_press',
  'fly_cable',
  'fly_db',
  'fly_incline_db',
  'crossover_cable',
  'pec_deck',
  'butterfly',
  // Спина — тяжёлые compound-тяги приоритет (king of back: barbell row + T-bar + pulldown)
  'row_bar',
  'row_tbar',
  'row_db',
  'row_chest_supported',
  'row_seal',
  'row_pendlay',
  'yates_row',
  'pulldown',
  'pulldown_wide',
  'pullup',
  'chinup',
  'pullup_wide',
  'pulldown_vbar',
  // Ноги — гакк/Смит/лег-пресс приоритет (безопасность поясницы, изоляция)
  'hack_squat',
  'squat_smith',
  'leg_press',
  'bulgarian_split_squat',
  'walking_lunge',
  'walking_lunge_db',
  'rdl',
  'deadlift_romanian',
  'leg_curl',
  'leg_ext',
  // Задняя цепь — Kassiano 2024 (женщины): leg press + SLDL + barbell hip thrust;
  // Plotkin 2023 (MRI): хамсы — seated curls + RDL + nordic. Аудит Sep 2026:
  // раньше тут не было НИ ОДНОГО глут-id — heavy thrust никогда не выигрывал
  // класс-0 и женский глут-день деградировал в floor bridge на 20 кг.
  'hip_thrust',
  'b_stance_hip_thrust',
  'hip_thrust_barbell',
  'back_ext_glute',
  'step_up_glute',
  'hip_abduction_machine',
  'cable_hip_abduction',
  'cable_kickback',
  'leg_press_high',
  'leg_press_wide',
  'leg_press_single',
  'leg_curl_seated',
  'hack_squat_ham',
  'nordic_curl',
  'b_stance_rdl',
  // Плечи — классические жимы перед собой приоритет (не армейский жим стоя):
  // Smith press перед собой, широкий хват в Smith, жимы гантелей.
  'ohp_seated_bar',
  'db_press',
  'smith_shoulder_press',
  'lateral_raise',
  'lateral_raise_cable',
  'lateral_raise_machine',
  // Руки
  'tricep_pushdown_rope',
  'tricep_pushdown_bar',
  'curl_bar',
  'curl_db',
  'hammer_curl',
  // Икры/Пресс
  'calf_raise',
  'crunch',
]);

// Слишком специфические упражнения (исключать для generic плана, если нет weak point).
// "Жим обратным хватом" — пример из запроса: мало эффективен для общего развития груди.
// Жимы в негативном/отрицательном наклоне (decline) — низкая практическая ценность для
// гипертрофии груди: горизонталь + наклон 30° уже покрывают весь объём.
const BLACKLIST_GENERIC = new Set([
  'bench_press_reverse_grip',
  'reverse_grip_bench_press',
  'underhand_grip_lat_pulldown',
  'wide_grip_bench_press',
  'smith_machine_squat',
  'leg_press_machine_close_stance',
  'machine preacher_curl',
  // decline-жимы (компаунды): низкая ценность для generic-массы
  'decline_bar',
  'decline_db',
  'machine_decline_press',
  'smith_decline',
  // пуловеры (грудь-группа, но движение — тяга широчайших): не в грудь
  'dumbbell_pullover',
  'db_pullover_cross_bench',
]);

// Детальные инструкции по выполнению (углы, хват, техника).
// Заменяют абстрактные "постоянный темп" на конкретные команды.
// FIX-A8: dual-key lookup — EN id (bench_press) + RU name (жим штанги лёжа).
// buildExComment сначала ищет по exerciseId (EN), потом по RU-имени.
const EXECUTION_NOTES: Record<string, string> = {
  // EN IDs (canonical from EXERCISE_CATALOG)
  bench_press:
    'Ловка: на ширине плеч. Хват: прямой. Локти: чуть под грифом (не в стороны). Опускайте до касания груди.',
  incline_barbell_press: 'Скамья: 30-45 градусов. Ловка: чуть шире плеч. Спина: плотно прижата.',
  dumbbell_bench_press: 'Хват: нейтральный (ладони друг к другу). Опускайте до растяжения груди.',
  squat: 'Стопы: на ширине плеч. Спина: прямая, натяжение. Глубина: параллельно полу. Взгляд: вперёд.',
  leg_press: 'Стопы: на платформе, плечи защищены. Глубина: до 90 градусов в коленях.',
  romanian_deadlift: 'Спина: прямая. Гриф: близко к голеням. Взгляд: вперёд. Не круглить спину!',
  deadlift: 'Хват: по ширине плеч или разносторонний. Спина: прямая, грудь вперёд.',
  barbell_row: 'Наклон: 45-60 градусов. Тяга к низу живота. Локти: вдоль туловища.',
  dumbbell_row: 'Наклон: опора на скамью. Тяга к поясу. Руки параллельно.',
  lat_pulldown: 'Хват: широкий. Тяните к верху груди. Не раскачивайтесь корпусом.',
  pull_up: 'Хват: широкий. Подбородок над перекладиной. Опускайте до почти полного выпрямления рук.',
  overhead_press: 'Хват: чуть шире плеч. Выжимайте над головой. Не прогибайтесь в пояснице.',
  arnold_press: 'Хват: нейтральный. Выжимайте вверх, разворачивая ладонями от себя при подъеме.',
  tricep_pushdown: 'Хват: узкий V-образный. Локти прижаты к корпусу. Опускайте медленно, вверх взрывно.',
  lying_tricep_extension: 'Хват: EZ-гриф. Локти направлены в потолок (не разводите в стороны!).',
  barbell_curl: 'Хват: на ширине плеч. Локти прижаты. Не раскачивайтесь корпусом.',
  dumbbell_curl: 'Чередуйте супинацию (ладони друг к другу, нейтральный).',
  leg_curl: 'Опускайте медленно (эксцентрика), поднимайте быстро (концентрика).',
  leg_extension: 'Выпрямляйте полностью (вверху задержка 0.5 сек).',
  calf_raise: 'Максимум растяжения внизу, стойте на носках 1 сек вверху.',
  crunch: 'Поднимайте лопатки с пола. Руки за головой. Движение короткое, концентрированное.',
  incline_dumbbell_press: 'Скамья: 30-45 градусов. Гантели: нейтральный хват. Опускайте до растяжения верхней груди.',
  t_bar_row: 'Хват: широкий. Грудь опирается на подушку. Тяните локтями, сводите лопатки.',
  chin_up: 'Хват: обратный (ладони к себе). Подбородок над перекладиной. Бицепс+спина.',
  dumbbell_lunge: 'Шаг: длинный. Колено передней ноги не выходит за носок. Корпус вертикально.',
  dumbbell_lateral_raise: 'Без раскачки. Локти чуть согнуты. Поднимайте до уровня плеч. Большой палец вниз.',
  hack_squat:
    'Спина плотно прижата к подушке. Стопы: на ширине плеч, ближе к верху платформы. Глубина: до 90° в коленях. Не отрывать таз.',
  smith_squat:
    'Спина прямая, гриф по траектории Смита. Стопы чуть вперёд от корпуса (снижает нагрузку на колени). Глубина: параллельно.',
  bulgarian_split_squat:
    'Задняя нога на скамье. Шаг передней: средний. Колено не выходит за носок. Корпус вертикально. Гантель в одной руке или по бокам.',
  // RU name fallbacks (для упражнений, где id может не совпадать)
  'жим штанги лёжа': 'Ловка: на ширине плеч. Хват: прямой. Локти: чуть под грифом. Опускайте до касания груди.',
  'жим гантелей лёжа': 'Хват: нейтральный. Опускайте до растяжения груди.',
  'жим гантелей на наклонной скамье':
    'Скамья: 30-45°. Гантели: нейтральный хват. Опускайте до растяжения верхней груди.',
  'жим ногами': 'Стопы: на платформе, плечи защищены. Глубина: до 90° в коленях.',
  'румынская тяга': 'Спина: прямая. Гриф: близко к голеням. Не круглить спину!',
  'тяга штанги в наклоне': 'Наклон: 45-60°. Тяга к низу живота. Локти: вдоль туловища.',
  'тяга верхнего блока': 'Хват: широкий. Тяните к верху груди. Не раскачивайтесь.',
  подтягивания: 'Хват: широкий. Подбородок над перекладиной. Опускайте до почти полного выпрямления.',
  'армейский жим': 'Хват: чуть шире плеч. Выжимайте над головой. Не прогибайтесь в пояснице.',
  'жим стоя': 'Хват: чуть шире плеч. Выжимайте над головой. Не прогибайтесь в пояснице.',
  'разгибание рук на блоке': 'Хват: узкий V-образный. Локти прижаты. Опускайте медленно, вверх взрывно.',
  'французский жим': 'Хват: EZ-гриф. Локти направлены в потолок (не разводите в стороны!).',
  'подъём штанги на бицепс': 'Хват: на ширине плеч. Локти прижаты. Не раскачивайтесь.',
  'сгибание ног': 'Опускайте медленно (эксцентрика), поднимайте быстро (концентрика).',
  'разгибание ног': 'Выпрямляйте полностью (вверху задержка 0.5 сек).',
  'подъём на носки': 'Максимум растяжения внизу, стойте на носках 1 сек вверху.',
  скручивания: 'Поднимайте лопатки с пола. Руки за головой. Движение короткое.',
  'выпады с гантелями': 'Шаг: длинный. Колено передней ноги не выходит за носок. Корпус вертикально.',
  'махи гантелями в стороны': 'Без раскачки. Локти чуть согнуты. Поднимайте до уровня плеч.',
  'гакк-приседания': 'Спина плотно прижата. Стопы: на ширине плеч. Глубина: до 90° в коленях.',
  'болгарские сплит-приседания': 'Задняя нога на скамье. Шаг передней: средний. Колено не выходит за носок.',
  'жим гантелей сидя': 'Хват: нейтральный. Выжимайте вверх. Не прогибайтесь в пояснице.',
  'тяга нижнего блока': 'Тяга к поясу. Локти вдоль туловища. Сводите лопатки.',
  'жим в тренажёре': 'Хват: нейтральный/прямой. Спина плотно прижата. Контроль негативной фазы.',
  'жим в тренажёре на наклонной': 'Скамья: 30-45°. Контроль негативной фазы. Опускайте до растяжения верхней груди.',
  'сведение в тренажёре': 'Сводите руки до касания. Контроль негативной фазы. Растяжение в стартовой позиции.',
  'сведение рук в кроссовере': 'Сводите руки до касания. Контроль негативной фазы. Растяжение в стартовой позиции.',
  'отжимания на брусьях':
    'Корпус: наклон вперёд (грудь) или вертикально (трицепс). Опускайтесь до параллели плеч полу.',
  гиперэкстензия: 'Спина: прямая. Не переразгибайтесь в верхней точке. Движение контролируемое.',
  'ягодичный мост': 'Стопы: на ширине плеч. Таз: вверх до полного разгибания. Пиковое сокращение 1 сек.',
  'шраги со штангой': 'Плечи: вверх к ушам. Без вращения. Задержка 1 сек вверху.',
  'шраги с гантелями': 'Плечи: вверх к ушам. Без вращения. Задержка 1 сек вверху.',
};

// FIX-B4: lengthenedBonus — импортирован из bb-exercise-selection.engine.ts (единственный источник).
// Schoenfeld 2022, Maeo 2023: длина мышцы при натяжении — ключевой драйвер гипертрофии.
// RDL > stiff-leg deadlift, incline curl > preacher curl, sissy squat > leg extension.
// P2-4: trainingFocus модулирует бонус — strength меньше заботит растяжение
// (механическое натяжение важнее), endurance больше (метаболический стресс + растяжение).

/** Ранг упражнения по "тяжести" — определяет порядок внутри угла.
 *  compound barbell (1) > compound dumbbell (2) > compound machine (3) >
 *  compound cable (4) > compound bodyweight (5) > isolation (6) > one-arm (7).
 *  Первое упражнение в дне должно быть самым тяжёлым (наибольшее механическое натяжение). */
function strengthRank(ex: any): number {
  const n = (ex.name || '').toLowerCase();
  const eq = String(ex.equipment || '').toLowerCase();
  const isOneArm = /одной рукой|одной руке|single.?arm|unilateral/i.test(n);
  const isCompound = ex.type === 'compound';
  if (isOneArm) return 7;
  if (!isCompound) return 6;
  if (eq.includes('barbell') || eq.includes('smith')) return 1;
  if (eq.includes('dumbbell')) return 2;
  if (eq.includes('machine')) return 3;
  if (eq.includes('cable')) return 4;
  if (eq.includes('bodyweight') || eq.includes('suspension')) return 5;
  return 5;
}

/** Проверить, является ли упражнение задней дельтой (rear delt). */
/**
 * BB-JUNK: упражнения, не подходящие для гипертрофийного бодибилдинга.
 * Реабилитация/кор-стабильность/функционалка: pallof, bird dog, monster walks,
 * планки (изометрика), copenhagen, spiderman, jack, walkout, superman.
 * Эти упражнения не дают механического натяжения/метаболического стресса для роста мышц.
 * Разрешены: скручивания (crunch), подъём ног, гиперэкстензия (ягодицы/разгибатели спины).
 */
const BB_JUNK_PATTERNS: RegExp =
  /паллоф|pallof|bird.?dog|птиц.*собак|monster.?walk|резин|banded|band.?walk|планк|plank|copenhagen|копенгаген|spiderman|человек.?паук|plank.?jack|планк.*прыжк|walkout|шагающ.*планк|супермен|superman|gator.?walk|аллигатор|inchworm|гусениц|dead.?bug|мёртв.*жук|мертв.*жук|ослин.*удар|donkey.?kick|пожарн.*гидрант|fire.?hydrant|медбол|med.?ball|medicine.?ball|бросок.*мяч|рубк.*дров|рубк.*дерев|wood.?chop|ротацион|rotational|bradford|брэдфорд|наклон.*сидя.*штанг|seated.*good.?morning|отжимания.*(?:от пол|от скам|на колен|от колен)|push.?up|русск.*твист|russian.?twist|тяга.*за голов|pulldown.*behind|pike.*отжим|pike.*push|индийск|hindu.*push|скольжен.*стен|wall.?slide|кубан|cuban|мельниц.*гир|windmill|пугало|scarecrow|жим.*гир|kb.?press|bent.?press|наклонн.*жим.*гир|лэндмайн|landmine|вис.*полотен|вис.*гриф|вис.*турник|l.?сит|l.?sit|растяжк|stretch|мобильн|mobility|кошк.*корова|cat.?cow|колесо|ab.?wheel|горн.*ключ|mountain.*climb|90\/90|world.?greatest| йога|yoga/i;

/** Проверить, является ли упражнение BB-мусором (не для гипертрофии). */
export function isBBJunk(ex: any): boolean {
  if (String(ex?.substitutionGroup || '').toLowerCase() === 'cardio') return true;
  const n = (ex.name || '').toLowerCase();
  const id = (ex.id || '').toLowerCase();
  // Weighted push-ups — валидное ББ-упражнение (не мусор), даже если содержит pushup
  if (
    /отжиман.*(?:вес|отягощ|пояс|блин|weight|belt)/i.test(n) ||
    /push.?up.*(?:weight|вес|belt|отягощ)/i.test(n) ||
    /weight.*push.?up|вес.*отжиман/i.test(n)
  ) {
    return false;
  }
  if (BB_JUNK_PATTERNS.test(n) || BB_JUNK_PATTERNS.test(id)) {
    // Исключения: брусья/dips — это ББ-упражнения, не отжимания
    if (/брус|dip/.test(n) && !/отжим.*от пол|narrow|алмаз/i.test(n)) return false;
    // Обратные отжимания от скамьи = bench dips (трицепс) — ок для ББ
    if (/обратн.*отжим|bench.*dip/i.test(n)) return false;
    return true;
  }
  // Изометрические планки/уголки — не для гипертрофии (но подъём ног в висе — OK для abs)
  if (
    /планк|plank|уголок|l[\s_-]?sit|hollow.?hold|лодочк|boat/.test(n) &&
    !/подъём ног|leg.?raise|скручиван|crunch|пресс.*маши|паук/.test(n)
  )
    return true;
  return false;
}

/** PRO: Biomechanics-based filtering — исключить упражнения по ограничениям мобильности.
 *  Единый источник — bb-mobility.engine.ts (используется и bb-finalize).
 *  Реэкспорт для обратной совместимости (cycle-to-plan.ts). */
export { MOBILITY_PATTERNS, isMobilityRestricted } from './bb-mobility.engine';
/** Маппинг PRO-мышц в group каталога для getExercisesByGroup(). */
const PRO_MUSCLE_TO_GROUP: Record<string, string> = {
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
  traps: 'back',
  calves: 'legs',
  glutes: 'legs',
  abs: 'core',
  forearms: 'arms',
  quads: 'legs',
  hamstrings: 'legs',
  biceps: 'arms',
  triceps: 'arms',
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulders',
  legs: 'legs',
  arms: 'arms',
  core: 'core',
};
function catalogGroupFor(muscle: string): string {
  return PRO_MUSCLE_TO_GROUP[muscle] || muscle;
}
/** Родительские мышцы: delt_front → shoulders (для weakPoints-обратной совместимости). */
const PARENT_MUSCLE: Record<string, string> = {
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
};
/** Проверить, является ли мышца слабой (с учётом гранулярных групп).
 *  P0-3 (audit 2026-08): экспортирован для переиспользования в cycle-to-plan / bb-weakpoint / bb-selector.
 *  Поддерживает маппинг: chest_upper → chest, back_width → back, delt_mid → shoulders. */
export function isWeak(muscle: string, weakPoints: string[]): boolean {
  if (weakPoints.includes(muscle)) return true;
  // Гранулярные: delt_mid → shoulders, chest_upper → chest, back_width → back
  const parent = WEAK_TO_MUSCLE[muscle];
  if (parent && weakPoints.includes(parent)) return true;
  // Обратное: shoulders weak → delt_front/mid/rear тоже weak
  for (const wp of weakPoints) {
    const wpParent = WEAK_TO_MUSCLE[wp];
    if (wpParent === muscle) return true;
  }
  return weakPoints.includes(PARENT_MUSCLE[muscle] ?? '');
}
function musclesForTag(tag?: string): string[] {
  if (!tag) return [];
  if (TAG_MUSCLES[tag]) return TAG_MUSCLES[tag];
  return [];
}
/** fix Z: ключ коллапса для дедупликации.
 *  P0-2 (audit 2026-08): гранулярные слабые группы (chest_upper, chest_lower,
 *  back_width, back_thickness) коллапсируются к канонической мышце, чтобы
 *  landmarksForRotation нашёл запись и объём планировался корректно.
 *  ВАЖНО для PPL: delt_front/mid/rear — три пучка плеч идут раздельно:
 *  Push → передняя+средняя, Pull → задняя. Для PPL не схлопываем их в shoulders,
 *  считаем каждый пучок отдельно (2×/нед каждый), иначе shoulders 4× вместо 2+2. */
function collapseKey(muscle: string): string {
  // Для PPL и вообще — дельтовидные пучки считаем отдельно, у них свои landmarks и частота
  if (muscle === 'delt_front' || muscle === 'delt_mid' || muscle === 'delt_rear') return muscle;
  // P0-2: гранулярные группы → канонические мышцы
  const canonical = WEAK_TO_MUSCLE[muscle];
  if (canonical && canonical !== muscle) return canonical;
  return muscle;
}
/** A/B-ротация: доминантный паттерн списка (чаще всего; ties — первый).
 *  Sibling-сессия избегает только доминанту, а не все паттерны: иначе при
 *  2-3 паттернах на мышцу второй сессии оставались бы объедки и срабатывал
 *  фолбэк на полный пул (ротации фактически не было). Возвращает [] — пула
 *  хватает всегда (один паттерн из пула не выводит). */
export function abDominantPattern(patterns: string[] | undefined): string[] {
  if (!patterns || patterns.length === 0) return [];
  const counts = new Map<string, number>();
  for (const p of patterns) counts.set(p, (counts.get(p) || 0) + 1);
  let best = '',
    bestN = 0;
  for (const [p, n] of counts) {
    if (n > bestN) {
      best = p;
      bestN = n;
    }
  }
  return best ? [best] : [];
}
/** fix Z: дедуплицирует PRO-ключи тега по collapseKey.
 *  Возвращает {group, repKey}: group = collapseKey (ключ для volumeRotation/output),
 *  repKey = первый PRO-ключ группы (для workMax/FORCE_HEAVY.pool). */
interface MuscleGroupPlan {
  group: string;
  repKey: string;
}
function dedupeMuscles(
  tag: string | undefined,
  excluded: Set<string>,
  focusGroup?: string,
  allowFocusInjection = true,
): MuscleGroupPlan[] {
  const out: MuscleGroupPlan[] = [];
  const seen = new Set<string>();
  const muscles = [...musclesForTag(tag)];
  // FIX-A4: если focusGroup задан и его нет в списке мышц тега — добавить.
  // Это гарантирует что мышца специализации (например glutes в FullBody) получит упражнения.
  if (allowFocusInjection && focusGroup && !muscles.includes(focusGroup) && !excluded.has(focusGroup)) {
    muscles.push(focusGroup);
  }
  for (const m of muscles) {
    if (excluded.has(m) || excluded.has(collapseKey(m))) continue;
    const ck = collapseKey(m);
    if (seen.has(ck)) continue;
    seen.add(ck);
    out.push({ group: ck, repKey: m });
  }
  return out;
}

// Коэффициенты workMax для PRO-мышц (% от родительской группы)
const PRO_WORKMAX_RATIO: Record<string, (wm: Record<string, number>) => number> = {
  delt_front: (wm) => (wm['shoulders'] || DEFAULT_WORKMAX['shoulders']) * 0.5,
  delt_mid: (wm) => (wm['shoulders'] || DEFAULT_WORKMAX['shoulders']) * 0.45,
  delt_rear: (wm) => (wm['shoulders'] || DEFAULT_WORKMAX['shoulders']) * 0.35,
  traps: (wm) => (wm['back'] || 100) * 0.55,
  forearms: (wm) => (wm['arms'] || wm['biceps'] || 60) * 0.45,
  abs: (wm) => wm['core'] || 40,
};

/**
 * P1-4 (audit 2026-07): Brzycki inverse %1RM formula.
 * weight = 1RM × (1.0278 − 0.0278 × reps)
 * Более реп-корректная, чем PCT_FOR_RIR[rir] (которая даёт ~80% для RIR 3,
 * независимо от target reps). Для 18 reps → ~52% (реалистично для памп),
 * для 6 reps → ~86% (тяж), для 10 reps → ~75%.
 * RIR-коррекция: +1 RIR ≈ −2.5% веса (через множитель rirAdj).
 */
export function weightForRepMax(reps: number, workMax: number, rir: number, intensityMult: number): number {
  // Brzycki: 1RM = weight / (1.0278 − 0.0278 × reps) → weight = 1RM × (1.0278 − 0.0278 × reps)
  const brzycki = Math.max(0.4, Math.min(1.0, 1.0278 - 0.0278 * reps));
  // RIR-коррекция: RIR 0 = 100% бrzycki, RIR 4 = ~90% (−2.5% за каждый RIR)
  const rirAdj = Math.max(0.7, 1 - rir * 0.025);
  return Math.round(workMax * brzycki * rirAdj * intensityMult * 10) / 10;
}

/**
 * Фаза 1.4: топ-сет + back-off сеты.
 * Про-практика — первый (топ) сет упражнения выполняется с базовым весом (целевой RIR),
 * последующие сеты — с −10–15% (back-off), чтобы накопить объём без потери техники/отказа.
 * Применяется только к primary-упражнениям на тяж-днях (НЕ deload), с ≥2 сетами.
 * Машины/кабели держат меньше снижение, чем свободные веса (стабильная траектория).
 */
export function backoffWeights(
  baseWeight: number,
  setCount: number,
  isCompound: boolean,
  isDeload: boolean,
  character: string,
): number[] {
  const n = Math.max(1, setCount);
  if (isDeload || n < 2 || character !== 'тяж') return Array.from({ length: n }, () => baseWeight);
  const drop = isCompound ? 0.1 : 0.075; // compound −10%, изоляция −7.5%
  return Array.from({ length: n }, (_, i) => (i === 0 ? baseWeight : Math.round(baseWeight * (1 - drop) * 10) / 10));
}

/**
 * RIR упражнения в ББ-плане = фаза + характер дня + training focus.
 * strength: RIR 1-2 (Schoenfeld 2021), hypertrophy: RIR 2-3 (Roberts 2022), endurance: RIR 3-4.
 * Памп всегда ≥3 (Schoenfeld 2017: metabolic stress, не failure).
 * + PED-дрифт: enhanced (-1.5) быстрее к отказу, GH solo (-0.5) медленнее (суставы).
 */
export function bbRir(
  resolved: DayCharacter,
  phase: string,
  phaseWeek: number,
  focus?: BBTrainingFocus,
  pedDoses?: Record<string, number>,
  level?: string,
): number {
  const cfg = focus ? FOCUS_RIR_TABLE[focus] : FOCUS_RIR_TABLE.hypertrophy;
  // Phase adjustment: intensification/peaking → base-1, deload → forced 4
  let base = cfg.base;
  if (phase === 'deload') base = 4;
  else if (phase === 'resensitization') base = Math.max(base, 3);
  else if (phase === 'metabolite') base = Math.max(1, base - 1);
  else if (phase === 'intensification') base = Math.max(0, base - 1);
  // B1: peaking НЕ снижает base на 1 — пусть drift естественным образом доводит RIR
  // до 0 к концу пика. Ранее base-1 давало RIR=0 для ВСЕХ недель peaking (3 недели
  // на failure — нарушает supercompensation, Zatsiorsky 2006). Теперь:
  // strength base=1: W1=1, W2=0, W3=0 (1 субмакс. неделя перед пиком).
  // hypertrophy base=2: W1=2, W2=1, W3=1 (мягкий пик).
  // Per-week RIR drift: driftPer2Weeks applies every 2 weeks of the SAME phase.
  // strength/hypertrophy: drift=-1 → RIR drops 1 every 2 weeks (W1=base, W2=base-1, W3=base-1, W4=base-2).
  // endurance: drift=0 → RIR stays constant (metabolic focus, no neural peaking).
  // PED-дрифт: enhanced (-1.5) быстрее, GH solo (-0.5) медленнее.
  const isBeg = normLevel(level || 'intermediate') === 'beginner';
  const isAdv = normLevel(level || 'intermediate') === 'advanced' || normLevel(level || 'intermediate') === 'enhanced';
  let driftPer2 = cfg.driftPer2Weeks;
  if (pedDoses) {
    const equivAas = computeAASEquivDose(pedDoses as any);
    const gh = parseDose((pedDoses as any)['GH'] ?? (pedDoses as any)['HGH'] ?? (pedDoses as any)['gh']);
    const hasAAS = equivAas >= 500;
    const hasGH = gh >= 2;
    const isEnhanced = level === 'enhanced' || hasAAS;
    if (isEnhanced && driftPer2 === -1 && isAdv && phase === 'peaking') driftPer2 = -1.5;
    else if (hasGH && !hasAAS && driftPer2 === -1) driftPer2 = -0.5;
  }
  const drift = Math.floor(phaseWeek / 2);
  const minRirFloor = isBeg ? 2 : isAdv && phase === 'peaking' ? 0 : 1;
  const driftable = Math.max(minRirFloor, base + driftPer2 * drift);
  let rir = resolved === 'тяж' ? driftable : driftable + 1;
  if (phase === 'deload') rir = Math.max(3, Math.min(4, rir));
  if (resolved === 'памп') rir = Math.max(isBeg ? 3 : cfg.pumpRir, rir);
  if (isBeg) rir = Math.max(2, rir);
  return clampRir(rir);
}

/** Группы, получающие 2 изолирующих упражнения (акцент детализации) — fix B.
 *  Покрываем и PRO-ключи (delt_front/biceps…), и group-ключи (shoulders/arms…),
 *  поскольку в плане могут использоваться оба вида. */
const ACCESSORY_2X_GROUPS = new Set<string>([
  'delt_front',
  'delt_mid',
  'delt_rear',
  'biceps',
  'triceps',
  'forearms',
  'shoulders',
  'arms',
  'calves',
  'abs',
]);
/**
 * Доля объёма мышцы на ОДНУ сессию (fix C + P5):
 * - 1 сессия/нед → вся цель на эту сессию, но cap MAV×1.3 (анти-перетрен).
 *   Раньше: 1.5× MAV → для chest=21 сет/день, что в 1.5 раза выше нормы для 1×/нед группы.
 *   Schoenfeld BJ et al. (2016, J Sports Sci): 1×/нед chest 12-16 сетов оптимум, >20 — нет данных.
 * - 2 сессии/нед → primary 1.4×, accessory 0.6× (сбалансировано).
 * - ≥3 сессии/нед → primary 1.5×, accessory 0.75× (compound щедро, изоляция 3-4×N).
 * Итоговый недельный объём дополнительно капается по MRV в normalizeWeekMrv.
 */
function sessionShareFor(
  mavRot: number,
  sessionsPerWeek: number,
  role: 'primary' | 'accessory',
  muscle?: string,
  pedAdapt?: PEDAdaptation,
  isFemale?: boolean,
): number {
  // PED boost для accessory arms/shoulders — на курсе нужен больший объём
  const pedArmBoost =
    pedAdapt &&
    pedAdapt.combinedMrvMultiplier >= 1.3 &&
    muscle &&
    ['triceps', 'biceps', 'shoulders', 'forearms'].includes(muscle)
      ? 1.4
      : 1.0;
  // Glute boost для женщин: glutes получают +20% объёма (женская физиология — больший гипертрофический потенциал ягодичных).
  // Posterior-chain parity (Plotkin 2023: хамсы НЕ растут от приседа/хип-траста; Kassiano 2024 у женщин:
  // leg press + SLDL + hip thrust +9.3% vs +6.0% без него): hamstrings у женщин получают тот же +20%,
  // иначе задняя цепь перекашивается в попу при нулевом бонусе хамсов (femaleAdjust обещает hams-акцент).
  // Волна 5.4: единый источник бонуса — FEMALE_POSTERIOR_BOOST (bb-demographics).
  const isFemalePosterior = isFemale && (muscle === 'glutes' || muscle === 'hamstrings');
  const gluteBoost = isFemalePosterior ? FEMALE_POSTERIOR_BOOST : 1.0;
  const finalMult = pedArmBoost * gluteBoost;
  // P0-1: arms (biceps/triceps/forearms) — accessory factor повышен с 0.6 до 0.85.
  // Раньше: biceps MAV=8, 2×/нед → 8/2×0.6=2.4 → 2 сета/сессию → 1 сет на упражнение (разминка!).
  // Schoenfeld 2016: минимум 2-3 рабочих сета на упражнение, 8-12 сетов/нед на мышцу.
  // Arms — малые мышцы, но требуют dedicated объёма, а не остаточного (как грудныеflyes).
  const isArmMuscle = muscle === 'biceps' || muscle === 'triceps' || muscle === 'forearms';
  if (sessionsPerWeek <= 1) {
    // P5 + BUG-B2: cap на 1×/нед — Schoenfeld 2016 оптимум 12-16 сетов/день для advanced.
    const gluteFactor = isFemalePosterior ? 1.4 : 1.0;
    if (role === 'accessory') {
      const accFactor = isArmMuscle ? 0.7 : 0.5;
      return Math.max(3, Math.min(Math.round(mavRot * accFactor * gluteFactor), 8));
    }
    return Math.min(Math.round(mavRot * 1.0 * gluteFactor), 16);
  }
  if (sessionsPerWeek === 2) {
    const base = mavRot / 2;
    const factor = role === 'primary' ? 1.4 : isArmMuscle ? 0.85 : 0.6;
    return Math.max(isArmMuscle ? 3 : 1, Math.round(base * factor * finalMult));
  }
  // 3+ сессии/нед — Schoenfeld 2016: при высокой частоте каждый подход ценнее
  // (frequency bonus), поэтому на сессию нужно МЕНЬШЕ объёма, чем при 2×/нед.
  // Раньше: primary factor=1.5 (>1.4 при 2×/нед) → 3×/нед давало БОЛЬШЕ на сессию.
  // Теперь: factor=1.2 (<1.4) — отражает распределение MAV на больше сессий.
  const base = mavRot / sessionsPerWeek;
  const factor = role === 'primary' ? 1.2 : isArmMuscle ? 0.85 : 0.65;
  return Math.max(isArmMuscle ? 2 : 1, Math.round(base * factor * finalMult));
}

/** fix D: недельный кап объёма каждой мышцы по её истинному MRV (после всех множителей).
 *  + per-exercise кап: максимум 8 сетов на упражнение (ББ-практика).
 *  C6: isDeload — во время deload floor=2 НЕ применяется (4 упр × 2 = 8 сетов
 *  нарушает intended deload ~4-6 сетов). floor=1 для deload, floor=2 для рабочих недель. */
export function normalizeWeekMrv(
  weekSessions: BBSession[],
  mrvByMuscle: Record<string, number>,
  isDeload: boolean = false,
  opts?: { level?: string; trainingYears?: number; onCourse?: boolean },
): void {
  const syncWorkSets = (ex: BBExercise): void => {
    const target = Math.max(0, ex.sets || 0);
    const current = Array.isArray(ex.workSets) ? ex.workSets : [];
    if (current.length > target) {
      ex.workSets = current.slice(0, target);
    } else if (current.length < target && current.length > 0) {
      const template = current[current.length - 1];
      ex.workSets = [...current, ...Array.from({ length: target - current.length }, () => ({ ...template }))];
    }
  };
  const sums: Record<string, { total: number; exs: BBExercise[] }> = {};
  for (const s of weekSessions) {
    for (const ex of s.exercises) {
      // Разминочное упражнение не участвует в MRV-капах и объёме.
      if ((ex as any).warmupActivator) continue;
      const info = sums[ex.muscle] || (sums[ex.muscle] = { total: 0, exs: [] });
      info.total += ex.sets;
      info.exs.push(ex);
    }
  }
  for (const [m, info] of Object.entries(sums)) {
    // Per-exercise cap: единый источник perExerciseCap (BIG: level/стаж/PED).
    // BUG-B8: для малых мышц (forearms/calves/abs) cap = 6 — они не требуют
    // большого объёма за одно упражнение (Schoenfeld: small muscles 4-6 сетов/упр).
    // P1-4: per-exercise FLOOR — минимум 2 сета (1 сет = разминка, не рабочий объём).
    const perExCapFor = (muscle: string) =>
      opts?.level ? perExerciseCap(opts.level, muscle, opts.trainingYears, opts.onCourse) : 5;
    const floor = isDeload ? 1 : 2; // C6: deload floor=1, рабочая неделя floor=2
    for (const ex of info.exs) {
      const cap = perExCapFor(ex.muscle);
      // FST-7 7-in-1 — назначенный про-протокол (гейт в билдере, MRV-гейт в
      // applyVolumeScheme): не ужимаем 7 сетов до perExerciseCap, иначе схема
      // становится NO-OP. Остальные упражнения — под обычным капом.
      const isSchemeSet =
        Number((ex as any).schemeAssignedSets) > 0 ||
        ((ex.sets || 0) > cap &&
          (ex.sets || 0) <= 10 &&
          /FST-?7|GVT|Gironda|8\s*[x×]\s*8/i.test(String((ex as any).comment || '')));
      if (!isSchemeSet && ex.sets > cap) ex.sets = cap;
      if (ex.sets < floor) ex.sets = floor;
      syncWorkSets(ex);
    }
    // Пересчитать total после per-exercise капа
    info.total = info.exs.reduce((s, ex) => s + ex.sets, 0);
    // MRV-кап
    const cap = mrvByMuscle[m];
    if (cap && info.total > cap) {
      // D2: Per-day volume budget with redistribution.
      // Если даже при floor=2 для всех упражнений сумма > cap, удалить последние
      // (accessory/памп) упражнения целиком, а не резать до 1 сета.
      // Это даёт чистый план без 1-set "разминочных" упражнений.
      const minTotal = info.exs.length * floor; // C6: deload floor=1, иначе 2
      if (minTotal > cap) {
        // Удалить последние упражнения пока sum(floor × remaining) <= cap
        // Сортируем: primary первыми (accessory удаляем раньше).
        // BUG-FIX: добавлена вторичная сортировка по strengthRank — compound
        // упражнения сохраняются раньше isolation (compound даёт больше гипертрофии).
        const sortedExs = [...info.exs].sort((a, b) => {
          if (a.role === 'primary' && b.role !== 'primary') return -1;
          if (a.role !== 'primary' && b.role === 'primary') return 1;
          // Одинаковая роль → compound раньше isolation (меньший rank = тяжелее = сохраняем)
          return strengthRank(a) - strengthRank(b);
        });
        const toRemove: BBExercise[] = [];
        let keptCount = info.exs.length;
        // BUG-FIX: гарантировать минимум 1 упражнение (floor сетов) даже если cap < floor.
        // Раньше при cap=0 или cap=1 удалялись ВСЕ упражнения → мышца без объёма.
        // MGF-слот (+1 частота) не удаляем: он минимальный (2 сета) и ушёл бы
        // первым, обнуляя фичу; перебор капа ограничен его 2 сетами.
        while (keptCount * floor > cap && keptCount > 1) {
          let idx = -1;
          for (let i = sortedExs.length - 1; i >= 0; i--) {
            if (!/MGF\/IGF1 слот/.test(String((sortedExs[i] as any).comment || ''))) {
              idx = i;
              break;
            }
          }
          if (idx < 0) break;
          const removed = sortedExs.splice(idx, 1)[0];
          toRemove.push(removed);
          keptCount--;
        }
        // Удалить из сессий
        for (const ex of toRemove) {
          for (const s of weekSessions) {
            const idx = s.exercises.indexOf(ex);
            if (idx >= 0) {
              s.exercises.splice(idx, 1);
              // D2: explicit rationale — почему упражнение удалено
              if (!ex.comment) ex.comment = '';
              ex.comment += ` | ⚠ Исключено: MRV=${cap} сетов/нед для ${m} достигнут. Упражнение удалено для соблюдения бюджета объёма.`;
            }
          }
        }
        // Пересчитать для оставшихся
        info.exs = info.exs.filter((e) => !toRemove.includes(e));
        info.total = info.exs.reduce((s, ex) => s + ex.sets, 0);
        if (info.total <= cap) continue; // уже в норме
      }
      // P0-2: пропорциональное распределение с остатком (round съедает кап).
      // Раньше: factor=24/26=0.923, round(4×0.923)=round(3.69)=4 → ничего не изменилось.
      // Теперь: floor для большинства + распределение остатка на первые упражнения.
      const target = cap;
      const factor = target / info.total;
      const rawSets = info.exs.map((ex) => ex.sets * factor);
      const floored = rawSets.map((v) => Math.max(floor, Math.floor(v)));
      const allocated = floored.reduce((s, v) => s + v, 0);
      for (let i = 0; i < info.exs.length; i++) info.exs[i].sets = Math.max(floor, floored[i]);
      // Волна-2.7-extra: срезы и остаток распределяются СИММЕТРИЧНО по сессиям
      // (раньше хвостовая сессия отдавала весь излишек — back 24/15 по двум
      // Upper-сессиям). Внутри сессии резерв — с хвоста (accessory), остаток —
      // с начала (compound first).
      const sessionLists: BBExercise[][] = [];
      for (const s of weekSessions) {
        const list = info.exs.filter((ex) => s.exercises.includes(ex));
        if (list.length) sessionLists.push(list);
      }
      let overflow = allocated - target;
      while (overflow > 0) {
        let bestList: BBExercise[] | null = null;
        let bestSum = -1;
        for (const list of sessionLists) {
          const sum = list.reduce((a, ex) => a + ex.sets, 0);
          if (sum > bestSum) {
            bestSum = sum;
            bestList = list;
          }
        }
        const pool = bestList && bestList.some((ex) => ex.sets > floor) ? bestList : info.exs;
        const donor = [...pool].reverse().find((ex) => ex.sets > floor);
        if (!donor) break;
        donor.sets -= 1;
        overflow -= 1;
      }
      let remainder = target - info.exs.reduce((s, ex) => s + ex.sets, 0);
      let round = 0;
      while (remainder > 0 && sessionLists.length > 0 && round < info.exs.length * 2) {
        let progressed = false;
        for (const list of sessionLists) {
          if (remainder <= 0) break;
          const pick = list[round % list.length];
          if (pick.sets + 1 <= perExCapFor(pick.muscle)) {
            pick.sets += 1;
            remainder--;
            progressed = true;
          } else if (list.some((ex) => ex.sets + 1 <= perExCapFor(ex.muscle))) {
            const alt = list.find((ex) => ex.sets + 1 <= perExCapFor(ex.muscle))!;
            alt.sets += 1;
            remainder--;
            progressed = true;
          }
        }
        round++;
        if (!progressed) break;
      }
      for (const ex of info.exs) syncWorkSets(ex);
    }
  }
}

/** Капы рампа «Вход в мезоцикл» для одной недели: мышца → потолок сетов.
 *  База — АНКЕРНАЯ цель недели (volumeTargets[m].targetSets: MAV, поднятый
 *  якорем владельца: спина 60, ноги 32+30+18). Для PPL потолок не опускается
 *  ниже недельного контракта сплита (pplWeeklyFloorFor) — иначе рампа ломает
 *  баланс сплита на неделе входа (замер: бицепс Pull 8 → 5 сетов). */
export function rampCapsForWeek(
  muscles: string[],
  targetOf: (m: string) => number,
  weekVolumeMult: number,
  slack: number,
  pplCounts: { pullCnt: number; pushCnt: number; legsCnt: number } | null,
  level?: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of muscles) {
    const anchorTarget = targetOf(m);
    let rampCap = Math.round(anchorTarget * Math.min(1.1, weekVolumeMult) * (1 + slack));
    if (pplCounts) {
      const floor = pplWeeklyFloorFor(m, pplCounts, level);
      if (floor != null && floor > rampCap) rampCap = floor;
    }
    if (rampCap > 0) out[m] = rampCap;
  }
  return out;
}

/** G1-усиление: ramп как ЖЁСТКИМ недельным потолком.
 *
 *  База потолка — АНКЕРНАЯ цель недели (volumeTargets[m].targetSets: MAV,
 *  поднятый якорем владельца: спина 60, ноги 32+30+18), а НЕ
 *  scaledVolumeRotation (пред-якорная MAV-цель). Иначе ramп «preloaded» давал
 *  МЕНЬШЕ standard: замер до фикса — preloaded calves 12 против standard 18,
 *  потому что потолок резал к 0.85 от пред-якорной цифры и выбрасывал решение
 *  владельца.
 *
 *  Вынесено в чистую функцию, потому что проход применяется ДВАЖДЫ:
 *  1) в недельном цикле (base-план), чтобы финализатор стартовал с честного
 *     объёма;
 *  2) в конце buildBBPlan — финализатор и пост-пассы (fill/MEV-repair/late
 *     top-up/weak-optional/prioritizeBackSessions) возвращают неделю к
 *     анкерной цели, и без второго применения ramп остаётся пожеланием
 *     (замер: back W1 = 60 при cap 54, rampStart 0.85 полностью игнорирован).
 *
 *  Инварианты: рез accessory/изоляция → primary, пол 2 сета (0 single-set),
 *  workSets режутся вместе с sets. Опциональные упражнения (⚡ слабая группа,
 *  MGF-слот) и назначенные про-протоколы (GVT/FST-7/8×8, DC-widowmaker) не
 *  режутся — они по контракту идут «без учёта капа»/выше анкерной цели
 *  (паритет с исключениями normalizeWeekMrv). */
export function enforceRampWeeklyCap(weekSessions: BBSession[], caps: Record<string, number>): void {
  for (const [m, rampCap] of Object.entries(caps)) {
    if (!(rampCap > 0)) continue;
    const exs = weekSessions
      .flatMap((s: any) => s.exercises)
      .filter(
        (e: any) =>
          !(e as any).warmupActivator &&
          !(e as any).optional &&
          (e as any).techniqueTag !== 'widowmaker' &&
          !/GVT|FST-?7|8\s*[x×]\s*8/i.test(String((e as any).comment || '')) &&
          collapseKey(e.muscle) === m,
      );
    if (!exs.length) continue;
    let total = exs.reduce((a: number, e: any) => a + (e.sets || 0), 0);
    if (total <= rampCap) continue;
    // Режем с конца: accessory/изоляция первыми, primary — последним (после пола 2).
    const order = [...exs].sort((a: any, b: any) => {
      const ra = a.role === 'primary' ? 1 : 0,
        rb = b.role === 'primary' ? 1 : 0;
      if (ra !== rb) return ra - rb;
      return (b.sets || 0) - (a.sets || 0);
    });
    for (const ex of order) {
      if (total <= rampCap) break;
      const min = 2;
      const cut = Math.min(total - rampCap, (ex.sets || 0) - min);
      if (cut <= 0) continue;
      ex.sets -= cut;
      if (Array.isArray((ex as any).workSets) && (ex as any).workSets.length > ex.sets)
        (ex as any).workSets.length = ex.sets;
      total -= cut;
    }
  }
}

/** Предупреждения о рисках для конкретных упражнений. */
function exerciseRiskWarning(name: string): string {
  const n = (name || '').toLowerCase();
  if (n.includes('становая') || n.includes('мёртвая') || n.includes('мертвая'))
    return '⚠ Поясница: строгая техника, не круглить спину. При боли — заменить на гиперэкстензию.';
  if (n.includes('присед') && !n.includes('гантел') && !n.includes('гудмор'))
    return '⚠ Колени не выходят за носки, спина прямая. При дискомфорте — заменить на жим ногами.';
  if (n.includes('гудморнинг') || (n.includes('наклон') && n.includes('штанг')))
    return '⚠ Высокий риск поясницы. Спина прямая, колени чуть согнуты. Только для продвинутых.';
  if (n.includes('тяга') && n.includes('штанги') && n.includes('наклоне'))
    return '⚠ Поясница: держать спину прямой, не дёргать вес. При боли — заменить на тягу блока.';
  if (n.includes('жим') && (n.includes('стоя') || n.includes('сидя') || n.includes('армейский')))
    return '⚠ Плечевой сустав: не опускать гриф ниже подбородка. При боли — заменить на жим гантелей.';
  if (n.includes('французский') || (n.includes('разгиб') && n.includes('лёжа')))
    return '⚠ Локтевой сустав: не переразгибать. При боли — заменить на разгибания на блоке.';
  return '';
}

/** Построить тренерский комментарий к упражнению. */
function buildExComment(
  muscle: string,
  name: string,
  role: 'primary' | 'accessory',
  character: DayCharacter,
  sets: number,
  reps: number,
  weight: number,
  rir: number,
  weakPoints: string[],
  focusGroup: string | undefined,
  phase: BBPhase,
  tempo: string,
  restSec: number,
  isSubstituted: boolean,
  exerciseId?: string,
  trainingFocus?: BBTrainingFocus,
  selectionRationale?: string,
): string {
  const parts: string[] = [];
  const label = role === 'primary' ? '🎯 Основное' : '📌 Добивочное';
  parts.push(`${label}: ${muscle}`);
  // Программ-специфичный контекст: почему именно это упражнение для этой программы
  const weakMatch = weakPoints.find((wp) => {
    const fn = WEAK_EXERCISE_BONUS[wp];
    return fn ? fn(name) : false;
  });
  if (weakMatch) {
    const ru = {
      chest_upper: 'верх груди',
      chest_lower: 'низ груди',
      back_width: 'ширина спины',
      back_thickness: 'толщина спины',
      delt_mid: 'средняя дельта',
      delt_front: 'передняя дельта',
      delt_rear: 'задняя дельта',
      quads: 'квадрицепс',
      hamstrings: 'бицепс бедра',
      glutes: 'ягодицы',
      calves: 'икры',
      biceps: 'бицепс',
      triceps: 'трицепс',
    } as Record<string, string>;
    parts.push(`🔥 Отстающая «${weakMatch}» (${ru[weakMatch] || weakMatch}) → выбрано по углу/паттерну`);
  } else if (isWeak(muscle, weakPoints)) {
    parts.push('🔥 Отстающая группа');
  }
  if (focusGroup && (muscle === focusGroup || isWeak(muscle, [focusGroup]))) parts.push('⭐ Специализация');
  if (isSubstituted) parts.unshift('⚠ Замена (травма):');
  const phaseNames: Record<string, string> = {
    accumulation: 'Накопление',
    intensification: 'Интенсификация',
    deload: 'Разгрузка',
    peaking: 'Пик',
    resensitization: 'Ресенситизация',
    metabolite: 'Метаболит',
  };
  const charLabel = character === 'тяж' ? 'тяж' : character === 'памп' ? 'памп' : 'лёг';
  parts.push(`${phaseNames[phase] || phase}, RIR ${rir} (${charLabel}) — для этой программы`);
  parts.push(`${sets}×${reps} @ ${weight} кг — именно так в этом дне/неделе`);
  // Почему выбрано — программа-специфично, без мусора скоринга
  if (selectionRationale) {
    const filtered = selectionRationale
      .split(';')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s &&
          !/\+8|−15|−40|Не для дефолтной|Экзотика/i.test(s) &&
          !/Детальная техника|Методическое сопровождение/i.test(s),
      )
      .join(' · ');
    if (filtered)
      parts.push(`Почему в этой программе: ${filtered} — закрывает ${muscle} (${name}) в ${phase} ${charLabel}`);
  }

  // Конкретные инструкции — применимо именно к этому упражнению в этом дне программы
  const execNote = exerciseId
    ? EXECUTION_NOTES[exerciseId] || EXECUTION_NOTES[name] || EXECUTION_NOTES[(name || '').toLowerCase()]
    : EXECUTION_NOTES[name] || EXECUTION_NOTES[(name || '').toLowerCase()];
  if (execNote) parts.push(`Как делать в этой программе: ${execNote}`);

  const warn = exerciseRiskWarning(name);
  if (warn) parts.push(warn);
  // Короткая программа-специфичная инструкция (без generic паттерн/порядок)
  const instr = buildExerciseInstructions({
    exerciseId,
    exerciseName: name,
    muscle,
    role,
    phase,
    trainingFocus,
    tempo,
    restSeconds: restSec,
  });
  const progInstrParts: string[] = [];
  if (instr.cues.length) progInstrParts.push(`Техника: ${instr.cues.slice(0, 2).join('; ')}`);
  progInstrParts.push(
    `Темп: ${instr.tempo}${tempoExplain(instr.tempo) ? ` (${tempoExplain(instr.tempo)})` : ''}, отдых ${instr.restSeconds || restSec}с — именно для этого сета в программе`,
  );
  if (instr.stretch) progInstrParts.push(`Растяжение: ${instr.stretch}`);
  if (instr.peak) progInstrParts.push(`Пик: ${instr.peak}`);
  if (instr.mistakes.length) progInstrParts.push(`Ошибки в этой программе: ${instr.mistakes.slice(0, 2).join('; ')}`);
  parts.push(progInstrParts.join(' · '));
  return cleanInstructionsText(parts.join('. '));
}

/** Разминочная пирамида для compound упражнений.
 *  Канон: warmup-ramp.engine (гриф 20×15 → 50%×10 → 70%×5 → 80%×3 → 90%×1).
 *  Единый источник — warmupRampFor; здесь только делегирование (совместимость). */
export function buildWarmup(
  workWeight: number,
  isCompound: boolean,
  opts?: { isBarbell?: boolean; secondCompoundSameMuscle?: boolean },
): { load: number; reps: number }[] {
  return warmupRampFor(workWeight, isCompound, opts);
}

function isBarbellExerciseData(exData: any): boolean {
  const eq = Array.isArray(exData?.equipment) ? exData.equipment : exData?.equipment ? [String(exData.equipment)] : [];
  const norm = eq.map((x: string) => String(x || '').toLowerCase());
  if (norm.some((e: string) => e === 'barbell' || e.includes('штан') || e.includes('гриф'))) return true;
  if (
    norm.some((e: string) => ['dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'band', 'smith'].includes(e))
  )
    return false;
  const n = String(exData?.name || '').toLowerCase();
  if (/гантел|dumbbell|блок|кабел|cable|кроссов|трен|машин|machine|смит|smith|подтяг|брус|отжиман/i.test(n))
    return false;
  return /штанг|barbell|гриф|жим лёжа|жим лежа|присед.*штанг|становая|румын/i.test(n);
}

/**
 * Pre-exhaust: −10 % ТОЛЬКО у базы, перед которой в готовой сессии реально
 * стоит изоляция той же мышцы.
 *
 * Раньше скидка применялась к `pl.weight` primary-мышцы на этапе расчёта, то
 * есть получала каждая её упражнение — и сама изоляция-праймер, и compound'ы
 * мышц без праймера (спина в Upper-дне, где предутомлялась только грудь).
 * Проверка по `pl.exDatas` тоже неверна: отбор может оставить изоляцию в пуле,
 * а финальный cap/дедуп — убрать её из выданной сессии. Здесь источник правды
 * один: итоговый порядок упражнений, который увидит пользователь.
 */
export function applyPreExhaustLoads(exercises: BBExercise[]): void {
  const work = exercises.filter((e: any) => !(e as any).warmupActivator);
  for (let i = 0; i < work.length; i++) {
    const ex = work[i];
    // Роль не признак движения: cycle/program-пути часто помечают главный
    // компаунд accessory (источник не несёт роли). Методика смотрит на факт —
    // это компаунд, и перед ним в выданной сессии стоит изоляция той же мышцы.
    if (!isCompoundEx(ex)) continue;
    const hasPrimerBefore = work.some((p: any, j: number) => j < i && p.muscle === ex.muscle && !isCompoundEx(p));
    if (!hasPrimerBefore) continue;
    for (const ws of (ex.workSets || []) as any[]) {
      if (Number.isFinite(Number(ws.weight)) && Number(ws.weight) > 0) {
        ws.weight = Math.round(Number(ws.weight) * 0.9 * 10) / 10;
      }
    }
    for (const ws of ((ex as any).warmupSets || []) as any[]) {
      if (Number.isFinite(Number(ws.load)) && Number(ws.load) > 0) {
        ws.load = Math.round(Number(ws.load) * 0.9 * 10) / 10;
      }
    }
    const firstWeight = Number((ex.workSets || [])[0]?.weight);
    if (ex.comment && Number.isFinite(firstWeight) && firstWeight > 0) {
      ex.comment = ex.comment.replace(/@\s*\d+(?:[.,]\d+)?\s*кг/, `@ ${firstWeight} кг`);
    }
  }
}

/** Plan-level вариант: вызывать только после всех проходов, меняющих состав сессий. */
export function applyPreExhaustLoadsToPlan(plan: BBPlan): void {
  for (const week of plan.weeks) {
    for (const session of week.sessions) {
      applyPreExhaustLoads(session.exercises as BBExercise[]);
    }
  }
}

// BUG-B13/B21: STRETCH_DB и addStretching удалены как мёртвый код (вызов закомментирован с Jul 16).
// Растяжка не относится к ББ-гипертрофии и занимала слоты в плане.

// fix E: реалистичные значения workMax по умолчанию (кг) — используются,
// только если пользователь не ввёл свои рабочие максимумы. Убирает магический «80»
// и даёт осмысленные веса в сгенерированном плане даже без ввода.
export const DEFAULT_WORKMAX: Record<string, number> = {
  chest: 100,
  back: 120,
  shoulders: 70,
  arms: 50,
  quads: 140,
  hamstrings: 100,
  glutes: 150,
  calves: 90,
  abs: 80,
  traps: 90,
  delt_front: 70,
  delt_mid: 70,
  delt_rear: 70,
  forearms: 45,
  biceps: 45,
  triceps: 50,
  lower_back: 120,
  neck: 70,
  // Легаси-композиты WEAK_GROUPS ('legs'/'core') — алиасы; без них defaultWorkMax('legs'/'core')
  // падал в fallback 80 кг (ниже реальных дефолтов) и шумел предупреждением.
  legs: 140,
  core: 80,
};
export const defaultWorkMax = (key: string): number => {
  const collapsed = collapseKey(key);
  const val = DEFAULT_WORKMAX[collapsed] ?? DEFAULT_WORKMAX[key];
  if (val === undefined) {
    // C7: warn на неизвестный ключ — помогает отловить опечатки в muscle names.
    console.warn(`[BB] defaultWorkMax: unknown muscle key "${key}" (collapsed: "${collapsed}"), using fallback 80kg`);
    return 80;
  }
  return val;
};

/**
 * C10: TAG_PRIMARY_MUSCLES — вынесено из buildSession на уровень модуля.
 * Зависит только от dayInRotation (для чередования quads/hamstrings на Legs-днях).
 * Ранее реконструировалось при каждом вызове buildSession (~100+ раз на план).
 */
function getTagPrimaryMuscles(legDayIndex: number, highVolumeLegs = false): Record<string, Set<string>> {
  const legPrimary = highVolumeLegs
    ? new Set(['quads', 'hamstrings', 'glutes'])
    : legDayIndex % 2 === 0
      ? new Set(['quads', 'glutes'])
      : new Set(['hamstrings', 'glutes']);
  const lowerPrimary = highVolumeLegs
    ? new Set(['quads', 'hamstrings', 'glutes', 'calves'])
    : legDayIndex % 2 === 0
      ? new Set(['quads', 'glutes', 'calves'])
      : new Set(['hamstrings', 'glutes', 'calves']);
  return {
    Chest: new Set(['chest']),
    Back: new Set(['back']),
    Shoulders: new Set(['shoulders']),
    Arms: new Set(['biceps', 'triceps', 'forearms']),
    Legs: legPrimary,
    Push: new Set(['chest', 'shoulders', 'triceps']),
    Pull: new Set(['back', 'biceps', 'traps']),
    ChestBack: new Set(['chest', 'back']),
    ShouldersArms: new Set(['shoulders', 'biceps', 'triceps', 'forearms']),
    Upper: new Set(['chest', 'back', 'shoulders', 'biceps', 'triceps']),
    Lower: lowerPrimary,
    FullBody: new Set(['chest', 'back', 'quads', 'hamstrings', 'shoulders', 'arms']),
    Torso: new Set(['chest', 'back', 'shoulders']),
    Limbs: new Set(['quads', 'hamstrings', 'glutes', 'biceps', 'triceps', 'calves']),
    UpperPower: new Set(['chest', 'back', 'shoulders', 'biceps', 'triceps']),
    LowerPower: new Set(['quads', 'hamstrings', 'glutes', 'calves']),
    UpperHyp: new Set(['chest', 'back', 'shoulders', 'biceps', 'triceps']),
    LowerHyp: new Set(['quads', 'hamstrings', 'glutes', 'calves']),
    // A1: LegsBiceps — primary = quads (legs) + biceps (arms). Hamstrings/calves = accessory.
    // Ранее biceps отсутствовал в TAG_PRIMARY → всегда accessory на своём «дедицинном» дне.
    LegsBiceps: new Set(['quads', 'biceps']),
    Glutes: new Set(['glutes', 'hamstrings']),
    GlutesHams: new Set(['glutes', 'hamstrings']),
  };
}

/** 3.1 — вынесенные слои: volume/selection/loading — единый источник для buildSession и тестов. */
export function computeMuscleSets(
  muscle: string,
  baseSets: number,
  opts: {
    level: string;
    trainingYears?: number;
    phase: string;
    role: string;
    muscleVolumeRotation: Record<string, number>;
    isHeavy?: boolean;
    onCourse?: boolean;
  },
): number {
  let sets = baseSets;
  // Аудит 2026-09 (Волна 0): недельный кап мышцы приходит из канона
  // (weeklyCapFor), а потолок сессии = недельный/2 (perSessionMuscleCap).
  // Раньше здесь стоял зашитый минимум (спина 22 на курсе_6), из-за чего
  // недельный рецепт 60/2=30 был недостижим: билдер просил 22, а всё
  // остальное срезалось «до 2 сетов». Теперь цель = канон, а не константа.
  const sessCap = perSessionMuscleCap({
    level: opts.level,
    trainingYears: opts.trainingYears,
    onCourse: opts.onCourse,
    muscle,
  });
  // High-volume enhanced минимумы — прямой бюджет, не остаток после других групп
  if (opts.level === 'enhanced' && (opts.trainingYears ?? 0) >= 3 && opts.phase !== 'deload') {
    const canon = sessCap;
    // Старые калиброванные полы СОХРАНЯЮТСЯ как минимум: канон может только
    // ПОДНЯТЬ объём (у него якоря про-на-ПЕД), но не опустить ниже
    // откалиброванных значений — иначе малые мышцы срезались вдвое
    // (бицепс 16→8, дельты 16→7, трицепс 16→9, квадры 22→11).
    const yr = opts.trainingYears ?? 0;
    if (muscle === 'back') sets = Math.max(sets, yr >= 6 ? 22 : 18, canon);
    if (muscle === 'chest' && opts.isHeavy) sets = Math.max(sets, yr >= 6 ? 18 : 14, Math.round(canon * 0.8));
    if (['quads', 'hamstrings', 'glutes'].includes(muscle))
      sets = Math.max(sets, yr >= 6 ? 20 : 14, Math.round(canon * 0.85));
    if (muscle === 'glutes' && opts.isHeavy) sets = Math.max(sets, yr >= 6 ? 8 : 6, Math.round(canon * 0.3));
    if (['biceps', 'triceps'].includes(muscle) && opts.isHeavy)
      sets = Math.max(sets, yr >= 6 ? 8 : 6, Math.round(canon * 0.35));
  }
  // Natural advanced — спина в Upper-днях не должна быть остатком после груди.
  if (opts.level === 'advanced' && muscle === 'back' && opts.phase !== 'deload') sets = Math.max(sets, sessCap);
  // Indirect overlap — прямые руки снижаются если тяг/жимов много (косвенный уже закрывает)
  if (muscle === 'biceps') {
    const pullSets = opts.muscleVolumeRotation['back'] || 0;
    if (pullSets >= 40) sets = Math.min(sets, Math.round(pullSets * 0.12));
    else if (pullSets >= 24) sets = Math.min(sets, Math.round(pullSets * 0.15));
    else if (pullSets >= 14) sets = Math.min(sets, Math.round(pullSets * 0.2));
  }
  if (muscle === 'triceps') {
    const pushSets = (opts.muscleVolumeRotation['chest'] || 0) + (opts.muscleVolumeRotation['shoulders'] || 0);
    if (pushSets >= 40) sets = Math.min(sets, Math.round(pushSets * 0.12));
    else if (pushSets >= 24) sets = Math.min(sets, Math.round(pushSets * 0.15));
    else if (pushSets >= 14) sets = Math.min(sets, Math.round(pushSets * 0.2));
  }
  // Фазовая модуляция уже применена в sessionShareFor, здесь только cap.
  // BIG-кап с учётом level/стажа/PED — единый источник perSessionMuscleCap
  // (теперь выведен из недельного канона, а не из отдельной строки).
  return Math.max(1, Math.min(sessCap, sets));
}

export interface SelectExercisesForMuscleOpts {
  sessionSelectedIds: string[];
  sessionSelectedNames: string[];
  equipment: string[];
  weakZones: string[];
  level: string;
  injuryProfile: string[];
  type: 'compound' | 'isolation' | 'any';
  targetRir: number;
  favoriteIds: string[];
  excludeIds: string[];
  avoidAxialLoad?: boolean;
  preferEquipment: string[];
  /** A/B-ротация: паттерны, занятые sibling-сессией того же тега (пул
   *  фильтруется, с фолбэком на полный пул при нехватке кандидатов). */
  avoidPatterns?: string[];
}

/** 3.1 — вынесенный слой selection: выбор упражнений через selectExercisesSmart +
 *  фиксация выбранных id/имён в сессионные списки (те же мутации, что были inline). */
export function selectExercisesForMuscle(
  pool: any[],
  muscle: string,
  count: number,
  opts: SelectExercisesForMuscleOpts,
): any[] {
  // A/B-ротация: убираем занятые sibling-паттерны, но только если кандидатов
  // хватает (иначе — полный пул: лучше повтор паттерна, чем пустая сессия).
  let candidates = pool;
  if (opts.avoidPatterns && opts.avoidPatterns.length > 0) {
    try {
      const fresh = pool.filter((c: any) => {
        let pat = 'unknown';
        try {
          pat = derivePattern(c);
        } catch {
          pat = 'unknown';
        }
        return pat === 'unknown' || !opts.avoidPatterns!.includes(pat);
      });
      if (fresh.length >= count) candidates = fresh;
    } catch {
      /* фолбэк — полный пул */
    }
  }
  const selected = selectExercisesSmart({
    candidates,
    muscleGroup: muscle,
    count,
    selectedIds: opts.sessionSelectedIds,
    selectedNames: opts.sessionSelectedNames,
    equipment: opts.equipment,
    weakZones: opts.weakZones,
    level: opts.level,
    injuryProfile: opts.injuryProfile,
    type: opts.type,
    targetRir: opts.targetRir,
    preferBB: true,
    favoriteIds: opts.favoriteIds,
    excludeIds: opts.excludeIds,
    avoidAxialLoad: opts.avoidAxialLoad,
    preferEquipment: opts.preferEquipment,
  });
  for (const s of selected) {
    if (s && s.id) opts.sessionSelectedIds.push(s.id);
    if (s && s.name) opts.sessionSelectedNames.push(s.name);
  }
  return selected;
}

export interface BuildExercisePoolOpts {
  level: string;
  /** Истинные мышцы пула (musclesForRole(repKey)) — фильтр по trueMuscleOf. */
  roleMuscles: string[];
  /** Тег сессии — контекстные фильтры push/pull/legs. */
  sessionTag?: string;
  allowExotic: boolean;
  allowStrengthLifts?: boolean;
  isPurePull: boolean;
  equipmentList: string[];
  excludeIds: string[];
  avoidAxialLoad?: boolean;
  mobilityRestrictions?: string[];
  bodyweightCapability?: BBBuilderInput['bodyweightCapability'];
  favoriteIds: string[];
  muscle: string;
  focusGroup?: string;
  weakPoints: string[];
  fewerCompound?: boolean;
  /** PED для joint-guard (GH+AAS) — не ломает тяж/памп, только отбор. */
  pedDoses?: Record<string, number>;
  labMrvMultiplier?: number;
  /** Волна-1: фаза — для фазозависимого SFR/lengthened-бонуса в _score. */
  phase?: string;
  /** Цель мезоцикла — goal-aware SFR/стабильность/осевая нагрузка в _score. */
  goal?: BBGoal;
  sex?: 'male' | 'female';
  isFemale?: boolean;
  /** P0-19: запрещённые шаблоны движений (ступень возврата после травмы). */
  bannedPatterns?: string[];
  /** Суставной гард: активные PED (winstrol/stanozolol) и эстрадиол (E2 < 15 пг/мл). */
  peds?: string[];
  estradiolPgMl?: number;
}

/** 3.1 — вынесенный слой selection: построение скорированного пула упражнений.
 *  Включает: истинно-мышечный фильтр + контекст сессии + fallback-пул +
 *  BB-фильтр + _score (BB-приоритет) + generic-блэклист.
 *
 *  ЗАМЕР (2026-11-07): `buildExercisePool` — 1.0 с из 3.0 с профиля сборки
 *  (60+ вызовов за мезоцикл × 500+ упражнений каталога × 8 классификаторов и
 *  ~20 регулярок на упражнение). Результат зависит ТОЛЬКО от аргументов, а
 *  каталог статичен — поэтому пул кэшируется по подписи опций. Наружу отдаётся
 *  копия массива: вызывающий код сортирует/фильтрует пул на месте.
 */
export function buildExercisePool(muscle: string, role: string, opts: BuildExercisePoolOpts): any[] {
  const key = exercisePoolKey(muscle, role, opts);
  const hit = EXERCISE_POOL_CACHE.get(key);
  // Копируем и массив, И элементы: сборщик сессии проставляет выбранным
  // упражнениям подходы/RIR/роль — на общих объектах это протекало в
  // следующий прогон и ломало детерминизм плана.
  if (hit && hit.catalogSize === EXERCISE_CATALOG.length) return hit.pool.map((ex: any) => ({ ...ex }));
  const pool = buildExercisePoolUncached(muscle, role, opts);
  if (EXERCISE_POOL_CACHE.size >= EXERCISE_POOL_CACHE_MAX) EXERCISE_POOL_CACHE.clear();
  EXERCISE_POOL_CACHE.set(key, { pool, catalogSize: EXERCISE_CATALOG.length });
  return pool.map((ex: any) => ({ ...ex }));
}

const EXERCISE_POOL_CACHE_MAX = 600;
const EXERCISE_POOL_CACHE = new Map<string, { pool: any[]; catalogSize: number }>();

/** Только для тестов: сброс кэша пулов. */
export function clearExercisePoolCache(): void {
  EXERCISE_POOL_CACHE.clear();
}

function exercisePoolKey(muscle: string, role: string, opts: BuildExercisePoolOpts): string {
  return (
    muscle +
    '|' +
    role +
    '|' +
    JSON.stringify({
      level: opts.level,
      roleMuscles: opts.roleMuscles,
      sessionTag: opts.sessionTag || '',
      allowExotic: !!opts.allowExotic,
      allowStrengthLifts: !!opts.allowStrengthLifts,
      isPurePull: !!opts.isPurePull,
      equipmentList: opts.equipmentList,
      excludeIds: opts.excludeIds,
      avoidAxialLoad: !!opts.avoidAxialLoad,
      mobilityRestrictions: opts.mobilityRestrictions || null,
      bodyweightCapability: opts.bodyweightCapability || null,
      favoriteIds: opts.favoriteIds,
      focusGroup: opts.focusGroup || '',
      weakPoints: opts.weakPoints,
      fewerCompound: !!opts.fewerCompound,
      pedDoses: opts.pedDoses || null,
      labMrvMultiplier: opts.labMrvMultiplier ?? null,
      phase: opts.phase || '',
      goal: opts.goal || '',
      sex: opts.sex || '',
      isFemale: !!opts.isFemale,
      bannedPatterns: opts.bannedPatterns?.length ? opts.bannedPatterns : null,
      peds: opts.peds?.length ? opts.peds : null,
      estradiolPgMl: opts.estradiolPgMl ?? null,
    })
  );
}

function isBodyweightCapable(
  ex: any,
  cap?: BBBuilderInput['bodyweightCapability'],
): boolean {
  if (/подтяг|pull.?up|chin.?up/i.test(ex.name || '')) {
    const canPullUp =
      cap &&
      ((cap.pullUpsStrict ?? 0) >= 5 ||
        (cap.chinUpsStrict ?? 0) >= 5 ||
        (cap.weightedPullUpLoad ?? 0) > 0 ||
        (cap.assistedPullUpLoad ?? 0) > 0);
    if (!canPullUp) return false;
  }
  if (
    cap?.dipsStrict === 0 &&
    /брус|\bdips?\b/i.test(ex.name || '') &&
    !/гравитрон|трен|машин|assist/i.test(ex.name || '')
  ) {
    return false;
  }
  if (cap?.pushUpsStrict === 0 && /отжиман.*пол|push.?up/i.test(ex.name || '')) {
    return false;
  }
  return true;
}

function expandExcludedMusclesSet(raw: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const item of raw) {
    const k = String(item || '').toLowerCase().trim();
    if (!k) continue;
    out.add(k);
    if (k === 'shoulders') {
      out.add('delt_front');
      out.add('delt_mid');
      out.add('delt_rear');
    } else if (k === 'legs' || k === 'lower') {
      out.add('quads');
      out.add('hamstrings');
      out.add('glutes');
      out.add('calves');
    } else if (k === 'arms') {
      out.add('biceps');
      out.add('triceps');
      out.add('forearms');
    }
  }
  return out;
}

/**
 * Запреты пула, не зависящие от контекста дня: эксцентрик-скилл новичку,
 * становая/сумо/жим стоя без явного разрешения и bannedPatterns ступени возврата.
 *
 * Вынесено в предикат (аудит 2026-11, P1-2 / P0-19): основной фильтр и fallback-пул
 * используют единое правило.
 */
function isPoolPolicyBlocked(
  ex: any,
  opts: { level?: string; allowStrengthLifts?: boolean; bannedPatterns?: string[] },
): boolean {
  if (normLevel(opts.level || 'intermediate') === 'beginner' && isSkillEccentric(ex)) return true;
  if (opts.allowStrengthLifts !== true) {
    const n = (ex.name || '').toLowerCase();
    if (
      n.includes('становая') ||
      n.includes('сумо') ||
      n.includes('армейский') ||
      n.includes('жим стоя') ||
      n.includes('швунг') ||
      n.includes('мертв')
    )
      return true;
  }
  if (Array.isArray(opts.bannedPatterns) && opts.bannedPatterns.length > 0) {
    const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
    for (const bp of opts.bannedPatterns) {
      const needle = String(bp || '')
        .toLowerCase()
        .trim();
      if (needle && hay.includes(needle)) return true;
    }
  }
  return false;
}

function buildExercisePoolUncached(muscle: string, role: string, opts: BuildExercisePoolOpts): any[] {
  const tag = (opts.sessionTag || '').toLowerCase();
  // Гейт уровней — в swap-backstop финализатора (пул НЕ трогаем: удаление
  // из пула сдвигало offsets/ротацию и рвало настроенные объёмы).
  // Исключение (аудит Sep 2026): эксцентрик-доминантные скилл-движения
  // (нордик — INTERMEDIATE_MIN) новичку не даём даже из пула — эксцентрик
  // хамстрингов новичку рано; любителю (intermediate+) можно.
  const lvlLower = String(opts.level || '').toLowerCase();
  const lvlStrict = lvlLower === 'beginner' || lvlLower === 'intermediate';
  const basePoolFilter =
    (strictLevel: boolean) =>
    (ex: any): boolean => {
      const tm = trueMuscleOf(ex);
      if (tm === null || !opts.roleMuscles.includes(tm)) return false;
      if (isBBJunk(ex)) return false;
      {
        const _t = bbExerciseTier(ex);
        if (_t === 4 || (!opts.allowExotic && _t === 3)) return false;
      }
      {
        if (isPoolPolicyBlocked(ex, opts)) return false;
      }
      if (strictLevel && !isPoolAllowed(opts.level, ex)) return false;
      if (!opts.isPurePull && tm === 'shoulders' && isRearDeltExercise(ex.name)) return false;
      if (
        (muscle === 'delt_front' || muscle === 'delt_mid' || muscle === 'delt_rear') &&
        bbShoulderHeadOf({ muscle: 'shoulders', name: ex.name, targetMuscle: ex.targetMuscle }) !== muscle
      ) {
        return false;
      }
      if (opts.avoidAxialLoad && ex.name && isAxialLoadExercise(ex as any)) return false;
      if (opts.mobilityRestrictions && isMobilityRestricted(ex, opts.mobilityRestrictions)) return false;
      if (/подтяг|pull.?up|chin.?up/i.test(ex.name || '')) {
        const cap = opts.bodyweightCapability;
        const canPullUp =
          cap &&
          ((cap.pullUpsStrict ?? 0) >= 5 ||
            (cap.chinUpsStrict ?? 0) >= 5 ||
            (cap.weightedPullUpLoad ?? 0) > 0 ||
            (cap.assistedPullUpLoad ?? 0) > 0);
        if (!canPullUp) return false;
      }
      if (
        opts.bodyweightCapability?.dipsStrict === 0 &&
        /брус|\bdips?\b/i.test(ex.name || '') &&
        !/гравитрон|трен|машин|assist/i.test(ex.name || '')
      ) {
        return false;
      }
      if (opts.bodyweightCapability?.pushUpsStrict === 0 && /отжиман.*пол|push.?up/i.test(ex.name || '')) {
        return false;
      }
      if (!equipmentAllows(opts.equipmentList, ex.equipment as any)) return false;
      if (opts.excludeIds.includes(ex.id) || opts.excludeIds.includes(ex.name)) return false;
      return true;
    };
  let pool = EXERCISE_CATALOG.filter(basePoolFilter(lvlStrict));
  if (pool.length === 0 && lvlStrict) pool = EXERCISE_CATALOG.filter(basePoolFilter(false));
  // Фильтр по контексту сессии (доп. страховка, в основном инертен после
  // фильтрации по истинной мышце)
  pool = pool.filter((ex) => {
    const n = (ex.name || '').toLowerCase();
    if (tag.includes('push') || tag === 'chest' || tag === 'shoulders') {
      if (
        n.includes('тяга') ||
        n.includes('становая') ||
        n.includes('мёртвая') ||
        n.includes('мертвая') ||
        n.includes('гиперэкстенз') ||
        n.includes('фермер') ||
        n.includes('carry') ||
        n.includes('rdl') ||
        n.includes('romanian') ||
        n.includes('deadlift') ||
        n.includes('good morning') ||
        n.includes('гудморнинг')
      )
        return false;
    }
    if (tag.includes('pull') || tag === 'back') {
      if (
        (n.includes('жим') && !n.includes('ногами')) ||
        n.includes('press') ||
        n.includes('разгиб') ||
        n.includes('extension')
      )
        return false;
    }
    if (tag === 'legs' || tag === 'lower') {
      // Раньше: `n.includes('тяга')` блокировало ВСЕ тяги для ножного дня (включая RDL).
      // Теперь релей-блокировка 'тяга' для всего что НЕ относится к ББ-поза-цепи (RDL/мёртвая
      // на прямых ногах/гудморнинг/гиперэкстензия/обратная гипер). Эти лифты разрешены в
      // хамстринг/поясничных днях — иначе хамстринги остаются только с leg_curl (изоляция).
      // Паттерн `Тяга штанги в наклоне` (row) → всё ещё блокируется (BB-posterior не совпадает).
      const isBbPosteriorChain =
        /румын|мёртв|stiff.?leg|мёртв.*в смите|мёртв.*на прям|мёртв.*на одной|гудморнинг|good.?morning|rdl|гиперэкстенз|обратн.*гипер|reverse.?hyper/.test(
          n,
        );
      // Аудит Sep 2026: 'бицепс' в имени ловил и «бицепс БЕДРА» (гакк-присед,
      // хамстринги) — гакк-хамы выпадали из ножного пула. Гвардим на руку.
      if (
        (n.includes('жим') && !n.includes('ногами')) ||
        (!isBbPosteriorChain && n.includes('тяга')) ||
        n.includes('подтяг') ||
        (n.includes('бицепс') && !/бицепс\s*бедра|ham/i.test(n)) ||
        n.includes('трицепс')
      )
        return false;
    }
    return true;
  });
  // Если после фильтра пул опустел — fallback на тот же истинный-мышечный пул
  if (pool.length === 0)
    pool = EXERCISE_CATALOG.filter((ex: any) => {
      const tm = trueMuscleOf(ex);
      if (tm === null || !opts.roleMuscles.includes(tm)) return false;
      if (isBBJunk(ex)) return false;
      {
        const _t = bbExerciseTier(ex);
        if (_t === 4 || (!opts.allowExotic && _t === 3)) return false;
      }
      // P1-2 (аудит 2026-11): fallback не должен снимать политические запреты
      // (эксцентрик-скилл новичку, становая/жим стоя без явного разрешения) —
      // раньше здесь их не было, и запреты переставали действовать именно при
      // узком инвентаре, т.е. когда пул и опустел.
      if (isPoolPolicyBlocked(ex, opts)) return false;
      // B12: equipment-fallback — через единое правило (пустой список = без
      // ограничений, `bodyweight` разрешён всегда, `equipment` бывает массивом).
      if (!equipmentAllows(opts.equipmentList, ex.equipment as any)) return false;
      // B5: avAxial — даже в fallback НЕ берём осевые упражнения
      if (opts.avoidAxialLoad && ex.name && isAxialLoadExercise(ex)) return false;
      // Bodyweight capability — и в fallback не берём подтягивания/брусья/отжимания без способности.
      if (/подтяг|pull.?up|chin.?up/i.test(ex.name || '')) {
        const cap = opts.bodyweightCapability;
        const canPullUp =
          cap &&
          ((cap.pullUpsStrict ?? 0) >= 5 ||
            (cap.chinUpsStrict ?? 0) >= 5 ||
            (cap.weightedPullUpLoad ?? 0) > 0 ||
            (cap.assistedPullUpLoad ?? 0) > 0);
        if (!canPullUp) return false;
      }
      if (
        opts.bodyweightCapability?.dipsStrict === 0 &&
        /брус|\bdips?\b/i.test(ex.name || '') &&
        !/гравитрон|трен|машин|assist/i.test(ex.name || '')
      ) {
        return false;
      }
      if (opts.bodyweightCapability?.pushUpsStrict === 0 && /отжиман.*пол|push.?up/i.test(ex.name || '')) {
        return false;
      }
      if (!opts.isPurePull && tm === 'shoulders' && isRearDeltExercise(ex.name)) return false;
      if (
        (muscle === 'delt_front' || muscle === 'delt_mid' || muscle === 'delt_rear') &&
        bbShoulderHeadOf({ muscle: 'shoulders', name: ex.name, targetMuscle: ex.targetMuscle }) !== muscle
      ) {
        return false;
      }
      if (opts.mobilityRestrictions && isMobilityRestricted(ex, opts.mobilityRestrictions)) return false;
      if (opts.excludeIds.includes(ex.id) || opts.excludeIds.includes(ex.name)) return false;
      return true;
    });
  // ━━━ BB: минимальный фильтр non-BB упражнений (всегда, не только generic) ━━━
  pool = pool.filter((ex: any) => {
    const n = (ex.name || '').toLowerCase();
    const id = (ex.id || '').toLowerCase();
    if (/над голов|overhead.*squat|пистол.*присед|pistol.*squat/i.test(n)) return false;
    return true;
  });
  // ━━━ joint-guard: не ломает тяж/памп, только штрафует axial/high-stress в пуле ━━━
  // Гард работает на уровне отбора, а не характера дня (тяж остаётся тяж, но с машиной).
  const _jgRawGH = parseDose((opts.pedDoses as any)?.['GH'] ?? (opts.pedDoses as any)?.['HGH'] ?? (opts.pedDoses as any)?.['gh']);
  const _jgEqAAS = opts.pedDoses ? computeAASEquivDose(opts.pedDoses as any) : 0;
  const _jgHasGH = _jgRawGH > 0;
  const _jgHasAAS = _jgEqAAS > 0;
  const _jgInput = {
    hasGH: _jgHasGH,
    ghDose: _jgRawGH,
    hasAAS: _jgHasAAS,
    aasDose: _jgEqAAS,
    hasInsulin: !!opts.pedDoses && parseDose((opts.pedDoses as any)['insulin'] ?? (opts.pedDoses as any)['INS']) > 0,
    labMrvMultiplier: opts.labMrvMultiplier as any,
    peds: (opts as any).peds,
    pedDoses: opts.pedDoses as any,
    estradiolPgMl: (opts as any).estradiolPgMl,
  };
  const _jgActive = jointGuardActive(_jgInput);

  // ━━━ _score: BB-приоритет ВСЕГДА (не только generic) ━━━
  // Гакк/Смит > свободный присед, наклонный жим > плоский, стандартные
  // compound'ы приоритетны. Этот скор используется multi-angle diversity
  // для выбора лучшего упражнения из каждого угла.
  pool = pool
    .map((ex: any) => {
      let score = 0;
      const n = (ex.name || '').toLowerCase();
      const id = (ex.id || '').toLowerCase();
      if (PREFERRED_BB_EXERCISES.has(ex.id)) score += 50;
      else if (opts.favoriteIds.includes(ex.id)) score += 20;
      if (id.includes('incline') || n.includes('наклон')) score += 15;
      if (id.includes('hack') || n.includes('гакк')) score += 15;
      if (id.includes('smith') && id.includes('squat')) score += 10;
      // Бодибилдинг-основы: наклонный жим (штанга) — главный для груди; широкий хват
      // вертикальной тяги — для широчайших. Повышаем их приоритет.
      if (muscle === 'chest' && /наклон|incline/.test(n) && /штанг|barbell|гантел|dumbbell/.test(n)) score += 12;
      if (muscle === 'back' && /верхи|верхн.*блок|пуллдаун|pulldown|подтяг/.test(n) && /широк|wide/.test(n))
        score += 12;
      // Меньше многосуставных (кнопка пользователя): машина/Смит/поддержанные выше,
      // свободные compound ниже — присед → гакк/жим ногами, тяга штанги → Смит и т.д.
      if (opts.fewerCompound) {
        if (/машин|тренаж|machine|гакк|hack|смит|smith|поддержан|chest.?supported|seal/.test(n)) score += 20;
        if (/присед|squat|тяга.*штанг|тяга.*наклон|row.*barbell|жим.*штанг|bench.*press/.test(n)) score -= 25;
      }
      if ((id === 'bench_press' || id === 'barbell_bench_press') && !id.includes('incline')) score -= 10;
      if (
        (id === 'squat' || id === 'barbell_squat' || id === 'back_squat') &&
        !id.includes('hack') &&
        !id.includes('smith')
      )
        score -= 10;
      // Редкие/специфичные вариации (не для массонабора)
      if (n.includes('обратн') || n.includes('обрат') || n.includes('reverse')) score -= 10;
      if (n.includes('узкий') || n.includes('узк') || n.includes('narrow')) score -= 5;
      // Односторонние варианты (румынская на одной ноге, тяга одной рукой) —
      // менее приоритетны для мужчин/массы: классические двусторонние
      // дают больше механического натяжения и стабильной прогрессии.
      if (!opts.isFemale && opts.sex !== 'female' && /на одной ног|одной ногой|single.?leg|one.?leg/i.test(n))
        score -= 20;
      if (/одной рук|одной рукой|one.?arm|single.?arm/i.test(n) && !muscle.includes('back')) score -= 10;
      // Брусья — не приоритет груди (трицепс-доминантны, перегружают плечо);
      // для растяжки приоритетны разводки и кроссовер.
      if (muscle === 'chest' && /брус|dip/i.test(n)) score -= 20;
      // Армейский жим стоя — ПЛ-движение: предпочтительны классические жимы
      // перед собой (Smith широким хватом, жимы гантелей).
      if (/армейск|жим.*стоя|standing.*press|military/i.test(n)) score -= 25;
      // ─── Новичок: стабильная техника и управляемая нагрузка ───
      // Не хард-фильтр (пул не должен опустеть): мягкий сдвиг к машинам/Смиту/
      // кабелю/поддержанным вариантам и от свободно-весовых многосуставных
      // движений, где новичку сложнее держать технику и прогрессию. Это тот же
      // принцип, что у fewerCompound, но автоматически по уровню, а не по кнопке.
      if (normLevel(opts.level || 'intermediate') === 'beginner') {
        // Машина/блок дают новичку стабильную технику, но изоляции не должны
        // вытеснять компаунды: иначе glute-день набирает 3 изоляции, а косвенная
        // работа компаундов теряется (MRV-overflow по effective sets).
        if (
          /машин|тренаж|machine|блок|cable|смит|smith|гакк|hack|поддержан|chest.?supported|seal|жим.*ног|leg.?press|разводк|сведен|бабоч|пек.?дек/i.test(
            n,
          )
        ) {
          score += ex.type === 'compound' || (ex as any).exerciseType === 'compound' ? 15 : 4;
        }
        if (
          /штанг|barbell|гриф/i.test(n) &&
          /присед|squat|жим.*лёжа|bench|тяга.*наклон|row|становая|deadlift|румын|rdl|жим.*стоя|overhead|армейск/i.test(
            n,
          )
        )
          score -= 15;
        if (
          /болгар|bulgarian|выпад|lunge|на одной ног|одной ногой|одна нога|одной ноги|b-?stance|single.?leg|one.?leg|одной рук|одной рукой|one.?arm|single.?arm/i.test(
            n,
          )
        )
          score -= 10;
        // Каталожная сложность: advanced-движения (JM-жим, паузные/соревновательные
        // варианты) новичку не нужны для гипертрофии и требуют техники, которую
        // ещё нечем контролировать. Не хард-фильтр: если пул мышцы пуст, движение
        // останется последним вариантом, но не должно выигрывать у промежуточных.
        if (String((ex as any).difficulty || 'beginner') === 'advanced') score -= 30;
      }
      // ─── Цель: сушка/рекомп — высокий SFR и меньше системной усталости ───
      // На дефиците калорий восстановление и качество техники падают: среди
      // кандидатов одного пула выигрывает движение с лучшим стимул/усталость,
      // а тяжёлые осевые варианты не должны вытеснять управляемую работу.
      // Объём/сеты не меняются — только приоритет выбора.
      if (opts.goal === 'cut' || opts.goal === 'recomp') {
        const sfr = sfrOf(ex);
        if (sfr != null) score += sfr >= 4 ? 4 : sfr <= 2 ? -4 : 0;
        const ax = axialCostOf(n);
        if (ax >= 2) score -= 6;
        else if (ax === 1) score -= 1;
        if (/машин|тренаж|machine|блок|cable|смит|smith|поддержан|chest.?supported|seal|жим.*ног|leg.?press/i.test(n))
          score += 4;
      }
      // ─── Цель: сила-масса — ПЛ-специфика и свободные базовые движения ───
      if (opts.goal === 'strength_mass') {
        if (/пауз|pause|доск|board|цеп|chain|резин|band|дефицит|deficit/i.test(n)) score += 8;
        if (/штанг|barbell|гриф|смит|smith/i.test(n)) score += 3;
      }
      // Joint-guard штраф (не меняет характер дня, только отбор)
      if (_jgActive) score += jointGuardScorePenalty(ex, _jgInput);
      // Волна-1 (аудит 2026-09): SFR/профиль сопротивления в отборе — мягкий
      // бонус (данные 60 записей раньше влияли только на тай-брейк жёстких групп
      // с захардкоженной фазой 'accumulation'). Сеты не меняются.
      if (opts.phase) score += sfrSelectionBonus(ex, opts.phase);
      return { ...ex, _score: score };
    })
    .sort((a: any, b: any) => (b._score || 0) - (a._score || 0));
  // Generic-план (без специализации/слабых точек): убираем слишком специфичные вариации
  // (обратный хват, узкая стойка) — они уже оштрафованы в _score, но при generic
  // без weak-point лучше их полностью исключить.
  const isGeneric =
    !opts.focusGroup &&
    !opts.weakPoints.some((wp) => {
      const parent = WEAK_TO_MUSCLE[wp];
      return wp === muscle || (parent && parent === muscle);
    });
  if (isGeneric) {
    pool = pool.filter((ex: any) => {
      const id = (ex.id || '').toLowerCase();
      const n = (ex.name || '').toLowerCase();
      const isBlacklisted = Array.from(BLACKLIST_GENERIC).some(
        (bid) => id.includes(bid) || n.includes(bid.replace(/_/g, ' ')),
      );
      if (isBlacklisted) return false;
      // Пуловер — это тяга (широчайшие), а не грудная изоляция: не ставим в грудь.
      // (каталог-group 'chest', но по движению — lat-упражнение; дублирует грудные изоляции)
      if (muscle === 'chest' && /пуловер|pullover/.test(n)) return false;
      // Грудь: брусья не приоритет (трицепс-доминантны, перегружают плечо).
      // Для растяжки приоритетны разводки и кроссовер.
      if (muscle === 'chest' && /брус|dip/i.test(n)) return false;
      // Бицепс бедра: классическая румынская тяга двумя ногами приоритетна;
      // односторонний вариант — специфичная вариация, не для generic-массы.
      if (muscle === 'hamstrings' && /на одной ног|одной ногой|single.?leg|one.?leg/i.test(n)) return false;
      return true;
    });
  }
  return pool;
}

export interface BuildSessionParams {
  sched: ScheduleDay;
  dayInRotation: number;
  week: number;
  muscleVolumeRotation: Record<string, number>;
  muscleSessionCount: Record<string, number>;
  musclePrimaryAssigned: Set<string>;
  workMax: Record<string, number>;
  weakPoints: string[];
  focusGroup?: string;
  pedAdapt?: PEDAdaptation;
  dailyCap?: number;
  level?: string;
  injuryProfile?: string[];
  injuredMuscles?: Set<string>;
  excludedMuscles?: Set<string>;
  gradedInjuries?: Injury[];
  today?: string;
  phase?: string;
  phaseWeek?: number;
  mrvRot?: number;
  preSelectedIds?: string[];
  preSelectedNames?: string[];
  rotationBlockIds?: string[];
  favoriteIds?: string[];
  excludeIds?: string[];
  avoidAxialLoad?: boolean;
  equipmentList?: string[];
  methodology?: SessionMethodology;
  isFemale?: boolean;
  intensityTechnique?: IntensityTechnique;
  autoDeload?: boolean;
  loadStrategy?: LoadStrategy;
  autoRegResult?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number };
  specialization?: boolean;
  /** Пропустить жёсткие группы замены (cross-meso continuity — веса прогрессируют по имени). */
  skipStrictCoverage?: boolean;
  pedDoses?: Record<string, number>;
  labMrvMultiplier?: number;
  courseIntensity?: CourseIntensity;
  onCourse?: boolean;
  sex?: 'male' | 'female';
  weekLocalUsed?: Map<string, Set<string>>;
  primaryBySlot?: Map<string, string>;
  trainingFocus?: BBTrainingFocus;
  eccentricMult?: number;
  mobilityRestrictions?: string[];
  trainingYears?: number;
  bodyweightCapability?: BBBuilderInput['bodyweightCapability'];
  fewerCompound?: boolean;
  allowStrengthLifts?: boolean;
  rotationMode?: 'forbid' | 'strict' | 'variety';
  intensityLevel?: 'light' | 'moderate' | 'high';
  /** Профиль темпа исполнения (auto по упражнениям/фазе или ручной пресет). */
  tempoProfile?: TempoProfile;
  legDayIndex?: number;
  /** A/B-ротация: паттерны, занятые sibling-сессией того же тега на неделе. */
  abAvoidPatterns?: string[];
  /** A/B-ротация: порядковый номер среди sibling-сессий того же тега (0,1,…) — суффикс primary-слота. */
  abSibIndex?: number;
  /** P0-19: запрещённые шаблоны движений (ступень возврата после травмы). */
  bannedPatterns?: string[];
  /** Packing-v2: заливка до индивидуальных капов (пилот back). */
  packingV2?: boolean;
  /** PPL-паттерн (мандаты ensurePPL*: packing не сбрасывает мандатные). */
  isPPL?: boolean;
  /** Волна-1.4: accessory-имена в cooldown-окне (жёсткий фильтр пула при наличии альтернатив). */
  cooldownNames?: string[];
  /** Волна-2.7: per-muscle сессионный MRV-потолок (min(perSessionMuscleCap, challengeMrv/freq×tol)). */
  mrvRotByMuscle?: Record<string, number>;
  /** Волна-3.14: эскалация стартового RIR из прошлого мезо (0/1). */
  rirEscalation?: number;
  /** Цель мезоцикла — goal-aware отбор/порядок (не меняет объёмную модель). */
  goal?: BBGoal;
  /** Проход 17: явный режим объёма (пептиды MGF/IGF-1 — свой тир со своей
   *  дозо-кривой, а не курс ×2). Приоритетнее пересчёта по списку PED. */
  volumeRegime?: VolumeRegime;
  peds?: string[];
  estradiolPgMl?: number;
}

function buildSession(
  sched: ScheduleDay,
  dayInRotation: number,
  week: number,
  muscleVolumeRotation: Record<string, number>,
  muscleSessionCount: Record<string, number>,
  musclePrimaryAssigned: Set<string>,
  workMax: Record<string, number>,
  weakPoints: string[],
  focusGroup?: string,
  pedAdapt?: PEDAdaptation,
  dailyCap: number = 12,
  level: string = 'intermediate',
  injuryProfile: string[] = [],
  injuredMuscles: Set<string> = new Set(),
  excludedMuscles: Set<string> = new Set(),
  gradedInjuries: Injury[] = [],
  today: string = '',
  phase: string = 'accumulation',
  phaseWeek: number = 1,
  mrvRot: number = 0,
  preSelectedIds: string[] = [],
  preSelectedNames: string[] = [],
  rotationBlockIds: string[] = [],
  favoriteIds: string[] = [],
  excludeIds: string[] = [],
  avoidAxialLoad: boolean = false,
  equipmentList: string[] = [],
  methodology: SessionMethodology = 'compound_first',
  isFemale: boolean = false,
  intensityTechnique?: IntensityTechnique,
  autoDeload?: boolean,
  loadStrategy?: LoadStrategy,
  autoRegResult?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number },
  specialization?: boolean,
  pedDoses?: Record<string, number>,
  labMrvMultiplier?: number,
  courseIntensity?: CourseIntensity,
  onCourse: boolean = false,
  sex: 'male' | 'female' = 'male',
  weekLocalUsed: Map<string, Set<string>> = new Map(),
  primaryBySlot: Map<string, string> = new Map(),
  trainingFocus?: BBTrainingFocus,
  eccentricMult?: number,
  mobilityRestrictions?: string[],
  trainingYears?: number,
  bodyweightCapability?: BBBuilderInput['bodyweightCapability'],
  fewerCompound?: boolean,
  allowStrengthLifts?: boolean,
  rotationMode?: 'forbid' | 'strict' | 'variety',
  intensityLevel?: 'light' | 'moderate' | 'high',
  legDayIndex: number = 0,
  skipStrictCoverage?: boolean,
  abAvoidPatterns?: string[],
  abSibIndex: number = 0,
  packingV2: boolean = false,
  isPPL: boolean = false,
  cooldownNames: string[] = [],
  mrvRotByMuscle: Record<string, number> = {},
  rirEscalation: number = 0,
  goal?: BBGoal,
  volumeRegime?: VolumeRegime,
  bannedPatterns?: string[],
  tempoProfile?: TempoProfile,
  peds?: string[],
  estradiolPgMl?: number,
): BBSession {
  const character = sched.character as DayCharacter;
  // Интенсивность тренинга → множитель отдыха (плотность/восстановление).
  const intensityRestMult = intensityLevel === 'light' ? 1.2 : intensityLevel === 'high' ? 0.8 : 1.0;
  // В режиме «запрет» используем константную неделю для отбора упражнений —
  // строго те же упражнения каждую неделю.
  const selWeek = rotationMode === 'forbid' ? 1 : week;
  // Единый резолвер акцентов для per-session логики (без стэкинга 1.2×1.3).
  const specRes = resolveSpecialization(focusGroup, weakPoints, specialization);
  // Focus-группа инжектируется в сессию, только если тег совместим:
  // FullBody — всегда, Legs/Lower — только для ног/ягодиц,
  // PPL строго по своим дням (иначе Push/Pull смешиваются в FullBody):
  // Push ← chest/delt_front/delt_mid/triceps, Pull ← back/biceps/delt_rear/traps,
  // Legs ← quads/hams/glutes/calves. Upper/смешанные — любая верхняя группа.
  const focusCk = focusGroup ? collapseKey(focusGroup) : '';
  const focusIsLegs = !!focusGroup && ['quads', 'hamstrings', 'glutes', 'calves'].includes(focusCk);
  const focusIsUpper =
    !!focusGroup &&
    [
      'chest',
      'back',
      'shoulders',
      'delt_front',
      'delt_mid',
      'delt_rear',
      'biceps',
      'triceps',
      'forearms',
      'traps',
      'arms',
    ].includes(focusCk);
  const tag = sched.sessionTag || '';
  const isPushTag = /^push$/i.test(tag);
  const isPullTag = /^pull$/i.test(tag);
  const isLegsTag = /Legs|Lower|Glute/i.test(tag);
  const pushOk = ['chest', 'delt_front', 'delt_mid', 'triceps', 'shoulders'].includes(focusCk);
  const pullOk = ['back', 'biceps', 'delt_rear', 'traps', 'forearms', 'shoulders'].includes(focusCk);
  const pplCompatible = (isPushTag && pushOk) || (isPullTag && pullOk) || (isLegsTag && focusIsLegs);
  const tagHasFocus =
    !!focusGroup &&
    (musclesForTag(sched.sessionTag).some((m) => collapseKey(m) === collapseKey(focusGroup)) ||
      /FullBody/.test(sched.sessionTag || '') ||
      pplCompatible ||
      (!isPushTag &&
        !isPullTag &&
        !isLegsTag &&
        /Upper|Chest|Back|Shoulders|Arms/i.test(sched.sessionTag || '') &&
        focusIsUpper));
  const musclePlans = dedupeMuscles(sched.sessionTag, excludedMuscles, focusGroup, tagHasFocus);
  const exercises: BBExercise[] = [];

  // BUG-B11: leadMuscle для orderSessionExercises — основная мышца дня (первый compound).
  // Раньше: orderSessionExercises брал tagMuscles[0] → FullBody всегда 'chest' даже в день ног.
  // Теперь: вычисляем leadMuscle ОДИН раз для сессии и передаём в orderSessionExercises.
  const LEAD_MUSCLE: Record<string, string> = {
    Chest: 'chest',
    Back: 'back',
    Shoulders: 'shoulders',
    Arms: 'triceps',
    Push: 'chest',
    Pull: 'back',
    ChestBack: 'chest',
    ShouldersArms: 'shoulders',
    Upper: 'chest',
    UpperPower: 'chest',
    UpperHyp: 'chest',
    Torso: 'chest',
    Limbs: 'quads',
    LegsBiceps: 'quads',
    Glutes: 'glutes',
    GlutesHams: 'glutes',
    Legs: legDayIndex % 2 === 0 ? 'quads' : 'hamstrings',
    Lower: legDayIndex % 2 === 0 ? 'quads' : 'hamstrings',
    LowerPower: legDayIndex % 2 === 0 ? 'quads' : 'hamstrings',
    LowerHyp: legDayIndex % 2 === 0 ? 'quads' : 'hamstrings',
    FullBody: '', // FullBody — особый случай: primary определяется по musclePrimaryAssigned
  };
  const sessionLeadMuscle = LEAD_MUSCLE[sched.sessionTag || ''] || (musclePlans[0] as any)?.group || '';
  // O-4 (итерация D): тай-брейк по аксиальной стоимости включаем только в
  // нижних/FB-днях — на верхних днях порядок остаётся байт-в-байт прежним.
  const isLowerAxialDay = /Legs|Lower|Glute|FullBody/i.test(sched.sessionTag || '');
  // FB primary distribution — ВНУТРИ buildSession (надёжнее, чем в buildBBPlan).
  // Day 1: chest+back primary, Day 2: legs primary, Day 3: shoulders+arms primary.
  // Блокируем не-fbPrimary мышцы ДО цикла, чтобы они не получили role='primary'.
  if (sched.sessionTag === 'FullBody') {
    musclePrimaryAssigned.clear();
    const fbSchedule = [
      ['chest', 'back'],
      ['quads', 'hamstrings'],
      ['shoulders', 'arms'],
    ];
    const fbPrimary = fbSchedule[(dayInRotation - 1) % fbSchedule.length];
    for (const mp of musclePlans) {
      if (!fbPrimary.includes(mp.group)) musclePrimaryAssigned.add(mp.group);
    }
  }
  // S-MRV: Системный бюджет утомления на день.
  // Формула: dailyCap × S_MRV_FACTOR × regimeMult × levelMult.
  // Режим-множитель (×2 на курсе) растягивает дневной бюджет, чтобы multi-group
  // дни (Upper: грудь+спина оба главными, ~50-60 сетов на курсе) вмещали обе
  // главные мышцы, а не голодали (ранее спина съедала бюджет, грудь — 18 сетов).
  const levelMultMap: Record<string, number> = { beginner: 0.9, intermediate: 1.0, advanced: 1.15, enhanced: 1.3 };
  const levelMult = levelMultMap[level] ?? 1.0;
  // Экзотика (гиря/олимп/стронгмен/мобилити) — только для advanced/enhanced; каноника по умолчанию.
  const allowExotic = level === 'advanced' || level === 'enhanced';
  // Проход 17: множитель дня — по режиму (пептиды ×1.13–1.24, а не курс ×2).
  // `volumeRegime` из сборки приоритетнее: явная off-фаза с PED-профилем тоже
  // обязана считаться натуральной.
  const effectiveRegime: VolumeRegime =
    volumeRegime ?? volumeRegimeOf({ peds: pedAdapt?.activePEDs, pedDoses, onCourse: onCourse ? true : undefined });
  const dayRegimeMult = computeMrvMult({
    volumeRegime: effectiveRegime,
    onCourse,
    peds: pedAdapt?.activePEDs,
    pedDoses,
    courseIntensity: pedAdapt?.courseIntensity,
    doseAwareMrv: pedAdapt?.combinedMrvMultiplier,
  });
  const dayFatigueBudget = Math.round(dailyCap * S_MRV_FACTOR * dayRegimeMult * levelMult);

  // Pre-calculate each muscle's expected volume to allocate budget proportionally
  const plans: MusclePlan[] = [];
  let totalExpectedFatigue = 0;
  const sessionSelectedIds: string[] = [...preSelectedIds, ...rotationBlockIds];
  const sessionSelectedNames: string[] = [...preSelectedNames];
  const rotationNamesSet = new Set(preSelectedNames); // cross-session rotation only (excludes prior days/weeks, not this session's own picks)
  // У опытного enhanced-профиля ротация упражнений спины не должна оставлять
  // вторую back-сессию с одним движением. Повтор разрешён между сессиями,
  // но внутри одной сессии dedupe по функциональному паттерну остаётся.
  const relaxBackRotation = level === 'enhanced' && (trainingYears ?? 0) >= 3;

  for (const mp of musclePlans) {
    const muscle = mp.group; // каталог-группа (shoulders/arms/back/legs/core…)
    const repKey = mp.repKey; // первый PRO-ключ группы (delt_front/biceps/…)
    // Полностью исключённые группы пропускаем (dedupeMuscles уже отфильтровал, дублируем страховку)
    if (excludedMuscles.has(repKey)) continue;
    // Градированные травмы: не пропускаем, но применим замену ниже
    const isGraded = gradedInjuries.some((inj) => collapseKey(inj.muscle) === muscle);
    const injuryFactor = gradedInjuries.find((inj) => collapseKey(inj.muscle) === muscle);

    let resolved = resolveCharacter(repKey, character);
    // Legs 2×/нед для ВСЕХ уровней: тяж одной + памп другой + икры (фикс по ТЗ)
    if (/Legs|Lower/.test(sched.sessionTag || '') && (muscle === 'quads' || muscle === 'hamstrings')) {
      const isHeavyQuadsDay = legDayIndex % 2 === 0;
      const shouldBeHeavy = (muscle === 'quads' && isHeavyQuadsDay) || (muscle === 'hamstrings' && !isHeavyQuadsDay);
      if (!shouldBeHeavy) resolved = 'памп';
    }
    let role: 'primary' | 'accessory' = 'accessory';
    // Какие мышцы являются "главными" для каждого тега сессии.
    // Остальные мышцы тега — добивочные (accessory), даже если тяж-день.
    // Это предотвращает: delt_front=primary в Chest-дне → блокирует Shoulders-день.
    // C10: вынесено в getTagPrimaryMuscles (модульный уровень) — без реконструкции на каждый вызов.
    const TAG_PRIMARY_MUSCLES = getTagPrimaryMuscles(legDayIndex, level === 'enhanced' && (trainingYears ?? 0) >= 3);
    const tagPrimaries = sched.sessionTag ? TAG_PRIMARY_MUSCLES[sched.sessionTag] : undefined;
    // Glute priority для женщин ИЛИ при focusGroup='glutes': glutes всегда primary в любом ножном дне.
    // Также для FullBody — glutes добавляется в fbPrimaryToday при focus.
    const isGlutePriority =
      (isFemale || focusGroup === 'glutes') &&
      muscle === 'glutes' &&
      /leg|lower|glute|limbs|fullbody/i.test(sched.sessionTag || '');
    const isMainMuscle = !tagPrimaries || tagPrimaries.has(muscle) || isGlutePriority;
    const SMALL_NEVER_PRIMARY = new Set(['traps', 'forearms', 'calves']);
    // FB: проверить, является ли мышца fbPrimary для этого дня.
    // Если нет — НЕ primary, даже если musclePrimaryAssigned почему-то не сработал.
    // ИСКЛЮЧЕНИЕ: focusGroup — мышца специализации ВСЕГДА допускается до primary (даже в FullBody).
    const fbPrimaryToday =
      sched.sessionTag === 'FullBody'
        ? [
            ['chest', 'back'],
            ['quads', 'hamstrings'],
            ['shoulders', 'arms'],
          ][(dayInRotation - 1) % 3]
        : null;
    const fbAllowsPrimary = fbPrimaryToday ? fbPrimaryToday.includes(muscle) || muscle === focusGroup : true;
    // ★ Primary-dominance: в multi-day только lead-мышца (back в Pull, chest в Push)
    // должна стать primary. Раньше ЛЮБАЯ mainMuscle в тяж-дне (biceps/traps в Pull,
    // triceps в Push) получала primary → exerciseCount=4 и sessionShareFor factor=1.4
    // → accessories перевешивали lead-мышцу (back=3ex vs biceps+traps+delt=7ex).
    // Теперь: primary назначается только если ещё нет primary (size===0) ИЛИ это
    // lead-мышца дня. WeakPoints обходят через отдельное условие ниже.
    // ИСКЛЮЧЕНИЕ: dual-primary теги (ChestBack, ShouldersArms, Upper, Torso) — 2 primary
    // (chest+back, shoulders+arms), иначе back=1ex в ChestBack — недопустимо.
    const DUAL_PRIMARY_TAGS = new Set([
      'ChestBack',
      'ShouldersArms',
      'Upper',
      'UpperPower',
      'UpperHyp',
      'Torso',
      'LegsBiceps',
    ]);
    // Для опытного enhanced: Lower-день получает 2 primary (quads+hamstrings),
    // а не только одну группу по ротации. Это даёт обеим группам полноценный бюджет.
    const highVolumeLegsSession =
      level === 'enhanced' &&
      (trainingYears ?? 0) >= 3 &&
      /Legs|Lower|LowerPower|LowerHyp/.test(sched.sessionTag || '');
    const maxPrimaries = highVolumeLegsSession ? 4 : DUAL_PRIMARY_TAGS.has(sched.sessionTag || '') ? 2 : 1;
    // Для high-volume legs: quads принудительно primary даже если hamstrings
    // уже занял primary-слот. Без этого quads всегда accessory в чётные дни.
    const forceLegsPrimary = highVolumeLegsSession && ['quads', 'hamstrings', 'glutes'].includes(muscle);
    // Для high-volume enhanced грудь/спина-дней (Upper/ChestBack/Push): грудь —
    // со-главная со спиной, primary в ОБЕИХ сессиях (тяж и памп). Без этого грудь
    // в памп-Upper остаётся accessory (1 упр) и голодает (18/нед вместо ~40).
    const highVolumeTorsoSession =
      level === 'enhanced' &&
      (trainingYears ?? 0) >= 3 &&
      /Upper|Chest|Push|ChestBack|Torso/.test(sched.sessionTag || '');
    const forceTorsoPrimary = highVolumeTorsoSession && muscle === 'chest';
    // focusGroup: мышца специализации получает primary-слот даже если maxPrimaries достигнут.
    const isFocusMuscle = focusGroup && (muscle === focusGroup || isWeak(muscle, [focusGroup]));
    if (
      !musclePrimaryAssigned.has(muscle) &&
      (resolved === 'тяж' || forceTorsoPrimary) &&
      isMainMuscle &&
      !SMALL_NEVER_PRIMARY.has(muscle) &&
      fbAllowsPrimary &&
      (musclePrimaryAssigned.size < maxPrimaries ||
        muscle === sessionLeadMuscle ||
        isFocusMuscle ||
        forceLegsPrimary ||
        forceTorsoPrimary)
    ) {
      role = 'primary';
      musclePrimaryAssigned.add(muscle);
    }
    // High-volume legs: принудительно primary для quads/hamstrings/glutes
    // даже если maxPrimaries уже достигнут.
    if (forceLegsPrimary && !musclePrimaryAssigned.has(muscle) && !SMALL_NEVER_PRIMARY.has(muscle)) {
      role = 'primary';
      musclePrimaryAssigned.add(muscle);
    }
    // Слабые группы (weakPoints): структурное повышение до primary —
    // compound-первым + больше упражнений + объём, а не только +15 в скоринге.
    // БЕЗ проверки musclePrimaryAssigned: слабые мышцы получают primary в КАЖДОЙ
    // сессии (двойной стимул в неделю: тяж + памп → оба с compound-первым).
    if (isMainMuscle && isWeak(muscle, weakPoints)) {
      role = 'primary';
      musclePrimaryAssigned.add(muscle);
    }
    // focusGroup: принудительно primary в любой сессии, где мышца присутствует.
    if (isFocusMuscle && !excludedMuscles.has(repKey)) {
      role = 'primary';
      musclePrimaryAssigned.add(muscle);
    }
    // Small FORCE_HEAVY muscles (traps/forearms/calves) never lead a day — always accessory
    // unless they're the day's explicit lead. Stops shrugs / wrist-curls stealing the primary
    // lead on pump days.
    if (role === 'primary' && SMALL_NEVER_PRIMARY.has(muscle)) role = 'accessory';
    // Force the day's lead compound muscle to primary so the session opens with a big compound
    // (bench / squat / row / OHP / close-grip bench) instead of a small isolation on pump days.
    const leadMuscle = sessionLeadMuscle;
    if (muscle === leadMuscle && !excludedMuscles.has(repKey)) {
      role = 'primary';
      musclePrimaryAssigned.add(muscle);
    }
    const mavRot = muscleVolumeRotation[muscle] || 0;
    const sessionsForMuscle = muscleSessionCount[muscle] || 1;
    let sets = sessionShareFor(mavRot, sessionsForMuscle, role, muscle, pedAdapt, isFemale);
    // 3.1 — вынесенный слой volume: high-volume минимумы + indirect overlap.
    // onCourse пробрасываем для BIG-капа (PED+стаж), иначе курс душился до натурала.
    sets = computeMuscleSets(muscle, sets, {
      level,
      trainingYears,
      phase,
      role,
      muscleVolumeRotation,
      isHeavy: /Upper|Chest|Push|Legs|Lower/.test(sched.sessionTag || ''),
      onCourse: onCourse || (effectiveRegime !== 'natural' && (pedAdapt?.combinedMrvMultiplier ?? 1) >= 1.3),
    });
    const specVol = specializationEmphasisFactor(muscle, specRes);
    if (specVol !== 1) sets = Math.round(sets * specVol);
    // Фазовая модуляция объёма (deload/intensification/peaking/resensitization/metabolite).
    // P0-4 (аудит 2026-09): focus обязателен — та же ф-я в dailyCap (:3401) и
    // reps/intensity (:1907) уже focus-aware; без него один план мешал два множителя.
    sets = Math.round(sets * resolveBBPhaseVolumeMult(phase, trainingFocus));
    // MEV-гарантия на этапе распределения: мышца не опускается ниже MEV/частота
    // в рабочей фазе (иначе natural-планы получают deficit, а fill не может
    // добавить — сессии на лимите). Deload/resensitization — исключение (восстановление).
    if (phase !== 'deload' && phase !== 'resensitization') {
      const mevGuard = getVolumeLandmarks(level, muscle)?.mev ?? 0;
      if (mevGuard > 0 && sessionsForMuscle > 0) {
        const perSessionMeV = Math.max(2, Math.ceil(mevGuard / sessionsForMuscle));
        if (sets < perSessionMeV) sets = perSessionMeV;
      }
    }
    // Про-правило BIG: кап сетов на мышцу за сессию из единого источника
    // perSessionMuscleCap (level/стаж/PED). Раньше хардкод 5 убивал enhanced 18-22.
    // Объём сверх капа добивается упражнениями/частотой, а не бесконечными сетами.
    {
      const sessCap = perSessionMuscleCap({
        level,
        trainingYears,
        onCourse: onCourse || (effectiveRegime !== 'natural' && (pedAdapt?.combinedMrvMultiplier ?? 1) >= 1.3),
        muscle,
      });
      if (sets > sessCap) sets = sessCap;
    }
    // MRV-кап: одна сессия не превышает недельный MRV мышцы (fix D).
    // Волна-2.7: per-muscle потолок (малая мышца не берёт 12 за сессию, если её
    // честный challenge-MRV/частота меньше); legacy-скаляр `mrvRot` — fallback.
    const mrvCapForMuscle = mrvRotByMuscle[muscle] ?? mrvRot;
    if (mrvCapForMuscle > 0) sets = Math.max(1, Math.min(sets, mrvCapForMuscle));
    // HIT Heavy Duty (Yates / Mentzer): низкий объём (×0.55), 1–2 предельных рабочих сета.
    if (methodology === 'hit_heavy_duty' && phase !== 'deload') {
      sets = Math.max(1, Math.round(sets * 0.55));
    }
    // P1: reps/tempo/rest берутся из фазового конфига с учётом trainingFocus — единый источник.
    // (Ранее дубль: buildSession ставил charReps → applyPostPhaseProcessing перезаписывал).
    const phaseCfg = resolveBBPhaseConfig(phase, trainingFocus);
    const isAccessory = role === 'accessory';
    const [baseMin, baseMax] = phaseCfg.repRange;
    // Базовые reps: primary = cfg.repRange; accessory = +2 к мин, +5 к макс (пампинг)
    const repMin = isAccessory ? baseMin + 2 : baseMin;
    const repMax = isAccessory ? baseMax + 5 : baseMax;
    // FIX-B1: phaseRepShift — rep range двигается по неделям внутри фазы.
    // Как RIR дрифтит вниз (drift = floor(phaseWeek/2)), так и reps снижаются
    // для поддержания интенсивности. W1 accumulation = 12 reps, W3 = 11, W5 = 10.
    // deload — без shift (recovery, высокий reps сохранён).
    const repShift = phase === 'deload' ? 0 : Math.floor(phaseWeek / 2);
    const shiftedMin = Math.max(3, repMin - repShift);
    const shiftedMax = Math.max(shiftedMin + 2, repMax - repShift);
    // B4: для non-deload фаз используем shiftedMin (нижняя граница) вместо midpoint.
    // Ранее midpoint accumulation [10,15] = 12 = repCap в prescribeLoad → неделя 2
    // сразу получала +5% вес и reps=8 (нет окна для rep progression).
    // Теперь: W1=10, W2=11, W3=12 (prescribeLoad), W4=8+weight jump — корректный
    // double progression с 3 неделями rep buildup. Deload сохраняет midpoint
    // (больше reps = легче вес для разгрузки).
    const reps = phase === 'deload' ? Math.round((shiftedMin + shiftedMax) / 2) : shiftedMin;
    // RIR: bbRir (учитывает phase + phaseWeek + характер + PED дрифт). Делод → RIR 3-4.
    // Волна-3.14: эскалация из прошлого мезо (закончился у отказа → +1 RIR старту).
    const rir = clampRir(bbRir(resolved, phase, phaseWeek, trainingFocus, pedDoses, level) + (rirEscalation || 0));
    const wm = workMax[repKey] || PRO_WORKMAX_RATIO[repKey]?.(workMax) || defaultWorkMax(repKey);
    // P1-4 (audit 2026-07): Brzycki inverse %1RM formula — реп-корректный вес.
    // Раньше: weight = workMax × intensityMult × PCT_FOR_RIR[rir] (не учитывала reps).
    // Теперь: weight = workMax × (1.0278 − 0.0278 × reps) × rirAdj × intensityMult.
    // Для 18 reps → ~52% (памп), для 6 reps → ~86% (тяж), для 10 reps → ~75%.
    // Аудит 2026-09: мёртвая `const pct = PCT_FOR_RIR[rir]` удалена — вес считает Brzycki.
    // Аудит Sep 2026: spec-мышцы (focusGroup/weakPoints) без дневник-фидбека шли
    // со статичным весом 12 недель (B-stance 45.5 → 23.7 кг — только дрифт вниз).
    // Прогрессия нагрузки +2%/нед внутри фазы (double progression, кап +6%;
    // делод/пик без наклона) — только для spec-мышц, generic байт-в-байт.
    const isSpecMuscle = isFocusMuscle || isWeak(muscle, weakPoints);
    const loadProgressMult =
      isSpecMuscle && phase !== 'deload' && phase !== 'peaking'
        ? 1 + Math.min(0.06, 0.02 * Math.max(0, phaseWeek - 1))
        : 1;
    let weight = weightForRepMax(reps, wm, rir, phaseCfg.intensityMultiplier) * loadProgressMult;
    // Аудит 2026-09: блоки «RPE calibration»/«mDUP» удалены. Они ссылались на
    // несуществующие в области buildSession `input`/`sessionTag` (не компилировалось),
    // а фичи были мёртвыми: rpeToPct без наблюдений = no-op (confidence 0), mDUP давал
    // множитель от `sessionTag.length` и применялся ко всем мышцам 2+/нед без флага —
    // это ломало калиброванные веса. Модули (bb-rpe-calibration/bb-mdup/bb-emg-scoring/
    // bb-vl-thresholds/bb-individual-landmarks) удалены как спекулятивный WIP без потребителей.
    // P4: Eccentric overload (Schoenfeld 2021) - advanced/enhanced can handle 110-120% eccentric
    // P2-3 (аудит 2026-11): надбавка не выводит назначенный вес за рабочий максимум.
    // На низких повторах (интенсификация: Brzycki ~92% 1ПМ) ×1.2 давало 110% 1ПМ —
    // такой вес не поднимается концентрически, а прогрессия считает его от workMax.
    if (eccentricMult && eccentricMult > 1.0 && role === 'primary') {
      weight = Math.min(wm, Math.round(weight * eccentricMult * 10) / 10);
    }
    // P1-8 (audit 2026-07): pre_exhaust methodology → compound weight ×0.90.
    // После pre-exhaust изоляции целевая мышца уже утомлена → рабочий вес базы
    // ниже на ~10-15% (Augustsson 2003; Gentil 2013).
    //
    // Сам −10 % начисляется НЕ здесь: на этапе расчёта pl.weight ещё неизвестно,
    // останется ли изоляция-праймер в финальной сессии (cap/дедуп/бюджет могут её
    // убрать), и какая мышца окажется ведущей. Итоговый проход
    // `applyPreExhaustLoadsToPlan` в конце buildBBPlan смотрит только на выданный
    // порядок: скидку получает compound, перед которым реально стоит изоляция
    // той же мышцы. Иначе методика была скрытым делодом для всех primary-мышц.
    const accessoryCount = ACCESSORY_2X_GROUPS.has(muscle) ? 2 : 1;
    // exerciseCount зависит от уровня И PED — на курсе больше тяжёлых compounds.
    // В multi-днях (Push/Pull с 3+ мышцами) ограничить big muscle primary до 3 —
    // оставить бюджет для arms. В solo-днях (Chest/Back) — 4 (вся сессия на одну мышцу).
    const isMultiDay = musclePlans.length > 2;
    // Аудит 2026-09: мёртвый `pedBoost` удалён (не читался; exerciseCount считается ниже).
    // B13: levelBase монотонно растёт с уровнем (beginner=1, intermediate=2, advanced=3, enhanced=4).
    const levelBase = level === 'beginner' ? 1 : level === 'intermediate' ? 2 : level === 'enhanced' ? 4 : 3;
    const isSingleFreq = (muscleSessionCount[muscle] || 1) === 1;
    const isArm = ['triceps', 'biceps', 'shoulders', 'forearms', 'arms'].includes(muscle);
    const isLeg = ['quads', 'hamstrings', 'glutes', 'calves'].includes(muscle);
    const onPED = pedAdapt ? pedAdapt.combinedMrvMultiplier >= 1.3 : false;
    // ★ E: Снижен exerciseCount — качество > количество.
    // Primary: 2-4 упр на мышцу (3 для multi-day, 4 single-freq natural, 5 PED single-freq)
    // Accessory: 1-2 упр (2 для arms на PED)
    // FIX (Баг 2): ранее ACCESSORY_2X_GROUPS (delt/biceps/triceps/forearms/shoulders/arms/calves/abs)
    // не включал chest/back/quads/hamstrings/glutes — у этих больших мышц accessory всегда
    // был exerciseCount=1, поэтому diversity-логика выбирала ОДНО упражнение (всегда первый
    // angle-class = fly/растяжка для груди). Расширяем ACCESSORY_2X_GROUPS на big-muscle
    // accessory тоже — даёт 2 изоляции на добивку, что устраняет «одна и та же растяжка».
    const isBigMuscle = ['chest', 'back', 'quads', 'hamstrings', 'glutes', 'shoulders'].includes(muscle);
    // ★ Primary-dominance fix: primary мышца дня должна иметь больше упражнений, чем
    // любая accessory. Раньше в multi-day (Pull: back/biceps/shoulders/traps/forearms)
    // primary=3, а accessories суммарно = 2+2+2+1 = 7 (back=3 vs accessories=7 — бред!).
    // Теперь: multi-day primary = 4 (доминирует), multi-day accessory = 1 (добивка),
    // кроме biceps/triceps на PED (=2). В solo-day (1-2 мышцы) — как раньше (accessory=2).
    const backProfile =
      muscle === 'back' ? backVolumeProfile(level, trainingYears) : { targetMult: 1, capMult: 1, extraExercises: 0 };
    const legProfile =
      muscle === 'quads' || muscle === 'hamstrings' || muscle === 'glutes'
        ? legVolumeProfile(level, trainingYears)
        : { targetMult: 1, capMult: 1, extraExercises: 0 };
    const torsoProfile =
      muscle === 'chest' || muscle === 'shoulders'
        ? torsoVolumeProfile(level, trainingYears)
        : { targetMult: 1, capMult: 1, extraExercises: 0 };
    let exerciseCount =
      role === 'primary'
        ? isMultiDay
          ? 4
          : isSingleFreq
            ? onPED
              ? 4
              : 3
            : onPED
              ? 5
              : 4
        : isMultiDay
          ? isArm && onPED && (muscle === 'biceps' || muscle === 'triceps')
            ? 2
            : 1
          : isArm && onPED
            ? 4
            : isArm
              ? 2
              : isBigMuscle
                ? 2
                : 1;
    // Spec-поддержка: не-целевые мышцы — узкий слот (≤2 упр), а не полная
    // ротация (4 упр × 2 сета размазывают MEV-бюджет и ломают supporting-объём:
    // bb-specialization-unified требует остальные на MEV). Цели не трогаем.
    // weekSpec (weak/focus) — понедельный (блоки расписания), кап следует ему.
    if (specRes.active && !isWeak(muscle, weakPoints) && !(focusGroup && collapseKey(focusGroup) === muscle)) {
      exerciseCount = Math.min(exerciseCount, 2);
    }
    // P3: Level-based exerciseCount (Schoenfeld 2022: advanced → more exercises for detail)
    if (levelBase <= 1 && exerciseCount > 2) exerciseCount = Math.max(2, exerciseCount - 1);
    else if (levelBase >= 4 && role === 'primary') exerciseCount = Math.min(8, exerciseCount + 1);
    if (muscle === 'back' && role === 'primary' && backProfile.extraExercises > 0) {
      exerciseCount = Math.min(8, exerciseCount + backProfile.extraExercises);
    }
    // Опытный enhanced: ноги получают дополнительные качественные слоты
    // (не только один присед + изоляция).
    if (['quads', 'hamstrings', 'glutes'].includes(muscle) && role === 'primary' && legProfile.extraExercises > 0) {
      exerciseCount = Math.min(8, exerciseCount + legProfile.extraExercises);
    }
    // Опытный enhanced: грудь/плечи получают дополнительный качественный слот
    // для разных углов жима/махов, а не только один жим.
    if (['chest', 'shoulders'].includes(muscle) && role === 'primary' && torsoProfile.extraExercises > 0) {
      exerciseCount = Math.min(8, exerciseCount + torsoProfile.extraExercises);
    }
    // В Upper/Lower back может быть не lead-мышцей, но опытный enhanced
    // профиль всё равно требует полноценного back-блока, а не одного
    // случайного упражнения между грудью и руками.
    if (
      muscle === 'back' &&
      trainingYears !== undefined &&
      trainingYears >= 3 &&
      level === 'enhanced' &&
      role === 'primary'
    ) {
      exerciseCount = Math.max(exerciseCount, trainingYears >= 6 ? 7 : 6);
    }
    if (
      muscle === 'back' &&
      trainingYears !== undefined &&
      trainingYears >= 3 &&
      level === 'enhanced' &&
      role === 'accessory'
    ) {
      exerciseCount = Math.max(exerciseCount, trainingYears >= 6 ? 6 : 5);
    }
    // Аудит 2026-09 (реализм сессии): три ограничителя поверх level-базы.
    // (1) Плотность дня: при 5+ группах мышца получает ≤4 упражнения, при 6+ ≤3,
    //     при 8+ (фулбоди) ≤2 — жалоба «Upper на 18 упражнений».
    // (2) Бюджет сетов мышцы: ≥2 сета на упражнение (Schoenfeld 2016) — мышца
    //     с 8-10 сетами не держит 5-6 упражнений.
    // (3) Абсолютный предел сессии держат финализатор/валидатор (sessionLimitsFor).
    if (musclePlans.length >= 5) {
      exerciseCount = Math.min(exerciseCount, sessionDensityExerciseCap(musclePlans.length));
    }
    exerciseCount = Math.min(exerciseCount, sessionMuscleExerciseCap(sets));
    if ((isArm || muscle === 'calves' || muscle === 'abs') && sets <= 7) {
      exerciseCount = Math.min(exerciseCount, 2);
    }
    // ★ B: focusGroup/weakPoint — больше СЕТОВ (не упражнений).
    // Объём уже усилен через sessionShareFor (×1.2 weak, ×1.3 focus).
    // exerciseCount НЕ повышаем — качество > количество.
    // selType: primary → compound; accessory → isolation (но на enhanced/курсе —
    // accessory может быть compound для большего механического натяжения).
    // triceps/biceps в Push/Pull-днях могут получить compound (жим узким хватом,
    // подтягивания обратным хватом) при PED MRV×1.3+.
    const allowAccessoryCompound = pedAdapt ? pedAdapt.combinedMrvMultiplier >= 1.3 : false;
    const selType = ALWAYS_ISOLATION.has(muscle)
      ? 'isolation'
      : role === 'primary'
        ? 'compound'
        : allowAccessoryCompound && (muscle === 'triceps' || muscle === 'biceps' || muscle === 'back')
          ? 'compound'
          : 'isolation';
    // ПАМП-дни: для главных мышц сессии разрешить compound в пуле,
    // чтобы первое упражнение было базовым (compound-first порядок),
    // даже если роль accessory. Без этого памп-день открывается изоляцией.
    const highVolumeBack = muscle === 'back' && level === 'enhanced' && (trainingYears ?? 0) >= 3;
    const effectiveSelType = highVolumeBack
      ? 'any'
      : role === 'accessory' && character === 'памп' && isMainMuscle
        ? 'any'
        : selType;
    // Корень фикса: пул строится по ИСТИННОЙ мышце упражнения (movementPattern +
    // targetMuscle), а не по композитной группе каталога. Это устраняет
    // неверную атрибуцию (leg curl → «calves», farmer walk → «biceps»,
    // good morning → «quads») и исключает ПЛ-движения (carry/hinge/становая).
    // 3.1 — вынесенный слой selection: buildExercisePool (пул + fallback + скор + generic-фильтр)
    const roleMuscles = musclesForRole(repKey);
    const tag = (sched.sessionTag || '').toLowerCase();
    const isPurePull = /pull|back/.test(tag) && !/push|chest/.test(tag);
    let pool = buildExercisePool(muscle, role, {
      level,
      roleMuscles,
      sessionTag: sched.sessionTag,
      allowExotic,
      allowStrengthLifts,
      isPurePull,
      equipmentList,
      excludeIds,
      avoidAxialLoad,
      mobilityRestrictions,
      bodyweightCapability,
      favoriteIds,
      muscle,
      focusGroup,
      weakPoints,
      fewerCompound,
      pedDoses,
      labMrvMultiplier,
      // Волна-1: фаза для SFR-бонуса. 'forbid' = контракт «одни и те же
      // упражнения весь мезоцикл» — фазозависимая часть (lengthened+3 в
      // intensification) пиннится к нейтральной фазе, иначе primary менялся
      // бы между неделями (паритет с selWeek-пиннингом выше).
      phase: rotationMode === 'forbid' ? 'accumulation' : phase,
      goal,
      sex,
      isFemale,
      bannedPatterns,
      peds,
      estradiolPgMl,
    });
    // Pro primary: разрешаем tier 1-2 (удерживает row_seal, squat_belt, squat_smith, squat_ssb, well_squat),
    // отсекает только экзотику tier 3-4 (hex/svend/TRX); tier 1 остаётся выше по _score.
    if (role === 'primary' && (level === 'advanced' || level === 'enhanced')) {
      const tier12 = pool.filter((e) => bbExerciseTier(e) <= 2);
      if (tier12.length >= exerciseCount) pool = tier12;
    }
    // Волна-1.4: cooldown-фильтр пула ДО всех проходов отбора (первый слой,
    // P9-фолбэки и «добор»). Применяется только если альтернатив достаточно
    // (≥ count) — иначе лучше повтор, чем пустая сессия (pool-исчерпание).
    // Primary не трогаем: база стабильна по фазе (контракт bb-rotation).
    if (cooldownNames.length > 0 && role === 'accessory') {
      const fresh = pool.filter((e) => !cooldownNames.includes(e.name));
      if (fresh.length >= Math.max(2, exerciseCount)) pool = fresh;
    }

    // 3.1 — вынесенный слой selection: selectExercisesForMuscle (selectExercisesSmart + фиксация выбора)
    let selected = selectExercisesForMuscle(pool, muscle, exerciseCount, {
      sessionSelectedIds,
      sessionSelectedNames,
      equipment: equipmentList,
      weakZones: weakPoints,
      level,
      injuryProfile,
      type: effectiveSelType,
      targetRir: rir,
      favoriteIds,
      excludeIds,
      avoidAxialLoad,
      preferEquipment: PHASE_EQUIPMENT_PREF[phase],
      avoidPatterns: abAvoidPatterns,
    });
    // Пустой пул (нет ни одного упражнения под доступное оборудование) НЕ
    // заменяется выдуманным «упражнением» с именем мышцы: раньше здесь
    // появлялся `{ name: 'delt_front' }`, то есть строка плана, которой нет в
    // каталоге (валидатор ловил её как equipment_unknown_exercise). Честнее не
    // дать мышце прямой работы в этой сессии — отчёт и валидатор это покажут.
    let exDatas = selected.length > 0 ? selected : pool[0] ? [pool[0]] : [];
    // Keep the first compound stable for the same session slot across weeks;
    // accessory movements remain eligible for phase rotation.
    // A/B-ротация: sibling-сессии одного тега НЕ делят primary-слот, иначе
    // вторая сессия насильно получает лид первой (ротации нет). Суффикс
    // применяется только при abSibIndex > 0 (дефолт 0 — legacy 1-в-1).
    const primarySlot = `${phase}|${sched.sessionTag || dayInRotation}|${muscle}${abSibIndex > 0 ? `|ab${abSibIndex}` : ''}`;
    const stablePrimary = primaryBySlot.get(primarySlot);
    if (stablePrimary && (muscle === sessionLeadMuscle || (exDatas[0] as any)?.type === 'compound')) {
      const stable = pool.find((ex) => ex.name === stablePrimary);
      if (stable) {
        exDatas = [stable, ...exDatas.filter((ex) => ex.name !== stable.name)].slice(0, exerciseCount);
      }
    } else if (
      (exDatas[0] as any)?.type === 'compound' &&
      muscle !== 'traps' &&
      muscle !== 'calves' &&
      muscle !== 'forearms'
    ) {
      primaryBySlot.set(primarySlot, (exDatas[0] as any).name);
    }
    // Freshness guard: не повторять упражнение в той же неделе на той же мышце.
    {
      const weekUsedForMuscle = weekLocalUsed.get(muscle) || new Set<string>();
      const fresh = exDatas.filter((d) => !weekUsedForMuscle.has((d as any).name || ''));
      // Для high-volume enhanced back не сокращаем второй back-день до
      // одного упражнения из-за freshness-guard: повтор паттерна между
      // сессиями допустим, а недобор недельного бюджета — нет.
      // High-volume enhanced профили не должны терять упражнение из-за
      // недельной ротации: объём распределяется по реальным движениям,
      // а не превращается в 1 упражнение × несколько подходов.
      const preserveHighVolume =
        level === 'enhanced' &&
        (trainingYears ?? 0) >= 3 &&
        ['back', 'quads', 'hamstrings', 'glutes', 'chest', 'shoulders'].includes(muscle);
      if (fresh.length > 0 && !preserveHighVolume) exDatas = fresh;
      for (const d of exDatas) weekUsedForMuscle.add((d as any).name || '');
      weekLocalUsed.set(muscle, weekUsedForMuscle);
    }
    // Phase-aware equipment hard bias: если первое упражнение НЕ из preferred-списка фазы —
    // поднимаем ближайшее подходящее на первое место (не удаляя остальные).
    {
      const phaseEquip = PHASE_EQUIPMENT_PREF[phase] || ['barbell', 'dumbbell', 'machine', 'cable'];
      if (phaseEquip.length > 0 && exDatas.length > 1) {
        const firstEq = String((exDatas[0] as any)?.equipment || '').toLowerCase();
        const firstOk = phaseEquip.some((eq) => firstEq.includes(eq));
        if (!firstOk) {
          const betterIdx = exDatas.findIndex((d: any) => {
            const eq = String(d.equipment || '').toLowerCase();
            return phaseEquip.some((p) => eq.includes(p));
          });
          if (betterIdx > 0) {
            const [moved] = exDatas.splice(betterIdx, 1);
            exDatas.unshift(moved);
          }
        }
      }
    }
    // Movement-pattern diversity: минимум 2 уникальных паттерна в сессии.
    {
      const patts = new Set(exDatas.map((d) => derivePattern(d as any)));
      if (patts.size < 2 && pool.length > 1) {
        const usedNames = new Set(exDatas.map((d) => (d as any).name || ''));
        const alt = pool.find(
          (d) =>
            !usedNames.has((d as any).name || '') &&
            !patts.has(derivePattern(d as any)) &&
            !rotationNamesSet.has((d as any).name || '') &&
            !sessionSelectedNames.includes((d as any).name || ''),
        );
        if (alt && exDatas.length > 0) {
          exDatas[exDatas.length - 1] = alt;
          patts.add(derivePattern(alt));
        }
      }
    }
    // Сохраняем rationale выбора для каждого упражнения
    const rationaleMap = new Map<string, string>();
    for (const s of selected) {
      if (s.selectionRationale?.length) rationaleMap.set(s.name, s.selectionRationale.join('; '));
    }

    // Shoulders diversity: принудительно 1 жим (front) + 1 махи (mid) + опционально задняя (rear).
    // Rear delt — ТОЛЬКО в Pull/Back-днях (где она естественно работает со спиной).
    // В Push/Chest/Shoulders-днях — только press + lateral (mid delt), без rear.
    // СМЕЩЕНИЕ: разное упражнение из каждого пучка для разных сессий/недель
    if (muscle === 'shoulders' && exerciseCount >= 2 && pool.length >= 2) {
      const isPress = (e: any) => /жим|press|армей|overhead/i.test(e.name || '');
      const isLateral = (e: any) => /мах|подъем|отведение|lateral|raise|side/i.test(e.name || '');
      const isRear = (e: any) => isRearDeltExercise(e.name || '');
      // Rear delt только в Pull/Back-днях
      const tag = (sched.sessionTag || '').toLowerCase();
      const allowRear = tag.includes('pull') || tag.includes('back') || tag === 'back';
      const presses = pool
        .filter(
          (e) =>
            isPress(e) &&
            !isLateral(e) &&
            !isRear(e) &&
            !sessionSelectedIds.includes(e.id) &&
            !sessionSelectedNames.includes(e.name),
        )
        .sort((a, b) => bbExerciseTier(a) - bbExerciseTier(b));
      const laterals = pool
        .filter(
          (e) =>
            isLateral(e) &&
            !isPress(e) &&
            !isRear(e) &&
            !sessionSelectedIds.includes(e.id) &&
            !sessionSelectedNames.includes(e.name),
        )
        .sort((a, b) => bbExerciseTier(a) - bbExerciseTier(b));
      const rears = allowRear
        ? pool
            .filter(
              (e) =>
                isRear(e) &&
                !isPress(e) &&
                !isLateral(e) &&
                !sessionSelectedIds.includes(e.id) &&
                !sessionSelectedNames.includes(e.name),
            )
            .sort((a, b) => bbExerciseTier(a) - bbExerciseTier(b))
        : [];
      const diverse: any[] = [];
      // Press (front delt) — 1-2 упражнения если primary
      if (presses.length > 0) {
        const p1 = (selWeek * 31 + dayInRotation * 17) % presses.length;
        diverse.push(presses[p1]);
        sessionSelectedIds.push(presses[p1].id);
        sessionSelectedNames.push(presses[p1].name);
        // На enhanced — 2 жима (разные углы)
        if (exerciseCount >= 4 && presses.length > 1) {
          const p2 = (p1 + 1 + Math.floor(presses.length / 2)) % presses.length;
          if (presses[p2] && !diverse.some((d) => d.id === presses[p2].id)) {
            diverse.push(presses[p2]);
            sessionSelectedIds.push(presses[p2].id);
            sessionSelectedNames.push(presses[p2].name);
          }
        }
      }
      // Lateral (mid delt) — 1-2 упражнения (всегда, mid delt нужна во всех днях плеч)
      if (laterals.length > 0) {
        const l1 = (selWeek * 31 + dayInRotation * 17 + 7) % laterals.length;
        diverse.push(laterals[l1]);
        sessionSelectedIds.push(laterals[l1].id);
        sessionSelectedNames.push(laterals[l1].name);
        // На enhanced — 2 маха (разные углы/снаряды)
        if (exerciseCount >= 4 && laterals.length > 1) {
          const l2 = (l1 + 2) % laterals.length;
          if (laterals[l2] && !diverse.some((d) => d.id === laterals[l2].id)) {
            diverse.push(laterals[l2]);
            sessionSelectedIds.push(laterals[l2].id);
            sessionSelectedNames.push(laterals[l2].name);
          }
        }
      }
      // Rear delt — только в Pull/Back
      if (allowRear && rears.length > 0) {
        const r1 = (selWeek * 31 + dayInRotation * 17 + 13) % rears.length;
        diverse.push(rears[r1]);
        sessionSelectedIds.push(rears[r1].id);
        sessionSelectedNames.push(rears[r1].name);
      }
      // Добрать до exerciseCount если не хватило.
      // ВАЖНО: в Push/Chest-днях исключаем rear delt (она тренируется в Pull-дне).
      for (const e of pool) {
        if (diverse.length >= exerciseCount) break;
        if (!diverse.some((d) => d.id === e.id) && !sessionSelectedIds.includes(e.id)) {
          // Запрет rear delt в не-Pull-днях
          if (!allowRear && isRear(e)) continue;
          diverse.push(e);
          sessionSelectedIds.push(e.id);
          sessionSelectedNames.push(e.name);
        }
      }
      if (diverse.length >= exerciseCount) {
        exDatas = diverse.slice(0, exerciseCount);
        // P4: дифференцируем рабочий вес по пучкам дельты (жим тяжелее махов/задней дельты).
        // PRO_WORKMAX_RATIO: delt_front 0.50, delt_mid 0.45, delt_rear 0.35 →
        // относительно delt_front: головной коэффициент 1.0 / 0.9 / 0.7.
        // P5: дифференцируем RIR — жим тяж (базовый RIR), махи/задняя дельта памп (RIR+1).
        for (const d of exDatas) {
          let headRatio = 1.0,
            headRirDelta = 0;
          if (isPress(d) && !isLateral(d) && !isRear(d)) {
            headRatio = 1.0;
            headRirDelta = 0;
          } else if (isLateral(d) && !isPress(d) && !isRear(d)) {
            headRatio = 0.9;
            headRirDelta = 1;
          } else if (isRear(d) && !isPress(d) && !isLateral(d)) {
            headRatio = 0.7;
            headRirDelta = 1;
          }
          (d as any)._effWeight = Math.round(weight * headRatio * 10) / 10;
          (d as any)._deltRir = Math.min(5, rir + headRirDelta);
        }
      }
    }

    // P9: MULTI-ANGLE diversity — гарантированное покрытие разных углов/паттернов.
    // Для каждой мышцы — 3-4 разных угла/паттерна, не просто "compound + isolation".
    // Это устраняет "3 жима лёжа подряд" и обеспечивает полноценное развитие.
    // ANGLE_CLASSES импортирован из bb-exercise-selection.engine.ts (единственный источник истины).
    if (exerciseCount >= 2 && pool.length >= 2 && muscle !== 'shoulders') {
      const classes = ANGLE_CLASSES[muscle];
      if (classes && classes.length > 0) {
        const diverse: any[] = [];
        const usedIds = new Set<string>();
        const usedClassIdx = new Set<number>();
        // Строгий A/B: кандидаты/углы с избегаемым паттерном пропускаем
        // (только при явном avoid; без него — legacy 1-в-1).
        const p9Avoid: string[] = abAvoidPatterns || [];
        const p9Pat = (e: any): string => {
          try {
            return derivePattern(e);
          } catch {
            return 'unknown';
          }
        };
        const p9Fresh = (list: any[]): any[] => {
          if (!p9Avoid.length) return list;
          const fresh = list.filter((e) => {
            const p = p9Pat(e);
            return p === 'unknown' || !p9Avoid.includes(p);
          });
          return fresh.length > 0 ? fresh : [];
        };
        // Берём по 1 упражнению из каждого угла, пока не наберём exerciseCount.
        // Сортировка внутри угла: compound barbell → dumbbell → machine → cable → one-arm.
        // Первое упражнение мышцы = самое тяжёлое (максимальное механическое натяжение).
        for (let ci = 0; ci < classes.length; ci++) {
          const ac = classes[ci];
          if (diverse.length >= exerciseCount) break;
          let candidates = pool.filter(
            (e) =>
              ac.match(e) &&
              !usedIds.has(e.id) &&
              (relaxBackRotation && muscle === 'back' ? true : !rotationNamesSet.has(e.name)),
          );
          // _score BB-приоритет ВСЕГДА (hack +15 > barbell -10, incline +15 > flat -10)
          // FIX-B4: lengthenedBonus — +10 для упражнений в растянутой позиции
          // (Schoenfeld 2022, Maeo 2023: lengthened-position → больше гипертрофии).
          candidates = candidates.sort((a, b) => {
            const sa = (a as any)._score ?? 0;
            const sb = (b as any)._score ?? 0;
            const la = lengthenedBonusForExercise(a, trainingFocus);
            const lb = lengthenedBonusForExercise(b, trainingFocus);
            const saTotal = sa + la;
            const sbTotal = sb + lb;
            if (saTotal !== sbTotal) return sbTotal - saTotal;
            const rankDiff = strengthRank(a) - strengthRank(b);
            if (rankDiff !== 0) return rankDiff;
            // tie-break by coaching tier: canonical (barbell bench) before acceptable (reverse-grip bench)
            // so a niche/advanced lift doesn't lead a day over the canonical compound at the same load.
            const tierDiff = bbExerciseTier(a) - bbExerciseTier(b);
            if (tierDiff !== 0) return tierDiff;
            const weakDiff = weakExerciseBonus(b.name || '', weakPoints) - weakExerciseBonus(a.name || '', weakPoints);
            return weakDiff;
          });
          // Строгий A/B: весь угол избегаемый — класс пропускаем целиком.
          candidates = p9Fresh(candidates);
          if (candidates.length > 0) {
            // Для первого упражнения (ci=0) — всегда брать самое тяжёлое (rank 1-2).
            // Для последующих — offset для вариативности между неделями.
            const offset = ci === 0 ? 0 : (selWeek * 31 + dayInRotation * 17 + ci * 7) % Math.max(1, candidates.length);
            const pick = candidates[offset];
            diverse.push(pick);
            usedIds.add(pick.id);
            usedClassIdx.add(ci);
            sessionSelectedIds.push(pick.id);
            sessionSelectedNames.push(pick.name);
          }
        }
        // Fallback: если класс пуст (все исключены ротацией) — взять из класса без фильтра ротации
        for (let ci = 0; ci < classes.length; ci++) {
          const ac = classes[ci];
          if (diverse.length >= exerciseCount) break;
          if (usedClassIdx.has(ci)) continue;
          let candidates = pool.filter((e) => ac.match(e) && !usedIds.has(e.id));
          candidates = candidates.sort((a, b) => {
            const sa = (a as any)._score ?? 0;
            const sb = (b as any)._score ?? 0;
            if (sa !== sb) return sb - sa;
            const rankDiff = strengthRank(a) - strengthRank(b);
            if (rankDiff !== 0) return rankDiff;
            const tierDiff = bbExerciseTier(a) - bbExerciseTier(b);
            if (tierDiff !== 0) return tierDiff;
            return weakExerciseBonus(b.name || '', weakPoints) - weakExerciseBonus(a.name || '', weakPoints);
          });
          // Строгий A/B: весь угол избегаемый — класс пропускаем целиком.
          candidates = p9Fresh(candidates);
          if (candidates.length > 0) {
            const offset =
              ci === 0 ? 0 : (selWeek * 31 + dayInRotation * 17 + ci * 7 + 3) % Math.max(1, candidates.length);
            const pick = candidates[offset];
            diverse.push(pick);
            usedIds.add(pick.id);
            usedClassIdx.add(ci);
            sessionSelectedIds.push(pick.id);
            sessionSelectedNames.push(pick.name);
          }
        }
        // Добрать из остатка пула, если не набрали — только из неиспользованных углов (не дублируем паттерн)
        for (const e of pool) {
          if (diverse.length >= exerciseCount) break;
          if (usedIds.has(e.id) || sessionSelectedIds.includes(e.id)) continue;
          const clsIdx = classes.findIndex((c) => c.match(e));
          if (clsIdx >= 0 && usedClassIdx.has(clsIdx)) continue;
          // Строгий A/B: избегаемый паттерн не добираем.
          if (p9Avoid.length > 0) {
            const p = p9Pat(e);
            if (p !== 'unknown' && p9Avoid.includes(p)) continue;
          }
          // Аудит Sep 2026 (Kassiano 2024 / NSCA Hodge): rehab-tier упражнения
          // (band/bodyweight, fatigueCost ≤2, beginner — clamshell, fire hydrant)
          // не занимают рабочие слоты тяж-дня — только памп/warmup роль.
          // Иначе женский glute-тяж-день собирался из «Раскладушки» и «Гидранта».
          if (
            String(character) === 'тяж' &&
            Number((e as any).fatigueCost ?? 5) <= 2 &&
            String((e as any).difficulty || 'beginner') === 'beginner' &&
            ['band', 'bodyweight'].includes(String(e.equipment || ''))
          )
            continue;
          diverse.push(e);
          usedIds.add(e.id);
          if (clsIdx >= 0) usedClassIdx.add(clsIdx);
          sessionSelectedIds.push(e.id);
          sessionSelectedNames.push(e.name);
        }
        if (diverse.length >= Math.min(2, exerciseCount)) {
          exDatas = diverse.slice(0, exerciseCount);
        }
        // Lead-muscle compound does not rotate: the day's main lift (RDL / close-grip bench /
        // OHP / squat) opens the session even if it was used in a prior session this week —
        // main lifts repeat; variety is for accessories. Stops an isolation (leg curl / french
        // press) leading an alternate hamstrings / arms day after rotation exhausts the compound.
        if (muscle === leadMuscle && exDatas.length > 0 && (exDatas[0] as any).type !== 'compound') {
          const ciComp = exDatas.findIndex((d: any) => (d as any).type === 'compound');
          if (ciComp > 0) {
            const [c] = exDatas.splice(ciComp, 1);
            exDatas.unshift(c);
          } else {
            const comp = pool.find(
              (d: any) =>
                (d as any).type === 'compound' &&
                !usedIds.has((d as any).id) &&
                !sessionSelectedIds.includes((d as any).id),
            );
            if (comp) {
              exDatas[0] = comp;
              usedIds.add(comp.id);
              sessionSelectedIds.push(comp.id);
              sessionSelectedNames.push(comp.name);
            }
          }
        }
      }
    }

    // Новичок/изоляция-лид: если ведущая крупная мышца получила только
    // изоляцию (например, Butterfly/кикбэк) — ставим реальный компаунд из пула
    // на её место. Объём/сеты не меняются, меняется только движение-лид.
    // Pre-exhaust и «активационные» методики намеренно начинают с изоляции —
    // их не трогаем.
    if (
      role === 'primary' &&
      exDatas.length > 0 &&
      methodology !== 'pre_exhaust' &&
      methodology !== 'mountain_dog' &&
      methodology !== 'fst7' &&
      ['chest', 'back', 'quads', 'hamstrings', 'glutes', 'shoulders', 'triceps'].includes(muscle)
    ) {
      const isComp = (e: any) => e?.type === 'compound' || e?.exerciseType === 'compound';
      if (!exDatas.some(isComp)) {
        const comp = pool.find(
          (e: any) => isComp(e) && !exDatas.some((d) => d?.id === e.id) && !sessionSelectedIds.includes(e.id),
        );
        if (comp) {
          exDatas[0] = comp;
          sessionSelectedIds.push(comp.id);
          sessionSelectedNames.push(comp.name);
          // Freshness-guard недели: новый лид не должен повторно выбраться
          // в другой сессии той же недели под старым именем изоляции.
          weekLocalUsed.get(muscle)?.add(comp.name);
        }
      }
    }

    // Back high-volume composition: если rotation/selector оставили слишком
    // мало движений, добираем только неповторяющиеся функциональные классы.
    if (muscle === 'back' && level === 'enhanced' && (trainingYears ?? 0) >= 3) {
      const targetExercises = Math.min((trainingYears ?? 0) >= 6 ? 7 : 6, exerciseCount);
      const used = new Set(exDatas.map((e) => e.id));
      for (const ac of ANGLE_CLASSES.back) {
        if (exDatas.length >= targetExercises) break;
        const candidate = [...pool, ...EXERCISE_CATALOG].find((e) => {
          if (used.has(e.id) || trueMuscleOf(e) !== 'back' || isBBJunk(e) || !ac.match(e)) return false;
          if (excludeIds.includes(e.id) || excludeIds.includes(e.name)) return false;
          if (!equipmentAllows(equipmentList, (e as any).equipment)) return false;
          if (avoidAxialLoad && isAxialLoadExercise(e as any)) return false;
          if (mobilityRestrictions && isMobilityRestricted(e, mobilityRestrictions)) return false;
          if (/подтяг|pull.?up|chin.?up/i.test(e.name || '')) {
            const cap = bodyweightCapability;
            const canPull =
              cap &&
              ((cap.pullUpsStrict ?? 0) >= 5 ||
                (cap.chinUpsStrict ?? 0) >= 5 ||
                (cap.weightedPullUpLoad ?? 0) > 0 ||
                (cap.assistedPullUpLoad ?? 0) > 0);
            if (!canPull) return false;
          }
          return true;
        });
        if (!candidate) continue;
        exDatas.push(candidate);
        used.add(candidate.id);
      }
    }

    // Per-exercise weight modifier. Evidence-based:
    //  - bodyweight (без доп. веса): 0 кг (не умножаем на workMax группы)
    //  - изоляция относительно базового workMax группы (Audit 2026-11 W-1):
    //    разводки/кроссовер 0.32×, махи дельт 0.20×, пуловер 0.38×, разгиб/сгиб ног 0.45×,
    //    кикбэки/отведения 0.30×, шраги 0.75× (бицепс/трицепс/икры/предплечья уже имеют свой workMax)
    //  - односторонняя работа: ×0.55
    //  - наклон 30°: -5%, Смит 90%, машина 85%, гантели/блок 80%
    function weightModFor(exName: string, exData?: any, muscle?: string): number {
      const n = (exName || '').toLowerCase();
      const rawEq = String(exData?.equipment || '').toLowerCase();
      if (rawEq === 'bodyweight' && !/отягощ|вес|belt|weighted|блин/i.test(n)) {
        return 0;
      }
      const exTypeStr = String(exData?.exerciseType || exData?.type || '').toLowerCase();
      const mNorm = collapseKey(muscle || exData?.group || '');
      let mult = 1.0;
      const isArmOrSmall = ['biceps', 'triceps', 'forearms', 'calves', 'abs'].includes(mNorm);
      if (!isArmOrSmall) {
        if (/развод|сведен|кроссов|butterfly|пек.?дек|\bfly\b/.test(n)) mult = 0.32;
        else if (
          /мах|подъ[её]м.*гантел.*сторон|подъ[её]м.*перед собой|обратн.*развед|задн.*дельт|face.?pull|lateral|rear.*delt/.test(
            n,
          )
        )
          mult = 0.2;
        else if (/пуловер|pullover/.test(n)) mult = 0.38;
        else if (/разгибан.*ног|сгибан.*ног|leg.?ext|leg.?curl|гиперэкст/.test(n)) mult = 0.45;
        else if (/кикбэк|kickback|отведен.*бедр|сведен.*бедр|abduct|adduct/.test(n)) mult = 0.3;
        else if (/шраг|shrug/.test(n)) mult = 0.75;
      }
      if (mult === 1.0) {
        if (n.includes('гантел') || n.includes('dumbbell')) mult = 0.8;
        else if (n.includes('наклон') || n.includes('incline')) mult = 0.95;
        else if (n.includes('смит') || n.includes('smith')) mult = 0.9;
        else if (n.includes('трен') || n.includes('машин') || n.includes('machine')) mult = 0.85;
        else if (n.includes('блок') || n.includes('кабель') || n.includes('cable') || n.includes('кроссов')) mult = 0.8;
        else if (exTypeStr === 'isolation' && isArmOrSmall && (n.includes('гантел') || n.includes('блок'))) mult = 0.8;
      }
      if (/одной рук|одной ног|single.?arm|single.?leg|unilateral|болгар|выпад|b-stance/.test(n)) {
        mult = Math.round(mult * 0.55 * 100) / 100;
      }
      return mult;
    }
    for (const d of exDatas) (d as any)._weightMod = weightModFor((d as any).name || '', d, (d as any).group);

    // P0-1 (audit 2026-07): _pumpOverride УБРАН — механическое натяжение (Schoenfeld 2010/2017,
    // последний тяж-сет — главный драйвер гипертрофии). Памп добирается отдельной изоляцией
    // через A1 pump-finisher / fix K (L1501-1558, L1943-2000), а не ЗАМЕНЯЕТ тяж.

    // P1 + BUG-B7: DUP-волна повторений внутри фазы (недельная вариация).
    // Ранние недели фазы → больше повторений (метаболический стресс),
    // поздние → меньше (механическое натяжение). Аналог getDupReps в phase-periodization.
    // BUG-B7: в deload reps должны РАСТИ (recovery), а не падать.
    //   Раньше: offset = -floor((phaseWeek-1)×1.5) → всегда отрицательный →
    //   deload wk4 = 12-4 = 8 (вместо 16-20 recovery-повторов).
    // Теперь: deload → +offset (растём к концу deload-недели = восстановление),
    //          accumulation/intensification/peaking → -offset (механическое натяжение растёт).
    const phaseEquip = PHASE_EQUIPMENT_PREF[phase] || ['barbell', 'dumbbell', 'machine', 'cable'];

    // Жёсткие группы замены (требование пользователя): каждая группа мышцы,
    // доступная в пуле, обязана быть представлена в сессии primary-мышцы
    // (ротация — внутри группы; замена без изменения числа упражнений).
    // Специализация: покрытие только для целевых мышц недели (не-цели держат MEV).
    const isSpecTarget = specialization
      ? isWeak(muscle, weakPoints) || (focusGroup ? collapseKey(focusGroup) === muscle : false)
      : true;
    if (isSpecTarget && !skipStrictCoverage) {
      // P2-5 (аудит 2026-11): передаём фазу — она участвует в SFR-тай-брейке группы.
      ensureStrictGroupCoverage(exDatas, pool, muscle, exerciseCount, sessionSelectedIds, sessionSelectedNames, {
        isPrimary: role === 'primary',
        rotationMode,
        avoidPatterns: abAvoidPatterns,
        phase,
      });
    }

    const expectedFatigue = exerciseCount * (sets / exerciseCount) * ((exDatas[0] as any)?.fatigueCost || 5);
    totalExpectedFatigue += expectedFatigue;
    plans.push({
      muscle,
      resolved,
      role,
      sets,
      exerciseCount,
      rir,
      reps,
      weight,
      pool,
      exDatas,
      selType,
      rationaleMap,
      phaseEquip,
    });
  }

  // FB: финальная проверка — заблокированные мышцы НЕ должны быть primary.
  // Если по какой-то причине role='primary' для заблокированной мышцы — понизить до accessory.
  if (sched.sessionTag === 'FullBody') {
    const fbSchedule = [
      ['chest', 'back'],
      ['quads', 'hamstrings'],
      ['shoulders', 'arms'],
    ];
    const fbPrimary = fbSchedule[(dayInRotation - 1) % fbSchedule.length];
    for (const pl of plans) {
      if (!fbPrimary.includes(pl.muscle) && pl.role === 'primary') {
        pl.role = 'accessory';
      }
    }
  }

  // Apply substitution for graded injuries: replace exercises and adjust loads
  for (const pl of plans) {
    const phaseCfg = resolveBBPhaseConfig(phase, trainingFocus);
    const isGraded = gradedInjuries.some((inj) => collapseKey(inj.muscle) === pl.muscle);
    const injuryFactor = gradedInjuries.find((inj) => collapseKey(inj.muscle) === pl.muscle);
    if (isGraded && injuryFactor) {
      const postInjuryVolPct = getInjuryVolumeFactor(injuryFactor, today || todayStr());
      const postInjuryWtPct = injuryFactor.weightPct ?? 1.0;
      const newExDatas: any[] = [];
      for (const exData of pl.exDatas) {
        // BUG-FIX (щадящий режим): для ГРАДИРОВАННОЙ травмы (exclude=false) мышца
        // должна ОСТАВАТЬСЯ в плане — заменяем на безопасную альтернативу ТОЙ ЖЕ
        // группы (findGentleSubstitutions), а НЕ на упражнение другой мышцы.
        // findSubstitutions здесь использовался ошибочно: он уводит упражнения
        // травмированной группы на ДРУГИЕ мышцы (полное исключение), поэтому
        // травмированная мышца не получала работу вообще.
        const subs = findGentleSubstitutions((exData as any).name || exData.id, pl.muscle);
        if (subs.length > 0) {
          // Самая мягкая замена (min volumePct) — гарантированное снижение нагрузки
          const sortedSubs = [...subs].sort((a, b) => (a.volumePct || 1) - (b.volumePct || 1));
          const sub = sortedSubs[0];
          const subEx = sub.exercise;
          // Keep most plan data, overwrite weight/sets/reps
          newExDatas.push({
            ...(subEx as any),
            substitutionWeightPct: sub.weightPct * postInjuryWtPct,
            substitutionVolumePct: sub.volumePct * postInjuryVolPct,
            repsCap: injuryFactor.repsCap ?? (sub as any).repsCap ?? (exData as any).repsCap,
            originalName: (exData as any).name,
            substitutionReason: sub.reason,
            substituted: sub.exercise.name !== ((exData as any).name || exData.id),
          });
        } else {
          newExDatas.push({
            ...(exData as any),
            substitutionWeightPct: postInjuryWtPct,
            substitutionVolumePct: postInjuryVolPct,
            repsCap: injuryFactor.repsCap ?? (exData as any).repsCap,
          });
        }
      }
      // Ограничиваем пул замен исходным числом упражнений (exerciseCount),
      // иначе изолированная мышца при травме раздувается до 2-3 упражнений
      // (findSubstitutions возвращает до 3 кандидатов) — объём РАСТЁТ вместо снижения.
      // Кроме того, снижаем число упражнений на травмированной группе на 1
      // (реальная разгрузка, а не только вес/объём каждого упражнения).
      const injuredExCount = Math.max(1, pl.exerciseCount - 1);
      pl.exDatas = newExDatas.slice(0, injuredExCount);
    }
  }

  // Process each muscle with proportional budget.
  // P0-1: резервируем бюджет для arms (biceps/triceps) ДО того, как chest/back его потратят.
  // Раньше: chest/back забирали весь fatigue budget → biceps/triceps получали 0 упражнений.
  const armPlans = plans.filter((p) => ARM_MUSCLES_SET.has(p.muscle));
  // Indirect arm overlap: жимы дают трицепсу ~0.5 effective sets на каждый сет,
  // тяги дают бицепсу ~0.5. Это должно снижать прямой объём рук, а не
  // добавляться поверх.
  let indirectBiceps = 0;
  let indirectTriceps = 0;
  for (const pl of plans) {
    if (ARM_MUSCLES_SET.has(pl.muscle)) continue;
    const n = (pl.exDatas[0]?.name || '').toLowerCase();
    const totalSets = pl.sets || 0;
    if (/жим|bench|press|dip|отжим.*брус|жим.*узк|close.?grip/i.test(n) && !/ног|leg|сгибан|curl/i.test(n)) {
      indirectTriceps += totalSets * 0.45;
    }
    if (/подтяг|pull.?up|chin|тяга|row|пуллдаун|верхн.*блок|lat.?pull/i.test(n) && !/лиц|face/i.test(n)) {
      indirectBiceps += totalSets * 0.4;
    }
  }
  // Базовый резерв для рук снижается пропорционально косвенной нагрузке.
  // Если косвенный объём уже покрывает 50% target — прямой объём сокращается.
  const armReserveBudget = armPlans.length * 6 * 5; // 6 sets (2 ex × 3 sets) × fatigueCost 5 per arm muscle
  let availableBudget = dayFatigueBudget;
  if (armPlans.length > 0 && availableBudget > armReserveBudget) {
    availableBudget -= armReserveBudget; // резервируем для arms
  }
  let armAllocatedBudget = 0;
  // Packing-v2: метка факта заливки (для штампа плана и честной выдачи UI).
  let packingUsedHere = false;
  for (const pl of plans) {
    const phaseCfg = resolveBBPhaseConfig(phase, trainingFocus);
    const [adjMin, adjMax] = phaseCfg.repRange;
    const isAcc = pl.role === 'accessory';
    const repMin = isAcc ? adjMin + 2 : adjMin;
    const repMax = isAcc ? adjMax + 5 : adjMax;
    const isArmMuscle = ARM_MUSCLES_SET.has(pl.muscle);
    // Indirect overlap reduction: если жимы/тяги уже дали существенный
    // косвенный объём, прямой объём рук снижается, а не добавляется поверх.
    const indirectOverlap = pl.muscle === 'biceps' ? indirectBiceps : pl.muscle === 'triceps' ? indirectTriceps : 0;
    const indirectReduction = indirectOverlap > 8 ? 0.5 : indirectOverlap > 4 ? 0.75 : 1.0;
    // P0-1: для arms — используем зарезервированный бюджет напрямую (не пропорционально totalExpectedFatigue).
    // Раньше: muscleBudget = floor(15 × 1 × 3 × 5 / 130) = 1 (chest/back размывают резерв).
    // Теперь: arms получают гарантированный budget = armReserve / armPlans.length.
    const armBudgetPerMuscle = armPlans.length > 0 ? armReserveBudget / armPlans.length : 0;
    const budgetSource = isArmMuscle ? armBudgetPerMuscle * indirectReduction : availableBudget;
    const muscleBudget = isArmMuscle
      ? Math.max(armBudgetPerMuscle, 15) // минимум 3 сета × 5 fatigue
      : totalExpectedFatigue > 0
        ? Math.floor(
            (budgetSource *
              pl.exerciseCount *
              Math.max(1, Math.round(pl.sets / pl.exerciseCount)) *
              ((pl.exDatas[0] as any)?.fatigueCost || 5)) /
              totalExpectedFatigue,
          )
        : Math.floor(budgetSource / Math.max(1, plans.length));
    // Solo-дни (1-2 мышцы): 90% бюджета; multi-дни: 60% (70% на PED — больше recovery).
    const highVolumeBack = pl.muscle === 'back' && level === 'enhanced' && (trainingYears ?? 0) >= 3;
    // Natural advanced: спина в Upper-днях не должна быть остатком после груди.
    const balancedBack = pl.muscle === 'back' && level === 'advanced';
    const highVolumeLegs =
      ['quads', 'hamstrings', 'glutes'].includes(pl.muscle) && level === 'enhanced' && (trainingYears ?? 0) >= 3;
    const highVolumeTorso =
      ['chest', 'shoulders'].includes(pl.muscle) && level === 'enhanced' && (trainingYears ?? 0) >= 3;
    const highVolumeArms =
      ['biceps', 'triceps'].includes(pl.muscle) && level === 'enhanced' && (trainingYears ?? 0) >= 3;
    const budgetCapPct = plans.length <= 2 ? 0.9 : pedAdapt && pedAdapt.combinedRecoveryMultiplier >= 1.3 ? 0.7 : 0.6;
    let remainingBudget = highVolumeBack
      ? Math.max(muscleBudget, pl.sets * 6)
      : balancedBack
        ? Math.max(muscleBudget, pl.sets * 6)
        : highVolumeLegs
          ? // Независимый budget floor: quads не может забрать весь котёл,
            // оставив hamstrings/glutes с одним упражнением.
            Math.max(muscleBudget, (trainingYears ?? 0) >= 6 ? 120 : 90)
          : highVolumeTorso
            ? Math.max(muscleBudget, pl.sets * 6)
            : highVolumeArms
              ? Math.max(muscleBudget, 30) // минимум 6 сетов × 5 fatigue
              : Math.max(1, Math.min(muscleBudget, Math.floor(budgetSource * (isArmMuscle ? 1.0 : budgetCapPct))));
    // High-volume legs: fatigue budget не должен резать ноги до остатка.
    // Минимум — целевые сеты × fatigueCost, а не пропорция от общего бюджета.
    if (highVolumeLegs && remainingBudget < pl.sets * 5) {
      remainingBudget = pl.sets * 5;
    }
    // Гарантированный минимум для arms/shoulders — на PED нужно минимум 3-4 сета
    // даже если бюджет мал (chest забирал большую часть). Без этого triceps получает 1 сет.
    // minBudget = fatigueCost(5) × minSets(3-4) × minExercises(2) = 30-40
    const isArmOrShoulder = ['triceps', 'biceps', 'shoulders', 'forearms'].includes(pl.muscle);
    const minSetsArms = isArmOrShoulder && pedAdapt && pedAdapt.combinedMrvMultiplier >= 1.3 ? 4 : 3;
    const minExercisesArms = isArmOrShoulder && pedAdapt && pedAdapt.combinedMrvMultiplier >= 1.3 ? 2 : 1;
    const minBudgetForArms = isArmOrShoulder
      ? minSetsArms * minExercisesArms * ((pl.exDatas[0] as any)?.fatigueCost || 5)
      : 0;
    if (isArmOrShoulder && remainingBudget < minBudgetForArms) {
      remainingBudget = minBudgetForArms;
    }
    // Packing-v2 (opt-in): заливка до индивидуальных капов вместо ровного
    // дележа (мышцы — PACKING_MUSCLES). Скипы (legacy): weak/focus/spec-цель,
    // градированные замены (vPct), не-accumulation/intensification.
    // Объём инвариантен: сумма розданных сетов = pl.sets ровно.
    // Spec-цель (weak/focus — специализация их и покрывает): объёмную
    // гарантию цели не перекраиваем, скип в legacy.
    const packingSpecTarget = isWeak(pl.muscle, weakPoints) || !!(focusGroup && collapseKey(focusGroup) === pl.muscle);
    const packingEligible =
      packingV2 === true &&
      (phase === 'accumulation' || phase === 'intensification') &&
      PACKING_MUSCLES.includes(pl.muscle) &&
      !packingSpecTarget &&
      !pl.exDatas.some((d) => ((d as any).substitutionVolumePct ?? 1) !== 1) &&
      !pl.exDatas.some((d) => (d as any).warmupActivator);
    let packedSets: number[] | null = null;
  const packCaps = packingEligible && pl.exDatas.length > 0 ? pl.exDatas.map((d) => packingCapFor(d as any, pl.muscle)) : [];
  if (packingEligible && pl.exDatas.length > 0) {
      // Аудит 2026-09 (реализм сессии): бюджет мышцы уменьшился (per-muscle
      // session cap), поэтому минимум 3 сета/упражнение у enhanced мог делать
      // заливку невозможной (3×N > объём). Минимум адаптивный: не выше, чем
      // реально доступно на упражнение (пол 2 сета).
      const exMinPackBase = level === 'enhanced' && (trainingYears ?? 0) >= 3 ? 3 : 2;
      const exMinPack = Math.min(exMinPackBase, Math.max(2, Math.floor(pl.sets / pl.exDatas.length)));
      const evenShare = Math.round(pl.sets / pl.exDatas.length);
      packedSets = distributePackingSets(
        pl.sets,
        pl.exDatas.map(() => exMinPack),
        packCaps.map((c) => c.cap),
        packCaps.map((c) => c.noPack),
        evenShare,
      );
      if (packedSets) packingUsedHere = true;
      // Фаза сброса (план v2): убрать хвостовые упражнения, перелив их сеты
      // в терпеливые головы в пределах капов. Объём инвариантен; guards —
      // лид, locked, mandated (PPL-мандаты груди: финализатор докинул бы их
      // обратно с 4 сетами), sole-паттерн, sole-strict-группа.
      // Только спина/грудь: у ног любое изменение формы флиппует MEV-фидеры
      // через косвенный микс (quads +3, hams +1 слот, glutes +4 — всё докидки
      // гарантий, доказано дампами), поэтому ноги вне PACKING_MUSCLES.
      // P0-2.7: этот проход existed, чтобы «перелить» сеты из хвостовых
      // упражнений в якорные. После перехода на рецепт по роли (5/4) сваливать
      // нечего, а сам проход УДАЛЯЛ упражнения — то есть ломал правило
      // «6-8 упражнений на мышцу». Отключён осознанно; пирамида весов
      // (backoffWeights) и per-exercise капы продолжают работать.
      const PACKING_DROPS_ENABLED = false;
      if (PACKING_DROPS_ENABLED && packedSets) {
        const dropItems = pl.exDatas.map((d) => ({
          pattern: packingPatternOf(d as any),
          strictKeys: strictKeysFor(d as any, pl.muscle),
        }));
        const dropMandated = pl.exDatas.map((d) => {
          if (!isPPL) return false;
          const nm = String((d as any).name || '');
          if (pl.muscle === 'chest')
            return /наклон|incline|жим.*(лёжа|лежа|гориз)|bench.*press|развод|fly|crossover|кроссов|сведен|пек.?дек|бабоч/i.test(
              nm,
            );
          if (pl.muscle === 'hamstrings') return /колодец|колодце|well.?squat|гакк.*бицепс|hack.*ham/i.test(nm);
          return false;
        });
        const dropped = planPackingDrops(
          packedSets,
          packCaps.map((c) => c.cap),
          packCaps.map((c) => c.noPack),
          dropItems,
          2,
          dropMandated,
        );
        if (dropped) {
          pl.exDatas = pl.exDatas.filter((_, i) => dropped.keep[i]);
          packedSets = dropped.sets.filter((_, i) => dropped.keep[i]);
          pl.exerciseCount = pl.exDatas.length;
        }
      }
    }
    // Распределение сетов мышцы по упражнениям (аудит 2026-09): по принципу
    // владельца — якорное (compound-first) получает больше подходов, дальше
    // 3-4, и СУММА РОВНО равна рецепту. Раньше было ровное деление
    // pl.sets/exDatas.length с округлением: 30 сетов по 7 упражнениям давало
    // 4×7=28, а по 6 — 5×6=30, но с полом 3 и setCap сумма уезжала ещё
    // сильнее ( спина сдавала 24 из рецепта 60). Точный итог даёт
    // distributeSetsByRole: 30 по 7 → 5,5,4,4,4,4,4.
    const hitMode = methodology === 'hit_heavy_duty' && phase !== 'deload';
    const smhMode = methodology === 'smh_lengthened' && phase !== 'deload';
    const roleCaps = pl.exDatas.map(() => (hitMode ? 2 : perExerciseCap(level, pl.muscle, trainingYears, onCourse)));
    const exMin = hitMode ? 1 : level === 'enhanced' && (trainingYears ?? 0) >= 3 ? 3 : 2;
    const roleDist =
      packedSets && packedSets.length === pl.exDatas.length && !hitMode
        ? packedSets.map((v, idx) => Math.max(Math.min(exMin, packCaps[idx]?.cap ?? exMin), Math.min(packCaps[idx]?.cap ?? 99, v)))
        : distributeSetsByRole(pl.sets, pl.exDatas.length, roleCaps).map((v) => Math.max(exMin, v));
    for (let ei = 0; ei < pl.exDatas.length; ei++) {
      const exData = pl.exDatas[ei];
      const wPct = (exData as any).substitutionWeightPct ?? 1.0;
      const vPct = (exData as any).substitutionVolumePct ?? 1.0;
      const isSubstituted = (exData as any).substituted === true;
      const repsCap = (exData as any).repsCap ?? 20;
      const setCapBase = hitMode ? 2 : perExerciseCap(level, pl.muscle, trainingYears, onCourse);
      const setCap =
        packingV2 && packedSets && packedSets.length === pl.exDatas.length && !hitMode
          ? Math.max(setCapBase, roleDist[ei] || 0)
          : setCapBase;
      // vPct (замена с потерей объёма) применяем к ПОЛУЧЕННОМУ числу, потом
      // добираем остаток до рецепта — сумма по мышце не должна «теряться».
      const exSetsRaw = Math.max(exMin, Math.round(roleDist[ei] * vPct));
      // Packing-v2 теперь влияет только на ПИРАМИДУ ВЕСОВ (backoffWeights), но
      // НЕ на число сетов. Число сетов — это рецепт пользователя: якорное
      // упражнение получает больше подходов (тяга верхнего блока 5 и дальше),
      // сумма по мышце равна pl.sets РОВНО. Раньше packing «валил» остаток в
      // якорное упражнение (3+3+3+3+3+3+8 вместо 5+5+4+4+4+4+4), и недельный
      // рецепт спины 60 был недостижим в принципе.
      const exType = String((exData as any).exerciseType || (exData as any).type || 'compound').toLowerCase();
      const exIsIso = exType === 'isolation';
      const exIsComp = !exIsIso && exType === 'compound';
      const myoMatchMode = methodology === 'myo_rep_match' && phase !== 'deload' && exIsIso;
      const exSetsBase = Math.min(setCap, Math.max(exMin, exSetsRaw));
      const exSets = myoMatchMode ? Math.min(3, Math.max(2, exSetsBase)) : exSetsBase;
      const exRole: 'primary' | 'accessory' = pl.role;
      const exChar: DayCharacter =
        exIsIso && pl.resolved === 'тяж' && pl.role === 'primary' ? 'памп' : (pl.resolved as DayCharacter);
      let exRepMin = repMin;
      let exRepMax = repMax;
      if (exIsIso && (pl.role === 'primary' || exRepMin < 8)) {
        exRepMin = Math.max(8, exRepMin + 3);
        exRepMax = Math.min(20, Math.max(exRepMin + 3, exRepMax + 4));
      }
      if (myoMatchMode) {
        exRepMin = Math.max(12, exRepMin);
        exRepMax = Math.max(15, exRepMax);
      }
      const exRirRaw = isSubstituted ? Math.min(pl.rir + 1, 4) : ((exData as any)._deltRir ?? pl.rir);
      const exRirBase = exIsIso && exRirRaw < 1 ? 1 : level === 'beginner' ? Math.max(2, exRirRaw) : exRirRaw;
      const exRir = hitMode ? Math.min(1, exRirBase) : exRirBase;
      const costPerSet = (exData as any)?.fatigueCost || 5;
      const cost = costPerSet * exSets;
      const exName = (exData as any)?.name || (exData as any)?.id || '';
      const tempoOverride = tempoFor(exChar, undefined, phase, exName, { tempoProfile, eccentricMult });
      const tempoStr =
        methodology === 'hyperemia' && exRole === 'accessory' && exIsIso
          ? '2-0-1-0'
          : smhMode && (!tempoProfile || tempoProfile === 'auto')
            ? '3-1-1-0'
            : tempoOverride.notation;
      const baseRest = phaseCfg.restBase;
      const restProgression = phase === 'deload' ? -30 : Math.max(0, (phaseWeek - 1) * 15);
      const restFloor =
        exRole === 'primary' && exIsComp ? (phase === 'peaking' ? 150 : phase === 'intensification' ? 120 : 90) : 45;
      const exRestBase =
        phase === 'deload'
          ? Math.min(180, baseRest + 30)
          : Math.max(restFloor, (exRole === 'accessory' ? Math.max(45, baseRest - 30) : baseRest) - restProgression);
      const exRestCore = Math.round(exRestBase * intensityRestMult);
      const exRestMeth = applyMethodologyRest(exRestCore, exRole, methodology);
      const exRest = hitMode && exRole === 'primary' ? Math.max(180, exRestMeth) : exRestMeth;

      let finalSets = exSets;
      if (remainingBudget < cost) {
        const reduced = Math.max(2, Math.floor(remainingBudget / costPerSet));
        finalSets = Math.min(exSets, reduced);
        remainingBudget -= costPerSet * finalSets;
      } else {
        remainingBudget -= cost;
      }

      const effMin = Math.min(exRepMin, repsCap);
      const effMax = Math.max(effMin, Math.min(exRepMax, repsCap));
      const dupReps: number[] = [];
      for (let k = 0; k < finalSets; k++) {
        let wave: number;
        if (k === 0) wave = effMin;
        else if (k === finalSets - 1) wave = effMax;
        else wave = k % 2 === 1 ? effMax : effMin;
        if (k >= 2 && finalSets >= 4 && phase !== 'deload') wave = Math.max(effMin, wave - 1);
        dupReps.push(Math.max(effMin, Math.min(wave, repsCap)));
      }
      const refRep = Math.max(1, effMin);
      const refPct = Math.max(0.1, weightForRepMax(refRep, 100, exRir, 1));
      const exWeight = (exData as any)._effWeight ?? pl.weight;
      const exWeightMod = (exData as any)._weightMod;
      const isZeroBodyweight = exWeightMod === 0;
      const rawBaseW = isZeroBodyweight ? 0 : Math.round(exWeight * wPct * (exWeightMod ?? 1) * 10) / 10;
      const wsPyramid = isZeroBodyweight
        ? dupReps.map(() => 0)
        : backoffWeights(rawBaseW, dupReps.length, !exIsIso, phase === 'deload', exChar);
      const workSets: BBSet[] = dupReps.map((reps, i) => {
        if (isZeroBodyweight) return { reps, rir: exRir, weight: 0, tempo: tempoStr, restSeconds: exRest };
        const repScale = weightForRepMax(reps, 100, exRir, 1) / refPct;
        const pyW = wsPyramid[i] ?? rawBaseW;
        const targetW = repScale < 1 ? Math.min(pyW, rawBaseW * repScale) : pyW * repScale;
        const scaledW = Math.max(2.5, Math.round(targetW * 10) / 10);
        return { reps, rir: exRir, weight: scaledW, tempo: tempoStr, restSeconds: exRest };
      });
      const exMuscle = pl.muscle;
      const exCommentRaw = buildExComment(
        pl.muscle,
        (exData as any).name || (exData as any).id,
        exRole,
        exChar,
        finalSets,
        effMin,
        workSets[0]?.weight ?? rawBaseW,
        exRir,
        weakPoints,
        focusGroup,
        phase as any,
        tempoStr,
        exRest,
        isSubstituted,
        (exData as any).id,
        trainingFocus,
        pl.rationaleMap.get((exData as any).name) || undefined,
      );
      const methExtraCue = hitMode
        ? 'HIT Heavy Duty: 1–2 рабочих сета близко к отказу после разминки'
        : smhMode
          ? 'SMH: пауза в растяжении + 2–3 укороченных полуповтора в конце'
          : myoMatchMode
            ? 'Myo-rep match: активация 12–15 + мини-сеты 15–20с'
            : '';
      const exComment = methExtraCue ? `${exCommentRaw} · ${methExtraCue}` : exCommentRaw;
      exercises.push({
        muscle: exMuscle,
        name: (exData as any).name || (exData as any).id,
        role: exRole,
        character: exChar,
        sets: finalSets,
        repsRange: [effMin, effMax] as [number, number],
        rir: exRir,
        workSets,
        exerciseName: (exData as any).name || (exData as any).id,
        exerciseType: exType,
        tempoSpec: tempoStr,
        restSeconds: exRest,
        comment: exComment,
        executionProfile: buildExerciseInstructions({
          exerciseId: (exData as any).id,
          exerciseName: (exData as any).name || (exData as any).id,
          muscle: pl.muscle,
          role: exRole,
          phase,
          trainingFocus,
          level,
          tempo: tempoStr,
          restSeconds: exRest,
          orderIndex: exercises.length,
          totalExercises: pl.exDatas.length,
        }),
        warmupSets: buildWarmup(workSets[0]?.weight ?? rawBaseW, exIsComp && exRole === 'primary', {
          isBarbell: isBarbellExerciseData(exData),
          secondCompoundSameMuscle: exercises.some(
            (prev) => prev.muscle === pl.muscle && prev.exerciseType === 'compound',
          ),
        }),
        rationale: pl.rationaleMap.get((exData as any).name) || '',
      });
    }
  }
  // ▓▓ Технически грамотный порядок упражнений (до обрезки по exCap) ▓▓
  // Базовые основной мышцы → базовые вторичных → изоляция (растяжка первой) → финиши.
  // BUG-B11: передаём sessionLeadMuscle (для FullBody — пустая строка, но orderSessionExercises
  // в этом случае fallback на первый primary+тяж exercise → корректно для FB day 2/3).
  const _ordered = orderSessionExercises(exercises, {
    sessionTag: sched.sessionTag,
    methodology,
    goal,
    primaryMuscle: sessionLeadMuscle || undefined,
    priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
    // O-1 (итерация B): слабая/фокус-мышца со своим compound — впереди изоляций
    // других мышц, но после мышцы дня.
    leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
    // O-2 (итерация D): full-body — «круги» по мышцам вместо группировки.
    // §6.3 (практика): плюс верх тела (Torso) — там те же 4+ мышцы в дне;
    // условие «есть что чередовать» проверяет shouldInterleave.
    interleave: shouldInterleave(sched.sessionTag, exercises),
    // O-4: аксиальная стоимость как тай-брейк — только в дни с осевыми движениями.
    axialAware: isLowerAxialDay,
  });
  exercises.length = 0;
  exercises.push(..._ordered);
  // После финальной сортировки обновляем порядок в тренерской инструкции.
  // Это точнее, чем порядок до orderSessionExercises: методика может переставить
  // primary/accessory, stretch-biased и priority-muscle упражнения.
  exercises.forEach((exercise, index) => {
    const orderText =
      exercise.role === 'primary'
        ? index === 0
          ? 'первое основное упражнение дня'
          : `основное упражнение №${index + 1} в дне`
        : `упражнение №${index + 1} в дне, после базовых движений`;
    if (exercise.comment) exercise.comment = exercise.comment.replace(/Порядок: [^.]+/, `Порядок: ${orderText}`);
    if (exercise.executionProfile) exercise.executionProfile.order = orderText;
  });

  // Кап упражнений в сессии: просто берём первые exCap из уже отсортированного массива.
  // Сортировка выше уже гарантирует: primary → accessory, мышца дня → остальные.
  // P0-1: exCap зависит от числа мышц в дне — 5 мышц по 2 упражнения = 10 минимум.
  // Раньше exCap=8 → biceps/triceps отрезались в Upper днях (5 мышц).
  // Теперь: exCap = max(8, musclePlans.length × 2) — гарантия 2 упражнений на мышцу.
  const exCap = Math.max(8, Math.min(12, musclePlans.length * 2));
  if (exercises.length > exCap) {
    exercises.length = exCap;
  }
  // P0-1: arm guarantee перенесена в финальную пост-обработку (после всех обрезок/dedup).

  // ▓▓ A1: Pump-finisher слабых групп (структурная добивка метаболическим стрессом) ▓▓
  // Если в текущей сессии слабая группа уже представлена (но не primary этой сессии) —
  // добавить 1 памп-сет в конце (3×15-20 @ 50% workMax, RIR 4). Это не "множитель",
  // а структурная тренерская техника: добивание мышцы после основного объёма.
  // Skip если день-сессия уже близка к exCap (защита от перегрузки)
  let SESSION_USED = exercises.length;
  const SESSION_FINAL_CAP = Math.min(exCap, SESSION_USED + 2);
  if (weakPoints.length > 0 && SESSION_USED < SESSION_FINAL_CAP) {
    const sessionMusclesPush = new Set(exercises.map((e) => e.muscle));
    const tagPush = (sched.sessionTag || '').toLowerCase();
    const isLegsDay = tagPush === 'legs' || tagPush.startsWith('lower');
    const isUpperDay = !isLegsDay;
    // только слабые группы совместимые с днём
    for (const wp of weakPoints) {
      if (SESSION_USED >= SESSION_FINAL_CAP) break;
      const isWpLegs = ['quads', 'hamstrings', 'glutes', 'calves'].includes(wp);
      const isWpUpper = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'arms'].includes(wp);
      if (isWpLegs && !isLegsDay) continue;
      if (isWpUpper && !isUpperDay) continue;
      // Не делать finisher если эта группа уже primary сегодня (есть большой compound-объём —
      // finisher только для accessory мышцы)
      const isPrimaryToday = exercises.some((e) => e.role === 'primary' && e.muscle === wp);
      if (isPrimaryToday) continue;
      // Не делать finisher, если не было accessory этой группы сегодня (метаболический
      // стимул без предшествующего базового объёма — неэффективно)
      if (!sessionMusclesPush.has(wp)) continue;
      const seenNamesList = new Set(exercises.map((e) => e.name));
      const pumpPool = EXERCISE_CATALOG.filter((ex: any) => {
        const tm = trueMuscleOf(ex);
        if (tm === null || tm !== wp) return false;
        if (seenNamesList.has(ex.name)) return false;
        if (excludeIds.includes(ex.id) || excludeIds.includes(ex.name)) return false;
        if (isBBJunk(ex)) return false;
        {
          const _t = bbExerciseTier(ex);
          if (_t === 4 || (!allowExotic && _t === 3)) return false;
        }
        const n = (ex.name || '').toLowerCase();
        if (n.includes('становая') || n.includes('жим стоя') || n.includes('армей')) return false;
        return isCandidateAllowed(ex, {
          level,
          strictLevel: true,
          equipment: equipmentList,
          excludedExercises: excludeIds,
          avoidAxialLoad,
          mobilityRestrictions,
          maxTier: allowExotic ? 3 : 2,
        });
      });
      if (pumpPool.length === 0) continue;
      const iso = pumpPool.find((e: any) => e.type === 'isolation') || pumpPool[0];
      const wm = workMax[wp] || PRO_WORKMAX_RATIO[wp]?.(workMax) || defaultWorkMax(wp);
      const wu = Math.round(wm * 0.5 * 10) / 10; // 50% workMax — памп-финишер
      exercises.push({
        muscle: wp,
        name: iso.name,
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [15, 20],
        rir: 4,
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 4,
          weight: wu,
          tempo: '2-1-2-0',
          restSeconds: 45,
        })),
        exerciseName: iso.name,
        tempoSpec: '2-1-2-0',
        restSeconds: 45,
        comment: `🔥 Weak pump-finisher: ${iso.name}, 3×15 @${wu} кг RIR 4 — метаболический стресс на отстающую группу.`,
        warmupSets: [],
        rationale: 'Pump finisher для слабой группы',
      });
      seenNamesList.add(iso.name);
      SESSION_USED++;
    }
  }

  // The shared order engine is intentionally the last ordering authority.
  // Do not add a second role/equipment sort here: it can move a weak-point
  // isolation ahead of the day's primary compound and undo methodology rules.
  const finalOrdered = orderSessionExercises(exercises, {
    sessionTag: sched.sessionTag,
    methodology,
    goal,
    primaryMuscle: sessionLeadMuscle || undefined,
    priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
    leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
    interleave: shouldInterleave(sched.sessionTag, exercises),
    axialAware: isLowerAxialDay,
  });
  exercises.length = 0;
  exercises.push(...finalOrdered);

  // Подгруппы для UI-детализации — display-only, после финальной сортировки
  for (const ex of exercises) {
    if (!(ex as any).subgroup) {
      const sg = deriveExerciseSubgroup(ex.muscle, ex.name, (ex as any).backSubgroup as string | undefined);
      if (sg) {
        (ex as any).subgroup = sg;
        if (ex.muscle === 'chest' && sg.startsWith('chest_')) (ex as any).chestSubgroup = sg as any;
        if (ex.muscle === 'back' && !(ex as any).backSubgroup) (ex as any).backSubgroup = sg as any;
      }
    }
  }

  // Добавляем растяжку в конец сессии (динамическая растяжка для основных групп мышц)
  // BUG-B13/B21: Stretching удалён (мёртвый код с Jul 16 — не ББ-гипертрофия, занимал слоты).

  return {
    day: dayInRotation,
    weekOffset: 0,
    character,
    sessionTag: sched.sessionTag,
    exercises,
    ...(packingUsedHere ? { packingApplied: true } : {}),
  };
}

/** Обёртка с типизированным объектом — решает P0-2 (47 positional args → type-safe). Старый вызов оставлен для совместимости. */
export function buildSessionWithParams(p: BuildSessionParams): BBSession {
  return buildSession(
    p.sched,
    p.dayInRotation,
    p.week,
    p.muscleVolumeRotation,
    p.muscleSessionCount,
    p.musclePrimaryAssigned,
    p.workMax,
    p.weakPoints,
    p.focusGroup,
    p.pedAdapt,
    p.dailyCap,
    p.level,
    p.injuryProfile,
    p.injuredMuscles,
    p.excludedMuscles,
    p.gradedInjuries,
    p.today,
    p.phase,
    p.phaseWeek,
    p.mrvRot,
    p.preSelectedIds,
    p.preSelectedNames,
    p.rotationBlockIds,
    p.favoriteIds,
    p.excludeIds,
    p.avoidAxialLoad,
    p.equipmentList,
    p.methodology,
    p.isFemale,
    p.intensityTechnique,
    p.autoDeload,
    p.loadStrategy,
    p.autoRegResult,
    p.specialization,
    p.pedDoses,
    p.labMrvMultiplier,
    p.courseIntensity,
    p.onCourse,
    p.sex,
    p.weekLocalUsed,
    p.primaryBySlot,
    p.trainingFocus,
    p.eccentricMult,
    p.mobilityRestrictions,
    p.trainingYears,
    p.bodyweightCapability,
    p.fewerCompound,
    p.allowStrengthLifts,
    p.rotationMode,
    p.intensityLevel,
    p.legDayIndex ?? 0,
    p.skipStrictCoverage,
    p.abAvoidPatterns,
    p.abSibIndex ?? 0,
    p.packingV2 ?? false,
    p.isPPL ?? false,
    p.cooldownNames ?? [],
    p.mrvRotByMuscle ?? {},
    p.rirEscalation ?? 0,
    p.goal,
    p.volumeRegime,
    p.bannedPatterns,
    p.tempoProfile,
    p.peds,
    p.estradiolPgMl,
  );
}

/** Разминочное упражнение на целевую группу: 3×10-15 лёгких повторений (~25% workMax). */
function todayStr(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/**
 * P0-1 (аудит 2026-11): фильтрация pedDoses по активному списку `peds` / `onCourse` / возрасту.
 * Предотвращает утечку дефолтных UI-доз `{ AAS: 500, GH: 4, insulin: 10, MGF: 200, IGF1: 50 }`
 * к натуралам (`peds: []`), несовершеннолетним (`age < 18`) и на одиночный стек (`peds: ['AAS']`).
 * При `peds === undefined` (прямой вызов движка/теста с одними дозами) и не `onCourse === false`
 * и не `age < 18` сохраняет обратную совместимость.
 */
export function sanitizePedDosesForInput(input: {
  peds?: string[];
  pedDoses?: Record<string, number>;
  onCourse?: boolean;
  pedPhase?: string;
  age?: number;
}): Record<string, number> | undefined {
  const raw = input.pedDoses;
  if (!raw || typeof raw !== 'object') return raw;
  const age = Number(input.age);
  if (Number.isFinite(age) && age > 0 && age < 18) return {};
  if (input.onCourse === false || input.pedPhase === 'pct' || input.pedPhase === 'off') return {};
  if (!Array.isArray(input.peds)) return { ...raw };
  const activeSet = new Set(input.peds.map((p) => String(p).toLowerCase().trim()).filter(Boolean));
  if (activeSet.size === 0) {
    if (input.onCourse !== true) return {};
    activeSet.add('aas');
  }
  const hasAas =
    activeSet.has('aas') ||
    [...activeSet].some((p) =>
      /test|tren|deca|nandro|bold|prim|drost|stan|oxan|anavar|winstrol|dbol|dianabol|adrol|tbol|turin|sdrol|superdrol|halo|provir|sustanon|equipoise|^eq$|ment|trest|dhb|methan|anadrol|masteron|trena|sarm|ostarine|lgd|rad140|yk11|mk2866|s4|s23/.test(
        p,
      ),
    );
  const hasGh =
    activeSet.has('gh') ||
    activeSet.has('hgh') ||
    [...activeSet].some((p) => /somatrop|ghrp|ipamorelin|sermorelin|cjc|mk677/.test(p));
  const hasIns =
    activeSet.has('insulin') ||
    activeSet.has('ins') ||
    [...activeSet].some((p) => /^ins[_-]|novorapid|humalog|lantus/.test(p));
  const hasMgf = activeSet.has('mgf') || activeSet.has('peg-mgf') || activeSet.has('peg_mgf') || [...activeSet].some((p) => /mgf/.test(p));
  const hasIgf = activeSet.has('igf1') || activeSet.has('igf') || [...activeSet].some((p) => /igf/.test(p));
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const kl = k.toLowerCase();
    if (activeSet.has(kl)) {
      out[k] = v;
      continue;
    }
    if ((kl === 'gh' || kl === 'hgh' || /somatrop|ghrp|ipamorelin|sermorelin|cjc/.test(kl)) && hasGh) {
      out[k] = v;
      continue;
    }
    if ((kl === 'insulin' || kl === 'ins' || /^ins[_-]|novorapid|humalog|lantus/.test(kl)) && hasIns) {
      out[k] = v;
      continue;
    }
    if (kl.includes('mgf') && hasMgf) {
      out[k] = v;
      continue;
    }
    if (kl.includes('igf') && hasIgf) {
      out[k] = v;
      continue;
    }
    if (
      (kl === 'aas' ||
        /test|tren|deca|nandro|bold|prim|drost|stan|oxan|anavar|winstrol|dbol|dianabol|adrol|tbol|turin|sdrol|superdrol|halo|provir|sustanon|equipoise|^eq$|ment|trest|dhb|methan|anadrol|masteron|trena|sarm|ostarine|lgd|rad140|yk11|mk2866|s4|s23/.test(kl)) &&
      hasAas
    ) {
      out[k] = v;
      continue;
    }
  }
  return out;
}

/** Сдвинуть ISO-дату на N дней (fix F: per-week оценка травм). */
function addDaysISO(from: string, days: number): string {
  const d = new Date(from + 'T00:00:00');
  if (isNaN(d.getTime())) return todayStr();
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// fix N: реальный auto-deload по ACWR. Читаем sRPE-сессии пользователя и вычисляем
// acute:chronic ratio. При перетренированности (ratio > 1.5) разгрузочные недели
// назначаются чаще, а в коротких планах (≥3 нед) — гарантированно появляется deload.
//
// Ядро P3-5 (аудит 2026-11): раньше любая неудача (нет данных, одна сессия, битый
// ratio, исключение) возвращала «здоровые» 1.0, и план/отчёт выглядели как измеренная
// норма. Теперь `null` = «данных нет»: вызывающие обязаны отличать отсутствие
// измерения от нормы, а не подставлять 1.0. Экспортируется для тестов и диагностики.
export function computeAcwr(): number | null {
  try {
    const sessions = loadSRPESessions();
    // < 2 сессий: ACWR физически не из чего посчитать (нет ни acute, ни chronic окна).
    if (!sessions || sessions.length < 2) return null;
    const daily = toDailyLoads(sessions as any);
    // Мусорные/пустые даты `toDailyLoads` отбрасывает. Если дней не осталось,
    // измерять нечего: `acuteChronicRatio([])` вернул бы ratio 0, а это «недогруз»
    // по несуществующему ряду (и ложное сокращение taper).
    if (daily.length === 0) return null;
    const r = acuteChronicRatio(daily);
    if (!r || !isFinite(r.ratio)) return null;
    return r.ratio;
  } catch (e) {
    // Тихий `1` скрывал и поломку хранилища: теперь причина видна в консоли, а
    // результат — «нет данных».
    console.warn('[bb-builder] ACWR не посчитан (sRPE-данные недоступны):', e instanceof Error ? e.message : String(e));
    return null;
  }
}

export function buildBBPlan(input: BBBuilderInput, pedAdapt?: PEDAdaptation): BBPlan {
  // F0 guard: weeks clamp 1-52. The warning previously promised a clamp but
  // never assigned it; 0/NaN produced an empty plan and 53 produced 53 weeks.
  const requestedWeeks = Number(input.weeks);
  const safeWeeks = Number.isFinite(requestedWeeks) ? Math.max(1, Math.min(52, Math.round(requestedWeeks))) : 8;
  const inputWarnings: string[] = [];
  if (safeWeeks !== requestedWeeks) {
    const msg = `weeks=${input.weeks} вне [1,52] — применён clamp до ${safeWeeks}.`;
    console.warn(`[bb-builder] buildBBPlan: ${msg}`);
    inputWarnings.push(msg);
  }
  // Never mutate the caller's object: replan/UI reuse the same input
  // reference, and workMax numeric clamps used to delete caller keys.
  const sanitizedPedDoses = sanitizePedDosesForInput(input);
  const isMinorInput = Number.isFinite(Number(input.age)) && Number(input.age) > 0 && Number(input.age) < 18;
  const isPedSuppressedInput =
    isMinorInput || input.pedPhase === 'pct' || input.pedPhase === 'off' || input.onCourse === false;
  input = {
    ...input,
    weeks: safeWeeks,
    workMax: input.workMax ? { ...input.workMax } : undefined,
    equipment: input.equipment ? [...input.equipment] : input.equipment,
    injuries: input.injuries ? [...input.injuries] : input.injuries,
    peds: isPedSuppressedInput ? [] : input.peds ? [...input.peds] : input.peds,
    onCourse: isPedSuppressedInput ? false : input.onCourse,
    pedDoses: sanitizedPedDoses,
    autoRegResult: input.autoRegResult ? { ...input.autoRegResult } : input.autoRegResult,
  };
  if (isPedSuppressedInput) pedAdapt = undefined;
  // Числовые гарды — защита от NaN/экстремалей без сдвига капов (только clamp + warn)
  const numWarn = (name: string, v: any, min: number, max: number) => {
    if (v == null) return;
    if (!Number.isFinite(v) || v < min || v > max)
      console.warn(`[bb-builder] ${name}=${v} вне диапазона [${min},${max}], clamp`);
  };
  numWarn('bodyFat', input.bodyFat, 3, 60);
  numWarn('leanMass', input.leanMass, 20, 150);
  numWarn('hrvMs', input.hrvMs, 10, 200);
  numWarn('sleepHours', input.sleepHours, 0, 12);
  numWarn('stressLevel', input.stressLevel, 0, 10);
  numWarn('labMrvMultiplier', input.labMrvMultiplier, 0.5, 1.5);
  numWarn('eccentricMult', input.eccentricMult, 0.8, 1.5);
  numWarn('calorieSurplus', input.calorieSurplus, -2000, 2000);
  numWarn('proteinPerKg', input.proteinPerKg, 0, 5);
  if (input.workMax) {
    for (const [k, v] of Object.entries(input.workMax)) {
      if (!Number.isFinite(v as number) || (v as number) < 0 || (v as number) > 500) {
        console.warn(`[bb-builder] workMax[${k}]=${v} вне [0,500], fallback`);
      }
    }
  }
  // Clamp для предотвращения NaN-пропагации (не меняет капы, только вход)
  if (Number.isFinite(input.bodyFat)) input.bodyFat = Math.max(3, Math.min(60, input.bodyFat as number));
  if (Number.isFinite(input.leanMass)) input.leanMass = Math.max(20, Math.min(150, input.leanMass as number));
  if (Number.isFinite(input.hrvMs)) input.hrvMs = Math.max(10, Math.min(200, input.hrvMs as number));
  if (Number.isFinite(input.sleepHours)) input.sleepHours = Math.max(0, Math.min(12, input.sleepHours as number));
  if (Number.isFinite(input.stressLevel)) input.stressLevel = Math.max(0, Math.min(10, input.stressLevel as number));
  if (Number.isFinite(input.labMrvMultiplier))
    input.labMrvMultiplier = Math.max(0.5, Math.min(1.5, input.labMrvMultiplier as number));
  if (Number.isFinite(input.eccentricMult))
    input.eccentricMult = Math.max(0.8, Math.min(1.5, input.eccentricMult as number));
  if (Number.isFinite(input.calorieSurplus))
    input.calorieSurplus = Math.max(-2000, Math.min(2000, input.calorieSurplus as number));
  if (Number.isFinite(input.proteinPerKg)) input.proteinPerKg = Math.max(0, Math.min(5, input.proteinPerKg as number));
  if (input.workMax) {
    for (const [k, v] of Object.entries(input.workMax)) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 500) delete (input.workMax as any)[k];
    }
  }
  const foundPattern = input.customPattern || getPattern(input.patternId);
  if (!foundPattern) {
    const msg = `patternId="${input.patternId}" не найден — fallback на ${SPLIT_PATTERNS[0].id}. Передавайте patternId, а не split.`;
    console.warn(`[bb-builder] buildBBPlan: ${msg}`);
    inputWarnings.push(msg);
  }
  const pattern = foundPattern || SPLIT_PATTERNS[0];
  const knownLevels = ['beginner', 'intermediate', 'advanced', 'enhanced'];
  if (input.level != null && String(input.level) !== '' && !knownLevels.includes(String(input.level))) {
    const msg = `level="${input.level}" неизвестен — применён fallback ${normLevel(input.level)}.`;
    console.warn(`[bb-builder] buildBBPlan: ${msg}`);
    inputWarnings.push(msg);
  }
  const level = normLevel(input.level) as TrainingLevel;
  // PED-автоадаптация: если pedAdapt не передан явно (2-й аргумент), но в
  // pedDoses есть положительные дозы — выводим из доз. Без этого половина
  // PED-механик молча выключена (minSetsArms, budgetCap 0.70, pedArmBoost,
  // doseAware-тейпер кривой), хотя UI/BB-тесты передают только pedDoses.
  // Явный 2-й аргумент приоритетнее (UI и buildWithPED-пути без изменений).
  if (!pedAdapt) {
    const doses = input.pedDoses || {};
    const doseVal = (v: unknown): number => {
      if (typeof v === 'number') return v;
      if (v == null) return 0;
      return (
        parseFloat(
          String(v)
            .replace(',', '.')
            .replace(/[^0-9.\-eE]/g, ''),
        ) || 0
      );
    };
    // Алиасы классов с UI: «INS» → insulin, «HGH» → GH, «IGF» → IGF1.
    // Без этого доза инсулина с UI не попадала в активные ПЕД (актив = [] по
    // этому ключу), и формула ПЕД недосчитывала объём препаратов.
    const PED_KEY_ALIAS: Record<string, 'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH'> = {
      AAS: 'AAS',
      insulin: 'insulin',
      INS: 'insulin',
      MGF: 'MGF',
      'PEG-MGF': 'MGF',
      peg_mgf: 'MGF',
      IGF1: 'IGF1',
      IGF: 'IGF1',
      IGF1_LR3: 'IGF1',
      GH: 'GH',
      HGH: 'GH',
      gh: 'GH',
    };
    const normalizedDoses: Record<string, number> = {};
    for (const [k, v] of Object.entries(doses as Record<string, unknown>)) {
      const mapped = PED_KEY_ALIAS[k];
      const dv = doseVal(v);
      if (typeof v === 'number' || typeof v === 'string') {
        normalizedDoses[k] = dv;
        if (mapped && !(mapped in normalizedDoses && normalizedDoses[mapped] > 0) && dv > 0) {
          normalizedDoses[mapped] = dv;
        }
      }
    }
    const active = (Object.keys(PED_KEY_ALIAS) as string[])
      .filter((k) => (doses as any)[k] !== undefined && doseVal((doses as any)[k]) > 0)
      .map((k) => PED_KEY_ALIAS[k])
      .filter((v, i, a) => a.indexOf(v) === i);
    if (!active.includes('AAS') && computeAASEquivDose(normalizedDoses as any) > 0) active.unshift('AAS');
    if (active.length > 0) {
      try {
        const baseMrv: Record<string, number> = {};
        for (const [m, lm] of Object.entries(getAllVolumeLandmarks(level)))
          baseMrv[m] = (lm as MuscleVolumeLandmarks).mrv;
        pedAdapt = adaptForPEDs(active as any, baseMrv, normalizedDoses as any, input.courseIntensity || 'moderate');
      } catch (e) {
        console.warn('[BB] PED-адаптация не применена — натуральный путь:', e);
      }
    }
  }
  const inputWorkMax = input.workMax || {};
  // PRO: cross-mesocycle continuity — прогрессия весов и объёма из предыдущего плана.
  const mesoProgression = input.previousPlan
    ? extractMesocycleProgression(input.previousPlan, level, input.goal, input.previousPlans)
    : null;
  // Epic A: персональная калибровка MEV (явный вход или авто из хранилища).
  const mevCal = input.mevCalibration !== undefined ? input.mevCalibration : (loadMEVCalibration?.() ?? null);
  /** Ландмарк с учётом калибровки (personal > популяционный), внутри капов. */
  const lmFor = (m: string, rd: number): MuscleVolumeLandmarks | null => calibratedLandmarksFor(level, m, rd, mevCal);
  const workMax = mesoProgression ? applyWeightProgression(inputWorkMax, mesoProgression) : inputWorkMax;
  const weakPoints = input.weakPoints || [];
  const focusGroup = input.focusGroup;
  // Единый резолвер акцентов: focus/weak/specialization больше не складываются
  // (1.2 × 1.3 = 1.56), top-2 специализации — канонические, specialization без
  // слабых групп — no-op. Уровень/стаж/PED/recovery/nutrition/lab/goal-множители
  // применяются ПОВЕРХ факторов резолвера и не меняются.
  const specRes = resolveSpecialization(focusGroup, weakPoints, input.specialization);
  // Расписание блоков специализации (методика: блок 6-10 нед → баланс или
  // следующий блок с другими/теми же целями — на выбор пользователя).
  const specSchedule = buildSpecializationSchedule(
    focusGroup,
    weakPoints,
    input.specialization,
    input.weeks,
    input.specializationSchedule,
  );
  // Явное расписание блоков (пользователь передал specializationSchedule):
  // в активные недели поддерживающие мышцы получают строго rotation-таргет
  // (== MEV) без финишеров и излишков — иначе PPL-минимумы и floor 2 сетов
  // раздувают supporting до baseline и блоки не различаются (spec-unified /
  // tradeoff multiblock). Legacy-путь (авто-расписание) не трогаем.
  const hasExplicitSpecSchedule =
    Array.isArray(input.specializationSchedule) && input.specializationSchedule.length > 0;
  const isPctPhase = input.pedPhase === 'pct';
  const isOffPhase = input.pedPhase === 'off' || input.onCourse === false;
  const isCruisePhase = input.pedPhase === 'cruise';
  const suppressPed = isPctPhase || isOffPhase;
  // DC-лайт гейт (Dante — только AAS heavy + advanced/enhanced, не на ПКТ/off/cruise): доза суммарно
  // через T-eq агрегат (ключи tren/deca без 'AAS' тоже считаются).
  const suppressPedForDc = suppressPed || isCruisePhase;
  const dcDoseAAS = suppressPedForDc ? 0 : computeAASEquivDose(input.pedDoses);
  const dcGatePass = !suppressPedForDc && !!input.dcMode && (level === 'advanced' || level === 'enhanced') && dcDoseAAS >= 750;
  const dcGateNote =
    input.dcMode && !dcGatePass
      ? `💀 DC-лайт выкл: ${isCruisePhase || isPctPhase ? `на фазе ${isPctPhase ? 'ПКТ' : 'Круиз'} отказные протоколы отключены` : `нужен AAS ≥750 + advanced/enhanced (сейчас: AAS ${dcDoseAAS}мг, уровень ${level})`}.`
      : null;
  const sessions = sessionsOf(pattern);
  const injuries = input.injuries || [];
  const favIds = input.favoriteExercises || [];
  const exclIdsBase = input.excludedExercises || [];
  const today = todayStr();
  const effectiveStartDate = input.planStartWeek || today;
  // Суставные синдромы из травм автоматически активируют безопасные фильтры
  // мобильности / осевой нагрузки / запрещённых паттернов (Audit 2026-11 Фаза 1).
  const {
    mobilityRestrictions: effMobilityRestrictions,
    syndromeBannedNeedles: syndromeBanned,
    avoidAxialLoad: injuryAvoidAxial,
  } = resolveInjurySyndromeFilters(injuries, effectiveStartDate, input.mobilityRestrictions || []);
  // P0-19: bannedPatterns ступени возврата транслируются в exclIds, чтобы ВСЕ проходы
  // (buildExercisePool, авто-добивки, finalizeBBPlan, repairAdaptiveSafety) соблюдали запрет.
  const bannedNeedles = [...(input.bannedPatterns || []), ...syndromeBanned]
    .map((b) =>
      String(b || '')
        .toLowerCase()
        .trim(),
    )
    .filter(Boolean);
  const exclIds =
    bannedNeedles.length > 0
      ? Array.from(
          new Set([
            ...exclIdsBase,
            ...EXERCISE_CATALOG.filter((ex: any) => {
              const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
              return bannedNeedles.some((n) => hay.includes(n));
            }).flatMap((ex: any) => [ex.id, ex.name].filter(Boolean)),
          ]),
        )
      : exclIdsBase;
  const avAxial = input.avoidAxialLoad || false || injuryAvoidAxial;
  const eqList = normalizeEquipmentIds(input.equipment || []);
  const backProfile = backVolumeProfile(level, input.trainingYears);
  const legProfile = legVolumeProfile(level, input.trainingYears);
  const torsoProfile = torsoVolumeProfile(level, input.trainingYears);
  // Единый множитель режима (ПЕД/курс): натурал ×1.0, на курсе ×2.0 на главные мышцы.
  const rawVolumeRegime: VolumeRegime = volumeRegimeOf({
    peds: suppressPed ? [] : input.peds,
    pedDoses: suppressPed ? undefined : input.pedDoses,
    onCourse: suppressPed
      ? false
      : input.onCourse ??
        (input.peds == null && input.pedDoses == null && pedAdapt?.activePEDs?.length ? true : undefined),
  });
  const volumeRegime: VolumeRegime = suppressPed ? 'natural' : rawVolumeRegime;
  if ((volumeRegime === 'natural' && input.onCourse === false) || suppressPed) pedAdapt = undefined;
  const onCourse = !suppressPed && volumeRegime === 'course';
  // Blast/Cruise запрещён для натуралов и несовершеннолетних (<18).
  const isMinorAge = Number(input.age) > 0 && Number(input.age) < 18;
  const effBlastCruise =
    !!input.blastCruiseEnabled && (onCourse || level === 'enhanced') && !isMinorAge && !suppressPed;
  let effMethodology = input.methodology;
  const methDowngradeNotes: string[] = [];
  if (level === 'beginner' && effMethodology && effMethodology !== 'compound_first') {
    methDowngradeNotes.push(
      `🛡️ Новичку методика «${methodologySpecFor(effMethodology).labelRu}» отключена: используется «Базовые → изоляция» (сначала освоение техники и безопасная нагрузка).`,
    );
    effMethodology = 'compound_first';
  }
  const femaleGluteHigh =
    input.sex === 'female' &&
    (level === 'advanced' || level === 'enhanced') &&
    /glute|bikini|wellness|lower_upper|upper_glute/i.test(String(pattern.id || ''));
  const regimeMult = computeMrvMult({
    volumeRegime,
    peds: suppressPed ? [] : input.peds,
    pedDoses: suppressPed ? undefined : input.pedDoses,
    courseIntensity: suppressPed ? undefined : pedAdapt?.courseIntensity || input.courseIntensity,
    doseAwareMrv: suppressPed ? undefined : pedAdapt?.combinedMrvMultiplier,
  });
  const wearableMerged = mergeWearableIntoRecovery(
    { hrvMs: input.hrvMs, sleepHours: input.sleepHours, stressLevel: input.stressLevel },
    input.wearable ?? null,
  );
  const recoveryScore = computeBBRecoveryScore({
    bodyFat: input.bodyFat,
    leanMass: input.leanMass,
    hrvMs: wearableMerged.hrvMs,
    hrvBaseline: input.hrvBaseline,
    sleepHours: wearableMerged.sleepHours,
    stressLevel: wearableMerged.stressLevel,
    age: input.age,
  });
  // Фаза 4.28: ручной оверрайд множителя восстановления из визарда (+ фаза ПКТ/круиза).
  const baseRecOverride = Number.isFinite(input.recoveryMultOverride)
    ? Math.max(0.6, Math.min(1.5, input.recoveryMultOverride as number))
    : 1;
  const recoveryMultOverride = isPctPhase
    ? Math.min(baseRecOverride, 0.8)
    : isCruisePhase
      ? Math.min(baseRecOverride, 0.85)
      : baseRecOverride;
  const weeklyBudgetEstimate = Math.round(
    computeBBWeeklyBudget({
      volumeRegime,
      peds: suppressPed ? [] : input.peds,
      pedDoses: suppressPed ? undefined : input.pedDoses,
      courseIntensity: suppressPed ? undefined : pedAdapt?.courseIntensity || input.courseIntensity,
      doseAwareMrv: suppressPed ? undefined : pedAdapt?.combinedMrvMultiplier,
      sex: input.sex,
      recoveryScore,
      calorieSurplus: input.calorieSurplus,
      proteinPerKg: input.proteinPerKg,
      labMrvMultiplier: input.labMrvMultiplier,
    }) * recoveryMultOverride,
  );
  const sessLimits = sessionLimitsFor(
    {
      volumeRegime,
      peds: suppressPed ? [] : input.peds,
      pedDoses: suppressPed ? undefined : input.pedDoses,
      courseIntensity: suppressPed ? undefined : pedAdapt?.courseIntensity || input.courseIntensity,
      doseAwareMrv: suppressPed ? undefined : pedAdapt?.combinedMrvMultiplier,
      sex: input.sex,
      recoveryScore,
      calorieSurplus: input.calorieSurplus,
      proteinPerKg: input.proteinPerKg,
      labMrvMultiplier: input.labMrvMultiplier,
      level,
      trainingYears: input.trainingYears,
      trainingVolumeMode: input.trainingVolumeMode,
      volumeGoal: input.volumeGoal,
    },
    { id: pattern.id, sessionGroups: sessions.length },
  );

  const excludedMuscles = expandExcludedMusclesSet(getExcludedMuscles(injuries, effectiveStartDate));
  const gradedInjuries = getGradedInjuries(injuries, effectiveStartDate);
  // T-2 (Audit 2026-11): глобально исключаем из target/rotation только те мышцы,
  // которые исключены КАЖДУЮ неделю мезоцикла. Временная травма (например `to` в W2
  // из 6-нед плана) остаётся в пуле целей и автоматически реинтегрируется в W3+.
  const permanentlyExcludedMuscles: Set<string> = (() => {
    const totalW = Math.max(1, input.weeks || 1);
    let intersection: Set<string> | null = null;
    for (let w = 1; w <= totalW; w++) {
      const wd = addDaysISO(effectiveStartDate, (w - 1) * 7);
      const exW = expandExcludedMusclesSet(getExcludedMuscles(injuries, wd));
      if (intersection === null) intersection = new Set<string>(exW);
      else intersection = new Set<string>([...intersection].filter((m: string) => exW.has(m)));
    }
    return intersection ?? excludedMuscles;
  })();
  // Общий пул травмированных мышц (для injuryProfile — передаётся в selectExercisesSmart)
  const injuredMuscles = new Set([...excludedMuscles, ...gradedInjuries.map((inj) => inj.muscle)]);
  const injuryProfile = [...injuredMuscles];

  // Вычисляем dailyCap (max групп в день) для S-MRV-бюджета — по дедуплицированным каталог-группам (fix Z)
  const maxGroupsPerSession = Math.max(
    1,
    ...sessions.map((s) => dedupeMuscles(s.sessionTag, permanentlyExcludedMuscles).length),
  );
  const dailyCap =
    level === 'enhanced' && (input.trainingYears ?? 0) >= 3
      ? Math.max(14, Math.min(22, Math.round(8 + maxGroupsPerSession * 3)))
      : Math.max(10, Math.min(16, Math.round(8 + maxGroupsPerSession * 2)));

  // fix Z + BUG-B5 + PPL shoulder split: muscleSessionCount ключом является collapseKey,
  // но для PPL плечи идут раздельно: Push → передняя+средняя (delt_front/delt_mid), Pull → задняя (delt_rear).
  // Поэтому для PPL не схлопываем delt_* в shoulders, считаем каждый пучок отдельно:
  // PPL 6× (2×Push + 2×Pull) → delt_front 2×, delt_mid 2×, delt_rear 2×, а не shoulders 4×.
  const isPPL = pattern.id.toLowerCase().includes('ppl');
  const collapseForCount = (m: string): string => (isPPL && m.startsWith('delt_') ? m : collapseKey(m));
  const muscleSessionCount: Record<string, number> = {};
  for (const s of sessions) {
    const seenThisSession = new Set<string>();
    for (const m of musclesForTag(s.sessionTag)) {
      const ck = collapseForCount(m);
      if (permanentlyExcludedMuscles.has(m)) continue;
      if (seenThisSession.has(ck)) continue; // дедуп внутри одной сессии (для не-PPL схлопывает фрон+мид)
      seenThisSession.add(ck);
      muscleSessionCount[ck] = (muscleSessionCount[ck] || 0) + 1;
    }
  }

  const muscleVolumeRotation: Record<string, number> = {};
  const mrvByMuscle: Record<string, number> = {};
  const volumeTargets: Record<string, BBVolumeTarget> = {};
  // Recovery/nutrition — единый источник из bb-volume.engine (fix F1 + P1-11: без двойного
  // умножения wearableRecoveryFactor — mergeWearableIntoRecovery уже влил HRV и сон).
  const baseCycleVolFactor = cycleVolumeFactor(input.cycleDay, input.cycleLength, input.sex);
  const recoveryMult =
    computeBBRecoveryMultiplier({
      bodyFat: input.bodyFat,
      leanMass: input.leanMass,
      hrvMs: wearableMerged.hrvMs,
      hrvBaseline: input.hrvBaseline,
      hrvBaselineZ: input.hrvBaselineZ,
      sleepHours: wearableMerged.sleepHours,
      stressLevel: wearableMerged.stressLevel,
    }) * baseCycleVolFactor;
  const nutritionMult = computeBBNutritionMultiplier({
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
  });
  // Общая цепочка модификаторов целевого объёма (уровень/стаж/PED/lab/meso) —
  // применяется к ЛЮБОМУ варианту целевого объёма (спец-блок или баланс).
  const applyRotationModifiers = (m: string, v: number, spec?: SpecializationResolution): number => {
    // Goal→объём: cut 0.72 (дефицит -28%), recomp 0.92 (рекомп ~ -8%), maintenance 0.80 (MV),
    // mass 1.05, strength_mass 1.03 (чуть ниже mass — сила优先). Различаем recomp vs maintenance.
    // Волна-2.10 (Frontiers 2025, пред-соревновательная практика): cut НЕ режет
    // специализацию равномерно — цель блока сохраняет объём (0.92 вместо 0.72):
    // дефицит уже ограничивает восстановление, а фокус-мышца — приоритет.
    const isSpecCutTarget = !!spec?.active && (isSpecializationWeak(m, spec) || isSpecializationFocus(m, spec));
    if (input.goal === 'cut') v = Math.round(v * (isSpecCutTarget ? 0.92 : 0.72));
    else if (input.goal === 'recomp') v = Math.round(v * 0.92);
    else if (input.goal === 'maintenance') v = Math.round(v * 0.8);
    else if (input.goal === 'mass') v = Math.round(v * 1.05);
    else if (input.goal === 'strength_mass') v = Math.round(v * 1.03);
    // P1: targetBodyFat — уточнение агрессивности cut/recomp по составу тела (далеко → объём к MEV).
    if (input.goal === 'cut' || input.goal === 'recomp') {
      const bcf = bodyCompVolumeFactor(input.bodyFat, input.targetBodyFat, input.goal);
      if (bcf !== 1.0) v = Math.round(v * bcf);
    }
    // Единый множитель режима (ПЕД/курс): ×2 на главные мышцы, ОДНО применение.
    // Заменяет стэкинг pedAdapt.combinedMrvMultiplier × backProfile/legProfile/torsoProfile.
    v = Math.round(v * regimeMrvMultFor(m, regimeMult));
    // P0-5: лабораторная коррекция - снижение объёма при ALT/CRP/HCT/гормонах
    v = Math.round(v * (input.labMrvMultiplier ?? 1));
    // PRO: cross-mesocycle volume progression — +1-2 сета per muscle из предыдущего мезо
    if (mesoProgression) {
      v = applyVolumeProgression(m, v, mesoProgression);
    }
    // R2: тоннаж-прогрессия между мезо (фактический рост тоннажа за серию прошлых планов)
    if (Array.isArray(input.previousPlans) && input.previousPlans.length >= 2) {
      v = Math.round(v * tonnageProgression(input.previousPlans as any));
    }
    // Объёмный тренинг — +25-35% даже для макс опыта (ранее high только ставил volumeGoal=mrv, для max опыта mrv уже был — эффекта 0)
    if (input.trainingVolumeMode === 'high') {
      const boost = level === 'enhanced' && (input.trainingYears ?? 0) >= 6 ? 1.35 : level === 'enhanced' ? 1.3 : 1.25;
      v = Math.round(v * boost);
    }
    // Возрастная адаптация (opt-in, отсутствие age = байт-в-байт):
    // 40+ → MRV×0.95, 50+ → ×0.88, 60+ → ×0.8 (bb-demographics.mastersAdjust).
    // Применяется к целевой карте, а не к MRV-капу: восстановление ограничивает
    // сколько целевого объёма иметь смысл, не ослабляя гарантий/минимумов.
    const ageMult = mastersMrvMult(input.age);
    if (ageMult < 1) v = Math.max(1, Math.round(v * ageMult));
    // P1-4: применяем recoveryMult * nutritionMult к целевому объёму (при дефолтах = 1.0 байт-в-байт).
    if (Math.abs(recoveryMult * nutritionMult - 1) > 1e-4) {
      v = Math.max(2, Math.round(v * recoveryMult * nutritionMult));
    }
    return v;
  };
  const planAgeMult = mastersMrvMult(input.age);
  // Базовый целевой объём мышцы для резолвера (спец-блок или баланс).
  const baseRotationFor = (
    m: string,
    lm: { mav: number; mev: number; mrv: number },
    res: SpecializationResolution,
  ): number => {
    if (res.active) {
      // Фокус-мышца в спец-блоке: MAV (её эмфазис ×1.3 применится per-session,
      // без стэкинга 1.1×1.3). Цели блока: MAV × (1.0 + 0.1×зон) — одна зона
      // ×1.1, две зоны одной мышцы (delt_mid+delt_rear) ×1.2. Остальные:
      // поддерживающий объём MEV (перераспределение «volume bucket»).
      // Для PPL дельты считаем по канонической группе (shoulders), чтобы 2 пучка дали ×1.2 каждому.
      if (res.focus && m === canonicalMuscle(res.focus)) return lm.mav;
      const canonicalM = canonicalMuscle(m);
      const heads = res.targets.filter((t) => canonicalMuscle(t) === canonicalM).length;
      if (heads > 0) return Math.round(lm.mav * Math.min(1.3, 1.0 + 0.1 * heads));
      return lm.mev;
    }
    if (input.volumeGoal === 'mev') return lm.mev;
    if (input.volumeGoal === 'mrv') return lm.mrv;
    return lm.mav;
  };
  const cycVolFactor = cycleVolumeFactor(input.cycleDay, input.cycleLength, input.sex);
  for (const m of Object.keys(muscleSessionCount)) {
    const lm = lmFor(m, pattern.rotationDays);
    if (lm) {
      let v = baseRotationFor(m, lm, specRes);
      v = applyRotationModifiers(m, v, specRes);
      v = muscleVolumeRotation[m] = v;
      volumeTargets[m] = buildBBVolumeTarget({
        muscle: m,
        frequency: muscleSessionCount[m] || 1,
        landmarks: lm,
        rotationSets: v,
        volumeGoal: input.volumeGoal || 'mav',
        weakPoint: isSpecializationWeak(m, specRes),
        focus: isSpecializationFocus(m, specRes),
        // BUG-FIX: recoveryMultiplier уже применён к rotationSets (v) на строках выше
        // (v *= recoveryMult * nutritionMult * pedAdapt * labMrvMultiplier * goal).
        // Передаём 1.0 чтобы избежать двойного применения.
        // MRV cap (mrvByMuscle[m]) вычисляется отдельно ниже с учётом recovery.
        recoveryMultiplier: 1,
      });
      // Якоря владельца (спина 60, ноги 32+30+18): целевой объём мышцы не ниже
      // канона. При активной специализации (S-1) поднимаем ТОЛЬКО цели блока (+10%
      // сверх якоря/базы, чтобы SPEC > BASE гарантировался и при tradeoff:'none'),
      // а доноров/остальных оставляем на поддерживающем уровне MEV.
      const isSpecActiveTarget =
        specRes.active && (isSpecializationWeak(m, specRes) || isSpecializationFocus(m, specRes));
      const liftTargetsForExperience =
        (!specRes.active || isSpecActiveTarget) &&
        level !== 'beginner' &&
        (input.volumeGoal || 'mav') !== 'mev' &&
        input.goal !== 'cut' &&
        input.goal !== 'maintenance' &&
        input.goal !== 'recomp' &&
        volumeRegime !== 'peptides';
      if (liftTargetsForExperience) {
        const capLift = weeklyCapFor({
          muscle: m,
          level,
          trainingYears: input.trainingYears,
          onCourse: isPctPhase ? false : onCourse,
          peds: isPctPhase ? [] : input.peds,
          courseIntensity: isPctPhase ? undefined : input.courseIntensity,
          volumeRegime,
        });
        const proAnchor =
          level === 'enhanced' && onCourse && (input.trainingYears ?? 0) >= 3 ? USER_ANCHOR_CAPS[m] || 0 : 0;
        const anchorBase = Math.max(capLift, proAnchor);
        const anchor = isSpecActiveTarget && anchorBase > 0 ? Math.round(anchorBase * 1.1) : anchorBase;
        const rawAnchorTarget = femaleGluteHigh && m === 'glutes' ? FEMALE_GLUTE_TARGET_CAP : anchor;
        const anchorTarget =
          cycVolFactor < 1 && rawAnchorTarget > 0
            ? Math.max(1, Math.round(rawAnchorTarget * cycVolFactor))
            : rawAnchorTarget;
        const t = volumeTargets[m];
        if (anchorTarget > 0 && t && (t.targetSets || 0) < anchorTarget) {
          t.targetSets = planAgeMult < 1 ? Math.max(1, Math.round(anchorTarget * planAgeMult)) : anchorTarget;
          t.rationale = [...(t.rationale || []), `Якорь владельца: цель ≥ ${t.targetSets} сетов/нед`];
        }
      }
      // Женская glute-специализация: цель ровно 18–20 прямых, даже если
      // MRV-кап поднят до 24 (запас на indirect).
      if (femaleGluteHigh && m === 'glutes') {
        const t = volumeTargets[m];
        if (t && (t.targetSets || 0) > FEMALE_GLUTE_TARGET_CAP) {
          t.targetSets = FEMALE_GLUTE_TARGET_CAP;
          t.rationale = [
            ...(t.rationale || []),
            `Цель женской glute-специализации: ${FEMALE_GLUTE_TARGET_CAP} прямых сетов/нед`,
          ];
        }
      }
      // fix D: истинный MRV — потолок для капа.
      // fix C: для отстающих/фокус-групп поднимаем потолок в такт объёмному
      // бусту (weak ×1.2, focus ×1.3), иначе normalizeWeekMrv стирает акцент.
      // Волна-2.4: единый resolver (явные слагаемые) — порядок округлений 1-в-1
      // с прежними ветками (ниже PRO-ключи используют armBoost: 'pro').
      const legFreqMult = ['quads', 'hamstrings', 'glutes'].includes(m)
        ? Math.max(1, (muscleSessionCount[m] || 1) / 2)
        : 1;
      // ПЕД учитывается ФОРМУЛОЙ: база — лендмарк уровня, множитель ПЕД
      // (dose-aware, TRT 1.1 … полный стек 2.15) применяет resolveMrvCap.
      // Якоря владельца (спина 60, ноги 80) — ПОТОЛОК сверху, а не база:
      // 60 — это значение ДЛЯ ПРО НА ПЕД; без ПЕД формула даёт меньше.
      const baseMrv = lm.mrv;
      const capMrv = resolveMrvCap({
        baseMrv,
        regimeMult: regimeMrvMultFor(m, regimeMult),
        labMrvMultiplier: input.labMrvMultiplier,
        recoveryMult,
        nutritionMult,
        legFreqMult,
        recoveryOverride: recoveryMultOverride,
        highVolume: input.trainingVolumeMode === 'high',
        level,
        trainingYears: input.trainingYears,
        isPPL: /ppl/i.test(pattern.id || ''),
        armBoost: ['biceps', 'triceps', 'glutes', 'shoulders', 'delt_front', 'delt_mid', 'delt_rear'].includes(m)
          ? 'main'
          : 'none',
        specFactor: specializationMrvFactor(m, specRes),
        blast: effBlastCruise,
      });
      // Потолок владельца — ТОЛЬКО НА ПЕД (спина 60, ноги 32+30+18, грудь 48…).
      // Без ПЕД потолка нет: там работают обычные множители resolveMrvCap
      // (recovery/nutrition/частота), иначе «лендмарк × формула» как потолок
      // срезал бы натуралов ниже их же откалиброванного объёма
      // (бицепс 16→8, дельты 16→7, квадры 22→11 — регрессия).
      const userCeiling = onCourse
        ? weeklyCapFor({
            muscle: m,
            level,
            trainingYears: input.trainingYears,
            onCourse,
            courseIntensity: input.courseIntensity,
            doseAwareMrv: pedAdapt?.combinedMrvMultiplier,
          })
        : 0;
      // Женская glute-специализация: scoped-кап 24 (18–20 прямых + indirect).
      const gluteScopedCeiling = femaleGluteHigh && m === 'glutes' ? FEMALE_GLUTE_HIGH_CAP : 0;
      const ceiling = Math.max(userCeiling, gluteScopedCeiling);
      const mrvRaw = ceiling > 0 ? Math.min(capMrv, ceiling) : capMrv;
      const mrvWithCycle = cycVolFactor < 1 ? Math.max(4, Math.round(mrvRaw * cycVolFactor)) : mrvRaw;
      mrvByMuscle[m] = planAgeMult < 1 ? Math.max(4, Math.round(mrvWithCycle * planAgeMult)) : mrvWithCycle;
    }
  }
  // B6: расширяем mrvByMuscle для PRO-ключей (delt_front/mid/rear, forearms, traps,
  // lower_back, abs, calves) и рук (biceps/triceps — в сплитах с 'arms' они не
  // попадают в muscleSessionCount, но кап нужен для валидации/капов упражнений).
  const PRO_KEYS = [
    'delt_front',
    'delt_mid',
    'delt_rear',
    'forearms',
    'traps',
    'lower_back',
    'abs',
    'calves',
    'biceps',
    'triceps',
  ];
  for (const m of PRO_KEYS) {
    if (mrvByMuscle[m]) continue;
    // BUG-FIX: проверяем excludedMuscles для PRO-ключей (и их collapseKey).
    // Раньше травмированные PRO-мышцы (например forearms) получали MRV cap,
    // и normalizeWeekMrv пытался капать упражнения для них.
    if (permanentlyExcludedMuscles.has(m) || permanentlyExcludedMuscles.has(collapseKey(m))) continue;
    const lm = lmFor(m, pattern.rotationDays);
    if (lm) {
      const mrvPro = resolveMrvCap({
        baseMrv: lm.mrv,
        regimeMult: regimeMrvMultFor(m, regimeMult),
        labMrvMultiplier: input.labMrvMultiplier,
        recoveryMult,
        nutritionMult,
        recoveryOverride: recoveryMultOverride,
        armBoost: ['biceps', 'triceps'].includes(m) ? 'pro' : 'none',
        trainingYears: input.trainingYears,
        specFactor: specializationMrvFactor(m, specRes),
        blast: effBlastCruise,
      });
      mrvByMuscle[m] = planAgeMult < 1 ? Math.max(4, Math.round(mrvPro * planAgeMult)) : mrvPro;
    }
  }
  // Спина: канон владельца 60/нед на курсе — ЦЕЛЬ, не потолок формулы.
  // Дозо-зависимая формула даёт 49–57 и молча ужимала спину (43/нед вместо 60,
  // 22/сессию вместо 30). Поднимаем ТОЛЬКО спину на курсе (якоря ног — потолки).
  if (onCourse && !excludedMuscles.has('back')) {
    const backCanon = weeklyCapFor({
      muscle: 'back',
      level,
      trainingYears: input.trainingYears,
      onCourse,
      courseIntensity: input.courseIntensity,
      doseAwareMrv: pedAdapt?.combinedMrvMultiplier,
    });
    mrvByMuscle.back = Math.max(mrvByMuscle.back || 0, backCanon);
  }

  // Целевые объёмы для остальных блоков расписания (другие цели / баланс):
  // одна карта на уникальный набор целей. Первичная карта (muscleVolumeRotation)
  // уже посчитана выше; капы/targets строятся по первичному блоку.
  const rotationMapByKey = new Map<string, Record<string, number>>();
  rotationMapByKey.set(specRes.targets.join('|'), muscleVolumeRotation);
  for (const block of specSchedule.blocks) {
    const key = block.targets.join('|');
    if (rotationMapByKey.has(key)) continue;
    const res: SpecializationResolution =
      block.targets.length > 0
        ? { targets: block.targets, focus: specRes.focus, weak: block.targets, active: true }
        : { targets: [], focus: specRes.focus, weak: [], active: false };
    const map: Record<string, number> = {};
    for (const m of Object.keys(muscleSessionCount)) {
      const lm = lmFor(m, pattern.rotationDays);
      if (!lm) continue;
      map[m] = applyRotationModifiers(m, baseRotationFor(m, lm, res), res);
    }
    rotationMapByKey.set(key, map);
  }
  // Все цели всех блоков (для feeders/компенсации слабых групп по всему плану).
  const allSpecTargets = Array.from(new Set(specSchedule.blocks.flatMap((b) => b.targets)));

  // Фазовая периодизация (distributePhases) — ЕДИНЫЙ источник RIR/deload (fix A)
  // fix N: deload-частота зависит от реальной нагрузки (ACWR). При ratio>1.5 —
  // учащаем разгрузку (каждые 3 нед) и гарантируем deload даже в коротких планах (≥3 нед).
  // P2: для планов 4-5 нед — последняя неделя = делод (4-нед план без разгрузки = перетрен).
  // Для ≥6 нед — стандартная частота каждые 4 нед.
  // Для <4 нед — делода нет (слишком короткий цикл).
  const acwrRatio = computeAcwr();
  let deloadFreq = 0;
  let forceFinalDeload = false;
  if (input.weeks >= 6) {
    deloadFreq = 4;
  } else if (input.weeks >= 4) {
    forceFinalDeload = true;
  }
  // DC-лайт круиз (Dante: blast 6-8 нед + cruise 10-14 дней): разгрузка каждую
  // 6-ю неделю вместо 4-й. ACWR-danger ниже всё равно учащает (безопасность first).
  // Пометки — позже (rationale объявлен ниже): см. dcCadenceNote у finalize.
  let dcCadenceNote: string | null = null;
  if (dcGatePass && input.weeks >= 6) {
    deloadFreq = 6;
    dcCadenceNote =
      '💀 DC-лайт: blast 6 нед + cruise (разгрузка каждую 6-ю неделю, Dante cruise 10-14 дней ≈ недельный делод).';
  } else if (dcGateNote) {
    dcCadenceNote = dcGateNote;
  }
  // P0-7 (audit 2026-07): ACWR thresholds — 1.3 = caution (display only),
  // 1.5 = enforce deload (Grgic 2020; optimum 0.8-1.3, caution 1.3-1.5, danger >1.5).
  // P1-1 (аудит 2026-11): тоггл «Авто-разгрузка» из UI обязан управлять этим
  // блоком. Раньше ACWR (из localStorage sRPE) учащал делоды и добавлял
  // предупреждения безусловно — план противоречил выключенному флагу, а при
  // пересборке на другом устройстве менялся без изменения входа.
  // `undefined` = прежнее поведение (включено).
  const acwrAuto = input.autoDeload !== false;
  // Ядро P3-5: `null` = данных нет (нет sRPE-сессий/битые данные) — это не «норма 1.0»,
  // и такой план не должен получать ни предупреждений, ни учащённых делодов по ACWR.
  const acwrCaution = acwrAuto && acwrRatio != null && acwrRatio > 1.3 && acwrRatio <= 1.5 && input.weeks >= 3;
  const acwrDanger = acwrAuto && acwrRatio != null && acwrRatio > 1.5 && input.weeks >= 3;
  if (acwrDanger) {
    deloadFreq = Math.max(1, Math.min(deloadFreq || 3, 3));
  }
  const phaseDist = distributePhases(input.weeks, deloadFreq, input.goal || 'mass', input.trainingFocus);
  // P2: принудительный финальный делод для 4-5 нед планов (через замену последней недели)
  if (forceFinalDeload && input.weeks >= 4) {
    const lastIdx = phaseDist.findIndex((pd) => pd.startWeek === input.weeks);
    if (lastIdx >= 0) {
      phaseDist[lastIdx] = {
        phase: 'deload',
        startWeek: input.weeks,
        endWeek: input.weeks,
        weeks: [input.weeks],
        config: getPhaseConfig('deload', input.trainingFocus),
      };
    }
  }
  const phaseByWeek = new Map<number, string>();
  // Store the phase for every week in the block, not only its first week.
  // Otherwise weeks inside a multi-week phase silently fall back to
  // accumulation and receive the wrong volume/RIR/tempo.
  for (const pd of phaseDist) {
    for (const week of pd.weeks) phaseByWeek.set(week, pd.phase);
  }
  if (input.mesoTemplate === 'resensitization' && input.weeks >= 2) {
    const resensLen = input.weeks >= 6 ? 2 : 1;
    for (let rw = 1; rw <= resensLen; rw++) {
      if (phaseByWeek.get(rw) !== 'deload') phaseByWeek.set(rw, 'resensitization');
    }
  } else if (input.mesoTemplate === 'metabolite' && input.weeks >= 3) {
    let rem = input.weeks >= 6 ? 2 : 1;
    for (let mw = input.weeks; mw >= 1 && rem > 0; mw--) {
      if (phaseByWeek.get(mw) !== 'deload') {
        phaseByWeek.set(mw, 'metabolite');
        rem--;
      }
    }
  }
  const phaseWeekCounter: Record<string, number> = {
    accumulation: 0,
    intensification: 0,
    deload: 0,
    peaking: 0,
    resensitization: 0,
    metabolite: 0,
  };
  // Аудит 2026-10 (G1): плоский ramп от АБСОЛЮТНОЙ недели после делода давал
  // пилу — W4=0.6 (разгрузка) → W5=0.93 (+55%), W8=0.6 → W9=1.00 (+67%).
  // Про-практика (Israetel/RP): после разгрузки объём ВОЗВРАЩАЕТСЯ с меньшей
  // базы и нарастает 2–3 недели, а не прыгает к прежнему уровню. Rate-limiter:
  // рабочая неделя не может подняться больше чем на MAX_WEEK_RAMP к
  // ФАКТИЧЕСКОМУ множителю предыдущей недели (включая делод). Первый сегмент
  // (до любого делода) лимитером не трогается — ramп и так плавный.
  let lastAppliedWeekMult: number | null = null;
  const MAX_WEEK_RAMP = 1.2;

  const weeks: BBWeek[] = [];
  // Волна-1.4 (аудит 2026-09): cooldown-ротация ENFORCED — accessory-упражнение
  // не берётся, пока с последнего использования прошло < 4 недель и пока оно не
  // исчерпало 3 использования за мезоцикл (canUseExercise, bb-exercise-rotation:
  // системная ротация паттернов полезна — Kassiano 2022/24, но случайный частый
  // обмен вредит). Раньше список просто накапливался навсегда и никогда не
  // «остывал»; при исчерпании пула fallback-проходы P9/добор идут без фильтра.
  // Правила окна — в bb-exercise-rotation.engine (cooldownBlockedNames/recordCooldownUse).
  const rotationUseByMuscle: CooldownHistory = new Map();
  const primaryBySlot = new Map<string, string>();
  const weekRotationByMuscle = new Map<string, Set<string>>(); // muscle →Set<name> внутри недели
  const prevWeekUsedByMuscle = new Map<string, Set<string>>(); // muscle →Set<name> за предыдущую неделю
  // fix L: паттерны движений, уже задействованные для отстающих групп внутри текущей недели.
  // Сбрасывается каждую неделю; позволяет не повторять один и тот же паттерн на разных днях.
  const weekWeakPatterns = new Map<string, Set<string>>(); // weakMuscle → Set<pattern>

  for (let w = 1; w <= input.weeks; w++) {
    // P5: Volume progression MEV→MAV→MRV (Helms 2022)
    // Week 1 = 0.85× (MEV), mid = 1.0× (MAV), last = 1.10× (MRV), deload = 0.6×
    const phase = phaseByWeek.get(w) || 'accumulation';
    phaseWeekCounter[phase] = (phaseWeekCounter[phase] || 0) + 1;
    const phaseWeek = phaseWeekCounter[phase];
    const weekPhase = phase;
    const isDeloadWeek = weekPhase === 'deload';
    // G1: старт рампа. standard = 0.85 (прогрессивная перегрузка), preloaded = 1.0
    // (сразу разогнанный вход), flat = без рампа. Дефолт/undefined — прежняя
    // формула 0.85→1.10 (байт-в-байт).
    const rampMode = input.volumeRamp || 'standard';
    const rampStart = rampMode === 'preloaded' ? 1.0 : 0.85;
    let baseWeekVolumeMult = isDeloadWeek
      ? 0.6
      : weekPhase === 'resensitization'
        ? 0.65
        : weekPhase === 'metabolite'
          ? 1.05
          : rampMode === 'flat'
            ? 1.0
            : Math.min(1.1, rampStart + ((w - 1) / Math.max(1, input.weeks - 1)) * (1.1 - rampStart));
    // G1 rate-limiter: гасим пост-делодный скачок (см. lastAppliedWeekMult).
    const prevWeekPhase = w > 1 ? phaseByWeek.get(w - 1) : undefined;
    if (!isDeloadWeek && prevWeekPhase !== 'resensitization' && lastAppliedWeekMult != null) {
      baseWeekVolumeMult = Math.min(baseWeekVolumeMult, Math.max(0.75, lastAppliedWeekMult * MAX_WEEK_RAMP));
    }
    lastAppliedWeekMult = baseWeekVolumeMult;
    // G1-полный (opt-in `volumeWave`): Israetel-волна внутри фазы поверх плоского
    // рампа — средняя (1.0) → высокая (1.15) → низкая (0.75) → консолидация (1.05),
    // с прогрессивной базой +2.5% за каждые 4 недели. Функция жила в UI-слое
    // (phase-periodization) и использовалась только ручным конструктором; BB-путь
    // её не звал никогда. Дефолт выкл → недельные множители байт-в-байт.
    if (!isDeloadWeek && input.volumeWave === true) {
      const wave = getVolumeWaveFactor(phaseWeek, (phase === 'resensitization' || phase === 'metabolite' ? 'accumulation' : phase) as BBPhase);
      if (Number.isFinite(wave) && wave > 0) baseWeekVolumeMult = baseWeekVolumeMult * wave;
    }
    // Blast/Cruise: 8н blast ×1.15 / 4н cruise ×0.85 (повторяется), только на курсе.
    let blastMult = 1;
    if (effBlastCruise) {
      const blast = Math.max(1, Math.min(12, input.blastWeeks ?? 8));
      const cruise = Math.max(1, Math.min(12, input.cruiseWeeks ?? 4));
      const cycle = blast + cruise;
      const pos = (w - 1) % cycle;
      blastMult = pos < blast ? 1.15 : 0.85;
    }
    const weekVolumeMult = baseWeekVolumeMult * blastMult;
    // Акценты НЕДЕЛИ по расписанию блоков специализации (цели блока или баланс).
    const weekSpec = specResForWeekSchedule(specSchedule, w);
    // Tradeoff-недели — вне spec-trim/skip: у доноров своя floor-логика и
    // трансфер (applyTradeoffToPlan считает от построенного плана); наш trim
    // срезал бы донорский пул и уменьшил перенос цели (tradeoff-регрессии).
    const weekTradeoff = tradeoffForWeek(specSchedule, w);
    const weekRotation = rotationMapByKey.get(weekSpec.targets.join('|')) || muscleVolumeRotation;
    const weekCycleRel =
      input.sex === 'female' && Number.isFinite(input.cycleDay) && w > 1
        ? cycleVolumeFactor((input.cycleDay as number) + (w - 1) * 7, input.cycleLength, input.sex) /
          (baseCycleVolFactor || 1)
        : 1;
    const scaledVolumeRotation: Record<string, number> = {};
    for (const [m, v] of Object.entries(weekRotation)) {
      scaledVolumeRotation[m] = Math.round(v * weekVolumeMult * weekCycleRel);
    }
    // Ротация: НЕ сбрасываем — накапливаем все использованные упражнения
    // (каждая неделя получает новые упражнения, пока пул не исчерпан)
    // fix L: паттерны отстающих групп сбрасываются раз в неделю (свежий выбор движений)
    weekWeakPatterns.clear();
    const musclePrimaryAssigned = new Set<string>(); // ← сбрасывается КАЖДУЮ неделю
    const weekUsedByMuscle = new Map<string, Set<string>>(); // muscle →Set<name> внутри недели
    const weekLocalUsed = new Map<string, Set<string>>(); // F0 fix: shared per-week dedup for buildSession
    // A/B-ротация паттернов (opt-in): tag → паттерны sibling-сессий недели
    // (списком, с повторами — доминанта считается частотой). Сбрасывается
    // каждую неделю (как weekLocalUsed).
    const abWeekPatterns = new Map<string, string[]>();
    const weekSessions: BBSession[] = [];
    // `phase`/`phaseWeek` считаются выше (до рампа объёма — от них зависит волна).
    // Soft freshness: упражнения предыдущей недели — в штрафном списке (не хард-блок).
    const prevWeekNames = (() => {
      const out: string[] = [];
      for (const set of prevWeekUsedByMuscle.values()) out.push(...set);
      return out;
    })();
    // FB-ротация: запрещаем повтор упражнений между днями
    const fbUsedIds: string[] = [];
    const fbUsedNames: string[] = [];
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      // FB primary distribution перенесён ВНУТРИ buildSession (надёжнее).
      const isFB = s.sessionTag === 'FullBody';
      // fix Z: sessMuscles по collapseKey (delt heads→shoulders) для mrvByMuscle-lookup
      const sessMuscles = [...new Set(musclesForTag(s.sessionTag).map((m) => collapseKey(m)))];
      // Ротация: собираем ID упражнений, использованных ранее для этих мышц.
      // cooldown-история хранит exerciseName (имена) → конвертируем в IDs для selectExercisesSmart.
      const rotationIds: string[] = [];
      const rotationNames: string[] = [];
      // Волна-1.4: только cooldown-окно (жёсткий фильтр пула) — мягкие
      // fresh/meso/cooldownHistory имена идут лишь в rotationNames.
      const cooldownNames: string[] = [];
      for (const m of sessMuscles) {
        const prevNames = cooldownBlockedForMuscle(rotationUseByMuscle, m, w);
        rotationNames.push(...prevNames);
        for (const n of prevNames) if (!cooldownNames.includes(n)) cooldownNames.push(n);
        // Конвертировать имена в IDs через каталог
        for (const name of prevNames) {
          const cat = EXERCISE_CATALOG.find((e: any) => e.name === name);
          if (cat && cat.id) rotationIds.push(cat.id);
        }
      }
      // PRO: cross-mesocycle rotation — добавляем упражнения из предыдущего мезо
      // в rotationNames (мягкое понижение приоритета, не полный запрет).
      if (mesoProgression) {
        for (const name of mesoProgression.previousExercises) {
          if (!rotationNames.includes(name)) rotationNames.push(name);
        }
      }
      // Фаза 2.7: cooldown-история из прошлых планов/дневника — те же мягкие
      // имена ротации, что и cross-meso (избегаем повторов в cooldown-окне).
      if (Array.isArray(input.cooldownHistory)) {
        for (const c of input.cooldownHistory) {
          const n = c?.exerciseName;
          if (n && !rotationNames.includes(n)) rotationNames.push(n);
        }
      }
      // Solo-дни (1-2 группы мышц): увеличиваем бюджет на 50% — вся энергия дня идёт на эти мышцы
      // fix I: фазовая модуляция объёма — deload/peak реально снижают число сетов (не только RIR).
      // Бюджет сессии масштабируется по volumeMultiplier фазы (focus-aware), MRV-потолок не трогаем.
      const phaseVol = resolveBBPhaseVolumeMult(phase, input.trainingFocus) ?? 1.0;
      const mrvGoalCapBoost = input.volumeGoal === 'mrv' ? 1.15 : 1.0;
      const sessDailyCap = Math.round(
        (sessMuscles.length <= 2 ? dailyCap * 1.5 : dailyCap) * phaseVol * cycVolFactor * mrvGoalCapBoost,
      );
      // Волна-2.7: per-muscle сессионный MRV-потолок вместо max(12,…) по самой
      // большой мышце дня: малая мышца (бицепс/предплечья/задняя дельта) не
      // должна временно брать 12 сетов. min(perSessionMuscleCap,
      // ceil(challengeMrv/частота × BB_MRV_TOLERANCE)).
      const freqOfMuscle = (m: string) => Math.max(1, muscleSessionCount[collapseKey(m)] || muscleSessionCount[m] || 1);
      const mrvRotByMuscle: Record<string, number> = {};
      for (const m of sessMuscles) {
        const sessCapM = perSessionMuscleCap({
          level,
          trainingYears: input.trainingYears,
          onCourse: onCourse || (volumeRegime !== 'natural' && (pedAdapt?.combinedMrvMultiplier ?? 1) >= 1.3),
          muscle: m,
        });
        // Аудит 2026-09 (реализм сессии): per-muscle потолок применяется ко ВСЕМ
        // мышцам, а не только к «малым» (формула <12). Раньше крупная мышца
        // забирала в одну сессию 20+ сетов → Upper-день на 18-20 упражнений.
        mrvRotByMuscle[m] = Math.min(
          sessCapM,
          sessionMrvRotCap({
            perSessionMuscleCap: sessCapM,
            challengeMrv: mrvByMuscle[m] ?? mrvByMuscle[collapseKey(m)],
            frequency: freqOfMuscle(m),
          }),
          sessionMuscleRealismCap({
            muscle: m,
            level,
            trainingYears: input.trainingYears,
            onCourse,
            groupsInSession: sessMuscles.length,
          }),
        );
      }
      // fix F: per-week оценка травм относительно даты недели (effectiveStartDate по умолчанию = today).
      const weekDate = addDaysISO(effectiveStartDate, (w - 1) * 7);
      const weekExcluded = expandExcludedMusclesSet(getExcludedMuscles(injuries, weekDate));
      const weekGradedBase = getGradedInjuries(injuries, weekDate);
      // Пост-острая реинтеграция: если у травмы есть `to < weekDate`, но прошло <= 21 дня
      // с окончания `to`, возвращаем мышцу плавно (0.50 → 0.75 объёма) через weekGraded.
      const reinStartIso = addDaysISO(weekDate, -21);
      const weekGraded = [...weekGradedBase];
      for (const inj of injuries) {
        if (inj.to && inj.to < weekDate && inj.to >= reinStartIso && !weekExcluded.has(inj.muscle)) {
          if (!weekGraded.some((g) => g.muscle === inj.muscle)) {
            weekGraded.push({
              ...inj,
              exclude: false,
              weightPct: inj.weightPct ?? 1.0,
              volumePct: inj.volumePct ?? 1.0,
            });
          }
        }
      }
      const weekInjuryProfile = [...new Set([...weekExcluded, ...weekGraded.map((inj) => inj.muscle)])];
      const legDaysInWeek = sessions.filter((ss) => /Legs|Lower/.test((ss as any).sessionTag || '')).length;
      const legDayIndex =
        legDaysInWeek === 1
          ? w % 2
          : sessions.slice(0, i).filter((ss) => /Legs|Lower/.test((ss as any).sessionTag || '')).length;
      // A/B-ротация: индекс среди sibling-сессий того же тега (только при флаге).
      const abSibIndex = input.abPatternRotation
        ? sessions.slice(0, i).filter((ss) => (ss as any).sessionTag === s.sessionTag).length
        : 0;
      // Строгий A/B (флаг вкл = выбор пользователя за ротацию): avoid-паттерны
      // stash'им на сессии — weak-гарантии и фидеры финализатора их уважают
      // (финализатор копирует сессии поверхностно, поле переживает).
      // Без флага — undefined, legacy 1-в-1 байт-в-байт.
      const abAvoid = input.abPatternRotation ? abDominantPattern(abWeekPatterns.get(s.sessionTag || '')) : undefined;
      const sess = buildSessionWithParams({
        sched: s,
        dayInRotation: i + 1,
        legDayIndex,
        week: w,
        muscleVolumeRotation: scaledVolumeRotation,
        muscleSessionCount,
        musclePrimaryAssigned,
        workMax,
        weakPoints: weekSpec.weak,
        focusGroup: weekSpec.focus || undefined,
        pedAdapt,
        dailyCap: sessDailyCap,
        level,
        injuryProfile: weekInjuryProfile,
        injuredMuscles: new Set(weekInjuryProfile),
        excludedMuscles: weekExcluded,
        gradedInjuries: weekGraded,
        today: weekDate,
        phase,
        phaseWeek,
        mrvRotByMuscle,
        preSelectedIds: isFB ? fbUsedIds : [],
        preSelectedNames: [...(isFB ? fbUsedNames : []), ...rotationNames],
        rotationBlockIds: rotationIds,
        favoriteIds: favIds,
        excludeIds: exclIds,
        avoidAxialLoad: avAxial,
        equipmentList: eqList,
        methodology: effMethodology,
        isFemale: input.sex === 'female',
        intensityTechnique: undefined,
        autoDeload: undefined,
        loadStrategy: undefined,
        autoRegResult: undefined,
        pedDoses: suppressPed ? undefined : input.pedDoses,
        labMrvMultiplier: input.labMrvMultiplier,
        courseIntensity: suppressPed ? undefined : input.courseIntensity,
        onCourse,
        sex: input.sex,
        weekLocalUsed,
        primaryBySlot,
        trainingFocus: input.trainingFocus,
        eccentricMult: input.eccentricMult,
        mobilityRestrictions: effMobilityRestrictions,
        trainingYears: input.trainingYears,
        bodyweightCapability: input.bodyweightCapability,
        fewerCompound: input.fewerCompound,
        allowStrengthLifts: input.allowStrengthLifts,
        rotationMode: input.rotationMode,
        intensityLevel: input.intensityLevel,
        skipStrictCoverage: !!mesoProgression,
        specialization: specRes.active,
        abAvoidPatterns: abAvoid,
        abSibIndex,
        packingV2: input.packingV2,
        isPPL: String((pattern as any)?.id || '')
          .toLowerCase()
          .includes('ppl'),
        cooldownNames,
        rirEscalation: mesoProgression?.rirEscalation ?? 0,
        goal: input.goal,
        volumeRegime,
        bannedPatterns: input.bannedPatterns,
        tempoProfile: input.tempoProfile,
        peds: suppressPed ? [] : input.peds,
        estradiolPgMl: input.estradiolPgMl,
      });
      sess.weekOffset = (w - 1) * pattern.rotationDays + (i + 1);
      if (abAvoid && abAvoid.length > 0) (sess as any).abAvoidPatterns = [...abAvoid];
      // A/B-ротация: фиксируем паттерны сессии для sibling-сессий того же тега.
      // Только при явном флаге (иначе legacy 1-в-1 байт-в-байт).
      if (input.abPatternRotation) {
        const tag = s.sessionTag || '';
        if (!abWeekPatterns.has(tag)) abWeekPatterns.set(tag, []);
        const list = abWeekPatterns.get(tag)!;
        for (const ex of sess.exercises) {
          if ((ex as any).warmupActivator) continue;
          try {
            const cat = (EXERCISE_CATALOG as any[]).find(
              (c) => c.name === (ex as any).name || c.id === (ex as any).exerciseName,
            );
            const pat = derivePattern({
              name: (ex as any).name,
              group: cat?.group,
              type: cat?.type,
              targetMuscle: (ex as any).muscle,
              muscle: (ex as any).muscle,
            });
            if (pat && pat !== 'unknown') list.push(pat);
          } catch {
            /* одно упражнение не ломает неделю */
          }
        }
      }
      // FB: собираем ID и имена упражнений для запрета повторов
      if (isFB)
        for (const ex of sess.exercises) {
          if (ex.exerciseName) {
            fbUsedIds.push(ex.exerciseName);
            fbUsedNames.push(ex.exerciseName);
          }
        }
      // Ротация: запоминаем только accessory-упражнения для следующих недель.
      // Primary lifts are deliberately stable across the phase block; putting
      // them into the rotation blacklist made the main compound change weekly.
      // Волна-1.4: запись идёт в cooldown-историю с неделей последнего
      // использования и счётчиком — окно тишины истекает само (strict-сброс
      // каждые 4 недели удалён как ручная копия этого окна; strict/variety
      // теперь используют одно точное окно, forbid пиннит accessory как раньше).
      const rotationMode = input.rotationMode || 'variety';
      // «Запрет» (forbid): accessory-упражнения НЕ ротируются — строго те же каждую неделю.
      if (rotationMode !== 'forbid') {
        for (const ex of sess.exercises) {
          if (ex.role === 'primary') continue;
          const m = collapseKey(ex.muscle);
          const name = ex.exerciseName || ex.name || '';
          if (!name) continue;
          recordCooldownUse(rotationUseByMuscle, m, name, w);
        }
      }
      // fix L: фиксируем паттерны основных упражнений отстающих групп этой недели,
      // чтобы фидер-сеты (fix J) и добивки не повторяли тот же паттерн движения.
      for (const ex of sess.exercises) {
        const exm = collapseKey(ex.muscle);
        if (isWeak(exm, weakPoints) && !Array.from(weekExcluded).includes(exm)) {
          const cat = (EXERCISE_CATALOG as any[]).find((c: any) => c.name === ex.exerciseName);
          if (cat) {
            if (!weekWeakPatterns.has(exm)) weekWeakPatterns.set(exm, new Set());
            weekWeakPatterns.get(exm)!.add(derivePattern(cat));
          }
        }
      }
      // fix J: фидер-сеты для отстающих групп — изоляция высоким повторением (grease-the-groove
      // финишер) в дни, где слабая группа уже тренируется. Добивочное кровенаполнение без роста fatigue.
      const addedFeeders = new Set<string>();
      for (const wm of isDeloadWeek ? [] : sessMuscles) {
        if (!isWeak(wm, weakPoints)) continue;
        if (weekExcluded.has(wm)) continue;
        if (addedFeeders.has(wm)) continue;
        // Точное совпадение по сырому muscle (или collapseKey) + изоляция: исключаем
        // «чужие» тяговые движения, ошибочно помеченные как эта группа.
        const feederPool = (EXERCISE_CATALOG as any[]).filter((e: any) => {
          const raw = e.group;
          const mg = collapseKey(trueMuscleOf(e) || raw);
          if (raw !== wm && mg !== wm) return false;
          if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
          if (isBBJunk(e) || isInappropriateBB(e)) return false;
          if (isPoolPolicyBlocked(e, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
          if (!isBodyweightCapable(e, input.bodyweightCapability)) return false;
          if (!equipmentAllows(eqList, e.equipment)) return false;
          if (
            !isCandidateAllowed(e, {
              level,
              strictLevel: false,
              equipment: eqList,
              excludedExercises: exclIds,
              avoidAxialLoad: avAxial,
              mobilityRestrictions: effMobilityRestrictions,
            })
          )
            return false;
          // Rear delt НЕ в Push/Chest-днях (только в Pull/Back)
          if (isPushDayTag(s.sessionTag || '') && isRearDeltExercise(e.name)) return false;
          return true;
        });
        if (!feederPool.length) continue;
        // fix L: паттерны, уже использованные для этой отстающей группы на текущей неделе.
        if (!weekWeakPatterns.has(wm)) weekWeakPatterns.set(wm, new Set());
        const usedPatterns = weekWeakPatterns.get(wm)!;
        // Ранжируем: приоритет — изоляции именно этой группы (плечо/грудь/спина...),
        // штраф — «чужие» тяговые движения, ошибочно помеченные как эта группа,
        // и — критично — повтор уже задействованного паттерна внутри недели (fix L).
        const scoreFeeder = (e: any): number => {
          const nm = (e.name || '').toLowerCase();
          let s = 0;
          if (/(плеч|дельт|латерал|отвод|мах|развод|fly|raise|lateral|rear|face ?pull|передняя|задняя)/.test(nm))
            s += 3;
          if (/(тяга|pull|row|наклон|присед|жим|станов|отжим)/.test(nm)) s -= 3;
          if (e.exerciseType === 'isolation' || e.type === 'isolation') s += 1;
          if (usedPatterns.has(derivePattern(e))) s -= 100;
          // Строгий A/B: избегаемый паттерн sibling-сессии — мягкий штраф
          // (фидер обязан встать ради MEV, но выбираем не-avoided при наличии).
          if (abAvoid && abAvoid.length > 0) {
            try {
              if (abAvoid.includes(derivePattern(e))) s -= 50;
            } catch {
              /* одно упражнение не ломает день */
            }
          }
          return s;
        };
        feederPool.sort((a, b) => scoreFeeder(b) - scoreFeeder(a));
        const fData: any = feederPool[0];
        if (!fData) continue;
        const fName = fData.name || fData.id;
        // Дедуп: не добавлять, если такое упражнение уже есть в дне (основное или фидер)
        if (sess.exercises.some((e) => e.exerciseName === fName) || addedFeeders.has(fName)) continue;
        // Не добавляем второй изолирующий паттерн той же мышцы в один день (3 пуловера/3 разгибания)
        const fPat = derivePattern(fData);
        if (
          sess.exercises.some(
            (e) =>
              collapseKey(e.muscle) === wm &&
              derivePattern({
                name: e.exerciseName || e.name,
                group: e.muscle,
                type: (e as any).exerciseType,
              } as any) === fPat,
          )
        )
          continue;
        const fBase = (workMax as any)[wm] || DEFAULT_WORKMAX[wm] || 50;
        const feederWeight = Math.max(5, Math.round(fBase * 0.3 * 10) / 10);
        const fTempo = tempoFor('памп', undefined, phase);
        // Realistic weak-feeder: 2×15-20 (а не 1×18) — даёт значимый объём для достижения MEV.
        const feederSetCount = 2;
        sess.exercises.push({
          muscle: wm,
          name: fName,
          role: 'accessory' as const,
          character: 'памп' as DayCharacter,
          sets: feederSetCount,
          repsRange: [15, 20] as [number, number],
          rir: 3,
          workSets: Array.from({ length: feederSetCount }, () => ({
            reps: 18,
            rir: 3,
            weight: feederWeight,
            tempo: fTempo.notation,
            restSeconds: 30,
          })),
          exerciseName: fName,
          tempoSpec: fTempo.notation,
          restSeconds: 30,
          comment: `Фидер-сет (grease-the-groove) для отстающей группы ${wm}: 2×15-20 RIR 3 @${feederWeight}кг, ~30% рабочего веса, пампинг.`,
          warmupSets: [],
          rationale: 'Акцент на отстающую группу: добивочный кровенаполнительный сет в конце дня.',
        });
        addedFeeders.add(wm);
        addedFeeders.add(fName);
        usedPatterns.add(derivePattern(fData));
      }
      // fix K: памп-финишер для первичных групп, у которых день — толко «тяж» (без метаболического стресса).
      // P1-1 (audit 2026-07): убран weak-gate — pump-finisher добавляется для ВСЕХ primary muscles,
      // не только не-weak. Bro-split (1 группа/день) иначе = только тяжёлые сеты для lead-muscle.
      // Schoenfeld 2018: metabolic stress work after heavy compounds +5-10% hypertrophy.
      // ★ Primary-dominance fix: pump-finisher только для lead-мышцы + weakPoints.
      // Раньше добавлялся для ВСЕХ sessMuscles (biceps/traps в Pull) → accessory получали
      // 2-е упражнение (pump) → biceps=2ex при back=4ex, и сеты accessories > primary.
      for (const pm of isDeloadWeek ? [] : sessMuscles) {
        if (weekExcluded.has(pm)) continue;
        // Явные spec-блоки без tradeoff: финишер только целевым мышцам недели (цель/фокус).
        // Поддерживающие получают ровно MEV без метаболической добивки.
        if (
          hasExplicitSpecSchedule &&
          weekSpec.active &&
          !weekTradeoff &&
          !isSpecializationWeak(pm, weekSpec) &&
          !isSpecializationFocus(pm, weekSpec)
        )
          continue;
        if (pm !== sessMuscles[0] && !isWeak(pm, weakPoints)) continue;
        if (
          sess.exercises.some(
            (e) => (e.muscle === pm || collapseKey(e.muscle) === pm) && (e as any).character === 'памп',
          )
        )
          continue;
        const pumpPool = (EXERCISE_CATALOG as any[]).filter((e: any) => {
          const raw = e.group;
          const mg = collapseKey(trueMuscleOf(e) || raw);
          if (raw !== pm && mg !== pm) return false;
          if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
          if (isBBJunk(e) || isInappropriateBB(e)) return false;
          if (isPoolPolicyBlocked(e, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
          if (!isBodyweightCapable(e, input.bodyweightCapability)) return false;
          if (!equipmentAllows(eqList, e.equipment)) return false;
          if (
            !isCandidateAllowed(e, {
              level,
              strictLevel: false,
              equipment: eqList,
              excludedExercises: exclIds,
              avoidAxialLoad: avAxial,
              mobilityRestrictions: effMobilityRestrictions,
            })
          )
            return false;
          // Rear delt НЕ в Push/Chest-днях (только в Pull/Back)
          if (isPushDayTag(s.sessionTag || '') && isRearDeltExercise(e.name)) return false;
          return true;
        });
        if (!pumpPool.length) continue;
        pumpPool.sort((a: any, b: any) => {
          const na = (a.name || '').toLowerCase(),
            nb = (b.name || '').toLowerCase();
          let sa = 0,
            sb = 0;
          if (/(плеч|дельт|латерал|отвод|мах|развод|fly|raise|lateral|rear|face ?pull|передняя|задняя)/.test(na))
            sa += 3;
          if (/(тяга|pull|row|наклон|присед|жим|станов|отжим)/.test(na)) sa -= 3;
          if (/(плеч|дельт|латерал|отвод|мах|развод|fly|raise|lateral|rear|face ?pull|передняя|задняя)/.test(nb))
            sb += 3;
          if (/(тяга|pull|row|наклон|присед|жим|станов|отжим)/.test(nb)) sb -= 3;
          return sb - sa;
        });
        const pData: any = pumpPool[0];
        if (!pData) continue;
        const pName = pData.name || pData.id;
        if (sess.exercises.some((e) => e.exerciseName === pName) || addedFeeders.has(pName)) continue;
        const pPat = derivePattern(pData);
        if (
          sess.exercises.some(
            (e) =>
              collapseKey(e.muscle) === pm &&
              derivePattern({
                name: e.exerciseName || e.name,
                group: e.muscle,
                type: (e as any).exerciseType,
              } as any) === pPat,
          )
        )
          continue;
        const pBase = (workMax as any)[pm] || DEFAULT_WORKMAX[pm] || 50;
        const pumpWeight = Math.max(5, Math.round(pBase * 0.3 * 10) / 10);
        const pTempo = tempoFor('памп', undefined, phase);
        // B3/B11: реалистичный pump-finisher с MRV-капом. Считаем текущие сеты мышцы pm,
        // и уменьшаем pumpSetCount, если добавление 2×15-20 превысит недельный MRV.
        const mrvCap = mrvByMuscle[pm] || 0;
        let currentForPm = 0;
        for (const ex of sess.exercises) {
          if (collapseKey(ex.muscle) === pm) currentForPm += ex.workSets?.length || ex.sets || 0;
        }
        const maxPumpSets = Math.max(0, mrvCap - currentForPm);
        const pumpSetCount = Math.min(2, maxPumpSets);
        if (pumpSetCount === 0) continue;
        sess.exercises.push({
          muscle: pm,
          name: pName,
          role: 'accessory' as const,
          character: 'памп' as DayCharacter,
          sets: pumpSetCount,
          repsRange: [15, 20] as [number, number],
          rir: 3,
          workSets: Array.from({ length: pumpSetCount }, () => ({
            reps: 18,
            rir: 3,
            weight: pumpWeight,
            tempo: pTempo.notation,
            restSeconds: 30,
          })),
          exerciseName: pName,
          tempoSpec: pTempo.notation,
          restSeconds: 30,
          comment: `Памп-финишер для ${pm}: ${pumpSetCount}×15-20 RIR 3 @${pumpWeight}кг, ~30% рабочего веса, метаболический стресс в конце тяжёлого дня.`,
          warmupSets: [],
          rationale: 'Баланс тяж/памп: добивочный high-rep сет для гипертрофии.',
        });
        addedFeeders.add(pm);
        addedFeeders.add(pName);
      }
      // Re-sort after feeders/pump-finishers to restore muscle grouping
      const reordered = orderSessionExercises(sess.exercises, {
        sessionTag: s.sessionTag,
        methodology: effMethodology as any,
        goal: input.goal,
        priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
        leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
        interleave: shouldInterleave(s.sessionTag, sess.exercises),
        axialAware: /Legs|Lower|Glute|FullBody/i.test(s.sessionTag || ''),
      });
      sess.exercises.length = 0;
      sess.exercises.push(...reordered);
      weekSessions.push(sess);
    }
    // Spec-trim (только явное расписание, активные недели): поддерживающие
    // мышцы (не цели/фокус недели) капаются недельным rotation-таргетом
    // (== MEV): PPL-минимумы и floor 2 сетов иначе раздувают supporting до
    // baseline. Trim сверху вниз по сетам, пол 2 (инвариант 0 single-set),
    // workSets режутся вместе с sets. Цели/фокус не трогаем. Tradeoff-недели
    // вне trim (см. weekTradeoff выше).
    if (hasExplicitSpecSchedule && weekSpec.active && !weekTradeoff) {
      const trimCaps = new Map<string, number>();
      for (const [m, v] of Object.entries(scaledVolumeRotation)) {
        const cm = collapseKey(m);
        if (isSpecializationWeak(cm, weekSpec) || isSpecializationFocus(cm, weekSpec)) continue;
        if (!trimCaps.has(cm)) trimCaps.set(cm, v);
      }
      const weekSum = new Map<string, number>();
      for (const ws of weekSessions)
        for (const ex of ws.exercises) {
          if ((ex as any).warmupActivator) continue;
          const cm = collapseKey(ex.muscle);
          if (!trimCaps.has(cm)) continue;
          weekSum.set(cm, (weekSum.get(cm) || 0) + (ex.sets || 0));
        }
      for (const [cm, cap] of trimCaps) {
        let excess = (weekSum.get(cm) || 0) - cap;
        if (excess <= 0) continue;
        const cands: any[] = [];
        for (const ws of weekSessions)
          for (const ex of ws.exercises) {
            if ((ex as any).warmupActivator || collapseKey(ex.muscle) !== cm) continue;
            cands.push(ex);
          }
        cands.sort((a, b) => (b.sets || 0) - (a.sets || 0));
        for (const ex of cands) {
          if (excess <= 0) break;
          const cut = Math.min(excess, (ex.sets || 0) - 2);
          if (cut <= 0) continue;
          ex.sets -= cut;
          if (Array.isArray((ex as any).workSets) && (ex as any).workSets.length > ex.sets)
            (ex as any).workSets.length = ex.sets;
          excess -= cut;
        }
      }
    }
    // fix D: капаем недельный объём каждой мышцы по её истинному MRV — единый perExerciseCap.
    // onCourse пробрасываем чтобы per-exercise кап на курсе был BIG (8-10), а не 5.
    normalizeWeekMrv(weekSessions, mrvByMuscle, phase === 'deload', {
      level,
      trainingYears: input.trainingYears,
      onCourse,
    });
    // G1-усиление: ramп должен быть ЖЁСТКИМ, а не пожеланием. Без этого прохода
    // volume-добавляющие пассы финалайзера (fill/MEV-repair/ensureSmallMuscleQuality/
    // аллокации) раздувают неделю обратно к targetSets, и ramп не работает вообще:
    // замер без прохода — calves W1 = 18 при цели 18 (0.85×18=15 проигнорирован).
    // Скоуп: ВСЕ режимы, включая дефолт `standard`. Дефолт тоже имел rampStart
    // 0.85, но рампа у него никогда не был настоящим (W1 = анкерная цель) —
    // согласовано с владельцем: потолок применяется всегда, падение W1 по
    // анкерным мышцам замерено (≤ ~11% при rampStart 0.85 и slack 5%), т.е.
    // в рамках допустимых ~15%.
    // Капы пишутся на неделю (week.rampCap): финалайзер клонирует недели
    // поверхностным спредом, поэтому финальное применение в конце buildBBPlan
    // берёт те же числа, не пересчитывая множители. Рядом едет недельный
    // множитель (week.rampMult) — финальное применение пересчитывает кап от
    // СОГЛАСОВАННЫХ целей (после reconcileVolumeTargets): до согласования цель
    // могла быть выше достижимой (chest 36 при факте 32), и рампа от неё
    // молча выключался.
    let rampCapWeek: Record<string, number> | undefined;
    if (!isDeloadWeek) {
      const slack = input.volumeRamp === 'flat' ? 0.02 : 0.05;
      // PPL-КОНТРАКТ сплита: ramп не режет ниже недельного минимума дизайна
      // (бицепс 8/Pull, трицепс 8/Push, икры 9/Legs...) — иначе W1 перестаёт
      // быть PPL и ломается баланс сплита (bb-ppl-invariant). Мышцы якорного
      // типа (спина 60, ноги) контракта не имеют — их ramп режет по цели.
      const isPplSplit = String((pattern as any)?.id || '')
        .toLowerCase()
        .includes('ppl');
      const pplCounts = isPplSplit
        ? {
            pullCnt: weekSessions.filter((s: any) => /Pull|Back/i.test(s.sessionTag || '')).length || 1,
            pushCnt: weekSessions.filter((s: any) => /Push|Chest/i.test(s.sessionTag || '')).length || 1,
            legsCnt: weekSessions.filter((s: any) => /Legs|Lower/i.test(s.sessionTag || '')).length || 1,
          }
        : null;
      rampCapWeek = rampCapsForWeek(
        Object.keys(scaledVolumeRotation),
        (m: string) => Number((volumeTargets as any)[m]?.targetSets) || scaledVolumeRotation[m],
        weekVolumeMult,
        slack,
        pplCounts,
        level,
      );
      enforceRampWeeklyCap(weekSessions, rampCapWeek);
    }
    // Волна 5.3: структурный флаг разгрузки — там же, где фаза/комментарий.
    const topWeekDate = addDaysISO(effectiveStartDate, (w - 1) * 7);
    const topWeekExcluded = [...getExcludedMuscles(injuries, topWeekDate)];
    weeks.push({
      week: w,
      phase,
      deload: phase === 'deload',
      isDeloadLike: phase === 'deload',
      rampCap: rampCapWeek,
      rampMult: isDeloadWeek ? undefined : weekVolumeMult,
      excludedMuscles: topWeekExcluded.length ? topWeekExcluded : undefined,
      sessions: weekSessions,
    } as any);
    // Запоминаем упражнения этой недели для мягкого freshness блокировки следующей.
    // В режиме «запрет» (forbid) freshness отключён — строго те же упражнения.
    prevWeekUsedByMuscle.clear();
    if (input.rotationMode !== 'forbid') {
      for (const sess of weekSessions) {
        for (const ex of sess.exercises) {
          const m = collapseKey(ex.muscle);
          if (!prevWeekUsedByMuscle.has(m)) prevWeekUsedByMuscle.set(m, new Set());
          prevWeekUsedByMuscle.get(m)!.add(ex.exerciseName || ex.name || '');
        }
      }
    }
  }

  // FIX-2: Прогрессия весов (double_progression) — реальный прогресс от недели к неделе.
  // До fix веса менялись ТОЛЬКО от сжатия RIR (3→0 = +14% за 8 нед), без истинной перегрузки.
  // Теперь каждая следующая неделя берёт вес предыдущей и применяет prescribeLoad.
  // FIX-A5: prescribeLoad возвращает nextWeight + nextReps + nextRIR, но старый код
  // применял ТОЛЬКО nextWeight. Для double_progression при currentReps < repCap
  // nextWeight = currentWeight (без изменения!) → вес не рос неделями.
  // Теперь: применяем nextReps (прогрессия повторов) и nextRIR (дрифт RIR) тоже.
  // W-4: Встроенная double_progression работает только при отсутствии другой стратегии (или явной double_progression),
  // иначе applyPostPhaseProcessing (ниже) накладывает вторую стратегию ПОВЕРХ уже спрогрессированных весов.
  const runBuiltinDoubleProgression = !input.loadStrategy || input.loadStrategy === 'double_progression';
  for (let wi = 1; wi < weeks.length && runBuiltinDoubleProgression; wi++) {
    const prevWeek = weeks[wi - 1];
    const curWeek = weeks[wi];
    const curPhase = phaseByWeek.get(curWeek.week) || 'accumulation';
    // Пропускаем делод-неделю: вес не растёт, объём уже срезан normalizeWeekMrv.
    if (curPhase === 'deload') continue;
    // C1: Если предыдущая неделя была deload — ищем ОЦЕПКУ назад до первой
    // non-deload недели (а не просто wi-2, которая тоже может быть deload).
    // Ранее: двойной deload (W2+W3) → W4 брала базу из W3 (deload) → заниженный старт.
    let useWeek: typeof prevWeek | null = null;
    for (let back = wi - 1; back >= 0; back--) {
      const bk = weeks[back];
      const bkPhase = phaseByWeek.get(bk.week) || 'accumulation';
      if (bkPhase !== 'deload') {
        useWeek = bk;
        break;
      }
    }
    if (!useWeek) continue;
    for (const curSess of curWeek.sessions) {
      for (const curEx of curSess.exercises) {
        // B5: exact name match + fuzzy fallback для rotated/substituted exercises.
        // Ранее: pe.name === curEx.name → сбой при ротации (жим лёжа ↔ жим штанги лёжа).
        const prevExercises = useWeek.sessions.flatMap((s) => s.exercises);
        const curExType = curEx.exerciseType || (curEx as any).type || 'compound';
        let prevEx = prevExercises.find((pe) => pe.name === curEx.name && pe.muscle === curEx.muscle);
        if (!prevEx) {
          // Fuzzy: та же мышца + тот же exerciseType (compound ↔ compound, isolation ↔ isolation)
          // + нормализованный token overlap ≥ 2 OR substring.
          const curNorm = (curEx.name || '').toLowerCase().replace(/ё/g, 'е').trim();
          const curTokens = curNorm.split(/\s+/).filter((t) => t.length > 2);
          prevEx = prevExercises.find((pe) => {
            if (pe.muscle !== curEx.muscle) return false;
            const peType = pe.exerciseType || (pe as any).type || 'compound';
            if (peType !== curExType) return false;
            const peNorm = (pe.name || '').toLowerCase().replace(/ё/g, 'е').trim();
            if (curNorm === peNorm) return true;
            const overlap = curTokens.filter((t) => peNorm.includes(t)).length;
            return overlap >= 2 || (curTokens.length >= 2 && overlap >= 1 && peNorm.includes(curNorm));
          });
        }
        if (!prevEx) continue;
        const maxW = workMax[curEx.muscle] || defaultWorkMax(curEx.muscle);
        const prevWs = prevEx.workSets[0];
        if (!prevWs) continue;
        // Bodyweight упражнения с 0 кг не должны получать искусственный ненулевой вес на W2+.
        if (prevWs.weight === 0 && curEx.workSets.every((ws) => ws.weight === 0)) continue;
        const prescr = prescribeLoad(
          'double_progression',
          prevWs.weight,
          prevWs.reps,
          prevEx.rir,
          maxW,
          curWeek.week,
          input.weeks,
          curPhase,
          curExType,
          curEx.role,
        );
        const prevTopW = prevWs.weight > 0 ? prevWs.weight : 1;
        const wRatio = prescr.nextWeight > 0 ? prescr.nextWeight / prevTopW : 1;
        const isPeak = curPhase === 'peaking';
        const baseMin =
          isPeak && curExType !== 'isolation'
            ? Math.max(3, Math.min(prescr.nextReps, curEx.repsRange?.[0] ?? 4))
            : prescr.nextReps;
        const baseMax =
          isPeak && curExType !== 'isolation'
            ? Math.min(6, Math.max(baseMin + 2, curEx.repsRange?.[1] ?? 6))
            : Math.max(baseMin + 2, curEx.repsRange?.[1] ?? baseMin + 2);
        const topAnchor =
          baseMin <= prevWs.reps && (curEx.workSets[0]?.weight ?? 0) > prescr.nextWeight
            ? curEx.workSets[0].weight
            : prescr.nextWeight;
        const rawScaledTop = Math.round(topAnchor * 10) / 10;
        let scaledTop =
          input.eccentricMult && input.eccentricMult > 1 && curEx.role === 'primary' && maxW > 0
            ? Math.min(maxW, rawScaledTop)
            : rawScaledTop;
        if (
          curExType === 'isolation' &&
          maxW > 0 &&
          !['biceps', 'triceps', 'forearms', 'calves', 'abs', 'traps'].includes(collapseKey(curEx.muscle))
        ) {
          scaledTop = Math.min(scaledTop, Math.round(maxW * 0.55 * 10) / 10);
        }
        const prevOldTop = Number(curEx.workSets[0]?.weight || 0);
        for (let si = 0; si < curEx.workSets.length; si++) {
          const ws = curEx.workSets[si];
          if (ws.weight > 0)
            ws.weight = si === 0 ? scaledTop : Math.min(scaledTop, Math.round(ws.weight * wRatio * 10) / 10);
          else if (prevWs.weight > 0) ws.weight = scaledTop;
          ws.reps = si === 0 ? baseMin : si === curEx.workSets.length - 1 ? baseMax : si % 2 === 1 ? baseMax : baseMin;
        }
        if (Array.isArray(curEx.warmupSets) && curEx.warmupSets.length > 0 && prevOldTop > 0 && scaledTop > 0 && scaledTop !== prevOldTop) {
          const wuRatio = scaledTop / prevOldTop;
          curEx.warmupSets = curEx.warmupSets.map((ws: any) => ({
            ...ws,
            ...(Number.isFinite(Number(ws?.load)) ? { load: Math.max(0, Math.round(Number(ws.load) * wuRatio * 2) / 2) } : {}),
            ...(Number.isFinite(Number(ws?.weight)) ? { weight: Math.max(0, Math.round(Number(ws.weight) * wuRatio * 2) / 2) } : {}),
          }));
        }
        if (curEx.repsRange && curEx.repsRange.length === 2) {
          curEx.repsRange = [baseMin, baseMax];
        }
      }
    }
  }

  const rationale: string[] = [
    `Сплит «${pattern.name}» (${pattern.rotationDays}дн ротация, ${ruCount(pattern.sessionsPerRotation, RU_SESSIONS)})`,
    `Уровень ${level}, цель ${input.goal}, ${input.weeks} нед`,
    `Объём ${input.volumeGoal || 'MAV'}: ` +
      Object.entries(muscleVolumeRotation)
        .map(([m, v]) => `${m}=${v}`)
        .join(', '),
    ...(specSchedule.active
      ? [`Специализация (блоки): ${specializationScheduleText(specSchedule)}`]
      : [`Специализация: нет`]),
    `Фазовая периодизация (distributePhases): накопление → интенсификация${deloadFreq > 0 ? ' → разгрузка (deload)' : ''} (RIR по фазе + волна); вес = workMax×%1RM(RIR)`,
    `Прогрессия весов: double_progression (prescribeLoad) — еженедельный рост от недели к неделе с учётом фазы.`,
    `Ротация упражнений: накапливает использованные весь план — недели получают РАЗНЫЕ упражнения (пока пул не исчерпан, затем fallback).`,
    `S-MRV: автоматический кап объёма на основе бюджета утомления сессии + потолок по MRV мышцы.`,
    ...(pedAdapt
      ? [
          `PED-адаптация: MRV×${pedAdapt.combinedMrvMultiplier.toFixed(2)}, восстановление×${pedAdapt.combinedRecoveryMultiplier.toFixed(2)}${pedAdapt.activePEDs.length > 0 ? ' (' + pedAdapt.perPED.map((p) => `${p.ped}${p.dose > 0 ? ' ' + p.dose : ''}`).join(' + ') + (pedAdapt.courseIntensity !== 'moderate' ? ', ' + pedAdapt.courseIntensity : '') + ')' : ''}`,
        ]
      : []),
    ...(injuries.length > 0
      ? [
          `Травмы (per-week по дате плана${input.planStartWeek ? ` со старта ${input.planStartWeek}` : ''}): исключены ${[...new Set(injuries.filter((i) => i.exclude !== false).map((i) => i.muscle))].join(', ') || '—'}; градация ${[...new Set(injuries.filter((i) => i.exclude === false).map((i) => i.muscle))].join(', ') || '—'} — упражнения заменяются на безопасные альтернативы с пониженным весом/объёмом.`,
        ]
      : []),
    // P0-7: ACWR cautions
    ...(acwrCaution
      ? [
          `⚠ ACWR=${acwrRatio.toFixed(2)} — зона осторожности (1.3-1.5). Рассмотрите снижение объёма или разгрузочную неделю.`,
        ]
      : []),
    ...(acwrDanger
      ? [`🚨 ACWR=${acwrRatio.toFixed(2)} — опасная зона (>1.5). Принудительная разгрузка каждые 3 нед.`]
      : []),
    // P1-2: bro_5 warning
    ...(pattern.id === 'bro_5'
      ? [
          `⚠ Bro Split 5×/нед — низкая частота 1×/нед на группу; ≥2×/нед результативнее для натуралов (Schoenfeld 2018 мета-анализ).`,
        ]
      : []),
  ];
  if (inputWarnings.length > 0) {
    rationale.push(`⚠ Вход нормализован: ${inputWarnings.join(' ')}`);
  }

  const basePlan: BBPlan = { pattern, weeks, rotationMuscleVolume: muscleVolumeRotation, rationale, volumeTargets };
  // Баланс мышц — проф-отчёт + автоправка (не только rationale, но и объём)
  try {
    const weeklyAgg = aggregateBBVolume(weeks[0]?.sessions || []);
    const effMap: Record<string, { effectiveSets: number }> = {};
    for (const [k, v] of Object.entries(weeklyAgg)) effMap[k] = { effectiveSets: (v as any).effectiveSets };
    const bal = computeMuscleBalance(effMap, {
      specTargets: [...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])],
    });
    if (bal.issues.length) {
      rationale.push(
        ...bal.issues.map(
          (s) =>
            `⚖️ Баланс: ${s} (ratio ${Object.entries(bal.ratios)
              .map(([kk, vv]) => `${kk}=${vv}`)
              .join(', ')})`,
        ),
      );
      // Автоправка: chest/back >1.3 → +2 сета спине, quad/ham → +2 отстающей.
      // Аудит 2026-09: если перекос создан ЦЕЛЬЮ акцента (специализация/слабая
      // группа), автоправка не применяется — иначе движок воевал с выбором
      // пользователя (спина-цель → «добавьте жимов» → +MRV груди).
      const balTargets = new Set<string>(
        [...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])].map((x) => collapseKey(x)),
      );
      const balTargeted = (m: string) => balTargets.has(collapseKey(m)) || [...balTargets].some((t) => t === m);
      if (bal.ratios['chest/back'] > 1.3 && mrvByMuscle['back'] && !balTargeted('chest'))
        mrvByMuscle['back'] = Math.round(mrvByMuscle['back'] * 1.15);
      if (bal.ratios['chest/back'] < 0.7 && mrvByMuscle['chest'] && !balTargeted('back'))
        mrvByMuscle['chest'] = Math.round(mrvByMuscle['chest'] * 1.15);
      if (bal.ratios['quad/ham'] > 1.5 && mrvByMuscle['hamstrings'] && !balTargeted('quads'))
        mrvByMuscle['hamstrings'] = Math.round(mrvByMuscle['hamstrings'] * 1.2);
      if (bal.ratios['quad/ham'] < 0.66 && mrvByMuscle['quads'] && !balTargeted('hamstrings'))
        mrvByMuscle['quads'] = Math.round(mrvByMuscle['quads'] * 1.2);
    }
  } catch (e) {
    console.warn('[BB] автоправка баланса (MRV) пропущена:', e);
  }
  if (pedAdapt) {
    basePlan.pedAdaptation = {
      combinedMrvMultiplier: pedAdapt.combinedMrvMultiplier,
      combinedRecoveryMultiplier: pedAdapt.combinedRecoveryMultiplier,
      activePEDs: pedAdapt.activePEDs,
      pedDoses: pedAdapt.pedDoses,
      risks: pedAdapt.risks,
    };
  }
  let finalPlan = basePlan;
  // PED-гейты схем — ДО пост-обработки и финализации (FST-7 7-in-1, соло-запрет).
  // Полный meth-overlay с rationale — позже (methForGates переиспользуем).
  const parseMethDoseEarly = (v: unknown): number => {
    if (typeof v === 'number') return v;
    if (v == null) return 0;
    return (
      parseFloat(
        String(v)
          .replace(',', '.')
          .replace(/[^0-9.]/g, ''),
      ) || 0
    );
  };
  const pedsForMethEarly: any[] = suppressPed
    ? []
    : pedAdapt?.activePEDs ||
      (onCourse
        ? (Object.keys(input.pedDoses || {}).filter((k) => parseMethDoseEarly((input.pedDoses as any)[k]) > 0) as any)
        : []);
  const hasAnyPedInput =
    !suppressPed &&
    (pedsForMethEarly.length > 0 ||
      (!!input.pedDoses && Object.values(input.pedDoses).some((v) => parseMethDoseEarly(v) > 0)));
  // Волна-3.3: реальная фаза плана для rep-схем (было жёстко 'accumulation' —
  // dc_rp/cluster были недостижимы). Планы без intensification/peaking → accumulation.
  const schemePhase: BBPhase = phaseDist.some((pd) => pd.phase === 'peaking')
    ? 'peaking'
    : phaseDist.some((pd) => pd.phase === 'intensification')
      ? 'intensification'
      : 'accumulation';
  const methForGates: any = hasAnyPedInput
    ? recommendPEDMethodology({
        peds: pedsForMethEarly,
        pedDoses: pedAdapt?.pedDoses || input.pedDoses || {},
        level,
        goal: input.goal,
        focus: input.trainingFocus,
        targetMuscles: specRes?.active ? specRes.targets : [],
        totalWeeks: input.weeks,
        phaseOverride: input.pedPhaseOverride || 'auto',
        phase: schemePhase,
        estradiolPgMl: input.estradiolPgMl,
        bfrAllowed: !!input.bfrMode,
      })
    : null;
  const lowE2JointGuard = Number.isFinite(input.estradiolPgMl) && (input.estradiolPgMl as number) < 15;
  const soloInsulinGate = !!methForGates?.insulinSafety?.soloWithoutAasGh;
  // FST-7 7-in-1 гейт (Rambod — только enhanced без joint-проблем) + запрет
  // при соло-инсулине (7 сетов до отказа без анаболической базы = травма и жир).
  // Не прошёл — volumeScheme даунгрейдится до standard; output несёт ЧЕСТНЫЙ
  // actual (UI показывает selected vs actual), inputSnapshot — выбор юзера.
  let effVolumeScheme = input.volumeScheme;
  const schemeDowngradeNotes: string[] = [];
  // Итерация A (M-1): «FST-7» в селекторе методики — это протокол, а не только
  // порядок. Раньше 7-сетовый финишер включался лишь при явном выборе схемы
  // объёма, т.е. методика обещала больше, чем делала. Теперь методика включает
  // схему fst7, если пользователь не выбрал другую (gvt/gironda остаются его
  // явным выбором). Все гейты (enhanced/joint-guard/соло-инсулин) ниже сохраняются.
  const methSpecForScheme = methodologySpecFor(effMethodology);
  if (methSpecForScheme.impliedVolumeScheme === 'fst7' && (!input.volumeScheme || input.volumeScheme === 'standard')) {
    effVolumeScheme = 'fst7';
  }
  if (effVolumeScheme === 'fst7') {
    if (isPctPhase || isCruisePhase) {
      effVolumeScheme = 'standard';
      schemeDowngradeNotes.push(
        `🛡️ Фаза ${isPctPhase ? 'ПКТ' : 'Круиз'}: FST-7 отключён для защиты восстановления (в т.ч. без legacy 5+2). Схема: standard.`,
      );
    } else if (soloInsulinGate) {
      effVolumeScheme = 'standard';
      schemeDowngradeNotes.push(
        '⛔ FST-7 запрещён: соло-инсулин без AAS/GH — 7 сетов до отказа без анаболической базы (травма + жир вместо мышц). Схема: standard.',
      );
    } else if (level !== 'enhanced' || methForGates?.jointGuard || lowE2JointGuard) {
      effVolumeScheme = 'standard';
      schemeDowngradeNotes.push(
        `⛔ FST-7 7-in-1: только enhanced без joint-guard (уровень ${level}${methForGates?.jointGuard || lowE2JointGuard ? ', joint-guard активен' : ''}). Схема: standard.`,
      );
    } else if (methSpecForScheme.impliedVolumeScheme === 'fst7' && input.volumeScheme !== 'fst7') {
      schemeDowngradeNotes.push(
        '🎛 Методика FST-7 включает схему объёма FST-7: основная мышца дня получает 7-сетовый финишер (RIR 2, отдых 40 с). Сеты финишера не добавляются сверху — они перераспределяются с других упражнений этой мышцы в той же неделе (пол 3 у базы / 2 у изоляции), поэтому недельный объём мышцы не растёт.',
      );
    }
  } else if (effVolumeScheme === 'gvt' || effVolumeScheme === 'gironda') {
    const schemeName = effVolumeScheme === 'gvt' ? 'GVT 10×10' : 'Gironda 8×8';
    if (isPctPhase || isCruisePhase) {
      effVolumeScheme = 'standard';
      schemeDowngradeNotes.push(
        `🛡️ Фаза ${isPctPhase ? 'ПКТ' : 'Круиз'}: объёмная схема ${schemeName} отключена для защиты восстановления. Схема: standard.`,
      );
    } else if (level !== 'advanced' && level !== 'enhanced') {
      effVolumeScheme = 'standard';
      schemeDowngradeNotes.push(
        `⛔ ${schemeName}: классическая схема высокой плотности доступна с уровня advanced/enhanced (уровень ${level}). Схема: standard.`,
      );
    }
  } else if ((isPctPhase || isCruisePhase) && effVolumeScheme && effVolumeScheme !== 'standard') {
    effVolumeScheme = 'standard';
    schemeDowngradeNotes.push(
      `🛡️ Фаза ${isPctPhase ? 'ПКТ' : 'Круиз'}: объёмная схема ${input.volumeScheme} отключена для защиты восстановления.`,
    );
  }
  if (methDowngradeNotes.length) schemeDowngradeNotes.unshift(...methDowngradeNotes);
  // DC rest-pause при соло-инсулине: явный выбор техники снимается (нет базы
  // для отказных rest-pause). Авто-назначение rest_pause в финализаторе гасится
  // флагом soloInsulin (см. finalize options).
  // Явный 'none' — это запрет техник, а не «не задано». Раньше он превращался
  // в undefined, и finalize/applyPostPhase навешивали дефолтные drop-set'ы.
  let effIntensityTechnique: IntensityTechnique | undefined = input.intensityTechnique;
  if (soloInsulinGate && input.intensityTechnique === 'rest_pause') {
    effIntensityTechnique = 'none';
    schemeDowngradeNotes.push(
      '⛔ Соло-инсулин: rest-pause (DC) отключён — отказные техники без анаболической базы запрещены. Техника: выкл.',
    );
  }
  if ((isPctPhase || isCruisePhase) && effIntensityTechnique && effIntensityTechnique !== 'none') {
    effIntensityTechnique = 'none';
    schemeDowngradeNotes.push(
      `🛡️ Фаза ${isPctPhase ? 'ПКТ' : 'Круиз'}: отказные техники отключены для защиты ЦНС и восстановления.`,
    );
  }
  const fst7Seven =
    effVolumeScheme === 'fst7' &&
    level === 'enhanced' &&
    !methForGates?.jointGuard &&
    !lowE2JointGuard &&
    !soloInsulinGate &&
    !isPctPhase &&
    !isCruisePhase;
  // Волна-3.12: VBT в генерацию — потеря скорости режет объём/RIR (см. input.vbt).
  let vbtRec: ReturnType<typeof bbVbtRecommendation> | null = null;
  let vbtReg: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number } | null = null;
  if (input.vbt && Number.isFinite(input.vbt.bestVelocity) && Number.isFinite(input.vbt.lastVelocity)) {
    vbtRec = bbVbtRecommendation(
      input.vbt.lift || '',
      input.vbt.bestVelocity,
      input.vbt.lastVelocity,
      input.vbt.weightKg,
      {
        goal: input.goal === 'strength_mass' ? 'strength' : 'mass',
      },
    );
    if (vbtRec.lossPct >= 40) vbtReg = { volumeMultiplier: 0.8, topSetPctMultiplier: 1, rirShift: 2 };
    else if (vbtRec.lossPct >= 25) vbtReg = { volumeMultiplier: 0.9, topSetPctMultiplier: 1, rirShift: 1 };
  }
  const mergeAutoReg = (
    base?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number; deload?: boolean },
    extra?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number; deload?: boolean } | null,
  ) => {
    if (!base && !extra) return undefined;
    if (!extra) return base;
    if (!base) return extra;
    return {
      volumeMultiplier: Math.min(base.volumeMultiplier, extra.volumeMultiplier),
      topSetPctMultiplier: base.topSetPctMultiplier,
      rirShift: Math.max(base.rirShift, extra.rirShift),
      deload: !!base.deload || !!extra.deload,
    };
  };
  const effAutoReg = input.autoRegResult ? mergeAutoReg(input.autoRegResult, vbtReg) : input.autoRegResult;
  // Применяем пост-обработку (техники/фидеры/авто-делод/загрузка/авторег) внутри buildBBPlan,
  // чтобы оба вызывающих пути (BbAutoConstructor и TrainingConstructor) получали результат.
  // Условие покрывает ВСЕ признаки, а не только technique/weakPoints — иначе loadStrategy
  // и autoDeload теряются (баг: dfa8842fb убрал дубль-вызов из BbAutoConstructor, но не расширил guard).
  if (
    (effIntensityTechnique && effIntensityTechnique !== 'none') ||
    weakPoints.length > 0 ||
    input.loadStrategy ||
    input.autoDeload ||
    effAutoReg ||
    // Аудит 2026-09: выбранный тип разгрузки должен работать и без остальных
    // опций (иначе neural/mini/full_rest на плановых deload-неделях не применялись).
    (input.deloadType && String(input.deloadType) !== 'pump' && String(input.deloadType) !== 'разгрузка')
  ) {
    finalPlan = applyPostPhaseProcessing({
      plan: basePlan,
      totalWeeks: input.weeks,
      workMax,
      loadStrategy: input.loadStrategy,
      autoDeload: input.autoDeload,
      deloadType: input.deloadType,
      acwrRatio,
      autoRegResult: effAutoReg,
      skipPhaseRedistribution: true,
      intensityTechnique: effIntensityTechnique,
      weakPoints: weakPoints.length > 0 ? weakPoints : undefined,
      level,
      skipDoubleProgressionApplied: input.loadStrategy === 'double_progression',
    } as any);
  }
  const pedMrvMult = pedAdapt?.combinedMrvMultiplier ?? 1;
  // P0-5 (audit 2026-07): лабораторная коррекция MRV.
  // labMrvMultiplier (0.7-1.0) от labTrainingAdjust(linked.labAnalysis).mrvMultiplier:
  // ALT↑/CRP↑/HCT↑/почечный стресс/низкий тестостерон → снижение допустимого объёма.
  // Применяется ПОСЛЕ PED-множителя (PED повышает MRV, лаборатория снижает — независимые оси).
  const labMult = input.labMrvMultiplier ?? 1;
  const effectiveMrvMult = pedMrvMult * labMult;
  if (labMult < 1) {
    rationale.push(
      `🧪 Лабораторная коррекция: MRV ×${labMult.toFixed(2)} (печень/почки/воспаление/гормоны) → эффективный MRV-множитель ×${effectiveMrvMult.toFixed(2)}.`,
    );
  }
  // P2-6 (аудит 2026-11): предупреждения лаборатории и заметка по интенсивности —
  // это информация о здоровье и о том, как читать план, а не часть коррекции MRV.
  // Раньше они выводились только внутри `labMult < 1`, поэтому при нейтральной
  // лаборатории (или при предупреждении, не дошедшем до снижения MRV) пользователь
  // их вообще не видел.
  if (input.labWarnings && input.labWarnings.length > 0) {
    rationale.push(...input.labWarnings.map((w) => `⚠ ${w}`));
  }
  if (input.labIntensityNote) {
    rationale.push(`🧪 Интенсивность: ${input.labIntensityNote}`);
  }
  // PRO: cross-mesocycle continuity — отчёт о прогрессии
  if (mesoProgression) {
    const musclesProgressed = Object.keys(mesoProgression.weightProgression).length;
    const avgDelta =
      musclesProgressed > 0
        ? Math.round(
            (Object.values(mesoProgression.weightProgression).reduce((s, v) => s + v, 0) / musclesProgressed) * 10,
          ) / 10
        : 0;
    rationale.push(
      `🔗 Cross-mesocycle: веса +${avgDelta} кг (${ruCount(musclesProgressed, RU_MUSCLES)}), объём +${Object.values(mesoProgression.volumeDelta).filter((v) => v > 0).length} групп, ротация ${mesoProgression.previousExercises.length} упр.`,
    );
    if (mesoProgression.needsDeload) {
      rationale.push(
        `⚠ Cross-mesocycle: предыдущий мезо был длинным/объёмным — рекомендуется deload-неделя в начале нового плана.`,
      );
    }
  }
  // Cross-day weakPoints compensation: если слабая группа получает < MEV за неделю (потому что
  // не входит ни в один дневной тег), добавить feeder-сет в ближайший релевантный день.
  finalPlan =
    weakPoints.length > 0 || allSpecTargets.length > 0
      ? compensateCrossDayWeakPoints(
          finalPlan,
          [...new Set([...weakPoints, ...allSpecTargets])],
          level,
          workMax,
          eqList,
          effectiveMrvMult,
          avAxial,
          phaseByWeek as any,
          exclIds,
          effMobilityRestrictions,
          excludedMuscles,
          input.bodyweightCapability,
          input.allowStrengthLifts,
          input.bannedPatterns,
        )
      : finalPlan;
  // Final re-sort: compensateCrossDayWeakPoints may have added feeders that break grouping
  for (const w of finalPlan.weeks) {
    for (const s of w.sessions) {
      // ━━━ ДЕДУПЛИКАЦИЯ ━━━
      // 1. Точные дубликаты по имени
      const seenNames = new Set<string>();
      s.exercises = s.exercises.filter((e) => {
        const n = (e.exerciseName || e.name || '').toLowerCase();
        if (seenNames.has(n)) return false;
        seenNames.add(n);
        return true;
      });
      // 2. Дубликаты по паттерну (5 ягодичных мостов → оставить 2)
      const PER_MUSCLE_MAX: Record<string, number> = {
        glutes: 3,
        hamstrings: 3,
        quads: 4,
        chest: 4,
        back: level === 'enhanced' && (input.trainingYears ?? 0) >= 3 ? 8 : 4,
        shoulders: 3,
        biceps: 3,
        triceps: 3,
        calves: 2,
        abs: 3,
        traps: 2,
        forearms: 2,
        core: 2,
        lower_back: 2,
      };
      const perMuscleCount: Record<string, number> = {};
      // 3. Подсчёт similarity: "ягодичный мост на скамье" ~ "ягодичный мост на полу" → один паттерн
      const patternOf = (name: string): string => {
        const n = name.toLowerCase();
        if (/пуловер|pullover|пулов|прям.*рук|straight.*pull/i.test(n)) return 'pullover';
        if (/ягодичн.*мост|hip.?thrust|glute.?bridge/i.test(n)) return 'hip_thrust';
        if (/сгибан.*ног|leg.?curl/i.test(n)) return 'leg_curl';
        if (/разгибан.*ног|leg.?ext/i.test(n)) return 'leg_ext';
        if (/выпад|lunge|болгар|реверанс/i.test(n)) return 'lunge';
        if (/присед|squat/i.test(n) && !/над голов|overhead|пистол/i.test(n)) return 'squat';
        if (/жим.*ног|leg.?press/i.test(n)) return 'leg_press';
        if (/жим.*лёж|bench.*press/i.test(n) && !/наклон|incline/i.test(n)) return 'bench_press';
        if (/жим.*наклон|incline.*press/i.test(n)) return 'incline_press';
        if (/развод|fly|сведен|пек.?дек|butterfly|кроссовер/i.test(n)) return 'fly';
        // Подтягивание и верхний блок — один функциональный vertical-pull
        // паттерн. Разный хват не делает их двумя независимыми слотами.
        if (/подтяг|pull.?up|chin|тяга.*верхн.*блок|lat.?pull|пуллдаун|верхн.*блок/i.test(n)) return 'vertical_pull';
        if (/тяга.*лиц|face.?pull/i.test(n)) return 'face_pull';
        if (/тяга|row|йейтс|seal|пендл/i.test(n) && !/подтяг|лиц|резин|пуловер|pullover/i.test(n)) return 'row';
        if (/шраг/i.test(n)) return 'shrug';
        if (/молот|hammer/i.test(n)) return 'hammer_curl';
        if (/подъём.*бицепс|сгибан.*бицепс|сгибан.*рук|curl/i.test(n)) return 'biceps_curl';
        if (/жим.*узк|close.?grip|jm-?жим|jm.?press/i.test(n)) return 'tricep_compound';
        if (/француз|overhead|из.?за голов|french/i.test(n)) return 'tricep_overhead';
        if (/pushdown|канат|блок.*трицепс|трицепс.*блок/i.test(n)) return 'tricep_pushdown';
        if (/разгибан.*трицепс|tricep/i.test(n)) return 'tricep_ext';
        if (
          /жим.*армейск|жим.*standing|жим.*сидя|arnold|арнольд|жим.*гантел.*стоя|жим.*гантел.*сидя|ohp|жим.*смите.*сидя/i.test(
            n,
          )
        )
          return 'shoulder_press';
        if (/лэндмайн|landmine/i.test(n)) return 'landmine_press';
        if (/мах|raise|отведен|разведен/i.test(n) && /наклон|задн|rear/i.test(n)) return 'rear_delt';
        if (/мах|raise|в сторон|lateral/i.test(n)) return 'lateral_raise';
        if (/подъём.*носк|calf/i.test(n)) return 'calf_raise';
        if (/сгибан.*запяст|разгибан.*кист|сгибан.*предплеч|forearm|wrist/i.test(n)) return 'forearm';
        if (/скручив|crunch/i.test(n)) return 'crunch';
        if (/отжиман.*брус|dip/i.test(n)) return 'dips';
        return n; // уникальное имя = уникальный паттерн
      };
      const perPatternCount: Record<string, number> = {};
      // ★ C: Малые мышцы — макс 1 упражнение одного паттерна (достаточно),
      // крупные — макс 2 (разные углы жима/тяги — нормально), изоляция всегда 1
      const SINGLE_PATTERN_MUSCLES = new Set([
        'glutes',
        'calves',
        'traps',
        'forearms',
        'abs',
        'biceps',
        'triceps',
        'shoulders',
        'delt_front',
        'delt_mid',
        'delt_rear',
      ]);
      const ISOLATION_PATTERNS = new Set([
        'fly',
        'pullover',
        'leg_ext',
        'leg_curl',
        'calf_raise',
        'lateral_raise',
        'rear_delt',
        'hammer_curl',
        'biceps_curl',
        'tricep_ext',
        'tricep_overhead',
        'tricep_pushdown',
        'tricep_compound',
        'forearm',
        'crunch',
        'shrug',
        'face_pull',
        'hip_thrust',
        'dips',
      ]);
      s.exercises = s.exercises.filter((e) => {
        const m = collapseKey(e.muscle || '');
        const name = e.exerciseName || e.name || '';
        const pat = patternOf(name);
        const muscleCap = PER_MUSCLE_MAX[m] ?? 4;
        // Кап по паттерну: изоляция всегда 1 (3 пуловера/3 разгибания — ужас), вертикаль спины 1 (2 для опытных enhanced), иначе 1 для малых, 2 для крупных компаундов (3 для спины у опытных)
        let patMax = 2;
        if (ISOLATION_PATTERNS.has(pat)) patMax = 1;
        else if (m === 'back' && (pat === 'vertical_pull' || pat === 'pulldown' || pat === 'pullup'))
          patMax = level === 'enhanced' && (input.trainingYears ?? 0) >= 3 ? 2 : 1;
        else if (m === 'back' && pat === 'row')
          patMax = level === 'enhanced' && (input.trainingYears ?? 0) >= 3 ? 3 : 2;
        else if (SINGLE_PATTERN_MUSCLES.has(m)) patMax = 1;
        else patMax = 2;
        const patKey = m + ':' + pat;
        const curPat = perPatternCount[patKey] || 0;
        if (curPat + 1 > patMax) return false;
        const curMuscle = perMuscleCount[m] || 0;
        if (curMuscle + 1 > muscleCap) return false;
        perPatternCount[patKey] = curPat + 1;
        perMuscleCount[m] = curMuscle + 1;
        return true;
      });
      // Re-sort после дедупликации (с сохранением методики пользователя — pre_exhaust/post_exhaust).
      // Ранее здесь вызывался orderSessionExercises БЕЗ methodology, что сбрасывало pre_exhaust
      // обратно в compound_first — выбор методики в UI не имел эффекта на финальный порядок.
      const reordered = arrangeSupersetBlocks(
        orderSessionExercises(s.exercises, {
          sessionTag: s.sessionTag || '',
          methodology: effMethodology,
          goal: input.goal,
          priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          interleave: shouldInterleave(s.sessionTag, s.exercises),
          axialAware: /Legs|Lower|Glute|FullBody/i.test(s.sessionTag || ''),
        }),
      );
      s.exercises.length = 0;
      s.exercises.push(...reordered);
      // P0-1: итоговый кап — профессиональный предел 6-10 упражнений на сессию.
      // Раньше: max(9, min(13, muscles×2)) → FullBody (6 мышц × 2 = 12, cap 12) = 19 упражнений!
      // Теперь: max(6, min(10, muscles+2)) → FullBody (6+2=8) = 8 упражнений. Профессионал
      // ставит 6-8 упражнений в полный день, 4-6 в специализированный.
      const sessMuscleCount = new Set(s.exercises.map((e) => collapseKey(e.muscle))).size;
      const highVolumeEnhanced = level === 'enhanced' && (input.trainingYears ?? 0) >= 3;
      const finalCap = highVolumeEnhanced
        ? Math.max(10, Math.min(16, sessMuscleCount + 7))
        : Math.max(6, Math.min(10, sessMuscleCount + 2));
      const workingInS = s.exercises.filter((e: any) => !e.warmupActivator);
      if (workingInS.length > finalCap) {
        let keptW = 0;
        const capped = s.exercises.filter((e: any) => {
          if (e.warmupActivator) return true;
          if (keptW < finalCap) {
            keptW += 1;
            return true;
          }
          return false;
        });
        s.exercises.length = 0;
        s.exercises.push(...capped);
      }
      // P0-1: финальная гарантия arms — ПОСЛЕ всех обрезок (exCap, finalCap, dedup).
      // Если biceps/triceps были отрезаны — добавляем принудительно 1 упражнение на каждое.
      // Объёмные схемы (GVT/FST-7/8×8) — исключение: схема САМА даёт рукам
      // концентрированный объём (GVT-10), а лишние guarantee-изоляты раздувают
      // direct за кап — cap-adjust потом срезает GVT-пятёрки (pro-methods-levels).
      // PPL-минимумы при схемах держат отдельные топ-апы финализатора.
      // P2-2 (аудит 2026-11): активность схемы объёма определяется ЭФФЕКТИВНОЙ схемой.
      // `effVolumeScheme` (объявлена выше, ~4614) понижается до 'standard', когда схема
      // недоступна (fst7 — только enhanced; гейты jointGuard/соло-инсулин). Раньше здесь
      // читался сырой `input.volumeScheme`, и при таком понижении добивка мышц дня
      // выключалась на пустом месте.
      const schemeActive = (effVolumeScheme || 'standard') !== 'standard';
      const wPhaseArm = String((w as any).phase || '').toLowerCase();
      const skipArmGuarantee = schemeActive || wPhaseArm === 'deload' || !!(w as any).deload || !!(w as any).taper || !!(w as any).taperApplied;
      const wExclArm = expandExcludedMusclesSet((w as any).excludedMuscles ?? [...permanentlyExcludedMuscles]);
      const dayMusclePlans = skipArmGuarantee ? [] : dedupeMuscles(s.sessionTag, wExclArm);
      const dayArmMuscles = new Set(dayMusclePlans.filter((mp) => ARM_MUSCLES_SET.has(mp.group)).map((mp) => mp.group));
      if (dayArmMuscles.size > 0) {
        const presentM = new Set(s.exercises.map((e) => e.muscle));
        const wPhase = phaseByWeek.get(w.week) || 'accumulation';
        for (const m of dayArmMuscles) {
          if (presentM.has(m)) continue;
          // Найти изоляцию на эту мышцу в каталоге
          const armPred = (strict: boolean) => (e: any) => {
            const mg = collapseKey(trueMuscleOf(e) || e.group || '');
            if (mg !== m) return false;
            if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
            if (isBBJunk(e) || isInappropriateBB(e)) return false;
            if (isPoolPolicyBlocked(e, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
            if (!isBodyweightCapable(e, input.bodyweightCapability)) return false;
            if (!equipmentAllows(eqList, e.equipment)) return false;
            return isCandidateAllowed(e, {
              level,
              strictLevel: strict,
              equipment: eqList,
              excludedExercises: exclIds,
              avoidAxialLoad: avAxial,
              mobilityRestrictions: effMobilityRestrictions,
              maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
            });
          };
          let pool = (EXERCISE_CATALOG as any[]).filter(armPred(true));
          if (!pool.length) pool = (EXERCISE_CATALOG as any[]).filter(armPred(false));
          if (!pool.length) continue;
          const fData = pool[0];
          const fName = fData.name || fData.id;
          const fBase = (workMax as any)[m] || DEFAULT_WORKMAX[m] || 50;
          // FullBody: гарантия чинит ЧАСТОТУ (присутствие 2×/нед), не объём —
          // 2 сетов достаточно (пол-инвариант, Schoenfeld 2×). 3 сета в каждом
          // FB-дне раздувают руки +6/нед → eff вылетает за кап и cap-adjust
          // срезает GVT-пятёрки (pro-methods-levels). Остальные сплиты — 3.
          const armSets = /FullBody/i.test(s.sessionTag || '') ? 2 : 3;
          const pcfg = resolveBBPhaseConfig(wPhase, input.trainingFocus);
          const armReps = Math.round((pcfg.repRange[0] + pcfg.repRange[1]) / 2) + 2;
          const armWeight = Math.round(fBase * pcfg.intensityMultiplier * 0.88 * 10) / 10;
          s.exercises.push({
            muscle: m,
            name: fName,
            role: 'accessory' as const,
            character: 'памп' as DayCharacter,
            sets: armSets,
            repsRange: [pcfg.repRange[0] + 2, pcfg.repRange[1] + 5] as [number, number],
            rir: 3,
            workSets: Array.from({ length: armSets }, () => ({
              reps: armReps,
              rir: 3,
              weight: armWeight,
              tempo: pcfg.tempo,
              restSeconds: Math.max(45, pcfg.restBase - 30),
            })),
            exerciseName: fName,
            tempoSpec: pcfg.tempo,
            restSeconds: Math.max(45, pcfg.restBase - 30),
            comment: `🎯 Arm-guarantee: ${m} — P0-1 (arms защищены от обрезки exCap/finalCap/dedup).`,
            warmupSets: [],
            rationale: 'Arm guarantee: P0-1',
          });
        }
      }
    }
    // P0-2: финальный MRV-кап ПОСЛЕ всех модификаций (dedup, feeders, re-sort).
    // Раньше normalizeWeekMrv вызывался до compensateCrossDayWeakPoints/dedup,
    // и feeders/dedup могли добавить объём выше MRV.
    normalizeWeekMrv(w.sessions, mrvByMuscle, w.phase === 'deload' || !!w.deload, {
      level,
      trainingYears: input.trainingYears,
      onCourse,
    });
  }
  // P1-5: auto-MEV-feeder — мышцы с объёмом < MEV получают feeder в ближайший релевантный день.
  // Актуально для bro_5 (calves=2, glutes=4 при MEV=8) и других 1×/нед сплитов.
  // Берём первую неделю как образец (все недели одинаковы по структуре без weakPoints).
  if (finalPlan.weeks.length > 0) {
    const wk1 = finalPlan.weeks[0];
    const normLvl = normLevel(level);
    // P2-1 (аудит 2026-11): feeder добивает НЕДЕЛЬНЫЙ MEV, но тапер-неделя снижена
    // намеренно (снятие накопленной усталости). Авто-taper идёт ПОСЛЕ билдера и
    // жмёт каждое упражнение до `max(2, round(sets × mult))` — добавленное здесь
    // упражнение поднимает «пол» недели и ломает монотонность окна (замер
    // fullbody_3/8 нед: недели ×0.75 и ×0.50 после добивки плеч/икр стали 71 = 71,
    // P0-1 taper-сторож покраснел). Поэтому окно берём тем же правилом, что и
    // тайпер (`taperWindowOf`), и недели окна не добиваем вовсе.
    const taperWin = input.goal === 'strength_mass' ? taperWindowOf(finalPlan) : null;
    // P2-8 (аудит 2026-11): «плечи» считались по точному ключу `shoulders`, а пучки
    // дельт живут отдельными ключами (collapseKey намеренно их не схлопывает) —
    // неделя с 16 сетами дельт видела «3–6 плеч» и получала полный разрыв до MEV
    // поверх реальной работы. Групповой MEV «плеч» остаётся за финализатором
    // (`bbTopUpMuscle`: группа `shoulders`, комната сессии, защита доноров), а фидер
    // ядра больше не добивает группу вслепую: он добивает ОТСТАЮЩУЮ ГОЛОВКУ
    // (`delt_mid`/`delt_rear`) по её собственному MEV — тем же правилом имени, что и
    // отчёт объёма (`bbShoulderHeadOf`), — и только в свободное место сессии.
    // Передняя дельта не добивается: её MEV 0, объём дают жимы.
    const autoFeedMuscles = [
      'calves',
      'glutes',
      'abs',
      'forearms',
      'hamstrings',
      'delt_mid',
      'delt_rear',
      'biceps',
      'triceps',
    ];
    const shoulderFamily = new Set(['shoulders', 'delt_front', 'delt_mid', 'delt_rear']);
    for (const m of autoFeedMuscles) {
      const isDeltHead = m === 'delt_mid' || m === 'delt_rear';
      // BUG-FIX: auto-MEV-feeder НЕ должен добавлять упражнения для исключённых
      // травмами мышц (exclude=true) или в щадящем режиме (graded — объём
      // снижен намеренно) — иначе «legs exclude» возвращало ноги в план,
      // а щадящий режим раздувался до MEV. Травма «плечо» исключает и пучки.
      const blockedKeys = isDeltHead ? [m, 'shoulders'] : [m];
      if (blockedKeys.some((k) => excludedMuscles.has(k) || excludedMuscles.has(collapseKey(k)))) continue;
      if (gradedInjuries.some((inj) => blockedKeys.includes(collapseKey(inj.muscle)))) continue;
      const countsAs = (e: any): boolean => {
        if (!isDeltHead) return collapseKey(e.muscle) === m;
        if (bbShoulderHeadOf(e) === m) return true;
        // До нормализации задняя дельта может быть помечена `back`: считаем её
        // по названию движения, иначе неделя с 4 сетами задней дельты видит 2.
        return m === 'delt_rear' && isRearDeltNamed(e.name);
      };
      let weekSets = 0;
      for (const s of wk1.sessions) for (const e of s.exercises) if (countsAs(e)) weekSets += e.sets;
      const lm = getVolumeLandmarks(normLvl, m);
      if (!lm) continue;
      const isIgnoredBudget = IGNORE_BUDGET_MUSCLES.has(collapseKey(m)) || IGNORE_BUDGET_MUSCLES.has(m);
      const targetMEV = Math.round(lm.mev * (isIgnoredBudget ? 1.0 : effectiveMrvMult));
      if (!isDeltHead && weekSets >= targetMEV) continue;
      // Проверяем разрыв по каждой неделе отдельно (включая W2+, даже если W1 уложилась).
      // Найти ближайший день с этой мышцей (или совместимый тег)
      const allowedTags = WEAKPOINT_DAY_TAGS[m] ?? ['Legs', 'Lower', 'FullBody'];
      // Найти изоляцию на эту мышцу. Для пучка в каталоге метка группы — `shoulders`,
      // головку задаёт имя («махи» — средняя, «задняя/face pull» — задняя, «жим» —
      // передняя); без явного имени головки упражнение не берём, чтобы не добить
      // чужую головку.
      const feederPool = (EXERCISE_CATALOG as any[]).filter((e: any) => {
        const mg = collapseKey(trueMuscleOf(e) || e.group || '');
        if (mg !== (isDeltHead ? 'shoulders' : m)) return false;
        if (isDeltHead && bbShoulderHeadOf({ muscle: 'shoulders', name: e.name }) !== m) return false;
        if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
        if (isBBJunk(e) || isInappropriateBB(e)) return false;
        if (isPoolPolicyBlocked(e, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
        if (!isBodyweightCapable(e, input.bodyweightCapability)) return false;
        if (!equipmentAllows(eqList, e.equipment)) return false;
        return isCandidateAllowed(e, {
          level,
          strictLevel: false,
          equipment: eqList,
          excludedExercises: exclIds,
          avoidAxialLoad: avAxial,
          mobilityRestrictions: effMobilityRestrictions,
          maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
        });
      });
      if (!feederPool.length) continue;
      feederPool.sort((a, b) => (a.name?.length || 0) - (b.name?.length || 0));
      const fWeightKey = isDeltHead ? 'shoulders' : m;
      const fBase = (workMax as any)[fWeightKey] || DEFAULT_WORKMAX[fWeightKey] || 50;
      const feederWeight = Math.max(5, Math.round(fBase * 0.3 * 10) / 10);
      const perExCapM = 5;
      const fData = feederPool[0];
      const fName = fData.name || fData.id;
      const fData2 = feederPool[1] ?? null;
      const fName2 = fData2 ? fData2.name || fData2.id : null;
      // Свободное место сессии по лимитам уровня/режима (sessLimits): фидер
      // добавляет упражнение, только если оно не вытеснит чужую мышцу.
      const roomOf = (s: BBSession) => {
        const work = s.exercises.filter((e: any) => !(e as any).warmupActivator);
        const workSets = work.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        return { ex: sessLimits.maxExercises - work.length, sets: sessLimits.maxWorkingSets - workSets, work };
      };
      // Добавить feeder в каждую неделю
      for (let wIdx = 0; wIdx < finalPlan.weeks.length; wIdx++) {
        const w = finalPlan.weeks[wIdx];
        const wPhase = String((w as any).phase || '').toLowerCase();
        if (
          wPhase === 'deload' ||
          (w as any).deload ||
          (w as any).taper ||
          (w as any).taperApplied ||
          wPhase === 'peaking'
        )
          continue;
        if (taperWin && wIdx >= taperWin.start && wIdx < taperWin.end) continue;
        // Доноры специализации и tradeoff намеренно урезаны — фидер не должен возвращать им объём.
        const wkSpec = specResForWeekSchedule(specSchedule, w.week);
        if (wkSpec.active && !isSpecializationWeak(m, wkSpec) && !isSpecializationFocus(m, wkSpec)) continue;
        const wkTradeoff = tradeoffForWeek(specSchedule, w.week);
        if (wkTradeoff?.donorMuscles?.includes(m)) continue;
        const wkExclSet = expandExcludedMusclesSet((w as any).excludedMuscles || []);
        if (blockedKeys.some((k) => wkExclSet.has(k) || wkExclSet.has(collapseKey(k)))) continue;
        let wWeekSets = 0;
        for (const s of w.sessions) for (const e of s.exercises) if (countsAs(e)) wWeekSets += e.sets;
        const gap = targetMEV - wWeekSets;
        if (gap < 2) continue;
        const fTempo = tempoFor('памп', undefined, phaseByWeek.get(w.week) || 'accumulation');
        const useTwoEx = !isDeltHead && gap > perExCapM && !!fName2;
        const setsPerEx = useTwoEx ? Math.ceil(gap / 2) : Math.min(gap, perExCapM);
        const newFeeder = (sets: number, second: boolean) => ({
          // P2-8 (аудит 2026-11): метка ГРУППЫ, не головки. Головку однозначно
          // задаёт имя упражнения (bbShoulderHeadOf), а отдельная метка
          // delt_mid/delt_rear добавляет в день НОВЫЙ ключ мышцы — и меняет
          // бюджет финального фита: сумма guard'ов дня 79→85, scale 0.759→0.706,
          // трапеции 6→5 и пресс 13→10 (замер upper_lower_4/enhanced). Плечи и
          // так живут одной группой в guard/кап-бюджете, поэтому метка группы.
          muscle: isDeltHead ? 'shoulders' : m,
          name: second ? fName2 : fName,
          role: 'accessory' as const,
          character: 'памп' as DayCharacter,
          sets,
          repsRange: [15, 20] as [number, number],
          rir: 3,
          workSets: Array.from({ length: sets }, () => ({
            reps: 18,
            rir: 3,
            weight: feederWeight,
            tempo: fTempo.notation,
            restSeconds: 30,
          })),
          exerciseName: second ? fName2 : fName,
          tempoSpec: fTempo.notation,
          restSeconds: 30,
          comment: `Auto-MEV-feeder${second ? ' (2)' : ''} для ${m}: ${sets}×15-20 RIR 3 @${feederWeight}кг (недельный объём ${wWeekSets} < MEV ${targetMEV}).`,
          warmupSets: [],
          rationale: second ? 'MEV coverage: auto-feeder (2-е упражнение).' : 'MEV coverage: auto-feeder.',
        });
        if (!isDeltHead) {
          // P2-8 (аудит 2026-11): поведение фидера для НЕ-плечевых мышц сохранено
          // 1:1 (первая подходящая сессия дня, setsPerEx сетов, без учёта свободного
          // места). Аудит касается только подсчёта плеч/пучков: room-гейт для
          // остальных мышц сдвигал калибровку объёма — замер upper_lower_4/enhanced:
          // грудь 15→18, пресс 10→6, предплечья 6→2, спина 31→30, трапеции 6→5.
          for (const s of w.sessions) {
            const tag = (s.sessionTag || '').toLowerCase();
            if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
            if (s.exercises.some((e) => e.name === fName)) continue;
            s.exercises.push(newFeeder(setsPerEx, false));
            if (useTwoEx && fName2 && !s.exercises.some((e) => e.name === fName2)) {
              s.exercises.push(newFeeder(gap - setsPerEx, true));
            }
            break;
          }
          continue;
        }
        // P2-8 (аудит 2026-11): добор ПУЧКА дельты идёт только в СВОБОДНОЕ место
        // сессии (roomEx / лимит сетов уровня-режима) и не сверх капа упражнений на
        // мышцу — иначе финальный кап и нормализация MRV срезают не добавленное, а
        // чужую мышцу (upper_lower_4/intermediate: трицепс 5→2 при добивке дельт).
        const exCap = MUSCLE_EX_CAP[m] ?? 4;
        const familyCap = MUSCLE_EX_CAP['shoulders'] ?? 4;
        // P2-8 (аудит 2026-11): «свободное место» — не только формальный остаток до
        // лимита, но и запас на АДДИТИВНЫЕ проходы финала (back-аллокация,
        // спец-частота, головки рук): они добивают день до cap и затем тримят любые
        // сеты, включая чужие. Замер upper_lower_4/enhanced: добивка вошла в день
        // 57/60, финал вырастил его до лимита, и трим снял 2 сета спины и 3 сета
        // пресса — «добивка в свободное место» обернулась потерей чужой работы.
        // Поэтому берём сет-место только при запасе ≥10% сета-бюджета дня.
        const headReserve = Math.max(2, Math.round(sessLimits.maxWorkingSets * 0.1));
        const slots: Array<{ s: BBSession; sets: number; ex: number }> = [];
        for (const s of w.sessions) {
          const tag = (s.sessionTag || '').toLowerCase();
          if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
          if (s.exercises.some((e) => e.name === fName)) continue;
          const room = roomOf(s);
          if (room.ex < 1 || room.sets - headReserve < 2) continue;
          if (room.work.filter((e) => countsAs(e)).length >= exCap) continue;
          if (isDeltHead && room.work.filter((e) => shoulderFamily.has(String(e.muscle || ''))).length >= familyCap)
            continue;
          slots.push({ s, sets: room.sets, ex: room.ex });
        }
        if (!slots.length) continue;
        slots.sort((a, b) => b.sets * 10 + b.ex - (a.sets * 10 + a.ex));
        // Пучок распределяем по всем подходящим дням недели, а не в один: финализатор
        // гарантирует среднюю/заднюю дельту в КАЖДОМ Push/Pull-дне, поэтому добитый
        // один день не отменял добавку в остальные (mid 8 → 14 после финализации).
        let need = gap;
        for (const slot of slots) {
          if (need < 2) break;
          const free = roomOf(slot.s).sets - headReserve;
          const add = Math.min(need, perExCapM, free);
          if (add < 2) continue;
          slot.s.exercises.push(newFeeder(add, false));
          need -= add;
        }
      }
    }
    // Финальный MRV-кап после auto-feeders
    for (const w of finalPlan.weeks)
      normalizeWeekMrv(w.sessions, mrvByMuscle, w.phase === 'deload' || !!w.deload, {
        level,
        trainingYears: input.trainingYears,
        onCourse,
      });
  }
  // MGF/IGF1 локальный слот (P2.9): цель специализации получает РЕАЛЬНЫЙ +1
  // памп-день/нед (частота физически, не комментарием) — 1 изоляция 2 сета
  // RIR 3 в сессию, где цели ещё нет. Инъекции — post-workout в дни цели
  // (dayMap пишет overlay по финальному плану).
  // Сторожа: только активные MGF/IGF1-дозы И активная специализация; deload
  // пропускаем; exclude/graded уважаем; MRV-кап и лимиты сессии не рвём
  // (нет комнаты — пропуск, не насилие).
  {
    const mgfDose = suppressPed ? 0 : parseMethDoseEarly((input.pedDoses as any)?.['MGF']);
    const igfDose = suppressPed ? 0 : parseMethDoseEarly((input.pedDoses as any)?.['IGF1']);
    const mgfActive = !suppressPed && (mgfDose > 0 || igfDose > 0);
    if (mgfActive && specRes?.active && (specRes.targets || []).length > 0 && finalPlan.weeks.length > 0) {
      for (const w of finalPlan.weeks) {
        if ((w as any).phase === 'deload' || (w as any).deload) continue;
        // Цели понедельно (явные блоки!), tradeoff-недели — вне слота
        // (трансфер доноров считается от построенного плана).
        if (tradeoffForWeek(specSchedule, (w as any).week)) continue;
        const wkExclMgf = expandExcludedMusclesSet((w as any).excludedMuscles || []);
        const weekTargets = hasExplicitSpecSchedule
          ? specResForWeekSchedule(specSchedule, (w as any).week).weak
          : specRes.targets || [];
        const mgfTargets = weekTargets.map((t: string) => collapseKey(t));
        if (!mgfTargets.length) continue;
        for (const tm of mgfTargets) {
          if (excludedMuscles.has(tm) || wkExclMgf.has(tm)) continue;
          if (gradedInjuries.some((inj) => collapseKey(inj.muscle) === tm)) continue;
          const sessionsWith = w.sessions.filter((s: any) =>
            (s.exercises as any[]).some((x: any) => !(x as any).warmupActivator && collapseKey(x.muscle) === tm),
          );
          if (sessionsWith.length === 0) continue;
          if (sessionsWith.length >= w.sessions.length) continue;
          const capM = (mrvByMuscle as any)?.[tm];
          let weekDirect = 0;
          for (const s of w.sessions)
            for (const ex of s.exercises) {
              if ((ex as any).warmupActivator) continue;
              if (collapseKey(ex.muscle) === tm) weekDirect += ex.sets || 0;
            }
          if (capM && weekDirect + 2 > capM) continue;
          // День для слота: строгие теги для больших мышц (иначе занос —
          // TAG-гигиена), для малых памп-мышц — любая тренировочная сессия,
          // СОВМЕСТИМАЯ с гигиеной (иначе финализатор удалит слот как занос:
          // traps/forearms — только тяговые/верхние дни, calves — только ноги,
          // трицепс — не ноги). MGF колется локально 2-3×/нед, а большие
          // дни цели обычно уже покрыты.
          const strictMuscles = new Set(['chest', 'back', 'quads', 'hamstrings', 'glutes', 'shoulders']);
          const LOOSE_DAY_TAGS: Record<string, string[]> = {
            biceps: ['push', 'pull', 'upper', 'fullbody', 'arms', 'chest', 'back', 'shoulders'],
            triceps: ['push', 'pull', 'upper', 'fullbody', 'arms', 'chest', 'back', 'shoulders'],
            forearms: ['pull', 'upper', 'fullbody', 'arms', 'back', 'shoulders', 'torso'],
            traps: ['pull', 'upper', 'fullbody', 'back', 'shoulders', 'torso'],
            calves: ['legs', 'lower', 'fullbody'],
            abs: ['push', 'pull', 'legs', 'upper', 'lower', 'fullbody', 'core', 'arms'],
            delt_front: ['push', 'upper', 'fullbody', 'shoulders'],
            delt_mid: ['push', 'pull', 'upper', 'fullbody', 'shoulders'],
            delt_rear: ['pull', 'upper', 'fullbody', 'shoulders'],
          };
          const allowedTags = strictMuscles.has(tm)
            ? (WEAKPOINT_DAY_TAGS[tm] ?? ['Legs', 'Lower', 'FullBody'])
            : (LOOSE_DAY_TAGS[tm] ?? ['push', 'pull', 'upper', 'fullbody', 'arms']);
          let best: any = null;
          let bestScore = -Infinity;
          for (const s of w.sessions) {
            if (sessionsWith.includes(s)) continue;
            const tag = (s.sessionTag || '').toLowerCase();
            if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
            const working = (s.exercises as any[]).filter(
              (x: any) => !(x as any).warmupActivator && !(x as any).optional,
            );
            const wSets = working.reduce((a: number, x: any) => a + (x.sets || 0), 0);
            // Аудит Sep 2026: слаб-фидер/спец-раскладка заполняют верхние дни до
            // лимита, и MGF-слот малой памп-мышцы (forearms/traps/biceps и т.п.)
            // молча пропадал — фича выключалась целиком. 2-сетный слот-изоляция
            // (~3 мин) допустим на +1 упражнение сверх лимита СЕССИИ для малых
            // мышц (strictMuscles — большие — не перегружаем); MRV-кап недели
            // и лимит рабочих сетов остаются жёсткими.
            const exOver = strictMuscles.has(tm) ? 1 : 2;
            if (working.length + 1 > sessLimits.maxExercises + (exOver - 1)) continue;
            if (wSets + 2 > sessLimits.maxWorkingSets) continue;
            const score = (sessLimits.maxExercises - working.length) * 10 + (sessLimits.maxWorkingSets - wSets);
            if (score > bestScore) {
              bestScore = score;
              best = s;
            }
          }
          // Fallback (аудит Sep 2026): все tag-разрешённые дни цели заняты
          // (feeders/спец-частота) — для МАЛОЙ памп-мышцы ставим слот в самый
          // просторный день С целью (2-сетный памп-контакт), а не молча
          // выключаем фичу на весь план. Большие мышцы (strictMuscles) — нет:
          // занос в день цели без частоты не имеет смысла.
          if (!best && !strictMuscles.has(tm)) {
            let bestAltScore = -Infinity;
            for (const s of sessionsWith) {
              const tag = (s.sessionTag || '').toLowerCase();
              if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
              const working = (s.exercises as any[]).filter(
                (x: any) => !(x as any).warmupActivator && !(x as any).optional,
              );
              const wSets = working.reduce((a: number, x: any) => a + (x.sets || 0), 0);
              if (working.length + 1 > sessLimits.maxExercises + 1) continue;
              if (wSets + 2 > sessLimits.maxWorkingSets) continue;
              const score = (sessLimits.maxExercises - working.length) * 10 + (sessLimits.maxWorkingSets - wSets);
              if (score > bestAltScore) {
                bestAltScore = score;
                best = s;
              }
            }
          }
          if (!best) continue;
          const pool = (EXERCISE_CATALOG as any[]).filter((e: any) => {
            const mg = collapseKey(trueMuscleOf(e) || e.group || '');
            if (mg !== tm) return false;
            if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
            if (isBBJunk(e) || isInappropriateBB(e)) return false;
            if (isPoolPolicyBlocked(e, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
            if (!isBodyweightCapable(e, input.bodyweightCapability)) return false;
            if (!equipmentAllows(eqList, e.equipment)) return false;
            if (best.exercises.some((x: any) => (x.exerciseName || x.name) === (e.name || e.id))) return false;
            return isCandidateAllowed(e, {
              level,
              strictLevel: false,
              equipment: eqList,
              excludedExercises: exclIds,
              avoidAxialLoad: avAxial,
              mobilityRestrictions: effMobilityRestrictions,
              maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
            });
          });
          if (!pool.length) continue;
          const fData = pool[0];
          const fName = fData.name || fData.id;
          const fBase = (workMax as any)[tm] || DEFAULT_WORKMAX[tm] || 50;
          const wPhase = phaseByWeek.get((w as any).week) || 'accumulation';
          const pcfg = resolveBBPhaseConfig(wPhase, input.trainingFocus);
          const wgt = Math.max(5, Math.round(fBase * pcfg.intensityMultiplier * 0.6 * 10) / 10);
          best.exercises.push({
            muscle: tm,
            name: fName,
            role: 'accessory' as const,
            character: 'памп' as DayCharacter,
            sets: 2,
            repsRange: [12, 15] as [number, number],
            rir: 3,
            workSets: [
              { reps: 13, rir: 3, weight: wgt, tempo: pcfg.tempo, restSeconds: 45 },
              { reps: 13, rir: 3, weight: wgt, tempo: pcfg.tempo, restSeconds: 45 },
            ],
            exerciseName: fName,
            tempoSpec: pcfg.tempo,
            restSeconds: 45,
            comment: `🧬 MGF/IGF1 слот: +1 памп-день/нед для ${tm} (2×12-15 RIR 3 @${wgt}кг) — колите post-workout в дни цели.`,
            warmupSets: [],
            rationale: 'MGF pump slot: +1 частота.',
          });
        }
      }
      // dayMap-дни инъекций пишет overlay (applyPEDMethodologyToPlan) — он видит
      // ФИНАЛЬНЫЙ план: только выжившие слоты/сессии, без stale-строк.
    }
  }
  // P0-6 (audit 2026-07): feedback-driven rebuild из дневника.
  // 1) autoUpdateWeakPoints: e1RM-тренд → exit/add слабых групп
  // 2) applyFeedbackToBuild: веса/RIR/reps из факта (prescribeLoad с фактом как current)
  // 3) autoReplaceOnPlateau: e1RM flat 4+ нед → замена primary на альтернативу
  // Все три — только при наличии WorkoutSession-данных в дневнике.
  // DC-лайт (Dante), гейт dcGatePass выше: (1) ротация-3 primary компаундов
  // по неделям, (2) widowmaker 1×20 квадрам. Круиз-каденс уже выставлен
  // (deloadFreq 6). Deload-недели не трогаем. Объём не меняется (swap имён +
  // 1 сет), капы целее.
  if (dcGatePass && finalPlan.weeks.length > 1) {
    const firstWorkIdx = finalPlan.weeks.findIndex((w) => (w as any).phase !== 'deload' && !(w as any).deload);
    const anchor = firstWorkIdx >= 0 ? firstWorkIdx : 0;
    const baseByMuscle = new Map<string, string>();
    for (const s of finalPlan.weeks[anchor].sessions) {
      for (const ex of s.exercises) {
        if ((ex as any).warmupActivator || ex.role !== 'primary') continue;
        if ((ex as any).type === 'isolation' || (ex as any).exerciseType === 'isolation') continue;
        const cm = collapseKey(ex.muscle);
        if (!baseByMuscle.has(cm)) baseByMuscle.set(cm, (ex as any).exerciseName || ex.name || '');
      }
    }
    const poolByMuscle = new Map<string, string[]>();
    const usedByMuscle = new Map<string, Set<string>>();
    for (const [cm, base] of baseByMuscle) {
      poolByMuscle.set(cm, [base]);
      usedByMuscle.set(cm, new Set([base]));
    }
    const rotated: string[] = [];
    finalPlan.weeks.forEach((w, wi) => {
      if (wi <= anchor) return;
      if ((w as any).phase === 'deload' || (w as any).deload) return;
      const wkExclDc = expandExcludedMusclesSet((w as any).excludedMuscles || []);
      for (const s of w.sessions) {
        for (const ex of s.exercises) {
          if ((ex as any).warmupActivator || ex.role !== 'primary') continue;
          if ((ex as any).type === 'isolation' || (ex as any).exerciseType === 'isolation') continue;
          const cm = collapseKey(ex.muscle);
          if (excludedMuscles.has(cm) || wkExclDc.has(cm)) continue;
          const pool = poolByMuscle.get(cm);
          const used = usedByMuscle.get(cm);
          if (!pool || !used) continue;
          const curName = (ex as any).exerciseName || ex.name || '';
          if (curName !== pool[0]) continue;
          const slot = (wi - anchor) % 3;
          while (pool.length <= slot) {
            const baseEntry = (EXERCISE_CATALOG as any[]).find((c: any) => (c.name || c.id) === pool[0]);
            const pat = derivePattern(baseEntry || ({ name: pool[0] } as any));
            const cands = (EXERCISE_CATALOG as any[]).filter((c: any) => {
              const nm = c.name || c.id || '';
              if (used.has(nm)) return false;
              if (collapseKey(trueMuscleOf(c) || c.group || '') !== cm) return false;
              if (c.exerciseType === 'isolation' || (c as any).type === 'isolation') return false;
              if (c.type !== 'compound' && (c as any).exerciseType !== 'compound') return false;
              if (isBBJunk(c) || isInappropriateBB(c)) return false;
              if (isPoolPolicyBlocked(c, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
              if (!isBodyweightCapable(c, input.bodyweightCapability)) return false;
              if (!equipmentAllows(eqList, c.equipment)) return false;
              if (excludedMuscles.has(cm) || wkExclDc.has(cm)) return false;
              return isCandidateAllowed(c, {
                level,
                strictLevel: false,
                equipment: eqList,
                excludedExercises: exclIds,
                avoidAxialLoad: avAxial,
                mobilityRestrictions: effMobilityRestrictions,
                maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
              });
            });
            const alt = findPatternAlternative(pat, used, cands as any);
            const altName = alt ? (alt as any).name || (alt as any).exerciseName || '' : '';
            if (!altName) break;
            pool.push(altName);
            used.add(altName);
          }
          const desired = pool[(wi - anchor) % pool.length];
          if (desired && desired !== curName) {
            (ex as any).exerciseName = desired;
            ex.name = desired;
            ex.comment =
              `${(ex as any).comment || ''} · 💀 DC-ротация: нед ${wi + 1} — ${desired} вместо ${curName} (тот же паттерн, вес проверьте).`.replace(
                /^\s*·\s*/,
                '',
              );
            if (!rotated.includes(cm)) rotated.push(cm);
          }
        }
      }
    });
    if (rotated.length)
      rationale.push(
        `💀 DC-ротация-3: ${rotated.join(', ')} — топ-лифты меняются по неделям (1-2-3-1…, тот же паттерн, объём 1-в-1).`,
      );
    // (2) Widowmaker — в финализаторе (пред-validation): поздние проходы
    // (прогрессия повторов/нормализация) переписывают reps builder-добавок,
    // поэтому 20-повторный сет ставится ПОСЛЕ них (см. dcWidowmaker).
  }
  const workoutSessions = loadWorkoutSessions();
  if (workoutSessions.length > 0) {
    // 1) Auto-weakPoints update. Аудит 2026-10: регресс e1RM выведен в отдельный
    //    канал `regressedMuscles` — падающая мышца получает РАЗГРУЗКУ, а не
    //    максимальный объём «слабой группы» (инверсия профессиональной логики).
    const weakUpdate = autoUpdateWeakPoints(weakPoints, workoutSessions, workMax);
    if (weakUpdate.changes.length > 0) {
      rationale.push(...weakUpdate.changes);
    }
    if (weakUpdate.regressedMuscles.length > 0) {
      const relief = applyRegressedMuscleRelief(finalPlan, weakUpdate.regressedMuscles);
      if (relief.changes.length > 0) {
        finalPlan = relief.plan;
        rationale.push(...relief.changes);
      }
    }
    // 2) Feedback-driven rebuild (веса из факта)
    finalPlan = applyFeedbackToBuild(finalPlan, workoutSessions, workMax, input.loadStrategy || 'double_progression');
    // Фаза 2.10: замкнуть per-muscle ACWR + adherence в ОБЪЁМ (сеты перегруженной
    // мышцы ↓, adherence<80% → масштаб). No-op без дневника.
    // 2.10: коррекция per-muscle ACWR + adherence (на будущие недели плана
    // масштаб применяется только при реальном недоборе ФАКТА; no-op без дневника).
    // Аудит 2026-10: adherence считается по elapsed-неделям — передаём дату
    // начала плана, иначе (без notёс date) окно = все недели, как раньше.
    const volCorrection = applyDiaryVolumeCorrection(finalPlan, workoutSessions, { referenceISO: input.planStartWeek });
    if (volCorrection.changes.length > 0) {
      finalPlan = volCorrection.plan;
      rationale.push(...volCorrection.changes);
    }
    // 3) Auto-replace на плато
    const plateauResult = autoReplaceOnPlateau(finalPlan, workoutSessions);
    if (plateauResult.changes.length > 0) {
      finalPlan = plateauResult.plan;
      rationale.push(...plateauResult.changes);
    }
    // 4) Per-muscle ACWR — per-muscle sets ratio (this-week / 4-week-avg).
    // Релевантнее общего sRPE-ACWR для ББ: одна мышца может быть перетренирована
    // при нормальном общем ACWR. Warnings → rationale.
    const perMuscleAcwr = computePerMuscleACWR(workoutSessions);
    const dangerMuscles = Object.entries(perMuscleAcwr).filter(([, v]) => v.zone === 'dangerous');
    const cautionMuscles = Object.entries(perMuscleAcwr).filter(([, v]) => v.zone === 'caution');
    if (dangerMuscles.length > 0) {
      rationale.push(
        `🚨 Per-muscle ACWR danger: ${dangerMuscles.map(([m, v]) => `${m}=${v.ratio}`).join(', ')} — снизить объём для этих групп.`,
      );
    }
    if (cautionMuscles.length > 0) {
      rationale.push(
        `⚠ Per-muscle ACWR caution: ${cautionMuscles.map(([m, v]) => `${m}=${v.ratio}`).join(', ')} — контролировать объём.`,
      );
    }
  }
  // 🔁 Донорское перераспределение специализации (цель за счёт доноров).
  // Слой ПОВЕРХ рассчитанного объёма: базовые коэффициенты не меняются.
  if (specSchedule.active) {
    const tradeoffReports = applyTradeoffToPlan(
      finalPlan,
      (w) => tradeoffForWeek(specSchedule, w),
      (w) => specResForWeekSchedule(specSchedule, w).targets,
      {
        level,
        mrvByMuscle,
        workMax,
        equipment: eqList,
        maxExercisesPerSession: sessLimits.maxExercises,
        maxWorkingSetsPerSession: sessLimits.maxWorkingSets,
        excludedExercises: exclIds,
        mobilityRestrictions: effMobilityRestrictions,
        avoidAxialLoad: avAxial,
        bodyweightCapability: input.bodyweightCapability,
      },
    );
    for (const report of tradeoffReports) {
      if (report.removedSets > 0 || report.transferredSets > 0) {
        rationale.push(
          `🔁 Донорское перераспределение (нед ${report.week}): доноры [${report.donors.join(', ')}] — снято ${ruCount(report.removedSets, RU_SETS)}, перенесено ${report.transferredSets}, не использовано ${report.unusedSets}${report.notes.length ? ` (${report.notes.join('; ')})` : ''}.`,
        );
      }
    }
  }
  // R1: rehab-возврат применяется ПОСЛЕ finalizeBBPlan (ниже) — иначе MEV-фидер
  // финализатора возвращал объём и рампа не работала (паритет с program-путём).
  // P1: гимназическая микрозагрузка — округлить веса к достижимым на наборе пластин.
  if (Array.isArray(input.availablePlates) && input.availablePlates.length > 0) {
    const pl = applyPlateRoundingToPlan(finalPlan, input.availablePlates, 20);
    if (pl.changed > 0)
      rationale.push(
        `🎯 Реалистичные веса: округлены к набору пластин зала (изменено ${ruCount(pl.changed, RU_APPROACHES)}).`,
      );
  }
  const volumeLandmarks = getBBVolumeLandmarks(finalPlan, level, effectiveMrvMult);
  // muscleFrequency: muscleSessionCount содержит число сессий на мышцу за ротацию (= неделя для 7-дн паттернов)
  const muscleFrequency: Record<string, number> = {};
  for (const [m, count] of Object.entries(muscleSessionCount)) {
    muscleFrequency[collapseKey(m)] = count;
  }
  // P2-1: частота мышц в rationale (ключевой фактор гипертрофии — Schoenfeld 2018).
  const freqSummary = Object.entries(muscleFrequency)
    .filter(([, f]) => f > 0)
    .map(([m, f]) => `${m}=${f}×`)
    .join(', ');
  if (freqSummary) rationale.push(`Частота на группу/нед: ${freqSummary}`);
  // (PED-гейты схем вычислены раньше — см. блок перед applyPostPhaseProcessing:
  // effVolumeScheme / fst7Seven / schemeDowngradeNotes / soloInsulinGate.)
  // Exercise cap is enforced by the shared finalizer's priority-aware
  // fatigue budget. Do not truncate the array here: raw tail deletion can
  // remove the only exercise for a muscle or a protected primary.
  const output = {
    ...finalPlan,
    level,
    onCourse,
    sex: input.sex,
    volumeLandmarks,
    muscleFrequency,
    volumeTargets,
    mrvByMuscle,
    // Расширенная недельная сводка сетов (по мышцам: сессии/рабочие/разминочные/паттерны).
    expandedSummary: buildBBExpandedSummary(finalPlan),
    // Контекст специализации/лимитов сохраняется в плане для повторной
    // финализации (revalidate после ручных правок).
    specializationSchedule: specSchedule,
    priorityMuscles: [...new Set([...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])])],
    mrvMultiplier: effectiveMrvMult,
    maxWorkingSets: sessLimits.maxWorkingSets,
    maxExercises: sessLimits.maxExercises,
    gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
    mobilityRestrictions: input.mobilityRestrictions,
    trainingVolumeMode: input.trainingVolumeMode || 'standard',
    volumeGoal: input.volumeGoal,
    // G1-полный: флаг волны в снапшот — иначе план нельзя воспроизвести
    // («показано ≠ сохранено»: реплан/adapter не узнали бы о волне).
    volumeWave: input.volumeWave === true ? true : undefined,
    // G1: сценарий входа в мезоцикл — top-level (его читает UI-снапшот варианта).
    volumeRamp: input.volumeRamp && input.volumeRamp !== 'standard' ? input.volumeRamp : undefined,
    goal: input.goal,
    trainingFocus: input.trainingFocus,
    methodology: effMethodology,
    methodologyApplied: true,
    supersetMode: input.supersetMode,
    volumeScheme: effVolumeScheme,
    dupMode: input.dupMode,
    dupMuscles: input.dupMuscles && input.dupMuscles.length ? [...input.dupMuscles] : undefined,
    trainingYears: input.trainingYears,
    courseIntensity: suppressPed ? undefined : (input.courseIntensity || pedAdapt?.courseIntensity),
    bfrMode: input.bfrMode,
    blastCruiseEnabled: input.blastCruiseEnabled,
    blastWeeks: input.blastWeeks,
    cruiseWeeks: input.cruiseWeeks,
    workMax: { ...workMax },
    inputSnapshot: {
      level: input.level,
      goal: input.goal,
      workMax: input.workMax ? { ...input.workMax } : { ...workMax },
      trainingVolumeMode: input.trainingVolumeMode || 'standard',
      volumeGoal: input.volumeGoal,
      // G1: сценарий входа в мезоцикл + волна — во вложенный снапшот, иначе
      // реплана/адаптеры не воспроизвели бы выбор пользователя.
      volumeRamp: input.volumeRamp && input.volumeRamp !== 'standard' ? input.volumeRamp : undefined,
      volumeWave: input.volumeWave === true ? true : undefined,
      trainingFocus: input.trainingFocus,
      methodology: effMethodology,
      supersetMode: input.supersetMode,
      volumeScheme: input.volumeScheme,
      dupMode: input.dupMode,
      dupMuscles: input.dupMuscles && input.dupMuscles.length ? [...input.dupMuscles] : undefined,
      trainingYears: input.trainingYears,
      courseIntensity: suppressPed ? undefined : (input.courseIntensity || pedAdapt?.courseIntensity),
      fewerCompound: input.fewerCompound,
      rotationMode: input.rotationMode,
      intensityLevel: input.intensityLevel,
      avoidAxialLoad: input.avoidAxialLoad,
      equipment: input.equipment,
      injuries: input.injuries,
      mobilityRestrictions: input.mobilityRestrictions,
      favoriteExercises: input.favoriteExercises,
      excludedExercises: input.excludedExercises,
      autoDeload: input.autoDeload,
      deloadType: input.deloadType,
      loadStrategy: input.loadStrategy,
      eccentricMult: input.eccentricMult,
      tempoProfile: input.tempoProfile,
      calorieSurplus: input.calorieSurplus,
      proteinPerKg: input.proteinPerKg,
      labMrvMultiplier: input.labMrvMultiplier,
      bodyFat: input.bodyFat,
      leanMass: input.leanMass,
      hrvMs: input.hrvMs,
      hrvBaseline: input.hrvBaseline,
      hrvBaselineZ: input.hrvBaselineZ,
      sleepHours: input.sleepHours,
      stressLevel: input.stressLevel,
      weakPoints,
      focusGroup,
      bfrMode: input.bfrMode,
      blastCruiseEnabled: effBlastCruise || undefined,
      blastWeeks: input.blastWeeks,
      cruiseWeeks: input.cruiseWeeks,
      pedPhase: input.pedPhase,
      estradiolPgMl: input.estradiolPgMl,
      // P0 replan-контракт: без этих полей пересборка остатка теряла пол,
      // фарм-дозы, техники, авторегуляцию и стартовую неделю.
      sex: input.sex,
      pedDoses: input.pedDoses,
      peds: input.peds,
      onCourse: input.onCourse,
      intensityTechnique: input.intensityTechnique,
      autoIntensityTechniques: input.intensityTechnique !== 'none' && !isPctPhase && !isCruisePhase,
      autoRegResult: input.autoRegResult,
      age: input.age,
      cycleDay: input.cycleDay,
      cycleLength: input.cycleLength,
      painLevel: input.painLevel,
      painLocation: input.painLocation,
      soreness010: input.soreness010,
      rehabMuscles: input.rehabMuscles,
      rehabWeekStart: input.rehabWeekStart,
      bodyweightCapability: input.bodyweightCapability,
      availablePlates: input.availablePlates,
      planStartWeek: input.planStartWeek,
      mesoTemplate: input.mesoTemplate,
      maxSessionMinutes: input.maxSessionMinutes,
      customPattern: input.customPattern,
      // P0-16: полная сохранность параметров для replanBBMesoFromFact
      specialization: input.specialization,
      specializationSchedule: input.specializationSchedule,
      dcMode: input.dcMode,
      pedPhaseOverride: input.pedPhaseOverride,
      abPatternRotation: input.abPatternRotation,
      packingV2: input.packingV2,
      allowStrengthLifts: input.allowStrengthLifts,
      recoveryMultOverride: input.recoveryMultOverride,
      targetBodyFat: input.targetBodyFat,
      wearable: input.wearable,
      vbt: input.vbt,
      deloadReadiness: input.deloadReadiness,
      mevCalibration: input.mevCalibration,
      cooldownHistory: input.cooldownHistory,
      labWarnings: input.labWarnings,
      labIntensityNote: input.labIntensityNote,
      bannedPatterns: input.bannedPatterns,
    },
    // Аудит 2026-10: generic-путь НЕ писал planStartWeek на уровень плана, хотя
    // его читают bb-plan-fact (план vs факт), bb-visual (диапазоны недель) и
    // новый adherence-контур — они молча падали на «неделя 1 = сегодня».
    // Cycle/program-пути пишут его уже (cycle-to-plan:1871/3230).
    planStartWeek: input.planStartWeek,
  };
  syncBBPlanSetShape(output);
  const validation = validateBBPlan(output, {
    level,
    trainingYears: input.trainingYears,
    specializationTargets: [...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])],
  });
  // Ложные warning на этой стадии: weeklyVolume пересчитывается в finalize
  // после allocation/taper, а кап-аджуст (cap-adjust) режет effective по
  // факту. Финальная валидация даёт корректные значения. Остальные строки —
  // по важности, с честным «ещё N» (аудит 2026-11, P3-7).
  const validationWarnings = validationRationaleLines(
    validation.issues.filter(
      (issue) => issue.code !== 'target_volume_deficit' && issue.code !== 'effective_mrv_overflow',
    ),
    VALIDATION_LINE_PREFIX,
    { level: 'warning' },
  );
  if (validationWarnings.length > 0) {
    const seen = new Set(output.rationale);
    for (const w of validationWarnings)
      if (!seen.has(w)) {
        seen.add(w);
        output.rationale.push(w);
      }
  }
  let finalized = finalizeBBPlan(output, {
    reorder: true,
    methodology: effMethodology,
    goal: input.goal,
    priorityMuscles: [...new Set([...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])])],
    specializationSchedule: specSchedule,
    specExplicitSchedule: hasExplicitSpecSchedule,
    mevCalibration: mevCal,
    level,
    volumeGoal: input.volumeGoal,
    phaseSafety: true,
    // Пол нужен финализатору для женского профиля минимумов (ягодицы/дельты/
    // bikini traps+chest); patternId — источник структуры даже при revalidate.
    sex: input.sex,
    patternId: pattern.id,
    controlledRotation: input.rotationMode !== 'forbid',
    equipment: eqList,
    excludedExercises: exclIds,
    avoidAxialLoad: avAxial,
    excludedMuscles: [...permanentlyExcludedMuscles],
    gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
    gradedInjuries: gradedInjuries.map((inj) => ({
      muscle: inj.muscle,
      exclude: inj.exclude,
      weightPct: inj.weightPct,
      volumePct: inj.volumePct,
      repsCap: inj.repsCap,
    })),
    mobilityRestrictions: effMobilityRestrictions,
    ensureMinimumVolume: true,
    workMax,
    mrvMultiplier: effectiveMrvMult,
    checkOrder: true,
    autoTaper: input.goal === 'strength_mass',
    maxWorkingSets: sessLimits.maxWorkingSets,
    maxExercises: sessLimits.maxExercises,
    trainingYears: input.trainingYears,
    onCourse,
    volumeRegime,
    doseAwareMrv: suppressPed ? undefined : pedAdapt?.combinedMrvMultiplier,
    courseIntensity: suppressPed ? undefined : (input as any).courseIntensity,
    bodyweightCapability: input.bodyweightCapability,
    supersetMode: input.supersetMode,
    volumeScheme: effVolumeScheme,
    fst7Seven,
    soloInsulin: soloInsulinGate,
    dcWidowmaker: dcGatePass,
    rotationMode: input.rotationMode,
    trainingVolumeMode: input.trainingVolumeMode,
    // Явный 'none' запрещает авто-техники; на ПКТ/круизе отказные/интенсив-техники выключены.
    autoIntensityTechniques: input.intensityTechnique !== 'none' && !isPctPhase && !isCruisePhase,
    inputWarnings,
  });
  // PRO+ФАРМА: тяговая сессия добивает спину до 30/сессию (60/нед) — паритет
  // с цикловым путём (expandPlanToTargets). Бюджет сессии не поднимаем.
  prioritizeBackSessions(finalized, {
    level,
    trainingYears: input.trainingYears,
    onCourse,
    maxWorkingSets: sessLimits.maxWorkingSets,
  });
  // Честная реконсиляция целей (паритет с цикловым путём): цель не выше
  // достижимого peak effective; иначе UI показывал недостижимую цель/дефицит.
  reconcileVolumeTargets(finalized, { maxWorkingSets: sessLimits.maxWorkingSets });
  if (schemeDowngradeNotes.length) {
    for (const n of schemeDowngradeNotes) {
      if (!finalized.rationale.includes(n)) finalized.rationale.push(n);
    }
  }
  if (dcCadenceNote && !finalized.rationale.includes(dcCadenceNote)) finalized.rationale.push(dcCadenceNote);
  // PED-методика + insulin window + rep-схемы: overlay после финализации, до rehab/relief/VBT/overreaching.
  try {
    const pedsForMeth: any[] = pedsForMethEarly;
    if (methForGates) {
      const meth: ReturnType<typeof recommendPEDMethodology> = methForGates;
      let withMeth = applyPEDMethodologyToPlan(finalized, meth);
      const pumpScheme = meth.recommendedScheme.pump;
      const schemeOpts = {
        weightForRepMax,
        workMax,
        defaultWorkMax,
        proWorkmaxRatio: (m: string) => PRO_WORKMAX_RATIO[m] as any,
        intensityMult: 1,
        level,
        dcAllowed: dcGatePass,
        bfrAllowed: !!input.bfrMode,
      };
      const pedProfile = meth.schemeProfile;
      const phasesInPlan = Array.from(
        new Set(
          (withMeth.weeks || []).map((w: any) => String(w?.phase || '')).filter((p: string) => !!p && p !== 'deload'),
        ),
      );
      let heavyApplied = 0;
      for (const phase of phasesInPlan) {
        const hid = schemeFor({
          goal: input.goal,
          focus: input.trainingFocus,
          phase: phase as BBPhase,
          character: 'тяж',
          level,
          pedProfile,
          dcAllowed: dcGatePass,
          bfrAllowed: !!input.bfrMode,
        });
        const hs = REP_SCHEMES[hid];
        if (!hs) continue;
        // Специализированные схемы (dc_rp, cluster, lengthened_partial, myo_reps, bfr, strength_5x5 при focus==='strength')
        // не затирают обычную фазовую прогрессию для базовой 'hypertrophy_8_12' (P0-3).
        if (hid === 'hypertrophy_8_12') continue;
        const isRepresentative = phase === schemePhase;
        if (!hs.phaseGate && !isRepresentative) continue;
        const gate = hs.phaseGate ?? [phase];
        const n = applySchemeToPlan(withMeth, hs, 'heavy_primary', { ...schemeOpts, phases: gate });
        if (n > 0) {
          heavyApplied += n;
          withMeth.rationale.push(
            `📋 Схема тяж · ${(PHASE_LABELS as any)[phase] || phase}: ${hs.nameRu} ${hs.repRange[0]}-${hs.repRange[1]} RIR${hs.rir} (${hs.evidence}) — применено к ${n} упр.`,
          );
        }
      }
      const ps = pumpScheme ? REP_SCHEMES[pumpScheme] : null;
      const isRealPumpScheme = !!ps && ps.repRange[0] >= 12 && ps.id !== 'bfr';
      const pumpApplied = isRealPumpScheme
        ? applySchemeToPlan(withMeth, ps, 'pump_accessory', { ...schemeOpts, phases: ps?.phaseGate })
        : 0;
      if (ps && pumpApplied > 0)
        withMeth.rationale.push(
          `📋 Схема памп: ${ps.nameRu} ${ps.repRange[0]}-${ps.repRange[1]} RIR${ps.rir} (${ps.evidence})`,
        );
      if (heavyApplied > 0 || pumpApplied > 0) {
        withMeth.rationale.push(
          `⚙️ Схемы применены к загрузке: ${heavyApplied} тяж-primary + ${pumpApplied} памп-accessory (reps/rest/tempo/вес пересчитаны).`,
        );
      }
      const adaptNote = `🔄 Сплит «${pattern.name}» адаптирован: целевые объёмы пересчитаны под фарму (режим ×${regimeMult.toFixed(2)}, оценка бюджета ${ruCount(weeklyBudgetEstimate, RU_SETS)}/нед) — все сплиты масштабируются, выбор сохранён`;
      if (!withMeth.rationale.includes(adaptNote)) withMeth.rationale.push(adaptNote);
      finalized = withMeth;
    } else {
      finalized.rationale.push(
        `🔄 Сплит «${pattern.name}» адаптирован: оценка бюджета ${ruCount(weeklyBudgetEstimate, RU_SETS)}/нед (натурал) — все сплиты масштабируются под режим`,
      );
    }
  } catch (e) {
    console.warn('[BB] PED overlay (схемы/методики/adapt-note) пропущен:', e);
  }

  // BFR-режим: окклюзия 20-30% 1RM, 30-15-15-15, 30с — только intermediate+ (не на ПКТ/круизе) и памп-дни.
  if (input.bfrMode) {
    if (level === 'beginner') {
      finalized.rationale.push('⛔ BFR (окклюзия): доступно с уровня intermediate — для новичка отключено.');
    } else if (isPctPhase || isCruisePhase) {
      finalized.rationale.push(
        `🛡️ Фаза ${isPctPhase ? 'ПКТ' : 'Круиз'}: BFR-окклюзия отключена для защиты восстановления.`,
      );
    } else {
      let bfrApplied = 0;
      for (const week of finalized.weeks) {
        if ((week as any).phase === 'deload' || (week as any).deload) continue;
        for (const sess of week.sessions) {
          if (sess.character !== 'памп' && sess.character !== 'лёг') continue;
          for (const ex of sess.exercises) {
            if ((ex as any).warmupActivator) continue;
            if (ex.role !== 'accessory') continue;
            if (Number((ex as any).schemeAssignedSets) > 0) continue;
            const isIso =
              (ex as any).exerciseType === 'isolation' ||
              (ex as any).type === 'isolation' ||
              /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|скручив|отведен|сведен|face.?pull|тяга.*лиц/i.test(
                ex.name || '',
              );
            if (!isIso) continue;
            applyBfrPattern(ex, workMax[ex.muscle] || defaultWorkMax(ex.muscle));
            bfrApplied++;
          }
        }
      }
      if (bfrApplied > 0)
        finalized.rationale.push(
          `🩸 BFR-режим: ${bfrApplied} памп-изоляций переведены в 30-15-15-15 @25% (тяж дни без изменений)`,
        );
      else
        finalized.rationale.push(
          'ℹ BFR-режим не применён: выбранный сплит не содержит памп/лёгких сессий с подходящими изоляциями.',
        );
    }
  }
  // Защитные снижения нагрузки (rehab / pain relief / VBT / overreaching) — строго ПОСЛЕ схем/BFR, чтобы те не перезаписывали сниженный объём/RIR.
  if (input.rehabMuscles?.length) {
    const rehabResult = applyRehabToPlan(finalized, input.rehabMuscles, input.rehabWeekStart ?? 1);
    if (rehabResult.changes.length) {
      finalized.rationale.push(`🩹 Rehab-возврат: ${rehabResult.changes.slice(0, 6).join(' · ')}`);
      for (const m of input.rehabMuscles) finalized.rationale.push(rehabNotes(m, input.rehabWeekStart ?? 1));
    }
  }
  {
    const relief = applyRecoveryRelief(finalized, {
      painLevel: input.painLevel,
      painLocation: input.painLocation ?? null,
      soreness010: input.soreness010 ?? null,
    });
    if (relief.changes.length > 0) {
      finalized.weeks = relief.plan.weeks;
      for (const ch of relief.changes) if (!finalized.rationale.includes(ch)) finalized.rationale.push(ch);
      syncBBPlanSetShape(finalized);
    }
  }
  if (vbtRec) {
    finalized.rationale.push(`⚡ VBT: ${vbtRec.recommendation}`);
    if (vbtReg)
      finalized.rationale.push(
        `⚡ VBT-коррекция применена: объём ×${vbtReg.volumeMultiplier}, RIR +${vbtReg.rirShift} (потеря скорости ${vbtRec.lossPct.toFixed(0)}%).`,
      );
  }
  if (vbtReg && !input.autoRegResult) {
    for (const week of finalized.weeks as any[]) {
      if (week.week !== 1 || week.deload === true || week.phase === 'deload') continue;
      for (const s of week.sessions || []) {
        for (const e of s.exercises || []) {
          if ((e as any).warmupActivator) continue;
          const newSets = Math.max(1, Math.round((e.sets || 0) * vbtReg.volumeMultiplier));
          e.sets = newSets;
          if (Array.isArray(e.workSets)) {
            e.workSets = e.workSets.slice(0, newSets);
            while (e.workSets.length < newSets)
              e.workSets.push({ ...(e.workSets[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 }) });
          }
          const baseVbtRir = Number.isFinite(Number(e.rir)) ? Number(e.rir) : 2;
          e.rir = clampRir(baseVbtRir + vbtReg.rirShift);
          if (Array.isArray(e.workSets)) for (const ws of e.workSets) ws.rir = e.rir;
          e.comment =
            `${e.comment || ''} ⚡ VBT: объём ×${vbtReg.volumeMultiplier}, RIR +${vbtReg.rirShift} (${vbtRec?.lossPct.toFixed(0)}% потеря скорости)`.trim();
        }
      }
    }
    syncBBPlanSetShape(finalized);
  }
  if ((mesoProgression?.rirEscalation ?? 0) > 0) {
    finalized.rationale.push(
      `🌊 RIR-волна: прошлый мезо закончился у отказа — стартовый RIR повышен на 1 (Martikainen 2025: результат тот же, RPE ниже).`,
    );
  }
  if (input.deloadReadiness) {
    const oc = overreachingCheck(input.deloadReadiness.before, input.deloadReadiness.after, {
      muscleSoreness: input.deloadReadiness.soreness,
    });
    finalized.rationale.push(
      oc.cleared ? `✅ Overreaching-проверка: ${oc.recommendation}` : `⚠ Overreaching-проверка: ${oc.recommendation}`,
    );
    if (!oc.cleared) {
      const weeksArr = finalized.weeks as any[];
      const firstDeloadIdx = weeksArr.findIndex((w) => w.deload === true || w.phase === 'deload');
      const targetIdx = firstDeloadIdx >= 0 ? firstDeloadIdx + 1 : 0;
      const target = weeksArr[targetIdx];
      if (target && !(target.deload === true || target.phase === 'deload')) {
        for (const s of target.sessions || []) {
          for (const e of s.exercises || []) {
            if ((e as any).warmupActivator) continue;
            const newSets = Math.max(1, Math.round((e.sets || 0) * 0.8));
            e.sets = newSets;
            if (Array.isArray(e.workSets) && e.workSets.length > newSets) e.workSets = e.workSets.slice(0, newSets);
            const baseOcRir = Number.isFinite(Number(e.rir)) ? Number(e.rir) : 2;
            e.rir = clampRir(baseOcRir + 2);
            if (Array.isArray(e.workSets)) for (const ws of e.workSets) ws.rir = e.rir;
            e.comment = `${e.comment || ''} ⚠ Overreaching: вторая разгрузка (объём ×0.8, RIR +2)`.trim();
          }
        }
        (target as any).overreachingDeload = true;
        (target as any).isDeloadLike = true;
        syncBBPlanSetShape(finalized);
        finalized.rationale.push(
          `⚠ Вторая разгрузка: нед ${target.week} снижена (объём ×0.8, RIR +2) — readiness не восстановилась (Rogerson/Bell 2024: делод неэффективен → дополнительная разгрузка).`,
        );
      }
    }
  }
  if (effBlastCruise) {
    const bw = Math.max(1, Math.min(12, input.blastWeeks ?? 8));
    const cw = Math.max(1, Math.min(12, input.cruiseWeeks ?? 4));
    const cycle = bw + cw;
    // Круиз-недели получают RIR +1 (соответствует обещанию UI: «Cruise — −15% и RIR +1»).
    for (let wi = 0; wi < finalized.weeks.length; wi++) {
      const wk = finalized.weeks[wi];
      if ((wk as any).phase === 'deload' || (wk as any).deload) continue;
      if (wi % cycle >= bw) {
        (wk as any).cruiseWeek = true;
        for (const ses of wk.sessions) {
          for (const ex of ses.exercises) {
            if ((ex as any).warmupActivator) continue;
            const baseRirEx = Number.isFinite(Number(ex.rir)) ? Number(ex.rir) : 2;
            ex.rir = Math.min(5, baseRirEx + 1);
            if (Array.isArray(ex.workSets)) {
              ex.workSets = ex.workSets.map((ws) => {
                const baseWsRir = Number.isFinite(Number(ws.rir)) ? Number(ws.rir) : baseRirEx;
                return { ...ws, rir: Math.min(5, baseWsRir + 1) };
              });
            }
          }
        }
      }
    }
    finalized.rationale.push(
      `🔄 Blast/Cruise: ${bw}н ×1.15 (blast) / ${cw}н ×0.85 + RIR+1 (cruise), повторяется — объём волнами, тяж/памп сохранены`,
    );
  }
  if (isPctPhase || isCruisePhase) {
    for (const wk of finalized.weeks) {
      if ((wk as any).phase === 'deload' || (wk as any).deload) continue;
      if ((wk as any).cruiseWeek) continue; // уже сдвинут выше
      for (const ses of wk.sessions) {
        for (const ex of ses.exercises) {
          if ((ex as any).warmupActivator) continue;
          const baseRirEx = Number.isFinite(Number(ex.rir)) ? Number(ex.rir) : 2;
          ex.rir = Math.min(5, baseRirEx + 1);
          if (Array.isArray(ex.workSets)) {
            ex.workSets = ex.workSets.map((ws) => {
              const baseWsRir = Number.isFinite(Number(ws.rir)) ? Number(ws.rir) : baseRirEx;
              return { ...ws, rir: Math.min(5, baseWsRir + 1) };
            });
          }
        }
      }
    }
    finalized.rationale.push(
      isPctPhase
        ? '🛡️ Фаза ПКТ: андрогены неактивны — объём/восстановление ×0.80, RIR +1, без отказных техник.'
        : '🛡️ Фаза Круиз: объём ×0.85, RIR +1, умеренный стресс ЦНС и суставов.',
    );
  }
  if (input.sex === 'female' && !isPctPhase && (input.peds?.length || Object.keys(input.pedDoses || {}).length)) {
    const fSafety = assessFemalePedSafety({ sex: input.sex, peds: input.peds, pedDoses: input.pedDoses });
    if (fSafety.warnings.length > 0) finalized.rationale.push(...fSafety.warnings);
    if (fSafety.redFlags.length > 0) finalized.rationale.push(...fSafety.redFlags);
  }

  // Слабые группы: +1 упражнение (3-4 сета) на отстающий вид, БЕЗ учёта капа (optional ⚡).
  // Добавляется ПОСЛЕ финализации, чтобы финализатор не срезал его.
  // Это НЕ специализация (забирает кап у других) — лишь смещение баланса паттернов.
  const gradedWeakSet = new Set(gradedInjuries.map((inj) => collapseKey(inj.muscle)));
  if (weakPoints.length > 0) {
    for (const week of finalized.weeks) {
      const wAnyWk: any = week;
      if (week.phase === 'deload' || wAnyWk.deload || wAnyWk.isDeloadLike || wAnyWk.taper || wAnyWk.taperApplied) continue;
      const wExclWeak = expandExcludedMusclesSet(wAnyWk.excludedMuscles || []);
      for (const sess of week.sessions) {
        const sessMuscles = new Set(sess.exercises.map((e) => collapseKey(e.muscle)));
        const usedNames = new Set(sess.exercises.map((e) => e.exerciseName || e.name || ''));
        for (const wp of weakPoints) {
          const cw = collapseKey(wp);
          if (wExclWeak.has(cw) || permanentlyExcludedMuscles.has(cw) || gradedWeakSet.has(cw)) continue;
          if (!sessMuscles.has(cw)) continue;
          // BUG-FIX (audit 2026-08): optional-упражнение ДРУГОЙ мышцы (PPL-финишеры
          // дельт) не должно блокировать weak-optional этой мышцы. Проверяем
          // только optional той же мышцы.
          if (sess.exercises.some((e: any) => (e as any).optional && collapseKey(e.muscle) === cw)) continue;
          // Слабая группа и специализация — разные вещи: если мышца УЖЕ является
          // специализацией (focus), не добавляем ей ещё и weak-optional (+1) — иначе двойной акцент.
          if (focusGroup && collapseKey(focusGroup) === cw) continue;
          if (specRes.active && specRes.targets.some((t: any) => canonicalMuscle(t) === cw)) continue;
          const optAvoid: string[] = (sess as any)?.abAvoidPatterns || [];
          const optMatchPred = (strict: boolean) => (ex: any) => {
            const tm = trueMuscleOf(ex);
            if (!tm || collapseKey(tm) !== cw) return false;
            if (usedNames.has(ex.name)) return false;
            if (isBBJunk(ex) || isInappropriateBB(ex)) return false;
            if (isPoolPolicyBlocked(ex, { level, allowStrengthLifts: input.allowStrengthLifts, bannedPatterns: input.bannedPatterns })) return false;
            if (!isBodyweightCapable(ex, input.bodyweightCapability)) return false;
            return isCandidateAllowed(ex, {
              level,
              strictLevel: strict,
              equipment: eqList,
              excludedExercises: exclIds,
              avoidAxialLoad: avAxial,
              mobilityRestrictions: effMobilityRestrictions,
              maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
            });
          };
          let optMatches = EXERCISE_CATALOG.filter(optMatchPred(true));
          if (!optMatches.length) optMatches = EXERCISE_CATALOG.filter(optMatchPred(false));
          // Строгий A/B: предпочитаем не-avoided паттерн; если все кандидаты
          // избегаемые — берём первого (добивка обязана встать, объём цел).
          let iso = optMatches[0];
          if (iso && optAvoid.length > 0) {
            try {
              const freshIso = optMatches.find((ex) => {
                const p = derivePattern(ex);
                return p === 'unknown' || !optAvoid.includes(p);
              });
              if (freshIso) iso = freshIso;
            } catch {
              /* одно упражнение не ломает день */
            }
          }
          // Гейт уровней (пост-финализаторный проход — swap уже отработал):
          // только не-hard; нечего безопасного — скип (добивка опциональна).
          if (iso && !isPoolAllowed(level, iso)) {
            const levelIso: any = optMatches.find((ex) => isPoolAllowed(level, ex));
            if (!levelIso) break;
            iso = levelIso;
          }
          if (!iso) break;
          const wm = workMax[cw] || defaultWorkMax(cw);
          const weight = Math.round((wm || 40) * 0.6 * 10) / 10;
          const workSets = Array.from({ length: 3 }, () => ({
            reps: 12,
            rir: 3,
            weight,
            tempo: '3-1-1-0',
            restSeconds: 60,
          }));
          // BUG-FIX (audit 2026-08): 21s при специализации бицепса — weak-optional
          // добавляется ПОСЛЕ post-phase, техника на него не навешивается. Ставим
          // вручную (методика бицепса: 7 нижних + 7 верхних + 7 полных).
          if (input.intensityTechnique === 'twenty_ones' && cw === 'biceps') {
            workSets[workSets.length - 1].reps = 21;
            (workSets[workSets.length - 1] as any).technique = 'twenty_ones';
          }
          sess.exercises.push({
            muscle: cw,
            name: iso.name,
            role: 'accessory',
            character: 'памп',
            sets: 3,
            repsRange: [12, 15],
            rir: 3,
            workSets,
            exerciseName: iso.name,
            tempoSpec: '3-1-1-0',
            restSeconds: 60,
            optional: true,
            comment: `⚡ Слабая группа: +1 ${iso.name} (3×12) без учёта капа — акцент на отстающую часть.${input.intensityTechnique === 'twenty_ones' && cw === 'biceps' ? ' · 🎯 21s: 7 нижних + 7 верхних + 7 полных повторов' : ''}`,
            warmupSets: [],
            rationale: 'Optional: слабая группа +20% (без расходования капа других мышц)',
          });
          break;
        }
      }
    }
  }
  // Final strict muscle grouping after all feeders/optional (fix chest-shoulders-chest, biceps-triceps-biceps)
  for (const week of finalized.weeks) {
    for (const sess of week.sessions) {
      const ordered = arrangeSupersetBlocks(
        orderSessionExercises(sess.exercises, {
          sessionTag: sess.sessionTag,
          methodology: effMethodology,
          goal: input.goal,
          priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          interleave: shouldInterleave(sess.sessionTag, sess.exercises),
          axialAware: /Legs|Lower|Glute|FullBody/i.test(sess.sessionTag || ''),
        }),
      );
      sess.exercises.length = 0;
      sess.exercises.push(...ordered);
    }
  }
  // Packing-v2: штамп факта заливки (сессии несут packingApplied из
  // buildSession; финализатор копирует сессии поверхностно — метка жива).
  // Честная выдача UI (isPackingActive) и revalidate-стойкость.
  if (
    input.packingV2 === true &&
    finalized.weeks.some((w: any) => (w.sessions || []).some((s: any) => (s as any).packingApplied === true))
  ) {
    (finalized as any).packingV2 = true;
  }
  // GH+инсулин памп-окно (bb-insulin-window): только пометки в памп/лёгких днях + rationale,
  // тяж-дни и объём не меняются. Ранее движок был мёртв (import-only, ни одного вызова).
  try {
    const dosesW: any = input.pedDoses || {};
    const doseValW = (v: unknown): number => {
      if (typeof v === 'number') return v;
      if (v == null) return 0;
      return (
        parseFloat(
          String(v)
            .replace(',', '.')
            .replace(/[^0-9.\-eE]/g, ''),
        ) || 0
      );
    };
    const pedsW = (pedAdapt?.activePEDs || Object.keys(input.pedDoses || {})).map((p: string) =>
      String(p).toLowerCase(),
    );
    const win = {
      hasGH:
        doseValW(dosesW.GH) > 0 ||
        pedsW.some((p: string) => /(^|[_\s-])gh|hgh|somatrop|ghrp|ipamorelin|sermorelin|cjc/.test(p)),
      ghDose: doseValW(dosesW.GH),
      hasInsulin: doseValW(dosesW.insulin) > 0 || pedsW.some((p: string) => /insulin|ins_/.test(p)),
      insulinDose: doseValW(dosesW.insulin),
      hasAAS:
        doseValW(dosesW.AAS) > 0 ||
        pedsW.some((p: string) => /test|tren|deca|nandro|bold|prim|drost|stan|oxan|methan|anadrol/.test(p)),
    };
    if (!suppressPed && insulinWindowActive(win)) {
      finalized = applyInsulinWindowToPlan(finalized, win);
    }
  } catch (e) {
    console.warn('[BB] insulin window пропущено:', e);
  }
  // G1-усиление (часть 2): ФИНАЛЬНОЕ применение рампа-потолка.
  // Первый проход живёт в недельном цикле (base-план), но финализатор и
  // пост-пассы (fill/MEV-repair/late top-up/weak-optional/
  // prioritizeBackSessions — последний сознательно добивает спину до 30/сессию)
  // возвращают неделю к анкерной цели, и рампа оставался пожеланием:
  // замер до части 2 — back W1 = 60 при cap 54 (rampStart 0.85 игнорирован).
  // Капы ПЕРЕСЧИТЫВАЮТСЯ от согласованных целей (reconcileVolumeTargets уже
  // опустил недостижимые: chest 36 → 32), иначе рампа от предсогласованной
  // цифры молча выключался (замер: chest W1 = 32 при cap 33).
  // Делод-недели rampMult не несут и не режутся.
  {
    const slack = input.volumeRamp === 'flat' ? 0.02 : 0.05;
    const finalTargets = (finalized as any).volumeTargets || {};
    const isPplSplit = String((pattern as any)?.id || '')
      .toLowerCase()
      .includes('ppl');
    const hasFemaleCycle = input.sex === 'female' && Number.isFinite(input.cycleDay);
    let peakCycleFactor = 1;
    if (hasFemaleCycle) {
      let bestScore = -1;
      for (const pw of finalized.weeks) {
        const pm = (pw as any).rampMult as number | undefined;
        if (pm == null) continue;
        const pc = cycleVolumeFactor((input.cycleDay as number) + ((pw.week || 1) - 1) * 7, input.cycleLength, input.sex);
        if (pm * pc > bestScore) {
          bestScore = pm * pc;
          peakCycleFactor = pc;
        }
      }
    }
    for (const week of finalized.weeks) {
      const mult = (week as any).rampMult as number | undefined;
      if (mult == null) continue;
      // Недели с НАЗНАЧЕННОЙ кривой объёма рампа не трогаем: авто-taper
      // (taperApplied/taper) и prep-контур (peakWeek/contestPhase/prepProtocol)
      // уже задали свой профиль — повторная резка ломала его монотонность
      // (замер fullbody_3 8 нед: W6 74→67, W7 71 — последняя taper-неделя
      // оказалась «глубже» предыдущей). Делод-недели rampMult не несут.
      const wAny = week as any;
      if (
        wAny.taperApplied === true ||
        wAny.taper === true ||
        wAny.peakWeek === true ||
        wAny.contestPhase ||
        (typeof wAny.prepProtocol === 'string' && wAny.prepProtocol)
      )
        continue;
      const pplCounts = isPplSplit
        ? {
            pullCnt: week.sessions.filter((s: any) => /Pull|Back/i.test(s.sessionTag || '')).length || 1,
            pushCnt: week.sessions.filter((s: any) => /Push|Chest/i.test(s.sessionTag || '')).length || 1,
            legsCnt: week.sessions.filter((s: any) => /Legs|Lower/i.test(s.sessionTag || '')).length || 1,
          }
        : null;
      const weekCycleFactor = hasFemaleCycle
        ? cycleVolumeFactor((input.cycleDay as number) + ((week.week || 1) - 1) * 7, input.cycleLength, input.sex)
        : 1;
      const effRampMult = hasFemaleCycle ? mult * (weekCycleFactor / (peakCycleFactor || 1)) : mult;
      const caps = rampCapsForWeek(
        Object.keys(finalTargets),
        (m: string) => Number((finalTargets as any)[m]?.targetSets) || 0,
        effRampMult,
        slack,
        pplCounts,
        level,
      );
      // Кап пишется НАЗАД на неделю — это канонический потолок плана. Его
      // читает finalizeBBPlan при повторной финализации (revalidate из
      // «Коррекции»): без записи рампа забывалась после правок (замер:
      // chest W1 29→34 — rampStart 0.85 переставал действовать).
      (week as any).rampCap = caps;
      enforceRampWeeklyCap(week.sessions, caps);
    }
    // Согласование целей ПОСЛЕ рампа: reconcileVolumeTargets выше считал пик по
    // финализированному плану, поэтому рампа опускал факт ниже согласованной цели
    // (замер: fullbody_3 chest peak 21 при цели 24 — инвариант «peak ≥ 90% цели»).
    // Повторный прогон опускает цель к реальному пику ramp-плана.
    reconcileVolumeTargets(finalized, { maxWorkingSets: sessLimits.maxWorkingSets });
  }
  // D-1b: комментарий схемы синхронизируется с фактическим числом сетов после
  // ВСЕХ урезающих проходов (рампа, MRV, реализм). Иначе «FST-7 (7×8-12)» в
  // комментарии и 4 сета в плане расходятся прямо в одном упражнении.
  const pushSchemeTrimNotes = (plan: BBPlan) => {
    const trimmed = reconcileSchemeComments(plan);
    if (trimmed.fixed <= 0) return;
    const notes: string[] = [];
    const fst7n = trimmed.byLabel[REP_SCHEMES.fst7.nameRu] || 0;
    if (fst7n > 0) {
      notes.push(
        `🎛 FST-7: финишер урезан бюджетом недели у ${fst7n} упр. (вместо 7 сетов — меньше). Схема не применяется поверх MRV: для полных 7 нужен памп-день или меньше объёма в других мышцах.`,
      );
    }
    for (const [label, n] of Object.entries(trimmed.byLabel)) {
      if (label === REP_SCHEMES.fst7.nameRu) continue;
      notes.push(
        `🎛 ${label}: у ${n} упр. сетов меньше, чем обещает схема (бюджет недели/MRV) — цифра в комментарии исправлена на фактическую.`,
      );
    }
    for (const note of notes) if (!plan.rationale.includes(note)) plan.rationale.push(note);
  };
  pushSchemeTrimNotes(finalized);
  syncBBPlanSetShape(finalized);
  // Поздняя нормализация задних дельт: метки/сводка финального плана должны
  // видеть rear-delt как плечо, но объёмные проходы выше — нет (иначе
  // реалоукейт резал бицепс Pull 8→7 после смены back→delt_rear).
  normalizePlanMuscleTags(finalized);
  // ПОЗДНИЕ МИНИМУМЫ: ранний проход финализатора стоит ДО ramp-капа, и кап
  // срезал женские дельты/икры/бицепс до нуля (аудит 2026-11: female_glute_3
  // advanced peak W3 shoulders 0). Повторяем минимумы после всех режущих
  // проходов — цели топ-апа совпадают с volumeTargets, поэтому кап не нарушен.
  const lateMinOptions = {
    level,
    patternId: pattern.id,
    sex: input.sex,
    trainingYears: input.trainingYears,
    onCourse,
    volumeRegime: suppressPed ? 'natural' : volumeRegime,
    peds: suppressPed ? [] : input.peds,
    pedDoses: suppressPed ? undefined : input.pedDoses,
    courseIntensity: suppressPed ? undefined : (input as any).courseIntensity,
    doseAwareMrv: suppressPed ? undefined : pedAdapt?.combinedMrvMultiplier,
    trainingVolumeMode: input.trainingVolumeMode,
    maxWorkingSets: sessLimits.maxWorkingSets,
    maxExercises: sessLimits.maxExercises,
    equipment: eqList,
    excludedExercises: exclIds,
    avoidAxialLoad: avAxial,
    mobilityRestrictions: effMobilityRestrictions,
    bodyweightCapability: input.bodyweightCapability,
    excludedMuscles: [...permanentlyExcludedMuscles],
    gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
    gradedInjuries,
    workMax,
    allowStrengthLifts: input.allowStrengthLifts,
    specializationSchedule: specSchedule.active ? specSchedule : undefined,
  } as any;
  (lateMinOptions as any).late = true;
  ensureBodybuildingMinimums(finalized, lateMinOptions);
  // Женские lower/glute-сплиты: после ramp-капа и реалоукейта добиваем
  // хамстринги до 90% цели, иначе glute-специализация уводит их ниже цели.
  ensureFemaleHamstringFloor(finalized, lateMinOptions);
  enforceExerciseLevels(finalized, lateMinOptions);
  // T-2: временная травма по дате недели — поздние добивки не должны возвращать
  // мышцу в те недели, где она помечена excludedMuscles.
  for (const w of finalized.weeks as any[]) {
    const wExcl =
      Array.isArray(w.excludedMuscles) && w.excludedMuscles.length > 0 ? expandExcludedMusclesSet(w.excludedMuscles) : null;
    if (!wExcl) continue;
    for (const s of w.sessions || []) {
      const removed = new Set<string>();
      s.exercises = (s.exercises || []).filter((ex: any) => {
        if (wExcl.has(String(ex.muscle || '').toLowerCase()) || wExcl.has(collapseKey(ex.muscle))) {
          removed.add(ex.name);
          return false;
        }
        return true;
      });
      if (removed.size > 0) {
        for (const rem of s.exercises as any[]) {
          if (rem.supersetWith && removed.has(rem.supersetWith)) {
            delete rem.supersetWith;
            delete rem.supersetGroup;
            delete rem.supersetSlot;
            if (Number(rem.restSeconds) === 0) rem.restSeconds = 60;
          }
        }
      }
    }
  }
  for (const w of finalized.weeks as any[]) {
    for (const s of w.sessions || []) {
      s.exercises = arrangeSupersetBlocks(
        orderSessionExercises(s.exercises || [], {
          sessionTag: s.sessionTag,
          methodology: effMethodology,
          goal: input.goal,
          priorityMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          leadMuscles: [...weakPoints, ...(focusGroup ? [focusGroup] : [])],
          interleave: shouldInterleave(s.sessionTag, s.exercises),
          axialAware: /Legs|Lower|Glute|FullBody/i.test(s.sessionTag || ''),
        }),
      );
    }
  }
  // Поздние добивки могли добавить упражнение уже ПОСЛЕ финализатора.
  // Правило прогрессии обязано быть у каждого — иначе bb-visual/прогрессия
  // падают на новом движении без правила.
  assignProgressionRules(finalized, lateMinOptions);
  // `topSetPctMultiplier` уже применён в applyPostPhaseProcessing (для straight-сетов ко всем сетам,
  // для пирамид к [0]). Если поздние проходы переписали веса одинаковым значением — применяем
  // повторно ТОЛЬКО если вес топ-сета ещё не был сдвинут этим проходом.
  if (effAutoReg && Number.isFinite(effAutoReg.topSetPctMultiplier) && effAutoReg.topSetPctMultiplier !== 1) {
    const preScaleTag = '__autoRegTopScaled';
    for (const w of finalized.weeks as any[]) {
      if (w.deload === true || w.phase === 'deload' || w.taper === true || w.taperApplied === true) continue;
      for (const s of w.sessions || [])
        for (const e of s.exercises || []) {
          if (e.warmupActivator || e[preScaleTag]) continue;
          const ws = Array.isArray(e.workSets) ? e.workSets : [];
          if (ws.length >= 2 && ws[0] && ws[1] && ws[0].weight > 0) {
            if (ws[0].weight === ws[1].weight) {
              ws[0].weight = Math.round(ws[0].weight * effAutoReg.topSetPctMultiplier * 10) / 10;
              e[preScaleTag] = true;
            } else if (effAutoReg.topSetPctMultiplier < 1 && ws[0].weight > ws[1].weight) {
              ws[0].weight = Math.max(2.5, Math.round(ws[1].weight * effAutoReg.topSetPctMultiplier * 10) / 10);
              e[preScaleTag] = true;
            }
          }
        }
    }
  }
  // Финальные проходы могли менять e.rir, не трогая рабочие подходы (или
  // наоборот). Сводим их только когда ВСЕ сеты упражнения несут один RIR:
  // техники (BFR/DC/drop-set) законно держат разные RIR по сетам, их не ломаем.
  for (const w of finalized.weeks as any[]) {
    for (const s of w.sessions || [])
      for (const e of s.exercises || []) {
        const ws = Array.isArray(e.workSets) ? e.workSets : [];
        if (ws.length === 0) continue;
        const rirs = ws.map((set: any) => Math.max(0, Math.min(5, Number(set.rir) || 0)));
        const uniform = rirs.every((r: number) => r === rirs[0]);
        const hasTechnique = ws.some((set: any) => !!set.technique);
        if (uniform && !hasTechnique) e.rir = rirs[0];
      }
  }
  syncBBPlanSetShape(finalized);
  // Аудит 2026-11: после ВСЕХ режущих проходов (рампа, синхронизация схем,
  // женские добивки) в рабочей неделе не должно оставаться упражнений с 1
  // сетом. Сет не добавляем — переносим один у той же мышцы (donor ≥ 3).
  // Только generic-путь: cycle/program имеют собственные baseline-пост-проходы.
  repairSingleSetExercises(finalized);
  syncBBPlanSetShape(finalized);
  // Пост-финализаторные проходы (PED/rep-схемы, BFR, рампа) могут снова
  // добавить сеты уже после early-guard в finalize. Финальный effective-MRV
  // кламп — здесь, ДО снимка/сверки целей, чтобы weeklyVolume и validation
  // описывали уже очищенный план (иначе glutes 14 > 12×1.15 у новичка).
  enforceFinalEffectiveMrv(finalized);
  // FullBody и high-tier курсовые сессии (cap ≥ 52): поздние добивки
  // (fill optional + ensureBodybuildingMinimums) не должны выводить суммарное
  // число рабочих подходов за канонический потолок сессии (sessLimits.maxWorkingSets).
  if (
    sessLimits.maxWorkingSets > 0 &&
    (/fullbody/i.test(String(pattern?.id || '')) || sessLimits.maxWorkingSets >= 52)
  ) {
    const cap = sessLimits.maxWorkingSets;
    for (const w of finalized.weeks as any[]) {
      if (w.phase === 'deload' || w.deload) continue;
      for (const s of w.sessions || []) {
        const working = (s.exercises || []).filter((e: any) => !e.warmupActivator);
        let sum = working.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        if (sum <= cap) continue;
        const isProtectedScheme = (e: any) =>
          Number(e.schemeAssignedSets) > 0 || /FST-?7|GVT|Gironda/i.test(String(e.comment || ''));
        const order = [
          ...working.filter((e: any) => (e as any).optional).sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
          ...working
            .filter((e: any) => !(e as any).optional && e.role === 'accessory' && !isProtectedScheme(e))
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
          ...working
            .filter((e: any) => !(e as any).optional && e.role === 'primary' && !isProtectedScheme(e))
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
        ];
        for (const e of order) {
          if (sum <= cap) break;
          while (sum > cap && (e.sets || 0) > 2) {
            e.sets -= 1;
            if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
            sum -= 1;
          }
        }
      }
    }
  }
  const hitPreserveHigherRir = (effAutoReg?.rirShift ?? 0) > 0 || (vbtReg?.rirShift ?? 0) > 0;
  // Позднее закрепление методологий (HIT / SMH / Myo-rep match) ставим ДО финальной реконсиляции целей,
  // чтобы target_volume_deficit не опирался на старые объёмы до срезки HIT/Myo-rep.
  applyLateMethodologyEnforcement(finalized, effMethodology, input.tempoProfile, { preserveHigherRir: hitPreserveHigherRir });
  syncBBPlanSetShape(finalized);
  pushSchemeTrimNotes(finalized);
  reconcileVolumeTargets(finalized, { maxWorkingSets: sessLimits.maxWorkingSets });
  if (effMethodology === 'pre_exhaust') applyPreExhaustLoadsToPlan(finalized);
  if (input.dupMode && input.dupMode !== 'none') {
    if (level === 'beginner') {
      const msg = `⛔ DUP (${input.dupMode}): волновая периодизация отключена для beginner — начинающим важнее стабильный диапазон 8–12 повторов и освоение техники.`;
      if (!finalized.rationale.includes(msg)) finalized.rationale.push(msg);
    } else {
      const dupPlan = applyDUPOverlay(finalized, {
        mode: input.dupMode,
        cycleDays: input.dupMode === 'full_dup' ? 3 : 2,
        muscles: input.dupMuscles && input.dupMuscles.length ? input.dupMuscles : undefined,
      });
      finalized.weeks = dupPlan.weeks;
      finalized.rationale = dupPlan.rationale;
    }
  }
  // После DUP повторно закрепляем темп/RIR только для SMH/Myo (или HIT без затирания DUP-лёгких дней).
  applyLateMethodologyEnforcement(finalized, effMethodology, input.tempoProfile, { preserveHigherRir: hitPreserveHigherRir });
  // P1-1: финальное округление весов по доступным блинам ПОСЛЕ всех весовых проходов
  // (rehab/схемы/BFR/pre_exhaust/DUP); гриф 20 кг применяется только к штанговым упражнениям.
  if (input.availablePlates && input.availablePlates.length > 0) {
    applyPlateRoundingToPlan(finalized, input.availablePlates, 20);
  }
  // Фаза 3: жёсткий бюджет времени сессии (суперсеты + сжатие подсобки и запасного отдыха).
  if (enforceMaxSessionMinutes(finalized, input.maxSessionMinutes, effMethodology)) {
    pushSchemeTrimNotes(finalized);
    reconcileVolumeTargets(finalized, { maxWorkingSets: sessLimits.maxWorkingSets });
  }
  // M/L/K: финальный снимок ФАКТА — одной точкой (bb-plan-snapshot.engine).
  // `finalizeBBPlan` снимает weeklyVolume/validation/balanceReport/report в конце
  // СВОЕГО прохода, но билдер после финализатора ещё меняет план: rehab-возврат,
  // дневниковая коррекция, VBT, RIR-волна, вторая разгрузка, схемы интенсивности,
  // BFR, blast/cruise, рампа, сверка комментариев схемы. Замер на матрице
  // (192 плана): `weeklyVolume` расходился в 191/192 (back W1: 12.5 эффективных
  // сетов против фактических 11.5), `validation` в 20 планах хранил ОШИБКИ,
  // которых в итоговом плане нет; `expandedSummary` («Итого: N рабочих сетов/нед»)
  // расходился в 508/512 планов (до 82 сетов); строка «Частота на группу/нед»
  // считалась по расписанию сплита и расходилась в 902 случаях на 512 планах.
  // Пересчитываем ровно те же объекты теми же функциями — тогда отчёт, печать,
  // CSV и карточки качества описывают план, который пользователь реально получит.
  refreshBBPlanSnapshots(finalized, {
    validationOptions: {
      level,
      trainingYears: input.trainingYears,
      equipment: eqList,
      excludedExercises: exclIds,
      excludedMuscles: [...permanentlyExcludedMuscles],
      avoidAxialLoad: avAxial,
      checkOrder: true,
      methodology: effMethodology,
      specializationTargets: [...new Set([...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])])],
      onCourse,
      maxWorkingSets: sessLimits.maxWorkingSets,
      maxExercises: sessLimits.maxExercises,
    },
    specTargets: [...new Set([...weakPoints, ...allSpecTargets, ...(focusGroup ? [focusGroup] : [])])],
    canonicalMuscle: (m: string) => (WEAK_TO_MUSCLE as Record<string, string>)[m] || m,
    refreshFrequency: true,
    refreshValidationRationale: true,
    refreshRotationRationale: true,
  });
  // Поздние проходы изменили план после финализатора — подпись должна
  // соответствовать ИТОГОВОМУ плану, иначе первый UI-revalidate не no-op.
  stampBBPlanFinalizeSignature(finalized);
  return finalized;
}

/* ───────────────────────── Cross-Day WeakPoints Compensation ───────────────────────── */

/** Карта: слабая мышца → подходящие теги дней, куда можно вставить feeder. */
const WEAKPOINT_DAY_TAGS: Record<string, string[]> = {
  chest: ['Push', 'Upper', 'FullBody', 'Chest'],
  back: ['Pull', 'Upper', 'FullBody', 'Back'],
  shoulders: ['Push', 'Pull', 'Upper', 'FullBody', 'Shoulders'],
  delt_front: ['Push', 'Upper', 'FullBody', 'Shoulders'],
  delt_mid: ['Push', 'Upper', 'FullBody', 'Shoulders'],
  delt_rear: ['Pull', 'Upper', 'FullBody', 'Shoulders'],
  biceps: ['Pull', 'Upper', 'FullBody', 'Arms'],
  triceps: ['Push', 'Upper', 'FullBody', 'Arms'],
  forearms: ['Pull', 'Upper', 'FullBody', 'Arms'],
  traps: ['Pull', 'Upper', 'FullBody', 'Back'],
  quads: ['Legs', 'Lower', 'FullBody'],
  hamstrings: ['Legs', 'Lower', 'FullBody'],
  glutes: ['Legs', 'Lower', 'FullBody'],
  calves: ['Legs', 'Lower', 'FullBody'],
  abs: ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'FullBody', 'Core'],
  core: ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'FullBody', 'Core'],
};

/** Cross-day компенсация: если слабая мышца получает < MEV за неделю, добавляет feeder в ближайший релевантный день. */
function compensateCrossDayWeakPoints(
  plan: BBPlan,
  weakPoints: string[],
  level: string,
  workMax: Record<string, number>,
  equipment: string[],
  pedMrvMult: number,
  avAxial: boolean = false,
  phaseByWeek?: Map<number, BBPhase>,
  excludeIds: string[] = [],
  mobilityRestrictions?: string[],
  globalExcludedMuscles?: Set<string>,
  bodyweightCapability?: any,
  allowStrengthLifts?: boolean,
  bannedPatterns?: string[],
): BBPlan {
  if (!plan.weeks || plan.weeks.length === 0) return plan;
  // Аудит Sep 2026: было `{ week, sessions }` — phase/deload терялись, все weak-планы
  // шли без фазовой разметки (volume/RIR периодизация молча выключалась).
  const weeks = plan.weeks.map((w) => ({
    ...w,
    week: w.week,
    sessions: w.sessions.map((s) => ({ ...s, exercises: [...s.exercises] })),
  }));
  const normLvl = normLevel(level);
  const usedAcrossWeeks = new Set<string>(); // (weekIdx|sessionIdx|exName) — глобальная дедупликация по плану

  // BUG-B1: считаем объём PER-WEEK (а не за весь план).
  // Раньше: totalSets суммировал все недели → 12-нед план chest=6×12=72 >> MEV=8 → feeder НИКОГДА.
  // Теперь: для каждой недели отдельно проверяем < MEV и добавляем feeder в эту конкретную неделю.
  for (const wpRaw of weakPoints) {
    const wp = collapseKey(wpRaw);
    if (globalExcludedMuscles?.has(wp)) continue;
    const lm = getVolumeLandmarks(normLvl, wp);
    if (!lm) continue;
    const targetMEV = Math.round(lm.mev * (pedMrvMult || 1));
    const allowedTags = WEAKPOINT_DAY_TAGS[wp] ?? ['Upper', 'FullBody'];

    // Идём по каждой неделе отдельно
    for (let wi = 0; wi < weeks.length; wi++) {
      // 26.09.2026 (аудит): делод/тапер-недели НЕ добиваем feeder'ами — низкий объём
      // там намеренный (паритет с addAdaptiveMEVFeeders в bb-finalize, который их скипает).
      // Без этого guard'а делод-неделя (объём ×0.6 < MEV) всегда получала +2 сета слабой мышцы.
      const wkFlags = weeks[wi] as any;
      if (wkFlags.deload || wkFlags.phase === 'deload' || wkFlags.taper || wkFlags.taperApplied || wkFlags.isDeloadLike)
        continue;
      const wkExclCp = expandExcludedMusclesSet(wkFlags.excludedMuscles || []);
      if (wkExclCp.has(wp)) continue;
      // Считаем недельный объём по слабой мышце
      let weekSets = 0;
      for (const s of weeks[wi].sessions) {
        for (const ex of s.exercises) {
          if (collapseKey(ex.muscle) === wp) weekSets += ex.workSets?.length || ex.sets || 0;
        }
      }
      if (weekSets >= targetMEV) continue; // эта неделя уже достаточно нагружена

      // B2: приоритет дню, в котором мышца УЖЕ есть, но объём < MEV (добиваем до MEV).
      // Только если такого дня нет — ищем день без мышцы (cross-day compensation).
      let bestSlot: { weekIdx: number; sessionIdx: number; session: any } | null = null;
      let bestScore = -Infinity;
      // Сначала — дни С мышцей (добить до MEV)
      for (let si = 0; si < weeks[wi].sessions.length; si++) {
        const sess = weeks[wi].sessions[si];
        const tag = (sess.sessionTag || '').toLowerCase();
        if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
        const hasMuscle = sess.exercises.some((e: any) => collapseKey(e.muscle) === wp);
        if (!hasMuscle) continue; // в этой итерации ищем только дни С мышцей
        const key = `${wi}|${si}|${wp}`;
        if (usedAcrossWeeks.has(key)) continue;
        const score = sess.exercises.length * 10 + (si === weeks[wi].sessions.length - 1 ? 5 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestSlot = { weekIdx: wi, sessionIdx: si, session: sess };
        }
      }
      // B2 fallback: если день С мышцей не найден — ищем день БЕЗ мышцы (cross-day)
      if (!bestSlot) {
        bestScore = -Infinity;
        for (let si = 0; si < weeks[wi].sessions.length; si++) {
          const sess = weeks[wi].sessions[si];
          const tag = (sess.sessionTag || '').toLowerCase();
          if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
          if (sess.exercises.some((e: any) => collapseKey(e.muscle) === wp)) continue; // уже есть
          const key = `${wi}|${si}|${wp}`;
          if (usedAcrossWeeks.has(key)) continue;
          const score = sess.exercises.length * 10 + (si === weeks[wi].sessions.length - 1 ? 5 : 0);
          if (score > bestScore) {
            bestScore = score;
            bestSlot = { weekIdx: wi, sessionIdx: si, session: sess };
          }
        }
      }
      if (!bestSlot) continue;

      // Выбрать feeder-упражнение: изоляция на wp, не rear-delt в push, не junk
      const normEqFeeder = normalizeEquipmentIds(equipment || []);
      const feederPred = (strict: boolean) => (e: any) => {
        const raw = e.group;
        const mg = collapseKey(trueMuscleOf(e) || raw);
        if (raw !== wp && mg !== wp) return false;
        if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
        if (isBBJunk(e) || isInappropriateBB(e)) return false;
        if (isPoolPolicyBlocked(e, { level: normLvl, allowStrengthLifts, bannedPatterns })) return false;
        if (!isBodyweightCapable(e, bodyweightCapability)) return false;
        if (isRearDeltExercise(e.name) && (bestSlot.session.sessionTag || '').toLowerCase().includes('push'))
          return false;
        return isCandidateAllowed(e, {
          level,
          strictLevel: strict,
          equipment: normEqFeeder,
          excludedExercises: excludeIds,
          avoidAxialLoad: avAxial,
          mobilityRestrictions,
          maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
        });
      };
      let feederPool = (EXERCISE_CATALOG as any[]).filter(feederPred(true));
      if (!feederPool.length) feederPool = (EXERCISE_CATALOG as any[]).filter(feederPred(false));
      if (!feederPool.length) continue;
      // Берём самое короткое (минимизируем время) изоляционное упражнение.
      // Строгий A/B: при stash'нутом avoid сессии-слота предпочитаем
      // не-avoided паттерн (мягко — фидер обязан встать ради MEV).
      const slotAvoid: string[] = (bestSlot.session as any)?.abAvoidPatterns || [];
      feederPool.sort((a, b) => {
        const lenDiff = (a.name?.length || 0) - (b.name?.length || 0);
        if (!slotAvoid.length) return lenDiff;
        let pa = 0,
          pb = 0;
        try {
          if (slotAvoid.includes(derivePattern(a))) pa -= 1000;
          if (slotAvoid.includes(derivePattern(b))) pb -= 1000;
        } catch {
          /* одно упражнение не ломает неделю */
        }
        return pb - pa || lenDiff;
      });
      const fData = feederPool[0];
      const fName = fData.name || fData.id;
      const fBase = (workMax as any)[wp] || DEFAULT_WORKMAX[wp] || 50;
      const feederWeight = Math.max(5, Math.round(fBase * 0.3 * 10) / 10);
      const fTempo = tempoFor('памп', undefined, phaseByWeek?.get(weeks[bestSlot.weekIdx].week) || 'accumulation');
      const feederSetCount = 2;
      bestSlot.session.exercises.push({
        muscle: wp,
        name: fName,
        role: 'accessory' as const,
        character: 'памп' as DayCharacter,
        sets: feederSetCount,
        repsRange: [15, 20] as [number, number],
        rir: 3,
        workSets: Array.from({ length: feederSetCount }, () => ({
          reps: 18,
          rir: 3,
          weight: feederWeight,
          tempo: fTempo.notation,
          restSeconds: 30,
        })),
        exerciseName: fName,
        tempoSpec: fTempo.notation,
        restSeconds: 30,
        comment: `Cross-day weak-point feeder для ${wp}: 2×15-20 RIR 3 @${feederWeight}кг, добивочный памп-сет в ближайшем релевантном дне (недельный объём < MEV ${targetMEV}).`,
        warmupSets: [],
        rationale: 'Weak-point coverage: вставка feeder-сетов, чтобы достичь MEV.',
      });
      usedAcrossWeeks.add(`${bestSlot.weekIdx}|${bestSlot.sessionIdx}|${wp}`);
    } // for wi
  } // for wpRaw
  return { ...plan, weeks };
}

/* ──────────── Применение макроцикла к ББ-плану ──────────── */

/**
 * Применить фазы макроцикла (5 фаз: endurance/strength/peak/competition/transition)
 * к существующему BBPlan. Перераспределяет объём/интенсивность по неделям.
 *
 * Логика:
 *  - Для каждой недели плана находим макро-блок (по weekOffset+weeks).
 *  - Маппим MacroPhase → BBPhase через phase-bridge (endurance→accumulation, и т.д.).
 *  - Применяем getPhaseVolumeMult() к кол-ву сетов на упражнение.
 *  - Корректируем RIR: competition/peaking → RIR→0-1, transition/deload → +3, остальные → базовый.
 *  - Корректируем deload-флаг: transition/deload → deload=true.
 *  - Возвращаем НОВЫЙ план (immutable). Старый не трогаем.
 */
export function applyMacrocycleToBBPlan(plan: BBPlan, macro: Macrocycle | BBMacrocycle): BBPlan {
  if (!macro?.blocks || macro.blocks.length === 0 || plan.weeks.length === 0) return plan;

  const isBbMacro = 'trainingFocus' in macro;
  if (isBbMacro) {
    return applyBbMacroToBBPlan(plan, macro as BBMacrocycle);
  }

  // PL-макроцикл (Macrocycle, 5 фаз)
  const findBlockForWeek = (weekNum: number) => {
    for (const block of macro.blocks) {
      if (weekNum >= block.weekOffset && weekNum < block.weekOffset + block.weeks) return block;
    }
    return null;
  };

  const macroPhaseToBBPhase: Record<MacroPhase, BBPhase> = {
    endurance: 'accumulation',
    strength: 'intensification',
    peak: 'peaking',
    competition: 'peaking',
    transition: 'deload',
  };

  const newWeeks = plan.weeks.map((wk, wi) => {
    const weekNum = wi + 1;
    const block = findBlockForWeek(weekNum);
    if (!block) return wk;
    const bbPhase: BBPhase = macroPhaseToBBPhase[block.phase] ?? 'accumulation';
    const volMult = getPhaseVolumeMult(bbPhase);
    const isDeload = bbPhase === 'deload';
    const blockWeek = weekNum - block.weekOffset + 1;
    const periodicDeload =
      !isDeload && (block.phase === 'endurance' || block.phase === 'strength') && blockWeek % 4 === 0;
    const rirShift = bbPhase === 'peaking' ? -2 : bbPhase === 'deload' ? +3 : 0;
    const sessions = wk.sessions.map((ses) => {
      const exs = ses.exercises
        .map((ex) => {
          if ((ex as any).warmupActivator) return ex;
          const origSets = Math.max(1, Number(ex.sets) || 1);
          const effectiveVolMult = periodicDeload ? volMult * 0.6 : volMult;
          const effectiveRirShift = periodicDeload ? Math.max(rirShift, 2) : rirShift;
          const rawTargetSets = Math.round((ex.sets || 0) * effectiveVolMult);
          const targetSets = origSets <= 1 ? Math.max(1, rawTargetSets) : Math.max(2, rawTargetSets);
          const newRir = (isDeload || periodicDeload)
            ? Math.max(3, Math.min(5, (ex.rir ?? 2) + effectiveRirShift))
            : Math.max(0, Math.min(5, (ex.rir ?? 2) + effectiveRirShift));
          const weightScale = periodicDeload ? 0.8 : 1;
          const workSets = Array.from({ length: targetSets }, (_, i) => {
            const src = ex.workSets[i];
            if (src) {
              return {
                ...src,
                ...(weightScale !== 1 && Number(src.weight) > 0 ? { weight: Math.round(src.weight * weightScale * 10) / 10 } : {}),
                rir: (isDeload || periodicDeload) ? Math.max(3, Math.min(5, (src.rir ?? 2) + effectiveRirShift)) : Math.max(0, Math.min(5, (src.rir ?? 2) + effectiveRirShift)),
              };
            }
            const tpl = ex.workSets[0] ?? { reps: 8, rir: 2, weight: 0, restSeconds: 90 };
            return {
              ...tpl,
              ...(weightScale !== 1 && Number(tpl.weight) > 0 ? { weight: Math.round(tpl.weight * weightScale * 10) / 10 } : {}),
              rir: (isDeload || periodicDeload) ? Math.max(3, Math.min(5, (tpl.rir ?? 2) + effectiveRirShift)) : Math.max(0, Math.min(5, (tpl.rir ?? 2) + effectiveRirShift)),
            };
          });
          return {
            ...ex,
            sets: targetSets,
            rir: newRir,
            workSets,
          };
        })
        .filter((ex) => !(block.phase === 'competition' && !(ex as any).warmupActivator && ex.role !== 'primary'));
      const keptNames = new Set(exs.map((e: any) => e.exerciseName || e.name));
      const cleanExs = exs.map((e: any) => {
        if (e.supersetWith && !keptNames.has(e.supersetWith)) {
          const { supersetWith: _w, supersetGroup: _g, supersetSlot: _s, ...rest } = e;
          return Number(rest.restSeconds) === 0 ? { ...rest, restSeconds: 60 } : rest;
        }
        return e;
      });
      return { ...ses, exercises: cleanExs };
    });
    return { ...wk, phase: bbPhase, deload: isDeload || periodicDeload, ...(isDeload || periodicDeload ? { isDeloadLike: true } : {}), sessions };
  });

  const phaseList = macro.blocks.map((b) => `${b.phase}×${b.weeks}`).join(' → ');
  const newRationale = [
    ...(plan.rationale ?? []),
    `Макроцикл применён: ${phaseList} (фазы маппированы, объём × ${getPhaseVolumeMult('accumulation')}/${getPhaseVolumeMult('intensification')}/${getPhaseVolumeMult('peaking')}/${getPhaseVolumeMult('deload')})`,
  ];

  const out: BBPlan = { ...plan, weeks: newWeeks, rationale: newRationale };
  refreshBBPlanSnapshots(out, { refreshFrequency: true, refreshValidationRationale: true, refreshRotationRationale: false });
  return out;
}

/**
 * Позднее закрепление специфических методологий (HIT Heavy Duty / SMH / Myo-rep match)
 * ПОСЛЕ всех гарантирующих/добавляющих проходов (`arm-guarantee`, `auto-MEV-feeder`, `finalizeBBPlan`).
 * Единый источник для `buildBBPlan`, `programToBBPlan` и `convertCycleToBBPlan`.
 */
export function applyLateMethodologyEnforcement(
  plan: BBPlan,
  effMethodology?: SessionMethodology | string,
  tempoProfile?: string,
  opts?: { preserveHigherRir?: boolean },
): boolean {
  if (
    effMethodology !== 'hit_heavy_duty' &&
    effMethodology !== 'smh_lengthened' &&
    effMethodology !== 'myo_rep_match'
  ) {
    return false;
  }
  let methAdjusted = false;
  for (const w of plan.weeks || []) {
    const wAny: any = w;
    if (wAny.deload || wAny.phase === 'deload') continue;
    const isHitProtectedWeek =
      wAny.isDeloadLike ||
      wAny.taper ||
      wAny.taperApplied ||
      wAny.cruiseWeek ||
      wAny.peakWeek ||
      wAny.contestPhase;
    if (effMethodology === 'hit_heavy_duty' && isHitProtectedWeek) continue;
    for (const s of w.sessions || []) {
      for (const ex of s.exercises || []) {
        if ((ex as any).warmupActivator) continue;
        const cmt = String(ex.comment || '');
        const safetyProtected =
          (ex as any).rehabProtected === true ||
          (ex as any).painRelief === true ||
          /(?:^|[^а-яё])(?:реабилитац|рехаб|болевой|болезненн|боль(?![шн])|пкт|круиз|dup.*лёгк|щадящ)/i.test(cmt);
        if (effMethodology === 'hit_heavy_duty') {
          if (safetyProtected) continue;
          const targetSets = Math.min(2, Math.max(1, ex.sets || 2));
          if (ex.sets !== targetSets) {
            ex.sets = targetSets;
            methAdjusted = true;
          }
          if (Array.isArray(ex.workSets) && ex.workSets.length > ex.sets) {
            ex.workSets = ex.workSets.slice(0, ex.sets);
          }
          if (!opts?.preserveHigherRir) {
            if (typeof ex.rir !== 'number' || ex.rir > 1) {
              ex.rir = 1;
              methAdjusted = true;
            }
            for (const ws of ex.workSets || []) {
              if (typeof ws.rir !== 'number' || ws.rir > 1) ws.rir = 1;
            }
          }
          if (ex.role === 'primary') {
            ex.restSeconds = Math.max(180, ex.restSeconds || 0);
            for (const ws of ex.workSets || []) {
              ws.restSeconds = Math.max(180, ws.restSeconds || 0);
            }
          }
          if (!(ex.comment || '').includes('HIT Heavy Duty')) {
            ex.comment = ex.comment
              ? `${ex.comment} · HIT Heavy Duty (1–2 отказных подхода)`
              : 'HIT Heavy Duty (1–2 отказных подхода)';
          }
        } else if (effMethodology === 'smh_lengthened') {
          const hasExplicitTempoProfile = !!tempoProfile && tempoProfile !== 'auto';
          const isNegativeTempo = ex.tempoSpec === '4-2-1-0' || (ex as any).negativeTempo === true;
          if (!hasExplicitTempoProfile && !isNegativeTempo && !safetyProtected && !wAny.isDeloadLike) {
            if (ex.tempoSpec !== '3-1-1-0') {
              ex.tempoSpec = '3-1-1-0';
              methAdjusted = true;
            }
            for (const ws of ex.workSets || []) {
              if ((ws as any).tempo !== '3-1-1-0') {
                (ws as any).tempo = '3-1-1-0';
                methAdjusted = true;
              }
            }
          }
          if (!(ex.comment || '').includes('SMH')) {
            ex.comment = ex.comment
              ? `${ex.comment} · SMH: акцент на растянутую фазу (пауза 1 с внизу)`
              : 'SMH: акцент на растянутую фазу (пауза 1 с внизу)';
          }
        } else if (effMethodology === 'myo_rep_match') {
          const nm = String(ex.exerciseName || ex.name || '');
          const isIso =
            String((ex as any).exerciseType || '').toLowerCase() === 'isolation' ||
            (ex.role === 'accessory' &&
              /разгиб|сгиб|развод|сведен|мах|отвед|тяга к лицу|кроссовер|подъём на носки|пуловер|шраг|fly|curl|raise|extension|pushdown/i.test(
                nm,
              ));
          if (isIso) {
            const lo = Math.max(12, ex.repsRange?.[0] || 12);
            const hi = Math.max(15, lo + 3, ex.repsRange?.[1] || 15);
            ex.repsRange = [lo, hi];
            if ((ex.sets || 0) > 3) {
              ex.sets = 3;
              if (Array.isArray(ex.workSets)) ex.workSets = ex.workSets.slice(0, 3);
            }
            for (const ws of ex.workSets || []) {
              if ((Number(ws.reps) || 0) < lo) ws.reps = lo;
            }
            if (!(ex.comment || '').includes('Myo-rep match')) {
              ex.comment = ex.comment
                ? `${ex.comment} · Myo-rep match: 1 активационный + мини-сеты по 3–5 повт.`
                : 'Myo-rep match: 1 активационный + мини-сеты по 3–5 повт.';
            }
            methAdjusted = true;
          }
        }
      }
    }
  }
  if (methAdjusted) syncBBPlanSetShape(plan);
  return methAdjusted;
}

/**
 * Жёсткий бюджет времени сессии (`maxSessionMinutes`): суперсеты-антагонисты +
 * поэтапное бережное сжатие подсобки и запасного отдыха без осиротевших пар.
 */
export function enforceMaxSessionMinutes(
  plan: BBPlan,
  maxSessionMinutes?: number,
  methodology?: SessionMethodology | string,
): boolean {
  if (!maxSessionMinutes || maxSessionMinutes < 20) return false;
  const budgetSec = maxSessionMinutes * 60;
  let timeTrimApplied = false;

  const cleanupOrphanSupersets = (session: BBSession) => {
    const counts = new Map<number, number>();
    for (const e of session.exercises) {
      const g = Number((e as any).supersetGroup || 0);
      if (g > 0) counts.set(g, (counts.get(g) || 0) + 1);
    }
    for (const e of session.exercises) {
      const g = Number((e as any).supersetGroup || 0);
      if (g > 0 && (counts.get(g) || 0) < 2) {
        delete (e as any).supersetGroup;
        delete (e as any).supersetSlot;
        delete (e as any).supersetWith;
        if ((Number(e.restSeconds) || 0) < 60) {
          e.restSeconds = 60;
          for (const ws of e.workSets || []) ws.restSeconds = 60;
        }
      }
    }
  };

  for (const w of plan.weeks || []) {
    for (const s of w.sessions || []) {
      if (estimateSessionTimeWithSupersets(s).supersetSeconds <= budgetSec) continue;
      const paired = applySupersetPairsToSession(s, maxSessionMinutes, { methodology });
      if (paired.pairsApplied > 0) timeTrimApplied = true;
      while (estimateSessionTimeWithSupersets(s).supersetSeconds > budgetSec) {
        const victim =
          [...s.exercises]
            .reverse()
            .find((e) => !(e as any).warmupActivator && e.role === 'accessory' && (e.sets || 0) > 2) ||
          [...s.exercises].reverse().find((e) => !(e as any).warmupActivator && (e.sets || 0) > 2);
        if (!victim) break;
        victim.sets -= 1;
        if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets) {
          victim.workSets = victim.workSets.slice(0, victim.sets);
        }
        timeTrimApplied = true;
      }
      let guard = 60;
      while (estimateSessionTimeWithSupersets(s).supersetSeconds > budgetSec && guard-- > 0) {
        const accDown = [...s.exercises]
          .reverse()
          .find((e) => !(e as any).warmupActivator && e.role === 'accessory' && (e.sets || 0) > 1);
        if (accDown) {
          accDown.sets -= 1;
          if (Array.isArray(accDown.workSets) && accDown.workSets.length > accDown.sets) {
            accDown.workSets = accDown.workSets.slice(0, accDown.sets);
          }
          timeTrimApplied = true;
          continue;
        }
        const workingExs = s.exercises.filter((e) => !(e as any).warmupActivator);
        if (workingExs.length > 3) {
          const muscleCounts = new Map<string, number>();
          for (const e of workingExs) {
            const m = String(e.muscle || '');
            muscleCounts.set(m, (muscleCounts.get(m) || 0) + 1);
          }
          const dropVictim =
            [...s.exercises]
              .reverse()
              .find(
                (e) =>
                  !(e as any).warmupActivator &&
                  e.role === 'accessory' &&
                  (muscleCounts.get(String(e.muscle || '')) || 0) > 1,
              ) || [...s.exercises].reverse().find((e) => !(e as any).warmupActivator && e.role === 'accessory');
          if (dropVictim) {
            const idx = s.exercises.indexOf(dropVictim);
            if (idx >= 0) {
              s.exercises.splice(idx, 1);
              cleanupOrphanSupersets(s);
              applySupersetPairsToSession(s, maxSessionMinutes, { methodology });
              timeTrimApplied = true;
              continue;
            }
          }
        }
        let bestRestEx: (typeof s.exercises)[number] | null = null;
        let bestSlack = 0;
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          const restFloor =
            e.role === 'primary' && methodology === 'hit_heavy_duty' ? 180 : e.role === 'accessory' ? 60 : 90;
          const cur = e.restSeconds || 0;
          const slack = cur - restFloor;
          if (slack > 0 && cur > (bestRestEx?.restSeconds || 0)) {
            bestRestEx = e;
            bestSlack = slack;
          }
        }
        if (bestRestEx && bestSlack > 0) {
          const restFloor =
            bestRestEx.role === 'primary' && methodology === 'hit_heavy_duty'
              ? 180
              : bestRestEx.role === 'accessory'
                ? 60
                : 90;
          const nextRest = Math.max(restFloor, (bestRestEx.restSeconds || restFloor) - 15);
          bestRestEx.restSeconds = nextRest;
          for (const ws of bestRestEx.workSets || []) {
            ws.restSeconds = nextRest;
          }
          timeTrimApplied = true;
          continue;
        }
        break;
      }
      cleanupOrphanSupersets(s);
    }
  }
  if (timeTrimApplied) {
    syncBBPlanSetShape(plan);
    if (!Array.isArray(plan.rationale)) plan.rationale = [];
    const msg = `⏱ Бюджет ${maxSessionMinutes} мин: применены суперсеты/сжатие подсобки для соблюдения лимита времени.`;
    if (!plan.rationale.includes(msg)) plan.rationale.push(msg);
  }
  return timeTrimApplied;
}

/**
 * BB-макроцикл → BBPlan. Применяет BB-специфичные volume mult и RIR.
 */
function applyBbMacroToBBPlan(plan: BBPlan, macro: BBMacrocycle): BBPlan {
  const BB_VOLUME = {
    hypertrophy: { compound: 1.0, accessory: 1.0 },
    strength: { compound: 0.85, accessory: 0.8 },
    contest_prep: { compound: 0.5, accessory: 0.3 },
    transition: { compound: 0.5, accessory: 0.3 },
  };
  const BB_RIR = {
    hypertrophy: { compound: [2, 3] as [number, number], accessory: [3, 4] as [number, number] },
    strength: { compound: [1, 2] as [number, number], accessory: [2, 3] as [number, number] },
    contest_prep: { compound: [0, 1] as [number, number], accessory: [1, 2] as [number, number] },
    transition: { compound: [3, 4] as [number, number], accessory: [4, 5] as [number, number] },
  };
  // P2-4 (аудит 2026-11): фаза блока должна доезжать до недели плана. Раньше
  // менялись только объём/RIR/флаг делода, а `week.phase` оставалась той, что
  // выдал билдер: план «соревновательная подготовка» был помечен accumulation,
  // и валидатор/качество/UI считали объём и RIR по чужой фазе.
  const BB_BLOCK_TO_WEEK_PHASE: Record<string, BBPhase> = {
    hypertrophy: 'accumulation',
    strength: 'intensification',
    contest_prep: 'peaking',
    transition: 'deload',
  };

  const findBlockForWeek = (weekNum: number) => {
    for (const block of macro.blocks) {
      if (weekNum >= block.weekOffset && weekNum < block.weekOffset + block.weeks) return block;
    }
    return null;
  };

  const newWeeks = plan.weeks.map((wk, wi) => {
    const weekNum = wi + 1;
    const block = findBlockForWeek(weekNum);
    if (!block) return wk;

    const phaseVol = (BB_VOLUME as any)[block.phase] ?? BB_VOLUME.hypertrophy;
    const phaseRir = (BB_RIR as any)[block.phase] ?? BB_RIR.hypertrophy;
    const volC = phaseVol.compound;
    const volA = phaseVol.accessory;

    const isDeload = block.phase === 'transition';
    const blockWeek = weekNum - block.weekOffset + 1;
    const periodicDeload =
      !isDeload && (block.phase === 'hypertrophy' || block.phase === 'strength') && blockWeek % 4 === 0;

    // P2-4: раньше из диапазона брался ТОЛЬКО минимум, и весь блок шёл на самом
    // тяжёлом краю (hypertrophy [2,3] → RIR 2 в каждой неделе). Теперь RIR
    // дрейфует от максимума к минимуму внутри блока (накопление усталости), как
    // и в PL-ветке макроцикла; делод-неделя внутри блока — на сет легче.
    const rirInRange = (range: [number, number]): number => {
      const [min, max] = range;
      const lastBlockWeek = Math.max(1, block.weeks);
      const t = lastBlockWeek > 1 ? Math.min(1, (blockWeek - 1) / (lastBlockWeek - 1)) : 1;
      const v = Math.round(max - (max - min) * t) + (periodicDeload ? 1 : 0);
      return Math.max(0, Math.min(5, v));
    };

    const sessions = wk.sessions.map((ses) => {
      const exs = ses.exercises
        .map((ex) => {
          if ((ex as any).warmupActivator) return ex;
          if (block.phase === 'contest_prep' && ex.role !== 'primary') return null;
          const isCompound = ex.role === 'primary';
          const origSets = Math.max(1, Number(ex.sets) || 1);
          const effectiveVol = periodicDeload ? (isCompound ? volC * 0.6 : volA * 0.6) : isCompound ? volC : volA;

          const rawTarget = Math.round((ex.sets || 0) * effectiveVol);
          const targetSets = origSets <= 1 ? Math.max(1, rawTarget) : Math.max(2, rawTarget);
          const baseRir = rirInRange(isCompound ? phaseRir.compound : phaseRir.accessory);
          const targetRir = (isDeload || periodicDeload) ? Math.max(3, Math.min(5, baseRir)) : baseRir;
          const weightScale = periodicDeload ? 0.8 : 1;

          const workSets = Array.from({ length: targetSets }, (_, i) => {
            const src = ex.workSets[i];
            if (src) {
              return {
                ...src,
                ...(weightScale !== 1 && Number(src.weight) > 0 ? { weight: Math.round(src.weight * weightScale * 10) / 10 } : {}),
                rir: targetRir,
              };
            }
            const tpl = ex.workSets[0] ?? { reps: 8, rir: 2, weight: 0, restSeconds: 90 };
            return {
              ...tpl,
              ...(weightScale !== 1 && Number(tpl.weight) > 0 ? { weight: Math.round(tpl.weight * weightScale * 10) / 10 } : {}),
              rir: targetRir,
            };
          });

          return {
            ...ex,
            sets: targetSets,
            rir: targetRir,
            workSets,
          };
        })
        .filter((ex): ex is BBExercise => ex !== null);
      const keptNames = new Set(exs.map((e: any) => e.exerciseName || e.name));
      const cleanExs = exs.map((e: any) => {
        if (e.supersetWith && !keptNames.has(e.supersetWith)) {
          const { supersetWith: _w, supersetGroup: _g, supersetSlot: _s, ...rest } = e;
          return Number(rest.restSeconds) === 0 ? { ...rest, restSeconds: 60 } : rest;
        }
        return e;
      });
      return { ...ses, exercises: cleanExs };
    });

    // P2-4: фаза недели приводится к фазе блока макроцикла.
    return {
      ...wk,
      phase: BB_BLOCK_TO_WEEK_PHASE[block.phase] ?? wk.phase,
      deload: isDeload || periodicDeload,
      ...(isDeload || periodicDeload ? { isDeloadLike: true } : {}),
      sessions,
    };
  });

  const phaseList = macro.blocks.map((b) => `${b.phase}×${b.weeks}`).join(' → ');
  const newRationale = [
    ...(plan.rationale ?? []),
    `BB-макроцикл применён: ${phaseList} (BB-фазы, объём × ${BB_VOLUME.hypertrophy.compound}/${BB_VOLUME.strength.compound}/${BB_VOLUME.contest_prep.compound}/${BB_VOLUME.transition.compound})`,
  ];

  const out: BBPlan = { ...plan, weeks: newWeeks, rationale: newRationale };
  refreshBBPlanSnapshots(out, { refreshFrequency: true, refreshValidationRationale: true, refreshRotationRationale: false });
  return out;
}
