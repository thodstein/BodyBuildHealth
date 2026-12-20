/**
 * widget-bridge.ts — JS-фасад homescreen-виджетов APK.
 *
 * Контракт как у native-bridge: безопасен на ЛЮБОЙ платформе.
 * - native (APK): Capacitor-плагин WidgetBridge (SharedPreferences + AppWidgetManager);
 * - telegram/web: виджетов нет — вызовы молча уходят в localStorage-фолбэк
 *   (очередь и снапшоты продолжают работать для тестов/логики, UI их не показывает).
 *
 * Telegram Mini App поведением не меняется: ни один вызов не бросает наружу.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export type WidgetKind =
  | 'training'
  | 'workout'
  | 'timer'
  | 'compliance'
  | 'summary'
  | 'streak'
  | 'record'
  | 'nutrition'
  | 'nutrition_panel'
  | 'water'
  | 'calendar'
  | 'notes';

/** День агрегата для виджетов «Итоги»/«Серия»/«Рекорд» (90 дней, локальные ISO-даты). */
export interface SummaryWidgetDay {
  date: string;
  sessions: number;
  sets: number;
  volumeKg: number;
  durationMin: number;
}

/** Неделя агрегата (12 недель с понедельника, по возрастанию даты; последняя — текущая). */
export interface SummaryWidgetWeek {
  start: string;
  sessions: number;
  sets: number;
  volumeKg: number;
  durationMin: number;
}

export interface SummaryWidgetPr {
  exercise: string;
  date: string;
  type: 'e1rm' | 'weight' | 'reps';
  weight: number;
  reps: number;
  value: number;
}

export interface SummaryWidgetExercise {
  bestE1rm: number;
  bestWeight: number;
  bestSet: string;
  lastDate: string;
  lastSet: string;
  /** Прирост лучшего e1RM за 4 недели к предыдущим 4 неделям; null — нет базы. */
  delta4wKg: number | null;
}

/**
 * Снапшот `summary_json` для home-виджетов W2–W4 («Итоги», «Серия», «Рекорд»).
 * Пишется из `collectSummary()`; нативная сторона только форматирует/суммирует
 * готовые поля — без пересчёта e1RM в Java.
 */
export interface SummaryWidgetSnapshot {
  version: 1;
  updatedAt: number;
  /** Единицы отображения профиля: числа/структуры остаются кг, строки — в этих единицах. */
  units: 'metric' | 'imperial';
  goalSessionsPerWeek: number;
  streakWeeks: number;
  restDaysThisWeek: number;
  weeks: SummaryWidgetWeek[];
  days: SummaryWidgetDay[];
  prs: SummaryWidgetPr[];
  weekPr: { exercise: string; text: string; deltaKg: number } | null;
  /** Порядок упражнений для дефолта виджета «Рекорд» (топ-40, самые свежие/активные первыми). */
  exerciseOrder: string[];
  exercises: Record<string, SummaryWidgetExercise>;
}
export type WidgetTarget =
  | 'training'
  | 'training_run'
  | 'training_quick'
  /** Тап по W2/W3: «Итоги» дневника на выбранном периоде (`summaryPeriod`). */
  | 'training_summary'
  /** Тап по W4: лист выбранного упражнения (`exercise`). */
  | 'training_exercise'
  | 'nutrition'
  | 'nutrition_add'
  | 'nutrition_scan'
  | 'nutrition_photo'
  | 'nutrition_card_import'
  | 'support'
  | 'calendar'
  | 'notes'
  | 'home';
export type TimerAction = 'preset' | 'start' | 'pause' | 'toggle' | 'reset';

export interface QueuedItem {
  type:
    | 'water'
    | 'water_remove'
    | 'food'
    | 'food_remove'
    /** Правка порции записи (тап по строке списка дня на виджете). */
    | 'food_qty'
    | 'task'
    | 'task_add'
    | 'note_add'
    | 'set_add'
    | 'workout_start'
    | 'workout_finish'
    /** Отдых с виджета/уведомления: изменение на deltaSec (±15) / пропуск. */
    | 'rest_add'
    | 'rest_skip'
    /** Отмена последнего подхода, записанного с виджета/уведомления. */
    | 'set_undo'
    /** Пауза/продолжение тренировки с уведомления. */
    | 'workout_pause';
  ml?: number;
  name?: string;
  kcal?: number;
  p?: number;
  f?: number;
  c?: number;
  meal?: string;
  /** Порция, г (необязательно; по умолчанию 100 — как в дневнике). */
  qty?: number;
  /**
   * id продукта из `FOOD_DB` (для type='food'): без него запись, добавленная с
   * виджета, выглядела в дневнике как блюдо без продукта — избранное, состав и
   * «полезность» такой записи не узнавали.
   */
  foodId?: string;
  /** Для type='food': явный источник/состояние записи (если прислала нативная сторона). */
  source?: string;
  foodState?: string;
  /** Для type='food_remove' и type='food_qty': позиция внутри приёма. */
  index?: number;
  /** Для type='food_remove' («✕» на виджете) и type='task_add': ISO-дата дня. */
  date?: string;
  /* --- Подход из виджета «Проведение» (type='set_add') --- */
  /** Упражнение, к которому относится подход (имя из плана/живой сессии). */
  exerciseName?: string;
  weight?: number;
  reps?: number;
  rpe?: number;
  rir?: number;
  /**
   * Для type='set_add': поле RIR не трогали (Android шлёт `rir: 0` как заполнитель).
   * Без признака 0 неотличим от честного «до отказа».
   */
  rirMissing?: boolean;
  /** Оценка техники 3/4/5 (как в проведении тренировки). */
  technique?: number;
  /** Пауза на груди (жим, IPF-стиль). */
  pause?: boolean;
  /**
   * Для type='set_add': нативная сторона знает, что упражнение без отягощения
   * (snapshot `bodyweight`). Тогда вес 0 — «свой вес», даже если JS не узнал имя.
   */
  bodyweight?: boolean;
  notes?: string;
  /** Для type='set_add': тип подхода (warmup/work/drop/failure) и сторона L/R. */
  setType?: string;
  side?: string;
  /** Для type='rest_add': сдвиг отдыха в секундах (может быть отрицательным). */
  deltaSec?: number;
  /** Для type='workout_pause': целевое состояние паузы. */
  paused?: boolean;
  /** Для type='set_undo': какой подход отменять (если нет queueId). */
  queueId?: string;
  setNumber?: number;
  /** Для type='task': id задачи и её новое состояние «сделано». */
  id?: string;
  done?: boolean;
  /** Для type='task_add': дата (то же поле `date` выше), время HH:MM и приоритет. */
  time?: string | null;
  priority?: string;
  /** Для type='task_add' / 'note_add': заголовок быстрого добавления. */
  title?: string;
  /** Для type='note_add': текст заметки. */
  body?: string;
  /** Для type='note_add': пункты чек-листа из быстрого редактора. */
  checklist?: { id: string; text: string; done?: boolean }[];
  ts: number;
}

export interface TimerState {
  running: boolean;
  remainingSec: number;
  durationSec: number;
}

/**
 * Агрегат питания за период (день / неделя / месяц) для виджета аналитики.
 *
 * `days` — сколько дней периода реально содержат записи еды: это знаменатель
 * среднего «в день». Пустые дни не разбавляют среднее нулями, иначе неделя с
 * одной записью показывала бы «средне 300 ккал» вместо честного «один день».
 */
export interface NutritionPeriodStats {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  waterMl: number;
  /** Дней с записями еды в периоде. */
  days: number;
  /** Дней с записью воды в периоде. */
  waterDays: number;
}

/** Последняя запись еды дня — источник для кнопки «↩» на виджете «Питание». */
export interface NutritionLastFood {
  name: string;
  /** Подпись приёма пищи, как в дневнике (Завтрак/Обед/Ужин/Перекус). */
  meal: string;
  /** ISO-дата дня записи: «↩» снимает запись именно этого дня. */
  date?: string;
  /** Позиция внутри приёма — точный адрес записи для отмены. */
  index?: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  /** Порция, г. */
  qty?: number;
}

