/**
 * plan-day-selection.ts — выбранный день плана на дату: ОДИН источник для плеера,
 * дневника, in-app виджетов и homescreen-виджетов.
 *
 * Зачем отдельный ключ: день плана раньше считали в трёх местах по-разному —
 * плеер по графику профиля (`pickPlanDayIndex`), homescreen-виджет «Тренировка»
 * брал последнюю сессию, дневник — `trainingOutput.plan[день недели]`. Поэтому
 * «сегодняшняя тренировка» в приложении и в виджете расходилась, а выбрать день
 * и закрепить его было негде: ручной выбор жил только в state плеера и умирал
 * при закрытии.
 *
 * Контракт:
 *  - хранится только ЯВНЫЙ выбор человека на конкретную дату (`date`), а не
 *    расчёт: нет выбора — день по-прежнему считает `training-day.engine`;
 *  - выбор «одноразовый на день»: вчерашняя запись не переезжает на сегодня
 *    (иначе недельный цикл застрял бы на дне, выбранном неделю назад);
 *  - индекс клампится по длине плана при чтении: план мог укоротиться/смениться;
 *  - после записи шлётся `he-plan-day-selected`, чтобы открытый плеер, дневник и
 *    in-app пульт перерисовались без перезапуска.
 */
import { isIsoDate, localIsoDate } from './local-date';

export const PLAN_DAY_SELECTION_KEY = 'he_plan_day_selected';
export const PLAN_DAY_SELECTED_EVENT = 'he-plan-day-selected';

export interface PlanDaySelection {
  /** Локальная дата YYYY-MM-DD, на которую сделан выбор. */
  date: string;
  /** 0-based индекс дня в `he_pl_runtime.days`. */
  dayIndex: number;
  /** Момент записи (UTC-мс) — диагностика, не расчёт. */
  updatedAt: number;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function normalizeIndex(value: unknown): number | null {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/** Сырой выбор без проверки длины плана. Битая запись → null, а не «день 0». */
export function readPlanDaySelection(): PlanDaySelection | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(PLAN_DAY_SELECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanDaySelection> | null;
    if (!parsed || !isIsoDate(parsed.date)) return null;
    const dayIndex = normalizeIndex(parsed.dayIndex);
    if (dayIndex === null) return null;
    const updatedAt = Number(parsed.updatedAt);
    return {
      date: String(parsed.date),
      dayIndex,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Выбранный день для даты `iso` или null, если выбора нет / он устарел / вне плана.
 * `planDays` обязателен: без длины плана нельзя отличить «день 5» от опечатки.
 */
export function selectedPlanDayFor(iso: string, planDays: number): number | null {
  const total = Math.trunc(Number(planDays));
  if (!(total > 0) || !isIsoDate(iso)) return null;
  const saved = readPlanDaySelection();
  if (!saved || saved.date !== iso) return null;
  if (saved.dayIndex < 0 || saved.dayIndex >= total) return null;
  return saved.dayIndex;
}

/**
 * Закрепить день плана на дату. Возвращает записанный индекс или null, если
 * хранилище недоступно/значение невалидно (вызывающий не должен обещать выбор).
 */
export function writePlanDaySelection(iso: string, dayIndex: number, now: number = Date.now()): number | null {
  const index = normalizeIndex(dayIndex);
  if (index === null || !isIsoDate(iso)) return null;
  const store = storage();
  if (!store) return null;
  try {
    store.setItem(PLAN_DAY_SELECTION_KEY, JSON.stringify({ date: iso, dayIndex: index, updatedAt: now }));
  } catch {
    return null;
  }
  notifyPlanDaySelected();
  return index;
}

export function clearPlanDaySelection(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(PLAN_DAY_SELECTION_KEY);
  } catch {
    /* приватный режим/квота — выбора просто нет */
  }
  notifyPlanDaySelected();
}

/** Оповестить открытые экраны. Без window (тесты/сервер) — no-op. */
export function notifyPlanDaySelected(): void {
  try {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    window.dispatchEvent(new Event(PLAN_DAY_SELECTED_EVENT));
  } catch {
    /* noop */
  }
}

/**
 * День плана для даты с учётом явного выбора. `fallback` — расчёт движка
 * (`pickPlanDayIndex`); вызывающий передаёт его, чтобы этот модуль не тянул
 * engines и оставался чистым хранилищем выбора.
 */
export function planDayWithSelection(iso: string, planDays: number, fallback: number): number {
  const total = Math.trunc(Number(planDays));
  const base =
    Number.isFinite(Number(fallback)) && total > 0 ? Math.max(0, Math.min(total - 1, Math.trunc(Number(fallback)))) : 0;
  const selected = selectedPlanDayFor(iso, total);
  return selected === null ? base : selected;
}

/** Сегодняшняя дата — тонкая обёртка, чтобы вызывающие не дублировали канон. */
export function todayPlanDate(): string {
  return localIsoDate();
}
