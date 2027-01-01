/**
 * hrv-metrics.test.ts — D-14: расширенные HRV-метрики по RR (pNN50, Пуанкаре, LF/HF).
 *
 * Формулы общепринятые (Task Force 1996; Brennan 2001), проверяем на синтетике:
 * точные значения pNN50, аналитический пример для SD1/SD2, доминирование нужной
 * полосы на синусе известной частоты, честный null на коротком/невалидном ряду.
 */
import { describe, expect, it } from 'vitest';
import {
  computeFrequencyDomain,
  computePnn50,
  computePoincare,
  HRV_FREQ_INTERP_HZ,
  HRV_FREQ_MIN_DURATION_SEC,
  HRV_HF_BAND_HZ,
  HRV_LF_BAND_HZ,
} from '../pro/hrv-baseline.engine';

const popVar = (values: number[]): number => {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
};

/** Синтетическая тахограмма: RR(t) = base + Σ amp·sin(2π·hz·t), удары по накопленному времени. */
function synthRr(durationSec: number, waves: { hz: number; ampMs: number }[], baseMs = 1000): number[] {
  const out: number[] = [];
  let t = 0;
  while (t < durationSec) {
    let rr = baseMs;
    for (const w of waves) rr += w.ampMs * Math.sin(2 * Math.PI * w.hz * t);
    out.push(rr);
    t += rr / 1000;
  }
  return out;
}

describe('computePnn50', () => {
  it('доля соседних разниц > 50 мс, %', () => {
    expect(computePnn50([800, 860, 790, 850])).toBe(100);
    // разницы 10, 10, 80 → 1 из 3 = 33.3%
    expect(computePnn50([800, 810, 800, 880])).toBe(33.3);
  });

  it('граница строго > 50 мс: ровно 50 не считается', () => {
    expect(computePnn50([800, 850, 900])).toBe(0);
    expect(computePnn50([800, 850.5, 901.5])).toBe(100);
  });

  it('край: пусто/один элемент/мусор → null; мусор фильтруется', () => {
    expect(computePnn50([])).toBeNull();
    expect(computePnn50([800])).toBeNull();
    expect(computePnn50([0, -5, Number.NaN])).toBeNull();
    expect(computePnn50([800, Number.NaN, 860])).toBe(100);
    expect(computePnn50([800, 800, 800])).toBe(0);
  });

  it('пользовательский порог и защита от мусорного порога', () => {
    expect(computePnn50([800, 820, 840], 15)).toBe(100);
    expect(computePnn50([800, 820, 840], Number.NaN)).toBe(0);
  });
});

describe('computePoincare', () => {
  it('постоянный RR → SD1 = SD2 = 0, ratio = null', () => {
    const res = computePoincare([800, 800, 800, 800, 800]);
    expect(res).not.toBeNull();
    expect(res!.sd1).toBe(0);
    expect(res!.sd2).toBe(0);
    expect(res!.ratio).toBeNull();
    expect(res!.n).toBe(5);
  });

  it('аналитический пример: rr=[800,900,850,950] → SD1=50, SD2=sqrt(3750)=61.24', () => {
    const rr = [800, 900, 850, 950];
    const diffs = [100, -50, 100];
    const varRr = popVar(rr);
    const varDiff = popVar(diffs);
    expect(varRr).toBe(3125);
    expect(varDiff).toBe(5000);
    const res = computePoincare(rr);
    expect(res).not.toBeNull();
    expect(res!.sd1).toBeCloseTo(Math.sqrt(0.5 * varDiff), 2); // 50
    expect(res!.sd1).toBeCloseTo(50, 2);
    expect(res!.sd2).toBeCloseTo(Math.sqrt(2 * varRr - 0.5 * varDiff), 2); // 61.237
    expect(res!.sd2).toBeCloseTo(61.24, 2);
    expect(res!.ratio).toBeCloseTo(50 / Math.sqrt(3750), 2);
    expect(res!.n).toBe(4);
  });

  it('конечная выборка с отрицательной разностью под корнем SD2 зажимается в 0', () => {
    // чередование 800/900/800/900/800: 2·var(RR) − 0.5·var(ΔRR) = 4800 − 5000 < 0
    const res = computePoincare([800, 900, 800, 900, 800]);
    expect(res).not.toBeNull();
    expect(res!.sd1).toBeCloseTo(70.71, 2);
    expect(res!.sd2).toBe(0);
    expect(res!.ratio).toBeNull();
    expect(Number.isNaN(res!.sd2)).toBe(false);
  });

  it('край: пусто/один элемент/мусор → null', () => {
    expect(computePoincare([])).toBeNull();
    expect(computePoincare([800])).toBeNull();
    expect(computePoincare([Number.NaN, -1, 0])).toBeNull();
    // два валидных интервала: SD1=0, SD2=|ΔRR|/√2
    const two = computePoincare([800, 900]);
    expect(two).not.toBeNull();
    expect(two!.sd1).toBe(0);
    expect(two!.sd2).toBeCloseTo(100 / Math.SQRT2, 2);
  });
});

