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

/** Дата сессии: понедельник недели 1 + (week-1)*7 + (day-1). */
export function sessionDateFor(startDate: string | null | undefined, week: number, day: number): string | null {
  if (!startDate) return null;
  const w = Math.max(1, Math.round(Number(week) || 1));
  const d = Math.max(1, Math.round(Number(day) || 1));
  return addDaysIso(startDate, (w - 1) * 7 + (d - 1));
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
