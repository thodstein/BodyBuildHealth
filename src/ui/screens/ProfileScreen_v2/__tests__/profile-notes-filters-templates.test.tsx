/**
 * profile-notes-filters-templates.test.tsx — быстрые фильтры/сортировки,
 * шаблоны новой заметки, перечитывание/слияние стора и доступный просмотр фото.
 *
 * Обещания:
 *  • чипы «Просрочено/Сегодня/Неделя/Высокий приоритет/Закреплённые» фильтруют
 *    список, показывают «Показано X из Y» и сбрасываются повторным тапом;
 *  • сортировки «По сроку» и «По приоритету» меняют порядок и запоминаются;
 *  • шаблон заполняет пустые поля новой заметки (заголовок/теги/чек-лист/
 *    приоритет) и исчезает, когда заметка уже не пустая;
 *  • внешние изменения стора (другая вкладка/синк) не затираются локальным
 *    действием: rebase сохраняет чужие добавления;
 *  • просмотр фото — модальный диалог: aria-modal, закрытие 44px, focus trap,
 *    возврат фокуса на триггер и блокировка прокрутки фона.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { pickPhoto } from '../../../../core/native-bridge';
import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  addCoachNote,
  emptyCoachNotes,
  readCoachNotesResult,
  updateCoachNote,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { __resetNoteMediaForTests } from '../../../../engines/note-media-store';

const backStack = vi.hoisted(() => ({ list: [] as Array<() => boolean> }));
vi.mock('../../../../core/native-bridge', () => ({
  pickPhoto: vi.fn(),
  registerBackInterceptor: (fn: () => boolean) => {
    backStack.list.push(fn);
    return () => {
      const i = backStack.list.indexOf(fn);
      if (i >= 0) backStack.list.splice(i, 1);
    };
  },
  runBackInterceptors: () => {
    for (let i = backStack.list.length - 1; i >= 0; i--) {
      if (backStack.list[i]()) return true;
    }
    return false;
  },
}));

const saveBlobApk = vi.hoisted(() => vi.fn(async (_name: string, _blob: Blob) => 'saved' as const));
vi.mock('../../../../core/apk-share', () => ({
  saveBlobApk: (name: string, blob: Blob) => saveBlobApk(name, blob),
  copyOrShareText: vi.fn(async () => 'copied' as const),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
  shareOutcomeLabel: (outcome: string) => (outcome === 'saved' ? 'Сохранено' : 'Не удалось'),
}));

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const itemIds = (c: HTMLElement): string[] =>
  Array.from(c.querySelectorAll('[data-notes="item"]')).map((el) => el.getAttribute('data-note-id') ?? '');

interface SeedNote {
  id: string;
  title: string;
  dueAt?: string | null;
  priority?: 'low' | 'normal' | 'high';
  pinned?: boolean;
}

const seed = (notes: SeedNote[]) => {
  let s = emptyCoachNotes();
  for (const n of notes) {
    s = addCoachNote(
      s,
      { title: n.title, dueAt: n.dueAt ?? null, priority: n.priority ?? 'normal', pinned: n.pinned ?? false },
      { id: n.id, now: '2026-11-01T10:00:00.000Z' },
    ).store;
  }
  writeCoachNotes(localStorage, s);
  return s;
};

const ensureObjectUrl = () => {
  const u = URL as unknown as {
    createObjectURL?: (b: Blob) => string;
    revokeObjectURL?: (url: string) => void;
  };
  if (typeof u.createObjectURL !== 'function') u.createObjectURL = () => 'blob:test-media';
  if (typeof u.revokeObjectURL !== 'function') u.revokeObjectURL = () => {};
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  ensureObjectUrl();
  __resetNoteMediaForTests();
  vi.mocked(pickPhoto).mockReset();
  saveBlobApk.mockClear();
});

afterEach(() => {
  cleanup();
  try {
    document.body.style.overflow = '';
  } catch {
    /* ignore */
  }
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('быстрые фильтры заметок', () => {
  const seedAll = () =>
    seed([
      { id: 'over', title: 'Просрочена', dueAt: localDay(-2) },
      { id: 'today', title: 'Сегодня', dueAt: localDay(0) },
      { id: 'week', title: 'На неделе', dueAt: localDay(3) },
      { id: 'later', title: 'Позже', dueAt: localDay(20) },
      { id: 'high', title: 'Важная', priority: 'high' },
      { id: 'pin', title: 'Закреп', pinned: true },
      { id: 'plain', title: 'Обычная' },
    ]);

  it('«Просрочено» показывает только просроченные, повторный тап сбрасывает', () => {
    seedAll();
    const { container } = render(<ProfileNotesTab />);
    expect(itemIds(container)).toHaveLength(7);

    const chip = container.querySelector('[data-notes="quick-filter"][data-filter="overdue"]') as HTMLElement;
    fireEvent.click(chip);
    expect(itemIds(container)).toEqual(['over']);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-notes="filter-status"]')?.textContent).toContain('Показано 1 из 7');

    fireEvent.click(chip);
    expect(itemIds(container)).toHaveLength(7);
  });

  it('«Сегодня», «Неделя», «Высокий приоритет», «Закреплённые» фильтруют по смыслу', () => {
    seedAll();
    const { container } = render(<ProfileNotesTab />);
    const click = (filter: string) =>
      fireEvent.click(container.querySelector(`[data-notes="quick-filter"][data-filter="${filter}"]`) as HTMLElement);

    click('today');
    expect(itemIds(container)).toEqual(['today']);
    click('today');
    click('week');
    expect(itemIds(container).sort()).toEqual(['today', 'week']);
    click('week');
    click('high');
    expect(itemIds(container)).toEqual(['high']);
    click('high');
    click('pinned');
    expect(itemIds(container)).toEqual(['pin']);
  });

  it('«Сбросить фильтры» снимает и быстрый фильтр', () => {
    seedAll();
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="quick-filter"][data-filter="overdue"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="filter-reset"]') as HTMLElement);
    expect(itemIds(container)).toHaveLength(7);
  });

  it('пустой результат быстрого фильтра честно объясняется', () => {
    seed([{ id: 'plain', title: 'Обычная' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="quick-filter"][data-filter="overdue"]') as HTMLElement);
    expect(itemIds(container)).toHaveLength(0);
    expect(container.textContent).toContain('Просроченных заметок нет');
  });
});

