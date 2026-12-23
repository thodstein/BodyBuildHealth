import React from 'react';
import { hapticNotify, hapticImpact } from '../../../core/telegram';
import { NativeIcon } from '../../native/NativeIcons';

type Preset = { name: string; work: number; rest: number; rounds: number };

const PRESETS: Preset[] = [
  { name: 'Силовой', work: 180, rest: 180, rounds: 5 },
  { name: 'Гипертрофия', work: 60, rest: 90, rounds: 8 },
  { name: 'Кардио', work: 45, rest: 15, rounds: 12 },
  { name: 'Tabata', work: 20, rest: 10, rounds: 8 },
  { name: 'EMOM', work: 40, rest: 20, rounds: 10 },
  { name: 'AMRAP', work: 300, rest: 0, rounds: 1 },
  { name: 'Drop-сет', work: 45, rest: 10, rounds: 6 },
  { name: 'Выносливость', work: 300, rest: 60, rounds: 4 },
];

interface TimersTabProps {
  initialSettings?: { work: number; rest: number; rounds: number };
}

/** Локальный короткий бип (без CDN — офлайн-АПК). */
function playBeep(freq = 880, ms = 200): void {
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
    g.gain.setValueAtTime(0.16, ctx.currentTime);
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

/** Голосовая подсказка фазы (если браузер/WebView умеет речь). */
function speak(text: string): void {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU';
    u.rate = 1;
    window.speechSynthesis.speak(u);
  } catch {
    /* noop */
  }
}

