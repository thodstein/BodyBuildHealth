/**
 * addfood-off-passport.test.tsx — штрихкод-карточка листа «Добавить» показывает
 * «паспорт продукта» Open Food Facts (Nutri-Score / NOVA / nutrient_levels / аллергены),
 * если OFF отдал эти поля; без них блок не рисуется.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../useNutritionDiary', () => ({
  useFrequentFoods: () => [],
  useRecentFoods: () => [],
}));

vi.mock('../../diary/hooks/useDiaryToast', () => ({
  useDiaryToast: () => ({
    toast: null,
    showToast: () => {},
    safeSet: (key: string, data: unknown) => {
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch {
        /* quota */
      }
    },
  }),
}));

vi.mock('../../../../../engines/openfoodfacts.engine', () => ({
  searchByName: vi.fn(async () => []),
  searchByBarcode: vi.fn(async () => null),
  saveToCache: vi.fn(async () => undefined),
  productToFoodItem: (p: any) => p,
}));

vi.mock('../../../../../engines/retail-search.engine', () => ({
  RETAIL_CHAINS: {},
  RETAIL_RESULT_LIMIT: 24,
  retailToFoodItem: (p: any) => p,
  searchRetailProducts: vi.fn(async () => ({ items: [], available: false })),
}));

const lookupMock = vi.hoisted(() => ({ lookupBarcode: vi.fn() }));
vi.mock('../../../../../engines/barcode-lookup.engine', () => ({
  lookupBarcode: lookupMock.lookupBarcode,
  normalizeScannedBarcode: (raw: string) => (raw || '').replace(/\D/g, '').trim(),
  rememberScannedProduct: () => {},
  customFoodToOFFProduct: (entry: any) => entry,
  retailToOFFProduct: (retail: any, barcode: string) => ({ ...retail, barcode }),
  isNutritionComplete: () => true,
}));

import { NutritionDiary } from '../../NutritionDiary';

const renderDiaryAdd = () => {
  const utils = render(<NutritionDiary foodEntries={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Добавить' }));
  return utils;
};

const barcode = '4600680251387';
const hitWithPassport = {
  barcode,
  hit: {
    product: {
      id: barcode,
      barcode,
      name: 'Хлопья овсяные',
      kcal: 366,
      protein: 12.3,
      fat: 6.2,
      carbs: 61.8,
      nutriscoreGrade: 'c',
      novaGroup: 4,
      nutrientLevels: { fat: 'medium', saturatedFat: 'low', sugars: 'high', salt: 'low' },
      allergens: ['milk', 'gluten'],
      labels: ['vegan'],
    },
    source: 'off',
    incomplete: false,
  },
  steps: [],
};

const hitWithoutPassport = {
  barcode,
  hit: {
    product: { id: barcode, barcode, name: 'Простой продукт', kcal: 100, protein: 1, fat: 1, carbs: 10 },
    source: 'off',
    incomplete: false,
  },
  steps: [],
};

beforeEach(() => {
  localStorage.clear();
  lookupMock.lookupBarcode.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('Лист добавления: паспорт продукта OFF в штрихкод-карточке', () => {
  it('Nutri-Score, NOVA, уровни и аллергены показываются из данных OFF', async () => {
    lookupMock.lookupBarcode.mockResolvedValue(hitWithPassport);
    const { container } = renderDiaryAdd();
    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: barcode } });
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')?.textContent).toContain('Хлопья овсяные'));
    const passport = container.querySelector('.nd-barcode-result [data-testid="off-passport"]') as HTMLElement;
    expect(passport).toBeTruthy();
    expect(passport.getAttribute('data-off-passport')).toBe('true');
    expect(passport.querySelector('[data-off="nutriscore"]')?.getAttribute('data-grade')).toBe('c');
    expect(passport.querySelector('[data-off="nutriscore"]')?.textContent).toContain('Nutri-Score C');
    expect(passport.querySelector('[data-off="nova"]')?.getAttribute('data-nova')).toBe('4');
    expect(passport.querySelector('[data-off="nova"]')?.textContent).toContain('UPF');
    expect(passport.querySelector('[data-off="level-sugars"]')?.getAttribute('data-level')).toBe('high');
    expect(passport.querySelector('[data-off="allergens"]')?.textContent).toContain('milk, gluten');
    expect(passport.querySelector('[data-off="labels"]')?.textContent).toContain('vegan');
  });

  it('без полей паспорта блок скрыт (не выдумываем)', async () => {
    lookupMock.lookupBarcode.mockResolvedValue(hitWithoutPassport);
    const { container } = renderDiaryAdd();
    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: barcode } });
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')?.textContent).toContain('Простой продукт'));
    expect(container.querySelector('.nd-barcode-result [data-testid="off-passport"]')).toBeNull();
  });
});
