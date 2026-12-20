/**
 * profile-planner-reminders-w25.test.tsx — несколько напоминаний у задачи (п.12):
 * движок (normalize/add/update/parse/серия), недельный план напоминаний,
 * planDueNotifications и UI карточки (добавить/убрать время, чип со списком).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import {
  COACH_TASK_REMINDERS_MAX,
  addCoachTask,
  coachTaskReminders,
  completeCoachTask,
  emptyCoachPlanner,
  normalizeCoachReminders,
  parseCoachPlanner,
  readCoachPlanner,
  serializeCoachPlanner,
  updateCoachTask,
} from '../../../../engines/coach/coach-planner.engine';
import { coachTaskReminderKeys, collectCoachReminderCandidates } from '../../../../engines/coach/coach-week.engine';
import { planDueNotifications } from '../../../../core/notifications';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate } from '../../../../core/local-date';

const today = '2099-01-01';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('напоминания задачи: движок', () => {
  it('normalizeCoachReminders: валидные HH:MM, дубли/мусор отброшены, сортировка, максимум 3', () => {
    expect(normalizeCoachReminders(['14:00', '09:00', '09:00', '25:00', '', 'abc'])).toEqual(['09:00', '14:00']);
    expect(normalizeCoachReminders(['18:00', '07:30', '12:15', '23:59'])).toHaveLength(COACH_TASK_REMINDERS_MAX);
    expect(normalizeCoachReminders('09:00')).toEqual([]);
    expect(normalizeCoachReminders(null)).toEqual([]);
  });

  it('addCoachTask: reminders сортируются, reminder = первое время, parse сохраняет', () => {
    const res = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Два времени', date: today, reminders: ['14:00', '09:240' as string, '09:00'] },
      { id: 't1', now: '2098-12-31T10:00:00.000Z' },
    );
    expect(res.task?.reminder).toBe('09:00');
    expect(res.task?.reminders).toEqual(['09:00', '14:00']);
    expect(coachTaskReminders(res.task!)).toEqual(['09:00', '14:00']);

    const raw = serializeCoachPlanner(res.store);
    const parsed = parseCoachPlanner(raw);
    expect(parsed.items[0].reminder).toBe('09:00');
    expect(parsed.items[0].reminders).toEqual(['09:00', '14:00']);
  });

  it('одно время не создаёт массив reminders (совместимость)', () => {
    const res = addCoachTask(emptyCoachPlanner(), { title: 'Одно', date: today, reminder: '08:15' }, { id: 't1' });
    expect(res.task?.reminder).toBe('08:15');
    expect(res.task?.reminders).toBeUndefined();
    expect(coachTaskReminders(res.task!)).toEqual(['08:15']);
  });

  it('updateCoachTask: полный список reminders перезаписывает; снятие primary оставляет остальные', () => {
    let store = addCoachTask(emptyCoachPlanner(), { title: 'Z', date: today, reminder: '09:00' }, { id: 't1' }).store;
    store = updateCoachTask(store, 't1', { reminders: ['16:00', '10:00'] });
    expect(store.items[0].reminder).toBe('10:00');
    expect(store.items[0].reminders).toEqual(['10:00', '16:00']);

    store = updateCoachTask(store, 't1', { reminders: ['16:00'], reminder: null });
    expect(store.items[0].reminder).toBe('16:00');
    expect(store.items[0].reminders).toBeUndefined();

    store = updateCoachTask(store, 't1', { reminder: null });
    expect(store.items[0].reminder).toBeUndefined();
    expect(store.items[0].reminders).toBeUndefined();
    expect(coachTaskReminders(store.items[0])).toEqual([]);
  });

  it('серия: новое вхождение повторяющейся задачи копирует все напоминания', () => {
    const seed = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Серия', date: today, repeat: 'daily', reminders: ['09:00', '14:00'] },
      { id: 't1', now: '2098-12-31T10:00:00.000Z' },
    ).store;
    const done = completeCoachTask(seed, 't1', { now: '2099-01-01T10:00:00.000Z', today });
    const spawned = done.items.find((t) => t.spawnedFrom === 't1');
    expect(spawned?.reminders).toEqual(['09:00', '14:00']);
    expect(spawned?.reminder).toBe('09:00');
  });
});

describe('напоминания задачи: планирование', () => {
  it('coach-week: оба времени дают отдельные кандидаты и ключи', () => {
    const task = addCoachTask(
      emptyCoachPlanner(),
      { title: 'План', date: today, reminders: ['09:00', '14:00'] },
      { id: 't1' },
    ).task!;
    expect(coachTaskReminderKeys(task)).toEqual([`${today}:09:00:план`, `${today}:14:00:план`]);
    const items = collectCoachReminderCandidates([task], { today, now: 0 });
    expect(items.map((i) => i.key)).toEqual([`${today}:09:00:план`, `${today}:14:00:план`]);
    expect(items.map((i) => `${i.hour}:${i.minute}`)).toEqual(['9:0', '14:0']);
  });

  it('coach-week: кандидаты нескольких задач отсортированы по времени, а не по первому времени задачи', () => {
    const a = addCoachTask(
      emptyCoachPlanner(),
      { title: 'A', date: today, reminders: ['09:00', '23:00'] },
      { id: 'a' },
    ).task!;
    const b = addCoachTask(emptyCoachPlanner(), { title: 'B', date: today, reminder: '10:00' }, { id: 'b' }).task!;
    const items = collectCoachReminderCandidates([a, b], { today, now: 0 });
    expect(items.map((i) => `${i.hour}:${String(i.minute).padStart(2, '0')}`)).toEqual(['9:00', '10:00', '23:00']);
    expect(items.map((i) => i.title)).toEqual(['Тренер: задача', 'Тренер: задача', 'Тренер: задача']);
  });

  it('planDueNotifications: времена, слившиеся после тихих часов, дают одно уведомление', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const items = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: true,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
      tasks: [{ id: 't1', title: 'Утро', date: '2099-01-01', reminders: ['07:00', '07:30'] }],
    });
    expect(items.filter((n) => n.source === 'task')).toHaveLength(1);
  });

  it('planDueNotifications: задача с двумя временами — два уведомления; time-фолбэк не дублирует', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const base = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: true,
      tasks: [{ id: 't1', title: 'Два времени', date: '2099-01-01', reminder: '09:00', reminders: ['09:00', '14:00'] }],
    });
    expect(base.filter((n) => n.source === 'task')).toHaveLength(2);

    const withTime = planDueNotifications({
      now,
      notesEnabled: false,
      tasksEnabled: true,
      tasks: [
        { id: 't2', title: 'Только задача', date: '2099-01-01', time: '11:00' },
        { id: 't3', title: 'С явным', date: '2099-01-01', time: '11:00', reminder: '09:00' },
      ],
    });
    expect(withTime.filter((n) => n.source === 'task')).toHaveLength(2);
  });
});

describe('ProfilePlannerTab: UI нескольких напоминаний', () => {
  it('добавление второго времени, сохранение и чип со списком; удаление убирает время', () => {
    const uiToday = localIsoDate();
    const store = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Задача', date: uiToday, time: '10:00', reminder: '09:00' },
      { id: 't1', now: '2026-12-20T10:00:00.000Z' },
    ).store;
    localStorage.setItem('he_coach_planner', serializeCoachPlanner(store));
    const { container } = render(<ProfilePlannerTab />);
    const open = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    expect(open).not.toBeNull();
    fireEvent.click(open);

    const inputs = () => Array.from(container.querySelectorAll<HTMLInputElement>('[data-planner="detail-reminder"]'));
    expect(inputs()).toHaveLength(1);
    const add = container.querySelector('[data-planner="detail-reminder-add"]') as HTMLElement;
    expect(add).not.toBeNull();
    fireEvent.click(add);
    expect(inputs()).toHaveLength(2);
    // Второе время по умолчанию — на час позже (10:00).
    expect(inputs()[1].value).toBe('10:00');
    fireEvent.change(inputs()[1], { target: { value: '14:30' } });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    const saved = readCoachPlanner(localStorage).items.find((t) => t.id === 't1');
    expect(saved?.reminder).toBe('09:00');
    expect(saved?.reminders).toEqual(['09:00', '14:30']);
    const chip = container.querySelector('[data-planner="task-reminder"]') as HTMLElement;
    expect(chip.textContent).toContain('09:00');
    expect(chip.textContent).toContain('14:30');

    // Удаляем первое время — остаётся 14:30 уже как primary.
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="detail-reminder-remove"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    const after = readCoachPlanner(localStorage).items.find((t) => t.id === 't1');
    expect(after?.reminder).toBe('14:30');
    expect(after?.reminders).toBeUndefined();
  });

  it('кнопка добавления скрыта при 3 напоминаниях', () => {
    const uiToday = localIsoDate();
    const store = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Три', date: uiToday, reminders: ['08:00', '12:00', '18:00'] },
      { id: 't1', now: '2026-12-20T10:00:00.000Z' },
    ).store;
    localStorage.setItem('he_coach_planner', serializeCoachPlanner(store));
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    expect(container.querySelectorAll('[data-planner="detail-reminder"]')).toHaveLength(3);
    expect(container.querySelector('[data-planner="detail-reminder-add"]')).toBeNull();
  });
});
