/**
 * reminders-card-quiet.test.tsx — RemindersCard ставит эффективные слоты с
 * учётом тихих часов сразу в applyPrefs (вес 07:00 → 08:00, приёмы/тренировка
 * 23:30 → 08:00 следующего дня), без тихих часов — сырые времена (регресс),
 * а смена тихих часов пересобирает легаси-каналы (rescheduleStoredReminderAlarms).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const nm = vi.hoisted(() => {
  const state = {
    capability: {
      platform: 'native' as 'web' | 'native',
      permission: 'granted' as 'granted' | 'denied' | 'prompt' | 'unsupported',
      supported: true,
      background: true,
    },
  };
  return {
    state,
    getNotifyCapability: vi.fn(async () => ({ ...state.capability })),
    requestNotifyPermission: vi.fn(async () => 'granted' as const),
    syncDueNotifications: vi.fn(async () => ({
      scheduled: 0,
      platform: 'web' as const,
      permission: 'granted' as const,
    })),
    cancelAllUserNotifications: vi.fn(async () => true),
    rescheduleStoredReminderAlarms: vi.fn(async () => ({
      params: 0,
      pharma: 0,
      strengthSport: false,
      bbAuto: false,
      combat: false,
    })),
    sendTestNotification: vi.fn(async () => true),
  };
});

const bm = vi.hoisted(() => ({
  cancelScheduledReminders: vi.fn(async (_ids: number[]) => undefined),
  scheduleDailyReminders: vi.fn(async (_items: unknown[]) => 0),
  scheduleWeeklyReminders: vi.fn(async (_items: unknown[]) => 0),
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

vi.mock('../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../core/notifications')>();
  return { ...actual, ...nm };
});
vi.mock('../../../core/native-bridge', () => bm);

import { RemindersCard } from '../RemindersCard';
import { _resetProfileModuleStateForTests } from '../../../core/profile-manager';
import { getDefaultSettings } from '../../../core/types';

function seedProfile(notificationsEnabled: boolean) {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = notificationsEnabled;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
  _resetProfileModuleStateForTests();
}

function seedReminderPrefs() {
  localStorage.setItem(
    'he_reminders_v1',
    JSON.stringify({
      weigh: { enabled: true, time: '07:00' },
      meals: { enabled: true, times: ['23:30', '12:00', '18:00'] },
      workout: { enabled: true, time: '23:30', days: [0, 6] },
    }),
  );
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  seedProfile(false);
  nm.state.capability = { platform: 'native', permission: 'granted', supported: true, background: true };
  nm.getNotifyCapability.mockReset().mockImplementation(async () => ({ ...nm.state.capability }));
  nm.requestNotifyPermission.mockReset().mockResolvedValue('granted');
  nm.syncDueNotifications.mockReset().mockResolvedValue({
    scheduled: 0,
    platform: 'web',
    permission: 'granted',
  });
  nm.cancelAllUserNotifications.mockReset().mockResolvedValue(true);
  nm.rescheduleStoredReminderAlarms.mockReset().mockResolvedValue({
    params: 0,
    pharma: 0,
    strengthSport: false,
    bbAuto: false,
    combat: false,
  });
  bm.cancelScheduledReminders.mockReset().mockResolvedValue(undefined);
  bm.scheduleDailyReminders.mockReset().mockImplementation(async (items: unknown[]) => items.length);
  bm.scheduleWeeklyReminders.mockReset().mockImplementation(async (items: unknown[]) => items.length);
});

afterEach(() => {
  cleanup();
});

describe('RemindersCard — эффективные слоты с тихими часами', () => {
  it('тихие часы 22:00–08:00: вес 07:00 и 23:30 → 08:00, обед 12:00/ужин 18:00 без изменений', async () => {
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({ quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' }),
    );
    seedReminderPrefs();
    render(<RemindersCard />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(bm.scheduleDailyReminders).toHaveBeenCalled());
    await waitFor(() => expect(bm.scheduleWeeklyReminders).toHaveBeenCalled());

    const daily = bm.scheduleDailyReminders.mock.calls[0][0] as Array<{
      id: number;
      hour: number;
      minute: number;
    }>;
    expect(daily.map(({ id, hour, minute }) => ({ id, hour, minute }))).toEqual([
      { id: 42000, hour: 8, minute: 0 },
      { id: 42001, hour: 8, minute: 0 },
      { id: 42002, hour: 12, minute: 0 },
      { id: 42003, hour: 18, minute: 0 },
    ]);

    const weekly = bm.scheduleWeeklyReminders.mock.calls[0][0] as Array<{
      id: number;
      weekday: number;
      hour: number;
      minute: number;
    }>;
    expect(weekly.map(({ id, weekday, hour, minute }) => ({ id, weekday, hour, minute }))).toEqual([
      { id: 42004, weekday: 3, hour: 8, minute: 0 },
      { id: 42010, weekday: 2, hour: 8, minute: 0 },
    ]);
  });

  it('регресс: без тихих часов ставятся сырые времена (07:00, 23:30, 23:30)', async () => {
    seedReminderPrefs();
    render(<RemindersCard />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(bm.scheduleDailyReminders).toHaveBeenCalled());
    await waitFor(() => expect(bm.scheduleWeeklyReminders).toHaveBeenCalled());

    const daily = bm.scheduleDailyReminders.mock.calls[0][0] as Array<{ hour: number; minute: number }>;
    expect(daily.map(({ hour, minute }) => ({ hour, minute }))).toEqual([
      { hour: 7, minute: 0 },
      { hour: 23, minute: 30 },
      { hour: 12, minute: 0 },
      { hour: 18, minute: 0 },
    ]);
    const weekly = bm.scheduleWeeklyReminders.mock.calls[0][0] as Array<{
      weekday: number;
      hour: number;
      minute: number;
    }>;
    expect(weekly.map(({ weekday, hour, minute }) => ({ weekday, hour, minute }))).toEqual([
      { weekday: 2, hour: 23, minute: 30 },
      { weekday: 1, hour: 23, minute: 30 },
    ]);
  });

  it('смена тихих часов пересобирает легаси-каналы (rescheduleStoredReminderAlarms)', async () => {
    seedProfile(true);
    seedReminderPrefs();
    render(<RemindersCard />);

    // Первичный applyPrefs при открытии карточки уже ставит слоты и пересобирает каналы.
    await waitFor(() => expect(bm.scheduleDailyReminders).toHaveBeenCalled());
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalled());
    nm.rescheduleStoredReminderAlarms.mockClear();

    fireEvent.click(screen.getByRole('switch', { name: 'Тихие часы' }));
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Начало тихих часов'), { target: { value: '23:00' } });
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(2));

    fireEvent.change(screen.getByLabelText('Конец тихих часов'), { target: { value: '07:30' } });
    await waitFor(() => expect(nm.rescheduleStoredReminderAlarms).toHaveBeenCalledTimes(3));
  });
});
