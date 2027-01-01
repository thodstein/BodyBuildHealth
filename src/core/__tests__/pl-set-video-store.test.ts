/**
 * pl-set-video-store.test.ts — IndexedDB-хранилище видео подходов (desktop).
 *
 * Контракт: сохранили Blob → получили короткую ссылку `idb:set-video/<id>` →
 * прочитали по ссылке или id → удалили; слишком большой/пустой файл отклоняется
 * явной ошибкой; осиротевшие записи убирает pruneSetVideoBlobs (с опциональным
 * возрастом-порогом). Как и note-media-store, в тестах по умолчанию работает
 * in-memory ветка, а ветка IndexedDB проверяется с моком indexedDB из setup.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PL_SET_VIDEO_MAX_BYTES,
  PL_SET_VIDEO_TOTAL_MAX_BYTES,
  __resetPlSetVideoStoreForTests,
  clearAllSetVideoBlobs,
  closeSetVideoDb,
  deleteSetVideoBlob,
  getSetVideoBlob,
  getSetVideoStorageUsage,
  isSetVideoUri,
  listSetVideoBlobs,
  listSetVideoBlobsStrict,
  pruneSetVideoBlobs,
  restoreSetVideoBlob,
  saveSetVideoBlob,
} from '../pl-set-video-store';

const blobOf = (text = 'video-bytes') => new Blob([text], { type: 'video/webm' });

const blobText = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

beforeEach(() => {
  __resetPlSetVideoStoreForTests();
});

afterEach(() => {
  __resetPlSetVideoStoreForTests();
  vi.unstubAllEnvs();
});

describe('pl-set-video-store: closeSetVideoDb (сброс соединения)', () => {
  it('сбрасывает хранилище без исключений и очищает memory-fallback', async () => {
    const saved = await saveSetVideoBlob(blobOf());
    await expect(getSetVideoBlob(saved.uri)).resolves.not.toBeNull();
    expect(() => closeSetVideoDb()).not.toThrow();
    await expect(getSetVideoBlob(saved.uri)).resolves.toBeNull();
    // повторный вызов безопасен
    expect(() => closeSetVideoDb()).not.toThrow();
  });
});

describe('pl-set-video-store: memory-ветка и контракт ссылок', () => {
  it('сохраняет Blob и отдаёт его по ссылке idb:set-video/<id> и по id', async () => {
    const saved = await saveSetVideoBlob(blobOf());
    expect(saved.id).toBeTruthy();
    expect(saved.uri).toBe(`idb:set-video/${saved.id}`);
    expect(isSetVideoUri(saved.uri)).toBe(true);
    expect(isSetVideoUri(saved.id)).toBe(false);

    const byUri = await getSetVideoBlob(saved.uri);
    expect(byUri).toBeInstanceOf(Blob);
    expect(byUri?.type).toBe('video/webm');
    expect(byUri?.size).toBe(11);
    expect(await blobText(byUri as Blob)).toBe('video-bytes');

    const byId = await getSetVideoBlob(saved.id);
    expect(byId).toBeInstanceOf(Blob);
    expect(byId?.size).toBe(11);
  });

  it('isSetVideoUri принимает только idb:set-video/<id> и не пропускает мусор', () => {
    expect(isSetVideoUri('idb:set-video/abc-123')).toBe(true);
    expect(isSetVideoUri('  idb:set-video/abc  ')).toBe(true);
    expect(isSetVideoUri('idb:set-video/')).toBe(false);
    expect(isSetVideoUri('idb:set-video/../evil')).toBe(false);
    expect(isSetVideoUri('idb:set-video/a b')).toBe(false);
    expect(isSetVideoUri('blob:app://healthengine.local/x')).toBe(false);
    expect(isSetVideoUri('data:video/webm;base64,AAAA')).toBe(false);
    expect(isSetVideoUri('file:///C:/video.mp4')).toBe(false);
    expect(isSetVideoUri('')).toBe(false);
    expect(isSetVideoUri(null)).toBe(false);
    expect(isSetVideoUri(42)).toBe(false);
  });

  it('пустой/некорректный/слишком большой файл отклоняется явной ошибкой', async () => {
    await expect(saveSetVideoBlob(new Blob([], { type: 'video/webm' }))).rejects.toThrow(/пустое|некорректное/i);
    await expect(saveSetVideoBlob(null as unknown as Blob)).rejects.toThrow();

    const tooBig = { size: PL_SET_VIDEO_MAX_BYTES + 1, type: 'video/webm' } as unknown as Blob;
    await expect(saveSetVideoBlob(tooBig)).rejects.toThrow(/лимита/i);

    const notBlob = { size: 10, type: 'video/webm' } as unknown as Blob;
    await expect(saveSetVideoBlob(notBlob)).rejects.toThrow(/Blob/i);
  });

  it('неизвестные и некорректные ссылки дают null/false, удаление по ссылке и id', async () => {
    await expect(getSetVideoBlob('idb:set-video/unknown')).resolves.toBeNull();
    await expect(getSetVideoBlob('blob:app://x')).resolves.toBeNull();
    await expect(getSetVideoBlob('')).resolves.toBeNull();
    await expect(deleteSetVideoBlob('idb:set-video/unknown')).resolves.toBe(false);
    await expect(deleteSetVideoBlob('file:///a.mp4')).resolves.toBe(false);

    const first = await saveSetVideoBlob(blobOf('one'));
    await expect(deleteSetVideoBlob(first.uri)).resolves.toBe(true);
    await expect(deleteSetVideoBlob(first.uri)).resolves.toBe(false);
    await expect(getSetVideoBlob(first.uri)).resolves.toBeNull();

    const second = await saveSetVideoBlob(blobOf('two'));
    await expect(deleteSetVideoBlob(second.id)).resolves.toBe(true);
    await expect(getSetVideoBlob(second.uri)).resolves.toBeNull();
  });

  it('pruneSetVideoBlobs удаляет только сирот и уважает maxAgeMs', async () => {
    const now = 1_000_000;
    const a = await saveSetVideoBlob(blobOf('a'), { createdAt: now - 5_000 });
    const b = await saveSetVideoBlob(blobOf('b'), { createdAt: now - 5_000 });
    const c = await saveSetVideoBlob(blobOf('c'), { createdAt: now - 100 });

    // c — сирота, но моложе grace-порога: не трогаем.
    await expect(pruneSetVideoBlobs({ keepUris: [a.uri, b.id], maxAgeMs: 1_000, now })).resolves.toBe(0);
    expect(await getSetVideoBlob(c.uri)).not.toBeNull();

    // Без порога сирота c удаляется; живые a и b остаются.
    await expect(pruneSetVideoBlobs({ keepUris: [a.uri, b.id], now })).resolves.toBe(1);
    await expect(getSetVideoBlob(c.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(a.uri)).resolves.not.toBeNull();
    await expect(getSetVideoBlob(b.uri)).resolves.not.toBeNull();

    // b стала сиротой и старше порога — удаляется; a жива, даже если старая.
    await expect(pruneSetVideoBlobs({ keepUris: [a.uri], maxAgeMs: 1, now: now + 1_000_000 })).resolves.toBe(1);
    await expect(getSetVideoBlob(b.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(a.uri)).resolves.not.toBeNull();
  });

  it('pruneSetVideoBlobs с пустым keepUris чистит всё', async () => {
    await saveSetVideoBlob(blobOf('x'));
    await saveSetVideoBlob(blobOf('y'));
    await expect(pruneSetVideoBlobs({ keepUris: [] })).resolves.toBe(2);
  });
});

describe('pl-set-video-store: общий лимит, usage и полная очистка', () => {
  it('getSetVideoStorageUsage суммирует размеры и число записей', async () => {
    expect(PL_SET_VIDEO_TOTAL_MAX_BYTES).toBe(600 * 1024 * 1024);
    await expect(getSetVideoStorageUsage()).resolves.toEqual({
      totalBytes: 0,
      count: 0,
      maxBytes: PL_SET_VIDEO_TOTAL_MAX_BYTES,
    });
    await saveSetVideoBlob(blobOf('12345'));
    await saveSetVideoBlob(blobOf('0123456789'));
    await expect(getSetVideoStorageUsage()).resolves.toEqual({
      totalBytes: 15,
      count: 2,
      maxBytes: PL_SET_VIDEO_TOTAL_MAX_BYTES,
    });
  });

  it('общий лимит вытесняет самые старые записи (по createdAt), новые остаются', async () => {
    const max = 20;
    const a = await saveSetVideoBlob(blobOf('aaaaaaaa'), { createdAt: 1_000, maxTotalBytes: max });
    const b = await saveSetVideoBlob(blobOf('bbbbbbbb'), { createdAt: 2_000, maxTotalBytes: max });
    const c = await saveSetVideoBlob(blobOf('cccccccc'), { createdAt: 3_000, maxTotalBytes: max });
    await expect(getSetVideoBlob(a.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(b.uri)).resolves.not.toBeNull();
    await expect(getSetVideoBlob(c.uri)).resolves.not.toBeNull();
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 16, count: 2 });

    // Новый ролик требует места у двух старых: уходит b (старее), c остаётся.
    const d = await saveSetVideoBlob(blobOf('dddddddddddd'), { createdAt: 4_000, maxTotalBytes: max });
    await expect(getSetVideoBlob(b.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(c.uri)).resolves.not.toBeNull();
    await expect(getSetVideoBlob(d.uri)).resolves.not.toBeNull();
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 20, count: 2 });
  });

  it('одно видео больше общего лимита отклоняется явной ошибкой, старые записи не тронуты', async () => {
    const old = await saveSetVideoBlob(blobOf('1234'), { createdAt: 1, maxTotalBytes: 10 });
    await expect(saveSetVideoBlob(blobOf('12345678901'), { maxTotalBytes: 10 })).rejects.toThrow(
      /Хранилище видео заполнено: одно видео больше общего лимита/,
    );
    await expect(getSetVideoBlob(old.uri)).resolves.not.toBeNull();
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 4, count: 1 });

    // Одиночный лимит (200 МБ) проверяется раньше общего и не зависит от override.
    const tooBig = { size: PL_SET_VIDEO_MAX_BYTES + 1, type: 'video/webm' } as unknown as Blob;
    await expect(saveSetVideoBlob(tooBig, { maxTotalBytes: PL_SET_VIDEO_MAX_BYTES * 10 })).rejects.toThrow(
      /Видео больше лимита/,
    );
  });

  it('clearAllSetVideoBlobs удаляет все записи и возвращает их число; повторно — 0', async () => {
    await saveSetVideoBlob(blobOf('one'));
    await saveSetVideoBlob(blobOf('two'));
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ count: 2 });
    await expect(clearAllSetVideoBlobs()).resolves.toBe(2);
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 0, count: 0 });
    await expect(clearAllSetVideoBlobs()).resolves.toBe(0);
  });
});

describe('pl-set-video-store: listSetVideoBlobs и restoreSetVideoBlob (memory-ветка)', () => {
  it('listSetVideoBlobs отдаёт сохранённые ролики с метаданными', async () => {
    const a = await saveSetVideoBlob(blobOf('first'), {
      slot: '2026-12-20|Жим лёжа|2',
      createdAt: 1_700_000_000_000,
    });
    const b = await saveSetVideoBlob(new Blob(['second'], { type: 'video/mp4' }), {
      createdAt: 1_700_000_001_000,
    });

    const list = await listSetVideoBlobs();
    expect(list.map((e) => e.id).sort()).toEqual([a.id, b.id].sort());
    const rowA = list.find((e) => e.id === a.id);
    expect(rowA?.blob).toBeInstanceOf(Blob);
    expect(await blobText(rowA?.blob as Blob)).toBe('first');
    expect(rowA?.meta).toMatchObject({
      mime: 'video/webm',
      size: 5,
      createdAt: 1_700_000_000_000,
      slot: '2026-12-20|Жим лёжа|2',
    });
    const rowB = list.find((e) => e.id === b.id);
    expect(rowB?.meta).toMatchObject({ mime: 'video/mp4', size: 6, createdAt: 1_700_000_001_000 });
    expect(rowB?.meta.slot).toBeUndefined();
  });

  it('пустое хранилище — []', async () => {
    await expect(listSetVideoBlobs()).resolves.toEqual([]);
    await expect(listSetVideoBlobsStrict()).resolves.toEqual({ entries: [], error: null });
  });

  it('listSetVideoBlobsStrict в memory-ветке отдаёт записи и null-ошибку', async () => {
    const saved = await saveSetVideoBlob(blobOf('strict-memory'), {
      slot: '2026-12-22|Тяга|3',
      createdAt: 1_700_000_003_000,
    });
    const strict = await listSetVideoBlobsStrict();
    expect(strict.error).toBeNull();
    expect(strict.entries.map((e) => e.id)).toEqual([saved.id]);
    expect(await blobText(strict.entries[0].blob)).toBe('strict-memory');
    expect(strict.entries[0].meta).toMatchObject({
      mime: 'video/webm',
      size: 13,
      createdAt: 1_700_000_003_000,
      slot: '2026-12-22|Тяга|3',
    });

    // Совместимый вариант отдаёт те же записи.
    const compat = await listSetVideoBlobs();
    expect(compat.map((e) => e.id)).toEqual([saved.id]);
  });

  it('restoreSetVideoBlob пишет под тем же id, и ссылка idb:set-video/<id> остаётся валидной', async () => {
    const saved = await saveSetVideoBlob(blobOf('old'));
    await deleteSetVideoBlob(saved.id);
    await expect(getSetVideoBlob(saved.uri)).resolves.toBeNull();

    await expect(
      restoreSetVideoBlob(saved.id, new Blob(['new-bytes']), {
        mime: 'video/mp4',
        size: 9,
        createdAt: 1_700_000_002_000,
        slot: '2026-12-21|Присед|1',
      }),
    ).resolves.toBe(true);
    const blob = await getSetVideoBlob(saved.uri);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob?.size).toBe(9);
    expect(blob?.type).toBe('video/mp4');
    expect(await blobText(blob as Blob)).toBe('new-bytes');
    const entry = (await listSetVideoBlobs()).find((e) => e.id === saved.id);
    expect(entry?.meta).toMatchObject({
      mime: 'video/mp4',
      size: 9,
      createdAt: 1_700_000_002_000,
      slot: '2026-12-21|Присед|1',
    });

    // Повторное восстановление (в т.ч. по полной ссылке) перезаписывает запись, а не плодит дубли.
    await expect(
      restoreSetVideoBlob(`idb:set-video/${saved.id}`, new Blob(['v2'], { type: 'video/webm' })),
    ).resolves.toBe(true);
    expect((await listSetVideoBlobs()).filter((e) => e.id === saved.id)).toHaveLength(1);
    expect(await blobText((await getSetVideoBlob(saved.id)) as Blob)).toBe('v2');
  });

  it('restoreSetVideoBlob отклоняет мусорный id/пустой/огромный blob и не бросает', async () => {
    await expect(restoreSetVideoBlob('../evil', blobOf())).resolves.toBe(false);
    await expect(restoreSetVideoBlob('', blobOf())).resolves.toBe(false);
    await expect(restoreSetVideoBlob('a b', blobOf())).resolves.toBe(false);
    await expect(restoreSetVideoBlob('x'.repeat(129), blobOf())).resolves.toBe(false);
    await expect(restoreSetVideoBlob('ok-id', new Blob([], { type: 'video/webm' }))).resolves.toBe(false);
    await expect(restoreSetVideoBlob('ok-id', null as unknown as Blob)).resolves.toBe(false);
    const tooBig = { size: PL_SET_VIDEO_MAX_BYTES + 1, type: 'video/webm' } as unknown as Blob;
    await expect(restoreSetVideoBlob('ok-id', tooBig)).resolves.toBe(false);
    await expect(listSetVideoBlobs()).resolves.toEqual([]);
  });
});

describe('pl-set-video-store: ветка IndexedDB (мок из setup.ts)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITEST', '0');
    __resetPlSetVideoStoreForTests();
    // Мок indexedDB из setup.ts общий на файл — начинаем кейс с пустого store.
    await clearAllSetVideoBlobs();
  });

  afterEach(() => {
    __resetPlSetVideoStoreForTests();
    vi.unstubAllEnvs();
  });

  it('пишет, читает, удаляет и чистит сирот через object store videos', async () => {
    const saved = await saveSetVideoBlob(blobOf('idb-video'), {
      slot: '2026-11-03|Присед|1',
      createdAt: 42,
    });
    expect(isSetVideoUri(saved.uri)).toBe(true);

    const loaded = await getSetVideoBlob(saved.uri);
    expect(loaded).toBeInstanceOf(Blob);
    expect(loaded?.type).toBe('video/webm');
    expect(loaded?.size).toBe(9);
    expect(await blobText(loaded as Blob)).toBe('idb-video');

    await expect(deleteSetVideoBlob(saved.uri)).resolves.toBe(true);
    await expect(deleteSetVideoBlob(saved.uri)).resolves.toBe(false);
    await expect(getSetVideoBlob(saved.uri)).resolves.toBeNull();

    const kept = await saveSetVideoBlob(blobOf('keep'), { createdAt: 10 });
    const orphan = await saveSetVideoBlob(blobOf('orphan'), { createdAt: 10 });
    await expect(pruneSetVideoBlobs({ keepUris: [kept.uri] })).resolves.toBeGreaterThanOrEqual(1);
    await expect(getSetVideoBlob(orphan.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(kept.uri)).resolves.not.toBeNull();

    await deleteSetVideoBlob(kept.uri);
  });

  it('общий лимит, usage и полная очистка работают через object store videos', async () => {
    const max = 20;
    const a = await saveSetVideoBlob(blobOf('aaaaaaaa'), { createdAt: 10, maxTotalBytes: max });
    const b = await saveSetVideoBlob(blobOf('bbbbbbbb'), { createdAt: 20, maxTotalBytes: max });
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 16, count: 2 });

    const c = await saveSetVideoBlob(blobOf('cccccccc'), { createdAt: 30, maxTotalBytes: max });
    await expect(getSetVideoBlob(a.uri)).resolves.toBeNull();
    await expect(getSetVideoBlob(b.uri)).resolves.not.toBeNull();
    await expect(getSetVideoBlob(c.uri)).resolves.not.toBeNull();
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 16, count: 2 });

    await expect(saveSetVideoBlob(blobOf('123456789012345678901'), { maxTotalBytes: max })).rejects.toThrow(
      /Хранилище видео заполнено/,
    );

    await expect(clearAllSetVideoBlobs()).resolves.toBe(2);
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 0, count: 0 });
    await expect(clearAllSetVideoBlobs()).resolves.toBe(0);
  });

  it('старая запись без size считается по blob.size', async () => {
    const req = indexedDB.open('he_pl_set_video_db', 1);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve) => {
      const tx = db.transaction('videos', 'readwrite');
      tx.objectStore('videos').put({
        id: 'legacy-no-size',
        blob: new Blob(['12345'], { type: 'video/webm' }),
        mime: 'video/webm',
        createdAt: 1,
      } as unknown as never);
      tx.oncomplete = () => resolve();
    });
    await expect(getSetVideoStorageUsage()).resolves.toMatchObject({ totalBytes: 5, count: 1 });
  });

  it('listSetVideoBlobs и restoreSetVideoBlob работают через object store videos', async () => {
    const saved = await saveSetVideoBlob(blobOf('idb-restore'), {
      slot: '2026-12-01|Тяга|1',
      createdAt: 77,
    });
    const list = await listSetVideoBlobs();
    const row = list.find((e) => e.id === saved.id);
    expect(row).toBeTruthy();
    expect(await blobText(row?.blob as Blob)).toBe('idb-restore');
    expect(row?.meta).toMatchObject({
      mime: 'video/webm',
      size: 11,
      createdAt: 77,
      slot: '2026-12-01|Тяга|1',
    });

    await deleteSetVideoBlob(saved.id);
    await expect(listSetVideoBlobs()).resolves.toEqual([]);

    await expect(
      restoreSetVideoBlob(saved.id, new Blob(['back']), { mime: 'video/webm', createdAt: 88 }),
    ).resolves.toBe(true);
    const restored = await getSetVideoBlob(saved.uri);
    expect(restored).toBeInstanceOf(Blob);
    expect(await blobText(restored as Blob)).toBe('back');
    expect((await listSetVideoBlobs()).map((e) => e.id)).toEqual([saved.id]);
    expect((await listSetVideoBlobs())[0].meta).toMatchObject({ mime: 'video/webm', size: 4, createdAt: 88 });

    await expect(restoreSetVideoBlob('../evil', blobOf())).resolves.toBe(false);
    await expect(restoreSetVideoBlob(saved.id, new Blob([]))).resolves.toBe(false);
    await deleteSetVideoBlob(saved.id);
  });

  it('listSetVideoBlobsStrict в IDB-ветке отдаёт записи и null-ошибку', async () => {
    const saved = await saveSetVideoBlob(blobOf('strict-idb'), {
      slot: '2026-12-23|Жим|1',
      createdAt: 123,
    });
    const strict = await listSetVideoBlobsStrict();
    expect(strict.error).toBeNull();
    expect(strict.entries.map((e) => e.id)).toEqual([saved.id]);
    expect(await blobText(strict.entries[0].blob)).toBe('strict-idb');
    expect(strict.entries[0].meta).toMatchObject({
      mime: 'video/webm',
      size: 10,
      createdAt: 123,
      slot: '2026-12-23|Жим|1',
    });
    await deleteSetVideoBlob(saved.id);
    await expect(listSetVideoBlobsStrict()).resolves.toEqual({ entries: [], error: null });
  });

  it('при сбое indexedDB listSetVideoBlobs → [], strict отдаёт error, restoreSetVideoBlob → false', async () => {
    closeSetVideoDb();
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('idb unavailable');
      },
    });
    await expect(listSetVideoBlobs()).resolves.toEqual([]);
    const strict = await listSetVideoBlobsStrict();
    expect(strict.entries).toEqual([]);
    expect(strict.error).toContain('idb unavailable');
    await expect(restoreSetVideoBlob('any-id', blobOf())).resolves.toBe(false);
    vi.unstubAllGlobals();
    closeSetVideoDb();
  });

  it('сбой записи после вытеснения возвращает вытесненные записи обратно', async () => {
    const a = await saveSetVideoBlob(blobOf('aaaaaaaa'), { createdAt: 1_000, maxTotalBytes: 20 });
    const b = await saveSetVideoBlob(blobOf('bbbbbbbb'), { createdAt: 2_000, maxTotalBytes: 20 });
    const knownIds = new Set([a.id, b.id]);
    closeSetVideoDb();
    const realIDB = indexedDB as unknown as { open: (name: string, version?: number) => any; deleteDatabase: any };
    const wrapDb = (db: any): any => ({
      ...db,
      objectStoreNames: db.objectStoreNames,
      close: () => db.close(),
      transaction: (storeNames: string | string[], mode: string) => {
        const tx = db.transaction(storeNames, mode);
        let putFailed = false;
        let completeHandler: (() => void) | null = null;
        const origObjectStore = tx.objectStore.bind(tx);
        tx.objectStore = (name: string) => {
          const store = origObjectStore(name);
          const origPut = store.put.bind(store);
          store.put = (val: any) => {
            const recordId = val && typeof val === 'object' ? val.id : undefined;
            // Новый ролик (не из известных старых) не записывается; возврат
            // вытесненных записей (их id известны) должен пройти.
            if (mode === 'readwrite' && (typeof recordId !== 'string' || !knownIds.has(recordId))) {
              putFailed = true;
              Promise.resolve().then(() => {
                tx.onerror?.();
              });
              return { onsuccess: null, onerror: null };
            }
            return origPut(val);
          };
          return store;
        };
        Object.defineProperty(tx, 'oncomplete', {
          configurable: true,
          get: () => () => {
            if (!putFailed) completeHandler?.();
          },
          set: (fn: (() => void) | null) => {
            completeHandler = fn;
          },
        });
        return tx;
      },
    });
    vi.stubGlobal('indexedDB', {
      open: (name: string, version?: number) => {
        const req = realIDB.open(name, version);
        req.result = wrapDb(req.result);
        return req;
      },
      deleteDatabase: realIDB.deleteDatabase.bind(realIDB),
    });
    try {
      // 8 (a) + 8 (b) = 16; новый 12-байтный ролик при лимите 20 вытесняет a
      // (8) — 8 (b) + 12 = 20 <= 20, затем запись нового ролика падает.
      await expect(saveSetVideoBlob(blobOf('cccccccccccc'), { createdAt: 3_000, maxTotalBytes: 20 })).rejects.toThrow(
        /Не удалось записать видео/,
      );

      // Вытесненная запись a вернулась, b осталась, нового ролика нет.
      const list = await listSetVideoBlobs();
      expect(list.map((e) => e.id).sort()).toEqual([a.id, b.id].sort());
      expect(await blobText((await getSetVideoBlob(a.id)) as Blob)).toBe('aaaaaaaa');
      expect(await blobText((await getSetVideoBlob(b.id)) as Blob)).toBe('bbbbbbbb');
      expect((await getSetVideoStorageUsage()).totalBytes).toBe(16);
    } finally {
      vi.unstubAllGlobals();
      closeSetVideoDb();
    }
  });
});
