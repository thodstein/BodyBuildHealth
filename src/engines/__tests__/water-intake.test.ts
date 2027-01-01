/**
 * water-intake.test.ts — чистая логика воды: серия дней достижения цели,
 * чтение he_water_log, слоты окна и ближайшее напоминание.
 */
import { describe, expect, it } from 'vitest';
import {
  WATER_LOG_STORAGE_KEY,
  WATER_REMINDER_DEFAULT,
  WATER_REMINDER_MAX_HOURS,
  WATER_REMINDER_MAX_SLOTS,
  WATER_REMINDER_MIN_HOURS,
  computeWaterStreak,
  nextWaterReminder,
  normalizeWaterEveryHours,
  normalizeWaterReminderSettings,
  readWaterLogDays,
  waterReminderSlots,
  type WaterReminderSettings,
} from '../water-intake.engine';

function settings(patch: Partial<WaterReminderSettings> = {}): WaterReminderSettings {
  return {
    ...WATER_REMINDER_DEFAULT,
    enabled: true,
    everyHours: 2,
    windowStart: '09:00',
    windowEnd: '21:00',
    ...patch,
  };
}

function memoryStorage(raw: string | null): Pick<Storage, 'getItem'> {
  return { getItem: (key: string) => (key === WATER_LOG_STORAGE_KEY ? raw : null) };
}

describe('computeWaterStreak — серия дней достижения цели', () => {
  const today = '2026-01-05';
  const target = 2500;

  it('пустые/битые данные и невалидная цель → нули', () => {
    expect(computeWaterStreak([], target, { today })).toEqual({ current: 0, best: 0 });
    expect(computeWaterStreak(null, target, { today })).toEqual({ current: 0, best: 0 });
    expect(computeWaterStreak(undefined, target, { today })).toEqual({ current: 0, best: 0 });
    expect(computeWaterStreak([{ date: '2026-01-05', ml: 3000 }], 0, { today })).toEqual({ current: 0, best: 0 });
    expect(computeWaterStreak([{ date: '2026-01-05', ml: 3000 }], -100, { today })).toEqual({ current: 0, best: 0 });
  });

  it('сегодня цель достигнута → сегодня входит в серию', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-03', ml: 2500 },
        { date: '2026-01-04', ml: 2600 },
        { date: '2026-01-05', ml: 3000 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 3, best: 3 });
  });

  it('сегодня цель не достигнута → серия считается до вчера и не рвётся', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-02', ml: 2500 },
        { date: '2026-01-03', ml: 2500 },
        { date: '2026-01-04', ml: 2500 },
        { date: '2026-01-05', ml: 500 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 3, best: 3 });
  });

  it('сегодня записи нет → серия также считается до вчера', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-03', ml: 2600 },
        { date: '2026-01-04', ml: 2500 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 2, best: 2 });
  });

  it('разрыв в середине рвёт current, но best помнит прошлую серию', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-01', ml: 3000 },
        { date: '2026-01-02', ml: 3000 },
        { date: '2026-01-03', ml: 3000 },
        { date: '2026-01-04', ml: 900 }, // разрыв
        { date: '2026-01-05', ml: 2600 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 1, best: 3 });
  });

  it('вчера не достигнута и сегодня не достигнута → current 0, best из истории', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-01', ml: 2600 },
        { date: '2026-01-02', ml: 2600 },
        { date: '2026-01-04', ml: 100 },
        { date: '2026-01-05', ml: 200 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 0, best: 2 });
  });

  it('будущие даты и битые записи игнорируются; дубли даты — максимум', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-01-03', ml: 1000 },
        { date: '2026-01-03', ml: 2700 },
        { date: '2026-01-04', ml: 2500 },
        { date: '2026-01-06', ml: 9000 },
        { date: 'не дата', ml: 9000 },
        { date: '2026-13-40', ml: 9000 },
      ],
      target,
      { today },
    );
    expect(res).toEqual({ current: 2, best: 2 });
  });

  it('переход через месяц/год и формат лога { date, amountMl }', () => {
    const res = computeWaterStreak(
      [
        { date: '2026-12-30', amountMl: 2600 },
        { date: '2026-12-31', amountMl: 2600 },
        { date: '2027-01-01', amountMl: 2600 },
        { date: '2027-01-02', amountMl: 700 },
      ],
      2500,
      { today: '2027-01-02' },
    );
    expect(res).toEqual({ current: 3, best: 3 });
  });

  it('без opts.today использует локальную дату', () => {
    const res = computeWaterStreak([{ date: '2000-01-01', ml: 5000 }], 2500);
    expect(res).toEqual({ current: 0, best: 1 });
  });
});

