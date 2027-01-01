/**
 * desktop-notes-workspace.test.tsx — desktop-раскладка «Заметки» (W5-40):
 * 3 панели по умолчанию и legacy в «Классическом виде», создание/редактирование
 * через движок `coach-notes.engine` (debounce автосохранения, ошибка записи),
 * поиск, фильтры/папки (включая умные), удаление в два шага, корзина/восстановление,
 * виртуализация 260 строк, deep-link `subTab="note:<id>"`, вкладка «Покупки»,
 * клавиатура списка, мета-поля и EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { localIsoDate } from '../../core/local-date';
import {
  COACH_NOTES_KEY,
  isCoachNoteDeleted,
  readCoachNotes,
  writeCoachNoteFoldersChecked,
  writeCoachNotesChecked,
  type CoachNote,
  type CoachNoteFolder,
  type CoachNotesStore,
} from '../../engines/coach/coach-notes.engine';
import { DesktopNotesWorkspace } from '../desktop/screens/DesktopNotesWorkspace';

const CYRILLIC = /[А-Яа-яЁё]/;

function baseNote(over: Partial<CoachNote> & { id: string }): CoachNote {
  return {
    title: 'Заметка',
    body: '',
    athleteId: null,
    week: null,
    pinned: false,
    dueAt: null,
    priority: 'normal',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    ...over,
  };
}

function seedNotes(notes: CoachNote[]): void {
  const ok = writeCoachNotesChecked(localStorage, { version: 1, items: notes });
  expect(ok).toBe(true);
}

function seedFolders(folders: CoachNoteFolder[]): void {
  const ok = writeCoachNoteFoldersChecked(localStorage, { version: 1, items: folders });
  expect(ok).toBe(true);
}

function storedNotes(): CoachNotesStore {
  return readCoachNotes(localStorage);
}

function renderWorkspace(extra: { subTab?: string; onBackHub?: () => void; actions?: React.ReactNode } = {}) {
  return render(
    <DesktopNotesWorkspace onBackHub={extra.onBackHub} actions={extra.actions} subTab={extra.subTab}>
      <p data-testid="legacy">legacy</p>
    </DesktopNotesWorkspace>,
  );
}

function optionIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[role="option"]')).map((el) => el.getAttribute('data-note-id') ?? '');
}

function selectByClick(container: HTMLElement, id: string): void {
  const option = container.querySelector(`[role="option"][data-note-id="${id}"]`);
  expect(option).not.toBeNull();
  fireEvent.click(option as HTMLElement);
}

function field<T extends HTMLElement = HTMLInputElement>(container: HTMLElement, name: string): T {
  const el = container.querySelector(`[data-notes-field="${name}"]`);
  expect(el).not.toBeNull();
  return el as T;
}

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* storage недоступен */
  }
});

