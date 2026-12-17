/**
 * profile-planner-snooze.test.tsx — «Отложить напоминание» (snooze) у задач планёра.
 *
 * Обещания:
 *  • кнопка `data-planner="snooze"` (44px, aria-label «Отложить напоминание») только
 *    у активных незакрытых задач со сроком сегодня или раньше и временем (`reminder`/`time`);
 *    нет у будущих, без времени и выполненных;
 *  • меню `data-planner="snooze-menu"` (role=menu): «+1 час», «+3 часа», «До утра (09:00)»
 *    и «Сбросить отложенное» только при активной записи snooze;
 *  • выбор пишет карту `he_notify_snooze_v1` через `taskSnoozeKey` (`task:<id>:<date>:HH:MM`),
 *    НЕ меняет дату/время задачи, зовёт queueDueNotificationSync и показывает время в notice;
 *  • тихие часы: отложенное время показывается как реальное (08:00, а не 00:30);
 *  • мастер/напоминания задач выключены и режим тренера на native — честный notice без записи;
 *  • квота — честная ошибка в notice, без синка и без изменения карты;
 *  • стрелки/Home/End/Enter, Escape, клик снаружи и аппаратная «назад» закрывают меню
 *    с возвратом фокуса; смена фильтров закрывает меню; нативных контролов нет.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

const notify = vi.hoisted(() => ({
  queue: vi.fn(),
  sync: vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'unsupported' as const })),
}));
vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notify.queue,
    syncDueNotifications: notify.sync,
  };
});

import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  NOTIFY_SNOOZE_KEY,
  readNotifySnooze,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
  taskSnoozeKey,
} from '../../../../core/notifications';
import { getDefaultSettings } from '../../../../core/types';
import {
  emptyCoachReminderSettings,
  setCoachRemindersEnabled,
  writeCoachReminderSettings,
} from '../../../../engines/coach/coach-reminders.engine';
import {
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';

function setMasterNotifications(on: boolean): void {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = on;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
}

/** Snooze пишется только при включённом мастере и включённых напоминаниях задач. */
function enableTaskNotifications(
  extra: Partial<{ quietEnabled: boolean; quietStart: string; quietEnd: string }> = {},
): void {
  setMasterNotifications(true);
  saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true, ...extra });
}

/** Сегодня/просрочка/будущее/без времени/сделанная — по одной задаче каждого вида. */
let seededToday = '';
const seed = (): void => {
  enableTaskNotifications();
  seededToday = localIsoDate();
  let s = emptyCoachPlanner();
  s = addCoachTask(s, { title: 'Сегодня со временем', date: seededToday, time: '18:30' }, { id: 't1' }).store;
  s = addCoachTask(s, { title: 'Сегодня с reminder', date: seededToday, reminder: '09:00' }, { id: 't2' }).store;
  s = addCoachTask(s, { title: 'Сегодня без времени', date: seededToday }, { id: 't3' }).store;
  s = addCoachTask(
    s,
    { title: 'Завтра со временем', date: shiftIsoDate(seededToday, 1), time: '10:00' },
    { id: 't4' },
  ).store;
  s = addCoachTask(s, { title: 'Сделана', date: seededToday, time: '12:00' }, { id: 't5' }).store;
  s = completeCoachTask(s, 't5');
  s = addCoachTask(s, { title: 'Просрочена', date: shiftIsoDate(seededToday, -1), time: '08:00' }, { id: 't6' }).store;
  writeCoachPlanner(localStorage, s);
};

const taskOf = (id: string) => readCoachPlanner(localStorage).items.find((t) => t.id === id);

const triggerOf = (container: HTMLElement, id = 't1'): HTMLButtonElement =>
  container.querySelector(`[data-task-id="${id}"] [data-planner="snooze"]`) as HTMLButtonElement;

const openSnooze = (container: HTMLElement, id = 't1'): HTMLButtonElement => {
  const trigger = triggerOf(container, id);
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
};

const menuItems = (container: HTMLElement): HTMLButtonElement[] =>
  Array.from(container.querySelectorAll('[data-planner="snooze-menu"] [role="menuitem"]')) as HTMLButtonElement[];

