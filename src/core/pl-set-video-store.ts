/**
 * pl-set-video-store.ts — IndexedDB-хранилище видео подходов (Windows desktop).
 *
 * Зачем: на desktop ролик пишется через getUserMedia + MediaRecorder, а
 * blob-URL живёт только до перезагрузки страницы — после перезапуска
 * `he_pl_set_video` хранил бы мёртвую ссылку. Поэтому байты кладём в
 * IndexedDB (`he_pl_set_video_db`, object store `videos`), а в localStorage
 * остаётся короткая стабильная ссылка `idb:set-video/<id>`.
 *
 * Ограничения и честность:
 *  • одна запись ≤ PL_SET_VIDEO_MAX_BYTES (200 МБ) — больше отклоняется явной
 *    ошибкой, вызывающий сам решает, откатиться на blob-URL;
 *  • Blob кладётся как есть (не base64) — нет +33 % объёма и мегабайтных строк;
 *  • осиротевшие записи (не из `he_pl_set_video`) убирает pruneSetVideoBlobs;
 *  • в тестах/среде без IndexedDB — in-memory Map, как в note-media-store.
 */

export const PL_SET_VIDEO_DB_NAME = 'he_pl_set_video_db';
export const PL_SET_VIDEO_STORE_NAME = 'videos';
export const PL_SET_VIDEO_URI_PREFIX = 'idb:set-video/';
/** Предельный размер одного ролика: 200 МБ. */
export const PL_SET_VIDEO_MAX_BYTES = 200 * 1024 * 1024;
const DB_VERSION = 1;
const MAX_URI_CHARS = 2048;
const ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

export interface SetVideoBlobMeta {
  /** MIME ролика; если пусто — берётся из Blob.type или video/webm. */
  mime?: string;
  /** Необязательная метка слота (`дата|упражнение|подход`). */
  slot?: string;
  /** Момент создания (UTC-мс) — для pruneSetVideoBlobs по возрасту. */
  createdAt?: number;
}

export interface SetVideoBlobRecord {
  id: string;
  blob: Blob;
  mime: string;
  size: number;
  createdAt: number;
  slot?: string;
}

export interface SavedSetVideoBlob {
  id: string;
  /** Стабильная ссылка для localStorage: `idb:set-video/<id>`. */
  uri: string;
}

const isTestEnv = () =>
  (typeof process !== 'undefined' && process.env?.VITEST === 'true') ||
  typeof indexedDB === 'undefined' ||
  typeof window === 'undefined';

