/**
 * report-photo-store.test.ts — фото прогресса отчёта в IndexedDB-контракте:
 * memory-фолбэк в тестах, валидация/лимит 4, read-back-ошибка при молчаливой
 * потере, снимок/восстановление, одноразовая миграция легаси he_progress_photos,
 * честное поведение без IndexedDB (production-режим 'no-idb').
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  _setReportPhotoWriteModeForTests,
  clearAllReportPhotos,
  clearReportPhotos,
  getReportPhotosSnapshot,
  isReportPhotoMemoryBackend,
  loadReportPhotosWithMigration,
  readReportPhotos,
  reportPhotoDbNameFor,
  reportPhotosMemoryStore,
  restoreReportPhotos,
  saveReportPhotos,
  saveReportPhotosFor,
} from '../report-photo-store';
import { currentSpaceId } from '../../core/data-space';

const photo = (n: number) => ({
  date: '2026-12-20',
  dataUrl: `data:image/jpeg;base64,${btoa(`photo-${n}`)}`,
  angle: 'front' as const,
});

beforeEach(() => {
  localStorage.clear();
  reportPhotosMemoryStore.clear();
  _setReportPhotoWriteModeForTests('ok');
});

afterEach(() => {
  _setReportPhotoWriteModeForTests('ok');
  reportPhotosMemoryStore.clear();
  localStorage.clear();
});

describe('report-photo-store', () => {
  it('имя базы пространства: home без суффикса, атлет — со своим id', () => {
    expect(reportPhotoDbNameFor('home')).toBe('he_report_photos_db');
    expect(reportPhotoDbNameFor('asp_a_1')).toBe('he_report_photos_db__asp_a_1');
  });

  it('save/read/clear с read-back; валидные фото сохраняются по порядку', async () => {
    await saveReportPhotos([photo(1), photo(2)]);
    expect(await readReportPhotos()).toHaveLength(2);
    expect((await readReportPhotos())[0].dataUrl).toContain(btoa('photo-1'));
    expect(localStorage.getItem('he_progress_photos')).toBeNull();

    await clearReportPhotos();
    expect(await readReportPhotos()).toEqual([]);
  });

  it('фильтрует невалидные записи и режет хвост до 4', async () => {
    await saveReportPhotos([photo(1), photo(2), photo(3), photo(4), photo(5)]);
    const list = await readReportPhotos();
    expect(list).toHaveLength(4);
    expect(list.map((p) => atob(p.dataUrl.split(',')[1]))).toEqual(['photo-2', 'photo-3', 'photo-4', 'photo-5']);
  });

  it('невалидный dataUrl/angle отклоняются', async () => {
    await expect(
      saveReportPhotos([{ date: '2026-12-20', dataUrl: 'javascript:alert(1)', angle: 'front' } as never]),
    ).rejects.toThrow();
    await expect(
      saveReportPhotos([{ date: '2026-12-20', dataUrl: 'data:image/png;base64,AAAA', angle: 'x' } as never]),
    ).rejects.toThrow();
  });

  it('квота/тихий сбой записи: reject, прежние фото не подменяются', async () => {
    await saveReportPhotos([photo(1)]);
    _setReportPhotoWriteModeForTests('throw');
    await expect(saveReportPhotos([photo(2)])).rejects.toThrow();
    expect((await readReportPhotos())[0].dataUrl).toContain(btoa('photo-1'));

    _setReportPhotoWriteModeForTests('silent');
    await expect(saveReportPhotos([photo(3)])).rejects.toThrow();
    expect((await readReportPhotos())[0].dataUrl).toContain(btoa('photo-1'));
  });

  it('снимок для undo и восстановление', async () => {
    await saveReportPhotos([photo(1), photo(2)]);
    const snap = await getReportPhotosSnapshot(currentSpaceId());
    expect(snap?.length).toBe(2);
    await clearReportPhotos();
    await restoreReportPhotos(snap ?? []);
    expect(await readReportPhotos()).toHaveLength(2);
  });

  it('миграция легаси he_progress_photos: переносит в IDB и удаляет только после успеха', async () => {
    localStorage.setItem('he_progress_photos', JSON.stringify([photo(1)]));
    const migrated = await loadReportPhotosWithMigration();
    expect(migrated).toHaveLength(1);
    expect(localStorage.getItem('he_progress_photos')).toBeNull();
    expect(reportPhotosMemoryStore.get(currentSpaceId())?.photos).toHaveLength(1);

    // Если в IDB уже есть фото, легаси-хвост не перетирает их.
    localStorage.setItem('he_progress_photos', JSON.stringify([photo(2)]));
    const kept = await loadReportPhotosWithMigration();
    expect(kept[0].dataUrl).toContain(btoa('photo-1'));
    expect(localStorage.getItem('he_progress_photos')).toBeNull();

    // Битый легаси-ключ убирается, фото не ломаются.
    localStorage.setItem('he_progress_photos', JSON.stringify([{ date: 'x', dataUrl: 'bad' }]));
    const still = await loadReportPhotosWithMigration();
    expect(still).toHaveLength(1);
    expect(localStorage.getItem('he_progress_photos')).toBeNull();
  });

  it('в VITEST по умолчанию (режим ok) включён memory-backend', () => {
    expect(isReportPhotoMemoryBackend()).toBe(true);
  });
});

describe('report-photo-store без IndexedDB (production, режим no-idb)', () => {
  it('память не используется, запись фото отклоняется честной ошибкой', async () => {
    _setReportPhotoWriteModeForTests('no-idb');
    expect(isReportPhotoMemoryBackend()).toBe(false);

    await expect(saveReportPhotos([photo(1)])).rejects.toThrow('Хранилище фото отчётов недоступно: IndexedDB выключен');
    await expect(saveReportPhotosFor(currentSpaceId(), [photo(1)])).rejects.toThrow(/IndexedDB выключен/);
    await expect(restoreReportPhotos([photo(1)])).rejects.toThrow(/IndexedDB выключен/);
    expect(reportPhotosMemoryStore.size).toBe(0);
  });

  it('чтение и снимок отдают [], память не используется', async () => {
    reportPhotosMemoryStore.set(currentSpaceId(), { photos: [photo(9)], updatedAt: 1 });
    _setReportPhotoWriteModeForTests('no-idb');

    expect(isReportPhotoMemoryBackend()).toBe(false);
    expect(await readReportPhotos()).toEqual([]);
    expect(await getReportPhotosSnapshot(currentSpaceId())).toEqual([]);
  });

  it('миграция возвращает легаси-фото и не удаляет ключ, если запись не удалась', async () => {
    const legacy = [photo(1), photo(2)];
    localStorage.setItem('he_progress_photos', JSON.stringify(legacy));
    _setReportPhotoWriteModeForTests('no-idb');

    const migrated = await loadReportPhotosWithMigration();
    expect(migrated.map((p) => p.dataUrl)).toEqual(legacy.map((p) => p.dataUrl));
    expect(reportPhotosMemoryStore.size).toBe(0);

    const raw = localStorage.getItem('he_progress_photos');
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toHaveLength(2);
  });

  it('очистка не бросает и убирает легаси-ключ', async () => {
    _setReportPhotoWriteModeForTests('no-idb');

    localStorage.setItem('he_progress_photos', JSON.stringify([photo(1)]));
    await expect(clearAllReportPhotos(currentSpaceId())).resolves.toBeUndefined();
    expect(localStorage.getItem('he_progress_photos')).toBeNull();

    localStorage.setItem('he_progress_photos', JSON.stringify([photo(1)]));
    await expect(clearReportPhotos()).resolves.toBeUndefined();
    expect(localStorage.getItem('he_progress_photos')).toBeNull();
  });
});
