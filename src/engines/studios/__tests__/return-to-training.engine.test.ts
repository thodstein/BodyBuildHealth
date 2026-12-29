import { describe, expect, it } from 'vitest';
import { daysBetweenIso, evaluateReturnToTraining } from '../return-to-training.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

const TODAY = '2026-03-31';

describe('daysBetweenIso', () => {
  it('считает календарные дни между локальными датами (без UTC-сдвига)', () => {
    expect(daysBetweenIso('2026-03-31', '2026-03-31')).toBe(0);
    expect(daysBetweenIso('2026-03-01', '2026-03-31')).toBe(30);
    expect(daysBetweenIso('2026-02-22', '2026-03-01')).toBe(7); // 2026 невисокосный
    expect(daysBetweenIso('2025-12-25', '2026-01-10')).toBe(16); // через границу года
    expect(daysBetweenIso('2026-03-31', '2026-03-24')).toBe(-7); // обратный порядок
  });

  it('устойчив к DST-переходам (весна/осень)', () => {
    expect(daysBetweenIso('2026-03-01', '2026-03-29')).toBe(28);
    expect(daysBetweenIso('2026-10-01', '2026-10-31')).toBe(30);
  });

  it('возвращает 0 для невалидных дат', () => {
    expect(daysBetweenIso('', TODAY)).toBe(0);
    expect(daysBetweenIso('not-a-date', TODAY)).toBe(0);
    expect(daysBetweenIso('2026-02-31', TODAY)).toBe(0);
    expect(daysBetweenIso(TODAY, 'garbage')).toBe(0);
  });
});

describe('evaluateReturnToTraining — границы простоя', () => {
  const cases: [number, boolean, number, number, number][] = [
    [0, false, 1, 1, 0],
    [6, false, 1, 1, 0],
    [7, true, 0.85, 0.95, 1],
    [13, true, 0.85, 0.95, 1],
    [14, true, 0.7, 0.9, 2],
    [27, true, 0.7, 0.9, 2],
    [28, true, 0.55, 0.85, 3],
    [60, true, 0.55, 0.85, 3],
  ];

  for (const [layoff, active, volume, weight, rir] of cases) {
    it(`${layoff} дн. → active=${active}, объём ${volume}, вес ${weight}, RIR +${rir}`, () => {
      const lastSessionDate = shiftIsoDate(TODAY, -layoff);
      const r = evaluateReturnToTraining({ lastSessionDate, today: TODAY, hasExerciseHistory: true });
      expect(r.layoffDays).toBe(layoff);
      expect(r.active).toBe(active);
      expect(r.volumeMultiplier).toBe(volume);
      expect(r.weightMultiplier).toBe(weight);
      expect(r.rirTarget).toBe(rir);
      expect(r.reason.length).toBeGreaterThan(10);
      expect(r.reason).toMatch(/[А-Яа-яЁё]/);
      expect(r.thresholds).toEqual({ mildDays: 7, moderateDays: 14, longDays: 28 });
    });
  }

  it('hasExerciseHistory не передан → считается, что история есть', () => {
    const r = evaluateReturnToTraining({ lastSessionDate: shiftIsoDate(TODAY, -28), today: TODAY });
    expect(r.active).toBe(true);
    expect(r.rirTarget).toBe(3);
  });

  it('реальные даты через границу месяца и года (28 дн. → длительный перерыв)', () => {
    // 2025-12-25 → 2026-01-22 = 28 дней
    const r = evaluateReturnToTraining({ lastSessionDate: '2025-12-25', today: '2026-01-22' });
    expect(r.layoffDays).toBe(28);
    expect(r.active).toBe(true);
    expect(r.volumeMultiplier).toBe(0.55);

    // 2026-02-22 → 2026-03-01 = 7 дней (лёгкий)
    const mild = evaluateReturnToTraining({ lastSessionDate: '2026-02-22', today: '2026-03-01' });
    expect(mild.layoffDays).toBe(7);
    expect(mild.active).toBe(true);
    expect(mild.volumeMultiplier).toBe(0.85);
  });
});

describe('evaluateReturnToTraining — честные нейтральные случаи', () => {
  it('нет даты / null / пустая строка / невалидная дата → неактивно и нейтрально', () => {
    const values: (string | null | undefined)[] = [undefined, null, '', 'garbage', '2026-02-31', '2026-13-01'];
    for (const lastSessionDate of values) {
      const r = evaluateReturnToTraining({ lastSessionDate, today: TODAY, hasExerciseHistory: true });
      expect(r.active).toBe(false);
      expect(r.layoffDays).toBe(0);
      expect(r.volumeMultiplier).toBe(1);
      expect(r.weightMultiplier).toBe(1);
      expect(r.rirTarget).toBe(0);
      expect(r.reason.length).toBeGreaterThan(10);
      expect(r.thresholds).toEqual({ mildDays: 7, moderateDays: 14, longDays: 28 });
    }
  });

  it('hasExerciseHistory=false не включает режим возврата даже после долгого перерыва', () => {
    const r = evaluateReturnToTraining({ lastSessionDate: '2026-01-01', today: TODAY, hasExerciseHistory: false });
    expect(r.active).toBe(false);
    expect(r.layoffDays).toBeGreaterThanOrEqual(28);
    expect(r.volumeMultiplier).toBe(1);
    expect(r.weightMultiplier).toBe(1);
    expect(r.rirTarget).toBe(0);
    expect(r.reason).toContain('истори');
  });

  it('будущая дата последней тренировки → неактивно и нейтрально', () => {
    const r = evaluateReturnToTraining({ lastSessionDate: '2026-04-05', today: TODAY, hasExerciseHistory: true });
    expect(r.active).toBe(false);
    expect(r.layoffDays).toBe(0);
    expect(r.volumeMultiplier).toBe(1);
    expect(r.weightMultiplier).toBe(1);
    expect(r.rirTarget).toBe(0);
    expect(r.reason).toContain('позже');
  });

  it('today по умолчанию — локальная сегодняшняя дата', () => {
    const r = evaluateReturnToTraining({ lastSessionDate: localIsoDate() });
    expect(r.layoffDays).toBe(0);
    expect(r.active).toBe(false);
    expect(r.volumeMultiplier).toBe(1);
    expect(r.rirTarget).toBe(0);
  });

  it('невалидный today безопасно откатывается на локальную сегодняшнюю дату', () => {
    const r = evaluateReturnToTraining({ lastSessionDate: localIsoDate(), today: 'not-a-date' });
    expect(r.layoffDays).toBe(0);
    expect(r.active).toBe(false);
  });
});
