/**
 * coach-notes-wave23.test.ts — папки заметок и время напоминания.
 *
 * Обещания:
 *  • реестр папок в отдельном ключе `he_coach_notes_folders` (v1): CRUD,
 *    лимит 30, имена 1..40 без учёта регистра, безопасные цвета, id не
 *    переиспользуются, битые данные и квота не роняют UI;
 *  • у заметки появляются `folderId` и `remindTime` (`HH:MM`), напоминание
 *    живёт только при валидном `dueAt`; старые v1-заметки читаются как раньше;
 *  • экспорт/импорт/слияние переносят папки и поля заметок, неизвестные
 *    папки при импорте обнуляются, отпечаток дубликата учитывает оба поля;
 *  • фильтр `filterCoachNotes({ folderId })` понимает id, `'none'`/`null`.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTE_FOLDER_COLORS,
  COACH_NOTE_FOLDER_COLOR_MAX,
  COACH_NOTE_FOLDER_ID_MAX,
  COACH_NOTE_FOLDER_NAME_MAX,
  COACH_NOTE_FOLDERS_KEY,
  COACH_NOTE_FOLDERS_MAX,
  COACH_NOTES_KEY,
  addCoachNote,
  addCoachNoteFolder,
  buildNotesExportJson,
  buildNotesMarkdown,
  clearCoachNoteFolder,
  collectCoachNoteFolders,
  duplicateCoachNote,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  filterCoachNotes,
  mergeCoachNoteFoldersImport,
  mergeCoachNotesImport,
  normalizeNoteFolderColor,
  normalizeNoteFolderId,
  normalizeRemindTime,
  parseCoachNoteFolders,
  parseCoachNotes,
  parseNotesImport,
  readCoachNoteFolders,
  readCoachNotes,
  rebaseCoachNotes,
  removeCoachNoteFolder,
  renameCoachNoteFolder,
  restoreCoachNote,
  serializeCoachNoteFolders,
  serializeCoachNotes,
  sortCoachNotes,
  trashCoachNote,
  updateCoachNote,
  updateCoachNoteFolder,
  writeCoachNoteFoldersChecked,
  type CoachNote,
  type CoachNoteFolderStore,
  type CoachNotesStore,
} from '../coach-notes.engine';

const NOW = '2026-12-01T10:00:00.000Z';
const LATER = '2026-12-02T11:30:00.000Z';

const memStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    },
  };
};

const note = (o: Partial<CoachNote> = {}): CoachNote => ({
  id: o.id ?? 'n1',
  title: o.title ?? 'Заметка',
  body: o.body ?? '',
  athleteId: null,
  week: null,
  pinned: false,
  dueAt: null,
  priority: 'normal',
  createdAt: NOW,
  updatedAt: NOW,
  ...o,
});

const store = (items: CoachNote[]): CoachNotesStore => ({ version: 1, items });

describe('папки заметок: реестр', () => {
  it('add: имя/цвет нормализуются, ошибки name/duplicate, занятый id заменяется свободным', () => {
    const r = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: '  Здоровье  ', color: ' RED ' },
      { id: 'fl_health', now: NOW },
    );
    expect(r.error).toBeNull();
    expect(r.folder).toMatchObject({
      id: 'fl_health',
      name: 'Здоровье',
      color: 'red',
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(r.store.items).toHaveLength(1);

    const hex = addCoachNoteFolder(r.store, { name: 'Анализы', color: '#AbC' }, { id: 'fl_labs', now: LATER });
    expect(hex.folder?.color).toBe('#abc');

    const badColor = addCoachNoteFolder(hex.store, { name: 'Тренировки', color: 'junk' }, { id: 'fl_tr', now: LATER });
    expect(badColor.folder?.color).toBeUndefined();
    expect(badColor.store.items.map((f) => f.id)).toEqual(['fl_health', 'fl_labs', 'fl_tr']);

    const emptyName = addCoachNoteFolder(badColor.store, { name: '   ' });
    expect(emptyName).toMatchObject({ error: 'name', folder: null });
    expect(emptyName.store).toBe(badColor.store);

    const dupName = addCoachNoteFolder(badColor.store, { name: 'здоровье' });
    expect(dupName).toMatchObject({ error: 'duplicate', folder: null });
    expect(dupName.store).toBe(badColor.store);

    const longName = addCoachNoteFolder(emptyCoachNoteFolders(), { name: '  ' + 'я'.repeat(60) });
    expect(longName.folder?.name).toHaveLength(COACH_NOTE_FOLDER_NAME_MAX);

    // Занятый переданный id — не повод делать дубль: выдаём свободный.
    const collide = addCoachNoteFolder(r.store, { name: 'Новая' }, { id: 'fl_health', now: NOW });
    expect(collide.error).toBeNull();
    expect(collide.folder!.id).not.toBe('fl_health');
    expect(new Set(collide.store.items.map((f) => f.id)).size).toBe(2);
  });

  it(`лимит ${COACH_NOTE_FOLDERS_MAX} папок: отказ limit, стор не меняется`, () => {
    let s = emptyCoachNoteFolders();
    for (let i = 0; i < COACH_NOTE_FOLDERS_MAX; i++) {
      s = addCoachNoteFolder(s, { name: `Папка ${i}` }, { id: `f${i}`, now: NOW }).store;
    }
    expect(s.items).toHaveLength(COACH_NOTE_FOLDERS_MAX);
    const over = addCoachNoteFolder(s, { name: 'Лишняя' });
    expect(over).toMatchObject({ error: 'limit', folder: null });
    expect(over.store).toBe(s);
  });

  it('id не переиспользуются после удаления даже при том же now', () => {
    let s = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Первая' }, { now: NOW }).store;
    const firstId = s.items[0].id;
    s = removeCoachNoteFolder(s, firstId);
    expect(s.items).toHaveLength(0);
    const again = addCoachNoteFolder(s, { name: 'Вторая' }, { now: NOW });
    expect(again.folder!.id).not.toBe(firstId);
    expect(again.store.items[0].name).toBe('Вторая');
    // последовательные добавки с тем же now тоже уникальны
    const third = addCoachNoteFolder(again.store, { name: 'Третья' }, { now: NOW });
    expect(third.folder!.id).not.toBe(again.folder!.id);
    expect(third.folder!.id).not.toBe(firstId);
  });

  it('rename/update: not_found/name/duplicate, смена регистра, цвет null очищает, no-op — тот же стор', () => {
    let s = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Здоровье', color: 'green' },
      { id: 'f1', now: NOW },
    ).store;
    s = addCoachNoteFolder(s, { name: 'Зал', color: 'blue' }, { id: 'f2', now: NOW }).store;

    const missing = renameCoachNoteFolder(s, 'нет', 'X');
    expect(missing).toMatchObject({ error: 'not_found', folder: null });
    expect(missing.store).toBe(s);

    const emptyName = renameCoachNoteFolder(s, 'f1', '  ');
    expect(emptyName).toMatchObject({ error: 'name', folder: null });
    expect(emptyName.store).toBe(s);

    const dup = renameCoachNoteFolder(s, 'f1', 'ЗАЛ');
    expect(dup).toMatchObject({ error: 'duplicate', folder: null });
    expect(dup.store).toBe(s);

    const caseOnly = renameCoachNoteFolder(s, 'f1', 'здоровье', { now: LATER });
    expect(caseOnly.error).toBeNull();
    expect(caseOnly.folder).toMatchObject({ id: 'f1', name: 'здоровье', color: 'green', updatedAt: LATER });

    const recolored = updateCoachNoteFolder(caseOnly.store, 'f1', { color: '#00FF00' }, { now: LATER });
    expect(recolored.folder?.color).toBe('#00ff00');

    const cleared = updateCoachNoteFolder(recolored.store, 'f1', { color: null }, { now: LATER });
    expect(cleared.folder?.color).toBeUndefined();
    expect(cleared.folder?.name).toBe('здоровье');

    const noop = updateCoachNoteFolder(cleared.store, 'f1', {});
    expect(noop.store).toBe(cleared.store);
    expect(noop.folder).toBe(cleared.store.items[0]);
  });

  it('removeCoachNoteFolder трогает только реестр; неизвестный id — тот же стор', () => {
    const s = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'A' }, { id: 'f1' }).store;
    expect(removeCoachNoteFolder(s, 'нет')).toBe(s);
    const removed = removeCoachNoteFolder(s, 'f1');
    expect(removed.items).toEqual([]);
    expect(removed).not.toBe(s);
  });

  it('normalize цвет/папка: палитра и hex, лимиты длины, мусор → undefined/null', () => {
    expect(normalizeNoteFolderColor(' Blue ')).toBe('blue');
    expect(normalizeNoteFolderColor('#FFFFFF')).toBe('#ffffff');
    expect(normalizeNoteFolderColor('#abc')).toBe('#abc');
    expect(normalizeNoteFolderColor('junk')).toBeUndefined();
    expect(normalizeNoteFolderColor('#12345')).toBeUndefined();
    expect(normalizeNoteFolderColor('x'.repeat(COACH_NOTE_FOLDER_COLOR_MAX + 5))).toBeUndefined();
    expect(normalizeNoteFolderColor(null)).toBeUndefined();
    expect(COACH_NOTE_FOLDER_COLORS).toContain('teal');

    expect(normalizeNoteFolderId('  ' + 'f'.repeat(80) + ' ')).toHaveLength(COACH_NOTE_FOLDER_ID_MAX);
    expect(normalizeNoteFolderId('')).toBeNull();
    expect(normalizeNoteFolderId(null)).toBeNull();
    expect(normalizeNoteFolderId(123)).toBeNull();
  });

  it('parse/read: битый JSON, чужая версия и мусор → пусто; дубли id/имён и лимиты нормализуются', () => {
    expect(parseCoachNoteFolders('{oops').items).toEqual([]);
    expect(parseCoachNoteFolders(JSON.stringify({ version: 2, items: [] })).items).toEqual([]);
    expect(parseCoachNoteFolders(JSON.stringify({ version: 1, items: 'нет' })).items).toEqual([]);
    expect(parseCoachNoteFolders(null).items).toEqual([]);
    expect(
      parseCoachNoteFolders(
        JSON.stringify({ version: 1, items: ['мусор', { id: 'f1', name: '' }, { name: 'без id' }, null] }),
      ).items,
    ).toEqual([]);

    const longId = 'x'.repeat(100);
    const parsed = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [
          { id: longId, name: '  ' + 'A'.repeat(60) + '  ', color: 'PURPLE', createdAt: NOW },
          { id: longId, name: 'Дубль id', createdAt: NOW },
          { id: 'f2', name: 'a'.repeat(40), createdAt: NOW },
          { id: 'f3', name: ' Норма ', color: 'bad-color', createdAt: 'x'.repeat(100), updatedAt: NOW },
        ],
      }),
    ).items;
    expect(parsed).toHaveLength(2);
    expect(parsed[0].id).toHaveLength(COACH_NOTE_FOLDER_ID_MAX);
    expect(parsed[0].name).toHaveLength(COACH_NOTE_FOLDER_NAME_MAX);
    expect(parsed[0].color).toBe('purple');
    expect(parsed[0].updatedAt).toBe(NOW);
    expect(parsed[1]).toMatchObject({ id: 'f3', name: 'Норма', updatedAt: NOW });
    expect(parsed[1].color).toBeUndefined();

    const many = Array.from({ length: COACH_NOTE_FOLDERS_MAX + 5 }, (_, i) => ({ id: `f${i}`, name: `F${i}` }));
    expect(parseCoachNoteFolders(JSON.stringify({ version: 1, items: many })).items).toHaveLength(
      COACH_NOTE_FOLDERS_MAX,
    );

    expect(readCoachNoteFolders(null).items).toEqual([]);
    expect(
      readCoachNoteFolders({
        getItem: () => {
          throw new Error('denied');
        },
      }).items,
    ).toEqual([]);
  });

  it('writeCoachNoteFoldersChecked: запись+обратное чтение; квота/молчаливая потеря → false', () => {
    const { map, storage } = memStorage();
    const s = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Здоровье' }, { id: 'f1', now: NOW }).store;
    expect(writeCoachNoteFoldersChecked(storage, s)).toBe(true);
    expect(map.get(COACH_NOTE_FOLDERS_KEY)).toBe(serializeCoachNoteFolders(s));
    expect(readCoachNoteFolders(storage).items[0]).toMatchObject({ id: 'f1', name: 'Здоровье' });

    const quota = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(writeCoachNoteFoldersChecked(quota, s)).toBe(false);

    const silent = {
      getItem: () => null,
      setItem: () => {
        /* ничего не сохранил */
      },
    };
    expect(writeCoachNoteFoldersChecked(silent, s)).toBe(false);

    const setOnlyMap = new Map<string, string>();
    const setOnly = {
      setItem: (k: string, v: string) => {
        setOnlyMap.set(k, v);
      },
    };
    expect(writeCoachNoteFoldersChecked(setOnly, s)).toBe(true);
    expect(writeCoachNoteFoldersChecked(null, s)).toBe(false);
  });

  it('clearCoachNoteFolder снимает папку с живых и из корзины, не трогая чужие и updatedAt', () => {
    const notes = store([
      note({ id: 'n1', folderId: 'f1', updatedAt: NOW }),
      note({ id: 'n2', folderId: 'f2' }),
      note({ id: 'n3', folderId: 'f1', deletedAt: LATER }),
      note({ id: 'n4' }),
    ]);
    const cleared = clearCoachNoteFolder(notes, 'f1');
    expect(cleared.items.find((n) => n.id === 'n1')?.folderId).toBeNull();
    expect(cleared.items.find((n) => n.id === 'n1')?.updatedAt).toBe(NOW);
    expect(cleared.items.find((n) => n.id === 'n3')?.folderId).toBeNull();
    expect(cleared.items.find((n) => n.id === 'n2')?.folderId).toBe('f2');
    expect(cleared.items.find((n) => n.id === 'n4')?.folderId).toBeUndefined();
    expect(clearCoachNoteFolder(notes, 'нет')).toBe(notes);
    expect(clearCoachNoteFolder(notes, '')).toBe(notes);
  });

  it('collectCoachNoteFolders считает живые заметки по папкам, includeDeleted — с корзиной', () => {
    const folders = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'f1', name: 'Здоровье', color: 'red' },
          { id: 'f2', name: 'Зал' },
          { id: 'f3', name: 'Пустая' },
        ],
      }),
    );
    const notes = store([
      note({ id: 'n1', folderId: 'f1' }),
      note({ id: 'n2', folderId: 'f1' }),
      note({ id: 'n3', folderId: 'f2', deletedAt: LATER }),
      note({ id: 'n4', folderId: 'f_unknown' }),
      note({ id: 'n5' }),
    ]);
    expect(collectCoachNoteFolders(folders, notes)).toEqual([
      expect.objectContaining({ id: 'f1', name: 'Здоровье', color: 'red', count: 2 }),
      expect.objectContaining({ id: 'f2', name: 'Зал', count: 0 }),
      expect.objectContaining({ id: 'f3', name: 'Пустая', count: 0 }),
    ]);
    expect(collectCoachNoteFolders(folders, notes, { includeDeleted: true }).map((f) => f.count)).toEqual([2, 1, 0]);
    expect(collectCoachNoteFolders(undefined, notes).map((f) => f.id)).toEqual([]);
  });
});

