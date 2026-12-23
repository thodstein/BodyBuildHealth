/**
 * bb-step-adjust.tsx — шаг 6 ББ-авто («🛠 Ручная коррекция»), вынесен из
 * god-component `BbAutoConstructor.tsx` (§4.3, этап 3). Перенос 1-в-1:
 * логика/тексты/стили не менялись, все state-ссылки/хендлеры переданы явными props.
 * Внутри — 4 секции: фидбэк план→выполнение, наглядность (heatmap/taper/таблица/FF),
 * план vs факт по дневнику, инструменты коррекции + инлайн-редактор упражнений.
 */
import React from 'react';
import { getExercisesByGroup } from '../../../core/exercise-catalog';
import { catalogByMuscle } from '../../../engines/bb/bb-catalog-index';
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import type { BBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import { isCompoundEx } from '../../../engines/bb/bb-session-order.engine';
import type { DUPMode } from '../../../engines/bb/bb-dup.engine';
import type { LoadStrategy } from '../../../engines/bb/bb-autocoach.engine';
import { getPlanFeedback } from '../../../engines/plan-execution-feedback.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import {
  buildBBMuscleHeatmap,
  BB_PHASE_COLOR,
  BB_PHASE_LABEL_RU,
  buildBBMesocycleTable,
  buildBBTaperCurve,
  buildBBFitnessFatigue,
  compareBBVariants,
  type WeekDateRange,
} from '../../../engines/bb/bb-visual.engine';
import { buildBBPlanFact, bbPlanFactSummary, bbAdherenceBadge } from '../../../engines/bb/bb-plan-fact.engine';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { extractMesocycleProgression } from '../../../engines/bb/bb-mesocycle-progression.engine';
import { TOUCH_LONG_PRESS_MS, TOUCH_MOVE_CANCEL_PX, nearestIndex } from './touch-reorder';
import type { BBContestCategory, ContestSpecialization } from '../../../engines/bb/bb-contest-prep.engine';
import { PlanFeedbackCard } from './PlanFeedbackCard';
import { BbWhySourcesCard } from './BbWhySourcesCard';
import { BbGuardrailsCard } from './BbGuardrailsCard';
import { BbRemindersCard } from './BbRemindersCard';
import { FFChart } from '../SRCBBScreen_parts/ProMetricsPanel';
import { PopupSelect, ExpandableCard } from '../SRCBBScreen_parts/TrainingPopups';
import { BTN, BTN_GHOST, IN, SMALL, H } from './training-ui';
import { PHASE_COLORS } from './PlanOutput';
import {
  CollapsibleCard,
  phaseForWeek,
  exerciseComment,
  backSubgroupLabel,
  armHeadLabel,
  bbExerciseIdentity,
  InlineNumInput,
  InlineTempoInput,
  computeBulkWeekEdits,
  propagateEditAcrossWeeks,
  type BBPhase,
  type Step,
  type BBInlineEdit,
} from './bb-auto-constructor-shared';
import { exerciseFeatureBadges, planSetsBreakdown, canonTechniqueId } from './bb-technique-display';
import { muscleLabel } from './bb-labels';
import type { SavedBBPlan } from './bb-plans-store';
import { ruCount, RU_SESSIONS } from '../../../engines/ru-plural';

export interface BbAdjustStepProps {
  builtPlan: BBPlan | null;
  metrics: BBPlanMetrics | null;
  setBuiltPlan: React.Dispatch<React.SetStateAction<BBPlan | null>>;
  bbWorkMax: Record<string, number>;
  loadStrategy: LoadStrategy;
  /** Инлайн-правки упражнений (ключ `${si}-${ei}`). */
  exerciseEdits: Record<string, BBInlineEdit>;
  setExerciseEdits: React.Dispatch<React.SetStateAction<Record<string, BBInlineEdit>>>;
  editsRef: React.MutableRefObject<Record<string, any>>;
  commitEdits: (next: Record<string, any>) => void;
  editsHistory: Array<Record<string, any>>;
  redosHistory: Array<Record<string, any>>;
  undoEdits: () => void;
  redoEdits: () => void;
  bulkModal: boolean;
  setBulkModal: React.Dispatch<React.SetStateAction<boolean>>;
  bulkField: 'sets' | 'reps' | 'weight' | 'restSeconds' | 'tempo';
  setBulkField: React.Dispatch<React.SetStateAction<'sets' | 'reps' | 'weight' | 'restSeconds' | 'tempo'>>;
  bulkMode: 'set' | 'mult';
  setBulkMode: React.Dispatch<React.SetStateAction<'set' | 'mult'>>;
  /** Пакетная правка недели: значение вводится как строка, чтобы пустое поле
   *  («стёрли число») не превращалось в 0 и не обнуляло неделю (аудит UI, P2). */
  bulkValue: string;
  setBulkValue: React.Dispatch<React.SetStateAction<string>>;
  bbWeekSel: number;
  setBbWeekSel: React.Dispatch<React.SetStateAction<number>>;
  bbWeeks: number;
  startDateInput: string;
  setStartDateInput: React.Dispatch<React.SetStateAction<string>>;
  currentWeek: WeekDateRange | undefined;
  /** Режим конструктора (generic_split | programs) — маршрут «Перестроить план». */
  planMode: string;
  savedPlans: SavedBBPlan[];
  showCompare: boolean;
  setShowCompare: React.Dispatch<React.SetStateAction<boolean>>;
  diffVariantId: string | null;
  setDiffVariantId: React.Dispatch<React.SetStateAction<string | null>>;
  diffPlan: any;
  peakWeekCategory: BBContestCategory;
  peakSpec: ContestSpecialization;
  weakPoints: string[];
  dupMode: DUPMode;
  flash: (m: string) => void;
  setStep: React.Dispatch<React.SetStateAction<Step>>;
  setExSwapModal: React.Dispatch<
    React.SetStateAction<{ si: number; ei: number; muscle: string; currentName: string } | null>
  >;
  adjustVolume: (mult: number) => void;
  adjustWeight: (mult: number) => void;
  handleSavePlan: () => void;
  handleSaveToMyPlans: () => void;
  handleSaveAsUserProgram: () => void;
  handleSaveVariant: () => void;
  handleSendToNutrition: () => void;
  handleSendToExecution: () => void;
  handlePrintPlan: () => void;
  handleExportIcs: () => void;
  handlePrintMesocycleTable: (weekNo?: number) => void;
  handleExportQualityReport: () => void;
  handleExportCSV: () => void;
  handleExportPlanJson?: () => void;
  handleImportPlanJson?: (rawText: string) => void;
  handleLoadVariant: (v: SavedBBPlan) => void;
  handleDeleteVariant: (id: string) => void;
  handleRenameVariant?: (id: string, currentName: string) => void;
  handleMoveExercise: (si: number, ei: number, dir: -1 | 1) => void;
  handleAddExercise?: (si: number, muscleHint?: string) => void;
  handleRemoveExercise?: (si: number, ei: number) => void;
  applyPeakWeekToCurrentPlan: (category: BBContestCategory, spec?: ContestSpecialization) => void;
  applyEditsToPlan: (plan: BBPlan) => BBPlan;
}

