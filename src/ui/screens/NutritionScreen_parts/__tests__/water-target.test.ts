import { describe, expect, it } from 'vitest';
import {
  computeWaterStreak,
  nextWaterReminder,
  planWaterTargetMl,
  profileWaterTargetMl,
  resolveWaterTargetMl,
  waterReminderSlots,
} from '../water-target';

describe('water-target: план → профиль → фолбэк', () => {
  it('план waterCalc.total в литрах → мл (приоритет 1)', () => {
    const res = resolveWaterTargetMl({
      plan: { waterCalc: { total: 3.1 } },
      profile: { lifestyle: { dailyWaterLiters: 2.5 } },
      weightKg: 80,
    });
    expect(res).toEqual({ ml: 3100, source: 'plan' });
  });

  it('план waterCalc с явным targetMl в мл', () => {
    expect(planWaterTargetMl({ waterCalc: { targetMl: 2750, total: 2.5 } })).toBe(2750);
    expect(planWaterTargetMl({ waterCalc: { total: 2800 } })).toBe(2800);
  });

  it('пустой/битый waterCalc → фолбэк на профиль', () => {
    expect(
      resolveWaterTargetMl({
        plan: { waterCalc: null },
        profile: { lifestyle: { dailyWaterLiters: 2.2 } },
        weightKg: 80,
      }),
    ).toEqual({ ml: 2200, source: 'profile' });
    expect(planWaterTargetMl({ waterCalc: { total: 'oops' } })).toBeNull();
  });

  it('профиль: lifestyle.dailyWaterLiters и nutrition.waterLiters', () => {
    expect(profileWaterTargetMl({ lifestyle: { dailyWaterLiters: 2.4 } })).toBe(2400);
    expect(profileWaterTargetMl({ nutrition: { waterLiters: 2.6 } })).toBe(2600);
    expect(profileWaterTargetMl({ settings: { lifestyle: { dailyWaterLiters: 3 } } })).toBe(3000);
  });

  it('пользовательский ориентир воды — после плана, но до профиля и фолбэка', () => {
    expect(
      resolveWaterTargetMl({
        profile: { lifestyle: { dailyWaterLiters: 2 } },
        customWaterMl: 2450,
        weightKg: 70,
      }),
    ).toEqual({ ml: 2450, source: 'custom' });
    // План важнее пользовательского ориентира.
    expect(
      resolveWaterTargetMl({
        plan: { waterCalc: { total: 3.1 } },
        customWaterMl: 2450,
        weightKg: 70,
      }),
    ).toEqual({ ml: 3100, source: 'plan' });
    expect(resolveWaterTargetMl({ customWaterMl: 100, weightKg: 70 })).toEqual({
      ml: 2450,
      source: 'fallback',
    });
  });

  it('без плана и профиля — max(1500, weight × 35)', () => {
    expect(resolveWaterTargetMl({ weightKg: 80 })).toEqual({ ml: 2800, source: 'fallback' });
    expect(resolveWaterTargetMl({ weightKg: 30 })).toEqual({ ml: 1500, source: 'fallback' });
    expect(resolveWaterTargetMl({ weightKg: 0 })).toEqual({ ml: 2800, source: 'fallback' });
  });

  it('невалидные значения профиля (0, отрицательное, >20 л) игнорируются', () => {
    expect(profileWaterTargetMl({ lifestyle: { dailyWaterLiters: 0 } })).toBeNull();
    expect(profileWaterTargetMl({ lifestyle: { dailyWaterLiters: -1 } })).toBeNull();
    expect(profileWaterTargetMl({ lifestyle: { dailyWaterLiters: 50 } })).toBeNull();
  });

  it('реэкспортирует серию и интервальные слоты из движка воды', () => {
    expect(
      computeWaterStreak(
        [
          { date: '2026-01-04', ml: 2600 },
          { date: '2026-01-05', ml: 100 },
        ],
        2500,
        { today: '2026-01-05' },
      ),
    ).toEqual({ current: 1, best: 1 });
    const settings = { enabled: true, everyHours: 6, windowStart: '09:00', windowEnd: '21:00' };
    expect(waterReminderSlots(settings, '2026-01-05').map((s) => s.time)).toEqual(['09:00', '15:00', '21:00']);
    expect(nextWaterReminder(settings, new Date(2026, 0, 5, 16, 0, 0))?.time).toBe('21:00');
  });
});
