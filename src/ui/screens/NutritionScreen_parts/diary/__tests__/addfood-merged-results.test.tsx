/**
 * addfood-merged-results.test.tsx — F2: единая федеративная выдача AddFoodPanel.
 *
 * Обычный поиск (все сети, без витрины магазина) рендерит один рейтинг
 * mergeFoodResults: дубли по штрихкоду или name+brand схлопываются,
 * побеждает более доверенный источник, а в строке видны trust и все
 * источники (без повторов). Старые секции при этом не дублируются.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const engineMocks = vi.hoisted(() => ({
  searchOffByName: vi.fn(async (_q: string, _limit?: number): Promise<any[]> => []),
  searchFoodCatalogRemote: vi.fn(async (_q: string, _limit?: number): Promise<any> => ({
    ok: false,
    items: [],
    sources: [],
  })),
}));

vi.mock('../../../../../engines/openfoodfacts.engine', () => ({
  searchByName: engineMocks.searchOffByName,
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

vi.mock('../../../../../engines/barcode-lookup.engine', () => ({
  lookupBarcode: vi.fn(async () => null),
  normalizeScannedBarcode: (raw: string) => (raw || '').replace(/\D/g, '').trim(),
  rememberScannedProduct: () => {},
  customFoodToOFFProduct: (entry: any) => entry,
  retailToOFFProduct: (retail: any, barcode: string) => ({ ...retail, barcode }),
  isNutritionComplete: () => false,
}));

vi.mock('../../../../../engines/food-catalog-remote', () => ({
  searchFoodCatalogRemote: engineMocks.searchFoodCatalogRemote,
  isFoodCatalogRemoteConfigured: () => false,
  importFoodCardRemote: vi.fn(async () => ({ ok: false, error: 'not_configured' })),
  contributeFoodClaim: vi.fn(async () => ({ ok: false })),
}));

vi.mock('../../../../../engines/food-barcode-catalog.engine', () => ({
  searchSharedCatalogByName: vi.fn(async () => []),
}));

import { AddFoodPanel } from '../AddFoodPanel';

function makeProps(overrides: Record<string, any> = {}) {
  return {
    foodSearch: '',
    onFoodSearchChange: vi.fn(),
    debouncedSearch: '',
    usdaFoods: [],
    mealType: 'Обед',
    onMealTypeChange: vi.fn(),
    allMealTypes: ['Завтрак', 'Обед', 'Ужин'],
    onAddFoodFromDB: vi.fn(),
    onDirectAdd: vi.fn(),
    customMealInput: '',
    onCustomMealInputChange: vi.fn(),
    onAddCustomMeal: vi.fn(),
    onShowBarcode: vi.fn(),
    onCloseBarcode: vi.fn(),
    showBarcode: false,
    onBarcodeProduct: vi.fn(),
    labelOpen: false,
    labelLoading: false,
    labelProgress: 0,
    labelHint: '',
    labelError: '',
    labelDraft: null,
    labelRawText: '',
    labelBarcodeLoading: false,
    onOpenLabelScan: vi.fn(),
    onCloseLabelScan: vi.fn(),
    onLabelCamera: vi.fn(),
    onLabelGallery: vi.fn(),
    onLabelFieldChange: vi.fn(),
    onLabelSaveToBase: vi.fn(),
    onLabelAddToDiary: vi.fn(),
    onLabelBarcodeScan: vi.fn(),
    onOcrFile: vi.fn(),
    ocrFileLoading: false,
    onShowOCR: vi.fn(),
    showOCR: false,
    ocrText: '',
    onOcrTextChange: vi.fn(),
    onOcrSubmit: vi.fn(),
    ocrError: '',
    onOcrClose: vi.fn(),
    parsedItems: [],
    onRemoveParsedItem: vi.fn(),
    onUpdateParsedItemQty: vi.fn(),
    onFillMicros: vi.fn(),
    onSaveItems: vi.fn(),
    favoriteFoods: [],
    mealPresets: [],
    onAddPreset: vi.fn(),
    showCustomFood: false,
    onToggleCustomFood: vi.fn(),
    customFoodName: '',
    onCustomFoodNameChange: vi.fn(),
    customFoodKcal: '',
    customFoodP: '',
    customFoodF: '',
    customFoodC: '',
    onCustomFoodFieldChange: vi.fn(),
    onAddCustomFood: vi.fn(),
    ocrFileRef: { current: null },
    ocrCameraRef: { current: null },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  engineMocks.searchOffByName.mockReset();
  engineMocks.searchOffByName.mockResolvedValue([]);
  engineMocks.searchFoodCatalogRemote.mockReset();
  engineMocks.searchFoodCatalogRemote.mockResolvedValue({ ok: false, items: [], sources: [] });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('AddFoodPanel — единая выдача mergeFoodResults (F2)', () => {
  it('дубль по штрихкоду (офлайн-ритейл + OFF + этикетка) даёт одну строку с trust и всеми источниками', async () => {
    engineMocks.searchOffByName.mockResolvedValueOnce([
      {
        id: 'off-sav-5',
        barcode: '4810268033827',
        name: 'Творог Савушкин Хуторок 5%',
        brand: 'Савушкин',
        category: 'dairy',
        kcal: 117,
        protein: 16,
        fat: 5,
        carbs: 2,
        fiber: 0,
        servingSize: '200 г',
        cachedAt: 1,
      },
    ]);
    engineMocks.searchFoodCatalogRemote.mockResolvedValueOnce({
      ok: true,
      sources: ['label'],
      items: [
        {
          id: 'label-sav-5',
          barcode: '4810268033827',
          name: 'Творог Савушкин Хуторок 5%',
          brand: 'Савушкин',
          category: 'dairy',
          kcal: 121,
          protein: 16,
          fat: 5,
          carbs: 3,
          fiber: 0,
          servingSize: '200 г',
          source: 'label',
          verified: true,
        },
      ],
    });
    const onDirectAdd = vi.fn();
    render(
      <AddFoodPanel
        {...(makeProps({
          foodSearch: 'хуторок 5%',
          debouncedSearch: 'хуторок 5%',
          onDirectAdd,
        }) as any)}
      />,
    );

    await waitFor(() => {
      const target = Array.from(document.querySelectorAll('.nd-result')).find((el) =>
        (el.textContent || '').includes('Творог Савушкин Хуторок 5%'),
      ) as HTMLElement | undefined;
      expect(target).toBeTruthy();
      expect(target?.querySelector('[data-source="label"]')).toBeTruthy();
      expect(target?.querySelector('[data-source="off"]')).toBeTruthy();
      expect(target?.getAttribute('data-trust')).toBe('verified');
      expect(target?.textContent).toContain('121 ккал');
    });

    // Один продукт — одна строка, несмотря на три источника (ритейл + OFF + этикетка).
    const rows = Array.from(document.querySelectorAll('.nd-result')) as HTMLElement[];
    const matches = rows.filter((r) => (r.textContent || '').includes('Творог Савушкин Хуторок 5%'));
    expect(matches).toHaveLength(1);
    const row = matches[0];
    expect(row.textContent).toContain('Творог Савушкин Хуторок 5%');
    // Победил более доверенный источник (этикетка, 121 ккал), а не OFF 117.
    expect(row.textContent).not.toContain('117 ккал');
    expect(row.textContent).toContain('✅ Проверено');
    // Бейджи источников дедуплицированы: ровно три (ритейл, этикетка, OFF).
    expect(row.querySelectorAll('.nd-source-badge')).toHaveLength(3);
    expect(
      Array.from(row.querySelectorAll('.nd-source-badge'))
        .map((el) => el.getAttribute('data-source'))
        .sort(),
    ).toEqual(['label', 'off', 'ru_retail']);

    // Одна объединённая секция: старые заголовки не дублируют выдачу.
    expect(document.querySelector('.nd-merged-results')).toBeTruthy();
    expect(document.body.textContent).not.toContain('🥗 База продуктов');
    expect(document.body.textContent).not.toContain('🌐 Бренды РФ и интернет');

    // Действие «⚡ сразу в дневник» получает тот же продукт (этикетка 121).
    fireEvent.click(within(row).getByLabelText('Сразу в дневник'));
    expect(onDirectAdd).toHaveBeenCalledTimes(1);
    const [added] = onDirectAdd.mock.calls[0] as any[];
    expect(added.name).toBe('Творог Савушкин Хуторок 5%');
    expect(added.kcal).toBe(121);
    expect(added._foodSource).toBe('label');
  });

  it('дубли по name+brand схлопываются, разные продукты остаются, trust/бейдж USDA видны', async () => {
    const usdaFoods = [
      {
        id: 'u1',
        name: 'Ксенодублин творог',
        brand: 'ТестБренд',
        category: 'dairy',
        kcal: 100,
        protein: 10,
        fat: 5,
        carbs: 3,
        fiber: 0,
        gi: 0,
        servingSize: '100 г',
        tier: 'basic',
      },
      {
        id: 'u2',
        name: 'Ксенодублин творог',
        brand: 'ТестБренд',
        category: 'dairy',
        kcal: 111,
        protein: 10,
        fat: 5,
        carbs: 3,
        fiber: 0,
        gi: 0,
        servingSize: '100 г',
        tier: 'basic',
      },
      {
        id: 'u3',
        name: 'Ксенодублин сыр',
        brand: 'ТестБренд',
        category: 'dairy',
        kcal: 140,
        protein: 12,
        fat: 10,
        carbs: 1,
        fiber: 0,
        gi: 0,
        servingSize: '100 г',
        tier: 'basic',
      },
    ];
    render(
      <AddFoodPanel
        {...(makeProps({
          foodSearch: 'ксенодублин',
          debouncedSearch: 'ксенодублин',
          usdaFoods,
        }) as any)}
      />,
    );

    await waitFor(() => expect(document.querySelectorAll('.nd-result').length).toBe(2));
    const rows = Array.from(document.querySelectorAll('.nd-result')) as HTMLElement[];
    const texts = rows.map((r) => r.textContent || '');
    // Два одинаковых по name+brand схлопнуты в один, «сыр» остался отдельным.
    expect(texts.filter((t) => t.includes('Ксенодублин творог'))).toHaveLength(1);
    expect(texts.some((t) => t.includes('Ксенодублин сыр'))).toBe(true);
    expect(texts.join(' ')).toContain('100 ккал');
    expect(texts.join(' ')).not.toContain('111 ккал');
    // Source/trust provenance: USDA → «Открытые данные», бейдж USDA один.
    expect(rows.every((r) => r.getAttribute('data-trust') === 'open')).toBe(true);
    const usdaRow = rows.find((r) => (r.textContent || '').includes('Ксенодублин творог')) as HTMLElement;
    expect(usdaRow.querySelectorAll('.nd-source-badge[data-source="usda"]')).toHaveLength(1);
    expect(usdaRow.textContent).toContain('🌍 Открытые данные');
  });
});
