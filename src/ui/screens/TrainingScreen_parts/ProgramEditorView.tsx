/**
 * ProgramEditorView.tsx - extracted from ProgramManagerPanel.tsx.
 * ProgramEditor component: inline editor for a single UserProgram (BB/PL/Hybrid).
 *
 * Extracted to enable isolated testing and reduce ProgramManagerPanel size.
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getAllPrograms, type FullProgram } from '../../../engines/complete-program-library.engine';
import { cycleTemplateToFullProgram } from '../../../engines/bb/cycle-to-plan';
import { newId } from '../../../engines/user-program/user-program.types';
import type {
  UserProgram,
  UserWeek,
  UserBlock,
  ProgramProgression,
} from '../../../engines/user-program/user-program.types';
import { HybridPlanPanel } from './HybridPlanPanel';
import { MacrocyclePanel } from '../SRCBBScreen_parts/MacrocyclePanel';
import { MethodologyEncyclopedia } from './MethodologyEncyclopedia';
import { BbContextPanel } from './program-editor-context-panels';
import {
  BBEditor,
  ArmEditor,
  PLEditor,
  BBConstraintsPanel,
  TRAINING_DAY_NAMES,
  resizeTrainingSessionsTail,
  MAX_BLOCKS_PER_DAY,
} from './ProgramEditorComponents';
import { NumericDraftInput } from './NumericDraftInput';
import { EditorExportPanel } from './editor-panels/export-panel';
import {
  PlanDiagnosticsPanel,
  InteractiveVolumePanel,
  ExerciseInfoPanel,
  ProgressionCoach,
  SplitConsultant,
  PlanSummaryTable,
  AutoPeriodizationPanel,
  SubstitutionPanel,
} from './editor-panels';
import {
  LoadGuardPanel,
  RealMRVPanel,
  RIRCalibrationPanel,
  TonnageEstimatePanel,
  StickingPointPanel,
  PlateAutoPanel,
  WhatIfGuardPanel,
  ReadinessForecastPanel,
  CheckinGuardPanel,
  BiomechanicsPanel,
} from './ProGuardPanels';
import { ProPanelsGroup } from './ProPanelSection';
import { MesoHeatmap } from './MesoHeatmap';
import { ProgramNotes, ProgramStrengthScore } from './ProgramExtras';
import { ProgramRevisionsDiff } from './ProgramRevisions';
import { ProgramHistoryCard } from './ProgramHistoryCard';
import { ProgramStorageCard } from './ProgramStorageCard';
import { StrengthDiaryPanel } from './StrengthDiaryPanel';
import { CardioLinkCard } from './CardioLinkCard';
import { CardioConstructor } from './CardioConstructor';
import { EditorPopupSelect } from './EditorPopup';
import { tempoFor } from '../../../engines/bb/bb-tempo-rest';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';
import { loadTrainingProfile, useTrainingProfile, explicitOnCourseFor, type TrainingProfile } from './training-profile';
import { TrainingProfileCard } from './TrainingProfileCard';
import { subscribePlannerApply, clearPlannerApply, type PlannerApply } from './planner-bridge';
import { applyBridgePayloadDispatch, type BridgeCtx } from './planner-bridge-handlers';
import { autoFillDraftDispatchAsync, type AutoFillCtx } from './auto-fill-draft';
import { calcBBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import {
  designerToUserWeeks,
  applyDesignPhasesToWeeks,
  linkDesignToProgram,
  isProgramDesignStale,
  reapplyDesignToProgram,
  unlinkDesignFromProgram,
} from '../../../engines/periodization/designer-to-program';
import { macrocycleToBBProgram } from '../../../engines/lms/macrocycle-to-bb';
import { deserializeMacro, deserializeBbMacro } from '../../../engines/lms/macrocycle.engine';
import { loadDesigns } from '../../../engines/periodization-designer.engine';
import type { MacrocycleDesign } from '../../../engines/periodization-designer.engine';
import type { Macrocycle, BBMacrocycle } from '../../../engines/lms/macrocycle.engine';
import {
  ACCENT,
  ACCENT_LINE,
  CARD,
  BTN,
  BTN_GHOST,
  SMALL,
  DIM,
  DIM_STRONG,
  IN,
  panelStyle,
  STEP_PILL,
} from './ManualUI';
import { UI_METRICS } from './training-ui';
import {
  ManualHeader,
  ManualStepper,
  Badge,
  ProgressBar,
  InfoBanner,
  MethodHint,
  CARD_BTN,
  MANUAL_STYLE_TAG,
} from './ManualUI';
import { copyOrShareText, printHtmlApk, type ApkShareOutcome } from '../../../core/apk-share';
import { isNativeApp } from '../../../core/app-platform';
import { buildProgramIcs, downloadIcs } from './ManualExport';
import {
  buildProgramCsv,
  downloadCsv,
  buildProgramXlsx,
  downloadXlsx,
  buildProgramJsonForCoach,
  downloadJson,
  buildProgramPrintHtmlFile,
  downloadHtml,
  buildProgramQrPayload,
  buildProgramQrDataUrl,
} from './ManualExportPro';
import { labTrainingAdjust } from './lab-training-adjust';
import { suggestFeeders } from '../../../engines/bb/bb-autocoach.engine';
import { useDataLink } from '../../../core/data-link';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { localIsoDate } from '../../../core/local-date';
import { notifyPlRuntimeSaved, PL_RUNTIME_KEY } from '../../../core/pl-runtime-events';
import { useOriginalPrograms } from './useOriginalPrograms';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { buildManualLibraryPrograms, getStrengthLmsCycles } from './manual-library-sources';
import {
  FOCUS_GROUP_OPTIONS,
  SPECIALIZATION_MODE_OPTIONS,
  focusGroupLabelRu,
  hybridBbDays,
  hybridDaySplit,
  isSplitPatternCompatible,
  isValidFocusGroup,
  splitOptionsFor,
} from './manual-plan-params';
import { expandCycleWeeks, lmsCycleToSchedule, type PLScheduledDay } from '../../../engines/lms/lms-to-pl';
import {
  hybridPlDowBySession,
  hybridPlEmbeddedInBbWeeks,
} from '../../../engines/manual-constructor/hybrid-export.shared';
import { programCounts } from './program-counts';
import {
  getReferencedCycle,
  userWeekToBBPlan,
  validateProgram,
  cloneFromCycle,
  cloneFromLibrary,
  createBlank,
  createFromBuild,
  deleteRevision,
  loadUserPrograms,
} from '../../../engines/user-program/program-store';
import { buildManualRuntimePayload, availableWeeks } from '../../../engines/user-program/program-runtime';
import { writePlanRuntimeSource, runtimeToken } from '../../../engines/user-program/plan-auto-advance';
import {
  autodraftBBPlan,
  applyPhaseModulation,
  computePlanQualityFor,
  muscleAwareSets,
  makeSetsFromTemplate,
  suggestExercisesForGroup,
  analyzeManualVolume,
} from '../../../engines/manual-constructor';
import { getVolumeLandmarks, MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { manualLandmarksFor, usesManualMevCalibration } from '../../../engines/manual-constructor/manual-landmarks';
import { MevCalibrationCard } from './MevCalibrationCard';
import { MevWeeklyProtocolCard } from './MevWeeklyProtocolCard';
import { PrepCycleCard } from './PrepCycleCard';
import { ManualBbProToolsCard } from './ManualBbProToolsCard';
import { GROUP_RU } from './program-types';
import { SPLIT_PATTERNS } from '../../../engines/bb/bb-split-patterns';
import {
  resizeTrainingSessions,
  sessionDayOfWeek,
  trainingDayForIndex,
  moveWeekScheduleDay,
  resetScheduleToRecommended,
  sessionUsesRecommendedDay,
  firstFreeTrainingDay,
  syncProgramMetaWithBody,
  resizeProgramWeeks,
  weeksWithContentBeyond,
  withPhaseFlags,
  applyDeloadProtocol,
  MAX_PROGRAM_WEEKS,
} from './program-editor-logic';
import { DAY_TEMPLATES } from './ProgramEditorComponents';
import { BulkApplyCard } from './BulkApplyCard';
import { MAX_SESSIONS_PER_WEEK } from './program-block-ops';
import { useEditorToast } from './EditorToast';
import { TrainingModal } from './TrainingModal';
import { useProgramUndo } from './hooks/useProgramUndo';
import { useProgramValidation } from './hooks/useProgramValidation';
import { clearHistoryFuture, loadHistory, pushSnapshotCurrent, UNDO_HISTORY_KEY } from './hooks/program-undo-history';
import { useConfirmDialog } from './ConfirmDialog';
import { ProgramTimeline } from './ProgramTimeline';
import {
  RirWaveChart,
  QualityScorePanel,
  PlanStatsPanel,
  DupOverlayCard,
  WeeklyProgressionCard,
} from './ProgramEditorPanels2';
import type { ManualMode } from './ProgramManagerPanel';
import { CycleTemplatesPanel } from './CycleTemplatesPanel';
import { QualityChecklistCard } from './QualityChecklistCard';
import { PlannerToolsPanel } from './PlannerToolsPanel';
import { PlDeadpointsBarPathCard } from './PlDeadpointsBarPathCard';
import { ManualLibraryDrawer } from './ManualLibraryDrawer';
import { MANUAL_STORAGE_KEYS } from '../../../engines/manual-constructor/manual-storage';
import { applyDupToManualProgram, recommendDupForProgram, type DUPMode } from '../../../engines/manual-constructor';

import {
  GOAL_OPTS_BB as CENTRAL_GOAL_BB2,
  GOAL_OPTS_PL as CENTRAL_GOAL_PL2,
  GOAL_OPTS_HYBRID as CENTRAL_GOAL_HYBRID2,
  goalLabelOf as centralGoalLabelOf2,
} from '../../../engines/goals';
import {
  ruAdjCount,
  ruCount,
  RU_ADJ_TRAINING,
  RU_BLOCKS,
  RU_DAYS,
  RU_ENTRIES,
  RU_WEEKS,
} from '../../../engines/ru-plural';
export const GOAL_OPTS_BB = CENTRAL_GOAL_BB2;
export const GOAL_OPTS_PL = CENTRAL_GOAL_PL2;
export const GOAL_OPTS_HYBRID = CENTRAL_GOAL_HYBRID2;
function goalLabelOf(id: string): string {
  return centralGoalLabelOf2(id);
}
/** Опции целей с дефолтными id направлений (powerlifting/powerbuilding), которых
 *  нет в центральных списках, + текущее значение, чтобы селект не показывал «—». */
function goalOptionsFor(direction: string, current: string): Array<{ id: string; label: string }> {
  const base =
    direction === 'pl'
      ? GOAL_OPTS_PL
      : direction === 'hybrid'
        ? GOAL_OPTS_HYBRID
        : direction === 'bb'
          ? GOAL_OPTS_BB
          : GOAL_OPTS_BB;
  const extra: Array<{ id: string; label: string }> = [];
  if (direction === 'pl' && !base.some((o) => o.id === 'powerlifting')) {
    extra.push({ id: 'powerlifting', label: 'Сила (ПЛ)' });
  }
  if (direction === 'hybrid') {
    if (!base.some((o) => o.id === 'powerbuilding')) extra.push({ id: 'powerbuilding', label: 'Powerbuilding' });
    if (!base.some((o) => o.id === 'strength_mass')) extra.push({ id: 'strength_mass', label: 'Сила+Масса' });
  }
  const all = [...base, ...extra];
  if (current && !all.some((o) => o.id === current)) {
    all.push({ id: current, label: goalLabelOf(current) });
  }
  return all.map((o) => ({ id: o.id, label: o.label }));
}
const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Опытный' },
  { id: 'enhanced', label: 'Enhanced' },
];
/** ББ-параметры редактора (паритет с ББ-авто): '' = авто-подбор движка. */
const BB_META_FOCUS_OPTS = [
  { id: '', label: '🤖 Авто' },
  { id: 'strength', label: '💪 Сила' },
  { id: 'hypertrophy', label: '🏋 Масса' },
  { id: 'endurance', label: '🏃 Выносливость' },
];
const BB_META_LOAD_OPTS = [
  { id: '', label: '🤖 Авто' },
  { id: 'double_progression', label: '🔄 Double progression' },
  { id: 'linear', label: '📈 Linear' },
  { id: 'wave', label: '🌊 Wave' },
  { id: 'rpe_based', label: '🎯 RPE-based' },
];
const BB_META_VOLUME_OPTS = [
  { id: '', label: '🤖 Авто' },
  { id: 'mev', label: 'MEV — минимум' },
  { id: 'mav', label: 'MAV — оптимум' },
  { id: 'mrv', label: 'MRV — максимум' },
];
/** Техники интенсивности из BB-авто. Пустое значение = авто-подбор движком;
 *  явный `none` («Без техники») — осознанный запрет техник (как в INTENSITY_TECHNIQUES). */
const BB_META_INTENSITY_OPTS = [
  { id: '', label: '🤖 Авто' },
  ...(
    [
      'rest_pause',
      'drop_set',
      'myo_reps',
      'pause_rep',
      'mechanical_drop',
      'negative',
      'twenty_ones',
      'none',
    ] as IntensityTechnique[]
  ).map((id) => ({ id, label: INTENSITY_TECHNIQUES[id].label })),
];
const bbFocusLabelRu = (v: string): string =>
  (({ strength: 'Сила', hypertrophy: 'Масса', endurance: 'Выносливость' }) as Record<string, string>)[v] ?? v;
const bbIntensityLabelRu = (v: string): string =>
  (INTENSITY_TECHNIQUES as Record<string, { label?: string } | undefined>)[v]?.label ?? v;
const DIR_COLOR: Record<string, string> = {
  bb: '#00e68a',
  pl: '#a78bfa',
  hybrid: '#3b82f6',
  arm: '#f59e0b',
  combat: '#f97316',
};
const DIR_LABEL: Record<string, string> = {
  bb: 'ББ',
  pl: 'ПЛ',
  hybrid: 'Hybrid',
  arm: 'АРМ',
  combat: '🥊 Единоборства',
};
const SOURCE_LABEL: Record<string, string> = {
  custom: 'своя',
  cloned_library: 'из библиотеки',
  cloned_cycle: 'клон цикла',
  from_build: 'из сборки',
};

/* P0: baseline «последнего сохранения» переживает размонтирование ProgramEditor
 * (переход на шаг «Итог» и обратно). Ключ — id программы; createdAt отличает
 * новый инстанс с тем же id (пересоздание/тесты), чтобы не тащить чужой baseline.
 * Хранится именно JSON baseline: возврат программы с тем же id через Undo
 * создаёт новый объект-снимок, но не должен подменять baseline грязным снимком. */
const lastSavedPrograms = new Map<string, { createdAt: string; json: string }>();

function safeProgramJson(p: UserProgram): string {
  try {
    return JSON.stringify(p);
  } catch {
    return '';
  }
}

/** JSON без волатильных полей сохранения (updatedAt/revisions): позволяет
 *  узнать, что текущее состояние уже записано в хранилище вне редактора. */
function canonicalProgramJson(p: UserProgram): string {
  try {
    const parsed = JSON.parse(JSON.stringify(p)) as UserProgram;
    if (parsed?.meta) {
      delete (parsed.meta as { updatedAt?: unknown }).updatedAt;
      delete (parsed.meta as { revisions?: unknown }).revisions;
    }
    return JSON.stringify(parsed);
  } catch {
    return safeProgramJson(p);
  }
}

function baselineIdentity(p: UserProgram): string {
  return String(p.meta.createdAt ?? '');
}

/** Baseline для (пере)монтирования: из map, если это тот же инстанс программы
 *  (тот же объект состояния родителя при возврате с «Итога») либо текущий JSON;
 *  внешнее сохранение (Итог/панель) распознаётся по хранилищу.
 *  sameAsCurrent позволяет не сериализовать программу второй раз ради isDirty. */
function readSavedBaseline(p: UserProgram): { json: string; sameAsCurrent: boolean } {
  const currentJson = safeProgramJson(p);
  const entry = lastSavedPrograms.get(p.meta.id);
  if (entry && entry.createdAt === baselineIdentity(p)) {
    if (entry.json !== currentJson) {
      try {
        const stored = loadUserPrograms().find((x) => x.meta.id === p.meta.id);
        if (stored && canonicalProgramJson(stored) === canonicalProgramJson(p)) {
          entry.json = currentJson;
          return { json: currentJson, sameAsCurrent: true };
        }
      } catch {
        /* хранилище недоступно — держим прежний baseline */
      }
    }
    return { json: entry.json, sameAsCurrent: entry.json === currentJson };
  }
  lastSavedPrograms.set(p.meta.id, {
    createdAt: baselineIdentity(p),
    json: currentJson,
  });
  return { json: currentJson, sameAsCurrent: true };
}

function rememberSavedBaseline(p: UserProgram, json?: string): void {
  const value = json ?? safeProgramJson(p);
  lastSavedPrograms.set(p.meta.id, {
    createdAt: baselineIdentity(p),
    json: value,
  });
}

/** Сравнение текущей программы с baseline «последнего сохранения».
 *  Ошибка сериализации трактуется как «есть несохранённые изменения». */
function programDiffersFromBaseline(program: UserProgram, baseline: string | null): boolean {
  try {
    return JSON.stringify(program) !== baseline;
  } catch {
    return true;
  }
}

/** Структурное равенство в семантике JSON.stringify (undefined-поля игнорируются).
 *  Быстрый путь для isDirty: на 52-недельной программе не сериализует всё дерево
 *  на каждый символ, а выходит на первом же отличии (обычно meta.title / одна неделя). */
function programsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!programsEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj).filter((k) => aObj[k] !== undefined);
  const bKeys = Object.keys(bObj).filter((k) => bObj[k] !== undefined);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bObj, key)) return false;
    if (!programsEqual(aObj[key], bObj[key])) return false;
  }
  return true;
}

/** Базовая раскладка клавиши: e.code не зависит от RU/EN раскладки, key — фолбэк. */
function keyMatches(e: KeyboardEvent, code: string, ...keys: string[]): boolean {
  if (e.code === code) return true;
  const key = (e.key || '').toLowerCase();
  return keys.some((k) => k.toLowerCase() === key);
}

/**
 * Собирает пути скалярных (string/number) листьев, изменившихся между a и b.
 * Возвращает false при структурном изменении: длина массива, добавление/удаление
 * объекта/массива, boolean/иной тип. `weightMode` — служебный переключатель
 * единиц, меняется вместе с весом/%1RM и отдельной правкой не считается.
 */
function collectScalarLeafChanges(a: unknown, b: unknown, prefix: string, out: string[]): boolean {
  if (a === b) return true;
  const aScalar = typeof a === 'string' || typeof a === 'number';
  const bScalar = typeof b === 'string' || typeof b === 'number';
  if (aScalar || bScalar) {
    // Скаляр ↔ скаляр (в т.ч. число ↔ строка диапазона повторов) или поле появилось/исчезло.
    if ((aScalar && bScalar) || a == null || b == null) {
      out.push(prefix);
      return true;
    }
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (!collectScalarLeafChanges(a[index], b[index], `${prefix}.${index}`, out)) return false;
    }
    return true;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
  for (const key of keys) {
    if (key === 'weightMode') continue;
    if (!collectScalarLeafChanges(aObj[key], bObj[key], prefix ? `${prefix}.${key}` : key, out)) {
      return false;
    }
  }
  return true;
}

/** Sentinel `singleScalarEditKey`: состояния семантически равны (no-op, не структурная правка). */
const NOOP_SCALAR_EDIT_KEY = '';

/**
 * Если два состояния программы отличаются только скалярными полями (набор
 * текста/чисел в одном поле или связанных полях вроде %1RM + пересчитанный вес) —
 * возвращает ключ для коалесцирования undo-снапшотов. `NOOP_SCALAR_EDIT_KEY` —
 * изменений нет (например, клик степпера на границе клампа или blur без правки),
 * `undefined` — правка структурная (добавление/удаление сета/блока/недели, смена длины массива)
 * либо изменились только игнорируемые `weightMode`-поля (🧮/VBT→кг): такую правку
 * нельзя отбрасывать как no-op — модель обязана обновиться.
 */
function singleScalarEditKey(a: unknown, b: unknown): string | undefined {
  const paths: string[] = [];
  if (!collectScalarLeafChanges(a, b, '', paths)) return undefined;
  // Пути пусты, когда скалярных листьев нет вообще: это либо настоящий no-op
  // (степпер на границе клампа, blur без правки), либо правка только `weightMode`.
  // Глубокое равенство (та же семантика, что у JSON.stringify) отличает одно от другого.
  if (paths.length === 0) return programsEqual(a, b) ? NOOP_SCALAR_EDIT_KEY : undefined;
  return paths.length === 1 ? paths[0] : paths.sort().join('|');
}

/** Библиотека ББ-пикеров редактора: паритет с хабом/ББ-авто — BB-циклы LMS
 *  добавлены, программы направления `strength` исключены. */
export function editorLibraryPrograms(originalPrograms: FullProgram[] = []): FullProgram[] {
  return buildManualLibraryPrograms(originalPrograms);
}

/** ПЛ-пикеры редактора: только силовые LMS-циклы (без ББ-циклов `cycle-bb-*`). */
export function editorPlCycleList(): SRCycleTemplate[] {
  return getStrengthLmsCycles();
}

/** Авто-черновик умеет собирать только ББ/ПЛ/Hybrid (см. auto-fill-draft.ts):
 *  для АРМ и единоборств кнопка должна быть недоступна с честной подсказкой,
 *  а не «нажимается — и ничего». */
export function autoFillSupportsDirection(direction: string): boolean {
  return direction === 'bb' || direction === 'pl' || direction === 'hybrid';
}

/** Есть ли в программе заполненные упражнения (любое направление) — защита
 *  авто-черновика от перезаписи без подтверждения. Combat раньше не считался,
 *  и авто-сборка могла молча затереть заполненные единоборства. */
export function programHasContent(program: UserProgram): boolean {
  if (
    program.bb?.weeks?.some((w) =>
      w.sessions.some((s) => s.blocks.some((b) => b.exerciseName && b.exerciseName.trim())),
    )
  )
    return true;
  if (
    program.arm?.weeks?.some((w) =>
      w.sessions.some((s) => s.blocks.some((b) => b.exerciseName && b.exerciseName.trim())),
    )
  )
    return true;
  if (
    program.combat?.weeks?.some((w) =>
      w.sessions.some((s) => s.blocks.some((b) => b.exerciseName && b.exerciseName.trim())),
    )
  )
    return true;
  // PL-LMS: содержимое живёт в иммутабельном цикле, а не в customWeeks-стартере.
  if (program.pl?.sourceCycleId && getReferencedCycle(program)) return true;
  if (
    program.pl?.customWeeks?.some((w) =>
      (w.days ?? []).some((d) => (d.exercises ?? []).some((e) => e.name && e.name.trim())),
    )
  )
    return true;
  if (
    program.hybrid?.bbWeeks?.some((w) =>
      w.sessions?.some((s) => (s.blocks ?? []).some((b) => b.exerciseName && b.exerciseName.trim())),
    )
  )
    return true;
  // Hybrid форма 2: сила в plRef-цикле при пустых bbWeeks (только если выбраны
  // сессии цикла — createBlank('hybrid') держит sourceCycleId-заглушку с пустым sessionIndices).
  if (
    program.hybrid?.plRef?.sourceCycleId &&
    (program.hybrid.plRef.sessionIndices?.length ?? 0) > 0 &&
    getCycleById(program.hybrid.plRef.sourceCycleId)
  )
    return true;
  return false;
}

/** Неделя выполнения всегда внутри доступных недель: после уменьшения
 *  «Недель» не должно остаться публикуемой невидимой недели. */
export function clampExecWeek(week: number, weeks: number): number {
  const total = Math.max(1, Math.round(Number.isFinite(weeks) ? weeks : 1));
  const value = Number.isFinite(week) ? Math.round(week) : 1;
  return Math.max(1, Math.min(total, value));
}

/** Внутренние шаги редактора — единый конструктор с режимами без перегрузки.
 *  Standard: Параметры → Недели (2 шага). Pro: Профиль → Параметры → Недели (3 шага).
 *  Анализ / Обратная связь / Инструменты — не отдельные шаги, а аккордеоны внутри «Недели»
 *  (прогрессивное раскрытие, рендерятся лениво по isPro). Это сохраняет ручной контроль
 *  (недели→упражнения — ядро) и убирает прыжки 6→3 клика до Итога. */
type EditorStep = 'profile' | 'params' | 'weeks' | 'analysis' | 'feedback' | 'tools';
const STANDARD_EDITOR_STEPS: EditorStep[] = ['params', 'weeks'];
const PRO_EDITOR_STEPS: EditorStep[] = ['profile', 'params', 'weeks'];
const EDITOR_STEP_LABELS: Record<EditorStep, string> = {
  profile: '👤 Профиль',
  params: '🎛 Параметры',
  weeks: '🗓 Недели',
  analysis: '📊 Анализ',
  feedback: '🔄 Обратная связь',
  tools: '🔧 Инструменты',
};
const EDITOR_STEP_BTN_LABELS: Record<EditorStep, string> = {
  profile: 'Профиль',
  params: 'Параметры',
  weeks: 'Недели',
  analysis: 'Анализ',
  feedback: 'Обратная связь',
  tools: 'Инструменты',
};
const EDITOR_STEP_INFO: Record<EditorStep, { title: string; hint: string }> = {
  profile: { title: 'Данные атлета', hint: 'ПМ, workMax, оборудование и ограничения — основа авто-сборки' },
  params: { title: 'Параметры программы', hint: 'Название, цель, уровень, дни и недели + заметки тренера' },
  weeks: { title: 'Недели и упражнения', hint: 'Расписание недели, упражнения, сеты, веса и RIR' },
  analysis: { title: 'Метрики и периодизация', hint: 'Score, MRV, объём, прогрессия и лаб-коррекция' },
  feedback: { title: 'Обратная связь', hint: 'sRPE, RIR-калибровка, готовность, чек-ин и what-if' },
  tools: { title: 'Инструменты и история', hint: 'Подбор сплита, замены, ПЛ-диагностика и ревизии' },
};

/**
 * Плотность редактора на узком экране (APK ~412dp) — добавляется к MANUAL_STYLE_TAG
 * внутри того же <style>. До этой настройки неделя → день → упражнение → подход были
 * вертикальной лентой: у каждой шапки 10px сверху и 8px снизу, название упражнения
 * уходило во вторую строку, а подход занимал 3–4 ряда управления.
 *
 * Здесь уменьшаются только отступы и раскладка: ни одна кнопка/поле не скрываются
 * (никакого display:none для интерактива), тач-норма 44px остаётся. !important стоит
 * ровно там, где иначе не победить инлайн-стили шапок и уже существующие !important
 * правила styles.css (мобильная сетка подходов).
 *
 * jsdom не считает @media: тест проверяет текст этих правил регэкспом.
 */
export const EDITOR_DENSITY_CSS = `
@media (max-width: 520px) {
  /* ── Карточки неделя/день/упражнение: меньше вертикальных отступов ── */
  .manual-constructor--editor .editor-week-card > .editor-week-head { padding: 6px 8px 4px !important; }
  .manual-constructor--editor .editor-session-heading { padding: 5px 8px 3px !important; margin: 0 0 4px; }
  .manual-constructor--editor .editor-exercise-card { padding: 5px 8px !important; gap: 4px !important; }
  .manual-constructor--editor .editor-week-meta { padding: 4px 8px !important; gap: 4px !important; }

  /* ── Кикеры и шапка схемы подходов: без пустых отступов ── */
  .manual-constructor--editor .editor-kicker { margin: 0; font-size: 8.5px; line-height: 1.15; }
  .manual-constructor--editor .editor-sets-heading { padding: 0 2px; margin-bottom: 2px; }
  .manual-constructor--editor .editor-sets-help {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 9.5px;
    line-height: 1.2;
  }

  /* ── Строка упражнения: название одной строкой, метрики чипами в ряд ── */
  .manual-constructor--editor .editor-exercise-heading {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 4px;
    overflow: hidden;
    margin-bottom: 4px;
    padding: 0 2px 4px;
  }
  .manual-constructor--editor .editor-exercise-heading > div:first-child { min-width: 0; flex: 1 1 auto; }
  .manual-constructor--editor .editor-exercise-card .editor-exercise-title {
    max-width: 100%;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
  }
  .manual-constructor--editor .editor-exercise-status {
    flex: 0 0 auto;
    padding: 2px 6px;
    font-size: 9.5px;
    white-space: nowrap;
  }

  /* ── Подход: «# | вес | повторы | RIR» одной сеткой, остальное — ниже ── */
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row {
    display: grid;
    grid-template-columns: 28px 1fr 1fr 1fr;
    /* !important: мобильная сетка styles.css уже задала end/6px с !important. */
    align-items: center !important;
    gap: 4px 6px !important;
    min-height: 40px;
  }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > * { min-width: 0; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .editor-set-index { grid-column: 1; grid-row: 1; }
  /* Порядок колонок как в задаче: подход | вес | повторы | RIR. */
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-field--weight { grid-column: 2; grid-row: 1; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-field[data-label='Повторы'] { grid-column: 3; grid-row: 1; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-field[data-label='RIR'] { grid-column: 4; grid-row: 1; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-field--rest { grid-column: 1; grid-row: 2; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-tempo { grid-column: 2; grid-row: 2; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-calc { grid-column: 3; grid-row: 2; justify-self: center; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-delete { grid-column: 4; grid-row: 2; justify-self: center; }
  /* ✕/🧮 держат норму 44px: у ✕ инлайн minHeight:32, каскадом его не победить. */
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-calc,
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-delete {
    min-width: 44px !important;
    min-height: 44px !important;
  }
  /* Условные поля (проценты, блины, холд) — только когда включены, ниже основных. */
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-field--pct { grid-column: 1 / span 2; grid-row: 3; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-plates { grid-column: 3 / span 2; grid-row: 3; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-hold { grid-column: 1 / span 2; grid-row: 4; }
  .manual-constructor--editor .editor-exercise-card .bb-set-editor .bb-set-row > .bb-set-hold-unit { grid-column: 3; grid-row: 4; align-self: center; }
}
`;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtPct(pct: number): number {
  return Math.round(pct * 10000) / 100;
}

/**
 * Окно QR/payload: только локальная QR-картинка (внешний api.qrserver.com не используется),
 * title и payload экранируются — meta.title с `<img onerror>` не должен выполняться.
 * Импорта по QR в приложении нет, поэтому подпись честная: «данные плана».
 */
export function buildQrWindowHtml(title: string, payload: string, qrDataUrl = ''): string {
  const safeTitle = escapeHtml(title);
  const safePayload = escapeHtml(payload);
  const src = /^data:image\//i.test(qrDataUrl) ? escapeHtml(qrDataUrl) : '';
  const img = src
    ? `<img src="${src}" alt="QR" style="width:320px;height:320px;border:1px solid #e5e7eb;border-radius:12px"/>`
    : '';
  return `<html><head><meta charset="utf-8"><title>QR — ${safeTitle}</title></head><body style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:20px;font-family:sans-serif"><h3>${safeTitle}</h3>${img}<pre style="max-width:600px;word-break:break-all;background:#f9fafb;padding:10px;border-radius:8px;font-size:11px;white-space:pre-wrap">${safePayload}</pre><p style="font-size:11px;color:#6b7280">Данные плана (JSON). Импорт по QR не поддерживается — скопируйте текст.</p></body></html>`;
}

/** HTML печатной версии программы. Все пользовательские строки экранируются,
 *  combat печатается как BB, подходы — отдельными строками с RIR и весом. */
/** Понятная подпись для ПЛ-упражнения без имени (стартер/визард хранят только `lift`). */
const PL_LIFT_LABEL: Record<string, string> = {
  squat: 'Присед',
  bench: 'Жим',
  dead: 'Тяга',
  accessory: 'Аксессуар',
};

/** Заметка/техника блока для печати: `technique` + `note || comment`, без выдуманных полей. */
function printedBlockDetails(b: { technique?: unknown; note?: unknown; comment?: unknown }): string {
  const parts: string[] = [];
  if (typeof b.technique === 'string' && b.technique.trim()) parts.push(`Техника: ${b.technique.trim()}`);
  const note =
    typeof b.note === 'string' && b.note.trim()
      ? b.note.trim()
      : typeof b.comment === 'string' && b.comment.trim()
        ? b.comment.trim()
        : '';
  if (note) parts.push(note);
  return parts.join(' · ');
}

