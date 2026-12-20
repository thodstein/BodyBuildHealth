/**
 * RestTimerViews.tsx — листовые отображения отдыха между подходами.
 *
 * Каждый компонент сам тикает (useRestRemaining) и рисует «MM:SS»; родитель
 * перерисовывается только на старт/паузу/завершение/+15с. Полная версия
 * таймера и его side-effects (звук/вибро/голос/история) — в RestTimerEngine.
 */

import React, { useEffect, useRef } from 'react';
import { formatClock, useRestRemaining, type RestClock } from './clock';

const ACCENT = '#00e68a';

/**
 * Невидимый тикер отдыха: один раз на текущий отсчёт зовёт onComplete,
 * на последних 5 секундах — onWarning(remaining) (как прежний тикер).
 */
export const RestTimerEngine: React.FC<{
  clock: RestClock;
  onComplete: () => void;
  onWarning?: (remaining: number) => void;
}> = ({ clock, onComplete, onWarning }) => {
  const remaining = useRestRemaining(clock);
  const firedRef = useRef(false);
  const warnedRef = useRef<number | null>(null);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const warningRef = useRef(onWarning);
  warningRef.current = onWarning;

  useEffect(() => {
    // Секундомер растёт вверх и не завершается сам/не предупреждает на 5 секундах.
    if (clock.countUp) {
      firedRef.current = false;
      warnedRef.current = null;
      return;
    }
    if (!clock.running) {
      firedRef.current = false;
      warnedRef.current = null;
      return;
    }
    if (remaining > 5) warnedRef.current = null;
    else if (remaining > 0 && warnedRef.current !== remaining) {
      warnedRef.current = remaining;
      warningRef.current?.(remaining);
    }
    if (remaining <= 0 && !firedRef.current) {
      firedRef.current = true;
      completeRef.current();
    }
  }, [clock.running, clock.endAt, clock.countUp, clock.startedAt, remaining]);

  return null;
};

/** Счётчик отдыха, уехавший вверх вместе с прошлым упражнением (sticky-строка). */
export const RestTimerStrip: React.FC<{ clock: RestClock; onSkip: () => void }> = ({ clock, onSkip }) => {
  const remaining = useRestRemaining(clock);
  const countUp = !!clock.countUp;
  const warn = !countUp && remaining <= 10;
  return (
    <div
      data-session="rest-strip"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 22,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 8,
        padding: '8px 10px',
        borderRadius: 12,
        background: 'linear-gradient(180deg, rgba(14,18,20,0.98), rgba(14,18,20,0.94))',
        backdropFilter: 'blur(8px)',
        border: `1px solid ${warn ? 'rgba(245,158,11,0.45)' : 'rgba(0,230,138,0.28)'}`,
        boxShadow: '0 6px 14px rgba(0,0,0,0.35)',
      }}
    >
      <span style={{ fontSize: 11, color: '#fff', fontWeight: 700 }}>⏱ {countUp ? 'Секундомер' : 'Отдых'}</span>
      <b
        style={{
          fontSize: 15,
          fontWeight: 800,
          color: warn ? '#f59e0b' : ACCENT,
          fontVariantNumeric: 'tabular-nums',
          flex: 1,
        }}
      >
        {formatClock(remaining)}
      </b>
      <button
        type="button"
        data-act="rest-strip-skip"
        onClick={onSkip}
        style={{
          fontSize: 10,
          fontWeight: 700,
          padding: '6px 12px',
          borderRadius: 8,
          border: '1px solid rgba(255,255,255,0.15)',
          background: 'transparent',
          color: '#fff',
          cursor: 'pointer',
          minHeight: 44,
        }}
      >
        {countUp ? 'Стоп' : 'Пропустить'}
      </button>
    </div>
  );
};

