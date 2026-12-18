/**
 * widget-sync-tasks.test.ts — задачи из очереди виджета:
 *  • toggle идёт через `completeCoachTask` (серия/повтор как в UI), но только
 *    когда целевое состояние отличается от текущего (payload — не toggle);
 *  • закрытие снимает устаревшие snooze-ключи (task + coach) и просит пересобрать
 *    напоминания (`queueDueNotificationSync`);
 *  • `task_add` сохраняет id/дату/время/приоритет, не плодит дубли при повторе
 *    или коллизии id и тоже запускает синк уведомлений.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyWidgetQueue } from '../../ui/native/widget-sync';
import {
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  parseCoachPlanner,
  readCoachPlanner,
  serializeCoachPlanner,
  writeCoachPlanner,
} from '../../engines/coach/coach-planner.engine';
import { coachTaskReminderKey } from '../../engines/coach/coach-week.engine';
import { NOTIFY_SNOOZE_KEY, coachSnoozeKey, readNotifySnooze, setNotifySnooze, taskSnoozeKey } from '../notifications';

const notifyMocks = vi.hoisted(() => ({
  queueDueNotificationSync: vi.fn(),
  clearNotifySnooze: vi.fn(),
}));

vi.mock('../notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notifications')>();
  notifyMocks.clearNotifySnooze.mockImplementation((key: string, storage?: Storage | null, nowMs?: number) =>
    actual.clearNotifySnooze(key, storage, nowMs),
  );
  notifyMocks.queueDueNotificationSync.mockImplementation(() => Promise.resolve(null));
  return {
    ...actual,
    queueDueNotificationSync: notifyMocks.queueDueNotificationSync,
    clearNotifySnooze: notifyMocks.clearNotifySnooze,
  };
});

const NOW_ISO = '2026-12-19T10:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

beforeEach(() => {
  localStorage.clear();
  notifyMocks.queueDueNotificationSync.mockClear();
  notifyMocks.clearNotifySnooze.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW_MS));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('task toggle из виджета — серия как в UI', () => {
  it('закрытие ежедневной задачи создаёт следующее вхождение — как completeCoachTask', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Витамин D', date: '2026-12-19', time: '09:00', repeat: 'daily' },
      { id: 'rec1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);
    // UI пишет стор и читает его через parseCoachPlanner (пустые tags отбрасываются).
    const uiExpected = parseCoachPlanner(serializeCoachPlanner(completeCoachTask(base, 'rec1', { now: NOW_ISO })));

    const res = applyWidgetQueue([{ type: 'task', id: 'rec1', done: true, ts: NOW_MS }]);

    expect(res.tasks).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored).toEqual(uiExpected);
    expect(stored.items).toHaveLength(2);
    const done = stored.items.find((t) => t.id === 'rec1')!;
    expect(done.done).toBe(true);
    expect(done.completedAt).toBeTruthy();
    const spawned = stored.items.find((t) => t.id !== 'rec1')!;
    expect(spawned).toMatchObject({
      title: 'Витамин D',
      date: '2026-12-20',
      time: '09:00',
      done: false,
      repeat: 'daily',
      spawnedFrom: 'rec1',
    });
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
    // Snooze-ключей у задачи не было — clear не дёргается зря.
    expect(notifyMocks.clearNotifySnooze).not.toHaveBeenCalled();
  });

  it('снятие галочки снимает нетронутое следующее вхождение — как в UI', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Витамин D', date: '2026-12-19', time: '09:00', repeat: 'daily' },
      { id: 'rec1', now: NOW_ISO },
    ).store;
    const closed = completeCoachTask(base, 'rec1', { now: NOW_ISO });
    expect(closed.items).toHaveLength(2);
    writeCoachPlanner(localStorage, closed);
    const uiExpected = completeCoachTask(closed, 'rec1', { now: NOW_ISO });

    const res = applyWidgetQueue([{ type: 'task', id: 'rec1', done: false, ts: NOW_MS }]);

    expect(res.tasks).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored).toEqual(uiExpected);
    expect(stored.items.map((t) => t.id)).toEqual(['rec1']);
    expect(stored.items[0].done).toBe(false);
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('повторный task с тем же done — no-op (не toggle): без сирот и без синка', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Разово', date: '2026-12-19' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);

    const res = applyWidgetQueue([{ type: 'task', id: 't1', done: false, ts: NOW_MS }]);
    expect(res.tasks).toBe(0);
    expect(readCoachPlanner(localStorage)).toEqual(base);
    expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();

    const closed = completeCoachTask(base, 't1', { now: NOW_ISO });
    writeCoachPlanner(localStorage, closed);
    const res2 = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);
    expect(res2.tasks).toBe(0);
    expect(readCoachPlanner(localStorage)).toEqual(closed);
    expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
  });

  it('закрытие с виджета снимает task/coach snooze-ключи задачи, чужие не трогает', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: '2026-12-19', reminder: '18:30' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);
    const taskKey = taskSnoozeKey('t1', '2026-12-19', '18:30');
    const coachKey = coachSnoozeKey(coachTaskReminderKey(base.items[0])!);
    const keepKey = taskSnoozeKey('other', '2026-12-19', '10:00');
    const until = NOW_MS + 3_600_000;
    expect(setNotifySnooze(taskKey, until, localStorage, NOW_MS)).toBe(true);
    expect(setNotifySnooze(coachKey, until, localStorage, NOW_MS)).toBe(true);
    expect(setNotifySnooze(keepKey, until, localStorage, NOW_MS)).toBe(true);

    const res = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);

    expect(res.tasks).toBe(1);
    expect(notifyMocks.clearNotifySnooze).toHaveBeenCalledWith(taskKey, localStorage);
    expect(notifyMocks.clearNotifySnooze).toHaveBeenCalledWith(coachKey, localStorage);
    expect(readNotifySnooze(localStorage, NOW_MS)).toEqual({ [keepKey]: until });
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [keepKey]: until });
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('квота при записи планера: toggle не засчитан, snooze цел, синк не зовётся, повтор применяет', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: '2026-12-19', reminder: '18:30' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);
    const taskKey = taskSnoozeKey('t1', '2026-12-19', '18:30');
    const coachKey = coachSnoozeKey(coachTaskReminderKey(base.items[0])!);
    const until = NOW_MS + 3_600_000;
    expect(setNotifySnooze(taskKey, until, localStorage, NOW_MS)).toBe(true);
    expect(setNotifySnooze(coachKey, until, localStorage, NOW_MS)).toBe(true);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_coach_planner') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      const failed = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);

      expect(failed.tasks).toBe(0);
      expect(failed.tasksPending).toBe(1);
      expect(failed.setsPending).toBe(0);
      expect(readCoachPlanner(localStorage)).toEqual(base);
      expect(notifyMocks.clearNotifySnooze).not.toHaveBeenCalled();
      expect(readNotifySnooze(localStorage, NOW_MS)).toEqual({ [taskKey]: until, [coachKey]: until });
      expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toEqual([
        { type: 'task', id: 't1', done: true, ts: NOW_MS },
      ]);
    } finally {
      quota.mockRestore();
    }

    // Следующий синк с пустой нативной очередью повторяет сохранённый элемент.
    const retried = applyWidgetQueue([]);
    expect(retried.tasks).toBe(1);
    expect(retried.tasksPending ?? 0).toBe(0);
    expect(readCoachPlanner(localStorage).items[0].done).toBe(true);
    expect(readNotifySnooze(localStorage, NOW_MS)).toEqual({});
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('квота + противоречивые toggle: последний no-op перекрывает устаревший retry и не откатывает задачу', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Тумблер', date: '2026-12-19' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_coach_planner') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      const first = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);
      expect(first.tasks).toBe(0);
      expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toEqual([
        { type: 'task', id: 't1', done: true, ts: NOW_MS },
      ]);
    } finally {
      quota.mockRestore();
    }

    // Пользователь тапнул обратно: свежий no-op (stored done=false) снимает старый retry.
    const second = applyWidgetQueue([{ type: 'task', id: 't1', done: false, ts: NOW_MS + 1 }]);
    expect(second.tasks).toBe(0);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(readCoachPlanner(localStorage).items[0].done).toBe(false);
    expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();

    // Свободная квота и пустой дрен: старого retry нет — состояние не откатывается.
    const third = applyWidgetQueue([]);
    expect(third.tasks).toBe(0);
    expect(readCoachPlanner(localStorage).items[0].done).toBe(false);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
  });

  it('устаревший retry после уже успешной записи не откатывает состояние и снимается', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Уже закрыта', date: '2026-12-19' },
      { id: 't1', now: NOW_ISO },
    ).store;
    const closed = completeCoachTask(base, 't1', { now: NOW_ISO });
    writeCoachPlanner(localStorage, closed);
    localStorage.setItem(
      'he_widget_set_retry_v1',
      JSON.stringify([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]),
    );

    const res = applyWidgetQueue([]);

    expect(res.tasks).toBe(0);
    expect(readCoachPlanner(localStorage).items[0].done).toBe(true);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
  });

  it('квота блокирует и планер, и буфер повтора: retryWriteFailed виден, pending не врёт', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Задача', date: '2026-12-19' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_coach_planner' || key === 'he_widget_set_retry_v1') {
        throw new DOMException('quota', 'QuotaExceededError');
      }
      realSetItem(key, value);
    });
    try {
      const failed = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);

      expect(failed.tasks).toBe(0);
      expect(failed.tasksPending ?? 0).toBe(0);
      expect(failed.retryWriteFailed).toBe(true);
      expect(failed.setsPending).toBe(0);
      expect(readCoachPlanner(localStorage).items[0].done).toBe(false);
      expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
      expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
    } finally {
      quota.mockRestore();
    }
  });

  it('сбой очистки snooze закрытой задачи виден как snoozeClearFailed, задача применена', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: '2026-12-19', reminder: '18:30' },
      { id: 't1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);
    const key = taskSnoozeKey('t1', '2026-12-19', '18:30');
    const until = NOW_MS + 3_600_000;
    expect(setNotifySnooze(key, until, localStorage, NOW_MS)).toBe(true);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === NOTIFY_SNOOZE_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(k, v);
    });
    try {
      const res = applyWidgetQueue([{ type: 'task', id: 't1', done: true, ts: NOW_MS }]);

      expect(res.tasks).toBe(1);
      expect(res.snoozeClearFailed).toBe(true);
      expect(readCoachPlanner(localStorage).items[0].done).toBe(true);
      expect(readNotifySnooze(localStorage, NOW_MS)).toEqual({ [key]: until });
      expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
    } finally {
      quota.mockRestore();
    }
  });
});

describe('task_add из виджета', () => {
  it('создаёт задачу с id/датой/временем/приоритетом и зовёт синк уведомлений', () => {
    const res = applyWidgetQueue([
      {
        type: 'task_add',
        id: 'w_t_1',
        title: 'Позвонить тренеру',
        date: '2026-12-19',
        time: '18:00',
        priority: 'high',
        ts: NOW_MS,
      },
    ]);

    expect(res.tasksAdded).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({
      id: 'w_t_1',
      title: 'Позвонить тренеру',
      date: '2026-12-19',
      time: '18:00',
      priority: 'high',
      done: false,
      list: 'inbox',
    });
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('повторная доставка/коллизия id не плодит дубль и не перезаписывает существующую задачу', () => {
    const base = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Старая', date: '2026-12-19', time: '09:00', priority: 'low' },
      { id: 'w_t_1', now: NOW_ISO },
    ).store;
    writeCoachPlanner(localStorage, base);

    const res = applyWidgetQueue([
      {
        type: 'task_add',
        id: 'w_t_1',
        title: 'Дубль',
        date: '2026-12-20',
        time: '10:00',
        priority: 'high',
        ts: NOW_MS,
      },
      { type: 'task_add', id: 'w_t_2', title: 'Новая', date: '2026-12-20', ts: NOW_MS },
    ]);

    expect(res.tasksAdded).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items).toHaveLength(2);
    expect(stored.items.find((t) => t.id === 'w_t_1')).toMatchObject({
      title: 'Старая',
      date: '2026-12-19',
      time: '09:00',
      priority: 'low',
    });
    expect(stored.items.find((t) => t.id === 'w_t_2')).toMatchObject({
      title: 'Новая',
      date: '2026-12-20',
      time: null,
      done: false,
    });
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);

    // Повторный drain того же task_add — no-op, без лишнего синка.
    const again = applyWidgetQueue([{ type: 'task_add', id: 'w_t_2', title: 'Новая', date: '2026-12-20', ts: NOW_MS }]);
    expect(again.tasksAdded).toBe(0);
    expect(readCoachPlanner(localStorage)).toEqual(stored);
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('task_add без id получает сгенерированный непустой id (прежнее поведение)', () => {
    const res = applyWidgetQueue([{ type: 'task_add', title: 'Без id', date: '2026-12-19', ts: NOW_MS }]);

    expect(res.tasksAdded).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0].id).toBeTruthy();
    expect(stored.items[0].title).toBe('Без id');
  });

  it('квота при task_add: не засчитан, задача не создана, синк не зовётся, повтор создаёт', () => {
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_coach_planner') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      const failed = applyWidgetQueue([
        {
          type: 'task_add',
          id: 'w_q1',
          title: 'Квота',
          date: '2026-12-19',
          time: '10:00',
          priority: 'high',
          ts: NOW_MS,
        },
      ]);

      expect(failed.tasksAdded).toBe(0);
      expect(failed.tasksPending).toBe(1);
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
      expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toEqual([
        {
          type: 'task_add',
          id: 'w_q1',
          title: 'Квота',
          date: '2026-12-19',
          time: '10:00',
          priority: 'high',
          ts: NOW_MS,
        },
      ]);
    } finally {
      quota.mockRestore();
    }

    const retried = applyWidgetQueue([]);
    expect(retried.tasksAdded).toBe(1);
    expect(retried.tasksPending ?? 0).toBe(0);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({
      id: 'w_q1',
      title: 'Квота',
      date: '2026-12-19',
      time: '10:00',
      priority: 'high',
    });
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('task_add упал по квоте, затем toggle той же новой задачи: отметка не теряется и применяется после создания', () => {
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_coach_planner') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      const first = applyWidgetQueue([
        { type: 'task_add', id: 'w_new', title: 'Новая задача', date: '2026-12-19', ts: NOW_MS },
        { type: 'task', id: 'w_new', done: true, ts: NOW_MS + 1 },
      ]);

      expect(first.tasksAdded).toBe(0);
      expect(first.tasks).toBe(0);
      expect(first.tasksPending).toBe(2);
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
      expect(notifyMocks.queueDueNotificationSync).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toEqual([
        { type: 'task_add', id: 'w_new', title: 'Новая задача', date: '2026-12-19', ts: NOW_MS },
        { type: 'task', id: 'w_new', done: true, ts: NOW_MS + 1 },
      ]);
    } finally {
      quota.mockRestore();
    }

    const retried = applyWidgetQueue([]);
    expect(retried.tasksAdded).toBe(1);
    expect(retried.tasks).toBe(1);
    expect(retried.tasksPending ?? 0).toBe(0);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({ id: 'w_new', title: 'Новая задача', done: true });
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);
  });

  it('task_add с нечисловым/вне диапазона ts не бросает и не уходит в бесконечный retry', () => {
    const res = applyWidgetQueue([
      { type: 'task_add', id: 'bad_inf', title: 'Infinity', date: '2026-12-19', ts: Number.POSITIVE_INFINITY },
      {
        type: 'task_add',
        id: 'bad_range',
        title: 'Out of range',
        date: '2026-12-19',
        ts: 8_640_000_000_000_001,
      },
    ]);

    expect(res.tasksAdded).toBe(2);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    const stored = readCoachPlanner(localStorage);
    expect(stored.items.map((t) => t.id)).toEqual(['bad_inf', 'bad_range']);
    expect(stored.items.every((t) => Number.isFinite(Date.parse(t.createdAt)))).toBe(true);
    expect(notifyMocks.queueDueNotificationSync).toHaveBeenCalledTimes(1);

    const again = applyWidgetQueue([]);
    expect(again.tasksAdded).toBe(0);
    expect(again.tasksPending ?? 0).toBe(0);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
  });
});
