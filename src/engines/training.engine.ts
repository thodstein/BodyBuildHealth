import { TrainingInput, TrainingOutput, Exercise } from '../core/types';
import {
  EXERCISE_CATALOG,
  getExercisesByGroup,
  canReplace,
  getSubstitutes,
  getExerciseById,
  getExerciseByIdFull,
} from '../core/exercise-catalog';
import {
  RIR_MATRIX,
  MesocyclePhase,
  mesocyclePhaseForWeek,
  calculateWeeklyProgression,
  generateWeeklyPlan,
  getProgressionRationale,
} from './rir-matrix.engine';
import { recommendTempo, formatTempo, TEMPO_PRESETS } from './rep-tempo.engine';

export {
  EXERCISE_CATALOG as EXERCISE_DB,
  getExercisesByGroup as selectExercises,
  canReplace,
  getSubstitutes,
  getExerciseById,
};

// вЧ §5.1: Матрица MV-MRV по уровням (унифицировано с LEVEL_CONFIGS)
export const LEVEL_VOLUMES: Record<string, { mv: number; mev: number; mav: number; mrv: number }> = {
  beginner: { mv: 4, mev: 8, mav: 12, mrv: 16 },
  intermediate: { mv: 6, mev: 10, mav: 16, mrv: 20 },
  advanced: { mv: 8, mev: 12, mav: 18, mrv: 24 },
  enhanced: { mv: 10, mev: 14, mav: 22, mrv: 28 },
} as const;

// унифицированные конфиги уровней (для calcTraining и макроцикла)
export const TRAINING_LEVEL_CONFIGS: Record<
  string,
  { volumeBase: number; rirBase: number; deloadFreq: number; progressionPct: number }
> = {
  beginner: { volumeBase: 12, rirBase: 3, deloadFreq: 8, progressionPct: 5 },
  intermediate: { volumeBase: 16, rirBase: 2, deloadFreq: 6, progressionPct: 3.75 },
  advanced: { volumeBase: 20, rirBase: 1, deloadFreq: 5, progressionPct: 2.5 },
  enhanced: { volumeBase: 24, rirBase: 1, deloadFreq: 4, progressionPct: 2 },
};

// унифицированные конфиги целей
export const TRAINING_GOAL_CONFIGS: Record<
  string,
  { volumeMod: number; intensityMod: number; repsRange: [number, number]; restSeconds: number }
> = {
  bulk: { volumeMod: 1.1, intensityMod: 0.9, repsRange: [8, 12], restSeconds: 90 },
  cut: { volumeMod: 0.85, intensityMod: 1.0, repsRange: [10, 15], restSeconds: 60 },
  strength: { volumeMod: 0.9, intensityMod: 1.15, repsRange: [3, 6], restSeconds: 180 },
  maintenance: { volumeMod: 1.0, intensityMod: 1.0, repsRange: [8, 12], restSeconds: 90 },
  recomp: { volumeMod: 1.0, intensityMod: 1.05, repsRange: [6, 10], restSeconds: 90 },
  rehab: { volumeMod: 0.7, intensityMod: 0.7, repsRange: [12, 20], restSeconds: 60 },
};

// унифицированный каталог сплитов (EXTENDED_SPLITS)
export type SplitDirection = 'strength' | 'bodybuilding' | 'both';

export interface TrainingSplitEntry {
  name: string;
  desc: string;
  groupsPerDay: string[][];
  minDays: number;
  maxDays: number;
  level: string[];
  direction?: SplitDirection;
}

