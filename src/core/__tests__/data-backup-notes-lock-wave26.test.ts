/**
 * data-backup-notes-lock-wave26.test.ts — PIN-замок заметок на устройстве и
 * резервная копия: `he_coach_notes_lock` — свойство ЭТОГО телефона (как
 * `he_coach_lock`), в файл не попадает, при восстановлении не перезаписывается
 * и не удаляется; если локального PIN нет, восстановленные locked-заметки
 * остаются заблокированными (новый PIN задаётся уже на устройстве).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, any[]>>,
  photoDb: {} as Record<string, Array<{ date: string; photos: string[] }>>,
}));

vi.mock('../notifications', () => ({
  cancelAllUserNotifications: vi.fn(async () => {}),
  isMasterNotificationsEnabled: vi.fn(() => false),
  syncDueNotifications: vi.fn(async () => ({ scheduled: 0, platform: 'web', permission: 'prompt' })),
  rescheduleStoredReminderAlarms: vi.fn(async () => ({ params: 0, pharma: 0, strengthSport: false })),
}));

vi.mock('../db', () => ({
  STORES: ['diary'],
  db: { init: vi.fn(async () => {}), clear: vi.fn(async () => {}), put: vi.fn(async () => {}) },
  deleteSpaceDatabases: vi.fn(async (ids: string[]) => {
    for (const id of ids) delete state.db[id];
  }),
  deleteWeightPhotoDatabase: vi.fn(async (spaceId: string) => {
    delete state.photoDb[spaceId];
  }),
  readSpaceStores: vi.fn(async (spaceId: string) => {
    const out: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(state.db[spaceId] ?? {})) out[store] = [...list];
    return out;
  }),
  writeSpaceStores: vi.fn(async (spaceId: string, stores: Record<string, any[]>) => {
    const copy: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(stores || {})) copy[store] = Array.isArray(list) ? [...list] : [];
    state.db[spaceId] = copy;
  }),
}));

vi.mock('../../engines/weight-photo-store', () => ({
  listWeightPhotosFor: async (spaceId: string) => state.photoDb[spaceId] ?? [],
  saveWeightPhotosFor: async (spaceId: string, date: string, photos: string[]) => {
    const rows = (state.photoDb[spaceId] ?? []).filter((r) => r.date !== date);
    rows.push({ date, photos });
    state.photoDb[spaceId] = rows;
  },
}));

import { collectBackup, importBackup, type AppBackup } from '../data-backup';
import { HOME_SPACE_ID } from '../data-space';
import { setSpacePurgeHandler } from '../space-purge';
import {
  COACH_NOTES_KEY,
  COACH_NOTE_LOCK_KEY,
  addCoachNote,
  emptyCoachNotes,
  readCoachNotes,
  serializeCoachNotes,
} from '../../engines/coach/coach-notes.engine';

const NOW = '2026-12-20T10:00:00.000Z';

const baseBackup = (over: Partial<AppBackup> = {}): AppBackup => ({
  app: 'health-engine',
  version: '3.0',
  createdAt: '2026-12-17T00:00:00.000Z',
  stores: {},
  spaceStores: { [HOME_SPACE_ID]: { diary: [] } },
  localStorage: {},
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  state.db = {};
  state.photoDb = {};
  setSpacePurgeHandler(null);
});

afterEach(() => {
  setSpacePurgeHandler(null);
  localStorage.clear();
});

describe('he_coach_notes_lock в резервной копии', () => {
  it('collectBackup не выносит PIN-замок заметок в файл', async () => {
    localStorage.setItem('he_profile_v2', '{"name":"Локальный"}');
    localStorage.setItem(
      COACH_NOTE_LOCK_KEY,
      JSON.stringify({
        version: 1,
        enabled: true,
        algo: 'fnv1a',
        salt: 'SECRET_SALT',
        hash: 'SECRET_HASH',
        updatedAt: NOW,
      }),
    );
    const backup = await collectBackup();
    expect(backup.localStorage.he_profile_v2).toBe('{"name":"Локальный"}');
    expect(backup.localStorage).not.toHaveProperty(COACH_NOTE_LOCK_KEY);
    const json = JSON.stringify(backup);
    expect(json).not.toContain('SECRET_SALT');
    expect(json).not.toContain('SECRET_HASH');
  });

  it('importBackup сохраняет локальный PIN-замок заметок и не пишет чужой из старой копии', async () => {
    localStorage.setItem(COACH_NOTE_LOCK_KEY, 'local-lock');
    const res = await importBackup(
      baseBackup({
        localStorage: { he_profile_v2: 'new-profile', [COACH_NOTE_LOCK_KEY]: 'backup-lock' },
      }),
    );
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('new-profile');
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY)).toBe('local-lock');

    // Ключа на устройстве нет — чужой PIN из файла не появляется, locked-заметки
    // восстанавливаются как заблокированные (новый PIN задаётся на устройстве).
    localStorage.removeItem(COACH_NOTE_LOCK_KEY);
    const lockedStore = addCoachNote(
      emptyCoachNotes(),
      { title: 'Секрет', body: 'тайна', locked: true },
      { id: 'n1', now: NOW },
    ).store;
    const res2 = await importBackup(
      baseBackup({
        localStorage: {
          he_profile_v2: 'new-profile-2',
          [COACH_NOTES_KEY]: serializeCoachNotes(lockedStore),
          [COACH_NOTE_LOCK_KEY]: 'backup-lock',
        },
      }),
    );
    expect(res2.ok).toBe(true);
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY)).toBeNull();
    expect(readCoachNotes(localStorage).items[0]).toMatchObject({ id: 'n1', title: 'Секрет', locked: true });
  });

  it('importBackup не удаляет локальный PIN-замок, даже если ключа нет в файле копии', async () => {
    localStorage.setItem(COACH_NOTE_LOCK_KEY, 'keep-me');
    localStorage.setItem('he_old_diary', '[1]');
    const res = await importBackup(baseBackup({ localStorage: { he_profile_v2: 'fresh', he_new_diary: '[2]' } }));
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_old_diary')).toBeNull();
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY)).toBe('keep-me');
  });
});