/**
 * Сколько позиций дня попадает в снапшот (и в список на виджете).
 *
 * Дневник показывает все записи. Прежний предел 20 молча отрезал хвост дня:
 * у тех, кто пишет по 10–12 позиций за приём, 21-я запись (обычно новые блюда
 * ужина) пропадала из виджета, оставаясь в дневнике. 50 — с запасом, при этом
 * снапшот остаётся компактным (7 дней × 50 строк).
 */
export const WIDGET_DAY_ITEMS_CAP = 50;

/**
 * Позиция дня для списка на виджете «Питание».
 *
 * `meal` + `index` — адрес записи в `nutrition_diary_v2` (массив приёма), по
 * нему кнопка «✕» удаляет именно эту строку, а не «последнюю вообще».
 */
export interface NutritionDayItem {
  name: string;
  kcal: number;
  /** Белки, г (порции). */
  p: number;
  /** Жиры, г. */
  f: number;
  /** Углеводы, г. */
  c: number;
  meal: string;
  index: number;
  /** Порция, г. */
  qty?: number;
  /** id продукта в `FOOD_DB`: чип «недавнее» кладёт его в очередь `food`. */
  foodId?: string;
}

/** День дневника для виджета: итоги и позиции (список + листание дат). */
export interface NutritionDaySnapshot {
  kcal: number;
  p: number;
  f: number;
  c: number;
  waterMl: number;
  items: NutritionDayItem[];
}

/** Блюдо для чипа «недавние / избранное»: тап = запись без ввода КБЖУ. */
export interface NutritionQuickFood {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  /** Порция, г (по умолчанию 100 — как в дневнике). */
  qty?: number;
  meal?: string;
  /** id продукта в `FOOD_DB`: тап по чипу добавляет продукт, а не безымянное блюдо. */
  foodId?: string;
  /** true — из избранного (⭐), false — из недавних записей. */
  fav?: boolean;
  /**
   * Группа умного чипа: usual (обычный приём), repeat (как вчера),
   * favorite (избранное на приём), recent (недавнее), plan (из плана).
   * Для usual/repeat `meal` задан явно — тап пишет в тот же приём.
   */
  group?: 'usual' | 'repeat' | 'favorite' | 'recent' | 'plan';
}

/**
 * Снапшот дня для homescreen-виджета «Питание» (как сводка FatSecret):
 * остаток калорий, Б/Ж/У и вода — факт и цель.
 */
export interface NutritionWidgetSnapshot {
  /** Версия контракта снапшота: 2 — добавлены updatedAt и quickGroups. */
  v?: number;
  /** Когда снапшот собран (мс) — виджет показывает «обновлено HH:MM». */
  updatedAt?: number;
  kcal: number;
  targetKcal: number;
  protein: number;
  fat: number;
  carbs: number;
  targetProtein: number;
  targetFat: number;
  targetCarbs: number;
  waterMl: number;
  waterTargetMl: number;
  /**
   * Последняя запись еды за сегодня. Виджет показывает по ней кнопку «↩»:
   * отменить ошибочную порцию можно, не открывая приложение. После отмены
   * JS пересоберёт снапшот и подставит предыдущую запись.
   */
  lastFood?: NutritionLastFood;
  /**
   * Последние дни дневника (сегодня и до 6 назад), ключ — ISO-дата. Виджет
   * листает дату «‹ ›», не открывая приложение, и берёт итоги/позиции отсюда.
   */
  days?: Record<string, NutritionDaySnapshot>;
  /** Чипы быстрого добавления: избранное и недавние блюда (legacy-порядок). */
  quick?: NutritionQuickFood[];
  /**
   * Умные чипы (v2): обычные приёмы, «как вчера», избранное на текущий приём,
   * недавние. Виджет показывает их вместо/в дополнение к `quick`; старые
   * снапшоты без поля продолжают работать через `quick`.
   */
  quickGroups?: NutritionQuickFood[];
  /**
   * Приёмы пищи дневника: пресеты и свои (`he_custom_meals`). Нативный
   * редактор еды строит по ним чипы — иначе выбор ограничен четырьмя
   * приёмами, а «Полдник» или свой приём записать с виджета нельзя.
   */
  meals?: string[];
  /**
   * Готовые агрегаты за день/неделю/месяц: нативный виджет переключает период
   * (и настраивает halves двойного виджета) без обращения к WebView.
   */
  periods?: {
    day: NutritionPeriodStats;
    week: NutritionPeriodStats;
    month: NutritionPeriodStats;
  };
}

/** Задача для виджета «Календарь» (агенда дня, как в TickTick). */
export interface CalendarWidgetTask {
  id: string;
  title: string;
  /** HH:MM или пусто. */
  time: string;
  done: boolean;
  /** none|low|medium|high — для точки приоритета. */
  priority: string;
  /**
   * Тип события: task (личное дело), training (тренировка по графику),
   * supp (приём БАД), pharma (фарма/инъекция). Неизвестное → task.
   */
  kind?: string;
}

/**
 * Задача широкого диапазона для режимов «неделя»/«месяц»: виджет рисует
 * календарь без WebView, поэтому дата едет вместе с задачей.
 */
export interface CalendarWidgetItem extends CalendarWidgetTask {
  /** YYYY-MM-DD локальная дата задачи. */
  date: string;
}

export interface CalendarWidgetSnapshot {
  /** YYYY-MM-DD локальная дата дня. */
  date: string;
  /** Человеческая подпись: «сб, 7 нояб.». */
  dateLabel: string;
  tasks: CalendarWidgetTask[];
  /** Всего задач на день (может быть больше, чем поместилось в tasks). */
  total: number;
  done: number;
  /** Просроченных задач (до сегодня, не закрыты). */
  overdue: number;
  /**
   * Задачи вокруг сегодняшнего дня (прошлое+будущее) для переключения
   * «день / неделя / месяц» прямо на рабочем столе. Опционально — старые
   * снапшоты без items продолжают работать.
   */
  items?: CalendarWidgetItem[];
}

/** Заметка для виджета «Заметки». */
export interface NotesWidgetNote {
  id: string;
  title: string;
  /** Прогресс чек-листа: сколько пунктов выполнено. */
  done: number;
  total: number;
  /**
   * Сколько у заметки файлов (фото/аудио). Нативная часть рисует по этому полю
   * «📎» — без него значок молча пропадёт, ошибки не будет.
   */
  files: number;
}

export interface NotesWidgetSnapshot {
  notes: NotesWidgetNote[];
  total: number;
  pinned: number;
}

/** Упражнение дня для виджета «Проведение тренировки». */
export interface WorkoutWidgetExercise {
  name: string;
  /** План строкой: «4×8 · 80 кг · RIR 2». */
  plan: string;
  /** Сколько подходов уже записано. */
  done: number;
  /** Сколько подходов в плане. */
  planned: number;
  /** Вес/повторы/RIR для подстановки в диалог (последний сет или план). */
  weight: number;
  reps: number;
  /**
   * RIR последнего подхода или плана. `null` — ни в последнем подходе, ни в плане
   * RIR не назначен; подставлять 0 нельзя (0 значит «до отказа»).
   */
  rir: number | null;
  /** Отдых между подходами, сек. */
  restSec: number;
  /**
   * Упражнение с собственным весом (подтягивания/брусья/отжимания): нативный «＋»
   * по этому флагу разрешает вес 0, не считая его ошибкой ввода.
   */
  bodyweight?: boolean;
  /** Последний фактический подход (для строки «80×8 → 82.5×8»). */
  lastSet?: { weight: number; reps: number; rir: number | null; setType?: string } | null;
  /**
   * Следующая цель для one-tap «✓»: незаписанный плановый подход, либо повтор
   * последнего факта (extra=true), когда план исчерпан.
   */
  nextSet?: {
    weight: number;
    reps: number;
    rir: number | null;
    setNumber: number;
    total: number;
    extra?: boolean;
    setType?: string;
  } | null;
  /** Текущее (первое незавершённое) упражнение — подсветка строки. */
  isNext?: boolean;
  /** Сколько внеплановых подходов уже записано сверх плана. */
  extra?: number;
}

