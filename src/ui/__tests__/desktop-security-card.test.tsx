/**
 * desktop-security-card.test.tsx — карточка настроек блокировки Windows:
 * статус, включение/смена/выключение PIN, единый выбор способа разблокировки
 * (PIN / Windows Hello WebAuthn / системный Windows Hello), доступность и
 * недоступность Hello, честные ошибки и неизменность поведения вне desktop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const platformMocks = vi.hoisted(() => ({
  isDesktopApp: vi.fn(() => true),
}));

const bridgeMocks = vi.hoisted(() => ({
  isBiometricAvailable: vi.fn(async () => true),
  authenticateWithBiometrics: vi.fn(async () => true),
  disableBiometrics: vi.fn(),
}));

const nativeHelloMocks = vi.hoisted(() => ({
  desktopHelloAvailability: vi.fn(async (): Promise<{ status: string; ok: boolean }> => ({
    status: 'unknown',
    ok: false,
  })),
}));

vi.mock('../../core/app-platform', () => platformMocks);
vi.mock('../../core/native-bridge', () => bridgeMocks);
vi.mock('../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, ...nativeHelloMocks };
});

import { DesktopSecurityCard } from '../desktop/DesktopSecurityCard';
import { setLocale } from '../../data/interactions-labels';
import {
  isDesktopLockEnabled,
  loadDesktopLock,
  resetDesktopPinThrottle,
  setDesktopAutoLock,
  setDesktopHello,
  setDesktopPin,
  setDesktopUnlockMethod,
  verifyDesktopPin,
} from '../../core/desktop-lock';

beforeEach(() => {
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetDesktopPinThrottle();
  platformMocks.isDesktopApp.mockReset().mockReturnValue(true);
  bridgeMocks.isBiometricAvailable.mockReset().mockResolvedValue(true);
  bridgeMocks.authenticateWithBiometrics.mockReset().mockResolvedValue(true);
  bridgeMocks.disableBiometrics.mockReset();
  nativeHelloMocks.desktopHelloAvailability.mockReset().mockResolvedValue({ status: 'unknown', ok: false });
});

afterEach(() => {
  cleanup();
  resetDesktopPinThrottle();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

function statusText(container: HTMLElement): string {
  return container.querySelector('[data-desktop="lock-status"]')?.textContent || '';
}

function nativeHelloText(container: HTMLElement): string {
  return container.querySelector('[data-desktop="native-hello-status"]')?.textContent || '';
}

function helloText(container: HTMLElement): string {
  return container.querySelector('[data-desktop="hello-status"]')?.textContent || '';
}

function methodSelect(container: HTMLElement): HTMLSelectElement {
  return container.querySelector('[data-desktop="unlock-method-select"]') as HTMLSelectElement;
}

async function waitForHelloText(container: HTMLElement, expected: string): Promise<void> {
  await waitFor(() => expect(helloText(container)).toContain(`Windows Hello (WebAuthn): ${expected}`));
}

describe('DesktopSecurityCard: платформа и статус', () => {
  it('вне desktop возвращает null', () => {
    platformMocks.isDesktopApp.mockReturnValue(false);
    const { container } = render(<DesktopSecurityCard />);
    expect(container.firstChild).toBeNull();
  });

  it('показывает выключенную блокировку и включает PIN с проверкой политики', async () => {
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);
    const { container } = render(<DesktopSecurityCard />);
    expect(statusText(container)).toContain('Блокировка выключена');
    expect(statusText(container)).toContain('PIN: не установлен');
    expect(statusText(container)).toContain('Способ: PIN');
    await waitForHelloText(container, 'недоступен');
    expect(screen.getByText(/Windows Hello \(WebAuthn\) недоступен/)).toBeTruthy();
    // Пока замок выключен, выбор способа недоступен и объясняет почему.
    const select = methodSelect(container);
    expect(select).not.toBeNull();
    expect(select.disabled).toBe(true);
    expect(select.value).toBe('pin');
    expect(screen.getByLabelText('Способ разблокировки')).toBe(select);
    expect(screen.getByText('Сначала включите блокировку — способ разблокировки станет доступен.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Включить блокировку' }));
    const newInput = screen.getByLabelText('PIN (4–8 цифр)') as HTMLInputElement;
    const confirmInput = screen.getByLabelText('Повторите PIN') as HTMLInputElement;

    // Короткий PIN отклоняется политикой.
    fireEvent.change(newInput, { target: { value: '12' } });
    fireEvent.change(confirmInput, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Включить' }));
    expect((await screen.findByRole('alert')).textContent).toContain('короче 4 цифр');
    expect(isDesktopLockEnabled()).toBe(false);

    // Несовпадение подтверждения.
    fireEvent.change(newInput, { target: { value: '2468' } });
    fireEvent.change(confirmInput, { target: { value: '2469' } });
    fireEvent.click(screen.getByRole('button', { name: 'Включить' }));
    expect((await screen.findByRole('alert')).textContent).toContain('не совпадают');

    fireEvent.change(confirmInput, { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: 'Включить' }));
    await waitFor(() => expect(statusText(container)).toContain('Блокировка включена'));
    expect(statusText(container)).toContain('PIN: установлен');
    expect(statusText(container)).toContain('Способ: PIN');
    expect(isDesktopLockEnabled()).toBe(true);
    expect(methodSelect(container).disabled).toBe(false);
    const raw = localStorage.getItem('he_desktop_lock_v1') || '';
    expect(raw).not.toContain('2468');
    expect(loadDesktopLock().pin?.algo).toBe('PBKDF2-SHA256');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    expect((await verifyDesktopPin('2468')).ok).toBe(true);
  });
});

describe('DesktopSecurityCard: смена и выключение PIN', () => {
  it('смена PIN требует текущий PIN и затем заменяет его', async () => {
    await setDesktopPin('1234');
    // availability true, чтобы не зависеть от таймингов проверки
    const { container } = render(<DesktopSecurityCard />);
    expect(statusText(container)).toContain('Блокировка включена');

    fireEvent.click(screen.getByRole('button', { name: 'Изменить PIN' }));
    fireEvent.change(screen.getByLabelText('Текущий PIN'), { target: { value: '0000' } });
    fireEvent.change(screen.getByLabelText('Новый PIN (4–8 цифр)'), { target: { value: '5678' } });
    fireEvent.change(screen.getByLabelText('Повторите PIN'), { target: { value: '5678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить PIN' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Неверный PIN');
    expect((await verifyDesktopPin('1234')).ok).toBe(true);

    fireEvent.change(screen.getByLabelText('Текущий PIN'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить PIN' }));
    expect(await screen.findByText('PIN изменён.')).toBeTruthy();
    expect((await verifyDesktopPin('1234')).ok).toBe(false);
    expect((await verifyDesktopPin('5678')).ok).toBe(true);
  });

  it('выключение требует текущий PIN, снимает PIN/Hello и вызывает disableBiometrics', async () => {
    await setDesktopPin('1234');
    expect((await setDesktopHello(true)).ok).toBe(true);
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'подключён');
    expect(statusText(container)).toContain('Способ: Windows Hello (WebAuthn)');

    fireEvent.click(screen.getByRole('button', { name: 'Выключить блокировку' }));
    fireEvent.change(screen.getByLabelText('Текущий PIN'), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить выключение' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Неверный PIN');
    expect(isDesktopLockEnabled()).toBe(true);

    fireEvent.change(screen.getByLabelText('Текущий PIN'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить выключение' }));
    await waitFor(() => expect(statusText(container)).toContain('Блокировка выключена'));
    expect(statusText(container)).toContain('PIN: не установлен');
    expect(isDesktopLockEnabled()).toBe(false);
    expect(loadDesktopLock().pin).toBeNull();
    expect(loadDesktopLock().hello).toBe(false);
    expect(loadDesktopLock().autoLockMinutes).toBe(15);
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalled();
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe('15');
  });
});

describe('DesktopSecurityCard: автоблокировка при бездействии', () => {
  it('при выключенной блокировке select недоступен и объясняет почему', async () => {
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.disabled).toBe(true);
    expect(select.value).toBe('15');
    expect(screen.getByLabelText('Автоблокировка при бездействии')).toBe(select);
    expect(screen.getByText('Сначала включите блокировку — настройка станет доступной.')).toBeTruthy();
    const labels = Array.from(select.options).map((o) => o.textContent);
    expect(labels).toEqual(['Выключена', 'Через 5 минут', 'Через 15 минут', 'Через 30 минут', 'Через 1 час']);
    expect(container.querySelector('[data-desktop="auto-lock-notice"]')).toBeNull();
    expect(container.querySelector('[data-desktop="auto-lock-error"]')).toBeNull();
  });

  it('показывает сохранённое значение при включённой блокировке', async () => {
    await setDesktopPin('1234');
    expect(setDesktopAutoLock(30).ok).toBe(true);
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    expect(select.value).toBe('30');
    expect(screen.getByText(/Если приложение не используется, экран блокируется/)).toBeTruthy();
  });

  it('смена select сохраняет 30 минут, обновляет значение и показывает уведомление', async () => {
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select.disabled).toBe(false);

    fireEvent.change(select, { target: { value: '30' } });
    await waitFor(() => expect(select.value).toBe('30'));
    const notice = container.querySelector('[data-desktop="auto-lock-notice"]');
    expect(notice?.textContent).toBe('Автоблокировка обновлена.');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(loadDesktopLock().autoLockMinutes).toBe(30);
    expect(JSON.parse(localStorage.getItem('he_desktop_lock_v1') || '{}').autoLockMinutes).toBe(30);

    fireEvent.change(select, { target: { value: '0' } });
    await waitFor(() => expect(select.value).toBe('0'));
    expect(loadDesktopLock().autoLockMinutes).toBe(0);

    // Другое действие сбрасывает уведомление автоблокировки.
    fireEvent.click(screen.getByRole('button', { name: 'Изменить PIN' }));
    expect(container.querySelector('[data-desktop="auto-lock-notice"]')).toBeNull();
  });

  it('ошибка сохранения автоблокировки показывает alert и не меняет значение', async () => {
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.change(select, { target: { value: '60' } });
      await waitFor(() => {
        const alert = container.querySelector('[data-desktop="auto-lock-error"]');
        expect(alert?.textContent).toBe('Не удалось сохранить автоблокировку.');
        expect(alert?.getAttribute('role')).toBe('alert');
      });
      expect(select.value).toBe('15');
      expect(container.querySelector('[data-desktop="auto-lock-notice"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
    expect(loadDesktopLock().autoLockMinutes).toBe(15);
  });

  it('при сбое хранилища select остаётся на прежнем значении и показывает alert', async () => {
    await setDesktopPin('1234');
    expect(setDesktopAutoLock(30).ok).toBe(true);
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select.value).toBe('30');
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.change(select, { target: { value: '5' } });
      expect(container.querySelector('[data-desktop="auto-lock-error"]')?.textContent).toBe(
        'Не удалось сохранить автоблокировку.',
      );
      expect(select.value).toBe('30');
    } finally {
      spy.mockRestore();
    }
    expect(loadDesktopLock().autoLockMinutes).toBe(30);
  });
});

describe('DesktopSecurityCard: выбор способа разблокировки (PIN / WebAuthn / системный Hello)', () => {
  it('без PIN селектор недоступен, объясняет почему и показывает все три способа', async () => {
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    expect(select.disabled).toBe(true);
    expect(select.value).toBe('pin');
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'PIN',
      'Windows Hello (WebAuthn)',
      'Windows Hello (системный)',
    ]);
    expect(screen.getByLabelText('Способ разблокировки')).toBe(select);
    expect(screen.getByText('Сначала включите блокировку — способ разблокировки станет доступен.')).toBeTruthy();
    expect(screen.getByText(/Сначала включите PIN/)).toBeTruthy();
  });

  it('доступный WebAuthn: выбор способа подключает после подтверждения, выбор PIN отключает', async () => {
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    expect(select.disabled).toBe(false);

    fireEvent.change(select, { target: { value: 'webauthn' } });
    await waitForHelloText(container, 'подключён');
    expect(statusText(container)).toContain('Способ: Windows Hello (WebAuthn)');
    expect(select.value).toBe('webauthn');
    expect(bridgeMocks.isBiometricAvailable).toHaveBeenCalled();
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'webauthn', hello: true, helloNative: false });
    const notice = container.querySelector('[data-desktop="unlock-method-notice"]');
    expect(notice?.textContent).toContain('Windows Hello (WebAuthn) подключён');
    expect(notice?.getAttribute('role')).toBe('status');

    fireEvent.change(select, { target: { value: 'pin' } });
    await waitForHelloText(container, 'не подключён');
    expect(statusText(container)).toContain('Способ: PIN');
    expect(select.value).toBe('pin');
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false });
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalled();
  });

  it('неудача/отмена WebAuthn показывает честную ошибку и не ломает PIN', async () => {
    await setDesktopPin('1234');
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(false);
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    fireEvent.change(select, { target: { value: 'webauthn' } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Windows Hello не подтверждён');
    expect(alert.textContent).toContain('Вход по PIN продолжает работать');
    expect(loadDesktopLock().hello).toBe(false);
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    expect(select.value).toBe('pin');
    expect(statusText(container)).toContain('Блокировка включена');
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });

  it('недоступный WebAuthn показывает честный текст и не сохраняет способ', async () => {
    await setDesktopPin('1234');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'недоступен');
    expect(screen.getByText(/Windows Hello \(WebAuthn\) недоступен на этом устройстве/)).toBeTruthy();
    const select = methodSelect(container);
    fireEvent.change(select, { target: { value: 'webauthn' } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Windows Hello недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.',
    );
    expect(select.value).toBe('pin');
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false });
    expect(isDesktopLockEnabled()).toBe(true);
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });

  it('выбор системного Hello при доступности сохраняет unlockMethod native без WebAuthn-подтверждения', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): доступен'));
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    fireEvent.change(select, { target: { value: 'native' } });
    await waitFor(() => expect(statusText(container)).toContain('Способ: Windows Hello (системный)'));
    expect(select.value).toBe('native');
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'native', hello: false, helloNative: true });
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
    const notice = container.querySelector('[data-desktop="unlock-method-notice"]');
    expect(notice?.textContent).toContain('Выбран системный Windows Hello');
    expect(screen.getByText(/На экране блокировки появится системная кнопка Windows Hello/)).toBeTruthy();

    // Возврат на PIN снимает нативный способ.
    fireEvent.change(select, { target: { value: 'pin' } });
    await waitFor(() => expect(select.value).toBe('pin'));
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'pin', helloNative: false });
  });

  it('выбор системного Hello при недоступности → ошибка и способ не меняется', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'unavailable', ok: false });
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): недоступен'));
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    fireEvent.change(select, { target: { value: 'native' } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Windows Hello недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.',
    );
    expect(select.value).toBe('pin');
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'pin', helloNative: false });
  });

  it('выбор системного Hello во время проверки доступности → понятная ошибка «ещё проверяется»', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockImplementation(() => new Promise(() => {}));
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'не подключён');
    expect(nativeHelloText(container)).toBe('Windows Hello (системный): проверяем…');
    const select = methodSelect(container);
    fireEvent.change(select, { target: { value: 'native' } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Доступность системного Windows Hello ещё проверяется');
    expect(select.value).toBe('pin');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
  });

  it('ошибка записи при смене способа → alert и прежний способ', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): доступен'));
    await waitForHelloText(container, 'не подключён');
    const select = methodSelect(container);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.change(select, { target: { value: 'native' } });
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe('Не удалось сохранить способ разблокировки. Вход по PIN продолжает работать.');
      expect(select.value).toBe('pin');
    } finally {
      spy.mockRestore();
    }
    expect(loadDesktopLock().unlockMethod).toBe('pin');
  });
});

describe('DesktopSecurityCard: нативный Windows Hello (системный)', () => {
  it('available → статус «доступен» и пояснение про запасной PIN', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): доступен'));
    expect(container.querySelector('[data-desktop="native-hello-hint"]')?.textContent).toBe(
      'Доступен. Включается выбором «Windows Hello (системный)» в способе разблокировки; PIN остаётся запасным.',
    );
  });

  it('unavailable → статус «недоступен», PIN остаётся доступным', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'unavailable', ok: false });
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): недоступен'));
    await waitForHelloText(container, 'не подключён');
    expect(statusText(container)).toContain('Способ: PIN');
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });

  it('unknown / ошибка моста → статус «неизвестно»', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'unknown', ok: false });
    const { container, unmount } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): неизвестно'));
    unmount();

    nativeHelloMocks.desktopHelloAvailability.mockRejectedValue(new Error('ipc'));
    const second = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(second.container)).toBe('Windows Hello (системный): неизвестно'));
  });

  it('EN: системный статус и пояснение без кириллицы', async () => {
    setLocale('en');
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (system): available'));
    expect(container.querySelector('[data-desktop="native-hello-hint"]')?.textContent).toBe(
      'Available. Enable it by selecting "Windows Hello (system)" as the unlock method; PIN remains the fallback.',
    );
    expect(container.textContent).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('DesktopSecurityCard: EN', () => {
  it('английские подписи без кириллицы: статус, форма смены PIN, select, Hello и ошибка', async () => {
    setLocale('en');
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitForHelloText(container, 'not connected');
    expect(container.querySelector('[data-desktop="security-card"]')?.getAttribute('aria-label')).toBe('App lock');
    expect(statusText(container)).toContain('Lock enabled');
    expect(statusText(container)).toContain('PIN: set');
    expect(statusText(container)).toContain('Method: PIN');

    expect(screen.getByRole('button', { name: 'Change PIN' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable lock' })).toBeTruthy();
    expect(screen.getByLabelText('Auto-lock on inactivity')).toBeTruthy();
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'Off',
      'After 5 minutes',
      'After 15 minutes',
      'After 30 minutes',
      'After 1 hour',
    ]);
    const method = methodSelect(container);
    expect(screen.getByLabelText('Unlock method')).toBe(method);
    expect(Array.from(method.options).map((o) => o.textContent)).toEqual([
      'PIN',
      'Windows Hello (WebAuthn)',
      'Windows Hello (system)',
    ]);
    expect(screen.getByText(/Select "Windows Hello \(WebAuthn\)" as the unlock method/)).toBeTruthy();
    expect(helloText(container)).toContain('Windows Hello (WebAuthn): not connected');

    fireEvent.click(screen.getByRole('button', { name: 'Change PIN' }));
    expect(screen.getByLabelText('Current PIN')).toBeTruthy();
    expect(screen.getByLabelText('New PIN (4–8 digits)')).toBeTruthy();
    expect(screen.getByLabelText('Confirm PIN')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save PIN' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('New PIN (4–8 digits)'), { target: { value: '2468' } });
    fireEvent.change(screen.getByLabelText('Confirm PIN'), { target: { value: '2469' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));
    expect((await screen.findByRole('alert')).textContent).toBe('PIN and confirmation do not match.');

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