describe('заметка: folderId и remindTime', () => {
  it('normalizeRemindTime: HH:MM 00:00–23:59, H:MM нормализуется, битое → null', () => {
    expect(normalizeRemindTime('09:05')).toBe('09:05');
    expect(normalizeRemindTime(' 9:30 ')).toBe('09:30');
    expect(normalizeRemindTime('00:00')).toBe('00:00');
    expect(normalizeRemindTime('23:59')).toBe('23:59');
    expect(normalizeRemindTime('24:00')).toBeNull();
    expect(normalizeRemindTime('12:60')).toBeNull();
    expect(normalizeRemindTime('-1:00')).toBeNull();
    expect(normalizeRemindTime('12:5')).toBeNull();
    expect(normalizeRemindTime('abc')).toBeNull();
    expect(normalizeRemindTime(null)).toBeNull();
    expect(normalizeRemindTime('12:30:00')).toBeNull();
  });

  it('add: folderId и remindTime сохраняются только с валидным dueAt', () => {
    const r = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', dueAt: '2026-12-25', folderId: '  f1  ', remindTime: '9:05' },
      { id: 'n1', now: NOW },
    );
    expect(r.error).toBeNull();
    expect(r.note).toMatchObject({ dueAt: '2026-12-25', folderId: 'f1', remindTime: '09:05' });

    const noDue = addCoachNote(emptyCoachNotes(), { title: 'Без срока', remindTime: '09:00' }, { id: 'n2', now: NOW });
    expect(noDue.note?.dueAt).toBeNull();
    expect(noDue.note?.remindTime).toBeNull();

    const badDue = addCoachNote(
      emptyCoachNotes(),
      { title: 'Битый срок', dueAt: '2026-02-31', remindTime: '09:00' },
      { id: 'n3', now: NOW },
    );
    expect(badDue.note?.dueAt).toBeNull();
    expect(badDue.note?.remindTime).toBeNull();

    const badTime = addCoachNote(
      emptyCoachNotes(),
      { title: 'Битое время', dueAt: '2026-12-25', remindTime: '25:00' },
      { id: 'n4', now: NOW },
    );
    expect(badTime.note?.dueAt).toBe('2026-12-25');
    expect(badTime.note?.remindTime).toBeNull();

    const emptyFolder = addCoachNote(
      emptyCoachNotes(),
      { title: 'Пустая папка', folderId: '   ' },
      { id: 'n5', now: NOW },
    );
    expect(emptyFolder.note?.folderId).toBeNull();
  });

  it('update: undefined не меняет, null очищает, remindTime без dueAt игнорируется/сбрасывается', () => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', dueAt: '2026-12-25', folderId: 'f1', remindTime: '09:00' },
      { id: 'n1', now: NOW },
    ).store;
    // remindTime отдельным патчем при существующем сроке — работает
    s = updateCoachNote(s, 'n1', { remindTime: '10:15' }, { now: LATER });
    expect(s.items[0].remindTime).toBe('10:15');
    // undefined сохраняет поля
    s = updateCoachNote(s, 'n1', { title: 'Т2' }, { now: LATER });
    expect(s.items[0]).toMatchObject({ title: 'Т2', folderId: 'f1', remindTime: '10:15', dueAt: '2026-12-25' });
    // смена папки; null очищает
    s = updateCoachNote(s, 'n1', { folderId: 'f2' }, { now: LATER });
    expect(s.items[0].folderId).toBe('f2');
    s = updateCoachNote(s, 'n1', { folderId: null, remindTime: null }, { now: LATER });
    expect(s.items[0].folderId).toBeNull();
    expect(s.items[0].remindTime).toBeNull();
    // вернуть время и снять срок → время сбрасывается
    s = updateCoachNote(s, 'n1', { remindTime: '11:00' }, { now: LATER });
    expect(s.items[0].remindTime).toBe('11:00');
    const noDue = updateCoachNote(s, 'n1', { dueAt: null }, { now: LATER });
    expect(noDue.items[0].dueAt).toBeNull();
    expect(noDue.items[0].remindTime).toBeNull();
    // попытка задать remindTime без срока — игнор
    const ignored = updateCoachNote(noDue, 'n1', { remindTime: '12:00' }, { now: LATER });
    expect(ignored.items[0].remindTime).toBeNull();
    // смена даты без патча remindTime сохраняет время
    const withDue = updateCoachNote(ignored, 'n1', { dueAt: '2026-12-26', remindTime: '13:45' }, { now: LATER });
    const moved = updateCoachNote(withDue, 'n1', { dueAt: '2026-12-27' }, { now: LATER });
    expect(moved.items[0]).toMatchObject({ dueAt: '2026-12-27', remindTime: '13:45' });
    // битый dueAt сбрасывает и срок, и время
    const broken = updateCoachNote(moved, 'n1', { dueAt: '2026-02-31' }, { now: LATER });
    expect(broken.items[0].dueAt).toBeNull();
    expect(broken.items[0].remindTime).toBeNull();
  });

  it('parseCoachNotes: legacy v1 без новых полей читается, неизвестная папка сохраняется, битое → null', () => {
    const legacy = JSON.stringify({
      version: 1,
      items: [
        { id: 'old', title: 'Старая', body: 'B', athleteId: 'a1', pinned: false, createdAt: NOW, updatedAt: NOW },
      ],
    });
    const parsed = parseCoachNotes(legacy);
    expect(parsed.items[0]).toMatchObject({
      id: 'old',
      title: 'Старая',
      body: 'B',
      folderId: null,
      remindTime: null,
      dueAt: null,
    });
    // Старый стор без новых полей сериализуется в тот же version: 1 и читается обратно.
    expect(serializeCoachNotes(parsed)).toContain('"version":1');
    expect(parseCoachNotes(serializeCoachNotes(parsed)).items[0]).toMatchObject({ id: 'old', title: 'Старая' });

    const dirty = parseCoachNotes(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'n1', title: 'A', dueAt: '2026-12-10', folderId: '  ' + 'f'.repeat(80) + '  ', remindTime: ' 7:05 ' },
          { id: 'n2', title: 'B', dueAt: null, folderId: 123, remindTime: '09:00' },
          { id: 'n3', title: 'C', dueAt: '2026-12-10', folderId: 'f_unknown', remindTime: '99:99' },
          { id: 'n4', title: 'D', dueAt: 'garbage', remindTime: '09:00' },
        ],
      }),
    );
    const n1 = dirty.items.find((n) => n.id === 'n1')!;
    expect(n1.folderId).toHaveLength(COACH_NOTE_FOLDER_ID_MAX);
    expect(n1.remindTime).toBe('07:05');
    expect(dirty.items.find((n) => n.id === 'n2')).toMatchObject({ folderId: null, remindTime: null });
    expect(dirty.items.find((n) => n.id === 'n3')).toMatchObject({ folderId: 'f_unknown', remindTime: null });
    expect(dirty.items.find((n) => n.id === 'n4')).toMatchObject({ dueAt: null, remindTime: null });
  });

  it('trash/restore сохраняют folderId и remindTime; duplicate копирует, без срока время не тащит', () => {
    const s = addCoachNote(
      emptyCoachNotes(),
      {
        title: 'Т',
        dueAt: '2026-12-25',
        folderId: 'f1',
        remindTime: '09:00',
        checklist: [{ id: 'c1', text: 'пункт', done: false }],
      },
      { id: 'n1', now: NOW },
    ).store;
    const trashed = trashCoachNote(s, 'n1', { now: LATER });
    expect(trashed.items[0]).toMatchObject({ folderId: 'f1', remindTime: '09:00', deletedAt: LATER });
    const restored = restoreCoachNote(trashed, 'n1');
    expect(restored.items[0]).toMatchObject({ folderId: 'f1', remindTime: '09:00', deletedAt: null });

    const dup = duplicateCoachNote(restored, 'n1', { now: LATER });
    const copy = dup.items.find((n) => n.id !== 'n1')!;
    expect(copy).toMatchObject({ folderId: 'f1', remindTime: '09:00', dueAt: '2026-12-25', pinned: false });

    const broken = store([note({ id: 'n2', title: 'X', dueAt: null, remindTime: '09:00' })]);
    const dupBroken = duplicateCoachNote(broken, 'n2', { now: LATER });
    expect(dupBroken.items[0].remindTime).toBeNull();
    expect(dupBroken.items[0].folderId).toBeNull();
  });

  it('rebaseCoachNotes: локальные и внешние правки folderId/remindTime сливаются по полям', () => {
    const base = store([note({ id: 'n1', title: 'T', dueAt: '2026-12-20', folderId: 'f1', remindTime: '08:00' })]);
    const next = store([note({ id: 'n1', title: 'T', dueAt: '2026-12-20', folderId: 'f2', remindTime: '08:00' })]);
    const latest = store([note({ id: 'n1', title: 'T', dueAt: '2026-12-20', folderId: 'f1', remindTime: '09:30' })]);
    const merged = rebaseCoachNotes(base, next, latest).items.find((n) => n.id === 'n1')!;
    expect(merged.folderId).toBe('f2');
    expect(merged.remindTime).toBe('09:30');
  });
});

