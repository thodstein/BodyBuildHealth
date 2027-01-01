import { beforeEach, describe, expect, it } from 'vitest';
import {
  POSTURE_REMINDER_DEFAULT_EVERY_MIN,
  POSTURE_REMINDER_DEFAULT_QUIET_END,
  POSTURE_REMINDER_DEFAULT_QUIET_START,
  POSTURE_REMINDER_KEY,
  clampPostureEveryMin,
  clampPostureSnoozeMin,
  defaultPostureReminderSettings,
  isPostureQuietTime,
  isValidPostureQuietTime,
  loadPostureReminderState,
  nextPostureReminderAt,
  sanitizePostureReminderSettings,
  sanitizePostureReminderState,
  savePostureReminderState,
  shouldShowPostureReminder,
  snoozePostureReminder,
  type PostureReminderSettings,
} from '../posture-reminder';

function settings(over: Partial<PostureReminderSettings> = {}): PostureReminderSettings {
  return {
    enabled: true,
    everyMin: 45,
    quietStart: POSTURE_REMINDER_DEFAULT_QUIET_START,
    quietEnd: POSTURE_REMINDER_DEFAULT_QUIET_END,
    ...over,
  };
}

function local(y: number, m: number, d: number, hh: number, mm = 0, ss = 0): Date {
  return new Date(y, m - 1, d, hh, mm, ss, 0);
}

beforeEach(() => {
  localStorage.clear();
});

