/**
 * barcode-scanner-off-passport.test.tsx — сканер штрихкода показывает «паспорт продукта»
 * Open Food Facts (Nutri-Score/NOVA/уровни/аллергены) в карточке найденного товара.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const h5 = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  clear: vi.fn(),
  scanFile: vi.fn(),
}));

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    start = h5.start;
    stop = h5.stop;
    clear = h5.clear;
    scanFile = h5.scanFile;
  },
}));

const nativeBridge = vi.hoisted(() => ({
  pickBarcodePhoto: vi.fn(),
  scanNativeBarcodeImage: vi.fn(async () => null),
  persistBarcodePhoto: vi.fn(async () => null),
  deleteTemporaryBarcodePhoto: vi.fn(async () => undefined),
}));

vi.mock('../../../core/native-bridge', () => nativeBridge);

const lookupMock = vi.hoisted(() => ({
  lookupBarcode: vi.fn(),
  normalizeScannedBarcode: (raw: string) => (raw || '').replace(/\D/g, '').trim(),
  rememberScannedProduct: vi.fn(),
}));

vi.mock('../../../engines/barcode-lookup.engine', () => ({
  lookupBarcode: lookupMock.lookupBarcode,
  normalizeScannedBarcode: lookupMock.normalizeScannedBarcode,
  rememberScannedProduct: lookupMock.rememberScannedProduct,
  customFoodToOFFProduct: (entry: unknown) => entry,
  retailToOFFProduct: (retail: Record<string, unknown>, barcode: string) => ({ ...retail, barcode }),
  isNutritionComplete: () => true,
}));

vi.mock('../../../engines/openfoodfacts.engine', () => ({
  searchByName: vi.fn(async () => []),
  saveToCache: vi.fn(async () => undefined),
}));

vi.mock('../../../engines/food-barcode-catalog.engine', () => ({
  saveSharedBarcode: vi.fn(async () => true),
}));

import { resetAppPlatformCache } from '../../../core/app-platform';
import { BarcodeScanner } from '../BarcodeScanner';

const PHOTO_DATA_URL = 'data:image/png;base64,AAAA';

function useDesktopPlatform(): void {
  (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
  });
  resetAppPlatformCache();
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  h5.start.mockReset().mockResolvedValue(undefined);
  h5.stop.mockReset().mockResolvedValue(undefined);
  h5.clear.mockReset().mockResolvedValue(undefined);
  h5.scanFile.mockReset().mockRejectedValue(new Error('no barcode'));
  nativeBridge.pickBarcodePhoto.mockReset();
  nativeBridge.scanNativeBarcodeImage.mockReset().mockResolvedValue(null);
  nativeBridge.persistBarcodePhoto.mockReset().mockResolvedValue(null);
  nativeBridge.deleteTemporaryBarcodePhoto.mockReset().mockResolvedValue(undefined);
  lookupMock.lookupBarcode.mockReset().mockImplementation(async (bc: string) => ({
    barcode: bc,
    hit: {
      product: {
        id: bc,
        barcode: bc,
        name: 'Хлопья овсяные',
        kcal: 366,
        protein: 12.3,
        fat: 6.2,
        carbs: 61.8,
        nutriscoreGrade: 'b',
        novaGroup: 4,
        nutrientLevels: { fat: 'moderate', 'saturated-fat': 'low', sugars: 'high', salt: 'low' },
        allergens: ['milk', 'gluten'],
        labels: ['vegan'],
      },
      source: 'off' as const,
      incomplete: false,
    },
    steps: [],
  }));
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  try {
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  } catch {
    /* ignore */
  }
  resetAppPlatformCache();
});

describe('BarcodeScanner: паспорт продукта OFF в карточке найденного товара', () => {
  it('показывает Nutri-Score, NOVA, уровни и аллергены из полей OFF', async () => {
    useDesktopPlatform();
    nativeBridge.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockResolvedValueOnce('4601234567890');
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('.nd-scanphoto') as HTMLElement);
    await waitFor(
      () => {
        const card = container.querySelector('.nd-scanfound') as HTMLElement | null;
        expect(card?.textContent).toContain('Хлопья овсяные');
        expect(card?.querySelector('[data-testid="off-passport"]')).toBeTruthy();
      },
      { timeout: 8000 },
    );

    const card = container.querySelector('.nd-scanfound') as HTMLElement;
    const passport = card.querySelector('[data-testid="off-passport"]') as HTMLElement;
    expect(passport.getAttribute('data-off-passport')).toBe('true');
    expect(passport.querySelector('[data-off="nutriscore"]')?.getAttribute('data-grade')).toBe('b');
    expect(passport.querySelector('[data-off="nova"]')?.getAttribute('data-nova')).toBe('4');
    // живой OFF отдаёт moderate → нормализовано в medium (бейдж «жиры: среднее»)
    expect(passport.querySelector('[data-off="level-fat"]')?.getAttribute('data-level')).toBe('medium');
    expect(passport.querySelector('[data-off="level-sugars"]')?.getAttribute('data-level')).toBe('high');
    expect(passport.querySelector('[data-off="allergens"]')?.textContent).toContain('milk, gluten');
    expect(passport.querySelector('[data-off="labels"]')?.textContent).toContain('vegan');
  });

  it('товар без полей паспорта — блок не рисуется', async () => {
    lookupMock.lookupBarcode.mockResolvedValue({
      barcode: '4601234567890',
      hit: {
        product: {
          id: '4601234567890',
          barcode: '4601234567890',
          name: 'Простой продукт',
          kcal: 100,
          protein: 1,
          fat: 1,
          carbs: 10,
        },
        source: 'off' as const,
        incomplete: false,
      },
      steps: [],
    });
    useDesktopPlatform();
    nativeBridge.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockResolvedValueOnce('4601234567890');
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('.nd-scanphoto') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.nd-scanfound')?.textContent).toContain('Простой продукт'), {
      timeout: 8000,
    });
    expect(container.querySelector('.nd-scanfound [data-testid="off-passport"]')).toBeNull();
  });

  it('товар без КБЖУ (incomplete): паспорт OFF всё равно показывается (аллергены/маркировка)', async () => {
    lookupMock.lookupBarcode.mockResolvedValue({
      barcode: '4601234567890',
      hit: {
        product: {
          id: '4601234567890',
          barcode: '4601234567890',
          name: 'Товар без КБЖУ',
          kcal: 0,
          protein: 0,
          fat: 0,
          carbs: 0,
          nutriscoreGrade: 'c',
          novaGroup: 3,
          allergens: ['milk'],
        },
        source: 'off' as const,
        incomplete: true,
      },
      steps: [],
    });
    useDesktopPlatform();
    nativeBridge.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockResolvedValueOnce('4601234567890');
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('.nd-scanphoto') as HTMLElement);
    await waitFor(() => expect(container.textContent || '').toContain('найден в базе, но в нём нет КБЖУ'), {
      timeout: 8000,
    });
    const passport = container.querySelector('[data-testid="off-passport"]') as HTMLElement | null;
    expect(passport).toBeTruthy();
    expect(passport?.querySelector('[data-off="nutriscore"]')?.getAttribute('data-grade')).toBe('c');
    expect(passport?.querySelector('[data-off="nova"]')?.getAttribute('data-nova')).toBe('3');
    expect(passport?.querySelector('[data-off="allergens"]')?.textContent).toContain('milk');
  });
});