describe('readWaterLogDays — чтение he_water_log', () => {
  it('массив { date, amountMl } → отсортированные дни { date, ml }', () => {
    const raw = JSON.stringify([
      { date: '2026-01-05', amountMl: 1500 },
      { date: '2026-01-03', amountMl: 2500 },
      { date: 'битая', amountMl: 2500 },
      { date: '2026-01-04', amountMl: -50 },
    ]);
    expect(readWaterLogDays(memoryStorage(raw))).toEqual([
      { date: '2026-01-03', ml: 2500 },
      { date: '2026-01-05', ml: 1500 },
    ]);
  });

  it('legacy-одиночка и карта дат читаются без потерь', () => {
    expect(readWaterLogDays(memoryStorage(JSON.stringify({ date: '2026-01-05', amountMl: 900 })))).toEqual([
      { date: '2026-01-05', ml: 900 },
    ]);
    expect(readWaterLogDays(memoryStorage(JSON.stringify({ '2026-01-04': 2100, '2026-01-05': 800 })))).toEqual([
      { date: '2026-01-04', ml: 2100 },
      { date: '2026-01-05', ml: 800 },
    ]);
  });

  it('битый JSON/пусто/нет хранилища → []', () => {
    expect(readWaterLogDays(memoryStorage('{не json'))).toEqual([]);
    expect(readWaterLogDays(memoryStorage(null))).toEqual([]);
    expect(readWaterLogDays(null)).toEqual([]);
  });
});

describe('normalizeWaterReminderSettings и clamp интервала', () => {
  it('дефолты и клэмп N в 1..6', () => {
    expect(normalizeWaterReminderSettings(undefined)).toEqual(WATER_REMINDER_DEFAULT);
    expect(normalizeWaterEveryHours(0)).toBe(WATER_REMINDER_MIN_HOURS);
    expect(normalizeWaterEveryHours(-5)).toBe(WATER_REMINDER_MIN_HOURS);
    expect(normalizeWaterEveryHours(99)).toBe(WATER_REMINDER_MAX_HOURS);
    expect(normalizeWaterEveryHours(NaN)).toBe(WATER_REMINDER_DEFAULT.everyHours);
    expect(normalizeWaterEveryHours(2.6)).toBe(3);
  });

  it('битые времена окна → дефолты, валидные нормализуются с ведущими нулями', () => {
    const norm = normalizeWaterReminderSettings({
      enabled: true,
      everyHours: 4,
      windowStart: '7:5',
      windowEnd: '25:00',
    });
    expect(norm).toEqual({
      enabled: true,
      everyHours: 4,
      windowStart: '09:00',
      windowEnd: '21:00',
    });
    expect(
      normalizeWaterReminderSettings({ enabled: true, everyHours: 3, windowStart: '8:00', windowEnd: '20:30' }),
    ).toEqual({ enabled: true, everyHours: 3, windowStart: '08:00', windowEnd: '20:30' });
  });
});