/** In-memory fallback: тесты и среды без IndexedDB. */
const memory = new Map<string, SetVideoBlobRecord>();

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(PL_SET_VIDEO_DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(PL_SET_VIDEO_STORE_NAME)) {
        db.createObjectStore(PL_SET_VIDEO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise = promise;
  promise.catch(() => {
    dbPromise = null; // неудачное открытие не запоминаем навсегда
  });
  return promise;
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* fallback ниже */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function uriForId(id: string): string {
  return `${PL_SET_VIDEO_URI_PREFIX}${id}`;
}

/** id из ссылки `idb:set-video/<id>` или из «голого» id. null — мусор. */
function parseId(idOrUri: unknown): string | null {
  if (typeof idOrUri !== 'string') return null;
  const clean = idOrUri.trim();
  if (!clean || clean.length > MAX_URI_CHARS) return null;
  const id = clean.startsWith(PL_SET_VIDEO_URI_PREFIX) ? clean.slice(PL_SET_VIDEO_URI_PREFIX.length) : clean;
  if (!ID_RE.test(id) || id.includes('..')) return null;
  return id;
}

/** Стабильная ли это ссылка на видео в IndexedDB (`idb:set-video/<id>`). */
export function isSetVideoUri(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const clean = value.trim();
  if (!clean.startsWith(PL_SET_VIDEO_URI_PREFIX) || clean.length > MAX_URI_CHARS) return false;
  return parseId(clean) !== null;
}

function blobFromRecord(record: SetVideoBlobRecord | null | undefined): Blob | null {
  if (!record || !record.blob || typeof record.blob !== 'object') return null;
  const blob = record.blob;
  if (record.mime && !blob.type) {
    try {
      return new Blob([blob], { type: record.mime });
    } catch {
      return blob;
    }
  }
  return blob;
}

/** Сохранить Blob видео. Бросает явную ошибку при пустом/слишком большом файле или сбое записи. */
export async function saveSetVideoBlob(blob: Blob, meta: SetVideoBlobMeta = {}): Promise<SavedSetVideoBlob> {
  if (
    !blob ||
    typeof blob !== 'object' ||
    typeof blob.size !== 'number' ||
    !Number.isFinite(blob.size) ||
    blob.size <= 0
  ) {
    throw new Error('Видео пустое или некорректное — не сохранено.');
  }
  if (blob.size > PL_SET_VIDEO_MAX_BYTES) {
    const limitMb = Math.round(PL_SET_VIDEO_MAX_BYTES / (1024 * 1024));
    throw new Error(`Видео больше лимита ${limitMb} МБ — не сохранено на устройстве.`);
  }
  if (typeof Blob !== 'undefined' && !(blob instanceof Blob)) {
    throw new Error('Ожидался Blob видео — не сохранено.');
  }
  const id = newId();
  const mime = String(meta?.mime || blob.type || 'video/webm').trim() || 'video/webm';
  const createdAt =
    typeof meta?.createdAt === 'number' && Number.isFinite(meta.createdAt) ? meta.createdAt : Date.now();
  const slot = typeof meta?.slot === 'string' && meta.slot.trim() ? meta.slot.trim().slice(0, 200) : undefined;
  const record: SetVideoBlobRecord = { id, blob, mime, size: blob.size, createdAt, ...(slot ? { slot } : {}) };
  if (isTestEnv()) {
    memory.set(id, record);
    return { id, uri: uriForId(id) };
  }
  try {
    const db = await openDB();
    const ok = await new Promise<boolean>((resolve) => {
      const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readwrite');
      tx.objectStore(PL_SET_VIDEO_STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
    if (!ok) throw new Error('Не удалось записать видео в память приложения.');
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Не удалось')) throw err;
    throw new Error('Не удалось записать видео в память приложения.');
  }
  return { id, uri: uriForId(id) };
}

async function readRecord(id: string): Promise<SetVideoBlobRecord | null> {
  if (isTestEnv()) return memory.get(id) ?? null;
  try {
    const db = await openDB();
    return await new Promise<SetVideoBlobRecord | null>((resolve) => {
      const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readonly');
      const req = tx.objectStore(PL_SET_VIDEO_STORE_NAME).get(id);
      req.onsuccess = () => {
        const row = req.result;
        resolve(row && typeof row === 'object' ? (row as SetVideoBlobRecord) : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** Blob видео по ссылке `idb:set-video/<id>` или по id. null — файла нет/не читается. */
export async function getSetVideoBlob(idOrUri: string): Promise<Blob | null> {
  const id = parseId(idOrUri);
  if (!id) return null;
  return blobFromRecord(await readRecord(id));
}

/** Удалить запись видео. true — запись существовала и удалена. */
export async function deleteSetVideoBlob(idOrUri: string): Promise<boolean> {
  const id = parseId(idOrUri);
  if (!id) return false;
  if (isTestEnv()) return memory.delete(id);
  try {
    const existing = await readRecord(id);
    if (!existing) return false;
    const db = await openDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readwrite');
      tx.objectStore(PL_SET_VIDEO_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  }
}

async function listRecords(): Promise<SetVideoBlobRecord[] | null> {
  if (isTestEnv()) return [...memory.values()];
  try {
    const db = await openDB();
    return await new Promise<SetVideoBlobRecord[] | null>((resolve) => {
      const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readonly');
      const req = tx.objectStore(PL_SET_VIDEO_STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        resolve(rows.filter((r): r is SetVideoBlobRecord => !!r && typeof r === 'object' && typeof r.id === 'string'));
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Удалить осиротевшие записи, на которые не ссылается `he_pl_set_video`.
 * `keepUris` — URI (или id) живых ссылок; `maxAgeMs` — не трогать сирот
 * моложе указанного возраста (по умолчанию 0: удалить всех сирот).
 * Возвращает число удалённых записей.
 */
export async function pruneSetVideoBlobs(opts: {
  keepUris: Iterable<string>;
  maxAgeMs?: number;
  now?: number;
}): Promise<number> {
  const keepIds = new Set<string>();
  try {
    for (const ref of opts?.keepUris ?? []) {
      const id = parseId(ref);
      if (id) keepIds.add(id);
    }
  } catch {
    /* некорректный iterable — считаем, что живых ссылок нет */
  }
  const now = typeof opts?.now === 'number' && Number.isFinite(opts.now) ? opts.now : Date.now();
  const maxAgeMs =
    typeof opts?.maxAgeMs === 'number' && Number.isFinite(opts.maxAgeMs) && opts.maxAgeMs > 0 ? opts.maxAgeMs : 0;
  const all = await listRecords();
  if (!all || !all.length) return 0;
  let removed = 0;
  for (const rec of all) {
    if (keepIds.has(rec.id)) continue;
    const createdAt = typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) ? rec.createdAt : 0;
    if (maxAgeMs > 0 && now - createdAt < maxAgeMs) continue;
    if (await deleteSetVideoBlob(rec.id)) removed++;
  }
  return removed;
}

/** Только для тестов: чистое состояние между кейсами. */
export function __resetPlSetVideoStoreForTests(): void {
  memory.clear();
  dbPromise = null;
}
