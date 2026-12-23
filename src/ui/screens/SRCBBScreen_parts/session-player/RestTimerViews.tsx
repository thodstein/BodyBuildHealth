/**
 * RestTimerViews.tsx — листовые отображения отдыха между подходами.
 *
 * Каждый компонент сам тикает (useRestRemaining) и рисует «MM:SS»; родитель
 * перерисовывается только на старт/паузу/завершение/+15с. Полная версия
 * таймера и его side-effects (звук/вибро/голос/история) — в RestTimerEngine.
 */

import React, { useEffect, useRef } from 'react';
import { formatClock, useRestRemaining, type RestClock } from './clock';

const ACCENT = 'var(--accent, #00e68a)';
const ACCENT_CONTRAST = 'var(--accent-contrast, #06281c)';
const ACCENT_LINE = 'var(--accent-line, rgba(0, 230, 138, 0.45))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_DIM = 'var(--text-dim, rgba(248, 250, 252, 0.68))';
const SURFACE_1 = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const SURFACE_3 = 'var(--surface-3, #202733)';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255, 255, 255, 0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255, 255, 255, 0.16))';
const WARN = 'var(--warning, #ffa502)';
const DANGER = 'var(--danger, #ff4757)';
const CYAN = 'var(--accent-cyan, #38bdf8)';
const CARD_SHADOW = 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))';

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

/** Счётчик отдыха в потоке (не липнет к верху — без плавающих шапок). */
export const RestTimerStrip: React.FC<{ clock: RestClock; onSkip: () => void }> = ({ clock, onSkip }) => {
  const remaining = useRestRemaining(clock);
  const countUp = !!clock.countUp;
  const warn = !countUp && remaining <= 10;
  return (
    <div
      data-session="rest-strip"
      className="ath-scope"
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 8,
        padding: '8px 12px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: SURFACE_1,
        border: `1px solid ${warn ? WARN : ACCENT_LINE}`,
        boxShadow: CARD_SHADOW,
      }}
    >
      <span style={{ fontSize: 11, color: TEXT_DIM, fontWeight: 700 }}>⏱ {countUp ? 'Секундомер' : 'Отдых'}</span>
      <b
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          color: warn ? WARN : ACCENT,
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
          fontSize: 12,
          fontWeight: 700,
          padding: '0 12px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          border: `1px solid ${BORDER_STRONG}`,
          background: SURFACE_2,
          color: TEXT,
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
      className="ath-scope"
      style={{
        marginTop: 8,
        padding: '10px 12px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: SURFACE_1,
        border: `1px solid ${BORDER_SUBTLE}`,
        borderLeft: `3px solid ${warn ? WARN : ACCENT}`,
        boxShadow: CARD_SHADOW,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, color: TEXT_DIM, fontWeight: 700 }}>⏱ {countUp ? 'Секундомер' : 'Отдых'}</span>
        <span
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: warn ? WARN : ACCENT,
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
            fontSize: 11,
            fontWeight: 700,
            padding: '0 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: `1px solid ${BORDER_STRONG}`,
            background: SURFACE_2,
            color: TEXT,
            cursor: 'pointer',
            minHeight: 44,
          }}
        >
          {countUp ? 'Стоп' : 'Пропустить'}
        </button>
      </div>
      <div
        style={{
          marginTop: 6,
          height: 4,
          borderRadius: 999,
          background: SURFACE_3,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 999,
            background: warn ? WARN : ACCENT,
            transition: 'width 1s linear',
          }}
        />
      </div>
      {!countUp && remaining === 0 && (
        <div style={{ marginTop: 4, fontSize: 11, color: ACCENT, fontWeight: 700 }}>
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
      className="ath-scope"
      style={{
        marginTop: 8,
        padding: '10px 12px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: SURFACE_1,
        border: `1px solid ${BORDER_SUBTLE}`,
        borderLeft: `3px solid ${warn ? WARN : CYAN}`,
        boxShadow: CARD_SHADOW,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, color: TEXT_DIM, fontWeight: 700 }}>⏱ Переход к следующему</span>
        <span
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: warn ? WARN : CYAN,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatClock(remaining)}
        </span>
        <button
          type="button"
          onClick={onSkip}
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '0 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: `1px solid ${BORDER_STRONG}`,
            background: SURFACE_2,
            color: TEXT,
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
          borderRadius: 999,
          background: SURFACE_3,
          overflow: 'hidden',
          marginTop: 6,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 999,
            background: warn ? WARN : CYAN,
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
      className="ath-scope"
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
        borderRadius: 'var(--ath-radius, 14px)',
        background: warn ? DANGER : ACCENT,
        color: warn ? 'var(--danger-contrast, #fff)' : ACCENT_CONTRAST,
        boxShadow: 'var(--ath-shadow-elevated, 0 14px 36px rgba(0, 0, 0, 0.42))',
        border: `1px solid ${warn ? DANGER : ACCENT_LINE}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 'var(--ath-radius-sm, 10px)',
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
          <div
            style={{ height: 4, borderRadius: 999, background: 'rgba(0,0,0,0.16)', overflow: 'hidden', marginTop: 4 }}
          >
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                background: warn ? 'var(--danger-contrast, #fff)' : ACCENT_CONTRAST,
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
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(0,0,0,0.22)',
              background: 'rgba(0,0,0,0.12)',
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
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid rgba(0,0,0,0.22)',
              background: 'rgba(0,0,0,0.12)',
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
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: 'none',
            background: warn ? 'var(--danger-contrast, #fff)' : ACCENT_CONTRAST,
            color: warn ? DANGER : TEXT,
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
