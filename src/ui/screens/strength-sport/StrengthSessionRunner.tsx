/**
 * StrengthSessionRunner.tsx — тренажёр тренировки ТА/стронга (P1-1, session runner).
 *
 * Самодостаточная панель: выбор недели/сессии, сет-за-сетом (вес/повторы/RPE,
 * «✓ Сделано» / «✗ Промах»), таймер отдыха, авто-блины, warm-up генератор,
 * «следующий вес» (с историей прошлых недель), подстановка прошлых успешных значений
 * (↺) и список неотмеченных плановых сетов, итоги сессии (e1RM/объём/PR) и отчёт цикла.
 * Всё хранится локально (localStorage через strength-sport-session-runner.engine),
 * сетевых запросов нет. e1RM — оценка Эпли (ориентир, не результат).
 */
import React from 'react';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from '../../../engines/strength-sport/strength-sport.types';
import {
  buildSessionReportText,
  cycleReport,
  loadSessionLog,
  makeSetLog,
  popLastSessionSetLog,
  saveSessionLog,
  sessionLogAnalytics,
  sessionSummary,
  suggestNextWeight,
  upsertSessionSetLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  historyLogsForPlan,
  missingPlannedSlots,
  previousValuesForExercise,
  type MissingPlannedSlot,
} from '../../../engines/strength-sport/strength-sport-runner-history.engine';
import { platesFor, platesLabel } from '../../../engines/strength-sport/strength-sport-plates.engine';
import { warmupRampFor } from '../../../engines/strength-sport/strength-sport-warmup';
import {
  ACCENT,
  ACCENT_BORDER,
  ACCENT_STRONG,
  Badge,
  BTN_SMALL,
  ChipToggle,
  COL,
  HINT_SM,
  Highlight,
  InfoBanner,
  INPUT,
  LABEL,
  PHASE_RU,
  RADIUS_MD,
  RADIUS_SM,
  ROW,
  SectionCard,
  SEPARATOR,
  SESSION_TAG_RU,
  StatTile,
  TEXT_1,
  TEXT_3,
} from './StrengthUI';
import { copyText } from './clipboard';

export interface StrengthSessionRunnerProps {
  plan: StrengthSportPlan;
  initialWeek?: number;
  initialDay?: number;
  onClose?: () => void;
  onLogChange?: (action?: 'recorded' | 'undone') => void;
  /** Открыт из карточки прогресса: прокрутить к раннеру и сфокусировать «Закрыть». */
  autoFocusClose?: boolean;
}

const MADE_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 110px',
  minHeight: 44,
  background: 'rgba(48,209,88,0.16)',
  border: '0.5px solid rgba(48,209,88,0.40)',
  color: TEXT_1,
};

const MISS_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 110px',
  minHeight: 44,
  background: 'rgba(255,159,10,0.16)',
  border: '0.5px solid rgba(255,159,10,0.40)',
  color: TEXT_1,
};

const NUMBER_INPUT: React.CSSProperties = {
  ...INPUT,
  minHeight: 44,
  padding: '10px 12px',
  boxSizing: 'border-box',
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
};

const round1 = (n: number): number => Math.round((Number(n) || 0) * 10) / 10;
const fmtKg = (n: number): string => String(round1(n));

function parseNum(raw: string | undefined): number {
  const s = String(raw ?? '')
    .replace(',', '.')
    .trim();
  if (s === '') return NaN;
  return Number(s);
}

type DraftFields = { weight?: string; reps?: string; rpe?: string };

/** Черновик слота занят, если пользователь уже ввёл хотя бы одно поле (вес/повторы/RPE). */
function isDraftOccupied(d: DraftFields | undefined): boolean {
  return !!d && (d.weight !== undefined || d.reps !== undefined || d.rpe !== undefined);
}

function draftPatchFromActual(actual: { weightKg: number; reps: number; rpe: number | null }): DraftFields {
  const patch: DraftFields = { weight: String(actual.weightKg), reps: String(actual.reps) };
  if (actual.rpe != null) patch.rpe = String(actual.rpe);
  return patch;
}

/** workSets; если пусто — fallback из exercise.sets/weight (+ повторы из ex.reps). */
function setsForExercise(ex: StrengthSportExercise): StrengthSportSet[] {
  if (Array.isArray(ex.workSets) && ex.workSets.length) return ex.workSets;
  const count = Math.max(0, Math.round(Number(ex.sets) || 0));
  const nums = String(ex.reps ?? '').match(/\d+/g);
  const parsedReps = nums && nums.length ? Number(nums[nums.length - 1]) : 0;
  const targetReps = parsedReps > 0 ? parsedReps : 1;
  return Array.from({ length: count }, () => ({
    reps: targetReps,
    rir: Number(ex.rir) || 0,
    weight: Number(ex.weight) || 0,
  }));
}

