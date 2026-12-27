/**
 * ProgramEditorComponents.tsx — extracted sub-components for BB/PL program editing.
 * Extracted from ProgramManagerPanel.tsx.
 *
 * Components: BBEditor, SessionList, BlockList, SetEditor, PLEditor,
 *             WeakPointChips, Chip, BBConstraintsPanel
 * Constants: WEAK_OPTS, EQUIPMENT_OPTS, LOAD_STRATEGY_OPTS, DELOAD_PROTOCOL_OPTS, INTENSITY_TECHNIQUE_OPTS
 */
import React, { useEffect, useMemo, useState } from 'react';
import { SET_TEMPLATES, GROUP_RU, ALL_GROUPS } from './program-types';
import { ACCENT, ACCENT_LINE, BTN, BTN_GHOST, CARD, DIM, DIM_STRONG, IN, SMALL, panelStyle } from './ManualUI';
import { UI_METRICS } from './training-ui';
import { useConfirmDialog } from './ConfirmDialog';
import { createBlank, getReferencedCycle, userWeekToBBPlan } from '../../../engines/user-program/program-store';
import type {
  UserProgram,
  BBProgramBody,
  ArmProgramBody,
  PLProgramBody,
  UserWeek,
  UserSession,
  UserBlock,
  UserSet,
  ProgramConstraints,
  ProgramProgression,
  LoadStrategy,
  DeloadProtocol,
  PLWeek,
  PLDay,
  PLExercise,
  PLSet,
} from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import type { Exercise } from '../../../core/types';
import { detectLift } from '../../../engines/lms/lms-to-pl';
import {
  muscleAwareSets,
  makeSetsFromTemplate,
  suggestExercisesForGroup,
  computePlanQualityFor,
} from '../../../engines/manual-constructor';
import { loadTrainingProfile } from './training-profile';
import { quickAddExercisesForGroup, type QuickAddExercise } from './manual-quick-groups';
import {
  MAX_BLOCKS_PER_DAY,
  addWeakToWeekLogic,
  applyDeloadProtocol,
  applyPlDeloadProtocol,
  applyRirWave,
  buildPlSchedule,
  calcW as calcWLogic,
  copyPlDayToWeek,
  firstFreeTrainingDay,
  parseRepsInput,
  isRepsInputComplete,
  resizeTrainingSessions,
  resizeTrainingSessionsTail,
  rirFloorForWeeks,
  rirForWeekIndex,
  searchExercisesAcrossWeeks,
  sessionDayOfWeek,
  trainingDayForIndex,
  withPhaseFlags,
  type WeekExerciseHit,
} from './program-editor-logic';
import {
  applySupersetPartners,
  cloneBlocksWithNewIds,
  cloneSessionDeep,
  cloneWeekDeep,
  copySessionToWeek,
  detachSuperset,
  instantiatePastedBlock,
  MAX_SESSIONS_PER_WEEK,
  supersetPartnersFor,
} from './program-block-ops';
import {
  TOUCH_LONG_PRESS_MS,
  TOUCH_MOVE_CANCEL_PX,
  isLongPress,
  nearestIndex,
  type ReorderRect,
} from './touch-reorder';
import { calcBBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import {
  findRotationAlternatives,
  findSubstitutions,
  type SubstitutionResult,
} from '../../../engines/exercise-substitution.engine';
import { activeRampRows } from '../../../engines/warmup-ramp.engine';
import { ExerciseLabPicker } from './ExerciseLabPicker';
import { VolumeBudgetCard } from './VolumeBudgetCard';
import { EditorPopupSelect, EditorPopupNumber } from './EditorPopup';
import { NumericDraftInput } from './NumericDraftInput';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';
import { diagnoseWeakPoint, WEAK_POINTS_BY_LIFT, type Lift, type WeakPoint } from '../../../engines/lms/weakpoint-pl';
import { tempoFor, TEMPO_BY_CHARACTER, REST_BY_CHARACTER, tutForSet } from '../../../engines/bb/bb-tempo-rest';
import { RIR_MATRIX } from '../../../engines/rir-matrix.engine';
import { periodLabelRu } from '../../../data/lms-cycles/period-labels';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { trueMuscleOf } from '../../../engines/movement-pattern';
import {
  VolumeMiniBar,
  ScoreBadge,
  Badge,
  ProgressBar,
  CARD_BTN,
  CARD_BTN_ACTIVE,
  CARD_BTN_GRID,
  CARD_ACTION,
  ICON_CARD_BTN,
  MethodHint,
} from './ManualUI';
import { calcPlates, weightToPct, pctToWeight } from '../../../engines/manual-constructor/manual-selection.engine';
import { suggestWeightFromVelocity } from '../../../engines/manual-constructor/manual-progression.engine';
import { manualLandmarksFor } from '../../../engines/manual-constructor/manual-landmarks';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { MesoHeatmap } from './MesoHeatmap';
import { MANUAL_STORAGE_KEYS } from '../../../engines/manual-constructor/manual-storage';
import { useIsMobile } from './useIsMobile';
import {
  ruCount,
  RU_APPROACHES,
  RU_DAYS,
  RU_EXERCISES,
  RU_SESSIONS,
  RU_SETS,
  RU_WEEKS,
} from '../../../engines/ru-plural';

export const TRAINING_DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

/** Потолок длительности программы — та же граница, что в `validateProgram` (BAD_WEEKS) и `isUserProgramShape`. */
export const MAX_WEEKS_PER_PROGRAM = 52;
/** Лимит упражнений в одном дне — единый источник в `program-editor-logic.ts`;
 *  реэкспорт сохраняет импорт из этого модуля. */
export { MAX_BLOCKS_PER_DAY };

/** Уменьшение числа тренировок удаляет с ХВОСТА — единый источник в
 *  `program-editor-logic.ts`; реэкспорт сохраняет импорт из этого модуля. */
export { resizeTrainingSessionsTail };
const DAY_COLORS = ['#f59e0b', '#3b82f6', '#22c55e', '#a78bfa', '#ef4444', '#06b6d4', '#ec4899'];
/** Размер порции в «Быстром добавлении» (у «Общего» ~600 упражнений — не монтируем всё). */
const QUICK_ADD_PAGE = 48;
/** Широкие группы каталога (совпадают с EXERCISE_CATALOG.group). */
const QUICK_BROAD_GROUPS = new Set(['chest', 'back', 'legs', 'shoulders', 'arms', 'core']);

/** Контекст дня (раскрытый блок, выделение, быстрое добавление) для возврата на неделю. */
interface BlockListUiState {
  expandedBlockId?: string | null;
  selectedIds?: string[];
  quickGroup?: string | null;
  quickSearch?: string;
  quickLimit?: number;
}

/** Запрос перехода к упражнению из поиска по неделям. */
interface WeekExerciseJumpRequest {
  sessionId: string;
  blockId: string;
  nonce: number;
  /** Ключ целевого дня `${week.week}:${session.id}` (для отката оптимистичного раскрытия). */
  dayKey?: string;
}

/** Delete/Enter-хоткеи не должны перехватывать ввод в полях и contentEditable. */
function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  if (!element) return false;
  if (element.isContentEditable) return true;
  if (element.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return true;
  return false;
}

/* ─── Попап-выбор в редакторе: DayOfWeekPicker и PhasePicker теперь используют
   единый EditorPopupSelect (один портал, единый стиль, нет вложенных overlay). */

/** Попап-выбор дня недели (через EditorPopupSelect, занятые дни исключаются). */
const DayOfWeekPicker: React.FC<{
  value: number;
  occupied?: number[];
  onChange: (d: number) => void;
  ariaLabel?: string;
}> = ({ value, occupied = [], onChange, ariaLabel }) => {
  const opts = TRAINING_DAY_NAMES.map((d, i) => ({
    id: String(i),
    label: d + (occupied.includes(i) ? ' · занято' : ''),
  })).filter((o) => !occupied.includes(Number(o.id)));
  return (
    <EditorPopupSelect
      value={String(value)}
      options={opts}
      onChange={(v) => onChange(Number(v))}
      title="День недели"
      ariaLabel={ariaLabel}
      placeholder={TRAINING_DAY_NAMES[value] ?? '—'}
      buttonStyle={{ flex: '0 0 74px' }}
    />
  );
};

/** Попап-выбор фазы недели (через EditorPopupSelect). */
const PhasePicker: React.FC<{
  value: string;
  options: Array<{ id: string; label: string }>;
  onChange: (v: string) => void;
  ariaLabel?: string;
}> = ({ value, options, onChange, ariaLabel }) => (
  <EditorPopupSelect
    value={value}
    options={options}
    onChange={onChange}
    title="Фаза недели"
    ariaLabel={ariaLabel}
    placeholder={options.find((o) => o.id === value)?.label ?? '—'}
  />
);

/** Быстрые шаблоны тренировочных дней — день с готовыми упражнениями из каталога (10×, покрывают Upper/Lower/Push/Pull/FullBody + специализации). */
export const DAY_TEMPLATES: Array<{
  label: string;
  icon: string;
  name: string;
  focus: string;
  blocks: Array<{
    exerciseName: string;
    muscle: string;
    type: UserBlock['type'];
    sets: Array<{ reps: number; rir: number; restSec: number }>;
  }>;
}> = [
  {
    label: 'Грудь / Трицепс',
    icon: '💪',
    name: 'Грудь / Трицепс',
    focus: 'грудь, трицепс',
    blocks: [
      {
        exerciseName: 'Жим штанги лёжа',
        muscle: 'chest',
        type: 'compound',
        sets: [
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 6, rir: 1, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Жим гантелей лёжа',
        muscle: 'chest',
        type: 'compound',
        sets: [
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 8, rir: 1, restSec: 90 },
        ],
      },
      {
        exerciseName: 'Разгибания на трицепс в блоке',
        muscle: 'arms',
        type: 'isolation',
        sets: [
          { reps: 12, rir: 2, restSec: 60 },
          { reps: 12, rir: 2, restSec: 60 },
        ],
      },
    ],
  },
  {
    label: 'Спина / Бицепс',
    icon: '🏋️',
    name: 'Спина / Бицепс',
    focus: 'спина, бицепс',
    blocks: [
      {
        exerciseName: 'Тяга верхнего блока (прямой)',
        muscle: 'back',
        type: 'compound',
        sets: [
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 8, rir: 1, restSec: 90 },
        ],
      },
      {
        exerciseName: 'Тяга штанги в наклоне (прямой хват)',
        muscle: 'back',
        type: 'compound',
        sets: [
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 6, rir: 1, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Подъём штанги на бицепс стоя',
        muscle: 'arms',
        type: 'isolation',
        sets: [
          { reps: 10, rir: 2, restSec: 60 },
          { reps: 10, rir: 2, restSec: 60 },
          { reps: 8, rir: 1, restSec: 60 },
        ],
      },
    ],
  },
  {
    label: 'Ноги / Плечи',
    icon: '🦵',
    name: 'Ноги / Плечи',
    focus: 'ноги, плечи',
    blocks: [
      {
        exerciseName: 'Приседания со штангой',
        muscle: 'legs',
        type: 'compound',
        sets: [
          { reps: 8, rir: 2, restSec: 150 },
          { reps: 8, rir: 2, restSec: 150 },
          { reps: 6, rir: 1, restSec: 150 },
        ],
      },
      {
        exerciseName: 'Жим ногами',
        muscle: 'legs',
        type: 'compound',
        sets: [
          { reps: 10, rir: 2, restSec: 120 },
          { reps: 10, rir: 2, restSec: 120 },
          { reps: 8, rir: 1, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Сгибания ног в тренажёре лёжа',
        muscle: 'legs',
        type: 'isolation',
        sets: [
          { reps: 12, rir: 2, restSec: 60 },
          { reps: 12, rir: 2, restSec: 60 },
          { reps: 10, rir: 1, restSec: 60 },
        ],
      },
      {
        exerciseName: 'Жим гантелей сидя',
        muscle: 'shoulders',
        type: 'compound',
        sets: [
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 10, rir: 2, restSec: 90 },
          { reps: 8, rir: 1, restSec: 90 },
        ],
      },
    ],
  },
  {
    label: 'Верх (Upper)',
    icon: '🔝',
    name: 'Верх',
    focus: 'грудь, спина, плечи',
    blocks: [
      {
        exerciseName: 'Жим штанги лёжа',
        muscle: 'chest',
        type: 'compound',
        sets: [
          { reps: 6, rir: 2, restSec: 120 },
          { reps: 6, rir: 2, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Тяга штанги в наклоне',
        muscle: 'back',
        type: 'compound',
        sets: [
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 8, rir: 2, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Жим гантелей сидя',
        muscle: 'shoulders',
        type: 'compound',
        sets: [{ reps: 10, rir: 2, restSec: 90 }],
      },
      {
        exerciseName: 'Тяга к лицу (face pull)',
        muscle: 'shoulders',
        type: 'isolation',
        sets: [{ reps: 15, rir: 2, restSec: 60 }],
      },
    ],
  },
  {
    label: 'Низ (Lower)',
    icon: '🦶',
    name: 'Низ',
    focus: 'ноги, ягодицы',
    blocks: [
      {
        exerciseName: 'Приседания со штангой',
        muscle: 'legs',
        type: 'compound',
        sets: [
          { reps: 6, rir: 2, restSec: 150 },
          { reps: 6, rir: 2, restSec: 150 },
        ],
      },
      {
        exerciseName: 'Румынская тяга',
        muscle: 'legs',
        type: 'compound',
        sets: [
          { reps: 8, rir: 2, restSec: 120 },
          { reps: 8, rir: 2, restSec: 120 },
        ],
      },
      {
        exerciseName: 'Ягодичный мост со штангой',
        muscle: 'legs',
        type: 'compound',
        sets: [{ reps: 10, rir: 2, restSec: 90 }],
      },
      {
        exerciseName: 'Подъёмы на носки стоя',
        muscle: 'legs',
        type: 'isolation',
        sets: [{ reps: 15, rir: 2, restSec: 60 }],
      },
    ],
  },
  {
    label: 'Толкай (Push)',
    icon: '🚀',
    name: 'Толкай',
    focus: 'грудь, плечи, трицепс',
    blocks: [
      { exerciseName: 'Жим штанги лёжа', muscle: 'chest', type: 'compound', sets: [{ reps: 6, rir: 2, restSec: 120 }] },
      {
        exerciseName: 'Жим штанги на наклонной (30°)',
        muscle: 'chest',
        type: 'compound',
        sets: [{ reps: 8, rir: 2, restSec: 90 }],
      },
      {
        exerciseName: 'Армейский жим стоя',
        muscle: 'shoulders',
        type: 'compound',
        sets: [{ reps: 8, rir: 2, restSec: 90 }],
      },
      {
        exerciseName: 'Разгибания на трицепс в блоке',
        muscle: 'arms',
        type: 'isolation',
        sets: [{ reps: 12, rir: 2, restSec: 60 }],
      },
    ],
  },
  {
    label: 'Тяни (Pull)',
    icon: '🪢',
    name: 'Тяни',
    focus: 'спина, бицепс, задняя дельта',
    blocks: [
      {
        exerciseName: 'Подтягивания (прямой хват)',
        muscle: 'back',
        type: 'compound',
        sets: [{ reps: 6, rir: 2, restSec: 120 }],
      },
      {
        exerciseName: 'Тяга горизонтального блока',
        muscle: 'back',
        type: 'compound',
        sets: [{ reps: 10, rir: 2, restSec: 90 }],
      },
      {
        exerciseName: 'Махи в наклоне на заднюю дельту',
        muscle: 'shoulders',
        type: 'isolation',
        sets: [{ reps: 15, rir: 2, restSec: 60 }],
      },
      {
        exerciseName: 'Подъём штанги на бицепс стоя',
        muscle: 'arms',
        type: 'isolation',
        sets: [{ reps: 10, rir: 2, restSec: 60 }],
      },
    ],
  },
  {
    label: 'FullBody',
    icon: '⚡',
    name: 'FullBody',
    focus: 'грудь, спина, ноги',
    blocks: [
      {
        exerciseName: 'Приседания со штангой',
        muscle: 'legs',
        type: 'compound',
        sets: [{ reps: 6, rir: 2, restSec: 120 }],
      },
      { exerciseName: 'Жим штанги лёжа', muscle: 'chest', type: 'compound', sets: [{ reps: 8, rir: 2, restSec: 90 }] },
      {
        exerciseName: 'Тяга штанги в наклоне',
        muscle: 'back',
        type: 'compound',
        sets: [{ reps: 8, rir: 2, restSec: 90 }],
      },
    ],
  },
  {
    label: 'Руки (Arms)',
    icon: '💥',
    name: 'Руки',
    focus: 'бицепс, трицепс',
    blocks: [
      {
        exerciseName: 'Подъём штанги на бицепс стоя',
        muscle: 'arms',
        type: 'isolation',
        sets: [
          { reps: 10, rir: 2, restSec: 60 },
          { reps: 10, rir: 2, restSec: 60 },
        ],
      },
      {
        exerciseName: 'Молотки (нейтральный хват)',
        muscle: 'arms',
        type: 'isolation',
        sets: [{ reps: 12, rir: 2, restSec: 60 }],
      },
      { exerciseName: 'Жим узким хватом', muscle: 'arms', type: 'compound', sets: [{ reps: 8, rir: 2, restSec: 90 }] },
      {
        exerciseName: 'Разгибания на трицепс в блоке',
        muscle: 'arms',
        type: 'isolation',
        sets: [{ reps: 12, rir: 2, restSec: 60 }],
      },
    ],
  },
  {
    label: 'Кор + Пресс',
    icon: '🧱',
    name: 'Кор',
    focus: 'пресс, кор',
    blocks: [
      {
        exerciseName: 'Скручивания на полу',
        muscle: 'core',
        type: 'isolation',
        sets: [
          { reps: 15, rir: 2, restSec: 60 },
          { reps: 15, rir: 2, restSec: 60 },
        ],
      },
      { exerciseName: 'Планка', muscle: 'core', type: 'isolation', sets: [{ reps: 1, rir: 3, restSec: 60 }] },
      {
        exerciseName: 'Подъём ног в висе',
        muscle: 'core',
        type: 'isolation',
        sets: [{ reps: 12, rir: 2, restSec: 60 }],
      },
    ],
  },
];

/** ПЛ-шаблоны дней: быстрый старт для своего цикла (3 базовых движения) — Qualität через 1 клик. */
const PL_DAY_TEMPLATES: Array<{
  label: string;
  icon: string;
  name: string;
  lift: PLExercise['lift'];
  muscle: string;
  exercises: Array<{ name: string; lift: PLExercise['lift']; sets: PLSet[] }>;
}> = [
  {
    label: 'Присед-день',
    icon: '🦵',
    name: 'Присед',
    lift: 'squat',
    muscle: 'legs',
    exercises: [
      { name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
      { name: 'Фронтальный присед', lift: 'squat', sets: [{ pct: 0.65, reps: 6, sets: 3, rir: 2 }] },
      { name: 'Румынская тяга', lift: 'accessory', sets: [{ pct: 0.6, reps: 8, sets: 3, rir: 2 }] },
    ],
  },
  {
    label: 'Жим-день',
    icon: '💪',
    name: 'Жим',
    lift: 'bench',
    muscle: 'chest',
    exercises: [
      { name: 'Жим лёжа', lift: 'bench', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
      { name: 'Жим узким хватом', lift: 'bench', sets: [{ pct: 0.68, reps: 6, sets: 3, rir: 2 }] },
      { name: 'Тяга штанги в наклоне', lift: 'accessory', sets: [{ pct: 0.65, reps: 8, sets: 3, rir: 2 }] },
    ],
  },
  {
    label: 'Тяга-день',
    icon: '🏋️',
    name: 'Тяга',
    lift: 'dead',
    muscle: 'back',
    exercises: [
      { name: 'Становая тяга', lift: 'dead', sets: [{ pct: 0.75, reps: 3, sets: 3, rir: 2 }] },
      { name: 'Тяга штанги в наклоне', lift: 'accessory', sets: [{ pct: 0.65, reps: 8, sets: 3, rir: 2 }] },
      { name: 'Подтягивания', lift: 'accessory', sets: [{ pct: 0.6, reps: 6, sets: 3, rir: 2 }] },
    ],
  },
];

export function isUserBlockClipboardShape(value: unknown): value is UserBlock {
  if (!value || typeof value !== 'object') return false;
  const block = value as Partial<UserBlock>;
  const sets = block.sets;
  return (
    typeof block.id === 'string' &&
    typeof block.type === 'string' &&
    typeof block.exerciseName === 'string' &&
    typeof block.muscle === 'string' &&
    (block.role === 'primary' || block.role === 'accessory') &&
    Array.isArray(sets) &&
    sets.every(
      (set) =>
        !!set &&
        (typeof set.reps === 'number' || typeof set.reps === 'string') &&
        (set.rir == null ||
          (typeof set.rir === 'number' && Number.isFinite(set.rir) && set.rir >= 0 && set.rir <= 5)) &&
        (set.weight == null || (Number.isFinite(set.weight) && set.weight >= 0)),
    )
  );
}

export function normalizeProgramDayOfWeek(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(6, Math.round(value))) : fallback;
}

/**
 * Дисциплина ПЛ-упражнения каталога (`lift` определяет, из какого ПМ считается вес по %1RM).
 * Используем канонический `detectLift` (lms-to-pl/quality-hub): он отличает
 * соревновательные движения и отсекает варианты вроде «Жим ногами»/«Жим гантелей»,
 * которым нельзя брать вес от чужого ПМ. Не опознано однозначно — 'accessory'
 * (вес вводится вручную, не из workMax).
 */
export function plLiftForCatalogExercise(exercise: Pick<Exercise, 'name' | 'group'>): PLExercise['lift'] {
  return detectLift(exercise.name, exercise.group) ?? 'accessory';
}

/** Применить ротацию ПЛ-упражнения к альтернативе каталога: имя, дисциплина и мышца. */
export function applyPlRotationAlternative(
  exercise: PLExercise,
  alternative: Pick<Exercise, 'name' | 'group'>,
): PLExercise {
  return {
    ...exercise,
    name: alternative.name,
    lift: plLiftForCatalogExercise(alternative),
    muscle: alternative.group || exercise.muscle,
  };
}

/**
 * Ключи травм ↔ мышцы блока: в профиле травма может быть записана PRO-ключом
 * (`quads`), а блок — каталог-группой (`legs`), и наоборот. Раскрываем оба
 * направления по каталогу (`group` ↔ `trueMuscleOf`), чтобы исключённая травма
 * не обходилась точным сравнением строк.
 */
export function expandInjuredMuscles(injuredMuscles: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const raw of injuredMuscles ?? []) {
    const key = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (key) out.add(key);
  }
  if (out.size === 0) return out;
  for (const ex of EXERCISE_CATALOG) {
    const group = String(ex.group ?? '')
      .trim()
      .toLowerCase();
    const trueMuscle = String(trueMuscleOf(ex) ?? '')
      .trim()
      .toLowerCase();
    if ((group && out.has(group)) || (trueMuscle && out.has(trueMuscle))) {
      if (group) out.add(group);
      if (trueMuscle) out.add(trueMuscle);
    }
  }
  return out;
}

/**
 * Множители нагрузки замены: `weightPct` — доля веса, `volumePct` — доля
 * подходов. Обычная замена (1/1) возвращает исходный массив без изменений;
 * фолбэк «уменьшенная нагрузка» (0.6/0.5) реально снижает вес и число подходов,
 * как обещает reason движка.
 */
export function applySubstitutionLoad<T extends { weight?: number }>(
  sets: T[],
  result: Pick<SubstitutionResult, 'weightPct' | 'volumePct'>,
): T[] {
  const weightPct = Number.isFinite(result?.weightPct) && result.weightPct > 0 ? result.weightPct : 1;
  const volumePct = Number.isFinite(result?.volumePct) && result.volumePct > 0 ? result.volumePct : 1;
  if (weightPct === 1 && volumePct === 1) return sets;
  const count = Math.max(1, Math.round(sets.length * volumePct));
  return sets
    .slice(0, count)
    .map((set) =>
      weightPct !== 1 && typeof set.weight === 'number' && set.weight > 0
        ? { ...set, weight: Math.max(0, Math.round(set.weight * weightPct)) }
        : set,
    );
}

/**
 * Кандидаты замены блока ББ-дня.
 * При реальной травме мышцы блока (с раскрытием `quads` ↔ `legs` и фильтром
 * кандидатов по травмированным группам) — безопасные замены `findSubstitutions`.
 * Без травмы `findSubstitutions` возвращает только само упражнение (no-op для кнопки),
 * поэтому берём ротацию `findRotationAlternatives` без исходного и без травмированных групп.
 */
export function blockSubstitutionCandidates(
  exerciseName: string,
  muscle: string,
  injuredMuscles: Set<string>,
): SubstitutionResult[] {
  const expanded = expandInjuredMuscles(injuredMuscles);
  const original = EXERCISE_CATALOG.find((e) => e.name === exerciseName || e.id === exerciseName);
  const isOriginal = (result: SubstitutionResult) =>
    result.exercise.name === exerciseName ||
    result.exercise.id === exerciseName ||
    (!!original && result.exercise.id === original.id);
  const touchesInjury = (result: SubstitutionResult): boolean => {
    if (expanded.size === 0) return false;
    const group = String(result.exercise.group ?? '')
      .trim()
      .toLowerCase();
    const trueMuscle = String(trueMuscleOf(result.exercise) ?? '')
      .trim()
      .toLowerCase();
    return (!!group && expanded.has(group)) || (!!trueMuscle && expanded.has(trueMuscle));
  };

  const blockMuscles = new Set<string>();
  const muscleKey = String(muscle ?? '')
    .trim()
    .toLowerCase();
  if (muscleKey) blockMuscles.add(muscleKey);
  if (original) {
    const group = String(original.group ?? '')
      .trim()
      .toLowerCase();
    if (group) blockMuscles.add(group);
    const trueMuscle = String(trueMuscleOf(original) ?? '')
      .trim()
      .toLowerCase();
    if (trueMuscle) blockMuscles.add(trueMuscle);
  }
  const injuredHere = Array.from(blockMuscles).some((m) => expanded.has(m));
  if (injuredHere) {
    // `findSubstitutions` ждёт injuredMuscles.has(muscleGroup) — передаём
    // раскрытый набор, чтобы сработал прямой травматический путь движка.
    const safe = findSubstitutions(exerciseName, muscle, expanded);
    const alternatives = safe.filter((result) => !isOriginal(result) && !touchesInjury(result));
    if (alternatives.length > 0) return alternatives.slice(0, 4);
    // Честный фолбэк движка на исходное упражнение (множители нагрузки
    // применяет `applySubst`). Травмирующие кандидаты (например изоляция той же
    // группы, которую шаг 4 движка не фильтрует) не предлагаем.
    const sameExercise = safe.find((result) => isOriginal(result));
    if (sameExercise) return [sameExercise];
    if (original) {
      return [
        {
          exercise: original,
          confidence: 'low',
          reason:
            'Не найдена безопасная замена — упражнение выполняется с уменьшенным весом (60%) и объёмом (50%). Рекомендуется консультация с тренером',
          weightPct: 0.6,
          volumePct: 0.5,
          repsMin: 12,
          repsMax: 15,
        },
      ];
    }
    return [];
  }

  return findRotationAlternatives(exerciseName, 4).filter((result) => !isOriginal(result) && !touchesInjury(result));
}

/**
 * Тумблер редактора вместо нативного `<input type="checkbox">`: в APK
 * системный чекбокс рисуется светлой схемой ОС и выбивается из тёмного sheet'а.
 * `aria-pressed` + `aria-label` сохраняют семантику переключателя.
 */
const EditorToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  ariaLabel: string;
  danger?: boolean;
  compact?: boolean;
}> = ({ checked, onChange, label, ariaLabel, danger, compact }) => (
  <button
    type="button"
    aria-pressed={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: compact ? 'center' : 'flex-start',
      gap: 4,
      minHeight: 44,
      minWidth: compact ? 44 : undefined,
      padding: compact ? 0 : '4px 10px',
      borderRadius: 8,
      fontSize: 11,
      fontWeight: 700,
      cursor: 'pointer',
      border: `1px solid ${
        checked ? (danger ? 'rgba(239,68,68,0.45)' : 'rgba(0,230,138,0.40)') : 'rgba(255,255,255,0.12)'
      }`,
      background: checked ? (danger ? 'rgba(239,68,68,0.12)' : 'rgba(0,230,138,0.12)') : 'rgba(255,255,255,0.04)',
      color: checked ? (danger ? '#ef4444' : '#00e68a') : 'rgba(255,255,255,0.60)',
      touchAction: 'manipulation',
      WebkitTapHighlightColor: 'transparent',
    }}
  >
    {checked ? '✓' : '○'}
    {!compact && <span>{label}</span>}
  </button>
);

/* ─── ББ-редактор: недели → сессии → блоки ─── */

/**
 * Массовая волна RIR по неделям: стартовое значение + шаг за неделю.
 * Показывает предпросмотр по каждой неделе; применяет только `rir` рабочих
 * подходов (вес/повторы/темп/отдых не меняются). Делод можно пропустить.
 */
export const RirWaveControl: React.FC<{
  weeks: UserWeek[];
  onApply: (weeks: UserWeek[]) => void;
  /** Уровень ограничивает RIR 0: только advanced/enhanced и только в последнюю неделю. */
  level?: string;
}> = ({ weeks, onApply, level }) => {
  const [open, setOpen] = useState(false);
  // Числовое состояние + NumericDraftInput: черновик строки живёт в инпуте,
  // поэтому backspace не превращает RIR в 0, а живой ввод «4»/«1» сразу
  // обновляет предпросмотр (пустое поле сохраняет прежнее значение до blur).
  const [startRir, setStartRir] = useState(3);
  const [step, setStep] = useState(-1);
  const [skipDeload, setSkipDeload] = useState(true);

  const startValue = startRir;

  const preview = weeks.map((week, index) => {
    if (skipDeload && (week.deload || week.phase === 'deload')) return `Н${week.week}: делод — пропуск`;
    const floor = rirFloorForWeeks(level, index, weeks.length);
    return `Н${week.week}: RIR ${rirForWeekIndex(startValue, step, index, floor)}`;
  });

  return (
    <div className="editor-rir-wave" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        aria-expanded={open}
        aria-label="RIR-волна по неделям"
        onClick={() => setOpen(!open)}
        style={{ ...BTN_GHOST, alignSelf: 'flex-start', minHeight: 36, fontSize: 11, padding: '6px 10px' }}
      >
        ≈ RIR-волна по неделям
      </button>
      {open && (
        <div data-testid="rir-wave-panel" style={{ ...CARD, padding: 10, borderLeft: '3px solid #a78bfa' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', flex: 1 }}>
              ≈ RIR-волна по неделям
            </span>
            <button
              type="button"
              aria-label="Закрыть RIR-волну"
              onClick={() => setOpen(false)}
              style={{ ...BTN_GHOST, padding: '2px 8px', minHeight: 28, fontSize: 11 }}
            >
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: DIM }}>
              Старт RIR
              <NumericDraftInput
                value={startRir}
                min={0}
                max={5}
                integer
                live
                ariaLabel="Стартовый RIR"
                inputMode="numeric"
                onCommit={(v) => {
                  if (v !== undefined) setStartRir(v);
                }}
                style={{ ...IN, width: 56, minHeight: 36, textAlign: 'center', padding: '4px 6px' }}
              />
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: DIM }}>
              Шаг за неделю
              <EditorPopupSelect
                value={String(step)}
                options={[
                  { id: '-1', label: '−1' },
                  { id: '0', label: '0' },
                  { id: '1', label: '+1' },
                ]}
                onChange={(v) => setStep(Number(v))}
                ariaLabel="Шаг RIR за неделю"
                title="Шаг RIR за неделю"
                buttonStyle={{ minHeight: 36, padding: '4px 10px', fontSize: 11 }}
              />
            </div>
            <button
              type="button"
              aria-pressed={skipDeload}
              aria-label="Не менять RIR в делод-неделях"
              onClick={() => setSkipDeload(!skipDeload)}
              style={{
                ...BTN_GHOST,
                minHeight: 36,
                fontSize: 10,
                padding: '4px 10px',
                borderColor: skipDeload ? 'rgba(167,139,250,0.45)' : undefined,
                color: skipDeload ? '#a78bfa' : undefined,
              }}
            >
              {skipDeload ? '✓' : '○'} не трогать делод
            </button>
          </div>
          <div style={{ fontSize: 10, color: DIM, lineHeight: 1.5, marginTop: 8 }}>
            {preview.length > 0 ? preview.join(' · ') : 'Нет недель — сначала добавьте неделю'}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))', marginTop: 4 }}>
            RIR ±1 повтор — ориентир, не точное число.{' '}
            {level && level !== 'advanced' && level !== 'enhanced'
              ? 'Для новичков и средних минимум RIR 1: 0 — только опытным в последнюю неделю.'
              : 'RIR 0 — только опытным и только в последнюю неделю.'}{' '}
            Меняется только RIR рабочих подходов; вес, повторы, темп и отдых остаются.{' '}
            {skipDeload ? 'Делод занимает шаг волны — его RIR не меняется.' : 'Делод тоже получает RIR своей недели.'}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              aria-label="Применить RIR-волну"
              disabled={weeks.length === 0}
              onClick={() => {
                onApply(applyRirWave(weeks, { startRir: startValue, step, skipDeload, level }));
                setOpen(false);
              }}
              style={{
                ...BTN,
                minHeight: 40,
                fontSize: 11,
                padding: '6px 14px',
                opacity: weeks.length === 0 ? 0.45 : 1,
                cursor: weeks.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              Применить
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{ ...BTN_GHOST, minHeight: 40, fontSize: 11, padding: '6px 14px' }}
            >
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/** Прямоугольники карточек для nearestIndex: пустой слот не должен выигрывать у реальной карточки. */
function touchRects(refs: React.MutableRefObject<(HTMLDivElement | null)[]>): ReorderRect[] {
  return refs.current.map((el) => {
    if (!el) return { top: Number.POSITIVE_INFINITY, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: r.top, height: r.height };
  });
}

interface TouchReorderHandlers {
  onTouchStart: (index: number) => (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
  onTouchCancel: () => void;
}

/**
 * Touch-фолбэк перетаскивания для вертикальных списков (недели, дни): long-press на ручке
 * включает режим, движение выбирает ближайшую карточку, отпускание переносит её.
 * Тот же приём, что у блоков упражнений в BlockList, но геометрия/выбор — через чистые
 * хелперы touch-reorder. Desktop HTML5 DnD и кнопки ▲/▼ не затрагиваются.
 */
function useTouchReorder(
  refs: React.MutableRefObject<(HTMLDivElement | null)[]>,
  onMove: (from: number, to: number) => void,
  resetKey?: unknown,
): { overIdx: number | null; handlers: TouchReorderHandlers; isArmed: () => boolean } {
  const srcRef = React.useRef<number | null>(null);
  const armedRef = React.useRef<number | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const startRef = React.useRef<{ x: number; y: number } | null>(null);
  // Цель дублируется в ref: touchend не должен зависеть от того, успел ли отрендериться последний touchmove.
  const overRef = React.useRef<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const clearPending = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    srcRef.current = null;
    armedRef.current = null;
    startRef.current = null;
    overRef.current = null;
  };
  const reset = () => {
    clearPending();
    setOverIdx(null);
  };
  // Unmount: гасим таймер long-press, иначе он выстрелит уже после размонтирования.
  React.useEffect(
    () => () => {
      clearPending();
    },
    [],
  );
  // Смена области/списка (свернули неделю, сменили набор дней): отменяем удержание и stale-подсветку.
  React.useEffect(() => {
    clearPending();
    setOverIdx(null);
  }, [resetKey]);

  const isArmed = () => armedRef.current != null;

  const onTouchStart = (index: number) => (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    reset();
    srcRef.current = index;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY };
    const startedAt = Date.now();
    const arm = () => {
      if (srcRef.current !== index || !startRef.current) return;
      const elapsed = Date.now() - startedAt;
      if (!isLongPress(elapsed)) {
        timerRef.current = window.setTimeout(arm, Math.max(0, TOUCH_LONG_PRESS_MS - elapsed));
        return;
      }
      timerRef.current = null;
      armedRef.current = index;
      overRef.current = index;
      setOverIdx(index);
      try {
        navigator.vibrate?.(15);
      } catch {
        /* ignore */
      }
    };
    timerRef.current = window.setTimeout(arm, TOUCH_LONG_PRESS_MS);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (srcRef.current == null) return;
    const t = e.touches[0];
    if (!t) return;
    if (armedRef.current == null) {
      const start = startRef.current;
      if (!start) return;
      // Сдвиг до срабатывания long-press — это скролл: отменяем удержание.
      if (
        Math.abs(t.clientX - start.x) > TOUCH_MOVE_CANCEL_PX ||
        Math.abs(t.clientY - start.y) > TOUCH_MOVE_CANCEL_PX
      ) {
        reset();
      }
      return;
    }
    // preventDefault только после активации long-press: до неё скролл должен работать.
    if (e.cancelable) e.preventDefault();
    const next = nearestIndex(touchRects(refs), t.clientY);
    if (next >= 0 && next !== overRef.current) {
      overRef.current = next;
      setOverIdx(next);
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const from = armedRef.current;
    const to = overRef.current;
    if (from != null && to != null && from !== to) {
      if (e.cancelable) e.preventDefault();
      onMove(from, to);
    }
    reset();
  };

  return {
    overIdx,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: reset },
    isArmed,
  };
}

/**
 * Тот же long-press reorder, но для нескольких списков в одном рендере
 * (упражнения разных дней ПЛ): scope = индекс дня, карточки берутся из refsFor(scope).
 */
function useScopedTouchReorder(
  refsFor: (scope: number) => (HTMLDivElement | null)[],
  onMove: (scope: number, from: number, to: number) => void,
  scopeKey?: unknown,
): {
  over: { scope: number; index: number } | null;
  handlers: {
    onTouchStart: (scope: number, index: number) => (e: React.TouchEvent) => void;
    onTouchMove: (e: React.TouchEvent) => void;
    onTouchEnd: (e: React.TouchEvent) => void;
    onTouchCancel: () => void;
  };
  isArmed: () => boolean;
} {
  const srcRef = React.useRef<{ scope: number; index: number } | null>(null);
  const armedRef = React.useRef<{ scope: number; index: number } | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const startRef = React.useRef<{ x: number; y: number } | null>(null);
  // Цель дублируется в ref: touchend не должен зависеть от того, успел ли отрендериться последний touchmove.
  const overRef = React.useRef<{ scope: number; index: number } | null>(null);
  const [over, setOver] = React.useState<{ scope: number; index: number } | null>(null);

  const clearPending = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    srcRef.current = null;
    armedRef.current = null;
    startRef.current = null;
    overRef.current = null;
  };
  const reset = () => {
    clearPending();
    setOver(null);
  };
  // Unmount: гасим таймер long-press, иначе он выстрелит уже после размонтирования.
  React.useEffect(
    () => () => {
      clearPending();
    },
    [],
  );
  // Смена области (другой день/неделя/набор упражнений): отменяем удержание и stale-подсветку.
  React.useEffect(() => {
    clearPending();
    setOver(null);
  }, [scopeKey]);

  const isArmed = () => armedRef.current != null;

  const onTouchStart = (scope: number, index: number) => (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    reset();
    srcRef.current = { scope, index };
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY };
    const startedAt = Date.now();
    const arm = () => {
      const src = srcRef.current;
      if (!src || src.scope !== scope || src.index !== index || !startRef.current) return;
      const elapsed = Date.now() - startedAt;
      if (!isLongPress(elapsed)) {
        timerRef.current = window.setTimeout(arm, Math.max(0, TOUCH_LONG_PRESS_MS - elapsed));
        return;
      }
      timerRef.current = null;
      armedRef.current = { scope, index };
      overRef.current = { scope, index };
      setOver({ scope, index });
      try {
        navigator.vibrate?.(15);
      } catch {
        /* ignore */
      }
    };
    timerRef.current = window.setTimeout(arm, TOUCH_LONG_PRESS_MS);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const src = srcRef.current;
    if (!src) return;
    const t = e.touches[0];
    if (!t) return;
    if (armedRef.current == null) {
      const start = startRef.current;
      if (!start) return;
      // Сдвиг до срабатывания long-press — это скролл: отменяем удержание.
      if (
        Math.abs(t.clientX - start.x) > TOUCH_MOVE_CANCEL_PX ||
        Math.abs(t.clientY - start.y) > TOUCH_MOVE_CANCEL_PX
      ) {
        reset();
      }
      return;
    }
    // preventDefault только после активации long-press: до неё скролл должен работать.
    if (e.cancelable) e.preventDefault();
    const next = nearestIndex(touchRects({ current: refsFor(src.scope) }), t.clientY);
    if (next >= 0 && (overRef.current?.scope !== src.scope || overRef.current?.index !== next)) {
      overRef.current = { scope: src.scope, index: next };
      setOver({ scope: src.scope, index: next });
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const armed = armedRef.current;
    const target = overRef.current;
    if (armed && target && armed.scope === target.scope && armed.index !== target.index) {
      if (e.cancelable) e.preventDefault();
      onMove(armed.scope, armed.index, target.index);
    }
    reset();
  };

  return {
    over,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: reset },
    isArmed,
  };
}

/** Качество live-блока BBEditor: считается по body; вынесено для стартового значения и таймера.
 *  Для ARM/COMBAT (allowMevCalibration=false) — фейковый ARM-програм с теми же неделями:
 *  качество идёт по популяционным ориентирам, без BB-калибровки. */
function computeBBLiveQuality(
  body: BBProgramBody,
  level: string,
  allowMevCalibration = true,
): ReturnType<typeof computePlanQualityFor> | null {
  if (body.weeks.length === 0) return null;
  try {
    const tmpProg = {
      meta: {
        id: 'tmp',
        title: 'tmp',
        author: '',
        goal: 'hypertrophy',
        level,
        daysPerWeek: body.weeks[0]?.sessions.length ?? 3,
        weeks: body.weeks.length,
        direction: allowMevCalibration ? ('bb' as const) : ('arm' as const),
        createdAt: '',
        updatedAt: '',
        source: 'custom' as const,
      },
      ...(allowMevCalibration ? { bb: body } : { arm: body }),
    } as any;
    return computePlanQualityFor(tmpProg, level);
  } catch {
    return null;
  }
}

/**
 * Поиск упражнения по всем неделям + переход к результату.
 * Состояние запроса живёт ТОЛЬКО здесь (memo): ввод не ререндерит карту недель BBEditor.
 */
const WeekExerciseSearch: React.FC<{
  weeks: UserWeek[];
  onJump: (hit: WeekExerciseHit) => void;
}> = React.memo(({ weeks, onJump }) => {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const result = useMemo(() => searchExercisesAcrossWeeks(weeks, query), [weeks, query]);
  const hasQuery = trimmed.length >= 2;
  const shortQuery = trimmed.length > 0 && trimmed.length < 2;
  let statusText = '';
  if (shortQuery) statusText = 'Введите минимум 2 символа';
  else if (hasQuery && result.total === 0) statusText = 'Ничего не найдено — проверьте название';
  else if (hasQuery && result.total > result.hits.length)
    statusText = `Показано ${result.hits.length} из ${result.total}`;
  else if (hasQuery) statusText = `Найдено: ${result.total}`;
  return (
    <div style={{ ...CARD, padding: 8, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          type="search"
          data-week-ex-search="1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Поиск упражнения по неделям"
          placeholder="🔍 Поиск упражнения по неделям…"
          style={{
            ...IN,
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            fontSize: 12,
            padding: '8px 10px',
          }}
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label="Очистить поиск"
            onClick={() => setQuery('')}
            style={{
              ...BTN_GHOST,
              minWidth: 44,
              minHeight: 44,
              width: 44,
              height: 44,
              padding: 0,
              fontSize: 13,
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        )}
      </div>
      <div
        role="status"
        aria-live="polite"
        data-week-ex-status="1"
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: shortQuery || (hasQuery && result.total === 0) ? '#f59e0b' : DIM,
        }}
      >
        {statusText}
      </div>
      {hasQuery && result.hits.length > 0 && (
        <div
          data-week-ex-results="1"
          style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto' }}
        >
          {result.hits.map((hit) => (
            <button
              key={`${hit.weekIdx}:${hit.sessionId}:${hit.blockId}`}
              type="button"
              data-week-ex-hit="1"
              onClick={() => onJump(hit)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                textAlign: 'left',
                minHeight: 44,
                minWidth: 44,
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                color: 'var(--text, #f8fafc)',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{hit.exerciseName}</span>
              <span
                style={{
                  fontSize: 10,
                  color: DIM,
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  Н{hit.week} · {hit.sessionName || `День ${hit.sessionIdx + 1}`}
                </span>
                {hit.muscle && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: '#60a5fa',
                      background: 'rgba(59,130,246,0.12)',
                      border: '1px solid rgba(59,130,246,0.25)',
                      borderRadius: 6,
                      padding: '1px 5px',
                    }}
                  >
                    {GROUP_RU[hit.muscle] ?? hit.muscle}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

const BBEditor: React.FC<{
  body: BBProgramBody;
  onChange: (b: BBProgramBody) => void;
  level: string;
  /** Версия MEV-калибровки: пересчёт live-качества без ремоунта редактора. */
  calVersion?: number;
  /** Применять ли MEV-калибровку (BB/hybrid — да; ARM/COMBAT — false). */
  allowMevCalibration?: boolean;
}> = ({ body, onChange, level, calVersion, allowMevCalibration = true }) => {
  const [volWeekIdx, setVolWeekIdx] = useState<number | null>(null);
  const [expandedWeekIdx, setExpandedWeekIdx] = useState(0);
  const [noteWeekIdx, setNoteWeekIdx] = useState<number | null>(null);
  const [howCollapsed, setHowCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MANUAL_STORAGE_KEYS.BB_HOW_COLLAPSED) === '1';
    } catch {
      return false;
    }
  });
  const [showAllWeeks, setShowAllWeeks] = useState(false);
  const [boardMode, setBoardMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MANUAL_STORAGE_KEYS.BB_BOARD_MODE) === '1';
    } catch {
      return false;
    }
  });
  const [showHeatmap, setShowHeatmap] = useState(false);
  // Раскрытые дни недели: ключ `${week.week}:${session.id}`. Delete принадлежит блоку,
  // пока раскрыт хотя бы один день; закрытие/изменение блока в одном дне не сбрасывает
  // флаг другого дня (иначе оба Delete-обработчика срабатывают на удаление).
  const [expandedDayKeys, setExpandedDayKeys] = useState<Set<string>>(new Set());
  const blockExpanded = expandedDayKeys.size > 0;
  const reportDayExpanded = React.useCallback((key: string, open: boolean) => {
    setExpandedDayKeys((prev) => {
      if (open === prev.has(key)) return prev;
      const next = new Set(prev);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  // Кэш UI-контекста BlockList по ключу `${week.week}:${session.id}`: возврат на неделю
  // восстанавливает раскрытый блок/выделение/быстрое добавление. Ссылка стабильна для memo.
  const weekUiCacheRef = React.useRef<Map<string, BlockListUiState>>(new Map());
  const [jumpRequest, setJumpRequest] = useState<WeekExerciseJumpRequest | null>(null);
  const jumpNonceRef = React.useRef(0);
  // MesoHeatmap мемоизирован по `program`: объект должен пересобираться только
  // при изменении тела/уровня, а не на каждый рендер BBEditor.
  const heatmapProgram = React.useMemo(() => {
    if (!showHeatmap || body.weeks.length <= 1) return null;
    return {
      meta: {
        id: 'tmp',
        title: 'tmp',
        author: '',
        goal: 'hypertrophy',
        level,
        daysPerWeek: body.weeks[0]?.sessions.length ?? 3,
        weeks: body.weeks.length,
        direction: 'bb' as const,
        createdAt: '',
        updatedAt: '',
        source: 'custom' as const,
      },
      bb: body,
    } as any;
  }, [showHeatmap, body, level]);
  const { confirm } = useConfirmDialog();
  React.useEffect(() => {
    setExpandedWeekIdx((current) =>
      body.weeks.length === 0 ? -1 : Math.min(Math.max(current, 0), body.weeks.length - 1),
    );
    setVolWeekIdx((current) => (current != null && current < body.weeks.length ? current : null));
  }, [body.weeks.length]);
  // Переключение недели размонтирует BlockList — его unmount-cleanup снимает флаг
  // раскрытого блока, а восстановленный из кэша блок снова выставляет его на маунте.
  const weeksShapeSig = body.weeks.map((w) => `${w.week}:${(w.sessions ?? []).map((s) => s.id).join(',')}`).join('|');
  React.useEffect(() => {
    // Структурное изменение недель (перестановка/удаление/добавление/клон/копия дня):
    // индексные заметка/овал-метрика больше не указывают на прежнюю неделю, а кэш/флаги
    // дней чистятся ТОЧЕЧНО — только ключи исчезнувших дней; нетронутые недели/дни сохраняются.
    setNoteWeekIdx(null);
    setVolWeekIdx(null);
    const validKeys = new Set(body.weeks.flatMap((w) => (w.sessions ?? []).map((s) => `${w.week}:${s.id}`)));
    const cache = weekUiCacheRef.current;
    for (const key of Array.from(cache.keys())) {
      if (!validKeys.has(key)) cache.delete(key);
    }
    setExpandedDayKeys((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const key of prev) {
        if (validKeys.has(key)) next.add(key);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [weeksShapeSig]);
  const bodyRef = React.useRef(body);
  bodyRef.current = body;
  const handleExerciseJump = React.useCallback((hit: WeekExerciseHit) => {
    const weeks = bodyRef.current.weeks;
    if (weeks.length === 0) return;
    const weekIdx = Math.max(0, Math.min(hit.weekIdx, weeks.length - 1));
    const targetWeek = weeks[weekIdx];
    const dayKey = `${targetWeek.week}:${hit.sessionId}`;
    jumpNonceRef.current += 1;
    setShowAllWeeks(false);
    setExpandedWeekIdx(weekIdx);
    setJumpRequest({ sessionId: hit.sessionId, blockId: hit.blockId, nonce: jumpNonceRef.current, dayKey });
    setExpandedDayKeys((prev) => {
      if (prev.has(dayKey)) return prev;
      const next = new Set(prev);
      next.add(dayKey);
      return next;
    });
  }, []);
  const handleJumpHandled = React.useCallback(() => {
    setJumpRequest(null);
  }, []);
  React.useEffect(() => {
    if (!jumpRequest) return;
    const weeks = bodyRef.current.weeks;
    const targetWeekIdx = weeks.findIndex((w) =>
      (w.sessions ?? []).some(
        (s) => s.id === jumpRequest.sessionId && (s.blocks ?? []).some((b) => b.id === jumpRequest.blockId),
      ),
    );
    const dropOptimisticKey = () => {
      const key = jumpRequest.dayKey;
      if (!key) return;
      setExpandedDayKeys((prev) => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    };
    if (targetWeekIdx < 0) {
      // Структура изменилась, пока запрос был в полёте: чистим запрос. Если день ещё есть
      // и смонтирован, его BlockList сам сообщит актуальное состояние (false/true);
      // ключ исчезнувшего/несмонтированного дня убираем, чтобы не висел флаг Delete.
      setJumpRequest(null);
      const key = jumpRequest.dayKey;
      const dayWeekIdx = key ? weeks.findIndex((w) => (w.sessions ?? []).some((s) => `${w.week}:${s.id}` === key)) : -1;
      const dayMounted = dayWeekIdx >= 0 && (showAllWeeks || dayWeekIdx === expandedWeekIdx);
      if (!dayMounted) dropOptimisticKey();
      return;
    }
    if (!showAllWeeks && expandedWeekIdx !== targetWeekIdx) {
      // Пользователь сам переключил неделю, не дожидаясь перехода.
      setJumpRequest(null);
      dropOptimisticKey();
    }
  }, [jumpRequest, expandedWeekIdx, showAllWeeks]);
  const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const setWeeks = (weeks: UserWeek[]) => onChange({ ...bodyRef.current, weeks });
  const addWeek = () => {
    const current = bodyRef.current;
    // Потолок 52 недели — граница validateProgram/isUserProgramShape: дальше программа
    // становится несохраняемой (BAD_WEEKS), а не «просто длинной».
    if (current.weeks.length >= MAX_WEEKS_PER_PROGRAM) return;
    const n = current.weeks.length + 1;
    setWeeks([...current.weeks, { week: n, phase: 'accumulation', deload: false, sessions: [] }]);
    setExpandedWeekIdx(n - 1);
  };
  const updateWeek = (wi: number, patch: Partial<UserWeek>) => {
    const currentWeek = bodyRef.current.weeks[wi];
    if (!currentWeek) return;
    // phase и deload — один источник правды (тумблер/пикер не расходятся с бейджами и RIR-волной).
    const phaseFlags = withPhaseFlags(currentWeek, patch);
    const wasDeload = currentWeek.deload || currentWeek.phase === 'deload';
    let nextWeek: UserWeek = { ...currentWeek, ...patch, ...phaseFlags };
    // Включение делода применяет протокол ровно один раз за жизнь недели. Выключение
    // только снимает флаги (объём не восстанавливаем), а повторное включение не режет
    // подходы ещё раз — `deloadApplied` помнит, что протокол уже применён.
    if (!wasDeload && phaseFlags.deload === true && !currentWeek.deloadApplied) {
      nextWeek = {
        ...nextWeek,
        deloadApplied: true,
        sessions: (nextWeek.sessions ?? []).map((session) => ({
          ...session,
          blocks: applyDeloadProtocol(session.blocks ?? []),
        })),
      };
    }
    const w2 = bodyRef.current.weeks.map((w, i) => (i === wi ? nextWeek : w));
    setWeeks(w2);
  };
  const resizeWeek = async (wi: number, count: number) => {
    const current = bodyRef.current;
    const week = current.weeks[wi];
    if (!week) return;
    if (count < week.sessions.length) {
      const willDelete = week.sessions.slice(count);
      const hasContent = willDelete.some((s) => s.blocks.some((b) => b.exerciseName && b.exerciseName.trim()));
      if (hasContent) {
        const ok = await confirm({
          title: `Уменьшить до ${count} тренировок?`,
          message: `Последние ${ruCount(week.sessions.length - count, RU_DAYS)} с упражнениями будут удалены из недели ${week.week}. Продолжить?`,
          confirmLabel: 'Удалить',
          danger: true,
        });
        if (!ok) return;
      }
    }
    const sessions = resizeTrainingSessionsTail(week.sessions, count, week.deload || week.phase === 'deload');
    setWeeks(current.weeks.map((w, index) => (index === wi ? { ...w, sessions } : w)));
  };
  // U4/F4: confirm-диалог при удалении недели — ConfirmDialog вместо window.confirm
  const removeWeek = async (wi: number) => {
    const wk = bodyRef.current.weeks[wi];
    const sessCount = wk?.sessions?.length ?? 0;
    const ok = await confirm({
      title: `Удалить неделю ${wk?.week}?`,
      message: `Будет потеряно ${ruCount(sessCount, RU_SESSIONS)}. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const remaining = bodyRef.current.weeks.filter((_, i) => i !== wi).map((w, i) => ({ ...w, week: i + 1 }));
    setWeeks(remaining);
    setExpandedWeekIdx(remaining.length === 0 ? -1 : Math.min(wi, remaining.length - 1));
  };
  // U12: клонировать неделю с прогрессией весов +2.5%
  const cloneWeek = (wi: number) => {
    const current = bodyRef.current;
    const src = current.weeks[wi];
    if (!src) return;
    if (current.weeks.length >= MAX_WEEKS_PER_PROGRAM) return;
    // cloneWeekDeep пересоздаёт id блоков и переназначает supersetWith — копия не рвёт суперсеты
    // и сохраняет note/character/phaseOverride/estimatedMin/armMetadata.
    const cloned = cloneWeekDeep(src, { weekNumber: current.weeks.length + 1, weightFactor: 1.025 });
    setWeeks([...current.weeks, cloned]);
    setExpandedWeekIdx(current.weeks.length);
  };
  /** Копия дня в другую неделю: открываем целевую, чтобы копия была видна. */
  const copySessionIntoWeek = (fromWi: number, si: number, toWi: number) => {
    const current = bodyRef.current;
    const next = copySessionToWeek(current.weeks, fromWi, si, toWi);
    if (next === current.weeks) return;
    setWeeks(next);
    // Целевая неделя должна раскрыться: режим «все недели развёрнуты» снимаем,
    // иначе карточка остаётся в showAllWeeks и автоскролл к копии не срабатывает.
    setShowAllWeeks(false);
    setExpandedWeekIdx(toWi);
  };
  // F2.3: swap two weeks (drag-and-drop lite — кнопка переставляет соседние недели)
  const swapWeek = (a: number, b: number) => {
    const current = bodyRef.current;
    if (a < 0 || b < 0 || a >= current.weeks.length || b >= current.weeks.length || a === b) return;
    const arr = [...current.weeks];
    [arr[a], arr[b]] = [arr[b], arr[a]];
    // Сохраняем week-номера (переставляем только содержимое)
    arr[a] = { ...arr[a], week: current.weeks[a].week };
    arr[b] = { ...arr[b], week: current.weeks[b].week };
    setWeeks(arr);
  };
  // F3: reorder full weeks with desktop drag-and-drop; preserves week numbers.
  const weekDragRef = React.useRef<number | null>(null);
  // Клавиатурная перестановка (↑/↓/Home/End на ручке «☰»): после ре-рендера возвращаем
  // фокус на ручку перемещённой недели (её новый индекс), иначе он остаётся на чужой карточке.
  const weekFocusIdxRef = React.useRef<number | null>(null);
  const editorRootRef = React.useRef<HTMLDivElement | null>(null);
  const moveWeek = (from: number, to: number) => {
    const current = bodyRef.current;
    if (from === to || from < 0 || to < 0 || from >= current.weeks.length || to >= current.weeks.length) return;
    const arr = [...current.weeks];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    setWeeks(arr.map((w, i) => ({ ...w, week: i + 1 })));
    // Раскрытие следует за перемещённой неделей, а не за старым индексом.
    setExpandedWeekIdx((cur) => {
      if (cur === from) return to;
      if (cur == null || cur < 0) return cur;
      if (from < to && cur > from && cur <= to) return cur - 1;
      if (to < from && cur >= to && cur < from) return cur + 1;
      return cur;
    });
  };
  /** Клавиатурный move: запоминаем новый индекс — эффект ниже вернёт фокус на его ручку. */
  const moveWeekByKey = (from: number, to: number) => {
    const len = bodyRef.current.weeks.length;
    if (from === to || from < 0 || to < 0 || from >= len || to >= len) return;
    weekFocusIdxRef.current = to;
    moveWeek(from, to);
  };
  React.useEffect(() => {
    const target = weekFocusIdxRef.current;
    if (target == null) return;
    weekFocusIdxRef.current = null;
    // Не перехватываем фокус при обычных правках/перетаскивании: ref заполняет только moveWeekByKey.
    const handle = editorRootRef.current?.querySelector<HTMLElement>(`[data-week-drag-index="${target}"]`);
    handle?.focus({ preventScroll: false });
  }, [body.weeks]);
  // Touch-фолбэк: long-press на ручке «☰» перетаскивает неделю (desktop — HTML5 DnD выше).
  const weekCardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const weekTouch = useTouchReorder(weekCardRefs, moveWeek);
  // Автоскролл к раскрытой неделе: после клика по табу/«перейти к» карточка может
  // быть за пределами вьюпорта. В режиме «все недели» (showAllWeeks) не скроллим,
  // и при клавиатурной перестановке (фокус на ручке ☰ / ожидает возврата) не мешаем.
  // На монтировании не скроллим вовсе: ProgramEditorView сам прокручивает наверх при
  // открытии шага, а прежние значения ref'а отличают маунт (и StrictMode-двойной запуск)
  // от реальной смены недели/режима.
  const weekScrollPrevRef = React.useRef<{ expanded: number; all: boolean } | null>(null);
  React.useEffect(() => {
    const prev = weekScrollPrevRef.current;
    weekScrollPrevRef.current = { expanded: expandedWeekIdx, all: showAllWeeks };
    if (!prev) return;
    if (prev.expanded === expandedWeekIdx && prev.all === showAllWeeks) return;
    if (showAllWeeks || expandedWeekIdx < 0) return;
    if (weekFocusIdxRef.current != null) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && active.closest?.('[data-week-drag-index]')) return;
    weekCardRefs.current[expandedWeekIdx]?.scrollIntoView?.({ block: 'nearest' });
  }, [expandedWeekIdx, showAllWeeks]);

  // Стабильные колбэки и weekTargets для мемоизированного SessionList: новые ссылки
  // на каждый рендер BBEditor сводили бы memo на нет.
  const updateWeekRef = React.useRef(updateWeek);
  updateWeekRef.current = updateWeek;
  const copySessionIntoWeekRef = React.useRef(copySessionIntoWeek);
  copySessionIntoWeekRef.current = copySessionIntoWeek;
  const sessionHandlersRef = React.useRef(
    new Map<
      number,
      { onChange: (sessions: UserSession[]) => void; onCopyToWeek: (si: number, targetWeekIdx: number) => void }
    >(),
  );
  const sessionHandlersFor = (wi: number) => {
    let handlers = sessionHandlersRef.current.get(wi);
    if (!handlers) {
      handlers = {
        onChange: (sessions) => updateWeekRef.current(wi, { sessions }),
        onCopyToWeek: (si, targetWeekIdx) => copySessionIntoWeekRef.current(wi, si, targetWeekIdx),
      };
      sessionHandlersRef.current.set(wi, handlers);
    }
    return handlers;
  };
  const weeksTargetsSig = useMemo(
    () => body.weeks.map((w) => `${w.week}:${w.deload ? 1 : 0}:${(w.sessions ?? []).length}`).join('|'),
    [body.weeks],
  );
  const weekTargetsByWeek = useMemo(() => {
    const all = body.weeks.map((other, oi) => ({
      index: oi,
      label: `Н${other.week}${other.deload ? ' · делод' : ''}`,
      disabled: (other.sessions ?? []).length >= MAX_SESSIONS_PER_WEEK,
    }));
    return all.map((_, wi) => all.filter((target) => target.index !== wi));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeksTargetsSig, body.weeks.length]);

  /** Метрики для выбранной недели — пересчёт по ссылке недели/уровню (без JSON.stringify программы). */
  const selectedWeek = volWeekIdx != null ? body.weeks[volWeekIdx] : null;
  const volMetrics = useMemo(() => {
    if (selectedWeek == null) return null;
    if ((selectedWeek.sessions ?? []).length === 0) return null;
    try {
      return calcBBPlanMetrics(userWeekToBBPlan(selectedWeek, level));
    } catch {
      return null;
    }
  }, [selectedWeek, level]);

  // Live-качество пересчитывается с дебаунсом 250 мс: на 52-недельной программе
  // каждая правка недели меняла body.weeks и запускала полный обход всех недель.
  const [liveQuality, setLiveQuality] = React.useState<ReturnType<typeof computePlanQualityFor> | null>(() =>
    computeBBLiveQuality(body, level, allowMevCalibration),
  );
  const liveQualityTimerRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (liveQualityTimerRef.current != null) {
      window.clearTimeout(liveQualityTimerRef.current);
      liveQualityTimerRef.current = null;
    }
    if (body.weeks.length === 0) {
      setLiveQuality(null);
      return;
    }
    const targetBody = body;
    const targetLevel = level;
    const targetAllow = allowMevCalibration;
    liveQualityTimerRef.current = window.setTimeout(() => {
      liveQualityTimerRef.current = null;
      setLiveQuality(computeBBLiveQuality(targetBody, targetLevel, targetAllow));
    }, 250);
    return () => {
      if (liveQualityTimerRef.current != null) {
        window.clearTimeout(liveQualityTimerRef.current);
        liveQualityTimerRef.current = null;
      }
    };
  }, [body.weeks, level, calVersion, allowMevCalibration]);

  // Keyboard shortcuts for week navigation (проф-удобство)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableKeyboardTarget(e.target)) return;
      const key = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyD' || key === 'd' || key === 'в')) {
        if (expandedWeekIdx >= 0 && expandedWeekIdx < body.weeks.length) {
          e.preventDefault();
          cloneWeek(expandedWeekIdx);
        }
      } else if (e.key === 'Delete' && !blockExpanded && expandedWeekIdx >= 0 && body.weeks.length > 1) {
        // Delete принадлежит блоку, если событие/фокус внутри карточки упражнения:
        // неделя не должна удаляться по Delete после клика по блоку/полю.
        const eventTarget = e.target as HTMLElement | null;
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          eventTarget?.closest?.('.bb-block-row, .bb-block-list, .bb-set-editor') ||
          (activeEl &&
            activeEl !== document.body &&
            activeEl.closest?.('.bb-block-row, .bb-block-list, .bb-set-editor'))
        ) {
          return;
        }
        // Delete при открытом упражнении принадлежит BlockList: здесь неделю не трогаем,
        // иначе один keydown удалял и упражнение, и неделю.
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          removeWeek(expandedWeekIdx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedWeekIdx, body.weeks.length, blockExpanded]);

  return (
    <div ref={editorRootRef} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        className="constructor-surface constructor-surface--info"
        style={{ ...CARD, padding: howCollapsed ? '8px 10px' : 10, borderLeft: '3px solid #60a5fa' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa', flex: 1 }}>Как собрать программу</div>
          <button
            className="editor-head-toggle"
            aria-expanded={!howCollapsed}
            aria-label={howCollapsed ? 'Показать подсказку' : 'Скрыть подсказку'}
            onClick={() => {
              const v = !howCollapsed;
              setHowCollapsed(v);
              try {
                localStorage.setItem(MANUAL_STORAGE_KEYS.BB_HOW_COLLAPSED, v ? '1' : '0');
              } catch {}
            }}
            style={{ ...BTN_GHOST, padding: '4px 8px', fontSize: 10, minHeight: 28 }}
          >
            {howCollapsed ? 'Показать' : 'Скрыть'}
          </button>
        </div>
        {!howCollapsed && (
          <>
            <div style={{ fontSize: 11, color: DIM_STRONG, lineHeight: 1.5, marginTop: 4 }}>
              1. В каждой неделе добавьте тренировочные дни. 2. Назначьте каждому дню Пн–Вс и задайте фокус. 3. Внутри
              дня добавьте упражнения, затем настройте подходы, повторы, RIR и вес.
            </div>
            <div style={{ fontSize: 10, color: DIM, marginTop: 5 }}>
              Неделя = период прогрессии · день = отдельная тренировка · упражнение = движение · сет = один подход.
            </div>
          </>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>
          Структура: {body.weeks.length} нед. · тренировочные дни внутри каждой недели
        </span>
        <span style={{ fontSize: 10, color: DIM }}>
          {body.weeks.length > 0 ? '— редактируйте расписание и упражнения ниже' : '— добавьте первую неделю'}
        </span>
        {body.weeks.length > 0 && (
          <button
            className="editor-head-toggle"
            aria-pressed={boardMode}
            aria-label={boardMode ? 'Переключить в список' : 'Переключить в доску'}
            onClick={() => {
              const v = !boardMode;
              setBoardMode(v);
              try {
                localStorage.setItem(MANUAL_STORAGE_KEYS.BB_BOARD_MODE, v ? '1' : '0');
              } catch {}
            }}
            style={{
              ...BTN_GHOST,
              padding: '4px 10px',
              fontSize: 10,
              minHeight: 28,
              marginLeft: 'auto',
              borderColor: boardMode ? 'rgba(0,230,138,0.4)' : 'rgba(255,255,255,0.12)',
              color: boardMode ? '#00e68a' : DIM,
            }}
          >
            {boardMode ? '📋 Список' : '🗂 Доска'}
          </button>
        )}
      </div>
      {body.weeks.length > 0 && <WeekExerciseSearch weeks={body.weeks} onJump={handleExerciseJump} />}
      {body.weeks.length > 0 && (
        <div
          style={{
            fontSize: 10,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 8,
            padding: '5px 8px',
            lineHeight: 1.4,
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>Канон расписания:</span>{' '}
          <span style={{ color: 'var(--warning, #f59e0b)' }}>⭐</span> — рекомендованный порядок по умолчанию (Пн → Ср →
          Пт → Вт → Чт → Сб → Вс), поэтому 3д — Пн·Ср·Пт, 4д — Пн·Ср·Пт·Вт, 5д — Пн·Ср·Пт·Вт·Чт. Любой день 0-6 можно
          поставить вручную.
        </div>
      )}
      {body.weeks.length > 0 && <RirWaveControl weeks={body.weeks} level={level} onApply={setWeeks} />}
      {/* Live качество — score + баланс, мемоизировано (liveQuality) */}
      {liveQuality &&
        (() => {
          const q = liveQuality;
          const low = q.perMuscle.filter((m) => m.status === 'low');
          const over = q.perMuscle.filter((m) => m.status === 'over');
          const col = q.score >= 75 ? '#22c55e' : q.score >= 50 ? '#f59e0b' : '#ef4444';
          return (
            <div
              aria-live="polite"
              aria-atomic="true"
              style={{
                ...CARD,
                padding: 10,
                borderLeft: `3px solid ${col}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: col }}>📊 Качество</span>
                <ScoreBadge score={q.score} grade={q.grade} />
                <span style={{ fontSize: 10, color: DIM }}>
                  {q.perMuscle.length} групп · {low.length} недобор · {over.length} перегруз
                </span>
                <span style={{ marginLeft: 'auto', fontSize: 10, color: DIM }}>Live при правке</span>
              </div>
              <ProgressBar value={q.score} max={100} color={col} height={6} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {q.perMuscle.map((pm) => {
                  const c =
                    pm.status === 'over'
                      ? '#ef4444'
                      : pm.status === 'low'
                        ? '#3b82f6'
                        : pm.status === 'high'
                          ? '#f59e0b'
                          : '#22c55e';
                  const icon =
                    pm.status === 'over' ? '⚠' : pm.status === 'low' ? '⬇' : pm.status === 'high' ? '↗' : '✓';
                  return (
                    <span
                      key={pm.muscle}
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: c,
                        background: c + '14',
                        border: `1px solid ${c}30`,
                        borderRadius: 6,
                        padding: '2px 6px',
                      }}
                    >
                      {icon} {GROUP_RU[pm.muscle] ?? pm.muscle} {pm.peakSets}/{pm.mrv}
                    </span>
                  );
                })}
              </div>
              {low.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, color: '#3b82f6', fontWeight: 700 }}>+ Быстро:</span>
                  {low.slice(0, 3).map((w) => (
                    <button
                      key={w.muscle}
                      onClick={() => {
                        const prof = loadTrainingProfile();
                        const upd = addWeakToWeekLogic({
                          weeks: body.weeks,
                          muscle: w.muscle,
                          level,
                          profile: prof,
                          maxExercisesPerWeek: 2,
                          sessionIndex: 0,
                        });
                        setWeeks(upd);
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 6,
                        fontSize: 10,
                        cursor: 'pointer',
                        background: 'rgba(59,130,246,0.10)',
                        border: '1px solid rgba(59,130,246,0.25)',
                        color: '#3b82f6',
                        fontWeight: 700,
                      }}
                    >
                      + {GROUP_RU[w.muscle] ?? w.muscle}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      {body.weeks.length > 1 && (
        <div style={{ ...CARD, padding: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>🗺 Тепловая карта объёма</span>
          <span style={{ fontSize: 10, color: DIM }}>Live по неделям · MEV/MAV/MRV</span>
          <button
            className="editor-head-toggle"
            onClick={() => setShowHeatmap((v) => !v)}
            style={{
              ...BTN_GHOST,
              padding: '4px 10px',
              fontSize: 10,
              minHeight: 28,
              marginLeft: 'auto',
              borderColor: showHeatmap ? 'rgba(0,230,138,0.35)' : 'rgba(255,255,255,0.12)',
              color: showHeatmap ? '#00e68a' : DIM,
            }}
          >
            {showHeatmap ? 'Скрыть' : 'Показать'}
          </button>
        </div>
      )}
      {showHeatmap && heatmapProgram && (
        <div role="img" aria-label={`Тепловая карта объёма: ${ruCount(body.weeks.length, RU_WEEKS)}`}>
          <MesoHeatmap
            program={heatmapProgram}
            dir="bb"
            calVersion={calVersion}
            applyMevCalibration={allowMevCalibration}
          />
        </div>
      )}
      {body.weeks.length > 1 && (
        <>
          {/* WeekStrip — липкая лента пилюль недель с цветами фаз, скроллом и MesoHeatmap-мини */}
          <div
            style={{
              display: 'flex',
              gap: 4,
              overflowX: 'auto',
              padding: '6px 2px',
              scrollbarWidth: 'thin',
              alignItems: 'center',
            }}
            role="tablist"
            aria-label="Навигация по неделям"
          >
            {body.weeks.map((w, wi) => {
              const col: Record<string, string> = {
                accumulation: '#22c55e',
                intensification: '#f59e0b',
                deload: '#ef4444',
                peaking: '#a78bfa',
              };
              const c = col[w.phase] ?? '#666';
              const active = !showAllWeeks && expandedWeekIdx === wi;
              const sets = w.sessions.reduce((s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0), 0);
              return (
                <button
                  key={wi}
                  id={`week-tab-${wi}`}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`week-panel-${wi}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => {
                    setShowAllWeeks(false);
                    setExpandedWeekIdx(wi);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      const n = (wi + 1) % body.weeks.length;
                      setShowAllWeeks(false);
                      setExpandedWeekIdx(n);
                      setTimeout(() => document.getElementById(`week-tab-${n}`)?.focus(), 0);
                    } else if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const p = (wi - 1 + body.weeks.length) % body.weeks.length;
                      setShowAllWeeks(false);
                      setExpandedWeekIdx(p);
                      setTimeout(() => document.getElementById(`week-tab-${p}`)?.focus(), 0);
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      setShowAllWeeks(false);
                      setExpandedWeekIdx(0);
                      setTimeout(() => document.getElementById('week-tab-0')?.focus(), 0);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      const last = body.weeks.length - 1;
                      setShowAllWeeks(false);
                      setExpandedWeekIdx(last);
                      setTimeout(() => document.getElementById(`week-tab-${last}`)?.focus(), 0);
                    }
                  }}
                  style={{
                    flex: '0 0 auto',
                    minWidth: 64,
                    padding: '6px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: active ? c + '20' : 'rgba(255,255,255,0.04)',
                    border: active ? `1px solid ${c}` : '1px solid rgba(255,255,255,0.08)',
                    color: active ? c : 'rgba(255,255,255,0.7)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                  }}
                >
                  <span>
                    Н{w.week}
                    {w.deload ? ' · deload' : ''}
                  </span>
                  <span style={{ fontSize: 10, fontWeight: 400, color: active ? c : 'rgba(255,255,255,0.45)' }}>
                    {w.phase} · {sets}с
                  </span>
                  <span
                    style={{ width: '100%', height: 3, borderRadius: 2, background: c, opacity: active ? 1 : 0.6 }}
                  />
                </button>
              );
            })}
          </div>
          {/* PhaseBar — мини-полоска периодизации по всем неделям */}
          <div
            style={{ display: 'flex', height: 6, borderRadius: 4, overflow: 'hidden', margin: '0 2px' }}
            title="Периодизация: накопление→интенсификация→пик→делоад"
          >
            {body.weeks.map((w, wi) => {
              const col: Record<string, string> = {
                accumulation: '#22c55e',
                intensification: '#f59e0b',
                deload: '#ef4444',
                peaking: '#a78bfa',
              };
              const c = col[w.phase] || '#666';
              return (
                <div
                  key={wi}
                  style={{ flex: 1, background: c, opacity: w.deload ? 0.55 : 1 }}
                  title={`Н${w.week} ${w.phase}${w.deload ? ' · deload' : ''}`}
                />
              );
            })}
          </div>
          <div className="editor-week-bulk-actions">
            <span>Навигация по неделям:</span>
            <label className="editor-week-jump">
              Перейти к
              <EditorPopupSelect
                value={expandedWeekIdx < 0 ? '' : String(expandedWeekIdx)}
                options={[
                  { id: '', label: 'Выбрать' },
                  ...body.weeks.map((week, index) => ({ id: String(index), label: `Неделя ${week.week}` })),
                ]}
                onChange={(v) => {
                  setShowAllWeeks(false);
                  setExpandedWeekIdx(v === '' ? -1 : Number(v));
                }}
                ariaLabel="Перейти к неделе"
                title="Неделя для редактирования"
                placeholder="Выбрать"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setShowAllWeeks(false);
                setExpandedWeekIdx((current) => Math.max(0, current - 1));
              }}
              disabled={expandedWeekIdx <= 0}
            >
              ← Предыдущая
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAllWeeks(false);
                setExpandedWeekIdx((current) => Math.min(body.weeks.length - 1, Math.max(0, current + 1)));
              }}
              disabled={expandedWeekIdx < 0 || expandedWeekIdx >= body.weeks.length - 1}
            >
              Следующая →
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAllWeeks(false);
                setExpandedWeekIdx(0);
              }}
            >
              Открыть первую
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAllWeeks(showAllWeeks ? false : true);
                if (!showAllWeeks) setExpandedWeekIdx(-1);
              }}
            >
              {showAllWeeks ? 'Свернуть все' : 'Развернуть все'}
            </button>
          </div>
        </>
      )}
      {/* 🎯 Быстрое добавление упражнений для слабых групп из профиля */}
      {(() => {
        const prof = loadTrainingProfile();
        const wp = (prof.weakPoints ?? []) as string[];
        if (wp.length === 0) return null;
        const addWeakToWeek = (muscle: string) => {
          const updated = addWeakToWeekLogic({
            weeks: body.weeks,
            muscle,
            level,
            profile: prof,
            maxExercisesPerWeek: 2,
            sessionIndex: 0,
          });
          setWeeks(updated);
        };
        return (
          <div style={{ ...CARD, padding: 10, borderLeft: '3px solid #a78bfa' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)', marginBottom: 4 }}>
              🎯 Слабые группы — быстрое добавление
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {wp.map((m) => (
                <button
                  key={m}
                  onClick={() => addWeakToWeek(m)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    background: 'rgba(167,139,250,0.10)',
                    border: '1px solid rgba(167,139,250,0.25)',
                    color: 'var(--accent-purple, #a78bfa)',
                    fontWeight: 700,
                    minHeight: 44,
                  }}
                >
                  + {GROUP_RU[m] ?? m}
                </button>
              ))}
            </div>
          </div>
        );
      })()}
      {/* ⚡ Пустые тренировки — 1-клик заполнение качественными упражнениями (ловит и пустые имена) */}
      {(() => {
        const isEmptySession = (s: UserSession) =>
          !(s.blocks ?? []).some((b) => b.exerciseName && b.exerciseName.trim());
        const hasEmpty = body.weeks.some((w) => w.sessions.some(isEmptySession));
        if (!hasEmpty) return null;
        const fillEmpty = () => {
          const prof = loadTrainingProfile();
          const updated = body.weeks.map((w) => ({
            ...w,
            sessions: w.sessions.map((s) => {
              if (!isEmptySession(s)) return s;
              const focusMuscles = (s.focus || '')
                .toLowerCase()
                .split(/[,/+&]/)
                .map((x) => x.trim())
                .filter(Boolean);
              // маппим фокус-строку к ключам GROUP_RU
              const focusToKey = (txt: string): string | null => {
                const t = txt.toLowerCase();
                if (t.includes('грудь') || t === 'chest') return 'chest';
                if (t.includes('спин') || t === 'back') return 'back';
                if (t.includes('ног') || t === 'legs' || t === 'quads' || t.includes('бедр')) return 'legs';
                if (t.includes('плеч') || t === 'shoulders') return 'shoulders';
                if (t.includes('рук') || t === 'arms' || t.includes('биц') || t.includes('триц')) return 'arms';
                if (t.includes('кор') || t === 'core') return 'core';
                return null;
              };
              let targetMuscles = focusMuscles.map(focusToKey).filter(Boolean) as string[];
              if (targetMuscles.length === 0) {
                const n = (s.name || '').toLowerCase();
                if (n.includes('грудь')) targetMuscles = ['chest', 'triceps'];
                else if (n.includes('спин')) targetMuscles = ['back', 'biceps'];
                else if (n.includes('ног')) targetMuscles = ['legs', 'shoulders'];
                else if (n.includes('плеч')) targetMuscles = ['shoulders', 'arms'];
                else if (n.includes('рук')) targetMuscles = ['arms', 'shoulders'];
                else targetMuscles = ['chest', 'back'];
              }
              const newBlocks = targetMuscles
                .slice(0, 2)
                .map((m) => {
                  const exs = suggestExercisesForGroup(
                    m,
                    prof.level || level,
                    1,
                    prof.equipment ?? [],
                    prof.weakPoints ?? [],
                    (prof.injuries ?? []).filter((i) => i.exclude).map((i) => i.muscle),
                    prof.avoidAxialLoad ?? false,
                    prof.favoriteExercises ?? [],
                    prof.excludedExercises ?? [],
                  );
                  const ex = exs[0];
                  if (!ex) return null;
                  const tmpl = muscleAwareSets(m, prof.level || level);
                  const wgt = (prof.workMax ?? {})[m] ?? (prof.workMax ?? {})[m.toLowerCase()] ?? 40;
                  const sets = makeSetsFromTemplate(tmpl as any, wgt);
                  return {
                    id: newId('blk'),
                    type: (ex.type === 'compound' ? 'compound' : 'accessory') as 'compound' | 'accessory',
                    exerciseName: ex.name,
                    muscle: m,
                    role: (ex.type === 'compound' ? 'primary' : 'accessory') as 'primary' | 'accessory',
                    sets: sets.length ? sets : [{ reps: 10, rir: 2 }],
                  };
                })
                .filter(Boolean) as UserBlock[];
              return newBlocks.length ? { ...s, blocks: newBlocks } : s;
            }),
          }));
          setWeeks(updated);
        };
        return (
          <div
            style={{
              ...CARD,
              padding: 10,
              borderLeft: '3px solid #00e68a',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent, #00e68a)' }}>
              ⚡ Пустые тренировки — 1 клик до качества
            </span>
            <span style={{ fontSize: 10, color: DIM, flex: '1 1 200px' }}>
              Добавит по 2 базовых упражнения в каждый пустой день (по фокусу, с учётом уровня/оборудования/весов)
            </span>
            <button
              className="editor-fill-empty"
              style={{ ...BTN, padding: '6px 14px', fontSize: 11, minHeight: 36, marginLeft: 'auto' }}
              onClick={fillEmpty}
            >
              ⚡ Заполнить пустые
            </button>
          </div>
        );
      })()}
      {body.weeks.map((w, wi) => {
        const isOpen = showAllWeeks || expandedWeekIdx === wi;
        return (
          <div
            className={`editor-week-card${isOpen ? ' is-open' : ''}`}
            key={wi}
            ref={(el) => {
              weekCardRefs.current[wi] = el;
            }}
            onDragOver={(e) => {
              const types = Array.from(e.dataTransfer?.types ?? []);
              if (types.includes('application/x-block-index')) return;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => {
              const types = Array.from(e.dataTransfer?.types ?? []);
              // Перетаскивание блока упражнения не должно переставлять недели.
              if (types.includes('application/x-block-index')) return;
              e.preventDefault();
              const from = weekDragRef.current;
              weekDragRef.current = null;
              if (from != null) moveWeek(from, wi);
            }}
            style={{
              ...CARD,
              padding: 0,
              overflow: 'hidden',
              borderLeft: `4px solid ${{ accumulation: '#22c55e', intensification: '#f59e0b', deload: '#ef4444', peaking: '#a78bfa' }[w.phase] ?? '#22c55e'}`,
              background: 'var(--surface-1, #12161d)',
              outline: weekTouch.overIdx === wi ? '2px solid var(--accent, #00e68a)' : undefined,
              outlineOffset: weekTouch.overIdx === wi ? -2 : undefined,
            }}
          >
            {/* Header row — заголовок недели */}
            <div
              className="editor-week-head"
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
                padding: '10px 10px 8px',
                borderBottom: isOpen ? '1px solid rgba(255,255,255,0.06)' : 'none',
              }}
            >
              {/* APK/a11y: тач-цель ≥44px + клавиатура — иначе ручка недоступна без мыши. */}
              <span
                role="button"
                tabIndex={0}
                aria-label={`Перетащить неделю ${w.week}`}
                title="Перетащите или ↑/↓ — изменить порядок недель"
                draggable
                onDragStart={(e) => {
                  weekDragRef.current = wi;
                  if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('application/x-week-index', String(wi));
                    e.dataTransfer.setData('text/plain', String(wi));
                  }
                }}
                onDragEnd={() => {
                  weekDragRef.current = null;
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    const to = wi + (event.key === 'ArrowUp' ? -1 : 1);
                    if (to >= 0 && to < body.weeks.length) moveWeekByKey(wi, to);
                  } else if (event.key === 'Home') {
                    event.preventDefault();
                    if (wi !== 0) moveWeekByKey(wi, 0);
                  } else if (event.key === 'End') {
                    event.preventDefault();
                    if (wi !== body.weeks.length - 1) moveWeekByKey(wi, body.weeks.length - 1);
                  }
                }}
                data-week-drag-index={wi}
                onTouchStart={weekTouch.handlers.onTouchStart(wi)}
                onTouchMove={weekTouch.handlers.onTouchMove}
                onTouchEnd={weekTouch.handlers.onTouchEnd}
                onTouchCancel={weekTouch.handlers.onTouchCancel}
                style={{
                  cursor: 'grab',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.35)',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  padding: '4px',
                  touchAction: 'none',
                  minWidth: 44,
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ☰
              </span>
              <button
                className="editor-week-toggle"
                type="button"
                aria-expanded={isOpen}
                aria-label={`${isOpen ? 'Свернуть' : 'Открыть'} неделю ${w.week}`}
                onClick={() => {
                  if (showAllWeeks) {
                    setShowAllWeeks(false);
                    setExpandedWeekIdx(wi);
                  } else setExpandedWeekIdx(expandedWeekIdx === wi ? -1 : wi);
                }}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  width: 44,
                  height: 44,
                  flexShrink: 0,
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: isOpen ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                  color: isOpen ? '#00e68a' : 'rgba(255,255,255,0.65)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                }}
              >
                {isOpen ? '▼' : '▶'}
              </button>
              {(() => {
                const pc = {
                  accumulation: '#22c55e',
                  intensification: '#f59e0b',
                  deload: '#ef4444',
                  peaking: '#a78bfa',
                }[w.phase];
                const prog = wi > 0 ? Math.round((1.025 ** wi - 1) * 100) : 0;
                const totalExercises = w.sessions.reduce(
                  (s, ses) => s + ses.blocks.filter((block) => block.exerciseName).length,
                  0,
                );
                const totalSets = w.sessions.reduce(
                  (s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0),
                  0,
                );
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                    <div style={{ width: 3, height: 22, borderRadius: 2, background: pc, flexShrink: 0 }} />
                    <span
                      style={{ fontSize: 13, fontWeight: 850, color: 'var(--text, #f8fafc)', letterSpacing: -0.15 }}
                    >
                      Неделя {w.week}
                    </span>
                    {prog > 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: '#22c55e',
                          background: 'rgba(34,197,94,0.14)',
                          border: '1px solid rgba(34,197,94,0.24)',
                          borderRadius: 6,
                          padding: '1px 6px',
                        }}
                      >
                        +{prog}%
                      </span>
                    )}
                    <span
                      className="editor-week-summary"
                      style={{ fontSize: 11, color: 'var(--text-muted, rgba(248,250,252,0.58))', fontWeight: 500 }}
                    >
                      {w.sessions.length} дн. · {totalExercises} упр. · {totalSets} подх.
                    </span>
                    {w.deload && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: 'var(--danger, #ef4444)',
                          background: 'rgba(239,68,68,0.12)',
                          border: '1px solid rgba(239,68,68,0.28)',
                          borderRadius: 6,
                          padding: '1px 6px',
                        }}
                      >
                        deload
                      </span>
                    )}
                  </div>
                );
              })()}
              <span className="editor-week-actions" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <button
                  aria-label={`Копировать неделю ${w.week}`}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                  onClick={() => cloneWeek(wi)}
                  title="Клонировать — +2.5% к весу"
                >
                  ⧉
                </button>
                <button
                  aria-label={`Заметка недели ${w.week}`}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: noteWeekIdx === wi ? '1px solid rgba(0,230,138,0.35)' : '1px solid rgba(255,255,255,0.08)',
                    background: noteWeekIdx === wi ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                    color: noteWeekIdx === wi ? '#00e68a' : 'rgba(255,255,255,0.65)',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                  onClick={() => setNoteWeekIdx(noteWeekIdx === wi ? null : wi)}
                  title="Заметка"
                >
                  💬
                </button>
                <button
                  aria-label={`Удалить неделю ${w.week}`}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid rgba(239,68,68,0.18)',
                    background: 'rgba(239,68,68,0.08)',
                    color: 'var(--danger, #ef4444)',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                  onClick={() => removeWeek(wi)}
                >
                  ✕
                </button>
              </span>
            </div>
            {/* Meta row — фаза / RIR / deload / кол-во тренировок / объём */}
            <div
              className="editor-week-meta"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 10px',
                flexWrap: 'wrap',
                background: 'rgba(0,0,0,0.16)',
                borderBottom: '1px solid rgba(255,255,255,0.04)',
              }}
            >
              <PhasePicker
                value={w.phase}
                options={[
                  { id: 'accumulation', label: 'Накопление' },
                  { id: 'intensification', label: 'Интенсификация' },
                  { id: 'deload', label: 'Разгрузка' },
                  { id: 'peaking', label: 'Пик' },
                ]}
                onChange={(v) => updateWeek(wi, { phase: v as UserWeek['phase'] })}
                ariaLabel={`Фаза недели ${w.week}`}
              />
              {(() => {
                const phaseRir: Record<string, string> = {
                  accumulation: '3→1',
                  intensification: '2→0',
                  deload: '4',
                  peaking: '1→0',
                };
                const avgRir = w.sessions.reduce(
                  (s, ses) =>
                    s + ses.blocks.reduce((b, blk) => b + blk.sets.reduce((st, set) => st + (set.rir ?? 2), 0), 0),
                  0,
                );
                const totalSets = w.sessions.reduce(
                  (s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0),
                  0,
                );
                const actual = totalSets > 0 ? Math.round((avgRir / totalSets) * 10) / 10 : null;
                const targetLo = { accumulation: 3, intensification: 2, deload: 4, peaking: 1 }[w.phase] ?? 2;
                const ok = actual !== null && actual >= targetLo - 1 && actual <= targetLo + 1;
                return (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: ok ? '#22c55e' : '#f59e0b',
                      background: ok ? 'rgba(34,197,94,0.10)' : 'rgba(245,158,11,0.10)',
                      border: `1px solid ${ok ? 'rgba(34,197,94,0.20)' : 'rgba(245,158,11,0.20)'}`,
                      borderRadius: 8,
                      padding: '3px 7px',
                    }}
                  >
                    🎯 RIR {phaseRir[w.phase] ?? '—'}
                    {actual !== null && (
                      <span style={{ color: ok ? '#86efac' : '#fcd34d', fontWeight: 500 }}> · {actual}</span>
                    )}
                  </span>
                );
              })()}
              <EditorToggle
                checked={!!w.deload}
                onChange={(next) => updateWeek(wi, { deload: next })}
                label="deload"
                ariaLabel={`Deload недели ${w.week}`}
                danger
              />
              <label
                style={{
                  fontSize: 11,
                  color: 'var(--text-muted, rgba(248,250,252,0.58))',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 8,
                  padding: '3px 8px',
                }}
              >
                Тренировок
                <EditorPopupNumber
                  value={w.sessions.length}
                  min={1}
                  max={7}
                  onChange={(v) => resizeWeek(wi, v)}
                  ariaLabel={`Количество тренировок в неделе ${w.week}`}
                  title="Тренировок в неделе"
                  format={(v) => `${v}`}
                />
              </label>
              <button
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: volWeekIdx === wi ? '1px solid rgba(0,230,138,0.32)' : '1px solid rgba(255,255,255,0.08)',
                  background: volWeekIdx === wi ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                  color: volWeekIdx === wi ? '#00e68a' : 'rgba(255,255,255,0.65)',
                  cursor: 'pointer',
                  marginLeft: 'auto',
                }}
                onClick={() => {
                  setShowAllWeeks(false);
                  setExpandedWeekIdx(wi);
                  setVolWeekIdx(volWeekIdx === wi ? null : wi);
                }}
              >
                {volWeekIdx === wi ? 'Скрыть объём' : '📊 Объём'}
              </button>
            </div>
            {/* Actions row — перемещение недели */}
            <div
              className="editor-week-move"
              style={{
                display: 'flex',
                gap: 4,
                padding: '6px 10px',
                alignItems: 'center',
                background: 'rgba(255,255,255,0.01)',
              }}
            >
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', fontWeight: 600 }}>Порядок:</span>
              {wi > 0 ? (
                <button
                  aria-label={`Переместить неделю ${w.week} выше`}
                  style={{
                    fontSize: 11,
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid rgba(167,139,250,0.22)',
                    background: 'rgba(167,139,250,0.08)',
                    color: 'var(--accent-purple, #a78bfa)',
                    cursor: 'pointer',
                  }}
                  onClick={() => swapWeek(wi, wi - 1)}
                >
                  ▲ выше
                </button>
              ) : (
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.22)' }}>— начало</span>
              )}
              {wi < body.weeks.length - 1 ? (
                <button
                  aria-label={`Переместить неделю ${w.week} ниже`}
                  style={{
                    fontSize: 11,
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid rgba(167,139,250,0.22)',
                    background: 'rgba(167,139,250,0.08)',
                    color: 'var(--accent-purple, #a78bfa)',
                    cursor: 'pointer',
                  }}
                  onClick={() => swapWeek(wi, wi + 1)}
                >
                  ▼ ниже
                </button>
              ) : (
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.22)' }}>— конец</span>
              )}
              <span style={{ marginLeft: 'auto', fontSize: 10, color: 'rgba(255,255,255,0.30)' }}>
                перетащите ☰ для порядка · клик ▼/▶ для деталей
              </span>
            </div>
            {noteWeekIdx === wi && (
              <div style={{ marginBottom: 8 }}>
                <textarea
                  value={w.note ?? ''}
                  onChange={(e) => updateWeek(wi, { note: e.target.value })}
                  placeholder="Заметка к неделе (для тренера) — попадёт в экспорт и PDF"
                  rows={2}
                  style={{
                    width: '100%',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: `1px solid ${ACCENT_LINE}`,
                    borderRadius: 8,
                    padding: '8px 10px',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 11,
                    resize: 'vertical',
                    minHeight: 44,
                  }}
                />
              </div>
            )}
            {isOpen && volWeekIdx === wi && (
              <div style={{ marginBottom: 8 }}>
                {volMetrics ? (
                  <VolumeBudgetCard metrics={volMetrics} />
                ) : (
                  <div
                    style={{
                      fontSize: 11,
                      color: DIM,
                      padding: 8,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      borderRadius: 8,
                    }}
                  >
                    Недостаточно данных — добавьте хотя бы одну сессию с упражнениями, чтобы увидеть бюджет объёма.
                  </div>
                )}
              </div>
            )}
            {isOpen && (
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>
                  {boardMode ? '🗂 Доска — дни рядом, скролль вбок' : 'Шаг 2: тренировочные дни этой недели'}
                </div>
                <SessionList
                  sessions={w.sessions}
                  phase={w.phase}
                  boardMode={boardMode}
                  level={level}
                  allowMevCalibration={allowMevCalibration}
                  calVersion={calVersion}
                  weekTargets={weekTargetsByWeek[wi]}
                  onCopyToWeek={sessionHandlersFor(wi).onCopyToWeek}
                  onExpandedChangeKey={reportDayExpanded}
                  onChange={sessionHandlersFor(wi).onChange}
                  uiCacheRef={weekUiCacheRef}
                  uiKey={String(w.week)}
                  jumpRequest={expandedWeekIdx === wi ? jumpRequest : null}
                  onJumpHandled={handleJumpHandled}
                />
              </div>
            )}
          </div>
        );
      })}
      {/* P0-1: Ротация — упражнения старше 4 недель */}
      {body.weeks.length >= 4 &&
        (() => {
          // Считаем РАЗНЫЕ недели, а не вхождения: упражнение 2×/нед не должно
          // выглядеть «4 недели в плане» уже через две недели.
          const exAge: Record<string, { weeks: Set<number>; muscle: string }> = {};
          for (const w of body.weeks) {
            for (const s of w.sessions) {
              for (const b of s.blocks) {
                if (!b.exerciseName) continue;
                const key = b.exerciseName;
                if (!exAge[key]) exAge[key] = { weeks: new Set<number>(), muscle: b.muscle };
                exAge[key].weeks.add(w.week);
              }
            }
          }
          const stale = Object.entries(exAge)
            .map(([name, v]) => ({ name, weeks: v.weeks.size, muscle: v.muscle }))
            .filter((v) => v.weeks >= 4)
            .slice(0, 5);
          if (stale.length === 0) return null;
          return (
            <div style={{ ...CARD, padding: 10, borderLeft: '2px solid #f59e0b' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 6 }}>
                🔄 Ротация — упражнения старше 4 недель
              </div>
              {stale.map(({ name, weeks: age, muscle }) => {
                // Ротация ≠ травма: нужны соседние движения того же класса, а не «щадящие».
                const subs = findRotationAlternatives(name, 2);
                return (
                  <div
                    key={name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '3px 0',
                      fontSize: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ color: DIM_STRONG, fontWeight: 700 }}>{name}</span>
                    <span style={{ color: 'var(--warning, #f59e0b)', fontSize: 11 }}>{age} нед</span>
                    {subs.length > 0 ? (
                      subs.map((sub, si) => (
                        <button
                          key={si}
                          onClick={() => {
                            const newWeeks = body.weeks.map((w) => ({
                              ...w,
                              sessions: w.sessions.map((s) => ({
                                ...s,
                                blocks: s.blocks.map((b) =>
                                  b.exerciseName === name
                                    ? { ...b, exerciseName: sub.exercise.name, muscle: sub.exercise.group || b.muscle }
                                    : b,
                                ),
                              })),
                            }));
                            setWeeks(newWeeks);
                          }}
                          title={sub.reason + ' · confidence: ' + sub.confidence}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 10,
                            cursor: 'pointer',
                            background: 'rgba(245,158,11,0.10)',
                            border: '1px solid rgba(245,158,11,0.25)',
                            color: 'var(--warning, #f59e0b)',
                            fontWeight: 700,
                            minHeight: 44,
                          }}
                        >
                          → {sub.exercise.name}
                        </button>
                      ))
                    ) : (
                      <span style={{ color: DIM, fontSize: 11 }}>нет замен</span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
        <button
          className="editor-add-week editor-action-card"
          style={{
            ...CARD_ACTION,
            borderColor: 'rgba(96,165,250,0.30)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            ...(body.weeks.length >= MAX_WEEKS_PER_PROGRAM ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
          }}
          onClick={addWeek}
          disabled={body.weeks.length >= MAX_WEEKS_PER_PROGRAM}
          title={
            body.weeks.length >= MAX_WEEKS_PER_PROGRAM
              ? `Максимум ${MAX_WEEKS_PER_PROGRAM} недель — больше валидатор не сохранит`
              : 'Добавить пустую неделю'
          }
        >
          <span style={{ fontSize: 18, color: '#60a5fa' }}>＋</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa' }}>Пустая неделя</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
              accumulation · 1 клик
            </span>
          </div>
        </button>
        <button
          className="editor-action-card"
          style={{
            ...CARD_ACTION,
            borderColor: 'rgba(0,230,138,0.28)',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            ...(body.weeks.length >= MAX_WEEKS_PER_PROGRAM ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
          }}
          onClick={() => cloneWeek(body.weeks.length - 1)}
          disabled={body.weeks.length === 0 || body.weeks.length >= MAX_WEEKS_PER_PROGRAM}
          title={
            body.weeks.length === 0
              ? 'Сначала добавьте неделю'
              : body.weeks.length >= MAX_WEEKS_PER_PROGRAM
                ? `Максимум ${MAX_WEEKS_PER_PROGRAM} недель — больше валидатор не сохранит`
                : 'Копия последней недели с прогрессией +2.5%'
          }
        >
          <span style={{ fontSize: 18, color: 'var(--accent, #00e68a)' }}>⧉</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>Копия +2.5%</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
              прогрессия веса · умно
            </span>
          </div>
        </button>
      </div>
      <MethodHint
        icon="📈"
        title="Прогрессия без калькулятора"
        text="Копия +2.5% — double progression: вес растёт каждую неделю, на 4-й — делод −30%. Так без плато, использует интеллектуальный движок."
        color="#60a5fa"
      />
    </div>
  );
};

const SessionListInner: React.FC<{
  sessions: UserSession[];
  phase?: UserWeek['phase'];
  boardMode?: boolean;
  level?: string;
  /** Применять ли MEV-калибровку (BB/hybrid — да; ARM/COMBAT — популяционные ориентиры). */
  allowMevCalibration?: boolean;
  /** Версия MEV-калибровки: меняется после калибровки/сброса — React.memo перерисовывает список. */
  calVersion?: number;
  /** Другие недели программы для «копировать день в неделю» (текущая исключена). */
  weekTargets?: Array<{ index: number; label: string; disabled?: boolean }>;
  onCopyToWeek?: (si: number, targetWeekIdx: number) => void;
  /** Прокидывает наверх «открыто упражнение» — Delete принадлежит только блоку (legacy boolean). */
  onBlockExpandChange?: (expanded: boolean) => void;
  /** Keyed-режим: `(uiKey дня, open)` — закрытие дня B не сбрасывает раскрытие дня A. */
  onExpandedChangeKey?: (key: string, open: boolean) => void;
  onChange: (s: UserSession[]) => void;
  /** Кэш UI-контекста BlockList (по неделе/дню) — ссылка стабильна. */
  uiCacheRef?: React.MutableRefObject<Map<string, BlockListUiState>>;
  /** Префикс ключа недели (номер недели); ключ блока = `${uiKey}:${session.id}`. */
  uiKey?: string;
  /** Запрос перехода из поиска по неделям (только для текущей недели). */
  jumpRequest?: WeekExerciseJumpRequest | null;
  onJumpHandled?: () => void;
}> = ({
  sessions,
  phase,
  boardMode,
  level: levelProp,
  allowMevCalibration = true,
  onChange,
  weekTargets,
  onCopyToWeek,
  onBlockExpandChange,
  onExpandedChangeKey,
  uiCacheRef,
  uiKey,
  jumpRequest,
  onJumpHandled,
}) => {
  const { confirm } = useConfirmDialog();
  const [noteOpenIdx, setNoteOpenIdx] = useState<number | null>(null);
  const [copyOpenIdx, setCopyOpenIdx] = useState<number | null>(null);
  const sessionsShapeSig = sessions.map((s) => s.id).join('|');
  React.useEffect(() => {
    // Удаление/перестановка/копия дня сдвигает индексы — закрываем поповеры,
    // иначе заметка/копия открывались бы поверх чужого дня.
    setNoteOpenIdx(null);
    setCopyOpenIdx(null);
  }, [sessionsShapeSig]);
  const onJumpHandledRef = React.useRef(onJumpHandled);
  onJumpHandledRef.current = onJumpHandled;
  const onExpandedChangeKeyRef = React.useRef(onExpandedChangeKey);
  onExpandedChangeKeyRef.current = onExpandedChangeKey;
  const uiKeyRef = React.useRef(uiKey);
  uiKeyRef.current = uiKey;
  React.useEffect(() => {
    if (!jumpRequest) return;
    // Пока запрос в полёте структура могла измениться: дня с таким id уже нет.
    if (!sessions.some((s) => s.id === jumpRequest.sessionId)) {
      const keyed = onExpandedChangeKeyRef.current;
      const weekPrefix = uiKeyRef.current;
      if (keyed && weekPrefix) keyed(`${weekPrefix}:${jumpRequest.sessionId}`, false);
      else onBlockExpandChange?.(false);
      onJumpHandledRef.current?.();
    }
  }, [jumpRequest, sessions, onBlockExpandChange]);
  const atSessionLimit = sessions.length >= MAX_SESSIONS_PER_WEEK;
  const addSession = () => {
    if (atSessionLimit) return;
    onChange([
      ...sessions,
      {
        id: newId('ses'),
        name: 'День ' + (sessions.length + 1),
        dayOfWeek: firstFreeTrainingDay(sessions),
        focus: '',
        blocks: [],
      },
    ]);
  };
  // Быстрый день из шаблона — с готовыми упражнениями из каталога
  const addSessionFromTemplate = (tmpl: (typeof DAY_TEMPLATES)[0]) => {
    if (atSessionLimit) return;
    onChange([
      ...sessions,
      {
        id: newId('ses'),
        name: tmpl.name,
        dayOfWeek: firstFreeTrainingDay(sessions),
        focus: tmpl.focus,
        blocks: tmpl.blocks.map((b) => ({
          id: newId('blk'),
          type: b.type,
          exerciseName: b.exerciseName,
          muscle: b.muscle,
          role: b.type === 'compound' ? 'primary' : 'accessory',
          sets: b.sets.map((s) => ({ ...s })),
        })),
      },
    ]);
  };
  const updateSession = (si: number, patch: Partial<UserSession>) =>
    onChange(sessions.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  // U4/F4: confirm-диалог при удалении сессии — ConfirmDialog
  const removeSession = async (si: number) => {
    const s = sessions[si];
    const ok = await confirm({
      title: `Удалить "${s.name}"?`,
      message: `Будет потеряно ${ruCount(s.blocks.length, RU_EXERCISES)}. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    onChange(sessions.filter((_, i) => i !== si));
  };
  // U12: клонировать сессию
  const cloneSession = (si: number) => {
    if (atSessionLimit) return;
    const src = sessions[si];
    if (!src) return;
    // cloneSessionDeep: новые id блоков + переназначенный supersetWith + все поля сессии.
    onChange([
      ...sessions,
      cloneSessionDeep(src, { dayOfWeek: firstFreeTrainingDay(sessions), name: src.name + ' (копия)' }),
    ]);
  };
  const moveSession = (si: number, dir: -1 | 1) => {
    const j = si + dir;
    if (j < 0 || j >= sessions.length) return;
    const arr = [...sessions];
    const a = sessions[si];
    const b = sessions[j];
    const validDay = (d: number | undefined): d is number =>
      typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6;
    if (validDay(a.dayOfWeek) && validDay(b.dayOfWeek)) {
      // Перенос дня переносит и день недели (иначе подписи «ДЕНЬ 1 · Ср» разъезжаются).
      arr[si] = { ...b, dayOfWeek: a.dayOfWeek };
      arr[j] = { ...a, dayOfWeek: b.dayOfWeek };
    } else {
      arr[si] = b;
      arr[j] = a;
    }
    onChange(arr);
  };
  // Touch-фолбэк: перенос дня на произвольный индекс. День недели закреплён за позицией,
  // как в moveSession(si, ±1), иначе подписи «ДЕНЬ 1 · Ср» разъезжаются.
  const moveSessionTo = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= sessions.length || to >= sessions.length) return;
    const days = sessions.map((s) => s.dayOfWeek);
    const arr = [...sessions];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    const validDay = (d: number | undefined): d is number =>
      typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6;
    onChange(arr.map((s, i) => (validDay(days[i]) ? { ...s, dayOfWeek: days[i] } : s)));
  };
  const sessionCardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const sessionTouch = useTouchReorder(sessionCardRefs, moveSessionTo);
  const moveBlockToSession = (fromSi: number, bi: number, toSi: number) => {
    if (fromSi === toSi || fromSi < 0 || toSi < 0 || fromSi >= sessions.length || toSi >= sessions.length) return;
    const fromBlocks = sessions[fromSi].blocks;
    const block = fromBlocks[bi];
    if (!block) return;
    // Лимит целевого дня: иначе перенос делает программу несохраняемой (DAY_CAP_EXCEEDED).
    if (sessions[toSi].blocks.length >= MAX_BLOCKS_PER_DAY) return;
    // detachSuperset сначала рвёт связку в старом дне (партнёр не должен ссылаться
    // на переехавший блок), затем блок удаляется; instantiatePastedBlock снимает
    // ссылку у самой копии — в новом дне старого партнёра нет.
    const newFrom = detachSuperset(fromBlocks, [block.id]).filter((_, i) => i !== bi);
    const toBlocks = [...sessions[toSi].blocks, instantiatePastedBlock(block)];
    onChange(
      sessions.map((s, idx) =>
        idx === fromSi ? { ...s, blocks: newFrom } : idx === toSi ? { ...s, blocks: toBlocks } : s,
      ),
    );
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: boardMode ? 'row' : 'column',
        gap: 6,
        overflowX: boardMode ? 'auto' : undefined,
        paddingBottom: boardMode ? 4 : undefined,
      }}
    >
      {sessions.length === 0 && (
        <div
          style={{
            padding: 14,
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px dashed rgba(0,230,138,0.35)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            textAlign: 'center',
            minWidth: boardMode ? 260 : undefined,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              margin: '0 auto',
            }}
          >
            🗓
          </div>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            Неделя пуста — 1 клик до старта
          </div>
          <div style={{ fontSize: 10, color: DIM, lineHeight: 1.5 }}>
            Выберите шаблон — интеллект уже учёл слабые группы и оборудование. Фиолетовые — приоритет +10%.
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 8,
              width: '100%',
            }}
          >
            {(() => {
              let weak: string[] = [];
              try {
                weak = (loadTrainingProfile().weakPoints ?? []) as string[];
              } catch {}
              const scored = DAY_TEMPLATES.map((t) => {
                const muscles = t.blocks.map((b) => b.muscle);
                const hit = muscles.filter((m) => weak.includes(m)).length;
                return { t, hit };
              }).sort((a, b) => b.hit - a.hit);
              return scored.map(({ t, hit }) => (
                <button
                  key={t.label}
                  onClick={() => addSessionFromTemplate(t)}
                  className="editor-action-card"
                  style={{
                    ...(hit > 0
                      ? {
                          ...CARD_BTN,
                          border: '1px solid rgba(167,139,250,0.30)',
                          background: 'rgba(167,139,250,0.14)',
                        }
                      : CARD_BTN),
                  }}
                >
                  <span style={{ fontSize: 16 }}>{t.icon}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: hit > 0 ? '#a78bfa' : '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {t.label}
                    {hit > 0 && (
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          color: 'var(--accent-purple, #a78bfa)',
                          background: 'rgba(167,139,250,0.14)',
                          border: '1px solid rgba(167,139,250,0.22)',
                          borderRadius: 6,
                          padding: '1px 5px',
                        }}
                      >
                        слабое
                      </span>
                    )}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                    {t.blocks.length} упр. · готово{hit > 0 ? ' · рекомендовано' : ''}
                  </span>
                </button>
              ));
            })()}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
            <div style={{ flex: 1, height: 1, background: 'var(--surface-subtle, rgba(255,255,255,0.045))' }} />
            <span style={{ fontSize: 10, color: DIM }}>или</span>
            <div style={{ flex: 1, height: 1, background: 'var(--surface-subtle, rgba(255,255,255,0.045))' }} />
          </div>
          <button
            style={{
              ...BTN_GHOST,
              padding: '7px 14px',
              fontSize: 11,
              minHeight: 38,
              borderColor: 'rgba(255,255,255,0.10)',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            }}
            onClick={addSession}
          >
            ＋ Пустой день — настроить вручную
          </button>
        </div>
      )}
      {sessions.map((s, si) => {
        const dow = sessionDayOfWeek(s, si);
        const dc = DAY_COLORS[dow % 7] ?? '#f59e0b';
        return (
          <div
            key={s.id}
            ref={(el) => {
              sessionCardRefs.current[si] = el;
            }}
            className="editor-session-card"
            data-session-id={s.id}
            style={{
              padding: 0,
              overflow: 'hidden',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderLeft: `3px solid ${dc}`,
              boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
              outline: sessionTouch.overIdx === si ? '2px solid var(--accent, #00e68a)' : undefined,
              outlineOffset: sessionTouch.overIdx === si ? -2 : undefined,
              ...(boardMode ? { minWidth: 324, maxWidth: 364, flex: '0 0 324px' } : {}),
            }}
          >
            <div
              className="editor-session-heading"
              style={{
                alignItems: 'center',
                padding: '10px 10px 8px',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                background: dc + '08',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                {!boardMode && (
                  // APK/a11y: тач-цель ≥44px + клавиатура; в boardMode день листается вбок.
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Перетащить день ${si + 1}`}
                    title="Перетащите или ↑/↓ — изменить порядок дней"
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                        event.preventDefault();
                        const to = si + (event.key === 'ArrowUp' ? -1 : 1);
                        if (to >= 0 && to < sessions.length) moveSessionTo(si, to);
                      } else if (event.key === 'Home') {
                        event.preventDefault();
                        if (si !== 0) moveSessionTo(si, 0);
                      } else if (event.key === 'End') {
                        event.preventDefault();
                        if (si !== sessions.length - 1) moveSessionTo(si, sessions.length - 1);
                      }
                    }}
                    onTouchStart={sessionTouch.handlers.onTouchStart(si)}
                    onTouchMove={sessionTouch.handlers.onTouchMove}
                    onTouchEnd={sessionTouch.handlers.onTouchEnd}
                    onTouchCancel={sessionTouch.handlers.onTouchCancel}
                    style={{
                      cursor: 'grab',
                      fontSize: 12,
                      color: 'rgba(255,255,255,0.35)',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      WebkitTouchCallout: 'none',
                      padding: '4px',
                      touchAction: 'none',
                      minWidth: 44,
                      minHeight: 44,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    ☰
                  </span>
                )}
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 9,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 850,
                    background: dc + '22',
                    color: dc,
                    border: '1px solid ' + dc + '55',
                  }}
                >
                  {TRAINING_DAY_NAMES[dow]}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    className="editor-kicker"
                    style={{ fontSize: 9, letterSpacing: 0.35, color: dc, fontWeight: 800 }}
                  >
                    ДЕНЬ {si + 1} · {TRAINING_DAY_NAMES[dow]}
                  </div>
                  <div
                    className="editor-session-day"
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {s.name || 'Без названия'}{' '}
                    <span style={{ fontWeight: 400, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
                      · {s.blocks.length} упр.
                    </span>
                  </div>
                </div>
              </div>
              <div
                className="editor-session-actions"
                style={{
                  display: 'flex',
                  gap: 3,
                  marginLeft: 8,
                  flexShrink: 0,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  aria-label={`Вверх тренировка ${si + 1}`}
                  disabled={si === 0}
                  onClick={() => moveSession(si, -1)}
                  title="Вверх"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: si === 0 ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.70)',
                    cursor: si === 0 ? 'not-allowed' : 'pointer',
                    fontSize: 10,
                  }}
                >
                  ▲
                </button>
                <button
                  aria-label={`Вниз тренировка ${si + 1}`}
                  disabled={si === sessions.length - 1}
                  onClick={() => moveSession(si, 1)}
                  title="Вниз"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: si === sessions.length - 1 ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.70)',
                    cursor: si === sessions.length - 1 ? 'not-allowed' : 'pointer',
                    fontSize: 10,
                  }}
                >
                  ▼
                </button>
                <button
                  aria-label={`Заметка, разминка и заминка тренировки ${si + 1}`}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: noteOpenIdx === si ? '1px solid rgba(0,230,138,0.35)' : '1px solid rgba(255,255,255,0.08)',
                    background: noteOpenIdx === si ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                    color: noteOpenIdx === si ? '#00e68a' : 'rgba(255,255,255,0.60)',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                  onClick={() => setNoteOpenIdx(noteOpenIdx === si ? null : si)}
                  title="Заметка, разминка и заминка"
                >
                  💬
                </button>
                <button
                  aria-label={`Клонировать тренировку ${si + 1}`}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                  onClick={() => cloneSession(si)}
                  disabled={atSessionLimit}
                  title={atSessionLimit ? `Лимит ${MAX_SESSIONS_PER_WEEK} дней` : 'Клонировать'}
                >
                  ⧉
                </button>
                <button
                  aria-label={`Копировать тренировку ${si + 1} в другую неделю`}
                  aria-expanded={copyOpenIdx === si}
                  disabled={!weekTargets || weekTargets.length === 0}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: copyOpenIdx === si ? '1px solid rgba(96,165,250,0.45)' : '1px solid rgba(255,255,255,0.08)',
                    background: copyOpenIdx === si ? 'rgba(96,165,250,0.16)' : 'rgba(255,255,255,0.04)',
                    color:
                      !weekTargets || weekTargets.length === 0
                        ? 'rgba(255,255,255,0.25)'
                        : copyOpenIdx === si
                          ? '#60a5fa'
                          : 'rgba(255,255,255,0.60)',
                    cursor: !weekTargets || weekTargets.length === 0 ? 'not-allowed' : 'pointer',
                    fontSize: 11,
                  }}
                  onClick={() => setCopyOpenIdx(copyOpenIdx === si ? null : si)}
                  title="Копировать в неделю"
                >
                  ⇥
                </button>
                <button
                  aria-label={`Удалить тренировку ${si + 1}`}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    borderRadius: 8,
                    border: '1px solid rgba(239,68,68,0.20)',
                    background: 'rgba(239,68,68,0.08)',
                    color: 'var(--danger, #ef4444)',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                  onClick={() => removeSession(si)}
                >
                  ✕
                </button>
              </div>
            </div>
            {copyOpenIdx === si && (
              <div
                data-testid={`copy-week-picker-${si}`}
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                  background: 'rgba(96,165,250,0.06)',
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                  Копировать в:
                </span>
                {(weekTargets ?? []).map((target) => (
                  <button
                    key={target.index}
                    className="editor-copy-week-btn"
                    disabled={target.disabled}
                    aria-label={`Копировать тренировку ${si + 1} в неделю ${target.label}`}
                    title={target.disabled ? 'В этой неделе уже 7 дней' : `Копия дня в неделю ${target.label}`}
                    onClick={() => {
                      onCopyToWeek?.(si, target.index);
                      setCopyOpenIdx(null);
                    }}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '4px 10px',
                      minHeight: 32,
                      borderRadius: 8,
                      border: target.disabled ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(96,165,250,0.35)',
                      background: target.disabled ? 'rgba(255,255,255,0.03)' : 'rgba(96,165,250,0.14)',
                      color: target.disabled ? 'rgba(255,255,255,0.28)' : '#60a5fa',
                      cursor: target.disabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {target.label}
                  </button>
                ))}
                {(weekTargets ?? []).length === 0 && (
                  <span style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
                    других недель нет — добавьте неделю
                  </span>
                )}
                {(weekTargets ?? []).length > 0 && (weekTargets ?? []).every((target) => target.disabled) && (
                  <span style={{ fontSize: 10, color: 'var(--warning, #f59e0b)' }}>все недели заполнены (7 дней)</span>
                )}
              </div>
            )}
            <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="editor-session-fields" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input
                  style={{
                    ...IN,
                    padding: '7px 10px',
                    fontSize: 11,
                    flex: '1 1 120px',
                    minHeight: 38,
                    background: 'rgba(0,0,0,0.22)',
                    borderColor: 'rgba(255,255,255,0.08)',
                  }}
                  value={s.name}
                  onChange={(e) => updateSession(si, { name: e.target.value })}
                  placeholder="Название дня (например: Грудь / Трицепс)"
                  aria-label={`Название тренировки ${si + 1}`}
                />
                <DayOfWeekPicker
                  value={dow}
                  occupied={sessions.flatMap((other, oi) => (oi === si ? [] : [sessionDayOfWeek(other, oi)]))}
                  onChange={(d) =>
                    updateSession(si, { dayOfWeek: normalizeProgramDayOfWeek(d, trainingDayForIndex(si)) })
                  }
                  ariaLabel={`День недели тренировки ${si + 1}`}
                />
                <input
                  style={{
                    ...IN,
                    padding: '7px 10px',
                    fontSize: 11,
                    flex: '1 1 120px',
                    minHeight: 38,
                    background: 'rgba(0,0,0,0.22)',
                    borderColor: 'rgba(255,255,255,0.08)',
                  }}
                  value={s.focus}
                  onChange={(e) => updateSession(si, { focus: e.target.value })}
                  placeholder="Фокус: грудь / трицепс"
                  aria-label={`Фокус тренировки ${si + 1}`}
                />
              </div>
              {noteOpenIdx === si && (
                <>
                  <textarea
                    value={s.note ?? ''}
                    onChange={(e) => updateSession(si, { note: e.target.value })}
                    placeholder="Заметка к тренировке — попадёт в экспорт и PDF"
                    rows={2}
                    style={{
                      width: '100%',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: `1px solid ${ACCENT_LINE}`,
                      borderRadius: 8,
                      padding: '8px 10px',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 11,
                      resize: 'vertical',
                      minHeight: 44,
                    }}
                  />
                  <input
                    value={s.warmup ?? ''}
                    onChange={(e) => updateSession(si, { warmup: e.target.value })}
                    placeholder="🔥 Разминка: 10 мин дорожка, суставная"
                    aria-label={`Разминка тренировки ${si + 1}`}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      fontSize: 11,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: `1px solid ${ACCENT_LINE}`,
                      borderRadius: 8,
                      padding: '8px 10px',
                      color: 'var(--text, #f8fafc)',
                    }}
                  />
                  <input
                    value={s.cooldown ?? ''}
                    onChange={(e) => updateSession(si, { cooldown: e.target.value })}
                    placeholder="🧊 Заминка: 5 мин / растяжка"
                    aria-label={`Заминка тренировки ${si + 1}`}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      fontSize: 11,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: `1px solid ${ACCENT_LINE}`,
                      borderRadius: 8,
                      padding: '8px 10px',
                      color: 'var(--text, #f8fafc)',
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <NumericDraftInput
                      value={s.estimatedMin}
                      min={1}
                      max={480}
                      integer
                      live
                      emptyTo="undefined"
                      onCommit={(v) => updateSession(si, { estimatedMin: v })}
                      placeholder="60"
                      ariaLabel={`Длительность тренировки ${si + 1} в минутах`}
                      inputMode="numeric"
                      style={{
                        width: 90,
                        minHeight: 44,
                        fontSize: 11,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: `1px solid ${ACCENT_LINE}`,
                        borderRadius: 8,
                        padding: '8px 10px',
                        color: 'var(--text, #f8fafc)',
                      }}
                    />
                    <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>⏱ мин</span>
                  </div>
                  {/* DUP/PRO: переопределение фазы и характера сессии (экспорт/CSV/DUP читают эти поля). */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <EditorPopupSelect
                      value={s.phaseOverride ?? ''}
                      options={[
                        { id: '', label: 'Фаза: как в неделе' },
                        { id: 'accumulation', label: 'Накопление' },
                        { id: 'intensification', label: 'Интенсификация' },
                        { id: 'deload', label: 'Делод' },
                        { id: 'peaking', label: 'Пик' },
                      ]}
                      onChange={(v) =>
                        updateSession(si, {
                          phaseOverride: v
                            ? (v as 'accumulation' | 'intensification' | 'deload' | 'peaking')
                            : undefined,
                        })
                      }
                      title="Фаза сессии (override)"
                      ariaLabel={`Фаза сессии ${si + 1}`}
                    />
                    <EditorPopupSelect
                      value={s.character ?? ''}
                      options={[
                        { id: '', label: 'Характер: авто' },
                        { id: 'тяж', label: 'Тяжёлый' },
                        { id: 'памп', label: 'Памп' },
                        { id: 'лёг', label: 'Лёгкий' },
                      ]}
                      onChange={(v) => updateSession(si, { character: v ? (v as 'тяж' | 'памп' | 'лёг') : null })}
                      title="Характер сессии (DUP)"
                      ariaLabel={`Характер сессии ${si + 1}`}
                    />
                  </div>
                </>
              )}
              {/* PRO: VolumeMiniBar — показываем только проблемные (cur < MEV синий / >=MAV жёлтый/красный), иначе скрываем шум */}
              {s.blocks.length > 0 &&
                (() => {
                  const effLevel =
                    levelProp ||
                    (() => {
                      try {
                        return loadTrainingProfile().level;
                      } catch {
                        return 'intermediate';
                      }
                    })();
                  const byMuscle: Record<string, number> = {};
                  for (const b of s.blocks) {
                    const mu = (b.muscle || '').toLowerCase();
                    if (!mu) continue;
                    byMuscle[mu] = (byMuscle[mu] || 0) + (b.sets?.length || 0);
                  }
                  const entries = Object.entries(byMuscle)
                    .filter(([mu, cur]) => {
                      const lm = allowMevCalibration
                        ? manualLandmarksFor(effLevel, mu)
                        : getVolumeLandmarks(effLevel, mu);
                      if (!lm) return false;
                      return cur < lm.mev || cur >= lm.mav;
                    })
                    .slice(0, 4);
                  if (entries.length === 0) return null;
                  return (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'rgba(0,0,0,0.18)',
                        border: '1px solid rgba(255,255,255,0.05)',
                      }}
                    >
                      {entries.map(([mu, cur]) => {
                        const lm = allowMevCalibration
                          ? manualLandmarksFor(effLevel, mu)
                          : getVolumeLandmarks(effLevel, mu);
                        if (!lm) return null;
                        const isOver = cur > lm.mrv;
                        return (
                          <div
                            key={mu}
                            style={
                              isOver ? { borderLeft: '3px solid #ef4444', paddingLeft: 4, borderRadius: 4 } : undefined
                            }
                          >
                            <VolumeMiniBar cur={cur} mrv={lm.mrv} mev={lm.mev} label={GROUP_RU[mu] ?? mu} compact />
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              <BlockList
                blocks={s.blocks}
                phase={phase}
                sessionFocus={s.focus}
                sessionName={s.name}
                otherSessions={sessions
                  .map((os, oi) => ({ idx: oi, name: os.name || `День ${oi + 1}` }))
                  .filter((_, oi) => oi !== si)}
                onMoveBlock={(bi, targetSi) => moveBlockToSession(si, bi, targetSi)}
                onExpandedChange={onBlockExpandChange}
                onExpandedChangeKey={onExpandedChangeKey}
                onChange={(blocks) => updateSession(si, { blocks })}
                uiCacheRef={uiCacheRef}
                uiKey={uiKey != null ? `${uiKey}:${s.id}` : undefined}
                jumpRequest={jumpRequest && jumpRequest.sessionId === s.id ? jumpRequest : null}
                onJumpHandled={onJumpHandled}
              />
            </div>
          </div>
        );
      })}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
        <button
          className="editor-add-session editor-action-card"
          style={{
            ...CARD_ACTION,
            width: '100%',
            borderColor: 'rgba(0,230,138,0.25)',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            ...(atSessionLimit ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
          }}
          onClick={addSession}
          disabled={atSessionLimit}
          title={
            atSessionLimit
              ? `В неделе уже ${MAX_SESSIONS_PER_WEEK} дней — больше валидатор не сохранит`
              : 'Добавить пустой тренировочный день'
          }
        >
          <span style={{ fontSize: 18 }}>＋</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
              Добавить тренировочный день
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
              пустой день — назначьте Пн–Вс и фокус
            </span>
          </div>
        </button>
        {atSessionLimit && (
          <div role="status" style={{ fontSize: 10, color: 'var(--warning, #f59e0b)', fontWeight: 700 }}>
            ⚠ Лимит {MAX_SESSIONS_PER_WEEK} дней в неделе: 8-й день сделает программу несохраняемой
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 10, color: DIM, fontWeight: 700 }}>или шаблоном:</span>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>1 клик — готовый день</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 8 }}>
          {DAY_TEMPLATES.map((t) => (
            <button
              key={t.label}
              onClick={() => addSessionFromTemplate(t)}
              title={
                atSessionLimit
                  ? `Лимит ${MAX_SESSIONS_PER_WEEK} дней в неделе`
                  : `Добавить день «${t.name}» с упражнениями из каталога`
              }
              className="editor-action-card"
              style={{ ...CARD_BTN, ...(atSessionLimit ? { opacity: 0.45, cursor: 'not-allowed' } : {}) }}
              disabled={atSessionLimit}
            >
              <span style={{ fontSize: 16 }}>{t.icon}</span>
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{t.label}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                {t.blocks.length} упр. · готово
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Мемоизирован: на 52-недельной программе правка заметки/поля недели не должна
 *  перерисовывать сотни инпутов открытого дня (sessions-ссылка у неизменённого дня та же). */
const SessionList = React.memo(SessionListInner);

const BlockList: React.FC<{
  blocks: UserBlock[];
  phase?: UserWeek['phase'];
  sessionFocus?: string;
  sessionName?: string;
  otherSessions?: Array<{ idx: number; name: string }>;
  onMoveBlock?: (bi: number, targetSi: number) => void;
  /** Сообщает наверх, что открыт/закрыт блок: только один Delete-обработчик активен (legacy). */
  onExpandedChange?: (expanded: boolean) => void;
  /** Keyed-режим: `(uiKey дня, open)` — каждый день управляет только своим ключом. */
  onExpandedChangeKey?: (key: string, open: boolean) => void;
  onChange: (b: UserBlock[]) => void;
  /** Кэш UI-контекста дня (по неделе/дню) — ссылка стабильна. */
  uiCacheRef?: React.MutableRefObject<Map<string, BlockListUiState>>;
  /** Ключ `${week.week}:${session.id}` для сохранения/восстановления контекста. */
  uiKey?: string;
  /** Запрос перехода к блоку из поиска по неделям. */
  jumpRequest?: WeekExerciseJumpRequest | null;
  onJumpHandled?: () => void;
}> = ({
  blocks,
  phase,
  sessionFocus,
  sessionName,
  otherSessions,
  onMoveBlock,
  onExpandedChange,
  onExpandedChangeKey,
  onChange,
  uiCacheRef,
  uiKey,
  jumpRequest,
  onJumpHandled,
}) => {
  const { confirm } = useConfirmDialog();
  const cachedUi = uiCacheRef && uiKey ? uiCacheRef.current.get(uiKey) : undefined;
  const onExpandedChangeRef = React.useRef(onExpandedChange);
  onExpandedChangeRef.current = onExpandedChange;
  const onExpandedChangeKeyRef = React.useRef(onExpandedChangeKey);
  onExpandedChangeKeyRef.current = onExpandedChangeKey;
  const uiKeyRef = React.useRef(uiKey);
  uiKeyRef.current = uiKey;
  const expandedBlockRef = React.useRef<number | null>(null);
  const reportExpanded = (open: boolean) => {
    const keyed = onExpandedChangeKeyRef.current;
    const key = uiKeyRef.current;
    if (keyed && key) keyed(key, open);
    else onExpandedChangeRef.current?.(open);
  };
  const inferMuscleFromSession = (focus?: string, name?: string): string => {
    const txt = (focus || name || '').toLowerCase();
    if (txt.includes('грудь') || txt.includes('груд')) return 'chest';
    if (txt.includes('спин')) return 'back';
    if (txt.includes('ног') || txt.includes('бедр') || txt.includes('квадр')) return 'legs';
    if (txt.includes('плеч') || txt.includes('дельт')) return 'shoulders';
    if (txt.includes('рук') || txt.includes('биц') || txt.includes('триц')) return 'arms';
    if (txt.includes('кор') || txt.includes('пресс')) return 'core';
    return '';
  };
  const addBlock = () => {
    if (blocks.length >= MAX_BLOCKS_PER_DAY) return;
    const inferred = inferMuscleFromSession(sessionFocus, sessionName);
    if (inferred) {
      try {
        const prof = loadTrainingProfile();
        const tmpl = muscleAwareSets(inferred, prof.level || 'intermediate');
        const w = (prof.workMax ?? ({} as any))[inferred] ?? 40;
        const sets = makeSetsFromTemplate(tmpl as any, w);
        onChange([
          ...blocks,
          {
            id: newId('blk'),
            type: 'accessory',
            exerciseName: '',
            muscle: inferred,
            role: 'accessory',
            sets: sets.length ? sets : [{ reps: 10, rir: 2, weight: w, restSec: 90 } as any],
          },
        ]);
        return;
      } catch {}
    }
    onChange([
      ...blocks,
      {
        id: newId('blk'),
        type: 'accessory',
        exerciseName: '',
        muscle: '',
        role: 'accessory',
        sets: [{ reps: 10, rir: 2 }],
      },
    ]);
  };
  const updateBlock = (bi: number, patch: Partial<UserBlock>) =>
    onChange(blocks.map((b, i) => (i === bi ? { ...b, ...patch } : b)));
  const [selected, setSelected] = useState<Set<string>>(() => {
    const validIds = new Set(blocks.map((b) => b.id));
    const saved = cachedUi?.selectedIds ?? [];
    return new Set(saved.filter((id) => validIds.has(id)));
  });
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectAll = () => setSelected(new Set(blocks.map((b) => b.id)));
  const clearSel = () => setSelected(new Set());
  const bulkRir = (delta: number) =>
    onChange(
      blocks.map((b) =>
        selected.has(b.id)
          ? { ...b, sets: b.sets.map((s) => ({ ...s, rir: Math.max(0, Math.min(5, (s.rir ?? 2) + delta)) })) }
          : b,
      ),
    );
  const bulkWeight = (delta: number) =>
    onChange(
      blocks.map((b) =>
        selected.has(b.id)
          ? {
              ...b,
              sets: b.sets.map((s) => ({
                ...s,
                weight: Math.max(0, Math.round(((s.weight ?? 0) + delta) / 2.5) * 2.5),
              })),
            }
          : b,
      ),
    );
  const bulkDelete = async () => {
    if (selected.size === 0) return;
    const ok = await confirm({
      title: `Удалить ${ruCount(selected.size, RU_EXERCISES)}?`,
      message: 'Будет потеряно выбранное.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    onChange(detachSuperset(blocks, selected).filter((b) => !selected.has(b.id)));
    const wasExpanded = expandedBlockRef.current != null;
    setExpandedBlock(null);
    if (wasExpanded) reportExpanded(false);
    clearSel();
  };
  const bulkTempo = (tempo: string) =>
    onChange(
      blocks.map((b) =>
        selected.has(b.id) ? { ...b, tempoSpec: tempo, sets: b.sets.map((s) => ({ ...s, tempo })) } : b,
      ),
    );
  const bulkRest = (sec: number) =>
    onChange(blocks.map((b) => (selected.has(b.id) ? { ...b, sets: b.sets.map((s) => ({ ...s, restSec: sec })) } : b)));
  const bulkLinkSuperset = () => {
    const ids = blocks.filter((b) => selected.has(b.id)).map((b) => b.id);
    if (ids.length < 2) return;
    // Не связываем по кругу: кольцо A→B→C→A валидатор справедливо помечает SUPERSET_CYCLE.
    // 2 блока — взаимная пара, 3+ — цепочка с взаимным хвостом; устаревшие ссылки
    // блоков вне выделения снимаются, иначе остаётся односторонняя «висячая» пара.
    const kind = ids.length > 2 ? ('giant' as const) : ('superset' as const);
    onChange(applySupersetPartners(blocks, supersetPartnersFor(ids), kind));
  };
  const bulkUnlinkSuperset = () => onChange(detachSuperset(blocks, selected));
  // P0-3: быстрый старт — группа мышц → упражнения из движка подбора + поиск
  const [quickGroup, setQuickGroup] = useState<string | null>(() => cachedUi?.quickGroup ?? null);
  const [quickSearch, setQuickSearch] = useState(() => cachedUi?.quickSearch ?? '');
  // Пагинация показа: у «Общего» ~600 упражнений, нельзя монтировать все разом.
  const [quickLimit, setQuickLimit] = useState(() => {
    const saved = cachedUi?.quickLimit;
    return typeof saved === 'number' && Number.isFinite(saved) && saved > 0 ? saved : QUICK_ADD_PAGE;
  });
  // Базовый пул считается один раз на группу (не на каждый символ поиска).
  const quickBase = useMemo<QuickAddExercise[]>(() => {
    if (!quickGroup) return [];
    try {
      // Пул — ВСЯ группа каталога (chest ~80, biceps и т.д.), а не 6-12 подсказок:
      // гранулярные карточки (biceps/quads/delt_*/abs/traps/forearms/full) раньше
      // уходили в getExercisesByGroup по несуществующей группе → 0 упражнений.
      return quickAddExercisesForGroup(quickGroup, loadTrainingProfile());
    } catch {
      return [];
    }
  }, [quickGroup]);
  const quickExercises = useMemo<QuickAddExercise[]>(() => {
    const q = quickSearch.toLowerCase().trim();
    return q ? quickBase.filter((e) => e.name.toLowerCase().includes(q)) : quickBase;
  }, [quickBase, quickSearch]);
  const quickVisible = useMemo(() => quickExercises.slice(0, quickLimit), [quickExercises, quickLimit]);
  const addQuickBlock = (ex: { name: string; group?: string; type?: string }) => {
    if (blocks.length >= MAX_BLOCKS_PER_DAY) return;
    const prof = (() => {
      try {
        return loadTrainingProfile();
      } catch {
        return { level: 'intermediate', workMax: {} } as any;
      }
    })();
    // Гранулярную карточку («Бицепс», «Квадрицепсы», «Задняя дельта»…) сохраняем
    // как её ключ мышцы, а не broad-группу каталога (arms/legs/shoulders).
    const granular = !!quickGroup && !QUICK_BROAD_GROUPS.has(quickGroup) && quickGroup !== 'full';
    const muscle = (granular ? quickGroup : ex.group || quickGroup || '') as string;
    const tmpl = muscleAwareSets(muscle, prof.level || 'intermediate');
    const w = (prof.workMax ?? {})[muscle] ?? (prof.workMax ?? {})[muscle.toLowerCase()] ?? 40;
    const sets = makeSetsFromTemplate(tmpl as any, w);
    onChange([
      ...blocks,
      {
        id: newId('blk'),
        type: ex.type === 'compound' ? 'compound' : 'accessory',
        exerciseName: ex.name,
        muscle,
        role: ex.type === 'compound' ? 'primary' : 'accessory',
        sets: sets.length ? sets : [{ reps: 10, rir: 2 }],
      },
    ]);
  };
  // F2.2: clipboard для копирования блоков между сессиями/неделями.
  // P2-4: sessionStorage instead of localStorage — clipboard clears on tab close, not persisted across sessions.
  const COPY_KEY = 'he_bb_block_clipboard';
  const copyBlock = (bi: number) => {
    try {
      sessionStorage.setItem(COPY_KEY, JSON.stringify(blocks[bi]));
    } catch {}
  };
  const pasteBlock = () => {
    // Сверх лимита дня не добавляем — иначе сохранение упадёт на DAY_CAP_EXCEEDED.
    if (blocks.length >= MAX_BLOCKS_PER_DAY) return;
    try {
      const raw = sessionStorage.getItem(COPY_KEY);
      if (!raw) return;
      const src: unknown = JSON.parse(raw);
      if (!isUserBlockClipboardShape(src)) return;
      // instantiatePastedBlock: новые id блока/сетов, supersetWith снимается (партнёр остался в другом дне).
      onChange([...blocks, instantiatePastedBlock(src)]);
    } catch {}
  };
  // U4/F4: confirm-диалог при удалении блока — ConfirmDialog
  const removeBlock = async (bi: number) => {
    const b = blocks[bi];
    if (!b) return;
    const ok = await confirm({
      title: `Удалить "${b.exerciseName || 'упражнение'}"?`,
      message: `Будет потеряно ${ruCount(b.sets.length, RU_SETS)}. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    // Сначала рвём всю superset-группу (партнёры не должны ссылаться на удалённый id),
    // затем удаляем сам блок; раскрытие сбрасываем, чтобы повторный Delete не бил по stale-индексу.
    onChange(detachSuperset(blocks, [b.id]).filter((_, i) => i !== bi));
    const wasExpanded = expandedBlockRef.current != null;
    setExpandedBlock(null);
    if (wasExpanded) reportExpanded(false);
  };
  // U12: клонировать блок
  const cloneBlock = (bi: number) => {
    // Клон — это добавление: сверх лимита дня он сделал бы программу несохраняемой.
    if (blocks.length >= MAX_BLOCKS_PER_DAY) return;
    const src = blocks[bi];
    if (!src) return;
    // cloneBlocksWithNewIds: новый id и копия сетов; ссылка суперсета снимается,
    // потому что партнёр остаётся на исходном блоке (иначе третий блок «делит» партнёра).
    onChange([...blocks, cloneBlocksWithNewIds([src])[0]]);
  };
  // U11: назначить/снять superset-партнёра (следующий/предыдущий блок)
  const linkSuperset = (bi: number) => {
    const current = blocks[bi];
    if (!current) return;
    // Партнёр — соседний блок (вверх, иначе вниз).
    const partnerIdx = bi > 0 ? bi - 1 : bi + 1;
    if (partnerIdx < 0 || partnerIdx >= blocks.length) return;
    const partner = blocks[partnerIdx];
    // applySupersetPartners снимает устаревшие односторонние ссылки третьих блоков.
    onChange(applySupersetPartners(blocks, supersetPartnersFor([current.id, partner.id]), 'superset'));
  };
  const unlinkSuperset = (bi: number) => {
    const current = blocks[bi];
    if (!current) return;
    // Рвём всю связку (giant A→B, B↔C), а не только пару: иначе остаются
    // односторонние ссылки партнёров на уже отвязанный блок.
    onChange(detachSuperset(blocks, [current.id]));
  };
  // 🔄 Замена упражнения: findSubstitutions подбирает альтернативы
  const [substFor, setSubstFor] = useState<number | null>(null);
  const [expandedBlock, setExpandedBlock] = useState<number | null>(() => {
    const savedId = cachedUi?.expandedBlockId;
    if (!savedId) return null;
    const idx = blocks.findIndex((b) => b.id === savedId);
    return idx >= 0 ? idx : null;
  });
  expandedBlockRef.current = expandedBlock;
  const [movePicker, setMovePicker] = useState<number | null>(null);
  const blocksRef = React.useRef(blocks);
  blocksRef.current = blocks;
  // Unmount (смена недели/удаление дня) не должен оставлять наверху «блок раскрыт»;
  // восстановленный из кэша раскрытый блок снова сообщает наверх, что Delete — для упражнения.
  const onJumpHandledRef = React.useRef(onJumpHandled);
  onJumpHandledRef.current = onJumpHandled;
  const initialExpandedRef = React.useRef(expandedBlock);
  React.useEffect(() => {
    if (initialExpandedRef.current != null) reportExpanded(true);
    return () => {
      // Снимаем только свой ключ и только если блок реально был раскрыт.
      if (expandedBlockRef.current != null) reportExpanded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Порядок/состав блоков изменился (drag/▲▼/удаление/вставка/перенос):
  // индексные состояния закрываем, а выбранные id пруним по актуальным блокам.
  const blockIdsKey = blocks.map((b) => b.id).join('|');
  React.useEffect(() => {
    const ids = new Set(blocks.map((b) => b.id));
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [blockIdsKey]);
  // Сравнение с предыдущим ключом (StrictMode-устойчиво: двойной setup на маунте ничего
  // не сбрасывает, восстановленный из кэша блок остаётся раскрыт).
  const prevBlockIdsRef = React.useRef(blockIdsKey);
  React.useEffect(() => {
    if (prevBlockIdsRef.current === blockIdsKey) return;
    prevBlockIdsRef.current = blockIdsKey;
    setSubstFor(null);
    setMovePicker(null);
    if (expandedBlockRef.current == null) return;
    setExpandedBlock(null);
    reportExpanded(false);
    const map = uiCacheRef?.current;
    if (map && uiKey) {
      const entry = map.get(uiKey);
      if (entry) map.set(uiKey, { ...entry, expandedBlockId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockIdsKey]);
  // Список блоков стал короче (удаление/перенос) — stale-индекс раскрытия не должен жить.
  React.useEffect(() => {
    if (expandedBlock != null && expandedBlock >= blocks.length) {
      setExpandedBlock(null);
      reportExpanded(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks.length, expandedBlock]);
  // Кэш UI-контекста BlockList: только то, что переживает переключение недель.
  // Поповеры (замена/перенос/заметка/копия) не сохраняем.
  React.useEffect(() => {
    const map = uiCacheRef?.current;
    if (!map || !uiKey) return;
    map.set(uiKey, { ...(map.get(uiKey) ?? {}), selectedIds: Array.from(selected) });
  }, [selected, uiCacheRef, uiKey]);
  React.useEffect(() => {
    const map = uiCacheRef?.current;
    if (!map || !uiKey) return;
    const id = expandedBlock != null ? (blocksRef.current[expandedBlock]?.id ?? null) : null;
    map.set(uiKey, { ...(map.get(uiKey) ?? {}), expandedBlockId: id });
  }, [expandedBlock, uiCacheRef, uiKey]);
  React.useEffect(() => {
    const map = uiCacheRef?.current;
    if (!map || !uiKey) return;
    map.set(uiKey, { ...(map.get(uiKey) ?? {}), quickGroup, quickSearch, quickLimit });
  }, [quickGroup, quickSearch, quickLimit, uiCacheRef, uiKey]);
  const substResults = useMemo(() => {
    if (substFor == null) return [];
    const b = blocks[substFor];
    if (!b || !b.exerciseName) return [];
    const prof = loadTrainingProfile();
    const injured = new Set((prof.injuries ?? []).filter((i) => i.exclude).map((i) => i.muscle));
    return blockSubstitutionCandidates(b.exerciseName, b.muscle, injured);
  }, [substFor, blocks]);
  const applySubst = (bi: number, result: SubstitutionResult) => {
    const block = blocks[bi];
    if (!block) return;
    const name = result.exercise.name;
    const muscle = result.exercise.group || block.muscle;
    // Обычная замена (1/1) подходы и веса не трогает. Фолбэк «уменьшенная
    // нагрузка» (например 0.6/0.5) реально применяет множители движка.
    const sets = applySubstitutionLoad(block.sets, result);
    updateBlock(bi, {
      exerciseName: name,
      muscle,
      ...(sets !== block.sets ? { sets } : {}),
    });
    setSubstFor(null);
  };
  const moveBlock = (bi: number, dir: -1 | 1) => {
    const j = bi + dir;
    if (j < 0 || j >= blocks.length) return;
    const arr = [...blocks];
    const tmp = arr[bi];
    arr[bi] = arr[j];
    arr[j] = tmp;
    onChange(arr);
  };
  const moveTo = (from: number, to: number) => {
    if (from === to || from < 0 || from >= blocks.length || to < 0 || to >= blocks.length) return;
    const arr = [...blocks];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    onChange(arr);
  };

  // Keyboard: Ctrl+C/V — копировать/вставить блок, Delete — удалить раскрытый.
  // Delete живёт ТОЛЬКО здесь (BBEditor удаляет неделю лишь когда ни один блок не раскрыт).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableKeyboardTarget(e.target)) return;
      if (expandedBlock == null) return;
      const key = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyC' || key === 'c' || key === 'с')) {
        e.preventDefault();
        copyBlock(expandedBlock);
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyV' || key === 'v' || key === 'м')) {
        e.preventDefault();
        pasteBlock();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        removeBlock(expandedBlock);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedBlock, blocks]);

  // HTML5 drag-and-drop: desktop работает «из коробки», мобильный (iOS 13+/Chrome) — через draggable.
  // Touch fallback (long-press → перетаскивание через touch events) для старых мобильных WebView.
  const dragSrcRef = React.useRef<number | null>(null);
  const touchSrcRef = React.useRef<number | null>(null);
  const touchArmedRef = React.useRef<number | null>(null);
  const longPressTimer = React.useRef<number | null>(null);
  const touchStartPosRef = React.useRef<{ x: number; y: number } | null>(null);
  const rowRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  // Переход из поиска по неделям: раскрываем целевой блок, скроллим к строке и
  // возвращаем фокус. На обычном монтировании/переключении недель не срабатывает.
  React.useEffect(() => {
    if (!jumpRequest) return;
    const bi = blocks.findIndex((b) => b.id === jumpRequest.blockId);
    if (bi < 0) {
      if (expandedBlockRef.current == null) reportExpanded(false);
      onJumpHandledRef.current?.();
      return;
    }
    setExpandedBlock(bi);
    setSubstFor(null);
    setMovePicker(null);
    reportExpanded(true);
    const map = uiCacheRef?.current;
    if (map && uiKey) {
      map.set(uiKey, { ...(map.get(uiKey) ?? {}), expandedBlockId: jumpRequest.blockId });
    }
    const timer = window.setTimeout(() => {
      const row = rowRefs.current[bi];
      row?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      const focusTarget = row?.querySelector<HTMLElement>('.bb-block-expand') ?? row ?? null;
      focusTarget?.focus?.({ preventScroll: true });
      onJumpHandledRef.current?.();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpRequest?.nonce]);

  const onTouchStart = (bi: number) => (e: React.TouchEvent) => {
    const targetEl = e.target as HTMLElement | null;
    // Долгий тач из интерактивных полей/кнопок не должен вооружать drag блока.
    if (targetEl?.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) {
      return;
    }
    touchSrcRef.current = bi;
    const t = e.touches[0];
    touchStartPosRef.current = { x: t.clientX, y: t.clientY };
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      touchArmedRef.current = bi;
      setOverIdx(bi);
      try {
        navigator.vibrate?.(15);
      } catch {
        /* ignore */
      }
    }, 350);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    // P2-2: cancel long-press if user scrolled >10px (vertical or horizontal) — distinguishes scroll from drag
    if (touchArmedRef.current == null && touchStartPosRef.current) {
      const t = e.touches[0];
      const dx = Math.abs(t.clientX - touchStartPosRef.current.x);
      const dy = Math.abs(t.clientY - touchStartPosRef.current.y);
      if (dx > UI_METRICS.touchMoveCancelPx || dy > UI_METRICS.touchMoveCancelPx) {
        if (longPressTimer.current) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
        touchSrcRef.current = null;
        touchStartPosRef.current = null;
      }
      return;
    }
    if (touchArmedRef.current == null) return;
    e.preventDefault();
    const t = e.touches[0];
    const y = t.clientY;
    let nearest = touchArmedRef.current;
    let nearestDist = Infinity;
    rowRefs.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      const d = Math.abs(mid - y);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = i;
      }
    });
    setOverIdx(nearest);
  };
  const onTouchEnd = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (touchArmedRef.current != null && overIdx != null) {
      moveTo(touchArmedRef.current, overIdx);
    }
    touchSrcRef.current = null;
    touchArmedRef.current = null;
    touchStartPosRef.current = null;
    setOverIdx(null);
  };
  const onTouchCancel = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    touchSrcRef.current = null;
    touchArmedRef.current = null;
    touchStartPosRef.current = null;
    setOverIdx(null);
  };

  return (
    <div
      className="bb-block-list"
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
    >
      <style>{`/* FIX vertical text: override aggressive global word-break for exercise cards */
      .manual-constructor--editor .bb-block-list { gap: 8px !important; }
      .manual-constructor--editor .editor-exercise-card,
      .manual-constructor--editor .editor-exercise-title,
      .manual-constructor--editor .bb-block-row button { word-break: normal !important; overflow-wrap: anywhere !important; white-space: normal !important; }
      .manual-constructor--editor .editor-exercise-title { white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; overflow-wrap: normal !important; word-break: normal !important; }
      @media (max-width: 480px) {
        .manual-constructor--editor .editor-exercise-title { white-space: normal !important; overflow: visible !important; text-overflow: clip !important; word-break: normal !important; overflow-wrap: anywhere !important; }
        .manual-constructor--editor .bb-block-list .bb-block-row { word-break: normal !important; }
      }
      .bb-block-list .editor-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 8px; }
      @media (max-width: 380px) { .bb-block-list .editor-card-grid { grid-template-columns: repeat(2, 1fr); } }
      @media (max-width: 640px) {
        .bb-block-list > div { overflow: hidden; }
        .bb-block-list input, .bb-block-list select { max-width: 100%; }
        .bb-block-list .bb-set-editor { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .bb-block-list .bb-set-editor > div > div { flex-wrap: wrap; gap: 6px !important; }
        .bb-block-row { padding: 10px 0 !important; }
        .bb-block-row > div:first-of-type { width: 100%; }
        .bb-block-expand { display: inline-flex; }
        .bb-block-row:not(.is-expanded) .bb-set-editor { display: none; }
        .bb-block-row:not(.is-expanded) > div:not(:first-of-type) { display: none; }
        .editor-exercise-card { border-radius: 12px !important; }
      }
      @media (max-width: 380px) {
        .bb-set-editor input[type="number"] { width: 38px !important; }
        .editor-exercise-card .editor-exercise-heading { flex-direction: column; align-items: flex-start !important; gap: 4px !important; }
      }
      .bb-block-expand {
        display: inline-flex;
        margin-left: auto; padding: 5px 8px; border-radius: 6px;
        border: 1px solid var(--accent-line, rgba(0,230,138,0.45));
        background: transparent; color: var(--accent, #00e68a);
        font-size: 10px; cursor: pointer; min-height: 30px;
      }
      .editor-action-card { transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease; }
      @media (hover: hover) { .editor-action-card:hover { transform: translateY(-2px); border-color: rgba(0,230,138,0.35) !important; box-shadow: 0 4px 14px rgba(0,0,0,0.22); } }
      `}</style>
      {blocks.length === 0 && (
        <div
          className="editor-empty-exercises"
          style={{
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px dashed rgba(255,255,255,0.08)',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--accent, #00e68a)',
                color: 'var(--accent-contrast, #06281c)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 900,
              }}
            >
              1
            </span>
            <span
              className="editor-empty-exercises__title"
              style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}
            >
              Шаг 1 — выберите группу мышц
            </span>
            <span
              style={{
                marginLeft: 'auto',
                fontSize: 10,
                color: 'var(--text-faint, rgba(248,250,252,0.48))',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                borderRadius: 6,
                padding: '2px 6px',
              }}
            >
              1 клик
            </span>
          </div>
          <div
            className="editor-empty-exercises__text"
            style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5, marginTop: 6 }}
          >
            Выберите карточку — покажем упражнения под ваш зал, уровень и травмы.{' '}
            <span style={{ color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>Фиолетовые — слабые (+10%).</span>{' '}
            Далее: <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Шаг 2</span> — выберите упражнение,{' '}
            <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Шаг 3</span> — настройте подходы. Или «⚡
            Заполнить пустые» — весь день за 1 клик.
          </div>
          <div className="editor-card-grid">
            {(() => {
              let weak: string[] = [];
              try {
                weak = (loadTrainingProfile().weakPoints ?? []) as string[];
              } catch {}
              const entries = Object.entries(GROUP_RU).sort((a, b) => {
                const aw = weak.includes(a[0]) ? 0 : 1;
                const bw = weak.includes(b[0]) ? 0 : 1;
                return aw - bw;
              });
              return entries.map(([key, label]) => {
                const active = quickGroup === key;
                const isWeak = weak.includes(key);
                const iconMap: Record<string, string> = {
                  chest: '💪',
                  back: '🦍',
                  legs: '🦵',
                  shoulders: '🏋️',
                  arms: '💥',
                  core: '🧱',
                  quads: '🦵',
                  hamstrings: '🦵',
                  glutes: '🍑',
                  calves: '🦶',
                  biceps: '💪',
                  triceps: '💪',
                  abs: '🧱',
                  traps: '🏔️',
                  forearms: '🤝',
                };
                const hintMap: Record<string, string> = {
                  chest: 'жим + разведения',
                  back: 'тяги верт./гориз.',
                  legs: 'присед + тяга',
                  shoulders: 'жимы + махи',
                  arms: 'бицепс/трицепс',
                  core: 'планки/скручивания',
                };
                return (
                  <button
                    key={key}
                    data-quick-group={key}
                    onClick={() => {
                      const nxt = quickGroup === key ? null : key;
                      setQuickGroup(nxt);
                      setQuickSearch('');
                      setQuickLimit(QUICK_ADD_PAGE);
                    }}
                    aria-label={`Быстрое добавление: ${label}`}
                    aria-pressed={active}
                    className="editor-action-card"
                    style={
                      active
                        ? CARD_BTN_ACTIVE
                        : isWeak
                          ? {
                              ...CARD_BTN,
                              border: '1px solid rgba(167,139,250,0.30)',
                              background: 'rgba(167,139,250,0.14)',
                            }
                          : CARD_BTN
                    }
                  >
                    <span style={{ fontSize: 16 }}>{iconMap[key] ?? '🎯'}</span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: active ? '#00e68a' : isWeak ? '#a78bfa' : '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {label}
                      {isWeak && (
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 800,
                            color: 'var(--accent-purple, #a78bfa)',
                            background: 'rgba(167,139,250,0.14)',
                            border: '1px solid rgba(167,139,250,0.22)',
                            borderRadius: 6,
                            padding: '1px 5px',
                          }}
                        >
                          слабое
                        </span>
                      )}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        color: active ? 'rgba(0,230,138,0.85)' : 'rgba(255,255,255,0.55)',
                        lineHeight: 1.2,
                      }}
                    >
                      {hintMap[key] ?? 'изоляция + база'}
                    </span>
                  </button>
                );
              });
            })()}
          </div>
          {quickGroup && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                marginTop: 6,
                padding: 8,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                alignItems: 'stretch',
              }}
            >
              <div className="editor-quick-filter-bar" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  {GROUP_RU[quickGroup] ?? quickGroup}
                </span>
                <span style={{ fontSize: 10, color: DIM, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  · {quickExercises.length} упр.
                </span>
                {(() => {
                  try {
                    const p = loadTrainingProfile();
                    return (
                      <span style={{ fontSize: 10, color: DIM }}>
                        {(p.equipment?.length ?? 0) > 0
                          ? `· зал: ${(p.equipment as string[]).slice(0, 3).join(', ')}`
                          : '· зал: весь'}{' '}
                        ·{' '}
                        {(p.weakPoints?.length ?? 0) > 0
                          ? `слабые: ${(p.weakPoints as string[])
                              .slice(0, 2)
                              .map((w: string) => GROUP_RU[w] ?? w)
                              .join(', ')}`
                          : 'слабых нет'}
                      </span>
                    );
                  } catch {
                    return null;
                  }
                })()}
                <input
                  value={quickSearch}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setQuickLimit(QUICK_ADD_PAGE);
                  }}
                  placeholder="🔍 Фильтр по названию…"
                  style={{
                    flex: 1,
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 8,
                    padding: '6px 8px',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 11,
                    minHeight: 32,
                  }}
                />
                <button
                  onClick={() => {
                    setQuickGroup(null);
                    setQuickSearch('');
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 10,
                    border: 'none',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: DIM,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
              <div
                data-quick-list={quickGroup}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                  gap: 6,
                  maxHeight: 340,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {quickExercises.length === 0 && (
                  <span style={{ gridColumn: '1/-1', fontSize: 10, color: DIM, textAlign: 'center', padding: 6 }}>
                    Не нашлось — попробуйте другой фильтр или добавьте вручную через каталог
                  </span>
                )}
                {quickVisible.map((ex) => (
                  <button
                    key={ex.id}
                    data-quick-ex={ex.id}
                    onClick={() => addQuickBlock(ex)}
                    title={`Добавить «${ex.name}» · ${ex.type ?? ''} · ${ex.equipment ?? ''}${ex.isFavorite ? ' · ★ избранное' : ''}${ex.isWeak ? ' · слабая группа' : ''}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '8px 10px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      minHeight: 56,
                      textAlign: 'left',
                      background: ex.isFavorite
                        ? 'rgba(245,158,11,0.10)'
                        : ex.isWeak
                          ? 'rgba(167,139,250,0.08)'
                          : 'rgba(59,130,246,0.08)',
                      border: ex.isFavorite
                        ? '1px solid rgba(245,158,11,0.28)'
                        : ex.isWeak
                          ? '1px solid rgba(167,139,250,0.22)'
                          : '1px solid rgba(59,130,246,0.25)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: ex.isFavorite ? '#f59e0b' : ex.isWeak ? '#a78bfa' : '#60a5fa',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      + {ex.name}{' '}
                      {ex.isFavorite && (
                        <span
                          style={{
                            fontSize: 9,
                            background: 'rgba(245,158,11,0.18)',
                            border: '1px solid rgba(245,158,11,0.28)',
                            borderRadius: 6,
                            padding: '1px 4px',
                          }}
                        >
                          ★
                        </span>
                      )}
                      {ex.isWeak && (
                        <span
                          style={{
                            fontSize: 9,
                            background: 'rgba(167,139,250,0.14)',
                            border: '1px solid rgba(167,139,250,0.20)',
                            borderRadius: 6,
                            padding: '1px 4px',
                            color: 'var(--accent-purple, #a78bfa)',
                          }}
                        >
                          слабая
                        </span>
                      )}
                    </span>
                    <span style={{ fontSize: 10, color: DIM }}>
                      {ex.type === 'compound' ? '🏋️ База' : ex.type === 'isolation' ? '🎯 Изоляция' : '🔧 Доп.'} ·{' '}
                      {typeof ex.equipment === 'string'
                        ? ex.equipment
                        : Array.isArray(ex.equipment)
                          ? (ex.equipment as string[]).join('/')
                          : '—'}
                    </span>
                  </button>
                ))}
                {quickExercises.length > quickVisible.length && (
                  <button
                    type="button"
                    data-quick-more="1"
                    onClick={() => setQuickLimit((v) => v + QUICK_ADD_PAGE)}
                    style={{
                      gridColumn: '1/-1',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: 'var(--accent, #00e68a)',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      minHeight: 44,
                    }}
                  >
                    ▼ Показать ещё ({quickExercises.length - quickVisible.length})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {blocks.length > 0 && (
        <>
          {blocks.length >= MAX_BLOCKS_PER_DAY && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 8,
                background: 'rgba(245,158,11,0.10)',
                border: '1px solid rgba(245,158,11,0.30)',
                color: 'var(--warning, #f59e0b)',
                fontSize: 11,
                fontWeight: 700,
                lineHeight: 1.35,
              }}
            >
              ⚠ Лимит {MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее, иначе программа не сохранится
            </div>
          )}
          <div className="editor-exercise-list-heading">
            <span>УПРАЖНЕНИЯ</span>
            <span>{blocks.length} шт.</span>
            {selected.size > 0 && (
              <span style={{ marginLeft: 8, fontSize: 10, color: 'var(--accent, #00e68a)' }}>
                выделено {selected.size}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', padding: '4px 0' }}>
            <button
              onClick={selectAll}
              style={{
                fontSize: 10,
                padding: '3px 8px',
                minWidth: 44,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                color: DIM,
                cursor: 'pointer',
              }}
            >
              Выбрать все
            </button>
            <button
              onClick={clearSel}
              style={{
                fontSize: 10,
                padding: '3px 8px',
                minWidth: 44,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'transparent',
                color: DIM,
                cursor: 'pointer',
                opacity: selected.size ? 1 : 0.4,
              }}
              disabled={!selected.size}
            >
              Сброс
            </button>
            {selected.size > 0 && (
              <>
                <button
                  onClick={() => bulkRir(-1)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(96,165,250,0.25)',
                    background: 'rgba(96,165,250,0.08)',
                    color: '#60a5fa',
                    cursor: 'pointer',
                  }}
                >
                  RIR −1
                </button>
                <button
                  onClick={() => bulkRir(1)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(96,165,250,0.25)',
                    background: 'rgba(96,165,250,0.08)',
                    color: '#60a5fa',
                    cursor: 'pointer',
                  }}
                >
                  RIR +1
                </button>
                <button
                  onClick={() => bulkWeight(2.5)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(34,197,94,0.25)',
                    background: 'rgba(34,197,94,0.08)',
                    color: '#22c55e',
                    cursor: 'pointer',
                  }}
                >
                  +2.5кг
                </button>
                <button
                  onClick={() => bulkWeight(-2.5)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(34,197,94,0.25)',
                    background: 'rgba(34,197,94,0.08)',
                    color: '#22c55e',
                    cursor: 'pointer',
                  }}
                >
                  −2.5кг
                </button>
                <button
                  onClick={() => bulkRest(60)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(245,158,11,0.25)',
                    background: 'rgba(245,158,11,0.08)',
                    color: 'var(--warning, #f59e0b)',
                    cursor: 'pointer',
                  }}
                >
                  60с
                </button>
                <button
                  onClick={() => bulkRest(180)}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(245,158,11,0.25)',
                    background: 'rgba(245,158,11,0.08)',
                    color: 'var(--warning, #f59e0b)',
                    cursor: 'pointer',
                  }}
                >
                  180с
                </button>
                <button
                  onClick={() => bulkTempo('3-1-1-0')}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(6,182,212,0.25)',
                    background: 'rgba(6,182,212,0.08)',
                    color: '#06b6d4',
                    cursor: 'pointer',
                  }}
                >
                  3-1-1-0
                </button>
                <button
                  onClick={() => bulkTempo('2-0-1-0')}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(6,182,212,0.25)',
                    background: 'rgba(6,182,212,0.08)',
                    color: '#06b6d4',
                    cursor: 'pointer',
                  }}
                >
                  2-0-1-0
                </button>
                <button
                  onClick={bulkLinkSuperset}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(167,139,250,0.25)',
                    background: 'rgba(167,139,250,0.08)',
                    color: 'var(--accent-purple, #a78bfa)',
                    cursor: 'pointer',
                  }}
                >
                  ⊕ Суперсет
                </button>
                <button
                  onClick={bulkUnlinkSuperset}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: DIM,
                    cursor: 'pointer',
                  }}
                >
                  ✕ Развязать
                </button>
                <button
                  onClick={bulkDelete}
                  style={{
                    fontSize: 10,
                    padding: '3px 8px',
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 6,
                    border: '1px solid rgba(239,68,68,0.25)',
                    background: 'rgba(239,68,68,0.08)',
                    color: 'var(--danger, #ef4444)',
                    cursor: 'pointer',
                  }}
                >
                  ✕ Удалить
                </button>
              </>
            )}
          </div>
          {/* Быстрое добавление — карточки групп вместо мелких чипов */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: '6px 0',
              borderBottom: '1px dashed rgba(255,255,255,0.06)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10, color: DIM, fontWeight: 700 }}>+ Быстро по группе:</span>
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>
                нажмите карточку — покажем упражнения
              </span>
            </div>
            <div className="editor-card-grid">
              {(() => {
                let weak: string[] = [];
                try {
                  weak = (loadTrainingProfile().weakPoints ?? []) as string[];
                } catch {}
                const entries = Object.entries(GROUP_RU).sort(
                  (a, b) => (weak.includes(a[0]) ? 0 : 1) - (weak.includes(b[0]) ? 0 : 1),
                );
                return entries.map(([key, label]) => {
                  const active = quickGroup === key;
                  const isWeak = weak.includes(key);
                  const iconMap: Record<string, string> = {
                    chest: '💪',
                    back: '🦍',
                    legs: '🦵',
                    shoulders: '🏋️',
                    arms: '💥',
                    core: '🧱',
                    quads: '🦵',
                    hamstrings: '🦵',
                    glutes: '🍑',
                    calves: '🦶',
                    biceps: '💪',
                    triceps: '💪',
                    abs: '🧱',
                    traps: '🏔️',
                    forearms: '🤝',
                  };
                  return (
                    <button
                      key={key}
                      data-quick-group={key}
                      onClick={() => {
                        const nxt = quickGroup === key ? null : key;
                        setQuickGroup(nxt);
                        setQuickSearch('');
                        setQuickLimit(QUICK_ADD_PAGE);
                      }}
                      aria-label={`Быстрое добавление: ${label}`}
                      aria-pressed={active}
                      title={`Показать упражнения для ${label}${isWeak ? ' · слабая группа — приоритет +10% объёма' : ''}`}
                      className="editor-action-card"
                      style={
                        active
                          ? { ...CARD_BTN_ACTIVE, minHeight: 48, padding: '8px 10px', flexDirection: 'row', gap: 8 }
                          : isWeak
                            ? {
                                ...CARD_BTN,
                                minHeight: 48,
                                padding: '8px 10px',
                                flexDirection: 'row',
                                gap: 8,
                                border: '1px solid rgba(167,139,250,0.28)',
                                background: 'rgba(167,139,250,0.14)',
                              }
                            : { ...CARD_BTN, minHeight: 48, padding: '8px 10px', flexDirection: 'row', gap: 8 }
                      }
                    >
                      <span style={{ fontSize: 14, flexShrink: 0 }}>{iconMap[key] ?? '🎯'}</span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: active ? '#00e68a' : isWeak ? '#a78bfa' : '#fff',
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {label}
                        {isWeak ? ' · ★' : ''}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
          {quickGroup && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '6px 8px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              }}
            >
              <div className="editor-quick-filter-bar" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  {GROUP_RU[quickGroup] ?? quickGroup}
                </span>
                <span style={{ fontSize: 10, color: DIM, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  · {quickExercises.length} упр.
                </span>
                <input
                  value={quickSearch}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setQuickLimit(QUICK_ADD_PAGE);
                  }}
                  placeholder="🔍 Фильтр…"
                  style={{
                    flex: 1,
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 8,
                    padding: '5px 8px',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 10,
                    minHeight: 30,
                  }}
                />
                <button
                  onClick={() => {
                    setQuickGroup(null);
                    setQuickSearch('');
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 10,
                    border: 'none',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: DIM,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
              <div
                data-quick-list={quickGroup}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                  gap: 6,
                  maxHeight: 340,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {quickExercises.length === 0 && (
                  <span style={{ gridColumn: '1/-1', fontSize: 10, color: DIM, textAlign: 'center', padding: 4 }}>
                    нет — попробуйте другой фильтр
                  </span>
                )}
                {quickVisible.map((ex) => (
                  <button
                    key={ex.id}
                    data-quick-ex={ex.id}
                    onClick={() => addQuickBlock(ex)}
                    title={`Добавить «${ex.name}» · ${ex.type ?? ''} · ${ex.equipment ?? ''}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '6px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      minHeight: 44,
                      textAlign: 'left',
                      background: 'rgba(59,130,246,0.08)',
                      border: '1px solid rgba(59,130,246,0.22)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa' }}>+ {ex.name}</span>
                    <span style={{ fontSize: 10, color: DIM }}>
                      {ex.type === 'compound' ? '🏋️ База' : ex.type === 'isolation' ? '🎯 Изоляция' : '🔧 Доп.'} ·{' '}
                      {typeof ex.equipment === 'string'
                        ? ex.equipment
                        : Array.isArray(ex.equipment)
                          ? (ex.equipment as string[]).join('/')
                          : '—'}
                    </span>
                  </button>
                ))}
                {quickExercises.length > quickVisible.length && (
                  <button
                    type="button"
                    data-quick-more="1"
                    onClick={() => setQuickLimit((v) => v + QUICK_ADD_PAGE)}
                    style={{
                      gridColumn: '1/-1',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: 'var(--accent, #00e68a)',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      minHeight: 44,
                    }}
                  >
                    ▼ Показать ещё ({quickExercises.length - quickVisible.length})
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {blocks.map((b, bi) => (
        <div
          key={b.id}
          data-block-id={b.id}
          ref={(el) => {
            rowRefs.current[bi] = el;
          }}
          draggable
          onDragStart={(e) => {
            dragSrcRef.current = bi;
            // Блок не должен всплывать в week-drag (иначе дроп на неделю переставит недели).
            e.stopPropagation();
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('application/x-block-index', String(bi));
              e.dataTransfer.setData('text/plain', String(bi));
            }
            setOverIdx(bi);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            if (overIdx !== bi) setOverIdx(bi);
          }}
          onDragLeave={() => {
            if (overIdx === bi) setOverIdx(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const src = dragSrcRef.current;
            dragSrcRef.current = null;
            setOverIdx(null);
            if (src != null) moveTo(src, bi);
          }}
          onDragEnd={() => {
            dragSrcRef.current = null;
            setOverIdx(null);
          }}
          onTouchStart={onTouchStart(bi)}
          onTouchMove={onTouchMove}
          className={`bb-block-row editor-exercise-card${expandedBlock === bi ? ' is-expanded' : ''}${!b.exerciseName ? ' is-empty' : ''}${b.supersetWith ? ' is-superset' : ''}`}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '8px 10px',
            borderTop:
              overIdx === bi
                ? '2px solid #00e68a'
                : !b.exerciseName
                  ? '2px solid rgba(245,158,11,0.35)'
                  : b.supersetWith
                    ? '2px solid rgba(167,139,250,0.35)'
                    : '2px solid transparent',
            borderLeft: !b.exerciseName
              ? '2px solid rgba(245,158,11,0.25)'
              : b.supersetWith
                ? '3px solid #a78bfa'
                : '2px solid transparent',
            transition: 'border-color 0.1s',
            background: !b.exerciseName
              ? 'rgba(245,158,11,0.04)'
              : b.supersetWith
                ? 'rgba(167,139,250,0.06)'
                : touchArmedRef.current === bi
                  ? 'rgba(0,230,138,0.06)'
                  : 'transparent',
            borderRadius: 8,
          }}
        >
          <div className="editor-exercise-heading">
            <div>
              <div className="editor-kicker">УПРАЖНЕНИЕ {bi + 1}</div>
              {/* На узком экране название режется в одну строку — полное имя в title. */}
              <div className="editor-exercise-title" title={b.exerciseName || 'Упражнение не выбрано'}>
                {b.exerciseName || 'Упражнение не выбрано'}
              </div>
            </div>
            <div className={`editor-exercise-status${b.exerciseName && b.sets.length > 0 ? ' is-ready' : ''}`}>
              {b.exerciseName && b.sets.length > 0 ? ruCount(b.sets.length, RU_APPROACHES) : 'Нужно заполнить'}
            </div>
          </div>
          {b.supersetWith && (
            <div
              style={{
                fontSize: 10,
                color: 'var(--accent-purple, #a78bfa)',
                background: 'rgba(167,139,250,0.10)',
                border: '1px solid rgba(167,139,250,0.22)',
                borderRadius: 6,
                padding: '2px 6px',
                display: 'inline-flex',
                gap: 4,
                alignItems: 'center',
                alignSelf: 'flex-start',
              }}
            >
              <span>⊕ Суперсет</span>
              <span style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                с {blocks.find((bl) => bl.id === b.supersetWith)?.exerciseName || '—'}
              </span>
              <span style={{ fontSize: 9, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>без отдыха</span>
            </div>
          )}
          {/* Ряд 1: drag + тип + упражнение + мышца + сеты */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
            <EditorToggle
              checked={selected.has(b.id)}
              onChange={() => toggleSelect(b.id)}
              label=""
              ariaLabel={`Выбрать упражнение ${bi + 1}`}
              compact
            />
            <span
              title={`Перетащите для изменения порядка — ${bi + 1} из ${blocks.length}. Стрелки ↑↓ — переместить, Home/End — в начало/конец.`}
              style={{
                cursor: 'grab',
                fontSize: 13,
                color: '#64748b',
                userSelect: 'none',
                padding: '4px 6px',
                touchAction: 'none',
                minWidth: 44,
                minHeight: 44,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                outline: 'none',
              }}
              role="button"
              tabIndex={0}
              aria-label={`Перетащить упражнение ${bi + 1} из ${blocks.length}: ${b.exerciseName || 'без названия'}`}
              aria-grabbed={overIdx === bi ? 'true' : 'false'}
              aria-describedby={`block-pos-${bi}`}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  moveBlock(bi, event.key === 'ArrowUp' ? -1 : 1);
                } else if (event.key === 'Home') {
                  event.preventDefault();
                  if (bi !== 0) moveTo(bi, 0);
                } else if (event.key === 'End') {
                  event.preventDefault();
                  if (bi !== blocks.length - 1) moveTo(bi, blocks.length - 1);
                }
              }}
              onFocus={(e) => {
                (e.target as HTMLElement).style.outline = '2px solid #00e68a';
                (e.target as HTMLElement).style.outlineOffset = '2px';
              }}
              onBlur={(e) => {
                (e.target as HTMLElement).style.outline = 'none';
              }}
            >
              ☰
              <span
                id={`block-pos-${bi}`}
                style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}
              >
                {bi + 1} из {blocks.length}
              </span>
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginLeft: 2 }}>
              <button
                onClick={() => moveBlock(bi, -1)}
                disabled={bi === 0}
                aria-label={`Переместить упражнение ${bi + 1} выше`}
                title="Вверх"
                style={{
                  ...BTN_GHOST,
                  minWidth: 44,
                  minHeight: 44,
                  padding: '2px 4px',
                  fontSize: 12,
                  lineHeight: 1,
                  opacity: bi === 0 ? 0.35 : 1,
                  borderColor: 'rgba(255,255,255,0.12)',
                }}
              >
                ▲
              </button>
              <button
                onClick={() => moveBlock(bi, 1)}
                disabled={bi === blocks.length - 1}
                aria-label={`Переместить упражнение ${bi + 1} ниже`}
                title="Вниз"
                style={{
                  ...BTN_GHOST,
                  minWidth: 44,
                  minHeight: 44,
                  padding: '2px 4px',
                  fontSize: 12,
                  lineHeight: 1,
                  opacity: bi === blocks.length - 1 ? 0.35 : 1,
                  borderColor: 'rgba(255,255,255,0.12)',
                }}
              >
                ▼
              </button>
            </div>
            {otherSessions && otherSessions.length > 0 && onMoveBlock && (
              <button
                onClick={() => setMovePicker(movePicker === bi ? null : bi)}
                title="Переместить в другой день"
                aria-label={`Переместить упражнение ${bi + 1} в другой день`}
                style={{
                  ...BTN_GHOST,
                  minWidth: 32,
                  minHeight: 32,
                  padding: '4px 6px',
                  fontSize: 12,
                  borderColor: movePicker === bi ? 'rgba(0,230,138,0.4)' : 'rgba(255,255,255,0.12)',
                  color: movePicker === bi ? '#00e68a' : DIM,
                }}
              >
                ↗
              </button>
            )}
            <EditorPopupSelect
              value={b.type}
              options={[
                { id: 'compound', label: 'Базовое', desc: 'Многосуставное, основной стимул' },
                { id: 'accessory', label: 'Доп.', desc: 'Вспомогательное движение' },
                { id: 'isolation', label: 'Изоляция', desc: 'Одна мышца, добивка' },
                { id: 'finisher', label: 'Финишь', desc: 'Короткая добивка в конце' },
              ]}
              onChange={(v) =>
                updateBlock(bi, { type: v as UserBlock['type'], role: v === 'compound' ? 'primary' : 'accessory' })
              }
              ariaLabel="Тип упражнения"
              title="Тип упражнения"
            />
            <ExerciseLabPicker
              value={b.exerciseName}
              muscle={b.muscle}
              onSelect={(ex) =>
                updateBlock(bi, {
                  exerciseName: ex.name,
                  muscle: ex.group || b.muscle,
                  type: (ex.type === 'compound'
                    ? 'compound'
                    : ex.type === 'isolation'
                      ? 'isolation'
                      : 'accessory') as UserBlock['type'],
                  role: ex.type === 'compound' ? 'primary' : 'accessory',
                })
              }
            />
            <EditorPopupSelect
              value={b.muscle ?? ''}
              options={[
                ...ALL_GROUPS.map((g) => ({ id: g, label: GROUP_RU[g] ?? g })),
                ...(b.muscle && !ALL_GROUPS.includes(b.muscle) ? [{ id: b.muscle, label: b.muscle }] : []),
              ]}
              onChange={(v) => updateBlock(bi, { muscle: v })}
              ariaLabel="Мышца упражнения"
              title="Мышца (группа)"
              placeholder="Мышца"
              buttonStyle={{ width: 90, minWidth: 90 }}
            />
            <button
              className="bb-block-expand"
              type="button"
              onClick={() => {
                const next = expandedBlock === bi ? null : bi;
                setExpandedBlock(next);
                reportExpanded(next != null);
              }}
              aria-expanded={expandedBlock === bi}
            >
              {expandedBlock === bi ? '▲ Детали' : '▼ Детали'}
            </button>
          </div>
          {movePicker === bi && otherSessions && otherSessions.length > 0 && onMoveBlock && (
            <div
              style={{
                display: 'flex',
                gap: 4,
                flexWrap: 'wrap',
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid rgba(0,230,138,0.2)',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 10, color: 'var(--accent, #00e68a)', fontWeight: 700 }}>↗ Переместить в:</span>
              {otherSessions.map((os) => (
                <button
                  key={os.idx}
                  onClick={() => {
                    onMoveBlock(bi, os.idx);
                    setMovePicker(null);
                    const wasExpanded = expandedBlockRef.current != null;
                    setExpandedBlock(null);
                    if (wasExpanded) reportExpanded(false);
                  }}
                  style={{
                    ...BTN_GHOST,
                    padding: '4px 8px',
                    fontSize: 10,
                    minHeight: 32,
                    borderColor: 'rgba(0,230,138,0.25)',
                    color: 'var(--accent, #00e68a)',
                  }}
                >
                  {os.name}
                </button>
              ))}
              <button
                onClick={() => setMovePicker(null)}
                style={{
                  padding: '3px 8px',
                  borderRadius: 6,
                  fontSize: 10,
                  border: 'none',
                  background: 'transparent',
                  color: DIM,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          )}

          {/* Схема подходов — отдельной строкой, чтобы ряд с упражнением не был перегружен */}
          <SetEditor
            sets={b.sets}
            onChange={(sets) => updateBlock(bi, { sets })}
            muscle={b.muscle}
            exerciseName={b.exerciseName}
            workMax={(loadTrainingProfile().workMax ?? {}) as Record<string, number>}
          />

          {/* Авто-разминка для compound с заданным весом — единый канон warmup-ramp.engine */}
          {b.type === 'compound' &&
            b.sets[0]?.weight &&
            b.sets[0].weight > 0 &&
            (() => {
              const w = b.sets[0].weight;
              const warmup = activeRampRows(w);
              return (
                <div
                  style={{
                    display: 'flex',
                    gap: 4,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    padding: '4px 0',
                    borderTop: '1px dashed rgba(255,255,255,0.06)',
                  }}
                >
                  <span style={{ fontSize: 10, color: 'var(--warning, #f59e0b)', fontWeight: 700 }}>🔥 Разминка:</span>
                  {warmup.map((wu, i) => (
                    <span key={i} style={{ fontSize: 10, color: DIM }}>
                      {wu.bar ? `гриф ${wu.load}кг×${wu.reps}` : `${wu.load}кг×${wu.reps}`}
                      {i < warmup.length - 1 ? ' → ' : ''}
                    </span>
                  ))}
                  <button
                    style={{
                      marginLeft: 4,
                      fontSize: 11,
                      color: DIM,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                    onClick={() => {
                      const warmupSets = warmup.map((wu) => ({ load: wu.load, reps: wu.reps }));
                      updateBlock(bi, { warmupSets });
                    }}
                  >
                    сохранить
                  </button>
                </div>
              );
            })()}

          {/* Гид по темпу и отдыху — свернут в подсказку, не отдельный ряд */}
          {b.type === 'compound' || b.type === 'accessory'
            ? (() => {
                const ch = b.character || (b.type === 'compound' ? 'тяж' : 'памп');
                const spec = tempoFor(ch as 'тяж' | 'памп' | 'лёг', undefined, phase);
                const rest = REST_BY_CHARACTER[ch as 'тяж' | 'памп' | 'лёг'] ?? 90;
                const reps = typeof b.sets[0]?.reps === 'number' ? (b.sets[0].reps as number) : 10;
                const tut = spec.tutPerRep * reps;
                return (
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      padding: '4px 8px',
                      borderRadius: 8,
                      background: 'rgba(34,197,94,0.06)',
                      border: '1px solid rgba(34,197,94,0.12)',
                      marginTop: 2,
                    }}
                  >
                    <span style={{ fontSize: 10, color: '#22c55e', fontWeight: 750 }}>⏱</span>
                    <span style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                      темп <b style={{ color: 'var(--text, #f8fafc)' }}>{spec.notation}</b> · отдых{' '}
                      <b style={{ color: 'var(--text, #f8fafc)' }}>{rest}s</b> · TUT{' '}
                      <b style={{ color: 'var(--text, #f8fafc)' }}>~{tut}s</b>
                    </span>
                    <button
                      style={{
                        fontSize: 10,
                        color: '#22c55e',
                        background: 'rgba(34,197,94,0.12)',
                        border: '1px solid rgba(34,197,94,0.22)',
                        borderRadius: 6,
                        padding: '2px 7px',
                        cursor: 'pointer',
                        fontWeight: 700,
                      }}
                      onClick={() =>
                        updateBlock(bi, {
                          sets: b.sets.map((st) => ({ ...st, tempo: spec.notation, restSec: rest })),
                          tempoSpec: spec.notation,
                        })
                      }
                    >
                      применить
                    </button>
                  </div>
                );
              })()
            : null}

          {/* Ряд 2: комментарий + кнопки управления */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              style={{ ...IN, padding: '6px 10px', fontSize: 11, flex: '1 1 180px', minWidth: 120, minHeight: 44 }}
              value={b.note || ''}
              onChange={(e) => updateBlock(bi, { note: e.target.value })}
              placeholder="💬 Комментарий к упражнению (техника, цель, примечания)"
            />
            <input
              style={{ ...IN, padding: '6px 10px', fontSize: 10.5, flex: '1 1 140px', minWidth: 110, minHeight: 44 }}
              value={b.technique || ''}
              onChange={(e) => updateBlock(bi, { technique: e.target.value || undefined })}
              placeholder="🎯 Техника (cue): пауза, наклон, хват"
              aria-label="Техника блока (cue)"
            />
            {b.rationale && (
              <span
                style={{
                  fontSize: 10,
                  color: DIM,
                  flex: '0 0 auto',
                  maxWidth: 120,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={b.rationale}
              >
                📝
              </span>
            )}
            {/* Выбор второго упражнения для суперсета */}
            {b.supersetWith && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 6px',
                  background: 'rgba(167,139,250,0.08)',
                  borderRadius: 6,
                  border: '1px solid rgba(167,139,250,0.2)',
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>
                  ⊕ Суперсет с:
                </span>
                <ExerciseLabPicker
                  value={blocks.find((bl) => bl.id === b.supersetWith)?.exerciseName || ''}
                  muscle={b.muscle}
                  onSelect={(ex) => {
                    // Найти индекс партнёра и обновить его название
                    const partnerIdx = blocks.findIndex((bl) => bl.id === b.supersetWith);
                    if (partnerIdx >= 0) {
                      updateBlock(partnerIdx, { exerciseName: ex.name, muscle: ex.group || b.muscle });
                    }
                  }}
                />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <button
                aria-label="Переместить упражнение вверх"
                onClick={() => moveBlock(bi, -1)}
                disabled={bi === 0}
                title="Вверх"
                style={{
                  ...ICON_CARD_BTN,
                  opacity: bi === 0 ? 0.35 : 1,
                  width: 36,
                  height: 36,
                  minWidth: 36,
                  minHeight: 36,
                  fontSize: 11,
                }}
              >
                ▲
              </button>
              <button
                aria-label="Переместить упражнение вниз"
                onClick={() => moveBlock(bi, 1)}
                disabled={bi === blocks.length - 1}
                title="Вниз"
                style={{
                  ...ICON_CARD_BTN,
                  opacity: bi === blocks.length - 1 ? 0.35 : 1,
                  width: 36,
                  height: 36,
                  minWidth: 36,
                  minHeight: 36,
                  fontSize: 11,
                }}
              >
                ▼
              </button>
            </div>
            <button
              style={{
                ...ICON_CARD_BTN,
                color: b.supersetWith ? '#a78bfa' : 'rgba(255,255,255,0.65)',
                borderColor: b.supersetWith ? 'rgba(167,139,250,0.35)' : 'rgba(255,255,255,0.10)',
                background: b.supersetWith ? 'rgba(167,139,250,0.12)' : 'rgba(255,255,255,0.04)',
              }}
              onClick={() => (b.supersetWith ? unlinkSuperset(bi) : linkSuperset(bi))}
              title={
                b.supersetWith
                  ? 'Снять суперсет — антагонисты экономят время, но снижают макс. силу в подходе'
                  : 'Суперсет с соседним — делайте без отдыха, подходит для памп-дня'
              }
            >
              ⊕
            </button>
            <button
              aria-label="Клонировать упражнение"
              style={ICON_CARD_BTN}
              onClick={() => cloneBlock(bi)}
              title="Клонировать — копия с теми же сетами, удобно для второй недели"
            >
              ⧉
            </button>
            {b.exerciseName && (
              <button
                style={{
                  ...ICON_CARD_BTN,
                  color: substFor === bi ? '#f59e0b' : 'rgba(255,255,255,0.65)',
                  borderColor: substFor === bi ? 'rgba(245,158,11,0.35)' : 'rgba(255,255,255,0.08)',
                  background: substFor === bi ? 'rgba(245,158,11,0.12)' : 'rgba(255,255,255,0.04)',
                }}
                onClick={() => setSubstFor(substFor === bi ? null : bi)}
                title="Подобрать замену — учтёт оборудование и травмы, не меняя объём"
              >
                🔄
              </button>
            )}
            <button
              aria-label="Скопировать упражнение"
              style={{
                ...ICON_CARD_BTN,
                color: '#06b6d4',
                borderColor: 'rgba(6,182,212,0.22)',
                background: 'rgba(6,182,212,0.08)',
              }}
              onClick={() => copyBlock(bi)}
              title="Скопировать в буфер — вставите в другой день"
            >
              📋
            </button>
            <button
              aria-label="Удалить упражнение"
              style={{
                ...ICON_CARD_BTN,
                color: 'var(--danger, #ef4444)',
                borderColor: 'rgba(239,68,68,0.22)',
                background: 'rgba(239,68,68,0.08)',
              }}
              onClick={() => removeBlock(bi)}
            >
              ✕
            </button>
            {substFor === bi && substResults.length > 0 && (
              <div
                style={{
                  padding: '4px 8px',
                  marginTop: 4,
                  background: 'rgba(245,158,11,0.06)',
                  borderRadius: 6,
                  border: '1px solid rgba(245,158,11,0.18)',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}>
                  🔄 Замены для «{b.exerciseName}»:
                </div>
                {substResults.map((r, ri) => (
                  <button
                    key={ri}
                    onClick={() => applySubst(bi, r)}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '4px 6px',
                      marginBottom: 2,
                      borderRadius: 4,
                      fontSize: 10,
                      cursor: 'pointer',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: DIM_STRONG,
                    }}
                  >
                    <b>{r.exercise.name}</b> <span style={{ color: DIM, fontSize: 11 }}>({r.confidence})</span>
                    <div style={{ fontSize: 11, color: DIM }}>{r.reason}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          style={{
            ...CARD_ACTION,
            flex: 1,
            minWidth: 140,
            borderColor: 'rgba(0,230,138,0.22)',
            ...(blocks.length >= MAX_BLOCKS_PER_DAY ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
          }}
          onClick={addBlock}
          disabled={blocks.length >= MAX_BLOCKS_PER_DAY}
          title={
            blocks.length >= MAX_BLOCKS_PER_DAY
              ? `Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее, иначе программа не сохранится`
              : 'Добавить упражнение в день'
          }
        >
          <span style={{ fontSize: 16 }}>＋</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.1 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>Упражнение</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
              база/изоляция + сеты
            </span>
          </div>
        </button>
        <button
          style={{
            ...CARD_ACTION,
            flex: 1,
            minWidth: 140,
            borderColor: 'rgba(6,182,212,0.22)',
            background: 'rgba(6,182,212,0.06)',
          }}
          onClick={pasteBlock}
          title="Вставить из буфера (скопированное ранее)"
        >
          <span style={{ fontSize: 16 }}>📥</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.1 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#06b6d4' }}>Вставить</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>из буфера</span>
          </div>
        </button>
      </div>
      <MethodHint
        icon="💡"
        title="Как выбрать"
        text="База — тяжёлые 5-8 повт, RIR 1-2. Изоляция — памп 10-15, RIR 2-3. Для 2×/нед: тяжёлый день + памп день = рост без плато."
        color="#22c55e"
      />
    </div>
  );
};

/** Десятичный числовой черновик: «12.» не сбрасывается в 0, коммит на blur/Enter
 *  (или сразу при валидном числе, чтобы степперы/метрики видели значение). */
const DecimalInput: React.FC<{
  value: number | undefined;
  onChange: (value: number) => void;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  style?: React.CSSProperties;
}> = ({ value, onChange, ariaLabel, title, placeholder, style }) => {
  const [draft, setDraft] = useState(value != null ? String(value) : '');
  useEffect(() => {
    setDraft(value != null ? String(value) : '');
  }, [value]);
  const commit = () => {
    const t = draft.trim().replace(',', '.');
    const hasValue = value != null;
    if (t === '' || t === '.' || t === '-' || t === '-.') {
      // Пусто/недописано: с заданным value — вернуть прежнее значение (no-op без
      // onChange, чтобы blur не рвал undo-коалесцинг); без value (workMax нового
      // custom PL) — оставить поле пустым, не выдумывая 0.
      setDraft(hasValue ? String(value) : '');
      return;
    }
    const n = Number(t);
    if (!Number.isFinite(n)) {
      setDraft(hasValue ? String(value) : '');
      return;
    }
    // Без заданного значения отрицательный ввод (-5) не превращаем в 0: пустое
    // поле workMax не должно становиться 0 от простого blur/фокуса.
    if (!hasValue && (n < 0 || t.startsWith('-'))) {
      setDraft('');
      return;
    }
    // Вес/рабочие максимумы не бывают отрицательными: ручной ввод «-5» в number-поле
    // (минус не проходит посимвольную маску) не должен сохранять отрицательный вес.
    const clamped = Math.max(0, n);
    // Blur без фактического изменения (или «-5» → 0 при уже нулевом весе) — no-op:
    // onChange(new object) ломал бы коалесцирование undo у родителя.
    if (!hasValue || clamped !== value) onChange(clamped);
    setDraft(String(clamped));
  };
  return (
    <input
      type="number"
      inputMode="decimal"
      step="any"
      style={style}
      value={draft}
      aria-label={ariaLabel}
      title={title}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const t = raw.trim().replace(',', '.');
        if (t !== '' && /^\d*[.,]?\d*$/.test(raw.trim())) {
          const n = Number(t);
          if (Number.isFinite(n)) onChange(n);
        }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
};

const SetEditor: React.FC<{
  sets: UserSet[];
  onChange: (s: UserSet[]) => void;
  muscle?: string;
  exerciseName?: string;
  workMax?: Record<string, number>;
}> = ({ sets, onChange, muscle, exerciseName, workMax }) => {
  const { confirm } = useConfirmDialog();
  // Узкий экран (APK 412dp): строка подхода собирается в 4-колоночную сетку
  // (правила — в EDITOR_DENSITY_CSS, ProgramEditorView). Значение display дублируем
  // инлайном: jsdom не считает @media, а поведение на телефоне должно совпадать с CSS.
  const narrowEditor = useIsMobile(520);
  // Черновик строки «повторы»: набор «8-10»/«AMRAP» нельзя коммитить на каждый символ —
  // «8-» откатывался к 8, и получалось 81. В модель уходит только полное значение.
  const [repsDraft, setRepsDraft] = useState<Record<number, string>>({});
  const clearRepsDraft = (i: number) =>
    setRepsDraft((prev) => {
      if (!(i in prev)) return prev;
      const next = { ...prev };
      delete next[i];
      return next;
    });
  // Черновик %1RM: позволяет вводить 72.5 без округления к целому на каждом символе.
  const [pctDraft, setPctDraft] = useState<Record<number, string>>({});
  const clearPctDraft = (i: number) =>
    setPctDraft((prev) => {
      if (!(i in prev)) return prev;
      const next = { ...prev };
      delete next[i];
      return next;
    });
  const add = () => onChange([...sets, { reps: 10, rir: 2, weight: 0, restSec: 90 }]);
  const upd = (i: number, patch: Partial<UserSet>) => onChange(sets.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const del = (i: number) => onChange(sets.filter((_, j) => j !== i));
  const confirmDelete = async (i: number) => {
    if (sets.length === 1) {
      const ok = await confirm({
        title: 'Удалить последний сет?',
        message: 'Блок останется без сетов (можно добавить заново).',
        confirmLabel: 'Удалить',
        danger: true,
      });
      if (!ok) return;
    }
    del(i);
  };
  // Режим веса берём из первого подхода: блок мог быть сохранён в %1RM или VBT,
  // а локальное 'kg' по умолчанию показывало килограммы и прятало поле процентов.
  // Если `weightMode` не записан (старые/импортированные блоки) — выводим из полей.
  const deriveWeightMode = (first: UserSet | undefined): 'kg' | 'pct' | 'velocity' => {
    const stored = first?.weightMode;
    if (stored === 'pct' || stored === 'velocity') return stored;
    if (stored === 'kg') return 'kg';
    if (first && typeof first.pctOf1RM === 'number') return 'pct';
    if (first && typeof (first as { velocityMs?: number }).velocityMs === 'number') return 'velocity';
    return 'kg';
  };
  const [weightMode, setWeightMode] = useState<'kg' | 'pct' | 'velocity'>(() => deriveWeightMode(sets[0]));
  // Внешнее изменение первого сета (🧮 autoCalcWeight, undo, шаблон сета, удаление сета)
  // должно переключать и видимый инпут, включая legacy-сеты без weightMode.
  const firstSetMode = sets[0]?.weightMode;
  const firstSetPct = sets[0]?.pctOf1RM;
  const firstSetVelocity = (sets[0] as { velocityMs?: number } | undefined)?.velocityMs;
  useEffect(() => {
    setWeightMode(deriveWeightMode(sets[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstSetMode, firstSetPct, firstSetVelocity]);
  const wmKey = (muscle || '').toLowerCase();
  const wm = workMax?.[wmKey] ?? workMax?.[muscle || ''] ?? 0;
  const autoCalcWeight = (setIdx: number, rir: number | undefined, reps: number) => {
    const s = sets[setIdx];
    if (!s || wm <= 0) return;
    // RIR можно очистить до «не задано» (undefined) — документированный дефолт RIR 2 → 0.92,
    // а не fallback 0.85/NaN.
    const safeRir = typeof rir === 'number' && Number.isFinite(rir) ? rir : 2;
    const pctForRir = [1.0, 0.96, 0.92, 0.88, 0.84, 0.8][Math.max(0, Math.min(5, Math.round(safeRir)))] ?? 0.85;
    const repFactor = typeof reps === 'number' ? (reps > 10 ? 0.95 : reps > 6 ? 1.0 : 1.02) : 1.0;
    const pct = pctForRir * (typeof reps === 'number' && reps <= 1 ? 1.0 : repFactor);
    const wt = Math.round((wm * pct) / 2.5) * 2.5;
    upd(setIdx, { weight: wt, weightMode: 'kg' });
    // 🧮 пишет в модель kg — синхронизируем видимый режим (иначе UI оставался в %1RM/м/с).
    setWeightMode('kg');
  };
  const autoCalcFromVelocity = (setIdx: number, velocityMs: number, weight: number) => {
    const s = sets[setIdx];
    if (!s || !velocityMs || !weight) return;
    const reps = typeof s.reps === 'number' ? s.reps : 8;
    const rir = typeof s.rir === 'number' ? s.rir : 2;
    // VBT-профиль лифта (bench/deadlift/squat-fallback) определяется по имени упражнения,
    // а не по мышечной группе: «chest»/«legs» всегда давали squat-профиль.
    const res = suggestWeightFromVelocity(exerciseName || muscle || 'squat', velocityMs, weight, { reps, rir });
    if (res) {
      upd(setIdx, { weight: res.suggested, weightMode: 'velocity' });
      // Модель переведена в м/с — переключаем и видимый инпут.
      setWeightMode('velocity');
    }
  };
  const toggleTechnique = (i: number, tech: IntensityTechnique) => {
    const s = sets[i];
    // Синхронизируем оба поля: singular `technique` (из BulkApplyCard/импорта) и
    // массив `techniques`. Удалённая техника исчезает из обоих; пусто → undefined (не 'none').
    const base = Array.from(
      new Set([
        ...((s.techniques ?? []) as IntensityTechnique[]),
        ...(s.technique && s.technique !== 'none' ? [s.technique] : []),
      ]),
    );
    const updated = base.includes(tech) ? base.filter((t) => t !== tech) : [...base, tech];
    const patch: Partial<UserSet> = { techniques: updated };
    if (updated.length > 0) patch.technique = updated[0];
    else patch.technique = undefined;
    upd(i, patch);
  };
  const hasTechnique = (s: UserSet, tech: IntensityTechnique) =>
    (s.techniques || []).includes(tech) || s.technique === tech;
  // Enter → next input (Excel-like)
  const handleEnterNext = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const form = (e.target as HTMLElement).closest('.bb-set-editor');
      if (!form) return;
      // Скрытые степперы (мобильная сетка их прячет) не должны ловить фокус.
      const inputs = (Array.from(form.querySelectorAll('input, button')) as HTMLElement[]).filter(
        (el) => el.offsetParent !== null,
      );
      const idx = inputs.indexOf(e.target as HTMLElement);
      if (idx >= 0 && idx + 1 < inputs.length) inputs[idx + 1].focus();
    }
  };
  return (
    <div className="bb-set-editor" style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '0 0 auto' }}>
      <div className="editor-sets-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div className="editor-kicker">СХЕМА ПОДХОДОВ</div>
          <div className="editor-sets-help">
            Повторы × RIR @ вес · отдых · техники{sets.some((s) => s.holdSeconds != null) ? ' · холд' : ''} · 0 кг =
            свой вес
          </div>
        </div>
        {/* PRO-3: удержание (изометрия шеи/кора). UserSet.holdSeconds был в типе
            и писался экспортом единоборств, но НЕ рендерился и НЕ редактировался:
            импортированный combat-план показывал «1×R3 @0кг» без секунд, теряя
            смысл подхода. Тумблер включает холд на всех сетах блока. */}
        <button
          type="button"
          onClick={() => {
            const on = sets.length > 0 && sets.every((s) => s.holdSeconds != null);
            onChange(
              sets.map((s) =>
                on
                  ? (() => {
                      const { holdSeconds: _drop, ...rest } = s;
                      return rest;
                    })()
                  : {
                      ...s,
                      holdSeconds: s.holdSeconds ?? 20,
                      ...(typeof s.reps === 'number' && s.reps > 1 ? { reps: 1 } : {}),
                    },
              ),
            );
          }}
          title={
            sets.length > 0 && sets.every((s) => s.holdSeconds != null)
              ? 'Убрать удержание — сеты станут обычными повторными'
              : 'Включить удержание (изометрия): повторы примут = 1, появится поле «холд, с»'
          }
          aria-pressed={sets.length > 0 && sets.every((s) => s.holdSeconds != null)}
          style={{
            fontSize: 10,
            fontWeight: 700,
            padding: '4px 8px',
            borderRadius: 8,
            cursor: 'pointer',
            minHeight: 44,
            border:
              sets.length > 0 && sets.every((s) => s.holdSeconds != null)
                ? '1px solid rgba(34,197,94,0.35)'
                : '1px solid rgba(255,255,255,0.10)',
            background:
              sets.length > 0 && sets.every((s) => s.holdSeconds != null)
                ? 'rgba(34,197,94,0.14)'
                : 'rgba(255,255,255,0.04)',
            color: sets.length > 0 && sets.every((s) => s.holdSeconds != null) ? '#22c55e' : 'rgba(255,255,255,0.60)',
          }}
        >
          ⏱ {sets.length > 0 && sets.every((s) => s.holdSeconds != null) ? 'холд вкл' : 'холд'}
        </button>
        {wm > 0 && (
          <button
            type="button"
            onClick={() => setWeightMode((m) => (m === 'kg' ? 'pct' : m === 'pct' ? 'velocity' : 'kg'))}
            style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '4px 8px',
              borderRadius: 8,
              border: weightMode !== 'kg' ? '1px solid rgba(0,230,138,0.35)' : '1px solid rgba(255,255,255,0.10)',
              background: weightMode !== 'kg' ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
              color: weightMode !== 'kg' ? '#00e68a' : 'rgba(255,255,255,0.60)',
              cursor: 'pointer',
            }}
          >
            {weightMode === 'kg' ? 'кг' : weightMode === 'pct' ? '%1RM' : 'м/с'} · сменить
          </button>
        )}
        <EditorPopupSelect
          value={sets[0]?.setKind || 'normal'}
          options={[
            { id: 'normal', label: 'сет' },
            { id: 'amrap', label: 'AMRAP' },
            { id: 'emom', label: 'EMOM' },
            { id: 'cluster', label: 'кластер' },
            { id: 'dropset', label: 'дроп' },
            { id: 'myo', label: 'myo' },
          ]}
          onChange={(v) => onChange(sets.map((s) => ({ ...s, setKind: v as UserSet['setKind'] })))}
          ariaLabel="Тип сета"
          title="Тип сета"
          buttonStyle={{ fontSize: 10, padding: '4px 8px', minHeight: 44 }}
        />
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: 'var(--text-muted, rgba(248,250,252,0.58))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 20,
            padding: '2px 8px',
          }}
        >
          {sets.length} шт.
        </span>
      </div>
      {/* Header таблицы подходов — Excel-like */}
      {sets.length > 0 && (
        <div
          className="editor-sets-table-head"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            padding: '4px 8px',
            fontSize: 10,
            fontWeight: 700,
            color: 'var(--text-faint, rgba(248,250,252,0.48))',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <span style={{ width: 22, textAlign: 'center' }}>#</span>
          <span style={{ width: 56, textAlign: 'center' }}>Повт</span>
          <span style={{ width: 50, textAlign: 'center' }}>RIR</span>
          <span style={{ width: 60, textAlign: 'center' }}>Вес кг</span>
          <span style={{ width: 52, textAlign: 'center' }}>Отдых,с</span>
          <span style={{ width: 56, textAlign: 'center' }}>Темп</span>
          {sets.some((s) => s.holdSeconds != null) && <span style={{ width: 44, textAlign: 'center' }}>Холд</span>}
          <span style={{ flex: 1 }} />
        </div>
      )}
      {sets.length > 1 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              const f = sets[0];
              if (f)
                onChange(
                  sets.map((s) => ({
                    ...s,
                    rir: f.rir,
                    tempo: f.tempo,
                    restSec: f.restSec,
                    holdSeconds: f.holdSeconds,
                    ...(f.holdSeconds != null && typeof s.reps === 'number' && s.reps > 1 ? { reps: 1 } : {}),
                  })),
                );
            }}
            style={{
              fontSize: 10,
              padding: '3px 8px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              cursor: 'pointer',
            }}
          >
            ↕ Копировать RIR/темп/отдых/холд с 1-го
          </button>
          <button
            type="button"
            onClick={() => {
              const f = sets[0];
              if (f?.weight != null) onChange(sets.map((s) => ({ ...s, weight: f.weight })));
            }}
            style={{
              fontSize: 10,
              padding: '3px 8px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              cursor: 'pointer',
            }}
          >
            ↕ Вес с 1-го
          </button>
        </div>
      )}
      {sets.map((s, i) => (
        <div
          key={i}
          style={{
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
            borderRadius: 8,
            padding: '6px 8px',
          }}
        >
          <div
            className="bb-set-row"
            data-editor-row="set"
            data-weight-mode={weightMode}
            onKeyDown={handleEnterNext}
            style={{
              display: narrowEditor ? 'grid' : 'flex',
              alignItems: 'center',
              gap: 3,
              flexWrap: 'wrap',
            }}
          >
            <span
              className="editor-set-index"
              style={{
                minWidth: 18,
                textAlign: 'center',
                fontSize: 11,
                fontWeight: 800,
                color: 'var(--text-muted, rgba(248,250,252,0.58))',
              }}
            >
              {i + 1}
            </span>
            <div
              className="bb-set-field"
              data-label="Повторы"
              style={{ display: 'flex', alignItems: 'center', gap: 2 }}
            >
              <input
                type="text"
                style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 42, minHeight: 44, textAlign: 'center' }}
                // Строка как есть: AMRAP/8-10 не должны превращаться в 0 при показе.
                value={repsDraft[i] ?? (typeof s.reps === 'number' || typeof s.reps === 'string' ? String(s.reps) : '')}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRepsDraft((prev) => ({ ...prev, [i]: raw }));
                  // Коммитим только полное значение: иначе «8-» → 8, «8-1» → 81.
                  if (isRepsInputComplete(raw)) upd(i, { reps: parseRepsInput(raw, s.reps) });
                }}
                onBlur={() => clearRepsDraft(i)}
                title="повторения (число, AMRAP или диапазон 8-10)"
                placeholder="повт"
                aria-label={`Повторения подхода ${i + 1}`}
              />
              <div className="bb-set-steppers" style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <button
                  type="button"
                  data-editor-stepper="reps-up"
                  onClick={() => {
                    clearRepsDraft(i);
                    const cur = typeof s.reps === 'number' ? s.reps : 10;
                    upd(i, { reps: Math.min(100, cur + 1) });
                  }}
                  style={{
                    width: 18,
                    height: 14,
                    fontSize: 8,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  ▲
                </button>
                <button
                  type="button"
                  data-editor-stepper="reps-down"
                  onClick={() => {
                    clearRepsDraft(i);
                    const cur = typeof s.reps === 'number' ? s.reps : 10;
                    upd(i, { reps: Math.max(1, cur - 1) });
                  }}
                  style={{
                    width: 18,
                    height: 14,
                    fontSize: 8,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  ▼
                </button>
              </div>
            </div>
            <span className="bb-set-sep" style={{ fontSize: 11, color: DIM }}>
              ×
            </span>
            <div className="bb-set-field" data-label="RIR" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <NumericDraftInput
                style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 38, minHeight: 44, textAlign: 'center' }}
                value={s.rir}
                min={0}
                max={5}
                integer
                live
                emptyTo="undefined"
                onCommit={(v) => upd(i, { rir: v })}
                title="RIR: повторения в запасе (≈ ±1 повтор)"
                placeholder="RIR"
                ariaLabel={`RIR подхода ${i + 1}`}
                inputMode="numeric"
              />
              <div className="bb-set-steppers" style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <button
                  type="button"
                  data-editor-stepper="rir-up"
                  onClick={() => upd(i, { rir: Math.min(5, (s.rir ?? 2) + 1) })}
                  style={{
                    width: 16,
                    height: 14,
                    fontSize: 8,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  ▲
                </button>
                <button
                  type="button"
                  data-editor-stepper="rir-down"
                  onClick={() => upd(i, { rir: Math.max(0, (s.rir ?? 2) - 1) })}
                  style={{
                    width: 16,
                    height: 14,
                    fontSize: 8,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  ▼
                </button>
              </div>
            </div>
            <span className="bb-set-sep" style={{ fontSize: 11, color: DIM }}>
              @
            </span>
            {weightMode === 'pct' ? (
              <div
                className="bb-set-field bb-set-field--pct"
                data-label="%1RM"
                style={{ display: 'flex', alignItems: 'center', gap: 2 }}
              >
                <input
                  type="number"
                  style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 38, minHeight: 44, textAlign: 'center' }}
                  value={pctDraft[i] ?? (s.pctOf1RM != null ? String(Math.round(s.pctOf1RM * 10000) / 100) : '')}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setPctDraft((prev) => ({ ...prev, [i]: raw }));
                    const v = parseFloat(raw.replace(',', '.'));
                    if (!isNaN(v) && v >= 0 && v <= 200)
                      upd(i, {
                        pctOf1RM: v / 100,
                        weightMode: 'pct',
                        // Без рабочего максимума вес не пересчитываем: иначе 80% от 0
                        // молча обнуляли сохранённый кг.
                        ...(wm > 0 ? { weight: Math.round((wm * v) / 100 / 2.5) * 2.5 } : {}),
                      });
                  }}
                  onBlur={() => clearPctDraft(i)}
                  title="% от 1ПМ"
                  placeholder="%"
                  aria-label={`Процент от 1ПМ подхода ${i + 1}`}
                />
                <span style={{ fontSize: 11, color: DIM }}>%→</span>
              </div>
            ) : weightMode === 'velocity' ? (
              <div
                className="bb-set-field bb-set-field--pct"
                data-label="Скорость, м/с"
                style={{ display: 'flex', alignItems: 'center', gap: 2 }}
              >
                <NumericDraftInput
                  step={0.05}
                  style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 44, minHeight: 44, textAlign: 'center' }}
                  value={s.velocityMs ?? undefined}
                  min={0}
                  max={5}
                  live
                  emptyTo="undefined"
                  onCommit={(v) => upd(i, { velocityMs: v, weightMode: 'velocity' })}
                  title="скорость м/с (VBT)"
                  placeholder="м/с"
                  ariaLabel={`Скорость подхода ${i + 1}`}
                />
                <button
                  type="button"
                  onClick={() => autoCalcFromVelocity(i, (s as any).velocityMs ?? 0.6, s.weight ?? 0)}
                  style={{
                    fontSize: 9,
                    padding: '3px 6px',
                    borderRadius: 6,
                    border: '1px solid rgba(96,165,250,0.25)',
                    background: 'rgba(96,165,250,0.12)',
                    color: '#60a5fa',
                    cursor: 'pointer',
                  }}
                >
                  VBT→кг
                </button>
              </div>
            ) : null}
            <div
              className="bb-set-field bb-set-field--weight"
              data-label="Вес, кг"
              style={{ display: 'flex', alignItems: 'center', gap: 2 }}
            >
              <DecimalInput
                style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 46, minHeight: 44, textAlign: 'center' }}
                value={s.weight ?? 0}
                onChange={(v) => upd(i, { weight: v, weightMode: 'kg' } as any)}
                title="вес (кг)"
                ariaLabel={`Вес подхода ${i + 1} в килограммах`}
                placeholder="кг"
              />
              <div
                className="bb-set-steppers bb-set-steppers--weight"
                style={{ display: 'flex', flexDirection: 'column', gap: 1 }}
              >
                <button
                  type="button"
                  data-editor-stepper="weight-up"
                  onClick={() => upd(i, { weight: Math.round(((s.weight ?? 0) + 2.5) / 2.5) * 2.5 })}
                  style={{
                    width: 16,
                    height: 14,
                    fontSize: 7,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  +2.5
                </button>
                <button
                  type="button"
                  data-editor-stepper="weight-down"
                  onClick={() => upd(i, { weight: Math.max(0, Math.round(((s.weight ?? 0) - 2.5) / 2.5) * 2.5) })}
                  style={{
                    width: 16,
                    height: 14,
                    fontSize: 8,
                    lineHeight: 1,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                  }}
                >
                  −2.5
                </button>
              </div>
            </div>
            {typeof s.weight === 'number' && s.weight > 20 && (
              <span
                className="bb-set-plates"
                title="Блины на сторону (штанга 20кг)"
                style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', minWidth: 48, textAlign: 'center' }}
              >
                {(() => {
                  try {
                    const p = calcPlates(s.weight);
                    return p.perSide.length ? p.perSide.join('+') : '—';
                  } catch {
                    return '';
                  }
                })()}{' '}
              </span>
            )}
            {wm > 0 && typeof s.reps === 'number' && (
              <button
                className="bb-set-calc"
                style={{
                  border: 'none',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  color: ACCENT,
                  cursor: 'pointer',
                  fontSize: 11,
                  padding: '4px 6px',
                  borderRadius: 4,
                  fontWeight: 700,
                  minHeight: 44,
                }}
                onClick={() => autoCalcWeight(i, s.rir ?? 2, s.reps as number)}
                title="Рассчитать вес из %1RM"
                aria-label="calc"
              >
                🧮
              </button>
            )}
            <div
              className="bb-set-field bb-set-field--rest"
              data-label="Отдых, с"
              style={{ display: 'flex', alignItems: 'center', gap: 2 }}
            >
              <NumericDraftInput
                style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 40, minHeight: 44, textAlign: 'center' }}
                value={s.restSec ?? 90}
                min={0}
                max={3600}
                step={15}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) upd(i, { restSec: v });
                }}
                title="отдых (сек, до 3600)"
                placeholder="отд"
                ariaLabel="Отдых в секундах"
                inputMode="numeric"
              />
              <span style={{ fontSize: 11, color: DIM }}>с</span>
            </div>
            <input
              type="text"
              className="bb-set-tempo"
              style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 56, minHeight: 44 }}
              value={s.tempo || ''}
              onChange={(e) => upd(i, { tempo: e.target.value })}
              placeholder="2-1-1-0"
              title="Темп (2-1-1-0)"
              aria-label="Темп"
            />
            {s.holdSeconds != null && (
              <>
                <NumericDraftInput
                  className="bb-set-hold"
                  style={{ ...IN, padding: '4px 6px', fontSize: 11, width: 42, minHeight: 44, textAlign: 'center' }}
                  value={s.holdSeconds}
                  min={3}
                  max={120}
                  integer
                  live
                  onCommit={(v) => {
                    if (v !== undefined) upd(i, { holdSeconds: v });
                  }}
                  title="Удержание (сек) — изометрия шеи/кора"
                  placeholder="сек"
                  ariaLabel={`Удержание подхода ${i + 1} в секундах`}
                  inputMode="numeric"
                />
                <span className="bb-set-hold-unit" style={{ fontSize: 10, color: '#22c55e', fontWeight: 700 }}>
                  с
                </span>
              </>
            )}
            <button
              className="bb-set-delete"
              style={{
                border: 'none',
                background: 'rgba(239,68,68,0.08)',
                color: 'var(--danger, #ef4444)',
                cursor: 'pointer',
                fontSize: 11,
                padding: '4px 8px',
                minHeight: 32,
                borderRadius: 6,
                borderWidth: 0,
              }}
              onClick={() => confirmDelete(i)}
              title="Удалить подход"
            >
              ✕
            </button>
          </div>
          <div
            className="editor-techniques"
            style={{
              display: 'flex',
              gap: 4,
              marginTop: 6,
              flexWrap: 'wrap',
              padding: '6px 8px',
              borderRadius: 8,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <span
              className="editor-techniques-label"
              style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}
            >
              Техники:
            </span>
            {(['drop_set', 'myo_reps', 'pause_rep', 'rest_pause', 'mechanical_drop'] as IntensityTechnique[]).map(
              (tech) => {
                const active = hasTechnique(s, tech);
                const lbl: Record<string, string> = {
                  drop_set: '↓DRP',
                  myo_reps: 'MYO',
                  pause_rep: 'PRS',
                  rest_pause: 'RP',
                  mechanical_drop: 'MD',
                };
                const titleMap: Record<string, string> = {
                  drop_set: 'Дроп-сет: досет со сниженным весом',
                  myo_reps: 'Мио-репсы: мини-сеты после отказа',
                  pause_rep: 'Пауза-повтор: пауза в растянутой позиции',
                  rest_pause: 'Отдых-пауза: короткие паузы внутри подхода',
                  mechanical_drop: 'Механический дроп: смена положения/упражнения',
                };
                const clr: Record<string, string> = {
                  drop_set: '#f59e0b',
                  myo_reps: '#a78bfa',
                  pause_rep: '#22c55e',
                  rest_pause: '#3b82f6',
                  mechanical_drop: '#ef4444',
                };
                return (
                  <button
                    key={tech}
                    type="button"
                    data-technique={tech}
                    aria-pressed={active}
                    title={titleMap[tech]}
                    onClick={() => toggleTechnique(i, tech)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: active ? `1px solid ${clr[tech]}` : '1px solid rgba(255,255,255,0.08)',
                      background: active ? `${clr[tech]}20` : 'transparent',
                      color: active ? clr[tech] : DIM,
                      minHeight: 44,
                    }}
                  >
                    {lbl[tech]}
                  </button>
                );
              },
            )}
          </div>
          {hasTechnique(s, 'drop_set') && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 3,
                marginTop: 4,
                paddingTop: 4,
                borderTop: '1px dashed rgba(255,255,255,0.1)',
              }}
            >
              <span style={{ fontSize: 11, color: 'var(--warning, #f59e0b)', fontWeight: 700 }}>↓ Дроп:</span>
              <DecimalInput
                style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 40, minHeight: 44 }}
                value={s.dropWeight ?? 0}
                onChange={(v) => upd(i, { dropWeight: v })}
                placeholder="вес"
              />
              <span style={{ fontSize: 11, color: DIM }}>×</span>
              <NumericDraftInput
                style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 34, minHeight: 44 }}
                value={s.dropReps ?? 0}
                min={0}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) upd(i, { dropReps: v });
                }}
                placeholder="повт"
                ariaLabel="Drop повторения"
                inputMode="numeric"
              />
            </div>
          )}
          {hasTechnique(s, 'myo_reps') && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 3,
                marginTop: 4,
                paddingTop: 4,
                borderTop: '1px dashed rgba(255,255,255,0.1)',
              }}
            >
              <span style={{ fontSize: 11, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>Мини:</span>
              <NumericDraftInput
                style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 34, minHeight: 44 }}
                value={s.miniReps ?? 0}
                min={0}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) upd(i, { miniReps: v });
                }}
                placeholder="повт"
                ariaLabel="Mini повторения"
                inputMode="numeric"
              />
              <span style={{ fontSize: 11, color: DIM }}>отд</span>
              <NumericDraftInput
                style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 40, minHeight: 44 }}
                value={s.miniRestSec ?? 15}
                min={0}
                max={120}
                step={5}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) upd(i, { miniRestSec: v });
                }}
                placeholder="с"
                ariaLabel="Мини-отдых в секундах"
                inputMode="numeric"
              />
              <span style={{ fontSize: 11, color: DIM }}>с</span>
            </div>
          )}
          {hasTechnique(s, 'pause_rep') && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 3,
                marginTop: 4,
                paddingTop: 4,
                borderTop: '1px dashed rgba(255,255,255,0.1)',
              }}
            >
              <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 700 }}>Пауза:</span>
              <NumericDraftInput
                style={{ ...IN, padding: '3px 4px', fontSize: 11, width: 36, minHeight: 44 }}
                value={s.pauseSec ?? 2}
                min={0}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) upd(i, { pauseSec: v });
                }}
                placeholder="сек"
                ariaLabel="Паза секунды"
                inputMode="numeric"
              />
            </div>
          )}
        </div>
      ))}
      <button
        style={{
          ...CARD_ACTION,
          alignSelf: 'flex-start',
          borderColor: 'rgba(0,230,138,0.22)',
          padding: '8px 12px',
          minHeight: 44,
        }}
        onClick={add}
      >
        <span style={{ fontSize: 14, color: 'var(--accent, #00e68a)' }}>＋</span>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent, #00e68a)' }}>Добавить подход</span>
        <span style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>RIR/вес/отдых</span>
      </button>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          marginTop: 6,
          paddingTop: 6,
          borderTop: '1px solid rgba(255,255,255,0.05)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>
            📋 Шаблоны сетов
          </span>
          <span style={{ fontSize: 10, color: DIM }}>карточки — 1 клик применит</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 6 }}>
          {Object.entries(SET_TEMPLATES)
            .slice(0, 5)
            .map(([key, tmpl]) => (
              <button
                key={key}
                title={'Применить: ' + key + ` — ${tmpl.sets}×${tmpl.reps} RIR${tmpl.rir} отдых ${tmpl.rest}с`}
                style={{
                  ...CARD_BTN,
                  minHeight: 56,
                  padding: '8px 10px',
                  borderColor: 'rgba(167,139,250,0.18)',
                  background: 'rgba(167,139,250,0.06)',
                }}
                onClick={() => {
                  // Шаблон меняет схему, но не режим веса: %1RM/кг из первого сета
                  // переносим, иначе «AMRAP» и проценты молча терялись.
                  const base = sets[0];
                  const weightMode = base?.weightMode;
                  const pctOf1RM = base?.pctOf1RM;
                  const nextSets = Array.from({ length: tmpl.sets }, () => ({
                    reps: tmpl.reps,
                    rir: tmpl.rir,
                    restSec: tmpl.rest,
                    weight: base?.weight ?? 0,
                    ...(weightMode ? { weightMode } : {}),
                    ...(typeof pctOf1RM === 'number' ? { pctOf1RM } : {}),
                  }));
                  onChange(nextSets);
                  // Видимый режим пересчитываем по созданным сетам: ручное переключение
                  // (kg→%1RM, не записанное в модель) не должно остаться после шаблона.
                  setWeightMode(deriveWeightMode(nextSets[0]));
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>{key}</span>
                <span style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                  {tmpl.sets}×{tmpl.reps} · RIR{tmpl.rir}
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};

/* ─── ПЛ-редактор: immutable-цикл + оверлей / custom-цикл с полным редактированием ─── */

const LIFT_OPTS: Array<{ id: PLExercise['lift']; label: string }> = [
  { id: 'squat', label: 'Присед' },
  { id: 'bench', label: 'Жим' },
  { id: 'dead', label: 'Тяга' },
  { id: 'accessory', label: 'Подсобка' },
];
const PHASE_OPTS: Array<{ id: PLWeek['phase']; label: string }> = [
  { id: 'accumulation', label: 'Накопление' },
  { id: 'intensification', label: 'Интенсификация' },
  { id: 'deload', label: 'Разгрузка' },
  { id: 'peaking', label: 'Пик' },
];

/** Строковый черновик %1RM: коммит/кламп по blur/Enter, а не на каждый символ
 *  (иначе ввод «75» превращался в 7→30→305→110). */
const PLPctInput: React.FC<{
  value: number;
  label: string;
  style?: React.CSSProperties;
  onCommit: (pct: number) => void;
}> = ({ value, label, style, onCommit }) => {
  const fmt = (v: number) => String(Math.round(v * 10000) / 100);
  const [draft, setDraft] = useState(fmt(value));
  useEffect(() => {
    setDraft(fmt(value));
  }, [value]);
  const commit = () => {
    const trimmed = draft.trim();
    if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
      setDraft(fmt(value));
      return;
    }
    const num = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(num)) {
      setDraft(fmt(value));
      return;
    }
    const pct = Math.max(0.3, Math.min(1.1, num / 100));
    setDraft(fmt(pct));
    if (Math.abs(pct - value) > 1e-9) onCommit(pct);
  };
  return (
    <input
      aria-label={label}
      type="number"
      style={style}
      value={draft}
      min={30}
      max={110}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
};

const PLSetEditor: React.FC<{
  sets: PLSet[];
  lift: PLExercise['lift'];
  workMax: PLProgramBody['workMax'];
  onChange: (s: PLSet[]) => void;
}> = ({ sets, lift, workMax, onChange }) => {
  const addSet = () => onChange([...sets, { pct: 0.7, reps: 5, sets: 3, rir: 2 }]);
  const updSet = (i: number, patch: Partial<PLSet>) => onChange(sets.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const removeSet = (i: number) => onChange(sets.filter((_, j) => j !== i));
  // Accessory exercises have no competition-lift 1RM; calcWLogic returns null
  // for them and the editor keeps their manually entered weight.
  const calcW = (pct: number) => calcWLogic(pct, lift, workMax);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {sets.map((s, i) => {
        const w = calcW(s.pct);
        return (
          <div key={i} style={{ background: 'rgba(167,139,250,0.10)', borderRadius: 8, padding: '6px 8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 10, color: DIM, fontWeight: 700 }}>%1RM</span>
              <PLPctInput
                value={s.pct}
                label="Процент от 1ПМ"
                style={{ ...IN, padding: '5px 7px', fontSize: 11, width: 56, minHeight: 44 }}
                onCommit={(pct) => updSet(i, { pct })}
              />
              {w != null && (
                <span style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>→ {w}кг</span>
              )}
              <span style={{ fontSize: 10, color: DIM }}>×</span>
              <NumericDraftInput
                ariaLabel="Повторения"
                style={{ ...IN, padding: '5px 7px', fontSize: 11, width: 46, minHeight: 44 }}
                value={s.reps}
                min={1}
                max={100}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) updSet(i, { reps: v });
                }}
                placeholder="повт"
              />
              <span style={{ fontSize: 10, color: DIM }}>повт</span>
              <NumericDraftInput
                ariaLabel="Количество подходов"
                style={{ ...IN, padding: '5px 7px', fontSize: 11, width: 48, minHeight: 44 }}
                value={s.sets}
                min={1}
                max={30}
                integer
                live
                onCommit={(v) => {
                  if (v !== undefined) updSet(i, { sets: v });
                }}
                placeholder="сетов"
              />
              <span style={{ fontSize: 10, color: DIM }}>сетов</span>
              <label
                style={{ fontSize: 10, color: DIM, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 2 }}
              >
                RIR{' '}
                <NumericDraftInput
                  ariaLabel="RIR"
                  style={{ ...IN, padding: '5px 7px', fontSize: 11, width: 42, minHeight: 44 }}
                  value={s.rir}
                  min={0}
                  max={5}
                  integer
                  live
                  emptyTo="undefined"
                  onCommit={(v) => updSet(i, { rir: v })}
                  placeholder="2"
                  inputMode="numeric"
                />
              </label>
              <button
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--danger, #ef4444)',
                  cursor: 'pointer',
                  fontSize: 11,
                  padding: '4px 8px',
                  minHeight: 44,
                  marginLeft: 'auto',
                }}
                onClick={() => removeSet(i)}
              >
                ✕
              </button>
            </div>
          </div>
        );
      })}
      <button
        style={{
          ...CARD_ACTION,
          alignSelf: 'flex-start',
          borderColor: 'rgba(167,139,250,0.22)',
          background: 'rgba(167,139,250,0.06)',
          padding: '8px 12px',
        }}
        onClick={addSet}
      >
        <span style={{ fontSize: 14, color: 'var(--accent-purple, #a78bfa)' }}>＋</span>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>Сет</span>
        <span style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>%×повт×RIR</span>
      </button>
    </div>
  );
};

