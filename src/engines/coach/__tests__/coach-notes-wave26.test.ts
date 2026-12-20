/**
 * coach-notes-wave26.test.ts — волна 26 для заметок профиля:
 *  • таблицы-блоки (`tables`): нормализация/лимиты, заметка только с таблицей
 *    валидна, поиск по ячейкам, экспорт/импорт/Markdown/merge/rebase/дубликат,
 *    locked-заметки не матчатся поиском;
 *  • несколько напоминаний (`remindTimes`, основное `remindTime` = первое):
 *    дедуп/сортировка/лимит 3, хранение только с валидным `dueAt`, все пути;
 *  • повтор (`repeat: daily|weekly|monthly`): нормализация, перенос по всем путям,
 *    `noteNextOccurrenceDate` / `noteOccurrenceDates` с клампингом конца месяца,
 *    горизонтом 60 дней и потолком 30 срабатываний.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTE_REMINDERS_MAX,
  COACH_NOTE_TABLE_CELL_MAX,
  COACH_NOTE_TABLE_COLS_MAX,
  COACH_NOTE_TABLE_ROWS_MAX,
  COACH_NOTE_TABLES_MAX,
  addCoachNote,
  buildNotesExportJson,
  buildNotesMarkdown,
  coachNoteReminders,
  duplicateCoachNote,
  emptyCoachNotes,
  filterCoachNotes,
  mergeCoachNotesImport,
  normalizeNoteRemindTimes,
  normalizeNoteRepeat,
  normalizeNoteTables,
  noteNextOccurrenceDate,
  noteOccurrenceDates,
  parseCoachNotes,
  parseNotesImport,
  rebaseCoachNotes,
  serializeCoachNotes,
  updateCoachNote,
  type CoachNote,
  type CoachNotesStore,
  type CoachNoteTable,
} from '../coach-notes.engine';

const NOW = '2026-12-20T10:00:00.000Z';
const LATER = '2026-12-20T11:00:00.000Z';

const table = (over: Partial<CoachNoteTable> = {}): CoachNoteTable => ({
  id: 't1',
  header: ['Показатель', 'Норма'],
  rows: [['Ферритин', '30-300']],
  ...over,
});

describe('таблицы заметки: нормализация и лимиты', () => {
  it('normalizeNoteTables обрезает колонки/строки/ячейки, дедупит id и пропускает пустые', () => {
    const wideHeader = Array.from({ length: COACH_NOTE_TABLE_COLS_MAX + 3 }, (_, i) => `h${i}`);
    const tallRows = Array.from({ length: COACH_NOTE_TABLE_ROWS_MAX + 10 }, (_, r) =>
      Array.from({ length: COACH_NOTE_TABLE_COLS_MAX + 5 }, (_, c) =>
        c === 0 && r === 0 ? 'x'.repeat(COACH_NOTE_TABLE_CELL_MAX + 50) : `r${r}c${c}`,
      ),
    );
    const raw = [
      { id: 't1', header: wideHeader, rows: tallRows },
      { id: 't1', header: ['Дубль'], rows: [['v']] },
      { header: ['', ''], rows: [['', '']] },
      'мусор',
      { header: ['A'], rows: [['1']] },
      { header: ['B'], rows: [['2']] },
      { header: ['C'], rows: [['3']] },
      { header: ['D'], rows: [['4']] },
    ];
    const tables = normalizeNoteTables(raw);
    expect(tables).toHaveLength(COACH_NOTE_TABLES_MAX);
    expect(tables[0].id).toBe('t1');
    expect(tables[0].header).toHaveLength(COACH_NOTE_TABLE_COLS_MAX);
    expect(tables[0].rows).toHaveLength(COACH_NOTE_TABLE_ROWS_MAX);
    expect(tables[0].rows[0][0]).toHaveLength(COACH_NOTE_TABLE_CELL_MAX);
    expect(tables[1].id).not.toBe('t1');
    // Пустая таблица пропущена, строки дополнены до ширины заголовка.
    const padded = normalizeNoteTables([{ id: 'p', header: ['A', 'B', 'C'], rows: [['x']] }]);
    expect(padded[0].rows[0]).toEqual(['x', '', '']);
    expect(normalizeNoteTables(null)).toEqual([]);
    expect(normalizeNoteTables([{ header: ['', ''], rows: [['', '']] }])).toEqual([]);
  });

  it('заметка только с таблицей валидна; таблицы переживают чтение/правку/дубликат/экспорт/импорт', () => {
    const t = table();
    const added = addCoachNote(emptyCoachNotes(), { tables: [t] }, { id: 'n1', now: NOW });
    expect(added.error).toBeNull();
    expect(added.note?.tables).toEqual([t]);
    expect(added.note?.title).toBe('');
    expect(added.note?.body).toBe('');

    const parsed = parseCoachNotes(serializeCoachNotes(added.store));
    expect(parsed.items[0].tables).toEqual([t]);

    const dup = duplicateCoachNote(added.store, 'n1', { now: LATER });
    expect(dup.items[0].id).not.toBe('n1');
    expect(dup.items[0].tables).toEqual([t]);

    const json = buildNotesExportJson(added.store, new Date(LATER));
    const exported = JSON.parse(json) as { items: Array<Record<string, unknown>> };
    expect(exported.items[0].tables).toEqual([t]);
    const imported = parseNotesImport(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) expect(imported.items[0].tables).toEqual([t]);

    // Правка таблиц: можно изменить и очистить (остаётся заголовок заметки).
    let s = updateCoachNote(added.store, 'n1', { title: 'Замеры' }, { now: LATER });
    expect(s.items[0].tables).toEqual([t]);
    s = updateCoachNote(s, 'n1', { tables: [table({ rows: [['Ферритин', '45']] })] }, { now: LATER });
    expect(s.items[0].tables?.[0].rows[0][1]).toBe('45');
    s = updateCoachNote(s, 'n1', { tables: [] }, { now: LATER });
    expect(s.items[0].tables).toBeUndefined();
    expect('tables' in s.items[0]).toBe(false);
  });

  it('старые заметки без таблиц читаются как раньше — поле не появляется', () => {
    const parsed = parseCoachNotes(
      JSON.stringify({ version: 1, items: [{ id: 'old', title: 'Старая', createdAt: NOW, updatedAt: NOW }] }),
    );
    expect(parsed.items[0].tables).toBeUndefined();
    expect('tables' in parsed.items[0]).toBe(false);
    const added = addCoachNote(emptyCoachNotes(), { title: 'Без таблиц' }, { id: 'n1', now: NOW });
    expect('tables' in (added.note as CoachNote)).toBe(false);
  });

  it('битые таблицы в хранилище пропускаются, а не ломают заметку', () => {
    const parsed = parseCoachNotes(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'n1', title: 'Т', tables: 'мусор' },
          { id: 'n2', title: 'Т2', tables: [{ header: ['', ''], rows: [['', '']] }] },
        ],
      }),
    );
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].tables).toBeUndefined();
    expect(parsed.items[1].tables).toBeUndefined();
  });
});

describe('таблицы: поиск, Markdown, merge, rebase, fingerprint', () => {
  const seedTables = (): CoachNotesStore => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Анализы', tables: [table({ header: ['Ферритин-секрет'], rows: [['сдать до 15']] })] },
      { id: 'n1', now: NOW },
    ).store;
    s = addCoachNote(
      s,
      { title: 'Закрытая', locked: true, tables: [table({ header: ['СкрытаяЯчейка'], rows: [['тайна']] })] },
      { id: 'n2', now: LATER },
    ).store;
    return s;
  };

  it('поиск и правило умной папки видят ячейки таблиц; locked-заметка не матчится', () => {
    const s = seedTables();
    expect(filterCoachNotes(s, { query: 'ферритин-секрет' }).map((n) => n.id)).toEqual(['n1']);
    expect(filterCoachNotes(s, { query: 'сдать до 15' }).map((n) => n.id)).toEqual(['n1']);
    expect(filterCoachNotes(s, { smart: { query: 'сдать до 15' } }).map((n) => n.id)).toEqual(['n1']);
    expect(filterCoachNotes(s, { query: 'скрытаяячейка' })).toEqual([]);
    expect(filterCoachNotes(s, { query: 'тайна' })).toEqual([]);
    expect(filterCoachNotes(s, { smart: { query: 'тайна' } })).toEqual([]);
  });

  it('Markdown рисует таблицу pipe-строками и экранирует разделитель', () => {
    const s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Замеры', tables: [table({ header: ['Показатель', 'Норма|цель'], rows: [['Жим', '100|120']] })] },
      { id: 'n1', now: NOW },
    ).store;
    const md = buildNotesMarkdown(s);
    expect(md).toContain('| Показатель | Норма\\|цель |');
    expect(md).toContain('| --- | --- |');
    expect(md).toContain('| Жим | 100\\|120 |');
  });

  it('merge: одинаковые таблицы — дубликат, изменённая ячейка — новая заметка; rebase сливает таблицы по полям', () => {
    const current = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', body: 'B', tables: [table()] },
      { id: 'n1', now: NOW },
    ).store;
    const makeIncoming = (rows: string[][], id = 'x'): CoachNote =>
      parseCoachNotes(JSON.stringify({ version: 1, items: [{ id, title: 'Т', body: 'B', tables: [table({ rows })] }] }))
        .items[0];

    // Тот же отпечаток (другая id, те же таблицы) → дубликат.
    const same = mergeCoachNotesImport(current, [makeIncoming([['Ферритин', '30-300']])]);
    expect(same.added).toBe(0);
    expect(same.duplicates).toBe(1);

    // Изменённая ячейка таблицы меняет отпечаток → добавляется (id переименовывается).
    const changed = mergeCoachNotesImport(current, [makeIncoming([['Ферритин', '90']], 'n1')]);
    expect(changed.added).toBe(1);
    expect(changed.renamed).toBe(1);
    expect(changed.dropped).toBe(0);
    const added = changed.store.items.find((n) => n.id !== 'n1');
    expect(added?.tables?.[0].rows[0]).toEqual(['Ферритин', '90']);

    // Rebase: локальная правка таблицы сохраняется, внешняя правка заголовка — тоже.
    const base = addCoachNote(emptyCoachNotes(), { title: 'Т', tables: [table()] }, { id: 'n1', now: NOW }).store;
    const next = updateCoachNote(base, 'n1', { tables: [table({ header: ['Локально', 'Норма'] })] }, { now: LATER });
    const latest = updateCoachNote(base, 'n1', { title: 'Внешний' }, { now: LATER });
    const rebased = rebaseCoachNotes(base, next, latest);
    const merged = rebased.items.find((n) => n.id === 'n1') as CoachNote;
    expect(merged.title).toBe('Внешний');
    expect(merged.tables?.[0].header).toEqual(['Локально', 'Норма']);

    // Локальная очистка таблиц + внешняя правка текста: таблиц нет, текст внешний.
    const latestAddsTable = updateCoachNote(
      base,
      'n1',
      { title: 'Внешний2', tables: [table({ header: ['Извне', 'X'] })] },
      { now: LATER },
    );
    const nextCleared = updateCoachNote(base, 'n1', { tables: [] }, { now: LATER });
    const mergedCleared = rebaseCoachNotes(base, nextCleared, latestAddsTable).items.find(
      (n) => n.id === 'n1',
    ) as CoachNote;
    expect(mergedCleared.title).toBe('Внешний2');
    expect(mergedCleared.tables).toBeUndefined();
  });
});

describe('несколько напоминаний: remindTimes', () => {
  it('normalizeNoteRemindTimes: валидные HH:MM, дедуп, сортировка, максимум 3', () => {
    expect(normalizeNoteRemindTimes(['14:00', '9:05', '14:00', 'bad', '25:00', '08:00', '20:00', null, 7])).toEqual([
      '08:00',
      '09:05',
      '14:00',
    ]);
    expect(COACH_NOTE_REMINDERS_MAX).toBe(3);
    expect(normalizeNoteRemindTimes('09:00')).toEqual([]);
  });

  it('add: remindTimes сортируются, remindTime = первое; без dueAt напоминаний нет', () => {
    const added = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', dueAt: '2026-12-25', remindTimes: ['14:00', '9:05', '08:00'] },
      { id: 'n1', now: NOW },
    );
    expect(added.note?.remindTime).toBe('08:00');
    expect(added.note?.remindTimes).toEqual(['08:00', '09:05', '14:00']);
    expect(coachNoteReminders(added.note as CoachNote)).toEqual(['08:00', '09:05', '14:00']);

    // Одно время — поля remindTimes нет (совместимость).
    const single = addCoachNote(
      emptyCoachNotes(),
      { title: 'Одно', dueAt: '2026-12-25', remindTime: '09:05' },
      { id: 'n2', now: NOW },
    );
    expect(single.note?.remindTime).toBe('09:05');
    expect('remindTimes' in (single.note as CoachNote)).toBe(false);
    expect(coachNoteReminders(single.note as CoachNote)).toEqual(['09:05']);

    const noDue = addCoachNote(
      emptyCoachNotes(),
      { title: 'Без срока', remindTimes: ['08:00', '14:00'] },
      { id: 'n3', now: NOW },
    );
    expect(noDue.note?.remindTime).toBeNull();
    expect('remindTimes' in (noDue.note as CoachNote)).toBe(false);
    expect(coachNoteReminders(noDue.note as CoachNote)).toEqual([]);
  });

  it('update: remindTimes заменяет список, legacy remindTime задаёт одно время, dueAt=null очищает', () => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', dueAt: '2026-12-25', remindTimes: ['08:00', '14:00'] },
      { id: 'n1', now: NOW },
    ).store;
    s = updateCoachNote(s, 'n1', { remindTimes: ['18:00', '10:00', '10:00'] }, { now: LATER });
    expect(s.items[0].remindTime).toBe('10:00');
    expect(s.items[0].remindTimes).toEqual(['10:00', '18:00']);

    // Патч без remindTime/remindTimes сохраняет список.
    s = updateCoachNote(s, 'n1', { title: 'Т2' }, { now: LATER });
    expect(s.items[0].remindTimes).toEqual(['10:00', '18:00']);

    // Одиночный legacy-патч remindTime заменяет список одним временем.
    s = updateCoachNote(s, 'n1', { remindTime: '12:00' }, { now: LATER });
    expect(s.items[0].remindTime).toBe('12:00');
    expect('remindTimes' in s.items[0]).toBe(false);

    s = updateCoachNote(s, 'n1', { remindTimes: ['08:00', '14:00'] }, { now: LATER });
    expect(s.items[0].remindTimes).toEqual(['08:00', '14:00']);
    s = updateCoachNote(s, 'n1', { dueAt: null }, { now: LATER });
    expect(s.items[0].remindTime).toBeNull();
    expect('remindTimes' in s.items[0]).toBe(false);
    expect(s.items[0].repeat).toBeUndefined();
  });

  it('parse/duplicate/export/import/merge/rebase сохраняют remindTimes и нормализуют', () => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', body: 'B', dueAt: '2026-12-25', remindTimes: ['14:00', '9:05'] },
      { id: 'n1', now: NOW },
    ).store;
    const parsed = parseCoachNotes(serializeCoachNotes(s));
    expect(parsed.items[0].remindTime).toBe('09:05');
    expect(parsed.items[0].remindTimes).toEqual(['09:05', '14:00']);

    const dup = duplicateCoachNote(s, 'n1', { now: LATER });
    expect(dup.items[0].remindTime).toBe('09:05');
    expect(dup.items[0].remindTimes).toEqual(['09:05', '14:00']);

    const json = buildNotesExportJson(s, new Date(LATER));
    const exp = JSON.parse(json) as { items: Array<Record<string, unknown>> };
    expect(exp.items[0]).toMatchObject({ remindTime: '09:05', remindTimes: ['09:05', '14:00'] });
    const imported = parseNotesImport(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.items[0].remindTime).toBe('09:05');
      expect(imported.items[0].remindTimes).toEqual(['09:05', '14:00']);
    }

    // Merge: другой список времён — другой отпечаток (не дубликат).
    const incoming: CoachNote[] = [
      parseCoachNotes(
        JSON.stringify({
          version: 1,
          items: [{ id: 'x', title: 'Т', body: 'B', dueAt: '2026-12-25', remindTimes: ['14:00', '09:05'] }],
        }),
      ).items[0],
    ];
    expect(mergeCoachNotesImport(s, incoming).duplicates).toBe(1);
    const incoming2: CoachNote[] = [
      parseCoachNotes(
        JSON.stringify({
          version: 1,
          items: [{ id: 'x', title: 'Т', body: 'B', dueAt: '2026-12-25', remindTime: '18:00' }],
        }),
      ).items[0],
    ];
    expect(mergeCoachNotesImport(s, incoming2).added).toBe(1);

    // Rebase: локальная правка списка сохраняется; локальная очистка dueAt убирает список.
    const base = s;
    const next = updateCoachNote(base, 'n1', { remindTimes: ['10:00', '16:00'] }, { now: LATER });
    const latest = updateCoachNote(base, 'n1', { title: 'Внешний' }, { now: LATER });
    const merged = rebaseCoachNotes(base, next, latest).items[0];
    expect(merged.title).toBe('Внешний');
    expect(merged.remindTime).toBe('10:00');
    expect(merged.remindTimes).toEqual(['10:00', '16:00']);

    const nextNoDue = updateCoachNote(base, 'n1', { dueAt: null }, { now: LATER });
    const mergedNoDue = rebaseCoachNotes(base, nextNoDue, latest).items[0];
    expect(mergedNoDue.dueAt).toBeNull();
    expect(mergedNoDue.remindTime).toBeNull();
    expect(mergedNoDue.remindTimes).toBeUndefined();
  });
});

describe('повторяющиеся заметки: repeat', () => {
  it('normalizeNoteRepeat и перенос поля по всем путям (только с валидным dueAt)', () => {
    expect(normalizeNoteRepeat('daily')).toBe('daily');
    expect(normalizeNoteRepeat('weekly')).toBe('weekly');
    expect(normalizeNoteRepeat('monthly')).toBe('monthly');
    expect(normalizeNoteRepeat('yearly')).toBeNull();
    expect(normalizeNoteRepeat(null)).toBeNull();

    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', body: 'B', dueAt: '2026-12-25', repeat: 'weekly', remindTimes: ['09:00', '14:00'] },
      { id: 'n1', now: NOW },
    ).store;
    expect(s.items[0].repeat).toBe('weekly');
    expect(parseCoachNotes(serializeCoachNotes(s)).items[0].repeat).toBe('weekly');

    const noDue = addCoachNote(emptyCoachNotes(), { title: 'Без даты', repeat: 'daily' }, { id: 'n2', now: NOW });
    expect('repeat' in (noDue.note as CoachNote)).toBe(false);

    const dup = duplicateCoachNote(s, 'n1', { now: LATER });
    expect(dup.items[0].repeat).toBe('weekly');
    const exp = JSON.parse(buildNotesExportJson(s, new Date(LATER))) as { items: Array<Record<string, unknown>> };
    expect(exp.items[0].repeat).toBe('weekly');
    const imported = parseNotesImport(buildNotesExportJson(s, new Date(LATER)));
    expect(imported.ok).toBe(true);
    if (imported.ok) expect(imported.items[0].repeat).toBe('weekly');

    s = updateCoachNote(s, 'n1', { repeat: 'monthly' }, { now: LATER });
    expect(s.items[0].repeat).toBe('monthly');
    s = updateCoachNote(s, 'n1', { repeat: null }, { now: LATER });
    expect('repeat' in s.items[0]).toBe(false);

    const base = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', body: 'B', dueAt: '2026-12-25' },
      { id: 'n1', now: NOW },
    ).store;
    const next = updateCoachNote(base, 'n1', { repeat: 'daily' }, { now: LATER });
    const latest = updateCoachNote(base, 'n1', { title: 'Внешний' }, { now: LATER });
    const merged = rebaseCoachNotes(base, next, latest).items[0];
    expect(merged.title).toBe('Внешний');
    expect(merged.repeat).toBe('daily');

    // Merge: повтор входит в отпечаток.
    const incoming = parseNotesImport(
      JSON.stringify({ version: 1, items: [{ id: 'x', title: 'Т', body: 'B', dueAt: '2026-12-25' }] }),
    );
    expect(incoming.ok).toBe(true);
    if (incoming.ok) expect(mergeCoachNotesImport(next, incoming.items).added).toBe(1);
  });

  it('noteNextOccurrenceDate: daily/weekly/monthly, клампинг конца месяца и детерминизм', () => {
    expect(noteNextOccurrenceDate({ dueAt: '2026-12-10', repeat: 'daily' }, '2026-12-15')).toBe('2026-12-15');
    expect(noteNextOccurrenceDate({ dueAt: '2026-12-15', repeat: 'daily' }, '2026-12-15')).toBe('2026-12-15');
    expect(noteNextOccurrenceDate({ dueAt: '2026-12-16', repeat: 'daily' }, '2026-12-15')).toBe('2026-12-16');
    expect(noteNextOccurrenceDate({ dueAt: '2026-12-02', repeat: 'weekly' }, '2026-12-15')).toBe('2026-12-16');
    expect(noteNextOccurrenceDate({ dueAt: '2026-12-01', repeat: 'weekly' }, '2026-12-15')).toBe('2026-12-15');
    // 31 января → 28 февраля (не leap), в leap-год → 29 февраля, далее снова 31 марта.
    expect(noteNextOccurrenceDate({ dueAt: '2026-01-31', repeat: 'monthly' }, '2026-02-01')).toBe('2026-02-28');
    expect(noteNextOccurrenceDate({ dueAt: '2026-01-31', repeat: 'monthly' }, '2026-03-01')).toBe('2026-03-31');
    expect(noteNextOccurrenceDate({ dueAt: '2024-01-31', repeat: 'monthly' }, '2024-02-01')).toBe('2024-02-29');
    expect(noteNextOccurrenceDate({ dueAt: '2026-01-31', repeat: 'monthly' }, '2026-04-01')).toBe('2026-04-30');
    // Обычная заметка возвращает срок как есть, битый — null.
    expect(noteNextOccurrenceDate({ dueAt: '2026-01-01' }, '2026-12-15')).toBe('2026-01-01');
    expect(noteNextOccurrenceDate({ dueAt: null }, '2026-12-15')).toBeNull();
    expect(noteNextOccurrenceDate({ dueAt: '2026-02-31', repeat: 'daily' }, '2026-12-15')).toBeNull();
  });

  it('noteOccurrenceDates: окно, горизонт 60 дней, потолок 30 срабатываний, месяцы с концом месяца', () => {
    expect(noteOccurrenceDates({ dueAt: '2026-12-15', repeat: 'daily' }, '2026-12-15', 3)).toEqual([
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ]);
    // Горизонт больше 60 не расширяет окно, а daily-серия режется потолком 30.
    const daily = noteOccurrenceDates({ dueAt: '2026-01-01', repeat: 'daily' }, '2026-01-01', 999);
    expect(daily).toHaveLength(30);
    expect(daily[0]).toBe('2026-01-01');
    expect(daily[29]).toBe('2026-01-30');
    // Weekly за 60 дней (2026-01-01..2026-03-02): 9 срабатываний.
    const weekly = noteOccurrenceDates({ dueAt: '2026-01-01', repeat: 'weekly' }, '2026-01-01', 999);
    expect(weekly).toHaveLength(9);
    expect(weekly[weekly.length - 1]).toBe('2026-02-26');
    // Monthly с якорем 31 января: 31 янв и 28 фев в окне до 2 марта.
    expect(noteOccurrenceDates({ dueAt: '2026-01-31', repeat: 'monthly' }, '2026-01-01', 60)).toEqual([
      '2026-01-31',
      '2026-02-28',
    ]);
    // Якорь в прошлом: окно начинается с ближайшего срабатывания.
    expect(noteOccurrenceDates({ dueAt: '2026-12-10', repeat: 'weekly' }, '2026-12-15', 14)).toEqual([
      '2026-12-17',
      '2026-12-24',
    ]);
    // Обычная заметка: срок в окне или пусто.
    expect(noteOccurrenceDates({ dueAt: '2026-12-20' }, '2026-12-15', 10)).toEqual(['2026-12-20']);
    expect(noteOccurrenceDates({ dueAt: '2026-12-01' }, '2026-12-15', 10)).toEqual([]);
    expect(noteOccurrenceDates({ dueAt: null, repeat: 'daily' }, '2026-12-15', 10)).toEqual([]);
  });

  it('combine: таблицы + несколько напоминаний + повтор проходят общий parse/rebuild', () => {
    const created = addCoachNote(
      emptyCoachNotes(),
      {
        title: 'Комбо',
        dueAt: '2026-12-25',
        remindTimes: ['14:00', '09:00'],
        repeat: 'monthly',
        tables: [table()],
      },
      { id: 'n1', now: NOW },
    );
    expect(created.error).toBeNull();
    const parsed = parseCoachNotes(serializeCoachNotes(created.store)).items[0];
    expect(parsed).toMatchObject({
      title: 'Комбо',
      remindTime: '09:00',
      remindTimes: ['09:00', '14:00'],
      repeat: 'monthly',
    });
    expect(parsed.tables).toEqual([table()]);
    expect(coachNoteReminders(parsed)).toEqual(['09:00', '14:00']);
  });
});
