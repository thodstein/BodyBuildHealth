/**
 * native-fab-water-fail.test.tsx — вода из FAB при отказе native-очереди.
 *
 * `queueWaterMl` возвращает -1, когда плагин ответил `ok:false` (полный диск/
 * ошибка записи). FAB не имеет права показывать «+250 мл — уйдёт на Главную».
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

vi.mock('../../core/widget-bridge', () => ({
  queueWaterMl: vi.fn(async () => -1),
}));

import { NativeFab } from '../native/NativeFab';
import { toastStore } from '../../core/toast';

describe('NativeFab: отказ очереди воды', () => {
  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    const { resetAppPlatformCache } = await import('../../core/app-platform');
    resetAppPlatformCache();
  });

  it('ok:false (-1) на APK — ошибка, а не «вода добавлена»', async () => {
    // Путь очереди виджета — только нативный (APK); на web вода идёт в he_water_log.
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    const { resetAppPlatformCache } = await import('../../core/app-platform');
    resetAppPlatformCache();
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const { container } = render(<NativeFab />);

    fireEvent.click(container.querySelector('.native-fab')!);
    fireEvent.click(container.querySelectorAll('.native-fab-mini')[0]);

    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(success).not.toHaveBeenCalled();
  });
});
