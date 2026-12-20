/**
 * sleep-integration-support-diary.test.ts — getSupplementIntakeFromStorage
 * подхватывает основной дневник поддержки he_support_diary
 * ({ date, substances: { id: { taken, dose } } }) и не падает на его мусоре.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { getSupplementIntakeFromStorage } from '../sleep-integration.engine';

function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

describe('sleep-integration + he_support_diary', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('разворачивает принятые вещества дневника поддержки в плоские приёмы', () => {
    const d1 = new Date();
    d1.setDate(d1.getDate() - 1);
    const date = localDate(d1);
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        {
          date,
          substances: {
            magnesium: { taken: true, dose: '400 мг' },
            zinc: { taken: false, dose: '15 мг' },
            junk: null,
          },
        },
      ]),
    );
    const intake = getSupplementIntakeFromStorage(30);
    expect(intake.find((i) => i.substance === 'magnesium')).toEqual({ date, substance: 'magnesium', dose: '400 мг' });
    expect(
      intake.some((i) => i.substance === 'zinc'),
      'непринятое не попадает',
    ).toBe(false);
  });

  it('битый he_support_diary не ломает чтение legacy he_pharma_diary', () => {
    const d1 = new Date();
    d1.setDate(d1.getDate() - 1);
    const date = localDate(d1);
    localStorage.setItem('he_support_diary', '{oops');
    localStorage.setItem('he_pharma_diary', JSON.stringify([{ date, substance: 'testosterone', dose: '250mg' }]));
    const intake = getSupplementIntakeFromStorage(30);
    expect(intake.length).toBe(1);
    expect(intake[0].substance).toBe('testosterone');
  });
});
