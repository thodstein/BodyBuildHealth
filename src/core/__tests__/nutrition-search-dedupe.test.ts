import { describe, expect, it } from 'vitest';
import { filterFoodsByName, filterFoodsByNameOrId } from '../nutrition-database';

const key = (f: { name?: string; kcal?: number; protein?: number; fat?: number; carbs?: number }) =>
  `${String(f.name || '')
    .trim()
    .toLowerCase()}|${f.kcal}|${f.protein}|${f.fat}|${f.carbs}`;

describe('P3: поиск продуктов не показывает точные дубли', () => {
  it('пустой запрос: одно имя + те же КБЖУ встречается один раз', () => {
    const rows = filterFoodsByName('');
    const keys = rows.map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('«руккола»: точный дубль (arugula/veg_arugula) схлопнут', () => {
    const rows = filterFoodsByName('руккола');
    const keys = rows.map(key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(rows.length).toBe(1);
  });

  it('поиск по id тоже дедуплицирует', () => {
    const rows = filterFoodsByNameOrId('руккола');
    const keys = rows.map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
