/**
 * WorkoutTimersPanel.tsx — 3 варианта таймера для АПК (in-app).
 * B1 пилюля отдыха · B2 интервальный (табата/EMOM) · B3 часы сессии.
 * Pulse Console / Athletic Precision: плоские карточки на токенах, акцент
 * из --accent, табличные цифры, кнопки ≥44px, сегментные переключатели.
 */
import React, { useEffect, useRef, useState } from 'react';

const ACCENT = 'var(--accent, #00e68a)';
const ACCENT_CONTRAST = 'var(--accent-contrast, #06281c)';
const ACCENT_SOFT = 'var(--accent-soft, rgba(0, 230, 138, 0.14))';
const ACCENT_LINE = 'var(--accent-line, rgba(0, 230, 138, 0.45))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_DIM = 'var(--text-dim, rgba(248, 250, 252, 0.68))';
const TEXT_MUTED = 'var(--text-muted, rgba(248, 250, 252, 0.58))';
const SURFACE_1 = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const SURFACE_3 = 'var(--surface-3, #202733)';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255, 255, 255, 0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255, 255, 255, 0.16))';
const DANGER = 'var(--danger, #ff4757)';

const CARD: React.CSSProperties = {
  background: SURFACE_1,
  border: `1px solid ${BORDER_SUBTLE}`,
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 14,
  margin: '8px 0',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};
const EYEBROW: React.CSSProperties = {
  color: TEXT_MUTED,
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: 0.6,
  textTransform: 'uppercase',
};
const TIME: React.CSSProperties = {
  color: ACCENT,
  fontSize: 32,
  fontWeight: 800,
  lineHeight: 1,
  letterSpacing: '-0.03em',
  fontVariantNumeric: 'tabular-nums',
  fontFeatureSettings: "'tnum' 1",
};
const TRACK: React.CSSProperties = {
  height: 6,
  borderRadius: 999,
  background: SURFACE_3,
  overflow: 'hidden',
};
const BIG: React.CSSProperties = {
  minHeight: 48,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid transparent',
  fontWeight: 800,
  fontSize: 14,
  background: ACCENT,
  color: ACCENT_CONTRAST,
  padding: '12px 16px',
  cursor: 'pointer',
};
const GHOST: React.CSSProperties = {
  ...BIG,
  background: SURFACE_2,
  color: TEXT,
  border: `1px solid ${BORDER_STRONG}`,
  fontWeight: 700,
  fontSize: 13,
};
const PRESET: React.CSSProperties = {
  minWidth: 56,
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 999,
  border: `1px solid ${BORDER_SUBTLE}`,
  background: SURFACE_2,
  color: TEXT_DIM,
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  fontVariantNumeric: 'tabular-nums',
  transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease',
};
const presetStyle = (active: boolean): React.CSSProperties =>
  active ? { ...PRESET, background: ACCENT, borderColor: ACCENT, color: ACCENT_CONTRAST, fontWeight: 800 } : PRESET;
const TAB_BUTTON = (active: boolean): React.CSSProperties => ({
  flex: 1,
  minHeight: 44,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: active ? `1px solid ${ACCENT_LINE}` : '1px solid transparent',
  background: active ? ACCENT_SOFT : 'transparent',
  color: active ? ACCENT : TEXT_MUTED,
  fontWeight: active ? 800 : 700,
  fontSize: 12,
  cursor: 'pointer',
  transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease',
});

export function formatTimer(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function beep(freq = 880, ms = 180): void {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    o.connect(g);
    g.connect(ctx.destination);
    g.gain.setValueAtTime(0.18, ctx.currentTime);
    o.start();
    window.setTimeout(() => {
      try {
        o.stop();
        ctx.close();
      } catch {
        /* noop */
      }
    }, ms);
  } catch {
    /* noop */
  }
}
function buzz(p: number | number[]): void {
  try {
    if ('vibrate' in navigator) (navigator as any).vibrate(p);
  } catch {
    /* noop */
  }
}

