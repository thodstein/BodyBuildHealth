import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: vi.fn(),
  cancelLocalNotification: vi.fn(),
}));

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../core/native-bridge';
import {
  STUDIO_REMINDER_ID_BASE,
  STUDIO_REMINDER_IDS_KEY,
  STUDIO_REMINDERS_KEY,
  STUDIO_WEEKDAY_LABELS_RU,
  buildStudioReminderPlan,
  cancelStudioReminders,
  defaultStudioReminderPrefs,
  hasEnabledStudioReminders,
  loadStudioReminderPrefs,
  saveStudioReminderPrefsChecked,
  syncStudioReminders,
  validateStudioReminderPrefs,
  type StudioReminderPrefs,
} from '../studio-reminders.engine';

const scheduleMock = vi.mocked(scheduleLocalNotificationAt);
const cancelMock = vi.mocked(cancelLocalNotification);

/** Среда 30 декабря 2026, 12:00 локального времени. */
const NOW = new Date(2026, 11, 30, 12, 0, 0);
const QUIET = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };

function prefs(overrides: Partial<StudioReminderPrefs> = {}): StudioReminderPrefs {
  return { ...defaultStudioReminderPrefs(), quietAware: false, ...overrides };
}

function ymdhm(ms: number): [number, number, number, number, number] {
  const d = new Date(ms);
  return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
}

function weekdayOf(ms: number): number {
  return (new Date(ms).getDay() + 6) % 7;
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
  vi.restoreAllMocks();
});

describe('studio-reminders.engine — префы', () => {
  it('дефолт: все группы выключены, чек-ин Вс 10:00, тренировка 18:00, отдых 10:00, анализы 09:00, тихие часы учитываются', () => {
    expect(defaultStudioReminderPrefs()).toEqual({
      version: 1,
      weeklyCheckin: { enabled: false, weekday: 6, time: '10:00' },
      training: { enabled: false, days: [], time: '18:00' },
      rest: { enabled: false, time: '10:00' },
      labRetest: { enabled: false, date: '', time: '09:00', label: '' },
      quietAware: true,
    });
    expect(loadStudioReminderPrefs()).toEqual(defaultStudioReminderPrefs());
    expect(STUDIO_WEEKDAY_LABELS_RU).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);
    expect(hasEnabledStudioReminders(defaultStudioReminderPrefs())).toBe(false);
    expect(hasEnabledStudioReminders(prefs({ rest: { enabled: true, time: '10:00' } }))).toBe(true);
  });

  it('битый JSON / мусор → дефолт', () => {
    localStorage.setItem(STUDIO_REMINDERS_KEY, '{{{');
    expect(loadStudioReminderPrefs()).toEqual(defaultStudioReminderPrefs());
    localStorage.setItem(STUDIO_REMINDERS_KEY, JSON.stringify(['x']));
    expect(loadStudioReminderPrefs()).toEqual(defaultStudioReminderPrefs());
    localStorage.setItem(STUDIO_REMINDERS_KEY, 'null');
    expect(loadStudioReminderPrefs()).toEqual(defaultStudioReminderPrefs());
  });

  it('санитизация: weekday 0..6, дни уникальные 0..6, время HH:MM, дата ISO или пусто, label очищается', () => {
    localStorage.setItem(
      STUDIO_REMINDERS_KEY,
      JSON.stringify({
        version: 99,
        weeklyCheckin: { enabled: true, weekday: 9, time: '25:99' },
        training: { enabled: 'yes', days: [2, 0, 2, 9, '1', 1.5, 6, -1], time: '9:05' },
        rest: { enabled: true, time: 'bad' },
        labRetest: { enabled: true, date: '2026-02-31', time: '08:30', label: '  Ферритин   и  железо  ' },
        quietAware: false,
      }),
    );
    const p = loadStudioReminderPrefs();
    expect(p).toEqual({
      version: 1,
      weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' },
      training: { enabled: false, days: [0, 2, 6], time: '09:05' },
      rest: { enabled: true, time: '10:00' },
      labRetest: { enabled: true, date: '', time: '08:30', label: 'Ферритин и железо' },
      quietAware: false,
    });

    localStorage.setItem(
      STUDIO_REMINDERS_KEY,
      JSON.stringify({
        labRetest: { enabled: false, date: '2027-01-15', time: '07:00', label: '' },
        quietAware: true,
      }),
    );
    const p2 = loadStudioReminderPrefs();
    expect(p2.labRetest).toEqual({ enabled: false, date: '2027-01-15', time: '07:00', label: '' });
    expect(p2.quietAware).toBe(true);
    expect(p2.weeklyCheckin).toEqual({ enabled: false, weekday: 6, time: '10:00' });
  });

  it('saveStudioReminderPrefsChecked: read-back совпал → true; отказ записи/несовпадение → false', () => {
    const p = prefs({
      weeklyCheckin: { enabled: true, weekday: 4, time: '07:30' },
      training: { enabled: true, days: [1, 4], time: '18:00' },
    });
    expect(saveStudioReminderPrefsChecked(p)).toBe(true);
    expect(loadStudioReminderPrefs()).toEqual(p);

    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STUDIO_REMINDERS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    expect(saveStudioReminderPrefsChecked({ ...p, quietAware: true })).toBe(false);
    vi.restoreAllMocks();

    // Запись «прошла», но значение не сохранилось — обратное чтение не совпало → false
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => undefined);
    expect(saveStudioReminderPrefsChecked({ ...p, rest: { enabled: true, time: '10:00' } })).toBe(false);
    vi.restoreAllMocks();
  });
});

