/**
 * profile-planner-deeplink.test.tsx — deep-link `initialTask` планёра:
 *  • монтирование открывает карточку задачи, выбирает её день/месяц и прокручивает строку;
 *  • снимает только конфликтующие фильтры (поиск/список/приоритет/теги/атлет);
 *  • выполненная задача при «Скрыть сделанные» становится видимой;
 *  • несуществующий id — честное сообщение, без диалога;
 *  • смена пропа открывает новую цель, закрытая карточка не открывается заново;
 *  • без initialTask/null поведение прежнее.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  COACH_MONTH_LABELS,
  addCoachTask,
  emptyCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';

const today = localIsoDate();
const items = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-planner="item"]');
const detail = (c: HTMLElement): HTMLElement | null => c.querySelector('[data-planner="detail"]');
const notice = (c: HTMLElement): HTMLElement | null => c.querySelector('[data-planner="deeplink-notice"]');
const row = (c: HTMLElement, id: string): HTMLElement | null =>
  Array.from(c.querySelectorAll<HTMLElement>('[data-planner="item"]')).find(
    (el) => el.getAttribute('data-task-id') === id,
  ) ?? null;
const pickSelect = (c: HTMLElement, hook: string, value: string) => {
  fireEvent.click(c.querySelector(`[data-planner="${hook}"]`) as HTMLElement);
  const option = c.querySelector(`[data-planner="${hook}-option"][data-value="${value}"]`) as HTMLElement;
  expect(option).not.toBeNull();
  fireEvent.click(option);
};

const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
let scrolled: Element[];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  scrolled = [];
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: function (this: Element) {
      scrolled.push(this);
    },
  });
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  if (originalScrollIntoView) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScrollIntoView);
  else delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
});

describe('deep-link initialTask', () => {
  it('без initialTask и с initialTask=null ведёт себя как раньше', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Обычная задача', date: today }, { id: 't1' }).store,
    );

    const first = render(<ProfilePlannerTab />);
    expect(row(first.container, 't1')?.textContent).toContain('Обычная задача');
    expect(detail(first.container)).toBeNull();
    expect(notice(first.container)).toBeNull();
    expect(
      first.container.querySelector(`[data-planner="cell"][data-date="${today}"][data-selected="true"]`),
    ).not.toBeNull();
    first.unmount();

    const second = render(<ProfilePlannerTab initialTask={null} />);
    expect(items(second.container)).toHaveLength(1);
    expect(row(second.container, 't1')?.textContent).toContain('Обычная задача');
    expect(detail(second.container)).toBeNull();
    expect(notice(second.container)).toBeNull();
    expect(scrolled).toHaveLength(0);
  });

  it('монтирование открывает карточку, выбирает день и месяц, показывает строку и скроллит к ней', () => {
    const targetDate = shiftIsoDate(today, 45);
    writeCoachPlanner(
      localStorage,
      addCoachTask(
        emptyCoachPlanner(),
        { title: 'Задача из календаря', date: targetDate, time: '09:00', note: 'заметка из диплинка' },
        { id: 'deep1' },
      ).store,
    );

    const { container } = render(<ProfilePlannerTab initialTask={{ date: targetDate, id: 'deep1' }} />);

    const dialog = detail(container);
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('data-task-id')).toBe('deep1');
    expect((container.querySelector('[data-planner="detail-title"]') as HTMLInputElement).value).toBe(
      'Задача из календаря',
    );
    expect((container.querySelector('[data-planner="detail-note"]') as HTMLTextAreaElement).value).toBe(
      'заметка из диплинка',
    );
    expect(
      container.querySelector(`[data-planner="cell"][data-date="${targetDate}"][data-selected="true"]`),
    ).not.toBeNull();
    const d = new Date(`${targetDate}T00:00:00`);
    expect(container.querySelector('[data-planner="month"]')?.textContent).toContain(
      `${COACH_MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
    );
    expect(row(container, 'deep1')?.textContent).toContain('Задача из календаря');
    expect(container.querySelector('[data-planner="smart-chip"][data-smart="all"]')?.getAttribute('data-active')).toBe(
      'true',
    );

    const scrolledRow = scrolled.find(
      (el) => el.getAttribute('data-planner') === 'item' && el.getAttribute('data-task-id') === 'deep1',
    );
    expect(scrolledRow).toBeDefined();
  });

  it('снимает конфликтующие поиск, тег, список, приоритет и фильтр атлета', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    const targetDate = shiftIsoDate(today, 3);
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      {
        title: 'Целевая задача',
        date: targetDate,
        list: 'health',
        priority: 'high',
        tags: ['зал'],
        athleteId: 'a1',
      },
      { id: 'target' },
    ).store;
    s = addCoachTask(
      s,
      {
        title: 'Рабочая сегодня',
        date: today,
        list: 'work',
        priority: 'low',
        tags: ['работа'],
        athleteId: 'a2',
      },
      { id: 'other' },
    ).store;
    writeCoachPlanner(localStorage, s);

    const { container, rerender } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'нет такого' },
    });
    fireEvent.click(container.querySelector('[data-planner="list-chip"][data-list="work"]') as HTMLElement);
    pickSelect(container, 'priority-filter', 'low');
    fireEvent.click(container.querySelector('[data-planner="tag-chip"][data-tag="работа"]') as HTMLElement);
    pickSelect(container, 'athlete-filter', 'a2');
    expect(container.querySelector('[data-planner="filter-status"]')?.textContent).toContain('Скрыто фильтрами');

    rerender(<ProfilePlannerTab initialTask={{ date: targetDate, id: 'target' }} />);

    expect(detail(container)?.getAttribute('data-task-id')).toBe('target');
    expect(row(container, 'target')?.textContent).toContain('Целевая задача');
    expect(
      container.querySelector(`[data-planner="cell"][data-date="${targetDate}"][data-selected="true"]`),
    ).not.toBeNull();
    expect((container.querySelector('[data-planner="search"]') as HTMLInputElement).value).toBe('');
    expect(container.querySelector('[data-planner="list-chip"][data-list="all"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect((container.querySelector('[data-planner="priority-filter"]') as HTMLButtonElement).value).toBe('all');
    expect((container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement).value).toBe('all');
    expect(container.querySelector('[data-planner="tag-chip"][data-active="true"]')).toBeNull();
    expect(container.querySelector('[data-planner="filter-status"]')).toBeNull();
  });

  it('initialTask важнее initialAthleteId, если задача другого атлета', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Задача Ивана', date: today, athleteId: 'a1' }, { id: 't1' }).store,
    );

    const { container } = render(<ProfilePlannerTab initialAthleteId="a2" initialTask={{ date: today, id: 't1' }} />);

    expect(detail(container)?.getAttribute('data-task-id')).toBe('t1');
    expect(row(container, 't1')?.textContent).toContain('Задача Ивана');
    expect((container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement).value).toBe('all');
  });

  it('выполненная задача при скрытых сделанных становится видимой; карточка и область серии доступны', () => {
    const targetDate = shiftIsoDate(today, 1);
    const seeded = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Сделанная серия', date: targetDate, repeat: 'daily' },
      { id: 'done1' },
    ).store;
    writeCoachPlanner(localStorage, {
      version: 1,
      items: seeded.items.map((t) => (t.id === 'done1' ? { ...t, done: true } : t)),
    });

    const { container, rerender } = render(<ProfilePlannerTab />);
    const showDone = (): HTMLElement => container.querySelector('[data-planner="show-done"]') as HTMLElement;
    fireEvent.click(showDone());
    expect(showDone().getAttribute('data-hidden')).toBe('true');

    rerender(<ProfilePlannerTab initialTask={{ date: targetDate, id: 'done1' }} />);

    const doneRow = row(container, 'done1');
    expect(doneRow?.getAttribute('data-done')).toBe('true');
    expect(doneRow?.textContent).toContain('Сделанная серия');
    expect(detail(container)?.getAttribute('data-task-id')).toBe('done1');
    expect(showDone().getAttribute('data-hidden')).toBe('false');
    expect(
      container
        .querySelector('[data-planner="detail-scope-option"][data-scope="series"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('из вида «Неделя» строка задачи тоже видна и открывается карточка', () => {
    const targetDate = shiftIsoDate(today, 40);
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Недельная цель', date: targetDate }, { id: 'week1' }).store,
    );

    const { container, rerender } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="view"][data-view="week"]') as HTMLElement);
    expect(container.querySelector('[data-planner="week"]')).not.toBeNull();

    rerender(<ProfilePlannerTab initialTask={{ date: targetDate, id: 'week1' }} />);

    expect(detail(container)?.getAttribute('data-task-id')).toBe('week1');
    expect(row(container, 'week1')?.textContent).toContain('Недельная цель');
    expect(container.querySelector(`[data-planner="week-day"][data-date="${targetDate}"]`)?.textContent).toContain(
      'Недельная цель',
    );
  });

  it('несуществующий id: честное сообщение role=status, без диалога; сброс сообщения не возвращает его', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Другая задача', date: today }, { id: 'other' }).store,
    );

    const { container, rerender } = render(<ProfilePlannerTab initialTask={{ date: today, id: 'ghost' }} />);
    const status = notice(container);
    expect(status).not.toBeNull();
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toContain('Задача не найдена');
    expect(status?.textContent).toContain('возможно, удалена');
    expect(detail(container)).toBeNull();
    expect(row(container, 'other')?.textContent).toContain('Другая задача');

    fireEvent.click(container.querySelector('[data-planner="deeplink-notice-dismiss"]') as HTMLElement);
    expect(notice(container)).toBeNull();

    // Тот же target (новый объект с теми же полями) не должен показывать сообщение снова.
    rerender(<ProfilePlannerTab initialTask={{ date: today, id: 'ghost' }} />);
    expect(notice(container)).toBeNull();
    expect(detail(container)).toBeNull();

    // Другой target — снова честное сообщение.
    rerender(<ProfilePlannerTab initialTask={{ date: today, id: 'ghost-2' }} />);
    expect(notice(container)?.textContent).toContain('Задача не найдена');
    expect(detail(container)).toBeNull();
  });

  it('смена initialTask открывает новую цель; закрытая карточка не открывается повторно', () => {
    const dateA = today;
    const dateB = shiftIsoDate(today, 2);
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Первая цель', date: dateA }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Вторая цель', date: dateB }, { id: 't2' }).store;
    writeCoachPlanner(localStorage, s);

    const { container, rerender } = render(<ProfilePlannerTab initialTask={{ date: dateA, id: 't1' }} />);
    expect(detail(container)?.getAttribute('data-task-id')).toBe('t1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(detail(container)).toBeNull();

    // Тот же target не открывает карточку заново.
    rerender(<ProfilePlannerTab initialTask={{ date: dateA, id: 't1' }} />);
    expect(detail(container)).toBeNull();

    // Новый target выбирает свой день и открывает свою задачу.
    rerender(<ProfilePlannerTab initialTask={{ date: dateB, id: 't2' }} />);
    expect(detail(container)?.getAttribute('data-task-id')).toBe('t2');
    expect(container.querySelector(`[data-planner="cell"][data-date="${dateB}"][data-selected="true"]`)).not.toBeNull();
    expect(row(container, 't2')?.textContent).toContain('Вторая цель');
  });

  it('изменение store (например, отметка «сделано») не переоткрывает закрытую карточку deep-link', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Цель', date: today }, { id: 't1' }).store,
    );
    const { container, rerender } = render(<ProfilePlannerTab initialTask={{ date: today, id: 't1' }} />);
    expect(detail(container)?.getAttribute('data-task-id')).toBe('t1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(detail(container)).toBeNull();

    // Переотмечаем задачу (store меняется) и передаём тот же props-объект.
    const initialTask = { date: today, id: 't1' };
    rerender(<ProfilePlannerTab initialTask={initialTask} />);
    fireEvent.click(
      container.querySelector('[data-planner="item"][data-task-id="t1"] [data-planner="toggle"]') as HTMLElement,
    );
    expect(detail(container)).toBeNull();
  });
});
