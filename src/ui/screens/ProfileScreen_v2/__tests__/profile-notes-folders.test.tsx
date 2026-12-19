/**
 * profile-notes-folders.test.tsx — папки заметок в UI (W23-C).
 *
 * Обещания:
 *  • строка чипов «Все папки / Без папки / <папка> · N» фильтрует список,
 *    учитывается в «Показано X из Y» и сбрасывается; неизвестный id папки
 *    показывается и фильтруется как «Без папки»;
 *  • редактор выбирает папку (listbox 44px, без нативного select) и умеет
 *    снять её до «Без папки»; в строке виден бейдж папки с цветом;
 *  • управление папками: создание/переименование/удаление с честными ошибками
 *    пустого имени, дубля и лимита; удаление — два шага, заметки переезжают
 *    в «Без папки»; при квоте ничего не «сохраняется понарошку» (откат);
 *  • экспорт включает папки, импорт переносит реестр и поля заметок; при
 *    отказе записи папок импорт откатывает уже записанные заметки.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { toastStore } from '../../../../core/toast';
import {
  COACH_NOTE_FOLDERS_KEY,
  COACH_NOTE_FOLDERS_MAX,
  COACH_NOTES_KEY,
  addCoachNote,
  addCoachNoteFolder,
  buildNotesExportJson,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  readCoachNoteFolders,
  readCoachNotes,
  readCoachNotesResult,
  trashCoachNote,
  writeCoachNoteFolders,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { ProfileNotesTab } from '../ProfileNotesTab';

const share = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime: string }[],
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    share.calls.push({ name, text, mime: mime ?? '' });
    return 'saved' as const;
  }),
  copyOrShareText: vi.fn(async () => 'copied'),
  saveBlobApk: vi.fn(async () => 'saved'),
  shareOutcomeLabel: (o: string) => (o === 'saved' ? '💾 Сохранено' : '⚠ Не удалось'),
}));

const NOW = '2026-12-01T10:00:00.000Z';

const itemIds = (c: HTMLElement): string[] =>
  Array.from(c.querySelectorAll('[data-notes="item"]'))
    .map((el) => el.getAttribute('data-note-id') ?? '')
    .sort();

const folderChip = (c: HTMLElement, value: string): HTMLButtonElement =>
  c.querySelector(`[data-notes="folder-filter"][data-folder="${value}"]`) as HTMLButtonElement;

const openFolderPanel = (c: HTMLElement) => {
  fireEvent.click(c.querySelector('[data-notes="folders-manage"]') as HTMLElement);
  expect(c.querySelector('[data-notes="folders-panel"]')).not.toBeNull();
};

const seed = (opts: { withFolders?: boolean } = {}) => {
  const withFolders = opts.withFolders !== false;
  let folders = emptyCoachNoteFolders();
  if (withFolders) {
    folders = addCoachNoteFolder(folders, { name: 'Здоровье', color: 'red' }, { id: 'f1', now: NOW }).store;
    folders = addCoachNoteFolder(folders, { name: 'Зал', color: 'blue' }, { id: 'f2', now: NOW }).store;
  }
  writeCoachNoteFolders(localStorage, folders);
  let notes = emptyCoachNotes();
  notes = addCoachNote(
    notes,
    { title: 'Колено', folderId: withFolders ? 'f1' : null, dueAt: '2026-12-25', remindTime: '09:30' },
    { id: 'n1', now: NOW },
  ).store;
  notes = addCoachNote(
    notes,
    { title: 'Присед', folderId: withFolders ? 'f2' : null },
    { id: 'n2', now: '2026-12-01T11:00:00.000Z' },
  ).store;
  notes = addCoachNote(
    notes,
    { title: 'Без папки', folderId: null },
    { id: 'n3', now: '2026-12-01T12:00:00.000Z' },
  ).store;
  notes = addCoachNote(
    notes,
    { title: 'Старая папка', folderId: withFolders ? 'f_ghost' : null },
    { id: 'n4', now: '2026-12-01T13:00:00.000Z' },
  ).store;
  notes = addCoachNote(
    notes,
    { title: 'В корзине', folderId: withFolders ? 'f1' : null },
    { id: 'n5', now: '2026-12-01T14:00:00.000Z' },
  ).store;
  notes = trashCoachNote(notes, 'n5', { now: '2026-12-02T10:00:00.000Z' });
  writeCoachNotes(localStorage, notes);
  return { folders, notes };
};

const captureToasts = () => {
  const toasts: { type?: string; message: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
  return { toasts, unsub };
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  share.calls = [];
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('папки: фильтр и бейджи', () => {
  it('чипы «Все папки / Без папки / папки · счётчики» фильтруют, учитывают неизвестный id и сбрасываются', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    expect(itemIds(container)).toEqual(['n1', 'n2', 'n3', 'n4']);

    const filters = container.querySelector('[data-notes="folder-filters"]') as HTMLElement;
    expect(filters).not.toBeNull();
    expect(folderChip(container, 'all').textContent).toContain('Все папки');
    expect(folderChip(container, 'all').textContent).toContain('4');
    expect(folderChip(container, 'none').textContent).toContain('Без папки');
    expect(folderChip(container, 'none').textContent).toContain('2');
    expect(folderChip(container, 'f1').textContent).toContain('Здоровье');
    expect(folderChip(container, 'f1').textContent).toContain('1');
    expect(folderChip(container, 'f2').textContent).toContain('Зал');
    expect(folderChip(container, 'f2').textContent).toContain('1');

    fireEvent.click(folderChip(container, 'f1'));
    expect(itemIds(container)).toEqual(['n1']);
    expect(folderChip(container, 'f1').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-notes="filter-status"]')?.textContent).toContain('Показано 1 из 4');
    const badge = container.querySelector('[data-note-id="n1"] [data-notes="folder-badge"]') as HTMLElement;
    expect(badge.textContent).toContain('Здоровье');
    expect(badge.getAttribute('data-folder')).toBe('f1');
    expect(badge.querySelector('span')?.getAttribute('style') ?? '').toContain('background');

    fireEvent.click(folderChip(container, 'all'));
    expect(itemIds(container)).toHaveLength(4);
    fireEvent.click(folderChip(container, 'none'));
    // Неизвестный реестру id (f_ghost) показывается и фильтруется как «Без папки».
    expect(itemIds(container)).toEqual(['n3', 'n4']);
    expect(container.querySelector('[data-note-id="n4"] [data-notes="folder-badge"]')?.textContent).toContain(
      'Без папки',
    );

    fireEvent.click(container.querySelector('[data-notes="filter-reset"]') as HTMLElement);
    expect(itemIds(container)).toHaveLength(4);
    expect(folderChip(container, 'all').getAttribute('aria-pressed')).toBe('true');
  });

  it('в корзине счётчики и фильтр папок считают удалённые заметки', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="view"][data-view="trash"]') as HTMLElement);
    expect(folderChip(container, 'all').textContent).toContain('1');
    expect(folderChip(container, 'f1').textContent).toContain('1');
    expect(folderChip(container, 'f2').textContent).toContain('0');
    expect(folderChip(container, 'none').textContent).toContain('0');
    fireEvent.click(folderChip(container, 'f1'));
    expect(itemIds(container)).toEqual(['n5']);
    expect(container.querySelector('[data-note-id="n5"] [data-notes="folder-badge"]')?.textContent).toContain(
      'Здоровье',
    );
  });

  it('панель папок и фильтр обновляются по storage-событию из другой вкладки', async () => {
    seed({ withFolders: false });
    const { container } = render(<ProfileNotesTab />);
    expect(container.querySelector('[data-notes="folder-filters"]')).toBeNull();
    const next = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Из другой вкладки' }, { id: 'f9' }).store;
    writeCoachNoteFolders(localStorage, next);
    fireEvent(window, new Event('storage'));
    await waitFor(() => expect(container.querySelector('[data-notes="folder-filters"]')).not.toBeNull());
    expect(folderChip(container, 'f9').textContent).toContain('Из другой вкладки');
  });
});

describe('папки: редактор и бейдж', () => {
  it('выбор папки в редакторе, сохранение, затем сброс в «Без папки» (44px, без select)', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('select')).toBeNull();
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Новая в зале' },
    });

    const trigger = () => container.querySelector('[data-notes="editor-folder"]') as HTMLButtonElement;
    expect(trigger()).not.toBeNull();
    expect(parseInt(trigger().style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(trigger().textContent).toContain('Без папки');
    fireEvent.click(trigger());
    const optionF2 = container.querySelector('[data-notes="folder-option"][data-value="f2"]') as HTMLElement;
    expect(optionF2).not.toBeNull();
    expect(parseInt(optionF2.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(optionF2);
    expect(trigger().value).toBe('f2');
    expect(trigger().textContent).toContain('Зал');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    const savedNote = readCoachNotes(localStorage).items.find((n) => n.title === 'Новая в зале');
    expect(savedNote?.folderId).toBe('f2');
    expect(
      container.querySelector(`[data-note-id="${savedNote!.id}"] [data-notes="folder-badge"]`)?.textContent,
    ).toContain('Зал');

    // Снимаем папку: выбор «Без папки» сохраняет null.
    fireEvent.click(container.querySelector(`[data-note-id="${savedNote!.id}"] [data-notes="edit"]`) as HTMLElement);
    expect(trigger().value).toBe('f2');
    fireEvent.click(trigger());
    fireEvent.click(container.querySelector('[data-notes="folder-option"][data-value=""]') as HTMLElement);
    expect(trigger().value).toBe('');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    const cleared = readCoachNotes(localStorage).items.find((n) => n.id === savedNote!.id);
    expect(cleared?.folderId).toBeNull();
    expect(
      container.querySelector(`[data-note-id="${savedNote!.id}"] [data-notes="folder-badge"]`)?.textContent,
    ).toContain('Без папки');
  });
});

describe('папки: управление (создать / переименовать / удалить)', () => {
  it('создание: пустое имя и дубль — честные ошибки, валидная папка с цветом сохраняется', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    fireEvent.click(container.querySelector('[data-notes="folder-add"]') as HTMLElement);
    expect(container.querySelector('[data-notes="folder-form"]')).not.toBeNull();

    const input = () => container.querySelector('[data-notes="folder-name"]') as HTMLInputElement;
    const save = () => fireEvent.click(container.querySelector('[data-notes="folder-save"]') as HTMLElement);
    const error = () => container.querySelector('[data-notes="folder-error"]')?.textContent ?? '';

    save();
    expect(error()).toContain('Введите название папки');
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(2);

    fireEvent.change(input(), { target: { value: 'здоровье' } });
    save();
    expect(error()).toContain('уже есть');
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(2);

    fireEvent.change(input(), { target: { value: 'Анализы' } });
    const green = container.querySelector('[data-notes="folder-color"][data-color="green"]') as HTMLElement;
    expect(green).not.toBeNull();
    expect(parseInt(green.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(green.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(green);
    save();

    expect(container.querySelector('[data-notes="folder-form"]')).toBeNull();
    const saved = readCoachNoteFolders(localStorage).items.find((f) => f.name === 'Анализы');
    expect(saved?.color).toBe('green');
    expect(folderChip(container, saved!.id).textContent).toContain('Анализы');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('создана');
  });

  it(`лимит ${COACH_NOTE_FOLDERS_MAX} папок: создание отклоняется с объяснением`, () => {
    let folders = emptyCoachNoteFolders();
    for (let i = 0; i < COACH_NOTE_FOLDERS_MAX; i++) {
      folders = addCoachNoteFolder(folders, { name: `Папка ${i}` }, { id: `f${i}`, now: NOW }).store;
    }
    writeCoachNoteFolders(localStorage, folders);
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    fireEvent.click(container.querySelector('[data-notes="folder-add"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="folder-name"]') as HTMLInputElement, {
      target: { value: 'Лишняя' },
    });
    fireEvent.click(container.querySelector('[data-notes="folder-save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="folder-error"]')?.textContent).toContain(
      `Лимит ${COACH_NOTE_FOLDERS_MAX} папок`,
    );
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(COACH_NOTE_FOLDERS_MAX);
  });

  it('квота при создании: ошибка, реестр не меняется, форма не притворяется сохранённой', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    fireEvent.click(container.querySelector('[data-notes="folder-add"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="folder-name"]') as HTMLInputElement, {
      target: { value: 'Новая' },
    });
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COACH_NOTE_FOLDERS_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      fireEvent.click(container.querySelector('[data-notes="folder-save"]') as HTMLElement);
    } finally {
      spy.mockRestore();
    }
    expect(container.querySelector('[data-notes="folder-error"]')?.textContent).toContain('Не хватило места');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Не хватило места');
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(2);
    expect(container.querySelector('[data-notes="folder-form"]')).not.toBeNull();
  });

  it('переименование: дубль отклоняется, валидное имя обновляет реестр, чипы и бейдж', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    const item = (id: string) =>
      container.querySelector(`[data-notes="folder-item"][data-folder-id="${id}"]`) as HTMLElement;
    fireEvent.click(item('f1').querySelector('[data-notes="folder-rename"]') as HTMLElement);
    const input = () => container.querySelector('[data-notes="folder-name"]') as HTMLInputElement;
    expect(input().value).toBe('Здоровье');
    fireEvent.change(input(), { target: { value: 'Зал' } });
    fireEvent.click(container.querySelector('[data-notes="folder-save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="folder-error"]')?.textContent).toContain('уже есть');
    expect(readCoachNoteFolders(localStorage).items.find((f) => f.id === 'f1')?.name).toBe('Здоровье');

    fireEvent.change(input(), { target: { value: 'Травмы' } });
    fireEvent.click(container.querySelector('[data-notes="folder-save"]') as HTMLElement);
    expect(readCoachNoteFolders(localStorage).items.find((f) => f.id === 'f1')?.name).toBe('Травмы');
    expect(folderChip(container, 'f1').textContent).toContain('Травмы');
    expect(container.querySelector('[data-note-id="n1"] [data-notes="folder-badge"]')?.textContent).toContain('Травмы');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('переименована');
  });

  it('удаление: два шага, отмена, затем папка удаляется, а заметки переносятся в «Без папки»', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    const item = () => container.querySelector('[data-notes="folder-item"][data-folder-id="f1"]') as HTMLElement;
    const del = () => item().querySelector('[data-notes="folder-delete"]') as HTMLButtonElement;

    fireEvent.click(del());
    expect(del().textContent).toContain('Точно удалить папку?');
    expect(readCoachNoteFolders(localStorage).items.some((f) => f.id === 'f1')).toBe(true);
    fireEvent.click(item().querySelector('[data-notes="folder-delete-cancel"]') as HTMLElement);
    expect(del().textContent).toContain('Удалить');
    expect(readCoachNoteFolders(localStorage).items.some((f) => f.id === 'f1')).toBe(true);

    fireEvent.click(del());
    fireEvent.click(item().querySelector('[data-notes="folder-delete"]') as HTMLElement);
    expect(readCoachNoteFolders(localStorage).items.some((f) => f.id === 'f1')).toBe(false);
    const stored = readCoachNotesResult(localStorage).store.items;
    expect(stored.filter((n) => ['n1', 'n5'].includes(n.id)).every((n) => !n.folderId)).toBe(true);
    expect(stored.some((n) => n.id === 'n2' && n.folderId === 'f2')).toBe(true);
    expect(container.querySelector('[data-note-id="n1"] [data-notes="folder-badge"]')?.textContent).toContain(
      'Без папки',
    );
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Без папки');
    expect(container.querySelector('[data-notes="folder-item"][data-folder-id="f1"]')).toBeNull();
  });

  it('квота заметок при удалении: папка и привязки не меняются', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    const item = () => container.querySelector('[data-notes="folder-item"][data-folder-id="f1"]') as HTMLElement;
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COACH_NOTES_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      fireEvent.click(item().querySelector('[data-notes="folder-delete"]') as HTMLElement);
      fireEvent.click(item().querySelector('[data-notes="folder-delete"]') as HTMLElement);
    } finally {
      spy.mockRestore();
    }
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Не хватило места');
    expect(readCoachNoteFolders(localStorage).items.some((f) => f.id === 'f1')).toBe(true);
    expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n1')?.folderId).toBe('f1');
    expect(container.querySelector('[data-note-id="n1"] [data-notes="folder-badge"]')?.textContent).toContain(
      'Здоровье',
    );
  });

  it('квота реестра при удалении: снятие папки с заметок откатывается, папка остаётся', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openFolderPanel(container);
    const item = () => container.querySelector('[data-notes="folder-item"][data-folder-id="f1"]') as HTMLElement;
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COACH_NOTE_FOLDERS_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      fireEvent.click(item().querySelector('[data-notes="folder-delete"]') as HTMLElement);
      fireEvent.click(item().querySelector('[data-notes="folder-delete"]') as HTMLElement);
    } finally {
      spy.mockRestore();
    }
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Не хватило места');
    expect(readCoachNoteFolders(localStorage).items.some((f) => f.id === 'f1')).toBe(true);
    expect(readCoachNotesResult(localStorage).store.items.find((n) => n.id === 'n1')?.folderId).toBe('f1');
    expect(container.querySelector('[data-note-id="n1"] [data-notes="folder-badge"]')?.textContent).toContain(
      'Здоровье',
    );
    expect(container.querySelector('[data-notes="folder-item"][data-folder-id="f1"]')).not.toBeNull();
  });
});

describe('папки: экспорт/импорт', () => {
  it('экспорт JSON и Markdown включает папки; импорт в пустой профиль восстанавливает реестр и поля', async () => {
    seed();
    const { container, unmount } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="export-json"]') as HTMLElement);
    await waitFor(() => expect(share.calls).toHaveLength(1));
    const exportedText = share.calls[0].text;
    const exported = JSON.parse(exportedText) as {
      folders?: Array<{ id: string; name: string; color?: string }>;
      items: Array<{ id: string; folderId?: string | null; remindTime?: string | null }>;
    };
    expect(exported.folders?.map((f) => f.id).sort()).toEqual(['f1', 'f2']);
    expect(exported.folders?.find((f) => f.id === 'f1')).toMatchObject({ name: 'Здоровье', color: 'red' });
    expect(exported.items.find((n) => n.id === 'n1')).toMatchObject({ folderId: 'f1', remindTime: '09:30' });
    expect(exported.items.some((n) => n.id === 'n5')).toBe(false);

    fireEvent.click(container.querySelector('[data-notes="export-md"]') as HTMLElement);
    await waitFor(() => expect(share.calls).toHaveLength(2));
    expect(share.calls[1].text).toContain('Папка: Здоровье');
    expect(share.calls[1].text).toContain('Напоминание: 09:30');

    unmount();
    localStorage.clear();
    const { toasts, unsub } = captureToasts();
    try {
      const view = render(<ProfileNotesTab />);
      const file = new File([exportedText], 'notes.json', { type: 'application/json' });
      fireEvent.change(view.container.querySelector('[data-notes="import-file"]') as HTMLElement, {
        target: { files: [file] },
      });
      await waitFor(() => expect(view.container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
      expect(view.container.querySelector('[data-notes="import-folders-count"]')?.textContent).toContain('новых: 2');
      expect(readCoachNoteFolders(localStorage).items).toHaveLength(0);

      fireEvent.click(view.container.querySelector('[data-notes="import-confirm"]') as HTMLElement);
      const savedFolders = readCoachNoteFolders(localStorage).items;
      expect(savedFolders.map((f) => f.id).sort()).toEqual(['f1', 'f2']);
      const savedNotes = readCoachNotes(localStorage).items;
      expect(savedNotes).toHaveLength(4);
      expect(savedNotes.find((n) => n.id === 'n1')).toMatchObject({
        folderId: 'f1',
        remindTime: '09:30',
        dueAt: '2026-12-25',
      });
      expect(savedNotes.find((n) => n.id === 'n2')?.folderId).toBe('f2');
      // Неизвестная папка из файла без реестра становится «Без папки».
      expect(savedNotes.find((n) => n.id === 'n4')?.folderId).toBeNull();
      expect(view.container.querySelector('[data-notes="folder-filters"]')?.textContent).toContain('Здоровье');
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('Добавлено папок: 2'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('квота реестра папок при импорте: заметки откатываются, превью остаётся, ошибка честная', async () => {
    const folders = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Сон' }, { id: 'f1', now: NOW }).store;
    const notes = addCoachNote(emptyCoachNotes(), { title: 'Новая', folderId: 'f1' }, { id: 'n1', now: NOW }).store;
    const payload = buildNotesExportJson(notes, new Date(NOW), folders);
    const { toasts, unsub } = captureToasts();
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COACH_NOTE_FOLDERS_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      const { container } = render(<ProfileNotesTab />);
      const file = new File([payload], 'notes.json', { type: 'application/json' });
      fireEvent.change(container.querySelector('[data-notes="import-file"]') as HTMLElement, {
        target: { files: [file] },
      });
      await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-notes="import-confirm"]') as HTMLElement);

      expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Не хватило места');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('не сохранён'))).toBe(true);
      expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull();
      expect(readCoachNotes(localStorage).items).toHaveLength(0);
      expect(readCoachNoteFolders(localStorage).items).toHaveLength(0);
    } finally {
      unsub();
      spy.mockRestore();
    }
  });
});
