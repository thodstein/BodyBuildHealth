/**
 * calc-view-mode.test.tsx — H10: режимы «Быстро / Обычно / Про».
 * Режим меняет только представление, сохраняется в localStorage, расчёт тот же.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { AutoCalculator } from '../AutoCalculator';
import {
  CALC_VIEW_MODE_KEY,
  isCalcCardVisible,
  readCalcViewMode,
  saveCalcViewMode,
  type ModeStorage,
} from '../calc-view-mode';

function memoryStorage(): ModeStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

describe('calc-view-mode: чистые дефолты/персист/видимость', () => {
  it('по умолчанию normal; quick скрывает вторичные карточки, pro/normal показывают', () => {
    expect(readCalcViewMode(memoryStorage())).toBe('normal');
    expect(readCalcViewMode(null)).toBe('normal');
    for (const card of ['ped', 'options', 'scenarios', 'timeline', 'calendar'] as const) {
      expect(isCalcCardVisible('quick', card)).toBe(false);
      expect(isCalcCardVisible('normal', card)).toBe(true);
      expect(isCalcCardVisible('pro', card)).toBe(true);
    }
  });

  it('сохранение/чтение режима, битое значение → normal, ошибка storage → false', () => {
    const storage = memoryStorage();
    expect(saveCalcViewMode('pro', storage)).toBe(true);
    expect(storage.data.get(CALC_VIEW_MODE_KEY)).toBe('pro');
    expect(readCalcViewMode(storage)).toBe('pro');
    storage.setItem(CALC_VIEW_MODE_KEY, 'hacker');
    expect(readCalcViewMode(storage)).toBe('normal');
    const broken: ModeStorage = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readCalcViewMode(broken)).toBe('normal');
    expect(saveCalcViewMode('quick', broken)).toBe(false);
    expect(saveCalcViewMode('nope' as any, storage)).toBe(false);
  });
});

describe('H10: переключатель в AutoCalculator', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('три кнопки ≥44px; переключение сохраняется и меняет только видимость карточек', async () => {
    const { container, unmount } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }),
    );
    const switcher = container.querySelector('[data-calc="view-mode"]') as HTMLElement;
    expect(switcher).toBeTruthy();
    const buttons = Array.from(switcher.querySelectorAll('[data-view-mode]')) as HTMLElement[];
    expect(buttons.map((b) => b.getAttribute('data-view-mode'))).toEqual(['quick', 'normal', 'pro']);
    for (const b of buttons) expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
    // normal по умолчанию: карточки на месте
    expect(container.querySelector('[data-calc="options"]')).toBeTruthy();
    expect(container.querySelector('[data-calc="scenarios"]')).toBeTruthy();
    expect(container.querySelector('[data-calc="calendar"]')).toBeTruthy();
    expect(container.querySelector('[data-calc-card="ped"]')).toBeTruthy();

    // quick: вторичные карточки скрыты, режим сохранён
    fireEvent.click(buttons[0]);
    await waitFor(() =>
      expect(container.querySelector('[data-calc="view-mode"]')?.getAttribute('data-view-mode-current')).toBe('quick'),
    );
    expect(localStorage.getItem(CALC_VIEW_MODE_KEY)).toBe('quick');
    expect(container.querySelector('[data-calc="options"]')).toBeNull();
    expect(container.querySelector('[data-calc="scenarios"]')).toBeNull();
    expect(container.querySelector('[data-calc="calendar"]')).toBeNull();
    expect(container.querySelector('[data-calc-card="ped"]')).toBeNull();
    // план/риск по-прежнему на экране (расчёт не меняется)
    expect(container.querySelector('.sup-autocalc')).toBeTruthy();

    // pro: всё видно и мониторинг раскрыт
    fireEvent.click(switcher.querySelector('[data-view-mode="pro"]')!);
    await waitFor(() => expect(container.querySelector('[data-calc="options"]')).toBeTruthy());
    expect(container.querySelector('[data-calc="scenarios"]')).toBeTruthy();
    expect(container.querySelector('[data-calc="calendar"]')).toBeTruthy();
    expect(localStorage.getItem(CALC_VIEW_MODE_KEY)).toBe('pro');
    await waitFor(() => {
      const mon = Array.from(container.querySelectorAll('[data-toggle-a11y]')).find((n) =>
        (n.textContent || '').includes('Мониторинг анализов'),
      ) as HTMLElement | undefined;
      expect(mon).toBeTruthy();
      expect(mon!.getAttribute('aria-expanded')).toBe('true');
    });

    // после перемонтирования режим восстанавливается из localStorage
    unmount();
    const again = render(React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }));
    expect(again.container.querySelector('[data-calc="view-mode"]')?.getAttribute('data-view-mode-current')).toBe(
      'pro',
    );
  });

  it('normal после pro сворачивает мониторинг обратно (быстрое переключение)', async () => {
    localStorage.setItem(CALC_VIEW_MODE_KEY, 'pro');
    const { container } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }),
    );
    await waitFor(() => {
      const mon = Array.from(container.querySelectorAll('[data-toggle-a11y]')).find((n) =>
        (n.textContent || '').includes('Мониторинг анализов'),
      ) as HTMLElement | undefined;
      expect(mon?.getAttribute('aria-expanded')).toBe('true');
    });
    fireEvent.click(container.querySelector('[data-view-mode="quick"]')!);
    await waitFor(() => {
      const mon = Array.from(container.querySelectorAll('[data-toggle-a11y]')).find((n) =>
        (n.textContent || '').includes('Мониторинг анализов'),
      ) as HTMLElement | undefined;
      expect(mon?.getAttribute('aria-expanded')).toBe('false');
    });
  });
});
