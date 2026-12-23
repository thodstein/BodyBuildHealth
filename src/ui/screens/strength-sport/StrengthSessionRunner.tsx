/**
 * StrengthSessionRunner.tsx — тренажёр тренировки ТА/стронга (P1-1, session runner).
 *
 * Самодостаточная панель: выбор недели/сессии, сет-за-сетом (вес/повторы/RPE,
 * «✓ Сделано» / «✗ Промах»), таймер отдыха, авто-блины, warm-up генератор,
 * «следующий вес» (с историей прошлых недель), подстановка прошлых успешных значений
 * (инлайн у сета, ↺ по упражнению/всей сессии, «Перезаписать из прошлого», «Повторить
 * тренировку»), заметки упражнения/сессии (F-3, в отчёте), список неотмеченных плановых
 * сетов, суперсеты (F-7: бейдж superset-badge у упражнения из группы сессии — только
 * отображение, таймер/отдых не меняются), итоги сессии (e1RM/объём/PR) и отчёт цикла.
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
  loadSessionNotes,
  makeSetLog,
  makeSkippedSetLog,
  popLastSessionSetLog,
  saveSessionLog,
  saveSessionNote,
  sessionLogAnalytics,
  sessionNoteStorageKey,
  sessionSummary,
  suggestNextWeight,
  upsertSessionSetLog,
  SESSION_NOTE_MAX_LEN,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  historyLogsForPlan,
  isSessionBefore,
  missingPlannedSlots,
  previousValuesForExercise,
  type MissingPlannedSlot,
  type SlotActualHistory,
} from '../../../engines/strength-sport/strength-sport-runner-history.engine';
import { plannedSetsForExerciseSS } from '../../../engines/strength-sport/strength-sport-aggregates';
import { eventSetMetricsFor } from '../../../engines/strength-sport/strength-sport-event-units.engine';
import {
  normalizeSupersetGroup,
  supersetGroupLabel,
} from '../../../engines/strength-sport/strength-sport-supersets.engine';
import { platesFor, platesLabel } from '../../../engines/strength-sport/strength-sport-plates.engine';
import { warmupRampFor } from '../../../engines/strength-sport/strength-sport-warmup';
import { explainExercise, explainSet } from '../../../engines/strength-sport/strength-sport-plan-explanations.engine';
import {
  ACCENT,
  ACCENT_BORDER,
  ACCENT_STRONG,
  Badge,
  SsIcon,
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
import { useSsT } from './strength-sport-i18n';

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

const SESSION_TAG_EN: Record<string, string> = {
  snatch_day: 'Snatch',
  clean_day: 'Clean & Jerk',
  strength_day: 'Strength',
  technique_day: 'Technique',
  pull_day: 'Pulls',
  accessory_day: 'Accessory',
  overhead_day: 'Press',
  deadlift_day: 'Deadlift',
  event_day: 'Events',
  squat_day: 'Squat',
  oly_day: 'Olympic',
  cond_day: 'Conditioning',
  mock_meet: 'Mock meet',
  jerk_day: 'Clean & Jerk',
};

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
  border: '1px solid rgba(48,209,88,0.40)',
  color: TEXT_1,
};

const MISS_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 110px',
  minHeight: 44,
  background: 'rgba(255,159,10,0.16)',
  border: '1px solid rgba(255,159,10,0.40)',
  color: TEXT_1,
};

const SKIP_BTN_STYLE: React.CSSProperties = {
  ...BTN_SMALL,
  flex: '1 1 110px',
  minHeight: 44,
  background: 'rgba(142,142,147,0.16)',
  border: '1px solid rgba(142,142,147,0.40)',
  color: TEXT_1,
};

/** Нормализованное occurrence записи лога: 0/undefined — первое/единственное вхождение. */
const logOccurrenceOf = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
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
const fmtEventNum = (n: number): string => String(round1(n));

function parseNum(raw: string | undefined): number {
  const s = String(raw ?? '')
    .replace(',', '.')
    .trim();
  if (s === '') return NaN;
  return Number(s);
}

type DraftFields = { weight?: string; reps?: string; rpe?: string; dist?: string; time?: string };

/**
 * Черновик слота занят, если пользователь уже ввёл хотя бы одно поле
 * (вес/повторы/RPE/дистанция/время — F-5).
 */
function isDraftOccupied(d: DraftFields | undefined): boolean {
  return (
    !!d &&
    (d.weight !== undefined ||
      d.reps !== undefined ||
      d.rpe !== undefined ||
      d.dist !== undefined ||
      d.time !== undefined)
  );
}

function draftPatchFromActual(actual: { weightKg: number; reps: number; rpe: number | null }): DraftFields {
  const patch: DraftFields = { weight: String(actual.weightKg), reps: String(actual.reps) };
  if (actual.rpe != null) patch.rpe = String(actual.rpe);
  return patch;
}

/**
 * Рабочие сеты упражнения по единой политике plannedSetsForExerciseSS (B-9, волна 21):
 * workSets — массив (в т.ч. пустой `[]`) → ровно его слоты (`[]` → 0, без синтеза из sets);
 * legacy-фолбэк на `sets` (целое ≥ 0) — только когда workSets отсутствует/не массив.
 * Согласовано с plannedSlotsForSession/missingPlannedSlots/recordSet/sessionSummary.
 */
