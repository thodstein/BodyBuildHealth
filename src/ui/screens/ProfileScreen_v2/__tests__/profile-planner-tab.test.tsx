/**
 * profile-planner-tab.test.tsx — UI календаря-планировщика.
 *
 * Проверяем: задача добавляется в выбранный день (локальная дата), отмечается
 * выполненной, переключение месяцев работает, просроченное не исчезает и не
 * переносится само, пустая задача не создаётся с объяснением. Плюс авто-события
 * из разделов: приходят на просмотр и выключаются выбором источника.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { toastStore } from '../../../../core/toast';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import {
  COACH_MONTH_LABELS,
  COACH_PLANNER_DAMAGED_KEY,
  COACH_PLANNER_KEY,
  COACH_PLANNER_MAX,
  COACH_REPEAT_LABELS,
  COACH_WEEKDAY_LABELS,
  addCoachTask,
  coachTaskSeriesIds,
  completeCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  shiftCoachMonth,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import {
  AGENDA_SOURCES,
  readAgendaSources,
  readAgendaTimeOverrides,
} from '../../../../engines/coach/coach-agenda.engine';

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

const addTask = (c: HTMLElement, title: string, time = '') => {
  fireEvent.change(c.querySelector('[data-planner="title"]') as HTMLInputElement, { target: { value: title } });
  if (time) fireEvent.change(c.querySelector('[data-planner="time"]') as HTMLInputElement, { target: { value: time } });
  fireEvent.click(c.querySelector('[data-planner="add"]') as HTMLElement);
};

/** Выбор в кастомном listbox: открыть триггер и нажать опцию. */
const pickSelect = (c: HTMLElement, hook: string, value: string) => {
  fireEvent.click(c.querySelector(`[data-planner="${hook}"]`) as HTMLElement);
  const option = c.querySelector(`[data-planner="${hook}-option"][data-value="${value}"]`) as HTMLElement;
  expect(option).not.toBeNull();
  fireEvent.click(option);
};

describe('задачи дня', () => {
  it('пустой день объясняется, а не выглядит сломанным', () => {
    const { container } = render(<ProfilePlannerTab />);
    expect(container.textContent).toContain('На этот день задач нет');
    expect(items(container)).toHaveLength(0);
  });

  it('задача добавляется в СЕГОДНЯ (локальная дата) со временем', () => {
    const { container } = render(<ProfilePlannerTab />);
    addTask(container, 'Присед у Ивана', '18:30');

    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Присед у Ивана');
    expect(items(container)[0].textContent).toContain('18:30');
    const saved = readCoachPlanner(localStorage);
    expect(saved.items[0]).toMatchObject({ title: 'Присед у Ивана', date: today, time: '18:30', done: false });
    // поле очищено
    expect((container.querySelector('[data-planner="title"]') as HTMLInputElement).value).toBe('');
  });

  it('пустое название — ошибка, задача не создаётся', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="add"]') as HTMLElement);
    expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('Название задачи пустое');
    expect(items(container)).toHaveLength(0);
  });

  it('отметка «сделано» переключается и сохраняется', () => {
    const { container } = render(<ProfilePlannerTab />);
    addTask(container, 'Сдать ферритин');
    fireEvent.click(container.querySelector('[data-planner="toggle"]') as HTMLElement);
    expect(items(container)[0].getAttribute('data-done')).toBe('true');
    expect(readCoachPlanner(localStorage).items[0].done).toBe(true);
    fireEvent.click(container.querySelector('[data-planner="toggle"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0].done).toBe(false);
  });

  it('удаление требует второго клика', () => {
    const { container } = render(<ProfilePlannerTab />);
    addTask(container, 'Созвон');
    const del = container.querySelector('[data-planner="delete"]') as HTMLElement;
    fireEvent.click(del);
    expect(readCoachPlanner(localStorage).items).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-planner="delete"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
  });
});

