/**
 * profile-en-w27-notes.test.tsx — EN-локализация вкладки «Заметки» (волна 27).
 *
 * Обещания:
 *  • RU — дефолт и существующие строки остаются русскими;
 *  • setLocale('en') без перезагрузки переводит шапку, счётчики, сортировки,
 *    быстрые фильтры, поиск, папки, пустое состояние, редактор, PIN-панель и
 *    карточку заметки; возврат на ru возвращает русские подписи;
 *  • динамические счётчики/статусы («Showing X of Y», notice) и даты (en-US
 *    через formatProfileDate) локализованы.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  COACH_NOTE_FOLDERS_MAX,
  COACH_NOTE_PIN_LENGTH,
  COACH_NOTES_MAX,
  addCoachNote,
  addCoachNoteFolder,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  noteNextOccurrenceDate,
  readCoachNotes,
  trashCoachNote,
  writeCoachNoteFolders,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { setLocale } from '../../../../data/interactions-labels';
import { formatProfileDate } from '../profile-i18n';

const NOW = '2026-12-01T10:00:00.000Z';

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const q = (c: HTMLElement, hook: string): HTMLElement => c.querySelector(`[data-notes="${hook}"]`) as HTMLElement;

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
    setLocale('ru');
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('RU по умолчанию и живой EN→RU', () => {
  it('пустое состояние и шапка по умолчанию русские', async () => {
    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    expect(container.textContent).toContain(`0 из ${COACH_NOTES_MAX}`);
    expect(q(container, 'new').textContent).toContain('+ Новая заметка');
    expect((q(container, 'search') as HTMLInputElement).getAttribute('placeholder')).toBe('Поиск по заметкам');
    expect(q(container, 'search').getAttribute('aria-label')).toBe('Поиск по заметкам');
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Заметки · 0');
    expect(q(container, 'empty').textContent).toContain('Заметок пока нет');
    expect(q(container, 'empty').textContent).toContain('не влезает в дневники');
  });

  it('переключает шапку, счётчики, сортировки, фильтры, поиск и пустое состояние RU→EN→RU', async () => {
    let s = emptyCoachNotes();
    s = addCoachNote(s, { title: 'Knee', body: 'No deep squats', dueAt: localDay(5) }, { id: 'n1', now: NOW }).store;
    s = addCoachNote(
      s,
      { title: 'Ferritin', body: 'Retest after cycle' },
      { id: 'n2', now: '2026-12-02T10:00:00.000Z' },
    ).store;
    s = addCoachNote(s, { title: 'Old note' }, { id: 'n3', now: '2026-12-03T10:00:00.000Z' }).store;
    s = trashCoachNote(s, 'n3', { now: '2026-12-04T10:00:00.000Z' });
    writeCoachNotes(localStorage, s);

    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    // RU-дефолт: счётчики и подписи не изменились.
    expect(container.textContent).toContain(`2 из ${COACH_NOTES_MAX}`);
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Заметки · 2');
    expect(container.querySelector('[data-notes="view"][data-view="trash"]')?.textContent).toContain('Корзина · 1');
    expect(q(container, 'sort-option').textContent).toContain('Изменённые');

    act(() => {
      setLocale('en');
    });
    expect(container.textContent).toContain(`2 of ${COACH_NOTES_MAX}`);
    expect(container.textContent).toContain('in trash 1');
    expect(q(container, 'new').textContent).toContain('+ New note');
    expect(q(container, 'search').getAttribute('placeholder')).toBe('Search notes');
    expect(q(container, 'search').getAttribute('aria-label')).toBe('Search notes');
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Notes · 2');
    expect(container.querySelector('[data-notes="view"][data-view="trash"]')?.textContent).toContain('Trash · 1');

    const quick = Array.from(container.querySelectorAll('[data-notes="quick-filter"]')).map((el) => el.textContent);
    expect(quick).toEqual(['All', 'Overdue', 'Today', 'Week', 'High priority', 'Pinned']);
    const sorts = Array.from(container.querySelectorAll('[data-notes="sort-option"]')).map((el) => el.textContent);
    expect(sorts).toEqual(['Modified', 'New', 'A–Z', 'By due', 'Priority']);

    expect(q(container, 'export-json').textContent).toContain('Export JSON');
    expect(q(container, 'export-md').textContent).toContain('Export Markdown');
    expect(q(container, 'import-trigger').textContent).toContain('Import JSON');
    expect(q(container, 'folders-manage').textContent).toContain('Folders · 0');
    expect(q(container, 'lock-setup').textContent).toContain('PIN · off');

    // Динамический статус фильтра и пустое состояние — на EN.
    fireEvent.change(q(container, 'search') as HTMLInputElement, { target: { value: 'zzz' } });
    expect(q(container, 'filter-status').textContent).toContain('Showing 0 of 2');
    expect(q(container, 'empty').textContent).toContain('Nothing found for “zzz”');
    expect(q(container, 'filter-reset').textContent).toContain('Reset filters');
    expect(q(container, 'empty-reset').textContent).toContain('Reset filters');

    act(() => {
      setLocale('ru');
    });
    expect(container.textContent).toContain(`2 из ${COACH_NOTES_MAX}`);
    expect(q(container, 'new').textContent).toContain('+ Новая заметка');
    expect(q(container, 'search').getAttribute('placeholder')).toBe('Поиск по заметкам');
    expect(q(container, 'filter-status').textContent).toContain('Показано 0 из 2');
    expect(q(container, 'empty').textContent).toContain('Ничего не найдено по запросу «zzz»');
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Заметки · 2');
    expect(q(container, 'sort-option').textContent).toContain('Изменённые');
  });
});

describe('редактор, папки и PIN в EN', () => {
  it('редактор: поля, шаблоны, вложения, чек-лист и таблицы переводятся и возвращаются в RU', async () => {
    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    fireEvent.click(q(container, 'new'));
    expect(q(container, 'editor').textContent).toContain('Новая заметка');
    expect((q(container, 'title') as HTMLInputElement).getAttribute('placeholder')).toBe('Коротко: о чём заметка');

    act(() => {
      setLocale('en');
    });
    const editorText = q(container, 'editor').textContent ?? '';
    expect(editorText).toContain('New note');
    expect(editorText).toContain('Template:');
    expect(editorText).toContain('Title');
    expect(editorText).toContain('Text');
    expect(editorText).toContain('Checklist');
    expect(editorText).toContain('Tables');
    expect(q(container, 'template').textContent).toBe('Workout');
    expect((q(container, 'title') as HTMLInputElement).getAttribute('placeholder')).toBe(
      'Briefly: what the note is about',
    );
    expect((q(container, 'body') as HTMLTextAreaElement).getAttribute('placeholder')).toBe(
      'Context, restrictions, agreements',
    );
    expect((q(container, 'editor-tags') as HTMLInputElement).getAttribute('placeholder')).toBe(
      'Comma-separated: knee, ferritin',
    );
    expect(q(container, 'add-photo').textContent).toBe('Photo');
    expect(q(container, 'add-pdf').textContent).toContain('PDF');
    expect(q(container, 'add-scan').textContent).toContain('Scan');
    expect(q(container, 'add-voice').textContent).toBe('Record voice');
    expect(q(container, 'add-audio-file').textContent).toBe('Audio file');
    expect(q(container, 'dictate').textContent).toBe('Voice to text');
    expect(q(container, 'save').textContent).toBe('Add');
    expect(q(container, 'cancel').textContent).toBe('Cancel');

    // Шаблон заполняет и контент на EN (заголовок/теги/чек-лист).
    fireEvent.click(q(container, 'template'));
    expect((q(container, 'title') as HTMLInputElement).value).toBe('Workout');
    expect((q(container, 'editor-tags') as HTMLInputElement).value).toBe('workout');
    expect(container.querySelector('[data-notes="checklist-input"]')?.getAttribute('placeholder')).toBe('Item 1');

    fireEvent.click(q(container, 'checklist-add'));
    expect(container.querySelectorAll('[data-notes="checklist-input"]')[3]?.getAttribute('placeholder')).toBe('Item 4');
    expect(q(container, 'checklist-add').textContent).toContain('+ Checklist item');

    fireEvent.click(q(container, 'table-add'));
    const cells = Array.from(container.querySelectorAll<HTMLInputElement>('[data-notes="table-cell"]'));
    expect(cells[0].getAttribute('placeholder')).toBe('Column 1');
    expect(cells[2].getAttribute('placeholder')).toBe('Cell 1×1');
    expect(q(container, 'table-row-add').textContent).toContain('+ Row');
    expect(q(container, 'table-col-add').textContent).toContain('+ Column');
    expect(q(container, 'table-remove').textContent).toContain('Delete table');

    act(() => {
      setLocale('ru');
    });
    expect(q(container, 'editor').textContent).toContain('Новая заметка');
    expect((q(container, 'title') as HTMLInputElement).getAttribute('placeholder')).toBe('Коротко: о чём заметка');
    expect(q(container, 'save').textContent).toBe('Добавить');
    expect(q(container, 'cancel').textContent).toBe('Отмена');
    expect(q(container, 'add-photo').textContent).toBe('Фото');
  });

  it('ошибки, папки, умная папка и PIN-панель: EN-подписи и возврат RU', async () => {
    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    act(() => {
      setLocale('en');
    });
    fireEvent.click(q(container, 'new'));
    fireEvent.click(q(container, 'save'));
    expect(q(container, 'error').textContent).toContain('An empty note is not saved');
    fireEvent.click(q(container, 'cancel'));

    fireEvent.click(q(container, 'folders-manage'));
    expect(q(container, 'folders-panel').textContent).toContain(`Folders: 0 of ${COACH_NOTE_FOLDERS_MAX}`);
    expect(q(container, 'folders-empty').textContent).toContain('No folders yet');
    expect(q(container, 'folder-add').textContent).toContain('+ Folder');
    expect(q(container, 'folder-add-smart').textContent).toContain('+ Smart folder');

    fireEvent.click(q(container, 'folder-add'));
    expect(q(container, 'folder-form').textContent).toContain('New folder');
    expect(q(container, 'folder-name').getAttribute('placeholder')).toBe('Folder name');
    expect(q(container, 'folder-cancel').textContent).toBe('Cancel');
    fireEvent.click(q(container, 'folder-save'));
    expect(q(container, 'folder-error').textContent).toContain('Enter a folder name.');
    fireEvent.click(q(container, 'folder-cancel'));

    fireEvent.click(q(container, 'folder-add-smart'));
    expect(q(container, 'folder-smart-form').textContent).toContain('New smart folder');
    expect(q(container, 'folder-smart-form').textContent).toContain('Has reminder');
    expect(q(container, 'folder-smart-form').textContent).toContain('Has attachments');
    expect(q(container, 'folder-smart-form').textContent).toContain('Text in note');
    expect(q(container, 'folder-smart-save').textContent).toBe('Create');
    fireEvent.click(q(container, 'folder-cancel'));

    fireEvent.click(q(container, 'lock-setup'));
    expect(q(container, 'lock-settings').textContent).toContain('No note PIN set');
    expect(q(container, 'lock-setup').textContent).toContain('PIN · off');
    expect(q(container, 'lock-setup-save').textContent).toContain('Set PIN');
    fireEvent.click(q(container, 'lock-setup-save'));
    expect(q(container, 'lock-setup-error').textContent).toContain(
      `PIN must be exactly ${COACH_NOTE_PIN_LENGTH} digits`,
    );
    expect(q(container, 'lock-setup-pin').getAttribute('placeholder')).toBe(`${COACH_NOTE_PIN_LENGTH} digits`);

    act(() => {
      setLocale('ru');
    });
    expect(q(container, 'lock-settings').textContent).toContain('PIN заметок не задан');
    expect(q(container, 'lock-setup-save').textContent).toContain('Установить PIN');
    expect(q(container, 'lock-setup-pin').getAttribute('placeholder')).toBe(`${COACH_NOTE_PIN_LENGTH} цифры`);
    fireEvent.click(q(container, 'lock-setup-save'));
    expect(q(container, 'lock-setup-error').textContent).toContain('ровно 4');
  });

  it('чипы папок и выбор папки в редакторе на EN', async () => {
    let folders = emptyCoachNoteFolders();
    folders = addCoachNoteFolder(folders, { name: 'Health', color: 'green' }, { id: 'f1', now: NOW }).store;
    writeCoachNoteFolders(localStorage, folders);
    const s = addCoachNote(emptyCoachNotes(), { title: 'Knee', folderId: 'f1' }, { id: 'n1', now: NOW }).store;
    writeCoachNotes(localStorage, s);

    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    act(() => {
      setLocale('en');
    });
    expect(q(container, 'folder-filters').textContent).toContain('Folders:');
    expect(q(container, 'folder-filters').textContent).toContain('All folders · 1');
    expect(q(container, 'folder-filters').textContent).toContain('No folder · 0');
    expect(q(container, 'folder-filters').textContent).toContain('Health · 1');
    const badge = container.querySelector('[data-notes="folder-badge"]') as HTMLElement;
    expect(badge.textContent).toContain('Health');
    expect(badge.getAttribute('title')).toBe('Folder: Health');

    fireEvent.click(q(container, 'edit'));
    const folderTrigger = q(container, 'editor-folder');
    expect(folderTrigger.textContent).toContain('Health');
    expect(folderTrigger.getAttribute('aria-label')).toBe('Note folder');
    fireEvent.click(folderTrigger);
    expect(container.querySelector('[data-notes="folder-option"][data-value=""]')?.textContent).toContain('No folder');

    act(() => {
      setLocale('ru');
    });
    expect(q(container, 'folder-filters').textContent).toContain('Все папки · 1');
    expect(q(container, 'folder-filters').textContent).toContain('Без папки · 0');
    expect(q(container, 'editor-folder').textContent).toContain('Health');
  });
});

describe('карточка, даты и статусы в EN', () => {
  it('locked-заглушка, бейджи, дата en-US, меню срока/snooze и notice; возврат RU', async () => {
    const due = localDay(0);
    let s = emptyCoachNotes();
    s = addCoachNote(
      s,
      {
        title: 'Knee',
        body: 'No deep squats',
        dueAt: due,
        remindTime: '09:00',
        repeat: 'daily',
        priority: 'high',
        pinned: true,
        checklist: [
          { id: 'c1', text: 'Warm up', done: true },
          { id: 'c2', text: 'Squat test', done: false },
        ],
      },
      { id: 'n1', now: NOW },
    ).store;
    s = addCoachNote(s, { title: 'Secret', locked: true }, { id: 'n2', now: '2026-12-02T10:00:00.000Z' }).store;
    writeCoachNotes(localStorage, s);
    const saved = readCoachNotes(localStorage).items.find((n) => n.id === 'n1');
    const dueDay = noteNextOccurrenceDate({ dueAt: due, repeat: 'daily' }, localDay(0)) ?? due;
    const dueEn = formatProfileDate(dueDay, 'en', { day: '2-digit', month: '2-digit', year: '2-digit' });
    const updatedEn = formatProfileDate(saved?.updatedAt ?? NOW, 'en', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });

    const { container } = render(<ProfileNotesTab />);
    await act(async () => {});
    act(() => {
      setLocale('en');
    });

    const card = container.querySelector('[data-note-id="n1"]') as HTMLElement;
    const locked = container.querySelector('[data-note-id="n2"]') as HTMLElement;
    expect(locked.querySelector('[data-notes="locked-placeholder"]')?.textContent).toBe('🔒 Locked');
    expect(card.textContent).toContain('pinned');
    expect(card.textContent).toContain('Daily');
    expect(card.textContent).toContain('No folder');
    expect(card.textContent).toContain('Checklist · 1/2');
    expect(card.querySelector('[data-notes="star"]')?.getAttribute('title')).toBe('High priority');
    expect(card.querySelector('[data-notes="repeat-badge"]')?.getAttribute('title')).toBe('Repeat: daily');

    const dueEl = card.querySelector('[data-notes="due"]') as HTMLElement;
    expect(dueEl.textContent).toContain(`Due ${dueEn} · ⏰ 09:00`);
    expect(dueEl.getAttribute('aria-label')).toBe(`Due: ${dueEn}, reminder at 09:00`);
    expect(card.textContent).toContain(updatedEn);

    expect(card.querySelector('[data-notes="pin"]')?.textContent).toBe('Unpin');
    expect(card.querySelector('[data-notes="edit"]')?.textContent).toBe('Edit');
    expect(card.querySelector('[data-notes="note-duplicate"]')?.textContent).toBe('Duplicate');
    expect(card.querySelector('[data-notes="delete"]')?.textContent).toBe('Move to trash');

    // Меню срока и snooze — EN.
    fireEvent.click(card.querySelector('[data-notes="due-quick"]') as HTMLElement);
    expect(card.querySelector('[data-notes="due-menu"]')?.textContent).toContain('Today');
    expect(card.querySelector('[data-notes="due-menu"]')?.textContent).toContain('Next week');
    expect(card.querySelector('[data-notes="due-quick-clear"]')?.textContent).toBe('Clear due date');
    fireEvent.click(card.querySelector('[data-notes="due-quick"]') as HTMLElement);
    fireEvent.click(card.querySelector('[data-notes="snooze"]') as HTMLElement);
    expect(card.querySelector('[data-notes="snooze-menu"]')?.textContent).toContain('+1 hour');
    expect(card.querySelector('[data-notes="snooze-menu"]')?.textContent).toContain('+3 hours');
    expect(card.querySelector('[data-notes="snooze-morning"]')?.textContent).toBe('Until morning (09:00)');
    fireEvent.click(card.querySelector('[data-notes="snooze"]') as HTMLElement);

    // Динамический notice и счётчик живой заметки.
    const delBtn = () => card.querySelector('[data-notes="delete"]') as HTMLElement;
    fireEvent.click(delBtn());
    expect(delBtn().textContent).toBe('Really move to trash?');
    fireEvent.click(delBtn());
    expect(q(container, 'notice').textContent).toContain('Note moved to trash — you can restore it.');
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Notes · 1');

    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-note-id="n2"] [data-notes="locked-placeholder"]')?.textContent).toBe(
      '🔒 Заблокировано',
    );
    expect(container.querySelector('[data-notes="view"][data-view="active"]')?.textContent).toContain('Заметки · 1');
  });
});
