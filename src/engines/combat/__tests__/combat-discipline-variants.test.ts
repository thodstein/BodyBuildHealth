/**
 * combat-discipline-variants.test.ts — реестр C-P1-5: валидатор без ошибок,
 * уникальные id и корректные parent-дисциплины.
 */
import { describe, expect, it } from 'vitest';
import {
  COMBAT_STYLE_VARIANTS,
  getCombatStyleVariant,
  styleVariantsForDiscipline,
  validateCombatStyleVariants,
  variantConditioningBias,
  variantRationale,
  variantTestIds,
} from '../combat-discipline-variants';

const EXPECTED_PARENTS: Record<string, string> = {
  kickboxing_full: 'kickboxing',
  kickboxing_light: 'kickboxing',
  kickboxing_point: 'kickboxing',
  muay_thai: 'kickboxing',
  wrestling_freestyle: 'wrestling',
  wrestling_greco: 'wrestling',
  bjj_gi: 'wrestling',
  bjj_nogi: 'wrestling',
};

describe('combat-discipline-variants · реестр и валидатор', () => {
  it('validateCombatStyleVariants возвращает пустой список ошибок', () => {
    expect(validateCombatStyleVariants()).toEqual([]);
  });

  it('все id уникальны, parent валиден и вариант доступен через get/styleVariantsForDiscipline', () => {
    const ids = COMBAT_STYLE_VARIANTS.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(ids)).toEqual(new Set(Object.keys(EXPECTED_PARENTS)));
    for (const v of COMBAT_STYLE_VARIANTS) {
      expect(v.parent, v.id).toBe(EXPECTED_PARENTS[v.id]);
      expect(getCombatStyleVariant(v.id)?.parent, v.id).toBe(v.parent);
      expect(
        styleVariantsForDiscipline(v.parent).some((x) => x.id === v.id),
        v.id,
      ).toBe(true);
      expect(v.label.trim(), v.id).not.toBe('');
      expect(v.rationale.trim(), v.id).not.toBe('');
      expect(v.testIds.length, v.id).toBeGreaterThan(0);
      expect(variantRationale(v.id), v.id).toContain(v.evidence);
    }
  });

  it('варианты только для kickboxing/wrestling; прочие дисциплины — пусто', () => {
    expect(styleVariantsForDiscipline('kickboxing')).toHaveLength(4);
    expect(styleVariantsForDiscipline('wrestling')).toHaveLength(4);
    for (const d of ['boxing', 'mma', 'general']) {
      expect(styleVariantsForDiscipline(d), d).toEqual([]);
    }
    expect(getCombatStyleVariant('nope')).toBeNull();
    expect(getCombatStyleVariant(null)).toBeNull();
  });

  it('аксессуары варианта согласованы с реестром', () => {
    expect(variantTestIds('kickboxing_full')).toContain('field_tkd_kick');
    expect(variantTestIds('nope')).toEqual([]);
    expect(variantConditioningBias('wrestling_freestyle')).toBe('lactic');
    expect(variantConditioningBias('nope')).toBeNull();
  });
});
