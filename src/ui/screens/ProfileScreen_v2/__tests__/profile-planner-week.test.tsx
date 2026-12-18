/**
 * profile-planner-week.test.tsx — вид «Неделя» (7-дневная полоса от выбранной
 * даты) и сохранение фильтра атлета в сохранённых фильтрах планёра.
 *
 * Проверяем:
 *  • 7 дней от сегодня, задачи сгруппированы по дням, пустые дни подписаны,
 *    задачи вне окна не показываются, счётчики дней и прогресс честные;
 *  • отметка «сделано» работает прямо из недели и сохраняется;
 *  • клик по дню двигает выбранную дату, не сдвигая полосу, и возвращает
 *    этот день в список;
 *  • фильтр по атлету/поиск применяются к неделе;
 *  • авто-события из приложения видны в дне недели (только чтение);
 *  • сохранённый фильтр помнит выбранного атлета после перемонтирования,
 *    а старый фильтр без поля читается как «Все атлеты».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import {
  addCoachFilter,
  addCoachTask,
  emptyCoachFilters,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachFilters,
  writeCoachPlanner,
  type CoachPlannerStore,
} from '../../../../engines/coach/coach-planner.engine';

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

const today = localIsoDate();
const items = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-planner="item"]');
const weekDays = (c: HTMLElement): HTMLElement[] =>
  Array.from(c.querySelectorAll('[data-planner="week-day"]')) as HTMLElement[];
const seed = (s: CoachPlannerStore): void => {
  writeCoachPlanner(localStorage, s);
};
const seedAthletes = (): void => {
  let coach = setCoachEnabled(emptyCoachState(), true);
  coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
  coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
  writeCoachState(localStorage, coach);
};
const openWeek = (c: HTMLElement): void => {
  fireEvent.click(c.querySelector('[data-planner="view"][data-view="week"]') as HTMLElement);
};
/** Выбор в кастомном listbox: открыть триггер и нажать опцию. */
const pickSelect = (c: HTMLElement, hook: string, value: string): void => {
  fireEvent.click(c.querySelector(`[data-planner="${hook}"]`) as HTMLElement);
  const option = c.querySelector(`[data-planner="${hook}-option"][data-value="${value}"]`) as HTMLElement;
  expect(option).not.toBeNull();
  fireEvent.click(option);
};

