/**
 * bb-contest-prep-post-sections.tsx — под-секции шага «🏁 Contest Prep» (Trial Peak Week,
 * безопасность, чек-лист шоу, адаптация по весу, Show Day таймлайн, Post-show и экспорт),
 * вынесенные из `bb-contest-prep-sections.tsx`.
 */
import React from 'react';
import {
  CATEGORY_PROFILES,
  PREP_PHASE_COLORS,
  activePostShowCurve,
  addPeakPriming,
  buildPeakWeek,
  buildPostShowPlan,
  buildShowChecklist,
  buildShowTimeline,
  configFromPlan,
  isoToday,
  liveAdjustForPeakDay,
  nutritionTargetsForPrepDate,
  recarbLoadFromVisual,
  recommendCarbStrategyFromTrial,
  resolvePeakStrategy,
  toggleShowChecklistItem,
  trialCarbDoseGPerKg,
  type BBContestCategory,
  type PrepPhaseKey,
} from '../../../engines/bb/bb-contest-prep.engine';
import {
  getPostShowLog,
  postShowComedownNotes,
  postShowRecoveryMarkers,
  removePostShowEntry,
  savePostShowEntry,
} from '../../../engines/bb/bb-prep-post-show-log.engine';
import { PREP_HYDRATION_GUIDELINES, PREP_LAB_PANEL, PREP_PROCEDURES } from '../../../engines/bb/bb-prep-process.engine';
import { postShowRecoveryProgress } from '../../../engines/bb/bb-peak-pro.engine';
import { calcRedsCAT2 } from '../../../engines/metabolic-hub.engine';
import { getWeightLog } from '../../../engines/profile-store';
import { RU_DAYS, RU_SESSIONS_IN, ruCount } from '../../../engines/ru-plural';
import { ShowCoachCard, PrepLabsCard, ShowDayEmergencyCard } from '../../components/contest-prep/PeakWeekProCard';
import { computeEA } from '../NutritionScreen_parts/IndividualPlan/planner-ea.engine';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { BbToggleChip, CollapsibleCard } from './bb-auto-constructor-shared';
import type { BbContestPrepCtx } from './bb-contest-prep-sections';
import { BTN_GHOST, IN } from './training-ui';

const DecimalDeltaInput: React.FC<{
  value: number;
  min: number;
  max: number;
  onCommit: (v: number) => void;
  style?: React.CSSProperties;
}> = ({ value, min, max, onCommit, style }) => {
  const [draft, setDraft] = React.useState(String(value));
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);
  const commit = () => {
    const raw = draft.replace(',', '.').trim();
    if (!raw || raw === '-' || raw === '-.') {
      setDraft('0');
      onCommit(0);
      return;
    }
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, n));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? draft : String(value)}
      onFocus={() => {
        setFocused(true);
        setDraft(String(value));
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const raw = next.replace(',', '.').trim();
        if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
          const n = parseFloat(raw);
          if (Number.isFinite(n)) onCommit(Math.max(min, Math.min(max, n)));
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          setFocused(false);
        }
      }}
      style={{ minHeight: 48, ...style }}
    />
  );
};

