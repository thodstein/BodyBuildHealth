/**
 * manual-exit-guard.test.tsx — выход из конструктора через верхнюю панель
 * TrainingScreen не теряет несохранённые правки: панель спрашивает guard
 * (ProgramManagerPanel регистрирует его, пока открыт редактор).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { requestConstructorExit, setConstructorExitGuard } from '../constructor-exit-guard';

vi.mock('../ProgramManagerPanel', () => ({
  ProgramManagerPanelWithProvider: () => null,
}));

import { TrainingScreen } from '../../TrainingScreen';

beforeEach(() => {
  localStorage.clear();
  setConstructorExitGuard(null);
});

afterEach(() => {
  setConstructorExitGuard(null);
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('constructor-exit-guard: контракт', () => {
  it('без guard и при исключении выход разрешён (true)', async () => {
    expect(await requestConstructorExit()).toBe(true);
    setConstructorExitGuard(() => {
      throw new Error('boom');
    });
    expect(await requestConstructorExit()).toBe(true);
  });

  it('уважает async false/true и снимается через null', async () => {
    setConstructorExitGuard(async () => false);
    expect(await requestConstructorExit()).toBe(false);
    setConstructorExitGuard(async () => true);
    expect(await requestConstructorExit()).toBe(true);
    setConstructorExitGuard(null);
    expect(await requestConstructorExit()).toBe(true);
  });
});

describe('TrainingScreen: tp-cback / tp-cclose спрашивают guard', () => {
  async function openManualConstructor() {
    const utils = render(<TrainingScreen />);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'manual' }));
    });
    await waitFor(() => expect(utils.container.querySelector('.tp-cback')).toBeTruthy());
    return utils;
  }

  it('tp-cback: false оставляет в конструкторе, true — переводит в planning', async () => {
    const { container } = await openManualConstructor();
    const guard = vi.fn(async () => false);
    setConstructorExitGuard(guard);
    fireEvent.click(container.querySelector('.tp-cback') as HTMLElement);
    await waitFor(() => expect(guard).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.training-constructor')).toBeTruthy();
    expect(container.querySelector('.training-planning')).toBeNull();

    setConstructorExitGuard(async () => true);
    fireEvent.click(container.querySelector('.tp-cback') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.training-planning')).toBeTruthy());
    expect(container.querySelector('.training-constructor')).toBeNull();
  });

  it('tp-cclose: false оставляет в конструкторе, true — возвращает на hero', async () => {
    const { container } = await openManualConstructor();
    setConstructorExitGuard(async () => false);
    fireEvent.click(container.querySelector('.tp-cclose') as HTMLElement);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.training-constructor')).toBeTruthy();

    setConstructorExitGuard(async () => true);
    fireEvent.click(container.querySelector('.tp-cclose') as HTMLElement);
    await waitFor(() => expect(container.querySelector('.training-constructor')).toBeNull());
    expect(container.textContent).toContain('Тренировки');
  });
});