describe('вид «Неделя»', () => {
  it('кнопка «Неделя» 44px и 7 дней от сегодня: задачи по дням, пустые дни, счётчики', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Сегодняшняя', date: today, time: '09:00' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Завтрашняя', date: shiftIsoDate(today, 1) }, { id: 't2' }).store;
    s = addCoachTask(s, { title: 'Через три дня', date: shiftIsoDate(today, 3) }, { id: 't3' }).store;
    s = addCoachTask(s, { title: 'Далёкая', date: shiftIsoDate(today, 8) }, { id: 't4' }).store;
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    const toggle = container.querySelector('[data-planner="view"][data-view="week"]') as HTMLElement;
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toContain('Неделя');
    expect(parseFloat(toggle.style.minHeight)).toBeGreaterThanOrEqual(44);

    openWeek(container);
    expect(container.querySelector('[data-planner="day"]')?.getAttribute('data-view')).toBe('week');
    expect(container.querySelector('[data-planner="week"]')).not.toBeNull();
    expect(container.querySelector('[data-planner="scope-label"]')?.textContent).toContain('Неделя');

    const days = weekDays(container);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.getAttribute('data-date'))).toEqual(
      Array.from({ length: 7 }, (_, i) => shiftIsoDate(today, i)),
    );
    expect(days[0].getAttribute('data-count')).toBe('1');
    expect(days[0].getAttribute('data-today')).toBe('true');
    expect(days[0].querySelector('[data-planner="week-day-head"]')?.textContent).toContain('Сегодня');
    expect(days[0].textContent).toContain('Сегодняшняя');
    expect(days[1].getAttribute('data-count')).toBe('1');
    expect(days[1].textContent).toContain('Завтрашняя');
    // Пустой день подписан, а не выглядит сломанным.
    expect(days[2].getAttribute('data-count')).toBe('0');
    expect(days[2].querySelector('[data-planner="week-empty"]')?.textContent).toContain('На этот день задач нет');
    expect(days[3].getAttribute('data-count')).toBe('1');
    expect(days[3].textContent).toContain('Через три дня');

    // Задача за пределами 7 дней в неделю не попала, прогресс — по окну.
    expect(items(container)).toHaveLength(3);
    expect(container.textContent).not.toContain('Далёкая');
    expect(container.querySelector('[data-planner="scope-label"]')?.parentElement?.textContent).toContain(
      '0/3 сделано',
    );

    // Все кнопки в неделе — тап-цели ≥44px.
    const buttons = Array.from(container.querySelectorAll('button'));
    for (const btn of buttons) {
      const size = Math.max(parseFloat(btn.style.minHeight) || 0, parseFloat(btn.style.height) || 0);
      expect(size, btn.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
    }
  });

  it('отметка «сделано» работает прямо из недели и сохраняется', () => {
    seed(addCoachTask(emptyCoachPlanner(), { title: 'Сдать ферритин', date: today }, { id: 't1' }).store);
    const { container } = render(<ProfilePlannerTab />);
    openWeek(container);
    const item = items(container)[0];
    expect(item.getAttribute('data-done')).toBe('false');
    fireEvent.click(item.querySelector('[data-planner="toggle"]') as HTMLElement);
    expect(items(container)[0].getAttribute('data-done')).toBe('true');
    expect(readCoachPlanner(localStorage).items[0].done).toBe(true);
  });

  it('клик по дню двигает выбранную дату, не сдвигая 7-дневную полосу', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Сегодня', date: today }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Середина недели', date: shiftIsoDate(today, 3) }, { id: 't2' }).store;
    seed(s);
    const { container } = render(<ProfilePlannerTab />);
    openWeek(container);
    const target = shiftIsoDate(today, 3);
    fireEvent.click(container.querySelector(`[data-planner="week-day-head"][data-date="${target}"]`) as HTMLElement);
    // Выбранная дата переехала, полоса осталась на месте.
    expect(weekDays(container).map((d) => d.getAttribute('data-date'))[0]).toBe(today);
    expect(weekDays(container)).toHaveLength(7);
    expect(
      container.querySelector(`[data-planner="week-day"][data-date="${target}"]`)?.getAttribute('data-selected'),
    ).toBe('true');
    expect(container.querySelector(`[data-planner="cell"][data-date="${target}"]`)?.getAttribute('data-selected')).toBe(
      'true',
    );

    // Возврат в список показывает выбранный день.
    fireEvent.click(container.querySelector('[data-planner="view"][data-view="list"]') as HTMLElement);
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Середина недели');
  });

  it('фильтр по атлету применяется к задачам недели', () => {
    seedAthletes();
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Задача Ивана', date: today, athleteId: 'a1' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Задача Петра', date: shiftIsoDate(today, 1), athleteId: 'a2' }, { id: 't2' }).store;
    s = addCoachTask(s, { title: 'Общая', date: today }, { id: 't3' }).store;
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    openWeek(container);
    expect(items(container)).toHaveLength(3);

    pickSelect(container, 'athlete-filter', 'a2');
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача Петра');
    expect(weekDays(container)[1].getAttribute('data-count')).toBe('1');
    expect(weekDays(container)[0].getAttribute('data-count')).toBe('0');

    pickSelect(container, 'athlete-filter', 'all');
    expect(items(container)).toHaveLength(3);
  });

  it('счётчики источников в неделе включают события за пределами месячной сетки', () => {
    vi.useFakeTimers();
    try {
      // Среда 30.12.2026: полоса недели 30.12–05.01, а сетка декабря кончается 03.01.
      vi.setSystemTime(new Date(2026, 11, 30, 12, 0, 0));
      localStorage.setItem(
        'he_injection_schedule',
        JSON.stringify([{ id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [1], active: true }]),
      );
      const { container } = render(<ProfilePlannerTab />);
      const chip = (): HTMLElement =>
        container.querySelector('[data-planner="source-chip"][data-source="injections"]') as HTMLElement;
      const listCount = Number(chip().getAttribute('data-count'));
      expect(listCount).toBeGreaterThan(1);

      openWeek(container);
      // В окне недели только вторник 05.01 — событие обязано попасть в счётчик чипа.
      expect(chip().getAttribute('data-count')).toBe('1');
      const lastDay = container.querySelector('[data-planner="week-day"][data-date="2027-01-05"]') as HTMLElement;
      expect(lastDay).not.toBeNull();
      expect(lastDay.getAttribute('data-auto-count')).toBe('1');
      expect(lastDay.querySelector('[data-planner="week-auto"]')?.textContent).toContain('Test E');
    } finally {
      vi.useRealTimers();
    }
  });

  it('авто-события из приложения видны в дне недели и остаются только для чтения', () => {
    const todayDow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true }]),
    );
    const { container } = render(<ProfilePlannerTab />);
    openWeek(container);
    const todayDay = container.querySelector(`[data-planner="week-day"][data-date="${today}"]`) as HTMLElement;
    expect(Number(todayDay.getAttribute('data-auto-count'))).toBeGreaterThan(0);
    const auto = todayDay.querySelector('[data-planner="week-auto"]') as HTMLElement;
    expect(auto).not.toBeNull();
    expect(auto.textContent).toContain('Test E');
    expect(auto.querySelector('[data-planner="toggle"]')).toBeNull();
    // В задачах планёра события не появились.
    expect(items(container)).toHaveLength(0);
  });
});

