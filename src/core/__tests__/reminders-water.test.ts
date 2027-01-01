/**
 * reminders-water.test.ts — водяное напоминание в core/reminders:
 * префы/нормализация, id 42011..42034, слоты окна с тихими часами и
 * нативная синхронизация без бесконечных таймеров.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  desktop: false,
  scheduleDaily: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock('../../core/app-platform', () => ({
  isNativeApp: () => h.native,
  isDesktopApp: () => h.desktop,
}));

vi.mock('../../core/native-bridge', () => ({
  jsDayToCapacitorWeekday: (jsDayMon0: number) => ((jsDayMon0 + 1) % 7) + 1,
  cancelScheduledReminders: (ids: number[]) => h.cancel(ids),
  scheduleDailyReminders: (items: unknown[]) => h.scheduleDaily(items),
}));

import {
  REMINDERS_ID_BASE,
  WATER_REMINDER_DEFAULT,
  WATER_REMINDER_ID_BASE,
  allReminderIds,
  allWaterReminderIds,
  defaultReminderPrefs,
  effectiveWaterSlots,
  loadReminderPrefs,
  saveReminderPrefsChecked,
  syncWaterReminderAlarms,
  waterReminderId,
  waterSlots,
  type ReminderPrefs,
} from '../reminders';

interface ScheduledDaily {
  id: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

const scheduledCalls = () => h.scheduleDaily.mock.calls as [ScheduledDaily[]][];
const cancelCalls = () => h.cancel.mock.calls as [number[]][];

beforeEach(() => {
  localStorage.clear();
  h.native = false;
  h.desktop = false;
  h.scheduleDaily.mockReset().mockImplementation(async (items: unknown[]) => items.length);
  h.cancel.mockReset().mockResolvedValue(undefined);
});

function prefs(patch: Partial<ReminderPrefs> = {}): ReminderPrefs {
  return { ...defaultReminderPrefs(), ...patch };
}

const water = { enabled: true, everyHours: 2, windowStart: '09:00', windowEnd: '21:00' };

describe('водяное напоминание: префы и id', () => {
  it('дефолт выключен, интервал 2 ч, окно 09:00–21:00', () => {
    expect(defaultReminderPrefs().water).toEqual({
      enabled: false,
      everyHours: 2,
      windowStart: '09:00',
      windowEnd: '21:00',
    });
    expect(WATER_REMINDER_DEFAULT).toEqual({
      enabled: false,
      everyHours: 2,
      windowStart: '09:00',
      windowEnd: '21:00',
    });
  });

  it('save → load сохраняет water и не ломает weigh/meals/workout', () => {
    const next = prefs({
      weigh: { enabled: true, time: '06:45' },
      meals: { enabled: true, times: ['08:00', '13:00', '19:30'] },
      water: { enabled: true, everyHours: 3, windowStart: '08:00', windowEnd: '20:00' },
    });
    expect(saveReminderPrefsChecked(next)).toBe(true);
    expect(loadReminderPrefs()).toEqual(next);
  });

  it('частичный/битый storage добивается дефолтами воды', () => {
    localStorage.setItem('he_reminders_v1', JSON.stringify({ weigh: { enabled: true, time: '07:30' } }));
    const p = loadReminderPrefs();
    expect(p.water).toEqual(WATER_REMINDER_DEFAULT);

    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({ water: { enabled: true, everyHours: 99, windowStart: '25:00', windowEnd: 'мусор' } }),
    );
    expect(loadReminderPrefs().water).toEqual({
      enabled: true,
      everyHours: 6,
      windowStart: '09:00',
      windowEnd: '21:00',
    });

    localStorage.setItem(
      'he_reminders_v1',
      JSON.stringify({ water: { enabled: true, everyHours: 0, windowStart: '7:00', windowEnd: '22:00' } }),
    );
    expect(loadReminderPrefs().water).toEqual({
      enabled: true,
      everyHours: 1,
      windowStart: '07:00',
      windowEnd: '22:00',
    });
  });

  it('id воды 42011..42034 не пересекаются со старыми 42000..42010', () => {
    expect(WATER_REMINDER_ID_BASE).toBe(REMINDERS_ID_BASE + 11);
    expect(waterReminderId(0)).toBe(42011);
    expect(waterReminderId(23)).toBe(42034);
    expect(waterReminderId(-5)).toBe(42011);
    expect(waterReminderId(999)).toBe(42034);
    const waterIds = allWaterReminderIds();
    expect(waterIds).toHaveLength(24);
    expect(new Set(waterIds).size).toBe(24);

    const ids = allReminderIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining([42000, 42001, 42002, 42003, 42010, 42011, 42034]));
    // Старые id не сдвинулись и не пересекаются с водяным диапазоном.
    const legacy = ids.filter((id) => id <= 42010);
    expect(legacy).toEqual([42000, 42001, 42002, 42003, 42004, 42005, 42006, 42007, 42008, 42009, 42010]);
    expect(legacy.filter((id) => waterIds.includes(id))).toEqual([]);
  });
});

describe('waterSlots / effectiveWaterSlots', () => {
  it('выключенное напоминание → []', () => {
    expect(waterSlots(prefs())).toEqual([]);
    expect(effectiveWaterSlots(prefs(), null)).toEqual([]);
  });

  it('слоты окна 09:00–21:00 каждые 2 ч с id 42011+', () => {
    const slots = waterSlots(prefs({ water }));
    expect(slots.map((s) => s.time)).toEqual(['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00']);
    expect(slots.map((s) => s.id)).toEqual([42011, 42012, 42013, 42014, 42015, 42016, 42017]);
    expect(slots.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('тихие часы 22:00–08:00 сдвигают слоты в окно и схлопывают совпадения', () => {
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const p = prefs({ water: { enabled: true, everyHours: 1, windowStart: '06:00', windowEnd: '09:00' } });
    // 06:00→08:00, 07:00→08:00, 08:00 (граница без сдвига), 09:00 → дубли 08:00 схлопнуты (первый id).
    const slots = effectiveWaterSlots(p, quiet);
    expect(slots.map((s) => `${s.time}#${s.id}`)).toEqual(['08:00#42011', '09:00#42014']);
    // Выключенные тихие часы → сырые слоты.
    expect(effectiveWaterSlots(p, { ...quiet, quietEnabled: false })).toEqual(waterSlots(p));
    expect(effectiveWaterSlots(p, null)).toEqual(waterSlots(p));
  });
});

describe('syncWaterReminderAlarms', () => {
  it('вне native/desktop — no-op без обращений к мосту', async () => {
    const res = await syncWaterReminderAlarms(prefs({ water }), null);
    expect(res).toEqual({ native: false, scheduled: 0 });
    expect(h.cancel.mock.calls).toHaveLength(0);
    expect(h.scheduleDaily.mock.calls).toHaveLength(0);
  });

  it('native: снимает 42011..42034 и ставит слоты с тихими часами', async () => {
    h.native = true;
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const p = prefs({ water: { enabled: true, everyHours: 2, windowStart: '07:00', windowEnd: '09:00' } });
    const res = await syncWaterReminderAlarms(p, quiet);
    expect(res).toEqual({ native: true, scheduled: 2 });

    expect(cancelCalls()).toHaveLength(1);
    expect(cancelCalls()[0][0]).toEqual(allWaterReminderIds());

    const items = scheduledCalls()[0][0];
    expect(items).toEqual([
      {
        id: 42011,
        hour: 8,
        minute: 0,
        title: 'Вода',
        body: 'Пора выпить воды — отметьте в дневнике питания',
      },
      {
        id: 42012,
        hour: 9,
        minute: 0,
        title: 'Вода',
        body: 'Пора выпить воды — отметьте в дневнике питания',
      },
    ]);
  });

  it('native: выключенное напоминание снимает старые id и ничего не ставит', async () => {
    h.native = true;
    const res = await syncWaterReminderAlarms(prefs(), null);
    expect(res).toEqual({ native: true, scheduled: 0 });
    expect(cancelCalls()[0][0]).toEqual(allWaterReminderIds());
    expect(h.scheduleDaily.mock.calls).toHaveLength(0);
  });

  it('native: отказ разрешения (schedule вернул 0) → error=permission', async () => {
    h.native = true;
    h.scheduleDaily.mockResolvedValue(0);
    const res = await syncWaterReminderAlarms(prefs({ water }), null);
    expect(res).toEqual({ native: true, scheduled: 0, error: 'permission' });
  });

  it('прочитанные из storage префы используются при вызове без аргумента', async () => {
    h.native = true;
    localStorage.setItem('he_reminders_v1', JSON.stringify(prefs({ water: { ...water, everyHours: 6 } })));
    const res = await syncWaterReminderAlarms(undefined, null);
    // 09:00, 15:00, 21:00
    expect(res).toEqual({ native: true, scheduled: 3 });
    expect(scheduledCalls()[0][0].map((i) => `${i.hour}:${String(i.minute).padStart(2, '0')}`)).toEqual([
      '9:00',
      '15:00',
      '21:00',
    ]);
  });
});
