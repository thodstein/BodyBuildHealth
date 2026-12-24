import { describe, expect, it } from 'vitest';
import { searchLocalFoods } from '../food-search.engine';
import { parseNutritionLabel } from '../nutrition-label-parser';
import { offMicrosToDiary } from '../openfoodfacts.engine';

const SAMPLE_FOODS = [
  { id: 'f1', name: 'Куриная грудка варёная', category: 'meat', kcal: 113, protein: 23.6, fat: 1.9, carbs: 0.4 },
  { id: 'f2', name: 'Творог 5%', category: 'dairy', kcal: 121, protein: 17.2, fat: 5.0, carbs: 1.8 },
  { id: 'f3', name: 'Гречка отварная', category: 'grains', kcal: 110, protein: 4.2, fat: 1.1, carbs: 21.3 },
];

describe('Wave NB2 search, label scaling & OFF micros', () => {
  it('matches multi-word queries via per-token stems/synonyms ("курица грудка")', () => {
    const res = searchLocalFoods(SAMPLE_FOODS, 'курица грудка');
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].item.id).toBe('f1');
  });

  it('matches adjacent letter transposition typos via Damerau ("тварго 5%")', () => {
    const res = searchLocalFoods(SAMPLE_FOODS, 'тварго 5%');
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].item.id).toBe('f2');
  });

  it('recovers EN→RU keyboard layout mistype ("ndjhju" → Творог)', () => {
    const res = searchLocalFoods(SAMPLE_FOODS, 'ndjhju');
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].item.id).toBe('f2');
  });

  it('scales fiber and micros to per-100g when label basis is serving', () => {
    const parsed = parseNutritionLabel(
      [
        'Батончик злаковый',
        'На порцию (30 г):',
        'Энергетическая ценность 120 ккал',
        'Белки 6 г',
        'Жиры 3 г',
        'Углеводы 15 г',
        'Пищевые волокна 3 г',
        'Натрий 150 мг',
      ].join('\n'),
    );
    expect(parsed).not.toBeNull();
    if (!parsed) throw new Error('parseNutritionLabel returned null');
    expect(parsed.basis).toBe('serving');
    expect(parsed.kcal).toBe(400);
    expect(parsed.protein).toBe(20);
    expect(parsed.fiber).toBe(10);
    expect(parsed.micros?.sodium_mg).toBe(500);
  });

  it('preserves saturated_fat_g and sugar_g in offMicrosToDiary', () => {
    const mapped = offMicrosToDiary({
      saturatedFat: 2.5,
      sugars: 12,
      sodium: 180,
    });
    expect(mapped?.saturated_fat_g).toBe(2.5);
    expect(mapped?.sugar_g).toBe(12);
    expect(mapped?.sodium_mg).toBe(180);
  });
});
