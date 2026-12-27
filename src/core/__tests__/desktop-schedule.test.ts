/**
 * desktop-schedule.test.ts — чистый расчёт следующего срабатывания
 * планировщика уведомлений Windows-версии (desktop/schedule.cjs).
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { nextOccurrence } = require('../../../desktop/schedule.cjs') as {
  nextOccurrence: (
    nowMs: number,
    spec: { repeat?: string; hour?: number; minute?: number; weekday?: number },
  ) => number | null;
};

function local(y: number, m: number, d: number, h = 0, min = 0): number {
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

describe('desktop schedule nextOccurrence', () => {
  it('1. daily: сегодняшнее будущее время, иначе завтра', () => {
    const now = local(2026, 12, 27, 8, 0);
    expect(nextOccurrence(now, { repeat: 'daily', hour: 9, minute: 30 })).toBe(local(2026, 12, 27, 9, 30));
    expect(nextOccurrence(now, { repeat: 'daily', hour: 8, minute: 0 })).toBe(local(2026, 12, 28, 8, 0));
    expect(nextOccurrence(now, { repeat: 'daily', hour: 7, minute: 59 })).toBe(local(2026, 12, 28, 7, 59));
  });

  it('2. daily: переход через месяц/год', () => {
    const now = local(2026, 12, 31, 23, 50);
    expect(nextOccurrence(now, { repeat: 'daily', hour: 0, minute: 5 })).toBe(local(2027, 1, 1, 0, 5));
  });

  it('3. weekly: Capacitor 1=Вс … 7=Сб (JS getDay = weekday - 1)', () => {
    // 2026-12-27 — воскресенье.
    const sunday = local(2026, 12, 27, 10, 0);
    expect(new Date(sunday).getDay()).toBe(0);
    // 1 = воскресенье: сегодня в 11:00 ещё впереди.
    expect(nextOccurrence(sunday, { repeat: 'weekly', weekday: 1, hour: 11, minute: 0 })).toBe(
      local(2026, 12, 27, 11, 0),
    );
    // 1 = воскресенье: в 09:00 уже прошло → через неделю.
    expect(nextOccurrence(sunday, { repeat: 'weekly', weekday: 1, hour: 9, minute: 0 })).toBe(local(2027, 1, 3, 9, 0));
    // 2 = понедельник → 28 декабря.
    expect(nextOccurrence(sunday, { repeat: 'weekly', weekday: 2, hour: 9, minute: 0 })).toBe(
      local(2026, 12, 28, 9, 0),
    );
    // 7 = суббота → 2 января 2027.
    expect(nextOccurrence(sunday, { repeat: 'weekly', weekday: 7, hour: 8, minute: 15 })).toBe(
      local(2027, 1, 2, 8, 15),
    );
  });

  it('4. невалидные входы → null', () => {
    const now = local(2026, 12, 27, 10, 0);
    expect(nextOccurrence(now, { repeat: 'daily', hour: 24, minute: 0 })).toBeNull();
    expect(nextOccurrence(now, { repeat: 'daily', hour: 9, minute: 60 })).toBeNull();
    expect(nextOccurrence(now, { repeat: 'weekly', weekday: 0, hour: 9, minute: 0 })).toBeNull();
    expect(nextOccurrence(now, { repeat: 'weekly', weekday: 8, hour: 9, minute: 0 })).toBeNull();
    expect(nextOccurrence(now, { repeat: 'monthly', hour: 9, minute: 0 })).toBeNull();
    expect(nextOccurrence(Number.NaN, { repeat: 'daily', hour: 9, minute: 0 })).toBeNull();
  });
});
