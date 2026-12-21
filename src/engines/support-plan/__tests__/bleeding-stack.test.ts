import { describe, expect, it } from 'vitest';
import { bleedingStackHits, isBleedingOmega3Dose, OMEGA3_BLEEDING_DOSE_MG } from '../bleeding-stack';
import { buildMapperCtx } from '../mapper-ctx';
import { resolvePlan } from '../../tz-mapper-engine';
import type { CalculatorState } from '../types';
import { DEFAULT_STATE } from '../../../ui/screens/Calculator/Calc.types';

function stateAtWeight(weight: number) {
  return {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, weight },
  } as CalculatorState;
}

function courseWarnings(weight: number, addSubs: string[]) {
  const rec = resolvePlan(buildMapperCtx(stateAtWeight(weight), 'medium', { addSubs, removeSubs: [] }));
  const warnings = rec.protocolWarnings || [];
  const general = warnings.filter((w) => w.includes('Фибринолитическая/антиагрегантная нагрузка'));
  const specific = warnings.filter((w) => w.includes('ЭПК/омега-3 + фибринолитики'));
  return { rec, general, specific };
}

describe('bleedingStackHits: единый детектор + омега-3 >3 г/сут', () => {
  it('порог строгий: 3000 мг и ниже — не bleeding-фактор, 3001+ — да', () => {
    expect(OMEGA3_BLEEDING_DOSE_MG).toBe(3000);
    expect(isBleedingOmega3Dose(3000)).toBe(false);
    expect(isBleedingOmega3Dose(2500)).toBe(false);
    expect(isBleedingOmega3Dose(3001)).toBe(true);
    expect(bleedingStackHits(['aspirin', 'omega3'], 4000)).toEqual(['aspirin', 'omega3']);
    expect(bleedingStackHits(['aspirin', 'omega3'], 3000)).toEqual(['aspirin']);
  });

  it('канонизирует регистр/алиасы и не добавляет омега-3 без неё в плане', () => {
    expect(bleedingStackHits(['ASPIRIN', 'OMEGA3'], 4000)).toEqual(['aspirin', 'omega3']);
    expect(bleedingStackHits(['aspirin'], 4000)).toEqual(['aspirin']);
    expect(bleedingStackHits(['omega3'], 4000)).toEqual(['omega3']);
    expect(bleedingStackHits([], 4000)).toEqual([]);
  });
});

describe('resolvePlan: омега-3 >3 г/сут входит в bleeding-стек без дубля', () => {
  it('омега-3 4 г (80 кг) + аспирин → общее предупреждение с omega3, специфического дубля нет', () => {
    const { rec, general, specific } = courseWarnings(80, ['omega3', 'aspirin']);
    const ids = rec.subs.map((s) => s.substanceId.toLowerCase());
    expect(ids).toContain('omega3');
    expect(ids).toContain('aspirin');
    expect(general).toHaveLength(1);
    expect(general[0]).toContain('omega3');
    expect(specific).toHaveLength(0);
  });

  it('омега-3 3 г (60 кг) + аспирин → омега-3 не попадает в bleeding-стек', () => {
    const { general, specific } = courseWarnings(60, ['omega3', 'aspirin']);
    expect(general.every((w) => !w.includes('omega3'))).toBe(true);
    expect(specific).toHaveLength(0);
  });

  it('омега-3 4 г + серрапептаза → ровно одно общее предупреждение, специфическое не дублируется', () => {
    const { general, specific } = courseWarnings(80, ['omega3', 'serrapeptase']);
    expect(general).toHaveLength(1);
    expect(general[0]).toContain('omega3');
    expect(general[0]).toContain('serrapeptase');
    expect(specific).toHaveLength(0);
  });

  it('омега-3 3 г + серрапептаза → омега-3 не попадает в bleeding-стек (порог строгий)', () => {
    const { general } = courseWarnings(60, ['omega3', 'serrapeptase']);
    expect(general.every((w) => !w.includes('omega3'))).toBe(true);
  });
});
