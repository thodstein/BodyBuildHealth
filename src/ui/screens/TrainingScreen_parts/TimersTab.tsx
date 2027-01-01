import React from 'react';
import { hapticNotify, hapticImpact } from '../../../core/telegram';
import { NativeIcon } from '../../native/NativeIcons';
import { ruCount, type RuPluralForms } from '../../../engines/ru-plural';
import {
  MAX_TIMER_PRESETS,
  buildTimerStages,
  deleteTimerPreset,
  exportTimerPresetsJson,
  importTimerPresetsJson,
  listTimerPresets,
  saveTimerPreset,
  timerPresetTotalSec,
  type TimerPreset,
  type TimerStage,
  type TimerStageColor,
} from '../../../engines/studios/timer-presets.engine';
import {
  buildCountPhrase,
  buildPhaseAnnouncement,
  loadTimerVoiceSettings,
  saveTimerVoiceSettings,
  timerVoiceEnabled,
  type TimerVoiceSettings,
} from '../../../engines/studios/timer-voice.engine';
import {
  MAX_TIMER_WORKOUTS,
  buildWorkoutFromPresets,
  deleteTimerWorkout,
  listTimerWorkouts,
  saveTimerWorkout,
  timerWorkoutBlockAt,
  timerWorkoutTotalSec,
  type TimerWorkout,
  type TimerWorkoutPosition,
} from '../../../engines/studios/timer-workout.engine';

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

/** Голосовая фраза таймера: нет API/ошибка — тихо пропускаем. */
function speakTimerText(text: string): void {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return;
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (typeof SpeechSynthesisUtterance === 'undefined') return;
    const synth = window.speechSynthesis;
    if (!synth || typeof synth.speak !== 'function') return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'ru-RU';
    u.rate = 1;
    if (typeof synth.cancel === 'function') synth.cancel();
    synth.speak(u);
  } catch {
    /* noop */
  }
}

function cancelSpeech(): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth && typeof synth.cancel === 'function') synth.cancel();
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

const RU_ROUNDS: RuPluralForms = ['раунд', 'раунда', 'раундов'];
const RU_STAGES: RuPluralForms = ['этап', 'этапа', 'этапов'];

/** Цвет этапа пресета — только токены темы (без сырых hex). */
function stageColorVar(color?: TimerStageColor): string {
  switch (color) {
    case 'info':
      return 'var(--info)';
    case 'warn':
      return 'var(--warning)';
    case 'danger':
      return 'var(--danger)';
    case 'dim':
      return 'var(--text-dim)';
    case 'accent':
    default:
      return 'var(--accent)';
  }
}

const RU_BLOCKS: RuPluralForms = ['блок', 'блока', 'блоков'];

const VOICE_TOGGLES: Array<{ key: keyof TimerVoiceSettings; label: string; toggle: string }> = [
  { key: 'enabled', label: 'Голос (TTS)', toggle: 'voice-enabled' },
  { key: 'announcePhases', label: 'Объявлять фазы', toggle: 'voice-phases' },
  { key: 'countReps', label: 'Считать повторы', toggle: 'voice-reps' },
];

type WorkoutPlayerStatus = 'idle' | 'running' | 'paused' | 'done';

const WORKOUT_PLAYER_STATUS_RU: Record<WorkoutPlayerStatus, string> = {
  idle: 'Готов',
  running: 'Идёт',
  paused: 'Пауза',
  done: 'Готово',
};

type StageVoiceKind = 'work' | 'rest' | 'prepare' | 'cooldown';

function voiceKindForStage(stage: TimerStage | null | undefined): StageVoiceKind {
  if (!stage) return 'work';
  if (stage.kind === 'rest') return 'rest';
  if (stage.kind === 'prepare') return 'prepare';
  if (stage.kind === 'cooldown') return 'cooldown';
  return 'work';
}

