/**
 * live-update.test.ts — OTA-подтягивание web-бандла.
 * Чистые функции: выбор .zip из релиза + гейт совместимости с нативом,
 * решение «сбросить устаревший OTA-бандл или оставить свежий».
 */
import { describe, it, expect, vi } from 'vitest';
import { pickBundleAssetUrl } from '../app-updater';
import { isBundleCompatible, getLiveBundleId, shouldResetOtaBundle } from '../live-update';

vi.mock('../app-platform', () => ({
  isCapacitorNative: () => true,
}));

const livePlugin = vi.hoisted(() => ({
  getCurrentBundle: vi.fn(() => Promise.reject(new Error('not implemented'))),
  get then(): never {
    throw new Error('LiveUpdate.then() must not be called');
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: () => true },
}));

vi.mock('@capawesome/capacitor-live-update', () => ({
  LiveUpdate: livePlugin,
}));

describe('pickBundleAssetUrl', () => {
  it('1. берёт web-bundle .zip, остальное игнорирует', () => {
    const assets = [
      { name: 'app-release.apk', browser_download_url: 'https://x/r.apk' },
      { name: 'web-bundle-v3.1.0.zip', browser_download_url: 'https://x/b.zip' },
      { name: 'notes.txt', browser_download_url: 'https://x/n.txt' },
    ];
    expect(pickBundleAssetUrl(assets)).toBe('https://x/b.zip');
    expect(pickBundleAssetUrl([])).toBeNull();
    expect(pickBundleAssetUrl(null)).toBeNull();
    // .zip без bundle-маркера — не OTA (чужой архив)
    expect(pickBundleAssetUrl([{ name: 'sources.zip', browser_download_url: 'https://x/s.zip' }])).toBeNull();
  });
});

describe('isBundleCompatible', () => {
  it('2. мажор обязан совпасть (ломающий натив — только полным APK)', () => {
    expect(isBundleCompatible('3.1.0', '3.0.0')).toBe(true);
    expect(isBundleCompatible('v3.9.9', '3.0.0')).toBe(true);
    expect(isBundleCompatible('4.0.0', '3.9.9')).toBe(false);
    expect(isBundleCompatible('', '3.0.0')).toBe(false);
    expect(isBundleCompatible('3.1.0', '')).toBe(false);
  });
});

describe('shouldResetOtaBundle', () => {
  it('3. свежий OTA (новее APK) НЕ сбрасывается — иначе «быстрое обновление» откатывалось само', () => {
    expect(shouldResetOtaBundle('3.0.15', '3.0.14')).toBe(false);
    expect(shouldResetOtaBundle('v3.1.0', '3.0.14')).toBe(false);
  });

  it('4. устаревший OTA (равен APK или старше) сбрасывается на встроенный dist', () => {
    expect(shouldResetOtaBundle('3.0.14', '3.0.15')).toBe(true);
    expect(shouldResetOtaBundle('3.0.14', '3.0.14')).toBe(true);
    expect(shouldResetOtaBundle('3.0.9', '3.0.15')).toBe(true);
  });

  it('5. нечем сравнивать — не трогаем (пустые/нечисловые версии)', () => {
    expect(shouldResetOtaBundle('', '3.0.15')).toBe(false);
    expect(shouldResetOtaBundle('3.0.15', '')).toBe(false);
    expect(shouldResetOtaBundle('bundle-local', '3.0.15')).toBe(false);
  });
});

describe('LiveUpdate без нативного плагина', () => {
  it('6. getLiveBundleId → null, без thenable-rejection "LiveUpdate.then()"', async () => {
    // Старый код возвращал прокси из async-функции: Promise-ассимиляция звала
    // .then, и на старте APK появлялся unhandled rejection. Мок-прокси бросает
    // на .then — тест ловит возврат к старому поведению.
    livePlugin.getCurrentBundle.mockClear();
    await expect(getLiveBundleId()).resolves.toBeNull();
    expect(livePlugin.getCurrentBundle).toHaveBeenCalled();
  });
});

describe('APK SystemBars', () => {
  it('7. инъекция safe-area CSS отключена (иначе TypeError на старте WebView)', async () => {
    const { default: config } = await import('../../../capacitor.config');
    expect((config.plugins as Record<string, any>).SystemBars?.insetsHandling).toBe('disable');
  });
});
