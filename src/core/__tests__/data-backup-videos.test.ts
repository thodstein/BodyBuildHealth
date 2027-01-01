/**
 * data-backup-videos.test.ts — видео подходов (desktop, `he_pl_set_video_db`)
 * в полной резервной копии.
 *
 * Почему это важно: `he_pl_set_video` в localStorage хранит только ссылки
 * `idb:set-video/<id>`, а сами ролики — в IndexedDB. Без байтов в файле после
 * переноса/восстановления копии все ссылки вели бы в пустоту. Копия уносит
 * blob'ы в base64 (в пределах лимита, честно помечая `approachVideosOmitted`),
 * а восстановление кладёт их под ТЕМ ЖЕ id, чтобы ссылки остались валидными.
 *
 * База подменена (как в data-backup-note-media), хранилище видео — настоящее
 * (в тестовом окружении оно живёт в памяти).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db', () => ({
  STORES: ['diary'],
  db: { init: vi.fn(async () => {}), clear: vi.fn(async () => {}), put: vi.fn(async () => {}) },
  deleteSpaceDatabases: vi.fn(async () => {}),
  deleteWeightPhotoDatabase: vi.fn(async () => {}),
  readSpaceStores: vi.fn(async () => ({ diary: [] })),
  writeSpaceStores: vi.fn(async () => {}),
}));

const weightPhotoState = vi.hoisted(() => ({
  rows: [] as Array<{ date: string; photos: string[] }>,
}));

vi.mock('../../engines/weight-photo-store', () => ({
  listWeightPhotosFor: async () => weightPhotoState.rows,
  saveWeightPhotosFor: async () => {},
}));

import {
  MAX_BACKUP_TOTAL_BASE64_BYTES,
  backupFile,
  collectBackup,
  describeBackup,
  importBackup,
  type AppBackup,
} from '../data-backup';
import { HOME_SPACE_ID } from '../data-space';
import {
  __resetPlSetVideoStoreForTests,
  closeSetVideoDb,
  getSetVideoBlob,
  listSetVideoBlobs,
  saveSetVideoBlob,
} from '../pl-set-video-store';
import { __resetNoteMediaForTests, saveNoteMedia } from '../../engines/note-media-store';
import { reportPhotosMemoryStore, saveReportPhotosFor } from '../../engines/report-photo-store';
import { _resetStudioPhotosForTests, saveStudioPhotosSnapshot } from '../../engines/studios/photo-store';

/** jsdom-овский Blob не умеет arrayBuffer() — читаем через FileReader. */
const blobBytes = (blob: Blob): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

const bytesOf = (values: number[]): Uint8Array => new Uint8Array(values);
const mediaBytes = (values: number[]): ArrayBuffer => new Uint8Array(values).buffer as ArrayBuffer;

const DATA_URL_PREFIX = 'data:image/jpeg;base64,';
const reportPhoto = (b64: string) => ({
  date: '2026-01-01',
  dataUrl: `${DATA_URL_PREFIX}${b64}`,
  angle: 'front' as const,
});

/** Суммарная длина payload-строк (base64/data-URL) всех бинарных разделов копии. */
function sumBinaryPayloadLengths(b: AppBackup): number {
  let total = 0;
  for (const rows of Object.values(b.photoStores ?? {})) {
    for (const row of rows) for (const p of row.photos) if (typeof p === 'string') total += p.length;
  }
  for (const list of Object.values(b.studioPhotoStores ?? {})) {
    for (const p of list) if (p && typeof p.src === 'string') total += p.src.length;
  }
  for (const list of Object.values(b.reportPhotoStores ?? {})) {
    for (const p of list) if (p && typeof p.dataUrl === 'string') total += p.dataUrl.length;
  }
  for (const m of b.noteMedia ?? []) if (m && typeof m.data === 'string') total += m.data.length;
  for (const v of b.approachVideos ?? []) if (v && typeof v.data === 'string') total += v.data.length;
  return total;
}

beforeEach(() => {
  localStorage.clear();
  __resetPlSetVideoStoreForTests();
  weightPhotoState.rows = [];
  __resetNoteMediaForTests();
  reportPhotosMemoryStore.clear();
  _resetStudioPhotosForTests();
});

