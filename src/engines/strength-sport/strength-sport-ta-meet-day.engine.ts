/**
 * strength-sport-ta-meet-day.engine.ts — таймлайн соревновательного дня ТА.
 *
 * Практика тренеров (Catalyst Athletics, USAW «Counting Attempts», Takano,
 * OlyLiftPlan 2026): разминка идёт от 60 мин до выхода, последняя разминочная
 * — 90-95% opener за ~10 мин, вызов opener за ~5 мин; количество попыток до
 * выхода зависит от размера потока и порядка. Это ориентир, не правило IWF.
 *
 * IWF TCRR 2025 §6.6.7-6.6.12: 1 мин на подход, 2 мин при двух подряд,
 * последний вызов за 30 с. Тайминг карточки — в strength-sport-ta-card.engine.ts.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import {
  buildAttemptCardGuide,
  IWF_FINAL_CALL_SEC,
  IWF_MAX_WEIGHT_CHANGES,
  IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC,
  IWF_TIME_ALLOWANCE_SEC,
  type AttemptCardGuide,
} from './strength-sport-ta-card.engine';
import { nextAttemptAfterMake } from './strength-sport-attempts.engine';

export interface MeetDayInput {
  snatchOpener: number;
  cleanJerkOpener: number;
  /** Размер потока (сколько атлетов в группе) — для оценки окна между попытками. */
  flightSize?: number | null;
  /** Стратегия только для подписи; таймлайн от неё не зависит. */
  strategy?: string | null;
}

export interface MeetDayStep {
  minutesBefore: number;
  activity: string;
  pctOfOpener?: number;
  weight?: number;
  reps?: number;
}

export interface MeetDayPlan {
  snatch: MeetDayStep[];
  cleanJerk: MeetDayStep[];
  attemptWindowMin: number | null;
  followingSelfMin: number;
  notes: string[];
  source: string;
}

const STEPS: Array<{ minutesBefore: number; activity: string; pct?: number; reps?: number }> = [
  { minutesBefore: 60, activity: 'Прибытие, check-in, подтвердить opener; общая разминка 10 мин' },
  { minutesBefore: 45, activity: 'Общая разминка: велосипед/гребля, мобильность' },
  { minutesBefore: 35, activity: 'Пустой гриф, техника рывка/взятия' },
  { minutesBefore: 25, activity: '50–65% opener', pct: 0.575, reps: 3 },
  { minutesBefore: 18, activity: '75–80% opener — решение об opener', pct: 0.775, reps: 2 },
  { minutesBefore: 10, activity: '90–95% opener — подтвердить opener', pct: 0.925, reps: 1 },
  { minutesBefore: 5, activity: 'Вызов opener на табло', pct: 1, reps: 1 },
];

function roundKg(v: number): number {
  return Math.round(v);
}

function timeline(opener: number): MeetDayStep[] {
  if (!(opener > 0)) return [];
  return STEPS.map((s) => ({
    minutesBefore: s.minutesBefore,
    activity: s.activity,
    pctOfOpener: s.pct,
    weight: s.pct != null ? roundKg(opener * s.pct) : undefined,
    reps: s.reps,
  }));
}

export function buildMeetDayPlan(input: MeetDayInput): MeetDayPlan {
  const flight = Number(input.flightSize);
  const attemptWindowMin = Number.isFinite(flight) && flight > 0 ? Math.round(flight * 1.0 * 10) / 10 : null;
  return {
    snatch: timeline(input.snatchOpener),
    cleanJerk: timeline(input.cleanJerkOpener),
    attemptWindowMin,
    followingSelfMin: 2,
    notes: [
      'Разминка: 60 → 45 → 35 → 25 → 18 → 10 → 5 мин до выхода; последняя — 90–95% opener.',
      'USAW: ориентир «5 кг / 3 попытки» — одна разминочная на 3 попытки на платформе; 1 попытка ≈ 1 мин.',
      'Opener — вес, который берёшь на худшем тренировочном дне; не PR (OlyLiftPlan 2026).',
      'Окно между попытками — оценка по размеру потока (1 мин/атлет), не гарантия; следи за табло.',
      'После успешной попытки — +1 кг по IWF; после промаха не поднимай третью выше второй.',
    ],
    source:
      'Catalyst Athletics (warm-up/taper), USAW «Counting Attempts» (5 кг/3 попытки), Takano Weightlifting, OlyLiftPlan attempt selection 2026; IWF TCRR 2025 §6.6.7-6.6.12',
  };
}

