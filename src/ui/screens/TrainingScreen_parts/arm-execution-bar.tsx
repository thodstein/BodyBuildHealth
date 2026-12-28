import React from 'react';
import { armLivePainSummary, loadArmLivePain } from '../../../engines/arm/arm-live-log.engine';
import { armL, useArmLang } from '../../../data/arm-i18n';

/**
 * Компактная HUD-полоса проведения для ARM-трека (`track === 'arm'`) в ExecutionZone.
 * Показывает неделю/фазу, метку стола и свежую боль локтя/запястья из live-лога.
 * Без raw hex и запрещённых APK API.
 */
export function ArmExecutionBar(props: { runtime: any; dayIndex: number; onOpenPlanner?: () => void }) {
  useArmLang();
  const rt = props.runtime;
  const day = rt?.days?.[props.dayIndex] || rt?.days?.[0];
  const pain = React.useMemo(() => {
    try {
      return armLivePainSummary(loadArmLivePain());
    } catch {
      return null;
    }
  }, [props.dayIndex]);
  const maxElbow = Number((pain as any)?.maxElbow ?? (pain as any)?.lastElbow ?? 0);
  const maxWrist = Number((pain as any)?.maxWrist ?? (pain as any)?.lastWrist ?? 0);
  const highPain = maxElbow >= 4 || maxWrist >= 4;

  return (
    <div
      data-arm="exec-hud-bar"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '10px 12px',
        marginBottom: 8,
        borderRadius: 'var(--ath-radius-sm, 10px)',
        background: highPain ? 'var(--surface-2)' : 'var(--surface-1)',
        border: highPain ? '1px solid var(--danger)' : '1px solid var(--border-subtle)',
        fontSize: 12,
        color: 'var(--text)',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <strong>
          {armL('АРМ · Неделя')} {rt?.weekNumber || rt?.week || 1}
        </strong>
        {day?.tableTime ? (
          <span
            style={{
              padding: '2px 8px',
              borderRadius: 999,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {armL('За столом')}
          </span>
        ) : null}
        {day?.durationMin ? (
          <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
            ~{Math.round(day.durationMin)} {armL('мин')}
          </span>
        ) : null}
        {highPain ? (
          <span style={{ color: 'var(--danger)', fontWeight: 700, fontSize: 11 }}>
            {armL('Боль: локоть')} {maxElbow}
            {armL('/10 · запястье')} {maxWrist}
            {armL('/10 — беречь связки')}
          </span>
        ) : null}
      </div>
      {props.onOpenPlanner ? (
        <button
          type="button"
          onClick={props.onOpenPlanner}
          style={{
            minHeight: 44,
            padding: '6px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--border-subtle)',
            background: 'transparent',
            color: 'var(--text)',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {armL('Открыть АРМ-план')}
        </button>
      ) : null}
    </div>
  );
}
