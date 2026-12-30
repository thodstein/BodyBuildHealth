/**
 * data-backup-restore-replace.test.ts — восстановление полной копии обязано
 * ЗАМЕНЯТЬ данные, а не сливать их: старые ключи/фото, которых нет в файле,
 * удаляются (кроме системных/черновиков/сессии), а ошибки записи (квота)
 * возвращаются как частичный сбой, а не «✅ восстановлено».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  storesWritten: [] as Array<{ spaceId: string; stores: Record<string, any[]> }>,
  deletedSpaces: [] as string[][],
  photoDeleteCalls: [] as string[],
  photoDb: {} as Record<string, Array<{ date: string; photos: string[] }>>,
  db: {} as Record<string, Record<string, any[]>>,
  failWriteSpace: null as string | null,
  failPhotoDate: null as string | null,
}));

const notify = vi.hoisted(() => ({
  cancelAllUserNotifications: vi.fn(async () => {}),
}));

vi.mock('../notifications', () => ({
  cancelAllUserNotifications: notify.cancelAllUserNotifications,
  isMasterNotificationsEnabled: vi.fn(() => false),
  syncDueNotifications: vi.fn(async () => ({ scheduled: 0, platform: 'web', permission: 'prompt' })),
}));

vi.mock('../db', () => ({
  STORES: ['diary', 'training_log'],
  db: { init: vi.fn(async () => {}), clear: vi.fn(async () => {}), put: vi.fn(async () => {}) },
  deleteSpaceDatabases: vi.fn(async (ids: string[]) => {
    state.deletedSpaces.push([...ids]);
    for (const id of ids) delete state.db[id];
  }),
  deleteWeightPhotoDatabase: vi.fn(async (spaceId: string) => {
    state.photoDeleteCalls.push(spaceId);
    delete state.photoDb[spaceId];
  }),
  readSpaceStores: vi.fn(async (spaceId: string) => {
    const out: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(state.db[spaceId] ?? {})) {
      out[store] = [...list];
    }
    return out;
  }),
  writeSpaceStores: vi.fn(async (spaceId: string, stores: Record<string, any[]>) => {
    if (state.failWriteSpace === spaceId) throw new Error('idb write failed');
    const copy: Record<string, any[]> = {};
    for (const [store, list] of Object.entries(stores || {})) {
      copy[store] = Array.isArray(list) ? [...list] : [];
    }
    state.storesWritten.push({ spaceId, stores: copy });
    state.db[spaceId] = copy;
  }),
}));

vi.mock('../../engines/weight-photo-store', () => ({
  listWeightPhotosFor: async (spaceId: string) => state.photoDb[spaceId] ?? [],
  saveWeightPhotosFor: async (spaceId: string, date: string, photos: string[]) => {
    if (state.failPhotoDate === date) throw new Error('photo write failed');
    const rows = (state.photoDb[spaceId] ?? []).filter((r) => r.date !== date);
    rows.push({ date, photos });
    state.photoDb[spaceId] = rows;
  },
}));

import { collectBackup, importBackup, type AppBackup } from '../data-backup';
import {
  DATA_SPACE_KEY,
  HOME_SPACE_ID,
  athleteSpaceId,
  emptyRegistry,
  isDeviceLevelKey,
  serializeRegistry,
  toPhysicalKey,
  upsertSpace,
} from '../data-space';
import { setSpacePurgeHandler } from '../space-purge';

const baseBackup = (over: Partial<AppBackup> = {}): AppBackup => ({
  app: 'health-engine',
  version: '3.0',
  createdAt: '2026-12-17T00:00:00.000Z',
  stores: {},
  spaceStores: { [HOME_SPACE_ID]: { diary: [] } },
  localStorage: {},
  ...over,
});

describe('importBackup — честная замена данных', () => {
  beforeEach(() => {
    localStorage.clear();
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    state.storesWritten = [];
    state.deletedSpaces = [];
    state.photoDeleteCalls = [];
    state.photoDb = {};
    state.db = {};
    state.failWriteSpace = null;
    state.failPhotoDate = null;
    notify.cancelAllUserNotifications.mockClear();
    setSpacePurgeHandler(null);
  });

  afterEach(() => {
    setSpacePurgeHandler(null);
  });

  it('удаляет старые пользовательские ключи, но сохраняет системные, сессию и черновики', async () => {
    const a1 = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: a1, athleteId: 'a1', label: 'Иван' }).registry;
    localStorage.setItem(DATA_SPACE_KEY, serializeRegistry(reg));
    localStorage.setItem('he_profile_v2', '{"name":"Старый"}');
    localStorage.setItem('he_old_diary', '[1]');
    localStorage.setItem(toPhysicalKey(a1, 'he_weight_log'), '[2]');
    localStorage.setItem('he_draft_weight', '{"kg":80}');
    localStorage.setItem('he_session_v2', 'session');
    localStorage.setItem('he_theme', 'dark');
    localStorage.setItem('he_sync_tg_token_v1', 'tk_x');
    localStorage.setItem('foreign_key', 'keep-outside-scope');

    const res = await importBackup(
      baseBackup({
        localStorage: {
          he_profile_v2: '{"name":"Новый"}',
          he_note: 'new note',
        },
      }),
    );

    expect(res.ok).toBe(true);
    expect(res.failedKeys).toEqual([]);
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"Новый"}');
    expect(localStorage.getItem('he_note')).toBe('new note');
    // старые пользовательские ключи (включая ключи атлета) заменены
    expect(localStorage.getItem('he_old_diary')).toBeNull();
    expect(localStorage.getItem(toPhysicalKey(a1, 'he_weight_log'))).toBeNull();
    // реестра нет в файле → возвращаемся в домашнее пространство, атлет убран
    expect(localStorage.getItem(DATA_SPACE_KEY)).toBeNull();
    expect(state.deletedSpaces).toEqual([[a1]]);
    // системные ключи устройства, сессия и черновики не удалены
    expect(localStorage.getItem('he_draft_weight')).toBe('{"kg":80}');
    expect(localStorage.getItem('he_session_v2')).toBe('session');
    expect(localStorage.getItem('he_theme')).toBe('dark');
    expect(localStorage.getItem('he_sync_tg_token_v1')).toBe('tk_x');
    // чужие ключи вне пространства he_ не трогаем
    expect(localStorage.getItem('foreign_key')).toBe('keep-outside-scope');
    // после успешного восстановления старые напоминания снимаются
    expect(notify.cancelAllUserNotifications).toHaveBeenCalledTimes(1);
  });

  it('F-15: бэкап включает дневник поддержки БАД (he_support_diary), а настройки напоминаний — устройство-локальные', async () => {
    const diary = JSON.stringify([
      {
        date: '2026-12-21',
        substances: { magnesium: { taken: true, doses: [{ slot: 'morning', taken: true }] } },
        notes: 'n',
      },
    ]);
    const plan = JSON.stringify(['magnesium']);
    localStorage.setItem('he_support_diary', diary);
    localStorage.setItem('he_support_plan_result', plan);
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:00', smartEnabled: false, smartTime: '08:00' }),
    );
    localStorage.setItem('he_sup_reminder_state_v1', JSON.stringify({ dismissedDate: '2026-12-20' }));

    const backup = await collectBackup();
    expect(backup.localStorage.he_support_diary).toBe(diary);
    expect(backup.localStorage.he_support_plan_result).toBe(plan);
    // напоминания — как he_reminders_v1/he_pharma_remind_v1: не уезжают в файл
    expect(backup.localStorage.he_sup_reminder_v1).toBeUndefined();
    expect(backup.localStorage.he_sup_reminder_state_v1).toBeUndefined();

    // восстановление из файла кладёт дневник на место, не перетирая локальные напоминания
    localStorage.setItem('he_support_diary', '[]');
    const res = await importBackup(
      baseBackup({
        localStorage: {
          ...backup.localStorage,
          he_sup_reminder_v1: JSON.stringify({
            enabled: false,
            time: '09:00',
            smartEnabled: false,
            smartTime: '08:00',
          }),
        },
      }),
    );
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_support_diary')).toBe(diary);
    const rem = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(rem.time, 'локальные настройки напоминаний не перетёрты').toBe('08:00');
  });

  it('he_combat_reminder_ids_v1: tracked id единоборств не уезжают в копию, не перетираются из неё и не удаляются restore-ом', async () => {
    const local = JSON.stringify([660000, 660001]);
    // Ключ — данные устройства (канал 660000+ на этом телефоне): не префиксуется
    // под атлетом, как studio/protocol-напоминания.
    expect(isDeviceLevelKey('he_combat_reminder_ids_v1')).toBe(true);
    expect(toPhysicalKey(athleteSpaceId('a1'), 'he_combat_reminder_ids_v1')).toBe('he_combat_reminder_ids_v1');
    localStorage.setItem('he_combat_reminder_ids_v1', local);
    localStorage.setItem('he_profile_v2', 'old-profile');

    // collectBackup не выносит tracked id в файл (иначе на новом устройстве
    // restore попытался бы снять чужие будильники).
    const backup = await collectBackup();
    expect(backup.localStorage).not.toHaveProperty('he_combat_reminder_ids_v1');

    // Старая копия с tracked id не перетирает локальные: cancel-only после restore
    // снимет локальные 660000+, затем rescheduleStoredReminderAlarms пересоберёт.
    const res = await importBackup(
      baseBackup({
        localStorage: {
          he_profile_v2: 'new-profile',
          he_combat_reminder_ids_v1: JSON.stringify([660000, 660099]),
        },
      }),
    );
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('new-profile');
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBe(local);

    // Ключа нет в файле — restore его не удаляет (в отличие от обычных пользовательских ключей).
    const res2 = await importBackup(baseBackup({ localStorage: { he_profile_v2: 'newer-profile' } }));
    expect(res2.ok).toBe(true);
    expect(localStorage.getItem('he_combat_reminder_ids_v1')).toBe(local);
  });

  it('напоминания протоколов/студий: префы и tracked id — устройство-локальные (не в копии, не перетираются, не удаляются restore-ом)', async () => {
    const local: Record<string, string> = {
      he_protocol_reminders_v1: JSON.stringify({ enabled: true, time: '09:00', protocolIds: ['p1'] }),
      he_protocol_reminder_ids_v1: JSON.stringify([910001, 910002]),
      he_studio_reminders_v1: JSON.stringify({ enabled: true, time: '10:00', weeklyCheckin: true }),
      he_studio_reminder_ids_v1: JSON.stringify([920001]),
    };
    const keys = Object.keys(local);
    for (const k of keys) localStorage.setItem(k, local[k]);

    // collectBackup не выносит их в файл: это локальные будильники устройства.
    const backup = await collectBackup();
    for (const k of keys) expect(backup.localStorage, k).not.toHaveProperty(k);

    // Старая копия с другими значениями не перетирает локальные.
    const fromBackup: Record<string, string> = { he_profile_v2: 'new-profile' };
    for (const k of keys) fromBackup[k] = JSON.stringify(['backup-value']);
    const res = await importBackup(baseBackup({ localStorage: fromBackup }));
    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('new-profile');
    for (const k of keys) expect(localStorage.getItem(k), k).toBe(local[k]);

    // Ключей нет в файле — restore их не удаляет.
    const res2 = await importBackup(baseBackup({ localStorage: { he_profile_v2: 'newer-profile' } }));
    expect(res2.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('newer-profile');
    for (const k of keys) expect(localStorage.getItem(k), k).toBe(local[k]);
  });

  it('восстанавливает реестр пространств из файла и убирает ключи отсутствующих в нём атлетов', async () => {
    const a1 = athleteSpaceId('a1');
    const a2 = athleteSpaceId('a2');
    localStorage.setItem(
      DATA_SPACE_KEY,
      serializeRegistry(upsertSpace(emptyRegistry(), { id: a2, athleteId: 'a2', label: 'Пётр' }).registry),
    );
    localStorage.setItem(toPhysicalKey(a2, 'he_profile_v2'), 'old-a2');
    const backupReg = serializeRegistry(
      upsertSpace(emptyRegistry(), { id: a1, athleteId: 'a1', label: 'Иван' }).registry,
    );

    const res = await importBackup(
      baseBackup({
        spaceStores: {
          [HOME_SPACE_ID]: { diary: [] },
          [a1]: { diary: [{ id: 'd1' }] },
        },
        localStorage: {
          [DATA_SPACE_KEY]: backupReg,
          [toPhysicalKey(a1, 'he_profile_v2')]: 'new-a1',
        },
      }),
    );

    expect(res.ok).toBe(true);
    expect(localStorage.getItem(DATA_SPACE_KEY)).toBe(backupReg);
    expect(localStorage.getItem(toPhysicalKey(a1, 'he_profile_v2'))).toBe('new-a1');
    expect(localStorage.getItem(toPhysicalKey(a2, 'he_profile_v2'))).toBeNull();
    expect(state.deletedSpaces).toEqual([[a2]]);
  });

  it('удаляет старые фото веса, которых нет в файле, и пишет фото из файла', async () => {
    const a1 = athleteSpaceId('a1');
    localStorage.setItem(
      DATA_SPACE_KEY,
      serializeRegistry(upsertSpace(emptyRegistry(), { id: a1, athleteId: 'a1', label: 'Иван' }).registry),
    );
    state.photoDb[HOME_SPACE_ID] = [{ date: '2026-01-01', photos: ['old-home'] }];
    state.photoDb[a1] = [{ date: '2026-01-02', photos: ['old-athlete'] }];

    const res = await importBackup(
      baseBackup({
        photoStores: {
          [HOME_SPACE_ID]: [{ date: '2026-02-02', photos: ['new-1', 'new-2'] }],
        },
      }),
    );

    expect(res.ok).toBe(true);
    expect(res.photosWritten).toBe(2);
    expect(state.photoDeleteCalls).toEqual(expect.arrayContaining([HOME_SPACE_ID, a1]));
    expect(state.photoDb[HOME_SPACE_ID]).toEqual([{ date: '2026-02-02', photos: ['new-1', 'new-2'] }]);
    expect(state.photoDb[a1]).toBeUndefined();
  });

  it('если фото в файле не было (или не влезли) — старые фото на устройстве не остаются', async () => {
    state.photoDb[HOME_SPACE_ID] = [{ date: '2026-01-01', photos: ['old-home'] }];

    const res = await importBackup(
      baseBackup({
        photosOmitted: true,
        spaceStores: { [HOME_SPACE_ID]: { diary: [] } },
      }),
    );

    expect(res.ok).toBe(true);
    expect(res.photosWritten).toBe(0);
    expect(state.photoDb[HOME_SPACE_ID]).toBeUndefined();
  });

  it('ошибка записи ключа (квота) откатывает импорт и возвращается как сбой', async () => {
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_profile_v2') throw new Error('QuotaExceededError: storage full');
      origSet(k, v);
    });
    try {
      const res = await importBackup(
        baseBackup({
          localStorage: {
            he_profile_v2: '{"name":"Новый"}',
            he_note: 'ok',
          },
        }),
      );

      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.failedKeys).toEqual(['he_profile_v2']);
      expect(res.keysWritten).toBe(0);
      expect(res.errors.join(' ')).toContain('he_profile_v2');
      expect(res.errors.join(' ').toLowerCase()).toContain('quota');
      expect(localStorage.getItem('he_profile_v2')).toBeNull();
      expect(localStorage.getItem('he_note')).toBeNull();
      expect(notify.cancelAllUserNotifications).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('квота на втором ключе возвращает старые ключи/базы и не удаляет старые данные', async () => {
    localStorage.setItem('he_profile_v2', 'old-profile');
    localStorage.setItem('he_old_diary', '[1]');
    state.db[HOME_SPACE_ID] = { diary: [{ id: 'old' }] };
    state.photoDb[HOME_SPACE_ID] = [{ date: '2026-01-01', photos: ['old-photo'] }];
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'he_note') throw new Error('QuotaExceededError: storage full');
      origSet(k, v);
    });
    try {
      const res = await importBackup(
        baseBackup({
          localStorage: {
            he_profile_v2: 'new-profile',
            he_note: 'new-note',
          },
          spaceStores: { [HOME_SPACE_ID]: { diary: [{ id: 'new' }] } },
          photoStores: { [HOME_SPACE_ID]: [{ date: '2026-02-02', photos: ['new-photo'] }] },
        }),
      );

      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.failedKeys).toEqual(['he_note']);
      expect(res.keysWritten).toBe(0);
      expect(localStorage.getItem('he_profile_v2')).toBe('old-profile');
      expect(localStorage.getItem('he_old_diary')).toBe('[1]');
      expect(localStorage.getItem('he_note')).toBeNull();
      expect(state.db[HOME_SPACE_ID]).toEqual({ diary: [{ id: 'old' }] });
      expect(state.photoDb[HOME_SPACE_ID]).toEqual([{ date: '2026-01-01', photos: ['old-photo'] }]);
      expect(state.storesWritten).toEqual([]);
      expect(state.deletedSpaces).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('битый spaceStores отклоняется до удаления старых ключей/баз/фото', async () => {
    localStorage.setItem('he_profile_v2', 'old-profile');
    localStorage.setItem('he_old_diary', '[1]');
    state.db[HOME_SPACE_ID] = { diary: [{ id: 'old' }] };
    state.photoDb[HOME_SPACE_ID] = [{ date: '2026-01-01', photos: ['old-photo'] }];

    for (const malformed of [
      { [HOME_SPACE_ID]: { diary: 'not-array' } },
      { [HOME_SPACE_ID]: 'not-object' },
      { [HOME_SPACE_ID]: [] },
      [{ diary: [] }],
    ] as unknown[]) {
      const backup = baseBackup({
        spaceStores: malformed as any,
        localStorage: { he_profile_v2: 'new-profile', he_note: 'new' },
      });
      const res = await importBackup(backup);
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.errors.join(' ')).toMatch(/повреждён/i);
      expect(localStorage.getItem('he_profile_v2')).toBe('old-profile');
      expect(localStorage.getItem('he_old_diary')).toBe('[1]');
      expect(localStorage.getItem('he_note')).toBeNull();
      expect(state.db[HOME_SPACE_ID]).toEqual({ diary: [{ id: 'old' }] });
      expect(state.photoDb[HOME_SPACE_ID]).toEqual([{ date: '2026-01-01', photos: ['old-photo'] }]);
      expect(state.storesWritten).toEqual([]);
      expect(state.photoDeleteCalls).toEqual([]);
    }
  });

  it('сбой записи фото после ключей и базы откатывает всё восстановление', async () => {
    localStorage.setItem('he_profile_v2', 'old-profile');
    localStorage.setItem('he_old_diary', '[1]');
    state.db[HOME_SPACE_ID] = { diary: [{ id: 'old' }] };
    state.photoDb[HOME_SPACE_ID] = [{ date: '2026-01-01', photos: ['old-photo'] }];
    state.failPhotoDate = '2026-02-02';

    const res = await importBackup(
      baseBackup({
        localStorage: { he_profile_v2: 'new-profile', he_extra: 'new-extra' },
        spaceStores: { [HOME_SPACE_ID]: { diary: [{ id: 'new' }] } },
        photoStores: { [HOME_SPACE_ID]: [{ date: '2026-02-02', photos: ['new-photo'] }] },
      }),
    );

    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(true);
    expect(res.failedPhotos).toEqual(['home/2026-02-02']);
    expect(res.keysWritten).toBe(0);
    expect(res.photosWritten).toBe(0);
    expect(localStorage.getItem('he_profile_v2')).toBe('old-profile');
    expect(localStorage.getItem('he_extra')).toBeNull();
    expect(localStorage.getItem('he_old_diary')).toBe('[1]');
    expect(state.db[HOME_SPACE_ID]).toEqual({ diary: [{ id: 'old' }] });
    expect(state.photoDb[HOME_SPACE_ID]).toEqual([{ date: '2026-01-01', photos: ['old-photo'] }]);
    expect(notify.cancelAllUserNotifications).not.toHaveBeenCalled();
  });

  it('старые служебные ключи устройства из копии не перетирают локальные значения', async () => {
    const localOnly: Record<string, string> = {
      he_session_v2: 'local-session',
      he_crypto_key: 'local-crypto',
      he_webauthn_cred_v1: 'local-cred',
      he_biometry_enabled: '1',
      he_biometry_lock: '1',
      he_coach_lock: 'local-pin-hash',
      he_coach_space_tokens: '{"version":1,"items":[]}',
      he_sync_tg_token_v1: 'tk_local',
      he_sync_meta_v1: '{"local":1}',
      he_sync_meta_idb_v1: '{"local":2}',
      he_device_id_v1: 'local-device',
      he_note_media_key_v1: 'local-media-key',
    };
    for (const [k, v] of Object.entries(localOnly)) localStorage.setItem(k, v);
    const fromBackup: Record<string, string> = { he_profile_v2: 'new-profile' };
    for (const k of Object.keys(localOnly)) fromBackup[k] = 'backup-value';

    const res = await importBackup(baseBackup({ localStorage: fromBackup }));

    expect(res.ok).toBe(true);
    expect(localStorage.getItem('he_profile_v2')).toBe('new-profile');
    for (const [k, v] of Object.entries(localOnly)) {
      expect(localStorage.getItem(k), k).toBe(v);
    }
  });

  it('сборка копии не выносит ключи входа, биометрии, PIN, синка и устройства', async () => {
    localStorage.setItem('he_profile_v2', '{"name":"Локальный"}');
    localStorage.setItem('he_draft_x', 'draft');
    const secrets = [
      'he_session_v2',
      'he_crypto_key',
      'he_webauthn_cred_v1',
      'he_biometry_enabled',
      'he_biometry_lock',
      'he_coach_lock',
      'he_coach_space_tokens',
      'he_sync_tg_token_v1',
      'he_sync_meta_v1',
      'he_sync_meta_idb_v1',
      'he_device_id_v1',
      'he_note_media_key_v1',
    ];
    for (const k of secrets) localStorage.setItem(k, 'secret-' + k);

    const b = await collectBackup();

    expect(b.localStorage.he_profile_v2).toBe('{"name":"Локальный"}');
    expect(b.localStorage).not.toHaveProperty('he_draft_x');
    for (const k of secrets) expect(b.localStorage, k).not.toHaveProperty(k);
  });

  it('удалённые восстановлением пространства атлетов просят облачную очистку', async () => {
    const a1 = athleteSpaceId('a1');
    localStorage.setItem(
      DATA_SPACE_KEY,
      serializeRegistry(upsertSpace(emptyRegistry(), { id: a1, athleteId: 'a1', label: 'Иван' }).registry),
    );
    const purged: string[][] = [];
    setSpacePurgeHandler((ids) => {
      purged.push([...ids]);
    });

    const res = await importBackup(
      baseBackup({
        spaceStores: { [HOME_SPACE_ID]: { diary: [] } },
        localStorage: { he_profile_v2: '{"name":"Новый"}' },
      }),
    );

    expect(res.ok).toBe(true);
    expect(purged.flat()).toContain(a1);
  });
});
