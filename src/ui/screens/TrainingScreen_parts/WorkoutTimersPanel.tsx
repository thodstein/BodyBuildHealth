/**
 * WorkoutTimersPanel.tsx — 3 варианта таймера для АПК (in-app).
 * B1 пилюля отдыха · B2 интервальный (табата/EMOM) · B3 часы сессии.
 * Pulse Console / Athletic Precision: плоские карточки на токенах, акцент
 * из --accent, табличные цифры, кнопки ≥44px, сегментные переключатели.
 */
import React, { useEffect, useRef, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { ruCount, RU_DAYS } from '../../../engines/ru-plural';
import {
  buildDefaultMobilityRoutine,
  completeRoutineStep,
  deleteMobilityRoutine,
  exportRoutineCsv,
  importRoutineCsv,
  incrementRoutineReps,
  listMobilityRoutines,
  markRoutineDone,
  mobilityRoutineStreak,
  nextRoutineStep,
  pauseRoutinePlayer,
  resumeRoutinePlayer,
  routineTimedSeconds,
  saveMobilityRoutine,
  startRoutinePlayer,
  stopRoutinePlayer,
  tickRoutinePlayer,
  type MobilityRoutine,
  type MobilityStreak,
  type RoutinePlayerState,
} from '../../../engines/stretch-session.engine';
import {
  buildCountPhrase,
  buildPhaseAnnouncement,
  loadTimerVoiceSettings,
  saveTimerVoiceSettings,
  type TimerVoiceSettings,
} from '../../../engines/studios/timer-voice.engine';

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

/** TTS-фраза через speechSynthesis: нет API/ошибка — тихо пропускаем. */
function speakTimerText(text: string): void {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return;
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (typeof SpeechSynthesisUtterance === 'undefined') return;
    const synth = window.speechSynthesis;
    if (!synth || typeof synth.speak !== 'function') return;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'ru-RU';
    utterance.rate = 1;
    if (typeof synth.cancel === 'function') synth.cancel();
    synth.speak(utterance);
  } catch {
    /* озвучка недоступна — молча пропускаем */
  }
}

function cancelTimerSpeech(): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth && typeof synth.cancel === 'function') synth.cancel();
  } catch {
    /* noop */
  }
}

/** Голос из пропа (общий для панели) или собственное чтение настройки. */
function useResolvedVoice(prop?: TimerVoiceSettings): TimerVoiceSettings {
  const [own] = useState<TimerVoiceSettings>(() => prop ?? loadTimerVoiceSettings());
  return prop ?? own;
}

const VOICE_TOGGLES: Array<{ key: keyof TimerVoiceSettings; label: string; toggle: string }> = [
  { key: 'enabled', label: 'Голос (TTS)', toggle: 'enabled' },
  { key: 'announcePhases', label: 'Объявлять фазы', toggle: 'phases' },
  { key: 'countReps', label: 'Считать повторы', toggle: 'reps' },
];