const noticeText = (container: HTMLElement): string =>
  container.querySelector('[data-planner="notice"]')?.textContent ?? '';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  notify.queue.mockClear();
  notify.sync.mockClear();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('кнопка и меню snooze', () => {
  it('кнопка только у активных сегодняшних/просроченных задач со временем: 44px, aria-label', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const today = seededToday;
    const tomorrow = shiftIsoDate(today, 1);
    const { container } = render(<ProfilePlannerTab />);

    for (const id of ['t1', 't2']) {
      const btn = triggerOf(container, id);
      expect(btn, id).not.toBeNull();
      expect(btn.getAttribute('aria-label')).toBe('Отложить напоминание');
      expect(btn.getAttribute('aria-haspopup')).toBe('menu');
      expect(btn.getAttribute('aria-expanded')).toBe('false');
      expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    }
    // Без времени и выполненная — без snooze.
    expect(triggerOf(container, 't3')).toBeNull();
    expect(triggerOf(container, 't5')).toBeNull();

    // Будущая задача со временем — без snooze.
    fireEvent.click(container.querySelector(`[data-planner="cell"][data-date="${tomorrow}"]`) as HTMLElement);
    expect(container.querySelector('[data-task-id="t4"]')).not.toBeNull();
    expect(triggerOf(container, 't4')).toBeNull();

    // Просроченная задача со временем (её день открывается из блока «Просрочено») — snooze есть.
    fireEvent.click(container.querySelector('[data-planner="overdue-item"]') as HTMLElement);
    expect(container.querySelector('[data-task-id="t6"]')).not.toBeNull();
    expect(triggerOf(container, 't6')).not.toBeNull();
  });

  it('меню: role=menu, три опции 44px, без нативных контролов; «Сбросить» только при активном snooze', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');

    const menu = container.querySelector('[data-planner="snooze-menu"]') as HTMLElement;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
    const items = menuItems(container);
    expect(items.map((el) => el.textContent)).toEqual(['+1 час', '+3 часа', 'До утра (09:00)']);
    for (const el of items) {
      expect(el.getAttribute('role')).toBe('menuitem');
      expect(parseInt(el.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(el.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    }
    expect(menu.querySelector('[data-planner="snooze-clear"]')).toBeNull();
  });

  it('с активной записью snooze в меню появляется «Сбросить отложенное»', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    setNotifySnooze(
      taskSnoozeKey('t1', seededToday, '18:30'),
      new Date(2026, 11, 15, 19, 30, 0, 0).getTime(),
      localStorage,
    );
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    expect(menuItems(container).map((el) => el.textContent)).toContain('Сбросить отложенное');
  });
});

