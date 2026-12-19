/**
 * profile-notes-deeplink.test.tsx — deep-link `initialNoteId` в Notes UI (W23-C).
 *
 * Обещания:
 *  • живая заметка: конфликтующие фильтры/поиск/тег/быстрый фильтр/папка/
 *    атлет снимаются, строка прокручивается и получает фокус, редактор
 *    открывается; аппаратная «назад» закрывает его штатным обработчиком;
 *  • в корзине: переключается список «Корзина», строка фокусируется, редактор
 *    не открывается;
 *  • отсутствующий id: честное сообщение «Заметка не найдена — возможно,
 *    удалена» без падения;
 *  • одноразовость: закрытие/правка/сохранение не переоткрывают редактор,
 *    пока не изменится цель; смена цели открывает новую;
 *  • initialNoteId null/undefined ведёт себя как раньше; спецсимволы в id
 *    безопасны (без CSS-селектора по сырому id).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import {
  addCoachNote,
  addCoachNoteFolder,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  readCoachNotesResult,
  trashCoachNote,
  writeCoachNoteFolders,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const NOW = '2026-12-01T10:00:00.000Z';

const seedAthletes = () => {
  let coach = setCoachEnabled(emptyCoachState(), true);
  coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
  coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
  writeCoachState(localStorage, coach);
};

const seedNotes = (
  notes: Array<{ id: string; title: string; athleteId?: string | null; trashed?: boolean; idOverride?: string }>,
) => {
  let s = emptyCoachNotes();
  for (const [i, n] of notes.entries()) {
    s = addCoachNote(
      s,
      { title: n.title, athleteId: n.athleteId ?? null },
      { id: n.id, now: `2026-12-01T10:0${i}:00.000Z` },
    ).store;
  }
  // Корзина в конце: ids в порядке добавления не важны.
  for (const n of notes) {
    if (n.trashed) s = trashCoachNote(s, n.id, { now: '2026-12-02T10:00:00.000Z' });
  }
  writeCoachNotes(localStorage, s);
  return s;
};

const itemIds = (c: HTMLElement): string[] =>
  Array.from(c.querySelectorAll('[data-notes="item"]')).map((el) => el.getAttribute('data-note-id') ?? '');

const editorTitle = (c: HTMLElement): string =>
  (c.querySelector('[data-notes="editor"] [data-notes="title"]') as HTMLInputElement | null)?.value ?? '';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('initialNoteId: живая заметка', () => {
  it('снимает конфликтующий атлет-фильтр, прокручивает/фокусирует строку и открывает редактор; Back закрывает', async () => {
    seedAthletes();
    seedNotes([
      { id: 'n1', title: 'Колено', athleteId: 'a1' },
      { id: 'n2', title: 'Другая', athleteId: 'a2' },
    ]);
    const scrollSpy = vi.fn();
    const prevScroll = (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
    (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView = scrollSpy;
    try {
      const { container } = render(<ProfileNotesTab initialAthleteId="a2" initialNoteId="n1" />);
      expect(editorTitle(container)).toBe('Колено');
      expect(container.querySelector('[data-note-id="n1"]')).not.toBeNull();
      expect(itemIds(container)).toEqual(['n1']);
      // Фильтр атлета не скрывает цель: он переставлен на атлета заметки.
      expect((container.querySelector('[data-notes="filter"]') as HTMLButtonElement | null)?.value).toBe('a1');
      expect(scrollSpy).toHaveBeenCalled();
      expect(document.activeElement).toBe(container.querySelector('[data-note-id="n1"]'));

      // Аппаратная «назад» (APK) закрывает редактор штатным обработчиком.
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    } finally {
      (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView = prevScroll;
    }
  });

  it('без конфликта атлета и с неизвестным/пустым athleteId показывает строку без падения', () => {
    seedNotes([{ id: 'n1', title: 'Общая' }]);
    const { container } = render(<ProfileNotesTab initialNoteId="n1" />);
    expect(editorTitle(container)).toBe('Общая');
    expect(itemIds(container)).toEqual(['n1']);
    expect(document.activeElement).toBe(container.querySelector('[data-note-id="n1"]'));
  });

  it('сбрасывает поиск, тег, быстрый фильтр и папку при смене цели (rerender)', () => {
    seedAthletes();
    let folders = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Здоровье' }, { id: 'f1', now: NOW }).store;
    folders = addCoachNoteFolder(folders, { name: 'Зал' }, { id: 'f2', now: NOW }).store;
    writeCoachNoteFolders(localStorage, folders);
    let s = emptyCoachNotes();
    s = addCoachNote(
      s,
      { title: 'Первая', folderId: 'f1', tags: ['колено'], dueAt: localDay(-1), athleteId: 'a1' },
      { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    s = addCoachNote(
      s,
      { title: 'Вторая', folderId: 'f2', tags: ['зал'], dueAt: localDay(5) },
      { id: 'n2', now: '2026-12-01T11:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, s);

    const { container, rerender } = render(<ProfileNotesTab initialNoteId={null} initialAthleteId="a2" />);
    // Навешиваем конфликтующие фильтры вручную.
    fireEvent.change(container.querySelector('[data-notes="search"]') as HTMLInputElement, {
      target: { value: 'нет такого' },
    });
    fireEvent.click(container.querySelector('[data-notes="folder-filter"][data-folder="f2"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="tag-chip"][data-tag="зал"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="quick-filter"][data-filter="overdue"]') as HTMLElement);
    expect(itemIds(container)).toEqual([]);
    expect(container.querySelector('[data-notes="filter-status"]')).not.toBeNull();

    rerender(<ProfileNotesTab initialNoteId="n1" initialAthleteId="a2" />);
    expect(editorTitle(container)).toBe('Первая');
    expect(itemIds(container)).toEqual(['n1']);
    expect((container.querySelector('[data-notes="search"]') as HTMLInputElement).value).toBe('');
    expect(
      container.querySelector('[data-notes="quick-filter"][data-filter="all"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(container.querySelector('[data-notes="tag-chip"][data-tag="all"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(
      container.querySelector('[data-notes="folder-filter"][data-folder="all"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect((container.querySelector('[data-notes="filter"]') as HTMLButtonElement | null)?.value).toBe('a1');
    expect(container.querySelector('[data-notes="filter-status"]')?.textContent).toContain('Показано 1 из 2');
  });

  it('спецсимволы в id (n:1/a b?c#d%) открываются без CSS-селекторов по сырому id', () => {
    const specialId = 'n:1/a b?c#d%';
    const s = addCoachNote(emptyCoachNotes(), { title: 'Спец' }, { id: specialId, now: NOW }).store;
    writeCoachNotes(localStorage, s);
    const { container } = render(<ProfileNotesTab initialNoteId={specialId} />);
    expect(editorTitle(container)).toBe('Спец');
    expect(document.activeElement).toBe(container.querySelector(`[data-note-id="${specialId}"]`));
  });
});

describe('initialNoteId: одноразовость', () => {
  it('после закрытия/закрепления/сохранения не переоткрывается; новая цель открывается', () => {
    seedNotes([
      { id: 'n1', title: 'Первая' },
      { id: 'n2', title: 'Вторая' },
    ]);
    const { container, rerender } = render(<ProfileNotesTab initialNoteId="n1" />);
    expect(editorTitle(container)).toBe('Первая');

    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    // Перерисовка с той же целью не открывает редактор снова.
    rerender(<ProfileNotesTab initialNoteId="n1" />);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();

    // Изменение стора (закрепление) тоже не переоткрывает цель.
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="pin"]') as HTMLElement);
    expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n1')?.pinned).toBe(true);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();

    // Смена цели открывает другую заметку.
    rerender(<ProfileNotesTab initialNoteId="n2" />);
    expect(editorTitle(container)).toBe('Вторая');

    // Сохранение правки закрывает редактор и не открывает его снова.
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Вторая (правка)' },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    rerender(<ProfileNotesTab initialNoteId="n2" />);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n2')?.title).toBe('Вторая (правка)');
  });
});

describe('initialNoteId: корзина и отсутствующая заметка', () => {
  it('заметка в корзине: переключает список, фокусирует строку и не открывает редактор', () => {
    seedNotes([
      { id: 'n1', title: 'Живая' },
      { id: 'n2', title: 'Удалённая', trashed: true },
    ]);
    const { container } = render(<ProfileNotesTab initialNoteId="n2" />);
    expect(container.querySelector('[data-notes="view"][data-view="trash"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(itemIds(container)).toEqual(['n2']);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('[data-note-id="n2"]'));
  });

  it('отсутствующий id: честное сообщение без падения, существующие заметки на месте', () => {
    seedNotes([{ id: 'n1', title: 'Живая' }]);
    const { container } = render(<ProfileNotesTab initialNoteId="gone" />);
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain(
      'Заметка не найдена — возможно, удалена',
    );
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    expect(itemIds(container)).toEqual(['n1']);
  });

  it('initialNoteId null/undefined ведёт себя как раньше', () => {
    seedAthletes();
    seedNotes([{ id: 'n1', title: 'Про Ивана', athleteId: 'a1' }]);
    const { container } = render(<ProfileNotesTab initialAthleteId="a1" initialNoteId={undefined} />);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    expect(container.querySelector('[data-notes="notice"]')).toBeNull();
    expect((container.querySelector('[data-notes="filter"]') as HTMLButtonElement).value).toBe('a1');
    expect(itemIds(container)).toEqual(['n1']);
    cleanup();
    const view = render(<ProfileNotesTab initialNoteId={null} initialAthleteId="a1" />);
    expect(view.container.querySelector('[data-notes="editor"]')).toBeNull();
    expect(view.container.querySelector('[data-notes="notice"]')).toBeNull();
    expect((view.container.querySelector('[data-notes="filter"]') as HTMLButtonElement).value).toBe('a1');
  });
});