function setsForExercise(ex: StrengthSportExercise): StrengthSportSet[] {
  if (Array.isArray(ex.workSets)) return ex.workSets;
  const count = plannedSetsForExerciseSS(ex);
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
  const { L } = useSsT();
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
  const [drafts, setDrafts] = React.useState<Record<string, DraftFields>>({});
  const [copyMsg, setCopyMsg] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);
  const [undoMsg, setUndoMsg] = React.useState<string | null>(null);
  /** Отдельное состояние отказа отмены: не смешивается с баннером «сет в памяти» (saveError). */
  const [undoError, setUndoError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  /** Статус подстановки прошлых значений (только черновики; в журнал пишется лишь по «Сделано/Промах»). */
  const [historyStatus, setHistoryStatus] = React.useState<string | null>(null);
  /** W5A: локальное раскрытие inline-«Почему?» у упражнения (ключ week:day:exIdx:exId). */
  const [whyOpen, setWhyOpen] = React.useState<Record<string, boolean>>({});
  /** Заметки упражнений (черновики полей; ключ week:day:exIdx:exId). Сбрасываются при смене плана/сессии. */
  const [exerciseNoteEdits, setExerciseNoteEdits] = React.useState<Record<string, string>>({});
  /** Карта заметок сессий he_ss_session_notes_v1 (planId|date|week|day → текст) и честная ошибка записи. */
  const [sessionNotesMap, setSessionNotesMap] = React.useState<Record<string, string>>(() => loadSessionNotes());
  const [sessionNoteError, setSessionNoteError] = React.useState<string | null>(null);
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
  const phaseText = (phase: string): string => L(PHASE_RU[phase] ?? phase, PHASE_EN[phase] ?? phase);
  const tagText = (tag: string): string => L(SESSION_TAG_RU[tag] ?? tag, SESSION_TAG_EN[tag] ?? tag);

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
    setExerciseNoteEdits({});
    setSessionNotesMap(loadSessionNotes());
    setSessionNoteError(null);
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
    setWhyOpen({});
    setExerciseNoteEdits({});
    setSessionNoteError(null);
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
  // Прошлые успешные значения по карточкам: дубли exerciseId различаются occurrence
  // (0-based номер более раннего упражнения сессии с тем же id), история матчится по нему.
  const occurrenceByExIdx = React.useMemo(() => {
    const map = new Map<number, number>();
    exerciseList.forEach((ex, exIdx) => {
      map.set(exIdx, exerciseList.slice(0, exIdx).filter((e) => e && e.id === ex.id).length);
    });
    return map;
  }, [exerciseList]);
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
          occurrence: occurrenceByExIdx.get(exIdx) ?? 0,
        }),
      );
    });
    return map;
  }, [plan, logs, effWeek, effDay, exerciseList, occurrenceByExIdx]);
  const hasPendingForPlan = pendingRef.current.some((p) => p && p.planId === planId);
  const hasPlanLogs =
    React.useMemo(() => logs.some((l) => l && l.planId === planId), [logs, planId]) || hasPendingForPlan;

  // F-3: заметка текущей сессии (map planId|date|week|day из he_ss_session_notes_v1).
  const sessionNoteRef = React.useMemo(
    () => ({
      planId: String(plan?.id ?? ''),
      date: sessionObj?.date ?? '',
      week: effWeek,
      day: effDay,
    }),
    [plan?.id, sessionObj?.date, effWeek, effDay],
  );
  const sessionNoteKey = React.useMemo(() => sessionNoteStorageKey(sessionNoteRef), [sessionNoteRef]);
  const sessionNoteValue = sessionNotesMap[sessionNoteKey] ?? '';

  const changeSessionNote = (value: string) => {
    const clipped = value.slice(0, SESSION_NOTE_MAX_LEN);
    setSessionNotesMap((prev) => {
      const next = { ...prev };
      if (clipped.trim() === '') delete next[sessionNoteKey];
      else next[sessionNoteKey] = clipped;
      return next;
    });
    const ok = saveSessionNote(sessionNoteRef, clipped);
    setSessionNoteError(
      ok
        ? null
        : L(
            '⚠ Не удалось сохранить заметку сессии (квота/приватный режим)',
            '⚠ Failed to save session note (quota/private mode)',
          ),
    );
  };

  // F-3: заметка упражнения — локальный черновик полей (сброс при смене плана/сессии);
  // предзаполнение — последняя запись лога этого упражнения (того же occurrence) текущей
  // сессии с непустым note. В лог уходит trimmed-текст при «Сделано»/«Промах»/«Пропустить».
  const exerciseNoteKey = (exIdx: number, exId: string): string => `${effWeek}:${effDay}:${exIdx}:${exId}`;

  const latestExerciseLogNote = (exId: string, exIdx: number): string => {
    const occ = occurrenceByExIdx.get(exIdx) ?? 0;
    let best: SSessionSetLog | undefined;
    for (const l of sessionLogs) {
      if (l.exerciseId !== exId) continue;
      if (logOccurrenceOf(l.occurrence) !== occ) continue;
      if (typeof l.note !== 'string' || l.note.trim() === '') continue;
      if (!best || Number(l.ts) >= Number(best.ts)) best = l;
    }
    return best ? String(best.note) : '';
  };

  const exerciseNoteValue = (ex: StrengthSportExercise, exIdx: number): string => {
    const k = exerciseNoteKey(exIdx, ex.id);
    if (exerciseNoteEdits[k] !== undefined) return exerciseNoteEdits[k];
    return latestExerciseLogNote(ex.id, exIdx);
  };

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
      const name = removedPending.exerciseName || removedPending.exerciseId || L('сет', 'set');
      setUndoMsg(
        L(
          `Сет отменён: ${name} · нед. ${removedPending.week}, день ${removedPending.day}, сет ${Number(removedPending.setIndex) + 1}`,
          `Set undone: ${name} · wk ${removedPending.week}, day ${removedPending.day}, set ${Number(removedPending.setIndex) + 1}`,
        ),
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
      setUndoError(
        L(
          '⚠ Не удалось отменить сет: журнал не перезаписан (квота)',
          '⚠ Failed to undo set: log was not rewritten (quota)',
        ),
      );
      return;
    }
    pendingRef.current = [];
    setLogs(nextLog);
    setSaveError(false);
    setUndoError(null);
    const name = removed.exerciseName || removed.exerciseId || L('сет', 'set');
    setUndoMsg(
      L(
        `Сет отменён: ${name} · нед. ${removed.week}, день ${removed.day}, сет ${Number(removed.setIndex) + 1}`,
        `Set undone: ${name} · wk ${removed.week}, day ${removed.day}, set ${Number(removed.setIndex) + 1}`,
      ),
    );
    onLogChange?.('undone');
  };

  const selectWeek = (w: StrengthSportWeek) => {
    setWeekNo(w.week);
    setDayNo(w.sessions?.[0]?.day);
  };

  const updateDraft = (key: string, patch: DraftFields) => {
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
    kind: 'made' | 'miss' | 'skip',
  ) => {
    setUndoError(null);
    if (!sessionObj) return;
    const targetWeight = Math.max(0, Number(ws.weight) || 0);
    const targetReps = Math.max(0, Math.round(Number(ws.reps) || 0));
    const occurrence = occurrenceByExIdx.get(exIdx) ?? 0;
    // F-3: заметка упражнения (trimmed; пустая/из пробелов не добавляет поле note в запись).
    const noteText = exerciseNoteValue(ex, exIdx).trim().slice(0, 200);
    const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${setIdx}`;
    const draft = drafts[key] || {};
    const enteredWeight = parseNum(draft.weight);
    const actualWeightKg = Number.isFinite(enteredWeight) && enteredWeight > 0 ? enteredWeight : targetWeight;
    let actualReps = 0;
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
    } else if (kind === 'miss') {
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
    // F-5: факт дистанции/времени ивента — только конечные > 0; пусто/0/NaN/отрицательные не пишутся;
    // для пропуска фактические метрики не пишутся вовсе.
    const enteredDist = kind === 'skip' ? NaN : parseNum(draft.dist);
    const actualDistanceM = Number.isFinite(enteredDist) && enteredDist > 0 ? enteredDist : undefined;
    const enteredTime = kind === 'skip' ? NaN : parseNum(draft.time);
    const actualTimeSec = Number.isFinite(enteredTime) && enteredTime > 0 ? enteredTime : undefined;
    // Пропуск (kind==='skip') — отдельная запись skipped:true (actual=0, made:false), не попытка;
    // occurrence различает дубли exerciseId в сессии (0/undefined — первое вхождение).
    const baseLogParams = {
      planId: plan.id,
      week: effWeek,
      day: effDay,
      sessionTag: sessionObj.sessionTag,
      exerciseId: ex.id,
      exerciseName: ex.name,
      setIndex: setIdx,
      targetWeightKg: targetWeight,
      targetReps,
      occurrence,
      ...(noteText ? { note: noteText } : {}),
    };
    const entry =
      kind === 'skip'
        ? makeSkippedSetLog(baseLogParams)
        : makeSetLog({
            ...baseLogParams,
            actualWeightKg,
            actualReps,
            rpe,
            markedMiss: kind === 'miss',
            actualDistanceM,
            actualTimeSec,
          });
    const stored = loadSessionLog();
    let next = stored.length ? stored : logs;
    // Несохранённые ранее сеты (pending) не теряем: досохраняем их вместе с новым.
    // Upsert по слоту (planId|week|day|exerciseId|setIndex + `#occ` при occurrence > 0):
    // повторное «Сделано/Промах/Пропустить» по тому же сету заменяет запись, а не плодит дубль;
    // дубли упражнения с разным occurrence — разные слоты.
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
    // Пропуск не попытка — таймер отдыха на него не перезапускаем.
    if (kind !== 'skip') applyRestForSet(ws, ex);
    setSaveError(false);
    setUndoError(null);
    onLogChange?.('recorded');
  };

  const latestLogForSet = (exId: string, setIdx: number, occurrence = 0): SSessionSetLog | undefined => {
    let best: SSessionSetLog | undefined;
    for (const l of sessionLogs) {
      if (l.exerciseId !== exId || Number(l.setIndex) !== setIdx) continue;
      if (logOccurrenceOf(l.occurrence) !== occurrence) continue;
      if (!best || Number(l.ts) >= Number(best.ts)) best = l;
    }
    return best;
  };

  // F-2: инлайн «прошлое значение» у сета и «↺ Прошлое» в missing-sets — один путь:
  // заполняется ТОЛЬКО пустой черновик слота (вес/повторы; RPE — если есть в прошлой
  // записи и поле RPE пустое); в журнал ничего не пишется до «Сделано/Промах».
  const fillPreviousActual = (exId: string, exIdx: number, setIdx: number, actual: SlotActualHistory) => {
    const key = `${effWeek}:${effDay}:${exIdx}:${exId}:${setIdx}`;
    if (isDraftOccupied(drafts[key])) {
      setHistoryStatus(
        L(
          'Слот уже заполнен — прошлое значение не перезаписано',
          'Slot is already filled — previous value not overwritten',
        ),
      );
      return;
    }
    const patch = draftPatchFromActual(actual);
    setDrafts((p) => {
      const cur = p[key] || {};
      const next: DraftFields = { ...cur, weight: patch.weight, reps: patch.reps };
      if (patch.rpe != null && (cur.rpe === undefined || cur.rpe === '')) next.rpe = patch.rpe;
      return { ...p, [key]: next };
    });
    setHistoryStatus(
      L(
        `Подставлено из нед ${actual.week} · дн ${actual.day}: ${fmtKg(actual.weightKg)}×${actual.reps}`,
        `Substituted from wk ${actual.week} · d ${actual.day}: ${fmtKg(actual.weightKg)}×${actual.reps}`,
      ),
    );
  };

  // «↺ Прошлые значения» (и B-18 «↺ Перезаписать из прошлого»): заполняет черновики слотов
  // значениями последних успешных записей из строго более ранних сессий (made:true).
  // По умолчанию занятые вручную слоты не трогаем; overwrite=true заменяет черновики всех
  // слотов, для которых есть прошлая успешная запись. В журнал ничего не пишется.
  const fillPreviousForExercise = (
    ex: StrengthSportExercise,
    exIdx: number,
    sets: StrengthSportSet[],
    overwrite = false,
  ) => {
    const prev = previousValuesForExercise(plan, logs, {
      week: effWeek,
      day: effDay,
      exerciseId: ex.id,
      setCount: sets.length,
      occurrence: occurrenceByExIdx.get(exIdx) ?? 0,
    });
    if (!prev.source) {
      setHistoryStatus(L('Нет прошлых записей по этому упражнению', 'No previous entries for this exercise'));
      return;
    }
    const patch: Record<string, DraftFields> = {};
    const groups = new Map<string, { week: number; day: number; values: string[] }>();
    let skipped = 0;
    let overwritten = 0;
    let filled = 0;
    for (let i = 0; i < sets.length; i++) {
      const actual = prev.slots[i];
      if (!actual) continue;
      const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
      const occupied = isDraftOccupied(drafts[key]);
      if (occupied && !overwrite) {
        skipped += 1;
        continue;
      }
      if (occupied) overwritten += 1;
      else filled += 1;
      patch[key] = draftPatchFromActual(actual);
      const gKey = `${actual.week}:${actual.day}`;
      const valueText = `${fmtKg(actual.weightKg)}×${actual.reps}`;
      const group = groups.get(gKey);
      if (group) group.values.push(valueText);
      else groups.set(gKey, { week: actual.week, day: actual.day, values: [valueText] });
    }
    if (Object.keys(patch).length === 0) {
      setHistoryStatus(
        overwrite
          ? L('Нет прошлых записей для перезаписи', 'No previous entries to overwrite')
          : L(
              'Слоты уже заполнены — прошлые значения не перезаписаны',
              'Slots are already filled — previous values not overwritten',
            ),
      );
      return;
    }
    setDrafts((p) => ({ ...p, ...patch }));
    const parts = Array.from(groups.values()).map((g) =>
      L(`нед ${g.week} · дн ${g.day}: ${g.values.join(', ')}`, `wk ${g.week} · d ${g.day}: ${g.values.join(', ')}`),
    );
    if (overwrite) {
      setHistoryStatus(
        L(
          `Перезаписано из ${parts.join('; ')} · перезаписано: ${overwritten}, заполнено пустых: ${filled}`,
          `Overwritten from ${parts.join('; ')} · overwritten: ${overwritten}, empty filled: ${filled}`,
        ),
      );
      return;
    }
    const tail =
      skipped > 0 ? L(` · занятые слоты не тронуты: ${skipped}`, ` · occupied slots left untouched: ${skipped}`) : '';
    setHistoryStatus(L(`Подставлено из ${parts.join('; ')}${tail}`, `Substituted from ${parts.join('; ')}${tail}`));
  };

  // F-2 «↺ Все прошлые значения»: для каждого упражнения/сета заполняет ТОЛЬКО пустые
  // черновики последними успешными записями по слоту (источники могут быть разными).
  // В журнал ничего не пишется; занятые слоты не трогаются (для перезаписи — overwrite у упражнения).
  const fillPreviousForSession = () => {
    const patch: Record<string, DraftFields> = {};
    let filled = 0;
    let occupied = 0;
    let available = 0;
    const sources = new Map<string, { week: number; day: number }>();
    exerciseList.forEach((ex, exIdx) => {
      const sets = setsForExercise(ex);
      const prev = prevValuesByExIdx.get(exIdx);
      if (!prev) return;
      for (let i = 0; i < sets.length; i++) {
        const actual = prev.slots[i];
        if (!actual) continue;
        available += 1;
        const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
        if (isDraftOccupied(drafts[key])) {
          occupied += 1;
          continue;
        }
        patch[key] = draftPatchFromActual(actual);
        filled += 1;
        sources.set(`${actual.week}:${actual.day}`, { week: actual.week, day: actual.day });
      }
    });
    if (filled === 0) {
      setHistoryStatus(
        available === 0
          ? L('Нет прошлых успешных записей', 'No previous successful entries')
          : L(
              'Слоты уже заполнены — прошлые значения не перезаписаны',
              'Slots are already filled — previous values not overwritten',
            ),
      );
      return;
    }
    setDrafts((p) => ({ ...p, ...patch }));
    const srcList = Array.from(sources.values());
    const sourceLabel =
      srcList.length <= 1
        ? L(`нед ${srcList[0].week} · дн ${srcList[0].day}`, `wk ${srcList[0].week} · d ${srcList[0].day}`)
        : L(
            `из разных сессий: нед ${srcList[0].week} · дн ${srcList[0].day} и др.`,
            `from different sessions: wk ${srcList[0].week} · d ${srcList[0].day} etc.`,
          );
    const tail =
      occupied > 0
        ? L(` · занятые слоты не тронуты: ${occupied}`, ` · occupied slots left untouched: ${occupied}`)
        : '';
    setHistoryStatus(
      L(
        `Подставлено из прошлых записей: ${filled} слотов (${sourceLabel})${tail}`,
        `Substituted from previous entries: ${filled} slots (${sourceLabel})${tail}`,
      ),
    );
  };

  // F-6 «⟳ Повторить тренировку»: берёт ОДНУ последнюю по времени (max ts) завершённую
  // сессию того же плана строго раньше текущей (любой week/day с логами плана; текущая и
  // будущие исключены; кандидат — сессия хотя бы с одной успешной записью made:true, не
  // skipped — промахи/пропуски не повторяем, как и «прошлые значения»). Заполняет ТОЛЬКО
  // пустые черновики фактическими actualWeightKg/actualReps/rpe её записей по совпадающим
  // (exerciseId, occurrence, setIndex). В журнал ничего не пишется.
  const repeatWorkout = () => {
    type SessAgg = { week: number; day: number; maxTs: number; logs: SSessionSetLog[] };
    const bySession = new Map<string, SessAgg>();
    for (const l of planLogs) {
      if (!l || typeof l !== 'object') continue;
      if (l.skipped === true) continue;
      if (l.made !== true) continue;
      const w = Number(l.week);
      const d = Number(l.day);
      if (!Number.isFinite(w) || !Number.isFinite(d)) continue;
      if (!isSessionBefore({ week: w, day: d }, { week: effWeek, day: effDay })) continue;
      const tsRaw = Number(l.ts);
      const ts = Number.isFinite(tsRaw) ? tsRaw : -Infinity;
      const k = `${w}:${d}`;
      const agg = bySession.get(k);
      if (agg) {
        if (ts > agg.maxTs) agg.maxTs = ts;
        agg.logs.push(l);
      } else {
        bySession.set(k, { week: w, day: d, maxTs: ts, logs: [l] });
      }
    }
    let best: SessAgg | null = null;
    for (const agg of bySession.values()) {
      if (
        !best ||
        agg.maxTs > best.maxTs ||
        (agg.maxTs === best.maxTs && (agg.week > best.week || (agg.week === best.week && agg.day > best.day)))
      ) {
        best = agg;
      }
    }
    if (!best) {
      setHistoryStatus(L('Нет предыдущей тренировки для повтора', 'No previous workout to repeat'));
      return;
    }
    const chosen = best;
    const bySlot = new Map<string, SSessionSetLog>();
    for (const l of chosen.logs) {
      const exId = String(l.exerciseId ?? '');
      const setIdx = Number(l.setIndex);
      if (!exId || !Number.isFinite(setIdx)) continue;
      const w = Number(l.actualWeightKg);
      const r = Number(l.actualReps);
      if (!Number.isFinite(w) || w < 0 || !Number.isFinite(r) || r <= 0) continue;
      const occ = logOccurrenceOf(l.occurrence);
      bySlot.set(`${exId}|${occ}|${Math.trunc(setIdx)}`, l);
    }
    if (bySlot.size === 0) {
      setHistoryStatus(L('Нет предыдущей тренировки для повтора', 'No previous workout to repeat'));
      return;
    }
    const patch: Record<string, DraftFields> = {};
    let filled = 0;
    let occupied = 0;
    exerciseList.forEach((ex, exIdx) => {
      const sets = setsForExercise(ex);
      const occ = occurrenceByExIdx.get(exIdx) ?? 0;
      for (let i = 0; i < sets.length; i++) {
        const src = bySlot.get(`${ex.id}|${occ}|${i}`);
        if (!src) continue;
        const key = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
        if (isDraftOccupied(drafts[key])) {
          occupied += 1;
          continue;
        }
        const rpeRaw = Number(src.rpe);
        const rpe = src.rpe != null && Number.isFinite(rpeRaw) ? rpeRaw : null;
        patch[key] = draftPatchFromActual({
          weightKg: Number(src.actualWeightKg),
          reps: Math.max(0, Math.round(Number(src.actualReps))),
          rpe,
        });
        filled += 1;
      }
    });
    if (filled === 0) {
      setHistoryStatus(
        occupied > 0
          ? L(
              `Повторено из нед ${chosen.week} · дн ${chosen.day}: 0 слотов — занятые слоты не тронуты: ${occupied}`,
              `Repeated from wk ${chosen.week} · d ${chosen.day}: 0 slots — occupied slots left untouched: ${occupied}`,
            )
          : L(
              `В прошлой тренировке (нед ${chosen.week} · дн ${chosen.day}) нет подходящих слотов для повтора`,
              `The previous workout (wk ${chosen.week} · d ${chosen.day}) has no matching slots to repeat`,
            ),
      );
      return;
    }
    setDrafts((p) => ({ ...p, ...patch }));
    const tail =
      occupied > 0
        ? L(` · занятые слоты не тронуты: ${occupied}`, ` · occupied slots left untouched: ${occupied}`)
        : '';
    setHistoryStatus(
      L(
        `Повторено из нед ${chosen.week} · дн ${chosen.day}: ${filled} слотов${tail}`,
        `Repeated from wk ${chosen.week} · d ${chosen.day}: ${filled} slots${tail}`,
      ),
    );
  };

  // «↺ Прошлое» в строке неотмеченного сета: тот же принцип «только пустой черновик».
  const fillPreviousSlot = (row: MissingPlannedSlot) => {
    if (!row.previous) return;
    fillPreviousActual(row.exerciseId, row.exIdx, row.setIndex, row.previous);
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

  // «⏭ Пропустить» в списке неотмеченных: запись skipped:true через общий путь recordSet
  // (та же квота/pending/undo-логика; слот закрывается, но не является попыткой).
  const skipMissedSlot = (row: MissingPlannedSlot) => {
    const ex = exerciseList[row.exIdx];
    if (!ex || ex.id !== row.exerciseId) return;
    const ws = row.targetWorkSet ??
      setsForExercise(ex)[row.setIndex] ?? {
        reps: row.plannedReps,
        rir: 0,
        weight: row.plannedWeightKg,
      };
    recordSet(ex, row.exIdx, row.setIndex, ws, 'skip');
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
      const text = buildSessionReportText(plan, logs, { sessionNotes: sessionNotesMap });
      const ok = await copyText(text);
      setCopyStatus(ok ? 'ok' : 'fail');
      setCopyMsg(ok ? L('Скопировано', 'Copied') : L('Не удалось скопировать', 'Copy failed'));
    } catch {
      setCopyStatus('fail');
      setCopyMsg(L('Не удалось скопировать', 'Copy failed'));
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
            {L(
              '⚠ Не сохранено локально (квота/приватный режим) — сет в памяти: повторите «Сделано/Промах» или отмените до закрытия тренировки, после закрытия запись не сохранится.',
              '⚠ Not saved locally (quota/private mode) — the set is in memory: repeat “Made/Miss” or undo before closing the workout, after closing the entry will not be saved.',
            )}
          </span>
        </InfoBanner>
      )}
      <SectionCard
        title={L('Тренажёр сессии', 'Session runner')}
        subtitle={L(
          'Сет-за-сетом: вес, повторы, make/miss, отдых, блины и разминка',
          'Set by set: weight, reps, make/miss, rest, plates and warm-up',
        )}
        icon="🏋️"
        accent
        right={
          onClose ? (
            <button
              ref={closeBtnRef}
              type="button"
              data-ss="close-runner-header"
              aria-label={L('Закрыть тренажёр', 'Close session runner')}
              onClick={onClose}
              style={{ ...BTN_SMALL, minHeight: 44, flexShrink: 0 }}
            >
              {L('Закрыть', 'Close')}
            </button>
          ) : undefined
        }
      >
        {weeks.length === 0 ? (
          <InfoBanner tone="warn" live={false}>
            {L('В плане нет недель — тренировать нечего.', 'The plan has no weeks — nothing to train.')}
          </InfoBanner>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={LABEL}>{L('Неделя', 'Week')}</span>
              <div style={{ ...ROW, gap: 6 }}>
                {weeks.map((w) => (
                  <span key={w.week} data-ss="week-chip" data-week={w.week}>
                    <ChipToggle
                      active={weekObj?.week === w.week}
                      onClick={() => selectWeek(w)}
                      ariaLabel={L(`Неделя ${w.week}`, `Week ${w.week}`)}
                    >
                      {L('Нед.', 'Wk')} {w.week}
                    </ChipToggle>
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={LABEL}>{L('Сессия', 'Session')}</span>
              {sessions.length === 0 ? (
                <InfoBanner tone="warn" live={false}>
                  {L('В выбранной неделе нет сессий.', 'There are no sessions in the selected week.')}
                </InfoBanner>
              ) : (
                <div style={{ ...ROW, gap: 6 }}>
                  {sessions.map((s) => (
                    <span key={s.day} data-ss="session-chip" data-session-tag={s.sessionTag} data-day={s.day}>
                      <ChipToggle
                        active={sessionObj?.day === s.day}
                        onClick={() => setDayNo(s.day)}
                        ariaLabel={L(
                          `${SESSION_TAG_RU[s.sessionTag] || s.sessionTag} · день ${s.day}`,
                          `${SESSION_TAG_EN[s.sessionTag] || s.sessionTag} · day ${s.day}`,
                        )}
                      >
                        {tagText(s.sessionTag)} · {L(`д${s.day}`, `d${s.day}`)}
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
                    {tagText(sessionObj.sessionTag)} · {L('день', 'day')} {sessionObj.day}
                  </div>
                  <div style={HINT_SM}>
                    {L(
                      `Нед. ${effWeek}${weekObj?.phase ? ` · ${phaseText(weekObj.phase)}` : ''}${
                        sessionObj.character ? ` · ${sessionObj.character}` : ''
                      } · упражнений: ${exerciseList.length}`,
                      `Wk ${effWeek}${weekObj?.phase ? ` · ${phaseText(weekObj.phase)}` : ''}${
                        sessionObj.character ? ` · ${sessionObj.character}` : ''
                      } · exercises: ${exerciseList.length}`,
                    )}
                  </div>
                </div>

                <div data-ss="runner-ped-note" style={{ ...HINT_SM, fontSize: 12.5, color: TEXT_3, lineHeight: 1.5 }}>
                  {L(
                    'ПЭД-контекст: объём не меняется (mrvMult = 1.00); дозы не назначаются. Симптомы-предупреждения — в карточке ПЭД на шаге «Качество»/«План».',
                    'PED context: volume is unchanged (mrvMult = 1.00); doses are not prescribed. Warning symptoms are in the PED card on the “Quality”/“Plan” step.',
                  )}
                </div>

                <div data-ss="session-actions" style={{ ...ROW, gap: 6 }}>
                  <button
                    type="button"
                    data-ss="fill-previous-session"
                    aria-label={L('Все прошлые значения', 'All previous values')}
                    title={L(
                      'Заполнить пустые черновики прошлыми успешными значениями по всем упражнениям',
                      'Fill empty drafts with previous successful values across all exercises',
                    )}
                    onClick={fillPreviousForSession}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    {L('↺ Все прошлые значения', '↺ All previous values')}
                  </button>
                  <button
                    type="button"
                    data-ss="repeat-workout"
                    aria-label={L('Повторить тренировку', 'Repeat workout')}
                    title={L(
                      'Повторить последнюю завершённую тренировку этого плана',
                      'Repeat the last completed workout of this plan',
                    )}
                    onClick={repeatWorkout}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    {L('⟳ Повторить тренировку', '⟳ Repeat workout')}
                  </button>
                </div>

                <div data-ss="session-note-block" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={LABEL}>{L('Заметка к сессии', 'Session note')}</span>
                  <textarea
                    data-ss="session-note"
                    aria-label={L('Заметка к сессии', 'Session note')}
                    maxLength={SESSION_NOTE_MAX_LEN}
                    rows={2}
                    placeholder={L('Заметка к сессии…', 'Session note…')}
                    value={sessionNoteValue}
                    onChange={(e) => changeSessionNote(e.target.value)}
                    style={{
                      ...INPUT,
                      minHeight: 44,
                      padding: '10px 12px',
                      fontSize: 13,
                      boxSizing: 'border-box',
                      resize: 'vertical',
                    }}
                  />
                  {sessionNoteError && (
                    <div
                      data-ss="session-note-error"
                      role="status"
                      style={{ ...HINT_SM, color: '#FF9F0A', fontWeight: 600, lineHeight: 1.45 }}
                    >
                      {sessionNoteError}
                    </div>
                  )}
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
                      border: '1px solid rgba(255,159,10,0.30)',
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
                      {L(
                        `В журнале отмечено ${missingInfo.logged} из ${missingInfo.total} плановых сетов · не отмечено ${missingInfo.missing.length}`,
                        `Logged ${missingInfo.logged} of ${missingInfo.total} planned sets · not marked ${missingInfo.missing.length}`,
                      )}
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
                        const setLabel = L(
                          `${row.exerciseName} сет ${row.setIndex + 1}`,
                          `${row.exerciseName} set ${row.setIndex + 1}`,
                        );
                        return (
                          <div
                            key={rowKey}
                            data-ss="missing-set-row"
                            data-exercise-id={row.exerciseId}
                            data-set-index={row.setIndex}
                            data-occurrence={row.occurrence}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span style={{ ...HINT_SM, color: TEXT_1, fontSize: 12, flex: '1 1 150px' }}>
                              {L(
                                `${row.exerciseName} · сет ${row.setIndex + 1} · план ${fmtKg(row.plannedWeightKg)} кг × ${row.plannedReps}`,
                                `${row.exerciseName} · set ${row.setIndex + 1} · plan ${fmtKg(row.plannedWeightKg)} kg × ${row.plannedReps}`,
                              )}
                            </span>
                            <button
                              type="button"
                              data-ss="fill-previous-set"
                              aria-label={L(`Прошлое: ${setLabel}`, `Previous: ${setLabel}`)}
                              disabled={!row.previous}
                              title={
                                row.previous
                                  ? L(
                                      `Подставить прошлое: нед ${row.previous.week} · дн ${row.previous.day}`,
                                      `Substitute previous: wk ${row.previous.week} · d ${row.previous.day}`,
                                    )
                                  : L(
                                      'Нет прошлой успешной записи этого сета',
                                      'No previous successful entry for this set',
                                    )
                              }
                              onClick={() => fillPreviousSlot(row)}
                              style={{ ...BTN_SMALL, minHeight: 44, opacity: row.previous ? 1 : 0.45 }}
                            >
                              {L('↺ Прошлое', '↺ Previous')}
                            </button>
                            <button
                              type="button"
                              data-ss="mark-missed-set"
                              aria-label={L(`Отметить промах: ${setLabel}`, `Mark miss: ${setLabel}`)}
                              onClick={() => markMissedSlot(row)}
                              style={{ ...MISS_BTN_STYLE, flex: '0 1 auto' }}
                            >
                              {L('✕ Промах', '✕ Miss')}
                            </button>
                            <button
                              type="button"
                              data-ss="skip-missed-set"
                              aria-label={L(`Пропустить: ${setLabel}`, `Skip: ${setLabel}`)}
                              onClick={() => skipMissedSlot(row)}
                              style={{ ...SKIP_BTN_STYLE, flex: '0 1 auto' }}
                            >
                              {L('⏭ Пропустить', '⏭ Skip')}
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
                    background: 'var(--surface-2, #181d26)',
                    border: `1px solid ${SEPARATOR}`,
                  }}
                >
                  <span style={LABEL}>{L('Отдых', 'Rest')}</span>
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
                  <span style={HINT_SM}>{L(`длительность ${restDuration} с`, `duration ${restDuration} s`)}</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                    <button
                      type="button"
                      data-ss="rest-start"
                      onClick={startRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Старт', 'Start')}
                    </button>
                    <button
                      type="button"
                      data-ss="rest-pause"
                      onClick={pauseRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Пауза', 'Pause')}
                    </button>
                    <button
                      type="button"
                      data-ss="rest-reset"
                      onClick={resetRest}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Сброс', 'Reset')}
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
                      border: `1px solid ${ACCENT_BORDER}`,
                    }}
                  >
                    <span style={{ ...HINT_SM, fontWeight: 700, color: TEXT_1 }}>
                      {L('Разминка', 'Warm-up')} ({firstEx?.name}):
                    </span>
                    {warmup.map((w, i) => (
                      <Highlight key={i} color={ACCENT}>
                        {fmtKg(w.weight)}×{w.reps}
                      </Highlight>
                    ))}
                  </div>
                )}

                {exerciseList.length === 0 ? (
                  <InfoBanner tone="info" live={false}>
                    {L('В этой сессии нет упражнений.', 'There are no exercises in this session.')}
                  </InfoBanner>
                ) : (
                  exerciseList.map((ex, exIdx) => {
                    const sets = setsForExercise(ex);
                    // Дубли exerciseId различаются occurrence (как в PlanView/движках):
                    // у каждой карточки свой слот журнала, статус, «след. вес» и история.
                    const exOccurrence = occurrenceByExIdx.get(exIdx) ?? 0;
                    // Волна 21 (F-7): суперсет — метка группы по порядку первых вхождений в сессии.
                    const exSupersetGroup = normalizeSupersetGroup(ex.supersetGroup);
                    const exSupersetLabel = exSupersetGroup ? supersetGroupLabel(sessionObj, exSupersetGroup) : '';
                    const loggedIdx = new Set(
                      sessionLogs
                        .filter((l) => l.exerciseId === ex.id && logOccurrenceOf(l.occurrence) === exOccurrence)
                        .map((l) => Number(l.setIndex)),
                    );
                    const nextIdx = sets.findIndex((_, i) => !loggedIdx.has(i));
                    // «След. вес» учитывает историю прошлых недель плана (канонические логи),
                    // но не логи будущих сессий относительно выбранной недели/дня; дубли
                    // упражнения матчатся по occurrence.
                    const nextWeightKg =
                      nextIdx >= 0
                        ? suggestNextWeight(ex, nextIdx, planLogs, planId, { week: effWeek, day: effDay }, exOccurrence)
                        : null;
                    const isDupExerciseId = exerciseList.filter((e) => e && e.id === ex.id).length > 1;
                    const exPrev = prevValuesByExIdx.get(exIdx);
                    const prevSource = exPrev?.source ?? null;
                    const canFillPrevious = !!prevSource;
                    // B-18: кнопка «Перезаписать» доступна, когда есть история и хотя бы один занятый черновик.
                    const hasOccupiedDraft = sets.some((_, i) =>
                      isDraftOccupied(drafts[`${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`]),
                    );
                    const exNoteKey = exerciseNoteKey(exIdx, ex.id);
                    const exNoteValue = exerciseNoteValue(ex, exIdx);
                    const whyKey = `${effWeek}:${effDay}:${exIdx}:${ex.id}`;
                    const whyBodyId = `runner-why-body-${effWeek}-${effDay}-${exIdx}`;
                    const whyOpenHere = whyOpen[whyKey] === true;
                    return (
                      <div
                        key={`${ex.id}:${exIdx}`}
                        data-ss="exercise"
                        data-exercise-id={ex.id}
                        data-occurrence={exOccurrence}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          padding: 10,
                          borderRadius: RADIUS_MD,
                          background: 'var(--surface-2, #181d26)',
                          border: `1px solid ${SEPARATOR}`,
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
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                              minWidth: 0,
                            }}
                          >
                            <div style={{ fontSize: 15, fontWeight: 700, color: TEXT_1 }}>{ex.name}</div>
                            {exSupersetGroup && (
                              <span
                                data-ss="superset-badge"
                                aria-label={L(
                                  `Упражнение в суперсете ${exSupersetLabel}`,
                                  `Exercise in superset ${exSupersetLabel}`,
                                )}
                                style={{
                                  fontSize: 10,
                                  fontWeight: 800,
                                  padding: '2px 6px',
                                  borderRadius: 5,
                                  background: 'rgba(168,85,247,0.14)',
                                  color: '#d8b4fe',
                                  border: '1px solid rgba(168,85,247,0.30)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {L('⛓ Суперсет', '⛓ Superset')} {exSupersetLabel}
                              </span>
                            )}
                          </div>
                          <div style={{ ...ROW, gap: 6 }}>
                            <span style={HINT_SM}>
                              {ex.character} · {ex.sets}×{ex.reps}
                              {Number.isFinite(Number(ex.rir)) ? ` · RIR ${ex.rir}` : ''}
                            </span>
                            {nextWeightKg != null && (
                              <span data-ss="next-weight">
                                <Badge color={ACCENT} bg="rgba(0,230,138,0.10)" border="rgba(0,230,138,0.24)">
                                  {L(`след. вес: ${fmtKg(nextWeightKg)} кг`, `next weight: ${fmtKg(nextWeightKg)} kg`)}
                                </Badge>
                              </span>
                            )}
                            <button
                              type="button"
                              data-ss="fill-previous-ex"
                              aria-label={L(`Прошлые значения: ${ex.name}`, `Previous values: ${ex.name}`)}
                              disabled={!canFillPrevious}
                              title={
                                prevSource
                                  ? L(
                                      `Подставить прошлые успешные значения (нед ${prevSource.week} · дн ${prevSource.day})`,
                                      `Substitute previous successful values (wk ${prevSource.week} · d ${prevSource.day})`,
                                    )
                                  : L(
                                      'Нет прошлых записей по этому упражнению',
                                      'No previous entries for this exercise',
                                    )
                              }
                              onClick={() => fillPreviousForExercise(ex, exIdx, sets)}
                              style={{ ...BTN_SMALL, minHeight: 44, opacity: canFillPrevious ? 1 : 0.45 }}
                            >
                              {L('↺ Прошлые значения', '↺ Previous values')}
                            </button>
                            {prevSource && hasOccupiedDraft && (
                              <button
                                type="button"
                                data-ss="fill-previous-ex-overwrite"
                                aria-label={L(
                                  `Перезаписать из прошлого: ${ex.name}`,
                                  `Overwrite from previous: ${ex.name}`,
                                )}
                                title={L(
                                  `Перезаписать черновики прошлыми успешными значениями (нед ${prevSource.week} · дн ${prevSource.day})`,
                                  `Overwrite drafts with previous successful values (wk ${prevSource.week} · d ${prevSource.day})`,
                                )}
                                onClick={() => fillPreviousForExercise(ex, exIdx, sets, true)}
                                style={{ ...BTN_SMALL, minHeight: 44 }}
                              >
                                {L('↺ Перезаписать из прошлого', '↺ Overwrite from previous')}
                              </button>
                            )}
                            <button
                              type="button"
                              data-ss="runner-why"
                              aria-expanded={whyOpenHere}
                              aria-controls={whyBodyId}
                              aria-label={L(`Почему: ${ex.name}`, `Why: ${ex.name}`)}
                              onClick={() => setWhyOpen((p) => ({ ...p, [whyKey]: !p[whyKey] }))}
                              style={{
                                ...BTN_SMALL,
                                minHeight: 44,
                                padding: '8px 10px',
                                fontSize: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <SsIcon name="info" size={15} /> {L('Почему?', 'Why?')}
                            </button>
                          </div>
                        </div>
                        {whyOpenHere &&
                          (() => {
                            const exNode = explainExercise(plan, effWeek, effDay, exIdx, plan.inputSnapshot);
                            const setNode =
                              sets.length > 0 ? explainSet(plan, effWeek, effDay, exIdx, 0, plan.inputSnapshot) : null;
                            const whySources = Array.isArray(exNode.source) ? exNode.source.slice(0, 2).join('; ') : '';
                            return (
                              <div
                                id={whyBodyId}
                                data-ss="runner-why-body"
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4,
                                  padding: '8px 10px',
                                  borderRadius: RADIUS_SM,
                                  background: 'var(--surface-2, #181d26)',
                                  border: `1px solid ${SEPARATOR}`,
                                  fontSize: 12.5,
                                  color: TEXT_1,
                                  lineHeight: 1.45,
                                  overflowWrap: 'anywhere',
                                }}
                              >
                                <div style={{ fontWeight: 700 }}>{exNode.title}</div>
                                <div data-ss="runner-why-summary">{exNode.summary}</div>
                                {exNode.details.slice(0, 3).map((d, i) => (
                                  <div key={i} data-ss="runner-why-detail" style={{ color: TEXT_3 }}>
                                    {d}
                                  </div>
                                ))}
                                {setNode && (
                                  <div
                                    data-ss="runner-why-set"
                                    style={{
                                      borderTop: `1px solid ${SEPARATOR}`,
                                      paddingTop: 4,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 2,
                                    }}
                                  >
                                    <div style={{ fontWeight: 700 }}>{L('Следующий вес / L4', 'Next weight / L4')}</div>
                                    <div>{setNode.summary}</div>
                                    {setNode.handEdited && (
                                      <div style={{ color: 'var(--ss-warn)', fontWeight: 700 }}>
                                        {L('изменено вручную', 'manually edited')}
                                      </div>
                                    )}
                                    {setNode.dataGaps && setNode.dataGaps.length > 0 && (
                                      <div style={{ color: 'var(--ss-warn)' }}>
                                        {L('Пробел:', 'Gap:')} {setNode.dataGaps[0]}
                                      </div>
                                    )}
                                  </div>
                                )}
                                <div data-ss="runner-why-source" style={{ color: TEXT_3 }}>
                                  {L('Источник:', 'Source:')}{' '}
                                  {whySources || L('источник не указан', 'source not specified')}
                                  {exNode.evidence?.level
                                    ? L(` · уровень: ${exNode.evidence.level}`, ` · level: ${exNode.evidence.level}`)
                                    : ''}
                                </div>
                              </div>
                            );
                          })()}
                        {isDupExerciseId && (
                          <div data-ss="runner-dup-warning" style={{ ...HINT_SM, lineHeight: 1.45 }}>
                            {L(
                              `ID упражнения «${ex.id}» повторяется в сессии — у каждой карточки свой слот журнала и своя история (по порядку вхождения).`,
                              `Exercise ID “${ex.id}” repeats in the session — each card has its own log slot and its own history (by occurrence order).`,
                            )}
                          </div>
                        )}
                        {ex.comment && <div style={HINT_SM}>{ex.comment}</div>}
                        <input
                          type="text"
                          data-ss="exercise-note"
                          aria-label={L(`Заметка к упражнению: ${ex.name}`, `Exercise note: ${ex.name}`)}
                          autoComplete="off"
                          placeholder={L('Заметка к упражнению…', 'Exercise note…')}
                          maxLength={200}
                          value={exNoteValue}
                          onChange={(e) => {
                            const v = e.target.value.slice(0, 200);
                            setExerciseNoteEdits((p) => ({ ...p, [exNoteKey]: v }));
                          }}
                          style={{
                            ...INPUT,
                            minHeight: 44,
                            padding: '10px 12px',
                            fontSize: 13,
                            boxSizing: 'border-box',
                          }}
                        />
                        {sets.length === 0 && (
                          <div data-ss="exercise-no-sets" style={HINT_SM}>
                            {L(
                              'В плане нет рабочих сетов для этого упражнения.',
                              'There are no work sets for this exercise in the plan.',
                            )}
                          </div>
                        )}
                        {sets.map((ws, i) => {
                          const targetWeight = Math.max(0, Number(ws.weight) || 0);
                          const targetReps = Math.max(0, Math.round(Number(ws.reps) || 0));
                          const draftKey = `${effWeek}:${effDay}:${exIdx}:${ex.id}:${i}`;
                          const draft = drafts[draftKey] || {};
                          const weightVal = draft.weight ?? String(targetWeight);
                          const repsVal = draft.reps ?? String(targetReps);
                          const rpeVal = draft.rpe ?? '';
                          const distVal = draft.dist ?? '';
                          const timeVal = draft.time ?? '';
                          // F-5: единицы ивента (дистанция/время): приоритет — поля workSet, фолбэк — EVENT_META/carry/loading.
                          const ev = eventSetMetricsFor(ws, ex.id);
                          const plateInput = parseNum(weightVal);
                          const plateKg = Number.isFinite(plateInput) && plateInput > 0 ? plateInput : targetWeight;
                          const plates = platesFor(plateKg, { sex });
                          const last = latestLogForSet(ex.id, i, exOccurrence);
                          const lastSkipped = last?.skipped === true;
                          // F-5: факт дистанции/времени уже залогиненного сета — кратко в статусе строки.
                          const lastDistRaw = Number(last?.actualDistanceM);
                          const lastTimeRaw = Number(last?.actualTimeSec);
                          const lastEventFact = [
                            Number.isFinite(lastDistRaw) && lastDistRaw > 0
                              ? L(`${fmtEventNum(lastDistRaw)} м`, `${fmtEventNum(lastDistRaw)} m`)
                              : '',
                            Number.isFinite(lastTimeRaw) && lastTimeRaw > 0
                              ? L(`${fmtEventNum(lastTimeRaw)} с`, `${fmtEventNum(lastTimeRaw)} s`)
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');
                          // F-2: прошлое успешное значение именно этого слота (строго ранние сессии, то же occurrence).
                          const prevActual = exPrev?.slots[i] ?? null;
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
                                background: 'var(--surface-2, #181d26)',
                                border: `1px solid ${SEPARATOR}`,
                              }}
                            >
                              <div style={{ ...ROW, gap: 8 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: TEXT_1, minWidth: 44 }}>
                                  {L(`Сет ${i + 1}`, `Set ${i + 1}`)}
                                </span>
                                <span
                                  data-ss="set-target"
                                  style={{ fontSize: 12, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}
                                >
                                  {L('цель', 'target')}{' '}
                                  <Highlight color={ACCENT}>
                                    {L(
                                      `${fmtKg(targetWeight)} кг × ${targetReps}`,
                                      `${fmtKg(targetWeight)} kg × ${targetReps}`,
                                    )}
                                  </Highlight>
                                </span>
                                {(ev.plannedDistanceM != null || ev.plannedTimeCapS != null) && (
                                  <span
                                    data-ss="set-event-target"
                                    style={{ fontSize: 12, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}
                                  >
                                    {ev.plannedDistanceM != null
                                      ? L(
                                          `дистанция ${fmtEventNum(ev.plannedDistanceM)} м`,
                                          `distance ${fmtEventNum(ev.plannedDistanceM)} m`,
                                        )
                                      : ''}
                                    {ev.plannedDistanceM != null && ev.plannedTimeCapS != null ? ' · ' : ''}
                                    {ev.plannedTimeCapS != null
                                      ? L(
                                          `лимит ${fmtEventNum(ev.plannedTimeCapS)} с`,
                                          `limit ${fmtEventNum(ev.plannedTimeCapS)} s`,
                                        )
                                      : ''}
                                  </span>
                                )}
                                {last && (
                                  <span
                                    data-ss="set-status"
                                    data-status={lastSkipped ? 'skipped' : last.made ? 'made' : 'miss'}
                                    data-event-fact={lastEventFact || undefined}
                                  >
                                    {lastSkipped ? (
                                      <Badge
                                        color="#8E8E93"
                                        bg="rgba(142,142,147,0.14)"
                                        border="rgba(142,142,147,0.32)"
                                      >
                                        {L('пропущено', 'skipped')}
                                      </Badge>
                                    ) : last.made ? (
                                      <Badge color="#30D158" bg="rgba(48,209,88,0.12)" border="rgba(48,209,88,0.30)">
                                        {L(
                                          `сделано ${fmtKg(last.actualWeightKg)}×${last.actualReps}${
                                            lastEventFact ? ` · ${lastEventFact}` : ''
                                          }`,
                                          `made ${fmtKg(last.actualWeightKg)}×${last.actualReps}${
                                            lastEventFact ? ` · ${lastEventFact}` : ''
                                          }`,
                                        )}
                                      </Badge>
                                    ) : (
                                      <Badge color="#FF9F0A" bg="rgba(255,159,10,0.12)" border="rgba(255,159,10,0.30)">
                                        {L(
                                          `промах: −${Math.max(0, Number(last.missedReps) || 0)} повт.${
                                            lastEventFact ? ` · ${lastEventFact}` : ''
                                          }`,
                                          `miss: −${Math.max(0, Number(last.missedReps) || 0)} reps${
                                            lastEventFact ? ` · ${lastEventFact}` : ''
                                          }`,
                                        )}
                                      </Badge>
                                    )}
                                  </span>
                                )}
                                {prevActual && (
                                  <button
                                    type="button"
                                    data-ss="set-prev-value"
                                    data-prev-week={prevActual.week}
                                    data-prev-day={prevActual.day}
                                    aria-label={L(
                                      `Прошлое значение: ${ex.name} сет ${i + 1}: нед ${prevActual.week} · дн ${prevActual.day} ${fmtKg(prevActual.weightKg)}×${prevActual.reps}`,
                                      `Previous value: ${ex.name} set ${i + 1}: wk ${prevActual.week} · d ${prevActual.day} ${fmtKg(prevActual.weightKg)}×${prevActual.reps}`,
                                    )}
                                    title={L(
                                      `Подставить прошлое: нед ${prevActual.week} · дн ${prevActual.day}`,
                                      `Substitute previous: wk ${prevActual.week} · d ${prevActual.day}`,
                                    )}
                                    onClick={() => fillPreviousActual(ex.id, exIdx, i, prevActual)}
                                    style={{ ...BTN_SMALL, minHeight: 44, padding: '6px 10px', fontSize: 11 }}
                                  >
                                    {L(
                                      `нед ${prevActual.week} · ${fmtKg(prevActual.weightKg)}×${prevActual.reps}`,
                                      `wk ${prevActual.week} · ${fmtKg(prevActual.weightKg)}×${prevActual.reps}`,
                                    )}
                                  </button>
                                )}
                              </div>

                              <div style={{ ...ROW, gap: 8, alignItems: 'flex-end' }}>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <span style={{ ...HINT_SM, fontSize: 10 }}>{L('Вес, кг', 'Weight, kg')}</span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    step={0.5}
                                    value={weightVal}
                                    aria-label={L(`Вес: ${ex.name} сет ${i + 1}`, `Weight: ${ex.name} set ${i + 1}`)}
                                    onChange={(e) => updateDraft(draftKey, { weight: e.target.value })}
                                    style={{ ...NUMBER_INPUT, width: 92 }}
                                  />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <span style={{ ...HINT_SM, fontSize: 10 }}>{L('Повторы', 'Reps')}</span>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    max={Math.min(200, targetReps + 10)}
                                    step={1}
                                    value={repsVal}
                                    aria-label={L(`Повторы: ${ex.name} сет ${i + 1}`, `Reps: ${ex.name} set ${i + 1}`)}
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
                                    aria-label={L(`RPE: ${ex.name} сет ${i + 1}`, `RPE: ${ex.name} set ${i + 1}`)}
                                    onChange={(e) => updateDraft(draftKey, { rpe: e.target.value })}
                                    style={{ ...NUMBER_INPUT, width: 68 }}
                                  />
                                </label>
                              </div>

                              {(ev.showDistanceInput || ev.showTimeInput) && (
                                <div
                                  data-ss="set-event-inputs"
                                  style={{ ...ROW, gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}
                                >
                                  {ev.showDistanceInput && (
                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                      <span style={{ ...HINT_SM, fontSize: 10 }}>
                                        {L('Дистанция, м', 'Distance, m')}
                                      </span>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        data-ss="dist-input"
                                        autoComplete="off"
                                        placeholder={
                                          ev.plannedDistanceM != null ? fmtEventNum(ev.plannedDistanceM) : '—'
                                        }
                                        value={distVal}
                                        aria-label={L(
                                          `Дистанция, м: ${ex.name} · сет ${i + 1}`,
                                          `Distance, m: ${ex.name} · set ${i + 1}`,
                                        )}
                                        onChange={(e) => updateDraft(draftKey, { dist: e.target.value })}
                                        style={{ ...NUMBER_INPUT, width: 96 }}
                                      />
                                    </label>
                                  )}
                                  {ev.showTimeInput && (
                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                      <span style={{ ...HINT_SM, fontSize: 10 }}>{L('Время, с', 'Time, s')}</span>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        data-ss="time-input"
                                        autoComplete="off"
                                        placeholder={ev.plannedTimeCapS != null ? fmtEventNum(ev.plannedTimeCapS) : '—'}
                                        value={timeVal}
                                        aria-label={L(
                                          `Время, с: ${ex.name} · сет ${i + 1}`,
                                          `Time, s: ${ex.name} · set ${i + 1}`,
                                        )}
                                        onChange={(e) => updateDraft(draftKey, { time: e.target.value })}
                                        style={{ ...NUMBER_INPUT, width: 96 }}
                                      />
                                    </label>
                                  )}
                                </div>
                              )}

                              <div style={{ ...ROW, gap: 8 }}>
                                <button
                                  type="button"
                                  data-ss="made-btn"
                                  aria-label={L(`Сделано: ${ex.name} сет ${i + 1}`, `Made: ${ex.name} set ${i + 1}`)}
                                  onClick={() => recordSet(ex, exIdx, i, ws, 'made')}
                                  style={MADE_BTN_STYLE}
                                >
                                  {L('✓ Сделано', '✓ Made')}
                                </button>
                                <button
                                  type="button"
                                  data-ss="miss-btn"
                                  aria-label={L(`Промах: ${ex.name} сет ${i + 1}`, `Miss: ${ex.name} set ${i + 1}`)}
                                  onClick={() => recordSet(ex, exIdx, i, ws, 'miss')}
                                  style={MISS_BTN_STYLE}
                                >
                                  {L('✗ Промах', '✗ Miss')}
                                </button>
                              </div>

                              <div data-ss="plates" style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.4 }}>
                                {L(
                                  `блины на сторону (гриф ${plates.barKg} кг):`,
                                  `plates per side (bar ${plates.barKg} kg):`,
                                )}{' '}
                                <Highlight color={ACCENT}>{platesLabel(plates)}</Highlight>
                                {plates.remainderKg ? (
                                  <span>
                                    {L(` · остаток ${plates.remainderKg} кг`, ` · remainder ${plates.remainderKg} kg`)}
                                  </span>
                                ) : null}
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
                {L(
                  'В выбранной неделе нет сессий для тренировки.',
                  'There are no sessions to train in the selected week.',
                )}
              </InfoBanner>
            )}
          </>
        )}
      </SectionCard>

      <SectionCard
        title={L('Итоги сессии', 'Session summary')}
        subtitle={
          sessionObj
            ? L(
                `Нед. ${effWeek} · день ${effDay} · ${SESSION_TAG_RU[sessionObj.sessionTag] || sessionObj.sessionTag}`,
                `Wk ${effWeek} · day ${effDay} · ${SESSION_TAG_EN[sessionObj.sessionTag] || sessionObj.sessionTag}`,
              )
            : L('нет выбранной сессии', 'no session selected')
        }
        icon="📈"
      >
        <div data-ss="session-summary" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <StatTile
              label={L('Сделано', 'Made')}
              value={`${summary.madeSets}/${summary.loggedSets}`}
              sub={L(
                `план ${summary.plannedSets} сетов${
                  summary.skippedSets > 0 ? ` · пропущено ${summary.skippedSets}` : ''
                }`,
                `plan ${summary.plannedSets} sets${summary.skippedSets > 0 ? ` · skipped ${summary.skippedSets}` : ''}`,
              )}
              icon="✓"
            />
            <StatTile
              label={L('Объём', 'Volume')}
              value={L(`${summary.volumeKg} кг`, `${summary.volumeKg} kg`)}
              sub={L(`промахи ${summary.missedReps} повт.`, `misses ${summary.missedReps} reps`)}
              icon="🏋️"
              color={ACCENT}
            />
            <StatTile
              label={L('Выполнение', 'Completion')}
              value={`${summary.completionPct}%`}
              sub={L(
                `залогировано ${summary.loggedSets} из ${summary.plannedSets}`,
                `logged ${summary.loggedSets} of ${summary.plannedSets}`,
              )}
              icon="%"
            />
          </div>

          {e1rmList.length > 0 ? (
            <div data-ss="summary-e1rm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {e1rmList.map((x) => (
                <div key={x.exerciseId} style={{ ...ROW, gap: 8, fontSize: 12, color: TEXT_1 }}>
                  <span>
                    {x.exerciseName}: e1RM <strong>{L(`${round1(x.e1rmKg)} кг`, `${round1(x.e1rmKg)} kg`)}</strong>
                  </span>
                  <span style={HINT_SM}>
                    {L(
                      `лучший вес ${fmtKg(x.bestWeightKg)} кг${
                        x.prevBestKg != null ? ` · было ${round1(x.prevBestKg)} кг` : ''
                      }`,
                      `best weight ${fmtKg(x.bestWeightKg)} kg${
                        x.prevBestKg != null ? ` · was ${round1(x.prevBestKg)} kg` : ''
                      }`,
                    )}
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
              {L('Пока нет залогированных сетов этой сессии.', 'No logged sets for this session yet.')}
            </div>
          )}

          <div data-ss="summary-prs" style={HINT_SM}>
            PR: {summary.prs.length ? summary.prs.map((p) => p.exerciseName).join(', ') : L('пока нет', 'none yet')}
          </div>
          <div style={HINT_SM}>
            {L(
              'e1RM — оценка (формула Эпли), ориентир, не результат.',
              'e1RM is an estimate (Epley formula), guidance, not a result.',
            )}
          </div>
        </div>

        <div
          data-runner-analytics
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 12px',
            borderRadius: RADIUS_MD,
            background: 'var(--surface-2, #181d26)',
            border: `1px solid ${SEPARATOR}`,
          }}
        >
          <span style={LABEL}>{L('Аналитика make/miss и объёма', 'Make/miss and volume analytics')}</span>
          {analytics.totalSets === 0 && analytics.skippedSets === 0 ? (
            <div data-runner-analytics-empty style={HINT_SM}>
              {L('Аналитика появится после первых сетов', 'Analytics will appear after the first sets')}
            </div>
          ) : (
            <>
              <div
                data-runner-analytics-total
                style={{ fontSize: 12, fontWeight: 700, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
              >
                {L(
                  `Сделано ${analytics.madeSets}/${analytics.totalSets} · make ${
                    analytics.makePct == null ? '—' : `${analytics.makePct}%`
                  }${analytics.skippedSets > 0 ? ` · пропущено ${analytics.skippedSets}` : ''}`,
                  `Made ${analytics.madeSets}/${analytics.totalSets} · make ${
                    analytics.makePct == null ? '—' : `${analytics.makePct}%`
                  }${analytics.skippedSets > 0 ? ` · skipped ${analytics.skippedSets}` : ''}`,
                )}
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
                      {L('Зона', 'Zone')} {b.band}: {b.made}/{b.attempts} · {b.makePct == null ? '—' : `${b.makePct}%`}
                    </div>
                  ))}
              </div>
              <div data-runner-analytics-volume style={HINT_SM}>
                {L(
                  `Объём 7 д: ${
                    analytics.recent7dVolumeKg === 0 && analytics.prev7dVolumeKg === 0
                      ? 'нет данных'
                      : `${analytics.recent7dVolumeKg} кг${
                          analytics.volumeDeltaPct != null
                            ? ` (Δ ${analytics.volumeDeltaPct > 0 ? '+' : ''}${analytics.volumeDeltaPct}% к прошлой неделе)`
                            : ''
                        }`
                  }`,
                  `7d volume: ${
                    analytics.recent7dVolumeKg === 0 && analytics.prev7dVolumeKg === 0
                      ? 'no data'
                      : `${analytics.recent7dVolumeKg} kg${
                          analytics.volumeDeltaPct != null
                            ? ` (Δ ${analytics.volumeDeltaPct > 0 ? '+' : ''}${analytics.volumeDeltaPct}% vs previous week)`
                            : ''
                        }`
                  }`,
                )}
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
            aria-label={L('Отменить последний сет', 'Undo last set')}
            disabled={!hasPlanLogs}
            onClick={undoLastSet}
            style={{ ...BTN_SMALL, minHeight: 44, opacity: hasPlanLogs ? 1 : 0.45 }}
          >
            {L('↶ Отменить последний сет', '↶ Undo last set')}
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
        title={L('Отчёт цикла', 'Cycle report')}
        subtitle={L(
          `${plan.weeks} нед · объём, make%, промахи и PR по неделям`,
          `${plan.weeks} wk · volume, make%, misses and PRs by week`,
        )}
        icon="📊"
        collapsible
        defaultOpen={false}
        summary={
          report.loggedSets > 0
            ? L(
                `сделано ${report.loggedSets} · объём ${report.volumeKg} кг`,
                `made ${report.loggedSets} · volume ${report.volumeKg} kg`,
              )
            : L('пока нет записей', 'no entries yet')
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
                background: 'var(--surface-2, #181d26)',
                border: `1px solid ${SEPARATOR}`,
                fontSize: 12,
                color: TEXT_1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <strong>{L(`Неделя ${w.week}`, `Week ${w.week}`)}</strong>
              <span style={HINT_SM}>{w.phase ? phaseText(w.phase) : '—'}</span>
              <span>
                {L('план', 'plan')} {w.plannedSets}
              </span>
              <span>
                {L('сделано', 'made')} {w.loggedSets}
              </span>
              {w.skippedSets > 0 && (
                <span>
                  {L('пропущено', 'skipped')} {w.skippedSets}
                </span>
              )}
              <span>
                {L('объём', 'volume')} {L(`${w.volumeKg} кг`, `${w.volumeKg} kg`)}
              </span>
              <span>make {w.madePct == null ? '—' : `${w.madePct}%`}</span>
              <span>
                {L('промахи', 'misses')} {w.missedReps} {L('повт.', 'reps')}
              </span>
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
            <span>{L('Итог:', 'Total:')}</span>
            <span>
              {L('план', 'plan')} {report.plannedSets}
            </span>
            <span>
              {L('сделано', 'made')} {report.loggedSets}
            </span>
            {report.skippedSets > 0 && (
              <span>
                {L('пропущено', 'skipped')} {report.skippedSets}
              </span>
            )}
            <span>
              {L('объём', 'volume')} {L(`${report.volumeKg} кг`, `${report.volumeKg} kg`)}
            </span>
            <span>make {report.madePct == null ? '—' : `${report.madePct}%`}</span>
            <span>
              {L('промахи', 'misses')} {report.missedReps} {L('повт.', 'reps')}
            </span>
          </div>
          <div style={{ ...ROW, gap: 8 }}>
            <button type="button" data-ss="copy-report" onClick={copyReport} style={{ ...BTN_SMALL, minHeight: 44 }}>
              {L('Копировать отчёт', 'Copy report')}
            </button>
            {onClose && (
              <button type="button" data-ss="close-runner" onClick={onClose} style={{ ...BTN_SMALL, minHeight: 44 }}>
                {L('Закрыть', 'Close')}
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
