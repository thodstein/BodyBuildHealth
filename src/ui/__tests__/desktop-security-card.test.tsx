/**
 * desktop-security-card.test.tsx — карточка настроек блокировки Windows:
 * статус, включение/смена/выключение PIN, доступность Windows Hello,
 * честные ошибки и неизменность поведения вне desktop (компонент → null).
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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: недоступен'));
    expect(screen.getByText(/Windows Hello недоступен/)).toBeTruthy();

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
    expect(isDesktopLockEnabled()).toBe(true);
    const raw = localStorage.getItem('he_desktop_lock_v1') || '';
    expect(raw).not.toContain('2468');
    expect(loadDesktopLock().pin?.algo).toBe('PBKDF2-SHA256');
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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: подключён'));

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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
    const select = container.querySelector('[data-desktop="auto-lock-select"]') as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    expect(select.value).toBe('30');
    expect(screen.getByText(/Если приложение не используется, экран блокируется/)).toBeTruthy();
  });

  it('смена select сохраняет 30 минут, обновляет значение и показывает уведомление', async () => {
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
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
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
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

describe('DesktopSecurityCard: Windows Hello', () => {
  it('без PIN кнопка подключения недоступна и объясняет почему', async () => {
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
    expect(screen.getByText(/Сначала включите PIN/)).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'Подключить Windows Hello' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('доступный Hello: подключение после подтверждения, затем отключение', async () => {
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    const connect = (await screen.findByRole('button', {
      name: 'Подключить Windows Hello',
    })) as HTMLButtonElement;
    await waitFor(() => expect(connect.disabled).toBe(false));
    fireEvent.click(connect);
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: подключён'));
    expect(bridgeMocks.isBiometricAvailable).toHaveBeenCalled();
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);
    expect(loadDesktopLock().hello).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Отключить Windows Hello' }));
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: не подключён'));
    expect(loadDesktopLock().hello).toBe(false);
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalled();
  });

  it('неудача/отмена WebAuthn показывает честную ошибку и не ломает PIN', async () => {
    await setDesktopPin('1234');
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(false);
    const { container } = render(<DesktopSecurityCard />);
    const connect = (await screen.findByRole('button', {
      name: 'Подключить Windows Hello',
    })) as HTMLButtonElement;
    await waitFor(() => expect(connect.disabled).toBe(false));
    fireEvent.click(connect);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Windows Hello не подтверждён');
    expect(alert.textContent).toContain('Вход по PIN продолжает работать');
    expect(loadDesktopLock().hello).toBe(false);
    expect(statusText(container)).toContain('Блокировка включена');
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });

  it('недоступный Hello показывает честный текст и не даёт кнопку-обманку', async () => {
    await setDesktopPin('1234');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: недоступен'));
    expect(screen.getByText(/Windows Hello недоступен на этом устройстве/)).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'Подключить Windows Hello' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(loadDesktopLock().hello).toBe(false);
    expect(isDesktopLockEnabled()).toBe(true);
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });
});

describe('DesktopSecurityCard: нативный Windows Hello (системный)', () => {
  it('available → статус «доступен» и пояснение про запасной PIN', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): доступен'));
    expect(container.querySelector('[data-desktop="native-hello-hint"]')?.textContent).toBe(
      'Используется как дополнительный способ подтверждения; PIN остаётся запасным.',
    );
  });

  it('unavailable → статус «недоступен», PIN остаётся доступным', async () => {
    nativeHelloMocks.desktopHelloAvailability.mockResolvedValue({ status: 'unavailable', ok: false });
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(nativeHelloText(container)).toBe('Windows Hello (системный): недоступен'));
    expect(statusText(container)).toContain('Windows Hello: не подключён');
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
      'Used as an additional confirmation method; PIN remains the fallback.',
    );
    expect(container.textContent).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('DesktopSecurityCard: EN', () => {
  it('английские подписи без кириллицы: статус, форма смены PIN, select, Hello и ошибка', async () => {
    setLocale('en');
    await setDesktopPin('1234');
    const { container } = render(<DesktopSecurityCard />);
    await waitFor(() => expect(statusText(container)).toContain('Windows Hello: not connected'));
    expect(container.querySelector('[data-desktop="security-card"]')?.getAttribute('aria-label')).toBe('App lock');
    expect(statusText(container)).toContain('Lock enabled');
    expect(statusText(container)).toContain('PIN: set');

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
    expect(screen.getByRole('button', { name: 'Connect Windows Hello' })).toBeTruthy();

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
