/**
 * combat-reminders-resync-2026-12-26.test.ts — P1-2: авто-пересборка напоминаний
 * единоборств из сохранённых плана/журнала (`resyncCombatRemindersFromStored`)
 * для `core/notifications.rescheduleStoredReminderAlarms` (шаг 5, диапазон 660000+).
 *
 * Проверяет: без tracked id и без активного расписания → null и ничего не
 * планируется; сохранённое включённое расписание без tracked id → синк идёт
 * (master off→on / повтор после сбоя); tracked id + выключенное расписание →
 * путь очистки tracked; с tracked id + планом и журналом → статус `scheduled`,
 * id в 660000..660199, будущие Date `at` относительно инжектированной `todayIso`,
 * tracked id и расписание сохранены; только журнал → напоминания боя; битый JSON
 * плана не роняет; детерминизм; мастер уведомлений выключен → `master-off` без
 * постановки; выключение мастера во время постановки → `master-off` со снятием
 * только что поставленных id и без сохранения tracked; сбой этой отмены → `error`
 * с tracked id и реальным scheduled, чтобы следующая отмена/перезапуск подчистили.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  COMBAT_REMINDER_ID_BASE,
  COMBAT_REMINDER_IDS_KEY,
  COMBAT_REMINDER_SCHEDULE_KEY,
  loadCombatReminderSchedule,
  loadTrackedCombatReminderIds,
  planCombatReminders,
  resyncCombatRemindersFromStored,
  saveCombatReminderSchedule,
  saveCombatReminderSettings,
  type CombatReminderScheduleItem,
} from '../combat-reminders';
import { saveCombatPlan } from '../combat-storage';
import { saveCombatFights } from '../combat-fight-journal';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';

const nb = vi.hoisted(() => ({
  scheduleLocalNotificationAt: vi.fn(async (..._args: unknown[]) => true),
  cancelScheduledReminders: vi.fn(async (_ids: number[]) => undefined),
  cancelScheduledRemindersStrict: vi.fn(async (_ids: number[]) => true),
}));

const desktopMocks = vi.hoisted(() => ({
  desktopScheduleNotification: vi.fn(async (..._args: unknown[]) => true),
  desktopCancelNotifications: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: nb.scheduleLocalNotificationAt,
  cancelScheduledReminders: nb.cancelScheduledReminders,
  cancelScheduledRemindersStrict: nb.cancelScheduledRemindersStrict,
}));

vi.mock('../../../core/desktop-bridge', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    desktopScheduleNotification: desktopMocks.desktopScheduleNotification,
    desktopCancelNotifications: desktopMocks.desktopCancelNotifications,
  };
});

const TODAY = '2026-01-20';
const PLAN_KEY = 'he_combat_plan_v1';
const ID_END = COMBAT_REMINDER_ID_BASE + 200;

function mkPlan() {
  return finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      startDate: '2026-01-05',
      fightDate: '2026-02-01',
    } as any),
  );
}

function mkFights() {
  return [{ id: 'f_2026_02_01', date: '2026-02-01', name: 'Кубок' }];
}

function cleanStorage(): void {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}

function seedTracked(): void {
  localStorage.setItem(COMBAT_REMINDER_IDS_KEY, JSON.stringify([COMBAT_REMINDER_ID_BASE]));
}

function seedActiveSchedule(): void {
  const reminders = planCombatReminders(null, mkFights(), { todayIso: TODAY });
  const ok = saveCombatReminderSchedule({
    version: 1,
    todayIso: TODAY,
    settings: { enabled: true, leadDays: [7, 3, 1, 0], hour: 9 },
    reminders,
  });
  expect(ok).toBe(true);
}

function makeDeps() {
  let captured: CombatReminderScheduleItem[] = [];
  const schedule = vi.fn(async (items: CombatReminderScheduleItem[]) => {
    captured = items;
    return { ok: true };
  });
  return {
    deps: { isNative: () => true, schedule },
    schedule,
    items: () => captured,
  };
}

beforeEach(() => {
  cleanStorage();
  nb.scheduleLocalNotificationAt.mockReset().mockResolvedValue(true);
  nb.cancelScheduledReminders.mockReset().mockResolvedValue(undefined);
  nb.cancelScheduledRemindersStrict.mockReset().mockResolvedValue(true);
  desktopMocks.desktopScheduleNotification.mockReset().mockResolvedValue(true);
  desktopMocks.desktopCancelNotifications.mockReset().mockResolvedValue(true);
});
afterEach(cleanStorage);

describe('combat-reminders · resyncCombatRemindersFromStored (авто-пересборка)', () => {
  it('без tracked id → null, ничего не планирует даже при сохранённых плане/журнале', async () => {
    saveCombatPlan(mkPlan());
    saveCombatFights(mkFights());
    const { deps, schedule } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res).toBeNull();
    expect(schedule).not.toHaveBeenCalled();
    expect(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY)).toBeNull();
  });

  it('tracked id + план + журнал → scheduled, id из 660000..660199, будущие Date, tracked и расписание сохранены', async () => {
    saveCombatPlan(mkPlan());
    saveCombatFights(mkFights());
    seedTracked();
    const { deps, schedule, items } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res).not.toBeNull();
    const out = res!;
    expect(out.status).toBe('scheduled');
    expect(out.persisted).toBe(true);
    expect(schedule).toHaveBeenCalledTimes(1);
    const captured = items();
    expect(captured.length).toBeGreaterThan(0);
    expect(out.scheduled).toBe(captured.length);

    const startOfToday = new Date(2026, 0, 20, 0, 0, 0, 0).getTime();
    for (const item of captured) {
      expect(Number.isInteger(item.id)).toBe(true);
      expect(item.id).toBeGreaterThanOrEqual(COMBAT_REMINDER_ID_BASE);
      expect(item.id).toBeLessThan(ID_END);
      expect(item.at).toBeInstanceOf(Date);
      expect(Number.isFinite(item.at.getTime())).toBe(true);
      expect(item.at.getTime()).toBeGreaterThan(startOfToday);
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.body.length).toBeGreaterThan(0);
    }

    // план и журнал реально попали в пересборку: бой журнала и взвешивание плана
    expect(out.reminders.some((r) => r.kind === 'fight' && r.sourceId.startsWith('fight_'))).toBe(true);
    expect(out.reminders.some((r) => r.kind === 'weighin' && r.sourceId.startsWith('weighin_'))).toBe(true);
    expect(out.reminders.some((r) => r.text.includes('Кубок'))).toBe(true);

    const tracked = loadTrackedCombatReminderIds();
    expect(tracked.length).toBe(captured.length);
    expect(tracked).toEqual(out.ids);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBe(JSON.stringify(out.ids));

    const saved = loadCombatReminderSchedule();
    expect(saved).not.toBeNull();
    expect(saved?.todayIso).toBe(TODAY);
    expect(saved?.reminders.length).toBe(out.reminders.length);
    expect(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY)).toBeTruthy();
  });

  it('только журнал (план отсутствует) → честно планирует напоминания боя', async () => {
    saveCombatFights(mkFights());
    seedTracked();
    const { deps, items } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res?.status).toBe('scheduled');
    expect(res!.scheduled).toBe(4);
    expect(items()).toHaveLength(4);
    expect(res!.reminders.every((r) => r.kind === 'fight')).toBe(true);
    expect(res!.reminders.every((r) => r.sourceId.startsWith('fight_'))).toBe(true);
    expect(res!.reminders.every((r) => r.text.includes('Кубок'))).toBe(true);
    expect(res!.reminders.map((r) => r.date)).toEqual(['2026-01-25', '2026-01-29', '2026-01-31', '2026-02-01']);
  });

  it('битый JSON плана в he_combat_plan_v1 → не бросает, журнал всё равно планируется', async () => {
    localStorage.setItem(PLAN_KEY, '{broken json');
    saveCombatFights(mkFights());
    seedTracked();
    const { deps, items } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res).not.toBeNull();
    expect(res!.status).toBe('scheduled');
    expect(items().length).toBeGreaterThan(0);
    expect(res!.reminders.every((r) => r.kind === 'fight')).toBe(true);
    expect(res!.reminders.some((r) => r.text.includes('Кубок'))).toBe(true);

    // битый план без журнала → пустое расписание, но честный результат без throw
    localStorage.removeItem(COMBAT_REMINDER_SCHEDULE_KEY);
    localStorage.removeItem('he_combat_fight_journal_v1');
    seedTracked();
    const empty = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule: async () => ({ ok: true }) },
    });
    expect(empty?.status).toBe('empty');
    expect(empty?.scheduled).toBe(0);
  });

  it('детерминизм при фиксированном todayIso: два прогона дают одинаковые окна и id', async () => {
    saveCombatPlan(mkPlan());
    saveCombatFights(mkFights());
    seedTracked();
    const first = makeDeps();
    const res1 = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps: first.deps });
    const schedule1 = loadCombatReminderSchedule();

    const second = makeDeps();
    const res2 = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps: second.deps });
    const schedule2 = loadCombatReminderSchedule();

    expect(res1?.status).toBe('scheduled');
    expect(res2?.status).toBe('scheduled');
    expect(res2!.reminders).toEqual(res1!.reminders);
    expect(res2!.ids).toEqual(res1!.ids);
    expect(second.items().map((i) => ({ id: i.id, at: i.at.getTime(), title: i.title, body: i.body }))).toEqual(
      first.items().map((i) => ({ id: i.id, at: i.at.getTime(), title: i.title, body: i.body })),
    );
    expect(schedule2).toEqual(schedule1);
    const fightAtIso = res1!.reminders.filter((r) => r.sourceId.startsWith('fight_')).map((r) => r.atISO);
    expect(fightAtIso).toEqual([
      '2026-01-25T09:00:00',
      '2026-01-29T09:00:00',
      '2026-01-31T09:00:00',
      '2026-02-01T09:00:00',
    ]);
  });

  it('без tracked id, но сохранённое включённое расписание с напоминаниями → синк запускается и ставит заново', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
    const { deps, schedule, items } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res).not.toBeNull();
    expect(res!.status).toBe('scheduled');
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(items().length).toBeGreaterThan(0);
    expect(items().map((it) => it.id)).toEqual(res!.ids);
    expect(loadTrackedCombatReminderIds()).toEqual(res!.ids);
  });

  it('tracked id + выключенное расписание → синк всё равно запускается (путь очистки tracked)', async () => {
    saveCombatReminderSettings({ enabled: false, leadDays: [], hour: 9 });
    saveCombatReminderSchedule({
      version: 1,
      todayIso: TODAY,
      settings: { enabled: false, leadDays: [], hour: 9 },
      reminders: [],
    });
    seedTracked();
    const schedule = vi.fn(async () => ({ ok: true }));
    const cancel = vi.fn(async (_ids: number[]) => undefined);

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule, cancel },
    });

    expect(res).not.toBeNull();
    expect(res!.status).toBe('disabled');
    expect(cancel).toHaveBeenCalledWith([COMBAT_REMINDER_ID_BASE]);
    expect(loadTrackedCombatReminderIds()).toEqual([]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('сбой первой постановки (tracked очищен, расписание сохранено включённым) → второй resync повторяет и succeeds', async () => {
    saveCombatFights(mkFights());
    seedTracked();
    const cancel1 = vi.fn(async (_ids: number[]) => undefined);
    const failSchedule = vi.fn(async () => ({ ok: false, error: 'boom' }));

    const first = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule: failSchedule, cancel: cancel1 },
    });

    expect(first?.status).toBe('error');
    expect(cancel1).toHaveBeenCalledWith([COMBAT_REMINDER_ID_BASE]);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
    const savedAfterFail = loadCombatReminderSchedule();
    expect(savedAfterFail?.settings.enabled).toBe(true);
    expect(savedAfterFail?.reminders.length).toBeGreaterThan(0);

    const { deps, schedule } = makeDeps();
    const second = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(second?.status).toBe('scheduled');
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(loadTrackedCombatReminderIds()).toEqual(second!.ids);
  });

  it('мастер уведомлений выключен → master-off, schedule не вызывается, tracked не сохраняется, расписание сохранено', async () => {
    saveCombatFights(mkFights());
    seedTracked();
    const schedule = vi.fn(async () => ({ ok: true }));
    const cancel = vi.fn(async (_ids: number[]) => undefined);

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule, cancel, isMasterEnabled: () => false },
    });

    expect(res?.status).toBe('master-off');
    expect(res?.scheduled).toBe(0);
    expect(res?.ids).toEqual([]);
    expect(res?.note).toContain('Мастер уведомлений выключен');
    expect(res?.reminders.length).toBeGreaterThan(0);
    expect(res?.persisted).toBe(true);
    expect(schedule).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith([COMBAT_REMINDER_ID_BASE]);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
    const saved = loadCombatReminderSchedule();
    expect(saved?.settings.enabled).toBe(true);
    expect(saved?.reminders.length).toBeGreaterThan(0);
  });

  it('мастер выключили во время пакетной постановки → master-off, поставленные id сняты, tracked не сохранён', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const schedule = vi.fn(async (_items: CombatReminderScheduleItem[]) => ({ ok: true }));
    const cancel = vi.fn(async (_ids: number[]) => undefined);

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule, cancel, isMasterEnabled },
    });

    expect(res?.status).toBe('master-off');
    expect(res?.scheduled).toBe(0);
    expect(res?.ids).toEqual([]);
    expect(isMasterEnabled).toHaveBeenCalledTimes(2);
    expect(schedule).toHaveBeenCalledTimes(1);
    const scheduledIds = schedule.mock.calls[0][0].map((it) => it.id);
    expect(scheduledIds.length).toBeGreaterThan(0);
    expect(cancel).toHaveBeenCalledWith(scheduledIds);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
  });

  it('гонка мастера + сбой отмены (пакетно) → error, tracked содержит поставленные id, реальный scheduled', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const schedule = vi.fn(async (_items: CombatReminderScheduleItem[]) => ({ ok: true }));
    const cancel = vi.fn(async (_ids: number[]) => {
      throw new Error('cancel failed');
    });

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule, cancel, isMasterEnabled },
    });

    const scheduledIds = schedule.mock.calls[0][0].map((it) => it.id);
    expect(res?.status).toBe('error');
    expect(res?.scheduled).toBe(scheduledIds.length);
    expect(res?.ids).toEqual(scheduledIds);
    expect(res?.note).toContain('снять только что поставленные напоминания не удалось');
    expect(cancel).toHaveBeenCalledWith(scheduledIds);
    expect(loadTrackedCombatReminderIds()).toEqual(scheduledIds);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBe(JSON.stringify(scheduledIds));
  });

  it('гонка мастера + сбой отмены (поштучно) → error, tracked содержит поставленные id, реальный scheduled', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const scheduleOne = vi.fn(async (_item: CombatReminderScheduleItem) => true);
    const cancel = vi.fn(async (_ids: number[]) => {
      throw new Error('cancel failed');
    });

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, scheduleOne, cancel, isMasterEnabled },
    });

    expect(res?.status).toBe('error');
    expect(res?.scheduled).toBe(4);
    expect(res?.ids).toEqual([660000, 660001, 660002, 660003]);
    expect(res?.note).toContain('снять только что поставленные напоминания не удалось');
    expect(cancel).toHaveBeenCalledWith([660000, 660001, 660002, 660003]);
    expect(loadTrackedCombatReminderIds()).toEqual([660000, 660001, 660002, 660003]);
  });

  it('мастер выключили во время поштучной постановки → master-off, поставленные id сняты, tracked не сохранён', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const scheduleOne = vi.fn(async (_item: CombatReminderScheduleItem) => true);
    const cancel = vi.fn(async (_ids: number[]) => undefined);

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, scheduleOne, cancel, isMasterEnabled },
    });

    expect(res?.status).toBe('master-off');
    expect(res?.scheduled).toBe(0);
    expect(isMasterEnabled).toHaveBeenCalledTimes(2);
    expect(scheduleOne).toHaveBeenCalledTimes(4);
    expect(cancel).toHaveBeenCalledWith([660000, 660001, 660002, 660003]);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
  });

  it('мастер выключили, но ни одно напоминание не поставлено → остаётся error (не master-off)', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const cancel = vi.fn(async (_ids: number[]) => undefined);

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, scheduleOne: async () => false, cancel, isMasterEnabled },
    });

    expect(res?.status).toBe('error');
    expect(res?.scheduled).toBe(0);
    expect(isMasterEnabled).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
  });

  it('два гейта: расписание активной формы, но с невалидными напоминаниями → null и ничего не пишет', async () => {
    const raw = JSON.stringify({
      version: 1,
      todayIso: '2026-01-10',
      settings: { enabled: true, leadDays: [7], hour: 9 },
      reminders: [{}],
    });
    localStorage.setItem(COMBAT_REMINDER_SCHEDULE_KEY, raw);
    const { deps, schedule } = makeDeps();

    const res = await resyncCombatRemindersFromStored({ todayIso: TODAY, deps });

    expect(res).toBeNull();
    expect(schedule).not.toHaveBeenCalled();
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBeNull();
    expect(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY)).toBe(raw);
  });

  it('гонка мастера + сбой строгой отмены native-bridge (продакшен-путь) → error, tracked содержит поставленные id', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    nb.cancelScheduledRemindersStrict.mockResolvedValue(false);
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const schedule = vi.fn(async (_items: CombatReminderScheduleItem[]) => ({ ok: true }));

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isNative: () => true, schedule, isMasterEnabled },
    });

    const scheduledIds = schedule.mock.calls[0][0].map((it) => it.id);
    expect(scheduledIds.length).toBeGreaterThan(0);
    expect(res?.status).toBe('error');
    expect(res?.scheduled).toBe(scheduledIds.length);
    expect(res?.ids).toEqual(scheduledIds);
    expect(res?.note).toContain('снять только что поставленные напоминания не удалось');
    expect(nb.cancelScheduledRemindersStrict).toHaveBeenCalledWith(scheduledIds);
    expect(loadTrackedCombatReminderIds()).toEqual(scheduledIds);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBe(JSON.stringify(scheduledIds));
  });

  it('сбой строгой отмены tracked id (native-bridge) → error, tracked ключ сохранён', async () => {
    saveCombatFights(mkFights());
    seedTracked();
    nb.cancelScheduledRemindersStrict.mockResolvedValue(false);
    const schedule = vi.fn(async (_items: CombatReminderScheduleItem[]) => ({ ok: true }));

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: {
        isNative: () => true,
        schedule,
        isMasterEnabled: () => true,
        getCapability: async () => ({ permission: 'granted' as const }),
      },
    });

    expect(res?.status).toBe('error');
    expect(res?.scheduled).toBe(0);
    expect(res?.note).toContain('Не удалось отменить прежние напоминания');
    expect(nb.cancelScheduledRemindersStrict).toHaveBeenCalledWith([COMBAT_REMINDER_ID_BASE]);
    expect(loadTrackedCombatReminderIds()).toEqual([COMBAT_REMINDER_ID_BASE]);
    expect(localStorage.getItem(COMBAT_REMINDER_IDS_KEY)).toBe(JSON.stringify([COMBAT_REMINDER_ID_BASE]));
    expect(schedule).not.toHaveBeenCalled();
  });

  it('desktop: resync с tracked id планирует через main-процесс и снимает старые id через мост (native-bridge не дёргается)', async () => {
    saveCombatFights(mkFights());
    seedTracked();

    const res = await resyncCombatRemindersFromStored({
      todayIso: TODAY,
      deps: { isDesktop: () => true, isMasterEnabled: () => true },
    });

    expect(res?.status).toBe('scheduled');
    expect(res?.scheduled).toBe(4);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenCalledWith([COMBAT_REMINDER_ID_BASE]);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledTimes(4);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenNthCalledWith(
      1,
      COMBAT_REMINDER_ID_BASE,
      'Бой: через 7 дн.',
      'Бой: Кубок · 2026-02-01',
      new Date(2026, 0, 25, 9, 0, 0, 0).getTime(),
    );
    expect(nb.scheduleLocalNotificationAt).not.toHaveBeenCalled();
    expect(loadTrackedCombatReminderIds()).toEqual(res!.ids);
  });

  it('гонка мастера: отмена не удалась и tracked id не сохранились → честный error без обещания очистки', async () => {
    saveCombatFights(mkFights());
    seedActiveSchedule();
    let calls = 0;
    const isMasterEnabled = vi.fn(() => {
      calls += 1;
      return calls === 1;
    });
    const schedule = vi.fn(async (_items: CombatReminderScheduleItem[]) => ({ ok: true }));
    const cancel = vi.fn(async (_ids: number[]) => {
      throw new Error('cancel failed');
    });
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COMBAT_REMINDER_IDS_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    try {
      const res = await resyncCombatRemindersFromStored({
        todayIso: TODAY,
        deps: { isNative: () => true, schedule, cancel, isMasterEnabled },
      });

      const scheduledIds = schedule.mock.calls[0][0].map((it) => it.id);
      expect(res?.status).toBe('error');
      expect(res?.scheduled).toBe(scheduledIds.length);
      expect(res?.ids).toEqual(scheduledIds);
      expect(res?.note).toContain('id не сохранились (хранилище недоступно)');
      expect(res?.note).toContain('снимите уведомления в настройках устройства');
      expect(res?.reminders.length).toBeGreaterThan(0);
      expect(res?.persisted).toBe(true);
      expect(loadTrackedCombatReminderIds()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});
