/**
 * cb-round-timer.tsx — P1-6: таймер раундов / «режим перчаток» для боевой
 * кондиции и структурного боя.
 *
 * Компонент изолирован от плеера/плана: получает пресет (id или объект),
 * либо блок боя `fightSim` из плана, либо работает с явными пресетами
 * `COMBAT_ROUND_TIMER_PRESETS` (канон `cardio-combat-8`). Вся арифметика —
 * в чистом `combat-round-timer.ts`; здесь только тик, звук/вибрация и вид.
 *
 * APK-правила: без нативных селектов, чекбоксов и браузерных диалогов; тапы
 * ≥44px (в режиме перчаток — крупнее); звук (WebAudio) и вибрация
 * (navigator.vibrate) — опциональны и в try/catch; setInterval чистится;
 * prefers-reduced-motion выключает переходы в CSS, логика таймера от
 * анимаций не зависит.
 */
import React from 'react';
import './combat-round-timer.css';
import {
  COMBAT_ROUND_TIMER_PRESETS,
  ROUND_TIMER_TICK_MS,
  buildCombatRoundPlan,
  combatRoundTimerSnapshot,
  createCombatRoundTimer,
  formatCombatClock,
  formatCombatRoundPlanLine,
  pauseCombatRoundTimer,
  resetCombatRoundTimer,
  startCombatRoundTimer,
  tickCombatRoundTimer,
  type CombatRoundPhase,
  type CombatRoundPlan,
  type CombatRoundSignal,
  type CombatRoundTimerInput,
  type CombatRoundTimerPreset,
  type CombatRoundTimerSnapshot,
  type CombatRoundTimerState,
} from '../../../engines/combat/combat-round-timer';
import { ruCount } from '../../../engines/ru-plural';
import { useNativeWakeLock } from '../../native/useWakeLock';
import { useCombatI18n } from './combat-i18n';

export type CbRoundTimerPresetProp = string | CombatRoundTimerInput | CombatRoundTimerPreset | null | undefined;

export interface CbRoundTimerProps {
  /** Пресет: id из COMBAT_ROUND_TIMER_PRESETS, объект-пресет или свой вход. */
  preset?: CbRoundTimerPresetProp;
  /** Блок боя из плана (`ConditioningSession.fightSim`) — синхронизация формата. */
  fightSim?: CombatRoundTimerInput['fightSim'];
  /** Заголовок (перекрывает имя пресета). */
  title?: string;
  /** Закрыть таймер (кнопка ✕ появляется только с этим пропом). */
  onClose?: () => void;
  /** Завершение последнего раунда (для интеграции с плеером/дневником). */
  onDone?: () => void;
  /** Звуковые сигналы (WebAudio) включены по умолчанию. */
  defaultSound?: boolean;
  /** Вибрация включена по умолчанию (по умолчанию выключена — опциональна). */
  defaultVibrate?: boolean;
  /** «Режим перчаток» включён по умолчанию. */
  defaultGlove?: boolean;
  /** Часы для тестов/детерминизма (по умолчанию Date.now). */
  now?: () => number;
}

type CombatL = (ru: string, en: string) => string;

const phaseLabel = (phase: CombatRoundPhase, L: CombatL): string => {
  if (phase === 'prep') return L('Приготовиться', 'Get ready');
  if (phase === 'work') return L('Работа', 'Work');
  if (phase === 'rest') return L('Отдых', 'Rest');
  return L('Готово', 'Done');
};

const enRoundCount = (n: number): string => `${n} ${n === 1 ? 'round' : 'rounds'}`;

const defaultNow = (): number => Date.now();

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isPresetObject(v: unknown): v is CombatRoundTimerPreset {
  return (
    !!v && typeof v === 'object' && 'input' in (v as Record<string, unknown>) && 'id' in (v as Record<string, unknown>)
  );
}

interface ResolvedPreset {
  id: string;
  title: string;
  titleEn?: string;
  source: string;
  input: CombatRoundTimerInput;
  locked: boolean;
}

