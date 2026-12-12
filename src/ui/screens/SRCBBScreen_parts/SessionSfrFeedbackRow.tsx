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
            minHeight: 36,
            padding: '4px 10px',
            borderRadius: 8,
            border: '1px solid rgba(56,189,248,0.35)',
            background: 'rgba(56,189,248,0.08)',
            color: '#93c5fd',
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {open ? '▲ Скрыть отклик SFR' : `📊 Отклик упражнения${blendedSfr != null ? ` (SFR ${blendedSfr}/5)` : ''}`}
        </button>
        {savedSummary && (
          <span data-bb="session-sfr-saved" style={{ fontSize: 10, color: '#22c55e', fontWeight: 700 }}>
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
            borderRadius: 10,
            background: 'rgba(15,23,42,0.45)',
            border: '1px solid rgba(56,189,248,0.22)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, color: '#fff' }}>Памп (1–5):</span>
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
                    minHeight: 34,
                    borderRadius: 8,
                    border: pump === n ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.16)',
                    background: pump === n ? 'rgba(34,197,94,0.2)' : 'transparent',
                    color: pump === n ? '#4ade80' : '#cbd5e1',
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
            <span style={{ fontSize: 10, color: '#fff' }}>Усталость / DOMS (1–5):</span>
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
                    minHeight: 34,
                    borderRadius: 8,
                    border: soreness === n ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.16)',
                    background: soreness === n ? 'rgba(245,158,11,0.2)' : 'transparent',
                    color: soreness === n ? '#fbbf24' : '#cbd5e1',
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
            <span style={{ fontSize: 10, color: '#fff' }}>Суставы дискомфорт (0–3):</span>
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
                    minHeight: 34,
                    borderRadius: 8,
                    border: joint === n ? '1px solid #f87171' : '1px solid rgba(255,255,255,0.16)',
                    background: joint === n ? 'rgba(248,113,113,0.2)' : 'transparent',
                    color: joint === n ? '#fca5a5' : '#cbd5e1',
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
              minHeight: 40,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid rgba(34,197,94,0.5)',
              background: 'rgba(34,197,94,0.16)',
              color: '#4ade80',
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
