/**
 * native-bridge-desktop.test.ts — Windows desktop-ветки native-bridge:
 * уведомления/планировщик идут через desktop-мост, haptics/share — безопасный
 * no-op/фолбэк, файлы — через диалог сохранения, device info — версия exe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const desktopMocks = vi.hoisted(() => ({
  desktopNotify: vi.fn(async () => true),
  desktopScheduleNotification: vi.fn(async () => true),
  desktopScheduleRecurringNotification: vi.fn(async () => true),
  desktopCancelNotifications: vi.fn(async () => true),
  desktopSaveTextFile: vi.fn(async () => ({ saved: true, path: 'C:/out/file.txt' })),
  desktopWriteAppDataFile: vi.fn(async () => true),
  desktopReadAppDataFile: vi.fn(async () => '{"ok":true}'),
  desktopGetInfo: vi.fn(async () => ({
    version: '3.0.54',
    name: 'Health Engine',
    platform: 'win32',
    arch: 'x64',
    osVersion: '10.0.19045',
    electron: '45.8.2',
    chrome: '142.0.0.0',
    isPackaged: true,
    userData: 'C:/data',
  })),
}));

vi.mock('../app-platform', () => ({
  isCapacitorNative: () => false,
  isDesktopApp: () => true,
  isNativeApp: () => false,
}));

vi.mock('../desktop-bridge', () => desktopMocks);

import {
  cancelLocalNotification,
  cancelScheduledReminders,
  cancelScheduledRemindersStrict,
  getDeviceInfo,
  haptics,
  loadNativeJsonBackup,
  notifyLocal,
  restAlarmStatus,
  saveNativeJsonBackup,
  saveTextFile,
  scheduleDailyReminders,
  scheduleLocalNotificationAt,
  scheduleWeeklyReminders,
  shareText,
} from '../native-bridge';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('native-bridge на Windows desktop', () => {
  it('1. уведомления и разовые напоминания уходят в desktop-мост', async () => {
    expect(await notifyLocal('Заголовок', 'Текст')).toBe(true);
    expect(desktopMocks.desktopNotify).toHaveBeenCalledWith('Заголовок', 'Текст');

    const at = Date.now() + 60_000;
    expect(await scheduleLocalNotificationAt(101, 'T', 'B', at)).toBe(true);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledWith(101, 'T', 'B', at);

    // прошлое время не планируется
    expect(await scheduleLocalNotificationAt(102, 'T', 'B', Date.now() - 1)).toBe(false);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledTimes(1);
  });

  it('2. weekly/daily/отмена маршрутизируются в desktop-планировщик', async () => {
    const weekly = await scheduleWeeklyReminders([
      { id: 1, weekday: 2, hour: 9, minute: 30, title: 'A', body: 'B' },
      { id: 2, weekday: 5, hour: 10, minute: 0, title: 'C', body: 'D' },
    ]);
    expect(weekly).toBe(2);
    expect(desktopMocks.desktopScheduleRecurringNotification).toHaveBeenNthCalledWith(1, {
      id: 1,
      title: 'A',
      body: 'B',
      repeat: 'weekly',
      hour: 9,
      minute: 30,
      weekday: 2,
    });

    const daily = await scheduleDailyReminders([{ id: 3, hour: 8, minute: 15, title: 'E', body: 'F' }]);
    expect(daily).toBe(1);
    expect(desktopMocks.desktopScheduleRecurringNotification).toHaveBeenLastCalledWith({
      id: 3,
      title: 'E',
      body: 'F',
      repeat: 'daily',
      hour: 8,
      minute: 15,
    });

    expect(await cancelLocalNotification(3.9)).toBe(true);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([3]);
    await cancelScheduledReminders([1, 2]);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([1, 2]);
    await expect(cancelScheduledRemindersStrict([4, 5])).resolves.toBe(true);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([4, 5]);

    await expect(restAlarmStatus()).resolves.toEqual({ permission: 'granted', exact: 'granted' });
  });

  it('3. файлы/бэкапы/device info: системный диалог и версия exe', async () => {
    await expect(saveTextFile('report.csv', 'a;b')).resolves.toBe(true);
    expect(desktopMocks.desktopSaveTextFile).toHaveBeenCalledWith('report.csv', 'a;b');
    await expect(saveNativeJsonBackup('backup.json', { a: 1 })).resolves.toBe(true);
    expect(desktopMocks.desktopWriteAppDataFile).toHaveBeenCalledWith('backup.json', '{"a":1}');
    await expect(loadNativeJsonBackup('backup.json')).resolves.toEqual({ ok: true });
    await expect(getDeviceInfo()).resolves.toEqual({
      platform: 'win32',
      model: 'Desktop',
      osVersion: '10.0.19045',
      appVersion: '3.0.54',
    });
  });

  it('4. haptics — no-op, shareText — false (фолбэк на буфер обмена)', async () => {
    await expect(haptics('heavy')).resolves.toBeUndefined();
    await expect(shareText({ title: 'T', text: 'B' })).resolves.toBe(false);
  });
});
