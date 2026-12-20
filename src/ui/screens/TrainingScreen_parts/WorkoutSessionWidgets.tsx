/**
 * WorkoutSessionWidgets.tsx — 3 варианта виджета проведения тренировки (АПК, in-app).
 * Только UI-слой поверх существующих SessionPlayer / he_workout_log_v2.
 * Без чужих правок: самодостаточные карточки, монтируются 1 строкой где угодно.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ruCount, RU_PERCENTS } from '../../../engines/ru-plural';
import {
  loadActiveSession,
  loadSessions,
  getSessionsInWeek,
  summarizeActiveSession,
  type ActiveSessionSummary,
} from '../../../engines/workout-logger.engine';
import { getProfile, getSectionVersion } from '../../../core/profile-manager';
import {
  PLAN_DAY_SELECTED_EVENT,
  planDayWithSelection,
  todayPlanDate,
  writePlanDaySelection,
} from '../../../core/plan-day-selection';
import { pickPlanDayIndex } from '../../../engines/training-day.engine';
import { readActivePlanDay } from '../../../core/active-plan-day';
import { readRestClock } from '../../../core/session-clock-store';

const WHITE = '#fff';
const ACCENT = '#00e68a';
const CARD: React.CSSProperties = {
  background: 'var(--glass-bg)',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 18,
  padding: 12,
  margin: '8px 0',
};
const BIG_BTN: React.CSSProperties = {
  minHeight: 52,
  borderRadius: 14,
  border: 'none',
  fontWeight: 800,
  fontSize: 15,
  background: ACCENT,
  color: '#0a0a0a',
  padding: '12px 16px',
};
const GHOST_BTN: React.CSSProperties = {
  ...BIG_BTN,
  background: 'transparent',
  color: WHITE,
  border: '1px solid rgba(255,255,255,0.14)',
};
const TABULAR: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/**
 * Событие «записать следующий подход» — слушает SessionPlayer (фаза main).
 *
 * Возвращает true, если подхватил живой плеер. Пульт на главной/в дневнике
 * стоит и без плеера: там «+ Сет» молча ничего не делал (мёртвая кнопка),
 * поэтому вызывающий по false открывает проведение — записывать есть куда.
 */
export function requestQuickSet(): boolean {
  let handled = false;
  try {
    window.dispatchEvent(
      new CustomEvent('he-workout-quick-set', {
        detail: {
          handled: () => {
            handled = true;
          },
        },
      }),
    );
  } catch {
    /* noop */
  }
  return handled;
}

/**
 * Событие «открыть проведение тренировки» — слушает ExecutionZone.
 * Виджет может стоять где угодно (док, дневник, панель АПК) и без пропсов:
 * кнопка старта обязана что-то делать, иначе это мёртвая кнопка.
 */
export function requestOpenSession(): void {
  try {
    window.dispatchEvent(new Event('he-workout-open'));
  } catch {
    /* noop */
  }
}

/**
 * Живое состояние виджетов: перечитываем при записи подхода (событие от плеера),
 * по storage (другое окно/вкладка) и на фокус — пульт не должен «залипать»
 * на старом числе сетов, пока тренировка идёт.
 */
export function useWorkoutLive(): WorkoutWidgetState | null {
  const [state, setState] = useState<WorkoutWidgetState | null>(() => readLastWorkout());
  const refresh = React.useCallback(() => setState(readLastWorkout()), []);
  useEffect(() => {
    const onLive = () => refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'he_profile_v2' || e.key === 'he_workout_log_v2') invalidateWidgetPlanCache();
      if (
        e.key === 'he_workout_active_v1' ||
        e.key === 'he_workout_log_v2' ||
        e.key === 'he_pl_runtime' ||
        e.key === 'he_plan_day_selected' ||
        e.key === 'he_profile_v2' ||
        e.key === null
      )
        refresh();
    };
    const onFocus = () => refresh();
    window.addEventListener('he-workout-live-update', onLive);
    window.addEventListener('he-workout-quick-set', onLive);
    // Выбор дня плана меняет и подпись, и упражнения — виджет не должен
    // ждать перезагрузки, пока карточка дня уже показывает новый день.
    window.addEventListener(PLAN_DAY_SELECTED_EVENT, onLive);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('he-workout-live-update', onLive);
      window.removeEventListener('he-workout-quick-set', onLive);
      window.removeEventListener(PLAN_DAY_SELECTED_EVENT, onLive);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);
  return state;
}

export interface WidgetExercise {
  name: string;
  done: number;
  total: number;
  weight?: number;
  /** Повторы первого планового подхода — подпись плана, не факт. */
  reps?: number;
  /** RIR первого подхода; null/undefined — план RIR не назначал, выдумывать нельзя. */
  rir?: number;
  /** Последний фактический подход (для строки «80×8 → 82.5×8»). */
  lastWeight?: number;
  lastReps?: number;
  lastRir?: number;
  /** Следующая цель (план или повтор последнего факта). */
  nextWeight?: number;
  nextReps?: number;
  nextRir?: number;
}

