/**
 * coach-lock-ui.test.tsx — PIN и журнал действий в профиле тренера.
 *
 * Проверяем обещания:
 *  • без PIN профиль открыт (по умолчанию ничего не блокируется);
 *  • с PIN и без разблокировки виден ТОЛЬКО экран ввода — ни карточек, ни данных;
 *  • правильный PIN открывает, неправильный — нет;
 *  • выключить PIN можно только зная текущий;
 *  • действия пишутся в журнал без имён и текстов.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

vi.mock('../../../../core/db', () => ({
  readSpaceStores: vi.fn(async () => ({})),
  writeSpaceStores: vi.fn(async () => undefined),
  spaceDbRecordCount: vi.fn(async () => 0),
  listSpaceDatabaseIds: vi.fn(async () => null),
}));

const shareCalls = vi.hoisted(() => ({ saved: [] as { name: string; text: string }[] }));

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    isBiometricAvailable: vi.fn(async () => true),
    authenticateWithBiometrics: vi.fn(async () => true),
  };
});

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string) => {
    shareCalls.saved.push({ name, text });
    return 'shared';
  }),
  shareOutcomeLabel: vi.fn(() => 'файл сохранён'),
  printHtmlApk: vi.fn(async () => 'shared'),
  copyOrShareText: vi.fn(async () => 'shared'),
}));

import { ProfileCoachTab } from '../ProfileCoachTab';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import {
  COACH_LOCK_KEY,
  COACH_UNLOCK_KEY,
  createCoachLock,
  emptyCoachPinThrottle,
  readCoachLock,
  readCoachPinThrottle,
  writeCoachLock,
  writeCoachPinThrottle,
} from '../../../../engines/coach/coach-lock.engine';
import { readCoachAudit } from '../../../../engines/coach/coach-audit.engine';
import { _resetDataSpaceCache } from '../../../../core/data-space';
import { runBackInterceptors } from '../../../../core/native-bridge';

const seedAthletes = (n = 1) => {
  let s = setCoachEnabled(emptyCoachState(), true);
  for (let i = 1; i <= n; i++) {
    s = addCoachAthlete(s, { name: `Атлет ${i}` }, { id: `a${i}`, now: '2026-11-05T10:00:00.000Z' }).state;
  }
  writeCoachState(localStorage, s);
};

/** Подменяет только localStorage.setItem: читает/пишет остальное в настоящий. */
function installThrowingStorage(shouldThrow: (key: string) => boolean) {
  const real = window.localStorage;
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (shouldThrow(key)) throw new Error('QuotaExceededError');
      real.setItem(key, value);
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (i: number) => real.key(i),
    get length() {
      return real.length;
    },
  } as unknown as Storage;
  return vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  shareCalls.saved = [];
  _resetDataSpaceCache();
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
});