describe('posture-reminder — дефолты и клэмпы', () => {
  it('дефолтные настройки: выключено, 45 мин, тихие часы 22:00–08:00', () => {
    expect(defaultPostureReminderSettings()).toEqual({
      enabled: false,
      everyMin: POSTURE_REMINDER_DEFAULT_EVERY_MIN,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    expect(POSTURE_REMINDER_DEFAULT_EVERY_MIN).toBe(45);
    expect(POSTURE_REMINDER_KEY).toBe('he_joints_posture_reminder_v1');
  });

  it('клэмп интервала 15–120, мусор → 45', () => {
    expect(clampPostureEveryMin(0)).toBe(15);
    expect(clampPostureEveryMin(14)).toBe(15);
    expect(clampPostureEveryMin(15)).toBe(15);
    expect(clampPostureEveryMin(45)).toBe(45);
    expect(clampPostureEveryMin(120)).toBe(120);
    expect(clampPostureEveryMin(121)).toBe(120);
    expect(clampPostureEveryMin(999)).toBe(120);
    expect(clampPostureEveryMin(59.6)).toBe(60);
    expect(clampPostureEveryMin(Number.NaN)).toBe(45);
    expect(clampPostureEveryMin('45')).toBe(45);
    expect(clampPostureEveryMin(undefined)).toBe(45);
  });

  it('клэмп отсрочки 5–60, дефолт 10', () => {
    expect(clampPostureSnoozeMin(undefined)).toBe(10);
    expect(clampPostureSnoozeMin(Number.NaN)).toBe(10);
    expect(clampPostureSnoozeMin('10')).toBe(10);
    expect(clampPostureSnoozeMin(1)).toBe(5);
    expect(clampPostureSnoozeMin(0)).toBe(5);
    expect(clampPostureSnoozeMin(30)).toBe(30);
    expect(clampPostureSnoozeMin(61)).toBe(60);
    expect(clampPostureSnoozeMin(999)).toBe(60);
  });

  it('валидность времени тихих часов HH:MM', () => {
    expect(isValidPostureQuietTime('00:00')).toBe(true);
    expect(isValidPostureQuietTime('22:00')).toBe(true);
    expect(isValidPostureQuietTime('23:59')).toBe(true);
    expect(isValidPostureQuietTime('24:00')).toBe(false);
    expect(isValidPostureQuietTime('7:00')).toBe(false);
    expect(isValidPostureQuietTime('22:60')).toBe(false);
    expect(isValidPostureQuietTime('')).toBe(false);
    expect(isValidPostureQuietTime(2200)).toBe(false);
  });
});

describe('posture-reminder — хранилище he_joints_posture_reminder_v1', () => {
  it('пусто и битый JSON/чужие типы → дефолт', () => {
    expect(loadPostureReminderState()).toEqual(defaultPostureReminderSettings());
    for (const raw of ['{{{', 'null', '42', '"x"', '[]', '[{"enabled":true}]']) {
      localStorage.setItem(POSTURE_REMINDER_KEY, raw);
      expect(loadPostureReminderState()).toEqual(defaultPostureReminderSettings());
    }
  });

  it('частичный мусор санитизируется: клэмп интервала, битые часы → дефолт, метки только числом', () => {
    localStorage.setItem(
      POSTURE_REMINDER_KEY,
      JSON.stringify({
        enabled: true,
        everyMin: 999,
        quietStart: '25:99',
        quietEnd: '07:30',
        lastShownAt: 'вчера',
        snoozedUntil: 12345.6,
      }),
    );
    expect(loadPostureReminderState()).toEqual({
      enabled: true,
      everyMin: 120,
      quietStart: '22:00',
      quietEnd: '07:30',
      snoozedUntil: 12346,
    });
  });

  it('save/load round-trip и обратное чтение', () => {
    const state = {
      enabled: true,
      everyMin: 60,
      quietStart: '23:00',
      quietEnd: '06:30',
      lastShownAt: 1_700_000_000_000,
      snoozedUntil: 1_700_000_600_000,
    };
    expect(savePostureReminderState(state)).toBe(true);
    expect(JSON.parse(localStorage.getItem(POSTURE_REMINDER_KEY) || '{}')).toEqual(state);
    expect(loadPostureReminderState()).toEqual(state);

    // мусор в полях не сохраняется
    savePostureReminderState({ enabled: true, everyMin: 1, quietStart: 'zz', quietEnd: '' });
    expect(loadPostureReminderState()).toEqual({
      enabled: true,
      everyMin: 15,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
  });

  it('sanitize настроек отбрасывает runtime-метки', () => {
    const clean = sanitizePostureReminderSettings({
      enabled: true,
      everyMin: 30,
      quietStart: '21:00',
      quietEnd: '07:00',
      lastShownAt: 999,
      snoozedUntil: 1000,
    });
    expect(clean).toEqual({ enabled: true, everyMin: 30, quietStart: '21:00', quietEnd: '07:00' });
    expect(sanitizePostureReminderState(null)).toEqual(defaultPostureReminderSettings());
  });
});

describe('posture-reminder — тихие часы и nextPostureReminderAt', () => {
  it('обычное окно: границы включительно-исключительные', () => {
    const s = settings({ quietStart: '12:00', quietEnd: '14:00' });
    expect(isPostureQuietTime(local(2027, 1, 10, 11, 59), s)).toBe(false);
    expect(isPostureQuietTime(local(2027, 1, 10, 12, 0), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 10, 13, 59), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 10, 14, 0), s)).toBe(false);
  });

  it('окно через полночь (22:00–08:00)', () => {
    const s = settings();
    expect(isPostureQuietTime(local(2027, 1, 10, 21, 59), s)).toBe(false);
    expect(isPostureQuietTime(local(2027, 1, 10, 22, 0), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 10, 23, 59), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 11, 0, 0), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 11, 7, 59), s)).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 11, 8, 0), s)).toBe(false);
  });

  it('равные start/end — тихие часы выключены; невалидное время → дефолт', () => {
    expect(isPostureQuietTime(local(2027, 1, 10, 23, 0), settings({ quietStart: '10:00', quietEnd: '10:00' }))).toBe(
      false,
    );
    // битые значения санитизируются к дефолтному окну 22:00–08:00
    expect(isPostureQuietTime(local(2027, 1, 10, 23, 0), settings({ quietStart: 'bad', quietEnd: 'bad' }))).toBe(true);
    expect(isPostureQuietTime(local(2027, 1, 10, 12, 0), settings({ quietStart: 'bad', quietEnd: 'bad' }))).toBe(false);
  });

  it('nextPostureReminderAt: выключено → null, иначе now + everyMin', () => {
    const now = local(2027, 1, 10, 10, 0);
    expect(nextPostureReminderAt(now, settings({ enabled: false }))).toBeNull();
    expect(nextPostureReminderAt(now, settings())?.getTime()).toBe(local(2027, 1, 10, 10, 45).getTime());
    // метки тихих часов не мешают днём
    expect(nextPostureReminderAt(now, settings({ quietStart: '12:00', quietEnd: '14:00' }))?.getTime()).toBe(
      local(2027, 1, 10, 10, 45).getTime(),
    );
  });

  it('nextPostureReminderAt: попадание в тихие часы переносится на их конец (включая полночь)', () => {
    // 21:30 + 45 = 22:15 → тихие часы → следующий день 08:00
    expect(nextPostureReminderAt(local(2027, 1, 10, 21, 30), settings())?.getTime()).toBe(
      local(2027, 1, 11, 8, 0).getTime(),
    );
    // 23:00 + 15 = 23:15 → тихие часы → следующий день 08:00
    expect(nextPostureReminderAt(local(2027, 1, 10, 23, 0), settings({ everyMin: 15 }))?.getTime()).toBe(
      local(2027, 1, 11, 8, 0).getTime(),
    );
    // 07:00 + 45 = 07:45 → тихие часы → сегодня 08:00
    expect(nextPostureReminderAt(local(2027, 1, 11, 7, 0), settings())?.getTime()).toBe(
      local(2027, 1, 11, 8, 0).getTime(),
    );
    // 07:30 + 45 = 08:15 — уже не тихие часы
    expect(nextPostureReminderAt(local(2027, 1, 11, 7, 30), settings())?.getTime()).toBe(
      local(2027, 1, 11, 8, 15).getTime(),
    );
    // 07:15 + 45 = 08:00 — ровно граница конца тихих часов
    expect(nextPostureReminderAt(local(2027, 1, 11, 7, 15), settings())?.getTime()).toBe(
      local(2027, 1, 11, 8, 0).getTime(),
    );
  });

  it('nextPostureReminderAt: клэмп everyMin применяется и в расчёте', () => {
    const now = local(2027, 1, 10, 10, 0);
    expect(nextPostureReminderAt(now, settings({ everyMin: 1 }))?.getTime()).toBe(local(2027, 1, 10, 10, 15).getTime());
    expect(nextPostureReminderAt(now, settings({ everyMin: 999 }))?.getTime()).toBe(
      local(2027, 1, 10, 12, 0).getTime(),
    );
  });

  it('nextPostureReminderAt: невалидное now → null', () => {
    expect(nextPostureReminderAt(new Date('bad'), settings())).toBeNull();
    expect(nextPostureReminderAt(Number.NaN, settings())).toBeNull();
  });
});