describe('studio-reminders.engine — план', () => {
  it('недельный чек-ин: 4 ближайших вхождения, 0=Пн…6=Вс, только будущие, стабильные id 770000..770003', () => {
    const p = prefs({
      weeklyCheckin: { enabled: true, weekday: 0, time: '10:00' },
    });
    const plan = buildStudioReminderPlan(p, { now: NOW });
    expect(plan).toHaveLength(4);
    expect(plan.map((e) => e.id)).toEqual([
      STUDIO_REMINDER_ID_BASE,
      STUDIO_REMINDER_ID_BASE + 1,
      STUDIO_REMINDER_ID_BASE + 2,
      STUDIO_REMINDER_ID_BASE + 3,
    ]);
    // Понедельники 4, 11, 18, 25 января 2027, 10:00
    expect(plan.map((e) => ymdhm(e.atMs))).toEqual([
      [2027, 0, 4, 10, 0],
      [2027, 0, 11, 10, 0],
      [2027, 0, 18, 10, 0],
      [2027, 0, 25, 10, 0],
    ]);
    for (const e of plan) {
      expect(e.kind).toBe('weekly_checkin');
      expect(e.title).toBe('Недельный чек-ин');
      expect(e.body).toBe('Взвесьтесь и обновите чек-ин в студии „Восстановление“');
      expect(e.shifted).toBe(false);
      expect(e.atMs).toBeGreaterThan(NOW.getTime());
      expect(weekdayOf(e.atMs)).toBe(0);
    }

    // Сегодня среда 12:00, чек-ин в среду 18:00 — сегодняшнее вхождение ещё впереди
    const todayPlan = buildStudioReminderPlan(prefs({ weeklyCheckin: { enabled: true, weekday: 2, time: '18:00' } }), {
      now: NOW,
    });
    expect(ymdhm(todayPlan[0].atMs)).toEqual([2026, 11, 30, 18, 0]);
    expect(todayPlan).toHaveLength(4);

    // Среда 19:00 — сегодняшнее 18:00 уже прошло → первое вхождение 6 января 2027
    const lateNow = new Date(2026, 11, 30, 19, 0, 0);
    const latePlan = buildStudioReminderPlan(prefs({ weeklyCheckin: { enabled: true, weekday: 2, time: '18:00' } }), {
      now: lateNow,
    });
    expect(latePlan).toHaveLength(4);
    expect(ymdhm(latePlan[0].atMs)).toEqual([2027, 0, 6, 18, 0]);
    expect(latePlan.every((e) => e.atMs > lateNow.getTime())).toBe(true);

    // Выключено → пусто
    expect(
      buildStudioReminderPlan(prefs({ weeklyCheckin: { enabled: false, weekday: 0, time: '10:00' } }), { now: NOW }),
    ).toEqual([]);
  });

  it('тренировка: 2 дня × 4 недели ≤ 8 вхождений, уникальные id в слоте 770100+, прошедшее пропущено', () => {
    const p = prefs({
      training: { enabled: true, days: [0, 2], time: '18:00' },
    });
    // Понедельник 28 декабря 2026, 09:00 — до 18:00, поэтому все 8 вхождений в будущем
    const mondayMorning = new Date(2026, 11, 28, 9, 0, 0);
    const full = buildStudioReminderPlan(p, { now: mondayMorning });
    expect(full).toHaveLength(8);
    expect(new Set(full.map((e) => e.id)).size).toBe(8);
    expect(full.map((e) => e.id)).toEqual(Array.from({ length: 8 }, (_, i) => STUDIO_REMINDER_ID_BASE + 100 + i));
    for (const e of full) {
      expect(e.kind).toBe('training');
      expect(e.title).toBe('Тренировка');
      expect(e.body).toContain('Нагрузка');
      expect(e.atMs).toBeGreaterThan(mondayMorning.getTime());
      expect([0, 2]).toContain(weekdayOf(e.atMs));
      expect(new Date(e.atMs).getHours()).toBe(18);
      expect(new Date(e.atMs).getMinutes()).toBe(0);
    }
    // Первая неделя: Пн 28.12 и Ср 30.12
    expect(ymdhm(full[0].atMs)).toEqual([2026, 11, 28, 18, 0]);
    expect(ymdhm(full[1].atMs)).toEqual([2026, 11, 30, 18, 0]);

    // Среда 30.12 12:00 — понедельник 28.12 18:00 уже прошёл (слот 0 пропущен), остаётся 7
    const midweek = buildStudioReminderPlan(p, { now: NOW });
    expect(midweek).toHaveLength(7);
    expect(midweek.every((e) => e.atMs > NOW.getTime())).toBe(true);
    expect(midweek[0].id).toBe(STUDIO_REMINDER_ID_BASE + 101);
    expect(ymdhm(midweek[0].atMs)).toEqual([2026, 11, 30, 18, 0]);
    expect(new Set(midweek.map((e) => e.id)).size).toBe(7);

    // Включено без дней → пусто
    expect(
      buildStudioReminderPlan(prefs({ training: { enabled: true, days: [], time: '18:00' } }), { now: NOW }),
    ).toEqual([]);
    expect(
      buildStudioReminderPlan(prefs({ training: { enabled: false, days: [0, 2], time: '18:00' } }), { now: NOW }),
    ).toEqual([]);
  });

  it('отдых: 7 вхождений в дни, НЕ входящие в training.days; без выбранных тренировок — все дни', () => {
    const p = prefs({
      training: { enabled: true, days: [0, 2], time: '18:00' },
      rest: { enabled: true, time: '10:00' },
    });
    const plan = buildStudioReminderPlan(p, { now: NOW });
    const rest = plan.filter((e) => e.kind === 'rest');
    expect(rest).toHaveLength(7);
    expect(rest.map((e) => e.id)).toEqual(Array.from({ length: 7 }, (_, i) => STUDIO_REMINDER_ID_BASE + 200 + i));
    expect(rest.every((e) => weekdayOf(e.atMs) !== 0 && weekdayOf(e.atMs) !== 2)).toBe(true);
    expect(rest.every((e) => e.atMs > NOW.getTime())).toBe(true);
    expect(rest[0].title).toBe('Отдых и восстановление');
    expect(rest[0].body).toBe('День без тренировки: сон, прогулка, растяжка');
    // Сегодня среда 10:00 прошло, следующий день — четверг 31.12 10:00
    expect(ymdhm(rest[0].atMs)).toEqual([2026, 11, 31, 10, 0]);

    // Тренировочные дни не выбраны → отдых во все дни, 7 ближайших подряд
    const allDays = buildStudioReminderPlan(prefs({ rest: { enabled: true, time: '10:00' } }), { now: NOW });
    expect(allDays).toHaveLength(7);
    expect(allDays.map((e) => weekdayOf(e.atMs))).toEqual([3, 4, 5, 6, 0, 1, 2]);
    expect(ymdhm(allDays[0].atMs)).toEqual([2026, 11, 31, 10, 0]);
    expect(ymdhm(allDays[6].atMs)).toEqual([2027, 0, 6, 10, 0]);

    // 6 тренировочных дней (отдых только в Вс) → 7 вхождений за 7 недель, а не 4 за 28 дней
    const sixDays = buildStudioReminderPlan(
      prefs({
        training: { enabled: true, days: [0, 1, 2, 3, 4, 5], time: '18:00' },
        rest: { enabled: true, time: '10:00' },
      }),
      { now: NOW },
    ).filter((e) => e.kind === 'rest');
    expect(sixDays).toHaveLength(7);
    expect(sixDays.every((e) => weekdayOf(e.atMs) === 6)).toBe(true);
    expect(ymdhm(sixDays[0].atMs)).toEqual([2027, 0, 3, 10, 0]);
    expect(ymdhm(sixDays[6].atMs)).toEqual([2027, 1, 14, 10, 0]);

    // Все 7 дней — тренировочные → дней отдыха нет
    expect(
      buildStudioReminderPlan(
        prefs({
          training: { enabled: true, days: [0, 1, 2, 3, 4, 5, 6], time: '18:00' },
          rest: { enabled: true, time: '10:00' },
        }),
        { now: NOW },
      ).filter((e) => e.kind === 'rest'),
    ).toEqual([]);

    // Отдых выключен → нет
    expect(buildStudioReminderPlan(prefs({ rest: { enabled: false, time: '10:00' } }), { now: NOW })).toEqual([]);
  });

  it('пересдача анализов: одно вхождение; прошлая/битая дата и выключенный тумблер пропускаются', () => {
    const p = prefs({
      labRetest: { enabled: true, date: '2027-01-15', time: '09:00', label: '  Ферритин   и железо ' },
    });
    const plan = buildStudioReminderPlan(p, { now: NOW });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      id: STUDIO_REMINDER_ID_BASE + 300,
      kind: 'lab_retest',
      title: 'Пересдача анализов',
      body: 'Повторить: Ферритин и железо',
      shifted: false,
    });
    expect(ymdhm(plan[0].atMs)).toEqual([2027, 0, 15, 9, 0]);

    const noLabel = buildStudioReminderPlan(
      prefs({ labRetest: { enabled: true, date: '2027-01-15', time: '09:00', label: '' } }),
      { now: NOW },
    );
    expect(noLabel[0].body).toBe('Пора пересдать анализы — откройте раздел лаборатории');

    // Прошлая дата / битая дата / сегодняшнее прошедшее время / выключено → пусто
    const skipped = [
      prefs({ labRetest: { enabled: true, date: '2026-12-01', time: '09:00', label: '' } }),
      prefs({ labRetest: { enabled: true, date: '2026-02-31', time: '09:00', label: '' } }),
      prefs({ labRetest: { enabled: true, date: '2026-12-30', time: '09:00', label: '' } }),
      prefs({ labRetest: { enabled: false, date: '2027-01-15', time: '09:00', label: '' } }),
      prefs({ labRetest: { enabled: true, date: '', time: '09:00', label: '' } }),
    ];
    for (const item of skipped) {
      expect(buildStudioReminderPlan(item, { now: NOW })).toEqual([]);
    }
  });

  it('тихие часы: 23:30 в окне 22:00–08:00 переносится на 08:00, shifted=true; quietAware:false — без сдвига', () => {
    const sundayNight = prefs({
      weeklyCheckin: { enabled: true, weekday: 6, time: '23:30' },
      quietAware: true,
    });
    const plan = buildStudioReminderPlan(sundayNight, { now: NOW, quietPrefs: QUIET });
    expect(plan).toHaveLength(4);
    expect(plan.every((e) => e.shifted)).toBe(true);
    // Воскресенье 3 января 23:30 → понедельник 4 января 08:00
    expect(ymdhm(plan[0].atMs)).toEqual([2027, 0, 4, 8, 0]);
    for (const e of plan) {
      expect(new Date(e.atMs).getHours()).toBe(8);
      expect(new Date(e.atMs).getMinutes()).toBe(0);
    }

    // Раннее утро (07:00) в том же окне → 08:00 того же дня
    const morning = buildStudioReminderPlan(
      prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '07:00' }, quietAware: true }),
      { now: NOW, quietPrefs: QUIET },
    );
    expect(ymdhm(morning[0].atMs)).toEqual([2027, 0, 3, 8, 0]);
    expect(morning[0].shifted).toBe(true);

    // quietAware:false — время не меняется
    const off = buildStudioReminderPlan(
      prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '23:30' }, quietAware: false }),
      { now: NOW, quietPrefs: QUIET },
    );
    expect(ymdhm(off[0].atMs)).toEqual([2027, 0, 3, 23, 30]);
    expect(off.every((e) => !e.shifted)).toBe(true);

    // quietEnabled:false / нет quietPrefs — тоже без сдвига
    const quietDisabled = buildStudioReminderPlan(sundayNight, {
      now: NOW,
      quietPrefs: { quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' },
    });
    expect(ymdhm(quietDisabled[0].atMs)).toEqual([2027, 0, 3, 23, 30]);
    expect(quietDisabled.every((e) => !e.shifted)).toBe(true);
    const noQuiet = buildStudioReminderPlan(sundayNight, { now: NOW, quietPrefs: null });
    expect(ymdhm(noQuiet[0].atMs)).toEqual([2027, 0, 3, 23, 30]);

    // Вне тихого окна (21:30) сдвига нет
    const evening = buildStudioReminderPlan(
      prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '21:30' }, quietAware: true }),
      { now: NOW, quietPrefs: QUIET },
    );
    expect(ymdhm(evening[0].atMs)).toEqual([2027, 0, 3, 21, 30]);
    expect(evening[0].shifted).toBe(false);
  });

  it('порядок стабилен (atMs, затем id) и детерминирован при повторном вызове', () => {
    const p = prefs({
      weeklyCheckin: { enabled: true, weekday: 0, time: '10:00' },
      training: { enabled: true, days: [1, 3], time: '10:00' },
      rest: { enabled: true, time: '10:00' },
      labRetest: { enabled: true, date: '2027-01-05', time: '10:00', label: 'Витамин D' },
      quietAware: true,
    });
    const a = buildStudioReminderPlan(p, { now: NOW, quietPrefs: QUIET });
    const b = buildStudioReminderPlan(p, { now: NOW, quietPrefs: QUIET });
    expect(a).toEqual(b);
    const sorted = [...a].sort((x, y) => x.atMs - y.atMs || x.id - y.id);
    expect(a).toEqual(sorted);
    // Уникальность id по всем группам
    expect(new Set(a.map((e) => e.id)).size).toBe(a.length);
    // 4 чек-ина + 7 тренировок (вторник 29.12 10:00 уже прошёл) + 7 отдыха + 1 анализы = 19
    expect(a.length).toBe(19);
    const kinds = new Set(a.map((e) => e.kind));
    expect(kinds).toEqual(new Set(['weekly_checkin', 'training', 'rest', 'lab_retest']));
  });

  it('валидация префов: тренировка без дней и анализы без будущей даты — ошибки, остальное ок', () => {
    expect(validateStudioReminderPrefs(defaultStudioReminderPrefs(), NOW)).toBeNull();
    expect(validateStudioReminderPrefs(prefs({ training: { enabled: true, days: [], time: '18:00' } }), NOW)).toBe(
      'Выберите хотя бы один день тренировки',
    );
    expect(
      validateStudioReminderPrefs(prefs({ training: { enabled: true, days: [0, 4], time: '18:00' } }), NOW),
    ).toBeNull();
    expect(
      validateStudioReminderPrefs(prefs({ labRetest: { enabled: true, date: '', time: '09:00', label: '' } }), NOW),
    ).toBe('Укажите дату пересдачи анализов');
    expect(
      validateStudioReminderPrefs(
        prefs({ labRetest: { enabled: true, date: '2026-12-01', time: '09:00', label: '' } }),
        NOW,
      ),
    ).toBe('Дата и время пересдачи уже прошли — выберите будущие');
    // Сегодня 12:00, время 09:00 уже прошло → ошибка; 18:00 — ок
    expect(
      validateStudioReminderPrefs(
        prefs({ labRetest: { enabled: true, date: '2026-12-30', time: '09:00', label: '' } }),
        NOW,
      ),
    ).toBe('Дата и время пересдачи уже прошли — выберите будущие');
    expect(
      validateStudioReminderPrefs(
        prefs({ labRetest: { enabled: true, date: '2026-12-30', time: '18:00', label: '' } }),
        NOW,
      ),
    ).toBeNull();
    expect(
      validateStudioReminderPrefs(prefs({ labRetest: { enabled: false, date: '', time: '09:00', label: '' } }), NOW),
    ).toBeNull();
  });
});