/** Детали сессии для печати: длительность/разминка/заминка — только заданные. */
function printedSessionDetails(s: { estimatedMin?: unknown; warmup?: unknown; cooldown?: unknown }): string {
  const parts: string[] = [];
  if (typeof s.estimatedMin === 'number' && Number.isFinite(s.estimatedMin) && s.estimatedMin > 0) {
    parts.push(`~${s.estimatedMin} мин`);
  }
  if (typeof s.warmup === 'string' && s.warmup.trim()) parts.push(`Разминка: ${s.warmup.trim()}`);
  if (typeof s.cooldown === 'string' && s.cooldown.trim()) parts.push(`Заминка: ${s.cooldown.trim()}`);
  if (!parts.length) return '';
  return `<p style="margin:2px 0 8px;padding:6px 10px;background:#f5f5f5;border-left:3px solid #9ca3af;font-size:11px;color:#374151;white-space:pre-wrap">${escapeHtml(parts.join(' · '))}</p>`;
}

/** Фаза/делод LMS-недели по авторской разметке цикла (sourcePhases/phases/deloadWeeks/period). */
function cycleWeekPhaseInfo(
  cycle: SRCycleTemplate | undefined,
  weekNumber: number,
): { phaseLabel: string; deload: boolean } {
  const phaseBlocks = cycle?.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle?.meta.phases;
  const block = phaseBlocks?.find((b) => weekNumber >= b.weekStart && weekNumber <= b.weekEnd);
  const deload = block?.phase === 'deload' || cycle?.meta.deloadWeeks?.includes(weekNumber) === true;
  const phaseLabel =
    block?.phase === 'build'
      ? 'intensification'
      : block?.phase === 'peak'
        ? 'peaking'
        : block?.phase === 'deload' || deload
          ? 'deload'
          : cycle?.meta.period === 'peak'
            ? 'peaking'
            : 'accumulation';
  return { phaseLabel, deload };
}

/** Подписи фаз LMS-цикла для печатной сводки (RU). */
const PRINTED_PHASE_LABEL_RU: Record<string, string> = {
  accumulation: 'Накопление',
  intensification: 'Интенсификация',
  deload: 'Разгрузка',
  peaking: 'Пик',
};

/**
 * Сводка фаз LMS-цикла для PDF: подряд идущие недели с одинаковой фазой
 * группируются в диапазоны («Накопление — нед 1–4 · Разгрузка — нед 5»).
 * Учитывает повтор цикла по кругу тем же `cycleWeek`, что и таблицы недель.
 */
function printedCyclePhaseSummary(cycle: SRCycleTemplate | undefined, totalWeeks: number, cycleWeeks: number): string {
  if (!cycle || totalWeeks < 1) return '';
  const groups: Array<{ phase: string; from: number; to: number }> = [];
  const period = Math.max(1, cycleWeeks);
  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const cycleWeek = ((weekNumber - 1) % period) + 1;
    const { phaseLabel } = cycleWeekPhaseInfo(cycle, cycleWeek);
    const last = groups[groups.length - 1];
    if (last && last.phase === phaseLabel) last.to = weekNumber;
    else groups.push({ phase: phaseLabel, from: weekNumber, to: weekNumber });
  }
  if (groups.length === 0) return '';
  return (
    'Фазы цикла: ' +
    groups
      .map((g) => {
        const label = PRINTED_PHASE_LABEL_RU[g.phase] ?? g.phase;
        const range = g.from === g.to ? `нед ${g.from}` : `нед ${g.from}–${g.to}`;
        return `${label} — ${range}`;
      })
      .join(' · ')
  );
}

/** Таблицы дней LMS-цикла для печати (PL LMS и ПЛ-часть hybrid формы 2). */
function printLmsCycleDays(dayList: PLScheduledDay[]): string[] {
  const out: string[] = [];
  for (const pd of dayList) {
    const dayTitle = pd.dowLabel ? `${pd.label} · ${pd.dowLabel}` : pd.label;
    out.push(
      `<table><thead><tr><th colspan="7">${escapeHtml(dayTitle)}</th></tr><tr><th>Упражнение</th><th>Группа</th><th>%1RM</th><th>Повт</th><th>Сетов</th><th>RIR</th><th>Вес</th></tr></thead><tbody>`,
    );
    for (const ex of pd.exercises as any[]) {
      const groups = Array.isArray(ex.sets) && ex.sets.length ? ex.sets : [null];
      groups.forEach((st: any, si: number) => {
        out.push(
          `<tr><td>${si === 0 ? escapeHtml(ex.name) : ''}</td><td>${si === 0 ? escapeHtml(ex.muscleGroup || '') : ''}</td><td>${typeof st?.pct === 'number' && st.pct > 0 ? fmtPct(st.pct) + '%' : '-'}</td><td>${escapeHtml(st?.reps ?? '-')}</td><td>${escapeHtml(st?.sets ?? '-')}</td><td>${escapeHtml(st?.rir ?? '-')}</td><td>${typeof st?.weight === 'number' && st.weight > 0 ? escapeHtml(st.weight) + ' кг' : '-'}</td></tr>`,
        );
      });
    }
    out.push('</tbody></table>');
  }
  return out;
}

/** ББ-параметры печатной шапки: только заданные значения (без выдумок). */
const PRINTED_LOAD_LABEL_RU: Record<string, string> = {
  double_progression: 'Double progression',
  linear: 'Linear',
  wave: 'Wave',
  rpe_based: 'RPE-based',
};
const PRINTED_VOLUME_LABEL_RU: Record<string, string> = { mev: 'MEV', mav: 'MAV', mrv: 'MRV' };

function printedMetaParams(program: UserProgram): string[] {
  const m = program.meta;
  const parts: string[] = [];
  const split = typeof m.splitPattern === 'string' ? m.splitPattern.trim() : '';
  if (split) {
    parts.push(`Сплит: ${SPLIT_PATTERNS.find((p) => p.id === split)?.name ?? split}`);
  }
  const focus = typeof m.trainingFocus === 'string' ? m.trainingFocus.trim() : '';
  if (focus) parts.push(`Фокус: ${bbFocusLabelRu(focus)}`);
  const load = typeof m.loadStrategy === 'string' ? m.loadStrategy.trim() : '';
  if (load) parts.push(`Прогрессия: ${PRINTED_LOAD_LABEL_RU[load] ?? load}`);
  const volume = typeof m.volumeGoal === 'string' ? m.volumeGoal.trim() : '';
  if (volume) parts.push(`Объём: ${PRINTED_VOLUME_LABEL_RU[volume] ?? volume}`);
  const intensity = typeof m.intensityTechnique === 'string' ? m.intensityTechnique.trim() : '';
  if (intensity) parts.push(`Интенсивность: ${bbIntensityLabelRu(intensity)}`);
  const focusGroup = typeof m.focusGroup === 'string' ? m.focusGroup.trim() : '';
  if (focusGroup) parts.push(`Специализация: ${focusGroupLabelRu(focusGroup)}`);
  if (m.specializationMode === true) parts.push('Режим специализации');
  return parts;
}

/** Бейджи сессии для печати: phaseOverride/character — только заданные. */
function printedSessionBadges(s: { phaseOverride?: unknown; character?: unknown }): string {
  const parts: string[] = [];
  if (typeof s.phaseOverride === 'string' && s.phaseOverride.trim()) parts.push(`фаза: ${s.phaseOverride.trim()}`);
  if (typeof s.character === 'string' && s.character.trim()) parts.push(s.character.trim());
  return parts.join(' · ');
}

/** Сводка объёма для PDF (паритет с HTML/XLSX): пик effective vs MEV/MAV/MRV. */
function printedVolumeSummaryHtml(program: UserProgram): string {
  try {
    const level = program.meta.level || 'intermediate';
    const ana = analyzeManualVolume(program, level);
    const muscles = Object.keys(ana.peakEffective).sort();
    if (muscles.length === 0) return '';
    // Личный MEV применяется только ручному ББ/hybrid-контуру; PL/ARM/COMBAT — популяционные.
    const useCalibration = usesManualMevCalibration(program);
    const rows = muscles
      .map((muscle) => {
        const lm = useCalibration ? manualLandmarksFor(level, muscle) : getVolumeLandmarks(level, muscle);
        const peak = Math.round(ana.peakEffective[muscle] || 0);
        const status = lm ? (peak > lm.mrv ? '🔴' : peak >= lm.mav ? '🟡' : peak >= lm.mev ? '🟢' : '🔵') : '';
        return `<tr><td>${escapeHtml(MUSCLE_LABEL_RU[muscle] ?? muscle)}</td><td>${peak}</td><td>${lm ? `${lm.mev}/${lm.mav}/${lm.mrv}` : '-'}</td><td>${status}</td></tr>`;
      })
      .join('');
    return `<h2>Сводка объёма (effective, пик/нед)</h2><table><thead><tr><th>Мышца</th><th>Пик</th><th>MEV/MAV/MRV</th><th>Статус</th></tr></thead><tbody>${rows}</tbody></table>`;
  } catch {
    return '';
  }
}

export function buildPrintedProgramHtml(program: UserProgram): string {
  const safeTitle = escapeHtml(program.meta.title);
  const html: string[] = [];
  html.push(
    `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>${safeTitle}</title><style>`,
  );
  html.push('body{font-family:"Segoe UI",Arial,"Noto Sans",sans-serif;margin:20px;color:#1a1a1a;background:#fff}');
  html.push('h1{font-size:20px;margin:0 0 6px}h2{font-size:14px;margin:16px 0 6px;color:#333}');
  html.push('table{border-collapse:collapse;width:100%;margin:6px 0;font-size:12px}');
  html.push('th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}th{background:#f0f0f0}');
  html.push('.meta{color:#666;font-size:11px;margin-bottom:12px}');
  html.push(
    '.phase{display:inline-block;padding:2px 8px;border-radius:4px;font-size:10px;font-weight:700;margin-left:6px}',
  );
  html.push('</style></head><body>');
  html.push(`<h1>${safeTitle}</h1>`);
  html.push(
    `<div class="meta">Цель: ${escapeHtml(goalLabelOf(program.meta.goal))} · Уровень: ${escapeHtml(LEVEL_OPTS.find((l) => l.id === program.meta.level)?.label ?? program.meta.level)} · ${escapeHtml(program.meta.daysPerWeek)} дн/нед × ${escapeHtml(program.meta.weeks)} нед</div>`,
  );
  const metaParams = printedMetaParams(program);
  if (metaParams.length > 0) {
    html.push(`<div class="meta">${escapeHtml(metaParams.join(' · '))}</div>`);
  }
  // F2.5: тренерские заметки в PDF
  if (program.meta.notes) {
    html.push(
      `<div style="white-space:pre-wrap;background:#f5f5f5;padding:10px;border-left:3px solid #60a5fa;margin:10px 0;font-size:11px;color:#333;">📝 <b>Заметки тренера:</b><br>${escapeHtml(program.meta.notes)}</div>`,
    );
  }
  const volumeSummary = printedVolumeSummaryHtml(program);
  if (volumeSummary) html.push(volumeSummary);
  const weekBodyWeeks = program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks;
  if (weekBodyWeeks) {
    for (const w of weekBodyWeeks) {
      html.push(
        `<h2>Неделя ${escapeHtml(w.week)} <span class="phase" style="background:${w.deload ? '#f59e0b20' : '#00e68a20'};color:${w.deload ? '#f59e0b' : '#00e68a'}">${escapeHtml(w.phase)}${w.deload ? ' · делод' : ''}</span></h2>`,
      );
      if (w.note)
        html.push(
          `<p style="margin:2px 0 8px;padding:6px 10px;background:#f0fdf4;border-left:3px solid #00e68a;font-size:11px;color:#166534;white-space:pre-wrap">🗓 Неделя: ${escapeHtml(w.note)}</p>`,
        );
      for (const s of w.sessions) {
        const sessionBadges = printedSessionBadges(s);
        html.push(
          `<table><thead><tr><th colspan="9">${escapeHtml(s.name || 'День')} ${s.focus ? '· ' + escapeHtml(s.focus) : ''}${sessionBadges ? ' · ' + escapeHtml(sessionBadges) : ''}</th></tr><tr><th>Упражнение</th><th>Группа</th><th>Сет</th><th>Повт</th><th>RIR</th><th>Вес</th><th>Темп</th><th>Суперсет</th><th>Заметка/техника</th></tr></thead><tbody>`,
        );
        for (const b of s.blocks) {
          if (!b.exerciseName) continue;
          const sup = b.supersetWith ? '⊕' : '-';
          const sets: Array<(typeof b.sets)[number] | null> = b.sets.length ? b.sets : [null];
          const blockDetails = printedBlockDetails(b);
          sets.forEach((st, si) => {
            const tempo = st?.tempo || b.tempoSpec || '-';
            html.push(
              `<tr><td>${si === 0 ? escapeHtml(b.exerciseName) : ''}</td><td>${si === 0 ? escapeHtml(GROUP_RU[b.muscle] ?? b.muscle) : ''}</td><td>${si + 1}</td><td>${escapeHtml(st?.reps ?? '-')}</td><td>${escapeHtml(st?.rir ?? '-')}</td><td>${st && typeof st.weight === 'number' ? escapeHtml(st.weight) + ' кг' : '-'}</td><td>${escapeHtml(tempo)}</td><td>${si === 0 ? escapeHtml(sup) : ''}</td><td>${si === 0 ? escapeHtml(blockDetails) : ''}</td></tr>`,
            );
          });
        }
        html.push('</tbody></table>');
        const sessionDetails = printedSessionDetails(s);
        if (sessionDetails) html.push(sessionDetails);
        if (s.note)
          html.push(
            `<p style="margin:2px 0 8px;padding:6px 10px;background:#f0fdf4;border-left:3px solid #00e68a;font-size:11px;color:#166534;white-space:pre-wrap">💬 ${escapeHtml(s.note)}</p>`,
          );
      }
    }
  } else if (program.pl) {
    // P4-4: PL в PDF — customWeeks (таблицы) или LMS-расписание.
    // Если sourceCycleId «протух» (цикла больше нет в каталоге), но есть customWeeks —
    // печатаем их, а не пустой заголовок LMS-цикла.
    const plLmsCycle = program.pl.sourceCycleId ? getReferencedCycle(program) : null;
    if ((!program.pl.sourceCycleId || !plLmsCycle) && program.pl.customWeeks?.length) {
      // Свой PL-цикл — таблицы как BB
      for (const w of program.pl.customWeeks) {
        html.push(
          `<h2>Неделя ${escapeHtml(w.week)} <span class="phase" style="background:${w.deload ? '#f59e0b20' : '#a78bfa20'};color:${w.deload ? '#f59e0b' : '#a78bfa'}">${escapeHtml(w.phase)}${w.deload ? ' · делод' : ''}</span></h2>`,
        );
        for (const d of w.days) {
          html.push(
            `<table><thead><tr><th colspan="7">${escapeHtml(d.name)}</th></tr><tr><th>Упражнение</th><th>Группа</th><th>%1RM</th><th>Повт</th><th>Сетов</th><th>RIR</th><th>Заметка</th></tr></thead><tbody>`,
          );
          for (const ex of d.exercises) {
            // Стартовые/визард-упражнения ПЛ могут быть без имени (только `lift`):
            // печатаем подпись по лифту, а не пропускаем строку (PDF был пустым).
            const exLabel = ex.name || PL_LIFT_LABEL[ex.lift] || ex.lift || '—';
            const groups = ex.sets.length ? ex.sets : [null];
            groups.forEach((st, si) => {
              html.push(
                `<tr><td>${si === 0 ? escapeHtml(exLabel) : ''}</td><td>${si === 0 ? escapeHtml(ex.muscle || ex.lift || '') : ''}</td><td>${st && typeof st.pct === 'number' ? fmtPct(st.pct) + '%' : '-'}</td><td>${escapeHtml(st?.reps ?? '-')}</td><td>${escapeHtml(st?.sets ?? '-')}</td><td>${escapeHtml(st?.rir ?? '-')}</td><td>${si === 0 && ex.note ? escapeHtml(ex.note) : ''}</td></tr>`,
              );
            });
          }
          html.push('</tbody></table>');
        }
      }
    } else {
      // LMS-цикл: печатаем ВСЕ недели цикла. Раньше plLmsScheduleDays брал только
      // activeWeek ?? 1 — 12-недельный цикл в PDF был одной неделей без номера.
      const cycle = plLmsCycle ?? undefined;
      const cycleId = program.pl.sourceCycleId;
      const dowBySession: Record<number, number> = {};
      for (const s of program.pl.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;
      // Число недель — runtime/CSV/PDF-канон: meta.weeks доверяем только в пределах
      // реально развёрнутой раскладки цикла (availableWeeks, как lmsWeeksAsUserWeeks).
      const cycleAvailable = cycle ? expandCycleWeeks(cycle).length : 0;
      const declaredWeeks = Math.max(1, cycle?.meta.weeks || program.meta.weeks || 4);
      const totalWeeks = Math.max(
        1,
        Math.min(52, cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks),
      );
      html.push(`<h2>ПЛ-цикл: ${escapeHtml(cycle?.meta.title || String(cycleId))}</h2>`);
      html.push(
        `<div class="meta">ПМ: присед ${escapeHtml(program.pl.workMax?.squat ?? '-')} · жим ${escapeHtml(program.pl.workMax?.bench ?? '-')} · тяга ${escapeHtml(program.pl.workMax?.dead ?? '-')} кг</div>`,
      );
      const plCycleWeeks = Math.max(1, cycleAvailable || cycle?.meta.weeks || 1);
      if (cycle) {
        const phaseSummary = printedCyclePhaseSummary(cycle, totalWeeks, plCycleWeeks);
        if (phaseSummary) html.push(`<div class="meta">${escapeHtml(phaseSummary)}</div>`);
      }
      for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
        const cycleWeek = ((weekNumber - 1) % plCycleWeeks) + 1;
        const weekDays = cycleId ? lmsCycleToSchedule(cycleId, program.pl.workMax ?? {}, dowBySession, cycleWeek) : [];
        if (weekDays.length === 0) break;
        const { phaseLabel, deload } = cycleWeekPhaseInfo(cycle, cycleWeek);
        html.push(
          `<h2>Неделя ${weekNumber}${cycleWeek !== weekNumber ? ` (цикл ${cycleWeek})` : ''} <span class="phase" style="background:${deload ? '#f59e0b20' : '#a78bfa20'};color:${deload ? '#f59e0b' : '#a78bfa'}">${escapeHtml(phaseLabel)}${deload ? ' · делод' : ''}</span></h2>`,
        );
        html.push(...printLmsCycleDays(weekDays));
      }
    }
    if (program.pl.notes) html.push(`<p>${escapeHtml(program.pl.notes)}</p>`);
  } else if (program.hybrid) {
    html.push(`<h2>Hybrid: ПЛ + ББ</h2>`);
    html.push(
      `<div class="meta">ПЛ-цикл: ${escapeHtml(program.hybrid.plRef?.sourceCycleId || 'не выбран')} · ББ-недель: ${program.hybrid.bbWeeks?.length ?? 0}</div>`,
    );
    for (const w of program.hybrid.bbWeeks ?? []) {
      html.push(
        `<h2>Неделя ${escapeHtml(w.week)} <span class="phase" style="background:${w.deload ? '#f59e0b20' : '#3b82f620'};color:${w.deload ? '#f59e0b' : '#3b82f6'}">${escapeHtml(w.phase)}${w.deload ? ' · делод' : ''}</span></h2>`,
      );
      if (w.note)
        html.push(
          `<p style="margin:2px 0 8px;padding:6px 10px;background:#eff6ff;border-left:3px solid #3b82f6;font-size:11px;color:#1e40af;white-space:pre-wrap">🗓 Неделя: ${escapeHtml(w.note)}</p>`,
        );
      for (const s of w.sessions ?? []) {
        const sessionBadges = printedSessionBadges(s);
        html.push(
          `<table><thead><tr><th colspan="9">${escapeHtml(s.name || 'День')} ${s.focus ? '· ' + escapeHtml(s.focus) : ''}${sessionBadges ? ' · ' + escapeHtml(sessionBadges) : ''}</th></tr><tr><th>Упражнение</th><th>Группа</th><th>Сет</th><th>Повт</th><th>RIR</th><th>Вес</th><th>Темп</th><th>Суперсет</th><th>Заметка/техника</th></tr></thead><tbody>`,
        );
        for (const b of s.blocks ?? []) {
          if (!b.exerciseName) continue;
          const sup = (b as any).supersetWith ? '⊕' : '-';
          const sets: Array<(typeof b.sets)[number] | null> = b.sets?.length ? b.sets : [null];
          const blockDetails = printedBlockDetails(b);
          sets.forEach((st, si) => {
            const tempo = st?.tempo || (b as any).tempoSpec || '-';
            html.push(
              `<tr><td>${si === 0 ? escapeHtml(b.exerciseName) : ''}</td><td>${si === 0 ? escapeHtml(GROUP_RU[b.muscle] ?? b.muscle) : ''}</td><td>${si + 1}</td><td>${escapeHtml(st?.reps ?? '-')}</td><td>${escapeHtml(st?.rir ?? '-')}</td><td>${st && typeof st.weight === 'number' ? escapeHtml(st.weight) + ' кг' : '-'}</td><td>${escapeHtml(tempo)}</td><td>${si === 0 ? escapeHtml(sup) : ''}</td><td>${si === 0 ? escapeHtml(blockDetails) : ''}</td></tr>`,
            );
          });
        }
        html.push('</tbody></table>');
        const sessionDetails = printedSessionDetails(s);
        if (sessionDetails) html.push(sessionDetails);
        if (s.note)
          html.push(
            `<p style="margin:2px 0 8px;padding:6px 10px;background:#eff6ff;border-left:3px solid #3b82f6;font-size:11px;color:#1e40af;white-space:pre-wrap">💬 ${escapeHtml(s.note)}</p>`,
          );
      }
    }
    // Hybrid формы (2): bbWeeks несут только ББ-дни, сила живёт в plRef.sourceCycleId —
    // печатаем ПЛ-часть цикла теми же неделями/фазами, что и PL LMS-ветка.
    // Embedded-гибрид уже содержит тяжёлые ПЛ-дни в bbWeeks — цикл не разворачиваем.
    const hybrid = program.hybrid;
    const hybridCycleId = hybrid.plRef?.sourceCycleId;
    if (!hybridPlEmbeddedInBbWeeks(hybrid) && hybridCycleId) {
      const cycle = getCycleById(hybridCycleId);
      const wm = hybrid.workMax;
      // Явный weeksOverride не клампим к раскладке; fallback — available-канон,
      // как у PL LMS (runtime/CSV/PDF).
      const cycleAvailable = cycle ? expandCycleWeeks(cycle).length : 0;
      const declaredWeeks = Math.max(1, cycle?.meta.weeks || program.meta.weeks || 4);
      const fallbackWeeks = cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks;
      const override = hybrid.weeksOverride;
      const totalWeeks =
        typeof override === 'number' && Number.isFinite(override) && override > 0
          ? Math.max(1, Math.min(52, Math.round(override)))
          : Math.max(1, Math.min(52, fallbackWeeks));
      html.push(`<h2>ПЛ-часть (цикл ${escapeHtml(cycle?.meta.title || String(hybridCycleId))})</h2>`);
      html.push(
        `<div class="meta">ПМ: присед ${escapeHtml(wm?.squat ?? '-')} · жим ${escapeHtml(wm?.bench ?? '-')} · тяга ${escapeHtml(wm?.deadlift ?? '-')} кг</div>`,
      );
      const hybridCycleWeeks = Math.max(1, cycleAvailable || cycle?.meta.weeks || 1);
      if (cycle) {
        // Как в PL LMS-ветке: сводка фаз цикла перед таблицами недель.
        const phaseSummary = printedCyclePhaseSummary(cycle, totalWeeks, hybridCycleWeeks);
        if (phaseSummary) html.push(`<div class="meta">${escapeHtml(phaseSummary)}</div>`);
      }
      for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
        // Недели сверх длины цикла повторяют его по кругу (1..N), а не клонируют
        // последнюю (для 4-нед цикла это была бы делод-неделя 4).
        const cycleWeek = ((weekNumber - 1) % hybridCycleWeeks) + 1;
        const weekDays = lmsCycleToSchedule(
          hybridCycleId,
          { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift },
          hybridPlDowBySession(hybrid, cycle?.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3, weekNumber),
          cycleWeek,
        );
        if (weekDays.length === 0) break;
        const { phaseLabel, deload } = cycleWeekPhaseInfo(cycle, cycleWeek);
        html.push(
          `<h2>ПЛ-часть · Неделя ${weekNumber}${cycleWeek !== weekNumber ? ` (цикл ${cycleWeek})` : ''} <span class="phase" style="background:${deload ? '#f59e0b20' : '#a78bfa20'};color:${deload ? '#f59e0b' : '#a78bfa'}">${escapeHtml(phaseLabel)}${deload ? ' · делод' : ''}</span></h2>`,
        );
        html.push(...printLmsCycleDays(weekDays));
      }
    }
    if (program.hybrid.notes) html.push(`<p>${escapeHtml(program.hybrid.notes)}</p>`);
  }
  html.push('</body></html>');
  return html.join('');
}

/** Попап карточки «🗓 Неделя — расписание»: перенос существующей сессии или назначение на свободный день. */
type SchedulePick = { kind: 'move'; sessionIdx: number; day: number } | { kind: 'assign'; day: number };

/**
 * Есть ли в LMS-цикле неделя-разгрузка/пик (для «Что дальше?» — без выдуманных
 * чисел: только авторская разметка sourcePhases/phases, deloadWeeks, period).
 */
function cycleHasDeloadMark(cycle: SRCycleTemplate): boolean {
  if (cycle.meta.deloadWeeks?.length) return true;
  const blocks = cycle.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle.meta.phases;
  if (blocks?.some((b) => b.phase === 'deload')) return true;
  return cycle.meta.period === 'peak';
}

function cycleHasExercises(cycle: SRCycleTemplate): boolean {
  const dayLists: Array<Array<{ exercises?: Array<unknown> }>> = [
    cycle.week1 ?? [],
    ...(cycle.weeks ?? []).map((days) => days ?? []),
  ];
  return dayLists.some((days) => days.some((d) => (d?.exercises ?? []).length > 0));
}

export interface EditorGuideInfo {
  weeks: number;
  sessions: number;
  sessionsPerWeek: number;
  /** Длина для проверки делода (реальные недели или meta.weeks). */
  totalWeeks: number;
  hasWeeks: boolean;
  hasEmptySession: boolean;
  daysMismatch: boolean;
  hasDeload: boolean;
  needDeload: boolean;
}

/**
 * «Что дальше?» — сводка состояния программы для любого направления.
 * Раньше брались только program.bb/arm weeks: PL (LMS/свой), hybrid и combat
 * показывали «0 нед» и советовали «Создайте недели» на полной программе.
 * PL-LMS берёт недели/сессии/делод из цикла (`getCycleById`), hybrid — bbWeeks
 * и (для формы 2 без embedded) цикл `plRef.sourceCycleId`; daysMismatch для
 * PL/hybrid не показываем — у них своя структура дней (не выдумываем).
 */
export function buildEditorGuide(program: UserProgram): EditorGuideInfo {
  const dir = program.meta.direction;
  const counts = programCounts(program);
  const bbLikeWeeks = program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks;
  const hybrid = program.hybrid;
  const isHybrid = !!hybrid && (dir === 'hybrid' || (!bbLikeWeeks && !program.pl));
  const isPl = !isHybrid && (dir === 'pl' || (!bbLikeWeeks && !!program.pl));
  let weeks = counts.weeks;
  let sessions = counts.sessions;
  let sessionsPerWeek = program.meta.daysPerWeek || 1;
  let hasEmptySession = false;
  let daysMismatch = false;
  let hasDeload = false;

  if (isHybrid && hybrid) {
    const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
    const cycleId = hybrid.plRef?.sourceCycleId;
    const cycle = cycleId ? getCycleById(cycleId) : undefined;
    // bbWeeks пусты, но есть валидный цикл — программа не пустая: недели/сессии из цикла.
    if (weeks === 0 && cycle) {
      // available-канон: meta.weeks доверяем только в пределах раскладки цикла;
      // явный weeksOverride не клампим к раскладке (только потолок 1..52).
      const cycleAvailable = expandCycleWeeks(cycle).length;
      const declaredWeeks = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
      const fallbackWeeks = cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks;
      const override = hybrid.weeksOverride;
      const cycleWeeks =
        typeof override === 'number' && Number.isFinite(override) && override > 0
          ? Math.max(1, Math.min(52, Math.round(override)))
          : Math.max(1, Math.min(52, fallbackWeeks));
      weeks = cycleWeeks;
      sessions = (cycle.meta.sessionsPerWeek || 0) * cycleWeeks;
    }
    const embedded = hybridPlEmbeddedInBbWeeks(hybrid);
    hasEmptySession = bbWeeks.some((w) =>
      (w.sessions ?? []).some((s) => !(s.blocks ?? []).some((b) => b.exerciseName?.trim())),
    );
    if (!embedded && cycle && !cycleHasExercises(cycle)) hasEmptySession = true;
    hasDeload =
      bbWeeks.some((w) => w.deload || w.phase === 'deload') || (!embedded && !!cycle && cycleHasDeloadMark(cycle));
    const bbFirst = bbWeeks[0]?.sessions?.length ?? 0;
    const cycleSpw = !embedded ? (cycle?.meta.sessionsPerWeek ?? 0) : 0;
    sessionsPerWeek = embedded
      ? bbFirst || program.meta.daysPerWeek || 1
      : bbFirst + cycleSpw || program.meta.daysPerWeek || 1;
  } else if (isPl) {
    const cycleId = program.pl?.sourceCycleId;
    const cycle = cycleId ? getCycleById(cycleId) : undefined;
    if (cycle) {
      hasDeload = cycleHasDeloadMark(cycle);
      hasEmptySession = !cycleHasExercises(cycle);
      sessionsPerWeek = cycle.meta.sessionsPerWeek || program.meta.daysPerWeek || 1;
      if (weeks === 0) {
        // available-канон (как runtime/CSV/PDF): meta.weeks в пределах раскладки.
        const cycleAvailable = expandCycleWeeks(cycle).length;
        const declaredWeeks = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
        weeks = Math.max(1, Math.min(52, cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks));
        sessions = sessionsPerWeek * weeks;
      }
    } else {
      const customWeeks = program.pl?.customWeeks ?? [];
      hasDeload = customWeeks.some((w) => w.deload || w.phase === 'deload');
      hasEmptySession = customWeeks.some((w) => {
        const days = w.days ?? [];
        return days.length === 0 || days.some((d) => (d.exercises ?? []).length === 0);
      });
      sessionsPerWeek = customWeeks[0]?.days?.length || program.meta.daysPerWeek || 1;
    }
  } else {
    const guideWeeks = bbLikeWeeks ?? [];
    hasEmptySession = guideWeeks.some((w) =>
      (w.sessions ?? []).some((s) => !(s.blocks ?? []).some((b) => b.exerciseName?.trim())),
    );
    daysMismatch = !!(guideWeeks[0] && (guideWeeks[0].sessions ?? []).length !== program.meta.daysPerWeek);
    hasDeload = guideWeeks.some((w) => w.deload || w.phase === 'deload');
    sessionsPerWeek = guideWeeks[0]?.sessions?.length || program.meta.daysPerWeek || 1;
  }

  const hasWeeks = weeks > 0;
  const totalWeeks = hasWeeks ? Math.max(weeks, program.meta.weeks || 0) : 0;
  const needDeload = hasWeeks && totalWeeks >= 6 && !hasDeload;
  return {
    weeks,
    sessions,
    sessionsPerWeek,
    totalWeeks,
    hasWeeks,
    hasEmptySession,
    daysMismatch,
    hasDeload,
    needDeload,
  };
}

/** Обработчик внешнего запроса выхода из редактора: синхронно проверяет
 *  грязность — clean → сразу onBack() и true; dirty → открывает единый
 *  3-кнопочный диалог и резолвится true после выхода / false если остались. */
export type ProgramEditorExitHandler = () => Promise<boolean>;

