import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPortionMemory,
  extractServingUnit,
  getPortionSuggestions,
  gramsToUnits,
  portionFoodKey,
  rememberPortion,
  unitsToGrams,
} from '../portion-memory';

beforeEach(() => {
  clearPortionMemory();
});

describe('portion-memory', () => {
  it('помнит последнюю порцию и обычную порцию по приёму', () => {
    const food = { id: 'chicken', name: 'Куриная грудка', servingSize: '100 г' };
    expect(rememberPortion(food, 180, 'Обед')).toBe(true);
    expect(rememberPortion(food, 150, 'Завтрак')).toBe(true);
    const s = getPortionSuggestions(food, 'Обед');
    expect(s.last).toBe(150);
    expect(s.usualMeal).toBe(180);
    expect(s.serving).toBe(100);
  });
  it('ключ по штрихкоду стабильнее имени', () => {
    const a = { id: 'x', name: 'Творог', barcode: '4810268033827' };
    const b = { name: 'Творог Савушкин 5%', barcode: '4810 2680 33827' };
    expect(portionFoodKey(a)).toBe(portionFoodKey(b));
    rememberPortion(a, 200, 'Завтрак');
    expect(getPortionSuggestions(b, 'Завтрак').last).toBe(200);
  });
  it('разбирает единицу «1 шт (45 г)» и не делает единицу из «100 г»', () => {
    expect(extractServingUnit('1 шт (45 г)')).toEqual({ label: '1 шт', grams: 45 });
    expect(extractServingUnit('1 ст. л. = 15 г')?.grams).toBe(15);
    expect(extractServingUnit('100 г')).toBeNull();
    expect(extractServingUnit('250 мл')).toBeNull();
    expect(extractServingUnit('')).toBeNull();
  });
  it('перевод единиц только при известной массе единицы', () => {
    expect(gramsToUnits(90, 45)).toBe(2);
    expect(unitsToGrams(1.5, 45)).toBe(68);
    expect(gramsToUnits(90)).toBeNull();
    expect(unitsToGrams(2)).toBeNull();
  });
});
