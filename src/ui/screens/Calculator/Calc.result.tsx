import React, { useState } from 'react';
import type { LabDelta, SystemRisk, ScheduleItem } from '../../../engines/support-plan';
import { SYNERGY_ID_LABELS } from '../../../engines/support-plan';
import { GLASS, BADGE } from './Calc.types';

export function RiskBar({ label, icon, value }: { label: string; icon: string; value: number }) {
  const c = value >= 60 ? '#ef4444' : value >= 30 ? '#fbbf24' : '#22c55e';
  return <div className="calc-riskbar" style={{ ...GLASS, padding: '6px 10px', marginBottom: 3 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <span>{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9 }}>
          <span style={{ color: 'var(--text)', fontWeight: 600 }}>{label}</span>
          <span style={{ color: c, fontWeight: 800 }}>{value}%</span>
        </div>
        <div style={{ height: 4, background: 'var(--surface-2, #181d26)', borderRadius: 2, marginTop: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.min(value, 100)}%`, background: c, borderRadius: 2 }} />
        </div>
      </div>
    </div>
  </div>;
}

/** Индекс системной модели V7: значения — усл. ед. эвристики (не %, без клинической шкалы). */
export function MechanismView({ sys }: { sys: SystemRisk }) {
  const [open, setOpen] = useState(false);
  const hasTzData = sys.mechanisms.some(m => m.mechId !== undefined);
  const tzBadge = hasTzData
    ? <span style={{ fontSize: 9, fontWeight: 700, color: '#00e68a', background: 'rgba(0,230,138,0.1)', padding: '1px 4px', borderRadius: 4, marginRight: 4 }}>TZ</span>
    : <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))', background: 'var(--surface-2, #181d26)', padding: '1px 4px', borderRadius: 4, marginRight: 4 }}>эвр</span>;
  return <div className="calc-mechview">
    <div onClick={() => setOpen(!open)} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '4px 0' }}>
      {tzBadge}
      <span style={{ fontSize: 10, fontWeight: 600 }}>{sys.icon} {sys.label}</span>
      <span style={{ marginLeft: 'auto', fontSize: 9, fontWeight: 800, color: 'var(--text, #f8fafc)', fontVariantNumeric: 'tabular-nums' }}>{sys.rawScore} → {sys.afterSupport} усл. ед.</span>
      <span style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{open ? '▲' : '▼'}</span>
    </div>
    {open && <div style={{ paddingLeft: 12 }}>{sys.mechanisms.map(m => {
      const qColor = m.q_label === 'A' ? '#22c55e' : m.q_label === 'B' ? '#fbbf24' : m.q_label === 'C' ? '#f97316' : 'var(--text-dim, rgba(248,250,252,0.68))';
      return <div key={m.id} style={{ marginBottom: 4, fontSize: 9, color: m.active ? 'var(--text)' : 'var(--text-dim, rgba(248,250,252,0.68))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <div style={{ width: 4, height: 4, borderRadius: '50%', background: m.active ? '#fbbf24' : 'rgba(255,255,255,0.15)' }} />
          <span style={{ flex: 1 }}>{m.name}</span>
          {m.mechId && <span style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{m.mechId}</span>}
          <span style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))', fontVariantNumeric: 'tabular-nums' }}>{m.contribution} усл. ед.</span>
        </div>
        {hasTzData && m.mechId && <div style={{ paddingLeft: 8, marginTop: 1, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {m.weight !== undefined && <span style={{ color: '#818cf8' }}>w={m.weight}</span>}
          {m.m_i !== undefined && <span style={{ color: '#06b6d4' }}>m={m.m_i.toFixed(2)}</span>}
          {m.E_i !== undefined && <span style={{ color: '#a855f7' }}>E={m.E_i.toFixed(2)}</span>}
          {m.k_used !== undefined && m.k_used > 0 && <span style={{ color: '#22c55e' }}>k={m.k_used.toFixed(2)}</span>}
          {m.q_label && <span style={{ color: qColor, fontWeight: 700 }}>док:{m.q_label}</span>}
        </div>}
      </div>;
    })}</div>}
  </div>;
}

export function SchedBlock({ items, title }: { items: ScheduleItem[]; title: string }) {
  if (items.length === 0) return null;
  return <div className="calc-schedblock" style={{ marginBottom: 6 }}>
    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text)', marginBottom: 3 }}>{title}</div>
    {items.map(item =>
      <div key={item.substanceId} style={{ ...GLASS, padding: '5px 10px', marginBottom: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 12 }}>💊</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--text)' }}>{item.name}</div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{item.instructions}</div>
        </div>
        <span style={{ fontSize: 9, color: 'var(--accent)', fontWeight: 700, whiteSpace: 'nowrap' }}>{item.dose}</span>
        {item.synergyGroup && <span style={BADGE('#818cf8')}>{SYNERGY_ID_LABELS[item.synergyGroup]?.slice(0, 10)}</span>}
      </div>
    )}
  </div>;
}

export function LabDeltaView({ deltas }: { deltas: LabDelta[] }) {
  if (deltas.length === 0) return <div className="calc-labdelta" style={{ ...GLASS, padding: 12, textAlign: 'center', fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>Нет данных</div>;
  const critical = deltas.filter(d => d.trend === 'critical');
  const worsening = deltas.filter(d => d.trend === 'worsening');
  const unproven = deltas.filter(d => d.trend === 'unproven');
  // Проход 137: значения показаны в каноне (той же единице, что и направление стрелки),
  // поэтому единица печатается в подсказке строки. `changed` — «изменился, но шкалы,
  // которая говорит, хуже это или лучше, в приложении нет»: не зелёный и не жёлтый.
  // Проход 156: `unproven` — в бланке граница, и записи не доказывают ни сторону, ни
  // величину («>1000 → 2000»). Такой тренд не попадает ни в «критические», ни в
  // «ухудшение» и не рисуется зелёной галочкой.
  const trendMark = (t: LabDelta['trend']) =>
    t === 'critical' ? '❗' : t === 'worsening' ? '⚠' : t === 'changed' ? '⇄' : t === 'unproven' ? '?' : '✓';
  const trendColor = (t: LabDelta['trend']) =>
    t === 'critical' ? '#ef4444' : t === 'worsening' ? '#fbbf24' : t === 'changed' ? 'var(--text-dim, rgba(248,250,252,0.68))' : t === 'unproven' ? '#94a3b8' : '#22c55e';
  // Проход 139: в анализе мочи те же подписи, что в крови («Glucose»). Без пометки
  // две строки с одним именем выглядели одной находкой, а ключ списка совпадал.
  const name = (d: LabDelta) => d.panel === 'panelUrinalysis' ? `${d.marker} (моча)` : d.marker;
  // Проход 158: карточка показывает 16 строк, но остальные не исчезают молча —
  // их число называется, и они остаются в полном списке анализов.
  const shown = deltas.slice(0, 16);
  const hidden = deltas.length - shown.length;
  return <div className="calc-labdelta">
    {critical.length > 0 && <div style={{ marginBottom: 4 }}><span style={{ fontSize: 9, fontWeight: 700, color: '#fca5a5' }}>⚠ Критические: {critical.map(name).join(', ')}</span></div>}
    {worsening.length > 0 && <div style={{ marginBottom: 4 }}><span style={{ fontSize: 9, fontWeight: 700, color: '#fbbf24' }}>⚠ Ухудшение: {worsening.map(name).join(', ')}</span></div>}
    {unproven.length > 0 && <div style={{ marginBottom: 4 }}><span style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8' }}>? Без вывода (в бланке граница): {unproven.map(name).join(', ')}</span></div>}
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
      {shown.map(d =>
        <div key={`${d.panel || ''}|${d.marker}`} data-lab-delta-trend={d.trend} title={`${d.unit ? `${name(d)}, ${d.unit}` : name(d)}${d.trend === 'unproven' ? ' — в бланке граница: ни сторона, ни величина не доказаны' : ''}`} style={{ ...GLASS, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4, fontSize: 9 }}>
          <span style={{ fontWeight: 600, color: 'var(--text)', width: 60 }}>{name(d)}</span>
          <span style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{d.sliceValues.map(v => v ?? '—').join('→')}</span>
          <span style={{ marginLeft: 'auto', color: trendColor(d.trend) }}>{trendMark(d.trend)}</span>
        </div>
      )}
    </div>
    {hidden > 0 && (
      <div data-lab-delta-more={hidden} style={{ marginTop: 4, fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
        Ещё {hidden}: полный список — на экране «Анализы»
      </div>
    )}
  </div>;
}