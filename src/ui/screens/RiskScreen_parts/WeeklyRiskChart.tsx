import React, { useState, useMemo } from 'react';
import type { WeeklyRiskDynamics } from '../../../engines/weekly-risk-dynamics.engine';
import { getRiskColor } from '../../../core/utils/risk-colors';

interface Props {
  dynamics: WeeklyRiskDynamics;
  selectedWeek: number | null;
  onWeekSelect: (w: number | null) => void;
  mode: 'week' | 'average';
  onModeChange: (m: 'week' | 'average') => void;
}

export const WeeklyRiskChart: React.FC<Props> = ({ dynamics, selectedWeek, onWeekSelect, mode, onModeChange }) => {
  const rawData = dynamics.weeks || [];
  const [hoverWeek, setHoverWeek] = useState<number | null>(null);
  const displayWeek = hoverWeek != null ? hoverWeek : selectedWeek;

  if (rawData.length === 0) return <div style={{ color: 'var(--text, #f8fafc)',textAlign:'center',padding:20 }}>Нет данных динамики</div>;

  // NOTE: тоггл «Средний/Понедельно» раньше ни на что не влиял (мёртвый
  // контрол): обе ветки рисовали одни и те же точки. «Средний» теперь —
  // нарастающее среднее с начала курса (сглаживает пики накопления/смыва).
  const data = mode === 'average'
    ? (() => {
        let sumRaw = 0;
        let sumNet = 0;
        return rawData.map((d, i) => {
          sumRaw += d.overallRaw;
          sumNet += d.overallNet;
          return { ...d, overallRaw: sumRaw / (i + 1), overallNet: sumNet / (i + 1) };
        });
      })()
    : rawData;

  const maxVal = Math.max(...data.map(d => Math.max(d.overallNet, d.overallRaw)), 5);
  const pad = { top: 14, right: 16, bottom: 30, left: 38 };
  const chartW = 340;
  const chartH = 190;
  const cw = chartW - pad.left - pad.right;
  const ch = chartH - pad.top - pad.bottom;
  const stepX = cw / Math.max(1, data.length - 1);

  const toX = (i: number) => pad.left + i * stepX;
  const toY = (v: number) => pad.top + ch - (v / maxVal) * ch;

  const rawPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${toX(i)},${toY(d.overallRaw)}`).join(' ');
  const netPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${toX(i)},${toY(d.overallNet)}`).join(' ');

  // NOTE: курс могли укоротить при выбранной дальней неделе — клампим только
  // отображение (состояние родителя не трогаем), иначе подсветка и карточка
  // пропадали/уезжали за график.
  const safeWeek = displayWeek != null ? Math.min(Math.max(0, displayWeek), data.length - 1) : null;
  const activePoint = safeWeek != null ? data[safeWeek] : null;

  return (
    <div className="card risk-weekly-chart" style={{ padding: 16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, marginBottom:10, flexWrap:'wrap' }}>
        <span style={{ fontSize:14, fontWeight:800, color: 'var(--text, #f8fafc)' }}>📈 Динамика рисков</span>
        <div style={{ display:'flex', gap:4, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:999, padding:3 }}>
          {(['average','week'] as const).map(m => (
            <button key={m} onClick={() => onModeChange(m)} style={{
              minHeight:48, padding:'10px 18px', borderRadius:999, fontSize:13, fontWeight:800, cursor:'pointer', border:'none',
              background: mode === m ? 'var(--accent)' : 'transparent',
              color: mode === m ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))', transition:'all 0.15s',
            }}>{m === 'average' ? 'Средний' : 'Понедельно'}</button>
          ))}
        </div>
      </div>

      {/* Hover/Selected values card */}
      {activePoint && (
        <div style={{ display:'flex', gap:12, alignItems:'center', marginBottom:8, padding:'10px 12px', borderRadius:12, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
          <div style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)' }}>Нед. {activePoint.week}{mode === 'average' ? ' · среднее' : ''}</div>
          <div style={{ fontSize:13, fontWeight:800, color:getRiskColor(activePoint.overallNet) }}>Net: {Math.round(activePoint.overallNet)}%</div>
          <div style={{ fontSize:13, fontWeight:800, color:getRiskColor(activePoint.overallRaw) }}>Raw: {Math.round(activePoint.overallRaw)}%</div>
        </div>
      )}

      <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width:'100%', height:'auto', display:'block' }}>
        {/* Grid */}
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const y = toY(maxVal * f);
          return (
            <g key={f}>
              <line x1={pad.left} y1={y} x2={chartW - pad.right} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth={0.5} />
              <text x={pad.left - 4} y={y + 3} fill="var(--text, #f8fafc)" fontSize={10} fontWeight={700} textAnchor="end">{Math.round(maxVal * f)}%</text>
            </g>
          );
        })}

        {/* Raw area fill */}
        <path d={`${rawPath} L${toX(data.length - 1)},${pad.top + ch} L${toX(0)},${pad.top + ch} Z`} fill="rgba(239,68,68,0.06)" />
        {/* Net area fill */}
        <path d={`${netPath} L${toX(data.length - 1)},${pad.top + ch} L${toX(0)},${pad.top + ch} Z`} fill="rgba(0,230,138,0.08)" />

        {/* Raw line — bold and visible */}
        <path d={rawPath} fill="none" stroke="#ef4444" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        {/* Net line */}
        <path d={netPath} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />

        {/* Raw dots */}
        {data.map((d, i) => (
          <circle key={`r${i}`} cx={toX(i)} cy={toY(d.overallRaw)} r={3} fill="#ef4444" opacity={0.7} />
        ))}

        {/* Net dots */}
        {data.map((d, i) => (
          <circle key={`n${i}`} cx={toX(i)} cy={toY(d.overallNet)} r={4} fill="var(--accent)"
            style={{ cursor:'pointer' }}
            onClick={() => onWeekSelect(i)}
            onMouseEnter={() => setHoverWeek(i)}
            onMouseLeave={() => setHoverWeek(null)} />
        ))}

        {/* Selected week highlight */}
        {safeWeek != null && (
          <>
            <line x1={toX(safeWeek)} y1={pad.top} x2={toX(safeWeek)} y2={pad.top + ch}
              stroke="var(--accent)" strokeWidth={1} strokeDasharray="3 3" opacity={0.4} />
            <circle cx={toX(safeWeek)} cy={toY(data[safeWeek].overallNet)} r={7} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
            <circle cx={toX(safeWeek)} cy={toY(data[safeWeek].overallRaw)} r={5} fill="none" stroke="#ef4444" strokeWidth={2} />
          </>
        )}

        {/* X axis labels */}
        {data.map((d, i) => i % Math.max(1, Math.floor(data.length / 6)) === 0 ? (
          <text key={`l${i}`} x={toX(i)} y={chartH - 8} fill="var(--text, #f8fafc)" fontSize={10} fontWeight={700} textAnchor="middle">Нед.{d.week}</text>
        ) : null)}
      </svg>

      {/* Slider for week selection — APK: крупный тач */}
      <div style={{ marginTop: 10, display:'flex', alignItems:'center', gap:10 }}>
        <span style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap', minWidth:30, textAlign:'right' }}>
          {data.length > 0 ? `1` : ''}
        </span>
        <input type="range" min={0} max={Math.max(0, data.length - 1)} value={safeWeek ?? 0}
          onChange={e => {
            const idx = Number(e.target.value);
            onWeekSelect(idx);
            setHoverWeek(null);
          }}
          style={{ flex:1, accentColor:'var(--accent)', height:28, cursor:'pointer' }} />
        <span style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap', minWidth:30 }}>
          {data.length > 0 ? `${data.length}` : ''}
        </span>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0 2px', marginTop:2, minHeight:44 }}>
        {data.slice(0, Math.min(7, data.length)).map((d, i) => {
          // NOTE: короткий курс (<7 нед): точка на каждую неделю. Раньше формула
          // round((len-1)*i/6) давала дубли (при 3 неделях — [0,0,1]) и последняя
          // неделя была недостижима через точки.
          const idx = data.length <= 7 ? i : Math.round((data.length - 1) * i / 6);
          return (
            <span key={i} role="button" tabIndex={0} aria-label={`Неделя ${data[idx] ? data[idx].week : idx + 1}`}
              onClick={() => { onWeekSelect(idx); setHoverWeek(null); }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onWeekSelect(idx); setHoverWeek(null); } }} style={{
              width:44, height:44, borderRadius:'50%', cursor:'pointer', flexShrink:0,
              background: safeWeek === idx
                ? 'radial-gradient(circle, var(--accent) 0 5px, transparent 5.5px)'
                : 'radial-gradient(circle, rgba(255,255,255,0.12) 0 5px, transparent 5.5px)',
              boxShadow: safeWeek === idx ? 'none' : 'none',
              transition:'all 0.2s',
            }} />
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display:'flex', gap:16, marginTop:10, fontSize:12, fontWeight:700, color: 'var(--text, #f8fafc)', justifyContent:'center' }}>
        <span style={{ display:'flex', alignItems:'center', gap:4 }}>
          <span style={{ width:16, height:3, background:'var(--accent)', borderRadius:2 }} /> Net риск
        </span>
        <span style={{ display:'flex', alignItems:'center', gap:4 }}>
          <span style={{ width:16, height:3, background:'#ef4444', borderRadius:2 }} /> Raw риск
        </span>
      </div>
    </div>
  );
};
