import { beforeEach, describe, expect, it } from 'vitest';
import { localIsoDate } from '../../../../../core/local-date';
import {
  DIARY_SELECTED_DATE_KEY,
  readSelectedDiaryDate,
  selectedDateLabel,
  setSelectedDiaryDate,
} from '../diary-selected-date';

describe('diary-selected-date (NUT-37)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('без сохранённой даты отдаёт сегодня', () => {
    expect(readSelectedDiaryDate()).toBe(localIsoDate());
  });

  it('запоминает выбранную дату и читает её после «перемонтирования»', () => {
    setSelectedDiaryDate('2026-01-15');
    const stored = JSON.parse(sessionStorage.getItem(DIARY_SELECTED_DATE_KEY) || '{}');
    expect(stored.date).toBe('2026-01-15');
    expect(readSelectedDiaryDate()).toBe('2026-01-15');
  });

  it('игнорирует мусор в ключе и не пишет невалидную дату', () => {
    sessionStorage.setItem(DIARY_SELECTED_DATE_KEY, 'not-a-date');
    expect(readSelectedDiaryDate()).toBe(localIsoDate());
    setSelectedDiaryDate('15.01.2026');
    expect(sessionStorage.getItem(DIARY_SELECTED_DATE_KEY)).toBe('not-a-date');
  });

  it('после полуночи «сегодня» становится новым днём, а выбранное прошлое — нет', () => {
    // Пользователь стоял на «сегодня» вчера.
    sessionStorage.setItem(DIARY_SELECTED_DATE_KEY, JSON.stringify({ date: '2020-01-01', asOf: '2020-01-01' }));
    expect(readSelectedDiaryDate()).toBe(localIsoDate());
    // Пользователь сознательно выбрал прошлое — дату не двигаем.
    sessionStorage.setItem(DIARY_SELECTED_DATE_KEY, JSON.stringify({ date: '2020-01-01', asOf: localIsoDate() }));
    expect(readSelectedDiaryDate()).toBe('2020-01-01');
  });

  it('подпись даты — DD.MM.YYYY', () => {
    expect(selectedDateLabel('2026-01-15')).toBe('15.01.2026');
  });
});