export const TRAINING_SPLITS: Record<string, TrainingSplitEntry> = {
  fullbody_3: {
    name: 'Фулбоди 3 дня',
    desc: 'Все группы на каждой тренировке. Частота 3×/нед на каждую группу.',
    groupsPerDay: [['chest', 'back', 'legs', 'shoulders', 'arms', 'core']],
    minDays: 3,
    maxDays: 3,
    level: ['beginner'],
    direction: 'both',
  },
  fullbody_3alt: {
    name: 'Фулбоди Альтернативная',
    desc: '3 дня с чередованием акцентов: A — грудь/спина/квадрицепс, B — плечи/руки/задняя поверхность.',
    groupsPerDay: [
      ['chest', 'back', 'legs'],
      ['shoulders', 'arms', 'core'],
    ],
    minDays: 3,
    maxDays: 3,
    level: ['beginner', 'intermediate'],
    direction: 'both',
  },
  upper_lower_4: {
    name: 'Верх/Низ 4 дня',
    desc: 'Чередование верхних и нижних дней. Каждая группа 2×/нед, оптимальный баланс.',
    groupsPerDay: [
      ['chest', 'back', 'shoulders', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 4,
    maxDays: 4,
    level: ['beginner', 'intermediate'],
    direction: 'both',
  },
  push_pull_legs_5: {
    name: 'PPL 5 дней',
    desc: 'Жим/тяга/Ноги с одним повторным днём. Популярный сплит.',
    groupsPerDay: [
      ['chest', 'shoulders', 'arms'],
      ['back', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 5,
    maxDays: 5,
    level: ['intermediate', 'advanced'],
    direction: 'bodybuilding',
  },
  push_pull_legs_6: {
    name: 'Push/Pull/Legs 6x',
    desc: 'PPL × 2 с вариациями упражнений. Максимальный объём.',
    groupsPerDay: [
      ['chest', 'shoulders'],
      ['back', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 6,
    maxDays: 6,
    level: ['advanced', 'enhanced'],
    direction: 'bodybuilding',
  },
  bro_5: {
    name: 'Бро-сплит 5 дней',
    desc: 'Одна группа в день. Максимальный объём на группу, но частота 1×/нед.',
    groupsPerDay: [['chest'], ['back'], ['legs'], ['shoulders', 'arms'], ['arms', 'core']],
    minDays: 5,
    maxDays: 5,
    level: ['intermediate', 'advanced'],
    direction: 'bodybuilding',
  },
  strength_4: {
    name: 'Силовой 4 дня',
    desc: 'Compound фокус, RIR 2-3, длинный отдых. Присед/Жим/Тяга/ОФП.',
    groupsPerDay: [
      ['legs', 'core'],
      ['chest', 'shoulders'],
      ['back', 'arms'],
      ['legs', 'shoulders'],
    ],
    minDays: 4,
    maxDays: 4,
    level: ['intermediate', 'advanced', 'enhanced'],
    direction: 'strength',
  },
  hypertrophy_5: {
    name: 'Гипертрофия 5 дней',
    desc: 'Грудь+трицепс/Спина+бицепс/Ноги/Плечи+руки/Повтор ног. Макс. объём.',
    groupsPerDay: [
      ['chest', 'arms'],
      ['back', 'arms'],
      ['legs', 'core'],
      ['shoulders', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 5,
    maxDays: 5,
    level: ['advanced', 'enhanced'],
    direction: 'bodybuilding',
  },
  torso_limbs_4: {
    name: 'Торс/Конечности 4 дня',
    desc: 'Для травм поясницы и коленей. Минимум нагрузки на суставы.',
    groupsPerDay: [
      ['chest', 'back', 'shoulders'],
      ['legs', 'core'],
      ['chest', 'shoulders', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 4,
    maxDays: 4,
    level: ['intermediate'],
    direction: 'bodybuilding',
  },
  powerbuilding_4: {
    name: 'Пауэрбилдинг 4 дня',
    desc: 'Силовое + гипертрофийное. День 1,3: сила. День 2,4: объём.',
    groupsPerDay: [
      ['chest', 'shoulders', 'arms'],
      ['legs', 'core'],
      ['back', 'arms'],
      ['legs', 'shoulders', 'core'],
    ],
    minDays: 4,
    maxDays: 4,
    level: ['intermediate', 'advanced'],
    direction: 'both',
  },
  recovery_3: {
    name: 'Восстановительный 3x',
    desc: '50% объёма, RIR 4, безопасные движения. Для делеода и реабилитации.',
    groupsPerDay: [['chest', 'back', 'shoulders'], ['legs', 'core'], ['full_body_light']],
    minDays: 3,
    maxDays: 3,
    level: ['beginner'],
    direction: 'both',
  },
  arnold_6: {
    name: 'Сплит Арнольда 6x',
    desc: 'Грудь+Спина / Плечи+Руки / Ноги × 2. Высокочастотный для продвинутых.',
    groupsPerDay: [
      ['chest', 'back'],
      ['shoulders', 'arms'],
      ['legs', 'core'],
    ],
    minDays: 6,
    maxDays: 6,
    level: ['advanced', 'enhanced'],
    direction: 'bodybuilding',
  },
};

// вЧ §5.5: RIR по целям
const RIR_MAP: Record<string, string> = {
  strength: '2-3',
  hypertrophy: '1-2',
  endurance: '3-4',
  recovery: '4',
  maintenance: '2-3',
  bulk: '2-3',
  cut: '1-2',
  rehab: '3-4',
} as const;

// Расчёт подходов, повторений, RIR, дроп-сетов
export function calcExercisePrescription(
  exercise: Exercise,
  goal: string,
  level: string,
  isWeakGroup: boolean,
  isDeload: boolean,
  volumeMultiplier: number,
  weekNumber: number = 1,
  totalWeeks: number = 12,
): {
  sets: number;
  reps: string;
  rir: number;
  dropSet: boolean;
  dropSetReps: string;
  backoffSet: boolean;
  rest: number;
  progressionNote: string;
  tempo: string;
} {
  // AUD-FIX-6: пропорциональные границы фаз (фикс коротких циклов 4-6 нед)
  const phase: MesocyclePhase = mesocyclePhaseForWeek(weekNumber, totalWeeks);
  // AUD-FIX-7: согласованный deload — phase==='deload' (нед %4 в base) и параметр isDeload
  // теперь эквивалентны. Раньше phase='deload' не снижал объём/RIR и не убирал интенс-техники.
  const effectiveDeload = isDeload || phase === 'deload';

  // RIR из матрицы
  const goalRir = RIR_MATRIX[goal]?.[level]?.[phase] ?? 2;
  const baseSets = level === 'beginner' ? 3 : level === 'intermediate' ? 3 : 4;
  let sets = Math.max(2, Math.round(baseSets * volumeMultiplier * (isWeakGroup ? 1.2 : 1.0)));
  if (effectiveDeload) sets = Math.max(2, Math.round(sets * 0.6));

  const repRanges: Record<string, [number, number]> = {
    strength: [3, 6],
    hypertrophy: [8, 12],
    bulk: [6, 10],
    cut: [10, 15],
    maintenance: [8, 12],
    endurance: [12, 20],
    rehab: [12, 20],
    recomp: [6, 10],
  };
  const range = repRanges[goal] || [8, 12];
  if (exercise.type === 'compound') {
    range[0] = Math.max(3, range[0] - 2);
    range[1] = Math.max(6, range[1] - 2);
  }
  const reps = `${range[0]}-${range[1]}`;

  let rir = effectiveDeload ? 4 : goalRir;
  if (isWeakGroup && !effectiveDeload) rir = Math.max(0, rir - 1);

  const dropSet = !effectiveDeload && exercise.type === 'isolation' && (goal === 'hypertrophy' || goal === 'bulk');
  const dropSetReps = dropSet ? `${Math.max(4, range[0] - 2)}-${range[1]}` : '';
  const backoffSet =
    !effectiveDeload && exercise.type === 'compound' && (goal === 'strength' || goal === 'hypertrophy');

  const rest = exercise.type === 'compound' ? (goal === 'strength' ? 180 : 120) : goal === 'cut' ? 45 : 60;

  const progressionNote = !effectiveDeload ? ` | Нед ${weekNumber}: +2.5-5% весов или +1 сет на группу` : '';

  const tempoId = recommendTempo(goal, exercise.type === 'compound' ? 'compound' : 'isolation');
  const tempo = formatTempo(TEMPO_PRESETS[tempoId].tempo);

  return {
    sets,
    reps,
    rir,
    dropSet,
    dropSetReps: dropSet ? `${Math.max(4, range[0] - 2)}-${range[1]}` : '',
    backoffSet,
    rest,
    progressionNote,
    tempo,
  };
}

export function assignIntensityTechnique(
  exercise: Exercise,
  goal: string,
  level: string,
  dayIndex: number,
  weekNum: number,
): import('../core/types').SetFormat | undefined {
  const isCompound = exercise.type === 'compound';
  const isIsolation = exercise.type === 'isolation';
  const isAdvancedLevel = level === 'advanced' || level === 'enhanced';
  const isStrengthGoal = goal === 'strength';
  const isHypGoal = goal === 'hypertrophy' || goal === 'bulk';

  if (isStrengthGoal && isCompound) {
    if (weekNum > 2 && dayIndex % 2 === 0) {
      return { technique: 'cluster', exercises: [exercise.id], clusterReps: '1.1.1', intraSetRest: 20 };
    }
    if (weekNum > 3 && isAdvancedLevel) {
      return { technique: 'rest_pause', exercises: [exercise.id], intraSetRest: 15, activationReps: undefined };
    }
  }

  if (isHypGoal && isIsolation && isAdvancedLevel) {
    const variant = dayIndex % 3;
    if (variant === 0)
      return {
        technique: 'myo_rep',
        exercises: [exercise.id],
        activationReps: 15,
        miniSetReps: 3,
        miniSetRestSeconds: 5,
      };
    if (variant === 1) return { technique: 'rest_pause', exercises: [exercise.id], intraSetRest: 15 };
    if (variant === 2) return { technique: 'drop_set', exercises: [exercise.id], dropWeightPct: 25 };
  }

  if ((goal === 'recomp' || goal === 'cut') && isIsolation && dayIndex % 2 === 1) {
    const pairGroup =
      exercise.group === 'chest'
        ? 'back'
        : exercise.group === 'back'
          ? 'chest'
          : exercise.group === 'arms'
            ? 'shoulders'
            : 'arms';
    return { technique: 'superset', exercises: [exercise.id], restBetweenExercises: 0 };
  }

  if (isHypGoal && isCompound && weekNum >= 2 && isAdvancedLevel) {
    return { technique: 'backoff_set', exercises: [exercise.id] };
  }

  return undefined;
}

export function calcTraining(i: TrainingInput): TrainingOutput {
  const levelConfig = TRAINING_LEVEL_CONFIGS[i.level] || TRAINING_LEVEL_CONFIGS.intermediate;
  let volume = levelConfig.volumeBase;

  if (i.recovery < 50) volume *= 0.8;
  if (i.fatigue > 60) volume *= 0.9;
  if (i.nutrition < 60) volume *= 0.85;

  const goalConfig = TRAINING_GOAL_CONFIGS[i.goal] || TRAINING_GOAL_CONFIGS.maintenance;
  volume *= goalConfig.volumeMod;

  // Periodization type volume mod
  if (i.periodizationType === 'block') volume *= 1.1;
  else if (i.periodizationType === 'undulating') volume *= 0.95;

  // Cycle type volume mod
  if (i.cycleType === 'bb_mass' || i.cycleType === 'bb_specialization') volume *= 1.15;
  else if (i.cycleType === 'wl_tech') volume *= 0.85;

  const groups = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];
  const volMap: Record<string, number> = {};
  const wpFactor = 1.2;
  const nonWpFactor = Math.max(0.7, 1.0 - 0.1 * i.weakPoints.length);
  const weakCount = groups.filter((g) => i.weakPoints.includes(g)).length;
  const normFactor = weakCount * wpFactor + (groups.length - weakCount) * nonWpFactor;

  groups.forEach((g) => {
    volMap[g] = (volume * (i.weakPoints.includes(g) ? wpFactor : nonWpFactor)) / normFactor;
  });

  const availableSplits = Object.entries(TRAINING_SPLITS).filter(
    ([, s]) => s.minDays <= i.daysPerWeek && s.maxDays >= i.daysPerWeek && s.level.includes(i.level),
  );

  let selectedKey = 'upper_lower_4';
  if (i.splitType && i.splitType !== 'auto' && TRAINING_SPLITS[i.splitType]) {
    selectedKey = i.splitType;
  } else if (i.goal === 'rehab') {
    selectedKey = 'recovery_3';
  } else if (i.goal === 'strength' && i.daysPerWeek >= 4) {
    selectedKey =
      availableSplits.find(([k]) => k.includes('strength') || k === 'upper_lower_4')?.[0] || 'upper_lower_4';
  } else if (availableSplits.length > 0) {
    selectedKey = availableSplits[0][0];
  }

  const selected = TRAINING_SPLITS[selectedKey];
  let splitName = selected.name;
  let splitDesc = selected.desc;

  let phase: MesocyclePhase = 'base';
  let isDeload = false;
  let deloadReason = '';

  if (i.recovery < 55) {
    isDeload = true;
    deloadReason = 'Восстановление < 55';
    phase = 'deload';
    Object.keys(volMap).forEach((k) => {
      volMap[k] *= 0.5;
    });
  } else if (i.fatigue > 70) {
    isDeload = true;
    deloadReason = 'Усталость > 70';
    phase = 'deload';
    Object.keys(volMap).forEach((k) => {
      volMap[k] *= 0.6;
    });
  } else if (i.nutrition < 55) {
    isDeload = true;
    deloadReason = 'Питание < 55';
    phase = 'deload';
    Object.keys(volMap).forEach((k) => {
      volMap[k] *= 0.7;
    });
  }

  let rir = isDeload ? 4 : (RIR_MATRIX[i.goal]?.[i.level]?.[phase] ?? 2);
  if (i.recovery < 50) rir = Math.max(0, rir + 1);
  if (i.fatigue > 70) rir = Math.max(0, rir + 1);
  // Periodization-based RIR adjustment
  if (i.periodizationType === 'linear' && !isDeload) rir = Math.max(1, rir + 1);
  else if (i.periodizationType === 'block' && !isDeload) rir = Math.max(1, rir - 1);

  const roundedVol: Record<string, number> = {};
  Object.entries(volMap).forEach(([k, v]) => {
    roundedVol[k] = Math.round(v);
  });

  const weeklyProgression = generateWeeklyPlan(i, 6);
  if (weeklyProgression.length === 0)
    return {
      splitName: '',
      splitDesc: '',
      volumePerGroup: {},
      rir: '2',
      isDeload: false,
      deloadReason: '',
      weekPlan: 'Нет плана',
      plan: [],
      weeklyVolume: 0,
      estimatedProgress: 0,
      periodizationType: '',
      progressionModel: '',
    };

  const weekNum = 1;
  const PHASE_NAMES_RU: Record<string, string> = {
    base: 'База',
    build: 'Накопление',
    peak: 'Пик',
    deload: 'Разгрузка',
  };
  const PROGRESSION_NAMES_RU: Record<string, string> = {
    linear: 'Линейная',
    double: 'Двойная',
    undulating: 'Волнообразная',
    conjugate: 'Конъюгейт',
  };
  const phaseName = PHASE_NAMES_RU[phase] || phase;
  const progName = PROGRESSION_NAMES_RU[weeklyProgression[0].progressionType] || weeklyProgression[0].progressionType;

  // Progress estimates differ by goal AND periodization type
  const goalProgressRate = goalConfig.volumeMod > 1 ? 3.5 : goalConfig.volumeMod < 0.9 ? 2.0 : 2.5;
  const periodizationProgressMod =
    i.periodizationType === 'block' ? 1.15 : i.periodizationType === 'linear' ? 0.9 : 1.0;
  const cycleProgressMod = i.cycleType === 'pl_peaking' ? 1.2 : i.cycleType === 'bb_specialization' ? 0.85 : 1.0;

  const weekPlan = isDeload
    ? `Неделя ${weekNum} (Разгрузка): 50% объёма, RIR 4, без отказов, акцент на технику и мобильность`
    : `Неделя ${weekNum} (${phaseName}): ${Math.round(weeklyProgression[0].volumeTotal)} общих подходов, RIR ${rir}, прогрессия ${progName}`;

  const progressionNote = !isDeload ? ` | Нед 2-6: +2.5-5% весов или +1 сет на группу` : '';

  splitDesc += ` (${progName})`;

  return {
    splitName,
    splitDesc: splitDesc + progressionNote,
    volumePerGroup: roundedVol,
    rir: rir.toString(),
    isDeload,
    deloadReason,
    weekPlan,
    plan: [],
    weeklyVolume:
      roundedVol['chest'] +
      roundedVol['back'] +
      roundedVol['legs'] +
      roundedVol['shoulders'] +
      roundedVol['arms'] +
      roundedVol['core'],
    estimatedProgress: isDeload
      ? 0
      : Math.round(goalProgressRate * periodizationProgressMod * cycleProgressMod * 10) / 10,
    periodizationType: i.periodizationType,
    progressionModel: progName,
  };
}

export function getAvailableSplits(
  level: string,
): Array<{ key: string; name: string; desc: string; minDays: number; maxDays: number }> {
  return Object.entries(TRAINING_SPLITS)
    .filter(([, s]) => s.level.includes(level))
    .map(([key, s]) => ({ key, name: s.name, desc: s.desc, minDays: s.minDays, maxDays: s.maxDays }));
}

export function replaceExercise(originalId: string, replacementId: string): Exercise | null {
  if (!canReplace(originalId, replacementId)) return null;
  // canReplace смотрит в EXERCISE_CATALOG_FULL: заменой может быть TA/SS-упражнение
  // (например deficit_snatch → snatch_pull), поэтому и резолвим замену по FULL.
  return getExerciseByIdFull(replacementId) || null;
}