/** Плеер последовательности блоков тренировки из таймеров. */
const TimerWorkoutPlayer: React.FC<{
  workout: TimerWorkout;
  voice: TimerVoiceSettings;
  onClose: () => void;
}> = ({ workout, voice, onClose }) => {
  const total = React.useMemo(() => timerWorkoutTotalSec(workout), [workout]);
  const [status, setStatus] = React.useState<WorkoutPlayerStatus>('idle');
  const [elapsed, setElapsed] = React.useState(0);
  const lastKeyRef = React.useRef('');
  const lastPosRef = React.useRef<TimerWorkoutPosition | null>(null);
  const pos = timerWorkoutBlockAt(workout, elapsed);
  const doneNow = total > 0 && elapsed >= total;
  const done = status === 'done' || doneNow;
  const block = workout.blocks[pos.blockIndex] ?? null;
  const stage = pos.stage;
  const remaining = done ? 0 : Math.max(0, Math.ceil(pos.remainingSec));
  const pct = total > 0 ? Math.max(0, Math.min(100, (Math.min(elapsed, total) / total) * 100)) : 0;
  const blockCount = Math.max(1, workout.blocks.length);
  const stageCount = Math.max(1, block?.stages.length ?? 1);

  React.useEffect(() => {
    if (status !== 'running') return;
    const id = window.setInterval(() => {
      setElapsed((prev) => Math.min(total, prev + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, total]);

  React.useEffect(() => {
    if (status === 'running' && (total <= 0 || elapsed >= total)) {
      setStatus('done');
    }
  }, [status, elapsed, total]);

  React.useEffect(() => {
    if (status !== 'running') return;
    const finished = total <= 0 || elapsed >= total;
    const key = finished ? '__done__' : `${pos.blockIndex}:${pos.stageIndex}`;
    if (lastKeyRef.current === key) return;
    const prev = lastPosRef.current;
    const parts: string[] = [];
    if (timerVoiceEnabled(voice)) {
      if (prev && prev.stage && prev.stage.kind === 'work' && voice.countReps) {
        const prevBlock = workout.blocks[prev.blockIndex];
        const completed = prevBlock
          ? prevBlock.stages.slice(0, prev.stageIndex + 1).filter((item) => item.kind === 'work').length
          : 0;
        if (completed > 0) parts.push(buildCountPhrase(completed));
      }
      if (voice.announcePhases) {
        if (finished) {
          parts.push(buildPhaseAnnouncement('done'));
        } else {
          parts.push(buildPhaseAnnouncement(voiceKindForStage(stage), stage?.label, { includeLabel: true }));
        }
      }
    }
    lastKeyRef.current = key;
    lastPosRef.current = finished ? null : pos;
    if (parts.length > 0) speakTimerText(parts.join('. '));
  }, [status, elapsed, total, pos, voice, workout, stage]);

  const voiceEnabledRef = React.useRef(voice.enabled);
  voiceEnabledRef.current = voice.enabled;

  React.useEffect(
    () => () => {
      if (voiceEnabledRef.current) cancelSpeech();
    },
    [],
  );

  const startFresh = () => {
    lastKeyRef.current = '';
    lastPosRef.current = null;
    setElapsed(0);
    setStatus('running');
  };

  const handleToggle = () => {
    hapticImpact('light');
    if (status === 'running') {
      setStatus('paused');
      return;
    }
    if (status === 'paused') {
      setStatus('running');
      return;
    }
    startFresh();
  };

  const handleSkip = () => {
    hapticImpact('light');
    if ((status !== 'running' && status !== 'paused') || total <= 0) return;
    const next = Math.min(total, elapsed + Math.max(0, pos.remainingSec));
    setElapsed(next <= elapsed ? total : next);
  };

  const handleStop = () => {
    hapticImpact('light');
    if (voice.enabled) cancelSpeech();
    lastKeyRef.current = '';
    lastPosRef.current = null;
    setElapsed(0);
    setStatus('idle');
  };

  const handleClose = () => {
    if (voice.enabled) cancelSpeech();
    onClose();
  };

  const stageTitle = done ? 'Тренировка завершена' : stage?.label || (stage?.kind === 'rest' ? 'Отдых' : 'Работа');
  const toggleLabel =
    status === 'running' ? 'Пауза' : status === 'paused' ? 'Продолжить' : status === 'done' ? 'Заново' : 'Старт';

  return (
    <div
      className="tt-panel"
      data-workout-player="1"
      data-workout-status={status}
      data-workout-block={pos.blockIndex}
      data-workout-stage={pos.stageIndex}
      role="region"
      aria-label={`Плеер тренировки ${workout.name}`}
      style={{ display: 'grid', gap: 10, borderColor: 'var(--tt-panel-border)' }}
    >
      <div className="tt-section-head" style={{ margin: 0 }}>
        <h3 className="tt-section-title">Плеер: {workout.name}</h3>
        <span className="tt-status" data-live={status === 'running' ? 'true' : 'false'}>
          {WORKOUT_PLAYER_STATUS_RU[status]}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--text)', fontWeight: 700 }}>
          Блок {Math.min(pos.blockIndex + 1, blockCount)} / {blockCount}
          {block ? ` · ${block.name}` : ''}
        </span>
        <span className="tt-section-note">
          Этап {Math.min(pos.stageIndex + 1, stageCount)} / {stageCount}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ color: 'var(--text-dim)', fontWeight: 700 }}>{stageTitle}</span>
        <span
          role="timer"
          aria-label={`Осталось ${formatClock(remaining)}`}
          style={{ fontSize: 34, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--accent)' }}
        >
          {formatClock(remaining)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Прогресс тренировки"
        style={{ height: 6, borderRadius: 999, background: 'var(--border-subtle)', overflow: 'hidden' }}
      >
        <div
          style={{
            width: `${Math.round(pct)}%`,
            height: '100%',
            background: 'var(--accent)',
            transition: 'width 0.35s linear',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="tt-btn tt-btn--primary"
          data-act="workout-player-toggle"
          onClick={handleToggle}
          disabled={total <= 0}
          style={{ minHeight: 44 }}
        >
          {toggleLabel}
        </button>
        <button
          type="button"
          className="tt-btn tt-btn--ghost"
          data-act="workout-player-skip"
          onClick={handleSkip}
          disabled={status === 'idle' || status === 'done' || total <= 0}
          style={{ minHeight: 44 }}
        >
          Пропустить
        </button>
        <button
          type="button"
          className="tt-btn tt-btn--soft"
          data-act="workout-player-stop"
          onClick={handleStop}
          disabled={status === 'idle' && elapsed === 0}
          style={{ minHeight: 44 }}
        >
          Стоп
        </button>
        <button
          type="button"
          className="tt-btn tt-btn--ghost"
          data-act="workout-player-close"
          onClick={handleClose}
          style={{ minHeight: 44 }}
        >
          Закрыть
        </button>
      </div>
      <span className="tt-section-note">
        Всего {formatClock(total)} · пройдено {formatClock(Math.min(elapsed, total))}
      </span>
    </div>
  );
};

export const TimersTab: React.FC<TimersTabProps> = ({ initialSettings }) => {
  const idPrefix = React.useId();
  const [totalSec, setTotalSec] = React.useState(initialSettings?.work || 60);
  const [restSec, setRestSec] = React.useState(initialSettings?.rest || 30);
  const [rounds, setRounds] = React.useState(initialSettings?.rounds || 3);
  const [isRunning, setIsRunning] = React.useState(false);
  const [soundOn, setSoundOn] = React.useState(true);
  const [vibrateOn, setVibrateOn] = React.useState(true);
  const [userPresets, setUserPresets] = React.useState<TimerPreset[]>(() => listTimerPresets());
  const [presetName, setPresetName] = React.useState('');
  const [presetJson, setPresetJson] = React.useState('');
  const [presetMsg, setPresetMsg] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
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
  const [voice, setVoice] = React.useState<TimerVoiceSettings>(() => loadTimerVoiceSettings());
  const [timerWorkouts, setTimerWorkouts] = React.useState<TimerWorkout[]>(() => listTimerWorkouts());
  const [workoutPresetIds, setWorkoutPresetIds] = React.useState<string[]>([]);
  const [workoutName, setWorkoutName] = React.useState('');
  const [workoutDraft, setWorkoutDraft] = React.useState<TimerWorkout | null>(null);
  const [activeWorkout, setActiveWorkout] = React.useState<TimerWorkout | null>(null);
  const [playerRunKey, setPlayerRunKey] = React.useState(0);
  const [workoutMsg, setWorkoutMsg] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  React.useEffect(() => {
    try {
      localStorage.setItem('he_timer_presets', JSON.stringify(settings));
      localStorage.setItem('he_timer_last', JSON.stringify(settings));
    } catch {}
  }, [settings, soundOn]);

  const toggleVoice = (key: keyof TimerVoiceSettings) => {
    hapticImpact('light');
    const next: TimerVoiceSettings = { ...voice, [key]: !voice[key] };
    const wasSpeaking = voice.enabled && (voice.announcePhases || voice.countReps);
    const canSpeak = next.enabled && (next.announcePhases || next.countReps);
    setVoice(next);
    saveTimerVoiceSettings(next);
    if (wasSpeaking && !canSpeak) cancelSpeech();
  };

  const speakTimerVoice = (count: number | null, phaseKind: 'work' | 'rest' | 'done' | null): void => {
    if (!timerVoiceEnabled(voice)) return;
    const parts: string[] = [];
    if (typeof count === 'number' && count > 0 && voice.countReps) parts.push(buildCountPhrase(count));
    if (phaseKind && voice.announcePhases) parts.push(buildPhaseAnnouncement(phaseKind));
    if (parts.length > 0) speakTimerText(parts.join('. '));
  };

  const start = () => {
    if (isRunning) return;
    setIsRunning(true);
    warnedRef.current = 0;
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(totalSec);
    speakTimerVoice(null, 'work');
  };

  const stop = () => {
    setIsRunning(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const reset = () => {
    if (voice.enabled) cancelSpeech();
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
        speakTimerVoice(currentRound, 'done');
        stop();
        setTimeLeft(0);
        return;
      }
      speakTimerVoice(currentRound, 'rest');
      setPhase('rest');
      warnedRef.current = 0;
      setTimeLeft(restSec);
    } else {
      speakTimerVoice(null, 'work');
      setPhase('work');
      warnedRef.current = 0;
      setCurrentRound((r) => r + 1);
      setTimeLeft(totalSec);
    }
  };

  const notify = (type: 'complete' | 'warning' | 'phase') => {
    const buzz = (pattern: number[]) => {
      if (!vibrateOn) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    };
    if (type === 'complete') {
      hapticNotify('success');
      buzz([300, 100, 300]);
      if (soundOn) {
        try {
          playBeep(880, 320);
        } catch {
          /* noop */
        }
      }
    } else if (type === 'phase') {
      hapticNotify('success');
      buzz([150, 50, 150]);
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
            if (currentRound >= rounds) {
              notify('complete');
              speakTimerVoice(currentRound, 'done');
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
            speakTimerVoice(currentRound, 'rest');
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
            speakTimerVoice(null, 'work');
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
  }, [isRunning, phase, currentRound, rounds, totalSec, restSec, soundOn, vibrateOn, voice]);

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

  const applyUserPreset = (preset: TimerPreset) => {
    if (isRunning) return;
    hapticImpact('light');
    const presetRounds = preset.rounds ?? 1;
    setTotalSec(preset.workSec);
    setRestSec(preset.restSec);
    setRounds(presetRounds);
    setSettings({ work: preset.workSec, rest: preset.restSec, rounds: presetRounds });
    setTimeLeft(preset.workSec);
    if (typeof preset.sound === 'boolean') setSoundOn(preset.sound);
    if (typeof preset.vibrate === 'boolean') setVibrateOn(preset.vibrate);
    setPresetMsg({ tone: 'ok', text: `Загружен пресет «${preset.name}»` });
  };

  const handleSavePreset = () => {
    const name = presetName.trim();
    if (!name) {
      setPresetMsg({ tone: 'error', text: 'Введите название пресета' });
      return;
    }
    const workSec = Math.min(3600, Math.max(1, Math.round(totalSec)));
    const restValue = Math.min(3600, Math.max(1, Math.round(restSec)));
    const roundsValue = Math.min(100, Math.max(1, Math.round(rounds)));
    try {
      saveTimerPreset({
        name,
        workSec,
        restSec: restValue,
        rounds: roundsValue,
        stages: [
          { label: 'Работа', durationSec: workSec, color: 'accent', kind: 'work' },
          { label: 'Отдых', durationSec: restValue, color: 'dim', kind: 'rest' },
        ],
        sound: soundOn,
        vibrate: vibrateOn,
      });
      setUserPresets(listTimerPresets());
      setPresetName('');
      setPresetMsg({ tone: 'ok', text: `Пресет «${name}» сохранён` });
    } catch (error) {
      setPresetMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось сохранить пресет',
      });
    }
  };

  const handleDeletePreset = (id: string) => {
    try {
      setUserPresets(deleteTimerPreset(id));
      setWorkoutPresetIds((prev) => prev.filter((presetId) => presetId !== id));
      setPresetMsg({ tone: 'ok', text: 'Пресет удалён' });
    } catch (error) {
      setPresetMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось удалить пресет',
      });
    }
  };

  const handleExportPresets = () => {
    try {
      setPresetJson(exportTimerPresetsJson());
      setPresetMsg({
        tone: 'ok',
        text: 'JSON пресетов готов — скопируйте его из поля или сохраните как файл',
      });
    } catch (error) {
      setPresetMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось экспортировать пресеты',
      });
    }
  };

  const handleImportPresets = () => {
    try {
      const merged = importTimerPresetsJson(presetJson);
      setUserPresets(merged);
      setPresetMsg({ tone: 'ok', text: `Импортировано, всего пресетов: ${merged.length}` });
    } catch (error) {
      setPresetMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось импортировать пресеты',
      });
    }
  };

  const handleAddPresetToWorkout = (preset: TimerPreset) => {
    hapticImpact('light');
    setWorkoutPresetIds((prev) => [...prev, preset.id]);
    setWorkoutMsg(null);
  };

  const handleRemoveWorkoutPreset = (index: number) => {
    hapticImpact('light');
    setWorkoutPresetIds((prev) => prev.filter((_, i) => i !== index));
    setWorkoutMsg(null);
  };

  const handleClearWorkoutSelection = () => {
    hapticImpact('light');
    setWorkoutPresetIds([]);
    setWorkoutMsg(null);
  };

  const handleBuildWorkout = () => {
    hapticImpact('light');
    if (workoutPresetIds.length === 0) {
      setWorkoutMsg({ tone: 'error', text: 'Добавьте хотя бы один пресет из «Моих пресетов»' });
      return;
    }
    try {
      const built = buildWorkoutFromPresets(workoutPresetIds, workoutName);
      const saved = saveTimerWorkout(built);
      setTimerWorkouts(listTimerWorkouts());
      setWorkoutDraft(saved);
      setWorkoutPresetIds([]);
      setWorkoutName('');
      setWorkoutMsg({
        tone: 'ok',
        text: `Тренировка «${saved.name}» собрана · ${formatClock(timerWorkoutTotalSec(saved))}`,
      });
    } catch (error) {
      setWorkoutMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось собрать тренировку',
      });
    }
  };

  const handleLoadWorkout = (workout: TimerWorkout) => {
    hapticImpact('light');
    setWorkoutDraft(workout);
    setWorkoutName(workout.name);
    const ids = workout.blocks
      .map((block) => block.presetId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (ids.length > 0) setWorkoutPresetIds(ids);
    setWorkoutMsg(null);
  };

  const handleDeleteWorkout = (id: string) => {
    hapticImpact('light');
    try {
      setTimerWorkouts(deleteTimerWorkout(id));
      if (workoutDraft?.id === id) setWorkoutDraft(null);
      if (activeWorkout?.id === id) {
        if (voice.enabled) cancelSpeech();
        setActiveWorkout(null);
      }
      setWorkoutMsg({ tone: 'ok', text: 'Тренировка удалена' });
    } catch (error) {
      setWorkoutMsg({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Не удалось удалить тренировку',
      });
    }
  };

  const handleRunWorkout = (workout: TimerWorkout) => {
    hapticImpact('light');
    setWorkoutDraft(workout);
    setPlayerRunKey((value) => value + 1);
    setActiveWorkout(workout);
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

      <section className="tt-panel" data-voice="timer" aria-label="Голосовые счёты">
        <div className="tt-section-head">
          <h3 className="tt-section-title">Голосовые счёты</h3>
          <span className="tt-section-note">{voice.enabled ? 'голос включён' : 'голос выключен'}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {VOICE_TOGGLES.map((item) => (
            <button
              key={item.key}
              type="button"
              className="tt-btn tt-btn--soft"
              data-toggle={item.toggle}
              aria-pressed={voice[item.key]}
              onClick={() => toggleVoice(item.key)}
              style={{ minHeight: 44 }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="tt-section-note" style={{ margin: '8px 0 0' }}>
          Озвучка через системный голос (ru-RU): фазы и счёт повторов; по умолчанию выключена.
        </p>
      </section>

      <div className="tt-controls">
        {!isRunning ? (
          <button type="button" className="tt-btn tt-btn--primary" onClick={start}>
            <NativeIcon name="play" size={16} /> Старт
          </button>
        ) : (
          <button
            type="button"
            className="tt-btn tt-btn--stop"
            onClick={() => {
              if (voice.enabled) cancelSpeech();
              stop();
            }}
          >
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

      <section className="tt-panel tt-user-presets" aria-label="Мои пресеты таймера" data-presets="user">
        <div className="tt-section-head">
          <h3 className="tt-section-title">Мои пресеты</h3>
          <span className="tt-section-note">
            {userPresets.length} / {MAX_TIMER_PRESETS}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            type="text"
            className="tt-input"
            data-preset-name-input="1"
            aria-label="Название пресета"
            placeholder="Название пресета"
            maxLength={80}
            value={presetName}
            onChange={(e) => {
              setPresetName(e.target.value);
              if (presetMsg?.tone === 'error') setPresetMsg(null);
            }}
            style={{ flex: '1 1 180px', minHeight: 44, textAlign: 'left' }}
          />
          <button
            type="button"
            className="tt-btn tt-btn--soft"
            data-act="preset-save"
            onClick={handleSavePreset}
            style={{ minHeight: 44 }}
          >
            Сохранить текущий
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <button
            type="button"
            className="tt-btn tt-btn--soft"
            data-toggle="sound"
            aria-pressed={soundOn}
            onClick={() => setSoundOn((v) => !v)}
            style={{ minHeight: 44 }}
          >
            Звук: {soundOn ? 'вкл' : 'выкл'}
          </button>
          <button
            type="button"
            className="tt-btn tt-btn--soft"
            data-toggle="vibrate"
            aria-pressed={vibrateOn}
            onClick={() => setVibrateOn((v) => !v)}
            style={{ minHeight: 44 }}
          >
            Вибрация: {vibrateOn ? 'вкл' : 'выкл'}
          </button>
        </div>

        {userPresets.length === 0 ? (
          <p className="tt-section-note" style={{ margin: '0 0 10px' }}>
            Своих пресетов пока нет — настройте интервалы и сохраните текущий.
          </p>
        ) : (
          <ul
            aria-label="Список моих пресетов"
            style={{ listStyle: 'none', margin: '0 0 10px', padding: 0, display: 'grid', gap: 8 }}
          >
            {userPresets.map((preset) => {
              const stages = buildTimerStages(preset);
              const roundsTotal = preset.rounds ?? 1;
              return (
                <li
                  key={preset.id}
                  data-preset-id={preset.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 10,
                    borderRadius: 14,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-2)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--text)' }}>{preset.name}</strong>
                    <span className="tt-section-note">
                      {preset.workSec} с работа · {preset.restSec} с отдых · {ruCount(roundsTotal, RU_ROUNDS)} · цикл{' '}
                      {formatClock(timerPresetTotalSec(preset))}
                    </span>
                  </div>
                  <div
                    style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                    aria-label={`Этапы пресета ${preset.name}`}
                  >
                    {stages.slice(0, 4).map((stage) => (
                      <span
                        key={stage.index}
                        data-stage-kind={stage.kind}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 8px',
                          borderRadius: 999,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--surface-1)',
                          color: 'var(--text-dim)',
                          fontSize: 12,
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 999,
                            background: stageColorVar(stage.color),
                          }}
                        />
                        {stage.label} {stage.durationSec} с
                      </span>
                    ))}
                    {stages.length > 4 ? (
                      <span className="tt-section-note">ещё {ruCount(stages.length - 4, RU_STAGES)}</span>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="tt-btn tt-btn--ghost"
                      data-act="preset-load"
                      disabled={isRunning}
                      onClick={() => applyUserPreset(preset)}
                      aria-label={`Загрузить пресет ${preset.name}`}
                      style={{ minHeight: 44 }}
                    >
                      Загрузить
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn--ghost"
                      data-act="preset-delete"
                      onClick={() => handleDeletePreset(preset.id)}
                      aria-label={`Удалить пресет ${preset.name}`}
                      style={{ minHeight: 44 }}
                    >
                      Удалить
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn--soft"
                      data-act="preset-add-workout"
                      onClick={() => handleAddPresetToWorkout(preset)}
                      aria-label={`Добавить пресет ${preset.name} в тренировку`}
                      style={{ minHeight: 44 }}
                    >
                      + в тренировку
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div style={{ display: 'grid', gap: 8 }}>
          <textarea
            className="tt-presets-json"
            aria-label="JSON пресетов таймера"
            placeholder="Экспорт/импорт JSON пресетов"
            rows={4}
            value={presetJson}
            onChange={(e) => setPresetJson(e.target.value)}
            style={{
              width: '100%',
              minHeight: 88,
              padding: '10px 12px',
              borderRadius: 14,
              border: '1px solid var(--border-subtle)',
              background: 'var(--surface-2)',
              color: 'var(--text)',
              font: 'inherit',
              fontSize: 13,
              resize: 'vertical',
            }}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="tt-btn tt-btn--soft"
              data-act="presets-export"
              onClick={handleExportPresets}
              style={{ minHeight: 44 }}
            >
              Экспорт JSON
            </button>
            <button
              type="button"
              className="tt-btn tt-btn--soft"
              data-act="presets-import"
              onClick={handleImportPresets}
              style={{ minHeight: 44 }}
            >
              Импорт JSON
            </button>
          </div>
        </div>
        {presetMsg ? (
          <p
            className="tt-section-note"
            data-preset-msg={presetMsg.tone}
            role={presetMsg.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            style={{
              margin: '10px 0 0',
              color: presetMsg.tone === 'error' ? 'var(--danger)' : 'var(--accent)',
              fontWeight: 700,
            }}
          >
            {presetMsg.text}
          </p>
        ) : null}
      </section>

      <section className="tt-panel tt-timer-workout" data-timer-workout="1" aria-label="Тренировка из таймеров">
        <div className="tt-section-head">
          <h3 className="tt-section-title">Тренировка из таймеров</h3>
          <span className="tt-section-note">
            {timerWorkouts.length} / {MAX_TIMER_WORKOUTS}
          </span>
        </div>

        <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
          <div className="tt-section-note">Последовательность пресетов</div>
          {workoutPresetIds.length === 0 ? (
            <p className="tt-section-note" style={{ margin: 0 }}>
              Выберите пресеты из «Моих пресетов» кнопкой «+ в тренировку» — порядок сохранится.
            </p>
          ) : (
            <ol
              aria-label="Выбранные пресеты для тренировки"
              style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}
            >
              {workoutPresetIds.map((presetId, index) => {
                const preset = userPresets.find((item) => item.id === presetId);
                return (
                  <li
                    key={`${presetId}-${index}`}
                    data-workout-preset-order={index}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                  >
                    <span className="tt-section-note">{index + 1}.</span>
                    <span style={{ color: 'var(--text)', fontWeight: 700 }}>
                      {preset ? preset.name : 'Пресет удалён'}
                    </span>
                    <button
                      type="button"
                      className="tt-btn tt-btn--ghost"
                      data-act="workout-remove-preset"
                      data-index={index}
                      onClick={() => handleRemoveWorkoutPreset(index)}
                      aria-label={`Убрать пресет ${preset ? preset.name : presetId} из тренировки`}
                      style={{ minHeight: 44 }}
                    >
                      Убрать
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {workoutPresetIds.length > 0 ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="tt-btn tt-btn--ghost"
                data-act="workout-clear"
                onClick={handleClearWorkoutSelection}
                style={{ minHeight: 44 }}
              >
                Очистить выбор
              </button>
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            type="text"
            className="tt-input"
            data-timer-workout-name="1"
            aria-label="Название тренировки"
            placeholder="Название тренировки"
            maxLength={80}
            value={workoutName}
            onChange={(e) => {
              setWorkoutName(e.target.value);
              if (workoutMsg?.tone === 'error') setWorkoutMsg(null);
            }}
            style={{ flex: '1 1 180px', minHeight: 44, textAlign: 'left' }}
          />
          <button
            type="button"
            className="tt-btn tt-btn--primary"
            data-act="workout-build"
            onClick={handleBuildWorkout}
            style={{ minHeight: 44 }}
          >
            Собрать
          </button>
        </div>

        {workoutMsg ? (
          <p
            className="tt-section-note"
            data-workout-msg={workoutMsg.tone}
            role={workoutMsg.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            style={{
              margin: '0 0 10px',
              color: workoutMsg.tone === 'error' ? 'var(--danger)' : 'var(--accent)',
              fontWeight: 700,
            }}
          >
            {workoutMsg.text}
          </p>
        ) : null}

        {workoutDraft ? (
          <div
            data-workout-preview="1"
            style={{
              display: 'grid',
              gap: 8,
              padding: 10,
              borderRadius: 14,
              border: '1px solid var(--border-subtle)',
              background: 'var(--surface-2)',
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ color: 'var(--text)' }}>{workoutDraft.name}</strong>
              <span className="tt-section-note" data-workout-total={timerWorkoutTotalSec(workoutDraft)}>
                {ruCount(workoutDraft.blocks.length, RU_BLOCKS)} · всего{' '}
                {formatClock(timerWorkoutTotalSec(workoutDraft))}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {workoutDraft.blocks.map((block, blockIndex) => (
                <div
                  key={`${workoutDraft.id}-${blockIndex}`}
                  data-workout-preview-block={blockIndex}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '6px 8px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-1)',
                  }}
                >
                  <span style={{ color: 'var(--text)', fontWeight: 700 }}>
                    {blockIndex + 1}. {block.name}
                  </span>
                  <span className="tt-section-note">
                    {ruCount(block.rounds, RU_ROUNDS)} · этапов {block.stages.length} ·{' '}
                    {formatClock(block.stages.reduce((sum, stage) => sum + stage.durationSec, 0))}
                  </span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="tt-btn tt-btn--primary"
                data-act="workout-start"
                onClick={() => handleRunWorkout(workoutDraft)}
                style={{ minHeight: 44 }}
              >
                Запустить
              </button>
            </div>
          </div>
        ) : null}

        {activeWorkout ? (
          <TimerWorkoutPlayer
            key={`${activeWorkout.id}:${playerRunKey}`}
            workout={activeWorkout}
            voice={voice}
            onClose={() => setActiveWorkout(null)}
          />
        ) : null}

        <div style={{ marginTop: 12 }}>
          <div className="tt-section-note" style={{ marginBottom: 6 }}>
            Сохранённые тренировки
          </div>
          {timerWorkouts.length === 0 ? (
            <p className="tt-section-note" style={{ margin: 0 }}>
              Сохранённых тренировок пока нет — соберите первую из пресетов.
            </p>
          ) : (
            <ul
              aria-label="Сохранённые тренировки из таймеров"
              style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}
            >
              {timerWorkouts.map((workout) => (
                <li
                  key={workout.id}
                  data-timer-workout-id={workout.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 10,
                    borderRadius: 14,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-2)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--text)' }}>{workout.name}</strong>
                    <span className="tt-section-note">
                      {ruCount(workout.blocks.length, RU_BLOCKS)} · {formatClock(timerWorkoutTotalSec(workout))}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="tt-btn tt-btn--ghost"
                      data-act="workout-load"
                      onClick={() => handleLoadWorkout(workout)}
                      aria-label={`Загрузить тренировку ${workout.name}`}
                      style={{ minHeight: 44 }}
                    >
                      Загрузить
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn--soft"
                      data-act="workout-run"
                      onClick={() => handleRunWorkout(workout)}
                      aria-label={`Запустить тренировку ${workout.name}`}
                      style={{ minHeight: 44 }}
                    >
                      Запустить
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn--ghost"
                      data-act="workout-delete"
                      onClick={() => handleDeleteWorkout(workout.id)}
                      aria-label={`Удалить тренировку ${workout.name}`}
                      style={{ minHeight: 44 }}
                    >
                      Удалить
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