/** Таймер отдыха в карточке упражнения (подход только что записан). */
export const ExerciseRestCard: React.FC<{ clock: RestClock; onSkip: () => void }> = ({ clock, onSkip }) => {
  const remaining = useRestRemaining(clock);
  const countUp = !!clock.countUp;
  const warn = !countUp && remaining <= 10;
  const pct =
    !countUp && remaining > 0 && clock.total > 0 ? Math.min(100, ((clock.total - remaining) / clock.total) * 100) : 0;
  return (
    <div
      data-session="rest-card"
      style={{
        marginTop: 8,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'rgba(0,230,138,0.06)',
        border: '1px solid rgba(0,230,138,0.15)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 11, color: '#fff' }}>⏱ {countUp ? 'Секундомер' : 'Отдых'}</span>
        <span
          style={{
            fontSize: 20,
            fontWeight: 700,
            color: warn ? '#f59e0b' : ACCENT,
            animation: warn && remaining > 0 ? 'pulse 1s ease-in-out infinite' : 'none',
            transition: 'color 0.3s ease',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatClock(remaining)}
        </span>
        <button
          type="button"
          onClick={onSkip}
          style={{
            fontSize: 10,
            padding: '2px 10px',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.15)',
            background: 'transparent',
            color: '#fff',
            cursor: 'pointer',
            minHeight: 44,
          }}
        >
          {countUp ? 'Стоп' : 'Пропустить'}
        </button>
      </div>
      <div
        style={{
          marginTop: 4,
          height: 4,
          borderRadius: 2,
          background: 'rgba(255,255,255,0.08)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 2,
            background: warn ? '#f59e0b' : ACCENT,
            transition: 'width 1s linear',
          }}
        />
      </div>
      {!countUp && remaining === 0 && (
        <div style={{ marginTop: 4, fontSize: 10, color: ACCENT, fontWeight: 600 }}>
          ✅ Отдых завершён — можно приступать к следующему подходу
        </div>
      )}
    </div>
  );
};

/**
 * Таймер перехода между упражнениями: цифры тикают в листе, родитель
 * перерисовывается только на старт/пропуск/завершение (как у отдыха).
 */
export const InterExTimerCard: React.FC<{
  endAt: number;
  total: number;
  onSkip: () => void;
  onComplete: () => void;
}> = ({ endAt, total, onSkip, onComplete }) => {
  const clock = React.useMemo<RestClock>(
    () => ({ running: true, endAt, pausedRemaining: 0, total, exIdx: -1 }),
    [endAt, total],
  );
  const remaining = useRestRemaining(clock);
  const firedRef = useRef(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  useEffect(() => {
    if (remaining > 0) return;
    if (firedRef.current) return;
    firedRef.current = true;
    completeRef.current();
  }, [remaining]);
  const warn = remaining <= 10;
  const pct = total > 0 ? Math.max(0, Math.min(100, ((total - remaining) / total) * 100)) : 0;
  return (
    <div
      data-session="interex-card"
      style={{
        marginTop: 8,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'rgba(59,130,246,0.06)',
        border: '1px solid rgba(59,130,246,0.15)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 11, color: '#fff' }}>⏱ Переход к следующему</span>
        <span
          style={{
            fontSize: 20,
            fontWeight: 700,
            color: warn ? '#f59e0b' : '#60a5fa',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatClock(remaining)}
        </span>
        <button
          type="button"
          onClick={onSkip}
          style={{
            fontSize: 10,
            padding: '2px 10px',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.15)',
            background: 'transparent',
            color: '#fff',
            cursor: 'pointer',
            minHeight: 44,
          }}
        >
          Пропустить
        </button>
      </div>
      <div
        style={{
          height: 4,
          borderRadius: 2,
          background: 'rgba(255,255,255,0.08)',
          overflow: 'hidden',
          marginTop: 6,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 2,
            background: warn ? '#f59e0b' : '#60a5fa',
            transition: 'width 1s linear',
          }}
        />
      </div>
    </div>
  );
};

/** Липкая нижняя панель отдыха для зала. */
export const FloatingRestBar: React.FC<{
  clock: RestClock;
  onSkip: () => void;
  onAdd15: () => void;
  onSub15?: () => void;
  sourceLabel?: string;
  countUp?: boolean;
}> = ({ clock, onSkip, onAdd15, onSub15, sourceLabel, countUp }) => {
  const remaining = useRestRemaining(clock);
  const warn = !countUp && remaining <= 10;
  const pct = clock.total > 0 ? Math.max(0, Math.min(100, ((clock.total - remaining) / clock.total) * 100)) : 0;
  return (
    <div
      data-session="rest-floating"
      style={{
        position: 'fixed',
        bottom: 'var(--tabbar-lift, calc(var(--nav-height) + 46px))',
        left: 12,
        right: 12,
        zIndex: 45,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 12px',
        borderRadius: 16,
        background: warn ? 'linear-gradient(135deg, #ef4444, #dc2626)' : 'linear-gradient(135deg, #00e68a, #00c853)',
        color: warn ? '#fff' : '#000',
        boxShadow: '0 10px 28px rgba(0,0,0,0.32)',
        border: '1px solid rgba(255,255,255,0.18)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.14)',
            fontSize: 16,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          ⏱
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              opacity: 0.85,
              lineHeight: 1.2,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {countUp
              ? sourceLabel || 'Секундомер'
              : `${sourceLabel || 'Отдых'} · ${warn ? 'готовьтесь!' : 'восстановление'}`}
          </div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 800,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatClock(remaining)}
          </div>
          <div style={{ height: 4, borderRadius: 2, background: 'rgba(0,0,0,0.15)', overflow: 'hidden', marginTop: 4 }}>
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                background: warn ? '#fff' : '#000',
                transition: 'width 1s linear',
              }}
            />
          </div>
        </div>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: countUp ? '1fr' : onSub15 ? '1fr 1fr 1.4fr' : '1fr 1.4fr',
          gap: 6,
        }}
      >
        {!countUp && onSub15 && (
          <button
            type="button"
            data-act="rest-minus-15"
            onClick={onSub15}
            aria-label="Минус 15 секунд отдыха"
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'transparent',
              color: 'inherit',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
              minHeight: 44,
            }}
          >
            −15
          </button>
        )}
        {!countUp && (
          <button
            type="button"
            data-act="rest-plus-15"
            onClick={onAdd15}
            aria-label="Плюс 15 секунд отдыха"
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'transparent',
              color: 'inherit',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
              minHeight: 44,
            }}
          >
            +15
          </button>
        )}
        <button
          type="button"
          data-act="rest-skip"
          onClick={onSkip}
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            border: 'none',
            background: warn ? '#fff' : '#000',
            color: warn ? '#ef4444' : '#fff',
            fontWeight: 800,
            fontSize: 12,
            cursor: 'pointer',
            minHeight: 44,
          }}
        >
          {countUp ? 'Стоп' : 'Пропустить'}
        </button>
      </div>
    </div>
  );
};