// ─── P1-2: режим соревновательного дня «Старт» ───────────────────────────────

export type MeetLift = 'snatch' | 'cleanJerk';
export type MeetResult = 'pending' | 'good' | 'no_lift';

export interface MeetAttemptState {
  weightKg: number;
  result: MeetResult;
}

export interface MeetSessionState {
  planId: string;
  /** YYYY-MM-DD (дата старта, если известна). */
  date?: string;
  athlete?: string;
  snatch: MeetAttemptState[];
  cleanJerk: MeetAttemptState[];
  currentLift: MeetLift;
  currentAttempt: 0 | 1 | 2;
  /** 0..2 — сколько изменений веса в карточке использовано. */
  changesUsed: number;
  /** 2-минутная ситуация (два подхода подряд). */
  followingSelf?: boolean;
  /** Декларация в первые 30 с 2-минутного подхода (IWF TCRR 2025 §6.6.12). */
  declaredWithin30s?: boolean;
  timerRunning?: boolean;
  timerElapsedSec?: number;
  /** Обратный отсчёт разминки (секунды, сохранение). */
  setupCountdownSec?: number;
}

export const MEET_SESSION_KEY = 'he_ss_meet_day_session_v1';
const MEET_SETUP_COUNTDOWN_DEFAULT_SEC = 90;

type AttemptTriple = [number, number, number];

function positiveAttemptWeight(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function attemptTriple(
  attempts: { opener?: unknown; second?: unknown; third?: unknown } | null | undefined,
): AttemptTriple {
  if (!attempts || typeof attempts !== 'object') return [0, 0, 0];
  return [
    positiveAttemptWeight(attempts.opener),
    positiveAttemptWeight(attempts.second),
    positiveAttemptWeight(attempts.third),
  ];
}

/** Заявки 3+3 из плана ТА; без wlMeetPlan — нули (не выдумываем веса). */
export function meetAttemptsFromPlan(plan: StrengthSportPlan): {
  snatch: AttemptTriple;
  cleanJerk: AttemptTriple;
} {
  const meet = plan?.wlMeetPlan;
  return {
    snatch: attemptTriple(meet?.snatch),
    cleanJerk: attemptTriple(meet?.cleanJerk),
  };
}

function pendingAttempts(weights: AttemptTriple): MeetAttemptState[] {
  return weights.map((weightKg) => ({ weightKg, result: 'pending' as MeetResult }));
}

export function emptyMeetSession(plan: StrengthSportPlan): MeetSessionState {
  const attempts = meetAttemptsFromPlan(plan);
  return {
    planId: typeof plan?.id === 'string' ? plan.id : '',
    snatch: pendingAttempts(attempts.snatch),
    cleanJerk: pendingAttempts(attempts.cleanJerk),
    currentLift: 'snatch',
    currentAttempt: 0,
    changesUsed: 0,
    followingSelf: false,
    declaredWithin30s: false,
    timerRunning: false,
    timerElapsedSec: 0,
    setupCountdownSec: MEET_SETUP_COUNTDOWN_DEFAULT_SEC,
  };
}

function normalizeLoadedAttempts(raw: unknown): MeetAttemptState[] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const out: MeetAttemptState[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const a = item as Record<string, unknown>;
    if (typeof a.weightKg !== 'number' || !Number.isFinite(a.weightKg) || a.weightKg < 0) return null;
    if (a.result !== 'pending' && a.result !== 'good' && a.result !== 'no_lift') return null;
    out.push({ weightKg: a.weightKg, result: a.result });
  }
  return out;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

/** Прочитать сессию старта из localStorage; битые данные → null, без исключений. */
export function loadMeetSession(planId?: string): MeetSessionState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MEET_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const p = parsed as Record<string, unknown>;
    if (typeof p.planId !== 'string' || p.planId === '') return null;
    if (planId !== undefined && p.planId !== planId) return null;
    const snatch = normalizeLoadedAttempts(p.snatch);
    const cleanJerk = normalizeLoadedAttempts(p.cleanJerk);
    if (!snatch || !cleanJerk) return null;
    const currentLift: MeetLift = p.currentLift === 'cleanJerk' ? 'cleanJerk' : 'snatch';
    const currentAttempt = clampInt(p.currentAttempt, 0, 2, 0) as 0 | 1 | 2;
    const changesUsed = clampInt(p.changesUsed, 0, IWF_MAX_WEIGHT_CHANGES, 0);
    const timerElapsedRaw = typeof p.timerElapsedSec === 'number' ? p.timerElapsedSec : Number(p.timerElapsedSec);
    const timerElapsedSec = Number.isFinite(timerElapsedRaw) && timerElapsedRaw >= 0 ? timerElapsedRaw : 0;
    const setupRaw = typeof p.setupCountdownSec === 'number' ? p.setupCountdownSec : Number(p.setupCountdownSec);
    const setupCountdownSec = Number.isFinite(setupRaw) && setupRaw >= 0 ? setupRaw : MEET_SETUP_COUNTDOWN_DEFAULT_SEC;
    const state: MeetSessionState = {
      planId: p.planId,
      snatch,
      cleanJerk,
      currentLift,
      currentAttempt,
      changesUsed,
      followingSelf: p.followingSelf === true,
      declaredWithin30s: p.declaredWithin30s === true,
      timerRunning: p.timerRunning === true,
      timerElapsedSec,
      setupCountdownSec,
    };
    if (typeof p.date === 'string' && p.date !== '') state.date = p.date;
    if (typeof p.athlete === 'string' && p.athlete !== '') state.athlete = p.athlete;
    return state;
  } catch {
    return null;
  }
}