describe('экспорт/импорт с папками и напоминаниями', () => {
  const seed = () => {
    let folders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Здоровье', color: 'red' },
      { id: 'f1', now: NOW },
    ).store;
    folders = addCoachNoteFolder(folders, { name: 'Зал' }, { id: 'f2', now: NOW }).store;
    let notes = addCoachNote(
      emptyCoachNotes(),
      {
        title: 'Колено',
        body: 'не грузить',
        dueAt: '2026-12-25',
        folderId: 'f1',
        remindTime: '09:30',
        tags: ['колено'],
      },
      { id: 'n1', now: NOW },
    ).store;
    notes = addCoachNote(notes, { title: 'Общая', body: 'без папки' }, { id: 'n2', now: NOW }).store;
    return { folders, notes };
  };

  it('buildNotesExportJson: 2 аргумента — без folders; 3 аргумента — папки нормализуются в файл', () => {
    const { folders, notes } = seed();
    const legacy = JSON.parse(buildNotesExportJson(notes, new Date(NOW))) as Record<string, unknown>;
    expect(legacy).not.toHaveProperty('folders');
    expect(legacy.version).toBe(1);
    const n1 = (legacy.items as CoachNote[]).find((n) => n.id === 'n1')!;
    expect(n1).toMatchObject({ folderId: 'f1', remindTime: '09:30', dueAt: '2026-12-25' });

    const withFolders = JSON.parse(buildNotesExportJson(notes, new Date(NOW), folders)) as {
      folders?: Array<Record<string, unknown>>;
    };
    expect(withFolders.folders).toEqual([
      expect.objectContaining({ id: 'f1', name: 'Здоровье', color: 'red' }),
      expect.objectContaining({ id: 'f2', name: 'Зал' }),
    ]);
    const fromArray = JSON.parse(buildNotesExportJson(notes, new Date(NOW), folders.items)) as { folders?: unknown[] };
    expect(fromArray.folders).toHaveLength(2);
  });

  it('buildNotesMarkdown: папка (имя из реестра/колбэка, экранирование) и напоминание', () => {
    const { folders, notes } = seed();
    const md = buildNotesMarkdown(notes, { folders });
    expect(md).toContain('Папка: Здоровье');
    expect(md).toContain('Срок: 2026-12-25');
    expect(md).toContain('Напоминание: 09:30');

    const mdByName = buildNotesMarkdown(notes, {
      folderName: (id) => (id === 'f1' ? 'Здоровье *важное*' : id),
    });
    expect(mdByName).toContain('Папка: Здоровье \\*важное\\*');

    const mdFallback = buildNotesMarkdown(notes);
    expect(mdFallback).toContain('Папка: f1');
  });

  it('parseNotesImport: старый экспорт без folders → folders: []; с папками — нормализация/лимит/дубли', () => {
    const { folders, notes } = seed();
    const parsed = parseNotesImport(buildNotesExportJson(notes, new Date(NOW), folders));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.folders.map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(parsed.items.find((n) => n.id === 'n1')).toMatchObject({
      folderId: 'f1',
      remindTime: '09:30',
      dueAt: '2026-12-25',
    });

    const parsedLegacy = parseNotesImport(buildNotesExportJson(notes, new Date(NOW)));
    expect(parsedLegacy.ok).toBe(true);
    if (!parsedLegacy.ok) return;
    expect(parsedLegacy.folders).toEqual([]);
    expect(parsedLegacy.items.find((n) => n.id === 'n1')).toMatchObject({ folderId: 'f1', remindTime: '09:30' });

    const dirty = parseNotesImport(
      JSON.stringify({
        version: 1,
        items: [{ id: 'n1', title: 'T', dueAt: '2026-12-25', folderId: '  f1 ', remindTime: '8:05' }],
        folders: [
          { id: 'f1', name: '  Папка 1  ', color: 'BLUE' },
          { id: 'f1', name: 'Дубль id' },
          { id: 'f2', name: 'папка 1' },
          { id: 'f3', name: ' Папка 3 ' },
          ...Array.from({ length: 35 }, (_, i) => ({ id: `extra_${i}`, name: `Extra ${i}` })),
          'мусор',
        ],
      }),
    );
    expect(dirty.ok).toBe(true);
    if (!dirty.ok) return;
    expect(dirty.folders).toHaveLength(COACH_NOTE_FOLDERS_MAX);
    expect(dirty.folders[0]).toMatchObject({ id: 'f1', name: 'Папка 1', color: 'blue' });
    expect(dirty.folders.map((f) => f.id)).toEqual(['f1', 'f3', ...Array.from({ length: 28 }, (_, i) => `extra_${i}`)]);
    expect(dirty.items[0]).toMatchObject({ folderId: 'f1', remindTime: '08:05' });

    const notArray = parseNotesImport(JSON.stringify({ version: 1, items: [{ id: 'x', title: 'X' }], folders: 'нет' }));
    expect(notArray.ok).toBe(true);
    if (notArray.ok) expect(notArray.folders).toEqual([]);
  });

  it('mergeCoachNotesImport: новые папки, дубли id/имени, перепривязка заметок, unknown → null, идемпотентность', () => {
    const currentFolders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Здоровье', color: 'red' },
      { id: 'f1', now: NOW },
    ).store;
    const currentNotes = addCoachNote(
      emptyCoachNotes(),
      { title: 'Старая', folderId: 'f1' },
      { id: 'n1', now: NOW },
    ).store;
    const incomingFolders: CoachNoteFolderStore = {
      version: 1,
      items: [
        { id: 'f1', name: 'ЗДОРОВЬЕ', color: 'blue', createdAt: NOW, updatedAt: NOW },
        { id: 'f2', name: 'Зал', createdAt: NOW, updatedAt: NOW },
        { id: 'f_alias', name: 'здоровье', createdAt: NOW, updatedAt: NOW },
      ],
    };
    const incoming: CoachNote[] = [
      note({ id: 'i1', title: 'Новая в зал', folderId: 'f2' }),
      note({ id: 'i2', title: 'Через алиас', folderId: 'f_alias' }),
      note({ id: 'i3', title: 'Неизвестная папка', folderId: 'f_ghost' }),
      note({ id: 'i4', title: 'Новая в зал', folderId: 'f2' }), // дубль i1 по содержимому, кроме id
    ];
    const merged = mergeCoachNotesImport(currentNotes, incoming, {
      currentFolders,
      incomingFolders,
    });
    expect(merged.foldersAdded).toBe(1);
    expect(merged.foldersRenamed).toBe(0);
    expect(merged.foldersDuplicates).toBe(2);
    expect(merged.foldersDropped).toBe(0);
    expect(merged.folders.items.map((f) => f.id)).toEqual(['f1', 'f2']);
    // Существующая папка не заменена входящей (цвет остался красным).
    expect(merged.folders.items[0]).toMatchObject({ id: 'f1', name: 'Здоровье', color: 'red' });

    expect(merged.added).toBe(3);
    expect(merged.duplicates).toBe(1);
    expect(merged.renamed).toBe(0);
    const byId = new Map(merged.store.items.map((n) => [n.id, n]));
    expect(byId.get('n1')?.folderId).toBe('f1');
    expect(byId.get('i1')?.folderId).toBe('f2');
    expect(byId.get('i2')?.folderId).toBe('f1');
    expect(byId.get('i3')?.folderId).toBeNull();
    expect(byId.has('i4')).toBe(false);

    const again = mergeCoachNotesImport(merged.store, incoming, {
      currentFolders: merged.folders,
      incomingFolders,
    });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(4);
    expect(again.foldersAdded).toBe(0);
    expect(again.foldersDuplicates).toBe(3);
    expect(again.store).toBe(merged.store);
    expect(again.folders).toBe(merged.folders);
  });

  it('mergeCoachNotesImport: отпечаток включает folderId и remindTime', () => {
    const base = addCoachNote(
      emptyCoachNotes(),
      { title: 'Т', body: 'B', dueAt: '2026-12-20', folderId: 'f1', remindTime: '09:00' },
      { id: 'n1', now: NOW },
    ).store;
    const folders = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'f1', name: 'A' },
          { id: 'f2', name: 'B' },
        ],
      }),
    );
    const otherFolder = mergeCoachNotesImport(
      base,
      [note({ id: 'x', title: 'Т', body: 'B', dueAt: '2026-12-20', folderId: 'f2', remindTime: '09:00' })],
      { currentFolders: folders, incomingFolders: folders },
    );
    expect(otherFolder.added).toBe(1);

    const otherTime = mergeCoachNotesImport(
      base,
      [note({ id: 'y', title: 'Т', body: 'B', dueAt: '2026-12-20', folderId: 'f1', remindTime: '09:30' })],
      { currentFolders: folders, incomingFolders: folders },
    );
    expect(otherTime.added).toBe(1);

    const same = mergeCoachNotesImport(
      base,
      [note({ id: 'z', title: 'Т', body: 'B', dueAt: '2026-12-20', folderId: 'f1', remindTime: '09:00' })],
      { currentFolders: folders, incomingFolders: folders },
    );
    expect(same.added).toBe(0);
    expect(same.duplicates).toBe(1);
  });

  it('mergeCoachNotesImport: коллизия id папки с другим именем переименовывает папку и заметки; лимит → folderId null', () => {
    const currentFolders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Старая', color: 'red' },
      { id: 'f1', now: NOW },
    ).store;
    const currentNotes = addCoachNote(
      emptyCoachNotes(),
      { title: 'Старая заметка', folderId: 'f1' },
      { id: 'n1', now: NOW },
    ).store;
    const incomingFolders: CoachNoteFolderStore = {
      version: 1,
      items: [{ id: 'f1', name: 'Новая', createdAt: NOW, updatedAt: NOW }],
    };
    const res = mergeCoachNotesImport(currentNotes, [note({ id: 'i1', title: 'В новой', folderId: 'f1' })], {
      currentFolders,
      incomingFolders,
    });
    expect(res.foldersAdded).toBe(0);
    expect(res.foldersRenamed).toBe(1);
    expect(res.folders.items.map((f) => f.name)).toEqual(['Старая', 'Новая']);
    const renamedFolder = res.folders.items[1];
    expect(renamedFolder.id).not.toBe('f1');
    expect(renamedFolder.id.endsWith('_imp')).toBe(true);
    expect(res.store.items.find((n) => n.id === 'i1')?.folderId).toBe(renamedFolder.id);
    expect(res.store.items.find((n) => n.id === 'n1')?.folderId).toBe('f1');
    expect(res.folders.items[0]).toMatchObject({ id: 'f1', name: 'Старая', color: 'red' });

    let full = emptyCoachNoteFolders();
    for (let i = 0; i < COACH_NOTE_FOLDERS_MAX; i++) {
      full = addCoachNoteFolder(full, { name: `F${i}` }, { id: `f${i}` }).store;
    }
    const limited = mergeCoachNotesImport(
      emptyCoachNotes(),
      [note({ id: 'i2', title: 'Лишняя папка', folderId: 'f_new' })],
      {
        currentFolders: full,
        incomingFolders: { version: 1, items: [{ id: 'f_new', name: 'Новая', createdAt: NOW, updatedAt: NOW }] },
      },
    );
    expect(limited.foldersDropped).toBe(1);
    expect(limited.folders.items).toHaveLength(COACH_NOTE_FOLDERS_MAX);
    expect(limited.added).toBe(1);
    expect(limited.store.items[0].folderId).toBeNull();
  });

  it('mergeCoachNoteFoldersImport: счётчики и не мутирует вход', () => {
    const cur = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'A' }, { id: 'f1' }).store;
    const inc = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'f2', name: 'B' },
          { id: 'f3', name: 'a' },
        ],
      }),
    );
    const res = mergeCoachNoteFoldersImport(cur, inc);
    expect(res.added).toBe(1);
    expect(res.duplicates).toBe(1);
    expect(res.store.items.map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(cur.items).toHaveLength(1);
  });

  it('roundtrip: export (с папками) → parse → merge в пустой профиль сохраняет папки, folderId и remindTime', () => {
    const { folders, notes } = seed();
    const parsed = parseNotesImport(buildNotesExportJson(notes, new Date(NOW), folders));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = mergeCoachNotesImport(emptyCoachNotes(), parsed.items, {
      currentFolders: emptyCoachNoteFolders(),
      incomingFolders: parsed.folders,
    });
    expect(merged.added).toBe(2);
    expect(merged.folders.items.map((f) => f.id).sort()).toEqual(['f1', 'f2']);
    expect(merged.store.items.find((n) => n.id === 'n1')).toMatchObject({
      folderId: 'f1',
      remindTime: '09:30',
      dueAt: '2026-12-25',
    });
    expect(merged.store.items.find((n) => n.id === 'n2')).toMatchObject({ folderId: null, remindTime: null });

    const again = mergeCoachNotesImport(merged.store, parsed.items, {
      currentFolders: merged.folders,
      incomingFolders: parsed.folders,
    });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(2);
    expect(again.foldersAdded).toBe(0);
    expect(again.store).toBe(merged.store);
    expect(again.folders).toBe(merged.folders);
  });
});

