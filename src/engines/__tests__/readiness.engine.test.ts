/**
 * readiness.engine.test.ts — регресс существующей calcReadiness (до D-06):
 * сон/качество/пробуждения/хронотип → recovery/nutrition/support/fatigue,
 * множители DOMS/mixQuality и conservative-причины. Дополнение v2 не меняет
 * поведение старой функции.
 */
import { describe, expect, it } from 'vitest';
import { calcReadiness } from '../readiness.engine';
import type { ReadinessInput } from '../../core/types';

const make = (overrides: Partial<ReadinessInput> = {}): ReadinessInput => ({
  sleepHours: 8,
  sleepQuality: 8,
  nightAwakenings: 1,
  hrvRatio: 1,
  doms: 0,
  stress: 0,
  calRatio: 1,
  proteinRatio: 1,
  waterRatio: 1,
  fiberRatio: 1,
  omega3Flag: true,
  trainingLoadRatio: 0,
  subjFatigue: 0,
  hrIncrease: 0,
  chronotype: 'mixed',
  ...overrides,
});

describe('calcReadiness — регресс D-06', () => {
  it('базовый расчёт: recovery 66, nutrition 100, support 0, fatigue 0, sleep 90', () => {
    expect(calcReadiness(make())).toEqual({
      recovery: 66,
      nutrition: 100,
      support: 0,
      fatigue: 0,
      sleep: 90,
      isConservative: false,
      conservativeReason: '',
    });
  });

  it('сон капается на 9 ч, жаворонок после 23:00 и сова до 07:00 теряют 5 баллов', () => {
    const capped = calcReadiness(
      make({
        sleepHours: 12,
        sleepQuality: 10,
        nightAwakenings: 0,
        hrvRatio: 0.5,
        chronotype: 'lark',
        bedtime: '23:30',
      }),
    );
    expect(capped.sleep).toBe(100);
    expect(capped.recovery).toBe(55);

    const owl = calcReadiness(make({ sleepQuality: 10, nightAwakenings: 0, chronotype: 'owl', wakeTime: '06:30' }));
    expect(owl.sleep).toBe(95);
    expect(owl.recovery).toBe(68);
  });

  it('HRV ratio клампится в 0.5..1.5', () => {
    expect(calcReadiness(make({ hrvRatio: 1.5 })).recovery).toBe(81);
    expect(calcReadiness(make({ hrvRatio: 0.1 })).recovery).toBe(51);
  });

  it('DOMS > 8 умножает восстановление на 0.9; стресс вычитается', () => {
    const doms = calcReadiness(make({ doms: 10 }));
    // 36 + 30 − 20 = 46 → ×0.9 = 41.4 → 41
    expect(doms.recovery).toBe(41);
    expect(calcReadiness(make({ stress: 10 })).recovery).toBe(56);
  });

  it('mixQualityScore меняет восстановление и усталость на ±3', () => {
    const good = calcReadiness(make({ mixQualityScore: 90 }));
    expect(good.recovery).toBe(69);
    expect(good.fatigue).toBe(0);
    const bad = calcReadiness(make({ mixQualityScore: 20 }));
    expect(bad.recovery).toBe(63);
    expect(bad.fatigue).toBe(3);
  });

  it('питание: взвешенная сумма коэффициентов + омега-3, кап 1 по каждому (calRatio с полом 0.5)', () => {
    expect(calcReadiness(make({ calRatio: 2, proteinRatio: 2, waterRatio: 2, fiberRatio: 2 })).nutrition).toBe(100);
    // calRatio клампится в 0.5..1 → 0.5·0.3 + 0.4·0.25 + 0.4·0.2 + 0.4·0.15 = 0.39
    expect(
      calcReadiness(make({ calRatio: 0.4, proteinRatio: 0.4, waterRatio: 0.4, fiberRatio: 0.4, omega3Flag: false }))
        .nutrition,
    ).toBe(39);
  });

  it('support = 1 − произведение (1 − coverage), без карты — 0', () => {
    const res = calcReadiness(make({ riskCoverageMap: { a: 0.5, b: 0.5 } }));
    expect(res.support).toBe(75);
  });

  it('усталость = 50% нагрузка + 30% субъективно + 20% пульс', () => {
    const res = calcReadiness(make({ trainingLoadRatio: 0.5, subjFatigue: 5, hrIncrease: 0.5 }));
    expect(res.fatigue).toBe(50);
  });

  it('conservative-причины: восстановление <40, усталость >70, питание <50', () => {
    const lowRec = calcReadiness(
      make({ sleepHours: 4, sleepQuality: 1, nightAwakenings: 5, hrvRatio: 0.5, chronotype: 'lark', bedtime: '23:30' }),
    );
    expect(lowRec.sleep).toBe(28);
    expect(lowRec.recovery).toBe(26);
    expect(lowRec.isConservative).toBe(true);
    expect(lowRec.conservativeReason).toBe('Восстановление < 40');

    const highFatigue = calcReadiness(make({ trainingLoadRatio: 1, subjFatigue: 10, hrIncrease: 1 }));
    expect(highFatigue.fatigue).toBe(100);
    expect(highFatigue.isConservative).toBe(true);
    expect(highFatigue.conservativeReason).toBe('Усталость > 70');

    const lowNut = calcReadiness(
      make({ calRatio: 0.4, proteinRatio: 0.4, waterRatio: 0.4, fiberRatio: 0.4, omega3Flag: false }),
    );
    expect(lowNut.nutrition).toBe(39);
    expect(lowNut.isConservative).toBe(true);
    expect(lowNut.conservativeReason).toBe('Питание < 50');
  });
});
