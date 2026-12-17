/**
 * coach-week-view.test.tsx — «Неделя» в режиме тренера.
 *
 * Проверяем обещания, которые видит тренер:
 *  • дни недели и задачи по датам (не «магическая» раскладка);
 *  • тренировки — только факт («тренировался»), а не выдуманный план по дням;
 *  • обзор недели ведёт к нужному атлету;
 *  • напоминания ставятся ТОЛЬКО по нажатию, и если устройство не приняло —
 *    это сказано прямо, а не «включено» впустую.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const bridge = vi.hoisted(() => ({
  atScheduled: [] as Array<{ id: number; title: string; body: string; atMs: number }>,
  cancelled: [] as number[][],
  accepted: true,
  started: 0,
  calls: 0,
  acceptLimit: Infinity,
  gate: null as Promise<void> | null,
  cancelGate: null as Promise<void> | null,
}));

const notifyCore = vi.hoisted(() => ({
  syncDue: vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'granted' as const })),
}));

vi.mock('../../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: vi.fn(async (id: number, title: string, body: string, atMs: number) => {
    bridge.started += 1;
    bridge.calls += 1;
    if (bridge.gate) await bridge.gate;
    if (!bridge.accepted) return false;
    if (bridge.calls > bridge.acceptLimit) return false;
    bridge.atScheduled.push({ id, title, body, atMs });
    return true;
  }),
  cancelScheduledReminders: vi.fn(async (ids: number[]) => {
    bridge.cancelled.push(ids);
    if (bridge.cancelGate) await bridge.cancelGate;
  }),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return { ...actual, syncDueNotifications: notifyCore.syncDue };
});

import { CoachWeekView } from '../CoachWeekView';
import { buildCoachWeek } from '../../../../engines/coach/coach-week.engine';
import type { CoachTask } from '../../../../engines/coach/coach-planner.engine';
import type { AthleteSnapshot } from '../../../../engines/coach/coach-athlete-snapshot.engine';
import type { AdherenceResult, WeekAdherence } from '../../../../engines/coach/coach-adherence.engine';
import { COACH_REMINDERS_KEY, readCoachReminderSettings } from '../../../../engines/coach/coach-reminders.engine';

const TODAY = '2026-11-04';
const WEEK_START = '2026-11-02';

const task = (over: Partial<CoachTask> & { title: string; date: string }): CoachTask => ({
  id: `t_${over.date}_${over.title}`,
  time: null,
  athleteId: null,
  done: false,
  note: '',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...over,
});

const snapshot = (over: Partial<AthleteSnapshot> = {}): AthleteSnapshot => ({
  spaceId: 'asp_a1',
  lastTrainingDate: null,
  daysSinceTraining: null,
  sessions7: 0,
  sessions28: 0,
  sessionDates: [],
  tonnage7: 0,
  tonnage28: 0,
  lastWeight: null,
  weightTrendKg: null,
  lastCheckin: null,
  planKeys: [],
  hasPlan: false,
  hasAnyData: false,
  attention: [],
  needsAttention: false,
  ...over,
});

const week = (over: Partial<WeekAdherence> = {}): WeekAdherence => ({
  weekStart: '2026-10-26',
  weekEnd: '2026-11-01',
  planned: 3,
  done: 1,
  percent: 33,
  state: 'behind',
  finished: true,
  ...over,
});

const adherence = (): AdherenceResult => ({
  ...week(),
  plan: { sessionsPerWeek: 3, focus: 'Сила', track: 'pl' },
  previous: week(),
  line: 'выполнение: 1 из 3',
  attention: 'план недели не выполнен: 1 из 3',
});

const makeWeek = (
  over: {
    tasks?: CoachTask[];
    athletes?: Parameters<typeof buildCoachWeek>[0]['athletes'];
  } = {},
) =>
  buildCoachWeek({
    today: TODAY,
    weekStart: WEEK_START,
    tasks: over.tasks ?? [],
    athletes: over.athletes ?? [],
    notes: [],
  });

/** Подменяет только localStorage.setItem: читает/пишет остальное в настоящий. */
function installThrowingStorage(shouldThrow: (key: string) => boolean) {
  const real = window.localStorage;
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (shouldThrow(key)) throw new Error('QuotaExceededError');
      real.setItem(key, value);
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (i: number) => real.key(i),
    get length() {
      return real.length;
    },
  } as unknown as Storage;
  return vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
}

