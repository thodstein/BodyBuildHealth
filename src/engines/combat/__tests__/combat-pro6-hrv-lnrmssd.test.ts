import { describe, it, expect } from 'vitest';
import { lnRmssdReport, LN_RMSSD_SOURCE } from '../combat-monitoring.engine';

/**
 * P6 PRO: lnRMSSD + SWC по канону Plews 2013 / Buchheit 2014.
 * Движок не выдумывает порог: <21 валидного замера (3 полных 7-дневных окна) → null;
 * SWC = max(0.5×SD 7-дневных средних lnRMSSD, 0.03) — пол 0.03 (≈3 %) повторяет
 * канон pro/hrv-baseline, иначе плотная база обнуляет SWC. Статус — по среднему
 * последних 3 ln-замеров, а не по одному дню.
 */

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length);
};
const ln = Math.log;
const flat = (v: number, n = 21) => Array.from({ length: n }, () => v);

// Три полных окна с полярностью 50/60 — ненулевой SD окон, но 0.5×SD < 0.03,
// поэтому здесь SWC держится на полу.
const W1 = [50, 60, 50, 60, 50, 60, 50];
const W2 = [60, 50, 60, 50, 60, 50, 60];
const W3 = [50, 60, 50, 60, 50, 60, 55];
const THREE_WINDOWS = [...W1, ...W2, ...W3];

describe('lnRMSSD + SWC (Plews 2013 / Buchheit 2014)', () => {
  it('20 замеров → null; 21 → объект и 3 полных окна', () => {
    expect(lnRmssdReport(THREE_WINDOWS.slice(0, 20))).toBeNull(); // 20 — мало на 3 окна
    expect(lnRmssdReport([...THREE_WINDOWS.slice(0, 20), NaN])).toBeNull(); // 20 валидных + мусор

    const r = lnRmssdReport(THREE_WINDOWS)!;
    expect(r).not.toBeNull();
    expect(r.rolling7).toHaveLength(3);

    const windows = [THREE_WINDOWS.slice(0, 7), THREE_WINDOWS.slice(7, 14), THREE_WINDOWS.slice(14, 21)];
    const expected = windows.map((w) => mean(w.map(ln)));
    r.rolling7.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 10));

    // lnRmssd — среднее последних 3 ln-замеров, а не последний замер
    expect(r.lnRmssd).toBeCloseTo(mean(THREE_WINDOWS.slice(-3).map(ln)), 12);
    expect(r.lnRmssd).not.toBeCloseTo(ln(THREE_WINDOWS[THREE_WINDOWS.length - 1]), 6);
  });

  it('одинаковые 21 замер: SWC = пол 0.03 (а не 0), статус within', () => {
    const r = lnRmssdReport(flat(60))!;
    expect(r.swc).toBe(0.03);
    expect(r.status).toBe('within');
    expect(r.lnRmssd).toBeCloseTo(ln(60), 12);
    r.rolling7.forEach((v) => expect(v).toBeCloseTo(ln(60), 12));
    expect(r.note).toBe('в пределах обычных колебаний');
  });

  it('above: среднее последних 3 выше коридора, note нейтральный', () => {
    // +6 % к последним трём: (4/7)·ln(1.06) ≈ 0.033 ln > SWC-пол 0.03.
    const r = lnRmssdReport([...flat(60, 18), 63.6, 63.6, 63.6])!;
    expect(r.swc).toBe(0.03);
    expect(r.status).toBe('above');
    expect(r.lnRmssd).toBeGreaterThan(r.rolling7[r.rolling7.length - 1] + r.swc);
    expect(r.note).toContain('выше обычного диапазона');
    expect(r.note).toContain('не приказ повышать объём');
    expect(r.note).not.toContain('можно держать объём');
  });

  it('+1.7 % в среднем последних 3 — still within: это ниже пола SWC 0.03', () => {
    // ln(1.017) ≈ 0.0169; против lastWindow (в котором эти 3 уже учтены) — ещё меньше.
    // Именно так старый баг «61 vs 60 → восстановление лучше обычного» больше не проходит.
    const r = lnRmssdReport([...flat(60, 18), 61.02, 61.02, 61.02])!;
    expect(r.swc).toBe(0.03);
    expect(r.status).toBe('within');
    expect(r.note).toBe('в пределах обычных колебаний');
  });

  it('SWC = max(0.5×SD, 0.03) на разбросанном ряду (пересчёт в тесте)', () => {
    const vals = [...flat(40, 7), ...flat(60, 7), ...flat(80, 7)];
    const r = lnRmssdReport(vals)!;
    const expected = Math.max(0.5 * sd(r.rolling7), 0.03);
    expect(r.swc).toBeCloseTo(expected, 12);
    expect(r.swc).toBeCloseTo(0.5 * sd([ln(40), ln(60), ln(80)]), 12);
    expect(r.swc).toBeGreaterThan(0.03); // 0.5×SD работает, а не только пол
  });

  it('status — по 3-замерному среднему, а не по последнему замеру', () => {
    // 18 ровных дней, затем [70, 70, 50]: последний замер сам по себе ниже
    // коридора, но среднее последних трёх — внутри.
    const r = lnRmssdReport([...flat(60, 18), 70, 70, 50])!;
    const lastWindow = r.rolling7[r.rolling7.length - 1];
    expect(ln(50)).toBeLessThan(lastWindow - r.swc); // одиночный выброс был бы 'below'
    expect(r.status).toBe('within');
    expect(r.lnRmssd).toBeCloseTo(mean([70, 70, 50].map(ln)), 12);
  });

  it('below: среднее последних 3 ниже коридора, note без обещаний объёма', () => {
    const r = lnRmssdReport([...flat(60, 18), 56.4, 56.4, 56.4])!; // −6 %
    expect(r.status).toBe('below');
    expect(r.lnRmssd).toBeLessThan(r.rolling7[r.rolling7.length - 1] - r.swc);
    expect(r.note).toContain('ниже обычного диапазона');
    expect(r.note).toContain('объём не повышайте вслепую');
  });

  it('мусор фильтруется как в loadHrvHistory: 10–250 мс, только числа', () => {
    const clean = THREE_WINDOWS;
    const dirty = [...W1, NaN, 0, 5, 300, ...W2, '58' as any, null as any, undefined as any, Infinity, ...W3];
    const a = lnRmssdReport(dirty)!;
    const b = lnRmssdReport(clean)!;
    expect(a).not.toBeNull();
    expect(a.lnRmssd).toBeCloseTo(b.lnRmssd, 12);
    expect(a.rolling7).toEqual(b.rolling7);
    expect(a.swc).toBeCloseTo(b.swc, 12);
    expect(a.status).toBe(b.status);
  });

  it('source — ровно строка Plews/Buchheit с проверенными DOI', () => {
    expect(LN_RMSSD_SOURCE).toContain('doi:10.1007/s40279-013-0071-8');
    expect(LN_RMSSD_SOURCE).toContain('doi:10.3389/fphys.2014.00073');
    const r = lnRmssdReport(THREE_WINDOWS)!;
    expect(r.source).toBe(LN_RMSSD_SOURCE);
  });
});
