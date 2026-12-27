/**
 * ProgramManagerPanel.tsx — менеджер и редактор программ пользователя (зона «Планировщик», режим «Мои программы»).
 *
 * Три действия:
 *  - 🆕 Создать с нуля (ББ / ПЛ)
 *  - 🔍 Взять из библиотеки (клон FullProgram → редактируемая ББ; клон LMS-цикла → ПЛ-ссылка, цикл immutable)
 *  - 📂 Загрузить свою (список сохранённых UserProgram: открыть / удалить)
 *
 * Редактор:
 *  - Мета (название, цель, уровень, дни/нед).
 *  - ББ: недели → сессии → блоки (упражнение + схема подходов). Добавить/удалить блок, добавить неделю.
 *  - ПЛ: ссылка на immutable LMS-цикл (только просмотр) + пользовательский оверлей
 *    (расписание, заметки, рабочие максимумы, слабые группы). Процентки цикла НЕ редактируются.
 *
 * Сохранение → ProgramStore (localStorage, версионирование через revisions).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { SPLIT_PATTERNS } from '../../../engines/bb/bb-split-patterns';
import { useOriginalPrograms } from './useOriginalPrograms';
import { buildManualLibraryPrograms } from './manual-library-sources';
import {
  fitHybridBbWeeksToDays,
  hybridDaySplit,
  isValidFocusGroup,
  isValidIntensityTechnique,
  resolveHybridBbSplitPattern,
  resolveSplitPatternForPlan,
} from './manual-plan-params';
import { getReferencedCycle } from '../../../engines/user-program/program-store';
import { programExerciseCount } from './program-counts';
import { removeCheckpointsForProgram } from './checkpoints';
import { clearHistoryFor } from './hooks/program-undo-history';
import { cleanupEvictedPrograms, evictedNote } from './eviction-cleanup';
import {
  loadUserPrograms,
  saveUserProgram,
  trySaveUserProgram,
  deleteUserProgramChecked,
  deleteRevision,
  cloneFromLibrary,
  cloneFromCycle,
  createBlank,
  userWeekToBBPlan,
  validateProgram,
  getProgramBlockingIssue,
  isUserProgramShape,
} from '../../../engines/user-program/program-store';
import type {
  UserProgram,
  ProgramMeta,
  BBProgramBody,
  ArmProgramBody,
  PLProgramBody,
  UserWeek,
  UserSession,
  UserBlock,
  UserSet,
  ProgramConstraints,
  ProgramProgression,
} from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import { HybridPlanPanel } from './HybridPlanPanel';
import { MacrocyclePanel } from '../SRCBBScreen_parts/MacrocyclePanel';
import { MethodologyEncyclopedia } from './MethodologyEncyclopedia';
import { ExerciseLabPicker } from './ExerciseLabPicker';
import { BbProgramLibraryPicker } from './BbProgramLibraryPicker';
import { BbContextPanel } from './program-editor-context-panels';
import { BBEditor, PLEditor, BBConstraintsPanel, TRAINING_DAY_NAMES } from './ProgramEditorComponents';
import { ProgramEditor, buildEditorGuide, type ProgramEditorExitHandler } from './ProgramEditorView';
import { ConfirmDialogProvider, useConfirmDialog } from './ConfirmDialog';
import { TrainingModal } from './TrainingModal';
import { useProgramUndo } from './hooks/useProgramUndo';
import {
  PlanDiagnosticsPanel,
  InteractiveVolumePanel,
  ExerciseInfoPanel,
  ProgressionCoach,
  SplitConsultant,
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
import {
  QUICK_TEMPLATES,
  QUICK_TEMPLATE_DIRS,
  filterQuickTemplates,
  isQuickTemplateRecommended,
  type QuickTemplate,
  type QuickTemplateDirFilter,
} from './ProgramQuickTemplates';
import { ProPanelsGroup } from './ProPanelSection';
import { MesoHeatmap } from './MesoHeatmap';
import { ProgramNotes, ProgramMetricsCSV, RecoveryBadge, ProgramStrengthScore } from './ProgramExtras';
import { ProgramRevisionsDiff } from './ProgramRevisions';
import { StrengthDiaryPanel } from './StrengthDiaryPanel';
import { SET_TEMPLATES } from './program-types';
import { plLmsScheduleDays, suggestExercisesForGroup } from '../../../engines/manual-constructor';
import { tempoFor } from '../../../engines/bb/bb-tempo-rest';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';
import { RIR_MATRIX } from '../../../engines/rir-matrix.engine';
import { loadTrainingProfile, type TrainingProfile } from './training-profile';
import { TrainingProfileCard } from './TrainingProfileCard';
import { subscribePlannerApply, clearPlannerApply, type PlannerApply } from './planner-bridge';
import { completeAnnualBlockImport } from './planner-bridge-handlers';
import { calcBBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import { computePlanQualityFor } from '../../../engines/manual-constructor';
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import { designerToUserWeeks, applyDesignPhasesToWeeks } from '../../../engines/periodization/designer-to-program';
import { macrocycleToBBProgram } from '../../../engines/lms/macrocycle-to-bb';
import { deserializeMacro } from '../../../engines/lms/macrocycle.engine';
import type { MacrocycleDesign } from '../../../engines/periodization-designer.engine';
import type { Macrocycle } from '../../../engines/lms/macrocycle.engine';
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
import {
  ManualHeader,
  ManualStepper,
  InfoBanner,
  SectionCard,
  Badge,
  ProgressBar,
  ScoreBadge,
  CARD_BTN,
  ONE_LINE,
} from './ManualUI';
import { ManualLibraryGallery } from './ManualLibraryGallery';
import { ManualImportCard, type ManualImportStatus } from './ManualImportCard';
import { ManualBackupCard, type ManualBackupStatus } from './ManualBackupCard';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { setConstructorExitGuard } from './constructor-exit-guard';
import { buildProgramIcs, downloadIcs } from './ManualExport';
import { EditorPopupSelect } from './EditorPopup';
import { GROUP_RU } from './program-types';
import { labTrainingAdjust } from './lab-training-adjust';
import { distributePhases, PHASE_CONFIGS } from './phase-periodization';
import { suggestFeeders } from '../../../engines/bb/bb-autocoach.engine';
import { useDataLink } from '../../../core/data-link';
import { isNativeApp } from '../../../core/app-platform';
import { saveTextFileApk, type ApkShareOutcome } from '../../../core/apk-share';
import { NativeEmptyArt } from '../../native/NativeEmpty';
import { findSubstitutions } from '../../../engines/exercise-substitution.engine';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import type { Exercise } from '../../../core/types';
import { detectLift } from '../../../engines/lms/lms-to-pl';
import { ManualProgramWizard, type WizardStep, type WizardDirection } from './ManualProgramWizard';
import { buildBBUserProgramFromProfileAsync, getStrengthLmsCycles, pickStrengthLmsCycle } from './auto-fill-draft';
import { pickPlCycleForAutoFill } from './manual-library-sources';
import { applyPlDeloadProtocol, buildPlSchedule, sessionDayOfWeek, trainingDayForIndex } from './program-editor-logic';
import { periodLabelRu } from '../../../data/lms-cycles/period-labels';
import { MANUAL_STORAGE_KEYS } from '../../../engines/manual-constructor/manual-storage';

import {
  GOAL_OPTS_BB as CENTRAL_GOAL_BB,
  GOAL_OPTS_PL as CENTRAL_GOAL_PL,
  GOAL_OPTS_HYBRID as CENTRAL_GOAL_HYBRID,
  goalLabelOf as centralGoalLabelOf,
} from '../../../engines/goals';
import { ruCount, RU_CYCLES, RU_PROGRAMS, RU_SESSIONS } from '../../../engines/ru-plural';
// Центральный реестр целей — реэкспорт для совместимости
export const GOAL_OPTS_BB = CENTRAL_GOAL_BB;
export const GOAL_OPTS_PL = CENTRAL_GOAL_PL;
export const GOAL_OPTS_HYBRID = CENTRAL_GOAL_HYBRID;
function goalLabelOf(id: string): string {
  return centralGoalLabelOf(id);
}
const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Опытный' },
  { id: 'enhanced', label: 'Enhanced' },
];

/** P2: относительное время обновления программы («3 дн назад») вместо голой даты. */
function timeAgo(iso?: string): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  if (diff < 60000) return 'только что';
  const min = Math.floor(diff / 60000);
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ч назад`;
  const d = Math.floor(h / 24);
  if (d < 31) return `${d} дн назад`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} мес назад`;
  return `${Math.floor(mo / 12)} г назад`;
}

const DIR_COLOR: Record<string, string> = {
  bb: '#00e68a',
  pl: '#a78bfa',
  hybrid: '#3b82f6',
  arm: '#f59e0b',
  combat: '#f97316',
};
const DIR_LABEL: Record<string, string> = { bb: 'ББ', pl: 'ПЛ', hybrid: 'Hybrid', arm: 'АРМ', combat: 'ЕДИНОБОРСТВА' };
const SOURCE_LABEL: Record<string, string> = {
  custom: 'своя',
  cloned_library: 'из библиотеки',
  cloned_cycle: 'клон цикла',
  from_build: 'из сборки',
};

/** Программа всё ещё в хранилище после `deleteUserProgram` → запись не легла
 *  (квота/приватный режим). Чекпоинты и undo-историю в этом случае чистить
 *  нельзя: они принадлежат живой программе. */
export function programStillExists(list: UserProgram[], id: string): boolean {
  return list.some((p) => p.meta.id === id);
}

/** Программа из внешнего JSON: форма + блокирующие ошибки (пустое имя
 *  упражнения, 0 подходов, пустой заголовок…). Возвращает причину отказа,
 *  чтобы тост объяснил пользователю, что именно не так. */
export function checkImportedProgram(
  value: unknown,
): { ok: true; program: UserProgram } | { ok: false; reason: string } {
  if (!isUserProgramShape(value)) return { ok: false, reason: 'не похоже на программу' };
  const blocking = getProgramBlockingIssue(value);
  if (blocking) return { ok: false, reason: blocking.message };
  return { ok: true, program: value };
}

