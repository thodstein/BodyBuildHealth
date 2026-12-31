/**
 * profile-planner-wave31.test.tsx — волна 31: повестка (7/30 дней + авто-события),
 * ICS-импорт с UID-дедупликацией и round-trip, шаблоны/рутины, массовые
 * действия (выбор/закрыть/удалить с отменой), спасение просроченных, годовой
 * heatmap и полоса ближайших 7 дней.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { setLocale } from '../../../../data/interactions-labels';
import {
  COACH_TEMPLATES_KEY,
  addCoachSubtask,
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  readCoachTemplates,
  writeCoachPlanner,
  type CoachPlannerStore,
} from '../../../../engines/coach/coach-planner.engine';
import { buildPlannerIcs, mergePlannerImport, parsePlannerIcs } from '../planner-export';

const today = localIsoDate();
const tomorrow = shiftIsoDate(today, 1);
const year = Number(today.slice(0, 4));

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
    setLocale('ru');
  } catch {
    /* ignore */
  }
});

const q = (c: HTMLElement, sel: string): HTMLElement => c.querySelector(sel) as HTMLElement;
const seed = (s: CoachPlannerStore): void => {
  writeCoachPlanner(localStorage, s);
};
const add = (
  s: CoachPlannerStore,
  id: string,
  date: string,
  extra: Parameters<typeof addCoachTask>[1] = {},
): CoachPlannerStore => addCoachTask(s, { title: `Задача ${id}`, date, ...extra }, { id }).store;

const importFile = (container: HTMLElement, content: string, name: string): void => {
  const file = new File([content], name, { type: name.endsWith('.ics') ? 'text/calendar' : 'application/json' });
  fireEvent.change(container.querySelector('[data-planner="import-file"]') as HTMLElement, {
    target: { files: [file] },
  });
};

