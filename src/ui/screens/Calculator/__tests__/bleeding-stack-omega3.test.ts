import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  bleedingStackHits,
  isBleedingOmega3Dose,
  OMEGA3_BLEEDING_DOSE_MG,
} from '../../../../engines/support-plan/bleeding-stack';

describe('Calc.mapper использует единый bleeding-детектор', () => {
  it('омега-3 >3 г/сут + аспирин — стек из двух факторов', () => {
    const hits = bleedingStackHits(['aspirin', 'omega3'], 4000);
    expect(hits).toContain('aspirin');
    expect(hits).toContain('omega3');
    expect(hits).toHaveLength(2);
  });

  it(`порог ${OMEGA3_BLEEDING_DOSE_MG} мг: ровно 3 г и ниже омегу не добавляют`, () => {
    expect(isBleedingOmega3Dose(3000)).toBe(false);
    expect(bleedingStackHits(['aspirin', 'omega3'], 3000)).toEqual(['aspirin']);
    expect(bleedingStackHits(['omega3'], 4000)).toEqual(['omega3']);
  });

  it('в Calc.mapper нет локальной копии списка FIB — только импорт движка', () => {
    const src = readFileSync(join(process.cwd(), 'src/ui/screens/Calculator/Calc.mapper.tsx'), 'utf8');
    expect(src).toContain("from '../../../engines/support-plan/bleeding-stack'");
    expect(src).not.toContain('const FIB =');
    expect(src).toContain('bleedingStackHits(');
  });
});
