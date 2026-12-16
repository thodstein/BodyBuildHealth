/**
 * profile-coach-switch-row.test.tsx — строка быстрого переключения атлетов.
 *
 * Проверяем то, что видно и нажимается: чипы — настоящие кнопки не ниже 44 px
 * с aria-pressed, нативного `<select>` в строке нет, атлет на паузе остаётся
 * в строке, а пустой список строку не показывает вовсе.
 *
 * Отдельно — порядок действий при входе в чужие данные: выбор атлета не должен
 * записываться раньше PIN. Отмена PIN или сбой активации пространства оставляют
 * прежнего активного, иначе интерфейс врал бы «выбран», не открыв данные.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

/**
 * Ошибку возвращает только активация пространства (невалидный id). Ветку «войти
 * не удалось» иначе не проверить, поэтому подменяем ТОЛЬКО эту функцию: остальной
 * `core/data-space` — настоящий, иначе тест перестал бы проверять реальный реестр.
 */
const spaceMock = vi.hoisted(() => ({ failNext: false }));
vi.mock('../../../../core/data-space', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/data-space')>();
  return {
    ...actual,
    activateAthleteSpace: (...args: Parameters<typeof actual.activateAthleteSpace>) => {
      if (spaceMock.failNext) return { id: null, error: 'invalid' as const };
      return actual.activateAthleteSpace(...args);
    },
  };
});

import { ProfileCoachTab } from '../ProfileCoachTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import {
  addCoachAthlete,
  emptyCoachState,
  readCoachState,
  setCoachAthleteStatus,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import { COACH_UNLOCK_KEY, createCoachLock, writeCoachLock } from '../../../../engines/coach/coach-lock.engine';
import {
  DATA_SPACE_KEY,
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  readRegistryFromStorage,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../../core/data-space';
import { _resetSpaceTokensCache } from '../../../../core/space-tokens';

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
  spaceMock.failNext = false;
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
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
  spaceMock.failNext = false;
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
});

const seed = (athletes: number) => {
  let s = setCoachEnabled(emptyCoachState(), true);
  for (let i = 1; i <= athletes; i++) {
    s = addCoachAthlete(s, { name: `Атлет ${i}` }, { id: `a${i}`, now: '2026-11-04T10:00:00.000Z' }).state;
  }
  writeCoachState(localStorage, s);
  return s;
};

const chips = (c: HTMLElement): HTMLElement[] =>
  Array.from(c.querySelectorAll('[data-coach="switch-athlete"]')) as HTMLElement[];

const chip = (c: HTMLElement, athleteId: string): HTMLElement =>
  c.querySelector(`[data-coach="switch-athlete"][data-athlete-id="${athleteId}"]`) as HTMLElement;

/** «Тренер уже входил в данные этого атлета»: реестр знает его пространство. */
const openAthleteSpace = (athleteId: string, label: string) => {
  const sid = athleteSpaceId(athleteId);
  writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId, label }).registry);
  _resetDataSpaceCache();
  return sid;
};

/** Перезагрузка — единственный способ применить смену пространства; считаем её. */
const withReloadSpy = async (run: (reload: ReturnType<typeof vi.fn>) => void | Promise<void>) => {
  const reload = vi.fn();
  const original = Object.getOwnPropertyDescriptor(window, 'location');
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  try {
    await run(reload);
  } finally {
    if (original) Object.defineProperty(window, 'location', original);
  }
};

/** PIN включён, сессия уже разблокирована: проверяем PIN на самом переключении. */
const enablePin = async () => {
  const { settings } = await createCoachLock('1357', { salt: 'fixed' });
  writeCoachLock(localStorage, settings!);
  sessionStorage.setItem(COACH_UNLOCK_KEY, new Date().toISOString());
};

const activeSpaceId = () => (JSON.parse(localStorage.getItem(DATA_SPACE_KEY) as string) as { active: string }).active;

