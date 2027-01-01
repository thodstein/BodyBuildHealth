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
  desktop: false,
  scheduleAt: vi.fn(),
  cancelReminders: vi.fn(),
  scheduleDaily: vi.fn(),
  scheduleWeekly: vi.fn(),
  combatResync: vi.fn(),
  ssSync: vi.fn(),
  bbResync: vi.fn(),
  notif: {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    schedule: vi.fn(),
    cancel: vi.fn(),
  },
}));

vi.mock('../app-platform', () => ({
  isCapacitorNative: () => h.native,
  isDesktopApp: () => h.desktop,
}));

vi.mock('../native-bridge', () => ({
  scheduleLocalNotificationAt: h.scheduleAt,
  cancelScheduledReminders: h.cancelReminders,
  scheduleDailyReminders: h.scheduleDaily,
  scheduleWeeklyReminders: h.scheduleWeekly,
  jsDayToCapacitorWeekday: (d: number) => ((d + 1) % 7) + 1,
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: h.notif,
}));

vi.mock('../../engines/combat/combat-reminders', () => ({
  resyncCombatRemindersFromStored: h.combatResync,
}));

vi.mock('../../engines/strength-sport/strength-sport-reminders.engine', () => ({
  syncSSReminders: h.ssSync,
}));

vi.mock('../../engines/bb/bb-reminders.engine', () => ({
  resyncBBRemindersFromStored: h.bbResync,
}));

import {
  DEFAULT_NOTE_REMINDER_TIME,
  DEFAULT_QUIET_END,
  DEFAULT_QUIET_START,
  NOTIFY_DUE_ID_BASE,
  NOTIFY_DUE_IDS_KEY,
  NOTIFY_PREFS_KEY,
  NOTIFY_SNOOZE_KEY,
  REST_TIMER_NOTIFICATION_ID,
  SS_REMINDER_IDS_KEY,
  cancelAllUserNotifications,
  cancelDueNotifications,
  cancelUserNotificationAlarms,
  clearNotifySnooze,
  coachSnoozeKey,
  getNotifyCapability,
  initDueNotificationsSync,
  isMasterNotificationsEnabled,
  loadFeatureNotifyPrefs,
  normalizeNoteReminderTime,
  normalizeQuietTime,
  noteEffectiveReminderHm,
  noteSnoozeKey,
  planDueNotifications,
  planDueNotificationsInfo,
  queueDueNotificationSync,
  readNotifySnooze,
  readNotifySnoozeRaw,
  requestNotifyPermission,
  rescheduleStoredReminderAlarms,
  saveFeatureNotifyPrefs,
  saveFeatureNotifyPrefsChecked,
  sendTestNotification,
  setNotifySnooze,
  shiftTimeOutOfQuietHours,
  syncDueNotifications,
  taskSnoozeKey,
  writeNotifySnooze,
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

function coachReminderRange(): number[] {
  return Array.from({ length: 50 }, (_, i) => 730_000 + i);
}

function writeCoachRemindersEnabled(enabled = true): void {
  localStorage.setItem(
    'he_coach_reminders',
    JSON.stringify({
      version: 1,
      enabled,
      enabledAt: enabled ? '2026-12-01T10:00:00.000Z' : null,
    }),
  );
}

function writePlannerTasks(
  items: Array<{
    id: string;
    title: string;
    date: string;
    time?: string | null;
    reminder?: string | null;
    done?: boolean;
  }>,
): void {
  const iso = new Date().toISOString();
  localStorage.setItem(
    'he_coach_planner',
    JSON.stringify({
      version: 1,
      items: items.map((t) => ({
        id: t.id,
        title: t.title,
        date: t.date,
        time: t.time ?? null,
        ...(t.reminder ? { reminder: t.reminder } : {}),
        athleteId: null,
        done: t.done === true,
        note: '',
        createdAt: iso,
        updatedAt: iso,
      })),
    }),
  );
}

function writeNotes(items: Array<{ id: string; title: string; dueAt: string; remindTime?: string | null }>): void {
  const iso = new Date().toISOString();
  localStorage.setItem(
    'he_coach_notes',
    JSON.stringify({
      version: 1,
      items: items.map((n) => ({
        id: n.id,
        title: n.title,
        body: '',
        athleteId: null,
        week: null,
        pinned: false,
        dueAt: n.dueAt,
        ...(n.remindTime !== undefined ? { remindTime: n.remindTime } : {}),
        priority: 'normal',
        createdAt: iso,
        updatedAt: iso,
      })),
    }),
  );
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
  h.desktop = false;
  h.scheduleAt.mockReset().mockResolvedValue(true);
  h.cancelReminders.mockReset().mockResolvedValue(undefined);
  h.scheduleDaily.mockReset().mockResolvedValue(0);
  h.scheduleWeekly.mockReset().mockResolvedValue(0);
  h.notif.checkPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  h.notif.requestPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  h.notif.schedule.mockReset().mockResolvedValue({ notifications: [] });
  h.notif.cancel.mockReset().mockResolvedValue(undefined);
  h.combatResync.mockReset().mockResolvedValue(null);
  h.ssSync.mockReset().mockResolvedValue({
    status: 'scheduled',
    scheduled: 1,
    ids: [640000],
    note: 'Запланировано: 1',
    reminders: [],
  });
  h.bbResync.mockReset().mockResolvedValue({
    status: 'scheduled',
    scheduled: 1,
    ids: [650000],
    note: 'Запланировано: 1',
    reminders: [],
  });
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

  it('заметки: своё remindTime перекрывает глобальное noteTime; нет/битое → глобальное, иначе 09:00', () => {
    const notes = [
      { id: 'own', title: 'Своё', body: 'Текст', dueAt: '2026-12-16', remindTime: '07:30' },
      { id: 'ownShort', title: 'Короткое', dueAt: '2026-12-16', remindTime: '7:05' },
      { id: 'absent', title: 'Без своего', dueAt: '2026-12-16' },
      { id: 'null', title: 'Null', dueAt: '2026-12-16', remindTime: null },
      { id: 'bad', title: 'Битое', dueAt: '2026-12-16', remindTime: '99:99' },
      { id: 'garbage', title: 'Мусор', dueAt: '2026-12-16', remindTime: 'abc' },
      { id: 'nodue', title: 'Без срока', dueAt: null, remindTime: '06:00' },
      {
        id: 'deleted',
        title: 'Удалена',
        dueAt: '2026-12-16',
        remindTime: '06:00',
        deletedAt: '2026-12-14T10:00:00Z',
      },
      { id: 'todayPast', title: 'Сегодня прошло', dueAt: '2026-12-15', remindTime: '07:00' },
      { id: 'todayLater', title: 'Сегодня позже', dueAt: '2026-12-15', remindTime: '12:00' },
    ];
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '08:15',
      notes,
    });
    const at = (id: string) => out.find((x) => x.key.startsWith(`note:${id}:`))!;
    expect(out.map((x) => x.key.split(':')[1]).sort()).toEqual([
      'absent',
      'bad',
      'garbage',
      'null',
      'own',
      'ownShort',
      'todayLater',
    ]);
    expect(at('own').atMs).toBe(new Date(2026, 11, 16, 7, 30, 0, 0).getTime());
    expect(at('own').title).toBe('Заметка: Своё');
    expect(at('own').body).toBe('Текст');
    expect(at('ownShort').atMs).toBe(new Date(2026, 11, 16, 7, 5, 0, 0).getTime());
    for (const id of ['absent', 'null', 'bad', 'garbage']) {
      expect(at(id).atMs, id).toBe(new Date(2026, 11, 16, 8, 15, 0, 0).getTime());
    }
    expect(at('todayLater').atMs).toBe(new Date(2026, 11, 15, 12, 0, 0, 0).getTime());

    // Глобальное noteTime невалидно/не задано — fallback 09:00; своё время всё равно главнее.
    const noGlobal = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '25:00',
      notes: [
        { id: 'fallback', title: 'Fallback', dueAt: '2026-12-16' },
        { id: 'own2', title: 'Своё', dueAt: '2026-12-16', remindTime: '06:45' },
      ],
    });
    expect(noGlobal.find((x) => x.key.startsWith('note:fallback:'))!.atMs).toBe(
      new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    );
    expect(noGlobal.find((x) => x.key.startsWith('note:own2:'))!.atMs).toBe(
      new Date(2026, 11, 16, 6, 45, 0, 0).getTime(),
    );
  });

  it('planDueNotificationsInfo: per-note remindTime задаёт порядок и не ломает total/truncated', () => {
    const notes = [
      { id: 'n1', title: 'Позже', dueAt: '2026-12-16', remindTime: '12:00' },
      { id: 'n2', title: 'Раньше', dueAt: '2026-12-16', remindTime: '07:00' },
      { id: 'n3', title: 'Завтра', dueAt: '2026-12-17' },
      { id: 'past', title: 'Прошла', dueAt: '2026-12-15', remindTime: '07:00' },
    ];
    const base = { now, notesEnabled: true, tasksEnabled: false, noteTime: '07:30', notes };
    const info = planDueNotificationsInfo({ ...base, limit: 2 });
    expect(info.total).toBe(3);
    expect(info.planned).toHaveLength(2);
    expect(info.truncated).toBe(1);
    expect(info.planned.map((x) => x.key.split(':')[1])).toEqual(['n2', 'n1']);
    expect(info.planned[0].atMs).toBe(new Date(2026, 11, 16, 7, 0, 0, 0).getTime());
    expect(info.planned[0].title).toBe('Заметка: Раньше');
    expect(info.planned[1].atMs).toBe(new Date(2026, 11, 16, 12, 0, 0, 0).getTime());

    const all = planDueNotificationsInfo({ ...base, limit: 10 });
    expect(all.total).toBe(3);
    expect(all.planned).toHaveLength(3);
    expect(all.truncated).toBe(0);
    expect(all.planned.map((x) => x.key.split(':')[1])).toEqual(['n2', 'n1', 'n3']);
    expect(all.planned[2].atMs).toBe(new Date(2026, 11, 17, 7, 30, 0, 0).getTime());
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

  it('planDueNotificationsInfo: total/truncated и срез по limit (включая limit=0 и limit=2)', () => {
    const notes = [1, 2, 3, 4].map((i) => ({ id: `n${i}`, title: `Заметка ${i}`, dueAt: `2026-12-${15 + i}` }));
    const base = { now, notesEnabled: true, tasksEnabled: false, notes };

    const all = planDueNotificationsInfo({ ...base, limit: 10 });
    expect(all.total).toBe(4);
    expect(all.planned).toHaveLength(4);
    expect(all.truncated).toBe(0);
    expect(all.planned).toEqual(planDueNotifications({ ...base, limit: 10 }));

    const two = planDueNotificationsInfo({ ...base, limit: 2 });
    expect(two.total).toBe(4);
    expect(two.planned).toHaveLength(2);
    expect(two.truncated).toBe(2);
    // В лимит попадают ближайшие (сортировка по времени), а не первые по списку.
    expect(two.planned.map((x) => x.key.split(':')[1])).toEqual(['n1', 'n2']);
    expect(two.planned).toEqual(planDueNotifications({ ...base, limit: 2 }));

    const zero = planDueNotificationsInfo({ ...base, limit: 0 });
    expect(zero.planned).toEqual([]);
    expect(zero.total).toBe(4);
    expect(zero.truncated).toBe(4);
    expect(planDueNotifications({ ...base, limit: 0 })).toEqual([]);
  });

  it('planDueNotificationsInfo: дробный/NaN/∞ limit нормализуются (дефолт 60, потолок 200)', () => {
    const notes = Array.from({ length: 205 }, (_, i) => ({
      id: `n${i}`,
      title: `Заметка ${i}`,
      dueAt: '2026-12-16',
    }));
    const base = { now, notesEnabled: true, tasksEnabled: false, notes };

    const def = planDueNotificationsInfo(base);
    expect(def.total).toBe(205);
    expect(def.planned).toHaveLength(60); // дефолт 60, не пустой срез
    expect(def.truncated).toBe(145);

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const info = planDueNotificationsInfo({ ...base, limit: bad });
      expect(info.total).toBe(205);
      expect(info.planned).toHaveLength(60);
      expect(info.truncated).toBe(145);
    }

    const frac = planDueNotificationsInfo({ ...base, limit: 2.9 });
    expect(frac.planned).toHaveLength(2);
    expect(frac.truncated).toBe(203);
    expect(frac.planned).toEqual(planDueNotifications({ ...base, limit: 2.9 }));

    const capped = planDueNotificationsInfo({ ...base, limit: 500 });
    expect(capped.total).toBe(205);
    expect(capped.planned).toHaveLength(200);
    expect(capped.truncated).toBe(5);
    expect(capped.planned).toEqual(planDueNotifications({ ...base, limit: 500 }));

    const zero = planDueNotificationsInfo({ ...base, limit: 0 });
    expect(zero.planned).toEqual([]);
    expect(zero.total).toBe(205);
    expect(zero.truncated).toBe(205);

    const negative = planDueNotificationsInfo({ ...base, limit: -5 });
    expect(negative.planned).toEqual([]);
    expect(negative.truncated).toBe(205);
  });

  it('planDueNotificationsInfo: прошедшие/выключенные не входят в total', () => {
    const info = planDueNotificationsInfo({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [
        { id: 'past', title: 'Прошла', dueAt: '2026-12-15' },
        { id: 'ok', title: 'Будущая', dueAt: '2026-12-16' },
      ],
      limit: 1,
    });
    expect(info.total).toBe(1);
    expect(info.truncated).toBe(0);
    expect(info.planned.map((x) => x.key.split(':')[1])).toEqual(['ok']);
  });
});

