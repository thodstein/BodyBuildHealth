/**
 * widget-sync.ts — сборка снапшотов приложения для виджетов + разбор очереди.
 *
 * Вызывается из DashboardNative (только APK): при монтировании и при возврате
 * из фона. Telegram/web этот модуль не импортируют.
 */

import { getProfile } from '../../core/profile-manager';
import { supplementDayProgress } from '../../core/support-diary-units';
import { isIsoDate, localIsoDate, mondayOfIso } from '../../core/local-date';
import { planDayWithSelection } from '../../core/plan-day-selection';
import { clearActivePlanDay, readActivePlanDay, writeActivePlanDay } from '../../core/active-plan-day';
import {
  clearRestClock,
  clearSessionClock,
  elapsedFromSessionClock,
  readRestClock,
  readSessionClock,
  writeRestClock,
  writeSessionClock,
} from '../../core/session-clock-store';
import { activeGymProfile, weightStepForExercise } from '../../engines/gym-profile.engine';
import {
  formatSetReps,
  formatTonnage,
  getProfileUnits,
  weightNumber,
  weightUnitLabel,
  type ProfileUnits,
} from '../../core/profile-units';
import { loadRoutineTemplates, routineForWeekday } from '../../engines/routine-templates.engine';
import { epley1RM } from '../../engines/e1rm';
import { loadTrainingProfile } from '../screens/TrainingScreen_parts/training-profile';
import { onPlRuntimeSaved, readPlRuntime, type PlRuntimeLike } from '../../core/pl-runtime-events';
import {
  getWorkoutStats,
  getSessionsInWeek,
  loadActiveSession,
  summarizeActiveSession,
  loadSessions,
  startSession,
  addExerciseToSession,
  logSet,
  saveActiveSession,
  finishSessionWithSave,
  clearActiveSession,
  archiveActiveSession,
  isActiveSessionWorthSaving,
  recomputeExerciseTotals,
  recomputeSessionTotals,
  type WorkoutSession,
} from '../../engines/workout-logger.engine';
import { cancelLocalNotification } from '../../core/native-bridge';
import { isBodyweightExercise } from '../../engines/movement-pattern';
import { normalizeExerciseName } from '../../engines/set-intensity.engine';
import {
  isTrainingDayFor,
  mondayIndex,
  pickPlanDayIndex,
  planActiveWeekdays,
  weeklyTrainingDays,
} from '../../engines/training-day.engine';
import { getAdherenceStats } from '../../engines/symptom-adherence.engine';
import { applyReadinessToDay, readPLCheckin, PL_CHECKIN_EVENT } from '../../engines/lms/pl-readiness-adjust.engine';
import { calcNutrition } from '../../engines/nutrition.engine';
import { derivePAL } from '../../core/energy-pal';
import { loadWaterLog, addWater, removeWater } from '../../engines/nutrition-tracker.engine';
import { readDiaryV2, writeDiaryV2, onDiaryChangeV2 } from '../screens/NutritionScreen_parts/diary-storage-v2';
import {
  readPlanTargets,
  PLAN_TARGETS_EVENT,
} from '../screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import {
  syncTrainingWidget,
  syncComplianceWidget,
  syncNutritionWidget,
  syncCalendarWidget,
  syncNotesWidget,
  syncWorkoutWidget,
  syncSummaryWidget,
  drainWidgetQueue,
  ackWorkoutQueue,
  type NotesWidgetSnapshot,
  type SummaryWidgetDay,
  type SummaryWidgetExercise,
  type SummaryWidgetPr,
  type SummaryWidgetSnapshot,
  type SummaryWidgetWeek,
  type QueuedItem,
  type WorkoutWidgetCurrent,
  type WorkoutWidgetExercise,
  type WorkoutWidgetLastSet,
  type WorkoutWidgetRest,
  type WorkoutWidgetSnapshot,
  type NutritionPeriodStats,
  type NutritionLastFood,
  type NutritionDayItem,
  type NutritionDaySnapshot,
  type NutritionQuickFood,
  type NutritionFoodItem,
  pushNutritionFoods,
  nutritionFoodsVersion,
  WIDGET_DAY_ITEMS_CAP,
} from '../../core/widget-bridge';
import { resolveFavorites, servingQtyGrams } from '../screens/NutritionScreen_parts/diary/food-favorites';
import { diaryItemQty, withDiaryItemQty } from '../screens/NutritionScreen_parts/diary/diary-item-qty';
import { nowTimeHHMM, stampDiaryItem } from '../screens/NutritionScreen_parts/diary/diary-item-stamp';
import { MEAL_PRESETS, mealForNow } from '../screens/NutritionScreen_parts/diary/hooks/useDiaryMealTypes';
import {
  buildRepeatYesterday,
  buildUsualMeals,
  repeatMealToQuick,
  usualMealToQuick,
} from '../screens/NutritionScreen_parts/diary/usual-meals';
import { RU_RETAIL_FOODS } from '../../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../../data/ru-cafe-foods';
import { RU_DELI_FOODS } from '../../data/ru-deli-foods';
import { FIBER_FOODS } from '../../data/fiber-foods';
import { loadCustomFoods } from '../../engines/meal-custom-food';
import { FOOD_DB } from '../../core/nutrition-database';
import { addFiberMicros } from '../../core/nutrition-micros';
import { ruCount, RU_APPROACHES } from '../../engines/ru-plural';
import {
  readCoachPlanner,
  writeCoachPlannerChecked,
  tasksForDate,
  tasksInRange,
  overdueCoachTasks,
  completeCoachTask,
  addCoachTask,
  coachTaskPriority,
  type CoachTask,
} from '../../engines/coach/coach-planner.engine';
import { coachTaskReminderKey } from '../../engines/coach/coach-week.engine';
import {
  collectAgenda,
  readAgendaSources,
  type AgendaSourceId,
  type CoachAgendaEvent,
} from '../../engines/coach/coach-agenda.engine';
import {
  clearNotifySnooze,
  coachSnoozeKey,
  queueDueNotificationSync,
  readNotifySnoozeRaw,
  taskSnoozeKey,
} from '../../core/notifications';
import {
  readCoachNotes,
  writeCoachNotes,
  sortCoachNotes,
  noteAttachments,
  noteChecklistProgress,
  addCoachNote,
  isCoachNoteDeleted,
  type CoachNotesStore,
} from '../../engines/coach/coach-notes.engine';

export type WidgetNavTarget = 'training' | 'nutrition' | 'support' | 'calendar' | 'notes' | 'home';