describe('выбор snooze', () => {
  it('«+1 час» пишет task:<id>:<date>:HH:MM, не меняет дату/время, зовёт синк и сообщает время', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const before = taskOf('t1');
    const { container } = render(<ProfilePlannerTab />);
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '18:30');
    expect(key).toBe(`task:t1:${seededToday}:18:30`);
    const expectedUntil = new Date(2026, 11, 15, 19, 30, 0, 0).getTime();
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: expectedUntil });
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({ [key]: expectedUntil });
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Напоминание отложено до 19:30');
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    // Дата и время самой задачи не сдвинуты — откладывается только напоминание.
    const after = taskOf('t1');
    expect(after?.date).toBe(before?.date);
    expect(after?.time).toBe('18:30');
  });

  it('ключ строится по reminder (09:00), даже если у задачи есть time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't2');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    const key = taskSnoozeKey('t2', seededToday, '09:00');
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 15, 11, 0, 0, 0).getTime(),
    });
  });

  it('«Сбросить отложенное» убирает запись, сообщает и зовёт синк', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    setNotifySnooze(
      taskSnoozeKey('t1', seededToday, '18:30'),
      new Date(2026, 11, 15, 19, 30, 0, 0).getTime(),
      localStorage,
    );
    const { container } = render(<ProfilePlannerTab />);
    const trigger = openSnooze(container, 't1');
    const reset = container.querySelector('[data-planner="snooze-clear"]') as HTMLElement;
    expect(reset).not.toBeNull();
    fireEvent.click(reset);

    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Отложенное напоминание снято');
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(taskOf('t1')?.date).toBe(seededToday);
    expect(taskOf('t1')?.time).toBe('18:30');
  });

  it('«До утра (09:00)» — ближайшее локальное 09:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-morning"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '18:30');
    // Время задачи сегодня 18:30 ещё впереди → «До утра» после него = завтра 09:00.
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('до 09:00');
    expect(noticeText(container)).toContain('16.12');
  });

  it('тихие часы 22:00–08:00: в 23:30 «+1 час» показывает 08:00 следующего дня, а не 00:30', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 23, 30, 0));
    seed();
    saveFeatureNotifyPrefs({
      version: 1,
      notes: false,
      tasks: true,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '18:30');
    // Прошедшее сегодня 18:30 считается от «сейчас» 23:30 → until 00:30, ядро покажет 08:00.
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 16, 0, 30, 0, 0).getTime(),
    });
    const notice = noticeText(container);
    expect(notice).toContain('08:00');
    expect(notice).toContain('16.12');
    expect(notice).not.toContain('00:30');
    expect(notify.queue).toHaveBeenCalledTimes(1);
  });

  it('сырое время в будущем внутри тихих часов (07:00) считается от 08:00: «+1 час» → 09:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 6, 0, 0));
    let s = emptyCoachPlanner();
    enableTaskNotifications({ quietEnabled: true, quietStart: '22:00', quietEnd: '08:00' });
    seededToday = localIsoDate();
    s = addCoachTask(s, { title: 'Рано утром', date: seededToday, time: '07:00' }, { id: 't1' }).store;
    writeCoachPlanner(localStorage, s);

    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '07:00');
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 15, 9, 0, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('до 09:00');
  });

  it('мастер уведомлений выключен: snooze не пишет карту, честный notice, без синка', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    setMasterNotifications(false);
    saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
    const { container } = render(<ProfilePlannerTab />);
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(noticeText(container)).toContain('Напоминания задач выключены — отложить нельзя');
    expect(notify.queue).not.toHaveBeenCalled();
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('напоминания задач выключены (tasks=false): snooze не пишет карту и честно сообщает', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    const { container } = render(<ProfilePlannerTab />);
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(noticeText(container)).toContain('Напоминания задач выключены — отложить нельзя');
    expect(notify.queue).not.toHaveBeenCalled();
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('native + напоминания тренера включены: snooze не пишет, честный notice про режим тренера', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    resetAppPlatformCache();
    writeCoachReminderSettings(localStorage, setCoachRemindersEnabled(emptyCoachReminderSettings(), true));
    const { container } = render(<ProfilePlannerTab />);
    const trigger = openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(noticeText(container)).toContain('Напоминания задач управляются в режиме тренера');
    expect(notify.queue).not.toHaveBeenCalled();
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('web с включёнными напоминаниями тренера — ограничение только для native, snooze пишется', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    writeCoachReminderSettings(localStorage, setCoachRemindersEnabled(emptyCoachReminderSettings(), true));
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    expect(readNotifySnooze(localStorage)).toEqual({
      [taskSnoozeKey('t1', seededToday, '18:30')]: new Date(2026, 11, 15, 19, 30, 0, 0).getTime(),
    });
    expect(notify.queue).toHaveBeenCalledTimes(1);
  });

  it('квота: честная ошибка в notice, без синка и без изменения карты', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === NOTIFY_SNOOZE_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      const { container } = render(<ProfilePlannerTab />);
      const trigger = openSnooze(container, 't1');
      fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

      expect(noticeText(container)).toContain('Не хватило места');
      expect(readNotifySnooze(localStorage)).toEqual({});
      expect(notify.queue).not.toHaveBeenCalled();
      expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('клавиатура и закрытие меню snooze', () => {
  it('стрелки/Home/End двигают фокус, Enter выбирает; Escape и клик снаружи закрывают', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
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

    // Enter на втором пункте («+3 часа») выбирает его: 18:30 + 3ч = 21:30.
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({
      [taskSnoozeKey('t1', seededToday, '18:30')]: new Date(2026, 11, 15, 21, 30, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('21:30');
    expect(document.activeElement).toBe(trigger);

    // Escape закрывает и возвращает фокус на триггер.
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Клик снаружи закрывает меню.
    fireEvent.click(trigger);
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
  });

  it('смена фильтра/поиска закрывает меню snooze', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Сегодня' },
    });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
  });

  it('системная «назад» закрывает сначала меню snooze, затем карточку; фокус возвращается', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();

    const trigger = openSnooze(container, 't1');
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();
    expect(document.activeElement).toBe(trigger);

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="detail"]')).toBeNull();

    // Без карточки «назад» при открытом меню тоже закрывает только меню.
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(container.querySelectorAll('[data-planner="item"]').length).toBeGreaterThan(0);
  });
});
