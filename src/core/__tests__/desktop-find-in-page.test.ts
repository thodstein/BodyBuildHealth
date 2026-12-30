/**
 * desktop-find-in-page.test.ts — обёртки поиска по странице (Ctrl+F) в window.heDesktop.
 * Гарантии: без моста возвращают null/false; с мостом валидируют текст и действие,
 * пробрасывают аргументы и не выпускают ошибки IPC наружу.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { desktopFindInPage, desktopStopFindInPage } from '../desktop-bridge';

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
    findInPage: vi.fn(async () => ({ matches: 3, activeMatchOrdinal: 1 })),
    stopFindInPage: vi.fn(async () => true),
    ...overrides,
  };
  (window as unknown as { heDesktop?: unknown }).heDesktop = api;
  return api;
}

describe('desktop-bridge: поиск по странице (findInPage)', () => {
  beforeEach(clearDesktopApi);
  afterEach(clearDesktopApi);

  it('1. без моста возвращает null/false', async () => {
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    await expect(desktopStopFindInPage()).resolves.toBe(false);
    installDesktopApi({ findInPage: undefined, stopFindInPage: undefined });
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    await expect(desktopStopFindInPage('keepSelection')).resolves.toBe(false);
  });

  it('2. с мостом пробрасывает текст и опции, возвращает результат', async () => {
    const api = installDesktopApi();
    await expect(desktopFindInPage('  жим  ')).resolves.toEqual({ matches: 3, activeMatchOrdinal: 1 });
    expect(api.findInPage).toHaveBeenCalledWith('жим', { forward: true, findNext: false });

    await expect(desktopFindInPage('жим', { forward: false, findNext: true })).resolves.toEqual({
      matches: 3,
      activeMatchOrdinal: 1,
    });
    expect(api.findInPage).toHaveBeenLastCalledWith('жим', { forward: false, findNext: true });

    await desktopFindInPage('тяга', { findNext: true });
    expect(api.findInPage).toHaveBeenLastCalledWith('тяга', { forward: true, findNext: true });
  });

  it('3. пустой/слишком длинный текст не уходит в мост', async () => {
    const api = installDesktopApi();
    await expect(desktopFindInPage('')).resolves.toBeNull();
    await expect(desktopFindInPage('   ')).resolves.toBeNull();
    await expect(desktopFindInPage('x'.repeat(201))).resolves.toBeNull();
    await expect(desktopFindInPage(undefined as unknown as string)).resolves.toBeNull();
    expect(api.findInPage).not.toHaveBeenCalled();
  });

  it('4. некорректный ответ/ошибка IPC дают null', async () => {
    const findInPage = vi.fn(async (): Promise<{ matches: number; activeMatchOrdinal: number } | null> => ({
      matches: 3,
      activeMatchOrdinal: 1,
    }));
    installDesktopApi({ findInPage });
    findInPage.mockResolvedValueOnce(null);
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    findInPage.mockResolvedValueOnce({ matches: Number.NaN, activeMatchOrdinal: 1 });
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    findInPage.mockResolvedValueOnce({ matches: -1, activeMatchOrdinal: 1 });
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    findInPage.mockResolvedValueOnce({ matches: 2, activeMatchOrdinal: -3 });
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
    findInPage.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopFindInPage('жим')).resolves.toBeNull();
  });

  it('5. stopFindInPage: действие по умолчанию, допустимые действия и откат к clearSelection', async () => {
    const api = installDesktopApi();
    await expect(desktopStopFindInPage()).resolves.toBe(true);
    expect(api.stopFindInPage).toHaveBeenLastCalledWith('clearSelection');

    await expect(desktopStopFindInPage('keepSelection')).resolves.toBe(true);
    expect(api.stopFindInPage).toHaveBeenLastCalledWith('keepSelection');

    await expect(desktopStopFindInPage('activateSelection')).resolves.toBe(true);
    expect(api.stopFindInPage).toHaveBeenLastCalledWith('activateSelection');

    await expect(desktopStopFindInPage('bogus' as 'clearSelection')).resolves.toBe(true);
    expect(api.stopFindInPage).toHaveBeenLastCalledWith('clearSelection');
  });

  it('6. stopFindInPage: false при отказе/ошибке IPC', async () => {
    const api = installDesktopApi({ stopFindInPage: vi.fn(async () => true) });
    api.stopFindInPage.mockResolvedValueOnce(false);
    await expect(desktopStopFindInPage()).resolves.toBe(false);
    api.stopFindInPage.mockResolvedValueOnce('yes' as unknown as boolean);
    await expect(desktopStopFindInPage()).resolves.toBe(false);
    api.stopFindInPage.mockRejectedValueOnce(new Error('ipc'));
    await expect(desktopStopFindInPage('keepSelection')).resolves.toBe(false);
  });
});