/* ── B1: пилюля отдыха 30/60/90/120/180 ───────────────────────────────── */
export const RestTimerPill: React.FC<{ defaultSec?: number; voice?: TimerVoiceSettings }> = ({
  defaultSec = 90,
  voice: voiceProp,
}) => {
  const [total, setTotal] = useState(defaultSec);
  const [left, setLeft] = useState(defaultSec);
  const [run, setRun] = useState(false);
  const ref = useRef<number | null>(null);
  const voice = useResolvedVoice(voiceProp);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  useEffect(() => {
    if (!run) return;
    ref.current = window.setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          if (ref.current) window.clearInterval(ref.current);
          setRun(false);
          beep(880, 300);
          buzz([120, 80, 120]);
          const currentVoice = voiceRef.current;
          if (currentVoice.enabled && currentVoice.announcePhases) {
            speakTimerText(buildPhaseAnnouncement('done'));
          }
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
    const currentVoice = voiceRef.current;
    if (currentVoice.enabled && currentVoice.announcePhases) {
      speakTimerText(buildPhaseAnnouncement('rest'));
    }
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
          onClick={() => {
            if (!run) {
              const currentVoice = voiceRef.current;
              if (currentVoice.enabled && currentVoice.announcePhases && left === total) {
                speakTimerText(buildPhaseAnnouncement('rest'));
              }
            }
            setRun((v) => !v);
          }}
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
export const IntervalTimer: React.FC<{
  rounds?: number;
  workSec?: number;
  restSec?: number;
  voice?: TimerVoiceSettings;
}> = ({ rounds = 8, workSec = 20, restSec = 10, voice: voiceProp }) => {
  const [r, setR] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [left, setLeft] = useState(workSec);
  const [run, setRun] = useState(false);
  const cfg = useRef({ rounds, workSec, restSec });
  const voice = useResolvedVoice(voiceProp);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  useEffect(() => {
    cfg.current = { rounds, workSec, restSec };
  }, [rounds, workSec, restSec]);
  useEffect(() => {
    if (!run) return;
    const id = window.setInterval(() => {
      setLeft((v) => {
        if (v > 1) return v - 1;
        const { rounds: R, workSec: W, restSec: RS } = cfg.current;
        const currentVoice = voiceRef.current;
        if (phase === 'work') {
          beep(990, 150);
          setPhase('rest');
          if (currentVoice.enabled) {
            const parts: string[] = [];
            if (currentVoice.countReps) parts.push(buildCountPhrase(r));
            if (currentVoice.announcePhases) parts.push(buildPhaseAnnouncement('rest'));
            if (parts.length > 0) speakTimerText(parts.join('. '));
          }
          return RS;
        }
        if (r >= R) {
          window.clearInterval(id);
          setRun(false);
          beep(880, 400);
          buzz([200, 100, 200]);
          if (currentVoice.enabled && currentVoice.announcePhases) {
            speakTimerText(buildPhaseAnnouncement('done'));
          }
          return 0;
        }
        beep(740, 150);
        setR((x) => x + 1);
        setPhase('work');
        if (currentVoice.enabled && currentVoice.announcePhases) {
          speakTimerText(buildPhaseAnnouncement('work'));
        }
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
          onClick={() => {
            if (!run) {
              const currentVoice = voiceRef.current;
              if (currentVoice.enabled && currentVoice.announcePhases) {
                speakTimerText(buildPhaseAnnouncement(phase === 'work' ? 'work' : 'rest'));
              }
            }
            setRun((v) => !v);
          }}
          style={{ ...BIG, flex: 1 }}
          aria-label={run ? 'Пауза интервалов' : 'Старт интервалов'}
        >
          {run ? '⏸ Пауза' : '▶ Старт'}
        </button>
        <button
          type="button"
          data-act="int-reset"
          onClick={() => {
            if (voiceRef.current.enabled) cancelTimerSpeech();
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

/* ── B4: плеер рутин мобильности/растяжки (D-10) ───────────────────────── */

const CHIP: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 999,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: BORDER_SUBTLE,
  background: SURFACE_2,
  color: TEXT_DIM,
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  transition: 'background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease',
};
const chipStyle = (active: boolean): React.CSSProperties =>
  active ? { ...CHIP, background: ACCENT, borderColor: ACCENT, color: ACCENT_CONTRAST, fontWeight: 800 } : CHIP;

const ROUTINE_STATUS_RU: Record<RoutinePlayerState['status'], string> = {
  idle: 'Готов',
  running: 'Идёт',
  paused: 'Пауза',
  done: 'Готово',
};

export const MobilityRoutinePlayer: React.FC<{ voice?: TimerVoiceSettings }> = ({ voice: voiceProp }) => {
  const [routines, setRoutines] = useState<MobilityRoutine[]>(() => listMobilityRoutines());
  const starter = React.useMemo(() => buildDefaultMobilityRoutine('fullbody', 10), []);
  const available = React.useMemo(() => (routines.length > 0 ? routines : [starter]), [routines, starter]);
  const [selectedId, setSelectedId] = useState<string>(() => available[0]?.id || '');
  const activeRoutine = available.find((r) => r.id === selectedId) || available[0] || starter;
  const [player, setPlayer] = useState<RoutinePlayerState>(() => stopRoutinePlayer(available[0] || starter));
  const [soundOn, setSoundOn] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [streak, setStreak] = useState<MobilityStreak>(() => mobilityRoutineStreak(localIsoDate()));
  const sharedVoice = useResolvedVoice(voiceProp);
  const announceSteps = soundOn || (sharedVoice.enabled && sharedVoice.announcePhases);
  const lastSpokenRef = useRef('');
  const repPrefixRef = useRef('');
  const routineRef = useRef(activeRoutine);
  routineRef.current = activeRoutine;

  const activeId = activeRoutine.id;
  useEffect(() => {
    setPlayer(stopRoutinePlayer(routineRef.current));
    lastSpokenRef.current = '';
    repPrefixRef.current = '';
  }, [activeId]);

  useEffect(() => {
    if (player.status !== 'running') return;
    const id = window.setInterval(() => {
      setPlayer((prev) => {
        if (prev.status !== 'running') return prev;
        return tickRoutinePlayer(prev, routineRef.current).state;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [player.status]);

  useEffect(() => {
    if (player.status !== 'done') return;
    // Серия засчитывается только за реально пройденную рутину: если последний
    // шаг пропущен кнопкой «Следующий», completedSteps меньше числа шагов.
    if (player.completedSteps < activeRoutine.steps.length) return;
    setStreak(markRoutineDone(localIsoDate()));
  }, [player.status, player.completedSteps, activeRoutine.steps.length]);

  const step = activeRoutine.steps[player.stepIndex] || null;
  const speakKey = step ? `${activeRoutine.id}|${player.stepIndex}` : '';
  useEffect(() => {
    if (!announceSteps || player.status !== 'running' || !step) return;
    if (lastSpokenRef.current === speakKey) return;
    lastSpokenRef.current = speakKey;
    const prefix = repPrefixRef.current;
    repPrefixRef.current = '';
    const base = step.instructions ? `${step.name}. ${step.instructions}` : step.name;
    speakTimerText(prefix ? `${prefix}. ${base}` : base);
  }, [announceSteps, player.status, speakKey, step]);

  const toggleRun = () => {
    if (player.status === 'running') {
      setPlayer((prev) => pauseRoutinePlayer(prev));
      return;
    }
    if (player.status === 'paused') {
      setPlayer((prev) => resumeRoutinePlayer(prev));
      return;
    }
    lastSpokenRef.current = '';
    repPrefixRef.current = '';
    setPlayer(startRoutinePlayer(activeRoutine));
  };

  const handleNext = () => setPlayer((prev) => nextRoutineStep(prev, activeRoutine).state);
  const handleDoneStep = () => setPlayer((prev) => completeRoutineStep(prev, activeRoutine).state);
  const handleStop = () => {
    lastSpokenRef.current = '';
    repPrefixRef.current = '';
    if (sharedVoice.enabled || soundOn) cancelTimerSpeech();
    setPlayer(stopRoutinePlayer(activeRoutine));
  };
  const handleReps = (delta: number) => {
    if (delta > 0 && step && step.type === 'reps' && player.status === 'running') {
      if (sharedVoice.enabled && sharedVoice.countReps) {
        const target = step.reps ?? 0;
        const nextDone = Math.max(0, Math.min(target, player.repsDone + delta));
        if (nextDone > player.repsDone) {
          const phrase = buildCountPhrase(nextDone);
          const advancing = target > 0 && nextDone >= target;
          const hasNextStep = player.stepIndex + 1 < activeRoutine.steps.length;
          if (advancing && hasNextStep && announceSteps) {
            // Финальный повтор озвучится вместе с названием следующего шага — без обрыва.
            repPrefixRef.current = phrase;
          } else {
            speakTimerText(phrase);
          }
        }
      }
    }
    setPlayer((prev) => incrementRoutineReps(prev, activeRoutine, delta).state);
  };

  const handleSoundToggle = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (!next && !(sharedVoice.enabled && sharedVoice.announcePhases)) cancelTimerSpeech();
  };

  const handleExportCsv = () => {
    try {
      setCsvText(exportRoutineCsv(activeRoutine));
      setStatus({ tone: 'ok', text: 'CSV рутины готов — скопируйте из поля или сохраните как файл' });
    } catch (error) {
      setStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось экспортировать CSV',
      });
    }
  };

  const handleImportCsv = () => {
    try {
      const imported = importRoutineCsv(csvText, 'Импортированная рутина');
      const saved = saveMobilityRoutine(imported);
      setRoutines(listMobilityRoutines());
      setSelectedId(saved.id);
      lastSpokenRef.current = '';
      repPrefixRef.current = '';
      setPlayer(stopRoutinePlayer(saved));
      setStatus({ tone: 'ok', text: `Рутина «${saved.name}» загружена: шагов ${saved.steps.length}` });
    } catch (error) {
      setStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось импортировать CSV',
      });
    }
  };

  const savedActive = routines.some((r) => r.id === activeRoutine.id);
  const handleDeleteRoutine = () => {
    if (!savedActive) return;
    try {
      const list = deleteMobilityRoutine(activeRoutine.id);
      const nextAvailable = list.length > 0 ? list : [starter];
      setRoutines(list);
      setSelectedId(nextAvailable[0].id);
      lastSpokenRef.current = '';
      repPrefixRef.current = '';
      setPlayer(stopRoutinePlayer(nextAvailable[0]));
      setStatus({ tone: 'ok', text: 'Рутина удалена' });
    } catch (error) {
      setStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось удалить рутину',
      });
    }
  };

  const steps = activeRoutine.steps;
  const statusLabel = ROUTINE_STATUS_RU[player.status];
  const stepLen = step && step.type === 'time' ? Math.max(1, step.seconds || 1) : 1;
  const pct = step && step.type === 'time' ? Math.max(0, Math.min(100, (player.remainingSec / stepLen) * 100)) : 0;

  return (
    <div
      data-widget="routine-player"
      className="ath-scope"
      style={CARD}
      role="region"
      aria-label="Плеер рутины мобильности"
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={EYEBROW}>Рутина мобильности</span>
        <span
          data-routine-streak={streak.current}
          role="status"
          aria-live="polite"
          aria-label={`Серия: ${ruCount(streak.current, RU_DAYS)} подряд`}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: `1px solid ${BORDER_SUBTLE}`,
            background: SURFACE_2,
            color: streak.current > 0 ? ACCENT : TEXT_DIM,
            fontSize: 12,
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Серия: {ruCount(streak.current, RU_DAYS)} подряд · рекорд {streak.longest}
        </span>
      </div>

      <div role="group" aria-label="Выбор рутины" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {available.map((r) => (
          <button
            key={r.id}
            type="button"
            data-routine-id={r.id}
            aria-pressed={r.id === activeRoutine.id}
            onClick={() => {
              setSelectedId(r.id);
              setStatus(null);
            }}
            style={chipStyle(r.id === activeRoutine.id)}
          >
            {r.name}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ ...EYEBROW, color: player.status === 'running' ? ACCENT : TEXT_DIM }}>
          Шаг {Math.min(player.stepIndex + 1, Math.max(1, steps.length))} / {steps.length} · {statusLabel}
        </span>
        <span style={{ ...EYEBROW, letterSpacing: 0.3, textTransform: 'none', color: TEXT_MUTED }}>
          {steps.length} шагов · время {formatTimer(routineTimedSeconds(activeRoutine))}
        </span>
      </div>

      <div
        data-routine-step={player.stepIndex}
        data-step-type={step?.type || ''}
        style={{
          padding: 12,
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: SURFACE_2,
          border: `1px solid ${BORDER_SUBTLE}`,
          display: 'grid',
          gap: 8,
        }}
      >
        {step ? (
          <>
            <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}>{step.name}</div>
            {step.instructions ? (
              <div style={{ fontSize: 13, color: TEXT_DIM, lineHeight: 1.45 }}>{step.instructions}</div>
            ) : null}
            {step.type === 'time' ? (
              <>
                <div
                  role="timer"
                  aria-label={`Осталось ${formatTimer(player.remainingSec)}`}
                  style={{ ...TIME, fontSize: 40, textAlign: 'center' }}
                >
                  {formatTimer(player.remainingSec)}
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={Math.round(pct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={TRACK}
                >
                  <div
                    style={{
                      width: `${Math.round(pct)}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: ACCENT,
                      transition: 'width 0.35s linear',
                    }}
                  />
                </div>
              </>
            ) : (
              <div
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}
              >
                <button
                  type="button"
                  data-act="routine-rep-minus"
                  aria-label="Убрать повтор"
                  onClick={() => handleReps(-1)}
                  disabled={player.status !== 'running' || player.repsDone <= 0}
                  style={{ ...GHOST, minWidth: 48, minHeight: 48 }}
                >
                  −1
                </button>
                <span
                  data-reps-counter={player.repsDone}
                  aria-label={`Повторы ${player.repsDone} из ${step.reps ?? 0}`}
                  style={{ ...TIME, fontSize: 36 }}
                >
                  {player.repsDone} / {step.reps ?? 0}
                </span>
                <button
                  type="button"
                  data-act="routine-rep-plus"
                  aria-label="Добавить повтор"
                  onClick={() => handleReps(1)}
                  disabled={player.status !== 'running'}
                  style={{ ...BIG, minWidth: 64, minHeight: 48 }}
                >
                  +1
                </button>
              </div>
            )}
          </>
        ) : (
          <div style={{ color: TEXT_DIM, fontSize: 13 }}>В рутине нет шагов.</div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-act="routine-toggle"
          onClick={toggleRun}
          disabled={steps.length === 0}
          style={{ ...BIG, flex: '1 1 140px', minHeight: 48 }}
        >
          {player.status === 'running'
            ? 'Пауза'
            : player.status === 'paused'
              ? 'Продолжить'
              : player.status === 'done'
                ? 'Заново'
                : 'Старт'}
        </button>
        <button
          type="button"
          data-act="routine-next"
          onClick={handleNext}
          disabled={player.status !== 'running' && player.status !== 'paused'}
          style={{ ...GHOST, minHeight: 48 }}
        >
          Следующий
        </button>
        <button
          type="button"
          data-act="routine-done"
          onClick={handleDoneStep}
          disabled={player.status !== 'running' && player.status !== 'paused'}
          style={{ ...GHOST, minHeight: 48 }}
        >
          Сделано
        </button>
        <button
          type="button"
          data-act="routine-stop"
          onClick={handleStop}
          disabled={player.status === 'idle'}
          style={{ ...GHOST, minHeight: 48 }}
        >
          Стоп
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          data-act="routine-sound"
          aria-pressed={soundOn}
          onClick={handleSoundToggle}
          style={chipStyle(soundOn)}
        >
          Озвучка шагов: {soundOn ? 'вкл' : 'выкл'}
        </button>
        {savedActive ? (
          <button
            type="button"
            data-act="routine-delete"
            onClick={handleDeleteRoutine}
            style={{ ...GHOST, minHeight: 44, padding: '8px 12px' }}
          >
            Удалить рутину
          </button>
        ) : null}
      </div>

      {steps.length > 0 ? (
        <ol
          data-routine-sequence="1"
          aria-label="Последовательность шагов"
          style={{ margin: 0, padding: '0 0 0 18px', display: 'grid', gap: 4 }}
        >
          {steps.map((s, i) => {
            const state =
              i < player.stepIndex || (player.status === 'done' && i <= player.stepIndex)
                ? 'done'
                : i === player.stepIndex
                  ? 'current'
                  : 'upcoming';
            return (
              <li
                key={s.id}
                data-step-state={state}
                style={{
                  fontSize: 12,
                  color: state === 'current' ? ACCENT : TEXT_MUTED,
                  fontWeight: state === 'current' ? 800 : 600,
                }}
              >
                {s.name} · {s.type === 'time' ? `${s.seconds} с` : `${s.reps} повт.`}
              </li>
            );
          })}
        </ol>
      ) : null}

      <div style={{ display: 'grid', gap: 8 }}>
        <textarea
          data-routine-csv="1"
          aria-label="CSV рутины"
          placeholder="name,type,seconds,reps,instructions"
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          style={{
            width: '100%',
            minHeight: 88,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: `1px solid ${BORDER_SUBTLE}`,
            background: SURFACE_2,
            color: TEXT,
            font: 'inherit',
            fontSize: 13,
            resize: 'vertical',
          }}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-act="routine-csv-export"
            onClick={handleExportCsv}
            style={{ ...GHOST, minHeight: 44, padding: '8px 12px' }}
          >
            Экспорт CSV
          </button>
          <button
            type="button"
            data-act="routine-csv-import"
            onClick={handleImportCsv}
            style={{ ...GHOST, minHeight: 44, padding: '8px 12px' }}
          >
            Импорт CSV
          </button>
        </div>
      </div>

      {status ? (
        <p
          data-routine-status={status.tone}
          role={status.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          style={{ margin: 0, fontSize: 12, fontWeight: 700, color: status.tone === 'error' ? DANGER : ACCENT }}
        >
          {status.text}
        </p>
      ) : null}
    </div>
  );
};

export const WorkoutTimersPanel: React.FC = () => {
  const [tab, setTab] = useState<'rest' | 'interval' | 'session' | 'routine'>('rest');
  const [voice, setVoice] = useState<TimerVoiceSettings>(() => loadTimerVoiceSettings());
  const toggleVoice = (key: keyof TimerVoiceSettings) => {
    const next: TimerVoiceSettings = { ...voice, [key]: !voice[key] };
    const wasSpeaking = voice.enabled && (voice.announcePhases || voice.countReps);
    const canSpeak = next.enabled && (next.announcePhases || next.countReps);
    setVoice(next);
    saveTimerVoiceSettings(next);
    if (wasSpeaking && !canSpeak) cancelTimerSpeech();
  };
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
            ['routine', 'Рутина'],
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
      <div
        role="group"
        aria-label="Голосовые счёты"
        data-voice="panel"
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
      >
        {VOICE_TOGGLES.map((item) => (
          <button
            key={item.key}
            type="button"
            data-voice-toggle={item.toggle}
            aria-pressed={voice[item.key]}
            onClick={() => toggleVoice(item.key)}
            style={chipStyle(voice[item.key])}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'rest' && <RestTimerPill voice={voice} />}
      {tab === 'interval' && <IntervalTimer voice={voice} />}
      {tab === 'session' && <SessionClock />}
      {tab === 'routine' && <MobilityRoutinePlayer voice={voice} />}
    </section>
  );
};