describe('filterCoachNotes: folderId', () => {
  const make = () => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Здоровье 1', folderId: 'f1', dueAt: '2026-12-20', remindTime: '09:00', tags: ['здоровье'] },
      { id: 'a', now: '2026-12-01T10:00:00Z' },
    ).store;
    s = addCoachNote(
      s,
      { title: 'Зал 1', folderId: 'f2', dueAt: '2026-12-20' },
      { id: 'b', now: '2026-12-02T10:00:00Z' },
    ).store;
    s = addCoachNote(s, { title: 'Без папки', folderId: null }, { id: 'c', now: '2026-12-03T10:00:00Z' }).store;
    s = addCoachNote(
      s,
      { title: 'Неизвестная папка', folderId: 'f_ghost' },
      { id: 'd', now: '2026-12-04T10:00:00Z' },
    ).store;
    s = trashCoachNote(s, 'b', { now: '2026-12-05T10:00:00Z' });
    return s;
  };

  it('точный id, none/null/пустая строка = без папки; неизвестный id — отдельный bucket', () => {
    const s = make();
    expect(filterCoachNotes(s, { folderId: 'f1' }).map((n) => n.id)).toEqual(['a']);
    expect(filterCoachNotes(s, { folderId: 'f2' }).map((n) => n.id)).toEqual([]);
    expect(filterCoachNotes(s, { folderId: 'f2', deleted: true }).map((n) => n.id)).toEqual(['b']);
    expect(filterCoachNotes(s, { folderId: 'none' }).map((n) => n.id)).toEqual(['c']);
    expect(filterCoachNotes(s, { folderId: null }).map((n) => n.id)).toEqual(['c']);
    expect(filterCoachNotes(s, { folderId: '  ' }).map((n) => n.id)).toEqual(['c']);
    expect(filterCoachNotes(s, { folderId: 'f_ghost' }).map((n) => n.id)).toEqual(['d']);
    expect(filterCoachNotes(s, { folderId: 'f1', query: 'здоровье' }).map((n) => n.id)).toEqual(['a']);
    expect(filterCoachNotes(s, { folderId: 'f1', due: 'today', today: '2026-12-20' }).map((n) => n.id)).toEqual(['a']);
  });

  it('без фильтра folderId возвращает все живые; сортировка не изменилась', () => {
    const s = make();
    expect(
      filterCoachNotes(s)
        .map((n) => n.id)
        .sort(),
    ).toEqual(['a', 'c', 'd']);
    // due: a и b на 2026-12-20 (b свежее — раньше), затем без срока d, c (свежее — раньше).
    expect(sortCoachNotes(s.items, 'due').map((n) => n.id)).toEqual(['b', 'a', 'd', 'c']);
  });
});

