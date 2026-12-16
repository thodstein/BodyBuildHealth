/**
 * training-heat.engine.ts — «реальная» карта тренировок: где стоит каждый день
 * плана, что из него сделано, что пропущено и что впереди, плюс агрегация
 * выполнения по дню недели и месяцу (тепловая карта).
 *
 * Зачем отдельный модуль:
 *  - «сегодня / пропущено / следующий» считались в трёх местах по-разному
 *    (плеер — по `planDayWithSelection`, виджет — по `resolveWorkoutPlan`,
 *    календарь — по `resolvePlannedDate`), поэтому один и тот же день мог быть
 *    «пропущенным» в календаре и «текущим» в плеере;
 *  - тепловая карта рисовалась из compliance плана, а не из фактических
 *    подходов/тоннажа: пустая неделя выглядела «выполненной», если плана нет.
 *
 * Модуль чистый: без React, DOM и localStorage. Даты — только `core/local-date`
 * (локальный календарь), потому что это дни, которые видит человек.
 *
 * Контракт честности: если плана дня нет — `planned`-поля равны нулю, а не
 * выдуманным средним; если фактической тренировки нет — `status` говорит
 * «пропущено» только для прошедших дат, а не для сегодняшней с полуночи.
 */
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../core/local-date';
import {
  isTrainingDayFor,
  mondayIndex,
  planDayHasContent,
  planDatesForIndexes,
  type TrainingSettingsLike,
} from './training-day.engine';
import { calcCompliance, complianceStatus } from './training-compliance.engine';

/** Статус календарного дня относительно плана и факта. */
export type HeatDayStatus = 'done' | 'partial' | 'missed' | 'planned' | 'today' | 'rest';

/** Строка упражнения дня плана — только реальные числа из `targetSets`. */
export interface PlanExerciseRow {
  name: string;
  sets: number;
  /** Повторы первого подхода (совместимость); для UI — `repsLabel`. */
  reps: number;
  /** Вес первого подхода; для UI — `weightLabel`. */
  weight: number;
  rir: number | null;
  restSec: number;
  /**
   * Точный тоннаж плана: сумма `weight × reps` по КАЖДОМУ подходу
   * (`targetSets`), а не «средний вес × число подходов». 0 — вес неизвестен.
   */
  volume: number;
  /** Все подходы с одинаковыми повторами. */
  repsUniform: boolean;
  /** «8» или «10/8/6» — хвост подписи «4×8». */
  repsLabel: string;
  /** «80 кг», «60–100 кг» или пусто, если веса в плане нет. */
  weightLabel: string;
}

/** Факт по дате: агрегировано из журнала тренировок. */
export interface SessionActual {
  date: string;
  sets: number;
  volume: number;
  durationMin: number;
  exercises: number;
  /**
   * День закрыт вручную («✓ Отм.» в календаре, ключ `he_cal_manual`): тренировка
   * была, но подходы/тоннаж не вводились. Такой день считается выполненным и
   * НЕ получает выдуманного объёма.
   */
  manual?: boolean;
}

/** День плана, привязанный к дате (или к `null`, если дата не выводится). */
export interface PlanSessionInfo {
  dayIndex: number;
  /** ISO-дата дня плана; `null` — дату вывести нельзя (нет якоря/расписания). */
  date: string | null;
  label: string;
  exerciseCount: number;
  sets: number;
  volume: number;
  /** Минуты из плана, если они там есть; иначе `null` (не выдумываем). */
  durationMin: number | null;
  exercises: PlanExerciseRow[];
  actual: SessionActual | null;
  status: HeatDayStatus;
  /** В плане на этот день есть рабочие подходы (пустой слот — `false`). */
  hasContent: boolean;
}

/** Ячейка тепловой карты: один календарный день. */
export interface HeatCell {
  date: string;
  /** 0=Пн … 6=Вс. */
  dayOfWeek: number;
  /** Индекс дня плана на этой дате; `null` — тренировка не запланирована. */
  planDayIndex: number | null;
  /** В плане на эту дату есть рабочий день (с подходами). Пустой слот — `false`. */
  hasPlan: boolean;
  planLabel: string;
  planSets: number;
  planVolume: number;
  actualSets: number;
  actualVolume: number;
  status: HeatDayStatus;
  /** 0 — тренировки не было, 1..4 — квартили тоннажа внутри периода. */
  intensity: number;
  /** День закрыт вручную («✓ Отм.» в календаре): факт есть, объём не выдумываем. */
  manualDone: boolean;
  isToday: boolean;
  isFuture: boolean;
}

