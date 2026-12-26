/**
 * v7-unmodeled-drugs.test.ts — честность V7 по веществам без порогов:
 *  - сустанон и суспензия тестостерона — та же молекула тестостерона (DRUG_DB:
 *    «профиль механизмов = тестостерон»), получают профиль test_prop и вклад;
 *  - любое вещество PHARMA_DB без записи DRUG_THRESHOLDS_V7 не исчезает молча,
 *    а попадает в MatrixResult.unmodeledDrugs (канонический id, уникально);
 *  - runV7Simulation пробрасывает unmodeledDrugs в результат.
 */
import { describe, expect, it } from 'vitest';
import { computeV7Matrix, getDrugThreshold, DRUG_THRESHOLDS_V7, type MatrixInput } from '../risk-engine-v7-matrix';
import { runV7Simulation, type V7RiskInput } from '../risk-engine-v7';
import { PHARMA_DB } from '../../core/pharma-database';
import type { CourseEntry } from '../../core/types';

const course = (
  substanceId: string,
  doseValue = 300,
  doseUnit = 'mg/wk',
  frequency: number | string = 2,
): CourseEntry => ({
  id: substanceId,
  substanceId,
  doseValue,
  doseUnit,
  frequency,
  startWeek: 1,
  endWeek: 12,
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

const v7Input = (c: CourseEntry[]): V7RiskInput => ({
  labs: [],
  course: c,
  genetics: {},
  nutrition: { proteinPerKg: 2, fiberG: 30, omega3G: 1, sodiumG: 3, potassiumG: 3 },
  training: { workoutsPerWeek: 4, avgWorkoutMinutes: 60, hasHIIT: false, volumeTonnes: 8, lissMinutesPerWeek: 60 },
  mode: 'bulk',
  stazhWeeks: 0,
  continuousWeeks: 0,
});

describe('V7: тестостероновые формы (сустанон, суспензия) моделируются как тестостерон', () => {
  it.each(['sustanon', 'test_susp'])('%s: профиль = test_prop, не unmodeled', (id) => {
    expect(getDrugThreshold(id)).toEqual(DRUG_THRESHOLDS_V7.test_prop);
    const m = computeV7Matrix(matrixInput([course(id, 300, 'mg/wk', 2)]));
    const ref = computeV7Matrix(matrixInput([course('test_prop', 300, 'mg/wk', 2)]));
    expect(m.unmodeledDrugs).toEqual([]);
    expect(m.drugContributions[id]).toEqual(ref.drugContributions.test_prop);
    expect(m.drugContributions[id].hematologic[1]).toBeGreaterThan(0);
  });
});

describe('V7: unmodeledDrugs — честный флаг вместо тихого нуля', () => {
  const missingIds = Object.keys(PHARMA_DB).filter((id) => !getDrugThreshold(id));

  it('ни одно вещество PHARMA_DB без порога не теряется молча', () => {
    expect(missingIds.length).toBeGreaterThan(0);
    expect(missingIds).toEqual([
      'trest_acet',
      'trest_enan',
      'dhb',
      'dhb_acetate',
      'dhb_propionate',
      'dhb_cyp',
      'methenolone_acetate',
      'semaglutide',
      'tirzepatide',
      'hgh',
      'clenbuterol',
      't3',
      't4',
    ]);
    for (const id of missingIds) {
      const m = computeV7Matrix(matrixInput([course(id)]));
      expect(m.unmodeledDrugs, id).toEqual([id]);
      expect(m.drugContributions[id], id).toBeUndefined();
    }
  });

  it('неизвестный id и алиасы: канонический id, уникально, без вклада', () => {
    const unknown = computeV7Matrix(matrixInput([course('unknown_drug_xyz'), course('unknown_drug_xyz')]));
    expect(unknown.unmodeledDrugs).toEqual(['unknown_drug_xyz']);
    expect(unknown.drugContributions).toEqual({});

    const aliases = computeV7Matrix(matrixInput([course('dihydroboldenone'), course('Trest-Acet')]));
    expect(aliases.unmodeledDrugs).toEqual(['dhb', 'trest_acet']);
  });

  it('смешанный курс: известное считается, неизвестное только помечается', () => {
    const onlyKnown = computeV7Matrix(matrixInput([course('test_prop', 300, 'mg/wk', 2)]));
    const mixed = computeV7Matrix(
      matrixInput([course('test_prop', 300, 'mg/wk', 2), course('trest_acet', 150, 'mg/wk', 2)]),
    );
    expect(mixed.unmodeledDrugs).toEqual(['trest_acet']);
    expect(mixed.drugContributions.test_prop).toEqual(onlyKnown.drugContributions.test_prop);
    expect(mixed.systems).toEqual(onlyKnown.systems);
  });

  it('runV7Simulation пробрасывает unmodeledDrugs (и пусто для смоделированного сустанона)', () => {
    const unknown = runV7Simulation(v7Input([course('trest_acet', 150, 'mg/wk', 2)]));
    expect(unknown.unmodeledDrugs).toEqual(['trest_acet']);
    expect(unknown.matrix.unmodeledDrugs).toEqual(['trest_acet']);

    const known = runV7Simulation(v7Input([course('sustanon', 300, 'mg/wk', 2)]));
    expect(known.unmodeledDrugs).toEqual([]);
    expect(known.matrix.unmodeledDrugs).toEqual([]);
  });
});