function resolveActivePreset(
  preset: CbRoundTimerPresetProp,
  fightSim: CombatRoundTimerInput['fightSim'],
  selectedId: string,
): ResolvedPreset {
  const list = COMBAT_ROUND_TIMER_PRESETS;
  if (preset != null) {
    if (typeof preset === 'string') {
      const found = list.find((p) => p.id === preset) || list[0];
      return { id: found.id, title: found.title, source: found.source, input: found.input, locked: true };
    }
    if (isPresetObject(preset)) {
      return { id: preset.id, title: preset.title, source: preset.source, input: preset.input, locked: true };
    }
    return { id: 'custom', title: 'Таймер раундов', titleEn: 'Round timer', source: '', input: preset, locked: true };
  }
  if (fightSim) {
    return {
      id: 'fight-sim',
      title: 'Формат боя из плана',
      titleEn: 'Fight format from plan',
      source: 'fightSim плана (combat-fight-sim)',
      input: { fightSim },
      locked: true,
    };
  }
  const found = list.find((p) => p.id === selectedId) || list[0];
  return { id: found.id, title: found.title, source: found.source, input: found.input, locked: false };
}

function roundLine(snap: CombatRoundTimerSnapshot | null, L: CombatL): string {
  if (!snap || snap.rounds <= 0) return '';
  if (snap.phase === 'done')
    return L(
      `Пройдено: ${ruCount(snap.rounds, ['раунд', 'раунда', 'раундов'])}`,
      `Completed: ${enRoundCount(snap.rounds)}`,
    );
  if (snap.phase === 'prep')
    return L(`Раунд 1 из ${snap.rounds} · подготовка`, `Round 1 of ${snap.rounds} · preparation`);
  if (snap.phase === 'rest')
    return L(
      `Отдых после раунда ${snap.currentRound} из ${snap.rounds}`,
      `Rest after round ${snap.currentRound} of ${snap.rounds}`,
    );
  return L(`Раунд ${snap.currentRound} из ${snap.rounds}`, `Round ${snap.currentRound} of ${snap.rounds}`);
}

function announceLine(plan: CombatRoundPlan | null, snap: CombatRoundTimerSnapshot | null, L: CombatL): string {
  if (!plan || !snap) return '';
  if (snap.phase === 'done')
    return L(
      `Таймер завершён: ${ruCount(plan.rounds, ['раунд', 'раунда', 'раундов'])}`,
      `Timer finished: ${enRoundCount(plan.rounds)}`,
    );
  if (snap.phase === 'rest')
    return L(
      `Отдых после раунда ${snap.currentRound} из ${plan.rounds}`,
      `Rest after round ${snap.currentRound} of ${plan.rounds}`,
    );
  if (snap.phase === 'prep') return L('Подготовка к первому раунду', 'Preparing for the first round');
  return L(`Раунд ${snap.currentRound} из ${plan.rounds}`, `Round ${snap.currentRound} of ${plan.rounds}`);
}

type AudioCtor = new () => any;

function getAudioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  const Ctor = w.AudioContext || w.webkitAudioContext || null;
  return typeof Ctor === 'function' ? (Ctor as AudioCtor) : null;
}

