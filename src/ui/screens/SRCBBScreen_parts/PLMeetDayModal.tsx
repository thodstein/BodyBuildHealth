/**
 * PLMeetDayModal.tsx — Live Meet-Day Mode (Режим помоста)
 * - Conservative / Balanced / Aggressive tracks
 * - 1/2/3 attempt steppers (2.5 kg plate step)
 * - Warmup ladder to opener (40→90%)
 * - Live projected Total & DOTS
 */
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  meetAttemptsFor,
  warmupToOpener,
  type MeetStrategy,
} from '../../../engines/lms/competition-attempts';
import { estimateDots } from './PlPreBuildPreviewBar';
import {
  AthButton,
  AthIcon,
  AthKpiGrid,
  AthKpiTile,
  AthSegmentedControl,
} from '../../kit/athletic-ui';

export const PLMeetDayModal: React.FC<{
  open: boolean;
  onClose: () => void;
  pmSquat: number;
  pmBench: number;
  pmDead: number;
  bodyWeight: number;
  sex?: 'male' | 'female';
  initialStrategy?: MeetStrategy;
}> = ({
  open,
  onClose,
  pmSquat,
  pmBench,
  pmDead,
  bodyWeight,
  sex = 'male',
  initialStrategy = 'balanced',
}) => {
  const [strategy, setStrategy] = useState<MeetStrategy>(initialStrategy);
  const [activeLift, setActiveLift] = useState<'squat' | 'bench' | 'dead'>('squat');
  const [deltas, setDeltas] = useState<Record<string, number>>({});

  const lifts = useMemo(
    () => [
      { id: 'squat' as const, label: 'Присед', pm: pmSquat || 0 },
      { id: 'bench' as const, label: 'Жим лёжа', pm: pmBench || 0 },
      { id: 'dead' as const, label: 'Становая', pm: pmDead || 0 },
    ],
    [pmSquat, pmBench, pmDead],
  );

  const computed = useMemo(() => {
    return lifts.map((l) => {
      const base = meetAttemptsFor(l.pm, strategy);
      const opener = Math.max(20, base.opener + (deltas[`${l.id}_1`] ?? 0));
      const second = Math.max(opener, base.second + (deltas[`${l.id}_2`] ?? 0));
      const third = Math.max(second, base.third + (deltas[`${l.id}_3`] ?? 0));
      return { ...l, opener, second, third, warmup: warmupToOpener(opener) };
    });
  }, [lifts, strategy, deltas]);

  const totalThird = computed.reduce((s, l) => s + l.third, 0);
  const totalOpener = computed.reduce((s, l) => s + l.opener, 0);
  const dots = estimateDots(totalThird, bodyWeight, sex);
  const cur = computed.find((l) => l.id === activeLift) ?? computed[0];

  const nudge = (key: string, delta: number) => {
    setDeltas((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + delta }));
  };

  if (!open) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Режим помоста"
      className="ath-scope"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 25000,
        background: 'rgba(6, 8, 12, 0.82)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '12px 12px calc(20px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div
        className="ath-card ath-card--elevated"
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: 'calc(100dvh - 32px)',
          overflowY: 'auto',
          paddingBottom: 18,
        }}
      >
        <div className="ath-card__head">
          <span className="ath-card__icon" aria-hidden="true">
            <AthIcon name="award" size={16} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ath-card__title">Режим помоста (Live Meet-Day)</div>
            <div className="ath-card__sub">Подходы с шагом 2.5 кг, разминка и прогноз суммы</div>
          </div>
          <AthButton variant="ghost" icon="x" onClick={onClose} aria-label="Закрыть режим помоста">
            Закрыть
          </AthButton>
        </div>

        <AthSegmentedControl<MeetStrategy>
          ariaLabel="Стратегия попыток"
          value={strategy}
          onChange={(s) => {
            setStrategy(s);
            setDeltas({});
          }}
          options={[
            { value: 'conservative', label: 'Консерв.' },
            { value: 'balanced', label: 'Баланс' },
            { value: 'aggressive', label: 'Агресс.' },
          ]}
        />

        <div style={{ marginTop: 10 }}>
          <AthKpiGrid>
            <AthKpiTile label="Сумма (1-е)" value={`${totalOpener} кг`} />
            <AthKpiTile label="Прогноз (3-и)" value={`${totalThird} кг`} accent="var(--accent, #00e68a)" />
            <AthKpiTile label="DOTS (прогноз)" value={dots > 0 ? dots.toFixed(1) : '—'} />
          </AthKpiGrid>
        </div>

        <div style={{ marginTop: 10 }}>
          <AthSegmentedControl<'squat' | 'bench' | 'dead'>
            ariaLabel="Движение"
            value={activeLift}
            onChange={setActiveLift}
            options={lifts.map((l) => ({ value: l.id, label: l.label }))}
          />
        </div>

        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {([
            [1, '1-я (опенер)', cur.opener],
            [2, '2-я попытка', cur.second],
            [3, '3-я (пик)', cur.third],
          ] as const).map(([num, label, kg]) => (
            <div
              key={num}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div>
                <div className="ath-micro-label">{label}</div>
                <div className="ath-num" style={{ fontSize: 19, fontWeight: 800, color: num === 3 ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)' }}>
                  {kg} кг
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <AthButton onClick={() => nudge(`${cur.id}_${num}`, -2.5)} aria-label={`Уменьшить ${label} на 2.5 кг`}>
                  −2.5
                </AthButton>
                <AthButton onClick={() => nudge(`${cur.id}_${num}`, 2.5)} aria-label={`Увеличить ${label} на 2.5 кг`}>
                  +2.5
                </AthButton>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 12 }}>
          <div className="ath-micro-label" style={{ marginBottom: 6 }}>Разминочная лестница к опенеру ({cur.opener} кг)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: 6 }}>
            {cur.warmup.map((w) => (
              <div
                key={w.pct}
                style={{
                  padding: '8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  textAlign: 'center',
                }}
              >
                <div className="ath-num" style={{ fontSize: 11, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                  {Math.round(w.pct * 100)}%
                </div>
                <div className="ath-num" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {w.weight} кг
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>×{w.reps}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
