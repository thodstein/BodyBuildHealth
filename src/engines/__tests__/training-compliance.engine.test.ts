import { describe, expect, it } from 'vitest';
import { calcCompliance, complianceStatus } from '../training-compliance.engine';

describe('training-compliance: единая метрика выполнения', () => {
  it('ручная отметка → 100, даже без подходов и тоннажа', () => {
    expect(calcCompliance({ sets: 4, volume: 400 }, { sets: 0, volume: 0, manual: true })).toBe(100);
    expect(calcCompliance({ sets: 0, volume: 0 }, { manual: true })).toBe(100);
    expect(complianceStatus(calcCompliance({ sets: 4 }, { manual: true }))).toBe('done');
  });

  it('нет факта → 0', () => {
    expect(calcCompliance({ sets: 4, volume: 400 }, null)).toBe(0);
    expect(calcCompliance({ sets: 4, volume: 400 }, undefined)).toBe(0);
  });

  it('основная метрика — подходы: тоннаж не перебивает частичные подходы', () => {
    // Все 100 % тоннажа при половине подходов — это partial (50), а не done.
    expect(calcCompliance({ sets: 4, volume: 400 }, { sets: 2, volume: 400 })).toBe(50);
    expect(complianceStatus(calcCompliance({ sets: 4, volume: 400 }, { sets: 2, volume: 400 }))).toBe('partial');
    // И наоборот: все подходы при половине тоннажа — done (100).
    expect(calcCompliance({ sets: 4, volume: 400 }, { sets: 4, volume: 200 })).toBe(100);
  });

  it('подходы округляются и ограничиваются 0..100', () => {
    expect(calcCompliance({ sets: 3 }, { sets: 1 })).toBe(33);
    expect(calcCompliance({ sets: 3 }, { sets: 2 })).toBe(67);
    expect(calcCompliance({ sets: 3 }, { sets: 5 })).toBe(100);
    expect(calcCompliance({ sets: 10 }, { sets: 1 })).toBe(10);
  });

  it('если плановых подходов нет или факт без подходов — считает тоннаж', () => {
    expect(calcCompliance({ sets: 0, volume: 300 }, { sets: 0, volume: 150 })).toBe(50);
    expect(calcCompliance({ sets: 3, volume: 300 }, { sets: 0, volume: 300 })).toBe(100);
    expect(calcCompliance({ sets: 3, volume: 300 }, { sets: 0, volume: 90 })).toBe(30);
  });

  it('bodyweight-план (volume=0) оценивается по подходам', () => {
    expect(calcCompliance({ sets: 4, volume: 0 }, { sets: 3, volume: 0 })).toBe(75);
    expect(complianceStatus(calcCompliance({ sets: 4, volume: 0 }, { sets: 4, volume: 0 }))).toBe('done');
  });

  it('факт с работой без плановых чисел → 100; пустой факт → 0', () => {
    expect(calcCompliance({ sets: 0, volume: 0 }, { sets: 3, volume: 0 })).toBe(100);
    expect(calcCompliance({ sets: 0, volume: 0 }, { sets: 0, volume: 500 })).toBe(100);
    expect(calcCompliance({ sets: 0, volume: 0 }, { sets: 0, volume: 0 })).toBe(0);
    expect(calcCompliance({ sets: 4, volume: 400 }, { sets: 0, volume: 0 })).toBe(0);
  });

  it('пороги статуса: >=80 done, >=30 partial, иначе missed', () => {
    expect(complianceStatus(100)).toBe('done');
    expect(complianceStatus(80)).toBe('done');
    expect(complianceStatus(79)).toBe('partial');
    expect(complianceStatus(30)).toBe('partial');
    expect(complianceStatus(29)).toBe('missed');
    expect(complianceStatus(0)).toBe('missed');
    expect(complianceStatus(-10)).toBe('missed');
    expect(complianceStatus(150)).toBe('done');
  });

  it('мусорные/отрицательные числа не дают отрицательный или сверх-100 процент', () => {
    expect(calcCompliance({ sets: -4, volume: -100 }, { sets: 2, volume: 50 })).toBe(100);
    expect(calcCompliance({ sets: Number.NaN }, { sets: 2 })).toBe(100);
    expect(calcCompliance({ sets: 4 }, { sets: Number.NaN })).toBe(0);
  });
});
