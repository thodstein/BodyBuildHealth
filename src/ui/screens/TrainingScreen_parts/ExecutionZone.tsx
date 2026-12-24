/** ExecutionZone.tsx — зона «Тренировка» (выполнение): live-сессия, таймеры, миксы.
 * Содержимое зоны — ровно эти 3 вкладки; нигде больше они не рендерятся.
 *
 * Верх зоны — хаб проведения: блоки «сейчас / пропущено / далее», переключатель
 * масштаба (месяц · неделя · день) и карта факта по датам. Сам день — подробный
 * вид: лента дней, список упражнений выбранного дня и старт. Тяжёлые расчёты
 * (`training-heat.engine`) живут в useMemo, лента и блоки — отдельные
 * React.memo-компоненты, поэтому таймеры и раскрытые панели их не перерисовывают.
 */
import React from 'react';
import { InfoErrorBoundary } from '../../components/InfoErrorBoundary';
import { StrengthDiary } from '../../../engines/strength-diary.engine';
import type { TrainingOutput } from '../../../core/types';
import type { MacrocyclePlan, Microcycle } from '../../../engines/training-periodization.engine';
import { SessionPlayer, type PlayerDay } from '../SRCBBScreen_parts/SessionPlayer';
import { TimersTab } from './TimersTab';
import { SessionWidgetsDock } from './SessionWidgetsDock';
import {
  getCachedProgressForExercise,
  getSessionsInWeek,
  loadActiveSession,
  loadSessions,
  summarizeActiveSession,
  type ActiveSessionSummary,
} from '../../../engines/workout-logger.engine';
import { isBodyweightExercise as isBWExercise } from '../../../engines/movement-pattern';
import { generateWarmup, upsertWarmupLog, type WarmupBlock, type WarmupMode } from '../../../engines/warmup.engine';
import { groupsFromExercises } from '../../../engines/warmup-day.engine';
import { NativeIcon } from '../../native/NativeIcons';
import { useNativeWakeLock } from '../../native/useWakeLock';
import type { TrainingTab } from './shared';
import { todayTrainingDayIndex } from './diary-shared';
import { resolveRuntimeDayIndex } from './runtime-day';
import { pickPlanDayIndex } from '../../../engines/training-day.engine';
import { getProfile } from '../../../core/profile-manager';
import {
  PLAN_DAY_SELECTED_EVENT,
  planDayWithSelection,
  selectedPlanDayFor,
  todayPlanDate,
  writePlanDaySelection,
} from '../../../core/plan-day-selection';
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../../core/local-date';
import { readActivePlanDay } from '../../../core/active-plan-day';
import { readPlanRuntimeSource } from '../../../engines/user-program/plan-auto-advance';
import { onPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { onAnyProfileChangeCrossTab } from '../../../core/profile-events';
import { ruCount, RU_APPROACHES, RU_SESSIONS, RU_SETS, RU_TRAININGS, RU_WEEKS } from '../../../engines/ru-plural';
import { BbClosedLoopBanner } from './BbClosedLoopBanner';
import { BbExecutionProBar } from './BbExecutionProBar';
import { PlExecutionProBar } from './PlExecutionProBar';
import { ArmExecutionBar } from './arm-execution-bar';
import { PLMeetDayModal } from '../SRCBBScreen_parts/PLMeetDayModal';
import { applyToPlanner } from './planner-bridge';
import {
  actualByDateFromWorkouts,
  buildMonthHeat,
  buildPlanSessions,
  buildWeekHeat,
  classifyPlanSessions,
  planSessionsForRange,
  PLAN_WINDOW_BACK_DAYS,
  planExerciseRows,
  planRowsTotals,
  parseReps,
  type HeatCell,
  type HeatMetric,
  type PlanExerciseRow,
  type PlanSessionInfo,
} from '../../../engines/training-heat.engine';
import { CALENDAR_MARKS_EVENT } from '../../../core/calendar-marks';
import { saveCsvApk } from '../../../core/apk-share';
import { toastStore } from '../../../core/toast';
import {
  buildLastInfoFromSessions,
  daySummary,
  estimateMinutes,
  humanDate,
  microDayForHeat,
  monthTitle,
  readExecScale,
  readManualDoneDates,
  shiftMonth,
  writeExecScale,
  type ExecScale,
} from './exec-hub/exec-data';
import { ExecScaleSwitch } from './exec-hub/ExecScaleSwitch';
import { ExecOtherPlanCard } from './exec-hub/ExecOtherPlanCard';
import { readCardioPlanSummary, readCombatPlanSummary } from './exec-hub/other-plans';
import { ExecMicroDayChips, ExecPlanDayChips } from './exec-hub/ExecDayChips';
import { ExecDayPlan } from './exec-hub/ExecDayPlan';
import { ExecSessionBlocks } from './exec-hub/ExecSessionBlocks';
import { ExecMonthHeat, ExecWeekHeat } from './exec-hub/ExecHeatCards';
import { ExecWarmupBody } from './exec-hub/ExecWarmupBody';

/** День микроцикла (plan-форма) → PlayerDay для проф-плеера SessionPlayer.
 *  Один источник логирования: тёплый код ExecutionZone больше не ведёт свой
 *  «ручной» учёт сетов (были UTC-дата, RPE=7 и 1RM от последнего подхода). */
export const playerDayFromMicro = (day: any): PlayerDay => {
  const exercises = ((day?.exercises || []) as any[]).map((ex: any, i: number) => {
    // Честные значения: план 0 не превращаем в выдуманные 3/10/90 — упражнение без
    // планового веса/повторов открывается с нулями, игрок тут же видит, что данных нет.
    const sets = Math.min(40, Math.max(0, Math.round(Number(ex?.sets)) || 0));
    const weight = Math.max(0, Number(ex?.weight) || 0);
    // Микроцикл пишет повторы строкой-диапазоном («8-12»): `Number('8-12') || 0`
    // открывало плеер с нулём повторов, хотя карточка дня показывает «8-12».
    const reps = parseReps(ex?.reps);
    const rir = ex?.rir == null ? 2 : Math.max(0, Math.min(6, Math.round(Number(ex.rir))));
    // Вес 0 сам по себе не делает упражнение «своим весом»: план, не знающий веса штанги,
    // не должен превращать жим в BW-подход с тоннажем 0.
    const bodyweight = isBWExercise(ex) && weight <= 0;
    const targetSets = Array.from({ length: sets }, () => ({ weight: bodyweight ? 0 : weight, reps, rir }));
    return {
      name: ex?.name || `Упражнение ${i + 1}`,
      muscleGroup: String(ex?.muscleGroup || ex?.group || 'other'),
      targetSets,
      isBodyweight: isBWExercise(ex),
      // План микроцикла называет поле `restSeconds`, план-плеер — `restSec`:
      // без второго имени отдых молча падал на дефолтные 90 с.
      restSec:
        Number(ex?.restSec ?? ex?.restSeconds) > 0
          ? Math.max(20, Math.round(Number(ex?.restSec ?? ex?.restSeconds)))
          : undefined,
      // Разминка-активатор: не рабочий подход, плеер не должен её логировать.
      ...(ex?.warmupActivator === true ? { warmupActivator: true } : {}),
      ...(typeof ex?.notes === 'string' && ex.notes ? { notes: String(ex.notes).slice(0, 200) } : {}),
      // D-3: суперсет-пара из плана, если данные дошли до микроцикла.
      ...(ex?.supersetGroup != null
        ? { supersetGroup: Number(ex.supersetGroup), supersetSlot: (Number(ex.supersetSlot) === 1 ? 1 : 0) as 0 | 1 }
        : {}),
    };
  });
  // G5/G14: день микроцикла может нести разминку/заметку — не теряем их по дороге.
  // Нет данных — полей нет (плеер ничего не досочиняет).
  const warmup = typeof day?.warmup === 'string' ? day.warmup.trim() : '';
  const note = typeof day?.note === 'string' ? day.note.trim() : '';
  return {
    label: String(day?.day || day?.label || 'День'),
    exercises,
    ...(warmup ? { warmup } : {}),
    ...(note ? { note } : {}),
  };
};

type PlRuntime = { days: PlayerDay[]; focus: string; week: number; track: string; startDate?: string };

/** G1: куда вернуть после боевой сессии — id программы/A/B-варианта и день. */
interface CombatReturnTarget {
  planId: string;
  week: number;
  dayIndex: number;
  dayLabel: string;
}

/** Пустой объект прогрева со стабильной identity — без расчёта и без лишних рендеров. */
interface WarmupEntry {
  dayExercises: any[];
  groups: string[];
  blocks: WarmupBlock[];
  total: number;
  mins: number;
}
const EMPTY_WARMUP: WarmupEntry = { dayExercises: [], groups: [], blocks: [], total: 0, mins: 0 };

const cardBase: React.CSSProperties = { padding: '12px' };

const planHeader: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  padding: '8px 0 2px',
  userSelect: 'none',
};

const planHeaderText: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.35,
};

const playerHeader: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  marginBottom: 8,
};

interface Props {
  tab: TrainingTab;
  goal: string;
  level: string;
  recovery: number;
  trainingOutput: TrainingOutput | null;
  macrocycle: MacrocyclePlan | null;
  selectedWeek: number;
  currentMicrocycle: Microcycle | null;
  runtimeDay: number;
  setRuntimeDay: React.Dispatch<React.SetStateAction<number>>;
  runtimeExIdx: number;
  setRuntimeExIdx: React.Dispatch<React.SetStateAction<number>>;
  runtimeStarted: boolean;
  setRuntimeStarted: React.Dispatch<React.SetStateAction<boolean>>;
  plRuntime: PlRuntime | null;
  plRunOpen: boolean;
  setPlRunOpen: React.Dispatch<React.SetStateAction<boolean>>;
  diary: StrengthDiary;
  onRefresh: () => void;
  onGoToTimers?: (settings?: { work: number; rest: number; rounds: number }) => void;
  /** Открыть конструктор «чужого» плана (единоборства) из карточки хаба. */
  onOpenPlanner?: () => void;
  /** Открыть кардио-цикл из карточки хаба. */
  onOpenCardio?: () => void;
}