/** C — Test Peak Week (шаг 4) + безопасность + чек-лист шоу + мед-процесс + питание на сегодня. */
export const BbContestPrepTrialSafety: React.FC<{ ctx: BbContestPrepCtx }> = ({ ctx }) => {
  const {
    contestWizard,
    flash,
    handleRunTestPeakWeek,
    lastTest,
    liveFull,
    liveVisual,
    liveWater,
    prepPlan,
    recarb,
    setLiveFull,
    setLiveVisual,
    setLiveWater,
    setRecarb,
    setShowCheck,
    setTestRatings,
    setTestWeightDelta,
    showCheck,
    testRatings,
    testWeightDelta,
    today,
    weeklyLog,
    savePrepToProfile,
    prepApplied,
    builtPlan,
    setBuiltPlan,
    bbWorkMax,
  } = ctx;
  return (
    <>
      {/* <<TrialSafety>> */}
      {/* 🧪 Test Peak Week — wizard 4 */}
      <div
        style={{
          display: contestWizard === 4 ? 'block' : 'none',
          marginBottom: 10,
          padding: 10,
          borderRadius: 10,
          background: 'var(--surface-2, #181d26)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a855f7)', marginBottom: 6 }}>
          🧪 Test Peak Week (не меняет основной план)
        </div>
        <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 8 }}>
          Прогоните протокол за 3–4 недели до шоу и зафиксируйте реакцию — результат сохраняется ({'testPeakWeekId'}) и
          влияет на стратегию основной пик-недели.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 6 }}>
          {(
            [
              ['carbTolerance', 'Переносимость углеводов'],
              ['digestion', 'Пищеварение'],
              ['fullness', 'Наполненность'],
              ['waterRetention', 'Вода ушла (5 = ушла)'],
              ['pump', 'Пампинг'],
              ['sleep', 'Сон'],
            ] as const
          ).map(([key, label]) => (
            <div
              key={key}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10 }}
            >
              <span style={{ color: 'var(--text, #fff)' }}>{label}</span>
              <div style={{ display: 'flex', gap: 3 }}>
                {[1, 2, 3, 4, 5].map((v) => (
                  <button type="button"
                    key={v}
                    onClick={() => setTestRatings((r: any) => ({ ...r, [key]: v }))}
                    style={{
                      minWidth: 28,
                      minHeight: 44,
                      borderRadius: 6,
                      fontSize: 10,
                      cursor: 'pointer',
                      color: 'var(--text, #fff)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: (testRatings[key] ?? 3) === v ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, color: 'var(--text, #fff)' }}>Δ веса за неделю, кг:</span>
          <DecimalDeltaInput
            value={testWeightDelta}
            min={-10}
            max={10}
            onCommit={setTestWeightDelta}
            style={{ ...IN, width: 70, minHeight: 48 }}
          />
          <button type="button"
            style={{
              ...BTN_GHOST,
              borderColor: 'var(--accent-purple, #a855f7)',
              color: 'var(--accent-purple, #a855f7)',
            }}
            onClick={handleRunTestPeakWeek}
          >
            💾 Сохранить тест
          </button>
        </div>
        {lastTest && (
          <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text, #fff)' }}>
            <div
              style={{
                fontWeight: 700,
                color:
                  lastTest.verdict === 'tested_ok'
                    ? 'var(--success, #4ade80)'
                    : lastTest.verdict === 'adjust'
                      ? 'var(--danger, #ef4444)'
                      : 'var(--warning, #fbbf24)',
              }}
            >
              {lastTest.verdict === 'tested_ok'
                ? '✅ Протокол подходит (strategy: tested)'
                : lastTest.verdict === 'adjust'
                  ? '⚠ Нужна коррекция'
                  : '🔶 Консервативный режим'}
            </div>
            <div style={{ color: 'var(--text, #fff)', marginTop: 2 }}>{lastTest.recommendation}</div>
            <div style={{ color: 'var(--accent-purple, #a78bfa)', marginTop: 4 }}>
              PRO рекомендация загрузки: <b>{recommendCarbStrategyFromTrial(lastTest)}</b> (spill→back, flat→front,
              волна→undulating)
            </div>
            <div style={{ color: 'var(--success, #4ade80)', marginTop: 2 }}>
              Доза trial: <b>{trialCarbDoseGPerKg(lastTest, prepPlan.category, prepPlan.sex)} г/кг</b> total за 36–48 ч
              (коридор{' '}
              {CATEGORY_PROFILES[prepPlan.category as BBContestCategory]?.carbTotalBudgetGPerKg?.join('–') ?? ''} г/кг)
              — применится к финальной пик-неделе через «Пересобрать и применить».
            </div>
            <div style={{ color: 'var(--info, #38bdf8)', marginTop: 2 }}>
              Live-adjust D-1:{' '}
              {
                liveAdjustForPeakDay(
                  lastTest.responses.fullness,
                  6 - lastTest.responses.waterRetention,
                  lastTest.responses.waterRetention,
                ).note
              }
            </div>
            {prepPlan.testPeakWeekId && (
              <div style={{ color: 'var(--text, #fff)', marginTop: 4 }}>
                Стратегия основной пик-недели: <b>{resolvePeakStrategy(prepPlan)}</b>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Безопасность — wizard 5 Preview */}
      <div style={{ display: contestWizard === 5 ? 'block' : 'none' }}>
        {prepPlan.safety.warnings.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            {prepPlan.safety.warnings.map((w: any, i: any) => (
              <div
                key={i}
                style={{
                  fontSize: 10,
                  color: w.startsWith('⛔') ? 'var(--danger, #ef4444)' : 'var(--danger, #f87171)',
                  marginTop: 2,
                }}
              >
                {w}
              </div>
            ))}
          </div>
        )}
        {prepPlan.safety.requiresReview && (
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger, #ef4444)', marginBottom: 6 }}>
            🩺 Требуется профессиональное сопровождение (противопоказания:{' '}
            {prepPlan.safety.contraindications.join(', ')}). Агрессивные режимы отключены.
          </div>
        )}

        {/* 🩸 RED-S-скрин (PRO-3 Э3) */}
        {(() => {
          const wLog = (() => {
            try {
              return getWeightLog();
            } catch {
              return [];
            }
          })();
          const latestW =
            wLog.length > 0
              ? Number((wLog[wLog.length - 1] as any)?.weightKg ?? (wLog[wLog.length - 1] as any)?.weight)
              : NaN;
          const curW = Number.isFinite(latestW) && latestW > 30 ? latestW : prepPlan.preparation.startingWeightKg;
          const bf = (prepPlan as any)?.preparation?.startingBodyFatPct ?? (prepPlan as any)?.bodyFatPct;
          const estLbm =
            Number.isFinite(Number(bf)) && Number(bf) > 2 && Number(bf) < 60
              ? Math.round(curW * (1 - Number(bf) / 100) * 10) / 10
              : Math.round(curW * (prepPlan.sex === 'female' ? 0.8 : 0.88) * 10) / 10;
          const ea = computeEA({
            intakeKcal: prepPlan.preparation.currentCalories,
            weightKg: curW,
            lbmKg: estLbm,
            isTrainingDay: true,
            trainDurationMin: 75,
            trainIntensity: 'medium',
            sex: prepPlan.sex,
          });
          const cat2 = calcRedsCAT2({
            ea: ea.ea,
            sex: prepPlan.sex,
            menstrualFlag:
              prepPlan.sex === 'female' && weeklyLog[weeklyLog.length - 1]?.cycle === 'absent' ? true : undefined,
          });
          return (
            <div
              data-bb="reds-screen"
              style={{
                marginBottom: 10,
                padding: 10,
                borderRadius: 10,
                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: cat2.color, marginBottom: 4 }}>
                🩸 RED-S-скрин (IOC CAT2): {ea.zoneLabel} · EA {ea.ea} ккал/кг FFM
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)' }}>{cat2.note}</div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>Выход: {cat2.returnToPlay}</div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
                Оценка по ккал подготовки ({prepPlan.preparation.currentCalories}) и тренировочному дню (~75 мин);
                точный EA — по факту рациона/кардио («🧬 Нагрузка» в питании).
                {cat2.light === 'red' || cat2.light === 'orange'
                  ? ' ⛔ До старта препа — консультация врача (цикл/кости/щитовидка).'
                  : ''}
              </div>
            </div>
          );
        })()}

        {/* 📋 Чек-лист шоу D-10…D-0 + live-adjust (Э5) */}
        {(() => {
          const items = buildShowChecklist(prepPlan.showDate);
          const done = items.filter((i) => showCheck[`${prepPlan.showDate}_${i.id}`]).length;
          const live = liveAdjustForPeakDay(liveFull, 6 - liveWater, liveWater);
          return (
            <div
              style={{
                marginBottom: 10,
                padding: 10,
                borderRadius: 10,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
                📋 Чек-лист шоу · {done}/{items.length}
              </div>
              {items.map((item) => {
                const key = `${prepPlan.showDate}_${item.id}`;
                const checked = !!showCheck[key];
                return (
                  <div key={item.id} style={{ padding: '2px 0' }}>
                    <BbToggleChip
                      checked={checked}
                      ariaLabel={item.label}
                      onChange={() => {
                        try {
                          setShowCheck(toggleShowChecklistItem(prepPlan.showDate, item.id));
                        } catch {
                          /* ignore */
                        }
                      }}
                      label={
                        <span style={{ textDecoration: checked ? 'line-through' : 'none' }}>
                          <b style={{ color: 'var(--warning, #fbbf24)' }}>
                            {item.dayOffset === 0 ? 'D-0' : `D-${item.dayOffset}`}
                          </b>
                          {' · '}
                          {item.date.slice(5).replace('-', '.')} · {item.label}
                          {item.detail && <span style={{ color: 'var(--text, #fff)' }}> — {item.detail}</span>}
                        </span>
                      }
                    />
                  </div>
                );
              })}
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--warn-soft, rgba(255,165,2,0.14))' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--warning, #fbbf24)', marginBottom: 4 }}>
                  🎯 Live-adjust (утро D-3…D-1 реальной пик-недели)
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    fontSize: 10,
                    color: 'var(--text, #fff)',
                  }}
                >
                  <span>Наполненность (1=плоско):</span>
                  <span style={{ display: 'flex', gap: 3 }}>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button type="button"
                        key={v}
                        onClick={() => setLiveFull(v)}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          fontSize: 10,
                          cursor: 'pointer',
                          color: 'var(--text, #fff)',
                          border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                          background: liveFull === v ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </span>
                  <span>Вода ушла (5=ушла):</span>
                  <span style={{ display: 'flex', gap: 3 }}>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button type="button"
                        key={v}
                        onClick={() => setLiveWater(v)}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          fontSize: 10,
                          cursor: 'pointer',
                          color: 'var(--text, #fff)',
                          border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                          background: liveWater === v ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: live.status === 'on_track' ? 'var(--success, #4ade80)' : 'var(--warning, #fbbf24)',
                    marginTop: 4,
                  }}
                >
                  {live.status === 'flat' ? '📉 ' : live.status === 'spill' ? '💧 ' : '✅ '}
                  {live.note}
                </div>
                <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--warn-soft, rgba(255,165,2,0.14))' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--warning, #fbbf24)', marginBottom: 4 }}>
                    🔄 Пересчёт load-дней по визуалу (остаток пик-недели)
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                    }}
                  >
                    {(
                      [
                        ['flat', '📉 Плоско'],
                        ['full', '✅ Норма'],
                        ['spill', '💧 Залило'],
                      ] as const
                    ).map(([v, label]) => (
                      <button type="button"
                        key={v}
                        onClick={() => {
                          setLiveVisual(v);
                          setRecarb(null);
                        }}
                        aria-pressed={liveVisual === v}
                        style={{
                          minHeight: 44,
                          padding: '6px 10px',
                          borderRadius: 8,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: liveVisual === v ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
                          border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                          background: liveVisual === v ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                    <button type="button"
                      data-bb="recarb-apply"
                      onClick={() => {
                        try {
                          const base = buildPeakWeek(
                            configFromPlan(prepPlan),
                            prepPlan.peakWeek.carbDoseGPerKg != null
                              ? { carbDoseGPerKg: prepPlan.peakWeek.carbDoseGPerKg }
                              : undefined,
                          );
                          const loads = base.filter((d) => d.phase.startsWith('load'));
                          const adj = recarbLoadFromVisual(loads, liveVisual);
                          setRecarb(
                            adj.map((d) => ({ day: d.day, phase: d.phaseLabel, carbsG: d.carbsG, kcal: d.kcal })),
                          );
                          const next = {
                            ...prepPlan,
                            updatedAt: new Date().toISOString(),
                            peakWeek: {
                              ...prepPlan.peakWeek,
                              visualAdjust: { visual: liveVisual, at: new Date().toISOString() },
                            },
                          };
                          savePrepToProfile(next, configFromPlan(next));
                          flash(
                            `🔄 Load-дни пересчитаны и сохранены в план (${liveVisual === 'flat' ? '+75г' : liveVisual === 'spill' ? '−100г' : 'без изменений'})`,
                          );
                        } catch {
                          flash('Не удалось пересчитать load-дни');
                        }
                      }}
                      style={{
                        minHeight: 44,
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                        color: 'var(--text, #fff)',
                        border: '1px solid var(--warning, #fbbf24)',
                        background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      }}
                    >
                      🔄 Пересчитать load-дни
                    </button>
                    {prepPlan.peakWeek.visualAdjust && (
                      <button type="button"
                        data-bb="recarb-reset"
                        onClick={() => {
                          try {
                            const next = {
                              ...prepPlan,
                              updatedAt: new Date().toISOString(),
                              peakWeek: { ...prepPlan.peakWeek, visualAdjust: undefined },
                            };
                            savePrepToProfile(next, configFromPlan(next));
                            setRecarb(null);
                            flash('↺ Пересчёт сброшен — базовый протокол');
                          } catch {
                            /* ignore */
                          }
                        }}
                        style={{
                          minHeight: 44,
                          padding: '6px 10px',
                          borderRadius: 8,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: 'var(--text, #fff)',
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          background: 'var(--surface-2, #181d26)',
                        }}
                      >
                        ↺ Сбросить пересчёт
                      </button>
                    )}
                  </div>
                  {(() => {
                    const va = prepPlan.peakWeek.visualAdjust;
                    const rows =
                      recarb && recarb.length > 0
                        ? recarb
                        : va && va.visual !== 'full'
                          ? (() => {
                              try {
                                const base = buildPeakWeek(
                                  configFromPlan(prepPlan),
                                  prepPlan.peakWeek.carbDoseGPerKg != null
                                    ? { carbDoseGPerKg: prepPlan.peakWeek.carbDoseGPerKg }
                                    : undefined,
                                );
                                return recarbLoadFromVisual(
                                  base.filter((d) => d.phase.startsWith('load')),
                                  va.visual,
                                ).map((d) => ({ day: d.day, phase: d.phaseLabel, carbsG: d.carbsG, kcal: d.kcal }));
                              } catch {
                                return null;
                              }
                            })()
                          : null;
                    if (!rows || rows.length === 0) return null;
                    return (
                      <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 6 }} data-bb="recarb-rows">
                        {rows.map((r: any) => (
                          <div key={r.day}>
                            Д{r.day} ({r.phase}): <b>{r.carbsG}г</b> · {r.kcal} ккал
                          </div>
                        ))}
                        <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2 }}>
                          Пересчёт сохранён в план и применяется к живым целям рациона на load-дни; дневник/рацион не
                          переписываются.
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 🧠 PRO-3 Э12: прайминг D-2/D-1 */}
        {prepApplied && builtPlan && (
          <div style={{ marginBottom: 10 }}>
            <button type="button"
              data-bb="peak-prime"
              onClick={() => {
                try {
                  const weeks = (builtPlan as any).weeks || [];
                  const already = weeks.some(
                    (w: any) =>
                      w.peakWeek &&
                      (w.sessions || []).some((s: any) => (s.exercises || []).some((e: any) => e.priming)),
                  );
                  if (already) {
                    flash('🧠 Прайминг уже добавлен в пик-неделю');
                    return;
                  }
                  const { plan: primed, added } = addPeakPriming(builtPlan as any, bbWorkMax || {});
                  if (added > 0) {
                    setBuiltPlan(primed as any);
                    flash(`🧠 Прайминг 3×3-5 @50-70% добавлен в ${ruCount(added, RU_SESSIONS_IN)} D-2/D-1`);
                  } else flash('Пик-неделя не найдена — сначала соберите/примените prep');
                } catch {
                  flash('Не удалось добавить прайминг');
                }
              }}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
                color: 'var(--text, #fff)',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              }}
            >
              🧠 Прайминг D-2/D-1 (3×3-5 @50-70%)
            </button>
            <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 4 }}>
              Лёгкая CNS-активация на последних сессиях перед сценой (50–70% 1RM, RIR 3, без утомления) — не новые
              упражнения. Действие не сохраняется автоматически — сохраните план.
            </div>
          </div>
        )}

        {/* 🩺 Мед-процесс подготовки (Э6) */}
        <CollapsibleCard title="🩺 Мед-процесс подготовки · анализы и мониторинг" badge="не назначения">
          <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginBottom: 6 }}>
            ⚠ Медицинский чек-лист и мониторинг, НЕ назначения. Процедуры/анализы — только под контролем врача.
          </div>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', margin: '6px 0 4px' }}>
            🧪 Панель анализов к шоу
          </div>
          {PREP_LAB_PANEL.map((item) => {
            const contra = prepPlan.safety.contraindications.join(' ').toLowerCase();
            const hot =
              (contra.includes('kidney') && /почк|eGFR|ОАМ/i.test(item.name)) ||
              ((contra.includes('heart') || contra.includes('hypertension') || contra.includes('hyper')) &&
                /кардио|ЭКГ|АД/i.test(item.name + item.why)) ||
              /электролит|гипонатрием/i.test(item.name + item.why);
            return (
              <div
                key={item.name}
                style={{
                  fontSize: 10,
                  color: 'var(--text, #fff)',
                  padding: '4px 6px',
                  marginBottom: 3,
                  borderRadius: 6,
                  background: hot ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2, #181d26)',
                  border: hot ? '1px solid var(--danger-soft, rgba(255,71,87,0.14))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <b>{item.name}</b> <span style={{ color: 'var(--text, #fff)' }}>· {item.when}</span>
                <div style={{ color: 'var(--text, #fff)' }}>{item.why}</div>
              </div>
            );
          })}
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', margin: '8px 0 4px' }}>
            👨‍⚕️ Процедуры — только по назначению врача
          </div>
          {PREP_PROCEDURES.map((p) => (
            <div
              key={p.id}
              style={{
                fontSize: 10,
                color: 'var(--text, #fff)',
                padding: '4px 6px',
                marginBottom: 3,
                borderRadius: 6,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <b>{p.name}</b>{' '}
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: 'var(--warning, #fbbf24)',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                  borderRadius: 999,
                  padding: '0 6px',
                }}
              >
                👨‍⚕️ Только врач
              </span>
              <div>{p.indication}</div>
              <div style={{ color: 'var(--danger, #f87171)' }}>{p.warning}</div>
            </div>
          ))}
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', margin: '8px 0 4px' }}>
            💧 Гидратация
          </div>
          {PREP_HYDRATION_GUIDELINES.map((g, i) => (
            <div key={i} style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 2 }}>
              • {g}
            </div>
          ))}
        </CollapsibleCard>

        {/* Дневные цели питания на сегодня */}
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #22c55e)', marginBottom: 4 }}>
          🍽 Питание на сегодня
        </div>
        {(() => {
          const w = prepPlan.preparation.startingWeightKg;
          const base = {
            kcal: prepPlan.preparation.currentCalories,
            proteinG: Math.round(w * 2.2),
            fatG: Math.max(30, Math.round(w * (prepPlan.sex === 'female' ? 0.8 : 0.6))),
            carbsG: 0,
            waterMl: 3000,
            sodiumMg: 2800,
          };
          const t = nutritionTargetsForPrepDate(today, prepPlan, base);
          return (
            <div
              style={{
                fontSize: 11,
                color: 'var(--text, #fff)',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                padding: 10,
                borderRadius: 8,
                border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
              }}
            >
              <div>
                <b>{t.kcal} ккал</b> · Б {t.proteinG} г · У {t.carbsG} г · Ж {t.fatG} г · 💧{' '}
                {(t.waterMl / 1000).toFixed(1)} л · Na {t.sodiumMg} мг {t.phaseLabel ? `· ${t.phaseLabel}` : ''}
              </div>
              {t.note && <div style={{ color: 'var(--text, #fff)', marginTop: 4 }}>{t.note}</div>}
              <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text, #fff)' }}>
                План отделён от факта: цели переносятся в «Планировщик питания» → дневник сохраняет только фактическое
                питание.
              </div>
            </div>
          );
        })()}

        {/* PRO-4: коуч-проверка, лабы-чекпоинт, emergency */}
        <ShowCoachCard plan={prepPlan ?? null} />
        <PrepLabsCard planId={prepPlan?.id ?? ''} showDate={prepPlan?.showDate ?? ''} />
        <ShowDayEmergencyCard />
      </div>

      {/* <</TrialSafety>> */}
    </>
  );
};