describe('видео подходов в полной резервной копии', () => {
  it('копия уносит blob в base64, а восстановление кладёт его под тем же id', async () => {
    const saved = await saveSetVideoBlob(new Blob([bytesOf([1, 2, 3, 4])], { type: 'video/webm' }), {
      createdAt: 1_700_000_000_000,
      slot: '2026-12-20|Жим лёжа|2',
    });

    const backup = await collectBackup();
    expect(backup.approachVideos).toHaveLength(1);
    expect(backup.approachVideos?.[0]).toMatchObject({
      id: saved.id,
      mime: 'video/webm',
      size: 4,
      createdAt: 1_700_000_000_000,
      slot: '2026-12-20|Жим лёжа|2',
      // base64 от [1,2,3,4]
      data: 'AQIDBA==',
    });
    expect(backup.approachVideosOmitted).toBeUndefined();
    expect(describeBackup(backup)).toMatchObject({ approachVideos: 1, approachVideoBytes: 4 });
    expect(describeBackup(backup).approachVideosOmitted).toBeUndefined();

    // «Новое устройство»: хранилище пустое, восстанавливаем из файла.
    __resetPlSetVideoStoreForTests();
    await expect(getSetVideoBlob(saved.id)).resolves.toBeNull();
    const res = await importBackup(JSON.parse(JSON.stringify(backup)) as AppBackup);
    expect(res.ok).toBe(true);
    expect(res.approachVideosWritten).toBe(1);
    expect(res.approachVideosFailed).toBe(0);

    const restored = await getSetVideoBlob(saved.id);
    expect(restored).toBeInstanceOf(Blob);
    expect(restored?.type).toBe('video/webm');
    expect(restored?.size).toBe(4);
    expect(await blobBytes(restored as Blob)).toEqual(bytesOf([1, 2, 3, 4]));
    // Ссылка idb:set-video/<id> из восстановленного he_pl_set_video валидна.
    await expect(getSetVideoBlob(`idb:set-video/${saved.id}`)).resolves.not.toBeNull();
    const entry = (await listSetVideoBlobs()).find((e) => e.id === saved.id);
    expect(entry?.meta).toMatchObject({ createdAt: 1_700_000_000_000, slot: '2026-12-20|Жим лёжа|2' });
  });

  it('без видео — approachVideos: [], без omitted', async () => {
    const backup = await collectBackup();
    expect(backup.approachVideos).toEqual([]);
    expect(backup.approachVideosOmitted).toBeUndefined();
    const info = describeBackup(backup);
    expect(info.approachVideos).toBeUndefined();
    expect(info.approachVideoBytes).toBeUndefined();
    expect(info.approachVideosOmitted).toBeUndefined();
  });

  it('маленький лимит: часть видео не входит, omitted=true, восстановление берёт вошедшее', async () => {
    const older = await saveSetVideoBlob(new Blob([bytesOf([1, 2, 3, 4])], { type: 'video/webm' }), {
      createdAt: 1_000,
    });
    const newer = await saveSetVideoBlob(new Blob([bytesOf([5, 6, 7, 8, 9, 10])], { type: 'video/webm' }), {
      createdAt: 2_000,
    });

    // Лимит 6 байт: новый ролик (6 байт, новее) влезает, старый (4 байта) — уже нет.
    const backup = await collectBackup({ maxApproachVideoBytes: 6 });
    expect(backup.approachVideos?.map((v) => v.id)).toEqual([newer.id]);
    expect(backup.approachVideosOmitted).toBe(true);
    const info = describeBackup(backup);
    expect(info.approachVideos).toBe(1);
    expect(info.approachVideoBytes).toBe(6);
    expect(info.approachVideosOmitted).toBe(true);

    // Ролик больше самого лимита пропускается целиком; omitted остаётся честным.
    const tiny = await collectBackup({ maxApproachVideoBytes: 2 });
    expect(tiny.approachVideos).toEqual([]);
    expect(tiny.approachVideosOmitted).toBe(true);

    __resetPlSetVideoStoreForTests();
    const res = await importBackup(JSON.parse(JSON.stringify(backup)) as AppBackup);
    expect(res.ok).toBe(true);
    expect(res.approachVideosWritten).toBe(1);
    expect(res.approachVideosFailed).toBe(0);
    expect((await listSetVideoBlobs()).map((e) => e.id)).toEqual([newer.id]);
    await expect(getSetVideoBlob(older.id)).resolves.toBeNull();
    expect(await blobBytes((await getSetVideoBlob(newer.id)) as Blob)).toEqual(bytesOf([5, 6, 7, 8, 9, 10]));
  });

  it('битые записи видео: ok:false без отката, хорошая запись восстановлена', async () => {
    const stale = await saveSetVideoBlob(new Blob([bytesOf([9])], { type: 'video/webm' }));
    const backup: AppBackup = {
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-20T00:00:00.000Z',
      stores: {},
      localStorage: {},
      approachVideos: [
        { id: '', mime: 'video/webm', size: 1, data: '' },
        { id: 'broken-data', mime: 'video/webm', size: 3, data: '!!!not-base64!!!' },
        { id: 'keep-id', mime: 'video/webm', size: 4, createdAt: 5, slot: 's', data: 'AQIDBA==' },
      ],
    };
    const res = await importBackup(backup);
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(false);
    expect(res.approachVideosWritten).toBe(1);
    expect(res.approachVideosFailed).toBe(2);
    expect(res.errors.join(' ')).toContain('не восстановлено видео подходов: 2');
    // Частичный сбой видео не откатывает предыдущие шаги: старые заменены,
    // успешная запись остаётся на месте.
    await expect(getSetVideoBlob(stale.id)).resolves.toBeNull();
    const rows = await listSetVideoBlobs();
    expect(rows.map((e) => e.id)).toEqual(['keep-id']);
    expect(await blobBytes(rows[0].blob)).toEqual(bytesOf([1, 2, 3, 4]));
    expect(rows[0].meta).toMatchObject({ mime: 'video/webm', createdAt: 5, slot: 's' });
  });

  it('approachVideosOmitted: старые blob остаются, включённые восстанавливаются', async () => {
    const stale = await saveSetVideoBlob(new Blob([bytesOf([7, 7])], { type: 'video/webm' }), { createdAt: 100 });
    const backup: AppBackup = {
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-20T00:00:00.000Z',
      stores: {},
      localStorage: {},
      approachVideosOmitted: true,
      approachVideos: [{ id: 'included-id', mime: 'video/webm', size: 4, createdAt: 5, data: 'AQIDBA==' }],
    };
    const res = await importBackup(backup);
    expect(res.ok).toBe(true);
    expect(res.rolledBack).toBe(false);
    expect(res.approachVideosWritten).toBe(1);
    expect(res.approachVideosFailed).toBe(0);
    expect(res.errors).toEqual([]);
    // Старый ролик, не вошедший в частичную копию, не удалён.
    expect(await blobBytes((await getSetVideoBlob(stale.id)) as Blob)).toEqual(bytesOf([7, 7]));
    // Включённый ролик восстановлен под своим id.
    expect(await blobBytes((await getSetVideoBlob('included-id')) as Blob)).toEqual(bytesOf([1, 2, 3, 4]));
    expect((await listSetVideoBlobs()).map((e) => e.id).sort()).toEqual([stale.id, 'included-id'].sort());
  });

  it('approachVideosOmitted с битой записью: старые blob остаются, ok:false без отката', async () => {
    const stale = await saveSetVideoBlob(new Blob([bytesOf([7])], { type: 'video/webm' }));
    const res = await importBackup({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-20T00:00:00.000Z',
      stores: {},
      localStorage: {},
      approachVideosOmitted: true,
      approachVideos: [{ id: 'broken', mime: 'video/webm', size: 1, data: '' }],
    });
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(false);
    expect(res.approachVideosFailed).toBe(1);
    expect(res.errors.join(' ')).toContain('не восстановлено видео подходов: 1');
    await expect(getSetVideoBlob(stale.id)).resolves.not.toBeNull();
  });

  it('старая копия без approachVideos очищает прежние ролики (замена), а не смешивает', async () => {
    const stale = await saveSetVideoBlob(new Blob([bytesOf([7, 7])], { type: 'video/webm' }));
    const res = await importBackup({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-01T00:00:00.000Z',
      stores: {},
      localStorage: {},
    });
    expect(res.ok).toBe(true);
    expect(res.rolledBack).toBe(false);
    expect(res.approachVideosWritten).toBe(0);
    expect(res.approachVideosFailed).toBe(0);
    await expect(listSetVideoBlobs()).resolves.toEqual([]);
    await expect(getSetVideoBlob(stale.id)).resolves.toBeNull();
  });

  it('битая форма approachVideos (не массив) отклоняется до изменений', async () => {
    const stale = await saveSetVideoBlob(new Blob([bytesOf([1])], { type: 'video/webm' }));
    const res = await importBackup({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-01T00:00:00.000Z',
      stores: {},
      localStorage: {},
      approachVideos: 'oops' as unknown as AppBackup['approachVideos'],
    });
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(true);
    expect(res.errors.join(' ')).toContain('approachVideos');
    await expect(getSetVideoBlob(stale.id)).resolves.not.toBeNull();
  });

  it('backupFile кладёт видео в текст файла и сообщает сводку', async () => {
    const saved = await saveSetVideoBlob(new Blob([bytesOf([1, 2, 3])], { type: 'video/webm' }));
    const file = await backupFile();
    expect(file.text).toContain('"approachVideos"');
    expect(file.text).toContain(saved.id);
    expect(file.info).toMatchObject({ approachVideos: 1, approachVideoBytes: 3 });
  });
});