describe('legacy v1 и повреждённые ключи', () => {
  it('старые заметки читаются, битый реестр папок безопасен и перезаписывается', () => {
    const { map, storage } = memStorage();
    map.set(COACH_NOTES_KEY, JSON.stringify({ version: 1, items: [{ id: 'old', title: 'Старая', body: 'B' }] }));
    map.set(COACH_NOTE_FOLDERS_KEY, '{битый json');

    expect(readCoachNotes(storage).items[0]).toMatchObject({
      id: 'old',
      title: 'Старая',
      folderId: null,
      remindTime: null,
    });
    expect(readCoachNoteFolders(storage)).toEqual(emptyCoachNoteFolders());

    const fresh = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Новая' }, { id: 'f1' }).store;
    expect(writeCoachNoteFoldersChecked(storage, fresh)).toBe(true);
    expect(readCoachNoteFolders(storage).items[0]).toMatchObject({ id: 'f1', name: 'Новая' });

    // Чужая версия реестра папок тоже не роняет чтение.
    map.set(COACH_NOTE_FOLDERS_KEY, JSON.stringify({ version: 2, items: [{ id: 'x', name: 'X' }] }));
    expect(readCoachNoteFolders(storage).items).toEqual([]);
    // Повреждённые заметки не ломаются от новых полей.
    map.set(COACH_NOTES_KEY, '{oops');
    expect(readCoachNotes(storage).items).toEqual([]);
  });
});

