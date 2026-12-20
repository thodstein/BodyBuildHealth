/**
 * symptom-correlation.test.ts — F-11: честная статистика корреляций
 * «симптом ↔ вещество» (point-biserial, t-test p-value, Holm).
 */
import { describe, it, expect } from 'vitest';
import {
  computeSymptomSubstanceCorrelations,
  holmAdjust,
  pointBiserial,
  studentTTwoSidedP,
} from '../symptom-correlation.engine';

describe('symptom-correlation math', () => {
  it('studentTTwoSidedP даёт известные табличные значения', () => {
    expect(studentTTwoSidedP(0, 10)).toBeCloseTo(1, 6);
    // t=2.228, df=10 → p≈0.05
    expect(studentTTwoSidedP(2.228, 10)).toBeGreaterThan(0.045);
    expect(studentTTwoSidedP(2.228, 10)).toBeLessThan(0.055);
    // t=2.101, df=18 → p≈0.05
    expect(studentTTwoSidedP(2.101, 18)).toBeGreaterThan(0.045);
    expect(studentTTwoSidedP(2.101, 18)).toBeLessThan(0.055);
    // t=1, df=1 → p=0.5
    expect(studentTTwoSidedP(1, 1)).toBeCloseTo(0.5, 4);
    // симметрия по знаку
    expect(studentTTwoSidedP(-2.228, 10)).toBeCloseTo(studentTTwoSidedP(2.228, 10), 10);
    // вырожденные входы
    expect(studentTTwoSidedP(NaN, 10)).toBe(1);
    expect(studentTTwoSidedP(2, 0)).toBe(1);
  });

  it('pointBiserial считает r как корреляцию Пирсона для бинарного x', () => {
    // x=1: [10, 8, 9], x=0: [2, 4, 3] — сильная положительная связь
    const pairs = [
      { x: 1 as const, y: 10 },
      { x: 1 as const, y: 8 },
      { x: 1 as const, y: 9 },
      { x: 0 as const, y: 2 },
      { x: 0 as const, y: 4 },
      { x: 0 as const, y: 3 },
    ];
    const pb = pointBiserial(pairs)!;
    expect(pb.n).toBe(6);
    expect(pb.n1).toBe(3);
    expect(pb.n0).toBe(3);
    expect(pb.r).toBeGreaterThan(0.95);
    // нет вариации y → null
    expect(
      pointBiserial([
        { x: 1, y: 5 },
        { x: 1, y: 5 },
        { x: 0, y: 5 },
        { x: 0, y: 5 },
      ]),
    ).toBeNull();
    // меньше 4 наблюдений → null
    expect(
      pointBiserial([
        { x: 1, y: 1 },
        { x: 0, y: 2 },
      ]),
    ).toBeNull();
  });

  it('holmAdjust монотонно усиливает p и сохраняет порядок', () => {
    expect(holmAdjust([])).toEqual([]);
    const adj = holmAdjust([0.01, 0.04, 0.03]);
    expect(adj[0]).toBeCloseTo(0.03, 10); // 0.01*3
    expect(adj[2]).toBeCloseTo(0.06, 10); // 0.03*2
    expect(adj[1]).toBeCloseTo(0.06, 10); // max(0.06, 0.04*1)
    expect(holmAdjust([1, 0.5]).every((p) => p <= 1)).toBe(true);
  });
});

describe('computeSymptomSubstanceCorrelations', () => {
  const mkDays = (n: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(2026, 0, 1 + i);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return date;
    });

  it('находит сильную значимую связь после Holm и игнорирует слабую', () => {
    const dates = mkDays(20);
    const supportEntries = dates.map((date, i) => ({
      date,
      substances: i % 2 === 0 ? { magnesium: { taken: true } } : { magnesium: { taken: false } },
    }));
    // симптом: в дни приёма 8-10, без приёма 1-3 (сильная связь)
    const strongDays = dates.map((date, i) => ({
      date,
      entries: [{ symptomId: 'headache', severity: i % 2 === 0 ? 8 + (i % 3) : 1 + (i % 3) }],
    }));
    const res = computeSymptomSubstanceCorrelations({
      supportEntries,
      symptomDays: strongDays,
      symptoms: [{ id: 'headache', name: 'Headache' }],
      resolveSubstanceName: () => 'Magnesium',
    });
    expect(res.testedPairs).toBe(1);
    expect(res.rows.length).toBe(1);
    const row = res.rows[0];
    expect(row.substanceName).toBe('Magnesium');
    expect(row.symptomName).toBe('Headache');
    expect(row.r).toBeGreaterThan(0.9);
    expect(row.pAdjusted).toBeLessThan(0.05);
    expect(row.significant).toBe(true);
    expect(row.countWith).toBe(10);
    expect(row.countWithout).toBe(10);
  });

  it('мало дней/нет вариации → пусто и testedPairs=0; дни без оценки симптома не считаются нулём', () => {
    const dates = mkDays(10);
    const supportEntries = dates.map((date) => ({ date, substances: { a: { taken: true } } }));
    // симптом оценён только в 2 днях → недостаточно
    const sparse = dates.slice(0, 2).map((date) => ({
      date,
      entries: [{ symptomId: 's1', severity: 5 }],
    }));
    const res = computeSymptomSubstanceCorrelations({
      supportEntries,
      symptomDays: sparse,
      symptoms: [{ id: 's1', name: 'S1' }],
    });
    expect(res.rows).toEqual([]);
    expect(res.testedPairs).toBe(0);

    // нет вещества в записях → пусто
    const none = computeSymptomSubstanceCorrelations({
      supportEntries: dates.map((date) => ({ date, substances: {} })),
      symptomDays: dates.map((date) => ({ date, entries: [{ symptomId: 's1', severity: 3 }] })),
      symptoms: [{ id: 's1', name: 'S1' }],
    });
    expect(none.testedPairs).toBe(0);
  });

  it('несколько пар: Holm может погасить пограничную связь', () => {
    const dates = mkDays(12);
    const supportEntries = dates.map((date, i) => ({
      date,
      substances: {
        a: { taken: i % 2 === 0 },
        b: { taken: i % 3 === 0 },
      },
    }));
    const symptomDays = dates.map((date, i) => ({
      date,
      entries: [{ symptomId: 's', severity: i % 2 === 0 ? 7 : 3 }],
    }));
    const res = computeSymptomSubstanceCorrelations({
      supportEntries,
      symptomDays,
      symptoms: [{ id: 's', name: 'S' }],
    });
    expect(res.testedPairs).toBe(2);
    // связь с 'a' точная, с 'b' слабее; значимой должна остаться только сильная (или никто, если n мал)
    expect(res.rows.every((r) => r.pAdjusted >= r.p)).toBe(true);
    expect(res.rows.some((r) => r.substanceId === 'b')).toBe(false);
  });
});
