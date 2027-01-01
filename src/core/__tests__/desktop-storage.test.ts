/**
 * desktop-storage.test.ts — чистые функции раздела «Хранилище» Windows-версии:
 * формат байт, оценка localStorage и группировка по префиксам, сводка/удаление/
 * очистка видео подходов (IndexedDB-мок из setup.ts, ветка стора с VITEST=0)
 * и текст предупреждения о бэкапе.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DAY_MS,
  OTHER_STORAGE_PREFIX,
  buildBackupVideoNotice,
  deleteApproachVideo,
  estimateLocalStorageBytes,
  formatBytes,
  listApproachVideos,
  pruneApproachVideos,
  readVideoStoreSummary,
  summarizeLocalStorageByPrefix,
} from '../desktop-storage';
import { PL_SET_VIDEO_KEY, readSetVideoStore } from '../../engines/lms/pl-set-video.engine';
import {
  PL_SET_VIDEO_DB_NAME,
  __resetPlSetVideoStoreForTests,
  clearAllSetVideoBlobs,
  getSetVideoBlob,
  saveSetVideoBlob,
} from '../pl-set-video-store';

type FakeStorageMap = Record<string, string>;

function fakeStorage(entries: FakeStorageMap) {
  const keys = Object.keys(entries);
  return {
    getItem: (key: string) => (Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null),
    key: (index: number) => keys[index] ?? null,
    get length() {
      return keys.length;
    },
  };
}

function writeVideoRefs(
  items: Array<{ id: string; date: string; exercise: string; setNumber: number; createdAt: string }>,
) {
  localStorage.setItem(
    PL_SET_VIDEO_KEY,
    JSON.stringify({
      version: 1,
      items: items.map((item) => ({
        key: `${item.date}|${item.exercise}|${item.setNumber}`,
        uri: `idb:set-video/${item.id}`,
        date: item.date,
        exercise: item.exercise,
        setNumber: item.setNumber,
        source: 'recorded',
        createdAt: item.createdAt,
      })),
    }),
  );
}

async function putRawVideoRecord(record: Record<string, unknown>): Promise<void> {
  const req = indexedDB.open(PL_SET_VIDEO_DB_NAME, 1);
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve) => {
    const tx = db.transaction('videos', 'readwrite');
    tx.objectStore('videos').put(record as never);
    tx.oncomplete = () => resolve();
  });
}

describe('desktop-storage: formatBytes', () => {
  it('форматирует байты/КБ/МБ/ГБ с округлением и единицами ru/en', () => {
    expect(formatBytes(0)).toBe('0 Б');
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(1023)).toBe('1023 Б');
    expect(formatBytes(1024)).toBe('1 КБ');
    expect(formatBytes(1024, 'en')).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 КБ');
    expect(formatBytes(12800)).toBe('12.5 КБ');
    expect(formatBytes(123 * 1024)).toBe('123 КБ');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 МБ');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2 ГБ');
    expect(formatBytes(2 * 1024 ** 3, 'en')).toBe('2 GB');
  });

  it('отрицательные и нечисловые значения дают 0', () => {
    expect(formatBytes(-1024)).toBe('0 Б');
    expect(formatBytes(Number.NaN)).toBe('0 Б');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 Б');
    expect(formatBytes(Number.NEGATIVE_INFINITY, 'en')).toBe('0 B');
  });
});

describe('desktop-storage: estimateLocalStorageBytes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('считает ключи и байты UTF-16 ((key.length + value.length) * 2)', () => {
    localStorage.setItem('he_desktop_a', '123');
    localStorage.setItem('he_x', 'abcd');
    localStorage.setItem('other', '');
    // 'he_desktop_a' (12) + '123' (3) = 15 * 2 = 30
    // 'he_x' (4) + 'abcd' (4) = 8 * 2 = 16
    // 'other' (5) + '' (0) = 5 * 2 = 10
    expect(estimateLocalStorageBytes()).toEqual({ keys: 3, bytes: 56 });
    expect(estimateLocalStorageBytes(localStorage)).toEqual({ keys: 3, bytes: 56 });
  });

  it('работает с произвольным storage и пустым хранилищем', () => {
    const storage = fakeStorage({ a: '1', bb: '22' });
    expect(estimateLocalStorageBytes(storage)).toEqual({ keys: 2, bytes: (1 + 1) * 2 + (2 + 2) * 2 });
    expect(estimateLocalStorageBytes(fakeStorage({}))).toEqual({ keys: 0, bytes: 0 });
    expect(estimateLocalStorageBytes(null)).toEqual({ keys: 0, bytes: 0 });
  });

  it('при исключениях storage возвращает нули и не бросает', () => {
    const throwingLength = {
      get length(): number {
        throw new Error('storage blocked');
      },
      getItem: () => null,
      key: () => null,
    };
    expect(estimateLocalStorageBytes(throwingLength as never)).toEqual({ keys: 0, bytes: 0 });

    const throwingGet = {
      length: 2,
      key: (index: number) => `k${index}`,
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(estimateLocalStorageBytes(throwingGet as never)).toEqual({ keys: 0, bytes: 0 });
  });
});

describe('desktop-storage: summarizeLocalStorageByPrefix', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('группирует по первому совпавшему префиксу, остальное — в «прочее» (*)', () => {
    const storage = fakeStorage({
      he_desktop_a: '123', // (12+3)*2 = 30
      he_desktop_b: '7', // (12+1)*2 = 26
      he_locale_v1: 'en', // (12+2)*2 = 28
      other: 'xyz', // (5+3)*2 = 16
    });
    const rows = summarizeLocalStorageByPrefix(storage, ['he_desktop_', 'he_']);
    expect(rows).toEqual([
      { prefix: 'he_desktop_', keys: 2, bytes: 56 },
      { prefix: 'he_', keys: 1, bytes: 28 },
      { prefix: OTHER_STORAGE_PREFIX, keys: 1, bytes: 16 },
    ]);
  });

  it('возвращает нулевые строки для пустых префиксов и при отсутствии storage', () => {
    expect(summarizeLocalStorageByPrefix(fakeStorage({}), ['he_desktop_', 'he_'])).toEqual([
      { prefix: 'he_desktop_', keys: 0, bytes: 0 },
      { prefix: 'he_', keys: 0, bytes: 0 },
      { prefix: '*', keys: 0, bytes: 0 },
    ]);
    expect(summarizeLocalStorageByPrefix(null, ['he_'])).toEqual([
      { prefix: 'he_', keys: 0, bytes: 0 },
      { prefix: '*', keys: 0, bytes: 0 },
    ]);
  });

  it('дедуплицирует префиксы, игнорирует пустые и «*», устойчив к исключениям', () => {
    const storage = fakeStorage({ he_a: '1', '*weird': '2', z: '3' });
    const rows = summarizeLocalStorageByPrefix(storage, ['he_', 'he_', '', '*', 'extra_']);
    expect(rows.map((row) => row.prefix)).toEqual(['he_', 'extra_', '*']);
    expect(rows[0]).toEqual({ prefix: 'he_', keys: 1, bytes: (4 + 1) * 2 });
    expect(rows[1]).toEqual({ prefix: 'extra_', keys: 0, bytes: 0 });
    expect(rows[2]).toEqual({ prefix: '*', keys: 2, bytes: (6 + 1) * 2 + (1 + 1) * 2 });

    const throwing = {
      get length(): number {
        throw new Error('blocked');
      },
      getItem: () => null,
      key: () => null,
    };
    expect(summarizeLocalStorageByPrefix(throwing as never, ['he_desktop_', 'he_'])).toEqual([
      { prefix: 'he_desktop_', keys: 0, bytes: 0 },
      { prefix: 'he_', keys: 0, bytes: 0 },
      { prefix: '*', keys: 0, bytes: 0 },
    ]);
  });

  it('с реальным localStorage из setup.ts группирует he_desktop_ / he_ / прочее', () => {
    localStorage.setItem('he_desktop_theme_v1', 'dark');
    localStorage.setItem('he_locale_v1', 'ru');
    localStorage.setItem('unrelated', 'x');
    const estimate = estimateLocalStorageBytes();
    const rows = summarizeLocalStorageByPrefix(localStorage, ['he_desktop_', 'he_']);
    expect(rows.reduce((sum, row) => sum + row.keys, 0)).toBe(estimate.keys);
    expect(rows.reduce((sum, row) => sum + row.bytes, 0)).toBe(estimate.bytes);
    expect(rows.find((row) => row.prefix === 'he_desktop_')?.keys).toBe(1);
    expect(rows.find((row) => row.prefix === 'he_')?.keys).toBe(1);
    expect(rows.find((row) => row.prefix === '*')?.keys).toBe(1);
  });
});

describe('desktop-storage: buildBackupVideoNotice', () => {
  it('формирует RU/EN текст: видео входят в копию в пределах лимита, пустая строка для 0/нечисла', () => {
    expect(buildBackupVideoNotice(3, 'ru')).toBe(
      'Видео подходов (3) входят в полную резервную копию (JSON); очень большие архивы могут не уместиться в лимит.',
    );
    expect(buildBackupVideoNotice(3, 'en')).toBe(
      'Approach videos (3) go into the full backup (JSON); very large archives may not fit the size limit.',
    );
    expect(buildBackupVideoNotice(0, 'ru')).toBe('');
    expect(buildBackupVideoNotice(-2, 'en')).toBe('');
    expect(buildBackupVideoNotice(Number.NaN, 'ru')).toBe('');
    expect(buildBackupVideoNotice(0, 'en', { omitted: true })).toBe('');
  });

  it('opts.omitted честно говорит, что часть видео не уместится в лимит', () => {
    expect(buildBackupVideoNotice(2, 'ru', { omitted: true })).toBe(
      'Видео подходов (2) входят в полную резервную копию (JSON), но часть не уместится в лимит и не войдёт.',
    );
    expect(buildBackupVideoNotice(2, 'en', { omitted: true })).toBe(
      'Approach videos (2) go into the full backup (JSON), but some will not fit the size limit and will be skipped.',
    );
    expect(buildBackupVideoNotice(2, 'ru', { omitted: false })).toBe(
      'Видео подходов (2) входят в полную резервную копию (JSON); очень большие архивы могут не уместиться в лимит.',
    );
  });
});

describe('desktop-storage: readVideoStoreSummary через фабрику', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('нормализует записи, берёт подпись из ссылки he_pl_set_video, сортирует новые первыми', async () => {
    writeVideoRefs([
      { id: 'v-old', date: '2026-11-01', exercise: 'Присед', setNumber: 2, createdAt: '2026-11-01T10:00:00.000Z' },
    ]);
    const summary = await readVideoStoreSummary(async () => [
      { id: 'v-new', size: 2048, createdAt: 2_000, slot: '2026-12-01|Жим|1' },
      { id: 'v-old', size: 512, createdAt: 1_000 },
      { id: 'v-legacy', blob: new Blob(['12345'], { type: 'video/webm' }), createdAt: 0 },
      { id: 'v-old', size: 512, createdAt: 1_000 },
      { id: '../evil', size: 10, createdAt: 5 },
      { id: 'v-bad', size: Number.NaN, createdAt: Number.NaN },
      null,
      'garbage',
      { id: 'no-size', createdAt: 3 },
    ]);
    expect(summary.map((video) => video.id)).toEqual(['v-new', 'v-old', 'no-size', 'v-bad', 'v-legacy']);
    const byId = new Map(summary.map((video) => [video.id, video]));
    expect(byId.get('v-new')).toEqual({
      id: 'v-new',
      label: '2026-12-01 · Жим · 1',
      bytes: 2048,
      createdAt: 2_000,
    });
    expect(byId.get('v-old')).toEqual({
      id: 'v-old',
      label: '2026-11-01 · Присед · #2',
      bytes: 512,
      createdAt: 1_000,
    });
    // legacy без size — из blob.size; createdAt=0 → из ISO-ссылки нет → null
    expect(byId.get('v-legacy')).toEqual({ id: 'v-legacy', label: 'v-legacy', bytes: 5, createdAt: null });
    expect(byId.get('v-bad')).toMatchObject({ id: 'v-bad', bytes: 0, createdAt: null });
    expect(byId.get('no-size')).toMatchObject({ id: 'no-size', bytes: 0, createdAt: 3 });
  });

  it('пустой/битый/отклонённый ответ фабрики даёт []', async () => {
    await expect(readVideoStoreSummary(async () => null)).resolves.toEqual([]);
    await expect(readVideoStoreSummary(async () => undefined)).resolves.toEqual([]);
    await expect(readVideoStoreSummary(async () => [])).resolves.toEqual([]);
    await expect(
      readVideoStoreSummary(async () => {
        throw new Error('boom');
      }),
    ).resolves.toEqual([]);
  });
});

describe('desktop-storage: видео подходов через IndexedDB-мок (VITEST=0)', () => {
  const NOW = 1_800_000_000_000;

  beforeEach(async () => {
    vi.stubEnv('VITEST', '0');
    __resetPlSetVideoStoreForTests();
    await clearAllSetVideoBlobs();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    __resetPlSetVideoStoreForTests();
    localStorage.clear();
  });

  it('listApproachVideos читает реальный object store videos и подписи ссылок', async () => {
    const old = await saveSetVideoBlob(new Blob(['1234'], { type: 'video/webm' }), {
      createdAt: NOW - 40 * DAY_MS,
      slot: '2026-11-01|Присед|1',
    });
    const fresh = await saveSetVideoBlob(new Blob(['1234567890'], { type: 'video/webm' }), {
      createdAt: NOW - 2 * DAY_MS,
    });
    writeVideoRefs([
      { id: old.id, date: '2026-11-01', exercise: 'Присед', setNumber: 1, createdAt: '2026-11-01T10:00:00.000Z' },
    ]);

    const list = await listApproachVideos();
    expect(list.map((video) => video.id)).toEqual([fresh.id, old.id]);
    expect(list[0]).toMatchObject({ id: fresh.id, label: fresh.id, bytes: 10, createdAt: NOW - 2 * DAY_MS });
    expect(list[1]).toEqual({
      id: old.id,
      label: '2026-11-01 · Присед · #1',
      bytes: 4,
      createdAt: NOW - 40 * DAY_MS,
    });
  });

  it('deleteApproachVideo удаляет запись по id/ссылке и подчищает ссылку в localStorage', async () => {
    const keep = await saveSetVideoBlob(new Blob(['keep'], { type: 'video/webm' }), { createdAt: NOW - 1_000 });
    const gone = await saveSetVideoBlob(new Blob(['gone'], { type: 'video/webm' }), { createdAt: NOW - 500 });
    writeVideoRefs([
      { id: keep.id, date: '2026-12-01', exercise: 'Жим', setNumber: 1, createdAt: '2026-12-01T09:00:00.000Z' },
      { id: gone.id, date: '2026-12-02', exercise: 'Тяга', setNumber: 2, createdAt: '2026-12-02T09:00:00.000Z' },
    ]);

    await expect(deleteApproachVideo(gone.id)).resolves.toBe(true);
    await expect(deleteApproachVideo(gone.id)).resolves.toBe(false);
    await expect(getSetVideoBlob(`idb:set-video/${gone.id}`)).resolves.toBeNull();
    await expect(getSetVideoBlob(keep.id)).resolves.not.toBeNull();
    const refs = readSetVideoStore(localStorage);
    expect(refs.items.map((item) => item.uri)).toEqual([`idb:set-video/${keep.id}`]);

    // Удаление по полной ссылке idb:set-video/<id> тоже работает.
    await expect(deleteApproachVideo(`idb:set-video/${keep.id}`)).resolves.toBe(true);
    expect(readSetVideoStore(localStorage).items).toEqual([]);
    await expect(deleteApproachVideo('')).resolves.toBe(false);
    await expect(deleteApproachVideo('../evil')).resolves.toBe(false);
    await expect(deleteApproachVideo('missing-id')).resolves.toBe(false);
  });

  it('pruneApproachVideos удаляет только записи старше keepDays и не трогает записи без даты', async () => {
    const old = await saveSetVideoBlob(new Blob(['old'], { type: 'video/webm' }), { createdAt: NOW - 40 * DAY_MS });
    const fresh = await saveSetVideoBlob(new Blob(['fresh'], { type: 'video/webm' }), { createdAt: NOW - 5 * DAY_MS });
    await putRawVideoRecord({
      id: 'legacy-no-date',
      blob: new Blob(['nodate'], { type: 'video/webm' }),
      mime: 'video/webm',
      size: 6,
    });
    writeVideoRefs([
      { id: old.id, date: '2026-11-01', exercise: 'Присед', setNumber: 1, createdAt: '2026-11-01T10:00:00.000Z' },
      { id: fresh.id, date: '2026-12-20', exercise: 'Жим', setNumber: 1, createdAt: '2026-12-20T10:00:00.000Z' },
    ]);

    await expect(pruneApproachVideos(30, NOW)).resolves.toBe(1);
    await expect(getSetVideoBlob(old.id)).resolves.toBeNull();
    await expect(getSetVideoBlob(fresh.id)).resolves.not.toBeNull();
    await expect(getSetVideoBlob('legacy-no-date')).resolves.not.toBeNull();
    expect(readSetVideoStore(localStorage).items.map((item) => item.uri)).toEqual([`idb:set-video/${fresh.id}`]);

    // Повторная очистка — уже нечего удалять.
    await expect(pruneApproachVideos(30, NOW)).resolves.toBe(0);
  });

  it('pruneApproachVideos с некорректным keepDays ничего не удаляет', async () => {
    const old = await saveSetVideoBlob(new Blob(['old'], { type: 'video/webm' }), { createdAt: NOW - 400 * DAY_MS });
    await expect(pruneApproachVideos(0, NOW)).resolves.toBe(0);
    await expect(pruneApproachVideos(-10, NOW)).resolves.toBe(0);
    await expect(pruneApproachVideos(Number.NaN, NOW)).resolves.toBe(0);
    await expect(getSetVideoBlob(old.id)).resolves.not.toBeNull();
  });

  it('без IndexedDB listApproachVideos возвращает пустой список', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(listApproachVideos()).resolves.toEqual([]);
    vi.unstubAllGlobals();
  });
});