describe('календарь', () => {
  it('сетка показывает месяц и подсвечивает сегодня', () => {
    const { container } = render(<ProfilePlannerTab />);
    const d = new Date(`${today}T00:00:00`);
    const label = `${COACH_MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`;
    expect(container.querySelector('[data-planner="month"]')?.textContent).toContain(label);
    const cells = container.querySelectorAll('[data-planner="cell"]');
    expect(cells.length % 7).toBe(0);
    expect(container.querySelector(`[data-planner="cell"][data-date="${today}"]`)).not.toBeNull();
  });

  it('переключение месяцев меняет подпись и остаётся в пределах года', () => {
    const { container } = render(<ProfilePlannerTab />);
    const d = new Date(`${today}T00:00:00`);
    const next = shiftCoachMonth(d.getFullYear(), d.getMonth(), 1);
    fireEvent.click(container.querySelector('[data-planner="next"]') as HTMLElement);
    expect(container.querySelector('[data-planner="month"]')?.textContent).toContain(
      `${COACH_MONTH_LABELS[next.month]} ${next.year}`,
    );
    fireEvent.click(container.querySelector('[data-planner="prev"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="prev"]') as HTMLElement);
    const prev = shiftCoachMonth(d.getFullYear(), d.getMonth(), -1);
    expect(container.querySelector('[data-planner="month"]')?.textContent).toContain(
      `${COACH_MONTH_LABELS[prev.month]} ${prev.year}`,
    );
  });

  it('переключение месяца переносит выбор в видимый месяц и список идёт за ним', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 0, 31, 12, 0, 0)); // 31 января 2026
      let s = emptyCoachPlanner();
      s = addCoachTask(s, { title: 'Январская', date: '2026-01-31' }, { id: 'jan' }).store;
      s = addCoachTask(s, { title: 'Февральская', date: '2026-02-28' }, { id: 'feb' }).store;
      writeCoachPlanner(localStorage, s);
      const { container } = render(<ProfilePlannerTab />);
      expect(items(container)).toHaveLength(1);
      expect(items(container)[0].textContent).toContain('Январская');

      fireEvent.click(container.querySelector('[data-planner="next"]') as HTMLElement);
      expect(container.querySelector('[data-planner="month"]')?.textContent).toContain('Февраль 2026');
      const feb = container.querySelector(
        '[data-planner="cell"][data-date="2026-02-28"][data-selected="true"]',
      ) as HTMLElement;
      expect(feb).not.toBeNull();
      expect(container.querySelector('[data-planner="cell"][data-selected="true"]')).toBe(feb);
      expect(items(container)).toHaveLength(1);
      expect(items(container)[0].textContent).toContain('Февральская');

      // «Сегодня» возвращает 31 января, «Завтра» — 1 февраля.
      fireEvent.click(container.querySelector('[data-planner="today"]') as HTMLElement);
      expect(container.querySelector('[data-planner="month"]')?.textContent).toContain('Январь 2026');
      expect(
        container.querySelector('[data-planner="cell"][data-date="2026-01-31"][data-selected="true"]'),
      ).not.toBeNull();
      expect(items(container)[0].textContent).toContain('Январская');

      fireEvent.click(container.querySelector('[data-planner="tomorrow"]') as HTMLElement);
      expect(container.querySelector('[data-planner="month"]')?.textContent).toContain('Февраль 2026');
      expect(
        container.querySelector('[data-planner="cell"][data-date="2026-02-01"][data-selected="true"]'),
      ).not.toBeNull();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('задача ставится в выбранный день, а не в сегодня', () => {
    const tomorrow = shiftIsoDate(today, 1);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector(`[data-planner="cell"][data-date="${tomorrow}"]`) as HTMLElement);
    addTask(container, 'Завтрашняя');
    const saved = readCoachPlanner(localStorage);
    expect(saved.items[0].date).toBe(tomorrow);
    expect(items(container)).toHaveLength(1);
    // вернулись в сегодня — задачи нет
    fireEvent.click(container.querySelector('[data-planner="today"]') as HTMLElement);
    expect(items(container)).toHaveLength(0);
  });

  it('точки занятости отражают количество задач в дне', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'A', date: today }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'B', date: today }, { id: 't2' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const cell = container.querySelector(`[data-planner="cell"][data-date="${today}"]`) as HTMLElement;
    expect(cell.getAttribute('data-count')).toBe('2');
  });
});

describe('просроченное', () => {
  it('незакрытые задачи из прошлого видны отдельным блоком и открывают свой день', () => {
    const past = shiftIsoDate(today, -3);
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Старый долг', date: past }, { id: 'old' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);

    expect(container.querySelector('[data-planner="overdue"]')?.textContent).toContain('Старый долг');
    fireEvent.click(container.querySelector('[data-planner="overdue-item"]') as HTMLElement);
    // день открылся: задача этого дня в списке и не «сгорела»
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Старый долг');
  });

  it('выполненная просроченная задача не мешает', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Сделано', date: shiftIsoDate(today, -1) }, { id: 'old' }).store;
    s = { version: 1, items: s.items.map((t) => ({ ...t, done: true })) };
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    expect(container.querySelector('[data-planner="overdue"]')).toBeNull();
  });
});

describe('пришли из карточки атлета', () => {
  const seedAthlete = () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    writeCoachState(localStorage, coach);
  };

  it('атлет подставлен в форму новой задачи', () => {
    seedAthlete();
    const { container } = render(<ProfilePlannerTab initialAthleteId="a1" />);
    expect((container.querySelector('[data-planner="athlete"]') as HTMLSelectElement).value).toBe('a1');
    fireEvent.change(container.querySelector('[data-planner="title"]') as HTMLInputElement, {
      target: { value: 'Созвон' },
    });
    fireEvent.click(container.querySelector('[data-planner="add"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0]).toMatchObject({ title: 'Созвон', athleteId: 'a1' });
  });

  it('удалённого атлета не подставляем (без «фантомной» привязки)', () => {
    seedAthlete();
    const { container } = render(<ProfilePlannerTab initialAthleteId="ghost" />);
    expect((container.querySelector('[data-planner="athlete"]') as HTMLSelectElement).value).toBe('');
  });

  it('атлета можно сменить и снять прямо в карточке', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Созвон', date: today, athleteId: 'a1' }, { id: 't' }).store,
    );

    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    const select = container.querySelector('[data-planner="detail-athlete"]') as HTMLButtonElement;
    expect(select.value).toBe('a1');

    pickSelect(container, 'detail-athlete', 'a2');
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0].athleteId).toBe('a2');

    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    pickSelect(container, 'detail-athlete', '');
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0].athleteId).toBeNull();
  });

  it('удалённый атлет виден в карточке, а не «Без атлета»', () => {
    seedAthlete();
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Созвон', date: today, athleteId: 'ghost' }, { id: 't' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    const select = container.querySelector('[data-planner="detail-athlete"]') as HTMLButtonElement;
    // Привязка не врёт: показан «атлет удалён», а не пустой выбор.
    expect(select.value).toBe('ghost');
    expect(select.textContent).toContain('атлет удалён');
  });

  it('удалённого атлета можно снять даже без списка атлетов', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Созвон', date: today, athleteId: 'ghost' }, { id: 't' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    const select = container.querySelector('[data-planner="detail-athlete"]') as HTMLButtonElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe('ghost');
    expect(select.textContent).toContain('атлет удалён');
    pickSelect(container, 'detail-athlete', '');
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0].athleteId).toBeNull();
  });

  it('initialAthleteId синхронизируется при смене пропа', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    const { container, rerender } = render(<ProfilePlannerTab initialAthleteId="a1" />);
    expect((container.querySelector('[data-planner="athlete"]') as HTMLSelectElement).value).toBe('a1');
    rerender(<ProfilePlannerTab initialAthleteId="a2" />);
    expect((container.querySelector('[data-planner="athlete"]') as HTMLSelectElement).value).toBe('a2');
  });

  it('задачи фильтруются по атлету, из карточки которого открыт планер', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Задача Ивана', date: today, athleteId: 'a1' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Задача Петра', date: today, athleteId: 'a2' }, { id: 't2' }).store;
    s = addCoachTask(s, { title: 'Общая', date: today }, { id: 't3' }).store;
    writeCoachPlanner(localStorage, s);

    const { container } = render(<ProfilePlannerTab initialAthleteId="a2" />);
    const filter = container.querySelector('[data-planner="athlete-filter"]') as HTMLButtonElement;
    expect(filter).not.toBeNull();
    expect(filter.value).toBe('a2');
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача Петра');
    expect((container.querySelector('[data-planner="athlete"]') as HTMLButtonElement).value).toBe('a2');

    pickSelect(container, 'athlete-filter', 'all');
    expect(items(container)).toHaveLength(3);
    pickSelect(container, 'athlete-filter', 'none');
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Общая');

    // Новая задача остаётся на атлете из карточки, даже когда фильтр сброшен.
    pickSelect(container, 'athlete-filter', 'a1');
    addTask(container, 'Новая');
    expect(readCoachPlanner(localStorage).items.find((t) => t.title === 'Новая')?.athleteId).toBe('a2');
  });

  it('фокус/перечитывание списка не сбрасывает выбранного в форме атлета', () => {
    let coach = setCoachEnabled(emptyCoachState(), true);
    coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
    coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, coach);
    const { container } = render(<ProfilePlannerTab initialAthleteId="a1" />);
    const formAthlete = () => container.querySelector('[data-planner="athlete"]') as HTMLButtonElement;
    expect(formAthlete().value).toBe('a1');
    pickSelect(container, 'athlete', 'a2');
    fireEvent(window, new Event('focus'));
    expect(formAthlete().value).toBe('a2');
  });
});

