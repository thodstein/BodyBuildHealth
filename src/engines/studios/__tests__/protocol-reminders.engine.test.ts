import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: vi.fn(),
  cancelLocalNotification: vi.fn(),
}));

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../core/native-bridge';
import { PROTOCOL_LIBRARY } from '../protocol-scheduler.engine';
import {
  PROTOCOL_REMINDER_ID_BASE,
  PROTOCOL_REMINDER_IDS_KEY,
  PROTOCOL_REMINDER_PREFS_KEY,
  buildProtocolReminderPlan,
  cancelProtocolReminders,
  defaultProtocolReminderPrefs,
  loadProtocolReminderPrefs,
  saveProtocolReminderPrefsChecked,
  syncProtocolReminders,
  type ProtocolReminderPrefs,
} from '../protocol-reminders.engine';

const scheduleMock = vi.mocked(scheduleLocalNotificationAt);
const cancelMock = vi.mocked(cancelLocalNotification);

const NOW = new Date(2026, 11, 30, 12, 0, 0);
const KNEE = 'knee_control_prehab';
const KNEE_INDEX = PROTOCOL_LIBRARY.findIndex((p) => p.id === KNEE);

function prefs(overrides: Partial<ProtocolReminderPrefs> = {}): ProtocolReminderPrefs {
  return {
    ...defaultProtocolReminderPrefs(),
    enabled: true,
    time: '09:00',
    protocolIds: [KNEE],
    quietAware: false,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  scheduleMock.mockReset();
  cancelMock.mockReset();
  scheduleMock.mockResolvedValue(true);
  cancelMock.mockResolvedValue(true);
});

afterEach(() => {
  localStorage.clear();
});

describe('protocol-reminders.engine — префы', () => {
  it('дефолт: выключено, 09:00, пустой список, тихие часы учитываются', () => {
    expect(loadProtocolReminderPrefs()).toEqual({
      version: 1,
      enabled: false,
      time: '09:00',
      protocolIds: [],
      quietAware: true,
    });
  });

  it('битый JSON / мусор санитизируются к дефолту', () => {
    localStorage.setItem(PROTOCOL_REMINDER_PREFS_KEY, '{{{');
    expect(loadProtocolReminderPrefs()).toEqual(defaultProtocolReminderPrefs());
    localStorage.setItem(PROTOCOL_REMINDER_PREFS_KEY, JSON.stringify(['x']));
    expect(loadProtocolReminderPrefs()).toEqual(defaultProtocolReminderPrefs());
  });

  it('валидные поля сохраняются, невалидное время → 09:00, id уникальны и обрезаны', () => {
    localStorage.setItem(
      PROTOCOL_REMINDER_PREFS_KEY,
      JSON.stringify({
        version: 99,
        enabled: true,
        time: '25:99',
        protocolIds: ['knee_control_prehab', ' knee_control_prehab ', 42, '', 'ankle_mobility'],
        quietAware: false,
      }),
    );
    expect(loadProtocolReminderPrefs()).toEqual({
      version: 1,
      enabled: true,
      time: '09:00',
      protocolIds: ['knee_control_prehab', 'ankle_mobility'],
      quietAware: false,
    });

    localStorage.setItem(PROTOCOL_REMINDER_PREFS_KEY, JSON.stringify({ time: '07:05', enabled: false }));
    const p = loadProtocolReminderPrefs();
    expect(p.time).toBe('07:05');
    expect(p.quietAware).toBe(true);
    expect(p.protocolIds).toEqual([]);
  });

  it('saveProtocolReminderPrefsChecked: true при подтверждённой записи, false при отказе/несовпадении', () => {
    const p = prefs({ protocolIds: ['knee_control_prehab'], quietAware: true });
    expect(saveProtocolReminderPrefsChecked(p)).toBe(true);
    expect(loadProtocolReminderPrefs()).toEqual(p);

    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROTOCOL_REMINDER_PREFS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    expect(saveProtocolReminderPrefsChecked({ ...p, time: '10:00' })).toBe(false);
    vi.restoreAllMocks();

    // Запись «прошла», но не сохранилась — read-back не совпал → false
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => undefined);
    expect(saveProtocolReminderPrefsChecked({ ...p, time: '11:00' })).toBe(false);
    vi.restoreAllMocks();
  });
});