describe('waterReminderSlots — слоты окна', () => {
  const date = new Date(2026, 0, 5, 12, 0, 0);

  it('выключено/битое окно/невалидная дата → []', () => {
    expect(waterReminderSlots({ ...settings(), enabled: false }, date)).toEqual([]);
    expect(waterReminderSlots(null, date)).toEqual([]);
    expect(waterReminderSlots(settings({ windowStart: '09:00', windowEnd: '09:00' }), date)).toEqual([]);
    expect(waterReminderSlots(settings(), new Date('не дата'))).toEqual([]);
  });

  it('09:00–21:00 каждые 2 ч → 09,11,13,15,17,19,21 включительно', () => {
    const slots = waterReminderSlots(settings(), date);
    expect(slots.map((s) => s.time)).toEqual(['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00']);
    expect(slots.every((s) => s.date === '2026-01-05')).toBe(true);
    expect(slots[0].at.getTime()).toBe(new Date(2026, 0, 5, 9, 0, 0, 0).getTime());
    expect(slots[6].at.getTime()).toBe(new Date(2026, 0, 5, 21, 0, 0, 0).getTime());
  });

  it('шаг клэмпится 1..6, не более 24 слотов', () => {
    expect(waterReminderSlots(settings({ everyHours: 0 }), date).map((s) => s.time)).toEqual([
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
      '19:00',
      '20:00',
      '21:00',
    ]);
    expect(waterReminderSlots(settings({ everyHours: 99 }), date).map((s) => s.time)).toEqual([
      '09:00',
      '15:00',
      '21:00',
    ]);
    const fullDay = waterReminderSlots(settings({ everyHours: 1, windowStart: '00:00', windowEnd: '23:59' }), date);
    expect(fullDay).toHaveLength(WATER_REMINDER_MAX_SLOTS);
    expect(fullDay[0].time).toBe('00:00');
    expect(fullDay[WATER_REMINDER_MAX_SLOTS - 1].time).toBe('23:00');
  });

  it('принимает строку YYYY-MM-DD', () => {
    const slots = waterReminderSlots(
      settings({ everyHours: 6, windowStart: '08:00', windowEnd: '20:00' }),
      '2026-01-05',
    );
    expect(slots.map((s) => s.time)).toEqual(['08:00', '14:00', '20:00']);
    expect(slots.every((s) => s.date === '2026-01-05')).toBe(true);
  });

  it('окно через полночь: вечерние слоты сегодня, ночные — со следующей датой', () => {
    const slots = waterReminderSlots(settings({ everyHours: 2, windowStart: '22:00', windowEnd: '06:00' }), date);
    expect(slots.map((s) => `${s.date} ${s.time}`)).toEqual([
      '2026-01-05 22:00',
      '2026-01-06 00:00',
      '2026-01-06 02:00',
      '2026-01-06 04:00',
      '2026-01-06 06:00',
    ]);
  });
});

describe('nextWaterReminder — ближайшее срабатывание', () => {
  it('выключено → null', () => {
    expect(nextWaterReminder({ ...settings(), enabled: false }, new Date(2026, 0, 5, 8, 0, 0))).toBeNull();
    expect(nextWaterReminder(null, new Date(2026, 0, 5, 8, 0, 0))).toBeNull();
  });

  it('до первого слота, ровно в слот и между слотами', () => {
    const s = settings();
    const before = nextWaterReminder(s, new Date(2026, 0, 5, 8, 0, 0));
    expect(before?.date).toBe('2026-01-05');
    expect(before?.time).toBe('09:00');

    // Ровно в 09:00 слот уже наступил — следующий 11:00.
    const exact = nextWaterReminder(s, new Date(2026, 0, 5, 9, 0, 0));
    expect(exact?.time).toBe('11:00');

    const between = nextWaterReminder(s, new Date(2026, 0, 5, 20, 59, 0));
    expect(between?.time).toBe('21:00');
  });

  it('после последнего слота → завтра первый слот', () => {
    const s = settings();
    expect(nextWaterReminder(s, new Date(2026, 0, 5, 21, 0, 0))).toMatchObject({
      date: '2026-01-06',
      time: '09:00',
    });
    expect(nextWaterReminder(s, new Date(2026, 0, 5, 23, 30, 0))).toMatchObject({
      date: '2026-01-06',
      time: '09:00',
    });
    // Переход через месяц/год.
    expect(nextWaterReminder(s, new Date(2026, 11, 31, 22, 0, 0))).toMatchObject({
      date: '2027-01-01',
      time: '09:00',
    });
  });

  it('окно через полночь: после 23:00 → 00:00 следующего дня; в 01:00 → 02:00 того же дня', () => {
    const s = settings({ everyHours: 2, windowStart: '22:00', windowEnd: '06:00' });
    const late = nextWaterReminder(s, new Date(2026, 0, 5, 23, 0, 0));
    expect(late).toMatchObject({ date: '2026-01-06', time: '00:00' });
    expect(late?.at.getTime()).toBe(new Date(2026, 0, 6, 0, 0, 0, 0).getTime());

    const early = nextWaterReminder(s, new Date(2026, 0, 6, 1, 0, 0));
    expect(early).toMatchObject({ date: '2026-01-06', time: '02:00' });
    expect(early?.at.getTime()).toBe(new Date(2026, 0, 6, 2, 0, 0, 0).getTime());
  });
});