describe('синхронизация с виджетом и фокусом', () => {
  it('фокус перечитывает he_coach_planner, записанный виджетом, а добавление не стирает его', () => {
    const { container } = render(<ProfilePlannerTab />);
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Задача виджета', date: today }, { id: 'widget' }).store,
    );
    // Виджет пишет в том же окне без storage-события.
    expect(items(container)).toHaveLength(0);
    fireEvent(window, new Event('focus'));
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача виджета');

    addTask(container, 'Задача из планёра');
    const saved = readCoachPlanner(localStorage).items;
    expect(saved.map((t) => t.title)).toEqual(expect.arrayContaining(['Задача виджета', 'Задача из планёра']));
    expect(saved).toHaveLength(2);
  });

  it('правка из устаревшего состояния не затирает задачу, добавленную виджетом', () => {
    const { container } = render(<ProfilePlannerTab />);
    // Виджет успел записать задачу, а React ещё не перечитывал хранилище.
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Новая из виджета', date: today }, { id: 'widget' }).store,
    );
    addTask(container, 'Добавлена в приложении');
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(2);
    expect(saved.map((t) => t.title)).toEqual(expect.arrayContaining(['Новая из виджета', 'Добавлена в приложении']));
    expect(items(container)).toHaveLength(2);
  });
});

describe('авто-события из приложения', () => {
  // День недели «сегодня» в той же нумерации, что и расписание инъекций.
  const todayDow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
  const seedInjection = () => {
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true }]),
    );
  };
  const autoItems = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-planner="auto-item"]');

  it('показывает выбор источников и по умолчанию включает все', () => {
    const { container } = render(<ProfilePlannerTab />);
    const chips = container.querySelectorAll('[data-planner="source-chip"]');
    expect(chips.length).toBe(AGENDA_SOURCES.length);
    for (const chip of Array.from(chips)) expect(chip.getAttribute('data-active')).toBe('true');
    expect(readAgendaSources(localStorage)).toEqual(AGENDA_SOURCES.map((s) => s.id));
  });

  it('инъекция из своего раздела попадает в день — только на просмотр', () => {
    seedInjection();
    const { container } = render(<ProfilePlannerTab />);
    const row = container.querySelector('[data-planner="auto-item"][data-source="injections"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain('Test E');
    // В авто-строке нет кнопок задач: планёр её не отмечает, не переносит и не удаляет.
    expect(row.querySelector('[data-planner="toggle"]')).toBeNull();
    expect(row.querySelector('[data-planner="move"]')).toBeNull();
    expect(row.querySelector('[data-planner="delete"]')).toBeNull();
    // Но время поправить можно — это единственное местное поле.
    expect(row.querySelector('[data-planner="auto-time"]')).not.toBeNull();
    // И в задачи она не превратилась.
    expect(items(container)).toHaveLength(0);
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
  });

  it('факт из своего раздела виден как выполненный', () => {
    seedInjection();
    localStorage.setItem('he_injection_diary', JSON.stringify([{ date: today, substance: 'Test E' }]));
    const { container } = render(<ProfilePlannerTab />);
    const row = container.querySelector('[data-planner="auto-item"][data-source="injections"]') as HTMLElement;
    expect(row.getAttribute('data-done')).toBe('true');
  });

  it('время авто-события правится и сбрасывается, источник не меняется', () => {
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true, time: '09:00' },
      ]),
    );
    const { container } = render(<ProfilePlannerTab />);
    const input = (): HTMLInputElement => container.querySelector('[data-planner="auto-time"]') as HTMLInputElement;
    expect(input().value).toBe('09:00');

    fireEvent.change(input(), { target: { value: '21:15' } });
    expect(input().value).toBe('21:15');
    const overrides = readAgendaTimeOverrides(localStorage);
    const eventId = Object.keys(overrides)[0];
    expect(eventId).toContain('agenda:injections:');
    expect(overrides[eventId]).toBe('21:15');
    // Источник не тронут, задача не появилась.
    expect(JSON.parse(localStorage.getItem('he_injection_schedule') as string)[0].time).toBe('09:00');
    expect(items(container)).toHaveLength(0);

    fireEvent.click(container.querySelector('[data-planner="auto-time-reset"]') as HTMLElement);
    expect(input().value).toBe('09:00');
    expect(readAgendaTimeOverrides(localStorage)).toEqual({});
  });

  it('выключенный источник исчезает из дня и из точек календаря', () => {
    seedInjection();
    const { container } = render(<ProfilePlannerTab />);
    const cell = container.querySelector(`[data-planner="cell"][data-date="${today}"]`) as HTMLElement;
    expect(Number(cell.getAttribute('data-auto-count'))).toBeGreaterThan(0);
    expect(autoItems(container).length).toBeGreaterThan(0);

    fireEvent.click(container.querySelector('[data-planner="source-chip"][data-source="injections"]') as HTMLElement);
    expect(readAgendaSources(localStorage)).not.toContain('injections');
    expect(autoItems(container)).toHaveLength(0);
    const after = container.querySelector(`[data-planner="cell"][data-date="${today}"]`) as HTMLElement;
    expect(after.getAttribute('data-auto-count')).toBe('0');
  });

  it('«Включить всё» возвращает все источники', () => {
    seedInjection();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="source-chip"][data-source="labs"]') as HTMLElement);
    expect(container.querySelector('[data-planner="source-all"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-planner="source-all"]') as HTMLElement);
    expect(readAgendaSources(localStorage)).toEqual(AGENDA_SOURCES.map((s) => s.id));
    expect(container.querySelector('[data-planner="source-all"]')).toBeNull();
  });
});

