/**
 * strength-sport-ta-dates.engine.ts — даты сессий ТА-плана и дни до старта.
 *
 * Зачем: дат-тейпер считался по НАЧАЛУ недели, поэтому старт в воскресенье и в
 * понедельник одной недели получал одинаковый срез, а per-session cessation
 * (последняя тяжёлая за 7-10/10-14 дней) был невозможен. Только локальные
 * календарные даты (core/local-date), без UTC-сдвигов.
 */

import { localIsoDate, parseLocalIsoDate } from '../../core/local-date';

/** Локальная ISO-дата через N дней; null при невалидном входе. */
export function addDaysIso(iso: string | null | undefined, days: number): string | null {
  const d = parseLocalIsoDate(String(iso ?? ''));
  if (!d) return null;
  d.setDate(d.getDate() + Math.trunc(days));
  return localIsoDate(d);
}

/** Учебные дни недели для N сессий (0 = понедельник). */
export const TRAINING_DAY_OFFSETS: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

/**
 * Дата сессии: понедельник недели 1 + (week-1)*7 + день.
 * Если задан sessionsPerWeek, день раскладывается по учебным дням
 * (2: Пн/Чт, 3: Пн/Ср/Пт, 4: Пн/Вт/Чт/Сб, 5: Пн-Ср/Пт-Сб, 6: Пн-Сб),
 * а не подряд. Без него сохраняется прежнее поведение (day-1).
 */
export function sessionDateFor(
  startDate: string | null | undefined,
  week: number,
  day: number,
  sessionsPerWeek?: number | null,
): string | null {
  if (!startDate) return null;
  const w = Math.max(1, Math.round(Number(week) || 1));
  const d = Math.max(1, Math.round(Number(day) || 1));
  const n = Number(sessionsPerWeek);
  const offsets = Number.isInteger(n) ? TRAINING_DAY_OFFSETS[n] : undefined;
  const dayOffset = offsets && offsets.length ? offsets[(d - 1) % offsets.length] : d - 1;
  return addDaysIso(startDate, (w - 1) * 7 + dayOffset);
}

/** Дней до старта (положительно = до старта, отрицательно = после). */
export function daysUntil(
  competitionDate: string | null | undefined,
  dateIso: string | null | undefined,
): number | null {
  const c = parseLocalIsoDate(String(competitionDate ?? ''));
  const d = parseLocalIsoDate(String(dateIso ?? ''));
  if (!c || !d) return null;
  return Math.round((c.getTime() - d.getTime()) / 86400000);
}