describe('Повестка (agenda)', () => {
  it('7/30 дней: просроченные, сегодня/завтра, заголовки дат, клик выбирает день, 44px', () => {
    let s = emptyCoachPlanner();
    s = add(s, 'over', shiftIsoDate(today, -2), { title: 'Просроченный долг' });
    s = add(s, 'today', today, { title: 'Сегодняшнее дело' });
    s = add(s, 'tomorrow', tomorrow, { title: 'Завтрашнее дело' });
    s = add(s, 'far10', shiftIsoDate(today, 10), { title: 'Через десять дней' });
    s = add(s, 'far40', shiftIsoDate(today, 40), { title: 'Через сорок дней' });
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    const agendaBtn = q(container, '[data-planner="view"][data-view="agenda"]');
    expect(agendaBtn).not.toBeNull();
    expect(agendaBtn.textContent).toBe('Повестка');
    expect(parseFloat(agendaBtn.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(agendaBtn);
    expect(q(container, '[data-planner="day"]').getAttribute('data-view')).toBe('agenda');
    expect(q(container, '[data-planner="scope-label"]').textContent).toContain('Повестка');
    expect(q(container, '[data-planner="scope-label"]').textContent).toContain('7');

    const day = (iso: string): HTMLElement =>
      container.querySelector(`[data-planner="agenda-day"][data-date="${iso}"]`) as HTMLElement;
    expect(day(shiftIsoDate(today, -2)).getAttribute('data-overdue')).toBe('true');
    expect(day(shiftIsoDate(today, -2)).textContent).toContain('Просроченный долг');
    expect(day(shiftIsoDate(today, -2)).querySelector('[data-planner="agenda-day-head"]')?.textContent).toContain(
      'Просрочено',
    );
    expect(day(today).querySelector('[data-planner="agenda-day-head"]')?.textContent).toContain('Сегодня');
    expect(day(today).textContent).toContain('Сегодняшнее дело');
    expect(day(tomorrow).querySelector('[data-planner="agenda-day-head"]')?.textContent).toContain('Завтра');
    expect(day(tomorrow).textContent).toContain('Завтрашнее дело');
    // 7 дней = сегодня..+6: дальние даты не попадают.
    expect(day(shiftIsoDate(today, 10))).toBeNull();
    expect(day(shiftIsoDate(today, 40))).toBeNull();
    expect(container.querySelectorAll('[data-planner="agenda-day"]')).toHaveLength(3);

    fireEvent.click(q(container, '[data-planner="agenda-range-btn"][data-days="30"]'));
    expect(q(container, '[data-planner="scope-label"]').textContent).toContain('30');
    expect(day(shiftIsoDate(today, 10))).not.toBeNull();
    expect(day(shiftIsoDate(today, 10)).textContent).toContain('Через десять дней');
    expect(day(shiftIsoDate(today, 40))).toBeNull();
    expect(q(container, '[data-planner="agenda-range-btn"][data-days="30"]').getAttribute('aria-pressed')).toBe('true');

    // Клик по заголовку дня выбирает дату и в календаре.
    fireEvent.click(day(tomorrow).querySelector('[data-planner="agenda-day-head"]') as HTMLElement);
    expect(day(tomorrow).getAttribute('data-selected')).toBe('true');
    expect(
      container.querySelector(`[data-planner="cell"][data-date="${tomorrow}"]`)?.getAttribute('data-selected'),
    ).toBe('true');

    // Все кнопки повестки — не меньше 44px (как в тесте вида «Неделя»).
    for (const btn of Array.from(container.querySelectorAll('[data-planner="agenda"] button'))) {
      const el = btn as HTMLElement;
      const size = Math.max(parseFloat(el.style.minHeight) || 0, parseFloat(el.style.height) || 0);
      expect(size, el.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
    }
  });

  it('пустая повестка: честное пустое состояние', () => {
    seed(emptyCoachPlanner());
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(q(container, '[data-planner="view"][data-view="agenda"]'));
    expect(container.querySelectorAll('[data-planner="agenda-day"]')).toHaveLength(0);
    expect(q(container, '[data-planner="agenda-empty"]').textContent).toContain('пусто');
  });

  it('авто-события из приложения попадают в день повестки', () => {
    const todayDow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [todayDow], active: true, time: '09:00' },
      ]),
    );
    seed(emptyCoachPlanner());
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(q(container, '[data-planner="view"][data-view="agenda"]'));
    const todayGroup = container.querySelector(`[data-planner="agenda-day"][data-date="${today}"]`) as HTMLElement;
    expect(todayGroup).not.toBeNull();
    const auto = todayGroup.querySelector('[data-planner="agenda-auto"]');
    expect(auto).not.toBeNull();
    expect(auto?.getAttribute('data-source')).toBe('injections');
    expect(q(container, `[data-planner="next7-day"][data-date="${today}"]`).getAttribute('data-auto-count')).not.toBe(
      '0',
    );
  });
});

