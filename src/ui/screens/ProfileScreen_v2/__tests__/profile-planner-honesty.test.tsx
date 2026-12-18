/**
 * profile-planner-honesty.test.tsx — честность планёра:
 *  • полночь: пока экран открыт, «сегодня» и выбор переезжают на новый день,
 *    таймер снимается при размонтировании;
 *  • чип напоминания показывает и явный reminder, и time-fallback;
 *  • глобальный поиск рисует первые 200 результатов и честно просит уточнить;
 *  • блок «Просрочено», статистика и счётчики умных списков учитывают фильтры.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  COACH_FILTERS_KEY,
  addCoachTask,
  emptyCoachPlanner,
  readCoachFilters,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import {
  AGENDA_SOURCES,
  AGENDA_SOURCES_KEY,
  AGENDA_TIME_KEY,
  readAgendaSources,
  readAgendaTimeOverrides,
} from '../../../../engines/coach/coach-agenda.engine';

const today = localIsoDate();
const tomorrow = shiftIsoDate(today, 1);
const items = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-planner="item"]');
const pickSelect = (c: HTMLElement, hook: string, value: string) => {
  fireEvent.click(c.querySelector(`[data-planner="${hook}"]`) as HTMLElement);
  const option = c.querySelector(`[data-planner="${hook}-option"][data-value="${value}"]`) as HTMLElement;
  expect(option).not.toBeNull();
  fireEvent.click(option);
};
const FILTER_ATHLETES_KEY = 'he_coach_planner_filter_athletes';
/** localStorage, у которого запись перечисленных ключей падает с QuotaExceededError. */
const failWrites = (keys: string[]) => {
  const real = window.localStorage;
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (keys.includes(key)) throw new Error('QuotaExceededError');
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
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('полночь', () => {
  it('таймер на ближайшую полночь обновляет «сегодня» и выбор, следовавший за ним; чистится при unmount', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 50));
      let s = emptyCoachPlanner();
      s = addCoachTask(s, { title: 'Старый год', date: '2026-12-31' }, { id: 'old' }).store;
      s = addCoachTask(s, { title: 'Новый год', date: '2027-01-01' }, { id: 'new' }).store;
      writeCoachPlanner(localStorage, s);
      const { container, unmount } = render(<ProfilePlannerTab />);
      expect(container.querySelector('[data-planner="month"]')?.textContent).toContain('Декабрь 2026');
      expect(
        container.querySelector('[data-planner="cell"][data-date="2026-12-31"][data-selected="true"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-planner="cell"][data-date="2026-12-31"][data-today="true"]'),
      ).not.toBeNull();
      expect(items(container)).toHaveLength(1);
      expect(items(container)[0].textContent).toContain('Старый год');
      expect(vi.getTimerCount()).toBeGreaterThan(0);

      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(container.querySelector('[data-planner="month"]')?.textContent).toContain('Январь 2027');
      expect(
        container.querySelector('[data-planner="cell"][data-date="2027-01-01"][data-selected="true"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-planner="cell"][data-date="2027-01-01"][data-today="true"]'),
      ).not.toBeNull();
      expect(items(container)).toHaveLength(1);
      expect(items(container)[0].textContent).toContain('Новый год');

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('напоминание и время', () => {
  it('строка честно показывает чип: явный reminder и time-fallback с aria-label', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Явное', date: today, time: '18:30', reminder: '09:15' }, { id: 'r1' }).store;
    s = addCoachTask(s, { title: 'По времени', date: today, time: '07:05' }, { id: 'r2' }).store;
    s = addCoachTask(s, { title: 'Без времени', date: today }, { id: 'r3' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const row = (id: string): HTMLElement => container.querySelector(`[data-task-id="${id}"]`) as HTMLElement;
    const chip = (id: string): HTMLElement | null =>
      row(id).querySelector('[data-planner="task-reminder"]') as HTMLElement | null;

    expect(chip('r1')?.textContent).toContain('09:15');
    expect(chip('r1')?.getAttribute('data-reminder-kind')).toBe('explicit');
    expect(chip('r1')?.getAttribute('aria-label')).toContain('09:15');
    expect(chip('r2')?.textContent).toContain('07:05');
    expect(chip('r2')?.getAttribute('data-reminder-kind')).toBe('time');
    expect(chip('r2')?.getAttribute('aria-label')).toContain('по времени задачи');
    expect(chip('r3')).toBeNull();
  });
});

describe('глобальный поиск: ограничение выдачи', () => {
  it('рисует первые 200 результатов и честно пишет «Показано N из M — уточните запрос»', () => {
    let s = emptyCoachPlanner();
    for (let i = 0; i < 205; i += 1) {
      s = addCoachTask(s, { title: `Поиск ${i}`, date: today }, { id: `t${i}` }).store;
    }
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Поиск' },
    });
    expect(items(container)).toHaveLength(200);
    const notice = container.querySelector('[data-planner="search-all"]') as HTMLElement;
    expect(notice.getAttribute('data-capped')).toBe('true');
    expect(notice.getAttribute('data-shown')).toBe('200');
    expect(notice.getAttribute('data-total')).toBe('205');
    expect(notice.textContent).toContain('Показано 200 из 205');
    expect(notice.textContent).toContain('уточните запрос');

    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Поиск 204' },
    });
    expect(items(container)).toHaveLength(1);
    expect(notice.getAttribute('data-capped')).toBeNull();
    expect(notice.textContent).toContain('Поиск по всем дням: 1');
  });
});