/** Агрегат по дню недели: «как обычно проходит понедельник». */
export interface WeekdayHeat {
  dayOfWeek: number;
  /** Подпись Пн…Вс. */
  label: string;
  sessions: number;
  sets: number;
  volume: number;
  avgSets: number;
  avgVolume: number;
  /** 0..4 — относительно самого объёмного дня недели периода. */
  intensity: number;
}

/** Месячная тепловая карта: сетка недель + агрегат по дням недели. */
export interface MonthHeat {
  year: number;
  /** 0-based, как `Date#getMonth`. */
  month: number;
  /** Недели месяца по 7 ячеек (Пн…Вс); дни вне месяца — `null`. */
  weeks: (HeatCell | null)[][];
  cells: HeatCell[];
  weekday: WeekdayHeat[];
  plannedSessions: number;
  doneSessions: number;
  missedSessions: number;
  /** Сколько дней с фактической тренировкой (включая внеплановые). */
  actualSessions: number;
  totalSets: number;
  totalVolume: number;
  /** % закрытых плановых сессий среди наступивших (0 — плана не было). */
  compliance: number;
}

/** Недельная тепловая карта: ровно 7 ячеек Пн…Вс. */
export interface WeekHeat {
  /** ISO-дата понедельника. */
  weekStart: string;
  cells: HeatCell[];
  plannedSessions: number;
  doneSessions: number;
  missedSessions: number;
  /** Сколько дней с фактической тренировкой (включая внеплановые). */
  actualSessions: number;
  totalSets: number;
  totalVolume: number;
  compliance: number;
}

/** Три блока проведения: сейчас / пропущено / следующая. */
export interface SessionBuckets {
  /** День плана на сегодня; `null` — сегодня отдых или плана нет. */
  current: PlanSessionInfo | null;
  /** Прошедшие дни плана без факта (свежие первыми). */
  missed: PlanSessionInfo[];
  /** Ближайший будущий день плана. */
  next: PlanSessionInfo | null;
  /** Закрытые фактом дни плана (свежие первыми). */
  done: PlanSessionInfo[];
  /** Дни плана без выводимой даты — «когда-нибудь», не «пропущено». */
  undated: PlanSessionInfo[];
}

export const WEEKDAY_LABELS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

/** Сырая тренировка из журнала: `WorkoutSession`, `ActiveSession` или `WorkoutLog`. */
export interface RawWorkoutLike {
  id?: unknown;
  /** Ручная отметка календаря (`manualVirtualLog`): факт без объёма. */
  manual?: unknown;
  split?: unknown;
  date?: unknown;
  totalSets?: unknown;
  totalVolume?: unknown;
  durationMin?: unknown;
  duration?: unknown;
  exercises?: unknown;
}

/**
 * Факт по датам из журнала тренировок.
 *
 * Формы входа разные (`WorkoutSession` из плеера, `WorkoutLog` из дневника,
 * `ActiveSession` из живой сессии), поэтому подходы/тоннаж считаются с
 * фолбэком: сумма `totalSets` → сумма подходов по упражнениям; тоннаж —
 * `totalVolume` → сумма `totalVolume` упражнений → вес×повторы подходов.
 * День без даты отбрасывается: приписать его «сегодня» значит соврать в карте.
 */
export function actualByDateFromWorkouts(items: unknown): Map<string, SessionActual> {
  const map = new Map<string, SessionActual>();
  const list = Array.isArray(items) ? (items as RawWorkoutLike[]) : [];
  for (const item of list) {
    const date = typeof item?.date === 'string' ? item.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    // Ручная отметка — подтверждение факта без объёма: без флага `manual`
    // агрегат давал sets=0/volume=0, и плановый день становился «пропущенным».
    const manual =
      item?.manual === true ||
      item?.split === 'manual' ||
      (typeof item?.id === 'string' && item.id.startsWith('cal_man_'));
    const exercises = Array.isArray(item?.exercises) ? (item!.exercises as any[]) : [];
    let sets = num(item?.totalSets);
    let volume = num(item?.totalVolume);
    if (sets <= 0) {
      sets = exercises.reduce((sum, exercise) => sum + (Array.isArray(exercise?.sets) ? exercise.sets.length : 0), 0);
    }
    if (volume <= 0) {
      volume = exercises.reduce((sum, exercise) => {
        const own = num(exercise?.totalVolume);
        if (own > 0) return sum + own;
        const ownSets = Array.isArray(exercise?.sets) ? exercise.sets : [];
        return (
          sum +
          ownSets.reduce((inner: number, set: any) => inner + num(set?.weightKg ?? set?.weight) * num(set?.reps), 0)
        );
      }, 0);
    }
    const prev = map.get(date);
    map.set(date, {
      date,
      sets: Math.round(sets + (prev?.sets ?? 0)),
      volume: Math.round(volume + (prev?.volume ?? 0)),
      // Две тренировки в один день: длительность складываем, иначе вторая
      // затирает первую (поле публичное, хоть UI его пока и не показывает).
      durationMin: Math.round((num(item?.durationMin) || num(item?.duration) || 0) + (prev?.durationMin ?? 0)),
      exercises: exercises.length + (prev?.exercises ?? 0),
      ...(manual || prev?.manual ? { manual: true } : {}),
    });
  }
  return map;
}