describe('общий бюджет бинарных данных в полной копии', () => {
  it('маленький maxTotalBinaryBytes режет с конца по приоритету и ставит *Omitted', async () => {
    const older = await saveSetVideoBlob(new Blob([bytesOf([1, 2, 3, 4])], { type: 'video/webm' }), {
      createdAt: 1_000,
    });
    const newer = await saveSetVideoBlob(new Blob([bytesOf([5, 6, 7, 8])], { type: 'video/webm' }), {
      createdAt: 2_000,
    });
    const firstReport = reportPhoto('AAAA');
    const lastReport = reportPhoto('BBBBBBBB');
    await saveReportPhotosFor(HOME_SPACE_ID, [firstReport, lastReport]);
    await saveStudioPhotosSnapshot(HOME_SPACE_ID, [{ id: 's1', date: '2026-01-01', src: `${DATA_URL_PREFIX}CCCC` }]);
    await saveNoteMedia({
      id: 'm1',
      noteId: 'n1',
      kind: 'photo',
      mime: 'image/jpeg',
      size: 3,
      createdAt: 1,
      bytes: mediaBytes([1, 2, 3]),
    });
    weightPhotoState.rows = [{ date: '2026-01-01', photos: [`${DATA_URL_PREFIX}DDDD`] }];

    const full = await collectBackup();
    expect(full.approachVideos?.map((v) => v.id)).toEqual([newer.id, older.id]);
    expect(full.reportPhotoStores?.[HOME_SPACE_ID]).toHaveLength(2);
    expect(full.studioPhotoStores?.[HOME_SPACE_ID]).toHaveLength(1);
    expect(full.noteMedia).toHaveLength(1);
    expect(full.photoStores?.[HOME_SPACE_ID]).toHaveLength(1);
    expect(full.photosOmitted).toBeUndefined();
    expect(full.studioPhotosOmitted).toBeUndefined();
    expect(full.reportPhotosOmitted).toBeUndefined();
    expect(full.noteMediaOmitted).toBeUndefined();
    expect(full.approachVideosOmitted).toBeUndefined();
    const fullTotal = sumBinaryPayloadLengths(full);
    expect(fullTotal).toBeLessThan(MAX_BACKUP_TOTAL_BASE64_BYTES);

    // Бюджет без длины самого старого ролика: уходит только он (с конца).
    const olderLen = (full.approachVideos ?? [])[1].data.length;
    const dropOlder = await collectBackup({ maxTotalBinaryBytes: fullTotal - olderLen });
    expect(dropOlder.approachVideos?.map((v) => v.id)).toEqual([newer.id]);
    expect(dropOlder.approachVideosOmitted).toBe(true);
    expect(dropOlder.reportPhotosOmitted).toBeUndefined();
    expect(dropOlder.studioPhotosOmitted).toBeUndefined();
    expect(dropOlder.noteMediaOmitted).toBeUndefined();
    expect(dropOlder.photosOmitted).toBeUndefined();
    expect(dropOlder.reportPhotoStores?.[HOME_SPACE_ID]).toHaveLength(2);

    // Приоритет: сначала исчерпываются видео, затем фото отчётов (с конца).
    const newerLen = (full.approachVideos ?? [])[0].data.length;
    const lastReportLen = (full.reportPhotoStores?.[HOME_SPACE_ID] ?? [])[1].dataUrl.length;
    const dropVideosAndLastReport = await collectBackup({
      maxTotalBinaryBytes: fullTotal - olderLen - newerLen - lastReportLen,
    });
    expect(dropVideosAndLastReport.approachVideos).toEqual([]);
    expect(dropVideosAndLastReport.approachVideosOmitted).toBe(true);
    expect(dropVideosAndLastReport.reportPhotosOmitted).toBe(true);
    expect(dropVideosAndLastReport.reportPhotoStores?.[HOME_SPACE_ID]?.map((p) => p.dataUrl)).toEqual([
      firstReport.dataUrl,
    ]);
    expect(dropVideosAndLastReport.studioPhotoStores?.[HOME_SPACE_ID]?.map((p) => p.src)).toEqual([
      `${DATA_URL_PREFIX}CCCC`,
    ]);
    expect(dropVideosAndLastReport.noteMedia).toHaveLength(1);
    expect(dropVideosAndLastReport.photoStores?.[HOME_SPACE_ID]).toHaveLength(1);
    expect(dropVideosAndLastReport.studioPhotosOmitted).toBeUndefined();
    expect(dropVideosAndLastReport.noteMediaOmitted).toBeUndefined();
    expect(dropVideosAndLastReport.photosOmitted).toBeUndefined();

    // Крошечный бюджет выкидывает всё до последнего приоритета.
    const none = await collectBackup({ maxTotalBinaryBytes: 1 });
    expect(sumBinaryPayloadLengths(none)).toBe(0);
    expect(none.approachVideos).toEqual([]);
    expect(none.approachVideosOmitted).toBe(true);
    expect(none.reportPhotosOmitted).toBe(true);
    expect(none.studioPhotosOmitted).toBe(true);
    expect(none.noteMediaOmitted).toBe(true);
    expect(none.photosOmitted).toBe(true);
    expect(none.reportPhotoStores).toBeUndefined();
    expect(none.studioPhotoStores).toBeUndefined();
    expect(none.noteMedia).toBeUndefined();
    expect(none.photoStores).toBeUndefined();
  });

  it('дефолтный бюджет гарантирует sum(base64 len) <= MAX_BACKUP_TOTAL_BASE64_BYTES', async () => {
    expect(MAX_BACKUP_TOTAL_BASE64_BYTES).toBe(48 * 1024 * 1024);
    const MB = 1024 * 1024;
    expect(MAX_BACKUP_TOTAL_BASE64_BYTES).toBe(48 * MB);
    // Одна и та же строка-заготовка (1 МБ) в 30 фото веса и 20 фото студии:
    // по отдельности 30 МБ и 20 МБ влезают в свои лимиты (32 МБ), а сумма
    // 50 МБ превышает общий бюджет 48 МБ.
    const chunk = 'A'.repeat(MB);
    weightPhotoState.rows = [{ date: '2026-01-01', photos: Array.from({ length: 30 }, () => chunk) }];
    await saveStudioPhotosSnapshot(
      HOME_SPACE_ID,
      Array.from({ length: 20 }, (_, i) => ({
        id: `p${i}`,
        date: '2026-01-01',
        label: `p${i}`,
        src: chunk,
      })),
    );

    const backup = await collectBackup();
    const total = sumBinaryPayloadLengths(backup);
    expect(total).toBeLessThanOrEqual(MAX_BACKUP_TOTAL_BASE64_BYTES);
    expect(total).toBe(MAX_BACKUP_TOTAL_BASE64_BYTES);
    // Приоритет: фото веса (младший приоритет) остались целиком, режется студия.
    expect(backup.photoStores?.[HOME_SPACE_ID]?.[0].photos).toHaveLength(30);
    expect(backup.studioPhotoStores?.[HOME_SPACE_ID]).toHaveLength(18);
    expect(backup.studioPhotosOmitted).toBe(true);
    expect(backup.photosOmitted).toBeUndefined();
  });

  it('сбой чтения хранилища видео помечает approachVideosOmitted и не роняет копию', async () => {
    vi.stubEnv('VITEST', '0');
    closeSetVideoDb();
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('idb unavailable');
      },
    });
    try {
      const backup = await collectBackup();
      expect(backup.approachVideos).toEqual([]);
      expect(backup.approachVideosOmitted).toBe(true);
      const info = describeBackup(backup);
      expect(info.approachVideos).toBeUndefined();
      expect(info.approachVideosOmitted).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      closeSetVideoDb();
    }
  });
});