/** Числовой черновик поля: пусто/не число → последнее валидное значение, иначе clamp. */
function clampIntInput(raw: string, min: number, max: number, fallback: number): number {
  const text = String(raw ?? '').trim();
  if (!text) return fallback;
  const n = Number(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** Безопасное базовое имя файла экспорта из названия программы (без расширения).
 *  Кириллица и читаемые символы сохраняются; эмодзи/пунктуация вырезаются.
 *  Если после очистки ничего не осталось («🔥🔥», «!!!», пробелы) — 'program',
 *  иначе получился бы скрытый файл '.json'/'.ics'. */
export function programExportBaseName(title?: string): string {
  const cleaned = (title || '').replace(/[^\wа-яА-ЯёЁ -]/g, '').trim();
  return cleaned || 'program';
}

/** Производные данные строки списка программ: качество плана, валидация,
 *  заполненность дней и дата обновления. Тяжёлые проходы по неделям — один раз
 *  на программу при изменении `programs`, а не на каждый рендер панели. */
type ProgramRowMetrics = {
  quality: ReturnType<typeof computePlanQualityFor> | null;
  qualityColor: string;
  validation: { errs: number; warns: number; title: string } | null;
  fill: { filled: number; total: number; pct: number; full: boolean; color: string } | null;
  updatedTitle: string;
};

function computeRowMetrics(p: UserProgram): ProgramRowMetrics {
  const quality = (() => {
    try {
      return computePlanQualityFor(p, p.meta.level);
    } catch {
      return null;
    }
  })();
  const qualityColor = quality ? (quality.score >= 75 ? '#22c55e' : quality.score >= 50 ? '#f59e0b' : '#ef4444') : '';
  const validation = (() => {
    const issues = validateProgram(p);
    const errs = issues.filter((i) => i.level === 'error').length;
    const warns = issues.filter((i) => i.level === 'warning').length;
    if (errs === 0 && warns === 0) return null;
    return {
      errs,
      warns,
      title: issues
        .filter((i) => i.level === 'error' || i.level === 'warning')
        .slice(0, 5)
        .map((i) => i.message)
        .join('\n'),
    };
  })();
  const fill = (() => {
    let total = 0;
    let filled = 0;
    if (p.bb?.weeks?.length) {
      total = p.bb.weeks.reduce((s, w) => s + w.sessions.length, 0);
      filled = p.bb.weeks.reduce(
        (s, w) => s + w.sessions.filter((se) => (se.blocks ?? []).some((b) => b.exerciseName)).length,
        0,
      );
    } else if (p.pl?.customWeeks?.length) {
      total = p.pl.customWeeks.reduce((s, w) => s + w.days.length, 0);
      filled = p.pl.customWeeks.reduce(
        (s, w) => s + w.days.filter((d) => (d.exercises ?? []).some((e) => e.name)).length,
        0,
      );
    } else if (p.hybrid?.bbWeeks?.length) {
      total = p.hybrid.bbWeeks.reduce((s, w) => s + (w.sessions ?? []).length, 0);
      filled = p.hybrid.bbWeeks.reduce(
        (s, w) => s + (w.sessions ?? []).filter((se) => (se.blocks ?? []).some((b) => b.exerciseName)).length,
        0,
      );
    }
    if (total <= 0) return null;
    const pct = Math.round((filled / total) * 100);
    const full = filled >= total;
    const color = full ? '#00e68a' : filled > 0 ? '#f59e0b' : '#ef4444';
    return { filled, total, pct, full, color };
  })();
  const updatedTitle = p.meta.updatedAt
    ? new Date(p.meta.updatedAt).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  return { quality, qualityColor, validation, fill, updatedTitle };
}

/** Асинхронная сборка быстрого шаблона: результат принимается, только если
 *  запрос всё ещё последний (пользователь не ушёл в другую программу/шаблон). */
export function isLatestQuickTemplateRequest(requestId: number, latestId: number): boolean {
  return requestId === latestId;
}

/** Общий тост ручного конструктора: fixed поверх контента, виден в списке,
 *  редакторе и шаге «Итог» (раньше рендерился только в конце списка). */
const ManualToast: React.FC<{ text: string }> = ({ text }) => (
  <div
    role="status"
    aria-live="polite"
    data-manual-toast="1"
    style={{
      position: 'fixed',
      left: '50%',
      transform: 'translateX(-50%)',
      width: 'calc(100% - 32px)',
      maxWidth: 480,
      bottom: 'calc(var(--nav-height, 68px) + 16px)',
      zIndex: 1500,
      pointerEvents: 'none',
      padding: '10px 14px',
      borderRadius: 'var(--ath-radius-sm, 10px)',
      background: 'rgba(16,18,26,0.94)',
      border: '1px solid rgba(0,230,138,0.4)',
      color: ACCENT,
      fontSize: 12,
      fontWeight: 700,
      lineHeight: 1.4,
      textAlign: 'center',
      boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
      overflowWrap: 'anywhere',
    }}
  >
    {text}
  </div>
);

const btn: React.CSSProperties = { ...BTN, flex: 1, minWidth: 0 };
const ghostBtn: React.CSSProperties = { ...BTN_GHOST, flex: 1, minWidth: 0 };
/** Цветной бейдж-метрика для сводки на шаге «Итог». */
const finalBadge = (bg: string, bd: string, fg: string): React.CSSProperties => ({
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 10,
  fontWeight: 700,
  background: bg,
  border: `1px solid ${bd}`,
  color: fg,
  whiteSpace: 'nowrap',
});

/** Последовательные шаги ручного конструктора (как в BB-авто):
 * 1 «Выбор» — создать/клонировать/открыть программу (ББ/ПЛ/БВ);
 * 2 «Редактор» — правка недель/сессий/подходов;
 * 3 «Итог» — валидация, метрики, экспорт и сохранение. */
type MStep = 'choose' | 'editor' | 'final';
const MSTEP_LIST: MStep[] = ['choose', 'editor', 'final'];
const MSTEP_LABELS: Record<MStep, string> = {
  choose: '1 Выбор',
  editor: '2 Редактор',
  final: '3 Итог',
};

/** Режим конструктора: «Стандартный» (базовая сборка/загрузка/отчёт, без профиля)
 *  или «Профессиональный» (все инструменты тренера). */
export type ManualMode = 'standard' | 'pro';

const MODE_META: Record<ManualMode, { label: string; icon: string; hint: string; color: string }> = {
  standard: {
    label: 'Стандартный',
    icon: '✋',
    hint: 'Базовая ручная сборка программы, загрузка и редактирование, отчёт по кнопке',
    color: 'var(--accent, #00e68a)',
  },
  pro: {
    label: 'Профессиональный',
    icon: '🎓',
    hint: 'Полный инструментарий тренера: профиль, лаб-коррекция, периодизация, методики, качества, замены, фидер-сеты и др.',
    color: 'var(--accent-purple, #a78bfa)',
  },
};

const ManualModeToggle: React.FC<{ mode: ManualMode; onMode: (m: ManualMode) => void }> = ({ mode, onMode }) => (
  <div
    role="radiogroup"
    aria-label="Режим ручного конструктора"
    style={{
      display: 'flex',
      gap: 4,
      padding: 4,
      borderRadius: 'var(--ath-radius-sm, 10px)',
      background: 'rgba(24,24,27,0.15)',
      border: '1px solid rgba(255,255,255,0.04)',
      flexWrap: 'wrap',
    }}
  >
    {(['standard', 'pro'] as ManualMode[]).map((m) => {
      const meta = MODE_META[m];
      const active = mode === m;
      return (
        <button
          key={m}
          role="radio"
          aria-checked={active}
          onClick={() => {
            hapticImpact('medium');
            onMode(m);
          }}
          style={{
            flex: '0 0 auto',
            minWidth: 120,
            padding: '8px 12px',
            borderRadius: 9,
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 2,
            whiteSpace: 'nowrap',
            border: active ? `2px solid ${meta.color}` : '1px solid rgba(255,255,255,0.06)',
            background: active ? `${meta.color}20` : 'rgba(255,255,255,0.02)',
            color: active ? '#ffffff' : '#fff',
            boxShadow: active ? `0 0 0 1px ${meta.color}40, 0 2px 10px rgba(0,0,0,0.25)` : 'none',
          }}
        >
          <span style={{ fontSize: 16 }}>{meta.icon}</span>
          <span>{meta.label}</span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 400,
              opacity: 0.8,
              lineHeight: 1.2,
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {meta.hint}
          </span>
        </button>
      );
    })}
  </div>
);

import { hapticImpact } from '../../../core/telegram';

/**
 * Закреплённая шапка ручного конструктора: карточка-заголовок со сводкой и
 * пилюли шагов остаются на месте при прокрутке (раньше уезжали вместе с
 * контентом — «шапка бегала по экрану»). Полоса непрозрачная
 * (CSS .manual-sticky-top), поэтому контент проезжает ПОД ней, а не сквозь неё.
 */
const ManualStickyTop: React.FC<{ innerRef?: React.Ref<HTMLDivElement>; children: React.ReactNode }> = ({
  innerRef,
  children,
}) => (
  <div className="manual-sticky-top" ref={innerRef}>
    {children}
  </div>
);

/** Полный смысл карточки «Единый конструктор»: раньше это была отдельная карточка
 *  на первом экране. Текст остался доступным, но живёт в чипе шапки. */
const UNIFIED_CONSTRUCTOR_HINT =
  'Все инструменты — профи + база — в одном месте. Подсказки объяснят, когда применять дроп-сеты, суперсеты, DUP и периодизацию, без калькуляторов. Без разделения standard/pro: всё доступно сразу.';

/** Подсказка «Единый конструктор»: раскрывается чипом шапки, а не висит на экране. */
const ManualUnifiedNote: React.FC<{ open: boolean }> = ({ open }) =>
  open ? (
    <div
      className="manual-unified-note"
      data-manual-unified="open"
      style={{
        ...CARD,
        padding: '8px 10px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        borderLeft: '3px solid #00e68a',
      }}
    >
      <span style={{ fontSize: 13, flexShrink: 0 }}>✋</span>
      <span style={{ fontSize: 11, color: DIM, lineHeight: 1.5, minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
        {UNIFIED_CONSTRUCTOR_HINT}
      </span>
    </div>
  ) : null;

type ManualOnboardingProps = {
  open: boolean;
  expanded: boolean;
  libraryCount: number;
  cyclesLabel: string;
  onToggle: () => void;
  onDismiss: () => void;
};

/** Онбординг ручного конструктора: по умолчанию одна строка, 3 плитки — по клику.
 *  Ключ прохождения (MANUAL_ONBOARDING_DONE) и текст прежние, экономится вертикаль. */
const ManualOnboarding: React.FC<ManualOnboardingProps> = ({
  open,
  expanded,
  libraryCount,
  cyclesLabel,
  onToggle,
  onDismiss,
}) => {
  if (!open) return null;
  const steps = [
    {
      n: '1',
      icon: '📚',
      title: 'Выбор',
      desc: 'Библиотека ' + libraryCount + ' + ' + cyclesLabel + ', фильтры, ⭐ рекомендовано, 1 клик',
    },
    { n: '2', icon: '🛠️', title: 'Редактор', desc: 'Недели → дни → упражнения, доска, live качество, пикер с поиском' },
    { n: '3', icon: '✅', title: 'Итог', desc: 'Score 0-100, проверка MRV, ICS / JSON / PDF' },
  ];
  return (
    <div
      className="manual-onboard"
      data-manual-onboard={expanded ? 'expanded' : 'collapsed'}
      style={{
        ...CARD,
        padding: expanded ? 12 : '4px 10px',
        borderLeft: '3px solid #00e68a',
        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
        display: 'flex',
        flexDirection: 'column',
        gap: expanded ? 8 : 0,
      }}
    >
      <div
        className="manual-onboard-row"
        style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'nowrap' }}
      >
        <button
          type="button"
          data-manual-onboard-toggle="1"
          aria-expanded={expanded}
          aria-label={expanded ? 'Свернуть инструкцию' : 'Как работает ручной конструктор — раскрыть 3 шага'}
          title="Как работает ручной конструктор — 3 шага за 1 минуту"
          onClick={onToggle}
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: 'var(--text, #f8fafc)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: 16, flexShrink: 0 }}>👋</span>
          <span
            style={{
              fontSize: 12.5,
              fontWeight: 900,
              color: 'var(--text, #f8fafc)',
              flex: '1 1 auto',
              minWidth: 0,
              lineHeight: 1.2,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            Как работает ручной конструктор
          </span>
          <span style={{ fontSize: 10, color: DIM, whiteSpace: 'nowrap', flexShrink: 0 }}>3 шага · 1 мин</span>
          <span aria-hidden style={{ fontSize: 10, color: DIM, flexShrink: 0 }}>
            {expanded ? '▴' : '▾'}
          </span>
        </button>
        <button
          type="button"
          data-manual-onboard-dismiss="1"
          onClick={onDismiss}
          style={{
            ...BTN,
            minHeight: 44,
            padding: '6px 8px',
            fontSize: 10,
            fontWeight: 800,
            flexShrink: 0,
            whiteSpace: 'nowrap',
            // На 411 dp длинная подпись уносила кнопку на вторую строку, и
            // «свёрнутый» онбординг занимал 103 dp вместо 52.
            maxWidth: '52%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          Понятно, поехали →
        </button>
      </div>
      {expanded && (
        <>
          <div
            className="manual-onboard-grid"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}
          >
            {steps.map((s) => (
              <div
                key={s.n}
                className="manual-onboard-card"
                style={{
                  padding: 8,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  textAlign: 'center',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--accent, #00e68a)',
                    color: 'var(--accent-contrast, #06281c)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 11,
                    margin: '0 auto',
                  }}
                >
                  {s.n}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {s.icon} {s.title}
                </div>
                <div style={{ fontSize: 10, color: DIM, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{s.desc}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: DIM, overflowWrap: 'anywhere' }}>
            Подсказка: в PRO — анализ, тепловая карта и прогноз
          </div>
        </>
      )}
    </div>
  );
};

/** Плитка быстрого старта: название одной строкой + метрики одной строкой.
 *  Длинный desc не рендерится (он в title) — иначе плитки снова дают стену текста. */
const ManualQuickTile: React.FC<{
  tpl: QuickTemplate;
  recommended: boolean;
  levelLabel: string;
  onApply: () => void;
  disabled?: boolean;
  busy?: boolean;
}> = ({ tpl, recommended, levelLabel, onApply, disabled = false, busy = false }) => (
  <button
    type="button"
    className="editor-chip manual-quick-tile"
    data-quick-tpl={tpl.id}
    data-quick-tpl-dir={tpl.dir}
    onClick={onApply}
    disabled={disabled}
    aria-busy={busy ? 'true' : undefined}
    title={tpl.title + ' · ' + tpl.desc}
    aria-label={tpl.title + ' — ' + tpl.days + ' дн/нед, ' + levelLabel}
    style={{
      padding: '7px 9px',
      borderRadius: 'var(--ath-radius-sm, 10px)',
      cursor: disabled ? 'wait' : 'pointer',
      opacity: disabled ? 0.55 : 1,
      textAlign: 'left',
      background: recommended ? tpl.color + '18' : tpl.color + '08',
      border: recommended ? '2px solid ' + tpl.color : '1px solid ' + tpl.color + '25',
      color: DIM_STRONG,
      display: 'flex',
      flexDirection: 'column',
      gap: 2,
      minHeight: 52,
      minWidth: 0,
      overflow: 'hidden',
      boxShadow: recommended ? '0 0 0 1px ' + tpl.color + '30' : 'none',
      position: 'relative',
    }}
  >
    <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%' }}>
      <span style={{ fontSize: 14, flexShrink: 0 }}>{tpl.icon}</span>
      <span data-quick-tpl-title style={{ fontSize: 11.5, fontWeight: 800, color: tpl.color, ...ONE_LINE }}>
        {tpl.title}
      </span>
      {recommended && (
        <span
          title="Подобрано под ваш профиль"
          style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 800, color: tpl.color, flexShrink: 0 }}
        >
          ★
        </span>
      )}
    </span>
    <span style={{ fontSize: 9.5, color: DIM, ...ONE_LINE }}>{tpl.days + ' дн/нед · ' + levelLabel}</span>
  </button>
);

/** Единый блок поиска/фильтра быстрых шаблонов (пустой хаб и списочная ветка).
 *  Только кнопки-чипы с aria-pressed — нативные select/checkbox в APK запрещены; тач-цели 44px. */
const QuickTemplateFilters: React.FC<{
  dir: QuickTemplateDirFilter;
  query: string;
  onlyRecommended: boolean;
  filteredCount: number;
  totalCount: number;
  hasActiveFilter: boolean;
  onDirChange: (dir: QuickTemplateDirFilter) => void;
  onQueryChange: (query: string) => void;
  onOnlyRecommendedChange: (v: boolean) => void;
}> = ({
  dir,
  query,
  onlyRecommended,
  filteredCount,
  totalCount,
  hasActiveFilter,
  onDirChange,
  onQueryChange,
  onOnlyRecommendedChange,
}) => {
  const chipStyle = (active: boolean): React.CSSProperties => ({
    ...BTN_GHOST,
    minHeight: 44,
    padding: '6px 10px',
    fontSize: 11,
    fontWeight: active ? 800 : 600,
    background: active ? 'var(--accent-soft, rgba(0,230,138,0.16))' : 'rgba(255,255,255,0.04)',
    border: active ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.12)',
    color: active ? ACCENT : DIM_STRONG,
    boxShadow: 'none',
    flexShrink: 0,
  });
  return (
    <div
      className="manual-quick-filters"
      data-quick-filters="1"
      style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}
    >
      <input
        type="search"
        data-quick-search="1"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="🔍 Поиск шаблона…"
        aria-label="Поиск шаблона"
        style={{ ...IN, width: '100%', minHeight: 44, fontSize: 12, padding: '8px 10px' }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
        {QUICK_TEMPLATE_DIRS.map((d) => (
          <button
            key={d.id}
            type="button"
            data-quick-dir={d.id}
            aria-pressed={dir === d.id}
            onClick={() => onDirChange(d.id)}
            style={chipStyle(dir === d.id)}
          >
            {d.label}
          </button>
        ))}
        <button
          type="button"
          data-quick-recommended="1"
          aria-pressed={onlyRecommended}
          onClick={() => onOnlyRecommendedChange(!onlyRecommended)}
          title="Подобрано под ваш профиль"
          style={chipStyle(onlyRecommended)}
        >
          ★ Рекомендованные
        </button>
      </div>
      {hasActiveFilter && (
        <span data-quick-count="1" style={{ fontSize: 10, color: DIM, whiteSpace: 'nowrap' }}>
          Найдено: {filteredCount} из {totalCount}
        </span>
      )}
    </div>
  );
};

/** Пустой результат фильтра быстрых шаблонов + кнопка сброса. */
const QuickTemplatesEmptyState: React.FC<{ onReset: () => void }> = ({ onReset }) => (
  <div
    data-quick-empty="1"
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 8,
      padding: '10px 8px',
      borderRadius: 'var(--ath-radius-sm, 10px)',
      border: '1px dashed rgba(255,255,255,0.14)',
      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
    }}
  >
    <span style={{ fontSize: 11, color: DIM }}>Ничего не найдено</span>
    <button
      type="button"
      data-quick-reset="1"
      onClick={onReset}
      style={{ ...BTN_GHOST, minHeight: 44, padding: '8px 12px', fontSize: 11, fontWeight: 700 }}
    >
      Сбросить фильтр
    </button>
  </div>
);

/** Ряд действий ручного конструктора: иконка + подпись, высота 44-48px. */
const MANUAL_ACTION_ROW: React.CSSProperties = { display: 'flex', gap: 6, minWidth: 0, maxWidth: '100%' };
const MANUAL_ACTION_BTN: React.CSSProperties = {
  ...BTN,
  flex: '1 1 0',
  minWidth: 0,
  minHeight: 48,
  padding: '5px 3px',
  display: 'inline-flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  fontSize: 10,
  fontWeight: 800,
  lineHeight: 1.15,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
};
const MANUAL_ACTION_TWO_LINE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'center',
  gap: 3,
  lineHeight: 1,
  maxWidth: '100%',
  minWidth: 0,
  overflow: 'hidden',
};
const MANUAL_ACTION_LABEL: React.CSSProperties = {
  fontSize: 10.5,
  fontWeight: 800,
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
const MANUAL_ACTION_SUB: React.CSSProperties = {
  fontSize: 8.5,
  fontWeight: 600,
  letterSpacing: 0.2,
  color: 'rgba(6,40,28,0.62)',
  lineHeight: 1,
};

/** Текст только для скринридеров: иконка-кнопка сохраняет доступное имя
 *  («Открыть», а не глиф ↗) — его же ищут тесты и озвучка. */
const SR_ONLY: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/** Долгое нажатие на строку программы (мс) до открытия контекстного меню. */
const PROG_MENU_LONG_PRESS_MS = 500;

/** Четыре способа создать программу с нуля — одним рядом, без карточки на пол-экрана. */
const ManualCreateRow: React.FC<{ onNew: (dir: 'bb' | 'pl' | 'hybrid' | 'arm') => void }> = ({ onNew }) => (
  <div style={MANUAL_ACTION_ROW}>
    <button
      type="button"
      className="manual-action-btn"
      data-manual-action="new-bb"
      style={MANUAL_ACTION_BTN}
      title="Создать ББ-программу с нуля"
      onClick={() => onNew('bb')}
    >
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1 }}>
        💪
      </span>
      <span style={MANUAL_ACTION_TWO_LINE}>
        <span style={MANUAL_ACTION_SUB}>новый</span>
        <span style={MANUAL_ACTION_LABEL}>ББ</span>
      </span>
    </button>
    <button
      type="button"
      className="manual-action-btn"
      data-manual-action="new-pl"
      style={{
        ...MANUAL_ACTION_BTN,
        color: 'var(--accent-purple, #a78bfa)',
        background: 'rgba(167,139,250,0.14)',
        borderColor: 'rgba(167,139,250,0.4)',
      }}
      title="Создать ПЛ-программу с нуля"
      onClick={() => onNew('pl')}
    >
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1 }}>
        🏆
      </span>
      <span style={MANUAL_ACTION_TWO_LINE}>
        <span style={{ ...MANUAL_ACTION_SUB, color: 'rgba(167,139,250,0.7)' }}>новый</span>
        <span style={MANUAL_ACTION_LABEL}>ПЛ</span>
      </span>
    </button>
    <button
      type="button"
      className="manual-action-btn"
      data-manual-action="new-hybrid"
      style={{
        ...MANUAL_ACTION_BTN,
        color: '#3b82f6',
        background: 'var(--info-soft, rgba(56,189,248,0.14))',
        borderColor: 'rgba(59,130,246,0.4)',
      }}
      title="Создать powerbuilder-программу (сила + масса)"
      onClick={() => onNew('hybrid')}
    >
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1 }}>
        ⚡
      </span>
      <span style={MANUAL_ACTION_LABEL}>{'Powerbuilder'}</span>
    </button>
    <button
      type="button"
      className="manual-action-btn"
      data-manual-action="new-arm"
      style={{
        ...MANUAL_ACTION_BTN,
        color: 'var(--warning, #f59e0b)',
        background: 'var(--warn-soft, rgba(255,165,2,0.14))',
        borderColor: 'rgba(245,158,11,0.4)',
      }}
      title="Создать армрестлинг-программу"
      onClick={() => onNew('arm')}
    >
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1 }}>
        🦾
      </span>
      <span style={MANUAL_ACTION_LABEL}>ARM</span>
    </button>
  </div>
);

/** Полный каталог ББ-программ ручной библиотеки — единый источник
 *  (`manual-library-sources`: ББ-авто + BB-циклы без embed-, без strength).
 *  Реэкспорт сохраняет существующие импорты из ProgramManagerPanel. */
export { buildManualLibraryPrograms };

export interface WizardMetaParams {
  splitPattern?: string;
  trainingFocus?: string;
  loadStrategy?: string;
  volumeGoal?: string;
  intensityTechnique?: string;
  focusGroup?: string;
  specializationMode?: boolean;
}

const WIZARD_TRAINING_FOCUS_VALUES = new Set(['strength', 'hypertrophy', 'endurance']);
const WIZARD_LOAD_STRATEGY_VALUES = new Set(['double_progression', 'linear', 'wave', 'rpe_based']);
const WIZARD_VOLUME_GOAL_VALUES = new Set(['mev', 'mav', 'mrv']);

/**
 * Какие ББ-параметры визарда писать в ProgramMeta для направления:
 * сплит/фокус/интенсивность — для bb/hybrid; стратегия/объём/специализация
 * (focusGroup + specializationMode) — только для bb; PL/arm не получают чужих
 * полей. Пустые/невалидные значения не пишутся.
 */
export function wizardMetaPatchFor(
  dir: WizardDirection,
  params: WizardMetaParams,
): Pick<
  ProgramMeta,
  | 'splitPattern'
  | 'trainingFocus'
  | 'loadStrategy'
  | 'volumeGoal'
  | 'intensityTechnique'
  | 'focusGroup'
  | 'specializationMode'
> {
  const patch: Pick<
    ProgramMeta,
    | 'splitPattern'
    | 'trainingFocus'
    | 'loadStrategy'
    | 'volumeGoal'
    | 'intensityTechnique'
    | 'focusGroup'
    | 'specializationMode'
  > = {};
  if (dir === 'bb' || dir === 'hybrid') {
    const split = (params.splitPattern ?? '').trim();
    if (split) patch.splitPattern = split;
    const focus = (params.trainingFocus ?? '').trim();
    if (WIZARD_TRAINING_FOCUS_VALUES.has(focus)) patch.trainingFocus = focus as ProgramMeta['trainingFocus'];
    const intensity = (params.intensityTechnique ?? '').trim();
    if (intensity && isValidIntensityTechnique(intensity)) patch.intensityTechnique = intensity;
  }
  if (dir === 'bb') {
    const strategy = (params.loadStrategy ?? '').trim();
    if (WIZARD_LOAD_STRATEGY_VALUES.has(strategy)) patch.loadStrategy = strategy;
    const volume = (params.volumeGoal ?? '').trim();
    if (WIZARD_VOLUME_GOAL_VALUES.has(volume)) patch.volumeGoal = volume as ProgramMeta['volumeGoal'];
    const focusGroup = (params.focusGroup ?? '').trim();
    if (isValidFocusGroup(focusGroup)) patch.focusGroup = focusGroup;
    if (params.specializationMode === true) patch.specializationMode = true;
  }
  return patch;
}

/** Заготовка ББ-недель со структурой из SPLIT_PATTERNS (дни/фокусы; блоки пустые).
 *  Явный splitPattern используется, только если он совместим с числом дней. */
export function buildBBSkeleton(days: number, weeks: number, splitPattern?: string): UserWeek[] {
  const resolvedSplit = resolveSplitPatternForPlan(splitPattern, days);
  const explicitPattern = resolvedSplit
    ? SPLIT_PATTERNS.find((pp) => pp.id === resolvedSplit && pp.schedule.some((d) => d.kind === 'тренировка'))
    : undefined;
  const pattern =
    explicitPattern ??
    SPLIT_PATTERNS.find((pp) => pp.sessionsPerRotation === days && pp.schedule.some((d) => d.kind === 'тренировка')) ??
    [...SPLIT_PATTERNS].sort(
      (a, b) => Math.abs(a.sessionsPerRotation - days) - Math.abs(b.sessionsPerRotation - days),
    )[0] ??
    SPLIT_PATTERNS[0];
  if (!pattern) return [];
  const sessions: UserSession[] = pattern.schedule
    .map((d, di) => ({ d, di }))
    .filter((x) => x.d.kind === 'тренировка')
    .map((x, si) => ({
      id: newId('ses'),
      name: explicitPattern ? (x.d.sessionTag ?? 'День ' + (si + 1)) : 'День ' + (si + 1),
      dayOfWeek: x.di,
      focus: x.d.sessionTag ?? '',
      blocks: [],
    }));
  return Array.from({ length: weeks }, (_, wi) => ({
    week: wi + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: sessions.map((s) => ({ ...s, id: newId('ses') })),
  }));
}

/** ARM-каркас: недели × дни с тегами (TableHeavy/GripHeavy/Support/…), блоки пустые. */
export function buildArmSkeleton(days: number, weeks: number): UserWeek[] {
  const tags = ['TableHeavy', 'GripHeavy', 'Support', 'Technique', 'Strength'];
  return Array.from({ length: weeks }, (_, wi) => ({
    week: wi + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: Array.from({ length: days }, (_, si) => ({
      id: newId('ses'),
      name: `Арм День ${si + 1}`,
      focus: tags[si % tags.length],
      // Тот же канон тренировочных дней, что у ББ/ПЛ (Пн·Ср·Пт·Вт…), а не подряд.
      dayOfWeek: trainingDayForIndex(si),
      blocks: [],
    })),
  }));
}

/**
 * Собрать программу из быстрого шаблона (общая логика applyQuickTemplate и тестов):
 * ББ — сборка в воркере, ПЛ — силовой LMS-цикл, hybrid — ПЛ-цикл + ББ-недели,
 * ARM — редактируемый каркас недель/дней (buildArmSkeleton).
 * meta.daysPerWeek/weeks/weeksOverride согласованы с телом (для ПЛ — с циклом).
 */