describe('noteEffectiveReminderHm', () => {
  it('своё валидное remindTime → глобальное noteTime → 09:00; всё нормализуется в HH:MM', () => {
    expect(noteEffectiveReminderHm('07:30', '09:00')).toBe('07:30');
    expect(noteEffectiveReminderHm('7:05', '09:00')).toBe('07:05');
    expect(noteEffectiveReminderHm(undefined, '08:20')).toBe('08:20');
    expect(noteEffectiveReminderHm(null, '8:20')).toBe('08:20');
    expect(noteEffectiveReminderHm('99:99', '07:15')).toBe('07:15');
    expect(noteEffectiveReminderHm('abc', '25:00')).toBe('09:00');
    expect(noteEffectiveReminderHm(null, null)).toBe('09:00');
    expect(noteEffectiveReminderHm('', undefined)).toBe('09:00');
  });
});

describe('snooze разовых напоминаний', () => {
  const local = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi, 0, 0).getTime();

  it('заметка: snooze переносит будущее срабатывание на until, ключ — с финальным atMs и стабилен', () => {
    const now = local(2026, 11, 15, 10, 0);
    const raw = local(2026, 11, 16, 9, 0);
    const until = local(2026, 11, 16, 11, 30);
    const key = noteSnoozeKey('n1', '2026-12-16');
    expect(key).toBe('note:n1:2026-12-16');
    const opts = {
      now,
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Проверить', dueAt: '2026-12-16' }],
      snooze: { [key]: until },
    };
    const first = planDueNotifications(opts);
    expect(first).toHaveLength(1);
    expect(first[0].atMs).toBe(until);
    expect(first[0].key).toBe(`note:n1:${until}`);
    expect(first[0].key).not.toContain(String(raw));
    expect(planDueNotifications(opts)[0].key).toBe(first[0].key);
  });

  it('noteSnoozeKey: с валидным hm — time-keyed ключ, без hm/битый — легаси', () => {
    expect(noteSnoozeKey('n1', '2026-12-16')).toBe('note:n1:2026-12-16');
    expect(noteSnoozeKey('n1', '2026-12-16', null)).toBe('note:n1:2026-12-16');
    expect(noteSnoozeKey('n1', '2026-12-16', '')).toBe('note:n1:2026-12-16');
    expect(noteSnoozeKey('n1', '2026-12-16', '25:00')).toBe('note:n1:2026-12-16');
    expect(noteSnoozeKey('n1', '2026-12-16', 'abc')).toBe('note:n1:2026-12-16');
    expect(noteSnoozeKey('n1', '2026-12-16', '7:05')).toBe('note:n1:2026-12-16:07:05');
    expect(noteSnoozeKey('n1', '2026-12-16T23:59:00Z', '07:30')).toBe('note:n1:2026-12-16:07:30');
    expect(noteSnoozeKey('n1', '2026-12-16', '07:30')).not.toBe(noteSnoozeKey('n1', '2026-12-16'));
  });

  it('заметка со своим remindTime: snooze по time-keyed ключу переносит срабатывание, ранний — игнорируется', () => {
    const now = local(2026, 11, 15, 10, 0);
    const raw = local(2026, 11, 16, 7, 30);
    const until = local(2026, 11, 16, 11, 0);
    const note = { id: 'n1', title: 'Рано', dueAt: '2026-12-16', remindTime: '07:30' };
    const key = noteSnoozeKey('n1', '2026-12-16', '07:30');
    expect(key).toBe('note:n1:2026-12-16:07:30');
    const base = { now, notesEnabled: true, tasksEnabled: false, noteTime: '09:00', notes: [note] };
    expect(planDueNotifications(base)[0].atMs).toBe(raw);

    const snoozed = planDueNotifications({ ...base, snooze: { [key]: until } });
    expect(snoozed).toHaveLength(1);
    expect(snoozed[0].atMs).toBe(until);
    expect(snoozed[0].key).toBe(`note:n1:${until}`);

    // until раньше raw — отложка не сдвигает срабатывание раньше времени заметки.
    expect(planDueNotifications({ ...base, snooze: { [key]: local(2026, 11, 16, 7, 0) } })[0].atMs).toBe(raw);
  });

  it('легаси-ключ note:<id>:<due> читается, если time-keyed записи нет; новый ключ приоритетнее', () => {
    const now = local(2026, 11, 15, 10, 0);
    const untilLegacy = local(2026, 11, 16, 11, 0);
    const untilNew = local(2026, 11, 16, 12, 0);
    const legacyKey = noteSnoozeKey('n1', '2026-12-16');

    // Заметка без своего времени (эффективное noteTime 07:30): легаси-отложка работает.
    const plain = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '07:30',
      notes: [{ id: 'n1', title: 'Без своего', dueAt: '2026-12-16' }],
      snooze: { [legacyKey]: untilLegacy },
    });
    expect(plain).toHaveLength(1);
    expect(plain[0].atMs).toBe(untilLegacy);

    // Есть обе записи — побеждает time-keyed ключ.
    const ownKey = noteSnoozeKey('n1', '2026-12-16', '07:30');
    const both = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '09:00',
      notes: [{ id: 'n1', title: 'Со своим', dueAt: '2026-12-16', remindTime: '07:30' }],
      snooze: { [legacyKey]: untilLegacy, [ownKey]: untilNew },
    });
    expect(both).toHaveLength(1);
    expect(both[0].atMs).toBe(untilNew);
  });

  it('смена remindTime игнорирует старую time-keyed отложку', () => {
    const now = local(2026, 11, 15, 10, 0);
    const until = local(2026, 11, 16, 11, 0);
    const oldKey = noteSnoozeKey('n1', '2026-12-16', '09:00');
    const note = { id: 'n1', title: 'Перенесли', dueAt: '2026-12-16', remindTime: '08:00' };
    const base = { now, notesEnabled: true, tasksEnabled: false, noteTime: '09:00', notes: [note] };

    const withOld = planDueNotifications({ ...base, snooze: { [oldKey]: until } });
    expect(withOld).toHaveLength(1);
    expect(withOld[0].atMs).toBe(local(2026, 11, 16, 8, 0));

    // Ключ нового времени по-прежнему работает.
    const newKey = noteSnoozeKey('n1', '2026-12-16', '08:00');
    expect(planDueNotifications({ ...base, snooze: { [newKey]: until } })[0].atMs).toBe(until);
  });

  it('задача: snooze по taskSnoozeKey переносит срабатывание, ключ с финальным atMs', () => {
    const now = local(2026, 11, 15, 10, 0);
    const until = local(2026, 11, 16, 16, 45);
    const key = taskSnoozeKey('t1', '2026-12-16', '14:30');
    expect(key).toBe('task:t1:2026-12-16:14:30');
    expect(taskSnoozeKey('t1', '2026-12-16', '9:05')).toBe('task:t1:2026-12-16:09:05');
    const out = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: true,
      tasks: [{ id: 't1', title: 'Созвон', date: '2026-12-16', reminder: '14:30', done: false }],
      snooze: { [key]: until },
    });
    expect(out).toHaveLength(1);
    expect(out[0].atMs).toBe(until);
    expect(out[0].key).toBe(`task:t1:${until}`);
  });

  it('уже прошедшее сегодня raw-напоминание срабатывает в until (разово), после until — не повторяется', () => {
    const key = noteSnoozeKey('n1', '2026-12-15');
    const until = local(2026, 11, 15, 11, 0);
    const base = {
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Сегодня', dueAt: '2026-12-15' }],
    };
    // 10:00 — raw 09:00 уже прошло, snooze до 11:00 поднимает напоминание.
    const at10 = planDueNotifications({
      ...base,
      now: local(2026, 11, 15, 10, 0),
      snooze: { [key]: until },
    });
    expect(at10).toHaveLength(1);
    expect(at10[0].atMs).toBe(until);
    expect(at10[0].key).toBe(`note:n1:${until}`);
    // После until (12:00) — срабатывания нет, «догонять» нечего.
    const at12 = planDueNotifications({
      ...base,
      now: local(2026, 11, 15, 12, 0),
      snooze: { [key]: until },
    });
    expect(at12).toEqual([]);
    // Без snooze прошедшее сегодня не планируется (прежнее поведение).
    expect(planDueNotifications({ ...base, now: local(2026, 11, 15, 10, 0) })).toEqual([]);
  });

  it('тихие часы применяются к snooze-кандидату, ключ — по финальному времени', () => {
    const now = local(2026, 11, 15, 10, 0);
    const until = local(2026, 11, 15, 22, 30);
    const key = noteSnoozeKey('n1', '2026-12-15');
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '09:00',
      notes: [{ id: 'n1', title: 'Поздно', dueAt: '2026-12-15' }],
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
      snooze: { [key]: until },
    });
    const expected = local(2026, 11, 16, 8, 0);
    expect(out).toHaveLength(1);
    expect(out[0].atMs).toBe(expected);
    expect(out[0].key).toBe(`note:n1:${expected}`);
  });

  it('snooze раньше raw или в прошлом игнорируется', () => {
    const now = local(2026, 11, 15, 10, 0);
    const raw = local(2026, 11, 16, 9, 0);
    const key = noteSnoozeKey('n1', '2026-12-16');
    const note = { id: 'n1', title: 'Завтра', dueAt: '2026-12-16' };
    expect(
      planDueNotifications({
        now,
        notesEnabled: true,
        tasksEnabled: false,
        notes: [note],
        snooze: { [key]: local(2026, 11, 16, 8, 0) },
      })[0].atMs,
    ).toBe(raw);
    expect(
      planDueNotifications({
        now,
        notesEnabled: true,
        tasksEnabled: false,
        notes: [note],
        snooze: { [key]: local(2026, 11, 15, 9, 0) },
      })[0].atMs,
    ).toBe(raw);
  });

  it('чтение/запись: битый JSON, нечисловые и истёкшие значения отбрасываются и чистятся', () => {
    const now = local(2026, 11, 15, 10, 0);
    localStorage.setItem(
      NOTIFY_SNOOZE_KEY,
      JSON.stringify({
        expired: now - 1,
        zero: 0,
        negative: -5,
        str: '123',
        nullish: null,
        fresh: now + 60_000,
      }),
    );
    expect(readNotifySnooze(localStorage, now)).toEqual({ fresh: now + 60_000 });

    localStorage.setItem(NOTIFY_SNOOZE_KEY, '{битый');
    expect(readNotifySnooze(localStorage, now)).toEqual({});
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify([1, 2]));
    expect(readNotifySnooze(localStorage, now)).toEqual({});

    expect(writeNotifySnooze({ old: now - 1, bad: Number.NaN, good: now + 5000 }, localStorage, now)).toBe(true);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ good: now + 5000 });
    expect(readNotifySnooze(localStorage, now)).toEqual({ good: now + 5000 });
  });

  it('setNotifySnooze/clearNotifySnooze: добавляют, снимают и чистят истёкшее', () => {
    const now = local(2026, 11, 15, 10, 0);
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ expired: now - 10, keep: now + 10_000 }));
    expect(setNotifySnooze('note:n1:2026-12-16', now + 60_000, localStorage, now)).toBe(true);
    expect(readNotifySnooze(localStorage, now)).toEqual({
      keep: now + 10_000,
      'note:n1:2026-12-16': now + 60_000,
    });
    expect(clearNotifySnooze('note:n1:2026-12-16', localStorage, now)).toBe(true);
    expect(readNotifySnooze(localStorage, now)).toEqual({ keep: now + 10_000 });
  });

  it('setNotifySnooze: пустой/нестроковый ключ или нечисловой/<=0 until → false без записи', () => {
    const now = local(2026, 11, 15, 10, 0);
    const key = 'note:n1:2026-12-16';
    expect(setNotifySnooze(key, now + 60_000, localStorage, now)).toBe(true);
    const before = localStorage.getItem(NOTIFY_SNOOZE_KEY);
    const spy = vi.spyOn(localStorage, 'setItem');
    try {
      expect(setNotifySnooze('', now + 60_000, localStorage, now)).toBe(false);
      expect(setNotifySnooze(null as unknown as string, now + 60_000, localStorage, now)).toBe(false);
      expect(setNotifySnooze(123 as unknown as string, now + 60_000, localStorage, now)).toBe(false);
      expect(setNotifySnooze(key, Number.NaN, localStorage, now)).toBe(false);
      expect(setNotifySnooze(key, Number.POSITIVE_INFINITY, localStorage, now)).toBe(false);
      expect(setNotifySnooze(key, 0, localStorage, now)).toBe(false);
      expect(setNotifySnooze(key, -1, localStorage, now)).toBe(false);
      expect(spy).not.toHaveBeenCalled();
      expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBe(before);
    } finally {
      spy.mockRestore();
    }
  });

  it('set/clear: сбой getItem → false и карта в хранилище не затирается пустым {}', () => {
    const now = local(2026, 11, 15, 10, 0);
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ keep: now + 60_000 }));
    const originalGet = localStorage.getItem.bind(localStorage);
    const before = originalGet(NOTIFY_SNOOZE_KEY);
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === NOTIFY_SNOOZE_KEY) throw new Error('SecurityError');
      return null;
    });
    try {
      expect(setNotifySnooze('note:n1:2026-12-16', now + 120_000, localStorage, now)).toBe(false);
      expect(clearNotifySnooze('note:n1:2026-12-16', localStorage, now)).toBe(false);
      expect(originalGet(NOTIFY_SNOOZE_KEY)).toBe(before);
    } finally {
      getSpy.mockRestore();
    }

    const throwingGet = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: vi.fn(),
    } as unknown as Storage;
    expect(setNotifySnooze('note:n1:2026-12-16', now + 60_000, throwingGet, now)).toBe(false);
    expect(clearNotifySnooze('note:n1:2026-12-16', throwingGet, now)).toBe(false);
    expect((throwingGet as unknown as { setItem: ReturnType<typeof vi.fn> }).setItem).not.toHaveBeenCalled();
  });

  it('readNotifySnoozeRaw не отбрасывает истёкшее; readNotifySnooze — чистое чтение, чистка — явной записью', () => {
    const now = local(2026, 11, 15, 10, 0);
    const initial = { expired: now - 1, fresh: now + 60_000 };
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify(initial));
    expect(readNotifySnoozeRaw(localStorage)).toEqual(initial);
    const setSpy = vi.spyOn(localStorage, 'setItem');
    try {
      expect(readNotifySnooze(localStorage, now)).toEqual({ fresh: now + 60_000 });
      // Чтение истёкшее фильтрует в результате, но в хранилище не пишет (рендер без побочных эффектов).
      expect(setSpy).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual(initial);
      // Явная запись (setNotifySnooze) заодно чистит истёкшие записи.
      expect(setNotifySnooze('note:n1:2026-12-16', now + 120_000, localStorage, now)).toBe(true);
      expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({
        fresh: now + 60_000,
        'note:n1:2026-12-16': now + 120_000,
      });
    } finally {
      setSpy.mockRestore();
    }

    const raw = JSON.stringify(initial);
    const quotaSetItem = vi.fn(() => {
      throw new Error('QuotaExceededError');
    });
    const quota = { getItem: () => raw, setItem: quotaSetItem } as unknown as Storage;
    expect(readNotifySnooze(quota, now)).toEqual({ fresh: now + 60_000 });
    expect(quotaSetItem).not.toHaveBeenCalled();
  });

  it('quiet-deferred snooze виден в readNotifySnooze до конца тихих часов; прошедший вне них — скрыт', () => {
    const now = local(2026, 11, 16, 2, 1);
    const deferredKey = noteSnoozeKey('n1', '2026-12-15');
    const futureKey = noteSnoozeKey('n2', '2026-12-16');
    const pastKey = noteSnoozeKey('old', '2026-12-14');
    const deferredUntil = local(2026, 11, 16, 2, 0); // уже прошло, но тихие 22:00–08:00 переносят на 08:00
    const futureUntil = local(2026, 11, 16, 2, 2);
    const pastUntil = local(2026, 11, 15, 12, 0); // вчера днём, вне тихих часов
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: true,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    localStorage.setItem(
      NOTIFY_SNOOZE_KEY,
      JSON.stringify({ [deferredKey]: deferredUntil, [futureKey]: futureUntil, [pastKey]: pastUntil }),
    );
    const setSpy = vi.spyOn(localStorage, 'setItem');
    try {
      expect(readNotifySnooze(localStorage, now)).toEqual({
        [deferredKey]: deferredUntil,
        [futureKey]: futureUntil,
      });
      expect(setSpy).not.toHaveBeenCalled();
      // После окончания тихих часов (08:00) перенесённое срабатывание уже прошло.
      expect(readNotifySnooze(localStorage, local(2026, 11, 16, 10, 0))).toEqual({});
      expect(setSpy).not.toHaveBeenCalled();
    } finally {
      setSpy.mockRestore();
    }
  });

  it('quiet-deferred snooze A переживает set/clear B и чистку чужого ключа; sync планирует A на 08:00', async () => {
    vi.useFakeTimers();
    const now = local(2026, 11, 16, 7, 35);
    vi.setSystemTime(now);
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '07:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    setMaster(true);
    h.native = true;
    writeNotes([{ id: 'a', title: 'A', dueAt: '2026-11-16' }]);
    const keyA = noteSnoozeKey('a', '2026-11-16');
    const untilA = local(2026, 11, 16, 7, 30);
    const keyB = noteSnoozeKey('b', '2026-11-16');
    const untilB = local(2026, 11, 16, 9, 0);
    const keyStale = noteSnoozeKey('stale', '2026-11-16');
    const untilStale = local(2026, 11, 16, 9, 30);
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ [keyA]: untilA, [keyStale]: untilStale }));

    expect(setNotifySnooze(keyB, untilB, localStorage)).toBe(true);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({
      [keyA]: untilA,
      [keyB]: untilB,
      [keyStale]: untilStale,
    });

    expect(clearNotifySnooze(keyB, localStorage)).toBe(true);
    const afterClearB = JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}');
    expect(afterClearB).toEqual({ [keyA]: untilA, [keyStale]: untilStale });

    // Чистка чужого (устаревшего) ключа не должна задеть quiet-deferred A.
    expect(clearNotifySnooze(keyStale, localStorage)).toBe(true);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [keyA]: untilA });

    const res = await syncDueNotifications();
    const at0800 = local(2026, 11, 16, 8, 0);
    expect(res.scheduled).toBe(1);
    expect(h.scheduleAt).toHaveBeenCalledWith(NOTIFY_DUE_ID_BASE, 'Заметка: A', expect.any(String), at0800);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [keyA]: untilA });
  });

  it('coachSnoozeKey стабилен и совпадает с форматом coach:<key из planCoachReminders>', () => {
    expect(coachSnoozeKey('2026-12-16:18:00:созвон')).toBe('coach:2026-12-16:18:00:созвон');
    expect(coachSnoozeKey('2026-12-16:18:00:созвон')).toBe(coachSnoozeKey('2026-12-16:18:00:созвон'));
  });

  it('writeNotifySnooze честно возвращает false при квоте/без хранилища', () => {
    const now = local(2026, 11, 15, 10, 0);
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;
    expect(writeNotifySnooze({ 'note:n1:2026-12-16': now + 1000 }, failing, now)).toBe(false);
    expect(setNotifySnooze('note:n1:2026-12-16', now + 1000, failing, now)).toBe(false);
    expect(writeNotifySnooze({ 'note:n1:2026-12-16': now + 1000 }, null, now)).toBe(false);
    expect(readNotifySnooze(null)).toEqual({});
  });
});

