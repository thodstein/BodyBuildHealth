import { describe, it, expect } from 'vitest';
import { courseDurationWeeks, courseStartWeek, courseEndWeek, drugActiveWeeks } from '../risk-course-duration';

describe('risk-course-duration: длительность курса как у движка (недели 1-based, конец включительно)', () => {
  it('12 недель с startWeek=1 — это 12 недель, а не 11 (старый баг -1)', () => {
    expect(courseDurationWeeks([{ startWeek: 1, endWeek: 12 }])).toBe(12);
  });

  it('startWeek=0 — та же первая неделя, что и 1; endWeek по умолчанию 12', () => {
    expect(courseDurationWeeks([{ startWeek: 0, endWeek: 12 }])).toBe(12);
    expect(courseDurationWeeks([{ startWeek: undefined, endWeek: 12 }])).toBe(12);
    expect(courseDurationWeeks([{ startWeek: 1 }])).toBe(12);
    expect(drugActiveWeeks(0, undefined)).toBe(12);
    expect(drugActiveWeeks(15, undefined)).toBe(1);
  });

  it('препарат с 4-й по 12-ю неделю активен 9 недель', () => {
    expect(drugActiveWeeks(4, 12)).toBe(9);
    expect(courseDurationWeeks([{ startWeek: 4, endWeek: 12 }])).toBe(9);
  });

  it('общий охват курса: [{1..8}, {4..12}] — 12 недель (от 1-й до 12-й), а не 9', () => {
    expect(
      courseDurationWeeks([
        { startWeek: 1, endWeek: 8 },
        { startWeek: 4, endWeek: 12 },
      ]),
    ).toBe(12);
  });

  it('пустой курс — 0 недель; endWeek по умолчанию 12; конец раньше старта не даёт отрицательных', () => {
    expect(courseDurationWeeks([])).toBe(0);
    expect(courseStartWeek(0)).toBe(1);
    expect(courseEndWeek(undefined)).toBe(12);
    expect(courseEndWeek(0)).toBe(12);
    expect(drugActiveWeeks(10, 5)).toBe(1);
  });

  it('берёт общий охват от самой ранней до самой поздней недели', () => {
    expect(
      courseDurationWeeks([
        { startWeek: 1, endWeek: 8 },
        { startWeek: 1, endWeek: 16 },
      ]),
    ).toBe(16);
    expect(
      courseDurationWeeks([
        { startWeek: 3, endWeek: 8 },
        { startWeek: 1, endWeek: 4 },
      ]),
    ).toBe(8);
  });
});
