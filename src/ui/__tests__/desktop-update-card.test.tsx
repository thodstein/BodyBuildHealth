/**
 * desktop-update-card.test.tsx — карточка «Обновления (Windows)» в настройках.
 * Статус приходит из main-процесса (desktopGetUpdateState + desktopOnUpdateStatus);
 * кнопки вызывают desktopCheckUpdate / desktopInstallUpdate. Вне desktop — null.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('../../core/app-platform', () => ({
  isDesktopApp: vi.fn(() => true),
}));
vi.mock('../../core/desktop-bridge', () => ({
  getDesktopApi: vi.fn(() => ({ isDesktop: true })),
  desktopGetUpdateState: vi.fn(async () => null),
  desktopGetUpdateHistory: vi.fn(async () => []),
  desktopGetUpdateRollback: vi.fn(async () => null),
  desktopCheckUpdate: vi.fn(async () => null),
  desktopInstallUpdate: vi.fn(async () => ({ ok: true })),
  desktopInstallRollback: vi.fn(async () => ({ ok: true })),
  desktopOnUpdateStatus: vi.fn(() => () => {}),
}));

import { isDesktopApp } from '../../core/app-platform';
import * as desktop from '../../core/desktop-bridge';
import type { DesktopUpdateStatus } from '../../core/desktop-bridge';
import { setLocale } from '../../data/interactions-labels';
import { DesktopUpdateCard } from '../desktop/DesktopUpdateCard';

const mockedIsDesktop = vi.mocked(isDesktopApp);
const mockedDesktop = vi.mocked(desktop);

function makeStatus(overrides: Partial<DesktopUpdateStatus> = {}): DesktopUpdateStatus {
  return {
    phase: 'idle',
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
  setLocale('ru');
  vi.clearAllMocks();
  emit = () => {};
  unsubscribe = vi.fn();
  Object.defineProperty(navigator, 'language', { value: 'ru-RU', configurable: true });
  mockedIsDesktop.mockReturnValue(true);
  mockedDesktop.desktopGetUpdateState.mockResolvedValue(null);
  mockedDesktop.desktopGetUpdateHistory.mockResolvedValue([]);
  mockedDesktop.desktopGetUpdateRollback.mockResolvedValue(null);
  mockedDesktop.desktopInstallRollback.mockResolvedValue({ ok: true });
  mockedDesktop.desktopCheckUpdate.mockResolvedValue(null);
  mockedDesktop.desktopInstallUpdate.mockResolvedValue({ ok: true });
  mockedDesktop.desktopOnUpdateStatus.mockImplementation((callback) => {
    emit = callback as (status: DesktopUpdateStatus) => void;
    return unsubscribe;
  });
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopUpdateCard', () => {
  it('1. вне desktop → null, мост не вызывается', () => {
    mockedIsDesktop.mockReturnValue(false);
    const { container } = render(<DesktopUpdateCard />);
    expect(container.querySelector('[data-testid="desktop-update-card"]')).toBeNull();
    expect(mockedDesktop.desktopGetUpdateState).not.toHaveBeenCalled();
    expect(mockedDesktop.desktopOnUpdateStatus).not.toHaveBeenCalled();
  });

  it('2. начальный статус up-to-date; «Проверить обновления» вызывает desktopCheckUpdate и обновляет статус', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'up-to-date', currentVersion: '3.0.0', latestVersion: '3.0.0' }),
    );
    render(<DesktopUpdateCard />);
    expect(await screen.findByText('Установлена последняя версия 3.0.0')).not.toBeNull();
    expect(screen.getByText('Обновления (Windows)')).not.toBeNull();
    expect(screen.getByText('Автоматическая проверка и загрузка · установка при выходе')).not.toBeNull();
    expect(screen.getByText('Текущая версия: 3.0.0')).not.toBeNull();
    expect(screen.getByText(/Обновления обязательны:/)).not.toBeNull();
    expect(screen.getByTestId('desktop-update-card').getAttribute('data-desktop')).toBe('update-card');

    const check = screen.getByTestId('desktop-update-check');
    expect(check.getAttribute('aria-label')).toBe('Проверить обновления');
    expect(check.hasAttribute('disabled')).toBe(false);

    mockedDesktop.desktopCheckUpdate.mockResolvedValue(
      makeStatus({ phase: 'available', currentVersion: '3.0.0', latestVersion: '3.1.0' }),
    );
    fireEvent.click(check);
    await waitFor(() => expect(mockedDesktop.desktopCheckUpdate).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Доступно обновление 3.1.0')).not.toBeNull();
    expect(screen.queryByTestId('desktop-update-restart')).toBeNull();
  });

  it('3. downloading: прогресс 42%, кнопка проверки недоступна, перезапуска нет', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'downloading', latestVersion: '3.1.0', percent: 0.42 }),
    );
    render(<DesktopUpdateCard />);
    expect(await screen.findByText('Скачивание обновления 3.1.0… 42%')).not.toBeNull();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('42');
    expect(screen.getByTestId('desktop-update-check').hasAttribute('disabled')).toBe(true);
    expect(screen.queryByTestId('desktop-update-restart')).toBeNull();
  });

  it('4. ready: подпись проверена, «Перезапустить и обновить» вызывает desktopInstallUpdate', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', latestVersion: '3.1.0', signatureStatus: 'valid', canRestart: true }),
    );
    render(<DesktopUpdateCard />);
    expect(await screen.findByText('Обновление 3.1.0 готово к установке')).not.toBeNull();
    expect(screen.getByText('Подпись установщика проверена')).not.toBeNull();
    const restart = screen.getByTestId('desktop-update-restart');
    expect(restart.getAttribute('aria-label')).toBe('Перезапустить и обновить');
    fireEvent.click(restart);
    await waitFor(() => expect(mockedDesktop.desktopInstallUpdate).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockedDesktop.desktopCheckUpdate).not.toHaveBeenCalled();
  });

  it('5. ready: ошибка запуска установки показывается inline с role=alert', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', latestVersion: '3.1.0', signatureStatus: 'valid', canRestart: true }),
    );
    mockedDesktop.desktopInstallUpdate.mockResolvedValue({ ok: false, error: 'установщик не найден' });
    render(<DesktopUpdateCard />);
    fireEvent.click(await screen.findByTestId('desktop-update-restart'));
    expect(await screen.findByText('установщик не найден')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('установщик не найден');
  });

  it('6. error: переведённый текст и кнопка «Повторить» (alias проверки)', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'error', latestVersion: '3.1.0', errorCode: 'checksum', error: 'sha256 mismatch' }),
    );
    render(<DesktopUpdateCard />);
    expect(await screen.findByText('Контрольная сумма установщика не совпала — файл удалён.')).not.toBeNull();
    const retry = screen.getByTestId('desktop-update-check');
    expect(retry.getAttribute('aria-label')).toBe('Повторить');
    expect(retry.hasAttribute('disabled')).toBe(false);

    mockedDesktop.desktopCheckUpdate.mockResolvedValue(
      makeStatus({ phase: 'up-to-date', currentVersion: '3.1.0', latestVersion: '3.1.0' }),
    );
    fireEvent.click(retry);
    await waitFor(() => expect(mockedDesktop.desktopCheckUpdate).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Установлена последняя версия 3.1.0')).not.toBeNull();
  });

  it('7. подписка обновляет статус и блокирует проверку во время verifying; отписка при unmount', async () => {
    const view = render(<DesktopUpdateCard />);
    await waitFor(() => expect(mockedDesktop.desktopGetUpdateState).toHaveBeenCalledTimes(1));
    expect(mockedDesktop.desktopOnUpdateStatus).toHaveBeenCalledTimes(1);

    act(() => emit(makeStatus({ phase: 'verifying', latestVersion: '3.1.0' })));
    expect(screen.getByText('Проверка целостности и подписи…')).not.toBeNull();
    expect(screen.getByTestId('desktop-update-check').hasAttribute('disabled')).toBe(true);

    expect(unsubscribe).not.toHaveBeenCalled();
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('8. история обновлений: строки событий и перезапрос при смене фазы', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', latestVersion: '3.1.0', signatureStatus: 'valid', canRestart: true }),
    );
    mockedDesktop.desktopGetUpdateHistory.mockResolvedValue([
      {
        at: new Date(2026, 11, 29, 13, 14).getTime(),
        phase: 'installed',
        fromVersion: '3.0.0',
        latestVersion: '3.1.0',
        errorCode: '',
        signatureStatus: 'unsigned',
        installerName: 'HealthEngine-Setup-3.1.0-windows-x64.exe',
        bytes: 123,
        message: '',
      },
      {
        at: new Date(2026, 11, 29, 13, 10).getTime(),
        phase: 'error',
        fromVersion: '3.0.0',
        latestVersion: '3.1.0',
        errorCode: 'disk-space',
        signatureStatus: '',
        installerName: '',
        bytes: 0,
        message: '',
      },
    ]);
    const { container } = render(<DesktopUpdateCard />);
    expect(await screen.findByText(/Установлено: 3\.0\.0 → 3\.1\.0/)).not.toBeNull();
    expect(screen.getByText(/Недостаточно места на диске/)).not.toBeNull();
    expect(container.querySelectorAll('[data-desktop="update-history-item"]').length).toBe(2);
    expect(mockedDesktop.desktopGetUpdateHistory).toHaveBeenCalledTimes(1);

    act(() => emit(makeStatus({ phase: 'error', latestVersion: '3.1.0', errorCode: 'network' })));
    await waitFor(() => expect(mockedDesktop.desktopGetUpdateHistory).toHaveBeenCalledTimes(2));
  });

  it('9. откат: кнопка предыдущей версии вызывает desktopInstallRollback, ошибка — inline alert', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'up-to-date', currentVersion: '3.0.57', latestVersion: '' }),
    );
    mockedDesktop.desktopGetUpdateRollback.mockResolvedValue({
      rollback: {
        version: '3.0.56',
        installerName: 'HealthEngine-Setup-3.0.56-windows-x64.exe',
        size: 530_860_515,
      },
      heldVersion: '',
    });
    render(<DesktopUpdateCard />);
    const btn = await screen.findByTestId('desktop-update-rollback');
    expect(btn.getAttribute('aria-label')).toBe('Установить предыдущую версию 3.0.56');
    expect(btn.textContent).toContain('Откатить к 3.0.56');

    mockedDesktop.desktopInstallRollback.mockResolvedValueOnce({ ok: false, error: 'установщик не найден' });
    fireEvent.click(btn);
    expect(await screen.findByText('установщик не найден')).not.toBeNull();
    await waitFor(() => expect(btn.hasAttribute('disabled')).toBe(false));

    mockedDesktop.desktopInstallRollback.mockResolvedValueOnce({ ok: true, version: '3.0.56' });
    fireEvent.click(btn);
    await waitFor(() => expect(mockedDesktop.desktopInstallRollback).toHaveBeenCalledTimes(2));
  });

  it('10. откат: пауза автообновления показывается, пока установщик для отката отсутствует; кнопка скрыта при загрузке', async () => {
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'downloading', latestVersion: '3.0.57', percent: 0.1 }),
    );
    mockedDesktop.desktopGetUpdateRollback.mockResolvedValue({
      rollback: {
        version: '3.0.55',
        installerName: 'HealthEngine-Setup-3.0.55-windows-x64.exe',
        size: 100,
      },
      heldVersion: '3.0.57',
    });
    const { container } = render(<DesktopUpdateCard />);
    const hold = await screen.findByText(/Автообновление на 3\.0\.57 приостановлено после отката/);
    expect(hold.getAttribute('data-desktop')).toBe('update-rollback-hold');
    expect(container.querySelector('[data-desktop="update-rollback-hold"]')).not.toBeNull();
    const rollbackBtn = screen.getByTestId('desktop-update-rollback') as HTMLButtonElement;
    expect(rollbackBtn.disabled).toBe(true);
  });

  it('11. EN: все строки карточки, статус, история, откат и aria-label без кириллицы', async () => {
    setLocale('en');
    mockedDesktop.desktopGetUpdateState.mockResolvedValue(
      makeStatus({ phase: 'ready', latestVersion: '3.1.0', signatureStatus: 'valid', canRestart: true }),
    );
    mockedDesktop.desktopGetUpdateHistory.mockResolvedValue([
      {
        at: new Date(2026, 11, 29, 13, 14).getTime(),
        phase: 'installed',
        fromVersion: '3.0.0',
        latestVersion: '3.1.0',
        errorCode: '',
        signatureStatus: 'unsigned',
        installerName: 'HealthEngine-Setup-3.1.0-windows-x64.exe',
        bytes: 123,
        message: '',
      },
      {
        at: new Date(2026, 11, 29, 13, 10).getTime(),
        phase: 'error',
        fromVersion: '3.0.0',
        latestVersion: '3.1.0',
        errorCode: 'disk-space',
        signatureStatus: '',
        installerName: '',
        bytes: 0,
        message: '',
      },
    ]);
    mockedDesktop.desktopGetUpdateRollback.mockResolvedValue({
      rollback: {
        version: '3.0.56',
        installerName: 'HealthEngine-Setup-3.0.56-windows-x64.exe',
        size: 100,
      },
      heldVersion: '3.1.0',
    });
    const { container } = render(<DesktopUpdateCard />);
    expect(await screen.findByText('Update 3.1.0 is ready to install')).not.toBeNull();
    expect(screen.getByText('Updates (Windows)')).not.toBeNull();
    expect(screen.getByText('Current version: 3.0.0')).not.toBeNull();
    expect(screen.getByText('Installer signature verified')).not.toBeNull();
    expect(screen.getByTestId('desktop-update-restart').getAttribute('aria-label')).toBe('Restart and update');
    expect(screen.getByTestId('desktop-update-check').getAttribute('aria-label')).toBe('Check for updates');
    expect(screen.getByTestId('desktop-update-rollback').getAttribute('aria-label')).toBe(
      'Install previous version 3.0.56',
    );

    const cyrillic = /[А-Яа-яЁё]/;
    expect(container.textContent).not.toMatch(cyrillic);
    for (const el of Array.from(container.querySelectorAll('[aria-label], [title], [placeholder]'))) {
      for (const name of ['aria-label', 'title', 'placeholder']) {
        const value = el.getAttribute(name);
        if (value) expect(value).not.toMatch(cyrillic);
      }
    }
  });
});