function safe<T>(fn: () => T, fallback: T): T {
  try {
    const v = fn();
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function todayLocalISO(d = new Date()): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function isoFromTs(ts: number): string {
  try {
    const d = new Date(ts);
    if (!Number.isFinite(d.getTime())) return todayLocalISO();
    return todayLocalISO(d);
  } catch {
    return todayLocalISO();
  }
}

/** Время записи 'HH:MM' из метки очереди; undefined — штамп возьмёт «сейчас». */
function timeFromTs(ts: unknown): string | undefined {
  const ms = Number(ts);
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  try {
    const d = new Date(ms);
    if (!Number.isFinite(d.getTime())) return undefined;
    return nowTimeHHMM(d);
  } catch {
    return undefined;
  }
}

/** Сдвиг календарного дня без UTC (локальная дата остаётся локальной). */
export function addDaysIso(iso: string, days: number): string {
  try {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return todayLocalISO(new Date(y, m - 1, d + days));
  } catch {
    return iso;
  }
}

export interface WidgetSyncResult {
  drainedWaterMl: number;
  /** Сколько воды сняли кнопкой «−» на виджете. */
  drainedWaterRemovedMl: number;
  drainedFoods: number;
  /** Сколько записей еды отменили кнопкой «↩» на виджете. */
  drainedFoodsRemoved: number;
  tasksToggled: number;
  /** Новые задачи, добавленные из быстрого редактора виджета. */
  tasksAdded: number;
  /** Новые заметки, добавленные из быстрого редактора виджета. */
  notesAdded: number;
  /** Подходы, записанные с виджета «Проведение тренировки». */
  setsAdded: number;
  workoutsStarted: number;
  workoutsFinished: number;
  /**
   * Сколько подходов лежит в отложенном буфере (`he_widget_set_retry_v1`) и ждёт
   * записи: хранилище не приняло (квота/приватный режим). Не «ошибка» и не потеря —
   * честный уровень, который показываем в ручном синке.
   */
  setsPending: number;
  /**
   * Сколько задач/быстрых задач из виджета лежит в том же отложенном буфере и
   * ждёт записи (квота/приватный режим). Поле появляется, когда есть ожидающие.
   */
  tasksPending?: number;
  /** Не удалось сохранить отложенный буфер (квота/приватный режим): элементы не переживут проход. */
  retryWriteFailed?: boolean;
  /** Не удалось снять snooze-ключи закрытой задачи (квота/приватный режим). */
  snoozeClearFailed?: boolean;
  trainingOk: boolean;
  workoutOk: boolean;
  complianceOk: boolean;
  nutritionOk: boolean;
  calendarOk: boolean;
  notesOk: boolean;
}

export function collectTraining(): {
  title: string;
  subtitle: string;
  meta: string;
  progress: number;
  live: boolean;
  actionLabel: string;
  actionTarget: string;
  nextExercise: string;
  weekProgress: number;
  lastSessionDate: string;
  lastSessionVolume: number;
  /** Единицы отображения профиля: подписи уже в них, числа/очередь остаются кг. */
  units: ProfileUnits;
  /** Название рутины на сегодняшний день недели (до 40 символов); пусто — нет. */
  routineToday: string;
  /** Подпись дня плана: «День 2 · Верх». Пусто — плана нет/день не выбран. */
  dayLabel: string;
  /** Индекс дня плана (0-based), как в collectWorkout/resolveWorkoutPlan. */
  dayIndex: number;
  /** Сколько дней в плане; 0 — плана нет. По нему нативный виджет рисует «День N/M». */
  planDays: number;
} {
  const today = todayLocalISO();
  const units = getProfileUnits();
  const routineToday = safe(() => {
    const tpl = routineForWeekday(loadRoutineTemplates(), today);
    const name = String(tpl?.name ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return name.slice(0, 40).trim();
  }, '');
  // Живую сессию читаем ДО плана: пока тренировка идёт, день берём из неё
  // (`resolveWorkoutPlanForSession`), а не из выбора/расчёта — иначе виджет
  // переключится на другой день, а «＋» запишет не то упражнение.
  const activeRaw = safe(() => loadActiveSession(), null);
  const activeSummary =
    activeRaw && isFreshLiveSession(activeRaw) ? safe(() => summarizeActiveSession(activeRaw), null) : null;
  // Старый пустой черновик не считается живым и не должен задавать день
  // «Тренировке» (иначе два виджета показывали разные дни).
  const activeForPlan = activeSummary ? activeRaw : null;
  const plan = safe(
    () => (activeForPlan ? resolveWorkoutPlanForSession(today, activeForPlan) : resolveWorkoutPlan(today)),
    null,
  );
  // Неделю считаем по датам Пн–Вс: у сессий плеера/виджета `weekNumber` — номер
  // недели ПЛАНА (1..N), а не ISO-неделя года, и кольцо показывало «0 из 4».
  const week = safe(() => getSessionsInWeek(today).length, 0);
  const total = safe(() => getWorkoutStats().totalSessions ?? 0, 0);
  const targetDays = weeklyTargetDays();
  const weekProgress = Math.max(0, Math.min(100, Math.round((week / Math.max(1, targetDays)) * 100)));

  // Живая сессия: прогресс по факту подходов + действие «+ Сет».
  if (activeSummary) {
    return {
      title: `● Идёт · ${activeSummary.focus}`,
      subtitle: `${activeSummary.currentExercise || 'Тренировка'} · ${activeSummary.setsDone} подх.`,
      meta: `${formatTonnage(activeSummary.volumeKg, units)} · ${activeSummary.progressPct}%`,
      progress: activeSummary.progressPct,
      live: true,
      actionLabel: '+ Сет',
      actionTarget: 'training_quick',
      nextExercise: activeSummary.currentExercise || '',
      weekProgress,
      lastSessionDate: '',
      lastSessionVolume: 0,
      units,
      routineToday,
      dayLabel: plan?.label || activeSummary.focus,
      dayIndex: plan?.dayIndex ?? 0,
      planDays: plan?.planDays ?? 0,
    };
  }

  // Без живой сессии — ИМЕННО сегодняшний день плана (тот же, что на виджете
  // «Проведение»), а не последняя завершённая тренировка: иначе виджет
  // «Тренировка» предлагал начать вчерашнюю тренировку.
  if (plan) {
    return {
      title: plan.label,
      subtitle: `${plan.exercises.length} упр. · ${plan.plannedSets} подх.`,
      meta: `на неделе ${week} · всего ${total}`,
      progress: 0,
      live: false,
      actionLabel: '▶ Начать',
      actionTarget: 'training_run',
      nextExercise: '',
      weekProgress,
      lastSessionDate: '',
      lastSessionVolume: 0,
      units,
      routineToday,
      dayLabel: plan.label,
      dayIndex: plan.dayIndex,
      planDays: plan.planDays,
    };
  }

  // Ни плана, ни живой сессии: честное пустое состояние, без выдуманной тренировки.
  return {
    title: 'Тренировка',
    subtitle: week > 0 ? `На неделе: ${week}` : 'План недели ждёт',
    meta: total > 0 ? `всего ${total}` : 'Health Engine',
    progress: 0,
    live: false,
    actionLabel: '▶ Начать',
    actionTarget: 'training_run',
    nextExercise: '',
    weekProgress,
    lastSessionDate: '',
    lastSessionVolume: 0,
    units,
    routineToday,
    dayLabel: '',
    dayIndex: 0,
    planDays: 0,
  };
}

export function collectCompliance(): { pct: number; label: string; detail: string } {
  const adherence = safe(() => getAdherenceStats(), null as never);
  if (adherence && adherence.activeCount > 0) {
    return {
      pct: Math.max(0, Math.min(100, Math.round(adherence.adherence7d ?? 0))),
      label: 'Приверженность БАД · 7 дн',
      detail: `назначений: ${adherence.activeCount}`,
    };
  }
  const targetDays = weeklyTargetDays();
  const today = todayLocalISO();
  const week = safe(() => getSessionsInWeek(today).length, 0);
  return {
    pct: Math.max(0, Math.min(100, Math.round((week / Math.max(1, targetDays)) * 100))),
    label: 'Тренировки недели',
    detail: `${week} из ${targetDays}`,
  };
}

/**
 * Цель недели по тренировкам — один источник для всех виджетов: число
 * тренировочных дней недели из графика профиля (`settings.training`: weeklyDays,
 * daysPerWeek или eod — раскладку считает `training-day.engine`).
 *
 * Длину массива `days` (`he_pl_runtime.days`) брать нельзя: это длина всего
 * ЦИКЛА, а не недели. У 48-дневного плана при 4 тренировках в неделю длина 48,
 * клампинг до 7 давал цель 7 — кольцо «Тренировки недели» никогда не доходило
 * до 100% («4 из 7»). Пустой график — прежний фолбэк 4; цель всегда в 1..7.
 */
function weeklyTargetDays(): number {
  const training = safe(() => (getProfile() as any)?.settings?.training, null as any);
  const fromSchedule = safe(() => weeklyTrainingDays(training).filter(Boolean).length, 0);
  return Math.max(1, Math.min(7, fromSchedule || 4));
}

/**
 * Цели дня для виджета. Источник — тот же, что у экрана «Питание»:
 * сначала ФАКТИЧЕСКИЕ цели Плана (`he_plan_kbju_targets` — ручное КБЖУ, цель,
 * фаза, профицит, ББ-заметка), иначе профильный расчёт. Раньше виджет считал
 * только по профилю, поэтому «из 2 500 ккал» и проценты колец не совпадали с
 * дневником, где цели приходят из плана (`plan-targets-bridge`).
 *
 * Вода планом не задаётся — её цель остаётся профильной (как в «Обзоре»).
 */
function collectTargets(): { kcal: number; protein: number; fats: number; carbs: number; waterMl: number } {
  const fallback = { kcal: 2500, protein: 160, fats: 70, carbs: 300, waterMl: 2500 };
  let base = fallback;
  try {
    const s = (
      safe(() => getProfile(), null as never) as unknown as {
        settings?: Record<string, Record<string, number & string>>;
      } | null
    )?.settings;
    const p = (s?.personal ?? {}) as Record<string, number & string>;
    const tr = (s?.training ?? {}) as Record<string, number & string>;
    if (p?.weight) {
      const pal = derivePAL(tr?.daysPerWeek as number | undefined, tr?.minutesPerSession as number | undefined);
      const t = calcNutrition({
        weightKg: Number(p.weight),
        heightCm: Number(p.height) || 175,
        age: Number(p.age) || 30,
        sex: (p.sex as 'male' | 'female') || 'male',
        pal,
        goal: (tr?.primaryGoal as string) || 'maintenance',
      });
      base = {
        kcal: t.kcal || fallback.kcal,
        protein: t.protein || fallback.protein,
        fats: t.fats || fallback.fats,
        carbs: t.carbs || fallback.carbs,
        waterMl: Math.round((t.water || 2.5) * 1000),
      };
    }
  } catch {
    base = fallback;
  }
  // Цели плана читаются так же, как в `macroTargets` экрана «Питание»:
  // нет опубликованного плана — остаётся профильная база.
  const plan = readPlanTargets();
  return {
    kcal: plan ? Math.round(plan.kcal) : base.kcal,
    protein: plan ? Math.round(plan.protein) : base.protein,
    fats: plan ? Math.round(plan.fats) : base.fats,
    carbs: plan ? Math.round(plan.carbs) : base.carbs,
    waterMl: base.waterMl,
  };
}

/** Границы периода для аналитики: неделя — Пн..Вс, месяц — 1..последнее число. */
function periodBounds(period: 'week' | 'month', today: string): { from: string; to: string } {
  try {
    if (period === 'week') {
      const from = addDaysIso(today, -mondayIndex(today));
      return { from, to: addDaysIso(from, 6) };
    }
    const [y, m] = today.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const mm = `${m}`.padStart(2, '0');
    return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${`${lastDay}`.padStart(2, '0')}` };
  } catch {
    return { from: today, to: today };
  }
}

/**
 * Приёмы дня в порядке дневника (Завтрак → … → Поздний перекус), а не в порядке
 * появления в JSON: иначе виджет показывал бы «Обед» раньше «Завтрака», если
 * обед записали первым. Незнакомые приёмы — в конце, в исходном порядке.
 */
function orderedMeals(meals: Record<string, unknown>): [string, any[]][] {
  const rank = (meal: string) => {
    const i = MEAL_PRESETS.indexOf(meal);
    return i < 0 ? MEAL_PRESETS.length : i;
  };
  return (Object.entries(meals) as [string, unknown][])
    .filter((entry): entry is [string, any[]] => Array.isArray(entry[1]))
    .sort((a, b) => rank(a[0]) - rank(b[0]));
}

/**
 * Порция в граммах. В дневнике `qty` бывает числом и строкой («150 г»,
 * «100,5»): `Number('150 г')` — NaN, и виджет терял вес, который дневник
 * показывает в строке. Поэтому разбираем как дневник (`qtyLabel`).
 */
function qtyGrams(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(',', '.'));
    return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
  }
  return 0;
}

/**
 * Позиции дня для списка на виджете: порядок как в дневнике (по приёмам),
 * адрес каждой записи — `meal` + `index`. По этому адресу кнопка «✕» удаляет
 * именно эту строку, а не «последнюю вообще».
 */
function dayItems(diary: Record<string, any>, date: string): NutritionDayItem[] {
  const meals = diary?.[date]?.meals;
  if (!meals || typeof meals !== 'object') return [];
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const out: NutritionDayItem[] = [];
  for (const [meal, list] of orderedMeals(meals)) {
    list.forEach((item, index) => {
      if (!item || !item.name) return;
      const qty = qtyGrams(item.qty);
      const foodId = typeof item.foodId === 'string' ? item.foodId.trim().slice(0, 64) : '';
      out.push({
        name: String(item.name).slice(0, 40),
        kcal: num(item.kcal),
        p: num(item.p),
        f: num(item.f),
        c: num(item.c),
        meal: String(meal).slice(0, 32),
        index,
        ...(qty > 0 ? { qty } : {}),
        ...(foodId ? { foodId } : {}),
      });
    });
  }
  return out.slice(0, WIDGET_DAY_ITEMS_CAP);
}

/**
 * Чипы «избранное + недавние»: тап на виджете пишет блюдо в день без ввода
 * КБЖУ. Избранное идёт первым (пользователь выбрал его сам), дальше —
 * последние блюда дневника за три недели, без повторов по названию.
 */
function collectQuickFoods(diary: Record<string, any>, today: string): NutritionQuickFood[] {
  const out: NutritionQuickFood[] = [];
  const seen = new Set<string>();
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  for (const fav of safe(() => resolveFavorites(), [])) {
    const name = String(fav.name ?? '').trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    // FIX (аудит NUT-38, ревью): снимок избранного хранит КБЖУ на 100 г, а
    // `qty` — порция. Ядро/виджет пишут `kcal` как итог за порцию, поэтому
    // масштабируем: порошок 30 г = 120 ккал, а не 400.
    const favQty = Number(fav.qty) > 0 ? Math.round(Number(fav.qty)) : 100;
    const favScale = favQty / 100;
    out.push({
      name: name.slice(0, 28),
      kcal: num(Number(fav.kcal) * favScale),
      p: num(Number(fav.protein) * favScale),
      f: num(Number(fav.fat) * favScale),
      c: num(Number(fav.carbs) * favScale),
      qty: favQty,
      fav: true,
      // id продукта: тап по чипу добавит именно его, а не «блюдо без продукта».
      ...(fav.id ? { foodId: String(fav.id).slice(0, 64) } : {}),
    });
    if (out.length >= 6) return out;
  }
  for (let n = 0; n < 21 && out.length < 6; n++) {
    const date = addDaysIso(today, -n);
    for (const it of dayItems(diary, date).reverse()) {
      const key = it.name.toLowerCase();
      if (seen.has(key) || it.kcal <= 0) continue;
      seen.add(key);
      out.push({
        name: it.name.slice(0, 28),
        kcal: it.kcal,
        p: it.p,
        f: it.f,
        c: it.c,
        qty: it.qty ?? 100,
        ...(it.foodId ? { foodId: it.foodId } : {}),
      });
      if (out.length >= 6) break;
    }
  }
  return out;
}

/**
 * Умные чипы v2: обычные приёмы, «как вчера», избранное и недавние.
 * Порядок: текущий приём (по времени суток) → остальные обычные → «как вчера»
 * → избранное → недавние. `quick` (legacy) остаётся прежним для тестов и
 * старых виджетов, а нативный виджет читает `quickGroups`, если он есть.
 */
function collectQuickGroups(diary: Record<string, any>, today: string): NutritionQuickFood[] {
  const out: NutritionQuickFood[] = [];
  const seen = new Set<string>();
  const push = (q: any, group: NutritionQuickFood['group'], fallbackMeal?: string) => {
    if (!q || !q.name || out.length >= 12) return;
    const key = String(q.name).trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const num = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
    out.push({
      name: String(q.name).slice(0, 28),
      kcal: num(q.kcal),
      p: num(q.p),
      f: num(q.f),
      c: num(q.c),
      ...(Number(q.qty) > 0 ? { qty: Math.round(Number(q.qty)) } : {}),
      ...(q.meal || fallbackMeal ? { meal: String(q.meal || fallbackMeal).slice(0, 32) } : {}),
      ...(q.foodId ? { foodId: String(q.foodId).slice(0, 64) } : {}),
      ...(q.fav ? { fav: true } : {}),
      group,
    });
  };
  const currentMeal = mealForNow();
  const usual = safe(() => buildUsualMeals(diary, today), []);
  const usualSorted = [...usual].sort((a, b) => {
    const ac = a.meal === currentMeal ? 0 : 1;
    const bc = b.meal === currentMeal ? 0 : 1;
    return ac - bc;
  });
  for (const tpl of usualSorted) push(usualMealToQuick(tpl), 'usual', tpl.meal);
  const repeat = safe(() => buildRepeatYesterday(diary, today), []);
  const repeatSorted = [...repeat].sort((a, b) => {
    const ac = a.meal === currentMeal ? 0 : 1;
    const bc = b.meal === currentMeal ? 0 : 1;
    return ac - bc;
  });
  for (const tpl of repeatSorted) push(repeatMealToQuick(tpl), 'repeat', tpl.meal);
  // Избранное: если продукт уже вошёл в обычный приём — не дублируем.
  for (const fav of safe(() => resolveFavorites(), [])) {
    const favQty = Number(fav.qty) > 0 ? Math.round(Number(fav.qty)) : 100;
    const scale = favQty / 100;
    push(
      {
        name: fav.name,
        kcal: Number(fav.kcal) * scale,
        p: Number(fav.protein) * scale,
        f: Number(fav.fat) * scale,
        c: Number(fav.carbs) * scale,
        qty: favQty,
        fav: true,
        foodId: fav.id,
      },
      'favorite',
    );
  }
  for (let n = 0; n < 21 && out.length < 12; n++) {
    const date = addDaysIso(today, -n);
    for (const it of dayItems(diary, date).reverse()) {
      if (it.kcal <= 0) continue;
      push(
        {
          name: it.name,
          kcal: it.kcal,
          p: it.p,
          f: it.f,
          c: it.c,
          qty: it.qty ?? 100,
          ...(it.foodId ? { foodId: it.foodId } : {}),
        },
        'recent',
      );
      if (out.length >= 12) break;
    }
  }
  return out;
}

/**
 * Приёмы пищи ровно как в дневнике: пресеты плюс свои из `he_custom_meals`
 * (тот же ключ, что читает `useDiaryMealTypes`). По этому списку нативный
 * редактор еды строит чипы — иначе с виджета можно было записать только в
 * четыре приёма из девяти, а «Полдник» или свой приём попадали в «Перекус».
 */
function collectMealTypes(): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (value: unknown) => {
    // Не-строки в `he_custom_meals` — мусор: приёмом может быть только текст.
    if (typeof value !== 'string') return;
    const name = value.trim().slice(0, 32);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push(name);
  };
  MEAL_PRESETS.forEach(push);
  try {
    const raw = localStorageRef()?.getItem('he_custom_meals');
    const custom = raw ? JSON.parse(raw) : [];
    if (Array.isArray(custom)) custom.slice(0, 12).forEach(push);
  } catch {
    /* своих приёмов нет или битый JSON */
  }
  return out.slice(0, 20);
}

/** Сумма по дневнику еды + воде за диапазон дат (YYYY-MM-DD включительно). */
function sumPeriod(
  diary: Record<string, any>,
  waterLog: { date: string; amountMl: number }[],
  from: string,
  to: string,
): { kcal: number; protein: number; fat: number; carbs: number; waterMl: number; days: number; waterDays: number } {
  let kcal = 0;
  let protein = 0;
  let fat = 0;
  let carbs = 0;
  let days = 0;
  for (const [date, day] of Object.entries(diary || {})) {
    if (date < from || date > to) continue;
    const meals = (day as any)?.meals;
    if (!meals || typeof meals !== 'object') continue;
    let dayItems = 0;
    for (const items of Object.values(meals)) {
      for (const it of (items as any[]) || []) {
        kcal += Number(it?.kcal) || 0;
        protein += Number(it?.p) || 0;
        fat += Number(it?.f) || 0;
        carbs += Number(it?.c) || 0;
        dayItems += 1;
      }
    }
    if (dayItems > 0) days += 1;
  }
  let waterMl = 0;
  let waterDays = 0;
  for (const w of waterLog || []) {
    const date = String(w?.date ?? '');
    if (date < from || date > to) continue;
    const amount = Math.max(0, Number(w?.amountMl) || 0);
    if (amount > 0) waterDays += 1;
    waterMl += amount;
  }
  return {
    kcal: Math.round(kcal),
    protein: Math.round(protein),
    fat: Math.round(fat),
    carbs: Math.round(carbs),
    waterMl,
    days,
    waterDays,
  };
}

export function collectNutrition(): {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  waterMl: number;
  targetKcal: number;
  targetProtein: number;
  targetFat: number;
  targetCarbs: number;
  waterTargetMl: number;
  /** Последняя запись еды дня — по ней виджет показывает «↩». */
  lastFood?: NutritionLastFood;
  /** Последние 7 дней: итоги и позиции — для листания дат и списка дня. */
  days: Record<string, NutritionDaySnapshot>;
  /** Чипы быстрого добавления: избранное и недавние блюда (legacy-порядок). */
  quick: NutritionQuickFood[];
  /** Умные чипы v2: обычные приёмы, «как вчера», избранное, недавние. */
  quickGroups: NutritionQuickFood[];
  v: number;
  updatedAt: number;
  /** Приёмы пищи дневника (пресеты + свои) — чипы в нативном редакторе еды. */
  meals: string[];
  periods: {
    day: NutritionPeriodStats;
    week: NutritionPeriodStats;
    month: NutritionPeriodStats;
  };
} {
  const targets = collectTargets();
  const today = todayLocalISO();
  let diary: Record<string, any> = {};
  try {
    diary = readDiaryV2() as unknown as Record<string, any>;
  } catch {
    /* пустой дневник */
  }
  let waterLog: { date: string; amountMl: number }[] = [];
  try {
    waterLog = loadWaterLog() as unknown as { date: string; amountMl: number }[];
  } catch {
    /* нет журнала воды */
  }

  const day = sumPeriod(diary, waterLog, today, today);
  const weekRange = periodBounds('week', today);
  const monthRange = periodBounds('month', today);
  const week = sumPeriod(diary, waterLog, weekRange.from, weekRange.to);
  const month = sumPeriod(diary, waterLog, monthRange.from, monthRange.to);
  const last = lastDiaryItem(diary, today);

  // Последние 7 дней — чтобы листать дату на виджете без открытия приложения.
  const days: Record<string, NutritionDaySnapshot> = {};
  for (let n = 0; n < 7; n++) {
    const date = addDaysIso(today, -n);
    const stats = n === 0 ? day : sumPeriod(diary, waterLog, date, date);
    days[date] = {
      kcal: stats.kcal,
      p: stats.protein,
      f: stats.fat,
      c: stats.carbs,
      waterMl: stats.waterMl,
      items: dayItems(diary, date),
    };
  }

  return {
    kcal: day.kcal,
    protein: day.protein,
    fat: day.fat,
    carbs: day.carbs,
    waterMl: day.waterMl,
    targetKcal: targets.kcal,
    targetProtein: targets.protein,
    targetFat: targets.fats,
    targetCarbs: targets.carbs,
    waterTargetMl: targets.waterMl,
    days,
    quick: collectQuickFoods(diary, today),
    quickGroups: collectQuickGroups(diary, today),
    v: 2,
    updatedAt: Date.now(),
    meals: collectMealTypes(),
    lastFood: last
      ? {
          name: String(last.item?.name ?? '').slice(0, 40),
          meal: last.meal,
          // Адрес записи: «↩» снимет именно её, а не «последнюю вообще» —
          // иначе отмена в другой приём снесла бы чужую еду.
          date: today,
          index: last.index,
          kcal: Math.max(0, Math.round(Number(last.item?.kcal) || 0)),
          protein: Math.max(0, Math.round(Number(last.item?.p) || 0)),
          fat: Math.max(0, Math.round(Number(last.item?.f) || 0)),
          carbs: Math.max(0, Math.round(Number(last.item?.c) || 0)),
          qty: qtyGrams(last.item?.qty) || undefined,
        }
      : undefined,
    periods: { day, week, month },
  };
}

/**
 * Календарь для виджета: задачи «сегодня» + просрочено. Как агенда TickTick:
 * чужие дневники не трогает, задачи берёт из того же хранилища, что и вкладка
 * «Планер» (he_coach_planner).
 *
 * Кроме личных дел календарь подхватывает график тренировок (план `he_pl_runtime`
 * + расписание из профиля), приём БАД (`he_support_plan_result` + дневник
 * `he_support_diary`) и фарму/инъекции (`he_injection_schedule` + `he_injection_diary`).
 * Нативный виджет фильтрует события по типу (чипы «Всё / Дела / Трени / БАДы / Фарма»).
 */
export type CalendarEventKind = 'task' | 'training' | 'supp' | 'pharma';

export interface CalendarEventItem {
  id: string;
  date: string;
  title: string;
  time: string;
  done: boolean;
  priority: string;
  kind: CalendarEventKind;
}

function readJsonArray(key: string): any[] {
  try {
    const raw = localStorageRef()?.getItem(key);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** День плана по индексу движка; индекс всегда держим в границах массива. */
function planDayAt(days: any[], index: number): any {
  const i = Math.max(0, Math.min(days.length - 1, Math.trunc(Number(index)) || 0));
  return days[i];
}

/**
 * RIR подхода плана для движка готовности: `null`/пусто/нечисло — «не задано»
 * (базовый RIR 2, как в плеере), а не 0 («до отказа», что давал Number(null)).
 */
function planRirNumber(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 2;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 2;
}

/** Подпись дня плана для конкретной даты (или общая «Тренировка»). */
function planLabelForDate(
  days: any[],
  training: any,
  isoDate: string,
  startDate?: unknown,
  sessionsThisWeek = 0,
): { label: string; exerciseCount: number; plannedSets: number } | null {
  if (!days.length) return { label: 'Тренировка', exerciseCount: 0, plannedSets: 0 };
  const fallback = pickPlanDayIndex({
    iso: isoDate,
    training,
    planDays: days.length,
    startDate,
    sessionsThisWeek,
    planDayOfWeeks: days.map((day) => day?.dayOfWeek),
  });
  // Явный выбор дня в приложении действует на конкретную дату (обычно сегодня):
  // календарь/Today/Week должны назвать ту же тренировку, что виджет и плеер.
  const index = planDayWithSelection(isoDate, days.length, fallback);
  const day = planDayAt(days, index);
  if (!day) return null;
  const exercises = Array.isArray(day.exercises) ? day.exercises : [];
  // Сегодняшний чек-ин готовности меняет объём и в календаре: иначе Today/Week
  // показывают «4 подх.», а плеер и виджет «Проведения» — скорректированные 3.
  let counted = exercises;
  if (isoDate === todayLocalISO()) {
    const checkin = safe(() => readPLCheckin(localStorageRef(), isoDate), null);
    if (checkin && checkin.verdict.level !== 'green') {
      counted = applyReadinessToDay(
        exercises.map((e: any) => ({
          ...e,
          targetSets: (Array.isArray(e?.targetSets) ? e.targetSets : []).map((s: any) => ({
            weight: Number(s?.weight) || 0,
            reps: Number(s?.reps) || 0,
            rir: planRirNumber(s?.rir),
          })),
        })),
        checkin.verdict,
      ).map((e: any) => ({ ...e, targetSets: e.targetSets }));
    }
  }
  const plannedSets = counted.reduce(
    (sum: number, e: any) => sum + (Array.isArray(e?.targetSets) ? e.targetSets.length : 0),
    0,
  );
  return {
    label: String(day.label || 'Тренировка').slice(0, 40),
    exerciseCount: counted.length,
    plannedSets,
  };
}

/** Тренировки по графику: какие дни назначены и что в них делать. */
function trainingCalendarItems(from: string, to: string, playedDates: Set<string>): CalendarEventItem[] {
  const out: CalendarEventItem[] = [];
  const training = safe(() => (getProfile() as any)?.settings?.training, null as any);
  const weekly = trainingWeekdays(training);
  // Профиль и рантайм читаем один раз: в цикле — только расчёт дня. Рантайм
  // читаем ДО раннего выхода: план важнее профиля, даже если в профиле все дни
  // выключены (иначе календарь виджета не показывал ни одного дня плана).
  const runtime = safe<{ days?: any[]; startDate?: string } | null>(
    () => JSON.parse(localStorageRef()?.getItem('he_pl_runtime') ?? 'null'),
    null,
  );
  const days = Array.isArray(runtime?.days) ? runtime!.days.filter((d: any) => Array.isArray(d?.exercises)) : [];
  const planWeekdays = planActiveWeekdays(days);
  if (!weekly.some(Boolean) && !planWeekdays) return out;
  const startDate = runtime?.startDate;
  const startTime =
    training?.schedule?.enabled && typeof training.schedule.startTime === 'string'
      ? String(training.schedule.startTime).slice(0, 5)
      : '';
  // Расписание плана важнее профиля: 4-дневный план при 3-дневном профиле
  // иначе терял день и объявлял тренировку в день отдыха.
  const planWeekdaySet = planWeekdays ? new Set(planWeekdays) : null;
  const isTrainingDay = (date: string) =>
    planWeekdaySet
      ? planWeekdaySet.has(mondayIndex(date))
      : training
        ? isTrainingDayFor(training, date, startDate)
        : weekly[mondayIndex(date)];
  // До якоря плана дней плана нет: движок для такой даты возвращает 0, и виджет
  // раньше помечал «день 1» каждый день за прошлые 90 дней — календарь виджета
  // расходился с календарём приложения. Заодно не сканируем эти дни.
  const anchorStart = typeof startDate === 'string' && isIsoDate(startDate.slice(0, 10)) ? startDate.slice(0, 10) : '';
  // Legacy-ротация (план без startDate) зависит от числа сессий недели. Считаем
  // один раз на календарную неделю, а не на каждый из ~400 дней.
  const sessionsByWeek = new Map<string, number>();
  const sessionsForDate = (date: string): number => {
    const week = mondayOfIso(date) ?? date;
    const cached = sessionsByWeek.get(week);
    if (cached !== undefined) return cached;
    const count = safe(() => getSessionsInWeek(date).length, 0);
    sessionsByWeek.set(week, count);
    return count;
  };

  let iso = anchorStart && anchorStart > from ? anchorStart : from;
  for (let guard = 0; guard < 400 && iso <= to; guard++) {
    if (isTrainingDay(iso)) {
      const plan = planLabelForDate(days, training, iso, startDate, sessionsForDate(iso));
      if (plan) {
        const parts = [plan.label];
        if (plan.exerciseCount > 0) parts.push(`${plan.exerciseCount} упр.`);
        if (plan.plannedSets > 0) parts.push(`${plan.plannedSets} подх.`);
        out.push({
          id: `tr:${iso}`,
          date: iso,
          kind: 'training',
          title: parts.join(' · ').slice(0, 120),
          time: startTime,
          done: playedDates.has(iso),
          priority: 'none',
        });
      }
    }
    iso = addDaysIso(iso, 1);
  }
  return out;
}

/**
 * Приём БАД: план из профиля + фактический дневник за прошлые дни.
 * F-04: прогресс/готовность считает общий supplementDayProgress —
 * план 2 и принято 1 (даже с ручным веществом вне плана) → не done;
 * слоты доз считаются единицами; без плана — по веществам дня,
 * а дни без записей не создают пустых событий.
 */
function supplementCalendarItems(today: string): CalendarEventItem[] {
  const plan = safe(() => {
    const v = JSON.parse(localStorageRef()?.getItem('he_support_plan_result') ?? '[]');
    if (!Array.isArray(v)) return [];
    return Array.from(new Set(v.filter((x: any) => typeof x === 'string' && x.trim().length > 0)));
  }, [] as string[]);
  const diary = readJsonArray('he_support_diary');
  const byDate = new Map<string, any>();
  for (const entry of diary) {
    const date = String(entry?.date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    byDate.set(date, entry);
  }
  if (!plan.length && byDate.size === 0) return [];
  const out: CalendarEventItem[] = [];
  // Прошлое — чтобы видеть пропуски; вперёд — только неделя, иначе виджет
  // утонет в ежедневных строках «БАДы».
  for (let offset = -30; offset <= 7; offset++) {
    const date = addDaysIso(today, offset);
    const entry = byDate.get(date);
    if (!plan.length && !entry) continue;
    const progress = supplementDayProgress(entry, plan);
    const title = !plan.length
      ? `БАДы · принято ${progress.takenUnits}/${progress.totalUnits}`
      : progress.takenUnits > 0
        ? `БАДы · принято ${progress.takenUnits}/${progress.totalUnits}`
        : `БАДы · ${plan.length} шт по плану`;
    out.push({
      id: `supp:${date}`,
      date,
      kind: 'supp',
      title: title.slice(0, 120),
      time: '',
      done: !!entry && progress.done,
      priority: 'none',
    });
  }
  return out;
}

/** Фарма: инъекции по недельному расписанию + отметки из дневника инъекций. */
function pharmaCalendarItems(from: string, to: string): CalendarEventItem[] {
  const schedule = readJsonArray('he_injection_schedule');
  if (!schedule.length) return [];
  const diary = readJsonArray('he_injection_diary');
  const doneKeys = new Set(diary.map((e) => `${String(e?.date ?? '').slice(0, 10)}|${String(e?.substance ?? '')}`));
  const out: CalendarEventItem[] = [];
  for (const item of schedule) {
    if (!item || item.active === false) continue;
    const days = Array.isArray(item.daysOfWeek) ? item.daysOfWeek.map(Number) : [];
    if (!days.length) continue;
    const substance = String(item.substance ?? 'Инъекция').slice(0, 60);
    const dose = String(item.dose ?? '').slice(0, 20);
    let iso = from;
    for (let guard = 0; guard < 400 && iso <= to; guard++) {
      if (days.includes(mondayIndex(iso))) {
        out.push({
          id: `inj:${String(item.id ?? substance)}:${iso}`,
          date: iso,
          kind: 'pharma',
          title: `Инъекция · ${substance}${dose ? ` ${dose}` : ''}`.slice(0, 120),
          time: '',
          done: doneKeys.has(`${iso}|${substance}`),
          priority: 'high',
        });
      }
      iso = addDaysIso(iso, 1);
    }
  }
  return out;
}

/**
 * Нативный календарь знает 4 вида-фильтра (Дела/Трени/БАДы/Фарма). Полная
 * агенда (`collectAgenda`) отдаёт 12 источников — раскладываем их по этим
 * группам; интерактивно отмечать (`kind=task`) можно только личные задачи.
 */
function calendarKindForSource(source: AgendaSourceId): CalendarEventKind {
  switch (source) {
    case 'training':
    case 'cardio':
      return 'training';
    case 'injections':
    case 'pharma_shop':
      return 'pharma';
    case 'supplements':
    case 'lifestyle':
    case 'meals':
    case 'food_shop':
    case 'supp_shop':
    case 'labs':
    case 'weigh':
    case 'habits':
      return 'supp';
    default:
      return 'supp';
  }
}

function agendaCalendarItems(today: string): CalendarEventItem[] {
  const from = addDaysIso(today, -90);
  const to = addDaysIso(today, 365);
  const storage = localStorageRef();
  const sources = readAgendaSources(storage);
  const events = collectAgenda(storage, { from, to, today, sources });
  return events.map((ev) => ({
    id: ev.id,
    date: ev.date,
    title: (ev.detail ? `${ev.title} · ${ev.detail}` : ev.title).slice(0, 120),
    time: ev.time || '',
    done: ev.done,
    priority: ev.source === 'injections' || ev.source === 'pharma_shop' ? 'high' : 'none',
    kind: calendarKindForSource(ev.source),
  }));
}

export function collectCalendar(): {
  date: string;
  dateLabel: string;
  tasks: { id: string; title: string; time: string; done: boolean; priority: string; kind: string }[];
  total: number;
  done: number;
  overdue: number;
  items: CalendarEventItem[];
} {
  const today = todayLocalISO();
  let dateLabel = today;
  try {
    dateLabel = new Date(`${today}T00:00:00`).toLocaleDateString('ru-RU', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    /* подпись — удобство, дата остаётся */
  }
  const store = safe(() => readCoachPlanner(localStorageRef()), { version: 1 as const, items: [] });
  const dayTasks = safe(() => tasksForDate(store, today), []);
  const overdue = safe(() => overdueCoachTasks(store, today).length, 0);
  // Режимы «неделя»/«месяц» рисуются нативно: отдаём запас задач вокруг
  // сегодняшнего дня, чтобы листать календарь без WebView. Кап — 800 строк,
  // SharedPreferences не резиновые.
  const rangeTasks = safe(() => tasksInRange(store, addDaysIso(today, -90), addDaysIso(today, 365)), []);
  const playedDates = safe(() => new Set(loadSessions().map((s) => String(s.date ?? ''))), new Set<string>());

  const merged: CalendarEventItem[] = [];
  for (const t of rangeTasks.slice(0, 560)) {
    merged.push({
      id: t.id,
      date: t.date,
      title: String(t.title).slice(0, 120),
      time: t.time ?? '',
      done: !!t.done,
      priority: coachTaskPriority(t),
      kind: 'task',
    });
  }
  // Единая агенда: те же источники, что в планёре/календаре приложения, с
  // учётом включённых пользователем источников и правок времени событий.
  let agendaAdded = 0;
  try {
    const agenda = agendaCalendarItems(today);
    // Ежедневные потоки (БАДы/еда/привычки/взвешивание/закупки) не тянем на
    // весь год — иначе они вытеснят задачи и тренировки из капа виджета.
    const recurring = new Set([
      'agenda:supplements:',
      'agenda:lifestyle:',
      'agenda:meals:',
      'agenda:food_shop:',
      'agenda:supp_shop:',
      'agenda:weigh:',
      'agenda:habits:',
    ]);
    const recurringFrom = addDaysIso(today, -30);
    const recurringTo = addDaysIso(today, 14);
    for (const item of agenda) {
      const isRecurring = [...recurring].some((prefix) => item.id.startsWith(prefix));
      if (isRecurring && (item.date < recurringFrom || item.date > recurringTo)) continue;
      merged.push(item);
      agendaAdded += 1;
    }
  } catch {
    /* агенда — дополнительный слой; личные задачи уже в списке */
  }
  // Совместимость: если план тренировок ещё не сохранён (у агенды нет дней),
  // но в профиле включён график тренировок — рисуем дни по графику, как раньше.
  try {
    const enabledSources = safe(() => readAgendaSources(localStorageRef()), [] as AgendaSourceId[]);
    const hasAgendaTraining = merged.some((it) => it.kind === 'training' && it.id.startsWith('agenda:training:'));
    if (agendaAdded === 0 && !hasAgendaTraining && enabledSources.includes('training')) {
      merged.push(...trainingCalendarItems(addDaysIso(today, -90), addDaysIso(today, 365), playedDates));
    }
  } catch {
    /* график тренировок — дополнительный слой */
  }
  merged.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const at = a.time || '99:99';
    const bt = b.time || '99:99';
    if (at !== bt) return at < bt ? -1 : 1;
    return a.title.localeCompare(b.title, 'ru');
  });

  return {
    date: today,
    dateLabel,
    tasks: dayTasks.slice(0, 5).map((t) => ({
      id: t.id,
      title: String(t.title).slice(0, 120),
      time: t.time ?? '',
      done: !!t.done,
      priority: coachTaskPriority(t),
      kind: 'task',
    })),
    total: dayTasks.length,
    done: dayTasks.filter((t) => t.done).length,
    overdue,
    items: merged.slice(0, 900),
  };
}

/**
 * Строки заметок для виджета: закреплённые сверху, дальше по сроку (ближайший
 * первым, без срока — в конце), затем важность и свежесть — как в списке вкладки.
 * Отдельной функцией — чтобы состав полей можно было проверить тестом: нативная
 * часть (`NotesWidgetProvider`) читает `files` и рисует «📎».
 */
export function notesForWidget(store: CoachNotesStore): NotesWidgetSnapshot {
  // Корзина — не «заметки на сегодня»: в виджете её быть не должно,
  // иначе удалённая заметка продолжает висеть на главном экране.
  const live = store.items.filter((n) => !isCoachNoteDeleted(n));
  const sorted = safe(() => sortCoachNotes(live), []);
  return {
    notes: sorted.slice(0, 5).map((n) => {
      // Заблокированная заметка не светит ни заголовок, ни текст, ни прогресс.
      if (n.locked === true) {
        return { id: n.id, title: '🔒 Заблокировано', done: 0, total: 0, files: 0 };
      }
      const p = noteChecklistProgress(n);
      const files = noteAttachments(n).length;
      return {
        id: n.id,
        // Заметка без текста, но с фото/аудио — это не «Без названия», а файл.
        title: String(n.title || n.body.split('\n')[0] || (files > 0 ? 'Заметка с фото/аудио' : 'Без названия')).slice(
          0,
          90,
        ),
        done: p.done,
        total: p.total,
        files,
      };
    }),
    total: live.length,
    pinned: live.filter((n) => n.pinned).length,
  };
}

function collectNotes() {
  const store = safe(() => readCoachNotes(localStorageRef()), { version: 1 as const, items: [] });
  return notesForWidget(store);
}

function localStorageRef(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Снять отдых завершённой сессии: резервный ключ по sessionId и основной
 * `he_workout_rest_timer_v1` (только если он помечен ЭТОЙ сессией). Иначе после
 * завершения с виджета «Продолжить» новой тренировки поднимал бы чужой отсчёт.
 */
function clearRestState(sessionId: string): void {
  if (!sessionId) return;
  clearRestClock(sessionId);
  try {
    const store = localStorageRef();
    if (!store) return;
    const raw = store.getItem('he_workout_rest_timer_v1');
    if (!raw) return;
    const parsed = JSON.parse(raw) as { sessionId?: unknown } | null;
    if (parsed && parsed.sessionId === sessionId) store.removeItem('he_workout_rest_timer_v1');
  } catch {
    /* битый/недоступный ключ — не критично */
  }
}

/**
 * Зеркало резервного rest-clock в основной ключ `he_workout_rest_timer_v1`:
 * SessionPlayer при открытии читает основной ключ первым, поэтому действия
 * виджета без живого WebView (пауза/возобновление) обязаны обновлять оба.
 */
function mirrorLegacyRestKey(input: {
  sessionId: string;
  remainingSec: number;
  running: boolean;
  timerExIdx: number;
  timerSetIdx?: number;
  totalSec: number;
  restAddSec: number;
  timerMode?: 'timer' | 'stopwatch';
  countUpStartedAt?: number;
  savedAt?: number;
}): void {
  try {
    const store = localStorageRef();
    if (!store) return;
    // Номер подхода живёт только в основном ключе (RestClock его не хранит):
    // без переноса прежнего значения `r` после убитого WebView взял бы отдых
    // первого подхода вместо активного.
    let timerSetIdx = -1;
    if (typeof input.timerSetIdx === 'number' && Number.isFinite(input.timerSetIdx)) {
      const v = Math.trunc(input.timerSetIdx);
      timerSetIdx = v >= -1 && v <= 999 ? v : -1;
    } else {
      try {
        const raw = store.getItem('he_workout_rest_timer_v1');
        const prev = raw ? (JSON.parse(raw) as { sessionId?: unknown; timerSetIdx?: unknown } | null) : null;
        if (
          prev &&
          prev.sessionId === input.sessionId &&
          typeof prev.timerSetIdx === 'number' &&
          Number.isFinite(prev.timerSetIdx)
        ) {
          const v = Math.trunc(prev.timerSetIdx);
          timerSetIdx = v >= -1 && v <= 999 ? v : -1;
        }
      } catch {
        /* битый/недоступный legacy-ключ — пишем как раньше, -1 */
      }
    }
    store.setItem(
      'he_workout_rest_timer_v1',
      JSON.stringify({
        sessionId: input.sessionId,
        remainingSec: Math.max(0, Math.round(Number(input.remainingSec) || 0)),
        running: input.running === true,
        timerExIdx: Number.isFinite(Number(input.timerExIdx)) ? Math.trunc(Number(input.timerExIdx)) : -1,
        timerSetIdx,
        totalSec: Math.max(0, Math.round(Number(input.totalSec) || 0)),
        restAddSec: Math.max(0, Math.round(Number(input.restAddSec) || 0)),
        timerMode: input.timerMode === 'stopwatch' ? 'stopwatch' : 'timer',
        countUpStartedAt: Math.max(0, Math.round(Number(input.countUpStartedAt) || 0)),
        savedAt: Number(input.savedAt) || Date.now(),
      }),
    );
  } catch {
    /* legacy-ключ не критичен */
  }
}

/** Удалить конкретный (последний по умолчанию) подход из сессии для undo с виджета/уведомления. */
function removeSetForUndo(
  session: WorkoutSession,
  opts: { exerciseName?: string; setNumber?: number; queueId?: string },
): { session: WorkoutSession; removed?: { exerciseName: string; setNumber: number } } {
  if (!session || !Array.isArray(session.exercises)) return { session };
  const targetKey = normalizeExerciseName(String(opts.exerciseName || ''));
  const queueId = String(opts.queueId || '').trim();
  const wantedNumber = Number(opts.setNumber);
  let best: { eIdx: number; sIdx: number; order: number; name: string; setNumber: number } | null = null;
  session.exercises.forEach((ex, eIdx) => {
    const nameMatch = !targetKey || normalizeExerciseName(ex.exerciseName) === targetKey;
    (ex.sets || []).forEach((st, sIdx) => {
      if (queueId && st.queueId === queueId) {
        best = { eIdx, sIdx, order: 1e9, name: ex.exerciseName, setNumber: Number(st.setNumber) || sIdx + 1 };
        return;
      }
      if (!nameMatch || queueId) return;
      const sn = Number(st.setNumber) || sIdx + 1;
      if (Number.isFinite(wantedNumber) && wantedNumber > 0 && sn !== wantedNumber) return;
      const order = eIdx * 10_000 + sn;
      if (!best || order >= best.order) {
        best = { eIdx, sIdx, order, name: ex.exerciseName, setNumber: sn };
      }
    });
  });
  if (!best) return { session };
  const picked = best as { eIdx: number; sIdx: number; order: number; name: string; setNumber: number };
  const exercises = session.exercises.map((ex, eIdx) => {
    if (eIdx !== picked.eIdx) return ex;
    const sets = (ex.sets || []).filter((_, sIdx) => sIdx !== picked.sIdx);
    return recomputeExerciseTotals({ ...ex, sets });
  });
  return {
    session: recomputeSessionTotals(session, exercises),
    removed: { exerciseName: picked.name, setNumber: picked.setNumber },
  };
}

/** Прямое (без открытого плеера) изменение отдыха в резервном rest-clock/legacy-ключе. */
function applyRestDeltaStored(sessionId: string, deltaSec: number): boolean {
  const rc = readRestClock(sessionId);
  if (!rc) return false;
  // Секундомер не двигают на ±15: устаревший rest_add из старой очереди не
  // должен превращать его в таймер или менять прошедшие секунды.
  if (rc.timerMode === 'stopwatch') return false;
  const now = Date.now();
  const running = rc.running && rc.endAt > now;
  if (running) {
    const nextEnd = Math.max(now + 500, rc.endAt + deltaSec * 1000);
    writeRestClock({
      sessionId,
      endAt: nextEnd,
      totalSec: Math.max(1, rc.totalSec + deltaSec),
      pausedSec: 0,
      timerExIdx: rc.timerExIdx,
      restAddSec: Math.max(0, rc.restAddSec + deltaSec),
      running: true,
      date: rc.date,
      sourceKind: rc.sourceKind,
      sourceLabel: rc.sourceLabel,
      timerMode: rc.timerMode,
    });
  } else {
    const nextPaused = Math.max(1, rc.pausedSec + deltaSec);
    writeRestClock({
      sessionId,
      endAt: 0,
      totalSec: Math.max(1, rc.totalSec + deltaSec),
      pausedSec: nextPaused,
      timerExIdx: rc.timerExIdx,
      restAddSec: Math.max(0, rc.restAddSec + deltaSec),
      running: false,
      date: rc.date,
      sourceKind: rc.sourceKind,
      sourceLabel: rc.sourceLabel,
      timerMode: rc.timerMode,
    });
  }
  try {
    const store = localStorageRef();
    if (store) {
      const raw = store.getItem('he_workout_rest_timer_v1');
      if (raw) {
        const t = JSON.parse(raw) as Record<string, unknown>;
        if (t && (!t.sessionId || t.sessionId === sessionId)) {
          const remaining = Number(t.remainingSec) || 0;
          const nextRemaining = Math.max(0, remaining + deltaSec);
          t.remainingSec = nextRemaining;
          t.totalSec = Math.max(1, (Number(t.totalSec) || remaining) + deltaSec);
          t.restAddSec = Math.max(0, (Number(t.restAddSec) || 0) + deltaSec);
          if (t.running && typeof t.savedAt === 'number') {
            t.savedAt = Date.now() - Math.max(0, nextRemaining) * 1000;
          }
          t.savedAt = Date.now();
          store.setItem('he_workout_rest_timer_v1', JSON.stringify(t));
        }
      }
    }
  } catch {
    /* legacy-ключ не критичен */
  }
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// План тренировки дня (виджет «Проведение»)
// ═══════════════════════════════════════════════════════════════════════════

/** Один подход плана: вес/повторы/RIR из `targetSets` движка PL. */
interface PlanSetTarget {
  weight: number;
  reps: number;
  /** RIR, только если он назначен в плане: `null` — «не назначали», а не 0. */
  rir: number | null;
}

interface PlanExercise {
  name: string;
  muscleGroup: string;
  /** Дыхание: пустой массив — «по самочувствию». */
  sets: PlanSetTarget[];
  restSec: number;
}

/**
 * Разрешённый план дня: что делать сегодня.
 *
 * День плана выбирает единый движок `pickPlanDayIndex`: при наличии
 * `he_pl_runtime.startDate` это N-й тренировочный день от старта плана, без
 * якоря (старые записи) — прежняя позиция дня недели, а без графика — ротация
 * по числу сессий на этой неделе.
 */
export interface ResolvedWorkoutPlan {
  dayIndex: number;
  label: string;
  focus: string;
  week: number;
  exercises: PlanExercise[];
  plannedSets: number;
  /** Сколько дней в плане (длина всего цикла; недельную цель даёт график профиля). */
  planDays: number;
}

/**
 * Тренировочные дни недели (Пн..Вс) — тонкая обёртка над единым движком
 * `training-day.engine` (имя сохранено: его импортирует widget-bridge.test).
 */
export const trainingWeekdays: (training: any) => boolean[] = weeklyTrainingDays;

/** Строка плана для одного упражнения: «4×8 · 80 кг · RIR 2» (в единицах профиля). */
export function formatPlanLine(ex: PlanExercise, units: ProfileUnits = 'metric'): string {
  if (!ex.sets.length) return 'по самочувствию';
  const reps = [...new Set(ex.sets.map((s) => s.reps))].filter((r) => r > 0);
  const weights = [...new Set(ex.sets.map((s) => s.weight))].filter((w) => w > 0);
  // RIR печатаем только когда он назначен и одинаков во всех подходах: набор,
  // где RIR никто не задавал, — не повод выводить «RIR 2» (календарь тоже
  // правило «без RIR нет RPE» соблюдает).
  const rir = ex.sets[0].rir;
  const sameRir = rir !== null && ex.sets.every((s) => s.rir === rir);
  const parts = [`${ex.sets.length}×${reps.length ? reps.join('/') : '—'}`];
  const unit = weightUnitLabel(units);
  if (weights.length === 1) parts.push(`${weightNumber(weights[0], units)} ${unit}`);
  else if (weights.length > 1) {
    parts.push(`${weightNumber(Math.min(...weights), units)}–${weightNumber(Math.max(...weights), units)} ${unit}`);
  }
  if (sameRir) parts.push(`RIR ${rir}`);
  return parts.join(' · ');
}

function planExerciseFromRuntime(raw: any): PlanExercise {
  const sets = Array.isArray(raw?.targetSets) ? raw.targetSets : [];
  return {
    name: String(raw?.name ?? raw?.exerciseName ?? 'Упражнение').slice(0, 60),
    muscleGroup: String(raw?.muscleGroup ?? raw?.pattern ?? ''),
    // Тот же предохранитель 40, что у списка упражнений снапшота: план на 21–40
    // подходов плеер выполняет целиком, и виджет не должен резать его сильнее.
    sets: sets.slice(0, WORKOUT_WIDGET_SAFETY_CAP).map((s: any) => {
      const rirRaw = Number(s?.rir);
      // Пустой/нечисловой RIR — null: план RIR не назначал, выдумывать 2 нельзя.
      const rirGiven = s?.rir !== null && s?.rir !== undefined && s?.rir !== '' && Number.isFinite(rirRaw);
      return {
        weight: Math.max(0, Number(s?.weight) || 0),
        reps: Math.max(0, Math.min(100, Math.round(Number(s?.reps) || 0))),
        // RIR — шкала 0…10 (RPE = 10 − RIR), как в календаре: `rir: 15` в плане
        // не должен печататься в виджете как «RIR 15» при «RIR 10 / RPE 0» в календаре.
        rir: rirGiven ? Math.max(0, Math.min(10, Math.round(rirRaw))) : null,
      };
    }),
    restSec: Math.max(0, Math.min(600, Math.round(Number(raw?.restSec ?? raw?.rest) || 0))) || 90,
  };
}

/** Сессия без активности дольше суток не считается живой на виджетах. */
const LIVE_SESSION_MAX_AGE_MS = 24 * 60 * 60_000;
function isFreshLiveSession(session: { savedAt?: number; date?: string } | null | undefined): boolean {
  if (!session) return false;
  const savedAt = Number(session.savedAt) || 0;
  if (savedAt > 0) return Date.now() - savedAt <= LIVE_SESSION_MAX_AGE_MS;
  // Старый формат без savedAt: доверяем только сегодняшней/вчерашней дате.
  return !!session.date && session.date >= addDaysIso(todayLocalISO(), -1);
}

/**
 * Временные границы сохранённой записи дня для выбора «позднего» подхода.
 * `anchor` — конец тренировки; `start` — её начало (0, если неизвестно).
 * Импортированная запись без интервала (`00:00–00:00`, `durationMin 0`) времени
 * не несёт: якорь неизвестен, иначе туда «прилипали» бы любые ночные подходы.
 * Метка последнего виджет-подхода — только когда в записи вообще нет времени
 * (старый формат): иначе каждый дописанный подход сдвигал бы окно вперёд и вся
 * тренировка дня уезжала в одну запись.
 */
function journalTimeRef(saved: WorkoutSession, itemDay: string): { anchor: number; start: number } {
  const start = sessionStartMs({ date: itemDay, startTime: saved.startTime });
  const end = sessionStartMs({ date: itemDay, startTime: saved.endTime });
  if (start > 0 && end === start && !(Number(saved.durationMin) > 0)) return { anchor: 0, start };
  // endTime раньше startTime — переход через полночь: такой записи здесь быть не может
  // (её дата была бы «вчера» и элемент ушёл бы в retro-путь), якорь не берём.
  if (end > 0 && (start === 0 || end >= start)) return { anchor: end, start };
  if (start > 0) return { anchor: start, start };
  let lastSourceTs = 0;
  for (const ex of saved.exercises || []) {
    for (const set of ex.sets || []) {
      const ts = Number(set.sourceTs) || 0;
      if (ts > lastSourceTs) lastSourceTs = ts;
    }
  }
  return { anchor: lastSourceTs, start: 0 };
}

/** Длительность записи для повторного сохранения: своя, иначе из интервала (импорт/старый формат). */
function journalDurationMin(saved: WorkoutSession, itemDay: string): number {
  const stored = Math.max(0, Number(saved.durationMin) || 0);
  if (stored > 0) return stored;
  const start = sessionStartMs({ date: itemDay, startTime: saved.startTime });
  const end = sessionStartMs({ date: itemDay, startTime: saved.endTime });
  return start > 0 && end >= start ? Math.round((end - start) / 60_000) : 0;
}

/** «Забытый» подход сразу после тренировки дописывается в неё, а не в новую сессию. */
const LATE_SET_JOIN_WINDOW_MS = 2 * 60 * 60_000;

/**
 * Подход относится к записи: не раньше её старта и не позже конца окна.
 * `refTs < anchor` (подход записан, пока тренировка шла) — допустимо.
 */
function fitsJournalWindow(ref: { anchor: number; start: number }, refTs: number): boolean {
  if (ref.anchor <= 0) return false;
  if (ref.start > 0 && refTs < ref.start) return false;
  return refTs - ref.anchor <= LATE_SET_JOIN_WINDOW_MS;
}

/** Ближайшая по времени запись из кандидатов; неизвестное время проигрывает известному. */
function nearestJournal(
  candidates: Array<{ saved: WorkoutSession; anchor: number }>,
  refTs: number,
): WorkoutSession | null {
  if (candidates.length === 0) return null;
  let picked: WorkoutSession | null = null;
  let pickedDelta = Number.POSITIVE_INFINITY;
  let pickedKnown = false;
  for (const { saved, anchor } of candidates) {
    const known = anchor > 0;
    const delta = known ? Math.abs(anchor - refTs) : Number.POSITIVE_INFINITY;
    if ((known && !pickedKnown) || (known === pickedKnown && delta <= pickedDelta)) {
      picked = saved;
      pickedDelta = delta;
      pickedKnown = known;
    }
  }
  return picked;
}

/**
 * Запись дня для позднего подхода. Правило:
 * 1) тренировка того же дня, в окне `LATE_SET_JOIN_WINDOW_MS` после её конца (и не
 *    раньше старта) — подход дописывается в неё, даже если упражнения в записи ещё
 *    нет: один «забытый» подход не должен рождать отдельную тренировку из сета;
 * 2) иначе — запись дня, где это упражнение уже есть, но только если её время
 *    неизвестно или тоже попадает в окно: иначе это уже другая тренировка дня;
 * 3) иначе — новый черновик.
 * Из нескольких подходящих записей берём ближайшую по времени, а не первую в списке.
 *
 * @internal Экспортирован для тестов политики «поздний подход → запись дня».
 */
export function pickDayJournalForSet(
  sessions: WorkoutSession[],
  itemDay: string,
  exerciseName: string,
  itemTs: number,
): WorkoutSession | null {
  const daySessions = sessions
    .filter((saved) => saved.date === itemDay)
    .map((saved) => ({ saved, ...journalTimeRef(saved, itemDay) }));
  if (daySessions.length === 0) return null;
  const refTs = Number(itemTs) > 0 ? Number(itemTs) : Date.now();
  const near = daySessions.filter(({ anchor, start }) => fitsJournalWindow({ anchor, start }, refTs));
  if (near.length > 0) return nearestJournal(near, refTs);
  const target = normalizeExerciseName(exerciseName);
  const withExercise = daySessions.filter(
    ({ saved, anchor, start }) =>
      (saved.exercises || []).some((ex) => normalizeExerciseName(ex.exerciseName) === target) &&
      (anchor <= 0 || fitsJournalWindow({ anchor, start }, refTs)),
  );
  return nearestJournal(withExercise, refTs);
}

/** Прочитать `he_pl_runtime` и разрешить план на дату. */
export function resolveWorkoutPlan(
  dateIso = todayLocalISO(),
  preferredDayIndex?: number | null,
): ResolvedWorkoutPlan | null {
  const runtime = safe<{ days?: any[]; focus?: string; week?: number; startDate?: string } | null>(
    () => JSON.parse(localStorageRef()?.getItem('he_pl_runtime') ?? 'null'),
    null,
  );
  // Слот плана = элемент массива, как у плеера, календаря и календаря виджета:
  // пустой день (пик-неделя, «отдых») раньше выпадал из `days` только здесь, и
  // индекс дня у виджета расходился с плеером на том же payload.
  const days = Array.isArray(runtime?.days) ? runtime!.days.filter((d: any) => Array.isArray(d?.exercises)) : [];
  if (!days.length) return null;

  const training = safe(() => (getProfile() as any)?.settings?.training, null as any);
  // День плана — из единого движка: с якорем `startDate` это N-й тренировочный
  // день плана (дни 4–5 при 3 тренировках в неделю больше не недостижимы),
  // без якоря — прежняя позиция дня недели/ротация по сессиям недели.
  // Сессии недели — по датам Пн–Вс: у записей плеера/виджета `weekNumber` — номер
  // недели ПЛАНА (1..N), поэтому поиск по ISO-номеру всегда давал 0 и ротация без
  // якоря застревала на первом дне плана.
  const sessionsThisWeek = safe(() => getSessionsInWeek(dateIso).length, 0);
  const engineDayIndex = pickPlanDayIndex({
    iso: dateIso,
    training,
    planDays: days.length,
    startDate: runtime?.startDate,
    sessionsThisWeek,
    planDayOfWeeks: days.map((day: any) => day?.dayOfWeek),
  });
  // Явный выбор дня в приложении (сегодня) важнее расчёта движка — иначе виджет
  // начинал/показывал не тот день, который пользователь выбрал в плеере. Нет
  // выбора на эту дату — остаётся engineDayIndex (прежнее поведение).
  // `preferredDayIndex` — день ЖИВОЙ сессии: пока тренировка идёт, виджет обязан
  // показывать/писать её день, даже если в карточке успели выбрать другой.
  const dayIndex =
    preferredDayIndex != null && Number.isFinite(Number(preferredDayIndex))
      ? Math.max(0, Math.min(days.length - 1, Math.trunc(Number(preferredDayIndex))))
      : planDayWithSelection(dateIso, days.length, engineDayIndex);
  const day = planDayAt(days, dayIndex);
  const exercises: PlanExercise[] = (day.exercises as any[])
    .slice(0, WORKOUT_WIDGET_SAFETY_CAP)
    .map(planExerciseFromRuntime);
  // 🌅 Утренний чек-ин готовности меняет ТОЛЬКО свою дату — ровно как плеер
  // (`SessionPlayer` применяет `applyReadinessToDay` к `day.exercises`). Без этого
  // виджет показывал объём/RIR/вес плана, а не скорректированные на сегодня, и
  // «＋» подставлял предписание, которого атлет в зале не видел. Для чужой даты
  // `readPLCheckin` вернёт null (вчерашний чек-ин не действует), зелёная зона —
  // identity, поэтому план остаётся прежним.
  let finalExercises = exercises;
  const readiness = safe(() => readPLCheckin(localStorageRef(), dateIso), null);
  if (readiness && readiness.verdict.level !== 'green') {
    // Движок работает по форме `{ targetSets }`, а виджет хранит `sets`: туда и
    // обратно. `rir: null` («не назначали») для движка — базовый RIR 2 (как в
    // плеере), но обратно в план возвращаем `null`, а не 2 + rirShift: иначе
    // виджет печатал бы «RIR 3/4» там, где RIR не назначался (инвариант «без RIR
    // нет RPE»). `adjustSetsForReadiness` урезает подходы С КОНЦА, поэтому
    // выходной сет k соответствует исходному k.
    const hadRirByExercise = exercises.map((ex) =>
      ex.sets.map((s) => typeof s.rir === 'number' && Number.isFinite(s.rir)),
    );
    const withTargetSets = exercises.map((ex, exIdx) => ({
      ...ex,
      targetSets: ex.sets.map((s, setIdx) => ({
        weight: s.weight,
        reps: s.reps,
        // `rir: null` («не назначали») → базовый RIR 2 для движка, без `as number`.
        rir: hadRirByExercise[exIdx][setIdx] ? planRirNumber(s.rir) : 2,
      })),
    }));
    finalExercises = applyReadinessToDay(withTargetSets, readiness.verdict).map((ex, exIdx) => {
      const hadRir = hadRirByExercise[exIdx] ?? [];
      return {
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        restSec: ex.restSec,
        sets: ex.targetSets.map((s, setIdx) => ({
          weight: s.weight,
          reps: s.reps,
          rir: hadRir[setIdx] ? s.rir : null,
        })),
      };
    });
  }
  return {
    dayIndex,
    label: String(day.label || runtime?.focus || 'Тренировка').slice(0, 60),
    focus: String(runtime?.focus || day.label || 'Тренировка'),
    week: Math.max(1, Math.round(Number(runtime?.week) || 1)),
    exercises: finalExercises,
    plannedSets: finalExercises.reduce((s, e) => s + e.sets.length, 0),
    planDays: days.length,
  };
}

/**
 * День плана, который реально выполняется в живой сессии.
 *
 * `ActiveSession` не хранит индекс дня (он появляется только в плеере), поэтому
 * сопоставляем по составу упражнений: день с максимальным числом совпадений имён.
 * Нужен, чтобы виджет не переключался на другой день, пока тренировка идёт, —
 * иначе «＋» в строке дня 2 писал бы упражнение дня 1.
 */
function livePlanDayIndexFor(active: WorkoutSession | null): number | null {
  if (!active || !Array.isArray(active.exercises) || active.exercises.length === 0) return null;
  const runtime = safe<{ days?: any[]; startDate?: string } | null>(
    () => JSON.parse(localStorageRef()?.getItem('he_pl_runtime') ?? 'null'),
    null,
  );
  const days = Array.isArray(runtime?.days) ? runtime!.days.filter((d: any) => Array.isArray(d?.exercises)) : [];
  if (!days.length) return null;
  // Плеер при старте фиксирует точный день сессии. Совпадение имён — только
  // фолбэк (на full-body планах одинаковые движения угадывают чужой день),
  // поэтому сверяем sessionId и дату: запись от другой/вчерашней сессии не наша.
  const stored = safe(() => readActivePlanDay(active.sessionId), null);
  const currentAnchor =
    typeof runtime?.startDate === 'string' && isIsoDate(runtime.startDate.slice(0, 10))
      ? runtime.startDate.slice(0, 10)
      : '';
  // Отпечаток плана: пересобрали/переставили дни — старый индекс уже не тот,
  // откатываемся на сопоставление по упражнениям. Пустой отпечаток — старая запись.
  const planStillSame =
    !stored?.planDays || stored.planDays === days.length
      ? !stored?.planAnchor || (!!currentAnchor && stored.planAnchor === currentAnchor)
      : false;
  if (
    stored &&
    planStillSame &&
    stored.dayIndex < days.length &&
    (stored.date === active.date || stored.date === todayLocalISO())
  ) {
    return stored.dayIndex;
  }
  const norm = (value: unknown): string =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  const names = new Set(active.exercises.map((e) => norm(e.exerciseName)).filter(Boolean));
  // Заменённое упражнение в плане называется иначе: добавляем плановые имена из
  // `swaps.from`, иначе день живой сессии «не узнавался» и виджет показывал чужой.
  // Array.isArray: битый JSON (`swaps: {}`) не должен ронять resolve через safe().
  for (const sw of Array.isArray(active.swaps) ? active.swaps : []) {
    const from = norm(sw?.from);
    if (from) names.add(from);
  }
  if (!names.size) return null;
  let best: number | null = null;
  let bestScore = 0;
  days.forEach((day, i) => {
    const exercises = Array.isArray(day?.exercises) ? day.exercises : [];
    const score = exercises.reduce((sum: number, e: any) => sum + (names.has(norm(e?.name)) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return bestScore > 0 ? best : null;
}

/** План дня живой сессии (иначе — обычный resolveWorkoutPlan на дату). */
export function resolveWorkoutPlanForSession(
  dateIso: string,
  active: WorkoutSession | null,
): ResolvedWorkoutPlan | null {
  return resolveWorkoutPlan(dateIso, livePlanDayIndexFor(active));
}

function planExerciseToSessionExercise(ex: PlanExercise) {
  return {
    id: ex.name,
    name: ex.name,
    pattern: ex.muscleGroup,
    muscleGroup: ex.muscleGroup,
  };
}

/** Живая сессия из плана: все упражнения дня уже внутри (подходов ещё нет). */
function sessionFromPlan(plan: ResolvedWorkoutPlan | null, startedAtMs?: number): WorkoutSession {
  let session = startSession(plan?.label || 'Тренировка', plan?.week || 1);
  // Старт с виджета: дата/время — из метки элемента, а не момента открытия app.
  if (Number.isFinite(Number(startedAtMs)) && Number(startedAtMs) > 0) {
    const d = new Date(Number(startedAtMs));
    session = {
      ...session,
      date: localIsoDate(d),
      startTime: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    };
  }
  for (const ex of plan?.exercises ?? []) {
    session = addExerciseToSession(session, planExerciseToSessionExercise(ex));
  }
  return session;
}

/** Сообщение в приложение: виджет не рисует свои toast'ы. */
function notifyWidgetNotice(text: string): void {
  try {
    window.dispatchEvent(new CustomEvent('he-widget-notice', { detail: { text } }));
  } catch {
    /* noop */
  }
}

/**
 * Старт сессии с виджета: явный старт пишется даже без подходов, часы — от реального
 * тапа (иначе финиш в том же дренаже даёт 0 минут). `null` — запись не легла.
 */
function startWidgetSession(plan: ResolvedWorkoutPlan | null, ts: number): WorkoutSession | null {
  const requested = Number(ts) > 0 ? Number(ts) : Date.now();
  // Элемент мог пролежать в очереди до следующего дня: дату/время старта берём из
  // метки, только если это сегодня. Иначе старт «сейчас» — иначе тренировка уехала бы
  // во вчерашнюю дату, а сегодняшний план закрепился бы за прошлым днём.
  const startedAt = isoFromTs(requested) === todayLocalISO() ? requested : Date.now();
  let started = sessionFromPlan(plan, startedAt);
  // `startSession` берёт `Date.now()`: в том же тике (после архива) id мог бы совпасть
  // с уже записанной сессией — тогда finish/дописывание попали бы не в ту запись.
  const taken = new Set<string>(loadSessions().map((saved) => saved.sessionId));
  const live = loadActiveSession();
  if (live) taken.add(live.sessionId);
  if (taken.has(started.sessionId)) {
    started = { ...started, sessionId: `${started.sessionId}_${Math.random().toString(36).slice(2, 7)}` };
  }
  if (!saveActiveSession(started, plan?.plannedSets, { allowEmpty: true })) return null;
  if (plan) writeActivePlanDay(started.sessionId, plan.dayIndex, started.date);
  writeSessionClock({
    sessionId: started.sessionId,
    baseSec: 0,
    runningSince: startedAt,
    paused: false,
    date: started.date,
  });
  return started;
}

/** Начало сессии (date+startTime, локально) в ms; 0 — битые поля. */
function sessionStartMs(session: { date?: string; startTime?: string }): number {
  const [y, m, d] = String(session?.date || '')
    .split('-')
    .map(Number);
  const [hh, mm] = String(session?.startTime || '')
    .split(':')
    .map(Number);
  if (![y, m, d, hh, mm].every((n) => Number.isFinite(n))) return 0;
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

/** Дополнить сессию упражнениями плана, которых в ней ещё нет. */
function ensurePlanExercises(session: WorkoutSession, plan: ResolvedWorkoutPlan | null): WorkoutSession {
  if (!plan) return session;
  // Заменённое упражнение плана не возвращаем: иначе после старта/подхода с
  // виджета в сессии появятся и замена, и старая плановая строка (0 подходов).
  const swappedFrom = new Set(
    (Array.isArray(session.swaps) ? session.swaps : []).map((sw) => sw?.from).filter((n): n is string => !!n),
  );
  let next = session;
  for (const ex of plan.exercises) {
    if (swappedFrom.has(ex.name)) continue;
    if (!next.exercises.some((e) => e.exerciseName === ex.name)) {
      next = addExerciseToSession(next, planExerciseToSessionExercise(ex));
    }
  }
  return next;
}

/**
 * Предохранитель размера снапшота «Проведение»: строки на виджете скроллятся
 * (RemoteViewsService), поэтому лимита «5 строк» больше нет, но 40 упражнений —
 * верх, чтобы SharedPreferences и RemoteViews не росли без предела.
 */
const WORKOUT_WIDGET_SAFETY_CAP = 40;

/**
 * Названия ВСЕХ дней рантайм-плана в порядке индексов — для пикера дня на
 * виджете. Пустая строка допустима (у дня нет подписи → нативная часть рисует
 * «День N»). План битый/отсутствует — пустой массив, снапшот не падает.
 */
function collectDayLabels(): string[] {
  const runtime = safe<PlRuntimeLike | null>(() => readPlRuntime(), null);
  const rawDays = runtime?.days;
  // Тот же фильтр, что в `resolveWorkoutPlan`: индекс label'а обязан совпадать с
  // `dayIndex`/`planDays` (иначе пустой/битый день сдвигал подписи в пикере).
  const days: unknown[] = Array.isArray(rawDays)
    ? (rawDays as unknown[]).filter((d) => Array.isArray((d as { exercises?: unknown } | null)?.exercises))
    : [];
  // Лимит подписей — 200: 12-недельный BB-цикл бывает 48 дней, а годовой — больше;
  // пикер идёт окном вокруг текущего, названия не должны теряться после 64-го дня.
  return days.slice(0, 200).map((day) => {
    const label = (day as { label?: unknown } | null | undefined)?.label;
    return typeof label === 'string' ? label.slice(0, 40) : '';
  });
}

/**
 * Снапшот виджета «Проведение тренировки»: упражнения назначенной сессии.
 * Приоритет — живая сессия; иначе план дня с нулевым прогрессом.
 */
export function collectWorkout(): WorkoutWidgetSnapshot {
  const today = todayLocalISO();
  const units = getProfileUnits();
  const activeRaw = safe(() => loadActiveSession(), null);
  // «Идёт» — ровно то, что видит домашняя карточка: брошенный вчерашний старт без
  // подходов там не живой, и виджет не должен держать «● Идёт» и «+ Сет» сутки
  // (снимался бы только новым стартом). Одна норма через summarizeActiveSession.
  const active =
    activeRaw && isFreshLiveSession(activeRaw) && safe(() => summarizeActiveSession(activeRaw), null)
      ? activeRaw
      : null;
  // Пока сессия жива, день — её: выбор в карточке/расчёт не должны переключать
  // строки под идущей тренировкой.
  const plan = safe(() => (active ? resolveWorkoutPlanForSession(today, active) : resolveWorkoutPlan(today)), null);
  const exercises: WorkoutWidgetExercise[] = [];
  const seen = new Set<string>();
  // Замены упражнений в живой сессии: плановая строка устарела (тренажёр занят —
  // взяли другое движение). Пропускаем её, а фактическое имя придёт вторым циклом
  // по `active.exercises`; в подписи плана у такой строки — «заменено».
  const swaps = active && Array.isArray(active.swaps) ? active.swaps.filter((sw) => !!sw && !!sw.from && !!sw.to) : [];
  const swappedToNames = new Set(swaps.map((sw) => sw.to));
  const replacedPlanNames = new Set(
    swaps.filter((sw) => (active?.exercises || []).some((e) => e.exerciseName === sw.to)).map((sw) => sw.from),
  );

  const pushExercise = (
    planEx: PlanExercise | null,
    sessionEx: WorkoutSession['exercises'][number] | null,
    replaced = false,
  ) => {
    const name = String(planEx?.name ?? sessionEx?.exerciseName ?? 'Упражнение').slice(0, 60);
    if (seen.has(name)) return;
    seen.add(name);
    const sets = [...(sessionEx?.sets ?? [])].sort((a, b) => Number(a.setNumber) - Number(b.setNumber));
    const last = sets.length ? sets[sets.length - 1] : null;
    const planSets = planEx?.sets ?? [];
    const firstTarget = planSets[0] ?? null;
    const bodyweight = isBodyweightExercise({ name });
    // RIR — только назначенный (шкала 0…10, RPE = 10 − RIR): живой подход важнее
    // плана, а «нигде не назначали» — null, не выдуманный 0 (0 значит «до отказа»).
    // У подхода без введённого RIR `rir` — 0-заполнитель и метка `rirMissing`.
    let snapshotRir: number | null;
    if (last) {
      snapshotRir = last.rirMissing === true ? null : Math.max(0, Math.min(10, Math.round(Number(last.rir) || 0)));
    } else {
      const planRir = firstTarget?.rir;
      snapshotRir =
        typeof planRir === 'number' && Number.isFinite(planRir) ? Math.max(0, Math.min(10, Math.round(planRir))) : null;
    }
    const loggedNumbers = new Set(sets.map((st) => Number(st.setNumber)));
    const maxSetNumber = sets.reduce((m, st) => Math.max(m, Number(st.setNumber) || 0), 0);
    // Следующая цель: первый незаписанный плановый подход; если план исчерпан —
    // повтор последнего факта как внеплановый подход (extra) для one-tap «✓».
    let nextSet: WorkoutWidgetExercise['nextSet'] = null;
    const nextPlanIdx = planSets.findIndex((_, i) => !loggedNumbers.has(i + 1));
    if (nextPlanIdx >= 0) {
      const t = planSets[nextPlanIdx];
      nextSet = {
        weight: Math.max(0, Number(t.weight) || 0),
        reps: Math.max(0, Math.round(Number(t.reps) || 0)),
        rir: t.rir == null ? null : Math.max(0, Math.min(10, Math.round(Number(t.rir)))),
        setNumber: nextPlanIdx + 1,
        total: Math.max(planSets.length, sets.length, 1),
      };
    } else if ((active || planEx) && (last || firstTarget)) {
      const repeatWeight = Math.max(0, Number(last?.weightKg ?? firstTarget?.weight ?? 0));
      const repeatReps = Math.max(0, Math.round(Number(last?.reps ?? firstTarget?.reps ?? 0)));
      if (repeatWeight > 0 || bodyweight) {
        nextSet = {
          weight: Math.round(repeatWeight * 10) / 10,
          reps: repeatReps,
          rir: last
            ? last.rirMissing === true
              ? null
              : Math.max(0, Math.min(10, Math.round(Number(last.rir) || 0)))
            : snapshotRir,
          setNumber: Math.max(maxSetNumber, planSets.length) + 1,
          total: Math.max(planSets.length, sets.length, 1),
          extra: true,
        };
      }
    }
    const roundedLast = last
      ? {
          weight: Math.max(0, Math.round(Number(last.weightKg) * 10) / 10),
          reps: Math.max(0, Math.round(Number(last.reps) || 0)),
          rir: last.rirMissing === true ? null : Math.max(0, Math.min(10, Math.round(Number(last.rir) || 0))),
          ...(last.setType ? { setType: last.setType } : {}),
        }
      : null;
    exercises.push({
      name,
      plan: replaced ? 'заменено' : planEx ? formatPlanLine(planEx, units) : 'вне плана',
      done: sets.length,
      planned: planEx?.sets.length ?? sets.length,
      // Вес — до 0.1 кг: гантели/блины 12.5 не должны превращаться в 13 ещё в снапшоте.
      weight: Math.max(0, Math.round(Number(last?.weightKg ?? firstTarget?.weight ?? 0) * 10) / 10),
      reps: Math.max(0, Math.round(Number(last?.reps ?? firstTarget?.reps ?? 0))),
      rir: snapshotRir,
      restSec: planEx?.restSec ?? 90,
      // Свой вес (подтягивания/брусья): нативный «＋» по флагу разрешает 0 кг.
      bodyweight,
      ...(roundedLast ? { lastSet: roundedLast } : {}),
      ...(nextSet ? { nextSet } : {}),
      ...(Math.max(0, sets.length - planSets.length) > 0 ? { extra: Math.max(0, sets.length - planSets.length) } : {}),
    });
  };

  for (const planEx of plan?.exercises ?? []) {
    if (replacedPlanNames.has(planEx.name)) continue;
    const sessionEx = active?.exercises.find((e) => e.exerciseName === planEx.name) ?? null;
    pushExercise(planEx, sessionEx);
  }
  for (const sessionEx of active?.exercises ?? []) {
    pushExercise(null, sessionEx, swappedToNames.has(sessionEx.exerciseName));
  }

  const setsDone = Math.max(0, Number(active?.totalSets) || 0);
  const setsPlanned = Math.max(plan?.plannedSets ?? 0, Number(active?.plannedSetsTotal) || 0, setsDone);
  const volumeKg = Math.max(0, Math.round(Number(active?.totalVolume) || 0));
  const progress =
    setsPlanned > 0 ? Math.max(0, Math.min(100, Math.round((setsDone / setsPlanned) * 100))) : setsDone > 0 ? 100 : 0;

  const cappedExercises = exercises.slice(0, WORKOUT_WIDGET_SAFETY_CAP);
  // Текущее упражнение: первое, где остались незаписанные/следующие подходы;
  // если всё закрыто — первое упражнение (для extra-подхода).
  let currentIdx = -1;
  for (let i = 0; i < cappedExercises.length; i += 1) {
    const ex = cappedExercises[i];
    if (ex.nextSet && (ex.done < ex.planned || ex.nextSet.extra || !ex.planned)) {
      currentIdx = i;
      break;
    }
  }
  if (currentIdx < 0) currentIdx = cappedExercises.findIndex((ex) => !!ex.nextSet);
  if (currentIdx >= 0 && cappedExercises[currentIdx]) cappedExercises[currentIdx].isNext = true;
  const nextExerciseName =
    currentIdx >= 0 ? cappedExercises.slice(currentIdx + 1).find((ex) => !!ex.nextSet)?.name || '' : '';

  const live = !!active;
  const titleBase = plan?.label || active?.focus || 'Тренировка';
  const title = live ? `● ${titleBase}` : titleBase;
  const subtitle =
    !plan && !active
      ? 'План не найден — откройте Тренировку'
      : live
        ? `${setsDone}/${setsPlanned} подх. · ${formatTonnage(volumeKg, units)}`
        : `${exercises.length} упр. · ${ruCount(setsPlanned, RU_APPROACHES)}`;

  const gymProfile = safe(() => activeGymProfile(), null);
  const curEx = currentIdx >= 0 ? cappedExercises[currentIdx] : null;
  let current: WorkoutWidgetCurrent | null = null;
  if (curEx && curEx.nextSet) {
    const ns = curEx.nextSet;
    current = {
      exerciseIndex: currentIdx,
      exerciseName: curEx.name,
      setNumber: ns.setNumber,
      setTotal: Math.max(ns.total, ns.setNumber),
      targetWeight: Math.max(0, Number(ns.weight) || 0),
      targetReps: Math.max(0, Number(ns.reps) || 0),
      targetRir: ns.rir == null ? null : Math.max(0, Math.min(10, Math.round(Number(ns.rir)))),
      ...(curEx.lastSet
        ? {
            prevWeight: curEx.lastSet.weight,
            prevReps: curEx.lastSet.reps,
            prevRir: curEx.lastSet.rir,
          }
        : {}),
      nextExerciseName,
      weightStep: safe(() => weightStepForExercise(curEx.name, gymProfile), 2.5),
    };
  }

  // Отдых живой сессии — из единого rest-clock (SessionPlayer пишет его на переходах).
  let rest: WorkoutWidgetRest | null = null;
  if (active) {
    const rc = safe(() => readRestClock(active.sessionId), null);
    if (rc) {
      const now = Date.now();
      if (rc.timerMode === 'stopwatch') {
        const running = rc.running;
        // Пауза секундомера в первую секунду — валидное состояние (elapsed=0),
        // поэтому смотрим и на начатое время, а не только на pausedSec > 0.
        const paused = !running && rc.timerExIdx >= 0 && (rc.pausedSec > 0 || Number(rc.countUpStartedAt) > 0);
        if (running || paused) {
          const countUpStartedAt = Number(rc.countUpStartedAt);
          const started =
            Number.isFinite(countUpStartedAt) && countUpStartedAt > 0
              ? countUpStartedAt
              : rc.savedAt > 0
                ? rc.savedAt
                : now;
          const elapsedSec = paused
            ? Math.max(0, Math.round(rc.pausedSec))
            : Math.max(0, Math.floor((now - started) / 1000));
          const restExName =
            active.exercises?.[rc.timerExIdx]?.exerciseName ||
            plan?.exercises?.[rc.timerExIdx]?.name ||
            curEx?.name ||
            '';
          const rawLabel = (rc.sourceLabel || '').trim();
          const staleTimerLabel = /^(План|Пресет|Свой|Упражнение)(\s*·|$)/.test(rawLabel);
          rest = {
            active: true,
            running,
            endAtMs: 0,
            totalSec: 0,
            remainingSec: 0,
            ...(paused ? { pausedSec: elapsedSec } : {}),
            countUp: true,
            countUpStartedAtMs: running ? started : 0,
            elapsedSec,
            source: rc.sourceKind ?? 'plan',
            sourceLabel: rawLabel && !staleTimerLabel ? rawLabel : 'Секундомер',
            exerciseIndex: rc.timerExIdx,
            exerciseName: restExName,
            nextLabel: current ? formatSetReps(current.targetWeight, current.targetReps, units) : '',
          };
        }
      } else {
        const running = rc.running && rc.endAt > now;
        const paused = !running && rc.pausedSec > 0;
        if (running || paused || rc.totalSec > 0) {
          const remainingSec = running
            ? Math.max(0, Math.ceil((rc.endAt - now) / 1000))
            : Math.max(0, Math.round(rc.pausedSec));
          const restExName =
            active.exercises?.[rc.timerExIdx]?.exerciseName ||
            plan?.exercises?.[rc.timerExIdx]?.name ||
            curEx?.name ||
            '';
          const kind = rc.sourceKind ?? 'plan';
          const label =
            rc.sourceLabel ||
            (kind === 'custom'
              ? `Свой · ${rc.totalSec} с`
              : kind === 'preset'
                ? `Пресет · ${rc.totalSec} с`
                : kind === 'exercise'
                  ? `Упражнение · ${rc.totalSec} с`
                  : `План · ${rc.totalSec} с`);
          rest = {
            active: running || paused,
            running,
            endAtMs: running ? rc.endAt : 0,
            totalSec: Math.max(0, rc.totalSec || remainingSec),
            remainingSec,
            ...(paused ? { pausedSec: Math.max(0, Math.round(rc.pausedSec)) } : {}),
            source: kind,
            sourceLabel: label,
            exerciseIndex: rc.timerExIdx,
            exerciseName: restExName,
            nextLabel: current ? formatSetReps(current.targetWeight, current.targetReps, units) : '',
          };
        }
      }
    }
  }

  // Последний записанный подход (для «↶» на виджете/в уведомлении).
  let lastTop: WorkoutWidgetLastSet | null = null;
  if (active) {
    let bestOrder = -1;
    for (let i = 0; i < (active.exercises || []).length; i += 1) {
      const ex = active.exercises[i];
      for (const st of ex.sets || []) {
        const ord = i * 10_000 + (Number(st.setNumber) || 0);
        if (ord >= bestOrder) {
          bestOrder = ord;
          lastTop = {
            ...(st.queueId ? { queueId: st.queueId } : {}),
            exerciseName: ex.exerciseName,
            setNumber: Math.max(1, Number(st.setNumber) || 1),
            weight: Math.max(0, Math.round(Number(st.weightKg) * 10) / 10),
            reps: Math.max(0, Math.round(Number(st.reps) || 0)),
            at: Math.max(0, Number(active.savedAt) || 0),
          };
        }
      }
    }
  }
  const clock = active ? safe(() => readSessionClock(active.sessionId), null) : null;
  const paused = !!active && clock?.paused === true;
  const activeStartMs = active ? Number(new Date(`${active.date}T${active.startTime}:00`)) || 0 : 0;
  const elapsedSec = active
    ? clock
      ? elapsedFromSessionClock(clock)
      : activeStartMs > 0
        ? Math.max(0, Math.round((Date.now() - activeStartMs) / 1000))
        : 0
    : 0;

  return {
    title,
    subtitle,
    live,
    startedAt: active?.startTime ?? '',
    setsDone,
    setsPlanned,
    volumeKg,
    units,
    progress,
    dayLabel: plan?.label || active?.focus || '',
    dayIndex: plan?.dayIndex ?? 0,
    planDays: plan?.planDays ?? 0,
    // Названия дней плана для виджетного пикера: индекс = день плана.
    dayLabels: collectDayLabels(),
    exercises: cappedExercises,
    ...(rest ? { rest } : {}),
    ...(current ? { current } : {}),
    ...(lastTop ? { lastSet: lastTop } : {}),
    ...(paused ? { paused: true } : {}),
    ...(active && lastTop ? { canUndo: true } : {}),
    ...(active ? { elapsedSec: Math.max(0, Math.round(elapsedSec)) } : {}),
    ...(current?.weightStep ? { weightStep: current.weightStep } : {}),
  };
}

/**
 * Только виджет «Проведение» — дешёвое обновление во время сессии (APK):
 * пересобирает ТОЛЬКО workout-снапшот и синкает его.
 *
 * Параллельные вызовы (подход → автосейв → событие, плюс возврат из фона) не
 * гоняются: второй ждёт обещание первого. Но, в отличие от старого «отбросить
 * вызов», он помечает `workoutWidgetPushPending` — после текущего прохода
 * выполняется догоняющий проход, поэтому последний подход бурста всё-таки
 * попадает на виджет. Контракт тот же, что у `pushTrainingWidget`.
 */
let workoutWidgetPushInFlight: Promise<boolean> | null = null;
let workoutWidgetPushPending = false;

export function pushWorkoutWidget(): Promise<boolean> {
  workoutWidgetPushPending = true;
  if (workoutWidgetPushInFlight) return workoutWidgetPushInFlight;
  const run = async (): Promise<boolean> => {
    let ok = true;
    try {
      do {
        workoutWidgetPushPending = false;
        ok = await syncWorkoutWidget(collectWorkout());
      } while (workoutWidgetPushPending);
    } catch {
      ok = false;
    }
    return ok;
  };
  const p = run().finally(() => {
    workoutWidgetPushInFlight = null;
    // Вызов между последним проходом и снятием флага не должен потеряться.
    if (workoutWidgetPushPending) void pushWorkoutWidget();
  });
  workoutWidgetPushInFlight = p;
  return p;
}

/** Порядок применения: 0 — создание сущности, 1 — всё остальное. */
function addRank(item: { type?: string } | null | undefined): number {
  const type = item?.type;
  return type === 'task_add' || type === 'note_add' ? 0 : 1;
}

const TASK_REMINDER_HM_RE = /^(\d{1,2}):(\d{2})$/;

/** Время напоминания задачи как в планировщике: `reminder` приоритетнее `time`. */
function taskReminderHm(task: Pick<CoachTask, 'reminder' | 'time'>): string | null {
  for (const candidate of [task.reminder, task.time]) {
    const m = TASK_REMINDER_HM_RE.exec(String(candidate ?? '').trim());
    if (!m) continue;
    const hour = Number(m[1]);
    const minute = Number(m[2]);
    if (hour > 23 || minute > 59) continue;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  return null;
}

/** Snooze-ключи задачи: канал планера (`task:...`) и канал тренера (`coach:...`). */
function taskSnoozeKeysOf(task: CoachTask): string[] {
  const keys: string[] = [];
  const date = typeof task.date === 'string' ? task.date.slice(0, 10) : '';
  const hm = taskReminderHm(task);
  if (task.id && isIsoDate(date) && hm) keys.push(taskSnoozeKey(task.id, date, hm));
  const coachKey = coachTaskReminderKey(task);
  if (coachKey) keys.push(coachSnoozeKey(coachKey));
  return keys;
}

/** Снять устаревшие snooze-ключи закрытой задачи (как UI при отметке «сделано»). */
function clearDoneTaskSnoozes(task: CoachTask, storage: Storage | null): boolean {
  if (!storage) return false;
  try {
    const keys = taskSnoozeKeysOf(task);
    if (keys.length === 0) return true;
    const stored = readNotifySnoozeRaw(storage);
    let ok = true;
    for (const key of keys) {
      if (!(key in stored)) continue;
      if (!clearNotifySnooze(key, storage)) ok = false;
    }
    return ok;
  } catch {
    return false;
  }
}

/** Пересобрать расписание уведомлений после правки задачи из виджета. */
function queueTaskNotificationSync(): void {
  try {
    const pending = queueDueNotificationSync();
    if (pending && typeof pending.catch === 'function') void pending.catch(() => undefined);
  } catch {
    /* уведомления — необязательный слой */
  }
}

/** Валидный ISO-штамп из ts очереди; битый/вне диапазона → undefined (возьмём now). */
function safeWidgetIsoFromTs(ts: unknown): string | undefined {
  if (typeof ts !== 'number' || !ts || !Number.isFinite(ts)) return undefined;
  const d = new Date(ts);
  return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
}

/**
 * Приёмы пищи в дневнике — русские подписи («Завтрак», «Обед»…), а нативные
 * виджеты и старые очереди присылают английские ключи. Приводим к дневнику,
 * иначе блюдо падает в невидимую секцию.
 */
export function normalizeMealKey(raw?: string | null): string {
  const v = String(raw ?? '').trim();
  const lower = v.toLowerCase();
  if (lower === 'breakfast' || v === 'Завтрак') return 'Завтрак';
  if (lower === 'lunch' || v === 'Обед') return 'Обед';
  if (lower === 'dinner' || v === 'Ужин') return 'Ужин';
  if (lower === 'snack' || v === 'Перекус') return 'Перекус';
  return v ? v.slice(0, 32) : 'Перекус';
}

/**
 * Последняя по порядку запись дня: последний элемент последнего непустого
 * приёма. Один выбор для двух задач — что показать в `lastFood` и что снять
 * кнопкой «↩», иначе виджет мог бы «отменить» не то, что обещал.
 */
function lastDiaryItem(diary: Record<string, any>, date: string): { meal: string; index: number; item: any } | null {
  const meals = diary?.[date]?.meals;
  if (!meals || typeof meals !== 'object') return null;
  let found: { meal: string; index: number; item: any } | null = null;
  for (const [meal, items] of orderedMeals(meals)) {
    if (items.length === 0) continue;
    const index = items.length - 1;
    found = { meal, index, item: items[index] };
  }
  return found;
}

/**
 * Применить очередь виджета к журналам: вода -> he_water_log,
 * еда -> nutrition_diary_v2 в день из метки времени,
 * задача -> статус «сделано» в планшете (he_coach_planner).
 */
/**
 * Плеер тренировки, смонтированный в приложении, — единственный писатель `he_workout_active_v1`.
 * Пока он открыт, подходы из виджета не пишутся в хранилище напрямую (следующий автосейв плеера
 * затёр бы их), а уходят плееру событием `he-workout-widget-set`.
 */
let workoutPlayerActive = false;
export function setWorkoutPlayerActive(active: boolean): void {
  workoutPlayerActive = active;
}
const playerActive = (): boolean => workoutPlayerActive && typeof window !== 'undefined';

/**
 * Отложенные элементы виджета. Очередь нативной стороны уже выдрана, когда
 * `applyWidgetQueue` начинает разбор: если запись не легла (квота/приватный
 * режим), элемент некуда вернуть, и раньше он исчезал молча. Держим его здесь
 * и повторяем на следующем синке. Буфер общий для подходов и задач виджета
 * (историческое имя ключа `he_widget_set_retry_v1` сохранено для совместимости).
 */
const WIDGET_SET_RETRY_KEY = 'he_widget_set_retry_v1';

/** Один подход: ключ повтора, чтобы два одинаковых дрена нет не задвоили запись. */
function widgetSetSignature(it: QueuedItem): string {
  return `${Number(it.ts) || 0}|${String(it.exerciseName || '')}|${Number(it.weight) || 0}|${Number(it.reps) || 0}`;
}

/** Типы питания, которые переживают неудачную запись в отложенном буфере. */
const NUTRITION_RETRY_TYPES: ReadonlySet<string> = new Set([
  'water',
  'water_remove',
  'food',
  'food_qty',
  'food_remove',
]);

/** Типы элементов, которые переживают неудачную запись в отложенном буфере. */
function isRetryableWidgetItem(it: unknown): it is QueuedItem {
  if (!it || typeof it !== 'object') return false;
  const type = (it as { type?: unknown }).type;
  return type === 'set_add' || type === 'task' || type === 'task_add' || NUTRITION_RETRY_TYPES.has(String(type));
}

/**
 * Служебные поля отложенной операции питания: снимок адресата на момент первой
 * попытки. Без них повтор после kill между записью дневника и очисткой буфера
 * мог бы удалить/поправить чужую строку по старому индексу.
 */
type RetryAnnotatedItem = QueuedItem & {
  _retryName?: string;
  _retryFoodId?: string;
  _retryMeal?: string;
  _retryIndex?: number;
  _retryAfterLen?: number;
  _retryPrevQty?: number;
  _retryTargetQty?: number;
};

function retryItemIdentity(item: any): { name: string; foodId: string } {
  return {
    name: String(item?.name ?? '').slice(0, 120),
    foodId: String(item?.foodId ?? '')
      .trim()
      .slice(0, 64),
  };
}

function matchesRetryIdentity(current: any, it: RetryAnnotatedItem): boolean {
  if (it._retryName === undefined) return true;
  const id = retryItemIdentity(current);
  return id.name === it._retryName && id.foodId === (it._retryFoodId ?? '');
}

function annotateRetryIdentity(it: RetryAnnotatedItem, current: any): void {
  if (it._retryName !== undefined) return;
  const id = retryItemIdentity(current);
  it._retryName = id.name;
  it._retryFoodId = id.foodId;
}

function readWidgetSetRetry(): QueuedItem[] {
  const storage = localStorageRef();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(WIDGET_SET_RETRY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRetryableWidgetItem);
  } catch {
    return [];
  }
}

function writeWidgetSetRetry(items: QueuedItem[]): boolean {
  const storage = localStorageRef();
  if (!storage) return false;
  try {
    if (items.length === 0) storage.removeItem(WIDGET_SET_RETRY_KEY);
    // Держим до 200 — столько же, сколько нативная очередь тренировки: иначе при
    // долгом отказе хранилища ack уже снял бы элементы, а буфер молча терял старые.
    else storage.setItem(WIDGET_SET_RETRY_KEY, JSON.stringify(items.slice(-200)));
    return true;
  } catch {
    return false;
  }
}

/** Подпись элемента буфера для дедупа повторной доставки из очереди. */
function widgetRetrySignature(it: QueuedItem): string | null {
  if (it.type === 'set_add') return `set|${widgetSetSignature(it)}`;
  if (it.type === 'task') return `task|${String(it.id ?? '')}|${it.done === true ? '1' : '0'}`;
  if (it.type === 'task_add') return `task_add|${String(it.id ?? '')}|${String(it.ts ?? '')}`;
  if (it.type === 'water' || it.type === 'water_remove') {
    return `${it.type}|${Number(it.ts) || 0}|${Number(it.ml) || 0}`;
  }
  if (it.type === 'food') {
    return `food|${Number(it.ts) || 0}|${String(it.name ?? '')}|${String(it.meal ?? '')}|${Number(it.qty) || 0}|${String(it.foodId ?? '')}`;
  }
  if (it.type === 'food_qty' || it.type === 'food_remove') {
    return `${it.type}|${Number(it.ts) || 0}|${String(it.date ?? '')}|${String(it.meal ?? '')}|${
      Number.isInteger(it.index) ? Number(it.index) : ''
    }|${Number(it.qty) || 0}`;
  }
  return null;
}

function taskQueueItemId(it: QueuedItem | null | undefined): string {
  return it && typeof it.id === 'string' ? it.id.slice(0, 80) : '';
}

/**
 * Перекрывает ли свежий элемент очереди старую отложенную запись той же задачи.
 * Новая отметка перекрывает только старую отметку (отложенное создание task_add —
 * предпосылка, его сохраняем), а новое создание с тем же id — и старое создание,
 * и старую отметку (последнее намерение важнее).
 */
function supersedesPendingTask(retry: QueuedItem, fresh: QueuedItem): boolean {
  if (!retry || !fresh) return false;
  if (retry.type !== 'task' && retry.type !== 'task_add') return false;
  const id = taskQueueItemId(fresh);
  if (!id || taskQueueItemId(retry) !== id) return false;
  if (fresh.type === 'task') return retry.type === 'task';
  if (fresh.type === 'task_add') return retry.type === 'task' || retry.type === 'task_add';
  return false;
}

/** Убрать из списка отложенные записи той же задачи (последнее намерение важнее). */
function dropPendingTaskRetries(list: QueuedItem[], id: string, includeTaskAdd: boolean): void {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const it = list[i];
    if (!it || taskQueueItemId(it) !== id) continue;
    if (it.type === 'task' || (includeTaskAdd && it.type === 'task_add')) list.splice(i, 1);
  }
}

/**
 * Уже записанные «прошлые» подходы — сигнатура `ts|упражнение|вес|повторы`.
 * Запись прошлого дня одна на день (`sessionId = wset_<день>`), поэтому повторная
 * доставка того же элемента (буфер повтора + нативная очередь) не должна ни задвоить
 * подход внутри записи, ни соврать счётчиком «+1 подход».
 */
const WIDGET_RETRO_DONE_KEY = 'he_widget_retro_done_v1';

function readWidgetRetroDone(): string[] {
  const storage = localStorageRef();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(WIDGET_RETRO_DONE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v: unknown): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function appendWidgetRetroDone(signature: string): void {
  const storage = localStorageRef();
  if (!storage || !signature) return;
  try {
    storage.setItem(WIDGET_RETRO_DONE_KEY, JSON.stringify([...readWidgetRetroDone(), signature].slice(-200)));
  } catch {
    /* хранилище недоступно — идемпотентность держит стабильный sessionId дня */
  }
}

/**
 * Уже применённые id элементов очереди. Новая сборка APK читает workout-очередь
 * без удаления: элемент снимается только ack после применения. Если процесс убили
 * между применением и ack (или ack не дошёл), следующий drain вернёт тот же
 * элемент — без этого списка живой `set_add` записался бы в сессию второй раз.
 */
const WIDGET_APPLIED_IDS_KEY = 'he_widget_applied_ids';
const WIDGET_APPLIED_IDS_CAP = 200;

/**
 * Типы элементов workout-очереди. Только у них `id` — идентификатор элемента
 * очереди; у элементов питания `id` — id задачи/заметки, и фильтровать по нему
 * нельзя (иначе повторный toggle той же задачи после task_add потерялся бы).
 */
const WIDGET_WORKOUT_ITEM_TYPES = new Set<string>([
  'set_add',
  'workout_start',
  'workout_finish',
  'rest_add',
  'rest_skip',
  'set_undo',
  'workout_pause',
]);

function isWorkoutQueueItem(it: QueuedItem | null | undefined): boolean {
  return !!it && WIDGET_WORKOUT_ITEM_TYPES.has(it.type);
}

/** Уникальные id элементов очереди (пустые строки и мусор отброшены). */
function widgetQueueIds(items: QueuedItem[]): string[] {
  return [...new Set(items.map((it) => (it && typeof it.id === 'string' && it.id ? it.id : '')).filter(Boolean))];
}

function readWidgetAppliedIds(): string[] {
  const storage = localStorageRef();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(WIDGET_APPLIED_IDS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v: unknown): v is string => typeof v === 'string' && !!v) : [];
  } catch {
    return [];
  }
}

function appendWidgetAppliedIds(ids: string[]): void {
  const storage = localStorageRef();
  if (!storage) return;
  const add = ids.filter((id) => typeof id === 'string' && id.length > 0);
  if (add.length === 0) return;
  const current = readWidgetAppliedIds();
  const seen = new Set(current);
  const next = [...current];
  for (const id of add) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  try {
    // Свежие 200: старые id уже не вернутся в очередь (нативная очередь ≤ 50).
    storage.setItem(WIDGET_APPLIED_IDS_KEY, JSON.stringify(next.slice(-WIDGET_APPLIED_IDS_CAP)));
  } catch {
    /* хранилище недоступно — дедуп в памяти этого прохода: applyWidgetQueue сам режет повторы */
  }
}

export function applyWidgetQueue(items: QueuedItem[]): {
  waterMl: number;
  /** Снятая вода («−250» на виджете) — сколько реально убрали. */
  waterRemovedMl: number;
  foods: number;
  /** Отменённые записи еды («↩» на виджете). */
  foodsRemoved: number;
  /** Правки порции записи (тап по строке списка дня на виджете). */
  foodsEdited: number;
  tasks: number;
  tasksAdded: number;
  notesAdded: number;
  /** Подходы, записанные из виджета «Проведение». */
  setsAdded: number;
  /** Подходы, оставшиеся в отложенном буфере (не легли в хранилище). */
  setsPending: number;
  /** Задачи/быстрые задачи, оставшиеся в отложенном буфере (не легли в хранилище). */
  tasksPending?: number;
  /** Отложенный буфер не сохранился (квота/приватный режим): элементы не переживут проход. */
  retryWriteFailed?: boolean;
  /** Не удалось снять snooze-ключи закрытой задачи (квота/приватный режим). */
  snoozeClearFailed?: boolean;
  workoutsStarted: number;
  workoutsFinished: number;
} {
  let waterMl = 0;
  let waterRemovedMl = 0;
  let foods = 0;
  let foodsRemoved = 0;
  let foodsEdited = 0;
  let tasks = 0;
  let tasksAdded = 0;
  let notesAdded = 0;
  let setsAdded = 0;
  let workoutsStarted = 0;
  let workoutsFinished = 0;
  let snoozeClearFailed = false;
  // Сначала создаём быстрые задачи/заметки, потом применяем остальное:
  // иначе отметка «сделано» у только что добавленной с виджета задачи
  // пришла бы раньше создания и потерялась бы.
  // Отложенные элементы (провал записи на прошлом синке) идут в том же проходе:
  // они уже выдран из нативной очереди, и без повтора элемент исчез бы навсегда.
  const retryPendingAll = readWidgetSetRetry();
  // Свежий элемент той же задачи перекрывает старую отложенную отметку — даже
  // если сам окажется no-op: иначе устаревший retry применится позже и откатит.
  const retryPending = retryPendingAll.filter(
    (pending) => !items.some((fresh) => supersedesPendingTask(pending, fresh)),
  );
  const merged: QueuedItem[] = [];
  const seenRetry = new Set<string>();
  for (const it of [...retryPending, ...items]) {
    if (it) {
      const sig = widgetRetrySignature(it);
      if (sig) {
        if (seenRetry.has(sig)) continue;
        seenRetry.add(sig);
      }
    }
    merged.push(it);
  }
  const ordered = merged.sort((a, b) => addRank(a) - addRank(b));
  /** Элементы (подходы/задачи), которые не удалось записать из-за хранилища: повтор на следующем синке. */
  const keepRetry: QueuedItem[] = [];
  for (const it of ordered) {
    try {
      if (it.type === 'water') {
        const ml = Math.max(0, Math.min(2000, Math.round(it.ml ?? 0)));
        if (ml > 0) {
          const today = todayLocalISO();
          const waterToday = () =>
            (loadWaterLog() as { date: string; amountMl: number }[]).find((e) => e.date === today)?.amountMl ?? 0;
          const before = waterToday();
          addWater(ml);
          const after = waterToday();
          // addWater глотает ошибку записи: без сверки квота выглядела бы как +250 в счётчике.
          if (after >= before + ml) waterMl += ml;
          else keepRetry.push(it);
        }
      } else if (it.type === 'water_remove') {
        // «−250 мл» на виджете: снимаем с записи за сегодня, ниже нуля не идём.
        const ml = Math.max(0, Math.min(2000, Math.round(it.ml ?? 0)));
        if (ml > 0) {
          const today = todayLocalISO();
          const waterToday = () =>
            (loadWaterLog() as { date: string; amountMl: number }[]).find((e) => e.date === today)?.amountMl ?? 0;
          const before = waterToday();
          if (before > 0) {
            removeWater(ml);
            const after = waterToday();
            const removed = Math.max(0, before - after);
            if (removed > 0) waterRemovedMl += removed;
            else keepRetry.push(it);
          }
        }
      } else if (it.type === 'food' && it.name) {
        const date = isoFromTs(it.ts || Date.now());
        const diary = readDiaryV2();
        const day = diary[date] ?? { meals: {} };
        const meal = normalizeMealKey(it.meal);
        const list = [...(day.meals[meal] ?? [])];
        // FIX (аудит NUT-19): виджет писал еду без микро — день терял витамины/клетчатку.
        const qtyRaw = Math.round(Number(it.qty) || 0);
        const grams = qtyRaw > 0 ? Math.min(5000, qtyRaw) : 100;
        // id продукта из каталога: дневник по нему узнаёт продукт (избранное,
        // состав, «полезность»), поэтому не теряем его по пути с виджета.
        const foodId = typeof it.foodId === 'string' ? it.foodId.trim().slice(0, 64) : '';
        const _food = foodId ? FOOD_DB.find((f) => f.id === foodId) : undefined;
        const _factor = grams / 100;
        const _micros =
          _food?.micros && Object.keys(_food.micros).length > 0
            ? addFiberMicros(
                Object.fromEntries(
                  Object.entries(_food.micros).map(([k, v]) => [k, Math.round((Number(v) || 0) * _factor * 10) / 10]),
                ),
                _food as any,
                grams,
              )
            : undefined;
        const stampTime = timeFromTs(it.ts);
        const source = typeof it.source === 'string' && it.source.trim() ? it.source.trim() : undefined;
        const foodState = typeof it.foodState === 'string' && it.foodState.trim() ? it.foodState.trim() : undefined;
        const opTs = Number(it.ts);
        const widgetTs = Number.isFinite(opTs) && opTs > 0 ? opTs : 0;
        const savedName = String(it.name).slice(0, 120);
        // Маркер widgetTs в записи дневника делает повтор retry после сбоя
        // очистки буфера идемпотентным: та же операция не добавит дубль.
        const alreadyAdded =
          widgetTs > 0 &&
          list.some((x: any) => x && Number(x.widgetTs) === widgetTs && String(x.name ?? '') === savedName);
        if (!alreadyAdded) {
          list.push(
            stampDiaryItem(
              {
                name: savedName,
                kcal: Math.max(0, Math.round(it.kcal ?? 0)),
                p: Math.max(0, Math.round(it.p ?? 0)),
                f: Math.max(0, Math.round(it.f ?? 0)),
                c: Math.max(0, Math.round(it.c ?? 0)),
                qty: grams,
                ...(foodId ? { foodId } : {}),
                ...(_micros ? { micros: _micros } : {}),
                ...(source ? { source } : {}),
                ...(foodState ? { foodState } : {}),
                ...(widgetTs > 0 ? { widgetTs } : {}),
              },
              stampTime ? { time: stampTime } : {},
            ),
          );
          writeDiaryV2({ ...diary, [date]: { meals: { ...day.meals, [meal]: list } } });
          foods += 1;
        }
      } else if (it.type === 'food_remove') {
        // Два режима: «✕» в списке дня приходит с адресом записи
        // (дата + приём + индекс), «↩» без адреса снимает последнюю запись дня —
        // ровно ту, что виджет показывал в `lastFood`.
        const a = it as RetryAnnotatedItem;
        const explicit = typeof it.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.date);
        const date = explicit ? String(it.date) : isoFromTs(it.ts || Date.now());
        const diary = readDiaryV2();
        const day = diary[date] ?? { meals: {} };
        const meals: Record<string, any[]> = { ...((day.meals as Record<string, any[]>) ?? {}) };
        const askedMeal = it.meal ? normalizeMealKey(it.meal) : '';
        const askedIndex = Number.isInteger(it.index) ? Number(it.index) : -1;
        const addressed = askedMeal !== '' && askedIndex >= 0;
        const annotatedTarget =
          typeof a._retryMeal === 'string' && Number.isInteger(a._retryIndex)
            ? { meal: a._retryMeal, index: Number(a._retryIndex) }
            : null;
        // Аннотированный адрес важнее: fallback «↩» после сбоя не должен
        // пересчитывать «последнюю» запись уже без удалённой строки.
        // Если адрес не сошёлся с дневником, лучше не трогать ничего.
        const targeted = annotatedTarget
          ? annotatedTarget
          : addressed
            ? Array.isArray(meals[askedMeal]) && askedIndex < meals[askedMeal].length
              ? { meal: askedMeal, index: askedIndex }
              : null
            : lastDiaryItem(diary, date);
        if (targeted) {
          const list = [...((meals[targeted.meal] as any[]) ?? [])];
          const current = list[targeted.index];
          if (current) {
            // Повтор после kill между записью дневника и очисткой retry-буфера:
            // длина уже уменьшилась — операция применена, второй раз не удаляем.
            const alreadyApplied =
              annotatedTarget != null && Number.isInteger(a._retryAfterLen) && list.length === a._retryAfterLen;
            if (!alreadyApplied && matchesRetryIdentity(current, a)) {
              if (!annotatedTarget) {
                annotateRetryIdentity(a, current);
                a._retryMeal = targeted.meal;
                a._retryIndex = targeted.index;
                a._retryAfterLen = Math.max(0, list.length - 1);
              }
              list.splice(targeted.index, 1);
              if (list.length > 0) meals[targeted.meal] = list;
              else delete meals[targeted.meal];
              writeDiaryV2({ ...diary, [date]: { ...day, meals } });
              foodsRemoved += 1;
            }
          }
        }
      } else if (it.type === 'food_qty') {
        // Правка порции с виджета (тап по строке списка дня). Адрес обязателен:
        // дата + приём + индекс. Если он не сошёлся с дневником, не правим
        // ничего — лучше не применить правку, чем испортить чужую запись.
        const a = it as RetryAnnotatedItem;
        const date = typeof it.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : '';
        const meal = it.meal ? normalizeMealKey(it.meal) : '';
        const index = Number.isInteger(it.index) ? Number(it.index) : -1;
        const qty = Math.min(5000, Math.round(Number(it.qty) || 0));
        if (date && meal && index >= 0 && qty > 0) {
          const diary = readDiaryV2();
          const list = diary[date]?.meals?.[meal];
          const current = Array.isArray(list) ? list[index] : null;
          if (current) {
            if (a._retryTargetQty === undefined) {
              annotateRetryIdentity(a, current);
              a._retryMeal = meal;
              a._retryIndex = index;
              a._retryPrevQty = Math.round(diaryItemQty(current.qty));
              a._retryTargetQty = qty;
            }
            const currentQty = Math.round(diaryItemQty(current.qty));
            const targetQty = Number.isFinite(Number(a._retryTargetQty)) ? Number(a._retryTargetQty) : qty;
            const prevQty = Number.isFinite(Number(a._retryPrevQty)) ? Number(a._retryPrevQty) : currentQty;
            // Идемпотентность повтора: правим только ту же строку и только пока
            // её порция прежняя; уже применённая правка/чужой индекс — no-op.
            if (matchesRetryIdentity(current, a) && currentQty === prevQty && currentQty !== targetQty) {
              const nextList = [...(list as any[])];
              // Тот же пересчёт, что в диалоге порции дневника: КБЖУ, микро и
              // состав рецепта пропорционально, остальные поля не трогаем.
              nextList[index] = withDiaryItemQty(current, targetQty);
              writeDiaryV2({
                ...diary,
                [date]: { ...diary[date], meals: { ...diary[date].meals, [meal]: nextList } },
              });
              foodsEdited += 1;
            }
          }
        }
      } else if (it.type === 'task' && it.id) {
        const storage = localStorageRef();
        const store = readCoachPlanner(storage);
        const id = String(it.id);
        const taskId = taskQueueItemId(it);
        // Новая отметка той же задачи перекрывает старые отложенные отметки
        // (последнее намерение важнее) — включая случай, когда сам новый пункт no-op.
        if (taskId) dropPendingTaskRetries(keepRetry, taskId, false);
        const current = store.items.find((t) => t.id === id) ?? null;
        const targetDone = it.done === true;
        // Та же семантика, что у UI (`completeCoachTask`): повторяющаяся задача
        // при закрытии создаёт следующее вхождение, а снятие галочки снимает
        // нетронутый дочерний дубль. Сверяем целевое состояние с текущим:
        // `completeCoachTask` — toggle, повтор с тем же done не должен откатывать.
        if (current && current.done !== targetDone) {
          const next = completeCoachTask(store, id);
          if (next !== store) {
            // Квота/приватный режим: не считаем применение и не чистим snooze,
            // пока задача не легла в хранилище; элемент ждёт повтора в буфере.
            if (writeCoachPlannerChecked(storage, next)) {
              tasks += 1;
              if (targetDone && !clearDoneTaskSnoozes(current, storage)) snoozeClearFailed = true;
            } else {
              keepRetry.push(it);
            }
          }
        } else if (!current) {
          // Создание этой задачи ещё ждёт в буфере (task_add не лёг из-за квоты):
          // отметку нельзя терять — на следующем синке она применится после создания.
          const idKey = taskId || id.slice(0, 80);
          const pendingAdd = [...retryPending, ...keepRetry].some(
            (p) => p && p.type === 'task_add' && taskQueueItemId(p) === idKey,
          );
          if (pendingAdd) keepRetry.push(it);
        }
      } else if (it.type === 'task_add' && it.title) {
        // Быстрый редактор виджета: задача создаётся без открытия приложения,
        // id пришёл с нативной стороны — повторный drain не плодит дубли.
        const storage = localStorageRef();
        const store = readCoachPlanner(storage);
        const rawId = typeof it.id === 'string' ? it.id.slice(0, 80) : '';
        const taskId = taskQueueItemId(it);
        // Новое создание с тем же id перекрывает старые отложенные записи этой задачи.
        if (taskId) dropPendingTaskRetries(keepRetry, taskId, true);
        // id уже есть в планшете (повторная доставка/коллизия) — не добавляем
        // второй дубль: parseCoachPlanner всё равно отбросил бы его при чтении.
        if (!rawId || !store.items.some((t) => t.id === rawId)) {
          const res = addCoachTask(
            store,
            {
              title: it.title,
              date: it.date,
              time: it.time ?? null,
              priority: (it.priority as 'none' | 'low' | 'medium' | 'high' | undefined) ?? 'none',
              list: 'inbox',
            },
            {
              id: rawId || undefined,
              now: safeWidgetIsoFromTs(it.ts),
            },
          );
          if (res.task) {
            if (writeCoachPlannerChecked(storage, res.store)) tasksAdded += 1;
            else keepRetry.push(it);
          }
        }
      } else if (it.type === 'note_add' && (it.title || it.body || it.checklist?.length)) {
        const storage = localStorageRef();
        const store = readCoachNotes(storage);
        const res = addCoachNote(
          store,
          {
            title: it.title,
            body: it.body,
            checklist: it.checklist?.map((c, i) => ({
              id: c.id || `c_${i + 1}`,
              text: c.text,
              done: c.done === true,
            })),
          },
          {
            id: it.id,
            now: safeWidgetIsoFromTs(it.ts),
          },
        );
        if (res.note) {
          writeCoachNotes(storage, res.store);
          notesAdded += 1;
        }
      } else if (it.type === 'workout_start') {
        const today = todayLocalISO();
        const current = loadActiveSession();
        // «Своя» сессия — та же дата ИЛИ запись обновлялась сегодня: тренировку,
        // начатую вчера и продолженную утром, не рвём на две записи (тот же контракт,
        // что у set_add ниже). Без savedAt «Начать» считал такую сессию чужой.
        // Пустой черновик (подходов нет) продолжаться не может: его дата сдвинулась бы
        // на вчера и сегодняшняя работа ушла бы в прошлый день.
        const lastSavedToday =
          isActiveSessionWorthSaving(current) && !!current?.savedAt && isoFromTs(current.savedAt) === today;
        const currentIsToday = !!current && (current.date === today || lastSavedToday);
        // План — дня живой сессии, иначе «Начать» дополнил бы её упражнениями чужого дня.
        const plan = safe(
          () => (currentIsToday && current ? resolveWorkoutPlanForSession(today, current) : resolveWorkoutPlan(today)),
          null,
        );
        if (playerActive()) {
          // Player open: relay the start to the player instead of writing — the
          // player owns the true start time/duration/warmup while mounted.
          const relayStart = { handled: false };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-widget-start', { detail: relayStart }));
          } catch {
            /* noop */
          }
          if (relayStart.handled) {
            workoutsStarted += 1;
            continue;
          }
          // Не обработал (плеер не в фазе ready или день не резолвится) — стартуем
          // сами: иначе тап «Начать тренировку» молча теряется.
        }
        if (!current) {
          // Явный старт: подходов ещё нет, но сессия уже идёт — пишем её, иначе тап
          // «Начать тренировку» с виджета немой (без подходов автосейв отказывает).
          if (startWidgetSession(plan, Number(it.ts))) workoutsStarted += 1;
          void pushWorkoutWidget();
        } else if (String(current.date || '') !== today && !lastSavedToday) {
          // Живая сессия другого дня (осталась с прошлой тренировки): дописывать в неё
          // план сегодняшнего нельзя — подходы двух дней слиплись бы в записи с датой
          // прошлого, а отдельной записи за сегодня не появилось бы.
          // Пустой черновик (старт без единого подхода) — не тренировка: снимаем его
          // и начинаем сегодняшнюю, иначе тап «Начать» теряется до конца дня.
          // С подходами — архивируем в дневник и стартуем новую: пользователь уже нажал
          // «Начать», а виджет после суток показывает именно «Начать» (запись не «живая»),
          // поэтому тихий no-op оставлял бы кнопку, которая ничего не делает.
          if (!isActiveSessionWorthSaving(current)) {
            clearActiveSession(current.sessionId);
            clearActivePlanDay(current.sessionId);
            clearSessionClock(current.sessionId);
            clearRestState(current.sessionId);
            if (startWidgetSession(plan, Number(it.ts))) workoutsStarted += 1;
            void pushWorkoutWidget();
          } else {
            const archived = archiveActiveSession();
            if (archived) {
              workoutsFinished += 1;
              clearActivePlanDay(current.sessionId);
              clearSessionClock(current.sessionId);
              clearRestState(current.sessionId);
              if (startWidgetSession(plan, Number(it.ts))) workoutsStarted += 1;
              else {
                // Архив лёг (место освободилось), а маленькая запись живой сессии — нет.
                // Иначе тап «Начать» исчезает молча: виджет снова показывает «Начать».
                notifyWidgetNotice(
                  'Прошлая тренировка сохранена в дневнике, но новую начать не удалось: нет места в хранилище.',
                );
              }
            } else {
              // Запись не легла (квота/приватный режим): чужую сессию не трогаем и
              // новую не начинаем, иначе её подходы исчезли бы вместе с ключом.
              notifyWidgetNotice('Прошлую тренировку не удалось сохранить — освободите место и начните заново.');
            }
            void pushWorkoutWidget();
          }
        } else {
          // Сессия уже идёт: ничего не начинаем, только дополняем планом дня.
          // `allowEmpty` — чтобы метка явного старта не слетала у черновика без подходов.
          saveActiveSession(ensurePlanExercises(current, plan), plan?.plannedSets, {
            plannedTotalMax: true,
            allowEmpty: true,
          });
          // Сессию могла начать старая сборка/виджет без точного дня — фиксируем
          // один раз, чтобы следующие снапшоты не угадывали день по именам.
          if (plan && !readActivePlanDay(current.sessionId)) {
            writeActivePlanDay(current.sessionId, plan.dayIndex, current.date);
          }
        }
      } else if (it.type === 'workout_finish') {
        // Плеер открыт — завершить сессию целиком умеет только он (длительность, sRPE,
        // RIR-калибровка, заминка). Просим плеер; не обработал — завершаем сами.
        if (playerActive()) {
          const relay = { handled: false };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-finish-request', { detail: relay }));
          } catch {
            /* noop */
          }
          if (relay.handled) {
            workoutsFinished += 1;
            continue;
          }
        }
        const active = loadActiveSession();
        if (active) {
          // Длительность — из сохранённых часов плеера, если они есть: иначе
          // завершение с виджета после паузы/убитого WebView писало в дневник
          // время паузы. `0` — честное «часы не накопили ни минуты» (пауза сразу
          // после старта), а не повод вернуться к wall-clock с ночным простоем.
          const clock = readSessionClock(active.sessionId);
          const clockSec = clock ? elapsedFromSessionClock(clock) : 0;
          // Финиш в том же дренаже, что и старт: часы могли не успеть накопить
          // время, поэтому берём ещё и разницу метки финиша от startTime.
          const startMs = sessionStartMs(active);
          const endMs = Number(it.ts) > 0 ? Number(it.ts) : 0;
          // Без часов или когда часы «вчерашние» (день-гейт дал 0), но не на паузе:
          // берём метку финиша, иначе переход через полночь давал 0 минут.
          const clockPaused = !!clock && (clock.paused || clock.runningSince == null);
          const itemSec =
            !clockPaused && (!clock || clockSec === 0) && startMs > 0 && endMs >= startMs
              ? (endMs - startMs) / 1000
              : 0;
          const effectiveSec = Math.max(clockSec, itemSec);
          const durationOverride = clock || effectiveSec > 0 ? Math.max(0, Math.round(effectiveSec / 60)) : undefined;
          const { saved, empty } = finishSessionWithSave(active, active.notes || '', durationOverride);
          // Запись в журнал не легла (квота/приватный режим): живая сессия — единственная
          // копия тренировки из-за переполненного хранилища. Тогда её не стираем, не считаем
          // тренировку завершённой и не перерисовываем виджет как «готово» — иначе подходы
          // пропадут молча, а следующий тап «Завершить» уже нечего будет завершать.
          if (empty) {
            // Ни одного подхода — завершать нечего: в журнал ничего не писали, но живой
            // черновик (явный старт с виджета) надо снять, иначе виджет навсегда покажет
            // «идёт тренировка». Это не «сохранено»: баннера о записи не показываем.
            clearActiveSession(active.sessionId);
            clearActivePlanDay(active.sessionId);
            clearSessionClock(active.sessionId);
            clearRestState(active.sessionId);
            workoutsFinished += 1;
            // Плеер мог держать пустой черновик в состоянии — просим его закрыться.
            try {
              window.dispatchEvent(new Event('he-workout-close'));
            } catch {
              /* noop */
            }
            void pushWorkoutWidget();
          } else if (saved) {
            // Только свою запись: пока шла запись, в ключ мог лечь черновик другой сессии.
            clearActiveSession(active.sessionId);
            clearActivePlanDay(active.sessionId);
            clearSessionClock(active.sessionId);
            clearRestState(active.sessionId);
            workoutsFinished += 1;
            // Плеер держит эту сессию в состоянии — сообщаем ему, чтобы он не завершил её повторно.
            try {
              window.dispatchEvent(new Event('he-workout-close'));
            } catch {
              /* noop */
            }
            // Подхватываем состояние «завершено» на виджете.
            void pushWorkoutWidget();
          }
        }
      } else if (it.type === 'rest_add') {
        const delta = Math.max(-600, Math.min(600, Math.round(Number(it.deltaSec) || 0)));
        if (delta !== 0) {
          if (playerActive()) {
            const relay = { handled: false, deltaSec: delta };
            try {
              window.dispatchEvent(new CustomEvent('he-workout-rest-command', { detail: relay }));
            } catch {
              /* noop */
            }
            if (relay.handled) continue;
          }
          const active = loadActiveSession();
          if (active) applyRestDeltaStored(active.sessionId, delta);
        }
      } else if (it.type === 'rest_skip') {
        if (playerActive()) {
          const relay = { handled: false, action: 'skip' as const };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-rest-command', { detail: relay }));
          } catch {
            /* noop */
          }
          if (relay.handled) continue;
        }
        const active = loadActiveSession();
        if (active) clearRestState(active.sessionId);
        void cancelLocalNotification(8801);
      } else if (it.type === 'workout_pause') {
        const wanted = it.paused === true;
        if (playerActive()) {
          const relay = { handled: false, paused: wanted };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-pause-request', { detail: relay }));
          } catch {
            /* noop */
          }
          if (relay.handled) continue;
        }
        const active = loadActiveSession();
        if (active) {
          const clock = readSessionClock(active.sessionId);
          if (clock) {
            let nextClock;
            if (wanted) {
              const elapsed = elapsedFromSessionClock(clock);
              nextClock = {
                ...clock,
                baseSec: elapsed,
                runningSince: null as number | null,
                paused: true,
              };
              const rc = readRestClock(active.sessionId);
              if (rc && rc.running) {
                if (rc.timerMode === 'stopwatch') {
                  const started =
                    Number(rc.countUpStartedAt) > 0
                      ? Number(rc.countUpStartedAt)
                      : rc.savedAt > 0
                        ? rc.savedAt
                        : Date.now();
                  const elapsed = Math.max(0, Math.round((Date.now() - started) / 1000));
                  writeRestClock({
                    sessionId: active.sessionId,
                    endAt: 0,
                    totalSec: 0,
                    pausedSec: elapsed,
                    timerExIdx: rc.timerExIdx,
                    restAddSec: 0,
                    running: false,
                    date: rc.date,
                    sourceKind: rc.sourceKind,
                    sourceLabel: rc.sourceLabel,
                    timerMode: 'stopwatch',
                    countUpStartedAt: started,
                  });
                  mirrorLegacyRestKey({
                    sessionId: active.sessionId,
                    remainingSec: elapsed,
                    running: false,
                    timerExIdx: rc.timerExIdx,
                    totalSec: 0,
                    restAddSec: 0,
                    timerMode: 'stopwatch',
                    countUpStartedAt: started,
                  });
                } else if (rc.endAt > Date.now()) {
                  const remaining = Math.max(0, Math.ceil((rc.endAt - Date.now()) / 1000));
                  writeRestClock({
                    sessionId: active.sessionId,
                    endAt: 0,
                    totalSec: rc.totalSec,
                    pausedSec: remaining,
                    timerExIdx: rc.timerExIdx,
                    restAddSec: rc.restAddSec,
                    running: false,
                    date: rc.date,
                    sourceKind: rc.sourceKind,
                    sourceLabel: rc.sourceLabel,
                    timerMode: rc.timerMode,
                  });
                  mirrorLegacyRestKey({
                    sessionId: active.sessionId,
                    remainingSec: remaining,
                    running: false,
                    timerExIdx: rc.timerExIdx,
                    totalSec: rc.totalSec,
                    restAddSec: rc.restAddSec,
                    timerMode: rc.timerMode,
                  });
                }
              }
            } else {
              nextClock = {
                ...clock,
                baseSec: clock.baseSec,
                runningSince: Date.now(),
                paused: false,
              };
              const rc = readRestClock(active.sessionId);
              const pausedStopwatch =
                !!rc &&
                rc.timerMode === 'stopwatch' &&
                !rc.running &&
                rc.timerExIdx >= 0 &&
                (rc.pausedSec > 0 || Number(rc.countUpStartedAt) > 0);
              if (rc && !rc.running && (rc.pausedSec > 0 || pausedStopwatch)) {
                if (rc.timerMode === 'stopwatch') {
                  // Возобновляем с того же места: elapsed уже лежит в pausedSec
                  // (0 секунд — валидная пауза в первую секунду).
                  const elapsed = Math.max(0, Math.round(Number(rc.pausedSec) || 0));
                  const started = Date.now() - elapsed * 1000;
                  writeRestClock({
                    sessionId: active.sessionId,
                    endAt: 0,
                    totalSec: 0,
                    pausedSec: 0,
                    timerExIdx: rc.timerExIdx,
                    restAddSec: 0,
                    running: true,
                    date: rc.date,
                    sourceKind: rc.sourceKind,
                    sourceLabel: rc.sourceLabel,
                    timerMode: 'stopwatch',
                    countUpStartedAt: started,
                  });
                  mirrorLegacyRestKey({
                    sessionId: active.sessionId,
                    remainingSec: 0,
                    running: true,
                    timerExIdx: rc.timerExIdx,
                    totalSec: 0,
                    restAddSec: 0,
                    timerMode: 'stopwatch',
                    countUpStartedAt: started,
                  });
                } else {
                  const endAt = Date.now() + rc.pausedSec * 1000;
                  writeRestClock({
                    sessionId: active.sessionId,
                    endAt,
                    totalSec: rc.totalSec,
                    pausedSec: 0,
                    timerExIdx: rc.timerExIdx,
                    restAddSec: rc.restAddSec,
                    running: true,
                    date: rc.date,
                    sourceKind: rc.sourceKind,
                    sourceLabel: rc.sourceLabel,
                    timerMode: rc.timerMode,
                  });
                  mirrorLegacyRestKey({
                    sessionId: active.sessionId,
                    remainingSec: rc.pausedSec,
                    running: true,
                    timerExIdx: rc.timerExIdx,
                    totalSec: rc.totalSec,
                    restAddSec: rc.restAddSec,
                    timerMode: rc.timerMode,
                  });
                }
              }
            }
            writeSessionClock({
              sessionId: active.sessionId,
              baseSec: nextClock.baseSec,
              runningSince: nextClock.runningSince,
              paused: nextClock.paused,
              date: active.date,
            });
          }
        }
      } else if (it.type === 'set_undo') {
        const opts = {
          exerciseName: it.exerciseName,
          setNumber: it.setNumber,
          queueId: it.queueId,
        };
        if (playerActive()) {
          const relay = { handled: false, ...opts };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-set-undo', { detail: relay }));
          } catch {
            /* noop */
          }
          if (relay.handled) continue;
        }
        const active = loadActiveSession();
        if (active) {
          const res = removeSetForUndo(active, opts);
          if (res.removed) {
            saveActiveSession(res.session, undefined, { allowEmpty: true });
          }
        }
      } else if (it.type === 'set_add' && it.exerciseName) {
        const name = String(it.exerciseName).slice(0, 60);
        // Дата подхода — по его собственной метке, а не «сегодня»: элемент очереди (и тем
        // более буфера повтора) может пережить полночь, и подход 23:58 попал бы в объём
        // сегодняшней тренировки. План резолвим тоже на дату подхода.
        const itemDay = isoFromTs(it.ts || Date.now());
        const base = loadActiveSession();
        const today = todayLocalISO();
        // id элемента очереди — для идемпотентности (см. WorkoutSet.queueId). Список
        // `he_widget_applied_ids` пишется ПОСЛЕ применения: kill в этом окне вернёт
        // элемент из нативной очереди, и без проверки подход записался бы второй раз.
        const queueId = typeof it.id === 'string' ? it.id.trim().slice(0, 64) : '';
        // Fallback для элементов старой сборки без id: та же метка ts не должна
        // записаться дважды (в т.ч. retro после kill).
        const sourceTs = Number(it.ts) > 0 ? Math.round(Number(it.ts)) : 0;
        const itemWeight = Math.max(0, Number(it.weight) || 0);
        const itemReps = Math.max(0, Math.round(Number(it.reps) || 0));
        const sameItem = (
          savedSet: { queueId?: string; sourceTs?: number; weightKg?: number; reps?: number } | null | undefined,
          exerciseName: string,
        ): boolean =>
          (!!queueId && savedSet?.queueId === queueId) ||
          (!!sourceTs &&
            savedSet?.sourceTs === sourceTs &&
            normalizeExerciseName(exerciseName) === normalizeExerciseName(name) &&
            Number(savedSet?.weightKg) === itemWeight &&
            Number(savedSet?.reps) === itemReps);
        if (
          (queueId || sourceTs) &&
          base &&
          (base.exercises || []).some((ex) => (ex.sets || []).some((savedSet) => sameItem(savedSet, ex.exerciseName)))
        ) {
          // Подход с этим queueId уже в живой сессии: второй раз не пишем и «+1» не
          // врём. Элемент считается применённым — ack делает doSyncAllWidgets.
          continue;
        }
        // Своя ли живая сессия этому подходу: та же дата ИЛИ запись обновлялась в день
        // подхода (тренировка, начатая вчера и продолженная ночью, не рвётся на две).
        const liveSavedDay = base?.savedAt ? isoFromTs(base.savedAt) : '';
        const liveMatchesItem = !!base && (base.date === itemDay || liveSavedDay === itemDay);
        // План — дня живой сессии (если подход принадлежит ей): иначе после смены
        // выбора в карточке подход записался бы с предписанием чужого дня.
        const plan = safe(
          () => (liveMatchesItem && base ? resolveWorkoutPlanForSession(itemDay, base) : resolveWorkoutPlan(itemDay)),
          null,
        );
        // Подход прошлого дня, доехавший до синка сегодня (очередь пережила полночь или
        // буфер повтора ждал хранилища): он не принадлежит сегодняшней тренировке и не
        // должен подменять её живую копию. Пишется отдельной записью своей даты.
        const retroItem = !liveMatchesItem && itemDay < today;
        // Тот же элемент уже лёг в ЖУРНАЛ (завершённая сегодня сессия или retro):
        // applied-ids мог не сохраниться, но подход уже записан — второй раз не пишем.
        if (
          (queueId || sourceTs) &&
          safe(
            () =>
              loadSessions().some((s) =>
                (s.exercises || []).some((ex) => (ex.sets || []).some((st) => sameItem(st, ex.exerciseName))),
              ),
            false,
          )
        ) {
          continue;
        }
        // Измерения из очереди нормализуются один раз — для реле плееру и для записи:
        // Java шлёт `rir: 0` и «RIR не трогали», но введённый RPE — тоже измерение,
        // поэтому RIR выводим из него (10 − RPE), как делает плеер в logOne. Иначе один
        // и тот же подход ложился в дневник с RPE 8 при закрытом плеере и с RPE 0 при
        // открытом. Элементы очереди старой сборки APK поля rirMissing не несут — там
        // 0 тоже был заполнителем, поэтому без метки отсутствием оценки считаем ноль.
        const rpeRawQ = Number(it.rpe);
        const rpeEntered = Number.isFinite(rpeRawQ) && rpeRawQ > 0;
        const rpeQ = rpeEntered ? Math.max(0, Math.min(10, rpeRawQ)) : 0;
        const flagMissing = typeof it.rirMissing === 'boolean' ? it.rirMissing === true : !(Number(it.rir) > 0);
        const rirMissing = flagMissing && !rpeEntered;
        const rirQ = rpeEntered
          ? Math.max(0, 10 - rpeQ)
          : rirMissing
            ? 0
            : Math.max(0, Math.min(10, Math.round(Number(it.rir) || 0)));
        const rpeOut = rpeEntered ? rpeQ : rirMissing ? 0 : Math.max(0, 10 - rirQ);
        // Плеер открыт — он единственный писатель. Спрашиваем его ДО архивации чужой
        // сессии: тренировка, начатая вчера и продолженная ночью, живёт в его состоянии,
        // и архив stored-копии вырвал бы её из-под идущей сессии.
        // Прошлый подход плееру не релеим: у реле нет даты (payload её не несёт), и подход
        // попал бы в открытую сегодняшнюю сессию. Он пишется в журнал своей датой ниже.
        if (playerActive() && !retroItem) {
          const relay = {
            // queueId нужен и реле: kill после записи плеером, но до applied-ids/ack
            // не должен задвоить подход при повторном drain.
            queueId,
            sourceTs: sourceTs || undefined,
            exerciseName: name,
            weight: Number(it.weight) || 0,
            reps: Number(it.reps) || 0,
            rir: rirQ,
            rirMissing,
            rpe: rpeOut,
            technique: it.technique,
            notes: it.notes,
            pause: it.pause === true,
            bodyweight: it.bodyweight === true,
            setType: it.setType,
            side: it.side,
            handled: false,
          };
          try {
            window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail: relay }));
          } catch {
            /* noop */
          }
          if (relay.handled) {
            setsAdded += 1;
            if (!base) workoutsStarted += 1;
            continue;
          }
        }
        // Уже записанный прошлый подход (повторная доставка): в журнале он есть, второй
        // раз не пишем и «+1 подход» не врём.
        const retroSignature = retroItem ? widgetSetSignature(it) : '';
        if (retroItem && readWidgetRetroDone().includes(retroSignature)) continue;
        // «Своя» живая сессия — та же дата, что у подхода, ИЛИ запись обновлялась в этот
        // день: тренировку, начатую вчера и продолженную ночью/утром, не рвём на две записи.
        // Дата самой сессии — дата старта, подход её не сдвигает (контракт A1).
        const dayMatches = !base || liveMatchesItem;
        // Живую сессию чужого дня не дополняем: подход лёг бы в запись вчерашней
        // даты (и план сегодняшнего дня — туда же), а за сегодня не появилось бы
        // ничего. Незавершённую тренировку сначала архивируем в дневник, пустой
        // черновик просто снимаем.
        const reusable = dayMatches ? base : null;
        if (base && !dayMatches && !retroItem) {
          if (isActiveSessionWorthSaving(base)) {
            const archived = archiveActiveSession();
            if (!archived) {
              // Запись не легла (квота/приватный режим): чужую сессию не трогаем
              // и подход в неё не пишем — иначе вчерашний день получил бы подходы
              // сегодняшней тренировки, а сегодняшний — ноль. Но и выбрасывать
              // элемент нельзя: очередь уже выдран, вернуть его некому. Кладём
              // в отложенные — следующий синк повторит после успешного архива.
              keepRetry.push(it);
              void pushWorkoutWidget();
              continue;
            }
            workoutsFinished += 1;
            clearActivePlanDay(base.sessionId);
            clearSessionClock(base.sessionId);
            clearRestState(base.sessionId);
          } else {
            clearActiveSession(base.sessionId);
            clearActivePlanDay(base.sessionId);
            clearSessionClock(base.sessionId);
            clearRestState(base.sessionId);
          }
        }
        // Прошлый день собирается в ОДНУ запись: `sessionId = wset_<день>` стабилен, и второй
        // подход того же дня дописывается в уже сохранённую запись, а не создаёт рядом ещё
        // одну «тренировку» из одного подхода.
        const retroSessionId = retroItem ? `wset_${itemDay}` : '';
        const retroExisting = retroSessionId
          ? loadSessions().find((saved) => saved.sessionId === retroSessionId) || null
          : null;
        // Поздний set после финиша В ТОТ ЖЕ ДЕНЬ: живой сессии уже нет, но запись дня
        // есть. Дописываем в неё (upsert по sessionId), а не создаём новый черновик.
        // Запись ищем по времени подхода; упражнения в ней может ещё не быть.
        const sameDayExisting =
          !reusable && !retroItem ? pickDayJournalForSet(loadSessions(), itemDay, name, Number(it.ts)) : null;
        const existingJournal = retroExisting ?? sameDayExisting;
        let session = reusable
          ? ensurePlanExercises(reusable, plan)
          : existingJournal
            ? {
                ...existingJournal,
                exercises: (existingJournal.exercises || []).map((ex) => ({
                  ...ex,
                  sets: (ex.sets || []).map((set) => ({ ...set })),
                })),
              }
            : sessionFromPlan(plan);
        if (!reusable && !existingJournal) {
          // Подход с виджета несёт метку времени: сессия, созданная для первого
          // подхода, получает дату по ней — подход после полуночи не приземляется
          // в «вчера». Уже идущая сессия свою дату сохраняет.
          session = { ...session, date: itemDay };
          if (retroSessionId) session = { ...session, sessionId: retroSessionId };
          // Запись прошлого дня: часы старта — из метки подхода, а не «сейчас»,
          // иначе дневник показывал вчерашнюю дату с сегодняшним временем.
          if (retroItem && !retroExisting && it.ts) {
            session = { ...session, startTime: new Date(it.ts).toTimeString().slice(0, 5) };
          }
        }
        let index = session.exercises.findIndex((e) => e.exerciseName === name);
        if (index < 0) {
          // Подход по упражнению не из плана дня (или вовсе без плана) раньше
          // молча терялся. Добавляем упражнение в сессию из данных очереди:
          // запись подхода проверит logSet, при отказе ничего не сохраняем.
          // Группу/паттерн берём из плана, если упражнение там есть: иначе агрегаты
          // по мышечным группам недосчитают подход, дописанный после финиша.
          const planMeta = plan?.exercises.find((ex) => ex.name === name) ?? null;
          session = addExerciseToSession(session, {
            id: name,
            name,
            pattern: planMeta?.muscleGroup || '',
            muscleGroup: planMeta?.muscleGroup || '',
          });
          index = session.exercises.length - 1;
        }
        if (index >= 0) {
          const weight = Math.max(0, Math.min(500, Number(it.weight) || 0));
          const reps = Math.max(0, Math.min(100, Math.round(Number(it.reps) || 0)));
          // Значения уже нормализованы выше (одна правда для реле и для записи):
          // RPE/RIR — только измеренное, пропуск «не вводили» не превращается в отказ.
          const rir = rirQ;
          const rpe = rpeOut;
          const techniqueRaw = Number(it.technique);
          const techniqueScore =
            Number.isFinite(techniqueRaw) && techniqueRaw >= 3 && techniqueRaw <= 5
              ? Math.round(techniqueRaw)
              : undefined;
          const prevSets = session.exercises[index].sets || [];
          const nextSetNumber = prevSets.reduce((m, s) => Math.max(m, Number(s.setNumber) || 0), 0) + 1;
          // Предписание — подход с ТЕМ ЖЕ номером (80/82.5/85), а не всегда первый:
          // иначе третий подход 85 кг сверялся с планом 80 кг и давал фальшивое −5.
          const planSets = plan?.exercises.find((ex) => ex.name === name)?.sets ?? [];
          const planTarget = planSets.length > 0 ? planSets[Math.min(nextSetNumber - 1, planSets.length - 1)] : null;
          // Вес 0 — «свой вес» только для упражнений без отягощения (турник/брусья/отжимания).
          // Для штанги/тренажёра такой подход должен быть отклонён, а не записан с тоннажем 0.
          // Флаг нативной стороны авторитетен: она видит `bodyweight` снапшота, а
          // эвристика по имени может не узнать упражнение и отклонила бы честный 0.
          const bodyweight = weight <= 0 && (it.bodyweight === true || isBodyweightExercise({ name }));
          const res = logSet(session, index, {
            setNumber: nextSetNumber,
            weightKg: weight,
            bodyweight,
            reps,
            rpe,
            rir,
            rirMissing,
            notes: String(it.notes ?? '').slice(0, 200),
            techniqueScore,
            pause: it.pause === true,
            setType: it.setType as any,
            side: it.side as any,
            plannedWeight: planTarget && planTarget.weight > 0 ? planTarget.weight : undefined,
            plannedReps: planTarget && planTarget.reps > 0 ? planTarget.reps : undefined,
            plannedRir: planTarget && planTarget.rir !== null ? planTarget.rir : undefined,
            // id элемента очереди: по нему повторная доставка не задвоит подход.
            ...(queueId ? { queueId } : {}),
            // fallback для старой сборки без id: та же метка ts = тот же подход.
            ...(sourceTs ? { sourceTs } : {}),
          });
          // Подход записан, только если живая сессия действительно легла в storage:
          // на квоте/в приватном режиме `saveActiveSession` вернёт false, и «+1 подход»
          // был бы ложью (подхода нет ни в живой сессии, ни в журнале). Такой элемент
          // не выбрасываем — хранилище может освободиться к следующему синку.
          // Запись прошлого дня уходит сразу в журнал (durationMinOverride 0 — длительность
          // неизвестна); живой ключ при этом не трогается: finishSessionWithSave его не чистит.
          const persisted = res.success
            ? retroItem || sameDayExisting
              ? finishSessionWithSave(
                  res.session,
                  res.session.notes || '',
                  sameDayExisting ? journalDurationMin(sameDayExisting, itemDay) : 0,
                ).saved
              : saveActiveSession(res.session, plan?.plannedSets, { plannedTotalMax: true })
            : false;
          if (persisted) {
            setsAdded += 1;
            // Повторная доставка того же элемента больше подход не запишет.
            if (retroItem) appendWidgetRetroDone(retroSignature);
            // Первый подход с рабочего стола сам запускает сессию (кроме записи дня).
            if (!reusable && !retroItem && !sameDayExisting) {
              workoutsStarted += 1;
              // Точный день сессии для следующих снапшотов (виджет не угадывает по именам).
              if (plan) writeActivePlanDay(res.session.sessionId, plan.dayIndex, res.session.date);
            }
          } else if (res.success) {
            keepRetry.push(it);
          }
          // Отказ самого logSet (вес 0 у штанги, повторы вне границ) — не сбой хранилища,
          // а неверные данные: повторять такой элемент бессмысленно, он не пройдёт никогда.
        }
      }
    } catch {
      // Один битый элемент не роняет остальные, но элемент из очереди уже выдран из
      // нативной стороны: без возврата в буфер он исчез бы молча. Повторим на следующем синке.
      if (it && it.type === 'set_add' && it.exerciseName) keepRetry.push(it);
      else if (it && (it.type === 'task' || it.type === 'task_add')) {
        const taskId = taskQueueItemId(it);
        if (taskId) dropPendingTaskRetries(keepRetry, taskId, it.type === 'task_add');
        keepRetry.push(it);
      } else if (it && NUTRITION_RETRY_TYPES.has(it.type)) {
        // Квота/приватный режим: запись в дневник или воду не легла — элемент
        // уже снят из нативной очереди, поэтому возвращаем его в отложенный буфер.
        keepRetry.push(it);
      }
    }
  }
  // Отложенные элементы переживают синк: успешные исчезают из списка, неудачные
  // остаются до следующего прохода (архив/квота могли освободиться).
  let retryWriteFailed = false;
  if (retryPendingAll.length > 0 || keepRetry.length > 0) {
    retryWriteFailed = !writeWidgetSetRetry(keepRetry);
  }
  // Задачи из виджета меняют расписание напоминаний: пересобираем отложенно,
  // чтобы серия быстрых правок схлопнулась в один пересчёт (как в UI).
  if (tasks > 0 || tasksAdded > 0) queueTaskNotificationSync();
  const persistedKeep = retryWriteFailed ? [] : keepRetry;
  const setsPending = persistedKeep.filter((it) => it && it.type === 'set_add').length;
  const tasksPending = persistedKeep.filter((it) => it && (it.type === 'task' || it.type === 'task_add')).length;
  return {
    waterMl,
    waterRemovedMl,
    foods,
    foodsRemoved,
    foodsEdited,
    tasks,
    tasksAdded,
    notesAdded,
    setsAdded,
    setsPending,
    ...(tasksPending > 0 ? { tasksPending } : {}),
    ...(retryWriteFailed ? { retryWriteFailed: true } : {}),
    ...(snoozeClearFailed ? { snoozeClearFailed: true } : {}),
    workoutsStarted,
    workoutsFinished,
  };
}

/**
 * Только виджет тренировки — живой прогресс во время проведения (APK).
 * Параллельные вызовы (подход → автосейв → событие, плюс синк после дрена)
 * коалесцируются: в полёте следующий вызов возвращает обещание сразу, а
 * лишняя строка виджета не бежит.
 */
let trainingPushInFlight: Promise<boolean> | null = null;
let trainingPushPending = false;

export function pushTrainingWidget(): Promise<boolean> {
  trainingPushPending = true;
  // Коалесцирование: второй вызов в полёте ждёт тот же проход и получает его
  // результат. Прежний `Promise.resolve(true)` сообщал «отправлено», когда отправки
  // ещё не было — на этом нельзя строить решение «показать/не показать».
  if (trainingPushInFlight) return trainingPushInFlight;
  const run = async (): Promise<boolean> => {
    let ok = true;
    try {
      do {
        trainingPushPending = false;
        ok = await syncTrainingWidget(collectTraining());
      } while (trainingPushPending);
    } catch {
      ok = false;
    }
    return ok;
  };
  // Флаг снимаем асинхронно: если `collectTraining()`/`syncTrainingWidget()` бросят
  // синхронно, `run()` закончится до присваивания ниже, и виджет навсегда застрял бы
  // на уже выполненном обещании (все следующие пуши возвращали бы старый результат).
  const p = run().finally(() => {
    trainingPushInFlight = null;
    // Вызов, пришедший между выходом из цикла и снятием флага, пометил
    // trainingPushPending, но его проход уже не запустится — его данные попали бы
    // на виджет только со следующим пушем. Запускаем проход сразу.
    if (trainingPushPending) void pushTrainingWidget();
  });
  trainingPushInFlight = p;
  return p;
}

/**
 * Полный цикл: забрать очередь -> применить -> запушить свежие снапшоты.
 * Безопасен везде; вне native виджеты просто не обновятся.
 */
/**
 * Единый компактный каталог продуктов для поиска на виджете:
 * свои продукты/избранное/недавние → сети РФ и маркетплейсы (RU_RETAIL) →
 * кафе/дели/клетчатка → FOOD_DB. Собирается на каждый синк (при изменении
 * избранного/своих продуктов версия меняется и каталог пересылается), но
 * `pushNutritionFoods` отправляет его по мосту только при смене версии.
 */
function foodCatalog(): NutritionFoodItem[] {
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const out: NutritionFoodItem[] = [];
  const seen = new Set<string>();
  const push = (food: any, source: string) => {
    if (out.length >= 2000 || !food || typeof food.name !== 'string' || !food.name.trim()) return;
    const kcal = Math.max(0, Number(food.kcal) || 0);
    if (kcal <= 0 || kcal > 900) return;
    const id = String(food.id ?? '')
      .trim()
      .slice(0, 64);
    const name = String(food.name).trim();
    const barcode = String(food.barcode ?? '').replace(/\D/g, '');
    const key = id ? `id:${id}` : `n:${name.toLowerCase().replace(/ё/g, 'е')}`;
    if (seen.has(key)) return;
    seen.add(key);
    const aliases = Array.isArray(food.aliases)
      ? food.aliases.filter((x: unknown): x is string => typeof x === 'string' && !!x.trim()).slice(0, 12)
      : Array.isArray(food.tags)
        ? food.tags.filter((x: unknown): x is string => typeof x === 'string' && !!x.trim()).slice(0, 8)
        : [];
    const portionRaw = servingQtyGrams(food) ?? Number(food.defaultPortion);
    const portionG = Number.isFinite(portionRaw) && Number(portionRaw) > 0 ? Math.round(Number(portionRaw)) : undefined;
    const item: NutritionFoodItem = {
      ...(id ? { id } : {}),
      name: name.slice(0, 64),
      kcal: Math.round(kcal),
      p: num(food.protein),
      f: num(food.fat),
      c: num(food.carbs),
      ...(food.brand ? { brand: String(food.brand).slice(0, 60) } : {}),
      ...(aliases.length ? { aliases } : {}),
      ...(portionG ? { portionG } : {}),
      ...(food.servingSize ? { servingLabel: String(food.servingSize).slice(0, 48) } : {}),
      ...(food.category ? { category: String(food.category).slice(0, 24) } : {}),
      source,
      ...(barcode.length >= 8 ? { verified: false } : {}),
    };
    out.push(item);
  };
  // 1. Свои продукты, избранное и недавние записи — у пользователя под рукой.
  for (const fav of safe(() => resolveFavorites(), [])) push(fav, 'favorite');
  for (const custom of safe(() => loadCustomFoods(), [])) push(custom, 'custom');
  let diary: Record<string, any> = {};
  try {
    diary = readDiaryV2() as unknown as Record<string, any>;
  } catch {
    /* пустой дневник */
  }
  const today = todayLocalISO();
  for (let n = 0; n < 21; n++) {
    const date = addDaysIso(today, -n);
    const meals = diary?.[date]?.meals;
    if (!meals || typeof meals !== 'object') continue;
    for (const items of Object.values(meals)) {
      if (!Array.isArray(items)) continue;
      for (const it of items) {
        if (!it || typeof it.name !== 'string') continue;
        const qty = qtyGrams(it.qty) || 100;
        if (!(Number(it.kcal) > 0)) continue;
        const factor = 100 / qty;
        push(
          {
            id: it.foodId || undefined,
            name: it.name,
            kcal: Number(it.kcal) * factor,
            protein: Number(it.p) * factor,
            fat: Number(it.f) * factor,
            carbs: Number(it.c) * factor,
            category: it.category,
          },
          'recent',
        );
      }
    }
  }
  // 2. Брендовый слой РФ (сети, маркетплейсы, кафе, дели, клетчатка).
  for (const f of RU_RETAIL_FOODS as any[]) push(f, 'ru_retail');
  for (const f of RU_CAFE_FOODS as any[]) push(f, 'ru_cafe');
  for (const f of RU_DELI_FOODS as any[]) push(f, 'ru_deli');
  for (const f of FIBER_FOODS as any[]) push(f, 'ru_fiber');
  // 3. Базовая FOOD_DB.
  for (const f of FOOD_DB as any[]) push(f, 'db');
  return out;
}

/** Для тестов/диагностики: что реально уходит в нативный поиск виджета. */
export function collectWidgetFoodCatalog(): NutritionFoodItem[] {
  return foodCatalog();
}

/** Синк в полёте — параллельный вызов не гоняет дрень отдельно. */
let draining = false;
/** Обещание текущего прохода: параллельный вызов ждёт его и видит тот же агрегат. */
let drainingPromise: Promise<WidgetSyncResult> | null = null;
/** Причина из параллельного вызова: после прохода синк перезапускается. */
let pendingReasons = false;

function zeroWidgetSyncResult(): WidgetSyncResult {
  return {
    drainedWaterMl: 0,
    drainedWaterRemovedMl: 0,
    drainedFoods: 0,
    drainedFoodsRemoved: 0,
    tasksToggled: 0,
    tasksAdded: 0,
    notesAdded: 0,
    setsAdded: 0,
    setsPending: 0,
    workoutsStarted: 0,
    workoutsFinished: 0,
    trainingOk: false,
    workoutOk: false,
    complianceOk: false,
    nutritionOk: false,
    calendarOk: false,
    notesOk: false,
  };
}

/**
 * Агрегат дрена за несколько проходов: числа суммируются, флаги «ок» — по «или».
 * Так вызывающий видит весь объём снятой очереди, а не только последний проход.
 */
function mergeWidgetSyncResult(total: WidgetSyncResult, pass: WidgetSyncResult): WidgetSyncResult {
  return {
    drainedWaterMl: total.drainedWaterMl + pass.drainedWaterMl,
    drainedWaterRemovedMl: total.drainedWaterRemovedMl + pass.drainedWaterRemovedMl,
    drainedFoods: total.drainedFoods + pass.drainedFoods,
    drainedFoodsRemoved: total.drainedFoodsRemoved + pass.drainedFoodsRemoved,
    tasksToggled: total.tasksToggled + pass.tasksToggled,
    tasksAdded: total.tasksAdded + pass.tasksAdded,
    notesAdded: total.notesAdded + pass.notesAdded,
    setsAdded: total.setsAdded + pass.setsAdded,
    // Уровень, а не сумма: сколько подходов ждёт записи после прохода.
    setsPending: Math.max(total.setsPending, pass.setsPending),
    ...(Math.max(total.tasksPending ?? 0, pass.tasksPending ?? 0) > 0
      ? { tasksPending: Math.max(total.tasksPending ?? 0, pass.tasksPending ?? 0) }
      : {}),
    ...(total.retryWriteFailed || pass.retryWriteFailed ? { retryWriteFailed: true } : {}),
    ...(total.snoozeClearFailed || pass.snoozeClearFailed ? { snoozeClearFailed: true } : {}),
    workoutsStarted: total.workoutsStarted + pass.workoutsStarted,
    workoutsFinished: total.workoutsFinished + pass.workoutsFinished,
    trainingOk: total.trainingOk || pass.trainingOk,
    workoutOk: total.workoutOk || pass.workoutOk,
    complianceOk: total.complianceOk || pass.complianceOk,
    nutritionOk: total.nutritionOk || pass.nutritionOk,
    calendarOk: total.calendarOk || pass.calendarOk,
    notesOk: total.notesOk || pass.notesOk,
  };
}

/**
 * Цель недели по тренировкам для «Итогов»/«Серии» — тот же источник, что у
 * хаба дневника (`useTrainingProfile().daysPerWeek` → `DiarySummaryHub`):
 * 0 — цель не задана (серия и «N/цель» считаются только по факту, без
 * выдуманного фолбэка); 1..7 — цель из профиля тренировок.
 */
function summaryWeeklyGoal(): number {
  const raw = safe(() => Number(loadTrainingProfile()?.daysPerWeek), 0);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.max(1, Math.min(7, Math.round(raw)));
}

function fmtSummarySet(weight: number, reps: number, units: ProfileUnits): string {
  const w = Math.max(0, Number(weight) || 0);
  const r = Math.max(0, Math.round(Number(reps) || 0));
  if (w > 0) return formatSetReps(w, r, units);
  if (r > 0) return `свой вес × ${r}`;
  return '—';
}

/**
 * Снапшот `summary_json` для home-виджетов W2–W4 («Итоги», «Серия», «Рекорд»).
 * Источник — `loadSessions()` (тот же журнал, что у виджетов «Тренировка»/
 * «Проведение»/«Комплаенс»); 90 дней и 12 недель, локальные ISO-даты,
 * разминочные подходы исключены из рабочего объёма/e1RM/PR. Ничего не
 * выдумывает: нет подходов — 0/пустые поля, дельта null без базы.
 */
export function collectSummary(): SummaryWidgetSnapshot {
  const today = todayLocalISO();
  const units = getProfileUnits();
  const sessions = safe(() => loadSessions(), [] as WorkoutSession[]);
  const list = (Array.isArray(sessions) ? sessions : []).filter(
    (s): s is WorkoutSession => !!s && typeof s === 'object',
  );
  const dateOf = (s: WorkoutSession): string => String((s as { date?: unknown }).date ?? '').slice(0, 10);

  const byDay = new Map<string, { sessions: number; sets: number; volumeKg: number; durationMin: number }>();
  const perSession: { date: string; sets: number; volumeKg: number; durationMin: number }[] = [];

  type ExStat = {
    bestE1rm: number;
    bestSetWeight: number;
    bestSetReps: number;
    bestWeight: number;
    bestReps: number;
    lastDate: string;
    lastWeight: number;
    lastReps: number;
    recentBest: number;
    prevBest: number;
    totalSets: number;
  };
  const exMap = new Map<string, ExStat>();
  const curWeekBest = new Map<string, { e1rm: number; weight: number; reps: number }>();
  const beforeWeekBest = new Map<string, number>();
  const prsRaw: SummaryWidgetPr[] = [];
  const curMon = mondayOfIso(today) || today;
  const recentFrom = addDaysIso(today, -27);
  const prevFrom = addDaysIso(today, -55);
  const prevTo = addDaysIso(today, -28);

  for (const s of list) {
    const date = dateOf(s);
    if (!isIsoDate(date)) continue;
    let sSets = 0;
    let sVolume = 0;
    const exercises = Array.isArray((s as { exercises?: unknown }).exercises)
      ? (s as { exercises: WorkoutSession['exercises'] }).exercises
      : [];
    for (const ex of exercises) {
      const exName = String((ex as { exerciseName?: unknown })?.exerciseName ?? '')
        .trim()
        .slice(0, 60);
      const rawSets = Array.isArray((ex as { sets?: unknown })?.sets)
        ? (ex as { sets: WorkoutSession['exercises'][number]['sets'] }).sets
        : [];
      let exBest = 0;
      let exBestW = 0;
      let exBestR = 0;
      let exBestWeight = 0;
      let exBestReps = 0;
      let exLastW = 0;
      let exLastR = 0;
      let exSets = 0;
      let hasSet = false;
      for (const st of rawSets) {
        const set = st as {
          weightKg?: unknown;
          reps?: unknown;
          setType?: unknown;
          isPR?: unknown;
        };
        if (String(set?.setType ?? '') === 'warmup') continue;
        const w = Math.max(0, Number(set?.weightKg) || 0);
        const r = Math.max(0, Number(set?.reps) || 0);
        if (w <= 0 && r <= 0) continue;
        exSets += 1;
        exLastW = w;
        exLastR = r;
        hasSet = true;
        sSets += 1;
        sVolume += w * r;
        if (w > exBestWeight) exBestWeight = w;
        if (r > exBestReps) exBestReps = r;
        const e1 = w > 0 && r > 0 ? epley1RM(w, r) : 0;
        if (e1 > exBest || (e1 === exBest && e1 > 0 && w > exBestW)) {
          exBest = e1;
          exBestW = w;
          exBestR = r;
        } else if (e1 === 0 && r > exBestR) {
          exBestW = w;
          exBestR = r;
        }
        if (exName && set?.isPR === true) {
          const value = w > 0 && r > 0 ? e1 : w > 0 ? w : r;
          prsRaw.push({
            exercise: exName,
            date,
            type: w > 0 && r > 0 ? 'e1rm' : w > 0 ? 'weight' : 'reps',
            weight: Math.round(w * 10) / 10,
            reps: r,
            value: Math.round(value * 10) / 10,
          });
        }
      }
      if (!exName || !hasSet) continue;
      let stat = exMap.get(exName);
      if (!stat) {
        stat = {
          bestE1rm: 0,
          bestSetWeight: 0,
          bestSetReps: 0,
          bestWeight: 0,
          bestReps: 0,
          lastDate: '',
          lastWeight: 0,
          lastReps: 0,
          recentBest: 0,
          prevBest: 0,
          totalSets: 0,
        };
        exMap.set(exName, stat);
      }
      if (exBest > stat.bestE1rm || (exBest === stat.bestE1rm && exBest > 0 && exBestW > stat.bestSetWeight)) {
        stat.bestE1rm = exBest;
        stat.bestSetWeight = exBestW;
        stat.bestSetReps = exBestR;
      } else if (exBest === 0 && exBestR > stat.bestSetReps) {
        stat.bestSetWeight = exBestW;
        stat.bestSetReps = exBestR;
      }
      if (exBestWeight > stat.bestWeight) stat.bestWeight = exBestWeight;
      if (exBestReps > stat.bestReps) stat.bestReps = exBestReps;
      stat.totalSets += exSets;
      if (date >= stat.lastDate) {
        stat.lastDate = date;
        stat.lastWeight = exLastW;
        stat.lastReps = exLastR;
      }
      if (exBest > 0) {
        if (date >= recentFrom && date <= today && exBest > stat.recentBest) stat.recentBest = exBest;
        if (date >= prevFrom && date <= prevTo && exBest > stat.prevBest) stat.prevBest = exBest;
        if (date >= curMon && date <= today) {
          const prev = curWeekBest.get(exName);
          if (!prev || exBest > prev.e1rm) {
            curWeekBest.set(exName, { e1rm: exBest, weight: exBestW, reps: exBestR });
          }
        } else if (date < curMon) {
          beforeWeekBest.set(exName, Math.max(beforeWeekBest.get(exName) || 0, exBest));
        }
      }
    }
    const durationMin = Math.max(0, Math.round(Number((s as { durationMin?: unknown }).durationMin) || 0));
    const setsRounded = Math.max(0, Math.round(sSets));
    const volRounded = Math.max(0, Math.round(sVolume));
    perSession.push({ date, sets: setsRounded, volumeKg: volRounded, durationMin });
    const agg = byDay.get(date) || { sessions: 0, sets: 0, volumeKg: 0, durationMin: 0 };
    agg.sessions += 1;
    agg.sets += setsRounded;
    agg.volumeKg += volRounded;
    agg.durationMin += durationMin;
    byDay.set(date, agg);
  }

  const days: SummaryWidgetDay[] = [];
  for (let i = 89; i >= 0; i -= 1) {
    const d = addDaysIso(today, -i);
    const a = byDay.get(d);
    days.push({
      date: d,
      sessions: a?.sessions ?? 0,
      sets: a?.sets ?? 0,
      volumeKg: a?.volumeKg ?? 0,
      durationMin: a?.durationMin ?? 0,
    });
  }

  const weeks: SummaryWidgetWeek[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    const start = addDaysIso(curMon, -i * 7);
    let sessions = 0;
    let sets = 0;
    let volumeKg = 0;
    let durationMin = 0;
    for (let d = 0; d < 7; d += 1) {
      const a = byDay.get(addDaysIso(start, d));
      if (!a) continue;
      sessions += a.sessions;
      sets += a.sets;
      volumeKg += a.volumeKg;
      durationMin += a.durationMin;
    }
    weeks.push({ start, sessions, sets, volumeKg, durationMin });
  }

  const goal = summaryWeeklyGoal();
  const countByWeek = new Map<string, number>();
  for (const p of perSession) {
    const ws = mondayOfIso(p.date);
    if (!ws) continue;
    countByWeek.set(ws, (countByWeek.get(ws) || 0) + 1);
  }
  const need = Math.max(1, goal);
  const qualifies = (ws: string) => (countByWeek.get(ws) || 0) >= need;
  let streakWeeks = 0;
  if (qualifies(curMon)) {
    let cur = curMon;
    while (qualifies(cur) && streakWeeks < 520) {
      streakWeeks += 1;
      cur = addDaysIso(cur, -7);
    }
  } else {
    let cur = addDaysIso(curMon, -7);
    while (qualifies(cur) && streakWeeks < 520) {
      streakWeeks += 1;
      cur = addDaysIso(cur, -7);
    }
  }

  // Дни отдыха считаем только по завершённым дням (пн..вчера): сегодняшний день
  // ещё идёт и не может быть «отдыхом» до его окончания (утром в пн — 0, не 1).
  const trainedBeforeToday = new Set<string>();
  for (const p of perSession) {
    if (p.date >= curMon && p.date < today) trainedBeforeToday.add(p.date);
  }
  let completedDays = 0;
  for (let i = 0; i < 7; i += 1) {
    if (addDaysIso(curMon, i) < today) completedDays += 1;
  }
  const restDaysThisWeek = Math.max(0, Math.min(completedDays, completedDays - trainedBeforeToday.size));

  const sorted = Array.from(exMap.entries()).sort((a, b) => {
    const [na, sa] = a;
    const [nb, sb] = b;
    if (sb.lastDate !== sa.lastDate) return sb.lastDate.localeCompare(sa.lastDate);
    if (sb.totalSets !== sa.totalSets) return sb.totalSets - sa.totalSets;
    return na.localeCompare(nb);
  });
  const exerciseOrder = sorted.slice(0, 40).map(([name]) => name);
  const exercises: Record<string, SummaryWidgetExercise> = {};
  for (const [name, stat] of sorted.slice(0, 40)) {
    const bestSet =
      stat.bestSetReps > 0 || stat.bestSetWeight > 0 ? fmtSummarySet(stat.bestSetWeight, stat.bestSetReps, units) : '—';
    const delta =
      stat.prevBest > 0 && stat.recentBest > 0 ? Math.round((stat.recentBest - stat.prevBest) * 10) / 10 : null;
    exercises[name] = {
      bestE1rm: Math.round(stat.bestE1rm * 10) / 10,
      bestWeight: Math.round(stat.bestWeight * 10) / 10,
      bestSet,
      lastDate: stat.lastDate,
      lastSet: stat.lastDate ? fmtSummarySet(stat.lastWeight, stat.lastReps, units) : '',
      delta4wKg: delta,
    };
  }

  const prsSeen = new Set<string>();
  const prs = prsRaw
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.value - a.value)
    .filter((p) => {
      const key = `${p.exercise}|${p.date}|${p.type}|${p.weight}|${p.reps}`;
      if (prsSeen.has(key)) return false;
      prsSeen.add(key);
      return true;
    })
    .slice(0, 5);

  let weekPr: SummaryWidgetSnapshot['weekPr'] = null;
  for (const [name, cur] of curWeekBest) {
    const prev = beforeWeekBest.get(name) || 0;
    if (!(prev > 0) || !(cur.e1rm > prev + 0.01)) continue;
    const deltaKg = Math.round((cur.e1rm - prev) * 10) / 10;
    if (!weekPr || deltaKg > weekPr.deltaKg) {
      weekPr = {
        exercise: name,
        text: `${fmtSummarySet(cur.weight, cur.reps, units)} · e1RM ${weightNumber(cur.e1rm, units)} ${weightUnitLabel(units)}`,
        deltaKg,
      };
    }
  }

  return {
    version: 1,
    updatedAt: Date.now(),
    units,
    goalSessionsPerWeek: Math.max(0, Math.min(7, goal)),
    streakWeeks,
    restDaysThisWeek,
    weeks,
    days,
    prs,
    weekPr,
    exerciseOrder,
    exercises,
  };
}

let summaryWidgetPushInFlight: Promise<boolean> | null = null;
let summaryWidgetPushPending = false;

/** Пересобрать и отправить `summary_json` (виджеты «Итоги»/«Серия»/«Рекорд»). */
export function pushSummaryWidget(): Promise<boolean> {
  summaryWidgetPushPending = true;
  if (summaryWidgetPushInFlight) return summaryWidgetPushInFlight;
  const run = async (): Promise<boolean> => {
    let ok = true;
    try {
      do {
        summaryWidgetPushPending = false;
        ok = await syncSummaryWidget(collectSummary());
      } while (summaryWidgetPushPending);
    } catch {
      ok = false;
    }
    return ok;
  };
  const p = run().finally(() => {
    summaryWidgetPushInFlight = null;
    if (summaryWidgetPushPending) void pushSummaryWidget();
  });
  summaryWidgetPushInFlight = p;
  return p;
}

async function doSyncAllWidgets(): Promise<WidgetSyncResult> {
  let drainedWaterMl = 0;
  let drainedWaterRemovedMl = 0;
  let drainedFoods = 0;
  let drainedFoodsRemoved = 0;
  let tasksToggled = 0;
  let tasksAdded = 0;
  let notesAdded = 0;
  let setsAdded = 0;
  let setsPending = 0;
  let tasksPending = 0;
  let retryWriteFailed = false;
  let snoozeClearFailed = false;
  let workoutsStarted = 0;
  let workoutsFinished = 0;
  try {
    const items = await drainWidgetQueue();
    // Workout-очередь читается без удаления: если прошлый ack не дошёл, тот же
    // элемент придёт снова. Уже применённые id отбрасываем, чтобы живой `set_add`
    // не записался в сессию второй раз.
    const appliedBefore = new Set(readWidgetAppliedIds());
    const fresh = items.filter((it) => {
      // Дедуп — только для workout-очереди: у питания id — это id задачи/заметки,
      // а не элемента очереди (см. WIDGET_WORKOUT_ITEM_TYPES).
      if (!isWorkoutQueueItem(it)) return true;
      const id = typeof it.id === 'string' ? it.id : '';
      return !id || !appliedBefore.has(id);
    });
    // Пустая нативная очередь не значит «нечего делать»: отложенный подход
    // (провал архива на прошлом синке) ждёт в JS-списке и повторяется здесь.
    const applied = applyWidgetQueue(fresh);
    drainedWaterMl = applied.waterMl;
    drainedWaterRemovedMl = applied.waterRemovedMl;
    drainedFoods = applied.foods;
    drainedFoodsRemoved = applied.foodsRemoved;
    tasksToggled = applied.tasks;
    tasksAdded = applied.tasksAdded;
    notesAdded = applied.notesAdded;
    setsAdded = applied.setsAdded;
    setsPending = applied.setsPending;
    tasksPending = applied.tasksPending ?? 0;
    retryWriteFailed = applied.retryWriteFailed === true;
    snoozeClearFailed = applied.snoozeClearFailed === true;
    workoutsStarted = applied.workoutsStarted;
    workoutsFinished = applied.workoutsFinished;
    // Подтверждаем ВСЕ пришедшие id, включая отброшенные дубли: иначе сбой ack
    // оставлял бы элемент в нативной очереди навсегда. Иды питания native-ack
    // игнорирует — он фильтрует только workout-очередь. Элементы, которые
    // `applyWidgetQueue` не смог сохранить (подходы/задачи), тоже подтверждаем:
    // они уже лежат в `he_widget_set_retry_v1` и будут повторены оттуда.
    const ids = widgetQueueIds(items);
    if (ids.length > 0) {
      // В applied-ids — только id элементов workout-очереди: id питания к ней
      // отношения не имеет. Ack получает все пришедшие id: native сам отбросит
      // те, которых нет в workout-очереди.
      appendWidgetAppliedIds(widgetQueueIds(items.filter((it) => isWorkoutQueueItem(it))));
      await ackWorkoutQueue(ids);
    }
  } catch {
    /* очередь недоступна */
  }
  // A2: пушим без ожидания: виджет необязательный слой — подходы из очереди должны
  // появляться на пульте сразу (срабатывает только если есть применённые подходы).
  if (setsAdded > 0) void pushTrainingWidget();
  const t = collectTraining();
  const wo = collectWorkout();
  const c = collectCompliance();
  const n = collectNutrition();
  const cal = collectCalendar();
  const nt = collectNotes();
  const sum = collectSummary();
  const [trainingOk, workoutOk, complianceOk, nutritionOk, calendarOk, notesOk] = await Promise.all([
    syncTrainingWidget(t).catch(() => false),
    syncWorkoutWidget(wo).catch(() => false),
    syncComplianceWidget(c).catch(() => false),
    syncNutritionWidget({
      kcal: n.kcal,
      targetKcal: n.targetKcal,
      protein: n.protein,
      fat: n.fat,
      carbs: n.carbs,
      targetProtein: n.targetProtein,
      targetFat: n.targetFat,
      targetCarbs: n.targetCarbs,
      waterMl: n.waterMl,
      waterTargetMl: n.waterTargetMl,
      lastFood: n.lastFood,
      days: n.days,
      quick: n.quick,
      quickGroups: n.quickGroups,
      meals: n.meals,
      periods: n.periods,
    }).catch(() => false),
    syncCalendarWidget(cal).catch(() => false),
    syncNotesWidget(nt).catch(() => false),
    syncSummaryWidget(sum).catch(() => false),
  ]);
  // A2: дрень обновил хранилище — живые виджеты должны узнать об этом сразу
  // (снапшот тренировки после дрена подходов уже улетел вызовом выше, виджет
  // «Проведение» — после дрена тренировки). Пушим без ожидания: виджет
  // необязательный слой.
  if (workoutsFinished > 0) {
    void pushWorkoutWidget();
  }
  // Каталог продуктов для поиска в нативном редакторе еды: уходит один раз на
  // версию FOOD_DB (иначе каждый синк гонял бы ~700 позиций через мост).
  const nutritionCatalog = foodCatalog();
  void pushNutritionFoods(nutritionCatalog, nutritionFoodsVersion(nutritionCatalog)).catch(() => false);
  return {
    drainedWaterMl,
    drainedWaterRemovedMl,
    drainedFoods,
    drainedFoodsRemoved,
    tasksToggled,
    tasksAdded,
    notesAdded,
    setsAdded,
    setsPending,
    ...(tasksPending > 0 ? { tasksPending } : {}),
    ...(retryWriteFailed ? { retryWriteFailed: true } : {}),
    ...(snoozeClearFailed ? { snoozeClearFailed: true } : {}),
    workoutsStarted,
    workoutsFinished,
    trainingOk,
    workoutOk,
    complianceOk,
    nutritionOk,
    calendarOk,
    notesOk,
  };
}

/**
 * Полный цикл с сериалом: забрать очередь -> применить -> запушить свежие
 * снапшоты. Безопасен везде; вне native виджеты просто не обновятся.
 *
 * Гонка: пока проход в полёте, второй синк не начинает дрень отдельно — он
 * помечает причину (`pendingReasons`) и получает ТО ЖЕ обещание, чтобы видеть
 * настоящий результат дрена, а не нули. Завершившийся проход перезапускает
 * синк после себя внутри того же обещания: то, что пришло во время дрена, не
 * теряется, а суммы проходов складываются в общий агрегат для всех, кто ждал.
 */
export function syncAllWidgets(): Promise<WidgetSyncResult> {
  if (draining && drainingPromise) {
    pendingReasons = true;
    return drainingPromise;
  }
  draining = true;
  drainingPromise = (async (): Promise<WidgetSyncResult> => {
    let total = zeroWidgetSyncResult();
    try {
      do {
        pendingReasons = false;
        const pass = await doSyncAllWidgets();
        total = mergeWidgetSyncResult(total, pass);
      } while (pendingReasons);
    } catch {
      /* проход упал — отдаём уже собранный агрегат */
    }
    return total;
  })().finally(() => {
    draining = false;
    drainingPromise = null;
    // Причина могла прийти между последней проверкой while и этим finally:
    // не оставляем её до следующего ручного синка.
    if (pendingReasons) {
      pendingReasons = false;
      void syncAllWidgets();
    }
  });
  return drainingPromise;
}

/**
 * Держит виджеты в согласии с приложением в тот же момент, а не только при
 * следующем возврате в приложение: подписывается на правки дневника питания
 * (`writeDiaryV2` → слушатели), на публикацию целей Плана, на правку плана
 * тренировок и на утренний чек-ин готовности — и пере-пушивает снапшоты с
 * дебаунсом (правка дня — это десятки записей подряд).
 *
 * Без этого цифры на столе отставали: пользователь добавлял еду, сворачивал
 * приложение — а виджет показывал прежние КБЖУ до следующего открытия. Чек-ин
 * же меняет объём/RIR дня: виджет «Проведение» должен увидеть новую раскладку
 * сразу.
 *
 * Возвращает функцию отписки.
 */
export function watchNutritionForWidgets(delayMs = 1200): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void syncAllWidgets().catch(() => {
        /* виджеты — необязательный слой */
      });
    }, delayMs);
  };
  const offDiary = onDiaryChangeV2(schedule);
  // Правка/публикация плана — тот же дебаунс: «Тренировка», «Проведение» и
  // календарь должны увидеть новый день сразу, а не после возврата в приложение.
  const offPlRuntime = onPlRuntimeSaved(schedule);
  try {
    window.addEventListener(PLAN_TARGETS_EVENT, schedule);
  } catch {
    /* SSR/jsdom без window — молча */
  }
  // Утренний чек-ин готовности меняет объём/RIR сегодняшнего дня: виджет
  // «Проведение» пересобирает план тем же дебаунсом.
  try {
    window.addEventListener(PL_CHECKIN_EVENT, schedule);
  } catch {
    /* SSR/jsdom без window — молча */
  }
  return () => {
    if (timer) clearTimeout(timer);
    offDiary();
    offPlRuntime();
    try {
      window.removeEventListener(PLAN_TARGETS_EVENT, schedule);
    } catch {
      /* ignore */
    }
    try {
      window.removeEventListener(PL_CHECKIN_EVENT, schedule);
    } catch {
      /* ignore */
    }
  };
}
