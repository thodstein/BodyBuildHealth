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
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';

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
      // Синхронизируем адаптацию в сохранённый ББ-план, чтобы открытие конструктора не откатывало изменения.
      try {
        const raw = localStorage.getItem('he_bb_plan_saved');
        if (raw) {
          const parsed = JSON.parse(raw);
          const plan = parsed?.plan;
          if (plan && Array.isArray(plan.weeks) && Array.isArray(next.days)) {
            const byName = new Map<string, any>();
            for (const d of next.days) {
              for (const ex of d?.exercises || []) {
                const key = String(ex?.name || ex?.exerciseName || '').trim().toLowerCase();
                if (key) byName.set(key, ex);
              }
            }
            for (const wk of plan.weeks) {
              for (const sess of wk?.sessions || []) {
                for (const ex of sess?.exercises || []) {
                  const key = String(ex?.name || ex?.exerciseName || '').trim().toLowerCase();
                  const hit = byName.get(key);
                  if (!hit) continue;
                  if (typeof hit.sets === 'number' && hit.sets > 0) ex.sets = hit.sets;
                  if (typeof hit.rir === 'number') ex.rir = hit.rir;
                  if (typeof hit.weight === 'number' && hit.weight > 0 && Array.isArray(ex.workSets)) {
                    for (const ws of ex.workSets) {
                      if (typeof ws?.weight === 'number' && ws.weight > 0) ws.weight = hit.weight;
                      if (typeof hit.rir === 'number') ws.rir = hit.rir;
                    }
                  }
                }
              }
            }
            localStorage.setItem(
              'he_bb_plan_saved',
              JSON.stringify({ ...parsed, plan, closedLoopAppliedAt: new Date().toISOString() }),
            );
            window.dispatchEvent(new CustomEvent('he-bb-plan-saved', { detail: { source: 'closed-loop' } }));
          }
        }
        notifyIntelUpdated();
      } catch { /* ignore sync errors */ }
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
        borderRadius: 'var(--ath-radius, 14px)',
        border: `1px solid ${isHigh ? 'var(--warning, #ffa502)' : 'var(--accent-line, rgba(0,230,138,0.45))'}`,
        background: isHigh ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--accent-soft, rgba(0,230,138,0.14))',
        color: 'var(--text, #f8fafc)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: isHigh ? 'var(--warning, #ffa502)' : 'var(--accent, #00e68a)', marginBottom: 3 }}>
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
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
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
              border: '1px solid var(--surface-subtle, rgba(255,255,255,0.045))',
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