/** Границы валидного `he_pl_runtime`-дня для этого модуля. */
export interface PlanDayLike {
  label?: unknown;
  date?: unknown;
  dayOfWeek?: unknown;
  durationMin?: unknown;
  exercises?: unknown;
}

function int(value: unknown, min: number, max: number, fallback = 0): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Повторы из плана: число или диапазон-строка («8-12», «6–8»).
 *
 * Микроцикл пишет повторы строкой (`calcExercisePrescription`), и `Number('8-12')`
 * даёт NaN → 0 повторов → «0 кг» в сводке при известном весе. Берём ПЕРВОЕ
 * число диапазона: это нижняя граница плана, а не выдуманное среднее.
 * Нечисловая строка даёт 0 — тогда тоннаж честно не считается (см. `daySummary`).
 */
export function parseReps(value: unknown): number {
  if (typeof value === 'number') return int(value, 0, 200, 0);
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const match = /(\d+)\s*[-\u2013\u2014]\s*(\d+)/.exec(raw);
  if (match) return int(match[1], 0, 200, 0);
  const single = /(\d+)/.exec(raw);
  return single ? int(single[1], 0, 200, 0) : 0;
}

/**
 * Строки упражнений дня плана.
 *
 * `targetSets` — единственный честный источник подходов: старые payload'ы
 * держат `sets/reps/weight` прямо в упражнении, и это тоже принимается.
 * Плановый RIR без значения остаётся `null` — «RIR 2 по умолчанию» превращал
 * отсутствующие данные в рекомендацию.
 *
 * Тоннаж считается по КАЖДОМУ подходу (`targetSets[i]`), а не «средним×N»:
 * пирамида 10×60 / 8×80 / 6×100 — это 1840 кг, а не 1440. Поля `reps`/`weight`
 * оставлены первым подходом для совместимости, а для UI есть `repsLabel`/
 * `weightLabel` (диапазон или список).
 */
export function planExerciseRows(day: PlanDayLike | null | undefined): PlanExerciseRow[] {
  const raw = Array.isArray(day?.exercises) ? (day!.exercises as any[]) : [];
  const rows: PlanExerciseRow[] = [];
  for (const exercise of raw) {
    if (!exercise || typeof exercise !== 'object') continue;
    // `sets` массивом — тоже форма подходов (старые payload'ы), как и
    // `targetSets`; числовой `sets` разворачивается в N одинаковых подходов ниже.
    const targetSets = Array.isArray(exercise.targetSets) ? exercise.targetSets : [];
    const legacySetList = Array.isArray(exercise.sets) ? exercise.sets : [];
    const targets = targetSets.length > 0 ? targetSets : legacySetList;
    const legacySets = legacySetList.length > 0 ? 0 : int(exercise.sets, 0, 40, 0);
    const sets = targets.length > 0 ? targets.length : legacySets;

    const readRir = (value: unknown): number | null => {
      const n = Number(value);
      return value == null || value === '' || !Number.isFinite(n) ? null : int(n, 0, 10, 0);
    };

    // Подходы плана: либо из targetSets (по одному на подход), либо legacy —
    // одинаковые sets/reps/weight, повторённые N раз.
    const detail: Array<{ weight: number; reps: number; rir: number | null }> =
      targets.length > 0
        ? targets.map((set: any) => ({
            weight: num(set?.weight ?? set?.weightKg),
            reps: parseReps(set?.reps),
            rir: readRir(set?.rir),
          }))
        : Array.from({ length: legacySets }, () => ({
            weight: num(exercise.weight ?? exercise.weightKg),
            reps: parseReps(exercise.reps),
            rir: readRir(exercise.rir),
          }));

    const first = detail[0] ?? { weight: 0, reps: 0, rir: null };
    const repsList = detail.map((set) => set.reps);
    const weightList = detail.map((set) => set.weight);
    const repsUniform = repsList.every((value) => value === repsList[0]);
    const weightsPositive = weightList.filter((value) => value > 0);
    const weightUniform = weightsPositive.length > 0 && weightsPositive.every((value) => value === weightsPositive[0]);

    const volume = detail.reduce((sum, set) => sum + (set.weight > 0 ? set.weight * set.reps : 0), 0);

    rows.push({
      name: String(exercise.name ?? exercise.exerciseName ?? 'Упражнение'),
      sets,
      reps: first.reps,
      weight: first.weight,
      rir: first.rir,
      restSec: int(exercise.restSec, 0, 3600, 0),
      volume,
      repsUniform,
      // «4×8» рисует вызывающий; здесь — только хвост: «8» или «10/8/6».
      repsLabel: repsUniform ? String(first.reps) : repsList.join('/'),
      // «80 кг», «60–100 кг» или пусто (вес плана неизвестен).
      weightLabel:
        weightsPositive.length === 0
          ? ''
          : weightUniform
            ? `${weightsPositive[0]} кг`
            : `${Math.min(...weightsPositive)}–${Math.max(...weightsPositive)} кг`,
    });
  }
  return rows;
}

