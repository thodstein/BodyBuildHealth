/**
 * v7-organ-wiring.test.ts — регрессии аудита V7 (2026-12-27):
 *  1) organ inputs: C_GH/GHSR_eff из GH/IGF-курса, Neurotox_chem в
 *     нейротоксичности, Proteinz из proteinPerKg;
 *  2) per-drug PD-аффинности в receptor-симуляции (PK-путь);
 *  3) склейка разбитых/дублирующихся строк курса (не 2× доза).
 */
import { describe, expect, it } from 'vitest';
import { runV7Simulation, type V7RiskInput } from '../risk-engine-v7';
import { computeV7Matrix, normalizeV7Course, type MatrixInput } from '../risk-engine-v7-matrix';
import type { CourseEntry } from '../../core/types';

const course = (
  substanceId: string,
  doseValue: number,
  doseUnit: string,
  frequency: number | string,
  startWeek = 1,
  endWeek = 12,
): CourseEntry => ({
  id: `${substanceId}-${startWeek}-${endWeek}`,
  substanceId,
  doseValue,
  doseUnit,
  frequency,
  startWeek,
  endWeek,
});

const v7Input = (c: CourseEntry[] = [], extra: Partial<V7RiskInput> = {}): V7RiskInput => ({
  labs: [],
  course: c,
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
  ...extra,
});

const matrixInput = (c: CourseEntry[] = []): MatrixInput => ({
  labs: [],
  course: c,
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
});

describe('V7 organ inputs: placeholder-поля запитаны от канонических данных', () => {
  it('GH-курс повышает GH/IGF-орган и STAT-механизмы относительно пустого профиля', () => {
    const empty = runV7Simulation(v7Input());
    const gh = runV7Simulation(v7Input([course('hgh', 4, 'IU', 'daily')]));
    expect(empty.organSummary.ghigf.meanS).toBe(0);
    expect(gh.organSummary.ghigf.meanS).toBeGreaterThan(empty.organSummary.ghigf.meanS);
    // C_GH входит и в печёночный GH/IGF-механизм M5 (0.5*C_GH).
    expect(gh.organSummary.liver.meanS).toBeGreaterThan(empty.organSummary.liver.meanS);
  });

  it('IGF-курс повышает GH/IGF-орган (C_GH из IGF-класса)', () => {
    const empty = runV7Simulation(v7Input());
    const igf = runV7Simulation(v7Input([course('igf1_lr3', 50, 'mcg', 'daily')]));
    expect(igf.organSummary.ghigf.meanS).toBeGreaterThan(empty.organSummary.ghigf.meanS);
  });

  it('Neurotox_chem читается нейротоксичностью: кленбутерол (без AR/ER) поднимает neuro-орган', () => {
    const empty = runV7Simulation(v7Input());
    const clen = runV7Simulation(v7Input([course('clenbuterol', 80, 'mcg', 'daily')]));
    expect(clen.organSummary.neuro_toxicity.meanS).toBeGreaterThan(empty.organSummary.neuro_toxicity.meanS);
  });

  it('Proteinz: дефицит белка повышает ОДА-риск, избыток — печёночный стеатоз', () => {
    const low = runV7Simulation(v7Input([], { nutrition: { ...v7Input().nutrition, proteinPerKg: 0.8 } }));
    const high = runV7Simulation(v7Input([], { nutrition: { ...v7Input().nutrition, proteinPerKg: 3.0 } }));
    expect(low.organSummary.musculoskeletal.meanS).toBeGreaterThan(high.organSummary.musculoskeletal.meanS);
    expect(high.organSummary.liver.meanS).toBeGreaterThan(low.organSummary.liver.meanS);
  });
});