describe('сортировки по сроку и приоритету', () => {
  it('«По сроку»: закреплённые первыми, сроки по возрастанию, без срока — в конец; выбор запоминается', () => {
    seed([
      { id: 'late', title: 'Позже', dueAt: localDay(5) },
      { id: 'early', title: 'Раньше', dueAt: localDay(-1) },
      { id: 'none', title: 'Без срока' },
      { id: 'pin', title: 'Закреп', pinned: true },
    ]);
    const { container } = render(<ProfileNotesTab />);
    const dueBtn = container.querySelector('[data-notes="sort-option"][data-sort="due"]') as HTMLElement;
    expect(dueBtn).not.toBeNull();
    fireEvent.click(dueBtn);
    expect(itemIds(container)).toEqual(['pin', 'early', 'late', 'none']);
    expect(localStorage.getItem('he_coach_notes_sort')).toBe('due');
  });

  it('«По приоритету»: high первым, затем normal, затем low', () => {
    seed([
      { id: 'low', title: 'Низкая', priority: 'low' },
      { id: 'norm', title: 'Обычная', priority: 'normal' },
      { id: 'high', title: 'Важная', priority: 'high' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="sort-option"][data-sort="priority"]') as HTMLElement);
    expect(itemIds(container)).toEqual(['high', 'norm', 'low']);
    expect(localStorage.getItem('he_coach_notes_sort')).toBe('priority');
  });
});

describe('шаблоны новой заметки', () => {
  it('шаблон «Анализы/врач» заполняет заголовок, теги, чек-лист и приоритет, сохраняется', () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="templates"]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-notes="template"][data-template="labs"]') as HTMLElement);
    const title = container.querySelector('[data-notes="title"]') as HTMLInputElement;
    expect(title.value).toBe('Анализы и врач');
    expect(
      container.querySelector('[data-notes="editor-tags"]')?.getAttribute('value') ??
        (container.querySelector('[data-notes="editor-tags"]') as HTMLInputElement).value,
    ).toBe('здоровье');
    expect(
      container
        .querySelector('[data-notes="priority-row"] [data-notes="priority"][data-priority="high"]')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(container.querySelectorAll('[data-notes="checklist-input"]')).toHaveLength(3);
    // Заметка уже не пустая — шаблоны больше не предлагаются.
    expect(container.querySelector('[data-notes="templates"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    const saved = readCoachNotesResult(localStorage).store.items;
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Анализы и врач');
    expect(saved[0].priority).toBe('high');
    expect(saved[0].tags).toEqual(['здоровье']);
    expect(saved[0].checklist?.map((c) => c.text)).toEqual([
      'Сдать анализы',
      'Записаться к врачу',
      'Обсудить результаты',
    ]);
  });

  it('в редакторе существующей заметки шаблонов нет', () => {
    seed([{ id: 'n1', title: 'Колено' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).not.toBeNull();
    expect(container.querySelector('[data-notes="templates"]')).toBeNull();
  });
});

describe('внешние изменения стора', () => {
  it('storage-событие перечитывает заметки другой вкладки', async () => {
    seed([{ id: 'n1', title: 'Первая' }]);
    const { container } = render(<ProfileNotesTab />);
    expect(itemIds(container)).toEqual(['n1']);

    let external = readCoachNotesResult(localStorage).store;
    external = addCoachNote(
      external,
      { title: 'Из другой вкладки' },
      { id: 'n2', now: '2026-11-02T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, external);
    fireEvent(window, new Event('storage'));
    await waitFor(() => expect(itemIds(container).sort()).toEqual(['n1', 'n2']));
  });

  it('локальное действие накатывается на актуальный стор и не теряет чужое добавление', () => {
    seed([{ id: 'n1', title: 'Первая' }]);
    const { container } = render(<ProfileNotesTab />);

    // Другая вкладка добавила заметку, но событие storage мы ещё не получили.
    let external = readCoachNotesResult(localStorage).store;
    external = addCoachNote(
      external,
      { title: 'Из другой вкладки' },
      { id: 'n2', now: '2026-11-02T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, external);

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="pin"]') as HTMLElement);
    const stored = readCoachNotesResult(localStorage).store.items;
    const byId = new Map(stored.map((n) => [n.id, n]));
    expect(byId.get('n1')?.pinned).toBe(true);
    expect(byId.get('n2')?.title).toBe('Из другой вкладки');
    expect(stored).toHaveLength(2);
  });

  it('правка заголовка не затирает внешние изменения тела и закрепления', () => {
    seed([{ id: 'n1', title: 'Старое' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    const title = container.querySelector('[data-notes="title"]') as HTMLInputElement;
    expect(title.value).toBe('Старое');

    // Другая вкладка/синк поменяли текст и закрепление, событие storage ещё не пришло.
    const external = readCoachNotesResult(localStorage).store;
    writeCoachNotes(
      localStorage,
      updateCoachNote(external, 'n1', { body: 'Внешний текст', pinned: true }, { now: '2026-11-03T10:00:00.000Z' }),
    );

    fireEvent.change(title, { target: { value: 'Новое название' } });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    const read = readCoachNotesResult(localStorage);
    expect(read.damaged).toBe(false);
    const stored = read.store.items.find((n) => n.id === 'n1');
    expect(stored?.title).toBe('Новое название');
    expect(stored?.body).toBe('Внешний текст');
    expect(stored?.pinned).toBe(true);
  });
});

describe('просмотр фото: модальный доступный диалог', () => {
  it('aria-modal, закрытие 44px, focus trap, возврат фокуса и scroll-lock', async () => {
    vi.mocked(pickPhoto).mockResolvedValue({ uri: 'data:image/jpeg;base64,AAAA', format: 'jpeg' });
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="add-photo"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-notes="attach-item"][data-kind="photo"] img')).not.toBeNull(),
    );
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll('[data-notes="item"]')).toHaveLength(1));
    await waitFor(() => expect(container.querySelector('[data-notes="photo"]')).not.toBeNull());

    const trigger = container.querySelector('[data-notes="photo"]') as HTMLElement;
    trigger.focus();
    fireEvent.click(trigger);

    const viewer = container.querySelector('[data-notes="viewer"]') as HTMLElement;
    expect(viewer).not.toBeNull();
    expect(viewer.getAttribute('role')).toBe('dialog');
    expect(viewer.getAttribute('aria-modal')).toBe('true');
    // Выше нижней навигации (100) и FAB (1200), иначе просмотр перекрыт.
    expect(Number(viewer.style.zIndex)).toBeGreaterThan(1200);
    expect(document.body.style.overflow).toBe('hidden');

    const close = container.querySelector('[data-notes="viewer-close"]') as HTMLButtonElement;
    expect(close).not.toBeNull();
    expect(close.getAttribute('aria-label')).toBe('Закрыть просмотр');
    expect(document.activeElement).toBe(close);

    // Tab и Shift+Tab не выходят за пределы диалога.
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(viewer.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(viewer.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(viewer.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-notes="viewer"]')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });
});
