/**
 * exec-data.ts — чистые данные хаба проведения: масштаб карты, человеческие
 * даты, адаптер микроцикла под движок тепловой карты.
 *
 * Зачем отдельный модуль: `ExecutionZone` уже ~1700 строк, а месяц, неделя и
 * день считаются из одного набора дат. Здесь только функции без React/DOM —
 * их можно проверять без рендера, и они не тянут за собой хранилище.
 */
import { parseLocalIsoDate, isIsoDate } from '../../../../core/local-date';
import { epley1RM } from '../../../../engines/e1rm';
import { mondayIndex } from '../../../../engines/training-day.engine';
import { WEEKDAY_LABELS_RU } from '../../../../engines/training-heat.engine';

/** Масштаб карты тренировок: месяц → неделя → день. */
export type ExecScale = 'month' | 'week' | 'day';

export const EXEC_SCALE_KEY = 'he_exec_scale_v1';

/** Порядок кнопок переключателя — от широкого к узкому. */
export const EXEC_SCALE_OPTIONS: ReadonlyArray<readonly [ExecScale, string]> = [
  ['month', 'Месяц'],
  ['week', 'Неделя'],
  ['day', 'День'],
];

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Прочитать масштаб; битое/чужое значение — «день» (самый частый режим). */
export function readExecScale(): ExecScale {
  const store = storage();
  if (!store) return 'day';
  try {
    const raw = store.getItem(EXEC_SCALE_KEY);
    return raw === 'month' || raw === 'week' || raw === 'day' ? raw : 'day';
  } catch {
    return 'day';
  }
}

/** Записать масштаб. Возвращает выбранное значение и при неудачной записи. */
export function writeExecScale(scale: ExecScale): ExecScale {
  const value: ExecScale = scale === 'month' || scale === 'week' || scale === 'day' ? scale : 'day';
  const store = storage();
  try {
    store?.setItem(EXEC_SCALE_KEY, value);
  } catch {
    /* приватный режим/квота: выбор живёт до перезапуска, но экран не падает */
  }
  return value;
}

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_NOMINATIVE = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