describe('computeFrequencyDomain (LF/HF, 4 Гц + периодограмма)', () => {
  it('константы полос и метода общепринятые', () => {
    expect(HRV_LF_BAND_HZ).toEqual([0.04, 0.15]);
    expect(HRV_HF_BAND_HZ).toEqual([0.15, 0.4]);
    expect(HRV_FREQ_MIN_DURATION_SEC).toBe(120);
    expect(HRV_FREQ_INTERP_HZ).toBe(4);
  });

  it('синус 0.1 Гц (LF) → мощность в LF, а не в HF', () => {
    const rr = synthRr(300, [{ hz: 0.1, ampMs: 60 }]);
    const res = computeFrequencyDomain(rr);
    expect(res).not.toBeNull();
    expect(res!.sampleRateHz).toBe(4);
    expect(res!.durationSec).toBeGreaterThanOrEqual(299);
    expect(res!.lfMs2).toBeGreaterThan(0);
    expect(res!.lfMs2).toBeGreaterThan(res!.hfMs2 * 5);
    expect(res!.lfHfRatio).not.toBeNull();
    expect(res!.lfHfRatio!).toBeGreaterThan(5);
    expect(res!.lfNu!).toBeGreaterThan(80);
    expect(res!.hfNu!).toBeCloseTo(100 - res!.lfNu!, 1);
    expect(res!.totalMs2).toBeCloseTo(res!.lfMs2 + res!.hfMs2, 1);
    // дисперсия синуса A=60: A²/2 = 1800 мс² — порядок мощности в полосе сохраняется
    expect(res!.lfMs2).toBeGreaterThan(800);
    expect(res!.lfMs2).toBeLessThan(3600);
  });

  it('синус 0.25 Гц (HF) → мощность в HF, а не в LF', () => {
    const rr = synthRr(300, [{ hz: 0.25, ampMs: 40 }]);
    const res = computeFrequencyDomain(rr);
    expect(res).not.toBeNull();
    expect(res!.hfMs2).toBeGreaterThan(0);
    expect(res!.hfMs2).toBeGreaterThan(res!.lfMs2 * 5);
    expect(res!.lfHfRatio).not.toBeNull();
    expect(res!.lfHfRatio!).toBeLessThan(0.2);
    expect(res!.hfNu!).toBeGreaterThan(80);
  });

  it('смешанный сигнал LF+HF: обе полосы ненулевые, LF доминирует по амплитуде', () => {
    const rr = synthRr(300, [
      { hz: 0.1, ampMs: 50 },
      { hz: 0.25, ampMs: 30 },
    ]);
    const res = computeFrequencyDomain(rr);
    expect(res).not.toBeNull();
    expect(res!.lfMs2).toBeGreaterThan(0);
    expect(res!.hfMs2).toBeGreaterThan(0);
    expect(res!.lfMs2).toBeGreaterThan(res!.hfMs2);
    expect(res!.lfHfRatio!).toBeGreaterThan(1.2);
    expect(res!.lfHfRatio!).toBeLessThan(6);
    expect(res!.lfNu! + res!.hfNu!).toBeCloseTo(100, 0);
  });

  it('честный null: короче 2 мин, пусто, невалидный RR', () => {
    expect(computeFrequencyDomain([])).toBeNull();
    expect(computeFrequencyDomain([1000])).toBeNull();
    // 120 ударов по 1000 мс → 119 с < 120 с → null
    expect(computeFrequencyDomain(new Array<number>(120).fill(1000))).toBeNull();
    // 121 удар → ровно 120 с → считается (нули при постоянном RR)
    const boundary = computeFrequencyDomain(new Array<number>(121).fill(1000));
    expect(boundary).not.toBeNull();
    expect(boundary!.lfMs2).toBe(0);
    expect(boundary!.hfMs2).toBe(0);
    expect(boundary!.lfHfRatio).toBeNull();
    expect(boundary!.lfNu).toBeNull();
    expect(boundary!.hfNu).toBeNull();
    // один невалидный интервал → null (шкала времени ломается, не подменяем)
    const withBad = synthRr(180, [{ hz: 0.1, ampMs: 40 }]);
    withBad[10] = Number.NaN;
    expect(computeFrequencyDomain(withBad)).toBeNull();
    const withNegative = synthRr(180, [{ hz: 0.1, ampMs: 40 }]);
    withNegative[5] = -10;
    expect(computeFrequencyDomain(withNegative)).toBeNull();
    const withZero = synthRr(180, [{ hz: 0.1, ampMs: 40 }]);
    withZero[7] = 0;
    expect(computeFrequencyDomain(withZero)).toBeNull();
  });

  it('детерминированность: одинаковый вход → одинаковый результат', () => {
    const rr = synthRr(180, [{ hz: 0.1, ampMs: 40 }]);
    expect(computeFrequencyDomain(rr)).toEqual(computeFrequencyDomain(rr));
  });
});
