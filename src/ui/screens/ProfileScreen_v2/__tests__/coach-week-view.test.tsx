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
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';

const bridge = vi.hoisted(() => ({
  atScheduled: [] as Array<{ id: number; title: string; body: string; atMs: number }>,
  cancelled: [] as number[][],
  accepted: true,
}));

vi.mock('../../../../core/native-bridge', () => ({
  scheduleLocalNotificationAt: vi.fn(async (id: number, title: string, body: string, atMs: number) => {
    if (!bridge.accepted) return false;
    bridge.atScheduled.push({ id, title, body, atMs });
    return true;
  }),
  cancelScheduledReminders: vi.fn(async (ids: number[]) => {
    bridge.cancelled.push(ids);
  }),
}));

import { CoachWeekView } from '../CoachWeekView';
import { buildCoachWeek } from '../../../../engines/coach/coach-week.engine';
import type { CoachTask } from '../../../../engines/coach/coach-planner.engine';
import type { AthleteSnapshot } from '../../../../engines/coach/coach-athlete-snapshot.engine';
import type { AdherenceResult, WeekAdherence } from '../../../../engines/coach/coach-adherence.engine';
import { readCoachReminderSettings } from '../../../../engines/coach/coach-reminders.engine';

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

beforeEach(() => {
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
});
afterEach(() => {
  cleanup();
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
});
