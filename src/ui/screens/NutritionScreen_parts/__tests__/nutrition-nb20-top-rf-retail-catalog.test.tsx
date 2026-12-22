import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import {
  RU_RETAIL_FOODS,
  RU_RETAIL_STORES,
  findRuRetailByBarcode,
  searchRuRetailFoods,
  type RuRetailStoreId,
} from '../../../../data/ru-retail-foods';
import { RU_CAFE_CHAINS, RU_CAFE_FOODS, searchRuCafeFoods, type RuCafeChainId } from '../../../../data/ru-cafe-foods';
import { findFood } from '../../../../engines/nutrition-ocr-parser';
import { retailToOFFProduct } from '../../../../engines/barcode-lookup.engine';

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

describe('Wave NB20 — Top-tier RF Supermarkets, Marketplaces & Cafe Database', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. Retail & cafe catalog integrity: 500+ SKUs, 14 stores >= 15 each, 65+ cafe items / 8 chains, 40+ valid EAN-13 + GTIN-12 lookup', () => {
    expect(RU_RETAIL_FOODS.length).toBeGreaterThanOrEqual(500);

    const stores = Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[];
    expect(stores.length).toBeGreaterThanOrEqual(14);
    for (const s of ['chizhik', 'metro', 'kb', 'fixprice'] as RuRetailStoreId[]) {
      expect(stores).toContain(s);
    }
    for (const s of stores) {
      const count = RU_RETAIL_FOODS.filter((it) => it.stores.includes(s)).length;
      expect(count, `Store ${s} should have >= 15 SKUs`).toBeGreaterThanOrEqual(15);
    }

    const foodDbIds = new Set(FOOD_DB.map((f) => f.id));
    const seenIds = new Set<string>();
    const validBarcodes = new Set<string>();
    for (const it of RU_RETAIL_FOODS) {
      expect(seenIds.has(it.id), `Duplicate id ${it.id}`).toBe(false);
      expect(foodDbIds.has(it.id), `Collides with FOOD_DB: ${it.id}`).toBe(false);
      seenIds.add(it.id);
      expect(it.kcal).toBeGreaterThanOrEqual(0);
      expect(it.kcal).toBeLessThanOrEqual(950);
      expect(it.protein).toBeGreaterThanOrEqual(0);
      expect(it.fat).toBeGreaterThanOrEqual(0);
      expect(it.carbs).toBeGreaterThanOrEqual(0);
      if (it.barcode && isValidEan13(it.barcode)) validBarcodes.add(it.barcode);
    }
    expect(validBarcodes.size).toBeGreaterThanOrEqual(40);

    // Leading-zero GTIN-12 <-> EAN-13 lookup (Snickers: 0040000494072)
    expect(findRuRetailByBarcode('0040000494072')?.brand).toBe('Snickers');
    expect(findRuRetailByBarcode('040000494072')?.brand).toBe('Snickers');
    expect(findRuRetailByBarcode('4607065580353')?.brand).toBe('Доширак');
    expect(findRuRetailByBarcode('4605496016632')?.brand).toBe('Роллтон');

    // Barcode source labels include the 4 new networks
    expect(
      retailToOFFProduct({ source: 'chizhik', name: 'Творог', kcal: 121, protein: 16, fat: 5, carbs: 3 }, '4600000000001')
        .brand,
    ).toBe('Чижик');
    expect(
      retailToOFFProduct({ source: 'metro', name: 'Творог', kcal: 121, protein: 16, fat: 5, carbs: 3 }, '4600000000002')
        .brand,
    ).toBe('METRO');
    expect(
      retailToOFFProduct({ source: 'kb', name: 'Снек', kcal: 280, protein: 56, fat: 4, carbs: 3 }, '4600000000003')
        .brand,
    ).toBe('Красное&Белое');
    expect(
      retailToOFFProduct({ source: 'fixprice', name: 'Батончик', kcal: 310, protein: 33, fat: 9, carbs: 7 }, '4600000000004')
        .brand,
    ).toBe('Fix Price');

    // Cafe catalog: 8+ chains, 65+ items
    const chains = Object.keys(RU_CAFE_CHAINS) as RuCafeChainId[];
    expect(chains.length).toBeGreaterThanOrEqual(8);
    expect(chains).toContain('burgerking');
    expect(chains).toContain('street');
    expect(RU_CAFE_FOODS.length).toBeGreaterThanOrEqual(65);
    const cafeIds = new Set<string>();
    for (const f of RU_CAFE_FOODS) {
      expect(cafeIds.has(f.id)).toBe(false);
      expect(foodDbIds.has(f.id)).toBe(false);
      cafeIds.add(f.id);
      expect(f.servingSize).toMatch(/\d+\s*(?:г|мл)/);
    }
  });

  it('2. Search synonyms & highProteinOnly filter find new RF networks, brands and cafe hits', () => {
    const expectRetail = (q: string, re: RegExp) => {
      const hits = searchRuRetailFoods(q, 'all', 20);
      expect(hits.length, `No retail hits for "${q}"`).toBeGreaterThan(0);
      expect(hits.some((h) => re.test(`${h.name} ${h.brand}`)), `Query "${q}" didn't match ${re}`).toBe(true);
    };

    expectRetail('чижик творог', /Светаево|Чижик/i);
    expectRetail('вернер курица', /Вернер/i);
    expectRetail('метро лосось', /METRO/i);
    expectRetail('кб джерки', /К&Б|джерки/i);
    expectRetail('фикс прайс батончик', /Fix Price|Bombbar/i);
    expectRetail('доширак', /Доширак/i);
    expectRetail('роллтон', /Роллтон/i);
    expectRetail('бульмени', /Бульмени/i);
    expectRetail('скир', /Скир|Skyr/i);
    expectRetail('хумус', /Хумус/i);
    expectRetail('фитнесшок', /Fitness Shock/i);
    expectRetail('креметте', /Cremette/i);
    expectRetail('альметте', /Almette/i);
    expectRetail('ольтерманни', /Oltermanni/i);

    const hpChizhik = searchRuRetailFoods('', 'chizhik', 60, 'all', true);
    expect(hpChizhik.length).toBeGreaterThan(0);
    expect(hpChizhik.every((it) => it.protein >= 15)).toBe(true);

    expect(searchRuCafeFoods('воппер', 'burgerking', 10).some((f) => /Воппер/i.test(f.name))).toBe(true);
    expect(searchRuCafeFoods('шаверма', 'street', 10).some((f) => /Шаурма/i.test(f.name))).toBe(true);
  });

  it('3. OCR findFood() resolves new Wave NB20 RF brands and street/cafe items', () => {
    expect(findFood('Творог Светаево 5%')?.name).toMatch(/Светаево/i);
    expect(findFood('Филе грудки METRO Chef')?.name).toMatch(/METRO/i);
    expect(findFood('Печенье Fitness Shock')?.name).toMatch(/Fitness Shock/i);
    expect(findFood('Лапша Доширак')?.name).toMatch(/Доширак/i);
    expect(findFood('Воппер Бургер Кинг')?.name).toMatch(/Воппер/i);
    expect(findFood('Шаурма классическая с курицей')?.name).toMatch(/Шаурма/i);
  });

  it('4. AddFoodPanel exposes 14-store browser, category pills (Овощи/Соусы/Напитки) and 💪 ВБ (≥15г) filter', async () => {
    render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));

    const browserGroup = screen.getByRole('radiogroup', { name: 'Выбор магазина или маркетплейса' });
    expect(within(browserGroup).getAllByRole('radio').length).toBeGreaterThanOrEqual(14);

    fireEvent.click(within(browserGroup).getByRole('radio', { name: 'Чижик' }));
    await waitFor(() => expect(document.querySelectorAll('.nd-retail-browse .nd-ru-retail-row').length).toBeGreaterThan(0));

    // Toggle high-protein pill
    const hpBtn = screen.getByRole('button', { name: /💪 ВБ \(≥15г\)/ });
    fireEvent.click(hpBtn);
    expect(hpBtn.getAttribute('aria-pressed')).toBe('true');
    const hpRows = document.querySelectorAll('.nd-retail-browse .nd-ru-retail-row');
    expect(hpRows.length).toBeGreaterThan(0);
    for (const row of Array.from(hpRows)) {
      expect(row.textContent).toContain('💪 ВБ');
    }

    // New category pills present
    expect(screen.getByRole('button', { name: 'Овощи' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Соусы/Напитки' })).toBeTruthy();
  });

  it('5. NutritionScreen CartTab displays expanded 14 RF store presets including Чижик, METRO, К&Б, Fix Price', () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'cart' } }));
    });
    fireEvent.click(screen.getByRole('button', { name: '＋ Магазин' }));
    expect(screen.getByRole('button', { name: /Чижик/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /METRO/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /К&Б/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Fix Price/ })).toBeTruthy();
  });
});
