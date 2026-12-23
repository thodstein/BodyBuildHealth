/**
 * PlExecutionProBar.tsx — PL-Auto PRO closed-loop bar inside ExecutionZone.
 * - Live e1RM → 1RM recalibration suggestion (1-click user consent, never silent)
 * - Dynamic Top-Set → Back-Off calculator: e1RM_today × (1 - dropPct) rounded to 2.5 kg
 * - Lift-specific VBT target & velocity-loss threshold (vbt.engine.ts)
 * - Automated RPE-drift deload advisory (opt-in consent)
 * - 1-tap launch for Live Meet-Day Mode
 */
import React, { useMemo, useState } from 'react';
import { mvtForLift, velocityForPct, type VBTLift } from '../../../engines/pro/vbt.engine';
import { AthBadge, AthButton, AthIcon, AthKpiGrid, AthKpiTile } from '../../kit/athletic-ui';

export interface PlExecutionLiftSnapshot {
  lift: VBTLift;
  label: string;
  planned1RM: number;
  todayWeight?: number;
  todayReps?: number;
  todayRir?: number;
  plannedRir?: number;
  pct?: number;
}

export function estimateE1rmToday(weight: number, reps: number, rir = 0): number {
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) return 0;
  const effReps = reps + Math.max(0, Math.min(6, Number.isFinite(rir) ? rir : 0));
  if (effReps <= 1) return Math.round(weight * 2) / 2;
  const epley = weight * (1 + effReps / 30);
  return Math.round(epley / 2.5) * 2.5;
}

export function computeBackOffWeight(e1rm: number, dropPct = 0.15): number {
  if (!Number.isFinite(e1rm) || e1rm <= 0) return 0;
  const clamped = Math.max(0.05, Math.min(0.4, dropPct));
  return Math.round((e1rm * (1 - clamped)) / 2.5) * 2.5;
}

export function computeRpeDriftAdvisory(
  actualRir: number | undefined,
  plannedRir: number | undefined,
): { level: 'ok' | 'caution' | 'deload'; message: string } | null {
  if (actualRir == null || plannedRir == null) return null;
  const drift = plannedRir - actualRir; // >0 = тяжелее плана
  if (drift >= 2) {
    return {
      level: 'deload',
      message: `Подход тяжелее плана на ${drift.toFixed(1)} RIR — рекомендуем снизить рабочие сеты на 10% или перейти к разгрузке (по вашему согласию).`,
    };
  }
  if (drift >= 1) {
    return {
      level: 'caution',
      message: `Дрейф RPE (+${drift.toFixed(1)}) — держите скорость штанги и не добирайте до отказа (VL ≤ 20%).`,
    };
  }
  return { level: 'ok', message: 'Скорость и запас в целевом коридоре.' };
}

export const PlExecutionProBar: React.FC<{
  snapshot: PlExecutionLiftSnapshot;
  onConsentUpdate1RM?: (lift: VBTLift, new1RM: number) => void;
  onConsentDeload?: () => void;
  onOpenMeetDay?: () => void;
}> = ({ snapshot, onConsentUpdate1RM, onConsentDeload, onOpenMeetDay }) => {
  const [dropPct, setDropPct] = useState(0.15);
  const e1rmToday = useMemo(
    () =>
      snapshot.todayWeight && snapshot.todayReps
        ? estimateE1rmToday(snapshot.todayWeight, snapshot.todayReps, snapshot.todayRir ?? 0)
        : 0,
    [snapshot.todayWeight, snapshot.todayReps, snapshot.todayRir],
  );
  const delta1RM = e1rmToday > 0 && snapshot.planned1RM > 0 ? e1rmToday - snapshot.planned1RM : 0;
  const backOffKg = useMemo(
    () => computeBackOffWeight(e1rmToday > 0 ? e1rmToday : snapshot.planned1RM, dropPct),
    [e1rmToday, snapshot.planned1RM, dropPct],
  );
  const vbtPct = Math.max(0.5, Math.min(1, snapshot.pct ?? 0.8));
  const targetVel = velocityForPct(snapshot.lift, vbtPct);
  const mvt = mvtForLift(snapshot.lift);
  const drift = computeRpeDriftAdvisory(snapshot.todayRir, snapshot.plannedRir);

  return (
    <div className="ath-card ath-card--elevated ath-scope" data-testid="pl-execution-pro-bar" style={{ marginBottom: 10 }}>
      <div className="ath-card__head" style={{ marginBottom: 8 }}>
        <span className="ath-card__icon" aria-hidden="true">
          <AthIcon name="zap" size={16} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="ath-card__title">PL PRO · {snapshot.label}</div>
          <div className="ath-card__sub">Автокалибровка 1ПМ, Back-Off и VBT — изменения только по согласию</div>
        </div>
        {onOpenMeetDay && (
          <AthButton variant="ghost" icon="award" onClick={onOpenMeetDay}>
            Помост
          </AthButton>
        )}
      </div>

      <AthKpiGrid>
        <AthKpiTile label="План 1ПМ" value={`${snapshot.planned1RM} кг`} />
        <AthKpiTile
          label="e1RM сегодня"
          value={e1rmToday > 0 ? `${e1rmToday} кг` : '—'}
          hint={delta1RM !== 0 ? `${delta1RM > 0 ? '+' : ''}${delta1RM.toFixed(1)} кг` : undefined}
          accent={delta1RM > 0 ? 'var(--accent, #00e68a)' : delta1RM < 0 ? 'var(--warning, #ffa502)' : undefined}
        />
        <AthKpiTile
          label={`Back-Off −${Math.round(dropPct * 100)}%`}
          value={backOffKg > 0 ? `${backOffKg} кг` : '—'}
          hint="шаг 2.5 кг"
        />
        <AthKpiTile
          label="VBT цель"
          value={`${targetVel.toFixed(2)} м/с`}
          hint={`MVT ${mvt.toFixed(2)} · VL ≤20%`}
        />
      </AthKpiGrid>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
        {[0.1, 0.15, 0.2].map((d) => (
          <button
            key={d}
            type="button"
            className={['ath-btn', dropPct === d ? 'ath-btn--ghost' : ''].filter(Boolean).join(' ')}
            aria-pressed={dropPct === d}
            onClick={() => setDropPct(d)}
            style={{ padding: '6px 10px', fontSize: 12 }}
          >
            −{Math.round(d * 100)}%
          </button>
        ))}
        {e1rmToday > 0 && Math.abs(delta1RM) >= 2.5 && onConsentUpdate1RM && (
          <AthButton
            variant="primary"
            icon="check"
            onClick={() => onConsentUpdate1RM(snapshot.lift, e1rmToday)}
          >
            Обновить 1ПМ → {e1rmToday} кг
          </AthButton>
        )}
      </div>

      {drift && drift.level !== 'ok' && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 10,
            background: drift.level === 'deload' ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--warn-soft, rgba(255,165,2,0.14))',
            border: `1px solid ${drift.level === 'deload' ? 'rgba(255,71,87,0.38)' : 'rgba(255,165,2,0.38)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1, minWidth: 160 }}>
            <AthBadge tone={drift.level === 'deload' ? 'danger' : 'warn'} icon="alertTriangle">
              {drift.level === 'deload' ? 'Сигнал разгрузки' : 'Внимание'}
            </AthBadge>{' '}
            {drift.message}
          </div>
          {drift.level === 'deload' && onConsentDeload && (
            <AthButton variant="danger" onClick={onConsentDeload}>
              Применить разгрузку
            </AthButton>
          )}
        </div>
      )}
    </div>
  );
};
