/**
 * desktop-update-banner.test.tsx — баннер обновлений Windows-версии.
 * Поток: desktop-платформа → desktop-мост → версия/фид → windowsUrl →
 * скачивание через main-процесс → статус установщика. Вне desktop — null.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../core/app-platform', () => ({
  getAppPlatform: vi.fn(() => 'desktop'),
}));
vi.mock('../../core/app-updater', () => ({
  fetchLatestRelease: vi.fn(async () => ({
    version: '9.9.9',
    apkUrl: '',
    windowsUrl: 'https://example.com/HealthEngine-Setup-9.9.9-windows-x64.exe',
    bundleUrl: null,
    notes: '',
  })),
  isNewerVersion: vi.fn(() => true),
  readUpdateState: vi.fn(() => ({ skippedVersion: '' })),
  shouldCheckNow: vi.fn(() => true),
  writeUpdateState: vi.fn(),
  UPDATE_CHECK_EVENT: 'he:check-updates',
}));
vi.mock('../../core/desktop-bridge', () => ({
  getDesktopApi: vi.fn(() => ({ isDesktop: true })),
  desktopGetInfo: vi.fn(async () => ({ version: '1.0.0' })),
  desktopInfoSync: vi.fn(() => ({ version: '1.0.0' })),
  desktopDownloadAndInstallUpdate: vi.fn(async () => ({ ok: true, path: 'C:/tmp/setup.exe' })),
  desktopOnUpdateProgress: vi.fn(() => () => {}),
  desktopOnCheckUpdates: vi.fn(() => () => {}),
}));
vi.mock('../../core/toast', () => ({
  toastStore: { success: vi.fn(), error: vi.fn() },
}));

import { getAppPlatform } from '../../core/app-platform';
import * as updater from '../../core/app-updater';
import * as desktop from '../../core/desktop-bridge';
import { DesktopUpdateBanner } from '../native/DesktopUpdateBanner';

const mockedPlatform = vi.mocked(getAppPlatform);
const mockedUpdater = vi.mocked(updater);
const mockedDesktop = vi.mocked(desktop);

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'language', { value: 'ru-RU', configurable: true });
  mockedPlatform.mockReturnValue('desktop');
  mockedDesktop.getDesktopApi.mockReturnValue({ isDesktop: true } as never);
  mockedDesktop.desktopGetInfo.mockResolvedValue({ version: '1.0.0' } as never);
  mockedDesktop.desktopInfoSync.mockReturnValue({ version: '1.0.0' } as never);
  mockedDesktop.desktopDownloadAndInstallUpdate.mockResolvedValue({ ok: true, path: 'C:/tmp/setup.exe' } as never);
  mockedUpdater.fetchLatestRelease.mockResolvedValue({
    version: '9.9.9',
    apkUrl: '',
    windowsUrl: 'https://example.com/HealthEngine-Setup-9.9.9-windows-x64.exe',
    bundleUrl: null,
    notes: '',
  });
  mockedUpdater.isNewerVersion.mockReturnValue(true);
  mockedUpdater.readUpdateState.mockReturnValue({ lastCheck: 0, skippedVersion: '', lastResult: '' });
  mockedUpdater.shouldCheckNow.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
});

describe('DesktopUpdateBanner', () => {
  it('1. desktop + новая версия с windowsUrl → баннер и кнопка установки', async () => {
    render(<DesktopUpdateBanner />);
    expect(await screen.findByText(/9\.9\.9/)).not.toBeNull();
    const card = screen.getByTestId('desktop-update');
    expect(card.getAttribute('aria-label')).toBe('desktop-update');
    const installBtn = screen.getByRole('button', { name: 'Скачать и установить' });
    fireEvent.click(installBtn);
    await waitFor(() =>
      expect(mockedDesktop.desktopDownloadAndInstallUpdate).toHaveBeenCalledWith(
        'https://example.com/HealthEngine-Setup-9.9.9-windows-x64.exe',
      ),
    );
    expect(await screen.findByText(/Установщик запущен/)).not.toBeNull();
  });

  it('2. без windowsUrl (только APK) → баннер не показывается', async () => {
    mockedUpdater.fetchLatestRelease.mockResolvedValue({
      version: '9.9.9',
      apkUrl: 'https://example.com/app.apk',
      bundleUrl: null,
      notes: '',
    });
    render(<DesktopUpdateBanner />);
    await waitFor(() => expect(mockedUpdater.fetchLatestRelease).toHaveBeenCalled());
    expect(screen.queryByTestId('desktop-update')).toBeNull();
  });

  it('3. «Пропустить версию» пишет skippedVersion и скрывает баннер', async () => {
    render(<DesktopUpdateBanner />);
    await screen.findByText(/9\.9\.9/);
    fireEvent.click(screen.getByRole('button', { name: 'Пропустить версию' }));
    expect(mockedUpdater.writeUpdateState).toHaveBeenCalledWith({ skippedVersion: '9.9.9' });
    expect(screen.queryByTestId('desktop-update')).toBeNull();
  });

  it('4. ошибка скачивания → экран ошибки с повтором', async () => {
    mockedDesktop.desktopDownloadAndInstallUpdate.mockResolvedValue({
      ok: false,
      error: 'нет сети',
    } as never);
    render(<DesktopUpdateBanner />);
    await screen.findByText(/9\.9\.9/);
    fireEvent.click(screen.getByRole('button', { name: 'Скачать и установить' }));
    expect(await screen.findByText(/нет сети/)).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Повторить' })).not.toBeNull();
  });

  it('5. ручная проверка из меню/настроек форсирует проверку вне суточного окна', async () => {
    mockedUpdater.shouldCheckNow.mockReturnValue(false);
    render(<DesktopUpdateBanner />);
    await waitFor(() => expect(mockedDesktop.desktopGetInfo).not.toHaveBeenCalled());
    const menuCb = mockedDesktop.desktopOnCheckUpdates.mock.calls.at(-1)?.[0] as (() => void) | undefined;
    expect(typeof menuCb).toBe('function');
    menuCb?.();
    expect(await screen.findByText(/9\.9\.9/)).not.toBeNull();
  });

  it('6. вне desktop (web/APK) → null', () => {
    mockedPlatform.mockReturnValue('web');
    const { container } = render(<DesktopUpdateBanner />);
    expect(container.querySelector('[data-testid="desktop-update"]')).toBeNull();
    expect(mockedUpdater.fetchLatestRelease).not.toHaveBeenCalled();
  });
});
