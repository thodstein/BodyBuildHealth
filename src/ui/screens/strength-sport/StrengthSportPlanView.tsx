/**
 * StrengthSportPlanView.tsx — шаг «План» конструктора ТА/стронг (вынесен из StrengthSportConstructor для декомпозиции).
 * Презентационный слой: сводка, гант, попытки, контест, кондиция, heatmap, medley, недели, годовой, экспорты.
 * Логика (сборка, правки, годовые пересборки) — колбэки из конструктора; движки не тронуты.
 * Волна 21 (F-7): суперсеты — кнопка superset-toggle в ex-actions (связать со следующим /
 * разъединить; у последнего упражнения без группы disabled) и бейдж superset-badge на карточке.
 * Волна 22 (F-7): superset-add-next — у упражнения в группе добавить следующее упражнение
 * сессии в ту же группу (лимит SUPERSET_MAX_MEMBERS, причина отказа в title).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { OutsideLoad } from '../../../engines/outside-load.engine';
import { buildStrengthSportReport } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { copyText } from './clipboard';
import { StrengthSportLocaleToggle } from './StrengthSportLocaleToggle';
import { useSsT } from './strength-sport-i18n';
import { SM_STRATEGY_PCT } from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { EVENT_META } from '../../../engines/strength-sport/strength-sport-event-types';
import { CONTEST_FORMAT_RU } from '../../../engines/strength-sport/strength-sport-contest.types';
import {
  TAPER_CESSATION_DAYS,
  cessationDaysFor,
  taperLengthDaysFor,
} from '../../../engines/strength-sport/strength-sport-taper.engine';
import { buildConditioningRationale } from '../../../engines/strength-sport/strength-sport-conditioning';
import {
  moveAnnualBlock,
  updateAnnualBlockWeeks,
  removeAnnualBlock,
} from '../../../engines/strength-sport/strength-sport-annual';
import { basePmFor, basePmFallbackKey } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { suggestExerciseAlternativesForPlan } from '../../../engines/strength-sport/strength-sport-exercise-replace.engine';
import {
  SUPERSET_MAX_MEMBERS,
  normalizeSupersetGroup,
  sessionSupersetMembers,
  supersetGroupLabel,
} from '../../../engines/strength-sport/strength-sport-supersets.engine';
import { plannedTonnageForExerciseSS } from '../../../engines/strength-sport/strength-sport-aggregates';
import { exerciseWhy } from '../../../engines/strength-sport/strength-sport-exercise-why';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';
import { taMethodologyRows } from '../../../engines/strength-sport/strength-sport-ta-methodology';
import { planStartDateIso } from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  INPUT,
  TEXT_2,
  TEXT_3,
  ACCENT,
  ACCENT_STRONG,
  ACCENT_SOFT,
  STRONG_SOFT,
  ACCENT_BORDER,
  STRONG_BORDER,
  SectionCard,
  StatTile,
  Badge,
  InfoBanner,
  GroupHeading,
  Highlight,
  HighlightStrong,
  ChipToggle,
  CHIP,
  CHIP_ACTIVE,
  SsIcon,
  SsWhySheet,
} from './StrengthUI';
import { StrengthGantt, StrengthHeatmap, EventCard } from './StrengthUI';
import { MODE_RU, MODE_COLOR, LEVEL_RU, PHASE_RU, ruLabel } from './StrengthUI';
import { SmEventPlanCard } from './SmEventPlanCard';
import { StrengthSessionRunner } from './StrengthSessionRunner';
import { StrengthMeetDay } from './StrengthMeetDay';
import { StrengthExportActions } from './StrengthExportActions';
import { StrengthTrendsCard } from './StrengthTrendsCard';
import { StrengthLogProgressCard } from './StrengthLogProgressCard';
import { StrengthPlanIntensityCard } from './StrengthPlanIntensityCard';
import { StrengthPlanVisualsCard } from './StrengthPlanVisualsCard';
import { StrengthLoadCalculatorCard } from './StrengthLoadCalculatorCard';
import { StrengthCueLibraryCard } from './StrengthCueLibraryCard';
import { StrengthCalendarCard } from './StrengthCalendarCard';
import { StrengthRemindersCard } from './StrengthRemindersCard';
import { StrengthTechniqueCard } from './StrengthTechniqueCard';
import { StrengthPedContextCard } from './StrengthPedContextCard';
import { ruCount, RU_SESSIONS, RU_SETS, RU_BLOCKS, RU_EVENTS, RU_EVENT_DAYS } from '../../../engines/ru-plural';

import {
  sessionTagRu,
  contestStrategyRu,
  REPLAN_FACT_STALE_TEXT,
  copySessionMatchesFilter,
  SAFETY_RAISE_HINT,
} from './strength-sport-planview-helpers';
import { DraftNumberInput, DraftRepsInput } from './PlanDraftInputs';
import { SsWhyNodeView } from './SsWhyNodeView';
import { PlanWeeksCompareCard } from './PlanWeeksCompareCard';
import { PlanWlMeetCard } from './PlanWlMeetCard';
import { useStrengthSportPlanHistory } from './useStrengthSportPlanHistory';
import { useStrengthSportPlanAnnualHistory } from './useStrengthSportPlanAnnualHistory';
import { useStrengthSportPlanLive } from './useStrengthSportPlanLive';
import { useStrengthSportPlanUi } from './useStrengthSportPlanUi';
import { useStrengthSportPlanActions } from './useStrengthSportPlanActions';
import { useStrengthSportPlanDerived } from './strength-sport-planview-derived';

/** Волна 21: компактная кнопка действий недели (≥44px, как duplicate-week). */
const weekActionBtnStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  padding: '6px 10px',
  fontSize: 11,
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

const MODE_EN: Record<string, string> = {
  weightlifting: 'Olympic Weightlifting',
  strongman: 'Strongman',
  hybrid: 'Hybrid',
};

const LEVEL_EN: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  enhanced: 'Enhanced',
};

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

type Props = {
  plan: StrengthSportPlan;
  mode: 'weightlifting' | 'strongman' | 'hybrid';
  modeColor: string;
  days: number;
  bodyweight: number;
  sex: 'male' | 'female';
  outside: OutsideLoad | null;
  outsideMetrics: { volumeMultiplier: number } | null;
  expandedWeek: number | null;
  onToggleWeek: (w: number | null) => void;
  onUpdateEx: (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
    occurrence?: number,
  ) => void;
  onUpdateSet: (
    wkIdx: number,
    day: number,
    exId: string,
    setIdx: number,
    patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
    occurrence?: number,
  ) => void;
  onMoveEx: (wkIdx: number, day: number, exId: string, dir: -1 | 1, occurrence?: number) => void;
  /** P1-8: замена упражнения — новый план (вход не мутирован) сохраняется как правка. */
  onReplaceExercise?: (next: StrengthSportPlan) => boolean | void;
  /** Волна 6: применить целый план (undo/redo, сдвиг дат); иначе fallback на onReplaceExercise. */
  onUpdatePlan?: (next: StrengthSportPlan) => boolean | void;
  onMedleyChange: (id: string, patch: { distanceM?: number; timeCapS?: number }) => void;
  annual: any;
  /** Волна 9: false — родитель отказал (квота/хранилище), правка не применена. */
  onAnnualChange: (ann: any) => boolean | void;
  annualCycleSel: string[] | null;
  onAnnualCycleSel: React.Dispatch<React.SetStateAction<string[] | null>>;
  rankedCycles: { cycle: { meta: { id: string; title: string } }; blocked?: string }[];
  msg?: string;
  setMsg: (s: string) => void;
  /** Длина межсезонья (GPP) сезона 2 пиков — реальный вход buildAnnualMultiPeak (был readOnly-заглушка). */
  seasonGppWeeks: number;
  setSeasonGppWeeks: (n: number) => void;
  /** Длина перехода между пиками. */
  seasonTransWeeks: number;
  setSeasonTransWeeks: (n: number) => void;
  onExportProgram: () => void;
  onBuildSeason: () => void;
  onBuildAnnualFromCycles: () => void;
  /** Волна 13: раннер записал сет/обновлён журнал — конструктор обновляет коуч по плану. */
  onLogChange?: () => void;
  /** W5A (E2-ui): глубина пояснений «Почему?» — quick (кратко) / normal / pro (развёрнуто). */
  workMode?: StrengthSportWorkMode;
};

/** Тон сообщения: явный ⚠/⛔ (в любом месте строки) или валидационная/ошибочная фраза в начале. */
export function isSSWarnMsg(msg: string): boolean {
  const s = String(msg || '');
  if (/[⚠⛔]/.test(s)) return true;
  return /^\s*(?:Вес\s|RIR\s|Повторы\s|Дистанция\s|Лимит\s|Ошибка|Не удалось|Упражнение|Не указан|Замена не удалась)/.test(
    s,
  );
}

