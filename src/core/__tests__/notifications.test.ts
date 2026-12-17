/**
 * notifications.test.ts — честный слой уведомлений:
 *  • planDueNotifications: сроки заметок (09:00) и задачи планера (reminder||time);
 *  • capability/request: native (APK) vs web/TG, фон только в APK;
 *  • syncDueNotifications: мастер выключен / нет разрешения → 0 и отмена;
 *    native-ids переиспользуются и снимаются; web-таймеры только пока открыто;
 *  • sendTestNotification не врёт при отказе.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  scheduleAt: vi.fn(),
  cancelReminders: vi.fn(),
  notif: {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    schedule: vi.fn(),
    cancel: vi.fn(),
  },
}));

vi.mock('../app-platform', () => ({
  isCapacitorNative: () => h.native,
}));

vi.mock('../native-bridge', () => ({
  scheduleLocalNotificationAt: h.scheduleAt,
  cancelScheduledReminders: h.cancelReminders,
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: h.notif,
}));

import {
  DEFAULT_NOTE_REMINDER_TIME,
  NOTIFY_DUE_ID_BASE,
  NOTIFY_DUE_IDS_KEY,
  NOTIFY_PREFS_KEY,
  REST_TIMER_NOTIFICATION_ID,
  cancelAllUserNotifications,
  cancelDueNotifications,
  getNotifyCapability,
  initDueNotificationsSync,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  normalizeNoteReminderTime,
  planDueNotifications,
  requestNotifyPermission,
  saveFeatureNotifyPrefs,
  sendTestNotification,
  syncDueNotifications,
  _resetDueNotificationsSyncForTests,
} from '../notifications';
import { getDefaultSettings } from '../types';
import { localIsoDate } from '../local-date';

function setMaster(on: boolean) {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = on;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
}

function futureDate(daysAhead = 2): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return localIsoDate(d);
}

function stubNotification(permission: string, requestResult?: () => Promise<string>) {
  const ctor: any = vi.fn(function (this: any, title: string, opts?: unknown) {
    this.title = title;
    this.opts = opts;
  });
  ctor.permission = permission;
  ctor.requestPermission = vi.fn(requestResult ?? (async () => permission));
  vi.stubGlobal('Notification', ctor);
  return ctor;
}

function resetMocks() {
  h.native = false;
  h.scheduleAt.mockReset().mockResolvedValue(true);
  h.cancelReminders.mockReset().mockResolvedValue(undefined);
  h.notif.checkPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  h.notif.requestPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  h.notif.schedule.mockReset().mockResolvedValue({ notifications: [] });
  h.notif.cancel.mockReset().mockResolvedValue(undefined);
}

beforeEach(() => {
  localStorage.clear();
  resetMocks();
});

afterEach(async () => {
  _resetDueNotificationsSyncForTests();
  await cancelDueNotifications();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('planDueNotifications', () => {
  const now = new Date(2026, 11, 15, 10, 0, 0).getTime();

  it('заметка со сроком → 09:00 по местному времени', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Проверить анализы', body: 'Записаться', dueAt: '2026-12-16' }],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      source: 'note',
      title: 'Заметка: Проверить анализы',
      body: 'Записаться',
      atMs: new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    });
    expect(out[0].key).toBe(`note:n1:${out[0].atMs}`);
  });

  it('заметки: прошедшие и удалённые пропускаются, закреплённая со сроком — напоминает', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [
        { id: 'past', title: 'Вчера', dueAt: '2026-12-15' },
        { id: 'del', title: 'Удалена', dueAt: '2026-12-17', deletedAt: '2026-12-14T10:00:00Z' },
        { id: 'pin', title: 'Закреплена', dueAt: '2026-12-18' },
        { id: 'none', title: 'Без срока', dueAt: null },
      ],
    });
    expect(out.map((x) => x.key.split(':')[1])).toEqual(['pin']);
  });

  it('задачи: reminder приоритетнее time, done и без времени пропускаются', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: true,
      tasks: [
        { id: 'rem', title: 'С напоминанием', date: '2026-12-16', time: '11:00', reminder: '14:30', done: false },
        { id: 'time', title: 'По времени', date: '2026-12-16', time: '12:15', done: false },
        { id: 'done', title: 'Готово', date: '2026-12-16', time: '12:00', done: true },
        { id: 'notime', title: 'На весь день', date: '2026-12-16', time: null, reminder: null, done: false },
        { id: 'past', title: 'Прошла', date: '2026-12-14', time: '18:00', done: false },
      ],
    });
    expect(out.map((x) => x.key.split(':')[1])).toEqual(['time', 'rem']);
    const rem = out.find((x) => x.key.startsWith('task:rem:'))!;
    expect(rem.atMs).toBe(new Date(2026, 11, 16, 14, 30, 0, 0).getTime());
    const time = out.find((x) => x.key.startsWith('task:time:'))!;
    expect(time.atMs).toBe(new Date(2026, 11, 16, 12, 15, 0, 0).getTime());
  });

  it('заметки: своё время noteTime (HH:MM), невалидное время → 09:00', () => {
    const notes = [{ id: 'n1', title: 'Проверить анализы', dueAt: '2026-12-16' }];
    const custom = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '07:30',
      notes,
    });
    expect(custom).toHaveLength(1);
    expect(custom[0].atMs).toBe(new Date(2026, 11, 16, 7, 30, 0, 0).getTime());

    const invalid = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '99:99',
      notes,
    });
    expect(invalid[0].atMs).toBe(new Date(2026, 11, 16, 9, 0, 0, 0).getTime());

    const defaultTime = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes,
    });
    expect(defaultTime[0].atMs).toBe(new Date(2026, 11, 16, 9, 0, 0, 0).getTime());
    expect(DEFAULT_NOTE_REMINDER_TIME).toBe('09:00');
    expect(normalizeNoteReminderTime('7:05')).toBe('07:05');
    expect(normalizeNoteReminderTime(undefined)).toBe('09:00');
  });

  it('выключенные функции не дают напоминаний', () => {
    const out = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Т', dueAt: '2026-12-20' }],
      tasks: [{ id: 't1', title: 'Т', date: '2026-12-20', time: '10:00', done: false }],
    });
    expect(out).toEqual([]);
  });
});

describe('возможности и разрешения', () => {
  it('web: supported, background=false; prompt/denied/granted', async () => {
    stubNotification('granted');
    await expect(getNotifyCapability()).resolves.toEqual({
      platform: 'web',
      permission: 'granted',
      supported: true,
      background: false,
    });
    stubNotification('default');
    await expect(getNotifyCapability()).resolves.toMatchObject({ permission: 'prompt', background: false });
    stubNotification('denied');
    await expect(getNotifyCapability()).resolves.toMatchObject({ permission: 'denied', background: false });
  });

  it('web без Notification API → unsupported', async () => {
    vi.stubGlobal('Notification', undefined);
    await expect(getNotifyCapability()).resolves.toEqual({
      platform: 'web',
      permission: 'unsupported',
      supported: false,
      background: false,
    });
  });

  it('native (APK): supported и background=true, разрешение из плагина', async () => {
    h.native = true;
    h.notif.checkPermissions.mockResolvedValue({ display: 'denied' });
    await expect(getNotifyCapability()).resolves.toEqual({
      platform: 'native',
      permission: 'denied',
      supported: true,
      background: true,
    });
    h.notif.requestPermissions.mockResolvedValue({ display: 'granted' });
    await expect(requestNotifyPermission()).resolves.toBe('granted');
    h.notif.requestPermissions.mockResolvedValue({ display: 'denied' });
    await expect(requestNotifyPermission()).resolves.toBe('denied');
  });

  it('web requestNotifyPermission: спрашивает только если ещё не решено', async () => {
    const n = stubNotification('default', async () => 'granted');
    await expect(requestNotifyPermission()).resolves.toBe('granted');
    expect(n.requestPermission).toHaveBeenCalledTimes(1);
    stubNotification('granted');
    await expect(requestNotifyPermission()).resolves.toBe('granted');
    stubNotification('denied');
    await expect(requestNotifyPermission()).resolves.toBe('denied');
    stubNotification('default', async () => 'denied');
    await expect(requestNotifyPermission()).resolves.toBe('denied');
  });
});

describe('sendTestNotification', () => {
  it('web: отказ/ошибка → false, разрешено → true', async () => {
    stubNotification('denied');
    await expect(sendTestNotification('T', 'B')).resolves.toBe(false);
    const n = stubNotification('granted');
    await expect(sendTestNotification('T', 'B')).resolves.toBe(true);
    expect(n).toHaveBeenCalled();
  });

  it('native: без разрешения не планирует и возвращает false', async () => {
    h.native = true;
    h.notif.checkPermissions.mockResolvedValue({ display: 'denied' });
    h.notif.requestPermissions.mockResolvedValue({ display: 'denied' });
    await expect(sendTestNotification('T', 'B')).resolves.toBe(false);
    expect(h.notif.schedule).not.toHaveBeenCalled();

    h.notif.requestPermissions.mockResolvedValue({ display: 'granted' });
    h.notif.checkPermissions.mockResolvedValue({ display: 'granted' });
    await expect(sendTestNotification('T', 'B')).resolves.toBe(true);
    expect(h.notif.schedule).toHaveBeenCalledTimes(1);
  });
});

describe('syncDueNotifications', () => {
  function writeNotesAndTasks() {
    const due = futureDate(2);
    const iso = new Date().toISOString();
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'n1',
            title: 'Заметка',
            body: '',
            athleteId: null,
            week: null,
            pinned: false,
            dueAt: due,
            priority: 'normal',
            createdAt: iso,
            updatedAt: iso,
          },
        ],
      }),
    );
    localStorage.setItem(
      'he_coach_planner',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 't1',
            title: 'Задача',
            date: due,
            time: '10:00',
            reminder: '11:00',
            athleteId: null,
            done: false,
            note: '',
            createdAt: iso,
            updatedAt: iso,
          },
        ],
      }),
    );
  }

  it('мастер выключен → 0 и снимает отслеживаемые id', async () => {
    setMaster(false);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE]));

    const res = await syncDueNotifications();
    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'granted' });
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE]);
    expect(h.scheduleAt).not.toHaveBeenCalled();
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('нет разрешения на native → 0 и не планирует', async () => {
    setMaster(true);
    h.native = true;
    h.notif.checkPermissions.mockResolvedValue({ display: 'denied' });
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeNotesAndTasks();

    const res = await syncDueNotifications();
    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'denied' });
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('native: планирует заметки/задачи, id переиспользуются и снимаются', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    writeNotesAndTasks();

    await expect(isMasterNotificationsEnabled()).toBe(true);
    const first = await syncDueNotifications();
    expect(first).toEqual({ scheduled: 2, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt).toHaveBeenCalledTimes(2);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
    expect(h.scheduleAt.mock.calls[1][0]).toBe(NOTIFY_DUE_ID_BASE + 1);
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([
      NOTIFY_DUE_ID_BASE,
      NOTIFY_DUE_ID_BASE + 1,
    ]);

    h.cancelReminders.mockClear();
    h.scheduleAt.mockClear();
    const second = await syncDueNotifications();
    expect(second.scheduled).toBe(2);
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    expect(h.scheduleAt.mock.calls.map((c) => c[0])).toEqual([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);

    setMaster(false);
    h.cancelReminders.mockClear();
    h.scheduleAt.mockClear();
    const off = await syncDueNotifications();
    expect(off.scheduled).toBe(0);
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    expect(h.scheduleAt).not.toHaveBeenCalled();
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('оба канала включены: задачи ведёт тренер (730000+), core ставит только заметки и снимает старые 690000-задачи', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    writeNotesAndTasks();
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 1, platform: 'native', permission: 'granted' });
    // Старые id (в т.ч. задачи из 690000+) сняты перед пересборкой.
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
    expect(h.scheduleAt.mock.calls[0][1]).toBe('Заметка: Заметка');
    const scheduledIds = h.scheduleAt.mock.calls.map((c) => c[0] as number);
    expect(scheduledIds.some((id) => id >= 730_000 && id < 730_050)).toBe(false);
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([NOTIFY_DUE_ID_BASE]);
  });

  it('оба канала включены, но заметки выключены: core не ставит задачи-дубли и очищает старые id', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    writeNotesAndTasks();
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'granted' });
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    expect(h.scheduleAt).not.toHaveBeenCalled();
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('тренер выключен → core сам ставит задачи в 690000+', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
    localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 1, enabled: false, enabledAt: null }));
    writeNotesAndTasks();

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 1, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
    expect(h.scheduleAt.mock.calls[0][1]).toBe('Задача: Задача');
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([NOTIFY_DUE_ID_BASE]);
  });

  it('sync передаёт noteTime из префов в расписание заметок', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '07:30' });
    writeNotesAndTasks();

    const res = await syncDueNotifications();

    expect(res.scheduled).toBe(1);
    const due = futureDate(2);
    expect(h.scheduleAt).toHaveBeenCalledWith(
      NOTIFY_DUE_ID_BASE,
      'Заметка: Заметка',
      expect.any(String),
      new Date(`${due}T07:30:00`).getTime(),
    );
  });

  it('web: фона нет (background=false), ближайшее в 24ч ставится таймером', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = false;
    stubNotification('granted');
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'n1',
            title: 'Завтра',
            body: '',
            athleteId: null,
            week: null,
            pinned: false,
            dueAt: '2026-12-16',
            priority: 'normal',
            createdAt: '2026-12-15T00:00:00.000Z',
            updatedAt: '2026-12-15T00:00:00.000Z',
          },
        ],
      }),
    );

    const res = await syncDueNotifications();
    expect(res).toEqual({ scheduled: 1, platform: 'web', permission: 'granted' });
    expect(h.scheduleAt).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
  });

  it('префы функций читаются/пишутся и переживают битый JSON', () => {
    localStorage.setItem(NOTIFY_PREFS_KEY, '{битый');
    expect(loadFeatureNotifyPrefs()).toEqual({
      version: 1,
      notes: false,
      tasks: false,
      noteTime: DEFAULT_NOTE_REMINDER_TIME,
    });
    const saved = saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    expect(saved).toEqual({ version: 1, notes: true, tasks: true, noteTime: '09:00' });
    expect(loadFeatureNotifyPrefs()).toEqual({ version: 1, notes: true, tasks: true, noteTime: '09:00' });
  });

  it('старые префы без noteTime получают 09:00, битое время нормализуется', () => {
    localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify({ version: 1, notes: true, tasks: false }));
    expect(loadFeatureNotifyPrefs()).toEqual({ version: 1, notes: true, tasks: false, noteTime: '09:00' });

    localStorage.setItem(
      NOTIFY_PREFS_KEY,
      JSON.stringify({ version: 1, notes: true, tasks: false, noteTime: '25:99' }),
    );
    expect(loadFeatureNotifyPrefs().noteTime).toBe('09:00');

    const saved = saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '7:05' });
    expect(saved.noteTime).toBe('07:05');
    expect(loadFeatureNotifyPrefs().noteTime).toBe('07:05');
  });
});

describe('cancelAllUserNotifications', () => {
  it('снимает все диапазоны включая 8801, сбрасывает he_coach_reminders и tracked ids', async () => {
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));

    await cancelAllUserNotifications();

    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([42000, 42010, 41000, 41006, 730000, 730049, 8801]));
    expect(REST_TIMER_NOTIFICATION_ID).toBe(8801);
    expect(allIds).toEqual(expect.arrayContaining([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));
    expect(JSON.parse(localStorage.getItem('he_coach_reminders') || '{}')).toMatchObject({ enabled: false });
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });
});

describe('initDueNotificationsSync', () => {
  it('мастер включён: сразу пересобирает расписание и по visibilitychange(visible) с debounce', async () => {
    setMaster(true);
    h.native = true;
    h.notif.checkPermissions.mockResolvedValue({ display: 'granted' });
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    const due = futureDate(2);
    const iso = new Date().toISOString();
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'n1',
            title: 'Заметка',
            body: '',
            athleteId: null,
            week: null,
            pinned: false,
            dueAt: due,
            priority: 'normal',
            createdAt: iso,
            updatedAt: iso,
          },
        ],
      }),
    );

    initDueNotificationsSync();
    await new Promise((r) => setTimeout(r, 40));
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    h.scheduleAt.mockClear();

    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    try {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 350));
      expect(h.scheduleAt).not.toHaveBeenCalled();

      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 360));
      expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as any).visibilityState;
      _resetDueNotificationsSyncForTests();
    }
  });
});
