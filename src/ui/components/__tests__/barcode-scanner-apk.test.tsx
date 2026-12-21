/**
 * barcode-scanner-apk.test.tsx — АПК-настройка сканера:
 * нативный MLKit-путь + цепочка OFF → shared → retail + недавние сканы.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    start = vi.fn(async () => {});
    stop = vi.fn(async () => {});
    clear = vi.fn(async () => {});
    scanFile = vi.fn(async () => {
      throw new Error('no barcode');
    });
  },
}));

vi.mock('../../../core/native-bridge', () => ({
  scanNativeBarcode: vi.fn(),
  scanNativeBarcodeImage: vi.fn(async () => null),
  openNativeAppSettings: vi.fn(async () => true),
  haptics: vi.fn(async () => {}),
  pickPhoto: vi.fn(async () => null),
  pickBarcodePhoto: vi.fn(async () => null),
  persistBarcodePhoto: vi.fn(async () => null),
  deleteTemporaryBarcodePhoto: vi.fn(async () => undefined),
}));

vi.mock('../../../engines/openfoodfacts.engine', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../../engines/openfoodfacts.engine')>();
  return { ...orig, searchByBarcode: vi.fn(async () => null), searchByName: vi.fn(async () => []) };
});

vi.mock('../../../engines/food-barcode-catalog.engine', () => ({
  searchSharedBarcode: vi.fn(async (bc: string) => ({
    id: bc,
    barcode: bc,
    name: 'Общая каша',
    kcal: 350,
    protein: 10,
    fat: 5,
    carbs: 70,
  })),
  saveSharedBarcode: vi.fn(async () => true),
}));

vi.mock('../../../engines/retail-search.engine', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../../engines/retail-search.engine')>();
  return {
    ...orig,
    searchRetailProductByBarcode: vi.fn(async () => null),
    guessRetailCategory: (n: string) => 'other',
  };
});

import { scanNativeBarcode, scanNativeBarcodeImage } from '../../../core/native-bridge';
import { saveSharedBarcode, searchSharedBarcode } from '../../../engines/food-barcode-catalog.engine';
import { BarcodeScanner, buildCustomBarcodeProduct } from '../BarcodeScanner';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

describe('Сканер АПК: нативный путь', () => {
  it('native: видна кнопка нативного сканера с хуком', () => {
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    // native default = scan-режим
    const btn = container.querySelector('.nd-scannative') as HTMLElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toMatch(/натив/i);
  });

  it('нативный скан доводит код до продукта из shared-базы + пишет recent', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'scanned', code: '4600000000000' });
    const found: unknown[] = [];
    const queued: unknown[] = [];
    const { container } = render(
      <BarcodeScanner onProductFound={(p) => found.push(p)} onClose={() => {}} onQuickAdd={(p) => queued.push(p)} />,
    );
    const btn = container.querySelector('.nd-scannative') as HTMLElement;
    fireEvent.click(btn);
    // Найденное из shared-базы показывается карточкой: в дневник без явного
    // действия не уходит (иначе второй товар — снова открывать сканер).
    await waitFor(() => expect(container.querySelector('.nd-scanfound')?.textContent).toContain('Общая каша'), {
      timeout: 8000,
    });
    expect(found).toHaveLength(0);
    // Недавние пишутся уже на найденное — до выбора «в очередь / вес».
    const recent = JSON.parse(localStorage.getItem('he_barcode_recent_v1') || '[]');
    expect(recent[0]?.barcode).toBe('4600000000000');
    expect(recent[0]?.name).toBe('Общая каша');
    expect(saveSharedBarcode).toHaveBeenCalled();
    // «＋ 100 г в очередь» — продукт уходит родителю, модалка остаётся открытой.
    fireEvent.click(container.querySelector('.nd-scanquick') as HTMLElement);
    expect(queued).toHaveLength(1);
    expect((queued[0] as { name: string }).name).toBe('Общая каша');
    expect(found).toHaveLength(0);
    expect(container.querySelector('.nd-scanfound')).toBeNull();
    expect(container.querySelector('.nd-scanadded')?.textContent).toContain('Общая каша');
  });

  it('отказ в камере → ошибка + кнопка настроек', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'denied' });
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    const btn = container.querySelector('.nd-scannative') as HTMLElement;
    fireEvent.click(btn);
    await waitFor(() => expect(container.querySelector('.nd-scansettings')).not.toBeNull(), { timeout: 8000 });
  });

  it('отмена системного сканера — тихо, без ошибки', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'cancelled' });
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    const btn = container.querySelector('.nd-scannative') as HTMLElement;
    fireEvent.click(btn);
    await waitFor(() => expect(vi.mocked(scanNativeBarcode)).toHaveBeenCalled(), { timeout: 8000 });
    expect(container.querySelector('.nd-scancreate')).toBeNull();
    expect(container.querySelector('.nd-scansettings')).toBeNull();
  });

  it('фильтрует QR и оставляет только продуктовый код', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'scanned', code: '4600000000000' });
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    fireEvent.click(container.querySelector('.nd-scannative') as HTMLElement);
    await waitFor(() => expect(scanNativeBarcode).toHaveBeenCalled());
    expect(container.querySelector('.nd-scancreate')).toBeNull();
  });

  it('APK манифест автоматически подтягивает ML Kit barcode UI', async () => {
    const fs = await import('node:fs');
    const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    expect(manifest).toContain('com.google.mlkit.vision.DEPENDENCIES');
    expect(manifest).toContain('barcode_ui');
  });

  it('повторная попытка сканирования очищает подсказку установки модуля', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'unavailable', hint: 'installing-module' });
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    const button = container.querySelector('.nd-scannative') as HTMLElement;
    fireEvent.click(button);
    await waitFor(() => expect(container.querySelector('.nd-scannotice')).not.toBeNull());
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'cancelled' });
    fireEvent.click(button);
    await waitFor(() => expect(container.querySelector('.nd-scannotice')).toBeNull());
    expect(scanNativeBarcode).toHaveBeenCalledTimes(2);
  });

  it('продукт без КБЖУ не отдаётся в дневник молча — предлагает снять этикетку', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'scanned', code: '4600000000001' });
    vi.mocked(searchSharedBarcode).mockResolvedValueOnce({
      id: '4600000000001',
      barcode: '4600000000001',
      name: 'Вода питьевая',
      kcal: 0,
      protein: 0,
      fat: 0,
      carbs: 0,
      fiber: 0,
      servingSize: '100 г',
      cachedAt: Date.now(),
    } as any);
    const found: unknown[] = [];
    const { container } = render(<BarcodeScanner onProductFound={(p) => found.push(p)} onClose={() => {}} />);
    fireEvent.click(container.querySelector('.nd-scannative') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.nd-scancreate')).not.toBeNull(), { timeout: 8000 });
    expect(found).toHaveLength(0);
    expect(container.textContent).toMatch(/нет КБЖУ/i);
    expect(vi.mocked(saveSharedBarcode)).not.toHaveBeenCalled();
  });

  it('код без цифр даёт понятную ошибку, а не тишину', async () => {
    vi.mocked(scanNativeBarcode).mockResolvedValueOnce({ status: 'scanned', code: 'PROMO-QR' });
    const { container } = render(<BarcodeScanner onProductFound={() => {}} onClose={() => {}} />);
    fireEvent.click(container.querySelector('.nd-scannative') as HTMLElement);
    await waitFor(() => expect(container.textContent).toMatch(/нет цифр/i), { timeout: 8000 });
  });
});

describe('своя еда из формы сканера', () => {
  it('без штрихкода не выдумывает 13-значный GTIN', () => {
    const product = buildCustomBarcodeProduct({ barcode: '', name: 'Хлеб', kcal: '0', p: '0', f: '3', c: '45' });
    expect(product.barcode).toBe('');
    expect(product.id).toMatch(/^custom_/);
    // Пустая/нулевая калорийность при известных макросах считается по Атwater (4/9/4):
    // 0×4 + 3×9 + 45×4 = 207 — дефолт 100 не подставляется.
    expect(product.kcal).toBe(207);
    expect(product.fat).toBe(3);
    // Ноль калорий без макросов — валидное значение, а не повод подставить 100.
    const zero = buildCustomBarcodeProduct({ barcode: '', name: 'Вода', kcal: '0', p: '0', f: '0', c: '0' });
    expect(zero.kcal).toBe(0);
  });

  it('сохраняет настоящий штрихкод и числа из формы', () => {
    const product = buildCustomBarcodeProduct({
      barcode: '460 0494 400795',
      name: 'Творог',
      kcal: '121',
      p: '16',
      f: '5',
      c: '3',
    });
    expect(product.barcode).toBe('4600494400795');
    expect(product.id).toBe('4600494400795');
    expect(product).toMatchObject({ kcal: 121, protein: 16, fat: 5, carbs: 3 });
  });
});
