/**
 * ItemCountdownTimer.tsx — секунды пункта разминки/заминки тикают здесь.
 *
 * Родитель хранит только стабильный вход `{i,j,endsAt,total}`: тик остатка не
 * перерисовывает SessionPlayer (~7 тыс. строк). По окончании ровно один раз
 * зовётся onComplete — он отмечает пункт выполненным и снимает таймер.
 */

import React, { useEffect, useRef } from 'react';
import { useRestRemaining, type RestClock } from './clock';

export interface ItemTimer {
  i: number;
  j: number;
  /** Момент окончания отсчёта (ms epoch). */
  endsAt: number;
  /** Полная длительность, сек. */
  total: number;
}

export const ItemCountdownTimer: React.FC<{
  timer: ItemTimer;
  variant: 'warmup' | 'cooldown';
  onComplete: () => void;
}> = ({ timer, variant, onComplete }) => {
  const clock = React.useMemo<RestClock>(
    () => ({ running: true, endAt: timer.endsAt, pausedRemaining: 0, total: timer.total, exIdx: -1 }),
    [timer.endsAt, timer.total],
  );
  const remaining = useRestRemaining(clock);
  const firedRef = useRef(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    if (remaining > 0 || firedRef.current) return;
    firedRef.current = true;
    completeRef.current();
  }, [remaining]);

  const style: React.CSSProperties =
    variant === 'warmup'
      ? {
          minWidth: 48,
          alignSelf: 'center',
          padding: '6px 8px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'var(--info-soft, rgba(56,189,248,0.14))',
          color: 'var(--accent-cyan, #38bdf8)',
          border: '1px solid var(--accent-cyan, #38bdf8)',
          fontSize: 11,
          fontWeight: 800,
          textAlign: 'center',
          flexShrink: 0,
          boxShadow: 'none',
        }
      : {
          minWidth: 48,
          alignSelf: 'center',
          padding: '6px 8px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'var(--info-soft, rgba(56,189,248,0.14))',
          color: 'var(--accent-cyan, #38bdf8)',
          border: '1px solid var(--accent-cyan, #38bdf8)',
          fontSize: 11,
          fontWeight: 800,
          textAlign: 'center',
          flexShrink: 0,
        };

  return <span style={style}>{remaining}с</span>;
};