describe('ICS-импорт: .ics, VTODO, UID-дедупликация, round-trip', () => {
  const buildIcs = (eventSummary = 'Встреча с врачом'): string =>
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Test//RU',
      'BEGIN:VEVENT',
      'UID:ext-evt-1@example.com',
      'DTSTART:20261220T090000',
      'DURATION:PT45M',
      'SUMMARY:' + eventSummary,
      'DESCRIPTION:Взять\\, анализы',
      'LOCATION:Клиника',
      'PRIORITY:1',
      'RRULE:FREQ=DAILY;COUNT=3',
      'END:VEVENT',
      'BEGIN:VTODO',
      'UID:ext-todo-1@example.com',
      'DUE:20261221',
      'SUMMARY:Сдать кровь',
      'PRIORITY:5',
      'STATUS:NEEDS-ACTION',
      'END:VTODO',
      'BEGIN:VTODO',
      'UID:ext-cancel@example.com',
      'DUE:20261221',
      'SUMMARY:Отменённое',
      'STATUS:CANCELLED',
      'END:VTODO',
      'END:VCALENDAR',
      '',
    ].join('\r\n');

  it('импорт .ics через файл: предпросмотр, подтверждение, поля VEVENT/VTODO, повторный импорт по UID', async () => {
    seed(emptyCoachPlanner());
    const { container } = render(<ProfilePlannerTab />);
    importFile(container, buildIcs(), 'calendar.ics');

    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    const preview = q(container, '[data-planner="import-preview"]');
    expect(preview.textContent).toContain('calendar.ics');
    expect(preview.textContent).toContain('задач 2');
    expect(preview.textContent).toContain('пропущено строк: 1');
    expect(q(preview, '[data-planner="import-counts"]').textContent).toContain('Будет добавлено: 2');

    fireEvent.click(q(preview, '[data-planner="import-confirm"]'));
    expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
    const store = readCoachPlanner(localStorage);
    expect(store.items).toHaveLength(2);

    const ev = store.items.find((t) => t.title === 'Встреча с врачом');
    expect(ev).toMatchObject({
      date: '2026-12-20',
      time: '09:00',
      durationMin: 45,
      note: 'Взять, анализы',
      location: 'Клиника',
      priority: 'high',
      repeat: 'daily',
      repeatCount: 3,
      icsUid: 'ext-evt-1@example.com',
    });
    const todo = store.items.find((t) => t.title === 'Сдать кровь');
    expect(todo).toMatchObject({
      date: '2026-12-21',
      time: null,
      priority: 'medium',
      icsUid: 'ext-todo-1@example.com',
    });
    expect(store.items.some((t) => t.title === 'Отменённое')).toBe(false);

    // Повторный импорт того же события с изменённым текстом: UID тот же → дубликат.
    importFile(container, buildIcs('Встреча (изменено)'), 'calendar.ics');
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    const preview2 = q(container, '[data-planner="import-preview"]');
    expect(q(preview2, '[data-planner="import-counts"]').textContent).toContain('Будет добавлено: 0');
    expect(q(preview2, '[data-planner="import-counts"]').textContent).toContain('уже были: 2');
    fireEvent.click(q(preview2, '[data-planner="import-confirm"]'));
    const after = readCoachPlanner(localStorage);
    expect(after.items).toHaveLength(2);
    expect(after.items.find((t) => t.title === 'Встреча (изменено)')).toBeUndefined();
  });

  it('экспорт ICS сохраняет импортированный UID и поля; round-trip без дублей', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      {
        title: 'Встреча с врачом',
        date: '2026-12-20',
        time: '09:00',
        durationMin: 45,
        note: 'Взять анализы',
        priority: 'high',
        list: 'health',
        repeat: 'daily',
        repeatCount: 3,
        location: 'Клиника',
        icsUid: 'ext-evt-1@example.com',
      },
      { id: 'ext_evt', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    s = addCoachSubtask(s, 'ext_evt', 'Паспорт', { id: 's1' });
    seed(s);

    const ics = buildPlannerIcs(s);
    expect(ics).toContain('UID:ext-evt-1@example.com');
    expect(ics).not.toContain('UID:planner-ext_evt@bodybuildhealth');
    const parsed = parsePlannerIcs(ics);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items).toHaveLength(1);
    const back = parsed.items[0];
    expect(back).toMatchObject({
      title: 'Встреча с врачом',
      date: '2026-12-20',
      time: '09:00',
      durationMin: 45,
      note: 'Взять анализы',
      priority: 'high',
      list: 'health',
      repeat: 'daily',
      repeatCount: 3,
      location: 'Клиника',
      icsUid: 'ext-evt-1@example.com',
      subtasks: [{ id: 's1', title: 'Паспорт', done: false }],
    });
    const merged = mergePlannerImport(s, parsed.items);
    expect(merged.added).toBe(0);
    expect(merged.duplicates).toBe(1);
  });
});

