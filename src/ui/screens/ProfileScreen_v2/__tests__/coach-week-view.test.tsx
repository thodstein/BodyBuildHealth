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
import { useState } from 'react';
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
  backInterceptors: [] as Array<() => boolean>,
}));

const notifyCore = vi.hoisted(() => ({
  syncDue: vi.fn(async (): Promise<SyncDueResult> => ({
    scheduled: 0,
    platform: 'web' as const,
    permission: 'granted' as const,
  })),
  queue: vi.fn(async (): Promise<SyncDueResult | null> => ({
    scheduled: 0,
    platform: 'web' as const,
    permission: 'granted' as const,
  })),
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
  registerBackInterceptor: vi.fn((fn: () => boolean) => {
    bridge.backInterceptors.push(fn);
    return () => {
      const idx = bridge.backInterceptors.indexOf(fn);
      if (idx >= 0) bridge.backInterceptors.splice(idx, 1);
    };
  }),
  runBackInterceptors: vi.fn(() => {
    for (let i = bridge.backInterceptors.length - 1; i >= 0; i--) {
      if (bridge.backInterceptors[i]()) return true;
    }
    return false;
  }),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    syncDueNotifications: notifyCore.syncDue,
    queueDueNotificationSync: notifyCore.queue,
  };
});

import { CoachWeekView } from '../CoachWeekView';
import { registerBackInterceptor, runBackInterceptors } from '../../../../core/native-bridge';
import { shiftIsoDate } from '../../../../core/local-date';
import { buildCoachWeek, coachTaskReminderKey } from '../../../../engines/coach/coach-week.engine';
import type { CoachTask } from '../../../../engines/coach/coach-planner.engine';
import type { AthleteSnapshot } from '../../../../engines/coach/coach-athlete-snapshot.engine';
import type { AdherenceResult, WeekAdherence } from '../../../../engines/coach/coach-adherence.engine';
import { COACH_REMINDERS_KEY, readCoachReminderSettings } from '../../../../engines/coach/coach-reminders.engine';
import {
  NOTIFY_SNOOZE_KEY,
  coachSnoozeKey,
  readNotifySnooze,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
} from '../../../../core/notifications';
import type { SyncDueResult } from '../../../../core/notifications';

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

/** Мини-стенд: листание недель так же, как в ProfileCoachTab (смещение 0..-N). */
function WeekNavHarness({ tasks = [] }: { tasks?: CoachTask[] }) {
  const [offset, setOffset] = useState(0);
  const week = buildCoachWeek({
    today: TODAY,
    weekStart: shiftIsoDate(WEEK_START, offset * 7),
    tasks,
    athletes: [],
    notes: [],
  });
  return (
    <CoachWeekView
      week={week}
      tasks={tasks}
      weekOffset={offset}
      currentToday={TODAY}
      onPrevWeek={() => setOffset((o) => Math.max(-4, o - 1))}
      onNextWeek={() => setOffset((o) => Math.min(0, o + 1))}
    />
  );
}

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
  bridge.backInterceptors = [];
  notifyCore.syncDue.mockReset().mockResolvedValue({ scheduled: 0, platform: 'web', permission: 'granted' });
  notifyCore.queue.mockReset().mockResolvedValue({ scheduled: 0, platform: 'web', permission: 'granted' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  bridge.gate = null;
  bridge.cancelGate = null;
  bridge.backInterceptors = [];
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
    expect(today.getAttribute('aria-label')).toContain('тренировались 1');
    // В будущих днях ничего не «запланировано» — там прочерк.
    const future = container.querySelectorAll('[data-coach="week-day"]')[4];
    expect(future.textContent).toContain('—');
    expect(future.getAttribute('aria-label')).not.toContain('тренировались');
  });

  it('aria-label дня включает число тренировавшихся, когда их больше одного', () => {
    const w = makeWeek({
      athletes: [
        {
          athlete: { id: 'a1', name: 'Иван', status: 'active' },
          snapshot: snapshot({ hasPlan: true, hasAnyData: true, sessionDates: [TODAY] }),
        },
        {
          athlete: { id: 'a2', name: 'Пётр', status: 'active' },
          snapshot: snapshot({ hasPlan: true, hasAnyData: true, sessionDates: [TODAY] }),
        },
      ],
    });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    const today = container.querySelectorAll('[data-coach="week-day"]')[2];
    const label = today.getAttribute('aria-label') ?? '';
    expect(label).toContain('сегодня');
    expect(label).toContain('задач: 0');
    expect(label).toContain('тренировались 2');
  });

  it('просроченные задачи видны отдельным блоком с датами', () => {
    const w = makeWeek({ tasks: [task({ title: 'Старое дело', date: '2026-10-30' })] });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    expect(container.querySelector('[data-coach="week-overdue"]')?.textContent).toContain('Старое дело (30.10)');
  });
});

