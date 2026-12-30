/**
 * ta-reminders-2026-12.test.ts — P2: движок напоминаний ТА/стронга
 * (buildSSReminderPlan / syncSSReminders / cancelSSReminders / tracked ids).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const bridgeMocks = vi.hoisted(() => ({
  desktopScheduleNotification: vi.fn(async (..._args: unknown[]) => true),
  desktopCancelNotifications: vi.fn(async (..._args: unknown[]) => true),
  nativeCheckPermissions: vi.fn(async () => ({ display: 'granted' })),
  nativeRequestPermissions: vi.fn(async () => ({ display: 'granted' })),
  nativeSchedule: vi.fn(async (..._args: unknown[]) => ({ notifications: [] })),
  nativeCancel: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: bridgeMocks.nativeCheckPermissions,
    requestPermissions: bridgeMocks.nativeRequestPermissions,
    schedule: bridgeMocks.nativeSchedule,
    cancel: bridgeMocks.nativeCancel,
  },
}));

vi.mock('../../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    desktopScheduleNotification: bridgeMocks.desktopScheduleNotification,
    desktopCancelNotifications: bridgeMocks.desktopCancelNotifications,
  };
});

import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import {
  SS_REMINDER_IDS_KEY,
  SS_REMINDER_ID_BASE,
  buildSSReminderPlan,
  syncSSReminders,
  cancelSSReminders,
  loadTrackedSSReminderIds,
  type SSReminderDeps,
} from '../strength-sport-reminders.engine';

const NOW = new Date('2027-01-01T00:00:00');
const HORIZON_MS = 21 * 86_400_000;

function makePlan(mode: 'weightlifting' | 'strongman' = 'weightlifting'): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    startDate: '2027-01-04',
    competitionDate: '2027-01-20',
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
  } as any);
}

beforeEach(() => {
  localStorage.clear();
  bridgeMocks.desktopScheduleNotification.mockReset().mockResolvedValue(true);
  bridgeMocks.desktopCancelNotifications.mockReset().mockResolvedValue(true);
  bridgeMocks.nativeCheckPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  bridgeMocks.nativeRequestPermissions.mockReset().mockResolvedValue({ display: 'granted' });
  bridgeMocks.nativeSchedule.mockReset().mockResolvedValue({ notifications: [] });
  bridgeMocks.nativeCancel.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('buildSSReminderPlan', () => {
  it('ТА: сессии + старт + взвешивание в окне, atISO/сортировка/id в диапазоне', () => {
    const plan = makePlan('weightlifting');
    const list = buildSSReminderPlan(plan, { now: NOW });
    expect(list.length).toBeGreaterThan(0);

    for (const r of list) {
      const at = new Date(r.atISO).getTime();
      expect(Number.isFinite(at)).toBe(true);
      expect(at).toBeGreaterThanOrEqual(NOW.getTime());
      expect(at).toBeLessThanOrEqual(NOW.getTime() + HORIZON_MS);
      expect(r.atISO).toMatch(/^\d{4}-\d{2}-\d{2}T(07|09|18):00:00$/);
    }

    const ats = list.map((r) => r.atISO);
    expect([...ats].sort()).toEqual(ats);

    const ids = list.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id >= 640_000 && id < 640_200)).toBe(true);
    expect(ids).toEqual(list.map((_, i) => SS_REMINDER_ID_BASE + i));

    expect(list.some((r) => r.kind === 'session')).toBe(true);
    const comp = list.find((r) => r.kind === 'competition');
    expect(comp).toBeTruthy();
    expect(comp!.dateISO).toBe('2027-01-20');
    expect(comp!.atISO).toBe('2027-01-20T09:00:00');
    expect(comp!.title).toContain('Старт');
    expect(comp!.body).toContain('условное');

    const weigh = list.find((r) => r.kind === 'weigh_in');
    expect(weigh).toBeTruthy();
    expect(weigh!.dateISO).toBe('2027-01-20');
    expect(weigh!.atISO).toBe('2027-01-20T07:00:00');
    expect(weigh!.title).toContain('Взвешивание');
    expect(weigh!.body).toContain('условное');

    const sess = list.find((r) => r.kind === 'session')!;
    expect(sess.title).toMatch(/^Тренировка: /);
    expect(sess.body).toMatch(/^Неделя \d+ · .+ · \d+ упр\.$/);
  });

  it('стронг: старт есть, взвешивания нет (правила стронга не заданы)', () => {
    const plan = makePlan('strongman');
    const list = buildSSReminderPlan(plan, { now: NOW });
    expect(list.some((r) => r.kind === 'competition')).toBe(true);
    expect(list.some((r) => r.kind === 'weigh_in')).toBe(false);
  });

  it('прошедшие сессии не включаются: now=2027-01-10 → меньше напоминаний', () => {
    const plan = makePlan('weightlifting');
    const early = buildSSReminderPlan(plan, { now: NOW });
    const lateNow = new Date('2027-01-10T00:00:00');
    const late = buildSSReminderPlan(plan, { now: lateNow });
    expect(late.length).toBeLessThan(early.length);
    expect(late.length).toBeGreaterThan(0);
    expect(late.every((r) => new Date(r.atISO).getTime() >= lateNow.getTime())).toBe(true);
    expect(late.every((r) => r.dateISO >= '2027-01-10')).toBe(true);
    expect(late.some((r) => r.kind === 'session')).toBe(true);
    expect(late.some((r) => r.kind === 'competition')).toBe(true);
    expect(late.some((r) => r.kind === 'weigh_in')).toBe(true);
  });

  it('maxItems ограничивает список и сохраняет детерминированные id', () => {
    const plan = makePlan('weightlifting');
    const all = buildSSReminderPlan(plan, { now: NOW });
    expect(all.length).toBeGreaterThan(3);
    const two = buildSSReminderPlan(plan, { now: NOW, maxItems: 2 });
    expect(two.length).toBe(2);
    expect(two.map((r) => r.id)).toEqual([640_000, 640_001]);
    expect(two.map((r) => r.atISO)).toEqual(all.slice(0, 2).map((r) => r.atISO));
    expect(buildSSReminderPlan(plan, { now: NOW, maxItems: 0 })).toEqual([]);
    expect(buildSSReminderPlan(null, { now: NOW })).toEqual([]);
    // Горизонт 0: в момент now событий нет.
    expect(buildSSReminderPlan(plan, { now: NOW, horizonDays: 0 })).toEqual([]);
  });
});

describe('syncSSReminders', () => {
  it('fake schedule ok → scheduled, ids сохранены, cancel получил прежние ids', async () => {
    const plan = makePlan('weightlifting');
    const expected = buildSSReminderPlan(plan, { now: NOW });
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_150, 640_151]));
    const cancel = vi.fn(async () => {});
    const schedule = vi.fn(async (_items: Array<{ id: number; at: Date; title: string; body: string }>) => ({
      ok: true,
    }));

    const res = await syncSSReminders(plan, { now: NOW }, { isNative: () => false, cancel, schedule });

    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(expected.length);
    expect(res.ids).toEqual(expected.map((r) => r.id));
    expect(res.reminders.length).toBe(expected.length);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith([640_150, 640_151]);
    expect(schedule).toHaveBeenCalledTimes(1);

    const items = schedule.mock.calls[0][0] as Array<{ id: number; at: Date; title: string; body: string }>;
    expect(items.length).toBe(expected.length);
    expect(items[0].id).toBe(res.ids[0]);
    expect(items[0].at).toBeInstanceOf(Date);
    expect(items[0].at.getTime()).toBe(new Date(expected[0].atISO).getTime());
    expect(items[0].title).toBe(expected[0].title);
    expect(items[0].body).toBe(expected[0].body);

    expect(loadTrackedSSReminderIds()).toEqual(res.ids);
    expect(JSON.parse(localStorage.getItem(SS_REMINDER_IDS_KEY)!)).toEqual(res.ids);
  });

  it('повторный sync отменяет прежние tracked ids и сохраняет новые', async () => {
    const plan = makePlan('weightlifting');
    const cancel = vi.fn(async () => {});
    const schedule = vi.fn(async () => ({ ok: true }));
    const deps: SSReminderDeps = { isNative: () => false, cancel, schedule };

    const first = await syncSSReminders(plan, { now: NOW }, deps);
    expect(first.status).toBe('scheduled');
    expect(cancel).not.toHaveBeenCalled();
    expect(loadTrackedSSReminderIds()).toEqual(first.ids);

    const second = await syncSSReminders(plan, { now: NOW }, deps);
    expect(second.status).toBe('scheduled');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(first.ids);
    expect(loadTrackedSSReminderIds()).toEqual(second.ids);
    expect(second.scheduled).toBe(second.ids.length);
  });

  it('permission denied (getCapability denied) → denied, schedule не вызван', async () => {
    const plan = makePlan('weightlifting');
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_100]));
    const schedule = vi.fn(async () => ({ ok: true }));
    const res = await syncSSReminders(
      plan,
      { now: NOW },
      { schedule, getCapability: async () => ({ permission: 'denied' as const }) },
    );
    expect(res.status).toBe('denied');
    expect(res.scheduled).toBe(0);
    expect(res.note).toMatch(/Разрешение/);
    expect(schedule).not.toHaveBeenCalled();
    // прежние tracked ids не перезаписаны
    expect(loadTrackedSSReminderIds()).toEqual([640_100]);
  });

  it('requestPermission denied → denied, schedule не вызван', async () => {
    const plan = makePlan('weightlifting');
    const schedule = vi.fn(async () => ({ ok: true }));
    const requestPermission = vi.fn(async () => 'denied' as const);
    const res = await syncSSReminders(
      plan,
      { now: NOW },
      {
        schedule,
        getCapability: async () => ({ permission: 'prompt' as const }),
        requestPermission,
      },
    );
    expect(res.status).toBe('denied');
    expect(res.scheduled).toBe(0);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('schedule вернул {ok:false} → error, ids не сохранены', async () => {
    const plan = makePlan('weightlifting');
    const schedule = vi.fn(async () => ({ ok: false, error: 'нет разрешения' }));
    const res = await syncSSReminders(plan, { now: NOW }, { schedule });
    expect(res.status).toBe('error');
    expect(res.scheduled).toBe(0);
    expect(res.note).toContain('нет разрешения');
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });

  it('schedule бросил → error, ids не сохранены', async () => {
    const plan = makePlan('weightlifting');
    const schedule = vi.fn(async () => {
      throw new Error('plugin crash');
    });
    const res = await syncSSReminders(plan, { now: NOW }, { schedule });
    expect(res.status).toBe('error');
    expect(res.scheduled).toBe(0);
    expect(res.note).toContain('plugin crash');
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });

  it('без deps в jsdom (не native) → preview, scheduled 0, note про APK/web/.ics', async () => {
    const plan = makePlan('weightlifting');
    const res = await syncSSReminders(plan, { now: NOW });
    expect(res.status).toBe('preview');
    expect(res.scheduled).toBe(0);
    expect(res.ids.length).toBeGreaterThan(0);
    expect(res.note).toMatch(/APK/);
    expect(res.note).toMatch(/веб|web/i);
    expect(res.note).toMatch(/\.ics/);
    expect(res.reminders.length).toBeGreaterThan(0);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });

  it('пустой план → preview/scheduled 0', async () => {
    const res = await syncSSReminders(null, { now: NOW });
    expect(res.status).toBe('preview');
    expect(res.scheduled).toBe(0);
    expect(res.ids).toEqual([]);
    expect(res.reminders).toEqual([]);
  });

  it('план без будущих напоминаний → preview/scheduled 0, note про горизонт', async () => {
    const res = await syncSSReminders(makePlan('weightlifting'), { now: new Date('2027-06-01T00:00:00') });
    expect(res.status).toBe('preview');
    expect(res.scheduled).toBe(0);
    expect(res.note).toContain('Нет будущих');
  });

  it('0 будущих напоминаний: отменяет прежние tracked ids и очищает ключ', async () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001]));
    const cancel = vi.fn(async () => {});
    const schedule = vi.fn(async () => ({ ok: true }));
    const res = await syncSSReminders(
      makePlan('weightlifting'),
      { now: new Date('2027-06-01T00:00:00') },
      { isNative: () => false, cancel, schedule },
    );
    expect(res.status).toBe('preview');
    expect(res.scheduled).toBe(0);
    expect(res.note).toContain('Нет будущих');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith([640_000, 640_001]);
    expect(schedule).not.toHaveBeenCalled();
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
    expect(loadTrackedSSReminderIds()).toEqual([]);
  });

  it('0 будущих напоминаний: ошибка отмены → error, ключ сохранён', async () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001]));
    const cancel = vi.fn(async () => {
      throw new Error('cancel failed');
    });
    const res = await syncSSReminders(
      makePlan('weightlifting'),
      { now: new Date('2027-06-01T00:00:00') },
      { isNative: () => false, cancel },
    );
    expect(res.status).toBe('error');
    expect(res.scheduled).toBe(0);
    expect(res.note).toContain('cancel failed');
    expect(loadTrackedSSReminderIds()).toEqual([640_000, 640_001]);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBe(JSON.stringify([640_000, 640_001]));
  });

  it('desktop: планирует через main-процесс с id/временем из плана, сохраняет tracked; повторный sync и cancel снимают через мост', async () => {
    const plan = makePlan('weightlifting');
    const expected = buildSSReminderPlan(plan, { now: NOW });

    const res = await syncSSReminders(plan, { now: NOW }, { isDesktop: () => true });

    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(expected.length);
    expect(res.ids).toEqual(expected.map((r) => r.id));
    expect(bridgeMocks.desktopScheduleNotification).toHaveBeenCalledTimes(expected.length);
    const first = expected[0];
    expect(bridgeMocks.desktopScheduleNotification).toHaveBeenNthCalledWith(
      1,
      first.id,
      first.title,
      first.body,
      new Date(first.atISO).getTime(),
    );
    expect(loadTrackedSSReminderIds()).toEqual(expected.map((r) => r.id));
    // На desktop Capacitor-плагин не трогается.
    expect(bridgeMocks.nativeCheckPermissions).not.toHaveBeenCalled();
    expect(bridgeMocks.nativeSchedule).not.toHaveBeenCalled();
    expect(bridgeMocks.nativeCancel).not.toHaveBeenCalled();

    bridgeMocks.desktopCancelNotifications.mockClear();
    const second = await syncSSReminders(plan, { now: NOW }, { isDesktop: () => true });
    expect(second.status).toBe('scheduled');
    expect(bridgeMocks.desktopCancelNotifications).toHaveBeenCalledWith(expected.map((r) => r.id));

    bridgeMocks.desktopCancelNotifications.mockClear();
    const off = await cancelSSReminders({ isDesktop: () => true });
    expect(off.cancelled).toBe(second.scheduled);
    expect(bridgeMocks.desktopCancelNotifications).toHaveBeenCalledWith(second.ids);
    expect(loadTrackedSSReminderIds()).toEqual([]);
  });

  it('desktop: отказ планировщика → error без tracked; 0 будущих с tracked → отмена через мост; web-превью сохранено', async () => {
    const plan = makePlan('weightlifting');
    bridgeMocks.desktopScheduleNotification.mockResolvedValueOnce(false);
    const fail = await syncSSReminders(plan, { now: NOW }, { isDesktop: () => true });
    expect(fail.status).toBe('error');
    expect(fail.scheduled).toBe(0);
    expect(loadTrackedSSReminderIds()).toEqual([]);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();

    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001]));
    bridgeMocks.desktopCancelNotifications.mockClear();
    const empty = await syncSSReminders(plan, { now: new Date('2027-06-01T00:00:00') }, { isDesktop: () => true });
    expect(empty.status).toBe('preview');
    expect(bridgeMocks.desktopCancelNotifications).toHaveBeenCalledWith([640_000, 640_001]);
    expect(loadTrackedSSReminderIds()).toEqual([]);

    const web = await syncSSReminders(plan, { now: NOW }, { isNative: () => false, isDesktop: () => false });
    expect(web.status).toBe('preview');
    expect(bridgeMocks.desktopScheduleNotification).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.nativeSchedule).not.toHaveBeenCalled();
  });

  it('native (APK): Capacitor-плагин по-прежнему планирует и отменяет', async () => {
    const plan = makePlan('weightlifting');
    const expected = buildSSReminderPlan(plan, { now: NOW });

    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_150, 640_151]));
    const res = await syncSSReminders(plan, { now: NOW }, { isNative: () => true });

    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(expected.length);
    expect(bridgeMocks.nativeCheckPermissions).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.nativeCancel).toHaveBeenCalledWith({
      notifications: [{ id: 640_150 }, { id: 640_151 }],
    });
    expect(bridgeMocks.nativeSchedule).toHaveBeenCalledTimes(1);
    const arg = bridgeMocks.nativeSchedule.mock.calls[0][0] as {
      notifications: Array<{ id: number; title: string; body: string; schedule: { at: Date } }>;
    };
    expect(arg.notifications).toHaveLength(expected.length);
    expect(arg.notifications[0].id).toBe(expected[0].id);
    expect(arg.notifications[0].schedule.at.getTime()).toBe(new Date(expected[0].atISO).getTime());
    expect(bridgeMocks.desktopScheduleNotification).not.toHaveBeenCalled();
  });
});

describe('cancelSSReminders / loadTrackedSSReminderIds', () => {
  it('cancel вызывает cancel с tracked ids и очищает ключ', async () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001, 640_002]));
    expect(loadTrackedSSReminderIds()).toEqual([640_000, 640_001, 640_002]);
    const cancel = vi.fn(async () => {});
    const res = await cancelSSReminders({ cancel });
    expect(cancel).toHaveBeenCalledWith([640_000, 640_001, 640_002]);
    expect(res.cancelled).toBe(3);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
    expect(loadTrackedSSReminderIds()).toEqual([]);
  });

  it('без tracked ids → cancelled 0, cancel не вызван', async () => {
    const cancel = vi.fn(async () => {});
    const res = await cancelSSReminders({ cancel });
    expect(res.cancelled).toBe(0);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('ошибка отмены → cancelled 0 и ключ сохранён (не теряем id незакрытых уведомлений)', async () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001]));
    const cancel = vi.fn(async () => {
      throw new Error('native fail');
    });
    const res = await cancelSSReminders({ cancel });
    expect(res.cancelled).toBe(0);
    expect(cancel).toHaveBeenCalledWith([640_000, 640_001]);
    expect(loadTrackedSSReminderIds()).toEqual([640_000, 640_001]);
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBe(JSON.stringify([640_000, 640_001]));
  });

  it('битый JSON/чужие id → пустой список, не бросает', () => {
    localStorage.setItem(SS_REMINDER_IDS_KEY, '{not json');
    expect(loadTrackedSSReminderIds()).toEqual([]);
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([41000, 690000, 730000, 'x']));
    expect(loadTrackedSSReminderIds()).toEqual([]);
  });
});

describe('тихие часы в напоминаниях ТА/стронга', () => {
  const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
  // startDate/competitionDate/sessionTime читает builder, но их нет в StrengthSportInput —
  // расширяем тип пересечением вместо any (excess-property check для литерала).
  const eveningPlan = (): StrengthSportPlan => {
    const input: StrengthSportInput & {
      sessionTime?: 'morning' | 'evening';
      startDate?: string;
      competitionDate?: string;
    } = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      startDate: '2027-01-04',
      competitionDate: '2027-01-20',
      sessionTime: 'evening',
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
    };
    return buildStrengthSportPlan(input);
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('quiet 22–08: сессии 09:00/18:00 и старт 09:00 не меняются, взвешивание 07:00 → 08:00', () => {
    const plan = eveningPlan();
    const base = buildSSReminderPlan(plan, { now: NOW, quietPrefs: null });
    expect(base).toEqual(buildSSReminderPlan(plan, { now: NOW }));
    const shifted = buildSSReminderPlan(plan, { now: NOW, quietPrefs: quiet });

    expect(shifted.filter((r) => r.kind === 'session')).toEqual(base.filter((r) => r.kind === 'session'));
    expect(shifted.find((r) => r.kind === 'competition')).toEqual(base.find((r) => r.kind === 'competition'));

    const weighBase = base.find((r) => r.kind === 'weigh_in')!;
    const weighShifted = shifted.find((r) => r.kind === 'weigh_in')!;
    expect(weighBase.atISO).toBe('2027-01-20T07:00:00');
    expect(weighShifted.dateISO).toBe('2027-01-20');
    expect(weighShifted.atISO).toBe('2027-01-20T08:00:00');
    expect(weighShifted.id).toBe(weighBase.id);
  });

  it('quiet 16:00–19:00: вечерняя сессия 18:00 → 19:00 того же дня; старт/взвешивание вне окна', () => {
    const plan = eveningPlan();
    const base = buildSSReminderPlan(plan, { now: NOW, quietPrefs: null });
    const shifted = buildSSReminderPlan(plan, {
      now: NOW,
      quietPrefs: { quietEnabled: true, quietStart: '16:00', quietEnd: '19:00' },
    });
    const bSessions = base.filter((r) => r.kind === 'session');
    const sSessions = shifted.filter((r) => r.kind === 'session');
    expect(bSessions.length).toBeGreaterThan(0);
    expect(bSessions.every((r) => r.atISO.endsWith('T18:00:00'))).toBe(true);
    expect(sSessions.length).toBe(bSessions.length);
    expect(sSessions.every((r, i) => r.dateISO === bSessions[i].dateISO)).toBe(true);
    expect(sSessions.every((r) => r.atISO.endsWith('T19:00:00'))).toBe(true);
    expect(shifted.find((r) => r.kind === 'competition')!.atISO).toBe('2027-01-20T09:00:00');
    expect(shifted.find((r) => r.kind === 'weigh_in')!.atISO).toBe('2027-01-20T07:00:00');
  });

  it('quiet 08:00–10:00: старт и утренние сессии 09:00 → 10:00, взвешивание 07:00 без сдвига', () => {
    const plan = makePlan('weightlifting'); // утренние сессии 09:00
    const shifted = buildSSReminderPlan(plan, {
      now: NOW,
      quietPrefs: { quietEnabled: true, quietStart: '08:00', quietEnd: '10:00' },
    });
    const comp = shifted.find((r) => r.kind === 'competition')!;
    expect(comp.dateISO).toBe('2027-01-20');
    expect(comp.atISO).toBe('2027-01-20T10:00:00');
    const sessions = shifted.filter((r) => r.kind === 'session');
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((r) => r.atISO.endsWith('T10:00:00'))).toBe(true);
    expect(shifted.find((r) => r.kind === 'weigh_in')!.atISO).toBe('2027-01-20T07:00:00');
  });

  it('sync при тихих часах: at.getTime() совпадает со сдвинутым atISO (07:00 → 08:00)', async () => {
    const plan = makePlan('weightlifting');
    const schedule = vi.fn(async (_items: Array<{ id: number; at: Date; title: string; body: string }>) => ({
      ok: true,
    }));
    const res = await syncSSReminders(plan, { now: NOW, quietPrefs: quiet }, { isNative: () => false, schedule });
    expect(res.status).toBe('scheduled');
    const weigh = res.reminders.find((r) => r.kind === 'weigh_in')!;
    expect(weigh.atISO).toBe('2027-01-20T08:00:00');
    const items = schedule.mock.calls[0][0] as Array<{ id: number; at: Date }>;
    const item = items.find((it) => it.id === weigh.id)!;
    expect(item.at.getTime()).toBe(new Date(2027, 0, 20, 8, 0, 0).getTime());
  });
});
