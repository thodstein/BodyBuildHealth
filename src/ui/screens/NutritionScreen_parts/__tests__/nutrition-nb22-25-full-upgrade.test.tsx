import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import {
  RU_RETAIL_FOODS,
  RU_RETAIL_STORES,
  searchRuRetailFoods,
  type RuRetailStoreId,
} from '../../../../data/ru-retail-foods';
import { RU_CAFE_CHAINS, RU_CAFE_FOODS, searchRuCafeFoods, type RuCafeChainId } from '../../../../data/ru-cafe-foods';
import { parseRfReceipt } from '../../../../engines/receipt-parser.engine';
import { parseNutritionLabel } from '../../../../engines/nutrition-label-parser';
import { lookupBarcode } from '../../../../engines/barcode-lookup.engine';

const searchByBarcodeMock = vi.fn(async (..._args: unknown[]) => null);
const searchRetailByBarcodeMock = vi.fn(async (..._args: unknown[]) => null);
const searchSharedBarcodeMock = vi.fn(async (..._args: unknown[]) => null);

vi.mock('../../../../engines/openfoodfacts.engine', () => ({
  searchByName: vi.fn(async () => []),
  searchByBarcode: (...args: unknown[]) => searchByBarcodeMock(...args),
  saveToCache: vi.fn(async () => undefined),
  productToFoodItem: (p: any) => p,
}));

vi.mock('../../../../engines/food-barcode-catalog.engine', () => ({
  searchSharedBarcode: (...args: unknown[]) => searchSharedBarcodeMock(...args),
  saveSharedBarcode: vi.fn(async () => true),
  searchSharedCatalogByName: vi.fn(async () => []),
}));

vi.mock('../../../../engines/retail-search.engine', () => ({
  RETAIL_CHAINS: {},
  RETAIL_RESULT_LIMIT: 24,
  guessRetailCategory: () => 'other',
  retailToFoodItem: (p: any) => p,
  searchRetailProducts: vi.fn(async () => ({ items: [], available: false })),
  searchRetailProductByBarcode: (...args: unknown[]) => searchRetailByBarcodeMock(...args),
}));

import { NutritionDiary } from '../NutritionDiary';
import { NutritionScreen } from '../../NutritionScreen';

