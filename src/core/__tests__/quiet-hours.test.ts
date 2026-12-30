/**
 * quiet-hours.test.ts — чистый модуль тихих часов (без зависимостей от приложения):
 * разбор/формат HH:MM, перенос из ночного/дневного окна, сдвиг ежедневных и
 * недельных слотов, дедуп слившихся слотов, чтение префов и локальный ISO-момент.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_QUIET_END,
  DEFAULT_QUIET_START,
  QUIET_PREFS_STORAGE_KEY,
  dedupeWeeklySlots,
  formatHm,
  formatLocalIsoSeconds,
  isQuietActive,
  loadQuietHoursPrefs,
  normalizeQuietTime,
  parseHm,
  quietShiftNoResurrect,
  shiftDailyTime,
  shiftTimeOutOfQuietHours,
  shiftWeeklySlot,
  type QuietHoursPrefs,
} from '../quiet-hours';

const quiet: QuietHoursPrefs = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
const local = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi, 0, 0).getTime();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('quiet-hours: константы, разбор и нормализация HH:MM', () => {
  it('дефолты и ключ хранилища', () => {
    expect(DEFAULT_QUIET_START).toBe('22:00');
    expect(DEFAULT_QUIET_END).toBe('08:00');
    expect(QUIET_PREFS_STORAGE_KEY).toBe('he_notify_prefs_v1');
  });

  it('parseHm: валидные значения, trim, ведущий ноль, отсев мусора', () => {
    expect(parseHm('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseHm(' 7:05 ')).toEqual({ hour: 7, minute: 5 });
    expect(parseHm('22:00')).toEqual({ hour: 22, minute: 0 });
    expect(parseHm('00:00')).toEqual({ hour: 0, minute: 0 });
    expect(parseHm('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseHm('24:00')).toBeNull();
    expect(parseHm('22:60')).toBeNull();
    expect(parseHm('22:0')).toBeNull();
    expect(parseHm('abc')).toBeNull();
    expect(parseHm('')).toBeNull();
    expect(parseHm(null)).toBeNull();
    expect(parseHm(undefined)).toBeNull();
    expect(parseHm(22)).toBeNull();
  });

  it('formatHm: всегда HH:MM с ведущими нулями', () => {
    expect(formatHm({ hour: 7, minute: 5 })).toBe('07:05');
    expect(formatHm({ hour: 22, minute: 0 })).toBe('22:00');
    expect(formatHm({ hour: 0, minute: 0 })).toBe('00:00');
  });

  it('normalizeQuietTime: валидное как есть, битое → fallback (22:00 / 08:00)', () => {
    expect(normalizeQuietTime('23:15')).toBe('23:15');
    expect(normalizeQuietTime(' 7:05 ')).toBe('07:05');
    expect(normalizeQuietTime('99:99')).toBe(DEFAULT_QUIET_START);
    expect(normalizeQuietTime(undefined)).toBe(DEFAULT_QUIET_START);
    expect(normalizeQuietTime(undefined, DEFAULT_QUIET_END)).toBe(DEFAULT_QUIET_END);
    expect(normalizeQuietTime('битое', '21:30')).toBe('21:30');
  });
});

describe('quiet-hours: isQuietActive', () => {
  it('выключено/пусто/битые границы/пустой интервал → false', () => {
    expect(isQuietActive(null)).toBe(false);
    expect(isQuietActive(undefined)).toBe(false);
    expect(isQuietActive({})).toBe(false);
    expect(isQuietActive({ quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' })).toBe(false);
    expect(isQuietActive({ quietEnabled: true, quietStart: '99:99', quietEnd: '08:00' })).toBe(false);
    expect(isQuietActive({ quietEnabled: true, quietStart: '22:00', quietEnd: 'нет' })).toBe(false);
    expect(isQuietActive({ quietEnabled: true, quietStart: '22:00', quietEnd: '22:00' })).toBe(false);
  });

  it('включено с валидным непустым интервалом → true (в т.ч. без границ — дефолты)', () => {
    expect(isQuietActive(quiet)).toBe(true);
    expect(isQuietActive({ quietEnabled: true })).toBe(true);
    expect(isQuietActive({ quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' })).toBe(true);
  });
});

describe('quiet-hours: loadQuietHoursPrefs', () => {
  it('нет ключа → выключено, 22:00–08:00', () => {
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' });
  });

  it('валидный JSON → нормализованные значения', () => {
    localStorage.setItem(
      QUIET_PREFS_STORAGE_KEY,
      JSON.stringify({ quietEnabled: true, quietStart: '23:00', quietEnd: '7:30' }),
    );
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: true, quietStart: '23:00', quietEnd: '07:30' });
  });

  it('битый JSON / не объект / невалидные поля → безопасные дефолты', () => {
    localStorage.setItem(QUIET_PREFS_STORAGE_KEY, '{oops');
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' });

    localStorage.setItem(QUIET_PREFS_STORAGE_KEY, 'null');
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' });

    localStorage.setItem(
      QUIET_PREFS_STORAGE_KEY,
      JSON.stringify({ quietEnabled: 'true', quietStart: '25:00', quietEnd: 'мусор' }),
    );
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' });

    localStorage.setItem(
      QUIET_PREFS_STORAGE_KEY,
      JSON.stringify({ quietEnabled: true, quietStart: '99:99', quietEnd: '07:00' }),
    );
    expect(loadQuietHoursPrefs()).toEqual({ quietEnabled: true, quietStart: '22:00', quietEnd: '07:00' });
  });
});

describe('quiet-hours: shiftTimeOutOfQuietHours', () => {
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
    const day: QuietHoursPrefs = { quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' };
    const now = local(2026, 11, 15, 12, 0);
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 14, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 13, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 15, 0), day, now)).toBe(local(2026, 11, 15, 15, 0));
    expect(shiftTimeOutOfQuietHours(local(2026, 11, 15, 12, 59), day, now)).toBe(local(2026, 11, 15, 12, 59));
  });

  it('выключенные/невалидные/совпадающие границы — без переноса', () => {
    const now = local(2026, 11, 15, 12, 0);
    const at = local(2026, 11, 15, 23, 0);
    expect(shiftTimeOutOfQuietHours(at, { ...quiet, quietEnabled: false }, now)).toBe(at);
    expect(shiftTimeOutOfQuietHours(at, { quietEnabled: true, quietStart: '99:99', quietEnd: '08:00' }, now)).toBe(at);
    expect(shiftTimeOutOfQuietHours(at, { quietEnabled: true, quietStart: '22:00', quietEnd: '22:00' }, now)).toBe(at);
    expect(shiftTimeOutOfQuietHours(Number.NaN, quiet, now)).toBe(Number.NaN);
  });

  it('прошлое не планируется: сдвиг на будущее и календарное шагание суток', () => {
    const now = local(2026, 11, 15, 12, 0);
    const past = local(2026, 11, 14, 23, 0);
    const shifted = shiftTimeOutOfQuietHours(past, quiet, now);
    expect(shifted).toBeGreaterThan(now);
    expect(shifted).toBe(local(2026, 11, 16, 8, 0));

    // Конец тихих часов давно прошёл: шагаем календарными сутками (без дрейфа на DST),
    // сохраняя локальное время окончания 08:00.
    const farNow = local(2026, 2, 20, 12, 0);
    const farShifted = shiftTimeOutOfQuietHours(local(2026, 2, 1, 23, 0), quiet, farNow);
    expect(farShifted).toBe(local(2026, 2, 21, 8, 0));
    expect(new Date(farShifted).getHours()).toBe(8);
    expect(new Date(farShifted).getMinutes()).toBe(0);
  });
});

describe('quiet-hours: quietShiftNoResurrect', () => {
  it('будущий/сегодняшний конец тихих часов — перенос; прошедший — исходное время (без воскрешения)', () => {
    // 07:00 сегодня, сейчас 06:00 → естественный конец 08:00 ещё впереди.
    expect(quietShiftNoResurrect(local(2026, 11, 16, 7, 0), quiet, local(2026, 11, 16, 6, 0))).toBe(
      local(2026, 11, 16, 8, 0),
    );
    // 07:00 вчера, сейчас сегодня 06:00: естественный конец (вчера 08:00) прошёл → не воскрешаем.
    expect(quietShiftNoResurrect(local(2026, 11, 15, 7, 0), quiet, local(2026, 11, 16, 6, 0))).toBe(
      local(2026, 11, 15, 7, 0),
    );
    // 23:00 вчера, сейчас сегодня 09:00: естественный конец (сегодня 08:00) уже прошёл.
    expect(quietShiftNoResurrect(local(2026, 11, 15, 23, 0), quiet, local(2026, 11, 16, 9, 0))).toBe(
      local(2026, 11, 15, 23, 0),
    );
    // 23:00 сегодня, сейчас сегодня 12:00 → завтра 08:00.
    expect(quietShiftNoResurrect(local(2026, 11, 16, 23, 0), quiet, local(2026, 11, 16, 12, 0))).toBe(
      local(2026, 11, 17, 8, 0),
    );
  });

  it('выключено/невалидно/вне окна — без изменений', () => {
    const now = local(2026, 11, 16, 6, 0);
    const at = local(2026, 11, 16, 7, 0);
    expect(quietShiftNoResurrect(at, { ...quiet, quietEnabled: false }, now)).toBe(at);
    expect(quietShiftNoResurrect(at, null, now)).toBe(at);
    expect(quietShiftNoResurrect(at, { quietEnabled: true, quietStart: '22:00', quietEnd: '06:00' }, now)).toBe(at);
    expect(quietShiftNoResurrect(local(2026, 11, 16, 12, 0), quiet, now)).toBe(local(2026, 11, 16, 12, 0));
  });
});

describe('quiet-hours: shiftDailyTime', () => {
  it('07:00 → 08:00, 23:30 → 08:00, 12:00 и 08:00 без сдвига', () => {
    expect(shiftDailyTime(7, 0, quiet)).toEqual({ hour: 8, minute: 0, shifted: true });
    expect(shiftDailyTime(23, 30, quiet)).toEqual({ hour: 8, minute: 0, shifted: true });
    expect(shiftDailyTime(22, 0, quiet)).toEqual({ hour: 8, minute: 0, shifted: true });
    expect(shiftDailyTime(8, 0, quiet)).toEqual({ hour: 8, minute: 0, shifted: false });
    expect(shiftDailyTime(12, 0, quiet)).toEqual({ hour: 12, minute: 0, shifted: false });
  });

  it('дневное окно 13:00–15:00: 14:00 → 15:00, 15:00 без сдвига', () => {
    const day: QuietHoursPrefs = { quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' };
    expect(shiftDailyTime(14, 0, day)).toEqual({ hour: 15, minute: 0, shifted: true });
    expect(shiftDailyTime(15, 0, day)).toEqual({ hour: 15, minute: 0, shifted: false });
  });

  it('тихие часы выключены/пустые → значения не меняются, shifted: false', () => {
    expect(shiftDailyTime(23, 30, { ...quiet, quietEnabled: false })).toEqual({ hour: 23, minute: 30, shifted: false });
    expect(shiftDailyTime(7, 5, null)).toEqual({ hour: 7, minute: 5, shifted: false });
    expect(shiftDailyTime(7, 5, undefined)).toEqual({ hour: 7, minute: 5, shifted: false });
  });
});

describe('quiet-hours: shiftWeeklySlot (Capacitor 1=Вс…7=Сб)', () => {
  it('Вс 23:30 → Пн 08:00 (weekday 2)', () => {
    expect(shiftWeeklySlot(1, 23, 30, quiet)).toEqual({ weekday: 2, hour: 8, minute: 0, shifted: true });
  });

  it('Пн 07:00 → Пн 08:00 (тот же weekday 2)', () => {
    expect(shiftWeeklySlot(2, 7, 0, quiet)).toEqual({ weekday: 2, hour: 8, minute: 0, shifted: true });
  });

  it('Сб 23:59 → Вс 08:00 (weekday 7 → 1)', () => {
    expect(shiftWeeklySlot(7, 23, 59, quiet)).toEqual({ weekday: 1, hour: 8, minute: 0, shifted: true });
  });

  it('дневное окно 13:00–15:00: 14:00 → 15:00 тем же днём', () => {
    const day: QuietHoursPrefs = { quietEnabled: true, quietStart: '13:00', quietEnd: '15:00' };
    expect(shiftWeeklySlot(3, 14, 0, day)).toEqual({ weekday: 3, hour: 15, minute: 0, shifted: true });
    expect(shiftWeeklySlot(3, 15, 0, day)).toEqual({ weekday: 3, hour: 15, minute: 0, shifted: false });
  });

  it('выключено → без изменений; вне окна → shifted: false', () => {
    expect(shiftWeeklySlot(2, 9, 0, { ...quiet, quietEnabled: false })).toEqual({
      weekday: 2,
      hour: 9,
      minute: 0,
      shifted: false,
    });
    expect(shiftWeeklySlot(2, 12, 30, quiet)).toEqual({ weekday: 2, hour: 12, minute: 30, shifted: false });
    expect(shiftWeeklySlot(2, 8, 0, quiet)).toEqual({ weekday: 2, hour: 8, minute: 0, shifted: false });
  });

  it('валидация weekday/hour/minute: weekday вне 1..7 прижимается к 1..7', () => {
    expect(shiftWeeklySlot(0, 12, 0, quiet)).toEqual({ weekday: 1, hour: 12, minute: 0, shifted: false });
    expect(shiftWeeklySlot(99, 12, 0, quiet)).toEqual({ weekday: 7, hour: 12, minute: 0, shifted: false });
    expect(shiftWeeklySlot(Number.NaN, 12, 0, quiet)).toEqual({ weekday: 1, hour: 12, minute: 0, shifted: false });
    expect(shiftWeeklySlot(2, 7, 99, quiet)).toEqual({ weekday: 2, hour: 8, minute: 0, shifted: true });
    expect(shiftWeeklySlot(2, 99, 99, quiet)).toEqual({ weekday: 3, hour: 8, minute: 0, shifted: true });
  });
});

describe('quiet-hours: dedupeWeeklySlots', () => {
  it('Вс 23:30 и Пн 08:00 после сдвига сливаются → остаётся один (первый)', () => {
    const base = [
      { id: 1, weekday: 1, hour: 23, minute: 30 },
      { id: 2, weekday: 2, hour: 8, minute: 0 },
      { id: 3, weekday: 2, hour: 8, minute: 0 },
      { id: 4, weekday: 2, hour: 9, minute: 0 },
    ];
    const shifted = base.map((s) => {
      const t = shiftWeeklySlot(s.weekday, s.hour, s.minute, quiet);
      return { ...s, weekday: t.weekday, hour: t.hour, minute: t.minute };
    });
    const deduped = dedupeWeeklySlots(shifted);
    expect(deduped.map((x) => x.id)).toEqual([1, 4]);
  });

  it('пустой список и без коллизий — без изменений', () => {
    expect(dedupeWeeklySlots([])).toEqual([]);
    const items = [
      { weekday: 2, hour: 9, minute: 0 },
      { weekday: 3, hour: 9, minute: 0 },
    ];
    expect(dedupeWeeklySlots(items)).toEqual(items);
  });
});

describe('quiet-hours: formatLocalIsoSeconds', () => {
  it('локальный YYYY-MM-DDTHH:MM:SS с ведущими нулями', () => {
    expect(formatLocalIsoSeconds(new Date(2026, 0, 5, 7, 5, 9))).toBe('2026-01-05T07:05:09');
    expect(formatLocalIsoSeconds(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31T23:59:59');
  });

  it('невалидная дата → пустая строка', () => {
    expect(formatLocalIsoSeconds(new Date(Number.NaN))).toBe('');
  });
});