describe('тихие часы', () => {
  const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
  const local = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi, 0, 0).getTime();

  it('ночной диапазон: 22:30 → 08:00 следующего дня, 07:00 → 08:00 того же дня, 08:00 без переноса', () => {
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 22, 30), quiet, local(2026, 11, 15, 20, 0))).toBe(
      local(2026, 11, 16, 8, 0),
    );
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 16, 7, 0), quiet, local(2026, 11, 16, 6, 0))).toBe(
      local(2026, 11, 16, 8, 0),
    );
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 16, 8, 0), quiet, local(2026, 11, 16, 7, 59))).toBe(
      local(2026, 11, 16, 8, 0),
    );
  });

  it('границы ночного диапазона: ровно 22:00 переносится, 21:59 и 08:00 — нет', () => {
    const now = local(2026, 11, 15, 12, 0);
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 22, 0), quiet, now)).toBe(local(2026, 11, 16, 8, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 21, 59), quiet, now)).toBe(local(2026, 11, 15, 21, 59));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 16, 8, 0), quiet, now)).toBe(local(2026, 11, 16, 8, 0));
  });

  it('дневной диапазон start<end: 14:00 → 15:00 того же дня, 15:00 и 12:59 не меняются', () => {
    const day = { quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' };
    const now = local(2026, 11, 15, 12, 0);
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 14, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 13, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 15, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 12, 59), day, now)).toBe(local(2026, 11, 15, 12, 59));
  });

  it('выключенные/невалидные/совпадающие границы — без переноса; прошлое не планируется', () => {
    const now = local(2026, 11, 15, 12, 0);
    const at = local(2026, 11, 15, 23, 0);
    expect(shiftTimeOutOfQuietHours(at, { ...quiet, quietEnabled: false }, now)).toBe(at);
    expect(shiftTimeOutOfQuietHours(at, { quietEnabled: true, quietStart: '99:99', quietEnd: '08:00' }, now)).toBe(at);
    expect(shiftTimeOutOfQuietHours(at, { quietEnabled: true, quietStart: '22:00', quietEnd: '22:00' }, now)).toBe(at);
    // Прошлый момент, попавший в тихие часы: результат не в прошлом.
    const past = local(2026, 11, 14, 23, 0);
    const shifted = shiftTimeOutOfQuietHours(past, quiet, now);
    expect(shifted).toBeGreaterThan(now);
    expect(shifted).toBe(local(2026, 11, 16, 8, 0));
  });

  it('planDueNotifications: заметка 07:00 → 08:00, задача 22:30 → 08:00 следующего дня, 08:00 без сдвига', () => {
    const now = local(2026, 11, 15, 12, 0);
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: true,
      noteTime: '07:00',
      notes: [{ id: 'n1', title: 'Заметка', dueAt: '2026-12-16' }],
      tasks: [
        { id: 'early', title: 'Рано', date: '2026-12-16', reminder: '07:00', done: false },
        { id: 'late', title: 'Поздно', date: '2026-12-16', reminder: '22:30', done: false },
        { id: 'ok', title: 'Днём', date: '2026-12-16', reminder: '08:00', done: false },
      ],
      ...quiet,
    });
    const note = out.find((x) => x.key.startsWith('note:n1:'))!;
    expect(note.atMs).toBe(local(2026, 11, 16, 8, 0));
    expect(note.key).toBe(`note:n1:${local(2026, 11, 16, 8, 0)}`);
    expect(out.find((x) => x.key.startsWith('task:early:'))!.atMs).toBe(local(2026, 11, 16, 8, 0));
    expect(out.find((x) => x.key.startsWith('task:late:'))!.atMs).toBe(local(2026, 11, 17, 8, 0));
    expect(out.find((x) => x.key.startsWith('task:ok:'))!.atMs).toBe(local(2026, 11, 16, 8, 0));
  });

  it('planDueNotifications: своё remindTime заметки в тихих часах сдвигается на 08:00 (и snooze-кандидат тоже)', () => {
    const now = local(2026, 11, 15, 12, 0);
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '09:00',
      notes: [
        { id: 'early', title: 'Рано', dueAt: '2026-12-16', remindTime: '07:00' },
        { id: 'late', title: 'Поздно', dueAt: '2026-12-16', remindTime: '22:30' },
        { id: 'edge', title: 'Граница', dueAt: '2026-12-16', remindTime: '08:00' },
      ],
      ...quiet,
    });
    expect(out.find((x) => x.key.startsWith('note:early:'))!.atMs).toBe(local(2026, 11, 16, 8, 0));
    expect(out.find((x) => x.key.startsWith('note:late:'))!.atMs).toBe(local(2026, 11, 17, 8, 0));
    expect(out.find((x) => x.key.startsWith('note:edge:'))!.atMs).toBe(local(2026, 11, 16, 8, 0));

    const snoozed = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: false,
      noteTime: '09:00',
      notes: [{ id: 's', title: 'Сон', dueAt: '2026-12-16', remindTime: '07:00' }],
      snooze: { [noteSnoozeKey('s', '2026-12-16', '07:00')]: local(2026, 11, 16, 22, 30) },
      ...quiet,
    });
    expect(snoozed).toHaveLength(1);
    expect(snoozed[0].atMs).toBe(local(2026, 11, 17, 8, 0));
    expect(snoozed[0].key).toBe(`note:s:${local(2026, 11, 17, 8, 0)}`);
  });

  it('planDueNotifications: прошедшие заметки/задачи не «догоняются» переносом', () => {
    const now = local(2026, 11, 16, 10, 0);
    const out = planDueNotifications({
      now,
      notesEnabled: true,
      tasksEnabled: true,
      noteTime: '07:00',
      notes: [{ id: 'past', title: 'Прошла', dueAt: '2026-12-16' }],
      tasks: [{ id: 'pastTask', title: 'Прошла', date: '2026-12-16', reminder: '07:00', done: false }],
      ...quiet,
    });
    expect(out).toEqual([]);
  });

  it('planDueNotifications: в 07:05 raw 07:00 остаётся на 08:00; вчерашний raw в 06:00 не воскрешается', () => {
    const base = {
      notesEnabled: true,
      tasksEnabled: true,
      noteTime: '07:00',
      notes: [{ id: 'today', title: 'Сегодня', dueAt: '2026-12-16' }],
      tasks: [{ id: 'todayTask', title: 'Задача', date: '2026-12-16', reminder: '07:00', done: false }],
      ...quiet,
    };
    const at0705 = planDueNotifications({ ...base, now: local(2026, 11, 16, 7, 5) });
    expect(at0705).toHaveLength(2);
    expect(at0705.every((x) => x.atMs === local(2026, 11, 16, 8, 0))).toBe(true);

    const yesterday = planDueNotifications({
      ...base,
      now: local(2026, 11, 16, 6, 0),
      notes: [{ id: 'y', title: 'Вчера', dueAt: '2026-12-15' }],
      tasks: [{ id: 'yt', title: 'Вчера', date: '2026-12-15', reminder: '07:00', done: false }],
    });
    expect(yesterday).toEqual([]);
  });

  it('planDueNotifications: snooze 02:00 в тихих часах в 02:01 → 08:00; истёкший snooze вне тихих часов игнорируется', () => {
    const note = { id: 'n1', title: 'Сон', dueAt: '2026-12-15' };
    const key = noteSnoozeKey('n1', '2026-12-15');
    const at0201 = planDueNotifications({
      now: local(2026, 11, 16, 2, 1),
      notesEnabled: true,
      tasksEnabled: false,
      notes: [note],
      snooze: { [key]: local(2026, 11, 16, 2, 0) },
      ...quiet,
    });
    expect(at0201).toHaveLength(1);
    expect(at0201[0].atMs).toBe(local(2026, 11, 16, 8, 0));
    expect(at0201[0].key).toBe(`note:n1:${local(2026, 11, 16, 8, 0)}`);

    const expired = planDueNotifications({
      now: local(2026, 11, 16, 12, 0),
      notesEnabled: true,
      tasksEnabled: false,
      notes: [note],
      snooze: { [key]: local(2026, 11, 16, 11, 0) },
      ...quiet,
    });
    expect(expired).toEqual([]);

    const future = planDueNotifications({
      now: local(2026, 11, 16, 12, 0),
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n2', title: 'Завтра', dueAt: '2026-12-17' }],
      snooze: { [noteSnoozeKey('n2', '2026-12-17')]: local(2026, 11, 16, 11, 0) },
      ...quiet,
    });
    expect(future).toHaveLength(1);
    expect(future[0].atMs).toBe(local(2026, 11, 17, 9, 0));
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

  it('desktop (Windows): supported, разрешение granted; D-29 — background=true (Планировщик)', async () => {
    h.desktop = true;
    h.native = false;
    await expect(getNotifyCapability()).resolves.toEqual({
      platform: 'native',
      permission: 'granted',
      supported: true,
      background: true,
    });
    await expect(requestNotifyPermission()).resolves.toBe('granted');
    expect(h.notif.checkPermissions).not.toHaveBeenCalled();
    expect(h.notif.requestPermissions).not.toHaveBeenCalled();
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

  it('сбой отмены tracked ids при выключенном мастере не теряет их: следующий синк отменяет снова', async () => {
    setMaster(false);
    h.native = true;
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE]));
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    const first = await syncDueNotifications();
    expect(first.scheduled).toBe(0);
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe(JSON.stringify([NOTIFY_DUE_ID_BASE]));

    h.cancelReminders.mockClear();
    await syncDueNotifications();
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE]);
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('сбой отмены при пересборке сохраняет старые tracked ids до следующего синка', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    // Будущая дата относительно реального «сейчас»: тест не должен зависеть от часа суток.
    writeNotes([{ id: 'n1', title: 'Заметка', dueAt: futureDate(2) }]);
    const oldId = NOTIFY_DUE_ID_BASE + 1;
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([oldId]));
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    const first = await syncDueNotifications();
    expect(first.scheduled).toBe(1);
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([oldId, NOTIFY_DUE_ID_BASE]);

    h.cancelReminders.mockClear();
    h.scheduleAt.mockClear();
    await syncDueNotifications();
    expect(h.cancelReminders).toHaveBeenCalledWith([oldId, NOTIFY_DUE_ID_BASE]);
    expect(h.scheduleAt.mock.calls.map((c) => c[0])).toEqual([NOTIFY_DUE_ID_BASE]);
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([NOTIFY_DUE_ID_BASE]);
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

  it('оба канала включены: заметки в 690000+, задачи ведёт канал тренера (730000+) без дублей', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    writeCoachRemindersEnabled(true);
    writeNotesAndTasks();
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 2,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 1, planned: 1, hasTimed: true },
    });
    // Старые id (в т.ч. задачи из 690000+) сняты перед пересборкой.
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    // Диапазон тренера снимается целиком перед пересборкой.
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).toHaveBeenCalledTimes(2);
    const calls = h.scheduleAt.mock.calls;
    expect(calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
    expect(calls[0][1]).toBe('Заметка: Заметка');
    expect(calls[1][0]).toBe(730_000);
    expect(calls[1][1]).toBe('Тренер: задача');
    expect(calls[1][2]).toBe('Задача');
    const due = futureDate(2);
    expect(calls[1][3]).toBe(new Date(`${due}T11:00:00`).getTime());
    // Задача не продублирована в 690000+.
    expect(calls.some((c) => c[0] === NOTIFY_DUE_ID_BASE + 1)).toBe(false);
    expect(JSON.parse(localStorage.getItem(NOTIFY_DUE_IDS_KEY) || '[]')).toEqual([NOTIFY_DUE_ID_BASE]);
  });

  it('web: флаг тренера включён, но задачи остаются в core-канале и ставятся web-таймерами', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = false;
    stubNotification('granted');
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'w1', title: 'Созвон', date: '2026-12-15', time: '18:00' }]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 1,
      platform: 'web',
      permission: 'granted',
      coach: { scheduled: 0, planned: 1, hasTimed: true },
    });
    expect(h.scheduleAt).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
  });

  it('оба канала включены, но заметки выключены: задачи ставит канал тренера 730000+, старые 690000-задачи снимаются', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
    writeCoachRemindersEnabled(true);
    writeNotesAndTasks();
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]));

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 1,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 1, planned: 1, hasTimed: true },
    });
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(730_000);
    expect(h.scheduleAt.mock.calls[0][1]).toBe('Тренер: задача');
    expect(h.scheduleAt.mock.calls[0][2]).toBe('Задача');
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('канал тренера включён (задачи/заметки core выключены): ставит 730000+ и снимает старый диапазон первым', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    const next = futureDate(3);
    writePlannerTasks([
      { id: 'c1', title: 'Созвон', date: due, time: '18:00' },
      { id: 'c2', title: 'Присед', date: next, time: '07:30' },
      { id: 'c3', title: 'Закрыта', date: due, time: '19:00', done: true },
      { id: 'c4', title: 'Без времени', date: due },
    ]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 2,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 2, planned: 2, hasTimed: true },
    });
    const range = coachReminderRange();
    expect(h.cancelReminders).toHaveBeenCalledWith(range);
    const rangeCallIdx = h.cancelReminders.mock.calls.findIndex(
      (c) => Array.isArray(c[0]) && c[0].length === 50 && c[0][0] === 730_000,
    );
    expect(rangeCallIdx).toBeGreaterThanOrEqual(0);
    expect(h.cancelReminders.mock.invocationCallOrder[rangeCallIdx]).toBeLessThan(
      h.scheduleAt.mock.invocationCallOrder[0],
    );
    expect(h.scheduleAt.mock.calls.map((c) => c[0])).toEqual([730_000, 730_001]);
    expect(h.scheduleAt.mock.calls[0][1]).toBe('Тренер: задача');
    expect(h.scheduleAt.mock.calls[0][2]).toBe('Созвон');
    expect(h.scheduleAt.mock.calls[0][3]).toBe(new Date(`${due}T18:00:00`).getTime());
    expect(h.scheduleAt.mock.calls[1][2]).toBe('Присед');
    expect(h.scheduleAt.mock.calls[1][3]).toBe(new Date(`${next}T07:30:00`).getTime());
    // Задачи тренера не попадают в tracked-ids core (690000+).
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
  });

  it('тихие часы: задача тренера 07:00 → 08:00, 22:00 → 08:00 следующего дня, 08:00/21:59 без сдвига', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([
      { id: 'q1', title: 'Рано', date: '2026-12-16', time: '07:00' },
      { id: 'q2', title: 'Граница утро', date: '2026-12-16', time: '08:00' },
      { id: 'q3', title: 'Перед тишиной', date: '2026-12-16', time: '21:59' },
      { id: 'q4', title: 'Поздно', date: '2026-12-16', time: '22:00' },
    ]);

    const res = await syncDueNotifications();

    expect(res.coach).toEqual({ scheduled: 4, planned: 4, hasTimed: true });
    const calls = h.scheduleAt.mock.calls;
    expect(calls.map((c) => c[0])).toEqual([730_000, 730_001, 730_002, 730_003]);
    expect(calls[0][3]).toBe(new Date(2026, 11, 16, 8, 0, 0).getTime());
    expect(calls[1][3]).toBe(new Date(2026, 11, 16, 8, 0, 0).getTime());
    expect(calls[2][3]).toBe(new Date(2026, 11, 16, 21, 59, 0).getTime());
    expect(calls[3][3]).toBe(new Date(2026, 11, 17, 8, 0, 0).getTime());
  });

  it('правка/удаление задач планера при включённом канале тренера пересобирает 730000+ без старых id', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    const d1 = futureDate(2);
    const d2 = futureDate(3);
    writePlannerTasks([
      { id: 'p1', title: 'Созвон', date: d1, time: '18:00' },
      { id: 'p2', title: 'Присед', date: d2, time: '07:30' },
    ]);

    const first = await syncDueNotifications();
    expect(first.coach).toEqual({ scheduled: 2, planned: 2, hasTimed: true });
    expect(h.scheduleAt.mock.calls.map((c) => c[0])).toEqual([730_000, 730_001]);

    // Планер сохранил правку: одну задачу удалили, второй изменили время.
    h.cancelReminders.mockClear();
    h.scheduleAt.mockClear();
    writePlannerTasks([{ id: 'p1', title: 'Созвон', date: d1, time: '20:15' }]);

    const second = await syncDueNotifications();

    expect(second.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(730_000);
    expect(h.scheduleAt.mock.calls[0][2]).toBe('Созвон');
    expect(h.scheduleAt.mock.calls[0][3]).toBe(new Date(`${d1}T20:15:00`).getTime());
    // Старый id 730001 не переназначается и снят вместе со всем диапазоном.
    expect(h.scheduleAt.mock.calls.some((c) => c[0] === 730_001)).toBe(false);
  });

  it('мастер выключен при включённом канале тренера → 0 и снимает диапазон 730000+', async () => {
    setMaster(false);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 0, planned: 0, hasTimed: false },
    });
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('настройка тренера выключена → диапазон 730000+ снимается, напоминания не ставятся', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(false);

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'granted' });
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('настройка тренера выключена, но заметки включены: заметки ставятся, диапазон 730000+ снимается', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeCoachRemindersEnabled(false);
    writeNotesAndTasks();

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 1, platform: 'native', permission: 'granted' });
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
  });

  it('web: напоминания тренера — честный no-op (0 запланировано, planned/hasTimed видны)', async () => {
    setMaster(true);
    h.native = false;
    stubNotification('granted');
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'w1', title: 'Созвон', date: futureDate(2), time: '18:00' }]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'web',
      permission: 'granted',
      coach: { scheduled: 0, planned: 1, hasTimed: true },
    });
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('задача тренера сегодня с прошедшим временем пропускается; hasTimed честно говорит, что время было', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 19, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'past', title: 'Созвон', date: '2026-12-15', time: '18:00' }]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'native',
      permission: 'granted',
      // Задача была в плане, но к моменту синка уже прошла — честно видно,
      // что 1 подходящее по времени напоминание не попало в план.
      coach: { scheduled: 0, planned: 0, hasTimed: true, truncated: 1 },
    });
    expect(h.cancelReminders).toHaveBeenCalledWith(coachReminderRange());
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('частичная постановка канала тренера: scheduled 1 из 2, повторный синк переставляет всё', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    writePlannerTasks([
      { id: 's1', title: 'Первая', date: due, time: '10:00' },
      { id: 's2', title: 'Вторая', date: due, time: '11:00' },
    ]);
    h.scheduleAt.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const first = await syncDueNotifications();
    expect(first).toEqual({
      scheduled: 1,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 1, planned: 2, hasTimed: true },
    });

    h.scheduleAt.mockResolvedValue(true);
    const second = await syncDueNotifications();
    expect(second.coach).toEqual({ scheduled: 2, planned: 2, hasTimed: true });
    expect(h.scheduleAt.mock.calls.map((c) => c[0])).toEqual([730_000, 730_001, 730_000, 730_001]);
  });

  it('queueDueNotificationSync схлопывает вызовы и возвращает результат синка', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'q', title: 'Созвон', date: futureDate(2), time: '18:00' }]);

    const p1 = queueDueNotificationSync(10);
    const p2 = queueDueNotificationSync(10);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1?.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(r2).toEqual(r1);
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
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

  it('sync передаёт своё remindTime заметки в расписание (перекрывает глобальное noteTime)', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '09:00' });
    const due = futureDate(2);
    writeNotes([
      { id: 'own', title: 'Своё время', dueAt: due, remindTime: '07:30' },
      { id: 'plain', title: 'Общее время', dueAt: due },
    ]);

    const res = await syncDueNotifications();

    expect(res.scheduled).toBe(2);
    expect(h.scheduleAt).toHaveBeenCalledWith(
      NOTIFY_DUE_ID_BASE,
      'Заметка: Своё время',
      expect.any(String),
      new Date(`${due}T07:30:00`).getTime(),
    );
    expect(h.scheduleAt).toHaveBeenCalledWith(
      NOTIFY_DUE_ID_BASE + 1,
      'Заметка: Общее время',
      expect.any(String),
      new Date(`${due}T09:00:00`).getTime(),
    );
  });

  it('sync передаёт тихие часы из префов: заметка 07:00 переносится на 08:00', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '07:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeNotesAndTasks();

    const res = await syncDueNotifications();

    expect(res.scheduled).toBe(1);
    const due = futureDate(2);
    expect(h.scheduleAt).toHaveBeenCalledWith(
      NOTIFY_DUE_ID_BASE,
      'Заметка: Заметка',
      expect.any(String),
      new Date(`${due}T08:00:00`).getTime(),
    );
  });

  it('sync читает snooze из localStorage и переносит напоминание заметки (native)', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeNotesAndTasks();
    const due = futureDate(2);
    const until = new Date(`${due}T12:30:00`).getTime();
    expect(setNotifySnooze(noteSnoozeKey('n1', due), until, localStorage)).toBe(true);

    const res = await syncDueNotifications();

    expect(res.scheduled).toBe(1);
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
    expect(h.scheduleAt.mock.calls[0][0]).toBe(NOTIFY_DUE_ID_BASE);
    expect(h.scheduleAt.mock.calls[0][3]).toBe(until);
  });

  it('sync чистит истёкшие snooze вне тихих часов, сохраняя активные', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeNotes([{ id: 'n1', title: 'Заметка', dueAt: '2026-12-17' }]);
    const expired = new Date(2026, 11, 15, 9, 0, 0).getTime();
    const until = new Date(2026, 11, 17, 12, 0, 0).getTime();
    const key = noteSnoozeKey('n1', '2026-12-17');
    localStorage.setItem(NOTIFY_SNOOZE_KEY, JSON.stringify({ 'note:old:2026-12-15': expired, [key]: until }));

    const res = await syncDueNotifications();

    expect(res.scheduled).toBe(1);
    expect(h.scheduleAt).toHaveBeenCalledWith(NOTIFY_DUE_ID_BASE, 'Заметка: Заметка', expect.any(String), until);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [key]: until });
  });

  it('sync канала тренера: snooze coach:<key> переносит задачу 730000+', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'c1', title: 'Созвон', date: '2026-12-16', time: '18:00' }]);
    const until = new Date(2026, 11, 16, 20, 0, 0, 0).getTime();
    expect(setNotifySnooze('coach:2026-12-16:18:00:созвон', until, localStorage)).toBe(true);

    const res = await syncDueNotifications();

    expect(res.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(h.scheduleAt).toHaveBeenCalledWith(730_000, 'Тренер: задача', 'Созвон', until);
  });

  it('sync канала тренера: snooze поднимает сегодняшнюю прошедшую задачу на until', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'c1', title: 'Созвон', date: '2026-12-15', time: '09:00' }]);
    const until = new Date(2026, 11, 15, 11, 0, 0, 0).getTime();
    expect(setNotifySnooze('coach:2026-12-15:09:00:созвон', until, localStorage)).toBe(true);

    const res = await syncDueNotifications();

    expect(res.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(h.scheduleAt).toHaveBeenCalledWith(730_000, 'Тренер: задача', 'Созвон', until);
  });

  it('resync 07:05: заметка и задача с raw 07:00 в тихих 22:00–08:00 остаются на 08:00', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 6, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: true,
      noteTime: '07:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeNotes([{ id: 'n1', title: 'Заметка', dueAt: '2026-12-16' }]);
    writePlannerTasks([{ id: 't1', title: 'Задача', date: '2026-12-16', time: '07:00' }]);
    const at0800 = new Date(2026, 11, 16, 8, 0, 0, 0).getTime();

    const first = await syncDueNotifications();
    expect(first).toEqual({ scheduled: 2, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt.mock.calls.map((c) => c[3])).toEqual([at0800, at0800]);

    // Пересборка в 07:05, когда raw 07:00 уже прошёл, а quietEnd 08:00 впереди.
    vi.setSystemTime(new Date(2026, 11, 16, 7, 5, 0));
    h.scheduleAt.mockClear();
    h.cancelReminders.mockClear();
    const resync = await syncDueNotifications();
    expect(resync).toEqual({ scheduled: 2, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt).toHaveBeenCalledTimes(2);
    expect(h.scheduleAt.mock.calls.map((c) => [c[0], c[3]])).toEqual([
      [NOTIFY_DUE_ID_BASE, at0800],
      [NOTIFY_DUE_ID_BASE + 1, at0800],
    ]);
  });

  it('resync 07:05 канала тренера: задача 07:00 в тихих часах остаётся на 08:00', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 6, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeCoachRemindersEnabled(true);
    writePlannerTasks([{ id: 'c1', title: 'Созвон', date: '2026-12-16', time: '07:00' }]);
    const at0800 = new Date(2026, 11, 16, 8, 0, 0, 0).getTime();

    const first = await syncDueNotifications();
    expect(first.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(h.scheduleAt.mock.calls[0][3]).toBe(at0800);

    vi.setSystemTime(new Date(2026, 11, 16, 7, 5, 0));
    h.scheduleAt.mockClear();
    const resync = await syncDueNotifications();
    expect(resync.coach).toEqual({ scheduled: 1, planned: 1, hasTimed: true });
    expect(h.scheduleAt).toHaveBeenCalledWith(730_000, 'Тренер: задача', 'Созвон', at0800);
  });

  it('вчерашнее сырое в тихих часах не воскрешается при синке в 06:00', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 6, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: true,
      noteTime: '07:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeNotes([{ id: 'old', title: 'Вчера', dueAt: '2026-12-15' }]);
    writePlannerTasks([{ id: 'oldTask', title: 'Вчера', date: '2026-12-15', time: '07:00' }]);

    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('snooze внутри тихих часов (until 02:00) при синке в 02:01 всё ещё планирует 08:00', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 23, 30, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: true,
      noteTime: '09:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeNotes([{ id: 'n1', title: 'Ночная', dueAt: '2026-12-15' }]);
    writePlannerTasks([{ id: 't1', title: 'Ночная задача', date: '2026-12-15', time: '09:00' }]);
    const until = new Date(2026, 11, 16, 2, 0, 0, 0).getTime();
    expect(setNotifySnooze(noteSnoozeKey('n1', '2026-12-15'), until, localStorage)).toBe(true);
    expect(setNotifySnooze(taskSnoozeKey('t1', '2026-12-15', '09:00'), until, localStorage)).toBe(true);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toMatchObject({
      [noteSnoozeKey('n1', '2026-12-15')]: until,
      [taskSnoozeKey('t1', '2026-12-15', '09:00')]: until,
    });

    vi.setSystemTime(new Date(2026, 11, 16, 2, 1, 0));
    const res = await syncDueNotifications();
    const at0800 = new Date(2026, 11, 16, 8, 0, 0, 0).getTime();
    expect(res).toEqual({ scheduled: 2, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt.mock.calls.map((c) => c[3])).toEqual([at0800, at0800]);
  });

  it('истёкшая отложка вне тихих часов при синке игнорируется', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeNotes([{ id: 'n1', title: 'Прошлая', dueAt: '2026-12-15' }]);
    const until = new Date(2026, 11, 16, 11, 0, 0, 0).getTime();
    expect(setNotifySnooze(noteSnoozeKey('n1', '2026-12-15'), until, localStorage)).toBe(true);

    vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
    const res = await syncDueNotifications();

    expect(res).toEqual({ scheduled: 0, platform: 'native', permission: 'granted' });
    expect(h.scheduleAt).not.toHaveBeenCalled();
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

  it('native: dueTruncated = кандидаты сверх лимита 60; без усечения поля нет', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    const due = futureDate(2);
    writeNotes(Array.from({ length: 62 }, (_, i) => ({ id: `n${i}`, title: `Заметка ${i}`, dueAt: due })));

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 60,
      platform: 'native',
      permission: 'granted',
      dueTruncated: 2,
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(60);
  });

  it('web: dueTruncated отражается так же честно, как на native', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    setMaster(true);
    h.native = false;
    stubNotification('granted');
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeNotes(Array.from({ length: 62 }, (_, i) => ({ id: `w${i}`, title: `Заметка ${i}`, dueAt: '2026-12-17' })));

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'web',
      permission: 'granted',
      dueTruncated: 2,
    });
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('канал тренера: truncated = срез по лимиту 20; без усечения поля coach.truncated нет', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    writePlannerTasks(
      Array.from({ length: 25 }, (_, i) => ({ id: `c${i}`, title: `Задача ${i}`, date: due, time: '10:00' })),
    );

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 20,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 20, planned: 20, hasTimed: true, truncated: 5 },
    });
    expect('dueTruncated' in res).toBe(false);

    h.cancelReminders.mockClear();
    h.scheduleAt.mockClear();
    writePlannerTasks([{ id: 'one', title: 'Одна', date: due, time: '10:00' }]);
    const small = await syncDueNotifications();
    expect(small).toEqual({
      scheduled: 1,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 1, planned: 1, hasTimed: true },
    });
    expect('truncated' in (small.coach ?? {})).toBe(false);
  });

  it('канал тренера: прошедшая сегодня задача не занимает слот будущей (20 будущих планируются)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 19, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: false });
    writeCoachRemindersEnabled(true);
    // 21 валидный кандидат: 1 прошедший сегодня + 20 будущих. Прошедший
    // отсеивается ДО среза лимита, поэтому все 20 будущих попали в план,
    // а truncated = 1 (21 − 20).
    writePlannerTasks([
      { id: 'past', title: 'Прошедшая', date: '2026-12-15', time: '18:00' },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `f${i}`,
        title: `Будущая ${i}`,
        date: '2026-12-16',
        time: '10:00',
      })),
    ]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 20,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 20, planned: 20, hasTimed: true, truncated: 1 },
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(20);
    const bodies = h.scheduleAt.mock.calls.map((c) => c[2]);
    expect(bodies).not.toContain('Прошедшая');
    expect(bodies).toContain('Будущая 19');
  });

  it('канал тренера: тихие/прошедшие отсеиваются до лимита, overflow честно в truncated', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9, 0, 0));
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    writeCoachRemindersEnabled(true);
    // 24 валидных кандидата: 3 сегодняшних уже прошли (07:00 в тихих часах с
    // уже прошедшим концом 08:00, 08:00 и 08:30 вне тихих), 1 сегодня в 10:00
    // и 20 завтра. После фильтра 21 → в план входят 20, truncated = 4.
    writePlannerTasks([
      { id: 'q07', title: 'Рано', date: '2026-12-15', time: '07:00' },
      { id: 'q08', title: 'Граница', date: '2026-12-15', time: '08:00' },
      { id: 'q0830', title: 'Прошла', date: '2026-12-15', time: '08:30' },
      { id: 'today', title: 'Сегодня позже', date: '2026-12-15', time: '10:00' },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `t${i}`,
        title: `Завтра ${i}`,
        date: '2026-12-16',
        time: '10:00',
      })),
    ]);

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 20,
      platform: 'native',
      permission: 'granted',
      coach: { scheduled: 20, planned: 20, hasTimed: true, truncated: 4 },
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(20);
    const bodies = h.scheduleAt.mock.calls.map((c) => c[2]);
    expect(bodies).toContain('Сегодня позже');
    expect(bodies).not.toContain('Рано');
    expect(bodies).not.toContain('Граница');
    expect(bodies).not.toContain('Прошла');
    expect(bodies).not.toContain('Завтра 19');
  });

  it('master off во время синка: ранний abort сохраняет dueTruncated и coach.truncated', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    writeNotes(Array.from({ length: 61 }, (_, i) => ({ id: `n${i}`, title: `Заметка ${i}`, dueAt: due })));
    writePlannerTasks(
      Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, title: `Задача ${i}`, date: due, time: '10:00' })),
    );
    h.scheduleAt.mockImplementationOnce(async () => {
      setMaster(false);
      return true;
    });

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'native',
      permission: 'granted',
      dueTruncated: 1,
      coach: { scheduled: 0, planned: 20, hasTimed: true, truncated: 1 },
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(1);
  });

  it('канал тренера выключили во время синка: abort сохраняет dueTruncated и coach.truncated', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    writeNotes(Array.from({ length: 61 }, (_, i) => ({ id: `n${i}`, title: `Заметка ${i}`, dueAt: due })));
    writePlannerTasks(
      Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, title: `Задача ${i}`, date: due, time: '10:00' })),
    );
    h.scheduleAt.mockImplementationOnce(async () => {
      writeCoachRemindersEnabled(false);
      return true;
    });

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'native',
      permission: 'granted',
      dueTruncated: 1,
      coach: { scheduled: 0, planned: 20, hasTimed: true, truncated: 1 },
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(60);
  });

  it('смена epoch на последнем напоминании: abort после цикла сохраняет dueTruncated/coach.truncated', async () => {
    setMaster(true);
    h.native = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    writeCoachRemindersEnabled(true);
    const due = futureDate(2);
    writeNotes(Array.from({ length: 61 }, (_, i) => ({ id: `n${i}`, title: `Заметка ${i}`, dueAt: due })));
    writePlannerTasks(
      Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, title: `Задача ${i}`, date: due, time: '10:00' })),
    );
    // 60 due + 20 coach = 80 вызовов; epoch меняем на последнем, чтобы
    // сработал abort после цикла (проверка epoch вне цикла).
    let calls = 0;
    h.scheduleAt.mockImplementation(async () => {
      calls += 1;
      if (calls === 80) void cancelDueNotifications();
      return true;
    });

    const res = await syncDueNotifications();

    expect(res).toEqual({
      scheduled: 0,
      platform: 'native',
      permission: 'granted',
      dueTruncated: 1,
      coach: { scheduled: 0, planned: 20, hasTimed: true, truncated: 1 },
    });
    expect(h.scheduleAt).toHaveBeenCalledTimes(80);
  });

  it('префы функций читаются/пишутся и переживают битый JSON', () => {
    localStorage.setItem(NOTIFY_PREFS_KEY, '{битый');
    expect(loadFeatureNotifyPrefs()).toEqual({
      version: 1,
      notes: false,
      tasks: false,
      noteTime: DEFAULT_NOTE_REMINDER_TIME,
      quietEnabled: false,
      quietStart: DEFAULT_QUIET_START,
      quietEnd: DEFAULT_QUIET_END,
    });
    const saved = saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: true });
    expect(saved).toEqual({
      version: 1,
      notes: true,
      tasks: true,
      noteTime: '09:00',
      quietEnabled: false,
      quietStart: DEFAULT_QUIET_START,
      quietEnd: DEFAULT_QUIET_END,
    });
    expect(loadFeatureNotifyPrefs()).toEqual(saved);
  });

  it('старые префы без noteTime получают 09:00, битое время нормализуется', () => {
    localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify({ version: 1, notes: true, tasks: false }));
    expect(loadFeatureNotifyPrefs()).toEqual({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: false,
      quietStart: DEFAULT_QUIET_START,
      quietEnd: DEFAULT_QUIET_END,
    });

    localStorage.setItem(
      NOTIFY_PREFS_KEY,
      JSON.stringify({ version: 1, notes: true, tasks: false, noteTime: '25:99' }),
    );
    expect(loadFeatureNotifyPrefs().noteTime).toBe('09:00');

    const saved = saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '7:05' });
    expect(saved.noteTime).toBe('07:05');
    expect(loadFeatureNotifyPrefs().noteTime).toBe('07:05');
  });

  it('тихие часы: старые префы → выключены с дефолтами 22:00/08:00, битые значения нормализуются', () => {
    localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify({ version: 1, notes: true, tasks: false }));
    expect(loadFeatureNotifyPrefs()).toMatchObject({
      quietEnabled: false,
      quietStart: DEFAULT_QUIET_START,
      quietEnd: DEFAULT_QUIET_END,
    });

    localStorage.setItem(
      NOTIFY_PREFS_KEY,
      JSON.stringify({
        version: 1,
        notes: true,
        tasks: false,
        quietEnabled: true,
        quietStart: '25:99',
        quietEnd: 'nope',
      }),
    );
    const broken = loadFeatureNotifyPrefs();
    expect(broken.quietEnabled).toBe(true);
    expect(broken.quietStart).toBe(DEFAULT_QUIET_START);
    expect(broken.quietEnd).toBe(DEFAULT_QUIET_END);

    const saved = saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: true,
      quietEnabled: true,
      quietStart: '6:05',
      quietEnd: '7:30',
    });
    expect(saved).toMatchObject({ quietEnabled: true, quietStart: '06:05', quietEnd: '07:30' });
    expect(loadFeatureNotifyPrefs()).toMatchObject({ quietEnabled: true, quietStart: '06:05', quietEnd: '07:30' });
    expect(normalizeQuietTime('23:15')).toBe('23:15');
    expect(normalizeQuietTime(undefined, DEFAULT_QUIET_END)).toBe(DEFAULT_QUIET_END);
  });
});