/** D — адаптация по весу + таймлайн Show Day + контроль готовности + post-show + diff + история + экспорт. */
export const BbContestPrepPost: React.FC<{ ctx: BbContestPrepCtx }> = ({ ctx }) => {
  const {
    PREP_CHECKIN_ITEMS,
    buildContestPrepConfig,
    builtPlan,
    flash,
    handleApplyWeightAdjustment,
    handleExportCheckinsCsv,
    handleExportPrepIcs,
    handleExportPrepJson,
    handleExportWeeklyReport,
    handleExtendPrep,
    handlePrintPrepSummary,
    postLogCycle,
    postLogHunger,
    postLogSleep,
    postLogStrength,
    postLogTick,
    postLogWeek,
    postLogWeight,
    prepApplied,
    prepBasePlan,
    prepCheckin,
    prepCheckinDone,
    prepPlan,
    savePrepToProfile,
    setPostLogCycle,
    setPostLogHunger,
    setPostLogSleep,
    setPostLogStrength,
    setPostLogTick,
    setPostLogWeek,
    setPostLogWeight,
    setPrepPlan,
    setStep,
    togglePrepCheckin,
    weightAdvice,
  } = ctx;
  return (
    <>
      {/* <<Post>> */}
      {/* ⚖️ Адаптация подготовки по весу */}
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 4 }}>
          ⚖️ Адаптация по весу (среднее за 7 дней)
        </div>
        {weightAdvice && (
          <div
            style={{
              background: 'var(--info-soft, rgba(56,189,248,0.14))',
              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
              borderRadius: 8,
              padding: 10,
              fontSize: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ color: 'var(--text, #fff)' }}>
                Последний вес: <b style={{ color: 'var(--text, #fff)' }}>{weightAdvice.lastWeight ?? '—'} кг</b>
                {weightAdvice.lastDate ? ` (${weightAdvice.lastDate})` : ''}
              </span>
              {weightAdvice.delta7d != null && (
                <span style={{ color: 'var(--text, #fff)' }}>
                  Δ7д:{' '}
                  <b
                    style={{ color: weightAdvice.delta7d < 0 ? 'var(--success, #4ade80)' : 'var(--warning, #fbbf24)' }}
                  >
                    {weightAdvice.delta7d > 0 ? '+' : ''}
                    {weightAdvice.delta7d.toFixed(2)} кг
                  </b>
                </span>
              )}
              {weightAdvice.delta14d != null && (
                <span style={{ color: 'var(--text, #fff)' }}>
                  Δ14д:{' '}
                  <b
                    style={{ color: weightAdvice.delta14d < 0 ? 'var(--success, #4ade80)' : 'var(--warning, #fbbf24)' }}
                  >
                    {weightAdvice.delta14d > 0 ? '+' : ''}
                    {weightAdvice.delta14d.toFixed(2)} кг
                  </b>
                </span>
              )}
              {weightAdvice.weeklyRatePct != null && (
                <span style={{ color: 'var(--text, #fff)' }}>
                  Темп: <b style={{ color: 'var(--text, #fff)' }}>{weightAdvice.weeklyRatePct.toFixed(2)}%/нед</b> (цель{' '}
                  {weightAdvice.targetRatePctPerWeek}%/нед)
                </span>
              )}
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontWeight: 700,
                  background:
                    weightAdvice.status === 'on_track'
                      ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                      : weightAdvice.status === 'no_data'
                        ? 'var(--border-subtle, rgba(255,255,255,0.08))'
                        : weightAdvice.status === 'too_fast'
                          ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                          : weightAdvice.status === 'taper'
                            ? 'var(--surface-2, #181d26)'
                            : 'var(--warn-soft, rgba(255,165,2,0.14))',
                  color:
                    weightAdvice.status === 'on_track'
                      ? 'var(--success, #4ade80)'
                      : weightAdvice.status === 'no_data'
                        ? 'var(--text, #fff)'
                        : weightAdvice.status === 'too_fast'
                          ? 'var(--danger, #ef4444)'
                          : weightAdvice.status === 'taper'
                            ? 'var(--accent-purple, #a855f7)'
                            : 'var(--warning, #fbbf24)',
                }}
              >
                {weightAdvice.status === 'on_track'
                  ? '✓ По графику'
                  : weightAdvice.status === 'no_data'
                    ? 'Мало данных'
                    : weightAdvice.status === 'too_fast'
                      ? '⚠ Быстрее цели'
                      : weightAdvice.status === 'taper'
                        ? '🛑 Taper'
                        : '🔶 Плато/медленно'}
              </span>
              {weightAdvice.measurements > 0 && (
                <span style={{ color: 'var(--text, #fff)' }}>замеров 14д: {weightAdvice.measurements}</span>
              )}
            </div>
            {weightAdvice.progressToTargetPct != null && (
              <div style={{ marginTop: 6 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    color: 'var(--text, #fff)',
                    marginBottom: 2,
                  }}
                >
                  <span>Прогресс к целевому весу</span>
                  <span>{Math.min(100, Math.max(0, weightAdvice.progressToTargetPct))}%</span>
                </div>
                <div style={{ height: 5, borderRadius: 3, background: 'var(--surface-2, #181d26)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(0, weightAdvice.progressToTargetPct))}%`,
                      height: '100%',
                      borderRadius: 3,
                      background: 'var(--accent, #00e68a)',
                    }}
                  />
                </div>
              </div>
            )}
            <div style={{ color: 'var(--text, #fff)', marginTop: 6, lineHeight: 1.45 }}>
              {weightAdvice.recommendation}
            </div>
            {(weightAdvice.adjustCalories !== 0 || weightAdvice.adjustCardioMin !== 0) && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {weightAdvice.adjustCalories !== 0 && (
                  <button type="button"
                    style={{ ...BTN_GHOST, borderColor: 'var(--info, #60a5fa)', color: 'var(--info, #60a5fa)' }}
                    onClick={() => handleApplyWeightAdjustment(weightAdvice.adjustCalories, 0)}
                  >
                    {weightAdvice.adjustCalories > 0 ? '➕' : '➖'} Применить калории{' '}
                    {weightAdvice.adjustCalories > 0 ? '+' : ''}
                    {weightAdvice.adjustCalories} ккал
                  </button>
                )}
                {weightAdvice.adjustCardioMin !== 0 && (
                  <button type="button"
                    style={{ ...BTN_GHOST, borderColor: 'var(--success, #34d399)', color: 'var(--success, #34d399)' }}
                    onClick={() => handleApplyWeightAdjustment(0, weightAdvice.adjustCardioMin)}
                  >
                    {weightAdvice.adjustCardioMin > 0 ? '➕' : '➖'} Кардио{' '}
                    {weightAdvice.adjustCardioMin > 0 ? '+' : ''}
                    {weightAdvice.adjustCardioMin} мин/нед
                  </button>
                )}
                <span style={{ fontSize: 10, color: 'var(--text, #fff)', alignSelf: 'center' }}>
                  Одна переменная за раз · эффект оценивать через 5–7 дней
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 🎬 Таймлайн Show Day */}
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #fbbf24)', marginBottom: 4 }}>
          🎬 Таймлайн Show Day
        </div>
        <div
          style={{
            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
            border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
            borderRadius: 8,
            padding: 8,
          }}
        >
          {buildShowTimeline(configFromPlan(prepPlan)).map((t, i) => (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '80px 1fr',
                gap: 8,
                padding: '4px 0',
                borderBottom:
                  i < buildShowTimeline(configFromPlan(prepPlan)).length - 1
                    ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
                    : 'none',
                fontSize: 10,
              }}
            >
              <span style={{ color: 'var(--warning, #fbbf24)', fontWeight: 700 }}>{t.time}</span>
              <span style={{ color: 'var(--text, #fff)' }}>
                <b>{t.action}</b> — {t.detail}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 📋 Контроль готовности (чек-лист дня) */}
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #4ade80)', marginBottom: 4 }}>
          📋 Контроль готовности · {isoToday()} · {prepCheckinDone}/{PREP_CHECKIN_ITEMS.length}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PREP_CHECKIN_ITEMS.map((label: any, i: any) => {
            const checked = !!prepCheckin[`${isoToday()}_${i}`];
            return (
              <button type="button"
                key={label}
                onClick={() => togglePrepCheckin(i)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 999,
                  fontSize: 10,
                  cursor: 'pointer',
                  background: checked ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  border: checked ? '1px solid var(--accent-soft, rgba(0,230,138,0.14))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: checked ? 'var(--success, #4ade80)' : 'var(--text, #fff)',
                }}
              >
                {checked ? '✓ ' : ''}
                {label}
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
          Контрольные показатели подготовки (раздел 3.1): вес по среднему 7 дней, сон, выполнение, шаги/кардио,
          пищеварение, визуальная форма.
        </div>
      </div>

      {/* 🔄 Post-show: восстановление после шоу */}
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #22c55e)', marginBottom: 4 }}>
          🔄 Post-show (восстановление после шоу)
        </div>
        {(() => {
          const post = buildPostShowPlan(prepPlan);
          return (
            <div
              style={{
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                borderRadius: 8,
                padding: 10,
                fontSize: 10,
              }}
            >
              <div style={{ color: 'var(--text, #fff)', marginBottom: 4 }}>
                <b>{post.kcal} ккал</b> (поддержание) · Б {post.proteinG} г · 💧 {post.waterLiters} л стабильно ·{' '}
                {ruCount(post.durationDays, RU_DAYS)}
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                {(
                  [
                    ['recovery', '🔄 Recovery — сразу maintenance', 'гормоны/RMR/сон быстрее, regain 10–15% (дефолт)'],
                    ['reverse', '🐢 Reverse — +100/нед', 'RCT: не лучше, отсев выше (Silva 2025) — только осознанно'],
                  ] as const
                ).map(([track, label, sub]) => {
                  const active = (prepPlan.postShowTrack ?? 'recovery') === track;
                  return (
                    <button type="button"
                      key={track}
                      onClick={() => {
                        const next = { ...prepPlan, postShowTrack: track, updatedAt: new Date().toISOString() };
                        setPrepPlan(next);
                        try {
                          savePrepToProfile(next, buildContestPrepConfig());
                        } catch {
                          /* ignore */
                        }
                        flash(
                          track === 'recovery'
                            ? '🔄 Recovery-трек: сразу к maintenance'
                            : '🐢 Reverse-трек: медленно +100/нед',
                        );
                      }}
                      aria-pressed={active}
                      style={{
                        flex: 1,
                        minHeight: 56,
                        borderRadius: 10,
                        padding: '6px 8px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 10,
                        fontWeight: 800,
                        color: active ? 'var(--success, #4ade80)' : 'var(--text, #fff)',
                        background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                        border: active ? '1px solid var(--success, #22c55e)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      {label}
                      <span
                        style={{
                          display: 'block',
                          fontSize: 10,
                          fontWeight: 400,
                          color: 'var(--text, #fff)',
                          marginTop: 2,
                        }}
                      >
                        {sub}
                      </span>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const curve = activePostShowCurve(prepPlan);
                const w0 = prepPlan.preparation.startingWeightKg;
                const track = prepPlan.postShowTrack ?? 'recovery';
                return (
                  <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 4 }}>
                    {track === 'reverse' ? 'Reverse' : 'Recovery'}-кривая:{' '}
                    {curve.map((wk) => `${wk.week}н ${wk.kcal}`).join(' → ')} ккал · regain-цель +10–15% веса сцены (~
                    {Math.round(w0 * 1.1)}–{Math.round(w0 * 1.15)} кг при сцене {w0} кг)
                  </div>
                );
              })()}
              {(() => {
                try {
                  const wlog = getWeightLog().map((e) => ({ date: e.date, weight: e.weight }));
                  const p = postShowRecoveryProgress(prepPlan, wlog);
                  if (p.status === 'not_started') return null;
                  const color =
                    p.status === 'on_track'
                      ? 'var(--success, #4ade80)'
                      : p.status === 'faster'
                        ? 'var(--info, #60a5fa)'
                        : p.status === 'slower'
                          ? 'var(--warning, #fbbf24)'
                          : 'var(--text, #fff)';
                  return (
                    <div data-bb="postshow-progress" style={{ fontSize: 10, color, marginBottom: 4 }}>
                      📊 Нед {Math.max(0, p.weeksElapsed)} после шоу: факт{' '}
                      {p.actualRegainPct != null ? `+${p.actualRegainPct}%` : '—'} / цель {p.targetRegainPct}%
                      {p.stageWeightKg
                        ? ` · сцена ${p.stageWeightKg} кг${p.latestWeightKg ? ` → ${p.latestWeightKg} кг` : ''}`
                        : ''}
                      . {p.advice}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 4 }}>
                ⏳ Восстановление — активная фаза 1–6 мес: ориентир regain 10–15% и маркеры (сон ≥7 ч, голод ≤3,
                цикл/либидо, сила ≥95%). Новый преп — только после восстановления (Buechel 2026; AUT 2026).
              </div>
              {post.notes.map((n, i) => (
                <div key={`n${i}`} style={{ color: 'var(--text, #fff)', marginTop: 2 }}>
                  • {n}
                </div>
              ))}
              <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text, #fff)' }}>🏋️ {post.training.join(' ')}</div>
              <div style={{ marginTop: 4, color: 'var(--info, #38bdf8)' }}>⚖️ {post.weightCheck}</div>
            </div>
          );
        })()}
      </div>

      {/* PRO-2 P6: лог восстановления post-show */}
      {(() => {
        void postLogTick;
        const entries = getPostShowLog(prepPlan.id);
        const last = entries[entries.length - 1];
        const markers = postShowRecoveryMarkers(last ?? null, prepPlan.preparation.startingWeightKg);
        const markRow: Array<[string, boolean]> = [
          ['Вес +10%', markers.weightRegained],
          ['Сон ≥7ч', markers.sleepOk],
          ['Голод ≤3', markers.hungerOk],
          ['Цикл/гормоны', markers.cycleOk],
          ['Сила ≥95%', markers.strengthOk],
        ];
        return (
          <div
            style={{
              marginTop: 10,
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
              borderRadius: 8,
              padding: 10,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #4ade80)', marginBottom: 4 }}>
              🔄 Восстановление · {markers.recoveredCount}/5 {markers.allRecovered ? '— восстановлены ✅' : ''}
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
              {markRow.map(([label, ok]) => (
                <span
                  key={label}
                  style={{
                    fontSize: 10,
                    color: 'var(--text, #fff)',
                    background: ok ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    border: ok ? '1px solid var(--success, #22c55e)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 999,
                    padding: '3px 8px',
                  }}
                >
                  {ok ? '✓ ' : ''}
                  {label}
                </span>
              ))}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                fontSize: 10,
                color: 'var(--text, #fff)',
                marginBottom: 6,
              }}
            >
              <span>Нед:</span>
              <button type="button" style={BTN_GHOST} onClick={() => setPostLogWeek((w: any) => Math.max(1, w - 1))}>
                −
              </button>
              <b style={{ minWidth: 18, textAlign: 'center' }}>{postLogWeek}</b>
              <button type="button" style={BTN_GHOST} onClick={() => setPostLogWeek((w: any) => Math.min(12, w + 1))}>
                +
              </button>
              <input
                type="number"
                step={0.1}
                placeholder="Вес кг"
                value={postLogWeight}
                onChange={(e) => setPostLogWeight(e.target.value)}
                style={{ ...IN, width: 74, minHeight: 48 }}
              />
              <input
                type="number"
                step={0.5}
                placeholder="Сон ч"
                value={postLogSleep}
                onChange={(e) => setPostLogSleep(e.target.value)}
                style={{ ...IN, width: 64, minHeight: 48 }}
              />
              <span>Голод:</span>
              <span style={{ display: 'flex', gap: 3 }}>
                {[1, 2, 3, 4, 5].map((v) => (
                  <button type="button"
                    key={v}
                    onClick={() => setPostLogHunger(v)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      fontSize: 10,
                      cursor: 'pointer',
                      color: 'var(--text, #fff)',
                      border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                      background: postLogHunger === v ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    }}
                  >
                    {v}
                  </button>
                ))}
              </span>
              <PopupSelect
                label="Цикл"
                value={postLogCycle}
                onChange={(v) => setPostLogCycle(v as typeof postLogCycle)}
                options={[
                  { id: 'na', label: 'М — н/п' },
                  { id: 'restored', label: 'Цикл вернулся' },
                  { id: 'irregular', label: 'Нерегулярно' },
                  { id: 'absent', label: 'Нет цикла' },
                ]}
              />
              <input
                type="number"
                step={1}
                placeholder="Сила %"
                value={postLogStrength}
                onChange={(e) => setPostLogStrength(e.target.value)}
                style={{ ...IN, width: 64, minHeight: 48 }}
              />
              <button type="button"
                style={{ ...BTN_GHOST, borderColor: 'var(--success, #22c55e)', color: 'var(--success, #4ade80)' }}
                onClick={() => {
                  savePostShowEntry(prepPlan.id, {
                    week: postLogWeek as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12,
                    dateIso: isoToday(),
                    weightKg: parseFloat(postLogWeight) || undefined,
                    sleepH: parseFloat(postLogSleep) || undefined,
                    hunger1_5: postLogHunger,
                    cycle: postLogCycle,
                    strengthReturnPct: parseFloat(postLogStrength) || undefined,
                  });
                  setPostLogTick((t: any) => t + 1);
                  setPostLogWeight('');
                  setPostLogSleep('');
                  setPostLogStrength('');
                  flash(`🔄 Запись нед ${postLogWeek} сохранена`);
                }}
              >
                💾 Сохранить нед {postLogWeek}
              </button>
            </div>
            {entries.length > 0 && (
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 4 }}>
                {entries.map((e) => (
                  <span key={e.week} style={{ marginRight: 8 }}>
                    Н{e.week}: {e.weightKg ? `${e.weightKg} кг` : '—'}
                    <button type="button"
                      onClick={() => {
                        removePostShowEntry(prepPlan.id, e.week);
                        setPostLogTick((t: any) => t + 1);
                      }}
                      style={{
                        marginLeft: 3,
                        color: 'var(--danger, #f87171)',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: 10,
                      }}
                      aria-label={`Удалить запись недели ${e.week}`}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div
              style={{
                fontSize: 10,
                color: 'var(--text, #fff)',
                borderTop: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                paddingTop: 6,
              }}
            >
              {postShowComedownNotes().map((n, i) => (
                <div key={i} style={{ marginTop: 2 }}>
                  • {n}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 🔎 Сравнение до/после */}
      {prepApplied &&
        builtPlan &&
        prepBasePlan &&
        (() => {
          const weekSets = (p: any, i: number) => {
            const w = p.weeks[i];
            if (!w) return null;
            return w.sessions.reduce(
              (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (e.sets || 0), 0),
              0,
            );
          };
          const weekRir = (p: any, i: number) => {
            const w = p.weeks[i];
            if (!w) return null;
            const rirs = w.sessions.flatMap((s: any) => s.exercises.map((e: any) => e.rir ?? 3));
            return rirs.length ? Math.min(...rirs) : null;
          };
          const rows = builtPlan.weeks.map((w: any, i: number) => {
            const before = weekSets(prepBasePlan, i);
            const after = weekSets(builtPlan, i);
            const rirB = weekRir(prepBasePlan, i);
            const rirA = weekRir(builtPlan, i);
            const changed = before != null && after != null && (before !== after || rirB !== rirA);
            const cp = (w as any).contestPhase as PrepPhaseKey | undefined;
            return { week: (w as any).week, cp, before, after, rirB, rirA, changed };
          });
          const changedCount = rows.filter((r: any) => r.changed).length;
          return (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #fff)', marginBottom: 4 }}>
                🔎 Сравнение до/после {changedCount > 0 ? `· изменено недель: ${changedCount}` : '· изменений нет'}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 520 }}>
                  <thead>
                    <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                      <th style={{ padding: '4px 6px' }}>Нед</th>
                      <th style={{ padding: '4px 6px' }}>Фаза</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Сетов до</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Сетов после</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>RIR до</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>RIR после</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r: any) => {
                      const bg = !r.changed
                        ? 'transparent'
                        : r.cp === 'preparation'
                          ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                          : r.cp === 'final_preparation'
                            ? 'var(--surface-2, #181d26)'
                            : r.cp === 'taper'
                              ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                              : 'var(--accent-soft, rgba(0,230,138,0.14))';
                      return (
                        <tr key={r.week} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: bg }}>
                          <td style={{ padding: '4px 6px', fontWeight: 700 }}>{r.week}</td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: PREP_PHASE_COLORS[(r.cp ?? 'preparation') as PrepPhaseKey] ?? 'var(--text, #fff)',
                            }}
                          >
                            {r.cp === 'preparation'
                              ? '🏁 Подготовка'
                              : r.cp === 'final_preparation'
                                ? 'Финальная'
                                : r.cp === 'taper'
                                  ? '📉 Тапер'
                                  : '🎭 Пик'}
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'right', color: 'var(--text, #fff)' }}>
                            {r.before ?? '—'}
                          </td>
                          <td
                            style={{
                              padding: '4px 6px',
                              textAlign: 'right',
                              fontWeight: r.changed ? 800 : 400,
                              color: r.changed ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
                            }}
                          >
                            {r.after ?? '—'}
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'right', color: 'var(--text, #fff)' }}>
                            {r.rirB ?? '—'}
                          </td>
                          <td
                            style={{
                              padding: '4px 6px',
                              textAlign: 'right',
                              fontWeight: r.changed ? 800 : 400,
                              color: r.changed ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
                            }}
                          >
                            {r.rirA ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 3 }}>
                Зелёный — подготовка (режим RIR 1–3), фиолетовый — финальная (×0.9), оранжевый — taper (объём ↓, вес
                сохранён), розовый — пик-неделя.
              </div>
            </div>
          );
        })()}

      {/* 📝 История корректировок */}
      {(prepPlan.adjustments?.length ?? 0) > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 4 }}>
            📝 История корректировок
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 420 }}>
              <thead>
                <tr style={{ color: 'var(--text, #fff)', textAlign: 'left' }}>
                  <th style={{ padding: '4px 6px' }}>Дата</th>
                  <th style={{ padding: '4px 6px', textAlign: 'right' }}>Ккал</th>
                  <th style={{ padding: '4px 6px', textAlign: 'right' }}>Кардио</th>
                  <th style={{ padding: '4px 6px' }}>Статус</th>
                  <th style={{ padding: '4px 6px' }}>Причина</th>
                </tr>
              </thead>
              <tbody>
                {[...(prepPlan.adjustments ?? [])].reverse().map((a, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                    <td style={{ padding: '4px 6px' }}>{a.date}</td>
                    <td
                      style={{
                        padding: '4px 6px',
                        textAlign: 'right',
                        color:
                          a.caloriesDelta !== 0
                            ? a.caloriesDelta > 0
                              ? 'var(--success, #4ade80)'
                              : 'var(--danger, #f87171)'
                            : 'var(--text, #fff)',
                      }}
                    >
                      {a.caloriesDelta > 0 ? '+' : ''}
                      {a.caloriesDelta}
                    </td>
                    <td
                      style={{
                        padding: '4px 6px',
                        textAlign: 'right',
                        color:
                          a.cardioDelta !== 0
                            ? a.cardioDelta > 0
                              ? 'var(--success, #4ade80)'
                              : 'var(--danger, #f87171)'
                            : 'var(--text, #fff)',
                      }}
                    >
                      {a.cardioDelta > 0 ? '+' : ''}
                      {a.cardioDelta}
                    </td>
                    <td style={{ padding: '4px 6px', color: 'var(--text, #fff)' }}>{a.weightStatus}</td>
                    <td style={{ padding: '4px 6px', color: 'var(--text, #fff)', fontSize: 10 }}>{a.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" style={BTN_GHOST} onClick={() => handleExtendPrep(1)}>
          ➕ Неделя подготовки
        </button>
        <button type="button" style={BTN_GHOST} onClick={() => handleExtendPrep(-1)}>
          ➖ Неделя подготовки
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--success, #22c55e)', color: 'var(--success, #22c55e)' }}
          onClick={handlePrintPrepSummary}
        >
          🖨 Сводка prep (PDF)
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--info, #60a5fa)', color: 'var(--info, #60a5fa)' }}
          onClick={handleExportPrepIcs}
        >
          📅 Фазы (.ics)
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--accent-purple, #a78bfa)', color: 'var(--accent-purple, #a78bfa)' }}
          onClick={handleExportPrepJson}
        >
          📥 JSON тренеру
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--warning, #f59e0b)', color: 'var(--warning, #f59e0b)' }}
          onClick={handleExportWeeklyReport}
        >
          📥 Отчёт тренеру
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--warning, #f59e0b)', color: 'var(--warning, #f59e0b)' }}
          onClick={handleExportCheckinsCsv}
        >
          📥 Чек-ины (CSV)
        </button>
        <button type="button"
          style={{ ...BTN_GHOST, borderColor: 'var(--accent-pink, #ec4899)', color: 'var(--accent-pink, #ec4899)' }}
          onClick={() => setStep('adjust')}
        >
          ← К коррекции плана
        </button>
        {prepApplied && (
          <span style={{ fontSize: 10, color: 'var(--success, #4ade80)', alignSelf: 'center' }}>
            ✓ Применено к плану
          </span>
        )}
      </div>
      {/* <</Post>> */}
    </>
  );
};
