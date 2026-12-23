/**
 * bb-contest-prep-sections.tsx — под-секции шага «🏁 Contest Prep» ББ-авто, вынесенные из
 * god-component `BbAutoConstructor.tsx` (§4.3 остаток-2: `renderContestPrep` разрезан 4
 * под-секциями, перенос 1-в-1 — логика/тексты/стили не менялись; условная обёртка
 * `{prepPlan && (...)}`, гейт `contestWizard===5` и низ шага остались в конструкторе).
 *
 * Общий контекст — `BbContestPrepCtx` (плоский снимок всех внешних привязок шага, чтобы не
 * тянуть 80+ props; решение §4.3 «через контекст-объект»). Значения читаются как `any` —
 * форма состояния god-component не типизируется снаружи (осознанный trade-off мех. переноса).
 */
import React from 'react';
import {
  buildTrainingTaper,
  isoToday,
  isoDiffDays,
  CATEGORY_PROFILES,
  CONTEST_CATEGORY_LABELS,
  CONTEST_SPECIALIZATION_LABELS,
  nutritionTargetsForPrepDate,
  prepPhaseForDate,
  PREP_PHASE_LABELS,
  PREP_PHASE_COLORS,
  buildShowTimeline,
  configFromPlan,
  isShortCycle,
  resolvePeakStrategy,
  recommendCarbStrategyFromTrial,
  liveAdjustForPeakDay,
  buildShowChecklist,
  toggleShowChecklistItem,
  buildPostShowPlan,
  prepTrainingCompliance,
  manipulationLockNote,
  trialCarbDoseGPerKg,
  TAPER_VS_DELOAD_NOTE,
  lastHardDayForMuscle,
  prepDietBreaks,
  prepRefeedDates,
  addPeakPriming,
  activePostShowCurve,
  buildPeakWeek,
  recarbLoadFromVisual,
  coordinateLastHeavyDay,
  type BBContestCategory,
  type ContestSpecialization,
  type PrepPhaseKey,
  type WaterStrategy,
  type SodiumStrategy,
  type CarbLoadStrategy,
} from '../../../engines/bb/bb-contest-prep.engine';
import {
  getPostShowLog,
  savePostShowEntry,
  removePostShowEntry,
  postShowRecoveryMarkers,
  postShowComedownNotes,
} from '../../../engines/bb/bb-prep-post-show-log.engine';
import { prepStepsTrend } from '../../../engines/bb/bb-prep-weekly-log';
import { PREP_LAB_PANEL, PREP_PROCEDURES, PREP_HYDRATION_GUIDELINES } from '../../../engines/bb/bb-prep-process.engine';
import { calcRedsCAT2 } from '../../../engines/metabolic-hub.engine';
import { computeEA } from '../NutritionScreen_parts/IndividualPlan/planner-ea.engine';
import type { PeakingProtocol } from '../../../engines/peaking-protocols.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { CollapsibleCard, BbRowSwitch, BbToggleChip, InlineNumInput, type Step } from './bb-auto-constructor-shared';
import { CARD, SMALL, BTN, BTN_GHOST, H, IN } from './training-ui';
import {
  PeakWeekMonitorCard,
  ShowDayEmergencyCard,
  PrepLabsCard,
  ShowSeriesCard,
  ShowCoachCard,
} from '../../components/contest-prep/PeakWeekProCard';
import {
  buildTaperModifiers,
  taperCurveSVG,
  compareTaperStrategies,
} from '../../../engines/bb/bb-taper-adaptive.engine';
import { postShowRecoveryProgress } from '../../../engines/bb/bb-peak-pro.engine';
import { getWeightLog } from '../../../engines/profile-store';
import { ruCount, RU_DAYS, RU_SESSIONS_IN, RU_WEEKS } from '../../../engines/ru-plural';
import { BbPrepVisualCheckinCard } from './BbPrepVisualCheckinCard';

export interface BbContestPrepCtx {
  [key: string]: any;
}

const ContraExtraInput: React.FC<{
  value: string[];
  placeholder: string;
  onCommit: (next: string[]) => void;
  style?: React.CSSProperties;
}> = ({ value, placeholder, onCommit, style }) => {
  const joined = (value || []).join(', ');
  const [draft, setDraft] = React.useState(joined);
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setDraft(joined);
  }, [joined, focused]);
  const commit = () => {
    const parsed = draft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setDraft(parsed.join(', '));
    onCommit(parsed);
  };
  return (
    <input
      value={focused ? draft : joined}
      onFocus={() => {
        setFocused(true);
        setDraft(joined);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(joined);
          setFocused(false);
        }
      }}
      placeholder={placeholder}
      style={{ minHeight: 48, ...style }}
    />
  );
};

