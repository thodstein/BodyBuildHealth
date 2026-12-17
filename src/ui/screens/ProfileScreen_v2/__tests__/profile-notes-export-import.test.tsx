/**
 * profile-notes-export-import.test.tsx — экспорт/импорт заметок профиля.
 *
 * Проверяем:
 *  • экспорт JSON (version/exportedAt/items, только живые заметки, метаданные
 *    вложений без байтов) и Markdown (# Заметки, экранирование, теги/срок/
 *    чек-лист/текст) через saveTextFileApk + честный тост через toastStore;
 *  • ошибка сохранения файла — честный error-тост, не «сохранено»;
 *  • импорт в два шага: файл → inline-подтверждение (без native confirm) →
 *    слияние; до подтверждения ничего не пишется; кнопки 44px;
 *  • коллизия id → новый id, дубликаты пропускаются, повторный импорт идемпотентен,
 *    вложения из JSON не восстанавливаются и это сказано;
 *  • битые/чужие файлы отклоняются тостом, состояние не меняется;
 *  • отказ записи (квота) честно показывается, превью остаётся.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { toastStore } from '../../../../core/toast';
import {
  COACH_NOTES_KEY,
  addCoachNote,
  emptyCoachNotes,
  readCoachNotes,
  trashCoachNote,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { buildNotesExportJson } from '../../../../engines/coach/coach-notes.engine';

const share = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime: string }[],
  outcome: 'saved' as 'saved' | 'failed' | 'shared' | 'copied',
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    share.calls.push({ name, text, mime: mime ?? '' });
    return share.outcome;
  }),
  copyOrShareText: vi.fn(async () => 'copied'),
  saveBlobApk: vi.fn(async () => 'saved'),
  shareOutcomeLabel: (o: string) =>
    o === 'saved'
      ? '💾 Сохранено'
      : o === 'copied'
        ? '📋 Скопировано'
        : o === 'shared'
          ? '📤 Отправлено'
          : '⚠ Не удалось',
}));

const notify = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notify.queue,
  };
});

import { ProfileNotesTab } from '../ProfileNotesTab';

const PHOTO = {
  id: 'a1',
  kind: 'photo' as const,
  mime: 'image/jpeg',
  size: 1234,
  name: 'scan.jpg',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const seed = () => {
  let s = emptyCoachNotes();
  s = addCoachNote(
    s,
    {
      title: 'Колено *важное* #1',
      body: 'Не грузить > 100',
      athleteId: 'a1',
      pinned: true,
      dueAt: '2026-12-25',
      priority: 'high',
      tags: ['колено', 'зал'],
      checklist: [
        { id: 'c1', text: 'Сделать МРТ', done: true },
        { id: 'c2', text: 'Показать врачу', done: false },
      ],
      attachments: [PHOTO],
    },
    { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
  ).store;
  s = addCoachNote(
    s,
    { title: 'Общая', body: 'Заметка без тегов' },
    { id: 'n2', now: '2026-12-02T10:00:00.000Z' },
  ).store;
  s = addCoachNote(s, { title: 'В корзине' }, { id: 'n3', now: '2026-12-03T10:00:00.000Z' }).store;
  s = trashCoachNote(s, 'n3', { now: '2026-12-04T10:00:00.000Z' });
  writeCoachNotes(localStorage, s);
};

const importFile = (container: HTMLElement, content: string, name = 'notes.json') => {
  const file = new File([content], name, { type: 'application/json' });
  fireEvent.change(container.querySelector('[data-notes="import-file"]') as HTMLElement, {
    target: { files: [file] },
  });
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
  share.outcome = 'saved';
  notify.queue.mockClear();
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('экспорт заметок', () => {
  it('JSON: version/exportedAt/items, только живые заметки, файл через apk-share + тост', async () => {
    seed();
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      fireEvent.click(container.querySelector('[data-notes="export-json"]') as HTMLElement);
      await waitFor(() => expect(share.calls).toHaveLength(1));
      const call = share.calls[0];
      expect(call.name).toMatch(/^notes-\d{4}-\d{2}-\d{2}\.json$/);
      expect(call.mime).toContain('application/json');
      const parsed = JSON.parse(call.text) as {
        version: number;
        exportedAt: string;
        items: Array<Record<string, unknown>>;
      };
      expect(parsed.version).toBe(1);
      expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false);
      expect(parsed.items.map((n) => n.id).sort()).toEqual(['n1', 'n2']);
      const n1 = parsed.items.find((n) => n.id === 'n1')!;
      expect(n1).toMatchObject({
        title: 'Колено *важное* #1',
        dueAt: '2026-12-25',
        priority: 'high',
        tags: ['колено', 'зал'],
        pinned: true,
      });
      expect(n1.checklist).toHaveLength(2);
      // Только метаданные вложения, без байтов/base64.
      expect(n1.attachments).toEqual([PHOTO]);
      expect(call.text).not.toContain('base64');
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'success' && t.message.includes('Заметки экспортированы'))).toBe(true),
      );
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('💾 Сохранено'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('Markdown: # Заметки, экранирование заголовка, теги/срок/чек-лист/текст, .md + тост', async () => {
    seed();
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      fireEvent.click(container.querySelector('[data-notes="export-md"]') as HTMLElement);
      await waitFor(() => expect(share.calls).toHaveLength(1));
      const call = share.calls[0];
      expect(call.name).toMatch(/^notes-\d{4}-\d{2}-\d{2}\.md$/);
      expect(call.mime).toContain('text/markdown');
      expect(call.text.startsWith('# Заметки\n')).toBe(true);
      expect(call.text).toContain('## Колено \\*важное\\* \\#1');
      expect(call.text).toContain('Теги: #колено #зал');
      expect(call.text).toContain('Срок: 2026-12-25');
      expect(call.text).toContain('Приоритет: высокий');
      expect(call.text).toContain('- [x] Сделать МРТ');
      expect(call.text).toContain('- [ ] Показать врачу');
      expect(call.text).toContain('Не грузить > 100');
      expect(call.text).toContain('## Общая');
      expect(call.text).not.toContain('В корзине');
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'success' && t.message.includes('Markdown'))).toBe(true),
      );
    } finally {
      unsub();
    }
  });

  it('ошибка сохранения файла честно показывается тостом, а не «сохранено»', async () => {
    seed();
    share.outcome = 'failed';
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      fireEvent.click(container.querySelector('[data-notes="export-json"]') as HTMLElement);
      await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
      expect(toasts.some((t) => t.type === 'success')).toBe(false);
    } finally {
      unsub();
    }
  });

  it('кнопки экспорта/импорта — тап-таргеты не меньше 44px', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    for (const hook of ['export-json', 'export-md', 'import-trigger']) {
      const el = container.querySelector(`[data-notes="${hook}"]`) as HTMLElement;
      expect(el).not.toBeNull();
      expect(el.style.minHeight).toBe('44px');
    }
    expect(container.querySelector('[data-notes="import-file"]')).not.toBeNull();
  });
});

describe('импорт заметок', () => {
  it('два шага: файл → подтверждение → слияние; до подтверждения ничего не пишется', async () => {
    seed();
    const exported = buildNotesExportJson(readCoachNotes(localStorage));
    localStorage.clear();
    cleanup();

    const { container } = render(<ProfileNotesTab />);
    importFile(container, exported);
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    expect(readCoachNotes(localStorage).items).toHaveLength(0);
    const counts = container.querySelector('[data-notes="import-counts"]')?.textContent ?? '';
    expect(counts).toContain('Будет добавлено: 2');

    const { toasts, unsub } = captureToasts();
    try {
      const confirm = container.querySelector('[data-notes="import-confirm"]') as HTMLElement;
      expect(confirm.style.minHeight).toBe('44px');
      fireEvent.click(confirm);
      const saved = readCoachNotes(localStorage).items;
      expect(saved.map((n) => n.title).sort()).toEqual(['Колено *важное* #1', 'Общая']);
      // Вложения из JSON не восстанавливаются (байтов в файле нет) — это сказано в тосте.
      expect(saved.every((n) => !n.attachments || n.attachments.length === 0)).toBe(true);
      expect(notify.queue).toHaveBeenCalled();
      expect(container.querySelector('[data-notes="import-preview"]')).toBeNull();
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('Добавлено заметок: 2'))).toBe(true);
      expect(toasts.some((t) => t.message.includes('без вложений: 1'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('коллизия id: дубликат пропускается, изменённая заметка получает новый id, новая добавляется', async () => {
    seed();
    const exported = JSON.parse(buildNotesExportJson(readCoachNotes(localStorage))) as {
      version: number;
      items: Array<Record<string, unknown>>;
    };
    const n1 = exported.items.find((n) => n.id === 'n1')!;
    const n2 = exported.items.find((n) => n.id === 'n2')!;
    const payload = {
      version: 1,
      items: [
        n1, // тот же id и содержимое — дубликат
        { ...n2, title: 'Общая (новая версия)', body: 'изменено' }, // id тот же, содержимое другое
        {
          id: 'n9',
          title: 'Совсем новая',
          body: '',
          athleteId: null,
          week: null,
          pinned: false,
          dueAt: null,
          priority: 'normal',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    };
    const { container } = render(<ProfileNotesTab />);
    importFile(container, JSON.stringify(payload));
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    const counts = container.querySelector('[data-notes="import-counts"]')?.textContent ?? '';
    expect(counts).toContain('Будет добавлено: 2');
    expect(counts).toContain('с новыми id: 1');
    expect(counts).toContain('уже были: 1');

    const { unsub } = captureToasts();
    try {
      fireEvent.click(container.querySelector('[data-notes="import-confirm"]') as HTMLElement);
    } finally {
      unsub();
    }
    const items = readCoachNotes(localStorage).items;
    expect(items.map((n) => n.id).sort()).toEqual(['n1', 'n2', 'n2_imp', 'n3', 'n9'].sort());
    // Существующая заметка не заменена.
    expect(items.find((n) => n.id === 'n2')?.title).toBe('Общая');
    expect(items.find((n) => n.id === 'n2_imp')?.title).toBe('Общая (новая версия)');
    expect(items.find((n) => n.id === 'n2_imp')?.body).toBe('изменено');

    // Повторный импорт того же файла ничего не добавляет (идемпотентность).
    const before = localStorage.getItem(COACH_NOTES_KEY);
    importFile(container, JSON.stringify(payload));
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    expect(container.querySelector('[data-notes="import-counts"]')?.textContent).toContain('Будет добавлено: 0');
    const confirm = container.querySelector('[data-notes="import-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(localStorage.getItem(COACH_NOTES_KEY)).toBe(before);
  });

  it('дубликат по содержимому с другим id не добавляется и показан как «уже были»', async () => {
    seed();
    const exported = JSON.parse(buildNotesExportJson(readCoachNotes(localStorage))) as {
      version: number;
      items: Array<Record<string, unknown>>;
    };
    const n2 = exported.items.find((n) => n.id === 'n2')!;
    const { container } = render(<ProfileNotesTab />);
    importFile(container, JSON.stringify({ version: 1, items: [{ ...n2, id: 'n2-другой-id' }] }));
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    const counts = container.querySelector('[data-notes="import-counts"]')?.textContent ?? '';
    expect(counts).toContain('Будет добавлено: 0');
    expect(counts).toContain('уже были: 1');
    const confirm = container.querySelector('[data-notes="import-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });

  it('«Отмена» на шаге подтверждения ничего не пишет', async () => {
    seed();
    const exported = buildNotesExportJson(readCoachNotes(localStorage));
    localStorage.clear();
    cleanup();
    const { container } = render(<ProfileNotesTab />);
    importFile(container, exported);
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-notes="import-cancel"]') as HTMLElement);
    expect(container.querySelector('[data-notes="import-preview"]')).toBeNull();
    expect(readCoachNotes(localStorage).items).toHaveLength(0);
  });

  it('чужие и битые файлы отклоняются тостом, состояние не меняется', async () => {
    const { container } = render(<ProfileNotesTab />);
    const { toasts, unsub } = captureToasts();
    try {
      for (const [content, expected] of [
        ['не json', 'JSON'],
        [JSON.stringify({ version: 2, items: [] }), 'версия'],
        [JSON.stringify({ version: 1, items: 'нет' }), 'списка заметок'],
        [JSON.stringify({ version: 1, items: [] }), 'нет заметок'],
        [JSON.stringify({ version: 1, items: [{ id: '', title: '', body: '' }] }), 'корректных заметок'],
      ] as const) {
        const before = toasts.length;
        importFile(container, content);
        await waitFor(() => expect(toasts.length).toBeGreaterThan(before));
        const last = toasts[toasts.length - 1];
        expect(last.type).toBe('error');
        expect(last.message).toContain(expected);
        expect(container.querySelector('[data-notes="import-preview"]')).toBeNull();
      }
      expect(readCoachNotes(localStorage).items).toHaveLength(0);
    } finally {
      unsub();
    }
  });

  it('отказ записи (квота) честно показывается и не меняет хранилище', async () => {
    const payload = buildNotesExportJson(
      addCoachNote(emptyCoachNotes(), { title: 'Из файла', body: 'текст' }, { id: 'imp', now: '2026-12-01T10:00:00Z' })
        .store,
    );
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_NOTES_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      importFile(container, payload);
      await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-notes="import-confirm"]') as HTMLElement);
      expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('не сохранено');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('не сохранён'))).toBe(true);
      expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull();
      expect(real.getItem(COACH_NOTES_KEY)).toBeNull();
    } finally {
      unsub();
      spy.mockRestore();
    }
  });

  it('повреждённое значение сохраняется в резервную копию перед импортом', async () => {
    const corrupt = '{ это не json';
    localStorage.setItem(COACH_NOTES_KEY, corrupt);
    const payload = buildNotesExportJson(
      addCoachNote(emptyCoachNotes(), { title: 'После повреждения' }, { id: 'imp' }).store,
    );
    const { container } = render(<ProfileNotesTab />);
    importFile(container, payload);
    await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-notes="import-confirm"]') as HTMLElement);
    expect(localStorage.getItem('he_coach_notes_damaged')).toBe(corrupt);
    expect(readCoachNotes(localStorage).items[0]).toMatchObject({ id: 'imp', title: 'После повреждения' });
  });
});
