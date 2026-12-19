/**
 * manual-pl-reorder.test.tsx — перестановка в custom-ПЛ редакторе (PLEditor):
 *  - недели: клавиатура (ArrowUp/Down/Home/End), DnD (application/x-pl-week-index),
 *    нумерация week 1..N, пересборка schedule, раскрытие и фокус следуют за неделей;
 *  - дни: клавиатура, кнопки ↑/↓, DnD (application/x-pl-day-index), пересборка schedule,
 *    выбранный день слабых точек / быстрого добавления следует за днём;
 *  - упражнения: клавиатура, кнопки ↑/↓, DnD (application/x-pl-exercise-index), guard
 *    вложенных drop'ов, schedule не трогается;
 *  - touch-reorder (long-press 300 мс): недели, дни, упражнения + отмена при сдвиге >8px;
 *  - a11y: role=button, tabIndex=0, 44×44, aria-label, data-* и отсутствие нативных select/checkbox.
 */
import React, { useState } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { PLEditor } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { buildPlSchedule } from '../program-editor-logic';
import type { PLDay, PLExercise, PLProgramBody, PLWeek } from '../../../../engines/user-program/user-program.types';

const MIME = {
  week: 'application/x-pl-week-index',
  day: 'application/x-pl-day-index',
  exercise: 'application/x-pl-exercise-index',
};

function ex(name: string, lift: PLExercise['lift'] = 'squat', muscle = 'legs'): PLExercise {
  return { name, lift, muscle, sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] };
}

function day(name: string, dayOfWeek: number, exercises: PLExercise[]): PLDay {
  return { name, dayOfWeek, exercises };
}

function week(weekNumber: number, days: PLDay[]): PLWeek {
  return { week: weekNumber, phase: 'accumulation', deload: false, days };
}

function plBody(weeks: PLWeek[]): PLProgramBody {
  return {
    direction: 'pl',
    sourceCycleId: null,
    schedule: buildPlSchedule(weeks),
    weakPoints: [],
    notes: '',
    workMax: { squat: 140, bench: 100, dead: 180 },
    customWeeks: weeks,
  };
}

function weeksFixture(): PLProgramBody {
  return plBody([
    week(1, [day('День А', 0, [ex('Приседания со штангой', 'squat', 'legs')])]),
    week(2, [day('День Б', 2, [ex('Жим лёжа', 'bench', 'chest')])]),
    week(3, [day('День В', 4, [ex('Становая тяга', 'dead', 'back')])]),
  ]);
}

function daysFixture(): PLProgramBody {
  return plBody([
    week(1, [
      day('Тяжёлый', 0, [ex('Приседания со штангой')]),
      day('Лёгкий', 2, [ex('Жим лёжа', 'bench', 'chest')]),
      day('Средний', 4, [ex('Становая тяга', 'dead', 'back')]),
    ]),
    week(2, [day('Доп', 0, [])]),
  ]);
}

function exercisesFixture(): PLProgramBody {
  return plBody([
    week(1, [
      day('День 1', 0, [
        ex('Приседания со штангой', 'squat', 'legs'),
        ex('Жим лёжа', 'bench', 'chest'),
        ex('Становая тяга', 'dead', 'back'),
      ]),
      day('День 2', 2, [ex('Подтягивания', 'accessory', 'back')]),
    ]),
  ]);
}

function PlHarness({ initial, onBody }: { initial: PLProgramBody; onBody?: (b: PLProgramBody) => void }) {
  const [state, setState] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <PLEditor
        body={state}
        onChange={(next) => {
          onBody?.(next);
          setState(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

const expandWeek = (n: number) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`Неделя ${n}`) }));

const weekCards = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));

const dayCards = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.editor-session-card'));

/** Мини-DataTransfer для fireEvent.dragStart/dragOver/drop в jsdom. */
function makeDataTransfer(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    effectAllowed: 'all',
    dropEffect: 'none',
    get types() {
      return Array.from(data.keys());
    },
    setData(type: string, value: string) {
      data.set(type, value);
    },
    getData(type: string) {
      return data.get(type) ?? '';
    },
  };
}

function mockRect(el: Element, top: number, height = 80) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top,
    height,
    bottom: top + height,
    left: 0,
    right: 320,
    width: 320,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect);
}

function touchLongPressDrag(handle: HTMLElement, startY: number, endY: number) {
  fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: startY }] });
  act(() => {
    vi.advanceTimersByTime(300);
  });
  fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: endY }], cancelable: true });
  fireEvent.touchEnd(handle, { changedTouches: [{ clientX: 12, clientY: endY }], cancelable: true });
}

function useTouchTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
}

function installVibrateSpy() {
  const vibrate = vi.fn();
  Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: vibrate });
  return vibrate;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  try {
    delete (navigator as unknown as { vibrate?: unknown }).vibrate;
  } catch {
    /* ignore */
  }
  localStorage.clear();
  sessionStorage.clear();
});

describe('PLEditor: перестановка недель', () => {
  it('клавиатура: ArrowDown/End/Home — порядок, нумерация week, schedule, раскрытие и фокус следуют за неделей', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    expandWeek(1);
    expect(weekCards(container)[0].classList.contains('is-open')).toBe(true);

    const handle1 = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    handle1.focus();
    expect(document.activeElement).toBe(handle1);
    expect(fireEvent.keyDown(handle1, { key: 'ArrowDown' })).toBe(false);

    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks!.map((w) => w.days[0].name)).toEqual(['День Б', 'День А', 'День В']);
    expect(next.customWeeks!.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    let cards = weekCards(container);
    // Раскрытие следует за перемещённой неделей (А теперь на позиции 1).
    expect(cards[0].classList.contains('is-open')).toBe(false);
    expect(cards[1].classList.contains('is-open')).toBe(true);
    expect(cards[1].textContent).toContain('День А');
    expect(cards[0].textContent).not.toContain('День А');
    let active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 2');
    expect(active.getAttribute('data-pl-week-drag-index')).toBe('1');
    expect(cards[1].contains(active)).toBe(true);

    // End: перемещённая неделя (сейчас индекс 1) уходит в конец.
    expect(fireEvent.keyDown(active, { key: 'End' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks!.map((w) => w.days[0].name)).toEqual(['День Б', 'День В', 'День А']);
    expect(next.customWeeks!.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    cards = weekCards(container);
    expect(cards[2].classList.contains('is-open')).toBe(true);
    expect(cards[2].textContent).toContain('День А');
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 3');
    expect(active.getAttribute('data-pl-week-drag-index')).toBe('2');
    expect(cards[2].contains(active)).toBe(true);

    // Home: из конца в начало.
    expect(fireEvent.keyDown(active, { key: 'Home' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks!.map((w) => w.days[0].name)).toEqual(['День А', 'День Б', 'День В']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    cards = weekCards(container);
    expect(cards[0].classList.contains('is-open')).toBe(true);
    expect(cards[0].textContent).toContain('День А');
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 1');
    expect(active.getAttribute('data-pl-week-drag-index')).toBe('0');
    expect(cards[0].contains(active)).toBe(true);
  });

  it('DnD: application/x-pl-week-index меняет порядок; чужой MIME (день/упражнение) игнорируется', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    const handle1 = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    const dt = makeDataTransfer();
    fireEvent.dragStart(handle1, { dataTransfer: dt });
    expect(dt.getData(MIME.week)).toBe('0');
    expect(dt.getData('text/plain')).toBe('0');
    fireEvent.dragOver(cards[2], { dataTransfer: dt });
    fireEvent.drop(cards[2], { dataTransfer: dt });

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks!.map((w) => w.days[0].name)).toEqual(['День Б', 'День В', 'День А']);
    expect(next.customWeeks!.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    // Недели перенумерованы: на позиции 2 теперь former-неделя 1 (week=3).
    expect(weekCards(container)[2].textContent).toContain('Неделя 3');
    expect(weekCards(container)[0].textContent).toContain('Неделя 1');

    // Чужие MIME не переставляют недели (guard вложенности).
    const before = onBody.mock.calls.length;
    for (const foreign of [
      makeDataTransfer({ [MIME.day]: '0:0', 'text/plain': '0:0' }),
      makeDataTransfer({ [MIME.exercise]: '0:0:0', 'text/plain': '0:0:0' }),
      makeDataTransfer({ [MIME.week]: '0', [MIME.day]: '0:0' }),
    ]) {
      fireEvent.dragOver(weekCards(container)[1], { dataTransfer: foreign });
      fireEvent.drop(weekCards(container)[1], { dataTransfer: foreign });
    }
    expect(onBody).toHaveBeenCalledTimes(before);
    expect(weekCards(container)[2].textContent).toContain('Неделя 3');
  });
});

describe('PLEditor: перестановка дней', () => {
  it('клавиатура: ArrowDown/Home, schedule пересобран, фокус и выбранный день следуют за днём', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);

    // Выбираем день 2 (Лёгкий) для быстрого добавления/слабых точек.
    fireEvent.click(screen.getByLabelText('День для быстрого добавления: День 2 · Лёгкий'));
    expect(screen.getByLabelText('День для быстрого добавления: День 2 · Лёгкий').getAttribute('aria-pressed')).toBe(
      'true',
    );

    const handle1 = screen.getByRole('button', { name: 'Перетащить день 1' });
    handle1.focus();
    expect(handle1.getAttribute('data-pl-day-drag-index')).toBe('0');
    expect(fireEvent.keyDown(handle1, { key: 'ArrowDown' })).toBe(false);

    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Тяжёлый', 'Средний']);
    expect(next.customWeeks![0].days.map((d) => d.dayOfWeek)).toEqual([2, 0, 4]);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    expect(next.schedule.map((s) => s.dayOfWeek)).toEqual([2, 0, 4, 0]);
    let cards = dayCards(container);
    expect((cards[0].querySelector('input') as HTMLInputElement).value).toBe('Лёгкий');
    let active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить день 2');
    expect(active.getAttribute('data-pl-day-drag-index')).toBe('1');
    expect(cards[1].contains(active)).toBe(true);
    // Выбранный «Лёгкий» переехал на позицию 0 — выбор следует за логическим днём.
    let quickDay = container.querySelector('[data-pl-quick-day="0"]') as HTMLButtonElement;
    expect(quickDay.getAttribute('aria-pressed')).toBe('true');
    expect(quickDay.getAttribute('aria-label')).toBe('День для быстрого добавления: День 1 · Лёгкий');

    // Выбираем день на позиции 1 (Тяжёлый) и двигаем его вниз: выбор следует за перемещаемым днём.
    fireEvent.click(container.querySelector('[data-pl-quick-day="1"]') as HTMLButtonElement);
    expect(fireEvent.keyDown(active, { key: 'ArrowDown' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Средний', 'Тяжёлый']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    quickDay = container.querySelector('[data-pl-quick-day="2"]') as HTMLButtonElement;
    expect(quickDay.getAttribute('aria-pressed')).toBe('true');
    expect(quickDay.getAttribute('aria-label')).toBe('День для быстрого добавления: День 3 · Тяжёлый');
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить день 3');
    expect(active.getAttribute('data-pl-day-drag-index')).toBe('2');

    // Home: день из конца в начало; выбор едет вместе с ним.
    expect(fireEvent.keyDown(active, { key: 'Home' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Тяжёлый', 'Лёгкий', 'Средний']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    cards = dayCards(container);
    expect((cards[0].querySelector('input') as HTMLInputElement).value).toBe('Тяжёлый');
    quickDay = container.querySelector('[data-pl-quick-day="0"]') as HTMLButtonElement;
    expect(quickDay.getAttribute('aria-pressed')).toBe('true');
    expect(quickDay.getAttribute('aria-label')).toBe('День для быстрого добавления: День 1 · Тяжёлый');
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить день 1');
    expect(active.getAttribute('data-pl-day-drag-index')).toBe('0');
  });

  it('DnD: application/x-pl-day-index переносит день и пересобирает schedule; упражнение-MIME игнорируется', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);
    const cards = dayCards(container);
    const handle1 = screen.getByRole('button', { name: 'Перетащить день 1' });
    const dt = makeDataTransfer();
    fireEvent.dragStart(handle1, { dataTransfer: dt });
    expect(dt.getData(MIME.day)).toBe('0:0');
    fireEvent.dragOver(cards[2], { dataTransfer: dt });
    fireEvent.drop(cards[2], { dataTransfer: dt });

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Средний', 'Тяжёлый']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    expect(next.schedule.map((s) => s.dayOfWeek)).toEqual([2, 4, 0, 0]);
    expect(dayCards(container).map((c) => (c.querySelector('input') as HTMLInputElement).value)).toEqual([
      'Лёгкий',
      'Средний',
      'Тяжёлый',
    ]);

    // Вложенный exercise-MIME не двигает дни (и не всплывает к неделе).
    const before = onBody.mock.calls.length;
    fireEvent.drop(dayCards(container)[0], { dataTransfer: makeDataTransfer({ [MIME.exercise]: '0:0:1' }) });
    expect(onBody).toHaveBeenCalledTimes(before);
  });

  it('кнопки «Переместить день N выше/ниже» продолжают работать', () => {
    const onBody = vi.fn();
    render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);
    fireEvent.click(screen.getByLabelText('Переместить день 1 ниже'));
    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Тяжёлый', 'Средний']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
    fireEvent.click(screen.getByLabelText('Переместить день 3 выше'));
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Средний', 'Тяжёлый']);
  });
});

describe('PLEditor: перестановка упражнений', () => {
  it('клавиатура: ArrowDown/End/Home, фокус на ручке, schedule и соседний день не тронуты', () => {
    const initial = exercisesFixture();
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={initial} onBody={onBody} />);
    expandWeek(1);

    const handle1 = screen.getByRole('button', {
      name: 'Перетащить упражнение 1 из 3: Приседания со штангой',
    });
    handle1.focus();
    expect(fireEvent.keyDown(handle1, { key: 'ArrowDown' })).toBe(false);

    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises.map((e) => e.name)).toEqual([
      'Жим лёжа',
      'Приседания со штангой',
      'Становая тяга',
    ]);
    expect(next.customWeeks![0].days[1].exercises.map((e) => e.name)).toEqual(['Подтягивания']);
    expect(next.schedule).toEqual(initial.schedule);
    let day0 = dayCards(container)[0];
    expect(
      within(day0)
        .getAllByRole('button', { name: /^Перетащить упражнение/ })
        .map((el) => el.getAttribute('aria-label')),
    ).toEqual([
      'Перетащить упражнение 1 из 3: Жим лёжа',
      'Перетащить упражнение 2 из 3: Приседания со штангой',
      'Перетащить упражнение 3 из 3: Становая тяга',
    ]);
    let active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить упражнение 2 из 3: Приседания со штангой');
    expect(active.getAttribute('data-pl-exercise-drag-index')).toBe('1');
    expect(day0.contains(active)).toBe(true);

    // End: перемещённое упражнение уходит в конец дня.
    expect(fireEvent.keyDown(active, { key: 'End' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises.map((e) => e.name)).toEqual([
      'Жим лёжа',
      'Становая тяга',
      'Приседания со штангой',
    ]);
    expect(next.schedule).toEqual(initial.schedule);
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить упражнение 3 из 3: Приседания со штангой');
    expect(active.getAttribute('data-pl-exercise-drag-index')).toBe('2');

    // Home: из конца в начало.
    expect(fireEvent.keyDown(active, { key: 'Home' })).toBe(false);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises.map((e) => e.name)).toEqual([
      'Приседания со штангой',
      'Жим лёжа',
      'Становая тяга',
    ]);
    expect(next.schedule).toEqual(initial.schedule);
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить упражнение 1 из 3: Приседания со штангой');
    expect(active.getAttribute('data-pl-exercise-drag-index')).toBe('0');
    expect(dayCards(container)[0].contains(active)).toBe(true);
  });

  it('DnD: application/x-pl-exercise-index меняет порядок; drop не всплывает к дню; чужой день/неделя не двигаются', () => {
    const initial = exercisesFixture();
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={initial} onBody={onBody} />);
    expandWeek(1);

    const day0 = dayCards(container)[0];
    const exCards = Array.from(day0.querySelectorAll<HTMLElement>('.editor-exercise-card'));
    expect(exCards).toHaveLength(3);
    const handle1 = screen.getByRole('button', {
      name: 'Перетащить упражнение 1 из 3: Приседания со штангой',
    });
    const dt = makeDataTransfer();
    fireEvent.dragStart(handle1, { dataTransfer: dt });
    expect(dt.getData(MIME.exercise)).toBe('0:0:0');
    fireEvent.dragOver(exCards[2], { dataTransfer: dt });
    fireEvent.drop(exCards[2], { dataTransfer: dt });

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises.map((e) => e.name)).toEqual([
      'Жим лёжа',
      'Становая тяга',
      'Приседания со штангой',
    ]);
    expect(next.customWeeks![0].days[1].exercises.map((e) => e.name)).toEqual(['Подтягивания']);
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['День 1', 'День 2']);
    expect(next.customWeeks).toHaveLength(1);
    expect(next.schedule).toEqual(initial.schedule);

    // Drop упражнения на карточку дня (exercise-MIME) не всплывает в перенос дня.
    const before = onBody.mock.calls.length;
    const dayAfter = dayCards(container)[0];
    fireEvent.drop(dayAfter, { dataTransfer: makeDataTransfer({ [MIME.exercise]: '0:0:1' }) });
    expect(onBody).toHaveBeenCalledTimes(before);

    // Чужой MIME на карточке упражнения игнорируется.
    const exAfter = dayAfter.querySelectorAll<HTMLElement>('.editor-exercise-card');
    fireEvent.drop(exAfter[0], { dataTransfer: makeDataTransfer({ 'text/plain': '0:0' }) });
    expect(onBody).toHaveBeenCalledTimes(before);

    // Перенос упражнения на карточку упражнения другого дня игнорируется (только внутри дня).
    const dtCross = makeDataTransfer();
    fireEvent.dragStart(screen.getByRole('button', { name: 'Перетащить упражнение 1 из 3: Жим лёжа' }), {
      dataTransfer: dtCross,
    });
    const day1Ex = dayCards(container)[1].querySelector('.editor-exercise-card') as HTMLElement;
    fireEvent.drop(day1Ex, { dataTransfer: dtCross });
    expect(onBody).toHaveBeenCalledTimes(before);
  });

  it('кнопки «Переместить упражнение N выше/ниже» продолжают работать', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={exercisesFixture()} onBody={onBody} />);
    expandWeek(1);
    const day0 = dayCards(container)[0];
    fireEvent.click(within(day0).getByLabelText('Переместить упражнение 1 ниже'));
    let list = (onBody.mock.calls.at(-1)?.[0] as PLProgramBody).customWeeks![0].days[0].exercises;
    expect(list.map((e) => e.name)).toEqual(['Жим лёжа', 'Приседания со штангой', 'Становая тяга']);
    fireEvent.click(within(dayCards(container)[0]).getByLabelText('Переместить упражнение 3 выше'));
    list = (onBody.mock.calls.at(-1)?.[0] as PLProgramBody).customWeeks![0].days[0].exercises;
    expect(list.map((e) => e.name)).toEqual(['Жим лёжа', 'Становая тяга', 'Приседания со штангой']);
  });
});

