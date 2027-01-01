/**
 * desktop-app-lock.test.tsx — полноэкранный замок Windows-версии:
 * alertdialog, PIN (ввод, Enter, ошибка/пауза), единый способ разблокировки
 * (WebAuthn только при unlockMethod 'webauthn'; нативный UserConsentVerifier
 * только при unlockMethod 'native' — при выключенной настройке не показывается
 * и не вызывается; ошибка Hello не блокирует PIN).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';

const bridgeMocks = vi.hoisted(() => ({
  isBiometricAvailable: vi.fn(async () => false),
  authenticateWithBiometrics: vi.fn(async () => false),
  disableBiometrics: vi.fn(),
}));

const helloBridgeMocks = vi.hoisted(() => ({
  desktopHelloAvailability: vi.fn(async (): Promise<{ status: string; ok: boolean }> => ({
    status: 'unavailable',
    ok: false,
  })),
  desktopHelloVerify: vi.fn(async (): Promise<{ status: string; ok: boolean }> => ({
    status: 'unknown',
    ok: false,
  })),
}));

vi.mock('../../core/native-bridge', () => bridgeMocks);
vi.mock('../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, ...helloBridgeMocks };
});

import { DesktopAppLock } from '../desktop/DesktopAppLock';
import { setLocale } from '../../data/interactions-labels';
import {
  loadDesktopLock,
  resetDesktopPinThrottle,
  saveDesktopLock,
  setDesktopHello,
  setDesktopPin,
  setDesktopUnlockMethod,
  type DesktopLockSettings,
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
  helloBridgeMocks.desktopHelloAvailability.mockReset().mockResolvedValue({ status: 'unavailable', ok: false });
  helloBridgeMocks.desktopHelloVerify.mockReset().mockResolvedValue({ status: 'unknown', ok: false });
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

/** Гасит микро/макрозадачи после рендера (проверки доступности, setState). */
async function flushEffects() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

/** Включает PIN и способ «нативный Windows Hello» (UserConsentVerifier). */
async function enableNativeHello(pin = '2468') {
  await setDesktopPin(pin);
  const res = await setDesktopUnlockMethod('native', { nativeAvailable: true });
  expect(res.ok).toBe(true);
  expect(loadDesktopLock().unlockMethod).toBe('native');
}

