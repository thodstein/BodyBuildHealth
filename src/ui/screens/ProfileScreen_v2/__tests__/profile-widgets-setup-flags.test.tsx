/**
 * profile-widgets-setup-flags.test.tsx — WidgetsSetupCard показывает честные
 * pending/retry-состояния задач виджета из widget-sync: tasksPending,
 * retryWriteFailed, snoozeClearFailed (без молчаливого «всё ок»).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const sync = vi.hoisted(() => ({ syncAllWidgets: vi.fn() }));

vi.mock('../../../../ui/native/widget-sync', () => ({
  syncAllWidgets: sync.syncAllWidgets,
}));

vi.mock('../../../../core/widget-bridge', () => ({
  requestPinWidget: vi.fn(async () => ({ requested: true })),
  setWidgetOpacity: vi.fn(async (v: number) => v),
  widgetOpacity: vi.fn(async () => 100),
  WIDGET_OPACITIES: [70, 85, 100],
}));

vi.mock('../../../../core/native-bridge', () => ({
  isNativeApp: () => true,
}));

import { WidgetsSetupCard } from '../../../../ui/native/WidgetsSetupCard';

function baseResult(overrides: Record<string, unknown> = {}) {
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

afterEach(() => {
  cleanup();
  sync.syncAllWidgets.mockReset();
});

describe('WidgetsSetupCard — pending/retry-состояния задач виджета', () => {
  it('tasksPending выводится в статусе ручного обновления', async () => {
    sync.syncAllWidgets.mockResolvedValue(baseResult({ tasksPending: 2 }));
    render(<WidgetsSetupCard />);
    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('задач ждут сохранения: 2'));
    expect(screen.getByRole('status').textContent).toContain('Данные отправлены на виджеты');
  });

  it('retryWriteFailed выводится отдельной честной строкой', async () => {
    sync.syncAllWidgets.mockResolvedValue(baseResult({ retryWriteFailed: true }));
    render(<WidgetsSetupCard />);
    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('не удалось сохранить очередь повторов'),
    );
  });

  it('snoozeClearFailed выводится отдельной честной строкой', async () => {
    sync.syncAllWidgets.mockResolvedValue(baseResult({ snoozeClearFailed: true }));
    render(<WidgetsSetupCard />);
    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('не удалось снять отложенные напоминания'),
    );
  });

  it('все три флага вместе не теряются и не маскируются успехом', async () => {
    sync.syncAllWidgets.mockResolvedValue(
      baseResult({ tasksPending: 3, retryWriteFailed: true, snoozeClearFailed: true, tasksToggled: 1 }),
    );
    render(<WidgetsSetupCard />);
    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() => {
      const text = screen.getByRole('status').textContent || '';
      expect(text).toContain('задач с виджета: 1');
      expect(text).toContain('задач ждут сохранения: 3');
      expect(text).toContain('очередь повторов');
      expect(text).toContain('отложенные напоминания');
    });
  });

  it('без флагов сообщение остаётся прежним (регресс)', async () => {
    sync.syncAllWidgets.mockResolvedValue(baseResult());
    render(<WidgetsSetupCard />);
    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('✅ Данные отправлены на виджеты'));
  });
});
