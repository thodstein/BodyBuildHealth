/**
 * native-fab-web-water.test.tsx — F9: честная вода на web/TG и web-пилюля
 * офлайна.
 *
 * - web/TG: FAB пишет воду в канонический `he_water_log` (как дневник питания),
 *   не трогая мёртвую очередь виджета `he_widget_fallback_queue`;
 * - ошибка записи (квота) — ошибка без ложного успеха и откат ключа;
 * - APK: поведение прежнее — `queueWaterMl` в очередь виджета;
 * - WebOfflinePill: видна только офлайн, реагирует на online/offline.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';

vi.mock('../../core/widget-bridge', () => ({
  queueWaterMl: vi.fn(async () => 1),
}));

import { NativeFab } from '../native/NativeFab';
import { WebOfflinePill } from '../native/WebOfflinePill';
import { toastStore } from '../../core/toast';
import { localIsoDate } from '../../core/local-date';
import { queueWaterMl } from '../../core/widget-bridge';

const mockedQueueWater = queueWaterMl as unknown as {
  mockClear: () => void;
  mockResolvedValue: (value: number) => void;
  mockResolvedValueOnce: (value: number) => void;
  mock: { calls: unknown[][] };
};

async function resetPlatform() {
  const { resetAppPlatformCache } = await import('../../core/app-platform');
  resetAppPlatformCache();
}

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

let navigatorOnline = true;
function setNavigatorOnline(value: boolean) {
  navigatorOnline = value;
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    get: () => navigatorOnline,
  });
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  mockedQueueWater.mockClear();
  mockedQueueWater.mockResolvedValue(1);
  setNavigatorOnline(true);
  await resetPlatform();
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setNavigatorOnline(true);
  await resetPlatform();
});

function openFabAndClickWater(container: HTMLElement) {
  fireEvent.click(container.querySelector('.native-fab')!);
  fireEvent.click(container.querySelectorAll('.native-fab-mini')[0]);
}

describe('NativeFab — вода на web/TG (честный дневник воды)', () => {
  it('web: +250 пишется в he_water_log, а не в мёртвую очередь виджета', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const events: string[] = [];
    const onWater = () => events.push('water');
    window.addEventListener('he-water-updated', onWater);
    const today = localIsoDate();
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: '2000-01-01', amountMl: 1000 },
        { date: today, amountMl: 500 },
      ]),
    );

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(error).not.toHaveBeenCalled();
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as {
      date: string;
      amountMl: number;
    }[];
    expect(log.find((e) => e.date === today)?.amountMl).toBe(750);
    expect(log.find((e) => e.date === '2000-01-01')?.amountMl).toBe(1000);
    expect(localStorage.getItem('he_widget_fallback_queue')).toBeNull();
    expect(mockedQueueWater.mock.calls).toHaveLength(0);
    expect(events).toEqual(['water']);
    expect(String(success.mock.calls[0][0])).toContain('+250');
    expect(String(success.mock.calls[0][0])).toContain('дневник воды');
    window.removeEventListener('he-water-updated', onWater);
  });

  it('web: ошибка записи (квота) → ошибка без ложного успеха, прежний лог цел', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const today = localIsoDate();
    const prev = JSON.stringify([{ date: today, amountMl: 400 }]);
    localStorage.setItem('he_water_log', prev);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_water_log') throw new Error('QuotaExceededError');
    });

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(success).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_water_log')).toBe(prev);
    expect(localStorage.getItem('he_widget_fallback_queue')).toBeNull();
    setSpy.mockRestore();
  });

  it('web: старый одиночный объект he_water_log мигрирует в массив без потери мл', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.setItem('he_water_log', JSON.stringify({ date: today, amountMl: 100 }));

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as unknown;
    expect(Array.isArray(log)).toBe(true);
    expect((log as { date: string; amountMl: number }[])[0]).toMatchObject({ date: today, amountMl: 350 });
  });

  it('web: битый JSON he_water_log → сырьё в he_water_log_damaged, лог начинается заново', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const today = localIsoDate();
    const raw = '{"date":"битый",';
    localStorage.setItem('he_water_log', raw);

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(error).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_water_log_damaged')).toBe(raw);
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(Array.isArray(log)).toBe(true);
    expect(log).toEqual([{ date: today, amountMl: 250 }]);
  });

  it('web: сбой сохранения he_water_log_damaged (квота) не блокирует новую запись воды', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const today = localIsoDate();
    localStorage.setItem('he_water_log', 'not-json');
    const origSetItem = localStorage.setItem.bind(localStorage);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_water_log_damaged') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(error).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_water_log_damaged')).toBeNull();
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]') as { date: string; amountMl: number }[];
    expect(log).toEqual([{ date: today, amountMl: 250 }]);
    setSpy.mockRestore();
  });

  it('APK: вода уходит в очередь виджета (queueWaterMl), he_water_log не трогается', async () => {
    setCapacitorNative();
    await resetPlatform();
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(mockedQueueWater.mock.calls).toHaveLength(1));
    expect(mockedQueueWater.mock.calls[0][0]).toBe(250);
    expect(success).toHaveBeenCalledTimes(1);
    expect(String(success.mock.calls[0][0])).toContain('Главную');
    expect(error).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_water_log')).toBeNull();
  });

  it('APK: отказ очереди (-1) — ошибка, а не успех', async () => {
    setCapacitorNative();
    await resetPlatform();
    mockedQueueWater.mockResolvedValueOnce(-1);
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});

    const { container } = render(<NativeFab />);
    openFabAndClickWater(container);

    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(success).not.toHaveBeenCalled();
  });
});

describe('WebOfflinePill — честный офлайн-индикатор web/PWA', () => {
  it('живой регион всегда в DOM: online скрыт, offline → текст в том же узле, online → снова скрыт', () => {
    const { container } = render(<WebOfflinePill />);
    const region = container.querySelector('[data-web-offline]') as HTMLElement | null;
    expect(region).not.toBeNull();
    expect(region?.getAttribute('data-web-offline')).toBe('0');
    expect(region?.getAttribute('role')).toBe('status');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-atomic')).toBe('true');
    expect(region?.textContent).toBe('');
    expect(region?.style.visibility).toBe('hidden');
    // z-index выше дока (100), но ниже модалок/PVE (1000), чтобы не перекрывать их.
    const z = parseInt(region!.style.zIndex, 10);
    expect(z).toBe(900);
    expect(z).toBeGreaterThan(100);
    expect(z).toBeLessThan(1000);

    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(container.querySelector('[data-web-offline]')).toBe(region);
    expect(region?.getAttribute('data-web-offline')).toBe('1');
    expect(region?.style.visibility).toBe('visible');
    expect(region?.textContent).toContain('Нет сети — данные сохраняются локально');
    expect(parseInt(region?.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    expect(region?.getAttribute('title')).toContain('Синхронизация с облаком');
    expect(region?.style.pointerEvents).toBe('auto');

    act(() => {
      setNavigatorOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(container.querySelector('[data-web-offline]')).toBe(region);
    expect(region?.getAttribute('data-web-offline')).toBe('0');
    expect(region?.textContent).toBe('');
    expect(region?.style.visibility).toBe('hidden');
  });

  it('загружено сразу офлайн (navigator.onLine=false) — пилюля видна с первого рендера', () => {
    setNavigatorOnline(false);
    const { container } = render(<WebOfflinePill />);
    const region = container.querySelector('[data-web-offline]') as HTMLElement | null;
    expect(region?.getAttribute('data-web-offline')).toBe('1');
    expect(region?.textContent).toContain('Нет сети');
    expect(region?.style.visibility).toBe('visible');
  });

  it('возврат фокуса перепроверяет сеть, даже если событие offline пропущено', () => {
    const { container } = render(<WebOfflinePill />);
    const region = container.querySelector('[data-web-offline]') as HTMLElement | null;
    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event('focus'));
    });
    expect(region?.getAttribute('data-web-offline')).toBe('1');
    expect(region?.textContent).toContain('Нет сети');
  });

  it('App монтирует WebOfflinePill только вне APK и сохраняет маркеры оболочки', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf-8');
    expect(src).toContain('!isNativeApp() && !appLocked && initialized && <WebOfflinePill />');
    expect(src).toContain('<NativeOfflinePill');
    // UI-W1: глобальный FAB заменён на Quick Sheet «＋» в доке (AppOverlays) —
    // маркер осознанно перенастроен с <NativeFab на <AppOverlays.
    expect(src).toContain('<AppOverlays');
    expect(src).toContain('<AppDock');
    expect(src).toContain('<AppContextBar');
  });
});
