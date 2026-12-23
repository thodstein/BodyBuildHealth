/**
 * StrengthMeetDay.tsx — режим соревновательного дня «Старт» (P1-2).
 *
 * Обратный отсчёт разминки, таймер попытки 1:00/2:00 с последним вызовом 0:30,
 * учёт 3+3 попыток good/no-lift, 2 изменения веса в карточке, подсказка
 * следующего веса и экспорт протокола старта. Правила — IWF TCRR 2025
 * §6.6.7-6.6.12 из strength-sport-ta-card.engine.ts; таймеры только помощник,
 * решение судьи главнее.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  advanceMeetAttempt,
  buildAttemptSheetText,
  buildMeetDayPlan,
  emptyMeetSession,
  loadMeetSession,
  markMeetResult,
  meetTimerState,
  meetTotalKg,
  saveMeetSession,
  setMeetAttemptWeight,
  suggestNextMeetWeight,
  type MeetAttemptState,
  type MeetLift,
  type MeetResult,
  type MeetSessionState,
} from '../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import {
  IWF_FINAL_CALL_SEC,
  IWF_MAX_WEIGHT_CHANGES,
  IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC,
  IWF_TIME_ALLOWANCE_SEC,
} from '../../../engines/strength-sport/strength-sport-ta-card.engine';
import { IWF_MIN_INCREMENT_KG } from '../../../engines/strength-sport/strength-sport-attempts.engine';
import {
  Badge,
  BTN_SMALL,
  ChipToggle,
  COL,
  HINT_SM,
  InfoBanner,
  INPUT,
  ROW,
  SectionCard,
  TEXT_1,
  TEXT_3,
} from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

export interface StrengthMeetDayProps {
  plan: StrengthSportPlan;
  onClose?: () => void;
}

const SETUP_COUNTDOWN_DEFAULT_SEC = 90;

const LIFT_TITLE: Record<MeetLift, string> = { snatch: 'Рывок', cleanJerk: 'Толчок' };
const LIFT_TITLE_EN: Record<MeetLift, string> = { snatch: 'Snatch', cleanJerk: 'Clean & Jerk' };
const LIFT_WORD: Record<MeetLift, string> = { snatch: 'рывок', cleanJerk: 'толчок' };
const LIFT_WORD_EN: Record<MeetLift, string> = { snatch: 'snatch', cleanJerk: 'clean & jerk' };
const RESULT_LABEL: Record<MeetResult, string> = { pending: 'ожидание', good: 'успех', no_lift: 'промах' };
const RESULT_LABEL_EN: Record<MeetResult, string> = { pending: 'pending', good: 'good', no_lift: 'no lift' };

function mmss(totalSec: number): string {
  const safe = Number.isFinite(totalSec) ? Math.max(0, Math.ceil(totalSec)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function normalizedAttempt(value: unknown): 0 | 1 | 2 {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n >= 2 ? 2 : 1;
}

const GOOD_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 120px',
  minHeight: 44,
  background: 'rgba(48,209,88,0.16)',
  border: '1px solid rgba(48,209,88,0.40)',
  color: TEXT_1,
};

const NO_LIFT_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 120px',
  minHeight: 44,
  background: 'rgba(255,159,10,0.16)',
  border: '1px solid rgba(255,159,10,0.40)',
  color: TEXT_1,
};

export const StrengthMeetDay: React.FC<StrengthMeetDayProps> = ({ plan, onClose }) => {
  const { L } = useSsT();
  const planId = plan?.id;
  const [state, setState] = React.useState<MeetSessionState>(() => loadMeetSession(plan.id) ?? emptyMeetSession(plan));
  const [weightWarning, setWeightWarning] = React.useState<string | null>(null);
  const [draftErr, setDraftErr] = React.useState<string | null>(null);
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [saveError, setSaveError] = React.useState(false);
  const [setupRunning, setSetupRunning] = React.useState(false);
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);
  const planMountedRef = React.useRef(false);
  const hydratedRef = React.useRef(false);
  /** Дедлайны таймеров (Date.now()+ms): остаток считается от них на тике и на visibilitychange. */
  const timerEndsAtRef = React.useRef<number | null>(null);
  const setupEndsAtRef = React.useRef<number | null>(null);

  /**
   * Восстановить дедлайн таймера попытки из сохранённого состояния (reload/ремаунт):
   * wall-clock старта в storage нет, поэтому остаток = allowance − timerElapsedSec
   * отсчитывается от текущего момента (пауза между сессиями не учитывается — честно).
   */
  const armTimerDeadline = (s: MeetSessionState) => {
    const allowance = s.followingSelf === true ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
    const elapsed = Number.isFinite(s.timerElapsedSec) ? Math.max(0, s.timerElapsedSec as number) : 0;
    timerEndsAtRef.current = Date.now() + Math.max(0, allowance - elapsed) * 1000;
  };

  // Смена плана перезагружает сессию старта (первый рендер уже прочитан в useState).
  React.useEffect(() => {
    if (!planMountedRef.current) {
      planMountedRef.current = true;
      return;
    }
    // Загруженная из хранилища сессия не перезаписывает хранилище до действий пользователя.
    hydratedRef.current = false;
    timerEndsAtRef.current = null;
    setupEndsAtRef.current = null;
    const loaded = loadMeetSession(planId) ?? emptyMeetSession(plan);
    // Гидратация с активным таймером без дедлайна: восстановить остаток, иначе он застынет.
    if (loaded.timerRunning === true) armTimerDeadline(loaded);
    setState(loaded);
    setWeightWarning(null);
    setDraftErr(null);
    setDrafts({});
    setSaveError(false);
    setCopyStatus(null);
    setSetupRunning(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  // Единая точка сохранения: любое изменение сессии (клик/таймер/гидратация плана) пишется здесь.
  React.useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    const ok = saveMeetSession(state);
    setSaveError(!ok);
  }, [state]);

  const timerRunning = state.timerRunning === true;
  const timerElapsedSec = Number.isFinite(state.timerElapsedSec) ? Math.max(0, state.timerElapsedSec as number) : 0;
  const timer = meetTimerState(timerElapsedSec, { followingSelf: state.followingSelf === true });
  const passedSignals = timer.signalsAtSec.filter((s) => s <= timerElapsedSec);
  const changesUsed = Math.max(0, Math.min(IWF_MAX_WEIGHT_CHANGES, Math.trunc(Number(state.changesUsed) || 0)));
  const setupSec = Number.isFinite(state.setupCountdownSec)
    ? Math.max(0, Math.trunc(state.setupCountdownSec as number))
    : SETUP_COUNTDOWN_DEFAULT_SEC;
  const setupExpired = setupSec <= 0;

  // Тик таймера попытки по дедлайну: в фоне WebView интервалы дрейфуют, поэтому
  // elapsed = allowance − ceil((endsAt − Date.now())/1000); на нуле — остановка.
  React.useEffect(() => {
    if (!timerRunning) return;
    const following = state.followingSelf === true;
    const allowance = following ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
    // Гидратация после reload/ремаунта: сохранён timerRunning без дедлайна — восстанавливаем,
    // иначе тик молчит, а «Старт» не помогает (timerRunning уже true).
    if (timerEndsAtRef.current == null) armTimerDeadline(state);
    const tick = () => {
      const end = timerEndsAtRef.current;
      if (end == null) return;
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      const elapsed = Math.min(allowance, Math.max(0, allowance - remaining));
      if (elapsed >= allowance) timerEndsAtRef.current = null;
      setState((prev) => {
        if (!prev || prev.timerRunning !== true) return prev;
        const prevElapsed = Number.isFinite(prev.timerElapsedSec) ? Math.max(0, prev.timerElapsedSec as number) : 0;
        if (prevElapsed === elapsed && elapsed < allowance) return prev;
        return { ...prev, timerElapsedSec: elapsed, timerRunning: elapsed < allowance };
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => tick();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRunning, state.followingSelf === true]);

  // Тик обратного отсчёта разминки по дедлайну (значение — в state/localStorage).
  React.useEffect(() => {
    if (!setupRunning) return;
    if (setupExpired) {
      setupEndsAtRef.current = null;
      setSetupRunning(false);
      return;
    }
    const tick = () => {
      const end = setupEndsAtRef.current;
      if (end == null) return;
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setState((prev) => {
        if (!prev) return prev;
        const cur = Number.isFinite(prev.setupCountdownSec)
          ? Math.max(0, Math.trunc(prev.setupCountdownSec as number))
          : SETUP_COUNTDOWN_DEFAULT_SEC;
        if (cur === remaining) return prev;
        return { ...prev, setupCountdownSec: remaining };
      });
      if (remaining <= 0) {
        setupEndsAtRef.current = null;
        setSetupRunning(false);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => tick();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupRunning, setupExpired]);

  const currentLift: MeetLift = state.currentLift === 'cleanJerk' ? 'cleanJerk' : 'snatch';
  const currentAttemptIdx = normalizedAttempt(state.currentAttempt);

  const meetDayPlan = buildMeetDayPlan({
    snatchOpener: state.snatch[0]?.weightKg ?? 0,
    cleanJerkOpener: state.cleanJerk[0]?.weightKg ?? 0,
    flightSize: undefined,
    strategy: plan.wlMeetPlan?.strategy,
  });

  const setSession = (next: MeetSessionState) => {
    setState(next);
  };

  const startSetup = () => {
    if (setupRunning) return;
    const nextSec = setupExpired ? SETUP_COUNTDOWN_DEFAULT_SEC : setupSec;
    if (setupExpired) {
      setSession({ ...state, setupCountdownSec: SETUP_COUNTDOWN_DEFAULT_SEC });
    }
    setupEndsAtRef.current = Date.now() + Math.max(0, nextSec) * 1000;
    setSetupRunning(true);
  };
  const pauseSetup = () => {
    if (!setupRunning) return;
    const end = setupEndsAtRef.current;
    if (end != null) {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (remaining !== setupSec) setSession({ ...state, setupCountdownSec: remaining });
    }
    setupEndsAtRef.current = null;
    setSetupRunning(false);
  };
  const resetSetup = () => {
    setupEndsAtRef.current = null;
    setSetupRunning(false);
    setSession({ ...state, setupCountdownSec: SETUP_COUNTDOWN_DEFAULT_SEC });
  };

  const startTimer = () => {
    if (timerRunning) {
      // Защита от «застывшего» таймера после гидратации: running без дедлайна — восстановить остаток.
      if (timerEndsAtRef.current == null) armTimerDeadline(state);
      return;
    }
    const allowance = state.followingSelf ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
    const base = timerElapsedSec >= allowance ? 0 : timerElapsedSec;
    timerEndsAtRef.current = Date.now() + Math.max(0, allowance - base) * 1000;
    setSession({ ...state, timerRunning: true, timerElapsedSec: base });
  };
  const pauseTimer = () => {
    if (!timerRunning) return;
    const end = timerEndsAtRef.current;
    let elapsed = timerElapsedSec;
    if (end != null) {
      const allowance = state.followingSelf ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      elapsed = Math.min(allowance, Math.max(0, allowance - remaining));
    }
    timerEndsAtRef.current = null;
    setSession({ ...state, timerRunning: false, timerElapsedSec: elapsed });
  };
  const resetTimer = () => {
    timerEndsAtRef.current = null;
    setSession({ ...state, timerRunning: false, timerElapsedSec: 0, declaredWithin30s: false });
  };

  const setAllowanceMode = (followingSelf: boolean) => {
    if ((state.followingSelf === true) === followingSelf) return;
    const allowance = followingSelf ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
    const elapsed = Math.max(0, timerElapsedSec);
    if (timerRunning) {
      // Смена лимита на ходу: если накопленное время уже превысило новый лимит
      // (90 с при 2:00 → 1:00), это не «Время вышло» — таймер стартует новый лимит с 0.
      const base = elapsed >= allowance ? 0 : elapsed;
      timerEndsAtRef.current = Date.now() + Math.max(0, allowance - base) * 1000;
      // Смена 1:00↔2:00 сбрасывает декларацию ≤30 с: её нужно подтвердить заново.
      setSession({ ...state, followingSelf, declaredWithin30s: false, timerElapsedSec: base });
      return;
    }
    // Пауза/сброс: накопленное время могло превысить новый лимит (90 с → 1:00) —
    // это не «Время вышло», а таймер под новый лимит начинается с 0.
    const nextElapsed = elapsed >= allowance ? 0 : elapsed;
    timerEndsAtRef.current = null;
    // Смена 1:00↔2:00 сбрасывает декларацию ≤30 с: её нужно подтвердить заново.
    setSession({ ...state, followingSelf, declaredWithin30s: false, timerElapsedSec: nextElapsed });
  };

  const setDeclaredWithin30s = (declared: boolean) => {
    if ((state.declaredWithin30s === true) === declared) return;
    setSession({ ...state, declaredWithin30s: declared });
  };

  const clearDraft = (key: string) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  /** Коммит веса попытки из черновика — только на blur/Enter, не на каждый символ. */
  const commitWeight = (lift: MeetLift, idx: number) => {
    const key = `${lift}:${idx}`;
    if (!(key in drafts)) return;
    const raw = String(drafts[key] ?? '')
      .trim()
      .replace(',', '.');
    const newKg = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(newKg)) {
      setDraftErr(L('Введите вес числом', 'Enter weight as a number'));
      setWeightWarning(null);
      clearDraft(key);
      return;
    }
    const list = Array.isArray(state[lift]) ? state[lift] : [];
    const current = list[idx];
    if (!current || newKg === current.weightKg) {
      setDraftErr(null);
      clearDraft(key);
      return;
    }
    const res = setMeetAttemptWeight(state, lift, idx, newKg, {
      timerStarted: state.timerRunning === true || (Number(state.timerElapsedSec) || 0) > 0,
      declaredWithin30s: state.declaredWithin30s,
    });
    clearDraft(key);
    if (!res.ok) {
      setDraftErr(null);
      setWeightWarning(
        res.warning ??
          L(
            'Изменение веса отклонено (IWF TCRR 2025 §6.6.10/6.6.12).',
            'Weight change rejected (IWF TCRR 2025 §6.6.10/6.6.12).',
          ),
      );
      return;
    }
    setWeightWarning(null);
    setDraftErr(null);
    if (res.state !== state) setSession(res.state);
  };

  const handleResult = (lift: MeetLift, idx: number, result: 'good' | 'no_lift') => {
    const list = Array.isArray(state[lift]) ? state[lift] : [];
    const currentResult = list[idx]?.result;
    let next: MeetSessionState;
    if (currentResult === result) {
      // Повторный клик по активному исходу — сброс в ожидание без авто-перехода.
      next = markMeetResult(state, lift, idx, 'pending');
    } else {
      const marked = markMeetResult(state, lift, idx, result);
      next = lift === currentLift && idx === currentAttemptIdx ? advanceMeetAttempt(marked) : marked;
    }
    if (next === state) return;
    setSession(next);
    setWeightWarning(null);
    setDraftErr(null);
  };

  const protocolText = buildAttemptSheetText(state, { athlete: state.athlete, date: state.date });
  const copyProtocol = async () => {
    const ok = await copyText(protocolText);
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  return (
    <div data-ss="meet-day" style={{ ...COL, gap: 10 }}>
      {saveError && (
        <InfoBanner tone="warn">
          <span data-meet-save-error>
            {L(
              '⚠ Не сохранено локально (квота/приватный режим) — запись пропадёт после перезагрузки',
              '⚠ Not saved locally (quota/private mode) — the entry will be lost after reload',
            )}
          </span>
        </InfoBanner>
      )}
      <SectionCard
        icon="🏁"
        title={L('Соревновательный день', 'Meet day')}
        subtitle={L('Старт: таймеры, попытки 3+3, разминка', 'Start: timers, attempts 3+3, warm-up')}
        right={
          onClose ? (
            <button type="button" onClick={onClose} style={BTN_SMALL}>
              {L('Закрыть', 'Close')}
            </button>
          ) : undefined
        }
      >
        <div style={{ ...ROW, justifyContent: 'space-between' }}>
          <span
            style={{ fontSize: 12, fontWeight: 700, color: TEXT_3, textTransform: 'uppercase', letterSpacing: 0.6 }}
          >
            {L('Тотал', 'Total')}
          </span>
          <span
            data-meet-total
            style={{ fontSize: 30, fontWeight: 800, color: TEXT_1, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}
          >
            {L(`${meetTotalKg(state)} кг`, `${meetTotalKg(state)} kg`)}
          </span>
        </div>
        <div style={{ ...ROW, justifyContent: 'space-between' }}>
          <span data-meet-changes style={{ fontSize: 13, fontWeight: 600, color: TEXT_1 }}>
            {L(
              `Изменения веса: ${changesUsed}/${IWF_MAX_WEIGHT_CHANGES}`,
              `Weight changes: ${changesUsed}/${IWF_MAX_WEIGHT_CHANGES}`,
            )}
          </span>
          <Badge>
            {L('Текущая', 'Current')}: {L(LIFT_TITLE[currentLift], LIFT_TITLE_EN[currentLift])} {currentAttemptIdx + 1}
          </Badge>
        </div>
      </SectionCard>

      <SectionCard
        icon="⏳"
        title={L('Обратный отсчёт разминки', 'Warm-up countdown')}
        subtitle={L('До выхода на помост', 'Until stepping on the platform')}
      >
        <div style={{ ...ROW, gap: 10 }}>
          <span
            data-setup-countdown
            style={{
              fontSize: 36,
              fontWeight: 800,
              color: TEXT_1,
              fontVariantNumeric: 'tabular-nums',
              minWidth: 104,
              lineHeight: 1,
            }}
          >
            {mmss(setupSec)}
          </span>
          <button type="button" onClick={startSetup} style={BTN_SMALL}>
            {L('Старт', 'Start')}
          </button>
          <button type="button" onClick={pauseSetup} style={BTN_SMALL}>
            {L('Пауза', 'Pause')}
          </button>
          <button type="button" onClick={resetSetup} style={BTN_SMALL}>
            {L('Сброс', 'Reset')}
          </button>
        </div>
        <div style={HINT_SM}>
          {L(
            `Значение по умолчанию — ${SETUP_COUNTDOWN_DEFAULT_SEC} с; это ориентир разминки, не правило IWF. Отсчёт сохраняется на устройстве.`,
            `Default value — ${SETUP_COUNTDOWN_DEFAULT_SEC} s; this is a warm-up guide, not an IWF rule. The countdown is saved on the device.`,
          )}
        </div>
      </SectionCard>

      <SectionCard
        icon="⏱️"
        title={L('Таймер попытки', 'Attempt timer')}
        subtitle={L(
          `1:00 / 2:00 · последний вызов ${IWF_FINAL_CALL_SEC} с`,
          `1:00 / 2:00 · final call ${IWF_FINAL_CALL_SEC} s`,
        )}
      >
        <div style={{ ...ROW, gap: 8 }}>
          <ChipToggle active={state.followingSelf !== true} onClick={() => setAllowanceMode(false)} ariaLabel="1:00">
            1:00
          </ChipToggle>
          <ChipToggle active={state.followingSelf === true} onClick={() => setAllowanceMode(true)} ariaLabel="2:00">
            2:00
          </ChipToggle>
        </div>
        {state.followingSelf === true && (
          <div data-meet-declaration style={{ ...COL, gap: 4 }}>
            <span style={HINT_SM}>
              {L(
                'Декларация в первые 30 с 2-минутного подхода (TCRR 6.6.12):',
                'Declaration within the first 30 s of a 2-minute attempt (TCRR 6.6.12):',
              )}
            </span>
            <div style={{ ...ROW, gap: 8 }}>
              <ChipToggle
                active={state.declaredWithin30s === true}
                onClick={() => setDeclaredWithin30s(true)}
                ariaLabel={L('Декларация ≤30 с: да', 'Declaration ≤30 s: yes')}
              >
                {L('Декларация ≤30 с: да', 'Declaration ≤30 s: yes')}
              </ChipToggle>
              <ChipToggle
                active={state.declaredWithin30s !== true}
                onClick={() => setDeclaredWithin30s(false)}
                ariaLabel={L('Декларация ≤30 с: нет', 'Declaration ≤30 s: no')}
              >
                {L('Декларация ≤30 с: нет', 'Declaration ≤30 s: no')}
              </ChipToggle>
            </div>
          </div>
        )}
        <div style={{ ...ROW, gap: 10 }}>
          <span
            data-meet-timer
            style={{
              fontSize: 46,
              fontWeight: 800,
              color: TEXT_1,
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: -1,
              lineHeight: 1,
              minWidth: 128,
            }}
          >
            {timer.label}
          </span>
          <button type="button" onClick={startTimer} style={BTN_SMALL}>
            {L('Старт', 'Start')}
          </button>
          <button type="button" onClick={pauseTimer} style={BTN_SMALL}>
            {L('Пауза', 'Pause')}
          </button>
          <button type="button" onClick={resetTimer} style={BTN_SMALL}>
            {L('Сброс', 'Reset')}
          </button>
        </div>
        {timer.expired ? (
          <InfoBanner tone="warn">{L('Время вышло — таймер остановлен.', 'Time is up — timer stopped.')}</InfoBanner>
        ) : timer.isFinalCall ? (
          <InfoBanner tone="warn">
            {L(`Последний вызов — ${timer.finalCallSec} с`, `Final call — ${timer.finalCallSec} s`)}
          </InfoBanner>
        ) : null}
        {passedSignals.length > 0 && (
          <div data-meet-signals-passed style={{ ...ROW, gap: 6 }}>
            {passedSignals.map((s) => (
              <span key={s} data-meet-signal={s}>
                <Badge color="#FF9F0A" bg="rgba(255,159,10,0.14)" border="rgba(255,159,10,0.32)">
                  {L(`Сигнал ${s} с`, `Signal ${s} s`)}
                </Badge>
              </span>
            ))}
          </div>
        )}
        <div data-meet-signals style={HINT_SM}>
          {L(
            `Сигналы: ${timer.signalsAtSec.map((s) => mmss(s)).join(' · ') || '—'} · следующий: ${
              timer.nextSignalInSec != null ? mmss(timer.nextSignalInSec) : '—'
            }`,
            `Signals: ${timer.signalsAtSec.map((s) => mmss(s)).join(' · ') || '—'} · next: ${
              timer.nextSignalInSec != null ? mmss(timer.nextSignalInSec) : '—'
            }`,
          )}
        </div>
        <div style={HINT_SM}>
          {L(
            `Осталось ${mmss(timer.remainingSec)} из ${mmss(timer.allowanceSec)} · ${
              state.followingSelf === true ? '2 мин — два подхода подряд' : '1 мин — один подход'
            }`,
            `Remaining ${mmss(timer.remainingSec)} of ${mmss(timer.allowanceSec)} · ${
              state.followingSelf === true ? '2 min — two consecutive attempts' : '1 min — one attempt'
            }`,
          )}
        </div>
      </SectionCard>

      <SectionCard
        icon="🏋️"
        title={L('Попытки 3+3', 'Attempts 3+3')}
        subtitle={L('Good / No-lift · подсказка следующего веса', 'Good / No-lift · next weight hint')}
      >
        {(weightWarning || draftErr) && (
          <InfoBanner tone="warn">
            <span data-meet-warning>{draftErr ?? weightWarning}</span>
          </InfoBanner>
        )}
        {(['snatch', 'cleanJerk'] as MeetLift[]).map((lift) => {
          const list = Array.isArray(state[lift]) ? state[lift] : [];
          return (
            <div key={lift} data-meet-lift={lift} style={{ ...COL, gap: 6 }}>
              <div style={{ ...ROW, justifyContent: 'space-between' }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: TEXT_1 }}>
                  {L(LIFT_TITLE[lift], LIFT_TITLE_EN[lift])}
                </span>
                <span style={HINT_SM}>{L('3 попытки', '3 attempts')}</span>
              </div>
              {[0, 1, 2].map((idx) => {
                const attempt: MeetAttemptState = list[idx] ?? { weightKg: 0, result: 'pending' };
                const isCurrent = currentLift === lift && currentAttemptIdx === idx;
                const prev = idx > 0 ? list[idx - 1] : undefined;
                const prevResolved = idx > 0 && !!prev && prev.result !== 'pending';
                const showHint = idx > 0 && (prevResolved || isCurrent);
                const hintKg = idx > 0 ? suggestNextMeetWeight(state, lift, idx) : null;
                const hintNote =
                  prev?.result === 'good'
                    ? L(' (+1 кг после успеха)', ' (+1 kg after a good lift)')
                    : prev?.result === 'no_lift'
                      ? idx === 2
                        ? L(' (третья не выше второй — повтор веса)', ' (third not above second — repeat weight)')
                        : L(' (повтор веса после промаха)', ' (repeat weight after a miss)')
                      : '';
                return (
                  <div
                    key={idx}
                    data-meet-attempt={`${lift}-${idx + 1}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: `1px solid ${isCurrent ? 'rgba(0,230,138,0.42)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      background: isCurrent ? 'rgba(0,230,138,0.06)' : 'var(--surface-2, #181d26)',
                    }}
                  >
                    <div style={{ ...ROW, gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_3, minWidth: 14 }}>{idx + 1}</span>
                      <input
                        type="number"
                        min={1}
                        step={IWF_MIN_INCREMENT_KG}
                        enterKeyHint="done"
                        value={drafts[`${lift}:${idx}`] ?? String(attempt.weightKg)}
                        aria-label={L(`Вес: ${LIFT_WORD[lift]} ${idx + 1}`, `Weight: ${LIFT_WORD_EN[lift]} ${idx + 1}`)}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDraftErr(null);
                          setDrafts((prev) => ({ ...prev, [`${lift}:${idx}`]: v }));
                        }}
                        onBlur={() => commitWeight(lift, idx)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const el = e.currentTarget as HTMLInputElement;
                            if (typeof document !== 'undefined' && document.activeElement === el) el.blur();
                            else commitWeight(lift, idx);
                          }
                        }}
                        style={{
                          ...INPUT,
                          width: 96,
                          minWidth: 96,
                          minHeight: 44,
                          padding: '10px 10px',
                          fontSize: 16,
                          textAlign: 'center',
                        }}
                      />
                      <span style={{ fontSize: 12, color: TEXT_3 }}>{L('кг', 'kg')}</span>
                      <Badge
                        color={
                          attempt.result === 'good' ? '#30D158' : attempt.result === 'no_lift' ? '#FF9F0A' : TEXT_3
                        }
                      >
                        {L(RESULT_LABEL[attempt.result] ?? 'ожидание', RESULT_LABEL_EN[attempt.result] ?? 'pending')}
                      </Badge>
                    </div>
                    <div style={{ ...ROW, gap: 8 }}>
                      <button
                        type="button"
                        aria-label={L(`Good: ${LIFT_WORD[lift]} ${idx + 1}`, `Good: ${LIFT_WORD_EN[lift]} ${idx + 1}`)}
                        aria-pressed={attempt.result === 'good'}
                        onClick={() => handleResult(lift, idx, 'good')}
                        style={GOOD_BTN_STYLE}
                      >
                        ✓ Good
                      </button>
                      <button
                        type="button"
                        aria-label={L(
                          `No-lift: ${LIFT_WORD[lift]} ${idx + 1}`,
                          `No-lift: ${LIFT_WORD_EN[lift]} ${idx + 1}`,
                        )}
                        aria-pressed={attempt.result === 'no_lift'}
                        onClick={() => handleResult(lift, idx, 'no_lift')}
                        style={NO_LIFT_BTN_STYLE}
                      >
                        ✗ No-lift
                      </button>
                    </div>
                    {showHint && hintKg != null && (
                      <div data-meet-hint={`${lift}-${idx + 1}`} style={HINT_SM}>
                        {L(
                          `Подсказка следующего веса: ${hintKg} кг${hintNote}`,
                          `Next weight hint: ${hintKg} kg${hintNote}`,
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </SectionCard>

      <SectionCard
        icon="📋"
        title={L('Warm-up room / таймлайн', 'Warm-up room / timeline')}
        subtitle={L('Разминка до opener и окно попытки', 'Warm-up to opener and attempt window')}
      >
        <div style={{ ...COL, gap: 8 }}>
          {[
            {
              lift: 'snatch' as MeetLift,
              label: L('Рывок', 'Snatch'),
              opener: state.snatch[0]?.weightKg ?? 0,
              steps: meetDayPlan.snatch,
            },
            {
              lift: 'cleanJerk' as MeetLift,
              label: L('Толчок', 'Clean & Jerk'),
              opener: state.cleanJerk[0]?.weightKg ?? 0,
              steps: meetDayPlan.cleanJerk,
            },
          ].map((block) => (
            <div key={block.lift} data-meet-timeline={block.lift} style={{ ...COL, gap: 3 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: TEXT_1 }}>
                {L(`${block.label}: opener ${block.opener} кг`, `${block.label}: opener ${block.opener} kg`)}
              </div>
              {block.steps.length === 0 ? (
                <div style={HINT_SM}>
                  {L(
                    'Нет opener — таймлайн появится после ввода веса первой попытки.',
                    'No opener — the timeline will appear after entering the first attempt weight.',
                  )}
                </div>
              ) : (
                block.steps.map((s, i) => (
                  <div key={i} style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
                    {L(
                      `−${s.minutesBefore} мин · ${s.activity}${
                        s.weight != null ? ` · ${s.weight}кг×${s.reps ?? 1}` : ''
                      }`,
                      `−${s.minutesBefore} min · ${s.activity}${
                        s.weight != null ? ` · ${s.weight}kg×${s.reps ?? 1}` : ''
                      }`,
                    )}
                  </div>
                ))
              )}
            </div>
          ))}
          <div style={HINT_SM}>
            {L(
              `Окно попытки: ${
                meetDayPlan.attemptWindowMin != null ? `${meetDayPlan.attemptWindowMin} мин (оценка)` : '—'
              } · два подхода подряд: ${meetDayPlan.followingSelfMin} мин`,
              `Attempt window: ${
                meetDayPlan.attemptWindowMin != null ? `${meetDayPlan.attemptWindowMin} min (estimate)` : '—'
              } · two consecutive attempts: ${meetDayPlan.followingSelfMin} min`,
            )}
          </div>
          {meetDayPlan.notes.map((note, i) => (
            <div key={i} style={HINT_SM}>
              • {note}
            </div>
          ))}
          <div style={HINT_SM}>
            {L('Источник:', 'Source:')} {meetDayPlan.source}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon="📤"
        title={L('Протокол старта', 'Attempt protocol')}
        subtitle={L('Attempt sheet — копирование и превью', 'Attempt sheet — copy and preview')}
      >
        <div style={ROW}>
          <button type="button" onClick={() => void copyProtocol()} style={BTN_SMALL}>
            {L('Копировать протокол старта', 'Copy attempt protocol')}
          </button>
        </div>
        {copyStatus && (
          <div
            data-meet-copy-status={copyStatus}
            role="status"
            aria-live="polite"
            style={{ fontSize: 12, color: copyStatus === 'ok' ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
          >
            {copyStatus === 'ok'
              ? L('Протокол скопирован', 'Protocol copied')
              : L('Не удалось скопировать — текст протокола ниже', 'Copy failed — protocol text is below')}
          </div>
        )}
        <pre
          data-meet-protocol
          style={{
            margin: 0,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            fontSize: 11,
            lineHeight: 1.5,
            color: TEXT_1,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 10,
            padding: '10px 12px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          }}
        >
          {protocolText}
        </pre>
      </SectionCard>

      <InfoBanner tone="info" live={false}>
        {L(
          `IWF TCRR 2025 §6.6.7–6.6.12: ${IWF_TIME_ALLOWANCE_SEC / 60} мин (${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC / 60} мин при двух подходах подряд), последний вызов за ${IWF_FINAL_CALL_SEC} с, ${IWF_MAX_WEIGHT_CHANGES} изменения в карточке; таймеры — помощник, решение судьи главнее; 20-кг правило и шаг ${IWF_MIN_INCREMENT_KG} кг.`,
          `IWF TCRR 2025 §6.6.7–6.6.12: ${IWF_TIME_ALLOWANCE_SEC / 60} min (${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC / 60} min for two consecutive attempts), final call ${IWF_FINAL_CALL_SEC} s before, ${IWF_MAX_WEIGHT_CHANGES} changes on the card; timers are an aid, the referee's decision prevails; 20-kg rule and ${IWF_MIN_INCREMENT_KG} kg increment.`,
        )}
      </InfoBanner>
    </div>
  );
};

export default StrengthMeetDay;