describe('protocol-reminders.engine — план на 28 дней', () => {
  it('3×/нед → 12 вхождений за 4 недели, прошедшее сегодняшнее 09:00 пропущено (11)', () => {
    const plan = buildProtocolReminderPlan(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    const protocol = PROTOCOL_LIBRARY[KNEE_INDEX];
    expect(plan).toHaveLength(11);
    expect(plan.every((e) => e.atMs > NOW.getTime())).toBe(true);
    expect(plan.every((e) => e.protocolId === KNEE)).toBe(true);
    expect(plan.every((e) => e.id >= PROTOCOL_REMINDER_ID_BASE + KNEE_INDEX * 100)).toBe(true);
    expect(plan.every((e) => e.id < PROTOCOL_REMINDER_ID_BASE + (KNEE_INDEX + 1) * 100)).toBe(true);
    expect(new Set(plan.map((e) => e.id)).size).toBe(plan.length);
    expect(new Set(plan.map((e) => e.atMs)).size).toBe(plan.length);

    // Первое вхождение: 1 января 2027, 09:00 (сегодняшнее 30.12 09:00 уже в прошлом)
    const first = new Date(plan[0].atMs);
    expect(first.getFullYear()).toBe(2027);
    expect(first.getMonth()).toBe(0);
    expect(first.getDate()).toBe(1);
    expect(first.getHours()).toBe(9);
    expect(first.getMinutes()).toBe(0);
    // id = base + protocolIndex*100 + occurrenceIndex (слот 0 пропущен → 1)
    expect(plan[0].id).toBe(PROTOCOL_REMINDER_ID_BASE + KNEE_INDEX * 100 + 1);

    expect(plan[0].title).toBe(`Протокол: ${protocol.title}`);
    expect(plan[0].body).toBe(`${protocol.exercises[0].name} и ещё ${protocol.exercises.length - 1} · 3×/нед`);
    expect(plan[0].body).toContain('· 3×/нед');

    // Order: по atMs, затем id
    const sorted = [...plan].sort((a, b) => a.atMs - b.atMs || a.id - b.id);
    expect(plan).toEqual(sorted);
    // Все в пределах 28 дней от now
    expect(Math.max(...plan.map((e) => e.atMs))).toBeLessThan(NOW.getTime() + 28 * 86_400_000);
  });

  it('до 09:00 сегодня — 12 вхождений; детерминизм повторного вызова', () => {
    const early = new Date(2026, 11, 30, 8, 0, 0);
    const a = buildProtocolReminderPlan(prefs(), PROTOCOL_LIBRARY, { now: early });
    const b = buildProtocolReminderPlan(prefs(), PROTOCOL_LIBRARY, { now: early });
    expect(a).toHaveLength(12);
    expect(a).toEqual(b);
    const todayFirst = new Date(a[0].atMs);
    expect(todayFirst.getDate()).toBe(30);
    expect(todayFirst.getHours()).toBe(9);
  });

  it('выключено / пустой список / неизвестный id / пустые protocols → []', () => {
    expect(buildProtocolReminderPlan(prefs({ enabled: false }), PROTOCOL_LIBRARY, { now: NOW })).toEqual([]);
    expect(buildProtocolReminderPlan(prefs({ protocolIds: [] }), PROTOCOL_LIBRARY, { now: NOW })).toEqual([]);
    expect(buildProtocolReminderPlan(prefs({ protocolIds: ['nope'] }), PROTOCOL_LIBRARY, { now: NOW })).toEqual([]);
    expect(buildProtocolReminderPlan(prefs(), [], { now: NOW })).toEqual([]);
  });

  it('два протокола: сортировка по atMs/id, id из индекса протокола, тело по частоте', () => {
    const ankle = 'ankle_mobility';
    const plan = buildProtocolReminderPlan(prefs({ protocolIds: [KNEE, ankle] }), PROTOCOL_LIBRARY, { now: NOW });
    expect(plan.some((e) => e.protocolId === ankle)).toBe(true);
    expect(plan.some((e) => e.protocolId === KNEE)).toBe(true);
    const kneeIdx = KNEE_INDEX;
    const ankleIdx = PROTOCOL_LIBRARY.findIndex((p) => p.id === ankle);
    for (const e of plan) {
      const base =
        e.protocolId === KNEE ? PROTOCOL_REMINDER_ID_BASE + kneeIdx * 100 : PROTOCOL_REMINDER_ID_BASE + ankleIdx * 100;
      expect(e.id).toBeGreaterThanOrEqual(base);
      expect(e.id).toBeLessThan(base + 100);
    }
    const ankleEvent = plan.find((e) => e.protocolId === ankle)!;
    expect(ankleEvent.body).toContain('· 4×/нед');
    const sorted = [...plan].sort((a, b) => a.atMs - b.atMs || a.id - b.id);
    expect(plan).toEqual(sorted);
  });

  it('тихие часы 22:00–08:00: 23:30 переносится на 08:00 следующего дня', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const plan = buildProtocolReminderPlan(prefs({ time: '23:30', quietAware: true }), PROTOCOL_LIBRARY, {
      now: NOW,
      quietPrefs: quiet,
    });
    expect(plan).toHaveLength(12);
    for (const e of plan) {
      const d = new Date(e.atMs);
      expect(d.getHours()).toBe(8);
      expect(d.getMinutes()).toBe(0);
    }
    const first = new Date(plan[0].atMs);
    expect(first.getDate()).toBe(31);
    expect(first.getHours()).toBe(8);
  });

  it('quietAware:false — тихие часы не сдвигают; quietEnabled:false — тоже', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const off = buildProtocolReminderPlan(prefs({ time: '23:30', quietAware: false }), PROTOCOL_LIBRARY, {
      now: NOW,
      quietPrefs: quiet,
    });
    expect(off).toHaveLength(12);
    expect(new Date(off[0].atMs).getHours()).toBe(23);
    expect(new Date(off[0].atMs).getMinutes()).toBe(30);

    const quietOff = buildProtocolReminderPlan(prefs({ time: '23:30', quietAware: true }), PROTOCOL_LIBRARY, {
      now: NOW,
      quietPrefs: { quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' },
    });
    expect(new Date(quietOff[0].atMs).getHours()).toBe(23);
  });
});