export function saveMeetSession(state: MeetSessionState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (!state || typeof state !== 'object') return false;
    localStorage.setItem(MEET_SESSION_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function markMeetResult(
  state: MeetSessionState,
  lift: MeetLift,
  attemptIdx: number,
  result: MeetResult,
): MeetSessionState {
  if (!state || (lift !== 'snatch' && lift !== 'cleanJerk')) return state;
  if (result !== 'pending' && result !== 'good' && result !== 'no_lift') return state;
  const idx = Math.trunc(Number(attemptIdx));
  if (!Number.isFinite(idx) || idx < 0 || idx > 2) return state;
  const list = state[lift];
  if (!Array.isArray(list) || !list[idx]) return state;
  const nextList = list.map((a, i) => (i === idx ? { ...a, result } : a));
  return lift === 'snatch' ? { ...state, snatch: nextList } : { ...state, cleanJerk: nextList };
}

/** Авто-переход: 1→2→3; после 3-й рывка → толчок 1; после 3-й толчка остаёмся на последней. */
export function advanceMeetAttempt(state: MeetSessionState): MeetSessionState {
  if (!state) return state;
  const cur = clampInt(state.currentAttempt, 0, 2, 0) as 0 | 1 | 2;
  const lift: MeetLift = state.currentLift === 'cleanJerk' ? 'cleanJerk' : 'snatch';
  // Новый подход — декларация ≤30 с (2-мин ситуация) не переносится: её нужно дать заново
  // (false = «ещё не заявлена» → право на изменения в 2-мин ситуации не действует до «да»).
  if (cur < 2) return { ...state, currentLift: lift, currentAttempt: (cur + 1) as 0 | 1 | 2, declaredWithin30s: false };
  if (lift === 'snatch') return { ...state, currentLift: 'cleanJerk', currentAttempt: 0, declaredWithin30s: false };
  return state;
}

/** Изменить вес попытки по правилам карточки IWF (шаг 1 кг, 2 изменения, уменьшение — до старта таймера). */
export function setMeetAttemptWeight(
  state: MeetSessionState,
  lift: MeetLift,
  attemptIdx: number,
  newKg: number,
  opts?: { timerStarted?: boolean; declaredWithin30s?: boolean },
): { state: MeetSessionState; ok: boolean; warning?: string; guide: AttemptCardGuide } {
  const declared = opts?.declaredWithin30s ?? state?.declaredWithin30s;
  const guideBase = {
    followingSelf: state?.followingSelf,
    declaredWithin30s: declared,
    changesUsed: state?.changesUsed,
    timerStarted: opts?.timerStarted,
  };
  const liftValid = lift === 'snatch' || lift === 'cleanJerk';
  const idx = Math.trunc(Number(attemptIdx));
  const idxValid = Number.isFinite(idx) && idx >= 0 && idx <= 2;
  const kgValid = typeof newKg === 'number' && Number.isFinite(newKg) && newKg > 0;
  if (!liftValid || !idxValid || !kgValid) {
    const guide = buildAttemptCardGuide({ ...guideBase, requestedChange: 'none' });
    return {
      state,
      ok: false,
      warning: !kgValid
        ? 'Некорректный вес: укажите число больше 0 кг.'
        : 'Некорректная попытка: ожидается вид (рывок/толчок) и номер 1-3.',
      guide,
    };
  }
  if (Math.abs(newKg - Math.round(newKg)) > 1e-9) {
    const guide = buildAttemptCardGuide({ ...guideBase, requestedChange: 'none' });
    return {
      state,
      ok: false,
      warning: 'Шаг веса — 1 кг (IWF TCRR 2025 §6.6.2)',
      guide,
    };
  }
  const list = state[lift];
  const current = Array.isArray(list) ? list[idx] : undefined;
  if (!current) {
    const guide = buildAttemptCardGuide({ ...guideBase, requestedChange: 'none' });
    return { state, ok: false, warning: 'Попытка не найдена в сессии старта.', guide };
  }
  const oldKg = current.weightKg;
  if (newKg === oldKg) {
    const guide = buildAttemptCardGuide({ ...guideBase, requestedChange: 'none' });
    return { state, ok: true, guide };
  }
  const requestedChange: 'increase' | 'decrease' = newKg < oldKg ? 'decrease' : 'increase';
  const guide = buildAttemptCardGuide({ ...guideBase, requestedChange });
  if (guide.lostChanges) {
    return {
      state,
      ok: false,
      warning:
        guide.warnings[0] ??
        'Декларация не дана в первые 30 с 2-минутного подхода — право на 2 изменения потеряно, остаётся автопрогрессия +1 кг (TCRR 6.6.12).',
      guide,
    };
  }
  if (requestedChange === 'decrease' && !guide.canDecrease) {
    return {
      state,
      ok: false,
      warning:
        guide.warnings[0] ??
        'Уменьшение веса запрещено: таймер спортсмена уже запущен или изменения в карточке исчерпаны (IWF TCRR 2025 §6.6.10/6.6.12).',
      guide,
    };
  }
  if (requestedChange === 'increase' && !guide.canChange) {
    return {
      state,
      ok: false,
      warning:
        guide.warnings[0] ??
        'Изменения веса в карточке исчерпаны — остаётся автопрогрессия +1 кг после успешной попытки (IWF TCRR 2025 §6.6.10/6.6.12).',
      guide,
    };
  }
  const nextList = list.map((a, i) => (i === idx ? { ...a, weightKg: newKg } : a));
  const used = clampInt(state.changesUsed, 0, IWF_MAX_WEIGHT_CHANGES, 0);
  const changesUsed = Math.min(IWF_MAX_WEIGHT_CHANGES, used + 1);
  const declaredPatch = opts?.declaredWithin30s !== undefined ? { declaredWithin30s: opts.declaredWithin30s } : {};
  const nextState: MeetSessionState =
    lift === 'snatch'
      ? { ...state, snatch: nextList, changesUsed, ...declaredPatch }
      : { ...state, cleanJerk: nextList, changesUsed, ...declaredPatch };
  return { state: nextState, ok: true, guide };
}

function bestGoodKg(list: MeetAttemptState[] | undefined): number {
  if (!Array.isArray(list)) return 0;
  let best = 0;
  for (const a of list) {
    if (!a || a.result !== 'good') continue;
    const w = Number(a.weightKg);
    if (Number.isFinite(w) && w > best) best = w;
  }
  return best;
}

/** Тотал: сумма лучших зачтённых (good) попыток рывка и толчка; нет good → 0. */
export function meetTotalKg(state: MeetSessionState): number {
  if (!state) return 0;
  return bestGoodKg(state.snatch) + bestGoodKg(state.cleanJerk);
}

/**
 * Подсказка веса следующей попытки: после успеха +1 кг (IWF TCRR 2025 §6.6.3),
 * после промаха — повтор веса (третья не выше второй), для opener — текущий вес.
 */
export function suggestNextMeetWeight(state: MeetSessionState, lift: MeetLift, attemptIdx: number): number {
  if (!state || (lift !== 'snatch' && lift !== 'cleanJerk')) return 0;
  const list = state[lift];
  if (!Array.isArray(list)) return 0;
  const idx = clampInt(attemptIdx, 0, 2, 0);
  const cur = list[idx];
  const curKg = cur && Number.isFinite(Number(cur.weightKg)) ? Number(cur.weightKg) : 0;
  if (idx === 0) return curKg;
  const prev = list[idx - 1];
  if (!prev) return curKg;
  const prevKg = Number(prev.weightKg);
  if (!Number.isFinite(prevKg) || prevKg <= 0) return curKg;
  if (prev.result === 'good') return nextAttemptAfterMake(prevKg);
  if (prev.result === 'no_lift') return prevKg;
  return curKg;
}

/** Состояние таймера попытки: 60/120 с, последний вызов 30 с, сигналы 30 и (для 2 мин) 90 с. */
export function meetTimerState(
  elapsedSec: number,
  opts?: { followingSelf?: boolean; finalCallSec?: number },
): {
  allowanceSec: 60 | 120;
  remainingSec: number;
  finalCallSec: number;
  isFinalCall: boolean;
  expired: boolean;
  signalsAtSec: number[];
  nextSignalInSec: number | null;
  label: string;
} {
  const followingSelf = opts?.followingSelf === true;
  const allowanceSec: 60 | 120 = followingSelf ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
  const customFinal = opts?.finalCallSec;
  const finalCallSec =
    typeof customFinal === 'number' && Number.isFinite(customFinal) && customFinal >= 0
      ? customFinal
      : IWF_FINAL_CALL_SEC;
  const rawElapsed = typeof elapsedSec === 'number' && Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  const remainingSec = Math.max(0, allowanceSec - rawElapsed);
  const isFinalCall = remainingSec <= finalCallSec;
  const expired = remainingSec <= 0;
  const guide = buildAttemptCardGuide({ followingSelf });
  const signalsAtSec = [...guide.warningSec].sort((a, b) => a - b);
  const nextSignalInSec = signalsAtSec.find((s) => s > rawElapsed) ?? null;
  const labelSec = Math.max(0, Math.ceil(remainingSec));
  const label = `${Math.floor(labelSec / 60)}:${String(labelSec % 60).padStart(2, '0')}`;
  return {
    allowanceSec,
    remainingSec,
    finalCallSec,
    isFinalCall,
    expired,
    signalsAtSec,
    nextSignalInSec,
    label,
  };
}

function sheetResultLabel(result: unknown): string {
  if (result === 'good') return 'успех';
  if (result === 'no_lift') return 'промах';
  return '—';
}

/** Табличный протокол старта (attempt sheet) для копирования/печати. */
export function buildAttemptSheetText(
  state: MeetSessionState,
  meta?: { athlete?: string; date?: string; planTitle?: string },
): string {
  const lines: string[] = [];
  lines.push('Протокол старта');
  const athlete = meta?.athlete ?? state?.athlete;
  const date = meta?.date ?? state?.date;
  if (athlete) lines.push(`Атлет: ${athlete}`);
  if (date) lines.push(`Дата: ${date}`);
  if (meta?.planTitle) lines.push(`План: ${meta.planTitle}`);
  lines.push('Попытка;Рывок;Результат;Толчок;Результат');
  const snatch = Array.isArray(state?.snatch) ? state.snatch : [];
  const cleanJerk = Array.isArray(state?.cleanJerk) ? state.cleanJerk : [];
  for (let i = 0; i < 3; i++) {
    const s = snatch[i];
    const c = cleanJerk[i];
    lines.push(
      `${i + 1};${s ? s.weightKg : 0};${s ? sheetResultLabel(s.result) : '—'};${c ? c.weightKg : 0};${
        c ? sheetResultLabel(c.result) : '—'
      }`,
    );
  }
  lines.push(`Тотал: ${meetTotalKg(state)} кг`);
  const used = clampInt(state?.changesUsed, 0, IWF_MAX_WEIGHT_CHANGES, 0);
  lines.push(`Изменения веса в карточке: ${used}/${IWF_MAX_WEIGHT_CHANGES}`);
  lines.push('Источник: IWF TCRR 2025 §6.6.2-6.6.12 (шаг 1 кг, 20-кг правило, 2 изменения в карточке).');
  return lines.join('\n');
}
