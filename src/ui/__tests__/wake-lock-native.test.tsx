/**
 * wake-lock-native.test.tsx — экран не гаснет только в активной фазе APK/Windows.
 * В TG/web хук обязан быть полным no-op (без navigator.wakeLock не трогаем).
 * Windows desktop — через desktopSetWakeLock(true/false) с тем же жизненным циклом.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { resetAppPlatformCache } from '../../core/app-platform';

const desktopWakeLock = vi.hoisted(() => vi.fn(async (_active: boolean) => true));

vi.mock('../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, desktopSetWakeLock: desktopWakeLock };
});

import { useNativeWakeLock } from '../native/useWakeLock';

const Probe: React.FC<{ active: boolean }> = ({ active }) => {
  useNativeWakeLock(active);
  return null;
};

function setCapacitorNative() {
  (window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
  };
}

function setDesktopShell() {
  (window as unknown as { heDesktop?: unknown }).heDesktop = { isDesktop: true };
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

function setWakeLockMock() {
  const release = vi.fn(async () => {});
  const request = vi.fn(async () => ({ release }));
  (navigator as unknown as { wakeLock?: unknown }).wakeLock = { request };
  return { request, release };
}

beforeEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  Reflect.deleteProperty(document, 'visibilityState');
  resetAppPlatformCache();
  desktopWakeLock.mockReset();
  desktopWakeLock.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  Reflect.deleteProperty(document, 'visibilityState');
  resetAppPlatformCache();
  desktopWakeLock.mockReset();
});

describe('useNativeWakeLock', () => {
  it('web/TG: no-op даже при active (запроса нет)', async () => {
    const { request } = setWakeLockMock();
    render(<Probe active />);
    await new Promise((r) => setTimeout(r, 0));
    expect(request).not.toHaveBeenCalled();
    expect(desktopWakeLock).not.toHaveBeenCalled();
  });

  it('APK active: запрос есть, unmount отпускает', async () => {
    setCapacitorNative();
    resetAppPlatformCache();
    const { request, release } = setWakeLockMock();
    const { unmount } = render(<Probe active />);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(request).toHaveBeenCalledWith('screen');
    expect(desktopWakeLock).not.toHaveBeenCalled();
    unmount();
    expect(release).toHaveBeenCalled();
  });

  it('APK inactive: запроса нет', async () => {
    setCapacitorNative();
    resetAppPlatformCache();
    const { request } = setWakeLockMock();
    render(<Probe active={false} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(request).not.toHaveBeenCalled();
    expect(desktopWakeLock).not.toHaveBeenCalled();
  });

  it('desktop active: acquire true, unmount отпускает false', async () => {
    setDesktopShell();
    resetAppPlatformCache();
    const { unmount } = render(<Probe active />);
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledWith(true));
    expect(desktopWakeLock).toHaveBeenCalledTimes(1);
    unmount();
    await waitFor(() => expect(desktopWakeLock).toHaveBeenLastCalledWith(false));
    expect(desktopWakeLock.mock.calls.map((call) => call[0])).toEqual([true, false]);
  });

  it('desktop inactive: вызовов нет (включая cleanup)', async () => {
    setDesktopShell();
    resetAppPlatformCache();
    const { unmount } = render(<Probe active={false} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(desktopWakeLock).not.toHaveBeenCalled();
    unmount();
    await new Promise((r) => setTimeout(r, 0));
    expect(desktopWakeLock).not.toHaveBeenCalled();
  });

  it('desktop visibility: hidden отпускает, visible снова держит, unmount отпускает', async () => {
    setDesktopShell();
    resetAppPlatformCache();
    const { unmount } = render(<Probe active />);
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledWith(true));
    setVisibility('hidden');
    await waitFor(() => expect(desktopWakeLock).toHaveBeenLastCalledWith(false));
    setVisibility('visible');
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledTimes(3));
    expect(desktopWakeLock).toHaveBeenLastCalledWith(true);
    unmount();
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledTimes(4));
    expect(desktopWakeLock).toHaveBeenLastCalledWith(false);
    expect(desktopWakeLock.mock.calls.map((call) => call[0])).toEqual([true, false, true, false]);
  });

  it('desktop: отказ моста (false) не оставляет лишних вызовов при unmount', async () => {
    setDesktopShell();
    resetAppPlatformCache();
    desktopWakeLock.mockResolvedValue(false);
    const { unmount } = render(<Probe active />);
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledWith(true));
    unmount();
    await new Promise((r) => setTimeout(r, 0));
    expect(desktopWakeLock.mock.calls.map((call) => call[0])).toEqual([true]);
  });

  it('desktop: быстрые переключения active оставляют финальное состояние true', async () => {
    setDesktopShell();
    resetAppPlatformCache();
    let resolveFirst: ((ok: boolean) => void) | null = null;
    desktopWakeLock.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const { rerender, unmount } = render(<Probe active={false} />);
    rerender(<Probe active />);
    await waitFor(() => expect(desktopWakeLock).toHaveBeenCalledWith(true));
    rerender(<Probe active={false} />);
    rerender(<Probe active />);
    resolveFirst?.(true);
    await waitFor(() => expect(desktopWakeLock.mock.calls.at(-1)?.[0]).toBe(true));
    expect(desktopWakeLock.mock.calls.at(-1)?.[0]).toBe(true);
    unmount();
    await waitFor(() => expect(desktopWakeLock.mock.calls.at(-1)?.[0]).toBe(false));
  });
});
