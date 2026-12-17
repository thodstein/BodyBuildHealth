import { describe, expect, it } from 'vitest';
import {
  COACH_PIN_COOLDOWN_MS,
  COACH_PIN_MAX_ATTEMPTS,
  COACH_PIN_THROTTLE_KEY,
  clampAutoLock,
  clearCoachPinThrottle,
  createCoachLock,
  disableCoachLock,
  emptyCoachLock,
  emptyCoachPinThrottle,
  isCoachUnlocked,
  parseCoachLock,
  parseCoachPinThrottle,
  pinPolicyError,
  pinThrottleRemainingMs,
  readCoachLock,
  readCoachPinThrottle,
  readUnlockedAt,
  registerCoachPinFailure,
  resetCoachLock,
  setCoachLockBiometry,
  spaceIdleExpired,
  verifyCoachPin,
  verifyCoachPinThrottled,
  writeCoachLock,
  writeCoachPinThrottle,
  writeUnlockedAt,
} from '../coach-lock.engine';

const memory = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    dump: () => map,
  };
};

describe('правила PIN', () => {
  it('4–8 цифр; короче/длиннее/буквы — понятная причина', () => {
    expect(pinPolicyError('1234')).toBeNull();
    expect(pinPolicyError('12345678')).toBeNull();
    expect(pinPolicyError('123')).toBe('short');
    expect(pinPolicyError('123456789')).toBe('long');
    expect(pinPolicyError('12a4')).toBe('nondigit');
  });

  it('автовыход ограничен 1..240 минутами, 0 — выключен', () => {
    expect(clampAutoLock(0)).toBe(0);
    expect(clampAutoLock(-5)).toBe(0);
    expect(clampAutoLock(7)).toBe(7);
    expect(clampAutoLock(9999)).toBe(240);
    expect(clampAutoLock(Number.NaN)).toBe(15);
  });
});

describe('хранение и проверка', () => {
  it('PIN не хранится в открытом виде; правильный проходит, чужой — нет', async () => {
    const { settings, error } = await createCoachLock('2468', { salt: 'fixed', now: '2026-11-05T10:00:00.000Z' });
    expect(error).toBeNull();
    expect(settings?.enabled).toBe(true);
    expect(settings?.hash).not.toContain('2468');
    expect(await verifyCoachPin(settings!, '2468')).toBe(true);
    expect(await verifyCoachPin(settings!, '2469')).toBe(false);
    expect(await verifyCoachPin(settings!, '24680')).toBe(false);
  });

  it('создание с негодным PIN ничего не включает', async () => {
    const { settings, error } = await createCoachLock('12');
    expect(settings).toBeNull();
    expect(error).toBe('short');
  });

  it('выключение стирает хэш и соль', async () => {
    const { settings } = await createCoachLock('1234', { salt: 's' });
    const off = disableCoachLock(settings!, { now: '2026-11-05T11:00:00.000Z' });
    expect(off.enabled).toBe(false);
    expect(off.hash).toBe('');
    expect(off.salt).toBe('');
    expect(await verifyCoachPin(off, '1234')).toBe(false);
  });

  it('запись/чтение настройки, битый JSON и чужая версия — выключено', async () => {
    const storage = memory();
    const { settings } = await createCoachLock('4321', { salt: 's' });
    writeCoachLock(storage, settings!);
    expect(readCoachLock(storage).enabled).toBe(true);
    expect(readCoachLock({ getItem: () => '{oops' }).enabled).toBe(false);
    expect(parseCoachLock(JSON.stringify({ version: 2, enabled: true, hash: 'x' })).enabled).toBe(false);
    // enabled без хэша — не защита, считаем выключенным.
    expect(parseCoachLock(JSON.stringify({ version: 1, enabled: true })).enabled).toBe(false);
  });
});

describe('сессия: автовыход', () => {
  const settings = {
    ...emptyCoachLock(),
    enabled: true,
    hash: 'x',
    salt: 's',
    autoLockMin: 15,
  };

  it('без PIN профиль всегда разблокирован', () => {
    expect(isCoachUnlocked(emptyCoachLock(), null, Date.now())).toBe(true);
  });

  it('с PIN и без отметки — закрыт', () => {
    expect(isCoachUnlocked(settings, null, Date.parse('2026-11-05T10:00:00.000Z'))).toBe(false);
  });

  it('после входа — открыт, через 15 минут бездействия — нет', () => {
    const at = '2026-11-05T10:00:00.000Z';
    expect(isCoachUnlocked(settings, at, Date.parse('2026-11-05T10:14:59.000Z'))).toBe(true);
    expect(isCoachUnlocked(settings, at, Date.parse('2026-11-05T10:15:01.000Z'))).toBe(false);
  });

  it('автовыход «выкл» (0) держит сессию, пока её не закроют вручную', () => {
    const forever = { ...settings, autoLockMin: 0 };
    expect(isCoachUnlocked(forever, '2020-01-01T00:00:00.000Z', Date.now())).toBe(true);
  });

  it('сброс отметки закрывает профиль', () => {
    const storage = memory();
    writeUnlockedAt(storage, '2026-11-05T10:00:00.000Z');
    expect(storage.dump().size).toBe(1);
    writeUnlockedAt(storage, null);
    expect(storage.dump().size).toBe(0);
  });
});

