import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import { localIsoDate } from '../../../../core/local-date';
import { readDiaryV2 } from '../diary-storage-v2';
import {
  RU_RETAIL_FOODS,
  RU_RETAIL_STORES,
  findRuRetailByBarcode,
  searchRuRetailFoods,
  type RuRetailStoreId,
} from '../../../../data/ru-retail-foods';

// Имитируем полностью офлайн-режим: сеть и онлайн-ритейл недоступны
vi.mock('../../../../engines/openfoodfacts.engine', () => ({
  searchByName: vi.fn(async () => []),
  searchByBarcode: vi.fn(async () => null),
  saveToCache: vi.fn(async () => undefined),
  productToFoodItem: (p: any) => p,
}));

vi.mock('../../../../engines/retail-search.engine', () => ({
  RETAIL_CHAINS: {},
  RETAIL_RESULT_LIMIT: 24,
  retailToFoodItem: (p: any) => p,
  searchRetailProducts: vi.fn(async () => ({ items: [], available: false })),
}));

import { NutritionDiary } from '../NutritionDiary';

function renderDiaryAdd() {
  const utils = render(
    <NutritionDiary
      foodEntries={[]}
      targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));
  return utils;
}

describe('Wave NB14 — RF Supermarkets & Marketplaces Catalog & Diary Search', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it('1. Catalog integrity: >= 160 SKUs, all 8 stores >= 10 items each, unique IDs, valid per-100g macros, separate from FOOD_DB', () => {
    expect(RU_RETAIL_FOODS.length).toBeGreaterThanOrEqual(160);

    const ids = new Set<string>();
    const foodDbIds = new Set(FOOD_DB.map((f) => f.id));
    for (const item of RU_RETAIL_FOODS) {
      expect(item.id).toBeTruthy();
      expect(ids.has(item.id)).toBe(false);
      expect(foodDbIds.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.brand).toBeTruthy();
      expect(item.stores.length).toBeGreaterThan(0);
      expect(item.kcal).toBeGreaterThanOrEqual(0);
      expect(item.kcal).toBeLessThanOrEqual(950);
      expect(item.protein).toBeGreaterThanOrEqual(0);
      expect(item.fat).toBeGreaterThanOrEqual(0);
      expect(item.carbs).toBeGreaterThanOrEqual(0);
    }

    const stores = Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[];
    expect(stores.length).toBeGreaterThanOrEqual(8);
    for (const s of stores) {
      const count = RU_RETAIL_FOODS.filter((it) => it.stores.includes(s)).length;
      expect(count).toBeGreaterThanOrEqual(10);
    }

    expect(findRuRetailByBarcode('4670020165019')?.brand).toBe('Bombbar');
  });

  it('2. Multi-field brand/store search & Latin<->Cyrillic synonyms find popular RF & marketplace SKUs', () => {
    const check = (q: string, re: RegExp) => {
      const hits = searchRuRetailFoods(q, 'all', 20);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.some((h) => re.test(`${h.name} ${h.brand}`))).toBe(true);
    };

    check('савушкин творог', /Савушкин/i);
    check('бомббар', /Bombbar/i);
    check('bombbar батончик', /Bombbar/i);
    check('озон протеин', /Протеин|Whey/i);
    check('wb протеин', /Протеин|Whey/i);
    check('вкусвилл сырники', /Сырники.*ВкусВилл|ВкусВилл/i);
    check('самокат', /Самокат/i);
    check('эпика', /Epica/i);
    check('теос', /Teos/i);
    check('экспонента', /Exponenta/i);
    check('петелинка', /Петелинка/i);
    check('индилайт', /Индилайт/i);
    check('мираторг', /Мираторг/i);
    check('вязанка', /Вязанка/i);
    check('корнер', /Körner/i);
  });

  it('3. AddFoodPanel offline search renders Bombbar SKUs under RF retail & marketplace filter pills work', async () => {
    renderDiaryAdd();

    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: 'бомббар' } });
    await waitFor(() => expect(document.querySelectorAll('.nd-ru-retail-row').length).toBeGreaterThan(0));
    expect(screen.queryByText(/Ничего не найдено/)).toBeNull();
    expect(document.querySelector('.nd-retail-section')?.textContent).toContain('Bombbar');

    // Фильтр маркетплейса Wildberries оставляет товары Bombbar с WB
    const filterGroup = screen.getByRole('radiogroup', { name: 'Фильтр по сетям и маркетплейсам РФ' });
    fireEvent.click(within(filterGroup).getByRole('radio', { name: 'Wildberries' }));
    await waitFor(() => expect(document.querySelectorAll('.nd-ru-retail-row').length).toBeGreaterThan(0));

    // Фильтр ВкусВилл отображает либо позиции Bombbar с ВкусВилл, либо сообщение о фильтре ВкусВилл
    fireEvent.click(within(filterGroup).getByRole('radio', { name: 'ВкусВилл' }));
    expect(document.querySelector('.nd-retail-section')?.textContent).toMatch(/ВкусВилл/);

    // Кнопка быстрого скана этикетки прямо из выдачи открывает панель этикетки
    fireEvent.click(screen.getByRole('button', { name: 'Снять КБЖУ с этикетки' }));
    await waitFor(() => expect(screen.getByText(/КБЖУ с упаковки/i)).toBeTruthy());
  });

  it('4. AddFoodPanel start screen lets user browse VkusVill in 1 tap and direct-add to diary offline', async () => {
    renderDiaryAdd();

    const browserGroup = screen.getByRole('radiogroup', { name: 'Выбор магазина или маркетплейса' });
    fireEvent.click(within(browserGroup).getByRole('radio', { name: 'ВкусВилл' }));

    const rows = document.querySelectorAll('.nd-retail-browse .nd-ru-retail-row');
    expect(rows.length).toBeGreaterThan(0);

    // Мгновенное добавление первого товара ВкусВилл в дневник
    const firstRow = rows[0] as HTMLElement;
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Сразу в дневник' }));

    const today = localIsoDate();
    const diary = readDiaryV2();
    const totalSaved = Object.values(diary[today]?.meals || {}).flat().length;
    expect(totalSaved).toBeGreaterThanOrEqual(1);
  });

  it('5. searchSharedCatalogByName queries Supabase catalog by name/brand and falls back safely when unconfigured', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const unconfMod = await import('../../../../engines/food-barcode-catalog.engine');
    expect(await unconfMod.searchSharedCatalogByName('бомббар')).toEqual([]);

    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          barcode: '4601234567890',
          name: 'Творожок из Самоката',
          brand: 'Самокат',
          kcal: 112,
          protein: 9.5,
          fat: 4.5,
          carbs: 8.2,
          fiber: 0,
          serving_size: '130 г',
          category: 'dairy',
        },
      ],
    } as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const confMod = await import('../../../../engines/food-barcode-catalog.engine');
    const res = await confMod.searchSharedCatalogByName('Самокат');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).toContain('food_barcode_catalog');
    expect(calledUrl).toContain('ilike.');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      barcode: '4601234567890',
      name: 'Творожок из Самоката',
      brand: 'Самокат',
      kcal: 112,
    });
  });
});
