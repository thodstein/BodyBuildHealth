/**
 * bb-step-plan.tsx — шаг 4 ББ-авто («📋 План» с полными инструкциями), вынесен из
 * god-component `BbAutoConstructor.tsx` (§4.3, этап 3). Перенос 1-в-1:
 * логика/тексты/стили не менялись; state-ссылки/хендлеры названы теми же именами,
 * поэтому тело шага побайтово совпадает с оригиналом (кроме одной замены:
 * `{renderActionRow(false)}` → prop `actionRow`).
 */
import React, { useMemo } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { writePlanDaySelection, todayPlanDate } from '../../../core/plan-day-selection';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import { buildWarmup } from '../../../engines/bb/bb-builder.engine';
import type { BBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import {
  isCompoundEx,
  explainSessionOrder,
  explainSessionOrderPerExercise,
  shouldInterleave,
} from '../../../engines/bb/bb-session-order.engine';
import { methodologySpecFor } from '../../../engines/bb/bb-methodology-spec';
import { estimateBBSessionCost, estimateSessionTimeWithSupersets } from '../../../engines/bb/bb-fatigue.engine';
import { aggregateBBVolume } from '../../../engines/bb/bb-volume.engine';
import type { DUPMode } from '../../../engines/bb/bb-dup.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { sessionLimitsFor } from '../../../engines/bb/bb-volume.engine';
import { buildPlanValidationView, planValidationBadge, planSessionStats } from './bb-plan-validation-view';
import { PATTERN_RU as SUMMARY_PATTERN_RU } from '../../../engines/bb/bb-summary.engine';
import { tempoExplain, buildExerciseInstructions } from '../../../engines/bb/bb-exercise-instructions.engine';
import { exerciseFeatureBadges, planSetsBreakdown, techniqueLabel, lastSetTechnique } from './bb-technique-display';
import type { PrepPhaseKey } from '../../../engines/bb/bb-contest-prep.engine';
import { PREP_PHASE_COLORS } from '../../../engines/bb/bb-contest-prep.engine';
import type { PlanWeightEntry } from '../../../engines/bb/bb-weight-calibration.engine';
import { collectPlanExercises } from '../../../engines/bb/bb-weight-calibration.engine';
import {
  CollapsibleCard,
  phaseForWeek,
  isWeakMuscle,
  exerciseComment,
  backSubgroupLabel,
  armHeadLabel,
  bbExerciseIdentity,
  InlineNumInput,
  InlineTempoInput,
  propagateEditAcrossWeeks,
  type Step,
  type BBInlineEdit,
} from './bb-auto-constructor-shared';
import { PHASE_COLORS, PHASE_LABELS } from './PlanOutput';
import { Chip, BTN, BTN_GHOST, H, SMALL, IN } from './training-ui';
import { EditorPopupSelect } from './EditorPopup';
import { sessionTagLabel, muscleLabel, exerciseTargetNote } from './bb-labels';
import { ExpandableCard } from '../SRCBBScreen_parts/TrainingPopups';
import { ruCount, RU_APPROACHES, RU_MUSCLES, RU_SETS, RU_WARNINGS } from '../../../engines/ru-plural';
import { BbClosedLoopBanner } from './BbClosedLoopBanner';
import { ExerciseMedia } from './ExerciseMedia';

export interface BbPlanStepProps {
  builtPlan: BBPlan | null;
  metrics: BBPlanMetrics | null;
  bbWeekSel: number;
  setBbWeekSel: React.Dispatch<React.SetStateAction<number>>;
  bbWeeks: number;
  autoDeload: boolean;
  weakPoints: string[];
  dupMode: DUPMode;
  autoRegOn: boolean;
  autoRegResult: { topSetPctMultiplier: number; volumeMultiplier: number } | null;
  exerciseEdits: Record<string, BBInlineEdit>;
  setExerciseEdits: React.Dispatch<React.SetStateAction<Record<string, BBInlineEdit>>>;
  /** Единая запись правки с undo/redo (шаг 7); fallback — прямой setter. */
  commitEdits?: (next: Record<string, BBInlineEdit>) => void;
  editMode: { week?: number; dayIdx: number; exIdx: number } | null;
  setEditMode: React.Dispatch<React.SetStateAction<{ week?: number; dayIdx: number; exIdx: number } | null>>;
  collapsedDays: Set<number>;
  setCollapsedDays: React.Dispatch<React.SetStateAction<Set<number>>>;
  collapsedExercises: Set<string>;
  setCollapsedExercises: React.Dispatch<React.SetStateAction<Set<string>>>;
  bbTrainingFocus: 'strength' | 'hypertrophy' | 'endurance';
  bbLevel: string;
  /** Стаж/курс/объёмный режим — для честных лимитов сессии в «Проверке плана» (канон движка). */
  bbTrainingYears?: number;
  onCourse?: boolean;
  trainingVolumeMode?: 'standard' | 'high';
  setSubTarget: React.Dispatch<React.SetStateAction<{ dayIdx: number; exIdx: number; sessionIdx: number } | null>>;
  onOpenExSwap?: (si: number, ei: number, muscle: string, currentName: string) => void;
  handleSendToExecution: () => void;
  setWeightEntries: React.Dispatch<React.SetStateAction<PlanWeightEntry[]>>;
  setWeightsApplied: React.Dispatch<React.SetStateAction<number>>;
  setStep: React.Dispatch<React.SetStateAction<Step>>;
  /** D-4 (итерация E): дата старта мезоцикла — для сдвига «пропустил день/неделю».
   *  Не передана (unit-рендер) — блок сдвига просто не показывается. */
  startDateInput?: string;
  setStartDateInput?: React.Dispatch<React.SetStateAction<string>>;
  /** 1-клик авто-фикс объёма при предупреждении валидатора (Wave 7 C2). */
  onAutoFixVolume?: () => void;
  /** Бюджет времени сессии и 1-клик суперсеты (Фаза 3). */
  maxSessionMinutes?: number;
  onApplySupersetsToSession?: (weekNo: number, sessionIdx: number) => void;
  /** Фаза 4: командировка на выбранную неделю + мастер травмы/пропуска. */
  onAdaptTravelWeek?: (weekNo: number, equipment: string[]) => void;
  onMidMesoReplan?: (opts: {
    fromWeek?: number;
    missedDays?: number;
    skipWeek?: boolean;
    newInjuries?: any[];
    gymEquipment?: string[];
  }) => void;
  /** `renderActionRow(false)` — низ шага (кнопки действий). */
  actionRow: React.ReactNode;
}

export const BbPlanStep: React.FC<BbPlanStepProps> = React.memo(
  ({
    builtPlan,
    metrics,
    bbWeekSel,
    setBbWeekSel,
    bbWeeks,
    autoDeload,
    weakPoints,
    dupMode,
    exerciseEdits,
    setExerciseEdits,
    commitEdits,
    editMode,
    setEditMode,
    collapsedDays,
    setCollapsedDays,
    collapsedExercises,
    setCollapsedExercises,
    bbTrainingFocus,
    bbLevel,
    bbTrainingYears,
    onCourse,
    trainingVolumeMode,
    setSubTarget,
    onOpenExSwap,
    handleSendToExecution,
    setWeightEntries,
    setWeightsApplied,
    setStep,
    actionRow,
    startDateInput,
    setStartDateInput,
    onAutoFixVolume,
    maxSessionMinutes = 0,
    onApplySupersetsToSession,
    onAdaptTravelWeek,
    onMidMesoReplan,
  }) => {
    const [midWizardOpen, setMidWizardOpen] = React.useState(false);
    const [midMissedDays, setMidMissedDays] = React.useState(0);
    const [midSkipWeek, setMidSkipWeek] = React.useState(false);
    const [midInjuryMuscle, setMidInjuryMuscle] = React.useState('');
    const [midTravelEq, setMidTravelEq] = React.useState(false);
    const acwr = useMemo(() => {
      try {
        const srpe = loadSRPESessions();
        return srpe.length >= 2 ? acuteChronicRatio(toDailyLoads(srpe)) : null;
      } catch {
        return null;
      }
    }, [builtPlan]);
    const validationMeta = useMemo(() => {
      if (!builtPlan) return null;
      try {
        const view = buildPlanValidationView(builtPlan);
        return { view, badge: planValidationBadge(view), stats: planSessionStats(builtPlan) };
      } catch {
        return null;
      }
    }, [builtPlan]);
    if (!builtPlan || !metrics) return null;
    const W = builtPlan.weeks;
    const safeWeekSel = Math.max(1, Math.min(bbWeekSel || 1, Math.max(1, W.length)));
    const wk = W[safeWeekSel - 1] || W[0];
    const currentPhase = ((wk as any).phase ||
      ((wk as any).deload ? 'deload' : phaseForWeek(wk.week, bbWeeks))) as keyof typeof PHASE_LABELS;
    const needsDeload = autoDeload && acwr && acwr.ratio > 1.3;

    return (
      <div>
        <div
          style={{
            ...H,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span>📋 Шаг 4: План — {builtPlan.pattern.name}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {onAdaptTravelWeek && (
              <button
                type="button"
                data-bb="travel-week-btn"
                onClick={() => onAdaptTravelWeek(wk.week, ['bodyweight', 'bands'])}
                style={{
                  ...BTN_GHOST,
                  borderColor: 'var(--info-soft, rgba(56,189,248,0.14))',
                  color: 'var(--info, #38bdf8)',
                  fontSize: 11,
                  padding: '4px 10px',
                }}
                title="Адаптировать текущую неделю под командировку (без железа)"
              >
                ✈️ Командировка на нед. {wk.week}
              </button>
            )}
            {onMidMesoReplan && (
              <button
                type="button"
                data-bb="mid-meso-wizard-btn"
                onClick={() => setMidWizardOpen((v) => !v)}
                style={{
                  ...BTN_GHOST,
                  borderColor: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  color: 'var(--warning, #fbbf24)',
                  fontSize: 11,
                  padding: '4px 10px',
                }}
              >
                🩹 Травма / пропуск
              </button>
            )}
            <button
              style={{
                ...BTN_GHOST,
                borderColor: 'var(--success, #22c55e)',
                color: 'var(--success, #22c55e)',
                fontSize: 11,
                padding: '4px 10px',
              }}
              onClick={handleSendToExecution}
              aria-label="Начать тренировку с этим планом"
            >
              ▶ Начать работу по циклу/программе
            </button>
          </div>
        </div>

        <BbClosedLoopBanner compact level={bbLevel} />

        {midWizardOpen && onMidMesoReplan && (
          <div
            data-bb="mid-meso-wizard"
            style={{
              marginBottom: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
              🩹 Мастер корректировки с недели {wk.week}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                alignItems: 'center',
                fontSize: 11,
                color: 'var(--text, #fff)',
              }}
            >
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>Пропущено дней:</span>
                <InlineNumInput
                  value={midMissedDays}
                  min={0}
                  max={5}
                  step={1}
                  onCommit={setMidMissedDays}
                  style={{ ...IN, width: 48, minHeight: 48 }}
                />
              </label>
              <button
                type="button"
                aria-pressed={midSkipWeek}
                onClick={() => setMidSkipWeek((v) => !v)}
                style={{
                  ...BTN_GHOST,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  fontSize: 11,
                  minHeight: 44,
                  borderColor: midSkipWeek
                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                    : 'var(--border-strong, rgba(255,255,255,0.16))',
                  color: midSkipWeek ? 'var(--success, #22c55e)' : 'var(--text, #fff)',
                }}
              >
                <span aria-hidden>{midSkipWeek ? '☑' : '☐'}</span>
                Облегчить неделю (пропуск/восст.)
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>Новая травма:</span>
                <EditorPopupSelect
                  value={midInjuryMuscle}
                  options={[
                    { id: '', label: 'Нет' },
                    { id: 'shoulder', label: 'Плечо (сустав)' },
                    { id: 'lower_back', label: 'Поясница' },
                    { id: 'knee', label: 'Колено' },
                    { id: 'elbow', label: 'Локоть' },
                    { id: 'chest', label: 'Грудь' },
                    { id: 'hamstrings', label: 'Бицепс бедра' },
                  ]}
                  onChange={(v) => setMidInjuryMuscle(v)}
                  ariaLabel="Новая травма"
                  title="Новая травма"
                  buttonStyle={{
                    minHeight: 44,
                    padding: '4px 6px',
                    borderRadius: 7,
                    background: 'var(--input-bg, rgba(15,18,24,0.85))',
                    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    color: 'var(--text, #fff)',
                    fontSize: 11,
                  }}
                />
              </label>
              <button
                type="button"
                aria-pressed={midTravelEq}
                onClick={() => setMidTravelEq((v) => !v)}
                style={{
                  ...BTN_GHOST,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  fontSize: 11,
                  minHeight: 44,
                  borderColor: midTravelEq
                    ? 'var(--info-soft, rgba(56,189,248,0.14))'
                    : 'var(--border-strong, rgba(255,255,255,0.16))',
                  color: midTravelEq ? 'var(--info, #38bdf8)' : 'var(--text, #fff)',
                }}
              >
                <span aria-hidden>{midTravelEq ? '☑' : '☐'}</span>
                Инвентарь командировки
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                data-bb="mid-meso-apply-btn"
                disabled={wk.week < 2}
                title={wk.week < 2 ? 'Доступно начиная со 2-й недели мезоцикла' : undefined}
                onClick={() => {
                  const injuryMap: Record<string, { muscle: string; jointSyndrome?: string }> = {
                    shoulder: { muscle: 'shoulders', jointSyndrome: 'shoulder_impingement' },
                    lower_back: { muscle: 'lower_back', jointSyndrome: 'lower_back' },
                    knee: { muscle: 'quads', jointSyndrome: 'knee_patellar' },
                    elbow: { muscle: 'forearms', jointSyndrome: 'elbow_epicondylitis' },
                    chest: { muscle: 'chest' },
                    hamstrings: { muscle: 'hamstrings' },
                  };
                  const mappedInj = midInjuryMuscle ? injuryMap[midInjuryMuscle] : undefined;
                  const todayIso = localIsoDate();
                  onMidMesoReplan({
                    fromWeek: wk.week,
                    missedDays: midMissedDays > 0 ? midMissedDays : undefined,
                    skipWeek: midSkipWeek || undefined,
                    newInjuries: mappedInj
                      ? [{ ...mappedInj, exclude: false, weightPct: 0.7, volumePct: 0.7, from: todayIso }]
                      : undefined,
                    gymEquipment: midTravelEq ? ['dumbbell', 'bodyweight', 'bands'] : undefined,
                  });
                  setMidWizardOpen(false);
                }}
                style={{
                  ...BTN,
                  padding: '6px 12px',
                  fontSize: 11,
                  opacity: wk.week < 2 ? 0.5 : 1,
                  cursor: wk.week < 2 ? 'not-allowed' : 'pointer',
                }}
              >
                {wk.week < 2 ? '🔁 Доступно со 2-й недели' : '🔁 Пересчитать остаток мезоцикла'}
              </button>
              <button
                type="button"
                onClick={() => setMidWizardOpen(false)}
                style={{ ...BTN_GHOST, padding: '6px 10px', fontSize: 11 }}
              >
                Закрыть
              </button>
            </div>
          </div>
        )}

        {/* 🧪 Валидация плана — адаптирована под выбор пользователя (аудит 2026-09):
          технические коды скрыты, повторы сгруппированы, мышцы по-русски, у
          каждой проблемы — действие; акцент специализации объяснён. */}
        {validationMeta &&
          (() => {
            const { view, badge, stats } = validationMeta;
            return (
              <CollapsibleCard
                title="🧪 Проверка плана под ваши настройки"
                defaultOpen={!view.ok || view.warnings.length > 0}
                headerStyle={{
                  background: badge.ok
                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                    : 'var(--danger-soft, rgba(255,71,87,0.14))',
                  color: badge.ok ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)',
                }}
                badge={badge.label}
              >
                <div
                  style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginBottom: 6, lineHeight: 1.45 }}
                >
                  Учтены: уровень «
                  {{ beginner: 'Новичок', intermediate: 'Средний', advanced: 'Опытный', enhanced: 'На курсе (PED)' }[
                    bbLevel
                  ] || bbLevel}
                  », {bbWeeks} нед,{' '}
                  {bbTrainingFocus === 'strength'
                    ? 'силовой'
                    : bbTrainingFocus === 'endurance'
                      ? 'выносливостный'
                      : 'гипертрофийный'}{' '}
                  фокус, лимиты сессии{' '}
                  {(() => {
                    try {
                      const l = sessionLimitsFor(
                        { level: bbLevel, trainingYears: bbTrainingYears, onCourse, trainingVolumeMode } as any,
                        { id: builtPlan.pattern?.id } as any,
                      );
                      return `${l.maxExercises} упр / ${ruCount(l.maxWorkingSets, RU_SETS)}`;
                    } catch {
                      return '—';
                    }
                  })()}
                  . Максимум в плане: {stats.maxExercises} упр / {ruCount(stats.maxSets, RU_SETS)} за сессию.
                </div>
                {view.accentNote && (
                  <div
                    style={{
                      fontSize: 10,
                      color: 'var(--bb-tint-facc15, #facc15)',
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                      marginBottom: 6,
                      lineHeight: 1.45,
                    }}
                  >
                    🎯 {view.accentNote}
                  </div>
                )}
                {view.errors.length === 0 && view.warnings.length === 0 && (
                  <div style={{ fontSize: 11, color: 'var(--success, #22c55e)' }}>
                    Проблем по вашим параметрам нет: объём в коридорах, делоды снижены, фазы размечены.
                  </div>
                )}
                {view.errors.length > 0 && (
                  <div style={{ marginBottom: 6 }}>
                    {view.errors.map((e, k) => (
                      <div
                        key={k}
                        style={{
                          fontSize: 11,
                          color: 'var(--bb-tint-fca5a5, #fca5a5)',
                          padding: '5px 8px',
                          borderRadius: 6,
                          background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                          marginBottom: 3,
                        }}
                      >
                        ⛔ {e.text}
                        {e.count > 1 ? ` (×${e.count})` : ''}
                        {e.hint && (
                          <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>→ {e.hint}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {view.warnings.length > 0 && (
                  <div style={{ marginBottom: 4 }}>
                    {view.warnings.slice(0, 8).map((w, k) => (
                      <div
                        key={k}
                        style={{
                          fontSize: 11,
                          color: 'var(--bb-tint-fcd34d, #fcd34d)',
                          padding: '5px 8px',
                          borderRadius: 6,
                          background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                          marginBottom: 3,
                        }}
                      >
                        ⚠ {w.text}
                        {w.count > 1 ? ` (×${w.count})` : ''}
                        {w.hint && (
                          <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>→ {w.hint}</div>
                        )}
                      </div>
                    ))}
                    {view.warnings.length > 8 && (
                      <div style={{ fontSize: 10, color: 'var(--text, #fff)' }}>
                        … и ещё {ruCount(view.warnings.length - 8, RU_WARNINGS)}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {onAutoFixVolume && (
                        <button
                          type="button"
                          data-bb="validation-autofix-volume"
                          onClick={onAutoFixVolume}
                          style={{
                            ...BTN_GHOST,
                            borderColor: 'var(--accent-soft, rgba(0,230,138,0.14))',
                            color: 'var(--accent, #00e68a)',
                            padding: '4px 10px',
                            fontSize: 10.5,
                          }}
                        >
                          ⚡ Снизить объём (−10%)
                        </button>
                      )}
                      <button
                        type="button"
                        data-bb="validation-autofix-adjust"
                        onClick={() => setStep('adjust')}
                        style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10.5 }}
                      >
                        🛠 Исправить в коррекции
                      </button>
                      <button
                        type="button"
                        data-bb="validation-autofix-params"
                        onClick={() => setStep('params')}
                        style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10.5 }}
                      >
                        ⚙ Скорректировать параметры
                      </button>
                    </div>
                  </div>
                )}
                {view.infos.length > 0 && (
                  <details style={{ marginTop: 2 }}>
                    <summary style={{ fontSize: 10, color: 'var(--text, #fff)', cursor: 'pointer' }}>
                      ℹ️ Информационные заметки ({view.infos.length}) — не требуют правок
                    </summary>
                    <div style={{ marginTop: 3 }}>
                      {view.infos.map((i, k) => (
                        <div
                          key={k}
                          style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.9, padding: '3px 6px' }}
                        >
                          · {i.text}
                          {i.count > 1 ? ` (×${i.count})` : ''}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {view.hiddenCount > 0 && (
                  <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(255,255,255,0.7))', marginTop: 4 }}>
                    Скрыто {view.hiddenCount} технических строк (классификация каталога, добивки малых мышц, движковые
                    пороги) — они не влияют на выполнение.
                  </div>
                )}
              </CollapsibleCard>
            );
          })()}

        {/* Верхняя инфо перенесена в шаг Качество — здесь только план упражнений */}
        {(() => {
          const wkAgg = aggregateBBVolume(wk.sessions || []);
          const vol =
            Object.keys(wkAgg).length > 0
              ? Object.fromEntries(Object.entries(wkAgg).map(([k, v]) => [k, v.directSets]))
              : builtPlan.rotationMuscleVolume || {};
          const lm = builtPlan.volumeLandmarks || [];
          const MUSCLE_RU_H: Record<string, string> = {
            chest: 'Грудь',
            back: 'Спина',
            shoulders: 'Плечи',
            delt_front: 'Передняя дельта',
            delt_mid: 'Средняя дельта',
            delt_rear: 'Задняя дельта',
            quads: 'Квадр',
            hamstrings: 'Бицепс б',
            glutes: 'Ягодицы',
            calves: 'Икры',
            biceps: 'Бицепс',
            triceps: 'Трицепс',
            forearms: 'Предпл',
            abs: 'Пресс',
            traps: 'Трапец',
          };
          const muscles = Object.keys(vol).filter((m) => MUSCLE_RU_H[m]);
          if (muscles.length === 0) return null;
          // Color: green (MEV) → yellow (MAV) → red (MRV)
          const colorFor = (sets: number, landmark?: any) => {
            if (!landmark) return 'var(--bb-tint-374151, #374151)';
            if (sets > landmark.mrv + 1) return 'var(--danger, #ef4444)'; // red — over MRV
            if (sets > landmark.mav) return 'var(--warning, #f59e0b)'; // yellow — above MAV
            if (sets >= landmark.mev) return 'var(--success, #22c55e)'; // green — MEV-MAV range
            return 'var(--bb-tint-3b82f6, #3b82f6)'; // blue — below MEV
          };
          const findLandmark = (m: string) => lm.find((l: any) => l.group === m || l.label === m);
          return (
            <CollapsibleCard
              title={`🔥 Тепловая карта объёма (неделя ${wk.week})`}
              defaultOpen={true}
              headerStyle={{
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                color: 'var(--info, #60a5fa)',
              }}
              badge={`${ruCount(muscles.length, RU_MUSCLES)} · прям/косв`}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 6 }}>
                {muscles
                  .sort((a, b) => (vol[b] || 0) - (vol[a] || 0))
                  .map((m) => {
                    const aggEntry = (wkAgg as any)[m];
                    const mm = metrics.perMuscle.find((x: any) => x.muscle === m);
                    const direct = aggEntry
                      ? Math.round((aggEntry.directSets || 0) * 10) / 10
                      : mm
                        ? Math.round(((mm as any).directSets ?? (vol[m] || 0)) * 10) / 10
                        : vol[m] || 0;
                    const effective = aggEntry
                      ? Math.round((aggEntry.effectiveSets || 0) * 10) / 10
                      : mm
                        ? Math.round(((mm as any).effectiveSets ?? (vol[m] || 0)) * 10) / 10
                        : vol[m] || 0;
                    const indirect = Math.max(0, Math.round((effective - direct) * 10) / 10);
                    const sets = effective > 0 ? effective : vol[m] || 0;
                    const landmark = findLandmark(m);
                    const color = colorFor(sets, landmark);
                    const pct = landmark ? Math.min(100, Math.round((sets / (landmark.mrv || sets || 1)) * 100)) : 50;
                    return (
                      <div
                        key={m}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 8,
                          background: 'rgba(0,0,0,0.2)',
                          border: `2px solid ${color}`,
                        }}
                      >
                        <div style={{ fontSize: 10, color: 'var(--text, #fff)', fontWeight: 600 }}>
                          {MUSCLE_RU_H[m]}
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 800, color }}>{direct}</div>
                        <div style={{ fontSize: 10, color: 'var(--info, #60a5fa)' }}>
                          косв +{indirect} · эфф {effective}
                        </div>
                        <div
                          style={{ height: 4, borderRadius: 2, background: 'var(--surface-2, #181d26)', marginTop: 4 }}
                        >
                          <div style={{ height: '100%', borderRadius: 2, background: color, width: `${pct}%` }} />
                        </div>
                        {landmark && (
                          <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>
                            Мин {landmark.mev} · Опт {landmark.mav} · Макс {landmark.mrv}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'var(--text, #fff)',
                  display: 'flex',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span>🟢 MEV–MAV (оптимум)</span>
                <span>🟡 Выше оптимума</span>
                <span>🔴 Перегруз (выше максимума)</span>
                <span>🔵 Ниже минимума</span>
                <span style={{ opacity: 0.65 }}>
                  · большое число — прямой объём · косв — вклад базы (жимы→трицепс/плечи, тяги→бицепс,
                  присед→ягодицы/б.б.) · цвет — по эффективному
                </span>
              </div>
            </CollapsibleCard>
          );
        })()}

        {(() => {
          const viewErrs = validationMeta?.view
            ? validationMeta.view.errors.map((err) => err.text)
            : builtPlan.validation && !builtPlan.validation.valid
              ? builtPlan.validation.issues
                  .filter((i: { level?: string }) => i.level === 'error')
                  .map((i: { message: string }) => i.message)
              : [];
          if (!viewErrs.length) return null;
          return (
            <div
              style={{
                marginTop: 8,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--danger, #ef4444)', marginBottom: 5 }}>
                🚫 План требует исправления
              </div>
              {viewErrs.slice(0, 5).map((msg, i) => (
                <div key={i} style={{ fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.4 }}>
                  {msg}
                </div>
              ))}
              <div style={{ marginTop: 5, fontSize: 10, color: 'var(--text, #fff)' }}>
                Подробности и действия — в карточке «🧪 Проверка плана под ваши настройки» выше.
              </div>
            </div>
          );
        })()}

        {/* Week selector with phase colors */}
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginBottom: 6, fontWeight: 700 }}>
            Неделя {wk.week} из {W.length} ·{' '}
            <span style={{ color: PHASE_COLORS[currentPhase] }}>{PHASE_LABELS[currentPhase]}</span>
            {(() => {
              const cp = (wk as any).contestPhase as PrepPhaseKey | undefined;
              if (!cp) return null;
              const c = PREP_PHASE_COLORS[cp] ?? 'var(--accent-pink, #f472b6)';
              return (
                <span
                  style={{
                    marginLeft: 8,
                    padding: '1px 8px',
                    borderRadius: 999,
                    fontSize: 10,
                    fontWeight: 800,
                    color: c,
                    background: c + '22',
                    border: `1px solid ${c}55`,
                  }}
                >
                  {cp === 'preparation'
                    ? '🏁 Подготовка'
                    : cp === 'final_preparation'
                      ? '🏁 Финальная подготовка'
                      : cp === 'taper'
                        ? '📉 Тапер'
                        : '🎭 Пик-неделя'}
                </span>
              );
            })()}
            {(wk as any).peakWeek === true && !(wk as any).contestPhase && (
              <span
                style={{
                  marginLeft: 8,
                  padding: '1px 8px',
                  borderRadius: 999,
                  fontSize: 10,
                  fontWeight: 800,
                  color: 'var(--accent-pink, #ec4899)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                🎭 Пик-неделя
              </span>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(36px, 1fr))', gap: 4 }}>
            {W.map((w) => {
              const ph = ((w as any).phase ||
                ((w as any).deload ? 'deload' : phaseForWeek(w.week, bbWeeks))) as keyof typeof PHASE_COLORS;
              const active = w.week === wk.week;
              return (
                <button
                  key={w.week}
                  onClick={() => setBbWeekSel(w.week)}
                  style={{
                    padding: '7px 0',
                    borderRadius: 7,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: active
                      ? '2px solid ' + PHASE_COLORS[ph]
                      : '1px solid var(--border, rgba(255,255,255,0.08))',
                    background: active ? PHASE_COLORS[ph] + '30' : 'var(--surface-subtle, rgba(255,255,255,0.02))',
                    color: active ? PHASE_COLORS[ph] : 'var(--text, #fff)',
                  }}
                >
                  {w.week}
                </button>
              );
            })}
          </div>
        </div>

        {/* Как прогрессирует план + правило пропуска (итерации C/E) */}
        <CollapsibleCard
          title="📈 Как прогрессирует этот план"
          defaultOpen={false}
          headerStyle={{
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            color: 'var(--success, #22c55e)',
          }}
          badge={methodologySpecFor(builtPlan.methodology).labelRu}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              fontSize: 10,
              color: 'var(--text, #fff)',
              lineHeight: 1.5,
            }}
          >
            {(() => {
              const snap: any = (builtPlan as any).inputSnapshot || {};
              const strat = snap.loadStrategy;
              const stratMap: Record<string, [string, string]> = {
                load_pct: [
                  'Линейная (%1ПМ / рабочий вес)',
                  'интенсивность растёт по плановым % от рабочего веса/1ПМ внутри каждой фазы, затем фиксируется перед разгрузкой.',
                ],
                rir: [
                  'Авторегуляция по RIR',
                  'нагрузка подбирается под целевой запас повторений (RIR) по неделям фазы — от запаса к работе у отказа.',
                ],
                rpe_based: [
                  'Авторегуляция по RPE / RIR',
                  'вес и подходы адаптируются по целевому RIR (обратному RPE) от текущей недели фазы.',
                ],
                linear: [
                  'Линейная прогрессия веса',
                  'плановое добавление веса по микрошагу пластин от недели к неделе с контролем RIR.',
                ],
                wave: [
                  'Волновая прогрессия (3:1)',
                  'три недели подъёма нагрузки (объём/вес) и разгрузочный откат с выходом на новый пик.',
                ],
                top_set_backoff: [
                  'Топ-сет + бэкоффы',
                  'один тяжёлый рабочий топ-сет задаёт ориентир дня, далее бэкофф-подходы на −12% веса.',
                ],
                dynamic_double: [
                  'Динамическая двойная прогрессия',
                  'каждый сет независимо идёт к верху диапазона повторов; вес шагает на сете, где цель выполнена.',
                ],
                rep_goal: [
                  'Целевая сумма повторений',
                  'сумма повторов во всех подходах тянется к целевому бюджету, затем шаг веса вверх.',
                ],
                step_loading: [
                  'Ступенчатая прогрессия',
                  'вес держится 2 недели для адаптации, затем плановый подъём на следующую ступень.',
                ],
                double_progression: [
                  'Двойная прогрессия',
                  'сначала доведите все подходы до верхней границы повторов на целевом RIR, затем минимальный шаг веса вверх и возврат к нижней границе диапазона.',
                ],
              };
              const [stratTitle, stratDesc] = stratMap[strat] || stratMap.double_progression;
              const volGoalRu =
                snap.volumeGoal === 'mev'
                  ? 'ориентир на MEV (минимальный эффективный)'
                  : snap.volumeGoal === 'mrv'
                    ? 'ориентир на MRV (высокий объём)'
                    : snap.volumeGoal === 'cut'
                      ? 'удержание объёма на сушке'
                      : 'MEV → MAV → MRV по неделям';
              const RAMP_LABELS_RU: Record<string, string> = {
                preloaded: 'с высокого старта',
                flat: 'ровный объём',
                gentle: 'мягкий вход',
                build_up: 'наборный',
                recovery_start: 'восстановительный',
                aggressive: 'агрессивный',
              };
              const rampRu =
                snap.volumeRamp && snap.volumeRamp !== 'standard'
                  ? ` · старт «${RAMP_LABELS_RU[snap.volumeRamp] || snap.volumeRamp}»`
                  : '';
              const effDeload = snap.autoDeload ?? autoDeload;
              const DELOAD_LABELS_RU: Record<string, string> = {
                volume: 'снижение объёма (−40%)',
                intensity: 'снижение весов (−20%)',
                full: 'лёгкая разгрузка',
                active_rest: 'активный отдых',
                pump: 'памп-разгрузка (−35% сетов, 75% веса)',
                taper: 'подводка / тапер',
                standard: 'классический делод',
                none: 'без авто-разгрузки',
              };
              const deloadLabel = DELOAD_LABELS_RU[snap.deloadType || ''] || 'стандартный делод';
              const deloadRu = effDeload ? `разгрузка — ${deloadLabel}` : 'без авто-разгрузки';
              return (
                <>
                  <div>
                    🔁 <b>{stratTitle}:</b> {stratDesc}
                  </div>
                  <div>
                    📦 <b>Объём:</b> {volGoalRu}
                    {rampRu}; {deloadRu}.
                  </div>
                </>
              );
            })()}
            {weakPoints.length > 0 && (
              <div>
                🎯 <b>Спец-мышца ({weakPoints.map((m) => muscleLabel(m)).join(', ')}):</b> +2 % веса в неделю внутри
                фазы (кап +6 %), дальше — обычная двойная прогрессия.
              </div>
            )}
            <div>
              🧩 <b>Методика «{methodologySpecFor(builtPlan.methodology).labelRu}»:</b>{' '}
              {methodologySpecFor(builtPlan.methodology).orderNote}
            </div>
            <div style={{ opacity: 0.8 }}>ℹ️ {methodologySpecFor(builtPlan.methodology).honestNote}</div>
          </div>
          {setStartDateInput &&
            startDateInput &&
            (() => {
              const shift = (days: number) => {
                setStartDateInput((prev) => {
                  const m = String(prev || startDateInput).match(/^(\d{4})-(\d{2})-(\d{2})/);
                  const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
                  if (Number.isNaN(dt.getTime())) return prev;
                  dt.setDate(dt.getDate() + days);
                  const y = dt.getFullYear();
                  const mo = String(dt.getMonth() + 1).padStart(2, '0');
                  const da = String(dt.getDate()).padStart(2, '0');
                  return `${y}-${mo}-${da}`;
                });
              };
              return (
                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    fontSize: 10.5,
                    color: 'var(--text, #fff)',
                  }}
                >
                  <span>🗓 Пропустили день или неделю? Сдвиньте даты плана:</span>
                  <button
                    type="button"
                    onClick={() => shift(-7)}
                    style={{ ...BTN_GHOST, fontSize: 10, padding: '2px 8px' }}
                  >
                    −1 неделя
                  </button>
                  <button
                    type="button"
                    onClick={() => shift(-1)}
                    style={{ ...BTN_GHOST, fontSize: 10, padding: '2px 8px' }}
                  >
                    −1 день
                  </button>
                  <button
                    type="button"
                    onClick={() => shift(1)}
                    style={{ ...BTN_GHOST, fontSize: 10, padding: '2px 8px' }}
                  >
                    +1 день
                  </button>
                  <button
                    type="button"
                    onClick={() => shift(7)}
                    style={{ ...BTN_GHOST, fontSize: 10, padding: '2px 8px' }}
                  >
                    +1 неделя
                  </button>
                  <span style={{ opacity: 0.72 }}>
                    меняются только даты, упражнения и веса остаются; старт: {startDateInput}
                  </span>
                </div>
              );
            })()}
          {/* Wave 6: компактная полоса прогрессии сетов по неделям */}
          {W.length >= 2 &&
            (() => {
              const weekTotals = W.map((w) => ({
                week: w.week,
                deload: !!(w as any).deload || w.phase === 'deload',
                sets: w.sessions.reduce(
                  (a, s) =>
                    a +
                    s.exercises.filter((e: any) => !(e as any).warmupActivator).reduce((b, e) => b + (e.sets || 0), 0),
                  0,
                ),
              }));
              const maxSets = Math.max(1, ...weekTotals.map((t) => t.sets));
              return (
                <div
                  data-bb="week-progression-bars"
                  className="bb-auto-num"
                  style={{
                    marginTop: 8,
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'var(--text-dim, rgba(255,255,255,0.75))',
                      marginBottom: 4,
                    }}
                  >
                    📈 Прогрессия объёма по неделям (рабочие сеты)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 42 }}>
                    {weekTotals.map((t) => {
                      const pct = Math.max(14, Math.round((t.sets / maxSets) * 100));
                      const active = t.week === wk.week;
                      return (
                        <button
                          key={t.week}
                          type="button"
                          onClick={() => setBbWeekSel(t.week)}
                          title={`Неделя ${t.week}: ${t.sets} сетов${t.deload ? ' (разгрузка)' : ''}`}
                          style={{
                            flex: 1,
                            minHeight: 42,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'flex-end',
                            alignItems: 'center',
                            gap: 2,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 10,
                              color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(255,255,255,0.7))',
                              fontWeight: active ? 800 : 600,
                            }}
                          >
                            {t.sets}
                          </span>
                          <span
                            style={{
                              width: '100%',
                              height: `${Math.round(pct * 0.24)}px`,
                              borderRadius: 4,
                              background: t.deload
                                ? 'var(--info, #38bdf8)'
                                : active
                                  ? 'var(--accent, #00e68a)'
                                  : 'var(--surface-2, #181d26)',
                            }}
                          />
                          <span style={{ fontSize: 10, opacity: active ? 1 : 0.65, color: 'var(--text, #fff)' }}>
                            W{t.week}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
        </CollapsibleCard>

        {/* Calendar with phase colors */}
        <CollapsibleCard
          title="📅 Календарь мезоцикла (цвет = фаза)"
          defaultOpen={true}
          headerStyle={{
            background: 'var(--surface-2, #181d26)',
            color: 'var(--accent-purple, #a78bfa)',
          }}
          badge={`${W.length} нед`}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {W.map((w) => {
              const ph = ((w as any).phase ||
                ((w as any).deload ? 'deload' : phaseForWeek(w.week, bbWeeks))) as keyof typeof PHASE_COLORS;
              const active = w.week === wk.week;
              const daySets = w.sessions.map((s) => s.exercises.reduce((ss, e) => ss + e.sets, 0));
              const maxD = Math.max(
                1,
                ...W.flatMap((ww) => ww.sessions.map((s) => s.exercises.reduce((ss, e) => ss + e.sets, 0))),
              );
              return (
                <button
                  type="button"
                  key={w.week}
                  onClick={() => setBbWeekSel(w.week)}
                  aria-pressed={active}
                  aria-label={`Неделя ${w.week}${active ? ', выбрана' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 6px',
                    minHeight: 44,
                    width: '100%',
                    borderRadius: 8,
                    cursor: 'pointer',
                    appearance: 'none',
                    font: 'inherit',
                    textAlign: 'left',
                    background: active ? PHASE_COLORS[ph] + '15' : 'transparent',
                    borderTop: 'none',
                    borderRight: 'none',
                    borderBottom: 'none',
                    borderLeft: '3px solid ' + PHASE_COLORS[ph] + '60',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: active ? PHASE_COLORS[ph] : 'var(--text, #fff)',
                      minWidth: 26,
                    }}
                  >
                    Н{w.week}
                  </span>
                  <div style={{ flex: 1, display: 'flex', gap: 2 }}>
                    {daySets.map((ds, di) => (
                      <div
                        key={di}
                        style={{
                          flex: 1,
                          height: 14,
                          borderRadius: 3,
                          background: PHASE_COLORS[ph],
                          opacity: 0.15 + 0.85 * (ds / maxD),
                        }}
                      />
                    ))}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text, #fff)', minWidth: 30, textAlign: 'right' }}>
                    {daySets.reduce((a, b) => a + b, 0)}
                  </span>
                </button>
              );
            })}
          </div>
        </CollapsibleCard>

        {/* Фактическая нагрузка из дневника (sRPE/ACWR) */}
        {(() => {
          const srpeSessions = loadSRPESessions();
          if (srpeSessions.length === 0) return null;
          const acwrData = acuteChronicRatio(toDailyLoads(srpeSessions));
          const last7 = srpeSessions.filter((s) => {
            const d = new Date(s.date || '');
            const diff = (Date.now() - d.getTime()) / 86400000;
            return diff <= 7;
          });
          const avgRPE = last7.length > 0 ? last7.reduce((s, x) => s + (x.sRPE || 7), 0) / last7.length : 0;
          const zoneColor =
            acwrData.zone === 'dangerous'
              ? 'var(--danger, #ef4444)'
              : acwrData.zone === 'caution'
                ? 'var(--warning, #f59e0b)'
                : acwrData.zone === 'undertrained'
                  ? 'var(--info, #38bdf8)'
                  : 'var(--success, #22c55e)';
          const zoneLabel =
            acwrData.zone === 'dangerous'
              ? '⛔ опасная'
              : acwrData.zone === 'caution'
                ? '⚠ осторожно'
                : acwrData.zone === 'undertrained'
                  ? '📉 недогруз'
                  : '✅ оптимально';
          return (
            <CollapsibleCard
              title="📊 Твоя фактическая нагрузка (из дневника)"
              defaultOpen={true}
              headerStyle={{
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                color: 'var(--info, #60a5fa)',
              }}
              badge={`${zoneLabel}`}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 11 }}>
                <div
                  style={{
                    textAlign: 'center',
                    padding: 6,
                    borderRadius: 8,
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                  }}
                >
                  <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Сессий (7д)</div>
                  <div style={{ fontWeight: 700, color: 'var(--info, #60a5fa)' }}>{last7.length}</div>
                </div>
                <div
                  style={{
                    textAlign: 'center',
                    padding: 6,
                    borderRadius: 8,
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                  }}
                >
                  <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Средний RPE</div>
                  <div style={{ fontWeight: 700, color: 'var(--info, #60a5fa)' }}>{avgRPE.toFixed(1)}</div>
                </div>
                <div style={{ textAlign: 'center', padding: 6, borderRadius: 8, background: zoneColor + '10' }}>
                  <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>ACWR</div>
                  <div style={{ fontWeight: 700, color: zoneColor }}>
                    {acwrData.ratio.toFixed(2)} <span style={{ fontSize: 11 }}>{zoneLabel}</span>
                  </div>
                </div>
              </div>
              {acwrData.ratio > 1.3 && (
                <div style={{ marginTop: 6, fontSize: 10, color: 'var(--warning, #f59e0b)' }}>
                  ⚠ Восстановление недостаточно — план учитывает авторегуляцию.
                </div>
              )}
            </CollapsibleCard>
          );
        })()}

        {/* Сравнение недель — week 1 vs current week */}
        {(() => {
          const w1 = W[0];
          const wCur = wk;
          if (w1.week === wCur.week) return null;
          const w1Sets = w1.sessions.reduce((s, sess) => s + sess.exercises.reduce((ss, e) => ss + e.sets, 0), 0);
          const wCurSets = wCur.sessions.reduce((s, sess) => s + sess.exercises.reduce((ss, e) => ss + e.sets, 0), 0);
          const w1Rir =
            w1.sessions.flatMap((s) => s.exercises).reduce((s, e) => s + e.rir * e.sets, 0) / Math.max(1, w1Sets);
          const wCurRir =
            wCur.sessions.flatMap((s) => s.exercises).reduce((s, e) => s + e.rir * e.sets, 0) / Math.max(1, wCurSets);
          const exTonnage = (e: any) =>
            e.workSets && e.workSets.length > 0
              ? e.workSets.reduce((sum: number, ws: any) => sum + (ws.weight ?? 0) * (ws.reps || 0), 0)
              : (e.workSets?.[0]?.weight ?? 0) * (e.workSets?.[0]?.reps || 10) * (e.sets || 0);
          const w1Wt = w1.sessions.flatMap((s) => s.exercises).reduce((s, e) => s + exTonnage(e), 0);
          const wCurWt = wCur.sessions.flatMap((s) => s.exercises).reduce((s, e) => s + exTonnage(e), 0);
          const setsDiff = wCurSets - w1Sets;
          const rirDiff = wCurRir - w1Rir;
          const wtDiff = wCurWt - w1Wt;
          return (
            <ExpandableCard
              title={`📋 Сравнение: неделя 1 vs неделя ${wCur.week}`}
              icon="📋"
              short={`Сеты: ${w1Sets}→${wCurSets} (${setsDiff >= 0 ? '+' : ''}${setsDiff}) · RIR: ${w1Rir.toFixed(1)}→${wCurRir.toFixed(1)} · Тоннаж: ${wtDiff >= 0 ? '+' : ''}${Math.round(wtDiff)}кг`}
              full={
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 11 }}>
                  <div style={{ padding: 8, borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                    <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Объём (сеты)</div>
                    <div style={{ fontWeight: 700 }}>
                      {w1Sets} → {wCurSets}{' '}
                      <span style={{ color: setsDiff >= 0 ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)' }}>
                        ({setsDiff >= 0 ? '+' : ''}
                        {setsDiff})
                      </span>
                    </div>
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                    <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Средний RIR</div>
                    <div style={{ fontWeight: 700 }}>
                      {w1Rir.toFixed(1)} → {wCurRir.toFixed(1)}{' '}
                      <span style={{ color: rirDiff <= 0 ? 'var(--success, #22c55e)' : 'var(--warning, #f59e0b)' }}>
                        ({rirDiff >= 0 ? '+' : ''}
                        {rirDiff.toFixed(1)})
                      </span>
                    </div>
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                    <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Тоннаж (кг)</div>
                    <div style={{ fontWeight: 700 }}>
                      {Math.round(w1Wt)} → {Math.round(wCurWt)}{' '}
                      <span style={{ color: wtDiff >= 0 ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)' }}>
                        ({wtDiff >= 0 ? '+' : ''}
                        {Math.round(wtDiff)})
                      </span>
                    </div>
                  </div>
                </div>
              }
            />
          );
        })()}

        {/* Progression chart across all weeks */}
        {(() => {
          const wkStats = W.map((w) => {
            const ph = ((w as any).phase ||
              ((w as any).deload ? 'deload' : phaseForWeek(w.week, bbWeeks))) as keyof typeof PHASE_COLORS;
            const exs = w.sessions.flatMap((s) => s.exercises);
            const sets = exs.reduce((s, e) => s + e.sets, 0);
            const rir = sets > 0 ? exs.reduce((s, e) => s + e.rir * e.sets, 0) / sets : 0;
            // P2-5: тоннаж = weight × reps × sets (реальный тоннаж, не weight × sets).
            // Раньше: weight × sets → 6 sessions×100kg=600 vs 1×200kg=200 — несравнимо.
            // Теперь: weight × reps × sets → нормализованный тоннаж для сравнения недель.
            const totalWt = exs.reduce(
              (s, e) =>
                s +
                (e.workSets && e.workSets.length > 0
                  ? e.workSets.reduce((sum, ws) => sum + (ws.weight ?? 0) * (ws.reps || 0), 0)
                  : (e.workSets?.[0]?.weight ?? 0) * (e.workSets?.[0]?.reps || 10) * e.sets),
              0,
            );
            return { week: w.week, phase: ph, sets, rir, tonnage: totalWt };
          });
          const maxSets = Math.max(1, ...wkStats.map((x) => x.sets));
          const maxTon = Math.max(1, ...wkStats.map((x) => x.tonnage));
          return (
            <CollapsibleCard
              title="📈 Прогрессия по неделям: RIR / объём / тоннаж"
              defaultOpen={true}
              headerStyle={{
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--success, #22c55e)',
              }}
              badge={`${W.length} нед`}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {wkStats.map((x) => {
                  const setsPct = Math.round((x.sets / maxSets) * 100);
                  const tonPct = Math.round((x.tonnage / maxTon) * 100);
                  return (
                    <div key={x.week} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 0' }}>
                      <button
                        onClick={() => setBbWeekSel(x.week)}
                        style={{
                          minWidth: 32,
                          padding: '2px 4px',
                          borderRadius: 4,
                          cursor: 'pointer',
                          fontSize: 11,
                          fontWeight: 700,
                          border:
                            x.week === safeWeekSel ? '1px solid ' + PHASE_COLORS[x.phase] : '1px solid transparent',
                          background: x.week === safeWeekSel ? PHASE_COLORS[x.phase] + '20' : 'transparent',
                          color: x.week === safeWeekSel ? PHASE_COLORS[x.phase] : 'var(--text, #fff)',
                        }}
                      >
                        {x.week}
                      </button>
                      <div style={{ fontSize: 11, fontWeight: 600, minWidth: 56, color: PHASE_COLORS[x.phase] }}>
                        {PHASE_LABELS[x.phase]}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          minWidth: 20,
                          textAlign: 'center',
                          color:
                            x.rir <= 1
                              ? 'var(--danger, #ef4444)'
                              : x.rir <= 2
                                ? 'var(--warning, #f59e0b)'
                                : 'var(--success, #22c55e)',
                        }}
                      >
                        RIR{x.rir.toFixed(0)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 4, alignItems: 'center' }}>
                        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                          <div
                            style={{
                              height: 8,
                              width: `${setsPct}%`,
                              borderRadius: 3,
                              background: PHASE_COLORS[x.phase],
                              opacity: 0.6,
                              transition: 'width 0.5s',
                              minWidth: x.sets > 0 ? 4 : 0,
                            }}
                          />
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #fff)', minWidth: 16 }}>
                          {x.sets}
                        </span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 4, alignItems: 'center' }}>
                        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                          <div
                            style={{
                              height: 6,
                              width: `${tonPct}%`,
                              borderRadius: 2,
                              background: 'var(--info, #60a5fa)',
                              opacity: 0.5,
                              transition: 'width 0.5s',
                              minWidth: x.tonnage > 0 ? 4 : 0,
                            }}
                          />
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #fff)', minWidth: 24 }}>
                          {(x.tonnage / 1000).toFixed(1)}k
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  marginTop: 4,
                  fontSize: 11,
                  color: 'var(--text, #fff)',
                  borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  paddingTop: 3,
                }}
              >
                <span>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 2,
                      background: 'var(--success, #22c55e)',
                      display: 'inline-block',
                      marginRight: 2,
                    }}
                  />{' '}
                  сеты/нед
                </span>
                <span>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 2,
                      background: 'var(--info, #60a5fa)',
                      display: 'inline-block',
                      marginRight: 2,
                    }}
                  />{' '}
                  тоннаж
                </span>
                <span>RIR: 🟢3+ 🟡1-2 🔴0</span>
              </div>
            </CollapsibleCard>
          );
        })()}

        {/* M-4 (итерация E): почему упражнение сменилось относительно прошлой недели */}
        {(() => {
          const prev = safeWeekSel >= 2 ? W[safeWeekSel - 2] : null;
          if (!prev || prev.week === wk.week) return null;
          const rows: string[] = [];
          const dayN = Math.min(prev.sessions.length, wk.sessions.length);
          for (let di = 0; di < dayN; di++) {
            const a = prev.sessions[di]?.exercises || [];
            const b = wk.sessions[di]?.exercises || [];
            for (let ei2 = 0; ei2 < Math.min(a.length, b.length); ei2++) {
              const an = (a[ei2] as any)?.exerciseName || a[ei2]?.name || '';
              const bn = (b[ei2] as any)?.exerciseName || b[ei2]?.name || '';
              if (an && bn && an !== bn) rows.push(`Д${di + 1} · №${ei2 + 1}: ${an} → ${bn}`);
            }
          }
          if (!rows.length) return null;
          return (
            <CollapsibleCard
              title={`🔄 Что сменилось с недели ${prev.week}`}
              defaultOpen={false}
              headerStyle={{
                background: 'var(--surface-2, #181d26)',
                color: 'var(--accent-purple, #a78bfa)',
              }}
              badge={ruCount(rows.length, ['замена', 'замены', 'замен'])}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 10,
                  color: 'var(--text, #fff)',
                  lineHeight: 1.5,
                }}
              >
                {rows.slice(0, 12).map((r, ri) => (
                  <div key={ri}>• {r}</div>
                ))}
                {rows.length > 12 && <div style={{ opacity: 0.7 }}>… и ещё {rows.length - 12}</div>}
                <div style={{ marginTop: 4, opacity: 0.85 }}>
                  Причина — правило ротации: упражнение не повторяется раньше 4 недель и не более 3 раз за мезоцикл
                  (смена режима «Запрет» отключает ротацию).
                </div>
              </div>
            </CollapsibleCard>
          );
        })()}

        {/* Daily session cards — красивые раскрывающиеся карточки дней */}
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {wk.sessions.map((s, si) => {
            const dayColor = PHASE_COLORS[currentPhase];
            const daySets = s.exercises.reduce((ss, e) => ss + e.sets, 0);
            const dayCost = estimateBBSessionCost(s);
            const dayTimeEst = estimateSessionTimeWithSupersets(s);
            const dayMinutes = Math.max(5, Math.round((dayTimeEst.supersetSeconds || dayCost.timeSeconds) / 60));
            const isDayCollapsed = collapsedDays.has(si);
            const dayExCount = s.exercises.length;
            return (
              <div
                key={si}
                style={{
                  background: 'var(--surface-1, #12161d)',
                  borderRadius: 'var(--ath-radius, 14px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderLeft: `4px solid ${dayColor}`,
                  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
                  overflow: 'hidden',
                }}
              >
                {/* Заголовок дня (без вложенных кнопок) */}
                <div
                  style={{
                    width: '100%',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    padding: '14px 16px',
                    background: 'var(--surface-2, #181d26)',
                    gap: 12,
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDays((prev) => {
                        const next = new Set(prev);
                        if (next.has(si)) next.delete(si);
                        else next.add(si);
                        return next;
                      })
                    }
                    aria-expanded={!isDayCollapsed}
                    style={{
                      flex: '1 1 220px',
                      minWidth: 0,
                      minHeight: 44,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: 0,
                      background: 'transparent',
                      border: 'none',
                      textAlign: 'left',
                      cursor: 'pointer',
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
                          background: dayColor,
                          color: 'var(--bb-tint-000, #000)',
                          fontWeight: 900,
                          fontSize: 14,
                          flexShrink: 0,
                        }}
                      >
                        {si + 1}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 800,
                            color: 'var(--text, #fff)',
                            lineHeight: 1.2,
                            overflowWrap: 'break-word',
                          }}
                        >
                          День {si + 1} · {sessionTagLabel(s.sessionTag)}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text, #fff)',
                            opacity: 0.85,
                            marginTop: 2,
                            display: 'flex',
                            gap: 8,
                            rowGap: 4,
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            lineHeight: 1.35,
                          }}
                        >
                          <span
                            style={{
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: dayColor + '22',
                              color: dayColor,
                              border: `1px solid ${dayColor}35`,
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {PHASE_LABELS[currentPhase]}
                          </span>
                          <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>
                            {s.character} · {dayExCount} упр · {ruCount(daySets, RU_SETS)} · ⏱ ~{dayMinutes} мин · TUT{' '}
                            {Math.round(dayCost.tutSeconds)}с
                            {maxSessionMinutes > 0 && dayMinutes > maxSessionMinutes
                              ? ` (лимит ${maxSessionMinutes}м!)`
                              : ''}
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
                        color: 'var(--text, #fff)',
                        fontSize: 14,
                        flexShrink: 0,
                        transform: isDayCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s',
                      }}
                    >
                      ▼
                    </span>
                  </button>
                  <button
                    type="button"
                    data-bb={`start-day-${si}`}
                    onClick={() => {
                      try {
                        writePlanDaySelection(todayPlanDate(), si);
                      } catch {
                        /* ignore */
                      }
                      handleSendToExecution();
                    }}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--accent, #00e68a)',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      color: 'var(--accent, #00e68a)',
                      fontWeight: 800,
                      fontSize: 11,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ▶ Начать день {si + 1}
                  </button>
                  {onApplySupersetsToSession && (
                    <button
                      type="button"
                      data-bb="apply-supersets-btn"
                      onClick={() => onApplySupersetsToSession(wk.week, si)}
                      title="Связать антагонисты в суперсеты и сократить время сессии"
                      style={{
                        ...BTN_GHOST,
                        padding: '4px 8px',
                        fontSize: 10,
                        borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--accent, #00e68a)',
                        flexShrink: 0,
                        marginLeft: 'auto',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      ⚡ Уложить в время (суперсеты)
                    </button>
                  )}
                </div>
                {!isDayCollapsed && (
                  <div style={{ padding: '8px 10px', borderTop: `1px solid ${dayColor}15` }}>
                    {/* O-5 (итерация B): почему порядок такой — из движка, не из комментария */}
                    {(() => {
                      const tag = s.sessionTag || '';
                      const notes = explainSessionOrder(s.exercises, {
                        sessionTag: tag,
                        methodology: builtPlan.methodology as any,
                        leadMuscles: weakPoints,
                        interleave: shouldInterleave(tag, s.exercises),
                        axialAware: /Legs|Lower|Glute|FullBody/i.test(tag),
                      });
                      // §8: по-слотовое «почему это упражнение здесь», а не только правила дня.
                      const slots = explainSessionOrderPerExercise(s.exercises, {
                        sessionTag: tag,
                        methodology: builtPlan.methodology as any,
                        leadMuscles: weakPoints,
                        interleave: shouldInterleave(tag, s.exercises),
                        axialAware: /Legs|Lower|Glute|FullBody/i.test(tag),
                      });
                      if (!notes.length) return null;
                      return (
                        <details style={{ marginBottom: 8 }}>
                          <summary
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: 'var(--info, #38bdf8)',
                              cursor: 'pointer',
                              padding: '4px 6px',
                              borderRadius: 6,
                              background: 'var(--info-soft, rgba(56,189,248,0.14))',
                            }}
                          >
                            🧭 Почему упражнения идут именно в таком порядке
                          </summary>
                          <div
                            style={{
                              marginTop: 4,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 3,
                              fontSize: 10,
                              color: 'var(--text, #fff)',
                              lineHeight: 1.5,
                            }}
                          >
                            {notes.map((n, ni) => (
                              <div key={ni}>{n}</div>
                            ))}
                            {slots.length > 0 && (
                              <div
                                style={{
                                  marginTop: 4,
                                  paddingTop: 4,
                                  borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 2,
                                  color: 'var(--text-dim, rgba(255,255,255,0.82))',
                                }}
                              >
                                {slots.map((sl) => (
                                  <div key={sl.index}>
                                    <b>
                                      {sl.index + 1}. {sl.name}
                                    </b>{' '}
                                    — {sl.reason}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </details>
                      );
                    })()}

                    {/* Упражнения */}
                    <div style={{ padding: '4px 0' }}>
                      {s.exercises.map((e, ei) => {
                        // 26.09.2026 (аудит): НЕ применяем autoReg повторно в отображении —
                        // движок уже применил его к плану (applyPostPhaseProcessing). Прежний
                        // код умножал вес/сеты ВТОРОЙ раз (показывал меньше, чем в плане) и в
                        // faithful-режиме показывал несуществующую коррекцию.
                        const adjW = e.workSets?.[0]?.weight ?? 0;
                        const adjSets0 = e.sets;
                        // 26.09.2026 (аудит): ключ правки привязан к НЕДЕЛЕ (wk.week) — иначе
                        // правка одной недели применялась ко ВСЕМ неделям (см. applyEditsToPlan).
                        const editKey = `${wk.week}-${si}-${ei}`;
                        const exerciseKey = bbExerciseIdentity(e);
                        const storedEdit = exerciseEdits[editKey];
                        // Правка от другого упражнения (после replace/move) игнорируется.
                        const hasExplicitEdit = !!(
                          storedEdit &&
                          (!storedEdit.exerciseKey || storedEdit.exerciseKey === exerciseKey)
                        );
                        const edit = hasExplicitEdit
                          ? { ...storedEdit!, exerciseKey }
                          : { sets: adjSets0, reps: e.workSets?.[0]?.reps || 10, weight: adjW, exerciseKey };
                        const isEditing =
                          (editMode?.week == null || editMode.week === wk.week) &&
                          editMode?.dayIdx === si &&
                          editMode?.exIdx === ei;
                        const comment =
                          e.comment ||
                          exerciseComment(
                            e,
                            weakPoints,
                            '',
                            (currentPhase === 'resensitization' || currentPhase === 'metabolite'
                              ? 'accumulation'
                              : currentPhase) as any,
                          );
                        const roleColor =
                          e.role === 'primary' ? 'var(--accent, #00e68a)' : 'var(--accent-purple, #a855f7)';
                        const isCompound = isCompoundEx(e);
                        const _cat = EXERCISE_CATALOG.find((c) => c.name === (e.exerciseName || e.name));
                        const techniqueBase =
                          _cat?.technique ||
                          ((_cat as any)?.targetMuscle ? 'Акцент: ' + (_cat as any).targetMuscle : '');
                        const appliedTech = techniqueLabel(lastSetTechnique(e));
                        const technique = appliedTech
                          ? `💥 ${appliedTech} — финальный подход по технике. ` +
                            (techniqueBase ? '· ' + techniqueBase : '')
                          : techniqueBase;
                        const featureBadges = exerciseFeatureBadges(e, dupMode);
                        const hasNumericEdit =
                          hasExplicitEdit &&
                          (edit.sets !== adjSets0 ||
                            edit.reps !== (e.workSets?.[0]?.reps || 10) ||
                            edit.weight !== adjW);
                        const { lines: setLines, chain: setChain } = planSetsBreakdown(
                          e,
                          hasNumericEdit ? edit : undefined,
                        );
                        const charColor = e.character === 'тяж' ? 'var(--danger, #ef4444)' : 'var(--info, #60a5fa)';
                        const exCollapseKey = `${wk.week}-${si}-${ei}`;
                        const exCollapsed = collapsedExercises.has(exCollapseKey);
                        return (
                          <div
                            key={ei}
                            style={{
                              padding: '10px 12px',
                              marginBottom: 8,
                              background: 'var(--surface-2, #181d26)',
                              borderRadius: 10,
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            }}
                          >
                            {/* Красивая кнопка-заголовок упражнения — скрыть/раскрыть */}
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                marginBottom: exCollapsed ? 0 : 6,
                              }}
                            >
                              <button
                                onClick={() =>
                                  setCollapsedExercises((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(exCollapseKey)) next.delete(exCollapseKey);
                                    else next.add(exCollapseKey);
                                    return next;
                                  })
                                }
                                aria-expanded={!exCollapsed}
                                style={{
                                  flex: 1,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  background: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  padding: 0,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                  <span
                                    style={{
                                      minWidth: 22,
                                      height: 22,
                                      borderRadius: '50%',
                                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                      color: 'var(--accent, #00e68a)',
                                      fontSize: 12,
                                      fontWeight: 800,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {ei + 1}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 14,
                                      fontWeight: 800,
                                      color: 'var(--text, #fff)',
                                      lineHeight: 1.25,
                                      letterSpacing: '-0.2px',
                                      flex: 1,
                                    }}
                                  >
                                    {e.name}
                                  </span>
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
                                      color: 'var(--text, #fff)',
                                      fontSize: 11,
                                      flexShrink: 0,
                                      transform: exCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                                      transition: 'transform 0.2s',
                                    }}
                                  >
                                    ▼
                                  </span>
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: 5,
                                      background:
                                        (isCompound ? 'var(--accent, #00e68a)' : 'var(--warning, #f59e0b)') + '20',
                                      color: isCompound ? 'var(--accent, #00e68a)' : 'var(--warning, #f59e0b)',
                                      border:
                                        '0.5px solid ' +
                                        (isCompound ? 'var(--accent, #00e68a)' : 'var(--warning, #f59e0b)') +
                                        '30',
                                    }}
                                  >
                                    {isCompound ? 'База' : 'Изо'}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: 5,
                                      background: roleColor + '20',
                                      color: roleColor,
                                      border: '0.5px solid ' + roleColor + '30',
                                    }}
                                  >
                                    {e.role === 'primary' ? '🎯 Основное' : '📌 Добивка'}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: 5,
                                      background: charColor + '20',
                                      color: charColor,
                                      border: '0.5px solid ' + charColor + '30',
                                    }}
                                  >
                                    {e.character === 'тяж' ? '💪 Тяж' : e.character === 'памп' ? '🩸 Памп' : '🌿 Лёг'}
                                  </span>
                                  {e.supersetGroup != null && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'var(--surface-2, #181d26)',
                                        color: 'var(--bb-tint-c084fc, #c084fc)',
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      }}
                                    >
                                      🔗 {['A', 'B', 'C', 'D'][Number(e.supersetSlot) || 0] || 'A'}
                                      {e.supersetGroup}
                                    </span>
                                  )}
                                  {(e as any).warmupActivator && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                        color: 'var(--text-soft, #94a3b8)',
                                        border: '0.5px solid var(--surface-subtle, rgba(255,255,255,0.045))',
                                      }}
                                    >
                                      🔥 Разминка
                                    </span>
                                  )}
                                  {e.muscle === 'back' && backSubgroupLabel((e as any).backSubgroup) && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                        color: 'var(--bb-tint-2dd4bf, #2dd4bf)',
                                        border: '0.5px solid var(--accent-soft, rgba(0,230,138,0.14))',
                                      }}
                                    >
                                      {backSubgroupLabel((e as any).backSubgroup)}
                                    </span>
                                  )}
                                  {['biceps', 'triceps', 'forearms'].includes(e.muscle) &&
                                    armHeadLabel((e as any).movementPattern) && (
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'var(--surface-2, #181d26)',
                                          color: 'var(--bb-tint-e879f9, #e879f9)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}
                                      >
                                        {armHeadLabel((e as any).movementPattern)}
                                      </span>
                                    )}
                                  {isWeakMuscle(e.muscle, weakPoints) && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                                        color: 'var(--bb-tint-facc15, #facc15)',
                                        border: '0.5px solid var(--warn-soft, rgba(255,165,2,0.14))',
                                      }}
                                    >
                                      🔥 Отстающая
                                    </span>
                                  )}
                                  {featureBadges.map((fb, fbi) => (
                                    <span
                                      key={fbi}
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        background: fb.color + '20',
                                        color: fb.color,
                                        border: '0.5px solid ' + fb.color + '35',
                                      }}
                                    >
                                      {fb.icon} {fb.label}
                                    </span>
                                  ))}
                                </div>
                              </button>
                              <div style={{ display: 'flex', gap: 6, marginLeft: 8, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenExSwap
                                      ? onOpenExSwap(si, ei, e.muscle, e.name)
                                      : setSubTarget({ dayIdx: si, exIdx: ei, sessionIdx: si })
                                  }
                                  title="Заменить"
                                  aria-label="Заменить упражнение"
                                  style={{
                                    padding: '6px 10px',
                                    minHeight: 44,
                                    minWidth: 44,
                                    borderRadius: 8,
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                                    background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                    color: 'var(--accent, #00e68a)',
                                  }}
                                >
                                  🔄
                                </button>
                                <button
                                  type="button"
                                  aria-label={isEditing ? 'Завершить правку упражнения' : 'Править упражнение'}
                                  onClick={() => {
                                    const nextEditing = isEditing ? null : { week: wk.week, dayIdx: si, exIdx: ei };
                                    setEditMode(nextEditing);
                                    if (nextEditing && collapsedExercises.has(exCollapseKey)) {
                                      setCollapsedExercises((prev) => {
                                        const next = new Set(prev);
                                        next.delete(exCollapseKey);
                                        return next;
                                      });
                                    }
                                  }}
                                  title="Править"
                                  style={{
                                    padding: '6px 10px',
                                    minHeight: 44,
                                    minWidth: 44,
                                    borderRadius: 8,
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    background: 'var(--surface-2, #181d26)',
                                    color: 'var(--text, #fff)',
                                  }}
                                >
                                  {isEditing ? '✓' : '✎'}
                                </button>
                              </div>
                            </div>
                            {!exCollapsed && (
                              <>
                                {/* Редактирование (inline) */}
                                {isEditing &&
                                  (() => {
                                    const curRest =
                                      edit.restSeconds ?? (e as any).restSeconds ?? e.workSets?.[0]?.restSeconds ?? 90;
                                    const curTempo =
                                      edit.tempo !== undefined
                                        ? edit.tempo
                                        : (e as any).tempoSpec || e.workSets?.[0]?.tempo || '';
                                    const writeEdit = (patch: Partial<BBInlineEdit>) => {
                                      const next = { ...exerciseEdits, [editKey]: { ...edit, ...patch } };
                                      commitEdits ? commitEdits(next) : setExerciseEdits(next);
                                    };
                                    return (
                                      <div
                                        style={{
                                          display: 'flex',
                                          gap: 8,
                                          marginBottom: 8,
                                          alignItems: 'center',
                                          flexWrap: 'wrap',
                                          padding: '6px 10px',
                                          borderRadius: 10,
                                          background: 'var(--surface-2, #181d26)',
                                        }}
                                      >
                                        <div>
                                          <span style={SMALL}>Сеты</span>
                                          <InlineNumInput
                                            value={edit.sets}
                                            min={0}
                                            max={20}
                                            onCommit={(v) => writeEdit({ sets: v })}
                                            style={{ ...IN, width: 48, minHeight: 48 }}
                                          />
                                        </div>
                                        <div>
                                          <span style={SMALL}>Повт</span>
                                          <InlineNumInput
                                            value={edit.reps}
                                            min={1}
                                            max={30}
                                            onCommit={(v) => writeEdit({ reps: v })}
                                            style={{ ...IN, width: 48, minHeight: 48 }}
                                          />
                                        </div>
                                        <div>
                                          <span style={SMALL}>Вес</span>
                                          <InlineNumInput
                                            value={edit.weight}
                                            min={0}
                                            max={500}
                                            onCommit={(v) => writeEdit({ weight: v })}
                                            style={{ ...IN, width: 55, minHeight: 48 }}
                                          />
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                          <span style={SMALL}>Отдых</span>
                                          <button
                                            type="button"
                                            onClick={() => writeEdit({ restSeconds: Math.max(20, curRest - 15) })}
                                            style={{
                                              padding: '2px 6px',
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
                                            onCommit={(v) => writeEdit({ restSeconds: v })}
                                            style={{ ...IN, width: 50, minHeight: 48 }}
                                          />
                                          <button
                                            type="button"
                                            onClick={() => writeEdit({ restSeconds: Math.min(360, curRest + 15) })}
                                            style={{
                                              padding: '2px 6px',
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
                                        <div
                                          style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}
                                        >
                                          <span style={SMALL}>Темп</span>
                                          <InlineTempoInput
                                            value={curTempo}
                                            placeholder="3-1-1-0"
                                            onCommit={(v) => writeEdit({ tempo: v })}
                                            style={{ ...IN, width: 60, minHeight: 48 }}
                                          />
                                          {['2-0-1-0', '3-1-1-0', '3-0-1-2', '4-0-1-0'].map((tp) => (
                                            <button
                                              key={tp}
                                              type="button"
                                              onClick={() => writeEdit({ tempo: tp })}
                                              style={{
                                                padding: '2px 6px',
                                                borderRadius: 6,
                                                fontSize: 10,
                                                cursor: 'pointer',
                                                border:
                                                  curTempo === tp
                                                    ? '1px solid var(--accent-purple, #a855f7)'
                                                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                                background:
                                                  curTempo === tp
                                                    ? 'var(--surface-2, #181d26)'
                                                    : 'var(--surface-2, #181d26)',
                                                color: 'var(--text, #fff)',
                                              }}
                                            >
                                              {tp}
                                            </button>
                                          ))}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = propagateEditAcrossWeeks({
                                              weeks: builtPlan.weeks,
                                              sourceEdit: { ...edit, restSeconds: curRest, tempo: curTempo },
                                              exerciseIdentity: bbExerciseIdentity(e),
                                              siFallback: si,
                                              eiFallback: ei,
                                              existing: exerciseEdits,
                                            });
                                            commitEdits ? commitEdits(res.edits) : setExerciseEdits(res.edits);
                                          }}
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: 7,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                            border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                                            background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                            color: 'var(--info, #60a5fa)',
                                          }}
                                        >
                                          📌 На все недели
                                        </button>
                                      </div>
                                    );
                                  })()}

                                {/* Параметры: грид чипсов */}
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
                                    gap: 6,
                                  }}
                                >
                                  <Chip
                                    label="Подходы"
                                    value={edit.sets + '×' + edit.reps}
                                    color="var(--success, #22c55e)"
                                  />
                                  <Chip label="RIR" value={String(e.rir)} color="var(--warning, #f59e0b)" />
                                  <Chip
                                    label="Вес"
                                    value={edit.weight > 0 ? edit.weight + ' кг' : 'Свой вес'}
                                    color="var(--info, #60a5fa)"
                                  />
                                  {e.workSets?.[0]?.restSeconds && (
                                    <Chip
                                      label="Отдых"
                                      value={(e.workSets?.[0]?.restSeconds ?? 0) + 'с'}
                                      color="var(--text-soft, #94a3b8)"
                                    />
                                  )}
                                  <Chip
                                    label="Группа"
                                    value={muscleLabel(e.muscle)}
                                    color="var(--text-soft, #94a3b8)"
                                  />
                                </div>

                                {/* Разбивка по подходам (включая дроп-цепочки финального сета) */}
                                {(setLines.length > 0 || setChain) && (
                                  <div
                                    style={{
                                      marginTop: 6,
                                      padding: '7px 9px',
                                      borderRadius: 8,
                                      background: 'var(--surface-2, #181d26)',
                                      border: '0.5px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        color: 'var(--text, #fff)',
                                        marginBottom: 4,
                                      }}
                                    >
                                      📋 Подходы
                                    </div>
                                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                                      {setLines.map((ln, li) => (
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
                                      {setChain && (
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
                                          💥 {setChain.label}: {setChain.parts.join(' → ')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* D-1 (итерация C): правило прогрессии — что делать на следующей неделе */}
                                {e.progressionRule && (
                                  <div
                                    style={{
                                      marginTop: 6,
                                      padding: '6px 9px',
                                      borderRadius: 8,
                                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                      border: '0.5px solid var(--accent-soft, rgba(0,230,138,0.14))',
                                      fontSize: 10,
                                      color: 'var(--text, #fff)',
                                      lineHeight: 1.45,
                                    }}
                                  >
                                    <b style={{ color: 'var(--success, #22c55e)' }}>📈 Как прогрессировать:</b>{' '}
                                    {e.progressionRule}
                                  </div>
                                )}

                                {/* Единый компактный drawer деталей (вместо 6 отдельных <details> подряд) */}
                                <details style={{ marginTop: 6 }}>
                                  <summary
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      color: 'var(--accent, #00e68a)',
                                      cursor: 'pointer',
                                      padding: '6px 10px',
                                      borderRadius: 8,
                                      background: 'var(--surface-subtle, rgba(0,230,138,0.05))',
                                      border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                                      minHeight: 36,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                    }}
                                  >
                                    <span>📖 Детали: инструкция · биомеханика · разминка · почему</span>
                                    {e.workSets?.[0]?.tempo && (
                                      <span
                                        style={{
                                          fontSize: 10,
                                          color: 'var(--accent-purple, #a855f7)',
                                          fontWeight: 700,
                                        }}
                                      >
                                        ⏱ {e.workSets?.[0]?.tempo}
                                      </span>
                                    )}
                                  </summary>
                                  <div
                                    style={{
                                      marginTop: 6,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 6,
                                      padding: '8px 10px',
                                      borderRadius: 8,
                                      background: 'var(--surface-subtle, rgba(255,255,255,0.025))',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      fontSize: 10,
                                      color: 'var(--text, #fff)',
                                      lineHeight: 1.5,
                                    }}
                                  >
                                    <ExerciseMedia exerciseName={e.name} muscle={e.muscle} size={64} />
                                    <div>
                                      <div
                                        style={{ fontWeight: 700, color: 'var(--accent, #00e68a)', marginBottom: 3 }}
                                      >
                                        📖 Инструкция
                                      </div>
                                      {String(comment)
                                        .split(' · ')
                                        .map((part: string, idx: number) => (
                                          <div
                                            key={idx}
                                            style={{
                                              display: 'flex',
                                              gap: 6,
                                              marginBottom: 2,
                                              alignItems: 'flex-start',
                                            }}
                                          >
                                            <span
                                              style={{
                                                color: 'var(--accent, #00e68a)',
                                                fontWeight: 800,
                                                flexShrink: 0,
                                              }}
                                            >
                                              {idx + 1}.
                                            </span>
                                            <span style={{ flex: 1 }}>{part}</span>
                                          </div>
                                        ))}
                                    </div>
                                    {(() => {
                                      const prof =
                                        e.executionProfile ||
                                        buildExerciseInstructions({
                                          exerciseName: e.name,
                                          muscle: e.muscle,
                                          role: e.role,
                                          trainingFocus: bbTrainingFocus,
                                          level: bbLevel,
                                          tempo: e.workSets?.[0]?.tempo,
                                          restSeconds: e.workSets?.[0]?.restSeconds,
                                        });
                                      const tech =
                                        technique || (e as any).technique || (e.executionProfile as any)?.technique;
                                      const cues = prof?.cues?.length ? prof.cues : tech ? [tech] : [];
                                      return (
                                        <>
                                          <div
                                            style={{
                                              paddingTop: 6,
                                              borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                            }}
                                          >
                                            <div
                                              style={{
                                                fontWeight: 700,
                                                color: 'var(--info, #60a5fa)',
                                                marginBottom: 3,
                                              }}
                                            >
                                              🧬 Биомеханика и техника — {prof.pattern}
                                            </div>
                                            {prof.mmc && (
                                              <div>
                                                <b>Связь мышца-мозг:</b> {prof.mmc}
                                              </div>
                                            )}
                                            {prof.stretch && (
                                              <div>
                                                <b>Растяжение:</b> {prof.stretch}
                                              </div>
                                            )}
                                            {prof.peak && (
                                              <div>
                                                <b>Пиковое сокращение:</b> {prof.peak}
                                              </div>
                                            )}
                                            {cues.length > 0 && (
                                              <div>
                                                <b>Ключи:</b> {cues.join('; ')}
                                              </div>
                                            )}
                                            {prof.mistakes.length > 0 && (
                                              <div>
                                                <b>Ошибки:</b> {prof.mistakes.join('; ')}
                                              </div>
                                            )}
                                            <div style={{ marginTop: 3, fontSize: 10, opacity: 0.8 }}>
                                              Источник:{' '}
                                              {prof.source === 'exercise-lab'
                                                ? 'лаборатория'
                                                : prof.source === 'catalog'
                                                  ? 'каталог'
                                                  : 'базовый шаблон'}{' '}
                                              · Темп {e.workSets?.[0]?.tempo || prof.tempo}
                                              {e.workSets?.[0]?.tempo && tempoExplain(e.workSets?.[0]?.tempo || '')
                                                ? ` (${tempoExplain(e.workSets?.[0]?.tempo || '')})`
                                                : ''}
                                            </div>
                                          </div>
                                        </>
                                      );
                                    })()}
                                    {(() => {
                                      const warmups =
                                        e.warmupSets && e.warmupSets.length > 0
                                          ? e.warmupSets
                                          : e.role === 'primary' && e.character === 'тяж' && edit.weight > 0
                                            ? buildWarmup(edit.weight, true)
                                            : [];
                                      if (!warmups.length) return null;
                                      return (
                                        <div
                                          style={{
                                            paddingTop: 6,
                                            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                          }}
                                        >
                                          <div
                                            style={{ fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 3 }}
                                          >
                                            🔥 Разминка ({ruCount(warmups.length, RU_APPROACHES)})
                                          </div>
                                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                            {warmups.map((w, wi) => (
                                              <span
                                                key={wi}
                                                style={{
                                                  fontSize: 10,
                                                  padding: '2px 6px',
                                                  borderRadius: 4,
                                                  background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                                }}
                                              >
                                                {w.reps}×{w.load} кг
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                    {e.rationale &&
                                      (() => {
                                        const targetNote = exerciseTargetNote(e as any);
                                        const cleanRationale = String(e.rationale || '')
                                          .replace(/Опытный уровень:\s*/g, '')
                                          .replace(/Малые группы:\s*/g, '')
                                          .trim();
                                        return (
                                          <div
                                            style={{
                                              paddingTop: 6,
                                              borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                            }}
                                          >
                                            <div
                                              style={{
                                                fontWeight: 700,
                                                color: 'var(--info, #60a5fa)',
                                                marginBottom: 2,
                                              }}
                                            >
                                              🧠 Почему именно это упражнение?
                                            </div>
                                            <div>
                                              <b>Логика подбора:</b> {cleanRationale || e.rationale}
                                            </div>
                                            {targetNote && (
                                              <div
                                                style={{
                                                  marginTop: 4,
                                                  padding: '4px 6px',
                                                  background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                                  borderRadius: 6,
                                                }}
                                              >
                                                {targetNote}
                                              </div>
                                            )}
                                            <div style={{ marginTop: 4, fontSize: 10, opacity: 0.85 }}>
                                              Роль:{' '}
                                              {e.role === 'primary'
                                                ? 'основное движение дня — даёт 60-70% стимула'
                                                : 'добивка/изоляция — добивает объём и формирует детали'}{' '}
                                              · Характер:{' '}
                                              {e.character === 'тяж'
                                                ? 'тяж (6-10 повт, RIR 1-2)'
                                                : e.character === 'памп'
                                                  ? 'памп (12-20, RIR 3)'
                                                  : 'лёгкий'}{' '}
                                              · Паттерн:{' '}
                                              {SUMMARY_PATTERN_RU[(e as any).movementPattern || ''] ||
                                                (e as any).movementPattern ||
                                                'силовой'}
                                            </div>
                                          </div>
                                        );
                                      })()}
                                  </div>
                                </details>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {/* Feeder sets — перенесено наверх, см. блок в начале плана */}

        {/* Summary */}
        <div style={{ display: 'flex', gap: 12, marginTop: 10 }}>
          <button
            type="button"
            style={{ ...BTN, flex: 1, minHeight: 44 }}
            onClick={() => {
              const fresh = collectPlanExercises(builtPlan);
              // Не сбрасываем уже введённые пользователем веса при возврате в шаг 5.
              setWeightEntries((prev) => {
                if (!prev.length) return fresh;
                const byName = new Map(prev.map((p) => [p.name, p]));
                return fresh.map((f) => {
                  const old = byName.get(f.name);
                  return old ? { ...f, actualWeight: old.actualWeight } : f;
                });
              });
              setWeightsApplied(0);
              setStep('weights');
            }}
          >
            Далее: реальные веса →
          </button>
          <button type="button" style={{ ...BTN_GHOST, minHeight: 44 }} onClick={() => setBbWeekSel(1)}>
            На первую нед
          </button>
        </div>
        {actionRow}
      </div>
    );
  },
);