describe('честная запись префов функций (saveFeatureNotifyPrefsChecked)', () => {
  it('true при успешной записи, нормализует значения', () => {
    expect(
      saveFeatureNotifyPrefsChecked({
        version: 1,
        notes: true,
        tasks: false,
        noteTime: '7:05',
        quietEnabled: true,
        quietStart: '6:30',
        quietEnd: '8:00',
      }),
    ).toBe(true);
    expect(loadFeatureNotifyPrefs()).toEqual({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '07:05',
      quietEnabled: true,
      quietStart: '06:30',
      quietEnd: '08:00',
    });
  });

  it('false при квоте: старые префы не затёрты, совместимый saveFeatureNotifyPrefs не бросает', () => {
    const before = saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '08:00' });
    expect(loadFeatureNotifyPrefs()).toEqual(before);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const changed = {
        version: 1 as const,
        notes: false,
        tasks: true,
        noteTime: '23:45',
        quietEnabled: true,
        quietStart: '21:00',
        quietEnd: '07:00',
      };
      expect(saveFeatureNotifyPrefsChecked(changed)).toBe(false);
      expect(() => saveFeatureNotifyPrefs(changed)).not.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(loadFeatureNotifyPrefs()).toEqual(before);
  });

  it('false при расхождении read-back (getItem доступен и вернул не то, что записали)', () => {
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === NOTIFY_PREFS_KEY) return JSON.stringify({ version: 1, notes: false, tasks: false });
      return null;
    });
    try {
      expect(
        saveFeatureNotifyPrefsChecked({
          version: 1,
          notes: true,
          tasks: true,
          noteTime: '07:00',
        }),
      ).toBe(false);
    } finally {
      getSpy.mockRestore();
    }
  });
});