/* ── B1: пилюля отдыха 30/60/90/120/180 ───────────────────────────────── */
export const RestTimerPill: React.FC<{ defaultSec?: number }> = ({ defaultSec = 90 }) => {
  const [total, setTotal] = useState(defaultSec);
  const [left, setLeft] = useState(defaultSec);
  const [run, setRun] = useState(false);
  const ref = useRef<number | null>(null);
  useEffect(() => {
    if (!run) return;
    ref.current = window.setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          if (ref.current) window.clearInterval(ref.current);
          setRun(false);
          beep(880, 300);
          buzz([120, 80, 120]);
          return 0;
        }
        if (v <= 4) beep(660, 90);
        return v - 1;
      });
    }, 1000);
    return () => {
      if (ref.current) window.clearInterval(ref.current);
    };
  }, [run]);
  const start = (s: number) => {
    setTotal(s);
    setLeft(s);
    setRun(true);
  };
  const pct = total ? Math.min(100, Math.max(0, ((total - left) / total) * 100)) : 0;
  const warn = run && left <= 10;
  return (
    <div data-timer="rest" className="ath-scope" style={CARD} role="timer" aria-label={`Отдых ${formatTimer(left)}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={EYEBROW}>⏳ Отдых</span>
        <span style={{ ...TIME, color: warn ? DANGER : ACCENT }}>{formatTimer(left)}</span>
      </div>
      <div role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} style={TRACK}>
        <div
          style={{
            width: `${Math.round(pct)}%`,
            height: '100%',
            borderRadius: 999,
            background: warn ? DANGER : ACCENT,
            transition: 'width 0.35s linear',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[30, 60, 90, 120, 180].map((s) => (
          <button
            key={s}
            type="button"
            data-sec={s}
            aria-pressed={total === s}
            onClick={() => start(s)}
            style={presetStyle(total === s)}
          >
            {s}с
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          data-act="rest-toggle"
          onClick={() => setRun((v) => !v)}
          style={{ ...BIG, flex: 1 }}
          aria-label={run ? 'Пауза отдыха' : 'Старт отдыха'}
        >
          {run ? '⏸ Пауза' : '▶ Старт'}
        </button>
        <button
          type="button"
          data-act="rest-plus"
          onClick={() => setLeft((v) => v + 15)}
          style={{ ...GHOST, minWidth: 64, minHeight: 48 }}
          aria-label="Плюс 15 секунд"
        >
          +15
        </button>
      </div>
    </div>
  );
};

/* ── B2: интервальный (раунды × работа/отдых) ──────────────────────────── */
export const IntervalTimer: React.FC<{ rounds?: number; workSec?: number; restSec?: number }> = ({
  rounds = 8,
  workSec = 20,
  restSec = 10,
}) => {
  const [r, setR] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [left, setLeft] = useState(workSec);
  const [run, setRun] = useState(false);
  const cfg = useRef({ rounds, workSec, restSec });
  useEffect(() => {
    cfg.current = { rounds, workSec, restSec };
  }, [rounds, workSec, restSec]);
  useEffect(() => {
    if (!run) return;
    const id = window.setInterval(() => {
      setLeft((v) => {
        if (v > 1) return v - 1;
        const { rounds: R, workSec: W, restSec: RS } = cfg.current;
        if (phase === 'work') {
          beep(990, 150);
          setPhase('rest');
          return RS;
        }
        if (r >= R) {
          window.clearInterval(id);
          setRun(false);
          beep(880, 400);
          buzz([200, 100, 200]);
          return 0;
        }
        beep(740, 150);
        setR((x) => x + 1);
        setPhase('work');
        return W;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [run, phase, r]);
  const phaseLen = Math.max(1, phase === 'work' ? cfg.current.workSec : cfg.current.restSec);
  const pct = Math.max(0, Math.min(100, (left / phaseLen) * 100));
  return (
    <div
      data-timer="interval"
      className="ath-scope"
      style={CARD}
      role="timer"
      aria-label={`Интервалы раунд ${r} из ${cfg.current.rounds}, фаза ${phase}`}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={EYEBROW}>
          🔁 Раунд{' '}
          <span style={{ color: TEXT, fontVariantNumeric: 'tabular-nums' }}>
            {r}/{cfg.current.rounds}
          </span>
        </span>
        <span style={{ ...EYEBROW, color: phase === 'work' ? ACCENT : TEXT_DIM }}>
          {phase === 'work' ? '💪 Работа' : '😮‍💨 Отдых'}
        </span>
      </div>
      <div style={{ ...TIME, fontSize: 40, textAlign: 'center', margin: '2px 0' }}>{formatTimer(left)}</div>
      <div style={TRACK}>
        <div
          style={{
            width: `${Math.round(pct)}%`,
            height: '100%',
            borderRadius: 999,
            background: phase === 'work' ? ACCENT : TEXT_DIM,
            transition: 'width 0.35s linear',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          data-act="int-toggle"
          onClick={() => setRun((v) => !v)}
          style={{ ...BIG, flex: 1 }}
          aria-label={run ? 'Пауза интервалов' : 'Старт интервалов'}
        >
          {run ? '⏸ Пауза' : '▶ Старт'}
        </button>
        <button
          type="button"
          data-act="int-reset"
          onClick={() => {
            setRun(false);
            setR(1);
            setPhase('work');
            setLeft(cfg.current.workSec);
          }}
          style={{ ...GHOST, minWidth: 72, minHeight: 48 }}
          aria-label="Сбросить интервалы"
        >
          ↩
        </button>
      </div>
    </div>
  );
};

/* ── B3: часы сессии (count-up + цель) ─────────────────────────────────── */
export const SessionClock: React.FC<{ targetMin?: number }> = ({ targetMin = 60 }) => {
  const [sec, setSec] = useState(0);
  const [run, setRun] = useState(false);
  useEffect(() => {
    if (!run) return;
    const id = window.setInterval(() => setSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [run]);
  const pct = Math.min(100, Math.round((sec / (targetMin * 60)) * 100));
  const reached = pct >= 100;
  return (
    <div
      data-timer="session"
      className="ath-scope"
      style={CARD}
      role="timer"
      aria-label={`Сессия ${formatTimer(sec)} из ${targetMin} минут`}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={EYEBROW}>⏱ Сессия</span>
        <span style={{ ...EYEBROW, letterSpacing: 0.3, textTransform: 'none', color: TEXT_DIM }}>
          цель {targetMin} мин
        </span>
      </div>
      <div style={{ ...TIME, fontSize: 40, textAlign: 'center', margin: '2px 0', color: reached ? TEXT : ACCENT }}>
        {formatTimer(sec)}
      </div>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={TRACK}>
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            borderRadius: 999,
            background: ACCENT,
            transition: 'width 0.35s linear',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          data-act="sess-toggle"
          onClick={() => setRun((v) => !v)}
          style={{ ...BIG, flex: 1 }}
          aria-label={run ? 'Пауза сессии' : 'Старт сессии'}
        >
          {run ? '⏸ Пауза' : '▶ Старт'}
        </button>
        <button
          type="button"
          data-act="sess-reset"
          onClick={() => {
            setRun(false);
            setSec(0);
          }}
          style={{ ...GHOST, minWidth: 72, minHeight: 48 }}
          aria-label="Сбросить часы сессии"
        >
          ↩
        </button>
      </div>
    </div>
  );
};

export const WorkoutTimersPanel: React.FC = () => {
  const [tab, setTab] = useState<'rest' | 'interval' | 'session'>('rest');
  return (
    <section data-widget="timers-panel" className="ath-scope" aria-label="Таймеры тренировки" style={CARD}>
      <div
        role="tablist"
        aria-label="Вариант таймера"
        style={{
          display: 'flex',
          gap: 4,
          padding: 4,
          borderRadius: 'var(--ath-radius, 14px)',
          background: SURFACE_2,
          border: `1px solid ${BORDER_SUBTLE}`,
        }}
      >
        {(
          [
            ['rest', '⏳ Отдых'],
            ['interval', '🔁 Интервалы'],
            ['session', '⏱ Сессия'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            data-tab={k}
            onClick={() => setTab(k)}
            style={TAB_BUTTON(tab === k)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'rest' && <RestTimerPill />}
      {tab === 'interval' && <IntervalTimer />}
      {tab === 'session' && <SessionClock />}
    </section>
  );
};
