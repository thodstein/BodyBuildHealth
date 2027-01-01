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
import { Icon } from '../../kit/Icon';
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
  <div data-bb="vr-panel" className="bb-lab-tabbody bb-lab-tab-volume">
    {/* BB-G-01: единый ответ «что ограничивает рост» — объём, острая нагрузка, восстановление. */}
    <div className="bb-lab-section-title" role="heading" aria-level={3}>
      Объём · Recovery · Mobility — что ограничивает рост сейчас
    </div>
    <div className="bb-lab-callout">
      Факт — <b>прямые</b> сеты за 7 дней из дневника (косвенная нагрузка не завышает картину). Ориентиры MEV/MAV/MRV —
      по уровню <b>{level}</b>.
    </div>
    <div className="bb-lab-chips bb-lab-mb6" data-bb="vr-chips">
      {vrPanel.chips.map((c) => (
        <span key={c.id} data-bb={`vr-chip-${c.id}`} data-zone={c.zone} className="bb-lab-vr-chip">
          <b>{c.label}: {c.value}</b>
          <span className="bb-lab-vr-chip__detail">{c.detail}</span>
        </span>
      ))}
    </div>
    <div data-bb="vr-limiter" data-zone={vrPanel.limiter?.zone ?? 'green'} className="bb-lab-vr-block bb-lab-mb6">
      <b className="bb-lab-vr-block__title">
        Ограничитель: {vrPanel.limiter ? vrPanel.limiter.label : 'нет'}
      </b>
      <div className="bb-lab-line">
        {vrPanel.limiter
          ? vrPanel.limiter.detail
          : 'Ни один канал не ограничивает объём — можно держать MAV по приоритетам.'}
      </div>
    </div>
    {vrPanel.advice.length > 0 && (
      <div data-bb="vr-advice" className="bb-lab-block bb-lab-block--accent bb-lab-mb6">
        {vrPanel.advice.map((a, i) => (
          <div key={i} className="bb-lab-line">
            • {a}
          </div>
        ))}
      </div>
    )}
    {vrPanel.hasVolume ? (
      <div data-bb="vr-rows" className="bb-lab-grid bb-lab-grid--1 bb-lab-mb6">
        {vrPanel.rows.map((r) => {
          const statusRu =
            r.status === 'exceeding_mrv'
              ? 'сверх MRV'
              : r.status === 'approaching_mrv'
                ? 'к MRV'
                : r.status === 'below_mev'
                  ? 'ниже MEV'
                  : 'оптимум';
          const statusTone =
            r.status === 'exceeding_mrv'
              ? 'danger'
              : r.status === 'approaching_mrv'
                ? 'warn'
                : r.status === 'below_mev'
                  ? 'dim'
                  : 'ok';
          return (
            <div
              key={r.group}
              data-bb="vr-row"
              data-muscle={r.group}
              data-status={r.status}
              className="bb-lab-vr-row"
            >
              <b className="bb-lab-vr-row__name">{r.label}</b>
              <span className="bb-lab-vr-row__stats" data-tone={statusTone}>
                {r.sets} сет/нед · MEV {r.mev} · MAV {r.mav} · MRV {r.mrv} · {statusRu}
              </span>
              <div className="bb-lab-micro">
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
      <div data-bb="vr-nodata" className="bb-lab-callout">
        Нет тренировок за 7 дней — сравнивать факт с MEV/MAV/MRV нечем (это «нет данных», а не нули).
      </div>
    )}
    {/* BB-G-04: эффект вставки коррекций — до/после по зоне, честное «не срок». */}
    <div
      data-bb="diag-effect"
      data-status={corrEffect.status}
      className="bb-lab-block bb-lab-mb6"
    >
      <b className="bb-lab-block-title"><Icon name="timer" size={16} /> Эффект коррекции (окно 4–6 нед)</b>
      <div
        className="bb-lab-line bb-lab-mt2"
        data-tone={corrEffect.status === 'no_injection' ? 'faint' : corrEffect.status === 'too_early' ? 'warn' : undefined}
      >
        {corrEffect.text}
      </div>
      {corrEffect.rows.map((r) => {
        const vRu =
          r.verdict === 'improved'
            ? 'рост объёма'
            : r.verdict === 'worse'
              ? 'объём упал'
              : r.verdict === 'flat'
                ? 'без изменений'
                : 'ждём окно оценки';
        const vTone =
          r.verdict === 'improved'
            ? 'ok'
            : r.verdict === 'worse'
              ? 'danger'
              : r.verdict === 'flat'
                ? 'faint'
                : 'warn';
        return (
          <div key={r.zone} data-bb="diag-effect-row" data-verdict={r.verdict} className="bb-lab-line bb-lab-mt2">
            <b>{weakRu(r.zone)}</b>: {r.setsBeforeWeekly ?? '—'} → {r.setsAfterWeekly ?? '—'} сет/нед
            {r.deltaPct != null ? ` (${r.deltaPct > 0 ? '+' : ''}${r.deltaPct}%)` : ''} ·{' '}
            <span data-tone={vTone}>{vRu}</span>
          </div>
        );
      })}
    </div>
    {/* BB-G-02: deep-links — из вердикта можно дойти до замера/профильного экрана. */}
    <div className="bb-lab-row" data-bb="vr-links">
      {(
        [
          ['volume_hub', 'Объём-хаб'],
          ['joints_ortho', 'Ортопедия'],
          ['calc_vbt', 'VBT · Анализ силы'],
          ['diary', 'Дневник'],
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
          className="bb-lab-btn bb-lab-btn--soft bb-lab-vr-link"
        >
          <Icon name={target === 'volume_hub' ? 'layers' : target === 'joints_ortho' ? 'shield' : target === 'calc_vbt' ? 'zap' : 'notebook'} size={16} />
          {label}
        </button>
      ))}
    </div>
  </div>
);

export default BbVolumeTab;