describe('DesktopNotesWorkspace — каркас и режимы', () => {
  it('1. по умолчанию 3-pane (data-desktop-layout=notes), legacy не в DOM; хром shell работает', () => {
    const onBackHub = vi.fn();
    const { container } = renderWorkspace({
      onBackHub,
      actions: <button type="button">Действие</button>,
    });
    expect(container.querySelector('[data-desktop-layout="notes"]')).not.toBeNull();
    expect(container.querySelector('.d-notes-grid')).not.toBeNull();
    expect(screen.queryByTestId('legacy')).toBeNull();
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Заметки');
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Действие');
    fireEvent.click(screen.getByRole('button', { name: /К обзору/ }));
    expect(onBackHub).toHaveBeenCalledTimes(1);

    const tablist = screen.getByRole('tablist', { name: 'Разделы заметок' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Заметки' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Покупки' }).getAttribute('aria-selected')).toBe('false');
    expect(container.querySelector('[data-notes-empty]')).not.toBeNull();
    expect(container.querySelector('[data-desktop-classic-toggle]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('2. «Классический вид» показывает legacy, обратно — нативную раскладку (children не смонтированы в нативном)', () => {
    const { container } = renderWorkspace();
    expect(screen.queryByTestId('legacy')).toBeNull();
    const toggle = container.querySelector('[data-desktop-classic-toggle]') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toBe('Классический вид');

    fireEvent.click(toggle);
    expect(screen.getByTestId('legacy')).toBeInTheDocument();
    expect(container.querySelector('.d-notes-grid')).toBeNull();
    expect(container.querySelector('[data-notes-legacy]')?.contains(screen.getByTestId('legacy'))).toBe(true);
    expect(container.querySelector('[data-desktop-classic-toggle]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-desktop-classic-toggle]') as HTMLElement);
    expect(screen.queryByTestId('legacy')).toBeNull();
    expect(container.querySelector('.d-notes-grid')).not.toBeNull();
    expect(container.querySelector('[data-desktop-layout="notes"]')).not.toBeNull();
    expect(container.querySelector('[data-desktop-classic-toggle]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('3. «Новая заметка» пишет в localStorage (движок) и сразу появляется в списке выбранной', () => {
    const { container } = renderWorkspace();
    fireEvent.click(container.querySelector('[data-notes-new]') as HTMLElement);

    const stored = storedNotes();
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0].title).toBe('Новая заметка');
    const raw = JSON.parse(localStorage.getItem(COACH_NOTES_KEY) ?? '{}') as { version: number; items: unknown[] };
    expect(raw.version).toBe(1);
    expect(raw.items).toHaveLength(1);

    expect(optionIds(container)).toEqual([stored.items[0].id]);
    expect(container.querySelector('[data-notes-empty]')).toBeNull();
    expect(field(container, 'title').value).toBe('Новая заметка');
    expect(container.querySelector('[role="option"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('4. редактирование заголовка/тела автосохраняется после debounce; «Просмотр» рендерит Markdown', async () => {
    vi.useFakeTimers();
    seedNotes([
      baseNote({
        id: 'n_edit',
        title: 'Старый заголовок',
        body: 'Старый текст',
        updatedAt: '2026-01-01T10:00:00.000Z',
      }),
    ]);
    const { container } = renderWorkspace();
    expect(container.querySelector('[data-notes-empty]')).not.toBeNull();
    selectByClick(container, 'n_edit');

    const titleInput = field(container, 'title');
    const bodyInput = field<HTMLTextAreaElement>(container, 'body');
    expect(titleInput.value).toBe('Старый заголовок');
    expect(bodyInput.value).toBe('Старый текст');

    fireEvent.change(titleInput, { target: { value: 'Новый заголовок' } });
    fireEvent.change(bodyInput, { target: { value: 'Текст с **жирным**' } });
    expect(storedNotes().items[0].title).toBe('Старый заголовок');

    await act(async () => {
      vi.advanceTimersByTime(540);
    });
    expect(storedNotes().items[0].title).toBe('Старый заголовок');

    await act(async () => {
      vi.advanceTimersByTime(20);
    });
    const saved = storedNotes().items[0];
    expect(saved.title).toBe('Новый заголовок');
    expect(saved.body).toBe('Текст с **жирным**');

    fireEvent.click(container.querySelector('[data-notes-view="preview"]') as HTMLElement);
    const preview = container.querySelector('.d-notes-preview') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.textContent).toContain('жирным');
    expect(preview.querySelector('strong')?.textContent).toBe('жирным');

    fireEvent.click(container.querySelector('[data-notes-view="edit"]') as HTMLElement);
    expect(field(container, 'title').value).toBe('Новый заголовок');
  });

  it('5. EN-локаль: заголовок, вкладки, кнопки, aria-label и видимый текст без кириллицы', () => {
    setLocale('en');
    seedNotes([
      baseNote({
        id: 'n_en',
        title: 'Knee note',
        body: 'Do not load over 100',
        tags: ['knee'],
        dueAt: '2026-01-10',
        updatedAt: '2026-01-02T10:00:00.000Z',
      }),
    ]);
    const { container } = renderWorkspace();
    const root = container.querySelector('.d-notes') as HTMLElement;
    expect(root).not.toBeNull();
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Notes');
    expect(container.querySelector('[data-desktop-classic-toggle]')?.textContent).toBe('Classic view');
    expect(screen.getByRole('button', { name: 'New note' })).toBeInTheDocument();
    expect(CYRILLIC.test(root.textContent ?? '')).toBe(false);

    selectByClick(container, 'n_en');
    expect(field(container, 'title').getAttribute('aria-label')).toBe('Note title');
    expect(CYRILLIC.test(root.textContent ?? '')).toBe(false);
    const labels = Array.from(root.querySelectorAll('[aria-label]')).map((el) => el.getAttribute('aria-label') ?? '');
    expect(labels.filter((text) => CYRILLIC.test(text))).toEqual([]);
    const placeholders = Array.from(root.querySelectorAll('[placeholder]')).map(
      (el) => el.getAttribute('placeholder') ?? '',
    );
    expect(placeholders.filter((text) => CYRILLIC.test(text))).toEqual([]);
  });
});

describe('DesktopNotesWorkspace — список, фильтры и корзина', () => {
  it('6. поиск фильтрует список, кнопка очистки возвращает все заметки', () => {
    seedNotes([
      baseNote({
        id: 'n_knee',
        title: 'Колено правое',
        body: 'Не грузить больше 100',
        updatedAt: '2026-01-03T10:00:00.000Z',
      }),
      baseNote({
        id: 'n_ferritin',
        title: 'Ферритин',
        body: 'Пересдать после курса',
        updatedAt: '2026-01-02T10:00:00.000Z',
      }),
    ]);
    const { container } = renderWorkspace();
    expect(optionIds(container)).toEqual(['n_knee', 'n_ferritin']);

    const search = container.querySelector('[data-notes-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'ферритин' } });
    expect(optionIds(container)).toEqual(['n_ferritin']);
    expect(container.querySelector('[data-notes-search-clear]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-notes-search-clear]') as HTMLElement);
    expect((container.querySelector('[data-notes-search]') as HTMLInputElement).value).toBe('');
    expect(optionIds(container)).toEqual(['n_knee', 'n_ferritin']);

    fireEvent.change(container.querySelector('[data-notes-search]') as HTMLElement, {
      target: { value: 'нет такого' },
    });
    expect(optionIds(container)).toEqual([]);
    expect(container.querySelector('[data-notes-list-empty]')).not.toBeNull();
  });

  it('7. фильтры: закреплённые, срок (сегодня/просрочено), папка и умная папка; счётчики', () => {
    const today = localIsoDate();
    seedFolders([
      {
        id: 'f_train',
        name: 'Тренировки',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'f_smart',
        name: 'Срочные',
        smart: { tag: 'срочно' },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    seedNotes([
      baseNote({
        id: 'n_folder',
        title: 'Присед',
        folderId: 'f_train',
        updatedAt: '2026-01-05T10:00:00.000Z',
      }),
      baseNote({ id: 'n_pin', title: 'Памятка', pinned: true, updatedAt: '2026-01-04T10:00:00.000Z' }),
      baseNote({
        id: 'n_smart',
        title: 'Срочно к врачу',
        tags: ['срочно'],
        updatedAt: '2026-01-03T10:00:00.000Z',
      }),
      baseNote({ id: 'n_today', title: 'Сегодняшняя', dueAt: today, updatedAt: '2026-01-02T10:00:00.000Z' }),
      baseNote({ id: 'n_overdue', title: 'Просроченная', dueAt: '2020-01-01', updatedAt: '2026-01-01T10:00:00.000Z' }),
    ]);
    const { container } = renderWorkspace();
    const filterCount = (key: string) =>
      container.querySelector(`[data-notes-filter="${key}"] .d-notes-filter-count`)?.textContent;
    expect(filterCount('all')).toBe('5');
    expect(filterCount('pinned')).toBe('1');
    expect(filterCount('overdue')).toBe('1');
    expect(filterCount('today')).toBe('1');
    expect(filterCount('trash')).toBe('0');

    fireEvent.click(container.querySelector('[data-notes-filter="pinned"]') as HTMLElement);
    expect(optionIds(container)).toEqual(['n_pin']);
    expect(container.querySelector('[data-notes-filter="pinned"]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Тренировки/ }));
    expect(optionIds(container)).toEqual(['n_folder']);

    fireEvent.click(screen.getByRole('button', { name: /Срочные/ }));
    expect(optionIds(container)).toEqual(['n_smart']);

    fireEvent.click(container.querySelector('[data-notes-filter="today"]') as HTMLElement);
    expect(optionIds(container)).toEqual(['n_today']);

    fireEvent.click(container.querySelector('[data-notes-filter="overdue"]') as HTMLElement);
    expect(optionIds(container)).toEqual(['n_overdue']);

    fireEvent.click(container.querySelector('[data-notes-filter="all"]') as HTMLElement);
    expect(optionIds(container)).toHaveLength(5);
  });

  it('8. удаление в два шага: первый клик — подтверждение, второй — removeCoachNote и выбор следующей', () => {
    seedNotes([
      baseNote({ id: 'n_a', title: 'Первая', updatedAt: '2026-01-02T10:00:00.000Z' }),
      baseNote({ id: 'n_b', title: 'Вторая', updatedAt: '2026-01-01T10:00:00.000Z' }),
    ]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_a');
    const deleteBtn = () => container.querySelector('[data-notes-action="delete"]') as HTMLButtonElement;
    expect(deleteBtn().textContent).toBe('Удалить');

    fireEvent.click(deleteBtn());
    expect(storedNotes().items).toHaveLength(2);
    expect(deleteBtn().textContent).toBe('Подтвердить удаление');
    expect(container.querySelector('[data-notes-action="delete-cancel"]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-notes-action="delete-cancel"]') as HTMLElement);
    expect(deleteBtn().textContent).toBe('Удалить');

    fireEvent.click(deleteBtn());
    fireEvent.click(deleteBtn());
    expect(storedNotes().items.map((n) => n.id)).toEqual(['n_b']);
    expect(optionIds(container)).toEqual(['n_b']);
    expect(container.querySelector('[role="option"]')?.getAttribute('aria-selected')).toBe('true');
    expect(field(container, 'title').value).toBe('Вторая');
  });

  it('9. корзина: показывает deletedAt-заметки и восстанавливает их', () => {
    seedNotes([
      baseNote({ id: 'n_live', title: 'Живая', updatedAt: '2026-01-02T10:00:00.000Z' }),
      baseNote({
        id: 'n_trash',
        title: 'Удалённая',
        deletedAt: '2026-01-05T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
      }),
    ]);
    const { container } = renderWorkspace();
    expect(optionIds(container)).toEqual(['n_live']);

    fireEvent.click(container.querySelector('[data-notes-filter="trash"]') as HTMLElement);
    expect(optionIds(container)).toEqual(['n_trash']);
    selectByClick(container, 'n_trash');
    expect(field(container, 'title').hasAttribute('disabled')).toBe(true);
    expect(container.querySelector('[data-notes-field="body"]')?.hasAttribute('disabled')).toBe(true);

    const restore = container.querySelector('[data-notes-action="restore"]') as HTMLButtonElement;
    expect(restore).not.toBeNull();
    expect(restore.textContent).toBe('Восстановить');
    fireEvent.click(restore);

    const stored = storedNotes();
    expect(stored.items.find((n) => n.id === 'n_trash')?.deletedAt).toBeUndefined();
    expect(
      stored.items
        .filter((n) => !isCoachNoteDeleted(n))
        .map((n) => n.id)
        .sort(),
    ).toEqual(['n_live', 'n_trash']);
    expect(container.querySelector('[data-notes-empty]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-notes-filter="all"]') as HTMLElement);
    expect(optionIds(container).sort()).toEqual(['n_live', 'n_trash']);
  });

  it('10. мета-поля: pin, папка, срок и теги сохраняются через движок (теги — по blur)', () => {
    seedFolders([
      {
        id: 'f_1',
        name: 'Тренировки',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    seedNotes([baseNote({ id: 'n_meta', title: 'Meta', body: 'Body' })]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_meta');

    fireEvent.click(container.querySelector('[data-notes-action="pin"]') as HTMLElement);
    expect(storedNotes().items[0].pinned).toBe(true);
    expect(container.querySelector('[data-notes-action="pin"]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(field(container, 'folder'), { target: { value: 'f_1' } });
    expect(storedNotes().items[0].folderId).toBe('f_1');

    fireEvent.change(field(container, 'due'), { target: { value: '2026-02-10' } });
    expect(storedNotes().items[0].dueAt).toBe('2026-02-10');

    const tagsInput = field(container, 'tags');
    fireEvent.change(tagsInput, { target: { value: 'колено, спина' } });
    expect(tagsInput.value).toBe('колено, спина');
    fireEvent.blur(tagsInput);
    expect(storedNotes().items[0].tags).toEqual(['колено', 'спина']);
  });
});

describe('DesktopNotesWorkspace — виртуализация, deep-link, покупки, клавиатура, ошибки', () => {
  it('11. виртуализация: 260 заметок рендерят < 40 строк, scroll сдвигает окно и распорки', () => {
    const items: CoachNote[] = Array.from({ length: 260 }, (_, i) => {
      const stamp = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
      return baseNote({
        id: `n_${String(i).padStart(3, '0')}`,
        title: `Заметка ${i}`,
        body: `Тело ${i}`,
        createdAt: stamp,
        updatedAt: stamp,
      });
    });
    seedNotes(items);
    const { container } = renderWorkspace();

    const before = optionIds(container);
    expect(before.length).toBeGreaterThan(0);
    expect(before.length).toBeLessThan(40);
    const listEl = container.querySelector('.d-notes-list') as HTMLElement;
    expect(listEl).not.toBeNull();

    listEl.scrollTop = 84 * 150;
    fireEvent.scroll(listEl);

    const after = optionIds(container);
    expect(after.length).toBeGreaterThan(0);
    expect(after.length).toBeLessThan(40);
    expect(after[0]).not.toBe(before[0]);

    const topSpacer = container.querySelector('[data-notes-spacer="top"]') as HTMLElement | null;
    expect(topSpacer).not.toBeNull();
    expect(parseInt(topSpacer?.style.height ?? '0', 10)).toBeGreaterThan(0);
    expect(container.querySelector('[data-notes-spacer="bottom"]')).not.toBeNull();
  });

  it('12. deep-link subTab="note:<encodeURIComponent(id)>" открывает вкладку «Заметки» и выбирает заметку', () => {
    seedNotes([
      baseNote({ id: 'n_alpha', title: 'Альфа', updatedAt: '2026-01-02T10:00:00.000Z' }),
      baseNote({ id: 'n beta/1', title: 'Бета', updatedAt: '2026-01-01T10:00:00.000Z' }),
    ]);
    const { container } = renderWorkspace({ subTab: `note:${encodeURIComponent('n beta/1')}` });
    expect(screen.getByRole('tab', { name: 'Заметки' }).getAttribute('aria-selected')).toBe('true');
    const option = container.querySelector('[role="option"][data-note-id="n beta/1"]');
    expect(option).not.toBeNull();
    expect(option?.getAttribute('aria-selected')).toBe('true');
    expect(field(container, 'title').value).toBe('Бета');
  });

  it('13. вкладка «Покупки» рендерит ShoppingListPanel в теле без 3-pane', () => {
    const { container } = renderWorkspace();
    fireEvent.click(screen.getByRole('tab', { name: 'Покупки' }));
    expect(screen.getByRole('tab', { name: 'Покупки' }).getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[data-notes-shopping]')).not.toBeNull();
    expect(container.querySelector('[data-shopping="root"]')).not.toBeNull();
    expect(container.querySelector('.d-notes-grid')).toBeNull();
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Заметки' }));
    expect(container.querySelector('.d-notes-grid')).not.toBeNull();
    expect(container.querySelector('[data-notes-shopping]')).toBeNull();
  });

  it('14. клавиатура списка: ArrowDown/ArrowUp/Home/End/Enter, roving tabIndex и фокус', () => {
    seedNotes([
      baseNote({ id: 'n_1', title: 'One', updatedAt: '2026-01-03T10:00:00.000Z' }),
      baseNote({ id: 'n_2', title: 'Two', updatedAt: '2026-01-02T10:00:00.000Z' }),
      baseNote({ id: 'n_3', title: 'Three', updatedAt: '2026-01-01T10:00:00.000Z' }),
    ]);
    const { container } = renderWorkspace();
    const list = container.querySelector('[role="listbox"]') as HTMLElement;
    const options = () => Array.from(container.querySelectorAll('[role="option"]')) as HTMLElement[];
    expect(options()[0].getAttribute('tabindex')).toBe('0');
    expect(options()[1].getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    expect(options()[0].getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(options()[0]);

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    expect(field(container, 'title').value).toBe('Two');
    expect(document.activeElement).toBe(options()[1]);

    fireEvent.keyDown(list, { key: 'End' });
    expect(options()[2].getAttribute('aria-selected')).toBe('true');
    expect(field(container, 'title').value).toBe('Three');
    expect(document.activeElement).toBe(options()[2]);

    fireEvent.keyDown(list, { key: 'Home' });
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(options()[0]);

    fireEvent.keyDown(list, { key: 'Enter' });
    expect(document.activeElement).toBe(field(container, 'title'));

    fireEvent.click(container.querySelector('[data-notes-view="preview"]') as HTMLElement);
    expect(container.querySelector('[data-notes-field="title"]')).toBeNull();
    expect(container.querySelector('.d-notes-preview')).not.toBeNull();
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(container.querySelector('[data-notes-field="title"]')).not.toBeNull();
    expect(document.activeElement).toBe(field(container, 'title'));
  });

  it('15. ошибка записи: inline role=alert, введённый текст не теряется; «Повторить» сохраняет', async () => {
    vi.useFakeTimers();
    seedNotes([baseNote({ id: 'n_err', title: 'Old', body: 'Body' })]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_err');

    const originalSetItem = localStorage.setItem;
    let failWrites = true;
    localStorage.setItem = ((key: string, value: string) => {
      if (failWrites && key === COACH_NOTES_KEY) throw new Error('quota');
      return originalSetItem.call(localStorage, key, value);
    }) as Storage['setItem'];
    try {
      fireEvent.change(field(container, 'title'), { target: { value: 'Unsaved title' } });
      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      expect(container.querySelector('[data-notes-alert="write"]')).not.toBeNull();
      expect(field(container, 'title').value).toBe('Unsaved title');
      expect(storedNotes().items[0].title).toBe('Old');

      failWrites = false;
      fireEvent.click(container.querySelector('[data-notes-action="retry"]') as HTMLElement);
      expect(container.querySelector('[data-notes-alert="write"]')).toBeNull();
      expect(storedNotes().items[0].title).toBe('Unsaved title');
      expect(field(container, 'title').value).toBe('Unsaved title');
    } finally {
      localStorage.setItem = originalSetItem;
    }
  });

  it('16. сбой записи при несохранённом тексте: «Классический вид» не переключает, текст и alert на месте; после восстановления — переключает', () => {
    seedNotes([baseNote({ id: 'n_classic', title: 'Old', body: 'Body' })]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_classic');

    const originalSetItem = localStorage.setItem;
    let failWrites = true;
    localStorage.setItem = ((key: string, value: string) => {
      if (failWrites && key === COACH_NOTES_KEY) throw new Error('quota');
      return originalSetItem.call(localStorage, key, value);
    }) as Storage['setItem'];
    try {
      fireEvent.change(field(container, 'title'), { target: { value: 'Unsaved classic' } });
      fireEvent.click(container.querySelector('[data-desktop-classic-toggle]') as HTMLElement);

      expect(screen.queryByTestId('legacy')).toBeNull();
      expect(container.querySelector('.d-notes-grid')).not.toBeNull();
      expect(container.querySelector('[data-desktop-classic-toggle]')?.getAttribute('aria-pressed')).toBe('false');
      expect(field(container, 'title').value).toBe('Unsaved classic');
      expect(container.querySelector('[data-notes-alert="write"]')).not.toBeNull();
      expect(storedNotes().items[0].title).toBe('Old');

      failWrites = false;
      fireEvent.click(container.querySelector('[data-desktop-classic-toggle]') as HTMLElement);

      expect(screen.getByTestId('legacy')).toBeInTheDocument();
      expect(container.querySelector('[data-notes-alert="write"]')).toBeNull();
      expect(storedNotes().items[0].title).toBe('Unsaved classic');
    } finally {
      localStorage.setItem = originalSetItem;
    }
  });

  it('17. сбой создания заметки при пустом состоянии: alert виден вне редактора; «Повторить» создаёт после восстановления', () => {
    const { container } = renderWorkspace();
    expect(container.querySelector('[data-notes-empty]')).not.toBeNull();

    const originalSetItem = localStorage.setItem;
    let failWrites = true;
    localStorage.setItem = ((key: string, value: string) => {
      if (failWrites && key === COACH_NOTES_KEY) throw new Error('quota');
      return originalSetItem.call(localStorage, key, value);
    }) as Storage['setItem'];
    try {
      fireEvent.click(container.querySelector('[data-notes-new]') as HTMLElement);

      expect(storedNotes().items).toHaveLength(0);
      expect(container.querySelector('[data-notes-empty]')).not.toBeNull();
      const alert = container.querySelector('[data-notes-alert="write"]');
      expect(alert).not.toBeNull();
      expect(alert?.querySelector('[data-notes-action="retry"]')).not.toBeNull();

      failWrites = false;
      fireEvent.click(container.querySelector('[data-notes-action="retry"]') as HTMLElement);

      expect(container.querySelector('[data-notes-alert="write"]')).toBeNull();
      expect(storedNotes().items).toHaveLength(1);
      expect(storedNotes().items[0].title).toBe('Новая заметка');
      expect(container.querySelector('[data-notes-empty]')).toBeNull();
      expect(field(container, 'title').value).toBe('Новая заметка');
    } finally {
      localStorage.setItem = originalSetItem;
    }
  });

  it('18. сбой удаления: alert виден, несохранённый текст не теряется; «Повторить» удаляет заметку после восстановления', () => {
    seedNotes([baseNote({ id: 'n_del', title: 'Удаляемая', updatedAt: '2026-01-02T10:00:00.000Z' })]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_del');
    fireEvent.change(field(container, 'title'), { target: { value: 'Правка перед удалением' } });

    const originalSetItem = localStorage.setItem;
    let failWrites = true;
    localStorage.setItem = ((key: string, value: string) => {
      if (failWrites && key === COACH_NOTES_KEY) throw new Error('quota');
      return originalSetItem.call(localStorage, key, value);
    }) as Storage['setItem'];
    try {
      const deleteBtn = () => container.querySelector('[data-notes-action="delete"]') as HTMLButtonElement;
      fireEvent.click(deleteBtn());
      fireEvent.click(deleteBtn());

      expect(storedNotes().items.map((n) => n.id)).toEqual(['n_del']);
      expect(container.querySelector('[data-notes-alert="write"]')).not.toBeNull();
      expect(field(container, 'title').value).toBe('Правка перед удалением');

      failWrites = false;
      fireEvent.click(container.querySelector('[data-notes-action="retry"]') as HTMLElement);

      expect(container.querySelector('[data-notes-alert="write"]')).toBeNull();
      expect(storedNotes().items).toHaveLength(0);
      expect(container.querySelector('[data-notes-empty]')).not.toBeNull();
    } finally {
      localStorage.setItem = originalSetItem;
    }
  });

  it('19. «Повторить» без сохранённой операции не скрывает ошибку', async () => {
    vi.useFakeTimers();
    seedNotes([baseNote({ id: 'n_noop', title: 'Old', body: 'Body' })]);
    const { container } = renderWorkspace();
    selectByClick(container, 'n_noop');

    const originalSetItem = localStorage.setItem;
    let failWrites = true;
    localStorage.setItem = ((key: string, value: string) => {
      if (failWrites && key === COACH_NOTES_KEY) throw new Error('quota');
      return originalSetItem.call(localStorage, key, value);
    }) as Storage['setItem'];
    try {
      fireEvent.change(field(container, 'title'), { target: { value: 'Unsaved' } });
      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      expect(container.querySelector('[data-notes-alert="write"]')).not.toBeNull();

      // Возврат к сохранённому значению: debounce сохраняет no-op, pending и retry пусты.
      failWrites = false;
      fireEvent.change(field(container, 'title'), { target: { value: 'Old' } });
      await act(async () => {
        vi.advanceTimersByTime(600);
      });

      fireEvent.click(container.querySelector('[data-notes-action="retry"]') as HTMLElement);
      expect(container.querySelector('[data-notes-alert="write"]')).not.toBeNull();
    } finally {
      localStorage.setItem = originalSetItem;
    }
  });
});