describe('V7 receptor time-series: per-drug PD-аффинности вместо общей концентрации', () => {
  it('анаболик с ароматизацией активирует AR+ER, но не GHSR/STAT', () => {
    const r = runV7Simulation(v7Input([course('test_enan', 500, 'mg/wk', 1)]));
    const rec = r.organs.receptorTimeSeries;
    expect(rec).toBeTruthy();
    expect(Math.max(...rec.AR_eff)).toBeGreaterThan(0);
    expect(Math.max(...rec.ER_eff)).toBeGreaterThan(0);
    expect(Math.max(...rec.GHSR_eff)).toBe(0);
    expect(Math.max(...rec.STAT)).toBe(0);
  });

  it('оксандролон (aromatization=0) не активирует ER/GHSR/STAT', () => {
    const r = runV7Simulation(v7Input([course('oxan', 50, 'mg', 'daily')]));
    const rec = r.organs.receptorTimeSeries;
    expect(rec).toBeTruthy();
    expect(Math.max(...rec.AR_eff)).toBeGreaterThan(0);
    expect(Math.max(...rec.ER_eff)).toBe(0);
    expect(Math.max(...rec.GHSR_eff)).toBe(0);
    expect(Math.max(...rec.STAT)).toBe(0);
  });

  it('HGH (AR/ER=0) не активирует AR/ER, но даёт GH-ось (GHSR/STAT)', () => {
    const r = runV7Simulation(v7Input([course('hgh', 4, 'IU', 'daily')]));
    const rec = r.organs.receptorTimeSeries;
    expect(rec).toBeTruthy();
    expect(Math.max(...rec.AR_eff)).toBe(0);
    expect(Math.max(...rec.ER_eff)).toBe(0);
    expect(Math.max(...rec.GHSR_eff)).toBeGreaterThan(0);
    expect(Math.max(...rec.STAT)).toBeGreaterThan(0);
  });

  it('GHSR/STAT не появляются от не-GH вещества в том же курсе (tren + test)', () => {
    const r = runV7Simulation(v7Input([course('test_enan', 500, 'mg/wk', 1), course('tren_acet', 100, 'mg/wk', 1)]));
    const rec = r.organs.receptorTimeSeries;
    expect(Math.max(...rec.GHSR_eff)).toBe(0);
    expect(Math.max(...rec.STAT)).toBe(0);
  });
});

describe('V7: разбитые/дублирующиеся строки курса не задваивают дозу', () => {
  it('normalizeV7Course склеивает split/дубли и открытый конец', () => {
    const merged = normalizeV7Course([
      course('test_enan', 250, 'mg/wk', 1, 1, 8),
      course('test_enan', 250, 'mg/wk', 1, 9, 16),
      course('test_enan', 0, 'mg/wk', 1, 1, 16),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ substanceId: 'test_enan', startWeek: 1, endWeek: 16 });
    const open = normalizeV7Course([
      course('test_enan', 250, 'mg/wk', 1, 1, 6),
      { ...course('test_enan', 250, 'mg/wk', 1, 1, 12), endWeek: undefined as unknown as number },
    ]);
    expect(open[0].endWeek).toBeUndefined();
  });

  it('split 250+250 (1–8, 9–16) даёт тот же V7-результат, что одна строка 250 (1–16)', () => {
    const split = [course('test_enan', 250, 'mg/wk', 1, 1, 8), course('test_enan', 250, 'mg/wk', 1, 9, 16)];
    const single = [course('test_enan', 250, 'mg/wk', 1, 1, 16)];
    const a = runV7Simulation(v7Input(split));
    const b = runV7Simulation(v7Input(single));
    expect(a.matrix.drugContributions.test_enan).toEqual(b.matrix.drugContributions.test_enan);
    expect(JSON.stringify(a.weeklyOrganData)).toBe(JSON.stringify(b.weeklyOrganData));
    expect(JSON.stringify(a.pkTimeSeries)).toBe(JSON.stringify(b.pkTimeSeries));
  });

  it('split 250+250 не равен 500 мг/нед (нет двойного учёта)', () => {
    const split = [course('test_enan', 250, 'mg/wk', 1, 1, 8), course('test_enan', 250, 'mg/wk', 1, 9, 16)];
    const double = [course('test_enan', 500, 'mg/wk', 1, 1, 16)];
    const a = runV7Simulation(v7Input(split));
    const b = runV7Simulation(v7Input(double));
    expect(a.matrix.drugContributions.test_enan.endocrine[1]).toBeLessThan(
      b.matrix.drugContributions.test_enan.endocrine[1],
    );
  });

  it('computeV7Matrix тоже склеивает split-строки', () => {
    const split = computeV7Matrix(
      matrixInput([course('test_enan', 250, 'mg/wk', 1, 1, 8), course('test_enan', 250, 'mg/wk', 1, 9, 16)]),
    );
    const single = computeV7Matrix(matrixInput([course('test_enan', 250, 'mg/wk', 1, 1, 16)]));
    expect(split.drugContributions).toEqual(single.drugContributions);
  });
});
