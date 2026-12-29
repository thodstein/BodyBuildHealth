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
  __resetPlSetVideoStoreForTests,
  deleteSetVideoBlob,
  getSetVideoBlob,
  isSetVideoUri,
  pruneSetVideoBlobs,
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

describe('pl-set-video-store: ветка IndexedDB (мок из setup.ts)', () => {
  beforeEach(() => {
    __resetPlSetVideoStoreForTests();
    vi.stubEnv('VITEST', '0');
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
});