export interface InAppRestInfo {
  running: boolean;
  endAtMs: number;
  remainingSec: number;
  totalSec: number;
  pausedSec?: number;
  sourceLabel?: string;
  /** Секундомер (счёт вверх) вместо обратного отсчёта. */
  countUp?: boolean;
  /** Момент старта секундомера (ms epoch); валиден при countUp && running. */
  countUpStartedAtMs?: number;
  /** Прошедшие секунды секундомера (на паузе — остаток). */
  elapsedSec?: number;
}

export interface WorkoutWidgetState {
  /** Подпись дня плана, например «День 2 · Верх». Без плана — фокус живой сессии. */
  dayLabel: string;
  exercises: WidgetExercise[];
  startedAt?: number;
  /** Живая (незавершённая) сессия: approaching/total считаются по факту подходов. */
  live?: ActiveSessionSummary;
  /** 0-based индекс дня плана; -1/undefined — плана нет. */
  planDayIndex?: number;
  /** Сколько дней в плане (`he_pl_runtime.days.length`); 0 — плана нет. */
  planDays?: number;
  /** Подписи всех дней плана для чипов выбора дня. */
  planDayLabels?: string[];
  /** День разрешён из `he_pl_runtime` — упражнения ниже плановые, а не из истории. */
  planned?: boolean;
  /** Последняя завершённая тренировка — подсказка пустого состояния, не «сегодня». */
  lastCompleted?: { date: string; focus: string };
  /** Отдых живой сессии (для in-app BIG/Пульта). */
  rest?: InAppRestInfo | null;
  paused?: boolean;
}

