/**
 * food-card-share.test.tsx — Android share-target «Поделиться в Health Engine»:
 *  - consumeFoodCardShare: null вне native/при ошибке/пустом ответе, разбор
 *    ответа моста (текст + Base64 скриншота + MIME);
 *  - AddFoodPanel/NutritionDiary: share-текст открывает «Импорт карточки товара»
 *    с предзаполненным текстом и сразу разобранным черновиком; событие
 *    he-food-card-share подхватывает share для уже открытого экрана;
 *  - share-скриншот конвертируется в File с MIME и уходит в onOcrFile.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const capMock = vi.hoisted(() => ({
  native: false,
  plugin: null as any,
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => capMock.native },
  registerPlugin: () => capMock.plugin,
}));

vi.mock('../../../../../core/widget-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../core/widget-bridge')>();
  return {
    ...actual,
    consumeFoodCardShare: vi.fn(),
  };
});

// Сеть в тесте не нужна: проверяем share-слой, а не поиск.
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

vi.mock('../../../../../engines/barcode-lookup.engine', () => ({
  lookupBarcode: vi.fn(async () => null),
  normalizeScannedBarcode: (raw: string) => (raw || '').replace(/\D/g, '').trim(),
  rememberScannedProduct: () => {},
  customFoodToOFFProduct: (entry: any) => entry,
  retailToOFFProduct: (retail: any, barcode: string) => ({ ...retail, barcode }),
  isNutritionComplete: () => false,
}));

import { NutritionDiary } from '../../NutritionDiary';
import { AddFoodPanel } from '../AddFoodPanel';
import { consumeFoodCardShare } from '../../../../../core/widget-bridge';
import { clearPortionMemory } from '../portion-memory';

const CARD_TEXT =
  'Творог Савушкин 5%\nМасса нетто: 200 г\nПищевая ценность на 100 г: белки 16 г, жиры 5 г, углеводы 3 г, 121 ккал';
const TARGETS = { kcal: 2000, protein: 150, fats: 60, carbs: 220 };

async function actualBridge() {
  return vi.importActual<typeof import('../../../../../core/widget-bridge')>('../../../../../core/widget-bridge');
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearPortionMemory();
  capMock.native = false;
  capMock.plugin = null;
  vi.mocked(consumeFoodCardShare).mockReset();
  vi.mocked(consumeFoodCardShare).mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  clearPortionMemory();
  capMock.native = false;
  capMock.plugin = null;
});

describe('consumeFoodCardShare (widget-bridge)', () => {
  it('вне native возвращает null (плагин недоступен)', async () => {
    const bridge = await actualBridge();
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toBeNull();
  });

  it('на native: ошибка моста, пустой ответ, ok:false и старая сборка → null', async () => {
    const bridge = await actualBridge();
    capMock.native = true;

    capMock.plugin = {
      getFoodCardShare: async () => {
        throw new Error('bridge failed');
      },
    };
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toBeNull();

    capMock.plugin = { getFoodCardShare: async () => ({ ok: true, text: '  ', imageBase64: '', mime: '', at: 5 }) };
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toBeNull();

    capMock.plugin = { getFoodCardShare: async () => ({ ok: false, text: 'x', imageBase64: '', mime: '', at: 5 }) };
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toBeNull();

    // Старая сборка APK без метода — безопасный null.
    capMock.plugin = {};
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toBeNull();
  });

  it('на native возвращает текст, Base64 скриншота и MIME', async () => {
    const bridge = await actualBridge();
    capMock.native = true;
    const getFoodCardShare = vi.fn(async () => ({
      ok: true,
      text: 'Творог Савушкин 5%',
      imageBase64: 'AQID',
      mime: 'image/png',
      at: 1700000000000,
    }));
    capMock.plugin = { getFoodCardShare };
    bridge.resetWidgetBridgeCache();
    await expect(bridge.consumeFoodCardShare()).resolves.toEqual({
      text: 'Творог Савушкин 5%',
      imageBase64: 'AQID',
      mime: 'image/png',
    });
    expect(getFoodCardShare).toHaveBeenCalledTimes(1);
  });
});

describe('AddFoodPanel: импорт карточки из share-target', () => {
  it('share-текст открывает модалку импорта с текстом и готовым черновиком', async () => {
    vi.mocked(consumeFoodCardShare).mockResolvedValueOnce({
      text: CARD_TEXT,
      imageBase64: '',
      mime: '',
    });
    // App.tsx ставит флаг при deep-link nutrition_card_import.
    sessionStorage.setItem('he:card-share-pending', '1');
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Импорт карточки товара' });
    expect((screen.getByLabelText('Текст карточки товара') as HTMLTextAreaElement).value).toBe(CARD_TEXT);
    expect(dialog.textContent).toContain('На 100 г: 121 ккал');
    expect(dialog.textContent).toContain('Творог Савушкин 5%');
    expect((screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/Текст карточки загружен/)).toBeTruthy();
    expect(consumeFoodCardShare).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('he:card-share-pending')).toBeNull();
  });

  it('неполная карточка показывает «—» вместо NaN и блокирует добавление', async () => {
    vi.mocked(consumeFoodCardShare).mockResolvedValueOnce({
      text: 'Творог Савушкин 5%\nПищевая ценность на 100 г: белки 16 г, жиры 5 г, 121 ккал',
      imageBase64: '',
      mime: '',
    });
    sessionStorage.setItem('he:card-share-pending', '1');
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Импорт карточки товара' });
    expect(dialog.textContent).toContain('На 100 г: 121 ккал');
    expect(dialog.textContent).toContain('У —');
    expect(dialog.textContent).not.toContain('NaN');
    expect((screen.getByLabelText('Добавить из карточки в очередь') as HTMLButtonElement).disabled).toBe(true);
  });

  it('обычный монтаж «Добавить» не забирает старый share и не открывает модалку', async () => {
    vi.mocked(consumeFoodCardShare).mockResolvedValueOnce({
      text: CARD_TEXT,
      imageBase64: '',
      mime: '',
    });
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));
    await screen.findByLabelText('Поиск продуктов');

    expect(consumeFoodCardShare).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Импорт карточки товара' })).toBeNull();
  });

  it('событие he-food-card-share подхватывает share для уже открытого экрана', async () => {
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByRole('tab', { name: /Добавить/ }));
    await screen.findByLabelText('Поиск продуктов');
    expect(consumeFoodCardShare).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Импорт карточки товара' })).toBeNull();

    sessionStorage.setItem('he:card-share-pending', '1');
    vi.mocked(consumeFoodCardShare).mockResolvedValueOnce({ text: CARD_TEXT, imageBase64: '', mime: '' });
    window.dispatchEvent(new Event('he-food-card-share'));
    const dialog = await screen.findByRole('dialog', { name: 'Импорт карточки товара' });
    expect(dialog.textContent).toContain('На 100 г: 121 ккал');
    expect(consumeFoodCardShare).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('he:card-share-pending')).toBeNull();
  });

  it('share-скриншот конвертируется в File с MIME и уходит в onOcrFile', async () => {
    sessionStorage.setItem('he:card-share-pending', '1');
    vi.mocked(consumeFoodCardShare).mockResolvedValueOnce({
      text: '',
      imageBase64: 'AQID', // байты [1, 2, 3]
      mime: 'image/png',
    });
    const onOcrFile = vi.fn();
    const onToast = vi.fn();
    render(
      <AddFoodPanel
        {...({
          foodSearch: '',
          onFoodSearchChange: vi.fn(),
          debouncedSearch: '',
          usdaFoods: [],
          mealType: 'Обед',
          onMealTypeChange: vi.fn(),
          allMealTypes: ['Завтрак', 'Обед', 'Ужин'],
          onAddFoodFromDB: vi.fn(),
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
          onOcrFile,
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
          onToast,
        } as any)}
      />,
    );

    await waitFor(() => expect(onOcrFile).toHaveBeenCalledTimes(1));
    const file = onOcrFile.mock.calls[0][0] as File;
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe('image/png');
    expect(file.name).toBe('food-card.png');
    expect(file.size).toBe(3);
    expect(onToast).toHaveBeenCalledWith('Скриншот карточки распознаётся…');
  });
});
