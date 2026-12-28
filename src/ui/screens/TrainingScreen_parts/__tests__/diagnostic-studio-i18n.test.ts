import { describe, expect, it } from 'vitest';
import {
  DIAG_DIRECTION_EN,
  DIAG_STAGE_EN,
  DIAG_STAGE_SHORT_EN,
  diagCount,
  diagDate,
  diagDateTime,
  diagDayMs,
  diagDueLabel,
  diagText,
} from '../diagnostic-studio-i18n';

describe('diagnostic-studio-i18n: RU/EN-слой студии', () => {
  it('diagText возвращает RU байт-в-байт и EN по локали', () => {
    expect(diagText('ru', 'Причина', 'Cause')).toBe('Причина');
    expect(diagText('en', 'Причина', 'Cause')).toBe('Cause');
    expect(DIAG_STAGE_EN.retest).toBe('Dynamics');
    expect(DIAG_DIRECTION_EN.armlift).toBe('Armlifting');
    expect(Object.keys(DIAG_STAGE_EN)).toHaveLength(6);
    expect(Object.keys(DIAG_DIRECTION_EN)).toHaveLength(6);
  });

  it('diagCount: русская плюрализация через ru-plural, английская one/many', () => {
    const ru = ['кейс', 'кейса', 'кейсов'] as const;
    const en = ['case', 'cases'] as const;
    expect(diagCount('ru', 1, ru, en)).toBe('1 кейс');
    expect(diagCount('ru', 2, ru, en)).toBe('2 кейса');
    expect(diagCount('ru', 5, ru, en)).toBe('5 кейсов');
    expect(diagCount('ru', 11, ru, en)).toBe('11 кейсов');
    expect(diagCount('en', 1, ru, en)).toBe('1 case');
    expect(diagCount('en', 3, ru, en)).toBe('3 cases');
  });

  it('diagDate/diagDateTime: ISO → дд.мм.гггг, битые значения → «—»', () => {
    const iso = new Date(2026, 11, 28, 9, 5).toISOString();
    expect(diagDate(iso)).toBe('28.12.2026');
    expect(diagDateTime(iso)).toBe('28.12.2026 09:05');
    expect(diagDate(null)).toBe('—');
    expect(diagDate('not-a-date')).toBe('—');
    expect(diagDateTime(undefined)).toBe('—');
  });

  it('date-only YYYY-MM-DD не плывёт через UTC: день остаётся тем же, полночь локальная', () => {
    expect(diagDate('2027-01-10')).toBe('10.01.2027');
    expect(diagDateTime('2027-01-10')).toBe('10.01.2027 00:00');
    const ms = diagDayMs('2027-01-10');
    expect(ms).not.toBeNull();
    const d = new Date(ms as number);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2027, 0, 10, 0]);
    expect(diagDayMs('')).toBeNull();
    expect(diagDayMs('junk')).toBeNull();

    const now = new Date(2027, 0, 10, 8, 0).getTime();
    expect(diagDueLabel('ru', '2027-01-10', now)).toEqual({ text: 'сегодня', overdue: false, today: true });
    expect(diagDueLabel('ru', '2027-01-11', now).text).toBe('через 1 день');
    expect(diagDueLabel('ru', '2027-01-09', now).overdue).toBe(true);
  });

  it('EN-подписи этапов и коротких описаний заполнены для всех 6 этапов', () => {
    expect(Object.keys(DIAG_STAGE_SHORT_EN)).toHaveLength(6);
    expect(DIAG_STAGE_SHORT_EN.diagnose).toContain('Screening');
    expect(DIAG_STAGE_SHORT_EN.retest).toContain('Retest');
  });

  it('diagDueLabel: сегодня / через N дней / просрочен, с корректной плюрализацией', () => {
    const now = new Date(2026, 11, 28, 12, 0).getTime();
    const today = new Date(2026, 11, 28, 9, 0).toISOString();
    const plus3 = new Date(2026, 11, 31, 9, 0).toISOString();
    const minus2 = new Date(2026, 11, 26, 9, 0).toISOString();

    expect(diagDueLabel('ru', today, now)).toEqual({ text: 'сегодня', overdue: false, today: true });
    expect(diagDueLabel('en', today, now)).toEqual({ text: 'today', overdue: false, today: true });

    const p3 = diagDueLabel('ru', plus3, now);
    expect(p3.overdue).toBe(false);
    expect(p3.text).toBe('через 3 дня');
    expect(diagDueLabel('en', plus3, now).text).toBe('in 3 days');

    const m2 = diagDueLabel('ru', minus2, now);
    expect(m2.overdue).toBe(true);
    expect(m2.text).toBe('просрочен на 2 дня');
    expect(diagDueLabel('en', minus2, now).text).toBe('2 days overdue');

    expect(diagDueLabel('ru', new Date(2026, 11, 29, 9, 0).toISOString(), now).text).toBe('через 1 день');
    expect(diagDueLabel('ru', new Date(2026, 11, 22, 9, 0).toISOString(), now).text).toBe('просрочен на 6 дней');
    expect(diagDueLabel('ru', null, now).text).toBe('дата не задана');
    expect(diagDueLabel('ru', 'junk', now).text).toBe('дата не задана');
  });
});