describe('PIN по желанию', () => {
  it('по умолчанию PIN выключен и профиль не блокируется', () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="locked"]')).toBeNull();
    expect(container.querySelector('[data-coach="lock-card"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="lock-enable-open"]')?.textContent).toContain('Включить PIN');
  });

  it('включение PIN сохраняет настройку и пишет событие в журнал', async () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="lock-pin"]') as HTMLElement, { target: { value: '2468' } });
    fireEvent.change(container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLElement, {
      target: { value: '2468' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);

    // PBKDF2 (100k итераций) под нагрузкой может не уложиться в дефолтную секунду waitFor.
    await waitFor(() => expect(readCoachLock(localStorage).enabled).toBe(true), { timeout: 10_000 });
    expect(readCoachLock(localStorage).hash).not.toContain('2468');
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).toContain('pin-enabled');
    // Включили PIN — текущая сессия не выкидывается: человек только что ввёл код.
    expect(container.querySelector('[data-coach="locked"]')).toBeNull();
    expect(container.querySelector('[data-coach="lock-disable-open"]')).not.toBeNull();
  });

  it('если запись PIN не прошла — форма остаётся с введённым кодом, журнал не пишется', async () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="lock-pin"]') as HTMLElement, { target: { value: '2468' } });
    fireEvent.change(container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLElement, {
      target: { value: '2468' },
    });
    const spy = installThrowingStorage((key) => key === COACH_LOCK_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);
      await waitFor(
        () => expect(container.querySelector('[data-coach="lock-error"]')?.textContent).toContain('Не хватило места'),
        { timeout: 10_000 },
      );
      // Форму не сбросили: PIN и подтверждение на месте, режим ввода открыт.
      expect(container.querySelector('[data-coach="lock-enable"]')).not.toBeNull();
      expect((container.querySelector('[data-coach="lock-pin"]') as HTMLInputElement).value).toBe('2468');
      expect((container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLInputElement).value).toBe('2468');
      // Состояние и журнал не изменились.
      expect(readCoachLock(localStorage).enabled).toBe(false);
      expect(readCoachAudit(localStorage).items.map((e) => e.kind)).not.toContain('pin-enabled');
      expect(container.querySelector('[data-coach="state-error"]')?.textContent).toContain('Не хватило места');
    } finally {
      spy.mockRestore();
    }
  });

  it('после включения PIN сессия не блокируется при активности, а без неё — блокируется', async () => {
    seedAthletes(1);
    // Подменяем только Date и интервалы: PBKDF2 и waitFor работают на настоящих таймерах.
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date('2026-11-05T10:00:00.000Z'),
    });
    try {
      const { container } = render(<ProfileCoachTab />);
      fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
      fireEvent.change(container.querySelector('[data-coach="lock-pin"]') as HTMLElement, {
        target: { value: '2468' },
      });
      fireEvent.change(container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLElement, {
        target: { value: '2468' },
      });
      fireEvent.click(container.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);
      await waitFor(() => expect(readCoachLock(localStorage).enabled).toBe(true), { timeout: 10_000 });
      expect(sessionStorage.getItem(COACH_UNLOCK_KEY)).toBeTruthy();
      expect(container.querySelector('[data-coach="locked"]')).toBeNull();

      // Автовыход через минуту: интервал проверяет сессию каждые 30 с.
      fireEvent.click(container.querySelector('[data-coach="lock-auto-option"][data-value="1"]') as HTMLElement);
      expect(readCoachLock(localStorage).autoLockMin).toBe(1);

      // Без действий 30 с — сессия ещё открыта (раньше таймер локировал сразу).
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(container.querySelector('[data-coach="locked"]')).toBeNull();

      // Активность чаще интервала автовыхода держит сессию открытой.
      for (let i = 0; i < 4; i++) {
        act(() => {
          vi.advanceTimersByTime(25_000);
          window.dispatchEvent(new Event('pointerdown'));
        });
        expect(container.querySelector('[data-coach="locked"]')).toBeNull();
      }

      // А без активности дольше минуты — замок закрывается.
      act(() => {
        vi.advanceTimersByTime(100_000);
      });
      expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('включение нового PIN сбрасывает старую паузу после неверных попыток', async () => {
    seedAthletes(0);
    writeCoachPinThrottle(localStorage, { version: 1, fails: 4, lockedUntil: Date.now() + 30_000 });
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="lock-pin"]') as HTMLElement, { target: { value: '2468' } });
    fireEvent.change(container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLElement, {
      target: { value: '2468' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);

    await waitFor(() => expect(readCoachLock(localStorage).enabled).toBe(true), { timeout: 10_000 });
    expect(readCoachPinThrottle(localStorage)).toEqual(emptyCoachPinThrottle());
  });

  it('возврат на вкладку закрывает профиль сразу после истечения автовыхода', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed', autoLockMin: 1 });
    writeCoachLock(localStorage, settings!);
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date('2026-11-05T10:00:00.000Z'),
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    try {
      sessionStorage.setItem(COACH_UNLOCK_KEY, '2026-11-05T10:00:00.000Z');
      const { container } = render(<ProfileCoachTab />);
      expect(container.querySelector('[data-coach="locked"]')).toBeNull();
      expect(container.querySelector('[data-coach="athlete"]')).not.toBeNull();

      // 30-секундный таймер не тикал: время ушло, пока вкладка была в фоне.
      vi.setSystemTime(new Date('2026-11-05T10:01:05.000Z'));
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
      expect(container.querySelector('[data-coach="athlete"]')).toBeNull();
      expect(sessionStorage.getItem(COACH_UNLOCK_KEY)).toBeNull();
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
      vi.useRealTimers();
    }
  });

  it('фокус окна после истечения автовыхода закрывает профиль сразу', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed', autoLockMin: 1 });
    writeCoachLock(localStorage, settings!);
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date('2026-11-05T10:00:00.000Z'),
    });
    try {
      sessionStorage.setItem(COACH_UNLOCK_KEY, '2026-11-05T10:00:00.000Z');
      const { container } = render(<ProfileCoachTab />);
      expect(container.querySelector('[data-coach="locked"]')).toBeNull();

      vi.setSystemTime(new Date('2026-11-05T10:01:05.000Z'));
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('несовпадающее подтверждение не включает PIN', async () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="lock-pin"]') as HTMLElement, { target: { value: '2468' } });
    fireEvent.change(container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLElement, {
      target: { value: '2469' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);
    await waitFor(
      () => {
        const el = container.querySelector('[data-coach="lock-error"]');
        expect(el).not.toBeNull();
        expect(el!.textContent).toContain('не совпадают');
      },
      { timeout: 10_000 },
    );
    expect(readCoachLock(localStorage).enabled).toBe(false);
  });

  it('с PIN и без разблокировки виден только экран входа; правильный PIN открывает', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    // Никаких карточек и цифр за замком.
    expect(container.querySelector('[data-coach="athlete"]')).toBeNull();
    expect(container.querySelector('[data-coach="athletes"]')).toBeNull();

    fireEvent.change(container.querySelector('[data-coach="lock-unlock-pin"]') as HTMLElement, {
      target: { value: '0000' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-unlock"]') as HTMLElement);
    await waitFor(
      () => {
        const el = container.querySelector('[data-coach="lock-unlock-error"]');
        expect(el).not.toBeNull();
        expect(el!.textContent).toContain('не подошёл');
      },
      { timeout: 10_000 },
    );
    expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();

    fireEvent.change(container.querySelector('[data-coach="lock-unlock-pin"]') as HTMLElement, {
      target: { value: '1357' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-unlock"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="locked"]')).toBeNull(), { timeout: 10_000 });
    expect(container.querySelector('[data-coach="athlete"]')).not.toBeNull();
    expect(sessionStorage.getItem(COACH_UNLOCK_KEY)).toBeTruthy();
  });

  it('выключить PIN можно только зная текущий', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="locked"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-coach="lock-disable-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="lock-disable-pin"]') as HTMLElement, {
      target: { value: '9999' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-disable-save"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="lock-error"]')).not.toBeNull(), {
      timeout: 10_000,
    });
    expect(readCoachLock(localStorage).enabled).toBe(true);

    fireEvent.change(container.querySelector('[data-coach="lock-disable-pin"]') as HTMLElement, {
      target: { value: '1357' },
    });
    fireEvent.click(container.querySelector('[data-coach="lock-disable-save"]') as HTMLElement);
    await waitFor(() => expect(readCoachLock(localStorage).enabled).toBe(false), { timeout: 10_000 });
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).toContain('pin-disabled');
  });

  it('автовыход меняется и сохраняется', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed', autoLockMin: 15 });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-auto-option"][data-value="5"]') as HTMLElement);
    expect(readCoachLock(localStorage).autoLockMin).toBe(5);
    expect(
      container.querySelector('[data-coach="lock-auto-option"][data-value="5"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('нет нативных select и checkbox: автовыход и возврат — группы кнопок, биометрия — switch', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed', autoLockMin: 15 });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());

    const { container } = render(<ProfileCoachTab />);
    const card = container.querySelector('[data-coach="lock-card"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector('select')).toBeNull();
    expect(card.querySelector('input[type="checkbox"]')).toBeNull();

    const auto = container.querySelector('[data-coach="lock-auto"]') as HTMLElement;
    expect(auto.getAttribute('role')).toBe('group');
    expect(auto.querySelectorAll('[data-coach="lock-auto-option"]')).toHaveLength(6);
    fireEvent.click(auto.querySelector('[data-coach="lock-auto-option"][data-value="5"]') as HTMLElement);
    expect(readCoachLock(localStorage).autoLockMin).toBe(5);
    expect(auto.querySelector('[data-coach="lock-auto-option"][data-value="5"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );

    const exit = container.querySelector('[data-coach="space-exit"]') as HTMLElement;
    expect(exit.getAttribute('role')).toBe('group');
    expect(exit.querySelectorAll('[data-coach="space-exit-option"]').length).toBe(5);
    fireEvent.click(exit.querySelector('[data-coach="space-exit-option"][data-value="5"]') as HTMLElement);
    expect(readCoachLock(localStorage).autoExitSpaceMin).toBe(5);
    expect(exit.querySelector('[data-coach="space-exit-option"][data-value="5"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );

    const bio = await waitFor(() => {
      const el = container.querySelector('[data-coach="lock-biometry"]') as HTMLElement | null;
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(bio.getAttribute('role')).toBe('switch');
    const before = readCoachLock(localStorage).biometry;
    fireEvent.click(bio);
    expect(bio.getAttribute('aria-checked')).toBe(String(!before));
    expect(readCoachLock(localStorage).biometry).toBe(!before);
  });

  it('вход в чужие данные просит PIN до переключения, а не после', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());

    const { container } = render(<ProfileCoachTab />);
    const enter = container.querySelector('[data-coach="enter-space"]') as HTMLElement;
    expect(enter).not.toBeNull();
    fireEvent.click(enter);

    // Пространство ещё не переключено: диалог, а не перезагрузка в чужой профиль.
    expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
    // Диалог выше угловой кнопки тренера (1180) и плавающих инструментов App (1000).
    expect((container.querySelector('[data-coach="pin-dialog"]') as HTMLElement).style.zIndex).toBe('1300');
    expect(container.querySelector('[data-coach="pin-dialog"]')?.textContent).toContain('чужое пространство');
    fireEvent.click(container.querySelector('[data-coach="pin-dialog-cancel"]') as HTMLElement);
    expect(container.querySelector('[data-coach="pin-dialog"]')).toBeNull();
  });

  it('биометрия включается только с PIN и открывает профиль', async () => {
    seedAthletes(1);
    const { setCoachLockBiometry, readCoachLock: read } = await import('../../../../engines/coach/coach-lock.engine');
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    // Включаем биометрию через движок: настройка «только с PIN».
    writeCoachLock(localStorage, setCoachLockBiometry(settings!, true));
    expect(read(localStorage).biometry).toBe(true);

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    const bio = await waitFor(() => {
      const el = container.querySelector('[data-coach="lock-unlock-bio"]') as HTMLElement | null;
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    fireEvent.click(bio);
    await waitFor(() => expect(container.querySelector('[data-coach="locked"]')).toBeNull());
    expect(sessionStorage.getItem(COACH_UNLOCK_KEY)).toBeTruthy();
  });

  it('без PIN биометрия не включается — она бы ничего не защищала', async () => {
    const { emptyCoachLock, setCoachLockBiometry } = await import('../../../../engines/coach/coach-lock.engine');
    expect(setCoachLockBiometry(emptyCoachLock(), true).biometry).toBe(false);
  });
});

describe('забыли PIN: сброс доступа, пауза после перебора, аппаратная «назад»', () => {
  it('двухшаговый сброс: предупреждение честное, «Оставить PIN» не меняет, подтверждение снимает PIN', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    writeCoachPinThrottle(localStorage, { version: 1, fails: 4, lockedUntil: Date.now() + 30_000 });

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    const ask = container.querySelector('[data-coach="lock-reset-ask"]') as HTMLElement;
    expect(ask).not.toBeNull();
    expect(ask.textContent).toContain('Забыли PIN');
    expect(Math.max(parseFloat(ask.style.minHeight) || 0, parseFloat(ask.style.height) || 0)).toBeGreaterThanOrEqual(
      44,
    );

    fireEvent.click(ask);
    const confirm = container.querySelector('[data-coach="lock-reset-confirm"]') as HTMLElement;
    expect(confirm).not.toBeNull();
    expect(confirm.textContent).toContain('не шифровал');
    expect(confirm.textContent).toContain('останутся на месте');
    // Первый шаг ещё ничего не сбросил.
    expect(readCoachLock(localStorage).enabled).toBe(true);

    const cancel = container.querySelector('[data-coach="lock-reset-cancel"]') as HTMLElement;
    expect(
      Math.max(parseFloat(cancel.style.minHeight) || 0, parseFloat(cancel.style.height) || 0),
    ).toBeGreaterThanOrEqual(44);
    fireEvent.click(cancel);
    expect(container.querySelector('[data-coach="lock-reset-confirm"]')).toBeNull();
    expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();
    expect(readCoachLock(localStorage).enabled).toBe(true);

    fireEvent.click(container.querySelector('[data-coach="lock-reset-ask"]') as HTMLElement);
    const confirmBtn = container.querySelector('[data-coach="lock-reset-confirm-btn"]') as HTMLElement;
    expect(
      Math.max(parseFloat(confirmBtn.style.minHeight) || 0, parseFloat(confirmBtn.style.height) || 0),
    ).toBeGreaterThanOrEqual(44);
    fireEvent.click(confirmBtn);

    expect(container.querySelector('[data-coach="locked"]')).toBeNull();
    expect(container.querySelector('[data-coach="root"]')).not.toBeNull();
    expect(readCoachLock(localStorage).enabled).toBe(false);
    expect(readCoachPinThrottle(localStorage)).toEqual(emptyCoachPinThrottle());
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).toContain('pin-disabled');
    // Данные атлета остались на месте: сброс открыл вход, а не стёр базу.
    expect(container.querySelector('[data-coach="athlete"]')).not.toBeNull();
  });

  it('после 5 неверных попыток — пауза 30 с с остатком, затем верный PIN снова открывает', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    let now = Date.parse('2026-11-05T10:00:00.000Z');
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const { container } = render(<ProfileCoachTab />);
      const input = () => container.querySelector('[data-coach="lock-unlock-pin"]') as HTMLInputElement;
      const submit = () => container.querySelector('[data-coach="lock-unlock"]') as HTMLElement;

      for (let i = 1; i <= 4; i++) {
        fireEvent.change(input(), { target: { value: '0000' } });
        fireEvent.click(submit());
        await waitFor(
          () =>
            expect(container.querySelector('[data-coach="lock-unlock-error"]')?.textContent).toContain(
              `Осталось попыток: ${5 - i}`,
            ),
          { timeout: 10_000 },
        );
      }
      expect(readCoachPinThrottle(localStorage).fails).toBe(4);

      fireEvent.change(input(), { target: { value: '0000' } });
      fireEvent.click(submit());
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="lock-unlock-error"]')?.textContent).toContain(
            'Повторите через 30 с',
          ),
        { timeout: 10_000 },
      );
      expect(readCoachPinThrottle(localStorage).lockedUntil).toBe(now + 30_000);

      // Во время паузы даже верный PIN не проверяется — честный остаток времени.
      now += 12_000;
      fireEvent.change(input(), { target: { value: '1357' } });
      fireEvent.click(submit());
      await waitFor(() =>
        expect(container.querySelector('[data-coach="lock-unlock-error"]')?.textContent).toContain(
          'Повторите через 18 с',
        ),
      );
      expect(container.querySelector('[data-coach="locked"]')).not.toBeNull();

      // Пауза не навсегда: через 30 с верный PIN открывает.
      now += 19_000;
      fireEvent.click(submit());
      await waitFor(() => expect(container.querySelector('[data-coach="locked"]')).toBeNull(), { timeout: 10_000 });
      expect(readCoachPinThrottle(localStorage)).toMatchObject({ fails: 0, lockedUntil: 0 });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('исправная форма PIN: поля 16px, фокус подсвечен, подсказка про данные и сброс', async () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    const pin = container.querySelector('[data-coach="lock-pin"]') as HTMLInputElement;
    const confirm = container.querySelector('[data-coach="lock-pin-confirm"]') as HTMLInputElement;
    expect(pin.style.fontSize).toBe('16px');
    expect(confirm.style.fontSize).toBe('16px');
    expect(pin.style.boxShadow).toBe('none');
    fireEvent.focus(pin);
    expect(pin.style.boxShadow).not.toBe('');
    expect(pin.style.boxShadow).not.toBe('none');
    expect(pin.style.borderColor).not.toBe('');
    fireEvent.blur(pin);
    expect(pin.style.boxShadow).toBe('none');
    expect(container.querySelector('[data-coach="lock-pin-hint"]')?.textContent).toContain('не шифрует');
    expect(container.querySelector('[data-coach="lock-card"]')?.textContent).toContain('сбросить');
  });

  const pressBack = () => {
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    return handled;
  };

  it('аппаратная «назад» закрывает форму включения/выключения PIN, а не экран', async () => {
    seedAthletes(1);
    const first = render(<ProfileCoachTab />);
    fireEvent.click(first.container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    fireEvent.change(first.container.querySelector('[data-coach="lock-pin"]') as HTMLInputElement, {
      target: { value: '2468' },
    });
    expect(first.container.querySelector('[data-coach="lock-enable"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(first.container.querySelector('[data-coach="lock-enable"]')).toBeNull();
    expect(first.container.querySelector('[data-coach="root"]')).not.toBeNull();
    // После закрытия «назад» введённый PIN в форме не остаётся.
    fireEvent.click(first.container.querySelector('[data-coach="lock-enable-open"]') as HTMLElement);
    expect((first.container.querySelector('[data-coach="lock-pin"]') as HTMLInputElement).value).toBe('');
    cleanup();

    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());
    const second = render(<ProfileCoachTab />);
    fireEvent.click(second.container.querySelector('[data-coach="lock-disable-open"]') as HTMLElement);
    expect(second.container.querySelector('[data-coach="lock-disable"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(second.container.querySelector('[data-coach="lock-disable"]')).toBeNull();
    expect(second.container.querySelector('[data-coach="root"]')).not.toBeNull();
  });
});

describe('журнал действий', () => {
  it('добавление атлета пишется без имени, только вид и id', () => {
    seedAthletes(0);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLElement, {
      target: { value: 'Секретное Имя' },
    });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    const audit = readCoachAudit(localStorage);
    const added = audit.items.find((e) => e.kind === 'athlete-added');
    expect(added).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain('Секретное Имя');
    expect(added?.athleteId).toBeTruthy();
  });

  it('смена статуса и удаление карточки тоже фиксируются', () => {
    seedAthletes(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="pause"]') as HTMLElement);
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).toContain('athlete-status');

    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).toContain('athlete-removed');
  });

  it('журнал выгружается файлом без имён и содержимого', async () => {
    seedAthletes(0);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLElement, {
      target: { value: 'Секретное Имя' },
    });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-coach="audit-export"]') as HTMLElement);
    await waitFor(() => expect(shareCalls.saved.length).toBe(1));
    const saved = shareCalls.saved[0];
    expect(saved.name).toContain('coach-audit-');
    expect(saved.text).toContain('добавлен атлет');
    expect(saved.text).not.toContain('Секретное Имя');
    await waitFor(() =>
      expect(container.querySelector('[data-coach="audit-notice"]')?.textContent).toContain('файл сохранён'),
    );
  });
});