export const StrengthSportPlanView: React.FC<Props> = ({
  plan,
  mode: modeProp,
  modeColor: modeColorProp,
  days,
  bodyweight,
  sex,
  outside,
  outsideMetrics,
  expandedWeek,
  onToggleWeek,
  onUpdateEx: onUpdateExProp,
  onUpdateSet: onUpdateSetProp,
  onMoveEx: onMoveExProp,
  onReplaceExercise,
  onUpdatePlan,
  onMedleyChange: onMedleyChangeProp,
  annual,
  onAnnualChange,
  annualCycleSel,
  onAnnualCycleSel,
  rankedCycles,
  msg,
  setMsg,
  seasonGppWeeks,
  setSeasonGppWeeks,
  seasonTransWeeks,
  setSeasonTransWeeks,
  onExportProgram,
  onBuildSeason,
  onBuildAnnualFromCycles,
  onLogChange,
  workMode = 'normal',
}) => {
  // Стили/логика цветов и методики — по фактическому plan.mode (проп mode/modeColor оставлен
  // для совместимости: мастер мог не успеть синхронизироваться с загруженным/импортированным планом).
  const mode = plan.mode ?? modeProp;
  const modeColor = MODE_COLOR[mode] ?? modeColorProp;
  const { L } = useSsT();
  const modeText = (m: string | undefined | null): string => L(ruLabel(MODE_RU, m), m ? (MODE_EN[m] ?? String(m)) : '');
  const phaseText = (p: string | undefined | null): string =>
    L(ruLabel(PHASE_RU, p), p ? (PHASE_EN[p] ?? String(p)) : '');
  const levelText = (lv: string | undefined | null): string =>
    L(ruLabel(LEVEL_RU, lv), lv ? (LEVEL_EN[lv] ?? String(lv)) : '');
  /** Волна 19 (B-11/B-20): фактическое число недель плана — weeksData приоритетнее устаревшего plan.weeks. */
  const weeksCount = Array.isArray(plan.weeksData) ? plan.weeksData.length : Number(plan.weeks) || 0;
  const {
    doMsg,
    history,
    historyMsg,
    replanInfo,
    setReplanInfo,
    buildWarningsExpanded,
    setBuildWarningsExpanded,
    validationExpanded,
    setValidationExpanded,
    pmAppliedNote,
    setPmAppliedNote,
    whySheet,
    setWhySheet,
    openWhyPlan,
    openWhyWeek,
    openWhyDay,
    openWhyExercise,
    openWhyWeight,
    calibrationPendingWmRef,
    pendingBeforeRef,
    replanAppliedSigRef,
    clearReplanInfo,
    rememberBeforeEdit,
    commitWholePlan,
    handleUndo,
    handleRedo,
  } = useStrengthSportPlanHistory({ plan, onReplaceExercise, onUpdatePlan, setMsg });

  const {
    annualMsg,
    commitAnnualChange,
    annualCanUndo,
    annualCanRedo,
    handleAnnualUndo,
    handleAnnualRedo,
    handleShiftDates,
  } = useStrengthSportPlanAnnualHistory({
    annual,
    onAnnualChange,
    plan,
    doMsg,
    rememberBeforeEdit,
    clearReplanInfo,
    commitWholePlan,
    pendingBeforeRef,
  });

  const {
    onUpdateEx,
    onUpdateSet,
    onMoveEx,
    onMedleyChange,
    canUndoHistory,
    canRedoHistory,
    setLogTick,
    bumpLogs,
    sessionLogs,
    planFactSig,
    replanFactStale,
    pmCalibration,
    closedLoop,
    safetyBlockerKey,
    safetyBlockedLive,
    safetyOverrideConfirm,
    setSafetyOverride,
    setSafetyOverrideConfirm,
    safetyOverrideActive,
    safetyGated,
    pmDeselected,
    setPmDeselected,
    togglePmKey,
    selectedPmSuggestions,
    progressByWeek,
    weekOptions,
    setCmpWeekA,
    setCmpWeekB,
    compareA,
    compareB,
    weekCompare,
    weekCompareActual,
  } = useStrengthSportPlanLive({
    plan,
    history,
    replanInfo,
    onLogChange,
    onUpdateExProp,
    onUpdateSetProp,
    onMoveExProp,
    onMedleyChangeProp,
    rememberBeforeEdit,
    clearReplanInfo,
  });

  const {
    collapsedDays,
    collapsedEx,
    toggleDay,
    toggleEx,
    runnerOpen,
    setRunnerOpen,
    runnerFromLog,
    setRunnerFromLog,
    meetOpen,
    setMeetOpen,
    replaceFor,
    setReplaceFor,
    removeFor,
    setRemoveFor,
    addFor,
    setAddFor,
    dupWeekConfirm,
    setDupWeekConfirm,
    phaseTitleFor,
    setPhaseTitleFor,
    phaseTitleDraft,
    setPhaseTitleDraft,
    closePhaseTitleEditor,
    addQuery,
    setAddQuery,
    addStatus,
    setAddStatus,
    ADD_LIMIT,
    addResults,
    addPanelId,
    addSearchRef,
    addBtnRefs,
    addOpenerRef,
    addReturnFocusRef,
    copyFor,
    setCopyFor,
    copyStatus,
    setCopyStatus,
    copyFilter,
    setCopyFilter,
    copySourceMode,
    setCopySourceMode,
    copySourceSession,
    setCopySourceSession,
    copySourcePick,
    setCopySourcePick,
    clearCopySource,
    closeCopyPanel,
    demoAckForId,
    toggleDemoAck,
  } = useStrengthSportPlanUi({ plan, expandedWeek, setPmDeselected });

  const {
    applyExerciseReplace,
    performDuplicateWeek,
    duplicateWeek,
    moveWeek,
    moveDay,
    openPhaseTitleEditor,
    savePhaseTitle,
    duplicateDay,
    runCopyExercise,
    handleCopyExercise,
    applyExerciseToAllWeeks,
    handleToggleSuperset,
    handleAddNextToSuperset,
    confirmRemoveExercise,
    handleAddExerciseInSession,
    hasPlanLogs,
    canReplanRemainder,
    handleReplanRemainder,
    applyCalibration,
  } = useStrengthSportPlanActions({
    plan,
    weeksCount,
    sessionLogs,
    planFactSig,
    selectedPmSuggestions,
    onToggleWeek,
    doMsg,
    rememberBeforeEdit,
    clearReplanInfo,
    commitWholePlan,
    pendingBeforeRef,
    replanAppliedSigRef,
    calibrationPendingWmRef,
    setPmAppliedNote,
    setReplanInfo,
    setSafetyOverride,
    setSafetyOverrideConfirm,
    setReplaceFor,
    setRemoveFor,
    dupWeekConfirm,
    setDupWeekConfirm,
    phaseTitleFor,
    phaseTitleDraft,
    setPhaseTitleFor,
    setPhaseTitleDraft,
    closePhaseTitleEditor,
    setAddFor,
    setAddQuery,
    setAddStatus,
    addReturnFocusRef,
    setCopyFor,
    setCopyStatus,
    closeCopyPanel,
  });

  const {
    seasonNow,
    planProvenanceText,
    planPedSubstances,
    planPedContext,
    placeholderWorkMax,
    hasPlaceholderWorkMax,
    demoWorkMax,
    demoBlocked,
    planValidation,
    validationErrors,
    validationWarnings,
    validationItems,
    validationHasMore,
    validationShown,
    validationHiddenCount,
    buildWarningsAll,
    liveValidationTexts,
    buildWarningsUnique,
    buildWarningsHasMore,
    buildWarningsShown,
    buildWarningsHiddenCount,
    medleyEvents,
    eventDaysCount,
  } = useStrengthSportPlanDerived({
    plan,
    annual,
    demoAckForId,
    validationExpanded,
    buildWarningsExpanded,
  });
  const methodology = taMethodologyRows(plan.mode);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {seasonNow && (
        <div
          data-ss="season-now"
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            fontSize: 12.5,
            fontWeight: 700,
            color: 'var(--text, #f8fafc)',
            background: `${seasonNow.color}14`,
            border: `1px solid ${seasonNow.color}44`,
            borderRadius: 14,
            padding: '10px 12px',
            lineHeight: 1.45,
          }}
        >
          <span style={{ color: seasonNow.color, fontVariantNumeric: 'tabular-nums' }}>
            {L(
              `📅 Сезон: нед ${seasonNow.week} из ${seasonNow.totalWeeks}`,
              `📅 Season: wk ${seasonNow.week} of ${seasonNow.totalWeeks}`,
            )}
          </span>
          <span>
            {L(
              `· блок ${seasonNow.blockIndex + 1}/${annual.blocks.length}: ${seasonNow.phaseLabel}`,
              `· block ${seasonNow.blockIndex + 1}/${annual.blocks.length}: ${seasonNow.phaseLabel}`,
            )}
          </span>
          <span style={{ fontWeight: 600 }}>· {seasonNow.title}</span>
          {seasonNow.isDeloadWeek && <span>{L('💤 делод', '💤 deload')}</span>}
          {seasonNow.isTaperWeek && <span>{L('📉 тейпер', '📉 taper')}</span>}
          {seasonNow.isMockWeek && <span>🏁 mock</span>}
        </div>
      )}
      {hasPlaceholderWorkMax && (
        <div data-ss="demo-banner">
          <InfoBanner tone="warn" live={false}>
            {L(
              `⚠ Демо-веса: не введены ПМ: ${placeholderWorkMax.join(', ')} — веса от placeholder-базы 60/80/100/120; план не персональный.`,
              `⚠ Demo weights: 1RM not entered: ${placeholderWorkMax.join(', ')} — weights from the placeholder base 60/80/100/120; the plan is not personalized.`,
            )}
          </InfoBanner>
        </div>
      )}
      {demoWorkMax.length > 0 && (
        <div data-ss="demo-workmax-banner">
          <InfoBanner tone="warn" live={false}>
            {L(
              `⚠ ПМ совпадают с демо-набором (${demoWorkMax.join(', ')}): если вы ввели свои значения — обновите ПМ в конструкторе; иначе веса плана неперсональные.`,
              `⚠ 1RM matches the demo set (${demoWorkMax.join(', ')}): if you entered your own values — update 1RM in the builder; otherwise the plan weights are not personalized.`,
            )}
          </InfoBanner>
        </div>
      )}
      {buildWarningsUnique.length > 0 && (
        <div data-ss="plan-build-warnings">
          <InfoBanner tone="warn" live={false}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              {L(
                `Предупреждения сборки/финализации: ${buildWarningsUnique.length}`,
                `Build/finalization warnings: ${buildWarningsUnique.length}`,
              )}
            </div>
            <div
              data-ss="plan-build-warnings-note"
              style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 4 }}
            >
              {L(
                'снимок на момент сборки/правок; live-проверка — ниже',
                'snapshot at build/edit time; live check — below',
              )}
            </div>
            {buildWarningsShown.map((text, i) => (
              <div
                key={`build-warning-${i}`}
                data-build-warning="1"
                style={{ fontSize: 12.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                ⚠ {text}
              </div>
            ))}
            {buildWarningsHiddenCount > 0 && (
              <div data-ss="plan-build-warnings-more" style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                {L(`ещё ${buildWarningsHiddenCount}`, `${buildWarningsHiddenCount} more`)}
              </div>
            )}
            {buildWarningsHasMore && (
              <button
                type="button"
                data-ss="plan-build-warnings-toggle"
                aria-expanded={buildWarningsExpanded}
                aria-label={
                  buildWarningsExpanded
                    ? L('Свернуть', 'Collapse')
                    : `${L('Показать все', 'Show all')} (${buildWarningsUnique.length})`
                }
                onClick={() => setBuildWarningsExpanded((v) => !v)}
                style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
              >
                {buildWarningsExpanded
                  ? L('Свернуть', 'Collapse')
                  : `${L('Показать все', 'Show all')} (${buildWarningsUnique.length})`}
              </button>
            )}
          </InfoBanner>
        </div>
      )}
      {validationItems.length > 0 && (
        <div data-ss="plan-validation">
          <InfoBanner tone="warn" live={false}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              {L(
                `Проверка плана: ошибок ${validationErrors.length} · предупреждений ${validationWarnings.length}`,
                `Plan check: errors ${validationErrors.length} · warnings ${validationWarnings.length}`,
              )}
            </div>
            <div
              data-ss="plan-validation-note"
              style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 4 }}
            >
              {L(
                'Проверяется текущий план (после ручных правок, замены и пересборки остатка); предупреждения — ориентир, не медицинская норма.',
                'The current plan is checked (after manual edits, replacements and remainder replanning); warnings are a guide, not a medical norm.',
              )}
            </div>
            {validationShown.map((item, i) => (
              <div
                key={`${item.kind}-${i}`}
                data-validation-kind={item.kind}
                style={{ fontSize: 12.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                {item.kind === 'error' ? '⛔' : '⚠'} {String(item.text)}
              </div>
            ))}
            {validationHiddenCount > 0 && (
              <div data-ss="plan-validation-more" style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                {L(`ещё ${validationHiddenCount}`, `${validationHiddenCount} more`)}
              </div>
            )}
            {validationHasMore && (
              <button
                type="button"
                data-ss="plan-validation-toggle"
                aria-expanded={validationExpanded}
                aria-label={
                  validationExpanded
                    ? L('Свернуть', 'Collapse')
                    : `${L('Показать все', 'Show all')} (${validationItems.length})`
                }
                onClick={() => setValidationExpanded((v) => !v)}
                style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
              >
                {validationExpanded
                  ? L('Свернуть', 'Collapse')
                  : `${L('Показать все', 'Show all')} (${validationItems.length})`}
              </button>
            )}
          </InfoBanner>
        </div>
      )}
      {/* Сводка — Apple glass + Highlights + StatTiles */}
      <SectionCard
        icon="📋"
        title={L('Сводка плана', 'Plan summary')}
        subtitle={`${modeText(plan.mode)} · ${phaseText(plan.weeksData[0]?.phase || 'accumulation')} · ${L(
          `${plan.weeks} нед`,
          `${plan.weeks} wks`,
        )}`}
        accent
      >
        <div data-ss="plan-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-ss="plan-undo"
            aria-label={L('Отменить правку', 'Undo edit')}
            disabled={!canUndoHistory}
            onClick={handleUndo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canUndoHistory ? 1 : 0.45,
              cursor: canUndoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            {L('↶ Отменить правку', '↶ Undo edit')}
          </button>
          <button
            type="button"
            data-ss="plan-redo"
            aria-label={L('Повторить правку', 'Redo edit')}
            disabled={!canRedoHistory}
            onClick={handleRedo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canRedoHistory ? 1 : 0.45,
              cursor: canRedoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            {L('↷ Повторить', '↷ Redo')}
          </button>
          <StrengthSportLocaleToggle />
          {historyMsg && (
            <span data-ss="history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
              {historyMsg}
            </span>
          )}
        </div>
        <div data-ss="replan-remainder" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="replan-run"
              aria-label={L('Пересобрать остаток по журналу', 'Replan remainder from log')}
              disabled={!canReplanRemainder || safetyGated}
              title={
                !canReplanRemainder
                  ? weeksCount < 2
                    ? L('Нужно минимум 2 недели', 'At least 2 weeks required')
                    : L('В журнале нет записей по этому плану', 'No log entries for this plan')
                  : safetyGated
                    ? SAFETY_RAISE_HINT
                    : undefined
              }
              onClick={handleReplanRemainder}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                opacity: !canReplanRemainder || safetyGated ? 0.45 : 1,
                cursor: !canReplanRemainder || safetyGated ? 'not-allowed' : 'pointer',
              }}
            >
              {L('♻ Пересобрать остаток по журналу', '♻ Replan remainder from log')}
            </button>
          </div>
          {safetyGated && (
            <div data-ss="safety-raise-hint" style={{ fontSize: 11.5, color: '#ff9f0a', lineHeight: 1.45 }}>
              {SAFETY_RAISE_HINT}
            </div>
          )}
          {replanInfo && (
            <div
              data-ss="replan-status"
              data-stale={replanFactStale ? 'true' : undefined}
              role="status"
              aria-live="polite"
              style={{
                fontSize: 11.5,
                lineHeight: 1.45,
                color: replanFactStale
                  ? '#ff9f0a'
                  : replanInfo.tone === 'warn'
                    ? '#ff9f0a'
                    : replanInfo.tone === 'ok'
                      ? '#30d158'
                      : TEXT_2,
              }}
            >
              {replanFactStale ? REPLAN_FACT_STALE_TEXT : replanInfo.text}
            </div>
          )}
          {replanInfo && !replanFactStale && replanInfo.warnings.length > 0 && (
            <div data-ss="replan-warnings" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.45 }}>
              {replanInfo.warnings.slice(0, 6).map((w, i) => (
                <div key={i}>· {w}</div>
              ))}
              {replanInfo.warnings.length > 6 && (
                <div>{L(`ещё ${replanInfo.warnings.length - 6}`, `${replanInfo.warnings.length - 6} more`)}</div>
              )}
            </div>
          )}
          <div data-ss="replan-hint" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            {L(
              'Прожитые недели не меняются; веса будущих недель масштабируются по факту e1RM (эвристика приложения).',
              'Completed weeks do not change; future week weights are scaled by actual e1RM (app heuristic).',
            )}
          </div>
        </div>
        {(pmCalibration.suggestions.length > 0 || pmCalibration.warnings.length > 0 || pmAppliedNote) && (
          <div data-ss="pm-calibration" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: TEXT_2 }}>
              {L(
                `Калибровка ПМ по журналу${pmCalibration.suggestions.length > 0 ? ' (предложения)' : ''}`,
                `1RM calibration from log${pmCalibration.suggestions.length > 0 ? ' (suggestions)' : ''}`,
              )}
            </div>
            {pmCalibration.suggestions.length > 0 && (
              <>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    alignItems: 'flex-start',
                    maxWidth: '100%',
                  }}
                >
                  {pmCalibration.suggestions.map((s) => {
                    const active = !pmDeselected.has(s.key);
                    const best = s.basis[0];
                    const factorText = String(s.factor);
                    const details: string[] = [];
                    if (best) {
                      details.push(
                        L(
                          `факт e1RM ${best.e1rmKg} кг по ${best.weightKg}×${best.reps}, нед ${best.week}`,
                          `actual e1RM ${best.e1rmKg} kg from ${best.weightKg}×${best.reps}, wk ${best.week}`,
                        ),
                      );
                    }
                    details.push(`×${factorText}`);
                    if (s.clamped) details.push(L('кламп', 'clamped'));
                    const itemText = L(
                      `${s.key}: ${s.currentMaxKg} → ${s.suggestedMaxKg} кг (${details.join('; ')})`,
                      `${s.key}: ${s.currentMaxKg} → ${s.suggestedMaxKg} kg (${details.join('; ')})`,
                    );
                    return (
                      <button
                        key={s.key}
                        type="button"
                        data-ss="pm-calibration-item"
                        data-key={s.key}
                        aria-pressed={active}
                        aria-label={itemText}
                        onClick={() => togglePmKey(s.key)}
                        style={{ ...(active ? CHIP_ACTIVE : CHIP), textAlign: 'left', maxWidth: '100%' }}
                      >
                        {itemText}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <button
                    type="button"
                    data-ss="pm-calibration-apply"
                    aria-label={L('Применить выбранные ПМ', 'Apply selected 1RM')}
                    disabled={selectedPmSuggestions.length === 0 || safetyGated}
                    title={safetyGated ? SAFETY_RAISE_HINT : undefined}
                    onClick={applyCalibration}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      opacity: selectedPmSuggestions.length === 0 || safetyGated ? 0.45 : 1,
                      cursor: selectedPmSuggestions.length === 0 || safetyGated ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('Применить выбранные ПМ', 'Apply selected 1RM')}
                  </button>
                </div>
                {safetyGated && (
                  <div data-ss="safety-raise-hint" style={{ fontSize: 11.5, color: '#ff9f0a', lineHeight: 1.45 }}>
                    {SAFETY_RAISE_HINT}
                  </div>
                )}
              </>
            )}
            {pmCalibration.warnings.length > 0 && (
              <div data-ss="pm-calibration-warnings" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.45 }}>
                {pmCalibration.warnings.slice(0, 4).map((w, i) => (
                  <div key={i}>· {w}</div>
                ))}
                {pmCalibration.warnings.length > 4 && (
                  <div>
                    {L(`ещё ${pmCalibration.warnings.length - 4}`, `${pmCalibration.warnings.length - 4} more`)}
                  </div>
                )}
              </div>
            )}
            {pmAppliedNote && (
              <div
                data-ss="pm-calibration-applied"
                role="status"
                aria-live="polite"
                style={{ fontSize: 11.5, lineHeight: 1.45, color: '#30D158' }}
              >
                {pmAppliedNote}
              </div>
            )}
            <div data-ss="pm-calibration-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
              {pmCalibration.note}
              {L(
                ' Веса недель не пересчитываются автоматически — запустите «Пересобрать остаток» или правьте вручную.',
                ' Week weights are not recalculated automatically — run “Replan remainder” or edit manually.',
              )}
            </div>
          </div>
        )}
        <div data-ss="closed-loop" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: TEXT_2 }}>
            {L('Замкнутый цикл: план ↔ журнал', 'Closed loop: plan ↔ log')}
          </div>
          {closedLoop.items.map((item) => (
            <div key={item.id} data-closed-loop-item={item.id} data-kind={item.kind}>
              <InfoBanner tone={item.kind === 'info' ? 'info' : 'warn'} live={false}>
                {item.text}
              </InfoBanner>
            </div>
          ))}
          {hasPlanLogs || !closedLoop.canScaleUp ? (
            <div
              data-ss="closed-loop-scale"
              style={{
                fontSize: 12,
                fontWeight: 700,
                lineHeight: 1.45,
                color: closedLoop.canScaleUp ? '#30D158' : '#FF9F0A',
              }}
            >
              {closedLoop.canScaleUp
                ? L('Можно повышать нагрузку по плану', 'Load can be increased per plan')
                : L(
                    `Повышение нагрузки отложить: ${
                      closedLoop.blockerLabels && closedLoop.blockerLabels.length
                        ? closedLoop.blockerLabels.join('; ')
                        : closedLoop.blockers.join(', ')
                    }`,
                    `Load increase deferred: ${
                      closedLoop.blockerLabels && closedLoop.blockerLabels.length
                        ? closedLoop.blockerLabels.join('; ')
                        : closedLoop.blockers.join(', ')
                    }`,
                  )}
            </div>
          ) : (
            <div data-ss="closed-loop-no-data" style={{ fontSize: 11.5, lineHeight: 1.45, color: TEXT_2 }}>
              {L(
                'Нет данных журнала для оценки — сигналы появятся после тренировок',
                'No log data to evaluate — signals will appear after workouts',
              )}
            </div>
          )}
          {safetyBlockedLive && (
            <div
              data-ss="safety-override-block"
              style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}
            >
              {safetyOverrideActive ? (
                <div data-ss="safety-override-active" style={{ fontSize: 11.5, lineHeight: 1.45, color: '#ff9f0a' }}>
                  {L(
                    'Повышение разблокировано вручную («Всё равно применить»): сигнал безопасности/боли остаётся в силе.',
                    'Load increase unlocked manually (“Apply anyway”): the safety/pain signal remains active.',
                  )}
                </div>
              ) : safetyOverrideConfirm ? (
                <div
                  data-ss="safety-override-confirm"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    alignItems: 'flex-start',
                    background: 'rgba(255,159,10,0.08)',
                    border: '1px solid rgba(255,159,10,0.25)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontSize: 11.5,
                    color: 'var(--text, #f8fafc)',
                    lineHeight: 1.45,
                    maxWidth: '100%',
                  }}
                >
                  <span>
                    {L(
                      'Сигнал безопасности/боли активен. Всё равно разблокировать повышение (калибровку ПМ и пересборку остатка)?',
                      'Safety/pain signal is active. Unlock the load increase anyway (1RM calibration and remainder replan)?',
                    )}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-ss="safety-override-ok"
                      aria-label={L(
                        'Да, применить повышение вопреки сигналу безопасности',
                        'Yes, apply the increase despite the safety signal',
                      )}
                      onClick={() => {
                        setSafetyOverride({ planId: plan.id, key: safetyBlockerKey });
                        setSafetyOverrideConfirm(false);
                      }}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        padding: '8px 12px',
                        fontSize: 12,
                        background: 'rgba(255,159,10,0.22)',
                        border: '1px solid rgba(255,159,10,0.4)',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {L('Да, применить', 'Yes, apply')}
                    </button>
                    <button
                      type="button"
                      data-ss="safety-override-cancel"
                      aria-label={L('Отмена разблокировки повышения', 'Cancel load-increase unlock')}
                      onClick={() => setSafetyOverrideConfirm(false)}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        padding: '8px 12px',
                        fontSize: 12,
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {L('Отмена', 'Cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  data-ss="safety-override"
                  aria-label={L(
                    'Всё равно применить повышение вопреки сигналу безопасности',
                    'Apply the increase anyway despite the safety signal',
                  )}
                  onClick={() => setSafetyOverrideConfirm(true)}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    padding: '8px 10px',
                    fontSize: 12,
                    background: 'transparent',
                    border: '1px solid rgba(255,159,10,0.4)',
                    color: '#ffb340',
                    textDecoration: 'underline',
                  }}
                >
                  {L('Всё равно применить', 'Apply anyway')}
                </button>
              )}
            </div>
          )}
          <div data-ss="closed-loop-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
            {closedLoop.note}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
          <StatTile
            label={L('Недель', 'Weeks')}
            value={String(plan.weeks)}
            color={modeColor}
            sub={plan.patternId}
            icon="📅"
          />
          <StatTile
            label={L('Дней/нед', 'Days/wk')}
            value={`${days}×`}
            color={modeColor}
            sub={levelText(plan.level)}
            icon="🗓️"
          />
          <StatTile
            label={L('Сетов', 'Sets')}
            value={String(plan.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0))}
            color={modeColor}
            sub={L('за цикл', 'per cycle')}
            icon="📊"
          />
          <StatTile
            label={L('Тоннаж', 'Tonnage')}
            value={`${Math.round(plan.weeksData.reduce((a, w) => a + (w.totalTonnage || 0), 0) / 1000)}${L('т', 't')}`}
            color={modeColor}
            sub={L('за цикл', 'per cycle')}
            icon="⚖️"
          />
        </div>
        <div
          data-ss="plan-quick-actions"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
        >
          <button
            type="button"
            data-ss="plan-runner-open"
            aria-label={L('Открыть тренировку по этому плану', 'Open a workout from this plan')}
            onClick={() => {
              setRunnerFromLog(false);
              setRunnerOpen(true);
            }}
            style={{ ...BTN, minHeight: 44 }}
          >
            {L('🏋 Тренировка', '🏋 Workout')}
          </button>
          {(plan.mode === 'weightlifting' || !!plan.wlMeetPlan) && (
            <button
              type="button"
              data-ss="plan-meet-open"
              aria-label={L('Открыть соревновательный день', 'Open meet day')}
              onClick={() => setMeetOpen(true)}
              style={{ ...BTN, minHeight: 44 }}
            >
              {L('🏁 Старт', '🏁 Meet')}
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {modeText(plan.mode)}
          </Badge>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {phaseText(plan.weeksData[0]?.phase || '')}
          </Badge>
          <Badge>{plan.patternId}</Badge>
          {plan.inputSnapshot?.startDate && (
            <Badge>
              {L('Старт', 'Start')} <Highlight>{plan.inputSnapshot.startDate}</Highlight>
            </Badge>
          )}
          {plan.inputSnapshot?.focus && (
            <Badge
              color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}
              bg={mode === 'strongman' ? STRONG_SOFT : ACCENT_SOFT}
              border={mode === 'strongman' ? STRONG_BORDER : ACCENT_BORDER}
            >
              {L('Фокус', 'Focus')} {plan.inputSnapshot.focus}
            </Badge>
          )}
        </div>
        <div data-ss="date-shift" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span data-ss="date-shift-start" style={{ fontSize: 12, fontWeight: 700, color: TEXT_2 }}>
            {L('Старт:', 'Start:')} {planStartDateIso(plan) ?? '—'}
          </span>
          {[
            {
              days: -1,
              key: 'shift-minus-day',
              label: L('−1д', '−1d'),
              aria: L('Сдвинуть старт на −1 день', 'Shift start by −1 day'),
            },
            {
              days: 1,
              key: 'shift-plus-day',
              label: L('+1д', '+1d'),
              aria: L('Сдвинуть старт на +1 день', 'Shift start by +1 day'),
            },
            {
              days: -7,
              key: 'shift-minus-week',
              label: L('−1н', '−1w'),
              aria: L('Сдвинуть старт на −1 неделю', 'Shift start by −1 week'),
            },
            {
              days: 7,
              key: 'shift-plus-week',
              label: L('+1н', '+1w'),
              aria: L('Сдвинуть старт на +1 неделю', 'Shift start by +1 week'),
            },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              data-ss={b.key}
              aria-label={b.aria}
              onClick={() => handleShiftDates(b.days)}
              style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, padding: '8px 10px' }}
            >
              {b.label}
            </button>
          ))}
          <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4, width: '100%' }}>
            {L(
              'Сдвиг календаря текущего плана; дата старта мастера — по понедельникам.',
              'Shift the current plan calendar; wizard start date — Mondays.',
            )}
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto' as const,
            scrollbarWidth: 'none' as const,
            WebkitOverflowScrolling: 'touch' as const,
            paddingBottom: 2,
          }}
        >
          {plan.weeksData.map((w) => (
            <span
              key={w.week}
              style={{
                flexShrink: 0,
                padding: '6px 10px',
                borderRadius: 12,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text, #f8fafc)',
                fontFamily: '-apple-system, system-ui, sans-serif',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {L(`Н${w.week} · `, `W${w.week} · `)}
              <Highlight color={w.deload ? '#f59e0b' : (w as any).taper ? '#60a5fa' : modeColor}>
                {w.totalSets}
              </Highlight>{' '}
              ·{' '}
              <Highlight>
                {Math.round((w.totalTonnage || 0) / 1000)}
                {L('т', 't')}
              </Highlight>
            </span>
          ))}
        </div>
        {/* Sinclair / DOTS блок */}
        {(() => {
          const bw = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
          if (!bw || !plan.workMax) return null;
          const wm: any = plan.workMax || {};
          let total = 0;
          if (plan.mode === 'weightlifting') total = (wm.snatch || 0) + (wm.cleanJerk || wm.clean || 0);
          else if (plan.mode === 'strongman')
            total = (wm.deadlift || 0) + (wm.logPress || wm.overheadPress || 0) + (wm.backSquat || 0);
          else total = (wm.snatch || 0) + (wm.cleanJerk || 0) + (wm.backSquat || 0);
          if (!total) return null;
          const reportLines = buildStrengthSportReport(plan).split('\n');
          const sinLine = reportLines.find((l) => l.includes('Sinclair') || l.includes('DOTS'));
          return sinLine ? (
            <div
              style={{
                fontSize: 13,
                color: 'var(--text, #f8fafc)',
                background: 'var(--surface-2, #181d26)',
                padding: '12px 14px',
                borderRadius: 14,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                lineHeight: 1.5,
              }}
            >
              {sinLine.split('·').map((p, i) => (
                <span key={i} style={{ marginRight: 6 }}>
                  {p
                    .trim()
                    .split(' ')
                    .map((w, j) =>
                      /[0-9]/.test(w) ? (
                        <Highlight key={j} color={modeColor}>
                          {w}
                        </Highlight>
                      ) : (
                        w + ' '
                      ),
                    )
                    .reduce(
                      (a, c) =>
                        (
                          <>
                            {a} {c}
                          </>
                        ) as any,
                      null as any,
                    )}
                </span>
              ))}
            </div>
          ) : null;
        })()}
        {plan.outsideMetrics && (
          <InfoBanner tone={plan.outsideMetrics.interference === 'high' ? 'warn' : 'info'} live={false}>
            <Highlight color={plan.outsideMetrics.interference === 'high' ? '#ff9f0a' : '#30d158'}>
              {plan.outsideMetrics.weeklyLoad} load
            </Highlight>{' '}
            {L('→ объём', '→ volume')} <Highlight>×{plan.outsideMetrics.volumeMultiplier}</Highlight> ·{' '}
            {plan.outsideMetrics.interference}
          </InfoBanner>
        )}
        {plan.rationale?.length ? (
          <div
            style={{
              fontSize: 13,
              color: 'var(--text, #f8fafc)',
              background: 'var(--surface-2, #181d26)',
              padding: '12px 14px',
              borderRadius: 14,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              lineHeight: 1.55,
            }}
          >
            {plan.rationale.slice(0, 3).map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 8 }}>
                <span style={{ color: modeColor }}>•</span>
                <span>{r}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div data-ss="plan-explain" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="plan-why-plan"
              aria-haspopup="dialog"
              aria-label={L(
                'Почему такой план: цель, сплит, бюджет, фазы, безопасность, источники',
                'Why this plan: goal, split, budget, phases, safety, sources',
              )}
              onClick={openWhyPlan}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <SsIcon name="info" size={15} /> {L('Почему такой план?', 'Why this plan?')}
            </button>
          </div>
          <div
            data-ss="plan-provenance"
            style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, opacity: 0.86, overflowWrap: 'anywhere' }}
          >
            {planProvenanceText}
          </div>
          <div data-ss="plan-ped-card">
            <StrengthPedContextCard
              substances={planPedSubstances}
              phase={planPedContext?.phase ?? 'unknown'}
              contested={planPedContext?.contested === true}
              workMode={workMode}
              compact
              defaultOpen={false}
            />
          </div>
        </div>
      </SectionCard>

      <StrengthLoadCalculatorCard plan={plan} />

      {/* Недели — collapsible Apple accordion */}
      {plan.weeksData.map((wk, wkIdx) => {
        const isOpen = expandedWeek === wkIdx;
        const tone = wk.deload ? '#f59e0b' : (wk as any).taper ? '#60a5fa' : '#30d158';
        const prog = progressByWeek.get(wk.week);
        // Волна 21 (F-5): тоннаж шапки недели — силовой, без event-сетов (distanceM/timeCapS):
        // актуальное wk.totalTonnage (recomputeWeekTotals), иначе пересчёт той же политикой
        // plannedTonnageForExerciseSS (исключает event-сеты и считает legacy без workSets).
        const storedTonnage = (wk as any).totalTonnage;
        const tonnageKg =
          typeof storedTonnage === 'number' && Number.isFinite(storedTonnage)
            ? storedTonnage
            : wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + plannedTonnageForExerciseSS(e), 0), 0);
        const tonnage = Math.round(tonnageKg / 1000);
        return (
          <div
            key={wk.week}
            data-ss="week"
            style={{
              background: 'var(--surface-2, #181d26)',
              borderRadius: 14,
              border: `1px solid ${tone}30`,
              borderLeft: `4px solid ${tone}`,
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setDupWeekConfirm(null);
                closePhaseTitleEditor();
                onToggleWeek(isOpen ? null : wkIdx);
              }}
              aria-expanded={isOpen}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                background: 'var(--surface-2, #181d26)',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                minHeight: 64,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: tone,
                    color: '#000',
                    fontWeight: 900,
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {wk.week}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}>
                    {L('Неделя', 'Week')} {wk.week} · {phaseText(wk.phase)}
                    {wk.volumeTag && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background:
                            wk.volumeTag === 'high'
                              ? 'rgba(48,209,88,0.15)'
                              : wk.volumeTag === 'low'
                                ? 'rgba(255,159,10,0.15)'
                                : 'var(--surface-3, #202733)',
                          color: 'var(--text, #f8fafc)',
                          verticalAlign: 'middle',
                        }}
                      >
                        {wk.volumeTag === 'high'
                          ? L('▲ высокая', '▲ high')
                          : wk.volumeTag === 'low'
                            ? L('▼ низкая', '▼ low')
                            : L('● база', '● base')}
                      </span>
                    )}
                  </div>
                  {typeof wk.phaseTitle === 'string' && wk.phaseTitle.trim() !== '' && (
                    <div
                      data-ss="week-phase-title"
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: tone,
                        marginTop: 2,
                        lineHeight: 1.25,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }}
                    >
                      {wk.phaseTitle.trim()}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--text, #f8fafc)',
                      opacity: 0.85,
                      marginTop: 2,
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: `${tone}22`,
                        color: tone,
                        border: `1px solid ${tone}35`,
                        fontWeight: 700,
                      }}
                    >
                      {phaseText(wk.phase)}
                    </span>
                    {wk.deload && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(245,158,11,0.15)',
                          color: '#f59e0b',
                          border: '1px solid rgba(245,158,11,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        {L('разгрузка', 'deload')}
                      </span>
                    )}
                    {(wk as any).taper && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(96,165,250,0.15)',
                          color: '#60a5fa',
                          border: '1px solid rgba(96,165,250,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        {L('тапер', 'taper')}
                      </span>
                    )}
                    <span>
                      {L(
                        ruCount(wk.sessions.length, RU_SESSIONS),
                        `${wk.sessions.length} ${wk.sessions.length === 1 ? 'session' : 'sessions'}`,
                      )}{' '}
                      · {wk.sessions.reduce((a, s) => a + s.exercises.length, 0)} {L('упр', 'ex')} ·{' '}
                      {L(
                        ruCount(wk.totalSets ?? 0, RU_SETS),
                        `${wk.totalSets ?? 0} ${(wk.totalSets ?? 0) === 1 ? 'set' : 'sets'}`,
                      )}{' '}
                      · {tonnage}
                      {L('т', 't')}
                    </span>
                  </div>
                </div>
              </div>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 14,
                  flexShrink: 0,
                  transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 0.2s',
                }}
              >
                ▼
              </span>
            </button>
            <div
              data-ss="week-why-row"
              style={{ padding: '8px 12px 0', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
            >
              <button
                type="button"
                data-ss="plan-week-why"
                aria-haspopup="dialog"
                aria-label={L(
                  `Почему неделя ${wk.week}: фаза, волна, делод/тейпер, объём`,
                  `Why week ${wk.week}: phase, wave, deload/taper, volume`,
                )}
                onClick={() => openWhyWeek(wk.week)}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  padding: '8px 12px',
                  fontSize: 12,
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <SsIcon name="book" size={15} /> {L('Почему эта неделя?', 'Why this week?')}
              </button>
            </div>
            {prog && (
              <div
                data-ss="week-progress"
                data-week={wk.week}
                style={{ padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div
                  role="progressbar"
                  aria-label={L(`Выполнение недели ${wk.week}`, `Week ${wk.week} completion`)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={prog.donePct}
                  style={{
                    height: 8,
                    background: 'var(--surface-2, #181d26)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: 8,
                      width: `${prog.donePct}%`,
                      background: tone,
                      borderRadius: 999,
                    }}
                  />
                </div>
                <div style={{ fontSize: 11, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}>
                  {L('Выполнено', 'Completed')} {prog.doneSets}/{prog.plannedSets} {L('сетов', 'sets')} · {prog.donePct}
                  %
                  {prog.doneSets > 0
                    ? L(` · сделано ${prog.madeSets} (${prog.madePct}%)`, ` · made ${prog.madeSets} (${prog.madePct}%)`)
                    : ''}{' '}
                  · {L('тоннаж', 'tonnage')} {prog.tonnageDoneKg}/{prog.tonnagePlannedKg} кг
                </div>
              </div>
            )}
            {!isOpen && (
              <div style={{ padding: '0 12px 12px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {wk.sessions.map((s) => (
                  <span
                    key={s.day}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {sessionTagRu(s.sessionTag)} · {s.exercises.length}
                    {L('упр', 'ex')}
                  </span>
                ))}
              </div>
            )}
            {isOpen && (
              <div
                style={{
                  padding: '8px 10px',
                  borderTop: `1px solid ${tone}15`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  data-ss="week-actions"
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: 6,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <button
                    type="button"
                    data-ss="move-week-up"
                    aria-label={L(`Переместить неделю ${wk.week} выше`, `Move week ${wk.week} up`)}
                    disabled={wkIdx === 0}
                    aria-disabled={wkIdx === 0 ? true : undefined}
                    title={wkIdx === 0 ? L('Неделя уже первая', 'Week is already first') : undefined}
                    onClick={() => moveWeek(wk.week, -1)}
                    style={{
                      ...weekActionBtnStyle,
                      opacity: wkIdx === 0 ? 0.45 : 1,
                      cursor: wkIdx === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('↑ Выше', '↑ Up')}
                  </button>
                  <button
                    type="button"
                    data-ss="move-week-down"
                    aria-label={L(`Переместить неделю ${wk.week} ниже`, `Move week ${wk.week} down`)}
                    disabled={wkIdx === weeksCount - 1}
                    aria-disabled={wkIdx === weeksCount - 1 ? true : undefined}
                    title={wkIdx === weeksCount - 1 ? L('Неделя уже последняя', 'Week is already last') : undefined}
                    onClick={() => moveWeek(wk.week, 1)}
                    style={{
                      ...weekActionBtnStyle,
                      opacity: wkIdx === weeksCount - 1 ? 0.45 : 1,
                      cursor: wkIdx === weeksCount - 1 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('↓ Ниже', '↓ Down')}
                  </button>
                  <button
                    type="button"
                    data-ss="duplicate-week"
                    aria-label={L(`Дублировать неделю ${wk.week}`, `Duplicate week ${wk.week}`)}
                    disabled={weeksCount >= 16}
                    aria-disabled={weeksCount >= 16 ? true : undefined}
                    title={weeksCount >= 16 ? L('Лимит плана — 16 недель', 'Plan limit — 16 weeks') : undefined}
                    onClick={() => duplicateWeek(wk.week, wkIdx)}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      opacity: weeksCount >= 16 ? 0.45 : 1,
                      cursor: weeksCount >= 16 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('⧉ Дублировать неделю', '⧉ Duplicate week')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = wk.sessions
                        .map(
                          (s) =>
                            `${sessionTagRu(s.sessionTag)} (${s.character}) ${L('д', 'd')}${s.day}:\n` +
                            s.exercises
                              .map((e) => {
                                const g = normalizeSupersetGroup(e.supersetGroup);
                                const mark = g ? `⛓ ${L('суперсет', 'superset')} ${supersetGroupLabel(s, g)}: ` : '';
                                return `  ${mark}${e.name} ${e.sets}x${e.reps} ${e.weight}${L('кг', 'kg')} RIR${e.rir}`;
                              })
                              .join('\n'),
                        )
                        .join('\n\n');
                      const phaseLabel = phaseText(wk.phase);
                      const phaseTitleText = typeof wk.phaseTitle === 'string' ? wk.phaseTitle.trim() : '';
                      const headLine = phaseTitleText
                        ? L(
                            `Неделя ${wk.week} ${phaseTitleText} (${phaseLabel})`,
                            `Week ${wk.week} ${phaseTitleText} (${phaseLabel})`,
                          )
                        : L(`Неделя ${wk.week} ${phaseLabel}`, `Week ${wk.week} ${phaseLabel}`);
                      const ok = await copyText(`${headLine}\n` + txt);
                      doMsg(
                        ok
                          ? L(`Неделя ${wk.week} скопирована`, `Week ${wk.week} copied`)
                          : L('⚠ Не удалось скопировать', '⚠ Failed to copy'),
                        2000,
                      );
                    }}
                    style={{
                      ...BTN_SMALL,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    {L('⎙ Копировать неделю', '⎙ Copy week')}
                  </button>
                  <button
                    type="button"
                    data-ss="phase-title-open"
                    aria-label={L(`Изменить название блока недели ${wk.week}`, `Edit week ${wk.week} block title`)}
                    aria-expanded={phaseTitleFor === wk.week}
                    onClick={() =>
                      openPhaseTitleEditor(wk.week, typeof wk.phaseTitle === 'string' ? wk.phaseTitle : '')
                    }
                    style={weekActionBtnStyle}
                  >
                    {L('✎ Название', '✎ Title')}
                  </button>
                </div>
                {dupWeekConfirm && dupWeekConfirm.week === wk.week && (
                  <div
                    data-ss="dup-week-logs-confirm"
                    role="group"
                    aria-label={L(
                      `Дублирование недели ${wk.week}: что сделать с журналом`,
                      `Duplicating week ${wk.week}: what to do with the log`,
                    )}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      background: 'rgba(255,159,10,0.08)',
                      border: '1px solid rgba(255,159,10,0.25)',
                      borderRadius: 8,
                      padding: '8px 10px',
                      fontSize: 11.5,
                      color: 'var(--text, #f8fafc)',
                      lineHeight: 1.45,
                    }}
                  >
                    <span style={{ overflowWrap: 'anywhere' }}>
                      {L(
                        `В журнале есть записи для недель > ${wk.week}. При дублировании их номера нужно сдвинуть?`,
                        `There are log entries for weeks > ${wk.week}. Should their numbers be shifted when duplicating?`,
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        data-ss="dup-week-logs-remap"
                        aria-label={L(
                          `Продублировать и сдвинуть логи недель > ${wk.week}`,
                          `Duplicate and shift logs for weeks > ${wk.week}`,
                        )}
                        onClick={() => {
                          if (dupWeekConfirm) performDuplicateWeek(dupWeekConfirm.week, dupWeekConfirm.sourceIdx, true);
                        }}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'rgba(48,209,88,0.18)',
                          border: '1px solid rgba(48,209,88,0.4)',
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        {L(
                          `Продублировать и сдвинуть логи недель > ${wk.week}`,
                          `Duplicate and shift logs for weeks > ${wk.week}`,
                        )}
                      </button>
                      <button
                        type="button"
                        data-ss="dup-week-logs-plain"
                        aria-label={L(
                          `Продублировать неделю ${wk.week}, оставить логи как есть`,
                          `Duplicate week ${wk.week}, keep logs as is`,
                        )}
                        onClick={() => {
                          if (dupWeekConfirm)
                            performDuplicateWeek(dupWeekConfirm.week, dupWeekConfirm.sourceIdx, false);
                        }}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        {L('Оставить логи как есть', 'Keep logs as is')}
                      </button>
                      <button
                        type="button"
                        data-ss="dup-week-logs-cancel"
                        aria-label={L('Отменить дублирование недели', 'Cancel week duplication')}
                        onClick={() => setDupWeekConfirm(null)}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          padding: '8px 12px',
                          fontSize: 12,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        {L('Отмена', 'Cancel')}
                      </button>
                    </div>
                  </div>
                )}
                {phaseTitleFor === wk.week && (
                  <div
                    data-ss="phase-title-editor"
                    style={{
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 8,
                      padding: '8px 10px',
                    }}
                  >
                    <input
                      data-ss="phase-title-input"
                      type="text"
                      value={phaseTitleDraft}
                      maxLength={60}
                      onChange={(e) => setPhaseTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          savePhaseTitle(wk.week);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          closePhaseTitleEditor();
                        }
                      }}
                      placeholder={L('Например: Объёмный блок / Пик', 'e.g. Volume block / Peak')}
                      aria-label={L(`Название блока недели ${wk.week}`, `Week ${wk.week} block title`)}
                      autoComplete="off"
                      style={{
                        ...INPUT,
                        minHeight: 44,
                        padding: '8px 10px',
                        fontSize: 13,
                        flex: '1 1 170px',
                        minWidth: 0,
                      }}
                    />
                    <button
                      type="button"
                      data-ss="phase-title-save"
                      aria-label={L(`Сохранить название блока недели ${wk.week}`, `Save week ${wk.week} block title`)}
                      onClick={() => savePhaseTitle(wk.week)}
                      style={{
                        ...weekActionBtnStyle,
                        background: 'rgba(48,209,88,0.18)',
                        border: '1px solid rgba(48,209,88,0.4)',
                      }}
                    >
                      {L('Сохранить', 'Save')}
                    </button>
                    <button
                      type="button"
                      data-ss="phase-title-clear"
                      aria-label={L(`Очистить название блока недели ${wk.week}`, `Clear week ${wk.week} block title`)}
                      onClick={() => savePhaseTitle(wk.week, '')}
                      style={weekActionBtnStyle}
                    >
                      {L('Очистить', 'Clear')}
                    </button>
                    <button
                      type="button"
                      data-ss="phase-title-cancel"
                      aria-label={L(
                        `Отменить изменение названия блока недели ${wk.week}`,
                        `Cancel editing week ${wk.week} block title`,
                      )}
                      onClick={closePhaseTitleEditor}
                      style={weekActionBtnStyle}
                    >
                      {L('Отмена', 'Cancel')}
                    </button>
                  </div>
                )}
                {wk.sessions.map((sess, sessIdx) => {
                  const dayKey = `${wk.week}-${sess.day}`;
                  const dayOpen = !collapsedDays.has(dayKey);
                  return (
                    <div
                      key={sess.day}
                      style={{
                        background: 'var(--surface-2, #181d26)',
                        borderRadius: 14,
                        border: `1px solid ${tone}30`,
                        borderLeft: `4px solid ${tone}`,
                        overflow: 'hidden',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) auto auto auto',
                        alignItems: 'stretch',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDupWeekConfirm(null);
                          closePhaseTitleEditor();
                          toggleDay(dayKey);
                        }}
                        aria-expanded={dayOpen}
                        style={{
                          gridColumn: 1,
                          gridRow: 1,
                          width: '100%',
                          minWidth: 0,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '14px 16px',
                          cursor: 'pointer',
                          background: 'var(--surface-2, #181d26)',
                          border: 'none',
                          textAlign: 'left',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                          <span
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: tone,
                              color: '#000',
                              fontWeight: 900,
                              fontSize: 14,
                              flexShrink: 0,
                            }}
                          >
                            {sess.day}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}
                            >
                              {L('День', 'Day')} {sess.day} · {sessionTagRu(sess.sessionTag)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text, #f8fafc)',
                                opacity: 0.85,
                                marginTop: 2,
                                display: 'flex',
                                gap: 6,
                                flexWrap: 'wrap',
                                alignItems: 'center',
                              }}
                            >
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: `${tone}22`,
                                  color: tone,
                                  border: `1px solid ${tone}35`,
                                  fontWeight: 700,
                                }}
                              >
                                {sess.character}
                              </span>
                              <span>
                                {sess.durationMin}′ · {sess.exercises.length} {L('упр', 'ex')}
                              </span>
                              <span>
                                ⏱{' '}
                                {Math.round(
                                  sess.exercises.reduce((a, e) => a + e.workSets.length * (e.restSeconds || 90), 0) /
                                    60,
                                )}
                                ′ {L('отдыха', 'rest')}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'var(--surface-2, #181d26)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 14,
                            flexShrink: 0,
                            transform: dayOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                            transition: 'transform 0.2s',
                          }}
                        >
                          ▼
                        </span>
                      </button>
                      <button
                        type="button"
                        data-ss="move-day-up"
                        aria-label={L(`Переместить день ${sess.day} выше`, `Move day ${sess.day} up`)}
                        disabled={sessIdx === 0}
                        aria-disabled={sessIdx === 0 ? true : undefined}
                        title={sessIdx === 0 ? L('День уже первый', 'Day is already first') : undefined}
                        onClick={() => moveDay(wk.week, sess.day, -1)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 2,
                          gridRow: 1,
                          alignSelf: 'center',
                          minHeight: 44,
                          minWidth: 44,
                          padding: '8px 8px',
                          fontSize: 12,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          flexShrink: 0,
                          opacity: sessIdx === 0 ? 0.45 : 1,
                          cursor: sessIdx === 0 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        data-ss="move-day-down"
                        aria-label={L(`Переместить день ${sess.day} ниже`, `Move day ${sess.day} down`)}
                        disabled={sessIdx === wk.sessions.length - 1}
                        aria-disabled={sessIdx === wk.sessions.length - 1 ? true : undefined}
                        title={
                          sessIdx === wk.sessions.length - 1
                            ? L('День уже последний', 'Day is already last')
                            : undefined
                        }
                        onClick={() => moveDay(wk.week, sess.day, 1)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 3,
                          gridRow: 1,
                          alignSelf: 'center',
                          minHeight: 44,
                          minWidth: 44,
                          padding: '8px 8px',
                          fontSize: 12,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          flexShrink: 0,
                          opacity: sessIdx === wk.sessions.length - 1 ? 0.45 : 1,
                          cursor: sessIdx === wk.sessions.length - 1 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        data-ss="duplicate-day"
                        aria-label={L(
                          `Дублировать день ${sess.day} недели ${wk.week}`,
                          `Duplicate day ${sess.day} of week ${wk.week}`,
                        )}
                        onClick={() => duplicateDay(wk.week, sess.day)}
                        style={{
                          ...BTN_SMALL,
                          gridColumn: 4,
                          gridRow: 1,
                          alignSelf: 'center',
                          marginRight: 10,
                          minHeight: 44,
                          padding: '8px 10px',
                          fontSize: 11,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          flexShrink: 0,
                        }}
                      >
                        {L('⧉ День', '⧉ Day')}
                      </button>
                      <div
                        data-ss="day-why-row"
                        style={{
                          gridColumn: '1 / -1',
                          gridRow: 2,
                          padding: '6px 12px 0',
                          display: 'flex',
                          gap: 6,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                        }}
                      >
                        <button
                          type="button"
                          data-ss="plan-day-why"
                          aria-haspopup="dialog"
                          aria-label={L(
                            `Почему день ${sess.day}: тег, характер, фокус, фаза недели`,
                            `Why day ${sess.day}: tag, character, focus, week phase`,
                          )}
                          onClick={() => openWhyDay(wk.week, sess.day)}
                          style={{
                            ...BTN_SMALL,
                            minHeight: 44,
                            padding: '8px 12px',
                            fontSize: 12,
                            background: 'var(--surface-2, #181d26)',
                            color: 'var(--text, #f8fafc)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <SsIcon name="clock" size={15} /> {L('Почему день?', 'Why this day?')}
                        </button>
                      </div>
                      {dayOpen && (
                        <div
                          style={{
                            gridColumn: '1 / -1',
                            gridRow: 3,
                            padding: '8px 10px',
                            borderTop: `1px solid ${tone}15`,
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          {(() => {
                            const sessKey = `${wk.week}:${sess.day}`;
                            const addOpen = addFor === sessKey;
                            return (
                              <>
                                <div
                                  data-ss="session-add"
                                  style={{
                                    display: 'flex',
                                    gap: 6,
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    marginBottom: 8,
                                  }}
                                >
                                  <button
                                    type="button"
                                    data-ss="add-exercise"
                                    aria-label={L(
                                      `Добавить упражнение из каталога в сессию дня ${sess.day}`,
                                      `Add exercise from catalog to day ${sess.day} session`,
                                    )}
                                    aria-expanded={addOpen}
                                    aria-controls={addPanelId}
                                    ref={(el) => {
                                      addBtnRefs.current.set(sessKey, el);
                                    }}
                                    onClick={() => {
                                      const willOpen = addFor !== sessKey;
                                      setDupWeekConfirm(null);
                                      closePhaseTitleEditor();
                                      setRemoveFor(null);
                                      setReplaceFor(null);
                                      setCopyFor(null);
                                      setCopyStatus(null);
                                      setAddStatus(null);
                                      setAddQuery('');
                                      if (willOpen) {
                                        addOpenerRef.current = {
                                          key: sessKey,
                                          el: addBtnRefs.current.get(sessKey) ?? null,
                                        };
                                        setAddFor(sessKey);
                                      } else {
                                        addReturnFocusRef.current = true;
                                        setAddFor(null);
                                      }
                                    }}
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 12px',
                                      fontSize: 12,
                                      background: 'var(--surface-2, #181d26)',
                                      color: 'var(--text, #f8fafc)',
                                    }}
                                  >
                                    {L('＋ Упражнение', '＋ Exercise')}
                                  </button>
                                </div>
                                {addStatus && addStatus.sessionKey === sessKey && (
                                  <div
                                    data-ss="add-exercise-status"
                                    role="status"
                                    aria-live="polite"
                                    style={{
                                      fontSize: 11.5,
                                      lineHeight: 1.45,
                                      color:
                                        addStatus.tone === 'err'
                                          ? '#ff453a'
                                          : addStatus.tone === 'warn'
                                            ? '#ff9f0a'
                                            : '#30d158',
                                      marginBottom: 8,
                                      overflowWrap: 'anywhere',
                                    }}
                                  >
                                    {addStatus.text}
                                  </div>
                                )}
                                {addOpen && (
                                  <div
                                    id={addPanelId}
                                    data-ss="add-exercise-panel"
                                    style={{
                                      marginBottom: 8,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 6,
                                      background: 'var(--surface-2, #181d26)',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      borderRadius: 8,
                                      padding: '8px 10px',
                                    }}
                                  >
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <input
                                        ref={addSearchRef}
                                        data-ss="add-exercise-search"
                                        type="text"
                                        value={addQuery}
                                        onChange={(e) => setAddQuery(e.target.value)}
                                        placeholder={L('Поиск упражнения (рус/англ)…', 'Search exercise (RU/EN)…')}
                                        aria-label={L('Поиск упражнения в каталоге', 'Search exercise in catalog')}
                                        autoComplete="off"
                                        style={{
                                          ...INPUT,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 13,
                                          flex: '1 1 170px',
                                          minWidth: 0,
                                        }}
                                      />
                                      <button
                                        type="button"
                                        data-ss="add-exercise-close"
                                        aria-label={L('Закрыть добавление упражнения', 'Close exercise add panel')}
                                        onClick={() => {
                                          addReturnFocusRef.current = true;
                                          setAddFor(null);
                                          setAddQuery('');
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 12px',
                                          fontSize: 12,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {L('✕ Закрыть', '✕ Close')}
                                      </button>
                                    </div>
                                    {addQuery.trim() === '' && addResults.length === ADD_LIMIT && (
                                      <div
                                        data-ss="add-exercise-hint"
                                        style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                      >
                                        {L(
                                          `Показаны первые ${addResults.length} — введите запрос, чтобы найти нужное`,
                                          `Showing first ${addResults.length} — type a query to find what you need`,
                                        )}
                                      </div>
                                    )}
                                    {addResults.length === 0 ? (
                                      <div
                                        data-ss="add-exercise-empty"
                                        style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                      >
                                        {L(
                                          'Ничего не найдено — попробуйте другое название',
                                          'Nothing found — try another name',
                                        )}
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {addResults.map((opt) => {
                                          const alreadyInSession = sess.exercises.some((e) => e.id === opt.id);
                                          const blocked = !opt.available || alreadyInSession;
                                          const reason = alreadyInSession
                                            ? L('уже есть в сессии', 'already in session')
                                            : opt.reason || L('Недоступно', 'Unavailable');
                                          return (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              data-ss="add-exercise-option"
                                              data-exercise-id={opt.id}
                                              data-available={blocked ? 'false' : 'true'}
                                              disabled={blocked}
                                              title={blocked ? reason : undefined}
                                              aria-label={
                                                blocked
                                                  ? L(
                                                      `${opt.name} — недоступно: ${reason}`,
                                                      `${opt.name} — unavailable: ${reason}`,
                                                    )
                                                  : L(`Добавить ${opt.name}`, `Add ${opt.name}`)
                                              }
                                              onClick={() => {
                                                if (blocked) return;
                                                handleAddExerciseInSession(wk.week, sess.day, opt);
                                              }}
                                              style={{
                                                ...BTN_SMALL,
                                                minHeight: 44,
                                                padding: '6px 10px',
                                                fontSize: 12,
                                                background: 'var(--surface-2, #181d26)',
                                                color: 'var(--text, #f8fafc)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'flex-start',
                                                gap: 2,
                                                textAlign: 'left',
                                                maxWidth: '100%',
                                                opacity: blocked ? 0.5 : 1,
                                                cursor: blocked ? 'not-allowed' : 'pointer',
                                              }}
                                            >
                                              <span style={{ fontWeight: 700 }}>{opt.name}</span>
                                              <span
                                                style={{
                                                  fontSize: 10,
                                                  fontWeight: 500,
                                                  color: TEXT_2,
                                                  lineHeight: 1.3,
                                                }}
                                              >
                                                {opt.id}
                                              </span>
                                              {blocked && (
                                                <span
                                                  data-ss="add-exercise-option-reason"
                                                  style={{
                                                    fontSize: 10,
                                                    fontWeight: 600,
                                                    color: '#ff9f0a',
                                                    lineHeight: 1.3,
                                                  }}
                                                >
                                                  · {reason}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {sess.exercises.map((ex, exIdx) => {
                            const exKey = `${dayKey}-${exIdx}`;
                            const exOpen = !collapsedEx.has(exKey);
                            // Волна 17: 0-based вхождение среди дублей id в сессии (число
                            // более ранних упражнений с тем же id) — правка/удаление дубля
                            // из импортированного плана выбирает именно эту карточку.
                            const occurrence = sess.exercises
                              .slice(0, exIdx)
                              .filter((prev) => prev.id === ex.id).length;
                            // Волна 21 (F-7): суперсет — бейдж и кнопка в ex-actions.
                            const exSupersetGroup = normalizeSupersetGroup(ex.supersetGroup);
                            const supersetLabel = exSupersetGroup ? supersetGroupLabel(sess, exSupersetGroup) : '';
                            const supersetDisabled = exIdx === sess.exercises.length - 1 && !exSupersetGroup;
                            // Волна 22 (F-7): добавить следующее упражнение в группу текущего.
                            const nextEx = sess.exercises[exIdx + 1];
                            const nextSupersetGroup = nextEx ? normalizeSupersetGroup(nextEx.supersetGroup) : null;
                            const supersetMembersCount = exSupersetGroup
                              ? sessionSupersetMembers(sess, exSupersetGroup).length
                              : 0;
                            let supersetAddDisabledReason: string | null = null;
                            if (exSupersetGroup) {
                              if (!nextEx)
                                supersetAddDisabledReason = L('Нет следующего упражнения', 'No next exercise');
                              else if (supersetMembersCount >= SUPERSET_MAX_MEMBERS)
                                supersetAddDisabledReason = L(
                                  `В суперсете уже максимум ${SUPERSET_MAX_MEMBERS} упражнения`,
                                  `Superset already has the maximum of ${SUPERSET_MAX_MEMBERS} exercises`,
                                );
                              else if (nextSupersetGroup === exSupersetGroup)
                                supersetAddDisabledReason = L(
                                  'Следующее уже в суперсете',
                                  'The next exercise is already in the superset',
                                );
                              else if (nextSupersetGroup)
                                supersetAddDisabledReason = L(
                                  'Следующее упражнение уже в другом суперсете',
                                  'The next exercise is already in another superset',
                                );
                            }
                            const supersetAddDisabled = supersetAddDisabledReason !== null;
                            // Волна 18: ключ карточки включает #occ для дублей — панели
                            // замены/удаления/копирования открываются только на выбранной
                            // (для первого вхождения — прежний формат wk:day:id).
                            const baseExKey = `${wk.week}:${sess.day}:${ex.id}`;
                            const replaceKey = occurrence === 0 ? baseExKey : `${baseExKey}#${occurrence}`;
                            const replaceOpen = replaceFor === replaceKey;
                            const removeKey = replaceKey;
                            const removeOpen = removeFor === removeKey;
                            const copyKey = replaceKey;
                            const copyOpen = copyFor === copyKey;
                            const why = exerciseWhy(ex.id);
                            const dist = (ex.workSets[0] as any)?.distanceM;
                            const cap = (ex.workSets[0] as any)?.timeCapS;
                            return (
                              <div
                                key={`${ex.id}-${exIdx}`}
                                data-ss="exercise"
                                style={{
                                  padding: '10px 12px',
                                  marginBottom: 8,
                                  background: 'var(--surface-2, #181d26)',
                                  borderRadius: 10,
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleEx(exKey)}
                                  aria-expanded={exOpen}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 8,
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span
                                    style={{
                                      minWidth: 22,
                                      height: 22,
                                      borderRadius: '50%',
                                      background: 'rgba(0,230,138,0.15)',
                                      color: '#00e68a',
                                      fontSize: 12,
                                      fontWeight: 800,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                      marginTop: 1,
                                    }}
                                  >
                                    {exIdx + 1}
                                  </span>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 800,
                                        color: 'var(--text, #f8fafc)',
                                        lineHeight: 1.25,
                                        letterSpacing: '-0.2px',
                                      }}
                                    >
                                      {ex.name}
                                      {ex.isCompetitionLift ? ' ★' : ''}
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                      {exSupersetGroup && (
                                        <span
                                          data-ss="superset-badge"
                                          aria-label={L(
                                            `Упражнение в суперсете ${supersetLabel}`,
                                            `Exercise in superset ${supersetLabel}`,
                                          )}
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            padding: '2px 6px',
                                            borderRadius: 5,
                                            background: 'rgba(168,85,247,0.14)',
                                            color: '#d8b4fe',
                                            border: '1px solid rgba(168,85,247,0.30)',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          ⛓ {L('Суперсет', 'Superset')} {supersetLabel}
                                        </span>
                                      )}
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(0,230,138,0.10)',
                                          color: '#86efac',
                                          border: '1px solid rgba(0,230,138,0.22)',
                                        }}
                                      >
                                        {ex.sets}×{ex.reps}
                                      </span>
                                      {(ex.workSets?.[0] as any)?.dupLabel && (
                                        <span
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            padding: '2px 6px',
                                            borderRadius: 5,
                                            background: 'var(--surface-2, #181d26)',
                                            color: 'var(--text, #f8fafc)',
                                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                          }}
                                        >
                                          DUP {(ex.workSets[0] as any).dupLabel}
                                        </span>
                                      )}
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}
                                      >
                                        {Number(ex.weight) > 0
                                          ? `${ex.weight} ${L('кг', 'kg')}`
                                          : L('свой вес', 'bodyweight')}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background:
                                            ex.rir <= 1
                                              ? 'rgba(255,59,48,0.12)'
                                              : ex.rir <= 2
                                                ? 'rgba(255,159,10,0.12)'
                                                : 'rgba(48,209,88,0.12)',
                                          color: ex.rir <= 1 ? '#ff453a' : ex.rir <= 2 ? '#ff9f0a' : '#30d158',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}
                                      >
                                        RIR {ex.rir}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 600,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                          opacity: 0.8,
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}
                                      >
                                        {ex.tempo} · {ex.restSeconds}
                                        {L('с', 's')}
                                      </span>
                                      {dist ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(245,158,11,0.10)',
                                            color: '#f59e0b',
                                            border: '1px solid rgba(245,158,11,0.22)',
                                          }}
                                        >
                                          {dist} {L('м', 'm')}
                                        </span>
                                      ) : null}
                                      {cap ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(96,165,250,0.10)',
                                            color: '#60a5fa',
                                            border: '1px solid rgba(96,165,250,0.22)',
                                          }}
                                        >
                                          {cap} {L('с', 's')}
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                  <span
                                    style={{
                                      width: 24,
                                      height: 24,
                                      borderRadius: 6,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      background: 'var(--surface-2, #181d26)',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      color: 'var(--text, #f8fafc)',
                                      fontSize: 11,
                                      flexShrink: 0,
                                      transform: exOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                                      transition: 'transform 0.2s',
                                    }}
                                  >
                                    ▼
                                  </span>
                                </button>
                                {why && (
                                  <div
                                    data-ss="ex-why-short"
                                    style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.45, marginTop: 6 }}
                                  >
                                    <span
                                      style={{ color: mode === 'strongman' ? ACCENT_STRONG : ACCENT, fontWeight: 700 }}
                                    >
                                      {L('Что:', 'What:')}{' '}
                                    </span>
                                    {why.what}
                                  </div>
                                )}
                                <div
                                  data-ss="ex-why-actions"
                                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}
                                >
                                  <button
                                    type="button"
                                    data-ss="ex-why-open"
                                    aria-haspopup="dialog"
                                    aria-label={L(`Почему упражнение: ${ex.name}`, `Why exercise: ${ex.name}`)}
                                    onClick={() => openWhyExercise(wk.week, sess.day, exIdx, ex.name)}
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 10px',
                                      fontSize: 12,
                                      background: 'var(--surface-2, #181d26)',
                                      color: 'var(--text, #f8fafc)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <SsIcon name="info" size={15} /> {L('Почему?', 'Why?')}
                                  </button>
                                  <button
                                    type="button"
                                    data-ss="ex-weight-why"
                                    aria-haspopup="dialog"
                                    aria-label={L(
                                      `Как получился вес: ${ex.name}`,
                                      `How the weight was calculated: ${ex.name}`,
                                    )}
                                    onClick={() =>
                                      openWhyWeight(
                                        wk.week,
                                        sess.day,
                                        exIdx,
                                        ex.name,
                                        Array.isArray(ex.workSets) ? ex.workSets.length : 0,
                                      )
                                    }
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '8px 10px',
                                      fontSize: 12,
                                      background: 'var(--surface-2, #181d26)',
                                      color: 'var(--text, #f8fafc)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <SsIcon name="scale" size={15} />{' '}
                                    {L('Как получился вес?', 'How was the weight calculated?')}
                                  </button>
                                </div>
                                {exOpen && (
                                  <>
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
                                        gap: 6,
                                        marginTop: 8,
                                      }}
                                    >
                                      <DraftNumberInput
                                        value={ex.weight}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { weight: v }, occurrence)}
                                        min={0}
                                        max={500}
                                        msg={L('⚠ Вес 0–500', '⚠ Weight 0–500')}
                                        inputMode="decimal"
                                        doMsg={doMsg}
                                        type="number"
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="кг"
                                        ariaLabel={L(`Вес: ${ex.name}`, `Weight: ${ex.name}`)}
                                      />
                                      <DraftRepsInput
                                        value={ex.reps}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { reps: v }, occurrence)}
                                        inputMode="numeric"
                                        doMsg={doMsg}
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="повт"
                                        ariaLabel={L(`Повторы: ${ex.name}`, `Reps: ${ex.name}`)}
                                      />
                                      <DraftNumberInput
                                        value={ex.rir}
                                        commit={(v) => onUpdateEx(wkIdx, sess.day, ex.id, { rir: v }, occurrence)}
                                        min={0}
                                        max={5}
                                        msg="⚠ RIR 0–5"
                                        inputMode="numeric"
                                        doMsg={doMsg}
                                        type="number"
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="RIR"
                                        ariaLabel={`RIR: ${ex.name}`}
                                      />
                                      <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wkIdx, sess.day, ex.id, -1, occurrence)}
                                          aria-label={L(`Выше: ${ex.name}`, `Up: ${ex.name}`)}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'var(--surface-2, #181d26)',
                                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                            color: 'var(--text, #f8fafc)',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↑
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wkIdx, sess.day, ex.id, 1, occurrence)}
                                          aria-label={L(`Ниже: ${ex.name}`, `Down: ${ex.name}`)}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'var(--surface-2, #181d26)',
                                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                            color: 'var(--text, #f8fafc)',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↓
                                        </button>
                                      </div>
                                    </div>
                                    <div
                                      data-ss="ex-actions"
                                      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
                                    >
                                      <button
                                        type="button"
                                        data-ss="apply-weeks"
                                        aria-label={L(
                                          'Применить упражнение ко всем неделям',
                                          'Apply exercise to all weeks',
                                        )}
                                        onClick={() => applyExerciseToAllWeeks(wk.week, sess.day, ex, occurrence)}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {L('⇅ В недели', '⇅ To weeks')}
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="remove-exercise"
                                        aria-label={L('Удалить упражнение', 'Delete exercise')}
                                        aria-expanded={removeOpen}
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setReplaceFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyFor(null);
                                          setRemoveFor((prev) => (prev === removeKey ? null : removeKey));
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,59,48,0.10)',
                                          border: '1px solid rgba(255,59,48,0.26)',
                                          color: 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {L('🗑 Удалить', '🗑 Delete')}
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="copy-exercise"
                                        aria-label={L(
                                          'Копировать упражнение в другую сессию',
                                          'Copy exercise to another session',
                                        )}
                                        aria-expanded={copyOpen}
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setRemoveFor(null);
                                          setReplaceFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyStatus(null);
                                          setCopyFilter('');
                                          setCopySourceMode(false);
                                          setCopySourceSession(null);
                                          setCopySourcePick(null);
                                          setCopyFor((prev) => (prev === copyKey ? null : copyKey));
                                        }}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {L('⧉ В сессию…', '⧉ To session…')}
                                      </button>
                                      <button
                                        type="button"
                                        data-ss="superset-toggle"
                                        aria-label={
                                          exSupersetGroup
                                            ? L('Убрать упражнение из суперсета', 'Remove exercise from superset')
                                            : L(
                                                'Связать с следующим упражнением в суперсете',
                                                'Link with next exercise in a superset',
                                              )
                                        }
                                        disabled={supersetDisabled}
                                        aria-disabled={supersetDisabled ? 'true' : undefined}
                                        title={
                                          supersetDisabled
                                            ? L(
                                                'Нет следующего упражнения для суперсета',
                                                'No next exercise for the superset',
                                              )
                                            : undefined
                                        }
                                        onClick={() => handleToggleSuperset(wk.week, sess.day, ex, occurrence)}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                          opacity: supersetDisabled ? 0.45 : 1,
                                          cursor: supersetDisabled ? 'not-allowed' : 'pointer',
                                        }}
                                      >
                                        {exSupersetGroup
                                          ? L('⛓ Разъединить', '⛓ Unlink')
                                          : L('⛓ В суперсет', '⛓ To superset')}
                                      </button>
                                      {exSupersetGroup && (
                                        <button
                                          type="button"
                                          data-ss="superset-add-next"
                                          aria-label={L(
                                            `Добавить следующее упражнение в суперсет ${supersetLabel || exSupersetGroup}`,
                                            `Add next exercise to superset ${supersetLabel || exSupersetGroup}`,
                                          )}
                                          disabled={supersetAddDisabled}
                                          aria-disabled={supersetAddDisabled ? 'true' : undefined}
                                          title={
                                            supersetAddDisabled ? (supersetAddDisabledReason ?? undefined) : undefined
                                          }
                                          onClick={() => handleAddNextToSuperset(wk.week, sess.day, ex, occurrence)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 10px',
                                            fontSize: 11,
                                            background: 'rgba(168,85,247,0.10)',
                                            border: '1px solid rgba(168,85,247,0.26)',
                                            color: 'var(--text, #f8fafc)',
                                            opacity: supersetAddDisabled ? 0.45 : 1,
                                            cursor: supersetAddDisabled ? 'not-allowed' : 'pointer',
                                          }}
                                        >
                                          {L('⛓+ В суперсет', '⛓+ To superset')}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDupWeekConfirm(null);
                                          closePhaseTitleEditor();
                                          setRemoveFor(null);
                                          setAddFor(null);
                                          setAddQuery('');
                                          setCopyFor(null);
                                          setReplaceFor((prev) => (prev === replaceKey ? null : replaceKey));
                                        }}
                                        aria-label={L(`Заменить: ${ex.name}`, `Replace: ${ex.name}`)}
                                        aria-expanded={replaceOpen}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {L('⇄ Заменить', '⇄ Replace')}
                                      </button>
                                    </div>
                                    {copyOpen &&
                                      (() => {
                                        const srcSessionWeek = copySourcePick ? copySourcePick.week : wk.week;
                                        const srcSessionDay = copySourcePick ? copySourcePick.day : sess.day;
                                        const showSourceSessions =
                                          copySourceMode && !copySourceSession && !copySourcePick;
                                        const showSourceExercises =
                                          copySourceMode && !!copySourceSession && !copySourcePick;
                                        const showTargets = !copySourceMode || !!copySourcePick;
                                        const weekHeadingText = (g: {
                                          week: number;
                                          phase: string;
                                          deload: boolean;
                                          taper: boolean;
                                        }) =>
                                          `${L('Нед', 'Wk')} ${g.week} · ${phaseText(g.phase)}${
                                            g.deload ? L(' · разгрузка', ' · deload') : ''
                                          }${g.taper ? L(' · тапер', ' · taper') : ''}`;
                                        // Волна 20 (B-17): цели и сессии-источники группируются по неделям и фильтруются.
                                        const targetGroups = showTargets
                                          ? plan.weeksData
                                              .map((tw) => ({
                                                week: tw.week,
                                                phase: tw.phase,
                                                deload: tw.deload === true,
                                                taper: (tw as any).taper === true,
                                                sessions: (tw.sessions || []).filter(
                                                  (ts) =>
                                                    !(tw.week === srcSessionWeek && ts.day === srcSessionDay) &&
                                                    copySessionMatchesFilter(
                                                      tw.week,
                                                      ts.day,
                                                      ts.sessionTag,
                                                      copyFilter,
                                                    ),
                                                ),
                                              }))
                                              .filter((g) => g.sessions.length > 0)
                                          : [];
                                        const sourceGroups = showSourceSessions
                                          ? plan.weeksData
                                              .map((tw) => ({
                                                week: tw.week,
                                                phase: tw.phase,
                                                deload: tw.deload === true,
                                                taper: (tw as any).taper === true,
                                                sessions: (tw.sessions || []).filter(
                                                  (ts) =>
                                                    !(tw.week === wk.week && ts.day === sess.day) &&
                                                    copySessionMatchesFilter(
                                                      tw.week,
                                                      ts.day,
                                                      ts.sessionTag,
                                                      copyFilter,
                                                    ),
                                                ),
                                              }))
                                              .filter((g) => g.sessions.length > 0)
                                          : [];
                                        const totalTargets = showTargets
                                          ? plan.weeksData.reduce(
                                              (n, tw) =>
                                                n +
                                                (tw.sessions || []).filter(
                                                  (ts) => !(tw.week === srcSessionWeek && ts.day === srcSessionDay),
                                                ).length,
                                              0,
                                            )
                                          : 0;
                                        const shownTargets = targetGroups.reduce((n, g) => n + g.sessions.length, 0);
                                        const filterActive = copyFilter.trim() !== '';
                                        const sourceSessionObj =
                                          showSourceExercises && copySourceSession
                                            ? plan.weeksData
                                                .find((tw) => tw.week === copySourceSession.week)
                                                ?.sessions?.find((ts) => ts.day === copySourceSession.day)
                                            : null;
                                        const sourceExercises = sourceSessionObj
                                          ? (sourceSessionObj.exercises || []).map((sex, idx, arr) => ({
                                              ex: sex,
                                              occurrence: arr.slice(0, idx).filter((p) => p.id === sex.id).length,
                                            }))
                                          : [];
                                        const headingText = copySourcePick
                                          ? L(
                                              `Выбрано: ${copySourcePick.name} (нед ${copySourcePick.week} · дн ${copySourcePick.day}) → цель:`,
                                              `Selected: ${copySourcePick.name} (wk ${copySourcePick.week} · day ${copySourcePick.day}) → target:`,
                                            )
                                          : showSourceExercises && copySourceSession
                                            ? L(
                                                `Источник: нед ${copySourceSession.week} · дн ${copySourceSession.day} — выберите упражнение:`,
                                                `Source: wk ${copySourceSession.week} · day ${copySourceSession.day} — choose an exercise:`,
                                              )
                                            : copySourceMode
                                              ? L(
                                                  'Из другой сессии: выберите сессию-источник:',
                                                  'From another session: choose the source session:',
                                                )
                                              : L(`Копировать «${ex.name}» в сессию:`, `Copy “${ex.name}” to session:`);
                                        return (
                                          <div
                                            data-ss="copy-exercise-panel"
                                            style={{
                                              marginTop: 8,
                                              display: 'flex',
                                              flexDirection: 'column',
                                              gap: 6,
                                              background: 'var(--surface-2, #181d26)',
                                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              borderRadius: 8,
                                              padding: '8px 10px',
                                              minWidth: 0,
                                              maxWidth: '100%',
                                            }}
                                          >
                                            <div
                                              style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 6,
                                                flexWrap: 'wrap',
                                              }}
                                            >
                                              <div
                                                data-ss="copy-exercise-heading"
                                                style={{
                                                  fontSize: 10,
                                                  color: TEXT_3,
                                                  flex: '1 1 140px',
                                                  minWidth: 0,
                                                  overflowWrap: 'anywhere',
                                                }}
                                              >
                                                {headingText}
                                              </div>
                                              <button
                                                type="button"
                                                data-ss="copy-exercise-close"
                                                aria-label={L(
                                                  'Закрыть копирование упражнения',
                                                  'Close exercise copying',
                                                )}
                                                onClick={closeCopyPanel}
                                                style={{
                                                  ...BTN_SMALL,
                                                  minHeight: 44,
                                                  padding: '8px 12px',
                                                  fontSize: 12,
                                                  background: 'var(--surface-2, #181d26)',
                                                  color: 'var(--text, #f8fafc)',
                                                }}
                                              >
                                                {L('✕ Закрыть', '✕ Close')}
                                              </button>
                                            </div>
                                            <div
                                              style={{
                                                display: 'flex',
                                                gap: 6,
                                                flexWrap: 'wrap',
                                                alignItems: 'center',
                                              }}
                                            >
                                              <button
                                                type="button"
                                                data-ss="copy-exercise-source-open"
                                                aria-label={
                                                  copySourceMode
                                                    ? L(
                                                        'Вернуться к копированию текущего упражнения',
                                                        'Back to copying the current exercise',
                                                      )
                                                    : L(
                                                        'Копировать упражнение из другой сессии',
                                                        'Copy exercise from another session',
                                                      )
                                                }
                                                aria-expanded={copySourceMode}
                                                onClick={() => {
                                                  setCopyStatus(null);
                                                  if (copySourceMode) {
                                                    clearCopySource();
                                                  } else {
                                                    setCopySourceMode(true);
                                                    setCopySourceSession(null);
                                                    setCopySourcePick(null);
                                                  }
                                                }}
                                                style={{
                                                  ...BTN_SMALL,
                                                  minHeight: 44,
                                                  padding: '8px 10px',
                                                  fontSize: 11,
                                                  background: copySourceMode
                                                    ? 'rgba(0,230,138,0.14)'
                                                    : 'var(--surface-2, #181d26)',
                                                  color: 'var(--text, #f8fafc)',
                                                  maxWidth: '100%',
                                                  overflowWrap: 'anywhere',
                                                }}
                                              >
                                                {copySourceMode
                                                  ? L('⧉ К текущему упражнению', '⧉ To current exercise')
                                                  : L('⧉ Из другой сессии…', '⧉ From another session…')}
                                              </button>
                                              {copySourceMode && (copySourceSession || copySourcePick) && (
                                                <button
                                                  type="button"
                                                  data-ss="copy-exercise-source-back"
                                                  aria-label={L(
                                                    'Вернуться к списку сессий-источников',
                                                    'Back to source session list',
                                                  )}
                                                  onClick={() => {
                                                    setCopySourceSession(null);
                                                    setCopySourcePick(null);
                                                  }}
                                                  style={{
                                                    ...BTN_SMALL,
                                                    minHeight: 44,
                                                    padding: '8px 10px',
                                                    fontSize: 11,
                                                    background: 'var(--surface-2, #181d26)',
                                                    color: 'var(--text, #f8fafc)',
                                                    maxWidth: '100%',
                                                    overflowWrap: 'anywhere',
                                                  }}
                                                >
                                                  {L('← К сессиям', '← To sessions')}
                                                </button>
                                              )}
                                              {copySourceMode && (copySourceSession || copySourcePick) && (
                                                <button
                                                  type="button"
                                                  data-ss="copy-exercise-source-reset"
                                                  aria-label={L('Сбросить источник', 'Reset source')}
                                                  onClick={clearCopySource}
                                                  style={{
                                                    ...BTN_SMALL,
                                                    minHeight: 44,
                                                    padding: '8px 10px',
                                                    fontSize: 11,
                                                    background: 'var(--surface-2, #181d26)',
                                                    color: 'var(--text, #f8fafc)',
                                                    maxWidth: '100%',
                                                    overflowWrap: 'anywhere',
                                                  }}
                                                >
                                                  {L('Сбросить источник', 'Reset source')}
                                                </button>
                                              )}
                                            </div>
                                            {(showTargets || showSourceSessions) && (
                                              <input
                                                data-ss="copy-exercise-filter"
                                                type="text"
                                                value={copyFilter}
                                                onChange={(e) => setCopyFilter(e.target.value)}
                                                placeholder={L(
                                                  'Фильтр: нед 2, день 3, тег…',
                                                  'Filter: wk 2, day 3, tag…',
                                                )}
                                                aria-label={L(
                                                  'Фильтр сессий по неделе, дню или тегу',
                                                  'Filter sessions by week, day or tag',
                                                )}
                                                autoComplete="off"
                                                style={{
                                                  ...INPUT,
                                                  minHeight: 44,
                                                  padding: '8px 10px',
                                                  fontSize: 13,
                                                  minWidth: 0,
                                                  width: '100%',
                                                  boxSizing: 'border-box',
                                                }}
                                              />
                                            )}
                                            {showSourceSessions && (
                                              <div
                                                data-ss="copy-exercise-sources"
                                                style={{
                                                  maxHeight: 180,
                                                  overflowY: 'auto',
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  gap: 6,
                                                }}
                                              >
                                                {sourceGroups.length === 0 ? (
                                                  <div
                                                    data-ss="copy-exercise-empty"
                                                    style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                  >
                                                    {L('Нет подходящих сессий', 'No matching sessions')}
                                                  </div>
                                                ) : (
                                                  sourceGroups.map((g) => (
                                                    <div
                                                      key={g.week}
                                                      style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: 4,
                                                        minWidth: 0,
                                                      }}
                                                    >
                                                      <div
                                                        data-ss="copy-exercise-week"
                                                        data-week={g.week}
                                                        style={{ fontSize: 10, fontWeight: 700, color: TEXT_2 }}
                                                      >
                                                        {weekHeadingText(g)}
                                                      </div>
                                                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                        {g.sessions.map((ts) => (
                                                          <button
                                                            key={ts.day}
                                                            type="button"
                                                            data-ss="copy-exercise-source-session"
                                                            data-week={g.week}
                                                            data-day={ts.day}
                                                            aria-label={L(
                                                              `Выбрать источник: неделя ${g.week} день ${ts.day}`,
                                                              `Choose source: week ${g.week} day ${ts.day}`,
                                                            )}
                                                            onClick={() => {
                                                              setCopySourceSession({ week: g.week, day: ts.day });
                                                              setCopySourcePick(null);
                                                              setCopyFilter('');
                                                            }}
                                                            style={{
                                                              ...BTN_SMALL,
                                                              minHeight: 44,
                                                              padding: '8px 10px',
                                                              fontSize: 11,
                                                              background: 'var(--surface-2, #181d26)',
                                                              color: 'var(--text, #f8fafc)',
                                                              maxWidth: '100%',
                                                              overflowWrap: 'anywhere',
                                                            }}
                                                          >
                                                            {L('Нед', 'Wk')} {g.week} · {L('День', 'Day')} {ts.day} ·{' '}
                                                            {sessionTagRu(ts.sessionTag)}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    </div>
                                                  ))
                                                )}
                                              </div>
                                            )}
                                            {showSourceExercises && sourceSessionObj && (
                                              <div
                                                data-ss="copy-exercise-source-exercises"
                                                style={{
                                                  display: 'flex',
                                                  gap: 6,
                                                  flexWrap: 'wrap',
                                                  maxHeight: 180,
                                                  overflowY: 'auto',
                                                }}
                                              >
                                                {sourceExercises.length === 0 ? (
                                                  <div
                                                    data-ss="copy-exercise-empty"
                                                    style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                  >
                                                    {L('Нет подходящих сессий', 'No matching sessions')}
                                                  </div>
                                                ) : (
                                                  sourceExercises.map(({ ex: sex, occurrence: sOcc }) => {
                                                    const scheme = `${Number(sex.sets) || (sex.workSets?.length ?? 0)}×${sex.reps || '—'}${
                                                      Number(sex.weight) > 0 ? ` · ${sex.weight} ${L('кг', 'kg')}` : ''
                                                    }`;
                                                    const dupNote =
                                                      sOcc > 0
                                                        ? L(` · дубль ${sOcc + 1}`, ` · duplicate ${sOcc + 1}`)
                                                        : '';
                                                    return (
                                                      <button
                                                        key={`${sex.id}-${sOcc}`}
                                                        type="button"
                                                        data-ss="copy-exercise-source"
                                                        data-exercise-id={sex.id}
                                                        data-occurrence={sOcc}
                                                        aria-label={L(
                                                          `Выбрать источник: ${sex.name}${dupNote} (${scheme})`,
                                                          `Choose source: ${sex.name}${dupNote} (${scheme})`,
                                                        )}
                                                        onClick={() => {
                                                          if (!copySourceSession) return;
                                                          setCopySourcePick({
                                                            week: copySourceSession.week,
                                                            day: copySourceSession.day,
                                                            exerciseId: sex.id,
                                                            occurrence: sOcc,
                                                            name: sex.name,
                                                          });
                                                        }}
                                                        style={{
                                                          ...BTN_SMALL,
                                                          minHeight: 44,
                                                          padding: '8px 10px',
                                                          fontSize: 11,
                                                          background: 'var(--surface-2, #181d26)',
                                                          color: 'var(--text, #f8fafc)',
                                                          display: 'flex',
                                                          flexDirection: 'column',
                                                          alignItems: 'flex-start',
                                                          gap: 2,
                                                          textAlign: 'left',
                                                          maxWidth: '100%',
                                                          overflowWrap: 'anywhere',
                                                        }}
                                                      >
                                                        <span style={{ fontWeight: 700 }}>
                                                          {sex.name}
                                                          {dupNote}
                                                        </span>
                                                        <span
                                                          style={{
                                                            fontSize: 10,
                                                            fontWeight: 500,
                                                            color: TEXT_2,
                                                            lineHeight: 1.3,
                                                          }}
                                                        >
                                                          {scheme}
                                                        </span>
                                                      </button>
                                                    );
                                                  })
                                                )}
                                              </div>
                                            )}
                                            {showTargets && (
                                              <>
                                                {filterActive && (
                                                  <div
                                                    data-ss="copy-exercise-count"
                                                    style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                                  >
                                                    {L(
                                                      `Показано ${shownTargets} из ${totalTargets}`,
                                                      `Showing ${shownTargets} of ${totalTargets}`,
                                                    )}
                                                  </div>
                                                )}
                                                {!filterActive && totalTargets > 12 && (
                                                  <div
                                                    data-ss="copy-exercise-hint"
                                                    style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}
                                                  >
                                                    {L(
                                                      `Всего сессий: ${totalTargets} — фильтр сузит список`,
                                                      `Total sessions: ${totalTargets} — filter will narrow the list`,
                                                    )}
                                                  </div>
                                                )}
                                                <div
                                                  data-ss="copy-exercise-targets"
                                                  style={{
                                                    maxHeight: 180,
                                                    overflowY: 'auto',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 6,
                                                  }}
                                                >
                                                  {targetGroups.length === 0 ? (
                                                    <div
                                                      data-ss="copy-exercise-empty"
                                                      style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                                    >
                                                      {L('Нет подходящих сессий', 'No matching sessions')}
                                                    </div>
                                                  ) : (
                                                    targetGroups.map((g) => (
                                                      <div
                                                        key={g.week}
                                                        style={{
                                                          display: 'flex',
                                                          flexDirection: 'column',
                                                          gap: 4,
                                                          minWidth: 0,
                                                        }}
                                                      >
                                                        <div
                                                          data-ss="copy-exercise-week"
                                                          data-week={g.week}
                                                          style={{ fontSize: 10, fontWeight: 700, color: TEXT_2 }}
                                                        >
                                                          {weekHeadingText(g)}
                                                        </div>
                                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                          {g.sessions.map((ts) => (
                                                            <button
                                                              key={ts.day}
                                                              type="button"
                                                              data-ss="copy-exercise-target"
                                                              data-week={g.week}
                                                              data-day={ts.day}
                                                              aria-label={L(
                                                                `Копировать в неделю ${g.week} день ${ts.day}`,
                                                                `Copy to week ${g.week} day ${ts.day}`,
                                                              )}
                                                              onClick={() =>
                                                                copySourcePick
                                                                  ? runCopyExercise(
                                                                      {
                                                                        week: copySourcePick.week,
                                                                        day: copySourcePick.day,
                                                                        exerciseId: copySourcePick.exerciseId,
                                                                        occurrence: copySourcePick.occurrence,
                                                                      },
                                                                      copyKey,
                                                                      g.week,
                                                                      ts.day,
                                                                    )
                                                                  : handleCopyExercise(
                                                                      wk.week,
                                                                      sess.day,
                                                                      ex,
                                                                      occurrence,
                                                                      copyKey,
                                                                      g.week,
                                                                      ts.day,
                                                                    )
                                                              }
                                                              style={{
                                                                ...BTN_SMALL,
                                                                minHeight: 44,
                                                                padding: '8px 10px',
                                                                fontSize: 11,
                                                                background: 'var(--surface-2, #181d26)',
                                                                color: 'var(--text, #f8fafc)',
                                                                maxWidth: '100%',
                                                                overflowWrap: 'anywhere',
                                                              }}
                                                            >
                                                              {L('Нед', 'Wk')} {g.week} · {L('День', 'Day')} {ts.day} ·{' '}
                                                              {sessionTagRu(ts.sessionTag)}
                                                            </button>
                                                          ))}
                                                        </div>
                                                      </div>
                                                    ))
                                                  )}
                                                </div>
                                              </>
                                            )}
                                          </div>
                                        );
                                      })()}
                                    {copyStatus && copyStatus.key === copyKey && (
                                      <div
                                        data-ss="copy-exercise-status"
                                        role="status"
                                        aria-live="polite"
                                        style={{
                                          marginTop: 6,
                                          fontSize: 11.5,
                                          lineHeight: 1.45,
                                          color:
                                            copyStatus.tone === 'err'
                                              ? '#ff453a'
                                              : copyStatus.tone === 'warn'
                                                ? '#ff9f0a'
                                                : '#30d158',
                                          overflowWrap: 'anywhere',
                                        }}
                                      >
                                        {copyStatus.text}
                                      </div>
                                    )}
                                    {removeOpen && (
                                      <div
                                        data-ss="remove-exercise-confirm"
                                        style={{
                                          marginTop: 8,
                                          display: 'flex',
                                          gap: 6,
                                          flexWrap: 'wrap',
                                          alignItems: 'center',
                                          background: 'rgba(255,59,48,0.08)',
                                          border: '1px solid rgba(255,59,48,0.25)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                          fontSize: 11.5,
                                          color: 'var(--text, #f8fafc)',
                                          lineHeight: 1.45,
                                        }}
                                      >
                                        <span style={{ flex: '1 1 100%' }}>
                                          {L(
                                            `Удалить «${ex.name}» из сессии дня?`,
                                            `Delete “${ex.name}” from the day session?`,
                                          )}
                                        </span>
                                        <button
                                          type="button"
                                          data-ss="remove-exercise-ok"
                                          onClick={() => confirmRemoveExercise(wk.week, sess.day, ex, occurrence)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            fontSize: 12,
                                            background: 'rgba(255,59,48,0.22)',
                                            border: '1px solid rgba(255,59,48,0.4)',
                                            color: 'var(--text, #f8fafc)',
                                          }}
                                        >
                                          {L('Удалить', 'Delete')}
                                        </button>
                                        <button
                                          type="button"
                                          data-ss="remove-exercise-cancel"
                                          onClick={() => setRemoveFor(null)}
                                          style={{
                                            ...BTN_SMALL,
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            fontSize: 12,
                                            background: 'var(--surface-2, #181d26)',
                                            color: 'var(--text, #f8fafc)',
                                          }}
                                        >
                                          {L('Отмена', 'Cancel')}
                                        </button>
                                      </div>
                                    )}
                                    {replaceOpen && (
                                      <div
                                        data-replace-for={replaceKey}
                                        style={{
                                          marginTop: 8,
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 6,
                                          background: 'var(--surface-2, #181d26)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                        }}
                                      >
                                        <div style={{ fontSize: 10, color: TEXT_3 }}>
                                          {L(`Заменить «${ex.name}» на:`, `Replace “${ex.name}” with:`)}
                                        </div>
                                        {(() => {
                                          const alts = suggestExerciseAlternativesForPlan(plan, ex);
                                          if (alts.length === 0) {
                                            return (
                                              <div
                                                data-ss="replace-empty"
                                                style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                              >
                                                {L(
                                                  'Нет подходящих альтернатив под оборудование/ограничения',
                                                  'No suitable alternatives for the equipment/restrictions',
                                                )}
                                              </div>
                                            );
                                          }
                                          return (
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                              {alts.map((alt) => {
                                                const oldPattern = String(ex.pattern ?? '');
                                                const nextPattern = String(alt.pattern ?? '');
                                                const patternChanged =
                                                  !!oldPattern && !!nextPattern && oldPattern !== nextPattern;
                                                const reasonText = alt.reason || alt.note || '';
                                                const patternText = patternChanged
                                                  ? L(
                                                      `сменит паттерн: ${oldPattern} → ${nextPattern}`,
                                                      `changes pattern: ${oldPattern} → ${nextPattern}`,
                                                    )
                                                  : '';
                                                const caption = [reasonText, patternText].filter(Boolean).join(' · ');
                                                return (
                                                  <button
                                                    key={alt.id}
                                                    type="button"
                                                    data-replace-alt={alt.id}
                                                    data-replace-priority={
                                                      alt.priority != null ? String(alt.priority) : undefined
                                                    }
                                                    aria-label={L(
                                                      `Заменить на ${alt.name}`,
                                                      `Replace with ${alt.name}`,
                                                    )}
                                                    title={alt.reason || alt.note}
                                                    onClick={() =>
                                                      applyExerciseReplace(wk.week, sess.day, ex.id, alt, occurrence)
                                                    }
                                                    style={{
                                                      ...BTN_SMALL,
                                                      minHeight: 44,
                                                      padding: '8px 12px',
                                                      fontSize: 12,
                                                      background: 'var(--surface-2, #181d26)',
                                                      color: 'var(--text, #f8fafc)',
                                                      display: 'flex',
                                                      flexDirection: 'column',
                                                      alignItems: 'flex-start',
                                                      gap: 2,
                                                      textAlign: 'left',
                                                    }}
                                                  >
                                                    <span style={{ fontWeight: 700 }}>{alt.name}</span>
                                                    {caption && (
                                                      <span
                                                        data-replace-caption="1"
                                                        style={{
                                                          fontSize: 10,
                                                          fontWeight: 500,
                                                          color: TEXT_2,
                                                          lineHeight: 1.35,
                                                        }}
                                                      >
                                                        {caption}
                                                      </span>
                                                    )}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}
                                    {ex.comment && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: 'var(--text, #f8fafc)',
                                          background:
                                            mode === 'strongman' ? 'rgba(245,158,11,0.08)' : 'rgba(48,209,88,0.08)',
                                          borderLeft: `2px solid ${mode === 'strongman' ? 'rgba(245,158,11,0.28)' : 'rgba(48,209,88,0.28)'}`,
                                          padding: '6px 8px',
                                          borderRadius: 6,
                                          lineHeight: 1.4,
                                          marginTop: 8,
                                        }}
                                      >
                                        {ex.comment}
                                      </div>
                                    )}
                                    {why && (
                                      <div
                                        data-ss="ex-why"
                                        style={{
                                          fontSize: 12,
                                          color: 'var(--text, #f8fafc)',
                                          background: 'var(--surface-2, #181d26)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                          lineHeight: 1.45,
                                          marginTop: 8,
                                        }}
                                      >
                                        <div>
                                          <b>{L('Что развивает:', 'What it develops:')}</b> {why.what}
                                        </div>
                                        <div>
                                          <b>{L('Зачем в плане:', 'Why it is in the plan:')}</b> {why.why}
                                        </div>
                                        <div>
                                          <b>{L('Техника:', 'Technique:')}</b> {why.technique}
                                        </div>
                                        <div style={{ color: '#fca5a5' }}>
                                          <b>{L('Ошибка:', 'Mistake:')}</b> {why.mistakes}
                                        </div>
                                        <div>
                                          <b>{L('Порядок в сессии:', 'Order in session:')}</b> {why.order} ·{' '}
                                          <b>{L('Прогрессия:', 'Progression:')}</b> {why.progression}
                                        </div>
                                        <div style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                                          {L('Источник:', 'Source:')} {why.source}
                                        </div>
                                      </div>
                                    )}
                                    {ex.warmupSets && ex.warmupSets.length > 0 && (
                                      <div
                                        style={{
                                          fontSize: 12,
                                          color: 'var(--text, #f8fafc)',
                                          opacity: 0.86,
                                          marginTop: 6,
                                        }}
                                      >
                                        {L('Разминка:', 'Warm-up:')}{' '}
                                        {ex.warmupSets.map((s) => `${s.reps}×${s.weight}${L('кг', 'kg')}`).join(' → ')}{' '}
                                        → {L('рабочие', 'working')}
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                                      {ex.workSets.map((s, si) => (
                                        <span
                                          key={si}
                                          data-ss="set-row"
                                          style={{
                                            display: 'flex',
                                            gap: 6,
                                            alignItems: 'center',
                                            background: 'var(--surface-2, #181d26)',
                                            padding: '6px 8px',
                                            borderRadius: 8,
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: 'var(--text, #f8fafc)',
                                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                            fontVariantNumeric: 'tabular-nums',
                                            minHeight: 44,
                                          }}
                                        >
                                          <span style={{ color: '#86efac', fontWeight: 800 }}>#{si + 1}</span>
                                          <DraftNumberInput
                                            value={s.weight}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { weight: v }, occurrence)
                                            }
                                            min={0}
                                            max={600}
                                            msg={L('⚠ Вес 0–600', '⚠ Weight 0–600')}
                                            inputMode="decimal"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 62,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'var(--surface-2, #181d26)',
                                              color: 'var(--text, #f8fafc)',
                                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={L(`Подход ${si + 1} вес`, `Set ${si + 1} weight`)}
                                          />
                                          {L('кг', 'kg')}
                                          <DraftNumberInput
                                            value={s.reps}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { reps: v }, occurrence)
                                            }
                                            min={1}
                                            max={20}
                                            integer
                                            msg={L('⚠ Повторы 1–20', '⚠ Reps 1–20')}
                                            inputMode="numeric"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 48,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'var(--surface-2, #181d26)',
                                              color: 'var(--text, #f8fafc)',
                                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={L(`Подход ${si + 1} повторы`, `Set ${si + 1} reps`)}
                                          />
                                          ×
                                          <DraftNumberInput
                                            value={s.rir}
                                            commit={(v) =>
                                              onUpdateSet(wkIdx, sess.day, ex.id, si, { rir: v }, occurrence)
                                            }
                                            min={0}
                                            max={5}
                                            msg="⚠ RIR 0–5"
                                            inputMode="numeric"
                                            doMsg={doMsg}
                                            type="number"
                                            style={{
                                              width: 46,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'var(--surface-2, #181d26)',
                                              color: 'var(--text, #f8fafc)',
                                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            ariaLabel={L(`Подход ${si + 1} RIR`, `Set ${si + 1} RIR`)}
                                          />
                                          RIR
                                          {(ex.id.includes('yoke') ||
                                            ex.id.includes('farmers') ||
                                            ex.id.includes('carry') ||
                                            ex.id.includes('husafell') ||
                                            ex.id.includes('frame') ||
                                            ex.id.includes('sled') ||
                                            ex.id.includes('tire') ||
                                            ex.id.includes('stone') ||
                                            ex.id.includes('sandbag')) && (
                                            <>
                                              <DraftNumberInput
                                                value={(s as any).distanceM}
                                                commit={(v) =>
                                                  onUpdateSet(
                                                    wkIdx,
                                                    sess.day,
                                                    ex.id,
                                                    si,
                                                    {
                                                      distanceM: v,
                                                    } as any,
                                                    occurrence,
                                                  )
                                                }
                                                min={5}
                                                max={100}
                                                msg={L('⚠ Дистанция 5–100 м', '⚠ Distance 5–100 m')}
                                                inputMode="numeric"
                                                doMsg={doMsg}
                                                type="number"
                                                placeholder={L('м', 'm')}
                                                title={L('дистанция м', 'distance m')}
                                                ariaLabel={L(
                                                  `Подход ${si + 1} дистанция, м`,
                                                  `Set ${si + 1} distance, m`,
                                                )}
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(255,159,10,0.10)',
                                                  color: 'var(--text, #f8fafc)',
                                                  border: '1px solid rgba(255,159,10,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                              <DraftNumberInput
                                                value={(s as any).timeCapS}
                                                commit={(v) =>
                                                  onUpdateSet(
                                                    wkIdx,
                                                    sess.day,
                                                    ex.id,
                                                    si,
                                                    {
                                                      timeCapS: v,
                                                    } as any,
                                                    occurrence,
                                                  )
                                                }
                                                min={10}
                                                max={300}
                                                msg={L('⚠ Лимит 10–300 с', '⚠ Time cap 10–300 s')}
                                                inputMode="numeric"
                                                doMsg={doMsg}
                                                type="number"
                                                placeholder={L('с', 's')}
                                                title={L('cap с', 'cap s')}
                                                ariaLabel={L(`Подход ${si + 1} лимит, с`, `Set ${si + 1} time cap, s`)}
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(59,130,246,0.10)',
                                                  color: 'var(--text, #f8fafc)',
                                                  border: '1px solid rgba(59,130,246,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                            </>
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <SectionCard
        icon="📚"
        title={
          plan.mode === 'strongman'
            ? L('Методика тренинга стронга', 'Strongman training methodology')
            : plan.mode === 'hybrid'
              ? L('Методика тренинга ТА и стронга', 'Weightlifting and strongman training methodology')
              : L('Методика тренинга тяжёлой атлетики', 'Olympic weightlifting training methodology')
        }
        subtitle={L('Что, зачем и почему в плане · источники', 'What, why and how in the plan · sources')}
        collapsible
        defaultOpen={false}
        summary={L(
          `${methodology.length} принципов · что/зачем/почему`,
          `${methodology.length} principles · what/why/how`,
        )}
      >
        <div data-ss="methodology" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {methodology.map((r) => (
            <div
              key={r.id}
              data-ss={`methodology-${r.id}`}
              style={{
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 8,
                padding: '8px 10px',
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: plan.mode === 'strongman' ? ACCENT_STRONG : ACCENT,
                }}
              >
                {r.title}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{r.body}</div>
              <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4, marginTop: 2 }}>
                {L('Источник:', 'Source:')} {r.source}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon="🗓️"
        title={L('Gantt фаз', 'Phase Gantt')}
        subtitle={L(
          'Накопление · интенсификация · пик · taper 1-2нед перед стартом',
          'Accumulation · intensification · peak · taper 1-2 wks before the meet',
        )}
        collapsible
        defaultOpen={false}
        summary={`${L(`${plan.weeks} нед`, `${plan.weeks} wks`)} · ${L(
          ruCount(plan.weeksData.length, RU_BLOCKS),
          `${plan.weeksData.length} ${plan.weeksData.length === 1 ? 'block' : 'blocks'}`,
        )}`}
      >
        <StrengthGantt weeks={plan.weeksData} totalWeeks={plan.weeks} />
        <div
          style={{
            fontSize: 12,
            color: TEXT_3,
            background: 'var(--surface-2, #181d26)',
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            lineHeight: 1.5,
          }}
        >
          {L(
            'Тапер (разгрузка объёма) 1–2 нед выносится отдельной фазой в Gantt.',
            'Taper (volume deload) 1–2 wks is shown as a separate phase in the Gantt.',
          )}{' '}
          {plan.mode === 'weightlifting' ? (
            <>
              {L(
                'С датой старта — дат-тейпер ТА. Cessation ТА: тяжёлая классика (рывок/толчок) по таблице TAPER_CESSATION_DAYS —',
                'With a meet date — WL date taper. Cessation WL: heavy classic (snatch/clean & jerk) per the TAPER_CESSATION_DAYS table —',
              )}{' '}
              {cessationDaysFor('snatch', sex)}/{cessationDaysFor('clean_and_jerk', sex)}
              {L(' д, приседы —', ' d, squats —')} {cessationDaysFor('front_squat', sex)}/
              {cessationDaysFor('back_squat', sex)}
              {L(' д', ' d')}
              {sex === 'male' ? L(' (мужчинам +1 д к базе таблицы)', ' (+1 d for men vs the table base)') : ''}
              {L('; W-1 объём ', '; W-1 volume ')}
              <b>×0.60</b>
              {L(' вес ', ' weight ')}
              <b>×0.90</b>, W-2 <b>×0.70</b> / <b>×0.92</b> (WL_TAPER).{' '}
              {L('Без даты — внешний тапер', 'Without a date — external taper')} <b>×0.55 → ×0.45</b>.
            </>
          ) : (
            <>
              {L('С датой старта работает', 'With a meet date, the')} <b>{L('дат-тейпер', 'date taper')}</b>
              {L(
                ': per-event cessation (йок/камень/тяга 7-8 д, лог/фермер 5-6 д) + Winwood W-1 ',
                ': per-event cessation (yoke/stone/deadlift 7-8 d, log/farmers 5-6 d) + Winwood W-1 ',
              )}
              <b>×0.45 int ×0.50</b>, W-2 <b>×0.55 int ×0.75</b>;{' '}
              {L('модель toro4 — мягче (', 'toro4 model is softer (')}
              <b>×0.65</b>
              {L('). Без даты — внешний тапер', '). Without a date — external taper')} <b>×0.55 → ×0.45</b>.
            </>
          )}
        </div>
      </SectionCard>

      <StrengthPlanVisualsCard plan={plan} />

      <PlanWlMeetCard plan={plan} bodyweight={bodyweight} sex={sex} />
      {(plan as any).mockMeet ? (
        <SectionCard
          icon="🏁"
          title={L('Mock-старт', 'Mock meet')}
          subtitle={L('Симуляция 3+3, не реальный старт', '3+3 simulation, not a real meet')}
          collapsible
          defaultOpen={false}
          summary={L(`тотал ${(plan as any).mockMeet.total} кг`, `total ${(plan as any).mockMeet.total} kg`)}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <Badge>
              {L('Рывок', 'Snatch')} <Highlight color="#30d158">{(plan as any).mockMeet.snatch.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              {L('Толчок', 'Clean & Jerk')}{' '}
              <Highlight color="#30d158">{(plan as any).mockMeet.cleanJerk.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              {L('Тотал', 'Total')} <Highlight color="#f59e0b">{(plan as any).mockMeet.total}</Highlight>
            </Badge>
          </div>
          {(plan as any).mockMeet.snatchWarmup?.length || (plan as any).mockMeet.cleanJerkWarmup?.length ? (
            <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
              {L('Разминка:', 'Warm-up:')} {L('рывок', 'snatch')}{' '}
              {(plan as any).mockMeet.snatchWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
              {' · '}
              {L('толчок', 'clean & jerk')}{' '}
              {(plan as any).mockMeet.cleanJerkWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
            </div>
          ) : null}
          {((plan as any).mockMeet.warnings || []).slice(0, 3).map((w: string, i: number) => (
            <div key={i} style={{ fontSize: 11, color: '#ff9f0a', marginTop: 4 }}>
              ⚠ {w}
            </div>
          ))}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{(plan as any).mockMeet.note}</div>
        </SectionCard>
      ) : null}
      {(plan.inputSnapshot as any)?.contest?.events?.length ? (
        <SectionCard
          icon="🏆"
          title={L('Контест-пакет', 'Contest package')}
          subtitle={`${L(
            ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS),
            `${(plan.inputSnapshot as any).contest.events.length} ${
              (plan.inputSnapshot as any).contest.events.length === 1 ? 'event' : 'events'
            }`,
          )} · ${contestStrategyRu((plan.inputSnapshot as any).contestStrategy)} · ${L(
            `тапер ≈${taperLengthDaysFor(plan.mode, sex)}д`,
            `taper ≈${taperLengthDaysFor(plan.mode, sex)}d`,
          )}`}
          strong
          collapsible
          defaultOpen={false}
          summary={`${L(
            ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS),
            `${(plan.inputSnapshot as any).contest.events.length} ${
              (plan.inputSnapshot as any).contest.events.length === 1 ? 'event' : 'events'
            }`,
          )} · ${contestStrategyRu((plan.inputSnapshot as any).contestStrategy)}`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(plan.inputSnapshot as any).contest.events.map((e: any, i: number) => (
              <span
                key={i}
                style={{
                  padding: '7px 12px',
                  borderRadius: 12,
                  background: 'rgba(245,158,11,0.10)',
                  border: '1px solid rgba(245,158,11,0.20)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--text, #f8fafc)',
                }}
              >
                <HighlightStrong>{(EVENT_META as any)[e.id]?.label || e.id}</HighlightStrong>{' '}
                {ruLabel(CONTEST_FORMAT_RU as Record<string, string>, e.format) || e.format}{' '}
                {e.weight ? `${e.weight}${L('кг', 'kg')}` : ''} {e.distanceM ? `${e.distanceM}${L('м', 'm')}` : ''}{' '}
                {e.timeCapS ? `cap${e.timeCapS}${L('с', 's')}` : ''} {e.heightCm ? `${e.heightCm}${L('см', 'cm')}` : ''}{' '}
                {e.turn ? L('разв.', 'turn') : ''}{' '}
                {TAPER_CESSATION_DAYS[e.id] ? `· cess ${cessationDaysFor(e.id, sex)}${L('д', 'd')}` : ''}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {(() => {
              const rows = (plan.inputSnapshot as any).contest.events.map((e: any) => {
                // P1-11: единый источник ПМ — тот же basePmFor, что у движка (без дублей цепочки).
                const label = (EVENT_META as any)[e.id]?.label || e.id;
                const weightKg = Number(e.weight);
                if (!(Number.isFinite(weightKg) && weightKg > 0)) {
                  return (
                    <span
                      key={e.id}
                      data-contest-event={e.id}
                      title={L(
                        'Вес ивента не задан — % ПМ не считается',
                        'Event weight not set — % 1RM is not calculated',
                      )}
                      style={{
                        padding: '7px 12px',
                        borderRadius: 12,
                        background: 'rgba(255,159,10,0.10)',
                        border: '1px solid rgba(255,159,10,0.18)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {label} {L('— нет данных', '— no data')}
                    </span>
                  );
                }
                const pm = basePmFor(e.id, plan.workMax);
                const fallbackKey = basePmFallbackKey(e.id, plan.workMax);
                const ratio = Math.round((pm / weightKg) * 100);
                const place = ratio >= 100 ? 1 : ratio >= 95 ? 2 : ratio >= 90 ? 3 : 4;
                return (
                  <span
                    key={e.id}
                    data-contest-event={e.id}
                    data-ratio={ratio}
                    data-demo-pm={fallbackKey ? '1' : undefined}
                    title={
                      fallbackKey
                        ? L(
                            `ПМ не задан (${fallbackKey}) — демо-ПМ basePmFor`,
                            `1RM not set (${fallbackKey}) — demo 1RM basePmFor`,
                          )
                        : undefined
                    }
                    style={{
                      padding: '7px 12px',
                      borderRadius: 12,
                      background: ratio >= 100 ? 'rgba(48,209,88,0.12)' : 'rgba(255,159,10,0.10)',
                      border: `1px solid ${ratio >= 100 ? 'rgba(48,209,88,0.22)' : 'rgba(255,159,10,0.18)'}`,
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {label} {ratio}% · P{place}
                  </span>
                );
              });
              return rows;
            })()}
          </div>
          <InfoBanner tone="strong" live={false}>
            {L(
              'Прогрессия: 85%→100% к контесту · дистанции/высота/cap/разворот из пакета · medley по implements контеста · стратегия ',
              'Progression: 85%→100% to the contest · distance/height/cap/turn from the package · medley by contest implements · strategy ',
            )}
            {contestStrategyRu((plan.inputSnapshot as any).contestStrategy)} →{' '}
            {(() => {
              const s = (plan.inputSnapshot as any).contestStrategy;
              const p = (SM_STRATEGY_PCT as any)[s] || SM_STRATEGY_PCT.balanced;
              return `${Math.round(p.opener * 100)}/${Math.round(p.second * 100)}/${Math.round(p.third * 100)}%`;
            })()}
          </InfoBanner>
        </SectionCard>
      ) : null}
      {(() => {
        const cond = buildConditioningRationale(1, plan.weeks, plan.mode);
        return cond.length && plan.mode === 'strongman' ? (
          <SectionCard
            icon="🏃"
            title={L('Кондиция', 'Conditioning')}
            subtitle={cond.join(' · ')}
            collapsible
            defaultOpen={false}
            summary={buildConditioningRationale(1, plan.weeks, plan.mode).join(' · ')}
          >
            <InfoBanner tone="info" live={false}>
              {L(
                'Фаза: alactic 8×10с/50с → lactic 5×60с/90с → aerobic Zone2 30′ · внезала high — пауза (Winwood 54% plyo)',
                'Phase: alactic 8×10s/50s → lactic 5×60s/90s → aerobic Zone2 30′ · outside high — pause (Winwood 54% plyo)',
              )}
            </InfoBanner>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {cond.map((c, i) => (
                <Badge key={i} color="#0a84ff" bg="rgba(10,132,255,0.08)" border="rgba(10,132,255,0.16)">
                  {c}
                </Badge>
              ))}
            </div>
          </SectionCard>
        ) : null;
      })()}
      {plan.mode !== 'weightlifting' && <SmEventPlanCard plan={plan} />}

      {/* Heatmap 4 rows (carry/stone/overhead / squat+deadlift) — P2 как CardioUI */}
      <SectionCard
        icon="🔥"
        title={L('Heatmap · 4 ряда', 'Heatmap · 4 rows')}
        subtitle={L(
          'Carry м / Stone подъёмы / Overhead+Жим / Присед+Тяга — как CardioUI 4 rows',
          'Carry m / Stone lifts / Overhead+Press / Squat+Deadlift — like CardioUI 4 rows',
        )}
        collapsible
        defaultOpen={false}
        summary={L('Carry · Stone · Overhead · Присед+Тяга', 'Carry · Stone · Overhead · Squat+Deadlift')}
      >
        <StrengthHeatmap weeksData={plan.weeksData as any} level={plan.level} />
      </SectionCard>

      {/* Medley EventCard — глобальные слайдеры distance/timeCap как в ТЗ K UI */}
      {plan.mode === 'strongman' && eventDaysCount > 0 && (
        <EventCard
          title={L('⛓️ Medley — цепь 2+1 в плане', '⛓️ Medley — chain 2+1 in the plan')}
          subtitle={`${L(
            ruCount(eventDaysCount, RU_EVENT_DAYS),
            `${eventDaysCount} ${eventDaysCount === 1 ? 'event day' : 'event days'}`,
          )} · ${L('90с переход · cap 30-180с (на ивент)', '90s transition · cap 30-180s (per event)')}`}
          events={medleyEvents}
          onChange={(id, patch) => onMedleyChange(id, patch)}
        />
      )}

      <PlanWeeksCompareCard
        plan={plan}
        compareA={compareA}
        compareB={compareB}
        weekOptions={weekOptions}
        setCmpWeekA={setCmpWeekA}
        setCmpWeekB={setCmpWeekB}
        weekCompare={weekCompare}
        weekCompareActual={weekCompareActual}
      />

      <div data-ss="plan-intensity-host">
        <StrengthPlanIntensityCard plan={plan} logs={sessionLogs} defaultOpen={false} />
      </div>

      {annual && (
        <>
          <SectionCard
            icon="🗓️"
            title={L('Годовой план', 'Annual plan')}
            subtitle={`${L(`${annual.totalWeeks} нед`, `${annual.totalWeeks} wks`)} · ${L(
              ruCount(annual.blocks.length, RU_BLOCKS),
              `${annual.blocks.length} ${annual.blocks.length === 1 ? 'block' : 'blocks'}`,
            )} · ${L('текущий', 'current')} ${L(`${plan.weeks} нед`, `${plan.weeks} wks`)}`}
            collapsible
            defaultOpen={false}
            summary={`${L(`${annual.totalWeeks} нед`, `${annual.totalWeeks} wks`)} · ${L(
              ruCount(annual.blocks.length, RU_BLOCKS),
              `${annual.blocks.length} ${annual.blocks.length === 1 ? 'block' : 'blocks'}`,
            )}`}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any) => {
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                return (
                  <span
                    key={b.id}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: `${col}14`,
                      border: `1px solid ${col}26`,
                      color: col,
                      fontSize: 12,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Highlight color={col}>
                      {L('Нед', 'Wk')} {b.startWeek}-{b.startWeek + b.weeks - 1}
                    </Highlight>
                    : {modeText(b.mode)} ×{b.weeks}
                    {((b as any).plan?.inputSnapshot as any)?.cycleId
                      ? ` · ${String(((b as any).plan.inputSnapshot as any).cycleId).replace(/^ss-/, '')}`
                      : ''}
                    {b.competitionDate ? ' 🏁' : ''}
                  </span>
                );
              })}
            </div>
            <div data-ss="annual-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                data-ss="annual-undo"
                aria-label={L('Отменить правку годового плана', 'Undo annual plan edit')}
                disabled={!annualCanUndo}
                onClick={handleAnnualUndo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanUndo ? 1 : 0.45,
                  cursor: annualCanUndo ? 'pointer' : 'not-allowed',
                }}
              >
                {L('↶ Отменить правку года', '↶ Undo year edit')}
              </button>
              <button
                type="button"
                data-ss="annual-redo"
                aria-label={L('Повторить правку годового плана', 'Redo annual plan edit')}
                disabled={!annualCanRedo}
                onClick={handleAnnualRedo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanRedo ? 1 : 0.45,
                  cursor: annualCanRedo ? 'pointer' : 'not-allowed',
                }}
              >
                {L('↷ Повторить', '↷ Redo')}
              </button>
              {annualMsg && (
                <span data-ss="annual-history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
                  {annualMsg}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any, idx: number) => {
                const planWeeksLen = b.plan && Array.isArray(b.plan.weeksData) ? b.plan.weeksData.length : null;
                const incDisabled = b.weeks >= 16 || (planWeeksLen != null && b.weeks >= planWeeksLen);
                const decDisabled = b.weeks <= 2;
                return (
                  <div
                    key={b.id}
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      background: 'var(--surface-2, #181d26)',
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--text, #f8fafc)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {idx + 1}. {b.weeks}
                      {L('нед', 'wk')}
                    </span>
                    <button
                      type="button"
                      aria-label={L(`Переместить блок ${idx + 1} раньше`, `Move block ${idx + 1} earlier`)}
                      disabled={idx === 0}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx - 1);
                        if (n) {
                          if (commitAnnualChange(n))
                            doMsg(L(`◀ блок ${idx + 1} → ${idx}`, `◀ block ${idx + 1} → ${idx}`), 1500);
                        }
                      }}
                      style={{ ...BTN_SMALL, padding: '8px 12px', fontSize: 13, opacity: idx === 0 ? 0.4 : 1 }}
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      aria-label={L(`Переместить блок ${idx + 1} позже`, `Move block ${idx + 1} later`)}
                      disabled={idx === annual.blocks.length - 1}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx + 1);
                        if (n) {
                          if (commitAnnualChange(n))
                            doMsg(L(`▶ блок ${idx + 1} → ${idx + 2}`, `▶ block ${idx + 1} → ${idx + 2}`), 1500);
                        }
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 12px',
                        fontSize: 13,
                        opacity: idx === annual.blocks.length - 1 ? 0.4 : 1,
                      }}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      aria-label={L(`Уменьшить недели блока ${idx + 1}`, `Decrease block ${idx + 1} weeks`)}
                      data-annual-id={b.id}
                      data-annual-action="weeks-dec"
                      disabled={decDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks - 1);
                        if (n) {
                          if (commitAnnualChange(n))
                            doMsg(
                              L(
                                `Блок ${idx + 1}: ${b.weeks} → ${b.weeks - 1} нед`,
                                `Block ${idx + 1}: ${b.weeks} → ${b.weeks - 1} wks`,
                              ),
                              1500,
                            );
                        } else
                          doMsg(
                            L(
                              'Блок не изменён (нельзя выйти за недели плана)',
                              'Block not changed (cannot go outside plan weeks)',
                            ),
                            2400,
                          );
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: decDisabled ? 0.4 : 1,
                      }}
                    >
                      {L('−1 нед', '−1 wk')}
                    </button>
                    <button
                      type="button"
                      aria-label={L(`Увеличить недели блока ${idx + 1}`, `Increase block ${idx + 1} weeks`)}
                      data-annual-id={b.id}
                      data-annual-action="weeks-inc"
                      disabled={incDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks + 1);
                        if (n) {
                          if (commitAnnualChange(n))
                            doMsg(
                              L(
                                `Блок ${idx + 1}: ${b.weeks} → ${b.weeks + 1} нед`,
                                `Block ${idx + 1}: ${b.weeks} → ${b.weeks + 1} wks`,
                              ),
                              1500,
                            );
                        } else
                          doMsg(
                            L(
                              'Блок не изменён (нельзя выйти за недели плана)',
                              'Block not changed (cannot go outside plan weeks)',
                            ),
                            2400,
                          );
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: incDisabled ? 0.4 : 1,
                      }}
                    >
                      {L('+1 нед', '+1 wk')}
                    </button>
                    <button
                      type="button"
                      aria-label={L(`Удалить блок ${idx + 1}`, `Delete block ${idx + 1}`)}
                      data-annual-id={b.id}
                      data-annual-action="remove"
                      disabled={annual.blocks.length <= 1}
                      onClick={() => {
                        const n = removeAnnualBlock(annual, b.id);
                        if (n) {
                          if (commitAnnualChange(n))
                            doMsg(L(`Блок ${idx + 1} удалён`, `Block ${idx + 1} deleted`), 1500);
                        } else doMsg(L('Блок не удалён', 'Block not deleted'), 1800);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: annual.blocks.length <= 1 ? 0.4 : 1,
                      }}
                    >
                      {L('✕ Удалить', '✕ Delete')}
                    </button>
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                height: 28,
                borderRadius: 14,
                overflow: 'hidden',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
              }}
            >
              {annual.blocks.map((b: any) => {
                const w = ((b.weeks / annual.totalWeeks) * 100).toFixed(1);
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                const grad = col;
                return (
                  <div
                    key={b.id}
                    title={`${modeText(b.mode)} ${b.weeks}${L('нед', 'wk')}${
                      b.competitionDate ? ` · 🏁 ${b.competitionDate}` : ''
                    }`}
                    style={{
                      width: `${w}%`,
                      background: grad,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      color: '#0b0f14',
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {b.weeks}
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: TEXT_3,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>{L('Нед', 'Wk')} 1</span>
              <span>
                {L('Нед', 'Wk')} {annual.totalWeeks}
              </span>
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--text, #f8fafc)',
                background: 'var(--surface-2, #181d26)',
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                lineHeight: 1.5,
              }}
            >
              {L('Синхронизация: ', 'Sync: ')}
              <Highlight>he_strength_annual_sync_v1</Highlight>
              {' · '}
              {L(
                'годовой доступен в дневнике и общем плане',
                'the annual plan is available in the diary and shared plan',
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {rankedCycles
                .filter((r) => !r.blocked)
                .map((r) => {
                  const id = r.cycle.meta.id;
                  const sel = annualCycleSel
                    ? annualCycleSel.includes(id)
                    : rankedCycles
                        .filter((x) => !x.blocked)
                        .slice(0, 3)
                        .some((x) => x.cycle.meta.id === id);
                  return (
                    <ChipToggle
                      key={id}
                      active={sel}
                      onClick={() =>
                        onAnnualCycleSel((prev) => {
                          const base =
                            prev ??
                            rankedCycles
                              .filter((x) => !x.blocked)
                              .slice(0, 3)
                              .map((x) => x.cycle.meta.id);
                          return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
                        })
                      }
                    >
                      {r.cycle.meta.title}
                    </ChipToggle>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={onBuildAnnualFromCycles}
              style={{
                ...BTN_SMALL,
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                color: 'var(--accent-contrast, #06281c)',
                border: '1px solid transparent',
              }}
            >
              {L(
                `📚 Год из циклов (${annualCycleSel?.length || 3})`,
                `📚 Year from cycles (${annualCycleSel?.length || 3})`,
              )}
            </button>
          </SectionCard>
          {plan.mode === 'strongman' && (
            <SectionCard
              icon="🗓️"
              title={L('Сезон — Multi-peak (PRO)', 'Season — Multi-peak (PRO)')}
              subtitle={L(
                `GPP ${seasonGppWeeks}w + 2 пика + transition ${seasonTransWeeks}w`,
                `GPP ${seasonGppWeeks}w + 2 peaks + transition ${seasonTransWeeks}w`,
              )}
              collapsible
              defaultOpen={false}
              summary={L(
                `GPP ${seasonGppWeeks}w · 2 пика · transition ${seasonTransWeeks}w`,
                `GPP ${seasonGppWeeks}w · 2 peaks · transition ${seasonTransWeeks}w`,
              )}
            >
              <GroupHeading
                icon="🏁"
                text={L('Сезон 2 пика', '2-peak season')}
                desc={L(
                  'GPP + пик 1 + transition + пик 2 (6 нед) — длину межсезонья и перехода задаёте вы',
                  'GPP + peak 1 + transition + peak 2 (6 wks) — you set the off-season and transition length',
                )}
              />
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>GPP</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  aria-label="GPP, недель"
                  value={seasonGppWeeks}
                  onChange={(e) => setSeasonGppWeeks(Math.max(2, Math.min(8, Number(e.target.value) || 4)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>{L('Переход', 'Transition')}</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  aria-label="Переход, недель"
                  value={seasonTransWeeks}
                  onChange={(e) => setSeasonTransWeeks(Math.max(1, Math.min(4, Number(e.target.value) || 2)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <button
                  type="button"
                  onClick={onBuildSeason}
                  style={{
                    ...BTN_SMALL,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    color: 'var(--accent-contrast, #06281c)',
                    border: '1px solid transparent',
                  }}
                >
                  {L('✦ Собрать сезон 2 пика', '✦ Build 2-peak season')}
                </button>
              </div>
              <InfoBanner tone="strong" live={false}>
                {L(
                  `Multi-peak: GPP ${seasonGppWeeks}w + пик 1 (${plan.weeks}w) + переход ${seasonTransWeeks}w + пик 2 (6w) — 1-й старт: дата конкурса (или +60 дн), 2-й: «Дата 2-го старта» (или +150 дн от первого), оба стронг`,
                  `Multi-peak: GPP ${seasonGppWeeks}w + peak 1 (${plan.weeks}w) + transition ${seasonTransWeeks}w + peak 2 (6w) — 1st meet: contest date (or +60 days), 2nd: “Date of 2nd meet” (or +150 days from the first), both strongman`,
                )}
              </InfoBanner>
            </SectionCard>
          )}
        </>
      )}

      {runnerOpen && plan && (
        <StrengthSessionRunner
          plan={plan}
          autoFocusClose={runnerFromLog}
          onClose={() => {
            setRunnerOpen(false);
            setRunnerFromLog(false);
          }}
          onLogChange={(action) => {
            setLogTick((t) => t + 1);
            onLogChange?.();
            doMsg(
              action === 'undone'
                ? L('↩ Сет отменён', '↩ Set undone')
                : L('Сет записан в дневник сессии', 'Set logged to session diary'),
            );
          }}
        />
      )}
      {meetOpen && <StrengthMeetDay plan={plan} onClose={() => setMeetOpen(false)} />}

      <div data-ss="exports">
        <SectionCard
          icon="📤"
          title={L('Экспорт и шаринг', 'Export & sharing')}
          subtitle={L(
            'Печать · CSV/XLSX · ICS · дайджест · в программу',
            'Print · CSV/XLSX · ICS · digest · to program',
          )}
          collapsible
          defaultOpen={false}
          summary={L('CSV · XLSX · ICS · печать', 'CSV · XLSX · ICS · print')}
        >
          <GroupHeading
            icon="⎙"
            text={L('Копировать и печать', 'Copy and print')}
            desc={L('Быстрый обмен и печать', 'Quick sharing and printing')}
          />
          {hasPlaceholderWorkMax && (
            <div style={{ marginBottom: 10 }}>
              <ChipToggle
                active={demoAckForId === plan.id}
                onClick={toggleDemoAck}
                ariaLabel={L('Понимаю, что план на демо-весах', 'I understand the plan uses demo weights')}
              >
                {L('Понимаю, что план на демо-весах', 'I understand the plan uses demo weights')}
              </ChipToggle>
            </div>
          )}
          {/* Общие 7 действий (buildStrengthSportReport, buildStrengthPrintHtml/printHtmlApk,
              shareStrengthDigest, copyOrShareText, CSV/XLSX/ICS) — в StrengthExportActions. */}
          <StrengthExportActions
            plan={plan}
            msg={msg}
            setMsg={setMsg}
            demoBlocked={demoBlocked}
            onDemoBlocked={() =>
              doMsg(
                L(
                  '⚠ Подтвердите демо-веса — план на placeholder-базе',
                  '⚠ Confirm demo weights — the plan is on a placeholder base',
                ),
                2400,
              )
            }
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
              gap: 10,
              marginTop: 10,
            }}
          >
            <button
              type="button"
              disabled={!plan}
              onClick={() => {
                setRunnerFromLog(false);
                setRunnerOpen((v) => !v);
              }}
              style={BTN}
            >
              {L('🏋 Тренировка', '🏋 Workout')}
            </button>
            {(plan.mode === 'weightlifting' || !!plan.wlMeetPlan) && (
              <button type="button" onClick={() => setMeetOpen((v) => !v)} style={BTN}>
                {L('🏁 Старт', '🏁 Meet')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (demoBlocked) {
                  doMsg(
                    L(
                      '⚠ Подтвердите демо-веса — план на placeholder-базе',
                      '⚠ Confirm demo weights — the plan is on a placeholder base',
                    ),
                    2400,
                  );
                  return;
                }
                onExportProgram();
              }}
              disabled={demoBlocked}
              title={demoBlocked ? L('Подтвердите демо-веса', 'Confirm demo weights') : undefined}
              style={{
                ...BTN_PRIMARY,
                opacity: demoBlocked ? 0.45 : 1,
                cursor: demoBlocked ? 'not-allowed' : 'pointer',
              }}
            >
              {L('✦ В программу', '✦ To program')}
            </button>
          </div>
          <div
            style={{
              fontSize: 12,
              color: TEXT_3,
              background: 'var(--surface-2, #181d26)',
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              lineHeight: 1.5,
            }}
          >
            <Highlight>{L('Экспорт', 'Export')}</Highlight>
            {L(
              ' — библиотека программ · печать · Telegram-шаринг · ICS · CSV/XLSX',
              ' — program library · print · Telegram sharing · ICS · CSV/XLSX',
            )}
          </div>
        </SectionCard>
      </div>
      <StrengthTrendsCard plan={plan} />
      <StrengthLogProgressCard
        plan={plan}
        logs={sessionLogs}
        onRefresh={bumpLogs}
        onOpenRunner={() => {
          setRunnerFromLog(true);
          setRunnerOpen(true);
        }}
        defaultOpen={false}
      />
      <StrengthCueLibraryCard />
      <StrengthCalendarCard plan={plan} />
      <StrengthRemindersCard plan={plan} />
      <StrengthTechniqueCard plan={plan} />
      {msg && (
        <InfoBanner tone={isSSWarnMsg(msg) ? 'warn' : 'ok'}>
          <Highlight>{msg}</Highlight>
        </InfoBanner>
      )}
      <SsWhySheet
        open={whySheet !== null}
        title={whySheet?.title || ''}
        level={whySheet?.level}
        onClose={() => setWhySheet(null)}
      >
        {whySheet?.nodes?.map((node) => (
          <SsWhyNodeView key={node.id} node={node} workMode={workMode} />
        ))}
      </SsWhySheet>
    </div>
  );
};
