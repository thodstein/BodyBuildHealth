/**
 * barcode-scanner-desktop.test.tsx — Windows desktop: живой вебкам-сканер
 * (html5-qrcode) и фото-путь (выбор файла + Html5Qrcode.scanFile), без MLKit.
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

function useDesktopPlatform(withCamera: boolean): void {
  (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
  if (withCamera) {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
  } else {
    try {
      delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
    } catch {
      /* ignore */
    }
  }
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
        name: 'Тестовый йогурт',
        kcal: 60,
        protein: 3,
        fat: 2,
        carbs: 5,
      },
      source: 'off' as const,
      incomplete: false,
    },
    steps: [],
  }));
  lookupMock.rememberScannedProduct.mockReset();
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

describe('BarcodeScanner на Windows desktop', () => {
  it('1. с камерой стартует в режиме сканирования (html5-qrcode) и показывает кнопку фото', async () => {
    useDesktopPlatform(true);
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);

    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));
    expect(container.querySelector('.nd-scannative')).toBeNull();
    const photo = container.querySelector('.nd-scanphoto') as HTMLElement | null;
    expect(photo).not.toBeNull();
    expect(photo?.getAttribute('aria-label')).toMatch(/фото/i);
    expect(photo?.textContent).toMatch(/Выбрать фото/);
  });

  it('2. без media API стартует с ручного ввода, но кнопка фото доступна в режиме камеры', async () => {
    useDesktopPlatform(false);
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);

    expect(h5.start).not.toHaveBeenCalled();
    expect(container.querySelector('.nd-scanphoto')).toBeNull();
    expect(container.querySelector('input[aria-label="Штрихкод"]')).not.toBeNull();

    const cameraTab = Array.from(container.querySelectorAll('.nd-scanmode')).find(
      (b) => b.textContent === 'Камера',
    ) as HTMLElement;
    fireEvent.click(cameraTab);
    await waitFor(() => expect(container.querySelector('.nd-scanphoto')).not.toBeNull());
  });

  it('3. фото из файла декодируется через Html5Qrcode.scanFile и доводит код до товара', async () => {
    useDesktopPlatform(true);
    nativeBridge.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockResolvedValueOnce('4601234567890');
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('.nd-scanphoto') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.nd-scanfound')?.textContent).toContain('Тестовый йогурт'), {
      timeout: 8000,
    });

    expect(nativeBridge.pickBarcodePhoto).toHaveBeenCalledTimes(1);
    expect(nativeBridge.scanNativeBarcodeImage).not.toHaveBeenCalled();
    expect(h5.scanFile).toHaveBeenCalledTimes(1);
    expect(h5.scanFile.mock.calls[0][0]).toBeInstanceOf(File);
    expect(lookupMock.lookupBarcode).toHaveBeenCalledWith('4601234567890', expect.anything());
  });

  it('4. ошибка камеры оставляет режим сканирования с фото-фолбэком (без тупика)', async () => {
    useDesktopPlatform(true);
    h5.start.mockRejectedValueOnce(new Error('NotFoundError'));
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);

    await waitFor(() => expect(container.textContent).toMatch(/Не удалось запустить камеру/));
    expect(container.querySelector('.nd-scanphoto')).not.toBeNull();
  });

  it('5. нераспознанное фото даёт ошибку без совета про нативный сканер', async () => {
    useDesktopPlatform(true);
    nativeBridge.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockRejectedValueOnce(new Error('no barcode'));
    const { container } = render(<BarcodeScanner onProductFound={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(h5.start).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('.nd-scanphoto') as HTMLElement);
    await waitFor(() => expect(container.textContent).toMatch(/Штрихкод на фото не распознан/), {
      timeout: 8000,
    });
    expect(container.textContent).not.toMatch(/нативный сканер выше/i);
  });
});