export async function buildQuickTemplateProgram(tpl: QuickTemplate, prof: TrainingProfile): Promise<UserProgram> {
  if (tpl.dir === 'bb') {
    return buildBBUserProgramFromProfileAsync({
      title: tpl.title,
      goal: tpl.goal,
      level: tpl.level,
      days: tpl.days,
      weeks: tpl.weeks,
      prof,
      splitPattern: tpl.splitPattern,
      trainingFocus: tpl.trainingFocus,
      loadStrategy: tpl.loadStrategy,
      volumeGoal: tpl.volumeGoal,
      focusGroup: tpl.focusGroup,
      specialization: tpl.specialization,
    });
  }
  if (tpl.dir === 'arm') {
    const p = createBlank('arm');
    p.meta.title = tpl.title;
    p.meta.goal = tpl.goal || 'strength';
    p.meta.level = tpl.level;
    p.meta.daysPerWeek = tpl.days;
    p.meta.weeks = tpl.weeks;
    if (p.arm) {
      p.arm.weeks = buildArmSkeleton(tpl.days, tpl.weeks);
      p.arm.microcycleTemplate = {
        daySlots:
          p.arm.weeks[0]?.sessions.map((session, index) => ({ day: index + 1, label: session.name, muscles: [] })) ??
          [],
      };
    }
    return p;
  }
  if (tpl.dir === 'pl') {
    const foundCycle = pickPlCycleForAutoFill({
      goal: tpl.goal,
      level: tpl.level,
      days: tpl.days,
      weeks: tpl.weeks,
    });
    const p = createBlank('pl');
    p.meta.title = tpl.title;
    p.meta.goal = 'powerlifting';
    p.meta.level = tpl.level;
    // Дни/недели/расписание — из выбранного цикла (как cloneFromCycle).
    const cycleDays = foundCycle ? foundCycle.meta.sessionsPerWeek : tpl.days;
    p.meta.daysPerWeek = cycleDays;
    p.meta.weeks = foundCycle ? foundCycle.meta.weeks : tpl.weeks;
    if (p.pl && foundCycle) {
      p.pl.sourceCycleId = foundCycle.meta.id;
      p.pl.schedule = Array.from({ length: cycleDays }, (_, i) => ({
        sessionIdx: i,
        dayOfWeek: trainingDayForIndex(i),
      }));
      p.pl.workMax = { squat: prof.pmSquat, bench: prof.pmBench, dead: prof.pmDead };
      p.pl.notes =
        'Цикл: ' +
        foundCycle.meta.title +
        ' (' +
        foundCycle.meta.weeks +
        ' нед, ' +
        foundCycle.meta.sessionsPerWeek +
        'д/нед). Процентки неизменны — ваш оверлей.';
    }
    return p;
  }
  // hybrid (powerbuilder): ПЛ-цикл + ББ-недели по общей формуле hybridDaySplit.
  const p = createBlank('hybrid');
  p.meta.title = tpl.title;
  p.meta.goal = tpl.goal || 'strength_mass';
  p.meta.level = tpl.level;
  p.meta.daysPerWeek = tpl.days;
  p.meta.weeks = tpl.weeks;
  const { plDays, bbDays } = hybridDaySplit(tpl.days);
  const foundCycle = pickStrengthLmsCycle(tpl.level, plDays, tpl.weeks);
  let bbWeeks: UserWeek[] = [];
  try {
    const bbUserProg = await buildBBUserProgramFromProfileAsync({
      title: 'hybrid-bb',
      goal: 'hypertrophy',
      level: tpl.level,
      days: bbDays,
      weeks: tpl.weeks,
      prof,
      splitPattern: resolveHybridBbSplitPattern(tpl.splitPattern, bbDays, tpl.level),
      trainingFocus: tpl.trainingFocus,
      loadStrategy: tpl.loadStrategy,
      volumeGoal: tpl.volumeGoal,
    });
    bbWeeks = fitHybridBbWeeksToDays(bbUserProg.bb?.weeks ?? [], bbDays);
  } catch {
    bbWeeks = [];
  }
  if (p.hybrid) {
    p.hybrid.plRef = {
      sourceCycleId: foundCycle?.meta.id ?? '',
      sessionIndices: foundCycle ? Array.from({ length: foundCycle.meta.sessionsPerWeek }, (_, i) => i) : [],
    };
    p.hybrid.bbWeeks = bbWeeks;
    p.hybrid.workMax = { squat: prof.pmSquat ?? 120, bench: prof.pmBench ?? 100, deadlift: prof.pmDead ?? 140 };
    p.hybrid.level = tpl.level;
    if (bbWeeks.length > 0) {
      // weeksOverride — второй источник длины в validateProgram: без синка
      // HYBRID_WEEKS_MISMATCH блокирует сохранение.
      p.hybrid.weeksOverride = bbWeeks.length;
      p.meta.weeks = bbWeeks.length;
      // Всего дней = ПЛ-сессии цикла + ББ-дни (как считает шапка редактора «X ПЛ + Y ББ = Z»).
      const plSessions = foundCycle?.meta.sessionsPerWeek ?? 0;
      p.meta.daysPerWeek = Math.max(1, Math.min(7, plSessions + bbDays));
    } else {
      p.hybrid.weeksOverride = tpl.weeks;
      p.meta.weeks = tpl.weeks;
    }
  }
  return p;
}

