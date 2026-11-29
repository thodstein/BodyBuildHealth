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
          borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(6,182,214,0.16), rgba(14,165,233,0.10))',
          color: '#22d3ee',
          border: '1px solid rgba(6,182,214,0.28)',
          fontSize: 11,
          fontWeight: 800,
          textAlign: 'center',
          flexShrink: 0,
          boxShadow: '0 2px 10px rgba(6,182,214,0.18)',
        }
      : {
          minWidth: 48,
          alignSelf: 'center',
          padding: '6px 8px',
          borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(56,189,248,0.16), rgba(6,182,214,0.10))',
          color: '#38bdf8',
          border: '1px solid rgba(56,189,248,0.28)',
          fontSize: 11,
          fontWeight: 800,
          textAlign: 'center',
          flexShrink: 0,
        };

  return <span style={style}>{remaining}с</span>;
};