describe('повтор задачи', () => {
  const todayDay = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;

  it('дни недели: день задачи выбран сразу, выбор сохраняется и виден в бейдже', () => {
    const { container } = render(<ProfilePlannerTab />);
    pickSelect(container, 'repeat', 'weekdays');

    const days = container.querySelectorAll('[data-planner="repeat-day"]');
    expect(days).toHaveLength(7);
    expect(
      container.querySelector(`[data-planner="repeat-day"][data-day="${todayDay}"]`)?.getAttribute('data-active'),
    ).toBe('true');

    const otherDay = (todayDay + 1) % 7;
    fireEvent.click(container.querySelector(`[data-planner="repeat-day"][data-day="${otherDay}"]`) as HTMLElement);
    addTask(container, 'Кардио');

    const task = readCoachPlanner(localStorage).items[0];
    expect(task.repeat).toBe('weekdays');
    expect(task.repeatDays).toEqual([todayDay, otherDay].sort((a, b) => a - b));
    expect(container.querySelector('[data-planner="task-repeat"]')?.textContent).toContain(
      COACH_WEEKDAY_LABELS[todayDay],
    );
  });

  it('свой интервал сохраняется и показывается в бейдже', () => {
    const { container } = render(<ProfilePlannerTab />);
    pickSelect(container, 'repeat', 'custom');
    fireEvent.change(container.querySelector('[data-planner="repeat-interval"]') as HTMLInputElement, {
      target: { value: '10' },
    });
    addTask(container, 'Готовка');

    expect(readCoachPlanner(localStorage).items[0]).toMatchObject({ repeat: 'custom', repeatInterval: 10 });
    expect(container.querySelector('[data-planner="task-repeat"]')?.textContent).toContain('10 дн.');
  });

  it('«через день» и «каждые 2 недели» доступны в выборе', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="repeat"]') as HTMLElement);
    const options = Array.from(container.querySelectorAll('[data-planner="repeat-option"]')).map((o) =>
      o.getAttribute('data-value'),
    );
    expect(options).toEqual(
      expect.arrayContaining(['none', 'daily', 'eod', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom']),
    );
    fireEvent.click(container.querySelector('[data-planner="repeat-option"][data-value="eod"]') as HTMLElement);
    addTask(container, 'Через день');
    expect(readCoachPlanner(localStorage).items[0].repeat).toBe('eod');
  });
});

describe('время, хранение и аппаратная «назад»', () => {
  it('распознанное в строке время важнее поля формы и совпадает с подсказкой', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="time"]') as HTMLInputElement, {
      target: { value: '10:00' },
    });
    fireEvent.change(container.querySelector('[data-planner="title"]') as HTMLInputElement, {
      target: { value: 'Созвон завтра 18:30' },
    });
    expect(container.querySelector('[data-planner="quick-hint"][data-hint="18:30"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-planner="add"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0]).toMatchObject({
      title: 'Созвон',
      time: '18:30',
      date: shiftIsoDate(today, 1),
    });
  });

  it('отказ записи показывается честно и не меняет состояние', () => {
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      const { container } = render(<ProfilePlannerTab />);
      addTask(container, 'Не влезет');
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
      expect(items(container)).toHaveLength(0);
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('повреждённое значение копируется перед первой записью', () => {
    const corrupt = '{ это не json';
    localStorage.setItem(COACH_PLANNER_KEY, corrupt);
    const { container } = render(<ProfilePlannerTab />);
    addTask(container, 'После повреждения');
    expect(localStorage.getItem(COACH_PLANNER_DAMAGED_KEY)).toBe(corrupt);
    expect(readCoachPlanner(localStorage).items[0].title).toBe('После повреждения');
  });

  it('аппаратная «назад» закрывает карточку и отменяет «Точно?»', () => {
    const { container } = render(<ProfilePlannerTab />);
    addTask(container, 'Созвон');

    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="detail"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-planner="delete"]') as HTMLElement);
    expect(container.querySelector('[data-planner="delete"]')?.textContent).toContain('Точно?');
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="delete"]')?.textContent).not.toContain('Точно?');
    expect(items(container)).toHaveLength(1);
    expect(readCoachPlanner(localStorage).items).toHaveLength(1);
  });
});