describe('фильтры и счётчики', () => {
  it('блок «Просрочено» и статистика учитывают активные фильтры', () => {
    const past = shiftIsoDate(today, -2);
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      { title: 'Долг зал', date: past, list: 'health', priority: 'high', tags: ['зал'] },
      { id: 'a' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Долг работа', date: past, list: 'work', priority: 'low', tags: ['работа'] },
      { id: 'b' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Сегодня', date: today, list: 'health', priority: 'high', tags: ['зал'] },
      { id: 'c' },
    ).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const overdueBlock = (): HTMLElement | null => container.querySelector('[data-planner="overdue"]');
    const stat = (id: string): string =>
      container.querySelector(`[data-planner="stat"][data-stat="${id}"]`)?.textContent ?? '';

    expect(overdueBlock()?.textContent).toContain('Долг зал');
    expect(overdueBlock()?.textContent).toContain('Долг работа');
    expect(stat('overdue')).toContain('2');
    expect(stat('open')).toContain('3');

    fireEvent.click(container.querySelector('[data-planner="list-chip"][data-list="health"]') as HTMLElement);
    expect(overdueBlock()?.textContent).toContain('Долг зал');
    expect(overdueBlock()?.textContent).not.toContain('Долг работа');
    expect(container.querySelectorAll('[data-planner="overdue-item"]')).toHaveLength(1);
    expect(stat('overdue')).toContain('1');
    expect(stat('open')).toContain('2');

    pickSelect(container, 'priority-filter', 'high');
    fireEvent.click(container.querySelector('[data-planner="tag-chip"][data-tag="зал"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Сегодня' },
    });
    expect(overdueBlock()).toBeNull();
    expect(stat('overdue')).toContain('0');
    expect(stat('open')).toContain('1');

    fireEvent.click(container.querySelector('[data-planner="filter-reset"]') as HTMLElement);
    expect(container.querySelectorAll('[data-planner="overdue-item"]')).toHaveLength(2);
    expect(overdueBlock()?.textContent).toContain('Долг работа');
    expect(stat('overdue')).toContain('2');
    expect(stat('open')).toContain('3');
  });

  it('счётчики умных списков подчиняются активным фильтрам и совпадают с выдачей', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      { title: 'Задача А', date: today, list: 'health', priority: 'high', tags: ['зал'] },
      { id: 'a' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Задача Б', date: today, list: 'work', priority: 'low', tags: ['работа'] },
      { id: 'b' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Задача В', date: tomorrow, list: 'health', priority: 'high', tags: ['зал'] },
      { id: 'c' },
    ).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const smart = (id: string): HTMLElement =>
      container.querySelector(`[data-planner="smart-chip"][data-smart="${id}"]`) as HTMLElement;
    expect(smart('all').getAttribute('data-count')).toBe('2');
    expect(smart('today').getAttribute('data-count')).toBe('2');
    expect(smart('next7').getAttribute('data-count')).toBe('3');

    fireEvent.click(container.querySelector('[data-planner="list-chip"][data-list="health"]') as HTMLElement);
    pickSelect(container, 'priority-filter', 'high');
    expect(items(container)).toHaveLength(1);
    expect(smart('all').getAttribute('data-count')).toBe('1');
    expect(smart('today').getAttribute('data-count')).toBe('1');
    expect(smart('next7').getAttribute('data-count')).toBe('2');
    expect(smart('inbox').getAttribute('data-count')).toBe('0');

    fireEvent.click(smart('next7'));
    expect(items(container)).toHaveLength(2);
    expect(smart('next7').getAttribute('data-count')).toBe('2');

    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Задача В' },
    });
    expect(items(container)).toHaveLength(1);
    expect(smart('next7').getAttribute('data-count')).toBe('1');
    // День-чип остаётся дневным счётчиком.
    expect(smart('all').getAttribute('data-count')).toBe('0');
    expect(smart('all').getAttribute('data-count-scope')).toBe('day');
  });
});