const ArmEditor: React.FC<{ body: ArmProgramBody; onChange: (b: ArmProgramBody) => void; level: string }> = ({
  body,
  onChange,
  level,
}) => (
  <BBEditor
    body={body as unknown as BBProgramBody}
    level={level}
    allowMevCalibration={false}
    onChange={(next) => onChange({ ...next, direction: 'arm' } as ArmProgramBody)}
  />
);

/** Подпись дня ПЛ: «День N · Имя» (или просто «День N», если имя пустое/совпадает). */
function plDayLabel(day: Pick<PLDay, 'name'> | undefined, index: number): string {
  const fallback = `День ${index + 1}`;
  const name = (day?.name ?? '').trim();
  return !name || name === fallback ? fallback : `${fallback} · ${name}`;
}

/** MIME-типы drag-and-drop ПЛ-редактора: отдельные от BB, чтобы вложенные drop'ы не путались. */
const PL_WEEK_DRAG_MIME = 'application/x-pl-week-index';
const PL_DAY_DRAG_MIME = 'application/x-pl-day-index';
const PL_EXERCISE_DRAG_MIME = 'application/x-pl-exercise-index';

/** Индексы из dataTransfer (`wi:di:ei`); null — чужая/битая строка. */
function parsePlDragPayload(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const segments = raw.split(':');
  // Только непустые десятичные целые без знака/пробелов: `"1:"` или `"0x1"` — битые.
  if (segments.some((part) => !/^\d+$/.test(part))) return null;
  const parts = segments.map((part) => Number(part));
  if (parts.some((n) => !Number.isSafeInteger(n))) return null;
  return parts;
}

