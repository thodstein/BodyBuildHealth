/**
 * support-hub-aas-taxonomy.test.ts — P1-11: протеин/лейцин/экдистерон не ААС,
 * а зона тайминга всё равно принимает рецептурные (hCG/AI), чтобы они не уехали
 * в общий пикер БАДов.
 */
import { describe, it, expect } from 'vitest';
import { isAASHonest, isTimingZoneSubstance } from '../../support-hub-aas.engine';

describe('isAASHonest: anabolic/steroidal сами по себе — не ААС', () => {
  it('протеин и лейцин с категорией anabolic — не ААС', () => {
    expect(isAASHonest(['protein', 'amino_acid', 'anabolic'], 'Сывороточный протеин', 'Whey').isAAS).toBe(false);
    expect(isAASHonest(['amino_acid', 'anabolic', 'mTOR'], 'Лейцин', 'Leucine').isAAS).toBe(false);
  });

  it('экдистерон (adaptogen + anabolic) — не ААС', () => {
    expect(isAASHonest(['adaptogen', 'anabolic'], 'Экдистерон', 'Ecdysterone').isAAS).toBe(false);
  });

  it('эксеместан (pharma + steroidal) — не ААС', () => {
    expect(isAASHonest(['pharma', 'aromatase_inhibitor', 'steroidal'], 'Эксеместан', 'Exemestane').isAAS).toBe(false);
  });

  it('местеролон (aas_derivative + androgen) — ААС', () => {
    expect(isAASHonest(['pharma', 'aas_derivative', 'androgen'], 'Местеролон', 'Mesterolone').isAAS).toBe(true);
  });

  it('тестостерон по имени — ААС', () => {
    expect(isAASHonest(['pharma', 'hormonal'], 'Тестостерон', 'Testosterone').isAAS).toBe(true);
  });
});

describe('isTimingZoneSubstance: ААС + Rx, но не БАД', () => {
  it('протеин/лейцин остаются в общем пикере', () => {
    expect(isTimingZoneSubstance(['protein', 'anabolic'], 'Сывороточный протеин', 'Whey').isAAS).toBe(false);
    expect(isTimingZoneSubstance(['amino_acid', 'anabolic'], 'Лейцин', 'Leucine').isAAS).toBe(false);
  });

  it('эксеместан и hCG — в зоне тайминга (рецептурные)', () => {
    expect(
      isTimingZoneSubstance(['pharma', 'aromatase_inhibitor', 'steroidal'], 'Эксеместан', 'Exemestane').isAAS,
    ).toBe(true);
    expect(isTimingZoneSubstance(['pharma', 'hormonal'], 'ХГЧ', 'hCG').isAAS).toBe(true);
  });

  it('магний — не в зоне тайминга', () => {
    expect(isTimingZoneSubstance(['mineral'], 'Магний', 'Magnesium').isAAS).toBe(false);
  });
});
