/**
 * barcode-nutrition-desktop.test.tsx — Windows desktop получает доступ к
 * сканеру штрихкодов в «Питании» (кнопка в шапке + модалка BarcodeScanner).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { resetAppPlatformCache } from '../../core/app-platform';
import { NutritionScreen } from '../screens/NutritionScreen';

describe('NutritionScreen desktop: сканер штрихкода', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    resetAppPlatformCache();
  });

  it('кнопка сканера в шапке открывает BarcodeScanner', () => {
    const { container } = render(<NutritionScreen />);
    fireEvent.click(container.querySelector('.nutrition-hero-card[data-section="diary"]') as HTMLElement);
    const scanBtn = container.querySelector('.nutrition-scan-btn') as HTMLElement | null;
    expect(scanBtn).not.toBeNull();

    fireEvent.click(scanBtn as HTMLElement);
    expect(container.querySelector('.nd-scan')).not.toBeNull();
    expect(container.querySelector('[role="dialog"][aria-label="Сканировать продукт"]')).not.toBeNull();
  });
});