export interface ProgramEditorProps {
  program: UserProgram;
  onChange: (p: UserProgram) => void;
  /** Замена состояния БЕЗ записи в историю (undo/redo). По умолчанию — onChange. */
  onReplace?: (p: UserProgram) => void;
  onSave: (note?: string, override?: UserProgram) => boolean | void;
  onBack: () => void;
  onNext?: () => void;
  mode: ManualMode;
  onMode: (m: ManualMode) => void;
  autoFillOnMount?: boolean;
  /** Ровно один раз после завершения авто-заполнения на монтировании (успех/отказ). */
  onAutoFillDone?: () => void;
  /** Уведомление об изменении состояния «есть несохранённые правки». */
  onDirtyChange?: (dirty: boolean) => void;
  /** Внешний запрос переключить внутренний шаг (по смене nonce). */
  stepOverride?: { step: 'profile' | 'params' | 'weeks'; nonce: number } | null;
  /** Вызывается после применения stepOverride, чтобы родитель сбросил его. */
  onStepOverrideApplied?: () => void;
  /** Единый внешний запрос выхода из редактора (ProgramManagerPanel: верхняя
   *  навигация, ManualStepper «Выбор», constructorExitGuard, Android back).
   *  Редактор регистрирует обработчик на время жизни инстанса. */
  onExitHandlerChange?: (handler: ProgramEditorExitHandler | null) => void;
}

