/**
 * coach-notes-wave25.test.ts — волна 25 для заметок профиля (Apple Notes-like):
 *  • умные папки: правила (тег/напоминание/вложения/приоритет/текст), живые
 *    счётчики и фильтрация, сохранение в реестре/экспорте/импорте, совместимость
 *    со старыми папками без `smart`;
 *  • PIN-замок заметки: флаг `locked` переживает чтение/правку/экспорт/импорт/
 *    дублирование/rebase, настройки PIN лежат в отдельном ключе как соль+хэш
 *    (не plaintext), проверка PIN; текст заблокированной заметки не матчится
 *    поиском и правилами-запросами;
 *  • вложения PDF и скан: allowlist mime, лимиты, сводка и расширения.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_NOTE_ATTACHMENT_BYTES_MAX,
  COACH_NOTE_LOCK_KEY,
  COACH_NOTE_PIN_LENGTH,
  addCoachNote,
  addCoachNoteFolder,
  buildNotesExportJson,
  collectCoachNoteFolders,
  createCoachNoteLock,
  disableCoachNoteLock,
  duplicateCoachNote,
  emptyCoachNoteFolders,
  emptyCoachNoteLockSettings,
  emptyCoachNotes,
  filterCoachNotes,
  hasCoachNotePin,
  normalizeAttachments,
  normalizeNoteFolderSmart,
  normalizeNotePin,
  noteMatchesSmart,
  parseCoachNoteFolders,
  parseCoachNoteLockSettings,
  parseCoachNotes,
  parseNotesImport,
  readCoachNoteFolders,
  readCoachNoteLockSettings,
  rebaseCoachNotes,
  serializeCoachNoteFolders,
  serializeCoachNotes,
  updateCoachNote,
  updateCoachNoteFolder,
  verifyCoachNotePin,
  writeCoachNoteFolders,
  writeCoachNoteLockSettings,
  unlockAllCoachNotes,
  type CoachNote,
  type CoachNoteAttachment,
  type CoachNoteFolderSmart,
  type CoachNotesStore,
} from '../coach-notes.engine';
import {
  NOTE_PDF_MIME,
  attachmentSummary,
  extensionForMime,
  inferNoteAttachmentKind,
  isSupportedNoteAttachment,
} from '../../note-media.engine';

const NOW = '2026-12-20T10:00:00.000Z';
const LATER = '2026-12-20T11:00:00.000Z';

const photo = (id: string, over: Partial<CoachNoteAttachment> = {}): CoachNoteAttachment => ({
  id,
  kind: 'photo',
  mime: 'image/jpeg',
  size: 1024,
  createdAt: NOW,
  ...over,
});

const pdf = (id: string, over: Partial<CoachNoteAttachment> = {}): CoachNoteAttachment => ({
  id,
  kind: 'pdf',
  mime: 'application/pdf',
  size: 4096,
  name: 'analizy.pdf',
  createdAt: NOW,
  ...over,
});

const scan = (id: string, over: Partial<CoachNoteAttachment> = {}): CoachNoteAttachment => ({
  id,
  kind: 'scan',
  mime: 'image/jpeg',
  size: 2048,
  createdAt: NOW,
  ...over,
});

const mapStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
};

describe('умные папки: модель и нормализация', () => {
  it('создание/правка хранят нормализованные правила, переименование их не теряет', () => {
    const created = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      {
        name: 'Колено',
        color: 'red',
        smart: {
          tag: ' #колено ',
          hasReminder: true,
          hasAttachments: true,
          priority: 'high',
          query: '  тяжёлый  ',
        },
      },
      { id: 'fs', now: NOW },
    );
    expect(created.error).toBeNull();
    expect(created.folder).toMatchObject({
      id: 'fs',
      name: 'Колено',
      color: 'red',
      smart: {
        tag: 'колено',
        hasReminder: true,
        hasAttachments: true,
        priority: 'high',
        query: 'тяжёлый',
      },
    });
    const raw = serializeCoachNoteFolders(created.store);
    const parsed = parseCoachNoteFolders(raw);
    expect(parsed.items[0].smart).toEqual(created.folder?.smart);

    const renamed = updateCoachNoteFolder(created.store, 'fs', { name: 'Травмы' }, { now: LATER });
    expect(renamed.error).toBeNull();
    expect(renamed.folder?.smart?.tag).toBe('колено');
    expect(renamed.folder?.smart?.query).toBe('тяжёлый');

    const changed = updateCoachNoteFolder(
      created.store,
      'fs',
      { smart: { tag: 'зал', priority: 'normal' } as unknown as CoachNoteFolderSmart },
      { now: LATER },
    );
    expect(changed.folder?.smart).toEqual({ tag: 'зал', priority: 'medium' });
    const cleared = updateCoachNoteFolder(changed.store, 'fs', { smart: null }, { now: LATER });
    expect(cleared.folder?.smart).toBeUndefined();
  });

  it('старые папки без smart читаются как раньше, битые правила отбрасываются', () => {
    const old = parseCoachNoteFolders(
      JSON.stringify({
        version: 1,
        items: [{ id: 'f1', name: 'Здоровье', color: 'green', createdAt: NOW, updatedAt: NOW }],
      }),
    );
    expect(old.items).toHaveLength(1);
    expect(old.items[0].smart).toBeUndefined();
    expect(old.items[0]).toMatchObject({ id: 'f1', name: 'Здоровье', color: 'green' });

    const raw = JSON.stringify({
      version: 1,
      items: [
        { id: 'f1', name: 'Битая', smart: { priority: 'urgent', hasReminder: false, query: '   ' } },
        { id: 'f2', name: 'Пустая', smart: 'мусор' },
      ],
    });
    const parsed = parseCoachNoteFolders(raw);
    expect(parsed.items.map((f) => f.smart)).toEqual([undefined, undefined]);

    expect(normalizeNoteFolderSmart(null)).toBeUndefined();
    expect(normalizeNoteFolderSmart({})).toBeUndefined();
    expect(normalizeNoteFolderSmart({ hasReminder: false })).toBeUndefined();
    expect(normalizeNoteFolderSmart({ priority: 'normal' })).toEqual({ priority: 'medium' });
    expect(normalizeNoteFolderSmart({ tag: '#', query: '  ' })).toBeUndefined();
  });
});

describe('умные папки: живые счётчики и фильтрация', () => {
  let store: CoachNotesStore;
  const seed = (): CoachNotesStore => {
    let s = emptyCoachNotes();
    s = addCoachNote(
      s,
      {
        title: 'Колено',
        body: 'не грузить 100',
        tags: ['колено'],
        dueAt: '2026-12-25',
        priority: 'high',
        folderId: 'f1',
        attachments: [pdf('p1')],
      },
      { id: 'n1', now: '2026-12-20T10:01:00.000Z' },
    ).store;
    s = addCoachNote(
      s,
      { title: 'Ферритин', body: 'пересдать', tags: ['анализы'], priority: 'normal' },
      { id: 'n2', now: '2026-12-20T10:02:00.000Z' },
    ).store;
    s = addCoachNote(
      s,
      {
        title: 'Сон',
        body: 'спать 8 часов',
        tags: ['колено'],
        dueAt: '2026-12-26',
        priority: 'low',
        attachments: [scan('s1')],
      },
      { id: 'n3', now: '2026-12-20T10:03:00.000Z' },
    ).store;
    s = addCoachNote(
      s,
      { title: 'Колено в корзине', body: 'старое', tags: ['колено'], attachments: [photo('ph1')] },
      { id: 'n4', now: '2026-12-20T10:04:00.000Z' },
    ).store;
    s = addCoachNote(
      s,
      {
        title: 'Секретное колено',
        body: 'тайна',
        tags: ['колено'],
        dueAt: '2026-12-25',
        priority: 'high',
        locked: true,
      },
      { id: 'n5', now: '2026-12-20T10:05:00.000Z' },
    ).store;
    s = parseCoachNotes(
      serializeCoachNotes({
        version: 1,
        items: s.items.map((n) => (n.id === 'n4' ? { ...n, deletedAt: '2026-12-20T10:06:00.000Z' } : n)),
      }),
    );
    return s;
  };

  it('счётчики умной папки — совпадения по правилам; корзина учитывается только по includeDeleted/trash', () => {
    store = seed();
    const folders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'Колено', smart: { tag: 'колено' } },
      { id: 'fs', now: NOW },
    ).store;
    const withNormal = addCoachNoteFolder(folders, { name: 'Здоровье' }, { id: 'f1', now: NOW }).store;
    const counts = collectCoachNoteFolders(withNormal, store);
    expect(counts.find((f) => f.id === 'fs')).toMatchObject({ count: 3 });
    expect(counts.find((f) => f.id === 'f1')).toMatchObject({ count: 1 });
    const withDeleted = collectCoachNoteFolders(withNormal, store, { includeDeleted: true });
    expect(withDeleted.find((f) => f.id === 'fs')).toMatchObject({ count: 4 });
  });

  it('правила комбинируются: тег+напоминание, вложения, приоритет, текст; корзина — отдельно', () => {
    store = seed();
    const ids = (opts: Parameters<typeof filterCoachNotes>[1]) =>
      filterCoachNotes(store, opts)
        .map((n) => n.id)
        .sort();
    expect(ids({ smart: { tag: 'колено', hasReminder: true } })).toEqual(['n1', 'n3', 'n5']);
    expect(ids({ smart: { hasAttachments: true } })).toEqual(['n1', 'n3']);
    expect(ids({ smart: { priority: 'high' } })).toEqual(['n1', 'n5']);
    expect(ids({ smart: { tag: 'колено' }, deleted: true })).toEqual(['n4']);
    expect(ids({ smart: { query: 'колено' } })).toEqual(['n1', 'n3']);
    expect(ids({ smart: { priority: 'low', hasAttachments: true } })).toEqual(['n3']);
  });

  it('заблокированная заметка не матчится текстовым поиском и query-правилом, но матчится тегом', () => {
    store = seed();
    const ids = (opts: Parameters<typeof filterCoachNotes>[1]) =>
      filterCoachNotes(store, opts)
        .map((n) => n.id)
        .sort();
    expect(ids({ query: 'тайна' })).toEqual([]);
    expect(ids({ query: 'Секретное' })).toEqual([]);
    expect(ids({ query: 'колено' })).toEqual(['n1', 'n3']);
    expect(ids({ smart: { query: 'тайна' } })).toEqual([]);
    expect(ids({ smart: { tag: 'колено' } })).toEqual(['n1', 'n3', 'n5']);
    const locked = store.items.find((n) => n.id === 'n5') as CoachNote;
    expect(noteMatchesSmart(locked, { tag: 'колено' })).toBe(true);
    expect(noteMatchesSmart(locked, { query: 'тайна' })).toBe(false);
  });

  it('реестр умных папок переживает запись/чтение и экспорт/импорт', () => {
    const storage = mapStorage();
    const folders = addCoachNoteFolder(
      emptyCoachNoteFolders(),
      { name: 'С файлами', smart: { hasAttachments: true, priority: 'medium' } },
      { id: 'fs', now: NOW },
    ).store;
    writeCoachNoteFolders(storage, folders);
    expect(readCoachNoteFolders(storage).items[0].smart).toEqual({
      hasAttachments: true,
      priority: 'medium',
    });

    let notes = emptyCoachNotes();
    notes = addCoachNote(notes, { title: 'С PDF', attachments: [pdf('p1')] }, { id: 'n1', now: NOW }).store;
    const json = buildNotesExportJson(
      notes,
      new Date(NOW),
      storage.getItem('he_coach_notes_folders') ? folders : folders,
    );
    const parsed = JSON.parse(json) as { folders?: Array<{ id: string; smart?: unknown }> };
    expect(parsed.folders?.[0]).toMatchObject({
      id: 'fs',
      smart: { hasAttachments: true, priority: 'medium' },
    });
  });
});

describe('PIN-замок заметки: модель и перенос данных', () => {
  it('locked переживает чтение/правку/дублирование/rebase; false снимает поле', () => {
    let s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Секрет', body: 'не показывать', locked: true },
      { id: 'n1', now: NOW },
    ).store;
    expect(s.items[0].locked).toBe(true);
    expect(parseCoachNotes(serializeCoachNotes(s)).items[0].locked).toBe(true);
    // Правка текста не снимает замок.
    s = updateCoachNote(s, 'n1', { title: 'Секрет 2' }, { now: LATER });
    expect(s.items[0].locked).toBe(true);
    expect(s.items[0].title).toBe('Секрет 2');
    // Старые заметки без поля читаются без locked.
    const legacy = parseCoachNotes(
      JSON.stringify({
        version: 1,
        items: [{ id: 'old', title: 'Старая', body: 'текст', createdAt: NOW, updatedAt: NOW }],
      }),
    );
    expect(legacy.items[0].locked).toBeUndefined();

    // Дубликат заблокированной заметки тоже заблокирован.
    const dup = duplicateCoachNote(s, 'n1', { now: LATER });
    expect(dup.items[0].id).not.toBe('n1');
    expect(dup.items[0].locked).toBe(true);

    // Локальное снятие замка в rebase не теряется.
    const next = updateCoachNote(s, 'n1', { locked: false }, { now: LATER });
    expect('locked' in next.items[0]).toBe(false);
    const latest = updateCoachNote(s, 'n1', { title: 'Чужая правка' }, { now: LATER });
    const rebased = rebaseCoachNotes(s, next, latest);
    const merged = rebased.items.find((n) => n.id === 'n1') as CoachNote;
    expect(merged.title).toBe('Чужая правка');
    expect(merged.locked).toBeUndefined();
  });

  it('экспорт/импорт сохраняют locked и не добавляют поле открытым заметкам', () => {
    let s = emptyCoachNotes();
    s = addCoachNote(s, { title: 'Открытая' }, { id: 'n1', now: NOW }).store;
    s = addCoachNote(s, { title: 'Закрытая', locked: true }, { id: 'n2', now: LATER }).store;
    const json = buildNotesExportJson(s, new Date(LATER));
    const parsedJson = JSON.parse(json) as { items: Array<Record<string, unknown>> };
    expect(parsedJson.items.find((n) => n.id === 'n1')).not.toHaveProperty('locked');
    expect(parsedJson.items.find((n) => n.id === 'n2')).toMatchObject({ locked: true });

    const imported = parseNotesImport(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.items.find((n) => n.id === 'n2')?.locked).toBe(true);
      expect(imported.items.find((n) => n.id === 'n1')?.locked).toBeUndefined();
    }
  });

  it('unlockAllCoachNotes снимает замок со всех заметок', () => {
    let s = emptyCoachNotes();
    s = addCoachNote(s, { title: 'A', locked: true }, { id: 'n1', now: NOW }).store;
    s = addCoachNote(s, { title: 'B' }, { id: 'n2', now: LATER }).store;
    const cleared = unlockAllCoachNotes(s);
    expect(cleared.items.every((n) => n.locked === undefined)).toBe(true);
    expect(unlockAllCoachNotes(cleared)).toBe(cleared);
  });
});

describe('PIN-замок заметок: настройки и проверка', () => {
  it('политика PIN: ровно 4 цифры', () => {
    expect(COACH_NOTE_PIN_LENGTH).toBe(4);
    expect(normalizeNotePin('1234')).toBe('1234');
    expect(normalizeNotePin(' 1234 ')).toBe('1234');
    expect(normalizeNotePin('123')).toBeNull();
    expect(normalizeNotePin('12345')).toBeNull();
    expect(normalizeNotePin('12a4')).toBeNull();
    expect(normalizeNotePin(null)).toBeNull();
  });

  it('createCoachNoteLock хранит соль+хэш, не plaintext; verify различает верный и неверный PIN', async () => {
    const bad = await createCoachNoteLock('12');
    expect(bad.error).toBe('length');
    expect(bad.settings).toBeNull();
    const nonDigit = await createCoachNoteLock('abcd');
    expect(nonDigit.error).toBe('nondigit');

    const res = await createCoachNoteLock('1234', { now: NOW });
    expect(res.error).toBeNull();
    const settings = res.settings!;
    expect(settings.enabled).toBe(true);
    expect(settings.salt.length).toBeGreaterThan(0);
    expect(settings.hash.length).toBeGreaterThan(0);
    const raw = JSON.stringify(settings);
    expect(raw).not.toContain('1234');
    expect(hasCoachNotePin(settings)).toBe(true);

    expect(await verifyCoachNotePin(settings, '1234')).toBe(true);
    expect(await verifyCoachNotePin(settings, '4321')).toBe(false);
    expect(await verifyCoachNotePin(settings, '123')).toBe(false);
    expect(await verifyCoachNotePin(emptyCoachNoteLockSettings(), '1234')).toBe(false);

    // Та же соль/пин → тот же хэш; новая соль → другой хэш.
    const same = await createCoachNoteLock('1234', { salt: settings.salt, now: NOW });
    expect(same.settings?.hash).toBe(settings.hash);
    const other = await createCoachNoteLock('1234', { now: LATER });
    expect(other.settings?.hash).not.toBe(settings.hash);
  });

  it('read/write настроек в отдельном ключе, терпимый разбор и disable', async () => {
    const storage = mapStorage();
    expect(readCoachNoteLockSettings(storage).enabled).toBe(false);
    expect(readCoachNoteLockSettings(null).enabled).toBe(false);
    const res = await createCoachNoteLock('4321', { now: NOW });
    const settings = res.settings!;
    expect(writeCoachNoteLockSettings(storage, settings)).toBe(true);
    const raw = storage.getItem(COACH_NOTE_LOCK_KEY) ?? '';
    expect(raw).not.toContain('4321');
    const read = readCoachNoteLockSettings(storage);
    expect(read.enabled).toBe(true);
    expect(read.hash).toBe(settings.hash);
    expect(await verifyCoachNotePin(read, '4321')).toBe(true);

    // Битый JSON / чужая версия → пустые настройки.
    expect(parseCoachNoteLockSettings('{oops').enabled).toBe(false);
    expect(parseCoachNoteLockSettings(JSON.stringify({ version: 2, enabled: true, hash: 'x' })).enabled).toBe(false);
    // Без соли/хэша enabled не считается включённым.
    expect(parseCoachNoteLockSettings(JSON.stringify({ version: 1, enabled: true })).enabled).toBe(false);

    const disabled = disableCoachNoteLock(read, { now: LATER });
    expect(hasCoachNotePin(disabled)).toBe(false);
    expect(disabled.hash).toBe('');
    expect(disabled.salt).toBe('');
    expect(writeCoachNoteLockSettings(storage, disabled)).toBe(true);
    expect(readCoachNoteLockSettings(storage).enabled).toBe(false);

    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(writeCoachNoteLockSettings(failing, settings)).toBe(false);
  });
});

describe('вложения PDF и скан', () => {
  it('normalizeAttachments пропускает pdf/scan и отбрасывает чужой mime, несоответствие и перелимит', () => {
    const parsed = normalizeAttachments([
      pdf('p1'),
      scan('s1'),
      // PDF с чужим mime — не pdf.
      { id: 'bad1', kind: 'pdf', mime: 'image/jpeg', size: 10 },
      // image с kind=pdf — отклонён.
      { id: 'bad2', kind: 'pdf', mime: 'image/jpeg', size: 10 },
      // scan с audio mime — отклонён.
      { id: 'bad3', kind: 'scan', mime: 'audio/webm', size: 10 },
      // photo с application/pdf — отклонён.
      { id: 'bad4', kind: 'photo', mime: 'application/pdf', size: 10 },
      // Перелимит PDF/скана — отклонён.
      pdf('big1', { size: COACH_NOTE_ATTACHMENT_BYTES_MAX + 1 }),
      scan('big2', { size: COACH_NOTE_ATTACHMENT_BYTES_MAX + 1 }),
      // Mime без kind: application/pdf восстанавливается как pdf, image — photo.
      { id: 'auto1', mime: 'application/pdf', size: 12 },
      { id: 'auto2', mime: 'image/png', size: 13 },
    ]);
    expect(parsed.map((a) => `${a.id}:${a.kind}`)).toEqual(['p1:pdf', 's1:scan', 'auto1:pdf', 'auto2:photo']);
    expect(parsed[0]).toMatchObject({ kind: 'pdf', mime: 'application/pdf', size: 4096 });
    expect(parsed[1]).toMatchObject({ kind: 'scan', mime: 'image/jpeg', size: 2048 });
  });

  it('заметка только с PDF/сканом валидна; круг чтения сохраняет виды; дубликат копирует метаданные', () => {
    const added = addCoachNote(emptyCoachNotes(), { attachments: [pdf('p1'), scan('s1')] }, { id: 'n1', now: NOW });
    expect(added.error).toBeNull();
    expect(added.note?.attachments).toHaveLength(2);
    const parsed = parseCoachNotes(serializeCoachNotes(added.store));
    expect(parsed.items[0].attachments?.map((a) => a.kind)).toEqual(['pdf', 'scan']);
    const dup = duplicateCoachNote(added.store, 'n1', { now: LATER });
    expect(dup.items[0].attachments?.map((a) => a.kind)).toEqual(['pdf', 'scan']);
    expect(dup.items[0].attachments?.[0].id).not.toBe('p1');
  });

  it('сводка и allowlist note-media знают PDF/скан; расширение PDF — pdf', () => {
    expect(isSupportedNoteAttachment('pdf', NOTE_PDF_MIME)).toBe(true);
    expect(isSupportedNoteAttachment('pdf', 'image/jpeg')).toBe(false);
    expect(isSupportedNoteAttachment('scan', 'image/png')).toBe(true);
    expect(isSupportedNoteAttachment('scan', 'audio/webm')).toBe(false);
    expect(isSupportedNoteAttachment('photo', 'application/pdf')).toBe(false);
    expect(inferNoteAttachmentKind('application/pdf')).toBe('pdf');
    expect(inferNoteAttachmentKind('image/jpeg')).toBe('photo');
    expect(inferNoteAttachmentKind('audio/mp4')).toBe('audio');
    expect(inferNoteAttachmentKind('text/plain')).toBeNull();
    expect(extensionForMime('application/pdf')).toBe('pdf');

    expect(
      attachmentSummary([{ kind: 'photo' }, { kind: 'scan' }, { kind: 'pdf' }, { kind: 'audio', durationMs: 42_000 }]),
    ).toBe('1 фото · 1 скан · 1 PDF · 1 аудио 0:42');
    expect(attachmentSummary([{ kind: 'pdf' }, { kind: 'pdf' }])).toBe('2 PDF');
    expect(attachmentSummary([{ kind: 'scan' }, { kind: 'scan' }])).toBe('2 скана');
  });
});
