/**
 * addfood-card-remote.test.tsx — «Разобрать» карточку через edge food-card-import:
 *  - при настроенном edge текст уходит в importFoodCardRemote(text, 'card_text'),
 *    черновик показывает имя/КБЖУ сервера, «＋ В очередь» кладёт source card_text;
 *  - ok:false/402, исключение сети и неполный per100 → честный локальный разбор;
 *  - пока запрос в полёте, кнопка заблокирована и показывает «Разбираю…», а
 *    правка текста отменяет устаревший ответ edge (старый черновик не применяется).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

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
  importFoodCardRemote: vi.fn(async (_text: string, _source?: string): Promise<any> => ({
    ok: false,
    error: 'not_configured',
  })),
  isFoodCatalogRemoteConfigured: vi.fn(() => true),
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
  isFoodCatalogRemoteConfigured: engineMocks.isFoodCatalogRemoteConfigured,
  importFoodCardRemote: engineMocks.importFoodCardRemote,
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
    onToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  engineMocks.isFoodCatalogRemoteConfigured.mockReset();
  engineMocks.isFoodCatalogRemoteConfigured.mockReturnValue(true);
  engineMocks.importFoodCardRemote.mockReset();
  engineMocks.importFoodCardRemote.mockResolvedValue({ ok: false, error: 'not_configured' });
  engineMocks.searchOffByName.mockReset();
  engineMocks.searchOffByName.mockResolvedValue([]);
  engineMocks.searchRetailProducts.mockReset();
  engineMocks.searchRetailProducts.mockResolvedValue({ items: [], available: true });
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

function openCardDialog() {
  fireEvent.click(screen.getByLabelText('Импорт карточки Ozon, Wildberries или сети'));
  const dialog = screen.getByRole('dialog', { name: 'Импорт карточки товара' });
  const textarea = screen.getByLabelText('Текст карточки товара') as HTMLTextAreaElement;
  return { dialog, textarea };
}

describe('AddFoodPanel — edge food-card-import для «Разобрать»', () => {
  it('успех: текст уходит в importFoodCardRemote(text, card_text), черновик с сервера и очередь source card_text', async () => {
    engineMocks.importFoodCardRemote.mockResolvedValueOnce({
      ok: true,
      name: 'Протеин Optimum Gold',
      brand: 'Optimum Nutrition',
      servingG: 30,
      packG: 900,
      basis: '100g',
      per100: { kcal: 375, protein: 75, fat: 4.5, carbs: 7.5 },
      fiber: 1.5,
      confidence: 0.93,
      warnings: ['Данные с карточки продавца — проверьте по этикетке'],
    });
    const onAddFoodFromDB = vi.fn();
    render(<AddFoodPanel {...(makeProps({ onAddFoodFromDB }) as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));

    await waitFor(() => expect(dialog.textContent).toContain('Протеин Optimum Gold'));
    expect(engineMocks.importFoodCardRemote).toHaveBeenCalledWith(CARD_TEXT, 'card_text');
    expect(dialog.textContent).toContain('На 100 г: 375 ккал');
    expect(dialog.textContent).toContain('Б 75');
    expect(dialog.textContent).toContain('Ж 4.5');
    expect(dialog.textContent).toContain('У 7.5');
    expect(dialog.textContent).toContain('порция 30 г');
    expect(dialog.textContent).toContain('упаковка 900 г');
    expect(dialog.textContent).toContain('Данные с карточки продавца');

    const queueBtn = screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement;
    expect(queueBtn.disabled).toBe(false);
    fireEvent.click(queueBtn);
    expect(onAddFoodFromDB).toHaveBeenCalledTimes(1);
    const [queued, qty] = onAddFoodFromDB.mock.calls[0] as [any, number];
    expect(queued).toMatchObject({
      name: 'Протеин Optimum Gold',
      brand: 'Optimum Nutrition',
      kcal: 375,
      protein: 75,
      fat: 4.5,
      carbs: 7.5,
      fiber: 1.5,
      servingSize: '30 г',
      source: 'card_text',
    });
    expect(qty).toBe(30);
  });

  it('edge ответил ok:false (http_402) → локальный разбор даёт валидный черновик', async () => {
    engineMocks.importFoodCardRemote.mockResolvedValueOnce({ ok: false, error: 'http_402' });
    const onAddFoodFromDB = vi.fn();
    render(<AddFoodPanel {...(makeProps({ onAddFoodFromDB }) as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));

    await waitFor(() => expect(dialog.textContent).toContain('Творог Савушкин 5%'));
    expect(engineMocks.importFoodCardRemote).toHaveBeenCalledWith(CARD_TEXT, 'card_text');
    expect(dialog.textContent).toContain('На 100 г: 121 ккал');
    const parseBtn = screen.getByLabelText('Разобрать карточку') as HTMLButtonElement;
    expect(parseBtn.disabled).toBe(false);

    const queueBtn = screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement;
    expect(queueBtn.disabled).toBe(false);
    fireEvent.click(queueBtn);
    expect(onAddFoodFromDB).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Творог Савушкин 5%',
        kcal: 121,
        protein: 16,
        fat: 5,
        carbs: 3,
        source: 'card_text',
      }),
      100,
    );
  });

  it('ok:true с basis:unknown → черновик ok, но с предупреждением о базисе и 100 г', async () => {
    engineMocks.importFoodCardRemote.mockResolvedValueOnce({
      ok: true,
      name: 'Карточка без базиса',
      basis: 'unknown',
      per100: { kcal: 250, protein: 10, fat: 8, carbs: 30 },
    });
    render(<AddFoodPanel {...(makeProps() as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, {
      target: { value: 'Карточка без базиса: 250 ккал, белки 10 г, жиры 8 г, углеводы 30 г' },
    });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));

    await waitFor(() => expect(dialog.textContent).toContain('Карточка без базиса'));
    expect(dialog.textContent).toContain('На 100 г: 250 ккал');
    expect(dialog.textContent).toMatch(/Базис не указан[^·]*100 г/i);
    const queueBtn = screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement;
    expect(queueBtn.disabled).toBe(false);
  });

  it('edge упал исключением → локальный разбор, кнопка снова активна', async () => {
    engineMocks.importFoodCardRemote.mockRejectedValueOnce(new Error('network down'));
    render(<AddFoodPanel {...(makeProps() as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));

    await waitFor(() => expect(dialog.textContent).toContain('На 100 г: 121 ккал'));
    expect(dialog.textContent).toContain('Творог Савушкин 5%');
    const parseBtn = screen.getByLabelText('Разобрать карточку') as HTMLButtonElement;
    expect(parseBtn.disabled).toBe(false);
    expect(parseBtn.textContent).toContain('Разобрать');
  });

  it('ok:true с неполным per100 не превращается в нули → локальный разбор', async () => {
    engineMocks.importFoodCardRemote.mockResolvedValueOnce({
      ok: true,
      name: 'Битая карточка',
      per100: { kcal: 100, protein: Number.NaN, fat: 1, carbs: 1 },
      basis: '100g',
    });
    render(<AddFoodPanel {...(makeProps() as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    fireEvent.click(screen.getByLabelText('Разобрать карточку'));

    await waitFor(() => expect(dialog.textContent).toContain('На 100 г: 121 ккал'));
    expect(dialog.textContent).toContain('Творог Савушкин 5%');
    expect(dialog.textContent).not.toContain('Битая карточка');
  });

  it('пока edge в полёте: кнопка disabled/«Разбираю…», дубль не шлётся, правка текста отменяет устаревший ответ', async () => {
    let resolveRemote!: (v: any) => void;
    const pending = new Promise<any>((resolve) => {
      resolveRemote = resolve;
    });
    engineMocks.importFoodCardRemote.mockReturnValueOnce(pending);
    render(<AddFoodPanel {...(makeProps() as any)} />);
    const { dialog, textarea } = openCardDialog();
    fireEvent.change(textarea, { target: { value: CARD_TEXT } });
    const parseBtn = screen.getByLabelText('Разобрать карточку') as HTMLButtonElement;
    fireEvent.click(parseBtn);

    await waitFor(() => expect(engineMocks.importFoodCardRemote).toHaveBeenCalledTimes(1));
    expect(parseBtn.disabled).toBe(true);
    expect(parseBtn.textContent).toContain('Разбираю');
    // Клик по заблокированной кнопке не отправляет второй запрос.
    fireEvent.click(parseBtn);
    expect(engineMocks.importFoodCardRemote).toHaveBeenCalledTimes(1);

    // Пользователь правит текст, пока старый запрос ещё в полёте.
    fireEvent.change(textarea, { target: { value: 'Другая карточка без КБЖУ' } });
    expect(parseBtn.disabled).toBe(false);
    expect(dialog.textContent).not.toContain('На 100 г:');

    // Старый ответ приходит после правки — не применяется.
    await act(async () => {
      resolveRemote({
        ok: true,
        name: 'Старый удалённый товар',
        basis: '100g',
        per100: { kcal: 999, protein: 1, fat: 1, carbs: 1 },
      });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(dialog.textContent).not.toContain('Старый удалённый товар');
    expect(dialog.textContent).not.toContain('999 ккал');
    expect(dialog.textContent).not.toContain('На 100 г:');
    expect(parseBtn.disabled).toBe(false);
    const queueBtn = screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement;
    expect(queueBtn.disabled).toBe(true);
  });
});
