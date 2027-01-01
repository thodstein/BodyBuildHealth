/**
 * native-chrome.test.ts — A-05: initNativeChrome использует SystemBars.setStyle
 * для обеих панелей (стиль иконок по теме), legacy StatusBar — только фолбэк
 * стиля и цвета плашки на Android < 15 / iOS, дефолтный цвет — --bg v2.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  setStyle: vi.fn(async () => {}),
  statusSetStyle: vi.fn(async () => {}),
  setBackgroundColor: vi.fn(async () => {}),
  getInfo: vi.fn(async () => ({ platform: 'android', osVersion: '16' })),
  hide: vi.fn(async () => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  SystemBars: { setStyle: mocks.setStyle },
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT', Default: 'DEFAULT' },
}));
vi.mock('@capacitor/status-bar', () => ({
  StatusBar: { setStyle: mocks.statusSetStyle, setBackgroundColor: mocks.setBackgroundColor },
  Style: { Dark: 'DARK', Light: 'LIGHT', Default: 'DEFAULT' },
}));
vi.mock('@capacitor/device', () => ({ Device: { getInfo: mocks.getInfo } }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: { hide: mocks.hide } }));

import { initNativeChrome } from '../native-bridge';

describe('initNativeChrome (A-05)', () => {
  beforeEach(() => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    mocks.setStyle.mockReset().mockResolvedValue(undefined);
    mocks.statusSetStyle.mockReset().mockResolvedValue(undefined);
    mocks.setBackgroundColor.mockReset().mockResolvedValue(undefined);
    mocks.getInfo.mockReset().mockResolvedValue({ platform: 'android', osVersion: '16' });
    mocks.hide.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  });

  it('дефолт (холодный старт dark): SystemBars DARK + #0b0d11, сплэш скрыт', async () => {
    await initNativeChrome();
    expect(mocks.setStyle).toHaveBeenCalledWith({ style: 'DARK' });
    // Android 16: legacy setBackgroundColor не зовём (на API 35+ no-op).
    expect(mocks.setBackgroundColor).not.toHaveBeenCalled();
    expect(mocks.statusSetStyle).not.toHaveBeenCalled();
    expect(mocks.hide).toHaveBeenCalledTimes(1);
  });

  it('light-тема: SystemBars LIGHT (тёмные иконки обеих панелей), фон #f3f1ec', async () => {
    await initNativeChrome('#f3f1ec', 'light');
    expect(mocks.setStyle).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(mocks.setBackgroundColor).not.toHaveBeenCalled();
  });

  it('Android 14: legacy-цвет плашки зовётся, но стиль — всё равно SystemBars', async () => {
    mocks.getInfo.mockResolvedValue({ platform: 'android', osVersion: '14' });
    await initNativeChrome('#0b0d11', 'dark');
    expect(mocks.setStyle).toHaveBeenCalledWith({ style: 'DARK' });
    expect(mocks.statusSetStyle).not.toHaveBeenCalled();
    expect(mocks.setBackgroundColor).toHaveBeenCalledWith({ color: '#0b0d11' });
  });

  it('iOS: цвет плашки legacy StatusBar применяется', async () => {
    mocks.getInfo.mockResolvedValue({ platform: 'ios', osVersion: '18.0' });
    await initNativeChrome('#000000', 'dark');
    expect(mocks.setStyle).toHaveBeenCalledWith({ style: 'DARK' });
    expect(mocks.setBackgroundColor).toHaveBeenCalledWith({ color: '#000000' });
  });

  it('старое ядро без SystemBars: фолбэк на StatusBar.setStyle (Style.Light/Dark)', async () => {
    mocks.setStyle.mockRejectedValue(new Error('SystemBars unavailable'));
    mocks.getInfo.mockResolvedValue({ platform: 'android', osVersion: '14' });
    await initNativeChrome('#f3f1ec', 'light');
    expect(mocks.statusSetStyle).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(mocks.setBackgroundColor).toHaveBeenCalledWith({ color: '#f3f1ec' });
    mocks.statusSetStyle.mockClear();
    await initNativeChrome('#0b0d11', 'dark');
    expect(mocks.statusSetStyle).toHaveBeenCalledWith({ style: 'DARK' });
  });

  it('вне native — no-op (TG/web не трогаются)', async () => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    await initNativeChrome('#f3f1ec', 'light');
    expect(mocks.setStyle).not.toHaveBeenCalled();
    expect(mocks.setBackgroundColor).not.toHaveBeenCalled();
    expect(mocks.hide).not.toHaveBeenCalled();
  });
});
