/** TempoPacerV2.tsx — живой темпо-пейсер студии (E-07).
 *
 * Только представление и таймеры: фазы приходят пропсами (структурный
 * TempoPhases, совместимый с TempoPhase из rep-tempo.engine.ts). Секундный
 * таймер ведёт фазу/остаток/повтор, метроном тикает по BPM отдельно, звук и
 * вибрация выключены по умолчанию. AudioContext/navigator.vibrate опциональны:
 * их отсутствие или ошибка не ломают пейсер.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Field, Note, StageTitle, Stepper, StudioWorkbench, Worksheet } from './StudioKit';
import './TrainingStudio.css';
import './StudioExerciseExtras.css';

export interface TempoPhases {
  eccentric: number;
  bottomPause: number;
  concentric: number;
  topPause: number;
}

export type TempoPacerPhase = keyof TempoPhases;

const PHASE_ORDER: TempoPacerPhase[] = ['eccentric', 'bottomPause', 'concentric', 'topPause'];

const PHASE_LABEL_RU: Record<TempoPacerPhase, string> = {
  eccentric: 'Эксцентрика',
  bottomPause: 'Пауза внизу',
  concentric: 'Концентрика',
  topPause: 'Пауза вверху',
};

const PHASE_SHORT_RU: Record<TempoPacerPhase, string> = {
  eccentric: 'Эксц.',
  bottomPause: 'Низ',
  concentric: 'Конц.',
  topPause: 'Верх',
};

/**
 * Частоты фазовых звуковых подсказок (Гц) — UI-ориентир для слуха, не наука.
 * 4 разных тона на 4 фазы; совпадают со старым метрономом TempoTab.
 */
export const PHASE_TONE_HZ: Record<TempoPacerPhase, number> = {
  eccentric: 330,
  bottomPause: 262,
  concentric: 587,
  topPause: 440,
};

export const PHASE_TONE_SECONDS = 0.12;

export function toneHzForPhase(phase: TempoPacerPhase): number {
  return PHASE_TONE_HZ[phase];
}

