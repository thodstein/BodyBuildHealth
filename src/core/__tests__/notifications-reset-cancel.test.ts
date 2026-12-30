/**
 * notifications-reset-cancel.test.ts — отмена напоминаний при «Очистить дневники»:
 *  • studio (770000+), protocol (780000+), combat (660000+) id попадают в отмену
 *    как из overrides (ключи уже удалены синхронной чисткой), так и из storage;
 *  • после успешной отмены tracked-ключи studio/protocol/combat и сохранённое
 *    расписание единоборств удаляются, prefs не трогаются;
 *  • preserveState — cancel-only: ключи остаются;
 *  • сбой моста — ключи остаются до следующего вызова.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  cancelReminders: vi.fn(),
  // Реальный native-bridge предоставляет strict-вариант; именно он используется
  // в cancelUserNotificationAlarms/cancelAllUserNotifications (false = сбой отмены).
  cancelStrict: vi.fn(),
}));

vi.mock('../native-bridge', () => ({
  cancelScheduledReminders: h.cancelReminders,
  cancelScheduledRemindersStrict: h.cancelStrict,
  scheduleLocalNotificationAt: vi.fn(async () => true),
  cancelLocalNotification: vi.fn(async () => {}),
}));

import { cancelAllUserNotifications, cancelUserNotificationAlarms } from '../notifications';

const STUDIO_KEY = 'he_studio_reminder_ids_v1';
const PROTOCOL_KEY = 'he_protocol_reminder_ids_v1';
const COMBAT_KEY = 'he_combat_reminder_ids_v1';
const COMBAT_SCHEDULE_KEY = 'he_combat_reminder_schedule_v1';
const PREFS_KEY = 'he_notify_prefs_v1';
const PREFS_RAW = JSON.stringify({ version: 1, notes: true, tasks: false, noteTime: '08:00' });
const ACTIVE_SCHEDULE_RAW = JSON.stringify({
  version: 1,
  todayIso: '2026-01-10',
  settings: { enabled: true, leadDays: [7], hour: 9 },
  reminders: [{ key: 'fight_a@2026-01-11' }],
});

function canceledIds(): number[] {
  return h.cancelStrict.mock.calls.flatMap((c: unknown[]) => c[0] as number[]);
}

function seedTrackedState(): void {
  localStorage.setItem(STUDIO_KEY, JSON.stringify([770000, 770101]));
  localStorage.setItem(PROTOCOL_KEY, JSON.stringify([780000, 780001]));
  localStorage.setItem(COMBAT_KEY, JSON.stringify([660000, 660001]));
  localStorage.setItem(COMBAT_SCHEDULE_KEY, ACTIVE_SCHEDULE_RAW);
  localStorage.setItem(PREFS_KEY, PREFS_RAW);
}

describe('cancelAllUserNotifications — сброс studio/protocol/combat напоминаний', () => {
  beforeEach(() => {
    localStorage.clear();
    h.cancelReminders.mockReset().mockResolvedValue(undefined);
    h.cancelStrict.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('overrides (ключи уже удалены чисткой): id уходят в отмену, tracked-ключи и расписание чистятся', async () => {
    seedTrackedState();

    const ok = await cancelAllUserNotifications([], [], {
      studio: [770000, 770101],
      protocol: [780000, 780001],
      combat: [660000],
    });

    expect(ok).toBe(true);
    const ids = canceledIds();
    expect(ids).toEqual(expect.arrayContaining([770000, 770101, 780000, 780001, 660000]));
    expect(ids.filter((id) => id === 770000)).toHaveLength(1);
    expect(localStorage.getItem(STUDIO_KEY)).toBeNull();
    expect(localStorage.getItem(PROTOCOL_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBeNull();
    // prefs снимает profile-reset, не cancelAllUserNotifications.
    expect(localStorage.getItem(PREFS_KEY)).toBe(PREFS_RAW);
  });

  it('fallback: без overrides id читаются из storage (с фильтром диапазонов) и ключи чистятся', async () => {
    localStorage.setItem(STUDIO_KEY, JSON.stringify([770000, 779999, 780500, 'x', 770000]));
    localStorage.setItem(PROTOCOL_KEY, JSON.stringify([780000, 789999, 770500]));
    localStorage.setItem(COMBAT_KEY, JSON.stringify([660000, 660199, 660200, 700000]));
    localStorage.setItem(COMBAT_SCHEDULE_KEY, ACTIVE_SCHEDULE_RAW);

    const ok = await cancelAllUserNotifications();

    expect(ok).toBe(true);
    const ids = canceledIds();
    expect(ids).toEqual(expect.arrayContaining([770000, 779999, 780000, 789999, 660000, 660199]));
    expect(ids).not.toContain(780500);
    expect(ids).not.toContain(770500);
    expect(ids).not.toContain(660200);
    expect(ids).not.toContain(700000);
    expect(localStorage.getItem(STUDIO_KEY)).toBeNull();
    expect(localStorage.getItem(PROTOCOL_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBeNull();
  });

  it('preserveState: cancel-only снимает studio/protocol/combat id, но не удаляет ключи', async () => {
    seedTrackedState();

    const ok = await cancelAllUserNotifications(undefined, undefined, { preserveState: true });

    expect(ok).toBe(true);
    const ids = canceledIds();
    expect(ids).toEqual(expect.arrayContaining([770000, 770101, 780000, 780001, 660000, 660001]));
    expect(localStorage.getItem(STUDIO_KEY)).toBe(JSON.stringify([770000, 770101]));
    expect(localStorage.getItem(PROTOCOL_KEY)).toBe(JSON.stringify([780000, 780001]));
    expect(localStorage.getItem(COMBAT_KEY)).toBe(JSON.stringify([660000, 660001]));
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBe(ACTIVE_SCHEDULE_RAW);
    expect(localStorage.getItem(PREFS_KEY)).toBe(PREFS_RAW);
  });

  it('cancelUserNotificationAlarms с overrides снимает переданные id и ничего не мутирует', async () => {
    seedTrackedState();

    const ok = await cancelUserNotificationAlarms([], [], {
      studio: [770555, 780555],
      protocol: [780555, 770555],
      combat: [660100, 660999],
    });

    expect(ok).toBe(true);
    const ids = canceledIds();
    expect(ids).toEqual(expect.arrayContaining([770555, 780555, 660100]));
    expect(ids).not.toContain(660999);
    expect(localStorage.getItem(STUDIO_KEY)).toBe(JSON.stringify([770000, 770101]));
    expect(localStorage.getItem(PROTOCOL_KEY)).toBe(JSON.stringify([780000, 780001]));
    expect(localStorage.getItem(COMBAT_KEY)).toBe(JSON.stringify([660000, 660001]));
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBe(ACTIVE_SCHEDULE_RAW);
  });

  it('сбой отмены: tracked-ключи и расписание не чистятся', async () => {
    seedTrackedState();
    h.cancelStrict.mockResolvedValueOnce(false);

    const ok = await cancelAllUserNotifications([], [], {
      studio: [770000, 770101],
      protocol: [780000, 780001],
      combat: [660000],
    });

    expect(ok).toBe(false);
    expect(localStorage.getItem(STUDIO_KEY)).toBe(JSON.stringify([770000, 770101]));
    expect(localStorage.getItem(PROTOCOL_KEY)).toBe(JSON.stringify([780000, 780001]));
    expect(localStorage.getItem(COMBAT_KEY)).toBe(JSON.stringify([660000, 660001]));
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBe(ACTIVE_SCHEDULE_RAW);
    expect(localStorage.getItem(PREFS_KEY)).toBe(PREFS_RAW);

    h.cancelStrict.mockClear();
    const second = await cancelAllUserNotifications([], [], {
      studio: [770000, 770101],
      protocol: [780000, 780001],
      combat: [660000],
    });
    expect(second).toBe(true);
    expect(localStorage.getItem(STUDIO_KEY)).toBeNull();
    expect(localStorage.getItem(PROTOCOL_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_SCHEDULE_KEY)).toBeNull();
  });
});
