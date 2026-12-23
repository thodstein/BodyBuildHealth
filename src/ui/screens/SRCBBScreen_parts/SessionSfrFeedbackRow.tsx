/**
 * SessionSfrFeedbackRow.tsx — быстрая 3-шаговая оценка личного SFR упражнения
 * (памп 1..5, усталость/DOMS 1..5, дискомфорт в суставах 0..3) прямо из
 * плеера тренировки. Записывает наблюдение в `recordPersonalSfrObservation`
 * и сразу показывает пересчитанный персональный рейтинг `sfrOf`.
 */
import React from 'react';
import {
  recordPersonalSfrObservation,
  type PersonalSfrSummary,
} from '../../../engines/bb/bb-personal-sfr.engine';
import { sfrOf } from '../../../engines/bb/bb-sfr-db';
import { localIsoDate } from '../../../core/local-date';

export interface SessionSfrFeedbackRowProps {
  exerciseId?: string;
  exerciseName: string;
  muscle?: string;
}

const PUMP_LEVELS = [1, 2, 3, 4, 5] as const;
const SORENESS_LEVELS = [1, 2, 3, 4, 5] as const;
const JOINT_LEVELS = [0, 1, 2, 3] as const;

export const SessionSfrFeedbackRow: React.FC<SessionSfrFeedbackRowProps> = ({
  exerciseId,
  exerciseName,
  muscle,
}) => {
  const [open, setOpen] = React.useState(false);
  const [pump, setPump] = React.useState<number>(4);
  const [soreness, setSoreness] = React.useState<number>(2);
  const [joint, setJoint] = React.useState<number>(0);
  const [savedSummary, setSavedSummary] = React.useState<PersonalSfrSummary | null>(null);
  const [blendedSfr, setBlendedSfr] = React.useState<number | null>(() =>
    sfrOf({ id: exerciseId, name: exerciseName }),
  );

  const handleSave = () => {
    const summary = recordPersonalSfrObservation({
      exerciseKey: exerciseId || exerciseName,
      exerciseName,
      muscle,
      pumpScore: pump,
      sorenessScore: soreness,
      jointDiscomfort: joint,
      performanceDelta: 0,
      observedAt: localIsoDate(),
    });
    setSavedSummary(summary);
    setBlendedSfr(sfrOf({ id: exerciseId, name: exerciseName }));
    setOpen(false);
  };

  return (
    <div data-bb="session-sfr-feedback" style={{ marginTop: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-bb="session-sfr-toggle"
          onClick={() => setOpen((v) => !v)}
          style={{
            minHeight: 44,
            padding: '4px 10px',
            borderRadius: 8,
            border: '1px solid var(--accent-cyan, #38bdf8)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            color: 'var(--info, #1e90ff)',
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {open ? '▲ Скрыть отклик SFR' : `📊 Отклик упражнения${blendedSfr != null ? ` (SFR ${blendedSfr}/5)` : ''}`}
        </button>
        {savedSummary && (
          <span data-bb="session-sfr-saved" style={{ fontSize: 10, color: 'var(--accent, #00e68a)', fontWeight: 700 }}>
            ✓ Записано (личный SFR {savedSummary.personalSfr}/5
            {blendedSfr != null ? ` → микс ${blendedSfr}/5` : ''})
          </span>
        )}
      </div>

      {open && (
        <div
          data-bb="session-sfr-panel"
          style={{
            marginTop: 6,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--accent-cyan, #38bdf8)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>Памп (1–5):</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {PUMP_LEVELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  data-bb={`sfr-pump-${n}`}
                  aria-pressed={pump === n}
                  onClick={() => setPump(n)}
                  style={{
                    minWidth: 34,
                    minHeight: 44,
                    borderRadius: 8,
                    border: pump === n ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    background: pump === n ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                    color: pump === n ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>Усталость / DOMS (1–5):</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {SORENESS_LEVELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  data-bb={`sfr-soreness-${n}`}
                  aria-pressed={soreness === n}
                  onClick={() => setSoreness(n)}
                  style={{
                    minWidth: 34,
                    minHeight: 44,
                    borderRadius: 8,
                    border: soreness === n ? '1px solid var(--warning, #ffa502)' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    background: soreness === n ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'transparent',
                    color: soreness === n ? 'var(--warning, #ffa502)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>Суставы дискомфорт (0–3):</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {JOINT_LEVELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  data-bb={`sfr-joint-${n}`}
                  aria-pressed={joint === n}
                  onClick={() => setJoint(n)}
                  style={{
                    minWidth: 34,
                    minHeight: 44,
                    borderRadius: 8,
                    border: joint === n ? '1px solid var(--danger, #ff4757)' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    background: joint === n ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'transparent',
                    color: joint === n ? 'var(--danger, #ff4757)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            data-bb="session-sfr-save"
            onClick={handleSave}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              color: 'var(--accent, #00e68a)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            💾 Сохранить личный SFR
          </button>
        </div>
      )}
    </div>
  );
};