describe('cancelDueNotifications', () => {
  it('сбой отмены сохраняет tracked ids, следующий вызов снимает снова', async () => {
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE]));
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    await cancelDueNotifications();
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE]);
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe(JSON.stringify([NOTIFY_DUE_ID_BASE]));

    h.cancelReminders.mockClear();
    await cancelDueNotifications();
    expect(h.cancelReminders).toHaveBeenCalledWith([NOTIFY_DUE_ID_BASE]);
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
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

  it('мастер выключен: снимает напоминания силового плана (640000+) и очищает их ключ', async () => {
    setMaster(false);
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640000, 640001, 'x', 640001, 700000]));

    await cancelAllUserNotifications();

    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([640000, 640001]));
    expect(allIds.filter((id) => id === 640001)).toHaveLength(1);
    expect(allIds).not.toContain(700000);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('D-10: снимает напоминания ББ-авто (650000+) и очищает tracked/source-ключи', async () => {
    setMaster(false);
    localStorage.setItem('he_bb_reminder_ids_v1', JSON.stringify([650000, 650001, 'x', 650001, 660000]));
    localStorage.setItem('he_bb_reminder_source_v1', JSON.stringify({ format: 'bb-reminder-source-v1', weeks: [] }));

    await cancelAllUserNotifications();

    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([650000, 650001]));
    expect(allIds.filter((id) => id === 650001)).toHaveLength(1);
    expect(allIds).not.toContain(660000);
    expect(localStorage.getItem('he_bb_reminder_ids_v1')).toBeNull();
    expect(localStorage.getItem('he_bb_reminder_source_v1')).toBeNull();
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('единоборства: мастер выключен — снимает 660000+ и очищает tracked-ключ', async () => {
    setMaster(false);
    localStorage.setItem('he_combat_reminder_ids_v1', JSON.stringify([660000, 660001]));

    await cancelAllUserNotifications();

    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([660000, 660001]));
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBeNull();
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('единоборства: сбой отмены при выключенном мастере сохраняет tracked-ключ 660000+ до следующего вызова', async () => {
    setMaster(false);
    const raw = JSON.stringify([660000, 660001]);
    localStorage.setItem('he_combat_reminder_ids_v1', raw);
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    const first = await cancelAllUserNotifications();
    expect(first).toBe(false);
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBe(raw);
    expect(h.cancelReminders).toHaveBeenCalledTimes(1);

    h.cancelReminders.mockClear();
    const second = await cancelAllUserNotifications();
    expect(second).toBe(true);
    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([660000, 660001]));
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBeNull();
    expect(h.scheduleAt).not.toHaveBeenCalled();
  });

  it('битый he_ss_reminder_ids_v1 не мешает отмене и очищается', async () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, '{битый');

    await cancelAllUserNotifications();

    expect(h.cancelReminders).toHaveBeenCalled();
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });

  it('сбой отмены не чистит SS/tracked и не гасит he_coach_reminders; следующий вызов доводит до конца', async () => {
    h.native = true;
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE]));
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640000]));
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    await cancelAllUserNotifications();

    expect(JSON.parse(localStorage.getItem('he_coach_reminders') || '{}')).toMatchObject({ enabled: true });
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe(JSON.stringify([NOTIFY_DUE_ID_BASE]));
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBe(JSON.stringify([640000]));
    expect(h.cancelReminders).toHaveBeenCalledTimes(1);

    h.cancelReminders.mockClear();
    await cancelAllUserNotifications();
    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([NOTIFY_DUE_ID_BASE, 640000, 8801]));
    expect(JSON.parse(localStorage.getItem('he_coach_reminders') || '{}')).toMatchObject({ enabled: false });
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });
});

