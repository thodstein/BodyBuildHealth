/**
 * desktop-lock.test.ts — Windows-замок приложения: PBKDF2-SHA256 без открытого
 * PIN, политика 4–8 цифр, пауза после 5 неверных попыток, снятие замка и
 * честный Windows Hello (флаг сохраняется только после успешного WebAuthn).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridgeMocks = vi.hoisted(() => ({
  isBiometricAvailable: vi.fn(async () => true),
  authenticateWithBiometrics: vi.fn(async () => true),
  disableBiometrics: vi.fn(),
}));

vi.mock('../native-bridge', () => bridgeMocks);

import {
  DESKTOP_LOCK_KEY,
  DESKTOP_PIN_ALGO,
  DESKTOP_PIN_COOLDOWN_MS,
  DESKTOP_PIN_ITERATIONS,
  DESKTOP_PIN_MAX_ATTEMPTS,
  disableDesktopLock,
  isDesktopLockEnabled,
  loadDesktopLock,
  parseDesktopLock,
  resetDesktopPinThrottle,
  saveDesktopLock,
  setDesktopHello,
  setDesktopPin,
  verifyDesktopPin,
} from '../desktop-lock';
import { isDeviceLevelKey } from '../data-space';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetDesktopPinThrottle();
  bridgeMocks.isBiometricAvailable.mockReset().mockResolvedValue(true);
  bridgeMocks.authenticateWithBiometrics.mockReset().mockResolvedValue(true);
  bridgeMocks.disableBiometrics.mockReset();
});

afterEach(() => {
  resetDesktopPinThrottle();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('desktop-lock: fail-safe и формат хранилища', () => {
  it('пустое/битое хранилище и чужая версия → выключенный замок без исключений', () => {
    expect(loadDesktopLock()).toEqual({ version: 1, enabled: false, pin: null, hello: false, updatedAt: '' });
    expect(isDesktopLockEnabled()).toBe(false);

    localStorage.setItem(DESKTOP_LOCK_KEY, '{не json');
    expect(loadDesktopLock().enabled).toBe(false);
    expect(isDesktopLockEnabled()).toBe(false);

    localStorage.setItem(DESKTOP_LOCK_KEY, JSON.stringify({ version: 2, enabled: true, pin: null }));
    expect(loadDesktopLock()).toEqual({ version: 1, enabled: false, pin: null, hello: false, updatedAt: '' });

    // enabled:true без валидного PIN — не доверяем.
    localStorage.setItem(
      DESKTOP_LOCK_KEY,
      JSON.stringify({
        version: 1,
        enabled: true,
        pin: { salt: '', hash: '', iterations: 1, algo: 'nope' },
        hello: true,
      }),
    );
    const broken = loadDesktopLock();
    expect(broken.enabled).toBe(false);
    expect(broken.pin).toBeNull();
    expect(broken.hello).toBe(false);
    expect(isDesktopLockEnabled()).toBe(false);
  });

  it('валидный JSON нужной формы читается (в т.ч. hello:true)', () => {
    const raw = JSON.stringify({
      version: 1,
      enabled: true,
      pin: { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' },
      hello: true,
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
    expect(parseDesktopLock(raw)).toEqual({
      version: 1,
      enabled: true,
      pin: { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' },
      hello: true,
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
  });

  it('ключ замка — устройственный (не переключается вместе с атлетом)', () => {
    expect(isDeviceLevelKey(DESKTOP_LOCK_KEY)).toBe(true);
    expect(isDeviceLevelKey('he_desktop_nav_collapsed_v1')).toBe(true);
  });
});

describe('desktop-lock: PIN', () => {
  it('политика 4–8 цифр: короткий, длинный и нецифровой PIN отклоняются', async () => {
    const short = await setDesktopPin('123');
    expect(short.ok).toBe(false);
    expect(short.error).toBe('short');
    const long = await setDesktopPin('123456789');
    expect(long.ok).toBe(false);
    expect(long.error).toBe('long');
    const nondigit = await setDesktopPin('12ab');
    expect(nondigit.ok).toBe(false);
    expect(nondigit.error).toBe('nondigit');
    expect(isDesktopLockEnabled()).toBe(false);
    expect(localStorage.getItem(DESKTOP_LOCK_KEY)).toBeNull();
  });

  it('setPin сохраняет PBKDF2-хэш по контракту и не пишет открытый PIN', async () => {
    const pin = '975319';
    const res = await setDesktopPin(pin, { now: '2026-12-28T12:00:00.000Z' });
    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(isDesktopLockEnabled()).toBe(true);

    const raw = localStorage.getItem(DESKTOP_LOCK_KEY) || '';
    expect(raw).not.toContain(pin);
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.enabled).toBe(true);
    expect(parsed.hello).toBe(false);
    expect(parsed.updatedAt).toBe('2026-12-28T12:00:00.000Z');
    expect(parsed.pin.algo).toBe(DESKTOP_PIN_ALGO);
    expect(parsed.pin.iterations).toBe(DESKTOP_PIN_ITERATIONS);
    expect(parsed.pin.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(parsed.pin.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.pin.hash).not.toContain(pin);
  });

  it('verifyPin: верный PIN проходит, неверный тратит попытки, 5-я включает паузу 30 с', async () => {
    await setDesktopPin('2468');
    const t0 = 1_800_000_000_000;

    const ok = await verifyDesktopPin('2468', t0);
    expect(ok.ok).toBe(true);
    expect(ok.locked).toBe(false);
    expect(ok.remainingMs).toBe(0);

    for (let i = 1; i <= DESKTOP_PIN_MAX_ATTEMPTS; i++) {
      const bad = await verifyDesktopPin('0000', t0);
      expect(bad.ok).toBe(false);
      if (i < DESKTOP_PIN_MAX_ATTEMPTS) {
        expect(bad.locked).toBe(false);
        expect(bad.attemptsLeft).toBe(DESKTOP_PIN_MAX_ATTEMPTS - i);
        expect(bad.remainingAttempts).toBe(bad.attemptsLeft);
      } else {
        expect(bad.locked).toBe(true);
        expect(bad.throttled).toBe(true);
        expect(bad.remainingMs).toBe(DESKTOP_PIN_COOLDOWN_MS);
        expect(bad.attemptsLeft).toBe(0);
      }
    }

    // Во время паузы даже верный PIN не проверяется.
    const during = await verifyDesktopPin('2468', t0 + 5_000);
    expect(during.ok).toBe(false);
    expect(during.locked).toBe(true);
    expect(during.remainingMs).toBe(DESKTOP_PIN_COOLDOWN_MS - 5_000);

    // После паузы верный PIN снова открывает замок.
    const after = await verifyDesktopPin('2468', t0 + DESKTOP_PIN_COOLDOWN_MS);
    expect(after.ok).toBe(true);
    expect(after.locked).toBe(false);
    expect(after.attemptsLeft).toBe(DESKTOP_PIN_MAX_ATTEMPTS);
  });

  it('смена PIN: старый перестаёт подходить, новый работает', async () => {
    await setDesktopPin('1111');
    const changed = await setDesktopPin('2222');
    expect(changed.ok).toBe(true);
    expect((await verifyDesktopPin('1111')).ok).toBe(false);
    expect((await verifyDesktopPin('2222')).ok).toBe(true);
  });

  it('disable снимает PIN, Windows Hello и вызывает disableBiometrics', async () => {
    await setDesktopPin('1357');
    await setDesktopHello(true);
    expect(loadDesktopLock().hello).toBe(true);
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);

    const result = disableDesktopLock({ now: '2026-12-28T13:00:00.000Z' });
    expect(result.ok).toBe(true);
    expect(result.settings).toEqual({
      version: 1,
      enabled: false,
      pin: null,
      hello: false,
      updatedAt: '2026-12-28T13:00:00.000Z',
    });
    expect(isDesktopLockEnabled()).toBe(false);
    expect(loadDesktopLock().enabled).toBe(false);
    expect(loadDesktopLock().pin).toBeNull();
    expect(loadDesktopLock().hello).toBe(false);
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalled();
  });

  it('disable при ошибке записи не снимает WebAuthn-ключ и оставляет замок включённым', async () => {
    await setDesktopPin('1357');
    await setDesktopHello(true);
    bridgeMocks.disableBiometrics.mockClear();
    const broken = {
      getItem: (key: string) => localStorage.getItem(key),
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: (key: string) => localStorage.removeItem(key),
    };
    const failed = disableDesktopLock({ storage: broken });
    expect(failed.ok).toBe(false);
    expect(failed.settings.enabled).toBe(true);
    expect(bridgeMocks.disableBiometrics).not.toHaveBeenCalled();
    expect(isDesktopLockEnabled()).toBe(true);
  });

  it('throttle переживает перезагрузку (хранится в device-level ключе)', async () => {
    await setDesktopPin('2468');
    for (let i = 0; i < 5; i++) {
      const at = await verifyDesktopPin('0000', 1_000_000);
      if (i < 4) expect(at.locked).toBe(false);
      else expect(at.locked).toBe(true);
    }
    const raw = localStorage.getItem('he_desktop_lock_throttle_v1');
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw || '{}')).toMatchObject({ failed: 0 });
    // Новый запуск читает состояние паузы из localStorage (а не из памяти модуля).
    const stillLocked = await verifyDesktopPin('2468', 1_000_000 + 5_000);
    expect(stillLocked.ok).toBe(false);
    expect(stillLocked.locked).toBe(true);
    expect(stillLocked.remainingMs).toBe(25_000);
    const later = await verifyDesktopPin('2468', 1_000_000 + 30_000);
    expect(later.ok).toBe(true);
  });

  it('saveDesktopLock возвращает false при недоступном хранилище', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(saveDesktopLock(loadDesktopLock(), broken)).toBe(false);
  });
});

describe('desktop-lock: Windows Hello (необязательный фактор)', () => {
  it('без PIN Hello не включается', async () => {
    const res = await setDesktopHello(true);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('no-pin');
    expect(res.settings.hello).toBe(false);
    expect(bridgeMocks.isBiometricAvailable).not.toHaveBeenCalled();
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
  });

  it('недоступный Hello → честная ошибка, флаг не сохраняется, PIN работает', async () => {
    await setDesktopPin('4321');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);
    const res = await setDesktopHello(true);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('unavailable');
    expect(loadDesktopLock().hello).toBe(false);
    expect(isDesktopLockEnabled()).toBe(true);
    expect((await verifyDesktopPin('4321')).ok).toBe(true);
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
  });

  it('отмена/ошибка WebAuthn → hello:false, PIN не блокируется', async () => {
    await setDesktopPin('4321');
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(false);
    const res = await setDesktopHello(true);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('failed');
    expect(loadDesktopLock().hello).toBe(false);
    const settings = loadDesktopLock();
    expect(settings.enabled).toBe(true);
    expect((await verifyDesktopPin('4321')).ok).toBe(true);
  });

  it('успешный WebAuthn сохраняет hello:true; выключение снимает ключ', async () => {
    await setDesktopPin('4321');
    const enable = await setDesktopHello(true);
    expect(enable.ok).toBe(true);
    expect(enable.error).toBeNull();
    expect(enable.settings.hello).toBe(true);
    expect(loadDesktopLock().hello).toBe(true);
    expect(bridgeMocks.isBiometricAvailable).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);

    const off = await setDesktopHello(false);
    expect(off.ok).toBe(true);
    expect(loadDesktopLock().hello).toBe(false);
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalledTimes(1);
  });
});
