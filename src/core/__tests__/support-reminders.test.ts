/**
 * support-reminders.test.ts — F-10/F-17: настройки, слоты, пропущенные
 * напоминания, web-push задачи и нативная синхронизация (с моками моста).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { DailyReminder } from '../native-bridge';

const nativeMock = vi.hoisted(() => ({
  isNative: vi.fn(() => false),
  isDesktop: vi.fn(() => false),
  scheduleDailyReminders: vi.fn(async (_items: DailyReminder[]) => 2),
  cancelScheduledReminders: vi.fn(async () => undefined),
}));

vi.mock('../app-platform', () => ({
  isNativeApp: nativeMock.isNative,
  isDesktopApp: nativeMock.isDesktop,
}));

vi.mock('../native-bridge', () => ({
  scheduleDailyReminders: nativeMock.scheduleDailyReminders,
  cancelScheduledReminders: nativeMock.cancelScheduledReminders,
}));

import {
  SUP_REMINDER_KEY,
  SUP_REMINDER_STATE_KEY,
  SUPPORT_REMINDER_IDS,
  buildSupportWebPushJobs,
  dismissSupportRemindersToday,
  loadSupReminderSettings,
  loadSupReminderState,
  markSupReminderFired,
  missedSupportReminders,
  normalizeOptionalSupReminderTime,
  normalizeSupReminderTime,
  saveSupReminderSettingsChecked,
  saveSupReminderState,
  supportReminderSlotItems,
  syncSupportDiaryNativeReminders,
  type SupReminderSettings,
} from '../support-reminders';

const enabledSettings: SupReminderSettings = {
  enabled: true,
  time: '08:00',
  smartEnabled: true,
  smartTime: '20:30',
};

describe('support-reminders: настройки и слоты', () => {
  beforeEach(() => {
    localStorage.clear();
    nativeMock.isNative.mockReturnValue(false);
    nativeMock.isDesktop.mockReturnValue(false);
    nativeMock.scheduleDailyReminders.mockClear();
    nativeMock.scheduleDailyReminders.mockResolvedValue(2);
    nativeMock.cancelScheduledReminders.mockClear();
  });

  it('normalizeSupReminderTime: валидное ЧЧ:ММ или fallback', () => {
    expect(normalizeSupReminderTime('8:05', '09:00')).toBe('09:00');
    expect(normalizeSupReminderTime('08:05')).toBe('08:05');
    expect(normalizeSupReminderTime('25:99', '09:00')).toBe('09:00');
    expect(normalizeSupReminderTime(undefined, '07:00')).toBe('07:00');
  });

  it('load/save настроек: битый стор → дефолты, запись проверяется чтением', () => {
    localStorage.setItem(SUP_REMINDER_KEY, '{oops');
    expect(loadSupReminderSettings()).toEqual({
      enabled: false,
      time: '08:00',
      smartEnabled: false,
      smartTime: '08:00',
    });
    expect(saveSupReminderSettingsChecked(enabledSettings)).toBe(true);
    expect(loadSupReminderSettings()).toEqual(enabledSettings);
    const raw = JSON.parse(localStorage.getItem(SUP_REMINDER_KEY) || '{}');
    expect(raw).toEqual(enabledSettings);
  });

  it('supportReminderSlotItems: свои id 43000/43001, только включённые слоты', () => {
    expect(SUPPORT_REMINDER_IDS).toEqual([43000, 43001, 43002, 43003, 43004, 43005]);
    const slots = supportReminderSlotItems(enabledSettings);
    expect(slots.map((s) => [s.id, s.channel, s.hour, s.minute])).toEqual([
      [43000, 'primary', 8, 0],
      [43001, 'smart', 20, 30],
    ]);
    expect(supportReminderSlotItems({ ...enabledSettings, enabled: false, smartEnabled: false })).toEqual([]);
  });

  it('syncSupportDiaryNativeReminders: вне native — no-op, в native — ставит/снимает id', async () => {
    const web = await syncSupportDiaryNativeReminders(enabledSettings);
    expect(web).toEqual({ native: false, scheduled: 0 });
    expect(nativeMock.scheduleDailyReminders).not.toHaveBeenCalled();

    nativeMock.isNative.mockReturnValue(true);
    const native = await syncSupportDiaryNativeReminders(enabledSettings);
    expect(native).toEqual({ native: true, scheduled: 2 });
    expect(nativeMock.cancelScheduledReminders).toHaveBeenCalledWith([43000, 43001, 43002, 43003, 43004, 43005]);
    expect(nativeMock.scheduleDailyReminders).toHaveBeenCalledWith([
      { id: 43000, hour: 8, minute: 0, title: 'BodyBuildHealth', body: 'Пора принять БАДы!' },
      { id: 43001, hour: 20, minute: 30, title: 'BodyBuildHealth', body: 'Напоминание: пора принять БАДы!' },
    ]);

    // выключено всё — только снимаем старые id
    nativeMock.scheduleDailyReminders.mockClear();
    const off = await syncSupportDiaryNativeReminders({
      enabled: false,
      time: '08:00',
      smartEnabled: false,
      smartTime: '08:00',
    });
    expect(off).toEqual({ native: true, scheduled: 0 });
    expect(nativeMock.scheduleDailyReminders).not.toHaveBeenCalled();

    // нет разрешения (0 запланировано) → честная ошибка permission
    nativeMock.scheduleDailyReminders.mockResolvedValue(0);
    const denied = await syncSupportDiaryNativeReminders(enabledSettings);
    expect(denied).toEqual({ native: true, scheduled: 0, error: 'permission' });
  });

  it('syncSupportDiaryNativeReminders: Windows desktop (isDesktopApp) планирует напоминания', async () => {
    // APK-флаг выключен, desktop-флаг включён: гейт не должен блокировать Windows.
    nativeMock.isNative.mockReturnValue(false);
    nativeMock.isDesktop.mockReturnValue(true);
    const desktop = await syncSupportDiaryNativeReminders(enabledSettings);
    expect(desktop).toEqual({ native: true, scheduled: 2 });
    expect(nativeMock.cancelScheduledReminders).toHaveBeenCalledWith(SUPPORT_REMINDER_IDS);
    expect(nativeMock.scheduleDailyReminders).toHaveBeenCalledWith([
      { id: 43000, hour: 8, minute: 0, title: 'BodyBuildHealth', body: 'Пора принять БАДы!' },
      { id: 43001, hour: 20, minute: 30, title: 'BodyBuildHealth', body: 'Напоминание: пора принять БАДы!' },
    ]);
  });

  it('Windows desktop: идёт через desktop-ветку native-bridge (desktopScheduleRecurringNotification)', async () => {
    // Изолированная загрузка реального native-bridge с desktop-мостом вместо APK-плагина.
    vi.resetModules();
    vi.doUnmock('../native-bridge');
    const desktopCancel = vi.fn(async () => true);
    const desktopRecurring = vi.fn(async () => true);
    vi.doMock('../desktop-bridge', async (importOriginal) => {
      const actual = await importOriginal<Record<string, unknown>>();
      return {
        ...actual,
        desktopCancelNotifications: desktopCancel,
        desktopScheduleRecurringNotification: desktopRecurring,
      };
    });
    vi.doMock('../app-platform', () => ({
      isNativeApp: () => false,
      isDesktopApp: () => true,
      isCapacitorNative: () => false,
    }));
    try {
      const mod = await import('../support-reminders');
      const res = await mod.syncSupportDiaryNativeReminders(enabledSettings);
      expect(res).toEqual({ native: true, scheduled: 2 });
      expect(desktopCancel).toHaveBeenCalledWith([43000, 43001, 43002, 43003, 43004, 43005]);
      expect(desktopRecurring).toHaveBeenNthCalledWith(1, {
        id: 43000,
        title: 'BodyBuildHealth',
        body: 'Пора принять БАДы!',
        repeat: 'daily',
        hour: 8,
        minute: 0,
      });
      expect(desktopRecurring).toHaveBeenNthCalledWith(2, {
        id: 43001,
        title: 'BodyBuildHealth',
        body: 'Напоминание: пора принять БАДы!',
        repeat: 'daily',
        hour: 20,
        minute: 30,
      });
    } finally {
      vi.doUnmock('../desktop-bridge');
      vi.doMock('../app-platform', () => ({
        isNativeApp: nativeMock.isNative,
        isDesktopApp: nativeMock.isDesktop,
      }));
      vi.doMock('../native-bridge', () => ({
        scheduleDailyReminders: nativeMock.scheduleDailyReminders,
        cancelScheduledReminders: nativeMock.cancelScheduledReminders,
      }));
      vi.resetModules();
    }
  });
});

describe('support-reminders: пропущенные напоминания и web push', () => {
  it('missedSupportReminders: сработавшее/закрытое/будущее не показываются', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0);
    // 08:00 прошло, не отработано → показать; 20:30 впереди → нет
    expect(missedSupportReminders(enabledSettings, {}, now)).toEqual([{ channel: 'primary', time: '08:00' }]);
    // отработало сегодня → не показывать
    expect(missedSupportReminders(enabledSettings, { lastFiredPrimaryDate: '2026-12-21' }, now)).toEqual([]);
    // закрыто сегодня → не показывать
    expect(missedSupportReminders(enabledSettings, { dismissedDate: '2026-12-21' }, now)).toEqual([]);
    // оба времени прошли и не отработаны
    const evening = new Date(2026, 11, 21, 21, 0, 0);
    expect(missedSupportReminders(enabledSettings, {}, evening)).toEqual([
      { channel: 'primary', time: '08:00' },
      { channel: 'smart', time: '20:30' },
    ]);
    // выключено → пусто
    expect(missedSupportReminders({ ...enabledSettings, enabled: false, smartEnabled: false }, {}, evening)).toEqual(
      [],
    );
  });

  it('markSupReminderFired / dismissSupportRemindersToday обновляют состояние и стор', () => {
    const now = new Date(2026, 11, 21, 12, 0, 101);
    const fired = markSupReminderFired({}, 'primary', now);
    expect(fired.lastFiredPrimaryDate).toBe('2026-12-21');
    const firedSmart = markSupReminderFired(fired, 'smart', now);
    expect(firedSmart.lastFiredSmartDate).toBe('2026-12-21');
    const dismissed = dismissSupportRemindersToday(firedSmart, now);
    expect(dismissed.dismissedDate).toBe('2026-12-21');
    saveSupReminderState(dismissed);
    expect(loadSupReminderState()).toEqual(dismissed);
    // битый стор состояния → пустой объект
    localStorage.setItem(SUP_REMINDER_STATE_KEY, '{bad');
    expect(loadSupReminderState()).toEqual({});
  });

  it('F-17: пользовательские времена слотов — сохранение, пропуски, web push и native', async () => {
    const withSlots: SupReminderSettings = {
      ...enabledSettings,
      slotReminders: { morning: '07:15', evening: '21:40' },
    };
    expect(normalizeOptionalSupReminderTime('7:15')).toBe('');
    expect(normalizeOptionalSupReminderTime('07:15')).toBe('07:15');
    expect(normalizeOptionalSupReminderTime('25:00')).toBe('');
    expect(normalizeOptionalSupReminderTime('')).toBe('');

    expect(saveSupReminderSettingsChecked(withSlots)).toBe(true);
    expect(loadSupReminderSettings()).toEqual(withSlots);
    const slots = supportReminderSlotItems(withSlots);
    expect(slots.map((s) => [s.id, s.channel, s.time])).toEqual([
      [43000, 'primary', '08:00'],
      [43001, 'smart', '20:30'],
      [43002, 'morning', '07:15'],
      [43004, 'evening', '21:40'],
    ]);
    expect(slots[2].body).toBe('Пора принять БАДы: утро');
    expect(slots[3].body).toBe('Пора принять БАДы: вечер');

    // невалидные/пустые значения слотов отбрасываются при чтении
    localStorage.setItem(
      SUP_REMINDER_KEY,
      JSON.stringify({
        enabled: false,
        time: '08:00',
        smartEnabled: false,
        smartTime: '08:00',
        slotReminders: { morning: '25:00', afternoon: '', night: '23:05' },
      }),
    );
    expect(loadSupReminderSettings().slotReminders).toEqual({ night: '23:05' });

    // 21:00: прошли primary, smart и утренний слот; вечерний 21:40 впереди
    const now = new Date(2026, 11, 21, 21, 0, 0);
    expect(missedSupportReminders(withSlots, {}, now)).toEqual([
      { channel: 'primary', time: '08:00' },
      { channel: 'smart', time: '20:30' },
      { channel: 'morning', time: '07:15' },
    ]);
    const firedMorning = markSupReminderFired({}, 'morning', now);
    expect(firedMorning.lastFiredSlotDates).toEqual({ morning: '2026-12-21' });
    saveSupReminderState(firedMorning);
    expect(loadSupReminderState()).toEqual(firedMorning);
    expect(missedSupportReminders(withSlots, firedMorning, now).map((m) => m.channel)).toEqual(['primary', 'smart']);

    // web push: задачи слотов попадают в план с ключами по каналу/дате/времени
    const morning = new Date(2026, 11, 21, 6, 0, 0);
    const jobs = buildSupportWebPushJobs(withSlots, morning.getTime(), 1);
    expect(jobs.map((j) => j.key)).toEqual([
      'support:primary:2026-12-21:08:00',
      'support:smart:2026-12-21:20:30',
      'support:morning:2026-12-21:07:15',
      'support:evening:2026-12-21:21:40',
    ]);

    // native: ставятся все 4 активных слота (включая id слотов)
    nativeMock.isNative.mockReturnValue(true);
    nativeMock.scheduleDailyReminders.mockResolvedValue(4);
    const native = await syncSupportDiaryNativeReminders(withSlots);
    expect(native).toEqual({ native: true, scheduled: 4 });
    const scheduledItems = nativeMock.scheduleDailyReminders.mock.calls.at(-1)?.[0] as Array<{ id: number }>;
    expect(scheduledItems.map((i) => i.id)).toEqual([43000, 43001, 43002, 43004]);
  });

  it('buildSupportWebPushJobs: ближайшие дни, стабильные ключи, истёкшие не попадают', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0);
    const jobs = buildSupportWebPushJobs(enabledSettings, now.getTime(), 2);
    // за сегодня 08:00 уже прошло → 20:30 сегодня + 2 слота завтра = 3
    expect(jobs.length).toBe(3);
    expect(jobs.map((j) => j.key)).toEqual([
      'support:smart:2026-12-21:20:30',
      'support:primary:2026-12-22:08:00',
      'support:smart:2026-12-22:20:30',
    ]);
    expect(jobs.every((j) => j.atMs > now.getTime())).toBe(true);
    // повторный вызов идемпотентен по ключам/времени
    expect(buildSupportWebPushJobs(enabledSettings, now.getTime(), 2).map((j) => j.atMs)).toEqual(
      jobs.map((j) => j.atMs),
    );
    // выключенные напоминания задач не создают
    expect(
      buildSupportWebPushJobs({ ...enabledSettings, enabled: false, smartEnabled: false }, now.getTime(), 2),
    ).toEqual([]);
  });
});

describe('support-reminders: тихие часы', () => {
  const quiet = { quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' };

  beforeEach(() => {
    localStorage.clear();
    nativeMock.isNative.mockReturnValue(false);
    nativeMock.isDesktop.mockReturnValue(false);
    nativeMock.scheduleDailyReminders.mockClear();
    nativeMock.scheduleDailyReminders.mockResolvedValue(2);
    nativeMock.cancelScheduledReminders.mockClear();
  });

  it('supportReminderSlotItems: 08:00 без сдвига, 23:30 → 08:00, id/канал сохраняются', () => {
    const slots = supportReminderSlotItems(
      { ...enabledSettings, time: '08:00', smartEnabled: true, smartTime: '23:30' },
      quiet,
    );
    expect(slots.map((s) => [s.id, s.channel, s.time, s.hour, s.minute])).toEqual([
      [43000, 'primary', '08:00', 8, 0],
      [43001, 'smart', '08:00', 8, 0],
    ]);

    const withSlots: SupReminderSettings = {
      ...enabledSettings,
      slotReminders: { morning: '07:00', night: '23:30' },
    };
    const slotItems = supportReminderSlotItems(withSlots, quiet);
    expect(
      slotItems.filter((s) => s.channel === 'morning' || s.channel === 'night').map((s) => [s.id, s.channel, s.time]),
    ).toEqual([
      [43002, 'morning', '08:00'],
      [43005, 'night', '08:00'],
    ]);

    // Выключено/без аргумента — сырые времена как раньше.
    expect(supportReminderSlotItems(enabledSettings, { ...quiet, quietEnabled: false })).toEqual(
      supportReminderSlotItems(enabledSettings),
    );
    expect(supportReminderSlotItems(enabledSettings, null)).toEqual(supportReminderSlotItems(enabledSettings));
  });

  it('syncSupportDiaryNativeReminders: передаёт сдвинутые hour/minute в планировщик', async () => {
    nativeMock.isNative.mockReturnValue(true);
    const res = await syncSupportDiaryNativeReminders(
      { ...enabledSettings, time: '23:30', smartEnabled: false },
      quiet,
    );
    expect(res).toEqual({ native: true, scheduled: 2 });
    expect(nativeMock.scheduleDailyReminders).toHaveBeenCalledWith([
      { id: 43000, hour: 8, minute: 0, title: 'BodyBuildHealth', body: 'Пора принять БАДы!' },
    ]);
  });

  it('buildSupportWebPushJobs: 23:30 → следующий день 08:00 (дата/время в ключе); прошедшее не воскрешается', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0); // Пн 21.12.2026 12:00
    const jobs = buildSupportWebPushJobs(
      { enabled: true, time: '23:30', smartEnabled: false, smartTime: '08:00' },
      now.getTime(),
      2,
      quiet,
    );
    expect(jobs.map((j) => j.key)).toEqual(['support:primary:2026-12-22:08:00', 'support:primary:2026-12-23:08:00']);
    expect(jobs[0].atMs).toBe(new Date(2026, 11, 22, 8, 0, 0).getTime());
    expect(jobs.every((j) => j.atMs > now.getTime())).toBe(true);

    // 07:00 при now 09:00: естественный конец (08:00) уже прошёл → слот не воскрешается.
    const lateNow = new Date(2026, 11, 21, 9, 0, 0);
    const earlyJobs = buildSupportWebPushJobs(
      { enabled: true, time: '07:00', smartEnabled: false, smartTime: '08:00' },
      lateNow.getTime(),
      1,
      quiet,
    );
    expect(earlyJobs).toEqual([]);

    // Выключенные тихие часы — прежние ключи/время.
    const rawJobs = buildSupportWebPushJobs(
      { enabled: true, time: '23:30', smartEnabled: false, smartTime: '08:00' },
      now.getTime(),
      1,
      { ...quiet, quietEnabled: false },
    );
    expect(rawJobs.map((j) => j.key)).toEqual(['support:primary:2026-12-21:23:30']);
    expect(rawJobs[0].atMs).toBe(new Date(2026, 11, 21, 23, 30, 0).getTime());
  });

  it('missedSupportReminders: с тихими часами 23:30 срабатывает в 08:00 (время и порог — фактические)', () => {
    const now = new Date(2026, 11, 21, 9, 0, 0);
    const settings: SupReminderSettings = { enabled: true, time: '23:30', smartEnabled: false, smartTime: '08:00' };
    expect(missedSupportReminders(settings, {}, now, quiet)).toEqual([{ channel: 'primary', time: '08:00' }]);
    // Без тихих часов 23:30 ещё впереди — пропущенного нет.
    expect(missedSupportReminders(settings, {}, now)).toEqual([]);
    // До 08:00 фактическое напоминание ещё не наступило.
    expect(missedSupportReminders(settings, {}, new Date(2026, 11, 21, 7, 59, 0), quiet)).toEqual([]);
  });
});
