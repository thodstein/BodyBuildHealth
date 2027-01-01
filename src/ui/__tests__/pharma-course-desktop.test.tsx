/**
 * pharma-course-desktop.test.tsx — D-26: на Windows desktop карточка
 * «Напоминания о днях инъекций» видна в расписании курса и ставит недельные
 * повторы через desktop-планировщик (scheduleRecurringNotification); в web/TG
 * карточка по-прежнему скрыта.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';

const dbState = vi.hoisted(() => ({ entries: [] as any[] }));
vi.mock('../../core/db', () => ({
  db: {
    init: async () => {},
    getAll: async () => dbState.entries,
    put: async () => {},
    delete: async () => {},
  },
}));
vi.mock('../../core/data-link', () => ({ notifyDataChange: () => {} }));

const desktop = vi.hoisted(() => ({
  scheduleRecurringNotification: vi.fn(async (_spec: Record<string, unknown>) => true),
  cancelNotifications: vi.fn(async (_ids: number[]) => true),
}));

import { PharmaCourseScreen } from '../screens/PharmaCourseScreen';
import { resetAppPlatformCache } from '../../core/app-platform';

function installDesktop() {
  (window as unknown as { heDesktop?: unknown }).heDesktop = {
    isDesktop: true,
    scheduleRecurringNotification: desktop.scheduleRecurringNotification,
    cancelNotifications: desktop.cancelNotifications,
  };
}

function removeDesktop() {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
}

beforeEach(() => {
  localStorage.clear();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: true } } }));
  dbState.entries = [
    {
      id: 'c1',
      substanceId: 'testosterone',
      doseValue: 100,
      doseUnit: 'mg',
      frequency: '2x/wk',
      startWeek: 0,
      endWeek: 12,
      injectionDays: [0, 3],
    },
  ];
  desktop.scheduleRecurringNotification.mockClear();
  desktop.cancelNotifications.mockClear();
  removeDesktop();
  resetAppPlatformCache();
});

afterEach(() => {
  cleanup();
  removeDesktop();
  resetAppPlatformCache();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('D-26: напоминания курса на Windows desktop', () => {
  it('вкладка «Расписание» показывает RemindCard; включение ставит weekly через desktop-планировщик', async () => {
    installDesktop();
    resetAppPlatformCache();
    render(<PharmaCourseScreen />);
    await waitFor(() => expect(screen.queryByText('Загрузка курса...')).toBeNull());

    fireEvent.click(screen.getByText('Расписание'));
    await waitFor(() => expect(screen.getByText('Напоминания о днях инъекций')).not.toBeNull());

    fireEvent.click(screen.getByRole('switch', { name: 'Напоминания о днях инъекций' }));
    await waitFor(() => expect(desktop.scheduleRecurringNotification).toHaveBeenCalledTimes(2));

    // Старые id всех дней снимаются перед постановкой.
    expect(desktop.cancelNotifications).toHaveBeenCalledWith([41000, 41001, 41002, 41003, 41004, 41005, 41006]);
    const first = desktop.scheduleRecurringNotification.mock.calls[0][0] as Record<string, unknown>;
    expect(first).toMatchObject({ id: 41000, repeat: 'weekly', hour: 9, minute: 0, weekday: 2 });
    const second = desktop.scheduleRecurringNotification.mock.calls[1][0] as Record<string, unknown>;
    expect(second).toMatchObject({ id: 41003, repeat: 'weekly', hour: 9, minute: 0, weekday: 5 });
    expect(await screen.findByText(/Поставлено: 2 дн\./)).not.toBeNull();
  });

  it('web/TG: карточка напоминаний курса скрыта (как раньше)', async () => {
    resetAppPlatformCache();
    render(<PharmaCourseScreen />);
    await waitFor(() => expect(screen.queryByText('Загрузка курса...')).toBeNull());
    fireEvent.click(screen.getByText('Расписание'));
    await waitFor(() => expect(screen.getByText(/Дозировки по препаратам/)).not.toBeNull());
    expect(screen.queryByText('Напоминания о днях инъекций')).toBeNull();
  });

  it('исходник: RemindCard рендерится для APK и desktop', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'PharmaCourseScreen.tsx'), 'utf-8');
    const idx = src.indexOf('<RemindCard />');
    expect(idx).toBeGreaterThan(-1);
    const line = src.slice(src.lastIndexOf('\n', idx) + 1, idx);
    expect(line).toContain('isNativeApp()');
    expect(line).toContain('isDesktopApp()');
  });
});
