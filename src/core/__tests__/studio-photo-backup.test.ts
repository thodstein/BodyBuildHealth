/**
 * studio-photo-backup.test.ts — фото прогресса студии восстановления в
 * резервной копии: экспорт по пространствам, восстановление с заменой и
 * откатом, очистка в softClear.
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

const noteMediaFault = vi.hoisted(() => ({ failSave: false }));

vi.mock('../../engines/note-media-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engines/note-media-store')>();
  return {
    ...actual,
    saveNoteMedia: async (record: Parameters<typeof actual.saveNoteMedia>[0]) => {
      if (noteMediaFault.failSave) return false;
      return actual.saveNoteMedia(record);
    },
  };
});

import { collectBackup, describeBackup, importBackup, softClear, type AppBackup } from '../data-backup';
import { deleteStudioPhotoDatabase } from '../db';
import { __resetNoteMediaForTests } from '../../engines/note-media-store';
import {
  _resetStudioPhotosForTests,
  addStudioPhoto,
  listStudioPhotosSnapshot,
  studioPhotosMemoryStore,
} from '../../engines/studios/photo-store';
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
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  __resetNoteMediaForTests();
  noteMediaFault.failSave = false;
  dbState.stores = {};
  dbState.deletedSpaces = [];
  dbState.weightPhotoDelete = [];
  dbState.studioPhotoDelete = [];
  dbState.reportPhotoDelete = [];
  weightPhotos.bySpace = {};
});

afterEach(() => {
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  vi.restoreAllMocks();
});

describe('фото студии в резервной копии', () => {
  it('экспорт уносит фото всех пространств, восстановление кладёт их обратно вместо старых', async () => {
    const a1 = athleteSpaceId('a1');
    activateSpace(HOME_SPACE_ID);
    await addStudioPhoto({ id: 'home-1', date: '2026-12-01', label: 'home.jpg', src: 'data:home' });
    activateSpace(a1, 'a1');
    await addStudioPhoto({ id: 'ath-1', date: '2026-12-02', label: 'ath.jpg', src: 'data:ath' });
    activateSpace(HOME_SPACE_ID);

    const backup = await collectBackup();
    expect(backup.version).toBe('3.0');
    expect(backup.studioPhotoStores?.[HOME_SPACE_ID]?.map((p) => p.id)).toEqual(['home-1']);
    expect(backup.studioPhotoStores?.[a1]?.map((p) => p.id)).toEqual(['ath-1']);
    const info = describeBackup(backup);
    expect(info.studioPhotos).toBe(2);
    expect(info.studioPhotoBytes).toBe('data:home'.length + 'data:ath'.length);
    expect(info.studioPhotosOmitted).toBeUndefined();

    // «Новое устройство»: старые фото не должны остаться рядом с файлом.
    _resetStudioPhotosForTests();
    localStorage.clear();
    _resetDataSpaceCache();
    await addStudioPhoto({ id: 'old-home', date: '2026-01-01', label: 'old.jpg' });

    const res = await importBackup(JSON.parse(JSON.stringify(backup)) as AppBackup);
    expect(res.ok).toBe(true);
    expect(res.studioPhotosWritten).toBe(2);
    expect(res.failedStudioPhotos).toEqual([]);
    expect((await listStudioPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.id)).toEqual(['home-1']);
    expect((await listStudioPhotosSnapshot(a1))?.map((p) => p.id)).toEqual(['ath-1']);
    expect((await listStudioPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.label)).toEqual(['home.jpg']);
  });

  it('файл со studioPhotoStores без id/date отклоняется до удаления старых данных', async () => {
    await addStudioPhoto({ id: 'keep', date: '2026-12-01', label: 'keep.jpg' });
    const res = await importBackup(
      baseBackup({
        studioPhotoStores: { [HOME_SPACE_ID]: [{ id: 'x', label: 'no-date.jpg' } as any] },
      }),
    );
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/studioPhotoStores/);
    expect((await listStudioPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.id)).toEqual(['keep']);
    expect(dbState.weightPhotoDelete).toEqual([]);
  });

  it('сбой записи фото студии откатывает восстановление и возвращает старые фото', async () => {
    await addStudioPhoto({ id: 'old-home', date: '2026-01-01', label: 'old.jpg' });
    const originalSet = studioPhotosMemoryStore.set.bind(studioPhotosMemoryStore);
    const setSpy = vi.spyOn(studioPhotosMemoryStore, 'set').mockImplementation((key, value) => {
      if (Array.isArray(value) && value.some((p) => p && p.id === 'new-home')) {
        throw new Error('QuotaExceededError');
      }
      return originalSet(key, value);
    });
    try {
      const res = await importBackup(
        baseBackup({
          studioPhotoStores: {
            [HOME_SPACE_ID]: [{ id: 'new-home', date: '2026-12-20', label: 'new.jpg' }],
          },
        }),
      );
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.failedStudioPhotos).toEqual([HOME_SPACE_ID]);
      expect(res.errors.join(' ')).toMatch(/фото студии/);
      expect((await listStudioPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.id)).toEqual(['old-home']);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('файл без studioPhotoStores заменяет старые фото студии пустым набором', async () => {
    await addStudioPhoto({ id: 'old-home', date: '2026-01-01', label: 'old.jpg' });
    const res = await importBackup(baseBackup());
    expect(res.ok).toBe(true);
    expect(res.studioPhotosWritten).toBe(0);
    expect(await listStudioPhotosSnapshot(HOME_SPACE_ID)).toEqual([]);
  });

  it('сбой шага вложений заметок после записи фото студии откатывает всё и возвращает прежние фото', async () => {
    await addStudioPhoto({ id: 'old-home', date: '2026-01-01', label: 'old.jpg' });
    noteMediaFault.failSave = true;
    try {
      const res = await importBackup(
        baseBackup({
          studioPhotoStores: {
            [HOME_SPACE_ID]: [{ id: 'new-home', date: '2026-12-20', label: 'new.jpg' }],
          },
          noteMedia: [
            {
              id: 'm1',
              noteId: 'n1',
              kind: 'photo',
              mime: 'image/png',
              size: 3,
              createdAt: 1,
              data: 'AAAA',
            },
          ],
        }),
      );
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.studioPhotosWritten).toBe(0);
      expect(res.failedStudioPhotos).toEqual([]);
      expect(res.errors.join(' ')).toMatch(/вложение заметки/);
      expect((await listStudioPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.id)).toEqual(['old-home']);
    } finally {
      noteMediaFault.failSave = false;
    }
  });

  it('слишком большой объём фото студии в файл не кладём и помечаем это', async () => {
    await addStudioPhoto({ id: 'home-1', date: '2026-12-01', label: 'home.jpg', src: 'data:studio-photo-1' });
    const backup = await collectBackup({ maxPhotoBytes: 10 });
    expect(backup.studioPhotoStores).toBeUndefined();
    expect(backup.studioPhotosOmitted).toBe(true);
    const info = describeBackup(backup);
    expect(info.studioPhotos).toBeUndefined();
    expect(info.studioPhotosOmitted).toBe(true);
  });
});

describe('softClear удаляет фото студии и отчётов домашнего пространства', () => {
  it('чистит домашние базы фото студии/отчётов и само хранилище', async () => {
    await addStudioPhoto({ id: 'home-1', date: '2026-12-01', label: 'home.jpg' });
    vi.mocked(deleteStudioPhotoDatabase).mockImplementation(async (spaceId: string) => {
      dbState.studioPhotoDelete.push(spaceId);
      studioPhotosMemoryStore.delete(spaceId);
    });

    await softClear();

    expect(dbState.weightPhotoDelete).toContain(HOME_SPACE_ID);
    expect(dbState.studioPhotoDelete).toContain(HOME_SPACE_ID);
    expect(dbState.reportPhotoDelete).toContain(HOME_SPACE_ID);
    expect(studioPhotosMemoryStore.has(HOME_SPACE_ID)).toBe(false);
    expect(await listStudioPhotosSnapshot(HOME_SPACE_ID)).toEqual([]);
  });

  it('в реестре данных пространства фото студии остаются в списке домашних', async () => {
    const a1 = athleteSpaceId('a1');
    activateSpace(HOME_SPACE_ID);
    await addStudioPhoto({ id: 'home-1', date: '2026-12-01', label: 'home.jpg' });
    activateSpace(a1, 'a1');
    await addStudioPhoto({ id: 'ath-1', date: '2026-12-02', label: 'ath.jpg' });
    activateSpace(HOME_SPACE_ID);

    const backup = await collectBackup();
    expect(Object.keys(backup.studioPhotoStores ?? {}).sort()).toEqual([HOME_SPACE_ID, a1].sort());
    expect(localStorage.getItem(DATA_SPACE_KEY)).not.toBeNull();
  });
});
