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
import {
  HEALTH_REMINDER_ID_BASE,
  HEALTH_REMINDER_ID_SPAN,
  HEALTH_REMINDER_IDS_KEY,
} from '../../engines/studios/health-reminders';

const STUDIO_KEY = 'he_studio_reminder_ids_v1';
const HEALTH_KEY = 'he_health_reminder_ids_v1';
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

  it('health-канал 790000–794999: id из storage отменяются и tracked-ключ чистится', async () => {
    // Диапазон id канала «Здоровье» совпадает с движком health-reminders (единый источник).
    expect(HEALTH_REMINDER_IDS_KEY).toBe(HEALTH_KEY);
    expect(HEALTH_REMINDER_ID_BASE).toBe(790_000);
    expect(HEALTH_REMINDER_ID_BASE + HEALTH_REMINDER_ID_SPAN).toBe(795_000);

    localStorage.setItem(HEALTH_KEY, JSON.stringify([790000, 794999, 795000, 789999, 'x', 790000]));
    const ok = await cancelAllUserNotifications();

    expect(ok).toBe(true);
    const ids = canceledIds();
    expect(ids).toEqual(expect.arrayContaining([790000, 794999]));
    expect(ids).not.toContain(795000);
    expect(ids).not.toContain(789999);
    expect(ids.filter((id) => id === 790000)).toHaveLength(1);
    expect(localStorage.getItem(HEALTH_KEY)).toBeNull();
  });

  it('health-канал: preserveState и overrides.health снимают id без потери ключа до успешной отмены', async () => {
    localStorage.setItem(HEALTH_KEY, JSON.stringify([790123]));

    const ok = await cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    expect(ok).toBe(true);
    expect(canceledIds()).toContain(790123);
    expect(localStorage.getItem(HEALTH_KEY)).toBe(JSON.stringify([790123]));

    h.cancelStrict.mockClear();
    const ok2 = await cancelAllUserNotifications([], [], { health: [790500, 799999] });
    expect(ok2).toBe(true);
    const ids2 = canceledIds();
    expect(ids2).toContain(790500);
    expect(ids2).not.toContain(799999);
    expect(localStorage.getItem(HEALTH_KEY)).toBeNull();
  });

  it('health-канал: сбой отмены — tracked-ключ остаётся', async () => {
    localStorage.setItem(HEALTH_KEY, JSON.stringify([790200]));
    h.cancelStrict.mockResolvedValueOnce(false);

    const ok = await cancelAllUserNotifications();

    expect(ok).toBe(false);
    expect(localStorage.getItem(HEALTH_KEY)).toBe(JSON.stringify([790200]));
  });
});
