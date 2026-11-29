/**
 * bb-types.ts — общие интерфейсы BB-auto.
 *
 * Разрывает циклические зависимости между bb-builder.engine.ts,
 * bb-autocoach.engine.ts, bb-finalize.engine.ts, bb-validator.engine.ts.
 *
 * Только базовые типы данных (BBSet, BBExercise, BBSession, BBWeek, BBPlan).
 * Валидационные типы остаются в bb-validator.engine.ts (единственный источник).
 */
import type { DayCharacter } from './bb-day-types';
import type { SplitPattern } from './bb-split-patterns';
import type { VolumeLandmarkRow } from '../volume-landmarks.engine';
import type { BBVolumeTarget } from './bb-volume.engine';
import type { BBRotationReport } from './bb-rotation.engine';
import type { BBSessionCost } from './bb-fatigue.engine';
import type { BBPlanReport } from './bb-report.engine';
import type { BBPlanValidationResult } from './bb-validator.engine';

export type BBPhase = 'accumulation' | 'intensification' | 'deload' | 'peaking';
export type BBGoal = 'mass' | 'cut' | 'recomp' | 'maintenance' | 'strength_mass';
export type BBVolumeGoal = 'mev' | 'mav' | 'mrv';

export interface BBSet {
  reps: number;
  rir: number;
  weight: number;
  technique?: string;
  tempo?: string;
  restSeconds?: number;
}

export interface BBExercise {
  muscle: string;
  name: string;
  role: 'primary' | 'accessory';
  character: DayCharacter;
  sets: number;
  repsRange: [number, number];
  rir: number;
  workSets: BBSet[];
  exerciseName?: string;
  exerciseType?: string;
  tempoSpec?: string;
  restSeconds?: number;
  comment?: string;
  warmupSets?: { load: number; reps: number }[];
  rationale?: string;
  executionProfile?: import('./bb-exercise-instructions.engine').ExerciseInstructionProfile;
  /** Функциональная подгруппа/паттерн для quality-aware распределения объёма. */
  backSubgroup?: 'back_width' | 'back_thickness' | 'upper_back' | 'rear_delts' | 'traps' | 'erectors';
  /** Подгруппа рук по головкам (длинная/короткая/brachialis, overhead/pushdown). */
  armSubgroup?: string;
  movementPattern?: string;
  /** Разминочное упражнение на целевую группу (3×10-15 лёгких). Не входит в объём/бюджет. */
  warmupActivator?: boolean;
  /** Суперсет-антагонист: имя партнёра по паре (грудь↔спина, бицепс↔трицепс и т.д.). */
  supersetWith?: string;
  /** Фаза 2.8: номер суперсет-группы (общий у партнёров пары). Позволяет плееру
   *  честно чередовать A1/B1/A2/B2: первое упражнение группы имеет rest=0
   *  (сразу на партнёра), отдых — после второго. Детерминированный (per-week). */
  supersetGroup?: number;
  /** Фаза 2.8: позиция в паре (0 = первый, 1 = второй) — для чередования A1/B1. */
  supersetSlot?: 0 | 1;
  /** PRO-4 S4: унилатеральная добивка слабой стороны первой. */
  side?: 'left' | 'right';
  unilateral?: boolean;
  /** Волна 5.3: структурный тег техники ('widowmaker' — DC 1×20 из финализатора).
   *  Комментарий остаётся для UI; потребители читают тег (legacy-фолбэк — helper
   *  `isWidowmakerExercise` в bb-rep-schemes). */
  techniqueTag?: 'widowmaker';
}

export interface BBSession {
  day: number;
  weekOffset: number;
  character: DayCharacter;
  sessionTag?: string;
  exercises: BBExercise[];
}

export interface BBWeek {
  week: number;
  phase?: BBPhase;
  deload?: boolean;
  taper?: boolean;
  /** Волна 0, п. 0.5: неделя уже прошла авто-taper финализатора
   *  (applyTaperToFinalWeeks). Повторная финализация (revalidate после правок)
   *  пропускает такие недели — раньше taper ×0.75/×0.50 накладывался поверх
   *  себя (объём −8.13% за 3 прогона). */
  taperApplied?: boolean;
  /** Волна 5.3: структурный флаг недели-разгрузки (фаза/флаг deload, второй
   *  overreaching-делод). Потребители читают флаг, комментарий — для UI. */
  isDeloadLike?: boolean;
  sessions: BBSession[];
}

export interface BBPlan {
  pattern: SplitPattern;
  weeks: BBWeek[];
  rotationMuscleVolume: Record<string, number>;
  rationale: string[];
  level?: string;
  volumeLandmarks?: VolumeLandmarkRow[];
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
  /** Волна 0 follow-up (аудит-2): контекст финализации — повторная финализация
   *  (revalidate) читает его, чтобы не пересчитывать капы как у натурала. */
  buildContext?: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    /** Проход 17: режим объёма (пептиды/курс/натурал). */
    volumeRegime?: 'natural' | 'peptides' | 'course';
    doseAwareMrv?: number;
    courseIntensity?: string;
    maxWorkingSets?: number;
    maxExercises?: number;
    priorityMuscles?: string[];
    specializationSchedule?: any;
    mrvMultiplier?: number;
    gradedMuscles?: string[];
    mobilityRestrictions?: string[];
    /** Авто-taper финальных недель: false — гипертрофийные цели (см.
     *  BBFinalizeOptions.autoTaper). Повторная финализация наследует флаг. */
    autoTaper?: boolean;
  };
  safetyConstraints?: {
    equipment?: string[];
    excludedExercises?: string[];
    excludedMuscles?: string[];
    avoidAxialLoad?: boolean;
  };
}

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
