/**
 * combat-reminders-2026-12-26.test.ts — P1-2: напоминания и календарь единоборств.
 *
 * Чистое планирование окон (7/3/1/0, настройки/выкл, прошедшие, дедуп, RU-текст,
 * ICS) и best-effort адаптер локальных уведомлений (preview web / scheduled APK /
 * denied / unsupported / error / disabled / cancel) с инжектируемыми deps.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const desktopMocks = vi.hoisted(() => ({
  desktopScheduleNotification: vi.fn(async (..._args: unknown[]) => true),
  desktopCancelNotifications: vi.fn(async (..._args: unknown[]) => true),
}));

const nativePluginMocks = vi.hoisted(() => ({
  checkPermissions: vi.fn(async () => ({ display: 'granted' })),
  requestPermissions: vi.fn(async () => ({ display: 'granted' })),
  schedule: vi.fn(async (..._args: unknown[]) => ({ notifications: [] })),
  cancel: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: nativePluginMocks }));

vi.mock('../../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    desktopScheduleNotification: desktopMocks.desktopScheduleNotification,
    desktopCancelNotifications: desktopMocks.desktopCancelNotifications,
  };
});

import { resetAppPlatformCache } from '../../../core/app-platform';
import {
  COMBAT_REMINDER_ID_BASE,
  COMBAT_REMINDER_IDS_KEY,
  COMBAT_REMINDER_SCHEDULE_KEY,
  COMBAT_REMINDER_SETTINGS_KEY,
  buildCombatRemindersIcs,
  cancelCombatReminders,
  combatRemindersIcsFilename,
  formatCombatReminderNotification,
  formatCombatReminderText,
  formatCombatReminderWhen,
  loadCombatReminderSchedule,
  loadCombatReminderSettings,
  loadTrackedCombatReminderIds,
  planCombatReminders,
  saveCombatReminderSchedule,
  saveCombatReminderSettings,
  syncCombatReminders,
  validateCombatReminderSettings,
  type CombatReminderSettings,
} from '../combat-reminders';
import type { CombatPlan } from '../combat.types';

const fight = (date: string, name = 'Кубок', id = 'f1') => ({ id, date, name });
const baseSettings: CombatReminderSettings = { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 };

beforeEach(() => {
  desktopMocks.desktopScheduleNotification.mockReset().mockResolvedValue(true);
  desktopMocks.desktopCancelNotifications.mockReset().mockResolvedValue(true);
  nativePluginMocks.checkPermissions.mockClear();
  nativePluginMocks.requestPermissions.mockClear();
  nativePluginMocks.schedule.mockClear();
  nativePluginMocks.cancel.mockClear();
});

const makePlan = (over: Record<string, unknown> = {}): CombatPlan =>
  ({
    id: 'cb_rem_plan',
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks: 6,
    patternId: 'combat_3',
    rationale: [],
    weeksData: [
      { week: 1, phase: 'accumulation', sessions: [] },
      { week: 2, phase: 'accumulation', sessions: [] },
      {
        week: 3,
        phase: 'accumulation',
        testWeek: true,
        sessions: [{ day: 1, week: 3, sessionTag: 'test', character: 'лёг', exercises: [] }],
      },
      { week: 4, phase: 'transmutation', sessions: [] },
      {
        week: 5,
        phase: 'realization',
        testWeek: true,
        sessions: [{ day: 1, week: 5, sessionTag: 'upper_power', character: 'тяж', exercises: [] }],
      },
      { week: 6, phase: 'taper', sessions: [] },
    ],
    inputSnapshot: {
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      startDate: '2027-02-01',
      fightDate: '2027-03-15',
      taperWeeks: 2,
      weightCutProtocol: { weighInType: 'day_before_24h' },
      ...over,
    },
  }) as any;

describe('combat-reminders · validateCombatReminderSettings', () => {
  it('дефолт, нормализация окон/часа, ошибки', () => {
    expect(validateCombatReminderSettings({})).toEqual({
      ok: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    });
    expect(validateCombatReminderSettings({ enabled: true, leadDays: [1, 7, 1, 3, 0], hour: 18 })).toEqual({
      ok: true,
      settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 18 },
    });
    expect(validateCombatReminderSettings({ enabled: false, leadDays: [] })).toEqual({
      ok: true,
      settings: { enabled: false, leadDays: [], hour: 9 },
    });
    expect(validateCombatReminderSettings(null).ok).toBe(false);
    expect(validateCombatReminderSettings({ enabled: 'yes' }).ok).toBe(false);
    expect(validateCombatReminderSettings({ leadDays: '7' }).ok).toBe(false);
    expect(validateCombatReminderSettings({ leadDays: [7, 31] }).ok).toBe(false);
    expect(validateCombatReminderSettings({ leadDays: [-1] }).ok).toBe(false);
    expect(validateCombatReminderSettings({ leadDays: [1.5] }).ok).toBe(false);
    expect(validateCombatReminderSettings({ hour: 24 }).ok).toBe(false);
    expect(validateCombatReminderSettings({ hour: 9.5 }).ok).toBe(false);
    const emptyEnabled = validateCombatReminderSettings({ enabled: true, leadDays: [] });
    expect(emptyEnabled.ok).toBe(false);
    if (!emptyEnabled.ok) expect(emptyEnabled.error).toContain('выберите хотя бы одно окно');
  });
});

describe('combat-reminders · planCombatReminders', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('бой журнала: 4 окна 7/3/1/0, RU-текст, сортировка, id из 660000, детерминизм', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    const res = planCombatReminders(null, fights, { todayIso: '2027-03-01' });
    expect(res.map((r) => ({ date: r.date, lead: r.leadDays, daysLeft: r.daysLeft, kind: r.kind }))).toEqual([
      { date: '2027-03-08', lead: 7, daysLeft: 7, kind: 'fight' },
      { date: '2027-03-12', lead: 3, daysLeft: 11, kind: 'fight' },
      { date: '2027-03-14', lead: 1, daysLeft: 13, kind: 'fight' },
      { date: '2027-03-15', lead: 0, daysLeft: 14, kind: 'fight' },
    ]);
    expect(res.map((r) => ({ key: r.key, id: r.id, sourceId: r.sourceId, atISO: r.atISO, title: r.title }))).toEqual([
      {
        key: 'fight_f1@2027-03-08',
        id: COMBAT_REMINDER_ID_BASE,
        sourceId: 'fight_f1',
        atISO: '2027-03-08T09:00:00',
        title: 'Бой: через 7 дн.',
      },
      {
        key: 'fight_f1@2027-03-12',
        id: COMBAT_REMINDER_ID_BASE + 1,
        sourceId: 'fight_f1',
        atISO: '2027-03-12T09:00:00',
        title: 'Бой: через 3 дн.',
      },
      {
        key: 'fight_f1@2027-03-14',
        id: COMBAT_REMINDER_ID_BASE + 2,
        sourceId: 'fight_f1',
        atISO: '2027-03-14T09:00:00',
        title: 'Бой: через 1 дн.',
      },
      {
        key: 'fight_f1@2027-03-15',
        id: COMBAT_REMINDER_ID_BASE + 3,
        sourceId: 'fight_f1',
        atISO: '2027-03-15T09:00:00',
        title: 'Бой: сегодня',
      },
    ]);
    expect(res[0].body).toBe('Бой: Кубок · 2027-03-15');
    expect(res[0].text).toBe('Бой: Кубок');
    expect(res[0].atMs).toBe(new Date(2027, 2, 8, 9, 0, 0, 0).getTime());
    expect(new Set(res.map((r) => r.key)).size).toBe(4);
    expect(planCombatReminders(null, fights, { todayIso: '2027-03-01' })).toEqual(res);
  });

  it('прошедшие окна отсекаются; после события — пусто', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    const res = planCombatReminders(null, fights, { todayIso: '2027-03-13' });
    expect(res.map((r) => ({ date: r.date, lead: r.leadDays, daysLeft: r.daysLeft }))).toEqual([
      { date: '2027-03-14', lead: 1, daysLeft: 1 },
      { date: '2027-03-15', lead: 0, daysLeft: 2 },
    ]);
    expect(planCombatReminders(null, fights, { todayIso: '2027-03-16' })).toEqual([]);
  });

  it('настройки: выкл → [], своё окно/час, дубли дедуплицируются, битые → дефолт', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    expect(planCombatReminders(null, fights, { todayIso: '2027-03-01', settings: { enabled: false } })).toEqual([]);
    const custom = planCombatReminders(null, fights, {
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [3, 0, 3], hour: 18 },
    });
    expect(custom.map((r) => ({ date: r.date, lead: r.leadDays, atISO: r.atISO }))).toEqual([
      { date: '2027-03-12', lead: 3, atISO: '2027-03-12T18:00:00' },
      { date: '2027-03-15', lead: 0, atISO: '2027-03-15T18:00:00' },
    ]);
    expect(custom[0].atMs).toBe(new Date(2027, 2, 12, 18, 0, 0, 0).getTime());
    // битые настройки не роняют планировщик: безопасный дефолт 7/3/1/0
    const broken = planCombatReminders(null, fights, { todayIso: '2027-03-01', settings: { hour: 99 } as any });
    expect(broken).toHaveLength(4);
  });

  it('дедуп по id/дате: дубли журнала не удваивают, бой журнала подавляет plan_fight на ту же дату', () => {
    const dupFights = [
      { id: 'f1', date: '2027-03-15', name: 'Кубок' },
      { id: 'f1', date: '2027-03-15', name: 'Кубок' },
    ];
    const dup = planCombatReminders(null, dupFights, { todayIso: '2027-03-01' });
    expect(dup).toHaveLength(4);
    expect(new Set(dup.map((r) => r.key)).size).toBe(4);

    const plan = makePlan({ taperWeeks: 1 });
    const res = planCombatReminders(plan, [fight('2027-03-15', 'Кубок', 'f1')], {
      todayIso: '2027-03-02',
      settings: { enabled: true, leadDays: [0] },
    });
    expect(res.map((r) => ({ kind: r.kind, date: r.date, sourceId: r.sourceId }))).toEqual([
      { kind: 'taper', date: '2027-03-08', sourceId: 'taper_2027-03-15' },
      { kind: 'weighin', date: '2027-03-14', sourceId: 'weighin_2027-03-15' },
      { kind: 'fight', date: '2027-03-15', sourceId: 'fight_f1' },
    ]);
    expect(res.some((r) => r.sourceId.startsWith('plan_fight_'))).toBe(false);
    expect(res[2].body).toContain('Кубок');
  });

  it('тестовая неделя: датированная даёт окна, без старта — не планируется', () => {
    const plan = makePlan();
    const res = planCombatReminders(plan, [], { todayIso: '2027-02-08', settings: { enabled: true, leadDays: [0] } });
    expect(res.map((r) => `${r.kind}:${r.date}`)).toEqual([
      'test:2027-02-15',
      'taper:2027-03-01',
      'test:2027-03-01',
      'weighin:2027-03-14',
      'fight:2027-03-15',
    ]);
    expect(res[0].title).toBe('Тестовая неделя: сегодня');
    expect(res[2].text).toBe('Тестовая неделя 5');

    const undated = makePlan({ startDate: undefined, fightDate: undefined });
    expect(planCombatReminders(undated, [], { todayIso: '2027-02-08' })).toEqual([]);
  });

  it('maxItems ограничивает и нумерует id последовательно; maxItems=0 → []', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    const res = planCombatReminders(null, fights, { todayIso: '2027-03-01', maxItems: 2 });
    expect(res).toHaveLength(2);
    expect(res.map((r) => r.id)).toEqual([COMBAT_REMINDER_ID_BASE, COMBAT_REMINDER_ID_BASE + 1]);
    expect(res[1].date).toBe('2027-03-12');
    expect(planCombatReminders(null, fights, { todayIso: '2027-03-01', maxItems: 0 })).toEqual([]);
  });

  it('тихие часы: hour 23 с окном 22:00–08:00 → следующий день 08:00 (atMs совпадает); выключено — прежние atISO', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const now = new Date(2027, 2, 1, 12, 0, 0).getTime();
    const shifted = planCombatReminders(null, fights, {
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [3, 0], hour: 23 },
      quietPrefs: quiet,
      now,
    });
    expect(shifted.map((r) => ({ date: r.date, atISO: r.atISO }))).toEqual([
      { date: '2027-03-13', atISO: '2027-03-13T08:00:00' },
      { date: '2027-03-16', atISO: '2027-03-16T08:00:00' },
    ]);
    expect(shifted.map((r) => r.atMs)).toEqual([
      new Date(2027, 2, 13, 8, 0, 0).getTime(),
      new Date(2027, 2, 16, 8, 0, 0).getTime(),
    ]);
    // Ключ дедупа/окно остаются по исходной дате окна, а не по сдвинутой дате.
    expect(shifted.map((r) => r.key)).toEqual(['fight_f1@2027-03-12', 'fight_f1@2027-03-15']);
    expect(shifted.map((r) => r.leadDays)).toEqual([3, 0]);

    // Выключенные тихие часы — прежние дата/atISO/atMs.
    const raw = planCombatReminders(null, fights, {
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [3, 0], hour: 23 },
      quietPrefs: { ...quiet, quietEnabled: false },
      now,
    });
    expect(raw.map((r) => r.date)).toEqual(['2027-03-12', '2027-03-15']);
    expect(raw.map((r) => r.atISO)).toEqual(['2027-03-12T23:00:00', '2027-03-15T23:00:00']);
    expect(raw.map((r) => r.atMs)).toEqual([
      new Date(2027, 2, 12, 23, 0, 0).getTime(),
      new Date(2027, 2, 15, 23, 0, 0).getTime(),
    ]);
  });

  it('тихие часы из localStorage и no-resurrect: прошедший сегодняшний слот 07:00 не переносится на завтра и не планируется', () => {
    const fights = [fight('2027-03-12', 'Бой', 'f1')];
    localStorage.setItem(
      'he_notify_prefs_v1',
      JSON.stringify({ quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' }),
    );
    const res = planCombatReminders(null, fights, {
      todayIso: '2027-03-12',
      settings: { enabled: true, leadDays: [0], hour: 7 },
      now: new Date(2027, 2, 12, 9, 0, 0).getTime(),
    });
    expect(res).toEqual([]);

    // А вечерний слот сегодня 23:00, чей естественный конец тихих часов ещё впереди, переносится на 08:00.
    const evening = planCombatReminders(null, fights, {
      todayIso: '2027-03-12',
      settings: { enabled: true, leadDays: [0], hour: 23 },
      now: new Date(2027, 2, 12, 12, 0, 0).getTime(),
    });
    expect(evening).toHaveLength(1);
    expect(evening[0].date).toBe('2027-03-13');
    expect(evening[0].atISO).toBe('2027-03-13T08:00:00');
    expect(evening[0].key).toBe('fight_f1@2027-03-12');
  });

  it('тихие часы: сдвиг через полночь не теряется при resync-дате (lead 3, 23:00 → 08:00 следующего дня)', () => {
    const fights = [fight('2027-03-15', 'Кубок', 'f1')];
    const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };
    const settings = { enabled: true, leadDays: [3], hour: 23 };
    // Окно 2027-03-12 23:00 сдвинуто на 2027-03-13 08:00; в 07:00 оно ещё впереди.
    const early = planCombatReminders(null, fights, {
      todayIso: '2027-03-13',
      settings,
      quietPrefs: quiet,
      now: new Date(2027, 2, 13, 7, 0, 0).getTime(),
    });
    expect(early).toHaveLength(1);
    expect(early[0].date).toBe('2027-03-13');
    expect(early[0].atISO).toBe('2027-03-13T08:00:00');
    expect(early[0].atMs).toBe(new Date(2027, 2, 13, 8, 0, 0).getTime());
    expect(early[0].key).toBe('fight_f1@2027-03-12');
    expect(early[0].leadDays).toBe(3);
    expect(early[0].daysLeft).toBe(0);

    // В 09:00 тот же сдвинутый момент уже прошёл — не планируется.
    const late = planCombatReminders(null, fights, {
      todayIso: '2027-03-13',
      settings,
      quietPrefs: quiet,
      now: new Date(2027, 2, 13, 9, 0, 0).getTime(),
    });
    expect(late).toEqual([]);
  });

  it('прошедший сегодняшний слот без тихих часов тоже не планируется', () => {
    const fights = [fight('2027-03-12', 'Бой', 'f1')];
    const past = planCombatReminders(null, fights, {
      todayIso: '2027-03-12',
      settings: { enabled: true, leadDays: [0], hour: 7 },
      quietPrefs: null,
      now: new Date(2027, 2, 12, 9, 0, 0).getTime(),
    });
    expect(past).toEqual([]);
    const future = planCombatReminders(null, fights, {
      todayIso: '2027-03-12',
      settings: { enabled: true, leadDays: [0], hour: 10 },
      quietPrefs: null,
      now: new Date(2027, 2, 12, 9, 0, 0).getTime(),
    });
    expect(future).toHaveLength(1);
    expect(future[0].atISO).toBe('2027-03-12T10:00:00');
  });
});

describe('combat-reminders · форматирование RU', () => {
  it('formatCombatReminderWhen / Notification / Text', () => {
    expect(formatCombatReminderWhen(0)).toBe('сегодня');
    expect(formatCombatReminderWhen(1)).toBe('через 1 дн.');
    expect(formatCombatReminderWhen(7)).toBe('через 7 дн.');
    expect(
      formatCombatReminderNotification({
        kind: 'weighin',
        text: 'Взвешивание за 24 ч до боя',
        eventDate: '2027-03-15',
        leadDays: 1,
      }),
    ).toEqual({ title: 'Взвешивание: через 1 дн.', body: 'Взвешивание за 24 ч до боя · 2027-03-15' });
    expect(
      formatCombatReminderText({
        kind: 'taper',
        text: 'Тапер 2 нед к бою 2027-03-15',
        eventDate: '2027-03-15',
        leadDays: 0,
      }),
    ).toBe('Тапер: сегодня — Тапер 2 нед к бою 2027-03-15 · 2027-03-15');
  });
});

describe('combat-reminders · ICS', () => {
  it('VCALENDAR/VEVENT/VALARM, экранирование, CRLF, без BOM, детерминированный DTSTAMP', () => {
    const fights = [fight('2027-03-15', 'Кубок, финал; тест', 'f1')];
    const list = planCombatReminders(null, fights, {
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [3, 0] },
    });
    const ics = buildCombatRemindersIcs(list, { todayIso: '2027-03-01' });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR')).toBe(true);
    expect(ics.startsWith('\uFEFF')).toBe(false);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTAMP:20270301T000000Z');
    expect(ics).toContain('UID:cb-rem-fight_f1-3-2027-03-12@bodybuild');
    expect(ics).toContain('SUMMARY:Бой: Кубок\\, финал\\; тест (через 3 дн.)');
    expect(ics).toContain('DESCRIPTION:Бой: Кубок\\, финал\\; тест. Дата события: 2027-03-15. Окно: за 3 дн.');
    expect(ics).toContain('TRIGGER:PT0M');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(buildCombatRemindersIcs(list, { todayIso: '2027-03-01' })).toBe(ics);

    const withAlarm = buildCombatRemindersIcs(list, {
      todayIso: '2027-03-01',
      alarmMinutesBefore: 30,
      durationMinutes: 60,
    });
    expect(withAlarm).toContain('TRIGGER:-PT30M');
    expect(withAlarm.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(combatRemindersIcsFilename('2027-03-01')).toBe('combat-reminders-2027-03-01.ics');
    expect(buildCombatRemindersIcs([], { todayIso: '2027-03-01' })).toContain('END:VCALENDAR');
    expect(buildCombatRemindersIcs([], { todayIso: '2027-03-01' })).not.toContain('BEGIN:VEVENT');
  });
});

describe('combat-reminders · storage', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('настройки: round-trip, битый JSON → дефолт, ошибка записи → false', () => {
    expect(loadCombatReminderSettings()).toEqual(baseSettings);
    const custom: CombatReminderSettings = { enabled: true, leadDays: [3, 0], hour: 18 };
    expect(saveCombatReminderSettings(custom)).toBe(true);
    expect(localStorage.getItem(COMBAT_REMINDER_SETTINGS_KEY)).toBe(JSON.stringify(custom));
    expect(loadCombatReminderSettings()).toEqual(custom);

    expect(saveCombatReminderSettings({ enabled: true, leadDays: [], hour: 9 })).toBe(false);
    expect(loadCombatReminderSettings()).toEqual(custom);

    localStorage.setItem(COMBAT_REMINDER_SETTINGS_KEY, '{oops');
    expect(loadCombatReminderSettings()).toEqual(baseSettings);
    localStorage.setItem(COMBAT_REMINDER_SETTINGS_KEY, JSON.stringify({ enabled: 'x', hour: 100 }));
    expect(loadCombatReminderSettings()).toEqual(baseSettings);

    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COMBAT_REMINDER_SETTINGS_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    try {
      expect(saveCombatReminderSettings(custom)).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('расписание: round-trip в he_combat_reminder_schedule_v1, битые/дублирующиеся записи отсеиваются', () => {
    const list = planCombatReminders(null, [fight('2027-03-15', 'Кубок', 'f1')], { todayIso: '2027-03-01' });
    const schedule = { version: 1 as const, todayIso: '2027-03-01', settings: baseSettings, reminders: list };
    expect(saveCombatReminderSchedule(schedule)).toBe(true);
    expect(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY)).toBeTruthy();
    expect(loadCombatReminderSchedule()).toEqual(schedule);

    const corrupted = {
      version: 1,
      todayIso: '2027-03-01',
      settings: baseSettings,
      reminders: [list[0], { ...list[0] }, { ...list[1], id: 1 }, { ...list[2], date: '2027-02-30' }, null, 'x'],
    };
    localStorage.setItem(COMBAT_REMINDER_SCHEDULE_KEY, JSON.stringify(corrupted));
    const clean = loadCombatReminderSchedule();
    expect(clean?.reminders.map((r) => r.key)).toEqual([list[0].key]);

    localStorage.setItem(COMBAT_REMINDER_SCHEDULE_KEY, '{bad');
    expect(loadCombatReminderSchedule()).toBeNull();
    expect(saveCombatReminderSchedule({ ...schedule, todayIso: 'bad' })).toBe(false);
  });
});

describe('combat-reminders · syncCombatReminders (best-effort)', () => {
  const fights = [fight('2027-03-15', 'Кубок', 'f1')];
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('web без deps → preview, расписание сохранено, честный note про .ics/APK', async () => {
    const res = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
    });
    expect(res.status).toBe('preview');
    expect(res.scheduled).toBe(0);
    expect(res.ids).toEqual([]);
    expect(res.reminders).toHaveLength(4);
    expect(res.persisted).toBe(true);
    expect(res.note).toContain('В вебе системные уведомления не отправляются');
    expect(res.note).toContain('.ics');
    const saved = loadCombatReminderSchedule();
    expect(saved?.reminders).toHaveLength(4);
    expect(saved?.settings).toEqual(baseSettings);
    expect(saved?.todayIso).toBe('2027-03-01');
  });

  it('native: granted → отмена старых tracked, постановка всех окон, tracked id сохранены; повторный синк пересобирает', async () => {
    const cancel = vi.fn(async (_ids: number[]) => undefined);
    const schedule = vi.fn(async (_items: any[]) => ({ ok: true }));
    const getCapability = vi.fn(async () => ({ permission: 'granted' as const }));
    const deps = { isNative: () => true, getCapability, schedule, cancel };
    const res = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps,
    });
    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(4);
    expect(res.ids).toEqual([660000, 660001, 660002, 660003]);
    expect(res.note).toBe('Запланировано: 4');
    expect(res.persisted).toBe(true);
    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).toHaveBeenCalledTimes(1);
    const items = schedule.mock.calls[0][0] as any[];
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({
      id: 660000,
      title: 'Бой: через 7 дн.',
      body: 'Бой: Кубок · 2027-03-15',
    });
    expect(items[0].at).toBeInstanceOf(Date);
    expect(items[0].at.getTime()).toBe(new Date(2027, 2, 8, 9, 0, 0, 0).getTime());
    expect(loadTrackedCombatReminderIds()).toEqual([660000, 660001, 660002, 660003]);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBe(JSON.stringify([660000, 660001, 660002, 660003]));

    schedule.mockClear();
    const second = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [1], hour: 9 },
      deps,
    });
    expect(second.status).toBe('scheduled');
    expect(second.scheduled).toBe(1);
    expect(cancel).toHaveBeenCalledWith([660000, 660001, 660002, 660003]);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(loadTrackedCombatReminderIds()).toEqual([660000]);
  });

  it('тихие часы: sync передаёт quietPrefs/now в план и ставит сдвинутые Date (23:00 → 08:00)', async () => {
    const schedule = vi.fn(async (_items: unknown[]) => ({ ok: true }));
    const deps = {
      isNative: () => true,
      getCapability: async () => ({ permission: 'granted' as const }),
      schedule,
    };
    const res = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [1], hour: 23 },
      quietPrefs: { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' },
      now: new Date(2027, 2, 1, 12, 0, 0).getTime(),
      deps,
    });
    expect(res.status).toBe('scheduled');
    expect(res.reminders).toHaveLength(1);
    expect(res.reminders[0].date).toBe('2027-03-15');
    expect(res.reminders[0].atISO).toBe('2027-03-15T08:00:00');
    const items = schedule.mock.calls[0][0] as Array<{ id: number; at: Date }>;
    expect(items[0].at.getTime()).toBe(new Date(2027, 2, 15, 8, 0, 0).getTime());
  });

  it('prompt → requestPermission → granted; denied/unsupported — честные статусы без постановки', async () => {
    const schedule = vi.fn(async (_items: any[]) => ({ ok: true }));
    const promptDeps = {
      isNative: () => true,
      getCapability: async () => ({ permission: 'prompt' as const }),
      requestPermission: async () => 'granted' as const,
      schedule,
    };
    const ok = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: promptDeps,
    });
    expect(ok.status).toBe('scheduled');
    expect(ok.scheduled).toBe(4);

    const deniedSchedule = vi.fn(async (_items: any[]) => ({ ok: true }));
    const denied = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: {
        isNative: () => true,
        getCapability: async () => ({ permission: 'denied' as const }),
        schedule: deniedSchedule,
      },
    });
    expect(denied.status).toBe('denied');
    expect(denied.scheduled).toBe(0);
    expect(denied.note).toContain('Разрешение на уведомления не выдано');
    expect(deniedSchedule).not.toHaveBeenCalled();

    const unsupported = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      // Без инжектированной постановки мастер читается из профиля (в тесте он пуст → выкл),
      // поэтому явно включаем мастер, чтобы проверить именно ветку unsupported.
      deps: {
        isNative: () => true,
        isMasterEnabled: () => true,
        getCapability: async () => ({ permission: 'unsupported' as const }),
      },
    });
    expect(unsupported.status).toBe('unsupported');
    expect(unsupported.note).toContain('недоступны');
  });

  it('ошибка schedule / частичная постановка / ошибка отмены — честные статусы', async () => {
    const errRes = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: {
        isNative: () => true,
        getCapability: async () => ({ permission: 'granted' as const }),
        schedule: async () => ({ ok: false, error: 'boom' }),
      },
    });
    expect(errRes.status).toBe('error');
    expect(errRes.note).toContain('boom');
    expect(loadTrackedCombatReminderIds()).toEqual([]);

    let calls = 0;
    const partial = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: { isNative: () => true, scheduleOne: async () => ++calls === 1 },
    });
    expect(partial.status).toBe('scheduled');
    expect(partial.scheduled).toBe(1);
    expect(partial.ids).toEqual([660000]);
    expect(partial.note).toContain('Запланировано 1 из 4');
    expect(loadTrackedCombatReminderIds()).toEqual([660000]);

    const none = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: { isNative: () => true, scheduleOne: async () => false, cancel: async () => undefined },
    });
    expect(none.status).toBe('error');
    expect(none.scheduled).toBe(0);
    expect(none.note).toContain('Не удалось запланировать напоминания');
    expect(loadTrackedCombatReminderIds()).toEqual([]);

    localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([660000]));
    const cancelErr = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: {
        isNative: () => true,
        cancel: async () => {
          throw new Error('cancel fail');
        },
        schedule: async () => ({ ok: true }),
      },
    });
    expect(cancelErr.status).toBe('error');
    expect(cancelErr.note).toContain('отменить');
    expect(loadTrackedCombatReminderIds()).toEqual([660000]);
  });

  it('выкл / нет событий / невалидные настройки', async () => {
    localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([660000, 660001]));
    const cancel = vi.fn(async () => undefined);
    const disabled = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: { enabled: false, leadDays: [], hour: 9 },
      deps: { isNative: () => true, cancel },
    });
    expect(disabled.status).toBe('disabled');
    expect(disabled.reminders).toEqual([]);
    expect(disabled.note).toContain('выключены');
    expect(cancel).toHaveBeenCalledWith([660000, 660001]);
    expect(loadTrackedCombatReminderIds()).toEqual([]);
    expect(loadCombatReminderSchedule()?.reminders).toEqual([]);

    const empty = await syncCombatReminders({
      plan: null,
      fights: [],
      todayIso: '2027-03-01',
      settings: baseSettings,
    });
    expect(empty.status).toBe('empty');
    expect(empty.scheduled).toBe(0);
    expect(empty.note).toContain('Нет будущих напоминаний');
    expect(empty.persisted).toBe(true);

    const invalid = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [] },
    });
    expect(invalid.status).toBe('error');
    expect(invalid.note).toContain('выберите хотя бы одно окно');
    expect(invalid.persisted).toBe(false);
  });

  it('desktop: планирует через main-процесс (id/время/текст), tracked сохранены; повторный sync и cancel снимают через мост', async () => {
    const res = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: { isDesktop: () => true, isMasterEnabled: () => true },
    });
    expect(res.status).toBe('scheduled');
    expect(res.scheduled).toBe(4);
    expect(res.ids).toEqual([660000, 660001, 660002, 660003]);
    expect(res.note).toBe('Запланировано: 4');
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledTimes(4);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenNthCalledWith(
      1,
      660000,
      'Бой: через 7 дн.',
      'Бой: Кубок · 2027-03-15',
      new Date(2027, 2, 8, 9, 0, 0, 0).getTime(),
    );
    expect(loadTrackedCombatReminderIds()).toEqual([660000, 660001, 660002, 660003]);
    expect(nativePluginMocks.checkPermissions).not.toHaveBeenCalled();
    expect(nativePluginMocks.schedule).not.toHaveBeenCalled();

    desktopMocks.desktopCancelNotifications.mockClear();
    const second = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: { enabled: true, leadDays: [1], hour: 9 },
      deps: { isDesktop: () => true, isMasterEnabled: () => true },
    });
    expect(second.status).toBe('scheduled');
    expect(second.scheduled).toBe(1);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenCalledWith([660000, 660001, 660002, 660003]);
    expect(loadTrackedCombatReminderIds()).toEqual([660000]);

    desktopMocks.desktopCancelNotifications.mockClear();
    expect(await cancelCombatReminders({ isDesktop: () => true })).toEqual({ cancelled: 1 });
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenCalledWith([660000]);
    expect(loadTrackedCombatReminderIds()).toEqual([]);
  });

  it('desktop: автоопределение (window.heDesktop), выключение мастера во время постановки снимает поставленное через мост', async () => {
    (window as unknown as { heDesktop?: unknown }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
    try {
      const auto = await syncCombatReminders({
        plan: null,
        fights,
        todayIso: '2027-03-01',
        settings: baseSettings,
        deps: { isMasterEnabled: () => true },
      });
      expect(auto.status).toBe('scheduled');
      expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledTimes(4);
      expect(nativePluginMocks.schedule).not.toHaveBeenCalled();
    } finally {
      delete (window as unknown as { heDesktop?: unknown }).heDesktop;
      resetAppPlatformCache();
    }

    desktopMocks.desktopCancelNotifications.mockClear();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const race = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: { isDesktop: () => true, isMasterEnabled },
    });
    expect(race.status).toBe('master-off');
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenCalledWith([660000, 660001, 660002, 660003]);
    expect(loadTrackedCombatReminderIds()).toEqual([]);
  });

  it('desktop: сбой отмены моста → cancel 0 и tracked сохранены; sync возвращает error', async () => {
    localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([660000, 660001]));
    desktopMocks.desktopCancelNotifications.mockResolvedValue(false);
    expect(await cancelCombatReminders({ isDesktop: () => true })).toEqual({ cancelled: 0 });
    expect(loadTrackedCombatReminderIds()).toEqual([660000, 660001]);

    desktopMocks.desktopScheduleNotification.mockClear();
    const res = await syncCombatReminders({
      plan: null,
      fights,
      todayIso: '2027-03-01',
      settings: baseSettings,
      deps: { isDesktop: () => true, isMasterEnabled: () => true },
    });
    expect(res.status).toBe('error');
    expect(res.note).toContain('Не удалось отменить прежние напоминания');
    expect(desktopMocks.desktopScheduleNotification).not.toHaveBeenCalled();
    expect(loadTrackedCombatReminderIds()).toEqual([660000, 660001]);
  });

  it('cancelCombatReminders: снимает tracked через deps.cancel, при ошибке ключ сохраняется', async () => {
    localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([660000, 660001]));
    const cancel = vi.fn(async () => undefined);
    expect(await cancelCombatReminders({ cancel })).toEqual({ cancelled: 2 });
    expect(cancel).toHaveBeenCalledWith([660000, 660001]);
    expect(loadTrackedCombatReminderIds()).toEqual([]);

    localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([660000]));
    const res = await cancelCombatReminders({
      cancel: async () => {
        throw new Error('no');
      },
    });
    expect(res).toEqual({ cancelled: 0 });
    expect(loadTrackedCombatReminderIds()).toEqual([660000]);
  });
});