/** Сумма подходов/тоннажа по строкам плана (тоннаж уже посчитан по каждому подходу). */
export function planRowsTotals(rows: PlanExerciseRow[]): { sets: number; volume: number } {
  let sets = 0;
  let volume = 0;
  for (const row of rows) {
    sets += row.sets;
    volume += row.volume > 0 ? row.volume : row.sets * row.reps * row.weight;
  }
  return { sets, volume };
}

/**
 * Даты дней плана по индексам — ПЕРВОЕ вхождение каждого дня.
 *
 * Приоритет: явная дата слота → якорь `startDate` + график/расписание
 * (`planDatesForIndexes`) → неделя старта + `dayOfWeek` (то же правило, что у
 * календаря) → `null`. Выдуманная по номеру индекса дата хуже пустой: она
 * объявила бы день «пропущенным» на чужой неделе.
 *
 * Внимание: это только первое вхождение (его использует календарь). Для
 * «сейчас/пропущено/далее» нужен РАЗВЁРНУТЫЙ список вхождений по диапазону дат —
 * `planSessionsForRange`, потому что план повторяется (см. `pickPlanDayIndex`).
 */
export function planDatesByIndex(args: {
  days: PlanDayLike[];
  startDate?: unknown;
  training?: TrainingSettingsLike | null;
}): (string | null)[] {
  const days = Array.isArray(args.days) ? args.days : [];
  let anchored: string[] | null = null;
  try {
    anchored = planDatesForIndexes({
      planDays: days.length,
      startDate: args.startDate,
      training: args.training ?? null,
      planDayOfWeeks: days.map((day) => day?.dayOfWeek),
    });
  } catch {
    anchored = null;
  }
  const start = isIsoDate(args.startDate) ? String(args.startDate) : null;
  const monday = start ? mondayOfIso(start) : null;
  return days.map((day, index) => {
    const explicit = typeof day?.date === 'string' ? day.date.slice(0, 10) : '';
    if (isIsoDate(explicit)) return explicit;
    const byAnchor = anchored?.[index];
    if (byAnchor && isIsoDate(byAnchor)) return byAnchor;
    // Legacy-payload без полного расписания: день недели внутри недели старта.
    // «День раньше старта» переносится на +7 (как в календаре), иначе старт в
    // среду объявил бы понедельник прошедшим днём плана.
    const dow = day?.dayOfWeek;
    if (!start || !monday || typeof dow !== 'number' || !Number.isInteger(dow) || dow < 0 || dow > 6) return null;
    const date = shiftIsoDate(monday, dow);
    return date < start ? shiftIsoDate(date, 7) : date;
  });
}

/** Уникальные дни недели плана (0=Пн…6=Вс) или null, если расписание неполное. */
function planWeekdays(days: PlanDayLike[]): number[] | null {
  if (days.length === 0 || days.length > 7) return null;
  const out: number[] = [];
  for (const day of days) {
    const dow = day?.dayOfWeek;
    if (typeof dow !== 'number' || !Number.isInteger(dow) || dow < 0 || dow > 6) return null;
    if (out.includes(dow)) return null;
    out.push(dow);
  }
  return out;
}

