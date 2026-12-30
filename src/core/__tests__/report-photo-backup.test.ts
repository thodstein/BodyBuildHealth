/**
 * report-photo-backup.test.ts — фото прогресса комплексного отчёта
 * (`he_report_photos_db*`) в резервной копии: экспорт по пространствам,
 * восстановление с заменой и откатом, очистка в softClear.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  stores: {} as Record<string, Record<string, any[]>>,
  deletedSpaces: [] as string[][],
  weightPhotoDelete: [] as string[],
  studioPhotoDelete: [] as string[],
  reportPhotoDelete: [] as string[],
}));

const weightPhotos = vi.hoisted(() => ({
  bySpace: {} as Record<string, Array<{ date: string; photos: string[] }>>,
}));

vi.mock('../db', () => ({
  STORES: ['diary', 'training_log'],
  db: { init: vi.fn(async () => {}), clear: vi.fn(async () => {}), put: vi.fn(async () => {}) },
  deleteSpaceDatabases: vi.fn(async (ids: string[]) => {
    dbState.deletedSpaces.push([...ids]);
    for (const id of ids) delete dbState.stores[id];
  }),
  deleteWeightPhotoDatabase: vi.fn(async (spaceId: string) => {
    dbState.weightPhotoDelete.push(spaceId);
  }),
  deleteStudioPhotoDatabase: vi.fn(async (spaceId: string) => {
    dbState.studioPhotoDelete.push(spaceId);
  }),
  deleteReportPhotoDatabase: vi.fn(async (spaceId: string) => {
    dbState.reportPhotoDelete.push(spaceId);
  }),
  readSpaceStores: vi.fn(async (spaceId: string) => {
    const out: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(dbState.stores[spaceId] ?? {})) out[store] = [...list];
    return out;
  }),
  writeSpaceStores: vi.fn(async (spaceId: string, stores: Record<string, any[]>) => {
    const copy: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(stores || {})) {
      copy[store] = Array.isArray(list) ? [...list] : [];
    }
    dbState.stores[spaceId] = copy;
  }),
}));

vi.mock('../../engines/weight-photo-store', () => ({
  listWeightPhotosFor: async (spaceId: string) => weightPhotos.bySpace[spaceId] ?? [],
  saveWeightPhotosFor: async (spaceId: string, date: string, photos: string[]) => {
    const rows = (weightPhotos.bySpace[spaceId] ?? []).filter((r) => r.date !== date);
    rows.push({ date, photos });
    weightPhotos.bySpace[spaceId] = rows;
  },
}));

import { collectBackup, describeBackup, exportToJSON, importBackup, softClear, type AppBackup } from '../data-backup';
import { __resetNoteMediaForTests } from '../../engines/note-media-store';
import { _resetStudioPhotosForTests } from '../../engines/studios/photo-store';
import {
  _setReportPhotoWriteModeForTests,
  getReportPhotosSnapshot,
  reportPhotosMemoryStore,
  saveReportPhotosFor,
} from '../../engines/report-photo-store';
import type { ProgressPhoto } from '../../engines/comprehensive-report.engine';
import {
  DATA_SPACE_KEY,
  HOME_SPACE_ID,
  _resetDataSpaceCache,
  athleteSpaceId,
  currentSpaceId,
  readRegistryFromStorage,
  setActiveSpace,
  upsertSpace,
  writeRegistryToStorage,
} from '../data-space';

const baseBackup = (over: Partial<AppBackup> = {}): AppBackup => ({
  app: 'health-engine',
  version: '3.0',
  createdAt: '2026-12-20T00:00:00.000Z',
  stores: {},
  spaceStores: { [HOME_SPACE_ID]: { diary: [] } },
  localStorage: {},
  ...over,
});

const photo = (n: number, over: Partial<ProgressPhoto> = {}): ProgressPhoto => ({
  date: '2026-12-20',
  dataUrl: `data:image/jpeg;base64,${btoa(`photo-${n}`)}`,
  angle: 'front',
  ...over,
});

function activateSpace(spaceId: string, athleteId: string | null = null): void {
  let reg = readRegistryFromStorage();
  if (spaceId !== HOME_SPACE_ID && !reg.spaces.some((s) => s.id === spaceId)) {
    reg = upsertSpace(reg, { id: spaceId, athleteId, label: 'Атлет' }).registry;
  }
  reg = setActiveSpace(reg, spaceId);
  writeRegistryToStorage(reg);
  _resetDataSpaceCache();
  expect(currentSpaceId()).toBe(spaceId);
}

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  reportPhotosMemoryStore.clear();
  _setReportPhotoWriteModeForTests('ok');
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  __resetNoteMediaForTests();
  dbState.stores = {};
  dbState.deletedSpaces = [];
  dbState.weightPhotoDelete = [];
  dbState.studioPhotoDelete = [];
  dbState.reportPhotoDelete = [];
  weightPhotos.bySpace = {};
});

afterEach(() => {
  reportPhotosMemoryStore.clear();
  _setReportPhotoWriteModeForTests('ok');
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  vi.restoreAllMocks();
});

describe('фото отчётов в резервной копии', () => {
  it('экспорт уносит фото всех пространств, восстановление кладёт их обратно вместо старых', async () => {
    const a1 = athleteSpaceId('a1');
    activateSpace(HOME_SPACE_ID);
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    activateSpace(a1, 'a1');
    await saveReportPhotosFor(a1, [photo(2, { angle: 'back' })]);
    activateSpace(HOME_SPACE_ID);

    const backup = await collectBackup();
    expect(backup.version).toBe('3.0');
    expect(backup.reportPhotoStores?.[HOME_SPACE_ID]?.map((p) => p.dataUrl)).toEqual([photo(1).dataUrl]);
    expect(backup.reportPhotoStores?.[a1]?.map((p) => p.dataUrl)).toEqual([photo(2).dataUrl]);
    const parsed = JSON.parse(exportToJSON(backup));
    expect(parsed.reportPhotoStores?.[a1]?.[0].angle).toBe('back');
    const info = describeBackup(backup);
    expect(info.reportPhotos).toBe(2);
    expect(info.reportPhotoBytes).toBe(photo(1).dataUrl.length + photo(2).dataUrl.length);
    expect(info.reportPhotosOmitted).toBeUndefined();

    // «Новое устройство»: старые фото не должны остаться рядом с файлом.
    reportPhotosMemoryStore.clear();
    localStorage.clear();
    _resetDataSpaceCache();
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(9, { date: '2026-01-01' })]);
    expect((await getReportPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.dataUrl)).toEqual([photo(9).dataUrl]);
    expect(await getReportPhotosSnapshot(a1)).toEqual([]);

    const res = await importBackup(JSON.parse(JSON.stringify(backup)) as AppBackup);
    expect(res.ok).toBe(true);
    expect(res.reportPhotosWritten).toBe(2);
    expect(res.failedReportPhotos).toEqual([]);
    expect((await getReportPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.dataUrl)).toEqual([photo(1).dataUrl]);
    expect((await getReportPhotosSnapshot(a1))?.map((p) => p.dataUrl)).toEqual([photo(2).dataUrl]);
  });

  it('файл с битым reportPhotoStores отклоняется до удаления старых данных', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    const malformed: unknown[] = [
      [],
      { [HOME_SPACE_ID]: 'not-array' },
      { [HOME_SPACE_ID]: [{ date: '2026-12-20', dataUrl: 'javascript:alert(1)', angle: 'front' }] },
      { [HOME_SPACE_ID]: [{ date: '2026-12-20', dataUrl: photo(2).dataUrl, angle: 'x' }] },
      { [HOME_SPACE_ID]: [{ date: '2026-12-20', dataUrl: photo(2).dataUrl, angle: 'front', label: 42 }] },
    ];
    for (const reportPhotoStores of malformed) {
      const res = await importBackup(baseBackup({ reportPhotoStores: reportPhotoStores as any }));
      expect(res.ok).toBe(false);
      expect(res.errors.join(' ')).toMatch(/reportPhotoStores/);
      expect((await getReportPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.dataUrl)).toEqual([photo(1).dataUrl]);
      expect(dbState.weightPhotoDelete).toEqual([]);
    }
  });

  it('сбой записи фото отчётов откатывает восстановление и возвращает старые фото', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1, { date: '2026-01-01' })]);
    const originalSet = reportPhotosMemoryStore.set.bind(reportPhotosMemoryStore);
    const setSpy = vi.spyOn(reportPhotosMemoryStore, 'set').mockImplementation((key, value) => {
      const photos = (value as { photos?: ProgressPhoto[] } | undefined)?.photos;
      if (Array.isArray(photos) && photos.some((p) => p && p.dataUrl === photo(7).dataUrl)) {
        throw new Error('QuotaExceededError');
      }
      return originalSet(key, value);
    });
    try {
      const res = await importBackup(
        baseBackup({
          reportPhotoStores: { [HOME_SPACE_ID]: [photo(7, { date: '2026-12-20' })] },
        }),
      );
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.reportPhotosWritten).toBe(0);
      expect(res.failedReportPhotos).toEqual([HOME_SPACE_ID]);
      expect(res.errors.join(' ')).toMatch(/фото отчётов/);
      expect((await getReportPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.dataUrl)).toEqual([photo(1).dataUrl]);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('файл без reportPhotoStores заменяет старые фото отчётов пустым набором', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    const res = await importBackup(baseBackup());
    expect(res.ok).toBe(true);
    expect(res.reportPhotosWritten).toBe(0);
    expect(await getReportPhotosSnapshot(HOME_SPACE_ID)).toEqual([]);
  });

  it('слишком большой объём фото отчётов в файл не кладём и помечаем это', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    const backup = await collectBackup({ maxPhotoBytes: 10 });
    expect(backup.reportPhotoStores).toBeUndefined();
    expect(backup.reportPhotosOmitted).toBe(true);
    const info = describeBackup(backup);
    expect(info.reportPhotos).toBeUndefined();
    expect(info.reportPhotosOmitted).toBe(true);
  });
});

describe('softClear удаляет фото отчётов домашнего пространства', () => {
  it('чистит домашнюю базу фото отчётов и in-memory хранилище', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    expect(reportPhotosMemoryStore.has(HOME_SPACE_ID)).toBe(true);

    await softClear();

    expect(dbState.weightPhotoDelete).toContain(HOME_SPACE_ID);
    expect(dbState.reportPhotoDelete).toContain(HOME_SPACE_ID);
    expect(reportPhotosMemoryStore.has(HOME_SPACE_ID)).toBe(false);
    expect(await getReportPhotosSnapshot(HOME_SPACE_ID)).toEqual([]);
  });
});