describe('Шаблоны и рутины', () => {
  it('менеджер: сохранение из быстрого ввода, применение сегодня/в выбранный день, переименование, удаление', () => {
    seed(emptyCoachPlanner());
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(q(container, '[data-planner="templates-toggle"]'));
    expect(q(container, '[data-planner="templates-panel"]')).not.toBeNull();
    expect(q(container, '[data-planner="templates-empty"]').textContent).toContain('Шаблонов пока нет');

    fireEvent.change(q(container, '[data-planner="title"]'), { target: { value: 'Утренняя рутина 08:00' } });
    fireEvent.change(q(container, '[data-planner="template-name"]'), { target: { value: 'Утро' } });
    fireEvent.click(q(container, '[data-planner="template-add"]'));

    let stored = readCoachTemplates(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({ name: 'Утро', title: 'Утренняя рутина', time: '08:00' });
    expect(q(container, '[data-planner="templates-count"]').textContent).toContain('1/30');
    expect(q(container, '[data-planner="templates-notice"]').textContent).toContain('Шаблон сохранён');
    expect(container.querySelectorAll('[data-planner="template-row"]')).toHaveLength(1);

    // Применить сегодня.
    fireEvent.click(q(container, '[data-planner="template-apply-today"]'));
    let tasks = readCoachPlanner(localStorage).items;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: 'Утренняя рутина', date: today, time: '08:00' });
    expect(q(container, '[data-planner="templates-notice"]').textContent).toContain('применён');

    // Выбрать завтра в календаре и применить на выбранный день.
    fireEvent.click(container.querySelector(`[data-planner="cell"][data-date="${tomorrow}"]`) as HTMLElement);
    fireEvent.click(q(container, '[data-planner="template-apply-date"]'));
    tasks = readCoachPlanner(localStorage).items;
    expect(tasks).toHaveLength(2);
    expect(tasks.find((t) => t.date === tomorrow)).toMatchObject({ title: 'Утренняя рутина', time: '08:00' });

    // Переименование.
    fireEvent.click(q(container, '[data-planner="template-rename"]'));
    fireEvent.change(q(container, '[data-planner="template-rename-input"]'), { target: { value: 'Вечер' } });
    fireEvent.click(q(container, '[data-planner="template-rename-save"]'));
    stored = readCoachTemplates(localStorage);
    expect(stored.items[0].name).toBe('Вечер');
    expect(q(container, '[data-planner="template-name-label"]').textContent).toBe('Вечер');

    // Удаление в два шага.
    const removeBtn = q(container, '[data-planner="template-remove"]');
    fireEvent.click(removeBtn);
    expect(removeBtn.textContent).toBe('Точно?');
    expect(readCoachTemplates(localStorage).items).toHaveLength(1);
    fireEvent.click(removeBtn);
    expect(readCoachTemplates(localStorage).items).toHaveLength(0);
    expect(q(container, '[data-planner="templates-empty"]')).not.toBeNull();

    // Все кнопки в карточке шаблонов — 44px.
    for (const btn of Array.from(container.querySelectorAll('[data-planner="templates"] button'))) {
      const el = btn as HTMLElement;
      expect(parseFloat(el.style.minHeight) || 0, el.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
    }
  });

  it('«В шаблон» в карточке задачи сохраняет поля; дубликат названия — честная ошибка', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      {
        title: 'Тренировка ног',
        date: today,
        time: '18:00',
        priority: 'high',
        list: 'training',
        tags: ['зал'],
        note: 'Разминка',
      },
      { id: 't1', now: '2026-11-01T09:00:00.000Z' },
    ).store;
    s = addCoachSubtask(s, 't1', 'Присед', { id: 's1' });
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(q(container, '[data-planner="item"] [data-planner="open"]'));
    expect(q(container, '[data-planner="detail"]')).not.toBeNull();
    fireEvent.click(q(container, '[data-planner="detail-template"]'));

    const stored = readCoachTemplates(localStorage);
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({
      name: 'Тренировка ног',
      title: 'Тренировка ног',
      time: '18:00',
      priority: 'high',
      list: 'training',
      tags: ['зал'],
      note: 'Разминка',
      subtasks: [{ id: 's1', title: 'Присед', done: false }],
    });
    expect(localStorage.getItem(COACH_TEMPLATES_KEY)).toContain('Тренировка ног');

    // Повторное сохранение — дубликат имени, ничего не пишется.
    fireEvent.click(q(container, '[data-planner="detail-template"]'));
    expect(readCoachTemplates(localStorage).items).toHaveLength(1);
    expect(q(container, '[data-planner="detail-error"]').textContent).toContain('уже есть');
  });
});