/** Окно по умолчанию для блоков «сейчас/пропущено/далее»: 4 недели назад … 5 вперёд. */
export const PLAN_WINDOW_BACK_DAYS = 28;
export const PLAN_WINDOW_FORWARD_DAYS = 35;

export interface PlanRangeArgs {
  days: PlanDayLike[];
  startDate?: unknown;
  training?: TrainingSettingsLike | null;
  actualByDate?: Map<string, SessionActual> | null;
  today?: string;
  /** Начало диапазона (ISO). По умолчанию `today - 28`. */
  from?: string;
  /** Конец диапазона включительно (ISO). По умолчанию `today + 35`. */
  to?: string;
}

/**
 * Вхождения дней плана на диапазон дат — «что тренируем в каждый конкретный
 * день». Это тот же канон, что у виджета и плеера (`pickPlanDayIndex`), и он
 * отличается от «одна дата на день плана»: план ПОВТОРЯЕТСЯ.
 *
 *  - расписание программы (уникальные `dayOfWeek`) → каждый свой день недели;
 *  - иначе якорь + график профиля → N-й тренировочный день от `startDate`,
 *    индекс по кругу `(count-1) % planDays` (ровно как `anchoredPlanDayIndex`);
 *  - без якоря/графика дат нет — день уходит в `undated`, а не в «пропущено».
 *
 * Один проход по календарю вместо `pickPlanDayIndex` на каждую дату: тот сканирует
 * от `startDate` заново, и на годовом плане это десятки тысяч итераций.
 */