function fmtRestClock(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Отправить команду отдыха: через очередь widget-sync она уходит живому SessionPlayer
 * (релей события), а без смонтированного плеера (главная/дневник) применяется к
 * резервному rest-clock. После применения будим in-app виджеты.
 */
function sendRestCommand(cmd: { action: 'skip' } | { deltaSec: number }) {
  // Динамический импорт: widget-sync тяжёлый и в web/TG не нужен при монтировании.
  void import('../../native/widget-sync')
    .then((m) => {
      const ts = Date.now();
      if ('deltaSec' in cmd) {
        m.applyWidgetQueue([{ type: 'rest_add', deltaSec: cmd.deltaSec, ts }]);
      } else {
        m.applyWidgetQueue([{ type: 'rest_skip', ts }]);
      }
      try {
        window.dispatchEvent(new Event('he-workout-live-update'));
      } catch {
        /* noop */
      }
    })
    .catch(() => {
      /* web/TG — моста нет */
    });
}

/** In-app полоска отдыха: тикает локально (лист), не перерисовывает родителей. */
const InAppRestStrip: React.FC<{ rest: InAppRestInfo }> = ({ rest }) => {
  const [now, setNow] = React.useState(() => Date.now());
  const countUp = !!rest.countUp;
  React.useEffect(() => {
    if (!rest.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [rest.running, rest.endAtMs, rest.countUpStartedAtMs]);
  const remaining = countUp
    ? rest.running
      ? Math.max(0, Math.floor((now - (rest.countUpStartedAtMs || now)) / 1000))
      : Math.max(0, Math.round(rest.elapsedSec ?? rest.pausedSec ?? 0))
    : rest.running
      ? Math.max(0, Math.ceil((rest.endAtMs - now) / 1000))
      : Math.max(0, Math.round(rest.remainingSec ?? rest.pausedSec ?? 0));
  return (
    <div
      data-widget-rest={rest.running ? 'running' : 'paused'}
      data-rest-mode={countUp ? 'stopwatch' : 'timer'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
        marginTop: 8,
        padding: '6px 8px',
        borderRadius: 12,
        background: 'rgba(0,230,138,0.08)',
        border: '1px solid rgba(0,230,138,0.22)',
      }}
    >
      <span style={{ fontSize: 10, fontWeight: 800, color: ACCENT, flex: '1 1 100%' }}>
        ⏱ {countUp ? rest.sourceLabel || 'Секундомер' : rest.sourceLabel || 'Отдых'} · {fmtRestClock(remaining)}
      </span>
      {!countUp && (
        <>
          <button
            type="button"
            data-act="pult-rest-minus"
            onClick={() => sendRestCommand({ deltaSec: -15 })}
            style={{ ...GHOST_BTN, flex: 1, minHeight: 44, padding: '6px 8px', fontSize: 11 }}
            aria-label="Минус 15 секунд отдыха"
          >
            −15
          </button>
          <button
            type="button"
            data-act="pult-rest-plus"
            onClick={() => sendRestCommand({ deltaSec: 15 })}
            style={{ ...GHOST_BTN, flex: 1, minHeight: 44, padding: '6px 8px', fontSize: 11 }}
            aria-label="Плюс 15 секунд отдыха"
          >
            +15
          </button>
        </>
      )}
      <button
        type="button"
        data-act="pult-rest-skip"
        onClick={() => sendRestCommand({ action: 'skip' })}
        style={{ ...BIG_BTN, flex: 1.2, minHeight: 44, padding: '6px 8px', fontSize: 11 }}
      >
        {countUp ? 'Стоп' : 'Пропустить'}
      </button>
    </div>
  );
};

/** Потолок строк виджета: план длиннее в руку не влезет, но 4/6 — это не потолок. */
const MAX_WIDGET_EXERCISES = 40;

/** «День 2 · Верх» → «Верх»: номер дня уже печатает заголовок «День N/M». */
function stripPlanDayPrefix(label: string): string {
  return label.replace(/^День\s*\d+(?:\s*\/\s*\d+)?\s*[·:–—-]?\s*/i, '').trim();
}

interface PlanRuntime {
  days: any[];
  focus: string;
  startDate?: string;
}

function parsePlanRuntime(rawText: string): PlanRuntime | null {
  try {
    const raw = JSON.parse(rawText);
    const allDays = Array.isArray(raw?.days) ? raw.days : [];
    // Паритет с плеером/widget-sync: слот плана — день, у которого есть МАССИВ
    // exercises (пустой массив — тоже слот: пик-неделя/отдых сохраняет индекс).
    // Выкидывать пустые здесь нельзя — сдвинется день относительно виджета.
    const days = allDays.filter((d: any) => Array.isArray(d?.exercises));
    if (!days.length) return null;
    return {
      days,
      focus: String(raw?.focus ?? '').trim(),
      startDate: typeof raw?.startDate === 'string' ? raw.startDate : undefined,
    };
  } catch {
    /* плана нет — план неизвестен */
    return null;
  }
}

function planDayLabel(day: any, dayIndex: number): string {
  const raw = String(day?.label ?? day?.focus ?? '').trim();
  const body = stripPlanDayPrefix(raw) || (/^День\s*\d/i.test(raw) ? '' : raw);
  return body ? `День ${dayIndex + 1} · ${body}` : `День ${dayIndex + 1}`;
}

function widgetExerciseFromPlan(raw: any): WidgetExercise {
  const sets = Array.isArray(raw?.targetSets) ? raw.targetSets : [];
  const first: any = sets[0] ?? {};
  const weightNum = Number(first?.weight);
  const repsNum = Number(first?.reps);
  const rirGiven =
    first?.rir !== null && first?.rir !== undefined && first?.rir !== '' && Number.isFinite(Number(first?.rir));
  return {
    name: String(raw?.name ?? raw?.exerciseName ?? 'Упражнение'),
    done: 0,
    total: sets.length,
    weight: Number.isFinite(weightNum) && weightNum > 0 ? weightNum : undefined,
    reps: Number.isFinite(repsNum) && repsNum > 0 ? Math.round(repsNum) : undefined,
    // RIR — шкала 0…10 (RPE = 10 − RIR); «RIR 15» в плане не должен попасть в виджет.
    rir: rirGiven ? Math.max(0, Math.min(10, Math.round(Number(first.rir)))) : undefined,
  };
}

interface ResolvedWidgetPlan {
  dayIndex: number;
  planDays: number;
  dayLabel: string;
  labels: string[];
  exercises: WidgetExercise[];
}

/**
 * Сегодняшний день плана — ровно тот, который откроет проведение:
 * `pickPlanDayIndex` (якорь `he_pl_runtime.startDate` + график профиля) и явный
 * выбор человека на дату (`planDayWithSelection`). Раньше виджет брал последнюю
 * завершённую тренировку и показывал не тот день (или прошлую неделю).
 *
 * Разбор `he_pl_runtime` кэшируется: каждое записанное подмножество шлёт
 * `he-workout-live-update`, а план на этом пути не меняется. Ключ включает
 * рантайм, выбор дня, дату и версию секции training профиля.
 */
let planCache: { key: string; plan: ResolvedWidgetPlan | null } | null = null;

/** Профиль/журнал поменялись в другом окне — разбор дня плана больше не актуален. */
function invalidateWidgetPlanCache(): void {
  planCache = null;
}

function resolveWidgetPlan(preferredDayIndex?: number | null): ResolvedWidgetPlan | null {
  let runtimeRaw = 'null';
  let selectionRaw = 'null';
  let logSize = 0;
  try {
    runtimeRaw = localStorage.getItem('he_pl_runtime') || 'null';
    selectionRaw = localStorage.getItem('he_plan_day_selected') || 'null';
    // Ротация без якоря (`startDate`) зависит от числа сессий недели: длина
    // журнала — дешёвый признак, что завершённая тренировка сдвинула день.
    logSize = (localStorage.getItem('he_workout_log_v2') || '').length;
  } catch {
    return null;
  }
  let trainingVersion = 0;
  try {
    trainingVersion = getSectionVersion('training');
  } catch {
    trainingVersion = 0;
  }
  const key = `${runtimeRaw}\u0000${selectionRaw}\u0000${todayPlanDate()}\u0000${trainingVersion}\u0000${logSize}\u0000${preferredDayIndex ?? ''}`;
  if (planCache && planCache.key === key) return planCache.plan;

  const runtime = parsePlanRuntime(runtimeRaw);
  let plan: ResolvedWidgetPlan | null = null;
  if (runtime) {
    const planDays = runtime.days.length;
    const today = todayPlanDate();
    let training: any = null;
    try {
      training = (getProfile() as any)?.settings?.training ?? null;
    } catch {
      training = null;
    }
    // Та же формула, что у widget-sync/ExecutionZone: якорь плана + график
    // профиля + завершённые сессии этой недели для legacy-планов без якоря.
    let sessionsThisWeek = 0;
    try {
      sessionsThisWeek = getSessionsInWeek(today).length;
    } catch {
      sessionsThisWeek = 0;
    }
    const fallback = pickPlanDayIndex({
      iso: today,
      training,
      planDays,
      startDate: runtime.startDate,
      planDayOfWeeks: runtime.days.map((day: any) => day?.dayOfWeek),
      sessionsThisWeek,
    });
    // Явный день живой сессии важнее выбора/расчёта: пока тренировка идёт, карточка
    // и пульт обязаны показывать её день (как homescreen-виджет).
    const dayIndex =
      preferredDayIndex != null &&
      Number.isFinite(preferredDayIndex) &&
      preferredDayIndex >= 0 &&
      preferredDayIndex < planDays
        ? Math.trunc(preferredDayIndex)
        : planDayWithSelection(today, planDays, fallback);
    const day = runtime.days[dayIndex] ?? runtime.days[0] ?? null;
    if (day) {
      plan = {
        dayIndex,
        planDays,
        dayLabel: planDayLabel(day, dayIndex),
        labels: runtime.days.map((d, i) => planDayLabel(d, i)),
        exercises: (Array.isArray(day?.exercises) ? day.exercises : []).map(widgetExerciseFromPlan),
      };
    }
  }
  planCache = { key, plan };
  return plan;
}

function planDayMeta(s: WorkoutWidgetState | null | undefined): { dayIndex: number; planDays: number } | null {
  const total = Math.max(0, Math.trunc(Number(s?.planDays) || 0));
  const idx = Math.trunc(Number(s?.planDayIndex));
  if (!(total > 0) || !Number.isFinite(idx) || idx < 0 || idx >= total) return null;
  return { dayIndex: idx, planDays: total };
}

function hasPlan(s: WorkoutWidgetState | null | undefined): boolean {
  return s?.planned === true || planDayMeta(s) !== null;
}

/** «День N/M · label» для заголовков; без плана — исходная подпись. */
function planDayHeading(s: WorkoutWidgetState | null | undefined): string {
  const meta = planDayMeta(s);
  if (!meta) return String(s?.dayLabel ?? '').trim();
  const body = stripPlanDayPrefix(String(s?.dayLabel ?? '').trim());
  return body ? `День ${meta.dayIndex + 1}/${meta.planDays} · ${body}` : `День ${meta.dayIndex + 1}/${meta.planDays}`;
}

function readLastWorkout(): WorkoutWidgetState | null {
  try {
    const liveSession = loadActiveSession();
    const liveDay = liveSession
      ? (() => {
          try {
            return readActivePlanDay(liveSession.sessionId);
          } catch {
            return null;
          }
        })()
      : null;
    const plan = resolveWidgetPlan(liveDay?.dayIndex ?? null);
    if (liveSession) {
      const planByName = new Map((plan?.exercises ?? []).map((e) => [e.name, e]));
      const exs: WidgetExercise[] = (liveSession.exercises ?? []).slice(0, MAX_WIDGET_EXERCISES).map((e) => {
        const name = String(e?.exerciseName ?? 'Упражнение');
        const done = Array.isArray(e?.sets) ? e.sets.length : 0;
        const plannedEx = planByName.get(name);
        const planned = plannedEx?.total ?? 0;
        const last = done > 0 ? e.sets[done - 1] : null;
        const lastWeight = Number(last?.weightKg);
        const lastReps = Number(last?.reps);
        const lastRir = Number(last?.rir);
        const lastWeightClean = lastWeight > 0 ? lastWeight : undefined;
        const lastRepsClean = lastReps > 0 ? lastReps : undefined;
        const lastRirClean =
          last?.rirMissing === true ? undefined : Number.isFinite(lastRir) && lastRir >= 0 ? lastRir : undefined;
        const hasPlannedLeft = done < planned && plannedEx != null;
        const nextWeight =
          hasPlannedLeft && plannedEx?.weight ? plannedEx.weight : (lastWeightClean ?? plannedEx?.weight);
        const nextReps = hasPlannedLeft && plannedEx?.reps ? plannedEx.reps : (lastRepsClean ?? plannedEx?.reps);
        const nextRir = hasPlannedLeft && plannedEx?.rir != null ? plannedEx.rir : lastRirClean;
        return {
          name,
          done,
          total: planned > 0 ? Math.max(done, planned) : done,
          // Фактический вес/повторы последнего подхода важнее плана: иначе пульт
          // «сбрасывал» рабочий вес и в зале читался неверный снаряд.
          weight: lastWeightClean ?? plannedEx?.weight,
          reps: lastRepsClean ?? plannedEx?.reps,
          rir: lastRirClean ?? plannedEx?.rir,
          ...(lastWeightClean != null ? { lastWeight: lastWeightClean } : {}),
          ...(lastRepsClean != null ? { lastReps: lastRepsClean } : {}),
          ...(lastRirClean != null ? { lastRir: lastRirClean } : {}),
          ...(nextWeight != null ? { nextWeight } : {}),
          ...(nextReps != null ? { nextReps } : {}),
          ...(nextRir != null ? { nextRir } : {}),
        };
      });
      // Плановые подходы — только по упражнениям живой сессии: прогресс не должен
      // падать из-за упражнений дня, которые ещё не добавлены в сессию.
      const plannedTotal = exs.reduce((sum, e) => sum + e.total, 0);
      const live = summarizeActiveSession(liveSession, plannedTotal);
      let rest: InAppRestInfo | null = null;
      try {
        const rc = readRestClock(liveSession.sessionId);
        if (rc) {
          const now = Date.now();
          if (rc.timerMode === 'stopwatch') {
            const running = rc.running;
            const paused = !running && rc.timerExIdx >= 0 && (rc.pausedSec > 0 || Number(rc.countUpStartedAt) > 0);
            if (running || paused) {
              const startedRaw = Number(rc.countUpStartedAt);
              const started =
                Number.isFinite(startedRaw) && startedRaw > 0 ? startedRaw : rc.savedAt > 0 ? rc.savedAt : now;
              const elapsedSec = paused
                ? Math.max(0, Math.round(rc.pausedSec))
                : Math.max(0, Math.floor((now - started) / 1000));
              const rawLabel = (rc.sourceLabel || '').trim();
              const staleTimerLabel = /^(План|Пресет|Свой|Упражнение)(\s*·|$)/.test(rawLabel);
              rest = {
                running,
                endAtMs: 0,
                remainingSec: 0,
                totalSec: 0,
                ...(paused ? { pausedSec: elapsedSec } : {}),
                countUp: true,
                ...(running ? { countUpStartedAtMs: started } : {}),
                elapsedSec,
                sourceLabel: rawLabel && !staleTimerLabel ? rawLabel : 'Секундомер',
              };
            }
          } else {
            const running = rc.running && rc.endAt > now;
            const paused = !running && rc.pausedSec > 0;
            if (running || paused || rc.totalSec > 0) {
              rest = {
                running,
                endAtMs: running ? rc.endAt : 0,
                remainingSec: running
                  ? Math.max(0, Math.ceil((rc.endAt - now) / 1000))
                  : Math.max(0, Math.round(rc.pausedSec)),
                totalSec: rc.totalSec || rc.pausedSec,
                ...(paused ? { pausedSec: rc.pausedSec } : {}),
                sourceLabel: rc.sourceLabel || 'План',
              };
            }
          }
        }
      } catch {
        rest = null;
      }
      return {
        dayLabel: plan?.dayLabel || live?.focus || String(liveSession.focus ?? 'Тренировка'),
        exercises: exs,
        startedAt: liveSession.savedAt,
        live: live ?? undefined,
        planDayIndex: plan ? plan.dayIndex : undefined,
        planDays: plan ? plan.planDays : 0,
        planDayLabels: plan?.labels,
        planned: !!plan,
        ...(rest ? { rest } : {}),
      };
    }
    if (plan) {
      return {
        dayLabel: plan.dayLabel,
        exercises: plan.exercises.slice(0, MAX_WIDGET_EXERCISES),
        planDayIndex: plan.dayIndex,
        planDays: plan.planDays,
        planDayLabels: plan.labels,
        planned: true,
      };
    }
    // История нужна только для честной подсказки пустого состояния и читается
    // один раз: на каждом записанном сете (живая сессия) журнал не трогаем.
    let lastCompleted: WorkoutWidgetState['lastCompleted'];
    try {
      const last = loadSessions()[0];
      if (last) lastCompleted = { date: String(last.date ?? ''), focus: String(last.focus ?? 'Тренировка') };
    } catch {
      lastCompleted = undefined;
    }
    return {
      dayLabel: 'Сессия не начата',
      exercises: [],
      planDayIndex: -1,
      planDays: 0,
      planned: false,
      lastCompleted,
    };
  } catch {
    return null;
  }
}

/* ── A1: «Пульт зала» — липкая мини-полоса ─────────────────────────────── */
export const WorkoutMiniPult: React.FC<{
  state?: WorkoutWidgetState | null;
  onOpen?: () => void;
  onNextSet?: () => void;
}> = ({ state, onOpen, onNextSet }) => {
  const auto = useWorkoutLive();
  const s = state ?? auto;
  const live = s?.live;
  const exs = s?.exercises ?? [];
  const heading = planDayHeading(s);
  // «Готов к тренировке» — только когда стартовать действительно нечего:
  // пустой state без плана не должен печатать «0/0» как прогресс.
  const idle = !live && exs.length === 0 && !hasPlan(s);
  const done = live ? live.setsDone : exs.reduce((a, e) => a + e.done, 0);
  const total = live ? Math.max(live.setsDone, live.setsPlanned) : exs.reduce((a, e) => a + e.total, 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const progressText = total > 0 ? `${done}/${total}` : `${done} подх.`;
  const nextEx = exs.find((e) => e.done < e.total) || exs[0];
  const nextHint =
    live && nextEx && (nextEx.nextWeight != null || nextEx.nextReps != null)
      ? `далее: ${nextEx.name} ${nextEx.nextWeight ?? '—'}×${nextEx.nextReps ?? '—'}`
      : '';
  return (
    <>
      <div
        data-widget="workout-pult"
        role="status"
        aria-label={`Пульт тренировки, выполнено ${ruCount(pct, RU_PERCENTS)}`}
        style={{
          ...CARD,
          position: 'static',
          top: 0,
          zIndex: 20,
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          borderColor: live ? 'rgba(0,230,138,0.28)' : undefined,
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'rgba(0,230,138,0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
          }}
          aria-hidden
        >
          🏋️
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              color: WHITE,
              fontSize: 13,
              fontWeight: 800,
              ...TABULAR,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {idle
              ? 'Готов к тренировке'
              : live
                ? `● Идёт · ${heading || live.focus} · ${progressText}`
                : `${heading || s?.dayLabel || 'Тренировка'} · ${progressText}`}
          </div>
          <div
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.10)', marginTop: 6 }}
          >
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: ACCENT }} />
          </div>
          {live && (
            <div style={{ color: WHITE, fontSize: 10, marginTop: 4, ...TABULAR }}>
              {live.volumeKg.toLocaleString()} кг{live.currentExercise ? ` · ${live.currentExercise}` : ''}
              {nextHint ? ` · ${nextHint}` : ''}
            </div>
          )}
          {idle && (
            <div style={{ color: WHITE, fontSize: 10, marginTop: 4 }}>
              Сессия не начата
              {s?.lastCompleted?.focus ? ` · последняя: ${s.lastCompleted.focus}` : ''}
            </div>
          )}
        </div>
        {/* Без живой сессии «+ Сет» писать некуда — тогда это старт.
          Старт всегда рабочий: событие he-workout-open ловит ExecutionZone,
          поэтому кнопка не мёртвая даже без пропсов. */}
        {live ? (
          <button
            type="button"
            data-act="pult-next"
            onClick={() => {
              if (!requestQuickSet()) requestOpenSession();
              onNextSet?.();
            }}
            style={{ ...BIG_BTN, minWidth: 96 }}
            aria-label="Записать следующий сет"
          >
            + Сет
          </button>
        ) : (
          <button
            type="button"
            data-act="pult-start"
            onClick={() => {
              requestOpenSession();
              onOpen?.();
            }}
            style={{ ...BIG_BTN, minWidth: 108 }}
            aria-label="Начать проведение тренировки"
          >
            ▶ Начать
          </button>
        )}
        {onOpen && live && (
          <button
            type="button"
            data-act="pult-open"
            onClick={onOpen}
            style={{ ...GHOST_BTN, minWidth: 64, padding: '12px 10px' }}
            aria-label="Открыть проведение"
          >
            ↗
          </button>
        )}
      </div>
      {live && s?.rest && <InAppRestStrip rest={s.rest} />}
    </>
  );
};

