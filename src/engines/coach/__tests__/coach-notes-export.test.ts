/**
 * coach-notes-export.test.ts — экспорт/импорт заметок (JSON и Markdown).
 *
 * Проверяем:
 *  • JSON: `{ version, exportedAt, items }`, только живые заметки, метаданные
 *    вложений без байтов, чек-листы/теги/срок/приоритет сохраняются;
 *  • Markdown: `# Заметки`, экранирование разметки, теги/срок/приоритет/чек-лист/текст;
 *  • импорт: проверка формата/версии, нормализация, снятие вложений (байтов в
 *    JSON нет) с честным счётчиком;
 *  • слияние: существующие не заменяются, коллизия id → новый id, дубликаты
 *    пропускаются, повторный импорт идемпотентен, лимиты соблюдаются.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTES_MAX,
  addCoachNote,
  buildNotesExportJson,
  buildNotesMarkdown,
  emptyCoachNotes,
  mergeCoachNotesImport,
  parseNotesImport,
  trashCoachNote,
  type CoachNote,
  type CoachNotesStore,
} from '../coach-notes.engine';

const NOW = '2026-12-01T10:00:00.000Z';

const PHOTO = {
  id: 'a1',
  kind: 'photo' as const,
  mime: 'image/jpeg',
  size: 1234,
  name: 'scan.jpg',
  createdAt: NOW,
};

const seed = (): CoachNotesStore => {
  let s = addCoachNote(
    emptyCoachNotes(),
    {
      title: 'Колено *важное* #1',
      body: 'Не грузить > 100\nвторая строка',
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
    { id: 'n1', now: NOW },
  ).store;
  s = addCoachNote(s, { title: 'Общая', body: 'Без тегов' }, { id: 'n2', now: '2026-12-02T10:00:00.000Z' }).store;
  s = addCoachNote(s, { title: 'В корзине' }, { id: 'n3', now: '2026-12-03T10:00:00.000Z' }).store;
  s = trashCoachNote(s, 'n3', { now: '2026-12-04T10:00:00.000Z' });
  return s;
};

describe('buildNotesExportJson', () => {
  it('форма version/exportedAt/items: только живые заметки, поля и метаданные вложений', () => {
    const store = seed();
    const raw = buildNotesExportJson(store, new Date('2026-12-17T10:00:00.000Z'));
    const parsed = JSON.parse(raw) as { version: number; exportedAt: string; items: CoachNote[] };
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(parsed.items.map((n) => n.id).sort()).toEqual(['n1', 'n2']);
    const n1 = parsed.items.find((n) => n.id === 'n1')!;
    expect(n1).toMatchObject({
      title: 'Колено *важное* #1',
      body: 'Не грузить > 100\nвторая строка',
      athleteId: 'a1',
      pinned: true,
      dueAt: '2026-12-25',
      priority: 'high',
      tags: ['колено', 'зал'],
    });
    expect(n1.checklist).toEqual([
      { id: 'c1', text: 'Сделать МРТ', done: true },
      { id: 'c2', text: 'Показать врачу', done: false },
    ]);
    expect(n1.attachments).toEqual([PHOTO]);
    // Байтов/ base64 в экспорте нет — только метаданные.
    expect(raw).not.toContain('data:image');
    expect(raw).not.toContain('base64');
  });

  it('пустой стор экспортируется как валидный файл с пустым списком', () => {
    const parsed = JSON.parse(buildNotesExportJson(emptyCoachNotes())) as { version: number; items: unknown[] };
    expect(parsed.version).toBe(1);
    expect(parsed.items).toEqual([]);
  });
});

describe('buildNotesMarkdown', () => {
  it('заголовок, экранирование, теги, срок, приоритет, чек-лист и текст', () => {
    const md = buildNotesMarkdown(seed(), { athleteName: (id) => (id === 'a1' ? 'Иван' : id) });
    expect(md.startsWith('# Заметки\n')).toBe(true);
    expect(md).toContain('## Колено \\*важное\\* \\#1');
    expect(md).toContain('Атлет: Иван');
    expect(md).toContain('Закреплена');
    expect(md).toContain('Теги: #колено #зал');
    expect(md).toContain('Срок: 2026-12-25');
    expect(md).toContain('Приоритет: высокий');
    expect(md).toContain('- [x] Сделать МРТ');
    expect(md).toContain('- [ ] Показать врачу');
    expect(md).toContain('Не грузить > 100\nвторая строка');
    expect(md).toContain('Вложения (файлы не входят в Markdown): фото «scan.jpg» (1234 Б)');
    // Корзина в Markdown не попадает.
    expect(md).not.toContain('В корзине');
    expect(md).toContain('## Общая');
  });

  it('пустой стор — честная заглушка', () => {
    const md = buildNotesMarkdown(emptyCoachNotes());
    expect(md).toContain('# Заметки');
    expect(md).toContain('Заметок пока нет');
  });
});

describe('parseNotesImport', () => {
  it('отклоняет битый JSON, чужую версию, пустой и невалидный список', () => {
    const bad: Array<[string, string]> = [
      ['не json', 'JSON'],
      [JSON.stringify([]), 'не похож'],
      [JSON.stringify({ items: [] }), 'версии'],
      [JSON.stringify({ version: 2, items: [] }), 'версия'],
      [JSON.stringify({ version: 1, items: 'нет' }), 'списка заметок'],
      [JSON.stringify({ version: 1, items: [] }), 'нет заметок'],
      [JSON.stringify({ version: 1, items: [{ id: '', title: '', body: '' }] }), 'корректных заметок'],
    ];
    for (const [text, expected] of bad) {
      const res = parseNotesImport(text);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain(expected);
    }
  });

  it('нормализует заметки, снимает вложения и сообщает skipped/attachmentsDropped', () => {
    const store = seed();
    const raw = buildNotesExportJson(store, new Date('2026-12-17T10:00:00.000Z'));
    const parsedObj = JSON.parse(raw) as { version: number; items: unknown[] };
    const withBroken = {
      version: parsedObj.version,
      items: [...parsedObj.items, { id: '', title: '', body: '' }],
    };
    const res = parseNotesImport(JSON.stringify(withBroken));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items.map((n) => n.id).sort()).toEqual(['n1', 'n2']);
    expect(res.skipped).toBe(1);
    expect(res.attachmentsDropped).toBe(1);
    const n1 = res.items.find((n) => n.id === 'n1')!;
    expect(n1.attachments).toBeUndefined();
    expect(n1.tags).toEqual(['колено', 'зал']);
    expect(n1.dueAt).toBe('2026-12-25');
    expect(n1.priority).toBe('high');
    expect(n1.checklist).toHaveLength(2);
  });
});

describe('mergeCoachNotesImport', () => {
  it('добавляет новые, коллизию id с другим содержимым переименовывает, существующие не трогает', () => {
    const current = addCoachNote(emptyCoachNotes(), { title: 'Старая' }, { id: 'n1', now: NOW }).store;
    const incomingRes = parseNotesImport(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'n1', title: 'Другая версия', body: 'новый текст' },
          { id: 'n2', title: 'Совсем новая' },
        ],
      }),
    );
    expect(incomingRes.ok).toBe(true);
    if (!incomingRes.ok) return;
    const merged = mergeCoachNotesImport(current, incomingRes.items);
    expect(merged.added).toBe(2);
    expect(merged.renamed).toBe(1);
    expect(merged.duplicates).toBe(0);
    expect(merged.store.items.map((n) => n.id).sort()).toEqual(['n1', 'n1_imp', 'n2']);
    // Существующая заметка не заменена.
    expect(merged.store.items.find((n) => n.id === 'n1')?.title).toBe('Старая');
    expect(merged.store.items.find((n) => n.id === 'n1_imp')?.title).toBe('Другая версия');
    // Вход не мутирован.
    expect(current.items).toHaveLength(1);
  });

  it('одинаковый id с тем же содержимым — дубликат; повторный импорт идемпотентен', () => {
    const store = seed();
    const raw = buildNotesExportJson(store, new Date('2026-12-17T10:00:00.000Z'));
    const parsed = parseNotesImport(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Тот же стор: всё уже есть (но у n1 в сторе есть вложения, а импорт без них —
    // отпечаток не включает вложения, поэтому это дубликат).
    const same = mergeCoachNotesImport(store, parsed.items);
    expect(same.added).toBe(0);
    expect(same.duplicates).toBe(2);
    expect(same.store).toBe(store);

    // Пустой стор → импорт, затем повторный импорт того же файла не добавляет копий.
    const first = mergeCoachNotesImport(emptyCoachNotes(), parsed.items);
    expect(first.added).toBe(2);
    const second = mergeCoachNotesImport(first.store, parsed.items);
    expect(second.added).toBe(0);
    expect(second.duplicates).toBe(2);
    expect(second.store.items).toHaveLength(2);

    // Изменённая заметка с занятым id: первый импорт переименовывает, второй — дубликат.
    const changed = parseNotesImport(
      JSON.stringify({
        version: 1,
        items: [{ id: 'n1', title: 'Изменённая', body: 'новое' }],
      }),
    );
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    const third = mergeCoachNotesImport(first.store, changed.items);
    expect(third.added).toBe(1);
    expect(third.renamed).toBe(1);
    const fourth = mergeCoachNotesImport(third.store, changed.items);
    expect(fourth.added).toBe(0);
    expect(fourth.duplicates).toBe(1);
    expect(fourth.store.items).toHaveLength(3);
  });

  it('дубликат по содержимому пропускается независимо от id; два входящих с разными id — добавляется один', () => {
    const current = addCoachNote(
      emptyCoachNotes(),
      { title: 'Колено', body: 'не грузить' },
      { id: 'a', now: NOW },
    ).store;
    const incomingRes = parseNotesImport(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'b', title: 'Колено', body: 'не грузить' },
          { id: 'c', title: 'Колено', body: 'не грузить' },
        ],
      }),
    );
    expect(incomingRes.ok).toBe(true);
    if (!incomingRes.ok) return;
    const incoming = incomingRes.items;

    // Существующая заметка с id a и входящая с id b, но тем же содержимым — дубликат.
    const existing = mergeCoachNotesImport(current, incoming);
    expect(existing.added).toBe(0);
    expect(existing.duplicates).toBe(2);
    expect(existing.store).toBe(current);

    // Два входящих с разными id и одинаковым содержимым: добавляется только один.
    const fromEmpty = mergeCoachNotesImport(emptyCoachNotes(), incoming);
    expect(fromEmpty.added).toBe(1);
    expect(fromEmpty.duplicates).toBe(1);
    expect(fromEmpty.store.items).toHaveLength(1);

    // Повторный импорт того же файла (id уже другие) идемпотентен.
    const again = mergeCoachNotesImport(fromEmpty.store, incoming);
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(2);
    expect(again.store).toBe(fromEmpty.store);
  });

  it('уважает лимит живых заметок', () => {
    let current = emptyCoachNotes();
    for (let i = 0; i < COACH_NOTES_MAX; i++) {
      current = addCoachNote(current, { title: `N${i}` }, { id: `n${i}`, now: NOW }).store;
    }
    const incoming: CoachNote[] = [
      {
        id: 'extra',
        title: 'Лишняя',
        body: '',
        athleteId: null,
        week: null,
        pinned: false,
        dueAt: null,
        priority: 'normal',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    const res = mergeCoachNotesImport(current, incoming);
    expect(res.added).toBe(0);
    expect(res.dropped).toBe(1);
    expect(res.store).toBe(current);
  });
});