export function planSessionsForRange(args: PlanRangeArgs): PlanSessionInfo[] {
  const days = Array.isArray(args.days) ? args.days : [];
  const actualByDate = args.actualByDate ?? null;
  const today = isIsoDate(args.today) ? String(args.today) : localIsoDate();
  const from = isIsoDate(args.from) ? String(args.from) : shiftIsoDate(today, -PLAN_WINDOW_BACK_DAYS);
  const to = isIsoDate(args.to) ? String(args.to) : shiftIsoDate(today, PLAN_WINDOW_FORWARD_DAYS);
  const start = isIsoDate(args.startDate) ? String(args.startDate) : null;
  const weekdays = planWeekdays(days);
  const training = args.training ?? null;

  /** Определение дня плана без привязки к дате (даты добавляются ниже). */
  const definitions = days.map((day, index) => {
    const rows = planExerciseRows(day);
    const totals = planRowsTotals(rows);
    // Числовой `sets` в микроцикле/legacy-payload'е — это тоже содержание
    // (`planDayHasContent` теперь понимает и его; фолбэк по totals.sets остаётся
    // для форм, которые канон не распознал).
    const planned = planDayHasContent(day as any) || totals.sets > 0;
    const durationRaw = Number(day?.durationMin);
    return {
      dayIndex: index,
      label: String(day?.label ?? `День ${index + 1}`),
      rows,
      totals,
      planned,
      durationMin: Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null,
    };
  });

  const canResolveDates = !!start && (weekdays !== null || !!training);

  // Явная дата слота — ФИКСИРОВАННОЕ вхождение: это опубликованный цикл на
  // конкретные числа, он не повторяется, и `startDate` его не режет (иначе
  // вчерашний день выпал бы из «пропущено»). Слоты БЕЗ даты продолжают жить по
  // ротации: так частично датированный план не теряет остальные дни.
  const explicitDates = days.map((day) =>
    typeof day?.date === 'string' && isIsoDate(day.date.slice(0, 10)) ? day.date.slice(0, 10) : null,
  );
  const datedIndexes = new Set<number>();
  explicitDates.forEach((date, index) => {
    if (date) datedIndexes.add(index);
  });
  const rotationIndexes = days.map((_, index) => index).filter((index) => !datedIndexes.has(index));

  const out: PlanSessionInfo[] = [];
  const pushOccurrence = (date: string, dayIndex: number) => {
    const definition = definitions[dayIndex];
    if (!definition) return;
    const actual = actualByDate?.get(date) ?? null;
    out.push({
      dayIndex,
      date,
      label: definition.label,
      exerciseCount: definition.rows.length,
      sets: definition.totals.sets,
      volume: definition.totals.volume,
      durationMin: definition.durationMin,
      exercises: definition.rows,
      actual,
      status: heatStatus({
        planned: definition.planned,
        hasActual: !!actual,
        date,
        today,
        compliance: complianceOf(definition.totals, actual),
      }),
      hasContent: definition.planned,
    });
  };

  // 1. Фиксированные даты слотов.
  explicitDates.forEach((date, index) => {
    if (!date || date < from || date > to) return;
    pushOccurrence(date, index);
  });

  // 2. Ротация — только для слотов без явной даты и только если дату вообще
  //    есть из чего вывести.
  if (rotationIndexes.length === 0 || !canResolveDates) {
    if (datedIndexes.size === 0) {
      // Дату вывести нечем — определения без дат: блоки скажут «не привязано
      // к дате», а не «пропущено».
      return definitions.map((definition) => ({
        dayIndex: definition.dayIndex,
        date: null,
        label: definition.label,
        exerciseCount: definition.rows.length,
        sets: definition.totals.sets,
        volume: definition.totals.volume,
        durationMin: definition.durationMin,
        exercises: definition.rows,
        actual: null,
        status: definition.planned ? 'planned' : 'rest',
        hasContent: definition.planned,
      }));
    }
    return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }

  // Один проход по диапазону. Для якорного графика — инкрементальный счётчик
  // тренировочных дней от `startDate` (как `anchoredPlanDayIndex`), а не скан
  // до каждой даты заново.
  const first = from < start! ? start! : from;
  const isRotationDay = (index: number) => !datedIndexes.has(index);
  let count = 0;
  if (weekdays === null) {
    // Досчитываем число тренировочных дней ДО начала диапазона.
    let cursor = start!;
    for (let guard = 0; cursor < first && guard <= 1830; guard += 1) {
      if (isTrainingDayFor(training, cursor, start!)) count += 1;
      cursor = shiftIsoDate(cursor, 1);
    }
  }
  let date = first;
  for (let guard = 0; date <= to && guard <= 3700; guard += 1) {
    if (weekdays !== null) {
      const index = weekdays.indexOf(mondayIndex(date));
      if (index >= 0 && isRotationDay(index)) pushOccurrence(date, index);
    } else {
      const trainingDay = isTrainingDayFor(training, date, start!);
      if (trainingDay) {
        count += 1;
        const index = (count - 1) % days.length;
        // Датированный слот в ротации участвует (цикл не сжимается), но второй
        // раз на угаданную дату не ставится.
        if (isRotationDay(index)) pushOccurrence(date, index);
      }
    }
    date = shiftIsoDate(date, 1);
  }
  return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * Дни плана, привязанные к датам и факту, за окно «4 недели назад … 5 вперёд».
 *
 * Именно это окно (а не «одна дата на день плана») нужно блокам
 * «сейчас/пропущено/далее» и недельной карте: план повторяется, и после первой
 * недели `current`/`next` иначе были бы пустыми.
 */
export function buildPlanSessions(args: Omit<PlanRangeArgs, 'from' | 'to'>): PlanSessionInfo[] {
  return planSessionsForRange(args);
}

/** Статус дня по плану/факту и дате, без «пропущено с полуночи». */
export function heatStatus(args: {
  planned: boolean;
  hasActual: boolean;
  date: string;
  today: string;
  compliance?: number;
}): HeatDayStatus {
  const { planned, hasActual, date, today } = args;
  if (hasActual) {
    if (!planned) return 'done';
    return complianceStatus(args.compliance == null ? 100 : args.compliance);
  }
  if (planned) {
    if (date === today) return 'today';
    return date < today ? 'missed' : 'planned';
  }
  return 'rest';
}

function complianceOf(planned: { sets: number; volume: number }, actual: SessionActual | null): number {
  // Единый канон с календарём (`training-compliance.engine`): подходы, затем тоннаж.
  return calcCompliance(planned, actual);
}

/** Раскладка дней плана на «сейчас / пропущено / следующая». */
export function classifyPlanSessions(sessions: PlanSessionInfo[], todayIso?: string): SessionBuckets {
  const today = isIsoDate(todayIso) ? String(todayIso) : localIsoDate();
  const dated = sessions.filter((session) => !!session.date);
  const undated = sessions.filter((session) => !session.date);
  const byDate = (a: PlanSessionInfo, b: PlanSessionInfo) => String(a.date).localeCompare(String(b.date));
  const past = dated.filter((session) => String(session.date) < today);
  // Пустой слот («отдых») не может быть «текущей тренировкой» или «следующей»:
  // его роль — просто отсутствие тренировки в этот день.
  const current = dated.find((session) => session.date === today && session.hasContent) ?? null;
  const future = dated.filter((session) => String(session.date) > today && session.hasContent).sort(byDate);
  return {
    current,
    missed: past.filter((session) => session.status === 'missed').sort((a, b) => byDate(b, a)),
    next: future[0] ?? null,
    // Пустой слот («отдых») не является «днём плана», даже если в эту дату была
    // тренировка: как и в `current`/`next`/`undated`, нужен `hasContent`.
    done: past
      .filter((session) => session.hasContent && (session.status === 'done' || session.status === 'partial'))
      .sort((a, b) => byDate(b, a)),
    undated: undated.filter((session) => session.hasContent),
  };
}

/**
 * Квартиль интенсивности 0..4 от значения и максимума периода.
 *
 * 0 — тренировки не было (а не «самая лёгкая»): иначе день отдыха красился бы
 * тем же цветом, что и реальная слабая тренировка. Верхняя граница — `max`,
 * поэтому самый тяжёлый день периода всегда 4.
 */
export function intensityBucket(value: number, max: number): number {
  const v = Number(value);
  const m = Number(max);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (!Number.isFinite(m) || m <= 0) return 1;
  const ratio = Math.max(0, Math.min(1, v / m));
  if (ratio >= 0.75) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

/** Индекс планового дня по дате из готового набора (для ячейки карты). */
function planIndexByDate(sessions: PlanSessionInfo[]): Map<string, PlanSessionInfo> {
  const map = new Map<string, PlanSessionInfo>();
  for (const session of sessions) {
    if (session.date && !map.has(session.date)) map.set(session.date, session);
  }
  return map;
}

function cellForDate(args: {
  date: string;
  plan: PlanSessionInfo | undefined;
  actual: SessionActual | undefined;
  today: string;
}): HeatCell {
  const { date, plan, actual, today } = args;
  const hasPlan = !!plan && plan.hasContent;
  const plannedTotals = { sets: plan?.sets ?? 0, volume: plan?.volume ?? 0 };
  const status = heatStatus({
    planned: hasPlan,
    hasActual: !!actual,
    date,
    today,
    compliance: complianceOf(plannedTotals, actual ?? null),
  });
  return {
    date,
    dayOfWeek: mondayIndex(date),
    planDayIndex: plan?.dayIndex ?? null,
    hasPlan,
    planLabel: plan?.label ?? '',
    planSets: plannedTotals.sets,
    planVolume: plannedTotals.volume,
    actualSets: actual?.sets ?? 0,
    actualVolume: actual?.volume ?? 0,
    status,
    // Интенсивность проставляется вторым проходом: она относительна периода.
    intensity: 0,
    manualDone: actual?.manual === true,
    isToday: date === today,
    isFuture: date > today,
  };
}

/** Чем измеряется интенсивность ячейки: подходы или тоннаж. */
export type HeatMetric = 'sets' | 'volume';

/** Второй проход: интенсивность относительно максимума периода. */
function withIntensity(cells: HeatCell[], metric: HeatMetric = 'sets'): HeatCell[] {
  const valueOf = (cell: HeatCell) => (metric === 'volume' ? cell.actualVolume : cell.actualSets);
  const maxSets = cells.reduce((max, cell) => Math.max(max, valueOf(cell)), 0);
  return cells.map((cell) => ({ ...cell, intensity: intensityBucket(valueOf(cell), maxSets) }));
}

/**
 * Агрегат по дням недели: сколько сессий, подходов и тоннажа «обычно» бывает
 * в понедельник. Считается только по ФАКТУ — карта показывает выполненное, а
 * не то, что было запланировано.
 */
export function weekdayHeat(cells: HeatCell[]): WeekdayHeat[] {
  const acc = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    label: WEEKDAY_LABELS_RU[dayOfWeek],
    sessions: 0,
    sets: 0,
    volume: 0,
    avgSets: 0,
    avgVolume: 0,
    intensity: 0,
  }));
  for (const cell of cells) {
    const bucket = acc[cell.dayOfWeek];
    if (!bucket) continue;
    // Ручная отметка — тоже сессия: день был, объём просто неизвестен.
    if (cell.actualSets <= 0 && !cell.manualDone) continue;
    bucket.sessions += 1;
    bucket.sets += cell.actualSets;
    bucket.volume += cell.actualVolume;
  }
  const maxVolume = acc.reduce((max, bucket) => Math.max(max, bucket.volume), 0);
  return acc.map((bucket) => ({
    ...bucket,
    avgSets: bucket.sessions > 0 ? Math.round(bucket.sets / bucket.sessions) : 0,
    avgVolume: bucket.sessions > 0 ? Math.round(bucket.volume / bucket.sessions) : 0,
    intensity: intensityBucket(bucket.volume, maxVolume),
  }));
}

