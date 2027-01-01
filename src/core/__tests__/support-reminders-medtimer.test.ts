/**
 * support-reminders-medtimer.test.ts — волна 28 / D-01: medTimer-расширение
 * напоминаний БАД (остаток/срок годности, выходной режим, окно-интервал,
 * snooze, симулятор расписания) + обратная совместимость старых настроек.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  SUP_EXPIRY_WARN_DAYS,
  SUP_REMINDER_KEY,
  SUP_REMINDER_STATE_KEY,
  SUP_SNOOZE_MAX_MINUTES,
  SUP_SNOOZE_MIN_MINUTES,
  SUP_WEEKEND_DEFAULT_DAYS,
  SUP_WINDOW_MAX_HOURS,
  SUP_WINDOW_MAX_SLOTS,
  SUP_WINDOW_MIN_HOURS,
  SUPPORT_REMINDER_IDS,
  SUPPORT_WINDOW_REMINDER_IDS,
  applyWeekendShift,
  buildSupportWebPushJobs,
  clampSnoozeMinutes,
  clampWindowHours,
  expirationScheduling,
  loadSupReminderSettings,
  missedSupportReminders,
  needsRefill,
  nextSupportReminderFire,
  normalizeSupExpiryDate,
  normalizeSupRefill,
  normalizeWeekendDays,
  saveSupReminderSettingsChecked,
  snoozeUntil,
  supportReminderSlotItems,
  windowedSlots,
  type SupReminderSettings,
} from '../support-reminders';
import { SchedulingSimulator, runSchedulingSimulation, type SimulatedFiring } from '../support-reminder-simulator';

const baseSettings: SupReminderSettings = {
  enabled: true,
  time: '08:00',
  smartEnabled: false,
  smartTime: '08:00',
};

const weekendSettings: SupReminderSettings = {
  ...baseSettings,
  weekendDays: [0, 6],
  weekendStart: '08:00',
  weekendEnd: '10:00',
};

const windowSettings: SupReminderSettings = {
  ...baseSettings,
  windowStart: '08:00',
  windowEnd: '20:00',
  windowEveryHours: 6,
};

function hmOf(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('applyWeekendShift: выходное окно [weekendStart, weekendEnd)', () => {
  it('без настроек / пустые / битые значения — дата не меняется и не мутируется', () => {
    const src = new Date(2026, 11, 26, 9, 0, 0); // Sat
    const same = applyWeekendShift(src, baseSettings);
    expect(same.getTime()).toBe(src.getTime());
    expect(same).not.toBe(src);
    expect(applyWeekendShift(src, { ...baseSettings, weekendDays: [] }).getTime()).toBe(src.getTime());
    expect(applyWeekendShift(src, { ...baseSettings, weekendDays: [0, 6] }).getTime()).toBe(src.getTime()); // нет окна
    expect(
      applyWeekendShift(src, {
        ...baseSettings,
        weekendDays: [0, 6],
        weekendStart: '8:00',
        weekendEnd: '10:00',
      }).getTime(),
    ).toBe(src.getTime());
    expect(
      applyWeekendShift(src, {
        ...baseSettings,
        weekendDays: [0, 6],
        weekendStart: '09:00',
        weekendEnd: '09:00',
      }).getTime(),
    ).toBe(src.getTime());
    expect(applyWeekendShift(new Date(NaN), weekendSettings).getTime()).toBeNaN();
  });

  it('день окна: [start, end) → конец окна; границы и обычный день не сдвигаются', () => {
    const sat = (h: number, m: number) => new Date(2026, 11, 26, h, m, 0);
    // до окна и ровно в конце — без сдвига
    expect(applyWeekendShift(sat(7, 59), weekendSettings).getTime()).toBe(sat(7, 59).getTime());
    expect(applyWeekendShift(sat(10, 0), weekendSettings).getTime()).toBe(sat(10, 0).getTime());
    expect(applyWeekendShift(sat(10, 1), weekendSettings).getTime()).toBe(sat(10, 1).getTime());
    // внутри окна — на конец
    expect(applyWeekendShift(sat(8, 0), weekendSettings).getTime()).toBe(sat(10, 0).getTime());
    expect(applyWeekendShift(sat(9, 59), weekendSettings).getTime()).toBe(sat(10, 0).getTime());
    // пятница (не выходной день) — без сдвига
    const fri = new Date(2026, 11, 25, 8, 30, 0);
    expect(applyWeekendShift(fri, weekendSettings).getTime()).toBe(fri.getTime());
    // воскресенье — тоже переносится
    const sun = new Date(2026, 11, 27, 8, 30, 0);
    expect(applyWeekendShift(sun, weekendSettings).getTime()).toBe(new Date(2026, 11, 27, 10, 0, 0).getTime());
    // входная дата не мутирована
    expect(sat(8, 30).getHours()).toBe(8);
  });

  it('выбран только один день недели (0 = Вс)', () => {
    const onlySun: SupReminderSettings = { ...weekendSettings, weekendDays: [0] };
    const sat = new Date(2026, 11, 26, 9, 0, 0);
    expect(applyWeekendShift(sat, onlySun).getTime()).toBe(sat.getTime());
    const sun = new Date(2026, 11, 27, 9, 0, 0);
    expect(applyWeekendShift(sun, onlySun).getTime()).toBe(new Date(2026, 11, 27, 10, 0, 0).getTime());
  });

  it('окно через полночь [22:00, 10:00): вечер → следующий день 10:00, утро → этот же день', () => {
    const overnight: SupReminderSettings = {
      ...baseSettings,
      weekendDays: [0, 6],
      weekendStart: '22:00',
      weekendEnd: '10:00',
    };
    // суббота 23:30 → воскресенье 10:00
    const satLate = new Date(2026, 11, 26, 23, 30, 0);
    const shiftedLate = applyWeekendShift(satLate, overnight);
    expect(dateKey(shiftedLate)).toBe('2026-12-27');
    expect(hmOf(shiftedLate)).toBe('10:00');
    // воскресенье 06:00 → воскресенье 10:00 (тот же день)
    const sunEarly = new Date(2026, 11, 27, 6, 0, 0);
    const shiftedEarly = applyWeekendShift(sunEarly, overnight);
    expect(dateKey(shiftedEarly)).toBe('2026-12-27');
    expect(hmOf(shiftedEarly)).toBe('10:00');
    // ровно 22:00 — уже в окне; 21:59 и 10:00 — нет
    expect(dateKey(applyWeekendShift(new Date(2026, 11, 26, 22, 0, 0), overnight))).toBe('2026-12-27');
    expect(applyWeekendShift(new Date(2026, 11, 26, 21, 59, 0), overnight).getHours()).toBe(21);
    expect(applyWeekendShift(new Date(2026, 11, 27, 10, 0, 0), overnight).getHours()).toBe(10);
  });
});

describe('needsRefill: порог «заканчивается»', () => {
  it('объект остатка: amount <= threshold, порог >= 0', () => {
    expect(needsRefill({ amount: 10, threshold: 5 })).toBe(false);
    expect(needsRefill({ amount: 6, threshold: 5 })).toBe(false);
    expect(needsRefill({ amount: 5, threshold: 5 })).toBe(true);
    expect(needsRefill({ amount: 4, threshold: 5 })).toBe(true);
    expect(needsRefill({ amount: 0, threshold: 0 })).toBe(true);
    expect(needsRefill({ amount: 1, threshold: 0 })).toBe(false);
    // отрицательный порог клэмпится к 0
    expect(needsRefill({ amount: 1, threshold: -5 })).toBe(false);
    expect(needsRefill({ amount: 0, threshold: -5 })).toBe(true);
    // порог не указан → 0
    expect(needsRefill({ amount: 0 })).toBe(true);
    expect(needsRefill({ amount: 2 })).toBe(false);
  });

  it('число = остаток без порога; мусор → false', () => {
    expect(needsRefill(0)).toBe(true);
    expect(needsRefill(-1)).toBe(true);
    expect(needsRefill(1)).toBe(false);
    expect(needsRefill(Number.NaN)).toBe(false);
    expect(needsRefill(null)).toBe(false);
    expect(needsRefill(undefined)).toBe(false);
    expect(needsRefill('5')).toBe(false);
    expect(needsRefill({ amount: Number.NaN, threshold: 5 })).toBe(false);
    expect(needsRefill({ amount: 3, threshold: Number.NaN })).toBe(false); // битый порог → 0, 3 > 0
    expect(needsRefill({ amount: 0, threshold: Number.NaN })).toBe(true);
  });
});

describe('windowedSlots: слоты окна-интервала', () => {
  const refDay = new Date(2026, 11, 21, 0, 0, 0); // Mon

  it('дневное окно: шаг 4ч и 6ч, конец включается при точном попадании', () => {
    const slots4 = windowedSlots(
      { ...baseSettings, windowStart: '08:00', windowEnd: '20:00', windowEveryHours: 4 },
      refDay,
    );
    expect(slots4.map(hmOf)).toEqual(['08:00', '12:00', '16:00', '20:00']);
    expect(slots4.every((d) => dateKey(d) === '2026-12-21')).toBe(true);

    const slots5 = windowedSlots(
      { ...baseSettings, windowStart: '08:00', windowEnd: '20:00', windowEveryHours: 5 },
      refDay,
    );
    expect(slots5.map(hmOf)).toEqual(['08:00', '13:00', '18:00']);

    const slots6 = windowedSlots(windowSettings, refDay);
    expect(slots6.map(hmOf)).toEqual(['08:00', '14:00', '20:00']);
    expect(slots6.map((d) => [d.getHours(), d.getMinutes()])).toEqual([
      [8, 0],
      [14, 0],
      [20, 0],
    ]);
  });

  it('окно через полночь: слоты после полуночи получают +1 день', () => {
    const overnight: SupReminderSettings = {
      ...baseSettings,
      windowStart: '22:00',
      windowEnd: '06:00',
      windowEveryHours: 4,
    };
    const slots = windowedSlots(overnight, refDay);
    expect(slots.map(hmOf)).toEqual(['22:00', '02:00', '06:00']);
    expect(slots.map(dateKey)).toEqual(['2026-12-21', '2026-12-22', '2026-12-22']);
  });

  it('клэмпы: 0 → 1 ч, 99 → 24 ч; пусто/равные границы/битая дата → []', () => {
    const every0 = windowedSlots(
      { ...baseSettings, windowStart: '08:00', windowEnd: '20:00', windowEveryHours: 0 },
      refDay,
    );
    expect(every0.length).toBe(13); // 08:00..20:00 каждый час
    expect(every0[0].getHours()).toBe(8);
    expect(every0[every0.length - 1].getHours()).toBe(20);
    expect(every0.length).toBeLessThanOrEqual(SUP_WINDOW_MAX_SLOTS);

    const every99 = windowedSlots(
      { ...baseSettings, windowStart: '08:00', windowEnd: '20:00', windowEveryHours: 99 },
      refDay,
    );
    expect(every99.map(hmOf)).toEqual(['08:00']); // шаг 24 ч > 12 ч окна

    expect(
      windowedSlots({ ...baseSettings, windowStart: '08:00', windowEnd: '08:00', windowEveryHours: 4 }, refDay),
    ).toEqual([]);
    expect(windowedSlots({ ...baseSettings, windowStart: '08:00', windowEnd: '20:00' }, refDay)).toEqual([]);
    expect(
      windowedSlots({ ...baseSettings, windowStart: '08:00', windowEnd: '20:00', windowEveryHours: 4 }, new Date(NaN)),
    ).toEqual([]);
    expect(clampWindowHours(0)).toBe(SUP_WINDOW_MIN_HOURS);
    expect(clampWindowHours(-3)).toBe(SUP_WINDOW_MIN_HOURS);
    expect(clampWindowHours(99)).toBe(SUP_WINDOW_MAX_HOURS);
    expect(clampWindowHours(Number.NaN)).toBeUndefined();
  });
});

describe('expirationScheduling: срок годности', () => {
  it('пусто/битая дата → none', () => {
    const none = expirationScheduling(baseSettings, new Date(2026, 11, 21, 12, 0, 0));
    expect(none).toEqual({ status: 'none', expiresAt: null, daysLeft: null, warnAt: null, message: null });
    const bad = expirationScheduling({ ...baseSettings, expiresAt: '2026-02-30' }, new Date(2026, 11, 21, 12, 0, 0));
    expect(bad.status).toBe('none');
    expect(normalizeSupExpiryDate('2026-12-21T10:00:00')).toBe('2026-12-21');
    expect(normalizeSupExpiryDate('2026-13-01')).toBeUndefined();
  });

  it('ok / expiring / expired по календарным дням и границе warnDays', () => {
    const now = new Date(2026, 11, 21, 15, 30, 0);
    // 10 дней — ok
    const ok = expirationScheduling({ ...baseSettings, expiresAt: '2026-12-31' }, now);
    expect(ok.status).toBe('ok');
    expect(ok.daysLeft).toBe(10);
    expect(ok.message).toBeNull();
    expect(ok.warnAt?.getTime()).toBe(new Date(2026, 11, 24, 0, 0, 0).getTime());
    expect(SUP_EXPIRY_WARN_DAYS).toBe(7);

    // ровно 7 дней — уже expiring
    const edge = expirationScheduling({ ...baseSettings, expiresAt: '2026-12-28' }, now);
    expect(edge.status).toBe('expiring');
    expect(edge.daysLeft).toBe(7);
    expect(edge.message).toContain('истекает');
    expect(edge.message).toContain('2026-12-28');
    expect(edge.warnAt?.getTime()).toBe(new Date(2026, 11, 21, 0, 0, 0).getTime());

    // сегодня — «истекает сегодня»
    const today = expirationScheduling({ ...baseSettings, expiresAt: '2026-12-21' }, now);
    expect(today.status).toBe('expiring');
    expect(today.daysLeft).toBe(0);
    expect(today.message).toBe('Срок годности истекает сегодня: 2026-12-21');

    // вчера — истёк
    const expired = expirationScheduling({ ...baseSettings, expiresAt: '2026-12-20' }, now);
    expect(expired.status).toBe('expired');
    expect(expired.daysLeft).toBe(-1);
    expect(expired.message).toBe('Срок годности истёк: 2026-12-20');
  });

  it('warnDays: 0 — предупреждать только в день истечения; отрицательный → 0', () => {
    const now = new Date(2026, 11, 21, 0, 0, 0);
    expect(expirationScheduling({ ...baseSettings, expiresAt: '2026-12-22' }, now, 0).status).toBe('ok');
    expect(expirationScheduling({ ...baseSettings, expiresAt: '2026-12-21' }, now, 0).status).toBe('expiring');
    expect(expirationScheduling({ ...baseSettings, expiresAt: '2026-12-22' }, now, -5).status).toBe('ok');
    // локальная полночь: 23:59 того же дня — всё ещё «сегодня»
    expect(
      expirationScheduling({ ...baseSettings, expiresAt: '2026-12-22' }, new Date(2026, 11, 21, 23, 59, 59)).daysLeft,
    ).toBe(1);
  });
});

describe('snoozeUntil: отложить на N минут (клэмп 1–240)', () => {
  it('прибавляет минуты, клэмпит и не мутирует вход', () => {
    const now = new Date(2026, 11, 21, 8, 0, 0);
    expect(snoozeUntil(now, 15).getTime()).toBe(new Date(2026, 11, 21, 8, 15, 0).getTime());
    expect(snoozeUntil(now, 0).getTime()).toBe(new Date(2026, 11, 21, 8, 1, 0).getTime());
    expect(snoozeUntil(now, -10).getTime()).toBe(new Date(2026, 11, 21, 8, 1, 0).getTime());
    expect(snoozeUntil(now, 999).getTime()).toBe(new Date(2026, 11, 21, 12, 0, 0).getTime());
    expect(snoozeUntil(now, Number.NaN).getTime()).toBe(new Date(2026, 11, 21, 8, 1, 0).getTime());
    expect(now.getTime()).toBe(new Date(2026, 11, 21, 8, 0, 0).getTime());
    expect(snoozeUntil(new Date(NaN), 10).getTime()).toBeNaN();
    expect(clampSnoozeMinutes(0)).toBe(SUP_SNOOZE_MIN_MINUTES);
    expect(clampSnoozeMinutes(999)).toBe(SUP_SNOOZE_MAX_MINUTES);
    expect(clampSnoozeMinutes(undefined)).toBeUndefined();
  });
});

describe('nextSupportReminderFire: ближайшее срабатывание с выходным сдвигом', () => {
  it('без выходных настроек — как nextSupReminderDate; с окном — перенос на конец', () => {
    // Пятница 09:00, слот 08:00: без выходных → суббота 08:00
    const fri0900 = new Date(2026, 11, 25, 9, 0, 0);
    expect(nextSupportReminderFire(baseSettings, '08:00', fri0900)?.getTime()).toBe(
      new Date(2026, 11, 26, 8, 0, 0).getTime(),
    );
    // с выходным окном [08:00,10:00) суббота 08:00 → 10:00
    expect(nextSupportReminderFire(weekendSettings, '08:00', fri0900)?.getTime()).toBe(
      new Date(2026, 11, 26, 10, 0, 0).getTime(),
    );
    // суббота 09:30 → сегодня 10:00
    expect(nextSupportReminderFire(weekendSettings, '08:00', new Date(2026, 11, 26, 9, 30, 0))?.getTime()).toBe(
      new Date(2026, 11, 26, 10, 0, 0).getTime(),
    );
    // ровно в момент срабатывания (10:00) — уже следующее (воскресенье 10:00)
    expect(nextSupportReminderFire(weekendSettings, '08:00', new Date(2026, 11, 26, 10, 0, 0))?.getTime()).toBe(
      new Date(2026, 11, 27, 10, 0, 0).getTime(),
    );
    // воскресенье 10:30 → понедельник 08:00
    expect(nextSupportReminderFire(weekendSettings, '08:00', new Date(2026, 11, 27, 10, 30, 0))?.getTime()).toBe(
      new Date(2026, 11, 28, 8, 0, 0).getTime(),
    );
    expect(nextSupportReminderFire(weekendSettings, '25:00', fri0900)).toBeNull();
  });
});

describe('настройки: обратная совместимость и нормализация medTimer-полей', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('старые настройки читаются/пишутся ровно как раньше (без новых ключей)', () => {
    const old = { enabled: true, time: '08:00', smartEnabled: true, smartTime: '20:30' };
    expect(saveSupReminderSettingsChecked(old)).toBe(true);
    const loaded = loadSupReminderSettings();
    expect(loaded).toEqual(old);
    expect(Object.keys(loaded).sort()).toEqual(['enabled', 'smartEnabled', 'smartTime', 'time']);
    expect(SUP_REMINDER_KEY).toBe('he_sup_reminder_v1');
    expect(SUP_REMINDER_STATE_KEY).toBe('he_sup_reminder_state_v1');
    expect(SUPPORT_REMINDER_IDS).toEqual([43000, 43001, 43002, 43003, 43004, 43005]);
  });

  it('расширенные настройки сохраняются и читаются без потерь', () => {
    const ext: SupReminderSettings = {
      enabled: true,
      time: '09:15',
      smartEnabled: true,
      smartTime: '21:00',
      slotReminders: { morning: '07:30' },
      refill: { amount: 12, threshold: 5, unit: 'таб.' },
      expiresAt: '2027-01-15',
      weekendDays: [0, 6],
      weekendStart: '08:00',
      weekendEnd: '10:00',
      windowStart: '08:00',
      windowEnd: '20:00',
      windowEveryHours: 6,
      snoozeMinutes: 15,
    };
    expect(saveSupReminderSettingsChecked(ext)).toBe(true);
    expect(loadSupReminderSettings()).toEqual(ext);
  });

  it('клэмпы и отбрасывание битых значений при чтении', () => {
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({
        enabled: true,
        time: '08:00',
        smartEnabled: false,
        smartTime: '08:00',
        refill: { amount: -4, threshold: -2, unit: '  таб  ' },
        expiresAt: '2026-02-30',
        weekendDays: [6, 'x', 0, 6, 9, -1, 1.5],
        weekendStart: '08:00',
        weekendEnd: '10:00',
        windowStart: '08:00',
        windowEnd: '08:00',
        windowEveryHours: 99,
        snoozeMinutes: 999,
      }),
    );
    const loaded = loadSupReminderSettings();
    expect(loaded.refill).toEqual({ amount: 0, threshold: 0, unit: 'таб' });
    expect(loaded.expiresAt).toBeUndefined();
    expect(loaded.weekendDays).toEqual([0, 6]);
    expect(loaded.windowStart).toBeUndefined(); // end == start → окно отброшено
    expect(loaded.windowEnd).toBeUndefined();
    expect(loaded.windowEveryHours).toBeUndefined();
    expect(loaded.snoozeMinutes).toBe(SUP_SNOOZE_MAX_MINUTES);

    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({
        enabled: true,
        time: '08:00',
        smartEnabled: false,
        smartTime: '08:00',
        expiresAt: '2026-12-21T10:00:00',
        weekendDays: [6, 0],
        weekendStart: '8:00', // нестрогий формат → всё выходное окно отброшено
        weekendEnd: '10:00',
        windowStart: '22:00',
        windowEnd: '06:00',
        windowEveryHours: 0, // клэмп к 1
        snoozeMinutes: 0, // клэмп к 1
      }),
    );
    const loaded2 = loadSupReminderSettings();
    expect(loaded2.expiresAt).toBe('2026-12-21');
    expect(loaded2.weekendDays).toBeUndefined();
    expect(loaded2.weekendStart).toBeUndefined();
    expect(loaded2.windowStart).toBe('22:00');
    expect(loaded2.windowEveryHours).toBe(SUP_WINDOW_MIN_HOURS);
    expect(loaded2.snoozeMinutes).toBe(SUP_SNOOZE_MIN_MINUTES);

    // битый refill и битый JSON
    expect(normalizeSupRefill({ amount: 'x' })).toBeUndefined();
    expect(normalizeSupRefill(null)).toBeUndefined();
    expect(normalizeWeekendDays([])).toBeUndefined();
    localStorage.setItem('he_sup_reminder_v1', '{oops');
    expect(loadSupReminderSettings()).toEqual({
      enabled: false,
      time: '08:00',
      smartEnabled: false,
      smartTime: '08:00',
    });
  });
});

describe('интеграция в планирование: окно-интервал и выходной сдвиг', () => {
  it('без новых настроек — ровно прежние слоты (id 43000) и прежние web-push ключи', () => {
    const slots = supportReminderSlotItems({ ...baseSettings, smartEnabled: true, smartTime: '20:30' });
    expect(slots.map((s) => [s.id, s.channel, s.time])).toEqual([
      [43000, 'primary', '08:00'],
      [43001, 'smart', '20:30'],
    ]);
    // Битые/частичные новые поля не включают новые режимы
    const partial: SupReminderSettings = {
      ...baseSettings,
      windowStart: '08:00',
      weekendStart: '08:00',
      weekendEnd: '10:00',
      weekendDays: [],
    };
    expect(supportReminderSlotItems(partial).map((s) => [s.id, s.time])).toEqual([[43000, '08:00']]);
  });

  it('окно-интервал раскладывает primary на слоты 43010..43057 (канал primary)', () => {
    const slots = supportReminderSlotItems(windowSettings);
    expect(slots.map((s) => [s.id, s.channel, s.time])).toEqual([
      [43010, 'primary', '08:00'],
      [43011, 'primary', '14:00'],
      [43012, 'primary', '20:00'],
    ]);
    expect(slots.every((s) => s.body === 'Пора принять БАДы!')).toBe(true);
    expect(slots.every((s) => s.title === 'BodyBuildHealth')).toBe(true);
    expect(slots.some((s) => s.id === 43000)).toBe(false);
    expect(SUPPORT_WINDOW_REMINDER_IDS[0]).toBe(43010);
    expect(SUPPORT_WINDOW_REMINDER_IDS.length).toBe(SUP_WINDOW_MAX_SLOTS);
    // выключенные напоминания — без слотов окна
    expect(supportReminderSlotItems({ ...windowSettings, enabled: false })).toEqual([]);
  });

  it('buildSupportWebPushJobs: выходной сдвиг 08:00 → 10:00 в сб/вс, ключи по фактическому времени', () => {
    const now = new Date(2026, 11, 25, 6, 0, 0); // Пт 25.12.2026 06:00
    const jobs = buildSupportWebPushJobs({ ...windowSettings, ...weekendSettings }, now.getTime(), 3);
    expect(jobs.map((j) => j.key)).toEqual([
      'support:primary:2026-12-25:08:00',
      'support:primary:2026-12-25:14:00',
      'support:primary:2026-12-25:20:00',
      'support:primary:2026-12-26:10:00',
      'support:primary:2026-12-26:14:00',
      'support:primary:2026-12-26:20:00',
      'support:primary:2026-12-27:10:00',
      'support:primary:2026-12-27:14:00',
      'support:primary:2026-12-27:20:00',
    ]);
    expect(jobs.length).toBe(9);
    expect(jobs[3].atMs).toBe(new Date(2026, 11, 26, 10, 0, 0).getTime());
    expect(jobs.every((j) => j.atMs > now.getTime())).toBe(true);
  });

  it('buildSupportWebPushJobs: совпавшие после сдвига слоты дедуплицируются по ключу', () => {
    // Суббота 06:00, окно 08–20 каждые 2 ч, выходное окно 08–11: 08:00 и 10:00 → 11:00
    const dedupe: SupReminderSettings = {
      ...baseSettings,
      windowStart: '08:00',
      windowEnd: '20:00',
      windowEveryHours: 2,
      weekendDays: [6],
      weekendStart: '08:00',
      weekendEnd: '11:00',
    };
    const now = new Date(2026, 11, 26, 6, 0, 0);
    const jobs = buildSupportWebPushJobs(dedupe, now.getTime(), 1);
    expect(jobs.map((j) => j.key)).toEqual([
      'support:primary:2026-12-26:11:00',
      'support:primary:2026-12-26:12:00',
      'support:primary:2026-12-26:14:00',
      'support:primary:2026-12-26:16:00',
      'support:primary:2026-12-26:18:00',
      'support:primary:2026-12-26:20:00',
    ]);
    expect(new Set(jobs.map((j) => j.key)).size).toBe(jobs.length);
  });

  it('missedSupportReminders: в выходном окне напоминание наступает в конец окна', () => {
    expect(missedSupportReminders(weekendSettings, {}, new Date(2026, 11, 26, 9, 0, 0))).toEqual([]);
    expect(missedSupportReminders(weekendSettings, {}, new Date(2026, 11, 26, 10, 0, 0))).toEqual([
      { channel: 'primary', time: '10:00' },
    ]);
    // пятница — обычное время
    expect(missedSupportReminders(weekendSettings, {}, new Date(2026, 11, 25, 9, 0, 0))).toEqual([
      { channel: 'primary', time: '08:00' },
    ]);
    // уже отработало / закрыто сегодня
    expect(
      missedSupportReminders(
        weekendSettings,
        { lastFiredPrimaryDate: '2026-12-26' },
        new Date(2026, 11, 26, 10, 30, 0),
      ),
    ).toEqual([]);
    expect(
      missedSupportReminders(weekendSettings, { dismissedDate: '2026-12-26' }, new Date(2026, 11, 26, 10, 30, 0)),
    ).toEqual([]);
  });

  it('missedSupportReminders: ночное выходное окно переносит вчерашний слот на сегодня', () => {
    const overnight: SupReminderSettings = {
      ...baseSettings,
      time: '23:30',
      weekendDays: [6], // суббота
      weekendStart: '22:00',
      weekendEnd: '10:00',
    };
    // Воскресенье 11:00: субботние 23:30 → воскресенье 10:00 (сегодня, уже прошло)
    expect(missedSupportReminders(overnight, {}, new Date(2026, 11, 27, 11, 0, 0))).toEqual([
      { channel: 'primary', time: '10:00' },
    ]);
    // Воскресенье 09:00: перенесённое 10:00 ещё впереди → не пропущено
    expect(missedSupportReminders(overnight, {}, new Date(2026, 11, 27, 9, 0, 0))).toEqual([]);
    // Суббота 23:00: сегодняшнее 23:30 перенесено на завтра → сегодня не пропущено
    expect(missedSupportReminders(overnight, {}, new Date(2026, 11, 26, 23, 0, 0))).toEqual([]);
    // Отработало сегодня → не показываем
    expect(
      missedSupportReminders(overnight, { lastFiredPrimaryDate: '2026-12-27' }, new Date(2026, 11, 27, 11, 0, 0)),
    ).toEqual([]);
  });
});

describe('SchedulingSimulator: детерминированный прогон 7–12 дней', () => {
  const startMon = new Date(2026, 11, 21, 0, 0, 0); // Пн 21.12.2026

  it('старые настройки: 7 дней, primary 08:00 + smart 20:30, без предупреждений', () => {
    const firings = runSchedulingSimulation({
      settings: { enabled: true, time: '08:00', smartEnabled: true, smartTime: '20:30' },
      start: startMon,
      days: 7,
    });
    expect(firings.length).toBe(14);
    expect(firings.map((f) => f.time).slice(0, 4)).toEqual(['08:00', '20:30', '08:00', '20:30']);
    expect(firings.filter((f) => f.channel === 'primary').every((f) => f.time === '08:00')).toBe(true);
    expect(firings.filter((f) => f.channel === 'smart').every((f) => f.time === '20:30')).toBe(true);
    expect(firings.every((f) => f.kind === 'reminder' && f.warnings.length === 0)).toBe(true);
    expect(firings[0].date).toBe('2026-12-21');
    expect(firings[firings.length - 1].date).toBe('2026-12-27');
    // детерминизм: повторный прогон совпадает
    const again = runSchedulingSimulation({
      settings: { enabled: true, time: '08:00', smartEnabled: true, smartTime: '20:30' },
      start: startMon,
      days: 7,
    });
    expect(again.map((f) => [f.date, f.time])).toEqual(firings.map((f) => [f.date, f.time]));
  });

  it('weekend shift: будни 08:00, сб/вс 10:00', () => {
    const firings = runSchedulingSimulation({ settings: weekendSettings, start: startMon, days: 7 });
    expect(firings.map((f) => [f.date, f.time])).toEqual([
      ['2026-12-21', '08:00'],
      ['2026-12-22', '08:00'],
      ['2026-12-23', '08:00'],
      ['2026-12-24', '08:00'],
      ['2026-12-25', '08:00'],
      ['2026-12-26', '10:00'],
      ['2026-12-27', '10:00'],
    ]);
    expect(firings[5].baseTime).toBe('08:00');
    expect(firings[5].channel).toBe('primary');
  });

  it('окно-интервал + weekend shift: 7 дней × 3 слота, в выходные 08:00 → 10:00', () => {
    const settings: SupReminderSettings = { ...windowSettings, ...weekendSettings };
    const firings = runSchedulingSimulation({ settings, start: startMon, days: 7 });
    expect(firings.length).toBe(21);
    const weekday = ['08:00', '14:00', '20:00'];
    const weekend = ['10:00', '14:00', '20:00'];
    expect(firings.map((f) => f.time)).toEqual([
      ...weekday,
      ...weekday,
      ...weekday,
      ...weekday,
      ...weekday,
      ...weekend,
      ...weekend,
    ]);
    const satFirst = firings[15];
    expect([satFirst.date, satFirst.baseTime, satFirst.time]).toEqual(['2026-12-26', '08:00', '10:00']);
  });

  it('окно-интервал через полночь: слоты 22:00 / 02:00 / 06:00 каждый день', () => {
    const overnight: SupReminderSettings = {
      ...baseSettings,
      windowStart: '22:00',
      windowEnd: '06:00',
      windowEveryHours: 4,
    };
    const firings = runSchedulingSimulation({ settings: overnight, start: startMon, days: 2 });
    expect(firings.map((f) => [f.date, f.time])).toEqual([
      ['2026-12-21', '02:00'],
      ['2026-12-21', '06:00'],
      ['2026-12-21', '22:00'],
      ['2026-12-22', '02:00'],
      ['2026-12-22', '06:00'],
      ['2026-12-22', '22:00'],
    ]);
  });

  it('snooze: откладывает срабатывание на settings.snoozeMinutes (15 мин)', () => {
    const settings: SupReminderSettings = { ...baseSettings, snoozeMinutes: 15 };
    let snoozed = false;
    const firings = runSchedulingSimulation({
      settings,
      start: startMon,
      days: 1,
      onFiring: (f, sim) => {
        if (!snoozed && f.kind === 'reminder') {
          snoozed = true;
          sim.snooze(f);
        }
      },
    });
    expect(firings.map((f) => [f.kind, f.time])).toEqual([
      ['reminder', '08:00'],
      ['snooze', '08:15'],
    ]);
    expect(firings[1].snoozedFrom).toBe('08:00');
    expect(firings[1].channel).toBe('primary');
    expect(firings[1].baseTime).toBe('08:00');
    expect(firings[1].date).toBe('2026-12-21');
  });

  it('snooze: явные минуты клэмпятся 1–240; без настроек и вне run — null', () => {
    const manual: SchedulingSimulator = new SchedulingSimulator(baseSettings);
    const out: SimulatedFiring[] = [];
    const result = manual.run(startMon, 1, (f, sim) => {
      if (f.kind === 'reminder') {
        const clampedLow = sim.snooze(f, 0);
        const clampedHigh = sim.snooze(f, 999);
        if (clampedLow) out.push(clampedLow);
        if (clampedHigh) out.push(clampedHigh);
      }
    });
    // два snooze от одного срабатывания: +1 мин и +240 мин (12:00)
    expect(result.map((f) => f.kind)).toEqual(['reminder', 'snooze', 'snooze']);
    expect(out.map((f) => f.time)).toEqual(['08:01', '12:00']);

    // без minutes и без settings.snoozeMinutes → snooze выключен
    const noSnooze = new SchedulingSimulator(baseSettings);
    let returned: SimulatedFiring | null = null;
    let calls = 0;
    const single = noSnooze.run(startMon, 1, (f, sim) => {
      calls++;
      returned = sim.snooze(f);
    });
    expect(calls).toBe(1);
    expect(single.length).toBe(1);
    expect(returned).toBeNull();
    // вне run() snooze ничего не делает
    expect(
      noSnooze.snooze({
        at: new Date(2026, 11, 21, 8, 0, 0),
        date: '2026-12-21',
        time: '08:00',
        channel: 'primary',
        baseTime: '08:00',
        kind: 'reminder',
        warnings: [],
      }),
    ).toBeNull();
  });

  it('refill/expiry: предупреждения «Заканчивается» и «истекает»/«истёк» на срабатываниях', () => {
    const settings: SupReminderSettings = {
      ...baseSettings,
      refill: { amount: 3, threshold: 5, unit: 'таб.' },
      expiresAt: '2026-12-21',
    };
    const start = new Date(2026, 11, 10, 0, 0, 0);
    const firings = runSchedulingSimulation({ settings, start, days: 13 });
    expect(firings.length).toBe(13);
    expect(firings[0].date).toBe('2026-12-10');
    expect(firings[12].date).toBe('2026-12-22');

    const dec10 = firings[0];
    expect(dec10.warnings.map((w) => w.kind)).toEqual(['refill']);
    expect(dec10.warnings[0].message).toContain('Заканчивается');
    expect(dec10.warnings[0].message).toContain('3 таб.');

    // за 7 дней (14.12) включается expiry
    const dec13 = firings.find((f) => f.date === '2026-12-13')!;
    expect(dec13.warnings.map((w) => w.kind)).toEqual(['refill']);
    const dec14 = firings.find((f) => f.date === '2026-12-14')!;
    expect(dec14.warnings.map((w) => w.kind)).toEqual(['refill', 'expiry']);
    expect(dec14.warnings[1].status).toBe('expiring');
    expect(dec14.warnings[1].message).toContain('истекает');

    // день истечения — ещё «истекает сегодня», со следующего дня — «истёк»
    const dec21 = firings.find((f) => f.date === '2026-12-21')!;
    expect(dec21.warnings[1].status).toBe('expiring');
    expect(dec21.warnings[1].message).toContain('сегодня');
    const dec22 = firings.find((f) => f.date === '2026-12-22')!;
    expect(dec22.warnings[1].status).toBe('expired');
    expect(dec22.warnings[1].message).toContain('истёк');

    // остаток выше порога → refill-предупреждения нет
    const okRefill = runSchedulingSimulation({
      settings: { ...baseSettings, refill: { amount: 20, threshold: 5 } },
      start,
      days: 1,
    });
    expect(okRefill[0].warnings).toEqual([]);
    // snooze-срабатывание тоже несёт актуальные предупреждения
    const withSnooze = runSchedulingSimulation({
      settings: { ...settings, snoozeMinutes: 5 },
      start: new Date(2026, 11, 21, 0, 0, 0),
      days: 2,
      onFiring: (f, sim) => {
        if (f.date === '2026-12-22' && f.kind === 'reminder') sim.snooze(f);
      },
    });
    const snoozeFiring = withSnooze.find((f) => f.kind === 'snooze');
    expect(snoozeFiring).toBeTruthy();
    expect(snoozeFiring!.warnings.map((w) => w.kind)).toEqual(['refill', 'expiry']);
    expect(snoozeFiring!.warnings[1].status).toBe('expired');
  });
});