describe('wave23 review fixes', () => {
  it('rebase: локальная очистка dueAt не оставляет внешний remindTime без даты', () => {
    const base = store([note({ id: 'n1', dueAt: '2026-12-25', remindTime: null })]);
    const next = store([note({ id: 'n1', dueAt: null, remindTime: null, updatedAt: LATER })]);
    const latest = store([note({ id: 'n1', dueAt: '2026-12-25', remindTime: '09:00', updatedAt: LATER })]);
    const out = rebaseCoachNotes(base, next, latest).items.find((n) => n.id === 'n1');
    expect(out?.dueAt).toBeNull();
    expect(out?.remindTime).toBeNull();
  });

  it('merge import: коллизия id папок не скрывает входящую заметку как ложный дубль', () => {
    const currentFolders = {
      version: 1 as const,
      items: [{ id: 'f1', name: 'Старая', createdAt: NOW, updatedAt: NOW }],
    };
    const incomingFolders = [{ id: 'f1', name: 'Новая', createdAt: NOW, updatedAt: NOW }];
    const cur = store([note({ id: 'n1', title: 'Одинаково', folderId: 'f1' })]);
    const inc = [note({ id: 'n2', title: 'Одинаково', folderId: 'f1' })];
    const res = mergeCoachNotesImport(cur, inc, { currentFolders, incomingFolders });
    expect(res.added).toBe(1);
    expect(res.duplicates).toBe(0);
    expect(res.store.items.find((n) => n.id === 'n1')?.folderId).toBe('f1');
    expect(res.store.items.find((n) => n.id === 'n2')?.folderId).toBe('f1_imp');
    expect(res.folders.items.some((f) => f.id === 'f1_imp' && f.name === 'Новая')).toBe(true);
  });

  it('foldersDropped считает входящие папки сверх лимита 30', () => {
    const incoming = Array.from({ length: COACH_NOTE_FOLDERS_MAX + 2 }, (_, i) => ({
      id: `f${i}`,
      name: `Папка ${i}`,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    const res = mergeCoachNoteFoldersImport(emptyCoachNoteFolders(), incoming);
    expect(res.store.items).toHaveLength(COACH_NOTE_FOLDERS_MAX);
    expect(res.added).toBe(COACH_NOTE_FOLDERS_MAX);
    expect(res.dropped).toBe(2);
  });

  it('reserved id all/none: не принимаются как id папки и переименовываются при импорте', () => {
    expect(normalizeNoteFolderId('none')).toBeNull();
    expect(normalizeNoteFolderId('ALL')).toBeNull();
    const added = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Служебная' }, { id: 'none', now: NOW });
    expect(added.folder?.id).not.toBe('none');
    const res = mergeCoachNoteFoldersImport(emptyCoachNoteFolders(), [
      { id: 'none', name: 'А', createdAt: NOW, updatedAt: NOW },
      { id: 'all', name: 'Б', createdAt: NOW, updatedAt: NOW },
    ]);
    const ids = res.store.items.map((f) => f.id);
    expect(ids).not.toContain('none');
    expect(ids).not.toContain('all');
    const parsed = parseCoachNotes(serializeCoachNotes(store([note({ id: 'x', folderId: 'none' })])));
    expect(parsed.items[0].folderId).toBeNull();
  });

  it('импорт заметок: reserved-id папки входящей (all/none) переименовывается и перепривязывает заметку', () => {
    const currentFolders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Мои', color: 'green' },
      { id: 'f1', now: NOW },
    ).store;
    const currentNotes = addCoachNote(
      emptyCoachNotes(),
      { title: 'Текущая', folderId: 'f1' },
      { id: 'n1', now: NOW },
    ).store;
    const incomingFolders: CoachNoteFolderStore = {
      version: 1,
      items: [
        { id: 'all', name: 'Служебная ALL', createdAt: NOW, updatedAt: NOW },
        { id: 'none', name: 'Служебная NONE', createdAt: NOW, updatedAt: NOW },
      ],
    };
    const incoming: CoachNote[] = [
      note({ id: 'i1', title: 'Заметка из ALL', folderId: 'all' }),
      note({ id: 'i2', title: 'Заметка из NONE', folderId: 'none' }),
    ];
    const res = mergeCoachNotesImport(currentNotes, incoming, { currentFolders, incomingFolders });
    const folderIds = res.folders.items.map((f) => f.id);
    expect(folderIds).not.toContain('all');
    expect(folderIds).not.toContain('none');
    expect(folderIds).toContain('f1');
    const allFolder = res.folders.items.find((f) => f.name === 'Служебная ALL');
    const noneFolder = res.folders.items.find((f) => f.name === 'Служебная NONE');
    expect(allFolder?.id).toBeTruthy();
    expect(allFolder!.id).not.toBe('all');
    expect(noneFolder?.id).toBeTruthy();
    expect(noneFolder!.id).not.toBe('none');
    expect(res.store.items.find((n) => n.id === 'n1')?.folderId).toBe('f1');
    expect(res.store.items.find((n) => n.id === 'i1')?.folderId).toBe(allFolder!.id);
    expect(res.store.items.find((n) => n.id === 'i2')?.folderId).toBe(noneFolder!.id);
    expect(res.added).toBe(2);
    expect(res.duplicates).toBe(0);
  });

  it('rebase: очистка dueAt локально гасит внешний remindTime и не теряет остальные поля', () => {
    const baseNote = note({
      id: 'n1',
      title: 'Исходный',
      body: 'Базовый текст',
      dueAt: '2026-12-25',
      remindTime: null,
      folderId: 'f1',
      priority: 'normal',
      checklist: [{ id: 'c1', text: 'Пункт', done: false }],
      tags: ['колено'],
      attachments: [{ id: 'a1', kind: 'photo' as const, mime: 'image/jpeg', size: 123, name: 'x.jpg', createdAt: NOW }],
    });
    const base = store([baseNote]);
    const next = store([
      {
        ...baseNote,
        title: 'Локальное имя',
        dueAt: null,
        remindTime: null,
        priority: 'high',
        updatedAt: LATER,
      },
    ]);
    const latest = store([
      {
        ...baseNote,
        body: 'Внешний текст',
        remindTime: '09:00',
        pinned: true,
        updatedAt: LATER,
      },
    ]);
    const out = rebaseCoachNotes(base, next, latest).items.find((n) => n.id === 'n1')!;
    expect(out).toMatchObject({
      id: 'n1',
      title: 'Локальное имя',
      body: 'Внешний текст',
      dueAt: null,
      remindTime: null,
      pinned: true,
      priority: 'high',
      folderId: 'f1',
      checklist: [{ id: 'c1', text: 'Пункт', done: false }],
      tags: ['колено'],
      attachments: [{ id: 'a1', kind: 'photo', mime: 'image/jpeg', size: 123, name: 'x.jpg', createdAt: NOW }],
    });
    // Стор после rebase читается без «времени без срока».
    const parsed = parseCoachNotes(serializeCoachNotes({ version: 1, items: [out] }));
    expect(parsed.items[0]).toMatchObject({ dueAt: null, remindTime: null, title: 'Локальное имя', folderId: 'f1' });
  });

  it('reserved id: update отклоняет all/none, обычные id сохраняются, регистр не важен', () => {
    const legacy: CoachNoteFolderStore = {
      version: 1,
      items: [{ id: 'none', name: 'Служебная', createdAt: NOW, updatedAt: NOW }],
    };
    const upd = updateCoachNoteFolder(legacy, 'none', { name: 'Другая' });
    expect(upd).toMatchObject({ error: 'not_found', folder: null });
    expect(upd.store).toBe(legacy);
    expect(renameCoachNoteFolder(legacy, 'NONE', 'Другая')).toMatchObject({ error: 'not_found', folder: null });

    const normal = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Обычная' }, { id: 'fl_ok', now: NOW }).store;
    expect(normal.items[0].id).toBe('fl_ok');
    const renamed = renameCoachNoteFolder(normal, 'fl_ok', 'Переименованная', { now: LATER });
    expect(renamed.error).toBeNull();
    expect(renamed.folder).toMatchObject({ id: 'fl_ok', name: 'Переименованная' });

    // Регистр reserved не важен: add/parse не дают id all/none.
    expect(normalizeNoteFolderId('NoNe')).toBeNull();
    expect(normalizeNoteFolderId('ALL')).toBeNull();
    const addedCases = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Регистр' }, { id: 'ALL', now: NOW });
    expect(addedCases.folder?.id.toLowerCase()).not.toBe('all');

    const parsed = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'None', name: 'Н', createdAt: NOW },
          { id: 'All', name: 'А', createdAt: NOW },
          { id: 'fl_normal', name: 'Нормальная', createdAt: NOW },
        ],
      }),
    );
    expect(parsed.items.map((f) => f.id)).toEqual(['folder_None', 'folder_All', 'fl_normal']);

    // Сырой реестр с reserved-id нормализуется даже без входящих папок.
    const rawStore: CoachNoteFolderStore = {
      version: 1,
      items: [{ id: 'all', name: 'Служебная ALL', createdAt: NOW, updatedAt: NOW }],
    };
    const merged = mergeCoachNoteFoldersImport(rawStore, []);
    expect(merged.added).toBe(0);
    expect(merged.store.items[0].id).toBe('folder_all');
  });

  it('reserved-id входящая папка с дублем имени перепривязывает заметку к оставшейся папке', () => {
    const incomingFolders: CoachNoteFolderStore = {
      version: 1,
      items: [
        { id: 'none', name: 'Общая', createdAt: NOW, updatedAt: NOW },
        { id: 'NONE', name: 'общая', createdAt: NOW, updatedAt: NOW },
      ],
    };
    const res = mergeCoachNotesImport(emptyCoachNotes(), [note({ id: 'i1', title: 'Заметка', folderId: 'NONE' })], {
      currentFolders: emptyCoachNoteFolders(),
      incomingFolders,
    });
    expect(res.folders.items).toHaveLength(1);
    const kept = res.folders.items[0];
    expect(kept.id.toLowerCase()).not.toBe('none');
    expect(res.store.items[0]?.folderId).toBe(kept.id);
  });
});
