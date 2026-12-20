/**
 * addfood-queue-preset-card.test.tsx — фиксы ревью AddFoodPanel:
 *  1. P1: «💾 Набор» из очереди — очередь хранит КБЖУ на 100 г + qty в граммах,
 *     а savePreset/confirmSavePreset ждут КБЖУ всей порции (иначе набор
 *     сохранялся с КБЖУ/qty: 121 ккал/100 г × 200 г → 61 вместо 121).
 *  2. P2: флаги isSearchingNet/isSearchingRetail не залипают при очистке,
 *     сокращении запроса или вводе штрихкода (нет вечного «ищем ещё…»).
 *  3. P3: правка текста карточки сбрасывает черновик и ошибку — «＋ В очередь»
 *     блокируется до повторного «Разобрать», старые КБЖУ не уходят в очередь.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const engineMocks = vi.hoisted(() => ({
  searchOffByName: vi.fn(async (_q: string, _limit?: number): Promise<any[]> => []),
  searchRetailProducts: vi.fn(async (_q: string, _limit?: number): Promise<any> => ({
    items: [],
    available: true,
  })),
  lookupBarcode: vi.fn(async (code: string): Promise<any> => ({ barcode: code, hit: null, steps: [] })),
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
  searchRetailProducts: engineMocks.searchRetailProducts,
}));

vi.mock('../../../../../engines/barcode-lookup.engine', () => ({
  lookupBarcode: engineMocks.lookupBarcode,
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
  engineMocks.searchOffByName.mockImplementation(async () => []);
  engineMocks.searchRetailProducts.mockReset();
  engineMocks.searchRetailProducts.mockImplementation(async () => ({ items: [], available: true }));
  engineMocks.lookupBarcode.mockReset();
  engineMocks.lookupBarcode.mockImplementation(async (code: string) => ({ barcode: code, hit: null, steps: [] }));
  engineMocks.searchFoodCatalogRemote.mockReset();
  engineMocks.searchFoodCatalogRemote.mockResolvedValue({ ok: false, items: [], sources: [] });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const CARD_TEXT =
  'Творог Савушкин 5%\nМасса нетто: 200 г\nПищевая ценность на 100 г: белки 16 г, жиры 5 г, углеводы 3 г, 121 ккал';

describe('AddFoodPanel — «💾 Набор» из очереди (P1)', () => {
  it('КБЖУ на 100 г + qty пересчитываются в КБЖУ порции, confirmSavePreset вернёт исходные 100 г', () => {
    const onSaveQueueAsPreset = vi.fn();
    render(
      <AddFoodPanel
        {...(makeProps({
          mealType: 'Обед',
          onSaveQueueAsPreset,
          parsedItems: [
            {
              name: 'Творог Савушкин 5%',
              kcal: 121,
              p: 16,
              f: 5,
              c: 3,
              qty: 200,
              category: 'dairy',
              foodId: 'tvorog-sav',
              source: 'off',
            },
            { name: 'Овсянка', kcal: 200, p: 10, f: 4, c: 20, qty: '150 г', category: 'grain' },
          ],
        }) as any)}
      />,
    );

    // Строка очереди с legacy qty «150 г» показывает число граммов, а не NaN.
    const queue = document.querySelector('.nd-queue') as HTMLElement;
    expect(queue.textContent).toContain('150г');
    expect(queue.textContent).not.toContain('NaN');

    fireEvent.click(screen.getByLabelText('Сохранить очередь как набор'));
    expect(onSaveQueueAsPreset).toHaveBeenCalledTimes(1);
    const [meal, items] = onSaveQueueAsPreset.mock.calls[0] as [string, any[]];
    expect(meal).toBe('Обед');
    expect(items).toHaveLength(2);
    // 121 ккал/100 г × 200 г → 242 ккал на порцию; Б/Ж/У × 2.
    expect(items[0]).toMatchObject({
      name: 'Творог Савушкин 5%',
      qty: 200,
      kcal: 242,
      p: 32,
      f: 10,
      c: 6,
      category: 'dairy',
      foodId: 'tvorog-sav',
      source: 'off',
    });
    // qty строкой «150 г» → 150; КБЖУ × 1.5.
    expect(items[1]).toMatchObject({ name: 'Овсянка', qty: 150, kcal: 300, p: 15, f: 6, c: 30 });

    // Так же считает confirmSavePreset (useDiaryPresets): 100/qty → снова на 100 г.
    const per100 = (i: any) => {
      const factor = 100 / i.qty;
      return {
        kcal: Math.round((i.kcal || 0) * factor),
        p: Math.round((i.p || 0) * factor * 10) / 10,
        f: Math.round((i.f || 0) * factor * 10) / 10,
        c: Math.round((i.c || 0) * factor * 10) / 10,
      };
    };
    expect(per100(items[0])).toEqual({ kcal: 121, p: 16, f: 5, c: 3 });
    expect(per100(items[1])).toEqual({ kcal: 200, p: 10, f: 4, c: 20 });
  });
});

describe('AddFoodPanel — загрузка поиска не залипает (P2)', () => {
  it('короткий запрос (<2 символов) сбрасывает оба флага: «ищем ещё…» исчезает', async () => {
    engineMocks.searchOffByName.mockImplementationOnce(() => new Promise(() => {}));
    engineMocks.searchRetailProducts.mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(
      <AddFoodPanel {...(makeProps({ foodSearch: 'творог', debouncedSearch: 'творог' }) as any)} />,
    );
    await waitFor(() => expect(engineMocks.searchOffByName).toHaveBeenCalledTimes(1));
    expect(engineMocks.searchRetailProducts).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/ищем ещё/)).toBeTruthy();

    rerender(<AddFoodPanel {...(makeProps({ foodSearch: 'т', debouncedSearch: 'т' }) as any)} />);
    await waitFor(() => expect(screen.queryByText(/ищем ещё/)).toBeNull());
  });

  it('сокращение запроса с 3+ до 2 символов не оставляет OFF-флаг после retail', async () => {
    engineMocks.searchOffByName.mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(
      <AddFoodPanel {...(makeProps({ foodSearch: 'творог', debouncedSearch: 'творог' }) as any)} />,
    );
    await waitFor(() => expect(engineMocks.searchRetailProducts).toHaveBeenCalledWith('творог', 24));
    expect(screen.getByText(/ищем ещё/)).toBeTruthy();

    rerender(<AddFoodPanel {...(makeProps({ foodSearch: 'тв', debouncedSearch: 'тв' }) as any)} />);
    await waitFor(() => expect(engineMocks.searchRetailProducts).toHaveBeenCalledWith('тв', 24));
    await waitFor(() => expect(screen.queryByText(/ищем ещё/)).toBeNull());
  });

  it('ввод штрихкода после retail-запроса снимает retail-флаг: «ищем ещё…» исчезает', async () => {
    engineMocks.searchRetailProducts.mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(<AddFoodPanel {...(makeProps({ foodSearch: 'тв', debouncedSearch: 'тв' }) as any)} />);
    await waitFor(() => expect(engineMocks.searchRetailProducts).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/ищем ещё/)).toBeTruthy();

    rerender(
      <AddFoodPanel {...(makeProps({ foodSearch: '4600123456789', debouncedSearch: '4600123456789' }) as any)} />,
    );
    await waitFor(() => expect(document.querySelector('.nd-barcode-result')).toBeTruthy());
    await waitFor(() => expect(screen.queryByText(/ищем ещё/)).toBeNull());
  });
});

describe('AddFoodPanel — черновик карточки не устаревает (P3)', () => {
  it('правка текста сбрасывает черновик и блокирует «＋ В очередь» до повторного «Разобрать»', async () => {
    const onAddFoodFromDB = vi.fn();
    render(
      <AddFoodPanel
        {...(makeProps({
          onAddFoodFromDB,
          onToast: vi.fn(),
        }) as any)}
      />,
    );

    fireEvent.click(screen.getByLabelText('Импорт карточки Ozon, Wildberries или сети'));
    const dialog = screen.getByRole('dialog', { name: 'Импорт карточки товара' });
    const textarea = screen.getByLabelText('Текст карточки товара');

    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));
    expect(dialog.textContent).toContain('На 100 г: 121 ккал');
    const queueBtn = screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement;
    expect(queueBtn.disabled).toBe(false);

    // Пользователь поправил КБЖУ в тексте — старый черновик больше не актуален.
    fireEvent.change(textarea, { target: { value: CARD_TEXT.replace('121 ккал', '150 ккал') } });
    expect(dialog.textContent).not.toContain('На 100 г:');
    expect(queueBtn.disabled).toBe(true);
    fireEvent.click(queueBtn);
    expect(onAddFoodFromDB).not.toHaveBeenCalled();

    // Повторный «Разобрать» строит черновик по новому тексту.
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));
    expect(dialog.textContent).toContain('На 100 г: 150 ккал');
    expect(queueBtn.disabled).toBe(false);
    fireEvent.click(queueBtn);
    expect(onAddFoodFromDB).toHaveBeenCalledTimes(1);
    // «Масса нетто» парсер считает упаковкой (packG), а не порцией → qty 100 г.
    expect(onAddFoodFromDB).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Творог Савушкин 5%', kcal: 150, protein: 16, fat: 5, carbs: 3 }),
      100,
    );
  });
});
