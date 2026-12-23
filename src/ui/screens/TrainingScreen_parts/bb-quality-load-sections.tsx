/**
 * bb-quality-load-sections.tsx — под-секции блока «🏋️ Тренировочная нагрузка плана»
 * (шаг «Качество» ББ-авто), вынесенные из god-component `BbAutoConstructor.tsx`
 * (§4.3 остаток: train-load блок `renderQuality` режется 3 под-секциями — перенос
 * 1-в-1, логика/тексты/стили не менялись). В конструкторе остаются только
 * toggle-обёртка блока и низ шага (кнопки/actions).
 *
 * Общий контекст плана — `BbQualityLoadCtx` (плоский снимок plan-basis, чтобы
 * каждая под-секция не тянула 20+ отдельных props; решение §4.3 «через контекст-объект»).
 */
import React from 'react';
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import type { BBRankedPattern } from '../../../engines/bb/bb-selector.engine';
import type { PED, PEDAdaptation } from '../../../engines/bb/bb-ped-adaptation.engine';
import type { SessionMethodology } from '../../../engines/bb/bb-session-order.engine';
import type { LoadStrategy, DeloadType } from '../../../engines/bb/bb-autocoach.engine';
import { DELOAD_PROTOCOLS, detectGarbageVolume } from '../../../engines/bb/bb-autocoach.engine';
import { methodologySpecFor } from '../../../engines/bb/bb-methodology-spec';
import { aggregateBBVolume } from '../../../engines/bb/bb-volume.engine';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { volumeRecommendation, VOLUME_STATUS_META } from './volume-recommendation';
import { getPhaseConfig } from '../../../engines/periodization';
import { CollapsibleCard, weekPhaseOf, type BBPhase } from './bb-auto-constructor-shared';
import { CARD, SMALL } from './training-ui';
import { PHASE_COLORS, PHASE_LABELS } from './PlanOutput';
import { VolumeByWeekChart, RirDriftChart, type WeekVolume, type RirRecord } from './PlanCharts';
import { MesocycleProgressionCard } from './MesocycleProgressionCard';
import type { InjurySelectEntry } from './InjurySelectCard';
import type { calcBBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import { ruCount, RU_MUSCLES, RU_SETS } from '../../../engines/ru-plural';

const QL_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Опытный',
  enhanced: 'На курсе (PED)',
};
const QL_GOAL_RU: Record<string, string> = {
  mass: 'Масса',
  cut: 'Сушка',
  recomp: 'Рекомпозиция',
  maintenance: 'Поддержание',
  strength_mass: 'Сила + Масса',
  hypertrophy: 'Гипертрофия',
  strength: 'Сила',
};
const QL_FOCUS_RU: Record<string, string> = {
  strength: 'силовой',
  hypertrophy: 'гипертрофийный',
  endurance: 'выносливостный',
};
const QL_VOL_GOAL_RU: Record<string, string> = {
  mev: 'MEV (минимум)',
  mav: 'MAV (средний)',
  mrv: 'MRV (максимум)',
  standard: 'стандартный',
  high: 'объёмный',
  cut: 'удержание (сушка)',
};
const QL_STRAT_RU: Record<string, string> = {
  double_progression: 'двойная прогрессия',
  load_pct: 'линейная (% веса)',
  rir: 'по RIR',
};
const QL_DELOAD_RU: Record<string, string> = {
  pump: 'памповая',
  volume: 'объёмная (−сетов)',
  intensity: 'силовая (−веса)',
  full: 'полная разгрузка',
  active_rest: 'активный отдых',
  taper: 'подводка',
};
const QL_MOBILITY_RU: Record<string, string> = {
  shoulder: 'Плечи',
  hip: 'Таз',
  ankle: 'Голеностоп',
  lower_back: 'Поясница',
  wrist: 'Запястья',
};
const QL_EQUIP_RU: Record<string, string> = {
  barbell: 'штанга',
  dumbbell: 'гантели',
  cables: 'блоки/кроссовер',
  machine: 'тренажёры',
  smith: 'Смит',
  kettlebell: 'гири',
  bodyweight: 'свой вес',
  bands: 'резинки',
  pullup_bar: 'турник',
  dip_bars: 'брусья',
  bench: 'скамья',
  ez_bar: 'EZ-гриф',
};
const qlMuscle = (m: string): string => (MUSCLE_LABEL_RU as Record<string, string>)[m] || m;

/** Структурный срез quality-объекта конструктора (поля — как их читает train-load блок;
 *  «any» намеренно: форма внутри god-object, контекстная типизация картбека рекомендаций сохранена). */
export interface BbQualityLoadView {
  viewVolume: any;
  viewPro: any;
  viewTag: any;
  proLabel: any;
  mode: any;
  perWeek: any;
  selVolume: any;
  selPro: any;
  recommendations: string[];
}

export interface BbQualityLoadCtx {
  /** Понедельная оценка качества (quality useMemo конструктора; форма богатая — как в god-component). */
  quality: BbQualityLoadView;
  builtPlan: BBPlan;
  metrics: NonNullable<ReturnType<typeof calcBBPlanMetrics>>;
  ranked: BBRankedPattern[];
  bestSplit: BBRankedPattern | undefined;
  bbLevel: string;
  bbGoal: string;
  bbTrainingFocus: 'strength' | 'hypertrophy' | 'endurance';
  bbMethodology: SessionMethodology;
  bbVolGoal: string;
  trainingVolumeMode: 'standard' | 'high';
  loadStrategy: LoadStrategy;
  pedAdapt: PEDAdaptation;
  peds: PED[];
  weakPoints: string[];
  injuries: InjurySelectEntry[];
  mobilityRestrictions: string[];
  bbEquipment: string[];
  specTargets: string[];
  bbDays: number;
  bbTrainingYears: number;
  specializationMode: boolean;
  /** Единый ACWR недели (из селектора). */
  ratio: any;
}

export interface BbQualityLoadOverviewProps {
  ctx: BbQualityLoadCtx;
  qualityWeek: number | 'avg';
  setQualityWeek: React.Dispatch<React.SetStateAction<number | 'avg'>>;
  bbWeekSel: number;
  setBbWeekSel: React.Dispatch<React.SetStateAction<number>>;
  autoDeload: boolean;
  deloadType: DeloadType;
}