export const ProgramManagerPanel: React.FC = () => {
  const { confirm } = useConfirmDialog();
  const [programs, setPrograms] = useState<UserProgram[]>(() => loadUserPrograms());
  const [editing, setEditing] = useState<UserProgram | null>(null);
  const [pendingAutoFill, setPendingAutoFill] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState<'bb' | 'pl' | null>(null);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickReqRef = useRef(0);
  const quickBusyRef = useRef<string | null>(null);
  const [quickTemplateBusy, setQuickTemplateBusy] = useState<string | null>(null);
  // UNIFIED: режимы standard/pro объединены — все инструменты доступны всем.
  // Legacy ключ he_manual_mode читается для миграции, но новый UI не показывает переключатель.
  const [manualMode, setManualMode] = useState<ManualMode>(() => {
    try {
      const stored = localStorage.getItem(MANUAL_STORAGE_KEYS.MANUAL_MODE) as ManualMode | null;
      if (stored === 'pro' || stored === 'standard') return 'pro';
      return 'pro';
    } catch {
      return 'pro';
    }
  });
  // совместимость: пишем 'pro' чтобы старые проверки не ломались
  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_STORAGE_KEYS.MANUAL_MODE, 'pro');
    } catch {}
  }, [manualMode]);
  // Онбординг конструктора — показывается при первом запуске, скрывается кнопкой
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MANUAL_STORAGE_KEYS.MANUAL_ONBOARDING_DONE) !== '1';
    } catch {
      return true;
    }
  });
  // Онбординг свёрнут по умолчанию: одна строка вместо карточки на пол-экрана.
  const [onboardingExpanded, setOnboardingExpanded] = useState(false);
  // «Единый конструктор» — теперь чип шапки, полный текст раскрывается по клику.
  const [unifiedOpen, setUnifiedOpen] = useState(false);
  const dismissOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(MANUAL_STORAGE_KEYS.MANUAL_ONBOARDING_DONE, '1');
    } catch {
      /* приватный режим — инструкция просто скроется до перезагрузки */
    }
  }, []);
  /** «?» в шапке: инструкция доступна и после «Понятно, поехали →» — сбрасываем
   *  флаг прохождения и раскрываем онбординг заново. */
  const reopenOnboarding = useCallback(() => {
    setOnboardingOpen(true);
    setOnboardingExpanded(true);
    try {
      localStorage.removeItem(MANUAL_STORAGE_KEYS.MANUAL_ONBOARDING_DONE);
    } catch {
      /* приватный режим — флаг не сохранён, инструкция уже показана */
    }
  }, []);
  const [quickTplCollapsed, setQuickTplCollapsed] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(MANUAL_STORAGE_KEYS.MANUAL_QUICK_COLLAPSED);
      if (v === '1') return true;
      if (v === '0') return false;
      // По умолчанию свёрнут в списке с программами, развёрнут в пустом
      const hasStoredPrograms = (() => {
        try {
          const raw = localStorage.getItem(MANUAL_STORAGE_KEYS.USER_PROGRAMS);
          const arr = raw ? JSON.parse(raw) : [];
          return Array.isArray(arr) && arr.length > 0;
        } catch {
          return false;
        }
      })();
      return hasStoredPrograms;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_STORAGE_KEYS.MANUAL_QUICK_COLLAPSED, quickTplCollapsed ? '1' : '0');
    } catch {}
  }, [quickTplCollapsed]);
  const [emptyQuickExpanded, setEmptyQuickExpanded] = useState(false);
  // Единые фильтры быстрых шаблонов (пустой хаб + списочная ветка).
  const [quickTplDir, setQuickTplDir] = useState<QuickTemplateDirFilter>('all');
  const [quickTplQuery, setQuickTplQuery] = useState('');
  const [quickTplOnlyRecommended, setQuickTplOnlyRecommended] = useState(false);
  // Отчёт импорта CSV/XLSX поднят сюда: после первого импорта empty-state
  // размонтируется вместе со своей карточкой, а статус должен остаться виден
  // в обычной ветке (карточка получает его через status/onStatusChange).
  const [manualImportStatus, setManualImportStatus] = useState<ManualImportStatus | null>(null);
  const [manualBackupStatus, setManualBackupStatus] = useState<ManualBackupStatus | null>(null);
  const [icsHour, setIcsHour] = useState(9);
  const [icsDur, setIcsDur] = useState(75);
  const [icsHourDraft, setIcsHourDraft] = useState('9');
  const [icsDurDraft, setIcsDurDraft] = useState('75');
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const stepOverrideNonceRef = useRef(0);
  const [stepOverride, setStepOverride] = useState<{
    step: 'profile' | 'params' | 'weeks';
    nonce: number;
  } | null>(null);

  // Последовательные шаги конструктора. Создание/открытие программы
  // автоматически переводит на шаг «Редактор», сохранение на «Итог» — обратно в выбор.
  const [mstep, setMstep] = useState<MStep>('choose');
  useEffect(() => {
    if (editing && mstep === 'choose') setMstep('editor');
  }, [editing, mstep]);
  useEffect(() => {
    if (!editing) setMstep('choose');
  }, [editing]);
  // Замена открытой программы внутри редактора (импорт/библиотека/undo другого id)
  // снимает авто-заполнение: оно относилось к прежней программе.
  const editingIdRef = useRef<string | null>(editing?.meta.id ?? null);
  useEffect(() => {
    const id = editing?.meta.id ?? null;
    const prev = editingIdRef.current;
    editingIdRef.current = id;
    if (prev && id && prev !== id) setPendingAutoFill(false);
  }, [editing?.meta.id]);
  const goToEditorAtStep = useCallback((step: 'profile' | 'params' | 'weeks') => {
    stepOverrideNonceRef.current += 1;
    setStepOverride({ step, nonce: stepOverrideNonceRef.current });
    setMstep('editor');
  }, []);

  // Высота закреплённой шапки (карточка + шаги) нужна редактору:
  // scroll-margin-top карточек = высота шапки + 12px (styles.css), иначе
  // фокус/скроллIntoView прячет карточку ПОД закреплённой шапкой.
  const stickyHeadRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [stickyHeadH, setStickyHeadH] = useState(0);
  useEffect(() => {
    const el = stickyHeadRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      setStickyHeadH((prev) => (prev === h ? prev : h));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mstep, editing?.meta.id, programs.length]);

  // Смена шага/программы — возвращаем прокрутку конструктора наверх:
  // скроллер живёт на .tp-cbody окна конструктора, а не на самом документе.
  useEffect(() => {
    try {
      const root = rootRef.current;
      if (!root) return;
      const scroller = root.closest('.tp-cbody') as HTMLElement | null;
      if (scroller && typeof scroller.scrollTo === 'function') {
        if (scroller.scrollTop > 0) scroller.scrollTo({ top: 0 });
        return;
      }
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && (window.scrollY || 0) > 0) {
        window.scrollTo({ top: 0 });
      }
    } catch {
      /* нет DOM/scroll API (jsdom) — не критично */
    }
  }, [mstep, editing?.meta.id]);

  // F3.1: Undo/Redo history через useProgramUndo hook (извлечено из inline-кода)
  const { pushSnapshot } = useProgramUndo(editing, setEditing);
  const onEditChange = useCallback(
    (next: UserProgram) => {
      pushSnapshot(next);
      setEditing(next);
    },
    [pushSnapshot],
  );

  useEffect(() => {
    if (!editing) setCompareIds([]);
  }, [editing]);

  // P2.6: поиск/сортировка/фильтр
  const [search, setSearch] = useState('');
  const [filterDir, setFilterDir] = useState<'all' | 'bb' | 'pl' | 'hybrid' | 'arm' | 'combat'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'days'>('updated');
  // P2-5: сравнение двух программ
  const [compareIds, setCompareIds] = useState<string[]>([]);
  // Выбранные для сравнения id живут, пока программа есть в списке
  // (удаление, восстановление бэкапа, импорт не должны оставлять «мёртвый» id).
  useEffect(() => {
    setCompareIds((prev) => {
      const alive = new Set(programs.map((p) => p.meta.id));
      const next = prev.filter((id) => alive.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [programs]);
  // bulk-selection:start — режим выбора: массовое удаление/экспорт и выбранные id.
  // Чекбоксы — кнопки с aria-pressed: `<input type="checkbox">` в APK запрещён.
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  // Выбранные id живут, пока программа есть в списке (удаление, восстановление бэкапа).
  useEffect(() => {
    setBulkSelected((prev) => {
      const alive = new Set(programs.map((p) => p.meta.id));
      const next = prev.filter((id) => alive.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [programs]);
  // bulk-selection:end

  const refresh = useCallback(() => setPrograms(loadUserPrograms()), []);
  const flash = useCallback((m: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(m);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast('');
    }, 2200);
  }, []);
  // Размонтирование не оставляет таймер тоста (иначе setState после unmount).
  useEffect(
    () => () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    },
    [],
  );
  const invalidateQuickTemplateRequest = useCallback(() => {
    quickReqRef.current += 1;
    if (quickBusyRef.current !== null) {
      quickBusyRef.current = null;
      setQuickTemplateBusy(null);
    }
  }, []);
  const reportExport = useCallback(
    (outcome: ApkShareOutcome, okMessage: string) => {
      if (outcome === 'failed') flash('⚠ Не удалось сохранить файл — повторите');
      else if (outcome === 'shared') flash('📤 Отправлено');
      else if (outcome === 'saved') flash(okMessage);
      else flash('📋 Скопировано');
    },
    [flash],
  );

  const closeEditor = useCallback(() => {
    invalidateQuickTemplateRequest();
    setEditing(null);
    setPendingAutoFill(false);
    setEditorDirty(false);
    setStepOverride(null);
    setMstep('choose');
    refresh();
  }, [refresh, invalidateQuickTemplateRequest]);

  // ── Контекстное меню строки программы ──────────────────────────────────────
  // Открывается шевроном (⋯) или долгим нажатием на строку: 5 иконок-действий
  // остаются, но на узком экране их можно не искать по одной. Никаких window.confirm
  // и <select>: удаление идёт через useConfirmDialog, как и раньше.
  const [progMenuId, setProgMenuId] = useState<string | null>(null);
  const progMenuRef = useRef<HTMLDivElement | null>(null);
  const progMenuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const progPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const closeProgMenu = useCallback(
    (restoreFocus = false) => {
      if (restoreFocus && progMenuId) {
        try {
          progMenuBtnRefs.current[progMenuId]?.focus?.();
        } catch {
          /* фокус недоступен */
        }
      }
      setProgMenuId(null);
    },
    [progMenuId],
  );
  const cancelProgLongPress = useCallback(() => {
    if (progPressTimer.current) {
      clearTimeout(progPressTimer.current);
      progPressTimer.current = null;
    }
    progPressStartRef.current = null;
  }, []);
  const startProgLongPress = useCallback(
    (id: string, x: number, y: number) => {
      cancelProgLongPress();
      progPressStartRef.current = { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
      progPressTimer.current = setTimeout(() => {
        progPressTimer.current = null;
        progPressStartRef.current = null;
        setProgMenuId(id);
      }, PROG_MENU_LONG_PRESS_MS);
    },
    [cancelProgLongPress],
  );
  // Длинный тап отменяется только при заметном смещении (> 8px), а не от 1px дрожания пальца.
  const moveProgLongPress = useCallback(
    (x: number, y: number) => {
      const start = progPressStartRef.current;
      if (!start) return;
      const dx = Number.isFinite(x) ? x - start.x : 0;
      const dy = Number.isFinite(y) ? y - start.y : 0;
      if (Math.hypot(dx, dy) > 8) cancelProgLongPress();
    },
    [cancelProgLongPress],
  );
  // Тап вне панели меню (включая ту же и другие строки) и Escape закрывают меню —
  // иначе оно «залипает» над списком. Только кнопка-триггер не закрывает на
  // pointerdown: клик по ней сам переключает меню.
  useEffect(() => {
    if (!progMenuId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeProgMenu(true);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (progMenuRef.current?.contains(target)) return;
      if (target.closest('[data-manual-prog-menu]')) return;
      setProgMenuId(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [progMenuId, closeProgMenu]);
  // Открытое меню: фокус на первый пункт (клавиатура/TalkBack сразу в меню).
  useEffect(() => {
    if (!progMenuId) return;
    const first = progMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    try {
      first?.focus?.();
    } catch {
      /* фокус недоступен */
    }
  }, [progMenuId]);
  useAndroidBackHandler(Boolean(progMenuId), () => closeProgMenu(true));
  // Размонтирование панели не должно оставлять висящий таймер долгого нажатия.
  useEffect(() => () => cancelProgLongPress(), [cancelProgLongPress]);

  // Выход из редактора: единый сценарий для всех путей (компактбар «←»,
  // верхняя навигация «← К выбору», ManualStepper «Выбор», constructorExitGuard,
  // Android back). Пока редактор смонтирован, запрос уходит в него (exitRequest):
  // он синхронно проверяет грязность и либо сразу закрывается через onBack,
  // либо открывает свой 3-кнопочный диалог; менеджер лишь ждёт ответ.
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const editorDirtyRef = useRef(editorDirty);
  editorDirtyRef.current = editorDirty;
  const editingOpen = Boolean(editing);
  const mstepRef = useRef(mstep);
  mstepRef.current = mstep;
  // Обработчик выхода, зарегистрированный смонтированным редактором.
  const editorExitHandlerRef = useRef<ProgramEditorExitHandler | null>(null);
  const registerEditorExitHandler = useCallback((handler: ProgramEditorExitHandler | null) => {
    editorExitHandlerRef.current = handler;
  }, []);
  const exitEditorWithConfirm = useCallback((): Promise<boolean> => {
    if (!editingRef.current) return Promise.resolve(true);
    const handler = editorExitHandlerRef.current;
    // Шаг «Итог» показывает сводку вместо редактора — его диалог там не смонтирован.
    // Для несохранённых правок на этом шаге оставляем подтверждение менеджера.
    if (mstepRef.current === 'final' || !handler) {
      if (!editorDirtyRef.current) {
        closeEditor();
        return Promise.resolve(true);
      }
      return confirm({
        title: 'Несохранённые изменения',
        message: 'Есть несохранённые изменения. Выйти из редактора без сохранения?',
        confirmLabel: 'Выйти без сохранения',
        cancelLabel: 'Остаться в редакторе',
        danger: true,
      }).then((ok) => {
        if (ok && editingRef.current) closeEditor();
        return ok;
      });
    }
    // Редактор сам синхронно проверяет грязность: clean → onBack(), dirty → его
    // единый 3-кнопочный диалог; повторные запросы дедуплицируются в редакторе.
    try {
      return handler();
    } catch {
      return Promise.resolve(false);
    }
  }, [closeEditor, confirm]);
  // Верхняя панель конструктора (TrainingScreen) спрашивает guard перед закрытием.
  useEffect(() => {
    if (!editingOpen) {
      setConstructorExitGuard(null);
      return;
    }
    setConstructorExitGuard(() => exitEditorWithConfirm());
    return () => setConstructorExitGuard(null);
  }, [editingOpen, exitEditorWithConfirm]);
  // APK системная «назад» в редакторе: тот же сценарий подтверждения, без выхода со вкладки.
  useAndroidBackHandler(editingOpen, () => {
    void exitEditorWithConfirm();
  });

  const renderMstepNav = () => (
    <ManualStepper
      steps={MSTEP_LIST.map((s) => ({ id: s, label: MSTEP_LABELS[s] }))}
      active={mstep}
      onChange={(id) => {
        if ((id === 'editor' || id === 'final') && !editing) return;
        if (id === 'choose' && editing) {
          void exitEditorWithConfirm();
          return;
        }
        if (id === 'final') setPendingAutoFill(false);
        setMstep(id as MStep);
      }}
      disabledIds={!editing ? new Set(['editor', 'final']) : undefined}
    />
  );

  // P2.1: визард создания ББ-программы (5 шагов: направление → цель → уровень → дни/нед → preview → save)
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [wizardDir, setWizardDir] = useState<WizardDirection>('bb');
  const [wizardGoal, setWizardGoal] = useState('hypertrophy');
  const [wizardLevel, setWizardLevel] = useState('intermediate');
  const [wizardDays, setWizardDays] = useState(4);
  const [wizardWeeks, setWizardWeeks] = useState(8);
  // ББ-параметры визарда (паритет с ББ-авто); '' = авто-подбор движка.
  const [wizardSplitPattern, setWizardSplitPattern] = useState('');
  const [wizardTrainingFocus, setWizardTrainingFocus] = useState('');
  const [wizardLoadStrategy, setWizardLoadStrategy] = useState('');
  const [wizardVolumeGoal, setWizardVolumeGoal] = useState('');
  const [wizardIntensityTechnique, setWizardIntensityTechnique] = useState('');
  const [wizardFocusGroup, setWizardFocusGroup] = useState('');
  const [wizardSpecializationMode, setWizardSpecializationMode] = useState(false);
  const resetWizardMeta = () => {
    setWizardSplitPattern('');
    setWizardTrainingFocus('');
    setWizardLoadStrategy('');
    setWizardVolumeGoal('');
    setWizardIntensityTechnique('');
    setWizardFocusGroup('');
    setWizardSpecializationMode(false);
  };
  const openWizard = () => {
    resetWizardMeta();
    setWizardOpen(true);
  };
  const closeWizard = () => {
    resetWizardMeta();
    setWizardOpen(false);
  };

  const startCreate = (dir: 'bb' | 'pl' | 'hybrid' | 'arm') => {
    // Быстрые CTA и визард используют один auto-fill путь. Это не даёт
    // стандартному режиму терять trainingFocus и recovery-метрики профиля.
    invalidateQuickTemplateRequest();
    setEditorDirty(false);
    setStepOverride(null);
    const p = createBlank(dir);
    p.meta.title =
      dir === 'bb'
        ? 'Новая ББ-программа'
        : dir === 'pl'
          ? 'Новая ПЛ-программа'
          : dir === 'arm'
            ? 'Новая Арм-программа'
            : 'Новый Powerbuilder-план';
    p.meta.goal =
      dir === 'pl' ? 'pl_strength' : dir === 'hybrid' ? 'strength_mass' : dir === 'arm' ? 'strength' : 'hypertrophy';
    p.meta.level = 'intermediate';
    p.meta.daysPerWeek = 4;
    p.meta.weeks = 8;
    // P0: forward trainingFocus из профиля (если есть) или из goal
    const prof = loadTrainingProfile();
    if (dir === 'bb' || dir === 'hybrid') {
      const focusFromProfile = prof.trainingFocus;
      p.meta.trainingFocus = focusFromProfile || (p.meta.goal === 'strength_mass' ? 'strength' : 'hypertrophy');
    }
    if (dir === 'arm' && p.arm) {
      p.arm.weeks = buildArmSkeleton(p.meta.daysPerWeek, p.meta.weeks);
      p.arm.microcycleTemplate = {
        daySlots:
          p.arm.weeks[0]?.sessions.map((session, index) => ({ day: index + 1, label: session.name, muscles: [] })) ??
          [],
      };
      setPendingAutoFill(false);
      flash('🆕 Новая ARM-программа: недели и дни созданы, заполните упражнения');
    } else if (dir === 'bb' && p.bb) {
      // P0-2: стартуем со структурой сплита, авто-сборка не перетирает заготовку
      p.bb.weeks = buildBBSkeleton(p.meta.daysPerWeek, p.meta.weeks);
      setPendingAutoFill(false);
      flash('🆕 Новая программа: дни из сплита, заполните упражнения');
    } else {
      setPendingAutoFill(true);
      flash('🆕 Создаём программу из профиля…');
    }
    setEditing(p);
  };
  const finishWizard = (autoFill = false) => {
    invalidateQuickTemplateRequest();
    setEditorDirty(false);
    setStepOverride(null);
    const p = createBlank(wizardDir);
    p.meta.title =
      wizardDir === 'bb'
        ? 'Моя ББ-программа'
        : wizardDir === 'pl'
          ? 'Моя ПЛ-программа'
          : wizardDir === 'arm'
            ? 'Моя Арм-программа'
            : 'Мой Powerbuilder-план';
    p.meta.goal =
      wizardDir === 'pl' ? wizardGoal || 'pl_strength' : wizardDir === 'arm' ? wizardGoal || 'strength' : wizardGoal;
    p.meta.level = wizardLevel;
    p.meta.daysPerWeek = wizardDays;
    p.meta.weeks = wizardWeeks;
    // ББ-параметры визарда: пусто = авто; для PL/arm поля не пишутся,
    // для hybrid — только сплит/фокус (без прогрессии/объёма).
    Object.assign(
      p.meta,
      wizardMetaPatchFor(wizardDir, {
        splitPattern: wizardSplitPattern,
        trainingFocus: wizardTrainingFocus,
        loadStrategy: wizardLoadStrategy,
        volumeGoal: wizardVolumeGoal,
        intensityTechnique: wizardIntensityTechnique,
        focusGroup: wizardFocusGroup,
        specializationMode: wizardSpecializationMode,
      }),
    );
    // Быстрый скелет без авто-сборки: заполняем структуру по выбранным дням/неделям, чтобы не было рассинхрона meta ↔ weeks
    if (wizardDir === 'arm' && p.arm) {
      p.arm.weeks = buildArmSkeleton(wizardDays, wizardWeeks);
      p.arm.microcycleTemplate = {
        daySlots:
          p.arm.weeks[0]?.sessions.map((session, index) => ({ day: index + 1, label: session.name, muscles: [] })) ??
          [],
      };
    }
    if (!autoFill) {
      if (wizardDir === 'bb' && p.bb) {
        p.bb.weeks = buildBBSkeleton(wizardDays, wizardWeeks, wizardSplitPattern);
      } else if (wizardDir === 'pl' && p.pl) {
        // PL-скелет goal-aware: выносливость 65%×10, сила 75%×5, скорость 60%×3, пик 85%×3
        const lifts: Array<'squat' | 'bench' | 'dead'> = ['squat', 'bench', 'dead'];
        const dayNames = ['Присед', 'Жим', 'Тяга', 'Подсобка', 'Подсобка 2', 'Подсобка 3', 'Подсобка 4'];
        const plTpl = (() => {
          const g = (wizardGoal || '').toLowerCase();
          if (g === 'pl_endurance' || g === 'endurance')
            return { pct: 0.65, reps: 10, sets: 3, rir: 3, phase: 'accumulation' };
          if (g === 'pl_speed' || g === 'speed') return { pct: 0.6, reps: 3, sets: 5, rir: 4, phase: 'accumulation' };
          if (g === 'pl_peaking' || g === 'peaking' || g === 'peak')
            return { pct: 0.82, reps: 3, sets: 3, rir: 1, phase: 'peaking' };
          return { pct: 0.75, reps: 5, sets: 3, rir: 2, phase: 'accumulation' }; // strength default
        })();
        p.pl.customWeeks = Array.from({ length: wizardWeeks }, (_, wi) => ({
          week: wi + 1,
          phase: (wi % 4 === 3 ? 'deload' : plTpl.phase) as 'deload' | 'accumulation' | 'peaking',
          deload: wi % 4 === 3,
          days: Array.from({ length: wizardDays }, (_, di) => ({
            name: dayNames[di % dayNames.length] + (wizardDays > 3 && di >= 3 ? ` ${di + 1}` : ''),
            dayOfWeek: trainingDayForIndex(di),
            exercises: [
              {
                name: '',
                lift: lifts[di % lifts.length],
                muscle:
                  lifts[di % lifts.length] === 'squat'
                    ? 'legs'
                    : lifts[di % lifts.length] === 'bench'
                      ? 'chest'
                      : 'back',
                sets: [{ pct: plTpl.pct, reps: plTpl.reps, sets: plTpl.sets, rir: plTpl.rir }],
              },
            ],
          })),
        }));
        // Каждая 4-я неделя — делод: протокол (−30 % подходов, RIR +2) применяем сразу,
        // иначе бейдж «Разгрузка» расходится с содержимым до первого ручного тумблера.
        p.pl.customWeeks = p.pl.customWeeks.map((week) =>
          week.deload
            ? {
                ...week,
                deloadApplied: true,
                days: week.days.map((day) => ({ ...day, exercises: applyPlDeloadProtocol(day.exercises) })),
              }
            : week,
        );
        p.pl.schedule = buildPlSchedule(p.pl.customWeeks);
      } else if (wizardDir === 'hybrid' && p.hybrid) {
        p.hybrid.bbWeeks = buildBBSkeleton(hybridDaySplit(wizardDays).bbDays, wizardWeeks, wizardSplitPattern);
        p.hybrid.weeksOverride = wizardWeeks;
      }
    }
    closeWizard();
    setPendingAutoFill(autoFill && wizardDir !== 'arm');
    setEditing(p);
  };
  const setWizardDirection = (direction: WizardDirection, defaultGoal: string) => {
    setWizardDir(direction);
    setWizardGoal(defaultGoal);
    resetWizardMeta();
  };

  // P2.4: экспорт программы в текст (для копирования)
  const exportProgram = (p: UserProgram) => {
    const lines: string[] = [];
    lines.push(`# ${p.meta.title}`);
    lines.push(`Направление: ${p.meta.direction} | Цель: ${p.meta.goal} | Уровень: ${p.meta.level}`);
    lines.push(`${p.meta.daysPerWeek} дн/нед × ${p.meta.weeks} нед`);
    lines.push('');
    if (p.bb?.weeks) {
      p.bb.weeks.forEach((w, wi) => {
        lines.push(`## Неделя ${w.week} (${w.phase}${w.deload ? ', делод' : ''})`);
        if (w.note) lines.push(`  > Заметка недели: ${w.note}`);
        w.sessions.forEach((s, si) => {
          lines.push(`\n### День ${s.dayOfWeek || si + 1}: ${s.name} (${s.focus})`);
          if (s.note) lines.push(`  > Заметка: ${s.note}`);
          s.blocks.forEach((b) => {
            const setsStr = b.sets
              .map((set) => {
                const r = set.reps === 'AMRAP' ? 'AMRAP' : `${set.reps}×`;
                const w = set.weight ? ` @${set.weight}кг` : '';
                return `${r}${w}`;
              })
              .join(', ');
            lines.push(
              `  - ${b.exerciseName} (${GROUP_RU[b.muscle] || b.muscle}) — ${setsStr} RIR${b.sets[0]?.rir ?? '-'}${b.note ? ' (' + b.note + ')' : ''}`,
            );
          });
        });
      });
    } else if (p.pl) {
      lines.push(`ПЛ-цикл: ${p.pl.sourceCycleId}`);
      lines.push(`Сессии: ${p.pl.schedule.length}, рабочие ПМ: ${JSON.stringify(p.pl.workMax)}`);
      if (p.pl.notes) lines.push(`\nЗаметки: ${p.pl.notes}`);
    } else if (p.arm) {
      lines.push(`ARM: ${p.arm.weeks.length} нед · ${p.arm.weeks[0]?.sessions.length ?? 0} дн/нед`);
      for (const w of p.arm.weeks) {
        lines.push(`\n## Неделя ${w.week} (${w.phase}${w.deload ? ', делод' : ''})`);
        if (w.note) lines.push(`  > Заметка недели: ${w.note}`);
        for (const s of w.sessions) {
          lines.push(`\n### ${s.name}${s.focus ? ` (${s.focus})` : ''}`);
          for (const b of s.blocks) {
            const setsStr = b.sets.map((set) => `${set.reps}×${set.weight ? ` @${set.weight}кг` : ''}`).join(', ');
            lines.push(
              `  - ${b.exerciseName} (${GROUP_RU[b.muscle] || b.muscle}) — ${setsStr} RIR${b.sets[0]?.rir ?? '-'}`,
            );
          }
        }
      }
    } else if (p.hybrid) {
      lines.push('Hybrid: ПЛ + ББ');
      lines.push(`ПЛ-цикл: ${p.hybrid.plRef?.sourceCycleId || 'не выбран'}`);
      lines.push(`ББ-недель: ${p.hybrid.bbWeeks?.length ?? 0}`);
      for (const w of p.hybrid.bbWeeks ?? []) {
        lines.push(`\n## Неделя ${w.week} (${w.phase}${w.deload ? ', делод' : ''})`);
        if (w.note) lines.push(`  > Заметка недели: ${w.note}`);
        for (const s of w.sessions ?? []) {
          lines.push(`\n### ${s.name}`);
          if (s.note) lines.push(`  > Заметка: ${s.note}`);
          for (const b of s.blocks ?? [])
            lines.push(
              `  - ${b.exerciseName} (${GROUP_RU[b.muscle] || b.muscle}) — ${b.sets.map((set) => `${set.reps}×${set.weight ? ` @${set.weight}кг` : ''}`).join(', ')}`,
            );
        }
      }
    }
    return lines.join('\n');
  };
  const copyProgramToClipboard = (p: UserProgram) => {
    const text = exportProgram(p);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => flash('📋 Скопировано в буфер обмена'),
        () => flash('⚠ Не удалось скопировать'),
      );
    } else {
      // Fallback: textarea + execCommand
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        flash('📋 Скопировано');
      } catch {
        flash('⚠ Не удалось скопировать');
      }
      document.body.removeChild(ta);
    }
  };

  const startCloneLibrary = (program: FullProgram) => {
    invalidateQuickTemplateRequest();
    const p = cloneFromLibrary(program);
    setPendingAutoFill(false);
    setEditorDirty(false);
    setStepOverride(null);
    setEditing(p);
    setPickerOpen(null);
    flash('🔗 Программа клонирована (' + program.weeks.length + ' нед)');
  };

  const startCloneCycle = (cycleId: string) => {
    const p = cloneFromCycle(cycleId);
    if (!p) {
      flash('⚠ Цикл не найден');
      return;
    }
    invalidateQuickTemplateRequest();
    setPendingAutoFill(false);
    setEditorDirty(false);
    setStepOverride(null);
    setEditing(p);
    setPickerOpen(null);
    flash(
      p.meta.direction === 'bb'
        ? '📥 ББ-цикл загружен (редактируемая копия)'
        : '🔗 ПЛ-цикл подключён (immutable, оверлей редактируем)',
    );
  };

  const openExisting = (id: string) => {
    const p = programs.find((x) => x.meta.id === id) ?? null;
    invalidateQuickTemplateRequest();
    setPendingAutoFill(false);
    setEditorDirty(false);
    setStepOverride(null);
    setEditing(p);
  };

  /** Клон программы: новый id, «(копия)» в названии, запись в «Клонирование». */
  const cloneProgram = (p: UserProgram) => {
    const clone = JSON.parse(JSON.stringify(p));
    clone.meta.id = newId('prog');
    clone.meta.title = p.meta.title + ' (копия)';
    clone.meta.source = 'custom';
    clone.meta.createdAt = new Date().toISOString();
    clone.meta.updatedAt = new Date().toISOString();
    clone.meta.revisions = [{ ts: new Date().toISOString(), note: 'Клон «' + p.meta.title + '»' }];
    const cloned = trySaveUserProgram(clone, 'Клонирование');
    if (cloned.ok) cleanupEvictedPrograms(cloned.evictedIds);
    refresh();
    flash(
      cloned.ok
        ? '📋 Клонировано: ' + clone.meta.title + evictedNote(cloned.evictedIds)
        : '⚠ Клон не сохранён: нет места в хранилище',
    );
  };

  /** Сравнение двух программ: третий выбор вытесняет самый старый из пары. */
  const toggleCompareProgram = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 2 ? [...prev, id] : [prev[1], id],
    );
  };

  const removeProgram = async (id: string) => {
    // F4: ConfirmDialog вместо window.confirm
    const ok = await confirm({
      title: 'Удалить программу безвозвратно?',
      message: 'Это действие нельзя отменить.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const res = deleteUserProgramChecked(id);
    if (!res.ok || programStillExists(res.programs, id)) {
      // Запись не легла (или битый raw не удалось забэкапить) — программа осталась
      // в хранилище. Чистка чекпоинтов и undo-истории здесь уничтожила бы данные
      // живой программы.
      refresh();
      flash('⚠ Не удалось удалить программу: хранилище недоступно');
      return;
    }
    // Сироты: снимки undo и контрольные точки удалённой программы занимали бы
    // квоту и не были бы видны ни в одной карточке.
    removeCheckpointsForProgram(id);
    try {
      clearHistoryFor(id, localStorage);
    } catch {
      /* приватный режим — чистить нечего */
    }
    refresh();
    if (editing?.meta.id === id) {
      invalidateQuickTemplateRequest();
      setEditing(null);
      setPendingAutoFill(false);
      setEditorDirty(false);
      setStepOverride(null);
    }
    flash('🗑 Удалено');
  };

  const handleImportJson = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = (input.files as FileList | null)?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        // Excel/Windows-редакторы часто пишут BOM: JSON.parse('\uFEFF{...}') падает.
        const data = JSON.parse(text.replace(/^\uFEFF/, ''));
        const isSingle = !Array.isArray(data);
        const candidates: unknown[] = Array.isArray(data) ? data : [data];
        if (candidates.length === 0) throw new Error('пустой список программ');
        const existingIds = new Set(programs.map((p) => p.meta.id));
        let savedCount = 0;
        let invalidCount = 0;
        let failedCount = 0;
        let duplicates = 0;
        let firstSaved: UserProgram | null = null;
        let firstInvalidReason = '';
        const evicted: string[] = [];
        for (const candidate of candidates) {
          const checked = checkImportedProgram(candidate);
          if (!checked.ok) {
            invalidCount += 1;
            if (!firstInvalidReason) firstInvalidReason = checked.reason;
            continue;
          }
          const prog = checked.program;
          if (existingIds.has(prog.meta.id)) {
            duplicates += 1;
            continue;
          }
          const imported = trySaveUserProgram(prog, 'Импорт JSON');
          if (!imported.ok) {
            failedCount += 1;
            continue;
          }
          if (imported.evictedIds?.length) evicted.push(...imported.evictedIds);
          existingIds.add(prog.meta.id);
          savedCount += 1;
          if (!firstSaved) {
            firstSaved = imported.programs.find((p) => p.meta.id === prog.meta.id) ?? prog;
          }
        }
        if (evicted.length) cleanupEvictedPrograms(evicted);
        refresh();
        if (savedCount === 0) {
          if (invalidCount > 0) flash('⚠ Импорт отклонён: ' + firstInvalidReason);
          else if (failedCount > 0) flash('⚠ Импорт не сохранён: нет места в хранилище');
          else if (duplicates > 0) flash(`⚠ Импорт пропущен: дубликаты id — ${duplicates}`);
          else flash('⚠ Импорт отклонён: неверный формат программы');
          return;
        }
        const rejected = invalidCount + failedCount;
        const baseMsg =
          rejected > 0
            ? `⚠ Импортировано ${savedCount}, отклонено ${rejected}` +
              (failedCount > 0 ? ' · нет места в хранилище' : ' · неверный формат или ошибки валидации')
            : isSingle && firstSaved
              ? '📥 Импортировано: ' + firstSaved.meta.title
              : `📥 Импортировано: ${savedCount} новых программ`;
        flash(baseMsg + (duplicates > 0 ? ` · пропущено дубликатов: ${duplicates}` : '') + evictedNote(evicted));
        if (isSingle && firstSaved) {
          invalidateQuickTemplateRequest();
          setPendingAutoFill(false);
          setEditorDirty(false);
          setStepOverride(null);
          setEditing(firstSaved);
        }
      } catch (err) {
        flash('⚠ Ошибка импорта: ' + (err as Error)?.message);
      }
    };
    input.click();
  };

  /** CSV/XLSX импорт: карточка сама парсит и сохраняет через trySaveUserProgram,
   *  здесь — честный тост и обновление списка «Мои программы». */
  const handleManualImport = useCallback(
    (program: UserProgram) => {
      refresh();
      flash('📥 Импортировано: ' + program.meta.title);
    },
    [refresh, flash],
  );

  /** Отмена уже созданной программы из ok-статуса импорта: перечитываем список,
   *  чтобы счётчики/строки не держали удалённую программу. */
  const handleManualImportUndone = useCallback(
    (_id: string) => {
      refresh();
      flash('↩ Импорт отменён: программа удалена');
    },
    [refresh, flash],
  );

  /** Полный бэкап планировщика: восстановлены сырые ключи (программы,
   *  чекпоинты, sidecar авто-перехода, undo-история) — перечитываем список. */
  const handleManualBackupRestored = useCallback(
    (ok: boolean) => {
      refresh();
      flash(ok ? '♻️ Бэкап восстановлен' : '⚠️ Бэкап восстановлен частично — см. сообщение в карточке');
    },
    [refresh, flash],
  );

  const commit = (note?: string, override?: UserProgram): boolean => {
    const target = override ?? editing;
    if (!target) return false;
    const blockingIssue = getProgramBlockingIssue(target);
    if (blockingIssue) {
      flash('⚠ Не сохранено: ' + blockingIssue.message);
      return false;
    }
    const saved = trySaveUserProgram(target, note);
    if (!saved.ok) {
      // Квота/приватный режим или битый формат: не показываем «Сохранено», иначе
      // правка молча потеряется.
      flash(
        saved.reason === 'invalid'
          ? '⚠ Не сохранено: программа в неверном формате'
          : '⚠ Не сохранено: нет места в хранилище — освободите данные и повторите',
      );
      return false;
    }
    // Лимит 30: вытесненные старые программы не должны оставлять сирот
    // (история правок и контрольные точки занимают квоту).
    if (saved.evictedIds?.length) cleanupEvictedPrograms(saved.evictedIds);
    let savedRecord = saved.programs.find((p) => p.meta.id === target.meta.id);
    if (!savedRecord) {
      try {
        savedRecord = loadUserPrograms().find((p) => p.meta.id === target.meta.id);
      } catch {
        savedRecord = undefined;
      }
    }
    if (override) setEditing(override);
    if (savedRecord) {
      const syncedId = savedRecord.meta.id;
      const syncedRevisions = savedRecord.meta.revisions;
      const syncedUpdatedAt = savedRecord.meta.updatedAt;
      // Функционально: не затираем текущие правки пользователя (например, onChange
      // HybridPlanPanel), синхронизируем только мета-поля сохранённой копии.
      setEditing((prev) => {
        if (!prev || prev.meta.id !== syncedId) return prev;
        return {
          ...prev,
          meta: { ...prev.meta, revisions: syncedRevisions, updatedAt: syncedUpdatedAt },
        };
      });
    }
    refresh();
    // Годовой план: если программа открыта из блока (he_annual_block_pending) —
    // вернуть изменения в блок годового плана.
    if (completeAnnualBlockImport(target)) {
      flash('✅ Сохранено · ↩ Блок годового плана обновлён' + evictedNote(saved.evictedIds));
    } else {
      flash('✅ Сохранено' + evictedNote(saved.evictedIds));
    }
    return true;
  };

  // Полный каталог программ: библиотека + женские + авторские + ББ-циклы LMS
  // (паритет с ББ-авто). Используется в обоих ветках UI.
  const originalPrograms = useOriginalPrograms();
  const allLibraryPrograms = useMemo(() => buildManualLibraryPrograms(originalPrograms), [originalPrograms]);
  // Только силовые LMS-циклы: ББ-циклы живут в ББ-вкладке как редактируемые программы.
  const plCycles = useMemo(() => getStrengthLmsCycles(), []);

  // P2.6: фильтрация + сортировка (мемо: ввод в поиск не пересчитывает тяжёлые метрики строк)
  const filteredPrograms = useMemo(() => {
    let result = programs;
    // Поиск по title
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter((p) => p.meta.title.toLowerCase().includes(q));
    }
    // Фильтр по direction
    if (filterDir !== 'all') {
      result = result.filter((p) => p.meta.direction === filterDir);
    }
    // Сортировка
    const sorted = [...result];
    if (sortBy === 'updated') sorted.sort((a, b) => (b.meta.updatedAt || '').localeCompare(a.meta.updatedAt || ''));
    else if (sortBy === 'title') sorted.sort((a, b) => a.meta.title.localeCompare(b.meta.title, 'ru'));
    else if (sortBy === 'days') sorted.sort((a, b) => a.meta.daysPerWeek - b.meta.daysPerWeek);
    return sorted;
  }, [programs, search, filterDir, sortBy]);

  // Тяжёлые метрики строк (качество плана, валидация, заполненность): считаем
  // по Map на массив programs, а не на каждый рендер панели (поиск/фильтр/тост/
  // режим выбора/сравнение не меняют programs).
  const rowMetrics = useMemo(() => {
    const map = new Map<string, ProgramRowMetrics>();
    for (const p of programs) map.set(p.meta.id, computeRowMetrics(p));
    return map;
  }, [programs]);

  // bulk-selection:start — действия пачкой над выбранными программами.
  const toggleBulkProgram = useCallback((id: string) => {
    setBulkSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);
  const exitBulkMode = useCallback(() => {
    setBulkMode(false);
    setBulkSelected([]);
  }, []);
  /** «Выбрать все» — только видимые (после поиска/фильтра) программы. */
  const toggleBulkAll = useCallback(() => {
    const visible = filteredPrograms.map((p) => p.meta.id);
    setBulkSelected((prev) => (visible.length > 0 && visible.every((id) => prev.includes(id)) ? [] : visible));
  }, [filteredPrograms]);

  /** Массовое удаление: тот же путь, что у одиночного (чекпоинты и undo-история
   *  удаляются только после того, как запись реально ушла из хранилища). */
  const removeSelectedPrograms = async () => {
    const targets = programs.filter((p) => bulkSelected.includes(p.meta.id));
    if (!targets.length) return;
    const ok = await confirm({
      title: `Удалить ${ruCount(targets.length, RU_PROGRAMS)} безвозвратно?`,
      message: 'Контрольные точки и история правок этих программ тоже удалятся. Это действие нельзя отменить.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const failed: string[] = [];
    let removed = 0;
    for (const target of targets) {
      const res = deleteUserProgramChecked(target.meta.id);
      if (!res.ok || programStillExists(res.programs, target.meta.id)) {
        failed.push(target.meta.id);
        continue;
      }
      removeCheckpointsForProgram(target.meta.id);
      try {
        clearHistoryFor(target.meta.id, localStorage);
      } catch {
        /* приватный режим — чистить нечего */
      }
      removed += 1;
    }
    setBulkSelected(failed);
    refresh();
    if (failed.length > 0) {
      flash(`⚠ Удалено ${removed}, не удалось ${failed.length}: хранилище недоступно`);
    } else {
      setBulkMode(false);
      flash(`🗑 Удалено ${ruCount(removed, RU_PROGRAMS)}`);
    }
  };

  /** Экспорт выбранных — тот же формат и путь сохранения, что у «Экспорт всех». */
  const exportSelectedPrograms = async () => {
    if (exportBusy) return;
    const selected = programs.filter((p) => bulkSelected.includes(p.meta.id));
    if (!selected.length) return;
    setExportBusy('selected');
    try {
      const json = JSON.stringify(selected, null, 2);
      const outcome = await saveTextFileApk(
        'bodybuildhealth-programs-selected-' + localIsoDate() + '.json',
        json,
        'application/json;charset=utf-8',
      );
      reportExport(outcome, `📤 Экспортировано ${ruCount(selected.length, RU_PROGRAMS)}`);
    } catch {
      flash('⚠ Не удалось экспортировать выбранные программы');
    } finally {
      setExportBusy(null);
    }
  };
  // bulk-selection:end

  // ── Шаг 3 «Итог»: сводка, валидация, метрики и финальное сохранение ──
  // Тяжёлые расчёты «Итога» — в мемо по [editing, mstep]: ввод в контролируемые
  // поля (час/длительность ICS) не пересчитывает план. Пока шаг не открыт
  // (например, идёт правка в редакторе), мемо возвращает null без расчётов.
  const finalSummary = useMemo(() => {
    if (!editing || mstep !== 'final') return null;
    const p = editing;
    const dir = p.meta.direction;
    const issues = validateProgram(p);
    const errCount = issues.filter((i) => i.level === 'error').length;
    const warnCount = issues.filter((i) => i.level === 'warning').length;
    // Качество плана — один раз: используется и в бейдже сводки, и в чек-листе.
    let quality: ReturnType<typeof computePlanQualityFor> | null = null;
    let qualityThrew = false;
    try {
      quality = computePlanQualityFor(p, p.meta.level);
    } catch {
      qualityThrew = true;
    }
    // Метрики BB-плана (пиковая неделя): объём/тяж-памп/RIR/перегруз по MRV.
    const bbMetrics =
      dir === 'bb' && p.bb?.weeks?.length
        ? (() => {
            try {
              const single = p.bb!.weeks!.map((w) => userWeekToBBPlan(w, p.meta.level));
              const first = single[0];
              const merged: BBPlan = {
                pattern: first.pattern,
                weeks: single.map((pl) => pl.weeks[0]),
                rotationMuscleVolume: first.rotationMuscleVolume,
                rationale: first.rationale,
                level: p.meta.level,
              };
              return calcBBPlanMetrics(merged);
            } catch {
              return null;
            }
          })()
        : null;
    const totalExercises = programExerciseCount(p);
    const overMrv = (bbMetrics?.perMuscle ?? []).filter((m) => m.status === 'exceeding_mrv').length;
    const belowMev = (bbMetrics?.perMuscle ?? []).filter((m) => m.status === 'below_mev').length;
    return { issues, errCount, warnCount, quality, qualityThrew, bbMetrics, totalExercises, overMrv, belowMev };
  }, [editing, mstep]);

  const renderFinalStep = () => {
    if (!editing || !finalSummary) return null;
    const p = editing;
    const dir = p.meta.direction;
    const { issues, errCount, warnCount, quality, qualityThrew, bbMetrics, totalExercises, overMrv, belowMev } =
      finalSummary;
    return (
      <div
        className="manual-constructor manual-final ath-scope"
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        {/* Сводка программы */}
        <div style={{ ...CARD, padding: 12, borderLeft: `3px solid ${DIR_COLOR[dir]}` }}>
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}
          >
            <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{p.meta.title}</span>
            {quality && <ScoreBadge score={quality.score} grade={quality.grade} />}
            <span style={{ fontSize: 11, fontWeight: 700, color: DIR_COLOR[dir] }}>
              {dir === 'bb' ? '💪 ' : dir === 'pl' ? '🏆 ' : '⚡ '}
              {DIR_LABEL[dir]} · {SOURCE_LABEL[p.meta.source] ?? p.meta.source}
            </span>
          </div>
          <div style={{ fontSize: 11, color: DIM, marginTop: 4, lineHeight: 1.5 }}>
            🎯 {goalLabelOf(p.meta.goal)} · 📶 {LEVEL_OPTS.find((l) => l.id === p.meta.level)?.label ?? p.meta.level} ·
            🗓 {p.meta.daysPerWeek} дн/нед × {p.meta.weeks} нед
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {dir === 'bb' && bbMetrics && (
              <>
                <span style={finalBadge('rgba(0,230,138,0.12)', 'rgba(0,230,138,0.3)', '#00e68a')}>
                  📦 Сетов: {bbMetrics.totalSets}
                </span>
                <span style={finalBadge('rgba(96,165,250,0.12)', 'rgba(96,165,250,0.3)', '#93c5fd')}>
                  🏋️ Тяж {Math.round(bbMetrics.тяжPct * 100)}% · 💧 Памп {Math.round(bbMetrics.пампPct * 100)}%
                </span>
                <span style={finalBadge('rgba(167,139,250,0.12)', 'rgba(167,139,250,0.3)', '#c4b5fd')}>
                  RIR {bbMetrics.avgRir.toFixed(1)}
                </span>
                {overMrv > 0 && (
                  <span style={finalBadge('rgba(239,68,68,0.12)', 'rgba(239,68,68,0.35)', '#ef4444')}>
                    ⚠ {overMrv} выше MRV
                  </span>
                )}
                {belowMev > 0 && (
                  <span style={finalBadge('rgba(59,130,246,0.12)', 'rgba(59,130,246,0.35)', '#60a5fa')}>
                    {belowMev} ниже MEV
                  </span>
                )}
              </>
            )}
            <span style={finalBadge('rgba(255,255,255,0.06)', 'rgba(255,255,255,0.12)', '#fff')}>
              📝 Упражнений: {totalExercises}
            </span>
          </div>
          {dir === 'bb' &&
            p.bb?.weeks?.[0] &&
            (() => {
              const w1 = p.bb.weeks[0];
              const days = w1.sessions.map(
                (s, i) =>
                  `${TRAINING_DAY_NAMES[sessionDayOfWeek(s, i)]} ${s.name || 'День ' + (i + 1)} (${s.blocks.filter((b) => b.exerciseName).length} упр.)`,
              );
              if (days.length === 0) return null;
              return (
                <div
                  style={{
                    fontSize: 10,
                    color: DIM,
                    marginTop: 8,
                    lineHeight: 1.5,
                    display: 'flex',
                    gap: 4,
                    flexWrap: 'wrap',
                    alignItems: 'baseline',
                  }}
                >
                  <b style={{ color: DIM_STRONG }}>🗓 Неделя 1:</b>
                  {days.map((d, i) => (
                    <span key={i} style={finalBadge('rgba(255,255,255,0.05)', 'rgba(255,255,255,0.1)', '#fff')}>
                      {d}
                    </span>
                  ))}
                </div>
              );
            })()}
          {dir === 'pl' &&
            p.pl &&
            (() => {
              const isCustom = !p.pl!.sourceCycleId && !!p.pl!.customWeeks?.length;
              if (isCustom) {
                const w1 = p.pl!.customWeeks![0];
                const days = (w1?.days ?? []).map(
                  (d, i) => `${d.name || 'День ' + (i + 1)} (${(d.exercises ?? []).filter((e) => e.name).length} упр.)`,
                );
                if (days.length === 0) return null;
                return (
                  <div
                    style={{
                      fontSize: 10,
                      color: DIM,
                      marginTop: 8,
                      lineHeight: 1.5,
                      display: 'flex',
                      gap: 4,
                      flexWrap: 'wrap',
                      alignItems: 'baseline',
                    }}
                  >
                    <b style={{ color: DIM_STRONG }}>🗓 Неделя 1 (PL):</b>
                    {days.map((d, i) => (
                      <span
                        key={i}
                        style={finalBadge('rgba(167,139,250,0.08)', 'rgba(167,139,250,0.15)', 'rgba(167,139,250,0.9)')}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                );
              }
              const cyc = p.pl!.sourceCycleId ? `Цикл ${p.pl!.sourceCycleId}` : 'Цикл не выбран';
              const wm = p.pl!.workMax;
              return (
                <div style={{ fontSize: 10, color: DIM, marginTop: 8, lineHeight: 1.5 }}>
                  <b style={{ color: DIM_STRONG }}>🏆 {cyc}</b> · ПМ {wm.squat ?? '—'}/{wm.bench ?? '—'}/
                  {wm.dead ?? '—'} кг · {ruCount(p.pl!.schedule.length, RU_SESSIONS)}
                </div>
              );
            })()}
          {dir === 'hybrid' &&
            p.hybrid &&
            (() => {
              const bb = p.hybrid!.bbWeeks?.[0];
              const pl = p.hybrid!.plRef?.sourceCycleId ? `ПЛ ${p.hybrid!.plRef.sourceCycleId}` : 'ПЛ —';
              if (!bb)
                return (
                  <div style={{ fontSize: 10, color: DIM, marginTop: 8 }}>
                    <b style={{ color: DIM_STRONG }}>⚡ Hybrid:</b> {pl} · ББ недель {p.hybrid!.bbWeeks?.length ?? 0}
                  </div>
                );
              const days = bb.sessions.map(
                (s, i) =>
                  `${s.name || 'День ' + (i + 1)} (${(s.blocks ?? []).filter((b) => b.exerciseName).length} упр.)`,
              );
              return (
                <div
                  style={{
                    fontSize: 10,
                    color: DIM,
                    marginTop: 8,
                    lineHeight: 1.5,
                    display: 'flex',
                    gap: 4,
                    flexWrap: 'wrap',
                    alignItems: 'baseline',
                  }}
                >
                  <b style={{ color: DIM_STRONG }}>⚡ Hybrid Неделя 1:</b> {pl} ·{' '}
                  {days.map((d, i) => (
                    <span
                      key={i}
                      style={finalBadge('rgba(59,130,246,0.08)', 'rgba(59,130,246,0.15)', 'rgba(59,130,246,0.9)')}
                    >
                      {d}
                    </span>
                  ))}
                </div>
              );
            })()}
        </div>

        {/* Валидация — кликабельные исправления */}
        {(() => {
          if (issues.length === 0) {
            return (
              <div
                style={{
                  ...CARD,
                  padding: 12,
                  borderLeft: '3px solid #22c55e',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  background: 'var(--ok-soft, rgba(46,213,115,0.14))',
                }}
              >
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: '#22c55e',
                    color: 'var(--text, #f8fafc)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 14,
                    fontWeight: 900,
                  }}
                >
                  ✓
                </span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#22c55e' }}>Программа валидна</div>
                  <div style={{ fontSize: 10, color: DIM }}>
                    Ошибок и предупреждений нет — можно сохранять и отправлять к выполнению.
                  </div>
                </div>
              </div>
            );
          }
          const color = errCount > 0 ? '#ef4444' : '#f59e0b';
          const icon = errCount > 0 ? '🚫' : '⚠️';
          const fixFor = (code: string) => {
            if (
              code === 'NO_TITLE' ||
              code === 'BAD_DAYS' ||
              code === 'BAD_WEEKS' ||
              code === 'DAYS_MISMATCH' ||
              code === 'NO_DELOAD'
            )
              return { label: 'К параметрам →', action: () => goToEditorAtStep('params') };
            if (code === 'NO_WEEKS' || code === 'NO_EXERCISES' || code === 'MRV_EXCEED')
              return { label: 'К неделям →', action: () => goToEditorAtStep('weeks') };
            if (code.startsWith('HYBRID') || code === 'NO_CYCLE')
              return { label: 'Настроить →', action: () => goToEditorAtStep('weeks') };
            return null;
          };
          return (
            <div role="alert" style={{ ...CARD, padding: 10, borderLeft: `3px solid ${color}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color, marginBottom: 6 }}>
                {icon}{' '}
                {errCount > 0
                  ? `${errCount} ошибк${errCount === 1 ? 'а' : 'и'}`
                  : `${warnCount} предупреждени${warnCount === 1 ? 'е' : 'я'}`}{' '}
                валидации — нажмите чтобы исправить
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {issues.slice(0, 8).map((iss, i) => {
                  const fix = fixFor(iss.code);
                  return (
                    <div
                      key={i}
                      style={{
                        fontSize: 10,
                        color: iss.level === 'error' ? '#fca5a5' : '#fbbf24',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 7px',
                        borderRadius: 8,
                        background: iss.level === 'error' ? 'rgba(239,68,68,0.06)' : 'rgba(245,158,11,0.06)',
                        border: `1px solid ${iss.level === 'error' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)'}`,
                      }}
                    >
                      <span style={{ fontWeight: 800, width: 14, textAlign: 'center' }}>
                        {iss.level === 'error' ? '✕' : '!'}
                      </span>
                      <span style={{ flex: 1 }}>{iss.message}</span>
                      <span style={{ color: DIM, fontSize: 9 }}>{iss.code}</span>
                      {fix && (
                        <button
                          onClick={fix.action}
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: `1px solid ${color}55`,
                            background: color + '18',
                            color,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fix.label}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {issues.length > 8 && (
                <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>…и ещё {issues.length - 8}</div>
              )}
            </div>
          );
        })()}

        {/* Чек-лист качества — что нужно для качественного итога (видно всем, 1 клик — вернуться в Редактор) */}
        {(() => {
          if (qualityThrew) return null;
          try {
            const q = quality;
            const hasTitle = !!(p.meta.title && p.meta.title.trim().length >= 3);
            // Сводка по направлению — тот же источник, что «Что дальше?» в редакторе:
            // bb/arm/combat weeks, hybrid.bbWeeks (+ цикл), pl customWeeks/sourceCycleId.
            const guide = buildEditorGuide(p);
            const hasWeeks = guide.hasWeeks;
            const hasEmpty = guide.hasEmptySession;
            const hasDeload = p.meta.weeks < 6 || guide.hasDeload;
            const daysOk = !p.bb || (p.bb.weeks[0]?.sessions.length ?? 0) === p.meta.daysPerWeek;
            const volumeOk = q ? q.perMuscle.every((m) => m.status === 'ok' || m.status === 'high') : true;
            const checks = [
              {
                ok: hasTitle,
                label: 'Название',
                hint: hasTitle ? '✓' : 'Укажите название',
                go: () => goToEditorAtStep('params'),
              },
              {
                ok: hasWeeks && !hasEmpty,
                warn: hasEmpty,
                label: 'Наполнение',
                hint: !hasWeeks ? 'Нет недель' : hasEmpty ? 'Есть пустые тренировки' : 'Все тренировки заполнены',
                go: () => goToEditorAtStep('weeks'),
              },
              {
                ok: volumeOk,
                label: 'Объём',
                hint: q ? `${q.score}/100 ${q.grade}` : 'Нет данных',
                go: () => goToEditorAtStep('weeks'),
              },
              {
                ok: hasDeload,
                label: 'Делод',
                hint: hasDeload ? 'Есть' : 'Рекомендуется для ' + p.meta.weeks + ' нед',
                go: () => goToEditorAtStep('weeks'),
              },
              {
                ok: daysOk,
                label: 'Дни',
                hint: daysOk
                  ? '✓ ' + p.meta.daysPerWeek + 'д/нед'
                  : '⚠ ' + p.meta.daysPerWeek + 'д/нед ↔ ' + (p.bb?.weeks[0]?.sessions.length ?? 0),
                go: () => goToEditorAtStep('params'),
              },
            ];
            const okCnt = checks.filter((c) => (c as any).ok).length;
            const pct = Math.round((okCnt / checks.length) * 100);
            const col = pct >= 80 ? '#22c55e' : pct >= 50 ? '#f59e0b' : '#ef4444';
            return (
              <div
                style={{
                  ...CARD,
                  padding: 10,
                  borderLeft: `3px solid ${col}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: col }}>
                    ✅ Чек-лист качества — {okCnt}/{checks.length} · {pct}%
                  </span>
                  <span style={{ fontSize: 10, color: DIM }}>
                    {pct >= 80 ? 'готово' : 'вернитесь в Редактор чтобы исправить'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {checks.map((c) => (
                    <div
                      key={(c as any).label}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 6px',
                        borderRadius: 6,
                        background: (c as any).ok ? 'rgba(34,197,94,0.06)' : 'rgba(239,68,68,0.06)',
                        border: `1px solid ${(c as any).ok ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}`,
                      }}
                    >
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 8,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 800,
                          background: (c as any).ok ? '#22c55e' : '#ef4444',
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        {(c as any).ok ? '✓' : '✕'}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: (c as any).ok ? '#22c55e' : '#ef4444',
                          minWidth: 70,
                        }}
                      >
                        {(c as any).label}
                      </span>
                      <span style={{ fontSize: 11, color: DIM_STRONG, flex: 1 }}>{(c as any).hint}</span>
                      {!(c as any).ok && (
                        <button
                          onClick={(c as any).go}
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(239,68,68,0.22)',
                            background: 'rgba(239,68,68,0.08)',
                            color: 'var(--danger, #ef4444)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Исправить →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          } catch {
            return null;
          }
        })()}

        {/* Действия — иерархия: primary save + secondary nav + export card */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            style={{
              ...BTN,
              width: '100%',
              minHeight: 52,
              fontSize: 13,
              fontWeight: 800,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: 'var(--accent-contrast, #06281c)',
              boxShadow: 'none',
            }}
            onClick={() => {
              if (commit('Сборка завершена')) closeEditor();
            }}
          >
            💾 Сохранить и завершить
          </button>
          <div style={{ fontSize: 10, color: DIM, textAlign: 'center', lineHeight: 1.4 }}>
            Сохранит в локальное хранилище · появится в списке · можно отправить к выполнению
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button style={{ ...BTN_GHOST, minHeight: 40, fontSize: 11 }} onClick={() => setMstep('editor')}>
              ← Назад к редактору
            </button>
            <button
              style={{
                ...BTN_GHOST,
                minHeight: 40,
                fontSize: 11,
                borderColor: 'rgba(239,68,68,0.22)',
                color: 'var(--danger, #ef4444)',
              }}
              onClick={closeEditor}
            >
              ✕ К списку без сохр.
            </button>
          </div>
          <div style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>📤 Экспорт и шаринг</span>
              <span style={{ fontSize: 10, color: DIM }}>JSON · ICS · буфер</span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ fontSize: 10, color: DIM, display: 'flex', alignItems: 'center', gap: 4 }}>
                ⏰ Час{' '}
                <input
                  type="number"
                  inputMode="numeric"
                  aria-label="Час начала тренировки"
                  value={icsHourDraft}
                  min={6}
                  max={22}
                  onChange={(e) => setIcsHourDraft(e.target.value)}
                  onBlur={() => {
                    const v = clampIntInput(icsHourDraft, 6, 22, icsHour);
                    setIcsHour(v);
                    setIcsHourDraft(String(v));
                  }}
                  style={{
                    width: 50,
                    padding: '4px 6px',
                    fontSize: 11,
                    minHeight: 32,
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'rgba(0,0,0,0.25)',
                    color: 'var(--text, #f8fafc)',
                  }}
                />
              </label>
              <label style={{ fontSize: 10, color: DIM, display: 'flex', alignItems: 'center', gap: 4 }}>
                ⏱ Мин{' '}
                <input
                  type="number"
                  inputMode="numeric"
                  aria-label="Длительность тренировки, минут"
                  value={icsDurDraft}
                  min={30}
                  max={180}
                  step={15}
                  onChange={(e) => setIcsDurDraft(e.target.value)}
                  onBlur={() => {
                    const v = clampIntInput(icsDurDraft, 30, 180, icsDur);
                    setIcsDur(v);
                    setIcsDurDraft(String(v));
                  }}
                  style={{
                    width: 60,
                    padding: '4px 6px',
                    fontSize: 11,
                    minHeight: 32,
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'rgba(0,0,0,0.25)',
                    color: 'var(--text, #f8fafc)',
                  }}
                />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              <button
                aria-label="📋 В буфер"
                style={{ ...CARD_BTN, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                onClick={() => copyProgramToClipboard(p)}
              >
                <span aria-hidden style={{ fontSize: 16 }}>
                  📋
                </span>
                <span aria-hidden style={{ fontSize: 11, fontWeight: 700 }}>
                  В буфер
                </span>
                <span aria-hidden style={{ fontSize: 9, color: DIM }}>
                  текст
                </span>
                <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
                  📋 В буфер
                </span>
              </button>
              <button
                style={{ ...CARD_BTN, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                disabled={exportBusy !== null}
                onClick={async () => {
                  if (exportBusy) return;
                  setExportBusy('json');
                  try {
                    const json = JSON.stringify(p, null, 2);
                    const outcome = await saveTextFileApk(
                      programExportBaseName(p.meta.title) + '.json',
                      json,
                      'application/json;charset=utf-8',
                    );
                    reportExport(outcome, '📤 JSON сохранён');
                  } catch {
                    flash('⚠ Не удалось экспортировать JSON');
                  } finally {
                    setExportBusy(null);
                  }
                }}
              >
                <span style={{ fontSize: 16 }}>📄</span>
                <span style={{ fontSize: 11, fontWeight: 700 }}>JSON</span>
                <span style={{ fontSize: 9, color: DIM }}>файл</span>
              </button>
              <button
                style={{ ...CARD_BTN, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                disabled={exportBusy !== null}
                onClick={async () => {
                  if (exportBusy) return;
                  if (p.meta.direction === 'pl' && p.pl?.sourceCycleId && !getReferencedCycle(p)) {
                    flash('⚠ Цикл не найден — календарь собрать не из чего');
                    return;
                  }
                  const hour = clampIntInput(icsHourDraft, 6, 22, icsHour);
                  const duration = clampIntInput(icsDurDraft, 30, 180, icsDur);
                  setIcsHour(hour);
                  setIcsDur(duration);
                  setIcsHourDraft(String(hour));
                  setIcsDurDraft(String(duration));
                  setExportBusy('ics');
                  try {
                    const ics = buildProgramIcs(p, undefined, { startHour: hour, durationMin: duration });
                    const outcome = await downloadIcs(programExportBaseName(p.meta.title) + '.ics', ics);
                    reportExport(outcome, '📅 ICS сохранён');
                  } catch {
                    flash('⚠ Не удалось собрать ICS');
                  } finally {
                    setExportBusy(null);
                  }
                }}
              >
                <span style={{ fontSize: 16 }}>📅</span>
                <span style={{ fontSize: 11, fontWeight: 700 }}>ICS</span>
                <span style={{ fontSize: 9, color: DIM }}>календарь</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (editing) {
    const _mstepIdx = MSTEP_LIST.indexOf(mstep);
    const _mstepLabel = MSTEP_LABELS[mstep];
    if (mstep === 'final') {
      return (
        <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <ManualStickyTop innerRef={stickyHeadRef}>
            <ManualHeader
              title={`✋ Ручной конструктор — ${editing.meta.title || 'Программа'}`}
              subtitle={`${DIR_LABEL[editing.meta.direction] ?? editing.meta.direction} · ${goalLabelOf(editing.meta.goal)} · ${LEVEL_OPTS.find((l) => l.id === editing.meta.level)?.label ?? editing.meta.level} · ${editing.meta.daysPerWeek} дн/нед × ${editing.meta.weeks} нед`}
              progress={{ current: _mstepIdx + 1, total: MSTEP_LIST.length, label: _mstepLabel }}
              chips={[
                {
                  label: DIR_LABEL[editing.meta.direction] ?? editing.meta.direction,
                  color: DIR_COLOR[editing.meta.direction],
                },
                { label: editing.meta.level, color: 'var(--text, #f8fafc)' },
              ]}
            />
            {renderMstepNav()}
          </ManualStickyTop>
          {renderFinalStep()}
          {toast && <ManualToast text={toast} />}
        </div>
      );
    }
    return (
      <div
        ref={rootRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          ...({ '--manual-sticky-h': `${stickyHeadH}px` } as React.CSSProperties),
        }}
      >
        <ManualStickyTop innerRef={stickyHeadRef}>
          <ManualHeader
            title={`✋ Ручной конструктор — ${editing.meta.title || 'Программа'}`}
            subtitle={`${DIR_LABEL[editing.meta.direction] ?? editing.meta.direction} · ${goalLabelOf(editing.meta.goal)} · ${LEVEL_OPTS.find((l) => l.id === editing.meta.level)?.label ?? editing.meta.level} · ${editing.meta.daysPerWeek} дн/нед × ${editing.meta.weeks} нед`}
            progress={{ current: _mstepIdx + 1, total: MSTEP_LIST.length, label: _mstepLabel }}
            chips={[
              {
                label: DIR_LABEL[editing.meta.direction] ?? editing.meta.direction,
                color: DIR_COLOR[editing.meta.direction],
              },
              { label: editing.meta.level, color: 'var(--text, #f8fafc)' },
            ]}
          />
          {renderMstepNav()}
        </ManualStickyTop>
        <ProgramEditor
          program={editing}
          onChange={onEditChange}
          onReplace={setEditing}
          onSave={commit}
          onBack={closeEditor}
          onNext={() => {
            setPendingAutoFill(false);
            setMstep('final');
          }}
          mode={manualMode}
          onMode={setManualMode}
          autoFillOnMount={pendingAutoFill}
          onAutoFillDone={() => setPendingAutoFill(false)}
          onDirtyChange={setEditorDirty}
          stepOverride={stepOverride}
          onStepOverrideApplied={() => setStepOverride(null)}
          onExitHandlerChange={registerEditorExitHandler}
        />
        {toast && <ManualToast text={toast} />}
      </div>
    );
  }

  // P3 — Empty-state: если ни одной программы, показать яркий CTA (5 крупных кнопок)
  // P15: Шаблоны быстрого старта — единый список из ProgramQuickTemplates.tsx.
  // Применить быстрый шаблон: создать UserProgram с реальным контентом (не пустышку).
  // Для ББ — autodraftBBPlan генерирует недели/сессии/блоки/упражнения с весами.
  // Для ПЛ — подбирается силовой LMS-цикл под уровень/дни, заполняется customWeeks.
  // Для Powerbuilder — и то и другое.
  const applyQuickTemplate = async (tpl: QuickTemplate) => {
    // Двойной тап по плиткам не запускает две сборки параллельно.
    if (quickBusyRef.current) return;
    const reqId = quickReqRef.current + 1;
    quickReqRef.current = reqId;
    quickBusyRef.current = tpl.id;
    setQuickTemplateBusy(tpl.id);
    const openTemplateProgram = (program: UserProgram) => {
      setPendingAutoFill(false);
      setEditorDirty(false);
      setStepOverride(null);
      setEditing(program);
    };
    const prof = loadTrainingProfile();
    try {
      const program = await buildQuickTemplateProgram(tpl, prof);
      // Пока шла сборка, пользователь мог открыть другую программу/шаблон —
      // поздний результат не должен перетирать его выбор.
      if (!isLatestQuickTemplateRequest(reqId, quickReqRef.current)) return;
      openTemplateProgram(program);
      if (tpl.dir === 'bb') {
        const totalEx =
          program.bb?.weeks?.reduce((s, w) => s + w.sessions.reduce((ss, sess) => ss + sess.blocks.length, 0), 0) ?? 0;
        flash('🚀 ' + tpl.title + ' — готово: ' + program.bb?.weeks.length + ' нед, ' + totalEx + ' упр');
      } else if (tpl.dir === 'pl') {
        const cycleId = program.pl?.sourceCycleId || '';
        const cycle = cycleId ? getStrengthLmsCycles().find((c) => c.meta.id === cycleId) : undefined;
        flash('🏆 ' + tpl.title + (cycle ? ' — цикл «' + cycle.meta.title + '»' : ' — цикл не подобран'));
      } else if (tpl.dir === 'arm') {
        flash('🚀 ' + tpl.title + ' — готово');
      } else {
        const cycleId = program.hybrid?.plRef?.sourceCycleId || '';
        const cycle = cycleId ? getStrengthLmsCycles().find((c) => c.meta.id === cycleId) : undefined;
        const bbDays = hybridDaySplit(tpl.days).bbDays;
        flash(
          '⚡ ' +
            tpl.title +
            (cycle ? ' — ПЛ «' + cycle.meta.title + '» + ББ ' + bbDays + 'д/нед' : ' — цикл не подобран'),
        );
      }
    } catch (err) {
      if (!isLatestQuickTemplateRequest(reqId, quickReqRef.current)) return;
      // Fallback: пустой скелет с тем же мета
      const p = createBlank(tpl.dir);
      p.meta.title = tpl.title;
      p.meta.goal = tpl.goal;
      p.meta.level = tpl.level;
      p.meta.daysPerWeek = tpl.days;
      p.meta.weeks = tpl.weeks;
      if (tpl.dir === 'arm' && p.arm) {
        p.arm.weeks = buildArmSkeleton(tpl.days, tpl.weeks);
        p.arm.microcycleTemplate = {
          daySlots:
            p.arm.weeks[0]?.sessions.map((session, index) => ({ day: index + 1, label: session.name, muscles: [] })) ??
            [],
        };
      }
      openTemplateProgram(p);
      flash('⚠ ' + tpl.title + ' — заполните упражнения в редакторе (авто-сборка не удалась)');
    } finally {
      if (isLatestQuickTemplateRequest(reqId, quickReqRef.current)) {
        quickBusyRef.current = null;
        setQuickTemplateBusy(null);
      }
    }
  };

  // P15.1: поиск/фильтр быстрых шаблонов — один расчёт для пустого хаба и списка.
  const resetQuickTplFilters = () => {
    setQuickTplDir('all');
    setQuickTplQuery('');
    setQuickTplOnlyRecommended(false);
  };
  const quickTplProf = (() => {
    try {
      return loadTrainingProfile();
    } catch {
      return { level: 'intermediate', daysPerWeek: 4 } as any;
    }
  })();
  const hasActiveQuickFilters = quickTplDir !== 'all' || quickTplQuery.trim() !== '' || quickTplOnlyRecommended;
  const quickTemplatesFound = hasActiveQuickFilters
    ? filterQuickTemplates(QUICK_TEMPLATES, {
        dir: quickTplDir,
        query: quickTplQuery,
        onlyRecommended: quickTplOnlyRecommended,
        prof: quickTplProf,
      })
    : QUICK_TEMPLATES;

  if (programs.length === 0) {
    return (
      <div
        ref={rootRef}
        className="manual-constructor ath-scope"
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <ManualStickyTop innerRef={stickyHeadRef}>
          <ManualHeader
            title="✋ Ручной конструктор"
            subtitle={
              'Соберите программу с нуля, клонируйте из библиотеки ' +
              allLibraryPrograms.length +
              ' шаблонов или подключите LMS-цикл ' +
              plCycles.length +
              '.'
            }
            info={UNIFIED_CONSTRUCTOR_HINT}
            chips={[
              { label: allLibraryPrograms.length + ' шаблонов', color: 'var(--accent, #00e68a)' },
              { label: ruCount(plCycles.length, RU_CYCLES), color: 'var(--accent-purple, #a78bfa)' },
              {
                label: '✋ Единый конструктор',
                color: ACCENT,
                title: UNIFIED_CONSTRUCTOR_HINT,
                active: unifiedOpen,
                ariaLabel: 'Что значит единый конструктор',
                onClick: () => setUnifiedOpen((v) => !v),
              },
            ]}
          />
          <div className="manual-head-tools" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <div style={{ flex: '1 1 auto', minWidth: 0 }}>{renderMstepNav()}</div>
            <button
              type="button"
              data-manual-onboard-reopen="1"
              aria-label="Показать инструкцию снова"
              title="Показать инструкцию снова"
              onClick={reopenOnboarding}
              style={{
                ...BTN_GHOST,
                flex: '0 0 44px',
                width: 44,
                minWidth: 44,
                minHeight: 44,
                padding: 0,
                fontSize: 16,
                fontWeight: 900,
                lineHeight: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ?
            </button>
          </div>
        </ManualStickyTop>

        <ManualOnboarding
          open={onboardingOpen}
          expanded={onboardingExpanded}
          libraryCount={allLibraryPrograms.length}
          cyclesLabel={ruCount(plCycles.length, RU_CYCLES)}
          onToggle={() => setOnboardingExpanded((v) => !v)}
          onDismiss={dismissOnboarding}
        />

        <ManualUnifiedNote open={unifiedOpen} />

        <div className="manual-actions" style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: 10, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3, fontWeight: 700 }}>
            🆕 Создать новую
          </span>
          <ManualCreateRow onNew={startCreate} />
          <div style={MANUAL_ACTION_ROW}>
            <button
              type="button"
              className="manual-action-btn"
              data-manual-action="wizard"
              style={{
                ...MANUAL_ACTION_BTN,
                minHeight: 44,
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px dashed rgba(167,139,250,0.35)',
                color: 'var(--accent-purple, #a78bfa)',
                boxShadow: 'none',
              }}
              title="Визард: программа по цели и уровню за 30 секунд"
              onClick={() => {
                openWizard();
                setWizardStep(1);
              }}
            >
              <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                🪄
              </span>
              <span style={MANUAL_ACTION_LABEL}>Визард</span>
            </button>
            <button
              type="button"
              className="manual-action-btn"
              data-manual-action="import-json"
              style={{
                ...MANUAL_ACTION_BTN,
                minHeight: 44,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                color: 'var(--accent, #00e68a)',
                boxShadow: 'none',
              }}
              title="Импортировать программу из JSON файла"
              onClick={handleImportJson}
            >
              <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                📥
              </span>
              <span style={MANUAL_ACTION_LABEL}>Импорт JSON</span>
            </button>
          </div>
        </div>

        {/* Быстрый старт — ДО импорта/бэкапа: это главный путь «1 клик до
            программы», а карточки импорта/бэкапа нужны раз в жизни. Раньше
            плитки уезжали под нижнюю навигацию на 411 dp. */}
        {(() => {
          const visible = hasActiveQuickFilters
            ? quickTemplatesFound
            : emptyQuickExpanded
              ? QUICK_TEMPLATES
              : QUICK_TEMPLATES.slice(0, 4);
          return (
            <div
              className="manual-quick"
              data-manual-quick="empty"
              style={{
                ...CARD,
                padding: 10,
                borderLeft: '3px solid #00e68a',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: 'var(--accent, #00e68a)',
                    flex: 1,
                    minWidth: 0,
                    ...ONE_LINE,
                  }}
                >
                  🚀 Быстрый старт
                </span>
                <span style={{ fontSize: 10, color: DIM, whiteSpace: 'nowrap' }}>
                  {QUICK_TEMPLATES.length} шаблонов
                </span>
                {!hasActiveQuickFilters && (
                  <button
                    type="button"
                    style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 44, flexShrink: 0 }}
                    title="Показать все шаблоны быстрого старта"
                    onClick={() => setEmptyQuickExpanded((v) => !v)}
                  >
                    {emptyQuickExpanded ? 'Скрыть' : 'Ещё ' + (QUICK_TEMPLATES.length - 4)}
                  </button>
                )}
              </div>
              <QuickTemplateFilters
                dir={quickTplDir}
                query={quickTplQuery}
                onlyRecommended={quickTplOnlyRecommended}
                filteredCount={quickTemplatesFound.length}
                totalCount={QUICK_TEMPLATES.length}
                hasActiveFilter={hasActiveQuickFilters}
                onDirChange={setQuickTplDir}
                onQueryChange={setQuickTplQuery}
                onOnlyRecommendedChange={setQuickTplOnlyRecommended}
              />
              {visible.length === 0 ? (
                <QuickTemplatesEmptyState onReset={resetQuickTplFilters} />
              ) : (
                <div
                  className="manual-quick-grid"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}
                >
                  {visible.map((tpl) => (
                    <ManualQuickTile
                      key={tpl.id}
                      tpl={tpl}
                      recommended={isQuickTemplateRecommended(tpl, quickTplProf)}
                      levelLabel={LEVEL_OPTS.find((l) => l.id === tpl.level)?.label ?? tpl.level}
                      onApply={() => void applyQuickTemplate(tpl)}
                      disabled={quickTemplateBusy !== null}
                      busy={quickTemplateBusy === tpl.id}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        <ManualImportCard
          onImported={handleManualImport}
          onImportUndone={handleManualImportUndone}
          status={manualImportStatus}
          onStatusChange={setManualImportStatus}
        />
        <ManualBackupCard
          onRestored={handleManualBackupRestored}
          status={manualBackupStatus}
          onStatusChange={setManualBackupStatus}
        />

        <div className="manual-load" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 10, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3, fontWeight: 700 }}>
            📥 Загрузить для правки — карточки
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <button
              className="manual-load-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 3,
                padding: '12px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                color: 'var(--text, #f8fafc)',
                minHeight: 64,
                boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
                textAlign: 'left',
              }}
              onClick={() => setPickerOpen('bb')}
            >
              <span style={{ fontSize: 16 }}>🔍</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>Библиотека</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                {allLibraryPrograms.length} программ · клон
              </span>
            </button>
            <button
              className="manual-load-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 3,
                padding: '12px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'rgba(167,139,250,0.14)',
                border: '1px solid rgba(167,139,250,0.22)',
                color: 'var(--text, #f8fafc)',
                minHeight: 64,
                boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
                textAlign: 'left',
              }}
              onClick={() => setPickerOpen('pl')}
            >
              <span style={{ fontSize: 16 }}>📥</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>LMS-цикл</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                {plCycles.length} ПЛ-циклов · immutable
              </span>
            </button>
          </div>
        </div>

        {toast && <ManualToast text={toast} />}

        {/* P2.1: Визард создания программы (модал для пустого состояния) */}
        {wizardOpen && (
          <ManualProgramWizard
            open={wizardOpen}
            step={wizardStep}
            direction={wizardDir}
            goal={wizardGoal}
            level={wizardLevel}
            days={wizardDays}
            weeks={wizardWeeks}
            pro={manualMode === 'pro'}
            onClose={closeWizard}
            onStep={setWizardStep}
            onDirection={setWizardDirection}
            onGoal={setWizardGoal}
            onLevel={setWizardLevel}
            onDays={setWizardDays}
            onWeeks={setWizardWeeks}
            splitPattern={wizardSplitPattern}
            onSplitPattern={setWizardSplitPattern}
            trainingFocus={wizardTrainingFocus}
            onTrainingFocus={setWizardTrainingFocus}
            loadStrategy={wizardLoadStrategy}
            onLoadStrategy={setWizardLoadStrategy}
            volumeGoal={wizardVolumeGoal}
            onVolumeGoal={setWizardVolumeGoal}
            intensityTechnique={wizardIntensityTechnique}
            onIntensityTechnique={setWizardIntensityTechnique}
            focusGroup={wizardFocusGroup}
            onFocusGroup={setWizardFocusGroup}
            specializationMode={wizardSpecializationMode}
            onSpecializationMode={setWizardSpecializationMode}
            onCreate={finishWizard}
          />
        )}

        {/* Пикеры: Библиотека ББ / LMS-цикл — единая галерея (один модал вместо дубля bb/pl) */}
        {pickerOpen && (
          <TrainingModal
            title={
              pickerOpen === 'pl' ? '🟣 ПЛ-циклы + 📚 Библиотека — галерея' : '📚 Библиотека + 🟣 ПЛ-циклы — галерея'
            }
            onClose={() => setPickerOpen(null)}
          >
            <ManualLibraryGallery
              bbPrograms={allLibraryPrograms}
              plCycles={plCycles as any}
              onSelectBB={(p) => {
                startCloneLibrary(p);
                setPickerOpen(null);
              }}
              onSelectPL={(id) => {
                startCloneCycle(id);
                setPickerOpen(null);
              }}
            />
          </TrainingModal>
        )}
      </div>
    );
  }

  // bulk-selection:start — счётчики режима выбора для шапки списка.
  const visiblePrograms = filteredPrograms;
  const allVisibleSelected =
    visiblePrograms.length > 0 && visiblePrograms.every((p) => bulkSelected.includes(p.meta.id));
  // bulk-selection:end

  return (
    <div
      ref={rootRef}
      className="manual-constructor ath-scope"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <ManualStickyTop innerRef={stickyHeadRef}>
        <ManualHeader
          title="✋ Ручной конструктор"
          subtitle="Создавайте с нуля, клонируйте из библиотеки или подключайте LMS-циклы — процентовки цикла не меняются."
          info={
            'Создавайте с нуля, клонируйте из библиотеки или подключайте LMS-циклы — процентовки цикла не меняются, ваш оверлей сверху. ' +
            UNIFIED_CONSTRUCTOR_HINT
          }
          chips={[
            { label: programs.length + ' сохранено', color: 'var(--accent, #00e68a)' },
            {
              label: '✋ Единый конструктор',
              color: ACCENT,
              title: UNIFIED_CONSTRUCTOR_HINT,
              active: unifiedOpen,
              ariaLabel: 'Что значит единый конструктор',
              onClick: () => setUnifiedOpen((v) => !v),
            },
          ]}
        />
        <div className="manual-head-tools" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>{renderMstepNav()}</div>
          <button
            type="button"
            data-manual-onboard-reopen="1"
            aria-label="Показать инструкцию снова"
            title="Показать инструкцию снова"
            onClick={reopenOnboarding}
            style={{
              ...BTN_GHOST,
              flex: '0 0 44px',
              width: 44,
              minWidth: 44,
              minHeight: 44,
              padding: 0,
              fontSize: 16,
              fontWeight: 900,
              lineHeight: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ?
          </button>
        </div>
      </ManualStickyTop>

      <ManualOnboarding
        open={onboardingOpen}
        expanded={onboardingExpanded}
        libraryCount={allLibraryPrograms.length}
        cyclesLabel={ruCount(plCycles.length, RU_CYCLES)}
        onToggle={() => setOnboardingExpanded((v) => !v)}
        onDismiss={dismissOnboarding}
      />

      <ManualUnifiedNote open={unifiedOpen} />

      {(() => {
        // Активный фильтр показывает совпадения даже в свёрнутом блоке (без «Показать»);
        // сброс/«Скрыть» возвращает прежнее свёрнутое состояние.
        const quickGridVisible = !quickTplCollapsed || hasActiveQuickFilters;
        const toggleQuickTplList = () => {
          if (quickGridVisible) {
            resetQuickTplFilters();
            setQuickTplCollapsed(true);
          } else {
            setQuickTplCollapsed(false);
          }
        };
        return (
          <div
            className="manual-quick"
            data-manual-quick="list"
            style={{
              ...CARD,
              padding: quickGridVisible ? 10 : '6px 10px',
              borderLeft: '3px solid #00e68a',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: 'var(--accent, #00e68a)',
                  flex: 1,
                  minWidth: 0,
                  ...ONE_LINE,
                }}
              >
                🚀 Быстрый старт
              </span>
              {quickGridVisible && !hasActiveQuickFilters && (
                <span style={{ fontSize: 10, color: DIM, whiteSpace: 'nowrap' }}>
                  {QUICK_TEMPLATES.length} шаблонов
                </span>
              )}
              <button
                type="button"
                style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 44, flexShrink: 0 }}
                aria-expanded={quickGridVisible}
                onClick={toggleQuickTplList}
              >
                {quickGridVisible ? 'Скрыть' : 'Показать'}
              </button>
            </div>
            <QuickTemplateFilters
              dir={quickTplDir}
              query={quickTplQuery}
              onlyRecommended={quickTplOnlyRecommended}
              filteredCount={quickTemplatesFound.length}
              totalCount={QUICK_TEMPLATES.length}
              hasActiveFilter={hasActiveQuickFilters}
              onDirChange={setQuickTplDir}
              onQueryChange={setQuickTplQuery}
              onOnlyRecommendedChange={setQuickTplOnlyRecommended}
            />
            {quickGridVisible &&
              (quickTemplatesFound.length === 0 ? (
                <QuickTemplatesEmptyState onReset={resetQuickTplFilters} />
              ) : (
                <div
                  className="manual-quick-grid"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}
                >
                  {quickTemplatesFound.map((tpl) => (
                    <ManualQuickTile
                      key={tpl.id}
                      tpl={tpl}
                      recommended={isQuickTemplateRecommended(tpl, quickTplProf)}
                      levelLabel={LEVEL_OPTS.find((l) => l.id === tpl.level)?.label ?? tpl.level}
                      onApply={() => void applyQuickTemplate(tpl)}
                      disabled={quickTemplateBusy !== null}
                      busy={quickTemplateBusy === tpl.id}
                    />
                  ))}
                </div>
              ))}
          </div>
        );
      })()}

      <div className="manual-actions" style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <ManualCreateRow onNew={startCreate} />
        <div style={MANUAL_ACTION_ROW}>
          <button
            type="button"
            className="manual-action-btn"
            data-manual-action="library"
            style={{
              ...MANUAL_ACTION_BTN,
              minHeight: 44,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              color: 'var(--accent, #00e68a)',
              boxShadow: 'none',
            }}
            title="Библиотека шаблонов — клон в свою программу"
            onClick={() => setPickerOpen('bb')}
          >
            <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
              📚
            </span>
            <span style={MANUAL_ACTION_LABEL}>Библиотека</span>
          </button>
          <button
            type="button"
            className="manual-action-btn"
            data-manual-action="cycles"
            style={{
              ...MANUAL_ACTION_BTN,
              minHeight: 44,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid rgba(167,139,250,0.32)',
              color: 'var(--accent-purple, #a78bfa)',
              boxShadow: 'none',
            }}
            title="ПЛ-циклы LMS — клон в свою программу"
            onClick={() => setPickerOpen('pl')}
          >
            <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
              🟣
            </span>
            <span style={MANUAL_ACTION_LABEL}>ПЛ-циклы</span>
          </button>
          <button
            type="button"
            className="manual-action-btn"
            data-manual-action="wizard"
            style={{
              ...MANUAL_ACTION_BTN,
              minHeight: 44,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px dashed rgba(167,139,250,0.35)',
              color: 'var(--accent-purple, #a78bfa)',
              boxShadow: 'none',
            }}
            title="Визард: программа по цели и уровню за 30 секунд"
            onClick={() => {
              openWizard();
              setWizardStep(1);
            }}
          >
            <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
              🪄
            </span>
            <span style={MANUAL_ACTION_LABEL}>Визард</span>
          </button>
        </div>
      </div>

      <ManualImportCard
        onImported={handleManualImport}
        onImportUndone={handleManualImportUndone}
        status={manualImportStatus}
        onStatusChange={setManualImportStatus}
      />
      <ManualBackupCard
        onRestored={handleManualBackupRestored}
        status={manualBackupStatus}
        onStatusChange={setManualBackupStatus}
      />

      {/* Saved list */}
      <div className="constructor-surface manual-prog-list" style={{ ...CARD, padding: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 0.3,
              color: DIM_STRONG,
              textTransform: 'uppercase',
              flex: 1,
            }}
          >
            Сохранённые ({filteredPrograms.length}
            {filteredPrograms.length !== programs.length ? ` из ${programs.length}` : ''})
          </span>
          {/* bulk-selection:start — вход в режим выбора (чекбоксы у строк). */}
          <button
            type="button"
            data-prog-bulk-toggle="1"
            aria-pressed={bulkMode}
            aria-label={bulkMode ? 'Выйти из режима выбора программ' : 'Выбрать программы для массовых действий'}
            title="Режим выбора: массовое удаление и экспорт"
            onClick={() => (bulkMode ? exitBulkMode() : setBulkMode(true))}
            style={{
              ...BTN_GHOST,
              padding: '3px 8px',
              fontSize: 10,
              minHeight: 44,
              ...(bulkMode ? { borderColor: 'rgba(0,230,138,0.45)', color: ACCENT } : {}),
            }}
          >
            {bulkMode ? '✕ Выбор' : '☑ Выбрать'}
          </button>
          {/* bulk-selection:end */}
          {/* P1-6: JSON экспорт/импорт — иконки исправлены: 📤 экспорт, 📥 импорт */}
          <button
            style={{ ...BTN_GHOST, padding: '3px 8px', fontSize: 10, minHeight: 44 }}
            disabled={exportBusy !== null}
            onClick={async () => {
              if (exportBusy) return;
              setExportBusy('bulk');
              try {
                const json = JSON.stringify(programs, null, 2);
                const outcome = await saveTextFileApk(
                  'bodybuildhealth-programs-' + localIsoDate() + '.json',
                  json,
                  'application/json;charset=utf-8',
                );
                reportExport(outcome, '📤 Экспортировано ' + programs.length + ' программ');
              } catch {
                flash('⚠ Не удалось экспортировать программы');
              } finally {
                setExportBusy(null);
              }
            }}
            title="Экспорт всех программ в JSON"
          >
            {exportBusy === 'bulk' ? '⏳ Экспорт' : '📤 Экспорт'}
          </button>
          <label
            style={{
              ...BTN_GHOST,
              padding: '3px 8px',
              fontSize: 10,
              minHeight: 44,
              cursor: 'pointer',
              position: 'relative',
            }}
          >
            📥 Импорт
            <input
              type="file"
              accept=".json"
              aria-label="Импортировать все программы из JSON"
              style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  try {
                    // BOM из Windows/Excel перед JSON.parse: снимаем, иначе «неверный формат».
                    const imported = JSON.parse(String(reader.result ?? '').replace(/^\uFEFF/, ''));
                    // Единый импорт: принимает и массив программ (экспорт всех),
                    // и одиночный объект (экспорт одной программы из «Итога»).
                    const candidates: unknown[] = Array.isArray(imported) ? imported : [imported];
                    if (candidates.length === 0) throw new Error('empty');
                    let added = 0;
                    let invalid = 0;
                    let failed = 0;
                    let duplicates = 0;
                    const evicted: string[] = [];
                    const importedIds = new Set(programs.map((program) => program.meta.id));
                    for (const p of candidates) {
                      // Форма + блокирующие ошибки: битую программу не пишем,
                      // иначе она всплывёт в списке и «сломает» сохранение.
                      const checked = checkImportedProgram(p);
                      if (!checked.ok) {
                        invalid += 1;
                        continue;
                      }
                      const prog = checked.program;
                      if (importedIds.has(prog.meta.id)) {
                        duplicates += 1;
                        continue;
                      }
                      const saved = trySaveUserProgram(prog, 'Импорт JSON');
                      if (!saved.ok) {
                        failed += 1;
                        continue;
                      }
                      if (saved.evictedIds?.length) evicted.push(...saved.evictedIds);
                      importedIds.add(prog.meta.id);
                      added++;
                    }
                    if (evicted.length) cleanupEvictedPrograms(evicted);
                    refresh();
                    const rejected = invalid + failed;
                    const dupNote = duplicates > 0 ? ` · пропущено дубликатов: ${duplicates}` : '';
                    flash(
                      (rejected > 0
                        ? `⚠ Импортировано ${added}, отклонено ${rejected}` +
                          (failed > 0 ? ' · нет места в хранилище' : ' · неверный формат или ошибки валидации')
                        : '📥 Импортировано: ' + added + ' новых программ') +
                        dupNote +
                        evictedNote(evicted),
                    );
                  } catch {
                    flash('⚠ Ошибка: неверный формат JSON');
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {/* P2.6: поиск + фильтр по direction + сортировка — добавлена кнопка сброса */}
        <div
          className="manual-prog-tools"
          style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <div style={{ position: 'relative', flex: 2, minWidth: 100, display: 'flex', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="🔍 Поиск по названию..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...IN, flex: 1, fontSize: 11, padding: '6px 28px 6px 8px' }}
              aria-label="Поиск программ по названию"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                aria-label="Очистить поиск"
                style={{
                  position: 'absolute',
                  right: 4,
                  width: 24,
                  height: 24,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  color: DIM,
                  cursor: 'pointer',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ✕
              </button>
            )}
          </div>
          <EditorPopupSelect
            value={filterDir}
            options={[
              { id: 'all', label: 'Все' },
              { id: 'bb', label: 'ББ' },
              { id: 'pl', label: 'ПЛ' },
              { id: 'hybrid', label: '⚡ Powerbuilder' },
              { id: 'arm', label: '💪 ARM' },
              { id: 'combat', label: '🥊 Единоборства' },
            ]}
            onChange={(v) => setFilterDir(v as 'all' | 'bb' | 'pl' | 'hybrid' | 'arm' | 'combat')}
            ariaLabel="Фильтр по типу"
            title="Фильтр по типу программы"
            buttonStyle={{ flex: 1, minWidth: 70 }}
          />
          <EditorPopupSelect
            value={sortBy}
            options={[
              { id: 'updated', label: 'По дате' },
              { id: 'title', label: 'По имени' },
              { id: 'days', label: 'По дням' },
            ]}
            onChange={(v) => setSortBy(v as 'updated' | 'title' | 'days')}
            ariaLabel="Сортировка"
            title="Сортировка программ"
            buttonStyle={{ flex: 1, minWidth: 70 }}
          />
        </div>
        {/* bulk-selection:start — панель массовых действий. Без выбранных она
            скрыта: «Выбрать все» остаётся доступной, чтобы выбор начать. */}
        {bulkMode && (
          <div
            className="manual-prog-bulk"
            data-prog-bulk="open"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-prog-bulk-all="1"
                aria-pressed={allVisibleSelected}
                aria-label={allVisibleSelected ? 'Снять выбор со всех программ' : 'Выбрать все программы в списке'}
                onClick={toggleBulkAll}
                style={{ ...BTN_GHOST, minHeight: 44, padding: '6px 10px', fontSize: 11, fontWeight: 700 }}
              >
                {allVisibleSelected ? 'Снять выбор' : 'Выбрать все'}
              </button>
              <span style={{ fontSize: 11, color: DIM_STRONG }}>Выбрано: {bulkSelected.length}</span>
              <button
                type="button"
                data-prog-bulk-exit="1"
                aria-label="Выйти из режима выбора"
                onClick={exitBulkMode}
                style={{ ...BTN_GHOST, minHeight: 44, padding: '6px 10px', fontSize: 11, marginLeft: 'auto' }}
              >
                Готово
              </button>
            </div>
            {bulkSelected.length > 0 && (
              <div
                data-prog-bulk-actions="open"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}
              >
                <button
                  type="button"
                  data-prog-bulk-export="1"
                  disabled={exportBusy !== null}
                  onClick={() => void exportSelectedPrograms()}
                  style={{
                    ...BTN,
                    minHeight: 44,
                    fontSize: 11,
                    fontWeight: 800,
                    opacity: exportBusy !== null ? 0.6 : 1,
                  }}
                >
                  📤 Экспорт выбранных
                </button>
                <button
                  type="button"
                  data-prog-bulk-delete="1"
                  onClick={() => void removeSelectedPrograms()}
                  style={{
                    ...BTN,
                    minHeight: 44,
                    fontSize: 11,
                    fontWeight: 800,
                    background: 'rgba(239,68,68,0.11)',
                    border: '1px solid rgba(239,68,68,0.32)',
                    color: '#f87171',
                  }}
                >
                  🗑 Удалить выбранные
                </button>
              </div>
            )}
          </div>
        )}
        {/* bulk-selection:end */}
        {programs.length === 0 && (
          <div className="programs-empty" style={{ padding: '24px 12px', textAlign: 'center' }}>
            {isNativeApp() ? (
              <NativeEmptyArt kind="dumbbell" />
            ) : (
              <div style={{ fontSize: 36, marginBottom: 8 }}>📋</div>
            )}
            <div style={{ fontSize: 13, fontWeight: 700, color: DIM_STRONG, marginBottom: 4 }}>
              Пока нет сохранённых программ
            </div>
            <div style={{ fontSize: 11, color: DIM }}>Создайте программу с нуля или клонируйте из библиотеки.</div>
            {isNativeApp() && (
              <button className="programs-empty-cta" onClick={() => startCreate('bb')}>
                🆕 Создать программу
              </button>
            )}
          </div>
        )}
        {filteredPrograms.length === 0 && programs.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0' }}>
            <span style={{ fontSize: 11, color: DIM }}>Ничего не найдено по фильтру.</span>
            <button
              style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 32 }}
              onClick={() => {
                setSearch('');
                setFilterDir('all');
                setSortBy('updated');
              }}
            >
              Сбросить фильтры
            </button>
          </div>
        )}
        {/* bulk-selection:start — чекбокс-кнопка (aria-pressed, без input[checkbox])
            у каждой строки; сама строка manual-prog-row не меняется. */}
        {filteredPrograms.map((p) => {
          const dc = DIR_COLOR[p.meta.direction];
          const goalLabel = goalLabelOf(p.meta.goal);
          const levelLabel = LEVEL_OPTS.find((l) => l.id === p.meta.level)?.label ?? p.meta.level;
          const dirIcon =
            p.meta.direction === 'bb'
              ? '💪'
              : p.meta.direction === 'pl'
                ? '🏆'
                : p.meta.direction === 'arm'
                  ? '🦾'
                  : p.meta.direction === 'combat'
                    ? '🥊'
                    : '⚡';
          const chip: React.CSSProperties = {
            padding: '2px 7px',
            borderRadius: 999,
            fontSize: 9.5,
            fontWeight: 600,
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            color: 'var(--text, #f8fafc)',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          };
          const iconBtn: React.CSSProperties = {
            ...BTN_GHOST,
            padding: 0,
            fontSize: 12,
            width: 44,
            minWidth: 44,
            minHeight: 44,
            lineHeight: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          };
          // Пункт контекстного меню: 44px высоты, текст слева (тап-норма APK).
          const menuItem: React.CSSProperties = {
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            minHeight: 44,
            padding: '6px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: 'none',
            background: 'transparent',
            color: 'var(--text, #f8fafc)',
            fontSize: 11.5,
            fontWeight: 700,
            textAlign: 'left',
            cursor: 'pointer',
          };
          // Тяжёлые метрики строки (качество/валидация/заполненность) — из мемо по
          // programs: поиск/фильтр/тост/режим выбора не пересчитывают их заново.
          // Заполненность дней — только процентом, полный текст в title: раньше это был
          // двухстрочный блок «Заполнено: 3 из 12 дн.» + полоса на всю карточку.
          const { quality, qualityColor, validation, fill, updatedTitle } = rowMetrics.get(p.meta.id) ?? {
            quality: null,
            qualityColor: '',
            validation: null,
            fill: null,
            updatedTitle: '',
          };
          // Пункты контекстного меню строки — те же действия, что у пяти иконок:
          // порядок и формулировки совпадают, чтобы меню не стало «вторым UI».
          const progMenuActions: Array<{
            key: string;
            icon: string;
            label: string;
            danger?: boolean;
            onClick: () => void;
          }> = [
            { key: 'open', icon: '↗', label: 'Открыть', onClick: () => openExisting(p.meta.id) },
            { key: 'clone', icon: '⧉', label: 'Клон', onClick: () => cloneProgram(p) },
            { key: 'compare', icon: '⚖', label: 'Сравнить', onClick: () => toggleCompareProgram(p.meta.id) },
            { key: 'export', icon: '📋', label: 'Экспорт', onClick: () => copyProgramToClipboard(p) },
            {
              key: 'delete',
              icon: '✕',
              label: 'Удалить',
              danger: true,
              onClick: () => {
                void removeProgram(p.meta.id);
              },
            },
          ];
          return (
            <div
              key={p.meta.id}
              className="manual-prog-pick"
              data-prog-pick-row={bulkMode ? 'on' : 'off'}
              style={{
                display: 'grid',
                gridTemplateColumns: bulkMode ? '44px minmax(0, 1fr)' : 'minmax(0, 1fr)',
                gap: bulkMode ? 6 : 0,
                alignItems: 'center',
              }}
            >
              {bulkMode && (
                <button
                  type="button"
                  data-prog-pick={p.meta.id}
                  aria-pressed={bulkSelected.includes(p.meta.id)}
                  aria-label={
                    (bulkSelected.includes(p.meta.id) ? 'Снять выбор: ' : 'Выбрать программу: ') + p.meta.title
                  }
                  title={bulkSelected.includes(p.meta.id) ? 'Убрать из выбранных' : 'Добавить в выбранные'}
                  onClick={() => toggleBulkProgram(p.meta.id)}
                  style={{
                    width: 44,
                    height: 44,
                    minWidth: 44,
                    minHeight: 44,
                    padding: 0,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${
                      bulkSelected.includes(p.meta.id) ? 'rgba(0,230,138,0.55)' : 'rgba(255,255,255,0.18)'
                    }`,
                    background: bulkSelected.includes(p.meta.id) ? 'rgba(0,230,138,0.18)' : 'rgba(255,255,255,0.04)',
                    color: bulkSelected.includes(p.meta.id) ? ACCENT : DIM_STRONG,
                    fontSize: 18,
                    fontWeight: 900,
                    lineHeight: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  {bulkSelected.includes(p.meta.id) ? '✓' : ''}
                </button>
              )}
              <div
                className="manual-prog-row"
                data-dir={p.meta.direction}
                data-prog-row-id={p.meta.id}
                onPointerDown={(e) => {
                  // Кнопки строки живут своей жизнью: долгий тап на них не перехватываем.
                  if ((e.target as HTMLElement).closest('button')) return;
                  startProgLongPress(p.meta.id, e.clientX, e.clientY);
                }}
                onPointerUp={cancelProgLongPress}
                onPointerCancel={cancelProgLongPress}
                onPointerLeave={cancelProgLongPress}
                onPointerMove={(e) => moveProgLongPress(e.clientX, e.clientY)}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  gridTemplateAreas: '"head head" "metrics actions"',
                  alignItems: 'center',
                  gap: '4px 8px',
                  padding: '8px 10px',
                  marginBottom: 6,
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
                }}
              >
                <div
                  className="manual-prog-head"
                  style={{
                    gridArea: 'head',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    minWidth: 0,
                    // Долгое нажатие открывает меню, а не выделяет название.
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    WebkitTouchCallout: 'none',
                  }}
                >
                  {/* Класс .manual-prog-ico — тап-контейнер 44×44 из секции 101
                      styles-native.css: без него правило оставалось мёртвым. */}
                  <span
                    aria-hidden
                    className="manual-prog-ico"
                    style={{
                      width: 44,
                      height: 44,
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span
                      className="manual-prog-dir"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 8,
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        background: dc + '1a',
                        border: '1px solid ' + dc + '45',
                      }}
                    >
                      {dirIcon}
                    </span>
                  </span>
                  <span
                    className="manual-prog-title"
                    data-manual-prog-title
                    title={p.meta.title}
                    style={{
                      fontSize: 12.5,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      flex: 1,
                      minWidth: 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.meta.title}
                  </span>
                  {fill && !fill.full && (
                    <span
                      title={'Заполнено ' + fill.filled + ' из ' + fill.total + ' дн.'}
                      style={{
                        ...chip,
                        color: fill.color,
                        borderColor: fill.color + '55',
                        background: fill.color + '18',
                        fontWeight: 800,
                      }}
                    >
                      {fill.pct + '%'}
                    </span>
                  )}
                  {quality && (
                    <span
                      title={'Качество плана: ' + quality.score + '/100 ' + quality.grade}
                      style={{
                        fontSize: 9.5,
                        fontWeight: 800,
                        color: qualityColor,
                        background: qualityColor + '14',
                        border: `1px solid ${qualityColor}30`,
                        borderRadius: 20,
                        padding: '1px 6px',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {quality.score + ' ' + quality.grade}
                    </span>
                  )}
                  {validation && (
                    <span
                      title={validation.title}
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: validation.errs > 0 ? '#ef4444' : '#f59e0b',
                        border: `1px solid ${validation.errs > 0 ? 'rgba(239,68,68,0.4)' : 'rgba(245,158,11,0.4)'}`,
                        background: validation.errs > 0 ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)',
                        borderRadius: 20,
                        padding: '1px 6px',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {validation.errs > 0 ? '🚫 ' + validation.errs : '⚠ ' + validation.warns}
                    </span>
                  )}
                  {/* Шеврон меню: 44×44, aria-haspopup/expanded — меню дублирует иконки,
                      поэтому на телефоне действия не нужно искать по одной. */}
                  <button
                    type="button"
                    className="manual-prog-menu-btn"
                    data-manual-prog-menu={p.meta.id}
                    ref={(el) => {
                      progMenuBtnRefs.current[p.meta.id] = el;
                    }}
                    aria-haspopup="menu"
                    aria-expanded={progMenuId === p.meta.id}
                    aria-controls={`prog-menu-${p.meta.id}`}
                    aria-label={`Действия с программой «${p.meta.title}»`}
                    title="Действия"
                    onClick={() => setProgMenuId((cur) => (cur === p.meta.id ? null : p.meta.id))}
                    style={{
                      ...iconBtn,
                      width: 36,
                      height: 36,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      marginLeft: 2,
                      flexShrink: 0,
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                      borderColor: 'rgba(255,255,255,0.10)',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    }}
                  >
                    <span aria-hidden>⋯</span>
                  </button>
                </div>
                <div
                  className="manual-prog-metrics"
                  style={{
                    gridArea: 'metrics',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    minWidth: 0,
                    maxWidth: '100%',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={chip}
                    title={
                      p.meta.weeks +
                      ' нед · ' +
                      p.meta.daysPerWeek +
                      ' дн/нед · ' +
                      levelLabel +
                      (updatedTitle ? ' · обновлено ' + updatedTitle : '')
                    }
                  >
                    {'🗓 ' + p.meta.weeks + 'н · ' + p.meta.daysPerWeek + 'д'}
                  </span>
                  <span style={chip}>🎯 {goalLabel}</span>
                </div>
                <div
                  className="manual-prog-actions"
                  style={{ gridArea: 'actions', display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                >
                  <button
                    style={{ ...iconBtn, color: dc, borderColor: dc + '55' }}
                    onClick={() => openExisting(p.meta.id)}
                    title="Открыть"
                    aria-label="Открыть программу"
                  >
                    <span aria-hidden>↗</span>
                    <span style={SR_ONLY}>Открыть</span>
                  </button>
                  <button
                    style={iconBtn}
                    onClick={() => cloneProgram(p)}
                    title="Клонировать"
                    aria-label="Клонировать программу"
                  >
                    ⧉
                  </button>
                  <button
                    style={{
                      ...iconBtn,
                      background: compareIds.includes(p.meta.id) ? 'rgba(245,158,11,0.18)' : iconBtn.background,
                      borderColor: compareIds.includes(p.meta.id)
                        ? 'rgba(245,158,11,0.4)'
                        : (iconBtn as any).borderColor,
                      color: compareIds.includes(p.meta.id) ? '#f59e0b' : (iconBtn as any).color,
                    }}
                    onClick={() => toggleCompareProgram(p.meta.id)}
                    title={compareIds.includes(p.meta.id) ? 'Убрать из сравнения' : 'Сравнить'}
                    aria-label={compareIds.includes(p.meta.id) ? 'Убрать программу из сравнения' : 'Сравнить программы'}
                  >
                    ⚖
                  </button>
                  <button
                    style={iconBtn}
                    onClick={() => copyProgramToClipboard(p)}
                    title="Скопировать в буфер"
                    aria-label="Скопировать программу в буфер"
                  >
                    📋
                  </button>
                  <button
                    style={{ ...iconBtn, color: 'var(--danger, #ef4444)', borderColor: 'rgba(239,68,68,0.3)' }}
                    onClick={() => removeProgram(p.meta.id)}
                    title="Удалить"
                    aria-label="Удалить программу"
                  >
                    ✕
                  </button>
                </div>
                {/* Контекстное меню: те же 5 действий, что у иконок, но одной панелью.
                    Рендерится в строке (grid-column: 1 / -1), клики закрывают его. */}
                {progMenuId === p.meta.id && (
                  <div
                    id={`prog-menu-${p.meta.id}`}
                    ref={progMenuRef}
                    className="manual-prog-menu"
                    role="menu"
                    aria-label={`Действия с программой «${p.meta.title}»`}
                    data-manual-prog-menu-panel={p.meta.id}
                    onKeyDown={(e) => {
                      const panel = e.currentTarget;
                      const items = Array.from(panel.querySelectorAll<HTMLElement>('[role="menuitem"]'));
                      if (!items.length) return;
                      const activeIdx = items.indexOf(document.activeElement as HTMLElement);
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        items[(activeIdx + 1 + items.length) % items.length]?.focus();
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        items[(activeIdx - 1 + items.length) % items.length]?.focus();
                      } else if (e.key === 'Home') {
                        e.preventDefault();
                        items[0]?.focus();
                      } else if (e.key === 'End') {
                        e.preventDefault();
                        items[items.length - 1]?.focus();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        closeProgMenu(true);
                      }
                    }}
                    style={{
                      gridColumn: '1 / -1',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      marginTop: 2,
                      padding: 4,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      background: 'rgba(0,0,0,0.28)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    {progMenuActions.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        data-manual-prog-action={item.key}
                        onClick={() => {
                          setProgMenuId(null);
                          item.onClick();
                        }}
                        style={{ ...menuItem, ...(item.danger ? { color: 'var(--danger, #ef4444)' } : {}) }}
                      >
                        <span aria-hidden style={{ width: 18, textAlign: 'center', fontSize: 13 }}>
                          {item.icon}
                        </span>
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {/* bulk-selection:end */}
      </div>

      {/* P2-5: панель сравнения двух программ */}
      {compareIds.length === 2 &&
        (() => {
          const [a, b] = [
            programs.find((p) => p.meta.id === compareIds[0]),
            programs.find((p) => p.meta.id === compareIds[1]),
          ];
          if (!a || !b) return null;
          const stats = (p: UserProgram) => {
            const s: Record<string, number> = {};
            if (p.bb?.weeks) {
              for (const w of p.bb.weeks) {
                for (const ses of w.sessions ?? []) {
                  for (const blk of ses.blocks ?? []) {
                    const m = (blk.muscle || '').toLowerCase();
                    if (m) s[m] = (s[m] || 0) + (blk.sets?.length ?? 0);
                  }
                }
              }
            }
            if (p.pl?.customWeeks) {
              for (const week of p.pl.customWeeks) {
                for (const day of week.days ?? []) {
                  for (const exercise of day.exercises ?? []) {
                    const muscle = (exercise.muscle || exercise.lift || '').toLowerCase();
                    if (muscle)
                      s[muscle] =
                        (s[muscle] || 0) + (exercise.sets?.reduce((sum, set) => sum + (set.sets || 0), 0) ?? 0);
                  }
                }
              }
            }
            return s;
          };
          const sa = stats(a);
          const sb = stats(b);
          const allMuscles = Array.from(new Set([...Object.keys(sa), ...Object.keys(sb)])).slice(0, 10);
          return (
            <div
              className="constructor-surface constructor-surface--warning manual-compare"
              style={{ ...CARD, padding: 10, borderLeft: '3px solid #f59e0b' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--warning, #f59e0b)' }}>⚖ Сравнение</span>
                <button
                  style={{ ...BTN_GHOST, padding: '6px 10px', fontSize: 11, minHeight: 44 }}
                  onClick={() => setCompareIds([])}
                >
                  ✕ Закрыть
                </button>
              </div>
              <div
                style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 4, fontSize: 11, marginBottom: 4 }}
              >
                <div style={{ fontWeight: 700, color: DIR_COLOR[a.meta.direction] }}>{a.meta.title}</div>
                <div style={{ color: DIM }}></div>
                <div style={{ fontWeight: 700, color: DIR_COLOR[b.meta.direction] }}>{b.meta.title}</div>
                <div style={{ color: DIM }}>
                  {a.meta.daysPerWeek}д/нед · {a.meta.weeks}нед
                </div>
                <div style={{ color: DIM }}>vs</div>
                <div style={{ color: DIM }}>
                  {b.meta.daysPerWeek}д/нед · {b.meta.weeks}нед
                </div>
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: DIM_STRONG, marginBottom: 4, marginTop: 6 }}>
                Объём по мышцам (сетов/программу):
              </div>
              {allMuscles.map((m) => {
                const va = sa[m] || 0;
                const vb = sb[m] || 0;
                const delta = vb - va;
                return (
                  <div
                    key={m}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0', fontSize: 11 }}
                  >
                    <span style={{ color: DIM_STRONG, minWidth: 50 }}>{GROUP_RU[m] ?? m}</span>
                    <span
                      style={{ color: 'var(--accent, #00e68a)', fontWeight: 700, minWidth: 28, textAlign: 'right' }}
                    >
                      {va}
                    </span>
                    <span
                      style={{
                        color: delta > 0 ? '#22c55e' : delta < 0 ? '#ef4444' : DIM,
                        fontWeight: 700,
                        minWidth: 36,
                        textAlign: 'center',
                      }}
                    >
                      {delta > 0 ? '+' + delta : delta === 0 ? '0' : delta}
                    </span>
                    <span
                      style={{
                        color: 'var(--accent-purple, #a78bfa)',
                        fontWeight: 700,
                        minWidth: 28,
                        textAlign: 'right',
                      }}
                    >
                      {vb}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })()}

      {/* P2.1: Визард создания программы (5 шагов) */}
      {wizardOpen && (
        <ManualProgramWizard
          embedded
          open={wizardOpen}
          step={wizardStep}
          direction={wizardDir}
          goal={wizardGoal}
          level={wizardLevel}
          days={wizardDays}
          weeks={wizardWeeks}
          pro={manualMode === 'pro'}
          onClose={closeWizard}
          onStep={setWizardStep}
          onDirection={setWizardDirection}
          onGoal={setWizardGoal}
          onLevel={setWizardLevel}
          onDays={setWizardDays}
          onWeeks={setWizardWeeks}
          splitPattern={wizardSplitPattern}
          onSplitPattern={setWizardSplitPattern}
          trainingFocus={wizardTrainingFocus}
          onTrainingFocus={setWizardTrainingFocus}
          loadStrategy={wizardLoadStrategy}
          onLoadStrategy={setWizardLoadStrategy}
          volumeGoal={wizardVolumeGoal}
          onVolumeGoal={setWizardVolumeGoal}
          intensityTechnique={wizardIntensityTechnique}
          onIntensityTechnique={setWizardIntensityTechnique}
          focusGroup={wizardFocusGroup}
          onFocusGroup={setWizardFocusGroup}
          specializationMode={wizardSpecializationMode}
          onSpecializationMode={setWizardSpecializationMode}
          onCreate={finishWizard}
        />
      )}
      {pickerOpen && (
        <TrainingModal
          title={
            pickerOpen === 'pl' ? '🟣 ПЛ-циклы + 📚 Библиотека — галерея' : '📚 Библиотека + 🟣 ПЛ-циклы — галерея'
          }
          onClose={() => setPickerOpen(null)}
        >
          <ManualLibraryGallery
            bbPrograms={allLibraryPrograms}
            plCycles={plCycles as any}
            onSelectBB={(p) => {
              startCloneLibrary(p);
              setPickerOpen(null);
            }}
            onSelectPL={(id) => {
              startCloneCycle(id);
              setPickerOpen(null);
            }}
          />
        </TrainingModal>
      )}

      {toast && <ManualToast text={toast} />}
    </div>
  );
};

// F4: Wrap in ConfirmDialogProvider for all confirm dialogs
export const ProgramManagerPanelWithProvider: React.FC = () => (
  <ConfirmDialogProvider>
    <ProgramManagerPanel />
  </ConfirmDialogProvider>
);

/* ───────────────────────── Редактор ───────────────────────── */
/* P0-1: ProgramEditor extracted to ProgramEditorView.tsx for isolated testing and reuse. */