beforeEach(() => {
  // Фиксируем только Date: «сейчас» для напоминаний детерминировано, а
  // setTimeout/debounce эффекта остаются настоящими, чтобы waitFor работал.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 4, 10, 0, 0));
  try {
    localStorage.clear();
    // Мастер-переключатель уведомлений включён: без него напоминания тренера
    // честно не ставятся (общий гейт в core/notifications).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: true } } }));
  } catch {
    /* ignore */
  }
  bridge.atScheduled = [];
  bridge.cancelled = [];
  bridge.accepted = true;
  bridge.started = 0;
  bridge.calls = 0;
  bridge.acceptLimit = Infinity;
  bridge.gate = null;
  bridge.cancelGate = null;
  notifyCore.syncDue.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  bridge.gate = null;
  bridge.cancelGate = null;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('неделя: дни и задачи', () => {
  it('семь дней, «сегодня» подсвечено, задачи — по своим датам', () => {
    const w = makeWeek({
      tasks: [
        task({ title: 'Созвон', date: TODAY, time: '18:00' }),
        task({ title: 'Сдать анализы', date: '2026-11-06' }),
      ],
    });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    const days = container.querySelectorAll('[data-coach="week-day"]');
    expect(days).toHaveLength(7);
    expect(days[2].getAttribute('data-today')).toBe('true');
    expect(days[2].textContent).toContain('Созвон');
    expect(days[4].textContent).toContain('Сдать анализы');
    expect(container.textContent).toContain('задач: 2');
  });

  it('тренировка показана как факт, а не как план на будущее', () => {
    const w = makeWeek({
      athletes: [
        {
          athlete: { id: 'a1', name: 'Иван', status: 'active' },
          snapshot: snapshot({ hasPlan: true, hasAnyData: true, sessionDates: [TODAY] }),
        },
      ],
    });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    const today = container.querySelectorAll('[data-coach="week-day"]')[2];
    expect(today.textContent).toContain('тренировался: Иван');
    // В будущих днях ничего не «запланировано» — там прочерк.
    expect(container.querySelectorAll('[data-coach="week-day"]')[4].textContent).toContain('—');
  });

  it('просроченные задачи видны отдельным блоком с датами', () => {
    const w = makeWeek({ tasks: [task({ title: 'Старое дело', date: '2026-10-30' })] });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    expect(container.querySelector('[data-coach="week-overdue"]')?.textContent).toContain('Старое дело (30.10)');
  });
});

describe('обзор недели', () => {
  it('перечисляет поводы и ведёт к атлету по нажатию', () => {
    const w = makeWeek({
      athletes: [
        {
          athlete: { id: 'a1', name: 'Иван', status: 'active' },
          snapshot: snapshot({ hasPlan: false, hasAnyData: true, lastCheckin: '2026-10-20' }),
          adherence: adherence(),
        },
      ],
    });
    const picked: string[] = [];
    const { container } = render(
      <CoachWeekView week={w} tasks={[]} onSelectAthlete={(_id, name) => picked.push(name)} />,
    );
    expect(container.querySelector('[data-coach="week-review"]')?.textContent).toContain('Прошлая неделя не выполнена');
    expect(container.textContent).toContain('Нет программы');
    expect(container.textContent).toContain('Чек-ина нет на этой неделе');

    fireEvent.click(container.querySelector('[data-coach="review-athlete"]') as HTMLElement);
    expect(picked).toEqual(['Иван']);
  });

  it('без поводов честно пишет «Поводов нет»', () => {
    const w = makeWeek();
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    expect(container.querySelector('[data-coach="week-review"]')?.textContent).toContain('Поводов нет');
  });
});

describe('напоминания: только по нажатию', () => {
  it('до нажатия ничего не ставится и настройка выключена', () => {
    const w = makeWeek({ tasks: [task({ title: 'Созвон', date: TODAY, time: '18:00' })] });
    render(<CoachWeekView week={w} tasks={[{ ...task({ title: 'Созвон', date: TODAY, time: '18:00' }) }]} />);
    expect(bridge.atScheduled).toHaveLength(0);
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
  });

  it('включение ставит разовые напоминания на дату+время и сохраняет настройку', async () => {
    const tasks = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Поставлено напоминаний: 2',
      ),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
    const sent = bridge.atScheduled;
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({
      id: 730_000,
      title: 'Тренер: задача',
      body: 'Созвон',
      atMs: new Date(2026, 10, 4, 18, 0, 0, 0).getTime(),
    });
    expect(sent[1]).toMatchObject({
      id: 730_001,
      body: 'Присед',
      atMs: new Date(2026, 10, 5, 7, 30, 0, 0).getTime(),
    });
    // Перед постановкой снимается весь фиксированный диапазон id, а не только 2 текущих.
    const cancelled = bridge.cancelled[0];
    expect(cancelled).toHaveLength(50);
    expect(cancelled).toContain(730_000);
    expect(cancelled).toContain(730_049);
  });

  it('включение/выключение напоминаний тренера пересобирает и core-канал (один владелец задач)', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));
    await waitFor(() => expect(notifyCore.syncDue).toHaveBeenCalledTimes(1));
    expect(bridge.atScheduled.map((x) => x.id)).toEqual([730_000]);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(false));
    await waitFor(() => expect(notifyCore.syncDue).toHaveBeenCalledTimes(2));
  });

  it('выключение снимает поставленные напоминания (весь диапазон id)', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(false));
    expect(bridge.cancelled.length).toBeGreaterThan(0);
    const last = bridge.cancelled[bridge.cancelled.length - 1];
    expect(last).toHaveLength(50);
    expect(last).toContain(730_000);
    expect(last).toContain(730_049);
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('выключены');
  });

  it('задачи без времени — нечего напоминать, настройка остаётся выключенной', async () => {
    const tasks = [task({ title: 'Без времени', date: TODAY })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('нет времени'),
    );
    expect(bridge.atScheduled).toHaveLength(0);
    // Не обещаем включённые напоминания, которых нет.
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
    const toggle = container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.textContent).toContain('Напоминать о задачах');
  });

  it('одна задача сегодня с уже прошедшим временем — не ставим и честно говорим, что прошло', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 19, 0, 0));
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('уже прошли'),
    );
    expect(bridge.atScheduled).toHaveLength(0);
    expect(bridge.cancelled).toHaveLength(0);
    expect(bridge.started).toBe(0);
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
    const toggle = container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain(
      'Устройство не приняло',
    );
  });

  it('прошедшее сегодня пропускается, а будущее сегодня и завтра ставится', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 19, 0, 0));
    const tasks = [
      task({ title: 'Прошло', date: TODAY, time: '18:00' }),
      task({ title: 'Позже сегодня', date: TODAY, time: '21:00' }),
      task({ title: 'Завтра', date: '2026-11-05', time: '07:30' }),
    ];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Поставлено напоминаний: 2',
      ),
    );
    expect(bridge.atScheduled).toHaveLength(2);
    expect(bridge.atScheduled[0]).toMatchObject({
      id: 730_000,
      body: 'Позже сегодня',
      atMs: new Date(2026, 10, 4, 21, 0, 0, 0).getTime(),
    });
    expect(bridge.atScheduled[1]).toMatchObject({
      id: 730_001,
      body: 'Завтра',
      atMs: new Date(2026, 10, 5, 7, 30, 0, 0).getTime(),
    });
  });

  it('устройство не приняло напоминания — честно, задачи остаются', async () => {
    bridge.accepted = false;
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('Ничего не потеряно'),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
  });

  it('мастер уведомлений выключен — напоминания тренера не ставятся', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: false } } }));
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('выключены'),
    );
    expect(bridge.atScheduled).toHaveLength(0);
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
  });

  it('мастер выключен при enabled-настройке тренера — авто-синк не ставит 730000+ и честно пишет статус', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: false } } }));
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('выключены'),
    );
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(bridge.atScheduled).toHaveLength(0);
    expect(bridge.started).toBe(0);
    // Настройка enabled сохраняется, чтобы после включения мастера расписание пересобралось.
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
  });

  it('включение мастера (событие he-notify-master) пересобирает напоминания при enabled-настройке', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: false } } }));
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('выключены'),
    );
    expect(bridge.atScheduled).toHaveLength(0);

    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: true } } }));
    act(() => {
      window.dispatchEvent(new Event('he-notify-master'));
    });
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(1), { timeout: 2500 });
    expect(bridge.atScheduled[0]).toMatchObject({ id: 730_000, body: 'Созвон' });
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('обновлено'),
    );
  });

  it('правка/удаление задачи при включённых напоминаниях пересобирает расписание', async () => {
    const tasks = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w = makeWeek({ tasks });
    const { container, rerender } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(2));

    bridge.atScheduled = [];
    const left = [tasks[0]];
    const w2 = makeWeek({ tasks: left });
    rerender(<CoachWeekView week={w2} tasks={left} />);
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(1), { timeout: 2000 });
    expect(bridge.atScheduled[0].body).toBe('Созвон');
    expect(bridge.cancelled.length).toBeGreaterThanOrEqual(2);
    expect(bridge.cancelled[bridge.cancelled.length - 1]).toHaveLength(50);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('обновлено'),
    );
  });

  it('авто-пересборка при всех прошедших временах честно говорит «уже прошли», а не отказ устройства', async () => {
    const initial = [task({ title: 'Созвон', date: TODAY, time: '21:00' })];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(1));

    vi.setSystemTime(new Date(2026, 10, 4, 22, 0, 0));
    bridge.atScheduled = [];
    bridge.cancelled = [];
    const past = [task({ title: 'Созвон (перенесён)', date: TODAY, time: '21:00' })];
    const w1 = makeWeek({ tasks: past });
    rerender(<CoachWeekView week={w1} tasks={past} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('уже прошли'),
      { timeout: 2000 },
    );
    expect(bridge.atScheduled).toHaveLength(0);
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain(
      'Устройство не приняло',
    );
  });

  it('авто-пересборка: будущие задачи есть, но устройство не приняло — честный отказ', async () => {
    const initial = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(1));

    bridge.accepted = false;
    bridge.atScheduled = [];
    bridge.cancelled = [];
    const edited = [task({ title: 'Созвон', date: TODAY, time: '19:00' })];
    const w1 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w1} tasks={edited} />);
    await waitFor(
      () =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'Устройство не приняло',
        ),
      { timeout: 2000 },
    );
    expect(bridge.atScheduled).toHaveLength(0);
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain('нет в будущем');
  });

  it('правка во время пересборки не теряется: ждёт освобождения и ставит актуальные задачи', async () => {
    const initial = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));
    expect(bridge.atScheduled).toHaveLength(2);

    bridge.atScheduled = [];
    bridge.cancelled = [];
    let release!: () => void;
    bridge.gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    // Первая правка запускает пересборку и «зависает» в постановке.
    bridge.started = 0;
    const edit1 = [initial[0]];
    const w1 = makeWeek({ tasks: edit1 });
    rerender(<CoachWeekView week={w1} tasks={edit1} />);
    await waitFor(() => expect(bridge.started).toBeGreaterThan(0), { timeout: 2000 });
    expect(bridge.cancelled).toHaveLength(1);

    // Вторая правка приходит, пока устройство ещё не ответило.
    const edited = task({ title: 'Новый созвон', date: TODAY, time: '21:00' });
    const edit2 = [edited];
    const w2 = makeWeek({ tasks: edit2 });
    rerender(<CoachWeekView week={w2} tasks={edit2} />);

    // Debounce (300 мс) + хотя бы один повтор ожидания занятости (250 мс).
    await new Promise((resolve) => setTimeout(resolve, 700));
    // Пока первая пересборка занята, вторая не начинает отмену/постановку.
    expect(bridge.cancelled).toHaveLength(1);

    release();
    bridge.gate = null;

    await waitFor(
      () => {
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('обновлено');
      },
      { timeout: 3000 },
    );
    // Последняя поставленная задача — из актуальной правки.
    expect(bridge.atScheduled[bridge.atScheduled.length - 1]).toMatchObject({
      id: 730_000,
      body: 'Новый созвон',
      atMs: new Date(2026, 10, 4, 21, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1');
  });

  it('частичная постановка показывает «1 из 2» и не считается полностью синхронизированной', async () => {
    const initial = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));

    bridge.atScheduled = [];
    bridge.cancelled = [];
    bridge.started = 0;
    bridge.calls = 0;
    bridge.acceptLimit = 1;
    const edited = [
      task({ title: 'Созвон (перенесён)', date: TODAY, time: '19:00' }),
      task({ title: 'Присед (перенесён)', date: '2026-11-05', time: '08:00' }),
    ];
    const w1 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w1} tasks={edited} />);
    await waitFor(
      () =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'Расписание обновлено: напоминаний 1 из 2',
        ),
      { timeout: 2500 },
    );
    expect(bridge.atScheduled).toHaveLength(1);

    // Та же подпись задач, но новый массив: если подпись не «полностью
    // синхронизирована», эффект попробует разложить напоминания ещё раз.
    bridge.atScheduled = [];
    bridge.cancelled = [];
    bridge.started = 0;
    bridge.calls = 0;
    bridge.acceptLimit = Infinity;
    const retry = edited.map((t) => ({ ...t }));
    const w2 = makeWeek({ tasks: retry });
    rerender(<CoachWeekView week={w2} tasks={retry} />);
    await waitFor(() => expect(bridge.atScheduled).toHaveLength(2), { timeout: 2500 });
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 2');
  });

  it('размонтирование во время отмены не ставит устаревшие напоминания', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks });
    const { container, rerender, unmount } = render(<CoachWeekView week={w0} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));

    bridge.atScheduled = [];
    bridge.cancelled = [];
    bridge.started = 0;
    let releaseCancel!: () => void;
    bridge.cancelGate = new Promise<void>((resolve) => {
      releaseCancel = resolve;
    });
    const edited = [task({ title: 'Созвон (позже)', date: TODAY, time: '20:00' })];
    const w1 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w1} tasks={edited} />);
    await waitFor(() => expect(bridge.cancelled).toHaveLength(1), { timeout: 2000 });

    unmount();
    releaseCancel();
    bridge.cancelGate = null;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(bridge.started).toBe(0);
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('смена задач во время отмены не ставит старый набор — только актуальный', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));

    bridge.atScheduled = [];
    bridge.cancelled = [];
    bridge.started = 0;
    let releaseCancel!: () => void;
    bridge.cancelGate = new Promise<void>((resolve) => {
      releaseCancel = resolve;
    });
    const edit1 = [task({ title: 'Первая правка', date: TODAY, time: '19:00' })];
    const w1 = makeWeek({ tasks: edit1 });
    rerender(<CoachWeekView week={w1} tasks={edit1} />);
    await waitFor(() => expect(bridge.cancelled).toHaveLength(1), { timeout: 2000 });

    const edit2 = [task({ title: 'Вторая правка', date: TODAY, time: '21:00' })];
    const w2 = makeWeek({ tasks: edit2 });
    rerender(<CoachWeekView week={w2} tasks={edit2} />);
    releaseCancel();
    bridge.cancelGate = null;

    await waitFor(() => expect(bridge.atScheduled).toHaveLength(1), { timeout: 3000 });
    expect(bridge.atScheduled[0].body).toBe('Вторая правка');
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1'),
    );
  });

  it('квота при сохранении настройки: напоминания сняты, состояние и журнал не меняются', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const onAudit = vi.fn();
    const { container } = render(<CoachWeekView week={w} tasks={tasks} onAudit={onAudit} />);

    const spy = installThrowingStorage((key) => key === COACH_REMINDERS_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'настройка напоминаний не сохранена',
        ),
      );
      expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
      const toggle = container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement;
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(toggle.textContent).toContain('Напоминать о задачах');
      expect(onAudit).not.toHaveBeenCalled();
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain('Поставлено');
      // Первая отмена — перед постановкой, вторая — откат только что поставленных.
      expect(bridge.cancelled.length).toBeGreaterThanOrEqual(2);
      expect(bridge.cancelled[bridge.cancelled.length - 1]).toContain(730_000);
    } finally {
      spy.mockRestore();
    }
  });
});
