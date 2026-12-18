/**
 * profile-planner-snooze.test.tsx — «Отложить напоминание» (snooze) у задач планёра.
 *
 * Обещания:
 *  • кнопка `data-planner="snooze"` (44px, aria-label «Отложить напоминание») только
 *    у активных незакрытых задач со сроком сегодня или раньше и временем (`reminder`/`time`);
 *    нет у будущих, без времени и выполненных без snooze; у выполненной задачи
 *    с сохранённым snooze — только «Сбросить отложенное»;
 *  • меню `data-planner="snooze-menu"` (role=menu): «+1 час», «+3 часа», «До утра (09:00)»
 *    и «Сбросить отложенное» только при активной записи snooze;
 *  • выбор пишет карту `he_notify_snooze_v1` через `taskSnoozeKey` (`task:<id>:<date>:HH:MM`),
 *    НЕ меняет дату/время задачи, зовёт queueDueNotificationSync и показывает время в notice;
 *  • тихие часы: отложенное время показывается как реальное (08:00, а не 00:30);
 *  • мастер/напоминания задач выключены и режим тренера на native — честный notice без записи
 *    для постановки; снятие «Сбросить отложенное» этими гейтами не блокируется;
 *  • квота — честная ошибка в notice, без синка и без изменения карты;
 *  • Enter/Space на триггере открывают меню с фокусом на первом пункте; стрелки/Home/End/Enter,
 *    Escape, Tab, клик снаружи и аппаратная «назад» закрывают меню с возвратом фокуса;
 *    смена фильтров закрывает меню; нативных контролов нет.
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

import { ProfilePlannerTab, addLocalDaysMs, taskReminderHm } from '../ProfilePlannerTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  NOTIFY_SNOOZE_KEY,
  coachSnoozeKey,
  readNotifySnooze,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
  taskSnoozeKey,
} from '../../../../core/notifications';
import { getDefaultSettings } from '../../../../core/types';
import { toastStore } from '../../../../core/toast';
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
import { coachTaskReminderKey } from '../../../../engines/coach/coach-week.engine';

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

  it('меню: role=menu, пять опций 44px, без нативных контролов; «Сбросить» только при активном snooze', () => {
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
    expect(items.map((el) => el.textContent)).toEqual(['+1 час', '+3 часа', '+1 день', '+3 дня', 'До утра (09:00)']);
    for (const el of items) {
      expect(el.getAttribute('role')).toBe('menuitem');
      expect(parseInt(el.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(el.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    }
    expect(menu.querySelector('[data-planner="snooze-clear"]')).toBeNull();
    // Мышь открывает меню с фокусом на первом пункте — как клавиатура.
    expect(document.activeElement).toBe(items[0]);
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

  it('«+1 день» и «+3 дня» ставят тот же час следующих суток и честно показывают дату', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const key = taskSnoozeKey('t1', seededToday, '18:30');

    openSnooze(container, 't1');
    expect(menuItems(container).map((el) => el.textContent)).toEqual(expect.arrayContaining(['+1 день', '+3 дня']));
    fireEvent.click(container.querySelector('[data-planner="snooze-1d"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 16, 18, 30, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('до 18:30');
    expect(noticeText(container)).toContain('16.12');
    expect(notify.queue).toHaveBeenCalledTimes(1);

    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-3d"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 18, 18, 30, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('до 18:30');
    expect(noticeText(container)).toContain('18.12');
    expect(notify.queue).toHaveBeenCalledTimes(2);
  });

  it('«+1 день» в тихих часах сдвигается на их конец, как и остальные пресеты', () => {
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
    fireEvent.click(container.querySelector('[data-planner="snooze-1d"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '18:30');
    // 23:30 сегодня + сутки = 23:30 завтра (тихие часы) → эффективно 08:00 послезавтра.
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 16, 23, 30, 0, 0).getTime(),
    });
    const notice = noticeText(container);
    expect(notice).toContain('08:00');
    expect(notice).toContain('17.12');
    expect(notice).not.toContain('23:30');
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

describe('снятие отложенного snooze', () => {
  const seedT1Snooze = () => {
    const key = taskSnoozeKey('t1', seededToday, '18:30');
    const until = new Date(2026, 11, 15, 19, 30, 0, 0).getTime();
    setNotifySnooze(key, until, localStorage);
    return { key, until };
  };

  const blockers: Array<[string, () => void]> = [
    [
      'мастер уведомлений выключен',
      () => {
        setMasterNotifications(false);
        saveFeatureNotifyPrefs({ version: 1, notes: false, tasks: true });
      },
    ],
    [
      'напоминания задач выключены (tasks=false)',
      () => {
        saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
      },
    ],
    [
      'native + напоминания тренера включены',
      () => {
        (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
        resetAppPlatformCache();
        writeCoachReminderSettings(localStorage, setCoachRemindersEnabled(emptyCoachReminderSettings(), true));
      },
    ],
  ];

  for (const [label, applyBlocker] of blockers) {
    it(`«Сбросить отложенное» работает, даже если ${label}`, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
      seed();
      seedT1Snooze();
      applyBlocker();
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
    });
  }

  it('квота при снятии: честная ошибка в notice, запись остаётся, без синка', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { key, until } = seedT1Snooze();
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, value: string) => {
      if (k === NOTIFY_SNOOZE_KEY) throw new Error('QuotaExceededError');
      originalSetItem(k, value);
    });
    try {
      const { container } = render(<ProfilePlannerTab />);
      const trigger = openSnooze(container, 't1');
      fireEvent.click(container.querySelector('[data-planner="snooze-clear"]') as HTMLElement);

      expect(noticeText(container)).toContain('Не хватило места');
      expect(readNotifySnooze(localStorage)).toEqual({ [key]: until });
      expect(notify.queue).not.toHaveBeenCalled();
      expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
    }
  });

  it('выполненная задача с отложенным напоминанием: «Снять напоминание» чистит task- и coach-ключи', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const task5 = taskOf('t5')!;
    const key = taskSnoozeKey('t5', seededToday, '12:00');
    const coachKey = coachSnoozeKey(coachTaskReminderKey(task5)!);
    const until = new Date(2026, 11, 15, 12, 30, 0, 0).getTime();
    setNotifySnooze(key, until, localStorage);
    setNotifySnooze(coachKey, until, localStorage);
    const { container } = render(<ProfilePlannerTab />);
    const trigger = triggerOf(container, 't5');
    expect(trigger).not.toBeNull();
    expect(parseInt(trigger.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(trigger.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(trigger);
    const clear = container.querySelector('[data-planner="snooze-clear"]') as HTMLElement;
    expect(menuItems(container).map((el) => el.textContent)).toEqual(['Снять напоминание']);
    expect(clear.getAttribute('aria-label')).toContain('Снять');
    fireEvent.click(clear);

    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({});
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(noticeText(container)).toContain('Отложенное напоминание снято');
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    // Запись снята — кнопка у выполненной задачи исчезает, задача остаётся выполненной.
    expect(triggerOf(container, 't5')).toBeNull();
    expect(taskOf('t5')?.done).toBe(true);
  });
});

describe('локальные сутки snooze', () => {
  it('addLocalDaysMs прибавляет календарные дни, сохраняя локальное HH:MM (DST-safe)', () => {
    const base = new Date(2026, 2, 28, 9, 30, 0, 0);
    expect(addLocalDaysMs(base.getTime(), 1)).toBe(new Date(2026, 2, 29, 9, 30, 0, 0).getTime());
    expect(addLocalDaysMs(base.getTime(), 3)).toBe(new Date(2026, 2, 31, 9, 30, 0, 0).getTime());
    const plus3 = new Date(addLocalDaysMs(base.getTime(), 3));
    expect([plus3.getFullYear(), plus3.getMonth(), plus3.getDate(), plus3.getHours(), plus3.getMinutes()]).toEqual([
      2026, 2, 31, 9, 30,
    ]);
    expect(addLocalDaysMs(Number.NaN, 1)).toBeNaN();
  });
});

describe('время напоминания задачи и «До утра» в тихих часах', () => {
  it('taskReminderHm: валидный reminder с ведущим нулём и без него нормализуется', () => {
    expect(taskReminderHm({ reminder: '9:05', time: '18:30' })).toEqual({ hour: 9, minute: 5, hm: '09:05' });
    expect(taskReminderHm({ reminder: '09:05', time: '18:30' })).toEqual({ hour: 9, minute: 5, hm: '09:05' });
  });

  it('taskReminderHm: битый reminder → fallback на time, ведущий ноль нормализуется', () => {
    expect(taskReminderHm({ reminder: '25:99', time: '7:05' })).toEqual({ hour: 7, minute: 5, hm: '07:05' });
    expect(taskReminderHm({ reminder: 'битое', time: '7:05' })).toEqual({ hour: 7, minute: 5, hm: '07:05' });
    expect(taskReminderHm({ reminder: '9:7', time: '07:05' })).toEqual({ hour: 7, minute: 5, hm: '07:05' });
    expect(taskReminderHm({ reminder: null, time: '7:05' })).toEqual({ hour: 7, minute: 5, hm: '07:05' });
    expect(taskReminderHm({ reminder: '25:99', time: 'битое' })).toBeNull();
    expect(taskReminderHm({ reminder: null, time: null })).toBeNull();
  });

  it('битый reminder в хранилище не мешает snooze: ключ по time с ведущим нулём (07:05)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableTaskNotifications();
    seededToday = localIsoDate();
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Рано утром', date: seededToday, time: '07:05' }, { id: 't7' }).store;
    // Сырой битый reminder (как из старой версии/чужого писателя): движок его
    // отбросит при чтении, а UI обязан взять time.
    const damaged: typeof s = {
      version: 1,
      items: s.items.map((t) => ({ ...t, reminder: '25:99' })),
    };
    writeCoachPlanner(localStorage, damaged);

    const { container } = render(<ProfilePlannerTab />);
    expect(triggerOf(container, 't7')).not.toBeNull();
    openSnooze(container, 't7');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);

    const key = taskSnoozeKey('t7', seededToday, '07:05');
    expect(key).toBe(`task:t7:${seededToday}:07:05`);
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 15, 11, 0, 0, 0).getTime(),
    });
    expect(noticeText(container)).toContain('до 11:00');
  });

  it('тихие часы 08:00–10:00: «До утра» ставит завтра 09:00, notice показывает эффективные 10:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 23, 30, 0));
    enableTaskNotifications({ quietEnabled: true, quietStart: '08:00', quietEnd: '10:00' });
    seededToday = localIsoDate();
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Вечерняя', date: seededToday, time: '18:30' }, { id: 't1' }).store;
    writeCoachPlanner(localStorage, s);

    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-morning"]') as HTMLElement);

    const key = taskSnoozeKey('t1', seededToday, '18:30');
    expect(readNotifySnooze(localStorage)).toEqual({
      [key]: new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    });
    const notice = noticeText(container);
    expect(notice).toContain('до 10:00');
    expect(notice).toContain('16.12');
    expect(notice).not.toContain('09:00');
    expect(notify.queue).toHaveBeenCalledTimes(1);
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
    // Мышь открыла меню с фокусом на первом пункте; стрелка вниз идёт ко второму.
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items()[1]);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'End' });
    expect(document.activeElement).toBe(items()[4]);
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

  it('клавиатурное открытие (Enter и Space): фокус на первом пункте, ArrowDown двигает, Enter выбирает', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const trigger = triggerOf(container, 't1');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = menuItems(container);
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({
      [taskSnoozeKey('t1', seededToday, '18:30')]: new Date(2026, 11, 15, 21, 30, 0, 0).getTime(),
    });
    expect(document.activeElement).toBe(trigger);

    // Space открывает меню так же и наводит фокус на первый пункт.
    trigger.focus();
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).not.toBeNull();
    expect(document.activeElement).toBe(menuItems(container)[0]);
  });

  it('Tab закрывает меню snooze и возвращает фокус на триггер, не оставляя меню открытым', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const trigger = triggerOf(container, 't1');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    const first = menuItems(container)[0];
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(first, { key: 'Tab' });
    expect(container.querySelector('[data-planner="snooze-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY)).toBeNull();
    expect(notify.queue).not.toHaveBeenCalled();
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

describe('очистка устаревших snooze-ключей задачи', () => {
  const seedTaskAndCoachSnoozes = (id = 't1') => {
    const task = taskOf(id)!;
    const hm = taskReminderHm(task)!;
    const taskKey = taskSnoozeKey(id, task.date.slice(0, 10), hm.hm);
    const coachKey = coachSnoozeKey(coachTaskReminderKey(task)!);
    const until = new Date(2026, 11, 15, 19, 30, 0, 0).getTime();
    setNotifySnooze(taskKey, until, localStorage);
    setNotifySnooze(coachKey, until, localStorage);
    return { taskKey, coachKey, task };
  };

  it('смена времени в карточке снимает старый task-ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);
    const oldKey = taskSnoozeKey('t1', seededToday, '18:30');
    expect(readNotifySnooze(localStorage)).toHaveProperty(oldKey);

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="detail-time"]') as HTMLInputElement, {
      target: { value: '20:00' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    expect(taskOf('t1')?.time).toBe('20:00');
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY) ?? '').not.toContain('18:30');
  });

  it('смена времени напоминания (reminder) снимает старый ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't2');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);
    const oldKey = taskSnoozeKey('t2', seededToday, '09:00');
    expect(readNotifySnooze(localStorage)).toHaveProperty(oldKey);

    fireEvent.click(container.querySelector('[data-task-id="t2"] [data-planner="open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="detail-reminder"]') as HTMLInputElement, {
      target: { value: '10:15' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    expect(taskOf('t2')?.reminder).toBe('10:15');
    expect(readNotifySnooze(localStorage)).toEqual({});
  });

  it('перенос на следующий день снимает старый snooze', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    openSnooze(container, 't1');
    fireEvent.click(container.querySelector('[data-planner="snooze-1h"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toHaveProperty(taskSnoozeKey('t1', seededToday, '18:30'));

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="move"]') as HTMLElement);
    expect(taskOf('t1')?.date).toBe(shiftIsoDate(seededToday, 1));
    expect(readNotifySnooze(localStorage)).toEqual({});
  });

  it('удаление задачи снимает старые task- и coach-ключи', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    seedTaskAndCoachSnoozes();
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);

    expect(taskOf('t1')).toBeUndefined();
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(localStorage.getItem(NOTIFY_SNOOZE_KEY) ?? '').not.toContain('t1');
  });

  it('переименование снимает старый coach-ключ, валидный task-ключ остаётся', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const { taskKey, coachKey: oldCoachKey } = seedTaskAndCoachSnoozes();

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Переименована' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    const renamed = taskOf('t1')!;
    expect(renamed.title).toBe('Переименована');
    const newCoachKey = coachSnoozeKey(coachTaskReminderKey(renamed)!);
    expect(newCoachKey).not.toBe(oldCoachKey);
    const map = readNotifySnooze(localStorage);
    expect(map[oldCoachKey]).toBeUndefined();
    expect(map[taskKey]).toBeDefined();
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).not.toHaveProperty(oldCoachKey);
  });

  it('отметка «сделано» снимает старые task- и coach-ключи', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    seedTaskAndCoachSnoozes();

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="toggle"]') as HTMLElement);
    expect(taskOf('t1')?.done).toBe(true);
    expect(readNotifySnooze(localStorage)).toEqual({});
  });

  it('внешнее удаление задачи (storage) снимает устаревшие task- и coach-ключи', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const { taskKey, coachKey } = seedTaskAndCoachSnoozes();
    expect(readNotifySnooze(localStorage)).toHaveProperty(taskKey);
    expect(readNotifySnooze(localStorage)).toHaveProperty(coachKey);

    // Другая вкладка/виджет удалили задачу; пришло только событие storage.
    writeCoachPlanner(localStorage, emptyCoachPlanner());
    fireEvent(window, new Event('storage'));

    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).not.toHaveProperty(taskKey);
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).not.toHaveProperty(coachKey);
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(taskOf('t1')).toBeUndefined();
    expect(container.querySelector('[data-task-id="t1"]')).toBeNull();
  });

  it('ошибка очистки устаревшего snooze при отметке «сделано» показывается честно', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const { taskKey } = seedTaskAndCoachSnoozes();
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === NOTIFY_SNOOZE_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="toggle"]') as HTMLElement);
      expect(taskOf('t1')?.done).toBe(true);
      // Запись осталась (очистка не прошла), но UI не молчит об этом.
      expect(readNotifySnooze(localStorage)).toHaveProperty(taskKey);
      expect(container.querySelector('[data-planner="notice"]')?.textContent).toContain('Не удалось снять устаревшие');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('Не удалось снять устаревшие');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось снять устаревшие'))).toBe(true);
    } finally {
      spy.mockRestore();
      unsub();
    }
  });

  it('ошибка очистки при внешнем удалении (storage) тоже показывается честно', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const { taskKey } = seedTaskAndCoachSnoozes();
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    writeCoachPlanner(localStorage, emptyCoachPlanner());
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === NOTIFY_SNOOZE_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      fireEvent(window, new Event('storage'));
      expect(readNotifySnooze(localStorage)).toHaveProperty(taskKey);
      expect(container.querySelector('[data-planner="notice"]')?.textContent).toContain('Не удалось снять устаревшие');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('Не удалось снять устаревшие');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось снять устаревшие'))).toBe(true);
    } finally {
      spy.mockRestore();
      unsub();
    }
  });
});
