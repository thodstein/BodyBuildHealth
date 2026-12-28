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
  desktopAutoLockThresholdMs,
  disableDesktopLock,
  isDesktopAutoLockDue,
  isDesktopLockEnabled,
  loadDesktopLock,
  parseDesktopLock,
  resetDesktopPinThrottle,
  saveDesktopLock,
  setDesktopAutoLock,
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
    expect(loadDesktopLock()).toEqual({
      version: 1,
      enabled: false,
      pin: null,
      hello: false,
      autoLockMinutes: 15,
      updatedAt: '',
    });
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
      autoLockMinutes: 15,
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
      autoLockMinutes: 15,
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
