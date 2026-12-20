/**
 * nutrition-widget-studio.test.tsx — «Студия виджетов» дневника питания:
 * живое превью 4 размеров виджета «Питание» на цифрах дня, честное
 * «цель не задана», закрепление (`requestPinWidget`) и ручной синк
 * (`syncAllWidgets`) вне/внутри APK, плюс доступность карточки в NutritionDiary.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const bridgeMock = vi.hoisted(() => ({
  requestPinWidget: vi.fn(),
  isNativeWidgetHost: vi.fn(() => true),
}));

const syncMock = vi.hoisted(() => ({
  syncAllWidgets: vi.fn(),
}));

vi.mock('../../../../../core/widget-bridge', () => ({
  requestPinWidget: bridgeMock.requestPinWidget,
  isNativeWidgetHost: bridgeMock.isNativeWidgetHost,
}));

vi.mock('../../../../native/widget-sync', () => ({
  syncAllWidgets: syncMock.syncAllWidgets,
}));

import { NutritionWidgetStudioCard } from '../NutritionWidgetStudioCard';
import { NutritionDiary } from '../../NutritionDiary';

const DAY = { kcal: 1380, p: 98, f: 42, c: 140 };
const TARGETS = { kcal: 2000, protein: 150, fats: 60, carbs: 220 };

function syncResult(overrides: Record<string, unknown> = {}) {
  return {
    drainedWaterMl: 0,
    drainedWaterRemovedMl: 0,
    drainedFoods: 0,
    drainedFoodsRemoved: 0,
    tasksToggled: 0,
    tasksAdded: 0,
    notesAdded: 0,
    setsAdded: 0,
    workoutsStarted: 0,
    workoutsFinished: 0,
    setsPending: 0,
    trainingOk: true,
    workoutOk: true,
    complianceOk: true,
    nutritionOk: true,
    calendarOk: true,
    notesOk: true,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  bridgeMock.requestPinWidget.mockReset();
  bridgeMock.isNativeWidgetHost.mockReset().mockReturnValue(true);
  syncMock.syncAllWidgets.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('NutritionWidgetStudioCard — студия виджетов питания', () => {
  it('показывает заголовок, 4 размера превью и реальные цифры дня (цель 2000/150/60/220)', () => {
    const { container } = render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    expect(screen.getByText('Студия виджетов')).toBeTruthy();
    expect(screen.getByText('Питание · 4 размера · без открытия приложения')).toBeTruthy();

    const sizes = Array.from(container.querySelectorAll('[data-widget-size]')).map((el) =>
      el.getAttribute('data-widget-size'),
    );
    expect(sizes).toEqual(['4x1', '2x2', '4x2', '3x5']);

    const text = container.textContent || '';
    expect(text).toContain('1 380');
    expect(text).toContain('2 000');
    expect(text).toMatch(/Осталось 620 ккал/);
    expect(text).toContain('Б 98/150');
    expect(text).toContain('Ж 42/60');
    expect(text).toContain('У 140/220');
    expect(text).toContain('Обычный завтрак');
    expect(text).toContain('Как вчера');
    expect(text).toContain('＋ Еда · Скан · Фото');
    expect(text).toContain('Размер, период, умные чипы и вода настраиваются на самом виджете (⚙/долгое нажатие)');
    // 3×5: при еде в дне внизу реальная сводка/макросы, а не заглушка «пусто».
    const full = container.querySelector('[data-widget-size="3x5"]') as HTMLElement;
    expect(full.textContent).toContain('Съедено 1 380 ккал');
    expect(full.textContent).toContain('Б 98/150');
    expect(full.textContent).not.toContain('Пока пусто — добавьте еду');
  });

  it('с целью 2500 ккал считает остаток 1 120 и показывает «2 500»', () => {
    const { container } = render(
      <NutritionWidgetStudioCard dayTotals={DAY} targets={{ kcal: 2500, protein: 150, fats: 60, carbs: 220 }} />,
    );

    const text = container.textContent || '';
    expect(text).toContain('1 380');
    expect(text).toContain('2 500');
    expect(text).toMatch(/Осталось 1 120 ккал/);
    expect(text).toContain('55%');
    expect(text).not.toContain('цель не задана');
  });

  it('без цели честно пишет «цель не задана» и не рисует 0% и выдуманных значений', () => {
    const { container } = render(<NutritionWidgetStudioCard dayTotals={DAY} />);

    const text = container.textContent || '';
    expect(text).toContain('цель не задана');
    expect(text).toContain('1 380');
    expect(text).not.toContain('%');
    expect(text).not.toContain('/0');
    expect(text).not.toContain('2 500');
    expect(text).not.toContain('2500');
  });

  it('нулевой день без цели тоже не обещает проценты и показывает заглушку 3×5', () => {
    const { container } = render(
      <NutritionWidgetStudioCard dayTotals={{ kcal: 0, p: 0, f: 0, c: 0 }} targets={null} />,
    );
    const text = container.textContent || '';
    expect(text).toContain('цель не задана');
    expect(text).not.toContain('%');
    const full = container.querySelector('[data-widget-size="3x5"]') as HTMLElement;
    expect(full.textContent).toContain('Пока пусто — добавьте еду');
  });

  it('кнопки доступны: type=button, aria-label и тач-цель ≥ 44px', () => {
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    const pinBtn = screen.getByRole('button', { name: /На стол/ }) as HTMLButtonElement;
    const refreshBtn = screen.getByRole('button', { name: /Обновить данные/ }) as HTMLButtonElement;
    expect(pinBtn.getAttribute('type')).toBe('button');
    expect(pinBtn.getAttribute('aria-label')).toContain('На стол');
    expect(pinBtn.style.minHeight).toBe('44px');
    expect(refreshBtn.getAttribute('type')).toBe('button');
    expect(refreshBtn.getAttribute('aria-label')).toContain('Обновить данные');
    expect(refreshBtn.style.minHeight).toBe('44px');
  });

  it('«На стол» вызывает requestPinWidget("nutrition") и показывает успех', async () => {
    bridgeMock.requestPinWidget.mockResolvedValue({ requested: true });
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: /На стол/ }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Системный диалог открыт — подтвердите добавление');
    });
    expect(bridgeMock.requestPinWidget).toHaveBeenCalledWith('nutrition');
    expect(bridgeMock.requestPinWidget).toHaveBeenCalledTimes(1);
  });

  it('вне APK (not-native): спокойное сообщение и без обещания диалога', async () => {
    bridgeMock.isNativeWidgetHost.mockReturnValue(false);
    bridgeMock.requestPinWidget.mockResolvedValue({ requested: false, reason: 'not-native' });
    const { container } = render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    expect(container.textContent).toContain('Виджеты доступны только в APK-версии');

    fireEvent.click(screen.getByRole('button', { name: /На стол/ }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Виджеты доступны только в APK-версии');
    });
    expect(container.textContent).not.toContain('Системный диалог открыт');
  });

  it('ошибка requestPinWidget не роняет карточку', async () => {
    bridgeMock.requestPinWidget.mockRejectedValue(new Error('boom'));
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: /На стол/ }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Не удалось открыть диалог');
    });
  });

  it('«Обновить данные» вызывает syncAllWidgets, блокирует кнопку и показывает статус', async () => {
    let resolveSync: (value: ReturnType<typeof syncResult>) => void = () => {};
    syncMock.syncAllWidgets.mockReturnValue(
      new Promise((resolve) => {
        resolveSync = resolve;
      }),
    );
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    const btn = screen.getByRole('button', { name: /Обновить данные/ }) as HTMLButtonElement;
    fireEvent.click(btn);

    expect(syncMock.syncAllWidgets).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      const current = screen.getByRole('button', { name: /Обновить данные/ }) as HTMLButtonElement;
      expect(current.disabled).toBe(true);
      expect(current.textContent).toContain('Обновление');
    });

    resolveSync(syncResult());

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Данные отправлены на виджеты');
    });
    expect((screen.getByRole('button', { name: /Обновить данные/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('ошибка syncAllWidgets показывает статус ошибки', async () => {
    syncMock.syncAllWidgets.mockRejectedValue(new Error('network'));
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: /Обновить данные/ }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Не удалось обновить виджеты');
    });
  });

  it('в native nutritionOk=false — статус ошибки, а не «Данные отправлены»', async () => {
    syncMock.syncAllWidgets.mockResolvedValue(syncResult({ nutritionOk: false }));
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: /Обновить данные/ }));

    await waitFor(() => {
      const status = screen.getByRole('status').textContent || '';
      expect(status).toContain('Не удалось обновить виджеты');
      expect(status).not.toContain('Данные отправлены на виджеты');
    });
  });

  it('вне APK ручной синк не обещает успех', async () => {
    bridgeMock.isNativeWidgetHost.mockReturnValue(false);
    syncMock.syncAllWidgets.mockResolvedValue(syncResult({ nutritionOk: false }));
    render(<NutritionWidgetStudioCard dayTotals={DAY} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: /Обновить данные/ }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Виджеты доступны только в APK-версии');
    });
    expect(screen.getByRole('status').textContent).not.toContain('Данные отправлены на виджеты');
  });
});

describe('NutritionDiary — секция «Виджеты» на вкладке «День»', () => {
  it('секция сворачиваемая, по умолчанию закрыта, после клика показывает студию виджетов', () => {
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);

    expect(document.querySelector('.food-diary')?.getAttribute('data-tab')).toBe('day');
    expect(document.querySelector('.nd-sec-meals')).toBeTruthy();

    const section = document.querySelector('.nd-sec-widgets') as HTMLElement;
    expect(section).toBeTruthy();
    const body = section.querySelector('.nd-sec-body') as HTMLElement;
    expect(body.style.display).toBe('none');

    fireEvent.click(within(section).getByRole('button', { name: 'Развернуть раздел «Виджеты»' }));

    expect(body.style.display).toBe('flex');
    expect(within(section).getByText('Студия виджетов')).toBeTruthy();
    expect(section.querySelectorAll('[data-widget-size]').length).toBe(4);
    expect(within(section).getByRole('button', { name: /На стол/ })).toBeTruthy();
    expect(within(section).getByRole('button', { name: /Обновить данные/ })).toBeTruthy();
  });
});