/** A — шапка шага + пилюли визарда + подсказка + карточка «📅 Параметры подготовки» (шаги 1–3). */
export const BbContestPrepParams: React.FC<{ ctx: BbContestPrepCtx }> = ({ ctx }) => {
  const {
    adaptiveTaper,
    assembleContestPrep,
    buildContestPrepConfig,
    builtPlan,
    setBuiltPlan,
    flash,
    contestWizard,
    expYearsForPrep,
    handleApplyAdaptiveTaper,
    handleExtendPrep,
    handleShiftPrepShowDate,
    lastTest,
    peakSpec,
    peakWeekCategory,
    peds,
    prepApplied,
    prepBusy,
    prepCarbMode,
    prepCompetitions,
    prepConfirmedManip,
    prepContra,
    prepContraExtra,
    prepCreatineStop,
    prepExperience,
    prepGlycogenLevel,
    prepMainCompetitionId,
    prepPlan,
    prepPreferLowFiber,
    prepShowDate,
    prepSodiumMode,
    prepTaperWeeks,
    prepTrainingProtocol,
    prepVolumeMode,
    prepWaterMode,
    prepWeeks,
    setPrepWeeks,
    readiness,
    setContestWizard,
    setPeakSpec,
    setPeakWeekCategory,
    setPrepCarbMode,
    setPrepCompetitions,
    setPrepConfirmedManip,
    setPrepContraExtra,
    setPrepCreatineStop,
    setPrepExperience,
    setPrepGlycogenLevel,
    setPrepMainCompetitionId,
    setPrepPreferLowFiber,
    setPrepSodiumMode,
    setPrepTaperWeeks,
    setPrepTrainingProtocol,
    setPrepVolumeMode,
    setPrepWaterMode,
    setStep,
    spillRisk,
  } = ctx;
  return (
    <>
      {/* <<Params>> */}
      <div style={H}>🏁 Contest Prep — подготовка к соревнованию</div>
      <div style={SMALL}>
        Опциональный цикл: <b>подготовка → taper → peak week → show day</b>. План тренировок строится как обычный; этот
        шаг накладывает фазы поверх него (копию) и генерирует дневные цели питания. Можно пропустить — план останется
        обычным.
      </div>
      {/* PRO Wizard 5 шагов */}
      <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const labels = ['1 Атлет', '2 Кондиция', '3 Стратегии', '4 Trial', '5 Preview'] as const;
          const active = contestWizard === n;
          return (
            <button type="button"
              key={n}
              onClick={() => setContestWizard(n as any)}
              style={{
                flex: 1,
                minWidth: 70,
                minHeight: 44,
                padding: '6px 8px',
                borderRadius: 8,
                fontSize: 10,
                fontWeight: active ? 800 : 600,
                background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                border: active ? '1px solid var(--accent-pink, #ec4899)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: active ? 'var(--accent-pink, #ec4899)' : 'var(--text, #fff)',
                cursor: 'pointer',
              }}
            >
              {labels[n - 1]}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4, textAlign: 'center' }}>
        {contestWizard === 1 && 'Шаг 1: атлет, дата, категория, специализация'}
        {contestWizard === 2 && 'Шаг 2: кондиция BF gap, spillRisk, готовность'}
        {contestWizard === 3 && 'Шаг 3: стратегии вода/натрий/карбы (gate: BF>14% + light → не front/high)'}
        {contestWizard === 4 && 'Шаг 4: репетиция trial peak за 21-28д (фото/вес) → рекомендация'}
        {contestWizard === 5 && 'Шаг 5: предпросмотр кривой разгрузки, пиковой недели, предупреждений и экспорт'}
      </div>

      {/* M-08: безопасность и честная доказательность пик-недели (Helms 2014). */}
      <div
        data-bb="prep-safety-card"
        role="note"
        style={{
          marginTop: 10,
          padding: '9px 11px',
          borderRadius: 10,
          background: 'var(--surface-subtle, rgba(239,68,68,0.07))',
          border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
          color: 'var(--text, #fff)',
          fontSize: 11,
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontWeight: 800, marginBottom: 3 }}>⚠️ Безопасность и доказательность подготовки</div>
        <div>
          • Дегидратация, электролитные манипуляции и диуретики в финальные дни могут быть опасны и не улучшить внешний
          вид (Helms 2014, PMID 24864135).
        </div>
        <div>• Карб-лоадинг в конце подготовки теоретичен и малоизучен (Helms 2014) — не гарантия «сухости».</div>
        <div>• «Пик-неделя»: прямых доказательств превосходства нет — нет данных, всё индивидуально.</div>
        <div>
          • В эстетических видах спорта повышен риск расстройств пищевого поведения — при признаках обратитесь к
          специалисту (Helms 2014).
        </div>
        <div>• Это не медицинское назначение; при проблемах со здоровьем — к врачу.</div>
      </div>

      {/* Параметры */}
      <div style={{ ...CARD, marginTop: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-pink, #ec4899)', marginBottom: 8 }}>
          📅 Параметры подготовки
        </div>
        <div
          style={{
            display: contestWizard === 1 ? 'grid' : 'none',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <div>
            <div style={{ ...SMALL, marginBottom: 4 }}>📆 Дата шоу</div>
            <input
              type="date"
              value={prepShowDate}
              onChange={(e) => handleShiftPrepShowDate(e.target.value)}
              style={{ ...IN, width: '100%', minHeight: 48 }}
            />
          </div>
          <div>
            <PopupSelect
              label="🎭 Категория"
              value={peakWeekCategory}
              onChange={(v) => setPeakWeekCategory(v as BBContestCategory)}
              options={(Object.keys(CATEGORY_PROFILES) as BBContestCategory[]).map((c) => ({
                id: c,
                label: CONTEST_CATEGORY_LABELS[c],
              }))}
            />
          </div>
          <div>
            <PopupSelect
              label="⭐ Специализация"
              value={peakSpec}
              onChange={(v) => setPeakSpec(v as ContestSpecialization)}
              options={(Object.keys(CONTEST_SPECIALIZATION_LABELS) as ContestSpecialization[]).map((s) => ({
                id: s,
                label: CONTEST_SPECIALIZATION_LABELS[s],
              }))}
            />
          </div>
          <div>
            <div style={{ ...SMALL, marginBottom: 4 }}>Противопоказания (из профиля + ручные)</div>
            <ContraExtraInput
              value={prepContraExtra}
              onCommit={setPrepContraExtra}
              placeholder={prepContra.length ? prepContra.join(', ') : 'почки, сердце, гипертония, диабет…'}
              style={{ ...IN, width: '100%', minHeight: 48 }}
            />
          </div>
        </div>
        {/* Step 2 Кондиция — readiness + spillRisk (wizard) */}
        <div
          style={{
            display: contestWizard === 2 ? 'block' : 'none',
            marginBottom: 8,
            padding: 8,
            borderRadius: 8,
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
          }}
        >
          <div style={{ ...SMALL, color: 'var(--info, #60a5fa)', fontWeight: 700, marginBottom: 4 }}>
            📊 Кондиция (% жира, риск залития)
          </div>
          <div
            style={{
              fontSize: 11,
              color:
                readiness.verdict === 'behind'
                  ? 'var(--danger, #f87171)'
                  : readiness.verdict === 'ahead'
                    ? 'var(--success, #4ade80)'
                    : 'var(--text, #fff)',
            }}
          >
            {readiness.note} {readiness.gap != null ? `(запас ${readiness.gap}%)` : ''}
          </div>
          <div
            style={{
              fontSize: 11,
              marginTop: 4,
              color:
                spillRisk.level === 'high'
                  ? 'var(--danger, #ef4444)'
                  : spillRisk.level === 'medium'
                    ? 'var(--warning, #f59e0b)'
                    : 'var(--success, #4ade80)',
            }}
          >
            Риск залития (
            {({ high: 'высокий', medium: 'умеренный', low: 'низкий' } as Record<string, string>)[spillRisk.level] ||
              spillRisk.level}
            ): {spillRisk.note}
          </div>
          {spillRisk.level === 'high' && (
            <div style={{ fontSize: 10, color: 'var(--danger, #ef4444)', marginTop: 4 }}>
              ⛔ Высокий риск: смените загрузку на умеренную/линейную, воду — на ровную
            </div>
          )}
          {isShortCycle(prepWeeks + prepTaperWeeks + 1) && (
            <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginTop: 4 }}>
              ⚠ Короткий цикл (4–6 нед): линейная/умеренная загрузка без финального каскада
            </div>
          )}
        </div>
        {/* P0-1/P0-3: адаптивный тапер — опыт (длина/объём/интенсивность) + гликоген */}
        <div
          style={{
            marginTop: 8,
            padding: 8,
            borderRadius: 8,
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
          }}
        >
          <div style={{ ...SMALL, color: 'var(--success, #4ade80)', fontWeight: 700, marginBottom: 4 }}>
            🧬 Адаптивный тапер
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10, color: 'var(--text, #fff)' }}>Опыт (лет):</span>
              <button type="button" style={BTN_GHOST} onClick={() => setPrepExperience(Math.max(0, (prepExperience ?? 0) - 1))}>
                −
              </button>
              <b style={{ fontSize: 13, color: 'var(--text, #fff)', minWidth: 18, textAlign: 'center' }}>
                {prepExperience ?? 0}
              </b>
              <button type="button" style={BTN_GHOST} onClick={() => setPrepExperience(Math.min(10, (prepExperience ?? 0) + 1))}>
                +
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10, color: 'var(--text, #fff)' }}>Гликоген (1-10):</span>
              <button type="button" style={BTN_GHOST} onClick={() => setPrepGlycogenLevel(Math.max(1, (prepGlycogenLevel ?? 5) - 1))}>
                −
              </button>
              <b style={{ fontSize: 13, color: 'var(--text, #fff)', minWidth: 18, textAlign: 'center' }}>
                {prepGlycogenLevel ?? 5}
              </b>
              <button type="button"
                style={BTN_GHOST}
                onClick={() => setPrepGlycogenLevel(Math.min(10, (prepGlycogenLevel ?? 5) + 1))}
              >
                +
              </button>
            </div>
          </div>
          {(() => {
            const mods = buildTaperModifiers({
              cfg: buildContestPrepConfig(),
              experience: prepExperience != null ? { yearsTraining: prepExperience } : undefined,
            });
            const parts: string[] = [];
            if (mods.taperLength != null) parts.push(`длина ${mods.taperLength} нед`);
            if (mods.volumeMult != null) parts.push(`объём ×${Math.round(mods.volumeMult * 100) / 100}`);
            if (mods.intensityMult != null)
              parts.push(`интенсивность ×${Math.round(mods.intensityMult * 1000) / 1000}`);
            return (
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
                {parts.length ? `Тапер: ${parts.join(' · ')}` : 'Тапер: базовая кривая'}
                {prepGlycogenLevel !== 5
                  ? ` · гликоген ${prepGlycogenLevel} → ${prepGlycogenLevel <= 3 ? '+15%' : prepGlycogenLevel >= 8 ? '−10%' : 'без изменений'} карб-бюджета`
                  : ''}
              </div>
            );
          })()}
        </div>
        {/* Соревнования — единый словарь A/B/C — wizard 3 */}
        <div
          style={{
            display: contestWizard === 3 ? 'block' : 'none',
            marginBottom: 8,
            padding: 8,
            borderRadius: 8,
            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
            border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
          }}
        >
          <div style={{ ...SMALL, marginBottom: 4, color: 'var(--danger, #f87171)', fontWeight: 700 }}>
            🏁 Соревнования (необязательно)
          </div>
          {prepCompetitions && prepCompetitions.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
              {prepCompetitions.map((c: any) => (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    alignItems: 'center',
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'var(--surface-2, #181d26)',
                    border:
                      c.id === prepMainCompetitionId
                        ? '1px solid var(--warn-soft, rgba(255,165,2,0.14))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <button type="button"
                    onClick={() => setPrepMainCompetitionId(c.id === prepMainCompetitionId ? undefined : c.id)}
                    style={{
                      fontSize: 12,
                      padding: '4px 8px',
                      minHeight: 44,
                      minWidth: 44,
                      borderRadius: 6,
                      background: c.id === prepMainCompetitionId ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'transparent',
                      color: c.id === prepMainCompetitionId ? 'var(--warning, #fbbf24)' : 'var(--border-strong, rgba(255,255,255,0.16))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      cursor: 'pointer',
                    }}
                  >
                    {c.id === prepMainCompetitionId ? '★' : '☆'}
                  </button>
                  <input
                    value={c.name}
                    onChange={(e) =>
                      setPrepCompetitions((prev: any) =>
                        (prev || []).map((x: any) => (x.id === c.id ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    style={{
                      flex: '1 1 130px',
                      minWidth: 110,
                      minHeight: 48,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      padding: '8px 10px',
                      fontSize: 16,
                    }}
                  />
                  <PopupSelect
                    label="Приоритет"
                    value={c.priority || 'B'}
                    onChange={(v) =>
                      setPrepCompetitions((prev: any) =>
                        (prev || []).map((x: any) => (x.id === c.id ? { ...x, priority: v as any } : x)),
                      )
                    }
                    options={[
                      { id: 'A', label: 'A главный' },
                      { id: 'B', label: 'B контроль' },
                      { id: 'C', label: 'C тренир.' },
                    ]}
                  />
                  <input
                    type="date"
                    value={c.date || ''}
                    onChange={(e) =>
                      setPrepCompetitions((prev: any) =>
                        (prev || []).map((x: any) => (x.id === c.id ? { ...x, date: e.target.value || undefined } : x)),
                      )
                    }
                    style={{
                      minHeight: 48,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--warning, #ffa502)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      padding: '8px 10px',
                      fontSize: 13,
                    }}
                  />
                  <button type="button"
                    onClick={() => {
                      setPrepCompetitions((prev: any) => (prev || []).filter((x: any) => x.id !== c.id));
                      if (c.id === prepMainCompetitionId) setPrepMainCompetitionId(undefined);
                    }}
                    style={{
                      color: 'var(--danger, #f87171)',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 13,
                      minHeight: 44,
                      minWidth: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))', marginBottom: 6 }}>
              Одно шоу — дата выше. Добавьте старты для мульти-пика A/B/C.
            </div>
          )}
          <button type="button"
            onClick={() =>
              setPrepCompetitions((prev: any) => [
                ...(prev || []),
                { id: `comp_${Date.now().toString(36)}`, name: `Старт ${(prev || []).length + 1}`, priority: 'B' },
              ])
            }
            style={{
              fontSize: 10,
              padding: '4px 8px',
              borderRadius: 6,
              background: 'var(--danger-soft, rgba(255,71,87,0.14))',
              color: 'var(--danger, #f87171)',
              border: '1px dashed var(--danger-soft, rgba(255,71,87,0.14))',
              cursor: 'pointer',
            }}
          >
            ＋ Добавить соревнование
          </button>
        </div>
        {/* PRO-4: серия шоу — окна taper/пик по всем стартам + overreach (planTwoShowSequence) */}
        <div style={{ display: contestWizard === 3 ? 'block' : 'none', marginBottom: 8 }}>
          <ShowSeriesCard
            shows={(prepCompetitions || []).map((c: any) => ({
              id: c.id,
              name: c.name,
              date: c.date,
              priority: c.priority,
            }))}
            builtPlan={builtPlan}
            onPlanChange={(p: any) => setBuiltPlan(p)}
            flash={flash}
          />
        </div>
        <div style={{ display: contestWizard === 3 ? 'block' : 'none' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ ...SMALL }}>Недели подготовки:</span>
            <button type="button"
              style={BTN_GHOST}
              onClick={() =>
                prepPlan ? handleExtendPrep(-1) : setPrepWeeks((w: number) => Math.max(1, (w || 12) - 1))
              }
            >
              −
            </button>
            <b style={{ fontSize: 15, color: 'var(--text, #fff)', minWidth: 28, textAlign: 'center' }}>
              {prepPlan ? prepPlan.preparation.weeks : prepWeeks}
            </b>
            <button type="button"
              style={BTN_GHOST}
              onClick={() =>
                prepPlan ? handleExtendPrep(1) : setPrepWeeks((w: number) => Math.min(52, (w || 12) + 1))
              }
            >
              +
            </button>
            <span style={{ ...SMALL, marginLeft: 10 }}>Недели taper (1-4):</span>
            <button type="button" style={BTN_GHOST} onClick={() => setPrepTaperWeeks((w: any) => Math.max(1, w - 1))}>
              −
            </button>
            <b style={{ fontSize: 15, color: 'var(--text, #fff)', minWidth: 24, textAlign: 'center' }}>
              {prepTaperWeeks}
            </b>
            <button type="button" style={BTN_GHOST} onClick={() => setPrepTaperWeeks((w: any) => Math.min(4, w + 1))}>
              +
            </button>
          </div>
          {/* 🤖 Адаптивный тапер (Э2): sRPE/ACWR/усталость → рекомендация недель */}
          {adaptiveTaper && (
            <div
              style={{
                marginBottom: 8,
                padding: 10,
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--bb-tint-c084fc, #c084fc)', marginBottom: 4 }}>
                🤖 Адаптивный тапер{' '}
                <span style={{ fontWeight: 400, color: 'var(--text, #fff)' }}>
                  · sRPE {adaptiveTaper.srpeN} сесс.
                  {adaptiveTaper.acwrRatio != null ? ` · ACWR ${adaptiveTaper.acwrRatio.toFixed(2)}` : ''}
                  {adaptiveTaper.srpeN >= 3
                    ? ` · mean ${adaptiveTaper.srpeStat.mean}/monotony ${adaptiveTaper.srpeStat.monotony}`
                    : ''}
                </span>
              </div>
              {adaptiveTaper.srpeN < 3 && adaptiveTaper.acwrRatio == null && (
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 4 }}>
                  Нет данных дневника (нужны sRPE-сессии) — рекомендация по базовым неделям. Пик-неделя не двигается.
                </div>
              )}
              {adaptiveTaper.rec.reasons.length > 0 ? (
                adaptiveTaper.rec.reasons.map((r: any, i: any) => (
                  <div key={i} style={{ fontSize: 10, color: 'var(--text, #fff)' }}>
                    • {r}
                  </div>
                ))
              ) : (
                <div style={{ fontSize: 10, color: 'var(--text, #fff)' }}>
                  По дневнику перегрузки нет — держите {prepTaperWeeks} нед.
                </div>
              )}
              {lastTest?.verdict === 'tested_ok' && adaptiveTaper.rec.weeksOut > 1 && (
                <div style={{ fontSize: 10, color: 'var(--success, #4ade80)' }}>
                  🧪 Trial peak пройден успешно — допустимо сократить тапер до 1 нед вручную.
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button type="button" style={BTN_GHOST} onClick={handleApplyAdaptiveTaper}>
                  Применить: {adaptiveTaper.rec.weeksOut} нед{adaptiveTaper.rec.volumeMult < 1 ? ' · ×0.85' : ''}
                </button>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
                Пик-неделя и дата шоу не двигаются. После применения — «Собрать и применить».
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <div>
              <div style={{ ...SMALL, marginBottom: 4 }}>💧 Вода</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['stable', 'tapered', 'high'] as WaterStrategy[]).map((m) => (
                  <button type="button"
                    key={m}
                    onClick={() => setPrepWaterMode(m)}
                    style={{
                      ...BTN_GHOST,
                      background: prepWaterMode === m ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'transparent',
                      borderColor: prepWaterMode === m ? 'var(--bb-tint-3b82f6, #3b82f6)' : undefined,
                      color: prepWaterMode === m ? 'var(--info, #60a5fa)' : undefined,
                    }}
                  >
                    {m === 'stable'
                      ? 'Stable — рекомендовано'
                      : m === 'tapered'
                        ? 'Tapered — умеренно'
                        : 'High load+cut'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ ...SMALL, marginBottom: 4 }}>🧂 Натрий</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['stable', 'tapered'] as SodiumStrategy[]).map((m) => (
                  <button type="button"
                    key={m}
                    onClick={() => setPrepSodiumMode(m)}
                    style={{
                      ...BTN_GHOST,
                      background: prepSodiumMode === m ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'transparent',
                      borderColor: prepSodiumMode === m ? 'var(--warning, #f59e0b)' : undefined,
                      color: prepSodiumMode === m ? 'var(--warning, #fbbf24)' : undefined,
                    }}
                  >
                    {m === 'stable' ? 'Stable — не трогаем' : 'Tapered −30% за 48ч'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ ...SMALL, marginBottom: 4 }}>🍚 Карб-загрузка</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['back', 'moderate', 'front', 'undulating', 'linear', 'direct'] as CarbLoadStrategy[]).map((m) => (
                  <button type="button"
                    key={m}
                    onClick={() => setPrepCarbMode(m)}
                    data-bb={`carb-${m}`}
                    style={{
                      ...BTN_GHOST,
                      background: prepCarbMode === m ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                      borderColor: prepCarbMode === m ? 'var(--success, #22c55e)' : undefined,
                      color: prepCarbMode === m ? 'var(--success, #4ade80)' : undefined,
                    }}
                  >
                    {m === 'back'
                      ? 'Back-load'
                      : m === 'moderate'
                        ? 'Классика 3/3'
                        : m === 'front'
                          ? 'Front-load'
                          : m === 'undulating'
                            ? 'Волна'
                            : m === 'linear'
                              ? 'Ровно'
                              : 'Без деплеции'}
                  </button>
                ))}
              </div>
              {prepCarbMode === 'direct' && (
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
                  Homer 2024: деплеция не обязательна — загрузка с D-6 без деплеции-дней; для опытных с trial (новичкам
                  — moderate).
                </div>
              )}
              {/* Сравнение стратегий загрузки (compareTaperStrategies) */}
              <div style={{ marginTop: 6 }}>
                {compareTaperStrategies(buildContestPrepConfig().category).map((r) => (
                  <div
                    key={r.strategy}
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      padding: '2px 0',
                    }}
                  >
                    <span
                      style={{
                        fontWeight: prepCarbMode === r.strategy ? 800 : 500,
                        color: prepCarbMode === r.strategy ? 'var(--success, #4ade80)' : 'var(--text, #fff)',
                        minWidth: 118,
                      }}
                    >
                      {r.label}
                    </span>
                    <span
                      style={{
                        color:
                          r.spillRisk === 'low'
                            ? 'var(--success, #4ade80)'
                            : r.spillRisk === 'medium'
                              ? 'var(--warning, #f59e0b)'
                              : 'var(--danger, #ef4444)',
                      }}
                    >
                      spill {r.spillRisk}
                    </span>
                    <span style={{ opacity: 0.85 }}>· {r.bestFor}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div style={{ ...SMALL, marginBottom: 4 }}>🏋️ Протокол (Библиотека)</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {(['bb', 'classic', 'pl'] as PeakingProtocol[]).map((m) => (
                  <button type="button"
                    key={m}
                    onClick={() => setPrepTrainingProtocol(m)}
                    style={{
                      ...BTN_GHOST,
                      background: prepTrainingProtocol === m ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                      borderColor: prepTrainingProtocol === m ? 'var(--accent-pink, #ec4899)' : undefined,
                      color: prepTrainingProtocol === m ? 'var(--accent-pink, #f472b6)' : undefined,
                    }}
                  >
                    {m === 'bb' ? 'BB 4н' : m === 'classic' ? 'Classic WF' : 'PL 3н'}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                <BbToggleChip
                  checked={prepPreferLowFiber}
                  onChange={setPrepPreferLowFiber}
                  label="Низковолокнистые карбс"
                  accent="var(--success, #22c55e)"
                  ariaLabel="Низковолокнистые углеводы"
                />
                <BbToggleChip
                  checked={prepCreatineStop}
                  onChange={setPrepCreatineStop}
                  label="Стоп креатин"
                  accent="var(--danger, #f87171)"
                  ariaLabel="Отмена креатина"
                />
              </div>
            </div>
            <div>
              <div style={{ ...SMALL, marginBottom: 4 }}>🏋️ Режим подготовки</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {([1.0, 0.85] as number[]).map((m) => (
                  <button type="button"
                    key={m}
                    onClick={() => setPrepVolumeMode(m)}
                    style={{
                      ...BTN_GHOST,
                      background: prepVolumeMode === m ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'transparent',
                      borderColor: prepVolumeMode === m ? 'var(--info, #60a5fa)' : undefined,
                      color: prepVolumeMode === m ? 'var(--info, #60a5fa)' : undefined,
                    }}
                  >
                    {m === 1.0 ? 'Сохранение (RIR 1–3)' : 'Поддерживающий ×0.85'}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
                {prepVolumeMode === 1.0
                  ? 'Объём как в плане, RIR 1–3, без отказных техник, веса сохраняются'
                  : 'Объём ×0.85 (дефицит), RIR 2–3, без отказных техник'}
                {' · '}
                {peds.length > 0
                  ? '💉 на курсе — восстановление выше, объём можно сохранять (×1.0)'
                  : expYearsForPrep >= 2
                    ? 'natural: при дефиците рекомендуем ×0.85'
                    : 'новичок: объём не снижать (×1.0), RIR 2–3'}
              </div>
            </div>
          </div>
        </div>
        {(prepWaterMode !== 'stable' || prepSodiumMode !== 'stable') && (
          <BbRowSwitch
            checked={prepConfirmedManip}
            onChange={setPrepConfirmedManip}
            icon="⚠"
            accent="var(--warning, #fbbf24)"
            title="Я понимаю: умеренная модуляция воды/натрия допустима только при стабильном здоровье, без противопоказаний"
            desc="Диуретики не назначаются; при симптомах нарушения электролитов — план остановить. Подтверждаю выбор."
            ariaLabel="Подтверждаю модуляцию воды и натрия"
          />
        )}
        {/* PRO-2 P1: замок high-манипуляций без trial (движок back-compat, гейт на поверхности сборки) */}
        {(() => {
          try {
            const note = manipulationLockNote(buildContestPrepConfig());
            if (!note) return null;
            return (
              <div
                style={{
                  fontSize: 10,
                  color: 'var(--warning, #fbbf24)',
                  background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                  borderRadius: 8,
                  padding: 8,
                  marginBottom: 8,
                  lineHeight: 1.5,
                }}
              >
                {note} Сборка с High заблокирована до trial (кнопка ниже вернёт ошибку) — tapered доступен с
                подтверждением выше.
              </div>
            );
          } catch {
            return null;
          }
        })()}
        <div
          style={{
            fontSize: 10,
            color: 'var(--text, #fff)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
            borderRadius: 8,
            padding: 8,
            marginBottom: 8,
            lineHeight: 1.5,
          }}
        >
          <b style={{ color: 'var(--info, #60a5fa)' }}>Что изменится в плане:</b> только финальная подготовка (×0.9, RIR
          2–3), taper (объём 85%→60%, веса сохраняются, RIR 2–4) и пик-неделя (памп). Недели подготовки остаются по
          объёму 100% (режим подготовки: RIR 1–3, без отказных техник). Весь цикл НЕ переделывается; короткий план не
          расширяется автоматически — при необходимости добавьте недели подготовки.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button"
            style={{
              ...BTN,
              flex: 1,
              background: 'var(--accent-gradient, linear-gradient(135deg, var(--accent, #00e68a), var(--bb-tint-00c853, #00c853)))',
              color: 'var(--accent-contrast, #06281c)',
            }}
            disabled={prepBusy || !builtPlan}
            onClick={() => assembleContestPrep(true)}
          >
            {prepBusy ? 'Собираю…' : prepApplied ? '🔄 Пересобрать и применить' : '🏁 Собрать contest prep и применить'}
          </button>
          <button type="button" style={BTN_GHOST} onClick={() => assembleContestPrep(false)} disabled={prepBusy || !builtPlan}>
            💾 Только сохранить настройки
          </button>
          <button type="button" style={BTN_GHOST} onClick={() => setStep('adjust')}>
            Пропустить →
          </button>
        </div>
        {!builtPlan && (
          <div style={{ fontSize: 11, color: 'var(--danger, #ef4444)', marginTop: 6 }}>
            Сначала соберите план тренировок (шаги 1-4).
          </div>
        )}
      </div>
      {!ctx.prepPlan && (contestWizard === 4 || contestWizard === 5) && (
        <div
          style={{
            ...CARD,
            marginTop: 10,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-2, #181d26)',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-pink, #ec4899)', marginBottom: 4 }}>
            {contestWizard === 4 ? '🧪 Шаг 4 (Trial Peak) пока не активен' : '👁 Шаг 5 (Preview) пока пуст'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.45, marginBottom: 8 }}>
            Сначала настройте параметры на шагах 1–3 и нажмите «🏁 Собрать contest prep и применить» — после сборки
            откроются кривая тапера, пик-неделя, пробный прогон и экспорт.
          </div>
          <button type="button" style={BTN_GHOST} onClick={() => setContestWizard(1 as any)}>
            ← Перейти к шагу 1 (Параметры)
          </button>
        </div>
      )}
      {/* <</Params>> */}
    </>
  );
};

/** B — шапка результата + фазы + taper + недели подготовки + выполнение + чек-ины недельного лупа. */
export const BbContestPrepPreview: React.FC<{ ctx: BbContestPrepCtx }> = ({ ctx }) => {
  const {
    buildContestPrepConfig,
    builtPlan,
    currentPrepWeek,
    expYearsForPrep,
    handleSaveWeekCheckin,
    peds,
    phaseNow,
    prepApplied,
    prepPlan,
    setWkNote,
    setWkPsyche,
    setWkSessions,
    setWkSleep,
    setWkWaist,
    setWkWeek,
    setWkWeight,
    setWkCycle,
    step,
    strengthDowns,
    weekRefs,
    weeklyLog,
    wkNote,
    wkPsyche,
    wkSessions,
    wkSleep,
    wkWaist,
    wkWeek,
    wkWeight,
    wkCycle,
    wkSteps,
    setWkSteps,
    flash,
    savePrepToProfile,
    onApplySpecTargets,
  } = ctx;
  return (
    <>
      {/* <<Preview>> */}
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent-pink, #ec4899)', marginBottom: 4 }}>
        🏁 Contest prep · шоу {prepPlan.showDate} · {CONTEST_CATEGORY_LABELS[prepPlan.category as BBContestCategory]}
      </div>
      <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 8 }}>
        {prepPlan.preparation.weeks} нед подготовки (финал {prepPlan.preparation.finalWeeks}) · taper{' '}
        {prepPlan.taper.weeks} нед · пик-неделя 7 дн · темп {prepPlan.preparation.targetRatePctPerWeek}%/нед ·{' '}
        {prepPlan.preparation.currentCalories} ккал · {prepPlan.preparation.stepsPerDay} шагов
      </div>
      <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 8 }}>
        {peds.length > 0 ? '💉 курс: объём ×1.0 (восстановление выше)' : '🌱 натуральный'} · стаж {expYearsForPrep} г (
        {prepPlan.safety.requiresReview ? '' : ''}{' '}
        {(() => {
          const e = buildContestPrepConfig().experienceLevel;
          return e === 'advanced' ? 'продвинутый' : e === 'beginner' ? 'новичок' : 'средний';
        })()}
        ) · режим подготовки: объём {Math.round((prepPlan.preparation.volumeMult ?? 1) * 100)}%
      </div>
      {/* Кривая тапера (taperCurveSVG): объём/интенсивность/RIR по неделям */}
      {(() => {
        const taper = buildTrainingTaper(buildContestPrepConfig());
        if (!taper.length) return null;
        return (
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text, #fff)', fontWeight: 700, marginBottom: 2 }}>
              📉 Кривая тапера ({taper.length} нед)
            </div>
            <div style={{ overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: taperCurveSVG(taper) }} />
          </div>
        );
      })()}
      {phaseNow && (
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: PREP_PHASE_COLORS[phaseNow.key as PrepPhaseKey],
            marginBottom: 4,
          }}
        >
          📍 Сейчас: {PREP_PHASE_LABELS[phaseNow.key as PrepPhaseKey]} ({phaseNow.dateStart} — {phaseNow.dateEnd})
        </div>
      )}
      {(() => {
        const totalWeeks = prepPlan.phases.reduce((m: any, p: any) => Math.max(m, p.weekEnd), 0);
        const now = isoToday();
        const calWeek =
          prepPlan.preparation?.startDate && now <= prepPlan.showDate
            ? Math.max(1, Math.floor(isoDiffDays(prepPlan.preparation.startDate, now) / 7) + 1)
            : now > prepPlan.showDate
              ? totalWeeks
              : currentPrepWeek || 0;
        const passedWeeks = Math.max(0, Math.min(totalWeeks, calWeek));
        const pct = totalWeeks > 0 ? Math.round((passedWeeks / totalWeeks) * 100) : 0;
        return (
          <div style={{ marginBottom: 8 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                color: 'var(--text, #fff)',
                marginBottom: 2,
              }}
            >
              <span>Прогресс подготовки</span>
              <span>
                неделя {passedWeeks} из {totalWeeks} ({pct}%)
              </span>
            </div>
            <div style={{ height: 5, borderRadius: 3, background: 'var(--surface-2, #181d26)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  borderRadius: 3,
                  background: 'var(--accent, #00e68a)',
                }}
              />
            </div>
          </div>
        );
      })()}

      {/* Фазы календарём */}
      <div style={{ overflowX: 'auto', marginBottom: 10 }}>
        <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 520 }}>
          <thead>
            <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
              <th style={{ padding: '4px 6px' }}>Фаза</th>
              <th style={{ padding: '4px 6px' }}>Недели</th>
              <th style={{ padding: '4px 6px' }}>Даты</th>
              <th style={{ padding: '4px 6px' }}>Задача</th>
            </tr>
          </thead>
          <tbody>
            {prepPlan.phases.map((p: any) => (
              <tr key={p.key} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <td style={{ padding: '4px 6px', fontWeight: 700, color: PREP_PHASE_COLORS[p.key as PrepPhaseKey] }}>
                  {p.weekStart === p.weekEnd && p.key === 'show_day' ? '🎬' : ''} {p.label}
                </td>
                <td style={{ padding: '4px 6px' }}>
                  {p.key === 'show_day'
                    ? 'день шоу'
                    : p.key === 'post_show'
                      ? 'после шоу'
                      : `${p.weekStart}–${p.weekEnd}`}
                </td>
                <td style={{ padding: '4px 6px', color: 'var(--text, #fff)' }}>
                  {p.dateStart} — {p.dateEnd}
                </td>
                <td style={{ padding: '4px 6px', color: 'var(--text, #fff)' }}>{p.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 🗺 Гент-диаграмма фаз по неделям */}
      {(() => {
        const maxWeek = prepPlan.phases.reduce((m: any, p: any) => Math.max(m, p.weekEnd), 0);
        const cells: { color: string; label: string; week: number }[] = [];
        for (let wk = 1; wk <= maxWeek; wk++) {
          const p = prepPlan.phases.find((q: any) => q.key !== 'show_day' && wk >= q.weekStart && wk <= q.weekEnd);
          cells.push({ color: p?.color ?? 'var(--border-subtle, rgba(255,255,255,0.08))', label: p?.label ?? '', week: wk });
        }
        const todayWeek = (() => {
          const now = isoToday();
          const p = prepPhaseForDate(prepPlan, now);
          return p && p.weekStart >= 1 && p.weekStart <= maxWeek ? p.weekStart : null;
        })();
        return (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #fff)', marginBottom: 4 }}>
              🗺 Фазы по неделям {todayWeek ? `· 📍 сейчас: неделя ${todayWeek}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 2, overflowX: 'auto', paddingBottom: 4 }}>
              {cells.map((c, i) => (
                <div
                  key={i}
                  style={{ flex: '0 0 auto', width: 22, textAlign: 'center' }}
                  title={`Нед ${c.week}: ${c.label}`}
                >
                  <div
                    style={{
                      height: 34,
                      borderRadius: 4,
                      background: c.color,
                      border: c.week === todayWeek ? '2px solid var(--text, #fff)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  />
                  <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>{c.week}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {prepPlan.phases
                .filter((p: any) => p.key !== 'show_day')
                .map((p: any) => (
                  <span
                    key={p.key}
                    style={{ fontSize: 10, color: 'var(--text, #fff)', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: PREP_PHASE_COLORS[p.key as PrepPhaseKey],
                        display: 'inline-block',
                      }}
                    />
                    {PREP_PHASE_LABELS[p.key as PrepPhaseKey]}
                  </span>
                ))}
            </div>
          </div>
        );
      })()}

      {/* Taper-кривая */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}>
        📉 Кривая taper (объём ↓, интенсивность сохраняется, RIR 2–4)
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {prepPlan.taper.volumeProfile.map((v: any, i: any) => (
          <div
            key={i}
            style={{
              padding: '6px 10px',
              borderRadius: 8,
              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
              fontSize: 10,
            }}
          >
            <div style={{ color: 'var(--text, #fff)' }}>Нед {prepPlan.taper.weeks - i}</div>
            <div style={{ color: 'var(--warning, #fbbf24)', fontWeight: 700 }}>объём {Math.round(v * 100)}%</div>
            <div style={{ color: 'var(--info, #60a5fa)' }}>
              вес {Math.round(prepPlan.taper.intensityProfile[i] * 100)}%
            </div>
            <div style={{ color: 'var(--success, #4ade80)' }}>
              RIR {prepPlan.taper.rirProfile[i]?.[0]}–{prepPlan.taper.rirProfile[i]?.[1]}
            </div>
          </div>
        ))}
      </div>

      {/* 📉 Недели taper — тренировочный цикл, наложенный на план */}
      {prepApplied &&
        builtPlan &&
        (() => {
          const taperWeeksList = builtPlan.weeks
            .filter((w: any) => w.contestPhase === 'taper' || w.contestPhase === 'peak_week')
            .map((w: any, wi: number) => {
              const totalSets = w.sessions.reduce(
                (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (e.sets || 0), 0),
                0,
              );
              const rirs = w.sessions.flatMap((s: any) => s.exercises.map((e: any) => e.rir ?? 3));
              const rirMin = rirs.length ? Math.min(...rirs) : 3;
              const firstEx = w.sessions[0]?.exercises?.[0];
              return { w, wi, totalSets, rirMin, firstEx };
            });
          if (taperWeeksList.length === 0) return null;
          return (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-pink, #f472b6)', marginBottom: 4 }}>
                📉 Недели taper (тренировочный цикл в плане)
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 460 }}>
                  <thead>
                    <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                      <th style={{ padding: '4px 6px' }}>Нед</th>
                      <th style={{ padding: '4px 6px' }}>Фаза</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Сетов</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>RIR</th>
                      <th style={{ padding: '4px 6px' }}>Нагрузка</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taperWeeksList.map(({ w, wi, totalSets, rirMin, firstEx }: any) => (
                      <tr key={wi} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                        <td style={{ padding: '4px 6px', fontWeight: 700 }}>{(w as any).week}</td>
                        <td
                          style={{
                            padding: '4px 6px',
                            color:
                              PREP_PHASE_COLORS[(w as any).contestPhase as PrepPhaseKey] ??
                              'var(--accent-pink, #f472b6)',
                            fontWeight: 700,
                          }}
                        >
                          {(w as any).contestPhase === 'peak_week' ? '🎭 Пик-неделя' : 'Тапер'}
                        </td>
                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{totalSets}</td>
                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{rirMin}–4</td>
                        <td style={{ padding: '4px 6px', color: 'var(--text, #fff)' }}>
                          {firstEx
                            ? `${firstEx.name}${firstEx.workSets?.[0]?.weight ? ` · ${firstEx.workSets[0].weight} кг` : ''}`
                            : 'памп/отдых'}
                          {w.sessions.some((s: any) => s.peakWeekLastHardRest) && (
                            <span
                              data-bb="no-heavy"
                              style={{
                                marginLeft: 6,
                                fontSize: 10,
                                fontWeight: 800,
                                color: 'var(--info, #60a5fa)',
                                border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                                borderRadius: 999,
                                padding: '0 6px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              🛌 без тяжёлого
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
                Объём снижается, веса сохраняются, RIR 2–4, без отказа и новых упражнений. Изменения настроек ниже
                пересобирают эти недели.
              </div>
              {/* PRO-2 P4: тапер≠делод + last-hard по группам */}
              <div
                style={{
                  fontSize: 10,
                  color: 'var(--text, #fff)',
                  marginTop: 4,
                  background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                  borderRadius: 6,
                  padding: 6,
                }}
              >
                {TAPER_VS_DELOAD_NOTE}
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                {(
                  [
                    ['legs', 'Ноги'],
                    ['back', 'Спина'],
                    ['chest', 'Грудь+дельты'],
                    ['biceps', 'Руки'],
                  ] as const
                ).map(([key, ru]) => (
                  <span
                    key={key}
                    style={{
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 999,
                      padding: '3px 8px',
                    }}
                  >
                    {ru}: <b>{lastHardDayForMuscle(key).slice(0, 4)}</b>
                  </span>
                ))}
              </div>
              {/* PRO-4: координата последней тяжёлой сессии плана (coordinateLastHeavyDay) */}
              {(() => {
                const lh = coordinateLastHeavyDay(builtPlan as any);
                return lh ? (
                  <div data-bb="last-heavy" style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
                    🏋️ Последняя тяжёлая сессия: нед {lh.weekOffset}, сессия {lh.sessionIndex + 1} ·{' '}
                    {lh.totalWorkingSets} рабочих сетов — дальше только памп/отдых (новые тяжёлые не добавляются).
                  </div>
                ) : null;
              })()}
            </div>
          );
        })()}

      {/* PRO-4: монитор пик-недели — ежедневные чек-ины (вес/вода/Na/углеводы/визуал). */}
      {prepPlan &&
        (() => {
          const days = buildPeakWeek(
            configFromPlan(prepPlan),
            prepPlan.peakWeek?.carbDoseGPerKg != null
              ? { carbDoseGPerKg: prepPlan.peakWeek.carbDoseGPerKg }
              : undefined,
          );
          return (
            <PeakWeekMonitorCard
              planId={prepPlan.id}
              peakDays={days}
              plan={prepPlan}
              onVisualSync={(vis, deltaCarbsG) => {
                try {
                  const adj = liveAdjustForPeakDay(
                    vis === 'flat' ? 2 : 4,
                    vis === 'spill' ? 4 : 2,
                    vis === 'spill' ? 2 : 3,
                  );
                  const delta = adj.carbDelta || deltaCarbsG;
                  const next = {
                    ...prepPlan,
                    updatedAt: new Date().toISOString(),
                    peakWeek: {
                      ...prepPlan.peakWeek,
                      visualAdjust: {
                        visual: vis,
                        deltaCarbsG: delta,
                        at: new Date().toISOString(),
                        appliedAt: new Date().toISOString(),
                      } as any,
                    },
                  };
                  savePrepToProfile(next, configFromPlan(next));
                  flash(
                    `📓 Монитор → план/питание: ${delta > 0 ? `+${delta}г углей` : `${delta}г углей`} (${adj.note || 'коррекция пик-недели'})`,
                  );
                } catch {
                  flash('Не удалось применить визуальную коррекцию');
                }
              }}
            />
          );
        })()}

      {/* 🏋️ Недели подготовки (режим подготовки) */}
      {prepApplied &&
        builtPlan &&
        (() => {
          const prepWeeksList = builtPlan.weeks
            .filter((w: any) => w.contestPhase === 'preparation' || w.contestPhase === 'final_preparation')
            .map((w: any) => {
              const totalSets = w.sessions.reduce(
                (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (e.sets || 0), 0),
                0,
              );
              const rirs = w.sessions.flatMap((s: any) => s.exercises.map((e: any) => e.rir ?? 3));
              const rir = rirs.length ? Math.min(...rirs) : 3;
              return { w, totalSets, rir };
            });
          if (prepWeeksList.length === 0) return null;
          const shown = prepWeeksList.slice(0, 4);
          const rest = prepWeeksList.length - shown.length;
          return (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 4 }}>
                🏋️ Недели подготовки (режим подготовки)
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 420 }}>
                  <thead>
                    <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                      <th style={{ padding: '4px 6px' }}>Нед</th>
                      <th style={{ padding: '4px 6px' }}>Фаза</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Сетов</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>RIR</th>
                      <th style={{ padding: '4px 6px' }}>Режим</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ w, totalSets, rir }: any) => (
                      <tr key={(w as any).week} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                        <td style={{ padding: '4px 6px', fontWeight: 700 }}>{(w as any).week}</td>
                        <td
                          style={{
                            padding: '4px 6px',
                            color: PREP_PHASE_COLORS[(w as any).contestPhase as PrepPhaseKey] ?? 'var(--info, #60a5fa)',
                            fontWeight: 700,
                          }}
                        >
                          {(w as any).contestPhase === 'final_preparation' ? 'Финальная' : 'Подготовка'}
                        </td>
                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{totalSets}</td>
                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{rir}</td>
                        <td style={{ padding: '4px 6px', color: 'var(--text, #fff)', fontSize: 10 }}>
                          {String((w as any).prepProtocol || '').startsWith('Подготовка')
                            ? 'RIR 1–3, без отказа'
                            : String((w as any).prepProtocol || '').startsWith('Финальная')
                              ? '×0.9, RIR 2–3'
                              : 'как в плане'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
                {rest > 0 ? `и ещё ${ruCount(rest, RU_WEEKS)} подготовки с тем же режимом. ` : ''}
                Объём подготовки не переделывает цикл: меняются только RIR/техники (+объём при выборе ×0.85), веса
                сохраняются.
              </div>
              {/* PRO-2 P7: diet-break длинного препа */}
              {prepPlan.preparation.weeks >= 16 &&
                (() => {
                  const breaks = prepDietBreaks(prepPlan);
                  if (breaks.length === 0) return null;
                  const start = prepPlan.preparation.startDate;
                  const nums = Array.from(
                    new Set(breaks.map((d) => Math.max(1, Math.floor(isoDiffDays(start, d) / 7) + 1))),
                  ).sort((a, b) => a - b);
                  return (
                    <div
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #fff)',
                        marginTop: 4,
                        background: 'var(--info-soft, rgba(56,189,248,0.14))',
                        border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                        borderRadius: 6,
                        padding: 6,
                      }}
                    >
                      🏖 Diet break: нед {nums.join(', ')} — на поддержании дня (гормоны/психика). Цели рациона
                      переключатся автоматически.
                    </div>
                  );
                })()}
              {/* PRO-3 Э6/D19: календарь рефидов (read-only, единый источник с живыми целями) */}
              {(() => {
                try {
                  const refeeds = prepRefeedDates(prepPlan);
                  if (refeeds.length === 0) return null;
                  const todayIso = isoToday();
                  const upcoming = refeeds.filter((d) => d >= todayIso).slice(0, 3);
                  const shown = upcoming.length > 0 ? upcoming : refeeds.slice(-3);
                  const start = prepPlan.preparation.startDate;
                  const weekOf = (d: string): number => Math.max(1, Math.floor(isoDiffDays(start, d) / 7) + 1);
                  const fmt = (d: string): string => {
                    const [, m, dd] = d.split('-');
                    return `${dd}.${m}`;
                  };
                  return (
                    <div
                      data-bb="refeed-calendar"
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #fff)',
                        marginTop: 4,
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                        borderRadius: 6,
                        padding: 6,
                      }}
                    >
                      🔄 Рефиды: {shown.map((d) => `нед ${weekOf(d)} (${fmt(d)})`).join(' · ')}
                      {upcoming.length > 0 ? '' : ' — ближайшие уже прошли'} — ккал до поддержания дня, цели рациона
                      переключатся автоматически.
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
              {/* PRO-3 Э7: 2-дневный рефид в финале (Campbell 2021: FFM/RMR против непрерывного дефицита) */}
              {(() => {
                const on = prepPlan.preparation.refeedPattern === '2d';
                return (
                  <button type="button"
                    data-bb="refeed-2d"
                    aria-pressed={on}
                    onClick={() => {
                      try {
                        const next = {
                          ...prepPlan,
                          updatedAt: new Date().toISOString(),
                          preparation: { ...prepPlan.preparation, refeedPattern: on ? undefined : ('2d' as const) },
                        };
                        savePrepToProfile(next, configFromPlan(next));
                        flash(on ? 'Рефид: 1 день в финале' : '🔁 Рефид 2 дня в финале (Campbell 2021)');
                      } catch {
                        /* ignore */
                      }
                    }}
                    style={{
                      marginTop: 4,
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      color: on ? 'var(--success, #4ade80)' : 'var(--text, #fff)',
                      border: on ? '1px solid var(--success, #22c55e)' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                      background: on ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    }}
                  >
                    {on ? '🔁 Рефид 2 дня (финал) — вкл' : '🔁 Рефид 2 дня (финал) — выкл'}
                  </button>
                );
              })()}
            </div>
          );
        })()}

      {/* 📈 Выполнение подготовки (план vs факт по дневнику) */}
      {prepApplied &&
        builtPlan &&
        (() => {
          try {
            const compliance = prepTrainingCompliance(
              prepPlan,
              builtPlan.weeks.map((w: any) => ({
                week: (w as any).week,
                contestPhase: (w as any).contestPhase,
                plannedSets: w.sessions.reduce(
                  (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (e.sets || 0), 0),
                  0,
                ),
              })),
              loadSessions().map((s) => ({ date: s.date, totalSets: s.totalSets })),
            );
            const shown = compliance.weeks.slice(0, 8);
            const statusColor: Record<string, string> = {
              done: 'var(--success, #4ade80)',
              partial: 'var(--warning, #fbbf24)',
              missed: 'var(--danger, #f87171)',
              upcoming: 'var(--text, #fff)',
            };
            const statusLabel: Record<string, string> = { done: '✓', partial: '◐', missed: '✗', upcoming: '…' };
            return (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #4ade80)', marginBottom: 4 }}>
                  📈 Выполнение подготовки · {Math.round(compliance.overallPct * 100)}% от плана · завершено недель:{' '}
                  {compliance.completedWeeks}/{compliance.elapsedWeeks}
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 460 }}>
                    <thead>
                      <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                        <th style={{ padding: '4px 6px' }}>Нед</th>
                        <th style={{ padding: '4px 6px' }}>Фаза</th>
                        <th style={{ padding: '4px 6px', textAlign: 'right' }}>План</th>
                        <th style={{ padding: '4px 6px', textAlign: 'right' }}>Факт</th>
                        <th style={{ padding: '4px 6px', textAlign: 'right' }}>%</th>
                        <th style={{ padding: '4px 6px' }}>Статус</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((c) => (
                        <tr key={c.week} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                          <td style={{ padding: '4px 6px', fontWeight: 700 }}>{c.week}</td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: PREP_PHASE_COLORS[c.phase ?? 'preparation'] ?? 'var(--text, #fff)',
                            }}
                          >
                            {c.phase === 'preparation'
                              ? 'Подготовка'
                              : c.phase === 'final_preparation'
                                ? 'Финальная'
                                : c.phase === 'taper'
                                  ? 'Тапер'
                                  : 'Пик'}
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'right' }}>{c.plannedSets}</td>
                          <td style={{ padding: '4px 6px', textAlign: 'right' }}>{c.actualSets}</td>
                          <td style={{ padding: '4px 6px', textAlign: 'right' }}>{Math.round(c.pct * 100)}%</td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: statusColor[c.status] ?? 'var(--text, #fff)',
                              fontWeight: 700,
                            }}
                          >
                            {statusLabel[c.status] ?? c.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
                  {compliance.recommendation}
                </div>
              </div>
            );
          } catch {
            return null;
          }
        })()}

      {/* 📊 Недели подготовки — недельный луп чек-инов (Э4) */}
      {prepPlan && weekRefs.length > 0 && (
        <div
          style={{
            marginBottom: 10,
            padding: 10,
            borderRadius: 10,
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #60a5fa)', marginBottom: 6 }}>
            📊 Недели подготовки · чек-ины {weeklyLog.length}/{weekRefs.length}
          </div>
          {strengthDowns.length > 0 && (
            <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
              {strengthDowns
                .map((s: any) => `📉 ${s.exercise}: e1RM ${s.before} → ${s.after} кг (${s.deltaPct}%)`)
                .join(' · ')}
              <div style={{ color: 'var(--text, #fff)' }}>
                Сила падает на дефиците — не заглубляйте дефицит и не добавляйте кардио; проверьте сон/белок.
              </div>
            </div>
          )}
          {(() => {
            const last = weeklyLog[weeklyLog.length - 1];
            const prev = weeklyLog[weeklyLog.length - 2];
            const stuck =
              last &&
              prev &&
              last.advice !== 'on_track' &&
              last.advice !== 'no_data' &&
              last.advice === prev.advice &&
              (last.advice === 'too_fast' || last.advice === 'too_slow');
            return stuck ? (
              <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
                ⚠ {last.advice === 'too_fast' ? 'Темп выше цели 2 недели подряд' : 'Темп ниже цели 2 недели подряд'} —
                примените одну переменную в блоке «⚖️ Адаптация по весу» ниже.
              </div>
            ) : null;
          })()}
          <div style={{ overflowX: 'auto', marginBottom: 8 }}>
            <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 520 }}>
              <thead>
                <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                  <th style={{ padding: '3px 5px' }}>Нед</th>
                  <th style={{ padding: '3px 5px' }}>Даты</th>
                  <th style={{ padding: '3px 5px' }}>Фаза</th>
                  <th style={{ padding: '3px 5px', textAlign: 'right' }}>Вес ср</th>
                  <th style={{ padding: '3px 5px', textAlign: 'right' }}>Δ</th>
                  <th style={{ padding: '3px 5px', textAlign: 'right' }}>Сон</th>
                  <th style={{ padding: '3px 5px', textAlign: 'right' }}>Сесс</th>
                  <th style={{ padding: '3px 5px', textAlign: 'right' }}>Пси</th>
                  {prepPlan.sex === 'female' && <th style={{ padding: '3px 5px' }}>Цикл</th>}
                  <th style={{ padding: '3px 5px' }}>Статус</th>
                </tr>
              </thead>
              <tbody>
                {weekRefs.map((r: any) => {
                  const c = weeklyLog.find((x: any) => x.week === r.week);
                  const prevC = weeklyLog.find((x: any) => x.week === r.week - 1);
                  const delta =
                    c?.weightAvg != null && prevC?.weightAvg != null
                      ? Math.round((c.weightAvg - prevC.weightAvg) * 10) / 10
                      : null;
                  const isCur = r.week === currentPrepWeek;
                  return (
                    <tr
                      key={r.week}
                      style={{
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: isCur ? 'var(--info-soft, rgba(56,189,248,0.14))' : undefined,
                      }}
                    >
                      <td style={{ padding: '3px 5px', fontWeight: 800 }}>
                        {r.week}
                        {isCur ? ' ●' : ''}
                      </td>
                      <td style={{ padding: '3px 5px', color: 'var(--text, #fff)' }}>
                        {r.dateStart.slice(5).replace('-', '.')}–{r.dateEnd.slice(5).replace('-', '.')}
                      </td>
                      <td style={{ padding: '3px 5px', color: 'var(--text, #fff)' }}>{r.phaseLabel}</td>
                      <td style={{ padding: '3px 5px', textAlign: 'right' }}>{c?.weightAvg ?? '—'}</td>
                      <td
                        style={{
                          padding: '3px 5px',
                          textAlign: 'right',
                          color: delta != null && delta > 0 ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
                        }}
                      >
                        {delta != null ? (delta > 0 ? `+${delta}` : `${delta}`) : '—'}
                      </td>
                      <td style={{ padding: '3px 5px', textAlign: 'right' }}>{c?.sleepAvg ?? '—'}</td>
                      <td style={{ padding: '3px 5px', textAlign: 'right' }}>{c?.sessionsDone ?? '—'}</td>
                      <td style={{ padding: '3px 5px', textAlign: 'right' }}>{c?.psyche ?? '—'}</td>
                      {prepPlan.sex === 'female' && (
                        <td
                          style={{
                            padding: '3px 5px',
                            color: c?.cycle === 'absent' ? 'var(--danger, #f87171)' : 'var(--text, #fff)',
                          }}
                        >
                          {c?.cycle === 'regular'
                            ? '✓'
                            : c?.cycle === 'irregular'
                              ? '~'
                              : c?.cycle === 'absent'
                                ? '✗'
                                : '—'}
                        </td>
                      )}
                      <td style={{ padding: '3px 5px', color: 'var(--text, #fff)' }}>
                        {c?.advice && c.advice !== 'no_data' ? c.advice : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 10, color: 'var(--text, #fff)' }}>Нед:</span>
            <InlineNumInput
              value={wkWeek ?? currentPrepWeek}
              min={1}
              max={Math.max(1, weekRefs.length)}
              step={1}
              onCommit={setWkWeek}
              style={{ ...IN, width: 56, minHeight: 48 }}
            />
            <input
              type="number"
              step={0.1}
              placeholder="Вес ср, кг"
              value={wkWeight}
              onChange={(e) => setWkWeight(e.target.value)}
              style={{ ...IN, width: 86, minHeight: 48 }}
            />
            <input
              type="number"
              step={0.5}
              placeholder="Талия, см"
              value={wkWaist}
              onChange={(e) => setWkWaist(e.target.value)}
              style={{ ...IN, width: 86, minHeight: 48 }}
            />
            <input
              type="number"
              step={0.5}
              placeholder="Сон, ч"
              value={wkSleep}
              onChange={(e) => setWkSleep(e.target.value)}
              style={{ ...IN, width: 70, minHeight: 48 }}
            />
            <input
              type="number"
              step={500}
              placeholder="Шаги/дн"
              value={wkSteps}
              onChange={(e) => setWkSteps(e.target.value)}
              style={{ ...IN, width: 86, minHeight: 48 }}
            />
            <input
              type="number"
              step={1}
              placeholder="Сессии"
              value={wkSessions}
              onChange={(e) => setWkSessions(e.target.value)}
              style={{ ...IN, width: 70, minHeight: 48 }}
            />
            <input
              type="number"
              step={1}
              min={1}
              max={5}
              placeholder="Пси 1-5"
              value={wkPsyche}
              onChange={(e) => setWkPsyche(e.target.value)}
              style={{ ...IN, width: 70, minHeight: 48 }}
            />
            {prepPlan.sex === 'female' && (
              <span style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                <span style={{ fontSize: 10, color: 'var(--text, #fff)' }}>Цикл:</span>
                {(
                  [
                    ['regular', '✓'],
                    ['irregular', '~'],
                    ['absent', '✗'],
                    ['na', 'н/п'],
                  ] as const
                ).map(([v, l]) => (
                  <button type="button"
                    key={v}
                    data-bb="wk-cycle"
                    onClick={() => setWkCycle(wkCycle === v ? '' : v)}
                    aria-pressed={wkCycle === v}
                    style={{
                      minHeight: 44,
                      minWidth: 36,
                      borderRadius: 8,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      color: wkCycle === v ? 'var(--accent-pink, #f472b6)' : 'var(--text, #fff)',
                      border:
                        wkCycle === v ? '1px solid var(--accent-pink, #f472b6)' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                      background: wkCycle === v ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    }}
                  >
                    {l}
                  </button>
                ))}
              </span>
            )}
            <input
              placeholder="Заметка"
              value={wkNote}
              onChange={(e) => setWkNote(e.target.value)}
              style={{ ...IN, flex: '1 1 120px', minHeight: 48 }}
            />
            <button type="button" style={BTN_GHOST} onClick={handleSaveWeekCheckin}>
              💾 Чек-ин
            </button>
          </div>
          {/* PRO-3 Э9: RED-S-подсказка при отсутствии цикла ≥2 недель (Triad 2025) */}
          {/* PRO-3 Э10: NEAT-тренд — при падении активности сначала шаги, не резка калорий */}
          {(() => {
            const t = prepStepsTrend(weeklyLog as any);
            if (!t || !t.warning) return null;
            return (
              <div data-bb="steps-trend" style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
                👟 Шаги {t.prev}→{t.last}/дн ({t.deltaPct}% за 2 нед): NEAT падает на дефиците — верните активность
                (прогулки 7–10 тыс., ~3.5 тыс. быстрым темпом), а не режьте калории первым шагом (Biolayne/PMC5970037).
              </div>
            );
          })()}
          {prepPlan.sex === 'female' &&
            (() => {
              const last2 = weeklyLog.slice(-2);
              const absent2 = last2.length === 2 && last2.every((c: any) => c.cycle === 'absent');
              return absent2 ? (
                <div
                  data-bb="reds-cycle-hint"
                  style={{ fontSize: 10, color: 'var(--danger, #f87171)', marginBottom: 6 }}
                >
                  🩸 Цикл отсутствует ≥2 недель подряд — RED-S-риск (Triad 2025): +300–600 ккал/день, к врачу; дефицит
                  не углублять.
                </div>
              ) : null;
            })()}
          {!prepPlan.testPeakWeekId && (
            <div style={{ fontSize: 10, color: 'var(--text, #fff)' }}>
              🧪 Trial peak ещё не сделан — прогоните репетицию за 21–28 дней до шоу (блок ниже), стратегия пика станет
              точнее.
            </div>
          )}
        </div>
      )}

      <BbPrepVisualCheckinCard
        category={(prepPlan.category || 'classic_physique') as BBContestCategory}
        weeksOut={prepPlan.preparation?.weeks ?? 12}
        defaultWeightKg={Number(wkWeight) || 80}
        onApplySpecTargets={onApplySpecTargets}
      />

      {/* <</Preview>> */}
    </>
  );
};

export { BbContestPrepTrialSafety, BbContestPrepPost } from './bb-contest-prep-post-sections';
