/**
 * photo-store.test.ts — фото прогресса студии восстановления: memory-фолбэк
 * в тестах, миграция легаси `he_body_photos_v1`, localStorage-фолбэк при
 * недоступном IndexedDB, удаление одного фото по id и лимит 60.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STUDIO_PHOTO_LEGACY_KEY,
  STUDIO_PHOTO_MAX_COUNT,
  _resetStudioPhotosForTests,
  _setStudioPhotoStorageModeForTests,
  addStudioPhoto,
  clearAllStudioPhotos,
  closeStudioPhotoDb,
  deleteStudioPhoto,
  listStudioPhotosSnapshot,
  loadStudioPhotos,
  saveStudioPhotosSnapshot,
  studioPhotoDbNameFor,
  studioPhotosMemoryStore,
} from '../photo-store';
import {
  _resetDataSpaceCache,
  athleteSpaceId,
  currentSpaceId,
  emptyRegistry,
  setActiveSpace,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../core/data-space';

beforeEach(() => {
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  localStorage.clear();
});

afterEach(() => {
  _resetStudioPhotosForTests();
  _resetDataSpaceCache();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('photo-store — имя базы по пространствам', () => {
  it('home — прежнее имя без суффикса, атлет — со своим id', () => {
    expect(studioPhotoDbNameFor('home')).toBe('he_studio_photos_db');
    expect(studioPhotoDbNameFor('')).toBe('he_studio_photos_db');
    const sid = athleteSpaceId('a1');
    expect(studioPhotoDbNameFor(sid)).toBe(`he_studio_photos_db__${sid}`);
    expect(studioPhotoDbNameFor(sid)).not.toBe(studioPhotoDbNameFor('home'));
  });
});

describe('photo-store — добавление, чтение и лимит', () => {
  it('add → load: фото сохраняется с id и читается в порядке добавления', async () => {
    const first = await addStudioPhoto({
      date: '2026-12-20',
      label: 'front.jpg',
      src: 'data:image/jpeg;base64,AAAA',
    });
    expect(first.ok).toBe(true);
    expect(first.photos).toHaveLength(1);
    expect(typeof first.photos[0].id).toBe('string');
    expect(first.photos[0].id.length).toBeGreaterThan(0);
    expect(first.photos[0].label).toBe('front.jpg');

    const second = await addStudioPhoto({ date: '2026-12-21', label: 'side.jpg' });
    expect(second.ok).toBe(true);
    expect(second.photos.map((p) => p.date)).toEqual(['2026-12-20', '2026-12-21']);
    expect(await loadStudioPhotos()).toEqual(second.photos);
    // Новые фото в IDB-хранилище не дублируются в localStorage.
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });

  it('некорректная запись (без даты) отклоняется, прежний список возвращается', async () => {
    await addStudioPhoto({ id: 'keep', date: '2026-12-20', label: 'ok.jpg' });
    const res = await addStudioPhoto({ date: '' });
    expect(res.ok).toBe(false);
    expect(res.photos.map((p) => p.id)).toEqual(['keep']);
    expect((await loadStudioPhotos()).map((p) => p.id)).toEqual(['keep']);
  });

  it('лимит — 60 последних фото', async () => {
    for (let i = 0; i < 65; i += 1) {
      const res = await addStudioPhoto({ id: `p-${i}`, date: '2026-12-20', label: `p${i}` });
      expect(res.ok).toBe(true);
    }
    const loaded = await loadStudioPhotos();
    expect(loaded).toHaveLength(STUDIO_PHOTO_MAX_COUNT);
    expect(loaded[0].id).toBe('p-5');
    expect(loaded[loaded.length - 1].id).toBe('p-64');
  });

  it('IDB-путь на mock IndexedDB: миграция, add/load/delete идут через запросы к базе', async () => {
    _setStudioPhotoStorageModeForTests('idb');
    localStorage.setItem(STUDIO_PHOTO_LEGACY_KEY, JSON.stringify([{ date: '2026-12-01', label: 'legacy.jpg' }]));

    const migrated = await loadStudioPhotos();
    expect(migrated).toHaveLength(1);
    expect(migrated[0].id).toBeTruthy();
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
    expect(studioPhotosMemoryStore.size).toBe(0);

    const added = await addStudioPhoto({
      id: 'idb-1',
      date: '2026-12-02',
      label: 'new.jpg',
      src: 'data:image/png;base64,AAAA',
    });
    expect(added.ok).toBe(true);
    expect(added.photos.map((p) => p.id)).toEqual([migrated[0].id, 'idb-1']);
    expect(await loadStudioPhotos()).toEqual(added.photos);

    const deleted = await deleteStudioPhoto('idb-1', 1, added.photos);
    expect(deleted.ok).toBe(true);
    expect(deleted.photos.map((p) => p.id)).toEqual([migrated[0].id]);
    expect((await loadStudioPhotos()).map((p) => p.id)).toEqual([migrated[0].id]);
  });

  it('закрытие соединения, которого нет, не падает', async () => {
    await expect(closeStudioPhotoDb()).resolves.toBeUndefined();
    await expect(closeStudioPhotoDb('asp_none')).resolves.toBeUndefined();
  });
});

describe('photo-store — миграция легаси he_body_photos_v1', () => {
  it('переносит валидные записи, выдаёт id и удаляет ключ только после записи', async () => {
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([
        { date: '2026-12-01', label: 'old-1.jpg' },
        null,
        { date: 123 },
        { id: 'legacy-id-2', date: '2026-12-02', src: 'data:image/png;base64,BBBB' },
        'bad',
      ]),
    );

    const migrated = await loadStudioPhotos();
    expect(migrated).toHaveLength(2);
    expect(migrated.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(migrated.every((p) => typeof p.id === 'string' && p.id.length > 0)).toBe(true);
    expect(new Set(migrated.map((p) => p.id)).size).toBe(2);
    expect(migrated[1].id).toBe('legacy-id-2');
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
    expect(studioPhotosMemoryStore.get(currentSpaceId())).toHaveLength(2);

    // Повторное чтение отдаёт те же id — миграция одноразовая.
    expect(await loadStudioPhotos()).toEqual(migrated);
  });

  it('режет легаси-массив до 60 последних записей', async () => {
    const legacy = Array.from({ length: 65 }, (_, i) => ({
      date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
      label: `p${i}`,
    }));
    localStorage.setItem(STUDIO_PHOTO_LEGACY_KEY, JSON.stringify(legacy));

    const migrated = await loadStudioPhotos();
    expect(migrated).toHaveLength(STUDIO_PHOTO_MAX_COUNT);
    expect(migrated[0].label).toBe('p5');
    expect(migrated[migrated.length - 1].label).toBe('p64');
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });

  it('фото в базе и легаси объединяются: легаси старее, текущие новее, ключ убирается', async () => {
    await addStudioPhoto({ id: 'idb-1', date: '2026-12-10', label: 'idb.jpg' });
    const before = await loadStudioPhotos();
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([{ id: 'legacy-1', date: '2026-01-01', label: 'legacy.jpg' }]),
    );

    const after = await loadStudioPhotos();
    expect(after.map((p) => p.id)).toEqual(['legacy-1', 'idb-1']);
    expect(after.map((p) => p.label)).toEqual(['legacy.jpg', 'idb.jpg']);
    expect(before.map((p) => p.id)).toEqual(['idb-1']);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
    // Объединённый список записан в базу и переживает повторное чтение.
    expect(await loadStudioPhotos()).toEqual(after);
  });

  it('дубли легаси и текущих фото (по id или date+label+src) не размножаются', async () => {
    await addStudioPhoto({
      id: 'same-id',
      date: '2026-12-10',
      label: 'new.jpg',
      src: 'data:image/png;base64,AAAA',
    });
    await addStudioPhoto({ date: '2026-12-11', label: 'content.jpg', src: 'data:image/png;base64,BBBB' });
    const current = await loadStudioPhotos();
    expect(current).toHaveLength(2);
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([
        // тот же id, но старые данные — должен победить текущий
        { id: 'same-id', date: '2026-01-01', label: 'old-by-id.jpg' },
        // тот же контент без id — дубль по date+label+src
        { date: '2026-12-11', label: 'content.jpg', src: 'data:image/png;base64,BBBB' },
        { date: '2026-01-02', label: 'unique-legacy.jpg' },
      ]),
    );

    const merged = await loadStudioPhotos();
    expect(merged.map((p) => p.label)).toEqual(['unique-legacy.jpg', 'new.jpg', 'content.jpg']);
    expect(merged.filter((p) => p.id === 'same-id')).toHaveLength(1);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });

  it('если запись объединённого списка не удалась — легаси-ключ остаётся', async () => {
    await addStudioPhoto({ id: 'idb-1', date: '2026-12-10', label: 'idb.jpg' });
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([{ id: 'legacy-1', date: '2026-01-01', label: 'legacy.jpg' }]),
    );
    const setSpy = vi.spyOn(studioPhotosMemoryStore, 'set').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const loaded = await loadStudioPhotos();
      expect(loaded.map((p) => p.label)).toEqual(['legacy.jpg', 'idb.jpg']);
      // Ключ не удалён: следующая загрузка повторит миграцию.
      expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).not.toBeNull();
    } finally {
      setSpy.mockRestore();
    }

    const retried = await loadStudioPhotos();
    expect(retried.map((p) => p.id)).toEqual(['legacy-1', 'idb-1']);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });

  it('легаси без валидных записей убирается, фото не ломаются', async () => {
    await addStudioPhoto({ id: 'keep', date: '2026-12-10', label: 'keep.jpg' });
    localStorage.setItem(STUDIO_PHOTO_LEGACY_KEY, JSON.stringify([{ date: '' }, { nope: true }, 42]));

    const list = await loadStudioPhotos();
    expect(list.map((p) => p.id)).toEqual(['keep']);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });

  it('битый JSON легаси не удаляется молча', async () => {
    localStorage.setItem(STUDIO_PHOTO_LEGACY_KEY, '{not-json');
    expect(await loadStudioPhotos()).toEqual([]);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBe('{not-json');
  });
});

describe('photo-store — очередь мутаций и снимки для бэкапа', () => {
  it('два параллельных add не теряют обновления', async () => {
    const [first, second] = await Promise.all([
      addStudioPhoto({ id: 'c1', date: '2026-12-20', label: 'first.jpg' }),
      addStudioPhoto({ id: 'c2', date: '2026-12-20', label: 'second.jpg' }),
    ]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const loaded = await loadStudioPhotos();
    expect(loaded.map((p) => p.id)).toEqual(['c1', 'c2']);
  });

  it('параллельные add и delete выполняются последовательно', async () => {
    await addStudioPhoto({ id: 'a', date: '2026-12-20', label: 'a.jpg' });
    const [added, deleted] = await Promise.all([
      addStudioPhoto({ id: 'b', date: '2026-12-21', label: 'b.jpg' }),
      deleteStudioPhoto('a'),
    ]);
    expect(added.ok).toBe(true);
    expect(deleted.ok).toBe(true);
    const loaded = await loadStudioPhotos();
    expect(loaded.map((p) => p.id)).toEqual(['b']);
  });

  it('снимок читает и заменяет фото явного пространства, clearAll очищает', async () => {
    const sid = athleteSpaceId('a1');
    await addStudioPhoto({ id: 'home-1', date: '2026-12-20', label: 'home.jpg' });
    await addStudioPhoto({ id: 'home-2', date: '2026-12-21', label: 'home2.jpg' });
    const snapshot = await listStudioPhotosSnapshot('home');
    expect(snapshot?.map((p) => p.id)).toEqual(['home-1', 'home-2']);

    await saveStudioPhotosSnapshot(sid, [
      { id: 'ath-1', date: '2026-12-22', label: 'ath.jpg', src: 'data:image/png;base64,AAAA' },
    ]);
    expect((await listStudioPhotosSnapshot(sid))?.map((p) => p.id)).toEqual(['ath-1']);
    // Домашние фото не задеты записью в пространство атлета.
    expect((await listStudioPhotosSnapshot('home'))?.map((p) => p.id)).toEqual(['home-1', 'home-2']);

    await clearAllStudioPhotos('home');
    expect(await listStudioPhotosSnapshot('home')).toEqual([]);
    expect((await listStudioPhotosSnapshot(sid))?.map((p) => p.id)).toEqual(['ath-1']);
  });

  it('снимок и clearAll работают в local-фолбэке', async () => {
    _setStudioPhotoStorageModeForTests('local');
    await saveStudioPhotosSnapshot('home', [{ id: 'l1', date: '2026-12-20', label: 'l.jpg' }]);
    expect((await listStudioPhotosSnapshot('home'))?.map((p) => p.id)).toEqual(['l1']);
    await clearAllStudioPhotos('home');
    expect(await listStudioPhotosSnapshot('home')).toEqual([]);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
  });
});

describe('photo-store — удаление конкретного фото', () => {
  it('удаление по id убирает только это фото, а не все за ту же дату', async () => {
    await addStudioPhoto({ id: 'a', date: '2026-12-20', label: 'a.jpg', src: 'data:image/png;base64,AAAA' });
    const both = await addStudioPhoto({
      id: 'b',
      date: '2026-12-20',
      label: 'b.jpg',
      src: 'data:image/png;base64,BBBB',
    });
    expect(both.photos).toHaveLength(2);

    const res = await deleteStudioPhoto('a', 0, both.photos);
    expect(res.ok).toBe(true);
    expect(res.photos).toHaveLength(1);
    expect(res.photos[0].id).toBe('b');
    expect(res.photos[0].label).toBe('b.jpg');
    expect(await loadStudioPhotos()).toEqual(res.photos);
  });

  it('неизвестный id — ok:false и прежний список', async () => {
    await addStudioPhoto({ id: 'a', date: '2026-12-20', label: 'a.jpg' });
    const res = await deleteStudioPhoto('missing-id');
    expect(res.ok).toBe(false);
    expect(res.photos.map((p) => p.id)).toEqual(['a']);
    expect((await loadStudioPhotos()).map((p) => p.id)).toEqual(['a']);
  });
});

describe('photo-store — localStorage-фолбэк (IndexedDB недоступен)', () => {
  it('режим local: add/load/delete работают через he_body_photos_v1, память не используется', async () => {
    _setStudioPhotoStorageModeForTests('local');

    const added = await addStudioPhoto({ id: 'loc-1', date: '2026-12-20', label: 'loc.jpg' });
    expect(added.ok).toBe(true);
    expect(added.photos.map((p) => p.id)).toEqual(['loc-1']);
    expect(studioPhotosMemoryStore.size).toBe(0);
    const raw = JSON.parse(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY) || '[]');
    expect(raw).toHaveLength(1);
    expect(raw[0].id).toBe('loc-1');

    expect(await loadStudioPhotos()).toEqual(added.photos);

    const deleted = await deleteStudioPhoto('loc-1', 0, added.photos);
    expect(deleted.ok).toBe(true);
    expect(deleted.photos).toEqual([]);
    expect(JSON.parse(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY) || '[]')).toEqual([]);
  });

  it('отсутствие global indexedDB включает localStorage-фолбэк', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const res = await addStudioPhoto({ id: 'no-idb', date: '2026-12-20', label: 'x.jpg' });
    expect(res.ok).toBe(true);
    expect(studioPhotosMemoryStore.size).toBe(0);
    const raw = JSON.parse(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY) || '[]');
    expect(raw[0].id).toBe('no-idb');
    expect((await loadStudioPhotos()).map((p) => p.id)).toEqual(['no-idb']);
  });

  it('легаси-записи без id в фолбэке удаляются по индексу/дате из списка UI', async () => {
    _setStudioPhotoStorageModeForTests('local');
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([
        { date: '2026-12-20', label: 'a.jpg' },
        { date: '2026-12-20', label: 'b.jpg' },
      ]),
    );

    const shown = await loadStudioPhotos();
    expect(shown).toHaveLength(2);
    expect(shown.every((p) => typeof p.id === 'string' && p.id.length > 0)).toBe(true);

    const res = await deleteStudioPhoto(shown[0].id, 0, shown);
    expect(res.ok).toBe(true);
    expect(res.photos).toHaveLength(1);
    expect(res.photos[0].label).toBe('b.jpg');
    const stored = JSON.parse(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].label).toBe('b.jpg');
  });

  it('переполнение localStorage: add возвращает ok:false и не бросает', async () => {
    _setStudioPhotoStorageModeForTests('local');
    await addStudioPhoto({ id: 'keep', date: '2026-12-20', label: 'keep.jpg' });
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const res = await addStudioPhoto({ id: 'new', date: '2026-12-21', label: 'new.jpg' });
    expect(res.ok).toBe(false);
    expect(res.photos.map((p) => p.id)).toEqual(['keep']);
  });
});

describe('photo-store — изоляция пространств', () => {
  it('фото атлета хранятся отдельно от домашних', async () => {
    await addStudioPhoto({ id: 'home-1', date: '2026-12-20', label: 'home.jpg' });

    const sid = athleteSpaceId('a1');
    let reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет' }).registry;
    reg = setActiveSpace(reg, sid);
    writeRegistryToStorage(reg);
    _resetDataSpaceCache();
    expect(currentSpaceId()).toBe(sid);

    expect(await loadStudioPhotos()).toEqual([]);
    const res = await addStudioPhoto({ id: 'ath-1', date: '2026-12-21', label: 'ath.jpg' });
    expect(res.photos.map((p) => p.id)).toEqual(['ath-1']);

    expect(studioPhotosMemoryStore.get('home')?.map((p) => p.id)).toEqual(['home-1']);
    expect(studioPhotosMemoryStore.get(sid)?.map((p) => p.id)).toEqual(['ath-1']);
  });
});