describe('импорт из файла', () => {
  it('ICS: файл .ics → предпросмотр → подтверждение → слияние', async () => {
    const { container } = render(<ProfilePlannerTab />);
    const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
    expect(input.getAttribute('accept')).toContain('.ics');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:planner-ics1@bodybuildhealth',
      `DTSTART:${today.replace(/-/g, '')}T183000`,
      'SUMMARY:Задача из календаря',
      'RRULE:FREQ=DAILY;INTERVAL=2',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const file = new File([ics], 'tasks.ics', { type: 'text/calendar' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    expect(container.querySelector('[data-planner="import-counts"]')?.textContent).toContain('Будет добавлено: 1');

    fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: 'ics1',
      title: 'Задача из календаря',
      date: today,
      time: '18:30',
      repeat: 'eod',
    });
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача из календаря');
  });

  it('файл больше 2 МБ отклоняется тостом до чтения (file.text не вызывается)', async () => {
    const { container } = render(<ProfilePlannerTab />);
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const textSpy = vi.fn(async () => '{"version":1,"items":[]}');
      const big = new File(['{}'], 'big.json', { type: 'application/json' });
      Object.defineProperty(big, 'size', { value: 2 * 1024 * 1024 + 1 });
      Object.defineProperty(big, 'text', { value: textSpy });
      const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [big] } });
      await waitFor(() => expect(toasts.some((t) => t.type === 'error' && t.message.includes('2 МБ'))).toBe(true));
      expect(textSpy).not.toHaveBeenCalled();
      expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    } finally {
      unsub();
    }
  });

  it('повторный импорт (всё уже есть) закрывает предпросмотр, не оставляет мёртвую кнопку и предупреждает', async () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Уже есть', date: today, time: '18:30' }, { id: 't1' }).store,
    );
    const seeded = readCoachPlanner(localStorage).items[0];
    const payload = { version: 1, items: [{ ...seeded, id: 'from-file' }] };
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const { container } = render(<ProfilePlannerTab />);
      const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
      const file = new File([JSON.stringify(payload)], 'dup.json', { type: 'application/json' });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
      expect(container.querySelector('[data-planner="import-counts"]')?.textContent).toContain('Будет добавлено: 0');
      expect(container.querySelector('[data-planner="import-none"]')?.textContent).toContain('уже есть');

      const confirm = container.querySelector('[data-planner="import-confirm"]') as HTMLButtonElement;
      expect(confirm.disabled).toBe(false);
      fireEvent.click(confirm);
      expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      expect(confirm.isConnected).toBe(false);
      expect(readCoachPlanner(localStorage).items).toHaveLength(1);
      expect(toasts.some((t) => t.type === 'warning' && t.message.includes('добавлять нечего'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('некорректный файл импорта не оставляет предпросмотр и сообщает ошибку', async () => {
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const { container } = render(<ProfilePlannerTab />);
      const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
      const file = new File(
        [JSON.stringify({ version: 1, items: [{ id: 'x', title: '', date: 'bad' }] })],
        'bad.json',
        { type: 'application/json' },
      );
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'error' && t.message.includes('нет корректных задач'))).toBe(true),
      );
      expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    } finally {
      unsub();
    }
  });

  it('отказ записи при подтверждении импорта показывает ошибку и оставляет рабочий предпросмотр', async () => {
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const payload = {
      version: 1,
      items: [{ id: 'new1', title: 'Новая из файла', date: today }],
    };
    const { container } = render(<ProfilePlannerTab />);
    const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
    const file = new File([JSON.stringify(payload)], 'new.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());

    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
      expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull();
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
      const confirm = container.querySelector('[data-planner="import-confirm"]') as HTMLButtonElement;
      expect(confirm.disabled).toBe(false);
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('поиск по всем дням', () => {
  it('находит задачу другого дня из выбранного дня, показывает подсказку и дату, сброс возвращает день', () => {
    const otherDay = shiftIsoDate(today, 5);
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Задача сегодня', date: today }, { id: 'a' }).store;
    s = addCoachTask(s, { title: 'Уникальная задача другого дня', date: otherDay }, { id: 'b' }).store;
    writeCoachPlanner(localStorage, s);

    const { container } = render(<ProfilePlannerTab />);
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача сегодня');

    const todayHuman = new Date(`${today}T00:00:00`).toLocaleDateString('ru-RU', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
    const scopeHeading = (): string => container.querySelector('[data-planner="scope-label"]')?.textContent ?? '';
    expect(scopeHeading()).toBe(todayHuman);

    fireEvent.change(container.querySelector('[data-planner="search"]') as HTMLInputElement, {
      target: { value: 'Уникальная' },
    });
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Уникальная задача другого дня');
    expect(container.querySelector('[data-planner="task-date"]')?.textContent).toContain(otherDay.slice(8, 10));
    expect(scopeHeading()).toBe('Поиск по всем дням');

    const hint = container.querySelector('[data-planner-search="all"]') as HTMLElement | null;
    expect(hint).not.toBeNull();
    expect(hint?.textContent).toContain('Поиск по всем дням: 1');
    expect(hint?.textContent).toContain('все дни');

    // Чип «День» остаётся дневным счётчиком и не выдаёт себя за глобальную выдачу.
    const dayChip = container.querySelector('[data-planner="smart-chip"][data-smart="all"]') as HTMLElement;
    expect(dayChip.getAttribute('data-count')).toBe('1');
    expect(dayChip.getAttribute('data-count-scope')).toBe('day');
    expect(dayChip.getAttribute('data-global-search')).toBe('true');
    expect(dayChip.getAttribute('aria-label')).toContain('в выбранном дне');

    const clear = container.querySelector('[data-planner="search-clear"]') as HTMLButtonElement;
    expect(parseInt(clear.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(clear);
    expect((container.querySelector('[data-planner="search"]') as HTMLInputElement).value).toBe('');
    expect(container.querySelector('[data-planner-search="all"]')).toBeNull();
    expect(scopeHeading()).toBe(todayHuman);
    expect(dayChip.getAttribute('data-global-search')).toBeNull();
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Задача сегодня');
  });
});

describe('область правки повторяющейся задачи', () => {
  /** Серия из трёх вхождений: t1 (сегодня) → t2 (завтра) → t3 (послезавтра). */
  const seedSeries = () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Зарядка', date: today, repeat: 'daily', note: 'старая заметка' },
      { id: 't1' },
    ).store;
    s = completeCoachTask(s, 't1');
    const t2 = s.items.find((t) => t.spawnedFrom === 't1')!;
    s = completeCoachTask(s, t2.id);
    const t3 = s.items.find((t) => t.spawnedFrom === t2.id)!;
    writeCoachPlanner(localStorage, s);
    return { store: s, t2Id: t2.id, t3Id: t3.id };
  };

  it('для повторяющейся задачи показывает выбор «Только это вхождение» / «Вся серия»', () => {
    seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);

    const group = container.querySelector('[data-planner="detail-scope"]') as HTMLElement;
    expect(group).not.toBeNull();
    expect(group.querySelector('[role="radiogroup"]')).not.toBeNull();
    const options = Array.from(container.querySelectorAll<HTMLElement>('[data-planner="detail-scope-option"]'));
    expect(options.map((o) => o.getAttribute('data-scope'))).toEqual(['occurrence', 'series']);
    expect(options.map((o) => o.textContent)).toEqual(['Только это вхождение', 'Вся серия']);
    expect(options.map((o) => o.getAttribute('role'))).toEqual(['radio', 'radio']);
    for (const option of options) {
      expect(parseFloat(option.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(option.getAttribute('aria-checked')).toBe(option.getAttribute('data-active'));
    }
    expect(options[1].getAttribute('aria-checked')).toBe('true');
  });

  it('radiogroup: стрелки/Home/End переключают область, фокус идёт следом, tabIndex roving', () => {
    seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const group = container.querySelector('[data-planner="detail-scope"] [role="radiogroup"]') as HTMLElement;
    const opt = (scope: string) =>
      container.querySelector(`[data-planner="detail-scope-option"][data-scope="${scope}"]`) as HTMLElement;
    expect(opt('series').getAttribute('tabindex')).toBe('0');
    expect(opt('occurrence').getAttribute('tabindex')).toBe('-1');
    opt('series').focus();
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(opt('occurrence').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(opt('occurrence'));
    expect(opt('occurrence').getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(opt('series').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(opt('series'));
    fireEvent.keyDown(group, { key: 'Home' });
    expect(opt('occurrence').getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(group, { key: 'End' });
    expect(opt('series').getAttribute('aria-checked')).toBe('true');
  });

  it('«Только это вхождение» меняет выбранную задачу, снимает повтор и не трогает соседей', () => {
    const { t2Id, t3Id } = seedSeries();
    // Снимок соседей — в каноническом виде хранилища (как их вернёт readCoachPlanner).
    const seeded = readCoachPlanner(localStorage).items;
    const beforeT2 = seeded.find((t) => t.id === t2Id);
    const beforeT3 = seeded.find((t) => t.id === t3Id);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="occurrence"]') as HTMLElement,
    );
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Зарядка (лёгкая)' },
    });
    fireEvent.change(container.querySelector('[data-planner="detail-note"]') as HTMLTextAreaElement, {
      target: { value: 'только сегодня' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    const saved = readCoachPlanner(localStorage).items;
    const edited = saved.find((t) => t.id === 't1')!;
    expect(edited).toMatchObject({ title: 'Зарядка (лёгкая)', note: 'только сегодня', repeat: 'none' });
    expect(edited.spawnedFrom).toBeUndefined();
    // Остальные вхождения серии остались как были.
    expect(saved.find((t) => t.id === t2Id)).toEqual(beforeT2);
    expect(saved.find((t) => t.id === t3Id)).toEqual(beforeT3);
    // Карточка закрылась, повтор в строке больше не показан.
    expect(container.querySelector('[data-planner="detail"]')).toBeNull();
    expect(container.querySelector('[data-task-id="t1"] [data-planner="task-repeat"]')).toBeNull();
  });

  it('«Вся серия» обновляет связанные вхождения, сохраняя их даты', () => {
    const { store, t2Id, t3Id } = seedSeries();
    const dates = new Map(store.items.map((t) => [t.id, t.date]));
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="series"]') as HTMLElement,
    );
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Новая зарядка' },
    });
    fireEvent.change(container.querySelector('[data-planner="detail-note"]') as HTMLTextAreaElement, {
      target: { value: 'общая заметка' },
    });
    fireEvent.change(container.querySelector('[data-planner="detail-tags"]') as HTMLInputElement, {
      target: { value: 'общая, зал' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);

    const saved = readCoachPlanner(localStorage).items;
    for (const id of ['t1', t2Id, t3Id]) {
      const task = saved.find((t) => t.id === id)!;
      expect(task.title).toBe('Новая зарядка');
      expect(task.note).toBe('общая заметка');
      expect(task.tags).toEqual(['общая', 'зал']);
      expect(task.repeat).toBe('daily');
      expect(task.date).toBe(dates.get(id));
    }
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
    expect(container.querySelector('[data-task-id="t1"]')?.textContent).toContain('Новая зарядка');
  });

  it('выбор другого повтора для вхождения показывает подсказку и создаёт отдельную серию', () => {
    const { t2Id, t3Id } = seedSeries();
    const seeded = readCoachPlanner(localStorage).items;
    const beforeT2 = seeded.find((t) => t.id === t2Id);
    const beforeT3 = seeded.find((t) => t.id === t3Id);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="occurrence"]') as HTMLElement,
    );
    // Пока повтор не меняли — подсказки об отдельной серии нет.
    expect(container.querySelector('[data-planner="detail-occurrence-repeat-hint"]')).toBeNull();

    pickSelect(container, 'detail-repeat', 'weekly');
    const hint = container.querySelector('[data-planner="detail-occurrence-repeat-hint"]');
    expect(hint?.textContent).toContain('отдельной серией с этим повтором');
    expect(hint?.textContent).toContain(COACH_REPEAT_LABELS.weekly);
    expect(hint?.getAttribute('role')).toBe('status');

    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    const edited = saved.find((t) => t.id === 't1')!;
    expect(edited.repeat).toBe('weekly');
    expect(edited.spawnedFrom).toBeUndefined();
    // Остальные вхождения старой серии не тронуты.
    expect(saved.find((t) => t.id === t2Id)).toEqual(beforeT2);
    expect(saved.find((t) => t.id === t3Id)).toEqual(beforeT3);
  });

  it('серия: подтверждение предлагает «Это вхождение»/«Вся серия» 44px, Escape и «назад» отменяют', () => {
    seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    const row = () => container.querySelector('[data-task-id="t1"]') as HTMLElement;
    const deleteButton = () => row().querySelector('[data-planner="delete"]') as HTMLElement;

    fireEvent.click(deleteButton());
    // У серии не показываем «Точно?»: выбор области честнее.
    expect(deleteButton().textContent).not.toContain('Точно?');
    const choice = container.querySelector('[data-planner="delete-choice"]') as HTMLElement;
    expect(choice).not.toBeNull();
    expect(choice.getAttribute('role')).toBe('group');
    expect(choice.getAttribute('aria-label')).toContain('Удалить повторяющуюся задачу');
    const occurrence = choice.querySelector('[data-planner="delete-occurrence"]') as HTMLButtonElement;
    const series = choice.querySelector('[data-planner="delete-series"]') as HTMLButtonElement;
    expect(occurrence.textContent).toBe('Это вхождение');
    expect(series.textContent).toBe('Вся серия');
    for (const button of [occurrence, series]) {
      expect(parseFloat(button.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(button.style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(button.getAttribute('aria-label')).toContain('Удалить');
    }

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-planner="delete-choice"]')).toBeNull();
    expect(readCoachPlanner(localStorage).items).toHaveLength(3);

    fireEvent.click(deleteButton());
    expect(container.querySelector('[data-planner="delete-choice"]')).not.toBeNull();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-planner="delete-choice"]')).toBeNull();
    expect(readCoachPlanner(localStorage).items).toHaveLength(3);

    // Повторный клик по ✕ тоже отменяет, а не удаляет наугад.
    fireEvent.click(deleteButton());
    fireEvent.click(deleteButton());
    expect(container.querySelector('[data-planner="delete-choice"]')).toBeNull();
    expect(readCoachPlanner(localStorage).items).toHaveLength(3);
  });

  it('подсказка удаления серии сама сбрасывается по таймеру', () => {
    vi.useFakeTimers();
    try {
      const [y, m, d] = today.split('-').map(Number);
      vi.setSystemTime(new Date(y, m - 1, d, 10, 0, 0));
      seedSeries();
      const { container } = render(<ProfilePlannerTab />);
      fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
      expect(container.querySelector('[data-planner="delete-choice"]')).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(4100);
      });
      expect(container.querySelector('[data-planner="delete-choice"]')).toBeNull();
      expect(readCoachPlanner(localStorage).items).toHaveLength(3);
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('«Это вхождение» удаляет одно вхождение, переподвешивает ребёнка; «Вернуть» восстанавливает цепочку', () => {
    const { t2Id, t3Id } = seedSeries();
    const before = readCoachPlanner(localStorage).items;
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-occurrence"]') as HTMLElement);

    let saved = readCoachPlanner(localStorage).items;
    expect(saved.some((t) => t.id === 't1')).toBe(false);
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBeUndefined();
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
    // Серия продолжается с ребёнка: t2 → t3.
    expect(coachTaskSeriesIds({ version: 1, items: saved }, t2Id).sort()).toEqual([t2Id, t3Id].sort());
    expect(container.querySelector('[data-planner="undo-delete"]')?.textContent).toContain('Зарядка');

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(3);
    expect(saved.find((t) => t.id === 't1')).toEqual(before.find((t) => t.id === 't1'));
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
    expect(coachTaskSeriesIds({ version: 1, items: saved }, 't1').sort()).toEqual(['t1', t2Id, t3Id].sort());
  });

  it('серия: «Вся серия» удаляет все вхождения, «Вернуть» восстанавливает их как были', () => {
    const { t2Id, t3Id } = seedSeries();
    const before = readCoachPlanner(localStorage).items;
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-series"]') as HTMLElement);

    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    const banner = container.querySelector('[data-planner="undo-delete"]');
    expect(banner?.textContent).toContain('Удалено вхождений серии: 3');
    expect(banner?.textContent).toContain('Зарядка');

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(3);
    for (const task of before) expect(saved.find((t) => t.id === task.id)).toEqual(task);
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
    expect(container.querySelector('[data-planner="undo-delete"]')).toBeNull();
  });

  it('удаление вхождения + правка ребёнка как отдельного: undo не перепривязывает отцепленного', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    // «7 дней» показывает все три вхождения серии в одном списке.
    fireEvent.click(container.querySelector('[data-planner="smart-chip"][data-smart="next7"]') as HTMLElement);
    expect(items(container)).toHaveLength(3);

    fireEvent.click(container.querySelector(`[data-task-id="${t2Id}"] [data-planner="delete"]`) as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-occurrence"]') as HTMLElement);
    let saved = readCoachPlanner(localStorage).items;
    expect(saved.some((t) => t.id === t2Id)).toBe(false);
    // Ребёнок t3 переподвешен к t1 — серия жива.
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe('t1');

    // Пользователь редактирует t3 как отдельное вхождение: repeat none, без spawnedFrom.
    fireEvent.click(container.querySelector(`[data-task-id="${t3Id}"] [data-planner="open"]`) as HTMLElement);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="occurrence"]') as HTMLElement,
    );
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Отросток' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    saved = readCoachPlanner(localStorage).items;
    expect(saved.find((t) => t.id === t3Id)).toMatchObject({ title: 'Отросток', repeat: 'none' });
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBeUndefined();

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    saved = readCoachPlanner(localStorage).items;
    // t2 вернулся в цепочку t1 → t2; t3 остался отцепленным и без spawnedFrom.
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    expect(saved.find((t) => t.id === t3Id)).toMatchObject({ title: 'Отросток', repeat: 'none' });
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBeUndefined();
    expect(saved.find((t) => t.id === t2Id)?.repeat).toBe('daily');
  });

  it('undo при конфликте id честно отказывает и не перепривязывает ребёнка к чужой задаче', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-occurrence"]') as HTMLElement);
    expect(container.querySelector('[data-planner="undo-delete"]')).not.toBeNull();

    // В хранилище появляется чужая задача с тем же id t1 (импорт/виджет).
    const foreign = addCoachTask(emptyCoachPlanner(), { title: 'Чужая задача', date: today }, { id: 't1' }).store
      .items[0];
    writeCoachPlanner(localStorage, { version: 1, items: [...readCoachPlanner(localStorage).items, foreign] });
    fireEvent(window, new Event('focus'));

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved.find((t) => t.id === 't1')).toMatchObject({ title: 'Чужая задача' });
    // t2 не привязан к чужой t1, t3 остался под t2.
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBeUndefined();
    expect(saved.find((t) => t.id === t3Id)?.spawnedFrom).toBe(t2Id);
    // Снимок снят, ошибка честно показана.
    expect(container.querySelector('[data-planner="undo-delete"]')).toBeNull();
    expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('Не удалось вернуть');
  });

  it('отказ записи при «Вернуть» оставляет снимок для повтора и показывает ошибку', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Возвратная', date: today }, { id: 'r1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="r1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="r1"] [data-planner="delete"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);

    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
      expect(container.querySelector('[data-planner="undo-delete"]')).not.toBeNull();
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
    } finally {
      spy.mockRestore();
    }
    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items).toHaveLength(1);
    expect(container.querySelector('[data-planner="undo-delete"]')).toBeNull();
  });

  it('удаление вхождения + перенос ребёнка: undo не перепривязывает перенесённого ребёнка', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="smart-chip"][data-smart="next7"]') as HTMLElement);

    fireEvent.click(container.querySelector(`[data-task-id="${t2Id}"] [data-planner="delete"]`) as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-occurrence"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items.find((t) => t.id === t3Id)?.spawnedFrom).toBe('t1');

    // Ребёнок t3 перенесён на другой день после удаления t2: содержимое изменилось.
    fireEvent.click(container.querySelector(`[data-task-id="${t3Id}"] [data-planner="move"]`) as HTMLElement);
    const beforeUndo = readCoachPlanner(localStorage).items.find((t) => t.id === t3Id)!;
    expect(beforeUndo.date).toBe(shiftIsoDate(today, 1));
    expect(beforeUndo.spawnedFrom).toBe('t1');

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    // t3 остался перенесённым и не перепривязан к восстановленной t2.
    expect(saved.find((t) => t.id === t3Id)).toMatchObject({
      date: shiftIsoDate(today, 1),
      spawnedFrom: 't1',
    });
  });

  it('удаление вхождения + пин ребёнка: undo не перепривязывает изменённого ребёнка', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="smart-chip"][data-smart="next7"]') as HTMLElement);
    fireEvent.click(container.querySelector(`[data-task-id="${t2Id}"] [data-planner="delete"]`) as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="delete-occurrence"]') as HTMLElement);

    fireEvent.click(container.querySelector(`[data-task-id="${t3Id}"] [data-planner="pin"]`) as HTMLElement);
    expect(readCoachPlanner(localStorage).items.find((t) => t.id === t3Id)?.pinned).toBe(true);

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved.find((t) => t.id === t2Id)?.spawnedFrom).toBe('t1');
    expect(saved.find((t) => t.id === t3Id)).toMatchObject({ pinned: true, spawnedFrom: 't1' });
  });

  it('undo при достигнутом лимите задач: снимок остаётся, ошибка честная, частичного восстановления нет', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Возврат', date: today }, { id: 'r1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="r1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="r1"] [data-planner="delete"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);

    // После удаления планёр заполнен до предела другими задачами (вне выбранного дня).
    const bulk = Array.from({ length: COACH_PLANNER_MAX }, (_, i) => ({
      id: `bulk_${i}`,
      title: `Задача ${i}`,
      date: '2030-01-01',
      time: null,
      athleteId: null,
      done: false,
      note: '',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    }));
    writeCoachPlanner(localStorage, { version: 1, items: bulk });
    fireEvent(window, new Event('focus'));
    expect(readCoachPlanner(localStorage).items).toHaveLength(COACH_PLANNER_MAX);

    fireEvent.click(container.querySelector('[data-planner="undo-delete-button"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(COACH_PLANNER_MAX);
    expect(saved.some((t) => t.id === 'r1')).toBe(false);
    expect(container.querySelector('[data-planner="undo-delete"]')).not.toBeNull();
    expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('лимит');
  });
});
