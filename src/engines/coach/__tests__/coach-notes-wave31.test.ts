/**
 * coach-notes-wave31.test.ts — волна 31 для заметок:
 *  • безопасный Markdown-предпросмотр (`parseNoteMarkdown`): заголовки, жирный/
 *    курсив, списки/чекбоксы, ссылки только http(s)/mailto, код, цитаты; сырой
 *    HTML и javascript:-ссылки остаются текстом;
 *  • вики-ссылки `[[Заголовок]]` в теле/чек-листе/таблицах, поиск заметки по
 *    нормализованному заголовку и обратные ссылки (locked/удалённые скрыты);
 *  • история версий (`he_coach_notes_history_v1`): снимки, лимиты 100×10,
 *    терпимый разбор, приватность locked/удалённых, восстановление;
 *  • ручной порядок (`sort: 'manual'`, поле `order`): нормализация, сортировка,
 *    `moveCoachNote`/`nextCoachNoteOrder`, сохранение во всех путях.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTE_HISTORY_MAX_NOTES,
  COACH_NOTE_HISTORY_MAX_VERSIONS,
  COACH_NOTE_ORDER_MAX,
  COACH_NOTE_ORDER_MIN,
  COACH_NOTES_HISTORY_KEY,
  addCoachNote,
  buildNotesExportJson,
  clearNoteHistory,
  collectNoteBacklinks,
  duplicateCoachNote,
  emptyCoachNoteHistory,
  emptyCoachNotes,
  extractNoteWikiLinks,
  findNoteByTitle,
  mergeCoachNotesImport,
  moveCoachNote,
  nextCoachNoteOrder,
  normalizeNoteOrder,
  parseCoachNotes,
  parseNoteHistory,
  parseNoteMarkdown,
  parseNotesImport,
  pushNoteHistory,
  readNoteHistory,
  rebaseCoachNotes,
  restoreNoteFromHistory,
  serializeCoachNotes,
  serializeNoteHistory,
  sortCoachNotes,
  updateCoachNote,
  writeNoteHistoryChecked,
  type CoachNote,
  type CoachNoteHistoryStore,
  type CoachNotesStore,
} from '../coach-notes.engine';

const NOW = '2026-12-21T10:00:00.000Z';
const LATER = '2026-12-21T11:00:00.000Z';
const LATER2 = '2026-12-21T12:00:00.000Z';

const storeOf = (...notes: CoachNote[]): CoachNotesStore => ({
  version: 1,
  items: notes.map((n, i) => {
    const defaults: Omit<CoachNote, 'id' | 'title' | 'body'> = {
      createdAt: `2026-12-20T10:0${i}:00.000Z`,
      updatedAt: `2026-12-20T10:0${i}:00.000Z`,
      athleteId: null,
      week: null,
      pinned: false,
      dueAt: null,
      priority: 'normal',
    };
    return { ...defaults, ...n };
  }),
});

const note = (over: Partial<CoachNote> & { id: string }): CoachNote => ({
  title: '',
  body: '',
  createdAt: NOW,
  updatedAt: NOW,
  athleteId: null,
  week: null,
  pinned: false,
  dueAt: null,
  priority: 'normal',
  ...over,
});

describe('Markdown-предпросмотр: структурный разбор без HTML', () => {
  it('разбирает заголовки, абзацы, списки, задачи, код, цитату и разделитель', () => {
    const blocks = parseNoteMarkdown(
      [
        '# Заголовок',
        '',
        'Текст с **жирным**, *курсивом* и `кодом`.',
        '',
        '- пункт один',
        '- [x] сделано',
        '- [ ] не сделано',
        '',
        '1. первый',
        '2. второй',
        '',
        '```',
        '<script>alert(1)</script>',
        '```',
        '',
        '> цитата',
        '',
        '---',
      ].join('\n'),
    );
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'code', 'quote', 'hr']);
    const heading = blocks[0];
    if (heading.type !== 'heading') throw new Error('heading expected');
    expect(heading.level).toBe(1);
    expect(heading.inlines[0]).toEqual({ type: 'text', text: 'Заголовок' });

    const p = blocks[1];
    if (p.type !== 'paragraph') throw new Error('paragraph expected');
    expect(p.inlines).toEqual([
      { type: 'text', text: 'Текст с ' },
      { type: 'bold', text: 'жирным' },
      { type: 'text', text: ', ' },
      { type: 'italic', text: 'курсивом' },
      { type: 'text', text: ' и ' },
      { type: 'code', text: 'кодом' },
      { type: 'text', text: '.' },
    ]);

    const ul = blocks[2];
    if (ul.type !== 'list') throw new Error('list expected');
    expect(ul.ordered).toBe(false);
    expect(ul.items.map((i) => i.checked)).toEqual([undefined, true, false]);

    const ol = blocks[3];
    if (ol.type !== 'list') throw new Error('ol expected');
    expect(ol.ordered).toBe(true);
    expect(ol.items).toHaveLength(2);

    const code = blocks[4];
    if (code.type !== 'code') throw new Error('code expected');
    expect(code.text).toBe('<script>alert(1)</script>');
  });

  it('ссылки: только безопасные http(s)/mailto; javascript: и сырой HTML остаются текстом', () => {
    const blocks = parseNoteMarkdown(
      'Ссылка [сайт](https://example.com/a?b=1) и [почта](mailto:a@b.c), ' +
        '[зло](javascript:alert(1)), [ещё](data:text/html,x), <img src=x onerror=alert(1)>',
    );
    expect(blocks).toHaveLength(1);
    const p = blocks[0];
    if (p.type !== 'paragraph') throw new Error('paragraph expected');
    const links = p.inlines.filter((t) => t.type === 'link');
    expect(links).toEqual([
      { type: 'link', text: 'сайт', href: 'https://example.com/a?b=1' },
      { type: 'link', text: 'почта', href: 'mailto:a@b.c' },
    ]);
    const plain = p.inlines
      .filter((t) => t.type === 'text')
      .map((t) => (t.type === 'text' ? t.text : ''))
      .join('');
    expect(plain).toContain('[зло](javascript:alert(1))');
    expect(plain).toContain('[ещё](data:text/html,x)');
    expect(plain).toContain('<img src=x onerror=alert(1)>');
  });

  it('вики-ссылки внутри инлайна и пустой ввод', () => {
    const blocks = parseNoteMarkdown('Смотри [[ Цель  дня ]] и [[Ещё]].');
    const p = blocks[0];
    if (p.type !== 'paragraph') throw new Error('paragraph expected');
    expect(p.inlines.filter((t) => t.type === 'wiki')).toEqual([
      { type: 'wiki', title: 'Цель дня', raw: '[[Цель дня]]' },
      { type: 'wiki', title: 'Ещё', raw: '[[Ещё]]' },
    ]);
    expect(parseNoteMarkdown('')).toEqual([]);
    expect(parseNoteMarkdown('   \n  ')).toEqual([]);
  });
});

describe('вики-ссылки и обратные ссылки', () => {
  it('extractNoteWikiLinks: строка и заметка (тело/чек-лист/таблицы), дедуп и чистка', () => {
    expect(extractNoteWikiLinks('[[Цель]] [[цель]] [[ Другая   цель ]] [[Цель]]')).toEqual(['Цель', 'Другая цель']);
    expect(extractNoteWikiLinks({ body: '[[Из тела]]', checklist: [], tables: [] })).toEqual(['Из тела']);
    const n = note({
      id: 'n1',
      body: 'текст [[Из тела]]',
      checklist: [{ id: 'c1', text: 'пункт [[Из чек-листа]]', done: false }],
      tables: [{ id: 't1', header: ['[[Из шапки]]', 'X'], rows: [['[[Из ячейки]]', 'y']] }],
    });
    expect(extractNoteWikiLinks(n)).toEqual(['Из тела', 'Из чек-листа', 'Из шапки', 'Из ячейки']);
    expect(extractNoteWikiLinks('')).toEqual([]);
  });

  it('findNoteByTitle: нормализованный заголовок, locked/удалённые скрыты по умолчанию', () => {
    const s = storeOf(
      note({ id: 'a', title: 'Цель  дня', body: 'x', updatedAt: LATER }),
      note({ id: 'b', title: 'Секретная', body: 'y', locked: true }),
      note({ id: 'c', title: 'Старая', body: 'z', deletedAt: NOW }),
    );
    expect(findNoteByTitle(s, '  цель дня ')?.id).toBe('a');
    expect(findNoteByTitle(s, 'нет такой')).toBeNull();
    expect(findNoteByTitle(s, '')).toBeNull();
    expect(findNoteByTitle(s, 'Секретная')).toBeNull();
    expect(findNoteByTitle(s, 'Старая')).toBeNull();
    expect(findNoteByTitle(s, 'секретная', { includeLocked: true })?.locked).toBe(true);
    expect(findNoteByTitle(s, 'Старая', { includeDeleted: true })?.deletedAt).toBe(NOW);
    expect(findNoteByTitle(s.items, 'ЦЕЛЬ ДНЯ')?.id).toBe('a');
  });

  it('collectNoteBacklinks: источники из тела/чек-листа/таблиц; locked/удалённые/сама цель исключены', () => {
    const target = note({ id: 'target', title: 'Цель', body: '[[Цель]]' });
    const s = storeOf(
      target,
      note({ id: 'src-body', title: 'Источник 1', body: 'см. [[цель]]', updatedAt: LATER }),
      note({
        id: 'src-check',
        title: 'Источник 2',
        body: '',
        checklist: [{ id: 'c1', text: '[[Цель]]', done: false }],
        updatedAt: NOW,
      }),
      note({
        id: 'src-table',
        title: '',
        body: '',
        tables: [{ id: 't1', header: ['[[Цель]]'], rows: [] }],
      }),
      note({ id: 'src-locked', title: 'Секрет', body: '[[Цель]]', locked: true }),
      note({ id: 'src-deleted', title: 'Корзина', body: '[[Цель]]', deletedAt: NOW }),
    );
    const links = collectNoteBacklinks(s, target);
    expect(links.map((n) => n.id).sort()).toEqual(['src-body', 'src-check', 'src-table']);
    expect(links.every((n) => n.locked !== true)).toBe(true);
    expect(
      collectNoteBacklinks(s, 'цель')
        .map((n) => n.id)
        .sort(),
    ).toEqual(['src-body', 'src-check', 'src-table']);
    // Цель под PIN не отдаёт список обратных ссылок.
    expect(collectNoteBacklinks(s, note({ id: 'locked-target', title: 'Цель', locked: true }))).toEqual([]);
    // Для строки без ссылок.
    expect(collectNoteBacklinks(s, 'Неизвестная')).toEqual([]);
  });
});

describe('история версий заметок', () => {
  const baseNote = (over: Partial<CoachNote> = {}): CoachNote =>
    note({
      id: 'n1',
      title: 'План',
      body: 'Первая версия',
      tags: ['колено'],
      priority: 'high',
      ...over,
    });

  it('push/read/restore: снимок, терпимое чтение, восстановление текста и метаданных', () => {
    const n1 = baseNote();
    let history = emptyCoachNoteHistory();
    history = pushNoteHistory(history, n1, { now: NOW });
    history = pushNoteHistory(history, { ...n1, body: 'Вторая версия' }, { now: LATER });
    expect(history.items).toHaveLength(1);
    expect(history.items[0].noteId).toBe('n1');
    expect(history.items[0].versions.map((v) => v.body)).toEqual(['Вторая версия', 'Первая версия']);
    expect(history.items[0].versions[0].id).not.toBe(history.items[0].versions[1].id);

    const storage = new Map<string, string>();
    const ls = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    };
    expect(writeNoteHistoryChecked(ls, history)).toBe(true);
    expect(storage.has(COACH_NOTES_HISTORY_KEY)).toBe(true);
    const parsed = readNoteHistory(ls);
    expect(parsed.items[0].versions.map((v) => v.body)).toEqual(['Вторая версия', 'Первая версия']);
    // pushNoteHistory тоже умеет писать прямо в хранилище (перегрузка storage).
    const viaStorage = pushNoteHistory(ls, baseNote({ id: 'n2', body: 'Через storage' }), { now: LATER2 });
    expect(viaStorage.items.map((r) => r.noteId)).toEqual(['n2', 'n1']);
    expect(readNoteHistory(ls).items.map((r) => r.noteId)).toEqual(['n2', 'n1']);
    expect(parseNoteHistory(serializeNoteHistory(history)).items[0].versions).toHaveLength(2);
    expect(parseNoteHistory('битый json')).toEqual(emptyCoachNoteHistory());

    const store = storeOf({
      ...n1,
      body: 'Текущая',
      attachments: [{ id: 'a1', kind: 'photo', mime: 'image/jpeg', size: 10, createdAt: NOW }],
    });
    const versionId = history.items[0].versions[1].id;
    const restored = restoreNoteFromHistory(store, history, 'n1', versionId, { now: LATER2 });
    expect(restored).not.toBe(store);
    expect(restored.items[0]).toMatchObject({
      title: 'План',
      body: 'Первая версия',
      tags: ['колено'],
      priority: 'high',
      updatedAt: LATER2,
    });
    expect(restored.items[0].attachments).toHaveLength(1);
    // Нет версии/заметки — no-op (тот же стор).
    expect(restoreNoteFromHistory(restored, history, 'n1', 'нет', { now: LATER2 })).toBe(restored);
    expect(restoreNoteFromHistory(restored, history, 'нет', versionId, { now: LATER2 })).toBe(restored);
  });

  it('лимиты: 10 версий на заметку и 100 заметок (LRU), мусор отбрасывается', () => {
    let history = emptyCoachNoteHistory();
    for (let i = 0; i < COACH_NOTE_HISTORY_MAX_VERSIONS + 5; i++) {
      history = pushNoteHistory(history, baseNote({ body: `v${i}` }), {
        now: `2026-12-21T10:${String(i).padStart(2, '0')}:00.000Z`,
      });
    }
    expect(history.items[0].versions).toHaveLength(COACH_NOTE_HISTORY_MAX_VERSIONS);
    expect(history.items[0].versions[0].body).toBe(`v${COACH_NOTE_HISTORY_MAX_VERSIONS + 4}`);
    for (let i = 0; i < COACH_NOTE_HISTORY_MAX_NOTES + 5; i++) {
      history = pushNoteHistory(history, baseNote({ id: `n${i}`, body: `заметка ${i}` }), {
        now: `2026-12-21T11:${String(i % 60).padStart(2, '0')}:00.000Z`,
      });
    }
    expect(history.items).toHaveLength(COACH_NOTE_HISTORY_MAX_NOTES);
    expect(history.items[0].noteId).toBe(`n${COACH_NOTE_HISTORY_MAX_NOTES + 4}`);
    // Заметка только с вложением не плодит пустых снимков.
    const attachmentOnly = storeOf(
      note({
        id: 'att',
        attachments: [{ id: 'a1', kind: 'photo', mime: 'image/jpeg', size: 10, createdAt: NOW }],
      }),
    ).items[0];
    expect(pushNoteHistory(history, attachmentOnly, { now: LATER }).items.length).toBe(history.items.length);
  });

  it('приватность: locked/удалённая заметка очищает свою историю и не получает новых снимков', () => {
    let history = pushNoteHistory(emptyCoachNoteHistory(), baseNote(), { now: NOW });
    history = pushNoteHistory(history, baseNote({ locked: true }), { now: LATER });
    expect(history.items).toHaveLength(0);
    history = pushNoteHistory(emptyCoachNoteHistory(), baseNote({ deletedAt: LATER }), { now: LATER });
    expect(history.items).toHaveLength(0);

    const store = storeOf(
      baseNote({ id: 'visible' }),
      baseNote({ id: 'locked', title: 'Секрет', locked: true }),
      baseNote({ id: 'deleted', deletedAt: LATER }),
    );
    let seeded = pushNoteHistory(emptyCoachNoteHistory(), baseNote({ id: 'visible' }), { now: NOW });
    seeded = pushNoteHistory(seeded, baseNote({ id: 'locked', title: 'Секрет' }), { now: NOW });
    seeded = pushNoteHistory(seeded, baseNote({ id: 'deleted' }), { now: NOW });
    const visible = readNoteHistory({ getItem: () => serializeNoteHistory(seeded) }, store);
    expect(visible.items.map((r) => r.noteId)).toEqual(['visible']);
    // restore отказывает для locked/удалённой.
    const lockedRec = seeded.items.find((r) => r.noteId === 'locked')!;
    const deletedRec = seeded.items.find((r) => r.noteId === 'deleted')!;
    expect(restoreNoteFromHistory(store, seeded, 'locked', lockedRec.versions[0].id)).toBe(store);
    expect(restoreNoteFromHistory(store, seeded, 'deleted', deletedRec.versions[0].id)).toBe(store);
  });

  it('clearNoteHistory: чистая очистка одной/всех и очистка ключа в хранилище', () => {
    let history = pushNoteHistory(emptyCoachNoteHistory(), baseNote({ id: 'a' }), { now: NOW });
    history = pushNoteHistory(history, baseNote({ id: 'b' }), { now: NOW });
    expect(clearNoteHistory(history, 'a').items.map((r) => r.noteId)).toEqual(['b']);
    expect(clearNoteHistory(history).items).toEqual([]);

    const storage = new Map<string, string>();
    const ls = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    };
    writeNoteHistoryChecked(ls, history);
    expect(clearNoteHistory(ls).items).toEqual([]);
    expect(storage.has(COACH_NOTES_HISTORY_KEY)).toBe(false);
    writeNoteHistoryChecked(ls, history);
    clearNoteHistory(ls, 'a');
    expect(readNoteHistory(ls).items.map((r) => r.noteId)).toEqual(['b']);
  });
});

describe('ручной порядок заметок: order + sort manual + moveCoachNote', () => {
  it('normalizeNoteOrder: числа/строки, клампинг, мусор → undefined', () => {
    expect(normalizeNoteOrder(5)).toBe(5);
    expect(normalizeNoteOrder('  -3 ')).toBe(-3);
    expect(normalizeNoteOrder(2.9)).toBe(2);
    expect(normalizeNoteOrder(COACH_NOTE_ORDER_MAX + 100)).toBe(COACH_NOTE_ORDER_MAX);
    expect(normalizeNoteOrder(COACH_NOTE_ORDER_MIN - 100)).toBe(COACH_NOTE_ORDER_MIN);
    expect(normalizeNoteOrder('abc')).toBeUndefined();
    expect(normalizeNoteOrder(NaN)).toBeUndefined();
    expect(normalizeNoteOrder(null)).toBeUndefined();
  });

  it('sortCoachNotes manual: закреплённые сверху, затем order по возрастанию, без order — в конец', () => {
    const items = [
      note({ id: 'b', title: 'B', order: 2 }),
      note({ id: 'none', title: 'N' }),
      note({ id: 'a', title: 'A', order: 1 }),
      note({ id: 'p2', title: 'P2', pinned: true, order: 5 }),
      note({ id: 'p1', title: 'P1', pinned: true }),
    ];
    expect(sortCoachNotes(items, 'manual').map((n) => n.id)).toEqual(['p2', 'p1', 'a', 'b', 'none']);
  });

  it('moveCoachNote: меняет порядок в группе, материализует order, не трогает updatedAt и чужие группы', () => {
    const s = storeOf(
      note({ id: 'a', title: 'A', updatedAt: LATER2 }),
      note({ id: 'b', title: 'B', updatedAt: LATER }),
      note({ id: 'c', title: 'C', updatedAt: NOW }),
      note({ id: 'p', title: 'P', pinned: true, updatedAt: NOW }),
    );
    // Начальный ручной порядок без order — по свежести: a, b, c.
    const moved = moveCoachNote(s, 'c', 'up');
    expect(moved).not.toBe(s);
    const orderOf = (st: CoachNotesStore, id: string) => st.items.find((n) => n.id === id)?.order;
    expect(orderOf(moved, 'a')).toBe(0);
    expect(orderOf(moved, 'c')).toBe(1);
    expect(orderOf(moved, 'b')).toBe(2);
    expect(orderOf(moved, 'p')).toBeUndefined();
    expect(sortCoachNotes(moved.items, 'manual').map((n) => n.id)).toEqual(['p', 'a', 'c', 'b']);
    // updatedAt не изменился.
    expect(moved.items.find((n) => n.id === 'c')?.updatedAt).toBe(NOW);
    // Вверх с первого места группы — no-op (и нельзя перескочить в закреплённые).
    expect(moveCoachNote(moved, 'p', 'up')).toBe(moved);
    expect(moveCoachNote(moved, 'a', 'up')).toBe(moved);
    // amongIds: двигаемся среди видимых (c и b), скрытый a не мешает.
    const among = moveCoachNote(moved, 'c', 'down', { amongIds: ['c', 'b'] });
    expect(sortCoachNotes(among.items, 'manual').map((n) => n.id)).toEqual(['p', 'a', 'b', 'c']);
  });

  it('nextCoachNoteOrder: на 1 меньше минимального order в группе закрепления', () => {
    const s = storeOf(
      note({ id: 'a', order: 3 }),
      note({ id: 'b', order: -2 }),
      note({ id: 'p', pinned: true, order: 10 }),
    );
    expect(nextCoachNoteOrder(s, false)).toBe(-3);
    expect(nextCoachNoteOrder(s, true)).toBe(9);
    expect(nextCoachNoteOrder(storeOf(note({ id: 'x' })), false)).toBe(0);
  });

  it('order переживает чтение/запись/правку/дубликат/экспорт/импорт/merge/rebase', () => {
    let s = emptyCoachNotes();
    s = addCoachNote(s, { title: 'Порядок', body: 'текст', order: 7, tags: ['t'] }, { id: 'n1', now: NOW }).store;
    expect(s.items[0].order).toBe(7);
    expect(parseCoachNotes(serializeCoachNotes(s)).items[0].order).toBe(7);
    // update без order — сохраняется; order: null — снимает.
    const kept = updateCoachNote(s, 'n1', { body: 'новый' }, { now: LATER });
    expect(kept.items[0].order).toBe(7);
    expect(updateCoachNote(kept, 'n1', { order: null }, { now: LATER }).items[0].order).toBeUndefined();
    const changedOrder = updateCoachNote(s, 'n1', { order: 2 }, { now: LATER });
    expect(changedOrder.items[0].order).toBe(2);

    const dup = duplicateCoachNote(s, 'n1', { now: LATER });
    expect(dup.items[0].order).toBe(7);

    const json = buildNotesExportJson(s, new Date(LATER));
    const exported = JSON.parse(json) as { items: Array<Record<string, unknown>> };
    expect(exported.items[0].order).toBe(7);
    const parsed = parseNotesImport(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.items[0].order).toBe(7);

    // merge: другой order — не дубликат (отпечаток учитывает order).
    const incoming = [{ ...note({ id: 'x', title: 'Порядок', body: 'текст', order: 9 }), tags: ['t'] }];
    const merged = mergeCoachNotesImport(s, incoming);
    expect(merged.added).toBe(1);
    expect(merged.store.items.find((n) => n.id === 'x')?.order).toBe(9);
    const same = mergeCoachNotesImport(s, parsed.ok ? parsed.items : []);
    expect(same.added).toBe(0);

    // rebase: локальное изменение order сохраняется, внешние правки текста — тоже.
    const base = s;
    const next = updateCoachNote(base, 'n1', { order: 1 }, { now: LATER });
    const latest = updateCoachNote(base, 'n1', { body: 'внешний текст' }, { now: LATER2 });
    const rebased = rebaseCoachNotes(base, next, latest);
    expect(rebased.items[0].order).toBe(1);
    expect(rebased.items[0].body).toBe('внешний текст');
  });

  it('старые заметки без order читаются как раньше — поле не появляется', () => {
    const raw = JSON.stringify({
      version: 1,
      items: [{ id: 'old', title: 'Старая', createdAt: NOW, updatedAt: NOW }],
    });
    const parsed = parseCoachNotes(raw);
    expect('order' in parsed.items[0]).toBe(false);
    const added = addCoachNote(emptyCoachNotes(), { title: 'Без порядка' }, { id: 'n1', now: NOW }).store;
    expect('order' in added.items[0]).toBe(false);
  });
});