describe('posture-reminder — shouldShowPostureReminder', () => {
  const day = settings();

  it('выключено → false; тихие часы → false', () => {
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 0), settings({ enabled: false }), null)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 23, 0), day, null)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 11, 7, 59), day, null)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 11, 8, 0), day, null)).toBe(true);
  });

  it('без lastShownAt → true; интервал everyMin соблюдается точно', () => {
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 0), day, null)).toBe(true);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 0), day, undefined)).toBe(true);
    const last = local(2027, 1, 10, 10, 0);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 44, 59), day, last)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 45, 0), day, last)).toBe(true);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 11, 30, 0), day, last)).toBe(true);
  });

  it('lastShownAt из будущего (сбитые часы) → false', () => {
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 0), day, local(2027, 1, 10, 12, 30))).toBe(false);
  });

  it('клэмп интервала действует в shouldShow', () => {
    const last = local(2027, 1, 10, 10, 0);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 14), settings({ everyMin: 1 }), last)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 15), settings({ everyMin: 1 }), last)).toBe(true);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 11, 59), settings({ everyMin: 999 }), last)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 0), settings({ everyMin: 999 }), last)).toBe(true);
  });

  it('отсрочка: не раньше snoozedUntil, по истечении срабатывает сразу', () => {
    const lastShown = local(2027, 1, 10, 10, 0);
    const until = local(2027, 1, 10, 10, 10);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 5), day, lastShown, until)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 9, 59), day, lastShown, until)).toBe(false);
    // интервал 45 мин ещё не прошёл, но отсрочка истекла — показываем
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 10), day, lastShown, until)).toBe(true);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 11), day, lastShown, until)).toBe(true);
  });

  it('отсрочка без lastShownAt и отсрочка в прошлом до последнего показа', () => {
    const until = local(2027, 1, 10, 10, 10);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 5), day, null, until)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 10), day, null, until)).toBe(true);
    // snoozedUntil старше lastShownAt → работает обычный интервал
    const lastShown = local(2027, 1, 10, 10, 20);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 10, 25), day, lastShown, until)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 11, 5), day, lastShown, until)).toBe(true);
  });

  it('тихие часы важнее истёкшей отсрочки', () => {
    const quiet = settings({ quietStart: '12:00', quietEnd: '14:00' });
    const lastShown = local(2027, 1, 10, 11, 0);
    const until = local(2027, 1, 10, 11, 50);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 12, 30), quiet, lastShown, until)).toBe(false);
    expect(shouldShowPostureReminder(local(2027, 1, 10, 14, 0), quiet, lastShown, until)).toBe(true);
  });

  it('невалидное now → false', () => {
    expect(shouldShowPostureReminder(new Date('bad'), day, null)).toBe(false);
    expect(shouldShowPostureReminder(Number.NaN, day, null)).toBe(false);
  });
});

describe('posture-reminder — snoozePostureReminder', () => {
  const now = local(2027, 1, 10, 12, 0);

  it('по умолчанию +10 минут, возвращает Date', () => {
    const res = snoozePostureReminder(now);
    expect(res).toBeInstanceOf(Date);
    expect(res.getTime()).toBe(local(2027, 1, 10, 12, 10).getTime());
    expect(snoozePostureReminder(now, Number.NaN).getTime()).toBe(local(2027, 1, 10, 12, 10).getTime());
  });

  it('клэмп 5–60 минут', () => {
    expect(snoozePostureReminder(now, 1).getTime()).toBe(local(2027, 1, 10, 12, 5).getTime());
    expect(snoozePostureReminder(now, 0).getTime()).toBe(local(2027, 1, 10, 12, 5).getTime());
    expect(snoozePostureReminder(now, 5).getTime()).toBe(local(2027, 1, 10, 12, 5).getTime());
    expect(snoozePostureReminder(now, 30).getTime()).toBe(local(2027, 1, 10, 12, 30).getTime());
    expect(snoozePostureReminder(now, 999).getTime()).toBe(local(2027, 1, 10, 13, 0).getTime());
    expect(snoozePostureReminder(now, 60).getTime()).toBe(local(2027, 1, 10, 13, 0).getTime());
  });
});
