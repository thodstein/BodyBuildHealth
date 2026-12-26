/**
 * ped-unmodeled.test.ts — честность PED-риска: неизвестный id не должен
 * выглядеть как «риска нет» — он попадает в unmodeled, а riskStatus
 * показывает ok / partial / no_data.
 */
import { describe, it, expect } from 'vitest';
import { assessPedRisk } from '../ped-risk-matrix';
import type { PEDDose } from '../../data/ped-potency-table';

const unknownPed = (id = 'mystery_drug', mgPerWeek = 300): PEDDose => ({
  id,
  pClass: 'other',
  mgPerWeek,
  form: 'inject',
});

describe('ped-risk-matrix: unmodeled ids honesty', () => {
  it('unknown id -> perSubstance empty, unmodeled contains it, riskStatus no_data', () => {
    const r = assessPedRisk([unknownPed()], 'medium');
    expect(r.perSubstance).toEqual([]);
    expect(r.unmodeled).toContain('mystery_drug');
    expect(r.riskStatus).toBe('no_data');
    expect(r.neuroRisk).toBe('none');
    expect(r.jointsRisk).toBe('none');
    expect(r.hematoRisk).toBe('none');
  });

  it('mixed known + unknown -> partial, unmodeled only unknown, known risk preserved', () => {
    const r = assessPedRisk(
      [{ id: 'test_enan', pClass: 'aas_test', mgPerWeek: 750, form: 'inject' }, unknownPed()],
      'medium',
    );
    expect(r.riskStatus).toBe('partial');
    expect(r.unmodeled).toEqual(['mystery_drug']);
    expect(r.perSubstance.map((s) => s.substanceId)).toEqual(['test_enan']);
    expect(r.neuroRisk).toBe('moderate');
    expect(r.neuroBoosterTier).toBe(2);
  });

  it('known only -> riskStatus ok, unmodeled empty', () => {
    const r = assessPedRisk([{ id: 'test_enan', pClass: 'aas_test', mgPerWeek: 250, form: 'inject' }], 'medium');
    expect(r.riskStatus).toBe('ok');
    expect(r.unmodeled).toEqual([]);
  });

  it('empty stack -> riskStatus ok, unmodeled empty', () => {
    const r = assessPedRisk([], 'medium');
    expect(r.riskStatus).toBe('ok');
    expect(r.unmodeled).toEqual([]);
  });

  it('duplicate unknown ids are unique in unmodeled', () => {
    const r = assessPedRisk([unknownPed('mystery_drug'), unknownPed('mystery_drug')], 'medium');
    expect(r.unmodeled).toEqual(['mystery_drug']);
    expect(r.riskStatus).toBe('no_data');
  });

  it('unknown id matched by pClass fallback is modeled (not unmodeled)', () => {
    const r = assessPedRisk([{ id: 'mystery_sarm', pClass: 'sarm', mgPerWeek: 10, form: 'oral' }], 'medium');
    expect(r.perSubstance.length).toBe(1);
    expect(r.unmodeled).toEqual([]);
    expect(r.riskStatus).toBe('ok');
  });
});