/** Состояние отдыха живой сессии для виджета/уведомления. */
export interface WorkoutWidgetRest {
  active: boolean;
  running: boolean;
  /** Абсолютный конец отсчёта (ms epoch): нативный Chronometer считает сам. */
  endAtMs: number;
  totalSec: number;
  remainingSec: number;
  pausedSec?: number;
  /** Режим секундомера: отдых считается вверх, endAtMs=0. */
  countUp?: boolean;
  /** Момент старта секундомера (ms epoch) для системного Chronometer. */
  countUpStartedAtMs?: number;
  /** Прошедшие секунды секундомера (для паузы/фолбэка). */
  elapsedSec?: number;
  source?: 'plan' | 'preset' | 'custom' | 'exercise' | 'rest';
  sourceLabel?: string;
  exerciseIndex?: number;
  exerciseName?: string;
  nextLabel?: string;
}

/** Текущий подход/цель для live-уведомления и компактного виджета. */
export interface WorkoutWidgetCurrent {
  exerciseIndex: number;
  exerciseName: string;
  setNumber: number;
  setTotal: number;
  targetWeight: number;
  targetReps: number;
  targetRir: number | null;
  prevWeight?: number;
  prevReps?: number;
  prevRir?: number | null;
  nextExerciseName?: string;
  weightStep?: number;
}

export interface WorkoutWidgetLastSet {
  queueId?: string;
  exerciseName: string;
  setNumber: number;
  weight: number;
  reps: number;
  at: number;
}

/**
 * Снапшот «проведения тренировки»: упражнения назначенной на сегодня сессии
 * и прогресс подходов. Заполняется из живой сессии, а если её нет — из плана
 * дня (`he_pl_runtime`) по графику тренировок профиля.
 */
export interface WorkoutWidgetSnapshot {
  title: string;
  subtitle: string;
  /** Живая сессия: кнопка меняется на «Завершить». */
  live: boolean;
  /** Время начала живой сессии, HH:MM. */
  startedAt: string;
  setsDone: number;
  setsPlanned: number;
  volumeKg: number;
  /** Единицы отображения профиля; числа/очередь остаются кг, подписи — в этих единицах. */
  units?: 'metric' | 'imperial';
  progress: number;
  /** Подпись дня плана («День 2 · Верх»); пусто — плана нет. */
  dayLabel?: string;
  /** Индекс дня плана: по нему JS восстанавливает упражнения при записи сета. */
  dayIndex: number;
  /** Сколько дней в плане (0 — плана нет): по нему виджет рисует «День N/M». */
  planDays?: number;
  /** Названия ВСЕХ дней плана (индекс = день): пикер дня показывает их вместо «День N». */
  dayLabels?: string[];
  exercises: WorkoutWidgetExercise[];
  /** Отдых живой сессии (для виджета/ongoing-уведомления). */
  rest?: WorkoutWidgetRest | null;
  /** Текущий подход и цель (live). */
  current?: WorkoutWidgetCurrent | null;
  /** Последний записанный подход (для undo с виджета/уведомления). */
  lastSet?: WorkoutWidgetLastSet | null;
  /** Тренировка на паузе. */
  paused?: boolean;
  /** Можно отменить последний подход. */
  canUndo?: boolean;
  /** Прошедшие секунды сессии (без пауз) — для уведомления. */
  elapsedSec?: number;
  /** Шаг веса текущего упражнения из профиля зала. */
  weightStep?: number;
}

interface WidgetBridgeNative {
  syncTraining(o: {
    title: string;
    subtitle: string;
    meta: string;
    progress?: number;
    live?: boolean;
    actionLabel?: string;
    actionTarget?: string;
  }): Promise<{ ok: boolean }>;
  syncCompliance(o: { pct: number; label: string; detail: string }): Promise<{ ok: boolean }>;
  syncNutrition(o: NutritionWidgetSnapshot): Promise<{ ok: boolean }>;
  /** Каталог продуктов для поиска в нативном редакторе еды (пишется один раз). */
  syncNutritionFoods(o: { items: string; version: string }): Promise<{ ok: boolean }>;
  syncCalendar(o: CalendarWidgetSnapshot): Promise<{ ok: boolean }>;
  syncNotes(o: NotesWidgetSnapshot): Promise<{ ok: boolean }>;
  syncWorkout(o: WorkoutWidgetSnapshot): Promise<{ ok: boolean }>;
  syncSummary(o: SummaryWidgetSnapshot): Promise<{ ok: boolean }>;
  queueWater(o: { ml: number }): Promise<{ ok: boolean; queue: number }>;
  queueNutrition(o: {
    name: string;
    kcal: number;
    p: number;
    f: number;
    c: number;
    meal: string;
    qty?: number;
  }): Promise<{ ok: boolean; queue: number }>;
  queueTaskToggle(o: { id: string; done: boolean }): Promise<{ ok: boolean; queue: number }>;
  /** Очередь ПИТАНИЯ (вода/еда/задачи/заметки). Подходы — в `drainWorkoutQueue`. */
  drainQueue(): Promise<{ items: string; count: number }>;
  /**
   * Очередь подходов/тренировок отдельно от питания: «＋» на виджете не должен
   * ждать дрена дневника. Новая сборка APK с `readOnly:true` читает её БЕЗ
   * удаления — после применения JS подтверждает элементы через `ackWorkoutQueue`.
   * Без флага (старый JS) native снимает очередь на drain, как раньше: смешанные
   * версии APK/JS не должны ни терять подходы, ни применять их дважды.
   */
  drainWorkoutQueue(o?: { readOnly?: boolean }): Promise<{ items: string; count: number }>;
  /**
   * Подтвердить применённые элементы workout-очереди: native снимает только
   * перечисленные id, очередь питания не трогает. На старых сборках метода нет.
   */
  ackWorkoutQueue(o: { ids: string[] }): Promise<{ ok: boolean; queue: number }>;
  queueSize(): Promise<{ queue: number }>;
  timerCommand(o: { action: string; seconds: number }): Promise<TimerState>;
  getTimerState(): Promise<TimerState>;
  /** День/упражнение/период «Итогов» из виджета (опционально — старые сборки). */
  getLaunchTarget(): Promise<{
    target: string | null;
    dayIndex?: number;
    exercise?: string;
    summaryPeriod?: string;
  }>;
  /** Share-карточка товара из системного «Поделиться» (опционально — старые сборки). */
  getFoodCardShare(): Promise<{ ok: boolean; text: string; imageBase64: string; mime: string; at: number }>;
  /** Системные настройки уведомлений приложения (Android; опционально — старые сборки). */
  openNotificationSettings(): Promise<{ ok: boolean }>;
  requestPinWidget(o: { kind: string }): Promise<{ requested: boolean; reason?: string }>;
  getWidgetOpacity(): Promise<{ opacity: number }>;
  setWidgetOpacity(o: { opacity: number }): Promise<{ ok: boolean; opacity: number }>;
  refreshAll(): Promise<{ ok: boolean }>;
}

const FB_QUEUE = 'he_widget_fallback_queue';
const FB_PREFIX = 'he_widget_fallback_';

function storageGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* quota — silent */
  }
}

function storageRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** True только внутри нативного Capacitor WebView (APK). */
export function isNativeWidgetHost(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

let cachedPlugin: WidgetBridgeNative | null | undefined;
function plugin(): WidgetBridgeNative | null {
  if (cachedPlugin !== undefined) return cachedPlugin;
  try {
    if (!isNativeWidgetHost()) {
      cachedPlugin = null;
      return null;
    }
    cachedPlugin = registerPlugin<WidgetBridgeNative>('WidgetBridge');
    return cachedPlugin;
  } catch {
    cachedPlugin = null;
    return null;
  }
}

/** Только для тестов: сбросить кэш плагина. */
export function resetWidgetBridgeCache(): void {
  cachedPlugin = undefined;
}

export function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function clampMl(ml: number): number {
  if (!Number.isFinite(ml) || ml <= 0) return 250;
  return Math.min(2000, Math.round(ml));
}

/** MM:SS для виджета таймера и UI. */
export function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? '0' + m : m}:${r < 10 ? '0' + r : r}`;
}

export function parseQueueItems(raw: string): QueuedItem[] {
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (it): it is QueuedItem =>
        !!it &&
        typeof it === 'object' &&
        (it.type === 'water' ||
          it.type === 'water_remove' ||
          it.type === 'food' ||
          it.type === 'food_remove' ||
          it.type === 'food_qty' ||
          it.type === 'task' ||
          it.type === 'task_add' ||
          it.type === 'note_add' ||
          it.type === 'set_add' ||
          it.type === 'workout_start' ||
          it.type === 'workout_finish' ||
          it.type === 'rest_add' ||
          it.type === 'rest_skip' ||
          it.type === 'set_undo' ||
          it.type === 'workout_pause'),
    );
  } catch {
    return [];
  }
}

function fbReadQueue(): QueuedItem[] {
  return parseQueueItems(storageGet(FB_QUEUE) ?? '[]');
}

function fbWriteQueue(items: QueuedItem[]): void {
  try {
    storageSet(FB_QUEUE, JSON.stringify(items.slice(-50)));
  } catch {
    /* ignore */
  }
}

function fbSnapshot(key: string, value: unknown): void {
  try {
    storageSet(FB_PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function readFallbackSnapshot(key: string): unknown {
  try {
    const raw = storageGet(FB_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ---------------- sync ---------------- */

export interface TrainingWidgetInput {
  title: string;
  subtitle: string;
  meta: string;
  /** Прогресс подходов живой/последней сессии, 0..100. */
  progress?: number;
  /** Живая (незавершённая) сессия — виджет показывает «+ Сет». */
  live?: boolean;
  /** Подпись кнопки действия («+ Сет» / «▶ Начать» / «▶ Продолжить»). */
  actionLabel?: string;
  /** Deep-link кнопки: training (зона) или training_run (сразу проведение). */
  actionTarget?: string;
  /** Следующее упражнение живой сессии (для виджета). */
  nextExercise?: string;
  /** Прогресс выполнения плана недели, 0..100. */
  weekProgress?: number;
  /** Дата последней завершённой сессии. */
  lastSessionDate?: string;
  /** Тоннаж последней завершённой сессии, кг. */
  lastSessionVolume?: number;
  /** Единицы отображения профиля (подписи уже в них; числа остаются кг). */
  units?: 'metric' | 'imperial';
  /** Рутина, назначенная на сегодняшний день недели (до 40 символов); пусто — нет. */
  routineToday?: string;
  /** Подпись сегодняшнего дня плана: «День 2 · Верх». */
  dayLabel?: string;
  /** Индекс дня плана (0-based) — нативный виджет рисует «День N/M». */
  dayIndex?: number;
  /** Сколько дней в плане (0 — плана нет). */
  planDays?: number;
}

export async function syncTrainingWidget(input: TrainingWidgetInput): Promise<boolean> {
  const payload = {
    title: input.title,
    subtitle: input.subtitle,
    meta: input.meta,
    progress: clampPct(input.progress ?? 0),
    live: !!input.live,
    actionLabel: (input.actionLabel ?? '').slice(0, 40),
    actionTarget: (input.actionTarget ?? '').slice(0, 40),
    nextExercise: (input.nextExercise ?? '').slice(0, 80),
    weekProgress: clampPct(input.weekProgress ?? 0),
    lastSessionDate: (input.lastSessionDate ?? '').slice(0, 16),
    lastSessionVolume: Math.max(0, Math.round(input.lastSessionVolume ?? 0)),
    units: input.units === 'imperial' ? 'imperial' : 'metric',
    routineToday: (input.routineToday ?? '').slice(0, 40),
    dayLabel: (input.dayLabel ?? '').slice(0, 60),
    dayIndex: Math.max(0, Math.round(input.dayIndex ?? 0)),
    planDays: Math.max(0, Math.round(input.planDays ?? 0)),
  };
  const p = plugin();
  if (p) {
    try {
      await p.syncTraining(payload);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('training', { ...payload, updatedAt: Date.now() });
  return false;
}

function sanitizeSummaryExercise(raw: unknown): SummaryWidgetExercise {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Partial<SummaryWidgetExercise>;
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const deltaRaw = e.delta4wKg;
  const delta =
    deltaRaw === null || deltaRaw === undefined || !Number.isFinite(Number(deltaRaw))
      ? null
      : Math.round(Number(deltaRaw) * 10) / 10;
  return {
    bestE1rm: Math.round(num(e.bestE1rm) * 10) / 10,
    bestWeight: Math.round(num(e.bestWeight) * 10) / 10,
    bestSet: String(e.bestSet ?? '').slice(0, 40),
    lastDate: String(e.lastDate ?? '').slice(0, 10),
    lastSet: String(e.lastSet ?? '').slice(0, 40),
    delta4wKg: delta,
  };
}

/**
 * Синхронизировать `summary_json`: на APK — в SharedPreferences (нативные
 * виджеты «Итоги»/«Серия»/«Рекорд»), вне APK — localStorage-фолбэк для тестов.
 * Все числа/строки клипаются: битый/старый снапшот не должен ломать виджет.
 */
export async function syncSummaryWidget(input: SummaryWidgetSnapshot): Promise<boolean> {
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v) || 0)) : 0);
  const exercises: Record<string, SummaryWidgetExercise> = {};
  const order: string[] = [];
  for (const rawName of Array.isArray(input.exerciseOrder) ? input.exerciseOrder : []) {
    const name = String(rawName ?? '').slice(0, 60);
    if (!name || order.includes(name) || order.length >= 40) continue;
    const src = input.exercises && typeof input.exercises === 'object' ? input.exercises[rawName] : null;
    if (!src) continue;
    order.push(name);
    exercises[name] = sanitizeSummaryExercise(src);
  }
  if (input.exercises && typeof input.exercises === 'object') {
    for (const [rawName, rawEx] of Object.entries(input.exercises)) {
      if (order.length >= 40) break;
      const name = String(rawName ?? '').slice(0, 60);
      if (!name || order.includes(name)) continue;
      order.push(name);
      exercises[name] = sanitizeSummaryExercise(rawEx);
    }
  }
  const payload: SummaryWidgetSnapshot = {
    version: 1,
    updatedAt: Math.max(0, Math.round(Number(input.updatedAt) || Date.now())),
    units: input.units === 'imperial' ? 'imperial' : 'metric',
    goalSessionsPerWeek: Math.max(0, Math.min(7, num(input.goalSessionsPerWeek))),
    streakWeeks: Math.max(0, Math.min(520, num(input.streakWeeks))),
    restDaysThisWeek: Math.max(0, Math.min(7, num(input.restDaysThisWeek))),
    weeks: (Array.isArray(input.weeks) ? input.weeks : []).slice(-12).map((w) => ({
      start: String(w?.start ?? '').slice(0, 10),
      sessions: num(w?.sessions),
      sets: num(w?.sets),
      volumeKg: num(w?.volumeKg),
      durationMin: num(w?.durationMin),
    })),
    days: (Array.isArray(input.days) ? input.days : []).slice(-90).map((d) => ({
      date: String(d?.date ?? '').slice(0, 10),
      sessions: num(d?.sessions),
      sets: num(d?.sets),
      volumeKg: num(d?.volumeKg),
      durationMin: num(d?.durationMin),
    })),
    prs: (Array.isArray(input.prs) ? input.prs : []).slice(0, 5).map((p) => ({
      exercise: String(p?.exercise ?? '').slice(0, 60),
      date: String(p?.date ?? '').slice(0, 10),
      type: p?.type === 'weight' || p?.type === 'reps' ? p.type : 'e1rm',
      weight: Math.round(num(p?.weight) * 10) / 10,
      reps: num(p?.reps),
      value: Math.round(num(p?.value) * 10) / 10,
    })),
    weekPr: input.weekPr
      ? {
          exercise: String(input.weekPr.exercise ?? '').slice(0, 60),
          text: String(input.weekPr.text ?? '').slice(0, 80),
          deltaKg: Math.round(Number(input.weekPr.deltaKg || 0) * 10) / 10,
        }
      : null,
    exerciseOrder: order,
    exercises,
  };
  const p = plugin();
  if (p) {
    try {
      await p.syncSummary(payload);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('summary', payload);
  return false;
}

export async function syncComplianceWidget(input: { pct: number; label: string; detail: string }): Promise<boolean> {
  const pct = clampPct(input.pct);
  const p = plugin();
  if (p) {
    try {
      await p.syncCompliance({ ...input, pct });
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('compliance', { ...input, pct, updatedAt: Date.now() });
  return false;
}

/** Приведение агрегата периода: только неотрицательные целые. */
function clampPeriodStats(stats?: NutritionPeriodStats): NutritionPeriodStats {
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  return {
    kcal: num(stats?.kcal),
    protein: num(stats?.protein),
    fat: num(stats?.fat),
    carbs: num(stats?.carbs),
    waterMl: num(stats?.waterMl),
    days: num(stats?.days),
    waterDays: num(stats?.waterDays),
  };
}

/** Последняя запись еды: обрезаем строки и приводим числа к целым. */
function clampLastFood(food?: NutritionLastFood): NutritionLastFood | undefined {
  if (!food || !food.name) return undefined;
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const qty = num(food.qty);
  const rawIndex = Number(food.index);
  const index = food.index !== undefined && Number.isFinite(rawIndex) && rawIndex >= 0 ? Math.round(rawIndex) : -1;
  const date = typeof food.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(food.date) ? food.date : '';
  return {
    name: String(food.name).slice(0, 40),
    meal: String(food.meal || '').slice(0, 32),
    ...(date ? { date } : {}),
    ...(index >= 0 ? { index } : {}),
    kcal: num(food.kcal),
    protein: num(food.protein),
    fat: num(food.fat),
    carbs: num(food.carbs),
    ...(qty > 0 ? { qty } : {}),
  };
}

/**
 * Дни для листания дат: только ISO-ключи, максимум 7 самых свежих, итоги и
 * позиции — неотрицательные целые. Лишние позиции не тащим: список на виджете
 * короткий, а префы не должны расти от длинного дня.
 */
function clampNutritionDays(
  days?: Record<string, NutritionDaySnapshot>,
): Record<string, NutritionDaySnapshot> | undefined {
  if (!days || typeof days !== 'object') return undefined;
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const out: Record<string, NutritionDaySnapshot> = {};
  const keys = Object.keys(days)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
    .slice(-7);
  for (const key of keys) {
    const day = days[key];
    if (!day || typeof day !== 'object') continue;
    const items = Array.isArray(day.items)
      ? day.items
          .filter((it) => it && typeof it.name === 'string' && it.name.trim())
          .slice(0, WIDGET_DAY_ITEMS_CAP)
          .map((it) => {
            const qty = num(it.qty);
            const foodId = String(it.foodId || '').slice(0, 64);
            return {
              name: String(it.name).slice(0, 40),
              kcal: num(it.kcal),
              p: num(it.p),
              f: num(it.f),
              c: num(it.c),
              meal: String(it.meal || '').slice(0, 32),
              index: num(it.index),
              ...(qty > 0 ? { qty } : {}),
              ...(foodId ? { foodId } : {}),
            };
          })
      : [];
    out[key] = {
      kcal: num(day.kcal),
      p: num(day.p),
      f: num(day.f),
      c: num(day.c),
      waterMl: num(day.waterMl),
      items,
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Чипы «недавние / избранное»: не больше 6, имя обязательно. */
function clampQuickFoods(foods?: NutritionQuickFood[]): NutritionQuickFood[] | undefined {
  if (!Array.isArray(foods)) return undefined;
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const out = foods
    .filter((food) => food && typeof food.name === 'string' && food.name.trim())
    .slice(0, 6)
    .map((food) => {
      const qty = num(food.qty);
      const meal = String(food.meal || '').slice(0, 32);
      const foodId = String(food.foodId || '').slice(0, 64);
      return {
        name: String(food.name).slice(0, 28),
        kcal: num(food.kcal),
        p: num(food.p),
        f: num(food.f),
        c: num(food.c),
        ...(qty > 0 ? { qty } : {}),
        ...(meal ? { meal } : {}),
        ...(foodId ? { foodId } : {}),
        ...(food.fav ? { fav: true } : {}),
        ...(food.group ? { group: food.group } : {}),
      };
    });
  return out.length > 0 ? out : undefined;
}

/** Умные чипы v2: до 12, с группой/приёмом; мусор и пустые имена отбрасываются. */
function clampQuickGroups(foods?: NutritionQuickFood[]): NutritionQuickFood[] | undefined {
  if (!Array.isArray(foods)) return undefined;
  const num = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
  const allowed = new Set(['usual', 'repeat', 'favorite', 'recent', 'plan']);
  const out = foods
    .filter((food) => food && typeof food.name === 'string' && food.name.trim())
    .slice(0, 12)
    .map((food) => {
      const qty = num(food.qty);
      const meal = String(food.meal || '').slice(0, 32);
      const foodId = String(food.foodId || '').slice(0, 64);
      const group = food.group && allowed.has(food.group) ? food.group : undefined;
      return {
        name: String(food.name).slice(0, 28),
        kcal: num(food.kcal),
        p: num(food.p),
        f: num(food.f),
        c: num(food.c),
        ...(qty > 0 ? { qty } : {}),
        ...(meal ? { meal } : {}),
        ...(foodId ? { foodId } : {}),
        ...(food.fav ? { fav: true } : {}),
        ...(group ? { group } : {}),
      };
    });
  return out.length > 0 ? out : undefined;
}

/** Приёмы пищи для редактора еды: до 20 штук, имя не пустое, без повторов. */
function clampMealTypes(meals?: string[]): string[] | undefined {
  if (!Array.isArray(meals)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of meals) {
    const name = String(raw ?? '')
      .trim()
      .slice(0, 32);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= 20) break;
  }
  return out.length > 0 ? out : undefined;
}

export async function syncNutritionWidget(input: NutritionWidgetSnapshot): Promise<boolean> {
  const payload: NutritionWidgetSnapshot = {
    ...input,
    v: 2,
    updatedAt:
      Number.isFinite(Number(input.updatedAt)) && Number(input.updatedAt) > 0 ? Number(input.updatedAt) : Date.now(),
    lastFood: clampLastFood(input.lastFood),
    days: clampNutritionDays(input.days),
    quick: clampQuickFoods(input.quick),
    quickGroups: clampQuickGroups(input.quickGroups),
    meals: clampMealTypes(input.meals),
    periods: input.periods
      ? {
          day: clampPeriodStats(input.periods.day),
          week: clampPeriodStats(input.periods.week),
          month: clampPeriodStats(input.periods.month),
        }
      : undefined,
  };
  const p = plugin();
  if (p) {
    try {
      await p.syncNutrition(payload);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('nutrition', { ...payload, updatedAt: Date.now() });
  return false;
}

/** Продукт каталога для поиска в нативном редакторе еды (на 100 г). */
export interface NutritionFoodItem {
  /** id продукта в `FOOD_DB`/каталоге: по нему дневник узнаёт продукт. */
  id?: string;
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  /** Бренд/алиасы: нативный поиск ищет и по ним («Савушкин», «вв», «бомббар»). */
  brand?: string;
  aliases?: string[];
  /** Типовая порция, г (для подстановки в редакторе виджета). */
  portionG?: number;
  /** Подпись порции с упаковки («1 шт (45 г)»). */
  servingLabel?: string;
  category?: string;
  source?: string;
  /** true — проверенный/пользовательский продукт (приоритет в выдаче). */
  verified?: boolean;
}

const FB_FOODS_VERSION = 'he_widget_foods_ver';

/**
 * Каталог продуктов для поиска на виджете. Пишется в SharedPreferences один
 * раз на версию: гонять ~700 позиций через мост на каждую правку дневника
 * незачем. `version` — отпечаток каталога (см. `nutritionFoodsVersion`).
 *
 * Возвращает true, если каталог реально ушёл в нативную часть.
 */
export async function pushNutritionFoods(items: NutritionFoodItem[], version: string): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  if (storageGet(FB_FOODS_VERSION) === version) return false;
  try {
    await p.syncNutritionFoods({ items: JSON.stringify(items), version });
    storageSet(FB_FOODS_VERSION, version);
    return true;
  } catch {
    return false;
  }
}

/**
 * Версия каталога: длина, края списка, сумма калорий и хэш полного
 * сериализованного каталога — правка макросов, алиасов, порции или источника
 * в середине базы тоже меняет отпечаток, иначе нативный виджет остался бы со
 * старым кэшем продуктов (одного id|name|brand|portionG|kcal было мало).
 *
 * Префикс `v2` — в каталоге появились id продуктов: каталог, записанный прошлой
 * версией (без id), надо переслать один раз, иначе записи с виджета так и
 * остались бы без продукта.
 */
export function nutritionFoodsVersion(items: NutritionFoodItem[]): string {
  let kcal = 0;
  let hash = 5381;
  for (const item of items) kcal += Math.max(0, Math.round(Number(item.kcal) || 0));
  const payload = JSON.stringify(items);
  for (let i = 0; i < payload.length; i++) hash = ((hash * 33) ^ payload.charCodeAt(i)) >>> 0;
  // Префикс v3 — каталог расширен брендом/алиасами/порцией и RU-слоем.
  return `v3|${items.length}|${kcal}|${items[0]?.name ?? ''}|${items[items.length - 1]?.name ?? ''}|${hash.toString(36)}`;
}

export async function syncCalendarWidget(input: CalendarWidgetSnapshot): Promise<boolean> {
  const p = plugin();
  if (p) {
    try {
      await p.syncCalendar(input);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('calendar', { ...input, updatedAt: Date.now() });
  return false;
}

export async function syncNotesWidget(input: NotesWidgetSnapshot): Promise<boolean> {
  const p = plugin();
  if (p) {
    try {
      await p.syncNotes(input);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('notes', { ...input, updatedAt: Date.now() });
  return false;
}

export async function syncWorkoutWidget(input: WorkoutWidgetSnapshot): Promise<boolean> {
  const payload: WorkoutWidgetSnapshot = {
    ...input,
    units: input.units === 'imperial' ? 'imperial' : 'metric',
    title: (input.title ?? '').slice(0, 80),
    subtitle: (input.subtitle ?? '').slice(0, 120),
    progress: clampPct(input.progress ?? 0),
    setsDone: Math.max(0, Math.round(input.setsDone || 0)),
    setsPlanned: Math.max(0, Math.round(input.setsPlanned || 0)),
    volumeKg: Math.max(0, Math.round(input.volumeKg || 0)),
    dayLabel: (input.dayLabel ?? '').slice(0, 60),
    dayIndex: Math.max(0, Math.round(input.dayIndex ?? 0)),
    planDays: Math.max(0, Math.round(input.planDays ?? 0)),
    // Названия дней — для виджетного пикера: индекс = день плана (до 200 дней).
    dayLabels: (input.dayLabels ?? []).slice(0, 200).map((l) => String(l ?? '').slice(0, 40)),
    // Список скроллится нативным RemoteViewsService: мост не должен резать его
    // до 6 строк, иначе «все упражнения» на виджете не появятся. Тот же
    // предохранитель 40, что в collectWorkout.
    exercises: (input.exercises ?? []).slice(0, 40).map((ex) => ({
      name: String(ex.name ?? '').slice(0, 60),
      plan: String(ex.plan ?? '').slice(0, 48),
      done: Math.max(0, Math.round(ex.done || 0)),
      planned: Math.max(0, Math.round(ex.planned || 0)),
      weight: Math.max(0, Number(ex.weight) || 0),
      reps: Math.max(0, Math.round(ex.reps || 0)),
      // null — RIR не назначен: нативная часть не подставляет его в диалог подхода,
      // иначе «не назначали» превращается в «0» (отказ до отказа).
      rir: ex.rir === null || ex.rir === undefined ? null : Math.max(0, Math.min(10, Math.round(ex.rir))),
      restSec: Math.max(0, Math.round(ex.restSec || 0)),
      // Именно boolean: нативный «＋» разрешает вес 0 только для своего веса.
      bodyweight: ex.bodyweight === true,
      ...(ex.lastSet
        ? {
            lastSet: {
              weight: Math.max(0, Number(ex.lastSet.weight) || 0),
              reps: Math.max(0, Math.round(Number(ex.lastSet.reps) || 0)),
              rir:
                ex.lastSet.rir === null || ex.lastSet.rir === undefined
                  ? null
                  : Math.max(0, Math.min(10, Math.round(Number(ex.lastSet.rir)))),
              ...(ex.lastSet.setType ? { setType: String(ex.lastSet.setType).slice(0, 12) } : {}),
            },
          }
        : {}),
      ...(ex.nextSet
        ? {
            nextSet: {
              weight: Math.max(0, Number(ex.nextSet.weight) || 0),
              reps: Math.max(0, Math.round(Number(ex.nextSet.reps) || 0)),
              rir:
                ex.nextSet.rir === null || ex.nextSet.rir === undefined
                  ? null
                  : Math.max(0, Math.min(10, Math.round(Number(ex.nextSet.rir)))),
              setNumber: Math.max(1, Math.round(Number(ex.nextSet.setNumber) || 1)),
              total: Math.max(1, Math.round(Number(ex.nextSet.total) || 1)),
              ...(ex.nextSet.extra ? { extra: true } : {}),
              ...(ex.nextSet.setType ? { setType: String(ex.nextSet.setType).slice(0, 12) } : {}),
            },
          }
        : {}),
      ...(ex.isNext ? { isNext: true } : {}),
      ...(Number(ex.extra) > 0 ? { extra: Math.max(0, Math.round(Number(ex.extra) || 0)) } : {}),
    })),
    ...(input.rest
      ? {
          rest: {
            active: input.rest.active === true,
            running: input.rest.running === true,
            endAtMs: Math.max(0, Math.round(Number(input.rest.endAtMs) || 0)),
            totalSec: Math.max(0, Math.round(Number(input.rest.totalSec) || 0)),
            remainingSec: Math.max(0, Math.round(Number(input.rest.remainingSec) || 0)),
            ...(Number.isFinite(Number(input.rest.pausedSec))
              ? { pausedSec: Math.max(0, Math.round(Number(input.rest.pausedSec) || 0)) }
              : {}),
            ...(input.rest.countUp === true
              ? {
                  countUp: true,
                  ...(Number.isFinite(Number(input.rest.countUpStartedAtMs)) &&
                  Number(input.rest.countUpStartedAtMs) > 0
                    ? { countUpStartedAtMs: Math.round(Number(input.rest.countUpStartedAtMs)) }
                    : {}),
                  ...(Number.isFinite(Number(input.rest.elapsedSec))
                    ? { elapsedSec: Math.max(0, Math.round(Number(input.rest.elapsedSec) || 0)) }
                    : {}),
                }
              : {}),
            source: ['plan', 'preset', 'custom', 'exercise', 'rest'].includes(String(input.rest.source))
              ? input.rest.source
              : 'plan',
            sourceLabel: String(input.rest.sourceLabel ?? '').slice(0, 60),
            exerciseIndex: Number.isFinite(Number(input.rest.exerciseIndex))
              ? Math.round(Number(input.rest.exerciseIndex))
              : -1,
            exerciseName: String(input.rest.exerciseName ?? '').slice(0, 60),
            nextLabel: String(input.rest.nextLabel ?? '').slice(0, 80),
          },
        }
      : {}),
    ...(input.current
      ? {
          current: {
            exerciseIndex: Math.max(0, Math.round(Number(input.current.exerciseIndex) || 0)),
            exerciseName: String(input.current.exerciseName ?? '').slice(0, 60),
            setNumber: Math.max(1, Math.round(Number(input.current.setNumber) || 1)),
            setTotal: Math.max(1, Math.round(Number(input.current.setTotal) || 1)),
            targetWeight: Math.max(0, Number(input.current.targetWeight) || 0),
            targetReps: Math.max(0, Math.round(Number(input.current.targetReps) || 0)),
            targetRir:
              input.current.targetRir === null || input.current.targetRir === undefined
                ? null
                : Math.max(0, Math.min(10, Math.round(Number(input.current.targetRir)))),
            ...(Number.isFinite(Number(input.current.prevWeight))
              ? { prevWeight: Math.max(0, Number(input.current.prevWeight)) }
              : {}),
            ...(Number.isFinite(Number(input.current.prevReps))
              ? { prevReps: Math.max(0, Math.round(Number(input.current.prevReps))) }
              : {}),
            ...(input.current.prevRir !== undefined
              ? {
                  prevRir:
                    input.current.prevRir === null
                      ? null
                      : Math.max(0, Math.min(10, Math.round(Number(input.current.prevRir) || 0))),
                }
              : {}),
            nextExerciseName: String(input.current.nextExerciseName ?? '').slice(0, 60),
            ...(Number.isFinite(Number(input.current.weightStep))
              ? { weightStep: Math.max(0.25, Number(input.current.weightStep)) }
              : {}),
          },
        }
      : {}),
    ...(input.lastSet
      ? {
          lastSet: {
            ...(input.lastSet.queueId ? { queueId: String(input.lastSet.queueId).slice(0, 64) } : {}),
            exerciseName: String(input.lastSet.exerciseName ?? '').slice(0, 60),
            setNumber: Math.max(1, Math.round(Number(input.lastSet.setNumber) || 1)),
            weight: Math.max(0, Number(input.lastSet.weight) || 0),
            reps: Math.max(0, Math.round(Number(input.lastSet.reps) || 0)),
            at: Math.max(0, Math.round(Number(input.lastSet.at) || 0)),
          },
        }
      : {}),
    ...(input.paused ? { paused: true } : {}),
    ...(input.canUndo ? { canUndo: true } : {}),
    ...(Number.isFinite(Number(input.elapsedSec))
      ? { elapsedSec: Math.max(0, Math.round(Number(input.elapsedSec) || 0)) }
      : {}),
    ...(Number.isFinite(Number(input.weightStep)) ? { weightStep: Math.max(0.25, Number(input.weightStep)) } : {}),
  };
  const p = plugin();
  if (p) {
    try {
      await p.syncWorkout(payload);
      return true;
    } catch {
      /* fallback ниже */
    }
  }
  fbSnapshot('workout', { ...payload, updatedAt: Date.now() });
  return false;
}

/* ---------------- queue ---------------- */

export async function queueWaterMl(ml: number): Promise<number> {
  const clean = clampMl(ml);
  const p = plugin();
  if (p) {
    try {
      const r = await p.queueWater({ ml: clean });
      // ok:false — очередь не приняла воду (полный диск/ошибка): не выдаём успех.
      if (r?.ok === false) return -1;
      return typeof r.queue === 'number' ? r.queue : 0;
    } catch {
      /* fallback ниже */
    }
  }
  const q = fbReadQueue();
  q.push({ type: 'water', ml: clean, ts: Date.now() });
  fbWriteQueue(q);
  return Math.min(50, q.length);
}

export async function queueFood(input: {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  meal: string;
  /** Порция, г: необязательна, дневник подставит 100 по умолчанию. */
  qty?: number;
}): Promise<number> {
  const item: QueuedItem = {
    type: 'food',
    name: String(input.name || '').slice(0, 120),
    kcal: Math.max(0, Math.round(input.kcal) || 0),
    p: Math.max(0, Math.round(input.p) || 0),
    f: Math.max(0, Math.round(input.f) || 0),
    c: Math.max(0, Math.round(input.c) || 0),
    meal: String(input.meal || 'snack').slice(0, 32),
    qty: Math.max(0, Math.min(5000, Math.round(Number(input.qty) || 0))),
    ts: Date.now(),
  };
  const p = plugin();
  if (p) {
    try {
      const r = await p.queueNutrition({
        name: item.name ?? '',
        kcal: item.kcal ?? 0,
        p: item.p ?? 0,
        f: item.f ?? 0,
        c: item.c ?? 0,
        meal: item.meal ?? 'snack',
        qty: item.qty ?? 0,
      });
      // ok:false — запись не легла: -1, чтобы вызывающий не показывал «добавлено».
      if (r?.ok === false) return -1;
      return typeof r.queue === 'number' ? r.queue : 0;
    } catch {
      /* fallback ниже */
    }
  }
  const q = fbReadQueue();
  q.push(item);
  fbWriteQueue(q);
  return Math.min(50, q.length);
}

export async function queueTaskToggle(id: string, done: boolean): Promise<number> {
  const taskId = String(id || '').slice(0, 80);
  if (!taskId) return 0;
  const p = plugin();
  if (p) {
    try {
      const r = await p.queueTaskToggle({ id: taskId, done: !!done });
      if (r?.ok === false) return -1;
      return typeof r.queue === 'number' ? r.queue : 0;
    } catch {
      /* fallback ниже */
    }
  }
  const q = fbReadQueue();
  q.push({ type: 'task', id: taskId, done: !!done, ts: Date.now() });
  fbWriteQueue(q);
  return Math.min(50, q.length);
}

export async function queueWidgetSize(): Promise<number> {
  const p = plugin();
  if (p) {
    try {
      const r = await p.queueSize();
      return typeof r.queue === 'number' ? r.queue : 0;
    } catch {
      /* fallback ниже */
    }
  }
  return fbReadQueue().length;
}

/**
 * Забрать очередь (виджет -> дневники). Очередь питания снимается на drain
 * (нативный или localStorage-фолбэк), а workout-очередь новая сборка APK читает
 * без удаления — её элементы снимаются `ackWorkoutQueue` после применения.
 *
 * Питание и тренировка живут в ДВУХ нативных очередях: подходы не должны ждать
 * дрена дневника. Каждую забираем независимо — отказ/старая сборка без
 * `drainWorkoutQueue` не теряет элементы второй очереди. Если нативный дрень
 * питания упал, работает прежний localStorage-фолбэк (`he_widget_fallback_queue`).
 */
export async function drainWidgetQueue(): Promise<QueuedItem[]> {
  const p = plugin();
  if (!p) {
    const q = fbReadQueue();
    storageRemove(FB_QUEUE);
    return q;
  }
  let nutrition: QueuedItem[] = [];
  try {
    const r = await p.drainQueue();
    nutrition = parseQueueItems(r.items ?? '[]');
  } catch {
    // Мост недоступен (web/старая сборка): очередь, набранная фолбэком, не теряется.
    nutrition = fbReadQueue();
    storageRemove(FB_QUEUE);
  }
  let workout: QueuedItem[] = [];
  try {
    if (typeof p.drainWorkoutQueue === 'function') {
      const r = await p.drainWorkoutQueue({ readOnly: true });
      workout = parseQueueItems(r.items ?? '[]');
    }
  } catch {
    /* старая сборка/сбой — продолжаем с очередью питания */
  }
  // Подходы в конец: вода/еда применяются первыми, как и раньше, а `set_add`
  // находит уже актуальную живую сессию.
  return [...nutrition, ...workout];
}

/**
 * Подтвердить применённые элементы workout-очереди по id (новая сборка APK).
 * Вне native, на старой сборке или при сбое — безопасный no-op: там очередь
 * снималась на drain, и подтверждать нечего. Никогда не бросает наружу.
 */
export async function ackWorkoutQueue(ids: string[]): Promise<{ ok: boolean; queue: number }> {
  const clean = Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  const p = plugin();
  if (!p || typeof p.ackWorkoutQueue !== 'function') return { ok: false, queue: 0 };
  try {
    const r = await p.ackWorkoutQueue({ ids: clean });
    return {
      ok: r?.ok === true,
      queue: Math.max(0, Math.round(Number(r?.queue) || 0)),
    };
  } catch {
    return { ok: false, queue: 0 };
  }
}

/**
 * Открыть системные настройки уведомлений приложения (APK). Нужно баннеру
 * «отдых закончится молча»: вне native — false, UI показывает текстовую подсказку.
 */
export async function openNotificationSettings(): Promise<boolean> {
  const p = plugin();
  if (!p || typeof p.openNotificationSettings !== 'function') return false;
  try {
    const r = await p.openNotificationSettings();
    return r?.ok === true;
  } catch {
    return false;
  }
}

/* ---------------- timer ---------------- */

export async function widgetTimerCommand(action: TimerAction, seconds = 0): Promise<TimerState> {
  const fallback: TimerState = {
    running: action === 'preset' || action === 'start',
    remainingSec: seconds > 0 ? Math.min(3600, seconds) : 90,
    durationSec: seconds > 0 ? Math.min(3600, seconds) : 90,
  };
  const p = plugin();
  if (p) {
    try {
      const r = await p.timerCommand({ action, seconds });
      return {
        running: !!r.running,
        remainingSec: Math.max(0, Math.round(r.remainingSec ?? 0)),
        durationSec: Math.max(1, Math.round(r.durationSec ?? 90)),
      };
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function getWidgetTimerState(): Promise<TimerState> {
  const p = plugin();
  if (p) {
    try {
      const r = await p.getTimerState();
      return {
        running: !!r.running,
        remainingSec: Math.max(0, Math.round(r.remainingSec ?? 0)),
        durationSec: Math.max(1, Math.round(r.durationSec ?? 90)),
      };
    } catch {
      /* fallback ниже */
    }
  }
  return { running: false, remainingSec: 90, durationSec: 90 };
}

/* ---------------- launch target / pin ---------------- */

/** Валидная цель глубокой ссылки виджета (та же проверка, что была в consumeWidgetLaunchTarget). */
function isWidgetTarget(value: unknown): value is WidgetTarget {
  return (
    value === 'training' ||
    value === 'training_run' ||
    value === 'training_quick' ||
    value === 'training_summary' ||
    value === 'training_exercise' ||
    value === 'nutrition' ||
    value === 'nutrition_add' ||
    value === 'nutrition_scan' ||
    value === 'nutrition_photo' ||
    value === 'nutrition_card_import' ||
    value === 'support' ||
    value === 'calendar' ||
    value === 'notes' ||
    value === 'home'
  );
}

/**
 * Разобранный one-shot запуск из виджета.
 *
 * Нативный виджет «Проведение» шлёт не только зону, но и строку, по которой
 * тапнули: день плана (`dayIndex`, −1 — не задан) и упражнение. По ним экран
 * открывает именно ту тренировку/диалог, а не первый день плана.
 */
/** Период «Итогов» дневника, в который маппится период нативного виджета. */
export type SummaryLaunchPeriod = 'week' | 'month' | 'year' | 'all';

export interface WidgetLaunch {
  target: WidgetTarget;
  /** 0-based день плана; −1 — нативная сторона день не передала. */
  dayIndex: number;
  /** Упражнение строки виджета; пусто — не передали. */
  exercise: string;
  /** Период «Итогов» из W2/W3 (week|7d→week, month|30d→month, 90d→all); пусто — не было. */
  summaryPeriod: SummaryLaunchPeriod | '';
}

/**
 * Период экземпляра виджета (`week|7d|month|30d|90d`) → период экрана «Итоги».
 * Приближение: 7d/30d/90d на виджете — скользящие окна, а в «Итогах» им
 * соответствуют календарные week/month/all (отдельных 7/30/90-окон у экрана нет).
 */
export function mapWidgetSummaryPeriod(raw: unknown): SummaryLaunchPeriod | '' {
  const p = typeof raw === 'string' ? raw.trim() : '';
  if (p === 'week' || p === '7d') return 'week';
  if (p === 'month' || p === '30d') return 'month';
  if (p === 'year') return 'year';
  if (p === 'all' || p === '90d') return 'all';
  return '';
}

/**
 * One-shot запуск из тапа по виджету целиком. null — обычный запуск или
 * плагин недоступен/вернул неизвестную цель (поведение не бросает наружу).
 */
export async function consumeWidgetLaunch(): Promise<WidgetLaunch | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const r = await p.getLaunchTarget();
    const target = r?.target;
    if (!isWidgetTarget(target)) return null;
    const rawDayIndex = Number(r?.dayIndex);
    const dayIndex = Number.isFinite(rawDayIndex) && rawDayIndex >= 0 ? Math.round(rawDayIndex) : -1;
    const exercise = typeof r?.exercise === 'string' ? r.exercise.trim() : '';
    const summaryPeriod = mapWidgetSummaryPeriod(r?.summaryPeriod);
    return { target, dayIndex, exercise, summaryPeriod };
  } catch {
    return null;
  }
}

/** One-shot цель из тапа по виджету (совместимый API). null — обычный запуск. */
export async function consumeWidgetLaunchTarget(): Promise<WidgetTarget | null> {
  return (await consumeWidgetLaunch())?.target ?? null;
}

/** Share-target Android «Поделиться в Health Engine»: карточка товара (текст или скриншот). */
export interface FoodCardShare {
  /** Текст карточки (Ozon/WB/сеть), обрезан нативной стороной до 4000 символов. */
  text: string;
  /** Скриншот карточки в Base64 (без переносов строк); пусто — картинки нет. */
  imageBase64: string;
  /** MIME скриншота (image/jpeg, image/png…); пусто — не передан. */
  mime: string;
}

/**
 * Забрать one-shot share-карточку, сохранённую нативной Activity «Поделиться
 * в Health Engine». Нативная сторона очищает префы при чтении, поэтому вызов
 * одноразовый. Вне APK/на старой сборке/при ошибке — null (не бросает).
 */
export async function consumeFoodCardShare(): Promise<FoodCardShare | null> {
  const p = plugin();
  if (!p || typeof p.getFoodCardShare !== 'function') return null;
  try {
    const r = await p.getFoodCardShare();
    if (!r || r.ok === false) return null;
    const text = typeof r.text === 'string' ? r.text : '';
    const imageBase64 = typeof r.imageBase64 === 'string' ? r.imageBase64 : '';
    const mime = typeof r.mime === 'string' ? r.mime : '';
    if (!text.trim() && !imageBase64) return null;
    return { text, imageBase64, mime };
  } catch {
    return null;
  }
}

/**
 * Попросить лаунчер закрепить виджет (Android 8+, системный диалог).
 * Вне native всегда { requested: false }.
 */
export async function requestPinWidget(kind: WidgetKind): Promise<{ requested: boolean; reason?: string }> {
  const p = plugin();
  if (!p) return { requested: false, reason: 'not-native' };
  try {
    const r = await p.requestPinWidget({ kind });
    return { requested: !!r.requested, reason: r.reason };
  } catch {
    return { requested: false, reason: 'error' };
  }
}

export async function refreshAllWidgets(): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  try {
    await p.refreshAll();
    return true;
  } catch {
    return false;
  }
}

/* ---------------- прозрачность фона ---------------- */

/** Разрешённые ступени прозрачности фона виджетов (100 — плотный фон). */
export const WIDGET_OPACITIES = [100, 85, 70, 50] as const;

export function normalizeWidgetOpacity(value: number): number {
  if (!Number.isFinite(value)) return 100;
  if (value >= 100) return 100;
  if (value >= 85) return 85;
  if (value >= 70) return 70;
  return 50;
}

/** Текущая прозрачность фона виджетов (вне APK — всегда 100). */
export async function widgetOpacity(): Promise<number> {
  const p = plugin();
  if (!p) return 100;
  try {
    const r = await p.getWidgetOpacity();
    return normalizeWidgetOpacity(Number(r.opacity));
  } catch {
    return 100;
  }
}

/** Сохранить прозрачность и сразу перерисовать все виджеты. */
export async function setWidgetOpacity(opacity: number): Promise<number> {
  const next = normalizeWidgetOpacity(opacity);
  const p = plugin();
  if (!p) return next;
  try {
    const r = await p.setWidgetOpacity({ opacity: next });
    return normalizeWidgetOpacity(Number(r.opacity));
  } catch {
    return next;
  }
}