/* ── A2: «Карточка дня» — спокойная карточка на Главную/Дневник ────────── */
export const WorkoutDayCard: React.FC<{
  state?: WorkoutWidgetState | null;
  onOpen?: () => void;
  onSkip?: () => void;
}> = ({ state, onOpen, onSkip }) => {
  const auto = useWorkoutLive();
  const s = state ?? auto;
  const live = s?.live;
  const exs = (s?.exercises ?? []).slice(0, MAX_WIDGET_EXERCISES);
  const heading = planDayHeading(s);
  const plan = planDayMeta(s);
  const idle = !live && exs.length === 0 && !hasPlan(s);
  const emptyText = hasPlan(s)
    ? 'В плане дня нет упражнений'
    : live
      ? 'В сессии пока нет упражнений'
      : 'Сессия не начата';
  return (
    <section
      data-widget="workout-daycard"
      data-plan-day={plan ? plan.dayIndex : -1}
      data-plan-days={plan ? plan.planDays : 0}
      aria-label="Тренировка дня"
      style={CARD}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            color: WHITE,
            fontSize: 14,
            fontWeight: 800,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {live ? `● Идёт · ${heading || live.focus}` : `🏋️ ${heading || 'Сессия не начата'}`}
        </div>
        <div style={{ color: WHITE, fontSize: 12, ...TABULAR, flexShrink: 0 }}>
          {live ? `${live.setsDone} подх. · ${live.progressPct}%` : exs.length > 0 ? `${exs.length} упр.` : ''}
        </div>
      </div>
      {plan && plan.planDays > 1 && !live && (
        <div
          data-day-strip
          role="group"
          aria-label="Выбрать день плана"
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 10,
            overflowX: 'auto',
            paddingBottom: 2,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {Array.from({ length: plan.planDays }, (_, i) => {
            const active = i === plan.dayIndex;
            return (
              <button
                key={i}
                type="button"
                data-act="day-pick"
                data-day={i}
                aria-pressed={active}
                aria-label={s?.planDayLabels?.[i] ?? `День ${i + 1}`}
                title={s?.planDayLabels?.[i] ?? `День ${i + 1}`}
                onClick={() => {
                  // Выбор «одноразовый на день» и общий с плеером/дневником:
                  // событие PLAN_DAY_SELECTED_EVENT перечитывает виджет.
                  writePlanDaySelection(todayPlanDate(), i);
                  // Homescreen-виджеты не слушают localStorage — им нужен push,
                  // иначе на рабочем столе останется прежний день.
                  void import('../../native/widget-sync')
                    .then((m) => {
                      void m.pushWorkoutWidget();
                      void m.pushTrainingWidget();
                    })
                    .catch(() => {
                      /* web/TG — виджетов нет */
                    });
                }}
                style={{
                  flex: '0 0 auto',
                  minWidth: 68,
                  minHeight: 44,
                  borderRadius: 12,
                  border: active ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.12)',
                  background: active ? 'rgba(0,230,138,0.14)' : 'transparent',
                  color: WHITE,
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                День {i + 1}
              </button>
            );
          })}
        </div>
      )}
      {exs.length > 0 ? (
        <div
          data-widget-scroll
          style={{
            maxHeight: 300,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            marginTop: 8,
          }}
        >
          {exs.map((e, i) => (
            <div
              key={`${e.name}-${i}`}
              data-ex={e.name}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 0',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                minHeight: 44,
                alignItems: 'center',
              }}
            >
              <span style={{ color: WHITE, fontSize: 13, minWidth: 0 }}>{e.name}</span>
              <span style={{ color: WHITE, fontSize: 12, ...TABULAR, flexShrink: 0, textAlign: 'right' }}>
                {live
                  ? `${e.done} подх.${e.weight ? ` · ${e.weight} кг` : ''}`
                  : `${e.total > 0 ? `${e.done}/${e.total}` : 'по самочувствию'}${
                      e.weight ? ` · ${e.weight} кг` : ''
                    }${e.rir !== undefined ? ` · RIR ${e.rir}` : ''}`}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div
          data-daycard-empty
          style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, padding: '10px 0', minHeight: 44 }}
        >
          {emptyText}
          {idle && s?.lastCompleted?.focus ? ` · последняя: ${s.lastCompleted.focus}` : ''}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button
          type="button"
          data-act="day-start"
          onClick={() => {
            requestOpenSession();
            onOpen?.();
          }}
          style={{ ...BIG_BTN, flex: 2 }}
          aria-label={live ? 'Продолжить проведение тренировки' : 'Начать проведение тренировки'}
        >
          {live ? '▶ Продолжить' : '▶ Начать'}
        </button>
        {/* «Пропуск» без обработчика — мёртвая кнопка: рисуем, только если есть что пропускать. */}
        {onSkip && (
          <button
            type="button"
            data-act="day-skip"
            onClick={onSkip}
            style={{ ...GHOST_BTN, flex: 1 }}
            aria-label="Пропустить тренировку"
          >
            Пропуск
          </button>
        )}
      </div>
    </section>
  );
};

/* ── A3: «BIG-режим» — огромные кнопки для зала одной рукой ────────────── */
export const WorkoutBigMode: React.FC<{
  state?: WorkoutWidgetState | null;
  onDoneSet?: (exIdx: number) => void;
  onFinish?: () => void;
}> = ({ state, onDoneSet, onFinish }) => {
  const auto = useWorkoutLive();
  const s = state ?? auto;
  const live = s?.live;
  const heading = planDayHeading(s);
  const [idx, setIdx] = useState(0);
  const exs = useMemo(() => s?.exercises ?? [], [s]);
  // День сменился (другая тренировка, короче список) — индекс упирался в конец,
  // и крупная карточка писала «Нет упражнений», хотя упражнения есть.
  const safeIdx = exs.length === 0 ? 0 : Math.min(idx, exs.length - 1);
  useEffect(() => {
    if (safeIdx !== idx) setIdx(safeIdx);
  }, [safeIdx, idx]);
  const cur = exs[safeIdx];
  return (
    <section data-widget="workout-big" aria-label="Крупный режим зала" style={{ ...CARD, textAlign: 'center' }}>
      <div style={{ color: WHITE, fontSize: 12 }}>{heading || (live ? live.focus : 'Сессия не начата')}</div>
      <div style={{ color: WHITE, fontSize: 12 }}>
        Упражнение {exs.length ? safeIdx + 1 : 0} из {exs.length}
      </div>
      <div style={{ color: WHITE, fontSize: 20, fontWeight: 800, margin: '6px 0' }}>
        {cur?.name ?? (live ? 'Нет упражнений' : 'Сессия не начата')}
      </div>
      <div style={{ color: WHITE, fontSize: 28, fontWeight: 800, ...TABULAR }}>
        {cur ? (live ? cur.done : `${cur.done}/${cur.total}`) : '—'}
      </div>
      {live && cur && <div style={{ color: WHITE, fontSize: 11, marginTop: -2 }}>подходов сделано</div>}
      {cur && (cur.nextWeight != null || cur.nextReps != null || cur.lastWeight != null) && (
        <div data-widget="big-target" style={{ color: WHITE, fontSize: 11, marginTop: 4, ...TABULAR, lineHeight: 1.4 }}>
          {cur.nextWeight != null || cur.nextReps != null
            ? `Цель: ${cur.nextWeight ?? '—'}×${cur.nextReps ?? '—'}${cur.nextRir != null ? ` · RIR ${cur.nextRir}` : ''}`
            : ''}
          {cur.lastWeight != null && cur.lastReps != null
            ? ` · прошлый: ${cur.lastWeight}×${cur.lastReps}${cur.lastRir != null ? ` @ RIR ${cur.lastRir}` : ''}`
            : ''}
        </div>
      )}
      {live && (
        <div style={{ color: WHITE, fontSize: 12, marginTop: 2, ...TABULAR }}>
          {live.setsDone} подх. · {live.volumeKg.toLocaleString()} кг · {live.progressPct}%
        </div>
      )}
      {live && s?.rest && <InAppRestStrip rest={s.rest} />}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
        <button
          type="button"
          data-act="big-prev"
          disabled={safeIdx === 0}
          onClick={() => setIdx(() => Math.max(0, safeIdx - 1))}
          style={{ ...GHOST_BTN, minHeight: 56 }}
          aria-label="Предыдущее упражнение"
        >
          ‹ Назад
        </button>
        <button
          type="button"
          data-act="big-next"
          disabled={safeIdx >= exs.length - 1}
          onClick={() => setIdx(() => Math.min(exs.length - 1, safeIdx + 1))}
          style={{ ...GHOST_BTN, minHeight: 56 }}
          aria-label="Следующее упражнение"
        >
          Далее ›
        </button>
      </div>
      {/* «ГОТОВО» без живой сессии и без обработчика ничего не записывает:
          в этом состоянии главное действие — начать проведение. */}
      {live || onDoneSet ? (
        <button
          type="button"
          data-act="big-done"
          onClick={() => {
            if (!requestQuickSet()) requestOpenSession();
            if (cur) onDoneSet?.(safeIdx);
          }}
          style={{ ...BIG_BTN, width: '100%', minHeight: 64, fontSize: 18, marginTop: 8 }}
          aria-label="Готово, записать сет"
        >
          ✅ ГОТОВО
        </button>
      ) : (
        <button
          type="button"
          data-act="big-start"
          onClick={requestOpenSession}
          style={{ ...BIG_BTN, width: '100%', minHeight: 64, fontSize: 18, marginTop: 8 }}
          aria-label="Начать проведение тренировки"
        >
          ▶ Начать
        </button>
      )}
      {/* Без onFinish «Завершить» молчала бы — тогда ведём в плеер, где есть завершение. */}
      {onFinish ? (
        <button
          type="button"
          data-act="big-finish"
          onClick={onFinish}
          style={{ ...GHOST_BTN, width: '100%', marginTop: 8 }}
          aria-label="Завершить тренировку"
        >
          Завершить
        </button>
      ) : (
        <button
          type="button"
          data-act="big-open"
          onClick={requestOpenSession}
          style={{ ...GHOST_BTN, width: '100%', marginTop: 8 }}
          aria-label="Открыть проведение тренировки"
        >
          Открыть проведение →
        </button>
      )}
    </section>
  );
};

/* ── Панель-переключатель всех трёх (для предпросмотра в АПК) ──────────── */
export const WorkoutWidgetsPanel: React.FC<{
  state?: WorkoutWidgetState | null;
  /** Проброс действий: панель не должна показывать кнопки без обработчиков. */
  onOpen?: () => void;
  onNextSet?: () => void;
  onDoneSet?: (exIdx: number) => void;
  onFinish?: () => void;
  onSkip?: () => void;
}> = ({ state, onOpen, onNextSet, onDoneSet, onFinish, onSkip }) => {
  const [tab, setTab] = useState<'pult' | 'day' | 'big'>('pult');
  return (
    <section data-widget="workout-panel" aria-label="Виджеты проведения" style={CARD}>
      <div role="tablist" aria-label="Вариант виджета" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        {(
          [
            ['pult', 'Пульт'],
            ['day', 'День'],
            ['big', 'BIG'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            data-tab={k}
            onClick={() => setTab(k)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              border: tab === k ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.12)',
              background: tab === k ? 'rgba(0,230,138,0.12)' : 'transparent',
              color: WHITE,
              fontWeight: 800,
              fontSize: 13,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'pult' && <WorkoutMiniPult state={state} onOpen={onOpen} onNextSet={onNextSet} />}
      {tab === 'day' && <WorkoutDayCard state={state} onOpen={onOpen} onSkip={onSkip} />}
      {tab === 'big' && <WorkoutBigMode state={state} onDoneSet={onDoneSet} onFinish={onFinish} />}
    </section>
  );
};