export const ProgramEditor: React.FC<ProgramEditorProps> = ({
  program,
  onChange,
  onReplace,
  onSave,
  onBack,
  onNext,
  mode,
  onMode,
  autoFillOnMount = false,
  onAutoFillDone,
  onDirtyChange,
  stepOverride = null,
  onStepOverrideApplied,
  onExitHandlerChange,
}) => {
  const dir = program.meta.direction;
  /** PL-программа, привязанная к LMS-циклу: недели задаёт цикл, а не пользователь. */
  const plCycleLocked = dir === 'pl' && !!program.pl?.sourceCycleId && !!getReferencedCycle(program);
  /** Дни у ПЛ задаются днями недель, у Hybrid = ПЛ + ББ: числовое поле
   *  «Дней/нед» их тело не каскадирует, поэтому поле только показывает значение. */
  const daysPerWeekLocked = dir === 'pl' || dir === 'hybrid';
  const autoFillSupported = autoFillSupportsDirection(dir);
  // UNIFIED: pro и standard объединены — все фичи доступны всем, прогрессивное раскрытие через аккордеоны.
  // mode/onMode сохранены для совместимости, но не влияют на отображение.
  const isPro = true;
  void mode;
  void onMode;
  const programRef = useRef(program);
  programRef.current = program;
  // Живость инстанса редактора: после unmount/смены программы in-flight
  // авто-заполнение не должно применять результат к чужому состоянию.
  const mountedRef = useRef(true);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const programSessionRef = useRef(0);
  // Baseline «последнего сохранения»: на ремонте берём из module-map (шаг «Итог»
  // размонтирует редактор), при смене id — baseline новой программы.
  const lastSavedRef = useRef<string | null>(null);
  // Объект baseline для быстрого структурного сравнения (без JSON.stringify на каждый рендер).
  // null — baseline есть только строкой (редкий случай: remount с несохранёнными правками).
  const baselineProgramRef = useRef<UserProgram | null>(null);
  const baselineParsedRef = useRef<UserProgram | null | undefined>(undefined);
  const lastProgramIdRef = useRef<string>(program.meta.id);
  if (lastSavedRef.current === null) {
    const baseline = readSavedBaseline(program);
    lastSavedRef.current = baseline.json;
    baselineProgramRef.current = baseline.sameAsCurrent ? program : null;
    baselineParsedRef.current = baseline.sameAsCurrent ? program : undefined;
    lastProgramIdRef.current = program.meta.id;
  } else if (lastProgramIdRef.current !== program.meta.id) {
    lastProgramIdRef.current = program.meta.id;
    programSessionRef.current += 1;
    const baseline = readSavedBaseline(program);
    lastSavedRef.current = baseline.json;
    baselineProgramRef.current = baseline.sameAsCurrent ? program : null;
    baselineParsedRef.current = baseline.sameAsCurrent ? program : undefined;
  }
  const isProgramDirty = useCallback((p: UserProgram): boolean => {
    let base = baselineProgramRef.current;
    if (!base) {
      if (baselineParsedRef.current === undefined) {
        try {
          baselineParsedRef.current = lastSavedRef.current ? (JSON.parse(lastSavedRef.current) as UserProgram) : null;
        } catch {
          baselineParsedRef.current = null;
        }
      }
      base = baselineParsedRef.current;
    }
    if (base) {
      if (p === base) return false;
      const equal = programsEqual(p, base);
      // Содержимое совпало с baseline — запоминаем текущий объект, чтобы следующие
      // правки сравнивались по ссылкам на неизменённые поддеревья.
      if (equal) {
        baselineProgramRef.current = p;
        baselineParsedRef.current = p;
        return false;
      }
      return true;
    }
    return programDiffersFromBaseline(p, lastSavedRef.current);
  }, []);
  const [isDirty, setIsDirty] = useState<boolean>(() =>
    baselineProgramRef.current === program ? false : programDiffersFromBaseline(program, lastSavedRef.current),
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  // Строковый черновик поля «Недель»: клампим/коммитим по blur/Enter, а не на каждый символ.
  const [weeksDraft, setWeeksDraft] = useState<string>(() => String(program.meta.weeks));
  // Строковый черновик поля «Дней/нед»: пустое не режет недели, валидное число
  // применяет каскад сразу (live), cancel подтверждения возвращает прежнее значение.
  const [daysDraft, setDaysDraft] = useState<string>(() => String(program.meta.daysPerWeek));
  // Серия быстрых правок одного скалярного поля (текст title/notes/note/… или число:
  // вес/повторы/RIR/%1RM/отдых) коалесцируется: один снапшот «до серии» на 500 мс,
  // а не полный JSON программы на каждое изменение.
  const lastEditKindRef = useRef<{ key: string; at: number } | null>(null);
  // Идёт нажатие на кнопку-степпер подхода (▲/▼/+2.5/−2.5): на тач-браузерах
  // focusout с relatedTarget=null не должен рвать числовую серию undo.
  const stepperPressRef = useRef(false);
  // P4: Undo/Redo — snapshot перед каждым onChange, чтобы Ctrl+Z работал из редактора
  // Undo/redo — это ЗАМЕНА состояния, а не правка: идти через onChange нельзя,
  // иначе onChange пушит снапшот отменяемого состояния обратно в историю и
  // обнуляет future (redo умирает, undo прыгает между последними двумя шагами).
  const { pushSnapshot, undo, redo } = useProgramUndo(program, (p) => {
    if (!p) return;
    (onReplace ?? onChange)(p);
  });
  const onChangeWithUndo = useCallback(
    (p: UserProgram) => {
      const now = Date.now();
      const cur = programRef.current;
      let scalarPath: string | null = null;
      if (cur.meta.id === p.meta.id) {
        const result = singleScalarEditKey(cur, p);
        // No-op (значение не изменилось): не пушим снапшот, не зовём onChange и НЕ
        // трогаем lastEditKindRef — иначе клик степпера на границе клампа или blur
        // без изменения рвали бы серию коалесцирования undo.
        if (result === NOOP_SCALAR_EDIT_KEY) return;
        if (typeof result === 'string') scalarPath = result;
      }
      const last = lastEditKindRef.current;
      const coalesce = scalarPath != null && last != null && last.key === scalarPath && now - last.at < 500;
      if (coalesce) {
        lastEditKindRef.current = { key: scalarPath!, at: now };
        // Снапшот «до серии» уже в истории — не просим родителя пушить ещё раз.
        (onReplace ?? onChange)(p);
        return;
      }
      pushSnapshot(p);
      lastEditKindRef.current = scalarPath != null ? { key: scalarPath, at: now } : null;
      onChange(p);
    },
    [onChange, onReplace, pushSnapshot],
  );
  const update = useCallback(
    (patch: Partial<UserProgram>) => {
      const cur = programRef.current;
      const next = { ...cur, ...patch };
      // Недели правятся внутри BB/PLEditor — meta.weeks/daysPerWeek обязаны следовать за телом,
      // иначе «Недель» в параметрах, max недели выполнения и инструменты живут старым числом.
      // updateMeta не трогаем: ручной ввод числа недель в «Параметрах» должен работать.
      const bodyChanged = 'bb' in patch || 'arm' in patch || 'combat' in patch || 'pl' in patch || 'hybrid' in patch;
      onChangeWithUndo(bodyChanged ? syncProgramMetaWithBody(next) : next);
    },
    [onChangeWithUndo],
  );
  const updateMeta = useCallback(
    (patch: Partial<UserProgram['meta']>) => {
      const cur = programRef.current;
      return onChangeWithUndo({ ...cur, meta: { ...cur.meta, ...patch } });
    },
    [onChangeWithUndo],
  );
  /** ББ-параметры (сплит/фокус/прогрессия/объём/интенсивность/специализация): '' = авто → поле сбрасывается,
   *  остальные поля meta сохраняются (spread в updateMeta). */
  const updateBBMeta = useCallback(
    (
      key: 'splitPattern' | 'trainingFocus' | 'loadStrategy' | 'volumeGoal' | 'intensityTechnique' | 'focusGroup',
      value: string,
    ) => {
      updateMeta({ [key]: value || undefined } as Partial<UserProgram['meta']>);
    },
    [updateMeta],
  );
  /** Режим специализации (булев): выкл → поле удаляется (undefined = обычный объём). */
  const updateBBSpecializationMode = useCallback(
    (on: boolean) => {
      updateMeta({ specializationMode: on ? true : undefined });
    },
    [updateMeta],
  );
  const linked = useDataLink();
  const labAdjust = useMemo(() => labTrainingAdjust(linked.labAnalysis ?? null), [linked.labAnalysis]);
  const [tprofile, updateTProfile] = useTrainingProfile();
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [showFeedbackAdv, setShowFeedbackAdv] = useState(false);
  const [showToolsAdv, setShowToolsAdv] = useState(false);
  // Единый конструктор: Pro-аккордеоны внутри «Недели» (вместо отдельных шагов analysis/feedback/tools)
  const [proAccAnalysis, setProAccAnalysis] = useState(false);
  const [proAccFeedback, setProAccFeedback] = useState(false);
  const [proAccTools, setProAccTools] = useState(false);
  const [showHints, setShowHints] = useState(false);

  // V6: Toast with variants — replaces plain editorToast div
  const { showToast: showToastRaw, ToastNode } = useEditorToast();
  // Стабильная идентичность: memo-панели (MesoHeatmap) получают onToast и
  // иначе перерисовывались бы на каждый рендер редактора.
  const showToast = useCallback(
    (m: string, variant?: import('./EditorToast').ToastVariant) => showToastRaw(m, variant),
    [showToastRaw],
  );
  // PRO: DUP-оверлей для ручной ББ-программы (отменяемая правка через onChangeWithUndo).
  const applyDupToProgram = useCallback(
    (mode: DUPMode) => {
      const cur = programRef.current ?? program;
      const res = applyDupToManualProgram(cur, { ...recommendDupForProgram(cur), mode });
      if (res.changedBlocks === 0 && res.changedSessions === 0) {
        showToast('🧬 ' + (res.note || 'DUP: нечего менять — нет подходящих primary-блоков в рабочих неделях'));
        return;
      }
      onChangeWithUndo(res.program);
      showToast('🧬 DUP: обновлено блоков ' + res.changedBlocks + ', сессий ' + res.changedSessions);
    },
    [program, onChangeWithUndo, showToast],
  );
  // F4: ConfirmDialog replaces window.confirm (доступен и загрузчикам программ ниже)
  const { confirm } = useConfirmDialog();

  // Карточка «🗓 Неделя — расписание» (BB): попап смены/назначения дня недели
  const [schedulePick, setSchedulePick] = useState<SchedulePick | null>(null);
  const setWeekSessionDay = useCallback(
    (sessionIdx: number, day: number) => {
      if (!program.bb) return;
      update({ bb: { ...program.bb, weeks: moveWeekScheduleDay(program.bb.weeks, sessionIdx, day) } });
      showToast(`📅 День ${sessionIdx + 1} → ${TRAINING_DAY_NAMES[day]}`);
    },
    [program, update, showToast],
  );
  const resetScheduleRecommended = useCallback(() => {
    if (!program.bb) return;
    update({ bb: { ...program.bb, weeks: resetScheduleToRecommended(program.bb.weeks) } });
    showToast('⭐ Расписание возвращено к рекомендованным дням (Пн·Ср·Пт…)');
  }, [program, update, showToast]);

  // P0-1: связь «программа ↔ дизайн периодизации» — список сохранённых дизайнов для карточки в шаге «Недели»
  const [designLinkId, setDesignLinkId] = useState('');
  const savedDesigns = useMemo(() => {
    try {
      const list = loadDesigns();
      return program.meta.designRef ? list.filter((d) => d.id === program.meta.designRef!.id) : list;
    } catch {
      return [];
    }
  }, [program.meta.designRef]);
  const linkedDesign = useMemo(() => {
    if (!program.meta.designRef) return null;
    try {
      return loadDesigns().find((d) => d.id === program.meta.designRef!.id) || null;
    } catch {
      return null;
    }
  }, [program.meta.designRef]);
  const handleLinkDesign = useCallback(
    (design: MacrocycleDesign) => {
      const linked = linkDesignToProgram(program, design);
      updateMeta({ designRef: linked.meta.designRef });
      showToast(`🎨 Дизайн «${design.name}» привязан — фазы недель отмечены`);
    },
    [program, updateMeta, showToast],
  );
  const handleUnlinkDesign = useCallback(() => {
    const linked = unlinkDesignFromProgram(program);
    updateMeta({ designRef: linked.meta.designRef });
    setDesignLinkId('');
    showToast('✕ Связь с дизайном удалена');
  }, [program, updateMeta, showToast]);
  const handleReapplyDesign = useCallback(
    (design: MacrocycleDesign) => {
      const reapplied = reapplyDesignToProgram(program, design);
      update({ bb: reapplied.bb, pl: reapplied.pl, hybrid: reapplied.hybrid, meta: reapplied.meta });
      showToast('↻ Фазы недель переразмечены из дизайна');
    },
    [program, update, showToast],
  );

  // P1-1: planner-bridge — приём рекомендаций из калькуляторов (split/pri/weakpoints/pm/tempo/rir/mrv/deload/volume/peak/methodology/program)
  const [bridgeApply, setBridgeApply] = useState<PlannerApply | null>(null);
  useEffect(() => {
    const unsub = subscribePlannerApply((payload) => {
      setBridgeApply(payload);
    });
    return unsub;
  }, []);
  const applyBridgePayload = useCallback(
    (payload: PlannerApply) => {
      // P0-3: dispatch table replaces 14-branch if/else chain
      const personal = linked.profile?.settings?.personal;
      const lifestyle = linked.profile?.settings?.lifestyle;
      const bodyFat = personal?.bodyFat;
      const recovery = {
        bodyFat,
        leanMass: personal?.weight && bodyFat != null ? Math.round(personal.weight * (1 - bodyFat / 100)) : undefined,
        hrvMs: lifestyle?.morningHRV,
        sleepHours: lifestyle?.sleepHours,
        stressLevel: lifestyle?.stressLevel,
        labMrvMultiplier: labAdjust.mrvMultiplier,
      };
      const ctx: BridgeCtx = { program, dir, update, onChange, showToast, tprofile, recovery };
      applyBridgePayloadDispatch(payload, ctx);
      clearPlannerApply();
      setBridgeApply(null);
    },
    [program, dir, onChange, update, showToast, tprofile, linked.profile, labAdjust.mrvMultiplier],
  );

  // Библиотека внутри редактора — unified drawer (bb/pl/templates/fav) + legacy bb/pl
  const [editorLibOpen, setEditorLibOpen] = useState<'bb' | 'pl' | 'methods' | 'macro' | 'library' | null>(null);
  // Кардио внутри редактора: 'card' — интеграционная карточка, 'constructor' — конструктор в модале
  const [cardioView, setCardioView] = useState<'card' | 'constructor' | null>(null);
  // ⭐ Избранные программы (central registry)
  const [progFavs, setProgFavs] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(MANUAL_STORAGE_KEYS.PROGRAM_FAV) || '[]');
    } catch {
      return [];
    }
  });
  const [progFavOnly, setProgFavOnly] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_STORAGE_KEYS.PROGRAM_FAV, JSON.stringify(progFavs));
    } catch {
      /* ignore */
    }
  }, [progFavs]);
  const toggleProgFav = (id: string) =>
    setProgFavs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const [icsHour, setIcsHour] = useState(9);
  const [icsDur, setIcsDur] = useState(75);
  // State для MacrocyclePanel (редактируемые level/goal макроцикла)
  const [macroLevel, setMacroLevel] = useState<string>(program.meta.level);
  const [macroGoal, setMacroGoal] = useState<'powerlifting' | 'bodybuilding' | 'general'>(
    program.meta.goal === 'powerlifting'
      ? 'powerlifting'
      : program.meta.goal === 'hypertrophy' || program.meta.goal === 'bodybuilding'
        ? 'bodybuilding'
        : 'general',
  );

  /** Маппинг goal UserProgram → goal MacrocyclePanel. */
  const mapGoalToMacro = (g: string): 'powerlifting' | 'bodybuilding' | 'general' => {
    if (g === 'powerlifting' || g === 'peaking' || g === 'strength') return 'powerlifting';
    if (g === 'hypertrophy' || g === 'bodybuilding' || g === 'mass' || g === 'cut' || g === 'recomp')
      return 'bodybuilding';
    return 'general';
  };
  const [showMore, setShowMore] = useState(false);
  const [showTableView, setShowTableView] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const exportToggleRef = useRef<HTMLButtonElement | null>(null);
  const exportPanelId = useId();
  const [savedFlash, setSavedFlash] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  // Счётчик калибровки личного MEV: калибровка/сброс меняют localStorage вне React-состояния,
  // версия форсит пересчёт qualityUi и перерисовку панелей с manualLandmarksFor.
  const [mevCalVersion, setMevCalVersion] = useState(0);
  // Единый конструктор: все шаги доступны всем — Профиль → Параметры → Недели
  // (раньше standard не видел Профиль; теперь объединено — меньше путаницы)
  const editorSteps = PRO_EDITOR_STEPS;
  // Шаг восстанавливается из sessionStorage (central registry). Legacy analysis/feedback/tools → weeks + аккордеон.
  const [estep, setEstep] = useState<EditorStep>(() => {
    try {
      const raw = sessionStorage.getItem(MANUAL_STORAGE_KEYS.EDITOR_STEP);
      if (raw) {
        const stored = JSON.parse(raw) as { id?: string; step?: EditorStep };
        if (stored.id === program.meta.id && stored.step) {
          if (editorSteps.includes(stored.step)) return stored.step;
          // Миграция старых шагов (до унификации 6→3): analysis/feedback/tools теперь внутри weeks
          if ((['analysis', 'feedback', 'tools'] as EditorStep[]).includes(stored.step)) return 'weeks';
        }
      }
    } catch {
      /* ignore */
    }
    return 'profile';
  });
  // При замене программы (meta.id) остаёмся на текущем шаге: все шаги PRO_EDITOR_STEPS
  // доступны всем направлениям, а запись шага ниже сохраняет новый id с текущим шагом.
  useEffect(() => {
    try {
      sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: estep }));
    } catch {
      /* ignore */
    }
  }, [estep, program.meta.id]);
  const estepIdx = editorSteps.indexOf(estep);
  const isLastEditorStep = estepIdx >= editorSteps.length - 1;
  // Валидация для отображения: в шаге «Недели» — синхронно и свежо (там блокирующие
  // ошибки и баннер «Не сохранится»), в остальных шагах — дебаунс 280 мс, чтобы
  // ввод в полях 52-недельной программы не запускал полный обход на каждый символ.
  // Сохранение («Сохранить», Ctrl+S, «К вып.») всё равно валидирует цель синхронно.
  const {
    issues: programIssues,
    flush: flushValidation,
    record: recordValidation,
  } = useProgramValidation(program, {
    immediate: estep === 'weeks',
    delayMs: 280,
  });
  // Один расчёт качества на рендер шага «Недели» для панели качества, чек-листа,
  // «Статистики плана» и «Что дальше» (раньше computePlanQualityFor вызывался
  // дважды в JSX + ещё в QualityScorePanel/QualityChecklistCard; сам движок кэширует
  // недели, но и повторные вызовы в рендере убираем).
  const qualityUi = useMemo(() => {
    if (estep !== 'weeks') return null;
    const direction = program.meta.direction;
    if (direction !== 'bb' && direction !== 'pl' && direction !== 'hybrid') return null;
    if (direction === 'bb' && !program.bb) return null;
    if (direction === 'pl' && !program.pl) return null;
    if (direction === 'hybrid' && !program.hybrid) return null;
    try {
      return computePlanQualityFor(program, program.meta.level, {
        onCourse: explicitOnCourseFor(tprofile),
        peds: tprofile.bbPeds,
        pedDoses: tprofile.pedDoses,
        courseIntensity: tprofile.courseIntensity ?? 'moderate',
        labMult: labAdjust.mrvMultiplier,
        trainingYears: tprofile.trainingYears,
      });
    } catch {
      return null;
    }
  }, [estep, program, tprofile, labAdjust.mrvMultiplier, mevCalVersion]);
  /** «Что дальше?» на шаге «Недели» — для любого направления (не только ББ). */
  const editorGuide = useMemo(() => {
    if (estep !== 'weeks') return null;
    return buildEditorGuide(program);
  }, [estep, program]);
  // При переключении внутреннего шага — скролл контента наверх. Шапка
  // конструктора закреплена (.manual-sticky-top), а сама прокрутка живёт на
  // .tp-cbody окна конструктора — поэтому сначала ищем именно её.
  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const scrollEditorTop = useCallback(() => {
    const root = editorRootRef.current;
    if (!root) return;
    try {
      const scroller = (root.closest('.tp-cbody') ?? root.closest('.screen.training-screen')) as HTMLElement | null;
      if (scroller && typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0, behavior: 'smooth' });
      else if (typeof root.scrollIntoView === 'function') root.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      /* jsdom и т.п. — scroll API может отсутствовать */
    }
  }, []);
  // Внешний запрос шага (панель/APK): срабатывает на смену nonce.
  const lastStepOverrideNonceRef = useRef<number | null>(null);
  const onStepOverrideAppliedRef = useRef(onStepOverrideApplied);
  onStepOverrideAppliedRef.current = onStepOverrideApplied;
  useEffect(() => {
    if (!stepOverride) return;
    if (lastStepOverrideNonceRef.current === stepOverride.nonce) return;
    lastStepOverrideNonceRef.current = stepOverride.nonce;
    if ((editorSteps as string[]).includes(stepOverride.step)) {
      setEstep(stepOverride.step);
      scrollEditorTop();
    }
    onStepOverrideAppliedRef.current?.();
  }, [stepOverride, editorSteps, scrollEditorTop]);
  // Компактная панель действий: её высоту отдаём в CSS (--editor-compact-h),
  // чтобы scroll-margin-top карточек учитывал не только шапку, но и панель.
  const compactBarRef = useRef<HTMLDivElement | null>(null);
  const [compactBarH, setCompactBarH] = useState(0);
  useEffect(() => {
    const el = compactBarRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) setCompactBarH(h);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // «⋯» живёт в закреплённой панели, а сетка «Ещё» рендерится ниже в потоке:
  // при раскрытии уводим прокрутку наверх, иначе панель раскрылась бы за кадром.
  const toggleMore = useCallback(() => {
    if (!showMore) scrollEditorTop();
    setShowMore((v) => !v);
  }, [showMore, scrollEditorTop]);
  const goNextStep = useCallback(() => {
    if (isLastEditorStep) {
      // Переход на «Итог»: свежая валидация синхронно, без ожидания дебаунса.
      flushValidation();
      onNext?.();
    } else {
      setEstep(editorSteps[estepIdx + 1]);
      scrollEditorTop();
    }
  }, [onNext, editorSteps, estepIdx, isLastEditorStep, scrollEditorTop, flushValidation]);
  const goPrevStep = useCallback(() => {
    if (estepIdx > 0) {
      setEstep(editorSteps[estepIdx - 1]);
      scrollEditorTop();
    }
  }, [editorSteps, estepIdx, scrollEditorTop]);
  // Клавиатурная навигация по внутренним шагам (←/→); не перехватывает ввод в полях,
  // фокус на интерактивных элементах/в диалоге и уже обработанные события (e.defaultPrevented).
  useEffect(() => {
    const INTERACTIVE_SELECTOR =
      'button, a, input, select, textarea, [role="button"], [role="option"], [role="tab"], [role="dialog"], [contenteditable="true"]';
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'SELECT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable ||
          (typeof t.closest === 'function' && t.closest(INTERACTIVE_SELECTOR)))
      )
        return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        active !== document.body &&
        typeof active.closest === 'function' &&
        active.closest(INTERACTIVE_SELECTOR)
      )
        return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextStep();
      } else if (e.key === 'ArrowLeft' && estepIdx > 0) {
        e.preventDefault();
        goPrevStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNextStep, goPrevStep, estepIdx]);
  // Шапка конструктора закреплена (styles.css .manual-sticky-top): карточка
  // с шагами живёт на экране при прокрутке. Под ней закреплена компактная
  // панель действий (.editor-compactbar — «Сохранить» + «⋯»), а ряд экспорта
  // остаётся в потоке: два ряда кнопок вместе с шапкой съедали бы экран.
  // Развёрнутая сетка «⋯ Ещё» — тоже вне шапки.
  const originalPrograms = useOriginalPrograms();
  const libraryPrograms = useMemo(() => editorLibraryPrograms(originalPrograms), [originalPrograms]);
  const plCycleList = useMemo(() => editorPlCycleList(), []);
  // Сплит ББ/hybrid: только совместимые с днями/уровнем паттерны + текущий
  // несовместимый (явно помечен, meta не удаляем молча). У hybrid basis — фактические
  // ББ-дни (bbWeeks), а не суммарные ПЛ+ББ дни meta.daysPerWeek.
  const splitBasisDays = dir === 'hybrid' ? hybridBbDays(program) : program.meta.daysPerWeek;
  const metaSplitReason = useMemo(() => {
    const cur = program.meta.splitPattern;
    if (!cur || isSplitPatternCompatible(cur, splitBasisDays, program.meta.level)) return '';
    const pat = SPLIT_PATTERNS.find((p) => p.id === cur);
    if (!pat) return `неизвестный сплит`;
    if (pat.sessionsPerRotation !== splitBasisDays) return `не для ${splitBasisDays} дн`;
    return `не для уровня ${program.meta.level}`;
  }, [program.meta.splitPattern, splitBasisDays, program.meta.level]);
  const metaSplitOptions = useMemo(() => {
    const opts = splitOptionsFor(splitBasisDays, program.meta.level);
    const cur = program.meta.splitPattern?.trim();
    if (!cur || opts.some((o) => o.id === cur)) return opts;
    const name = SPLIT_PATTERNS.find((p) => p.id === cur)?.name ?? cur;
    return [...opts, { id: cur, label: `⚠ ${name} (${metaSplitReason || 'несовместим'})` }];
  }, [splitBasisDays, program.meta.level, program.meta.splitPattern, metaSplitReason]);
  // Блокирующие ошибки (commit() не сохранит программу) — показываем их в шаге «Недели»,
  // иначе пользователь видит только флеш на 2.2с и не понимает, почему сохранение не прошло.
  const blockingIssues = useMemo(() => programIssues.filter((i) => i.level === 'error'), [programIssues]);
  /** Сбросить локальное UI-состояние, завязанное на структуру прошлой программы. */
  const resetLocalUiForProgram = useCallback((nextProgram: UserProgram) => {
    setShowTableView(false);
    setShowMore(false);
    setExportOpen(false);
    setEditorLibOpen(null);
    setProfileModalOpen(false);
    setCardioView(null);
    setSchedulePick(null);
    setDesignLinkId('');
    setBridgeApply(null);
    setProAccAnalysis(false);
    setProAccFeedback(false);
    setProAccTools(false);
    setShowHints(false);
    setShowFeedbackAdv(false);
    setShowToolsAdv(false);
    setSaveError(null);
    setExecWeek(1);
    setExecStartDate(localIsoDate());
    setMacroLevel(nextProgram.meta.level);
    setMacroGoal(
      nextProgram.meta.goal === 'powerlifting'
        ? 'powerlifting'
        : nextProgram.meta.goal === 'hypertrophy' || nextProgram.meta.goal === 'bodybuilding'
          ? 'bodybuilding'
          : nextProgram.meta.goal === 'powerbuilding' || nextProgram.meta.goal === 'strength_mass'
            ? 'bodybuilding'
            : 'general',
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDirtyNow = useCallback((): boolean => {
    return isProgramDirty(programRef.current);
  }, [isProgramDirty]);

  /** Спросить подтверждение, если текущая программа содержит несохранённые правки. */
  const confirmReplaceIfDirty = useCallback(async (): Promise<boolean> => {
    if (!isDirtyNow()) return true;
    return confirm({
      title: 'Загрузить другую программу?',
      message: 'Текущие несохранённые правки будут заменены.',
      confirmLabel: 'Загрузить',
      cancelLabel: 'Отмена',
      danger: true,
    });
  }, [confirm, isDirtyNow]);

  /** Заменить редактируемую программу: подтверждение → undo-перенос → onChange → сброс UI. */
  const replaceProgram = useCallback(
    (next: UserProgram, toastMessage: string) => {
      const prev = programRef.current;
      if (prev.meta.id !== next.meta.id) {
        // Сессия программы меняется сразу: in-flight авто-заполнение старой
        // программы не должно дождаться ре-рендера и примениться к новой.
        programSessionRef.current += 1;
        // Undo после замены: старый снапшот кладём в историю НОВОГО id первым шагом,
        // иначе «↩» читал бы пустую историю нового id и не возвращал прошлую программу.
        // Замену ставим через onReplace (без пуша в историю старого id — она остаётся чистой).
        try {
          const storage = localStorage;
          const nextKey = `${UNDO_HISTORY_KEY}:${next.meta.id}`;
          const prevJson = safeProgramJson(prev);
          const hist = loadHistory(storage, nextKey);
          if (hist.past[hist.past.length - 1] !== prevJson) {
            // pushSnapshotCurrent ставит и метку времени правки (pastAt).
            pushSnapshotCurrent(storage, prevJson, nextKey);
          } else if (hist.future.length > 0) {
            // Очищаем future, сохраняя метки времени past (pastAt).
            clearHistoryFuture(storage, nextKey);
          }
        } catch {
          /* хранилище недоступно — история просто не перенесётся */
        }
        (onReplace ?? onChange)(next);
      } else {
        pushSnapshot(next);
        onChange(next);
      }
      lastEditKindRef.current = null;
      resetLocalUiForProgram(next);
      setEditorLibOpen(null);
      showToast(toastMessage);
    },
    [onChange, onReplace, pushSnapshot, resetLocalUiForProgram, showToast],
  );

  const loadIntoEditor = async (p: UserProgram) => {
    if (!(await confirmReplaceIfDirty())) return;
    replaceProgram(p, '📥 Загружено: ' + p.meta.title);
  };
  const loadCycleIntoEditor = async (cycleId: string, weeksOverride?: number) => {
    const loaded = cloneFromCycle(cycleId);
    if (!loaded) {
      showToast('⚠ Цикл не найден');
      return;
    }
    const p: UserProgram =
      weeksOverride != null && Number.isFinite(weeksOverride)
        ? {
            ...loaded,
            meta: { ...loaded.meta, weeks: Math.max(1, Math.min(MAX_PROGRAM_WEEKS, Math.round(weeksOverride))) },
          }
        : loaded;
    if (!(await confirmReplaceIfDirty())) return;
    replaceProgram(p, '📥 Загружен ПЛ-цикл: ' + (p.meta?.title ?? cycleId));
  };

  const applyWholeMacrocycle = async (source: Macrocycle | BBMacrocycle) => {
    try {
      if (!(await confirmReplaceIfDirty())) return;
      const personal = linked.profile?.settings?.personal;
      const lifestyle = linked.profile?.settings?.lifestyle;
      const bodyFat = personal?.bodyFat;
      const bbDays = hybridBbDays(program);
      const options = {
        level: macroLevel,
        goal: dir === 'hybrid' ? 'hypertrophy' : program.meta.goal,
        daysPerWeek: dir === 'hybrid' ? bbDays : program.meta.daysPerWeek,
        weakPoints: (tprofile.weakPoints ?? []) as string[],
        equipment: program.bb?.constraints?.equipment ?? [],
        trainingFocus: program.meta.trainingFocus,
        bodyFat,
        leanMass: personal?.weight && bodyFat != null ? Math.round(personal.weight * (1 - bodyFat / 100)) : undefined,
        hrvMs: lifestyle?.morningHRV,
        sleepHours: lifestyle?.sleepHours,
        stressLevel: lifestyle?.stressLevel,
        labMrvMultiplier: labAdjust.mrvMultiplier,
      };
      const generated = macrocycleToBBProgram(source, options);
      if (dir === 'hybrid' && program.hybrid && generated.bb) {
        const bbWeeks = generated.bb.weeks;
        // ПЛ-дни цикла + фактические ББ-дни (иначе 6-3=3 вместо 2 и HYBRID_WEEKS_MISMATCH).
        // Пустой sessionIndices (стартер) — fallback на формулу hybridDaySplit, а не 0 ПЛ-дней.
        const plSessionIndices = program.hybrid.plRef?.sessionIndices?.length ?? 0;
        const plDays = plSessionIndices > 0 ? plSessionIndices : hybridDaySplit(program.meta.daysPerWeek).plDays;
        update({
          hybrid: { ...program.hybrid, bbWeeks, weeksOverride: bbWeeks.length },
          meta: {
            ...program.meta,
            weeks: bbWeeks.length,
            daysPerWeek: Math.max(1, Math.min(7, plDays + bbDays)),
          },
        });
        setEditorLibOpen(null);
      } else {
        replaceProgram(generated, `🗓 Макроцикл применён: ${source.totalWeeks} нед.`);
      }
    } catch (error) {
      showToast('⚠ Не удалось применить макроцикл: ' + (error as Error)?.message, 'error');
    }
  };

  const revisions = program.meta.revisions ?? [];
  // Счётчик успешных сохранений: диагностика хранилища перечитывает список
  // программ после записи (updatedAt в памяти не меняется).
  const [saveTick, setSaveTick] = useState(0);
  // Список СОХРАНЁННЫХ программ для диагностики хранилища. `getAllPrograms()` —
  // встроенная библиотека, а не `he_user_programs`. Перечитываем после save.
  const storagePrograms = useMemo(() => loadUserPrograms(), [program.meta.id, saveTick]);
  const removeRev = (revIdx: number) => {
    // Удаляем ревизию в хранилище, но состояние редактора обновляем от ТЕКУЩЕЙ
    // in-memory программы (несохранённые правки не должны затираться версией из storage).
    // Сверяем по {ts, note}: индекс in-memory после undo/восстановления может
    // не совпадать с индексом в сохранённой копии.
    const rev = revisions[revIdx];
    let updated: UserProgram | null = null;
    try {
      updated = deleteRevision(program.meta.id, revIdx, rev ? { ts: rev.ts, note: rev.note } : undefined);
    } catch {
      updated = null;
    }
    if (!updated) {
      showToast('⚠ Не удалось удалить ревизию: она уже изменилась или хранилище недоступно');
      return;
    }
    const cur = programRef.current;
    const nextRevisions = updated.meta.revisions ?? [];
    const nextProgram: UserProgram = {
      ...cur,
      meta: { ...cur.meta, revisions: nextRevisions, updatedAt: updated.meta.updatedAt },
    };
    // Baseline «последнего сохранения»: хранилище уже без этой ревизии. Снимаем
    // ту же ревизию с baseline, чтобы удаление на сохранённой программе не давало
    // ложного dirty, а другие несохранённые правки оставались грязными.
    let base: UserProgram | null | undefined = baselineProgramRef.current ?? baselineParsedRef.current;
    if (base === undefined && lastSavedRef.current) {
      try {
        base = JSON.parse(lastSavedRef.current) as UserProgram;
      } catch {
        base = null;
      }
    }
    if (!base) base = updated;
    const nextBase: UserProgram = {
      ...base,
      meta: { ...base.meta, revisions: nextRevisions, updatedAt: updated.meta.updatedAt },
    };
    const nextBaseJson = safeProgramJson(nextBase);
    lastSavedRef.current = nextBaseJson;
    baselineProgramRef.current = nextBase;
    baselineParsedRef.current = nextBase;
    rememberSavedBaseline(nextBase, nextBaseJson);
    programRef.current = nextProgram;
    // Удаление ревизии — отдельный (не скалярный) шаг undo: programRef.current уже
    // указывает на nextProgram, поэтому diff в onChangeWithUndo был бы no-op.
    lastEditKindRef.current = null;
    pushSnapshot(nextProgram);
    onChange(nextProgram);
    setSaveTick((value) => value + 1);
  };

  // U5: автосохранение каждые 30 секунд + индикатор «● изменено»
  // P0: programRef гарантирует что interval читает актуальное значение program,
  // исключая race condition между onSave и обновлением lastSavedRef.
  // Родитель передаёт новый onSave на каждый рендер (commit — обычная функция),
  // поэтому держим его в ref: интервал автосохранения заводится один раз и не
  // перевзводится, пока пользователь непрерывно редактирует программу.
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  // Синхронная грязность в layout-фазе: правка + мгновенный верхний выход
  // (TrainingScreen «← К выбору»/APK back) не должны ждать дебаунса индикатора.
  // Ошибка сериализации → считается грязным состоянием.
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  useLayoutEffect(() => {
    const dirty = isProgramDirty(program);
    setIsDirty(dirty);
    onDirtyChangeRef.current?.(dirty);
  }, [program, isProgramDirty]);
  // Внешняя смена числа недель/программы синхронизирует черновик поля «Недель».
  useEffect(() => {
    setWeeksDraft(String(program.meta.weeks));
  }, [program.meta.weeks, program.meta.id]);
  // То же для «Дней/нед»: внешние правки (undo, смена программы, каскад) обновляют черновик.
  useEffect(() => {
    setDaysDraft(String(program.meta.daysPerWeek));
  }, [program.meta.daysPerWeek, program.meta.id]);
  // Смена id программы внутри того же инстанса: пересчитать грязность и сбросить UI.
  useEffect(() => {
    setSaveError(null);
    setIsDirty(isDirtyNow());
    setIsAutoFilling(false);
    resetLocalUiForProgram(programRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program.meta.id]);
  // Сброс коалесцирования undo при уходе фокуса и Ctrl+Z.
  // Исключение — фокус уходит на кнопку-степпер подхода (.bb-set-steppers /
  // [data-editor-stepper]): клик ▲/▼/+2.5/−2.5 продолжает числовую серию, а не рвёт её.
  // На тач-браузерах relatedTarget у focusout = null, поэтому дополнительно запоминаем
  // pointer/mouse/touch-нажатие на степпере (capture на window).
  useEffect(() => {
    const resetCoalesce = () => {
      lastEditKindRef.current = null;
    };
    const isStepperTarget = (target: EventTarget | null): boolean => {
      const el = target instanceof Element ? target : null;
      return !!el?.closest?.('.bb-set-steppers, [data-editor-stepper]');
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isStepperTarget(e.relatedTarget)) return;
      if (stepperPressRef.current) {
        // Нажатие на степпер уже началось (тач: relatedTarget=null) — не рвём серию;
        // флаг одноразовый: следующий focusout вне степпера сбросит серию как обычно.
        stepperPressRef.current = false;
        return;
      }
      resetCoalesce();
    };
    const onPressCapture = (e: Event) => {
      stepperPressRef.current = isStepperTarget(e.target);
    };
    const onClickCapture = (e: Event) => {
      if (isStepperTarget(e.target)) stepperPressRef.current = false;
    };
    const onKeyCapture = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (keyMatches(e, 'KeyZ', 'z', 'я') || keyMatches(e, 'KeyY', 'y', 'н'))) {
        resetCoalesce();
      }
    };
    window.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('pointerdown', onPressCapture, true);
    window.addEventListener('mousedown', onPressCapture, true);
    window.addEventListener('touchstart', onPressCapture, true);
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('keydown', onKeyCapture, true);
    return () => {
      window.removeEventListener('focusout', onFocusOut, true);
      window.removeEventListener('pointerdown', onPressCapture, true);
      window.removeEventListener('mousedown', onPressCapture, true);
      window.removeEventListener('touchstart', onPressCapture, true);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('keydown', onKeyCapture, true);
    };
  }, []);
  // U4: подтверждение выхода без сохранения — три явных действия.
  // ConfirmDialog умеет только две кнопки, поэтому диалог собран здесь:
  // «Сохранить и выйти» (зелёная), «Выйти без сохранения» (danger) и
  // «Остаться в редакторе» (фокус по умолчанию — Enter не выходит с потерей).
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [exitSaveFailed, setExitSaveFailed] = useState(false);
  const exitDialogRef = useRef<HTMLDivElement>(null);
  const exitStayRef = useRef<HTMLButtonElement>(null);
  const exitTitleId = useId();
  const exitMessageId = useId();
  const exitErrorId = useId();
  // Внешний запрос выхода (guard/верхняя навигация/APK back): резолвим его
  // промис, когда пользователь выбрал действие в этом же диалоге.
  const pendingExitRequestRef = useRef<{ promise: Promise<boolean>; resolve: (exited: boolean) => void } | null>(null);
  const resolvePendingExit = (exited: boolean) => {
    const pending = pendingExitRequestRef.current;
    pendingExitRequestRef.current = null;
    pending?.resolve(exited);
  };
  const finishExit = (exited: boolean) => {
    setExitDialogOpen(false);
    setExitSaveFailed(false);
    if (exited) {
      onBack();
      resolvePendingExit(true);
    } else {
      resolvePendingExit(false);
    }
  };
  const closeExitDialog = () => finishExit(false);
  // Смена программы внутри инстанса закрывает диалог выхода.
  useEffect(() => {
    setExitDialogOpen(false);
    setExitSaveFailed(false);
    resolvePendingExit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program.meta.id]);
  // Размонтирование с открытым внешним запросом не должно «подвешивать» guard.
  useEffect(
    () => () => {
      resolvePendingExit(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // Внешний запрос выхода — единый сценарий для ВСЕХ путей менеджера:
  // грязно → этот же 3-кнопочный диалог; чисто → сразу onBack().
  const requestExit = (): Promise<boolean> => {
    if (!isDirtyNow()) {
      onBack();
      return Promise.resolve(true);
    }
    if (pendingExitRequestRef.current) return pendingExitRequestRef.current.promise;
    let resolveExit!: (exited: boolean) => void;
    const promise = new Promise<boolean>((resolve) => {
      resolveExit = resolve;
    });
    pendingExitRequestRef.current = { promise, resolve: resolveExit };
    setExitSaveFailed(false);
    setExitDialogOpen(true);
    return promise;
  };
  const requestExitRef = useRef(requestExit);
  requestExitRef.current = requestExit;
  useEffect(() => {
    if (!onExitHandlerChange) return;
    onExitHandlerChange(() => requestExitRef.current());
    return () => onExitHandlerChange(null);
  }, [onExitHandlerChange]);
  const safeBack = () => {
    // Грязность считаем синхронно по ref: правка + мгновенный «←» не теряются.
    if (!isDirtyNow()) {
      onBack();
      return;
    }
    setExitSaveFailed(false);
    setExitDialogOpen(true);
  };
  const exitWithSave = () => {
    let saved = false;
    try {
      saved = handleSave('Ручная правка') === true;
    } catch {
      saved = false;
    }
    if (saved) {
      finishExit(true);
      return;
    }
    // Ошибка записи: диалог остаётся открытым, текст ошибки — внутри (role=alert),
    // фокус не теряется (эффект фокуса завязан только на открытие диалога).
    setExitSaveFailed(true);
  };
  const exitWithoutSave = () => finishExit(true);
  useAndroidBackHandler(exitDialogOpen, () => finishExit(false));
  useEffect(() => {
    if (!exitDialogOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    // Безопасный дефолт: фокус на «Остаться в редакторе».
    exitStayRef.current?.focus?.();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finishExit(false);
        return;
      }
      if (event.key !== 'Tab' || !exitDialogRef.current) return;
      const focusable = Array.from(
        exitDialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]),[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !exitDialogRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !exitDialogRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previousFocus?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exitDialogOpen]);
  // U5: при ручном сохранении — обновляем baseline
  const handleSave = useCallback(
    (note?: string, override?: UserProgram): boolean => {
      const target = override ?? programRef.current;
      // Локальная синхронная валидация: блокирующая ошибка не уходит в onSave молча,
      // независимо от дебаунса визуальных бейджей. Актуализируем и отображаемые issues.
      try {
        const issues = validateProgram(target);
        const blocking = issues.find((issue) => issue.level === 'error');
        if (blocking) {
          if (target === programRef.current) recordValidation(target, issues);
          setSaveError('Не сохранено: ' + blocking.message);
          return false;
        }
        if (target === programRef.current) recordValidation(target, issues);
      } catch {
        /* валидатор упал — решение за родителем */
      }
      if (onSave(note, override) === false) {
        setSaveError('Не сохранено: проверьте ошибки валидации или свободное место в хранилище');
        return false;
      }
      // meta.revisions/updatedAt из сохранённого результата возвращаем в локальное
      // состояние (история правок видит заметку; следующий сейв не перетирает её).
      // При override (например, HybridPlanPanel.apply) базой берём именно override:
      // programRef.current ещё хранит старый объект до ре-рендера родителя.
      let savedProgram: UserProgram = target;
      let needsReplace = Boolean(override);
      try {
        const stored = loadUserPrograms().find((p) => p.meta.id === target.meta.id);
        const base = override ?? programRef.current;
        if (stored && base.meta.id === target.meta.id) {
          const baseRevs = JSON.stringify(base.meta.revisions ?? []);
          const storedRevs = JSON.stringify(stored.meta.revisions ?? []);
          if (stored.meta.updatedAt !== base.meta.updatedAt || storedRevs !== baseRevs) {
            savedProgram = {
              ...base,
              meta: { ...base.meta, revisions: stored.meta.revisions, updatedAt: stored.meta.updatedAt },
            };
            needsReplace = true;
          }
        }
      } catch {
        /* хранилище недоступно — baseline по in-memory цели */
      }
      programRef.current = savedProgram;
      if (needsReplace) (onReplace ?? onChange)(savedProgram);
      const savedJson = safeProgramJson(savedProgram);
      lastSavedRef.current = savedJson;
      baselineProgramRef.current = savedProgram;
      baselineParsedRef.current = savedProgram;
      rememberSavedBaseline(savedProgram, savedJson);
      lastEditKindRef.current = null;
      setSaveError(null);
      setIsDirty(false);
      onDirtyChangeRef.current?.(false);
      setSaveTick((value) => value + 1);
      return true;
    },
    [onReplace, onChange, onSave, recordValidation],
  );
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  // Автосохранение без note: не плодит ревизию «Автосохранение» и не вытесняет ручные.
  const flushAutosave = useCallback(() => {
    try {
      if (isProgramDirty(programRef.current)) {
        handleSaveRef.current();
      }
    } catch {
      /* ignore */
    }
  }, [isProgramDirty]);
  useEffect(() => {
    const timer = setInterval(flushAutosave, UI_METRICS.autosaveMs);
    return () => clearInterval(timer);
  }, [flushAutosave]);
  // Флаш при уходе/сворачивании страницы: visibilitychange (hidden), pagehide и
  // beforeunload (без preventDefault — без браузерного диалога). handleSave
  // синхронно обновляет baseline, поэтому повторное событие не дублирует запись.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.hidden) flushAutosave();
    };
    const onPageHide = () => flushAutosave();
    const onBeforeUnload = () => flushAutosave();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [flushAutosave]);
  // Ctrl+S — быстрое сохранение (раскладка-независимо по e.code)
  useEffect(() => {
    const onSaveKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && keyMatches(e, 'KeyS', 's', 'ы')) {
        e.preventDefault();
        if (handleSave('Ручная правка (Ctrl+S)')) {
          setSavedFlash(true);
          window.setTimeout(() => setSavedFlash(false), 1600);
        }
      }
    };
    window.addEventListener('keydown', onSaveKey);
    return () => window.removeEventListener('keydown', onSaveKey);
  }, [handleSave]);

  // P5: «⚡ Заполнить автоматически» — реальная интеллектуальная сборка через
  // buildBBPlan (BB) + LMS-cycles (PL). Пользователь получает рабочую программу
  // с реальными упражнениями и весами, а не пустую заготовку.
  // Читает единый профиль тренированности (equipment, weakPoints, avoidAxialLoad,
  // workMax, onCourse, favoriteExercises, excludedExercises) + лаб. коррекцию.
  const autoFillDraft = useCallback(async () => {
    if (!mountedRef.current) return;
    const baseProgram = programRef.current;
    const baseId = baseProgram.meta.id;
    const baseSession = programSessionRef.current;
    // In-flight авто-заполнение принадлежит конкретному инстансу/сессии программы:
    // после unmount или замены программы его результат не применяем.
    const isAlive = () =>
      mountedRef.current && programSessionRef.current === baseSession && programRef.current.meta.id === baseId;
    if (!autoFillSupported) {
      showToast(
        '⚠ Авто-сборка поддерживает ББ, ПЛ и Hybrid — для АРМ и единоборств заполните упражнения вручную',
        'warning',
      );
      return;
    }
    // Защита от случайной потери данных: если программа уже заполнена — спросить подтверждение
    if (programHasContent(baseProgram)) {
      const ok = await confirm({
        title: 'Перезаписать программу?',
        message: 'Авто-сборка заменит текущие недели и упражнения. Несохранённые правки будут потеряны. Продолжить?',
        confirmLabel: 'Перезаписать',
        cancelLabel: 'Отмена',
        danger: true,
      });
      if (!ok || !isAlive()) return;
    }
    const prof = tprofile;
    const days = Math.max(2, Math.min(7, baseProgram.meta.daysPerWeek || 4));
    const baseTitle = baseProgram.meta.title || 'Моя программа';
    const draftTitle = baseTitle.startsWith('[Черновик]') ? baseTitle : '[Черновик] ' + baseTitle;
    const profData = linked.profile?.settings?.personal;
    const lifeData = linked.profile?.settings?.lifestyle;
    // Патчи из авто-сборки копим и применяем ОДИН раз к актуальному состоянию:
    // устаревшее замыкание `program` больше не перетирает title и правки пользователя.
    const patches: Partial<UserProgram>[] = [];
    const ctx: AutoFillCtx = {
      program: { ...baseProgram, meta: { ...baseProgram.meta, title: draftTitle } },
      prof,
      days,
      bodyFat: profData?.bodyFat,
      leanMass:
        profData?.weight && profData?.bodyFat != null
          ? Math.round(profData.weight * (1 - profData.bodyFat / 100))
          : undefined,
      hrvMs: lifeData?.morningHRV,
      sleepHours: lifeData?.sleepHours,
      stressLevel: lifeData?.stressLevel,
      labMrvMultiplier: labAdjust.mrvMultiplier,
      update: (patch) => {
        if (!isAlive()) return;
        patches.push(patch);
      },
      showToast: (message) => {
        if (isAlive()) showToast(message);
      },
    };
    if (!isAlive()) return;
    setIsAutoFilling(true);
    try {
      // Сборка BB-плана (~240 мс) идёт в воркере — спиннер продолжает крутиться.
      await autoFillDraftDispatchAsync(ctx);
      if (!isAlive()) return;
      const latest = programRef.current;
      if (latest.meta.id !== baseId) return;
      // Не затираем правки, сделанные пользователем, пока крутился воркер:
      // тело, meta и заголовок применяем, только если соответствующий патч реально
      // применён к актуальному состоянию (а не отброшен из-за конфликта).
      const titleUnchanged = latest.meta.title === baseProgram.meta.title;
      let next: UserProgram = { ...latest, meta: { ...latest.meta } };
      let bodyChanged = false;
      let anyPatchApplied = false;
      // Служебные поля meta, которые авто-сборка не должна переносить из воркера.
      const volatileMetaKeys = new Set(['id', 'title', 'createdAt', 'updatedAt', 'revisions', 'source']);
      const bodyKeys = new Set(['bb', 'arm', 'combat', 'pl', 'hybrid']);
      for (const patch of patches) {
        const applied: Record<string, unknown> = {};
        let patchBodyApplied = false;
        for (const [key, value] of Object.entries(patch)) {
          if (key === 'meta') continue;
          const latestVal = (latest as unknown as Record<string, unknown>)[key];
          const baseVal = (baseProgram as unknown as Record<string, unknown>)[key];
          if (latestVal === baseVal) {
            applied[key] = value;
            patchBodyApplied = true;
            anyPatchApplied = true;
            if (bodyKeys.has(key)) bodyChanged = true;
          }
        }
        // meta-патч (например, weeks/daysPerWeek выбранного PL-цикла) имеет смысл только
        // вместе с применённым телом этого же патча.
        if (patchBodyApplied && patch.meta && typeof patch.meta === 'object') {
          const metaPatch = patch.meta as unknown as Record<string, unknown>;
          const baseMeta = baseProgram.meta as unknown as Record<string, unknown>;
          const latestMeta = latest.meta as unknown as Record<string, unknown>;
          const metaApplied: Record<string, unknown> = {};
          for (const [mk, mv] of Object.entries(metaPatch)) {
            if (volatileMetaKeys.has(mk)) continue;
            // Поле, которое сборка не меняла относительно базы, не переносим.
            if (JSON.stringify(mv) === JSON.stringify(baseMeta[mk])) continue;
            // Пользователь успел изменить поле, пока считал воркер, — его правка важнее.
            if (JSON.stringify(latestMeta[mk]) !== JSON.stringify(baseMeta[mk])) continue;
            metaApplied[mk] = mv;
          }
          if (Object.keys(metaApplied).length > 0) {
            applied.meta = { ...next.meta, ...metaApplied };
          }
        }
        next = { ...next, ...(applied as Partial<UserProgram>) };
      }
      // Заголовок [Черновик] — только если тело авто-сборки реально применилось.
      if (anyPatchApplied && titleUnchanged) {
        next = { ...next, meta: { ...next.meta, title: draftTitle } };
      }
      if (!isAlive()) return;
      onChangeWithUndo(bodyChanged ? syncProgramMetaWithBody(next) : next);
    } catch (err) {
      // Ошибка сборки/диспетчера не должна быть unhandled rejection: сообщаем и снимаем спиннер.
      if (isAlive()) showToast('⚠ Авто-сборка не удалась: ' + ((err as Error)?.message || 'ошибка'), 'error');
    } finally {
      if (mountedRef.current && programSessionRef.current === baseSession) setIsAutoFilling(false);
    }
  }, [tprofile, linked.profile, labAdjust.mrvMultiplier, showToast, confirm, autoFillSupported, onChangeWithUndo]);
  // A3: wizard auto-fill через типизированный проп; onAutoFillDone — ровно один раз
  // после завершения (успех/отказ/unsupported/отмена при unmount), чтобы панель сняла флаг.
  const autoFillDraftRef = useRef(autoFillDraft);
  autoFillDraftRef.current = autoFillDraft;
  const onAutoFillDoneRef = useRef(onAutoFillDone);
  onAutoFillDoneRef.current = onAutoFillDone;
  useEffect(() => {
    if (!autoFillOnMount) return;
    let reported = false;
    const reportDone = () => {
      if (reported) return;
      reported = true;
      onAutoFillDoneRef.current?.();
    };
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await autoFillDraftRef.current();
        } finally {
          reportDone();
        }
      })();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      reportDone();
    };
  }, [autoFillOnMount]);

  const commitWeeksDraft = useCallback(
    async (raw: string) => {
      const cur = programRef.current;
      const text = String(raw ?? '').trim();
      if (!/^\d+$/.test(text)) {
        setWeeksDraft(String(cur.meta.weeks));
        return;
      }
      const v = Math.max(1, Math.min(MAX_PROGRAM_WEEKS, Number(text)));
      setWeeksDraft(String(v));
      if (v === cur.meta.weeks) return;
      const startId = cur.meta.id;
      const startWeeks = cur.meta.weeks;
      if (v < cur.meta.weeks) {
        const contentWeeks = weeksWithContentBeyond(cur, v);
        if (contentWeeks > 0) {
          const ok = await confirm({
            title: `Сократить до ${ruCount(v, RU_WEEKS)}?`,
            message: `В ${ruCount(contentWeeks, RU_WEEKS)} после этой есть упражнения — они будут удалены. Продолжить?`,
            confirmLabel: 'Удалить',
            danger: true,
          });
          const latest = programRef.current;
          // Пока диалог был открыт, программу могли изменить/заменить — не откатываем
          // уже новое число недель к устаревшему результату confirm.
          if (!ok || latest.meta.id !== startId || latest.meta.weeks !== startWeeks) {
            setWeeksDraft(String(programRef.current.meta.weeks));
            return;
          }
        }
      }
      const latest = programRef.current;
      if (latest.meta.id !== startId) return;
      onChangeWithUndo(resizeProgramWeeks(latest, v));
    },
    [confirm, onChangeWithUndo],
  );

  // «Дней/нед»: live-коммит валидного числа (каскад bb/arm/combat как раньше),
  // пустое/недописанное не трогает недели — черновик вернётся к значению на blur.
  const commitDaysDraft = useCallback(
    async (raw: string) => {
      const text = String(raw ?? '').trim();
      if (text === '') return;
      const parsed = Number(text);
      if (!Number.isFinite(parsed)) return;
      const cur = programRef.current;
      const v = Math.max(1, Math.min(7, Math.round(parsed)));
      if (v === cur.meta.daysPerWeek) return;
      const startId = cur.meta.id;
      const startDays = cur.meta.daysPerWeek;
      const bodies = [cur.bb?.weeks, cur.arm?.weeks, cur.combat?.weeks].filter((weeks): weeks is UserWeek[] =>
        Array.isArray(weeks),
      );
      if (v < startDays && bodies.length > 0) {
        const willDeleteContent = bodies.some((weeks) =>
          weeks.some((w) =>
            w.sessions.slice(v).some((s) => s.blocks.some((b) => b.exerciseName && b.exerciseName.trim())),
          ),
        );
        if (willDeleteContent) {
          const ok = await confirm({
            title: `Уменьшить до ${v} дн/нед?`,
            message: `Последние ${ruAdjCount(startDays - v, RU_ADJ_TRAINING, RU_DAYS)} с упражнениями будут удалены во всех неделях. Продолжить?`,
            confirmLabel: 'Удалить',
            danger: true,
          });
          const latest = programRef.current;
          if (!ok || latest.meta.id !== startId || latest.meta.daysPerWeek !== startDays) {
            setDaysDraft(String(programRef.current.meta.daysPerWeek));
            return;
          }
        }
      }
      const latest = programRef.current;
      if (latest.meta.id !== startId) return;
      const newMeta = { ...latest.meta, daysPerWeek: v };
      let newProgram: UserProgram = { ...latest, meta: newMeta };
      const size = (weeks: UserWeek[]) =>
        weeks.map((w) => ({
          ...w,
          sessions: resizeTrainingSessionsTail(w.sessions, v, w.deload || w.phase === 'deload'),
        }));
      if (latest.bb) newProgram = { ...newProgram, bb: { ...latest.bb, weeks: size(latest.bb.weeks) } };
      if (latest.arm) newProgram = { ...newProgram, arm: { ...latest.arm, weeks: size(latest.arm.weeks) } };
      if (latest.combat) newProgram = { ...newProgram, combat: { ...latest.combat, weeks: size(latest.combat.weeks) } };
      onChangeWithUndo(newProgram);
    },
    [confirm, onChangeWithUndo],
  );

  // «🚚 К выполнению» — единый движок `program-runtime.ts`: неделя обязательна (включая
  // LMS-цикл), строковые повторы не выдумываются, суперсеты и длительность доходят до
  // плеера, а план с блокирующими ошибками не публикуется.
  const [execWeek, setExecWeek] = useState(1);
  // Дата старта ПУБЛИКУЕМОЙ недели (неделя 1 плана = эта дата). По умолчанию — сегодня:
  // держать прежний якорь нельзя, иначе публикация «Недели 2» через неделю ставит дни
  // в прошлое (календарь рисует «пропущено», плеер открывает не тот день).
  const [execStartDate, setExecStartDate] = useState<string>(() => localIsoDate());
  const execWeeks = availableWeeks(program);
  // Уменьшение «Недель» не должно оставлять публикуемую неделю за пределами
  // тела: иначе «К вып.» предлагает неделю, которой в программе уже нет.
  useEffect(() => {
    setExecWeek((week) => clampExecWeek(week, execWeeks));
  }, [execWeeks]);
  const sendToExecution = useCallback(() => {
    // Сначала валидируем payload (битый план не сохраняем и не публикуем),
    // затем сохраняем через handleSave — baseline/индикатор и автосейв синхронны.
    const built = buildManualRuntimePayload(program, {
      week: execWeek,
      startDate: execStartDate || undefined,
    });
    if (!built.ok) {
      showToast('⚠ Не отправлено: ' + built.reason, 'warning');
      return;
    }
    if (!handleSave('Публикация в выполнение')) {
      showToast('⚠ Программа не сохранена — публикация отменена', 'warning');
      return;
    }
    const payload = built.payload;
    const serialized = JSON.stringify(payload);
    let previousRaw: string | null = null;
    try {
      previousRaw = localStorage.getItem(PL_RUNTIME_KEY);
    } catch {
      previousRaw = null;
    }
    try {
      localStorage.setItem(PL_RUNTIME_KEY, serialized);
      notifyPlRuntimeSaved();
    } catch (err) {
      // P0: QuotaExceededError — чистим прошлый план и пробуем снова.
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        try {
          localStorage.removeItem(PL_RUNTIME_KEY);
          localStorage.setItem(PL_RUNTIME_KEY, serialized);
          notifyPlRuntimeSaved();
        } catch {
          // Не оставляем пользователя без плана: возвращаем прежний raw, если он был.
          let restored = false;
          try {
            if (previousRaw != null) {
              localStorage.setItem(PL_RUNTIME_KEY, previousRaw);
              restored = true;
            }
          } catch {
            /* места нет даже на прежний план */
          }
          showToast(
            restored || previousRaw == null
              ? '⚠ Недостаточно места: новый план не записан'
              : '⚠ Недостаточно места: не удалось сохранить ни новый, ни прежний план',
            'warning',
          );
          return;
        }
      } else {
        showToast('⚠ Ошибка сохранения данных тренировки', 'warning');
        return;
      }
    }
    setExecWeek(built.week);
    // Sidecar: какая программа/неделя опубликованы. Без него `he_pl_runtime`
    // остался бы на этой неделе навсегда (см. plan-auto-advance.ts).
    writePlanRuntimeSource({
      programId: program.meta.id,
      week: built.week,
      startDate: payload.startDate,
      enabled: true,
      token: runtimeToken(serialized),
    });
    showToast(
      `🚚 Неделя ${built.week} из ${built.weeks} — в выполнении${built.weeks > 1 ? ' · дальше недели сменятся сами' : ''}`,
    );
  }, [program, showToast, execWeek, execStartDate, handleSave]);

  /** 🖨 PDF-печать программы — print-friendly окно с таблицами */
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const exportLock = useRef(false);
  const beginExport = useCallback((key: string) => {
    if (exportLock.current) return false;
    exportLock.current = true;
    setExportBusy(key);
    return true;
  }, []);
  const endExport = useCallback(() => {
    exportLock.current = false;
    setExportBusy(null);
  }, []);
  const reportOutcome = useCallback(
    (outcome: ApkShareOutcome, okMessage: string) => {
      if (outcome === 'failed') showToast('⚠ Не удалось создать файл — повторите или проверьте разрешения', 'error');
      else if (outcome === 'shared') showToast('📤 Отправлено');
      else if (outcome === 'saved') showToast(okMessage);
      else showToast('📋 Скопировано');
    },
    [showToast],
  );
  const exportBaseName = (program.meta.title || 'program').replace(/[^\wа-яА-ЯёЁ -]/g, '').trim() || 'program';
  // ПЛ-ссылка на LMS-цикл: если шаблон не найден И нет customWeeks-фолбэка, недель для
  // CSV/XLSX/HTML/ICS нет — кнопки не должны обещать файл (экспорт остался бы с одним
  // заголовком). Если customWeeks с днями есть, экспорт/печать берут их (fallback).
  const plCycleMissing = useMemo(() => {
    if (dir !== 'pl' || !program.pl?.sourceCycleId || getReferencedCycle(program)) return false;
    const fallbackWeeks = program.pl.customWeeks ?? [];
    return !fallbackWeeks.some((w) => (w.days ?? []).length > 0);
  }, [dir, program]);
  const printProgram = useCallback(async () => {
    if (!beginExport('print')) return;
    setExportOpen(false);
    try {
      const html = buildPrintedProgramHtml(program);
      const outcome = await printHtmlApk(html, exportBaseName + '.html', program.meta.title || 'Программа');
      reportOutcome(outcome, '🖨 Печать открыта / файл сохранён');
    } catch {
      showToast('⚠ Не удалось открыть печать', 'error');
    } finally {
      endExport();
    }
  }, [program, showToast, beginExport, endExport, reportOutcome, exportBaseName]);
  const exportHtml = useCallback(async () => {
    if (!beginExport('html')) return;
    setExportOpen(false);
    try {
      const html = buildProgramPrintHtmlFile(program, program.meta.level);
      const outcome = await downloadHtml(exportBaseName + '.html', html);
      reportOutcome(outcome, '🖨 HTML сохранён');
    } catch {
      showToast('⚠ Не удалось собрать HTML', 'error');
    } finally {
      endExport();
    }
  }, [program, exportBaseName, beginExport, endExport, reportOutcome, showToast]);
  const exportCsv = useCallback(async () => {
    if (!beginExport('csv')) return;
    setExportOpen(false);
    try {
      const csv = buildProgramCsv(program);
      const outcome = await downloadCsv(exportBaseName + '.csv', csv);
      reportOutcome(outcome, '📄 CSV сохранён');
    } catch {
      showToast('⚠ Не удалось собрать CSV', 'error');
    } finally {
      endExport();
    }
  }, [program, exportBaseName, beginExport, endExport, reportOutcome, showToast]);
  const exportXlsx = useCallback(async () => {
    if (!beginExport('xlsx')) return;
    setExportOpen(false);
    try {
      const xlsx = buildProgramXlsx(program, program.meta.level);
      const outcome = await downloadXlsx(exportBaseName + '.xlsx', xlsx);
      reportOutcome(outcome, '📊 XLSX сохранён');
    } catch (e) {
      showToast('⚠ Не удалось собрать XLSX: ' + (e as Error).message, 'error');
    } finally {
      endExport();
    }
  }, [program, exportBaseName, beginExport, endExport, reportOutcome, showToast]);
  const exportJson = useCallback(async () => {
    if (!beginExport('json')) return;
    setExportOpen(false);
    try {
      const json = buildProgramJsonForCoach(program, program.meta.level);
      const outcome = await downloadJson(exportBaseName + '-coach.json', json);
      reportOutcome(outcome, '📤 JSON тренеру сохранён');
    } catch {
      showToast('⚠ Не удалось собрать JSON', 'error');
    } finally {
      endExport();
    }
  }, [program, exportBaseName, beginExport, endExport, reportOutcome, showToast]);
  const exportIcs = useCallback(async () => {
    if (!beginExport('ics')) return;
    setExportOpen(false);
    try {
      const ics = buildProgramIcs(program, undefined, { startHour: icsHour, durationMin: icsDur });
      const outcome = await downloadIcs(exportBaseName + '.ics', ics);
      reportOutcome(outcome, '📅 ICS сохранён');
    } catch {
      showToast('⚠ Не удалось собрать ICS', 'error');
    } finally {
      endExport();
    }
  }, [program, icsHour, icsDur, exportBaseName, beginExport, endExport, reportOutcome, showToast]);
  const exportData = useCallback(async () => {
    if (!beginExport('qr')) return;
    setExportOpen(false);
    try {
      const payload = buildProgramQrPayload(program);
      const copied = await copyOrShareText(payload, 'Данные плана: ' + (program.meta.title || 'программа'));
      if (copied === 'failed') {
        showToast('⚠ Не удалось скопировать данные плана', 'error');
        return;
      }
      if (isNativeApp()) {
        showToast('🔗 Данные плана отправлены · импорт по QR не поддерживается');
        return;
      }
      const dataUrl = await buildProgramQrDataUrl(program);
      const w = window.open('', '_blank');
      if (!w) {
        showToast('🔗 Данные плана скопированы · импорта по QR нет');
        return;
      }
      w.document.write(buildQrWindowHtml(program.meta.title, payload, dataUrl));
      w.document.close();
      showToast('🔗 Данные плана скопированы · импорта по QR нет');
    } catch {
      showToast('⚠ Не удалось подготовить данные плана', 'error');
    } finally {
      endExport();
    }
  }, [program, showToast, beginExport, endExport]);
  // Панель экспорта: Escape закрывает её и возвращает фокус на кнопку «📤 Экспорт».
  useEffect(() => {
    if (!exportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setExportOpen(false);
      exportToggleRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen]);

  return (
    <div
      className="manual-constructor manual-constructor--editor ath-scope"
      ref={editorRootRef}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        // Высоту панели меряет effect выше — CSS берёт её для scroll-margin-top.
        ...(compactBarH > 0 ? ({ '--editor-compact-h': `${compactBarH}px` } as React.CSSProperties) : {}),
      }}
    >
      <style>{`${MANUAL_STYLE_TAG}${EDITOR_DENSITY_CSS}`}</style>
      {/* Компактная панель действий — в потоке под шапкой (Athletic Precision:
            без плавающих шапок): «Сохранить» и «⋯» сразу над контентом. */}
      <div className="editor-compactbar" ref={compactBarRef}>
        <button
          type="button"
          className="editor-compactbar__back"
          onClick={safeBack}
          title="К списку программ"
          aria-label="К списку"
          style={{
            ...BTN_GHOST,
            width: 44,
            minWidth: 44,
            minHeight: 44,
            padding: 0,
            fontSize: 15,
            borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          }}
        >
          ←
        </button>
        <span
          className="editor-compactbar__dir"
          style={{
            fontSize: 11,
            fontWeight: 850,
            color: DIR_COLOR[dir],
            background: DIR_COLOR[dir] + '18',
            border: `1px solid ${DIR_COLOR[dir]}35`,
            borderRadius: 8,
            padding: '3px 8px',
            whiteSpace: 'nowrap',
          }}
        >
          {DIR_LABEL[dir]} · {SOURCE_LABEL[program.meta.source] ?? program.meta.source}
        </span>
        <span
          className={`editor-compactbar__state${isDirty ? ' is-dirty' : ''}`}
          title={isDirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены'}
        >
          <span aria-hidden="true">{isDirty ? '●' : '✓'}</span>
          <span className="editor-compactbar__state-text">{isDirty ? 'не сохранено' : 'сохранено'}</span>
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="editor-compactbar__save"
          onClick={() => {
            if (handleSave('Ручная правка')) {
              setSavedFlash(true);
              window.setTimeout(() => setSavedFlash(false), 1600);
            }
          }}
          title="Сохранить программу (Ctrl+S)"
          style={{
            ...BTN,
            padding: '7px 14px',
            fontSize: 11,
            minHeight: 44,
            boxShadow: 'none',
          }}
        >
          {savedFlash ? '💾 Сохранено ✓' : '💾 Сохранить'}
        </button>
        <button
          type="button"
          className="editor-compactbar__more"
          onClick={toggleMore}
          title="Ещё действия"
          aria-label="Ещё действия"
          aria-expanded={showMore}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44,
            minWidth: 44,
            height: 44,
            minHeight: 44,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            cursor: 'pointer',
            background: showMore
              ? 'var(--accent-soft, rgba(0,230,138,0.14))'
              : 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: showMore
              ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            color: showMore ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
            fontSize: 16,
          }}
        >
          ⋯
        </button>
      </div>
      {/* Ошибка сохранения — видна в любом шаге редактора (не только родительский тост) */}
      {saveError && (
        <div
          className="editor-save-error"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
            border: '1px solid rgba(255,71,87,0.4)',
            color: 'var(--danger, #ff4757)',
            fontSize: 11,
            fontWeight: 700,
            lineHeight: 1.35,
            flexWrap: 'wrap',
          }}
        >
          <span role="status" aria-live="polite" style={{ flex: '1 1 180px' }}>
            ⚠ {saveError}
          </span>
          <button
            type="button"
            aria-label="Скрыть ошибку сохранения"
            onClick={() => setSaveError(null)}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--danger, #ff4757)',
              cursor: 'pointer',
              fontSize: 12,
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
            }}
          >
            ✕
          </button>
        </div>
      )}
      {/* Быстрые действия — в потоке: контекст | вид | история | экспорт | неделя → выполнение */}
      <div
        className="editor-topbar-shell"
        style={{
          display: 'flex',
          gap: 6,
          flexWrap: 'wrap',
          alignItems: 'center',
          background: 'var(--surface-1, #12161d)',
          borderRadius: 'var(--ath-radius, 14px)',
          padding: '8px 10px',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          borderLeft: `3px solid ${DIR_COLOR[dir]}`,
          boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        <span
          style={{
            fontSize: 10,
            color: 'var(--constructor-muted, rgba(255,255,255,0.58))',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          🎯 {goalLabelOf(program.meta.goal)} · 📶{' '}
          {LEVEL_OPTS.find((l) => l.id === program.meta.level)?.label ?? program.meta.level} ·{' '}
          {program.meta.daysPerWeek}д × {program.meta.weeks}н
        </span>
        {(dir === 'bb' || dir === 'hybrid') &&
          (program.meta.splitPattern ||
            program.meta.trainingFocus ||
            program.meta.intensityTechnique ||
            program.meta.focusGroup ||
            program.meta.specializationMode) && (
            <span
              data-bb-meta-summary=""
              title="Выбранный сплит / фокус / интенсивность / специализация ББ"
              style={{
                fontSize: 10,
                color: 'var(--accent-purple, #a78bfa)',
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              {[
                program.meta.splitPattern &&
                  `🧩 ${SPLIT_PATTERNS.find((p) => p.id === program.meta.splitPattern)?.name ?? program.meta.splitPattern}`,
                program.meta.trainingFocus && `🎯 ${bbFocusLabelRu(program.meta.trainingFocus)}`,
                program.meta.intensityTechnique && `🔥 ${bbIntensityLabelRu(program.meta.intensityTechnique)}`,
                program.meta.focusGroup && `⭐ ${focusGroupLabelRu(program.meta.focusGroup)}`,
                program.meta.specializationMode && '♻ Специализация',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        <div
          style={{
            display: 'flex',
            gap: 4,
            alignItems: 'center',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: 3,
          }}
        >
          <button
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 8,
              cursor: 'pointer',
              background: showTableView ? 'rgba(0,230,138,0.14)' : 'transparent',
              border: showTableView ? '1px solid rgba(0,230,138,0.30)' : '1px solid transparent',
              color: showTableView ? '#00e68a' : 'rgba(255,255,255,0.75)',
              fontSize: 11,
              fontWeight: 700,
              minHeight: 44,
            }}
            onClick={() => setShowTableView((v) => !v)}
            title={showTableView ? 'Переключить в редактор' : 'Показать таблицу плана'}
          >
            {showTableView ? '✏️ Редактор' : '📋 Таблица'}
          </button>
          <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.08)' }} />
          <button
            className="editor-undo-btn"
            aria-label="Отменить последнее изменение"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              minWidth: 44,
              height: 44,
              minHeight: 44,
              borderRadius: 8,
              cursor: 'pointer',
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              fontSize: 13,
            }}
            onClick={undo}
            title="Отменить (Ctrl+Z)"
          >
            ↩
          </button>
          <button
            className="editor-undo-btn"
            aria-label="Повторить отменённое изменение"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              minWidth: 44,
              height: 44,
              minHeight: 44,
              borderRadius: 8,
              cursor: 'pointer',
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              fontSize: 13,
            }}
            onClick={redo}
            title="Повторить (Ctrl+Shift+Z)"
          >
            ↪
          </button>
        </div>
        <div
          style={{
            display: 'flex',
            gap: 4,
            alignItems: 'center',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: 3,
          }}
        >
          <button
            ref={exportToggleRef}
            type="button"
            data-editor-export-toggle=""
            aria-haspopup="dialog"
            aria-expanded={exportOpen}
            aria-controls={exportOpen ? exportPanelId : undefined}
            aria-label="Экспорт программы"
            title="Экспорт: PDF, HTML, CSV, XLSX, JSON, ICS, данные"
            onClick={() => setExportOpen((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 8,
              cursor: 'pointer',
              background: exportOpen ? 'rgba(0,230,138,0.14)' : 'transparent',
              border: exportOpen ? '1px solid rgba(0,230,138,0.30)' : '1px solid transparent',
              color: exportOpen ? '#00e68a' : 'rgba(255,255,255,0.75)',
              fontSize: 11,
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            {exportBusy !== null ? '⏳ Экспорт' : '📤 Экспорт'}
          </button>
        </div>
        {(dir === 'bb' || dir === 'pl' || dir === 'arm' || dir === 'combat' || dir === 'hybrid') && (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              flexWrap: 'wrap',
              background: 'rgba(59,130,246,0.06)',
              border: '1px solid rgba(59,130,246,0.14)',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              padding: '3px 6px',
            }}
          >
            <label
              style={{
                fontSize: 10,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontWeight: 600,
                flex: '0 0 auto',
                whiteSpace: 'nowrap',
              }}
            >
              Нед
              <NumericDraftInput
                value={execWeek}
                min={1}
                max={Math.max(1, execWeeks)}
                integer
                style={{
                  ...IN,
                  padding: '3px 4px',
                  fontSize: 11,
                  width: 48,
                  minHeight: 44,
                  textAlign: 'center',
                  background: 'rgba(0,0,0,0.25)',
                }}
                onCommit={(v) => {
                  if (v !== undefined) setExecWeek(v);
                }}
                ariaLabel="Неделя для выполнения"
                inputMode="numeric"
                disabled={execWeeks === 0}
              />
            </label>
            <label
              style={{
                fontSize: 10,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontWeight: 600,
                flex: '1 1 150px',
                minWidth: 0,
                whiteSpace: 'nowrap',
              }}
            >
              старт
              <input
                type="date"
                style={{
                  ...IN,
                  padding: '3px 4px',
                  fontSize: 11,
                  minHeight: 44,
                  minWidth: 0,
                  width: '100%',
                  colorScheme: 'dark',
                }}
                value={execStartDate}
                onChange={(e) => setExecStartDate(e.target.value)}
                aria-label="Дата старта опубликованной недели"
                disabled={execWeeks === 0}
              />
            </label>
            <button
              style={{
                ...BTN_GHOST,
                // Кнопка — своей строкой во всю ширину: на 390px три контрола в ряд
                // переносились лесенкой (дата уезжала под подпись).
                flex: '1 1 100%',
                padding: '8px 10px',
                fontSize: 12,
                minHeight: 44,
                borderColor:
                  blockingIssues.length > 0 || execWeeks === 0
                    ? 'rgba(255,255,255,0.10)'
                    : dir === 'pl'
                      ? 'rgba(167,139,250,0.35)'
                      : 'rgba(96,165,250,0.35)',
                color:
                  blockingIssues.length > 0 || execWeeks === 0
                    ? 'rgba(255,255,255,0.35)'
                    : dir === 'pl'
                      ? '#a78bfa'
                      : '#60a5fa',
                background: blockingIssues.length > 0 || execWeeks === 0 ? 'transparent' : 'rgba(96,165,250,0.08)',
                cursor: blockingIssues.length > 0 || execWeeks === 0 ? 'not-allowed' : 'pointer',
              }}
              onClick={sendToExecution}
              disabled={blockingIssues.length > 0 || execWeeks === 0}
              title={
                blockingIssues.length > 0
                  ? 'Сначала исправьте ошибки валидации — небезопасный план не отправляется'
                  : execWeeks === 0
                    ? 'В программе нет недель с упражнениями'
                    : `Отправить неделю ${execWeek} в календарь, плеер и виджет`
              }
            >
              🚚 К вып.
            </button>
          </span>
        )}
      </div>
      {exportOpen && (
        <EditorExportPanel
          id={exportPanelId}
          exportBusy={exportBusy}
          plCycleMissing={plCycleMissing}
          icsHour={icsHour}
          icsDur={icsDur}
          onIcsHourChange={setIcsHour}
          onIcsDurChange={setIcsDur}
          onPrint={printProgram}
          onHtml={exportHtml}
          onCsv={exportCsv}
          onXlsx={exportXlsx}
          onJson={exportJson}
          onIcs={exportIcs}
          onData={exportData}
        />
      )}
      {/* «Ещё» — вне шапки: развёрнутая сетка не должна висеть третьей
            экрана поверх контента. */}
      {showMore && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <button
            disabled={isAutoFilling || !autoFillSupported}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 2,
              padding: '10px 11px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: isAutoFilling || !autoFillSupported ? 'not-allowed' : 'pointer',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              color: 'var(--accent, #00e68a)',
              opacity: isAutoFilling || !autoFillSupported ? 0.5 : 1,
              minHeight: 56,
              textAlign: 'left',
            }}
            onClick={autoFillDraft}
            title={
              autoFillSupported
                ? 'Авто-черновик из профиля — соберёт недели и упражнения под ваш уровень'
                : 'Авто-сборка поддерживает ББ, ПЛ и Hybrid — для АРМ и единоборств заполните упражнения вручную'
            }
          >
            <span style={{ fontSize: 13 }}>⚡</span>
            <span style={{ fontSize: 11, fontWeight: 800 }}>Авто-черновик</span>
            <span style={{ fontSize: 10, color: 'rgba(0,230,138,0.70)' }}>
              {autoFillSupported ? 'из профиля' : 'вручную для АРМ'}
            </span>
          </button>
          <button
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 2,
              padding: '10px 11px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              background: 'rgba(245,158,11,0.06)',
              border: '1px solid rgba(245,158,11,0.18)',
              color: 'var(--warning, #f59e0b)',
              minHeight: 56,
              textAlign: 'left',
            }}
            onClick={() => setEditorLibOpen('library')}
          >
            <span style={{ fontSize: 13 }}>📥</span>
            <span style={{ fontSize: 11, fontWeight: 700 }}>Загрузить</span>
            <span style={{ fontSize: 10, color: 'rgba(245,158,11,0.70)' }}>из библиотеки</span>
          </button>
          {isPro && dir === 'bb' && program.bb && (program.bb.weeks?.length ?? 0) >= 4 && (
            <button
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                padding: '10px 11px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'rgba(96,165,250,0.06)',
                border: '1px solid rgba(96,165,250,0.18)',
                color: '#60a5fa',
                minHeight: 56,
                textAlign: 'left',
              }}
              onClick={() => {
                const updated = {
                  ...program.bb!,
                  weeks: applyPhaseModulation(program.bb!.weeks!, {
                    goal: program.meta.goal,
                    level: program.meta.level,
                    weeksTotal: program.meta.weeks || 4,
                  }),
                };
                update({ bb: updated });
                showToast('📈 Фазы применены');
              }}
            >
              <span style={{ fontSize: 13 }}>📈</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>Фазы</span>
              <span style={{ fontSize: 10, color: 'rgba(96,165,250,0.70)' }}>периодизация</span>
            </button>
          )}
          {isPro && (
            <button
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                padding: '10px 11px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.22)',
                color: 'var(--warning, #f59e0b)',
                minHeight: 56,
                textAlign: 'left',
              }}
              onClick={() => {
                setMacroLevel(program.meta.level);
                setMacroGoal(mapGoalToMacro(program.meta.goal));
                setEditorLibOpen('macro');
              }}
            >
              <span style={{ fontSize: 13 }}>🗓</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>Годовой план</span>
              <span style={{ fontSize: 10, color: 'rgba(245,158,11,0.70)' }}>макроцикл</span>
            </button>
          )}
          {isPro && (
            <button
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                padding: '10px 11px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'rgba(167,139,250,0.08)',
                border: '1px solid rgba(167,139,250,0.18)',
                color: 'var(--accent-purple, #a78bfa)',
                minHeight: 56,
                textAlign: 'left',
              }}
              onClick={() => setEditorLibOpen('methods')}
            >
              <span style={{ fontSize: 13 }}>📚</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>Методики</span>
              <span style={{ fontSize: 10, color: 'rgba(167,139,250,0.70)' }}>энциклопедия</span>
            </button>
          )}
          <button
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 2,
              padding: '10px 11px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              color: 'var(--accent, #00e68a)',
              minHeight: 56,
              textAlign: 'left',
            }}
            onClick={() => setCardioView('card')}
          >
            <span style={{ fontSize: 13 }}>❤️</span>
            <span style={{ fontSize: 11, fontWeight: 700 }}>Кардио</span>
            <span style={{ fontSize: 10, color: 'rgba(0,230,138,0.70)' }}>синергия</span>
          </button>
        </div>
      )}

      {/* Внутренний степпер редактора — единый стиль ManualUI */}
      <ManualStepper
        steps={editorSteps.map((s) => ({ id: s, label: EDITOR_STEP_LABELS[s] }))}
        active={estep}
        onChange={(id) => {
          setEstep(id as typeof estep);
          scrollEditorTop();
        }}
      />
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', letterSpacing: -0.2 }}>
          {EDITOR_STEP_INFO[estep].title}
        </span>
        <span style={{ fontSize: 11, color: DIM, lineHeight: 1.3 }}>{EDITOR_STEP_INFO[estep].hint}</span>
        <span style={{ fontSize: 10, color: DIM, fontWeight: 600, marginLeft: 'auto' }}>
          шаг {estepIdx + 1} из {editorSteps.length}
        </span>
      </div>
      <ProgressBar value={estepIdx + 1} max={editorSteps.length} color="#00e68a" height={4} />

      {/* P2-1/F5: подсказка при пустой программе — прямая CTA авто-черновика (шаг «🎛 Параметры») */}
      {estep === 'params' &&
        (() => {
          const bbEmpty =
            !!program.bb && (program.bb.weeks ?? []).every((w) => w.sessions.every((s) => s.blocks.length === 0));
          const plEmpty = !!program.pl && !program.pl.schedule.length && !(program.pl.customWeeks ?? []).length;
          if (!bbEmpty && !plEmpty) return null;
          const emptyDir: 'bb' | 'pl' = bbEmpty ? 'bb' : 'pl';
          return (
            <div
              className="constructor-surface constructor-surface--accent"
              style={{ ...CARD, padding: 14, borderLeft: '3px solid #00e68a' }}
            >
              <div style={{ fontSize: 12, color: DIM_STRONG, lineHeight: 1.5, marginBottom: 8 }}>
                💡 Пустая программа. Заполните автоматически на основе вашего профиля или возьмите готовую из
                библиотеки.
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  style={{ ...BTN, padding: '8px 16px', fontSize: 12, minHeight: 44 }}
                  onClick={() => autoFillDraft()}
                  title="Автоматическая сборка на основе цели/уровня/дней"
                >
                  {isAutoFilling ? '⏳ Создание...' : '⚡ Создать автоматически'}
                </button>
                <button
                  style={{
                    ...BTN_GHOST,
                    padding: '8px 16px',
                    fontSize: 12,
                    minHeight: 44,
                    color: 'var(--accent-purple, #a78bfa)',
                    borderColor: 'rgba(167,139,250,0.3)',
                  }}
                  onClick={() => setEditorLibOpen('library')}
                >
                  📥 Загрузить из библиотеки
                </button>
              </div>
            </div>
          );
        })()}

      {/* P1-1: planner-bridge баннер — рекомендация от калькулятора */}
      {bridgeApply && (
        <div
          className="constructor-surface constructor-surface--warning"
          style={{
            ...CARD,
            padding: 10,
            borderLeft: '3px solid #f59e0b',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)', flex: 1, minWidth: 100 }}>
            🔗 Калькулятор рекомендует: {bridgeApply.label}
          </span>
          <button
            style={{ ...BTN, padding: '6px 14px', fontSize: 11, minHeight: 44 }}
            onClick={() => applyBridgePayload(bridgeApply)}
          >
            Применить
          </button>
          <button
            style={{ ...BTN_GHOST, padding: '6px 14px', fontSize: 11, minHeight: 44 }}
            onClick={() => {
              clearPlannerApply();
              setBridgeApply(null);
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ═════════ ПРОФИЛЬ — сводка + редактирование в модале (не 60 полей inline) ═════════ */}
      {isPro && estep === 'profile' && (
        <>
          <div
            style={{
              ...CARD,
              padding: 12,
              borderLeft: '3px solid #a78bfa',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 850, color: 'var(--accent-purple, #a78bfa)' }}>
                👤 Профиль — сводка
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: DIM,
                  background: 'rgba(167,139,250,0.10)',
                  border: '1px solid rgba(167,139,250,0.18)',
                  borderRadius: 20,
                  padding: '2px 8px',
                }}
              >
                основа точности
              </span>
              <button
                className="editor-inline-cta"
                style={{
                  ...BTN_GHOST,
                  marginLeft: 'auto',
                  padding: '6px 12px',
                  fontSize: 11,
                  minHeight: 44,
                  borderColor: 'rgba(167,139,250,0.35)',
                  color: 'var(--accent-purple, #a78bfa)',
                  background: 'rgba(167,139,250,0.10)',
                }}
                onClick={() => setProfileModalOpen(true)}
              >
                ✏️ Редактировать профиль
              </button>
            </div>
            <div
              style={{
                fontSize: 10,
                color: DIM_STRONG,
                lineHeight: 1.55,
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                padding: '8px 10px',
              }}
            >
              ПМ/оборудование/травмы/уровень — один раз заполнили → авто-сборка и подбор упражнений становятся точными.
              Откройте редактирование, если меняли зал или веса.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <span
                  style={{
                    fontSize: 9,
                    color: 'var(--text-faint, rgba(248,250,252,0.48))',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  ПМ (присед/жим/тяга)
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {tprofile.pmSquat ?? '—'} / {tprofile.pmBench ?? '—'} / {tprofile.pmDead ?? '—'}{' '}
                  <span style={{ fontWeight: 400, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>кг</span>
                </span>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(59,130,246,0.07)',
                  border: '1px solid rgba(59,130,246,0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <span
                  style={{
                    fontSize: 9,
                    color: 'var(--text-faint, rgba(248,250,252,0.48))',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  Оборудование / слабые
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                  {tprofile.equipment?.length ?? 0} шт · {tprofile.weakPoints?.length ?? 0} слабых
                </span>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(245,158,11,0.07)',
                  border: '1px solid rgba(245,158,11,0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <span
                  style={{
                    fontSize: 9,
                    color: 'var(--text-faint, rgba(248,250,252,0.48))',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  Уровень / стаж
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                  {tprofile.level ?? '—'} {tprofile.trainingYears ? `· ${tprofile.trainingYears} г` : ''}{' '}
                  {tprofile.onCourse ? '· 💉' : ''}
                </span>
              </div>
            </div>
            <div
              style={{
                fontSize: 10,
                color: 'var(--text-faint, rgba(248,250,252,0.48))',
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <span>💡 Совет: заполните ПМ и зал — «⚡ Авто-черновик» соберёт веса и упражнения 1 кликом.</span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 10,
                  color: 'var(--accent-purple, #a78bfa)',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
                onClick={() => setProfileModalOpen(true)}
              >
                открыть профиль →
              </span>
            </div>
          </div>
          {profileModalOpen && (
            <TrainingModal title="👤 Профиль атлета — редактирование" onClose={() => setProfileModalOpen(false)} wide>
              <TrainingProfileCard profile={tprofile} update={updateTProfile} compact />
            </TrainingModal>
          )}
        </>
      )}

      {/* 🗓 Годовой план — MacrocyclePanel (модал, только в про-режиме) */}
      {isPro && editorLibOpen === 'macro' && (
        <TrainingModal title="🗓 Годовое планирование" onClose={() => setEditorLibOpen(null)} wide>
          <div style={{ fontSize: 11, color: DIM, marginBottom: 8 }}>
            {dir === 'bb'
              ? 'Постройте макроцикл ББ (4 фазы: гипертрофия → сила → contest prep → переход).'
              : 'Постройте макроцикл ПЛ (5 фаз: выносливость → сила → пик → соревнования → переход).'}
            Клик по блоку → применить как активный цикл/программу. Текущее направление:{' '}
            <b style={{ color: DIR_COLOR[dir] }}>{DIR_LABEL[dir]}</b>.
          </div>
          <MacrocyclePanel
            level={macroLevel}
            goal={macroGoal}
            onLevelChange={setMacroLevel}
            onGoalChange={setMacroGoal}
            storageKey={dir === 'bb' ? 'he_bb_macro' : 'he_pl_macro'}
            onApplyCycle={async (cycleId, weeks) => {
              if (dir === 'pl') {
                // PL: загрузить LMS-цикл + установить weeks одним переходом (без stale updateMeta)
                await loadCycleIntoEditor(cycleId, weeks);
              } else if (dir === 'bb') {
                // BB: применить макроцикл как ББ-программу (macrocycleToBBProgram)
                // MC-1 FIX: read both he_bb_macro and he_pl_macro
                try {
                  const rawBB = localStorage.getItem('he_bb_macro');
                  const rawPL = localStorage.getItem('he_pl_macro');
                  const raw = rawBB || rawPL;
                  if (!raw) {
                    showToast('⚠ Годовой план не найден — постройте макроцикл сначала');
                  } else {
                    const macro = rawBB ? deserializeBbMacro(raw) : deserializeMacro(raw);
                    if (!macro) {
                      showToast('⚠ Годовой план повреждён — пересоберите в MacrocyclePanel');
                    } else {
                      const mProfData = linked.profile?.settings?.personal;
                      const mLifeData = linked.profile?.settings?.lifestyle;
                      const mBodyFat = mProfData?.bodyFat;
                      const mLeanMass =
                        mProfData?.weight && mBodyFat != null
                          ? Math.round(mProfData.weight * (1 - mBodyFat / 100))
                          : undefined;
                      const newProg = macrocycleToBBProgram(macro, {
                        level: macroLevel,
                        goal: program.meta.goal,
                        daysPerWeek: program.meta.daysPerWeek,
                        weakPoints: (tprofile.weakPoints ?? []) as string[],
                        equipment: program.bb?.constraints?.equipment ?? [],
                        trainingFocus: program.meta.trainingFocus,
                        bodyFat: mBodyFat,
                        leanMass: mLeanMass,
                        hrvMs: mLifeData?.morningHRV,
                        sleepHours: mLifeData?.sleepHours,
                        stressLevel: mLifeData?.stressLevel,
                        labMrvMultiplier: labAdjust.mrvMultiplier,
                      });
                      if (!(await confirmReplaceIfDirty())) return;
                      replaceProgram(newProg, '🗓 Годовой план ББ создан: ' + macro.totalWeeks + ' нед, 4 фазы');
                    }
                  }
                } catch (e) {
                  showToast('⚠ Не удалось создать ББ-план: ' + (e as Error)?.message);
                }
              } else if (dir === 'hybrid') {
                // Hybrid: применить макроцикл для bb-части, pl-часть не трогается
                // MC-2 FIX: read both he_bb_macro and he_pl_macro
                try {
                  const rawBB = localStorage.getItem('he_bb_macro');
                  const rawPL = localStorage.getItem('he_pl_macro');
                  const raw = rawBB || rawPL;
                  if (!raw) {
                    showToast('⚠ Годовой план не найден — постройте макроцикл сначала');
                  } else {
                    const macro = rawBB ? deserializeBbMacro(raw) : deserializeMacro(raw);
                    if (!macro) {
                      showToast('⚠ Годовой план повреждён — пересоберите в MacrocyclePanel');
                    } else {
                      const mProfData = linked.profile?.settings?.personal;
                      const mLifeData = linked.profile?.settings?.lifestyle;
                      const mBodyFat = mProfData?.bodyFat;
                      const mLeanMass =
                        mProfData?.weight && mBodyFat != null
                          ? Math.round(mProfData.weight * (1 - mBodyFat / 100))
                          : undefined;
                      const bbProg = macrocycleToBBProgram(macro, {
                        level: macroLevel,
                        goal: 'hypertrophy',
                        daysPerWeek: Math.max(2, program.meta.daysPerWeek - 3),
                        weakPoints: (tprofile.weakPoints ?? []) as string[],
                        equipment: program.bb?.constraints?.equipment ?? [],
                        trainingFocus: program.meta.trainingFocus,
                        bodyFat: mBodyFat,
                        leanMass: mLeanMass,
                        hrvMs: mLifeData?.morningHRV,
                        sleepHours: mLifeData?.sleepHours,
                        stressLevel: mLifeData?.stressLevel,
                        labMrvMultiplier: labAdjust.mrvMultiplier,
                      });
                      if (bbProg.bb) {
                        update({ hybrid: { ...program.hybrid!, bbWeeks: bbProg.bb.weeks } });
                        setEditorLibOpen(null);
                        showToast('🗓 Hybrid: ББ-недели обновлены из макроцикла (' + macro.totalWeeks + ' нед)');
                      }
                    }
                  }
                } catch (e) {
                  showToast('⚠ Hybrid: ' + (e as Error)?.message);
                }
              }
            }}
            onApplyMacrocycle={dir === 'pl' ? undefined : applyWholeMacrocycle}
          />
        </TrainingModal>
      )}

      {/* 📚 Методики — справочник тренера (открывается из шапки, только в про-режиме) */}
      {isPro && editorLibOpen === 'methods' && (
        <TrainingModal title="📚 Справочник методик" onClose={() => setEditorLibOpen(null)} wide>
          <div style={{ fontSize: 11, color: DIM, marginBottom: 8 }}>
            Энциклопедия тренировочных методик по категориям. «Применить» → в ручном редакторе ББ-программы: если
            методика совпадает со стратегией прогрессии (линейная / двойная / волновая / RPE) — меняет её; иначе это
            карточка-подсказка (план не меняется). Клик по карточке разворачивает детали.
          </div>
          <MethodologyEncyclopedia />
        </TrainingModal>
      )}

      {/* ❤️ Кардио внутри редактора: интеграционная карточка + конструктор в модале
          (внешний трек planning-track-open больше не используется в ручном конструкторе) */}
      {cardioView && (
        <TrainingModal
          title={cardioView === 'card' ? '❤️ Кардио — интеграция с силовым планом' : '❤️ Кардио-конструктор'}
          onClose={() => setCardioView(null)}
          wide
        >
          {cardioView === 'card' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <CardioLinkCard onOpenCardio={() => setCardioView('constructor')} />
              <button
                style={{ ...BTN, padding: '10px 14px', fontSize: 12, minHeight: 44 }}
                onClick={() => setCardioView('constructor')}
                title="Собрать или редактировать кардио-цикл"
              >
                ⚙️ Перейти к конструктору →
              </button>
            </div>
          ) : (
            <CardioConstructor />
          )}
        </TrainingModal>
      )}

      {/* Шаг «🗓 Недели»: расписание, таблица плана, редактор недель/сессий, статистика */}
      {estep === 'weeks' && (
        <>
          {/* P0-1: карточка связи с дизайном периодизации */}
          {(program.meta.designRef || savedDesigns.length > 0) && (
            <div
              className="constructor-surface"
              style={{
                ...CARD,
                padding: 12,
                borderLeft: `3px solid ${program.meta.designRef ? (linkedDesign && isProgramDesignStale(program, linkedDesign) ? '#f59e0b' : ACCENT) : '#3b82f6'}`,
              }}
            >
              {program.meta.designRef && !linkedDesign && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: DIM_STRONG }}>
                    📁 Дизайн «{program.meta.designRef.name}» удалён — связь устарела.
                  </span>
                  <button
                    style={{ ...BTN_GHOST, padding: '6px 10px', fontSize: 11, minHeight: 44 }}
                    onClick={handleUnlinkDesign}
                  >
                    ✕ Отвязать
                  </button>
                </div>
              )}
              {program.meta.designRef && linkedDesign && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: DIM_STRONG }}>
                    🎨 Дизайн периодизации: <b style={{ color: ACCENT }}>{linkedDesign.name}</b>
                    {isProgramDesignStale(program, linkedDesign) && (
                      <span style={{ color: 'var(--warning, #f59e0b)', fontWeight: 700 }}> · ⚠ дизайн изменён</span>
                    )}
                  </span>
                  <button
                    style={{ ...BTN, padding: '6px 10px', fontSize: 11, minHeight: 44 }}
                    onClick={() => handleReapplyDesign(linkedDesign)}
                  >
                    ↻ Переразметить фазы
                  </button>
                  <button
                    style={{ ...BTN_GHOST, padding: '6px 10px', fontSize: 11, minHeight: 44 }}
                    onClick={handleUnlinkDesign}
                  >
                    ✕ Отвязать
                  </button>
                </div>
              )}
              {!program.meta.designRef && savedDesigns.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: DIM_STRONG }}>🎨 Привязать дизайн периодизации:</span>
                  <EditorPopupSelect
                    value={designLinkId}
                    options={[
                      { id: '', label: '— выберите дизайн —' },
                      ...savedDesigns.map((d) => ({
                        id: d.id,
                        label: `${d.name} (${ruCount(d.blocks.length, RU_BLOCKS)})`,
                      })),
                    ]}
                    onChange={setDesignLinkId}
                    ariaLabel="Дизайн периодизации"
                    title="Дизайн периодизации"
                    placeholder="— выберите дизайн —"
                    buttonStyle={{ maxWidth: 260 }}
                  />
                  <button
                    style={{
                      ...BTN,
                      padding: '6px 10px',
                      fontSize: 11,
                      minHeight: 44,
                      opacity: designLinkId ? 1 : 0.4,
                    }}
                    disabled={!designLinkId}
                    onClick={() => {
                      const d = savedDesigns.find((x) => x.id === designLinkId);
                      if (d) handleLinkDesign(d);
                    }}
                  >
                    🔗 Привязать
                  </button>
                </div>
              )}
            </div>
          )}
          {(() => {
            const bbEmpty =
              !!program.bb && (program.bb.weeks ?? []).every((w) => w.sessions.every((s) => s.blocks.length === 0));
            const armEmpty =
              !!program.arm && (program.arm.weeks ?? []).every((w) => w.sessions.every((s) => s.blocks.length === 0));
            const combatEmpty =
              !!program.combat &&
              (program.combat.weeks ?? []).every((w) => w.sessions.every((s) => s.blocks.length === 0));
            const plEmpty = !!program.pl && !program.pl.schedule.length && !(program.pl.customWeeks ?? []).length;
            if (!bbEmpty && !plEmpty && !armEmpty && !combatEmpty) return null;
            return (
              <div className="constructor-surface" style={{ ...CARD, padding: 12, borderLeft: '3px solid #f59e0b' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}>
                  🗓 Недели пока пустые
                </div>
                <div style={{ fontSize: 11, color: DIM_STRONG, lineHeight: 1.45, marginBottom: 8 }}>
                  {dir === 'arm' || dir === 'combat'
                    ? 'Заполните упражнения в карточках недель ниже — для этой программы автосборка не применяется.'
                    : 'Соберите программу автоматически или загрузите из библиотеки — здесь появятся расписание недели и упражнения.'}
                </div>
                {dir !== 'arm' && dir !== 'combat' && (
                  <button
                    style={{ ...BTN, padding: '8px 16px', fontSize: 12, minHeight: 44 }}
                    onClick={() => autoFillDraft()}
                  >
                    {isAutoFilling ? '⏳ Создание...' : '⚡ Создать автоматически'}
                  </button>
                )}
              </div>
            );
          })()}
          {showTableView && <PlanSummaryTable program={program} showWeek={execWeek} onShowWeekChange={setExecWeek} />}

          {!showTableView && (
            <>
              {((dir === 'bb' && program.bb?.weeks?.[0]?.sessions) || (dir === 'pl' && program.pl?.schedule)) &&
                (() => {
                  const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
                  const groupColors: Record<string, string> = {
                    chest: '#22c55e',
                    back: '#3b82f6',
                    legs: '#f59e0b',
                    shoulders: '#a78bfa',
                    arms: '#ef4444',
                    core: '#06b6d4',
                  };
                  let dayLabels: Array<{ idx: number; label: string; muscles: string[]; sessionIdx?: number }> = [];
                  if (dir === 'bb' && program.bb) {
                    dayLabels = (program.bb.weeks[0]?.sessions ?? []).map((s, i) => ({
                      idx: sessionDayOfWeek(s, i),
                      label: s.name || `День ${i + 1}`,
                      muscles: Array.from(new Set((s.blocks ?? []).map((b) => b.muscle).filter(Boolean))),
                      sessionIdx: i,
                    }));
                  } else if (dir === 'pl' && program.pl) {
                    // Свой ПЛ-цикл: `schedule` — линейный список сессий всех недель
                    // (sessionIdx 0..N-1), поэтому `sessionIdx % 7` сталкивал дни и
                    // карточка показывала «Сессия 36». Для custom-цикла расписание
                    // берём из дней первой недели — как в редакторе и в экспорте.
                    const plDays = program.pl.customWeeks?.[0]?.days ?? [];
                    dayLabels = program.pl.customWeeks?.length
                      ? plDays.map((d, i) => ({
                          idx: d.dayOfWeek ?? trainingDayForIndex(i),
                          label: d.name || `День ${i + 1}`,
                          muscles: ['—'],
                          sessionIdx: i,
                        }))
                      : (program.pl.schedule ?? []).map((s, i) => ({
                          idx: s.dayOfWeek,
                          label: s.sessionIdx != null ? `Сессия ${s.sessionIdx + 1}` : `День ${i + 1}`,
                          muscles: ['—'],
                        }));
                  }
                  const dayByDow: Record<
                    number,
                    { idx: number; label: string; muscles: string[]; sessionIdx?: number }
                  > = {};
                  dayLabels.forEach((d) => {
                    dayByDow[d.idx % 7] = d;
                  });
                  const todayIdx = (new Date().getDay() + 6) % 7;
                  const bbEditable = dir === 'bb' && !!(program.bb?.weeks?.[0]?.sessions ?? []).length;
                  const bbSessions = bbEditable ? (program.bb?.weeks?.[0]?.sessions ?? []) : [];
                  return (
                    <div className="constructor-surface" style={{ ...CARD, padding: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>
                        🗓 Неделя — расписание
                        <span style={{ fontSize: 11, color: DIM, marginLeft: 6, fontWeight: 500 }}>
                          (по плану текущей редактируемой программы)
                        </span>
                        {bbEditable && (
                          <button
                            type="button"
                            aria-label="Вернуть рекомендованные дни недели"
                            title="Вернуть рекомендованные дни недели (Пн·Ср·Пт…) для всех сессий"
                            onClick={resetScheduleRecommended}
                            style={{
                              ...BTN_GHOST,
                              padding: '4px 8px',
                              fontSize: 10,
                              minHeight: 44,
                              marginLeft: 6,
                              borderColor: 'rgba(0,230,138,0.35)',
                              color: ACCENT,
                            }}
                          >
                            ⟳ По рекомендации
                          </button>
                        )}
                      </div>
                      <div
                        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(52px, 1fr))', gap: 4 }}
                      >
                        {WEEKDAYS.map((day, wi) => {
                          const d = dayByDow[wi];
                          const isToday = wi === todayIdx;
                          const fill = d ? 'rgba(0,230,138,0.06)' : 'rgba(255,255,255,0.02)';
                          const isRec =
                            bbEditable &&
                            d?.sessionIdx != null &&
                            sessionUsesRecommendedDay(bbSessions[d.sessionIdx], d.sessionIdx);
                          const cellStyle: React.CSSProperties = {
                            minHeight: 64,
                            borderRadius: 6,
                            padding: '6px 4px',
                            background: fill,
                            border: isToday
                              ? '2px solid #00e68a'
                              : d
                                ? '1px solid rgba(0,230,138,0.25)'
                                : '1px solid rgba(255,255,255,0.05)',
                            textAlign: 'center',
                            boxShadow: isToday ? '0 0 10px rgba(0,230,138,0.25)' : 'none',
                          };
                          const inner = (
                            <>
                              <div style={{ fontSize: 11, fontWeight: 700, color: d ? '#00e68a' : DIM }}>
                                {day}
                                {isRec ? '⭐' : ''}
                                {isToday ? ' · сегодня' : ''}
                              </div>
                              {d ? (
                                <>
                                  <div style={{ fontSize: 10, color: DIM_STRONG, marginTop: 4, fontWeight: 600 }}>
                                    {d.label}
                                  </div>
                                  <div style={{ fontSize: 10, color: DIM, marginTop: 2, lineHeight: 1.2 }}>
                                    {d.muscles
                                      .filter((m) => m !== '—')
                                      .slice(0, 2)
                                      .map((m, mi) => (
                                        <span
                                          key={mi}
                                          style={{
                                            display: 'inline-block',
                                            padding: '2px 5px',
                                            marginRight: 2,
                                            borderRadius: 3,
                                            fontSize: 10,
                                            background: (groupColors[m] ?? '#888') + '20',
                                            color: groupColors[m] ?? '#fff',
                                          }}
                                        >
                                          {GROUP_RU[m] ?? m}
                                        </span>
                                      )) ?? null}
                                  </div>
                                </>
                              ) : (
                                <div style={{ fontSize: 10, color: DIM, marginTop: 12, fontStyle: 'italic' }}>
                                  отдых
                                </div>
                              )}
                            </>
                          );
                          if (!bbEditable) {
                            return (
                              <div key={wi} style={cellStyle}>
                                {inner}
                              </div>
                            );
                          }
                          const isFree = !d;
                          return (
                            <button
                              key={wi}
                              type="button"
                              className="editor-schedule-cell"
                              aria-label={isFree ? `Назначить тренировку на ${day}` : `Сменить день: ${d!.label}`}
                              title={isFree ? 'Назначить тренировку на этот день' : 'Изменить день этой тренировки'}
                              onClick={() =>
                                setSchedulePick(
                                  isFree
                                    ? { kind: 'assign', day: wi }
                                    : { kind: 'move', sessionIdx: d!.sessionIdx!, day: wi },
                                )
                              }
                              style={{
                                ...cellStyle,
                                display: 'block',
                                width: '100%',
                                font: 'inherit',
                                color: 'inherit',
                                cursor: 'pointer',
                                margin: 0,
                              }}
                            >
                              {inner}
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 10, color: DIM, marginTop: 6, fontStyle: 'italic' }}>
                        {bbEditable
                          ? 'Нажмите на день, чтобы перенести тренировку или назначить её на свободный день. ⭐ — рекомендованный день (Пн·Ср·Пт…). Изменение применяется ко всем неделям программы.'
                          : 'Шаблон недели повторяется для всех мезоциклов. Делод-недели должны быть явно отмечены флагом «deload» в структуре.'}
                      </div>
                    </div>
                  );
                })()}

              {/* Попап карточки «🗓 Неделя — расписание» (BB): смена/назначение дня недели */}
              {schedulePick &&
                dir === 'bb' &&
                program.bb?.weeks?.[0]?.sessions &&
                (() => {
                  const w0 = program.bb!.weeks[0]!;
                  const sessions = w0.sessions;
                  const { day } = schedulePick;
                  const closeBtnStyle: React.CSSProperties = {
                    ...BTN_GHOST,
                    marginTop: 8,
                    width: '100%',
                    fontSize: 11,
                    minHeight: 44,
                  };
                  return (
                    <TrainingModal
                      title={
                        schedulePick.kind === 'move'
                          ? `📅 День: ${sessions[schedulePick.sessionIdx]?.name || `День ${schedulePick.sessionIdx + 1}`}`
                          : `📅 Назначить на ${TRAINING_DAY_NAMES[day]}`
                      }
                      onClose={() => setSchedulePick(null)}
                    >
                      {schedulePick.kind === 'move' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 10, color: DIM, marginBottom: 2 }}>
                            Выберите день недели. ⭐ — рекомендованный для этой сессии; занятые дни недоступны.
                          </div>
                          {TRAINING_DAY_NAMES.map((d, di) => {
                            const si = schedulePick.sessionIdx;
                            const isSel = di === day;
                            const isOcc = sessions.some((s, i) => i !== si && sessionDayOfWeek(s, i) === di);
                            const isRec = trainingDayForIndex(si) === di;
                            return (
                              <button
                                key={di}
                                type="button"
                                className="editor-chip"
                                disabled={isOcc}
                                aria-label={`Перенести на ${d}`}
                                onClick={() => {
                                  setWeekSessionDay(si, di);
                                  setSchedulePick(null);
                                }}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  width: '100%',
                                  padding: '10px 12px',
                                  borderRadius: 'var(--ath-radius-sm, 10px)',
                                  cursor: isOcc ? 'not-allowed' : 'pointer',
                                  textAlign: 'left',
                                  fontSize: 11,
                                  fontWeight: isSel ? 700 : 400,
                                  background: isSel ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.03)',
                                  border: isSel ? '1px solid rgba(0,230,138,0.3)' : '1px solid rgba(255,255,255,0.06)',
                                  color: isSel ? ACCENT : isOcc ? '#fff' : '#fff',
                                  minHeight: 44,
                                }}
                              >
                                <span>
                                  {d}
                                  {isRec ? ' ⭐ рекомендованный' : ''}
                                  {isOcc ? ' · занято' : ''}
                                </span>
                                {isSel && <span style={{ fontSize: 10 }}>✓</span>}
                              </button>
                            );
                          })}
                          <button type="button" onClick={() => setSchedulePick(null)} style={closeBtnStyle}>
                            Закрыть
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 10, color: DIM, marginBottom: 2 }}>
                            День {TRAINING_DAY_NAMES[day]} свободен. Выберите, какую тренировку назначить на него:
                          </div>
                          {sessions.map((s, si) => {
                            const cur = sessionDayOfWeek(s, si);
                            if (cur === day) return null;
                            return (
                              <button
                                key={si}
                                type="button"
                                className="editor-chip"
                                aria-label={`Перенести на ${TRAINING_DAY_NAMES[day]}: ${s.name || `День ${si + 1}`}`}
                                onClick={() => {
                                  setWeekSessionDay(si, day);
                                  setSchedulePick(null);
                                }}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  width: '100%',
                                  padding: '10px 12px',
                                  borderRadius: 'var(--ath-radius-sm, 10px)',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  fontSize: 11,
                                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  color: 'var(--text, #f8fafc)',
                                  minHeight: 44,
                                }}
                              >
                                <span>
                                  {si + 1}. {s.name || `День ${si + 1}`}
                                </span>
                                <span style={{ fontSize: 10, color: DIM }}>
                                  {TRAINING_DAY_NAMES[cur]} → {TRAINING_DAY_NAMES[day]}
                                </span>
                              </button>
                            );
                          })}
                          {sessions.length === 0 && (
                            <div style={{ fontSize: 10, color: DIM, fontStyle: 'italic' }}>
                              В неделе нет тренировочных дней — добавьте их в редакторе ниже («Как собрать программу»).
                            </div>
                          )}
                          {sessions.length > 0 && sessions.every((s, si) => sessionDayOfWeek(s, si) === day) && (
                            <div style={{ fontSize: 10, color: DIM, fontStyle: 'italic' }}>
                              Все тренировки недели уже назначены на этот день.
                            </div>
                          )}
                          <button type="button" onClick={() => setSchedulePick(null)} style={closeBtnStyle}>
                            Закрыть
                          </button>
                        </div>
                      )}
                    </TrainingModal>
                  );
                })()}
            </>
          )}
        </>
      )}

      {/* V3: compact dashboard — сигналы плана, привязаны к execWeek (шаг «📊 Анализ» в pro-режиме) */}
      {isPro && estep === 'analysis' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>
          <RirWaveChart program={program} />
          {dir === 'bb' && program.bb && program.bb.weeks.length > 0 && (
            <ProgramTimeline program={program} selectedWeek={execWeek - 1} onSelectWeek={(wi) => setExecWeek(wi + 1)} />
          )}
          <QualityScorePanel
            program={program}
            level={program.meta.level}
            tprofile={tprofile}
            labMrvMult={labAdjust.mrvMultiplier}
          />
        </div>
      )}
      {estep === 'weeks' && dir === 'bb' && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>📊 Статистика плана</span>
            <span style={{ fontSize: 10, color: DIM }}>Объём, RIR и нагрузка по неделям</span>
          </div>
          <PlanStatsPanel program={program} execWeek={execWeek} onCourse={tprofile.onCourse ?? false} />
          {/* Live-качество — в шаге Недели для всех режимов (раньше только в Анализе pro) */}
          <QualityScorePanel
            program={program}
            level={program.meta.level}
            tprofile={tprofile}
            labMrvMult={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
          <MevCalibrationCard
            level={program.meta.level}
            refreshKey={mevCalVersion}
            onChanged={() => setMevCalVersion((v) => v + 1)}
          />
          {/* Compact фикс объёма — 1 клик, доступен всем (standard тоже) — недобор и перегруз */}
          {(() => {
            const q = qualityUi;
            if (!q) return null;
            const lows = q.perMuscle.filter((m) => m.status === 'low').slice(0, 2);
            const overs = q.perMuscle.filter((m) => m.status === 'over').slice(0, 2);
            if (lows.length === 0 && overs.length === 0) return null;
            const prof = loadTrainingProfile();
            const addFor = (muscle: string) => {
              if (!program.bb?.weeks[0]?.sessions?.length) return;
              const w0 = program.bb.weeks[0] as any;
              let targetIdx = 0;
              let minSets = Infinity;
              for (let i = 0; i < w0.sessions.length; i++) {
                const cnt = (w0.sessions[i].blocks as any[])
                  .filter((b: any) => b.muscle === muscle)
                  .reduce((s: number, b: any) => s + (b.sets?.length || 0), 0);
                if (cnt < minSets) {
                  minSets = cnt;
                  targetIdx = i;
                }
              }
              const exs = suggestExercisesForGroup(
                muscle,
                program.meta.level,
                1,
                (prof.equipment ?? []) as any,
                [],
                [],
                (prof as any).avoidAxialLoad ?? false,
                (prof.favoriteExercises ?? []) as any,
                (prof.excludedExercises ?? []) as any,
              );
              const targetSession = w0.sessions[targetIdx];
              if (!targetSession || (targetSession.blocks?.length ?? 0) >= MAX_BLOCKS_PER_DAY) {
                showToast('⚠ В дне уже максимум упражнений (10) — программа не сохранится', 'warning');
                return;
              }
              const w = (prof.workMax ?? ({} as any))[muscle] ?? 40;
              const sets = makeSetsFromTemplate(muscleAwareSets(muscle, program.meta.level) as any, w);
              const nb: any = {
                id: newId('blk'),
                type: 'accessory' as const,
                exerciseName: exs[0]?.name ?? '',
                muscle,
                role: 'accessory' as const,
                sets: sets.length ? sets : [{ reps: 10, rir: 2, weight: w, restSec: 90 }],
              };
              const updated: any = {
                ...program,
                bb: {
                  ...program.bb!,
                  weeks: (program.bb!.weeks as any).map((wk: any, wi: number) =>
                    wi === 0
                      ? {
                          ...wk,
                          sessions: wk.sessions.map((s: any, si: number) =>
                            si === targetIdx ? { ...s, blocks: [...s.blocks, nb] } : s,
                          ),
                        }
                      : wk,
                  ),
                },
              };
              onChangeWithUndo(updated);
              showToast(
                '➕ ' + (GROUP_RU[muscle] ?? muscle) + ` → день ${targetIdx + 1} · ` + (exs[0]?.name ?? 'упражнение'),
              );
            };
            const removeFor = (muscle: string) => {
              if (!program.bb?.weeks[0]?.sessions?.length) return;
              const w0 = program.bb.weeks[0] as any;
              let targetIdx = -1;
              let maxSets = 0;
              for (let i = 0; i < w0.sessions.length; i++) {
                const cnt = (w0.sessions[i].blocks as any[])
                  .filter((b: any) => b.muscle === muscle)
                  .reduce((s: number, b: any) => s + (b.sets?.length || 0), 0);
                if (cnt > maxSets) {
                  maxSets = cnt;
                  targetIdx = i;
                }
              }
              if (targetIdx < 0 || maxSets === 0) return;
              const s0 = w0.sessions[targetIdx];
              const idx = [...s0.blocks]
                .map((b: any, i: number) => ({ b, i }))
                .filter((x: any) => x.b.muscle === muscle)
                .pop()?.i;
              if (idx == null) return;
              const blk = s0.blocks[idx];
              let newBlocks;
              if (blk.sets.length > 1)
                newBlocks = s0.blocks.map((b: any, i: number) => (i === idx ? { ...b, sets: b.sets.slice(0, -1) } : b));
              else newBlocks = s0.blocks.filter((_: any, i: number) => i !== idx);
              const updated: any = {
                ...program,
                bb: {
                  ...program.bb!,
                  weeks: program.bb!.weeks.map((wk: any, wi: number) =>
                    wi === 0
                      ? {
                          ...wk,
                          sessions: wk.sessions.map((s: any, si: number) =>
                            si === targetIdx ? { ...s, blocks: newBlocks } : s,
                          ),
                        }
                      : wk,
                  ),
                },
              };
              onChangeWithUndo(updated);
              showToast('➖ ' + (GROUP_RU[muscle] ?? muscle) + ` → день ${targetIdx + 1} · −1 сет`);
            };
            return (
              <div
                className="editor-volfix"
                style={{
                  ...CARD,
                  padding: 10,
                  borderLeft: `3px solid ${overs.length ? '#ef4444' : '#3b82f6'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: overs.length ? '#ef4444' : '#3b82f6' }}>
                  {overs.length ? '⚠ Быстрый фикс объёма' : '⬇ Быстрый фикс объёма'} — 1 клик
                </div>
                {lows.length > 0 && (
                  <>
                    <div style={{ fontSize: 10, color: DIM }}>Недобор до MEV:</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {lows.map((l) => (
                        <button
                          key={l.muscle}
                          onClick={() => addFor(l.muscle)}
                          style={{
                            ...BTN_GHOST,
                            padding: '6px 10px',
                            fontSize: 11,
                            minHeight: 44,
                            borderColor: 'rgba(59,130,246,0.3)',
                            color: '#60a5fa',
                          }}
                        >
                          + {GROUP_RU[l.muscle] ?? l.muscle} ({l.avgSets}/{l.mev})
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {overs.length > 0 && (
                  <>
                    <div style={{ fontSize: 10, color: DIM, marginTop: lows.length ? 4 : 0 }}>Перегруз &gt; MRV:</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {overs.map((o) => (
                        <button
                          key={o.muscle}
                          onClick={() => removeFor(o.muscle)}
                          style={{
                            ...BTN_GHOST,
                            padding: '6px 10px',
                            fontSize: 11,
                            minHeight: 44,
                            borderColor: 'rgba(239,68,68,0.3)',
                            color: 'var(--danger, #ef4444)',
                          }}
                        >
                          − {GROUP_RU[o.muscle] ?? o.muscle} ({o.peakSets}/{o.mrv})
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div style={{ fontSize: 10, color: DIM, fontStyle: 'italic' }}>
                  Оценка: {q.score}/100 {q.grade} · стандарт — без тренеров
                </div>
              </div>
            );
          })()}
          {/* Подсказка несовпадения meta.daysPerWeek vs неделя */}
          {(() => {
            const actual = program.bb?.weeks[0]?.sessions.length ?? 0;
            const expected = program.meta.daysPerWeek;
            if (!actual || actual === expected) return null;
            return (
              <div
                style={{
                  ...CARD,
                  padding: 10,
                  borderLeft: '3px solid #f59e0b',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)' }}>
                  ⚠ Дней {expected} ↔ в неделе {actual}
                </span>
                <span style={{ fontSize: 10, color: DIM, flex: '1 1 200px' }}>
                  Нажмите чтобы выровнять недели под настройку (лишние дни с контентом спросят подтверждение)
                </span>
                <button
                  className="editor-inline-cta"
                  style={{ ...BTN, padding: '6px 12px', fontSize: 11, minHeight: 44 }}
                  onClick={async () => {
                    const w = program.bb!.weeks;
                    const willDelete =
                      expected < actual &&
                      w.some((week) =>
                        week.sessions
                          .slice(expected)
                          .some((s) => (s.blocks ?? []).some((b) => b.exerciseName && b.exerciseName.trim())),
                      );
                    if (willDelete) {
                      const ok = await confirm({
                        title: `Выровнять до ${expected}д/нед?`,
                        message: `Лишние дни с упражнениями будут удалены во всех неделях.`,
                        confirmLabel: 'Выровнять',
                        danger: true,
                      });
                      if (!ok) return;
                    }
                    const updated = w.map((week) => ({
                      ...week,
                      sessions: resizeTrainingSessionsTail(
                        week.sessions,
                        expected,
                        week.deload || week.phase === 'deload',
                      ),
                    }));
                    update({ bb: { ...program.bb!, weeks: updated as any } });
                    showToast('✓ Выровнено: ' + expected + 'д/нед');
                  }}
                >
                  ↔ Выровнять
                </button>
              </div>
            );
          })()}
          <QualityChecklistCard
            program={program}
            onChange={onChange as any}
            showToast={showToast}
            tprofile={tprofile}
            labMrv={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
        </>
      )}
      {estep === 'weeks' && (dir === 'bb' || dir === 'arm' || dir === 'combat' || dir === 'hybrid') && (
        <WeeklyProgressionCard program={program} />
      )}
      {estep === 'weeks' && dir === 'pl' && program.pl && (
        <>
          <QualityScorePanel
            program={program}
            level={program.meta.level}
            tprofile={tprofile}
            labMrvMult={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
          <QualityChecklistCard
            program={program}
            onChange={onChange as any}
            showToast={showToast}
            tprofile={tprofile}
            labMrv={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
        </>
      )}
      {estep === 'weeks' && dir === 'hybrid' && program.hybrid && (
        <>
          <QualityScorePanel
            program={program}
            level={program.meta.level}
            tprofile={tprofile}
            labMrvMult={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
          <MevCalibrationCard
            level={program.meta.level}
            refreshKey={mevCalVersion}
            onChanged={() => setMevCalVersion((v) => v + 1)}
          />
          <QualityChecklistCard
            program={program}
            onChange={onChange as any}
            showToast={showToast}
            tprofile={tprofile}
            labMrv={labAdjust.mrvMultiplier}
            quality={qualityUi}
          />
        </>
      )}
      {estep === 'weeks' && (dir === 'bb' || dir === 'hybrid') && (
        <>
          <MevWeeklyProtocolCard
            key={`mev-weekly-${program.meta.id}`}
            level={program.meta.level}
            refreshKey={mevCalVersion}
            onChanged={() => setMevCalVersion((v) => v + 1)}
          />
          <PrepCycleCard
            key={`prep-${program.meta.id}`}
            program={program}
            onChange={(next) => {
              lastEditKindRef.current = null;
              onChangeWithUndo(syncProgramMetaWithBody(next));
            }}
            showToast={showToast}
          />
          <ManualBbProToolsCard
            key={`pro-tools-${program.meta.id}`}
            program={program}
            onChange={(next) => {
              lastEditKindRef.current = null;
              onChangeWithUndo(syncProgramMetaWithBody(next));
            }}
            showToast={showToast}
          />
        </>
      )}

      {/* 🧭 Конструктивный помощник — следующий шаг (1 клик до качества) */}
      {estep === 'weeks' && (
        <div
          style={{
            ...CARD,
            padding: 12,
            borderLeft: '3px solid #00e68a',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 850, color: 'var(--accent, #00e68a)' }}>🧭 Что дальше?</span>
            <span
              style={{
                fontSize: 10,
                color: DIM,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                borderRadius: 20,
                padding: '2px 7px',
              }}
            >
              1 клик до качества
            </span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: DIM }}>
              {(editorGuide ?? buildEditorGuide(program)).weeks} нед ·{' '}
              {(editorGuide ?? buildEditorGuide(program)).sessionsPerWeek} дн
            </span>
          </div>
          {(() => {
            const titleOk = !!(program.meta.title && program.meta.title.trim().length >= 3);
            const g = editorGuide ?? buildEditorGuide(program);
            const guideWeeks = program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks ?? [];
            const hasWeeks = g.hasWeeks;
            const hasEmptySession = g.hasEmptySession;
            const daysMismatch = g.daysMismatch;
            const q: any = dir === 'bb' ? qualityUi : null;
            const lows = q?.perMuscle?.filter((m: any) => m.status === 'low') ?? [];
            const overs = q?.perMuscle?.filter((m: any) => m.status === 'over') ?? [];
            const hasDeload = g.hasDeload;
            const needDeload = g.needDeload;
            let step: {
              icon: string;
              title: string;
              desc: string;
              btn: string;
              action: () => void;
              color: string;
            } | null = null;
            if (!titleOk)
              step = {
                icon: '✏️',
                title: 'Добавьте название',
                desc: 'Без названия Итог не будет качественным — 3+ символов.',
                color: 'var(--danger, #ef4444)',
                btn: 'К параметрам →',
                action: () => {
                  setEstep('params');
                  scrollEditorTop();
                },
              };
            else if (!hasWeeks)
              step = {
                icon: '🗓',
                title: 'Создайте недели',
                desc: 'Добавьте недели и дни — каркас программы.',
                color: '#3b82f6',
                btn: 'К параметрам →',
                action: () => {
                  setEstep('params');
                  scrollEditorTop();
                },
              };
            else if (hasEmptySession)
              step = {
                icon: '⚡',
                title: 'Заполните пустые тренировки',
                desc: 'Есть дни без упражнений — 1 клик по «Заполнить пустые» добавит базу под ваш зал.',
                color: 'var(--warning, #f59e0b)',
                btn: 'К упражнениям ↓',
                action: () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }),
              };
            else if (daysMismatch)
              step = {
                icon: '⚖️',
                title: 'Выровняйте дни',
                desc: `meta ${program.meta.daysPerWeek}д ↔ в неделе ${guideWeeks[0]?.sessions.length}д — нажмите Выровнять.`,
                color: 'var(--warning, #f59e0b)',
                btn: 'Выровнять',
                action: () => {
                  try {
                    const ndays = program.meta.daysPerWeek;
                    if (dir === 'arm' && program.arm) {
                      update({
                        arm: {
                          ...program.arm,
                          weeks: program.arm.weeks.map((w) => ({ ...w, sessions: w.sessions.slice(0, ndays) })),
                        },
                      });
                    } else if (dir === 'combat' && program.combat) {
                      update({
                        combat: {
                          ...program.combat,
                          weeks: program.combat.weeks.map((w) => ({ ...w, sessions: w.sessions.slice(0, ndays) })),
                        },
                      });
                    } else if (program.bb) {
                      update({
                        bb: {
                          ...program.bb,
                          weeks: program.bb.weeks.map((w) => ({ ...w, sessions: w.sessions.slice(0, ndays) })),
                        },
                      });
                    }
                    showToast('⚖️ Дни выровнены');
                  } catch {}
                },
              };
            else if (lows.length > 0)
              step = {
                icon: '⬇️',
                title: `Недобор: ${lows
                  .slice(0, 2)
                  .map((l: any) => GROUP_RU[l.muscle] ?? l.muscle)
                  .join(', ')}`,
                desc: `MEV не достигнут — добавим 1 сет для ${GROUP_RU[lows[0].muscle] ?? lows[0].muscle}. Score ${q?.score ?? '—'}/100.`,
                color: '#3b82f6',
                btn: '+ Добавить сет',
                action: () => {
                  try {
                    const mus = lows[0].muscle;
                    const prof = (() => {
                      try {
                        return loadTrainingProfile();
                      } catch {
                        return {} as any;
                      }
                    })();
                    const exs = suggestExercisesForGroup(
                      mus,
                      program.meta.level,
                      1,
                      prof.equipment ?? [],
                      prof.weakPoints ?? [],
                      [],
                      false,
                      prof.favoriteExercises ?? [],
                      prof.excludedExercises ?? [],
                    );
                    const ex = exs[0];
                    const widx = 0;
                    const sidx = 0;
                    const weeks = program.bb!.weeks.map((w, wi) =>
                      wi !== widx
                        ? w
                        : {
                            ...w,
                            sessions: w.sessions.map((s, si) =>
                              si !== sidx
                                ? s
                                : {
                                    ...s,
                                    blocks: [
                                      ...s.blocks,
                                      {
                                        id: newId('blk'),
                                        exerciseName: ex?.name ?? mus,
                                        muscle: mus,
                                        type: (ex?.type === 'compound' ? 'compound' : 'accessory') as any,
                                        role: (ex?.type === 'compound' ? 'primary' : 'accessory') as any,
                                        sets: [{ reps: 10, rir: 2, weight: 40 }],
                                      },
                                    ],
                                  },
                            ),
                          },
                    );
                    update({ bb: { ...program.bb!, weeks } });
                    showToast('⬇️ + сет для ' + (GROUP_RU[mus] ?? mus));
                  } catch {}
                },
              };
            else if (overs.length > 0)
              step = {
                icon: '⚠️',
                title: `Перегруз: ${overs
                  .slice(0, 2)
                  .map((o: any) => GROUP_RU[o.muscle] ?? o.muscle)
                  .join(', ')}`,
                desc: `> MRV — снимем 1 сет у ${GROUP_RU[overs[0].muscle] ?? overs[0].muscle}.`,
                color: 'var(--danger, #ef4444)',
                btn: 'Снять сет',
                action: () => {
                  try {
                    const mus = overs[0].muscle;
                    const weeks = program.bb!.weeks.map((w) => ({
                      ...w,
                      sessions: w.sessions.map((s) => ({
                        ...s,
                        blocks: s.blocks
                          .map((b) =>
                            b.muscle === mus ? { ...b, sets: b.sets.slice(0, Math.max(1, b.sets.length - 1)) } : b,
                          )
                          .filter((b) => b.sets.length > 0),
                      })),
                    }));
                    update({ bb: { ...program.bb!, weeks } });
                    showToast('⚠️ − сет для ' + (GROUP_RU[mus] ?? mus));
                  } catch {}
                },
              };
            else if (needDeload)
              step = {
                icon: '🔄',
                title: 'Добавьте делод',
                desc: `${g.totalWeeks} нед без делода — каждая 4-я нед −30% объёма.`,
                color: 'var(--warning, #f59e0b)',
                btn: 'К неделям',
                action: () => {},
              };
            else
              step = {
                icon: '✅',
                title: 'Готово к Итогу',
                desc: `Score ${q?.score ?? '—'}/100 ${q?.grade ?? ''} · можно сохранять.`,
                color: '#22c55e',
                btn: 'Далее: Итог →',
                action: () => {
                  flushValidation();
                  onNext?.();
                },
              };
            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: step.color + '12',
                  border: `1px solid ${step.color}30`,
                }}
              >
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: step.color + '18',
                    border: `1px solid ${step.color}35`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {step.icon}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: step.color }}>{step.title}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.4 }}>
                    {step.desc}
                  </div>
                </div>
                <button
                  onClick={step.action}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: step.color,
                    color: step.color === '#ef4444' ? '#fff' : step.color === '#22c55e' ? '#06281c' : '#fff',
                    border: `1px solid ${step.color}`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {step.btn}
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* P3.2 — Bulk-apply методик ко всем блокам (инструмент тренера, шаг «🗓 Недели») */}
      {/* P2-3: extracted to BulkApplyCard with week-range selector */}
      {estep === 'weeks' && isPro && dir === 'bb' && program.bb && program.bb.weeks.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              🛠 Методики для всей программы
            </span>
            <span style={{ fontSize: 10, color: DIM }}>Интенсивные техники и схемы объёма — на диапазон недель</span>
          </div>
          <BulkApplyCard
            program={program}
            onChange={(next) => {
              // Массовая операция не должна склеиваться с соседней скалярной правкой
              // в один undo-шаг (коалесцирование 500 мс в onChangeWithUndo).
              lastEditKindRef.current = null;
              onChangeWithUndo(next);
            }}
            showToast={showToast}
          />
        </>
      )}
      {/* 📚 Похожие из библиотеки — умный скор: цель×3 + уровень×2 + дни×1 + оборудование×1 + слабые×1 */}
      {estep === 'weeks' &&
        dir === 'bb' &&
        (() => {
          try {
            const all = getAllPrograms();
            const prof = (() => {
              try {
                return loadTrainingProfile();
              } catch {
                return {} as any;
              }
            })();
            const scored = all
              .map((p) => {
                let score = 0;
                const tags: string[] = [];
                if (p.goal === program.meta.goal) {
                  score += 3;
                  tags.push('цель ✓');
                } else tags.push('цель · ' + p.goal);
                if (p.level === program.meta.level) {
                  score += 2;
                  tags.push('уровень ✓');
                }
                if (p.daysPerWeek === program.meta.daysPerWeek) {
                  score += 2;
                  tags.push(p.daysPerWeek + 'д ✓');
                } else tags.push(p.daysPerWeek + 'д');
                // оборудование: если программа требует оборудование которого нет — штраф
                const equipNeed = (p as any).equipmentNeeded ?? [];
                const hasEquip =
                  equipNeed.length === 0 || (prof.equipment ?? []).some((e: string) => equipNeed.includes(e));
                if (hasEquip && equipNeed.length > 0) {
                  score += 1;
                  tags.push('зал ✓');
                }
                // слабые: программа бьёт по слабой группе?
                const weakHit = (prof.weakPoints ?? []).some(
                  (w: string) =>
                    (p as any).name?.toLowerCase().includes(w) || (p as any).focus?.toLowerCase().includes(w),
                );
                if (weakHit) {
                  score += 1;
                  tags.push('слабая ✓');
                }
                return { p, score, tags };
              })
              .sort((a, b) => b.score - a.score)
              .slice(0, 3);
            if (scored.length === 0) return null;
            return (
              <div
                style={{
                  ...CARD,
                  padding: 10,
                  borderLeft: '3px solid #a78bfa',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                    📚 Похожие из библиотеки
                  </span>
                  <span style={{ fontSize: 10, color: DIM }}>умный подбор под цель·уровень·дни·зал — 1 клик</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 6 }}>
                  {scored.map(({ p: pr, score, tags }) => (
                    <button
                      key={String(pr.id ?? pr.name)}
                      onClick={() => {
                        void (async () => {
                          if (!(await confirmReplaceIfDirty())) return;
                          replaceProgram(cloneFromLibrary(pr as any), '📥 ' + pr.name + ' — клонировано');
                        })();
                      }}
                      style={{
                        ...CARD_BTN,
                        minHeight: 72,
                        borderColor: score >= 5 ? 'rgba(167,139,250,0.30)' : 'rgba(167,139,250,0.16)',
                        background: score >= 5 ? 'rgba(167,139,250,0.10)' : 'rgba(167,139,250,0.05)',
                        position: 'relative',
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          fontSize: 9,
                          fontWeight: 800,
                          color: score >= 5 ? '#fff' : '#a78bfa',
                          background: score >= 5 ? '#a78bfa' : 'rgba(167,139,250,0.14)',
                          borderRadius: 6,
                          padding: '1px 5px',
                        }}
                      >
                        {score >= 5 ? '★' : ''} {score}/7
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: 'var(--accent-purple, #a78bfa)',
                          paddingRight: 36,
                        }}
                      >
                        {pr.name}
                      </span>
                      <span style={{ fontSize: 10, color: DIM }}>
                        {pr.author} · {pr.goal} · {pr.daysPerWeek}д
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          color: 'rgba(167,139,250,0.70)',
                          display: 'flex',
                          gap: 4,
                          flexWrap: 'wrap',
                        }}
                      >
                        {tags.map((t) => (
                          <span
                            key={t}
                            style={{
                              background: t.includes('✓') ? 'rgba(167,139,250,0.14)' : 'rgba(255,255,255,0.04)',
                              border: `1px solid ${t.includes('✓') ? 'rgba(167,139,250,0.22)' : 'rgba(255,255,255,0.06)'}`,
                              borderRadius: 6,
                              padding: '1px 4px',
                              color: t.includes('✓') ? '#a78bfa' : DIM,
                            }}
                          >
                            {t}
                          </span>
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          } catch {
            return null;
          }
        })()}

      {/* 💡 Интеллектуальные подсказки — свернуты по умолчанию, не перегружают, но 1 клик — 6 правил */}
      {estep === 'weeks' && (
        <div
          style={{
            ...CARD,
            padding: 0,
            overflow: 'hidden',
            borderLeft: `3px solid ${showHints ? '#00e68a' : 'rgba(255,255,255,0.06)'}`,
          }}
        >
          <button
            onClick={() => setShowHints((v) => !v)}
            aria-expanded={showHints}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              background: showHints ? 'rgba(0,230,138,0.07)' : 'transparent',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13 }}>{showHints ? '▼' : '▶'}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: showHints ? '#00e68a' : '#fff' }}>
                🧠 Подсказки тренера
              </span>
              <span style={{ fontSize: 10, color: DIM, fontWeight: 400, display: showHints ? 'none' : 'inline' }}>
                6 правил без калькулятора · нажмите чтобы развернуть
              </span>
              <span style={{ fontSize: 10, color: DIM, fontWeight: 400, display: showHints ? 'inline' : 'none' }}>
                MEV/MRV · суперсеты · DUP · делод · специализация · TUT
              </span>
            </span>
            <span
              style={{
                fontSize: 10,
                color: showHints ? '#00e68a' : DIM,
                border: `1px solid ${showHints ? 'rgba(0,230,138,0.28)' : 'rgba(255,255,255,0.08)'}`,
                borderRadius: 20,
                padding: '2px 8px',
              }}
            >
              {showHints ? 'Скрыть' : 'Показать'}
            </span>
          </button>
          {showHints && (
            <div
              style={{
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                borderTop: '1px solid rgba(255,255,255,0.06)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
                <MethodHint
                  icon="📊"
                  title="Объём по MEV/MRV"
                  text="10-20 сетов/нед на мышцу. Недобор — фидер 2 сета в другой день. Перегруз (>MRV) — снимите 1 сет."
                  color="#22c55e"
                />
                <MethodHint
                  icon="🔥"
                  title="Суперсеты"
                  text="Антагонисты (грудь↔спина) без отдыха — экономят 20 мин, но -5% силы. Для пампа — да."
                  color="#a78bfa"
                />
                <MethodHint
                  icon="📈"
                  title="DUP без калькулятора"
                  text="3 дн/нед: тяж 5×5, сред 3×10, лёг 3×15 — разный стимул без расчётов."
                  color="#3b82f6"
                />
                <MethodHint
                  icon="🔄"
                  title="Делод и ACWR"
                  text="Каждая 4-я нед — −30%. Если RIR упал на 2 за 7 дн — следующая deload."
                  color="#f59e0b"
                />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <MethodHint
                  icon="🎯"
                  title="Специализация"
                  text="Отстающую — 1.3× 6 нед за счёт других. Затем баланс."
                  color="#ec4899"
                />
                <MethodHint
                  icon="⏱"
                  title="Темп и TUT"
                  text="3-1-1-0 масса (5с), 2-1-1-0 сила. TUT = повт × сек."
                  color="#06b6d4"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* RIR wave collapsed (Quality live уже показан выше — без дубля панели в дереве) */}
      {estep === 'weeks' &&
        program.meta.weeks >= 4 &&
        ((dir === 'bb' && program.bb) || (dir === 'hybrid' && program.hybrid?.bbWeeks)) && (
          <details style={{ ...CARD, padding: 10 }}>
            <summary style={{ fontSize: 11, fontWeight: 800, color: ACCENT, cursor: 'pointer' }}>
              📉 RIR-волна (ожидаемая vs факт) — свернуто
            </summary>
            <div style={{ marginTop: 8 }}>
              <RirWaveChart program={program} />
            </div>
          </details>
        )}

      {/* Единый конструктор: Pro-аккордеоны внутри «Недели» — прогрессивное раскрытие без перегрузки.
          Раньше это были отдельные шаги analysis/feedback/tools (6 пилюль), теперь — 3 коллапса внутри weeks.
          Сохраняет ручной контроль (ядро — недели→упражнения), анализ/обратная связь/инструменты — по запросу. */}
      {estep === 'weeks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
          {/* Анализ */}
          <div
            className="constructor-surface"
            style={{
              ...CARD,
              padding: 0,
              overflow: 'hidden',
              borderLeft: `3px solid ${proAccAnalysis ? '#22c55e' : 'rgba(255,255,255,0.06)'}`,
            }}
          >
            <button
              className="proacc-head"
              onClick={() => setProAccAnalysis((v) => !v)}
              aria-expanded={proAccAnalysis}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                background: proAccAnalysis ? 'rgba(34,197,94,0.08)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13 }}>{proAccAnalysis ? '▼' : '▶'}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: proAccAnalysis ? '#22c55e' : '#fff' }}>
                  📊 Анализ
                </span>
                <span style={{ fontSize: 10, color: DIM, fontWeight: 400 }}>
                  Score, MRV, объём, периодизация, прогрессия
                </span>
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: proAccAnalysis ? '#22c55e' : DIM,
                  border: `1px solid ${proAccAnalysis ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.08)'}`,
                  borderRadius: 20,
                  padding: '2px 8px',
                }}
              >
                {proAccAnalysis ? 'Скрыть' : 'Развернуть'}
              </span>
            </button>
            {proAccAnalysis && (
              <div
                style={{
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                {dir === 'bb' && program.bb && (
                  <BbContextPanel program={program} level={program.meta.level} calVersion={mevCalVersion} />
                )}
                {dir === 'bb' && program.bb && (
                  <MesoHeatmap program={program} dir={dir} onToast={showToast} calVersion={mevCalVersion} />
                )}
                {labAdjust.mrvMultiplier < 1 &&
                  (() => {
                    const feeders = suggestFeeders(
                      (tprofile.weakPoints ?? []) as string[],
                      (tprofile.equipment ?? []) as string[],
                    );
                    return (
                      <div style={{ ...panelStyle('#f59e0b'), padding: 10 }}>
                        <div
                          style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}
                        >
                          🧪 Лабораторная коррекция плана (MRV ×{labAdjust.mrvMultiplier.toFixed(2)})
                        </div>
                        {labAdjust.intensityNote && (
                          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                            {labAdjust.intensityNote}
                          </div>
                        )}
                        {labAdjust.warnings.length > 0 && (
                          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                            {labAdjust.warnings.map((w, i) => (
                              <div key={i}>• {w}</div>
                            ))}
                          </div>
                        )}
                        {labAdjust.deloadRecommended && (
                          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--danger, #ef4444)', marginTop: 4 }}>
                            ⚠ Рекомендуется разгрузочная неделя
                          </div>
                        )}
                        {feeders.length > 0 && (
                          <div
                            style={{
                              fontSize: 10,
                              color: 'var(--accent-purple, #a78bfa)',
                              marginTop: 6,
                              borderTop: '1px solid rgba(255,255,255,0.06)',
                              paddingTop: 6,
                            }}
                          >
                            🔥 Фидер-сеты для слабых групп:{' '}
                            {feeders.map((f) => `${f.exercise} ${f.sets}×${f.reps}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                <ProPanelsGroup
                  sections={[
                    {
                      id: 'plan-analysis',
                      title: '📊 Анализ плана',
                      hint: 'Score, MRV, объём, периодизация, прогрессия',
                      color: '#22c55e',
                      content: (
                        <>
                          <ProgramStrengthScore program={program} dir={dir} />
                          <PlanDiagnosticsPanel
                            program={program}
                            dir={dir}
                            onChange={onChange}
                            showToast={showToast}
                            labMrvMult={labAdjust.mrvMultiplier}
                          />
                          <InteractiveVolumePanel
                            program={program}
                            dir={dir}
                            onChange={onChange}
                            showToast={showToast}
                            labMrvMult={labAdjust.mrvMultiplier}
                          />
                          <ProgressionCoach
                            program={program}
                            dir={dir}
                            onChange={onChange}
                            showToast={showToast}
                            labMrvMult={labAdjust.mrvMultiplier}
                            onCourse={tprofile.onCourse ?? false}
                            courseIntensity={tprofile.courseIntensity ?? 'moderate'}
                          />
                          <TonnageEstimatePanel program={program} dir={dir} />
                        </>
                      ),
                    },
                  ]}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>
                  <RirWaveChart program={program} />
                  {dir === 'bb' && program.bb && program.bb.weeks.length > 0 && (
                    <ProgramTimeline
                      program={program}
                      selectedWeek={execWeek - 1}
                      onSelectWeek={(wi) => setExecWeek(wi + 1)}
                    />
                  )}
                  <QualityScorePanel
                    program={program}
                    level={program.meta.level}
                    tprofile={tprofile}
                    labMrvMult={labAdjust.mrvMultiplier}
                    quality={qualityUi}
                  />
                </div>
              </div>
            )}
          </div>
          {/* Обратная связь */}
          <div
            className="constructor-surface"
            style={{
              ...CARD,
              padding: 0,
              overflow: 'hidden',
              borderLeft: `3px solid ${proAccFeedback ? '#3b82f6' : 'rgba(255,255,255,0.06)'}`,
            }}
          >
            <button
              className="proacc-head"
              onClick={() => setProAccFeedback((v) => !v)}
              aria-expanded={proAccFeedback}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                background: proAccFeedback ? 'rgba(59,130,246,0.08)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13 }}>{proAccFeedback ? '▼' : '▶'}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: proAccFeedback ? '#3b82f6' : '#fff' }}>
                  🔄 Обратная связь
                </span>
                <span style={{ fontSize: 10, color: DIM, fontWeight: 400 }}>
                  ACWR, RIR-bias, готовность, чек-ин, what-if
                </span>
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: proAccFeedback ? '#3b82f6' : DIM,
                  border: `1px solid ${proAccFeedback ? 'rgba(59,130,246,0.3)' : 'rgba(255,255,255,0.08)'}`,
                  borderRadius: 20,
                  padding: '2px 8px',
                }}
              >
                {proAccFeedback ? 'Скрыть' : 'Развернуть'}
              </span>
            </button>
            {proAccFeedback && (
              <div
                style={{
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <ProPanelsGroup
                  sections={[
                    {
                      id: 'feedback',
                      title: '🔄 Обратная связь (sRPE / RIR / чек-ин)',
                      hint: 'ACWR, RIR-bias, готовность, чек-ин, what-if',
                      color: '#3b82f6',
                      content: (
                        <>
                          <LoadGuardPanel program={program} dir={dir} />
                          <RIRCalibrationPanel program={program} dir={dir} onChange={onChange} showToast={showToast} />
                          <RealMRVPanel program={program} dir={dir} labMrvMult={labAdjust.mrvMultiplier} />
                          <CheckinGuardPanel program={program} dir={dir} />
                          <StrengthDiaryPanel program={program} dir={dir} />
                          <button
                            className="propanels-more"
                            onClick={() => setShowFeedbackAdv((v) => !v)}
                            style={{
                              ...BTN_GHOST,
                              width: '100%',
                              minHeight: 36,
                              fontSize: 11,
                              borderColor: showFeedbackAdv ? 'rgba(0,230,138,0.35)' : 'rgba(255,255,255,0.10)',
                              color: showFeedbackAdv ? '#00e68a' : DIM,
                            }}
                          >
                            {showFeedbackAdv ? '▲ Скрыть прогноз' : '▼ Дополнительно: прогноз готовности / what-if'}
                          </button>
                          {showFeedbackAdv && (
                            <>
                              <ReadinessForecastPanel program={program} dir={dir} />
                              <WhatIfGuardPanel program={program} dir={dir} />
                            </>
                          )}
                        </>
                      ),
                    },
                  ]}
                />
              </div>
            )}
          </div>
          {/* Инструменты */}
          <div
            className="constructor-surface"
            style={{
              ...CARD,
              padding: 0,
              overflow: 'hidden',
              borderLeft: `3px solid ${proAccTools ? '#a78bfa' : 'rgba(255,255,255,0.06)'}`,
            }}
          >
            <button
              className="proacc-head"
              onClick={() => setProAccTools((v) => !v)}
              aria-expanded={proAccTools}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                background: proAccTools ? 'rgba(167,139,250,0.08)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13 }}>{proAccTools ? '▼' : '▶'}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: proAccTools ? '#a78bfa' : '#fff' }}>
                  🔧 Инструменты
                </span>
                <span style={{ fontSize: 10, color: DIM, fontWeight: 400 }}>
                  Сплит, замены, ПЛ-диагностика, ревизии
                </span>
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: proAccTools ? '#a78bfa' : DIM,
                  border: `1px solid ${proAccTools ? 'rgba(167,139,250,0.3)' : 'rgba(255,255,255,0.08)'}`,
                  borderRadius: 20,
                  padding: '2px 8px',
                }}
              >
                {proAccTools ? 'Скрыть' : 'Развернуть'}
              </span>
            </button>
            {proAccTools && (
              <div
                style={{
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                {dir === 'pl' && (
                  <div style={{ ...panelStyle('#a78bfa'), padding: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#c4b5fd', marginBottom: 3 }}>
                      🏆 ПЛ PRO: диагностика, мёртвые точки и инструменты
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
                      Анализ применяется только как рекомендация и добавление ассистентов. Исходные упражнения и
                      процентовки ПЛ-цикла не изменяются.
                    </div>
                    <PlannerToolsPanel mode="pl" />
                    <div style={{ marginTop: 10, borderTop: '1px solid rgba(167,139,250,0.2)', paddingTop: 8 }}>
                      <PlDeadpointsBarPathCard />
                    </div>
                  </div>
                )}
                <ProPanelsGroup
                  sections={[
                    {
                      id: 'technique',
                      title: '🦴 Техника и биомеханика',
                      hint: 'Срывы, bar-path, блины, инфо об упражнениях',
                      color: '#06b6d4',
                      content: (
                        <>
                          <PlateAutoPanel program={program} dir={dir} />
                          <ExerciseInfoPanel program={program} dir={dir} />
                          <button
                            className="propanels-more"
                            onClick={() => setShowToolsAdv((v) => !v)}
                            style={{
                              ...BTN_GHOST,
                              width: '100%',
                              minHeight: 36,
                              fontSize: 11,
                              borderColor: showToolsAdv ? 'rgba(6,182,212,0.35)' : 'rgba(255,255,255,0.10)',
                              color: showToolsAdv ? '#06b6d4' : DIM,
                            }}
                          >
                            {showToolsAdv ? '▲ Скрыть биомеханику' : '▼ Биомеханика: срывы / bar-path'}
                          </button>
                          {showToolsAdv && (
                            <>
                              <StickingPointPanel
                                program={program}
                                dir={dir}
                                onChange={onChange}
                                showToast={showToast}
                              />
                              <BiomechanicsPanel program={program} dir={dir} />
                            </>
                          )}
                        </>
                      ),
                    },
                    {
                      id: 'tools',
                      title: '🔧 Инструменты тренера',
                      hint: 'Подбор сплита, замены упражнений, история ревизий',
                      color: 'var(--accent-purple, #a78bfa)',
                      content: (
                        <>
                          <SplitConsultant
                            program={program}
                            dir={dir}
                            onChange={onChange}
                            showToast={showToast}
                            labMrvMult={labAdjust.mrvMultiplier}
                          />
                          <SubstitutionPanel
                            program={program}
                            dir={dir}
                            onChange={onChange}
                            showToast={showToast}
                            labMrvMult={labAdjust.mrvMultiplier}
                          />
                          <ProgramRevisionsDiff program={program} />
                        </>
                      ),
                    },
                  ]}
                />
                {revisions.length > 0 && (
                  <div style={{ ...CARD, padding: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>📜 История правок</span>
                      <span style={{ fontSize: 10, color: DIM }}>({ruCount(revisions.length, RU_ENTRIES)})</span>
                    </div>
                    <div
                      style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}
                    >
                      {revisions
                        .slice()
                        .reverse()
                        .map((r, i) => {
                          const realIdx = revisions.length - 1 - i;
                          return (
                            <div
                              key={r.ts}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '4px 6px',
                                borderRadius: 6,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 10,
                                  color: DIM_STRONG,
                                  flex: 1,
                                  minWidth: 0,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {r.note}
                              </span>
                              <span style={{ fontSize: 10, color: DIM }}>
                                {new Date(r.ts).toLocaleString('ru-RU', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <button
                                style={{
                                  ...BTN_GHOST,
                                  padding: '2px 6px',
                                  fontSize: 11,
                                  minHeight: 44,
                                  color: 'var(--danger, #ef4444)',
                                  borderColor: 'rgba(239,68,68,0.3)',
                                }}
                                onClick={() => removeRev(realIdx)}
                                title="Удалить запись"
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
                <ProgramHistoryCard program={program} onRestore={onChangeWithUndo} />
                <ProgramStorageCard programs={storagePrograms} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Шаг «🎛 Параметры»: название/цель/уровень/дни/недели + заметки + авто-периодизация (pro) */}
      {estep === 'params' && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>🎛 Основное</span>
            <span style={{ fontSize: 10, color: DIM }}>Название, цель, уровень и формат недели</span>
          </div>
          {/* Meta — с inline-валидацией для качественного итога */}
          <div
            className="constructor-surface editor-meta-card"
            style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <input
                aria-label="Название программы"
                style={IN}
                value={program.meta.title}
                onChange={(e) => updateMeta({ title: e.target.value })}
                placeholder="Название программы (≥3 символов)"
              />
              {!(program.meta.title && program.meta.title.trim().length >= 3) && (
                <span style={{ fontSize: 10, color: 'var(--danger, #ef4444)' }}>
                  ⚠ Укажите название — без него Итог не будет качественным
                </span>
              )}
              {program.meta.title && program.meta.title.trim().length >= 3 && program.meta.title.trim().length < 12 && (
                <span style={{ fontSize: 10, color: 'var(--warning, #f59e0b)' }}>
                  💡 Более описательное название поможет в списке (напр. «Масса 4д × 8 нед»)
                </span>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
              <EditorPopupSelect
                value={program.meta.goal}
                options={goalOptionsFor(dir, program.meta.goal)}
                onChange={(v) => updateMeta({ goal: v })}
                ariaLabel="Цель программы"
                title="Цель программы"
                buttonStyle={{ width: '100%' }}
              />
              <EditorPopupSelect
                value={program.meta.level}
                options={LEVEL_OPTS.map((o) => ({ id: o.id, label: o.label }))}
                onChange={(v) => updateMeta({ level: v })}
                ariaLabel="Уровень подготовки"
                title="Уровень подготовки"
                buttonStyle={{ width: '100%' }}
              />
              <label
                style={{
                  ...SMALL,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  padding: '8px 10px',
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--text-muted, rgba(248,250,252,0.58))',
                    letterSpacing: 0.3,
                    textTransform: 'uppercase',
                  }}
                >
                  Дней / нед
                </span>
                {/* U3: meta.daysPerWeek каскад — при изменении добавляет/удаляет сессии в bb/arm/combat.weeks;
                    при уменьшении с контентом — подтверждение. ПЛ и Hybrid правят дни в неделях. */}
                <input
                  aria-label="Дней тренировок в неделю"
                  type="number"
                  inputMode="numeric"
                  style={{ ...IN, ...(daysPerWeekLocked ? { opacity: 0.55, cursor: 'not-allowed' } : {}) }}
                  value={daysDraft}
                  min={1}
                  max={7}
                  disabled={daysPerWeekLocked}
                  title={
                    dir === 'pl'
                      ? 'Дни ПЛ задаются в редакторе недель — добавьте или уберите день'
                      : dir === 'hybrid'
                        ? 'Дни Hybrid = ПЛ + ББ — правятся в панели Hybrid'
                        : 'Число тренировочных дней в неделю'
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDaysDraft(raw);
                    // Пустая строка (backspace) — не 0/1: не режем недели, ждём ввод.
                    // Валидное число применяется сразу (live), как и раньше.
                    if (raw.trim() === '') return;
                    void commitDaysDraft(raw);
                  }}
                  onBlur={(e) => {
                    const text = e.target.value.trim();
                    const parsed = text === '' ? NaN : Number(text);
                    if (text === '' || !Number.isFinite(parsed)) {
                      setDaysDraft(String(programRef.current.meta.daysPerWeek));
                      return;
                    }
                    // Валидное значение уже отправлено live-коммитом в onChange; blur
                    // только нормализует черновик (без повторного каскада/подтверждения).
                    const v = Math.max(1, Math.min(7, Math.round(parsed)));
                    const current = programRef.current.meta.daysPerWeek;
                    setDaysDraft(String(current === v ? v : current));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
                <span
                  style={{
                    fontSize: 9,
                    color: daysPerWeekLocked
                      ? DIM
                      : program.meta.daysPerWeek < 2 || program.meta.daysPerWeek > 6
                        ? '#f59e0b'
                        : DIM,
                  }}
                >
                  {daysPerWeekLocked
                    ? dir === 'pl'
                      ? 'дни задаются в редакторе недель (ПЛ)'
                      : 'дни = ПЛ + ББ, правятся в панели Hybrid'
                    : program.meta.daysPerWeek < 3
                      ? '💡 3д — минимум для прогрессии'
                      : program.meta.daysPerWeek > 5 &&
                          program.meta.level !== 'advanced' &&
                          program.meta.level !== 'enhanced'
                        ? '⚠ 6д — только для продвинутых'
                        : '✓ ' + program.meta.daysPerWeek + 'д — оптимально'}
                </span>
              </label>
              <label
                style={{
                  ...SMALL,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  padding: '8px 10px',
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--text-muted, rgba(248,250,252,0.58))',
                    letterSpacing: 0.3,
                    textTransform: 'uppercase',
                  }}
                >
                  Недель
                </span>
                {/* U3: «Недель» каскадом приводит тело программы к N неделям для ВСЕХ направлений
                    (кроме PL-ссылки на LMS-цикл, где длину задаёт цикл). */}
                <input
                  aria-label="Количество недель программы"
                  type="number"
                  inputMode="numeric"
                  style={{ ...IN, ...(plCycleLocked ? { opacity: 0.55, cursor: 'not-allowed' } : {}) }}
                  value={weeksDraft}
                  min={1}
                  max={MAX_PROGRAM_WEEKS}
                  disabled={plCycleLocked}
                  title={
                    plCycleLocked
                      ? 'Длину задаёт LMS-цикл — выберите «свой цикл», чтобы менять недели'
                      : 'Число недель программы'
                  }
                  onChange={(e) => setWeeksDraft(e.target.value)}
                  onBlur={(e) => {
                    void commitWeeksDraft(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </label>
            </div>
            {(dir === 'bb' || dir === 'hybrid') && (
              <div
                className="editor-bb-params"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}
              >
                <EditorPopupSelect
                  value={program.meta.splitPattern ?? ''}
                  options={metaSplitOptions}
                  onChange={(v) => updateBBMeta('splitPattern', v)}
                  ariaLabel="Сплит программы"
                  title="Сплит программы"
                  buttonStyle={{ width: '100%' }}
                />
                <EditorPopupSelect
                  value={program.meta.trainingFocus ?? ''}
                  options={BB_META_FOCUS_OPTS}
                  onChange={(v) => updateBBMeta('trainingFocus', v)}
                  ariaLabel="Фокус тренировки"
                  title="Фокус тренировки"
                  buttonStyle={{ width: '100%' }}
                />
                <EditorPopupSelect
                  value={program.meta.loadStrategy ?? ''}
                  options={BB_META_LOAD_OPTS}
                  onChange={(v) => updateBBMeta('loadStrategy', v)}
                  ariaLabel="Стратегия прогрессии"
                  title="Стратегия прогрессии"
                  buttonStyle={{ width: '100%' }}
                />
                <EditorPopupSelect
                  value={program.meta.volumeGoal ?? ''}
                  options={BB_META_VOLUME_OPTS}
                  onChange={(v) => updateBBMeta('volumeGoal', v)}
                  ariaLabel="Цель объёма"
                  title="Цель объёма"
                  buttonStyle={{ width: '100%' }}
                />
                <EditorPopupSelect
                  value={program.meta.intensityTechnique ?? ''}
                  options={BB_META_INTENSITY_OPTS}
                  onChange={(v) => updateBBMeta('intensityTechnique', v)}
                  ariaLabel="Интенсивность"
                  title="Интенсивность"
                  buttonStyle={{ width: '100%' }}
                />
                {dir === 'bb' && (
                  <>
                    <EditorPopupSelect
                      value={isValidFocusGroup(program.meta.focusGroup) ? program.meta.focusGroup : ''}
                      options={FOCUS_GROUP_OPTIONS.map((o) => ({ ...o }))}
                      onChange={(v) => updateBBMeta('focusGroup', v)}
                      ariaLabel="Специализация (мышца)"
                      title="Мышца-фокус специализации (focusGroup)"
                      buttonStyle={{ width: '100%' }}
                    />
                    <EditorPopupSelect
                      value={program.meta.specializationMode ? 'on' : ''}
                      options={SPECIALIZATION_MODE_OPTIONS.map((o) => ({ ...o }))}
                      onChange={(v) => updateBBSpecializationMode(v === 'on')}
                      ariaLabel="Режим специализации"
                      title="Режим специализации: перераспределение объёма на слабые группы профиля"
                      buttonStyle={{ width: '100%' }}
                    />
                  </>
                )}
              </div>
            )}
            {metaSplitReason && (
              <div
                data-split-incompatible=""
                style={{
                  fontSize: 10,
                  color: 'var(--warning, #f59e0b)',
                  lineHeight: 1.45,
                  background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.22)',
                  borderRadius: 8,
                  padding: '6px 8px',
                }}
              >
                ⚠ Сплит «
                {SPLIT_PATTERNS.find((p) => p.id === program.meta.splitPattern)?.name ?? program.meta.splitPattern} » —{' '}
                {metaSplitReason}. Выберите совместимый сплит или «Авто»: авто-сборка его проигнорирует.
              </div>
            )}
          </div>
          {((dir === 'bb' && !!program.bb) || (dir === 'hybrid' && !!program.hybrid)) && (
            <DupOverlayCard program={program} onApply={applyDupToProgram} />
          )}
          <div style={{ fontSize: 10, color: DIM, display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
            <span style={{ color: program.meta.daysPerWeek < 3 || program.meta.daysPerWeek > 6 ? '#f59e0b' : DIM }}>
              {program.meta.daysPerWeek < 3
                ? '💡 3д — минимум'
                : program.meta.daysPerWeek > 5 && program.meta.level !== 'advanced' && program.meta.level !== 'enhanced'
                  ? '⚠ 6д — для продвинутых'
                  : '✓ ' + program.meta.daysPerWeek + 'д/нед — ок'}
            </span>
            <span>·</span>
            <span style={{ color: program.meta.weeks < 3 || program.meta.weeks > 12 ? '#f59e0b' : DIM }}>
              {program.meta.weeks < 4
                ? '💡 4 нед — минимум'
                : program.meta.weeks > 12
                  ? '⚠ ' + program.meta.weeks + ' нед — длинный'
                  : '✓ ' + program.meta.weeks + ' нед — ок'}
            </span>
            {program.meta.weeks >= 6 && !program.bb?.weeks.some((w) => w.deload) && (
              <span style={{ color: 'var(--warning, #f59e0b)' }}>· добавьте делод</span>
            )}
          </div>
          <div
            style={{
              ...CARD,
              padding: 12,
              borderLeft: '3px solid #60a5fa',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 850, color: '#60a5fa' }}>
                💡 Как цель и уровень влияют на цикл
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: DIM,
                  background: 'rgba(96,165,250,0.08)',
                  border: '1px solid rgba(96,165,250,0.14)',
                  borderRadius: 20,
                  padding: '2px 7px',
                }}
              >
                подсказка тренера
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  🎯 Цель: {goalLabelOf(program.meta.goal)}
                </span>
                <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  {(() => {
                    const g = program.meta.goal;
                    if (g === 'pl_endurance' || g === 'endurance')
                      return 'Выносливость: 60-70% ×10-20, RIR 3-4, объём ×1.0, GPP/ОФП';
                    if (g === 'pl_strength' || g === 'powerlifting' || g === 'strength')
                      return 'Сила: 75-90% ×1-6, RIR 0-2, Прилепин';
                    if (g === 'pl_speed') return 'Скорость: 50-75% ×2-5, RIR 4-5, взрыв, цепи/паузы';
                    if (g === 'pl_peaking' || g === 'peaking' || g === 'peak')
                      return 'Пик: 90-105% ×1-3, taper ×0.45, RIR 0-1';
                    if (g === 'pb_endurance') return 'ПБ выносл.: 10-18×0.68 vol1.0 функц.';
                    if (g === 'pb_strength') return 'ПБ сила: 6-10→4-8×0.78-0.92 PHUL тяж+памп';
                    if (g === 'pb_mass') return 'ПБ масса: 8-15×0.75 гибрид ББ+ПЛ';
                    if (g === 'pb_peaking') return 'ПБ пик: 1-3×0.96 taper сила+сушка';
                    if (g === 'hypertrophy' || g === 'mass') return 'Масса: 65-85% 8-15, RIR 2→1, делод 4н';
                    if (g === 'cut') return 'Сушка: объём ×0.60-0.75 на дефиците, RIR 3-4';
                    if (g === 'recomp') return 'Рекомп: умеренный объём, RIR 2-3';
                    if (g === 'maintenance') return 'Поддержание: MEV, RIR 4, делод 6н';
                    if (g === 'strength_mass') return 'Сила+Масса: гибрид объём+интенс';
                    return 'Выберите ближе к задаче';
                  })()}
                </span>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(167,139,250,0.07)',
                  border: '1px solid rgba(167,139,250,0.16)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                  📶 Уровень: {LEVEL_OPTS.find((l) => l.id === program.meta.level)?.label ?? program.meta.level}
                </span>
                <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  {program.meta.level === 'beginner'
                    ? 'MEV ниже, RIR выше, техника приоритет'
                    : program.meta.level === 'intermediate'
                      ? 'Стандарт MEV/MAV, RIR 2'
                      : program.meta.level === 'advanced'
                        ? 'MAV выше, RIR 1–2, специализация'
                        : 'MRV +15–30%, RIR 1, объём выше'}
                </span>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(59,130,246,0.07)',
                  border: '1px solid rgba(59,130,246,0.16)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: '#60a5fa' }}>
                  🗓 Формат: {program.meta.daysPerWeek}д × {program.meta.weeks}н
                </span>
                <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  {program.meta.daysPerWeek < 3
                    ? '3д — минимум для прогрессии'
                    : program.meta.daysPerWeek > 5
                      ? '6д — для продвинутых'
                      : 'Оптимально'}{' '}
                  ·{' '}
                  {program.meta.weeks < 4
                    ? '4н — минимум'
                    : program.meta.weeks > 12
                      ? 'Длинный цикл — делод обязателен'
                      : 'Сбалансировано'}
                  {program.meta.weeks >= 6 && !program.bb?.weeks.some((w) => w.deload) ? ' · добавьте делод' : ''}
                </span>
              </div>
            </div>
          </div>

          {/* F2.5: тренерские заметки (отображаются в PDF) */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>📝 Заметки тренера</span>
            <span style={{ fontSize: 10, color: DIM }}>Видно в PDF и при отправке к выполнению</span>
          </div>
          <ProgramNotes program={program} onChange={onChangeWithUndo} />

          {isPro && (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  📈 Авто-периодизация
                </span>
                <span style={{ fontSize: 10, color: DIM }}>Распределить фазы по неделям в один клик</span>
              </div>
              <AutoPeriodizationPanel
                weeks={program.meta.weeks}
                goal={program.meta.goal}
                level={program.meta.level}
                onApply={(phases) => {
                  if (dir !== 'bb' || !program.bb) return;
                  const weeks = program.bb.weeks.map((w) => {
                    const phase = phases.find((p) => Array.isArray(p.weeks) && p.weeks.includes(w.week));
                    if (!phase) return w;
                    const phaseFlags = withPhaseFlags(w, { phase: phase.phase as any });
                    const wasDeload = w.deload || w.phase === 'deload';
                    let next: UserWeek = { ...w, ...phaseFlags };
                    // Переход в deload применяет протокол ровно один раз (deloadApplied);
                    // снятие фазы deload только снимает флаг, объём не откатываем.
                    if (!wasDeload && phaseFlags.deload === true && !w.deloadApplied) {
                      next = {
                        ...next,
                        deloadApplied: true,
                        sessions: (next.sessions ?? []).map((s) => ({
                          ...s,
                          blocks: applyDeloadProtocol(s.blocks ?? []),
                        })),
                      };
                    }
                    return next;
                  });
                  update({ bb: { ...program.bb!, weeks } });
                  showToast('📈 Периодизация применена: ' + phases.map((p) => p.phase).join(' → '));
                }}
              />
            </>
          )}
          {/* 📚 Шаблоны циклов — используем существующие SPLIT/LMS + периодизацию */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>📚 Шаблоны циклов</span>
            <span style={{ fontSize: 10, color: DIM }}>1 клик — сплит ББ или цикл ПЛ из библиотеки</span>
          </div>
          {!isPro && (
            <div
              style={{
                ...CARD,
                padding: 10,
                borderLeft: '3px solid #a78bfa',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                👤 Профиль для качества
              </span>
              <span style={{ fontSize: 10, color: DIM, flex: '1 1 200px' }}>
                Веса, оборудование и травмы влияют на подбор упражнений — заполните в «Профессиональном» режиме →
                Профиль
              </span>
              <button
                className="editor-inline-cta"
                style={{
                  ...BTN_GHOST,
                  padding: '6px 10px',
                  fontSize: 11,
                  minHeight: 44,
                  borderColor: 'rgba(167,139,250,0.3)',
                  color: 'var(--accent-purple, #a78bfa)',
                }}
                onClick={() => onMode('pro')}
              >
                🎓 В Pro → Профиль
              </button>
            </div>
          )}
          <CycleTemplatesPanel program={program} onChange={onChange as any} showToast={showToast} />
        </>
      )}

      {/* Локальный toast для сообщений внутри редактора (авто-черновик, к выполнению и т.п.) */}
      {ToastNode}

      {/* U4: выход из редактора с несохранёнными правками — 3 явных действия */}
      {exitDialogOpen && (
        <div
          className="train-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeExitDialog();
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(0,0,0,0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            ref={exitDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={exitTitleId}
            aria-describedby={exitSaveFailed ? `${exitMessageId} ${exitErrorId}` : exitMessageId}
            tabIndex={-1}
            className="train-confirm-card"
            style={{
              background: 'var(--surface-1, #12161d)',
              border: '1px solid rgba(245,158,11,0.4)',
              borderRadius: 'var(--ath-radius, 14px)',
              padding: 20,
              maxWidth: 360,
              width: '100%',
              boxShadow: 'var(--ath-shadow-elevated, 0 14px 36px rgba(0,0,0,0.42))',
              outline: 'none',
            }}
          >
            <div
              id={exitTitleId}
              style={{ fontSize: 14, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 8 }}
            >
              ⚠ Несохранённые изменения
            </div>
            <div
              id={exitMessageId}
              style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5, marginBottom: 16 }}
            >
              Есть несохранённые изменения. Сохранить перед выходом или выйти без сохранения?
            </div>
            {exitSaveFailed && (
              <div
                id={exitErrorId}
                role="alert"
                style={{
                  marginBottom: 12,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(239,68,68,0.14)',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fecaca',
                  fontSize: 11,
                  fontWeight: 700,
                  lineHeight: 1.4,
                }}
              >
                ⚠ {saveError || 'Не удалось сохранить программу'}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                onClick={exitWithSave}
                style={{
                  ...BTN,
                  width: '100%',
                  minHeight: 44,
                  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                  color: 'var(--accent-contrast, #06281c)',
                }}
              >
                💾 Сохранить и выйти
              </button>
              <button
                type="button"
                onClick={exitWithoutSave}
                style={{
                  ...BTN_GHOST,
                  width: '100%',
                  minHeight: 44,
                  borderColor: 'rgba(239,68,68,0.55)',
                  color: '#fca5a5',
                }}
              >
                Выйти без сохранения
              </button>
              <button
                ref={exitStayRef}
                type="button"
                onClick={closeExitDialog}
                style={{
                  ...BTN_GHOST,
                  width: '100%',
                  minHeight: 44,
                  borderColor: 'rgba(255,255,255,0.18)',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                Остаться в редакторе
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Library Drawer — BB+PL+Templates+Fav */}
      {editorLibOpen === 'library' && (
        <TrainingModal title="📚 Библиотека — программы, циклы, шаблоны" onClose={() => setEditorLibOpen(null)} wide>
          <ManualLibraryDrawer
            onSelectBB={(pr) => {
              void loadIntoEditor(cloneFromLibrary(pr));
            }}
            onSelectPL={(cycleId) => {
              void loadCycleIntoEditor(cycleId);
            }}
            onAddTemplate={(idx) => {
              try {
                const tmpl = DAY_TEMPLATES[idx];
                if (!tmpl) {
                  setEditorLibOpen(null);
                  return;
                }
                if (program.bb) {
                  const weeks = [...program.bb.weeks];
                  if (weeks.length === 0) weeks.push({ week: 1, phase: 'accumulation', deload: false, sessions: [] });
                  const w0 = weeks[0];
                  if ((w0.sessions ?? []).length >= MAX_SESSIONS_PER_WEEK) {
                    showToast('⚠ В неделе уже 7 тренировочных дней — 8-й не добавить');
                    return;
                  }
                  const newSession = {
                    id: newId('ses'),
                    name: tmpl.name,
                    dayOfWeek: firstFreeTrainingDay(w0.sessions as any),
                    focus: tmpl.focus,
                    blocks: tmpl.blocks.map((b) => ({
                      id: newId('blk'),
                      type: b.type,
                      exerciseName: b.exerciseName,
                      muscle: b.muscle,
                      role: b.type === 'compound' ? 'primary' : 'accessory',
                      sets: b.sets.map((s) => ({ ...s })),
                    })),
                  } as any;
                  weeks[0] = { ...w0, sessions: [...w0.sessions, newSession] };
                  update({ bb: { ...program.bb, weeks } as any });
                  showToast(`📥 Шаблон «${tmpl.label}» добавлен в неделю 1`);
                } else if (program.pl) {
                  showToast(`📥 Шаблон «${tmpl.label}» — для ПЛ используйте «ПЛ Циклы»`);
                } else {
                  showToast(`📥 Шаблон «${tmpl.label}»`);
                }
              } catch {}
              setEditorLibOpen(null);
            }}
            favIds={progFavs}
          />
        </TrainingModal>
      )}
      {/* Библиотека — модальное окно внутри редактора (только bb/pl; methods/macro имеют отдельные модалы) */}
      {editorLibOpen && editorLibOpen !== 'macro' && editorLibOpen !== 'methods' && editorLibOpen !== 'library' && (
        <TrainingModal
          title={`📚 ${editorLibOpen === 'bb' ? 'Библиотека программ' : 'Проф. ПЛ-циклы'}`}
          onClose={() => setEditorLibOpen(null)}
        >
          {editorLibOpen === 'bb' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '60vh', overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setProgFavOnly((v) => !v)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 20,
                    fontSize: 10,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: progFavOnly ? 'var(--accent)' : 'rgba(255,255,255,0.04)',
                    color: progFavOnly ? '#000' : '#fff',
                    border: 'none',
                  }}
                >
                  ⭐ Избранное ({progFavs.length})
                </button>
                <span style={{ fontSize: 10, color: DIM }}>
                  {progFavOnly ? 'Показаны избранные программы' : `${libraryPrograms.length} программ`}
                </span>
              </div>
              {libraryPrograms
                .filter((pr) => !progFavOnly || progFavs.includes(String(pr.id ?? pr.name)))
                .map((pr) => {
                  const favId = String(pr.id ?? pr.name);
                  const isFav = progFavs.includes(favId);
                  return (
                    <div key={favId} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        onClick={() => {
                          void loadIntoEditor(cloneFromLibrary(pr));
                        }}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                          color: DIM_STRONG,
                          cursor: 'pointer',
                          fontSize: 11,
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{pr.name}</div>
                        <div style={{ fontSize: 11, color: DIM }}>
                          {pr.author} · {pr.goal} · {pr.daysPerWeek}д/нед · {pr.durationWeeks}нед
                        </div>
                      </button>
                      <button
                        aria-label={isFav ? `Убрать из избранного ${pr.name}` : `В избранное ${pr.name}`}
                        onClick={() => toggleProgFav(favId)}
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          fontSize: 15,
                          filter: isFav ? 'none' : 'grayscale(1)',
                          opacity: isFav ? 1 : 0.4,
                        }}
                        title={isFav ? 'Убрать из избранного' : 'В избранное'}
                      >
                        ⭐
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
          {editorLibOpen === 'pl' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '60vh', overflow: 'auto' }}>
              {plCycleList.map((c) => (
                <button
                  key={c.meta.id}
                  onClick={() => {
                    void loadCycleIntoEditor(c.meta.id);
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'rgba(167,139,250,0.06)',
                    border: '1px solid rgba(167,139,250,0.18)',
                    color: DIM_STRONG,
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{c.meta.title}</div>
                  <div style={{ fontSize: 10, color: DIM }}>
                    {c.meta.sessionsPerWeek}д/нед · {c.meta.weeks} нед · {c.meta.level} · {c.meta.period}
                  </div>
                </button>
              ))}
            </div>
          )}
        </TrainingModal>
      )}

      {/* P2.11: редактирование constraints (оборудование, травмы, avoidAxialLoad, любимые/исключённые) + progression — pro-only, шаг «👤 Профиль» */}
      {isPro &&
        estep === 'profile' &&
        (dir === 'bb' || dir === 'arm' || dir === 'combat') &&
        (program.bb || program.arm || program.combat) && (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                📋 Профиль и ограничения
              </span>
              <span style={{ fontSize: 10, color: DIM }}>оборудование, травмы и настройки прогрессии</span>
            </div>
            <BBConstraintsPanel
              constraints={
                (dir === 'arm'
                  ? program.arm!.constraints
                  : dir === 'combat'
                    ? (program.combat as any)!.constraints
                    : program.bb!.constraints) ?? { equipment: [] }
              }
              progression={
                (dir === 'arm'
                  ? program.arm!.progression
                  : dir === 'combat'
                    ? (program.combat as any)!.progression
                    : program.bb!.progression) ?? {
                  loadStrategy: 'double_progression',
                  deloadProtocol: 'pump',
                  intensityTechniques: ['none'],
                }
              }
              onChangeConstraints={(constraints) =>
                dir === 'arm'
                  ? update({ arm: { ...program.arm!, constraints } })
                  : dir === 'combat'
                    ? update({ combat: { ...(program.combat as any)!, constraints } })
                    : update({ bb: { ...program.bb!, constraints } })
              }
              onChangeProgression={(progression) =>
                dir === 'arm'
                  ? update({ arm: { ...program.arm!, progression } })
                  : dir === 'combat'
                    ? update({ combat: { ...(program.combat as any)!, progression } })
                    : update({ bb: { ...program.bb!, progression } })
              }
            />
          </>
        )}

      {estep === 'weeks' &&
        !showTableView &&
        (dir === 'bb' || dir === 'pl' || dir === 'hybrid' || dir === 'arm' || dir === 'combat') && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              ✏️ Редактор недель и дней
            </span>
            <span style={{ fontSize: 10, color: DIM }}>Добавляйте дни, упражнения и настраивайте подходы</span>
          </div>
        )}
      {estep === 'weeks' &&
        blockingIssues.length > 0 &&
        (() => {
          const shown = blockingIssues.slice(0, 3);
          const rest = blockingIssues.length - shown.length;
          return (
            <div
              role="alert"
              style={{
                background: 'rgba(239,68,68,0.10)',
                border: '1px solid rgba(239,68,68,0.35)',
                color: '#fca5a5',
                fontSize: 11,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                padding: '8px 10px',
                lineHeight: 1.5,
              }}
            >
              ⛔ Не сохранится: {shown.map((i) => i.message).join(' · ')}
              {rest > 0 ? ` · …и ещё ${rest}` : ''}
            </div>
          );
        })()}
      {estep === 'weeks' && !showTableView && dir === 'bb' && program.bb && (
        <BBEditor
          key={program.meta.id}
          body={program.bb}
          level={program.meta.level}
          calVersion={mevCalVersion}
          onChange={(bb) => update({ bb })}
        />
      )}
      {estep === 'weeks' && !showTableView && dir === 'arm' && program.arm && (
        <ArmEditor
          key={program.meta.id}
          body={program.arm}
          level={program.meta.level}
          onChange={(arm) => update({ arm })}
        />
      )}
      {estep === 'weeks' && !showTableView && dir === 'combat' && program.combat && (
        <ArmEditor
          key={program.meta.id}
          body={program.combat as any}
          level={program.meta.level}
          onChange={(combat) => update({ combat: { ...combat, direction: 'combat' } as any })}
        />
      )}
      {estep === 'weeks' && !showTableView && dir === 'pl' && program.pl && (
        <PLEditor key={program.meta.id} body={program.pl} onChange={(pl) => update({ pl })} />
      )}
      {estep === 'weeks' && !showTableView && dir === 'hybrid' && program.hybrid && (
        <>
          <div
            className="constructor-surface constructor-surface--info"
            style={{ ...CARD, padding: 10, borderLeft: '3px solid #3b82f6', background: 'rgba(59,130,246,0.06)' }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: '#3b82f6' }}>⚡ Powerbuilder (Hybrid)</div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
              Гибрид ПЛ+ББ — редактируйте ПЛ и ББ части независимо. Баланс дней:{' '}
              {program.hybrid.plRef?.sessionIndices?.length ?? 2} ПЛ +{' '}
              {Math.max(1, program.meta.daysPerWeek - (program.hybrid.plRef?.sessionIndices?.length ?? 2))} ББ ={' '}
              {program.meta.daysPerWeek}д/нед × {program.meta.weeks} нед.
            </div>
          </div>
          {(() => {
            const isEmptyHybridBb = (bbw: any[]) =>
              bbw.length === 0 ||
              bbw.some(
                (w) =>
                  (w.sessions ?? []).length === 0 ||
                  w.sessions.some(
                    (s: any) => !(s.blocks ?? []).some((b: any) => b.exerciseName && b.exerciseName.trim()),
                  ),
              );
            if (!isEmptyHybridBb(program.hybrid.bbWeeks ?? [])) return null;
            const hasNoWeeks = (program.hybrid.bbWeeks?.length ?? 0) === 0;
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
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  {hasNoWeeks ? '⚡ Пустая ББ-часть — 1 клик' : '⚡ Пустые ББ-дни — 1 клик'}
                </span>
                <span style={{ fontSize: 10, color: DIM, flex: '1 1 200px' }}>
                  {hasNoWeeks
                    ? 'Добавит ББ-недели по сплиту (с учётом дней/нед и уровня)'
                    : 'Заполнит пустые ББ-дни базовыми упражнениями'}
                </span>
                <button
                  className="editor-inline-cta"
                  style={{ ...BTN, padding: '6px 12px', fontSize: 11, minHeight: 44 }}
                  onClick={() => {
                    if (hasNoWeeks) {
                      const bbDays = hybridBbDays(program);
                      const weeks = Math.max(1, program.meta.weeks ?? 4);
                      const pattern =
                        SPLIT_PATTERNS.find(
                          (pp) => pp.sessionsPerRotation === bbDays && pp.schedule.some((d) => d.kind === 'тренировка'),
                        ) ??
                        [...SPLIT_PATTERNS].sort(
                          (a, b) => Math.abs(a.sessionsPerRotation - bbDays) - Math.abs(b.sessionsPerRotation - bbDays),
                        )[0] ??
                        SPLIT_PATTERNS[0];
                      if (!pattern) {
                        showToast('⚠ Сплит не найден');
                        return;
                      }
                      const sessions = pattern.schedule
                        .filter((d) => d.kind === 'тренировка')
                        .slice(0, bbDays)
                        .map((d, si) => ({
                          id: newId('ses'),
                          name: 'День ' + (si + 1),
                          dayOfWeek: trainingDayForIndex(si),
                          focus: (d as any).sessionTag ?? '',
                          blocks: [] as any,
                        }));
                      const bbWeeks = Array.from({ length: weeks }, (_, wi) => ({
                        week: wi + 1,
                        phase: 'accumulation' as const,
                        deload: false,
                        sessions: sessions.map((s) => ({ ...s, id: newId('ses') })),
                      }));
                      update({ hybrid: { ...program.hybrid!, bbWeeks, weeksOverride: bbWeeks.length } });
                      showToast('⚡ ББ-часть создана: ' + weeks + ' нед × ' + bbDays + 'д — заполните упражнения ниже');
                    } else {
                      const prof = loadTrainingProfile();
                      const updated = (program.hybrid!.bbWeeks ?? []).map((w) => ({
                        ...w,
                        sessions: w.sessions.map((s) => {
                          if ((s.blocks ?? []).some((b: any) => b.exerciseName && b.exerciseName.trim())) return s;
                          const focusTxt = (s.focus || s.name || '').toLowerCase();
                          let ms: string[] = [];
                          if (focusTxt.includes('грудь')) ms = ['chest', 'triceps'];
                          else if (focusTxt.includes('спин')) ms = ['back', 'biceps'];
                          else if (focusTxt.includes('ног')) ms = ['legs', 'shoulders'];
                          else if (focusTxt.includes('плеч')) ms = ['shoulders', 'arms'];
                          else ms = ['chest', 'back'];
                          const blocks = ms.slice(0, 2).map((m) => {
                            const exs = suggestExercisesForGroup(
                              m,
                              program.meta.level,
                              1,
                              (prof.equipment ?? []) as any,
                              [],
                              [],
                              (prof as any).avoidAxialLoad ?? false,
                              (prof.favoriteExercises ?? []) as any,
                              (prof.excludedExercises ?? []) as any,
                            );
                            const wgt = (prof.workMax ?? ({} as any))[m] ?? 40;
                            const sets = makeSetsFromTemplate(muscleAwareSets(m, program.meta.level) as any, wgt);
                            return {
                              id: newId('blk'),
                              type: (exs[0]?.type === 'compound' ? 'compound' : 'accessory') as
                                'compound' | 'accessory',
                              exerciseName: exs[0]?.name ?? '',
                              muscle: m,
                              role: (exs[0]?.type === 'compound' ? 'primary' : 'accessory') as 'primary' | 'accessory',
                              sets: sets.length ? sets : [{ reps: 10, rir: 2 } as any],
                            };
                          });
                          return { ...s, blocks };
                        }),
                      }));
                      update({ hybrid: { ...program.hybrid!, bbWeeks: updated as any } });
                      showToast('⚡ Пустые ББ-дни заполнены — проверьте упражнения');
                    }
                  }}
                >
                  {hasNoWeeks ? '⚡ Заполнить ББ-часть' : '⚡ Заполнить пустые дни'}
                </button>
              </div>
            );
          })()}
          <HybridPlanPanel
            key={program.meta.id}
            program={program}
            onChange={(hybrid) => update({ hybrid })}
            onSave={handleSave}
          />
        </>
      )}

      {/* P2.8: Валидация программы */}
      {(() => {
        const issues = programIssues;
        if (issues.length === 0) return null;
        const errCount = issues.filter((i) => i.level === 'error').length;
        const warnCount = issues.filter((i) => i.level === 'warning').length;
        const infoCount = issues.filter((i) => i.level === 'info').length;
        const color = errCount > 0 ? '#ef4444' : warnCount > 0 ? '#f59e0b' : '#3b82f6';
        const icon = errCount > 0 ? '🚫' : warnCount > 0 ? '⚠️' : 'ℹ️';
        return (
          <div
            className="constructor-surface"
            role="status"
            aria-live="polite"
            style={{ ...CARD, padding: 10, marginTop: 4, borderLeft: `3px solid ${color}` }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color }}>{icon} Валидация</span>
              <span style={{ fontSize: 10, color: DIM }}>
                ({errCount} ошибок, {warnCount} предупреждений, {infoCount} инфо)
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {issues.map((iss, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '3px 6px',
                    borderRadius: 4,
                    background:
                      iss.level === 'error'
                        ? 'rgba(239,68,68,0.08)'
                        : iss.level === 'warning'
                          ? 'rgba(245,158,11,0.08)'
                          : 'rgba(59,130,246,0.08)',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      color: iss.level === 'error' ? '#ef4444' : iss.level === 'warning' ? '#f59e0b' : '#3b82f6',
                      fontWeight: 800,
                      minWidth: 16,
                    }}
                  >
                    {iss.level === 'error' ? '✕' : iss.level === 'warning' ? '!' : 'i'}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{iss.message}</span>
                  <span style={{ fontSize: 11, color: DIM, marginLeft: 'auto' }}>{iss.code}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Нижняя навигация шагов — «← Назад» / сохранение / «Далее →» — в потоке */}
      <div
        className="editor-bottomnav"
        style={{
          position: 'static',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'rgba(15,17,22,0.97)',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          padding: '8px 10px',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: 'none',
        }}
      >
        {estepIdx > 0 && (
          <button
            style={{ ...BTN_GHOST, padding: '10px 16px', fontSize: 12, minHeight: 44 }}
            onClick={goPrevStep}
            title="Предыдущий шаг (←)"
          >
            ← Назад: {EDITOR_STEP_BTN_LABELS[editorSteps[estepIdx - 1]]}
          </button>
        )}
        <button
          style={{
            ...BTN_GHOST,
            padding: '8px 14px',
            fontSize: 11,
            minHeight: 44,
            borderColor: isDirty ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.08)',
            color: isDirty ? '#f59e0b' : DIM,
          }}
          onClick={() => {
            if (handleSave('Ручная правка')) {
              setSavedFlash(true);
              window.setTimeout(() => setSavedFlash(false), 1600);
            }
          }}
          title={isDirty ? 'Сохранить изменения' : 'Все изменения сохранены'}
        >
          {savedFlash ? '✓ Сохранено' : isDirty ? '💾 Сохранить' : '✓ Сохранено'}
        </button>
        <span style={{ flex: 1 }} />
        {onNext && (
          <button
            style={{ ...BTN, padding: '10px 20px', fontSize: 12, minHeight: 44 }}
            onClick={goNextStep}
            title="Следующий шаг (→)"
          >
            Далее: {isLastEditorStep ? 'Итог' : EDITOR_STEP_BTN_LABELS[editorSteps[estepIdx + 1]]} →
          </button>
        )}
      </div>
    </div>
  );
};