function summarizeCubes(cells: HeatCell[]): {
  plannedSessions: number;
  doneSessions: number;
  missedSessions: number;
  actualSessions: number;
  totalSets: number;
  totalVolume: number;
  compliance: number;
} {
  let plannedSessions = 0;
  let doneSessions = 0;
  let partialSessions = 0;
  let missedSessions = 0;
  let actualSessions = 0;
  let totalSets = 0;
  let totalVolume = 0;
  for (const cell of cells) {
    if (cell.hasPlan) plannedSessions += 1;
    if (cell.actualSets > 0 || cell.manualDone) actualSessions += 1;
    // «Выполнено» — только по ПЛАНОВЫМ дням: внеплановая тренировка не должна
    // закрывать пропущенный понедельник в числителе compliance. Частичный день
    // (`partial`) входит в знаменатель, но не в числитель — тот же агрегат,
    // что у календаря (`generateTrainingCalendar`/`buildWeekSummaries`).
    if (cell.hasPlan && cell.status === 'done') doneSessions += 1;
    if (cell.hasPlan && cell.status === 'partial') partialSessions += 1;
    if (cell.status === 'missed') missedSessions += 1;
    totalSets += cell.actualSets;
    totalVolume += cell.actualVolume;
  }
  // Знаменатель compliance — наступившие дни (пропущенные + частичные + закрытые):
  // сегодня и будущее не должны понижать процент до конца дня.
  const due = doneSessions + partialSessions + missedSessions;
  return {
    plannedSessions,
    doneSessions,
    missedSessions,
    actualSessions,
    totalSets,
    totalVolume,
    compliance: due > 0 ? Math.round((doneSessions / due) * 100) : 0,
  };
}

