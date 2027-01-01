/**
 * data-backup-review-fixes.test.ts — правки по ревью волн 9–11:
 *  - ключ AI-коуча (BYOK, `he_ai_coach_v1`) — секрет устройства: в файл копии
 *    не попадает и восстановлением не перетирается/не удаляется;
 *  - файл со списком фото больше лимита хранилища отклоняется целиком (а не
 *    обрезается молча, чтобы счётчик «записано» не врал);
 *  - откат восстановления не оставляет фантомных баз фото для пространств,
 *    которые были только в отклонённом файле.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  stores: {} as Record<string, Record<string, any[]>>,
  deletedSpaces: [] as string[][],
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
  deleteWeightPhotoDatabase: vi.fn(async () => {}),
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

import { collectBackup, exportToJSON, importBackup, REPORT_PHOTO_MAX_COUNT, type AppBackup } from '../data-backup';
import { __resetNoteMediaForTests } from '../../engines/note-media-store';
import {
  STUDIO_PHOTO_MAX_COUNT,
  _resetStudioPhotosForTests,
  studioPhotosMemoryStore,
} from '../../engines/studios/photo-store';
import {
  _setReportPhotoWriteModeForTests,
  getReportPhotosSnapshot,
  reportPhotosMemoryStore,
  saveReportPhotosFor,
} from '../../engines/report-photo-store';
import type { ProgressPhoto } from '../../engines/comprehensive-report.engine';
import { HOME_SPACE_ID, _resetDataSpaceCache, athleteSpaceId } from '../data-space';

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

const studioPhoto = (n: number) => ({
  id: `sp-${n}`,
  date: '2026-12-20',
  label: `фото ${n}`,
  src: `data:image/jpeg;base64,${btoa(`studio-${n}`)}`,
});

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

describe('ключ AI-коуча (BYOK) — секрет устройства', () => {
  const AI_KEY = 'he_ai_coach_v1';
  const secret = JSON.stringify({
    enabled: true,
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    apiKey: 'sk-secret-123',
  });

  it('не попадает в экспорт копии (ни в localStorage, ни в JSON-файл)', async () => {
    localStorage.setItem(AI_KEY, secret);
    localStorage.setItem('he_profile_v2', '{"name":"Атлет"}');
    const backup = await collectBackup();
    expect(backup.localStorage?.[AI_KEY]).toBeUndefined();
    expect(backup.localStorage?.['he_profile_v2']).toBeDefined();
    const json = exportToJSON(backup);
    expect(json).not.toContain('sk-secret-123');
    expect(json).not.toContain(AI_KEY);
  });

  it('восстановление не перетирает локальный ключ ключом из старого файла', async () => {
    localStorage.setItem(AI_KEY, secret);
    const res = await importBackup(
      baseBackup({
        localStorage: {
          [AI_KEY]: JSON.stringify({ enabled: true, endpoint: 'https://evil.example/v1', apiKey: 'sk-other' }),
          he_profile_v2: '{"name":"Из файла"}',
        },
      }),
    );
    expect(res.ok).toBe(true);
    expect(localStorage.getItem(AI_KEY)).toBe(secret);
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"Из файла"}');
  });

  it('файл без ключа не удаляет локальный ключ', async () => {
    localStorage.setItem(AI_KEY, secret);
    const res = await importBackup(baseBackup({ localStorage: { he_profile_v2: '{"name":"Новый"}' } }));
    expect(res.ok).toBe(true);
    expect(localStorage.getItem(AI_KEY)).toBe(secret);
  });

  it('BYOK-провайдеры локального AI-коуча (he_ai_coach_byok_v1) — тоже секрет устройства', async () => {
    const BYOK_KEY = 'he_ai_coach_byok_v1';
    const byok = JSON.stringify({
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-byok-999',
    });
    localStorage.setItem(BYOK_KEY, byok);
    const backup = await collectBackup();
    expect(backup.localStorage?.[BYOK_KEY]).toBeUndefined();
    expect(exportToJSON(backup)).not.toContain('sk-byok-999');
    const res = await importBackup(
      baseBackup({
        localStorage: {
          [BYOK_KEY]: JSON.stringify({
            kind: 'openai',
            baseUrl: 'https://evil.example/v1',
            model: 'x',
            apiKey: 'sk-evil',
          }),
        },
      }),
    );
    expect(res.ok).toBe(true);
    expect(localStorage.getItem(BYOK_KEY)).toBe(byok);
  });
});

describe('лимиты фото в файле копии', () => {
  it('reportPhotoStores больше лимита отклоняется до любых изменений', async () => {
    await saveReportPhotosFor(HOME_SPACE_ID, [photo(1)]);
    const tooMany = Array.from({ length: REPORT_PHOTO_MAX_COUNT + 1 }, (_, i) => photo(i + 1));
    const res = await importBackup(baseBackup({ reportPhotoStores: { [HOME_SPACE_ID]: tooMany } }));
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/reportPhotoStores/);
    expect((await getReportPhotosSnapshot(HOME_SPACE_ID))?.map((p) => p.dataUrl)).toEqual([photo(1).dataUrl]);
    expect(dbState.deletedSpaces).toEqual([]);
  });

  it('studioPhotoStores больше лимита отклоняется до любых изменений', async () => {
    const tooMany = Array.from({ length: STUDIO_PHOTO_MAX_COUNT + 1 }, (_, i) => studioPhoto(i + 1));
    const res = await importBackup(baseBackup({ studioPhotoStores: { [HOME_SPACE_ID]: tooMany } }));
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/studioPhotoStores/);
    expect(dbState.deletedSpaces).toEqual([]);
  });

  it('ровно лимит — валидный файл', async () => {
    const photos = Array.from({ length: REPORT_PHOTO_MAX_COUNT }, (_, i) => photo(i + 1));
    const res = await importBackup(baseBackup({ reportPhotoStores: { [HOME_SPACE_ID]: photos } }));
    expect(res.ok).toBe(true);
    expect(res.reportPhotosWritten).toBe(REPORT_PHOTO_MAX_COUNT);
  });
});

describe('откат восстановления не оставляет фантомных баз фото', () => {
  it('пространство только из отклонённого файла: его базы фото удаляются, а не переписываются пустыми', async () => {
    const a1 = athleteSpaceId('ghost');
    // Сбой на записи фото отчётов нового пространства.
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
          spaceStores: { [HOME_SPACE_ID]: { diary: [] }, [a1]: { diary: [] } },
          studioPhotoStores: { [a1]: [studioPhoto(1)] },
          reportPhotoStores: { [a1]: [photo(7)] },
        }),
      );
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      // Основная база нового пространства удалена.
      expect(dbState.deletedSpaces.flat()).toContain(a1);
      // Базы фото студии и отчётов нового пространства — удалены (не «пустые снимки»).
      expect(dbState.studioPhotoDelete).toContain(a1);
      expect(dbState.reportPhotoDelete).toContain(a1);
      // В памяти фото нового пространства не осталось.
      expect((await getReportPhotosSnapshot(a1)) ?? []).toEqual([]);
      expect(studioPhotosMemoryStore.get(a1) ?? []).toEqual([]);
    } finally {
      setSpy.mockRestore();
    }
  });
});
