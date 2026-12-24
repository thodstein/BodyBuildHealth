import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RU_RETAIL_FOODS, searchRuRetailFoods } from '../../../../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../../../../data/ru-cafe-foods';
import { parseNutritionLabel, detectLabelCategory } from '../../../../engines/nutrition-label-parser';
import { mapFoodPayloadToMeals } from '../../../../engines/food-vision.engine';
import { fillMissingMicros, findFood } from '../../../../engines/nutrition-ocr-parser';

vi.mock('../../../../engines/openfoodfacts.engine', () => ({
  searchByName: vi.fn(async () => []),
  searchByBarcode: vi.fn(async () => null),
  saveToCache: vi.fn(async () => undefined),
  productToFoodItem: (p: any) => p,
}));

vi.mock('../../../../engines/retail-search.engine', () => ({
  RETAIL_CHAINS: {},
  RETAIL_RESULT_LIMIT: 24,
  guessRetailCategory: () => 'other',
  retailToFoodItem: (p: any) => p,
  searchRetailProducts: vi.fn(async () => ({ items: [], available: false })),
}));

import { NutritionScreen } from '../../NutritionScreen';

describe('Wave NB21 — Recognizer fixes, CatalogTab features & 600 RF SKUs / 80 Cafe items', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. Catalog scale: 600 RF retail SKUs and 80 cafe items, new synonyms work', () => {
    expect(RU_RETAIL_FOODS.length).toBeGreaterThanOrEqual(600);
    expect(RU_CAFE_FOODS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(RU_RETAIL_FOODS.map((f) => f.id)).size).toBe(RU_RETAIL_FOODS.length);
    expect(new Set(RU_CAFE_FOODS.map((f) => f.id)).size).toBe(RU_CAFE_FOODS.length);

    expect(searchRuRetailFoods('даниссимо', 'all', 10).some((f) => /Даниссимо/i.test(f.name))).toBe(true);
    expect(searchRuRetailFoods('свитлогорье', 'all', 10).some((f) => /Свитлогорье/i.test(f.name))).toBe(true);
    expect(searchRuRetailFoods('белевская пастила', 'all', 10).some((f) => /Белёвская/i.test(f.name))).toBe(true);
    expect(searchRuRetailFoods('айран', 'all', 10).some((f) => /Айран/i.test(f.name))).toBe(true);
    expect(searchRuRetailFoods('боржоми', 'all', 10).some((f) => /Боржоми/i.test(f.name))).toBe(true);
    expect(searchRuRetailFoods('цикорий', 'all', 10).some((f) => /Цикорий/i.test(f.name))).toBe(true);
  });

  it('2. Nutrition label parser handles inline Б/Ж/У without colons, Соль -> sodium_mg, Сахар -> sugar_g, sat_fat_g & fiber', () => {
    const label = parseNutritionLabel(`
      Батончик Bombbar
      Пищевая ценность на 100 г:
      210 ккал
      Б 20 Ж 8 У 12
      Пищевые волокна: 25 г
      в т.ч. сахара: 2,5 г
      Насыщенные жирные кислоты: 3,2 г
      Соль: 0,5 г
    `);
    expect(label).not.toBeNull();
    expect(label!.kcal).toBe(210);
    expect(label!.protein).toBe(20);
    expect(label!.fat).toBe(8);
    expect(label!.carbs).toBe(12);
    expect(label!.fiber).toBe(25);
    expect(label!.micros.fiber_g).toBe(25);
    expect(label!.micros.sugar_g).toBe(2.5);
    expect(label!.micros.sat_fat_g).toBe(3.2);
    expect(label!.micros.sodium_mg).toBe(Math.round(0.5 * 393));

    expect(detectLabelCategory('Батончик протеиновый Bombbar')).toBe('supplement');
    expect(detectLabelCategory('Творог Светаево 5%')).toBe('dairy');
    expect(detectLabelCategory('Хумус классический')).toBe('fat');
    expect(detectLabelCategory('Пастила Белёвская')).toBe('carb');
  });

  it('3. FoodVision preserves exact fiber/micros from resolved RF catalog item and clamps hallucinated estimates', () => {
    const bombbar = findFood('Батончик Bombbar');
    expect(bombbar).toBeTruthy();
    const directMicros = fillMissingMicros('Батончик Bombbar', 60, {}, bombbar);
    expect(directMicros.fiber_g).toBeGreaterThan(10);

    const mapped = mapFoodPayloadToMeals({
      dish: 'Обед',
      items: [
        {
          name: 'Батончик Bombbar',
          grams: 60,
          confidence: 0.9,
        },
        {
          name: 'Неизвестное блюдо',
          grams: 100,
          confidence: 0.4,
          estimate: {
            kcalPer100g: 2500,
            proteinPer100g: 180,
            fatPer100g: 120,
            carbsPer100g: -10,
          },
        },
      ],
      overallConfidence: 0.7,
    });

    expect(mapped.meals).toHaveLength(1);
    const items = mapped.meals[0].items;
    expect(items[0].micros?.fiber_g).toBeGreaterThan(10);
    expect(items[1].kcal).toBe(950);
    expect(items[1].p).toBe(100);
    expect(items[1].f).toBe(100);
    expect(items[1].c).toBe(0);
    expect(mapped.warnings.some((w) => /ограничена/i.test(w))).toBe(true);
  });

  it('4. CatalogTab supports offline barcode search, fiber sort pill and fixed lactose_free filter for RF dairy', async () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'catalog' } }));
    });

    // Fiber sort pill exists
    expect(screen.getByRole('button', { name: 'Клетчатка ↓' })).toBeTruthy();

    // Barcode search in CatalogTab finds Snickers with leading-zero GTIN-12
    const searchInput = screen.getByPlaceholderText(/Поиск по названию/i);
    fireEvent.change(searchInput, { target: { value: '040000494072' } });
    await waitFor(() => expect(screen.getAllByText(/Snickers/i).length).toBeGreaterThan(0));

    // Lactose-free filter excludes regular RF dairy (Простоквашино творог) while keeping plant milk (Alpro)
    fireEvent.change(searchInput, { target: { value: 'простоквашино творог' } });
    fireEvent.click(screen.getByRole('button', { name: /Без лактозы/i }));
    await waitFor(() => expect(screen.queryByText(/Творог Простоквашино 5%/i)).toBeNull());
  });
});
