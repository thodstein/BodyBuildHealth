import { describe, expect, it } from 'vitest';
import { sessionDateFor, TRAINING_DAY_OFFSETS } from '../strength-sport-ta-dates.engine';

describe('Даты сессий: учебные дни, не подряд', () => {
  it('5 дней: Пн/Вт/Ср/Пт/Сб', () => {
    expect(TRAINING_DAY_OFFSETS[5]).toEqual([0, 1, 2, 4, 5]);
    expect([1, 2, 3, 4, 5].map((d) => sessionDateFor('2026-01-05', 1, d, 5))).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-09',
      '2026-01-10',
    ]);
  });

  it('3 дня: Пн/Ср/Пт, 2 дня: Пн/Чт', () => {
    expect([1, 2, 3].map((d) => sessionDateFor('2026-01-05', 1, d, 3))).toEqual([
      '2026-01-05',
      '2026-01-07',
      '2026-01-09',
    ]);
    expect([1, 2].map((d) => sessionDateFor('2026-01-05', 1, d, 2))).toEqual(['2026-01-05', '2026-01-08']);
  });

  it('без sessionsPerWeek — прежнее поведение (day-1)', () => {
    expect(sessionDateFor('2026-01-05', 1, 3)).toBe('2026-01-07');
  });
});