describe('PLEditor: touch-reorder (long-press 300 мс)', () => {
  it('недели: long-press + движение к другой карточке переносит неделю', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();

    const handle = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    // Центр второй карточки = 130 → перенос 0→1.
    touchLongPressDrag(handle, 20, 130);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks!.map((w) => w.days[0].name)).toEqual(['День Б', 'День А', 'День В']);
    expect(next.customWeeks!.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
  });

  it('движение >8px до long-press отменяет удержание (скролл не переставляет)', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();

    const handle = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    // Сдвиг 20px > 8px до активации — это скролл, удержание сброшено.
    fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: 40 }], cancelable: true });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: 130 }], cancelable: true });
    fireEvent.touchEnd(handle, { changedTouches: [{ clientX: 12, clientY: 130 }], cancelable: true });
    expect(onBody).not.toHaveBeenCalled();
  });

  it('touchAction pan-y: до long-press touchmove не отменяется/не двигает, после armed — preventDefault и перенос', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();
    const handle = screen.getByRole('button', { name: 'Перетащить неделю 1' });

    // До long-press сдвиг >8px — это скролл: событие не отменяется (defaultPrevented=false → true), удержание сброшено.
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: 45 }], cancelable: true })).toBe(true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onBody).not.toHaveBeenCalled();

    // Малое движение до активации тоже не отменяется (скролл/тап не блокируем).
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    expect(fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: 24 }], cancelable: true })).toBe(true);

    // После 300 мс armed: native non-passive listener на корне PL гасит скролл.
    // Событие шлём на карточку (не на ручку) — React onTouchMove там не висит.
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const nativeMove = new Event('touchmove', { bubbles: true, cancelable: true });
    cards[1].dispatchEvent(nativeMove);
    expect(nativeMove.defaultPrevented).toBe(true);

    // Движение после long-press (>8px) не отменяет перенос: preventDefault + перенос на карточку 1.
    expect(fireEvent.touchMove(handle, { touches: [{ clientX: 12, clientY: 130 }], cancelable: true })).toBe(false);
    fireEvent.touchEnd(handle, { changedTouches: [{ clientX: 12, clientY: 130 }], cancelable: true });
    expect(onBody).toHaveBeenCalledTimes(1);
    expect((onBody.mock.calls[0][0] as PLProgramBody).customWeeks!.map((w) => w.days[0].name)).toEqual([
      'День Б',
      'День А',
      'День В',
    ]);
  });

  it('дни: long-press на ручке дня переносит день и пересобирает schedule', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);
    const cards = dayCards(container);
    expect(cards).toHaveLength(3);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();

    const handle = screen.getByRole('button', { name: 'Перетащить день 1' });
    touchLongPressDrag(handle, 20, 130);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['Лёгкий', 'Тяжёлый', 'Средний']);
    expect(next.schedule).toEqual(buildPlSchedule(next.customWeeks!));
  });

  it('упражнения: long-press на ручке упражнения переносит его внутри дня', () => {
    const initial = exercisesFixture();
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={initial} onBody={onBody} />);
    expandWeek(1);
    const day0 = dayCards(container)[0];
    const exCards = Array.from(day0.querySelectorAll<HTMLElement>('.editor-exercise-card'));
    expect(exCards).toHaveLength(3);
    mockRect(exCards[0], 0, 70);
    mockRect(exCards[1], 80, 70);
    mockRect(exCards[2], 160, 70);
    useTouchTimers();

    const handle = screen.getByRole('button', { name: 'Перетащить упражнение 2 из 3: Жим лёжа' });
    // Центр третьей карточки = 160 + 35 = 195 → перенос 1→2.
    touchLongPressDrag(handle, 90, 195);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises.map((e) => e.name)).toEqual([
      'Приседания со штангой',
      'Становая тяга',
      'Жим лёжа',
    ]);
    expect(next.customWeeks![0].days[1].exercises.map((e) => e.name)).toEqual(['Подтягивания']);
    expect(next.schedule).toEqual(initial.schedule);
  });

  it('unmount во время удержания: таймер long-press очищается — нет перестановки/вибрации/ошибок', () => {
    const onBody = vi.fn();
    const vibrate = installVibrateSpy();
    const { container, unmount } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();
    const handle = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(vibrate).not.toHaveBeenCalled();
    expect(onBody).not.toHaveBeenCalled();
  });

  it('сворачивание недели во время удержания дня: таймер очищается, over-подсветка сбрасывается', () => {
    const onBody = vi.fn();
    const vibrate = installVibrateSpy();
    const { container } = render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);
    const cards = dayCards(container);
    mockRect(cards[0], 0, 80);
    mockRect(cards[1], 90, 80);
    mockRect(cards[2], 180, 80);
    useTouchTimers();
    const handle = screen.getByRole('button', { name: 'Перетащить день 1' });
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    // Свернули неделю (смена области) — удержание должно отмениться, а не выстрелить через 300 мс.
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    expect(dayCards(container)).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(vibrate).not.toHaveBeenCalled();
    expect(onBody).not.toHaveBeenCalled();
    expandWeek(1);
    const after = dayCards(container);
    expect(after).toHaveLength(3);
    expect(after.every((c) => c.style.outline === '')).toBe(true);
  });

  it('armed-подсветка упражнения сбрасывается при смене области (сворачивание/раскрытие)', () => {
    const onBody = vi.fn();
    const vibrate = installVibrateSpy();
    const { container } = render(<PlHarness initial={exercisesFixture()} onBody={onBody} />);
    expandWeek(1);
    const exCards = Array.from(container.querySelectorAll<HTMLElement>('.editor-exercise-card'));
    mockRect(exCards[0], 0, 70);
    mockRect(exCards[1], 80, 70);
    mockRect(exCards[2], 160, 70);
    useTouchTimers();
    const handle = screen.getByRole('button', {
      name: 'Перетащить упражнение 1 из 3: Приседания со штангой',
    });
    fireEvent.touchStart(handle, { touches: [{ clientX: 12, clientY: 20 }] });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(exCards[0].style.outline).toContain('2px solid');
    // Свернули и снова раскрыли неделю: scoped-состояние (over) должно сброситься, подсветки нет.
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    expandWeek(1);
    const after = Array.from(container.querySelectorAll<HTMLElement>('.editor-exercise-card'));
    expect(after.every((c) => c.style.outline === '')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(onBody).not.toHaveBeenCalled();
  });
});

