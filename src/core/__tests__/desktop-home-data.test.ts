/**
 * desktop-home-data.test.ts — read-only агрегатор домашнего «Пульта» (Windows desktop).
 *
 * Контракт: пустой/битый storage даёт честные нули без исключений; заполненный —
 * сходится с каноническими помощниками (питание, тренировки, напоминания, алерты);
 * `now` детерминирует дату, приветствие, окно недели и «сегодня».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDesktopHomeData, type DesktopHomeData } from '../desktop-home-data';
import { addFood, addWater } from '../../engines/nutrition-tracker.engine';
import { saveSessions, type WorkoutSession } from '../../engines/workout-logger.engine';
import { REMINDERS_KEY, defaultReminderPrefs, saveReminderPrefs } from '../reminders';

const NOW = new Date(2026, 10, 23, 10, 0, 0); // Пн 2026-11-23, 10:00 локального времени
const TODAY = '2026-11-23';
const YESTERDAY = '2026-11-22';
const WEEK_START = '2026-11-17'; // сегодня − 6 дней (граница 7-дневного окна включительно)
const OUTSIDE_WEEK = '2026-11-16'; // сегодня − 7 дней (уже вне окна)

function freezeNow(date: Date = NOW): Date {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(date);
  return date;
}

const SESSION_BASE: WorkoutSession = {
  sessionId: 'sess_base',
  date: TODAY,
  startTime: '18:00',
  endTime: '19:00',
  durationMin: 60,
  focus: 'Тренировка',
  exercises: [],
  totalVolume: 0,
  totalSets: 0,
  totalReps: 0,
  avgIntensity: 0,
  prCount: 0,
  notes: '',
  mesocycleWeek: 1,
};

function makeSession(patch: Partial<WorkoutSession> & Pick<WorkoutSession, 'sessionId' | 'date'>): WorkoutSession {
  return { ...SESSION_BASE, ...patch };
}

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('desktop-home-data: пустой storage', () => {
  it('возвращает честные нули, пустые напоминания и пустое имя', () => {
    freezeNow();
    const data = loadDesktopHomeData(NOW);

    expect(data).toEqual({
      date: TODAY,
      greetingKey: 'morning',
      name: '',
      macros: { date: TODAY, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 },
      workout: { weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null },
      reminders: [],
      alerts: { activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 },
      streakDays: 0,
      weekKcal: [0, 0, 0, 0, 0, 0, 0],
      weekProtein: [0, 0, 0, 0, 0, 0, 0],
    });
    expect(data.weekKcal).toHaveLength(7);
    expect(data.weekProtein).toHaveLength(7);
  });

  it('read-only: ничего не пишет в localStorage', () => {
    freezeNow();
    const before = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    loadDesktopHomeData(NOW);
    const after = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(after).toEqual(before);
  });

  it('без now берёт текущее время и локальную дату', () => {
    freezeNow(NOW);
    const data = loadDesktopHomeData();
    expect(data.date).toBe(TODAY);
    expect(data.greetingKey).toBe('morning');
  });
});

describe('desktop-home-data: greetingKey', () => {
  const cases: Array<[number, number, DesktopHomeData['greetingKey']]> = [
    [4, 59, 'night'],
    [5, 0, 'morning'],
    [11, 59, 'morning'],
    [12, 0, 'day'],
    [16, 59, 'day'],
    [17, 0, 'evening'],
    [21, 59, 'evening'],
    [22, 0, 'night'],
  ];

  it.each(cases)('%02d:%02d → %s', (hour, minute, expected) => {
    const at = new Date(2026, 10, 23, hour, minute, 0);
    freezeNow(at);
    expect(loadDesktopHomeData(at).greetingKey).toBe(expected);
  });
});

describe('desktop-home-data: заполненный storage', () => {
  function seedFilled(): void {
    // Питание: сегодня (2 приёма), вчера, граница окна и запись вне окна.
    addFood({
      date: TODAY,
      time: '08:00',
      meal: 'breakfast',
      name: 'Овсянка',
      amount: 200,
      kcal: 300,
      protein: 20,
      fat: 10,
      carbs: 30,
    });
    addFood({
      date: TODAY,
      time: '13:00',
      meal: 'lunch',
      name: 'Курица с рисом',
      amount: 350,
      kcal: 500,
      protein: 40,
      fat: 15,
      carbs: 50,
    });
    addFood({
      date: YESTERDAY,
      time: '09:00',
      meal: 'breakfast',
      name: 'Яйца',
      amount: 150,
      kcal: 400,
      protein: 30,
      fat: 12,
      carbs: 40,
    });
    addFood({
      date: WEEK_START,
      time: '19:00',
      meal: 'dinner',
      name: 'Рыба',
      amount: 200,
      kcal: 250,
      protein: 15,
      fat: 8,
      carbs: 20,
    });
    addFood({
      date: OUTSIDE_WEEK,
      time: '12:00',
      meal: 'lunch',
      name: 'Старое',
      amount: 100,
      kcal: 999,
      protein: 99,
      fat: 99,
      carbs: 99,
    });
    addWater(500);

    // Тренировки: сегодня, внутри окна, на границе окна, вне окна.
    saveSessions([
      makeSession({
        sessionId: 's-today',
        date: TODAY,
        focus: 'Грудь и трицепс',
        totalVolume: 5200.6,
        durationMin: 62,
        startTime: '18:00',
      }),
      makeSession({
        sessionId: 's-window',
        date: '2026-11-20',
        focus: 'Спина',
        totalVolume: 3100,
        durationMin: 55,
        startTime: '17:00',
      }),
      makeSession({
        sessionId: 's-edge',
        date: WEEK_START,
        focus: 'Ноги',
        totalVolume: 1000,
        durationMin: 40,
        startTime: '16:00',
      }),
      makeSession({
        sessionId: 's-outside',
        date: OUTSIDE_WEEK,
        focus: 'Плечи',
        totalVolume: 9999,
        durationMin: 45,
        startTime: '15:00',
      }),
    ]);

    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ name: '  Алексей  ', id: 'u1', role: 'user', settings: {} }),
    );

    // Напоминания: взвешивание, 3 приёма пищи, тренировка в Пн (2026-11-23 — понедельник).
    saveReminderPrefs({
      ...defaultReminderPrefs(),
      weigh: { enabled: true, time: '07:30' },
      meals: { enabled: true, times: ['08:00', '13:00', '19:30'] },
      workout: { enabled: true, time: '18:15', days: [0, 2, 4] },
    });

    // БАДы: два времени; инъекция по расписанию на сегодня; открытое назначение анализов.
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:30', smartEnabled: true, smartTime: '20:00' }),
    );
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 'inj1', substance: 'Тестостерон', dose: '100 мг', daysOfWeek: [0], active: true }]),
    );
    localStorage.setItem(
      'he_coach_lab_orders',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'lab1',
            athleteId: 'u1',
            markers: [{ code: 'TESTOSTERONE', name: 'Тестостерон' }],
            dueDate: '2026-11-30',
            comment: '',
            createdAt: '',
            updatedAt: '',
            doneAt: null,
          },
        ],
      }),
    );

    // Алерты: 2 активных симптома, 3 приёма из 4 за 7 дней, 2 предупреждения (1 высокое).
    localStorage.setItem(
      'he_symptom_diary',
      JSON.stringify([
        {
          date: TODAY,
          entries: [
            { date: TODAY, symptomId: 'fatigue', severity: 5, trend: 'stable' },
            { date: TODAY, symptomId: 'joint_pain', severity: 3, trend: 'improving' },
          ],
          overallScore: 4,
          symptomCount: 2,
        },
      ]),
    );
    localStorage.setItem(
      'he_symptom_assignments',
      JSON.stringify([
        {
          id: 'a1',
          symptomId: 'fatigue',
          substanceId: 's1',
          substanceName: 'Витамин D',
          dose: '1 капс',
          dateStarted: '2026-11-01',
          status: 'active',
        },
      ]),
    );
    localStorage.setItem(
      'he_symptom_intake_log',
      JSON.stringify([
        { date: '2026-11-20', assignmentId: 'a1', taken: true },
        { date: '2026-11-21', assignmentId: 'a1', taken: true },
        { date: '2026-11-22', assignmentId: 'a1', taken: true },
        { date: TODAY, assignmentId: 'a1', taken: false },
      ]),
    );
    localStorage.setItem(
      'he_drug_warnings',
      JSON.stringify({ date: TODAY, count: 2, highCount: 1, warnings: ['A+B'] }),
    );
  }

  it('агрегирует питание, тренировки, напоминания, алерты и недельные массивы', () => {
    freezeNow();
    seedFilled();

    const data = loadDesktopHomeData(NOW);

    expect(data.date).toBe(TODAY);
    expect(data.greetingKey).toBe('morning');
    expect(data.name).toBe('Алексей');

    expect(data.macros).toEqual({
      date: TODAY,
      kcal: 800,
      protein: 60,
      fat: 25,
      carbs: 80,
      waterMl: 500,
      entries: 2,
    });

    expect(data.workout).toEqual({
      weekSessions: 3,
      weekVolumeKg: 9301,
      trainedToday: true,
      lastSession: { date: TODAY, focus: 'Грудь и трицепс', totalVolume: 5200.6, durationMin: 62 },
    });

    expect(data.reminders).toEqual([
      { time: '07:30', title: 'Взвешивание', kind: 'weigh' },
      { time: '08:00', title: 'Завтрак', kind: 'meal' },
      { time: '08:30', title: 'БАДы', kind: 'supplement' },
      { time: '13:00', title: 'Обед', kind: 'meal' },
      { time: '18:15', title: 'Тренировка', kind: 'workout' },
      { time: '19:30', title: 'Ужин', kind: 'meal' },
      { time: '20:00', title: 'БАДы', kind: 'supplement' },
      { time: '', title: 'Инъекция', kind: 'injection' },
      { time: '', title: 'Анализы', kind: 'labs' },
    ]);

    expect(data.alerts).toEqual({ activeSymptoms: 2, adherence7d: 75, drugWarnings: 2, drugHigh: 1 });

    // Серия: сегодня + вчера = 2, дальше разрыв (21 ноября записей нет).
    expect(data.streakDays).toBe(2);

    // 7 дней от 2026-11-17 (самый старый) до 2026-11-23 (сегодня); 2026-11-16 не входит.
    expect(data.weekKcal).toEqual([250, 0, 0, 0, 0, 400, 800]);
    expect(data.weekProtein).toEqual([15, 0, 0, 0, 0, 30, 60]);
    expect(data.weekKcal).toHaveLength(7);
    expect(data.weekProtein).toHaveLength(7);
  });

  it('последняя тренировка вне 7-дневного окна: weekSessions 0, lastSession заполнен', () => {
    freezeNow();
    saveSessions([
      makeSession({
        sessionId: 's-old',
        date: '2026-10-01',
        focus: 'Ноги',
        totalVolume: 4200,
        durationMin: 70,
        startTime: '17:00',
      }),
    ]);

    const data = loadDesktopHomeData(NOW);

    expect(data.workout).toEqual({
      weekSessions: 0,
      weekVolumeKg: 0,
      trainedToday: false,
      lastSession: { date: '2026-10-01', focus: 'Ноги', totalVolume: 4200, durationMin: 70 },
    });
  });

  it('напоминание о тренировке только в выбранные дни недели', () => {
    freezeNow();
    saveReminderPrefs({
      ...defaultReminderPrefs(),
      workout: { enabled: true, time: '18:00', days: [1, 3] }, // Вт/Чт, а сегодня Пн
    });

    expect(loadDesktopHomeData(NOW).reminders).toEqual([]);
  });
});

describe('desktop-home-data: битые данные не роняют', () => {
  it('битый/чужой he_drug_warnings → нули без исключений', () => {
    freezeNow();
    const variants = [
      'not-json{{{',
      'null',
      '[]',
      '"строка"',
      JSON.stringify({ count: 'много', highCount: -5 }),
      JSON.stringify({ count: null }),
    ];
    for (const raw of variants) {
      localStorage.setItem('he_drug_warnings', raw);
      const data = loadDesktopHomeData(NOW);
      expect(data.alerts).toEqual({ activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 });
    }
  });

  it('битые ключи всех источников → честные нули и пустые списки', () => {
    freezeNow();
    const garbage: Record<string, string> = {
      [REMINDERS_KEY]: '{не json',
      he_food_log: '{"broken": true}',
      he_water_log: 'not-json',
      he_workout_log_v2: '{"not":"array"}',
      he_profile_v2: '{oops',
      he_sup_reminder_v1: '[]',
      he_injection_schedule: '"строка"',
      he_injection_diary: '{bad',
      he_coach_lab_orders: '{"version":99,"items":{}}',
      he_symptom_diary: '{"x":1}',
      he_symptom_assignments: '{"x":1}',
      he_symptom_intake_log: 'null',
      he_drug_warnings: 'not-json{{{',
    };
    for (const [key, value] of Object.entries(garbage)) localStorage.setItem(key, value);

    const data = loadDesktopHomeData(NOW);

    expect(data.name).toBe('');
    expect(data.macros).toEqual({ date: TODAY, kcal: 0, protein: 0, fat: 0, carbs: 0, waterMl: 0, entries: 0 });
    expect(data.workout).toEqual({ weekSessions: 0, weekVolumeKg: 0, trainedToday: false, lastSession: null });
    expect(data.reminders).toEqual([]);
    expect(data.alerts).toEqual({ activeSymptoms: 0, adherence7d: 0, drugWarnings: 0, drugHigh: 0 });
    expect(data.streakDays).toBe(0);
    expect(data.weekKcal).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(data.weekProtein).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('desktop-home-data: тихие часы в напоминаниях', () => {
  const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };

  it('дневные слоты 07:30/23:30 → 08:00; выключенные тихие часы — сырые времена', () => {
    freezeNow();
    saveReminderPrefs({
      ...defaultReminderPrefs(),
      weigh: { enabled: true, time: '07:30' },
      meals: { enabled: true, times: ['09:00', '13:00', '23:30'] },
    });
    expect(loadDesktopHomeData(NOW).reminders).toEqual([
      { time: '07:30', title: 'Взвешивание', kind: 'weigh' },
      { time: '09:00', title: 'Завтрак', kind: 'meal' },
      { time: '13:00', title: 'Обед', kind: 'meal' },
      { time: '23:30', title: 'Ужин', kind: 'meal' },
    ]);

    localStorage.setItem('he_notify_prefs_v1', JSON.stringify(quiet));
    expect(loadDesktopHomeData(NOW).reminders).toEqual([
      { time: '08:00', title: 'Взвешивание', kind: 'weigh' },
      { time: '08:00', title: 'Ужин', kind: 'meal' },
      { time: '09:00', title: 'Завтрак', kind: 'meal' },
      { time: '13:00', title: 'Обед', kind: 'meal' },
    ]);
  });

  it('тренировка Пн 23:30 → Вт 08:00: в понедельник её нет, во вторник — 08:00', () => {
    freezeNow();
    saveReminderPrefs({
      ...defaultReminderPrefs(),
      workout: { enabled: true, time: '23:30', days: [0] },
    });
    expect(loadDesktopHomeData(NOW).reminders).toEqual([{ time: '23:30', title: 'Тренировка', kind: 'workout' }]);

    localStorage.setItem('he_notify_prefs_v1', JSON.stringify(quiet));
    expect(loadDesktopHomeData(NOW).reminders).toEqual([]);
    const nextDay = new Date(2026, 10, 24, 10, 0, 0); // Вт 24.11.2026
    expect(loadDesktopHomeData(nextDay).reminders).toEqual([{ time: '08:00', title: 'Тренировка', kind: 'workout' }]);
  });

  it('БАДы 23:30 → 08:00 и сливаются с 08:00; выключено — сырые времена', () => {
    freezeNow();
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '23:30', smartEnabled: true, smartTime: '08:00' }),
    );
    expect(loadDesktopHomeData(NOW).reminders).toEqual([
      { time: '08:00', title: 'БАДы', kind: 'supplement' },
      { time: '23:30', title: 'БАДы', kind: 'supplement' },
    ]);

    localStorage.setItem('he_notify_prefs_v1', JSON.stringify(quiet));
    expect(loadDesktopHomeData(NOW).reminders).toEqual([{ time: '08:00', title: 'БАДы', kind: 'supplement' }]);
  });
});
