/**
 * profile-notes-wave31.test.tsx — волна 31 для вкладки заметок:
 *  • Markdown-предпросмотр в карточке и редакторе (без innerHTML, безопасные
 *    ссылки, чекбоксы read-only, сырой HTML — текст), переключение туда-обратно;
 *  • вики-ссылки [[Заголовок]]: переход к существующей заметке, честное
 *    сообщение об отсутствующей, обратные ссылки без locked-источников;
 *  • история версий: снимки после сохранений, предпросмотр, восстановление с
 *    подтверждением, очистка, очистка при удалении;
 *  • ручной порядок (`sort: 'manual'`), кнопки ↑/↓, секции закреплённых;
 *  • EN-подписи новых элементов.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import { setLocale } from '../../../../data/interactions-labels';
import {
  addCoachNote,
  emptyCoachNotes,
  pushNoteHistory,
  readCoachNotes,
  readNoteHistory,
  writeCoachNotes,
  writeNoteHistoryChecked,
  type CoachNote,
} from '../../../../engines/coach/coach-notes.engine';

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
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

interface SeedNote extends Partial<Omit<CoachNote, 'id'>> {
  id: string;
  now?: string;
}

const seed = (notes: SeedNote[]) => {
  let store = emptyCoachNotes();
  notes.forEach((row, index) => {
    const { id, now, ...rest } = row;
    store = addCoachNote(
      store,
      {
        title: rest.title ?? '',
        body: rest.body ?? '',
        athleteId: rest.athleteId ?? null,
        week: rest.week ?? null,
        pinned: rest.pinned === true,
        dueAt: rest.dueAt ?? null,
        folderId: rest.folderId ?? null,
        priority: rest.priority ?? 'normal',
        checklist: rest.checklist,
        attachments: rest.attachments,
        tags: rest.tags,
        locked: rest.locked === true,
        tables: rest.tables,
      },
      { id, now: now ?? `2026-12-20T10:0${index}:00.000Z` },
    ).store;
  });
  writeCoachNotes(localStorage, store);
  return store;
};

const itemIds = (c: HTMLElement): string[] =>
  Array.from(c.querySelectorAll<HTMLElement>('[data-notes="item"]')).map((el) => el.getAttribute('data-note-id') ?? '');

const openEdit = (c: HTMLElement, id: string) =>
  fireEvent.click(c.querySelector(`[data-note-id="${id}"] [data-notes="edit"]`) as HTMLElement);

const bodyInput = (c: HTMLElement) => c.querySelector('[data-notes="body"]') as HTMLTextAreaElement;
const titleInput = (c: HTMLElement) => c.querySelector('[data-notes="title"]') as HTMLInputElement;
const saveBtn = (c: HTMLElement) => fireEvent.click(c.querySelector('[data-notes="save"]') as HTMLElement);

describe('Markdown-предпросмотр заметок', () => {
  const mdBody = [
    '# Заголовок',
    '**жирный** и *курсив* и `код`',
    '[сайт](https://example.com/a) и [зло](javascript:alert(1))',
    '- [x] готово',
    '- [ ] нет',
    '<script>window.__xss = 1</script>',
    'см. [[Цель]]',
  ].join('\n');

  it('карточка: переключатель показывает безопасный Markdown и возвращает обычный текст', () => {
    seed([
      { id: 'n1', title: 'MD', body: mdBody, now: '2026-12-20T10:02:00.000Z' },
      { id: 'n2', title: 'Цель', body: 'текст цели', now: '2026-12-20T10:01:00.000Z' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    expect(container.querySelector('[data-notes="md-preview"]')).toBeNull();
    expect(container.querySelector('[data-notes="body-preview"]')?.textContent).toContain('**жирный**');

    const toggle = container.querySelector(
      '[data-notes="md-preview-toggle"][data-scope="card"][data-note-id="n1"]',
    ) as HTMLElement;
    fireEvent.click(toggle);
    const preview = container.querySelector('[data-notes="md-preview"][data-scope="card"]') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.querySelector('[data-md="h1"]')?.textContent).toBe('Заголовок');
    expect(preview.querySelector('strong')?.textContent).toBe('жирный');
    expect(preview.querySelector('em')?.textContent).toBe('курсив');
    expect(preview.querySelector('code')?.textContent).toBe('код');
    const link = preview.querySelector('a[href="https://example.com/a"]') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('target')).toBe('_blank');
    // javascript:-ссылка не стала якорем, сырой HTML — только текст.
    expect(preview.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(preview.textContent).toContain('[зло](javascript:alert(1))');
    expect(preview.querySelector('script')).toBeNull();
    expect(preview.textContent).toContain('<script>window.__xss = 1</script>');
    // Чекбоксы read-only (role=checkbox, без <input type=checkbox>).
    const boxes = preview.querySelectorAll('[data-notes="md-checkbox"]');
    expect(boxes).toHaveLength(2);
    expect(boxes[0].getAttribute('role')).toBe('checkbox');
    expect(boxes[0].getAttribute('aria-checked')).toBe('true');
    expect(boxes[1].getAttribute('aria-checked')).toBe('false');
    expect(preview.querySelector('input[type="checkbox"]')).toBeNull();
    expect(preview.querySelector('[data-notes="wiki-link"]')?.textContent).toBe('[[Цель]]');

    fireEvent.click(toggle);
    expect(container.querySelector('[data-notes="md-preview"][data-scope="card"]')).toBeNull();
    expect(container.querySelector('[data-notes="body-preview"]')?.textContent).toContain('**жирный**');
  });

  it('редактор: toggle editor ↔ preview, текст заметки не меняется, вики-ссылка открывает существующую', () => {
    seed([
      { id: 'n1', title: 'MD', body: mdBody, now: '2026-12-20T10:02:00.000Z' },
      { id: 'n2', title: 'Цель', body: 'текст цели', now: '2026-12-20T10:01:00.000Z' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    openEdit(container, 'n1');
    expect(bodyInput(container).value).toBe(mdBody);
    const toggle = container.querySelector('[data-notes="md-preview-toggle"][data-scope="editor"]') as HTMLElement;
    fireEvent.click(toggle);
    expect(container.querySelector('[data-notes="body"]')).toBeNull();
    const editorPreview = container.querySelector('[data-notes="md-preview"][data-scope="editor"]') as HTMLElement;
    expect(editorPreview).not.toBeNull();
    expect(editorPreview.querySelector('[data-md="h1"]')?.textContent).toBe('Заголовок');
    expect(editorPreview.querySelector('script')).toBeNull();

    fireEvent.click(toggle);
    expect(bodyInput(container).value).toBe(mdBody);

    // Открываем предпросмотр снова и переходим по [[Цель]].
    fireEvent.click(toggle);
    fireEvent.click(
      container.querySelector('[data-notes="md-preview"][data-scope="editor"] [data-notes="wiki-link"]') as HTMLElement,
    );
    expect(titleInput(container).value).toBe('Цель');
    expect(bodyInput(container).value).toBe('текст цели');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Открыта заметка');
  });

  it('вики-ссылка на отсутствующую/закрытую заметку даёт честное сообщение и не меняет редактор', () => {
    seed([
      {
        id: 'n1',
        title: 'Ссылки',
        body: '[[Нет такой]] и [[Секрет]]',
        now: '2026-12-20T10:02:00.000Z',
      },
      { id: 'n2', title: 'Секрет', body: 'тайна', locked: true, now: '2026-12-20T10:01:00.000Z' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    openEdit(container, 'n1');
    fireEvent.click(container.querySelector('[data-notes="md-preview-toggle"][data-scope="editor"]') as HTMLElement);
    const links = Array.from(
      container.querySelectorAll('[data-notes="md-preview"][data-scope="editor"] [data-notes="wiki-link"]'),
    ) as HTMLElement[];
    fireEvent.click(links[0]);
    expect(titleInput(container).value).toBe('Ссылки');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('не найдена');
    fireEvent.click(links[1]);
    expect(titleInput(container).value).toBe('Ссылки');
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('не найдена');
  });
});

describe('обратные ссылки в карточке', () => {
  it('показывает источники без locked, клик открывает источник', () => {
    seed([
      { id: 'target', title: 'Цель', body: 'текст цели', now: '2026-12-20T10:04:00.000Z' },
      {
        id: 'src',
        title: 'Источник',
        body: 'см. [[цель]]',
        now: '2026-12-20T10:03:00.000Z',
      },
      {
        id: 'locked',
        title: 'Секрет',
        body: 'тоже [[Цель]]',
        locked: true,
        now: '2026-12-20T10:02:00.000Z',
      },
    ]);
    const { container } = render(<ProfileNotesTab />);
    const targetCard = container.querySelector('[data-note-id="target"][data-notes="item"]') as HTMLElement;
    const backlinks = targetCard.querySelector('[data-notes="backlinks"]') as HTMLElement;
    expect(backlinks).not.toBeNull();
    expect(backlinks.textContent).toContain('Упоминается в');
    const buttons = Array.from(backlinks.querySelectorAll<HTMLElement>('[data-notes="backlink"]'));
    expect(buttons.map((b) => b.getAttribute('data-note-id'))).toEqual(['src']);
    expect(backlinks.textContent).not.toContain('Секрет');

    fireEvent.click(buttons[0]);
    expect(titleInput(container).value).toBe('Источник');
  });
});

describe('история версий заметки', () => {
  it('сохраняет снимки, показывает список/предпросмотр, восстанавливает после подтверждения и очищает', async () => {
    seed([{ id: 'n1', title: 'Версии', body: 'Первая', now: '2026-12-20T10:00:00.000Z' }]);
    const { container } = render(<ProfileNotesTab />);

    openEdit(container, 'n1');
    fireEvent.change(bodyInput(container), { target: { value: 'Вторая' } });
    saveBtn(container);
    openEdit(container, 'n1');
    fireEvent.change(bodyInput(container), { target: { value: 'Третья' } });
    saveBtn(container);

    expect(readCoachNotes(localStorage).items[0].body).toBe('Третья');
    expect(readNoteHistory(localStorage).items[0].versions.map((v) => v.body)).toEqual(['Третья', 'Вторая']);

    openEdit(container, 'n1');
    const toggle = container.querySelector('[data-notes="history-toggle"]') as HTMLElement;
    expect(toggle).not.toBeNull();
    fireEvent.click(toggle);
    const panel = container.querySelector('[data-notes="history-panel"]') as HTMLElement;
    expect(panel).not.toBeNull();
    const items = Array.from(panel.querySelectorAll<HTMLElement>('[data-notes="history-item"]'));
    expect(items).toHaveLength(2);

    // Старая версия — «Вторая».
    fireEvent.click(items[1]);
    expect(panel.querySelector('[data-notes="history-preview"]')?.textContent).toContain('Вторая');
    const restore = panel.querySelector('[data-notes="history-restore"]') as HTMLElement;
    fireEvent.click(restore);
    expect(restore.textContent).toContain('Точно восстановить?');
    fireEvent.click(restore);
    await waitFor(() => expect(readCoachNotes(localStorage).items[0].body).toBe('Вторая'));
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Версия восстановлена');
    expect(bodyInput(container).value).toBe('Вторая');

    // Очистка истории — с подтверждением.
    const clear = container.querySelector('[data-notes="history-clear"]') as HTMLElement;
    fireEvent.click(clear);
    expect(clear.textContent).toContain('Точно очистить историю?');
    fireEvent.click(clear);
    await waitFor(() => expect(readNoteHistory(localStorage).items).toHaveLength(0));
    expect(container.querySelector('[data-notes="history-empty"]')).not.toBeNull();
  });

  it('перенос в корзину очищает историю версий заметки', () => {
    const initial = seed([{ id: 'n1', title: 'Удаляемая', body: 'текст', now: '2026-12-20T10:00:00.000Z' }]);
    let history = pushNoteHistory({ version: 1, items: [] }, initial.items[0], { now: '2026-12-20T10:01:00.000Z' });
    expect(writeNoteHistoryChecked(localStorage, history)).toBe(true);
    expect(readNoteHistory(localStorage).items).toHaveLength(1);

    const { container } = render(<ProfileNotesTab />);
    const del = container.querySelector('[data-note-id="n1"] [data-notes="delete"]') as HTMLElement;
    fireEvent.click(del);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="delete"]') as HTMLElement);
    expect(readNoteHistory(localStorage).items).toHaveLength(0);
  });
});

describe('ручной порядок и секции закреплённых', () => {
  it('секции pinned/others, сортировка «Вручную», кнопки ↑/↓ меняют порядок и сохраняют order', () => {
    seed([
      { id: 'p1', title: 'Закреп 1', body: 'a', pinned: true, now: '2026-12-20T10:03:00.000Z' },
      { id: 'p2', title: 'Закреп 2', body: 'b', pinned: true, now: '2026-12-20T10:04:00.000Z' },
      { id: 'n1', title: 'Обычная 1', body: 'c', now: '2026-12-20T10:01:00.000Z' },
      { id: 'n2', title: 'Обычная 2', body: 'd', now: '2026-12-20T10:02:00.000Z' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    expect(container.querySelector('[data-notes="pinned-section"]')).not.toBeNull();
    expect(container.querySelector('[data-notes="notes-section"]')).not.toBeNull();
    expect(itemIds(container)).toEqual(['p2', 'p1', 'n2', 'n1']);

    fireEvent.click(container.querySelector('[data-notes="sort-manual"][data-sort="manual"]') as HTMLElement);
    expect(localStorage.getItem('he_coach_notes_sort')).toBe('manual');
    expect(container.querySelectorAll('[data-notes="move-up"]')).toHaveLength(4);

    // Второй закреплённый поднимается на первое место.
    fireEvent.click(container.querySelector('[data-note-id="p1"] [data-notes="move-up"]') as HTMLElement);
    expect(itemIds(container)).toEqual(['p1', 'p2', 'n2', 'n1']);
    const storedAfterUp = readCoachNotes(localStorage);
    expect(storedAfterUp.items.find((n) => n.id === 'p1')?.order).toBe(0);
    expect(storedAfterUp.items.find((n) => n.id === 'p2')?.order).toBe(1);
    // Верхний закреплённый больше не двигается вверх.
    const upP1 = container.querySelector('[data-note-id="p1"] [data-notes="move-up"]') as HTMLButtonElement;
    expect(upP1.disabled).toBe(true);
    // Закреплённые не перескакивают в обычные: у p2 вниз нельзя.
    const downP2 = container.querySelector('[data-note-id="p2"] [data-notes="move-down"]') as HTMLButtonElement;
    expect(downP2.disabled).toBe(true);

    // Обычная n1 поднимается выше n2.
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="move-up"]') as HTMLElement);
    expect(itemIds(container)).toEqual(['p1', 'p2', 'n1', 'n2']);
    expect(readCoachNotes(localStorage).items.find((n) => n.id === 'n1')?.order).toBe(0);

    // Новая заметка в ручном порядке встаёт сверху своей группы.
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.change(titleInput(container), { target: { value: 'Новая ручная' } });
    saveBtn(container);
    const ids = itemIds(container);
    expect(ids.slice(0, 2)).toEqual(['p1', 'p2']);
    expect(ids[2]).not.toBe('n1');
    expect(ids.slice(2, 4).length).toBe(2);
    const savedNew = readCoachNotes(localStorage).items.find((n) => n.title === 'Новая ручная');
    expect(savedNew?.order).toBe(-1);
    expect(savedNew?.pinned).toBe(false);
  });
});

describe('EN-подписи новых возможностей', () => {
  it('переключатель Markdown, обратные ссылки, история и ручной порядок переводятся', () => {
    setLocale('en');
    seed([
      { id: 'target', title: 'Goal', body: 'goal text', now: '2026-12-20T10:02:00.000Z' },
      { id: 'src', title: 'Source', body: 'see [[Goal]]', now: '2026-12-20T10:01:00.000Z' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    const cardToggle = container.querySelector(
      '[data-notes="md-preview-toggle"][data-scope="card"][data-note-id="src"]',
    ) as HTMLElement;
    expect(cardToggle.textContent).toBe('Preview');
    expect(container.querySelector('[data-notes="backlinks"]')?.textContent).toContain('Backlinks');
    expect(container.querySelector('[data-notes="sort-manual"][data-sort="manual"]')?.textContent).toBe('Manual');
    fireEvent.click(cardToggle);
    expect(container.querySelector('[data-notes="md-preview"][data-scope="card"]')?.textContent).toContain('Goal');

    openEdit(container, 'src');
    const historyToggle = container.querySelector('[data-notes="history-toggle"]') as HTMLElement;
    expect(historyToggle.textContent).toContain('Version history');
    fireEvent.click(historyToggle);
    expect(container.querySelector('[data-notes="history-empty"]')?.textContent).toContain('No versions yet');
  });
});