describe('PLEditor: reorder — no-op drop, смешанные MIME, фокус при обычных правках', () => {
  it('drop на себя и вне цели — no-op без перестановки и ошибок', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const cards = weekCards(container);
    const weekHandle = screen.getByRole('button', { name: 'Перетащить неделю 1' });
    const dt = makeDataTransfer();
    fireEvent.dragStart(weekHandle, { dataTransfer: dt });
    fireEvent.drop(cards[0], { dataTransfer: dt });
    expect(onBody).not.toHaveBeenCalled();

    // Drop вне цели (body) + dragEnd: без исключений и без перестановки.
    const idle = makeDataTransfer();
    fireEvent.dragStart(weekHandle, { dataTransfer: idle });
    fireEvent.drop(document.body, { dataTransfer: makeDataTransfer() });
    fireEvent.dragEnd(weekHandle);
    expect(onBody).not.toHaveBeenCalled();

    expandWeek(1);
    const dayHandle = screen.getByRole('button', { name: 'Перетащить день 1' });
    const day0 = dayCards(container)[0];
    const dayDt = makeDataTransfer();
    fireEvent.dragStart(dayHandle, { dataTransfer: dayDt });
    fireEvent.drop(day0, { dataTransfer: dayDt });
    expect(onBody).not.toHaveBeenCalled();

    const exHandle = screen.getByRole('button', {
      name: 'Перетащить упражнение 1 из 1: Приседания со штангой',
    });
    const exCard = day0.querySelector('.editor-exercise-card') as HTMLElement;
    const exDt = makeDataTransfer();
    fireEvent.dragStart(exHandle, { dataTransfer: exDt });
    fireEvent.drop(exCard, { dataTransfer: exDt });
    expect(onBody).not.toHaveBeenCalled();
  });

  it('смешанные MIME на карточках дня/упражнения/недели игнорируются (guard вложенности)', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={exercisesFixture()} onBody={onBody} />);
    expandWeek(1);
    const weekCard = weekCards(container)[0];
    const day0 = dayCards(container)[0];
    const exCards = Array.from(day0.querySelectorAll<HTMLElement>('.editor-exercise-card'));

    const drops: Array<[HTMLElement, Record<string, string>]> = [
      [day0, { [MIME.day]: '0:0', [MIME.exercise]: '0:0:1' }],
      [day0, { [MIME.day]: '0:1', [MIME.week]: '0' }],
      [exCards[1], { [MIME.exercise]: '0:0:0', [MIME.day]: '0:0' }],
      [exCards[1], { [MIME.exercise]: '0:0:0', [MIME.week]: '0' }],
      [weekCard, { [MIME.week]: '0', [MIME.day]: '0:0' }],
      [weekCard, { [MIME.week]: '0', [MIME.exercise]: '0:0:0' }],
    ];
    for (const [target, payload] of drops) {
      const dt = makeDataTransfer(payload);
      fireEvent.dragOver(target, { dataTransfer: dt });
      fireEvent.drop(target, { dataTransfer: dt });
    }
    expect(onBody).not.toHaveBeenCalled();
  });

  it('битый payload индексов (пустой сегмент, нечисловой, нецелый) игнорируется без перестановки и ошибок', () => {
    const onBody = vi.fn();

    const weeks = render(<PlHarness initial={weeksFixture()} onBody={onBody} />);
    const weekTarget = weekCards(weeks.container)[2];
    for (const raw of ['1:', ':1', 'a:b:c', '-1', '1.5', '0x1', ' 1', '1 ']) {
      const dt = makeDataTransfer({ [MIME.week]: raw, 'text/plain': raw });
      fireEvent.dragOver(weekTarget, { dataTransfer: dt });
      fireEvent.drop(weekTarget, { dataTransfer: dt });
    }
    expect(onBody).not.toHaveBeenCalled();
    weeks.unmount();

    const days = render(<PlHarness initial={daysFixture()} onBody={onBody} />);
    expandWeek(1);
    const dayTarget = dayCards(days.container)[2];
    for (const raw of ['0:', ':0', 'a:b', '0:1.5', '0: 1', '0x0:0', '0:0 ']) {
      const dt = makeDataTransfer({ [MIME.day]: raw, 'text/plain': raw });
      fireEvent.dragOver(dayTarget, { dataTransfer: dt });
      fireEvent.drop(dayTarget, { dataTransfer: dt });
    }
    expect(onBody).not.toHaveBeenCalled();
    days.unmount();

    const exercises = render(<PlHarness initial={exercisesFixture()} onBody={onBody} />);
    expandWeek(1);
    const exTarget = dayCards(exercises.container)[0].querySelectorAll<HTMLElement>('.editor-exercise-card')[2];
    for (const raw of ['0:0:', ':0:0', 'a:b:c', '1:2', '1:', '0:0:1.5', '0: 0: 0', '0x0:0:0', '0:0:0 ']) {
      const dt = makeDataTransfer({ [MIME.exercise]: raw, 'text/plain': raw });
      fireEvent.dragOver(exTarget, { dataTransfer: dt });
      fireEvent.drop(exTarget, { dataTransfer: dt });
    }
    expect(onBody).not.toHaveBeenCalled();
  });

  it('обычная правка после keyboard-move не перехватывает фокус', () => {
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={exercisesFixture()} onBody={onBody} />);
    expandWeek(1);
    const handle = screen.getByRole('button', {
      name: 'Перетащить упражнение 1 из 3: Приседания со штангой',
    });
    handle.focus();
    expect(fireEvent.keyDown(handle, { key: 'ArrowDown' })).toBe(false);
    let active = document.activeElement as HTMLElement;
    expect(active.getAttribute('data-pl-exercise-drag-index')).toBe('1');

    // Правка названия дня: фокус остаётся на поле ввода, эффект не тянет его на ручку.
    const nameInput = screen.getAllByPlaceholderText('Название дня')[0] as HTMLInputElement;
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: 'Тяжёлый день' } });
    expect(document.activeElement).toBe(nameInput);
    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].name).toBe('Тяжёлый день');

    // Правка без перевода фокуса: фокус на ручке после keyboard-move не перехватывается.
    const movedHandle = container.querySelector<HTMLElement>('[data-pl-exercise-drag-index="1"]') as HTMLElement;
    movedHandle.focus();
    const dayName = screen.getAllByPlaceholderText('Название дня')[0] as HTMLInputElement;
    fireEvent.change(dayName, { target: { value: 'День A' } });
    expect(document.activeElement).toBe(movedHandle);
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].name).toBe('День A');
  });
});

