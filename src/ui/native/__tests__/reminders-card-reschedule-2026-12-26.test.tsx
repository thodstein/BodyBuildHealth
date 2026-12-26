/**
 * reminders-card-reschedule-2026-12-26.test.tsx — RemindersCard с частичным
 * моком core/notifications (без экспорта rescheduleStoredReminderAlarms):
 * переключение мастера не должно бросать, а пересборка других каналов идёт
 * через защищённый динамический импорт (typeof fn === 'function').
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const nm = vi.hoisted(() => {
  const state = {
    capability: {
      platform: 'native' as 'web' | 'native',
      permission: 'prompt' as 'granted' | 'denied' | 'prompt' | 'unsupported',
      supported: true,
      background: true,
    },
    requestResult: 'granted' as 'granted' | 'denied' | 'prompt' | 'unsupported',
  };
  return {
    state,
    cancelAllUserNotifications: vi.fn(async () => true),
    clearNotifySnooze: vi.fn(() => true),
    DEFAULT_NOTE_REMINDER_TIME: '09:00',
    getNotifyCapability: vi.fn(async () => ({ ...state.capability })),
    loadFeatureNotifyPrefs: vi.fn(() => ({ version: 1, notes: false, tasks: false })),
    noteEffectiveReminderHm: vi.fn((a?: string | null, b?: string | null) => a || b || '09:00'),
    noteSnoozeKey: vi.fn((...args: unknown[]) => `note:${args.join(':')}`),
    readNotifySnoozeRaw: vi.fn(() => ({})),
    requestNotifyPermission: vi.fn(async () => state.requestResult),
    saveFeatureNotifyPrefsChecked: vi.fn(() => true),
    sendTestNotification: vi.fn(async () => true),
    syncDueNotifications: vi.fn(async () => ({
      scheduled: 0,
      platform: 'web' as const,
      permission: 'granted' as const,
    })),
  };
});

const bm = vi.hoisted(() => ({
  cancelScheduledReminders: vi.fn(async (_ids: number[]) => undefined),
  scheduleDailyReminders: vi.fn(async (_items: unknown[]) => 0),
  scheduleWeeklyReminders: vi.fn(async (_items: unknown[]) => 0),
}));

// Намеренно БЕЗ rescheduleStoredReminderAlarms — проверяем частичный мок.
vi.mock('../../../core/notifications', () => nm);
vi.mock('../../../core/native-bridge', () => bm);

import { RemindersCard } from '../RemindersCard';
import * as notificationsModule from '../../../core/notifications';
import { _resetProfileModuleStateForTests, getProfile } from '../../../core/profile-manager';
import { getDefaultSettings } from '../../../core/types';

function seedProfile(notificationsEnabled: boolean) {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = notificationsEnabled;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
  _resetProfileModuleStateForTests();
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  seedProfile(false);
  nm.state.capability = { platform: 'native', permission: 'prompt', supported: true, background: true };
  nm.state.requestResult = 'granted';
  nm.cancelAllUserNotifications.mockReset().mockResolvedValue(true);
  nm.requestNotifyPermission.mockReset().mockImplementation(async () => nm.state.requestResult);
  bm.cancelScheduledReminders.mockReset().mockResolvedValue(undefined);
  bm.scheduleDailyReminders.mockReset().mockResolvedValue(0);
  bm.scheduleWeeklyReminders.mockReset().mockResolvedValue(0);
});

afterEach(() => {
  cleanup();
});

describe('RemindersCard — частичный мок core/notifications без rescheduleStoredReminderAlarms', () => {
  it('экспорта rescheduleStoredReminderAlarms нет (частичный мок)', () => {
    expect('rescheduleStoredReminderAlarms' in notificationsModule).toBe(false);
  });

  it('ON: запрос разрешения и постановка проходят, отсутствующий экспорт не бросает', async () => {
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    bm.scheduleDailyReminders.mockResolvedValue(1);
    render(<RemindersCard />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.requestNotifyPermission).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Поставлено напоминаний: 1')).not.toBeNull());
    expect(getProfile().settings.system.notificationsEnabled).toBe(true);
    expect(bm.scheduleDailyReminders).toHaveBeenCalled();
  });

  it('OFF: отмена проходит, отсутствующий экспорт не бросает', async () => {
    seedProfile(true);
    render(<RemindersCard />);

    fireEvent.click(screen.getByRole('switch', { name: 'Уведомления' }));
    await waitFor(() => expect(nm.cancelAllUserNotifications).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Уведомления выключены')).not.toBeNull());
    expect(getProfile().settings.system.notificationsEnabled).toBe(false);
  });
});
