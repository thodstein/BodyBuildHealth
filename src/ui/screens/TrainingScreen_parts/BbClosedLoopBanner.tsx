/**
 * BbClosedLoopBanner.tsx — UI-баннер замкнутого цикла адаптации ББ-Авто.
 *
 * Показывает рекомендации по коррекции нагрузки/объёма на основе
 * дневника тренировок, HRV-восстановления и мезо-динамики и позволяет
 * применить их к активному плану в 1 клик.
 */
import React from 'react';
import {
  applyClosedLoopToRuntime,
  evaluateClosedLoopAdaptation,
  persistClosedLoopRuntime,
  type ClosedLoopReport,
} from '../../../engines/bb/bb-closed-loop.engine';
import { readPlRuntime } from '../../../core/pl-runtime-events';

export interface BbClosedLoopBannerProps {
  compact?: boolean;
  level?: string;
  onApplied?: () => void;
}

export const BbClosedLoopBanner: React.FC<BbClosedLoopBannerProps> = ({
  compact = false,
  level = 'intermediate',
  onApplied,
}) => {
  const [dismissed, setDismissed] = React.useState(false);
  const [appliedMsg, setAppliedMsg] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<ClosedLoopReport>(() =>
    evaluateClosedLoopAdaptation({ level }),
  );

  React.useEffect(() => {
    setReport(evaluateClosedLoopAdaptation({ level }));
  }, [level]);

  if (dismissed || (!report.needsAction && !appliedMsg)) return null;

  const hasRuntime = !!readPlRuntime()?.days;
  const primary = report.recommendations.find((r) => r.priority === 'high' || r.priority === 'medium') || report.recommendations[0];
  const isHigh = primary?.priority === 'high';

  const handleApply = () => {
    const rt = readPlRuntime() as { days?: any[] } | null;
    if (!rt) return;
    const next = applyClosedLoopToRuntime(rt, report.recommendations);
    if (next && persistClosedLoopRuntime(next)) {
      setAppliedMsg('Адаптация применена к активному плану.');
      onApplied?.();
    }
  };

  return (
    <div
      data-bb="closed-loop-banner"
      role="region"
      aria-label="Замкнутая адаптация плана"
      style={{
        marginBottom: compact ? 8 : 12,
        padding: compact ? '10px 12px' : '12px 14px',
        borderRadius: 12,
        border: `1px solid ${isHigh ? 'rgba(245,158,11,0.45)' : 'rgba(16,185,129,0.38)'}`,
        background: isHigh ? 'rgba(245,158,11,0.10)' : 'rgba(16,185,129,0.09)',
        color: 'var(--text, #e2e8f0)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: isHigh ? '#f59e0b' : '#10b981', marginBottom: 3 }}>
            {appliedMsg ? '✅ План скорректирован' : `🔄 Адаптация по дневнику (${report.summary.sessionsAnalyzed} сесс.)`}
          </div>
          {appliedMsg ? (
            <div style={{ fontSize: 11, color: 'var(--text-secondary, #94a3b8)' }}>{appliedMsg}</div>
          ) : (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 2 }}>{primary?.title}</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary, #94a3b8)', lineHeight: 1.35 }}>
                {primary?.rationale} · Восст. {Math.round(report.summary.recoveryFactor * 100)}%
              </div>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {!appliedMsg && hasRuntime && (
            <button
              type="button"
              data-bb="closed-loop-apply"
              onClick={handleApply}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid rgba(16,185,129,0.55)',
                background: 'rgba(16,185,129,0.18)',
                color: '#10b981',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Применить к плану
            </button>
          )}
          <button
            type="button"
            data-bb="closed-loop-dismiss"
            aria-label="Скрыть рекомендацию адаптации"
            onClick={() => setDismissed(true)}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid var(--border, rgba(148,163,184,0.28))',
              background: 'transparent',
              color: 'var(--text-secondary, #94a3b8)',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
};