describe('возврат из данных атлета', () => {
  it('по умолчанию выключен: настройка не появляется «сама»', () => {
    expect(emptyCoachLock().autoExitSpaceMin).toBe(0);
    expect(parseCoachLock(JSON.stringify({ version: 1 })).autoExitSpaceMin).toBe(0);
  });

  it('включённый возврат сохраняется и переживает смену PIN', async () => {
    const { settings } = await createCoachLock('1234', { salt: 's', autoExitSpaceMin: 15 });
    expect(settings?.autoExitSpaceMin).toBe(15);
    const parsed = parseCoachLock(JSON.stringify(settings));
    expect(parsed.autoExitSpaceMin).toBe(15);
    const replaced = await createCoachLock('5678', { autoExitSpaceMin: parsed.autoExitSpaceMin });
    expect(replaced.settings?.autoExitSpaceMin).toBe(15);
  });

  it('бездействие считается только после заданного времени; 0 — никогда', () => {
    const start = Date.parse('2026-11-05T10:00:00.000Z');
    expect(spaceIdleExpired(5, start, start + 4 * 60_000)).toBe(false);
    expect(spaceIdleExpired(5, start, start + 5 * 60_000)).toBe(true);
    expect(spaceIdleExpired(0, start, start + 1000 * 60_000)).toBe(false);
    // Битое время не должно выглядеть как «пора выходить».
    expect(spaceIdleExpired(5, Number.NaN, start)).toBe(false);
  });

  it('биометрия живёт только вместе с PIN', async () => {
    const { settings } = await createCoachLock('1234', { salt: 's', biometry: true });
    expect(settings?.biometry).toBe(true);
    expect(parseCoachLock(JSON.stringify(settings)).biometry).toBe(true);
    // Флаг без PIN — не защита: считаем выключенным.
    expect(parseCoachLock(JSON.stringify({ ...settings, enabled: false })).biometry).toBe(false);
    expect(setCoachLockBiometry(emptyCoachLock(), true).biometry).toBe(false);
    // Выключение PIN снимает и биометрию.
    expect(disableCoachLock(settings!).biometry).toBe(false);
  });
});

