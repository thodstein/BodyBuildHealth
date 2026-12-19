/**
 * reminders.test.ts — ежедневные напоминания: префы, id, слоты расписания.
 *
 * Контракт: id этого блока не пересекаются с напоминаниями курса (41000), а
 * выключенное напоминание не оставляет «фантомных» слотов после пересохранения.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  REMINDERS_ID_BASE,
  REMINDERS_KEY,
  allReminderIds,
  dailySlots,
  defaultReminderPrefs,
  loadReminderPrefs,
  mealId,
  parseReminderTime,
  saveReminderPrefs,
  saveReminderPrefsChecked,
  summarizeOtherReminderChannels,
  weighId,
  weeklySlots,
  workoutId,
  type ReminderPrefs,
} from '../reminders';

function prefs(patch: Partial<ReminderPrefs> = {}): ReminderPrefs {
  return { ...defaultReminderPrefs(), ...patch };
}

beforeEach(() => {
  localStorage.clear();
});

describe('префы напоминаний', () => {
  it('по умолчанию всё выключено', () => {
    const d = defaultReminderPrefs();
    expect(d.weigh.enabled).toBe(false);
    expect(d.meals.enabled).toBe(false);
    expect(d.workout.enabled).toBe(false);
  });

  it('битый storage не роняет чтение', () => {
    localStorage.setItem(REMINDERS_KEY, '{не json');
    const p = loadReminderPrefs();
    expect(p.weigh.time).toBe('08:00');
    expect(p.meals.times).toHaveLength(3);
  });

  it('частичный storage добивается дефолтами', () => {
    localStorage.setItem(REMINDERS_KEY, JSON.stringify({ weigh: { enabled: true, time: '07:30' } }));
    const p = loadReminderPrefs();
    expect(p.weigh).toEqual({ enabled: true, time: '07:30' });
    expect(p.meals.times).toEqual(['09:00', '13:00', '19:00']);
    expect(p.workout.days).toEqual([0, 2, 4]);
  });

  it('save → load сохраняет значения', () => {
    const next = prefs({
      weigh: { enabled: true, time: '06:45' },
      workout: { enabled: true, time: '19:30', days: [1, 3] },
    });
    saveReminderPrefs(next);
    expect(loadReminderPrefs()).toEqual(next);
  });

  it('saveReminderPrefsChecked: true при успешной записи, false при квоте — старые префы не затёрты', () => {
    const before = prefs({ weigh: { enabled: true, time: '06:45' } });
    expect(saveReminderPrefsChecked(before)).toBe(true);
    expect(loadReminderPrefs()).toEqual(before);

    const next = prefs({
      weigh: { enabled: true, time: '09:15' },
      meals: { enabled: true, times: ['08:00', '13:00', '20:00'] },
    });
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(saveReminderPrefsChecked(next)).toBe(false);
      // Совместимая обёртка не бросает и тоже ничего не портит.
      expect(() => saveReminderPrefs(next)).not.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(loadReminderPrefs()).toEqual(before);
  });

  it('saveReminderPrefsChecked: расхождение read-back при доступном getItem → false', () => {
    const next = prefs({ weigh: { enabled: true, time: '07:20' } });
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === REMINDERS_KEY) return JSON.stringify(prefs({ weigh: { enabled: false, time: '08:00' } }));
      return null;
    });
    try {
      expect(saveReminderPrefsChecked(next)).toBe(false);
    } finally {
      getSpy.mockRestore();
    }
  });
});

describe('время', () => {
  it('парсит HH:MM и ограничивает диапазон', () => {
    expect(parseReminderTime('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseReminderTime('99:99')).toEqual({ hour: 23, minute: 59 });
    expect(parseReminderTime('мусор', 8)).toEqual({ hour: 8, minute: 0 });
  });
});

describe('id и слоты', () => {
  it('id уникальны и не пересекаются с напоминаниями курса (41000)', () => {
    const ids = allReminderIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.min(...ids)).toBe(REMINDERS_ID_BASE);
    // 41000..41006 — дни инъекций
    expect(ids.every((id) => id >= 42000)).toBe(true);
  });

  it('взвешивание — один ежедневный слот', () => {
    const slots = dailySlots(prefs({ weigh: { enabled: true, time: '08:15' } }));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ id: weighId(), kind: 'weigh', hour: 8, minute: 15 });
  });

  it('приёмы пищи — три ежедневных слота со своими временами', () => {
    const slots = dailySlots(prefs({ meals: { enabled: true, times: ['07:00', '12:30', '18:45'] } }));
    expect(slots.map((s) => s.id)).toEqual([mealId(0), mealId(1), mealId(2)]);
    expect(slots.map((s) => `${s.hour}:${s.minute}`)).toEqual(['7:0', '12:30', '18:45']);
  });

  it('выключенные напоминания не дают слотов', () => {
    expect(dailySlots(prefs())).toEqual([]);
    expect(weeklySlots(prefs())).toEqual([]);
  });

  it('тренировка — по слоту на каждый выбранный день, Пн=0 → Capacitor 2', () => {
    const slots = weeklySlots(prefs({ workout: { enabled: true, time: '18:00', days: [0, 6] } }));
    expect(slots).toHaveLength(2);
    expect(slots[0]).toMatchObject({ id: workoutId(0), weekday: 2, hour: 18, minute: 0 });
    expect(slots[1]).toMatchObject({ id: workoutId(6), weekday: 1 });
  });
});

describe('сводка других каналов напоминаний', () => {
  const now = new Date(2026, 11, 16, 12, 0, 0); // среда, 16.12.2026

  it('пустое/битое хранилище → нули и выключенные статусы, без падений', () => {
    expect(summarizeOtherReminderChannels(now)).toEqual({
      pharma: { enabled: false, days: 0, time: '09:00' },
      supplements: { enabled: false, count: 0, times: [] },
      injections: { active: 0, dueToday: 0, missed: 0 },
      labOrders: { open: 0, overdue: 0 },
      coachTasks: { enabled: false },
      strengthSport: { scheduled: 0 },
    });

    for (const key of [
      'he_pharma_remind_v1',
      'he_sup_reminder_v1',
      'he_injection_schedule',
      'he_injection_diary',
      'he_coach_lab_orders',
      'he_coach_reminders',
      'he_ss_reminder_ids_v1',
    ]) {
      localStorage.setItem(key, '{битый json');
    }
    expect(summarizeOtherReminderChannels(now)).toMatchObject({
      pharma: { enabled: false, days: 0 },
      supplements: { enabled: false, count: 0 },
      injections: { active: 0, dueToday: 0, missed: 0 },
      labOrders: { open: 0, overdue: 0 },
      coachTasks: { enabled: false },
      strengthSport: { scheduled: 0 },
    });
  });

  it('собирает статусы курса, добавок, расписания инъекций, назначений анализов, тренера и силового плана', () => {
    localStorage.setItem('he_pharma_remind_v1', JSON.stringify({ enabled: true, time: '08:30', days: [0, 2, 4] }));
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:00', smartEnabled: true, smartTime: '20:00' }),
    );
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'sch_1', substance: 'Тестостерон', dose: '100 мг', daysOfWeek: [2], active: true },
        { id: 'sch_2', substance: 'Нандролон', dose: '50 мг', daysOfWeek: [0], active: false },
      ]),
    );
    localStorage.setItem(
      'he_coach_lab_orders',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'l_over',
            athleteId: 'a1',
            markers: [{ code: 'ALT', name: 'АЛТ' }],
            dueDate: '2026-12-10',
            comment: '',
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
            doneAt: null,
          },
          {
            id: 'l_open',
            athleteId: 'a1',
            markers: [{ code: 'FERRITIN', name: 'Ферритин' }],
            dueDate: '2026-12-20',
            comment: '',
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
            doneAt: null,
          },
          {
            id: 'l_done',
            athleteId: 'a1',
            markers: [{ code: 'LDL', name: 'ЛПНП' }],
            dueDate: '2026-12-01',
            comment: '',
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
            doneAt: '2026-12-02T10:00:00.000Z',
          },
        ],
      }),
    );
    localStorage.setItem(
      'he_coach_reminders',
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-12-01T10:00:00.000Z' }),
    );
    localStorage.setItem('he_ss_reminder_ids_v1', JSON.stringify([640000, 640001, 699999, 'x', 640001]));

    const summary = summarizeOtherReminderChannels(now);
    expect(summary.pharma).toEqual({ enabled: true, days: 3, time: '08:30' });
    expect(summary.supplements).toEqual({ enabled: true, count: 2, times: ['08:00', '20:00'] });
    // Расписание: один активный пункт на среду (сегодня), записи в дневнике нет → пропуск 1.
    expect(summary.injections).toEqual({ active: 1, dueToday: 1, missed: 1 });
    expect(summary.labOrders).toEqual({ open: 2, overdue: 1 });
    expect(summary.coachTasks).toEqual({ enabled: true });
    expect(summary.strengthSport).toEqual({ scheduled: 2 });
  });

  it('дневник инъекций закрывает пропуск; выключенные настройки и битые границы нормализуются', () => {
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 'sch_1', substance: 'Тестостерон', dose: '100 мг', daysOfWeek: [2], active: true }]),
    );
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([
        {
          id: 'i1',
          date: '2026-12-16',
          substance: 'Тестостерон',
          dose: '100 мг',
          zone: 'glute_dorsal',
          side: 'left',
          volumeMl: 1,
          needleGauge: '23G',
          technique: 'im',
          painLevel: 0,
          pipLevel: 0,
          swelling: 0,
          redness: false,
          lump: false,
          bruise: false,
        },
      ]),
    );
    expect(summarizeOtherReminderChannels(now).injections).toEqual({ active: 1, dueToday: 1, missed: 0 });

    localStorage.setItem('he_pharma_remind_v1', JSON.stringify({ enabled: false, time: '25:99', days: 'не массив' }));
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: false, time: '00:00', smartEnabled: false, smartTime: '00:00' }),
    );
    localStorage.setItem('he_coach_reminders', JSON.stringify({ version: 2, enabled: true }));

    const summary = summarizeOtherReminderChannels(now);
    expect(summary.pharma).toEqual({ enabled: false, days: 2, time: '09:00' });
    expect(summary.supplements).toEqual({ enabled: false, count: 0, times: [] });
    expect(summary.coachTasks).toEqual({ enabled: false });
  });
});
