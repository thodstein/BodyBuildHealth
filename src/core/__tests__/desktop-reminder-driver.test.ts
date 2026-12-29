/**
 * desktop-reminder-driver.test.ts — Windows desktop-драйвер напоминаний:
 * capability granted/desktop, одноразовые через desktopScheduleNotification
 * (id/atMs, откат при частичном отказе), повторы daily/weekly с Capacitor-
 * нумерацией weekday (1 = воскресенье … 7 = суббота), отмена через
 * desktopCancelNotifications и безопасный разбор мусорных id/времени.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  desktopScheduleNotification: vi.fn(async (..._args: unknown[]) => true),
  desktopScheduleRecurringNotification: vi.fn(async (..._args: unknown[]) => true),
  desktopCancelNotifications: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('../desktop-bridge', () => mocks);

import {
  cancelDesktopReminders,
  desktopReminderCapability,
  desktopReminderRequestPermission,
  normalizeDesktopReminderId,
  scheduleDesktopRecurringReminder,
  scheduleDesktopReminder,
  scheduleDesktopReminders,
} from '../desktop-reminder-driver';

beforeEach(() => {
  mocks.desktopScheduleNotification.mockReset().mockResolvedValue(true);
  mocks.desktopScheduleRecurringNotification.mockReset().mockResolvedValue(true);
  mocks.desktopCancelNotifications.mockReset().mockResolvedValue(true);
});

describe('desktop-reminder-driver · capability', () => {
  it('Windows desktop: available, granted, platform desktop; разрешение не запрашивается', async () => {
    await expect(desktopReminderCapability()).resolves.toEqual({
      available: true,
      permission: 'granted',
      platform: 'desktop',
    });
    await expect(desktopReminderRequestPermission()).resolves.toBe('granted');
    expect(mocks.desktopScheduleNotification).not.toHaveBeenCalled();
  });

  it('normalizeDesktopReminderId: только неотрицательные целые (дробные усекаются)', () => {
    expect(normalizeDesktopReminderId(650000)).toBe(650000);
    expect(normalizeDesktopReminderId(0)).toBe(0);
    expect(normalizeDesktopReminderId(12.9)).toBe(12);
    expect(normalizeDesktopReminderId(-1)).toBeNull();
    expect(normalizeDesktopReminderId(Number.NaN)).toBeNull();
    expect(normalizeDesktopReminderId(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('desktop-reminder-driver · одноразовые напоминания', () => {
  it('scheduleDesktopReminder: id/title/body/atMs (Date и число), мусор отклоняется без вызова моста', async () => {
    const at = new Date(2027, 0, 5, 18, 0, 0, 0);
    await expect(scheduleDesktopReminder({ id: 650001, at, title: 'Т', body: 'B' })).resolves.toBe(true);
    expect(mocks.desktopScheduleNotification).toHaveBeenCalledWith(650001, 'Т', 'B', at.getTime());

    await expect(scheduleDesktopReminder({ id: 650002, at: at.getTime(), title: 'T2', body: 'B2' })).resolves.toBe(
      true,
    );
    expect(mocks.desktopScheduleNotification).toHaveBeenLastCalledWith(650002, 'T2', 'B2', at.getTime());

    await expect(scheduleDesktopReminder({ id: -1, at, title: 'X', body: 'Y' })).resolves.toBe(false);
    await expect(scheduleDesktopReminder({ id: 3, at: Number.NaN, title: 'X', body: 'Y' })).resolves.toBe(false);
    expect(mocks.desktopScheduleNotification).toHaveBeenCalledTimes(2);

    mocks.desktopScheduleNotification.mockResolvedValueOnce(false);
    await expect(scheduleDesktopReminder({ id: 4, at, title: 'X', body: 'Y' })).resolves.toBe(false);
    mocks.desktopScheduleNotification.mockRejectedValueOnce(new Error('ipc fail'));
    await expect(scheduleDesktopReminder({ id: 5, at, title: 'X', body: 'Y' })).resolves.toBe(false);
  });

  it('scheduleDesktopReminders: порядок вызовов и ok/scheduled; отказ планировщика откатывает уже поставленные id', async () => {
    const items = [
      { id: 650000, at: new Date(2027, 0, 5, 18, 0, 0), title: 'A', body: 'a' },
      { id: 650001, at: new Date(2027, 0, 6, 9, 0, 0), title: 'B', body: 'b' },
    ];
    await expect(scheduleDesktopReminders(items)).resolves.toEqual({ ok: true, scheduled: 2 });
    expect(mocks.desktopScheduleNotification).toHaveBeenNthCalledWith(
      1,
      650000,
      'A',
      'a',
      new Date(2027, 0, 5, 18, 0, 0).getTime(),
    );
    expect(mocks.desktopScheduleNotification).toHaveBeenNthCalledWith(
      2,
      650001,
      'B',
      'b',
      new Date(2027, 0, 6, 9, 0, 0).getTime(),
    );

    // Невалидный элемент отсекается до вызова моста.
    mocks.desktopScheduleNotification.mockClear();
    await expect(
      scheduleDesktopReminders([
        { id: 1, at: new Date(2027, 0, 5, 18, 0, 0), title: 'A', body: 'a' },
        { id: -7, at: new Date(2027, 0, 6, 9, 0, 0), title: 'B', body: 'b' },
      ]),
    ).resolves.toMatchObject({ ok: false, scheduled: 0 });
    expect(mocks.desktopScheduleNotification).not.toHaveBeenCalled();

    // Отказ на втором элементе: первый снимается откатом.
    mocks.desktopScheduleNotification.mockClear();
    mocks.desktopScheduleNotification.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    mocks.desktopCancelNotifications.mockClear();
    const failed = await scheduleDesktopReminders(items);
    expect(failed.ok).toBe(false);
    expect(failed.scheduled).toBe(0);
    expect(failed.error).toContain('650001');
    expect(mocks.desktopCancelNotifications).toHaveBeenCalledWith([650000]);
  });
});

describe('desktop-reminder-driver · повторы (Capacitor weekday 1=Вс … 7=Сб)', () => {
  it('daily: spec без weekday; weekly: weekday 1..7 передаётся как есть', async () => {
    await expect(
      scheduleDesktopRecurringReminder({
        id: 43000,
        title: 'Приём',
        body: 'Пора',
        repeat: 'daily',
        hour: 8,
        minute: 30,
      }),
    ).resolves.toBe(true);
    expect(mocks.desktopScheduleRecurringNotification).toHaveBeenNthCalledWith(1, {
      id: 43000,
      title: 'Приём',
      body: 'Пора',
      repeat: 'daily',
      hour: 8,
      minute: 30,
    });
    expect('weekday' in (mocks.desktopScheduleRecurringNotification.mock.calls[0][0] as Record<string, unknown>)).toBe(
      false,
    );

    // 1 = воскресенье … 7 = суббота (desktop/schedule.cjs: targetJsDay = weekday - 1).
    for (const weekday of [1, 2, 3, 4, 5, 6, 7]) {
      await expect(
        scheduleDesktopRecurringReminder({
          id: 640000 + weekday,
          title: 'Тренировка',
          body: 'План',
          repeat: 'weekly',
          hour: 18,
          minute: 0,
          weekday,
        }),
      ).resolves.toBe(true);
      expect(mocks.desktopScheduleRecurringNotification).toHaveBeenLastCalledWith({
        id: 640000 + weekday,
        title: 'Тренировка',
        body: 'План',
        repeat: 'weekly',
        hour: 18,
        minute: 0,
        weekday,
      });
    }
  });

  it('невалидные repeat/hour/minute/weekday и отказ моста → false без вызова (или с ним) по правилам', async () => {
    const base = { id: 10, title: 'T', body: 'B', repeat: 'weekly' as const, hour: 9, minute: 0 };
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: 0 })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: 8 })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: 1.5 })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: undefined })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, hour: 24, weekday: 1 })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, minute: 60, weekday: 1 })).resolves.toBe(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, id: -1, weekday: 1 })).resolves.toBe(false);
    await expect(
      scheduleDesktopRecurringReminder({ ...base, repeat: 'monthly' as unknown as 'weekly', weekday: 1 }),
    ).resolves.toBe(false);
    expect(mocks.desktopScheduleRecurringNotification).not.toHaveBeenCalled();

    mocks.desktopScheduleRecurringNotification.mockResolvedValueOnce(false);
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: 7 })).resolves.toBe(false);
    mocks.desktopScheduleRecurringNotification.mockRejectedValueOnce(new Error('ipc'));
    await expect(scheduleDesktopRecurringReminder({ ...base, weekday: 7 })).resolves.toBe(false);
  });
});

describe('desktop-reminder-driver · отмена', () => {
  it('cancelDesktopReminders: чистит id, вызывает мост один раз', async () => {
    await expect(cancelDesktopReminders([650000, 650001.9, -5, 650000])).resolves.toBe(true);
    expect(mocks.desktopCancelNotifications).toHaveBeenCalledWith([650000, 650001]);

    await expect(cancelDesktopReminders([])).resolves.toBe(true);
    await expect(cancelDesktopReminders([-1, Number.NaN])).resolves.toBe(true);
    expect(mocks.desktopCancelNotifications).toHaveBeenCalledTimes(1);

    mocks.desktopCancelNotifications.mockResolvedValueOnce(false);
    await expect(cancelDesktopReminders([650000])).resolves.toBe(false);
    mocks.desktopCancelNotifications.mockRejectedValueOnce(new Error('ipc'));
    await expect(cancelDesktopReminders([650000])).resolves.toBe(false);
  });
});
