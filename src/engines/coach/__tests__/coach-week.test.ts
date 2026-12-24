import { describe, expect, it } from 'vitest';
import {
  buildCoachWeek,
  coachTaskReminderKey,
  collectCoachReminderCandidates,
  planCoachReminders,
  planCoachRemindersInfo,
  weekDayLabel,
  weekdayIndexOf,
} from '../coach-week.engine';
import type { CoachTask } from '../coach-planner.engine';
import type { AthleteSnapshot } from '../coach-athlete-snapshot.engine';
import type { AdherenceResult, WeekAdherence } from '../coach-adherence.engine';

/** 2026-11-04 — среда; неделя 02.11–08.11. */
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

const adherence = (over: Partial<AdherenceResult> = {}): AdherenceResult => ({
  ...week(),
  plan: { sessionsPerWeek: 3, focus: 'Сила', track: 'pl' },
  previous: week(),
  line: 'выполнение: 1 из 3 за неделю, 33%',
  attention: 'план недели не выполнен: 1 из 3',
  ...over,
});

const athlete = (id: string, name: string, status: 'active' | 'paused' | 'archived' = 'active') => ({
  id,
  name,
  status,
});

describe('дни недели', () => {
  it('индекс дня: понедельник 0, воскресенье 6', () => {
    expect(weekdayIndexOf('2026-11-02')).toBe(0);
    expect(weekdayIndexOf('2026-11-04')).toBe(2);
    expect(weekdayIndexOf('2026-11-08')).toBe(6);
  });

  it('подпись дня короткая и с датой', () => {
    expect(weekDayLabel('2026-11-04')).toBe('Ср 04.11');
  });
});

describe('недельный вид', () => {
  it('семь дней от понедельника; сегодня помечено, прошлое помечено', () => {
    const w = buildCoachWeek({ today: TODAY, weekStart: WEEK_START, tasks: [], athletes: [], notes: [] });
    expect(w.days).toHaveLength(7);
    expect(w.days[0].date).toBe('2026-11-02');
    expect(w.days[6].date).toBe('2026-11-08');
    expect(w.days.find((d) => d.date === TODAY)?.isToday).toBe(true);
    expect(w.days.find((d) => d.date === '2026-11-02')?.isPast).toBe(true);
    expect(w.days.find((d) => d.date === '2026-11-06')?.isPast).toBe(false);
  });

  it('задачи раскладываются по датам, со временем — раньше «на весь день»', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [
        task({ title: 'Весь день', date: TODAY }),
        task({ title: 'В 18:00', date: TODAY, time: '18:00' }),
        task({ title: 'В 09:30', date: TODAY, time: '09:30' }),
        task({ title: 'Вне недели', date: '2026-11-20' }),
      ],
      athletes: [],
      notes: [],
    });
    const today = w.days.find((d) => d.date === TODAY)!;
    expect(today.tasks.map((t) => t.title)).toEqual(['В 09:30', 'В 18:00', 'Весь день']);
    expect(w.tasksTotal).toBe(3);
  });

  it('просроченные незакрытые задачи — отдельно, закрытые не считаются', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [
        task({ title: 'Старая', date: '2026-10-30' }),
        task({ title: 'Старая закрыта', date: '2026-10-30', done: true }),
        task({ title: 'Сегодня', date: TODAY }),
      ],
      athletes: [],
      notes: [],
    });
    expect(w.overdue.map((t) => t.title)).toEqual(['Старая']);
  });

  it('реальные тренировки раскладываются по дням как факт', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [],
      athletes: [
        {
          athlete: athlete('a1', 'Иван'),
          snapshot: snapshot({ sessionDates: ['2026-11-02', '2026-11-04', '2026-11-04'] }),
        },
        {
          athlete: athlete('a2', 'Пётр'),
          snapshot: snapshot({ sessionDates: ['2026-11-04'] }),
        },
      ],
      notes: [],
    });
    expect(w.days.find((d) => d.date === '2026-11-02')?.trained).toEqual([{ athleteId: 'a1', athleteName: 'Иван' }]);
    expect(w.days.find((d) => d.date === TODAY)?.trained.map((f) => f.athleteName)).toEqual(['Иван', 'Пётр']);
  });

  it('архив не попадает в тренировки и обзор', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [],
      athletes: [
        {
          athlete: athlete('a1', 'Иван', 'archived'),
          snapshot: snapshot({ sessionDates: [TODAY], lastCheckin: '2026-10-01' }),
          adherence: adherence(),
        },
      ],
      notes: [],
    });
    expect(w.days.find((d) => d.date === TODAY)?.trained).toEqual([]);
    expect(w.review.lastWeekMissed).toEqual([]);
  });
});