describe('общая пауза после перебора PIN', () => {
  it('форма выключения PIN уважает паузу и не выключает замок даже верным PIN во время неё', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());
    let now = Date.parse('2026-11-05T10:00:00.000Z');
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const { container } = render(<ProfileCoachTab />);
      fireEvent.click(container.querySelector('[data-coach="lock-disable-open"]') as HTMLElement);
      const input = () => container.querySelector('[data-coach="lock-disable-pin"]') as HTMLInputElement;
      const save = () => container.querySelector('[data-coach="lock-disable-save"]') as HTMLElement;

      for (let i = 1; i <= 4; i++) {
        fireEvent.change(input(), { target: { value: '0000' } });
        fireEvent.click(save());
        await waitFor(
          () =>
            expect(container.querySelector('[data-coach="lock-error"]')?.textContent).toContain(
              `Осталось попыток: ${5 - i}`,
            ),
          { timeout: 10_000 },
        );
      }
      fireEvent.change(input(), { target: { value: '0000' } });
      fireEvent.click(save());
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="lock-error"]')?.textContent).toContain('Повторите через 30 с'),
        { timeout: 10_000 },
      );
      expect(readCoachLock(localStorage).enabled).toBe(true);
      expect(readCoachPinThrottle(localStorage).lockedUntil).toBe(now + 30_000);

      // Во время паузы даже верный PIN не выключает замок.
      now += 12_000;
      fireEvent.change(input(), { target: { value: '1357' } });
      fireEvent.click(save());
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="lock-error"]')?.textContent).toContain('Повторите через 18 с'),
        { timeout: 10_000 },
      );
      expect(readCoachLock(localStorage).enabled).toBe(true);

      // После паузы верный PIN выключает и очищает счётчик.
      now += 19_000;
      fireEvent.click(save());
      await waitFor(() => expect(readCoachLock(localStorage).enabled).toBe(false), { timeout: 10_000 });
      expect(readCoachPinThrottle(localStorage)).toEqual(emptyCoachPinThrottle());
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('диалог PIN перед входом в чужое пространство уважает ту же паузу', async () => {
    seedAthletes(1);
    const { settings } = await createCoachLock('1357', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());
    let now = Date.parse('2026-11-05T10:00:00.000Z');
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const reload = vi.fn();
    const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    try {
      const { container } = render(<ProfileCoachTab />);
      fireEvent.click(container.querySelector('[data-coach="enter-space"]') as HTMLElement);
      expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
      const input = () => container.querySelector('[data-coach="pin-dialog-input"]') as HTMLInputElement;
      const ok = () => container.querySelector('[data-coach="pin-dialog-ok"]') as HTMLElement;

      for (let i = 1; i <= 4; i++) {
        fireEvent.change(input(), { target: { value: '0000' } });
        fireEvent.click(ok());
        await waitFor(
          () =>
            expect(container.querySelector('[data-coach="pin-dialog-error"]')?.textContent).toContain(
              `Осталось попыток: ${5 - i}`,
            ),
          { timeout: 10_000 },
        );
      }
      fireEvent.change(input(), { target: { value: '0000' } });
      fireEvent.click(ok());
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="pin-dialog-error"]')?.textContent).toContain(
            'Повторите через 30 с',
          ),
        { timeout: 10_000 },
      );
      expect(reload).not.toHaveBeenCalled();

      // Пауза общая с экраном входа: даже верный PIN ждёт остаток.
      now += 10_000;
      fireEvent.change(input(), { target: { value: '1357' } });
      fireEvent.click(ok());
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="pin-dialog-error"]')?.textContent).toContain(
            'Повторите через 20 с',
          ),
        { timeout: 10_000 },
      );
      expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
      expect(reload).not.toHaveBeenCalled();

      now += 20_000;
      fireEvent.click(ok());
      await waitFor(() => expect(container.querySelector('[data-coach="pin-dialog"]')).toBeNull(), {
        timeout: 10_000,
      });
      expect(reload).toHaveBeenCalled();
    } finally {
      nowSpy.mockRestore();
      if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
    }
  });
});