/**
 * Месячная тепловая карта: сетка недель Пн…Вс + агрегат по дням недели.
 *
 * Пустые ячейки (дни соседних месяцев) — `null`, чтобы сетка не рисовала
 * тренировки чужого месяца.
 */
export function buildMonthHeat(args: {
  year: number;
  month: number;
  sessions: PlanSessionInfo[];
  actualByDate?: Map<string, SessionActual> | null;
  today?: string;
  /** Чем мерить интенсивность: подходы (по умолчанию) или тоннаж. */
  intensityBy?: HeatMetric;
}): MonthHeat {
  const year = Math.trunc(Number(args.year));
  const month = Math.trunc(Number(args.month));
  const today = isIsoDate(args.today) ? String(args.today) : localIsoDate();
  const actualByDate = args.actualByDate ?? null;
  const planByDate = planIndexByDate(args.sessions ?? []);
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const raw: HeatCell[] = [];
  const weeks: (HeatCell | null)[][] = [];
  let currentWeek: (HeatCell | null)[] = [];
  const leadingBlanks = (first.getDay() + 6) % 7;
  for (let i = 0; i < leadingBlanks; i += 1) currentWeek.push(null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = localIsoDate(new Date(year, month, day));
    raw.push(
      cellForDate({
        date,
        plan: planByDate.get(date),
        actual: actualByDate?.get(date),
        today,
      }),
    );
  }
  const cells = withIntensity(raw, args.intensityBy ?? 'sets');
  for (const cell of cells) {
    currentWeek.push(cell);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) currentWeek.push(null);
    weeks.push(currentWeek);
  }

  const summary = summarizeCubes(cells);
  return {
    year,
    month,
    weeks,
    cells,
    weekday: weekdayHeat(cells),
    ...summary,
  };
}

/** Недельная карта: понедельник + 7 ячеек (вне плана — `rest`). */
export function buildWeekHeat(args: {
  weekStart: string;
  sessions: PlanSessionInfo[];
  actualByDate?: Map<string, SessionActual> | null;
  today?: string;
  /** Чем мерить интенсивность: подходы (по умолчанию) или тоннаж. */
  intensityBy?: HeatMetric;
}): WeekHeat {
  const today = isIsoDate(args.today) ? String(args.today) : localIsoDate();
  const weekStart = mondayOfIso(String(args.weekStart ?? '')) ?? mondayOfIso(today) ?? today;
  const actualByDate = args.actualByDate ?? null;
  const planByDate = planIndexByDate(args.sessions ?? []);

  const raw: HeatCell[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = shiftIsoDate(weekStart, i);
    raw.push(
      cellForDate({
        date,
        plan: planByDate.get(date),
        actual: actualByDate?.get(date),
        today,
      }),
    );
  }
  const cells = withIntensity(raw, args.intensityBy ?? 'sets');
  return { weekStart, cells, ...summarizeCubes(cells) };
}
