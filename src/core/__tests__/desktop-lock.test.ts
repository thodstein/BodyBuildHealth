/**
 * desktop-lock.test.ts — Windows-замок приложения: PBKDF2-SHA256 без открытого
 * PIN, политика 4–8 цифр, пауза после 5 неверных попыток, снятие замка,
 * честный Windows Hello (флаг сохраняется только после успешного WebAuthn)
 * и автоблокировка по бездействию (0/5/15/30/60 минут, legacy → 15).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridgeMocks = vi.hoisted(() => ({
  isBiometricAvailable: vi.fn(async () => true),
  authenticateWithBiometrics: vi.fn(async () => true),
  disableBiometrics: vi.fn(),
}));

vi.mock('../native-bridge', () => bridgeMocks);

import {
  DESKTOP_AUTO_LOCK_DEFAULT,
  DESKTOP_AUTO_LOCK_OPTIONS,
  DESKTOP_LOCK_KEY,
  DESKTOP_PIN_ALGO,
  DESKTOP_PIN_COOLDOWN_MS,
  DESKTOP_PIN_ITERATIONS,
  DESKTOP_PIN_MAX_ATTEMPTS,
  DESKTOP_UNLOCK_METHODS,
  DESKTOP_UNLOCK_METHOD_DEFAULT,
  canShowDesktopNativeHelloUnlock,
  canShowDesktopWebAuthnUnlock,
  desktopAutoLockThresholdMs,
  desktopUnlockPolicy,
  disableDesktopLock,
  emptyDesktopLock,
  getDesktopUnlockMethod,
  isDesktopAutoLockDue,
  isDesktopLockEnabled,
  isDesktopUnlockMethodAllowed,
  loadDesktopLock,
  parseDesktopLock,
  resetDesktopPinThrottle,
  saveDesktopLock,
  setDesktopAutoLock,
  setDesktopHello,
  setDesktopPin,
  setDesktopUnlockMethod,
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
    expect(loadDesktopLock()).toEqual({
      version: 1,
      enabled: false,
      pin: null,
      hello: false,
      helloNative: false,
      unlockMethod: 'pin',
      autoLockMinutes: 15,
      updatedAt: '',
    });
    expect(loadDesktopLock()).toEqual(emptyDesktopLock());
    expect(isDesktopLockEnabled()).toBe(false);

    localStorage.setItem(DESKTOP_LOCK_KEY, '{не json');
    expect(loadDesktopLock().enabled).toBe(false);
    expect(isDesktopLockEnabled()).toBe(false);

    localStorage.setItem(DESKTOP_LOCK_KEY, JSON.stringify({ version: 2, enabled: true, pin: null }));
    expect(loadDesktopLock()).toEqual({
      version: 1,
      enabled: false,
      pin: null,
      hello: false,
      helloNative: false,
      unlockMethod: 'pin',
      autoLockMinutes: 15,
      updatedAt: '',
    });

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
    expect(broken.helloNative).toBe(false);
    expect(broken.unlockMethod).toBe('pin');
    expect(isDesktopLockEnabled()).toBe(false);
  });

  it('старый hello:true без unlockMethod читается как WebAuthn (обратная совместимость)', () => {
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
      helloNative: false,
      unlockMethod: 'webauthn',
      autoLockMinutes: 15,
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
  });

  it('старый hello:false без unlockMethod читается как PIN', () => {
    const raw = JSON.stringify({
      version: 1,
      enabled: true,
      pin: { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' },
      hello: false,
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
    const parsed = parseDesktopLock(raw);
    expect(parsed.unlockMethod).toBe('pin');
    expect(parsed.hello).toBe(false);
    expect(parsed.helloNative).toBe(false);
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
    expect(parsed.helloNative).toBe(false);
    expect(parsed.unlockMethod).toBe('pin');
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
      helloNative: false,
      unlockMethod: 'pin',
      autoLockMinutes: 15,
      updatedAt: '2026-12-28T13:00:00.000Z',
    });
    expect(isDesktopLockEnabled()).toBe(false);
    expect(loadDesktopLock().enabled).toBe(false);
    expect(loadDesktopLock().pin).toBeNull();
    expect(loadDesktopLock().hello).toBe(false);
    expect(loadDesktopLock().helloNative).toBe(false);
    expect(loadDesktopLock().unlockMethod).toBe('pin');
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

describe('desktop-lock: единый способ разблокировки (PIN / WebAuthn / нативный Hello)', () => {
  const pin = { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' };

  it('константы и пустая настройка: PIN по умолчанию, флаги Hello выключены', () => {
    expect(DESKTOP_UNLOCK_METHODS).toEqual(['pin', 'webauthn', 'native']);
    expect(DESKTOP_UNLOCK_METHOD_DEFAULT).toBe('pin');
    expect(emptyDesktopLock()).toEqual({
      version: 1,
      enabled: false,
      pin: null,
      hello: false,
      helloNative: false,
      unlockMethod: 'pin',
      autoLockMinutes: 15,
      updatedAt: '',
    });
  });

  it('parseDesktopLock: новая запись native/webauthn нормализуется в согласованные поля', () => {
    const native = parseDesktopLock(
      JSON.stringify({
        version: 1,
        enabled: true,
        pin,
        unlockMethod: 'native',
        helloNative: true,
        hello: false,
        updatedAt: '2026-12-29T10:00:00.000Z',
      }),
    );
    expect(native.unlockMethod).toBe('native');
    expect(native.hello).toBe(false);
    expect(native.helloNative).toBe(true);

    // Канонический unlockMethod:'native' без флага — тоже native (нативный Hello без ключа).
    const nativeCanonical = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, unlockMethod: 'native', hello: false }),
    );
    expect(nativeCanonical.unlockMethod).toBe('native');
    expect(nativeCanonical.helloNative).toBe(true);

    const webauthn = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, unlockMethod: 'webauthn', hello: true, helloNative: true }),
    );
    expect(webauthn.unlockMethod).toBe('webauthn');
    expect(webauthn.hello).toBe(true);
    expect(webauthn.helloNative).toBe(false);

    // Fail-safe: webauthn без зарегистрированного ключа (hello:true) → только PIN.
    const webauthnBroken = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, unlockMethod: 'webauthn', hello: false }),
    );
    expect(webauthnBroken.unlockMethod).toBe('pin');
    expect(webauthnBroken.hello).toBe(false);
    expect(webauthnBroken.helloNative).toBe(false);
  });

  it('parseDesktopLock: legacy helloNative/неизвестный метод и миграция отключённого замка', () => {
    const legacyNative = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, hello: false, helloNative: true }),
    );
    expect(legacyNative.unlockMethod).toBe('native');
    expect(legacyNative.helloNative).toBe(true);

    const unknownWithHello = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, hello: true, unlockMethod: 'biometric' }),
    );
    expect(unknownWithHello.unlockMethod).toBe('webauthn');
    expect(unknownWithHello.hello).toBe(true);

    const unknownOnly = parseDesktopLock(
      JSON.stringify({ version: 1, enabled: true, pin, hello: false, unlockMethod: 'biometric' }),
    );
    expect(unknownOnly.unlockMethod).toBe('pin');

    const disabled = parseDesktopLock(
      JSON.stringify({
        version: 1,
        enabled: false,
        pin: null,
        unlockMethod: 'native',
        helloNative: true,
        hello: true,
      }),
    );
    expect(disabled.enabled).toBe(false);
    expect(disabled.unlockMethod).toBe('pin');
    expect(disabled.hello).toBe(false);
    expect(disabled.helloNative).toBe(false);
  });

  it('селекторы: выключенный замок/без PIN разрешает только ничего (PIN недоступен)', () => {
    for (const settings of [null, undefined, {}, { enabled: false, pin }, { enabled: true, pin: null }]) {
      expect(desktopUnlockPolicy(settings)).toEqual({
        method: 'pin',
        pin: false,
        webauthn: false,
        nativeHello: false,
      });
      expect(getDesktopUnlockMethod(settings)).toBe('pin');
      expect(canShowDesktopWebAuthnUnlock(settings)).toBe(false);
      expect(canShowDesktopNativeHelloUnlock(settings)).toBe(false);
      for (const method of DESKTOP_UNLOCK_METHODS) {
        expect(isDesktopUnlockMethodAllowed(settings, method)).toBe(false);
      }
    }
  });

  it('селекторы: PIN-режим скрывает обе кнопки Hello, но пускает PIN', () => {
    const settings = { enabled: true, pin, hello: false, helloNative: false, unlockMethod: 'pin' as const };
    expect(desktopUnlockPolicy(settings)).toEqual({ method: 'pin', pin: true, webauthn: false, nativeHello: false });
    expect(isDesktopUnlockMethodAllowed(settings, 'pin')).toBe(true);
    expect(isDesktopUnlockMethodAllowed(settings, 'webauthn')).toBe(false);
    expect(isDesktopUnlockMethodAllowed(settings, 'native')).toBe(false);
    expect(canShowDesktopWebAuthnUnlock(settings)).toBe(false);
    expect(canShowDesktopNativeHelloUnlock(settings)).toBe(false);
  });

  it('селекторы: WebAuthn-режим разрешает WebAuthn и PIN, но не нативный Hello', () => {
    const settings = { enabled: true, pin, hello: true, helloNative: false, unlockMethod: 'webauthn' as const };
    expect(desktopUnlockPolicy(settings)).toEqual({
      method: 'webauthn',
      pin: true,
      webauthn: true,
      nativeHello: false,
    });
    expect(getDesktopUnlockMethod(settings)).toBe('webauthn');
    expect(isDesktopUnlockMethodAllowed(settings, 'pin')).toBe(true);
    expect(isDesktopUnlockMethodAllowed(settings, 'webauthn')).toBe(true);
    expect(isDesktopUnlockMethodAllowed(settings, 'native')).toBe(false);
    expect(canShowDesktopWebAuthnUnlock(settings)).toBe(true);
    expect(canShowDesktopNativeHelloUnlock(settings)).toBe(false);
  });

  it('селекторы: native-режим разрешает нативный Hello и PIN, но не WebAuthn', () => {
    const settings = { enabled: true, pin, hello: false, helloNative: true, unlockMethod: 'native' as const };
    expect(desktopUnlockPolicy(settings)).toEqual({
      method: 'native',
      pin: true,
      webauthn: false,
      nativeHello: true,
    });
    expect(getDesktopUnlockMethod(settings)).toBe('native');
    expect(isDesktopUnlockMethodAllowed(settings, 'pin')).toBe(true);
    expect(isDesktopUnlockMethodAllowed(settings, 'webauthn')).toBe(false);
    expect(isDesktopUnlockMethodAllowed(settings, 'native')).toBe(true);
    expect(canShowDesktopWebAuthnUnlock(settings)).toBe(false);
    expect(canShowDesktopNativeHelloUnlock(settings)).toBe(true);
  });

  it('селекторы: несогласованные поля и невалидный метод — fail-safe', () => {
    // webauthn без hello:true не показываем.
    expect(canShowDesktopWebAuthnUnlock({ enabled: true, pin, unlockMethod: 'webauthn', hello: false })).toBe(false);
    expect(getDesktopUnlockMethod({ enabled: true, pin, unlockMethod: 'webauthn', hello: false })).toBe('pin');
    expect(isDesktopUnlockMethodAllowed({ enabled: true, pin, unlockMethod: 'webauthn', hello: false }, 'pin')).toBe(
      true,
    );
    // Старая форма без unlockMethod: hello:true = WebAuthn.
    expect(getDesktopUnlockMethod({ enabled: true, pin, hello: true })).toBe('webauthn');
    expect(isDesktopUnlockMethodAllowed({ enabled: true, pin, hello: true }, 'webauthn')).toBe(true);
    // Невалидный метод в рантайме.
    expect(isDesktopUnlockMethodAllowed({ enabled: true, pin, unlockMethod: 'pin' }, 'bogus' as never)).toBe(false);
  });

  it('setDesktopUnlockMethod: webauthn/native без PIN → no-pin, настройка не меняется', async () => {
    for (const method of ['webauthn', 'native'] as const) {
      const res = await setDesktopUnlockMethod(method, { nativeAvailable: true });
      expect(res.ok).toBe(false);
      expect(res.error).toBe('no-pin');
      expect(res.settings).toEqual(emptyDesktopLock());
      expect(bridgeMocks.isBiometricAvailable).not.toHaveBeenCalled();
      expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
    }
    expect(localStorage.getItem(DESKTOP_LOCK_KEY)).toBeNull();
  });

  it('setDesktopUnlockMethod: невалидный метод → invalid', async () => {
    await setDesktopPin('1234');
    const before = loadDesktopLock();
    const res = await setDesktopUnlockMethod('bogus' as never);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('invalid');
    expect(res.settings).toEqual(before);
    expect(loadDesktopLock().unlockMethod).toBe('pin');
  });

  it('setDesktopUnlockMethod: native без подтверждённой доступности → unavailable, с ней → сохраняется', async () => {
    await setDesktopPin('1234');
    const before = loadDesktopLock();
    const blocked = await setDesktopUnlockMethod('native', { nativeAvailable: false });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toBe('unavailable');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    expect(loadDesktopLock().helloNative).toBe(false);

    const ok = await setDesktopUnlockMethod('native', {
      nativeAvailable: true,
      now: '2026-12-29T12:00:00.000Z',
    });
    expect(ok.ok).toBe(true);
    expect(ok.error).toBeNull();
    expect(ok.settings).toMatchObject({
      enabled: true,
      unlockMethod: 'native',
      hello: false,
      helloNative: true,
      updatedAt: '2026-12-29T12:00:00.000Z',
    });
    expect(loadDesktopLock().unlockMethod).toBe('native');
    expect(loadDesktopLock().helloNative).toBe(true);
    expect(bridgeMocks.isBiometricAvailable).not.toHaveBeenCalled();
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
    expect(bridgeMocks.disableBiometrics).not.toHaveBeenCalled();
  });

  it('setDesktopUnlockMethod: webauthn проходит WebAuthn-подтверждение и сохраняет hello:true', async () => {
    await setDesktopPin('1234');
    const res = await setDesktopUnlockMethod('webauthn', { now: '2026-12-29T12:30:00.000Z' });
    expect(res.ok).toBe(true);
    expect(res.settings).toMatchObject({
      unlockMethod: 'webauthn',
      hello: true,
      helloNative: false,
      updatedAt: '2026-12-29T12:30:00.000Z',
    });
    expect(bridgeMocks.isBiometricAvailable).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);
    expect(loadDesktopLock().unlockMethod).toBe('webauthn');
    expect(loadDesktopLock().hello).toBe(true);
  });

  it('setDesktopUnlockMethod: webauthn unavailable/failed → ошибка, прежний способ сохраняется', async () => {
    await setDesktopPin('1234');
    bridgeMocks.isBiometricAvailable.mockResolvedValue(false);
    const unavailable = await setDesktopUnlockMethod('webauthn');
    expect(unavailable.ok).toBe(false);
    expect(unavailable.error).toBe('unavailable');
    expect(bridgeMocks.authenticateWithBiometrics).not.toHaveBeenCalled();
    expect(loadDesktopLock().unlockMethod).toBe('pin');

    bridgeMocks.isBiometricAvailable.mockResolvedValue(true);
    bridgeMocks.authenticateWithBiometrics.mockResolvedValue(false);
    const failed = await setDesktopUnlockMethod('webauthn');
    expect(failed.ok).toBe(false);
    expect(failed.error).toBe('failed');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    expect(loadDesktopLock().hello).toBe(false);
    expect((await verifyDesktopPin('1234')).ok).toBe(true);
  });

  it('переключение с WebAuthn на native/PIN снимает WebAuthn-ключ; native → PIN его не трогает', async () => {
    await setDesktopPin('1234');
    expect((await setDesktopUnlockMethod('webauthn')).ok).toBe(true);
    bridgeMocks.disableBiometrics.mockClear();

    const toNative = await setDesktopUnlockMethod('native', { nativeAvailable: true });
    expect(toNative.ok).toBe(true);
    expect(toNative.settings).toMatchObject({ unlockMethod: 'native', hello: false, helloNative: true });
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalledTimes(1);

    const toPin = await setDesktopUnlockMethod('pin');
    expect(toPin.ok).toBe(true);
    expect(toPin.settings).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false });
    // Уже не WebAuthn — ключ повторно не снимаем.
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalledTimes(1);

    // Обратно в WebAuthn и сразу в PIN: ключ снимается.
    expect((await setDesktopUnlockMethod('webauthn')).ok).toBe(true);
    const webauthnToPin = await setDesktopUnlockMethod('pin');
    expect(webauthnToPin.ok).toBe(true);
    expect(webauthnToPin.settings).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false });
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalledTimes(2);
  });

  it('setDesktopUnlockMethod: ошибка записи → ok:false, настройка и WebAuthn-ключ не меняются', async () => {
    await setDesktopPin('1234');
    expect((await setDesktopUnlockMethod('webauthn')).ok).toBe(true);
    bridgeMocks.disableBiometrics.mockClear();
    const broken = {
      getItem: (key: string) => localStorage.getItem(key),
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: (key: string) => localStorage.removeItem(key),
    };
    for (const method of ['pin', 'native'] as const) {
      const res = await setDesktopUnlockMethod(method, { storage: broken, nativeAvailable: true });
      expect(res.ok).toBe(false);
      expect(res.error).toBe('storage');
      expect(loadDesktopLock().unlockMethod).toBe('webauthn');
      expect(loadDesktopLock().hello).toBe(true);
    }
    expect(bridgeMocks.disableBiometrics).not.toHaveBeenCalled();
  });

  it('setDesktopUnlockMethod(webauthn): ошибка записи → storage', async () => {
    await setDesktopPin('1234');
    const broken = {
      getItem: (key: string) => localStorage.getItem(key),
      setItem: () => {
        throw new Error('quota');
      },
    };
    const res = await setDesktopUnlockMethod('webauthn', { storage: broken });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('storage');
    expect(loadDesktopLock().unlockMethod).toBe('pin');
    expect(bridgeMocks.authenticateWithBiometrics).toHaveBeenCalledTimes(1);
  });

  it('setDesktopPin сохраняет выбранный способ (native и webauthn), disable сбрасывает', async () => {
    await setDesktopPin('1234');
    expect((await setDesktopUnlockMethod('native', { nativeAvailable: true })).ok).toBe(true);
    const changed = await setDesktopPin('5678');
    expect(changed.ok).toBe(true);
    expect(changed.settings).toMatchObject({ unlockMethod: 'native', hello: false, helloNative: true });
    expect(loadDesktopLock().unlockMethod).toBe('native');

    expect((await setDesktopUnlockMethod('webauthn')).ok).toBe(true);
    const changedAgain = await setDesktopPin('9999');
    expect(changedAgain.settings).toMatchObject({ unlockMethod: 'webauthn', hello: true, helloNative: false });

    const disabled = disableDesktopLock();
    expect(disabled.settings).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false, enabled: false });
  });

  it('setDesktopHello(false) сохраняет native-способ и снимает только WebAuthn-флаг', async () => {
    await setDesktopPin('1234');
    expect((await setDesktopUnlockMethod('native', { nativeAvailable: true })).ok).toBe(true);
    const off = await setDesktopHello(false);
    expect(off.ok).toBe(true);
    expect(off.settings).toMatchObject({ unlockMethod: 'native', hello: false, helloNative: true });
    expect(bridgeMocks.disableBiometrics).toHaveBeenCalled();

    expect((await setDesktopHello(true)).ok).toBe(true);
    expect(loadDesktopLock()).toMatchObject({ unlockMethod: 'webauthn', hello: true, helloNative: false });
    const off2 = await setDesktopHello(false);
    expect(off2.ok).toBe(true);
    expect(off2.settings).toMatchObject({ unlockMethod: 'pin', hello: false, helloNative: false });
  });
});

describe('desktop-lock: автоблокировка по бездействию', () => {
  it('legacy-запись без autoLockMinutes читается как 15 минут', () => {
    expect(DESKTOP_AUTO_LOCK_DEFAULT).toBe(15);
    expect(DESKTOP_AUTO_LOCK_OPTIONS).toEqual([0, 5, 15, 30, 60]);
    const legacy = JSON.stringify({
      version: 1,
      enabled: true,
      pin: { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' },
      hello: false,
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
    const parsed = parseDesktopLock(legacy);
    expect(parsed.autoLockMinutes).toBe(15);
    expect(parsed.enabled).toBe(true);
  });

  it('невалидные 7/999/строка → 15, допустимые 0/5/15/30/60 сохраняются', () => {
    const base = {
      version: 1,
      enabled: true,
      pin: { salt: 'aabb', hash: 'ccdd', iterations: 100000, algo: 'PBKDF2-SHA256' },
      hello: false,
      updatedAt: '2026-12-28T10:00:00.000Z',
    };
    for (const bad of [7, 999, -5, '30', null]) {
      expect(parseDesktopLock(JSON.stringify({ ...base, autoLockMinutes: bad })).autoLockMinutes).toBe(15);
    }
    for (const ok of [0, 5, 15, 30, 60] as const) {
      expect(parseDesktopLock(JSON.stringify({ ...base, autoLockMinutes: ok })).autoLockMinutes).toBe(ok);
    }
  });

  it('setDesktopAutoLock отклоняет недопустимые значения и выключенный замок', async () => {
    const disabled = setDesktopAutoLock(30);
    expect(disabled.ok).toBe(false);
    expect(disabled.settings.autoLockMinutes).toBe(15);
    expect(localStorage.getItem(DESKTOP_LOCK_KEY)).toBeNull();

    await setDesktopPin('1234');
    for (const bad of [7, 999, -5, Number.NaN]) {
      const res = setDesktopAutoLock(bad);
      expect(res.ok).toBe(false);
      expect(res.settings.autoLockMinutes).toBe(15);
    }
    expect(loadDesktopLock().autoLockMinutes).toBe(15);
  });

  it('setDesktopAutoLock сохраняет выбор при включённом замке и пишет в хранилище', async () => {
    await setDesktopPin('1234');
    const res = setDesktopAutoLock(30, { now: '2026-12-28T14:00:00.000Z' });
    expect(res.ok).toBe(true);
    expect(res.settings.autoLockMinutes).toBe(30);
    expect(res.settings.updatedAt).toBe('2026-12-28T14:00:00.000Z');
    expect(loadDesktopLock().autoLockMinutes).toBe(30);
    expect(JSON.parse(localStorage.getItem(DESKTOP_LOCK_KEY) || '{}').autoLockMinutes).toBe(30);

    const off = setDesktopAutoLock(0);
    expect(off.ok).toBe(true);
    expect(off.settings.autoLockMinutes).toBe(0);
    expect(loadDesktopLock().autoLockMinutes).toBe(0);
  });

  it('setDesktopPin сохраняет выбранную автоблокировку, а disable сбрасывает её на 15', async () => {
    await setDesktopPin('1234');
    expect(setDesktopAutoLock(60).ok).toBe(true);

    const changed = await setDesktopPin('5678');
    expect(changed.ok).toBe(true);
    expect(changed.settings.autoLockMinutes).toBe(60);
    expect(loadDesktopLock().autoLockMinutes).toBe(60);

    const helloOn = await setDesktopHello(true);
    expect(helloOn.ok).toBe(true);
    expect(helloOn.settings.autoLockMinutes).toBe(60);
    expect(loadDesktopLock().hello).toBe(true);
    expect(loadDesktopLock().autoLockMinutes).toBe(60);

    const disabled = disableDesktopLock();
    expect(disabled.ok).toBe(true);
    expect(disabled.settings.autoLockMinutes).toBe(15);
    expect(loadDesktopLock().autoLockMinutes).toBe(15);

    const reenabled = await setDesktopPin('2468');
    expect(reenabled.ok).toBe(true);
    expect(reenabled.settings.autoLockMinutes).toBe(15);
  });

  it('setDesktopAutoLock при ошибке записи/без хранилища не меняет настройку', async () => {
    await setDesktopPin('1234');
    expect(setDesktopAutoLock(30).ok).toBe(true);
    const broken = {
      getItem: (key: string) => localStorage.getItem(key),
      setItem: () => {
        throw new Error('quota');
      },
    };
    const failed = setDesktopAutoLock(60, { storage: broken });
    expect(failed.ok).toBe(false);
    expect(failed.settings.autoLockMinutes).toBe(30);
    expect(loadDesktopLock().autoLockMinutes).toBe(30);
    expect(setDesktopAutoLock(60, { storage: null }).ok).toBe(false);
  });

  it('desktopAutoLockThresholdMs: 0 выключена, 15 → 900000, null/невалид → 0', () => {
    expect(desktopAutoLockThresholdMs({ autoLockMinutes: 0 })).toBe(0);
    expect(desktopAutoLockThresholdMs({ autoLockMinutes: 5 })).toBe(5 * 60_000);
    expect(desktopAutoLockThresholdMs({ autoLockMinutes: 15 })).toBe(15 * 60_000);
    expect(desktopAutoLockThresholdMs({ autoLockMinutes: 60 })).toBe(60 * 60_000);
    expect(desktopAutoLockThresholdMs(null)).toBe(0);
    expect(desktopAutoLockThresholdMs(undefined)).toBe(0);
    expect(desktopAutoLockThresholdMs({ autoLockMinutes: 7 as never })).toBe(0);
  });

  it('isDesktopAutoLockDue: выключена/ниже порога → false, на пороге и выше → true', () => {
    expect(isDesktopAutoLockDue({ autoLockMinutes: 0 }, 999_999)).toBe(false);
    expect(isDesktopAutoLockDue(null, 999_999)).toBe(false);
    expect(isDesktopAutoLockDue(undefined, 999_999)).toBe(false);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 15 }, 899)).toBe(false);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 15 }, 900)).toBe(true);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 15 }, 901)).toBe(true);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 15 }, -1)).toBe(false);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 15 }, Number.NaN)).toBe(false);
    expect(isDesktopAutoLockDue({ autoLockMinutes: 5 }, Number.POSITIVE_INFINITY)).toBe(false);
  });
});
