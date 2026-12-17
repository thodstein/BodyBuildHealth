import React from 'react';
import { fiberPct, fiberTargetG } from '../../../../core/fiber-target';

interface MacroSummaryProps {
  dayTotals: { kcal: number; p: number; f: number; c: number };
  targets?: { kcal: number; protein: number; fats: number; carbs: number };
  /**
   * Клетчатка за день, г — из `dayMicros.fiber_g` (считается из продуктов:
   * FOOD_DB `fiber`, OFF/USDA, этикетка/фото). Норма — 14 г/1000 ккал (AI),
   * поэтому у неё нет отдельного поля в `targets`.
   */
  fiber?: number;
}

export const MacroSummary: React.FC<MacroSummaryProps> = ({ dayTotals, targets, fiber }) => {
  const t = targets || { kcal: 2500, protein: 160, fats: 70, carbs: 300 };

  const items = [
    {
      l: 'Ккал',
      v: Math.round(dayTotals.kcal),
      t: t.kcal,
      u: '',
      c: '#00e68a',
      icon: '🔥',
      bg: 'rgba(0,230,138,0.08)',
    },
    {
      l: 'Белки',
      v: Math.round(dayTotals.p),
      t: t.protein,
      u: 'г',
      c: '#3b82f6',
      icon: '🥩',
      bg: 'rgba(59,130,246,0.08)',
    },
    { l: 'Жиры', v: Math.round(dayTotals.f), t: t.fats, u: 'г', c: '#f59e0b', icon: '🧈', bg: 'rgba(245,158,11,0.08)' },
    {
      l: 'Углев.',
      v: Math.round(dayTotals.c),
      t: t.carbs,
      u: 'г',
      c: '#f97316',
      icon: '🍞',
      bg: 'rgba(249,115,22,0.08)',
    },
  ];

  const remainingKcal = Math.round(t.kcal - dayTotals.kcal);
  const isOverKcal = remainingKcal < 0;
  const kcalPct = t.kcal > 0 ? Math.min(100, Math.round((dayTotals.kcal / t.kcal) * 100)) : 0;
  const r = 14;
  const circ = 2 * Math.PI * r;
  const dash = (circ * kcalPct) / 100;
  // Клетчатка: норма 14 г/1000 ккал (AI) масштабируется под цель по калориям.
  const fiberG = Number.isFinite(Number(fiber)) ? Math.max(0, Math.round(Number(fiber) * 10) / 10) : 0;
  const fiberTarget = fiberTargetG(t.kcal);
  const fiberPercent = fiberPct(fiberG, fiberTarget);
  const fiberMet = fiberPercent >= 100;
  return (
    <>
      <div
        className="nut-macrosum nd-macros"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}
      >
        {items.map((m) => {
          // FIX button-audit: процент считаем ДО обрезки — иначе «150 %» показывалось как «100 %»
  // и перебор белка/углеводов никогда не помечался (isOver был недостижим).
  const rawPct = m.t > 0 ? Math.round((m.v / m.t) * 100) : 0;
  const pct = Math.min(100, rawPct);
          const isOver = rawPct > 100;
          return (
            <div
              key={m.l}
              data-over={isOver}
              className="nd-macro"
              style={{
                padding: '10px 8px',
                borderRadius: 14,
                background: m.bg,
                border: `1px solid ${isOver ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.06)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                minHeight: 56,
                boxShadow: isOver ? '0 4px 12px rgba(239,68,68,0.15)' : '0 2px 8px rgba(0,0,0,0.15)',
                backdropFilter: 'blur(6px)',
                transition: 'transform 0.15s, box-shadow 0.15s',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 10, color: m.c, fontWeight: 600 }}>
                  {m.icon} {m.l}
                </span>
                <span style={{ fontSize: 9, color: isOver ? '#ef4444' : 'rgba(255,255,255,0.5)', fontWeight: 600 }}>
                  {rawPct}%
                </span>
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1, letterSpacing: -0.5 }}>
                {m.v}
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', fontWeight: 400 }}>
                  /{m.t}
                  {m.u}
                </span>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, pct)}%`,
                    borderRadius: 2,
                    background: isOver ? '#ef4444' : m.c,
                    transition: 'width 0.4s',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {fiberTarget > 0 && (
        <div
          className="nd-fiber"
          data-met={fiberMet}
          data-empty={fiberG === 0}
          title="Норма 14 г на 1000 ккал дневной цели (Adequate Intake; PMID 26514720)"
          style={{
            marginTop: 6,
            padding: '8px 12px',
            borderRadius: 12,
            background: 'rgba(163,230,53,0.07)',
            border: `1px solid ${fiberMet ? 'rgba(34,197,94,0.25)' : 'rgba(163,230,53,0.18)'}`,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            <span style={{ color: '#a3e635' }}>🌾 Клетчатка</span>
            <span style={{ color: '#fff' }}>
              {fiberG} / {fiberTarget} г
              <span style={{ marginLeft: 6, color: fiberMet ? '#22c55e' : '#f59e0b' }}>{fiberPercent}%</span>
            </span>
          </div>
          <div
            style={{
              marginTop: 4,
              height: 4,
              borderRadius: 2,
              background: 'rgba(255,255,255,0.06)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, fiberPercent)}%`,
                borderRadius: 2,
                background: fiberMet ? '#22c55e' : '#a3e635',
                transition: 'width 0.4s',
              }}
            />
          </div>
          <div style={{ marginTop: 3, fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>
            норма 14 г на 1000 ккал (AI) · из продуктов и сухой клетчатки
          </div>
        </div>
      )}
      {(() => {
        const dp = Number(dayTotals?.p) || 0;
        const df = Number(dayTotals?.f) || 0;
        const dc = Number(dayTotals?.c) || 0;
        const tp = Number(t?.protein) || 0;
        const tf = Number(t?.fats) || 0;
        const tc = Number(t?.carbs) || 0;
        const remP = Math.round((tp - dp) * 10) / 10;
        const remF = Math.round((tf - df) * 10) / 10;
        const remC = Math.round((tc - dc) * 10) / 10;
        const macroE = dp * 4 + df * 9 + dc * 4;
        const pctP = macroE > 0 ? Math.round(((dp * 4) / macroE) * 100) : 0;
        const pctF = macroE > 0 ? Math.round(((df * 9) / macroE) * 100) : 0;
        const pctC = macroE > 0 ? Math.max(0, 100 - pctP - pctF) : 0;
        const fmtRem = (val: number, label: string) =>
          val < 0 ? `${label} +${Math.abs(val)}г` : `${label} ${val}г`;
        return (
          <div
            className="nd-macro-remain"
            data-over={isOverKcal}
            style={{
              marginTop: 6,
              padding: '8px 12px',
              borderRadius: 12,
              background: isOverKcal ? 'rgba(239,68,68,0.08)' : 'rgba(0,230,138,0.06)',
              border: `1px solid ${isOverKcal ? 'rgba(239,68,68,0.2)' : 'rgba(0,230,138,0.12)'}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, minWidth: 0 }}>
              <span style={{ fontSize: 11, color: isOverKcal ? '#ef4444' : '#00e68a', fontWeight: 700 }}>
                {isOverKcal ? `Перебор ${Math.abs(remainingKcal)} ккал` : `Осталось ${remainingKcal} ккал`}
              </span>
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>
                {isOverKcal ? '˃ цель' : t.kcal > 0 ? `${Math.round((remainingKcal / t.kcal) * 100)}% от цели` : 'Цель не задана'}
                {(tp > 0 || tf > 0 || tc > 0) && (
                  <>
                    {' '}· Остаток БЖУ:{' '}
                    <span style={{ color: remP < 0 ? '#ef4444' : '#60a5fa', fontWeight: 600 }}>{fmtRem(remP, 'Б')}</span> ·{' '}
                    <span style={{ color: remF < 0 ? '#ef4444' : '#fbbf24', fontWeight: 600 }}>{fmtRem(remF, 'Ж')}</span> ·{' '}
                    <span style={{ color: remC < 0 ? '#ef4444' : '#fb923c', fontWeight: 600 }}>{fmtRem(remC, 'У')}</span>
                  </>
                )}
              </span>
              {macroE > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                  <div
                    style={{
                      display: 'flex',
                      height: 4,
                      borderRadius: 99,
                      overflow: 'hidden',
                      background: 'rgba(255,255,255,0.08)',
                    }}
                  >
                    <div style={{ width: `${pctP}%`, background: '#60a5fa' }} />
                    <div style={{ width: `${pctF}%`, background: '#fbbf24' }} />
                    <div style={{ width: `${pctC}%`, background: '#fb923c' }} />
                  </div>
                  <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>
                    Энергия: Б {pctP}% · Ж {pctF}% · У {pctC}%
                  </span>
                </div>
              )}
            </div>
            <div style={{ position: 'relative', width: 36, height: 36, flexShrink: 0 }}>
              <svg width={36} height={36} style={{ transform: 'rotate(-90deg)' }}>
                <circle cx={18} cy={18} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={3} />
                <circle
                  cx={18}
                  cy={18}
                  r={r}
                  fill="none"
                  stroke={isOverKcal ? '#ef4444' : '#00e68a'}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeDasharray={`${dash} ${circ - dash}`}
                  style={{ transition: 'stroke-dasharray 0.5s' }}
                />
              </svg>
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10,
                  fontWeight: 800,
                  color: isOverKcal ? '#ef4444' : '#00e68a',
                }}
              >
                {kcalPct}%
              </span>
            </div>
          </div>
        );
      })()}
    </>
  );
};
