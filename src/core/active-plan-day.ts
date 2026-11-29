/**
 * active-plan-day.ts — точный день плана у ЖИВОЙ тренировки.
 *
 * Зачем отдельный ключ: `ActiveSession` хранит упражнения/подходы, но не индекс
 * дня плана. Виджет раньше угадывал день по совпадению имён упражнений — на
 * full-body планах с повторяющимися движениями это мог быть чужой день, и «＋»
 * писал упражнение не из той строки. Плеер при старте фиксирует здесь
 * `sessionId → dayIndex`; виджет читает, только если `sessionId` совпал.
 *
 * Ключ одноразовый по сессии: завершение/сброс чистят его, чужая сессия не
 * подхватывает день. История (`he_workout_log_v2`) это поле не получает.
 */
import { isIsoDate, localIsoDate } from './local-date';

export const ACTIVE_PLAN_DAY_KEY = 'he_active_plan_day_v1';

export interface ActivePlanDay {
  sessionId: string;
  /** Локальная дата старта сессии. */
  date: string;
  /** 0-based индекс дня в `he_pl_runtime.days`. */
  dayIndex: number;
  /**
   * Отпечаток плана на момент старта: длина и `startDate`. План пересобрали —
   * индекс может указывать на другой день, поэтому виджет обязан откатиться
   * на сопоставление по упражнениям.
   */
  planDays?: number;
  planAnchor?: string;
  updatedAt: number;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Прочитать день живой сессии; `sessionId` обязателен, чтобы не взять чужой. */
export function readActivePlanDay(sessionId?: string | null): ActivePlanDay | null {
  if (!sessionId) return null;
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(ACTIVE_PLAN_DAY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActivePlanDay> | null;
    if (!parsed || parsed.sessionId !== sessionId) return null;
    if (!isIsoDate(parsed.date)) return null;
    const dayIndex = Math.trunc(Number(parsed.dayIndex));
    if (!Number.isFinite(dayIndex) || dayIndex < 0) return null;
    const updatedAt = Number(parsed.updatedAt);
    const planDaysRaw = Number(parsed.planDays);
    const planDays = Number.isFinite(planDaysRaw) && planDaysRaw > 0 ? Math.trunc(planDaysRaw) : undefined;
    const planAnchor =
      typeof parsed.planAnchor === 'string' && isIsoDate(parsed.planAnchor) ? parsed.planAnchor : undefined;
    return {
      sessionId: String(parsed.sessionId),
      date: String(parsed.date),
      dayIndex,
      planDays,
      planAnchor,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    };
  } catch {
    return null;
  }
}

/** Зафиксировать день стартовавшей сессии. Возвращает записанный индекс или null. */
export function writeActivePlanDay(
  sessionId: string,
  dayIndex: number,
  date: string = localIsoDate(),
  now: number = Date.now(),
): number | null {
  const idx = Math.trunc(Number(dayIndex));
  if (!sessionId || !isIsoDate(date) || !Number.isFinite(idx) || idx < 0) return null;
  const store = storage();
  if (!store) return null;
  try {
    // Отпечаток текущего плана: после пересборки индекс дня может означать
    // другой день, и виджет не должен доверять старой записи.
    let planDays = 0;
    let planAnchor = '';
    try {
      const rawPlan = store.getItem('he_pl_runtime');
      const runtime = rawPlan ? JSON.parse(rawPlan) : null;
      const days = Array.isArray(runtime?.days) ? runtime.days.filter((d: any) => Array.isArray(d?.exercises)) : [];
      planDays = days.length;
      planAnchor =
        typeof runtime?.startDate === 'string' && isIsoDate(runtime.startDate.slice(0, 10))
          ? runtime.startDate.slice(0, 10)
          : '';
    } catch {
      /* плана нет — отпечаток пустой */
    }
    store.setItem(
      ACTIVE_PLAN_DAY_KEY,
      JSON.stringify({ sessionId, date, dayIndex: idx, planDays, planAnchor, updatedAt: now } satisfies ActivePlanDay),
    );
    return idx;
  } catch {
    return null;
  }
}

/** Снять день, только если он принадлежит этой сессии (чужую запись не трогаем). */
export function clearActivePlanDay(sessionId?: string | null): void {
  const store = storage();
  if (!store) return;
  try {
    if (sessionId) {
      const current = readActivePlanDay(sessionId);
      if (!current) return;
    }
    store.removeItem(ACTIVE_PLAN_DAY_KEY);
  } catch {
    /* приватный режим/квота — записи просто нет */
  }
}