describe('describeBackup устойчив к битым формам', () => {
  const base = { app: 'health-engine', version: '3.0', createdAt: '2026-12-20T00:00:00.000Z' };

  it('не бросает TypeError на не-массивах и не-объектах и возвращает нули', () => {
    const broken = {
      ...base,
      stores: 'oops',
      spaceStores: { home: 'bad', asp_x: 5 },
      photoStores: { home: 'bad' },
      studioPhotoStores: 5,
      reportPhotoStores: { home: 'bad' },
      noteMedia: 5,
      approachVideos: 'oops',
      localStorage: 'oops',
    } as unknown as AppBackup;
    const info = describeBackup(broken);
    expect(info).toMatchObject({
      spaces: 2,
      records: 0,
      keys: 0,
      photos: 0,
      photoBytes: 0,
      photosOmitted: false,
      noteMedia: 0,
      noteMediaBytes: 0,
      noteMediaOmitted: false,
      createdAt: base.createdAt,
    });
    expect(info.studioPhotos).toBeUndefined();
    expect(info.reportPhotos).toBeUndefined();
    expect(info.approachVideos).toBeUndefined();
    expect(info.studioPhotosOmitted).toBeUndefined();
    expect(info.reportPhotosOmitted).toBeUndefined();
    expect(info.approachVideosOmitted).toBeUndefined();
  });

  it('сохраняет явные omitted-флаги битых полей и терпит null', () => {
    const info = describeBackup({
      ...base,
      noteMedia: 5,
      approachVideos: 'oops',
      noteMediaOmitted: true,
      approachVideosOmitted: true,
    } as unknown as AppBackup);
    expect(info.noteMedia).toBe(0);
    expect(info.noteMediaOmitted).toBe(true);
    expect(info.approachVideos).toBeUndefined();
    expect(info.approachVideosOmitted).toBe(true);
    expect(() => describeBackup(null as unknown as AppBackup)).not.toThrow();
    expect(describeBackup(null as unknown as AppBackup)).toMatchObject({ spaces: 1, records: 0, keys: 0 });
  });
});

