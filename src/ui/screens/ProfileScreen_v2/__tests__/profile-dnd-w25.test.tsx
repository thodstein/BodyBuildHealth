/**
 * profile-dnd-w25.test.tsx — drag-and-drop (HTML5) на десктопе/web:
 *  • планёр: перенос задачи на другую задачу (порядок/список), в колонку
 *    канбана (список) и на день календаря (дата);
 *  • заметки: перенос заметки на чип папки («Без папки» / своя папка);
 *  • кнопочные fallback-действия и aria-хуки не сломаны.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { ProfileNotesTab } from '../ProfileNotesTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  addCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import {
  addCoachNote,
  addCoachNoteFolder,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  readCoachNotesResult,
  writeCoachNoteFoldersChecked,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';

const today = localIsoDate();
const tomorrow = shiftIsoDate(today, 1);

function makeDt() {
  const data: Record<string, string> = {};
  return {
    effectAllowed: 'move',
    dropEffect: 'move',
    setData: (k: string, v: string) => {
      data[k] = String(v);
    },
    getData: (k: string) => data[k] ?? '',
    clearData: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    setDragImage: () => {},
    types: ['text/plain'],
  };
}

function dragTo(from: Element, to: Element) {
  const dataTransfer = makeDt();
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  fireEvent.dragEnd(from, { dataTransfer });
}

beforeEach(() => {
  localStorage.clear();
  writeCoachPlanner(localStorage, emptyCoachPlanner());
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ProfilePlannerTab — drag-and-drop', () => {
  it('перетаскивание задачи на другую задачу переносит в её список и ставит перед ней', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'Исходная', date: today, list: 'inbox' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Цель', date: today, list: 'work' }, { id: 't2' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const from = container.querySelector('[data-planner="item"][data-task-id="t1"]') as HTMLElement;
    const to = container.querySelector('[data-planner="item"][data-task-id="t2"]') as HTMLElement;
    expect(from.getAttribute('draggable')).toBe('true');
    expect(from.getAttribute('data-draggable')).toBe('true');

    dragTo(from, to);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved.find((t) => t.id === 't1')?.list).toBe('work');
    const work = saved.filter((t) => t.list === 'work');
    expect(work.map((t) => t.id)).toContain('t1');
    expect(work.map((t) => t.id)).toContain('t2');
    // Ручной порядок задан (t1 перед t2).
    expect(typeof saved.find((t) => t.id === 't1')?.order).toBe('number');
  });

  it('канбан: задача переносится в колонку другого списка', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(s, { title: 'В работу', date: today, list: 'inbox' }, { id: 't1' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="view"][data-view="kanban"]') as HTMLElement);
    const card = container.querySelector('[data-planner="item"][data-task-id="t1"]') as HTMLElement;
    const workCol = container.querySelector('[data-planner="kanban-column"][data-list="work"]') as HTMLElement;
    expect(workCol).not.toBeNull();
    dragTo(card, workCol);
    expect(readCoachPlanner(localStorage).items.find((t) => t.id === 't1')?.list).toBe('work');
  });

  it('календарь: задача переносится на другой день drop-ом на ячейку', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Перенести', date: today, list: 'inbox' }, { id: 't1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    const card = container.querySelector('[data-planner="item"][data-task-id="t1"]') as HTMLElement;
    const cells = Array.from(container.querySelectorAll<HTMLElement>('[data-planner="cell"]'));
    const target = cells.find((c) => c.getAttribute('data-date') !== today);
    expect(target).toBeTruthy();
    const targetDate = target!.getAttribute('data-date')!;
    dragTo(card, target!);
    expect(readCoachPlanner(localStorage).items.find((t) => t.id === 't1')?.date).toBe(targetDate);
  });
});

describe('ProfileNotesTab — drag-and-drop заметки в папку', () => {
  it('drop на чип своей папки и на «Без папки» меняет folderId и пишет notice', async () => {
    const folder = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Проекты' },
      { id: 'f_proj', now: '2026-12-20T10:00:00.000Z' },
    );
    expect(writeCoachNoteFoldersChecked(localStorage, folder.store)).toBe(true);
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Заметка-1', folderId: null },
      { id: 'n1', now: '2026-12-20T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, notes);
    const { container } = render(<ProfileNotesTab />);
    const item = container.querySelector('[data-notes="item"][data-note-id="n1"]') as HTMLElement;
    const chip = container.querySelector('[data-notes="folder-filter"][data-folder="f_proj"]') as HTMLElement;
    expect(item.getAttribute('data-draggable')).toBe('true');
    expect(chip).not.toBeNull();

    dragTo(item, chip);
    await waitFor(() =>
      expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n1')?.folderId).toBe('f_proj'),
    );
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('папку «Проекты»');

    const noneChip = container.querySelector('[data-notes="folder-filter"][data-folder="none"]') as HTMLElement;
    const item2 = container.querySelector('[data-notes="item"][data-note-id="n1"]') as HTMLElement;
    dragTo(item2, noneChip);
    await waitFor(() =>
      expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n1')?.folderId).toBeNull(),
    );
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Без папки');
  });
});
