/**
 * periodization/index.ts — единая точка входа движка фазовой периодизации.
 * Канонический код — src/engines/periodization/phase-periodization.ts (без импорта UI).
 */
export {
  PHASES,
  PHASE_CONFIGS,
  PHASE_LABELS,
  getPhaseConfig,
  distributePhases,
  getRirForWeek,
  calcPhaseWeight,
  classifyExercise,
  getPerMuscleMrv,
  getPhaseVolumeMult,
  getDupReps,
  getVolumeWaveFactor,
  getDeloadOverride,
  applyExerciseRotation,
  buildPhasePlan,
  type BBPhase,
  type PhaseDistribution,
  type PhaseConfig,
  type ExerciseRole,
  type ManualWeek,
} from './phase-periodization';