/**
 * Зона выполнения мемоизирована: `TrainingScreen` перерисовывается на каждое
 * событие дневника, и без мемо пересобирался весь хаб и карточка плеера.
 * Все пропсы приходят стабильными (`loadDiaryStats`/`goToTimers` — `useCallback`,
 * `diary` — `useMemo`, план/микроцикл — состояние), поэтому мемо не мешает
 * обновлению при реальной смене дня/плана.
 */
const ExecutionZoneInner: React.FC<Props> = (p) => {
  const {
    tab,
    goal,
    level,
    recovery,
    trainingOutput,
    macrocycle,
    selectedWeek,
    currentMicrocycle,
    runtimeDay,
    setRuntimeDay,
    runtimeExIdx,
    setRuntimeExIdx,
    runtimeStarted,
    setRuntimeStarted,
    plRuntime: _plRuntime,
    plRunOpen,
    setPlRunOpen,
    diary,
    onRefresh: loadDiaryStats,
    onGoToTimers,
    onOpenPlanner,
    onOpenCardio,
  } = p;
  const plRuntime =
    _plRuntime && !Array.isArray(_plRuntime) && Array.isArray((_plRuntime as any).days) ? _plRuntime : null;
  /**
   * Слоты плана — ровно как у виджета (`resolveWorkoutPlan`): элемент остаётся
   * слотом, если у него есть МАССИВ упражнений. Пустой слот (пик-неделя/отдых)
   * сохраняет индекс: выкинуть его здесь — значит сдвинуть день относительно
   * виджета и календаря. Раньше в приложении был сырой `plRuntime.days`.
   */
  const planDays = React.useMemo<PlayerDay[]>(
    () => ((plRuntime?.days || []) as any[]).filter((d: any) => Array.isArray(d?.exercises)) as PlayerDay[],
    [plRuntime],
  );
  const todayIso = localIsoDate();
  /**
   * Число сессий недели — один парс журнала на монтирование/сохранение, а не на
   * каждый записанный подход. Раньше `planDayFallback` пересчитывался по
   * `he-workout-live-update`, то есть полный JSON-парс всего журнала случался
   * после каждого подхода — это и было главной причиной лага.
   */
  const [meetDayOpen, setMeetDayOpen] = React.useState(false);
  const [weekCount, setWeekCount] = React.useState(() => {
    try {
      return getSessionsInWeek(localIsoDate()).length;
    } catch {
      return 0;
    }
  });
  /**
   * График тренировок профиля меняется в другой вкладке (Профиль → тренировки),
   * а `he_pl_runtime` при этом не перезаписывается: без подписки даты дней
   * плана оставались по старому графику до перезагрузки (календарь это уже
   * лечит через `onAnyProfileChangeCrossTab`).
   */
  const [profileRev, setProfileRev] = React.useState(0);
  React.useEffect(() => onAnyProfileChangeCrossTab(() => setProfileRev((value) => value + 1)), []);
  const trainingSettings = React.useMemo(() => {
    try {
      return (getProfile() as any)?.settings?.training ?? null;
    } catch {
      return null;
    }
  }, [plRuntime, profileRev]);
  /**
   * День плана на сегодня — по единому правилу движка: якорь `startDate` из
   * `he_pl_runtime` плюс график тренировок профиля и число сессий недели (как в
   * `resolveWorkoutPlan`). Раньше плеер всегда открывался на первом дне, хотя
   * виджет уже показывал «сегодняшний»: на длинном BB-цикле это был чужой день.
   */
  const planDayFallback = React.useMemo(() => {
    if (!plRuntime || planDays.length === 0) return 0;
    return pickPlanDayIndex({
      iso: todayIso,
      training: trainingSettings,
      planDays: planDays.length,
      startDate: plRuntime.startDate,
      // Расписание программы (день недели каждого дня) — то же правило, что
      // у календаря и виджета: дата → день недели → индекс дня плана.
      planDayOfWeeks: planDays.map((day: any) => day?.dayOfWeek),
      // Та же ротация без якоря, что у виджета: иначе после завершённой сессии
      // приложение оставалось на дне N, а виджет прыгал на N+1.
      sessionsThisWeek: weekCount,
    });
  }, [plRuntime, planDays, trainingSettings, todayIso, weekCount]);
  /**
   * Выбранный день плана. Живёт отдельным состоянием, а не вычисляется на каждом
   * рендере: ручной выбор в карточке должен доехать до уже смонтированного
   * SessionPlayer (он переключает день в фазе ready, когда меняется проп).
   * Источник записи один — `plan-day-selection`; здесь только чтение и реакция
   * на событие, которое шлют и плеер, и виджеты.
   */
  const [planDay, setPlanDay] = React.useState<number>(() =>
    planDayWithSelection(todayPlanDate(), planDays.length, planDayFallback),
  );
  const planDayRef = React.useRef(planDay);
  React.useEffect(() => {
    planDayRef.current = planDay;
  }, [planDay]);
  /**
   * G1: после боевой сессии — вернуть человека в тот же план/вариант. Точку
   * возврата запоминаем в onSaved: SessionPlayer снимает `he_active_plan_day_v1`
   * сразу после него, позже день уже не восстановить. Только track==='combat':
   * у ПЛ/ББ отдельного «плана» для возврата нет.
   */
  const [combatReturn, setCombatReturn] = React.useState<CombatReturnTarget | null>(null);
  const captureCombatReturn = React.useCallback(() => {
    if (plRuntime?.track !== 'combat') return;
    try {
      const source = readPlanRuntimeSource();
      const planId = source?.programId || '';
      if (!planId) return;
      const active = loadActiveSession();
      const dayIndex = readActivePlanDay(active?.sessionId)?.dayIndex ?? planDayRef.current;
      const dayLabel = planDays[dayIndex]?.label || `День ${dayIndex + 1}`;
      setCombatReturn({ planId, week: source?.week ?? plRuntime?.week ?? 0, dayIndex, dayLabel });
    } catch {
      /* баннер не критичен: тренировка уже записана */
    }
  }, [plRuntime, planDays]);
  const handlePlanSaved = React.useCallback(() => {
    captureCombatReturn();
    loadDiaryStats();
  }, [captureCombatReturn, loadDiaryStats]);
  // Новая сессия или смена трека — прежний возврат больше не актуален.
  React.useEffect(() => {
    if (plRunOpen) setCombatReturn(null);
  }, [plRunOpen]);
  React.useEffect(() => {
    setCombatReturn(null);
  }, [plRuntime?.track]);
  /** G1: «← В план» — трек combat + одноразовый мост к конструктору. */
  const returnToCombatPlan = React.useCallback(() => {
    const target = combatReturn;
    if (!target) return;
    try {
      localStorage.setItem('he_training_planning_track', 'combat');
    } catch {
      /* приватный режим — трек всё равно откроем событием */
    }
    applyToPlanner({
      kind: 'combat_plan',
      label: '↩ Вернуться к плану единоборств',
      data: { planId: target.planId },
    });
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'combat' }));
    } catch {
      /* среда без window — событие некому слушать */
    }
    setCombatReturn(null);
  }, [combatReturn]);
  React.useEffect(() => {
    const sync = () => {
      const selected = selectedPlanDayFor(todayPlanDate(), planDays.length);
      setPlanDay(selected ?? planDayFallback);
    };
    // План пришёл/сменился — подтягиваем выбор на сегодня без перезапуска экрана.
    sync();
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(PLAN_DAY_SELECTED_EVENT, sync);
    return () => window.removeEventListener(PLAN_DAY_SELECTED_EVENT, sync);
  }, [planDays.length, planDayFallback]);
  const initialPlanDay = planDay;
  /**
   * Пуш виджетов — не на каждый тап: `pushWorkoutWidget`/`pushTrainingWidget`
   * внутри парсят `he_pl_runtime`, профиль и весь журнал (3–5 полных JSON-парсов
   * на один тап). Один debounce ~400 мс на серию выборов, таймер чистится на unmount.
   */
  const widgetPushTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (widgetPushTimer.current !== null) clearTimeout(widgetPushTimer.current);
    },
    [],
  );
  const scheduleWidgetPush = React.useCallback(() => {
    if (widgetPushTimer.current !== null) clearTimeout(widgetPushTimer.current);
    widgetPushTimer.current = setTimeout(() => {
      widgetPushTimer.current = null;
      void import('../../native/widget-sync')
        .then((m) => Promise.allSettled([m.pushWorkoutWidget(), m.pushTrainingWidget()]))
        .catch(() => {
          /* web/TG — виджетов нет */
        });
    }, 400);
  }, []);
  /** Ручной выбор дня: единственная запись — общий ключ выбора на дату. */
  const choosePlanDay = React.useCallback(
    (dayIndex: number) => {
      // Тап по уже активному чипу не должен ни перезаписывать ключ, ни будить виджеты.
      if (planDayRef.current === dayIndex) return;
      const written = writePlanDaySelection(todayPlanDate(), dayIndex);
      const next = written ?? dayIndex;
      planDayRef.current = next;
      setPlanDay(next);
      scheduleWidgetPush();
    },
    [scheduleWidgetPush],
  );
  const planDayLabel = planDays[planDay]?.label || `День ${planDay + 1}`;
  // ── Факт: журнал тренировок и живая сессия ────────────────────────────
  const [liveRev, setLiveRev] = React.useState(0);
  const [factRev, setFactRev] = React.useState(0);
  const [diaryWorkouts, setDiaryWorkouts] = React.useState<unknown[]>([]);
  /**
   * Живая сессия — сводка по счётчику версий, а не в рендере кнопки: раньше
   * `loadActiveSession` + `summarizeActiveSession` вызывались на каждый рендер,
   * включая тики таймера. `liveSessionActive` больше не отдельное состояние:
   * пока сессия «идёт», сводка не null (тот же контракт `summarizeActiveSession`).
   */
  const liveSummary = React.useMemo<ActiveSessionSummary | null>(() => {
    try {
      return summarizeActiveSession(loadActiveSession());
    } catch {
      return null;
    }
  }, [liveRev]);
  /**
   * Прогресс по упражнениям из ЖУРНАЛА: кэш `getCachedProgressForExercise`
   * пишется только после завершения сессии, поэтому до первой тренировки блок
   * «Прогресс по упражнениям дня» был пуст даже при импортированной истории.
   */
  const journalProgress = React.useMemo(() => buildLastInfoFromSessions(loadSessions()), [factRev]);
  const liveSessionActive = !!liveSummary;
  /** Журнал: синхронные сессии + IDB-мерж (если движок дневника умеет). */
  React.useEffect(() => {
    const withAsync = diary as any;
    if (typeof withAsync?.getWorkoutLogs !== 'function') return () => {};
    let alive = true;
    void Promise.resolve(withAsync.getWorkoutLogs())
      .then((logs: unknown) => {
        if (alive) setDiaryWorkouts(Array.isArray(logs) ? logs : []);
      })
      .catch(() => {
        /* IDB недоступен — работаем по localStorage-журналу */
      });
    return () => {
      alive = false;
    };
  }, [diary, factRev]);
  /**
   * Ручные отметки календаря («✓ Отм.») — по версии журнала и при входе на
   * вкладку: календарь пишет ключ без события, поэтому перечитываем при
   * переключении таба, иначе хаб показывал бы старую картину.
   */
  const manualDoneDates = React.useMemo(() => readManualDoneDates(), [factRev, tab]);
  /** Карта факта по датам — пересобирается по версии журнала, а не на каждом рендере. */
  const actualByDate = React.useMemo(() => {
    const map = actualByDateFromWorkouts(diaryWorkouts.length > 0 ? diaryWorkouts : loadSessions());
    // Ручные отметки календаря — факт без объёма: день закрыт, но кг не выдумываем.
    // Живой журнал главнее: если тренировка записана, берём её цифры.
    for (const date of manualDoneDates) {
      if (map.has(date)) continue;
      map.set(date, { date, sets: 0, volume: 0, durationMin: 0, exercises: 0, manual: true });
    }
    return map;
  }, [diaryWorkouts, factRev, manualDoneDates]);
  // Wake Lock — единый хук (только APK, web/TG no-op)
  useNativeWakeLock(runtimeStarted);
  // Безопасные производные: мемоизированы чтобы не пересчитывать и не фризить вкладку на каждом тике таймера
  const trainingDaysList: any[] = React.useMemo(() => {
    try {
      return ((currentMicrocycle?.days || []) as any[]).filter((d: any) => d && d.isTraining);
    } catch {
      return [];
    }
  }, [currentMicrocycle]);
  const safeRuntimeDay = React.useMemo(
    () => resolveRuntimeDayIndex(runtimeDay, trainingDaysList.length),
    [trainingDaysList.length, runtimeDay],
  );
  // Один стабильный массив дня для SessionPlayer: иначе каждый рендер родителя
  // создаёт новый `[playerDayFromMicro(...)]`, и плеер видит «новые дни».
  const runtimePlayerDays = React.useMemo<PlayerDay[]>(
    () => (trainingDaysList.length > 0 ? [playerDayFromMicro(trainingDaysList[safeRuntimeDay])] : []),
    [trainingDaysList, safeRuntimeDay],
  );
  /** Микроцикл для карты: `restSeconds` → `restSec`, день недели из метки «Пн». */
  const microDaysForHeat = React.useMemo(
    () => trainingDaysList.map((day: any) => microDayForHeat(day)),
    [trainingDaysList],
  );
  /**
   * День микроцикла для UI берём в нормализованной форме: в плане поле отдыха
   * называется `restSeconds`, и без переноса «отдых» и таймер дня были пустыми.
   */
  const microDay = microDaysForHeat[safeRuntimeDay] ?? null;
  const microWeekdaysKnown = React.useMemo(
    () => microDaysForHeat.length > 0 && microDaysForHeat.every((day: any) => day?.dayOfWeek != null),
    [microDaysForHeat],
  );
  /**
   * Дни плана с датами и фактом. Окно — «4 недели назад … 5 вперёд»: план
   * ПОВТОРЯЕТСЯ (`pickPlanDayIndex`), поэтому «одна дата на день плана» давала
   * пустые блоки уже со второй недели.
   */
  const planSessions = React.useMemo<PlanSessionInfo[]>(() => {
    if (planDays.length > 0) {
      return buildPlanSessions({
        days: planDays as any[],
        startDate: plRuntime?.startDate,
        training: trainingSettings,
        actualByDate,
        today: todayIso,
      });
    }
    return buildPlanSessions({
      days: microDaysForHeat as any[],
      // Микроцикл помечен днями недели (Пн…Вс) — ставим его на текущую неделю.
      // Без меток дату не выдумываем: честнее «не привязано к дате».
      startDate: microWeekdaysKnown ? (mondayOfIso(todayIso) ?? undefined) : undefined,
      training: microWeekdaysKnown ? null : trainingSettings,
      actualByDate,
      today: todayIso,
    });
  }, [planDays, plRuntime, trainingSettings, microDaysForHeat, microWeekdaysKnown, actualByDate, todayIso]);
  /**
   * «Показать все» для пропущенных: окно блоков ограничено 4 неделями, иначе
   * годовалый план давал бы сотни строк. По запросу считаем широкий диапазон —
   * от старта плана (но не глубже двух лет) до сегодня.
   */
  const [missedAll, setMissedAll] = React.useState(false);
  const hasPlan = planDays.length > 0;
  /** Окно «пропущено» — не молчаливая обрезка: подпись называет границу. */
  const missedWindowLabel = React.useMemo(() => {
    const weeks = Math.max(1, Math.round(PLAN_WINDOW_BACK_DAYS / 7));
    return `за ${ruCount(weeks, RU_WEEKS)}`;
  }, []);
  // ── Масштаб карты и её курсоры ────────────────────────────────────────
  const [scale, setScale] = React.useState<ExecScale>(readExecScale);
  const changeScale = React.useCallback((next: ExecScale) => setScale(writeExecScale(next)), []);
  /** Метрика интенсивности карты: подходы или тоннаж (запоминаем выбор). */
  const [heatMetric, setHeatMetric] = React.useState<HeatMetric>(() => {
    try {
      return localStorage.getItem('he_heat_metric_v1') === 'volume' ? 'volume' : 'sets';
    } catch {
      return 'sets';
    }
  });
  const changeHeatMetric = React.useCallback((next: HeatMetric) => {
    setHeatMetric(next);
    try {
      localStorage.setItem('he_heat_metric_v1', next);
    } catch {
      /* приватный режим — выбор живёт до перезапуска */
    }
  }, []);
  const [monthCursor, setMonthCursor] = React.useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [weekStart, setWeekStart] = React.useState(() => mondayOfIso(localIsoDate()) ?? localIsoDate());
  const prevMonth = React.useCallback(() => setMonthCursor((c) => shiftMonth(c.year, c.month, -1)), []);
  const nextMonth = React.useCallback(() => setMonthCursor((c) => shiftMonth(c.year, c.month, 1)), []);
  const prevWeek = React.useCallback(() => setWeekStart((start) => shiftIsoDate(start, -7)), []);
  const nextWeek = React.useCallback(() => setWeekStart((start) => shiftIsoDate(start, 7)), []);
  /** Возврат к текущему периоду — чтобы после листания не искать «сегодня». */
  const todayMonth = React.useCallback(() => {
    const now = new Date();
    setMonthCursor({ year: now.getFullYear(), month: now.getMonth() });
  }, []);
  const todayWeek = React.useCallback(() => {
    setWeekStart(mondayOfIso(localIsoDate()) ?? localIsoDate());
  }, []);
  /**
   * Вхождения дней плана на произвольный диапазон дат — для карт месяца/недели.
   * План повторяется, поэтому карту нельзя строить по «первым датам» дней:
   * иначе план виден только на неделе старта.
   */
  const heatSessionsFor = React.useCallback(
    (from: string, to: string) => {
      const shared = {
        startDate: plRuntime?.startDate,
        training: trainingSettings,
        actualByDate,
        today: todayIso,
        from,
        to,
      };
      if (planDays.length > 0) return planSessionsForRange({ days: planDays as any[], ...shared });
      return planSessionsForRange({
        days: microDaysForHeat as any[],
        ...shared,
        startDate: microWeekdaysKnown ? (mondayOfIso(todayIso) ?? undefined) : undefined,
        training: microWeekdaysKnown ? null : trainingSettings,
      });
    },
    [plRuntime, trainingSettings, actualByDate, todayIso, planDays, microDaysForHeat, microWeekdaysKnown],
  );
  /**
   * «Показать все» для пропущенных: окно блоков ограничено 4 неделями, иначе
   * годовалый план давал бы сотни строк. По запросу считаем широкий диапазон —
   * от старта плана (но не глубже двух лет) до сегодня.
   */
  const widePlanSessions = React.useMemo<PlanSessionInfo[] | null>(() => {
    if (!missedAll) return null;
    // «Не глубже двух лет» — реальный клэмп, а не только слова в комментарии:
    // годовалый/пятилетний startDate иначе дал бы тысячи пропущенных строк.
    const floor = shiftIsoDate(todayIso, -730);
    const from =
      plRuntime?.startDate && isIsoDate(plRuntime.startDate) && plRuntime.startDate > floor
        ? plRuntime.startDate
        : floor;
    return heatSessionsFor(from, todayIso);
  }, [missedAll, plRuntime, heatSessionsFor, todayIso]);
  const buckets = React.useMemo(
    () => classifyPlanSessions(widePlanSessions ?? planSessions, todayIso),
    [widePlanSessions, planSessions, todayIso],
  );
  /**
   * План единоборств: хаб знал только ПЛ/ББ и микроцикл, поэтому человек с
   * планом боя видел «Плана нет». Показываем его сводку отдельной карточкой
   * и НЕ смешиваем с плеером (у единоборств свой экран проведения).
   *
   * Гейт — только по ОПУБЛИКОВАННОМУ плану ПЛ/ББ (`he_pl_runtime`): авто-
   * сгенерированный микроцикл есть почти у всех и не должен прятать карточку
   * боевого/кардио-плана.
   */
  const combatPlan = React.useMemo(
    () => (planDays.length === 0 ? readCombatPlanSummary(todayIso, trainingSettings, actualByDate) : null),
    [planDays.length, todayIso, trainingSettings, actualByDate, factRev],
  );
  /**
   * Кардио-цикл: своё хранилище (`he_cardio_cycles`) и свой якорь `startDate`,
   * поэтому даты считает родной `cardioSessionsForDate`, а не догадка.
   */
  const cardioPlan = React.useMemo(
    () => (planDays.length === 0 ? readCardioPlanSummary(todayIso) : null),
    [planDays.length, todayIso, factRev],
  );
  const hasOtherPlan = !!combatPlan || !!cardioPlan;
  // Карты считаются только для выбранного масштаба: месяц — это ~40 ячеек.
  // Диапазон вхождений берём ровно по карте: иначе при листании месяцев план
  // «пропадал» бы за пределами окна блоков.
  const monthHeat = React.useMemo(() => {
    if (scale !== 'month') return null;
    const firstDay = localIsoDate(new Date(monthCursor.year, monthCursor.month, 1));
    const lastDay = localIsoDate(new Date(monthCursor.year, monthCursor.month + 1, 0));
    const sessions = heatSessionsFor(firstDay, lastDay);
    return buildMonthHeat({
      year: monthCursor.year,
      month: monthCursor.month,
      sessions,
      actualByDate,
      today: todayIso,
      intensityBy: heatMetric,
    });
  }, [scale, monthCursor, heatSessionsFor, actualByDate, todayIso, heatMetric]);
  const weekHeat = React.useMemo(() => {
    if (scale !== 'week') return null;
    const sessions = heatSessionsFor(weekStart, shiftIsoDate(weekStart, 6));
    return buildWeekHeat({ weekStart, sessions, actualByDate, today: todayIso });
  }, [scale, weekStart, heatSessionsFor, actualByDate, todayIso]);
  const pickRuntimeDay = React.useCallback(
    (index: number) => setRuntimeDay(index),
    [setRuntimeDay],
  ); /** Тап по дню карты/блока: выбрать этот день и вернуться в подробный вид. */
  const pickSessionDay = React.useCallback(
    (session: PlanSessionInfo) => {
      changeScale('day');
      if (hasPlan) choosePlanDay(session.dayIndex);
      else setRuntimeDay(session.dayIndex);
    },
    [changeScale, hasPlan, choosePlanDay, setRuntimeDay],
  );
  const pickHeatDate = React.useCallback(
    (cell: HeatCell) => {
      // День берём из самой ячейки (`planDayIndex`), а не ищем по дате в окне
      // блоков: при листании месяцев дата легко оказывается за его пределами.
      // Ячейка без плана (внеплановая тренировка) ничего не открывает и не
      // уводит с карты — раньше масштаб переключался даже без выбора дня.
      if (cell.planDayIndex == null || !cell.hasPlan) return;
      changeScale('day');
      if (hasPlan) choosePlanDay(cell.planDayIndex);
      else setRuntimeDay(cell.planDayIndex);
    },
    [changeScale, hasPlan, choosePlanDay, setRuntimeDay],
  );
  /**
   * Экспорт месяца в CSV: дата, план, план-подходы, факт-подходы, тоннаж, статус.
   * Файл уходит через APK-безопасный путь (`saveCsvApk`: Documents + Share),
   * а не `<a download>` — в WebView он терялся молча.
   */
  const exportMonthCsv = React.useCallback(async () => {
    const heat = monthHeat;
    if (!heat) return;
    const header = 'date;plan;plan_sets;actual_sets;actual_volume_kg;status';
    const rows = heat.cells.map((cell) =>
      [
        cell.date,
        cell.planLabel.replace(/;/g, ','),
        cell.planSets,
        cell.actualSets,
        cell.actualVolume,
        cell.status,
      ].join(';'),
    );
    const csv = `\uFEFF${[header, ...rows].join('\n')}`;
    const name = `training-heat-${heat.year}-${String(heat.month + 1).padStart(2, '0')}.csv`;
    try {
      const outcome = await saveCsvApk(name, csv);
      if (outcome === 'failed') toastStore.error('Не удалось сохранить CSV');
    } catch {
      toastStore.error('Не удалось сохранить CSV');
    }
  }, [monthHeat]);
  const [missedOpen, setMissedOpen] = React.useState(false);
  const toggleMissed = React.useCallback(() => setMissedOpen((open) => !open), []);
  /** Сегодняшний день ВНУТРИ микроцикла: план и микроцикл — разные источники дат. */
  const todayIdx = React.useMemo(
    () =>
      todayTrainingDayIndex(
        trainingDaysList.map((day: any) => day?.day),
        todayIso,
      ),
    [trainingDaysList, todayIso],
  );
  const restToday = todayIdx < 0;
  // ── Разминка: ленивый расчёт с кэшем по дню и режиму ──────────────────
  const [dayDetailsOpen, setDayDetailsOpen] = React.useState(true);
  // Прогресс по упражнениям дня — сетка карточек на 3–4 ряда: по умолчанию строка.
  const [progressOpen, setProgressOpen] = React.useState(false);
  const [warmupOpen, setWarmupOpen] = React.useState(false);
  const [execWarmupDone, setExecWarmupDone] = React.useState<Record<string, boolean>>({});
  // Ключи отметок разминки — индексы пунктов (`ew_0_1`), одинаковые у всех дней:
  // при смене дня, недели или микроцикла галочки прошлого дня засчитывались
  // новому и искажали `warmupPct` и качество разминки в `upsertWarmupLog`.
  // Ключ — стабильные поля дня/недели/упражнений, а не identity объекта:
  // родитель может пересоздавать микроцикл на каждый рендер.
  const warmupDayKey = `${selectedWeek}|${safeRuntimeDay}|${String(microDay?.day ?? microDay?.label ?? '')}|${(Array.isArray(
    microDay?.exercises,
  )
    ? microDay.exercises
    : []
  )
    .map(
      (exercise: any) =>
        `${String(exercise?.name ?? '')}:${String(exercise?.sets ?? '')}:${String(exercise?.weight ?? '')}`,
    )
    .join('|')}`;
  React.useEffect(() => {
    setExecWarmupDone((prev) => (Object.keys(prev).length === 0 ? prev : {}));
  }, [warmupDayKey]);
  const [execWarmupMode, setExecWarmupMode] = React.useState<WarmupMode>(() => {
    try {
      const v = localStorage.getItem('he_warmup_mode');
      return v === 'quick' || v === 'full' ? v : 'standard';
    } catch {
      return 'standard';
    }
  });
  // Кэш разминки живёт на объекте дня: новая программа — новые объекты, старые
  // записи собирает GC. WeakMap не держит план в памяти после смены микроцикла.
  const warmupCacheRef = React.useRef(new WeakMap<object, Map<WarmupMode, WarmupEntry>>());
  const buildWarmupFor = React.useCallback((day: any, mode: WarmupMode): WarmupEntry => {
    const dayExercises: any[] = Array.isArray(day?.exercises) ? day.exercises : [];
    if (!dayExercises.length) return EMPTY_WARMUP;
    let byMode = warmupCacheRef.current.get(day);
    if (!byMode) {
      byMode = new Map<WarmupMode, WarmupEntry>();
      warmupCacheRef.current.set(day, byMode);
    }
    const cached = byMode.get(mode);
    if (cached) return cached;
    const groups = groupsFromExercises(dayExercises.map((exercise: any) => ({ name: exercise.name })));
    const blocks = generateWarmup({
      sessionFocus: 'fullbody',
      primaryExercises: dayExercises.slice(0, 3).map((exercise: any) => exercise.name),
      primaryWeights: dayExercises
        .slice(0, 3)
        .map((exercise: any) => (typeof exercise.weight === 'number' ? exercise.weight : null) as any),
      targetGroups: groups.length > 0 ? groups : ['fullbody'],
      riskFlags: {},
      techniqueIssues: [],
      fatigueLevel: 0.2,
      equipmentAvailable: ['barbell', 'dumbbell', 'band', 'bodyweight'],
      mode,
    });
    const total = blocks.reduce((sum: number, block) => sum + block.exercises.length, 0);
    const mins = Math.round((blocks.reduce((sum: number, block) => sum + (block.durationSec || 0), 0) / 60) * 10) / 10;
    const entry: WarmupEntry = { dayExercises, groups, blocks, total, mins };
    byMode.set(mode, entry);
    return entry;
  }, []);
  /**
   * Разминка считается ТОЛЬКО когда блок раскрыт (или в момент старта сессии):
   * закрытый блок не должен гонять `generateWarmup` при переключении дня — это
   * была вторая половина лага на чипах дня.
   */
  const warmupEntry = React.useMemo(
    () => (warmupOpen && microDay ? buildWarmupFor(microDay, execWarmupMode) : null),
    [warmupOpen, microDay, execWarmupMode, buildWarmupFor],
  );
  const warmupDoneCount = React.useMemo(() => Object.values(execWarmupDone).filter(Boolean).length, [execWarmupDone]);
  const warmupTotal = warmupEntry?.total ?? 0;
  const warmupPct = warmupTotal > 0 ? Math.round((warmupDoneCount / warmupTotal) * 100) : 0;
  const changeWarmupMode = React.useCallback((mode: WarmupMode) => {
    setExecWarmupMode(mode);
    try {
      localStorage.setItem('he_warmup_mode', mode);
    } catch {
      /* приватный режим — режим живёт до перезапуска */
    }
    setExecWarmupDone({});
  }, []);
  const toggleWarmupItem = React.useCallback(
    (key: string) => setExecWarmupDone((prev) => ({ ...prev, [key]: !prev[key] })),
    [],
  );
  /**
   * Старт сессии — один обработчик на всю карточку. Раньше он жил в кнопке
   * «Старт» в самом низу: до неё надо было проскроллить план дня, разминку
   * и прогресс, поэтому «начать тренировку» было не найти.
   */
  const startSession = React.useCallback(() => {
    try {
      if (microDay) {
        const entry = buildWarmupFor(microDay, execWarmupMode);
        const total = entry.total;
        const done = Object.values(execWarmupDone).filter(Boolean).length;
        // Форму вызова (одна строка) закрепляет source-contract тест workout-exec-pro, поэтому prettier её не переносит.
        // prettier-ignore
        upsertWarmupLog({ date: localIsoDate(), done: done > 0, quality: done > 0 ? (done / total >= 0.8 ? 4 : done / total >= 0.5 ? 3 : 2) : null, totalItems: total, doneItems: done });
      }
    } catch {}
    setRuntimeStarted(true);
    setRuntimeExIdx(0);
  }, [microDay, execWarmupMode, execWarmupDone, buildWarmupFor, setRuntimeStarted, setRuntimeExIdx]);
  /**
   * Открыть проведение, не стирая записанное: док не должен сбрасывать подходы.
   * Живую сессию продолжаем тем же путём — `setRuntimeStarted` не трогает
   * активную сессию, а плеер сам предложит «Продолжить».
   */
  const openSession = React.useCallback(() => {
    // Есть план ПЛ/ББ — проведение живёт в его карточке, а не в выборе дня.
    if (planDays.length > 0) setPlRunOpen(true);
    else setRuntimeStarted(true);
  }, [planDays.length, setPlRunOpen, setRuntimeStarted]);
  // ── Подписки на события: факт/живая сессия/план ───────────────────────
  React.useEffect(() => {
    if (typeof window === 'undefined') return () => {};
    const refreshWeekCount = () => {
      try {
        const next = getSessionsInWeek(localIsoDate()).length;
        setWeekCount((prev) => (prev === next ? prev : next));
      } catch {
        /* журнал недоступен — число сессий не меняем */
      }
    };
    let throttle: ReturnType<typeof setTimeout> | null = null;
    /**
     * Живое обновление — только сводка. Тяжёлый пересчёт «сегодняшнего дня»
     * (профиль + журнал) не чаще раза в 2 секунды и только если число сессий
     * недели реально изменилось: иначе каждый подход = полный парс журнала.
     */
    const scheduleWeekRefresh = () => {
      if (throttle !== null) return;
      throttle = setTimeout(() => {
        throttle = null;
        refreshWeekCount();
      }, 2000);
    };
    const onLive = () => {
      setLiveRev((v) => v + 1);
      scheduleWeekRefresh();
    };
    const onSaved = () => {
      setLiveRev((v) => v + 1);
      setFactRev((v) => v + 1);
      refreshWeekCount();
    };
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === 'he_workout_log_v2' ||
        event.key === 'he_workout_active_v1' ||
        event.key === 'he_cal_manual'
      ) {
        onSaved();
        return;
      }
      if (event.key === 'he_pl_runtime') setFactRev((v) => v + 1);
    };
    /** Ручная отметка в календаре этого же окна — обновляем блоки и карту сразу. */
    const onMarks = () => setFactRev((v) => v + 1);
    window.addEventListener('he-workout-live-update', onLive);
    // Движок сам сообщает о записи/очистке живой сессии (`saveActiveSession`,
    // `clearActiveSession`) — так сессия, стартованная с нативного виджета (без
    // `he-workout-live-update`), тоже появляется в блоке «Сейчас» и в полосе
    // «Идёт тренировка», а не только после перемонтирования.
    window.addEventListener('he-active-session-changed', onLive);
    // Ручная отметка календаря — тот же факт, что и записанная сессия: без
    // подписки хаб держал бы старую картину до переключения вкладки.
    window.addEventListener(CALENDAR_MARKS_EVENT, onMarks);
    window.addEventListener('he-workout-close', onSaved);
    window.addEventListener('he-workout-finished', onSaved);
    window.addEventListener('storage', onStorage);
    // План перезаписан в этом окне — даты дней могли сдвинуться.
    const offPlan = onPlRuntimeSaved(() => setFactRev((v) => v + 1));
    return () => {
      window.removeEventListener('he-workout-live-update', onLive);
      window.removeEventListener('he-active-session-changed', onLive);
      window.removeEventListener(CALENDAR_MARKS_EVENT, onMarks);
      window.removeEventListener('he-workout-close', onSaved);
      window.removeEventListener('he-workout-finished', onSaved);
      window.removeEventListener('storage', onStorage);
      offPlan();
      if (throttle !== null) clearTimeout(throttle);
    };
  }, []);
  /** Виджет/панель АПК просит открыть проведение — через событие, без десятка пропсов. */
  React.useEffect(() => {
    const onOpen = () => openSession();
    window.addEventListener('he-workout-open', onOpen);
    const onClose = () => {
      setRuntimeStarted(false);
      setPlRunOpen(false);
    };
    window.addEventListener('he-workout-close', onClose);
    return () => {
      window.removeEventListener('he-workout-open', onOpen);
      window.removeEventListener('he-workout-close', onClose);
    };
  }, [openSession, setRuntimeStarted, setPlRunOpen]);
  /**
   * Плеер монтируется при первом открытии и остаётся смонтированным после
   * сворачивания: mount-time сканы истории не нужны, пока карточка закрыта, но
   * живая сессия/записанные подходы не должны теряться при «Свернуть».
   */
  const [planPlayerOpened, setPlanPlayerOpened] = React.useState(false);
  React.useEffect(() => {
    if (plRunOpen) setPlanPlayerOpened(true);
  }, [plRunOpen]);
  const [runtimePlayerOpened, setRuntimePlayerOpened] = React.useState(false);
  React.useEffect(() => {
    if (runtimeStarted) setRuntimePlayerOpened(true);
  }, [runtimeStarted]);
  const [timerInitialSettings, setTimerInitialSettings] = React.useState<
    { work: number; rest: number; rounds: number } | undefined
  >(undefined);
  // ── Дневной вид: строки упражнений и сводка ──────────────────────────
  // `planSessions` — это ВХОЖДЕНИЯ по датам (план повторяется), поэтому
  // строки выбранного дня берём из определения дня, а не по индексу массива.
  const planDayRows = React.useMemo<PlanExerciseRow[]>(
    () => (hasPlan ? planExerciseRows(planDays[planDay] as any) : []),
    [hasPlan, planDays, planDay],
  );
  const planDayDuration = React.useMemo(() => {
    if (!hasPlan) return null;
    const raw = Number((planDays[planDay] as any)?.durationMin);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }, [hasPlan, planDays, planDay]);
  const planDaySummary = React.useMemo(
    () => daySummary({ rows: planDayRows, durationMin: planDayDuration }),
    [planDayRows, planDayDuration],
  );
  const microDayExercises = React.useMemo<any[]>(
    () => (Array.isArray(microDay?.exercises) ? microDay.exercises : []),
    [microDay],
  );
  const microDayRows = React.useMemo(() => planExerciseRows(microDay as any), [microDay]);
  const microDayTotals = React.useMemo(() => planRowsTotals(microDayRows), [microDayRows]);
  const microDaySummary = React.useMemo(
    () => daySummary({ rows: microDayRows, durationMin: null, intensity: microDay?.intensity }),
    [microDayRows, microDay],
  );
  const planChipsDates = React.useMemo(() => {
    // Даты чипов = ближайшее вхождение каждого дня плана (сегодня или позже).
    const byDay = new Map<number, string | null>();
    for (const session of planSessions) {
      if (session.dayIndex < 0 || session.dayIndex >= planDays.length) continue;
      if (!session.date) continue;
      if (session.date < todayIso) continue;
      if (!byDay.has(session.dayIndex)) byDay.set(session.dayIndex, session.date);
    }
    return planDays.map((_, index) => byDay.get(index) ?? null);
  }, [planSessions, planDays, todayIso]);
  /**
   * День закреплён на конкретную дату в payload (не повторяется по графику) —
   * подсказка на чипе, чтобы «пропал понедельник» не выглядел багом.
   */
  const planChipsFixed = React.useMemo(
    () => planDays.map((day: any) => typeof day?.date === 'string' && isIsoDate(String(day.date).slice(0, 10))),
    [planDays],
  );
  const planSummaryText = React.useMemo(
    () =>
      [
        `${planDaySummary.exercises} упр.`,
        `${planDaySummary.sets} подх.`,
        ...(planDaySummary.minutes > 0
          ? [`${planDaySummary.minutesFromPlan ? '' : '~'}${planDaySummary.minutes} мин`]
          : []),
        planDaySummary.volume === null ? 'веса в плане нет' : `${planDaySummary.volume.toLocaleString()} кг`,
        planDaySummary.intensity ? `интенсивность ${planDaySummary.intensity}` : 'интенсивность не задана',
      ].join(' · '),
    [planDaySummary],
  );
  const microSummaryText = React.useMemo(
    () =>
      [
        `${microDaySummary.exercises} упр.`,
        `${microDaySummary.sets} подх.`,
        ...(microDaySummary.minutes > 0 ? [`~${microDaySummary.minutes} мин`] : []),
        microDaySummary.volume === null ? 'веса в плане нет' : `${microDaySummary.volume.toLocaleString()} кг`,
        microDaySummary.intensity ? `интенсивность ${microDaySummary.intensity}` : 'интенсивность не задана',
      ].join(' · '),
    [microDaySummary],
  );
  const planDayCtaSubtitle = `${plRuntime?.focus ?? 'План'} · неделя ${plRuntime?.week ?? selectedWeek} · ${ruCount(
    planDays.length,
    RU_TRAININGS,
  )}`;
  /**
   * Вежливая сводка для скринридера: смена дня/масштаба объявляется текстом,
   * а не только перерисовкой (фокус при этом не перехватывается).
   */
  const liveAnnounce = React.useMemo(() => {
    if (scale === 'month' && monthHeat) return `Карта месяца ${monthTitle(monthHeat.year, monthHeat.month)}`;
    if (scale === 'week' && weekHeat) return `Карта недели с ${humanDate(weekHeat.weekStart)}`;
    return `${planDayLabel}: ${planDaySummary.exercises} упр., ${planDaySummary.sets} подх.`;
  }, [scale, monthHeat, weekHeat, planDayLabel, planDaySummary]);
  const microDayCtaSubtitle = liveSummary
    ? `● Идёт · ${liveSummary.focus} · ${liveSummary.setsDone} подх. · ${liveSummary.progressPct}%`
    : [
        microDay?.day || `День ${safeRuntimeDay + 1}`,
        `${microDayExercises.length} упр.`,
        ruCount(microDayTotals.sets, RU_APPROACHES),
        // 0 подходов — не «~5 мин»: у пустого дня нет работы.
        ...(microDayTotals.sets > 0 ? [`~${estimateMinutes(microDayTotals.sets)} мин`] : []),
      ].join(' · ');
  return (
    <>
      {tab === 'runtime' && (
        <InfoErrorBoundary label="Тренировка">
          <div className="hub-exec ath-scope" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* ── Сейчас / пропущено / далее — над масштабами ── */}
            <ExecSessionBlocks
              buckets={buckets}
              live={liveSummary}
              hasPlan={hasPlan}
              missedOpen={missedOpen}
              onToggleMissed={toggleMissed}
              onPickSession={pickSessionDay}
              missedWindowLabel={missedWindowLabel}
              missedLimited={!missedAll}
              onShowAllMissed={() => setMissedAll(true)}
            />
            {combatPlan && onOpenPlanner ? <ExecOtherPlanCard summary={combatPlan} onOpen={onOpenPlanner} /> : null}
            {cardioPlan && onOpenCardio ? <ExecOtherPlanCard summary={cardioPlan} onOpen={onOpenCardio} /> : null}
            {/* Скринридер: сводка выбранного дня/карты, без перехвата фокуса. */}
            <div
              aria-live="polite"
              aria-atomic="true"
              data-exec-live
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                margin: -1,
                padding: 0,
                overflow: 'hidden',
                clip: 'rect(0 0 0 0)',
                whiteSpace: 'nowrap',
                border: 0,
              }}
            >
              {liveAnnounce}
            </div>
            {/* ── Месяц · неделя · день ── */}
            {/* Идущая тренировка не должна «исчезать» при переходе на карту:
                плеер живёт в панели «День», поэтому на месяце/неделе оставляем
                явный вход обратно — иначе кажется, что сессия потерялась. */}
            {scale !== 'day' && liveSessionActive ? (
              <button
                type="button"
                data-act="back-to-session"
                onClick={() => {
                  // Возврат должен открывать саму тренировку, а не только менять
                  // масштаб: иначе видна карточка старта и нужен второй тап.
                  openSession();
                  changeScale('day');
                }}
                aria-label="Вернуться к идущей тренировке"
                style={{
                  width: '100%',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
                  border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                <span style={{ color: 'var(--accent, #00e68a)' }}>●</span>
                {/* Цифры не дублируем: они уже в блоке «Сейчас» выше. */}
                <span style={{ flex: 1, minWidth: 0 }}>Идёт тренировка</span>
                <span style={{ color: 'var(--accent, #00e68a)', whiteSpace: 'nowrap' }}>Вернуться →</span>
              </button>
            ) : null}
            <ExecScaleSwitch value={scale} onChange={changeScale} />
            {/* G1: сессия записана, плеер закрыт — возврат в тот же план/вариант. */}
            {!plRunOpen && combatReturn ? (
              <div
                data-pl="combat-return"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                <span style={{ flex: '1 1 180px', fontSize: 11, fontWeight: 700, lineHeight: 1.35 }}>
                  ✅ Сессия записана · {combatReturn.dayLabel}
                  {combatReturn.week > 0 ? ` · неделя ${combatReturn.week}` : ''}
                </span>
                <button
                  type="button"
                  data-act="combat-return-plan"
                  onClick={returnToCombatPlan}
                  aria-label="Вернуться к плану единоборств"
                  style={{
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 800,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    color: 'var(--accent-contrast, #06281c)',
                  }}
                >
                  ← В план
                </button>
                <button
                  type="button"
                  data-act="combat-return-hide"
                  onClick={() => setCombatReturn(null)}
                  aria-label="Скрыть возврат к плану единоборств"
                  style={{
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  Скрыть
                </button>
              </div>
            ) : null}
            {scale === 'month' && monthHeat ? (
              <ExecMonthHeat
                heat={monthHeat}
                onPrev={prevMonth}
                onNext={nextMonth}
                onPickDate={pickHeatDate}
                onToday={todayMonth}
                metric={heatMetric}
                onMetricChange={changeHeatMetric}
                onExport={() => void exportMonthCsv()}
              />
            ) : null}
            {scale === 'week' && weekHeat ? (
              <ExecWeekHeat
                heat={weekHeat}
                onPrev={prevWeek}
                onNext={nextWeek}
                onPickDate={pickHeatDate}
                onToday={todayWeek}
              />
            ) : null}
            {/* Подробный день: прячем display-ом, а не размонтированием — SessionPlayer
                не должен терять сессию, пока человек смотрит карту месяца. */}
            <div
              data-scale-panel="day"
              style={{ display: scale === 'day' ? 'flex' : 'none', flexDirection: 'column', gap: 8 }}
            >
              {planDays.length > 1 && (
                <ExecPlanDayChips
                  days={planDays as any[]}
                  active={planDay}
                  onPick={choosePlanDay}
                  dates={planChipsDates}
                  fixed={planChipsFixed}
                />
              )}
              {hasPlan ? (
                /* ── Проведение по построенному плану ПЛ/ББ ── */
                <>
                  {plRuntime?.track === 'bb' && <BbClosedLoopBanner key={factRev} compact onApplied={loadDiaryStats} />}
                  {plRuntime?.track === 'bb' && (
                    <BbExecutionProBar runtime={plRuntime} dayIndex={planDay} onRuntimeUpdated={loadDiaryStats} />
                  )}
                  {plRuntime?.track === 'arm' && <ArmExecutionBar runtime={plRuntime} dayIndex={planDay} />}
                  {plRuntime?.track === 'pl' &&
                    (() => {
                      const savedPl = (() => {
                        try {
                          return JSON.parse(localStorage.getItem('he_pl_session') || '{}');
                        } catch {
                          return {};
                        }
                      })();
                      const sq = Number(savedPl?.pmSquat) || 140;
                      const bn = Number(savedPl?.pmBench) || 100;
                      const dl = Number(savedPl?.pmDead) || 160;
                      const dayFirst = plRuntime.days[planDay]?.exercises?.[0];
                      const topSet = dayFirst?.targetSets?.[0];
                      const nameLow = (dayFirst?.name || '').toLowerCase();
                      const lift: 'squat' | 'bench' | 'deadlift' = /жим/.test(nameLow)
                        ? 'bench'
                        : /станов|тяга/.test(nameLow)
                          ? 'deadlift'
                          : 'squat';
                      const planned1RM = lift === 'bench' ? bn : lift === 'deadlift' ? dl : sq;
                      const label = lift === 'bench' ? 'Жим лёжа' : lift === 'deadlift' ? 'Становая' : 'Присед';
                      return (
                        <PlExecutionProBar
                          snapshot={{
                            lift,
                            label,
                            planned1RM,
                            todayWeight: topSet?.weight,
                            todayReps: topSet?.reps,
                            plannedRir: topSet?.rir,
                            pct: planned1RM > 0 && topSet?.weight ? topSet.weight / planned1RM : 0.8,
                          }}
                          onOpenMeetDay={() => setMeetDayOpen(true)}
                        />
                      );
                    })()}
                  {!plRunOpen && (
                    <div className="card" style={cardBase}>
                      <button
                        type="button"
                        data-act="session-start"
                        onClick={() => setPlRunOpen(true)}
                        aria-label={`Начать по плану ${plRuntime?.track === 'bb' ? 'ББ' : plRuntime?.track === 'arm' ? 'Арм' : 'ПЛ'} · день ${
                          planDay + 1
                        } · ${planDayLabel}`}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          textAlign: 'left',
                          cursor: 'pointer',
                          padding: '12px 14px',
                          minHeight: 60,
                          borderRadius: 13,
                          border: 'none',
                          background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                          color: 'var(--accent-contrast, #06281c)',
                          boxShadow: 'none',
                          fontWeight: 800,
                        }}
                      >
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 10,
                            background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <NativeIcon name="play" size={14} />
                        </span>
                        <span style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
                          <span style={{ display: 'block', fontSize: 14 }}>
                            {liveSessionActive
                              ? 'Продолжить тренировку'
                              : `Начать день ${planDay + 1} · ${planDayLabel}`}
                          </span>
                          <span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.78 }}>
                            {planDayCtaSubtitle}
                          </span>
                        </span>
                        <span style={{ fontSize: 17, opacity: 0.65, flexShrink: 0 }}>→</span>
                      </button>
                      {/* G5/G14: до старта — что день несёт (неинтерактивно): разминка и
                          формат боя недели. Нет данных — блока нет, ничего не выдумываем. */}
                      {(() => {
                        const dayBrief = planDays[planDay];
                        const warmup = typeof dayBrief?.warmup === 'string' ? dayBrief.warmup.trim() : '';
                        const fightSim =
                          typeof dayBrief?.fightSim?.line === 'string' ? dayBrief.fightSim.line.trim() : '';
                        if (!warmup && !fightSim) return null;
                        return (
                          <div
                            style={{
                              marginTop: 8,
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                              fontSize: 10,
                              color: 'var(--text, #f8fafc)',
                              lineHeight: 1.4,
                            }}
                          >
                            {warmup && (
                              <div data-pl="exec-warmup">
                                <span style={{ color: 'var(--warning, #ffa502)', fontWeight: 800 }}>🔥 Разминка:</span>{' '}
                                {warmup.slice(0, 240)}
                              </div>
                            )}
                            {fightSim && (
                              <div data-pl="exec-fightsim">
                                <span style={{ color: 'var(--danger, #ff4757)', fontWeight: 800 }}>
                                  🥊 Формат боя недели:
                                </span>{' '}
                                {fightSim}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      {/* Список упражнений виден СРАЗУ: раньше в карточке плана его не было
                          вовсе, и человек видел только кнопку старта. */}
                      <div style={planHeader}>
                        <span style={planHeaderText}>
                          <span aria-hidden="true">🏋️ </span>Упражнения дня — {planSummaryText}
                        </span>
                        <button
                          type="button"
                          data-act="plan-day-toggle"
                          aria-expanded={dayDetailsOpen}
                          aria-label="Список упражнений дня"
                          onClick={() => setDayDetailsOpen((open) => !open)}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                            background: 'var(--surface-2, #181d26)',
                            color: 'var(--text, #f8fafc)',
                            cursor: 'pointer',
                            fontSize: 11,
                          }}
                        >
                          {dayDetailsOpen ? '▲' : '▼'}
                        </button>
                      </div>
                      {dayDetailsOpen && (
                        <ExecDayPlan
                          rows={planDayRows}
                          progressRev={factRev}
                          lastInfo={journalProgress}
                          emptyText="В этом дне плана нет упражнений — выберите другой день"
                        />
                      )}
                    </div>
                  )}
                  {/* Плеер: карточка невидима, пока проведение не открыто, но узел
                      [data-session="player"] уже в DOM — на нём держится display. */}
                  <div
                    className="card"
                    style={{
                      display: plRunOpen ? 'block' : 'none',
                      padding: '10px 12px',
                      border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      background: 'var(--surface-1, #12161d)',
                    }}
                  >
                    {plRunOpen && (
                      <div style={playerHeader}>
                        <div style={{ minWidth: 0 }}>
                          <h3
                            style={{
                              margin: 0,
                              fontSize: 13,
                              color: 'var(--accent, #00e68a)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <NativeIcon name="play" size={12} /> Проведение тренировки ·{' '}
                            {plRuntime?.track === 'bb' ? 'ББ' : plRuntime?.track === 'arm' ? 'Арм' : 'ПЛ'} · {plRuntime?.focus}
                          </h3>
                          <p style={{ fontSize: 10, color: 'var(--text, #f8fafc)', margin: '2px 0 0' }}>
                            Неделя {plRuntime?.week} · {ruCount(planDays.length, RU_TRAININGS)} · выполнение пишется в
                            дневник
                          </p>
                        </div>
                        <button
                          onClick={() => setPlRunOpen(false)}
                          aria-label="Свернуть проведение"
                          style={{
                            padding: '8px 12px',
                            minHeight: 44,
                            borderRadius: 10,
                            border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
                            background: 'var(--surface-2, #181d26)',
                            color: 'var(--text, #f8fafc)',
                            cursor: 'pointer',
                            fontSize: 11,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            flexShrink: 0,
                          }}
                        >
                          <NativeIcon name="pause" size={10} /> Свернуть
                        </button>
                      </div>
                    )}
                    <div data-session="player" style={{ display: plRunOpen ? 'block' : 'none' }}>
                      {(plRunOpen || planPlayerOpened) && (
                        <SessionPlayer
                          days={planDays}
                          weekNumber={plRuntime?.week ?? selectedWeek}
                          focus={plRuntime?.focus ?? ''}
                          initialDayIndex={initialPlanDay}
                          onSaved={handlePlanSaved}
                          track={plRuntime?.track}
                        />
                      )}
                    </div>
                  </div>
                </>
              ) : (
                /* ── Универсальная запись из сгенерированного плана ── */
                <>
                  {/* Плеер не размонтируется при «Свернуть»: display:none сохраняет
                      разминку, записанные подходы и таймер отдыха до открытия заново. */}
                  <div
                    className="card"
                    data-session="chooser"
                    style={{ ...cardBase, display: runtimeStarted ? 'none' : 'block' }}
                  >
                    <h3 style={{ margin: '0 0 8px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ display: 'inline-flex', color: 'var(--accent, #00e68a)' }}>
                        <NativeIcon name="play" size={13} />
                      </span>{' '}
                      Выберите день и начинайте
                    </h3>
                    {macrocycle && currentMicrocycle && trainingDaysList.length > 0 ? (
                      <>
                        {/* Неделя — одной строкой: сетка 7 дней никуда не ведёт и
                            съедала ~90px до главной кнопки. */}
                        <div
                          data-week-summary={selectedWeek}
                          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
                        >
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              color: 'var(--accent, #00e68a)',
                              padding: '2px 7px',
                              borderRadius: 20,
                              background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
                              border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
                            }}
                          >
                            Неделя {selectedWeek}
                            {currentMicrocycle.mesocycleType ? ` · ${currentMicrocycle.mesocycleType}` : ''}
                          </span>
                          <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>
                            {ruCount(trainingDaysList.length, RU_TRAININGS)} · {ruCount(microDayTotals.sets, RU_SETS)} ·{' '}
                            {/* Вес неизвестен — «0 кг» читалось как «пустая тренировка». */}
                            {microDaySummary.volume === null
                              ? 'веса нет'
                              : `${microDaySummary.volume.toLocaleString()} кг`}
                          </span>
                        </div>
                        {/* День внутри микроцикла — по метке Пн…Вс, а не по номеру
                            дня чужого плана: иначе открывался не тот день. */}
                        <div
                          style={{
                            display: 'flex',
                            gap: 8,
                            overflowX: 'auto',
                            paddingBottom: 4,
                            WebkitOverflowScrolling: 'touch',
                            scrollbarWidth: 'none',
                            marginBottom: 10,
                          }}
                        >
                          <button
                            onClick={() => {
                              if (!restToday) setRuntimeDay(todayIdx);
                            }}
                            disabled={restToday}
                            aria-label={restToday ? 'Сегодня — день отдыха' : 'Выбрать сегодняшний день'}
                            title={restToday ? 'В плане на сегодня тренировки нет' : undefined}
                            style={{
                              minWidth: 92,
                              minHeight: 44,
                              flex: '0 0 auto',
                              padding: '8px 10px',
                              borderRadius: 12,
                              cursor: restToday ? 'default' : 'pointer',
                              textAlign: 'center',
                              background:
                                !restToday && safeRuntimeDay === todayIdx
                                  ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))'
                                  : 'var(--surface-2, #181d26)',
                              color: restToday
                                ? 'var(--text-muted, rgba(248, 250, 252, 0.58))'
                                : !restToday && safeRuntimeDay === todayIdx
                                  ? 'var(--accent, #00e68a)'
                                  : 'var(--text, #f8fafc)',
                              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                              fontSize: 10,
                              fontWeight: 800,
                            }}
                          >
                            {restToday ? '📅 Сегодня — отдых' : '📅 Сегодня'}
                          </button>
                          <ExecMicroDayChips days={trainingDaysList} active={safeRuntimeDay} onPick={pickRuntimeDay} />
                        </div>
                        {/* Главное действие — сразу под выбором дня, без прокрутки. */}
                        <button
                          type="button"
                          data-act="start-session"
                          onClick={liveSummary ? openSession : startSession}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            textAlign: 'left',
                            padding: '13px 15px',
                            minHeight: 62,
                            marginBottom: 10,
                            borderRadius: 14,
                            border: 'none',
                            cursor: 'pointer',
                            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                            color: 'var(--accent-contrast, #06281c)',
                            boxShadow: 'none',
                            fontWeight: 800,
                          }}
                        >
                          <span
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <NativeIcon name="play" size={15} />
                          </span>
                          <span style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
                            <span style={{ display: 'block', fontSize: 14 }}>
                              {liveSummary ? 'Продолжить тренировку' : 'Начать тренировку'}
                            </span>
                            <span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.78 }}>
                              {microDayCtaSubtitle}
                            </span>
                          </span>
                          <span style={{ fontSize: 17, opacity: 0.65, flexShrink: 0 }}>→</span>
                        </button>
                        {/* ── План дня: упражнения видны сразу, без лишнего тапа ── */}
                        {microDayExercises.length > 0 && (
                          <div
                            style={{
                              marginBottom: 8,
                              background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                              borderRadius: 8,
                              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                padding: '8px 10px',
                                cursor: 'pointer',
                                userSelect: 'none',
                              }}
                              onClick={() => setDayDetailsOpen((open) => !open)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  setDayDetailsOpen((open) => !open);
                                }
                              }}
                              aria-expanded={dayDetailsOpen}
                              aria-label="Детали плана дня"
                            >
                              <span style={planHeaderText}>📋 План дня — {microSummaryText}</span>
                              <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                                {dayDetailsOpen ? '▲' : '▼'}
                              </span>
                            </div>
                            {dayDetailsOpen && <ExecDayPlan rows={microDayRows} progressRev={factRev} />}
                          </div>
                        )}
                        {/* ── Разминка дня: расчёт ленивый, тело — только при раскрытии ── */}
                        {microDayExercises.length > 0 && (
                          <div
                            style={{
                              margin: '8px 0',
                              borderRadius: 14,
                              overflow: 'hidden',
                              background: 'var(--warn-soft, rgba(255, 165, 2, 0.14))',
                              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                            }}
                          >
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setWarmupOpen((open) => !open)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  setWarmupOpen((open) => !open);
                                }
                              }}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                padding: '10px 12px',
                                cursor: 'pointer',
                                userSelect: 'none',
                                minHeight: 44,
                              }}
                              aria-expanded={warmupOpen}
                              aria-label="Разминка дня"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                <span
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 8,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    background: 'var(--warning, #ffa502)',
                                    color: 'var(--accent-contrast, #06281c)',
                                    flexShrink: 0,
                                  }}
                                >
                                  <NativeIcon name="zap" size={14} />
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 800,
                                      color: 'var(--text, #f8fafc)',
                                      lineHeight: 1,
                                    }}
                                  >
                                    Разминка дня · персональная
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 10,
                                      color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
                                      lineHeight: 1.2,
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {warmupEntry
                                      ? `${
                                          warmupEntry.groups.length > 0 ? warmupEntry.groups.join(', ') : 'общая'
                                        } · ${warmupEntry.blocks.length} блока · ${warmupEntry.total} пунктов · ~${
                                          warmupEntry.mins
                                        } мин`
                                      : 'разверните — соберём разминку под этот день'}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: '3px 7px',
                                    borderRadius: 20,
                                    background:
                                      warmupPct === 100
                                        ? 'var(--accent, #00e68a)'
                                        : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                                    color:
                                      warmupPct === 100 ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
                                    border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                  }}
                                >
                                  {warmupEntry ? `${warmupDoneCount}/${warmupTotal} · ${warmupPct}%` : 'открыть'}
                                </span>
                                <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>
                                  {warmupOpen ? '▲' : '▼'}
                                </span>
                              </div>
                            </div>
                            {warmupOpen && warmupEntry && (
                              <ExecWarmupBody
                                blocks={warmupEntry.blocks}
                                mode={execWarmupMode}
                                onMode={changeWarmupMode}
                                done={execWarmupDone}
                                onToggle={toggleWarmupItem}
                              />
                            )}
                          </div>
                        )}
                        {onGoToTimers &&
                          (() => {
                            const rests = microDayExercises
                              .map((exercise: any) => Number(exercise.restSec))
                              .filter((value: number) => Number.isFinite(value) && value > 0);
                            const avgRest =
                              rests.length > 0
                                ? Math.round(rests.reduce((a: number, b: number) => a + b, 0) / rests.length)
                                : undefined;
                            const rounds = Math.max(3, microDayExercises.length);
                            // 60 с — нейтральный дефолт таймера, а не значение из плана.
                            const work = Math.max(45, Math.min(180, avgRest ?? 60));
                            return (
                              <button
                                onClick={() => {
                                  setTimerInitialSettings({ work, rest: avgRest ?? 60, rounds });
                                  onGoToTimers?.({ work, rest: avgRest ?? 60, rounds });
                                }}
                                style={{
                                  width: '100%',
                                  minHeight: 44,
                                  padding: 10,
                                  borderRadius: 8,
                                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                  cursor: 'pointer',
                                  background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
                                  color: 'var(--accent, #00e68a)',
                                  fontWeight: 600,
                                  fontSize: 12,
                                  marginTop: 8,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 6,
                                }}
                              >
                                <NativeIcon name="clock" size={12} /> Таймер для этого дня ·{' '}
                                {avgRest ? `отдых ~${avgRest}с` : 'отдых 60с по умолчанию'} · {rounds} раундов
                              </button>
                            );
                          })()}
                        {/* Прогресс по упражнениям дня — свёрнутая сетка карточек. */}
                        {microDayExercises.length > 0 && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: 10,
                              borderRadius: 10,
                              background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                            }}
                          >
                            <button
                              type="button"
                              data-act="day-progress-toggle"
                              aria-expanded={progressOpen}
                              onClick={() => setProgressOpen((open) => !open)}
                              style={{
                                width: '100%',
                                minHeight: 44,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                background: 'transparent',
                                border: 'none',
                                padding: 0,
                                color: 'var(--text, #f8fafc)',
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              <span>📈 Прогресс по упражнениям дня · {microDayExercises.length} упр.</span>
                              <span style={{ fontSize: 10, opacity: 0.75 }}>{progressOpen ? '▲' : '▼'}</span>
                            </button>
                            <div
                              data-pl="day-progress"
                              style={{
                                display: progressOpen ? 'grid' : 'none',
                                marginTop: progressOpen ? 6 : 0,
                                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                                gap: 6,
                              }}
                            >
                              {(progressOpen ? microDayExercises : []).map((exercise: any, index: number) => {
                                let cached = null as ReturnType<typeof getCachedProgressForExercise> | null;
                                try {
                                  cached = getCachedProgressForExercise(exercise.name || exercise.id || '');
                                } catch {
                                  cached = null;
                                }
                                // Журнал главнее кэша: он есть до первой завершённой сессии.
                                const fromJournal = journalProgress.get(
                                  String(exercise.name || exercise.id || '')
                                    .trim()
                                    .toLowerCase(),
                                );
                                if (!cached) {
                                  if (!fromJournal) {
                                    return (
                                      <div
                                        key={index}
                                        style={{
                                          padding: 8,
                                          borderRadius: 8,
                                          background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                                          border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                        }}
                                      >
                                        <div
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 600,
                                            color: 'var(--text, #f8fafc)',
                                            marginBottom: 4,
                                          }}
                                        >
                                          {exercise.name || exercise.id}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: 10,
                                            color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
                                          }}
                                        >
                                          Нет данных
                                        </div>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div
                                      key={index}
                                      style={{
                                        padding: 8,
                                        borderRadius: 8,
                                        background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                                        border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                      }}
                                    >
                                      <div
                                        style={{
                                          fontSize: 10,
                                          fontWeight: 600,
                                          color: 'var(--text, #f8fafc)',
                                          marginBottom: 3,
                                        }}
                                      >
                                        {exercise.name || exercise.id}
                                      </div>
                                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                                        1RM {fromJournal.bestE1RM} кг · {fromJournal.lastDate}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: 10,
                                          color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
                                          marginTop: 2,
                                        }}
                                      >
                                        {ruCount(fromJournal.sessions, RU_SESSIONS)} ·{' '}
                                        {fromJournal.volume.toLocaleString()} кг
                                      </div>
                                    </div>
                                  );
                                }
                                const trendIcon = cached.trend === 'up' ? '↑' : cached.trend === 'down' ? '↓' : '→';
                                const trendColor =
                                  cached.trend === 'up'
                                    ? 'var(--success, #2ed573)'
                                    : cached.trend === 'down'
                                      ? 'var(--danger, #ff4757)'
                                      : 'var(--text, #f8fafc)';
                                return (
                                  <div
                                    key={index}
                                    style={{
                                      padding: 8,
                                      borderRadius: 8,
                                      background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                                      border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 600,
                                        color: 'var(--text, #f8fafc)',
                                        marginBottom: 3,
                                      }}
                                    >
                                      {cached.exerciseName}
                                    </div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        fontSize: 10,
                                        color: 'var(--text, #f8fafc)',
                                      }}
                                    >
                                      <span>1RM {cached.bestE1RM}кг</span>
                                      <span style={{ color: trendColor }}>
                                        {trendIcon} {cached.e1RMDelta > 0 ? '+' : ''}
                                        {cached.e1RMDelta}
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        fontSize: 10,
                                        color: 'var(--text, #f8fafc)',
                                        marginTop: 2,
                                      }}
                                    >
                                      <span>Объём {cached.totalVolume.toLocaleString()}</span>
                                      <span style={{ color: trendColor }}>
                                        {trendIcon} {cached.weightDelta > 0 ? '+' : ''}
                                        {cached.weightDelta}кг
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 10,
                                        color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
                                        marginTop: 2,
                                      }}
                                    >
                                      {ruCount(cached.sessions, RU_SESSIONS)} · {cached.lastDate}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div
                        style={{
                          textAlign: 'center',
                          color: 'var(--text-muted, rgba(248, 250, 252, 0.58))',
                          fontSize: 11,
                        }}
                      >
                        Сначала сгенерируйте план во вкладке 📋 План
                      </div>
                    )}
                  </div>
                  {/* Проведение: проф-плеер (разминка → подходы → заминка → итоги).
                      Логирование сетов, блины, VBT, RIR, сравнение с прошлой сессией,
                      таймер отдыха, автосейв живой сессии — всё в SessionPlayer. */}
                  <div
                    className="card"
                    data-session="player"
                    style={{
                      padding: '10px 12px',
                      display: runtimeStarted ? 'block' : 'none',
                      border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      background: 'var(--surface-1, #12161d)',
                    }}
                  >
                    <div style={playerHeader}>
                      <div style={{ minWidth: 0 }}>
                        <h3
                          style={{
                            margin: 0,
                            fontSize: 13,
                            color: 'var(--accent, #00e68a)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <NativeIcon name="play" size={12} /> Проведение тренировки
                        </h3>
                        <p style={{ fontSize: 10, color: 'var(--text, #f8fafc)', margin: '2px 0 0' }}>
                          {microDay?.day || `День ${safeRuntimeDay + 1}`} · неделя {selectedWeek}
                          {microDayExercises.length ? ` · ${microDayExercises.length} упр.` : ''}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setRuntimeStarted(false);
                          setRuntimeExIdx(0);
                        }}
                        aria-label="Свернуть проведение"
                        style={{
                          padding: '8px 12px',
                          minHeight: 44,
                          borderRadius: 10,
                          border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          cursor: 'pointer',
                          fontSize: 11,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          flexShrink: 0,
                        }}
                      >
                        <NativeIcon name="pause" size={10} /> Свернуть
                      </button>
                    </div>
                    {(runtimeStarted || runtimePlayerOpened) && (
                      <SessionPlayer
                        days={runtimePlayerDays}
                        weekNumber={selectedWeek}
                        focus={
                          trainingOutput?.splitName || currentMicrocycle?.mesocycleType || microDay?.day || 'Тренировка'
                        }
                        onSaved={loadDiaryStats}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
            {/* Док зала (пульт/таймеры/график) — НИЖЕ главного действия: сверху он
                отодвигал «Начать тренировку» и предлагал свой старт вторым путём. */}
            <SessionWidgetsDock onOpen={openSession} />
          </div>
        </InfoErrorBoundary>
      )}
      {tab === 'timers' && (
        <InfoErrorBoundary label="Таймеры">
          <div className="ath-scope">
            <TimersTab initialSettings={timerInitialSettings} />
          </div>
        </InfoErrorBoundary>
      )}
      {meetDayOpen &&
        (() => {
          const savedPl = (() => {
            try {
              return JSON.parse(localStorage.getItem('he_pl_session') || '{}');
            } catch {
              return {};
            }
          })();
          return (
            <PLMeetDayModal
              open={meetDayOpen}
              onClose={() => setMeetDayOpen(false)}
              pmSquat={Number(savedPl?.pmSquat) || 140}
              pmBench={Number(savedPl?.pmBench) || 100}
              pmDead={Number(savedPl?.pmDead) || 160}
              bodyWeight={Number(savedPl?.plBw) || 80}
              initialStrategy={savedPl?.plAttemptStrategy || 'balanced'}
            />
          );
        })()}
    </>
  );
};

export const ExecutionZone = React.memo(ExecutionZoneInner);
ExecutionZone.displayName = 'ExecutionZone';