function isValidEan13(bc: string): boolean {
  if (!/^\d{13}$/.test(bc)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(bc[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10 === Number(bc[12]);
}

describe('Waves NB22–NB25 — Recognizer, 800 RF SKUs / 20 chains, 130 Cafe dishes & Pro UX', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('NB22: offline RF barcode hits instantly before network calls; receipt parser & label <0.5 work', async () => {
    const res = await lookupBarcode('4607065580353'); // Доширак (verified OFF)
    expect(res.hit?.source).toBe('retail');
    expect(res.hit?.product.brand).toBe('Доширак');
    expect(searchByBarcodeMock).not.toHaveBeenCalled();
    expect(searchSharedBarcodeMock).not.toHaveBeenCalled();
    expect(searchRetailByBarcodeMock).not.toHaveBeenCalled();

    const receipt = parseRfReceipt(`
      ООО ВкусВилл
      ИНН 7734443270
      Творог ВкусВилл 5% 200 г 159.00 ₽
      Молоко Домик в деревне 3.2% 0.95 л 99.00 ₽
      ИТОГО: 258.00
      ФПД 1234567890
    `);
    expect(receipt.storeHint).toBe('vkusvill');
    expect(receipt.items.length).toBe(2);
    expect(receipt.items[0].grams).toBe(200);
    expect(receipt.items[0].matched).toBeTruthy();
    expect(receipt.items[1].grams).toBe(950);

    const lbl = parseNutritionLabel(`
      Йогурт натуральный
      На 100 г: 60 ккал
      Белки: 8 г
      Жиры: < 0,5 г
      Углеводы: 4 г
      Соль: следы
    `);
    expect(lbl).not.toBeNull();
    expect(lbl!.protein).toBe(8);
    expect(lbl!.fat).toBe(0);
    expect(lbl!.carbs).toBe(4);
  });

  it('NB23 & NB24: 800 RF retail SKUs / 20 chains, 90+ veg_fruit, 65+ GS1-valid EAN-13, 130 cafe items / 12 chains', () => {
    expect(RU_RETAIL_FOODS.length).toBeGreaterThanOrEqual(800);
    const stores = Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[];
    expect(stores).toHaveLength(20);
    for (const s of ['dixy', 'okey', 'globus', 'spar', 'ermolino', 'coolclever'] as RuRetailStoreId[]) {
      expect(stores).toContain(s);
    }
    for (const s of stores) {
      expect(RU_RETAIL_FOODS.filter((it) => it.stores.includes(s)).length, `Store ${s}`).toBeGreaterThanOrEqual(15);
    }

    const vegFruitCount = RU_RETAIL_FOODS.filter((it) => it.category === 'veg_fruit').length;
    expect(vegFruitCount).toBeGreaterThanOrEqual(90);

    const foodDbIds = new Set(FOOD_DB.map((f) => f.id));
    const seenIds = new Set<string>();
    const validBarcodes = new Set<string>();
    for (const it of RU_RETAIL_FOODS) {
      expect(seenIds.has(it.id)).toBe(false);
      expect(foodDbIds.has(it.id)).toBe(false);
      seenIds.add(it.id);
      if (it.barcode && isValidEan13(it.barcode)) validBarcodes.add(it.barcode);
    }
    expect(validBarcodes.size).toBeGreaterThanOrEqual(65);

    expect(searchRuRetailFoods('level kitchen', 'all', 10).length).toBeGreaterThan(0);
    expect(searchRuRetailFoods('grow food', 'all', 10).length).toBeGreaterThan(0);
    expect(searchRuRetailFoods('белая дача', 'all', 10).length).toBeGreaterThan(0);
    expect(searchRuRetailFoods('', 'ozon', 60, 'all', false, true).every((it) => Boolean(it.barcode))).toBe(true);

    const chains = Object.keys(RU_CAFE_CHAINS) as RuCafeChainId[];
    expect(chains).toHaveLength(12);
    expect(RU_CAFE_FOODS.length).toBeGreaterThanOrEqual(130);
    expect(searchRuCafeFoods('хинкали', 'caucasus', 10).length).toBeGreaterThan(0);
    expect(searchRuCafeFoods('фо бо', 'sushiwok', 10).length).toBeGreaterThan(0);
    expect(searchRuCafeFoods('сабвей', 'subway', 10).length).toBeGreaterThan(0);
    expect(searchRuCafeFoods('буше', 'bakery', 10).length).toBeGreaterThan(0);
  });

  it('NB25: AddFoodPanel 20-store browser supports pinning, barcode-only filter & row cart button', async () => {
    render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));

    const browserGroup = screen.getByRole('radiogroup', { name: 'Выбор магазина или маркетплейса' });
    expect(within(browserGroup).getAllByRole('radio')).toHaveLength(20);

    fireEvent.click(within(browserGroup).getByRole('radio', { name: 'Дикси' }));
    await waitFor(() => expect(document.querySelectorAll('.nd-retail-browse .nd-ru-retail-row').length).toBeGreaterThan(0));

    // Pin store
    const pinBtn = screen.getByRole('button', { name: /Закрепить/ });
    fireEvent.click(pinBtn);
    expect(pinBtn.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('he_fav_rf_stores_v1')).toContain('dixy');

    // Barcode-only filter toggle works
    const bcBtn = screen.getByRole('button', { name: /Со штрихкодом/ });
    fireEvent.click(bcBtn);
    expect(bcBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('NB25: CatalogTab compare panel & RestaurantTab cutting filter work', async () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'catalog' } }));
    });
    const compareBtns = screen.getAllByRole('button', { name: /^Сравнить / });
    expect(compareBtns.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(compareBtns[0]);
    fireEvent.click(compareBtns[1]);
    expect(screen.getByText(/⚖ Сравнение \(2\/2\)/)).toBeTruthy();

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'restaurant' } }));
    });
    const cutBtn = screen.getByRole('button', { name: /На сушку/ });
    fireEvent.click(cutBtn);
    expect(cutBtn.getAttribute('aria-pressed')).toBe('true');
  });
});