describe('сохранённые фильтры: атлет', () => {
  it('сохраняют выбранного атлета и применяют его после перемонтирования', () => {
    seedAthletes();
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Задача Ивана', date: today, athleteId: 'a1' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Задача Петра', date: today, athleteId: 'a2' }, { id: 't2' }).store;
    s = addCoachTask(s, { title: 'Общая', date: today }, { id: 't3' }).store;
    seed(s);

    const first = render(<ProfilePlannerTab />);
    pickSelect(first.container, 'athlete-filter', 'a2');
    expect(items(first.container)).toHaveLength(1);
    fireEvent.change(first.container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Только Пётр' },
    });
    fireEvent.click(first.container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    expect(first.container.querySelector('[data-planner="filter-chip"]')?.getAttribute('data-active')).toBe('true');
    cleanup();

    // Новое монтирование: фильтр и атлет читаются из хранилища.
    const { container } = render(<ProfilePlannerTab />);
    expect((container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement).value).toBe('all');
    expect(items(container)).toHaveLength(3);
    const chip = container.querySelector('[data-planner="filter-chip"]') as HTMLElement;
    expect(chip.getAttribute('data-active')).toBe('false');
    fireEvent.click(chip);
    expect((container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement).value).toBe('a2');
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача Петра');
    expect(chip.getAttribute('data-active')).toBe('true');
  });

  it('старый фильтр без поля атлета читается как «Все атлеты» и не ломается', () => {
    seedAthletes();
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'С залом', date: today, athleteId: 'a1', tags: ['зал'] }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Без зала', date: today, athleteId: 'a2' }, { id: 't2' }).store;
    seed(s);
    // Фильтр записан старой версией: без поля athleteFilter / sidecar-ключа.
    writeCoachFilters(localStorage, addCoachFilter(emptyCoachFilters(), { name: 'Старый зал', tags: ['зал'] }).store);
    expect(localStorage.getItem('he_coach_planner_filter_athletes')).toBeNull();

    const { container } = render(<ProfilePlannerTab />);
    // Пользователь ушёл в «Без атлета», затем применил старый фильтр.
    pickSelect(container, 'athlete-filter', 'none');
    expect(items(container)).toHaveLength(0);
    const chip = container.querySelector('[data-planner="filter-chip"]') as HTMLElement;
    expect(chip.getAttribute('data-active')).toBe('false');
    fireEvent.click(chip);
    expect((container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement).value).toBe('all');
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('С залом');
    expect(chip.getAttribute('data-active')).toBe('true');

    // Смена атлета снимает подсветку применённого фильтра.
    pickSelect(container, 'athlete-filter', 'a2');
    expect(chip.getAttribute('data-active')).toBe('false');
  });

  it('удаление фильтра требует подтверждения и убирает его атлета из хранилища', () => {
    seedAthletes();
    seed(addCoachTask(emptyCoachPlanner(), { title: 'Задача', date: today, athleteId: 'a2' }, { id: 't1' }).store);
    const { container } = render(<ProfilePlannerTab />);
    pickSelect(container, 'athlete-filter', 'a2');
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Пётр' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    const filterId = container.querySelector('[data-planner="filter-item"]')?.getAttribute('data-filter') ?? '';
    expect(JSON.parse(localStorage.getItem('he_coach_planner_filter_athletes') as string).items[filterId]).toBe('a2');

    const remove = (): HTMLElement => container.querySelector('[data-planner="filter-remove"]') as HTMLElement;
    fireEvent.click(remove());
    // Первый клик только спрашивает «Точно?» — фильтр и его атлет на месте.
    expect(remove().textContent).toBe('Точно?');
    expect(remove().getAttribute('data-confirm')).toBe('true');
    expect(remove().getAttribute('aria-label')).toContain('Подтвердить удаление');
    expect(container.querySelector('[data-planner="filter-item"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('he_coach_planner_filter_athletes') as string).items[filterId]).toBe('a2');

    fireEvent.click(remove());
    expect(container.querySelector('[data-planner="filter-item"]')).toBeNull();
    expect(
      JSON.parse(localStorage.getItem('he_coach_planner_filter_athletes') as string).items[filterId],
    ).toBeUndefined();
  });

  it('подтверждение удаления фильтра сбрасывается по Escape и по второму клику на другой фильтр', () => {
    seed(addCoachTask(emptyCoachPlanner(), { title: 'Зал', date: today, tags: ['зал'] }, { id: 't1' }).store);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Фильтр 1' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Фильтр 2' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    const removes = (): HTMLElement[] =>
      Array.from(container.querySelectorAll('[data-planner="filter-remove"]')) as HTMLElement[];
    expect(removes()).toHaveLength(2);

    fireEvent.click(removes()[0]);
    expect(removes()[0]?.textContent).toBe('Точно?');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(removes()[0]?.textContent).toBe('✕');
    expect(removes()).toHaveLength(2);

    fireEvent.click(removes()[0]);
    fireEvent.click(removes()[1]);
    expect(removes()[0]?.textContent).toBe('✕');
    expect(removes()[1]?.textContent).toBe('Точно?');
    expect(removes()).toHaveLength(2);
  });

  it('сохранение фильтра из вида «Неделя» не пишет неизвестный движку view', () => {
    seed(addCoachTask(emptyCoachPlanner(), { title: 'Зал', date: today, tags: ['зал'] }, { id: 't1' }).store);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="tag-chip"][data-tag="зал"]') as HTMLElement);
    openWeek(container);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Неделя зала' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    const saved = JSON.parse(localStorage.getItem('he_coach_planner_filters') as string) as {
      items: { name: string; view?: string }[];
    };
    expect(saved.items[0].name).toBe('Неделя зала');
    expect(saved.items[0].view).toBeUndefined();
    // Фильтр применён и остаётся активным в текущем виде.
    expect(container.querySelector('[data-planner="filter-chip"]')?.getAttribute('data-active')).toBe('true');
  });
});