describe('квоты отложенных писателей', () => {
  it('квота при сохранении фильтра: ошибка видна, фильтр не сохранён, имя остаётся', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Мой фильтр' },
    });
    const spy = failWrites([COACH_FILTERS_KEY]);
    try {
      fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
      expect(container.querySelector('[data-planner="filter-item"]')).toBeNull();
      expect(readCoachFilters(localStorage).items).toHaveLength(0);
      expect((container.querySelector('[data-planner="filter-name"]') as HTMLInputElement).value).toBe('Мой фильтр');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    expect(container.querySelector('[data-planner="filter-item"]')).not.toBeNull();
    expect(readCoachFilters(localStorage).items).toHaveLength(1);
  });

  it('квота бокового ключа атлета при сохранении фильтра откатывает фильтр и не врёт', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'С атлетом' },
    });
    const spy = failWrites([FILTER_ATHLETES_KEY]);
    try {
      fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
      expect(container.querySelector('[data-planner="filter-item"]')).toBeNull();
      expect(readCoachFilters(localStorage).items).toHaveLength(0);
      expect(localStorage.getItem(FILTER_ATHLETES_KEY)).toBeNull();
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }
  });

  it('квота при удалении фильтра: ошибка видна, фильтр остаётся на месте', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Не удалять' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    const filterId = container.querySelector('[data-planner="filter-item"]')?.getAttribute('data-filter') ?? '';
    expect(filterId).not.toBe('');

    const remove = (): HTMLElement => container.querySelector('[data-planner="filter-remove"]') as HTMLElement;
    fireEvent.click(remove());
    const spy = failWrites([COACH_FILTERS_KEY]);
    try {
      fireEvent.click(remove());
      expect(container.querySelector('[data-planner="filter-item"]')).not.toBeNull();
      expect(readCoachFilters(localStorage).items.map((f) => f.id)).toEqual([filterId]);
      expect(remove().textContent).toBe('✕');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }
  });

  it('квота при удалении фильтра с атлетом откатывает и фильтр, и боковой ключ', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'С атлетом' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    const filterId = container.querySelector('[data-planner="filter-item"]')?.getAttribute('data-filter') ?? '';
    expect(JSON.parse(localStorage.getItem(FILTER_ATHLETES_KEY) as string).items[filterId]).toBe('all');

    const remove = (): HTMLElement => container.querySelector('[data-planner="filter-remove"]') as HTMLElement;
    fireEvent.click(remove());
    const spy = failWrites([FILTER_ATHLETES_KEY]);
    try {
      fireEvent.click(remove());
      expect(container.querySelector('[data-planner="filter-item"]')).not.toBeNull();
      expect(readCoachFilters(localStorage).items.map((f) => f.id)).toEqual([filterId]);
      expect(JSON.parse(localStorage.getItem(FILTER_ATHLETES_KEY) as string).items[filterId]).toBe('all');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }
  });

  it('квота при переключении источников и «Включить всё»: ошибка видна, выбор не подменяется', () => {
    const { container } = render(<ProfilePlannerTab />);
    const chip = (id: string): HTMLElement =>
      container.querySelector(`[data-planner="source-chip"][data-source="${id}"]`) as HTMLElement;
    expect(chip('injections').getAttribute('data-active')).toBe('true');

    const spy = failWrites([AGENDA_SOURCES_KEY]);
    try {
      fireEvent.click(chip('injections'));
      expect(chip('injections').getAttribute('data-active')).toBe('true');
      expect(readAgendaSources(localStorage)).toEqual(AGENDA_SOURCES.map((s) => s.id));
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }

    // Выключаем источник по-настоящему, затем «Включить всё» упирается в квоту.
    fireEvent.click(chip('injections'));
    expect(chip('injections').getAttribute('data-active')).toBe('false');
    const spyAll = failWrites([AGENDA_SOURCES_KEY]);
    try {
      fireEvent.click(container.querySelector('[data-planner="source-all"]') as HTMLElement);
      expect(chip('injections').getAttribute('data-active')).toBe('false');
      expect(readAgendaSources(localStorage)).not.toContain('injections');
      expect(container.querySelector('[data-planner="source-all"]')).not.toBeNull();
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spyAll.mockRestore();
    }
  });

  it('квота при правке времени события: ошибка видна, время остаётся прежним', () => {
    const todayDow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true, time: '09:00' },
      ]),
    );
    const { container } = render(<ProfilePlannerTab />);
    const input = container.querySelector('[data-planner="auto-time"]') as HTMLInputElement;
    expect(input.value).toBe('09:00');

    const spy = failWrites([AGENDA_TIME_KEY]);
    try {
      fireEvent.change(input, { target: { value: '21:15' } });
      expect(input.value).toBe('09:00');
      expect(readAgendaTimeOverrides(localStorage)).toEqual({});
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }

    // Успешная правка, затем отказ сброса: прежняя поправка остаётся.
    fireEvent.change(input, { target: { value: '21:15' } });
    expect(input.value).toBe('21:15');
    const eventId = Object.keys(readAgendaTimeOverrides(localStorage))[0];
    expect(readAgendaTimeOverrides(localStorage)[eventId]).toBe('21:15');
    const reset = container.querySelector('[data-planner="auto-time-reset"]') as HTMLElement;
    expect(reset).not.toBeNull();
    const spyReset = failWrites([AGENDA_TIME_KEY]);
    try {
      fireEvent.click(reset);
      expect(input.value).toBe('21:15');
      expect(readAgendaTimeOverrides(localStorage)[eventId]).toBe('21:15');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spyReset.mockRestore();
    }
  });

  it('некорректное время события отклоняется и не сбрасывает прежнюю поправку', () => {
    const todayDow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true, time: '09:00' },
      ]),
    );
    const { container } = render(<ProfilePlannerTab />);
    const input = container.querySelector('[data-planner="auto-time"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '21:15' } });
    const eventId = Object.keys(readAgendaTimeOverrides(localStorage))[0];
    expect(readAgendaTimeOverrides(localStorage)[eventId]).toBe('21:15');

    // jsdom санитизирует value у input[type=time], поэтому подменяем значение
    // поля ровно на время события change, как это сделал бы битый ввод.
    let fakeValue = '25:99';
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => fakeValue,
      set: (value: string) => {
        fakeValue = value;
      },
    });
    fireEvent.change(input);
    delete (input as unknown as { value?: unknown }).value;

    expect(input.value).toBe('21:15');
    expect(readAgendaTimeOverrides(localStorage)[eventId]).toBe('21:15');
    const errorText = container.querySelector('[data-planner="error"]')?.textContent ?? '';
    expect(errorText).toContain('Время в формате ЧЧ:ММ');
    expect(errorText).not.toContain('Не хватило места');
    expect(errorText).not.toContain('не сохранено');
  });
});