describe('initDueNotificationsSync', () => {
  it('мастер выключен: снимает все диапазоны и чистит SS/tracked ключи', async () => {
    setMaster(false);
    h.native = true;
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640000, 640001]));
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, JSON.stringify([NOTIFY_DUE_ID_BASE]));
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );

    initDueNotificationsSync();
    await new Promise((r) => setTimeout(r, 80));

    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(
      expect.arrayContaining([42000, 42010, 41000, 41006, 730000, 730049, 8801, 640000, 640001, NOTIFY_DUE_ID_BASE]),
    );
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe('[]');
    expect(JSON.parse(localStorage.getItem('he_coach_reminders') || '{}')).toMatchObject({ enabled: false });
    expect(h.scheduleAt).not.toHaveBeenCalled();
    _resetDueNotificationsSyncForTests();
  });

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

describe('cancelUserNotificationAlarms — cancel-only без мутации настроек', () => {
  const setReminderState = () => {
    const coachRaw = JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' });
    const dueRaw = JSON.stringify([NOTIFY_DUE_ID_BASE, NOTIFY_DUE_ID_BASE + 1]);
    const ssRaw = JSON.stringify([640000, 640001]);
    const prefsRaw = JSON.stringify({ version: 1, notes: true, tasks: true, noteTime: '08:00' });
    const remindersRaw = JSON.stringify({
      weigh: { enabled: true, time: '07:30' },
      meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
      workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
    });
    localStorage.setItem('he_coach_reminders', coachRaw);
    localStorage.setItem(NOTIFY_DUE_IDS_KEY, dueRaw);
    localStorage.setItem(SS_REMINDER_IDS_KEY, ssRaw);
    localStorage.setItem(NOTIFY_PREFS_KEY, prefsRaw);
    localStorage.setItem('he_reminders_v1', remindersRaw);
    return { coachRaw, dueRaw, ssRaw, prefsRaw, remindersRaw };
  };
  const expectPreserved = (raw: ReturnType<typeof setReminderState>) => {
    expect(localStorage.getItem('he_coach_reminders')).toBe(raw.coachRaw);
    expect(localStorage.getItem(NOTIFY_DUE_IDS_KEY)).toBe(raw.dueRaw);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBe(raw.ssRaw);
    expect(localStorage.getItem(NOTIFY_PREFS_KEY)).toBe(raw.prefsRaw);
    expect(localStorage.getItem('he_reminders_v1')).toBe(raw.remindersRaw);
  };

  it('снимает все диапазоны и tracked id, но сохраняет he_coach_reminders/tracked/SS/prefs', async () => {
    const raw = setReminderState();

    const ok = await cancelUserNotificationAlarms();

    expect(ok).toBe(true);
    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(
      expect.arrayContaining([
        42000,
        42010,
        41000,
        41006,
        730000,
        730049,
        8801,
        640000,
        640001,
        NOTIFY_DUE_ID_BASE,
        NOTIFY_DUE_ID_BASE + 1,
      ]),
    );
    expectPreserved(raw);
  });

  it('preserveState у cancelAllUserNotifications делегирует в cancel-only; сбой → false без чистки', async () => {
    const raw = setReminderState();
    h.cancelReminders.mockRejectedValueOnce(new Error('cancel failed'));

    const failed = await cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    expect(failed).toBe(false);
    expectPreserved(raw);

    h.cancelReminders.mockClear();
    const ok = await cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    expect(ok).toBe(true);
    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([42000, 41000, 730000, 8801, 640000, NOTIFY_DUE_ID_BASE]));
    expectPreserved(raw);
  });

  it('единоборства: cancel-only снимает 660000+, но сохраняет tracked-ключ', async () => {
    const combatRaw = JSON.stringify([660000, 660001]);
    localStorage.setItem('he_combat_reminder_ids_v1', combatRaw);

    const ok = await cancelUserNotificationAlarms();

    expect(ok).toBe(true);
    const allIds = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds).toEqual(expect.arrayContaining([660000, 660001]));
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBe(combatRaw);

    h.cancelReminders.mockClear();
    const ok2 = await cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    expect(ok2).toBe(true);
    const allIds2 = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(allIds2).toEqual(expect.arrayContaining([660000, 660001]));
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBe(combatRaw);
  });
});