function normDur(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

export function normalizeTempoPhases(phases: TempoPhases): TempoPhases {
  return {
    eccentric: normDur(phases?.eccentric),
    bottomPause: normDur(phases?.bottomPause),
    concentric: normDur(phases?.concentric),
    topPause: normDur(phases?.topPause),
  };
}

/** Длительность одного повтора в секундах; все нули/мусор → 0. */
export function tempoCycleSeconds(phases: TempoPhases): number {
  const p = normalizeTempoPhases(phases);
  const total = p.eccentric + p.bottomPause + p.concentric + p.topPause;
  return total > 0 ? total : 0;
}

/** Состояние пейсера на секунде `second` от старта (нулевые фазы пропускаются). */
export function phaseAtSecond(
  phases: TempoPhases,
  second: number,
): { phase: TempoPacerPhase; left: number; rep: number } | null {
  const p = normalizeTempoPhases(phases);
  const cycle = p.eccentric + p.bottomPause + p.concentric + p.topPause;
  if (cycle <= 0) return null;
  const sec = typeof second === 'number' && Number.isFinite(second) && second > 0 ? second : 0;
  const repZero = Math.floor(sec / cycle);
  const inRep = sec - repZero * cycle;
  let acc = 0;
  for (const phase of PHASE_ORDER) {
    const dur = p[phase];
    if (dur <= 0) continue;
    if (inRep < acc + dur) {
      const left = Math.max(0, Math.round((acc + dur - inRep) * 1000) / 1000);
      return { phase, left, rep: repZero + 1 };
    }
    acc += dur;
  }
  const first = PHASE_ORDER.find((k) => p[k] > 0);
  if (!first) return null;
  return { phase: first, left: p[first], rep: repZero + 1 };
}

function clampBpm(v: number | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 60;
  return Math.max(40, Math.min(200, Math.round(v)));
}

function fmtSecs(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  const raw = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  return raw;
}

interface OscillatorLike {
  type?: string;
  frequency?: { value: number };
  connect: (node: unknown) => void;
  disconnect?: () => void;
  start: () => void;
  stop: (when?: number) => void;
  onended?: ((ev?: unknown) => void) | null;
}

interface GainLike {
  gain?: { value: number };
  connect: (node: unknown) => void;
  disconnect?: () => void;
}

interface AudioContextLike {
  currentTime?: number;
  destination?: unknown;
  state?: string;
  resume?: () => unknown;
  createOscillator?: () => OscillatorLike;
  createGain?: () => GainLike;
  close?: () => unknown;
}

type ToneOptions = { type?: string; gain?: number; duration?: number };

interface ActiveTone {
  osc: OscillatorLike;
  cleanup: () => void;
}

/** Конструктор AudioContext из окружения; вне браузера/в тестах без мока — null. */
function audioCtorFromEnv(): (new () => AudioContextLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
  // Гард: если AudioContext нигде не определён — звука нет, пейсер работает молча.
  if (
    typeof AudioContext === 'undefined' &&
    typeof w.AudioContext !== 'function' &&
    typeof w.webkitAudioContext !== 'function'
  ) {
    return null;
  }
  const Ctor =
    (typeof AudioContext !== 'undefined' ? AudioContext : undefined) ?? w.AudioContext ?? w.webkitAudioContext;
  return typeof Ctor === 'function' ? (Ctor as new () => AudioContextLike) : null;
}

export const TempoPacerV2: React.FC<{
  phases: TempoPhases;
  reps?: number;
  bpm?: number;
  soundEnabled?: boolean;
  vibrateEnabled?: boolean;
  onStop?: () => void;
}> = ({ phases, reps, bpm: bpmProp, soundEnabled = false, vibrateEnabled = false, onStop }) => {
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sound, setSound] = useState<boolean>(Boolean(soundEnabled));
  const [vibrate, setVibrate] = useState<boolean>(Boolean(vibrateEnabled));
  const [bpm, setBpm] = useState<number>(() => clampBpm(bpmProp));

  const audioCtxRef = useRef<AudioContextLike | null>(null);
  const activeTonesRef = useRef<Set<ActiveTone>>(new Set());
  const lastVibeRef = useRef<string>('');
  const lastToneRef = useRef<string>('');
  const onStopRef = useRef(onStop);

  const resumeContext = (ctx: AudioContextLike) => {
    try {
      const res = ctx.resume?.();
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        void (res as Promise<unknown>).catch(() => {});
      }
    } catch {
      /* resume может быть запрещён политикой автозапуска — пейсер не падает */
    }
  };

  const ensureAudio = (): AudioContextLike | null => {
    try {
      let ctx = audioCtxRef.current;
      if (ctx) {
        // Контекст мог остаться suspended после клика/возврата вкладки.
        if (ctx.state === 'suspended') resumeContext(ctx);
        return ctx;
      }
      const Ctor = audioCtorFromEnv();
      if (!Ctor) return null;
      ctx = new Ctor();
      audioCtxRef.current = ctx;
      // Созданный после клика контекст в autoplay-политике сначала suspended.
      resumeContext(ctx);
      return ctx;
    } catch {
      return null;
    }
  };

  const disconnectActiveTones = () => {
    for (const tone of Array.from(activeTonesRef.current)) {
      try {
        tone.osc.stop();
      } catch {
        /* уже остановлен/закрыт */
      }
      tone.cleanup();
    }
    activeTonesRef.current.clear();
  };

  // Короткий тон заданной частоты: ноды отключаются по onended и при стопе/финише/unmount.
  const playTone = (freq: number, opts: ToneOptions = {}): void => {
    try {
      const ctx = ensureAudio();
      if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      if (!osc || !gain) return;
      try {
        osc.type = opts.type ?? 'sine';
      } catch {
        /* ignore */
      }
      try {
        if (osc.frequency) osc.frequency.value = freq;
      } catch {
        /* ignore */
      }
      try {
        if (gain.gain) gain.gain.value = opts.gain ?? 0.08;
      } catch {
        /* ignore */
      }
      let done = false;
      const entry: ActiveTone = {
        osc,
        cleanup: () => {
          if (done) return;
          done = true;
          activeTonesRef.current.delete(entry);
          try {
            osc.disconnect?.();
          } catch {
            /* ignore */
          }
          try {
            gain.disconnect?.();
          } catch {
            /* ignore */
          }
        },
      };
      try {
        osc.onended = () => entry.cleanup();
      } catch {
        /* некоторые mock-осцилляторы не дают присвоить onended */
      }
      activeTonesRef.current.add(entry);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop((ctx.currentTime || 0) + (opts.duration ?? PHASE_TONE_SECONDS));
    } catch {
      /* звук недоступен — пейсер продолжает работать */
    }
  };

  const closeAudio = () => {
    disconnectActiveTones();
    try {
      const ctx = audioCtxRef.current;
      if (ctx && typeof ctx.close === 'function') void ctx.close();
    } catch {
      /* ignore */
    }
    audioCtxRef.current = null;
  };

  useEffect(() => {
    onStopRef.current = onStop;
  }, [onStop]);

  useEffect(() => {
    setSound(Boolean(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    setVibrate(Boolean(vibrateEnabled));
  }, [vibrateEnabled]);

  useEffect(() => {
    if (bpmProp != null) setBpm(clampBpm(bpmProp));
  }, [bpmProp]);

  const normalized = useMemo(() => normalizeTempoPhases(phases), [phases]);
  const cycle = tempoCycleSeconds(phases);
  const totalReps = typeof reps === 'number' && Number.isFinite(reps) ? Math.max(0, Math.floor(reps)) : null;
  const totalSeconds = totalReps != null && cycle > 0 ? cycle * totalReps : null;
  const canRun = cycle > 0 && (totalReps == null || totalReps > 0);

  const shownSec = totalSeconds != null && elapsedSec >= totalSeconds ? 0 : elapsedSec;
  const current = phaseAtSecond(phases, shownSec);
  const displayRep = current && totalReps != null ? Math.min(current.rep, Math.max(1, totalReps)) : (current?.rep ?? 1);
  const phaseSig = current ? `${current.rep}:${current.phase}` : '';

  // Секундный шаг пейсера.
  useEffect(() => {
    if (!running || cycle <= 0) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, cycle]);

  // Остановка по достижении заданного числа повторов.
  useEffect(() => {
    if (!running) return;
    if (totalSeconds != null && elapsedSec >= totalSeconds) {
      setRunning(false);
      setElapsedSec(0);
      lastVibeRef.current = '';
      lastToneRef.current = '';
      closeAudio();
      onStopRef.current?.();
    }
  }, [running, elapsedSec, totalSeconds]);

  // Если во время работы темп обнулили — останавливаемся без звука.
  useEffect(() => {
    if (running && cycle <= 0) {
      setRunning(false);
      setElapsedSec(0);
      lastVibeRef.current = '';
      lastToneRef.current = '';
      closeAudio();
    }
  }, [running, cycle]);

  // Метроном: отдельный тик по BPM, только при включённом звуке.
  useEffect(() => {
    if (!running || !sound) return;
    const intervalMs = Math.max(50, Math.round(60000 / clampBpm(bpm)));
    const tick = () => {
      playTone(880, { type: 'square', gain: 0.05, duration: 0.04 });
    };
    tick();
    const id = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(id);
  }, [running, sound, bpm]);

  const reachedEnd = running && totalSeconds != null && elapsedSec >= totalSeconds;

  // Фазовая подсказка: короткий тон на смене фазы (у каждой фазы своя частота),
  // только при включённом звуке (по умолчанию выключен).
  useEffect(() => {
    if (!running || !sound || !current || reachedEnd) {
      if (!running) lastToneRef.current = '';
      return;
    }
    if (lastToneRef.current === phaseSig) return;
    lastToneRef.current = phaseSig;
    playTone(toneHzForPhase(current.phase), { type: 'sine', gain: 0.08, duration: PHASE_TONE_SECONDS });
  }, [running, sound, current, phaseSig, reachedEnd]);

  // Вибрация на смене фазы/повтора, только при включённой опции.
  useEffect(() => {
    if (!running || !vibrate || !current || reachedEnd) {
      if (!running) lastVibeRef.current = '';
      return;
    }
    if (lastVibeRef.current === phaseSig) return;
    lastVibeRef.current = phaseSig;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(30);
      }
    } catch {
      /* вибрация недоступна */
    }
  }, [running, vibrate, current, phaseSig, reachedEnd]);

  // Закрытие аудиоконтекста при размонтировании.
  useEffect(
    () => () => {
      closeAudio();
    },
    [],
  );

  const handleStart = () => {
    if (!canRun) return;
    lastVibeRef.current = '';
    lastToneRef.current = '';
    setElapsedSec(0);
    setRunning(true);
  };

  const handleStop = () => {
    setRunning(false);
    setElapsedSec(0);
    lastVibeRef.current = '';
    lastToneRef.current = '';
    closeAudio();
    onStopRef.current?.();
  };

  const moveBpm = (v: number) => setBpm(clampBpm(v));

  return (
    <StudioWorkbench className="tstudio-exercise-tempo">
      <StageTitle
        title="Темпо-пейсер"
        hint="Фазы повтора по секундам: эксцентрика, пауза внизу, концентрика, пауза вверху."
      />

      <Worksheet label="Фазы" desc={cycle > 0 ? `Цикл повтора: ${fmtSecs(cycle)} с` : 'Темп не задан'}>
        {current ? (
          <div className="tstudio-exercise-tempo-display" aria-live="polite">
            <div className="tstudio-exercise-tempo-phase" data-phase={current.phase}>
              <span className="tstudio-exercise-tempo-k">Текущая фаза</span>
              <span className="tstudio-exercise-tempo-phase-name">{PHASE_LABEL_RU[current.phase]}</span>
            </div>
            <div className="tstudio-exercise-tempo-left">
              <span className="tstudio-exercise-tempo-k">Осталось</span>
              <span className="tstudio-exercise-tempo-left-v">{`${fmtSecs(current.left)} с`}</span>
            </div>
            <div className="tstudio-exercise-tempo-rep">
              <span className="tstudio-exercise-tempo-k">Счётчик</span>
              <span className="tstudio-exercise-tempo-rep-v">
                {`Повтор ${displayRep}${totalReps != null ? ` из ${totalReps}` : ''}`}
              </span>
            </div>
          </div>
        ) : (
          <p className="tstudio-exercise-none">Темп не задан: все фазы равны нулю.</p>
        )}

        {cycle > 0 ? (
          <ol className="tstudio-exercise-tempo-lane" aria-label="Порядок фаз">
            {PHASE_ORDER.filter((k) => normalized[k] > 0).map((k) => (
              <li
                key={k}
                className="tstudio-exercise-tempo-chip"
                data-active={current?.phase === k ? 'true' : undefined}
              >
                {PHASE_SHORT_RU[k]}
              </li>
            ))}
          </ol>
        ) : null}

        <div className="tstudio-exercise-tempo-controls">
          <button
            type="button"
            className="tstudio-btn tstudio-exercise-tempo-start"
            data-kind={running ? undefined : 'primary'}
            onClick={running ? handleStop : handleStart}
            disabled={!running && !canRun}
          >
            {running ? 'Стоп' : 'Старт'}
          </button>
          <button
            type="button"
            className="tstudio-exercise-toggle"
            aria-pressed={sound}
            onClick={() => setSound((v) => !v)}
          >
            Звук
          </button>
          <button
            type="button"
            className="tstudio-exercise-toggle"
            aria-pressed={vibrate}
            onClick={() => setVibrate((v) => !v)}
          >
            Вибрация
          </button>
        </div>
      </Worksheet>

      <Worksheet label="Метроном" desc="Звуковой ориентир, отдельно от фаз повтора">
        <Field label="Метроном, BPM" hint="40–200; тик не зависит от фаз">
          <Stepper label="BPM" value={bpm} onChange={moveBpm} min={40} max={200} step={1} unit="уд/мин" />
        </Field>
        <Note>Звук и вибрация выключены по умолчанию</Note>
        <p className="tstudio-small tstudio-muted" data-testid="tempo-tone-legend" style={{ margin: '6px 0 0' }}>
          Звук: фаза = тон (UI-ориентир, не норма) — эксц. {PHASE_TONE_HZ.eccentric} Гц · низ{' '}
          {PHASE_TONE_HZ.bottomPause} Гц · конц. {PHASE_TONE_HZ.concentric} Гц · верх {PHASE_TONE_HZ.topPause} Гц
        </p>
      </Worksheet>
    </StudioWorkbench>
  );
};

export default TempoPacerV2;