describe('device-level ключи Windows-версии в бэкапе', () => {
  it('collectBackup не выносит lock-ключи и device-level ключи desktop, но переносит пользовательские настройки вне списка', async () => {
    localStorage.setItem('he_profile_v2', '{"name":"Атлет"}');
    localStorage.setItem('he_desktop_lock_v1', '{"enabled":true,"pinHash":"SECRET_PIN"}');
    localStorage.setItem('he_desktop_lock_throttle_v1', '{"fails":3,"until":999}');
    localStorage.setItem('he_desktop_nav_collapsed_v1', '1');
    localStorage.setItem('he_desktop_keybindings_v1', '{"version":1,"overrides":{}}');
    localStorage.setItem('he_desktop_article_font_v1', '1.25');

    const backup = await collectBackup();
    expect(backup.localStorage.he_profile_v2).toBe('{"name":"Атлет"}');
    for (const key of [
      'he_desktop_lock_v1',
      'he_desktop_lock_throttle_v1',
      'he_desktop_nav_collapsed_v1',
      'he_desktop_keybindings_v1',
    ]) {
      expect(backup.localStorage, key).not.toHaveProperty(key);
    }
    expect(backup.localStorage.he_desktop_article_font_v1).toBe('1.25');
    expect(JSON.stringify(backup)).not.toContain('SECRET_PIN');
  });

  it('importBackup не перезаписывает и не удаляет локальные lock-ключи', async () => {
    localStorage.setItem('he_desktop_lock_v1', 'local-lock');
    localStorage.setItem('he_desktop_lock_throttle_v1', 'local-throttle');
    const res = await importBackup({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-20T00:00:00.000Z',
      stores: {},
      localStorage: {
        he_profile_v2: 'new-profile',
        he_desktop_lock_v1: 'evil-lock',
        he_desktop_lock_throttle_v1: 'evil-throttle',
      },
    });
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('new-profile');
    expect(localStorage.getItem('he_desktop_lock_v1')).toBe('local-lock');
    expect(localStorage.getItem('he_desktop_lock_throttle_v1')).toBe('local-throttle');

    // Ключей нет в файле — восстановление их не удаляет.
    const res2 = await importBackup({
      app: 'health-engine',
      version: '3.0',
      createdAt: '2026-12-20T00:00:00.000Z',
      stores: {},
      localStorage: { he_profile_v2: 'newer-profile' },
    });
    expect(res2.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('newer-profile');
    expect(localStorage.getItem('he_desktop_lock_v1')).toBe('local-lock');
    expect(localStorage.getItem('he_desktop_lock_throttle_v1')).toBe('local-throttle');
  });
});