export const BbAdjustStep: React.FC<BbAdjustStepProps> = React.memo(
  ({
    builtPlan,
    metrics,
    setBuiltPlan,
    bbWorkMax,
    loadStrategy,
    exerciseEdits,
    setExerciseEdits,
    editsRef,
    commitEdits,
    editsHistory,
    redosHistory,
    undoEdits,
    redoEdits,
    bulkModal,
    setBulkModal,
    bulkField,
    setBulkField,
    bulkMode,
    setBulkMode,
    bulkValue,
    setBulkValue,
    bbWeekSel,
    setBbWeekSel,
    bbWeeks,
    startDateInput,
    setStartDateInput,
    currentWeek,
    planMode,
    savedPlans,
    showCompare,
    setShowCompare,
    diffVariantId,
    setDiffVariantId,
    diffPlan,
    peakWeekCategory,
    peakSpec,
    weakPoints,
    dupMode,
    flash,
    setStep,
    setExSwapModal,
    adjustVolume,
    adjustWeight,
    handleSavePlan,
    handleSaveToMyPlans,
    handleSaveAsUserProgram,
    handleSaveVariant,
    handleSendToNutrition,
    handleSendToExecution,
    handlePrintPlan,
    handleExportIcs,
    handlePrintMesocycleTable,
    handleExportQualityReport,
    handleExportCSV,
    handleExportPlanJson,
    handleImportPlanJson,
    handleLoadVariant,
    handleDeleteVariant,
    handleRenameVariant,
    handleMoveExercise,
    handleAddExercise,
    handleRemoveExercise,
    applyPeakWeekToCurrentPlan,
    applyEditsToPlan,
  }) => {
    const jsonFileInputRef = React.useRef<HTMLInputElement | null>(null);
    // Удаление варианта — только во втором клике (осознанное подтверждение, без hostile confirm()).
    const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
    const appliedPlan = React.useMemo(
      () => (builtPlan ? applyEditsToPlan(builtPlan) : null),
      [builtPlan, exerciseEdits, applyEditsToPlan],
    );
    const visualBundle = React.useMemo(() => {
      if (!appliedPlan) return null;
      const hm = buildBBMuscleHeatmap(appliedPlan);
      const hmWeeks = [...new Set(hm.map((h) => h.week))].sort((a, b) => a - b);
      const hmMuscles = [...new Set(hm.map((h) => h.muscle))];
      const taper = buildBBTaperCurve(appliedPlan);
      const mesoTable = buildBBMesocycleTable(appliedPlan);
      const ffSeries = buildBBFitnessFatigue(appliedPlan, { startDate: startDateInput || undefined });
      return { hm, hmWeeks, hmMuscles, taper, mesoTable, ffSeries };
    }, [appliedPlan, startDateInput]);
    const factData = React.useMemo(() => {
      if (!appliedPlan) return null;
      const diary = (() => {
        try {
          return loadSessions();
        } catch {
          return [];
        }
      })();
      return buildBBPlanFact(appliedPlan as any, diary as any, startDateInput || undefined);
    }, [appliedPlan, startDateInput]);
    if (!builtPlan || !metrics) return null;
    const W = builtPlan.weeks;
    const safeWeekSel = Math.max(1, Math.min(bbWeekSel, Math.max(1, W.length)));
    const wk = W[safeWeekSel - 1] || W[0];
    const currentPhase = ((wk as any).phase || ((wk as any).deload ? 'deload' : 'accumulation')) as BBPhase;
    return (
      <div>
        <div style={H}>🛠 Шаг 7: Ручная коррекция</div>
        {(() => {
          const fb = getPlanFeedback();
          return fb.reasons.length > 0 && fb.avgRpe > 0 ? (
            <CollapsibleCard
              title="📊 Фидбэк план → выполнение"
              defaultOpen={true}
              headerStyle={{
                background: 'var(--surface-2, #181d26)',
                color: 'var(--accent-purple, #a78bfa)',
              }}
              badge={fb.deloadRecommended ? 'разгрузка' : undefined}
            >
              {fb.deloadRecommended && (
                <div
                  style={{
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                    color: 'var(--danger, #ef4444)',
                    fontSize: 11,
                    fontWeight: 700,
                    marginBottom: 6,
                  }}
                >
                  ⛔ РЕКОМЕНДОВАНА РАЗГРУЗКА
                </div>
              )}
              {fb.reasons.map((r, i) => (
                <div key={i} style={{ fontSize: 11, color: 'var(--text, #fff)', marginBottom: 3, padding: '3px 0' }}>
                  {r}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                {fb.weightMultiplier !== 1 && (
                  <span
                    style={{
                      padding: '2px 6px',
                      borderRadius: 4,
                      fontSize: 11,
                      background: 'var(--info-soft, rgba(56,189,248,0.14))',
                      color: 'var(--info, #60a5fa)',
                    }}
                  >
                    Вес ×{fb.weightMultiplier}
                  </span>
                )}
                {fb.rirShift !== 0 && (
                  <span
                    style={{
                      padding: '2px 6px',
                      borderRadius: 4,
                      fontSize: 11,
                      background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      color: 'var(--warning, #f59e0b)',
                    }}
                  >
                    RIR {fb.rirShift > 0 ? '+' : ''}
                    {fb.rirShift}
                  </span>
                )}
                {fb.volumeMultiplier !== 1 && (
                  <span
                    style={{
                      padding: '2px 6px',
                      borderRadius: 4,
                      fontSize: 11,
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: 'var(--success, #22c55e)',
                    }}
                  >
                    Объём ×{fb.volumeMultiplier}
                  </span>
                )}
              </div>
            </CollapsibleCard>
          ) : null;
        })()}
        <PlanFeedbackCard plan={builtPlan} workMax={bbWorkMax} strategy={loadStrategy} onApply={setBuiltPlan} />
        <BbWhySourcesCard plan={builtPlan} />
        <BbGuardrailsCard plan={builtPlan} onSendToNutrition={handleSendToNutrition} />
        <BbRemindersCard plan={builtPlan} />
        <CollapsibleCard
          title="📊 Наглядность (heatmap · taper-кривая · объём)"
          defaultOpen={false}
          headerStyle={{
            background: 'var(--surface-2, #181d26)',
            color: 'var(--accent-purple, #a78bfa)',
          }}
          badge="мышца×неделя · тапер"
        >
          {visualBundle &&
            (() => {
              const { hm, hmWeeks, hmMuscles, taper, mesoTable, ffSeries } = visualBundle;
              const hmColor: Record<string, string> = {
                below_mev: 'var(--danger, #f87171)',
                mev_mav: 'var(--success, #22c55e)',
                above_mav: 'var(--warning, #f59e0b)',
                over_mrv: 'var(--danger, #ef4444)',
                none: 'var(--bb-tint-e5e7eb, #e5e7eb)',
              };
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 11, color: 'var(--text, #fff)' }}>
                    🧬 Heatmap «мышца × неделя» (объём по MEV/MAV/MRV):
                  </div>
                  <div style={{ overflowX: 'auto', scrollbarWidth: 'none' }}>
                    <table style={{ borderCollapse: 'collapse', fontSize: 10, minWidth: 300 }}>
                      <thead>
                        <tr>
                          <th
                            style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px', textAlign: 'left' }}
                          >
                            Мышца
                          </th>
                          {hmWeeks.map((w) => (
                            <th key={w} style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>
                              Нед {w}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {hmMuscles.map((m) => (
                          <tr key={m}>
                            <td style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>
                              {muscleLabel(m)}
                            </td>
                            {hmWeeks.map((w) => {
                              const c = hm.find((h) => h.muscle === m && h.week === w);
                              return (
                                <td
                                  key={w}
                                  style={{
                                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    textAlign: 'center',
                                    background: c ? hmColor[c.status] + '22' : 'transparent',
                                    color: c ? hmColor[c.status] : 'var(--border-strong, rgba(255,255,255,0.16))',
                                  }}
                                >
                                  {c ? c.sets : '·'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div
                    style={{ display: 'flex', gap: 10, fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', flexWrap: 'wrap' }}
                  >
                    <span>
                      <span style={{ color: 'var(--danger, #f87171)' }}>■</span> {'<'} MEV
                    </span>
                    <span>
                      <span style={{ color: 'var(--success, #22c55e)' }}>■</span> MEV–MAV
                    </span>
                    <span>
                      <span style={{ color: 'var(--warning, #f59e0b)' }}>■</span> {'>'} MAV
                    </span>
                    <span>
                      <span style={{ color: 'var(--danger, #ef4444)' }}>■</span> {'>'} MRV
                    </span>
                  </div>
                  {taper.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--text, #fff)' }}>
                      📉 Кривая тапера (финальные недели):{' '}
                      <span style={{ color: 'var(--danger-strong, #e11d48)' }}>объём ↓</span>, интенсивность
                      сохраняется, RIR 2-4.
                      <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'flex-end' }}>
                        {taper.map((t) => (
                          <div key={t.week} style={{ flex: 1, textAlign: 'center' }}>
                            <div
                              title={`${t.label}: ${Math.round(t.volumePct * 100)}% · RIR ${t.rir[0]}-${t.rir[1]}`}
                              style={{
                                height: Math.max(6, Math.round(t.volumePct * 56)),
                                borderRadius: 6,
                                background: 'var(--danger, #ff4757)',
                                border: '1px solid var(--danger, #ff4757)',
                                boxShadow: 'none',
                              }}
                            />
                            <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', marginTop: 3 }}>
                              нед {t.week}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--bb-tint-fca5a5, #fca5a5)', fontWeight: 700 }}>
                              {Math.round(t.volumePct * 100)}%
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--text, #fff)' }}>
                    📋 Вся таблица мезоцикла (неделя × день × упражнение):
                  </div>
                  <div style={{ overflowX: 'auto', scrollbarWidth: 'none', maxHeight: 320, overflowY: 'auto' }}>
                    <table style={{ borderCollapse: 'collapse', fontSize: 10, minWidth: 520 }}>
                      <thead>
                        <tr style={{ position: 'static', top: 0, background: 'var(--surface-strong, #18181b)' }}>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Нед</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Фаза</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>День</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Упражнение</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Мышца</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Сеты</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Повт</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>Вес</th>
                          <th style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '3px 6px' }}>RIR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mesoTable.map((r, ri) =>
                          r.exercises.map((ex, xi) => (
                            <tr key={`${ri}-${xi}`}>
                              <td
                                style={{
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  padding: '2px 6px',
                                  color: BB_PHASE_COLOR[r.phase] || 'var(--text, #fff)',
                                }}
                              >
                                {r.week}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '2px 6px' }}>
                                {BB_PHASE_LABEL_RU[r.phase] || r.phase}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '2px 6px' }}>
                                {r.day}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '2px 6px' }}>
                                {ex.name}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '2px 6px' }}>
                                {muscleLabel(ex.muscle) || ex.muscle}
                              </td>
                              <td
                                style={{
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  padding: '2px 6px',
                                  textAlign: 'center',
                                }}
                              >
                                {ex.sets}
                              </td>
                              <td
                                style={{
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  padding: '2px 6px',
                                  textAlign: 'center',
                                }}
                              >
                                {ex.reps}
                              </td>
                              <td
                                style={{
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  padding: '2px 6px',
                                  textAlign: 'center',
                                }}
                              >
                                {ex.weight}
                              </td>
                              <td
                                style={{
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  padding: '2px 6px',
                                  textAlign: 'center',
                                }}
                              >
                                {ex.rir}
                              </td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text, #fff)' }}>
                    ⚡ Прогноз утомления fitness–fatigue (Banister):
                  </div>
                  <FFChart series={ffSeries} />
                </div>
              );
            })()}
        </CollapsibleCard>
        <CollapsibleCard
          title="📊 План vs факт (по дневнику)"
          defaultOpen={true}
          headerStyle={{
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            color: 'var(--accent, #00e68a)',
          }}
          badge="сеты · тоннаж · RIR"
        >
          {factData &&
            (() => {
              const fact = factData;
              if (!fact.weeks.length) return <div style={{ fontSize: 11, opacity: 0.7 }}>Нет плана для сравнения.</div>;
              return (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--text, #fff)' }}>{bbPlanFactSummary(fact)}</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 16,
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        color:
                          fact.overallAdherence >= 0.9
                            ? 'var(--accent, #00e68a)'
                            : fact.overallAdherence >= 0.6
                              ? 'var(--warning, #fbbf24)'
                              : 'var(--danger, #f87171)',
                        border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                      }}
                    >
                      выполнение плана {Math.round(fact.overallAdherence * 100)}%
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {fact.weeks.map((w) => {
                      const b = bbAdherenceBadge(w.actual.adherence);
                      return (
                        <div
                          key={w.weekNumber}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: 'rgba(0,0,0,0.15)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          }}
                        >
                          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent, #00e68a)', width: 62 }}>
                            нед {w.weekNumber}
                          </span>
                          <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))', width: 108 }}>
                            {w.startDate?.slice(5)}–{w.endDate?.slice(5)}
                          </span>
                          <span style={{ flex: 1, fontSize: 10, color: 'var(--text, #fff)' }}>
                            план {w.planned.sets} с. · {Math.round(w.planned.tonnage)} кг
                            {w.actual.sessions > 0
                              ? ` → факт ${w.actual.sets} с. · ${Math.round(w.actual.tonnage)} кг · RIR ${w.actual.avgRir.toFixed(1)}`
                              : ''}
                          </span>
                          <span style={{ fontSize: 10, fontWeight: 700, color: b.color, whiteSpace: 'nowrap' }}>
                            {b.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {Object.keys(fact.byMuscle).length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))', marginBottom: 4 }}>
                        По мышцам:
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {Object.entries(fact.byMuscle).map(([m, v]) => (
                          <span
                            key={m}
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 999,
                              background:
                                v.adherence >= 0.9
                                  ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                  : v.adherence >= 0.6
                                    ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                                    : 'var(--danger-soft, rgba(255,71,87,0.14))',
                              color:
                                v.adherence >= 0.9
                                  ? 'var(--accent, #00e68a)'
                                  : v.adherence >= 0.6
                                    ? 'var(--warning, #fbbf24)'
                                    : 'var(--danger, #f87171)',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            }}
                          >
                            {MUSCLE_LABEL_RU[m] || m}: {v.actualSets}/{v.plannedSets}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {fact.strength && Object.keys(fact.strength.byMuscle).length > 0 && (
                    <div data-bb="plan-fact-strength" style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                        🏋️ Сила (плановый vs фактический e1RM
                        {fact.strength.overallDeltaPct != null
                          ? `: ${fact.strength.overallDeltaPct > 0 ? '+' : ''}${fact.strength.overallDeltaPct.toFixed(1)}%`
                          : ''}
                        ):
                      </div>
                      <div style={{ overflowX: 'auto', scrollbarWidth: 'none' }}>
                        <table
                          style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: 10,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <thead>
                            <tr style={{ color: 'var(--text-dim, rgba(255,255,255,0.6))', textAlign: 'left' }}>
                              <th style={{ padding: '2px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                Мышца
                              </th>
                              <th
                                style={{
                                  padding: '2px 6px',
                                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  textAlign: 'right',
                                }}
                              >
                                План e1RM
                              </th>
                              <th
                                style={{
                                  padding: '2px 6px',
                                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  textAlign: 'right',
                                }}
                              >
                                Факт e1RM
                              </th>
                              <th
                                style={{
                                  padding: '2px 6px',
                                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  textAlign: 'right',
                                }}
                              >
                                Дельта
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.values(fact.strength.byMuscle).map((row) => (
                              <tr key={row.muscle} style={{ color: 'var(--text, #fff)' }}>
                                <td style={{ padding: '2px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                  {MUSCLE_LABEL_RU[row.muscle] || row.muscle}
                                </td>
                                <td
                                  style={{
                                    padding: '2px 6px',
                                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    textAlign: 'right',
                                  }}
                                >
                                  {Math.round(row.plannedE1rm)} кг
                                </td>
                                <td
                                  style={{
                                    padding: '2px 6px',
                                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    textAlign: 'right',
                                  }}
                                >
                                  {row.actualE1rm != null ? `${Math.round(row.actualE1rm)} кг` : '—'}
                                </td>
                                <td
                                  style={{
                                    padding: '2px 6px',
                                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    textAlign: 'right',
                                    color:
                                      row.deltaPct == null
                                        ? 'var(--border-strong, rgba(255,255,255,0.16))'
                                        : row.deltaPct >= 0
                                          ? 'var(--accent, #00e68a)'
                                          : 'var(--danger, #f87171)',
                                    fontWeight: 700,
                                  }}
                                >
                                  {row.deltaPct != null
                                    ? `${row.deltaPct > 0 ? '+' : ''}${row.deltaPct.toFixed(1)}%`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  {fact.unmatchedSessions.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                      {ruCount(fact.unmatchedSessions.length, RU_SESSIONS)} вне диапазона плана (даты не совпадают с
                      неделями мезо).
                    </div>
                  )}
                </div>
              );
            })()}
        </CollapsibleCard>
        <CollapsibleCard
          title="🔧 Инструменты коррекции"
          defaultOpen={true}
          headerStyle={{
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            color: 'var(--info, #60a5fa)',
          }}
          badge="3 группы действий"
        >
          {builtPlan.validation &&
            !builtPlan.validation.valid &&
            (() => {
              const hasErrors = (builtPlan.validation.issues || []).some((i: any) => i.level === 'error');
              return (
                <div
                  style={{
                    width: '100%',
                    fontSize: 11,
                    color: hasErrors ? 'var(--danger, #f87171)' : 'var(--warning, #f59e0b)',
                    marginBottom: 8,
                  }}
                >
                  {hasErrors
                    ? '⛔ Есть ошибки валидации — проверьте замечания перед отправкой в выполнение.'
                    : '⚠ Есть замечания валидации — сохранение доступно, но проверьте рекомендации.'}
                </div>
              );
            })()}
          {Object.keys(exerciseEdits).length > 0 && (
            <div
              data-bb="adjust-edits-diff"
              style={{
                marginBottom: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 11,
                color: 'var(--text, #fff)',
              }}
            >
              <span>
                📝 Ручных правок: <b>{Object.keys(exerciseEdits).length}</b> (поверх сгенерированного плана)
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {editsHistory.length > 0 && (
                  <button type="button" style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 11 }} onClick={undoEdits}>
                    ↩ Шаг назад
                  </button>
                )}
                <button
                  type="button"
                  style={{
                    ...BTN_GHOST,
                    borderColor: 'var(--danger, #f87171)',
                    color: 'var(--danger, #f87171)',
                    padding: '4px 10px',
                    fontSize: 11,
                  }}
                  onClick={() => {
                    commitEdits({});
                    flash('↩ Все ручные правки сброшены');
                  }}
                >
                  ✕ Откатить все
                </button>
              </div>
            </div>
          )}
          <div className="bb-auto-action-group" data-bb="adjust-group-load" style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #60a5fa)', marginBottom: 6 }}>
              ⚡ Нагрузка и расписание
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <label
                style={{
                  fontSize: 11,
                  color: 'var(--text-dim, rgba(255,255,255,0.8))',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                📅 Старт:
                <input
                  type="date"
                  value={startDateInput || ''}
                  onChange={(e) => setStartDateInput(e.target.value)}
                  style={{
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 13,
                    padding: '8px 10px',
                    minHeight: 48,
                  }}
                />
              </label>
              {(() => {
                const shiftStart = (days: number) => {
                  setStartDateInput((prev) => {
                    const m = String(prev || startDateInput).match(/^(\d{4})-(\d{2})-(\d{2})/);
                    const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
                    if (Number.isNaN(dt.getTime())) return prev;
                    dt.setDate(dt.getDate() + days);
                    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                  });
                };
                return (
                  <>
                    <button
                      type="button"
                      style={{ ...BTN_GHOST, padding: '4px 8px', fontSize: 10.5 }}
                      onClick={() => shiftStart(-1)}
                    >
                      −1д
                    </button>
                    <button
                      type="button"
                      style={{ ...BTN_GHOST, padding: '4px 8px', fontSize: 10.5 }}
                      onClick={() => shiftStart(1)}
                    >
                      +1д
                    </button>
                    <button
                      type="button"
                      style={{ ...BTN_GHOST, padding: '4px 8px', fontSize: 10.5 }}
                      onClick={() => shiftStart(7)}
                    >
                      +1н
                    </button>
                  </>
                );
              })()}
              {currentWeek ? (
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--info, #38bdf8)',
                    fontWeight: 700,
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                    padding: '3px 8px',
                    borderRadius: 16,
                    border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                  }}
                >
                  📍 Текущая неделя: {currentWeek.week} ({currentWeek.start})
                </span>
              ) : null}
              <button style={BTN_GHOST} onClick={() => adjustVolume(0.8)}>
                📦 Объём -20%
              </button>
              <button style={BTN_GHOST} onClick={() => adjustVolume(1.1)}>
                📦 Объём +10%
              </button>
              <button style={BTN_GHOST} onClick={() => adjustWeight(1.05)}>
                ⚖ Вес +5%
              </button>
              <button style={BTN_GHOST} onClick={() => adjustWeight(0.95)}>
                ⚖ Вес -5%
              </button>
              <button
                style={BTN_GHOST}
                onClick={() => {
                  setExerciseEdits({});
                  setStep(planMode === 'programs' ? 'ped' : 'split');
                }}
              >
                🔄 Перестроить план
              </button>
            </div>
          </div>
          <div className="bb-auto-action-group" data-bb="adjust-group-save" style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--success, #22c55e)', marginBottom: 6 }}>
              💾 Сохранить и отправить
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button style={{ ...BTN, padding: '8px 14px' }} onClick={handleSendToExecution}>
                ▶ К выполнению
              </button>
              <button style={BTN_GHOST} onClick={handleSavePlan}>
                💾 Сохранить план
              </button>
              <button
                style={{ ...BTN_GHOST, borderColor: 'var(--info, #60a5fa)', color: 'var(--info, #60a5fa)' }}
                onClick={handleSaveToMyPlans}
              >
                💾 В Мои тренировки
              </button>
              <button
                style={{
                  ...BTN_GHOST,
                  borderColor: 'var(--accent-purple, #a78bfa)',
                  color: 'var(--accent-purple, #a78bfa)',
                }}
                onClick={handleSaveAsUserProgram}
              >
                📂 В Мои программы
              </button>
              <button
                style={{ ...BTN_GHOST, borderColor: 'var(--success, #22c55e)', color: 'var(--success, #22c55e)' }}
                onClick={handleSaveVariant}
              >
                💾 Вариант ({savedPlans.length})
              </button>
              <button
                style={{ ...BTN_GHOST, borderColor: 'var(--warning, #f59e0b)', color: 'var(--warning, #f59e0b)' }}
                onClick={() => setShowCompare((s) => !s)}
              >
                ⚖ Сравнить
              </button>
              <button
                style={{ ...BTN_GHOST, borderColor: 'var(--success, #22c55e)', color: 'var(--success, #22c55e)' }}
                onClick={handleSendToNutrition}
              >
                🍽 В планировщик питания
              </button>
              <button
                style={{
                  ...BTN_GHOST,
                  borderColor: 'var(--accent-pink, #ec4899)',
                  color: 'var(--accent-pink, #ec4899)',
                }}
                onClick={() => applyPeakWeekToCurrentPlan(peakWeekCategory)}
              >
                🎭 Peak week
              </button>
              <button
                style={{
                  ...BTN_GHOST,
                  borderColor: 'var(--accent-pink, #f472b6)',
                  color: 'var(--accent-pink, #f472b6)',
                }}
                onClick={() => setStep('contest')}
              >
                🏁 Contest prep
              </button>
              <button
                type="button"
                style={{ ...BTN_GHOST, borderColor: 'var(--info, #38bdf8)', color: 'var(--info, #38bdf8)', minHeight: 44 }}
                aria-label="Открыть ББ-диагностику"
                onClick={() => {
                  try {
                    if (typeof handleSavePlan === 'function') handleSavePlan();
                  } catch { /* ignore */ }
                  try {
                    window.dispatchEvent(new CustomEvent('training-open-tab', { detail: 'bb_diagnostics_hub' }));
                  } catch {}
                }}
              >
                🎯 ББ-диагностика
              </button>
            </div>
          </div>
          <div className="bb-auto-action-group" data-bb="adjust-group-export">
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', marginBottom: 6 }}>
              📤 Экспорт и печать
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button style={BTN_GHOST} onClick={handlePrintPlan}>
                🖨 PDF
              </button>
              <button
                style={BTN_GHOST}
                onClick={() => handlePrintMesocycleTable(safeWeekSel)}
                title="Печать только текущей недели — лист на страницу для зала"
              >
                🖨 Неделя
              </button>
              <button style={BTN_GHOST} onClick={() => handlePrintMesocycleTable()}>
                📋 Вся таблица
              </button>
              <button style={BTN_GHOST} onClick={handleExportIcs}>
                📅 .ics
              </button>
              <button style={BTN_GHOST} onClick={handleExportQualityReport}>
                📄 Отчёт (txt)
              </button>
              <button style={BTN_GHOST} onClick={handleExportCSV}>
                📥 CSV
              </button>
              {handleExportPlanJson && (
                <button
                  type="button"
                  data-bb="export-json-apk"
                  style={{ ...BTN_GHOST, borderColor: 'var(--info-soft, rgba(56,189,248,0.14))', color: 'var(--info, #38bdf8)' }}
                  onClick={handleExportPlanJson}
                  title="Сохранить полный бэкап плана (.json) в устройство / APK Share"
                >
                  📦 Файл (.json)
                </button>
              )}
              {handleImportPlanJson && (
                <>
                  <input
                    ref={jsonFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(ev) => {
                      const f = ev.target.files?.[0];
                      ev.target.value = '';
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => handleImportPlanJson(String(reader.result || ''));
                      reader.readAsText(f, 'utf-8');
                    }}
                  />
                  <button
                    type="button"
                    data-bb="import-json-apk"
                    style={BTN_GHOST}
                    onClick={() => jsonFileInputRef.current?.click()}
                    title="Загрузить ранее сохранённый .json план"
                  >
                    📂 Импорт (.json)
                  </button>
                </>
              )}
            </div>
          </div>

          {/* PRO-3 Э11: мёртвая ветка showPeakWeek/peakPrep удалена — пик-неделя живёт в шаге contest + дедуп ContestPeakWeekCard */}

          {/* Мульти-планы: сравнение вариантов */}
          {showCompare && savedPlans.length > 0 && (
            <div
              style={{
                marginTop: 10,
                padding: 12,
                borderRadius: 12,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 8 }}>
                ⚖ Сравнение вариантов ({savedPlans.length})
              </div>
              <div style={{ overflowX: 'auto', scrollbarWidth: 'none' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, minWidth: 500 }}>
                  <thead>
                    <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                      <th style={{ padding: '4px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>Вариант</th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Сеты
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        RIR
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Дней
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Групп
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        PED MRV
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Пик direct/effective
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Время/axial
                      </th>
                      <th
                        style={{
                          padding: '4px 6px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          textAlign: 'center',
                        }}
                      >
                        Кач-во
                      </th>
                      <th style={{ padding: '4px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedPlans.map((v) => (
                      <tr key={v.id} style={{ color: 'var(--text, #fff)' }}>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            fontWeight: 600,
                          }}
                        >
                          {v.name}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.totalSets}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.avgRir.toFixed(1)}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.sessionsPerWeek}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.muscleCount}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          ×{v.metrics.mrvMult.toFixed(2)}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.peakDirectSets ?? '—'} /{' '}
                          {v.metrics.peakEffectiveSets != null
                            ? Math.round(v.metrics.peakEffectiveSets * 10) / 10
                            : '—'}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          {v.metrics.maxSessionMinutes ?? '—'} /{' '}
                          {v.metrics.maxAxialCost != null ? v.metrics.maxAxialCost.toFixed(1) : '—'}
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            textAlign: 'center',
                          }}
                        >
                          <span
                            style={{
                              color:
                                v.metrics.qualityScore >= 75
                                  ? 'var(--success, #22c55e)'
                                  : v.metrics.qualityScore >= 50
                                    ? 'var(--warning, #f59e0b)'
                                    : 'var(--danger, #ef4444)',
                              fontWeight: 700,
                            }}
                          >
                            {v.metrics.qualityScore}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '4px 6px',
                            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            display: 'flex',
                            gap: 4,
                          }}
                        >
                          <button
                            onClick={() => setDiffVariantId((prev) => (prev === v.id ? null : v.id))}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                              background: diffVariantId === v.id ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--info-soft, rgba(56,189,248,0.14))',
                              color: 'var(--info, #38bdf8)',
                              cursor: 'pointer',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                            title="По-недельный дифф vs текущий"
                          >
                            Дифф
                          </button>
                          {handleRenameVariant && (
                            <button
                              onClick={() => handleRenameVariant(v.id, v.name)}
                              title="Переименовать вариант"
                              style={{
                                padding: '3px 8px',
                                borderRadius: 6,
                                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                                color: 'var(--warning, #f59e0b)',
                                cursor: 'pointer',
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              ✏️
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleLoadVariant(v)}
                            style={{
                              padding: '3px 8px',
                              minHeight: 44,
                              borderRadius: 6,
                              border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                              color: 'var(--accent, #00e68a)',
                              cursor: 'pointer',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            ↩
                          </button>
                          {confirmDeleteId === v.id ? (
                            <>
                              <button
                                type="button"
                                data-bb="variant-delete-confirm"
                                onClick={() => {
                                  handleDeleteVariant(v.id);
                                  setConfirmDeleteId(null);
                                }}
                                style={{
                                  padding: '3px 8px',
                                  minHeight: 44,
                                  borderRadius: 6,
                                  border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                                  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                                  color: 'var(--bb-tint-fca5a5, #fca5a5)',
                                  cursor: 'pointer',
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                Удалить?
                              </button>
                              <button
                                type="button"
                                data-bb="variant-delete-cancel"
                                onClick={() => setConfirmDeleteId(null)}
                                style={{
                                  padding: '3px 8px',
                                  minHeight: 44,
                                  borderRadius: 6,
                                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                                  background: 'transparent',
                                  color: 'var(--text, #fff)',
                                  cursor: 'pointer',
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                Отмена
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              data-bb="variant-delete"
                              aria-label={`Удалить вариант ${v.name}`}
                              onClick={() => setConfirmDeleteId(v.id)}
                              style={{
                                padding: '3px 8px',
                                minHeight: 44,
                                borderRadius: 6,
                                border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                                color: 'var(--danger, #ef4444)',
                                cursor: 'pointer',
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              ✕
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {savedPlans.length >= 2 && (() => {
                const maxSets = Math.max(1, ...savedPlans.map((v) => Number(v.metrics.totalSets) || 0));
                return (
                  <div
                    data-bb="variant-volume-bars"
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--warning, #f59e0b)' }}>
                      📊 Визуальное сравнение объёма вариантов
                    </div>
                    {savedPlans.map((v) => {
                      const pct = Math.round(((Number(v.metrics.totalSets) || 0) / maxSets) * 100);
                      return (
                        <div key={`bar-${v.id}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                          <span style={{ minWidth: 96, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text, #fff)' }}>
                            {v.name}
                          </span>
                          <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--surface-2, #181d26)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent, #00e68a)', borderRadius: 4 }} />
                          </div>
                          <span style={{ minWidth: 36, textAlign: 'right', color: 'var(--accent, #00e68a)', fontWeight: 700 }}>
                            {v.metrics.totalSets}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
              {builtPlan && (() => {
                const priors = savedPlans.map((sp) => sp.plan).filter((p): p is BBPlan => Boolean(p && p !== builtPlan));
                const prog = extractMesocycleProgression(builtPlan, 'intermediate', 'mass', priors);
                const stale = Object.entries(prog.exerciseStaleness || {})
                  .filter(([, cnt]) => cnt >= 2)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 5);
                return (
                  <div
                    data-bb="post-meso-wizard"
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--card-bg, rgba(24,24,27,0.5))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                      🏁 Итоги мезоцикла → Следующий мезо
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.4 }}>
                      {prog.needsDeload
                        ? 'Рекомендуется разгрузочная неделя перед следующим мезоциклом.'
                        : 'Восстановление в норме — можно наращивать объём и веса.'}
                      {stale.length > 0
                        ? ` · Повторяются ≥2 мезо (кандидаты на ротацию): ${stale.map(([n, c]) => `${n} (×${c})`).join(', ')}.`
                        : ' · Застоявшихся упражнений (≥2 мезо подряд) нет.'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep('params')}
                      style={{
                        minHeight: 44,
                        padding: '8px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--accent, #00e68a)',
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        color: 'var(--accent, #00e68a)',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      🚀 Собрать следующий мезоцикл
                    </button>
                  </div>
                );
              })()}
              {diffPlan &&
                builtPlan &&
                (() => {
                  let weekDiff: ReturnType<typeof compareBBVariants> = [];
                  try {
                    weekDiff = compareBBVariants(builtPlan as any, diffPlan);
                  } catch {
                    // Битый/несовместимый вариант не должен ронять весь шаг коррекции.
                    return (
                      <div style={{ marginTop: 8, fontSize: 10, color: 'var(--warning, #f59e0b)' }}>
                        ⚠ Не удалось сравнить варианты (несовместимый формат плана).
                      </div>
                    );
                  }
                  const meaningful = weekDiff.filter((d) => d.changes > 0);
                  if (meaningful.length === 0) return null;
                  return (
                    <div
                      style={{
                        marginTop: 8,
                        padding: 8,
                        borderRadius: 8,
                        background: 'var(--info-soft, rgba(56,189,248,0.14))',
                        border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #38bdf8)', marginBottom: 4 }}>
                        🔬 По-недельный дифф (текущий → «{diffPlan?.pattern?.name || 'вариант'}»)
                      </div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                        <thead>
                          <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                            <th style={{ padding: '3px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                              Неделя
                            </th>
                            <th style={{ padding: '3px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                              Изменения
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {meaningful.map((d) => (
                            <tr key={d.week}>
                              <td style={{ padding: '3px 6px', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                Нед {d.week}
                              </td>
                              <td
                                style={{
                                  padding: '3px 6px',
                                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  color: 'var(--warning, #f59e0b)',
                                }}
                              >
                                {d.detail
                                  .map((line) =>
                                    line.replace(
                                      /\b(accumulation|intensification|peaking|deload|maintenance|realization|resensitization|metabolite)\b/g,
                                      (m) => BB_PHASE_LABEL_RU[m as keyof typeof BB_PHASE_LABEL_RU] || m,
                                    ),
                                  )
                                  .join(' · ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text, #fff)' }}>
                ↩ — загрузить вариант · ✕ — удалить · 🔬 Дифф — по неделям vs текущий · максимум 8 вариантов
              </div>
            </div>
          )}
        </CollapsibleCard>
        {/* Per-exercise editing zone */}
        <CollapsibleCard
          title={`✏️ Редактор упражнений — неделя ${safeWeekSel}`}
          defaultOpen={true}
          headerStyle={{
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            color: 'var(--accent, #00e68a)',
          }}
          badge={`${wk.sessions.length} дн · ${W.length} нед`}
        >
          {/* Живой объём недели vs MRV (пересчитывается при каждой правке сетов) */}
          {(() => {
            const mrvMap = ((builtPlan as any).mrvByMuscle || {}) as Record<string, number>;
            const volMap = new Map<string, number>();
            for (const sess of wk.sessions || []) {
              (sess.exercises || []).forEach((ex: any, eIdx: number) => {
                const sIdx = (wk.sessions || []).indexOf(sess);
                const ek = `${safeWeekSel}-${sIdx}-${eIdx}`;
                const ed = exerciseEdits[ek];
                const m = String(ex?.muscle || '').trim();
                if (!m) return;
                const st = typeof ed?.sets === 'number' && ed.sets > 0 ? ed.sets : Number(ex?.sets) || 0;
                volMap.set(m, (volMap.get(m) || 0) + st);
              });
            }
            const items = [...volMap.entries()].sort((a, b) => b[1] - a[1]);
            if (items.length === 0) return null;
            return (
              <div
                data-bb="adjust-live-volume"
                style={{
                  marginBottom: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--info, #7dd3fc)', marginBottom: 4 }}>
                  📊 Живой объём недели {safeWeekSel} (сеты / MRV)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {items.map(([m, sets]) => {
                    const mrv = Number(mrvMap[m]) || 20;
                    const ratio = mrv > 0 ? sets / mrv : 0;
                    const col =
                      ratio > 1.0
                        ? 'var(--danger, #fda4af)'
                        : ratio >= 0.8
                          ? 'var(--info, #7dd3fc)'
                          : ratio >= 0.45
                            ? 'var(--success, #4ade80)'
                            : 'var(--warning, #fcd34d)';
                    return (
                      <span
                        key={m}
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '3px 7px',
                          borderRadius: 8,
                          background: 'var(--surface-2, #181d26)',
                          border: `1px solid ${col}`,
                          color: col,
                        }}
                      >
                        {m}: {sets}/{mrv}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--text, #fff)', opacity: 0.7 }}>
              Выберите неделю для правки упражнений
            </span>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
              {editsHistory.length > 0 && (
                <button
                  type="button"
                  onClick={undoEdits}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                    color: 'var(--info, #60a5fa)',
                  }}
                  title="Отменить последнюю правку"
                >
                  ↩ Отменить
                </button>
              )}
              {redosHistory.length > 0 && (
                <button
                  type="button"
                  onClick={redoEdits}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--accent-purple, #a78bfa)',
                  }}
                  title="Повторить правку"
                >
                  ↪ Повторить
                </button>
              )}
              <button
                type="button"
                onClick={() => setBulkModal(true)}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 8,
                  fontSize: 11,
                  cursor: 'pointer',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                  background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  color: 'var(--warning, #f59e0b)',
                }}
                title="Применить ко всем упражнениям недели"
              >
                ⚡ Пакетно
              </button>
              {W.map((w) => {
                const ph = ((w as any).phase ||
                  ((w as any).deload ? 'deload' : phaseForWeek(w.week, bbWeeks))) as BBPhase;
                return (
                  <button
                    type="button"
                    key={w.week}
                    onClick={() => setBbWeekSel(w.week)}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 11,
                      cursor: 'pointer',
                      border:
                        w.week === safeWeekSel ? '1px solid ' + PHASE_COLORS[ph] : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: w.week === safeWeekSel ? PHASE_COLORS[ph] + '20' : 'transparent',
                      color: w.week === safeWeekSel ? PHASE_COLORS[ph] : 'var(--text, #fff)',
                    }}
                  >
                    {w.week}
                  </button>
                );
              })}
            </div>
          </div>
          {bulkModal && (
            <div
              style={{
                marginBottom: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 6 }}>
                ⚡ Пакетное редактирование — неделя {safeWeekSel}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <PopupSelect
                  label="Поле"
                  value={bulkField}
                  onChange={(v) => setBulkField(v as any)}
                  options={[
                    { id: 'sets', label: 'Сеты' },
                    { id: 'reps', label: 'Повторы' },
                    { id: 'weight', label: 'Вес, кг' },
                    { id: 'restSeconds', label: 'Отдых, с' },
                    { id: 'tempo', label: 'Темп (E-B-C-T)' },
                  ]}
                />
                {bulkField !== ('tempo' as any) && (
                  <PopupSelect
                    label="Режим"
                    value={bulkMode}
                    onChange={(v) => setBulkMode(v as any)}
                    options={[
                      { id: 'set', label: '= задать' },
                      { id: 'mult', label: '× умножить' },
                    ]}
                  />
                )}
                <input
                  type={bulkField === ('tempo' as any) ? 'text' : 'number'}
                  placeholder={bulkField === ('tempo' as any) ? '3-1-1-0' : undefined}
                  value={bulkValue}
                  onChange={(e2) => setBulkValue(e2.target.value)}
                  style={{ ...IN, width: bulkField === ('tempo' as any) ? 76 : 60, minHeight: 48 }}
                />
                <button
                  onClick={() => {
                    // Аудит UI, P2 «пакетная правка недели»: пустое поле раньше читалось как 0
                    // («× умножить» обнулял вес и сеты всей недели), а в правку дописывались
                    // выдуманные поля (`reps: 10`, `weight: 80`). Разбор и правила —
                    // `computeBulkWeekEdits` (меняется только выбранное поле).
                    const res = computeBulkWeekEdits({
                      sessions: wk.sessions,
                      weekNo: wk.week,
                      field: bulkField as any,
                      mode: bulkField === ('tempo' as any) ? 'set' : bulkMode,
                      rawValue: bulkValue,
                      existing: editsRef.current,
                    });
                    if ('error' in res) {
                      flash('⚡ Пакетно: ' + res.error);
                      return;
                    }
                    commitEdits(res.edits);
                    setBulkModal(false);
                    flash('⚡ Пакетно применено к неделе ' + safeWeekSel);
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                    background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                    color: 'var(--warning, #f59e0b)',
                    fontWeight: 700,
                  }}
                >
                  Применить ко всем
                </button>
                <button
                  onClick={() => setBulkModal(false)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: 'var(--text, #fff)',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          )}
          {wk.sessions.map((s, si) => (
            <ExpandableCard
              key={si}
              title={'День ' + (si + 1) + ' · ' + s.character + ' (' + s.exercises.length + ' упр.)'}
              icon="🏋️"
              short={s.exercises.map((e) => e.name).join(', ')}
              full={
                <div>
                  {s.exercises.map((e, ei) => {
                    // 26.09.2026 (аудит): ключ правки включает неделю (wk.week) — правка
                    // одной недели больше не применяется ко всему мезоциклу.
                    const editKey = `${wk.week}-${si}-${ei}`;
                    const exerciseKey = bbExerciseIdentity(e);
                    const storedEdit = exerciseEdits[editKey];
                    const edit =
                      storedEdit && (!storedEdit.exerciseKey || storedEdit.exerciseKey === exerciseKey)
                        ? { ...storedEdit, exerciseKey }
                        : {
                            sets: e.sets,
                            reps: e.workSets?.[0]?.reps || 10,
                            weight: e.workSets?.[0]?.weight ?? 0,
                            exerciseKey,
                          };
                    const isComp = isCompoundEx(e);
                    const byMuscleAlt = catalogByMuscle(e.muscle);
                    const altExercises = (byMuscleAlt.length > 0 ? byMuscleAlt : getExercisesByGroup(e.muscle))
                      .filter((x) => x.name !== e.name)
                      .slice(0, 5);
                    const editBadges = exerciseFeatureBadges(e, dupMode);
                    const baseReps = e.workSets?.[0]?.reps || 10;
                    const baseW = e.workSets?.[0]?.weight ?? 0;
                    const hasNumericEdit =
                      !!storedEdit &&
                      (!storedEdit.exerciseKey || storedEdit.exerciseKey === exerciseKey) &&
                      (edit.sets !== e.sets || edit.reps !== baseReps || edit.weight !== baseW);
                    const { lines: editSetLines, chain: editSetChain } = planSetsBreakdown(
                      e,
                      hasNumericEdit ? edit : undefined,
                    );
                    const curRest = edit.restSeconds ?? (e as any).restSeconds ?? e.workSets?.[0]?.restSeconds ?? 90;
                    const curTempo =
                      edit.tempo !== undefined ? edit.tempo : (e as any).tempoSpec || e.workSets?.[0]?.tempo || '';
                    return (
                      <div
                        key={ei}
                        style={{
                          marginBottom: 8,
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 11, color: 'var(--text, #fff)', marginBottom: 4 }}>
                          {ei + 1}. {e.name}{' '}
                          <span style={{ fontWeight: 400, fontSize: 11, color: 'var(--text, #fff)' }}>
                            ({muscleLabel(e.muscle)})
                          </span>{' '}
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: 5,
                              background: (isComp ? 'var(--accent, #00e68a)' : 'var(--warning, #f59e0b)') + '20',
                              color: isComp ? 'var(--accent, #00e68a)' : 'var(--warning, #f59e0b)',
                              marginLeft: 6,
                            }}
                          >
                            {isComp ? 'База' : 'Изо'}
                          </span>
                          {(e as any).warmupActivator && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 5,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                color: 'var(--text-soft, #94a3b8)',
                                marginLeft: 6,
                              }}
                            >
                              🔥 Разминка
                            </span>
                          )}
                          {e.muscle === 'back' && backSubgroupLabel((e as any).backSubgroup) && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 5,
                                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                color: 'var(--bb-tint-2dd4bf, #2dd4bf)',
                                marginLeft: 6,
                              }}
                            >
                              {backSubgroupLabel((e as any).backSubgroup)}
                            </span>
                          )}
                          {['biceps', 'triceps', 'forearms'].includes(e.muscle) &&
                            armHeadLabel((e as any).movementPattern) && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 5,
                                  background: 'var(--surface-2, #181d26)',
                                  color: 'var(--bb-tint-e879f9, #e879f9)',
                                  marginLeft: 6,
                                }}
                              >
                                {armHeadLabel((e as any).movementPattern)}
                              </span>
                            )}
                          {editBadges.map((fb, fbi) => (
                            <span
                              key={fbi}
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 5,
                                background: fb.color + '20',
                                color: fb.color,
                                marginLeft: 6,
                              }}
                            >
                              {fb.icon} {fb.label}
                            </span>
                          ))}
                        </div>
                        <div
                          style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap', alignItems: 'center' }}
                        >
                          <div>
                            <span style={{ ...SMALL, fontSize: 11 }}>Сеты</span>
                            <InlineNumInput
                              value={edit.sets}
                              min={0}
                              max={20}
                              onCommit={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, sets: v } })}
                              style={{
                                width: 45,
                                background: 'var(--surface-subtle, rgba(24,24,27,0.85))',
                                color: 'var(--text, #fff)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                borderRadius: 8,
                                padding: '4px 8px',
                                fontSize: 11,
                              }}
                            />
                          </div>
                          <div>
                            <span style={{ ...SMALL, fontSize: 11 }}>Повт</span>
                            <InlineNumInput
                              value={edit.reps}
                              min={1}
                              max={30}
                              onCommit={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, reps: v } })}
                              style={{ ...IN, width: 45, minHeight: 48 }}
                            />
                          </div>
                          <div>
                            <span style={{ ...SMALL, fontSize: 11 }}>Вес, кг</span>
                            <InlineNumInput
                              value={edit.weight}
                              min={0}
                              max={500}
                              onCommit={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, weight: v } })}
                              style={{ ...IN, width: 55, minHeight: 48 }}
                            />
                          </div>
                          <div>
                            <span style={{ ...SMALL, fontSize: 11 }}>RIR</span>
                            <InlineNumInput
                              value={edit.rir ?? (e as any).rir ?? 2}
                              min={0}
                              max={5}
                              onCommit={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, rir: v } })}
                              style={{ ...IN, width: 45, minHeight: 48 }}
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            <span style={{ ...SMALL, fontSize: 11 }}>Отдых, с</span>
                            <button
                              type="button"
                              onClick={() =>
                                commitEdits({
                                  ...editsRef.current,
                                  [editKey]: { ...edit, restSeconds: Math.max(20, curRest - 15) },
                                })
                              }
                              style={{
                                padding: '3px 6px',
                                borderRadius: 6,
                                fontSize: 10,
                                cursor: 'pointer',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                background: 'var(--surface-2, #181d26)',
                                color: 'var(--text, #fff)',
                              }}
                            >
                              −15
                            </button>
                            <InlineNumInput
                              value={curRest}
                              min={20}
                              max={360}
                              step={15}
                              onCommit={(v) =>
                                commitEdits({ ...editsRef.current, [editKey]: { ...edit, restSeconds: v } })
                              }
                              style={{ ...IN, width: 52, minHeight: 48 }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                commitEdits({
                                  ...editsRef.current,
                                  [editKey]: { ...edit, restSeconds: Math.min(360, curRest + 15) },
                                })
                              }
                              style={{
                                padding: '3px 6px',
                                borderRadius: 6,
                                fontSize: 10,
                                cursor: 'pointer',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                background: 'var(--surface-2, #181d26)',
                                color: 'var(--text, #fff)',
                              }}
                            >
                              +15
                            </button>
                          </div>
                          <button
                            onClick={() => setExSwapModal({ si, ei, muscle: e.muscle, currentName: e.name })}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 8,
                              fontSize: 11,
                              cursor: 'pointer',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              background: 'var(--surface-2, #181d26)',
                              color: 'var(--text, #fff)',
                            }}
                          >
                            🔄 Заменить
                          </button>
                          <button
                            type="button"
                            title="Применить параметры этого упражнения ко всем неделям мезоцикла"
                            onClick={() => {
                              const res = propagateEditAcrossWeeks({
                                weeks: builtPlan.weeks,
                                sourceEdit: { ...edit, restSeconds: curRest, tempo: curTempo },
                                exerciseIdentity: exerciseKey,
                                siFallback: si,
                                eiFallback: ei,
                                existing: editsRef.current,
                              });
                              commitEdits(res.edits);
                              flash(`📌 Применено ко всем неделям (${res.updated} слот.)`);
                            }}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 8,
                              fontSize: 10,
                              cursor: 'pointer',
                              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                              background: 'var(--info-soft, rgba(56,189,248,0.14))',
                              color: 'var(--info, #60a5fa)',
                              fontWeight: 700,
                            }}
                          >
                            📌 На все недели
                          </button>
                          <button
                            type="button"
                            aria-label="Перетащить упражнение"
                            title="Удерживайте и потяните для перестановки"
                            data-bb={`ex-drag-${si}-${ei}`}
                            onTouchStart={(ev) => {
                              const t = ev.touches[0];
                              if (!t) return;
                              const el = ev.currentTarget;
                              const listRoot = el.closest('[data-bb-session-list]') || el.parentElement?.parentElement?.parentElement?.parentElement;
                              (el as any).__dragState = {
                                startY: t.clientY,
                                startAt: Date.now(),
                                listRoot,
                              };
                            }}
                            onTouchEnd={(ev) => {
                              const el = ev.currentTarget;
                              const st = (el as any).__dragState;
                              delete (el as any).__dragState;
                              const t = ev.changedTouches[0];
                              if (!st || !t) return;
                              const dy = t.clientY - st.startY;
                              if (Date.now() - st.startAt < TOUCH_LONG_PRESS_MS && Math.abs(dy) < TOUCH_MOVE_CANCEL_PX * 3) return;
                              if (st.listRoot) {
                                const nodes = Array.from(st.listRoot.querySelectorAll('[data-bb-ex-row]')) as HTMLElement[];
                                if (nodes.length >= 2) {
                                  const rects = nodes.map((n) => {
                                    const r = n.getBoundingClientRect();
                                    return { top: r.top, height: r.height };
                                  });
                                  const targetIdx = nearestIndex(rects, t.clientY);
                                  if (targetIdx >= 0 && targetIdx !== ei) {
                                    const dir: -1 | 1 = targetIdx < ei ? -1 : 1;
                                    handleMoveExercise(si, ei, dir);
                                    return;
                                  }
                                }
                              }
                              if (Math.abs(dy) >= 24) {
                                handleMoveExercise(si, ei, dy < 0 ? -1 : 1);
                              }
                            }}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              padding: '6px 8px',
                              borderRadius: 8,
                              fontSize: 12,
                              cursor: 'grab',
                              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
                              color: 'var(--text, #fff)',
                              touchAction: 'none',
                            }}
                          >
                            ⋮⋮
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveExercise(si, ei, -1)}
                            disabled={ei === 0}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              padding: '6px 10px',
                              borderRadius: 8,
                              fontSize: 11,
                              cursor: ei === 0 ? 'default' : 'pointer',
                              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                              background: ei === 0 ? 'transparent' : 'var(--info-soft, rgba(56,189,248,0.14))',
                              color: ei === 0 ? 'var(--border-strong, rgba(255,255,255,0.16))' : 'var(--info, #60a5fa)',
                            }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveExercise(si, ei, 1)}
                            disabled={ei === s.exercises.length - 1}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              padding: '6px 10px',
                              borderRadius: 8,
                              fontSize: 11,
                              cursor: ei === s.exercises.length - 1 ? 'default' : 'pointer',
                              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                              background: ei === s.exercises.length - 1 ? 'transparent' : 'var(--info-soft, rgba(56,189,248,0.14))',
                              color: ei === s.exercises.length - 1 ? 'var(--border-strong, rgba(255,255,255,0.16))' : 'var(--info, #60a5fa)',
                            }}
                          >
                            ↓
                          </button>
                          {handleRemoveExercise && s.exercises.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveExercise(si, ei)}
                              title="Удалить упражнение"
                              style={{
                                minHeight: 44,
                                minWidth: 44,
                                padding: '6px 10px',
                                borderRadius: 8,
                                fontSize: 11,
                                cursor: 'pointer',
                                border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                                color: 'var(--danger, #f87171)',
                              }}
                            >
                              🗑
                            </button>
                          )}
                        </div>
                        <div
                          style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap', alignItems: 'center' }}
                        >
                          <span
                            style={{ ...SMALL, fontSize: 11, fontWeight: 800, color: 'var(--bb-tint-c084fc, #c084fc)' }}
                          >
                            ⚙️ Фичи и методики
                          </span>
                          {/* Быстрые чипы в 1 клик (Дроп / Мио / Отд-пауза / Суперсет ↓) */}
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', width: '100%' }} data-bb="adjust-quick-tech-pills">
                            {([
                              ['drop_set', '💥 Дроп'],
                              ['myo_reps', '🧬 Мио'],
                              ['rest_pause', '⏱ Отд-пауза'],
                            ] as const).map(([tid, lbl]) => {
                              const curTech = edit.technique ?? (canonTechniqueId(((e as any).workSets || [])[(e as any).workSets?.length - 1]?.technique) || canonTechniqueId((e as any).technique) || 'none');
                              const on = curTech === tid;
                              return (
                                <button
                                  key={tid}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => commitEdits({ ...editsRef.current, [editKey]: { ...edit, technique: on ? 'none' : tid } })}
                                  style={{
                                    minHeight: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                                    border: on ? '1px solid var(--accent-purple, #c084fc)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    background: on ? 'rgba(192,132,252,0.22)' : 'var(--surface-2, #181d26)',
                                    color: on ? 'var(--text, #f3e8ff)' : 'var(--text, #fff)',
                                  }}
                                >
                                  {lbl}
                                </button>
                              );
                            })}
                            {ei + 1 < (s.exercises || []).length && (() => {
                              const nextEx = s.exercises[ei + 1];
                              const nextName = nextEx?.exerciseName || nextEx?.name || '';
                              const curSup = edit.supersetWith ?? ((e as any).supersetWith || 'none');
                              const on = Boolean(nextName && curSup === nextName);
                              return nextName ? (
                                <button
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => commitEdits({ ...editsRef.current, [editKey]: { ...edit, supersetWith: on ? 'none' : nextName } })}
                                  style={{
                                    minHeight: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                                    border: on ? '1px solid var(--accent, #00e68a)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    background: on ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                                    color: on ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                                  }}
                                >
                                  🔗 Суперсет ↓
                                </button>
                              ) : null;
                            })()}
                          </div>
                          <PopupSelect
                            label="Интенсив-техника"
                            value={
                              edit.technique ??
                              (canonTechniqueId(
                                ((e as any).workSets || [])[(e as any).workSets?.length - 1]?.technique,
                              ) ||
                                canonTechniqueId((e as any).technique) ||
                                'none')
                            }
                            onChange={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, technique: v } })}
                            options={[
                              { id: 'none', label: '— без техники —' },
                              { id: 'drop_set', label: '💥 Дроп-сет' },
                              { id: 'rest_pause', label: '⏱ Рест-пауза' },
                              { id: 'myo_reps', label: '🧬 Мио-репс' },
                              { id: 'pause_rep', label: '⏸ Пауза-репс' },
                              { id: 'mechanical_drop', label: '🔧 Мех. дроп-сет' },
                              { id: 'negative', label: '⬇️ Негативы' },
                              { id: 'twenty_ones', label: '2️⃣1️⃣ 21s' },
                              { id: 'lengthened_partials', label: '📏 Частичные в растяжении' },
                            ]}
                          />
                          {(() => {
                            const partners = (s.exercises || [])
                              .map((px, pi) => ({ px, pi }))
                              .filter(({ px, pi }) => pi !== ei && (px.name || (px as any).exerciseName));
                            const curSup = edit.supersetWith ?? ((e as any).supersetWith || 'none');
                            const opts: Array<{ id: string; label: string }> = [
                              { id: 'none', label: '— без суперсета —' },
                              ...partners.map(({ px }) => {
                                const pName = px.exerciseName || px.name;
                                const isSameMuscle = px.muscle === e.muscle;
                                return {
                                  id: pName,
                                  label: `🔗 ${pName}${isSameMuscle ? ' (та же группа)' : ' (антагонист/пара)'}`,
                                };
                              }),
                            ];
                            if (curSup && curSup !== 'none' && !opts.some((o) => o.id === curSup)) {
                              opts.push({ id: curSup, label: `🔗 ${curSup}` });
                            }
                            if (partners.length === 0) {
                              opts.push(
                                { id: 'антагонист', label: '🔗 Антагонист' },
                                { id: 'та же группа', label: '🔗 Та же группа' },
                              );
                            }
                            return (
                              <PopupSelect
                                label="Суперсет"
                                value={curSup}
                                onChange={(v) =>
                                  commitEdits({ ...editsRef.current, [editKey]: { ...edit, supersetWith: v } })
                                }
                                options={opts}
                              />
                            );
                          })()}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                            <span style={{ ...SMALL, fontSize: 11 }}>Темп</span>
                            <InlineTempoInput
                              value={curTempo}
                              placeholder="3-1-1-0"
                              onCommit={(v) => commitEdits({ ...editsRef.current, [editKey]: { ...edit, tempo: v } })}
                              style={{ ...IN, width: 62, minHeight: 48 }}
                            />
                            {['2-0-1-0', '3-1-1-0', '3-0-1-2', '4-0-1-0'].map((tp) => (
                              <button
                                key={tp}
                                type="button"
                                onClick={() => commitEdits({ ...editsRef.current, [editKey]: { ...edit, tempo: tp } })}
                                style={{
                                  padding: '2px 6px',
                                  borderRadius: 6,
                                  fontSize: 10,
                                  cursor: 'pointer',
                                  border:
                                    curTempo === tp
                                      ? '1px solid var(--accent-purple, #a855f7)'
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background: curTempo === tp ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
                                  color: 'var(--text, #fff)',
                                }}
                              >
                                {tp}
                              </button>
                            ))}
                          </div>
                          {(edit.technique && edit.technique !== 'none') ||
                          (edit.supersetWith && edit.supersetWith !== 'none') ? (
                            <span style={{ fontSize: 10, color: 'var(--accent, #00e68a)' }}>
                              ✓ применено в живом плане
                            </span>
                          ) : null}
                        </div>
                        {(editSetLines.length > 0 || editSetChain) && (
                          <div
                            style={{
                              marginTop: 6,
                              padding: '6px 8px',
                              borderRadius: 8,
                              background: 'var(--surface-2, #181d26)',
                              border: '0.5px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              display: 'flex',
                              gap: 5,
                              flexWrap: 'wrap',
                              alignItems: 'center',
                            }}
                          >
                            {editSetLines.map((ln, li) => (
                              <span
                                key={li}
                                style={{
                                  fontSize: 11,
                                  fontFamily: 'monospace',
                                  padding: '2px 7px',
                                  borderRadius: 5,
                                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                  color: 'var(--bb-tint-86efac, #86efac)',
                                  border: '0.5px solid var(--accent-soft, rgba(0,230,138,0.14))',
                                }}
                              >
                                {ln}
                              </span>
                            ))}
                            {editSetChain && (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontFamily: 'monospace',
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: 5,
                                  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                                  color: 'var(--bb-tint-fca5a5, #fca5a5)',
                                  border: '0.5px solid var(--danger-soft, rgba(255,71,87,0.14))',
                                }}
                              >
                                💥 {editSetChain.label}: {editSetChain.parts.join(' → ')}
                              </span>
                            )}
                          </div>
                        )}
                        {altExercises.length > 0 && (
                          <div style={{ fontSize: 11, color: 'var(--text, #fff)' }}>
                            Альтернативы: {altExercises.map((x) => x.name).join(', ')}
                          </div>
                        )}
                        <div
                          style={{
                            marginTop: 4,
                            padding: '3px 6px',
                            borderRadius: 4,
                            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                            fontSize: 11,
                            color: 'var(--text, #fff)',
                          }}
                        >
                          💡 {exerciseComment(e, weakPoints, '', currentPhase)}
                        </div>
                      </div>
                    );
                  })}
                  {handleAddExercise && (
                    <button
                      type="button"
                      data-bb="adjust-add-exercise"
                      onClick={() => handleAddExercise(si, s.exercises[s.exercises.length - 1]?.muscle)}
                      style={{
                        ...BTN_GHOST,
                        width: '100%',
                        marginTop: 4,
                        borderColor: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        color: 'var(--accent, #00e68a)',
                        fontSize: 11,
                      }}
                    >
                      ＋ Добавить упражнение в день {si + 1}
                    </button>
                  )}
                </div>
              }
            />
          ))}
        </CollapsibleCard>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={{ ...BTN, flex: 1 }} onClick={() => setStep('contest')}>
            Далее: Contest prep →
          </button>
          <button style={BTN_GHOST} onClick={() => setStep('quality')}>
            ← Назад
          </button>
        </div>
      </div>
    );
  },
);
