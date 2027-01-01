/**
 * desktop-journal-workspace.test.tsx — desktop-раскладка «Журнала» (W5-42):
 * список записей атлета + инспектор/добавление, сводка движка, фильтр kind,
 * удаление с подтверждением, виртуализация >120 записей, классический вид,
 * экспорт CSV (desktop-мост и браузерный fallback) и RU/EN-хром.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  COACH_STORE_KEY,
  addCoachAthlete,
  emptyCoachState,
  serializeCoachState,
  setCoachEnabled,
} from '../../engines/coach/coach-mode.engine';
import {
  COACH_LOG_CSV_HEADER,
  COACH_LOG_KEY,
  addCoachLogEntry,
  emptyCoachLog,
  readCoachLog,
  removeCoachLogEntry,
  serializeCoachLog,
} from '../../engines/coach/coach-athlete-log.engine';

const bridge = vi.hoisted(() => ({
  desktopSaveTextFile: vi.fn(),
}));

vi.mock('../../core/desktop-bridge', () => ({
  desktopSaveTextFile: bridge.desktopSaveTextFile,
}));

import { DesktopJournalWorkspace, type DesktopJournalWorkspaceProps } from '../desktop/screens/DesktopJournalWorkspace';

const CYRILLIC = /[А-Яа-яЁё]/;
const NOW = '2026-11-01T10:00:00.000Z';

type SeedAthlete = { id: string; name: string };
type SeedEntry = {
  id: string;
  athleteId?: string;
  date: string;
  kind?: 'lift' | 'bodyweight';
  exercise?: string;
  sets?: number;
  reps?: number;
  weightKg?: number | null;
  rpe?: number | null;
  note?: string;
  now?: string;
};

function writeAthletes(rows: SeedAthlete[] = [{ id: 'a1', name: 'Иван' }]) {
  let state = setCoachEnabled(emptyCoachState(), true);
  for (const row of rows) {
    state = addCoachAthlete(state, { name: row.name }, { id: row.id, now: NOW }).state;
  }
  localStorage.setItem(COACH_STORE_KEY, serializeCoachState(state));
  return state;
}

function writeLog(rows: SeedEntry[]) {
  let log = emptyCoachLog();
  for (const row of rows) {
    const { id, now, ...input } = row;
    const result = addCoachLogEntry(log, { athleteId: 'a1', ...input }, { id, now: now ?? NOW });
    if (result.error) throw new Error(`seed failed for ${id}: ${result.error}`);
    log = result.store;
  }
  localStorage.setItem(COACH_LOG_KEY, serializeCoachLog(log));
  return log;
}

const day = (daysAgo: number): string => shiftIsoDate(localIsoDate(), -daysAgo);
const fmtRuDate = (iso: string): string => {
  const [year, month, date] = iso.split('-');
  return `${date}.${month}.${year.slice(2)}`;
};
const $ = (container: HTMLElement, selector: string): HTMLElement => {
  const node = container.querySelector(selector);
  if (!node) throw new Error(`Missing element: ${selector}`);
  return node as HTMLElement;
};
const field = (container: HTMLElement, name: string): HTMLInputElement =>
  $(container, `[data-journal-field="${name}"]`) as HTMLInputElement;
const setField = (container: HTMLElement, name: string, value: string) =>
  fireEvent.change(field(container, name), { target: { value } });
const optionIds = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll('[data-journal="entry"]')).map(
    (node) => node.getAttribute('data-entry-id') ?? '',
  );
const flat = (node: HTMLElement | null): string =>
  (node?.textContent ?? '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const expectedCsv = (): string =>
  [
    COACH_LOG_CSV_HEADER.join(','),
    [day(2), 'Иван', 'Жим', 80, 5, '', '', ''].join(','),
    [day(0), 'Иван', '', '', '', '', 82, ''].join(','),
  ].join('\r\n') + '\r\n';
const renderJournal = (props: Partial<Omit<DesktopJournalWorkspaceProps, 'children'>> = {}) =>
  render(
    <DesktopJournalWorkspace {...props}>
      <span data-testid="legacy-default" />
    </DesktopJournalWorkspace>,
  );

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
  bridge.desktopSaveTextFile.mockReset();
  bridge.desktopSaveTextFile.mockResolvedValue({ saved: false, error: 'desktop-bridge-unavailable' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setLocale('ru');
  localStorage.clear();
});

describe('DesktopJournalWorkspace — пустое состояние и классический вид', () => {
  it('1. без атлетов показывает пустое состояние, ведёт в Режим тренера и не монтирует children до переключения', () => {
    const onOpenRoute = vi.fn();
    const onBackHub = vi.fn();
    const { container, getByTestId, queryByTestId } = render(
      <DesktopJournalWorkspace
        onBackHub={onBackHub}
        onOpenRoute={onOpenRoute}
        actions={<button type="button">Action</button>}
      >
        <p data-testid="legacy">legacy-body</p>
      </DesktopJournalWorkspace>,
    );

    expect(container.querySelector('[data-desktop-shell="journal"]')).not.toBeNull();
    expect(screen.getByRole('toolbar', { name: 'Журнал — панель экрана' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /К обзору/ }));
    expect(onBackHub).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Action');

    const empty = $(container, '[data-journal="no-athletes"]');
    expect(flat(empty)).toContain(
      'В режиме тренера пока нет атлетов. Добавьте карточку в «Режим тренера» — журнал ведётся по атлетам, а не «в воздух».',
    );
    expect(container.querySelector('[data-journal="form"]')).toBeNull();
    expect(queryByTestId('legacy')).toBeNull();

    fireEvent.click($(container, '[data-journal="open-coach"]'));
    expect(onOpenRoute).toHaveBeenCalledTimes(1);
    expect(onOpenRoute).toHaveBeenCalledWith({ tab: 'coach', subTab: null });

    const toggle = $(container, '[data-desktop-classic-toggle]');
    expect(toggle.textContent).toBe('Классический вид');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(getByTestId('legacy')).toBeInTheDocument();
    expect(container.querySelector('[data-journal="classic"]')).not.toBeNull();
    expect(container.querySelector('[data-journal="no-athletes"]')).toBeNull();
    expect($(container, '[data-desktop-classic-toggle]').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(queryByTestId('legacy')).toBeNull();
    expect(container.querySelector('[data-journal="no-athletes"]')).not.toBeNull();
  });

  it('2. с атлетами нативная раскладка не монтирует children, классический вид показывает их и возвращает обратно', () => {
    writeAthletes();
    const { container, getByTestId, queryByTestId } = render(
      <DesktopJournalWorkspace>
        <p data-testid="legacy">legacy-body</p>
      </DesktopJournalWorkspace>,
    );

    expect(container.querySelector('[data-journal="root"]')).not.toBeNull();
    expect(queryByTestId('legacy')).toBeNull();
    expect(container.querySelector('.d-journal')).not.toBeNull();

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(getByTestId('legacy')).toBeInTheDocument();
    expect(container.querySelector('[data-journal="classic"]')).not.toBeNull();
    expect(container.querySelector('[data-journal="form"]')).toBeNull();
    expect($(container, '[data-desktop-classic-toggle]').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(queryByTestId('legacy')).toBeNull();
    expect(container.querySelector('[data-journal="root"]')).not.toBeNull();
    expect(container.querySelector('[data-journal="form"]')).not.toBeNull();
  });
});

describe('DesktopJournalWorkspace — список, сводка и инспектор', () => {
  it('3. сортирует записи по дате desc, считает сводку движка и открывает выбранную запись в инспекторе', () => {
    writeAthletes([
      { id: 'a1', name: 'Иван' },
      { id: 'a2', name: 'Пётр' },
    ]);
    writeLog([
      { id: 'l-old', date: day(10), exercise: 'Присед', sets: 5, reps: 5, weightKg: 100, rpe: 8, note: 'старая' },
      { id: 'b-old', date: day(5), kind: 'bodyweight', weightKg: 84 },
      { id: 'l-new', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'b-new', date: day(0), kind: 'bodyweight', weightKg: 82, note: 'утро' },
      { id: 'old-out', date: day(40), exercise: 'Присед', sets: 1, reps: 1, weightKg: 60 },
      { id: 'a2-only', athleteId: 'a2', date: day(1), exercise: 'Тяга', sets: 3, reps: 5, weightKg: 150 },
    ]);

    const { container } = renderJournal();

    expect(optionIds(container)).toEqual(['b-new', 'l-new', 'b-old', 'l-old', 'old-out']);
    const lNewRow = $(container, '[data-entry-id="l-new"]');
    expect(flat(lNewRow)).toContain('Жим');
    expect(flat(lNewRow)).toContain('3×5');
    expect(flat(lNewRow)).toContain('80 кг');
    expect(flat(lNewRow)).toContain(fmtRuDate(day(2)));
    expect(flat($(container, '[data-entry-id="l-old"]'))).toContain('RPE 8');
    const bNewRow = $(container, '[data-entry-id="b-new"]');
    expect(flat(bNewRow)).toContain('Вес тела');
    expect(flat(bNewRow)).toContain('82 кг');

    expect(flat($(container, '[data-kpi="entries"] .d-kpi2-value'))).toBe('5');
    expect(flat($(container, '[data-kpi="entries"]'))).toContain('силовые: 3 · вес тела: 2');
    const tonnageCard = flat($(container, '[data-kpi="tonnage"]'));
    expect(tonnageCard).toContain('3 700');
    expect(tonnageCard).toContain('кг');
    expect(tonnageCard).not.toContain('3 760');
    const weightCard = flat($(container, '[data-kpi="weight"]'));
    expect(weightCard).toMatch(/82\s*кг/);
    expect(weightCard).toContain('-2');
    const bestCard = flat($(container, '[data-kpi="best"]'));
    expect(bestCard).toContain('Жим');
    expect(bestCard).toMatch(/80\s*кг/);
    expect(bestCard).toContain('× 5');
    expect(bestCard).toContain('не расчётный максимум');

    const exercises = Array.from(container.querySelectorAll('datalist[data-journal="exercise-list"] option')).map(
      (node) => node.getAttribute('value'),
    );
    expect(exercises).toEqual(expect.arrayContaining(['Жим', 'Присед']));
    expect(exercises).not.toContain('Тяга');
    expect(field(container, 'exercise').getAttribute('list')).toBe(
      container.querySelector('datalist[data-journal="exercise-list"]')?.id,
    );

    expect(container.querySelector('[data-journal="details"]')).toBeNull();
    expect($(container, '[data-journal="select-hint"]')).not.toBeNull();

    fireEvent.click($(container, '[data-entry-id="l-old"]'));
    expect($(container, '[data-entry-id="l-old"]').getAttribute('aria-selected')).toBe('true');
    expect($(container, '[data-entry-id="l-new"]').getAttribute('aria-selected')).toBe('false');
    const inspector = $(container, '[data-journal="inspector"]');
    expect(inspector.getAttribute('data-journal-selected')).toBe('l-old');
    const details = flat($(container, '[data-journal="details"]'));
    expect(details).toContain('Присед');
    expect(details).toContain('5×5');
    expect(details).toContain('100 кг');
    expect(details).toContain('RPE');
    expect(details).toContain('8');
    expect(details).toContain('старая');
  });

  it('4. клавиатура listbox: ↑↓ / Home / End / Enter выбирают запись и переносят фокус', () => {
    writeAthletes();
    writeLog([
      { id: 'l1', date: day(3), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'l3', date: day(1), exercise: 'Тяга', sets: 3, reps: 5, weightKg: 150 },
    ]);
    const { container } = renderJournal();
    const list = $(container, '[data-journal="list"]');

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(optionIds(container)).toEqual(['l3', 'l2', 'l1']);
    expect($(container, '[data-entry-id="l3"]').getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Тяга');
    expect(document.activeElement?.getAttribute('data-entry-id')).toBe('l3');

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' });
    expect($(container, '[data-entry-id="l2"]').getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Жим');
    expect(document.activeElement?.getAttribute('data-entry-id')).toBe('l2');

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect($(container, '[data-entry-id="l1"]').getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Присед');
    expect(document.activeElement?.getAttribute('data-entry-id')).toBe('l1');

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect($(container, '[data-entry-id="l3"]').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement?.getAttribute('data-entry-id')).toBe('l3');

    fireEvent.keyDown($(container, '[data-entry-id="l2"]'), { key: 'ArrowUp' });
    expect($(container, '[data-entry-id="l3"]').getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Тяга');

    fireEvent.keyDown($(container, '[data-entry-id="l2"]'), { key: 'Enter' });
    expect($(container, '[data-entry-id="l2"]').getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Жим');
  });
});

describe('DesktopJournalWorkspace — добавление, валидация и удаление', () => {
  it('5. форма подхода: дата по умолчанию сегодня, datalist, валидация, сохранение в localStorage и выбор новой записи', () => {
    writeAthletes();
    const { container } = renderJournal();
    const exportBtn = $(container, '[data-journal="export-csv"]') as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(true);
    expect(field(container, 'date').type).toBe('date');
    expect(field(container, 'date').value).toBe(localIsoDate());

    fireEvent.click($(container, '[data-journal="add"]'));
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('Укажите упражнение');
    expect(readCoachLog(localStorage).items).toHaveLength(0);
    expect(localStorage.getItem(COACH_LOG_KEY)).toBeNull();

    setField(container, 'exercise', 'Становая');
    setField(container, 'sets', '3');
    setField(container, 'reps', '5');
    setField(container, 'weight', '140');
    setField(container, 'rpe', '8.5');
    setField(container, 'note', 'легко');
    fireEvent.click($(container, '[data-journal="add"]'));

    expect(container.querySelector('[data-journal="form-error"]')).toBeNull();
    expect(optionIds(container)).toEqual([expect.any(String)]);
    const row = $(container, '[data-journal="entry"]');
    expect(flat(row)).toContain('Становая');
    expect(flat(row)).toContain('3×5');
    expect(flat(row)).toContain('140 кг');
    expect(flat(row)).toContain('RPE 8.5');
    expect(row.getAttribute('aria-selected')).toBe('true');
    expect(flat($(container, '[data-journal="status"]'))).toBe('Запись добавлена.');
    expect(flat($(container, '[data-journal="details"]'))).toContain('Становая');
    expect(exportBtn.disabled).toBe(false);

    const saved = readCoachLog(localStorage);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({
      athleteId: 'a1',
      date: localIsoDate(),
      kind: 'lift',
      exercise: 'Становая',
      sets: 3,
      reps: 5,
      weightKg: 140,
      rpe: 8.5,
      note: 'легко',
    });
    expect($(container, '[data-journal="inspector"]').getAttribute('data-journal-selected')).toBe(saved.items[0].id);
    expect(row.getAttribute('data-entry-id')).toBe(saved.items[0].id);
    expect(localStorage.getItem(COACH_LOG_KEY)).not.toBeNull();
    // Черновик после сохранения очищен (кроме упражнения/схемы), выбранная запись — новая.
    expect(field(container, 'weight').value).toBe('');
    expect(field(container, 'rpe').value).toBe('');
    expect(field(container, 'note').value).toBe('');
    expect(field(container, 'exercise').value).toBe('Становая');
  });

  it('6. невалидные данные дают честную ошибку движка и ничего не пишут в localStorage', () => {
    writeAthletes();
    const { container } = renderJournal();
    const addBtn = $(container, '[data-journal="add"]');

    setField(container, 'exercise', 'Жим');
    setField(container, 'sets', '0');
    setField(container, 'reps', '5');
    setField(container, 'weight', '80');
    fireEvent.click(addBtn);
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('Подходов');
    expect(readCoachLog(localStorage).items).toHaveLength(0);

    setField(container, 'sets', '3');
    setField(container, 'reps', '101');
    setField(container, 'rpe', '8');
    fireEvent.click(addBtn);
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('Повторов');
    expect(readCoachLog(localStorage).items).toHaveLength(0);

    setField(container, 'reps', '5');
    setField(container, 'weight', 'abc');
    fireEvent.click(addBtn);
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('Вес');
    expect(readCoachLog(localStorage).items).toHaveLength(0);

    setField(container, 'weight', '80');
    setField(container, 'rpe', '11');
    fireEvent.click(addBtn);
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('RPE');
    expect(optionIds(container)).toHaveLength(0);
    expect(localStorage.getItem(COACH_LOG_KEY)).toBeNull();
  });

  it('7. вес тела: другое поле веса, без веса — ошибка, с весом — сохраняется и показывается', () => {
    writeAthletes();
    const { container } = renderJournal();
    const addBtn = $(container, '[data-journal="add"]');
    fireEvent.click($(container, '[data-journal-kind="bodyweight"]'));
    expect($(container, '[data-journal-kind="bodyweight"]').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-journal-field="exercise"]')).toBeNull();

    fireEvent.click(addBtn);
    expect(flat($(container, '[data-journal="form-error"]'))).toContain('Вес');
    expect(readCoachLog(localStorage).items).toHaveLength(0);

    setField(container, 'weight', '82.5');
    setField(container, 'note', 'утро');
    fireEvent.click(addBtn);
    expect(container.querySelector('[data-journal="form-error"]')).toBeNull();
    const saved = readCoachLog(localStorage);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({
      athleteId: 'a1',
      date: localIsoDate(),
      kind: 'bodyweight',
      exercise: '',
      sets: 0,
      reps: 0,
      weightKg: 82.5,
      rpe: null,
      note: 'утро',
    });
    const row = $(container, '[data-journal="entry"]');
    expect(row.getAttribute('data-kind')).toBe('bodyweight');
    expect(flat(row)).toContain('Вес тела');
    expect(flat(row)).toContain('82,5 кг');
    const details = flat($(container, '[data-journal="details"]'));
    expect(details).toContain('Вес тела');
    expect(details).toContain('82,5 кг');
    expect(details).toContain('утро');
  });

  it('8. удаление записи требует подтверждения, отмена сохраняет, подтверждение удаляет из стора и localStorage', () => {
    writeAthletes();
    writeLog([
      { id: 'l1', date: day(2), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', date: day(1), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
    ]);
    const { container } = renderJournal();
    fireEvent.click($(container, '[data-entry-id="l1"]'));
    expect($(container, '[data-journal="details"]')).not.toBeNull();

    fireEvent.click($(container, '[data-journal="delete"]'));
    expect(optionIds(container)).toEqual(['l2', 'l1']);
    expect(readCoachLog(localStorage).items).toHaveLength(2);
    expect(container.querySelector('[data-journal="delete-confirm"]')).not.toBeNull();

    fireEvent.click($(container, '[data-journal="cancel-delete"]'));
    expect(container.querySelector('[data-journal="delete-confirm"]')).toBeNull();
    expect(optionIds(container)).toEqual(['l2', 'l1']);

    fireEvent.click($(container, '[data-journal="delete"]'));
    fireEvent.click($(container, '[data-journal="confirm-delete"]'));
    expect(optionIds(container)).toEqual(['l2']);
    expect(readCoachLog(localStorage).items.map((item) => item.id)).toEqual(['l2']);
    expect(container.querySelector('[data-journal="details"]')).toBeNull();
    expect($(container, '[data-journal="select-hint"]')).not.toBeNull();
    expect(flat($(container, '[data-journal="status"]'))).toBe('Запись удалена.');
  });
});

describe('DesktopJournalWorkspace — фильтр, атлеты, виртуализация', () => {
  it('9. фильтр kind (все/силовые/вес тела): скрывает чужие записи, снимает скрытый выбор, вкладки ходят стрелками', () => {
    writeAthletes();
    writeLog([
      { id: 'l1', date: day(3), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'b1', date: day(1), kind: 'bodyweight', weightKg: 82 },
    ]);
    const { container } = renderJournal();
    expect(optionIds(container)).toEqual(['b1', 'l2', 'l1']);

    fireEvent.click($(container, '[data-entry-id="b1"]'));
    expect($(container, '[data-journal="details"]')).not.toBeNull();

    const allTab = $(container, '[data-journal-filter="all"]');
    const liftTab = $(container, '[data-journal-filter="lift"]');
    const bwTab = $(container, '[data-journal-filter="bodyweight"]');
    fireEvent.click(liftTab);
    expect(optionIds(container)).toEqual(['l2', 'l1']);
    expect(liftTab.getAttribute('aria-selected')).toBe('true');
    expect(allTab.getAttribute('aria-selected')).toBe('false');
    expect(container.querySelector('[data-journal="details"]')).toBeNull();

    fireEvent.click(bwTab);
    expect(optionIds(container)).toEqual(['b1']);

    fireEvent.click(allTab);
    expect(optionIds(container)).toEqual(['b1', 'l2', 'l1']);

    allTab.focus();
    fireEvent.keyDown(allTab, { key: 'ArrowRight' });
    expect(liftTab.getAttribute('aria-selected')).toBe('true');
    expect(optionIds(container)).toEqual(['l2', 'l1']);
    expect(document.activeElement).toBe(liftTab);
  });

  it('10. переключение атлета и стартовый выбор по subTab=athlete:<id>, невалидный subTab → первый', () => {
    writeAthletes([
      { id: 'a1', name: 'Иван' },
      { id: 'a2', name: 'Пётр' },
    ]);
    writeLog([
      { id: 'l1', athleteId: 'a1', date: day(2), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', athleteId: 'a2', date: day(1), exercise: 'Тяга', sets: 3, reps: 5, weightKg: 150 },
    ]);

    const first = renderJournal();
    expect($(first.container, '[data-journal-athlete="a1"]').getAttribute('aria-pressed')).toBe('true');
    expect(optionIds(first.container)).toEqual(['l1']);
    setField(first.container, 'exercise', 'Черновик');
    fireEvent.click($(first.container, '[data-journal-athlete="a2"]'));
    expect($(first.container, '[data-journal-athlete="a2"]').getAttribute('aria-pressed')).toBe('true');
    expect($(first.container, '[data-journal-athlete="a1"]').getAttribute('aria-pressed')).toBe('false');
    expect(optionIds(first.container)).toEqual(['l2']);
    expect($(first.container, '[data-journal="select-hint"]')).not.toBeNull();
    expect(field(first.container, 'exercise').value).toBe('');
    first.unmount();

    const second = render(
      <DesktopJournalWorkspace subTab="athlete:a2">
        <span>legacy</span>
      </DesktopJournalWorkspace>,
    );
    expect($(second.container, '[data-journal-athlete="a2"]').getAttribute('aria-pressed')).toBe('true');
    expect(optionIds(second.container)).toEqual(['l2']);
    second.unmount();

    const third = render(
      <DesktopJournalWorkspace subTab="athlete:missing">
        <span>legacy</span>
      </DesktopJournalWorkspace>,
    );
    expect($(third.container, '[data-journal-athlete="a1"]').getAttribute('aria-pressed')).toBe('true');
    expect(optionIds(third.container)).toEqual(['l1']);
  });

  it('11. >120 записей: включается окно виртуализации, рендерится часть строк, прокрутка сдвигает окно', () => {
    writeAthletes();
    const rows: SeedEntry[] = Array.from({ length: 130 }, (_, index) => ({
      id: `v${String(index + 1).padStart(3, '0')}`,
      date: localIsoDate(),
      exercise: 'Присед',
      sets: 3,
      reps: 5,
      weightKg: 100,
    }));
    writeLog(rows);
    const { container } = renderJournal();
    const list = $(container, '[data-journal="list"]');
    expect(list.getAttribute('data-journal-total')).toBe('130');
    expect(list.getAttribute('data-journal-virtualized')).toBe('true');
    const initial = optionIds(container);
    expect(initial.length).toBeGreaterThan(0);
    expect(initial.length).toBeLessThan(40);
    expect(initial.length).toBeLessThan(130);
    expect(container.querySelectorAll('.d-journal-spacer').length).toBeGreaterThan(0);

    list.scrollTop = 64 * 100;
    fireEvent.scroll(list);
    const afterScroll = optionIds(container);
    expect(afterScroll.length).toBeLessThan(40);
    expect(afterScroll[0]).not.toBe(initial[0]);

    list.scrollTop = 64 * 200;
    fireEvent.scroll(list);
    expect(optionIds(container)).toContain('v130');
  });
});

describe('DesktopJournalWorkspace — CSV-экспорт', () => {
  it('12. CSV через desktop-мост: buildCoachLogCsv + имя с датой + статус', async () => {
    writeAthletes();
    writeLog([
      { id: 'l1', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'b1', date: day(0), kind: 'bodyweight', weightKg: 82 },
    ]);
    bridge.desktopSaveTextFile.mockResolvedValue({ saved: true, path: 'C:/out/coach-log.csv' });
    const { container } = renderJournal();

    fireEvent.click($(container, '[data-journal="export-csv"]'));
    await waitFor(() => expect(bridge.desktopSaveTextFile).toHaveBeenCalledTimes(1));
    const [name, csv] = bridge.desktopSaveTextFile.mock.calls[0] as [string, string];
    expect(name).toBe(`coach-log-${localIsoDate()}.csv`);
    expect(csv).toBe(expectedCsv());
    await waitFor(() => expect(flat($(container, '[data-journal="status"]'))).toBe('Журнал экспортирован в CSV.'));
    expect($(container, '[data-journal="export-csv"]').textContent).toBe('Экспорт CSV');
  });

  it('13. fallback без desktop-моста: URL.createObjectURL + a.download + клик с тем же CSV и именем', async () => {
    writeAthletes();
    writeLog([
      { id: 'l1', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'b1', date: day(0), kind: 'bodyweight', weightKg: 82 },
    ]);
    bridge.desktopSaveTextFile.mockResolvedValue({ saved: false, error: 'desktop-bridge-unavailable' });
    let capturedBlob: Blob | null = null;
    let downloadedName = '';
    vi.spyOn(URL, 'createObjectURL').mockImplementation((value: Blob | MediaSource) => {
      capturedBlob = value as Blob;
      return 'blob:journal-csv';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });

    const { container } = renderJournal();
    fireEvent.click($(container, '[data-journal="export-csv"]'));
    await waitFor(() => expect(downloadedName).not.toBe(''));
    expect(downloadedName).toBe(`coach-log-${localIsoDate()}.csv`);
    expect(capturedBlob).not.toBeNull();
    const blob = capturedBlob as unknown as Blob;
    expect(blob.type).toBe('text/csv;charset=utf-8');
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(text).toBe(expectedCsv());
    await waitFor(() => expect(flat($(container, '[data-journal="status"]'))).toBe('Журнал экспортирован в CSV.'));
  });
});

describe('DesktopJournalWorkspace — EN-локаль', () => {
  it('14. EN-хром, подписи, aria-label/placeholder/title без кириллицы; выбор записи открывает EN-инспектор', () => {
    setLocale('en');
    writeAthletes([{ id: 'a1', name: 'Alex' }]);
    writeLog([
      { id: 'l1', date: day(1), exercise: 'Squat', sets: 3, reps: 5, weightKg: 100, rpe: 8, note: 'easy' },
      { id: 'b1', date: day(0), kind: 'bodyweight', weightKg: 82.5 },
    ]);
    const { container } = renderJournal();

    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Journal');
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
    const attributes = Array.from(container.querySelectorAll('[aria-label], [title], [placeholder]')) as HTMLElement[];
    for (const node of attributes) {
      for (const attr of ['aria-label', 'title', 'placeholder']) {
        const value = node.getAttribute(attr);
        if (value) expect(CYRILLIC.test(value), `${attr}=${value}`).toBe(false);
      }
    }
    const text = flat(container);
    expect(text).toContain('Export CSV');
    expect(text).toContain('Entries');
    expect(text).toContain('Tonnage 30 d');
    expect(text).toContain('Best set');
    expect(text).toContain('Classic view');
    expect(text).toContain('New entry');
    expect(text).toContain('Squat');
    expect(text).toContain('3×5');
    expect(text).toContain('100 kg');

    fireEvent.click($(container, '[data-entry-id="l1"]'));
    const details = flat($(container, '[data-journal="details"]'));
    expect(details).toContain('Squat');
    expect(details).toContain('100 kg');
    expect(details).toContain('easy');
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);

    fireEvent.click($(container, '[data-journal-kind="bodyweight"]'));
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
  });

  it('15. EN-пустое состояние без кириллицы и с кнопкой Coach mode', () => {
    setLocale('en');
    const onOpenRoute = vi.fn();
    const { container } = renderJournal({ onOpenRoute });
    const empty = flat($(container, '[data-journal="no-athletes"]'));
    expect(empty).toContain(
      'No athletes in Coach mode yet. Add a card in “Coach mode” — the log is kept per athlete, not in the void.',
    );
    expect(empty).toContain('Open Coach mode');
    expect(CYRILLIC.test(container.textContent ?? '')).toBe(false);
    expect($(container, '[data-desktop-classic-toggle]').textContent).toBe('Classic view');
    fireEvent.click($(container, '[data-journal="open-coach"]'));
    expect(onOpenRoute).toHaveBeenCalledWith({ tab: 'coach', subTab: null });
  });
});

describe('DesktopJournalWorkspace — живое обновление', () => {
  it('16. focus/storage перечитывают журнал, не затирая черновик формы', () => {
    writeAthletes();
    const { container } = renderJournal();
    expect(optionIds(container)).toHaveLength(0);
    setField(container, 'exercise', 'Жим');
    setField(container, 'weight', '77');
    setField(container, 'note', 'черновик');

    const next = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: 'a1', date: day(1), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'ext' },
    ).store;
    localStorage.setItem(COACH_LOG_KEY, serializeCoachLog(next));
    fireEvent(window, new Event('focus'));

    expect(optionIds(container)).toEqual(['ext']);
    expect(field(container, 'exercise').value).toBe('Жим');
    expect(field(container, 'weight').value).toBe('77');
    expect(field(container, 'note').value).toBe('черновик');

    act(() => {
      // storage-событие не должно ронять экран и перечитывает стор.
      window.dispatchEvent(new Event('storage'));
    });
    expect(optionIds(container)).toEqual(['ext']);
  });
});

describe('DesktopJournalWorkspace — классический вид и свежий стор', () => {
  it('17. правка localStorage из классического вида видна после возврата в нативный вид', () => {
    writeAthletes();
    writeLog([{ id: 'l1', date: day(2), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 }]);
    const { container } = renderJournal();
    expect(optionIds(container)).toEqual(['l1']);

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(container.querySelector('[data-journal="classic"]')).not.toBeNull();

    // Легаси-экран пишет в ключ напрямую, без событий.
    const legacy = addCoachLogEntry(
      readCoachLog(localStorage),
      { athleteId: 'a1', date: day(0), exercise: 'Жим', sets: 4, reps: 6, weightKg: 75 },
      { id: 'legacy', now: NOW },
    );
    expect(legacy.error).toBeNull();
    localStorage.setItem(COACH_LOG_KEY, serializeCoachLog(legacy.store));

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(container.querySelector('[data-journal="root"]')).not.toBeNull();
    expect(optionIds(container)).toEqual(['legacy', 'l1']);
    expect(flat($(container, '[data-entry-id="legacy"]'))).toContain('Жим');
    expect(flat($(container, '[data-kpi="entries"] .d-kpi2-value'))).toBe('2');
  });

  it('18. добавление в нативном виде после правки в классике сохраняет обе записи', () => {
    writeAthletes();
    writeLog([{ id: 'l1', date: day(2), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 }]);
    const { container } = renderJournal();
    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(container.querySelector('[data-journal="classic"]')).not.toBeNull();

    const legacy = addCoachLogEntry(
      readCoachLog(localStorage),
      { athleteId: 'a1', date: day(1), exercise: 'Тяга', sets: 3, reps: 5, weightKg: 140 },
      { id: 'legacy', now: NOW },
    );
    expect(legacy.error).toBeNull();
    localStorage.setItem(COACH_LOG_KEY, serializeCoachLog(legacy.store));

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(optionIds(container)).toEqual(['legacy', 'l1']);

    setField(container, 'exercise', 'Жим');
    setField(container, 'sets', '4');
    setField(container, 'reps', '6');
    setField(container, 'weight', '80');
    fireEvent.click($(container, '[data-journal="add"]'));

    expect(container.querySelector('[data-journal="form-error"]')).toBeNull();
    const saved = readCoachLog(localStorage);
    expect(saved.items).toHaveLength(3);
    expect(saved.items.map((item) => item.id)).toEqual(expect.arrayContaining(['l1', 'legacy']));
    expect(saved.items.some((item) => item.exercise === 'Жим' && item.weightKg === 80)).toBe(true);
    const ids = optionIds(container);
    expect(ids).toHaveLength(3);
    expect(ids).toContain('l1');
    expect(ids).toContain('legacy');
  });

  it('19. удаление в нативном виде после классической правки не возвращает удалённое и не затирает чужие записи', () => {
    writeAthletes();
    writeLog([
      { id: 'l-old', date: day(3), exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l-keep', date: day(2), exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'l-del', date: day(1), exercise: 'Тяга', sets: 3, reps: 5, weightKg: 140 },
    ]);
    const { container } = renderJournal();
    expect(optionIds(container)).toEqual(['l-del', 'l-keep', 'l-old']);

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(container.querySelector('[data-journal="classic"]')).not.toBeNull();

    // Классика удалила l-old и добавила legacy — напрямую в localStorage.
    const afterRemove = removeCoachLogEntry(readCoachLog(localStorage), 'l-old');
    const legacy = addCoachLogEntry(
      afterRemove,
      { athleteId: 'a1', date: day(0), exercise: 'Подтягивания', sets: 3, reps: 8 },
      { id: 'legacy', now: NOW },
    );
    expect(legacy.error).toBeNull();
    localStorage.setItem(COACH_LOG_KEY, serializeCoachLog(legacy.store));

    fireEvent.click($(container, '[data-desktop-classic-toggle]'));
    expect(optionIds(container)).toEqual(['legacy', 'l-del', 'l-keep']);

    fireEvent.click($(container, '[data-entry-id="l-del"]'));
    expect($(container, '[data-journal="details"]')).not.toBeNull();
    fireEvent.click($(container, '[data-journal="delete"]'));
    fireEvent.click($(container, '[data-journal="confirm-delete"]'));

    const saved = readCoachLog(localStorage);
    expect(saved.items.map((item) => item.id).sort()).toEqual(['l-keep', 'legacy']);
    expect(optionIds(container)).toEqual(['legacy', 'l-keep']);
    expect(container.querySelector('[data-journal="details"]')).toBeNull();
    expect($(container, '[data-journal="select-hint"]')).not.toBeNull();
    expect(flat($(container, '[data-journal="status"]'))).toBe('Запись удалена.');
  });
});