function restForSet(ws: StrengthSportSet | undefined, ex: StrengthSportExercise | undefined): number {
  const raw = ws?.restSeconds ?? ex?.restSeconds ?? 120;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 120;
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const StrengthSessionRunner: React.FC<StrengthSessionRunnerProps> = ({
  plan,
  initialWeek,
  initialDay,
  onClose,
  onLogChange,
  autoFocusClose,
}) => {
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const findInitialWeek = (): StrengthSportWeek | undefined =>
    (initialWeek != null ? weeks.find((w) => w.week === initialWeek) : undefined) ?? weeks[0];
  const fallbackWeek = findInitialWeek();
  const fallbackSessions = fallbackWeek?.sessions || [];
  const fallbackSession =
    (initialDay != null ? fallbackSessions.find((s) => s.day === initialDay) : undefined) ?? fallbackSessions[0];
  const fallbackEx = fallbackSession?.exercises?.[0];
  const fallbackRest = restForSet(fallbackEx ? setsForExercise(fallbackEx)[0] : undefined, fallbackEx);

  const [weekNo, setWeekNo] = React.useState<number | undefined>(fallbackWeek?.week);
  const [dayNo, setDayNo] = React.useState<number | undefined>(fallbackSession?.day);
  const [logs, setLogs] = React.useState<SSessionSetLog[]>(() => loadSessionLog());
  const [drafts, setDrafts] = React.useState<Record<string, { weight?: string; reps?: string; rpe?: string }>>({});
  const [copyMsg, setCopyMsg] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);
  const [undoMsg, setUndoMsg] = React.useState<string | null>(null);
  /** Отдельное состояние отказа отмены: не смешивается с баннером «сет в памяти» (saveError). */
  const [undoError, setUndoError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  /** Статус подстановки прошлых значений (только черновики; в журнал пишется лишь по «Сделано/Промах»). */
  const [historyStatus, setHistoryStatus] = React.useState<string | null>(null);
  // Очередь сетов, которые не удалось записать в localStorage: не теряем их
  // и досохраняем вместе со следующим успешным сохранением.
  const pendingRef = React.useRef<SSessionSetLog[]>([]);
  const [restDuration, setRestDuration] = React.useState<number>(fallbackRest);
  const [restLeft, setRestLeft] = React.useState<number>(fallbackRest);
  const [restRunning, setRestRunning] = React.useState<boolean>(false);
  /** Дедлайн таймера отдыха (Date.now()+ms): остаток считается от него, не накоплением тиков. */
  const restEndsAtRef = React.useRef<number | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const closeBtnRef = React.useRef<HTMLButtonElement>(null);

  const planId = plan?.id;

  // Смена плана — перечитать локальный журнал, сбросить pending/черновики/выбор
  // недели-сессии старого плана, иначе они «воскреснут» или покажут чужой план.
  React.useEffect(() => {
    pendingRef.current = [];
    setLogs(loadSessionLog());
    setSaveError(false);
    setUndoMsg(null);
    setUndoError(null);
    setHistoryStatus(null);
    setDrafts({});
    setCopyMsg(null);
    setCopyStatus(null);
    setRestRunning(false);
    restEndsAtRef.current = null;
    const w0 = (initialWeek != null ? weeks.find((w) => w.week === initialWeek) : undefined) ?? weeks[0];
    const s0 = (initialDay != null ? w0?.sessions.find((s) => s.day === initialDay) : undefined) ?? w0?.sessions[0];
    setWeekNo(w0?.week);
    setDayNo(s0?.day);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  // Открытие из «Прогресса по журналу»: прокрутить к раннеру и сфокусировать кнопку закрытия.
  React.useEffect(() => {
    if (!autoFocusClose) return;
    const root = rootRef.current;
    if (root && typeof (root as any).scrollIntoView === 'function') {
      try {
        (root as any).scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch {
        /* среда без scrollIntoView */
      }
    }
    const btn = closeBtnRef.current;
    if (btn && typeof btn.focus === 'function') {
      try {
        btn.focus({ preventScroll: true } as any);
      } catch {
        try {
          btn.focus();
        } catch {
          /* фокус недоступен */
        }
      }
    }
  }, [autoFocusClose]);

  // Эффективная неделя/сессия: если сохранённый выбор исчез (например, сменился план) —
  // безопасный фолбэк на первую неделю/первую сессию; пустое состояние не ломает рендер.
  const weekObj = (weekNo != null ? weeks.find((w) => w.week === weekNo) : undefined) ?? weeks[0] ?? null;
  const sessions = weekObj?.sessions || [];
  const sessionObj = (dayNo != null ? sessions.find((s) => s.day === dayNo) : undefined) ?? sessions[0] ?? null;
  const effWeek = weekObj?.week ?? 0;
  const effDay = sessionObj?.day ?? 0;
  const exerciseList = sessionObj?.exercises || [];

  // Смена сессии — таймер отдыха на первый сет первого упражнения.
  React.useEffect(() => {
    const ex0 = sessionObj?.exercises?.[0];
    const ws0 = ex0 ? setsForExercise(ex0)[0] : undefined;
    const next = restForSet(ws0, ex0);
    setRestDuration(next);
    setRestLeft(next);
    setRestRunning(false);
    restEndsAtRef.current = null;
    setCopyMsg(null);
    setCopyStatus(null);
    setUndoMsg(null);
    setUndoError(null);
    setHistoryStatus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, effWeek, effDay]);

  // Таймер отдыха по дедлайну (Date.now()+ms): в фоне WebView интервалы дрейфуют,
  // поэтому остаток на каждом тике и на visibilitychange считается от дедлайна.
  React.useEffect(() => {
    if (!restRunning) return;
    const tick = () => {
      const end = restEndsAtRef.current;
      if (end == null) return;
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRestLeft(remaining);
      if (remaining <= 0) {
        restEndsAtRef.current = null;
        setRestRunning(false);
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
  }, [restRunning]);

  React.useEffect(() => {
    if (restRunning && restLeft <= 0) setRestRunning(false);
  }, [restLeft, restRunning]);

  // Канонические логи плана (фильтр planId + дедуп слота): та же политика, что summary/отчёт.
  const planLogs = React.useMemo(() => historyLogsForPlan(plan, logs), [plan, logs]);
  const sessionLogs = React.useMemo(
    () => planLogs.filter((l) => Number(l.week) === effWeek && Number(l.day) === effDay),
    [planLogs, effWeek, effDay],
  );

  const summary = React.useMemo(
    () => sessionSummary(plan, logs, { week: effWeek, day: effDay }),
    [plan, logs, effWeek, effDay],
  );
  const report = React.useMemo(() => cycleReport(plan, logs), [plan, logs]);
  const analytics = React.useMemo(() => sessionLogAnalytics(plan, logs), [plan, logs]);
  const missingInfo = React.useMemo(
    () => missingPlannedSlots(plan, logs, { week: effWeek, day: effDay }),
    [plan, logs, effWeek, effDay],
  );
  const prevValuesByExIdx = React.useMemo(() => {
    const map = new Map<number, ReturnType<typeof previousValuesForExercise>>();
    exerciseList.forEach((ex, exIdx) => {
      map.set(
        exIdx,
        previousValuesForExercise(plan, logs, {
          week: effWeek,
          day: effDay,
          exerciseId: ex.id,
          setCount: setsForExercise(ex).length,
        }),
      );
    });
    return map;
  }, [plan, logs, effWeek, effDay, exerciseList]);
  const hasPendingForPlan = pendingRef.current.some((p) => p && p.planId === planId);
  const hasPlanLogs =
    React.useMemo(() => logs.some((l) => l && l.planId === planId), [logs, planId]) || hasPendingForPlan;

  const undoLastSet = () => {
    setUndoError(null);
    // Pending-сеты живут только в памяти: отмена снимает последний из них без записи
    // в localStorage (сохранённый журнал не меняем).
    const pending = pendingRef.current;
    let pendingIdx = -1;
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i] && pending[i].planId === plan.id) {
        pendingIdx = i;
        break;
      }
    }
    if (pendingIdx >= 0) {
      const removedPending = pending[pendingIdx];
      pendingRef.current = [...pending.slice(0, pendingIdx), ...pending.slice(pendingIdx + 1)];
      setSaveError(pendingRef.current.some((p) => p && p.planId === plan.id));
      const name = removedPending.exerciseName || removedPending.exerciseId || 'сет';
      setUndoMsg(
        `Сет отменён: ${name} · нед. ${removedPending.week}, день ${removedPending.day}, сет ${Number(removedPending.setIndex) + 1}`,
      );
      onLogChange?.('undone');
      return;
    }
    const { log: nextLog, removed } = popLastSessionSetLog(logs, { planId: plan.id });
    if (!removed) return;
    const ok = saveSessionLog(nextLog);
    if (!ok) {
      // Не применяем удаление в UI, если storage отказал: иначе следующий
      // recordSet перечитает старый лог и «воскресит» сет. Это отдельное состояние
      // (undoError), а не «сет в памяти» (saveError) — тексты не смешиваются.
      setUndoMsg(null);
      setUndoError('⚠ Не удалось отменить сет: журнал не перезаписан (квота)');
      return;
    }
    pendingRef.current = [];
    setLogs(nextLog);
    setSaveError(false);
    setUndoError(null);
    const name = removed.exerciseName || removed.exerciseId || 'сет';
    setUndoMsg(`Сет отменён: ${name} · нед. ${removed.week}, день ${removed.day}, сет ${Number(removed.setIndex) + 1}`);
    onLogChange?.('undone');
  };

  const selectWeek = (w: StrengthSportWeek) => {
    setWeekNo(w.week);
    setDayNo(w.sessions?.[0]?.day);
  };

  const updateDraft = (key: string, patch: { weight?: string; reps?: string; rpe?: string }) => {
    setDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), ...patch } }));
  };

  const applyRestForSet = (ws: StrengthSportSet, ex: StrengthSportExercise) => {
    const next = restForSet(ws, ex);
    setRestDuration(next);
    setRestLeft(next);
    setRestRunning(false);
    restEndsAtRef.current = null;
  };

  const recordSet = (
    ex: StrengthSportExercise,
    exIdx: number,
    setIdx: number,
    ws: StrengthSportSet,
    kind: 'made' | 'miss',
  ) => {
    setUndoError(null);
    if (!sessionObj) return;
    const targetWeight = Math.max(0, Number(ws.weight) || 0);
    const targetReps = Math.max(0, Math.round(Number(ws.reps) || 0));
    const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${setIdx}`;
    const draft = drafts[key] || {};
    const enteredWeight = parseNum(draft.weight);
    const actualWeightKg = Number.isFinite(enteredWeight) && enteredWeight > 0 ? enteredWeight : targetWeight;
    let actualReps: number;
    if (kind === 'made') {
      // «Сделано»: если пользователь ввёл повторы сверх плана — фиксируем их как факт
      // (например 5 при цели 3); ввод меньше цели или опечатка сверх +10 не раздувают
      // журнал/e1RM/объём — пишем плановую цель.
      const enteredReps = parseNum(draft.reps);
      const enteredRounded = Number.isFinite(enteredReps) ? Math.round(enteredReps) : NaN;
      const maxOver = 10;
      actualReps =
        Number.isFinite(enteredRounded) && enteredRounded >= targetReps && enteredRounded <= targetReps + maxOver
          ? enteredRounded
          : targetReps;
    } else {
      const enteredReps = parseNum(draft.reps);
      const enteredRounded = Number.isFinite(enteredReps) ? Math.round(enteredReps) : NaN;
      actualReps =
        Number.isFinite(enteredRounded) && enteredRounded >= 0 && enteredRounded < targetReps
          ? enteredRounded
          : Math.max(0, targetReps - 1);
    }
    const rpeRaw = draft.rpe == null ? '' : String(draft.rpe).trim();
    const rpeNum = rpeRaw === '' ? NaN : Number(rpeRaw.replace(',', '.'));
    const rpe = Number.isFinite(rpeNum) && rpeNum > 0 && rpeNum <= 10 ? rpeNum : undefined;
    const entry = makeSetLog({
      planId: plan.id,
      week: effWeek,
      day: effDay,
      sessionTag: sessionObj.sessionTag,
      exerciseId: ex.id,
      exerciseName: ex.name,
      setIndex: setIdx,
      targetWeightKg: targetWeight,
      targetReps,
      actualWeightKg,
      actualReps,
      rpe,
      markedMiss: kind === 'miss',
    });
    const stored = loadSessionLog();
    let next = stored.length ? stored : logs;
    // Несохранённые ранее сеты (pending) не теряем: досохраняем их вместе с новым.
    // Upsert по слоту (planId|week|day|exerciseId|setIndex): повторное «Сделано/Промах»
    // по тому же сету заменяет запись, а не плодит дубль.
    for (const pending of pendingRef.current) next = upsertSessionSetLog(next, pending);
    next = upsertSessionSetLog(next, entry);
    const ok = saveSessionLog(next);
    if (!ok) {
      // Storage отказал: не выдаём сет за сохранённый (UI/итоги/таймер отдыха
      // не трогаем), но держим запись в памяти до следующего успешного сохранения.
      pendingRef.current = upsertSessionSetLog(pendingRef.current, entry);
      setSaveError(true);
      return;
    }
    pendingRef.current = [];
    setLogs(next);
    applyRestForSet(ws, ex);
    setSaveError(false);
    setUndoError(null);
    onLogChange?.('recorded');
  };

  const latestLogForSet = (exId: string, setIdx: number): SSessionSetLog | undefined => {
    let best: SSessionSetLog | undefined;
    for (const l of sessionLogs) {
      if (l.exerciseId !== exId || Number(l.setIndex) !== setIdx) continue;
      if (!best || Number(l.ts) >= Number(best.ts)) best = l;
    }
    return best;
  };

  // «↺ Прошлые значения»: заполняет ТОЛЬКО пустые черновики слотов значениями последних
  // успешных записей из строго более ранних сессий (made:true). Занятые вручную слоты
  // не трогаем. В журнал ничего не пишется до «Сделано/Промах».
  const fillPreviousForExercise = (ex: StrengthSportExercise, exIdx: number, sets: StrengthSportSet[]) => {
    const prev = previousValuesForExercise(plan, logs, {
      week: effWeek,
      day: effDay,
      exerciseId: ex.id,
      setCount: sets.length,
    });
    if (!prev.source) {
      setHistoryStatus('Нет прошлых записей по этому упражнению');
      return;
    }
    const patch: Record<string, DraftFields> = {};
    const groups = new Map<string, { week: number; day: number; values: string[] }>();
    let skipped = 0;
    for (let i = 0; i < sets.length; i++) {
      const actual = prev.slots[i];
      if (!actual) continue;
      const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
      if (isDraftOccupied(drafts[key])) {
        skipped += 1;
        continue;
      }
      patch[key] = draftPatchFromActual(actual);
      const gKey = `${actual.week}:${actual.day}`;
      const valueText = `${fmtKg(actual.weightKg)}×${actual.reps}`;
      const group = groups.get(gKey);
      if (group) group.values.push(valueText);
      else groups.set(gKey, { week: actual.week, day: actual.day, values: [valueText] });
    }
    if (Object.keys(patch).length === 0) {
      setHistoryStatus('Слоты уже заполнены — прошлые значения не перезаписаны');
      return;
    }
    setDrafts((p) => ({ ...p, ...patch }));
    const parts = Array.from(groups.values()).map((g) => `нед ${g.week} · дн ${g.day}: ${g.values.join(', ')}`);
    const tail = skipped > 0 ? ` · занятые слоты не тронуты: ${skipped}` : '';
    setHistoryStatus(`Подставлено из ${parts.join('; ')}${tail}`);
  };

  // «↺ Прошлое» в строке неотмеченного сета: тот же принцип «только пустой черновик».
  const fillPreviousSlot = (row: MissingPlannedSlot) => {
    const prev = row.previous;
    if (!prev) return;
    const key = `${effWeek}:${effDay}:${row.exIdx}:${row.exerciseId}:${row.setIndex}`;
    if (isDraftOccupied(drafts[key])) {
      setHistoryStatus('Слот уже заполнен — прошлое значение не перезаписано');
      return;
    }
    const patch = draftPatchFromActual(prev);
    setDrafts((p) => ({ ...p, [key]: { ...(p[key] || {}), ...patch } }));
    setHistoryStatus(`Подставлено из нед ${prev.week} · дн ${prev.day}: ${fmtKg(prev.weightKg)}×${prev.reps}`);
  };

  // «✕ Промах» в списке неотмеченных: существующий путь recordSet(..., 'miss')
  // (та же логика повторов/квоты/undo/статуса, что у кнопки в сетке).
  const markMissedSlot = (row: MissingPlannedSlot) => {
    const ex = exerciseList[row.exIdx];
    if (!ex || ex.id !== row.exerciseId) return;
    const ws = row.targetWorkSet ??
      setsForExercise(ex)[row.setIndex] ?? {
        reps: row.plannedReps,
        rir: 0,
        weight: row.plannedWeightKg,
      };
    recordSet(ex, row.exIdx, row.setIndex, ws, 'miss');
  };

  const startRest = () => {
    if (restRunning) return;
    const nextLeft = restLeft <= 0 ? restDuration : restLeft;
    if (restLeft <= 0) setRestLeft(nextLeft);
    restEndsAtRef.current = Date.now() + Math.max(0, nextLeft) * 1000;
    setRestRunning(true);
  };
  const pauseRest = () => {
    if (!restRunning) return;
    const end = restEndsAtRef.current;
    if (end != null) setRestLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    restEndsAtRef.current = null;
    setRestRunning(false);
  };
  const resetRest = () => {
    restEndsAtRef.current = null;
    setRestRunning(false);
    setRestLeft(restDuration);
  };

  const copyReport = async () => {
    try {
      const text = buildSessionReportText(plan, logs);
      const ok = await copyText(text);
      setCopyStatus(ok ? 'ok' : 'fail');
      setCopyMsg(ok ? 'Скопировано' : 'Не удалось скопировать');
    } catch {
      setCopyStatus('fail');
      setCopyMsg('Не удалось скопировать');
    }
  };

  const firstEx = exerciseList[0];
  const firstExSets = firstEx ? setsForExercise(firstEx) : [];
  const warmupWeight = Number(firstExSets[0]?.weight ?? firstEx?.weight ?? 0) || 0;
  const warmup = firstEx ? warmupRampFor(warmupWeight, firstEx.id, plan.level) : [];
  const sex = plan.inputSnapshot?.sex;
  const e1rmList = Object.values(summary.e1rmByExercise);

  return (
    <div
      ref={rootRef}
      data-ss="session-runner"
      data-session-tag={sessionObj?.sessionTag ?? ''}
      style={{ ...COL, gap: 10 }}
    >
      {saveError && (
        <InfoBanner tone="warn">
          <span data-runner-save-error>
            ⚠ Не сохранено локально (квота/приватный режим) — сет в памяти: повторите «Сделано/Промах» или отмените до
            закрытия тренировки, после закрытия запись не сохранится.
          </span>
        </InfoBanner>
      )}
      <SectionCard
        title="Тренажёр сессии"
        subtitle="Сет-за-сетом: вес, повторы, make/miss, отдых, блины и разминка"
        icon="🏋️"
        accent
        right={
          onClose ? (
            <button
              ref={closeBtnRef}
              type="button"
              data-ss="close-runner-header"
              aria-label="Закрыть тренажёр"
              onClick={onClose}
              style={{ ...BTN_SMALL, minHeight: 44, flexShrink: 0 }}
            >
              Закрыть
            </button>
          ) : undefined
        }
      >
        {weeks.length === 0 ? (
          <InfoBanner tone="warn" live={false}>
            В плане нет недель — тренировать нечего.
          </InfoBanner>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={LABEL}>Неделя</span>
              <div style={{ ...ROW, gap: 6 }}>
                {weeks.map((w) => (
                  <span key={w.week} data-ss="week-chip" data-week={w.week}>
                    <ChipToggle
                      active={weekObj?.week === w.week}
                      onClick={() => selectWeek(w)}
                      ariaLabel={`Неделя ${w.week}`}
                    >
                      Нед. {w.week}
                    </ChipToggle>
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={LABEL}>Сессия</span>
              {sessions.length === 0 ? (
                <InfoBanner tone="warn" live={false}>
                  В выбранной неделе нет сессий.
                </InfoBanner>
              ) : (
                <div style={{ ...ROW, gap: 6 }}>
                  {sessions.map((s) => (
                    <span key={s.day} data-ss="session-chip" data-session-tag={s.sessionTag} data-day={s.day}>
                      <ChipToggle
                        active={sessionObj?.day === s.day}
                        onClick={() => setDayNo(s.day)}
                        ariaLabel={`${SESSION_TAG_RU[s.sessionTag] || s.sessionTag} · день ${s.day}`}
                      >
                        {SESSION_TAG_RU[s.sessionTag] || s.sessionTag} · д{s.day}
                      </ChipToggle>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {sessionObj ? (
              <>
                <div data-ss="session-title" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: TEXT_1, lineHeight: 1.2 }}>
                    {SESSION_TAG_RU[sessionObj.sessionTag] || sessionObj.sessionTag} · день {sessionObj.day}
                  </div>
                  <div style={HINT_SM}>
                    Нед. {effWeek}
                    {weekObj?.phase ? ` · ${PHASE_RU[weekObj.phase] || weekObj.phase}` : ''}
                    {sessionObj.character ? ` · ${sessionObj.character}` : ''} · упражнений: {exerciseList.length}
                  </div>
                </div>

                {missingInfo.missing.length > 0 && (
                  <div
                    data-ss="missing-sets"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: '10px 12px',
                      borderRadius: RADIUS_MD,
                      background: 'rgba(255,159,10,0.08)',
                      border: '0.5px solid rgba(255,159,10,0.30)',
                    }}
                  >
                    <div
                      data-ss="missing-count"
                      role="status"
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: TEXT_1,
                        lineHeight: 1.4,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      В журнале отмечено {missingInfo.logged} из {missingInfo.total} плановых сетов · не отмечено{' '}
                      {missingInfo.missing.length}
                    </div>
                    {missingInfo.warnings.map((w, i) => (
                      <div
                        key={i}
                        data-ss="missing-warning"
                        style={{ ...HINT_SM, color: '#FF9F0A', fontWeight: 600, lineHeight: 1.45 }}
                      >
                        ⚠ {w}
                      </div>
                    ))}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {missingInfo.missing.map((row) => {
                        const rowKey = `${row.exIdx}:${row.exerciseId}:${row.setIndex}`;
                        const setLabel = `${row.exerciseName} сет ${row.setIndex + 1}`;
                        return (
                          <div
                            key={rowKey}
                            data-ss="missing-set-row"
                            data-exercise-id={row.exerciseId}
                            data-set-index={row.setIndex}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span style={{ ...HINT_SM, color: TEXT_1, fontSize: 12, flex: '1 1 150px' }}>
                              {row.exerciseName} · сет {row.setIndex + 1} · план {fmtKg(row.plannedWeightKg)} кг ×{' '}
                              {row.plannedReps}
                            </span>
                            <button
                              type="button"
                              data-ss="fill-previous-set"
                              aria-label={`Прошлое: ${setLabel}`}
                              disabled={!row.previous}
                              title={
                                row.previous
                                  ? `Подставить прошлое: нед ${row.previous.week} · дн ${row.previous.day}`
                                  : 'Нет прошлой успешной записи этого сета'
                              }
                              onClick={() => fillPreviousSlot(row)}
                              style={{ ...BTN_SMALL, minHeight: 44, opacity: row.previous ? 1 : 0.45 }}
                            >
                              ↺ Прошлое
                            </button>
                            <button
                              type="button"
                              data-ss="mark-missed-set"
                              aria-label={`Отметить промах: ${setLabel}`}
                              onClick={() => markMissedSlot(row)}
                              style={{ ...MISS_BTN_STYLE, flex: '0 1 auto' }}
                            >
                              ✕ Промах
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {historyStatus && (
                  <div
                    data-ss="runner-history-status"
                    role="status"
                    style={{ ...HINT_SM, color: TEXT_1, fontWeight: 600, lineHeight: 1.45 }}
                  >
                    {historyStatus}
                  </div>
                )}

                <div
                  data-ss="rest-timer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '10px 12px',
                    borderRadius: RADIUS_MD,
                    background: 'rgba(58,58,60,0.36)',
                    border: `0.5px solid ${SEPARATOR}`,
                  }}
                >
                  <span style={LABEL}>Отдых</span>
                  <span
                    data-rest-timer
                    data-running={restRunning ? 'true' : 'false'}
                    style={{
                      fontSize: 22,
                      fontWeight: 800,
                      color: ACCENT,
                      minWidth: 64,
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1,
                    }}
                  >
                    {fmtClock(restLeft)}
                  </span>
                  <span style={HINT_SM}>длительность {restDuration} с</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                    <button
                      type="button"
                      data-ss="rest-start"
                      onClick={startRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      Старт
                    </button>
                    <button
                      type="button"
                      data-ss="rest-pause"
                      onClick={pauseRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      Пауза
                    </button>
                    <button
                      type="button"
                      data-ss="rest-reset"
                      onClick={resetRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      Сброс
                    </button>
                  </div>
                </div>

                {warmup.length > 0 && (
                  <div
                    data-ss="warmup"
                    style={{
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: RADIUS_SM,
                      background: 'rgba(0,230,138,0.06)',
                      border: `0.5px solid ${ACCENT_BORDER}`,
                    }}
                  >
                    <span style={{ ...HINT_SM, fontWeight: 700, color: TEXT_1 }}>Разминка ({firstEx?.name}):</span>
                    {warmup.map((w, i) => (
                      <Highlight key={i} color={ACCENT}>
                        {fmtKg(w.weight)}×{w.reps}
                      </Highlight>
                    ))}
                  </div>
                )}

                {exerciseList.length === 0 ? (
                  <InfoBanner tone="info" live={false}>
                    В этой сессии нет упражнений.
                  </InfoBanner>
                ) : (
                  exerciseList.map((ex, exIdx) => {
                    const sets = setsForExercise(ex);
                    const loggedIdx = new Set(
                      sessionLogs.filter((l) => l.exerciseId === ex.id).map((l) => Number(l.setIndex)),
                    );
                    const nextIdx = sets.findIndex((_, i) => !loggedIdx.has(i));
                    // «След. вес» учитывает историю прошлых недель плана (канонические логи),
                    // но не логи будущих сессий относительно выбранной недели/дня.
                    const nextWeightKg =
                      nextIdx >= 0
                        ? suggestNextWeight(ex, nextIdx, planLogs, planId, { week: effWeek, day: effDay })
                        : null;
                    const isDupExerciseId = exerciseList.filter((e) => e && e.id === ex.id).length > 1;
                    const exPrev = prevValuesByExIdx.get(exIdx);
                    const prevSource = exPrev?.source ?? null;
                    const canFillPrevious = !!prevSource && !isDupExerciseId;
                    return (
                      <div
                        key={`${ex.id}:${exIdx}`}
                        data-ss="exercise"
                        data-exercise-id={ex.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          padding: 10,
                          borderRadius: RADIUS_MD,
                          background: 'rgba(0,0,0,0.14)',
                          border: `0.5px solid ${SEPARATOR}`,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT_1 }}>{ex.name}</div>
                          <div style={{ ...ROW, gap: 6 }}>
                            <span style={HINT_SM}>
                              {ex.character} · {ex.sets}×{ex.reps}
                              {Number.isFinite(Number(ex.rir)) ? ` · RIR ${ex.rir}` : ''}
                            </span>
                            {nextWeightKg != null && (
                              <span data-ss="next-weight">
                                <Badge color={ACCENT} bg="rgba(0,230,138,0.10)" border="rgba(0,230,138,0.24)">
                                  след. вес: {fmtKg(nextWeightKg)} кг
                                </Badge>
                              </span>
                            )}
                            <button
                              type="button"
                              data-ss="fill-previous-ex"
                              aria-label={`Прошлые значения: ${ex.name}`}
                              disabled={!canFillPrevious}
                              title={
                                isDupExerciseId
                                  ? 'ID упражнения повторяется в сессии — прошлые значения не подставляются автоматически'
                                  : prevSource
                                    ? `Подставить прошлые успешные значения (нед ${prevSource.week} · дн ${prevSource.day})`
                                    : 'Нет прошлых записей по этому упражнению'
                              }
                              onClick={() => fillPreviousForExercise(ex, exIdx, sets)}
                              style={{ ...BTN_SMALL, minHeight: 44, opacity: canFillPrevious ? 1 : 0.45 }}
                            >
                              ↺ Прошлые значения
                            </button>
                          </div>
                        </div>
                        {isDupExerciseId && (
                          <div
                            data-ss="runner-dup-warning"
                            style={{ ...HINT_SM, color: '#FF9F0A', fontWeight: 600, lineHeight: 1.45 }}
                          >
                            ⚠ ID упражнения «{ex.id}» повторяется в сессии — прошлые значения и «Промах» из списка не
                            предлагаются автоматически.
                          </div>
                        )}
                        {ex.comment && <div style={HINT_SM}>{ex.comment}</div>}
                        {sets.map((ws, i) => {
                          const targetWeight = Math.max(0, Number(ws.weight) || 0);
                          const targetReps = Math.max(0, Math.round(Number(ws.reps) || 0));
                          const draftKey = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
                          const draft = drafts[draftKey] || {};
                          const weightVal = draft.weight ?? String(targetWeight);
                          const repsVal = draft.reps ?? String(targetReps);
                          const rpeVal = draft.rpe ?? '';
                          const plateInput = parseNum(weightVal);
                          const plateKg = Number.isFinite(plateInput) && plateInput > 0 ? plateInput : targetWeight;
                          const plates = platesFor(plateKg, { sex });
                          const last = latestLogForSet(ex.id, i);
                          return (
                            <div
                              key={i}
                              data-ss="set-row"
                              data-set-index={i}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                padding: '10px 12px',
                                borderRadius: RADIUS_SM,
                                background: 'rgba(58,58,60,0.36)',
                                border: `0.5px solid ${SEPARATOR}`,
                              }}
                            >
                              <div style={{ ...ROW, gap: 8 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: TEXT_1, minWidth: 44 }}>
                                  Сет {i + 1}
                                </span>
                                <span
                                  data-ss="set-target"
                                  style={{ fontSize: 12, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}
                                >
                                  цель{' '}
                                  <Highlight color={ACCENT}>
                                    {fmtKg(targetWeight)} кг × {targetReps}
                                  </Highlight>
                                </span>
                                {last && (
                                  <span data-ss="set-status" data-status={last.made ? 'made' : 'miss'}>
                                    {last.made ? (
                                      <Badge color="#30D158" bg="rgba(48,209,88,0.12)" border="rgba(48,209,88,0.30)">
                                        сделано {fmtKg(last.actualWeightKg)}×{last.actualReps}
                                      </Badge>
                                    ) : (
                                      <Badge color="#FF9F0A" bg="rgba(255,159,10,0.12)" border="rgba(255,159,10,0.30)">
                                        промах: −{Math.max(0, Number(last.missedReps) || 0)} повт.
                                      </Badge>
                                    )}
                                  </span>
                                )}
                              </div>

                              <div style={{ ...ROW, gap: 8, alignItems: 'flex-end' }}>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <span style={{ ...HINT_SM, fontSize: 10 }}>Вес, кг</span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    step={0.5}
                                    value={weightVal}
                                    aria-label={`Вес: ${ex.name} сет ${i + 1}`}
                                    onChange={(e) => updateDraft(draftKey, { weight: e.target.value })}
                                    style={{ ...NUMBER_INPUT, width: 92 }}
                                  />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <span style={{ ...HINT_SM, fontSize: 10 }}>Повторы</span>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    max={Math.min(200, targetReps + 10)}
                                    step={1}
                                    value={repsVal}
                                    aria-label={`Повторы: ${ex.name} сет ${i + 1}`}
                                    onChange={(e) => updateDraft(draftKey, { reps: e.target.value })}
                                    style={{ ...NUMBER_INPUT, width: 78 }}
                                  />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <span style={{ ...HINT_SM, fontSize: 10 }}>RPE</span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={1}
                                    max={10}
                                    step={0.5}
                                    value={rpeVal}
                                    placeholder="—"
                                    aria-label={`RPE: ${ex.name} сет ${i + 1}`}
                                    onChange={(e) => updateDraft(draftKey, { rpe: e.target.value })}
                                    style={{ ...NUMBER_INPUT, width: 68 }}
                                  />
                                </label>
                              </div>

                              <div style={{ ...ROW, gap: 8 }}>
                                <button
                                  type="button"
                                  data-ss="made-btn"
                                  aria-label={`Сделано: ${ex.name} сет ${i + 1}`}
                                  onClick={() => recordSet(ex, exIdx, i, ws, 'made')}
                                  style={MADE_BTN_STYLE}
                                >
                                  ✓ Сделано
                                </button>
                                <button
                                  type="button"
                                  data-ss="miss-btn"
                                  aria-label={`Промах: ${ex.name} сет ${i + 1}`}
                                  onClick={() => recordSet(ex, exIdx, i, ws, 'miss')}
                                  style={MISS_BTN_STYLE}
                                >
                                  ✗ Промах
                                </button>
                              </div>

                              <div data-ss="plates" style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.4 }}>
                                блины на сторону (гриф {plates.barKg} кг):{' '}
                                <Highlight color={ACCENT}>{platesLabel(plates)}</Highlight>
                                {plates.remainderKg ? <span> · остаток {plates.remainderKg} кг</span> : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })
                )}
              </>
            ) : (
              <InfoBanner tone="warn" live={false}>
                В выбранной неделе нет сессий для тренировки.
              </InfoBanner>
            )}
          </>
        )}
      </SectionCard>

      <SectionCard
        title="Итоги сессии"
        subtitle={
          sessionObj
            ? `Нед. ${effWeek} · день ${effDay} · ${SESSION_TAG_RU[sessionObj.sessionTag] || sessionObj.sessionTag}`
            : 'нет выбранной сессии'
        }
        icon="📈"
      >
        <div data-ss="session-summary" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <StatTile
              label="Сделано"
              value={`${summary.madeSets}/${summary.loggedSets}`}
              sub={`план ${summary.plannedSets} сетов`}
              icon="✓"
            />
            <StatTile
              label="Объём"
              value={`${summary.volumeKg} кг`}
              sub={`промахи ${summary.missedReps} повт.`}
              icon="🏋️"
              color={ACCENT}
            />
            <StatTile
              label="Выполнение"
              value={`${summary.completionPct}%`}
              sub={`залогировано ${summary.loggedSets} из ${summary.plannedSets}`}
              icon="%"
            />
          </div>

          {e1rmList.length > 0 ? (
            <div data-ss="summary-e1rm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {e1rmList.map((x) => (
                <div key={x.exerciseId} style={{ ...ROW, gap: 8, fontSize: 12, color: TEXT_1 }}>
                  <span>
                    {x.exerciseName}: e1RM <strong>{round1(x.e1rmKg)} кг</strong>
                  </span>
                  <span style={HINT_SM}>
                    лучший вес {fmtKg(x.bestWeightKg)} кг
                    {x.prevBestKg != null ? ` · было ${round1(x.prevBestKg)} кг` : ''}
                  </span>
                  {x.isPr && (
                    <span data-ss="pr-badge">
                      <Badge color={ACCENT_STRONG} bg="rgba(245,158,11,0.14)" border="rgba(245,158,11,0.32)" icon="★">
                        PR
                      </Badge>
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div data-ss="summary-empty" style={HINT_SM}>
              Пока нет залогированных сетов этой сессии.
            </div>
          )}

          <div data-ss="summary-prs" style={HINT_SM}>
            PR: {summary.prs.length ? summary.prs.map((p) => p.exerciseName).join(', ') : 'пока нет'}
          </div>
          <div style={HINT_SM}>e1RM — оценка (формула Эпли), ориентир, не результат.</div>
        </div>

        <div
          data-runner-analytics
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 12px',
            borderRadius: RADIUS_MD,
            background: 'rgba(58,58,60,0.36)',
            border: `0.5px solid ${SEPARATOR}`,
          }}
        >
          <span style={LABEL}>Аналитика make/miss и объёма</span>
          {analytics.totalSets === 0 ? (
            <div data-runner-analytics-empty style={HINT_SM}>
              Аналитика появится после первых сетов
            </div>
          ) : (
            <>
              <div
                data-runner-analytics-total
                style={{ fontSize: 12, fontWeight: 700, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
              >
                Сделано {analytics.madeSets}/{analytics.totalSets} · make{' '}
                {analytics.makePct == null ? '—' : `${analytics.makePct}%`}
              </div>
              <div data-runner-analytics-exercises style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {analytics.byExercise.map((ex) => (
                  <div
                    key={ex.exerciseId}
                    data-runner-analytics-ex={ex.exerciseId}
                    style={{ fontSize: 12, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {ex.exerciseName}: {ex.made}/{ex.attempts} · {ex.makePct == null ? '—' : `${ex.makePct}%`}
                  </div>
                ))}
              </div>
              <div data-runner-analytics-bands style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {analytics.byBand
                  .filter((b) => b.attempts > 0)
                  .map((b) => (
                    <div
                      key={b.band}
                      data-runner-analytics-band={b.band}
                      style={{ fontSize: 12, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
                    >
                      Зона {b.band}: {b.made}/{b.attempts} · {b.makePct == null ? '—' : `${b.makePct}%`}
                    </div>
                  ))}
              </div>
              <div data-runner-analytics-volume style={HINT_SM}>
                Объём 7 д:{' '}
                {analytics.recent7dVolumeKg === 0 && analytics.prev7dVolumeKg === 0
                  ? 'нет данных'
                  : `${analytics.recent7dVolumeKg} кг${
                      analytics.volumeDeltaPct != null
                        ? ` (Δ ${analytics.volumeDeltaPct > 0 ? '+' : ''}${analytics.volumeDeltaPct}% к прошлой неделе)`
                        : ''
                    }`}
              </div>
              {analytics.advisories.map((a) => (
                <div
                  key={a.id}
                  data-runner-analytics-advisory={a.id}
                  style={{ fontSize: 12, color: TEXT_1, lineHeight: 1.45 }}
                >
                  ⚠ {a.text}
                </div>
              ))}
              <div style={HINT_SM}>{analytics.note}</div>
            </>
          )}
        </div>

        <div style={{ ...ROW, gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-runner-undo
            aria-label="Отменить последний сет"
            disabled={!hasPlanLogs}
            onClick={undoLastSet}
            style={{ ...BTN_SMALL, minHeight: 44, opacity: hasPlanLogs ? 1 : 0.45 }}
          >
            ↶ Отменить последний сет
          </button>
          {undoMsg && (
            <span data-runner-undo-msg role="status" style={HINT_SM}>
              {undoMsg}
            </span>
          )}
          {undoError && (
            <span
              data-ss="runner-undo-error"
              data-runner-undo-error
              role="status"
              style={{ ...HINT_SM, color: '#FF9F0A', fontWeight: 600, lineHeight: 1.45 }}
            >
              {undoError}
            </span>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Отчёт цикла"
        subtitle={`${plan.weeks} нед · объём, make%, промахи и PR по неделям`}
        icon="📊"
        collapsible
        defaultOpen={false}
        summary={
          report.loggedSets > 0 ? `сделано ${report.loggedSets} · объём ${report.volumeKg} кг` : 'пока нет записей'
        }
      >
        <div data-ss="cycle-report" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {report.weeks.map((w) => (
            <div
              key={w.week}
              data-ss="cycle-week"
              data-week={w.week}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                padding: '8px 10px',
                borderRadius: RADIUS_SM,
                background: 'rgba(58,58,60,0.36)',
                border: `0.5px solid ${SEPARATOR}`,
                fontSize: 12,
                color: TEXT_1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <strong>Неделя {w.week}</strong>
              <span style={HINT_SM}>{PHASE_RU[w.phase] || w.phase || '—'}</span>
              <span>план {w.plannedSets}</span>
              <span>сделано {w.loggedSets}</span>
              <span>объём {w.volumeKg} кг</span>
              <span>make {w.madePct == null ? '—' : `${w.madePct}%`}</span>
              <span>промахи {w.missedReps} повт.</span>
              <span>PR {w.prs}</span>
            </div>
          ))}
          <div
            data-ss="cycle-total"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              fontSize: 12,
              fontWeight: 700,
              color: TEXT_1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>Итог:</span>
            <span>план {report.plannedSets}</span>
            <span>сделано {report.loggedSets}</span>
            <span>объём {report.volumeKg} кг</span>
            <span>make {report.madePct == null ? '—' : `${report.madePct}%`}</span>
            <span>промахи {report.missedReps} повт.</span>
          </div>
          <div style={{ ...ROW, gap: 8 }}>
            <button type="button" data-ss="copy-report" onClick={copyReport} style={{ ...BTN_SMALL, minHeight: 44 }}>
              Копировать отчёт
            </button>
            {onClose && (
              <button type="button" data-ss="close-runner" onClick={onClose} style={{ ...BTN_SMALL, minHeight: 44 }}>
                Закрыть
              </button>
            )}
          </div>
          {copyMsg && (
            <div data-ss="copy-msg" data-runner-copy-status={copyStatus} role="status" style={HINT_SM}>
              {copyMsg}
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
};