/** A — «Общая информация» + «Качество понедельно» + «Общие сведения» + «Фаза (факт)». */
export const BbQualityLoadOverview: React.FC<BbQualityLoadOverviewProps> = ({
  ctx,
  qualityWeek,
  setQualityWeek,
  bbWeekSel,
  setBbWeekSel,
  autoDeload,
  deloadType,
}) => {
  const {
    quality,
    builtPlan,
    metrics,
    ranked,
    bestSplit,
    bbLevel,
    bbGoal,
    bbTrainingFocus,
    bbMethodology,
    bbVolGoal,
    trainingVolumeMode,
    loadStrategy,
    pedAdapt,
    peds,
    weakPoints,
    injuries,
    mobilityRestrictions,
    bbEquipment,
    specTargets,
    bbDays,
    ratio,
  } = ctx;
  const W = builtPlan.weeks;
  return (
    <>
      {/* <<A>> */}
      <CollapsibleCard
        title="📋 Общая информация о плане"
        defaultOpen={true}
        headerStyle={{
          background: 'var(--surface-2, #181d26)',
          color: 'var(--accent-purple, #a855f7)',
        }}
        badge={`${builtPlan.pattern?.name || '—'} · ${W.length} нед · ${builtPlan.weeks[0]?.sessions.length || bbDays}×/нед`}
      >
        <div style={{ display: 'grid', gap: 8, fontSize: 11 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <span
              style={{
                padding: '3px 7px',
                borderRadius: 20,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--accent-purple, #a855f7)',
              }}
            >
              {builtPlan.pattern?.name || '—'} · {W.length} нед · {builtPlan.weeks[0]?.sessions.length || bbDays}×/нед
            </span>
            <span
              style={{
                padding: '3px 7px',
                borderRadius: 20,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #fff)',
              }}
            >
              Уровень «{QL_LEVEL_RU[bbLevel] || bbLevel}» · Цель «{QL_GOAL_RU[bbGoal] || bbGoal}» · Фокус {QL_FOCUS_RU[bbTrainingFocus] || bbTrainingFocus}
            </span>
            <span
              style={{
                padding: '3px 7px',
                borderRadius: 20,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #fff)',
              }}
            >
              Методика «{methodologySpecFor(bbMethodology).labelRu}» · Объём {QL_VOL_GOAL_RU[bbVolGoal] || bbVolGoal}
              {trainingVolumeMode === 'high' ? ' · объёмный' : ''}
            </span>
            <span
              style={{
                padding: '3px 7px',
                borderRadius: 20,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #fff)',
              }}
            >
              Прогрессия: {QL_STRAT_RU[loadStrategy] || loadStrategy} · RIR{' '}
              {String((getPhaseConfig('accumulation', bbTrainingFocus as any) as any).rir ?? '2-3')}→
              {String((getPhaseConfig('intensification', bbTrainingFocus as any) as any).rir ?? '1-2')}
            </span>
            {peds.length > 0 && (
              <span
                style={{
                  padding: '3px 7px',
                  borderRadius: 20,
                  background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                  color: 'var(--warning, #f59e0b)',
                }}
              >
                PED ×{pedAdapt.combinedMrvMultiplier.toFixed(2)} · {peds.join(', ')}
              </span>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 10, color: 'var(--text, #fff)' }}>
            <div
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <b>Слабые:</b> {weakPoints.map(qlMuscle).join(', ') || '— баланс'}
            </div>
            <div
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <b>Травмы:</b>{' '}
              {injuries.length ? injuries.map((i) => `${qlMuscle(i.muscle)}${i.exclude ? ' (искл.)' : ''}`).join(', ') : 'нет'} ·{' '}
              <b>Мобильность:</b> {mobilityRestrictions.map((m) => QL_MOBILITY_RU[m] || m).join(', ') || 'нет'}
            </div>
            <div
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <b>Оборудование:</b> {bbEquipment.slice(0, 3).map((eq) => QL_EQUIP_RU[eq] || eq).join(', ') || 'всё'} · <b>Специализация:</b>{' '}
              {specTargets.map(qlMuscle).join(' + ') || 'баланс'}
            </div>
            <div
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <b>Сплит:</b> {builtPlan.pattern?.name || '—'} · скор{' '}
              {ranked.find((r) => r.pattern.id === builtPlan.pattern?.id)?.score ?? bestSplit?.score ?? 0} · {bbDays}
              ×/нед
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <span>Уровень «{QL_LEVEL_RU[bbLevel] || bbLevel}»</span>
            <span>Цель «{QL_GOAL_RU[bbGoal] || bbGoal}»</span>
            <span>Фокус «{QL_FOCUS_RU[bbTrainingFocus] || bbTrainingFocus}»</span>
            <span>Методика «{methodologySpecFor(bbMethodology).labelRu}»</span>
            <span>PED ×{pedAdapt.combinedMrvMultiplier.toFixed(2)}</span>
            <span>ACWR {ratio ? ratio.ratio.toFixed(2) : '—'}</span>
          </div>
        </div>
      </CollapsibleCard>
      <CollapsibleCard
        title="⭐ Качество плана — объём и PRO (понедельно)"
        defaultOpen={true}
        headerStyle={{
          background: 'var(--surface-2, #181d26)',
          color: 'var(--accent-purple, #a855f7)',
        }}
        badge={`Объём ${quality.viewVolume}/100 · PRO ${quality.viewPro}/100 · ${quality.viewTag}`}
      >
        <div style={{ display: 'grid', gap: 8, fontSize: 11 }}>
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, lineHeight: 1.35 }}>
            Две отдельные шкалы (не суммируются): «Объём» — факт недели vs собственные цели/капы/параметры плана; «PRO»
            — факт исполнения (паттерны/углы/растяжка/техники). Каждая неделя — по правилам своей фазы; «Среднее» —
            среднее понедельных.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setQualityWeek('avg')}
              aria-pressed={quality.mode === 'avg'}
              style={{
                padding: '4px 10px',
                borderRadius: 8,
                fontSize: 11,
                cursor: 'pointer',
                border: quality.mode === 'avg' ? '1px solid var(--accent-purple, #a855f7)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: quality.mode === 'avg' ? 'var(--surface-2, #181d26)' : 'transparent',
                color: quality.mode === 'avg' ? 'var(--accent-purple, #a855f7)' : 'var(--text, #fff)',
                fontWeight: quality.mode === 'avg' ? 800 : 400,
              }}
            >
              Среднее
            </button>
            {builtPlan.weeks.map((w: any) => {
              const phColor =
                (PHASE_COLORS as any)[String((w as any).phase || ((w as any).deload ? 'deload' : 'accumulation'))] ||
                'var(--text, #fff)';
              const active = quality.mode === w.week;
              return (
                <button
                  key={w.week}
                  type="button"
                  onClick={() => setQualityWeek(w.week)}
                  aria-pressed={active}
                  title={`Нед ${w.week}: ${(PHASE_LABELS as any)[String((w as any).phase || ((w as any).deload ? 'deload' : 'accumulation'))] || (w as any).phase || ''}${(w as any).deload ? ' (делод)' : ''}${(w as any).taper ? ' (тапер)' : ''}`}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    border: active ? '1px solid var(--accent-purple, #a855f7)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'var(--surface-2, #181d26)' : 'transparent',
                    color: active ? 'var(--accent-purple, #a855f7)' : 'var(--text, #fff)',
                    fontWeight: active ? 800 : 400,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: phColor, flexShrink: 0 }} />
                  {w.week}
                </button>
              );
            })}
          </div>
          <div
            style={{ display: 'flex', gap: 3, alignItems: 'flex-end', flexWrap: 'wrap' }}
            title="Понедельные скоры: зелёный — объём, голубой — PRO"
          >
            {quality.perWeek.map((p: any) => (
              <button
                key={p.week}
                type="button"
                onClick={() => setQualityWeek(p.week)}
                title={`Нед ${p.week}: объём ${p.volume}, PRO ${p.pro}`}
                style={{
                  background: 'transparent',
                  border: quality.mode === p.week ? '1px solid var(--accent-purple, #a855f7)' : '1px solid transparent',
                  borderRadius: 6,
                  padding: 2,
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 2,
                  alignItems: 'flex-end',
                }}
              >
                <span
                  style={{
                    display: 'block',
                    width: 8,
                    height: Math.max(3, Math.round(p.volume / 4)),
                    borderRadius: 2,
                    background:
                      p.volume >= 85 ? 'var(--success, #22c55e)' : p.volume >= 65 ? 'var(--bb-tint-eab308, #eab308)' : p.volume >= 45 ? 'var(--bb-tint-f97316, #f97316)' : 'var(--danger, #ef4444)',
                  }}
                />
                <span
                  style={{
                    display: 'block',
                    width: 8,
                    height: Math.max(3, Math.round(p.pro / 4)),
                    borderRadius: 2,
                    background: 'var(--info, #60a5fa)',
                    opacity: 0.85,
                  }}
                />
              </button>
            ))}
            <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.5, marginLeft: 6 }}>
              🟩 объём · 🟦 PRO · клик — неделя
            </span>
          </div>
          <div style={{ display: 'grid', gap: 4 }}>
            {quality.selVolume.muscles.map((m: any) => {
              const stColor =
                m.status === 'ok'
                  ? 'var(--success, #22c55e)'
                  : m.status === 'by_design'
                    ? 'var(--info, #60a5fa)'
                    : m.status === 'low'
                      ? 'var(--warning, #f59e0b)'
                      : m.status === 'high'
                        ? 'var(--bb-tint-eab308, #eab308)'
                        : m.status === 'over'
                          ? 'var(--danger, #ef4444)'
                          : 'var(--bb-tint-888, #888)';
              const stLabel =
                m.status === 'ok'
                  ? 'в цели'
                  : m.status === 'by_design'
                    ? 'по дизайну'
                    : m.status === 'low'
                      ? 'ниже'
                      : m.status === 'high'
                        ? 'выше цели'
                        : m.status === 'over'
                          ? 'перебор'
                          : '—';
              return (
                <div
                  key={m.muscle}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.1fr 1fr 1.4fr',
                    gap: 6,
                    alignItems: 'center',
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    fontSize: 10,
                  }}
                >
                  <span style={{ fontWeight: 700, color: 'var(--text, #fff)' }}>{m.label || m.muscle}</span>
                  <span style={{ color: 'var(--text, #fff)' }}>
                    {m.effectiveSets} эфф{' '}
                    <span style={{ opacity: 0.55 }}>
                      ({m.directSets} прям{m.targetSets > 0 ? ` · цель ${m.targetSets}` : ''})
                    </span>
                  </span>
                  <span style={{ color: stColor, fontWeight: 700 }}>
                    {stLabel}{' '}
                    <span style={{ opacity: 0.7, fontWeight: 400 }}>
                      · MEV {m.mev}/MAV {m.mav}/MRV {m.mrv}
                      {m.note ? ` · ${m.note}` : ''}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'grid', gap: 3, fontSize: 10 }}>
            {quality.selVolume.issues
              .filter((i: any) => i.severity !== 'info')
              .slice(0, 5)
              .map((i: any, idx: number) => (
                <div key={'v' + idx} style={{ color: 'var(--text, #fff)' }}>
                  {i.severity === 'error' ? '🔴' : '🟡'} {i.message} <span style={{ opacity: 0.55 }}>[{i.source}]</span>
                </div>
              ))}
            {quality.selPro.totalIssues.slice(0, 3).map((iss: string, idx: number) => (
              <div key={'p' + idx} style={{ color: 'var(--text, #fff)' }}>
                🔵 {iss}
              </div>
            ))}
            {quality.selVolume.issues
              .filter((i: any) => i.severity === 'info')
              .slice(0, 2)
              .map((i: any, idx: number) => (
                <div key={'n' + idx} style={{ color: 'var(--text, #fff)', opacity: 0.55 }}>
                  ℹ️ {i.message} <span style={{ opacity: 0.7 }}>[{i.source}]</span>
                </div>
              ))}
            {quality.selVolume.issues.filter((i: any) => i.severity !== 'info').length === 0 &&
              quality.selPro.totalIssues.length === 0 && (
                <div style={{ color: 'var(--success, #22c55e)' }}>✅ Неделя в целях плана — отклонений нет</div>
              )}
          </div>
        </div>
      </CollapsibleCard>
      <CollapsibleCard
        title="📊 Общие сведения о нагрузке"
        defaultOpen={true}
        headerStyle={{
          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
          color: 'var(--accent, #00e68a)',
        }}
        badge={`${ruCount(metrics.totalSets, RU_SETS)} · тяж ${(metrics.тяжPct * 100).toFixed(0)}% · памп ${(metrics.пампPct * 100).toFixed(0)}%`}
      >
        <div style={{ display: 'grid', gap: 8, fontSize: 11 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6 }}>
            <div
              style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--surface-2, #181d26)', textAlign: 'center' }}
            >
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6 }}>Сетов пик</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>{metrics.totalSets}</div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.5 }}>
                средн.{' '}
                {Math.round(
                  W.reduce(
                    (a, w) => a + w.sessions.reduce((b, s) => b + s.exercises.reduce((c, e) => c + e.sets, 0), 0),
                    0,
                  ) / W.length,
                )}
                /нед
              </div>
            </div>
            <div
              style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--danger-soft, rgba(255,71,87,0.14))', textAlign: 'center' }}
            >
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6 }}>Тяж</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--danger, #ef4444)' }}>
                {(metrics.тяжPct * 100).toFixed(0)}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.5 }}>RIR {metrics.avgRir.toFixed(1)}</div>
            </div>
            <div
              style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--info-soft, rgba(56,189,248,0.14))', textAlign: 'center' }}
            >
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6 }}>Памп</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--info, #60a5fa)' }}>
                {(metrics.пампPct * 100).toFixed(0)}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.5 }}>
                {W.length} нед · {W[0]?.sessions.length || 0} дн/нед
              </div>
            </div>
          </div>
          {(() => {
            const proQ = (quality as any).proResult as any;
            if (!proQ) return null;
            return (
              <div style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 10 }}>
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <b>Паттерны:</b> {proQ.patterns.filter((p: any) => p.ok).length}/{proQ.patterns.length} в норме{' '}
                    {proQ.patterns
                      .filter((p: any) => !p.ok)
                      .map((p: any) => p.issue)
                      .slice(0, 1)
                      .join('; ') || '—'}
                  </div>
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <b>Углы:</b> {proQ.angles.filter((a: any) => a.ok).length}/{proQ.angles.length} в норме{' '}
                    {proQ.angles
                      .filter((a: any) => !a.ok)
                      .map((a: any) => a.issue)
                      .slice(0, 1)
                      .join('; ') || '—'}
                  </div>
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <b>Растяжка:</b> {proQ.stretches.filter((s: any) => s.ok).length}/{proQ.stretches.length} в норме
                  </div>
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <b>Техники:</b> {proQ.technique.pct}%{' '}
                    {proQ.technique.ok ? '✅' : '⚠️ ' + (proQ.technique.issue || '')}
                  </div>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6 }}>
                  Цель «{proQ.goalAlignment?.goal || bbGoal}» —{' '}
                  {proQ.goalAlignment?.ok ? 'согласована с фокусом ✅' : '⚠️ ' + (proQ.goalAlignment?.issue || '')} ·
                  техники {proQ.technique.pct}%
                  {proQ.goalAlignment?.recommendation ? ' · ' + proQ.goalAlignment.recommendation : ''}
                </div>
                {proQ.totalIssues.length > 0 && (
                  <div style={{ fontSize: 10, color: 'var(--text, #fff)' }}>
                    {proQ.totalIssues.slice(0, 3).map((iss: any, i: number) => (
                      <div key={i}>• {iss}</div>
                    ))}
                  </div>
                )}
                {proQ.totalRecommendations.length > 0 && (
                  <div style={{ fontSize: 10, color: 'var(--success, #22c55e)' }}>
                    {proQ.totalRecommendations.slice(0, 3).map((rec: any, i: number) => (
                      <div key={i}>→ {rec}</div>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: 10, color: 'var(--success, #22c55e)' }}>
                  PRO-скор {quality.viewTag}: {quality.viewPro}/100 {quality.proLabel} (отдельная шкала по факту
                  исполнения — в скор объёма не входит)
                </div>
              </div>
            );
          })()}
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.5 }}>
            Фаз: {Array.from(new Set(W.map((w: any) => (w as any).phase || 'accumulation'))).length} ·{' '}
            {W.map((w) => `${PHASE_LABELS[((w as any).phase || 'accumulation') as BBPhase] || (w as any).phase}`)
              .join(' → ')
              .slice(0, 80)}{' '}
            · PED ×{pedAdapt.combinedMrvMultiplier.toFixed(2)}
          </div>
        </div>
      </CollapsibleCard>
      {/* Фаза — факт из плана, а не синтетика distributePhases */}
      {(() => {
        const Wq = builtPlan.weeks;
        const wkq = Wq[Math.min(bbWeekSel, Wq.length) - 1] || Wq[0];
        // Аудит UI P2: фаза недели — из общего хелпера `weekPhaseOf` (раньше приоритет
        // операторов в `phase || deload ? 'deload' : …` всегда давал «Разгрузка»).
        const curPh = weekPhaseOf(wkq);
        const acwrQ = ratio;
        const needsDeloadQ = autoDeload && acwrQ && acwrQ.ratio > 1.3;
        const wkExs = wkq.sessions.flatMap((s) => s.exercises);
        const totalSetsForRir = wkExs.reduce((a, e) => a + (Number.isFinite(e.rir) ? (e.sets || 0) : 0), 0);
        const avgRirFact = totalSetsForRir > 0
          ? wkExs.reduce((a, e) => a + (Number.isFinite(e.rir) ? e.rir * (e.sets || 0) : 0), 0) / totalSetsForRir
          : 0;
        const repsAll = wkExs.flatMap((e) => e.workSets?.map((ws: any) => ws.reps) ?? [e.repsRange?.[0] ?? 10]);
        const repMin = repsAll.length ? Math.min(...repsAll) : 0;
        const repMax = repsAll.length ? Math.max(...repsAll) : 0;
        const tempoFact = wkExs[0]?.tempoSpec || getPhaseConfig(curPh, bbTrainingFocus as any).tempo;
        const cfg = getPhaseConfig(curPh, bbTrainingFocus as any);
        const totalW = builtPlan.weeks.length;
        const phaseGroups: Record<string, number[]> = {};
        for (const w of builtPlan.weeks) {
          const p = ((w as any).phase || 'accumulation') as string;
          if (!phaseGroups[p]) phaseGroups[p] = [];
          phaseGroups[p].push(w.week);
        }
        const totalSetsWeek = wkExs.reduce((a, e) => a + (e.sets || 0), 0);
        return (
          <CollapsibleCard
            title={`📌 Фаза (факт) — ${PHASE_LABELS[curPh] || curPh}`}
            defaultOpen={true}
            headerStyle={{
              background: 'var(--surface-2, #181d26)',
              color: PHASE_COLORS[curPh],
            }}
          >
            <div
              style={{
                marginBottom: 6,
                padding: '10px 12px',
                borderRadius: 12,
                background: PHASE_COLORS[curPh] + '18',
                border: '1px solid ' + PHASE_COLORS[curPh] + '30',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 800, color: PHASE_COLORS[curPh] }}>
                  📌 Фаза (факт): {PHASE_LABELS[curPh]} · нед {wkq.week}/{Wq.length}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 220, maxWidth: 360 }}>
                  <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, whiteSpace: 'nowrap' }}>1</span>
                  <input
                    type="range"
                    min={1}
                    max={Wq.length}
                    value={wkq.week}
                    aria-label="Выбрать неделю для анализа фазы"
                    onChange={(e) => setBbWeekSel(Number(e.target.value))}
                    style={{ flex: 1, accentColor: PHASE_COLORS[curPh] }}
                  />
                  <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, whiteSpace: 'nowrap' }}>{Wq.length}</span>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #fff)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '2px 8px',
                    borderRadius: 20,
                  }}
                >
                  RIR факт {avgRirFact.toFixed(1)} · Повт {repMin}-{repMax} · Темп {tempoFact} · Сетов {totalSetsWeek}
                </span>
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: 'flex',
                  gap: 2,
                  height: 8,
                  borderRadius: 6,
                  overflow: 'hidden',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                {builtPlan.weeks.map((w) => {
                  const p = ((w as any).phase || 'accumulation') as BBPhase;
                  const isCur = w.week === wkq.week;
                  return (
                    <div
                      key={w.week}
                      title={`Нед ${w.week}: ${PHASE_LABELS[p] || p}`}
                      style={{
                        flex: 1,
                        background: PHASE_COLORS[p] || 'var(--text, #fff)',
                        opacity: isCur ? 1 : 0.55,
                        borderLeft: isCur ? '1px solid var(--text, #fff)' : 'none',
                        borderRight: isCur ? '1px solid var(--text, #fff)' : 'none',
                      }}
                    />
                  );
                })}
              </div>
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: '8px 9px',
                    borderRadius: 8,
                    background: 'rgba(0,0,0,0.18)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 800, color: PHASE_COLORS[curPh], marginBottom: 4 }}>
                    Конфиг фазы ({bbTrainingFocus || 'hypertrophy'})
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gap: 2,
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      lineHeight: 1.35,
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    <div>
                      повторы: {cfg.repRange[0]}–{cfg.repRange[1]} · RIR {String((cfg as any).rir ?? '2-3')} · темп{' '}
                      {cfg.tempo} · отдых {cfg.restBase}с
                    </div>
                    <div>
                      объём ×{cfg.volumeMultiplier ?? 1} · интенсивность ×{cfg.intensityMultiplier ?? 1} ·{' '}
                      {curPh === 'deload'
                        ? 'разгрузка'
                        : curPh === 'accumulation'
                          ? 'накопление'
                          : curPh === 'intensification'
                            ? 'интенсификация'
                            : 'пик'}
                    </div>
                    <div style={{ opacity: 0.55 }}>
                      Параметры фазы «{(PHASE_LABELS as any)[curPh] || curPh}» (фокус: {QL_FOCUS_RU[bbTrainingFocus] || bbTrainingFocus}) · PED ×
                      {pedAdapt.combinedMrvMultiplier.toFixed(2)} · уровень {QL_LEVEL_RU[bbLevel] || bbLevel}
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    padding: '8px 9px',
                    borderRadius: 8,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 4 }}>
                    Факт недели {wkq.week} — расчёт
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gap: 2,
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      lineHeight: 1.35,
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    <div>
                      сетов: {totalSetsWeek} · упражнений: {wkExs.length} · RIR средн. {avgRirFact.toFixed(1)} =
                      Σ(rir×sets)/Σsets
                    </div>
                    <div>
                      повторы факт: {repMin}-{repMax} (из workSets) vs конфиг {cfg.repRange[0]}–{cfg.repRange[1]}{' '}
                      {Math.abs(repMin - cfg.repRange[0]) > 3 || Math.abs(repMax - cfg.repRange[1]) > 3
                        ? '⚠ отклонение'
                        : '✓ соответствует'}
                    </div>
                    <div>
                      темп факт: {tempoFact} vs конфиг {cfg.tempo} · {avgRirFact.toFixed(1)} vs{' '}
                      {(cfg as any).rir ?? '—'}
                    </div>
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.4 }}>
                {curPh === 'accumulation' &&
                  '🎯 Накопление: метаболический стресс, больший объём, умеренные веса. Дрифт RIR −1/2н, повторы −1/2н, объём ×1.0.'}
                {curPh === 'intensification' &&
                  '🎯 Интенсификация: механическое натяжение, снижение объёма ×0.85, рост весов, RIR ↓.'}
                {curPh === 'deload' && '🎯 Разгрузка: активное восстановление, объём ×0.6, RIR+2, темп контроль.'}
                {curPh === 'peaking' && '🎯 Пик: реализация, низкий объём ×0.7, RIR 0-1, высокая интенсивность.'}
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'var(--text, #fff)',
                  opacity: 0.7,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span>Уровень «{bbLevel}»</span>
                <span>Цель «{bbGoal}»</span>
                <span>Фокус «{bbTrainingFocus}»</span>
                <span>Методика «{bbMethodology}»</span>
                <span>Сплит «{builtPlan.pattern?.name || ''}»</span>
                <span>PED ×{pedAdapt.combinedMrvMultiplier.toFixed(2)}</span>
                <span>ACWR {acwrQ ? acwrQ.ratio.toFixed(2) : '—'}</span>
                <span>Стадий {Object.keys(phaseGroups).length}</span>
                {(() => {
                  const peakW = W.reduce(
                    (best, w) => {
                      const ts = w.sessions.reduce((s, ss) => s + ss.exercises.reduce((ss2, e) => ss2 + e.sets, 0), 0);
                      return ts > best.ts ? { wk: w.week, ts } : best;
                    },
                    { wk: 1, ts: 0 },
                  );
                  const delW = W.filter((w: any) => (w as any).phase === 'deload' || (w as any).deload).map(
                    (w: any) => w.week,
                  );
                  const accW = W.filter((w: any) => ((w as any).phase || 'accumulation') === 'accumulation');
                  const intW = W.filter((w: any) => ((w as any).phase || '') === 'intensification');
                  const avgRirFor = (ws: any[]) => {
                    const exs = ws.flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises));
                    if (!exs.length) return '—';
                    return (
                      exs.reduce((a: any, e: any) => a + (Number.isFinite(e.rir) ? e.rir : 2), 0) / exs.length
                    ).toFixed(1);
                  };
                  return (
                    <>
                      <span style={{ fontSize: 10, color: 'var(--warning, #f59e0b)' }}>
                        📈 пик нед {peakW.wk} ({ruCount(peakW.ts, RU_SETS)})
                      </span>
                      <span style={{ fontSize: 10, color: delW.length ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)' }}>
                        🔻 делод: {delW.length ? 'нед ' + delW.join(',') : '⚠ не запланирована'}
                      </span>
                      {accW.length ? (
                        <span style={{ fontSize: 10, color: 'var(--info, #60a5fa)' }}>
                          ⬆ накопл {accW.length} нед (RIR {avgRirFor(accW)})
                        </span>
                      ) : null}
                      {intW.length ? (
                        <span style={{ fontSize: 10, color: 'var(--danger, #ef4444)' }}>
                          ⬇ интенсиф {intW.length} нед (RIR {avgRirFor(intW)})
                        </span>
                      ) : null}
                    </>
                  );
                })()}
              </div>
            </div>
            {needsDeloadQ && curPh !== 'deload' && !(wkq as any).deload && (
              <div
                style={{
                  marginBottom: 6,
                  padding: 8,
                  borderRadius: 10,
                  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                  border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                  color: 'var(--danger, #ef4444)',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                🚨 ACWR {acwrQ?.ratio.toFixed(2)} &gt; 1.3 — рекомендуется разгрузка (факт фаза {(PHASE_LABELS as any)[curPh] || curPh} не
                делод).
              </div>
            )}
            {(curPh === 'deload' || !!(wkq as any).deload) &&
              (() => {
                const dp = DELOAD_PROTOCOLS[deloadType] || DELOAD_PROTOCOLS.pump;
                return (
                  <div
                    style={{
                      marginBottom: 8,
                      padding: 10,
                      borderRadius: 12,
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--success, #22c55e)', marginBottom: 6 }}>
                      🔋 Разгрузка — активное восстановление (протокол «{QL_DELOAD_RU[deloadType] || deloadType}»)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6, fontSize: 11 }}>
                      <div
                        style={{ textAlign: 'center', padding: 6, borderRadius: 8, background: 'var(--accent-soft, rgba(0,230,138,0.14))' }}
                      >
                        <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Объём</div>
                        <div style={{ fontWeight: 700, color: 'var(--success, #22c55e)' }}>
                          −{Math.round((1 - dp.volumeMultiplier) * 100)}%
                        </div>
                      </div>
                      <div
                        style={{ textAlign: 'center', padding: 6, borderRadius: 8, background: 'var(--accent-soft, rgba(0,230,138,0.14))' }}
                      >
                        <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Интенсивность</div>
                        <div style={{ fontWeight: 700, color: 'var(--success, #22c55e)' }}>
                          −{Math.round((1 - dp.intensityMultiplier) * 100)}%
                        </div>
                      </div>
                      <div
                        style={{ textAlign: 'center', padding: 6, borderRadius: 8, background: 'var(--accent-soft, rgba(0,230,138,0.14))' }}
                      >
                        <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>RIR</div>
                        <div style={{ fontWeight: 700, color: 'var(--success, #22c55e)' }}>→{dp.rirTarget}</div>
                      </div>
                      <div
                        style={{ textAlign: 'center', padding: 6, borderRadius: 8, background: 'var(--accent-soft, rgba(0,230,138,0.14))' }}
                      >
                        <div style={{ color: 'var(--text, #fff)', fontSize: 10 }}>Повторения</div>
                        <div style={{ fontWeight: 700, color: 'var(--success, #22c55e)' }}>
                          {dp.repRange[0]}-{dp.repRange[1]}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
          </CollapsibleCard>
        );
      })()}
      {/* <</A>> */}
    </>
  );
};

