/**
 * planner-grocery-merge.test.ts — D-09: объединение одинаковых ингредиентов
 * из разных приёмов/рецептов (нормализация имён, единицы, recipe_scale),
 * несовместимые единицы отдельными строками, секции/лейблы и сводка.
 */
import { describe, it, expect } from 'vitest';
import {
  AISLE_LABELS_RU,
  groupGroceryBySection,
  mergeGroceryIngredients,
  summarizeMergedGrocery,
  type GroceryIngredientInput,
} from '../planner-grocery-smart';

describe('mergeGroceryIngredients: объединение ингредиентов', () => {
  it('нормализует имена и суммирует граммы/килограммы из разных приёмов и рецептов', () => {
    const entries: GroceryIngredientInput[] = [
      { name: 'Куриная грудка', amount: 200, unit: 'г', meal: 'Обед' },
      { name: 'куриная грудка ', amount: 300, unit: 'г', recipe: 'Боул с курицей' },
      { name: 'Куриная  грудка', amount: 0.5, unit: 'кг', meal: 'Ужин' },
    ];
    const lines = mergeGroceryIngredients(entries);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      name: 'Куриная грудка',
      normalizedName: 'куриная грудка',
      qty: 1,
      unit: 'кг',
      grams: 1000,
    });
    expect(lines[0].sources).toEqual(['Обед', 'Боул с курицей', 'Ужин']);
  });

  it('сумма меньше килограмма остаётся в граммах; объём складывается в л/мл', () => {
    const lines = mergeGroceryIngredients([
      { name: 'Рис', amount: 150, unit: 'г', meal: 'Обед' },
      { name: 'рис ', amount: 100, unit: 'г', recipe: 'Плов' },
      { name: 'Молоко', amount: 500, unit: 'мл', meal: 'Завтрак' },
      { name: 'молоко', amount: 1, unit: 'л', meal: 'Ужин' },
    ]);
    const rice = lines.find((l) => l.normalizedName === 'рис')!;
    expect(rice).toMatchObject({ qty: 250, unit: 'г', grams: 250 });
    const milk = lines.find((l) => l.normalizedName === 'молоко')!;
    expect(milk).toMatchObject({ qty: 1.5, unit: 'л', grams: 1500 });
  });

  it('несовместимые единицы остаются отдельными строками', () => {
    const lines = mergeGroceryIngredients([
      { name: 'Яйца', amount: 3, unit: 'шт', meal: 'Завтрак' },
      { name: 'яйца', amount: 120, unit: 'г', meal: 'Обед' },
      { name: 'Яйца ', amount: 2, unit: 'уп', recipe: 'Запас' },
      { name: 'Яйца', amount: 2, unit: 'шт', meal: 'Ужин' },
    ]);
    expect(lines).toHaveLength(3);
    const pcs = lines.find((l) => l.unit === 'шт')!;
    expect(pcs.qty).toBe(5);
    expect(lines.find((l) => l.unit === 'г')?.qty).toBe(120);
    expect(lines.find((l) => l.unit === 'уп')?.qty).toBe(2);
    // ключи объединения различаются семейством единиц
    expect(new Set(lines.map((l) => l.key)).size).toBe(3);
  });

  it('масштаб из recipe_scale (и алиаса scale) умножает количество', () => {
    const lines = mergeGroceryIngredients([
      { name: 'Куриная грудка', amount: 200, unit: 'г', recipe_scale: 1.5, meal: 'Обед' },
      { name: 'куриная грудка', amount: 100, unit: 'г', scale: 2, meal: 'Ужин' },
      { name: 'Овсянка', amount: 80, unit: 'г', recipe_scale: 0.25, meal: 'Завтрак' },
    ]);
    const chicken = lines.find((l) => l.normalizedName === 'куриная грудка')!;
    // 200×1.5 + 100×2 = 300 + 200 = 500 г
    expect(chicken).toMatchObject({ qty: 500, unit: 'г', grams: 500 });
    const oats = lines.find((l) => l.normalizedName === 'овсянка')!;
    expect(oats.qty).toBe(20);
  });

  it('невалидные записи пропускаются (пустое имя, нулевое/NaN количество)', () => {
    const lines = mergeGroceryIngredients([
      { name: '   ', amount: 100, unit: 'г' },
      { name: 'Сыр', amount: 0, unit: 'г' },
      { name: 'Сыр', amount: Number.NaN, unit: 'г' },
      { name: 'Сыр', amount: 150, unit: 'г', meal: 'Перекус' },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ name: 'Сыр', qty: 150, unit: 'г', sources: ['Перекус'] });
  });
});

describe('секции/лейблы и сводка объединённой корзины', () => {
  const entries: GroceryIngredientInput[] = [
    { id: 'chicken_breast', name: 'Куриная грудка', amount: 600, unit: 'г', meal: 'Обед' },
    { name: 'Рис', amount: 1000, unit: 'г', meal: 'Обед' },
    { name: 'Брокколи', amount: 400, unit: 'г', meal: 'Ужин' },
    { name: 'Молоко', amount: 1, unit: 'л', meal: 'Завтрак' },
    { name: 'Секретный порошок', amount: 50, unit: 'г', meal: 'Перекус' },
  ];

  it('группирует по существующим отделам в порядке AISLE_ORDER, лейблы из AISLE_LABELS_RU', () => {
    const lines = mergeGroceryIngredients(entries);
    const sections = groupGroceryBySection(lines);
    expect(sections.map((s) => s.key)).toEqual(['meat_fish', 'dairy_eggs', 'grains_bakery', 'veg_greens', 'other']);
    for (const section of sections) {
      expect(section.label).toBe(AISLE_LABELS_RU[section.key]);
      expect(section.items.length).toBeGreaterThan(0);
      expect(section.items.every((i) => i.aisle === section.label)).toBe(true);
    }
    const names = Object.fromEntries(sections.map((s) => [s.key, s.items.map((i) => i.name)]));
    expect(names.meat_fish).toEqual(['Куриная грудка']);
    expect(names.veg_greens).toEqual(['Брокколи']);
    expect(names.other).toEqual(['Секретный порошок']);
  });

  it('summarizeMergedGrocery: checkedNames помечает «уже есть», считает стоимость и счётчики', () => {
    const summary = summarizeMergedGrocery(entries, [' куриная  грудка ']);
    expect(summary.lines).toHaveLength(5);
    expect(summary.inPantryCount).toBe(1);
    expect(summary.toBuyCount).toBe(4);
    expect(summary.totalCostRub).toBeGreaterThan(0);
    expect(summary.sections).toHaveLength(5);
    const chicken = summary.lines.find((l) => l.normalizedName === 'куриная грудка')!;
    expect(chicken.checked).toBe(true);
    expect(chicken.estPriceRub).toBeUndefined(); // купленное не оценивается
    const rice = summary.lines.find((l) => l.normalizedName === 'рис')!;
    expect(rice.checked).toBe(false);
    expect(rice.estPriceRub).toBeGreaterThan(0);
  });

  it('пустой ввод → пустая сводка (пустое состояние без ошибок)', () => {
    const summary = summarizeMergedGrocery([]);
    expect(summary.lines).toEqual([]);
    expect(summary.sections).toEqual([]);
    expect(summary.totalCostRub).toBe(0);
    expect(summary.toBuyCount).toBe(0);
    expect(summary.inPantryCount).toBe(0);
  });
});
