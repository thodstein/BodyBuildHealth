/**
 * CalisthenicsProgressionsBlock.tsx — прогрессии калистеники в «Зале-фокусе» (D-19).
 *
 * Список движений с текущим шагом (N/M), раскрытие шагов по движению, кнопка
 * «Освоил → следующий шаг» и сброс. Прогресс хранится движком в
 * `he_calisthenics_progress_v1`. Только токены темы, без нативных select/checkbox,
 * все тап-цели ≥ 44px.
 */
import React, { useMemo, useState } from 'react';
import {
  calisthenicsSummary,
  getCalisthenicsProgress,
  loadCalisthenicsProgress,
  markCalisthenicsStep,
  resetCalisthenicsProgress,
  type CalisthenicsProgressMap,
} from '../../../../engines/studios/calisthenics.engine';

const ACCENT = 'var(--accent, #00e68a)';
const SURFACE = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const WHITE = 'var(--text, #f8fafc)';
const MUTED = 'var(--text-dim, rgba(248,250,252,0.68))';
const BORDER = 'var(--border-subtle, rgba(255,255,255,0.08))';
const ACCENT_LINE = 'var(--accent-line, rgba(0,230,138,0.45))';

export const CalisthenicsProgressionsBlock: React.FC = () => {
  const [progress, setProgress] = useState<CalisthenicsProgressMap>(() => loadCalisthenicsProgress());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const movements = useMemo(() => getCalisthenicsProgress(undefined, progress), [progress]);
  const summary = useMemo(() => calisthenicsSummary(undefined, progress), [progress]);
  const pct = summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0;

  const mark = (movementId: string, stepIndex: number) => {
    setProgress(markCalisthenicsStep(movementId, stepIndex));
  };
  const reset = (movementId: string) => {
    setProgress(resetCalisthenicsProgress(movementId));
  };

  return (
    <section
      data-calisthenics="1"
      style={{
        padding: 12,
        borderRadius: 'var(--ath-radius, 14px)',
        background: SURFACE,
        border: `1px solid ${BORDER}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 120, fontSize: 13, fontWeight: 900, color: WHITE }}>
          Калистеника: прогрессии
        </div>
        <div
          data-calisthenics-summary="1"
          style={{ fontSize: 11, fontWeight: 800, color: ACCENT, fontVariantNumeric: 'tabular-nums' }}
        >
          Освоено {summary.completed} из {summary.total} движений
        </div>
      </div>
      <div
        data-calisthenics-progress="1"
        role="progressbar"
        aria-label="Освоено движений калистеники"
        aria-valuemin={0}
        aria-valuemax={summary.total}
        aria-valuenow={summary.completed}
        style={{
          height: 6,
          borderRadius: 3,
          background: 'var(--surface-3, #202733)',
          overflow: 'hidden',
          marginTop: 8,
        }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: ACCENT, transition: 'width 0.25s ease' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        {movements.map((movement) => {
          const open = expandedId === movement.id;
          const currentIdx = movement.stepCount > 0 ? Math.min(movement.stepIndex, movement.stepCount - 1) : -1;
          return (
            <div
              key={movement.id}
              data-calisthenics-movement={movement.id}
              style={{
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: `1px solid ${open ? ACCENT_LINE : BORDER}`,
                background: SURFACE_2,
              }}
            >
              <button
                type="button"
                data-act="calisthenics-toggle"
                data-movement-id={movement.id}
                aria-expanded={open}
                onClick={() => setExpandedId(open ? null : movement.id)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  background: 'transparent',
                  border: 'none',
                  color: WHITE,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 800, overflowWrap: 'anywhere' }}>
                  {movement.name}
                </span>
                <span
                  data-calisthenics-step="1"
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: movement.completed ? ACCENT : MUTED,
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {movement.completed ? 'Освоено' : `Шаг ${movement.stepNumber}/${movement.stepCount}`}
                </span>
                <span aria-hidden style={{ fontSize: 10, color: MUTED }}>
                  {open ? '▾' : '▸'}
                </span>
              </button>
              {open && (
                <div data-calisthenics-steps="1" style={{ padding: '0 10px 10px', borderTop: `1px solid ${BORDER}` }}>
                  <ol
                    style={{
                      listStyle: 'none',
                      margin: '8px 0 0',
                      padding: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {movement.steps.map((step, idx) => {
                      const done = movement.completed || idx < movement.stepIndex;
                      const current = !movement.completed && idx === currentIdx;
                      return (
                        <li
                          key={step.id}
                          data-calisthenics-step-row={step.id}
                          style={{
                            display: 'flex',
                            gap: 6,
                            alignItems: 'baseline',
                            fontSize: 11,
                            lineHeight: 1.35,
                            color: done ? MUTED : WHITE,
                            fontWeight: current ? 800 : 600,
                          }}
                        >
                          <span style={{ width: 16, flexShrink: 0, color: done ? ACCENT : MUTED }}>
                            {done ? '✓' : `${idx + 1}.`}
                          </span>
                          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                            {step.name}
                            <span style={{ color: MUTED, fontWeight: 600 }}> · {step.criterion}</span>
                            {step.note ? (
                              <span style={{ display: 'block', fontSize: 10, color: MUTED, fontWeight: 600 }}>
                                {step.note}
                              </span>
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    {!movement.completed && (
                      <button
                        type="button"
                        data-act="calisthenics-master"
                        data-movement-id={movement.id}
                        onClick={() => mark(movement.id, Math.min(movement.stepIndex + 1, movement.stepCount))}
                        style={{
                          flex: '1 1 170px',
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 'var(--ath-radius, 14px)',
                          border: 'none',
                          background: ACCENT,
                          color: 'var(--accent-contrast, #06281c)',
                          fontSize: 12,
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        Освоил → следующий шаг
                      </button>
                    )}
                    <button
                      type="button"
                      data-act="calisthenics-reset"
                      data-movement-id={movement.id}
                      onClick={() => reset(movement.id)}
                      style={{
                        minHeight: 44,
                        padding: '8px 12px',
                        borderRadius: 'var(--ath-radius, 14px)',
                        border: `1px solid ${BORDER}`,
                        background: SURFACE,
                        color: MUTED,
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Сброс
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