export const CbRoundTimer: React.FC<CbRoundTimerProps> = ({
  preset,
  fightSim,
  title,
  onClose,
  onDone,
  defaultSound = true,
  defaultVibrate = false,
  defaultGlove = false,
  now = defaultNow,
}) => {
  const { L } = useCombatI18n();
  const [selectedId, setSelectedId] = React.useState<string>(() => {
    if (typeof preset === 'string' && COMBAT_ROUND_TIMER_PRESETS.some((p) => p.id === preset)) return preset;
    return COMBAT_ROUND_TIMER_PRESETS[0].id;
  });
  const active = React.useMemo(() => resolveActivePreset(preset, fightSim, selectedId), [preset, fightSim, selectedId]);
  const displayTitle = (title || '').trim() || (active.titleEn ? L(active.title, active.titleEn) : active.title);

  const built = React.useMemo(() => buildCombatRoundPlan(active.input), [active.input]);
  const plan = built.ok ? built.plan : null;
  const planKey = plan
    ? `${plan.mode}|${plan.rounds}|${plan.workSec}|${plan.restSec}|${plan.prepSec}|${plan.totalSec}|${plan.warningSec.join(',')}`
    : 'invalid';

  const [glove, setGlove] = React.useState<boolean>(!!defaultGlove);
  const [sound, setSound] = React.useState<boolean>(defaultSound !== false);
  const [vibrate, setVibrate] = React.useState<boolean>(defaultVibrate === true);
  const [state, setState] = React.useState<CombatRoundTimerState>(() => createCombatRoundTimer());

  const stateRef = React.useRef(state);
  stateRef.current = state;
  const soundRef = React.useRef(sound);
  soundRef.current = sound;
  const vibrateRef = React.useRef(vibrate);
  vibrateRef.current = vibrate;
  const nowRef = React.useRef(now);
  nowRef.current = now;
  const onDoneRef = React.useRef(onDone);
  onDoneRef.current = onDone;
  const audioRef = React.useRef<any>(null);

  // Смена пресета/формата (или прихода fightSim) — новый таймер с нуля.
  const lastPlanKeyRef = React.useRef(planKey);
  React.useEffect(() => {
    if (lastPlanKeyRef.current === planKey) return;
    lastPlanKeyRef.current = planKey;
    const fresh = createCombatRoundTimer();
    stateRef.current = fresh;
    setState(fresh);
  }, [planKey]);

  // Экран не гаснет, пока таймер идёт (APK/WebView; в web — no-op).
  useNativeWakeLock(state.status === 'running');

  const running = state.status === 'running' && !!plan;
  const snapshot = plan ? combatRoundTimerSnapshot(state, plan, nowRef.current()) : null;

  const ensureAudio = React.useCallback(() => {
    if (!soundRef.current) return null;
    try {
      if (audioRef.current) {
        const ctx = audioRef.current;
        if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          try {
            void ctx.resume();
          } catch {
            /* автоплей-политика */
          }
        }
        return ctx;
      }
      const Ctor = getAudioCtor();
      if (!Ctor) return null;
      const ctx = new Ctor();
      audioRef.current = ctx;
      return ctx;
    } catch {
      return null;
    }
  }, []);

  // Закрыть AudioContext при размонтировании.
  React.useEffect(
    () => () => {
      try {
        const ctx = audioRef.current;
        audioRef.current = null;
        if (ctx && typeof ctx.close === 'function') void ctx.close();
      } catch {
        /* уже закрыт/недоступен */
      }
    },
    [],
  );

  const beep = (ctx: any, delay: number, freq: number, dur: number) => {
    try {
      const base = isNum(ctx.currentTime) ? ctx.currentTime : 0;
      const t0 = base + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      if (!osc || !gain) return;
      osc.type = 'sine';
      if (osc.frequency) osc.frequency.value = freq;
      if (gain.gain) gain.gain.value = 0.16;
      if (typeof osc.connect === 'function') osc.connect(gain);
      if (typeof gain.connect === 'function') gain.connect(ctx.destination);
      if (typeof osc.start === 'function') osc.start(t0);
      if (typeof osc.stop === 'function') osc.stop(t0 + dur);
    } catch {
      /* звук — необязателен */
    }
  };

  const emitSignals = React.useCallback((signals: CombatRoundSignal[]) => {
    if (!signals || signals.length === 0) return;
    for (const sig of signals) {
      if (soundRef.current) {
        try {
          const ctx = ensureAudio();
          if (ctx) {
            if (sig.kind === 'warning') {
              beep(ctx, 0, 880, 0.09);
            } else if (sig.kind === 'work-end') {
              beep(ctx, 0, 660, 0.16);
              beep(ctx, 0.2, 660, 0.16);
            } else if (sig.kind === 'rest-end' || sig.kind === 'prep-end') {
              beep(ctx, 0, 990, 0.14);
            } else if (sig.kind === 'done') {
              beep(ctx, 0, 1320, 0.2);
              beep(ctx, 0.24, 1320, 0.32);
            }
          }
        } catch {
          /* звук — необязателен */
        }
      }
      if (vibrateRef.current) {
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            if (sig.kind === 'done') navigator.vibrate([250, 120, 250]);
            else if (sig.kind === 'work-end') navigator.vibrate([180, 90, 180]);
            else navigator.vibrate(70);
          }
        } catch {
          /* вибрация — необязательна */
        }
      }
    }
  }, []);

  // Тик раз в 250 мс, пока идёт таймер; очистка при паузе/сбросе/размонтировании.
  React.useEffect(() => {
    if (!running || !plan) return;
    let disposed = false;
    const step = () => {
      if (disposed) return;
      const prev = stateRef.current;
      if (prev.status !== 'running') return;
      const nowMs = nowRef.current();
      const res = tickCombatRoundTimer(prev, plan, nowMs);
      if (res.signals.length > 0) emitSignals(res.signals);
      if (res.state !== prev) {
        stateRef.current = res.state;
        setState(res.state);
        if (res.state.status === 'done') {
          try {
            onDoneRef.current?.();
          } catch {
            /* колбэк родителя не должен ломать таймер */
          }
        }
      }
    };
    const id = window.setInterval(step, ROUND_TIMER_TICK_MS);
    const onVisibility = () => {
      try {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') step();
      } catch {
        /* ignore */
      }
    };
    try {
      document.addEventListener('visibilitychange', onVisibility);
    } catch {
      /* ignore */
    }
    return () => {
      disposed = true;
      window.clearInterval(id);
      try {
        document.removeEventListener('visibilitychange', onVisibility);
      } catch {
        /* ignore */
      }
    };
  }, [running, plan, emitSignals]);

  const handleStart = () => {
    if (!plan) return;
    const prev = stateRef.current;
    if (prev.status === 'running') return;
    const next = startCombatRoundTimer(prev, plan, nowRef.current());
    stateRef.current = next;
    setState(next);
    if (soundRef.current) ensureAudio(); // разблокировать звук в жесте пользователя
  };

  const handlePause = () => {
    if (!plan) return;
    const prev = stateRef.current;
    if (prev.status !== 'running') return;
    const nowMs = nowRef.current();
    const ticked = tickCombatRoundTimer(prev, plan, nowMs);
    if (ticked.signals.length > 0) emitSignals(ticked.signals);
    const paused = pauseCombatRoundTimer(ticked.state, plan, nowMs);
    stateRef.current = paused;
    setState(paused);
    if (paused.status === 'done') {
      try {
        onDoneRef.current?.();
      } catch {
        /* ignore */
      }
    }
  };

  const handleReset = () => {
    const fresh = resetCombatRoundTimer();
    stateRef.current = fresh;
    setState(fresh);
  };

  const handleSelectPreset = (id: string) => {
    if (active.locked) return;
    if (stateRef.current.status === 'running') return;
    const fresh = resetCombatRoundTimer();
    stateRef.current = fresh;
    setState(fresh);
    setSelectedId(id);
  };

  const toolTap = glove ? 56 : 44;
  const mainTap = glove ? 72 : 56;
  const toolStyle: React.CSSProperties = { minHeight: toolTap, minWidth: toolTap };
  const mainStyle: React.CSSProperties = { minHeight: mainTap, minWidth: 44 };

  return (
    <section
      className={`cb-rt${glove ? ' cb-rt--glove' : ''}`}
      data-cb="round-timer"
      data-status={state.status}
      data-phase={snapshot?.phase || 'done'}
      data-glove={glove ? 'on' : 'off'}
      aria-label={L('Таймер раундов', 'Round timer')}
    >
      <header className="cb-rt__head">
        <div className="cb-rt__title">
          <span className="cb-rt__kicker">{L('Таймер раундов · режим перчаток', 'Round timer · glove mode')}</span>
          <strong className="cb-rt__name" data-cb="rt-title">
            {displayTitle}
          </strong>
        </div>
        <div className="cb-rt__tools">
          <button
            type="button"
            data-cb="rt-sound"
            aria-pressed={sound}
            aria-label={L('Звуковые сигналы', 'Sound signals')}
            className="cb-rt__tool"
            style={toolStyle}
            onClick={() => setSound((v) => !v)}
          >
            {sound ? '🔊' : '🔇'} {L('Звук', 'Sound')}
          </button>
          <button
            type="button"
            data-cb="rt-vibrate"
            aria-pressed={vibrate}
            aria-label={L('Вибрация', 'Vibration')}
            className="cb-rt__tool"
            style={toolStyle}
            onClick={() => setVibrate((v) => !v)}
          >
            {vibrate ? '📳' : '📴'} {L('Вибрация', 'Vibration')}
          </button>
          <button
            type="button"
            data-cb="rt-glove"
            aria-pressed={glove}
            aria-label={L('Режим перчаток', 'Glove mode')}
            className="cb-rt__tool"
            style={toolStyle}
            onClick={() => setGlove((v) => !v)}
          >
            {L('🥊 Перчатки', '🥊 Gloves')}
          </button>
          {onClose ? (
            <button
              type="button"
              data-cb="rt-close"
              aria-label={L('Закрыть таймер', 'Close timer')}
              className="cb-rt__tool"
              style={toolStyle}
              onClick={onClose}
            >
              ✕
            </button>
          ) : null}
        </div>
      </header>

      {plan && snapshot ? (
        <div className="cb-rt__stage" data-cb="rt-stage">
          <span className="cb-rt__phase" data-cb="rt-phase" data-phase={snapshot.phase}>
            {phaseLabel(snapshot.phase, L)}
          </span>
          <div
            className="cb-rt__clock"
            data-cb="rt-time"
            role="timer"
            aria-label={L('Осталось в текущей фазе', 'Time left in current phase')}
          >
            {formatCombatClock(snapshot.phaseRemainingSec)}
          </div>
          <div className="cb-rt__meta">
            <span data-cb="rt-round">{roundLine(snapshot, L)}</span>
            <span data-cb="rt-total">
              {L('Всего осталось', 'Total left')} {formatCombatClock(snapshot.remainingSec)}
            </span>
          </div>
          <div
            className="cb-rt__bar"
            role="progressbar"
            aria-label={L('Прогресс таймера', 'Timer progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(snapshot.progress * 100)}
            data-cb="rt-progress"
          >
            <div className="cb-rt__bar-fill" style={{ width: `${Math.round(snapshot.progress * 100)}%` }} />
          </div>
        </div>
      ) : (
        <div className="cb-rt__error" data-cb="rt-invalid" role="alert">
          {built.ok ? L('Не удалось собрать таймер', 'Failed to build timer') : built.reason}
        </div>
      )}

      {plan && plan.adjustments.length > 0 ? (
        <div className="cb-rt__warn" data-cb="rt-adjust">
          {plan.adjustments.join(' · ')}
        </div>
      ) : null}
      {plan && plan.fitsBudget === false && plan.budgetSec != null ? (
        <div className="cb-rt__warn" data-cb="rt-budget">
          {L(
            `Расписание ${formatCombatClock(plan.totalSec)} не укладывается в бюджет ${formatCombatClock(plan.budgetSec)}`,
            `Schedule ${formatCombatClock(plan.totalSec)} does not fit the budget ${formatCombatClock(plan.budgetSec)}`,
          )}
        </div>
      ) : null}

      <div className="cb-rt__controls">
        <button
          type="button"
          data-cb="rt-start"
          className="cb-rt__btn cb-rt__btn--primary"
          disabled={!plan || state.status === 'running'}
          onClick={handleStart}
          style={mainStyle}
        >
          {state.status === 'done'
            ? L('↻ Заново', '↻ Restart')
            : state.status === 'paused'
              ? L('▶ Продолжить', '▶ Resume')
              : L('▶ Старт', '▶ Start')}
        </button>
        <button
          type="button"
          data-cb="rt-pause"
          className="cb-rt__btn"
          disabled={!plan || state.status !== 'running'}
          onClick={handlePause}
          style={mainStyle}
        >
          {L('⏸ Пауза', '⏸ Pause')}
        </button>
        <button
          type="button"
          data-cb="rt-reset"
          className="cb-rt__btn"
          disabled={state.status === 'idle'}
          onClick={handleReset}
          style={mainStyle}
        >
          {L('↺ Сброс', '↺ Reset')}
        </button>
      </div>

      <span className="cb-rt__sr" aria-live="polite" data-cb="rt-announce">
        {announceLine(plan, snapshot, L)}
      </span>

      {!active.locked ? (
        <div className="cb-rt__presets" data-cb="rt-presets">
          {COMBAT_ROUND_TIMER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              data-cb="rt-preset"
              data-preset-id={p.id}
              aria-pressed={p.id === active.id}
              title={p.source}
              disabled={state.status === 'running'}
              onClick={() => handleSelectPreset(p.id)}
              className="cb-rt__preset"
              style={{ minHeight: 44 }}
            >
              <span>
                {p.emoji} {p.title}
              </span>
              <small>{p.subtitle}</small>
            </button>
          ))}
        </div>
      ) : null}

      {plan ? (
        <div className="cb-rt__note" data-cb="rt-note">
          {formatCombatRoundPlanLine(plan)} · {plan.note}
        </div>
      ) : null}
    </section>
  );
};

export default CbRoundTimer;