describe('DesktopAppLock: структура и доступность', () => {
  it('полноэкранный alertdialog с numeric PIN-полем (autoComplete off), без лишних проверок Hello', async () => {
    render(<DesktopAppLock onUnlocked={() => {}} />);
    await flushEffects();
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
    // Способ по умолчанию — PIN: PowerShell-проверка нативного Hello не запускается.
    expect(helloBridgeMocks.desktopHelloAvailability).not.toHaveBeenCalled();
    expect(bridgeMocks.isBiometricAvailable).not.toHaveBeenCalled();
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

describe('DesktopAppLock: Windows Hello (WebAuthn)', () => {
  it('способ PIN: кнопка не показывается даже при доступной биометрии, проверка не вызывается', async () => {
    await setDesktopPin('2468');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    render(<DesktopAppLock onUnlocked={() => {}} />);
    await flushEffects();
    expect(screen.queryByRole('button', { name: /Windows Hello/ })).toBeNull();
    expect(bridgeMocks.isBiometricAvailable).not.toHaveBeenCalled();
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
  });

  it('способ WebAuthn + доступность → кнопка, успех вызывает onUnlocked', async () => {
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

  it('старая запись hello:true (legacy → WebAuthn), но система считает WebAuthn недоступным → кнопки нет, PIN работает', async () => {
    await setDesktopPin('2468');
    const settings = loadDesktopLock();
    // Старая запись без unlockMethod/helloNative: только hello:true.
    saveDesktopLock({
      ...settings,
      hello: true,
      unlockMethod: undefined,
      helloNative: undefined,
    } as unknown as DesktopLockSettings);
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);

    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    await flushEffects();
    expect(loadDesktopLock().unlockMethod).toBe('webauthn');
    expect(screen.queryByRole('button', { name: /Windows Hello/ })).toBeNull();
    expect(helloBridgeMocks.desktopHelloAvailability).not.toHaveBeenCalled();
    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });
});

describe('DesktopAppLock: нативный Windows Hello (UserConsentVerifier)', () => {
  it('выключенная настройка: доступный нативный Hello не показывается и availability не вызывается', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockResolvedValue({ status: 'verified', ok: true });
    await setDesktopPin('2468');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    const onUnlocked = vi.fn();
    const { unmount } = render(<DesktopAppLock onUnlocked={onUnlocked} />);
    await flushEffects();
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    expect(helloBridgeMocks.desktopHelloAvailability).not.toHaveBeenCalled();
    expect(helloBridgeMocks.desktopHelloVerify).not.toHaveBeenCalled();
    expect(onUnlocked).not.toHaveBeenCalled();
    unmount();

    // Выбран WebAuthn — нативный Hello тоже не предлагается.
    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(true);
    expect((await setDesktopHello(true)).ok).toBe(true);
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Windows Hello' })).toBeTruthy());
    await flushEffects();
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    expect(helloBridgeMocks.desktopHelloAvailability).not.toHaveBeenCalled();
  });

  it('available → кнопка с локализованным aria-label, клик verified разблокирует', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockResolvedValue({ status: 'verified', ok: true });
    await enableNativeHello('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const nativeBtn = await screen.findByRole('button', { name: 'Windows Hello (системный)' });
    expect(helloBridgeMocks.desktopHelloAvailability).toHaveBeenCalledTimes(1);
    expect(nativeBtn.textContent).toContain('Windows Hello');
    expect(nativeBtn.className).toContain('d-btn-primary');
    fireEvent.click(nativeBtn);
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
    expect(helloBridgeMocks.desktopHelloVerify).toHaveBeenCalledWith('Разблокировка Health Engine');
  });

  it('во время проверки кнопка disabled; not-verified → сообщение, onUnlocked не вызван, PIN работает', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    let resolveVerify: (value: { status: string; ok: boolean }) => void = () => {};
    helloBridgeMocks.desktopHelloVerify.mockImplementation(
      () =>
        new Promise<{ status: string; ok: boolean }>((resolve) => {
          resolveVerify = resolve;
        }),
    );
    await enableNativeHello('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const nativeBtn = (await screen.findByRole('button', {
      name: 'Windows Hello (системный)',
    })) as HTMLButtonElement;
    fireEvent.click(nativeBtn);
    await waitFor(() => expect(nativeBtn.disabled).toBe(true));
    await act(async () => {
      resolveVerify({ status: 'not-verified', ok: false });
    });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Windows Hello не подтверждён — введите PIN.');
    expect(onUnlocked).not.toHaveBeenCalled();
    await waitFor(() => expect(nativeBtn.disabled).toBe(false));

    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });

  it('unavailable → кнопки нет, PIN разблокирует', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'unavailable', ok: false });
    await enableNativeHello('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    await waitFor(() => expect(helloBridgeMocks.desktopHelloAvailability).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    const input = screen.getByLabelText('PIN');
    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
  });

  it('verify вернул unavailable → сообщение, кнопка скрывается', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockResolvedValue({ status: 'unavailable', ok: false });
    await enableNativeHello('2468');
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const nativeBtn = await screen.findByRole('button', { name: 'Windows Hello (системный)' });
    fireEvent.click(nativeBtn);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Системный Windows Hello недоступен — введите PIN.');
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    expect(onUnlocked).not.toHaveBeenCalled();
  });

  it('verify вернул unknown / throw → сообщение, кнопка скрывается', async () => {
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockResolvedValue({ status: 'unknown', ok: false });
    await enableNativeHello('2468');
    const onUnlocked = vi.fn();
    const { unmount } = render(<DesktopAppLock onUnlocked={onUnlocked} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Windows Hello (системный)' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Не удалось проверить Windows Hello — введите PIN.');
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    expect(onUnlocked).not.toHaveBeenCalled();
    unmount();

    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockRejectedValue(new Error('ipc'));
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Windows Hello (системный)' }));
    const alert2 = await screen.findByRole('alert');
    expect(alert2.textContent).toBe('Не удалось проверить Windows Hello — введите PIN.');
    expect(screen.queryByRole('button', { name: 'Windows Hello (системный)' })).toBeNull();
    expect(onUnlocked).not.toHaveBeenCalled();
  });

  it('EN: системная кнопка, reason и сообщение без кириллицы', async () => {
    await enableNativeHello('2468');
    setLocale('en');
    helloBridgeMocks.desktopHelloAvailability.mockResolvedValue({ status: 'available', ok: true });
    helloBridgeMocks.desktopHelloVerify.mockResolvedValue({ status: 'not-verified', ok: false });
    const onUnlocked = vi.fn();
    render(<DesktopAppLock onUnlocked={onUnlocked} />);
    const nativeBtn = await screen.findByRole('button', { name: 'Windows Hello (system)' });
    expect(nativeBtn.textContent).toBe('Windows Hello');
    fireEvent.click(nativeBtn);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Windows Hello was not confirmed — enter your PIN.');
    expect(helloBridgeMocks.desktopHelloVerify).toHaveBeenCalledWith('Unlock Health Engine');
    expect(onUnlocked).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: 'App locked' });
    expect(dialog.textContent).not.toMatch(/[А-Яа-яЁё]/);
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