/** «Пн, 15 дек» — так дату читают, не сверяя с календарём. Пусто — даты нет. */
export function humanDate(iso: string | null | undefined): string {
  const raw = String(iso ?? '');
  // `parseLocalIsoDate` молча переносит невозможную дату («2026-02-31» → 3 марта),
  // поэтому сначала проверяем календарь: иначе UI печатает дату, которой не было.
  if (!isIsoDate(raw)) return '';
  const date = parseLocalIsoDate(raw);
  if (!date) return '';
  return `${WEEKDAY_LABELS_RU[mondayIndex(raw)]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

/** «15.12» — короткая подпись внутри плотной строки. */
export function shortDate(iso: string | null | undefined): string {
  const raw = String(iso ?? '');
  if (!isIsoDate(raw)) return '';
  const date = parseLocalIsoDate(raw);
  if (!date) return '';
  return `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** «Декабрь 2026» — заголовок месячной карты. */
export function monthTitle(year: number, month: number): string {
  const name = MONTHS_NOMINATIVE[month] ?? '';
  return `${name} ${year}`.trim();
}

/** Сдвиг курсора месяца на delta (Date сам переносит год). */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const date = new Date(year, month + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/** Индекс дня недели из метки микроцикла («Пн» → 0, «Ср (тяж)» → 2). */
export function weekdayFromLabel(label: unknown): number | null {
  const head = String(label ?? '')
    .trim()
    .slice(0, 2);
  const index = WEEKDAY_LABELS_RU.indexOf(head as (typeof WEEKDAY_LABELS_RU)[number]);
  return index >= 0 ? index : null;
}

/**
 * Микроцикл в форме дня плана для `training-heat.engine`.
 *
 * Почему адаптер: в микроцикле поле отдыха называется `restSeconds`, а движок
 * (и `he_pl_runtime`) читают `restSec` — без переноса строка «отдых» у дня
 * микроцикла всегда была бы пустой. `dayOfWeek` появляется только если метка
 * дня — реальный день недели, иначе дату не выводим.
 */
export function microDayForHeat(day: any): any {
  if (!day || typeof day !== 'object') return day;
  const exercises = Array.isArray(day.exercises) ? day.exercises : [];
  const byLabel = weekdayFromLabel(day.day);
  return {
    ...day,
    ...(byLabel !== null ? { dayOfWeek: byLabel } : {}),
    exercises: exercises.map((exercise: any) =>
      exercise && typeof exercise === 'object'
        ? { ...exercise, restSec: exercise.restSec ?? exercise.restSeconds }
        : exercise,
    ),
  };
}

const INTENSITY_RU: Record<string, string> = {
  low: 'низкая',
  medium: 'средняя',
  high: 'высокая',
  very_high: 'очень высокая',
};

/** Русская подпись интенсивности дня; неизвестное значение — пусто (не выдумка). */
export function intensityLabelRu(value: unknown): string {
  const key = String(value ?? '')
    .trim()
    .toLowerCase();
  return INTENSITY_RU[key] ?? '';
}

/**
 * Оценка длительности дня по подходам — та же формула, что была в карточке
 * (5 минут на вход/переходы + 1 минута на подход). Это оценка, поэтому в UI
 * она всегда с «~»; если в плане есть durationMin, показываем его.
 *
 * Ноль подходов → 0, а не «~5 мин»: у пустого дня нет ни входа, ни работы,
 * и вызывающим не нужно помнить про исключение.
 */
export function estimateMinutes(sets: number): number {
  const count = Math.max(0, Math.round(Number(sets) || 0));
  if (count === 0) return 0;
  return Math.round((count * 60 + 300) / 60);
}

/** Готовая сводка дня: считается один раз, а не в трёх блоках разметки. */
export interface DaySummary {
  exercises: number;
  sets: number;
  minutes: number;
  /** `null` — веса в плане нет (тоннаж не выдумываем). */
  volume: number | null;
  /** Пусто — интенсивность в плане не задана. */
  intensity: string;
  /** Минуты взяты из плана, а не оценены по подходам. */
  minutesFromPlan: boolean;
}

export function daySummary(args: {
  /** `volume` — точный тоннаж упражнения по всем `targetSets` (`planExerciseRows`). */
  rows: Array<{ sets: number; reps: number; weight: number; volume?: number }>;
  durationMin?: number | null;
  intensity?: unknown;
}): DaySummary {
  const rows = Array.isArray(args.rows) ? args.rows : [];
  let sets = 0;
  let volume = 0;
  let hasWeight = false;
  for (const row of rows) {
    sets += Math.max(0, Math.round(Number(row?.sets) || 0));
    // Точный тоннаж по targetSets главнее «первый подход × подходы»: пирамида
    // 10×60 + 8×80 + 6×100 — это 1840 кг, а не 10×60×3 = 1800; и вес первого
    // подхода 0 больше не прячет веса следующих.
    const exact = Number(row?.volume);
    const rowVolume =
      Number.isFinite(exact) && exact > 0
        ? exact
        : (Number(row?.sets) || 0) * (Number(row?.reps) || 0) * (Number(row?.weight) || 0);
    if (rowVolume > 0) {
      hasWeight = true;
      volume += rowVolume;
    }
  }
  const fromPlan = Number(args.durationMin) > 0 ? Math.round(Number(args.durationMin)) : null;
  return {
    exercises: rows.length,
    sets,
    // 0 подходов — оценки нет: «~5 мин» у пустого дня было выдумкой.
    minutes: fromPlan ?? (sets > 0 ? estimateMinutes(sets) : 0),
    // Тоннаж показываем только когда он реально посчитан: вес есть И повторы
    // известны. Иначе сводка печатала «0 кг» там, где повторы — диапазон-строка.
    volume: hasWeight && volume > 0 ? Math.round(volume) : null,
    intensity: intensityLabelRu(args.intensity),
    minutesFromPlan: fromPlan !== null,
  };
}

/**
 * Даты, закрытые вручную в календаре тренировок («✓ Отм.»).
 *
 * Реализация живёт в `core/calendar-marks.ts` — там же ключ и событие
 * `he-cal-manual-changed`. Здесь реэкспорт, чтобы хаб импортировал один модуль
 * `exec-data` и не тянул лишние зависимости.
 */
export { readManualDoneDates } from '../../../../core/calendar-marks';

/** Последняя известная работа по упражнению из журнала (без кэша сессии). */
export interface ExerciseLastInfo {
  bestE1RM: number;
  lastDate: string;
  sessions: number;
  volume: number;
}

/**
 * Прогресс по упражнениям из ЖУРНАЛА (`he_workout_log_v2`), а не из кэша,
 * который пишется только после завершения сессии. До первой тренировки блок
 * «Прогресс по упражнениям дня» показывал «Нет данных», хотя импортированная
 * история уже была.
 *
 * e1RM — канонический Epley (`engines/e1rm`), объём — вес×повторы по подходам.
 */
export function buildLastInfoFromSessions(items: unknown): Map<string, ExerciseLastInfo> {
  const map = new Map<string, ExerciseLastInfo>();
  const list = Array.isArray(items) ? (items as any[]) : [];
  const nameKey = (name: unknown) =>
    String(name ?? '')
      .trim()
      .toLowerCase();
  for (const session of list) {
    const date = typeof session?.date === 'string' ? session.date.slice(0, 10) : '';
    if (!isIsoDate(date)) continue;
    const exercises = Array.isArray(session?.exercises) ? session.exercises : [];
    for (const exercise of exercises) {
      const key = nameKey(exercise?.exerciseName ?? exercise?.name);
      if (!key) continue;
      const sets = Array.isArray(exercise?.sets) ? exercise.sets : [];
      let best = 0;
      let volume = 0;
      for (const set of sets) {
        const weight = Number(set?.weightKg ?? set?.weight) || 0;
        const reps = Number(set?.reps) || 0;
        if (weight <= 0 || reps <= 0) continue;
        volume += weight * reps;
        best = Math.max(best, epley1RM(weight, reps));
      }
      const prev = map.get(key);
      map.set(key, {
        bestE1RM: Math.max(prev?.bestE1RM ?? 0, best),
        // Журнал может быть неотсортированным: дата — максимум, а не «последняя запись».
        lastDate: !prev?.lastDate || date > prev.lastDate ? date : prev.lastDate,
        sessions: (prev?.sessions ?? 0) + 1,
        volume: (prev?.volume ?? 0) + volume,
      });
    }
  }
  return map;
}

/** Человеческая подпись статуса дня тепловой карты. */ export function heatStatusLabel(status: string): string {
  switch (status) {
    case 'done':
      return 'выполнено';
    case 'partial':
      return 'частично';
    case 'missed':
      return 'пропущено';
    case 'planned':
      return 'план';
    case 'today':
      return 'сегодня';
    default:
      return 'отдых';
  }
}
