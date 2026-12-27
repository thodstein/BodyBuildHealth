/**
 * desktop-bridge.test.ts — обёртка над window.heDesktop (Windows-версия).
 * Гарантии: без моста все функции безопасно возвращают null/false; с мостом
 * аргументы доходят как есть, ошибки IPC не вылетают наружу.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  desktopCancelNotifications,
  desktopGetInfo,
  desktopInfoSync,
  desktopNotify,
  desktopOnCheckUpdates,
  desktopOnToggleNav,
  desktopOnUpdateProgress,
  desktopPrintHtml,
  desktopSaveBinaryFile,
  desktopSaveTextFile,
  desktopScheduleNotification,
  desktopScheduleRecurringNotification,
  getDesktopApi,
  hasDesktopApi,
  isDesktopShell,
} from '../desktop-bridge';

function clearDesktopApi() {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
}

function installDesktopApi(overrides: Record<string, unknown> = {}) {
  const api = {
    isDesktop: true,
    platform: 'win32',
    arch: 'x64',
    version: '3.0.54',
    versions: { electron: '45.8.2', chrome: '142.0.0.0' },
    getInfo: vi.fn(async () => ({
      version: '3.0.54',
      name: 'Health Engine',
      platform: 'win32',
      arch: 'x64',
      osVersion: '10.0.19045',
      electron: '45.8.2',
      chrome: '142.0.0.0',
      isPackaged: true,
      userData: 'C:/data',
    })),
    saveTextFile: vi.fn(async () => ({ saved: true, path: 'C:/out/a.txt' })),
    saveBinaryFile: vi.fn(async () => ({ saved: true, path: 'C:/out/a.png' })),
    writeAppDataFile: vi.fn(async () => true),
    readAppDataFile: vi.fn(async () => '{"ok":true}'),
    notify: vi.fn(async () => true),
    scheduleNotification: vi.fn(async () => true),
    scheduleRecurringNotification: vi.fn(async () => true),
    cancelNotifications: vi.fn(async () => true),
    printHtml: vi.fn(async () => ({ printed: true })),
    openExternal: vi.fn(async () => true),
    openDataFolder: vi.fn(async () => true),
    downloadAndInstallUpdate: vi.fn(async () => ({ ok: true, path: 'C:/tmp/setup.exe' })),
    onUpdateProgress: vi.fn(() => vi.fn()),
    onCheckUpdates: vi.fn(() => vi.fn()),
    onToggleNav: vi.fn(() => vi.fn()),
    ...overrides,
  };
  (window as unknown as { heDesktop?: unknown }).heDesktop = api;
  return api;
}

describe('desktop-bridge без моста (web/APK/iOS)', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('1. мост не определяется, функции безопасно возвращают пустые значения', async () => {
    expect(hasDesktopApi()).toBe(false);
    expect(isDesktopShell()).toBe(false);
    expect(getDesktopApi()).toBeNull();
    expect(desktopInfoSync()).toBeNull();
    expect(await desktopGetInfo()).toBeNull();
    expect(await desktopNotify('t', 'b')).toBe(false);
    expect(await desktopScheduleNotification(1, 't', 'b', Date.now() + 1000)).toBe(false);
    expect(
      await desktopScheduleRecurringNotification({ id: 1, title: 't', body: 'b', repeat: 'daily', hour: 9, minute: 0 }),
    ).toBe(false);
    expect(await desktopCancelNotifications([1])).toBe(false);
    expect(await desktopSaveTextFile('a.txt', 'x')).toEqual({ saved: false, error: 'desktop-bridge-unavailable' });
    expect(await desktopSaveBinaryFile('a.png', 'AA==')).toEqual({ saved: false, error: 'desktop-bridge-unavailable' });
    expect(await desktopPrintHtml('<p>x</p>')).toEqual({ printed: false, error: 'desktop-bridge-unavailable' });
    expect(desktopOnUpdateProgress(() => {})()).toBeUndefined();
    expect(desktopOnCheckUpdates(() => {})()).toBeUndefined();
    expect(desktopOnToggleNav(() => {})()).toBeUndefined();
  });
});

describe('desktop-bridge с мостом', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('2. info синхронно/асинхронно', async () => {
    installDesktopApi();
    expect(hasDesktopApi()).toBe(true);
    expect(isDesktopShell()).toBe(true);
    expect(desktopInfoSync()).toEqual({
      version: '3.0.54',
      platform: 'win32',
      arch: 'x64',
      electron: '45.8.2',
      chrome: '142.0.0.0',
    });
    const info = await desktopGetInfo();
    expect(info?.version).toBe('3.0.54');
    expect(info?.osVersion).toBe('10.0.19045');
  });

  it('3. файлы/уведомления/печать прокидывают аргументы', async () => {
    const api = installDesktopApi();
    expect(await desktopSaveTextFile('отчёт.csv', 'a;b')).toEqual({ saved: true, path: 'C:/out/a.txt' });
    expect(api.saveTextFile).toHaveBeenCalledWith('отчёт.csv', 'a;b');
    expect(await desktopSaveBinaryFile('chart.png', 'AQID')).toEqual({ saved: true, path: 'C:/out/a.png' });
    expect(api.saveBinaryFile).toHaveBeenCalledWith('chart.png', 'AQID');
    expect(await desktopNotify('Заголовок', 'Текст')).toBe(true);
    expect(api.notify).toHaveBeenCalledWith('Заголовок', 'Текст');
    expect(await desktopPrintHtml('<b>report</b>')).toEqual({ printed: true });
    expect(api.printHtml).toHaveBeenCalledWith('<b>report</b>');
  });

  it('4. планировщик: разовые, повторяющиеся и отмена', async () => {
    const api = installDesktopApi();
    expect(await desktopScheduleNotification(7, 't', 'b', 123456)).toBe(true);
    expect(api.scheduleNotification).toHaveBeenCalledWith(7, 't', 'b', 123456);
    const spec = { id: 8, title: 't', body: 'b', repeat: 'weekly' as const, hour: 9, minute: 30, weekday: 2 };
    expect(await desktopScheduleRecurringNotification(spec)).toBe(true);
    expect(api.scheduleRecurringNotification).toHaveBeenCalledWith(spec);
    expect(await desktopCancelNotifications([7, 8])).toBe(true);
    expect(api.cancelNotifications).toHaveBeenCalledWith([7, 8]);
  });

  it('5. ошибки/отказы IPC превращаются в безопасный результат', async () => {
    installDesktopApi({
      notify: vi.fn(async () => {
        throw new Error('ipc failed');
      }),
      saveTextFile: vi.fn(async () => {
        throw new Error('disk full');
      }),
      scheduleNotification: vi.fn(async () => {
        throw new Error('bad');
      }),
    });
    expect(await desktopNotify('t', 'b')).toBe(false);
    expect(await desktopSaveTextFile('a.txt', 'x')).toEqual({ saved: false, error: 'disk full' });
    expect(await desktopScheduleNotification(1, 't', 'b', 2)).toBe(false);
  });

  it('6. подписки на прогресс обновления и меню возвращают unsubscribe', () => {
    const offProgress = vi.fn();
    const offCheck = vi.fn();
    const offNav = vi.fn();
    const api = installDesktopApi({
      onUpdateProgress: vi.fn(() => offProgress),
      onCheckUpdates: vi.fn(() => offCheck),
      onToggleNav: vi.fn(() => offNav),
    });
    const progressCb = vi.fn();
    const checkCb = vi.fn();
    const navCb = vi.fn();
    const off1 = desktopOnUpdateProgress(progressCb);
    const off2 = desktopOnCheckUpdates(checkCb);
    const off3 = desktopOnToggleNav(navCb);
    expect(api.onUpdateProgress).toHaveBeenCalledWith(progressCb);
    expect(api.onCheckUpdates).toHaveBeenCalledWith(checkCb);
    expect(api.onToggleNav).toHaveBeenCalledWith(navCb);
    off1();
    off2();
    off3();
    expect(offProgress).toHaveBeenCalledTimes(1);
    expect(offCheck).toHaveBeenCalledTimes(1);
    expect(offNav).toHaveBeenCalledTimes(1);
  });
});
