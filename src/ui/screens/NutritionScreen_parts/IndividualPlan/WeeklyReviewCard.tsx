/**
 * WeeklyReviewCard.tsx — «📅 Недельный разбор» (PRO): план → факт → коррекция.
 * Приверженность + EWMA-тренд веса + адаптивный TDEE + рекомендация. Только подача.
 */
import React, { useMemo } from 'react';
import { GlassCard } from './ui';
import {
  buildWeeklyReview,
  type WeeklyReviewDay,
  type WeeklyReviewWeightEntry,
} from './planner-weekly-review.engine';

interface Props {
  days: WeeklyReviewDay[];
  targetKcal: number;
  targetProteinG: number;
  weightLog: WeeklyReviewWeightEntry[];
  goal: string;
  formulaPriorTdee?: number;
  windowDays?: number;
  onApplyKcalAdjust?: (delta: number) => void;
}

const VERDICT_COLOR: Record<string, string> = { on_track: '#22c55e', too_slow: '#f59e0b', too_fast: '#f97316', plateau: '#8b5cf6', no_data: '#60a5fa' };
const VERDICT_LABEL: Record<string, string> = { on_track: '✅ В цели', too_slow: '🐢 Медленно', too_fast: '🐇 Быстро', plateau: '⛰️ Плато', no_data: '📭 Мало данных' };

export const WeeklyReviewCard: React.FC<Props> = ({
  days,
  targetKcal,
  targetProteinG,
  weightLog,
  goal,
  formulaPriorTdee,
  windowDays,
  onApplyKcalAdjust,
}) => {
  const r = useMemo(
    () => buildWeeklyReview({ days, targetKcal, targetProteinG, weightLog, goal, formulaPriorTdee, windowDays }),
    [days, targetKcal, targetProteinG, weightLog, goal, formulaPriorTdee, windowDays],
  );
  if (r.loggedDays === 0) return null;
  const color = VERDICT_COLOR[r.verdict] || '#60a5fa';
  const rate = r.weightRatePctPerWeek;
  const at = r.adaptiveTdee;
  const confPct = at ? Math.round(at.confidence * 100) : 0;

  return (
    <GlassCard title="Недельный разбор" icon="📅" color={color}>
      <div data-weekly-review="1" data-verdict={r.verdict}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          <span data-wr-chip="adherence" style={{ padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 800, background: `${color}18`, border: `1px solid ${color}44`, color: '#fff' }}>{VERDICT_LABEL[r.verdict]}</span>
          <span style={{ padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: 'rgba(96,165,250,0.12)', border: '1px solid rgba(96,165,250,0.3)', color: '#fff' }}>📆 {r.loggedDays}/{r.windowDays} дн.</span>
          <span data-wr-chip="adherence-pct" style={{ padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)', color: '#fff' }}>🎯 приверженность {r.adherencePct}%</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
          <div style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontSize: 10, color: '#fff' }}>Средние за окно</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{r.avgKcal} ккал · Б {r.avgProteinG}</div>
            <div style={{ fontSize: 9.5, color: '#fff' }}>цель {targetKcal} · Б {targetProteinG}</div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontSize: 10, color: '#fff' }}>Вес (тренд)</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {r.weightEndKg != null ? `${r.weightEndKg} кг` : '—'}
              {r.weightDeltaKg != null && <span style={{ color: r.weightDeltaKg < 0 ? '#22c55e' : '#f59e0b', fontWeight: 800 }}>{` (${r.weightDeltaKg > 0 ? '+' : ''}${r.weightDeltaKg})`}</span>}
            </div>
            <div style={{ fontSize: 9.5, color: '#fff' }}>{rate != null ? `${rate}%/нед (цель ${r.targetRatePctPerWeek}%)` : 'нет данных веса'}</div>
            {r.longWeightRatePctPerWeek != null && <div style={{ fontSize: 9.5, color: '#fff' }}>28 дн: {r.longWeightRatePctPerWeek}%/нед</div>}
          </div>
        </div>
        {at && (
          <div
            data-wr-adaptive="1"
            style={{
              padding: '7px 9px',
              borderRadius: 10,
              marginBottom: 8,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.07)',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 4 }}>
              <div>
                <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.72)' }}>Расчётный TDEE</div>
                <div data-wr-tdee style={{ fontSize: 12, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {at.estimatedTdee} ккал
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.72)' }}>Тренд веса</div>
                <div data-wr-trend style={{ fontSize: 12, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                  {at.trendWeightKg != null ? `${at.trendWeightKg.toFixed(1)} кг` : '—'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.72)' }}>Уверенность</div>
                <div data-wr-confidence style={{ fontSize: 12, fontWeight: 800, color: at.allowAutoApply ? '#22c55e' : '#f59e0b', fontVariantNumeric: 'tabular-nums' }}>
                  {confPct}% · {at.validLogDays} полных дн.
                </div>
              </div>
            </div>
            <div data-wr-rationale style={{ fontSize: 10, lineHeight: 1.4, color: 'rgba(255,255,255,0.88)' }}>
              {at.rationale}
            </div>
          </div>
        )}
        <div data-wr-reco style={{ fontSize: 10.5, lineHeight: 1.5, color: '#fff' }}>
          {r.kcalAdjust !== 0 && <span style={{ fontWeight: 800, color: '#f59e0b' }}>{r.kcalAdjust > 0 ? `+${r.kcalAdjust}` : r.kcalAdjust} ккал/день · </span>}
          {r.recommendation}
        </div>
        {r.kcalAdjust !== 0 && onApplyKcalAdjust && (
          <>
            {at && !at.allowAutoApply && (
              <div
                data-wr-low-confidence
                style={{
                  marginTop: 8,
                  padding: '6px 8px',
                  borderRadius: 8,
                  fontSize: 10,
                  lineHeight: 1.35,
                  color: '#fde68a',
                  background: 'rgba(245,158,11,0.12)',
                  border: '1px solid rgba(245,158,11,0.3)',
                }}
              >
                ⚠ Низкая уверенность модели ({confPct}%, {at.validLogDays} полных дн.) — проверьте данные перед ручным применением.
              </div>
            )}
            <button
              data-wr-apply
              onClick={() => onApplyKcalAdjust(r.kcalAdjust)}
              style={{
                marginTop: 8, minHeight: 44, width: '100%', padding: '8px 12px', borderRadius: 12, cursor: 'pointer',
                fontSize: 12, fontWeight: 800, color: '#0A0A0A', border: 'none',
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              }}
            >
              {at && !at.allowAutoApply
                ? `Применить вручную ${r.kcalAdjust > 0 ? `+${r.kcalAdjust}` : r.kcalAdjust} ккал/день`
                : `Применить ${r.kcalAdjust > 0 ? `+${r.kcalAdjust}` : r.kcalAdjust} ккал/день`}
            </button>
          </>
        )}
      </div>
    </GlassCard>
  );
};