describe('сброс доступа («забыли PIN»)', () => {
  it('снимает PIN-настройку, отметку разблокировки и счётчик попыток', async () => {
    const storage = memory();
    const { settings } = await createCoachLock('1357', { salt: 's' });
    writeCoachLock(storage, settings!);
    writeUnlockedAt(storage, '2026-11-05T10:00:00.000Z');
    writeCoachPinThrottle(storage, { version: 1, fails: 3, lockedUntil: 0 });

    expect(resetCoachLock(storage)).toBe(true);
    expect(readCoachLock(storage).enabled).toBe(false);
    expect(readCoachLock(storage).hash).toBe('');
    expect(readUnlockedAt(storage)).toBeNull();
    expect(readCoachPinThrottle(storage)).toEqual(emptyCoachPinThrottle());
    expect(isCoachUnlocked(readCoachLock(storage), null, Date.now())).toBe(true);
  });

  it('если хранилище не даёт снять — возвращает false и не врёт об успехе', () => {
    const storage = memory();
    const locked = {
      ...storage,
      removeItem: () => {
        throw new Error('QuotaExceededError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    writeCoachLock(storage, {
      ...emptyCoachLock(),
      enabled: true,
      hash: 'h',
      salt: 's',
    });
    expect(resetCoachLock(locked)).toBe(false);
    expect(readCoachLock(storage).enabled).toBe(true);
  });
});

describe('защита от перебора PIN', () => {
  const now = Date.parse('2026-11-05T10:00:00.000Z');

  it('после 5 неверных попыток — пауза 30 с, затем счёт заново', () => {
    let throttle = emptyCoachPinThrottle();
    for (let i = 1; i < COACH_PIN_MAX_ATTEMPTS; i++) {
      throttle = registerCoachPinFailure(throttle, now);
      expect(throttle.fails).toBe(i);
      expect(throttle.lockedUntil).toBe(0);
      expect(pinThrottleRemainingMs(throttle, now)).toBe(0);
    }
    throttle = registerCoachPinFailure(throttle, now);
    expect(throttle.fails).toBe(0);
    expect(throttle.lockedUntil).toBe(now + COACH_PIN_COOLDOWN_MS);
    expect(pinThrottleRemainingMs(throttle, now)).toBe(COACH_PIN_COOLDOWN_MS);
    // Во время паузы новые «неверные» попытки не продлевают её.
    expect(registerCoachPinFailure(throttle, now + 5_000)).toEqual(throttle);
    // Пауза не навсегда: через 30 с снова можно пробовать.
    const after = now + COACH_PIN_COOLDOWN_MS;
    expect(pinThrottleRemainingMs(throttle, after)).toBe(0);
    const again = registerCoachPinFailure(throttle, after);
    expect(again.fails).toBe(1);
    expect(again.lockedUntil).toBe(0);
  });

  it('счётчик читается/пишется, битый JSON и очистка — безопасны', () => {
    const storage = memory();
    writeCoachPinThrottle(storage, { version: 1, fails: 4, lockedUntil: 0 });
    expect(readCoachPinThrottle(storage)).toEqual({ version: 1, fails: 4, lockedUntil: 0 });
    expect(parseCoachPinThrottle('{oops')).toEqual(emptyCoachPinThrottle());
    expect(parseCoachPinThrottle(JSON.stringify({ version: 2, fails: 9 }))).toEqual(emptyCoachPinThrottle());
    // Значения ограничены, чтобы битый файл не заблокировал навсегда.
    expect(parseCoachPinThrottle(JSON.stringify({ version: 1, fails: 99, lockedUntil: -5 }))).toEqual({
      version: 1,
      fails: COACH_PIN_MAX_ATTEMPTS,
      lockedUntil: 0,
    });
    clearCoachPinThrottle(storage);
    expect(storage.dump().has(COACH_PIN_THROTTLE_KEY)).toBe(false);
    expect(readCoachPinThrottle(storage)).toEqual(emptyCoachPinThrottle());
  });

  it('resetCoachLock очищает и счётчик попыток', () => {
    const storage = memory();
    writeCoachPinThrottle(storage, { version: 1, fails: 5, lockedUntil: 123 });
    expect(resetCoachLock(storage)).toBe(true);
    expect(storage.dump().has(COACH_PIN_THROTTLE_KEY)).toBe(false);
  });

  it('время в прошлом не запирает навсегда', () => {
    const throttle = { version: 1 as const, fails: 0, lockedUntil: now - 1 };
    expect(pinThrottleRemainingMs(throttle, now)).toBe(0);
    expect(registerCoachPinFailure(throttle, now).fails).toBe(1);
  });

  it('verifyCoachPinThrottled: после 5 неверных — пауза, во время неё даже верный PIN не проверяется', async () => {
    const storage = memory();
    const { settings } = await createCoachLock('2468', { salt: 's' });
    writeCoachLock(storage, settings!);

    for (let i = 1; i < COACH_PIN_MAX_ATTEMPTS; i++) {
      const r = await verifyCoachPinThrottled(storage, '0000', now);
      expect(r).toMatchObject({
        ok: false,
        throttled: false,
        remainingMs: 0,
        attemptsLeft: COACH_PIN_MAX_ATTEMPTS - i,
      });
    }
    const locked = await verifyCoachPinThrottled(storage, '0000', now);
    expect(locked).toMatchObject({ ok: false, throttled: false, attemptsLeft: 0 });
    expect(locked.remainingMs).toBe(COACH_PIN_COOLDOWN_MS);
    expect(readCoachPinThrottle(storage).lockedUntil).toBe(now + COACH_PIN_COOLDOWN_MS);

    const during = await verifyCoachPinThrottled(storage, '2468', now + 10_000);
    expect(during).toMatchObject({
      ok: false,
      throttled: true,
      remainingMs: COACH_PIN_COOLDOWN_MS - 10_000,
      attemptsLeft: 0,
    });

    const after = await verifyCoachPinThrottled(storage, '2468', now + COACH_PIN_COOLDOWN_MS);
    expect(after).toMatchObject({ ok: true, throttled: false, remainingMs: 0 });
    expect(readCoachPinThrottle(storage)).toEqual(emptyCoachPinThrottle());
  });

  it('verifyCoachPinThrottled: верный PIN до паузы очищает счётчик неверных попыток', async () => {
    const storage = memory();
    const { settings } = await createCoachLock('2468', { salt: 's' });
    writeCoachLock(storage, settings!);
    await verifyCoachPinThrottled(storage, '1111', now);
    expect(readCoachPinThrottle(storage).fails).toBe(1);
    const ok = await verifyCoachPinThrottled(storage, '2468', now + 1000);
    expect(ok).toMatchObject({ ok: true, throttled: false, remainingMs: 0 });
    expect(readCoachPinThrottle(storage)).toEqual(emptyCoachPinThrottle());
  });
});