describe('обзор недели', () => {
  it('без программы, провал прошлой недели, старый чек-ин — три разных факта', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [],
      athletes: [
        {
          athlete: athlete('a1', 'Иван'),
          snapshot: snapshot({ hasPlan: false, lastCheckin: '2026-10-20' }),
          adherence: adherence(),
        },
        {
          athlete: athlete('a2', 'Анна'),
          snapshot: snapshot({
            hasPlan: true,
            hasAnyData: true,
            lastCheckin: '2026-11-03',
            sessionDates: [TODAY],
          }),
        },
      ],
      notes: [],
    });
    expect(w.review.withoutPlan.map((a) => a.athleteName)).toEqual(['Иван']);
    expect(w.review.lastWeekMissed).toEqual([{ athleteId: 'a1', athleteName: 'Иван', done: 1, planned: 3 }]);
    expect(w.review.noCheckinThisWeek).toEqual([{ athleteId: 'a1', athleteName: 'Иван', lastCheckin: '2026-10-20' }]);
  });

  it('комментарии к неделе: только эта неделя и только с известным атлетом', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [],
      athletes: [{ athlete: athlete('a1', 'Иван') }],
      notes: [
        {
          id: 'n1',
          title: '',
          body: 'Сон 6 ч',
          athleteId: 'a1',
          week: WEEK_START,
          pinned: false,
          dueAt: null,
          priority: 'normal',
          createdAt: '2026-11-04T10:00:00.000Z',
          updatedAt: '2026-11-04T10:00:00.000Z',
        },
        {
          id: 'n2',
          title: '',
          body: 'Прошлая неделя',
          athleteId: 'a1',
          week: '2026-10-26',
          pinned: false,
          dueAt: null,
          priority: 'normal',
          createdAt: '2026-11-04T10:00:00.000Z',
          updatedAt: '2026-11-04T10:00:00.000Z',
        },
      ],
    });
    expect(w.review.comments).toEqual([{ athleteId: 'a1', athleteName: 'Иван', body: 'Сон 6 ч' }]);
  });

  it('счётчики задач недели считают только её дни', () => {
    const w = buildCoachWeek({
      today: TODAY,
      weekStart: WEEK_START,
      tasks: [
        task({ title: 'A', date: '2026-11-02', done: true }),
        task({ title: 'B', date: '2026-11-08' }),
        task({ title: 'C', date: '2026-11-09' }),
      ],
      athletes: [],
      notes: [],
    });
    expect(w.tasksTotal).toBe(2);
    expect(w.tasksDone).toBe(1);
  });
});

