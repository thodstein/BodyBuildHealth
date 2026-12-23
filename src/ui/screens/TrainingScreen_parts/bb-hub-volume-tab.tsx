/**
 * bb-hub-volume-tab.tsx — 6-й таб хаба «Объём · Recovery · Mobility» (BB-G-01/02/04).
 *
 * Чистая презентация: панель считает `bb-volume-recovery.engine`, эффект —
 * `bb-diag-effect.engine`. Здесь только разметка и переходы, поэтому таб можно
 * менять, не читая 3-тысячестрочный хаб.
 *
 * Контракты разметки (`data-bb="vr-*"`, `data-zone`, `data-bb="diag-effect*"`)
 * сохранены 1:1 — их держат jsdom-локи хаба и source-guard'ы аудита.
 */
import React from 'react';
import { vrZoneBg, vrZoneColor } from './bb-hub-zones';
import type { VolumeRecoveryPanel } from '../../../engines/bb/bb-volume-recovery.engine';
import type { CorrectionEffectView } from '../../../engines/bb/bb-diag-effect.engine';
import { dispatchTrainingOpenTab } from './training-open-tab';

export interface BbVolumeTabProps {
  panel: VolumeRecoveryPanel;
  effect: CorrectionEffectView;
  /** Уровень подготовки: по нему выбраны ориентиры MEV/MAV/MRV. */
  level: string;
  /** RU-подпись зоны (верх груди, квадрицепс…): берётся из хаба, чтобы не держать вторую копию словаря. */
  zoneLabel: (zone: string) => string;
  onGoScreen: (id: string) => void;
}