describe('Массовые действия и спасение просроченных', () => {
  it('выбор задач → выполнить; удалить с подтверждением и отменой', () => {
    let s = emptyCoachPlanner();
    s = add(s, 'a', today, { title: 'Дело A' });
    s = add(s, 'b', today, { title: 'Дело B' });
    s = add(s, 'c', today, { title: 'Дело C' });
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(q(container, '[data-planner="bulk-toggle"]'));
    expect(q(container, '[data-planner="bulk-bar"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-planner="bulk-select"]')).toHaveLength(3);

    fireEvent.click(q(container, '[data-planner="bulk-select"][data-task-id="a"]'));
    fireEvent.click(q(container, '[data-planner="bulk-select"][data-task-id="b"]'));
    expect(q(container, '[data-planner="bulk-count"]').textContent).toContain('2');
    fireEvent.click(q(container, '[data-planner="bulk-complete"]'));

    let items = readCoachPlanner(localStorage).items;
    expect(items.find((t) => t.id === 'a')?.done).toBe(true);
    expect(items.find((t) => t.id === 'b')?.done).toBe(true);
    expect(items.find((t) => t.id === 'c')?.done).toBe(false);
    expect(container.querySelector('[data-planner="bulk-bar"]')).toBeNull();
    expect(q(container, '[data-planner="bulk-notice"]').textContent).toContain('Отмечено выполненными: 2');

    // Удаление выбранной задачи C в два шага + «Вернуть».
    fireEvent.click(q(container, '[data-planner="bulk-toggle"]'));
    fireEvent.click(q(container, '[data-planner="bulk-select"][data-task-id="c"]'));
    const delBtn = q(container, '[data-planner="bulk-delete"]');
    fireEvent.click(delBtn);
    expect(delBtn.getAttribute('data-confirm')).toBe('true');
    expect(delBtn.textContent).toBe('Точно?');
    expect(readCoachPlanner(localStorage).items).toHaveLength(3);
    fireEvent.click(delBtn);
    items = readCoachPlanner(localStorage).items;
    expect(items.map((t) => t.id)).toEqual(['a', 'b']);
    expect(q(container, '[data-planner="bulk-notice"]').textContent).toContain('Удалено задач: 1');
    const undoBtn = q(container, '[data-planner="bulk-undo"]');
    fireEvent.click(undoBtn);
    items = readCoachPlanner(localStorage).items;
    expect(items.map((t) => t.id).sort()).toEqual(['a', 'b', 'c']);
    expect(items.find((t) => t.id === 'c')).toMatchObject({ title: 'Дело C', done: false });
    expect(q(container, '[data-planner="bulk-notice"]').textContent).toContain('Возвращено задач: 1');
  });

  it('«Все → сегодня» и «Все → завтра» переносят только открытые просроченные', () => {
    let s = emptyCoachPlanner();
    s = add(s, 'od1', shiftIsoDate(today, -2), { title: 'Долг 1' });
    s = add(s, 'od2', shiftIsoDate(today, -1), { title: 'Долг 2' });
    s = add(s, 'odDone', shiftIsoDate(today, -2), { title: 'Закрытый долг' });
    s = add(s, 'future', shiftIsoDate(today, 3), { title: 'Будущее' });
    s = completeCoachTask(s, 'odDone', { today });
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    expect(q(container, '[data-planner="overdue"]')).not.toBeNull();
    fireEvent.click(q(container, '[data-planner="overdue-rescue"]'));
    let items = readCoachPlanner(localStorage).items;
    expect(items.find((t) => t.id === 'od1')?.date).toBe(today);
    expect(items.find((t) => t.id === 'od2')?.date).toBe(today);
    expect(items.find((t) => t.id === 'odDone')).toMatchObject({ date: shiftIsoDate(today, -2), done: true });
    expect(items.find((t) => t.id === 'future')?.date).toBe(shiftIsoDate(today, 3));
    expect(container.querySelector('[data-planner="overdue"]')).toBeNull();
    expect(q(container, '[data-planner="bulk-notice"]').textContent).toContain('Просроченные перенесены: 2');

    // На завтра — отдельный сценарий.
    cleanup();
    localStorage.clear();
    let s2 = emptyCoachPlanner();
    s2 = add(s2, 'x1', shiftIsoDate(today, -3), { title: 'Долг X' });
    s2 = add(s2, 'x2', shiftIsoDate(today, -1), { title: 'Долг Y' });
    seed(s2);
    const r2 = render(<ProfilePlannerTab />);
    fireEvent.click(q(r2.container, '[data-planner="overdue-rescue-tomorrow"]'));
    items = readCoachPlanner(localStorage).items;
    expect(items.find((t) => t.id === 'x1')?.date).toBe(tomorrow);
    expect(items.find((t) => t.id === 'x2')?.date).toBe(tomorrow);
    expect(r2.container.querySelector('[data-planner="overdue"]')).toBeNull();
  });
});

