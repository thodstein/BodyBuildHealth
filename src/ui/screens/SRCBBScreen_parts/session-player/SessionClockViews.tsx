/**
 * SessionClockViews.tsx — листовые счётчики времени сессии.
 *
 * Цифры тикают внутри листа; родитель перерисовывается только на pause/resume.
 */

import React from 'react';
import { formatClock, useSessionElapsed, type SessionClock } from './clock';

/** Кнопка «⏸/▶ MM:SS» в строке прогресса сессии. */
export const SessionTimerButton: React.FC<{
  clock: SessionClock;
  onToggle: () => void;
}> = ({ clock, onToggle }) => {
  const elapsed = useSessionElapsed(clock);
  const running = clock.runningSince !== null;
  return (
    <button
      type="button"
      data-act="session-timer"
      onClick={onToggle}
      title={running ? 'Пауза' : 'Продолжить'}
      style={{
        minHeight: 44,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 999,
        cursor: 'pointer',
        background: 'transparent',
        color: 'var(--text, #f8fafc)',
        fontSize: 10,
        fontWeight: 700,
        border: running
          ? '1px solid var(--border-strong, rgba(255,255,255,0.16))'
          : '1px solid var(--accent-line, rgba(0,230,138,0.45))',
      }}
    >
      {running ? '⏸' : '▶'} <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatClock(elapsed)}</b>
    </button>
  );
};

/**
 * Поле «мин» для sRPE: пока пользователь не ввёл минуты сам, показывает
 * реальное время сессии (обновляется по минутам), а не зашитые 60.
 */
export const SessionMinutesField: React.FC<{
  clock: SessionClock;
  value: number;
  edited: boolean;
  onChange: (minutes: number) => void;
}> = ({ clock, value, edited, onChange }) => {
  const elapsed = useSessionElapsed(clock);
  const liveMinutes = Math.max(1, Math.round(elapsed / 60));
  const shown = edited ? value : liveMinutes;
  return (
    <input
      style={{
        minHeight: 48,
        width: 58,
        padding: '4px 6px',
        borderRadius: 8,
        fontSize: 11,
        textAlign: 'center',
        border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
        background: 'var(--surface-2, #181d26)',
        color: 'var(--text, #f8fafc)',
      }}
      type="number"
      min={1}
      value={shown}
      onChange={(e) => {
        const n = Number(e.target.value);
        onChange(Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
      }}
      aria-label="длительность мин"
    />
  );
};
