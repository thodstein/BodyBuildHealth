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
      ingredientsAnalysisTags: ['en:vegan', 'en:vegetarian', 'en:palm-oil-free'],
      ecoscoreGrade: 'b',
      additivesTags: ['en:e330'],
      additivesN: 1,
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
    expect(passport.querySelector('[data-off="vegan"]')?.getAttribute('data-value')).toBe('true');
    expect(passport.querySelector('[data-off="vegetarian"]')?.getAttribute('data-value')).toBe('true');
    expect(passport.querySelector('[data-off="palm-oil"]')?.getAttribute('data-value')).toBe('free');
    expect(passport.querySelector('[data-off="ecoscore"]')?.getAttribute('data-grade')).toBe('b');
    expect(passport.querySelector('[data-off="additives"]')?.textContent).toContain('Добавки: 1');
  });

  it('без полей паспорта блок скрыт (не выдумываем)', async () => {
    lookupMock.lookupBarcode.mockResolvedValue(hitWithoutPassport);
    const { container } = renderDiaryAdd();
    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: barcode } });
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')?.textContent).toContain('Простой продукт'));
    expect(container.querySelector('.nd-barcode-result [data-testid="off-passport"]')).toBeNull();
  });

  it('аллергены из профиля → персональные бейджи «Аллерген:» и «Не подходит»', async () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { nutrition: { foodAllergies: ['milk'], dietTypes: ['vegetarian'] } } }),
    );
    lookupMock.lookupBarcode.mockResolvedValue(hitWithPassport);
    const { container } = renderDiaryAdd();
    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: barcode } });
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')?.textContent).toContain('Хлопья овсяные'));
    const passport = container.querySelector('.nd-barcode-result [data-testid="off-passport"]') as HTMLElement;
    const allergen = passport.querySelector('[data-off="allergen-match"]') as HTMLElement;
    expect(allergen).toBeTruthy();
    expect(allergen.textContent).toContain('Аллерген: молоко');
    const match = passport.querySelector('[data-off="off-match"]') as HTMLElement;
    expect(match).toBeTruthy();
    expect(match.getAttribute('data-status')).toBe('no-match');
  });

  it('«Сверить аллергены сохранённых OFF» пишет результат в he_off_allergen_sync_v1', async () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { nutrition: { foodAllergies: ['milk'] } } }));
    localStorage.setItem(
      'he_off_cache',
      JSON.stringify({
        '4600001': { barcode: '4600001', name: 'Молоко', allergens: ['milk'], traces: [] },
        '4600002': { barcode: '4600002', name: 'Соя', allergens: ['soy'], traces: [] },
      }),
    );
    lookupMock.lookupBarcode.mockResolvedValue(hitWithPassport);
    const { container } = renderDiaryAdd();
    fireEvent.change(screen.getByLabelText('Поиск продуктов'), { target: { value: barcode } });
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')?.textContent).toContain('Хлопья овсяные'));

    const syncBtn = container.querySelector('.nd-off-allergen-sync') as HTMLElement;
    expect(syncBtn).toBeTruthy();
    fireEvent.click(syncBtn);

    const saved = JSON.parse(localStorage.getItem('he_off_allergen_sync_v1') || '{}');
    expect(saved.items['4600001']).toEqual({ status: 'match', matched: ['milk'] });
    expect(saved.items['4600002']).toEqual({ status: 'clear', matched: [] });
    const note = container.querySelector('.nd-off-allergen-sync-note') as HTMLElement;
    expect(note.textContent).toContain('Сверено сохранённых OFF: 2');
    expect(note.textContent).toContain('Совпадений: 1');
  });
});