describe('protocol-reminders.engine — sync / cancel', () => {
  it('sync ставит план, сохраняет только подтверждённые id, повторный sync снимает прежние', async () => {
    const plan = buildProtocolReminderPlan(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    const res = await syncProtocolReminders(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    expect(res).toEqual({ scheduled: plan.length, cancelled: 0, shifted: 0, ok: true });
    expect(scheduleMock).toHaveBeenCalledTimes(plan.length);
    expect(scheduleMock.mock.calls[0].slice(0, 2)).toEqual([plan[0].id, plan[0].title]);
    expect(scheduleMock.mock.calls[0][2]).toBe(plan[0].body);
    expect(scheduleMock.mock.calls[0][3]).toBe(plan[0].atMs);
    expect(JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY) || '[]')).toEqual(plan.map((e) => e.id));

    const second = await syncProtocolReminders(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    expect(second.cancelled).toBe(plan.length);
    expect(cancelMock).toHaveBeenCalledTimes(plan.length);
    expect(cancelMock).toHaveBeenCalledWith(plan[0].id);
    expect(second.scheduled).toBe(plan.length);
    expect(second.ok).toBe(true);
  });

  it('sync: quiet-сдвиг отражается в shifted; при отказе schedule — scheduled 0, ok false', async () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const shiftedRes = await syncProtocolReminders(prefs({ time: '23:30', quietAware: true }), PROTOCOL_LIBRARY, {
      now: NOW,
      quietPrefs: quiet,
    });
    expect(shiftedRes.scheduled).toBe(12);
    expect(shiftedRes.shifted).toBe(12);
    expect(shiftedRes.ok).toBe(true);
    const firstCallAt = scheduleMock.mock.calls[0][3];
    expect(new Date(firstCallAt).getHours()).toBe(8);

    scheduleMock.mockResolvedValue(false);
    const failed = await syncProtocolReminders(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    expect(failed.scheduled).toBe(0);
    expect(failed.ok).toBe(false);
    expect(JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY) || 'null')).toEqual([]);
  });

  it('sync: исключения платформы и пустой план не роняют, честные счётчики', async () => {
    scheduleMock.mockRejectedValue(new Error('no plugin'));
    const thrown = await syncProtocolReminders(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    expect(thrown.scheduled).toBe(0);
    expect(thrown.ok).toBe(false);

    scheduleMock.mockResolvedValue(true);
    const empty = await syncProtocolReminders(prefs(), [], { now: NOW });
    expect(empty).toEqual({ scheduled: 0, cancelled: 0, shifted: 0, ok: false });
  });

  it('sync: сбой записи id в хранилище не роняет', async () => {
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROTOCOL_REMINDER_IDS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    const res = await syncProtocolReminders(prefs(), PROTOCOL_LIBRARY, { now: NOW });
    vi.restoreAllMocks();
    expect(res.scheduled).toBeGreaterThan(0);
    expect(res.ok).toBe(true);
  });

  it('cancelProtocolReminders снимает сохранённые id и очищает ключ', async () => {
    localStorage.setItem(PROTOCOL_REMINDER_IDS_KEY, JSON.stringify([780_501, 780_502, 780_502]));
    const res = await cancelProtocolReminders();
    expect(res).toEqual({ cancelled: 2 });
    expect(cancelMock).toHaveBeenCalledWith(780_501);
    expect(cancelMock).toHaveBeenCalledWith(780_502);
    expect(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY)).toBeNull();

    const again = await cancelProtocolReminders();
    expect(again).toEqual({ cancelled: 0 });

    localStorage.setItem(PROTOCOL_REMINDER_IDS_KEY, JSON.stringify([780_503]));
    cancelMock.mockResolvedValue(false);
    expect(await cancelProtocolReminders()).toEqual({ cancelled: 0 });
    expect(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY)).toBeNull();
  });

  it('битый список id не роняет sync/cancel', async () => {
    localStorage.setItem(PROTOCOL_REMINDER_IDS_KEY, '{oops');
    expect(await cancelProtocolReminders()).toEqual({ cancelled: 0 });
    localStorage.setItem(PROTOCOL_REMINDER_IDS_KEY, JSON.stringify({ a: 1 }));
    expect(await cancelProtocolReminders()).toEqual({ cancelled: 0 });
  });
});