describe('Календарь: год heatmap и полоса ближайших 7 дней', () => {
  it('heatmap года: счётчики по дням, клик по дню выбирает дату и закрывает обзор', () => {
    const jan = `${year}-01-15`;
    let s = emptyCoachPlanner();
    s = add(s, 'jan1', jan, { title: 'Январское дело' });
    s = add(s, 'today1', today, { title: 'Сегодняшнее' });
    seed(s);

    const { container } = render(<ProfilePlannerTab />);
    expect(q(container, '[data-planner="next7"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-planner="next7-day"]')).toHaveLength(7);
    const todayChip = q(container, `[data-planner="next7-day"][data-date="${today}"]`);
    expect(todayChip.getAttribute('data-busy')).toBe('true');
    expect(todayChip.getAttribute('data-count')).toBe('1');
    fireEvent.click(q(container, `[data-planner="next7-day"][data-date="${tomorrow}"]`));
    expect(
      container.querySelector(`[data-planner="cell"][data-date="${tomorrow}"]`)?.getAttribute('data-selected'),
    ).toBe('true');

    // 31 декабря «завтра» уже в следующем году: выбор уводит курсор в январь N+1,
    // а обзор года ниже проверяет задачи года `year` — возвращаем выбор на сегодня.
    if (tomorrow.slice(0, 4) !== String(year)) {
      fireEvent.click(q(container, `[data-planner="next7-day"][data-date="${today}"]`));
    }

    fireEvent.click(q(container, '[data-planner="year-toggle"]'));
    expect(q(container, '[data-planner="year-heatmap"]')).not.toBeNull();
    expect(container.querySelector('[data-planner="next7"]')).toBeNull();
    const summary = q(container, '[data-planner="year-summary"]').textContent ?? '';
    expect(summary).toContain('2 задач');
    const janCell = q(container, `[data-planner="year-cell"][data-date="${jan}"]`);
    expect(janCell.getAttribute('data-count')).toBe('1');
    expect(janCell.getAttribute('data-level')).toBe('1');
    const todayCell = q(container, `[data-planner="year-cell"][data-date="${today}"]`);
    expect(todayCell.getAttribute('data-count')).toBe('1');
    expect(parseFloat(janCell.style.minWidth) || parseFloat(janCell.style.width) || 0).toBeGreaterThanOrEqual(44);
    expect(parseFloat(janCell.style.minHeight) || parseFloat(janCell.style.height) || 0).toBeGreaterThanOrEqual(44);

    fireEvent.click(janCell);
    expect(container.querySelector('[data-planner="year-heatmap"]')).toBeNull();
    expect(q(container, '[data-planner="month"]').textContent).toContain(String(year));
    expect(container.querySelector(`[data-planner="cell"][data-date="${jan}"]`)?.getAttribute('data-selected')).toBe(
      'true',
    );
  });

  it('EN-локаль новых элементов (RU по умолчанию)', () => {
    seed(emptyCoachPlanner());
    const { container } = render(<ProfilePlannerTab />);
    expect(q(container, '[data-planner="view"][data-view="agenda"]').textContent).toBe('Повестка');
    expect(q(container, '[data-planner="templates-toggle"]').textContent).toBe('Шаблоны');
    expect(q(container, '[data-planner="year-toggle"]').textContent).toBe('Год');

    act(() => {
      setLocale('en');
    });
    expect(q(container, '[data-planner="view"][data-view="agenda"]').textContent).toBe('Agenda');
    expect(q(container, '[data-planner="templates-toggle"]').textContent).toBe('Templates');
    expect(q(container, '[data-planner="year-toggle"]').textContent).toBe('Year');
    expect(q(container, '[data-planner="next7"]').textContent).toContain('Next 7 days');
    fireEvent.click(q(container, '[data-planner="view"][data-view="agenda"]'));
    expect(q(container, '[data-planner="scope-label"]').textContent).toContain('Agenda');
    expect(q(container, '[data-planner="agenda-empty"]').textContent).toContain('Agenda is empty');
  });
});