describe('неделя: выбор дня и детали', () => {
  it('дни — кнопки 44px с aria-label; клик выбирает день, показывает задачи/время/статус и тренировавшихся, повторный клик снимает выбор', () => {
    const tasks = [
      task({ title: 'Созвон', date: TODAY, time: '18:00', reminder: '17:30' }),
      task({ title: 'Сдать анализы', date: TODAY, done: true }),
    ];
    const w = makeWeek({
      tasks,
      athletes: [
        {
          athlete: { id: 'a1', name: 'Иван', status: 'active' },
          snapshot: snapshot({ hasPlan: true, hasAnyData: true, sessionDates: [TODAY] }),
        },
        {
          athlete: { id: 'a2', name: 'Пётр', status: 'active' },
          snapshot: snapshot({ hasPlan: true, hasAnyData: true, sessionDates: [TODAY] }),
        },
      ],
    });
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    const days = container.querySelectorAll('[data-coach="week-day"]');
    expect(days).toHaveLength(7);
    const todayBtn = days[2] as HTMLButtonElement;
    expect(todayBtn.tagName).toBe('BUTTON');
    expect(todayBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(todayBtn.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    expect(todayBtn.getAttribute('aria-label')).toContain('04.11');
    expect(todayBtn.getAttribute('aria-label')).toContain('сегодня');
    expect(todayBtn.getAttribute('aria-label')).toContain('задач: 2');
    expect(todayBtn.getAttribute('aria-label')).toContain('тренировались 2');
    expect(todayBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-coach="week-selected-day"]')).toBeNull();

    fireEvent.click(todayBtn);
    const selected = container.querySelector('[data-coach="week-selected-day"]');
    expect(selected).not.toBeNull();
    expect(selected?.getAttribute('role')).toBe('region');
    expect(selected?.textContent).toContain('04.11');
    expect(selected?.textContent).toContain('Созвон');
    expect(selected?.textContent).toContain('18:00');
    expect(selected?.textContent).toContain('17:30');
    expect(selected?.textContent).toContain('открыто');
    expect(selected?.textContent).toContain('Сдать анализы');
    expect(selected?.textContent).toContain('сделано');
    expect(selected?.textContent).toContain('Иван');
    expect(selected?.textContent).toContain('Пётр');
    expect(todayBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);
    expect(container.querySelector('[data-coach="week-selected-day"]')).toBeNull();
    expect(container.querySelectorAll('[data-coach="week-day"]')[2].getAttribute('aria-pressed')).toBe('false');
  });

  it('пустой день честно пишет «На этот день ничего нет»', () => {
    const w = makeWeek();
    const { container } = render(<CoachWeekView week={w} tasks={[]} />);
    const days = container.querySelectorAll('[data-coach="week-day"]');
    fireEvent.click(days[4] as HTMLElement);
    const selected = container.querySelector('[data-coach="week-selected-day"]');
    expect(selected).not.toBeNull();
    expect(selected?.textContent).toContain('06.11');
    expect(selected?.textContent).toContain('На этот день ничего нет');
    expect(selected?.textContent).not.toContain('Задачи');
    expect(selected?.textContent).not.toContain('Тренировались');
    expect(container.querySelectorAll('[data-coach="week-day"]')[4].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('[data-coach="week-day"]')[4].getAttribute('aria-label')).toContain('задач: 0');
    expect(container.querySelectorAll('[data-coach="week-day"]')[4].getAttribute('aria-label')).not.toContain(
      'тренировались',
    );
  });

  it('выбор дня сбрасывается при смене недели (week.weekStart)', () => {
    const w1 = makeWeek({ tasks: [task({ title: 'Созвон', date: TODAY, time: '18:00' })] });
    const { container, rerender } = render(<CoachWeekView week={w1} tasks={[]} />);
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);
    expect(container.querySelector('[data-coach="week-selected-day"]')).not.toBeNull();

    const nextWeek = buildCoachWeek({
      today: TODAY,
      weekStart: '2026-11-09',
      tasks: [],
      athletes: [],
      notes: [],
    });
    rerender(<CoachWeekView week={nextWeek} tasks={[]} />);
    expect(container.querySelector('[data-coach="week-selected-day"]')).toBeNull();
    expect(
      Array.from(container.querySelectorAll('[data-coach="week-day"]')).some(
        (d) => d.getAttribute('aria-pressed') === 'true',
      ),
    ).toBe(false);
  });
});

describe('неделя: навигация по неделям', () => {
  it('стрелки 44px с доступными подписями; на текущей неделе «вперёд» недоступна', () => {
    const w = makeWeek();
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const { container } = render(
      <CoachWeekView week={w} tasks={[]} weekOffset={0} onPrevWeek={onPrev} onNextWeek={onNext} />,
    );
    const prev = container.querySelector('[data-coach="week-prev"]') as HTMLButtonElement;
    const next = container.querySelector('[data-coach="week-next"]') as HTMLButtonElement;
    expect(prev).not.toBeNull();
    expect(next).not.toBeNull();
    expect(prev.tagName).toBe('BUTTON');
    expect(prev.getAttribute('type')).toBe('button');
    expect(prev.getAttribute('aria-label')).toBe('Предыдущая неделя');
    expect(next.getAttribute('aria-label')).toBe('Следующая неделя');
    for (const btn of [prev, next]) {
      expect(parseFloat(btn.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
      expect(parseFloat(btn.style.minWidth) || 0).toBeGreaterThanOrEqual(44);
    }
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(prev);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('prev показывает прошлую неделю, next возвращает; выбранный день сбрасывается при смене недели', () => {
    const { container } = render(<WeekNavHarness />);
    const root = () => container.querySelector('[data-coach="week"]') as HTMLElement;
    expect(root().getAttribute('data-week-start')).toBe(WEEK_START);
    expect(root().textContent).toContain('02.11–08.11');
    expect((container.querySelector('[data-coach="week-next"]') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(container.querySelector('[data-coach="week-prev"]') as HTMLElement);
    expect(root().getAttribute('data-week-start')).toBe('2026-10-26');
    expect(root().getAttribute('data-week-offset')).toBe('-1');
    expect(root().textContent).toContain('26.10–01.11');
    expect(container.querySelector('[data-coach="week-relative"]')?.textContent).toContain('Прошлая неделя');
    // В прошлой неделе нет «сегодня» — подсветки текущего дня быть не должно.
    expect(container.querySelectorAll('[data-coach="week-day"][data-today="true"]')).toHaveLength(0);

    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[0] as HTMLElement);
    expect(container.querySelector('[data-coach="week-selected-day"]')).not.toBeNull();
    const next = container.querySelector('[data-coach="week-next"]') as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);

    expect(root().getAttribute('data-week-start')).toBe(WEEK_START);
    expect(root().getAttribute('data-week-offset')).toBe('0');
    expect(root().textContent).toContain('02.11–08.11');
    expect(container.querySelector('[data-coach="week-selected-day"]')).toBeNull();
    expect((container.querySelector('[data-coach="week-next"]') as HTMLButtonElement).disabled).toBe(true);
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
  it('просмотр прошлой недели не трогает напоминания: переключателя нет, авто-синк молчит', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const pastWeek = buildCoachWeek({
      today: TODAY,
      weekStart: '2026-10-26',
      tasks,
      athletes: [],
      notes: [],
    });
    const { container } = render(<CoachWeekView week={pastWeek} tasks={tasks} weekOffset={-1} currentToday={TODAY} />);
    expect(container.querySelector('[data-coach="reminders-toggle"]')).toBeNull();
    expect(container.querySelector('[data-coach="week-past-hint"]')?.textContent).toContain('на текущей');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(notifyCore.queue).not.toHaveBeenCalled();
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
  });

  /** Итог core-синка с каналом тренера (730000+). */
  const coachResult = (over: Partial<{ scheduled: number; planned: number; hasTimed: boolean }> = {}) => ({
    scheduled: 0,
    platform: 'native' as const,
    permission: 'granted' as const,
    coach: { scheduled: 1, planned: 1, hasTimed: true, ...over },
  });

  it('до нажатия ничего не ставится и настройка выключена', () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    render(<CoachWeekView week={w} tasks={tasks} />);
    expect(bridge.atScheduled).toHaveLength(0);
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
    expect(notifyCore.queue).not.toHaveBeenCalled();
  });

  it('включение пишет настройку и делегирует постановку в core-синк (сам не ставит 730000+)', async () => {
    const tasks = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    notifyCore.syncDue.mockResolvedValue(coachResult({ scheduled: 2, planned: 2 }));
    const w = makeWeek({ tasks });
    const onAudit = vi.fn();
    const { container } = render(<CoachWeekView week={w} tasks={tasks} onAudit={onAudit} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Поставлено напоминаний: 2',
      ),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
    const remindersStatus = container.querySelector('[data-coach="reminders-status"]') as HTMLElement;
    expect(remindersStatus.getAttribute('role')).toBe('status');
    expect(remindersStatus.getAttribute('aria-live')).toBe('polite');
    expect(notifyCore.syncDue).toHaveBeenCalledTimes(1);
    expect(onAudit).toHaveBeenCalledWith('reminders-enabled');
    // Компонент больше не вызывает native-bridge напрямую — только core.
    expect(bridge.atScheduled).toHaveLength(0);
    expect(bridge.cancelled).toHaveLength(0);
    expect(bridge.started).toBe(0);
  });

  it('выключение делегирует снятие в core-синк и не трогает native-bridge само', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    notifyCore.syncDue.mockResolvedValue(coachResult({ scheduled: 1, planned: 1 }));
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(true));

    notifyCore.syncDue.mockResolvedValue({ scheduled: 0, platform: 'native', permission: 'granted' });
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(false));
    await waitFor(() => expect(notifyCore.syncDue).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('выключены'),
    );
    expect(bridge.cancelled).toHaveLength(0);
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('задачи без времени — нечего напоминать, настройка остаётся выключенной', async () => {
    const tasks = [task({ title: 'Без времени', date: TODAY })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('нет времени'),
    );
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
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
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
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

  it('прошедшее сегодня пропускается, а будущее сегодня и завтра ставится (через core)', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 19, 0, 0));
    const tasks = [
      task({ title: 'Прошло', date: TODAY, time: '18:00' }),
      task({ title: 'Позже сегодня', date: TODAY, time: '21:00' }),
      task({ title: 'Завтра', date: '2026-11-05', time: '07:30' }),
    ];
    notifyCore.syncDue.mockResolvedValue(coachResult({ scheduled: 2, planned: 2 }));
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Поставлено напоминаний: 2',
      ),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
    expect(notifyCore.syncDue).toHaveBeenCalledTimes(1);
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('устройство не приняло напоминания — честно, задачи остаются', async () => {
    notifyCore.syncDue.mockResolvedValue(coachResult({ scheduled: 0, planned: 1 }));
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('Ничего не потеряно'),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
    // После отката core обязан восстановить свои web-таймеры/канал 690000+.
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledWith(0));
    const toggle = container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('core-синк упал — настройка откатывается, сообщение честное', async () => {
    notifyCore.syncDue.mockRejectedValueOnce(new Error('boom'));
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const onAudit = vi.fn();
    const { container } = render(<CoachWeekView week={w} tasks={tasks} onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Не удалось поставить напоминания',
      ),
    );
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
    expect(onAudit).not.toHaveBeenCalled();
    // Сбой синка тоже откатывает настройку — прежний канал core возвращаем.
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledWith(0));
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
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
    expect(bridge.atScheduled).toHaveLength(0);
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
  });

  it('мастер выключен при enabled-настройке — авто-синк не ставит 730000+ и честно пишет статус', async () => {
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
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledWith(0));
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
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 1, planned: 1 }));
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
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('обновлено'),
      { timeout: 2500 },
    );
    expect(notifyCore.queue).toHaveBeenCalled();
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('правка/удаление задачи при включённых напоминаниях пересобирает расписание через core', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 2, planned: 2 }));
    const tasks = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w = makeWeek({ tasks });
    const { container, rerender } = render(<CoachWeekView week={w} tasks={tasks} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 2'),
      { timeout: 2500 },
    );

    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 1, planned: 1 }));
    const left = [tasks[0]];
    const w2 = makeWeek({ tasks: left });
    rerender(<CoachWeekView week={w2} tasks={left} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1'),
      { timeout: 2500 },
    );
    expect(notifyCore.queue.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(notifyCore.syncDue).not.toHaveBeenCalled();
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('авто-пересборка при всех прошедших временах честно говорит «уже прошли», а не отказ устройства', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 1, planned: 1, hasTimed: true }));
    const initial = [task({ title: 'Созвон', date: TODAY, time: '21:00' })];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1'),
      { timeout: 2500 },
    );

    vi.setSystemTime(new Date(2026, 10, 4, 22, 0, 0));
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 0, planned: 0, hasTimed: true }));
    const past = [task({ title: 'Созвон (перенесён)', date: TODAY, time: '21:00' })];
    const w1 = makeWeek({ tasks: past });
    rerender(<CoachWeekView week={w1} tasks={past} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('уже прошли'),
      { timeout: 2500 },
    );
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain(
      'Устройство не приняло',
    );
  });

  it('авто-пересборка: будущие задачи есть, но устройство не приняло — честный отказ', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 1, planned: 1, hasTimed: true }));
    const initial = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1'),
      { timeout: 2500 },
    );

    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 0, planned: 1, hasTimed: true }));
    const edited = [task({ title: 'Созвон', date: TODAY, time: '19:00' })];
    const w1 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w1} tasks={edited} />);
    await waitFor(
      () =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'Устройство не приняло',
        ),
      { timeout: 2500 },
    );
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain('нет в будущем');
  });

  it('частичная постановка показывает «1 из 2» и не считается полностью синхронизированной', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 1, planned: 2 }));
    const initial = [
      task({ title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ title: 'Присед', date: '2026-11-05', time: '07:30' }),
    ];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    await waitFor(
      () =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'Расписание обновлено: напоминаний 1 из 2',
        ),
      { timeout: 2500 },
    );

    // Та же подпись задач, но новый массив: если подпись не «полностью
    // синхронизирована», эффект попробует разложить напоминания ещё раз.
    notifyCore.queue.mockResolvedValue(coachResult({ scheduled: 2, planned: 2 }));
    const retry = initial.map((t) => ({ ...t }));
    const w1 = makeWeek({ tasks: retry });
    rerender(<CoachWeekView week={w1} tasks={retry} />);
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 2'),
      { timeout: 2500 },
    );
    expect(notifyCore.queue.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('смена задач во время пересборки не применяет устаревший результат', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    let resolveFirst!: (v: unknown) => void;
    let resolveSecond!: (v: unknown) => void;
    notifyCore.queue
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)) as never)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)) as never);
    const initial = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks: initial });
    const { container, rerender } = render(<CoachWeekView week={w0} tasks={initial} />);
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledTimes(1));

    const edited = [task({ title: 'Новый созвон', date: TODAY, time: '21:00' })];
    const w1 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w1} tasks={edited} />);
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledTimes(2));

    // Первая (устаревшая) пересборка вернулась позже второй — её результат не применяется.
    resolveFirst(coachResult({ scheduled: 1, planned: 5 }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent ?? '').not.toContain('из 5');

    resolveSecond(coachResult({ scheduled: 1, planned: 1 }));
    await waitFor(
      () => expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('напоминаний 1'),
      { timeout: 2500 },
    );
    expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain('из 5');
  });

  it('размонтирование во время пересборки не обновляет состояние и не трогает bridge', async () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
    let resolvePending!: (v: unknown) => void;
    notifyCore.queue.mockImplementationOnce(() => new Promise((resolve) => (resolvePending = resolve)) as never);
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w0 = makeWeek({ tasks });
    const { unmount } = render(<CoachWeekView week={w0} tasks={tasks} />);
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledTimes(1));
    unmount();
    resolvePending(coachResult({ scheduled: 1, planned: 1 }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(bridge.started).toBe(0);
    expect(bridge.atScheduled).toHaveLength(0);
  });

  it('квота при сохранении настройки: напоминания не включаются, состояние и журнал не меняются', async () => {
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
      expect(notifyCore.syncDue).not.toHaveBeenCalled();
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).not.toContain('Поставлено');
      expect(bridge.cancelled).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('сбой синка при выключении — честная ошибка, а не «выключены»', async () => {
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    notifyCore.syncDue.mockResolvedValueOnce(coachResult({ scheduled: 1, planned: 1 }));
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);

    const toggle = () => container.querySelector('[data-coach="reminders-toggle"]') as HTMLButtonElement;
    fireEvent.click(toggle());
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain('Поставлено'),
    );
    await waitFor(() => expect(toggle().disabled).toBe(false));
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);

    notifyCore.syncDue.mockRejectedValueOnce(new Error('sync failed'));
    fireEvent.click(toggle());
    await waitFor(() =>
      expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
        'Не удалось пересобрать расписание',
      ),
    );
    const status = container.querySelector('[data-coach="reminders-status"]')?.textContent ?? '';
    expect(status).toContain('старые напоминания могли остаться');
    expect(status).not.toContain('выключены');
    expect(readCoachReminderSettings(localStorage).enabled).toBe(false);
  });

  it('размонтирование до ответа синка при отказе устройства откатывает настройку в false', async () => {
    let resolveSync!: (v: unknown) => void;
    notifyCore.syncDue.mockImplementationOnce(() => new Promise((resolve) => (resolveSync = resolve)) as never);
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container, unmount } = render(<CoachWeekView week={w} tasks={tasks} />);

    fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
    await waitFor(() => expect(notifyCore.syncDue).toHaveBeenCalledTimes(1));
    expect(readCoachReminderSettings(localStorage).enabled).toBe(true);

    unmount();
    resolveSync(coachResult({ scheduled: 0, planned: 1 }));
    await waitFor(() => expect(readCoachReminderSettings(localStorage).enabled).toBe(false));
    await waitFor(() => expect(notifyCore.queue).toHaveBeenCalledWith(0));
  });

  it('квота при откате включения: честно сообщает, что настройка могла остаться включённой', async () => {
    let resolveSync!: (v: unknown) => void;
    let failReminderWrites = false;
    notifyCore.syncDue.mockImplementationOnce(() => new Promise((resolve) => (resolveSync = resolve)) as never);
    const tasks = [task({ title: 'Созвон', date: TODAY, time: '18:00' })];
    const w = makeWeek({ tasks });
    const { container } = render(<CoachWeekView week={w} tasks={tasks} />);
    const spy = installThrowingStorage((key) => failReminderWrites && key === COACH_REMINDERS_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="reminders-toggle"]') as HTMLElement);
      await waitFor(() => expect(notifyCore.syncDue).toHaveBeenCalledTimes(1));
      expect(readCoachReminderSettings(localStorage).enabled).toBe(true);

      failReminderWrites = true;
      await act(async () => {
        resolveSync(coachResult({ scheduled: 0, planned: 1 }));
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(container.querySelector('[data-coach="reminders-status"]')?.textContent).toContain(
          'Не удалось откатить настройку напоминаний',
        ),
      );
      const status = container.querySelector('[data-coach="reminders-status"]')?.textContent ?? '';
      expect(status).toContain('могли остаться включёнными');
      expect(status).not.toContain('Ничего не потеряно');
      expect(status).not.toContain('Поставлено');
      expect(readCoachReminderSettings(localStorage).enabled).toBe(true);
      expect(container.querySelector('[data-coach="reminders-toggle"]')?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('snooze напоминаний тренера', () => {
  const enableCoachReminders = () => {
    localStorage.setItem(
      COACH_REMINDERS_KEY,
      JSON.stringify({ version: 1, enabled: true, enabledAt: '2026-11-01T10:00:00.000Z' }),
    );
  };
  const setMaster = (on: boolean) => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { notificationsEnabled: on } } }));
  };
  const renderSelectedToday = (tasks: CoachTask[], opts: { currentToday?: string } = {}) => {
    const w = makeWeek({ tasks });
    const utils = render(<CoachWeekView week={w} tasks={tasks} currentToday={opts.currentToday ?? TODAY} />);
    fireEvent.click(utils.container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);
    return { ...utils, week: w };
  };
  const snoozeTrigger = (container: HTMLElement, taskId: string) =>
    container.querySelector(`[data-task-id="${taskId}"] [data-coach="day-snooze"]`) as HTMLButtonElement | null;
  const menuItems = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('[data-coach="day-snooze-menu"] [role="menuitem"]')) as HTMLButtonElement[];
  const noticeText = (container: HTMLElement) =>
    container.querySelector('[data-coach="day-snooze-notice"]')?.textContent ?? '';
  const openSnooze = (container: HTMLElement, taskId: string) => {
    const trigger = snoozeTrigger(container, taskId)!;
    trigger.focus();
    fireEvent.click(trigger);
    return trigger;
  };

  it('кнопка только у сегодняшних задач со временем: 44px, aria; меню role=menu с опциями 44px', () => {
    const tasks = [
      task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' }),
      task({ id: 't2', title: 'Только reminder', date: TODAY, reminder: '09:15' }),
      task({ id: 't3', title: 'Без времени', date: TODAY }),
      task({ id: 't4', title: 'Завтра', date: '2026-11-05', time: '10:00' }),
      task({ id: 't5', title: 'Вчера', date: '2026-11-03', time: '10:00' }),
    ];
    const { container } = renderSelectedToday(tasks);
    const t1Btn = snoozeTrigger(container, 't1');
    const t2Btn = snoozeTrigger(container, 't2');
    expect(t1Btn).not.toBeNull();
    expect(t2Btn).not.toBeNull();
    expect(snoozeTrigger(container, 't3')).toBeNull();
    expect(snoozeTrigger(container, 't4')).toBeNull();
    expect(snoozeTrigger(container, 't5')).toBeNull();
    for (const btn of [t1Btn!, t2Btn!]) {
      expect(btn.tagName).toBe('BUTTON');
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-label')).toBe('Отложить напоминание');
      expect(btn.getAttribute('aria-haspopup')).toBe('menu');
      expect(btn.getAttribute('aria-expanded')).toBe('false');
      expect(parseFloat(btn.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
      expect(parseFloat(btn.style.minWidth) || 0).toBeGreaterThanOrEqual(44);
    }

    // В чужие дни кнопки нет: выбираем завтра.
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[3] as HTMLElement);
    expect(container.querySelector('[data-coach="day-snooze"]')).toBeNull();
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);

    const trigger = openSnooze(container, 't1');
    const menu = container.querySelector('[data-coach="day-snooze-menu"]') as HTMLElement;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(trigger.getAttribute('aria-controls')).toBe(menu.getAttribute('id'));
    expect(menu.querySelector('select, input, textarea')).toBeNull();
    const items = menuItems(container);
    expect(items.map((el) => el.textContent)).toEqual(['+1 час', '+3 часа', 'До утра (09:00)']);
    for (const el of items) {
      expect(el.getAttribute('role')).toBe('menuitem');
      expect(parseFloat(el.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
      expect(parseFloat(el.style.minWidth) || 0).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('[data-coach="day-snooze-clear"]')).toBeNull();
  });

  it('«Сбросить отложенное» появляется только при активной записи snooze', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    setNotifySnooze(key, new Date(2026, 10, 4, 19, 0, 0, 0).getTime(), localStorage);
    const { container } = renderSelectedToday(tasks);
    openSnooze(container, 't1');
    const items = menuItems(container);
    expect(items.map((el) => el.textContent)).toEqual(['+1 час', '+3 часа', 'До утра (09:00)', 'Сбросить отложенное']);
    const clear = container.querySelector('[data-coach="day-snooze-clear"]') as HTMLButtonElement;
    expect(parseFloat(clear.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    expect(parseFloat(clear.style.minWidth) || 0).toBeGreaterThanOrEqual(44);
  });

  it('«+1 час» пишет coach:<date>:<time>:<titleLower>, не меняет задачу, зовёт синк и сообщает время', () => {
    const tasks = [task({ id: 't1', title: '  СОЗВОН  ', date: TODAY, time: '18:00' })];
    const snapshotBefore = JSON.stringify(tasks);
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);

    const reminderKey = coachTaskReminderKey(tasks[0])!;
    expect(reminderKey).toBe(`${TODAY}:18:00:созвон`);
    const key = coachSnoozeKey(reminderKey);
    expect(key).toBe(`coach:${TODAY}:18:00:созвон`);
    const expectedUntil = new Date(2026, 10, 4, 19, 0, 0, 0).getTime();
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: expectedUntil });
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [key]: expectedUntil });
    expect(notifyCore.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Напоминание отложено до 19:00');
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(JSON.stringify(tasks)).toBe(snapshotBefore);
  });

  it('«Сбросить отложенное» убирает запись, сообщает и зовёт синк', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    setNotifySnooze(key, new Date(2026, 10, 4, 19, 0, 0, 0).getTime(), localStorage);
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-clear"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(notifyCore.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Отложенное напоминание снято');
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('«До утра (09:00)» ставит ближайшее локальное 09:00', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-morning"]') as HTMLElement);
    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: new Date(2026, 10, 5, 9, 0, 0, 0).getTime() });
    expect(noticeText(container)).toContain('до 09:00');
    expect(noticeText(container)).toContain('05.11');
    expect(notifyCore.queue).toHaveBeenCalledTimes(1);
  });

  it('тихие часы 22:00–08:00: в 23:30 «+1 час» показывает 08:00 следующего дня, а не 00:30', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 23, 30, 0));
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const tasks = [task({ id: 't1', title: 'Вечерняя', date: TODAY, time: '18:30' })];
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);

    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: new Date(2026, 10, 5, 0, 30, 0, 0).getTime() });
    const notice = noticeText(container);
    expect(notice).toContain('08:00');
    expect(notice).toContain('05.11');
    expect(notice).not.toContain('00:30');
    expect(notifyCore.queue).toHaveBeenCalledTimes(1);
  });

  it('будущее сырое время в тихих часах считается от 08:00: 07:00 +1 час → 09:00', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 6, 0, 0));
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: false,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const tasks = [task({ id: 't1', title: 'Рано утром', date: TODAY, time: '07:00' })];
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);

    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: new Date(2026, 10, 4, 9, 0, 0, 0).getTime() });
    expect(noticeText(container)).toContain('до 09:00');
  });

  it('напоминания тренера выключены: честный notice, карта не пишется, синка нет', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);
    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(noticeText(container)).toContain('Напоминания тренера выключены — отложить нельзя');
    expect(notifyCore.queue).not.toHaveBeenCalled();
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('мастер уведомлений выключен: snooze тренера не пишет карту, честный notice, без синка', () => {
    setMaster(false);
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    // Канал тренера включён в хранилище, но мастер выключен — гейт обязан сработать.
    enableCoachReminders();
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);
    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(noticeText(container)).toContain('Напоминания тренера выключены — отложить нельзя');
    expect(notifyCore.queue).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  it('«Сбросить отложенное» работает без гейтов, даже если мастер и канал тренера выключены', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    setNotifySnooze(key, new Date(2026, 10, 4, 19, 0, 0, 0).getTime(), localStorage);
    setMaster(false);
    const { container } = renderSelectedToday(tasks);
    const trigger = openSnooze(container, 't1');
    expect(menuItems(container).map((el) => el.textContent)).toContain('Сбросить отложенное');
    fireEvent.click(container.querySelector('[data-coach="day-snooze-clear"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(notifyCore.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Отложенное напоминание снято');
    expect(document.activeElement).toBe(trigger);
  });

  it('квота при записи snooze: честная ошибка в notice, без синка и без изменения карты', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    const trigger = openSnooze(container, 't1');
    const spy = installThrowingStorage((key) => key === NOTIFY_SNOOZE_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="day-snooze-1h"]') as HTMLElement);
      expect(noticeText(container)).toContain('Не хватило места');
      expect(readNotifySnooze(localStorage)).toEqual({});
      expect(notifyCore.queue).not.toHaveBeenCalled();
      expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
    }
  });

  it('квота при снятии snooze: честная ошибка, запись остаётся, без синка', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const key = coachSnoozeKey(coachTaskReminderKey(tasks[0])!);
    const until = new Date(2026, 10, 4, 19, 0, 0, 0).getTime();
    setNotifySnooze(key, until, localStorage);
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    const trigger = openSnooze(container, 't1');
    const spy = installThrowingStorage((k) => k === NOTIFY_SNOOZE_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="day-snooze-clear"]') as HTMLElement);
      expect(noticeText(container)).toContain('Не хватило места');
      expect(readNotifySnooze(localStorage)).toEqual({ [key]: until });
      expect(notifyCore.queue).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
    }
  });

  it('стрелки/Home/End двигают фокус, Enter выбирает; Escape, Tab и клик снаружи закрывают', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    enableCoachReminders();
    notifyCore.queue.mockClear();
    const trigger = openSnooze(container, 't1');
    const items = () => menuItems(container);

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items()[1]);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'End' });
    expect(document.activeElement).toBe(items()[2]);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(document.activeElement).toBe(items()[0]);

    // Enter на втором пункте («+3 часа»): 18:00 + 3ч = 21:00.
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({
      [coachSnoozeKey(coachTaskReminderKey(tasks[0])!)]: new Date(2026, 10, 4, 21, 0, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('21:00');
    expect(document.activeElement).toBe(trigger);

    // Escape закрывает и возвращает фокус.
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Tab тоже закрывает меню и возвращает фокус.
    fireEvent.click(trigger);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Клик снаружи закрывает меню.
    fireEvent.click(trigger);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
  });

  it('клавиатурное открытие (Enter и Space): фокус на первом пункте', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    const trigger = snoozeTrigger(container, 't1')!;
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(menuItems(container)[0]);
    fireEvent.keyDown(window, { key: 'Escape' });

    trigger.focus();
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    expect(document.activeElement).toBe(menuItems(container)[0]);
  });

  it('системная «назад» закрывает только меню (LIFO после других обработчиков) и возвращает фокус', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container } = renderSelectedToday(tasks);
    const other = vi.fn(() => true);
    const unregisterOther = registerBackInterceptor(other);
    try {
      const trigger = openSnooze(container, 't1');
      expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      expect(other).not.toHaveBeenCalled();
      expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
      expect(container.querySelector('[data-coach="week-selected-day"]')).not.toBeNull();
      expect(document.activeElement).toBe(trigger);
      // Меню сняло свой перехватчик — следующий Back уходит прежнему обработчику.
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      expect(other).toHaveBeenCalledTimes(1);
    } finally {
      unregisterOther();
    }
  });

  it('меню закрывается при смене выбранного дня, недели и при изменении задач', () => {
    const tasks = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '18:00' })];
    const { container, rerender } = renderSelectedToday(tasks);
    openSnooze(container, 't1');
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();

    // Смена дня (завтра) закрывает меню; возврат на сегодня его не открывает.
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[3] as HTMLElement);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(snoozeTrigger(container, 't1')?.getAttribute('aria-expanded')).toBe('false');

    openSnooze(container, 't1');
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    const nextWeek = buildCoachWeek({
      today: TODAY,
      weekStart: '2026-11-09',
      tasks: [],
      athletes: [],
      notes: [],
    });
    rerender(<CoachWeekView week={nextWeek} tasks={tasks} currentToday={TODAY} />);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
    expect(container.querySelector('[data-coach="week-selected-day"]')).toBeNull();

    // Возвращаем текущую неделю, выбираем день, открываем меню — новая подпись задач закрывает его.
    const w = makeWeek({ tasks });
    rerender(<CoachWeekView week={w} tasks={tasks} currentToday={TODAY} />);
    fireEvent.click(container.querySelectorAll('[data-coach="week-day"]')[2] as HTMLElement);
    openSnooze(container, 't1');
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).not.toBeNull();
    const edited = [task({ id: 't1', title: 'Созвон', date: TODAY, time: '19:00' })];
    const w2 = makeWeek({ tasks: edited });
    rerender(<CoachWeekView week={w2} tasks={edited} currentToday={TODAY} />);
    expect(container.querySelector('[data-coach="day-snooze-menu"]')).toBeNull();
  });
});