export const BbVolumeTab: React.FC<BbVolumeTabProps> = ({
  panel: vrPanel,
  effect: corrEffect,
  level,
  zoneLabel: weakRu,
  onGoScreen,
}) => (
  <div data-bb="vr-panel">
    {/* BB-G-01: единый ответ «что ограничивает рост» — объём, острая нагрузка, восстановление. */}
    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 4 }}>
      Объём · Recovery · Mobility — что ограничивает рост сейчас
    </div>
    <div
      style={{
        fontSize: 10,
        color: 'var(--text, #fff)',
        background: 'var(--surface-2, #181d26)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderRadius: 8,
        padding: '6px 8px',
        marginBottom: 6,
      }}
    >
      Факт — <b>прямые</b> сеты за 7 дней из дневника (косвенная нагрузка не завышает картину). Ориентиры MEV/MAV/MRV —
      по уровню <b>{level}</b>.
    </div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }} data-bb="vr-chips">
      {vrPanel.chips.map((c) => (
        <span
          key={c.id}
          data-bb={`vr-chip-${c.id}`}
          data-zone={c.zone}
          style={{
            padding: '6px 10px',
            borderRadius: 10,
            background: vrZoneBg(c.zone),
            border: `1px solid ${vrZoneColor(c.zone)}44`,
            color: vrZoneColor(c.zone),
            fontSize: 11,
            lineHeight: 1.35,
            maxWidth: '100%',
          }}
        >
          <b>
            {c.label}: {c.value}
          </b>
          <span style={{ display: 'block', color: 'var(--text, #fff)', fontSize: 10, opacity: 0.85 }}>{c.detail}</span>
        </span>
      ))}
    </div>
    <div
      data-bb="vr-limiter"
      data-zone={vrPanel.limiter?.zone ?? 'green'}
      style={{
        padding: '8px 10px',
        borderRadius: 10,
        background: vrZoneBg(vrPanel.limiter?.zone ?? 'green'),
        border: `1px solid ${vrZoneColor(vrPanel.limiter?.zone ?? 'green')}33`,
        marginBottom: 8,
        fontSize: 11,
        lineHeight: 1.5,
      }}
    >
      <b style={{ color: vrZoneColor(vrPanel.limiter?.zone ?? 'green') }}>
        Ограничитель: {vrPanel.limiter ? vrPanel.limiter.label : 'нет'}
      </b>
      <div style={{ color: 'var(--text, #fff)' }}>
        {vrPanel.limiter
          ? vrPanel.limiter.detail
          : 'Ни один канал не ограничивает объём — можно держать MAV по приоритетам.'}
      </div>
    </div>
    {vrPanel.advice.length > 0 && (
      <div
        data-bb="vr-advice"
        style={{
          padding: '8px 10px',
          borderRadius: 10,
          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
          border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
          marginBottom: 8,
          fontSize: 11,
          lineHeight: 1.55,
        }}
      >
        {vrPanel.advice.map((a, i) => (
          <div key={i} style={{ color: 'var(--text, #fff)' }}>
            • {a}
          </div>
        ))}
      </div>
    )}
    {vrPanel.hasVolume ? (
      <div data-bb="vr-rows" style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
        {vrPanel.rows.map((r) => {
          const statusRu =
            r.status === 'exceeding_mrv'
              ? 'сверх MRV'
              : r.status === 'approaching_mrv'
                ? 'к MRV'
                : r.status === 'below_mev'
                  ? 'ниже MEV'
                  : 'оптимум';
          const col =
            r.status === 'exceeding_mrv'
              ? 'var(--danger, #ef4444)'
              : r.status === 'approaching_mrv'
                ? 'var(--warning, #f59e0b)'
                : r.status === 'below_mev'
                  ? 'var(--info, #60a5fa)'
                  : 'var(--success, #22c55e)';
          return (
            <div
              key={r.group}
              data-bb="vr-row"
              data-muscle={r.group}
              data-status={r.status}
              style={{
                padding: '7px 9px',
                borderRadius: 8,
                background: 'var(--surface-2, #181d26)',
                border: `1px solid ${col}33`,
                fontSize: 10,
                lineHeight: 1.5,
              }}
            >
              <b style={{ fontSize: 11, color: 'var(--text, #fff)' }}>{r.label}</b>
              <span style={{ color: col, marginLeft: 6 }}>
                {r.sets} сет/нед · MEV {r.mev} · MAV {r.mav} · MRV {r.mrv} · {statusRu}
              </span>
              <div style={{ color: 'var(--text, #fff)' }}>
                {r.headroom >= 0 ? `запас до MRV: ${r.headroom}` : `сверх MRV: ${-r.headroom}`}
                {r.acwrRatio != null
                  ? ` · ACWR ×${r.acwrRatio} (${r.acwrZone === 'dangerous' ? 'опасно' : r.acwrZone === 'caution' ? 'осторожно' : r.acwrZone === 'undertrained' ? 'мало' : 'норма'})`
                  : ''}
              </div>
            </div>
          );
        })}
      </div>
    ) : (
      <div
        data-bb="vr-nodata"
        style={{
          padding: '8px 10px',
          borderRadius: 8,
          background: 'var(--bb-tint-0a1629, #0a1629)',
          border: '1px solid var(--bb-tint-1f3a5f, #1f3a5f)',
          fontSize: 10,
          color: 'var(--text, #fff)',
          marginBottom: 8,
        }}
      >
        Нет тренировок за 7 дней — сравнивать факт с MEV/MAV/MRV нечем (это «нет данных», а не нули).
      </div>
    )}
    {/* BB-G-04: эффект вставки коррекций — до/после по зоне, честное «не срок». */}
    <div
      data-bb="diag-effect"
      data-status={corrEffect.status}
      style={{
        padding: '8px 10px',
        borderRadius: 10,
        background: 'var(--surface-2, #181d26)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        marginBottom: 8,
        fontSize: 10,
        lineHeight: 1.5,
      }}
    >
      <b style={{ fontSize: 11, color: 'var(--text, #fff)' }}>⏱ Эффект коррекции (окно 4–6 нед)</b>
      <div
        style={{
          color:
            corrEffect.status === 'no_injection' ? 'var(--bb-tint-9ca3af, #9ca3af)' : corrEffect.status === 'too_early' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)',
          marginTop: 2,
        }}
      >
        {corrEffect.text}
      </div>
      {corrEffect.rows.map((r) => {
        const vCol =
          r.verdict === 'improved'
            ? 'var(--success, #22c55e)'
            : r.verdict === 'worse'
              ? 'var(--danger, #ef4444)'
              : r.verdict === 'flat'
                ? 'var(--bb-tint-9ca3af, #9ca3af)'
                : 'var(--warning, #f59e0b)';
        const vRu =
          r.verdict === 'improved'
            ? 'рост объёма'
            : r.verdict === 'worse'
              ? 'объём упал'
              : r.verdict === 'flat'
                ? 'без изменений'
                : 'ждём окно оценки';
        return (
          <div key={r.zone} data-bb="diag-effect-row" data-verdict={r.verdict} style={{ color: 'var(--text, #fff)', marginTop: 2 }}>
            <b>{weakRu(r.zone)}</b>: {r.setsBeforeWeekly ?? '—'} → {r.setsAfterWeekly ?? '—'} сет/нед
            {r.deltaPct != null ? ` (${r.deltaPct > 0 ? '+' : ''}${r.deltaPct}%)` : ''} ·{' '}
            <span style={{ color: vCol }}>{vRu}</span>
          </div>
        );
      })}
    </div>
    {/* BB-G-02: deep-links — из вердикта можно дойти до замера/профильного экрана. */}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-bb="vr-links">
      {(
        [
          ['volume_hub', '📐 Объём-хаб'],
          ['joints_ortho', '🦴 Ортопедия'],
          ['calc_vbt', '🎯 VBT · Анализ силы'],
          ['diary', '📝 Дневник'],
        ] as const
      ).map(([target, label]) => (
        <button
          key={target}
          type="button"
          data-bb="vr-link"
          data-target={target}
          onClick={() => {
            if (target === 'volume_hub') dispatchTrainingOpenTab({ tab: 'volume_hub', division: 'bb' });
            else onGoScreen(target);
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  </div>
);

export default BbVolumeTab;
