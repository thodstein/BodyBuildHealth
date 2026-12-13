import { describe, expect, it, vi } from 'vitest';
import { resolveFormBioKey } from '../form-bio';

const fallback = () => 'X';

const CASES: ReadonlyArray<readonly [string, string, string, string]> = [
  ['iron', 'Iron Bisglycinate', 'Железо бисглицинат', 'fe_bisglycinate'],
  ['zinc', 'Zinc Bisglycinate', 'Цинк бисглицинат', 'zn_bisglycinate'],
  ['zinc', 'Zinc Citrate', 'Цинк цитрат', 'zn_citrate'],
  ['chromium', 'Chromium', 'Хрома пиколинат 200 мкг', 'cr_picolinate'],
  ['vitamin_b12', 'Methylcobalamin', 'Метилкобаламин', 'b12_methyl'],
  ['folate', 'Folate', 'Метилфолат (5-MTHF) 800 мкг', 'folate_mthf'],
  ['calcium', 'Calcium', 'Цитрат кальция 500 мг', 'ca_citrate'],
  ['magnesium', 'Magnesium Glycinate', 'Магний глицинат', 'mg_glycinate'],
  ['vitamin_d3', 'Vitamin D3', 'Витамин D3 2000 МЕ', 'd3_regular'],
  ['vitamin_d3', 'Liposomal D3', 'Липосомальный D3', 'd3_liposomal'],
  ['nac', 'NAC', 'NAC 600 мг', 'nac_std'],
];

describe('resolveFormBioKey — семейство берётся из substanceId', () => {
  it.each(CASES)('%s: %s / %s → %s', (substanceId, formName, formRu, expected) => {
    expect(resolveFormBioKey(substanceId, formName, formRu, undefined, fallback)).toBe(expected);
  });

  it('B12 не уезжает в omega3_ee', () => {
    expect(resolveFormBioKey('vitamin_b12', 'Methylcobalamin', 'Метилкобаламин', undefined, fallback)).not.toBe(
      'omega3_ee',
    );
  });

  it('фолат не уезжает в b12_methyl', () => {
    expect(resolveFormBioKey('folate', 'Folate', 'Метилфолат (5-MTHF) 800 мкг', undefined, fallback)).not.toBe(
      'b12_methyl',
    );
  });
});

describe('resolveFormBioKey — неизвестное семейство', () => {
  it('делегирует в fallback и передаёт форму как есть', () => {
    const spy = vi.fn(() => 'X');
    expect(resolveFormBioKey('astragalus', 'Astragalus Root', 'Астрагал', undefined, spy)).toBe('X');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('Astragalus Root', 'Астрагал', undefined);
  });

  it('для известного семейства fallback не вызывается', () => {
    const spy = vi.fn(() => 'X');
    expect(resolveFormBioKey('zinc', 'Zinc Citrate', 'Цинк цитрат', undefined, spy)).toBe('zn_citrate');
    expect(spy).not.toHaveBeenCalled();
  });
});
