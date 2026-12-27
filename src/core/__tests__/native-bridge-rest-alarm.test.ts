/**
 * native-bridge-rest-alarm.test.ts — баннер «отдых закончится молча».
 *
 * Проверяем чистую логику разрешений без реального APK:
 *  - denied → баннер «уведомления выключены»;
 *  - granted+exact denied → ведём на экран точных будильников;
 *  - web/TG → unsupported, никаких системных вызовов.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(opts: {
  native: boolean;
  display?: 'granted' | 'denied' | 'prompt';
  exact?: 'granted' | 'denied';
  onChangeExact?: () => void;
  onSchedule?: (options: unknown) => void;
  onCancel?: (options: unknown) => void;
  cancelFails?: boolean;
  openSettings?: () => Promise<boolean>;
}) {
  vi.resetModules();
  vi.doMock('../app-platform', () => ({
    isCapacitorNative: () => opts.native,
    isDesktopApp: () => false,
  }));
  vi.doMock('@capacitor/local-notifications', () => ({
    LocalNotifications: {
      checkPermissions: async () => ({ display: opts.display ?? 'granted' }),
      checkExactNotificationSetting: async () => ({ exact_alarm: opts.exact ?? 'granted' }),
      changeExactNotificationSetting: async () => {
        opts.onChangeExact?.();
        return { exact_alarm: 'granted' };
      },
      schedule: async (options: unknown) => {
        opts.onSchedule?.(options);
        return { notifications: [] };
      },
      requestPermissions: async () => ({ display: opts.display ?? 'granted' }),
      cancel: async (options: unknown) => {
        opts.onCancel?.(options);
        if (opts.cancelFails) throw new Error('plugin cancel failed');
        return undefined;
      },
    },
  }));
  if (opts.openSettings) {
    vi.doMock('../widget-bridge', () => ({ openNotificationSettings: opts.openSettings }));
  }
  return import('../native-bridge');
}

describe('restAlarmStatus / openRestAlarmSettings', () => {
  afterEach(() => {
    vi.doUnmock('../app-platform');
    vi.doUnmock('@capacitor/local-notifications');
    vi.doUnmock('../widget-bridge');
    vi.resetModules();
  });

  it('denied уведомления → denied и системные настройки приложения, а не exact-экран', async () => {
    let changed = 0;
    let opened = 0;
    const bridge = await load({
      native: true,
      display: 'denied',
      exact: 'denied',
      onChangeExact: () => changed++,
      openSettings: async () => {
        opened += 1;
        return true;
      },
    });

    await expect(bridge.restAlarmStatus()).resolves.toEqual({ permission: 'denied', exact: 'denied' });
    await expect(bridge.openRestAlarmSettings()).resolves.toBe(true);
    // POST_NOTIFICATIONS чинится только в настройках приложения, не в «Alarms & reminders».
    expect(opened).toBe(1);
    expect(changed).toBe(0);
  });

  it('granted, но точные будильники выключены → inexact и экран точных будильников', async () => {
    let changed = 0;
    const bridge = await load({ native: true, display: 'granted', exact: 'denied', onChangeExact: () => changed++ });

    await expect(bridge.restAlarmStatus()).resolves.toEqual({ permission: 'granted', exact: 'denied' });
    await expect(bridge.openRestAlarmSettings()).resolves.toBe(true);
    expect(changed).toBe(1);
  });

  it('всё разрешено → системные настройки не трогаем', async () => {
    let changed = 0;
    const bridge = await load({ native: true, display: 'granted', exact: 'granted', onChangeExact: () => changed++ });

    await expect(bridge.restAlarmStatus()).resolves.toEqual({ permission: 'granted', exact: 'granted' });
    // Веб-плагин моста недоступен в jsdom — false, но exact-экран не открываем.
    await bridge.openRestAlarmSettings();
    expect(changed).toBe(0);
  });

  it('exact разрешён → открываются настройки уведомлений приложения', async () => {
    let openedAppSettings = 0;
    const bridge = await load({
      native: true,
      display: 'granted',
      exact: 'granted',
      openSettings: async () => {
        openedAppSettings += 1;
        return true;
      },
    });

    // exact разрешён → ведём в настройки уведомлений приложения; вызов доходит.
    await expect(bridge.openRestAlarmSettings()).resolves.toBe(true);
    expect(openedAppSettings).toBe(1);
  });

  it('8801 ставится как exact-уведомление', async () => {
    let scheduled: unknown = null;
    const bridge = await load({
      native: true,
      display: 'granted',
      exact: 'granted',
      onSchedule: (options) => {
        scheduled = options;
      },
    });

    await expect(bridge.scheduleLocalNotificationAt(8801, 'Отдых', 'Пора', Date.now() + 60_000)).resolves.toBe(true);
    const notifications = (scheduled as { notifications?: Array<{ id: number; isExactNotification?: boolean }> })
      .notifications;
    expect(notifications?.[0]?.id).toBe(8801);
    expect(notifications?.[0]?.isExactNotification).toBe(true);
  });

  it('exact-грант известен как выключенный → следующий 8801 ставится неточным (без экрана настроек)', async () => {
    let scheduled: unknown = null;
    const bridge = await load({
      native: true,
      display: 'granted',
      exact: 'denied',
      onSchedule: (options) => {
        scheduled = options;
      },
    });

    await bridge.restAlarmStatus();
    await expect(bridge.scheduleLocalNotificationAt(8801, 'Отдых', 'Пора', Date.now() + 60_000)).resolves.toBe(true);
    const notifications = (scheduled as { notifications?: Array<{ isExactNotification?: boolean }> }).notifications;
    expect(notifications?.[0]?.isExactNotification).toBe(false);
  });

  it('вне APK — unsupported и false, без плагинов', async () => {
    const bridge = await load({ native: false });
    await expect(bridge.restAlarmStatus()).resolves.toEqual({ permission: 'unsupported', exact: 'unknown' });
    await expect(bridge.openRestAlarmSettings()).resolves.toBe(false);
  });

  it('cancelScheduledRemindersStrict: native + плагин resolve → true, id переданы', async () => {
    let cancelled: unknown = null;
    const bridge = await load({
      native: true,
      onCancel: (options) => {
        cancelled = options;
      },
    });

    await expect(bridge.cancelScheduledRemindersStrict([660000, 660001])).resolves.toBe(true);
    expect(cancelled).toEqual({ notifications: [{ id: 660000 }, { id: 660001 }] });
  });

  it('cancelScheduledRemindersStrict: native + плагин reject → false (ошибка не глотается)', async () => {
    const bridge = await load({ native: true, cancelFails: true });

    await expect(bridge.cancelScheduledRemindersStrict([660000])).resolves.toBe(false);
  });

  it('cancelScheduledRemindersStrict: вне native / пустой список → true без вызова плагина', async () => {
    const web = await load({ native: false, cancelFails: true });
    await expect(web.cancelScheduledRemindersStrict([660000])).resolves.toBe(true);

    let cancelCalls = 0;
    const native = await load({
      native: true,
      onCancel: () => {
        cancelCalls += 1;
      },
    });
    await expect(native.cancelScheduledRemindersStrict([])).resolves.toBe(true);
    expect(cancelCalls).toBe(0);
  });
});