describe('rescheduleStoredReminderAlarms — возврат параметров и курса после reload', () => {
  it('мастер включён и разрешение выдано: ставит параметры 42000+ и дни инъекций 41000+', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: true, time: '18:00', days: [0, 2] },
      }),
    );
    localStorage.setItem('he_pharma_remind_v1', JSON.stringify({ enabled: true, time: '08:30', days: [0, 4] }));
    h.scheduleDaily.mockResolvedValue(1);
    h.scheduleWeekly.mockResolvedValue(2);

    const res = await rescheduleStoredReminderAlarms();

    expect(res.params).toBe(3);
    expect(res.pharma).toBe(2);
    expect(h.scheduleDaily).toHaveBeenCalledWith([expect.objectContaining({ id: 42000, hour: 7, minute: 30 })]);
    const weeklyIds = h.scheduleWeekly.mock.calls.flatMap((c: unknown[]) =>
      (c[0] as Array<{ id: number }>).map((x) => x.id),
    );
    expect(weeklyIds).toEqual(expect.arrayContaining([42004, 42006, 41000, 41004]));
    const cancelled = h.cancelReminders.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
    expect(cancelled).toEqual(expect.arrayContaining([42000, 42010, 41000, 41006]));
  });

  it('initDueNotificationsSync на старте поднимает сохранённые параметры после reload', async () => {
    setMaster(true);
    h.native = true;
    h.notif.checkPermissions.mockResolvedValue({ display: 'granted' });
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '06:45' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );
    h.scheduleDaily.mockResolvedValue(1);

    initDueNotificationsSync();
    try {
      await new Promise((r) => setTimeout(r, 60));
      expect(h.scheduleDaily).toHaveBeenCalledWith([expect.objectContaining({ id: 42000, hour: 6, minute: 45 })]);
    } finally {
      _resetDueNotificationsSyncForTests();
    }
  });

  it('мастер выключен: ничего не планирует', async () => {
    setMaster(false);
    h.native = true;
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: false, times: ['09:00', '13:00', '19:00'] },
        workout: { enabled: false, time: '18:00', days: [0, 2, 4] },
      }),
    );

    const res = await rescheduleStoredReminderAlarms();

    expect(res).toEqual({ params: 0, pharma: 0, strengthSport: false, bbAuto: false, combat: false });
    expect(h.scheduleDaily).not.toHaveBeenCalled();
    expect(h.scheduleWeekly).not.toHaveBeenCalled();
  });

  it('единоборства: native + разрешение + tracked id → resync, combat=true', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem('he_combat_reminder_ids_v1', '[660000]');
    h.combatResync.mockResolvedValue({
      status: 'scheduled',
      scheduled: 2,
      ids: [660000, 660001],
      note: 'Запланировано: 2',
      reminders: [],
      persisted: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    });

    const res = await rescheduleStoredReminderAlarms();

    expect(res.combat).toBe(true);
    expect(h.combatResync).toHaveBeenCalledTimes(1);
    expect(h.combatResync).toHaveBeenCalledWith();
  });

  it('единоборства: статус preview → combat=false', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem('he_combat_reminder_ids_v1', '[660000]');
    h.combatResync.mockResolvedValue({
      status: 'preview',
      scheduled: 0,
      ids: [],
      note: 'В вебе системные уведомления не отправляются',
      reminders: [],
      persisted: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    });

    const res = await rescheduleStoredReminderAlarms();

    expect(res.combat).toBe(false);
    expect(h.combatResync).toHaveBeenCalledTimes(1);
  });

  it('единоборства: ключа tracked id нет (или пустой) и нет расписания → модуль не дёргается', async () => {
    setMaster(true);
    h.native = true;

    const missing = await rescheduleStoredReminderAlarms();
    expect(missing.combat).toBe(false);
    expect(h.combatResync).not.toHaveBeenCalled();

    localStorage.setItem('he_combat_reminder_ids_v1', '[]');
    const empty = await rescheduleStoredReminderAlarms();
    expect(empty.combat).toBe(false);
    expect(h.combatResync).not.toHaveBeenCalled();

    // Пустая строка в ключе расписания — не активное расписание.
    localStorage.setItem('he_combat_reminder_schedule_v1', '');
    const emptySchedule = await rescheduleStoredReminderAlarms();
    expect(emptySchedule.combat).toBe(false);
    expect(h.combatResync).not.toHaveBeenCalled();
  });

  it('единоборства: активное сохранённое расписание без tracked id → resync вызывается (гейт по расписанию)', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem(
      'he_combat_reminder_schedule_v1',
      '{"version":1,"todayIso":"2026-01-10","settings":{"enabled":true,"leadDays":[7],"hour":9},"reminders":[{"key":"fight_a@2026-01-11"}]}',
    );
    h.combatResync.mockResolvedValue({
      status: 'scheduled',
      scheduled: 2,
      ids: [660000, 660001],
      note: 'Запланировано: 2',
      reminders: [],
      persisted: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    });

    const res = await rescheduleStoredReminderAlarms();

    expect(res.combat).toBe(true);
    expect(h.combatResync).toHaveBeenCalledTimes(1);
    expect(h.combatResync).toHaveBeenCalledWith();
  });

  it('единоборства: выключенное/пустое/битое расписание без tracked id → resync не вызывается', async () => {
    setMaster(true);
    h.native = true;
    const inactive = [
      {
        version: 1,
        todayIso: '2026-01-10',
        settings: { enabled: false, leadDays: [7], hour: 9 },
        reminders: [{ key: 'fight_a@2026-01-11' }],
      },
      {
        version: 1,
        todayIso: '2026-01-10',
        settings: { enabled: true, leadDays: [7], hour: 9 },
        reminders: [],
      },
    ];
    for (const s of inactive) {
      localStorage.setItem('he_combat_reminder_schedule_v1', JSON.stringify(s));
      const res = await rescheduleStoredReminderAlarms();
      expect(res.combat, JSON.stringify(s)).toBe(false);
      expect(h.combatResync).not.toHaveBeenCalled();
    }
    for (const raw of [
      '{broken',
      '[]',
      JSON.stringify({ version: 2, settings: { enabled: true }, reminders: [{}] }),
      JSON.stringify({ version: 1, settings: null, reminders: [{}] }),
      // reminders не массив — не активное расписание
      JSON.stringify({
        version: 1,
        todayIso: '2026-01-10',
        settings: { enabled: true, leadDays: [7], hour: 9 },
        reminders: 'x',
      }),
      // enabled не boolean — не активное расписание
      JSON.stringify({
        version: 1,
        todayIso: '2026-01-10',
        settings: { enabled: 'true', leadDays: [7], hour: 9 },
        reminders: [{}],
      }),
    ]) {
      localStorage.setItem('he_combat_reminder_schedule_v1', raw);
      const res = await rescheduleStoredReminderAlarms();
      expect(res.combat, raw).toBe(false);
      expect(h.combatResync).not.toHaveBeenCalled();
    }
  });

  it('единоборства: активная форма расписания, но невалидные напоминания → гейт ядра проходит, resync вызывается', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem(
      'he_combat_reminder_schedule_v1',
      JSON.stringify({
        version: 1,
        todayIso: '2026-01-10',
        settings: { enabled: true, leadDays: [7], hour: 9 },
        reminders: [{}],
      }),
    );
    h.combatResync.mockResolvedValue(null);

    const res = await rescheduleStoredReminderAlarms();

    expect(res.combat).toBe(false);
    expect(h.combatResync).toHaveBeenCalledTimes(1);
    expect(h.combatResync).toHaveBeenCalledWith();
  });

  it('единоборства: не native (web) → модуль не дёргается даже при разрешении', async () => {
    setMaster(true);
    h.native = false;
    stubNotification('granted');
    localStorage.setItem('he_combat_reminder_ids_v1', '[660000]');

    const res = await rescheduleStoredReminderAlarms();

    expect(res).toEqual({ params: 0, pharma: 0, strengthSport: false, bbAuto: false, combat: false });
    expect(h.combatResync).not.toHaveBeenCalled();
  });

  it('desktop (Windows): пересобирает SS/BB/combat без нативного Capacitor-плагина', async () => {
    setMaster(true);
    h.native = false;
    h.desktop = true;
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640000]));
    localStorage.setItem('he_bb_reminder_ids_v1', JSON.stringify([650000]));
    localStorage.setItem('he_combat_reminder_ids_v1', '[660000]');
    h.combatResync.mockResolvedValue({
      status: 'scheduled',
      scheduled: 2,
      ids: [660000, 660001],
      note: 'Запланировано: 2',
      reminders: [],
      persisted: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    });

    const res = await rescheduleStoredReminderAlarms();

    expect(res).toEqual({ params: 0, pharma: 0, strengthSport: true, bbAuto: true, combat: true });
    expect(h.ssSync).toHaveBeenCalledTimes(1);
    expect(h.bbResync).toHaveBeenCalledTimes(1);
    expect(h.combatResync).toHaveBeenCalledTimes(1);
    expect(h.ssSync).toHaveBeenCalledWith(null);
    expect(h.bbResync).toHaveBeenCalledWith();
    expect(h.combatResync).toHaveBeenCalledWith();
    // Desktop не трогает Capacitor-плагин (он есть только в APK/iOS).
    expect(h.notif.checkPermissions).not.toHaveBeenCalled();
    expect(h.notif.requestPermissions).not.toHaveBeenCalled();
    expect(h.notif.schedule).not.toHaveBeenCalled();
    expect(h.notif.cancel).not.toHaveBeenCalled();
  });

  it('тихие часы: слоты 42000+ и 41000+ ставятся на конец окна (07:30/23:30 → 08:00)', async () => {
    setMaster(true);
    h.native = true;
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({ quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' }),
    );
    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({
        weigh: { enabled: true, time: '07:30' },
        meals: { enabled: true, times: ['23:30', '13:00', '19:00'] },
        workout: { enabled: true, time: '23:30', days: [0, 2] },
      }),
    );
    localStorage.setItem('he_pharma_remind_v1', JSON.stringify({ enabled: true, time: '23:30', days: [0, 4] }));
    h.scheduleDaily.mockResolvedValue(4);
    h.scheduleWeekly.mockResolvedValue(2);

    const res = await rescheduleStoredReminderAlarms();

    expect(res.params).toBe(6);
    expect(res.pharma).toBe(2);
    expect(h.scheduleDaily).toHaveBeenCalledWith([
      expect.objectContaining({ id: 42000, hour: 8, minute: 0 }),
      expect.objectContaining({ id: 42001, hour: 8, minute: 0 }),
      expect.objectContaining({ id: 42002, hour: 13, minute: 0 }),
      expect.objectContaining({ id: 42003, hour: 19, minute: 0 }),
    ]);
    const weeklyCalls = h.scheduleWeekly.mock.calls.map((c: unknown[]) => c[0] as Array<Record<string, number>>);
    // Параметры: Пн 23:30 → Вт 08:00 (weekday 3), Ср 23:30 → Чт 08:00 (weekday 5).
    expect(weeklyCalls[0]).toEqual([
      expect.objectContaining({ id: 42004, weekday: 3, hour: 8, minute: 0 }),
      expect.objectContaining({ id: 42006, weekday: 5, hour: 8, minute: 0 }),
    ]);
    // Курс: Пн → Вт (weekday 3), Пт → Сб (weekday 7).
    expect(weeklyCalls[1]).toEqual([
      expect.objectContaining({ id: 41000, weekday: 3, hour: 8, minute: 0 }),
      expect.objectContaining({ id: 41004, weekday: 7, hour: 8, minute: 0 }),
    ]);
  });
});