const PLEditor: React.FC<{ body: PLProgramBody; onChange: (b: PLProgramBody) => void }> = ({ body, onChange }) => {
  const { confirm } = useConfirmDialog();
  const bodyRef = React.useRef(body);
  bodyRef.current = body;
  const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const cycle = useMemo(() => getReferencedCycle({ ...createBlank('pl'), pl: body }), [body.sourceCycleId]);
  // Невалидный legacy dayOfWeek (9/NaN) показываем как канон по индексу, а не «—»/пусто:
  // расписание и ICS уже нормализуют его в канон, UI не должен расходиться с данными.
  const validDowOr = (value: unknown, index: number): number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6
      ? value
      : trainingDayForIndex(index);
  const set = (patch: Partial<PLProgramBody>) => onChange({ ...bodyRef.current, ...patch });
  // «Свой цикл» = нет ссылки на LMS-цикл ИЛИ ссылка протухла (цикл не найден):
  // в этом случае редактируем customWeeks-фолбэк, а не показываем «пустую программу».
  const hasReferencedCycle = !!body.sourceCycleId && !!cycle;
  const isCustom = !hasReferencedCycle;

  /** Перейти на свой custom-ПЛ с нуля: неделя/день-стартер + расписание под них. */
  const startCustomCycle = () => {
    const customWeeks: PLWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День 1',
            dayOfWeek: 0,
            exercises: [
              {
                name: 'Присед',
                lift: 'squat',
                muscle: 'legs',
                sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }],
              },
            ],
          },
        ],
      },
    ];
    // Расписание пересобираем под новый custom-цикл: старый LMS-график (или пустой)
    // не соответствует одному дню новой недели.
    set({ sourceCycleId: null, customWeeks, schedule: buildPlSchedule(customWeeks) });
  };

  // ── Custom PL: fully editable weeks/days/exercises ──
  const [expandedWeek, setExpandedWeek] = useState<number | null>(null);
  // День-цель для «Слабых точек» и «Быстрого добавления» (неделя = expandedWeek ?? 0;
  // индекс клампится по числу дней выбранной недели — недели могут быть разной ширины).
  const [plTargetDayIdx, setPlTargetDayIdx] = useState(0);
  // Быстрое добавление упражнений в ПЛ-день (как в ББ-редакторе): чип группы / поиск,
  // порция QUICK_ADD_PAGE + «Показать ещё».
  const [plQuickGroup, setPlQuickGroup] = useState<string | null>(null);
  const [plQuickSearch, setPlQuickSearch] = useState('');
  const [plQuickLimit, setPlQuickLimit] = useState(QUICK_ADD_PAGE);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);
  const [weakNotice, setWeakNotice] = useState<string | null>(null);
  const plQuickSearching = plQuickSearch.trim().length > 0;
  const plQuickBase = useMemo<QuickAddExercise[]>(() => {
    // Без выбранной группы поиск идёт по всему каталогу («Общее»).
    const key = plQuickGroup ?? (plQuickSearching ? 'full' : null);
    if (!key) return [];
    try {
      return quickAddExercisesForGroup(key, loadTrainingProfile());
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plQuickGroup, plQuickSearching]);
  const plQuickExercises = useMemo<QuickAddExercise[]>(() => {
    const q = plQuickSearch.toLowerCase().trim();
    return q ? plQuickBase.filter((e) => e.name.toLowerCase().includes(q)) : plQuickBase;
  }, [plQuickBase, plQuickSearch]);
  const plQuickVisible = plQuickExercises.slice(0, plQuickLimit);
  // Смена раскрытой недели — прежние уведомления о добавлении уже не про неё.
  React.useEffect(() => {
    setQuickNotice(null);
    setWeakNotice(null);
  }, [expandedWeek]);

  const addWeek = () => {
    const current = bodyRef.current;
    const weeks = [...(current.customWeeks ?? [])];
    // Та же граница, что в валидаторе: 53-я неделя делает программу несохраняемой.
    if (weeks.length >= MAX_WEEKS_PER_PROGRAM) return;
    const n = weeks.length + 1;
    // Структура дней (имена/день недели) — как в первой неделе, чтобы новая
    // неделя не выбивалась из meta.daysPerWeek одним пустым днём.
    const templateDays = weeks[0]?.days ?? [];
    const days: PLDay[] = templateDays.length
      ? templateDays.map((d) => ({ name: d.name, dayOfWeek: d.dayOfWeek, exercises: [] }))
      : [{ name: 'День 1', dayOfWeek: 0, exercises: [] }];
    weeks.push({
      week: n,
      phase: 'accumulation',
      deload: false,
      days,
    });
    set({
      customWeeks: weeks,
      schedule: buildPlSchedule(weeks),
    });
    setExpandedWeek(n - 1);
  };
  const removeWeek = async (wi: number) => {
    const week = bodyRef.current.customWeeks?.[wi];
    if (!week) return;
    const days = week.days?.length ?? 0;
    const exercises = (week.days ?? []).reduce((n, d) => n + (d.exercises?.length ?? 0), 0);
    const sets = (week.days ?? []).reduce(
      (n, d) => n + (d.exercises ?? []).reduce((m, e) => m + (e.sets?.length ?? 0), 0),
      0,
    );
    const ok = await confirm({
      title: `Удалить неделю ${week.week}?`,
      message: `Будет потеряно: ${days} дн., ${exercises} упр., ${sets} подх. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const weeks = bodyRef.current.customWeeks?.filter((_, i) => i !== wi).map((w, i) => ({ ...w, week: i + 1 })) ?? [];
    set({
      customWeeks: weeks,
      schedule: buildPlSchedule(weeks),
    });
    setExpandedWeek(weeks.length === 0 ? null : Math.min(wi, weeks.length - 1));
  };
  const cloneWeek = (wi: number) => {
    const current = bodyRef.current;
    const src = current.customWeeks?.[wi];
    if (!src) return;
    const weeks = [...(current.customWeeks ?? [])];
    if (weeks.length >= MAX_WEEKS_PER_PROGRAM) return;
    const cloned: PLWeek = {
      week: weeks.length + 1,
      ...withPhaseFlags(src, {}),
      // Делод-протокол уже применён к исходной неделе — копия не должна повторно
      // урезать подходы при повторном переключении deload (`deloadApplied`).
      ...(src.deloadApplied != null ? { deloadApplied: src.deloadApplied } : {}),
      days: src.days.map((d) => ({
        name: d.name,
        dayOfWeek: d.dayOfWeek,
        exercises: d.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })),
      })),
    };
    set({
      customWeeks: [...weeks, cloned],
      schedule: buildPlSchedule([...weeks, cloned]),
    });
    setExpandedWeek(weeks.length);
  };
  const updateWeek = (wi: number, patch: Partial<PLWeek>) => {
    const current = bodyRef.current.customWeeks?.[wi];
    if (!current) return;
    const phaseFlags = withPhaseFlags(current, patch);
    const wasDeload = current.deload || current.phase === 'deload';
    let nextWeek: PLWeek = { ...current, ...patch, ...phaseFlags };
    // Включение делода применяет протокол ровно один раз; выключение только снимает флаги,
    // повторное включение не режет подходы второй раз (`deloadApplied`).
    if (!wasDeload && phaseFlags.deload === true && !current.deloadApplied) {
      nextWeek = {
        ...nextWeek,
        deloadApplied: true,
        days: (nextWeek.days ?? []).map((day) => ({
          ...day,
          exercises: applyPlDeloadProtocol(day.exercises ?? []),
        })),
      };
    }
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) => (i === wi ? nextWeek : w));
    // Если патч затронул дни недели (структуру), плоское расписание пересобираем.
    set({
      customWeeks: weeks,
      ...('days' in patch ? { schedule: buildPlSchedule(weeks) } : {}),
    });
  };
  const updateDay = (wi: number, di: number, patch: Partial<PLDay>) => {
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi ? { ...w, days: w.days.map((d, j) => (j === di ? { ...d, ...patch } : d)) } : w,
    );
    set({
      customWeeks: weeks,
      // buildPlSchedule зависит только от состава дней и dayOfWeek (не от имени и
      // упражнений): пересобираем расписание только когда патч меняет день недели.
      ...('dayOfWeek' in patch ? { schedule: buildPlSchedule(weeks) } : {}),
    });
  };
  const addDay = (wi: number) => {
    const currentWeek = bodyRef.current.customWeeks?.[wi];
    // 8-й день недели делает meta.daysPerWeek/runtime несогласованными — не создаём.
    if (!currentWeek || currentWeek.days.length >= MAX_SESSIONS_PER_WEEK) return;
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: [
              ...w.days,
              { name: 'День ' + (w.days.length + 1), dayOfWeek: firstFreeTrainingDay(w.days), exercises: [] },
            ],
          }
        : w,
    );
    set({
      customWeeks: weeks,
      schedule: buildPlSchedule(weeks),
    });
  };
  const removeDay = async (wi: number, di: number) => {
    const week = bodyRef.current.customWeeks?.[wi];
    const day = week?.days?.[di];
    if (!week || !day) return;
    const exercises = day.exercises?.length ?? 0;
    const sets = (day.exercises ?? []).reduce((m, e) => m + (e.sets?.length ?? 0), 0);
    const ok = await confirm({
      title: `Удалить день «${day.name || 'День'}»?`,
      message: `Будет потеряно: ${exercises} упр., ${sets} подх. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi ? { ...w, days: w.days.filter((_, j) => j !== di) } : w,
    );
    set({
      customWeeks: weeks,
      schedule: buildPlSchedule(weeks),
    });
  };
  /** Копия custom-ПЛ дня в другую неделю + пересборка плоского расписания. */
  const copyDayToWeek = (wi: number, di: number, toWi: number) => {
    const current = bodyRef.current;
    const source = current.customWeeks ?? [];
    const weeks = copyPlDayToWeek(source, wi, di, toWi);
    if (weeks === source) return;
    set({
      customWeeks: weeks,
      // Один канон расписания: fallback дня = trainingDayForIndex, как у DayOfWeekPicker.
      schedule: buildPlSchedule(weeks),
    });
    setExpandedWeek(toWi);
  };
  const updateExercise = (wi: number, di: number, ei: number, patch: Partial<PLExercise>) => {
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: w.days.map((d, j) =>
              j === di ? { ...d, exercises: d.exercises.map((e, k) => (k === ei ? { ...e, ...patch } : e)) } : d,
            ),
          }
        : w,
    );
    set({ customWeeks: weeks });
  };
  const addExercise = (wi: number, di: number) => {
    const day = bodyRef.current.customWeeks?.[wi]?.days?.[di];
    if (!day) return;
    if ((day.exercises?.length ?? 0) >= MAX_BLOCKS_PER_DAY) {
      setQuickNotice(`⚠ Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее`);
      return;
    }
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: w.days.map((d, j) =>
              j === di
                ? {
                    ...d,
                    exercises: [
                      ...d.exercises,
                      {
                        name: '',
                        lift: 'accessory' as const,
                        muscle: '',
                        sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }],
                      },
                    ],
                  }
                : d,
            ),
          }
        : w,
    );
    set({ customWeeks: weeks });
  };
  const removeExercise = async (wi: number, di: number, ei: number) => {
    const ex = bodyRef.current.customWeeks?.[wi]?.days?.[di]?.exercises?.[ei];
    if (!ex) return;
    const ok = await confirm({
      title: `Удалить упражнение «${ex.name || '—'}»?`,
      message: `Будет потеряно ${ruCount(ex.sets?.length ?? 0, RU_SETS)}. Это нельзя отменить.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const weeks = (bodyRef.current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: w.days.map((d, j) => (j === di ? { ...d, exercises: d.exercises.filter((_, k) => k !== ei) } : d)),
          }
        : w,
    );
    set({ customWeeks: weeks });
  };
  /** Клонировать упражнение: копия (сеты — новые объекты) сразу после оригинала; лимит 10/день. */
  const cloneExercise = (wi: number, di: number, ei: number) => {
    const current = bodyRef.current;
    const day = current.customWeeks?.[wi]?.days?.[di];
    const src = day?.exercises?.[ei];
    if (!day || !src) return;
    if (day.exercises.length >= MAX_BLOCKS_PER_DAY) return;
    const copy: PLExercise = { ...src, sets: (src.sets ?? []).map((s) => ({ ...s })) };
    const weeks = (current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: w.days.map((d, j) =>
              j === di ? { ...d, exercises: [...d.exercises.slice(0, ei + 1), copy, ...d.exercises.slice(ei + 1)] } : d,
            ),
          }
        : w,
    );
    set({ customWeeks: weeks });
  };
  // ── Reorder custom-ПЛ: refs для DnD/touch/фокуса (недели, дни, упражнения) ──
  const plRootRef = React.useRef<HTMLDivElement | null>(null);
  const plFocusRef = React.useRef<
    | { kind: 'week'; index: number }
    | { kind: 'day'; index: number }
    | { kind: 'exercise'; di: number; index: number }
    | null
  >(null);
  const plWeekDragRef = React.useRef<number | null>(null);
  const plDayDragRef = React.useRef<{ wi: number; di: number } | null>(null);
  const plExerciseDragRef = React.useRef<{ wi: number; di: number; ei: number } | null>(null);
  const plWeekCardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const plDayCardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const plExerciseCardRefs = React.useRef<Record<number, (HTMLDivElement | null)[]>>({});
  /** Перестановка упражнения в дне на произвольный индекс; расписание не меняется. */
  const moveExerciseTo = (wi: number, di: number, from: number, to: number) => {
    const current = bodyRef.current;
    const day = current.customWeeks?.[wi]?.days?.[di];
    if (!day) return;
    const len = day.exercises?.length ?? 0;
    if (from === to || from < 0 || to < 0 || from >= len || to >= len) return;
    const weeks = (current.customWeeks ?? []).map((w, i) =>
      i === wi
        ? {
            ...w,
            days: w.days.map((d, j) => {
              if (j !== di) return d;
              const exercises = [...d.exercises];
              const [moved] = exercises.splice(from, 1);
              exercises.splice(to, 0, moved);
              return { ...d, exercises };
            }),
          }
        : w,
    );
    set({ customWeeks: weeks });
  };
  /** Перестановка упражнения в дне на ±1 (↑/↓); расписание не меняется. */
  const moveExercise = (wi: number, di: number, ei: number, delta: -1 | 1) => {
    moveExerciseTo(wi, di, ei, ei + delta);
  };
  /** Перестановка дня в неделе на произвольный индекс; updateWeek пересобирает плоское расписание. */
  const moveDayTo = (wi: number, from: number, to: number) => {
    const week = bodyRef.current.customWeeks?.[wi];
    if (!week) return;
    const len = week.days.length;
    if (from === to || from < 0 || to < 0 || from >= len || to >= len) return;
    const days = [...week.days];
    const [moved] = days.splice(from, 1);
    days.splice(to, 0, moved);
    updateWeek(wi, { days });
    // Выбранный день «Слабых точек»/«Быстрого добавления» следует за перемещённым днём
    // (та же семантика, что у expandedWeek при переносе недели).
    const targetWeekIdx = expandedWeek != null && expandedWeek >= 0 ? expandedWeek : 0;
    if (wi === targetWeekIdx) {
      setPlTargetDayIdx((cur) => {
        if (cur === from) return to;
        if (from < to && cur > from && cur <= to) return cur - 1;
        if (to < from && cur >= to && cur < from) return cur + 1;
        return cur;
      });
    }
  };
  /** Перестановка дня в неделе на ±1 (↑/↓); updateWeek пересобирает плоское расписание. */
  const moveDay = (wi: number, di: number, delta: -1 | 1) => {
    moveDayTo(wi, di, di + delta);
  };
  /** Перестановка недель (DnD/touch): нумерация 1..N и расписание пересобираются. */
  const moveWeek = (from: number, to: number) => {
    const current = bodyRef.current.customWeeks ?? [];
    if (from === to || from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    const arr = [...current];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    const weeks = arr.map((w, i) => ({ ...w, week: i + 1 }));
    set({
      customWeeks: weeks,
      schedule: buildPlSchedule(weeks),
    });
    // Раскрытие следует за перемещённой неделей, а не за старым индексом.
    setExpandedWeek((cur) => {
      if (cur == null) return cur;
      if (cur === from) return to;
      if (from < to && cur > from && cur <= to) return cur - 1;
      if (to < from && cur >= to && cur < from) return cur + 1;
      return cur;
    });
  };
  /** Клавиатурный move: запоминаем новый индекс — эффект ниже вернёт фокус на ручку элемента. */
  const moveWeekByKey = (from: number, to: number) => {
    const len = bodyRef.current.customWeeks?.length ?? 0;
    if (from === to || from < 0 || to < 0 || from >= len || to >= len) return;
    plFocusRef.current = { kind: 'week', index: to };
    moveWeek(from, to);
  };
  const moveDayByKey = (wi: number, di: number, to: number) => {
    const len = bodyRef.current.customWeeks?.[wi]?.days?.length ?? 0;
    if (di === to || di < 0 || to < 0 || di >= len || to >= len) return;
    plFocusRef.current = { kind: 'day', index: to };
    moveDayTo(wi, di, to);
  };
  const moveExerciseByKey = (wi: number, di: number, ei: number, to: number) => {
    const len = bodyRef.current.customWeeks?.[wi]?.days?.[di]?.exercises?.length ?? 0;
    if (ei === to || ei < 0 || to < 0 || ei >= len || to >= len) return;
    plFocusRef.current = { kind: 'exercise', di, index: to };
    moveExerciseTo(wi, di, ei, to);
  };
  /** Добавить упражнения диагностики слабой точки в выбранный день недели (expandedWeek ?? 0). */
  const addWeakPointAssistance = (names: string[], intensityPct: number, muscle: string) => {
    const current = bodyRef.current;
    const allWeeks = current.customWeeks ?? [];
    const wi = expandedWeek != null && expandedWeek >= 0 && expandedWeek < allWeeks.length ? expandedWeek : 0;
    const week = allWeeks[wi];
    if (!week || (week.days?.length ?? 0) === 0) {
      setWeakNotice('⚠ Сначала добавьте неделю и тренировочный день — добавлять некуда');
      return;
    }
    const di = Math.min(plTargetDayIdx, week.days.length - 1);
    const day = week.days[di];
    const existing = new Set((day.exercises ?? []).map((e) => (e.name ?? '').trim().toLowerCase()));
    const unique = names.filter((n) => {
      const key = n.trim().toLowerCase();
      if (!key || existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    if (unique.length === 0) {
      setWeakNotice(`ℹ В дне «${plDayLabel(day, di)}» эти упражнения уже есть`);
      return;
    }
    const room = Math.max(0, MAX_BLOCKS_PER_DAY - (day.exercises?.length ?? 0));
    if (room === 0) {
      setWeakNotice(`⚠ Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее`);
      return;
    }
    const toAdd = unique.slice(0, room);
    const newExercises: PLExercise[] = toAdd.map((name) => ({
      name,
      lift: 'accessory' as const,
      muscle,
      sets: [{ pct: intensityPct, reps: 6, sets: 3, rir: 2 }],
    }));
    updateDay(wi, di, { exercises: [...(day.exercises ?? []), ...newExercises] });
    setWeakNotice(`✅ Добавлено в «${plDayLabel(day, di)}» (нед. ${week.week}): ${toAdd.join(', ')}`);
  };
  /** Быстрое добавление упражнения из каталога в выбранный день раскрытой недели. */
  const addPlQuickExercise = (ex: QuickAddExercise) => {
    const current = bodyRef.current;
    const allWeeks = current.customWeeks ?? [];
    const wi = expandedWeek != null && expandedWeek >= 0 && expandedWeek < allWeeks.length ? expandedWeek : 0;
    const week = allWeeks[wi];
    if (!week || (week.days?.length ?? 0) === 0) {
      setQuickNotice('⚠ В неделе нет тренировочного дня — сначала добавьте день');
      return;
    }
    const di = Math.min(plTargetDayIdx, week.days.length - 1);
    const day = week.days[di];
    if ((day.exercises?.length ?? 0) >= MAX_BLOCKS_PER_DAY) {
      setQuickNotice(`⚠ Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее`);
      return;
    }
    const newExercise: PLExercise = {
      name: ex.name,
      // Дисциплина — по каноническому detectLift (как ExerciseLabPicker), не угадываем.
      lift: plLiftForCatalogExercise({ name: ex.name, group: ex.group ?? '' }),
      muscle: ex.group ?? '',
      sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }],
    };
    updateDay(wi, di, { exercises: [...(day.exercises ?? []), newExercise] });
    setQuickNotice(`✅ «${ex.name}» → «${plDayLabel(day, di)}» (нед. ${week.week})`);
  };

  // Touch-фолбэк (long-press): недели, дни раскрытой недели, упражнения дня.
  // Ключи сброса: сворачивание/смена недели или состава дней/упражнений отменяет
  // незавершённое удержание и снимает stale-подсветку.
  const plTouchWeeksNow = body.customWeeks ?? [];
  const plTouchDaysNow =
    expandedWeek != null && expandedWeek >= 0 && expandedWeek < plTouchWeeksNow.length
      ? (plTouchWeeksNow[expandedWeek]?.days ?? [])
      : [];
  const plTouchDaysKey = `${expandedWeek ?? 'none'}:${plTouchDaysNow
    .map((d) => `${d.name}:${d.dayOfWeek ?? ''}:${d.exercises.length}`)
    .join(',')}`;
  const plWeekTouchResetKey = plTouchWeeksNow.length;
  const plWeekTouch = useTouchReorder(plWeekCardRefs, (from, to) => moveWeek(from, to), plWeekTouchResetKey);
  const plDayTouch = useTouchReorder(
    plDayCardRefs,
    (from, to) => {
      if (expandedWeek != null) moveDayTo(expandedWeek, from, to);
    },
    plTouchDaysKey,
  );
  const plExerciseTouch = useScopedTouchReorder(
    (di) => plExerciseCardRefs.current[di] ?? [],
    (di, from, to) => {
      if (expandedWeek != null) moveExerciseTo(expandedWeek, di, from, to);
    },
    plTouchDaysKey,
  );
  // Non-passive native touchmove на корне PL: React-обработчик touchmove пассивен, поэтому
  // после активации long-press скролл страницы гасим здесь (до активации — не мешаем скроллу).
  const plAnyTouchArmedRef = React.useRef<() => boolean>(() => false);
  plAnyTouchArmedRef.current = () => plWeekTouch.isArmed() || plDayTouch.isArmed() || plExerciseTouch.isArmed();
  React.useEffect(() => {
    if (!isCustom) return;
    const root = plRootRef.current;
    if (!root) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (!plAnyTouchArmedRef.current()) return;
      if (e.cancelable) e.preventDefault();
    };
    root.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    return () => root.removeEventListener('touchmove', onNativeTouchMove);
  }, [isCustom]);
  // Возврат фокуса после клавиатурной перестановки: ref заполняют только *ByKey-хелперы.
  React.useEffect(() => {
    const target = plFocusRef.current;
    if (!target) return;
    plFocusRef.current = null;
    const root = plRootRef.current;
    if (!root) return;
    if (target.kind === 'week') {
      root.querySelector<HTMLElement>(`[data-pl-week-drag-index="${target.index}"]`)?.focus();
    } else if (target.kind === 'day') {
      root.querySelector<HTMLElement>(`[data-pl-day-drag-index="${target.index}"]`)?.focus();
    } else {
      root
        .querySelector<HTMLElement>(
          `[data-pl-day-card-index="${target.di}"] [data-pl-exercise-drag-index="${target.index}"]`,
        )
        ?.focus();
    }
  }, [body.customWeeks]);

  // ── Immutable cycle: current overlay-only behavior ──
  if (!isCustom) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ ...panelStyle('#a78bfa'), padding: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', marginBottom: 4 }}>
            📋 Проф. ПЛ-цикл (immutable)
          </div>
          {cycle ? (
            <div style={{ fontSize: 11, color: DIM_STRONG }}>
              <div style={{ fontWeight: 700 }}>{cycle.meta.title}</div>
              <div style={{ fontSize: 10, color: DIM }}>
                {cycle.meta.sessionsPerWeek}д/нед · {cycle.meta.weeks} нед · {cycle.meta.level} ·{' '}
                {periodLabelRu(cycle.meta.period)} · корректировка {((cycle.meta.correctionPct || 0) * 100).toFixed(1)}
                %/нед
              </div>
              <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
                Процентки/сеты/повторения цикла не редактируются — это профессиональная методика. Ниже — ваш оверлей.
              </div>
              <button
                style={{
                  ...BTN_GHOST,
                  padding: '6px 10px',
                  fontSize: 11,
                  marginTop: 6,
                  minHeight: 44,
                  color: 'var(--warning, #f59e0b)',
                  borderColor: 'rgba(245,158,11,0.3)',
                }}
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Переключиться на свой ПЛ-цикл?',
                    message:
                      'Процентки LMS-цикла будут отсоединены — вы сможете редактировать недели/дни/упражнения/процентки самостоятельно. Это нельзя отменить.',
                    confirmLabel: 'Переключить',
                    danger: true,
                  });
                  if (!ok) return;
                  startCustomCycle();
                }}
              >
                ✏ Переключить на свой цикл
              </button>
            </div>
          ) : (
            <div style={{ fontSize: 11, color: DIM_STRONG }}>
              {/* P3-3: явный выбор — подключить LMS или создать свой */}
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>ПЛ-программа пустая. Выберите:</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  style={{
                    ...BTN_GHOST,
                    padding: '8px 12px',
                    fontSize: 11,
                    minHeight: 44,
                    color: 'var(--accent-purple, #a78bfa)',
                    borderColor: 'rgba(167,139,250,0.3)',
                  }}
                  onClick={startCustomCycle}
                >
                  ✏ Создать свой цикл с нуля
                </button>
              </div>
              <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
                Или вернитесь и подключите LMS-цикл через «🔍 ПЛ-циклы».
              </div>
            </div>
          )}
        </div>

        <div
          className="editor-pl-overlay"
          style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>Оверлей пользователя</div>

          <label style={{ ...SMALL, display: 'flex', flexDirection: 'column', gap: 4 }}>
            Рабочие максимумы (кг) — для расчёта весов из % цикла
            <div style={{ display: 'flex', gap: 6 }}>
              {(['squat', 'bench', 'dead'] as const).map((k) => (
                <label key={k} style={{ flex: 1, fontSize: 10, color: DIM }}>
                  {k === 'squat' ? 'Присед' : k === 'bench' ? 'Жим' : 'Тяга'}
                  <DecimalInput
                    style={IN}
                    value={body.workMax[k]}
                    onChange={(v) => set({ workMax: { ...body.workMax, [k]: v } })}
                  />
                </label>
              ))}
            </div>
          </label>

          <label style={{ ...SMALL, display: 'flex', flexDirection: 'column', gap: 4 }}>
            Заметки к циклу
            <textarea
              style={{ ...IN, minHeight: 60, resize: 'vertical' }}
              value={body.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Например: акцент на слабые группы, адаптации под восстановление"
            />
          </label>

          <div>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Слабые группы (приоритет акцента)</div>
            <WeakPointChips value={body.weakPoints} onChange={(weakPoints) => set({ weakPoints })} />
          </div>

          <div>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Расписание: сессия → день недели</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {(body.schedule.length > 0
                ? body.schedule
                : Array.from({ length: cycle?.meta.sessionsPerWeek ?? 0 }, (_, i) => ({
                    sessionIdx: i,
                    dayOfWeek: trainingDayForIndex(i),
                  }))
              ).map((s, i, list) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <span style={{ color: DIM, minWidth: 70 }}>Сессия {s.sessionIdx + 1}</span>
                  <DayOfWeekPicker
                    value={s.dayOfWeek}
                    onChange={(d) => {
                      // Пустой legacy-график материализуем целиком, иначе выбор одного дня
                      // потерял бы остальные сессии цикла.
                      const sc = list.map((entry) => ({ ...entry }));
                      sc[i] = { ...sc[i], dayOfWeek: normalizeProgramDayOfWeek(d, s.dayOfWeek) };
                      set({ schedule: sc });
                    }}
                    ariaLabel={`День недели сессии ${s.sessionIdx + 1}`}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Custom PL: full editable structure ──
  const weeks = body.customWeeks ?? [];
  const firstWeekFull = (weeks[0]?.days.length ?? 0) >= MAX_SESSIONS_PER_WEEK;
  // Цель «Слабых точек»: выбранная раскрытая неделя (или первая), выбранный день (или первый).
  const weakWeekIdx = expandedWeek != null && expandedWeek >= 0 && expandedWeek < weeks.length ? expandedWeek : 0;
  const weakWeek = weeks[weakWeekIdx];
  const weakDays = weakWeek?.days ?? [];
  const weakDayIdx = weakDays.length > 0 ? Math.min(plTargetDayIdx, weakDays.length - 1) : 0;
  return (
    <div ref={plRootRef} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...panelStyle('#a78bfa'), padding: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', marginBottom: 4 }}>
          ✏ Свой ПЛ-цикл — полное редактирование ({weeks.length} нед)
        </div>
        <div style={{ fontSize: 10, color: DIM }}>
          Все процентки, сеты, повторения и структура цикла полностью редактируемы.
        </div>
        <div style={{ fontSize: 10, color: DIM_STRONG, lineHeight: 1.45, marginTop: 5 }}>
          Начните с недели, раскройте её стрелкой, добавьте дни и выберите день недели. Затем добавьте упражнения и
          настройте подходы.
        </div>
      </div>
      {weeks.length > 1 && (
        <div className="editor-week-bulk-actions">
          <span>Навигация по неделям:</span>
          <label className="editor-week-jump">
            Перейти к
            <EditorPopupSelect
              value={expandedWeek == null ? '' : String(expandedWeek)}
              options={[
                { id: '', label: 'Выбрать' },
                ...weeks.map((week, index) => ({ id: String(index), label: `Неделя ${week.week}` })),
              ]}
              onChange={(v) => setExpandedWeek(v === '' ? null : Number(v))}
              ariaLabel="Перейти к неделе PL"
              title="Неделя для редактирования"
              placeholder="Выбрать"
            />
          </label>
          <button
            type="button"
            onClick={() => setExpandedWeek((current) => (current == null ? 0 : Math.max(0, current - 1)))}
            disabled={expandedWeek == null || expandedWeek <= 0}
          >
            ← Предыдущая
          </button>
          <button
            type="button"
            onClick={() =>
              setExpandedWeek((current) => (current == null ? 0 : Math.min(weeks.length - 1, current + 1)))
            }
            disabled={expandedWeek == null || expandedWeek >= weeks.length - 1}
          >
            Следующая →
          </button>
          <button type="button" onClick={() => setExpandedWeek(0)}>
            Открыть первую
          </button>
          <button type="button" onClick={() => setExpandedWeek(null)}>
            Свернуть все
          </button>
        </div>
      )}

      {/* WorkMax */}
      <div style={{ ...CARD, padding: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>🎯 Рабочие максимумы (кг)</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['squat', 'bench', 'dead'] as const).map((k) => (
            <label
              key={k}
              style={{ flex: 1, fontSize: 11, color: DIM, display: 'flex', flexDirection: 'column', gap: 3 }}
            >
              {k === 'squat' ? 'Присед' : k === 'bench' ? 'Жим' : 'Тяга'}
              <DecimalInput
                style={{ ...IN, minHeight: 44 }}
                value={body.workMax[k]}
                onChange={(v) => set({ workMax: { ...body.workMax, [k]: v } })}
                placeholder="кг"
              />
            </label>
          ))}
        </div>
      </div>

      {/* ПЛ — быстрые шаблоны дней + 1-клик заполнение пустых */}
      <div
        style={{
          ...CARD,
          padding: 10,
          borderLeft: '3px solid #a78bfa',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
          ⚡ Быстрый старт ПЛ — шаблоны дней
        </div>
        <div style={{ fontSize: 10, color: DIM }}>
          Добавьте день из шаблона в первую неделю (или заполните пустые дни 1 кликом).
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PL_DAY_TEMPLATES.map((t) => (
            <button
              key={t.label}
              onClick={() => {
                const w0 = bodyRef.current.customWeeks?.[0] ?? null;
                if (!w0 || w0.days.length >= MAX_SESSIONS_PER_WEEK) return;
                const newDay: PLDay = {
                  name: t.name,
                  dayOfWeek: firstFreeTrainingDay(w0.days),
                  exercises: t.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })),
                };
                const weeks = (bodyRef.current.customWeeks ?? []).map((w, wi) =>
                  wi === 0 ? { ...w, days: [...w.days, newDay] } : w,
                );
                set({
                  customWeeks: weeks,
                  schedule: buildPlSchedule(weeks),
                });
              }}
              className="editor-pl-day-tpl"
              disabled={firstWeekFull}
              title={
                firstWeekFull
                  ? `В первой неделе уже ${MAX_SESSIONS_PER_WEEK} дней`
                  : `Добавить «${t.name}» в первую неделю`
              }
              style={{
                ...BTN_GHOST,
                padding: '6px 10px',
                fontSize: 11,
                minHeight: 44,
                borderColor: 'rgba(167,139,250,0.25)',
                color: 'var(--accent-purple, #a78bfa)',
                ...(firstWeekFull ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        {(() => {
          const isEmptyDay = (d: PLDay) => !(d.exercises ?? []).some((e) => e.name && e.name.trim());
          const hasEmpty = (body.customWeeks ?? []).some((w) => w.days.some(isEmptyDay));
          if (!hasEmpty) return null;
          const fillEmptyPL = () => {
            const weeks = (bodyRef.current.customWeeks ?? []).map((w) => ({
              ...w,
              days: w.days.map((d) => {
                if (!isEmptyDay(d)) return d;
                const name = (d.name || '').toLowerCase();
                let tpl = PL_DAY_TEMPLATES[0];
                if (name.includes('жим')) tpl = PL_DAY_TEMPLATES[1];
                else if (name.includes('тяг')) tpl = PL_DAY_TEMPLATES[2];
                else if (d.dayOfWeek === 1) tpl = PL_DAY_TEMPLATES[1];
                else if ((d.dayOfWeek ?? 0) >= 2) tpl = PL_DAY_TEMPLATES[2];
                return { ...d, exercises: tpl.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })) };
              }),
            }));
            set({ customWeeks: weeks });
          };
          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                background: 'rgba(167,139,250,0.06)',
                borderRadius: 8,
                padding: '6px 8px',
                border: '1px dashed rgba(167,139,250,0.3)',
              }}
            >
              <span style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>
                ⚡ Пустые дни — 1 клик
              </span>
              <span style={{ fontSize: 10, color: DIM, flex: '1 1 180px' }}>
                Заполнит каждый пустой день базовым шаблоном (Присед/Жим/Тяга)
              </span>
              <button
                className="editor-fill-empty"
                style={{
                  ...BTN,
                  padding: '6px 12px',
                  fontSize: 11,
                  minHeight: 44,
                  background: 'var(--accent-purple, #a78bfa)',
                  color: 'var(--text, #f8fafc)',
                }}
                onClick={fillEmptyPL}
              >
                ⚡ Заполнить пустые
              </button>
            </div>
          );
        })()}
      </div>

      {/* Слабые точки ПЛ — диагностика по движениям */}
      <div style={{ ...CARD, padding: 10, borderLeft: '2px solid #ef4444' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--danger, #ef4444)' }}>
            🎯 Слабые точки ПЛ-движений
          </div>
          <span style={{ fontSize: 10, color: DIM }}>{weakWeek ? `→ Неделя ${weakWeek.week}` : '→ нет недель'}</span>
        </div>
        {weakWeek && weakDays.length > 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
            <span style={{ fontSize: 10, color: DIM_STRONG, fontWeight: 700 }}>День:</span>
            {weakDays.map((day, di) => {
              const active = weakDayIdx === di;
              return (
                <button
                  key={di}
                  type="button"
                  aria-pressed={active}
                  aria-label={`День для слабых точек: ${plDayLabel(day, di)}`}
                  onClick={() => {
                    setPlTargetDayIdx(di);
                    setWeakNotice(null);
                  }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    minWidth: 44,
                    background: active ? 'rgba(239,68,68,0.16)' : 'rgba(255,255,255,0.04)',
                    border: active ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(255,255,255,0.08)',
                    color: active ? '#fca5a5' : DIM_STRONG,
                  }}
                >
                  {plDayLabel(day, di)}
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: 10, color: DIM_STRONG, marginBottom: 6 }}>
            Добавьте неделю и тренировочный день — упражнения слабых точек добавляются в выбранный день.
          </div>
        )}
        {weakNotice && (
          <div role="status" aria-live="polite" style={{ fontSize: 10, color: '#fcd34d', marginBottom: 6 }}>
            {weakNotice}
          </div>
        )}
        {(['bench', 'squat', 'deadlift', 'ohp', 'row', 'pulldown', 'incline_press'] as Lift[]).map((lift) => {
          const liftLabel: Record<string, string> = {
            bench: 'Жим лёжа',
            squat: 'Присед',
            deadlift: 'Тяга',
            ohp: 'Жим стоя',
            row: 'Тяга в наклоне',
            pulldown: 'Тяга блока',
            incline_press: 'Жим наклон',
          };
          const weakPoints = WEAK_POINTS_BY_LIFT[lift] ?? [];
          if (weakPoints.length === 0) return null;
          return (
            <div key={lift} style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: DIM_STRONG, marginBottom: 3 }}>
                {liftLabel[lift] ?? lift}:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                {weakPoints.map((wp: WeakPoint) => {
                  const diag = diagnoseWeakPoint(lift, wp);
                  return (
                    <button
                      key={wp}
                      onClick={() => {
                        const muscle =
                          lift === 'bench' || lift === 'incline_press'
                            ? 'chest'
                            : lift === 'squat'
                              ? 'legs'
                              : lift === 'deadlift'
                                ? 'back'
                                : lift === 'ohp'
                                  ? 'shoulders'
                                  : 'back';
                        addWeakPointAssistance(diag.assistance.slice(0, 2), diag.intensityPct, muscle);
                      }}
                      title={diag.description + '\n' + diag.rationale + '\nУпр: ' + diag.assistance.join(', ')}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 6,
                        fontSize: 11,
                        cursor: 'pointer',
                        background: 'rgba(239,68,68,0.08)',
                        border: '1px solid rgba(239,68,68,0.20)',
                        color: 'var(--danger, #ef4444)',
                        fontWeight: 700,
                        minHeight: 44,
                        textAlign: 'left',
                        lineHeight: 1.3,
                      }}
                      className="editor-chip"
                    >
                      <div>{diag.label}</div>
                      <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.7 }}>
                        {diag.assistance.slice(0, 2).join(' · ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Weeks */}
      <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>🗓 Шаг 1: недели ({weeks.length})</div>
      {weeks.map((w, wi) => {
        const isExp = expandedWeek === wi;
        const phaseColor = {
          accumulation: '#22c55e',
          intensification: '#f59e0b',
          deload: '#ef4444',
          peaking: '#a78bfa',
        }[w.phase];
        const exerciseCount = w.days.reduce((total, day) => total + day.exercises.length, 0);
        const setCount = w.days.reduce(
          (total, day) => total + day.exercises.reduce((sets, exercise) => sets + exercise.sets.length, 0),
          0,
        );
        return (
          <div
            key={wi}
            ref={(el) => {
              plWeekCardRefs.current[wi] = el;
            }}
            className={`editor-week-card${isExp ? ' is-open' : ''}`}
            onDragOver={(e) => {
              const types = Array.from(e.dataTransfer?.types ?? []);
              if (!types.includes(PL_WEEK_DRAG_MIME)) return;
              if (types.includes(PL_DAY_DRAG_MIME) || types.includes(PL_EXERCISE_DRAG_MIME)) return;
              e.preventDefault();
              e.stopPropagation();
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => {
              const types = Array.from(e.dataTransfer?.types ?? []);
              // Вложенные drag'и дней/упражнений не должны переставлять недели.
              if (!types.includes(PL_WEEK_DRAG_MIME)) return;
              if (types.includes(PL_DAY_DRAG_MIME) || types.includes(PL_EXERCISE_DRAG_MIME)) return;
              e.preventDefault();
              e.stopPropagation();
              const stored = plWeekDragRef.current;
              plWeekDragRef.current = null;
              const payload = parsePlDragPayload(e.dataTransfer?.getData?.(PL_WEEK_DRAG_MIME));
              const from = stored ?? payload?.[0] ?? null;
              if (from != null) moveWeek(from, wi);
            }}
            style={{
              ...CARD,
              padding: 10,
              borderLeft: `3px solid ${phaseColor}`,
              outline: plWeekTouch.overIdx === wi ? '2px solid var(--accent, #00e68a)' : undefined,
              outlineOffset: plWeekTouch.overIdx === wi ? -2 : undefined,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span
                role="button"
                tabIndex={0}
                aria-label={`Перетащить неделю ${wi + 1}`}
                title="Перетащите или ↑/↓/Home/End — изменить порядок недель"
                draggable
                data-pl-week-drag-index={wi}
                onDragStart={(e) => {
                  e.stopPropagation();
                  plWeekDragRef.current = wi;
                  if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData(PL_WEEK_DRAG_MIME, String(wi));
                    e.dataTransfer.setData('text/plain', String(wi));
                  }
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  plWeekDragRef.current = null;
                }}
                onKeyDown={(event) => {
                  const len = bodyRef.current.customWeeks?.length ?? 0;
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    event.stopPropagation();
                    const to = wi + (event.key === 'ArrowUp' ? -1 : 1);
                    if (to >= 0 && to < len) moveWeekByKey(wi, to);
                  } else if (event.key === 'Home') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (wi !== 0) moveWeekByKey(wi, 0);
                  } else if (event.key === 'End') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (wi !== len - 1) moveWeekByKey(wi, len - 1);
                  }
                }}
                onTouchStart={plWeekTouch.handlers.onTouchStart(wi)}
                onTouchMove={plWeekTouch.handlers.onTouchMove}
                onTouchEnd={plWeekTouch.handlers.onTouchEnd}
                onTouchCancel={plWeekTouch.handlers.onTouchCancel}
                style={{
                  cursor: 'grab',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.35)',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  padding: '4px',
                  touchAction: 'pan-y',
                  minWidth: 44,
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ☰
              </span>
              <button
                onClick={() => setExpandedWeek(isExp ? null : wi)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: 'rgba(167,139,250,0.10)',
                  border: `1px solid ${phaseColor}44`,
                  color: DIM_STRONG,
                  minHeight: 44,
                }}
              >
                {isExp ? '▼' : '▶'} Неделя {w.week}
              </button>
              <PhasePicker
                value={w.phase}
                options={PHASE_OPTS}
                onChange={(v) => updateWeek(wi, { phase: v as PLWeek['phase'] })}
                ariaLabel={`Фаза недели ${w.week}`}
              />
              <EditorToggle
                checked={!!w.deload}
                onChange={(next) => updateWeek(wi, { deload: next })}
                label="deload"
                ariaLabel={`Deload недели ${w.week}`}
                danger
              />
              <span className="editor-week-summary">
                {w.days.length} дн. · {exerciseCount} упр. · {setCount} подх.
              </span>
              <button
                aria-label={`Копировать неделю ${w.week}`}
                style={{ ...ICON_CARD_BTN, width: 'auto', minWidth: 44, padding: '6px 10px', fontSize: 10 }}
                onClick={() => cloneWeek(wi)}
                title="Клонировать — копия недели"
              >
                ⧉ Копировать
              </button>
              <button
                aria-label={`Удалить неделю ${w.week}`}
                style={{
                  ...ICON_CARD_BTN,
                  width: 'auto',
                  minWidth: 44,
                  marginLeft: 'auto',
                  color: 'var(--danger, #ef4444)',
                  borderColor: 'rgba(239,68,68,0.22)',
                  background: 'rgba(239,68,68,0.08)',
                  padding: '6px 10px',
                  fontSize: 10,
                }}
                onClick={() => removeWeek(wi)}
              >
                ✕ Удалить
              </button>
            </div>

            {isExp && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {w.days.map((d, di) => (
                  <div
                    key={di}
                    ref={(el) => {
                      plDayCardRefs.current[di] = el;
                    }}
                    className="editor-session-card"
                    data-pl-day-card-index={di}
                    onDragOver={(e) => {
                      const types = Array.from(e.dataTransfer?.types ?? []);
                      if (!types.includes(PL_DAY_DRAG_MIME)) return;
                      // Смешанный/чужой MIME (неделя/упражнение) — не день: игнорируем.
                      if (types.includes(PL_WEEK_DRAG_MIME) || types.includes(PL_EXERCISE_DRAG_MIME)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(e) => {
                      const types = Array.from(e.dataTransfer?.types ?? []);
                      if (!types.includes(PL_DAY_DRAG_MIME)) return;
                      if (types.includes(PL_WEEK_DRAG_MIME) || types.includes(PL_EXERCISE_DRAG_MIME)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const stored = plDayDragRef.current;
                      plDayDragRef.current = null;
                      const payload = parsePlDragPayload(e.dataTransfer?.getData?.(PL_DAY_DRAG_MIME));
                      const parsedFrom = payload && payload.length >= 2 && payload[0] === wi ? payload[1] : null;
                      const from = stored && stored.wi === wi ? stored.di : parsedFrom;
                      if (from != null) moveDayTo(wi, from, di);
                    }}
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid rgba(255,255,255,0.05)',
                      outline: plDayTouch.overIdx === di ? '2px solid var(--accent, #00e68a)' : undefined,
                      outlineOffset: plDayTouch.overIdx === di ? -2 : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Перетащить день ${di + 1}`}
                        title="Перетащите или ↑/↓/Home/End — изменить порядок дней"
                        draggable
                        data-pl-day-drag-index={di}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          plDayDragRef.current = { wi, di };
                          if (e.dataTransfer) {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData(PL_DAY_DRAG_MIME, `${wi}:${di}`);
                            e.dataTransfer.setData('text/plain', `${wi}:${di}`);
                          }
                        }}
                        onDragEnd={(e) => {
                          e.stopPropagation();
                          plDayDragRef.current = null;
                        }}
                        onKeyDown={(event) => {
                          const len = bodyRef.current.customWeeks?.[wi]?.days?.length ?? 0;
                          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                            event.preventDefault();
                            event.stopPropagation();
                            const to = di + (event.key === 'ArrowUp' ? -1 : 1);
                            if (to >= 0 && to < len) moveDayByKey(wi, di, to);
                          } else if (event.key === 'Home') {
                            event.preventDefault();
                            event.stopPropagation();
                            if (di !== 0) moveDayByKey(wi, di, 0);
                          } else if (event.key === 'End') {
                            event.preventDefault();
                            event.stopPropagation();
                            if (di !== len - 1) moveDayByKey(wi, di, len - 1);
                          }
                        }}
                        onTouchStart={plDayTouch.handlers.onTouchStart(di)}
                        onTouchMove={plDayTouch.handlers.onTouchMove}
                        onTouchEnd={plDayTouch.handlers.onTouchEnd}
                        onTouchCancel={plDayTouch.handlers.onTouchCancel}
                        style={{
                          cursor: 'grab',
                          fontSize: 12,
                          color: 'rgba(255,255,255,0.35)',
                          userSelect: 'none',
                          WebkitUserSelect: 'none',
                          WebkitTouchCallout: 'none',
                          padding: '4px',
                          touchAction: 'pan-y',
                          minWidth: 44,
                          minHeight: 44,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        ☰
                      </span>
                      <input
                        style={{ ...IN, padding: '5px 8px', fontSize: 11, flex: 1, minHeight: 44 }}
                        value={d.name}
                        onChange={(e) => updateDay(wi, di, { name: e.target.value })}
                        placeholder="Название дня"
                      />
                      <DayOfWeekPicker
                        value={validDowOr(d.dayOfWeek, di)}
                        occupied={w.days.flatMap((other, otherIndex) =>
                          otherIndex === di ? [] : [validDowOr(other.dayOfWeek, otherIndex)],
                        )}
                        onChange={(nd) =>
                          updateDay(wi, di, { dayOfWeek: normalizeProgramDayOfWeek(nd, trainingDayForIndex(di)) })
                        }
                        ariaLabel={`День недели ${d.name}`}
                      />
                      <EditorPopupSelect
                        value=""
                        options={[
                          { id: '', label: '⇥ в неделю…' },
                          ...weeks
                            .map((other, oi) => ({ other, oi }))
                            .filter(({ other, oi }) => oi !== wi && other.days.length < 7)
                            .map(({ other, oi }) => ({
                              id: String(oi),
                              label: `Н${other.week}${other.deload ? ' · делод' : ''}`,
                            })),
                        ]}
                        onChange={(v) => {
                          if (v !== '') copyDayToWeek(wi, di, Number(v));
                        }}
                        ariaLabel={`Копировать день ${d.name} в другую неделю`}
                        title="Копировать день в другую неделю"
                        placeholder="⇥ в неделю…"
                        disabled={weeks.every((other, oi) => oi === wi || other.days.length >= 7)}
                        buttonStyle={{ minHeight: 44, padding: '4px 8px', fontSize: 10 }}
                      />
                      <span style={{ fontSize: 10, color: DIM }}>
                        {d.exercises.length} упр. · {TRAINING_DAY_NAMES[validDowOr(d.dayOfWeek, di)]}
                      </span>
                      <button
                        type="button"
                        aria-label={`Переместить день ${di + 1} выше`}
                        title="Переместить день выше"
                        disabled={di === 0}
                        onClick={() => moveDay(wi, di, -1)}
                        style={{
                          ...ICON_CARD_BTN,
                          fontSize: 12,
                          opacity: di === 0 ? 0.35 : 1,
                          cursor: di === 0 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        aria-label={`Переместить день ${di + 1} ниже`}
                        title="Переместить день ниже"
                        disabled={di >= w.days.length - 1}
                        onClick={() => moveDay(wi, di, 1)}
                        style={{
                          ...ICON_CARD_BTN,
                          fontSize: 12,
                          opacity: di >= w.days.length - 1 ? 0.35 : 1,
                          cursor: di >= w.days.length - 1 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ▼
                      </button>
                      <button
                        aria-label={`Удалить день ${d.name || di + 1}`}
                        style={{
                          ...ICON_CARD_BTN,
                          width: 'auto',
                          minWidth: 44,
                          color: 'var(--danger, #ef4444)',
                          borderColor: 'rgba(239,68,68,0.22)',
                          background: 'rgba(239,68,68,0.08)',
                          padding: '6px 10px',
                          fontSize: 10,
                        }}
                        onClick={() => removeDay(wi, di)}
                      >
                        ✕ день
                      </button>
                    </div>
                    {d.exercises.map((ex, ei) => (
                      <div
                        key={ei}
                        ref={(el) => {
                          const list = (plExerciseCardRefs.current[di] ??= []);
                          list[ei] = el;
                        }}
                        className="editor-exercise-card"
                        onDragOver={(e) => {
                          const types = Array.from(e.dataTransfer?.types ?? []);
                          if (!types.includes(PL_EXERCISE_DRAG_MIME)) return;
                          // Смешанный/чужой MIME (неделя/день) — не упражнение: игнорируем.
                          if (types.includes(PL_WEEK_DRAG_MIME) || types.includes(PL_DAY_DRAG_MIME)) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                        }}
                        onDrop={(e) => {
                          const types = Array.from(e.dataTransfer?.types ?? []);
                          if (!types.includes(PL_EXERCISE_DRAG_MIME)) return;
                          if (types.includes(PL_WEEK_DRAG_MIME) || types.includes(PL_DAY_DRAG_MIME)) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const stored = plExerciseDragRef.current;
                          plExerciseDragRef.current = null;
                          const payload = parsePlDragPayload(e.dataTransfer?.getData?.(PL_EXERCISE_DRAG_MIME));
                          const parsedFrom =
                            payload && payload.length >= 3 && payload[0] === wi && payload[1] === di
                              ? payload[2]
                              : null;
                          const from = stored && stored.wi === wi && stored.di === di ? stored.ei : parsedFrom;
                          if (from != null) moveExerciseTo(wi, di, from, ei);
                        }}
                        style={{
                          marginBottom: 6,
                          padding: '8px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          background: 'rgba(167,139,250,0.06)',
                          border: '1px solid rgba(167,139,250,0.14)',
                          outline:
                            plExerciseTouch.over &&
                            plExerciseTouch.over.scope === di &&
                            plExerciseTouch.over.index === ei
                              ? '2px solid var(--accent, #00e68a)'
                              : undefined,
                          outlineOffset:
                            plExerciseTouch.over &&
                            plExerciseTouch.over.scope === di &&
                            plExerciseTouch.over.index === ei
                              ? -2
                              : undefined,
                        }}
                      >
                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4, flexWrap: 'wrap' }}
                        >
                          <span
                            role="button"
                            tabIndex={0}
                            aria-label={`Перетащить упражнение ${ei + 1} из ${d.exercises.length}: ${ex.name || 'Упражнение'}`}
                            title="Перетащите или ↑/↓/Home/End — изменить порядок упражнений"
                            draggable
                            data-pl-exercise-drag-index={ei}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              plExerciseDragRef.current = { wi, di, ei };
                              if (e.dataTransfer) {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData(PL_EXERCISE_DRAG_MIME, `${wi}:${di}:${ei}`);
                                e.dataTransfer.setData('text/plain', `${wi}:${di}:${ei}`);
                              }
                            }}
                            onDragEnd={(e) => {
                              e.stopPropagation();
                              plExerciseDragRef.current = null;
                            }}
                            onKeyDown={(event) => {
                              const len = bodyRef.current.customWeeks?.[wi]?.days?.[di]?.exercises?.length ?? 0;
                              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                                event.preventDefault();
                                event.stopPropagation();
                                const to = ei + (event.key === 'ArrowUp' ? -1 : 1);
                                if (to >= 0 && to < len) moveExerciseByKey(wi, di, ei, to);
                              } else if (event.key === 'Home') {
                                event.preventDefault();
                                event.stopPropagation();
                                if (ei !== 0) moveExerciseByKey(wi, di, ei, 0);
                              } else if (event.key === 'End') {
                                event.preventDefault();
                                event.stopPropagation();
                                if (ei !== len - 1) moveExerciseByKey(wi, di, ei, len - 1);
                              }
                            }}
                            onTouchStart={plExerciseTouch.handlers.onTouchStart(di, ei)}
                            onTouchMove={plExerciseTouch.handlers.onTouchMove}
                            onTouchEnd={plExerciseTouch.handlers.onTouchEnd}
                            onTouchCancel={plExerciseTouch.handlers.onTouchCancel}
                            style={{
                              cursor: 'grab',
                              fontSize: 12,
                              color: 'rgba(255,255,255,0.35)',
                              userSelect: 'none',
                              WebkitUserSelect: 'none',
                              WebkitTouchCallout: 'none',
                              padding: '4px',
                              touchAction: 'pan-y',
                              minWidth: 44,
                              minHeight: 44,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            ☰
                          </span>
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 800,
                              letterSpacing: '0.08em',
                              textTransform: 'uppercase',
                              color: DIM,
                            }}
                          >
                            Упр {ei + 1}
                          </span>
                          <ExerciseLabPicker
                            value={ex.name}
                            muscle={ex.muscle ?? ''}
                            onSelect={(selected) =>
                              updateExercise(wi, di, ei, {
                                name: selected.name,
                                muscle: selected.group || ex.muscle,
                                // Дисциплина выбранного упражнения, а не старая:
                                // иначе «присед» → «жим лёжа» продолжал считать
                                // вес по 1ПМ приседа (plSetWeight/workMax).
                                lift: plLiftForCatalogExercise(selected),
                              })
                            }
                          />
                          <EditorPopupSelect
                            value={ex.lift}
                            options={LIFT_OPTS.map((o) => ({ id: o.id, label: o.label }))}
                            onChange={(v) => updateExercise(wi, di, ei, { lift: v as PLExercise['lift'] })}
                            ariaLabel="Дисциплина упражнения"
                            title="Дисциплина (лифт)"
                            buttonStyle={{ flex: '0 0 100px' }}
                          />
                          <EditorPopupSelect
                            value={ex.muscle ?? ''}
                            options={[
                              ...ALL_GROUPS.map((g) => ({ id: g, label: GROUP_RU[g] ?? g })),
                              ...(ex.muscle && !ALL_GROUPS.includes(ex.muscle)
                                ? [{ id: ex.muscle, label: ex.muscle }]
                                : []),
                            ]}
                            onChange={(v) => updateExercise(wi, di, ei, { muscle: v })}
                            ariaLabel="Мышца упражнения"
                            title="Мышца (группа)"
                            placeholder="Мышца"
                            buttonStyle={{ flex: '0 0 110px' }}
                          />
                          <button
                            type="button"
                            aria-label={`Переместить упражнение ${ei + 1} выше`}
                            title="Переместить упражнение выше"
                            disabled={ei === 0}
                            onClick={() => moveExercise(wi, di, ei, -1)}
                            style={{
                              ...ICON_CARD_BTN,
                              fontSize: 12,
                              opacity: ei === 0 ? 0.35 : 1,
                              cursor: ei === 0 ? 'not-allowed' : 'pointer',
                            }}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            aria-label={`Переместить упражнение ${ei + 1} ниже`}
                            title="Переместить упражнение ниже"
                            disabled={ei >= d.exercises.length - 1}
                            onClick={() => moveExercise(wi, di, ei, 1)}
                            style={{
                              ...ICON_CARD_BTN,
                              fontSize: 12,
                              opacity: ei >= d.exercises.length - 1 ? 0.35 : 1,
                              cursor: ei >= d.exercises.length - 1 ? 'not-allowed' : 'pointer',
                            }}
                          >
                            ▼
                          </button>
                          <button
                            type="button"
                            aria-label="Клонировать упражнение"
                            title={
                              d.exercises.length >= MAX_BLOCKS_PER_DAY
                                ? `Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — копия не добавится`
                                : 'Клонировать упражнение (копия после оригинала)'
                            }
                            disabled={d.exercises.length >= MAX_BLOCKS_PER_DAY}
                            onClick={() => cloneExercise(wi, di, ei)}
                            style={{
                              ...ICON_CARD_BTN,
                              fontSize: 12,
                              opacity: d.exercises.length >= MAX_BLOCKS_PER_DAY ? 0.35 : 1,
                              cursor: d.exercises.length >= MAX_BLOCKS_PER_DAY ? 'not-allowed' : 'pointer',
                            }}
                          >
                            ⧉
                          </button>
                          <button
                            aria-label={`Удалить упражнение ${ei + 1}`}
                            style={{
                              ...ICON_CARD_BTN,
                              width: 44,
                              minWidth: 44,
                              height: 44,
                              minHeight: 44,
                              color: 'var(--danger, #ef4444)',
                              borderColor: 'rgba(239,68,68,0.22)',
                              background: 'rgba(239,68,68,0.08)',
                              fontSize: 11,
                            }}
                            onClick={() => removeExercise(wi, di, ei)}
                          >
                            ✕
                          </button>
                        </div>
                        <PLSetEditor
                          sets={ex.sets}
                          lift={ex.lift}
                          workMax={body.workMax}
                          onChange={(sets) => updateExercise(wi, di, ei, { sets })}
                        />
                        <input
                          style={{
                            ...IN,
                            padding: '5px 8px',
                            fontSize: 11,
                            width: '100%',
                            minHeight: 44,
                            marginTop: 4,
                          }}
                          value={ex.note ?? ''}
                          onChange={(e) => updateExercise(wi, di, ei, { note: e.target.value })}
                          placeholder="💬 Комментарий к упражнению (техника, цель, примечания)"
                        />
                      </div>
                    ))}
                    <button
                      style={{
                        ...CARD_ACTION,
                        borderColor: 'rgba(0,230,138,0.18)',
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        padding: '8px 12px',
                        ...(d.exercises.length >= MAX_BLOCKS_PER_DAY ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                      }}
                      onClick={() => addExercise(wi, di)}
                      disabled={d.exercises.length >= MAX_BLOCKS_PER_DAY}
                      title={
                        d.exercises.length >= MAX_BLOCKS_PER_DAY
                          ? `Лимит ${MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее`
                          : 'Добавить упражнение'
                      }
                    >
                      <span style={{ fontSize: 14, color: 'var(--accent, #00e68a)' }}>＋</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent, #00e68a)' }}>Упражнение</span>
                    </button>
                    {d.exercises.length >= MAX_BLOCKS_PER_DAY && (
                      <div role="status" aria-live="polite" style={{ fontSize: 10, color: '#fcd34d', marginTop: 2 }}>
                        ⚠ Лимит {MAX_BLOCKS_PER_DAY} упражнений в дне — удалите лишнее, иначе программа не сохранится
                      </div>
                    )}
                  </div>
                ))}
                <button
                  style={{
                    ...CARD_ACTION,
                    borderColor: 'rgba(167,139,250,0.18)',
                    background: 'rgba(167,139,250,0.06)',
                    padding: '8px 12px',
                    ...(w.days.length >= MAX_SESSIONS_PER_WEEK ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                  }}
                  onClick={() => addDay(wi)}
                  disabled={w.days.length >= MAX_SESSIONS_PER_WEEK}
                  title={
                    w.days.length >= MAX_SESSIONS_PER_WEEK
                      ? `В неделе уже ${MAX_SESSIONS_PER_WEEK} дней — больше валидатор не сохранит`
                      : 'Добавить тренировочный день'
                  }
                >
                  <span style={{ fontSize: 14, color: 'var(--accent-purple, #a78bfa)' }}>＋</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>День</span>
                  <span style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
                    Пн–Вс + фокус
                  </span>
                </button>
                {/* Быстрое добавление упражнений из каталога в выбранный день недели */}
                <div
                  data-pl-quick-add="1"
                  style={{
                    ...CARD,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    borderLeft: '3px solid #00e68a',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                    ⚡ Быстрое добавление упражнений
                  </div>
                  {w.days.length === 0 ? (
                    <div style={{ fontSize: 10, color: DIM_STRONG }}>
                      Сначала добавьте тренировочный день в неделю — упражнения добавляются в выбранный день.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 10, color: DIM_STRONG, fontWeight: 700 }}>День:</span>
                        {w.days.map((day, di) => {
                          const active = Math.min(plTargetDayIdx, w.days.length - 1) === di;
                          return (
                            <button
                              key={di}
                              type="button"
                              data-pl-quick-day={di}
                              aria-pressed={active}
                              aria-label={`День для быстрого добавления: ${plDayLabel(day, di)}`}
                              onClick={() => {
                                setPlTargetDayIdx(di);
                                setQuickNotice(null);
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 8,
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                                minHeight: 44,
                                minWidth: 44,
                                background: active ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                                border: active ? '1px solid rgba(0,230,138,0.4)' : '1px solid rgba(255,255,255,0.08)',
                                color: active ? '#00e68a' : DIM_STRONG,
                              }}
                            >
                              {plDayLabel(day, di)}
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {Object.entries(GROUP_RU).map(([key, label]) => {
                          const active = plQuickGroup === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              data-pl-quick-group={key}
                              aria-pressed={active}
                              aria-label={`Быстрое добавление ПЛ: ${label}`}
                              onClick={() => {
                                const nxt = plQuickGroup === key ? null : key;
                                setPlQuickGroup(nxt);
                                setPlQuickSearch('');
                                setPlQuickLimit(QUICK_ADD_PAGE);
                                setQuickNotice(null);
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 8,
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                                minHeight: 44,
                                minWidth: 44,
                                background: active ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                                border: active ? '1px solid rgba(0,230,138,0.4)' : '1px solid rgba(255,255,255,0.08)',
                                color: active ? '#00e68a' : '#fff',
                              }}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="search"
                        value={plQuickSearch}
                        onChange={(e) => {
                          setPlQuickSearch(e.target.value);
                          setPlQuickLimit(QUICK_ADD_PAGE);
                          setQuickNotice(null);
                        }}
                        placeholder="🔍 Поиск упражнения по названию…"
                        aria-label="Поиск упражнения для быстрого добавления"
                        style={{ ...IN, minHeight: 44, fontSize: 11 }}
                      />
                      {quickNotice && (
                        <div role="status" aria-live="polite" style={{ fontSize: 10, color: '#fcd34d' }}>
                          {quickNotice}
                        </div>
                      )}
                      {(plQuickGroup || plQuickSearching) && (
                        <>
                          <div style={{ fontSize: 10, color: DIM, fontWeight: 600 }}>
                            {plQuickExercises.length} упр. · добавляем в «
                            {plDayLabel(
                              w.days[Math.min(plTargetDayIdx, w.days.length - 1)],
                              Math.min(plTargetDayIdx, w.days.length - 1),
                            )}
                            »
                          </div>
                          <div
                            data-pl-quick-list={plQuickGroup ?? 'search'}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                              gap: 6,
                              maxHeight: 300,
                              overflowY: 'auto',
                              paddingRight: 2,
                            }}
                          >
                            {plQuickExercises.length === 0 && (
                              <span
                                style={{
                                  gridColumn: '1/-1',
                                  fontSize: 10,
                                  color: DIM,
                                  textAlign: 'center',
                                  padding: 4,
                                }}
                              >
                                нет упражнений — выберите другую группу или измените поиск
                              </span>
                            )}
                            {plQuickVisible.map((ex) => (
                              <button
                                key={ex.id}
                                type="button"
                                data-quick-ex={ex.id}
                                onClick={() => addPlQuickExercise(ex)}
                                title={`Добавить «${ex.name}»`}
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-start',
                                  gap: 2,
                                  padding: '6px 8px',
                                  borderRadius: 8,
                                  cursor: 'pointer',
                                  minHeight: 44,
                                  textAlign: 'left',
                                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                                  color: 'var(--text, #f8fafc)',
                                }}
                              >
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent, #00e68a)' }}>
                                  + {ex.name}
                                </span>
                                <span style={{ fontSize: 10, color: DIM }}>
                                  {ex.type === 'compound'
                                    ? '🏋️ База'
                                    : ex.type === 'isolation'
                                      ? '🎯 Изоляция'
                                      : '🔧 Доп.'}
                                  {ex.equipment ? ` · ${ex.equipment}` : ''}
                                </span>
                              </button>
                            ))}
                            {plQuickExercises.length > plQuickVisible.length && (
                              <button
                                type="button"
                                data-pl-quick-more="1"
                                onClick={() => setPlQuickLimit((v) => v + QUICK_ADD_PAGE)}
                                style={{
                                  gridColumn: '1/-1',
                                  padding: '8px 10px',
                                  borderRadius: 8,
                                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                  color: 'var(--accent, #00e68a)',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  minHeight: 44,
                                }}
                              >
                                ▼ Показать ещё ({plQuickExercises.length - plQuickVisible.length})
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          style={{
            ...CARD_ACTION,
            flex: 1,
            minWidth: 140,
            borderColor: 'rgba(96,165,250,0.22)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
          }}
          onClick={addWeek}
        >
          <span style={{ fontSize: 16, color: '#60a5fa' }}>＋</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.1 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#60a5fa' }}>Неделя</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>фаза + делод</span>
          </div>
        </button>
        <div
          style={{
            flex: 1,
            minWidth: 160,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <span style={{ fontSize: 10, fontWeight: 700, color: '#60a5fa' }}>💡 Подсказка</span>
          <span style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.3 }}>
            Каждая 4-я неделя — делод (−30%). Ротация упражнения каждые 4 недели — защита суставов.
          </span>
        </div>
      </div>

      {/* PL ротация — упражнения старше 4 недель (кнопки замены через findRotationAlternatives) */}
      {(body.customWeeks?.length ?? 0) >= 4 &&
        (() => {
          // Разные недели, а не вхождения (упражнение 2×/нед не «4 недели» через две недели).
          const exAge: Record<string, Set<number>> = {};
          for (const w of body.customWeeks ?? []) {
            for (const d of w.days) {
              for (const e of d.exercises) {
                if (!e.name) continue;
                if (!exAge[e.name]) exAge[e.name] = new Set<number>();
                exAge[e.name].add(w.week);
              }
            }
          }
          const stale = Object.entries(exAge)
            .map(([name, weeks]) => ({ name, weeks: weeks.size }))
            .filter((v) => v.weeks >= 4)
            .slice(0, 5);
          if (stale.length === 0) return null;
          return (
            <div style={{ ...CARD, padding: 10, borderLeft: '2px solid #f59e0b' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 6 }}>
                🔄 Ротация ПЛ — устаревшие упражнения ({stale.length})
              </div>
              <div style={{ fontSize: 10, color: DIM, marginBottom: 6 }}>Клик — заменить на аналог из каталога.</div>
              {stale.map(({ name, weeks: age }) => {
                let subs: SubstitutionResult[] = [];
                try {
                  // Ротация ≠ травма: findSubstitutions без травм возвращает само упражнение,
                  // поэтому берём соседние движения того же класса (canReplace/substitutionGroup).
                  subs = findRotationAlternatives(name, 4);
                } catch {
                  subs = [];
                }
                return (
                  <div
                    key={name}
                    style={{
                      marginBottom: 4,
                      padding: 6,
                      borderRadius: 6,
                      background: 'rgba(245,158,11,0.06)',
                      border: '1px solid rgba(245,158,11,0.15)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, flexWrap: 'wrap' }}>
                      <span style={{ color: DIM_STRONG, fontWeight: 700 }}>{name}</span>
                      <span style={{ color: 'var(--warning, #f59e0b)', fontSize: 11 }}>{age} нед</span>
                    </div>
                    {subs.length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 4 }}>
                        {subs.map((s, si) => (
                          <button
                            key={si}
                            onClick={() => {
                              const updatedCustomWeeks = (bodyRef.current.customWeeks ?? []).map((w: any) => ({
                                ...w,
                                days: w.days.map((d: any) => ({
                                  ...d,
                                  exercises: d.exercises.map((e: any) =>
                                    e.name === name ? applyPlRotationAlternative(e, s.exercise) : e,
                                  ),
                                })),
                              }));
                              onChange({ ...bodyRef.current, customWeeks: updatedCustomWeeks });
                            }}
                            style={{
                              padding: '4px 8px',
                              borderRadius: 6,
                              fontSize: 10,
                              cursor: 'pointer',
                              background: 'rgba(245,158,11,0.10)',
                              border: '1px solid rgba(245,158,11,0.25)',
                              color: 'var(--warning, #f59e0b)',
                              fontWeight: 600,
                              minHeight: 44,
                            }}
                          >
                            {s.exercise.name}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: 10, color: DIM, marginTop: 4, fontStyle: 'italic' }}>
                        Аналоги не найдены — замените вручную через 🔬 лабораторию упражнений
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

      {/* Оверлей для custom: заметки + слабые группы + расписание */}
      <div style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>Оверлей пользователя</div>
        <label style={{ ...SMALL, display: 'flex', flexDirection: 'column', gap: 4 }}>
          Заметки к циклу
          <textarea
            style={{ ...IN, minHeight: 60, resize: 'vertical' }}
            value={body.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Например: акцент на слабые группы, адаптации под восстановление"
          />
        </label>
        <div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Слабые группы (приоритет акцента)</div>
          <WeakPointChips value={body.weakPoints} onChange={(weakPoints) => set({ weakPoints })} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Расписание цикла</div>
          <div className="editor-schedule-summary">
            {body.customWeeks?.[0]?.days.map((day, index) => (
              <span key={index} className="editor-schedule-chip">
                {TRAINING_DAY_NAMES[validDowOr(day.dayOfWeek, index)]} · {day.name || `День ${index + 1}`}
              </span>
            ))}
            {(body.customWeeks?.[0]?.days.length ?? 0) === 0 && (
              <span style={{ color: DIM, fontSize: 10 }}>Добавьте тренировочный день выше.</span>
            )}
          </div>
          <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
            День недели редактируется в карточке каждого тренировочного дня выше.
          </div>
        </div>
      </div>
    </div>
  );
};

const WEAK_OPTS = [
  'chest',
  'back',
  'quads',
  'hamstrings',
  'glutes',
  'shoulders',
  'biceps',
  'triceps',
  'calves',
  'traps',
  'forearms',
  'core',
  'arms',
];
const WeakPointChips: React.FC<{ value: string[]; onChange: (v: string[]) => void }> = ({ value, onChange }) => {
  const toggle = (m: string) => onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m]);
  const iconFor = (m: string) =>
    (
      ({
        chest: '💪',
        back: '🦍',
        quads: '🦵',
        hamstrings: '🦵',
        glutes: '🍑',
        shoulders: '🏋️',
        biceps: '💥',
        triceps: '💥',
        calves: '🦶',
        traps: '🏔️',
        forearms: '🤝',
        core: '🧱',
        arms: '💪',
      }) as Record<string, string>
    )[m] ?? '🎯';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))', gap: 6 }}>
        {WEAK_OPTS.map((m) => {
          const on = value.includes(m);
          return (
            <button
              key={m}
              onClick={() => toggle(m)}
              aria-pressed={on}
              className="editor-action-card"
              style={
                on
                  ? { ...CARD_BTN_ACTIVE, minHeight: 54, padding: '8px 10px' }
                  : { ...CARD_BTN, minHeight: 54, padding: '8px 10px' }
              }
            >
              <span style={{ fontSize: 13 }}>{iconFor(m)}</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: on ? '#00e68a' : '#fff', lineHeight: 1.1 }}>
                {GROUP_RU[m] ?? m}
              </span>
              <span style={{ fontSize: 9, color: on ? 'rgba(0,230,138,0.70)' : 'rgba(255,255,255,0.45)' }}>
                {on ? '✓ в приоритете' : 'нажмите → приоритет'}
              </span>
            </button>
          );
        })}
      </div>
      <MethodHint
        icon="🎯"
        title="Как работает специализация без калькулятора"
        text="Выберите 1-2 отстающие → им +30% сетов 6 недель за счёт других, не сверху. +30%/6 нед — эвристика (не РКИ); через 6 недель — баланс."
        color="#ec4899"
      />
    </div>
  );
};

/* ─── P2.11: BBConstraintsPanel — редактирование constraints (оборудование, травмы, avoidAxial, любимые/исключённые) + progression ─── */

const EQUIPMENT_OPTS = [
  { id: 'barbell', label: 'Штанга' },
  { id: 'dumbbell', label: 'Гантели' },
  { id: 'cable', label: 'Блок' },
  { id: 'machine', label: 'Тренажёр' },
  { id: 'bodyweight', label: 'Свой вес' },
  { id: 'suspension', label: 'TRX/петли' },
  { id: 'kettlebell', label: 'Гиря' },
  { id: 'band', label: 'Резина' },
  { id: 'smith', label: 'Смит' },
  { id: 'plate', label: 'Блин' },
];
const LOAD_STRATEGY_OPTS = [
  { id: 'double_progression', label: 'Двойная прогрессия' },
  { id: 'linear', label: 'Линейная' },
  { id: 'wave', label: 'Волновая' },
  { id: 'rpe_based', label: 'По RPE' },
];
const DELOAD_PROTOCOL_OPTS = [
  { id: 'pump', label: 'Памп' },
  { id: 'neural', label: 'Нейральная' },
  { id: 'full_rest', label: 'Полный отдых' },
  { id: 'mini', label: 'Микро-делод' },
];
const INTENSITY_TECHNIQUE_OPTS = [
  { id: 'none', label: 'Нет' },
  { id: 'rest_pause', label: 'Рест-пауза' },
  { id: 'drop_set', label: 'Дроп-сет' },
  { id: 'myo_reps', label: 'Мио-репс' },
  { id: 'pause_rep', label: 'Пауза' },
  { id: 'mechanical_drop', label: 'Мех. дроп' },
];

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode; color?: string }> = ({
  active,
  onClick,
  children,
  color,
}) => (
  <button
    className="editor-chip"
    aria-pressed={active}
    onClick={onClick}
    style={{
      padding: '8px 14px',
      borderRadius: 8,
      fontSize: 11,
      cursor: 'pointer',
      border: active ? '1px solid ' + (color || '#00e68a') : '1px solid rgba(255,255,255,0.08)',
      background: active ? (color || '#00e68a') + '20' : 'rgba(255,255,255,0.02)',
      color: active ? '#fff' : DIM,
      minHeight: 44,
    }}
  >
    {children}
  </button>
);

const BBConstraintsPanel: React.FC<{
  constraints: ProgramConstraints;
  progression: ProgramProgression;
  onChangeConstraints: (c: ProgramConstraints) => void;
  onChangeProgression: (p: ProgramProgression) => void;
}> = ({ constraints, progression, onChangeConstraints, onChangeProgression }) => {
  const toggleEq = (eq: string) => {
    const arr = constraints.equipment ?? [];
    onChangeConstraints({ ...constraints, equipment: arr.includes(eq) ? arr.filter((x) => x !== eq) : [...arr, eq] });
  };
  const toggleIntensity = (it: IntensityTechnique) => {
    const arr = progression.intensityTechniques ?? ['none'];
    if (it === 'none') onChangeProgression({ ...progression, intensityTechniques: ['none'] });
    else
      onChangeProgression({
        ...progression,
        intensityTechniques: arr.includes(it)
          ? arr.filter((x) => x !== it && x !== 'none')
          : [...arr.filter((x) => x !== 'none'), it],
      });
  };
  return (
    <div style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>⚙️ Параметры ББ-программы — карточки</div>
      <div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>
          Оборудование (доступное) — карточка = есть в зале
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 6 }}>
          {EQUIPMENT_OPTS.map((o) => {
            const on = (constraints.equipment ?? []).includes(o.id);
            return (
              <button
                key={o.id}
                onClick={() => toggleEq(o.id)}
                aria-pressed={on}
                className="editor-action-card"
                style={
                  on
                    ? { ...CARD_BTN_ACTIVE, minHeight: 48, padding: '8px 10px', flexDirection: 'row', gap: 8 }
                    : { ...CARD_BTN, minHeight: 48, padding: '8px 10px', flexDirection: 'row', gap: 8 }
                }
              >
                <span style={{ fontSize: 12 }}>{on ? '✓' : '○'}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: on ? '#00e68a' : '#fff' }}>{o.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Прогрессия весов — без калькулятора</div>
        <EditorPopupSelect
          value={progression.loadStrategy || 'double_progression'}
          options={LOAD_STRATEGY_OPTS.map((o) => ({ id: o.id, label: o.label }))}
          onChange={(v) => onChangeProgression({ ...progression, loadStrategy: v as LoadStrategy })}
          ariaLabel="Прогрессия весов"
          title="Стратегия прогрессии"
        />
        <div style={{ marginTop: 4 }}>
          <MethodHint
            icon="📈"
            title="Двойная прогрессия"
            text="2–10% ACSM 2009; Plotkin 2022: вес и повторы дают сходный результат. На практике: сначала расти повторами (8→12), затем +2.5 кг и снова 8."
            color="#22c55e"
          />
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Протокол делода — без калькулятора</div>
        <EditorPopupSelect
          value={progression.deloadProtocol || 'pump'}
          options={DELOAD_PROTOCOL_OPTS.map((o) => ({ id: o.id, label: o.label }))}
          onChange={(v) => onChangeProgression({ ...progression, deloadProtocol: v as DeloadProtocol })}
          ariaLabel="Протокол делода"
          title="Протокол разгрузки"
        />
        <div style={{ marginTop: 4 }}>
          <MethodHint
            icon="🔄"
            title="Делод"
            text="Делод — эвристика, не РКИ: ~1 нед каждые 5–6 нед. Полная неделя отдыха не улучшила гипертрофию и снизила силу (Coleman 2024); практика — Rogerson 2024. Объём −30%, вес тот же, RIR +2."
            color="#f59e0b"
          />
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>Интенсив-техники — карточка = приём на памп-дне</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 6 }}>
          {INTENSITY_TECHNIQUE_OPTS.map((o) => {
            const on = (progression.intensityTechniques ?? ['none']).includes(o.id as IntensityTechnique);
            const hint: Record<string, string> = {
              none: 'без добивок',
              rest_pause: '15-20с пауза',
              drop_set: '−20% вес',
              myo_reps: 'мини-сеты',
              pause_rep: 'пауза 1с',
              mechanical_drop: 'смена угла',
            };
            return (
              <button
                key={o.id}
                onClick={() => toggleIntensity(o.id as IntensityTechnique)}
                aria-pressed={on}
                className="editor-action-card"
                style={
                  on
                    ? { ...CARD_BTN_ACTIVE, minHeight: 48, padding: '8px 10px' }
                    : { ...CARD_BTN, minHeight: 48, padding: '8px 10px' }
                }
              >
                <span style={{ fontSize: 11, fontWeight: 700, color: on ? '#00e68a' : '#fff' }}>{o.label}</span>
                <span style={{ fontSize: 9, color: on ? 'rgba(0,230,138,0.70)' : 'rgba(255,255,255,0.45)' }}>
                  {hint[o.id] ?? ''}
                </span>
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: 4 }}>
          <MethodHint
            icon="🔥"
            title="Когда применять"
            text="Дроп/мио — только на последнем подходе изоляции, не на базе. 1-2 приёма на неделю достаточно."
            color="#ef4444"
          />
        </div>
      </div>
      <EditorToggle
        checked={constraints.avoidAxialLoad ?? false}
        onChange={(next) => onChangeConstraints({ ...constraints, avoidAxialLoad: next })}
        label="🦴 Убрать осевую нагрузку (присед/становая/жим стоя)"
        ariaLabel="Убрать осевую нагрузку"
      />
    </div>
  );
};

export {
  BBEditor,
  ArmEditor,
  SessionList,
  BlockList,
  SetEditor,
  PLSetEditor,
  PLEditor,
  WeakPointChips,
  BBConstraintsPanel,
};