describe('PLEditor: a11y и APK-safe разметка ручек перестановки', () => {
  it('role=button, tabIndex=0, 44×44, aria-label, draggable и data-* у недель/дней/упражнений; нет select/checkbox', () => {
    const { container } = render(<PlHarness initial={exercisesFixture()} />);
    expandWeek(1);

    const handles = [
      screen.getByRole('button', { name: 'Перетащить неделю 1' }),
      screen.getByRole('button', { name: 'Перетащить день 1' }),
      screen.getByRole('button', { name: 'Перетащить упражнение 1 из 3: Приседания со штангой' }),
    ];
    for (const handle of handles) {
      expect(handle.getAttribute('tabindex')).toBe('0');
      expect(handle.getAttribute('draggable')).toBe('true');
      expect(handle.style.minWidth).toBe('44px');
      expect(handle.style.minHeight).toBe('44px');
      expect(handle.style.display).toBe('inline-flex');
      expect(handle.style.alignItems).toBe('center');
      expect(handle.style.justifyContent).toBe('center');
      expect(handle.getAttribute('title')).toContain('↑/↓');
    }
    expect(handles[0].getAttribute('data-pl-week-drag-index')).toBe('0');
    expect(handles[1].getAttribute('data-pl-day-drag-index')).toBe('0');
    expect(handles[2].getAttribute('data-pl-exercise-drag-index')).toBe('0');
    // День недели-ручки — без вложенных нативных контролов.
    expect(handles.every((handle) => handle.querySelector('select, input[type="checkbox"]') === null)).toBe(true);
    expect(container.querySelectorAll('select, input[type="checkbox"]')).toHaveLength(0);
    // Старые кнопки ↑/↓ остаются как single-pointer/мобильный fallback.
    expect(screen.getByLabelText('Переместить день 1 выше')).toBeTruthy();
    expect(within(dayCards(container)[0]).getByLabelText('Переместить упражнение 1 выше')).toBeTruthy();
  });

  it('исходник: PL-ручки с touchAction pan-y и native non-passive touchmove; BB-ручка недели остаётся none', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx', 'utf8');
    const markers = [
      'aria-label={`Перетащить неделю ${wi + 1}`}',
      'aria-label={`Перетащить день ${di + 1}`}',
      "aria-label={`Перетащить упражнение ${ei + 1} из ${d.exercises.length}: ${ex.name || 'Упражнение'}`}",
    ];
    for (const marker of markers) {
      const at = src.indexOf(marker);
      expect(at, marker).toBeGreaterThan(-1);
      const block = src.slice(at, src.indexOf('☰', at));
      expect(block, marker).toContain("touchAction: 'pan-y'");
      expect(block, marker).not.toContain("touchAction: 'none'");
    }
    // После armed скролл гасит non-passive native listener (React onTouchMove пассивен).
    expect(src).toContain("addEventListener('touchmove', onNativeTouchMove, { passive: false })");
    // BB-ручка недели не тронута: touchAction none (его проверяет touch-reorder-a11y).
    const bbAt = src.indexOf('aria-label={`Перетащить неделю ${w.week}`}');
    expect(bbAt).toBeGreaterThan(-1);
    expect(src.slice(bbAt, src.indexOf('☰', bbAt))).toContain("touchAction: 'none'");
  });
});