export interface BbQualityLoadVolumeProps {
  ctx: BbQualityLoadCtx;
  qualityVolumeOpen: boolean;
  setQualityVolumeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  bbWeekSel: number;
  setBbWeekSel: React.Dispatch<React.SetStateAction<number>>;
}

/** B — «Тренировочный объём — PRO» (единственная карточка объёма) + «Прогрессия весов». */
export const BbQualityLoadVolume: React.FC<BbQualityLoadVolumeProps> = ({
  ctx,
  qualityVolumeOpen,
  setQualityVolumeOpen,
  bbWeekSel,
  setBbWeekSel,
}) => {
  const { quality, builtPlan, metrics, pedAdapt } = ctx;
  const W = builtPlan.weeks;
  return (
    <>
      {/* <<B>> */}
      {/* 📊 Тренировочный объём — PRO (единственная карточка объёма, без дублей) */}
      {metrics &&
        (() => {
          // — агрегаты по мезоциклу (все недели) для общего объёма
          const totalAgg: Record<string, { direct: number; effective: number }> = {};
          let totalDirectMeso = 0;
          for (const w of W) {
            const agg = aggregateBBVolume((w as any).sessions);
            for (const [m, v] of Object.entries(agg as any)) {
              if (!totalAgg[m]) totalAgg[m] = { direct: 0, effective: 0 };
              totalAgg[m].direct += (v as any).directSets || 0;
              totalAgg[m].effective += (v as any).effectiveSets || 0;
            }
            // totalDirectMeso — сумма прямых по неделе (без двойного учёта косвенного)
            totalDirectMeso += Object.values(agg as any).reduce((s: number, vv: any) => s + (vv.directSets || 0), 0);
          }
          const totalWeeks = W.length || 1;
          const avgWeeklyDirect = Math.round(totalDirectMeso / totalWeeks);
          // пик-неделя уже в metrics (пиковая по effective)
          const peakWeekDirect = metrics.totalSets;
          const peakWeekEffective = Math.round(metrics.perMuscle.reduce((s, m) => s + m.effectiveSets, 0));
          // подгруппа спины (ширина/толщина) для пика и мезо
          const backSubPeak: Record<string, number> = {};
          const backSubTotal: Record<string, number> = {};
          const peakIdx = (() => {
            let best = 0,
              idx = 0;
            W.forEach((w: any, i: number) => {
              const ts = (w.sessions as any[]).reduce(
                (a: number, s: any) => a + s.exercises.reduce((b: number, e: any) => b + (e.sets || 0), 0),
                0,
              );
              if (ts > best) {
                best = ts;
                idx = i;
              }
            });
            return idx;
          })();
          const peakSessions = (W[peakIdx] as any)?.sessions || [];
          for (const s of peakSessions)
            for (const e of (s as any).exercises)
              if (e.muscle === 'back') {
                const sub = (e as any).backSubgroup || 'back';
                backSubPeak[sub] = (backSubPeak[sub] || 0) + (e.sets || 0);
              }
          for (const w of W)
            for (const s of (w as any).sessions)
              for (const e of (s as any).exercises)
                if (e.muscle === 'back') {
                  const sub = (e as any).backSubgroup || 'back';
                  backSubTotal[sub] = (backSubTotal[sub] || 0) + (e.sets || 0);
                }
          const SUB_LABEL: Record<string, string> = {
            back_width: 'ширина (латы)',
            back_thickness: 'толщина (ромб/трап)',
            upper_back: 'верх спины',
            traps: 'трапеции',
            rear_delts: 'задние дельты',
            erectors: 'разгибатели',
          };
          const GROUPS: Array<{ id: string; label: string; icon: string; muscles: string[] }> = [
            { id: 'chest', label: 'Грудь', icon: '🧱', muscles: ['chest'] },
            { id: 'back', label: 'Спина', icon: '🦴', muscles: ['back', 'traps'] },
            { id: 'shoulders', label: 'Плечи', icon: '🤸', muscles: ['delt_front', 'delt_mid', 'delt_rear'] },
            { id: 'legs', label: 'Ноги', icon: '🦵', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
            { id: 'arms', label: 'Руки', icon: '💪', muscles: ['biceps', 'triceps', 'forearms'] },
            { id: 'core', label: 'Кор', icon: '🧘', muscles: ['abs'] },
          ];
          const ru = (m: string) => (MUSCLE_LABEL_RU as any)[m] || m;
          // Подпись и цвет статуса — из одного источника (VOLUME_STATUS_META, цвет из канона).
          const statusMeta: Record<string, { label: string; color: string }> = VOLUME_STATUS_META;
          const order: Record<string, number> = { exceeding_mrv: 0, approaching_mrv: 1, below_mev: 2, optimal: 3 };
          // сортировка внутри группы по статусу и объёму
          return (
            <div
              style={{
                ...CARD,
                padding: 0,
                overflow: 'hidden',
                border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                background: 'var(--surface-2, #181d26)',
                marginBottom: 8,
              }}
            >
              <button
                type="button"
                onClick={() => setQualityVolumeOpen((v) => !v)}
                aria-expanded={qualityVolumeOpen}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  cursor: 'pointer',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: 'none',
                  borderBottom: qualityVolumeOpen ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))' : 'none',
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 900, color: 'var(--text, #fff)' }}>📊 Тренировочный объём — PRO</span>
                <span
                  style={{
                    marginLeft: 'auto',
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--text, #fff)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '3px 8px',
                    borderRadius: 20,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  пик {peakWeekDirect} прям · {peakWeekEffective} эфф · среднее {avgWeeklyDirect}/нед · мезоцикл{' '}
                  {totalDirectMeso} прям
                </span>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 7,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: 'var(--text, #fff)',
                    fontSize: 11,
                    transform: qualityVolumeOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                    transition: 'transform 0.2s',
                    marginLeft: 8,
                  }}
                >
                  ▼
                </span>
              </button>
              <div style={{ display: qualityVolumeOpen ? 'block' : 'none' }}>
                <div
                  style={{
                    padding: '10px 12px',
                    background: 'var(--surface-2, #181d26)',
                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.72, lineHeight: 1.35 }}>
                    Пиковая неделя — максимум нагрузки · мезоцикл {totalWeeks} нед · прямой / косвенный / эффективный (с
                    учётом вторичной работы) · подмышцы · частота · статус MEV/MAV/MRV · паттерны/углы/растяжка
                    {pedAdapt.combinedMrvMultiplier > 1 && (
                      <span
                        style={{
                          marginLeft: 6,
                          color: 'var(--warning, #f59e0b)',
                          background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                          padding: '2px 6px',
                          borderRadius: 6,
                          border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                        }}
                      >
                        MRV ×{pedAdapt.combinedMrvMultiplier.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 10, color: 'var(--text, #fff)' }}>
                    <span>
                      <span style={{ color: 'var(--success, #22c55e)' }}>●</span> MEV минимум
                    </span>
                    <span>
                      <span style={{ color: 'var(--warning, #f59e0b)' }}>●</span> MAV оптимум
                    </span>
                    <span>
                      <span style={{ color: 'var(--danger, #ef4444)' }}>●</span> MRV максимум
                    </span>
                    <span style={{ opacity: 0.6 }}>· пороги уже с учётом уровня, PED и восстановления</span>
                  </div>
                </div>
                <div style={{ padding: '10px 12px', display: 'grid', gap: 10 }}>
                  {GROUPS.map((g) => {
                    const rows = g.muscles
                      .map((mid) => metrics.perMuscle.find((mm) => mm.muscle === mid))
                      .filter(Boolean) as any[];
                    if (rows.length === 0) return null;
                    // сортировка внутри группы
                    const sorted = [...rows].sort(
                      (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.effectiveSets - a.effectiveSets,
                    );
                    return (
                      <CollapsibleCard
                        key={g.id}
                        title={`${g.icon} ${g.label}`}
                        defaultOpen={true}
                        badge={`${ruCount(sorted.length, RU_MUSCLES)}`}
                        headerStyle={{
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          color: 'var(--accent, #00e68a)',
                        }}
                      >
                        <div style={{ display: 'grid', gap: 8 }}>
                          {sorted.map((m: any) => {
                            const st = statusMeta[m.status] || statusMeta.optimal;
                            const tot = totalAgg[m.muscle] || { direct: 0, effective: 0 };
                            const indirectW = Math.max(0, Math.round((m.effectiveSets - m.directSets) * 10) / 10);
                            const indirectT = Math.max(0, Math.round((tot.effective - tot.direct) * 10) / 10);
                            const barMax = Math.max(m.mrv, m.effectiveSets, 1);
                            const pct = (v: number) => Math.max(0, Math.min(100, (v / barMax) * 100));
                            const тяжPct = m.totalSets > 0 ? Math.round((m.тяжSets / m.totalSets) * 100) : 0;
                            const isBack = m.muscle === 'back';
                            return (
                              <CollapsibleCard
                                key={m.muscle}
                                title={`${g.icon} ${ru(m.muscle)}`}
                                defaultOpen={false}
                                badge={`${Math.round(m.effectiveSets)} эфф`}
                                headerStyle={{
                                  background: 'var(--surface-2, #181d26)',
                                  color: 'var(--text, #fff)',
                                }}
                              >
                                <div style={{ padding: 0, borderRadius: 9, background: 'rgba(0,0,0,0.14)' }}>
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: 8,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)' }}>{ru(m.muscle)}</span>
                                    <span
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: 20,
                                        background: st.color + '18',
                                        color: st.color,
                                        border: `1px solid ${st.color}22`,
                                      }}
                                    >
                                      {st.label}
                                    </span>
                                  </div>
                                  <div
                                    style={{
                                      marginTop: 5,
                                      display: 'flex',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                      fontSize: 10,
                                      color: 'var(--text, #fff)',
                                      lineHeight: 1.35,
                                    }}
                                  >
                                    <span
                                      style={{
                                        background: 'var(--surface-2, #181d26)',
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      }}
                                      title="Прямая / косвенная = эффективная"
                                    >
                                      неделя: <b>{m.directSets}</b> / {indirectW}{' '}
                                      <span style={{ opacity: 0.6 }}>(прям/косв)</span> · <b>{m.effectiveSets}</b> эфф{' '}
                                      {m.directSets === 0 && indirectW > 0 ? (
                                        <span
                                          style={{
                                            fontSize: 10,
                                            color: 'var(--info, #60a5fa)',
                                            background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                            padding: '1px 4px',
                                            borderRadius: 4,
                                            marginLeft: 4,
                                            border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                                          }}
                                        >
                                          косвенная
                                        </span>
                                      ) : null}
                                    </span>
                                    <span
                                      style={{
                                        background: 'var(--surface-2, #181d26)',
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      }}
                                      title="Прямая / косвенная = эффективная"
                                    >
                                      мезоцикл: {tot.direct} / {indirectT}{' '}
                                      <span style={{ opacity: 0.6 }}>(прям/косв)</span> ·{' '}
                                      <b>{Math.round(tot.effective)}</b> эфф · средн.{' '}
                                      {Math.round((tot.effective / totalWeeks) * 10) / 10}/нед
                                    </span>
                                  </div>
                                  <div
                                    style={{
                                      position: 'relative',
                                      height: 10,
                                      borderRadius: 5,
                                      background: 'var(--surface-2, #181d26)',
                                      overflow: 'hidden',
                                      marginTop: 6,
                                    }}
                                  >
                                    <div
                                      style={{
                                        position: 'absolute',
                                        left: 0,
                                        top: 0,
                                        bottom: 0,
                                        width: pct(m.effectiveSets) + '%',
                                        background: st.color,
                                        borderRadius: 5,
                                        opacity: 0.88,
                                      }}
                                    />
                                    <div
                                      title={`MEV ${m.mev}`}
                                      style={{
                                        position: 'absolute',
                                        left: pct(m.mev) + '%',
                                        top: -2,
                                        bottom: -2,
                                        width: 2,
                                        background: 'var(--success, #22c55e)',
                                      }}
                                    />
                                    <div
                                      title={`MAV ${m.mav}`}
                                      style={{
                                        position: 'absolute',
                                        left: pct(m.mav) + '%',
                                        top: -2,
                                        bottom: -2,
                                        width: 2,
                                        background: 'var(--warning, #f59e0b)',
                                      }}
                                    />
                                    <div
                                      title={`MRV ${m.mrv}`}
                                      style={{
                                        position: 'absolute',
                                        left: pct(m.mrv) + '%',
                                        top: -2,
                                        bottom: -2,
                                        width: 2,
                                        background: 'var(--danger, #ef4444)',
                                      }}
                                    />
                                  </div>
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      gap: 8,
                                      fontSize: 10,
                                      color: 'var(--text, #fff)',
                                      marginTop: 4,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <span>
                                      MEV {m.mev} · MAV {m.mav} · MRV {m.mrv}
                                    </span>
                                    <span style={{ opacity: 0.85 }}>
                                      {m.frequencyPerRotation}×/нед · тяж {тяжPct}% · RIR {m.avgRir.toFixed(1)}
                                    </span>
                                  </div>
                                  <div style={{ fontSize: 10, color: st.color, fontWeight: 600, marginTop: 4 }}>
                                    {volumeRecommendation(m)}
                                  </div>
                                  {(() => {
                                    const proQ = (quality as any).proResult as any;
                                    if (!proQ) return null;
                                    const findPat = proQ.patterns.find(
                                      (p: any) =>
                                        p.muscle === m.muscle ||
                                        (m.muscle === 'chest' && p.muscle === 'chest') ||
                                        (m.muscle === 'back' && p.muscle === 'back') ||
                                        (['quads', 'hamstrings', 'glutes', 'calves'].includes(m.muscle) &&
                                          p.muscle === 'legs') ||
                                        (['delt_front', 'delt_mid', 'delt_rear'].includes(m.muscle) &&
                                          p.muscle === 'shoulders') ||
                                        (['biceps', 'triceps', 'forearms'].includes(m.muscle) && p.muscle === 'arms') ||
                                        (m.muscle === 'abs' && p.muscle === 'core'),
                                    );
                                    const findAng = proQ.angles.find(
                                      (a: any) =>
                                        a.muscle === m.muscle ||
                                        (['quads', 'hamstrings', 'glutes'].includes(m.muscle) && a.muscle === 'legs') ||
                                        (['delt_front', 'delt_mid', 'delt_rear'].includes(m.muscle) &&
                                          a.muscle === 'shoulders') ||
                                        (m.muscle === 'chest' && a.muscle === 'chest') ||
                                        (m.muscle === 'back' && a.muscle === 'back'),
                                    );
                                    const findStr = proQ.stretches.find(
                                      (s: any) =>
                                        s.muscle === m.muscle ||
                                        (['delt_front', 'delt_mid', 'delt_rear'].includes(m.muscle) &&
                                          s.muscle === 'shoulders') ||
                                        (['quads', 'hamstrings', 'glutes', 'calves'].includes(m.muscle) &&
                                          s.muscle === 'legs') ||
                                        (['biceps', 'triceps', 'forearms'].includes(m.muscle) && s.muscle === 'arms') ||
                                        (m.muscle === 'abs' && s.muscle === 'core'),
                                    );
                                    if (!findPat && !findAng && !findStr) return null;
                                    return (
                                      <div
                                        style={{
                                          marginTop: 6,
                                          padding: '6px 8px',
                                          borderRadius: 8,
                                          background: 'var(--surface-2, #181d26)',
                                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                          fontSize: 10,
                                          color: 'var(--text, #fff)',
                                          lineHeight: 1.35,
                                        }}
                                      >
                                        {findPat && (
                                          <div>
                                            <b>Паттерны:</b> {findPat.patterns.join(', ') || '—'}{' '}
                                            {findPat.ok ? '✅' : `⚠️ ${findPat.issue || ''}`}{' '}
                                            {findPat.expected?.length ? (
                                              <span style={{ opacity: 0.6 }}>
                                                (ожид: {findPat.expected.join(', ')})
                                              </span>
                                            ) : null}
                                          </div>
                                        )}
                                        {findAng && (
                                          <div>
                                            <b>Углы:</b> {findAng.angles.join(', ') || '—'}{' '}
                                            {findAng.ok ? '✅' : `⚠️ ${findAng.issue || ''}`}{' '}
                                            {findAng.expected?.length ? (
                                              <span style={{ opacity: 0.6 }}>
                                                (ожид: {findAng.expected.join(', ')})
                                              </span>
                                            ) : null}{' '}
                                            · покрытие {Math.round((findAng.coverage || 0) * 100)}%
                                          </div>
                                        )}
                                        {findStr && (
                                          <div>
                                            <b>Растяжка:</b>{' '}
                                            {findStr.hasStretch
                                              ? `✅ ${findStr.stretchExercises.slice(0, 2).join(', ')}`
                                              : '❌ нет stretch-фазы'}{' '}
                                            {findStr.ok ? '' : '— добавьте'}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                  {isBack && Object.keys(backSubPeak).length > 0 && (
                                    <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #fff)', opacity: 0.6 }}>
                                        Подмышцы спины (пик / мезо) + паттерны/углы/растяжка:
                                      </div>
                                      {Object.entries(backSubPeak)
                                        .sort((a, b) => (b[1] as number) - (a[1] as number))
                                        .slice(0, 4)
                                        .map(([sub, v]) => {
                                          const subPro = (quality as any).proResult as any;
                                          const subFindPat = subPro?.patterns?.find((pp: any) => pp.muscle === 'back');
                                          const subFindAng = subPro?.angles?.find((aa: any) => aa.muscle === 'back');
                                          const subFindStr = subPro?.stretches?.find((ss: any) => ss.muscle === 'back');
                                          return (
                                            <div
                                              key={sub}
                                              style={{
                                                display: 'grid',
                                                gap: 3,
                                                padding: '5px 6px',
                                                borderRadius: 6,
                                                background: 'var(--surface-2, #181d26)',
                                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              }}
                                            >
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  justifyContent: 'space-between',
                                                  fontSize: 10,
                                                  color: 'var(--text, #fff)',
                                                }}
                                              >
                                                <span style={{ fontWeight: 700 }}>{SUB_LABEL[sub] || sub}</span>
                                                <span>
                                                  пик {v as number} · всего {backSubTotal[sub] || 0} · средн.{' '}
                                                  {Math.round(((backSubTotal[sub] || 0) / totalWeeks) * 10) / 10}/нед
                                                </span>
                                              </div>
                                              {(subFindPat || subFindAng || subFindStr) && (
                                                <div
                                                  style={{ fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.3, opacity: 0.85 }}
                                                >
                                                  {subFindPat && (
                                                    <div>
                                                      <b>Паттерн:</b> {subFindPat.patterns?.join(', ') || '—'}{' '}
                                                      {subFindPat.ok ? '✅' : '⚠️ ' + (subFindPat.issue || '')}
                                                    </div>
                                                  )}
                                                  {subFindAng && (
                                                    <div>
                                                      <b>Угол:</b> {subFindAng.angles?.join(', ') || '—'}{' '}
                                                      {subFindAng.ok ? '✅' : '⚠️ ' + (subFindAng.issue || '')} ·{' '}
                                                      {Math.round((subFindAng.coverage || 0) * 100)}%
                                                    </div>
                                                  )}
                                                  {subFindStr && (
                                                    <div>
                                                      <b>Растяжка:</b>{' '}
                                                      {subFindStr.hasStretch
                                                        ? `✅ ${subFindStr.stretchExercises?.slice(0, 1).join(', ')}`
                                                        : '❌ нет'}
                                                    </div>
                                                  )}
                                                </div>
                                              )}
                                              {!subFindPat && !subFindAng && !subFindStr && (
                                                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6 }}>
                                                  Паттерны спины общие: тяги вертикаль/горизонталь · углы в норме ·
                                                  растяжка: тяга с паузой
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                    </div>
                                  )}
                                </div>
                              </CollapsibleCard>
                            );
                          })}
                        </div>
                      </CollapsibleCard>
                    );
                  })}
                  <div
                    style={{
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      opacity: 0.5,
                      lineHeight: 1.35,
                      padding: '6px 8px',
                      background: 'var(--surface-2, #181d26)',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    Прямой — сеты упражнений целевыми на мышцу · косвенный — от базы (жимы → трицепс/плечи, тяги →
                    бицепс, приседы → ягодицы/бицепс бедра) · эффективный = прямой + косвенный · недельный — пиковая
                    неделя, общий — сумма по всем неделям мезоцикла · статус по эффективному.
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      {/* Прогрессия весов по неделям (основные упражнения) — факт из плана */}
      {(() => {
        const totalW = W.length;
        const selW = Math.min(Math.max(1, bbWeekSel), totalW);
        const primaryExs = new Map<string, { name: string; muscle: string; weights: number[] }>();
        for (const w of W) {
          for (const s of w.sessions) {
            for (const e of s.exercises) {
              if (e.role !== 'primary') continue;
              const key = e.name;
              if (!primaryExs.has(key))
                primaryExs.set(key, { name: e.name, muscle: e.muscle, weights: new Array(totalW).fill(0) });
              const rec = primaryExs.get(key)!;
              rec.weights[w.week - 1] = e.workSets[0]?.weight || 0;
            }
          }
        }
        if (primaryExs.size === 0) return null;
        const top = [...primaryExs.values()].filter((e) => e.weights.some((w) => w > 0)).slice(0, 6);
        if (top.length === 0) return null;
        const startW = 0;
        return (
          <CollapsibleCard
            title="📈 Прогрессия весов (кг) — факт плана"
            defaultOpen={true}
            headerStyle={{
              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              color: 'var(--warning, #f59e0b)',
            }}
            badge={`нед ${selW}/${totalW}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, whiteSpace: 'nowrap' }}>1</span>
              <input
                type="range"
                min={1}
                max={totalW}
                value={selW}
                aria-label="Выбрать неделю для анализа прогрессии весов"
                onChange={(e) => setBbWeekSel(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--warning, #f59e0b)' }}
              />
              <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, whiteSpace: 'nowrap' }}>{totalW}</span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {top.map((ex) => {
                const wSel = ex.weights[selW - 1] || 0;
                const wStart = ex.weights[startW] || 0;
                const prev = selW > 1 ? ex.weights[selW - 2] || 0 : 0;
                const up = prev > 0 && wSel > prev;
                const down = prev > 0 && wSel < prev;
                const delta = wStart > 0 ? wSel - wStart : 0;
                const deltaStr = delta > 0 ? '+' + delta : delta < 0 ? String(delta) : '0';
                const pct = (() => {
                  if (wSel <= 0) return 0;
                  const nonZero = ex.weights.filter((v) => v > 0);
                  if (nonZero.length < 2) return null;
                  const mn = Math.min(...nonZero),
                    mx = Math.max(...nonZero);
                  if (mx === mn) return 100;
                  return Math.max(0, Math.min(100, Math.round(((wSel - mn) / (mx - mn)) * 100)));
                })();
                return (
                  <div
                    key={ex.name}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.4fr 0.7fr 0.7fr 1fr',
                      gap: 6,
                      alignItems: 'center',
                      padding: '7px 9px',
                      borderRadius: 10,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 600,
                        color: 'var(--text, #fff)',
                        fontSize: 11,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={ex.name}
                    >
                      {ex.name.substring(0, 22)}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.55 }}>
                      нед 1: <b style={{ color: 'var(--text, #fff)' }}>{wStart || '—'}</b> кг
                    </span>
                    <span
                      style={{ fontSize: 11, fontWeight: 800, color: up ? 'var(--success, #22c55e)' : down ? 'var(--danger, #ef4444)' : 'var(--warning, #f59e0b)' }}
                    >
                      {wSel ? wSel + ' кг' : '—'}
                      {wSel > 0 && delta !== 0 ? (
                        <span style={{ fontSize: 10, opacity: 0.8, marginLeft: 4 }}>({deltaStr})</span>
                      ) : null}
                    </span>
                    <span
                      style={{ height: 6, borderRadius: 6, background: 'var(--surface-2, #181d26)', overflow: 'hidden' }}
                    >
                      <span
                        style={{
                          display: 'block',
                          height: '100%',
                          width: (pct ?? 0) + '%',
                          background: up ? 'var(--success, #22c55e)' : down ? 'var(--danger, #ef4444)' : 'var(--warning, #f59e0b)',
                          transition: 'width 0.2s',
                        }}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text, #fff)', display: 'flex', gap: 12 }}>
              <span>🟢 +вес</span>
              <span>🟡 стабильно</span>
              <span>🔴 −вес (разгрузка)</span>
              <span style={{ opacity: 0.6, marginLeft: 'auto' }}>ползунок — выбор недели</span>
            </div>
          </CollapsibleCard>
        );
      })()}
      {/* <</B>> */}
    </>
  );
};

export interface BbQualityLoadChecksProps {
  ctx: BbQualityLoadCtx;
}

/** C — «Мусорный объём» + «Рекомендации» + графики объёма/RIR + ACWR + прогноз мезоцикла. */
export const BbQualityLoadChecks: React.FC<BbQualityLoadChecksProps> = ({ ctx }) => {
  const {
    quality,
    builtPlan,
    weakPoints,
    bbLevel,
    bbTrainingYears,
    specializationMode,
    specTargets,
    bbGoal,
    bbTrainingFocus,
    bbMethodology,
    bbVolGoal,
    trainingVolumeMode,
    bbEquipment,
    injuries,
    ratio,
  } = ctx;
  const W = builtPlan.weeks;
  return (
    <>
      {/* <<C>> */}
      <CollapsibleCard
        title="🗑 Мусорный объём"
        defaultOpen={false}
        headerStyle={{
          background: 'var(--danger-soft, rgba(255,71,87,0.14))',
          color: 'var(--danger, #ef4444)',
        }}
      >
        {(() => {
          const garbage = detectGarbageVolume(builtPlan.weeks, weakPoints, {
            level: bbLevel,
            trainingYears: bbTrainingYears,
            focusGroup: '',
            specialization: specializationMode,
            specializationTargets: specTargets,
          });
          const ruMuscleG = (m: string) => (MUSCLE_LABEL_RU as any)[m] || m;
          const ruReason = (r: string) =>
            r
              .replace(
                /Дублирование паттерна (\S+) для (\S+)/,
                'Дубль изоляции «$1» для «$2» — в одной сессии достаточно одной',
              )
              .replace(
                /Мышца (\S+) не входит в тег сессии (\S+)/,
                'Мышца «$1» не входит в день «$2» — проверьте совместимость сплита с выбранными группами',
              );
          const paramChips: string[] = [];
          paramChips.push(`уровень «${QL_LEVEL_RU[bbLevel] || bbLevel}»`);
          if (bbTrainingYears !== undefined) paramChips.push(`стаж ${bbTrainingYears}л`);
          paramChips.push(`цель «${QL_GOAL_RU[bbGoal] || bbGoal}»`);
          paramChips.push(`фокус ${QL_FOCUS_RU[bbTrainingFocus] || bbTrainingFocus}`);
          paramChips.push(`методика «${methodologySpecFor(bbMethodology).labelRu}»`);
          paramChips.push(`сплит ${builtPlan.pattern?.name || builtPlan.pattern?.id || '—'}`);
          paramChips.push(`объём ${QL_VOL_GOAL_RU[bbVolGoal] || bbVolGoal}${trainingVolumeMode === 'high' ? ' (объёмный)' : ''}`);
          if (weakPoints.length) paramChips.push(`слабые: ${weakPoints.map(qlMuscle).join(', ')}`);
          if (specializationMode) paramChips.push(`специализация ${specTargets.map(qlMuscle).join(' + ')}`);
          if (bbEquipment.length)
            paramChips.push(`оборудование: ${bbEquipment.slice(0, 3).map((eq) => QL_EQUIP_RU[eq] || eq).join(', ')}${bbEquipment.length > 3 ? '…' : ''}`);
          if (injuries.length) paramChips.push(`травм: ${injuries.length}`);
          if (garbage.length === 0) {
            return (
              <div
                style={{
                  ...CARD,
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -12,
                    right: -12,
                    width: 80,
                    height: 80,
                    borderRadius: 80,
                    background: 'transparent',
                  }}
                />
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: 'var(--success, #22c55e)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  🗑 Мусорный объём: чисто ✅{' '}
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'var(--success, #22c55e)',
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      padding: '2px 7px',
                      borderRadius: 20,
                      border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                    }}
                  >
                    соответствует параметрам
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 6, lineHeight: 1.5 }}>
                  Дублей изоляций не найдено. Для слабых/фокусных групп повтор паттерна допустим — учтена каноника{' '}
                  <span
                    style={{
                      fontFamily: 'ui-monospace, monospace',
                      background: 'var(--surface-2, #181d26)',
                      padding: '1px 4px',
                      borderRadius: 4,
                    }}
                  >
                    chest_upper→chest, delt_mid→shoulders
                  </span>
                  . Икры «стоя+сидя» — по дизайну 2 разных упражнения, не дубль. Проверка: compound-паттерны
                  (жим/тяга/присед) — не считаются мусором (разные углы — норма).
                </div>
                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {paramChips.map((p, i) => (
                    <span
                      key={i}
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #fff)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        padding: '2px 7px',
                        borderRadius: 20,
                      }}
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            );
          }
          return (
            <div
              style={{
                ...CARD,
                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: -10,
                  right: -10,
                  width: 90,
                  height: 90,
                  borderRadius: 90,
                  background: 'transparent',
                }}
              />
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: 'var(--danger, #ef4444)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                🗑 Мусорный объём: найдено {garbage.length}{' '}
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: 'var(--danger, #ef4444)',
                    background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                    padding: '2px 7px',
                    borderRadius: 20,
                    border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                  }}
                >
                  несоответствие параметрам
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 6, lineHeight: 1.5 }}>
                Дублирование изоляций: план содержит повторы одного паттерна для одной мышцы в одной сессии — при
                выбранных параметрах это избыточно. Для слабых/фокусных групп дубль <b>допустим</b> (учтена каноника),
                для остальных — мусор. Проверено по: {paramChips.slice(0, 6).join(' · ')}
                {paramChips.length > 6 ? ' …' : ''}.
              </div>
              <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                {garbage.slice(0, 6).map((g, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'flex-start',
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                      border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                    }}
                  >
                    <span
                      style={{
                        flexShrink: 0,
                        width: 22,
                        height: 22,
                        borderRadius: 7,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                        color: 'var(--danger, #ef4444)',
                        fontWeight: 800,
                        fontSize: 11,
                      }}
                    >
                      {i + 1}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #fff)' }}>
                        {g.exerciseName}{' '}
                        <span style={{ fontWeight: 400, opacity: 0.7 }}>
                          · {ruMuscleG(g.muscle)} · {g.sessionTag || 'день'}
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginTop: 2 }}>{ruReason(g.reason)}</div>
                      <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, marginTop: 2 }}>
                        Исправление: заменить на другой угол/хват или убрать (для слабых — оставить, если цель —
                        специализация).
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {garbage.length > 6 && (
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text, #fff)', textAlign: 'center', opacity: 0.7 }}>
                  …и ещё {garbage.length - 6} — откройте план, проверьте сессии
                </div>
              )}
              <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {paramChips.map((p, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 10,
                      color: 'var(--text, #fff)',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      padding: '2px 7px',
                      borderRadius: 20,
                    }}
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}
      </CollapsibleCard>
      {/* Рекомендации — единственные, детали уже в них (quality.details убраны как дубль) */}
      {quality.recommendations && quality.recommendations.length > 0 && (
        <CollapsibleCard
          title="💡 Рекомендации по качеству плана"
          defaultOpen={false}
          headerStyle={{
            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
            color: 'var(--warning, #f59e0b)',
          }}
        >
          <div style={{ ...CARD, background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)', marginBottom: 6, display: 'none' }}>
              💡 Рекомендации по качеству плана
            </div>
            {quality.recommendations.map((r, i) => (
              <div
                key={i}
                style={{
                  fontSize: 11,
                  color: 'var(--text, #fff)',
                  marginBottom: 3,
                  paddingLeft: 4,
                  borderLeft: '2px solid var(--warning, #f59e0b)',
                }}
              >
                {r}
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}
      {(() => {
        const vdata: WeekVolume[] = W.map((w) => {
          const muscles: Record<string, number> = {};
          w.sessions.forEach((s) =>
            s.exercises.forEach((e) => {
              if ((e as any).warmupActivator) return;
              const m = e.muscle || 'other';
              muscles[m] = (muscles[m] || 0) + e.sets;
            }),
          );
          return { week: w.week, totalSets: Object.values(muscles).reduce((a, b) => a + b, 0), muscles };
        });
        if (vdata.length < 2) return null;
        return (
          <CollapsibleCard
            title="📊 Объём по неделям (сетов)"
            defaultOpen={false}
            headerStyle={{
              background: 'var(--info-soft, rgba(56,189,248,0.14))',
              color: 'var(--info, #60a5fa)',
            }}
          >
            <div style={{ ...CARD }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 6 }}>
                📊 Объём по неделям (сетов)
              </div>
              <VolumeByWeekChart data={vdata} />
            </div>
          </CollapsibleCard>
        );
      })()}
      {(() => {
        const rdata: RirRecord[] = [];
        W.forEach((w) =>
          w.sessions.forEach((s) =>
            s.exercises.forEach((e) => {
              if ((e as any).warmupActivator || (e as any).rirMissing || !Number.isFinite(e.rir)) return;
              rdata.push({ week: w.week, exercise: e.name || e.muscle || '', rir: e.rir });
            }),
          ),
        );
        if (rdata.length < 2) return null;
        return (
          <CollapsibleCard
            title="📉 Динамика RIR по неделям"
            defaultOpen={false}
            headerStyle={{
              background: 'var(--surface-2, #181d26)',
              color: 'var(--accent-purple, #a855f7)',
            }}
          >
            <div style={{ ...CARD, marginTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a855f7)', marginBottom: 6 }}>
                📉 Динамика RIR по неделям
              </div>
              <RirDriftChart data={rdata} />
            </div>
          </CollapsibleCard>
        );
      })()}
      <CollapsibleCard
        title="📈 Оценка тренировочной нагрузки"
        defaultOpen={false}
        headerStyle={{
          background: 'var(--info-soft, rgba(56,189,248,0.14))',
          color: 'var(--info, #60a5fa)',
        }}
      >
        <div style={{ ...CARD, background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--info-soft, rgba(56,189,248,0.14))' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 6, display: 'none' }}>
            📈 Оценка тренировочной нагрузки
          </div>
          {!ratio ? (
            <div style={SMALL}>Недостаточно данных sRPE для расчёта ACWR. Ведите дневник тренировок.</div>
          ) : (
            <div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <span style={SMALL}>
                  ACWR:{' '}
                  <b
                    style={{
                      color: ratio.ratio > 1.5 ? 'var(--danger, #ef4444)' : ratio.ratio > 1.3 ? 'var(--bb-tint-eab308, #eab308)' : 'var(--success, #22c55e)',
                      fontSize: 14,
                    }}
                  >
                    {ratio.ratio.toFixed(2)}
                  </b>
                </span>
                <span
                  style={{
                    padding: '3px 8px',
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: 700,
                    background:
                      ratio.zone === 'dangerous'
                        ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                        : ratio.zone === 'caution'
                          ? 'rgba(234,179,8,0.15)'
                          : 'var(--accent-soft, rgba(0,230,138,0.14))',
                    color: ratio.zone === 'dangerous' ? 'var(--danger, #ef4444)' : ratio.zone === 'caution' ? 'var(--bb-tint-eab308, #eab308)' : 'var(--success, #22c55e)',
                  }}
                >
                  {ratio.zone === 'dangerous'
                    ? '⛔ Опасно'
                    : ratio.zone === 'caution'
                      ? '⚠ Осторожно'
                      : ratio.zone === 'optimal'
                        ? '✅ Оптимум'
                        : '⬇ Недотрен'}
                </span>
              </div>
              <div style={{ marginTop: 6, ...SMALL }}>
                Хроническая нагрузка (28д) vs острая (7д). Цель: 0.8–1.3. Повышенный риск / разгрузка при {`>`}1.3 (критический пик {`>`}1.5).
              </div>
            </div>
          )}
        </div>
      </CollapsibleCard>
      {/* Дополнительно: прогноз прогрессии — карточка в стиле всех карточек шага */}
      <CollapsibleCard
        title="🔧 Дополнительно: прогноз прогрессии"
        defaultOpen={false}
        headerStyle={{
          background: 'var(--info-soft, rgba(56,189,248,0.14))',
          color: 'var(--info, #60a5fa)',
        }}
        badge={`${W.length} нед`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <MesocycleProgressionCard
            weeks={W.length}
            startVolumeSets={Math.round(
              W.reduce(
                (s, w) =>
                  s + w.sessions.reduce((ss, sess) => ss + sess.exercises.filter((e: any) => !e.warmupActivator).reduce((sss, e) => sss + e.sets, 0), 0),
                0,
              ) / Math.max(1, W.length),
            )}
            startIntensityPct={bbTrainingFocus === 'strength' ? 0.78 : bbTrainingFocus === 'endurance' ? 0.62 : 0.7}
            startRIR={(() => {
              const exs = W[0]?.sessions.flatMap(s => s.exercises || []).filter((e: any) => !e.warmupActivator && Number.isFinite(e.rir)) || [];
              return exs.length ? Math.round((exs.reduce((a, e) => a + e.rir, 0) / exs.length) * 10) / 10 : 2;
            })()}
            goal={bbTrainingFocus === 'strength' ? 'strength' : 'hypertrophy'}
            title="Прогрессия мезоцикла (ББ)"
            hideApply
          />
        </div>
      </CollapsibleCard>
      {/* <</C>> */}
    </>
  );
};
