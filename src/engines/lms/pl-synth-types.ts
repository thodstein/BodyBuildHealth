/**
 * pl-synth-types.ts — контракт второго пути ПЛ-авто: «синтез из реальных блоков».
 *
 * Чистые типы без импорта движков (кроме типов), чтобы их могли использовать
 * pl-source-index, pl-synth, lms-builder (опциональное поле provenance) и UI.
 */
import type { SRDaySpec, SRDirection, SRLevel, SRPeriod, SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import type { MeetStrategy } from './competition-attempts';
import type { TaperMode, TaperWeightGoal } from './lms-taper.engine';

export type PLSynthMode = 'compose' | 'synthesize' | 'auto';
export type PLSynthGoal = 'strength' | 'endurance' | 'peak' | 'mixed' | 'speed';
export type PLSynthDayRole = 'squat' | 'bench' | 'deadlift' | 'mixed' | 'accessory' | 'other';

export interface PLMainLiftSets {
  squat: number;
  bench: number;
  deadlift: number;
}

export interface PLSourceWeekMetrics {
  weekIndex: number; // 0-based
  weekNumber: number;
  days: number;
  sets: number;
  kpsh: number;
  avgPct: number; // weighted by sets, 0..1.3 (source test attempts allowed)
  avgReps: number;
  rirAvg: number | null;
  mainLiftSets: PLMainLiftSets;
  unresolvedExercises: string[];
}

export interface PLSourceDayMetrics {
  sets: number;
  kpsh: number;
  avgPct: number;
  avgReps: number;
  mainLiftSets: PLMainLiftSets;
  mainLiftCount: number;
  exerciseCount: number;
  loadKnown: boolean;
}

export interface PLSourceWeekSnapshot {
  cycleId: string;
  cycleTitle: string;
  period: SRPeriod;
  level: SRLevel;
  direction: SRDirection;
  sessionsPerWeek: number;
  weekIndex: number; // 0-based
  weekNumber: number; // 1-based
  layout: SRDaySpec[];
  metrics: PLSourceWeekMetrics;
}

export interface PLSourceDaySnapshot {
  id: string;
  cycleId: string;
  cycleTitle: string;
  period: SRPeriod;
  level: SRLevel;
  direction: SRDirection;
  sessionsPerWeek: number;
  weekIndex: number;
  dayIndex: number;
  layout: SRDaySpec;
  metrics: PLSourceDayMetrics;
  role: PLSynthDayRole;
  unresolvedExercises: string[];
}

export interface PLSourceBlockMetrics {
  setsPerWeek: number;
  kpshPerWeek: number;
  avgPct: number;
  avgReps: number;
  mainLiftSetsPerWeek: PLMainLiftSets;
  mainLiftFrequency: PLMainLiftSets; // доля дней с движением (0..1)
  unresolvedExercises: string[];
}

export interface PLSourceBlock {
  id: string; // `${cycleId}:${startWeek}-${endWeek}`
  cycleId: string;
  cycleTitle: string;
  period: SRPeriod;
  level: SRLevel;
  direction: SRDirection;
  sessionsPerWeek: number;
  weeks: number;
  startWeek: number; // 1-based
  endWeek: number; // 1-based
  template: SRCycleTemplate;
  weekSnapshots: PLSourceWeekSnapshot[];
  metrics: PLSourceBlockMetrics;
  warnings: string[];
}

export interface PLMetricRange {
  p10: number;
  p50: number;
  p90: number;
}

export interface PLSourceBucketStats {
  count: number; // число недель
  sets: PLMetricRange;
  kpsh: PLMetricRange;
  avgPct: PLMetricRange;
}

export interface PLSourceIndex {
  version: number;
  cycles: SRCycleTemplate[];
  blocks: PLSourceBlock[];
  weeks: PLSourceWeekSnapshot[];
  days: PLSourceDaySnapshot[];
  stats: {
    byPeriod: Record<string, PLSourceBucketStats>;
    byPeriodDays: Record<string, PLSourceBucketStats>;
  };
  warnings: string[];
  skipped: Array<{ cycleId: string; reason: string }>;
}

export interface PLSynthMeetInput {
  /** Неделя соревнования от начала плана (1-based). */
  weeksToStart: number;
  name?: string;
  strategy?: MeetStrategy;
  /** Недель глубокого тапера перед стартом (1..4), по умолчанию 2. */
  taperWeeks?: number;
  taperMode?: TaperMode;
  weightGoal?: TaperWeightGoal;
  postMeet?: boolean;
  mockMeet?: boolean;
  peakCycleId?: string;
}

export interface PLSynthInput {
  goal: PLSynthGoal | string;
  level: string;
  direction?: string;
  daysPerWeek?: number;
  weeks?: number;
  meet?: PLSynthMeetInput | null;
  pmMap: Record<string, number>;
  fallbackPm?: number;
  equipment?: string[];
  blockedPatterns?: string[];
  bannedExercises?: string[];
  minutesPerSession?: number;
  /** Сколько недель подготовки уже пропущено: окно до старта сокращается, объём не догоняется. */
  skippedWeeks?: number;
  mode?: PLSynthMode;
  maxBlocks?: number;
}

export interface PLSynthSubstitution {
  from: string;
  to: string;
  catalogId?: string;
  reason: string;
}

export interface PLSynthBlockRef {
  blockId: string;
  cycleId: string;
  cycleTitle: string;
  period: SRPeriod;
  level: SRLevel;
  weeks: number;
  startWeek: number;
  endWeek: number;
  reason: string;
}

export type PLSynthWeekKind = 'source-block' | 'source-day' | 'taper' | 'mock-meet' | 'meet' | 'post-meet';

export interface PLSynthWeekProvenance {
  week: number; // 1-based в итоговом плане
  kind: PLSynthWeekKind;
  sourceCycleId?: string;
  sourceTitle?: string;
  sourceWeekIndex?: number; // 0-based в цикле-источнике
  sourceWeekNumber?: number; // 1-based в цикле-источнике
  blockId?: string;
  substituted?: PLSynthSubstitution[];
  omittedDayIndexes?: number[];
  reused?: boolean;
  note?: string;
}

export interface PLSynthProvenance {
  version: 1;
  mode: 'compose' | 'synthesize';
  goal: string;
  daysPerWeek?: number;
  trainingWeeks: number;
  taperWeeks: number;
  mockMeet: boolean;
  meetWeek?: number;
  postMeet: boolean;
  totalWeeks: number;
  blocks: PLSynthBlockRef[];
  weeks: PLSynthWeekProvenance[];
  substitutions: PLSynthSubstitution[];
  warnings: string[];
  minutesEstimate?: {
    formula: string;
    restSecPerSet: number;
    secPerRep: number;
    warmupMin: number;
    maxDayMin: number;
    avgDayMin: number;
    overLimitDays: number[];
    limitMin?: number;
  };
}

export interface PLSynthCandidate {
  kind: 'block' | 'cycle';
  cycleId: string;
  title: string;
  weeks: number;
  period: SRPeriod;
  level: SRLevel;
  sessionsPerWeek: number;
  cost: number[];
  reason: string;
}

export interface PLSynthCalendar {
  trainingWeeks: number;
  taperWeeks: number;
  mockWeeks: number;
  meetWeek?: number;
  postMeet: boolean;
  totalWeeks: number;
  skippedWeeks: number;
}

export interface PLSynthResult {
  ok: boolean;
  blocked: boolean;
  reasons: string[];
  warnings: string[];
  rationale: string;
  calendar: PLSynthCalendar;
  template?: SRCycleTemplate;
  provenance?: PLSynthProvenance;
  selectedBlocks: PLSynthBlockRef[];
  candidates: PLSynthCandidate[];
}