describe('строка быстрого переключения', () => {
  it('чипы — кнопки не ниже 44 px с aria-pressed, без нативного <select>', () => {
    seed(2);
    const { container } = render(<ProfileCoachTab />);
    const row = container.querySelector('[data-coach="switch"]') as HTMLElement;
    expect(row).not.toBeNull();

    const list = chips(container);
    expect(list).toHaveLength(2);
    for (const item of list) {
      expect(item.tagName).toBe('BUTTON');
      expect(item.getAttribute('type')).toBe('button');
      // тап-таргет для APK: меньше 44 px нельзя
      expect(item.style.minHeight).toBe('44px');
      expect(['true', 'false']).toContain(item.getAttribute('aria-pressed'));
      // id пространства — из реестра-канона, а не из имени
      expect(item.getAttribute('data-space-id')).toBeTruthy();
    }
    // APK-маркеры запрещают нативные <select>: выбор — только чипами
    expect(row.querySelector('select')).toBeNull();
  });

  it('атлет на паузе остаётся в строке', () => {
    let s = seed(2);
    s = setCoachAthleteStatus(s, 'a2', 'paused');
    writeCoachState(localStorage, s);

    const { container } = render(<ProfileCoachTab />);
    expect(chips(container).map((item) => item.getAttribute('data-athlete-id'))).toEqual(['a1', 'a2']);
  });

  it('пустой список атлетов строку не показывает', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="switch"]')).toBeNull();
    expect(chips(container)).toHaveLength(0);
  });

  it('с PIN: выбор записывается только после подтверждения, затем открывается пространство', async () => {
    seed(2);
    const sidA = openAthleteSpace('a1', 'Атлет 1');
    writeRegistryToStorage({ ...readRegistryFromStorage(), active: sidA });
    _resetDataSpaceCache();
    await enablePin();

    await withReloadSpy(async (reload) => {
      const { container } = render(<ProfileCoachTab />);
      fireEvent.click(chip(container, 'a2'));

      // Сначала PIN: до подтверждения выбор не записан и перезагрузки нет.
      expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
      expect(readCoachState(localStorage).activeAthleteId).toBe('a1');
      expect(reload).not.toHaveBeenCalled();

      fireEvent.change(container.querySelector('[data-coach="pin-dialog-input"]') as HTMLElement, {
        target: { value: '1357' },
      });
      fireEvent.click(container.querySelector('[data-coach="pin-dialog-ok"]') as HTMLElement);

      // PBKDF2 (100k итераций) под нагрузкой может не уложиться в дефолтную секунду.
      await waitFor(() => expect(readCoachState(localStorage).activeAthleteId).toBe('a2'), { timeout: 10_000 });
      expect(activeSpaceId()).toBe(athleteSpaceId('a2'));
      expect(chip(container, 'a2').getAttribute('aria-pressed')).toBe('true');
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });

  it('с PIN: отмена не выбирает атлета, не трогает реестр и не перезагружает', async () => {
    seed(2);
    const sidA = openAthleteSpace('a1', 'Атлет 1');
    writeRegistryToStorage({ ...readRegistryFromStorage(), active: sidA });
    _resetDataSpaceCache();
    await enablePin();

    await withReloadSpy(async (reload) => {
      const { container } = render(<ProfileCoachTab />);
      const registryBefore = localStorage.getItem(DATA_SPACE_KEY);

      fireEvent.click(chip(container, 'a2'));
      expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
      fireEvent.click(container.querySelector('[data-coach="pin-dialog-cancel"]') as HTMLElement);

      expect(container.querySelector('[data-coach="pin-dialog"]')).toBeNull();
      expect(readCoachState(localStorage).activeAthleteId).toBe('a1');
      expect(localStorage.getItem(DATA_SPACE_KEY)).toBe(registryBefore);
      expect(reload).not.toHaveBeenCalled();
    });
  });

  it('с PIN: аппаратная «назад» отменяет PIN-диалог, ничего не выбирая', async () => {
    seed(2);
    const sidA = openAthleteSpace('a1', 'Атлет 1');
    writeRegistryToStorage({ ...readRegistryFromStorage(), active: sidA });
    _resetDataSpaceCache();
    await enablePin();

    await withReloadSpy(async (reload) => {
      const { container } = render(<ProfileCoachTab />);
      fireEvent.click(chip(container, 'a2'));
      expect(container.querySelector('[data-coach="pin-dialog"]')).not.toBeNull();
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      expect(container.querySelector('[data-coach="pin-dialog"]')).toBeNull();
      expect(readCoachState(localStorage).activeAthleteId).toBe('a1');
      expect(reload).not.toHaveBeenCalled();
    });
  });

  it('сбой активации пространства не меняет активного и не перезагружает', async () => {
    seed(2);
    spaceMock.failNext = true;

    await withReloadSpy(async (reload) => {
      const { container } = render(<ProfileCoachTab />);
      const registryBefore = localStorage.getItem(DATA_SPACE_KEY);

      fireEvent.click(chip(container, 'a2'));

      expect(readCoachState(localStorage).activeAthleteId).toBe('a1');
      expect(localStorage.getItem(DATA_SPACE_KEY)).toBe(registryBefore);
      expect(reload).not.toHaveBeenCalled();
      // и экран честно сказал, что войти не удалось
      expect(container.querySelector('[data-coach="error"]')?.textContent).toContain('Не удалось открыть данные');
    });
  });
});