describe('напоминания', () => {
  it('только незакрытые с временем, начиная с сегодня', () => {
    const items = planCoachReminders(
      [
        task({ title: 'Сегодня 18:00', date: TODAY, time: '18:00' }),
        task({ title: 'Вчера', date: '2026-11-03', time: '18:00' }),
        task({ title: 'Без времени', date: TODAY }),
        task({ title: 'Закрыта', date: TODAY, time: '08:00', done: true }),
        task({ title: 'Завтра', date: '2026-11-05', time: '07:15' }),
      ],
      { today: TODAY },
    );
    expect(items.map((i) => i.body)).toEqual(['Сегодня 18:00', 'Завтра']);
    expect(items[0]).toMatchObject({
      date: TODAY,
      weekdayIndex: 2,
      hour: 18,
      minute: 0,
      atMs: new Date(2026, 10, 4, 18, 0, 0, 0).getTime(),
    });
    expect(items[1]).toMatchObject({
      date: '2026-11-05',
      weekdayIndex: 3,
      hour: 7,
      minute: 15,
      atMs: new Date(2026, 10, 5, 7, 15, 0, 0).getTime(),
    });
  });

  it('берёт reminder вместо time и умеет напоминать по одному reminder', () => {
    const items = planCoachReminders(
      [
        task({ title: 'С напоминанием', date: TODAY, time: '18:00', reminder: '08:15' }),
        task({ title: 'Только reminder', date: '2026-11-05', reminder: '07:00' }),
      ],
      { today: TODAY },
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      date: TODAY,
      hour: 8,
      minute: 15,
      atMs: new Date(2026, 10, 4, 8, 15, 0, 0).getTime(),
    });
    expect(items[1]).toMatchObject({
      date: '2026-11-05',
      hour: 7,
      minute: 0,
      atMs: new Date(2026, 10, 5, 7, 0, 0, 0).getTime(),
    });
  });

  it('одинаковые день+время+заголовок не дублируются', () => {
    const items = planCoachReminders(
      [task({ title: 'Присед', date: TODAY, time: '18:00' }), task({ title: '  присед ', date: TODAY, time: '18:00' })],
      { today: TODAY },
    );
    expect(items).toHaveLength(1);
  });

  it('технический потолок соблюдается (и не раздувается больше 20 по умолчанию)', () => {
    const tasks = Array.from({ length: 40 }, (_, i) =>
      task({ title: `Задача ${i}`, date: TODAY, time: `${String(8 + (i % 10)).padStart(2, '0')}:00` }),
    );
    expect(planCoachReminders(tasks, { today: TODAY })).toHaveLength(20);
    expect(planCoachReminders(tasks, { today: TODAY, max: 3 })).toHaveLength(3);
  });

  it('now отсекает уже прошедшие сегодняшние времена, включая границу', () => {
    const now = new Date(2026, 10, 4, 18, 0, 0, 0).getTime();
    const items = planCoachReminders(
      [
        task({ title: 'Прошло', date: TODAY, time: '17:59' }),
        task({ title: 'Ровно сейчас', date: TODAY, time: '18:00' }),
        task({ title: 'Позже сегодня', date: TODAY, time: '18:01' }),
        task({ title: 'Завтра', date: '2026-11-05', time: '07:00' }),
      ],
      { today: TODAY, now },
    );
    expect(items.map((i) => i.body)).toEqual(['Позже сегодня', 'Завтра']);
  });

  it('без now поведение прежнее: время сегодня не зависит от реальных часов', () => {
    const items = planCoachReminders([task({ title: 'Сегодня рано', date: TODAY, time: '00:05' })], {
      today: TODAY,
    });
    expect(items.map((i) => i.body)).toEqual(['Сегодня рано']);
  });

  it('потолок max считается по оставшимся будущим напоминаниям', () => {
    const now = new Date(2026, 10, 4, 10, 0, 0, 0).getTime();
    const items = planCoachReminders(
      [
        task({ title: '08:00', date: TODAY, time: '08:00' }),
        task({ title: '09:00', date: TODAY, time: '09:00' }),
        task({ title: '11:00', date: TODAY, time: '11:00' }),
        task({ title: '12:00', date: TODAY, time: '12:00' }),
      ],
      { today: TODAY, now, max: 2 },
    );
    expect(items.map((i) => i.body)).toEqual(['11:00', '12:00']);
  });

  it('coachTaskReminderKey возвращает ровно тот же ключ, что planCoachReminders', () => {
    const withTime = task({ title: '  Созвон с атлетом  ', date: TODAY, time: '18:00' });
    const withReminder = task({ title: 'План на завтра', date: '2026-11-05', time: '18:00', reminder: '07:15' });
    const planned = planCoachReminders([withTime, withReminder], { today: TODAY });
    expect(planned.map((i) => i.key)).toEqual([`${TODAY}:18:00:созвон с атлетом`, `2026-11-05:07:15:план на завтра`]);
    expect(coachTaskReminderKey(withTime)).toBe(planned[0].key);
    expect(coachTaskReminderKey(withReminder)).toBe(planned[1].key);
  });

  it('coachTaskReminderKey: null без времени, с битым временем или датой', () => {
    expect(coachTaskReminderKey(task({ title: 'Без времени', date: TODAY }))).toBeNull();
    expect(coachTaskReminderKey(task({ title: 'Битое время', date: TODAY, time: '25:99' }))).toBeNull();
    expect(coachTaskReminderKey(task({ title: 'Битый reminder', date: TODAY, reminder: '9:05' }))).toBeNull();
    expect(coachTaskReminderKey(task({ title: 'Битая дата', date: 'не-дата', time: '10:00' }))).toBeNull();
  });

  it('planCoachRemindersInfo: total до среза, truncated и max; массив совпадает с planCoachReminders', () => {
    const tasks = Array.from({ length: 5 }, (_, i) =>
      task({ title: `Задача ${i}`, date: TODAY, time: `${String(8 + i).padStart(2, '0')}:00` }),
    );
    const capped = planCoachRemindersInfo(tasks, { today: TODAY, max: 2 });
    expect(capped.total).toBe(5);
    expect(capped.items).toHaveLength(2);
    expect(capped.truncated).toBe(3);
    expect(capped.items).toEqual(planCoachReminders(tasks, { today: TODAY, max: 2 }));

    const all = planCoachRemindersInfo(tasks, { today: TODAY, max: 10 });
    expect(all.total).toBe(5);
    expect(all.items).toHaveLength(5);
    expect(all.truncated).toBe(0);
    expect(all.items).toEqual(planCoachReminders(tasks, { today: TODAY, max: 10 }));
  });

  it('planCoachRemindersInfo: total считает только валидные уникальные кандидаты', () => {
    const info = planCoachRemindersInfo(
      [
        task({ title: 'A', date: TODAY, time: '18:00' }),
        task({ title: 'Присед', date: TODAY, time: '09:00' }),
        task({ title: '  присед ', date: TODAY, time: '09:00' }), // дубль по ключу
        task({ title: 'Без времени', date: TODAY }),
        task({ title: 'Закрыта', date: TODAY, time: '10:00', done: true }),
        task({ title: 'Вчера', date: '2026-11-03', time: '10:00' }),
        task({ title: 'Завтра', date: '2026-11-05', time: '07:00' }),
      ],
      { today: TODAY, max: 2 },
    );
    expect(info.items.map((i) => i.body)).toEqual(['Присед', 'A']);
    expect(info.total).toBe(3);
    expect(info.truncated).toBe(1);
  });

  it('planCoachRemindersInfo: по умолчанию max=20, потолок 40', () => {
    const tasks = Array.from({ length: 45 }, (_, i) =>
      task({ title: `Задача ${i}`, date: TODAY, time: `${String(8 + (i % 10)).padStart(2, '0')}:00` }),
    );
    const def = planCoachRemindersInfo(tasks, { today: TODAY });
    expect(def.items).toHaveLength(20);
    expect(def.total).toBe(45);
    expect(def.truncated).toBe(25);

    const capped = planCoachRemindersInfo(tasks, { today: TODAY, max: 100 });
    expect(capped.items).toHaveLength(40);
    expect(capped.total).toBe(45);
    expect(capped.truncated).toBe(5);
  });

  it('planCoachRemindersInfo: now отсекает прошедшее до подсчёта total', () => {
    const now = new Date(2026, 10, 4, 18, 0, 0, 0).getTime();
    const info = planCoachRemindersInfo(
      [
        task({ title: 'Прошло', date: TODAY, time: '17:59' }),
        task({ title: 'Ровно сейчас', date: TODAY, time: '18:00' }),
        task({ title: 'Позже', date: TODAY, time: '18:01' }),
        task({ title: 'Завтра', date: '2026-11-05', time: '07:00' }),
      ],
      { today: TODAY, now, max: 1 },
    );
    expect(info.total).toBe(2);
    expect(info.items.map((i) => i.body)).toEqual(['Позже']);
    expect(info.truncated).toBe(1);
  });

  it('planCoachRemindersInfo: дробный/NaN/∞ max нормализуются', () => {
    const tasks = Array.from({ length: 5 }, (_, i) =>
      task({ title: `Задача ${i}`, date: TODAY, time: `${String(8 + i).padStart(2, '0')}:00` }),
    );
    const frac = planCoachRemindersInfo(tasks, { today: TODAY, max: 2.9 });
    expect(frac.items).toHaveLength(2);
    expect(frac.truncated).toBe(3);
    expect(planCoachRemindersInfo(tasks, { today: TODAY, max: Number.NaN }).items).toHaveLength(5);
    expect(planCoachRemindersInfo(tasks, { today: TODAY, max: Number.POSITIVE_INFINITY }).items).toHaveLength(5);
    expect(planCoachRemindersInfo(tasks, { today: TODAY, max: 0 }).items).toHaveLength(1);
  });

  it('collectCoachReminderCandidates: отдаёт всех валидных уникальных кандидатов без среза по max', () => {
    const tasks = Array.from({ length: 45 }, (_, i) =>
      task({ title: `Задача ${i}`, date: TODAY, time: `${String(8 + (i % 10)).padStart(2, '0')}:00` }),
    );
    const all = collectCoachReminderCandidates(tasks, { today: TODAY });
    expect(all).toHaveLength(45);
    expect(all.slice(0, 20)).toEqual(planCoachReminders(tasks, { today: TODAY }));
    expect(all.map((i) => i.body)).toContain('Задача 44');
    expect(all.every((i) => i.title === 'Тренер: задача')).toBe(true);
  });
});