describe('studio-reminders.engine — sync / cancel', () => {
  it('sync снимает старые id, ставит план и сохраняет только подтверждённые id', async () => {
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770100, 770101]));
    const p = prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' } });
    const plan = buildStudioReminderPlan(p, { now: NOW });
    const res = await syncStudioReminders(p, { now: NOW });
    expect(res).toEqual({ scheduled: 4, cancelled: 2, shifted: 0, ok: true });
    expect(cancelMock).toHaveBeenCalledTimes(2);
    expect(cancelMock).toHaveBeenCalledWith(770100);
    expect(cancelMock).toHaveBeenCalledWith(770101);
    expect(scheduleMock).toHaveBeenCalledTimes(4);
    expect(scheduleMock.mock.calls[0].slice(0, 4)).toEqual([plan[0].id, plan[0].title, plan[0].body, plan[0].atMs]);
    expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || '[]')).toEqual(plan.map((e) => e.id));

    // Повторный sync снимает ранее поставленные 4 id и ставит заново
    const second = await syncStudioReminders(p, { now: NOW });
    expect(second.cancelled).toBe(4);
    expect(cancelMock).toHaveBeenCalledTimes(6);
    expect(cancelMock).toHaveBeenCalledWith(plan[0].id);
    expect(second.scheduled).toBe(4);
    expect(second.ok).toBe(true);
  });

  it('sync с тихими часами: сдвиг отражается в shifted и в atMs вызова schedule', async () => {
    const p = prefs({
      weeklyCheckin: { enabled: true, weekday: 6, time: '23:30' },
      quietAware: true,
    });
    const res = await syncStudioReminders(p, { now: NOW, quietPrefs: QUIET });
    expect(res.scheduled).toBe(4);
    expect(res.shifted).toBe(4);
    expect(res.ok).toBe(true);
    const firstAt = scheduleMock.mock.calls[0][3];
    expect(new Date(firstAt).getHours()).toBe(8);
    expect(new Date(firstAt).getMinutes()).toBe(0);
    expect(ymdhm(firstAt)).toEqual([2027, 0, 4, 8, 0]);
  });

  it('web/отказ schedule: scheduled 0, ok false, сохранённые id пустые; исключения не бросаются', async () => {
    scheduleMock.mockResolvedValue(false);
    const p = prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' } });
    const web = await syncStudioReminders(p, { now: NOW });
    expect(web).toEqual({ scheduled: 0, cancelled: 0, shifted: 0, ok: false });
    expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || 'null')).toEqual([]);

    scheduleMock.mockReset();
    scheduleMock.mockRejectedValue(new Error('no plugin'));
    const thrown = await syncStudioReminders(p, { now: NOW });
    expect(thrown.scheduled).toBe(0);
    expect(thrown.ok).toBe(false);

    // Пустой план (всё выключено) — тоже честный 0/false
    scheduleMock.mockReset();
    scheduleMock.mockResolvedValue(true);
    const empty = await syncStudioReminders(defaultStudioReminderPrefs(), { now: NOW });
    expect(empty).toEqual({ scheduled: 0, cancelled: 0, shifted: 0, ok: false });
    expect(scheduleMock).not.toHaveBeenCalled();
  });

  it('sync: сбой записи id в хранилище не роняет', async () => {
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STUDIO_REMINDER_IDS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    const p = prefs({ weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' } });
    const res = await syncStudioReminders(p, { now: NOW });
    expect(res.scheduled).toBe(4);
    expect(res.ok).toBe(true);
  });

  it('cancelStudioReminders снимает сохранённые уникальные id и очищает ключ; отказ/мусор — 0', async () => {
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770000, 770000, 770300, 'x', -5]));
    const res = await cancelStudioReminders();
    expect(res).toEqual({ cancelled: 2 });
    expect(cancelMock).toHaveBeenCalledTimes(2);
    expect(cancelMock).toHaveBeenCalledWith(770000);
    expect(cancelMock).toHaveBeenCalledWith(770300);
    expect(localStorage.getItem(STUDIO_REMINDER_IDS_KEY)).toBeNull();

    expect(await cancelStudioReminders()).toEqual({ cancelled: 0 });

    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770301]));
    cancelMock.mockResolvedValue(false);
    expect(await cancelStudioReminders()).toEqual({ cancelled: 0 });
    expect(localStorage.getItem(STUDIO_REMINDER_IDS_KEY)).toBeNull();

    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, '{oops');
    expect(await cancelStudioReminders()).toEqual({ cancelled: 0 });
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify({ a: 1 }));
    expect(await cancelStudioReminders()).toEqual({ cancelled: 0 });
  });
});