const RING_RADIUS = 92;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export const TimersTab: React.FC<TimersTabProps> = ({ initialSettings }) => {
  const idPrefix = React.useId();
  const [totalSec, setTotalSec] = React.useState(initialSettings?.work || 60);
  const [restSec, setRestSec] = React.useState(initialSettings?.rest || 30);
  const [rounds, setRounds] = React.useState(initialSettings?.rounds || 3);
  const [isRunning, setIsRunning] = React.useState(false);
  const [soundOn] = React.useState(true);
  const [currentRound, setCurrentRound] = React.useState(0);
  const [phase, setPhase] = React.useState<'work' | 'rest'>('work');
  const [timeLeft, setTimeLeft] = React.useState(0);
  const [settings, setSettings] = React.useState<{ work: number; rest: number; rounds: number }>(() => {
    try {
      const preset = localStorage.getItem('he_timer_presets');
      if (preset) return JSON.parse(preset);
    } catch {}
    try {
      const last = localStorage.getItem('he_timer_last');
      if (last) return JSON.parse(last);
    } catch {}
    return {
      work: initialSettings?.work || 60,
      rest: initialSettings?.rest || 30,
      rounds: initialSettings?.rounds || 3,
    };
  });
  const intervalRef = React.useRef<number | null>(null);
  const warnedRef = React.useRef<number>(0);
  const [roundHistory, setRoundHistory] = React.useState<
    { round: number; phase: 'work' | 'rest'; duration: number; timestamp: string }[]
  >([]);

  React.useEffect(() => {
    try {
      localStorage.setItem('he_timer_presets', JSON.stringify(settings));
      localStorage.setItem('he_timer_last', JSON.stringify(settings));
    } catch {}
  }, [settings, soundOn]);

  const start = () => {
    if (isRunning) return;
    setIsRunning(true);
    warnedRef.current = 0;
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(totalSec);
  };

  const stop = () => {
    setIsRunning(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const reset = () => {
    stop();
    warnedRef.current = 0;
    setCurrentRound(0);
    setPhase('work');
    setTimeLeft(0);
  };

  const skipPhase = () => {
    if (!isRunning) return;
    if (phase === 'work') {
      if (currentRound >= rounds) {
        stop();
        setTimeLeft(0);
        return;
      }
      setPhase('rest');
      warnedRef.current = 0;
      setTimeLeft(restSec);
    } else {
      setPhase('work');
      warnedRef.current = 0;
      setCurrentRound((r) => r + 1);
      setTimeLeft(totalSec);
    }
  };

  const notify = (type: 'complete' | 'warning' | 'phase') => {
    if (type === 'complete') {
      hapticNotify('success');
      if (navigator.vibrate) navigator.vibrate([300, 100, 300]);
      try {
        playBeep(880, 320);
      } catch {}
    } else if (type === 'phase') {
      hapticNotify('success');
      if (navigator.vibrate) navigator.vibrate([150, 50, 150]);
    } else if (type === 'warning' && timeLeft <= 3) {
      hapticImpact('light');
    }
  };

  React.useEffect(() => {
    if (!isRunning) return;
    intervalRef.current = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (phase === 'work') {
            setRoundHistory((h) => [
              ...h,
              {
                round: currentRound,
                phase: 'work',
                duration: totalSec,
                timestamp: new Date().toLocaleTimeString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }),
              },
            ]);
            notify('phase');
            speak('Отдых');
            if (currentRound >= rounds) {
              notify('complete');
              speak('Тренировка завершена');
              setRoundHistory((h) => [
                ...h,
                {
                  round: currentRound,
                  phase: 'rest',
                  duration: 0,
                  timestamp: new Date().toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }),
                },
              ]);
              stop();
              return 0;
            }
            setPhase('rest');
            warnedRef.current = 0;
            return restSec;
          } else {
            setRoundHistory((h) => [
              ...h,
              {
                round: currentRound,
                phase: 'rest',
                duration: restSec,
                timestamp: new Date().toLocaleTimeString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }),
              },
            ]);
            notify('phase');
            speak('Работа');
            setPhase('work');
            setCurrentRound((r) => r + 1);
            return totalSec;
          }
        }
        // Предупреждение — один раз на последние 3 секунды, не каждый тик.
        if (prev <= 4 && warnedRef.current !== prev) {
          warnedRef.current = prev;
          notify('warning');
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
    // timeLeft вне deps: иначе интервал пересоздаётся каждую секунду.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, phase, currentRound, rounds, totalSec, restSec]);

  // Доля прогресса: при нулевом отдыхе (AMRAP) > не делим на 0 — полная шкала работы.
  const phaseLen = phase === 'work' ? Math.max(1, totalSec) : Math.max(1, restSec);
  const pct = timeLeft > 0 ? Math.max(0, Math.min(100, (timeLeft / phaseLen) * 100)) : 0;

  const applyPreset = (preset: Preset) => {
    if (isRunning) return;
    hapticImpact('light');
    setTotalSec(preset.work);
    setRestSec(preset.rest);
    setRounds(preset.rounds);
    setSettings({ work: preset.work, rest: preset.rest, rounds: preset.rounds });
    setTimeLeft(preset.work);
  };

  React.useEffect(() => {
    if (initialSettings && !isRunning) {
      setTotalSec(initialSettings.work);
      setRestSec(initialSettings.rest);
      setRounds(initialSettings.rounds);
      setSettings({
        work: initialSettings.work,
        rest: initialSettings.rest,
        rounds: initialSettings.rounds,
      });
      setTimeLeft(initialSettings.work);
    }
  }, [initialSettings, isRunning]);

  const roundCount = Math.max(1, rounds);
  const isIdle = !isRunning && currentRound === 0;
  const isFinished = !isRunning && currentRound >= roundCount && timeLeft <= 0 && currentRound > 0;
  const isStopped = !isRunning && !isIdle && !isFinished;
  const displaySec = isIdle ? totalSec : timeLeft;
  const displayPct = isIdle ? 100 : pct;
  const phaseState = isIdle || isFinished ? 'ready' : isRunning ? phase : 'stopped';
  const phaseTitle = isRunning
    ? phase === 'work'
      ? 'Работа'
      : 'Отдых'
    : isFinished
      ? 'Готово'
      : isStopped
        ? 'Остановлен'
        : 'Готов';
  const hintText = isRunning
    ? phase === 'work'
      ? currentRound >= roundCount
        ? 'Финальный раунд'
        : `Далее — отдых ${restSec} с`
      : `Далее — работа ${totalSec} с`
    : isFinished
      ? 'Все раунды завершены'
      : isStopped
        ? 'Нажми «Старт», чтобы начать заново'
        : `Цикл — ${formatClock(Math.max(0, roundCount * (totalSec + restSec) - restSec))}`;
  const activePreset =
    PRESETS.find((p) => p.work === totalSec && p.rest === restSec && p.rounds === rounds)?.name ?? null;
  const roundDisplay = isIdle ? 1 : Math.max(1, Math.min(currentRound, roundCount));
  const dashOffset = RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, displayPct / 100)));
  const statusLabel = isRunning ? 'ИДЁТ' : isFinished ? 'ФИНИШ' : isStopped ? 'СТОП' : 'ГОТОВ';

  const fields = [
    {
      key: 'work',
      id: `${idPrefix}-work`,
      label: 'Работа',
      unit: 'с',
      value: totalSec,
      fallback: 60,
      min: 5,
      max: 600,
      onChange: (v: number) => {
        setTotalSec(v);
        setSettings((s) => ({ ...s, work: v }));
      },
    },
    {
      key: 'rest',
      id: `${idPrefix}-rest`,
      label: 'Отдых',
      unit: 'с',
      value: restSec,
      fallback: 30,
      min: 5,
      max: 600,
      onChange: (v: number) => {
        setRestSec(v);
        setSettings((s) => ({ ...s, rest: v }));
      },
    },
    {
      key: 'rounds',
      id: `${idPrefix}-rounds`,
      label: 'Раунды',
      unit: '',
      value: rounds,
      fallback: 3,
      min: 1,
      max: 20,
      onChange: (v: number) => {
        setRounds(v);
        setSettings((s) => ({ ...s, rounds: v }));
      },
    },
  ];

  return (
    <div className="train-timers">
      <section className="tt-hero" data-phase={phaseState} aria-label="Интервальный таймер">
        <header className="tt-hero__top">
          <div>
            <div className="tt-eyebrow">Интервальный таймер</div>
            <div className="tt-phase">
              <span className="tt-phase__dot" aria-hidden="true" />
              <span>{phaseTitle}</span>
              <span className="tt-phase__round">
                Раунд {roundDisplay} / {roundCount}
              </span>
            </div>
          </div>
          <span className="tt-status" data-live={isRunning ? 'true' : 'false'}>
            {statusLabel}
          </span>
        </header>

        <div className="tt-dial">
          <svg className="tt-dial__ring" viewBox="0 0 212 212" aria-hidden="true">
            <circle className="tt-dial__track" cx="106" cy="106" r={RING_RADIUS} />
            <circle
              className="tt-dial__progress"
              cx="106"
              cy="106"
              r={RING_RADIUS}
              strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 106 106)"
            />
          </svg>
          <div className="tt-dial__center">
            <div className="tt-time" role="timer" aria-label={`${phaseTitle}: ${formatClock(displaySec)}`}>
              {formatClock(displaySec)}
            </div>
            <div className="tt-hint">{hintText}</div>
          </div>
        </div>

        <div className="tt-pips" aria-hidden="true">
          {Array.from({ length: roundCount }, (_, i) => {
            const n = i + 1;
            const state = isIdle
              ? 'upcoming'
              : isFinished
                ? 'done'
                : n < roundDisplay
                  ? 'done'
                  : n === roundDisplay
                    ? 'active'
                    : 'upcoming';
            return <span key={n} className="tt-pip" data-state={state} />;
          })}
        </div>

        <footer className="tt-hero__foot">
          <span>
            {totalSec} с работа · {restSec} с отдых
          </span>
          <span>{activePreset ? `Пресет: ${activePreset}` : 'Свои параметры'}</span>
        </footer>
      </section>

      <section className="tt-panel" aria-label="Быстрый старт">
        <div className="tt-section-head">
          <h3 className="tt-section-title">Быстрый старт</h3>
          <span className="tt-section-note">{activePreset ?? 'Свой режим'}</span>
        </div>
        <div className="tt-presets" role="group" aria-label="Пресеты таймера">
          {PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className="tt-preset"
              aria-pressed={activePreset === preset.name}
              onClick={() => applyPreset(preset)}
              disabled={isRunning}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </section>

      <div className="tt-controls">
        {!isRunning ? (
          <button type="button" className="tt-btn tt-btn--primary" onClick={start}>
            <NativeIcon name="play" size={16} /> Старт
          </button>
        ) : (
          <button type="button" className="tt-btn tt-btn--stop" onClick={stop}>
            <NativeIcon name="pause" size={16} /> Стоп
          </button>
        )}
        <div className="tt-controls__secondary">
          <button type="button" className="tt-btn tt-btn--ghost" onClick={skipPhase} disabled={!isRunning}>
            <span aria-hidden="true">⏭</span> Пропустить
          </button>
          <button type="button" className="tt-btn tt-btn--ghost" onClick={reset}>
            <span aria-hidden="true">↺</span> Сброс
          </button>
          <button
            type="button"
            className="tt-btn tt-btn--soft"
            onClick={() => {
              hapticImpact('light');
              setTimeLeft((v) => v + 30);
            }}
            disabled={!isRunning}
            aria-label="Плюс 30 секунд"
          >
            +30 с
          </button>
        </div>
      </div>

      <section className="tt-panel" aria-label="Настройка интервалов">
        <div className="tt-section-head">
          <h3 className="tt-section-title">Настройка интервалов</h3>
          {isRunning && <span className="tt-section-note">Недоступно во время работы</span>}
        </div>
        <div className="tt-fields">
          {fields.map((f) => (
            <div key={f.key} className="tt-field">
              <label className="tt-field__label" htmlFor={f.id}>
                <span>{f.label}</span>
                {f.unit && <span>{f.unit}</span>}
              </label>
              <input
                id={f.id}
                className="tt-input"
                type="number"
                inputMode="numeric"
                min={f.min}
                max={f.max}
                value={f.value || ''}
                disabled={isRunning}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => f.onChange(parseInt(e.target.value, 10) || f.fallback)}
              />
            </div>
          ))}
        </div>
      </section>

      {roundHistory.length > 0 && (
        <section className="tt-panel tt-history" aria-label="История раундов">
          <div className="tt-section-head">
            <h3 className="tt-section-title">История раундов</h3>
            <div className="tt-history__meta">
              <span className="tt-count">{roundHistory.length}</span>
              <button type="button" className="tt-link" onClick={() => setRoundHistory([])}>
                Очистить
              </button>
            </div>
          </div>
          <div className="tt-log">
            {roundHistory.map((r, i) => (
              <div key={i} className="tt-log__row" data-phase={r.phase}>
                <span className="tt-log__dot" aria-hidden="true" />
                <span className="tt-log__round">Раунд {r.round}</span>
                <span className="tt-log__phase">{r.phase === 'work' ? 'Работа' : 'Отдых'}</span>
                <span className="tt-log__dur">{r.duration} с</span>
                <span className="tt-log__time">{r.timestamp}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
