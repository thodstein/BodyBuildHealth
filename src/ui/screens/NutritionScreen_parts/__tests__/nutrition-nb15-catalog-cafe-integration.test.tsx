import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import { localIsoDate } from '../../../../core/local-date';
import { readDiaryV2 } from '../diary-storage-v2';
import { RU_RETAIL_FOODS, RU_RETAIL_STORES, type RuRetailStoreId } from '../../../../data/ru-retail-foods';
import { RU_CAFE_CHAINS, RU_CAFE_FOODS, type RuCafeChainId } from '../../../../data/ru-cafe-foods';

// Изолируем сетевые вызовы, проверяем полную офлайн-работу каталогов РФ, кафе и дневника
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
import { NutritionScreen } from '../../NutritionScreen';

describe('Wave NB15 — 10 RF Retail Networks, Cafe Chains & Catalog/Restaurant Integration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. Catalog integrity: >= 250 RF retail SKUs across 10 stores and >= 30 cafe/QSR SKUs across 6 chains', () => {
    expect(RU_RETAIL_FOODS.length).toBeGreaterThanOrEqual(250);
    const stores = Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[];
    expect(stores.length).toBeGreaterThanOrEqual(10);
    expect(stores).toContain('auchan');
    expect(stores).toContain('lavka');
    for (const s of stores) {
      const count = RU_RETAIL_FOODS.filter((it) => it.stores.includes(s)).length;
      expect(count).toBeGreaterThanOrEqual(10);
    }

    expect(RU_CAFE_FOODS.length).toBeGreaterThanOrEqual(30);
    const chains = Object.keys(RU_CAFE_CHAINS) as RuCafeChainId[];
    expect(chains.length).toBeGreaterThanOrEqual(6);
    const foodDbIds = new Set(FOOD_DB.map((f) => f.id));
    for (const c of chains) {
      expect(RU_CAFE_FOODS.filter((f) => f.chain === c).length).toBeGreaterThanOrEqual(5);
    }
    for (const f of RU_CAFE_FOODS) {
      expect(foodDbIds.has(f.id)).toBe(false);
      expect(f.kcal).toBeGreaterThan(0);
      expect(f.servingSize).toMatch(/\d+\s*(?:г|мл)/);
    }
  });

  it('2. Diary AddFoodPanel offline search finds Lavka, Auchan, Myprotein, Dodo, Big Hit & Raf', async () => {
    render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));

    const searchInput = screen.getByLabelText('Поиск продуктов');

    const expectHits = async (q: string, re: RegExp) => {
      fireEvent.change(searchInput, { target: { value: q } });
      await waitFor(() => {
        const text =
          (document.querySelector('.nd-retail-section')?.textContent || '') +
          ' ' +
          Array.from(document.querySelectorAll('.nd-result'))
            .map((el) => el.textContent || '')
            .join(' ');
        expect(text).toMatch(re);
      });
    };

    await expectHits('из лавки', /Из Лавки/);
    await expectHits('красная птица', /Красная птица/);
    await expectHits('myprotein', /Myprotein/i);
    await expectHits('додстер', /Додстер/);
    await expectHits('биг хит', /Биг Хит/);
    await expectHits('раф', /Раф/);
  });

  it('3. NutritionScreen CatalogTab filters by Lavka/Auchan, searches Bombbar, and saves to chosen meal (Ужин)', async () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'catalog' } }));
    });

    // Фильтр «Лавка» показывает товары «Из Лавки»
    fireEvent.click(screen.getByRole('button', { name: /🟡 Лавка/ }));
    expect(screen.getAllByText(/Из Лавки/).length).toBeGreaterThan(0);

    // Фильтр «Ашан» показывает товары «Красная птица» / «Каждый день»
    fireEvent.click(screen.getByRole('button', { name: /🐦 Ашан/ }));
    expect(screen.getAllByText(/Красная птица/).length).toBeGreaterThan(0);

    // Возвращаем «Все сети» и ищем Bombbar через умный поиск
    fireEvent.click(screen.getByRole('button', { name: 'Все сети' }));
    const searchInput = screen.getByPlaceholderText(/Поиск по названию/i);
    fireEvent.change(searchInput, { target: { value: 'бомббар' } });
    await waitFor(() => expect(screen.getAllByText(/Bombbar/i).length).toBeGreaterThan(0));

    // Выбираем целевой приём «Ужин» и добавляем первый найденный товар
    const mealGroup = screen.getByRole('radiogroup', { name: 'Приём пищи для добавления из каталога' });
    fireEvent.click(within(mealGroup).getByRole('radio', { name: 'Ужин' }));
    const addButtons = screen.getAllByRole('button', { name: /＋ В дневник/ });
    fireEvent.click(addButtons[0]);

    const today = localIsoDate();
    const diary = readDiaryV2();
    expect((diary[today]?.meals?.Ужин || []).length).toBeGreaterThanOrEqual(1);
  });

  it('4. NutritionScreen RestaurantTab filters RF QSR chains (Додо Пицца) and adds dish to selected meal (Ужин)', () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'restaurant' } }));
    });

    const chainGroup = screen.getByRole('radiogroup', { name: 'Фильтр по сетям кафе и ресторанов РФ' });
    fireEvent.click(within(chainGroup).getByRole('button', { name: /Додо Пицца/i }));
    expect(screen.getByText(/Додстер классический/)).toBeTruthy();

    const mealGroup = screen.getByRole('radiogroup', { name: 'Приём пищи для блюд ресторанов' });
    fireEvent.click(within(mealGroup).getByRole('radio', { name: 'Ужин' }));

    const addButtons = screen.getAllByRole('button', { name: /＋ В дневник/ });
    fireEvent.click(addButtons[0]);

    const today = localIsoDate();
    const diary = readDiaryV2();
    const dinner = diary[today]?.meals?.Ужин || [];
    expect(dinner.length).toBeGreaterThanOrEqual(1);
    expect(dinner.some((it: any) => /Додо|Додстер/i.test(it.name))).toBe(true);
  });
});
