/**
 * coach-notes-filters-rebase.test.ts — быстрые фильтры/сортировки заметок,
 * безопасные id и rebase локального действия на актуальный стор.
 *
 * Обещания:
 *  • `coachNoteDueBucket` и `filterCoachNotes({ due })` считают сроки по
 *    календарным дням (`today` фиксируется в тесте), `week` — сегодня + 7 дней;
 *  • фильтры `priority`/`pinned`/`checklist` и сортировки `due`/`priority`
 *    не ломают «закреплённые первыми»;
 *  • `nextCoachNoteId`/`addCoachNote` никогда не выдают занятый id;
 *  • `rebaseCoachNotes` сохраняет внешние добавления/правки, уважает внешние
 *    удаления и не теряет локальные правки/добавления.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTES_KEY,
  COACH_NOTES_MAX,
  addCoachNote,
  coachNoteDueBucket,
  emptyCoachNotes,
  filterCoachNotes,
  nextCoachNoteId,
  parseCoachNotes,
  readCoachNotesResult,
  rebaseCoachNotes,
  serializeCoachNotes,
  sortCoachNotes,
  type CoachNote,
  type CoachNotesStore,
} from '../coach-notes.engine';

const TODAY = '2026-11-10';

const note = (o: Partial<CoachNote> = {}): CoachNote => ({
  id: o.id ?? 'n' + Math.random().toString(36).slice(2, 8),
  title: o.title ?? 'Заметка',
  body: o.body ?? '',
  athleteId: null,
  week: null,
  pinned: false,
  dueAt: null,
  priority: 'normal',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  checklist: [],
  attachments: [],
  ...o,
});

const store = (items: CoachNote[]): CoachNotesStore => ({ version: 1, items });

describe('coachNoteDueBucket', () => {
  it('раскладывает срок по календарным дням относительно today', () => {
    expect(coachNoteDueBucket({ dueAt: null }, TODAY)).toBe('none');
    expect(coachNoteDueBucket({ dueAt: 'garbage' }, TODAY)).toBe('none');
    expect(coachNoteDueBucket({ dueAt: '2026-11-09' }, TODAY)).toBe('overdue');
    expect(coachNoteDueBucket({ dueAt: '2026-11-10' }, TODAY)).toBe('today');
    expect(coachNoteDueBucket({ dueAt: '2026-11-15' }, TODAY)).toBe('week');
    expect(coachNoteDueBucket({ dueAt: '2026-11-17' }, TODAY)).toBe('week');
    expect(coachNoteDueBucket({ dueAt: '2026-11-18' }, TODAY)).toBe('later');
  });

  it('битый today откатывается к локальному сегодня (не падает)', () => {
    expect(['none', 'overdue', 'today', 'week', 'later']).toContain(coachNoteDueBucket({ dueAt: null }, 'bad'));
  });
});

describe('filterCoachNotes: быстрые фильтры', () => {
  const items = [
    note({ id: 'over', title: 'Просрочена', dueAt: '2026-11-01' }),
    note({ id: 'today', title: 'Сегодня', dueAt: TODAY }),
    note({ id: 'week', title: 'На неделе', dueAt: '2026-11-14' }),
    note({ id: 'later', title: 'Позже', dueAt: '2026-12-01' }),
    note({ id: 'none', title: 'Без срока' }),
    note({ id: 'high', title: 'Важная', priority: 'high' }),
    note({ id: 'pin', title: 'Закреп', pinned: true }),
    note({
      id: 'open',
      title: 'Чек-лист',
      checklist: [
        { id: 'c1', text: 'Пункт', done: false },
        { id: 'c2', text: 'Ещё', done: true },
      ],
    }),
    note({ id: 'done', title: 'Готово', checklist: [{ id: 'c1', text: 'Всё', done: true }] }),
  ];
  const s = store(items);
  const ids = (opts: Parameters<typeof filterCoachNotes>[1]) =>
    filterCoachNotes(s, { today: TODAY, ...opts }).map((n) => n.id);

  it('due: overdue / today / week / none', () => {
    expect(ids({ due: 'overdue' })).toEqual(['over']);
    expect(ids({ due: 'today' })).toEqual(['today']);
    expect(ids({ due: 'week' }).sort()).toEqual(['today', 'week']);
    expect(ids({ due: 'none' }).sort()).toEqual(['done', 'high', 'none', 'open', 'pin']);
  });

  it('priority / pinned', () => {
    expect(ids({ priority: 'high' }).sort()).toEqual(['high']);
    expect(ids({ pinned: true })).toEqual(['pin']);
  });

  it('checklist: has / open / done', () => {
    expect(ids({ checklist: 'has' }).sort()).toEqual(['done', 'open']);
    expect(ids({ checklist: 'open' })).toEqual(['open']);
    expect(ids({ checklist: 'done' })).toEqual(['done']);
  });

  it('фильтры комбинируются с поиском и корзиной', () => {
    const trashed = { ...note({ id: 'over', dueAt: '2026-11-01' }), deletedAt: '2026-11-02T00:00:00Z' };
    const mixed = store([note({ id: 'live', dueAt: '2026-11-01' }), trashed]);
    expect(filterCoachNotes(mixed, { due: 'overdue', today: TODAY }).map((n) => n.id)).toEqual(['live']);
    expect(filterCoachNotes(mixed, { due: 'overdue', deleted: true, today: TODAY }).map((n) => n.id)).toEqual(['over']);
  });
});

describe('sortCoachNotes: due и priority', () => {
  it('due: закреплённые первыми, сроки по возрастанию, без срока — в конец', () => {
    const items = [
      note({ id: 'none', dueAt: null }),
      note({ id: 'late', dueAt: '2026-12-01' }),
      note({ id: 'early', dueAt: '2026-11-01' }),
      note({ id: 'pin', dueAt: null, pinned: true }),
    ];
    expect(sortCoachNotes(items, 'due').map((n) => n.id)).toEqual(['pin', 'early', 'late', 'none']);
  });

  it('priority: high → normal → low, внутри — по сроку', () => {
    const items = [
      note({ id: 'low', priority: 'low', dueAt: '2026-11-01' }),
      note({ id: 'norm', priority: 'normal', dueAt: '2026-11-01' }),
      note({ id: 'highLate', priority: 'high', dueAt: '2026-12-01' }),
      note({ id: 'highEarly', priority: 'high', dueAt: '2026-11-01' }),
      note({ id: 'pinLow', priority: 'low', pinned: true }),
    ];
    expect(sortCoachNotes(items, 'priority').map((n) => n.id)).toEqual([
      'pinLow',
      'highEarly',
      'highLate',
      'norm',
      'low',
    ]);
  });
});

describe('nextCoachNoteId и коллизии id', () => {
  it('пропускает занятый id даже при совпадении длины стора', () => {
    const occupied = note({ id: 'n_20261110100000_2' });
    const s = store([occupied]);
    const id = nextCoachNoteId(s, { now: '2026-11-10T10:00:00Z' });
    expect(id).not.toBe(occupied.id);
    expect(id).toBe('n_20261110100000_3');
  });

  it('addCoachNote с занятым id выдаёт свободный id, а не дубль', () => {
    const s = store([note({ id: 'dup', title: 'Старая' })]);
    const res = addCoachNote(s, { title: 'Новая' }, { id: 'dup' });
    expect(res.error).toBeNull();
    expect(res.note).not.toBeNull();
    expect(res.note!.id).not.toBe('dup');
    expect(res.store.items).toHaveLength(2);
    expect(new Set(res.store.items.map((n) => n.id)).size).toBe(2);
  });
});

describe('rebaseCoachNotes', () => {
  it('внешнее добавление сохраняется вместе с локальной правкой', () => {
    const base = store([note({ id: 'n1', title: 'Старое', body: 'текст' })]);
    const next = store([note({ id: 'n1', title: 'Новое', body: 'текст' })]);
    const latest = store([note({ id: 'n1', title: 'Старое', body: 'текст' }), note({ id: 'n2', title: 'Синк' })]);
    const res = rebaseCoachNotes(base, next, latest);
    const byId = new Map(res.items.map((n) => [n.id, n]));
    expect(byId.get('n1')?.title).toBe('Новое');
    expect(byId.get('n2')?.title).toBe('Синк');
    expect(res.items).toHaveLength(2);
  });

  it('внешняя правка другого поля не затирается локальной правкой', () => {
    const base = store([note({ id: 'n1', title: 'Т', body: 'старое', priority: 'normal' })]);
    const next = store([note({ id: 'n1', title: 'Т', body: 'старое', priority: 'high' })]);
    const latest = store([note({ id: 'n1', title: 'Т', body: 'обновлено синком', priority: 'normal' })]);
    const merged = rebaseCoachNotes(base, next, latest).items.find((n) => n.id === 'n1');
    expect(merged?.priority).toBe('high');
    expect(merged?.body).toBe('обновлено синком');
  });

  it('локальное добавление попадает в начало; коллизия id переименовывает локальную', () => {
    const base = emptyCoachNotes();
    const next = store([note({ id: 'x', title: 'Локальная' })]);
    const latest = store([note({ id: 'x', title: 'Внешняя' })]);
    const res = rebaseCoachNotes(base, next, latest);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].title).toBe('Локальная');
    expect(res.items[0].id).not.toBe('x');
    expect(res.items.some((n) => n.id === 'x' && n.title === 'Внешняя')).toBe(true);
  });

  it('внешнее удаление уважается, если локально заметку не меняли', () => {
    const base = store([note({ id: 'n1', title: 'Т' })]);
    const next = store([note({ id: 'n1', title: 'Т' }), note({ id: 'n2', title: 'Локальная' })]);
    const latest = emptyCoachNotes();
    const res = rebaseCoachNotes(base, next, latest);
    expect(res.items.map((n) => n.id)).toEqual(['n2']);
  });

  it('локальная правка внешне удалённой заметки не теряется', () => {
    const base = store([note({ id: 'n1', title: 'Т' })]);
    const next = store([note({ id: 'n1', title: 'Исправлено' })]);
    const latest = emptyCoachNotes();
    const res = rebaseCoachNotes(base, next, latest);
    expect(res.items.map((n) => n.id)).toEqual(['n1']);
    expect(res.items[0].title).toBe('Исправлено');
  });

  it('без внешних или без локальных изменений возвращает соответствующую версию как есть', () => {
    const base = store([note({ id: 'n1', title: 'Т' })]);
    const next = store([note({ id: 'n1', title: 'Новое' })]);
    expect(rebaseCoachNotes(base, next, base)).toBe(next);
    expect(rebaseCoachNotes(base, base, next)).toBe(next);
  });

  it('переполнение лимита живых: локальное добавление остаётся, внешнее вытесняется, чтение не повреждено', () => {
    const baseItems = Array.from({ length: COACH_NOTES_MAX }, (_, i) =>
      note({ id: `b${i + 1}`, title: `База ${i + 1}` }),
    );
    const base = store(baseItems);
    const next = store([note({ id: 'local', title: 'Локальная' }), ...baseItems]);
    const latest = store([note({ id: 'ext', title: 'Внешняя' }), ...baseItems]);

    const res = rebaseCoachNotes(base, next, latest);
    const live = res.items.filter((n) => !n.deletedAt);
    expect(live).toHaveLength(COACH_NOTES_MAX);
    expect(live.some((n) => n.id === 'local' && n.title === 'Локальная')).toBe(true);
    expect(live.some((n) => n.id === 'ext')).toBe(false);
    expect(new Set(res.items.map((n) => n.id)).size).toBe(res.items.length);

    // Следующее чтение не должно считать стор повреждённым из-за лишних строк.
    const storage = new Map<string, string>([[COACH_NOTES_KEY, serializeCoachNotes(res)]]);
    const read = readCoachNotesResult({ getItem: (k) => storage.get(k) ?? null });
    expect(read.damaged).toBe(false);
    expect(read.store.items).toHaveLength(res.items.length);
    expect(parseCoachNotes(serializeCoachNotes(res)).items).toHaveLength(res.items.length);
  });

  it('переполнение корзины режется до лимита: локальное остаётся, внешнее вытесняется', () => {
    const trashed = (id: string, title: string): CoachNote =>
      note({ id, title, deletedAt: '2026-11-01T00:00:00.000Z' });
    const baseItems = Array.from({ length: COACH_NOTES_MAX }, (_, i) => trashed(`t${i + 1}`, `Корзина ${i + 1}`));
    const base = store(baseItems);
    const next = store([trashed('tlocal', 'Локальная в корзине'), ...baseItems]);
    const latest = store([trashed('text', 'Внешняя в корзине'), ...baseItems]);

    const res = rebaseCoachNotes(base, next, latest);
    const trash = res.items.filter((n) => n.deletedAt);
    expect(trash).toHaveLength(COACH_NOTES_MAX);
    expect(trash.some((n) => n.id === 'tlocal')).toBe(true);
    expect(trash.some((n) => n.id === 'text')).toBe(false);
    const read = readCoachNotesResult({
      getItem: (k) => (k === COACH_NOTES_KEY ? serializeCoachNotes(res) : null),
    });
    expect(read.damaged).toBe(false);
    expect(read.store.items).toHaveLength(res.items.length);
  });
});
