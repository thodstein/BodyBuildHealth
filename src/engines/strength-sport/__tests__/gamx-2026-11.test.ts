/**
 * gamx-2026-11.test.ts — GAMX (официальная система очков IWF с 22.04.2026).
 *
 * Reference-кейсы взяты из OWLCMS GAMX2_SPEC.md (R gamlss.dist reference), допуск 0.02 очка.
 * Таблицы — src/data/gamx/params-total-sen-*.json (1501 строка, 40.0..190.0 кг, шаг 0.1).
 */
import { describe, it, expect } from 'vitest';
import { calcGAMX, GAMX_SOURCE } from '../strength-sport-gamx.engine';

const TOL = 0.02;

const MEN_REF: Array<[bodyweight: number, total: number, expected: number]> = [
  [55, 200, 827.08],
  [61, 250, 892.88],
  [67, 280, 916.85],
  [73, 310, 961.73],
  [81, 340, 1020.74],
  [89, 370, 1094.89],
  [96, 390, 1134.51],
  [102, 410, 1183.9],
  [109, 430, 1230.9],
  [120, 450, 1300.98],
];

const WOMEN_REF: Array<[bodyweight: number, total: number, expected: number]> = [
  [45, 130, 842.7],
  [49, 160, 929.82],
  [55, 180, 951.52],
  [59, 195, 979.08],
  [64, 210, 1008.47],
  [71, 230, 1048.06],
  [76, 245, 1083.84],
  [81, 255, 1112.91],
  [87, 270, 1190.52],
  [100, 290, 1263.83],
];

function score(total: number, bodyweight: number, sex: string): number {
  const s = calcGAMX(total, bodyweight, sex);
  expect(s, `GAMX(${total}, ${bodyweight}, ${sex})`).not.toBeNull();
  return s as number;
}

describe('GAMX reference cases (GAMX2_SPEC.md)', () => {
  for (const [bw, total, expected] of MEN_REF) {
    it(`men ${total}kg @ ${bw}kg -> ${expected}`, () => {
      expect(Math.abs(score(total, bw, 'male') - expected)).toBeLessThanOrEqual(TOL);
    });
  }
  for (const [bw, total, expected] of WOMEN_REF) {
    it(`women ${total}kg @ ${bw}kg -> ${expected}`, () => {
      expect(Math.abs(score(total, bw, 'female') - expected)).toBeLessThanOrEqual(TOL);
    });
  }
});

describe('GAMX bodyweight handling', () => {
  it('clamps bodyweight below table minimum (39 kg == 40 kg)', () => {
    expect(calcGAMX(200, 39, 'male')).toBe(calcGAMX(200, 40, 'male'));
    expect(calcGAMX(130, 39, 'female')).toBe(calcGAMX(130, 40, 'female'));
  });

  it('clamps bodyweight above table maximum (250 kg == 190 kg)', () => {
    expect(calcGAMX(450, 250, 'male')).toBe(calcGAMX(450, 190, 'male'));
    expect(calcGAMX(290, 250, 'female')).toBe(calcGAMX(290, 190, 'female'));
  });

  it('interpolates linearly between 0.1 kg rows', () => {
    const at55_0 = score(200, 55.0, 'male');
    const at55_05 = score(200, 55.05, 'male');
    const at55_1 = score(200, 55.1, 'male');
    // Очки падают с ростом массы при фиксированном тотале; половина шага — между соседями.
    expect(at55_05).toBeLessThan(at55_0);
    expect(at55_05).toBeGreaterThan(at55_1);
    expect(at55_05).toBeCloseTo((at55_0 + at55_1) / 2, 1);
  });
});

describe('GAMX invalid inputs', () => {
  it('returns null for non-positive or non-finite total', () => {
    expect(calcGAMX(0, 80, 'male')).toBeNull();
    expect(calcGAMX(-100, 80, 'male')).toBeNull();
    expect(calcGAMX(NaN, 80, 'male')).toBeNull();
    expect(calcGAMX(Infinity, 80, 'male')).toBeNull();
  });

  it('returns null for non-positive or non-finite bodyweight', () => {
    expect(calcGAMX(200, 0, 'male')).toBeNull();
    expect(calcGAMX(200, -5, 'female')).toBeNull();
    expect(calcGAMX(200, NaN, 'female')).toBeNull();
    expect(calcGAMX(200, Infinity, 'female')).toBeNull();
  });
});

describe('GAMX monotonicity and formatting', () => {
  it('more total -> more points (men and women)', () => {
    // Верх диапазона — до p = 1, где официальная реализация штатно возвращает null.
    for (let total = 100; total <= 380; total += 20) {
      expect(score(total + 20, 73, 'male')).toBeGreaterThan(score(total, 73, 'male'));
    }
    for (let total = 100; total <= 280; total += 20) {
      expect(score(total + 20, 64, 'female')).toBeGreaterThan(score(total, 64, 'female'));
    }
  });

  it('sex aliases: female/жен/FEMALE share the women table, empty -> men', () => {
    expect(calcGAMX(245, 76, 'жен')).toBe(calcGAMX(245, 76, 'female'));
    expect(calcGAMX(245, 76, 'FEMALE')).toBe(calcGAMX(245, 76, 'female'));
    expect(calcGAMX(310, 73, '')).toBe(calcGAMX(310, 73, 'male'));
    expect(calcGAMX(245, 76, 'female')).not.toBe(calcGAMX(245, 76, 'male'));
  });

  it('rounds score to 2 decimals', () => {
    const s = score(310, 73, 'male');
    expect(Math.round(s * 100) / 100).toBe(s);
    expect(String(s)).toMatch(/^\d+(\.\d{1,2})?$/);
  });

  it('GAMX_SOURCE points at the IWF announcement and OWLCMS provenance', () => {
    expect(GAMX_SOURCE).toContain('GAMX');
    expect(GAMX_SOURCE).toContain('iwf.sport/2026/04/22');
    expect(GAMX_SOURCE).toContain('OWLCMS');
  });
});
