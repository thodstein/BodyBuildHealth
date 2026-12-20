/**
 * profile-notes-smart-lock-w25.test.tsx — волна 25 для вкладки «Заметки»:
 *  • умные папки в UI: форма с правилами, чипы-представления с живыми
 *    счётчиками (включая корзину), переименование/удаление без потери правил;
 *  • PIN-замок: установка PIN при включении замка, скрытие текста в списке и
 *    поиске, редактор просит PIN (неверный — ошибка, верный — открывает),
 *    снятие замка, смена/удаление PIN в настройках;
 *  • PDF и скан: кнопки/inputs, подписи 📄 PDF и 📷 Скан, сохранение видов,
 *    честные ошибки на неподдерживаемый и слишком большой файл.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  COACH_NOTE_ATTACHMENT_BYTES_MAX,
  COACH_NOTE_LOCK_KEY,
  addCoachNote,
  addCoachNoteFolder,
  createCoachNoteLock,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  readCoachNoteFolders,
  readCoachNoteLockSettings,
  readCoachNotes,
  trashCoachNote,
  verifyCoachNotePin,
  writeCoachNoteFolders,
  writeCoachNoteLockSettings,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { __resetNoteMediaForTests, listNoteMedia } from '../../../../engines/note-media-store';

vi.mock('../../../../core/native-bridge', () => ({
  pickPhoto: vi.fn(async () => null),
  registerBackInterceptor: () => () => {},
  runBackInterceptors: () => false,
}));

vi.mock('../../../../core/apk-share', () => ({
  saveBlobApk: vi.fn(async () => 'saved' as const),
  copyOrShareText: vi.fn(async () => 'copied' as const),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
  shareOutcomeLabel: (outcome: string) => (outcome === 'saved' ? '💾 Сохранено' : '⚠ Не удалось'),
}));

const NOW = '2026-12-20T10:00:00.000Z';

const itemIds = (c: HTMLElement): string[] =>
  Array.from(c.querySelectorAll('[data-notes="item"]'))
    .map((el) => el.getAttribute('data-note-id') ?? '')
    .sort();

const folderChip = (c: HTMLElement, value: string): HTMLButtonElement =>
  c.querySelector(`[data-notes="folder-filter"][data-folder="${value}"]`) as HTMLButtonElement;

const ensureObjectUrl = () => {
  const u = URL as unknown as {
    createObjectURL?: (b: Blob) => string;
    revokeObjectURL?: (url: string) => void;
  };
  if (typeof u.createObjectURL !== 'function') u.createObjectURL = () => 'blob:test-media';
  if (typeof u.revokeObjectURL !== 'function') u.revokeObjectURL = () => {};
};

const write = (el: Element | null, value: string) => {
  fireEvent.change(el as HTMLInputElement, { target: { value } });
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  ensureObjectUrl();
  __resetNoteMediaForTests();
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('умные папки в UI', () => {
  it('создаёт умную папку с правилами, фильтрует список и считает совпадения; правка сохраняет правило', () => {
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      {
        title: 'Колено',
        body: 'не грузить 100',
        tags: ['колено'],
        dueAt: '2026-12-25',
        priority: 'high',
        attachments: [{ id: 'p1', kind: 'pdf', mime: 'application/pdf', size: 123, createdAt: NOW }],
      },
      { id: 'n1', now: '2026-12-20T10:01:00.000Z' },
    ).store;
    notes = addCoachNote(
      notes,
      { title: 'Сон', body: 'спать 8 часов', tags: ['сон'] },
      { id: 'n2', now: '2026-12-20T10:02:00.000Z' },
    ).store;
    notes = addCoachNote(
      notes,
      { title: 'Старое колено', tags: ['колено'] },
      { id: 'n3', now: '2026-12-20T10:03:00.000Z' },
    ).store;
    notes = trashCoachNote(notes, 'n3', { now: '2026-12-20T10:04:00.000Z' });
    writeCoachNotes(localStorage, notes);

    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="folders-manage"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="folder-add-smart"]') as HTMLElement);
    expect(container.querySelector('[data-notes="folder-smart-form"]')).not.toBeNull();

    write(container.querySelector('[data-notes="folder-name"]'), 'Колено с файлами');
    write(container.querySelector('[data-notes="folder-smart-tag"]'), '#колено');
    const reminder = container.querySelector('[data-notes="folder-smart-reminder"]') as HTMLButtonElement;
    const attachments = container.querySelector('[data-notes="folder-smart-attachments"]') as HTMLButtonElement;
    expect(parseInt(reminder.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(0);
    expect(reminder.getAttribute('role')).toBe('checkbox');
    fireEvent.click(attachments);
    expect(attachments.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(
      container.querySelector('[data-notes="folder-smart-priority"][data-priority="high"]') as HTMLElement,
    );
    write(container.querySelector('[data-notes="folder-smart-query"]'), 'грузить');
    fireEvent.click(container.querySelector('[data-notes="folder-smart-save"]') as HTMLElement);

    const saved = readCoachNoteFolders(localStorage).items.find((f) => f.name === 'Колено с файлами');
    expect(saved?.smart).toEqual({
      tag: 'колено',
      hasAttachments: true,
      priority: 'high',
      query: 'грузить',
    });
    const chip = folderChip(container, saved!.id);
    expect(chip).not.toBeNull();
    expect(chip.getAttribute('data-smart')).toBe('true');
    expect(chip.textContent).toContain('Колено с файлами');
    expect(chip.textContent).toContain('1');
    expect(container.querySelector('[data-notes="folder-smart-badge"]')?.textContent).toContain('умная');

    fireEvent.click(chip);
    expect(itemIds(container)).toEqual(['n1']);
    expect(container.querySelector('[data-notes="filter-status"]')?.textContent).toContain('Показано 1 из 2');

    // В корзине умная папка считается по удалённым заметкам: у n3 нет вложения/приоритета.
    fireEvent.click(container.querySelector('[data-notes="view"][data-view="trash"]') as HTMLElement);
    expect(folderChip(container, saved!.id).textContent).toContain('0');
    expect(itemIds(container)).toEqual([]);
    expect(container.querySelector('[data-notes="empty"]')?.textContent).toContain('умную папку');
    fireEvent.click(container.querySelector('[data-notes="view"][data-view="active"]') as HTMLElement);
    expect(itemIds(container)).toEqual(['n1']);

    // Правка умной папки открывает ту же форму с правилами и не теряет smart.
    const item = container.querySelector(`[data-notes="folder-item"][data-folder-id="${saved!.id}"]`) as HTMLElement;
    fireEvent.click(item.querySelector('[data-notes="folder-rename"]') as HTMLElement);
    expect((container.querySelector('[data-notes="folder-smart-tag"]') as HTMLInputElement).value).toBe('колено');
    write(container.querySelector('[data-notes="folder-name"]'), 'Травмы');
    fireEvent.click(container.querySelector('[data-notes="folder-smart-save"]') as HTMLElement);
    const renamed = readCoachNoteFolders(localStorage).items.find((f) => f.id === saved!.id);
    expect(renamed).toMatchObject({
      name: 'Травмы',
      smart: { tag: 'колено', hasAttachments: true, priority: 'high', query: 'грузить' },
    });
    expect(folderChip(container, saved!.id).textContent).toContain('Травмы');
  });

  it('умная папка без условий отклоняется, а удаление умной папки возвращает «Все папки»', () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="folders-manage"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="folder-add-smart"]') as HTMLElement);
    write(container.querySelector('[data-notes="folder-name"]'), 'Пустая умная');
    fireEvent.click(container.querySelector('[data-notes="folder-smart-save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="folder-error"]')?.textContent).toContain('хотя бы одно условие');
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(0);

    write(container.querySelector('[data-notes="folder-smart-tag"]'), 'сон');
    fireEvent.click(container.querySelector('[data-notes="folder-smart-save"]') as HTMLElement);
    const saved = readCoachNoteFolders(localStorage).items.find((f) => f.name === 'Пустая умная');
    expect(saved?.smart).toEqual({ tag: 'сон' });
    fireEvent.click(folderChip(container, saved!.id));
    const item = container.querySelector(`[data-notes="folder-item"][data-folder-id="${saved!.id}"]`) as HTMLElement;
    fireEvent.click(item.querySelector('[data-notes="folder-delete"]') as HTMLElement);
    fireEvent.click(item.querySelector('[data-notes="folder-delete"]') as HTMLElement);
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(0);
    expect(folderChip(container, saved!.id)).toBeNull();
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('удалена');
  });
});

describe('PIN-замок заметок в UI', () => {
  it('установка PIN из переключателя замка; список и поиск не раскрывают текст; неверный PIN не открывает, верный — открывает', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    write(container.querySelector('[data-notes="title"]'), 'Секретный заголовок');
    write(container.querySelector('[data-notes="body"]'), 'секретный текст');
    fireEvent.click(container.querySelector('[data-notes="lock-toggle"]') as HTMLElement);

    // PIN ещё не задан — открывается настройка PIN в отдельном ключе.
    const setupPin = (await waitFor(() => {
      const el = container.querySelector('[data-notes="lock-setup-pin"]');
      expect(el).not.toBeNull();
      return el;
    })) as HTMLInputElement;
    expect(container.querySelector('[data-notes="lock-setup"]')).not.toBeNull();
    expect(setupPin.getAttribute('inputmode')).toBe('numeric');
    write(setupPin, '12ab');
    expect(setupPin.value).toBe('12');
    write(setupPin, '1234');
    fireEvent.click(container.querySelector('[data-notes="lock-setup-save"]') as HTMLElement);
    await waitFor(() => expect(readCoachNoteLockSettings(localStorage).enabled).toBe(true));
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY) ?? '').not.toContain('1234');
    await waitFor(() =>
      expect(container.querySelector('[data-notes="lock-toggle"]')?.getAttribute('data-locked')).toBe('true'),
    );

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    const saved = readCoachNotes(localStorage).items[0];
    expect(saved.locked).toBe(true);

    const card = container.querySelector(`[data-note-id="${saved.id}"]`) as HTMLElement;
    expect(card.getAttribute('data-locked')).toBe('true');
    expect(card.textContent).toContain('🔒 Заблокировано');
    expect(card.textContent).not.toContain('Секретный заголовок');
    expect(card.textContent).not.toContain('секретный текст');

    // Текстовый поиск не матчит заблокированную заметку.
    write(container.querySelector('[data-notes="search"]'), 'секретный');
    expect(itemIds(container)).toEqual([]);
    expect(container.querySelector('[data-notes="empty"]')?.textContent).toContain('Ничего не найдено');
    write(container.querySelector('[data-notes="search"]'), '');

    fireEvent.click(container.querySelector('[data-note-id="' + saved.id + '"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="lock-gate"]')).not.toBeNull();
    expect(container.querySelector('[data-notes="title"]')).toBeNull();
    expect(container.querySelector('[data-notes="body"]')).toBeNull();
    const unlockInput = container.querySelector('[data-notes="lock-pin-input"]') as HTMLInputElement;
    expect(unlockInput.getAttribute('inputmode')).toBe('numeric');
    expect(unlockInput.getAttribute('type')).toBe('password');
    write(unlockInput, '0000');
    fireEvent.click(container.querySelector('[data-notes="lock-unlock-btn"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-notes="lock-error"]')?.textContent).toContain('Неверный PIN'),
    );
    expect(container.querySelector('[data-notes="title"]')).toBeNull();

    write(unlockInput, '1234');
    fireEvent.click(container.querySelector('[data-notes="lock-unlock-btn"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-notes="title"]')).not.toBeNull());
    expect((container.querySelector('[data-notes="title"]') as HTMLInputElement).value).toBe('Секретный заголовок');
    expect((container.querySelector('[data-notes="body"]') as HTMLTextAreaElement).value).toBe('секретный текст');
    const toggle = container.querySelector('[data-notes="lock-toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    // Снятие замка в редакторе и сохранение возвращают открытую карточку.
    fireEvent.click(toggle);
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    const unlocked = readCoachNotes(localStorage).items.find((n) => n.id === saved.id);
    expect(unlocked?.locked).toBeUndefined();
    expect(container.querySelector(`[data-note-id="${saved.id}"]`)?.textContent).toContain('Секретный заголовок');
  });

  it('смена PIN требует текущий PIN, а удаление PIN снимает замок со всех заметок', async () => {
    const lock = await createCoachNoteLock('1234', { now: NOW });
    expect(lock.settings).not.toBeNull();
    writeCoachNoteLockSettings(localStorage, lock.settings!);
    const notes = addCoachNote(emptyCoachNotes(), { title: 'Под замком', locked: true }, { id: 'n1', now: NOW }).store;
    writeCoachNotes(localStorage, notes);

    const { container } = render(<ProfileNotesTab />);
    expect(container.querySelector('[data-notes="lock-setup"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-notes="lock-setup"]') as HTMLElement);
    expect(container.querySelector('[data-notes="lock-settings"]')).not.toBeNull();

    // Неверный текущий PIN — ошибка, настройки не меняются.
    write(container.querySelector('[data-notes="lock-setup-current"]'), '0000');
    write(container.querySelector('[data-notes="lock-setup-pin"]'), '5678');
    fireEvent.click(container.querySelector('[data-notes="lock-setup-save"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-notes="lock-setup-error"]')?.textContent).toContain('Неверный текущий PIN'),
    );
    expect(await verifyCoachNotePin(readCoachNoteLockSettings(localStorage), '1234')).toBe(true);

    // Верный текущий PIN — PIN сменён.
    write(container.querySelector('[data-notes="lock-setup-current"]'), '1234');
    write(container.querySelector('[data-notes="lock-setup-pin"]'), '5678');
    fireEvent.click(container.querySelector('[data-notes="lock-setup-save"]') as HTMLElement);
    await waitFor(async () => {
      const next = readCoachNoteLockSettings(localStorage);
      expect(await verifyCoachNotePin(next, '5678')).toBe(true);
    });

    // Удаление PIN: неверный текущий — ошибка; верный — замок снят со всех заметок.
    write(container.querySelector('[data-notes="lock-setup-current"]'), '1111');
    fireEvent.click(container.querySelector('[data-notes="lock-setup-clear"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-notes="lock-setup-error"]')?.textContent).toContain('Неверный текущий PIN'),
    );
    expect(readCoachNoteLockSettings(localStorage).enabled).toBe(true);

    write(container.querySelector('[data-notes="lock-setup-current"]'), '5678');
    fireEvent.click(container.querySelector('[data-notes="lock-setup-clear"]') as HTMLElement);
    await waitFor(() => expect(readCoachNoteLockSettings(localStorage).enabled).toBe(false));
    expect(readCoachNotes(localStorage).items[0].locked).toBeUndefined();
    expect(readCoachNotes(localStorage).items[0].title).toBe('Под замком');
  });

  it('заблокированная заметка под папкой остаётся в представлении папки, но без текста и без имени папки', async () => {
    const lock = await createCoachNoteLock('1234', { now: NOW });
    writeCoachNoteLockSettings(localStorage, lock.settings!);
    const folders = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Травмы' }, { id: 'f1', now: NOW }).store;
    writeCoachNoteFolders(localStorage, folders);
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Скрытый текст', body: 'не показывать', tags: ['колено'], folderId: 'f1', locked: true },
      { id: 'n1', now: NOW },
    ).store;
    writeCoachNotes(localStorage, notes);

    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(folderChip(container, 'f1'));
    expect(itemIds(container)).toEqual(['n1']);
    const card = container.querySelector('[data-note-id="n1"]') as HTMLElement;
    expect(card.textContent).toContain('🔒 Заблокировано');
    expect(card.textContent).not.toContain('Скрытый текст');
    expect(card.textContent).not.toContain('не показывать');
    // Папка тоже скрыта: locked-карточка не светит даже название папки.
    expect(card.textContent).not.toContain('Травмы');
    expect(container.querySelector('[data-notes="share-note"]')).toBeNull();
  });
});

describe('вложения PDF и скан в UI', () => {
  it('прикрепляет PDF и скан, подписывает и сохраняет виды; неподдерживаемые/большие файлы — честная ошибка', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="pdf-input"]')).not.toBeNull();
    expect(container.querySelector('[data-notes="scan-input"]')).not.toBeNull();
    const addPdf = container.querySelector('[data-notes="add-pdf"]') as HTMLButtonElement;
    const addScan = container.querySelector('[data-notes="add-scan"]') as HTMLButtonElement;
    expect(addPdf).not.toBeNull();
    expect(addScan).not.toBeNull();

    const pdfFile = new File([new Uint8Array([1, 2, 3, 4])], 'analizy.pdf', { type: 'application/pdf' });
    fireEvent.change(container.querySelector('[data-notes="pdf-input"]') as HTMLInputElement, {
      target: { files: [pdfFile] },
    });
    await waitFor(() => expect(container.querySelector('[data-notes="attach-item"][data-kind="pdf"]')).not.toBeNull());
    const draftPdf = container.querySelector('[data-notes="attach-item"][data-kind="pdf"]') as HTMLElement;
    expect(draftPdf.textContent).toContain('📄 PDF');
    expect(draftPdf.textContent).toContain('analizy.pdf');

    const scanFile = new File([new Uint8Array([5, 6, 7])], 'scan.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('[data-notes="scan-input"]') as HTMLInputElement, {
      target: { files: [scanFile] },
    });
    await waitFor(() => expect(container.querySelector('[data-notes="attach-item"][data-kind="scan"]')).not.toBeNull());
    const draftScan = container.querySelector('[data-notes="attach-item"][data-kind="scan"]') as HTMLElement;
    expect(draftScan.textContent).toContain('📷 Скан');

    // Заметка только с вложениями PDF/скан валидна.
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(itemIds(container)).toHaveLength(1));
    const saved = readCoachNotes(localStorage).items[0];
    expect(saved.attachments?.map((a) => a.kind)).toEqual(['pdf', 'scan']);
    expect(saved.attachments?.[0]).toMatchObject({ kind: 'pdf', mime: 'application/pdf', name: 'analizy.pdf' });
    expect(saved.attachments?.[1]).toMatchObject({ kind: 'scan', mime: 'image/png' });
    const media = await listNoteMedia();
    expect(media?.map((m) => m.kind).sort()).toEqual(['pdf', 'scan']);

    await waitFor(() => expect(container.querySelector('[data-notes="attachment-pdf"]')).not.toBeNull());
    expect(container.querySelector('[data-notes="attachment-pdf"]')?.textContent).toContain('📄 PDF');
    await waitFor(() => expect(container.querySelector('[data-notes="scan"]')).not.toBeNull());
    expect(container.querySelector('[data-notes="scan"]')?.parentElement?.textContent).toContain('📷 Скан');

    // Неподдерживаемый файл вместо PDF.
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="pdf-input"]') as HTMLInputElement, {
      target: { files: [new File(['text'], 'note.txt', { type: 'text/plain' })] },
    });
    await waitFor(() =>
      expect(container.querySelector('[data-notes="voice-error"]')?.textContent).toContain('только PDF-файл'),
    );
    expect(container.querySelector('[data-notes="attach-item"]')).toBeNull();

    // Слишком большой PDF.
    const huge = new File([new Uint8Array([1])], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(huge, 'size', { value: COACH_NOTE_ATTACHMENT_BYTES_MAX + 1 });
    fireEvent.change(container.querySelector('[data-notes="pdf-input"]') as HTMLInputElement, {
      target: { files: [huge] },
    });
    await waitFor(() =>
      expect(container.querySelector('[data-notes="voice-error"]')?.textContent).toContain('PDF больше'),
    );
    expect(container.querySelector('[data-notes="attach-item"]')).toBeNull();

    // Не изображение вместо скана.
    fireEvent.change(container.querySelector('[data-notes="scan-input"]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'doc.txt', { type: 'text/plain' })] },
    });
    await waitFor(() =>
      expect(container.querySelector('[data-notes="voice-error"]')?.textContent).toContain('выберите изображение'),
    );
    expect(container.querySelector('[data-notes="attach-item"]')).toBeNull();
  });
});
