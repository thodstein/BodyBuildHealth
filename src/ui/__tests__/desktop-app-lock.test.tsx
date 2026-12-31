/**
 * desktop-app-lock.test.tsx — полноэкранный замок Windows-версии:
 * alertdialog, PIN (ввод, Enter, ошибка/пауза), необязательный Windows Hello
 * (только при сохранённом hello + доступности; ошибка Hello не блокирует PIN).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';

const bridgeMocks = vi.hoisted(() => ({
  isBiometricAvailable: vi.fn(async () => false),
  authenticateWithBiometrics: vi.fn(async () => false),
  disableBiometrics: vi.fn(),
}));

vi.mock('../../core/native-bridge', () => bridgeMocks);

import { DesktopAppLock } from '../desktop/DesktopAppLock';
import { setLocale } from '../../data/interactions-labels';
import {
  loadDesktopLock,
  resetDesktopPinThrottle,
  saveDesktopLock,
  setDesktopHello,
  setDesktopPin,
} from '../../core/desktop-lock';

beforeEach(() => {
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetDesktopPinThrottle();
  bridgeMocks.isBiometricAvailable.mockReset().mockResolvedValue(false);
  bridgeMocks.authenticateWithBiometrics.mockReset().mockResolvedValue(false);
  bridgeMocks.disableBiometrics.mockReset();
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

describe('DesktopAppLock: структура и доступность', () => {
  it('полноэкранный alertdialog с numeric PIN-полем (autoComplete off)', () => {
    render(<DesktopAppLock onUnlocked={() => {}} />);
    const dialog = screen.getByRole('alertdialog', { name: 'Приложение заблокировано' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.style.position).toBe('fixed');
    expect(Number(dialog.style.zIndex)).toBeGreaterThan(25000);
    const input = screen.getByLabelText('PIN') as HTMLInputElement;
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Разблокировать' })).toBeTruthy();
  });
});

describe('DesktopAppLock: вход по PIN', () => {
  it('неверный PIN показывает остаток попыток, верный — вызывает onUnlocked', async () => {
    await setDesktopPin('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const input = screen.getByLabelText('PIN') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Разблокировать' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Неверный PIN');
    expect(alert.textContent).toContain(`Осталось попыток: 4`);
    expect(onUnlocked).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: 'Разблокировать' }));
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });

  it('Enter в поле PIN отправляет форму', async () => {
    await setDesktopPin('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });

  it('после 5 неверных попыток — пауза 30 с, кнопка заблокирована, верный PIN не проходит', async () => {
    await setDesktopPin('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const input = screen.getByLabelText('PIN') as HTMLInputElement;
    const button = screen.getByRole('button', { name: 'Разблокировать' }) as HTMLButtonElement;

    for (let i = 1; i <= 5; i++) {
      fireEvent.change(input, { target: { value: '0000' } });
      fireEvent.click(button);
      if (i < 5) {
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(`Осталось попыток: ${5 - i}`));
      } else {
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Слишком много неверных попыток'));
      }
    }
    expect(screen.getByRole('alert').textContent).toMatch(/Повторите через \d+ с/);
    expect(button.disabled).toBe(true);

    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 20));
    expect(onUnlocked).not.toHaveBeenCalled();
  });
});

describe('DesktopAppLock: Windows Hello', () => {
  it('без сохранённого hello кнопка не показывается даже при доступной биометрии', async () => {
    await setDesktopPin('2468');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    render(<DesktopAppLock onUnlocked={() => {}} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: /Windows Hello/ })).toBeNull();
  });

  it('сохранённый hello + доступность → кнопка, успех вызывает onUnlocked', async () => {
    await setDesktopPin('2468');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(true);
    const hello = await setDesktopHello(true);
    expect(hello.ok).toBe(true);

    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const helloBtn = await screen.findByRole('button', { name: 'Windows Hello' });
    fireEvent.click(helloBtn);
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenLastCalledWith('Разблокировка Health Engine');
  });

  it('неудача Hello показывает ошибку, но вход по PIN продолжает работать', async () => {
    await setDesktopPin('2468');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(true);
    expect((await setDesktopHello(true)).ok).toBe(true);
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(false);

    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const helloBtn = await screen.findByRole('button', { name: 'Windows Hello' });
    fireEvent.click(helloBtn);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Windows Hello не подтверждён');
    expect(onUnlocked).not.toHaveBeenCalled();

    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });

  it('сохранённый hello, но система считает WebAuthn недоступным → кнопки нет, PIN работает', async () => {
    await setDesktopPin('2468');
    const settings = loadDesktopLock();
    saveDesktopLock({ ...settings, hello: true });
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);

    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: /Windows Hello/ })).toBeNull();
    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });
});

describe('App.tsx: интеграция desktop-замка', () => {
  it('ленивый desktop-чанк, стартовое состояние до первого кадра и сохранённые маркеры', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain("React.lazy(() => import('./ui/desktop/DesktopAppLock'))");
    expect(app).toContain('isDesktopApp() && isDesktopLockEnabled()');
    expect(app).toContain('data-desktop="lock-fallback"');
    expect(app).toContain('desktopOnWindowVisibility');
    expect(app).toContain('<DesktopAppLock onUnlocked={() => setAppLocked(false)} />');
    expect(app).toContain('{!isNativeApp() && !appLocked && initialized && <WebOfflinePill />}');
    expect(app).toContain('<NativeAppLock onUnlocked={() => setAppLocked(false)} />');
    expect(app).toContain("if (document.visibilityState === 'visible') check();");
  });
});

describe('DesktopAppLock: EN', () => {
  it('английский замок без кириллицы: заголовок, placeholder, кнопка и ошибка', async () => {
    setLocale('en');
    await setDesktopPin('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const dialog = screen.getByRole('alertdialog', { name: 'App locked' });
    const input = screen.getByLabelText('PIN') as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('4–8 digits');
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeTruthy();

    fireEvent.change(input, { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Incorrect PIN. Attempts left: 4.');
    expect(onUnlocked).not.toHaveBeenCalled();

    const cyrillic = /[А-Яа-яЁё]/;
    expect(dialog.textContent).not.toMatch(cyrillic);
    for (const el of Array.from(dialog.querySelectorAll('[aria-label], [title], [placeholder]'))) {
      for (const name of ['aria-label', 'title', 'placeholder']) {
        const value = el.getAttribute(name);
        if (value) expect(value).not.toMatch(cyrillic);
      }
    }
  });
});
