/**
 * desktop-update-banner.test.tsx — баннер автообновления Windows-версии.
 * Источник статуса — main-процесс через desktop-мост: подписка на
 * desktopOnUpdateStatus + начальный desktopGetUpdateState(). Вне desktop или
 * без моста баннер не рендерится и не подписывается.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('../../core/app-platform', () => ({
  getAppPlatform: vi.fn(() => 'desktop'),
}));
vi.mock('../../core/desktop-bridge', () => ({
  getDesktopApi: vi.fn(() => ({ isDesktop: true })),
  desktopGetInfo: vi.fn(async () => ({ version: '1.0.0' })),
  desktopInfoSync: vi.fn(() => ({ version: '1.0.0' })),
  desktopGetUpdateState: vi.fn(async () => null),
  desktopCheckUpdate: vi.fn(async () => null),
  desktopInstallUpdate: vi.fn(async () => ({ ok: true })),
  desktopOnUpdateStatus: vi.fn(() => () => {}),
}));

import { getAppPlatform } from '../../core/app-platform';
import * as desktop from '../../core/desktop-bridge';
import type { DesktopUpdateStatus } from '../../core/desktop-bridge';
import { DesktopUpdateBanner } from '../native/DesktopUpdateBanner';

const mockedPlatform = vi.mocked(getAppPlatform);
const mockedDesktop = vi.mocked(desktop);

function makeStatus(overrides: Partial<DesktopUpdateStatus> = {}): DesktopUpdateStatus {
  return {
    phase: 'available',
    currentVersion: '3.0.0',
    latestVersion: '3.1.0',
    percent: 0,
    receivedBytes: 0,
    totalBytes: 100,
    error: '',
    errorCode: '',
    releaseNotes: '',
    publishedAt: '',
    checkedAt: 1_700_000_000_000,
    readyAt: 0,
    installerName: 'HealthEngine-Setup-3.1.0.exe',
    checksumVerified: true,
    signatureStatus: '',
    canRestart: false,
    mandatory: true,
    ...overrides,
  };
}

let emit: (status: DesktopUpdateStatus) => void = () => {};
let unsubscribe: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  emit = () => {};
  unsubscribe = vi.fn();
  Object.defineProperty(navigator, 'language', { value: 'ru-RU', configurable: true });
  mockedPlatform.mockReturnValue('desktop');
  mockedDesktop.getDesktopApi.mockReturnValue({ isDesktop: true } as never);
  mockedDesktop.desktopGetUpdateState.mockResolvedValue(null);
  mockedDesktop.desktopCheckUpdate.mockResolvedValue(null);
  mockedDesktop.desktopInstallUpdate.mockResolvedValue({ ok: true });
  mockedDesktop.desktopOnUpdateStatus.mockImplementation((callback) => {
    emit = callback as (status: DesktopUpdateStatus) => void;
    return unsubscribe;
  });
});

afterEach(() => {
  cleanup();
});

describe('DesktopUpdateBanner', () => {
  it('1. скрыт на web и без desktop-моста, мост не вызывается', () => {
    mockedPlatform.mockReturnValue('web');
    const first = render(<DesktopUpdateBanner />);
    expect(first.container.querySelector('[data-testid="desktop-update"]')).toBeNull();
    expect(mockedDesktop.desktopOnUpdateStatus).not.toHaveBeenCalled();
    expect(mockedDesktop.desktopGetUpdateState).not.toHaveBeenCalled();
    first.unmount();

    mockedPlatform.mockReturnValue('desktop');
    mockedDesktop.getDesktopApi.mockReturnValue(null);
    const second = render(<DesktopUpdateBanner />);
    expect(second.container.querySelector('[data-testid="desktop-update"]')).toBeNull();
    expect(mockedDesktop.desktopOnUpdateStatus).not.toHaveBeenCalled();
    expect(mockedDesktop.desktopGetUpdateState).not.toHaveBeenCalled();
  });

  it('2. скрыт для idle/checking/up-to-date, той же версии и ошибки без latestVersion', async () => {
    render(<DesktopUpdateBanner />);
    await waitFor(() => expect(mockedDesktop.desktopGetUpdateState).toHaveBeenCalledTimes(1));

    act(() => emit(makeStatus({ phase: 'idle', latestVersion: '3.1.0' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    act(() => emit(makeStatus({ phase: 'checking', latestVersion: '3.1.0' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    act(() => emit(makeStatus({ phase: 'up-to-date', currentVersion: '3.0.0', latestVersion: '3.0.0' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    act(() => emit(makeStatus({ phase: 'available', currentVersion: '3.0.0', latestVersion: '3.0.0' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    act(() => emit(makeStatus({ phase: 'error', errorCode: 'network', error: 'offline', latestVersion: '' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();
  });

  it('3. available/downloading: заголовок, прогресс 42% и нет «Позже»/«Пропустить версию»', () => {
    render(<DesktopUpdateBanner />);
    act(() => emit(makeStatus({ phase: 'available' })));
    expect(screen.getByText('Доступно обновление 3.1.0')).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Позже|Пропустить версию/)).toBeNull();

    act(() => emit(makeStatus({ phase: 'downloading', percent: 0.42 })));
    expect(screen.getByText('Скачиваем обновление 3.1.0')).not.toBeNull();
    expect(screen.getByText('Скачивание установщика… 42%')).not.toBeNull();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('42');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Позже|Пропустить версию/)).toBeNull();
  });

  it('4. verifying: индетерминированный текст без прогрессбара', () => {
    render(<DesktopUpdateBanner />);
    act(() => emit(makeStatus({ phase: 'verifying', percent: 0.7 })));
    expect(screen.getByText('Проверяем обновление 3.1.0')).not.toBeNull();
    expect(screen.getByText('Проверяем целостность и подпись установщика…')).not.toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('5. ready (valid): подпись проверена, перезапуск вызывает desktopInstallUpdate; ошибка запуска — inline', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', percent: 1, signatureStatus: 'valid', checksumVerified: true, canRestart: true }),
    );
    render(<DesktopUpdateBanner />);
    expect(await screen.findByText('Обновление 3.1.0 готово к установке')).not.toBeNull();
    expect(screen.getByText('Подпись установщика проверена')).not.toBeNull();

    const restart = screen.getByRole('button', { name: 'Перезапустить и обновить' });
    fireEvent.click(restart);
    await waitFor(() => expect(mockedDesktop.desktopInstallUpdate).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Перезапустить и обновить' }).hasAttribute('disabled')).toBe(false),
    );
    expect(screen.queryByRole('alert')).toBeNull();

    mockedDesktop.desktopInstallUpdate.mockResolvedValue({
      ok: false,
      error: 'нет прав на запуск установщика',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Перезапустить и обновить' }));
    expect(await screen.findByText('нет прав на запуск установщика')).not.toBeNull();
    expect(screen.getByRole('alert')).not.toBeNull();
  });

  it('6. ready (unsigned/unknown): предупреждение SmartScreen и неизвестная подпись', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', signatureStatus: 'unsigned', checksumVerified: true }),
    );
    render(<DesktopUpdateBanner />);
    expect(
      await screen.findByText('Контрольная сумма проверена · установщик без подписи (SmartScreen может предупредить)'),
    ).not.toBeNull();
    expect(screen.queryByText('Подпись установщика проверена')).toBeNull();

    act(() => emit(makeStatus({ phase: 'ready', signatureStatus: 'unknown', checksumVerified: true })));
    expect(screen.getByText('Контрольная сумма проверена · подпись проверить не удалось')).not.toBeNull();
  });

  it('7. error (network): переведённый текст, «Повторить» вызывает desktopCheckUpdate и обновляет состояние', async () => {
    render(<DesktopUpdateBanner />);
    act(() =>
      emit(
        makeStatus({
          phase: 'error',
          errorCode: 'network',
          error: 'getaddrinfo ENOTFOUND',
          latestVersion: '3.1.0',
          canRestart: false,
        }),
      ),
    );
    expect(
      screen.getByText('Нет связи с сервером обновлений. Проверьте интернет — попытка повторится автоматически.'),
    ).not.toBeNull();

    mockedDesktop.desktopCheckUpdate.mockResolvedValue(
      makeStatus({ phase: 'available', latestVersion: '3.1.0', errorCode: '', error: '' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(mockedDesktop.desktopCheckUpdate).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Доступно обновление 3.1.0')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull();
  });

  it('8. «Скрыть» прячет ready, смена фазы или версии сбрасывает скрытие', () => {
    render(<DesktopUpdateBanner />);
    act(() => emit(makeStatus({ phase: 'ready', signatureStatus: 'valid' })));
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    // Тот же статус (фаза и версия не изменились) не возвращает баннер.
    act(() => emit(makeStatus({ phase: 'ready', signatureStatus: 'valid' })));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    // Смена фазы сбрасывает dismissed.
    act(() => emit(makeStatus({ phase: 'error', errorCode: 'download', latestVersion: '3.1.0' })));
    expect(screen.getByTestId('desktop-update')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    expect(screen.queryByTestId('desktop-update')).toBeNull();

    // Новая версия в ready тоже возвращает баннер.
    act(() => emit(makeStatus({ phase: 'ready', latestVersion: '3.2.0', signatureStatus: 'valid' })));
    expect(screen.getByText('Обновление 3.2.0 готово к установке')).not.toBeNull();
  });

  it('9. отписывается от статуса при размонтировании', async () => {
    const view = render(<DesktopUpdateBanner />);
    await waitFor(() => expect(mockedDesktop.desktopGetUpdateState).toHaveBeenCalledTimes(1));
    expect(mockedDesktop.desktopOnUpdateStatus).toHaveBeenCalledTimes(1);
    expect(unsubscribe).not.toHaveBeenCalled();
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('10. EN-локаль: английские строки, подпись и ошибка', async () => {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', signatureStatus: 'unsigned', checksumVerified: true }),
    );
    render(<DesktopUpdateBanner />);
    expect(await screen.findByText('Update 3.1.0 is ready to install')).not.toBeNull();
    expect(screen.getByText('Checksum verified · installer is unsigned (SmartScreen may warn)')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Restart and update' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Hide' })).not.toBeNull();

    act(() => emit(makeStatus({ phase: 'error', errorCode: 'checksum', error: 'hash mismatch' })));
    expect(screen.getByText('Installer checksum mismatch — the file was removed.')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull();
  });
});
