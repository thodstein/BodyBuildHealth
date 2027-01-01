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
 *  • общий объём хранилища ≤ PL_SET_VIDEO_TOTAL_MAX_BYTES (600 МБ): перед
 *    сохранением самые старые записи (по createdAt) вытесняются, пока новый
 *    ролик не поместится; ролик больше общего лимита отклоняется явной ошибкой;
 *  • Blob кладётся как есть (не base64) — нет +33 % объёма и мегабайтных строк;
 *  • осиротевшие записи (не из `he_pl_set_video`) убирает pruneSetVideoBlobs;
 *  • getSetVideoStorageUsage — занято/лимит для предупреждения в UI;
 *  • listSetVideoBlobs / restoreSetVideoBlob — выгрузка байтов в полную
 *    резервную копию и обратная запись под ТЕМ ЖЕ id (ссылки `idb:set-video/<id>`
 *    в `he_pl_set_video` остаются валидными после восстановления);
 *  • clearAllSetVideoBlobs — полная очистка (сброс данных/восстановление копии);
 *  • в тестах/среде без IndexedDB — in-memory Map, как в note-media-store.
 */

export const PL_SET_VIDEO_DB_NAME = 'he_pl_set_video_db';
export const PL_SET_VIDEO_STORE_NAME = 'videos';
export const PL_SET_VIDEO_URI_PREFIX = 'idb:set-video/';
/** Предельный размер одного ролика: 200 МБ. */
export const PL_SET_VIDEO_MAX_BYTES = 200 * 1024 * 1024;
/** Общий предел хранилища видео подходов: 600 МБ; старые записи вытесняются автоматически. */
export const PL_SET_VIDEO_TOTAL_MAX_BYTES = 600 * 1024 * 1024;
const DB_VERSION = 1;
const MAX_URI_CHARS = 2048;
const ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

export interface SetVideoBlobMeta {
  /** MIME ролика; если пусто — берётся из Blob.type или video/webm. */
  mime?: string;
  /** Необязательная метка слота (`дата|упражнение|подход`). */
  slot?: string;
  /** Момент создания (UTC-мс) — для pruneSetVideoBlobs по возрасту и вытеснения самых старых. */
  createdAt?: number;
  /** Переопределить общий лимит хранилища (байты) — для тестов; по умолчанию PL_SET_VIDEO_TOTAL_MAX_BYTES. */
  maxTotalBytes?: number;
}

export interface SetVideoStorageUsage {
  /** Суммарный объём всех записей, байт. */
  totalBytes: number;
  /** Число записей. */
  count: number;
  /** Общий лимит хранилища, байт (PL_SET_VIDEO_TOTAL_MAX_BYTES). */
  maxBytes: number;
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

/** Запись видео для резервной копии: id, Blob и метаданные (`mime`/`size`/`createdAt`/`slot`). */
export interface SetVideoBlobEntry {
  id: string;
  blob: Blob;
  meta: Record<string, unknown>;
}

const isTestEnv = () =>
  (typeof process !== 'undefined' && process.env?.VITEST === 'true') ||
  typeof indexedDB === 'undefined' ||
  typeof window === 'undefined';

/** In-memory fallback: тесты и среды без IndexedDB. */
const memory = new Map<string, SetVideoBlobRecord>();

let dbPromise: Promise<IDBDatabase> | null = null;
let openDbInstance: IDBDatabase | null = null;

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
    req.onsuccess = () => {
      const db = req.result;
      openDbInstance = db;
      try {
        // Другой контекст просит удалить/обновить БД (например, полный сброс
        // данных) — отпускаем соединение, иначе deleteDatabase блокируется.
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            /* ignore */
          }
          if (openDbInstance === db) openDbInstance = null;
          dbPromise = null;
        };
      } catch {
        /* ignore */
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise = promise;
  promise.catch(() => {
    dbPromise = null; // неудачное открытие не запоминаем навсегда
  });
  return promise;
}

/**
 * Синхронно закрывает открытое соединение и сбрасывает кэш (и memory-fallback).
 * Вызывается перед `indexedDB.deleteDatabase(PL_SET_VIDEO_DB_NAME)` при полном
 * сбросе данных: иначе открытое соединение блокирует удаление БД с видео.
 */
export function closeSetVideoDb(): void {
  try {
    openDbInstance?.close();
  } catch {
    /* соединение уже закрыто */
  }
  openDbInstance = null;
  dbPromise = null;
  memory.clear();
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

/** Размер записи: `size`, а для старых записей без него — из blob.size. */
function recordSize(record: SetVideoBlobRecord): number {
  if (typeof record.size === 'number' && Number.isFinite(record.size) && record.size >= 0) return record.size;
  const blobSize = record.blob && typeof record.blob === 'object' ? (record.blob as Blob).size : NaN;
  return typeof blobSize === 'number' && Number.isFinite(blobSize) && blobSize > 0 ? blobSize : 0;
}

function recordCreatedAt(record: SetVideoBlobRecord): number {
  return typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : 0;
}

function limitMbLabel(bytes: number): string {
  return String(Math.round(bytes / (1024 * 1024)));
}

function errorText(e: unknown): string {
  if (e instanceof Error) return e.message || e.name;
  return String(e ?? 'неизвестная ошибка');
}

function requestErrorText(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

/**
 * Сохранить Blob видео. Бросает явную ошибку при пустом/слишком большом файле
 * или сбое записи. Перед записью вытесняет самые старые записи, если новый
 * ролик не помещается в общий лимит PL_SET_VIDEO_TOTAL_MAX_BYTES.
 */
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
    throw new Error(`Видео больше лимита ${limitMbLabel(PL_SET_VIDEO_MAX_BYTES)} МБ — не сохранено на устройстве.`);
  }
  if (typeof Blob !== 'undefined' && !(blob instanceof Blob)) {
    throw new Error('Ожидался Blob видео — не сохранено.');
  }
  const rawTotalMax = meta?.maxTotalBytes;
  const totalMax =
    typeof rawTotalMax === 'number' && Number.isFinite(rawTotalMax) && rawTotalMax > 0
      ? rawTotalMax
      : PL_SET_VIDEO_TOTAL_MAX_BYTES;
  if (blob.size > totalMax) {
    throw new Error(
      `Хранилище видео заполнено: одно видео больше общего лимита ${limitMbLabel(totalMax)} МБ — не сохранено на устройстве.`,
    );
  }
  const id = newId();
  const mime = String(meta?.mime || blob.type || 'video/webm').trim() || 'video/webm';
  const createdAt =
    typeof meta?.createdAt === 'number' && Number.isFinite(meta.createdAt) ? meta.createdAt : Date.now();
  const slot = typeof meta?.slot === 'string' && meta.slot.trim() ? meta.slot.trim().slice(0, 200) : undefined;
  const record: SetVideoBlobRecord = { id, blob, mime, size: blob.size, createdAt, ...(slot ? { slot } : {}) };
  // Снимок вытесняемых записей до удаления: если запись нового ролика
  // сорвётся (квота/сбой IDB), вернём старые записи обратно, а не потеряем их.
  const evicted: SetVideoBlobRecord[] = [];
  let evictedRestored = false;
  const restoreEvicted = async (): Promise<void> => {
    if (evictedRestored) return;
    evictedRestored = true;
    for (const rec of evicted) {
      try {
        await restoreSetVideoBlob(rec.id, rec.blob, {
          mime: rec.mime,
          size: rec.size,
          createdAt: rec.createdAt,
          ...(rec.slot ? { slot: rec.slot } : {}),
        });
      } catch {
        /* best-effort: восстановление старых записей не должно маскировать исходную ошибку */
      }
    }
  };
  // Общий лимит: вытесняем самые старые записи (по createdAt), пока новый ролик не поместится.
  try {
    const existing = await listRecords();
    if (existing && existing.length) {
      let projected = blob.size;
      for (const rec of existing) {
        if (rec.id !== id) projected += recordSize(rec);
      }
      if (projected > totalMax) {
        const oldestFirst = existing
          .filter((rec) => rec.id !== id)
          .slice()
          .sort((a, b) => recordCreatedAt(a) - recordCreatedAt(b));
        for (const rec of oldestFirst) {
          if (projected <= totalMax) break;
          // Снимок до удаления: id/blob/meta вытесняемой записи для отката.
          const snapshot: SetVideoBlobRecord = { ...rec };
          if (await deleteSetVideoBlob(rec.id)) {
            evicted.push(snapshot);
            projected -= recordSize(rec);
          }
        }
      }
      if (projected > totalMax) {
        await restoreEvicted();
        throw new Error(
          `Хранилище видео заполнено: не удалось освободить место (лимит ${limitMbLabel(totalMax)} МБ) — не сохранено на устройстве.`,
        );
      }
    }
  } catch (err) {
    await restoreEvicted();
    if (err instanceof Error && err.message.startsWith('Хранилище видео заполнено')) throw err;
    /* не удалось прочитать/вытеснить старые — пробуем записать; сбой записи обработается ниже */
  }
  if (isTestEnv()) {
    memory.set(id, record);
    return { id, uri: uriForId(id) };
  }
  try {
    const db = await openDB();
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readwrite');
        tx.objectStore(PL_SET_VIDEO_STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    if (!ok) throw new Error('Не удалось записать видео в память приложения.');
  } catch (err) {
    await restoreEvicted();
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

async function listRecordsResult(): Promise<{ records: SetVideoBlobRecord[]; error: string | null }> {
  if (isTestEnv()) return { records: [...memory.values()], error: null };
  try {
    const db = await openDB();
    return await new Promise<{ records: SetVideoBlobRecord[]; error: string | null }>((resolve) => {
      try {
        const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readonly');
        const req = tx.objectStore(PL_SET_VIDEO_STORE_NAME).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          resolve({
            records: rows.filter(
              (r): r is SetVideoBlobRecord => !!r && typeof r === 'object' && typeof r.id === 'string',
            ),
            error: null,
          });
        };
        req.onerror = () =>
          resolve({ records: [], error: requestErrorText(req.error, 'не удалось прочитать видео подходов') });
        tx.onerror = () =>
          resolve({ records: [], error: requestErrorText(tx.error, 'чтение видео подходов прервано') });
        tx.onabort = () =>
          resolve({ records: [], error: requestErrorText(tx.error, 'чтение видео подходов прервано') });
      } catch (e) {
        resolve({ records: [], error: errorText(e) });
      }
    });
  } catch (e) {
    return { records: [], error: errorText(e) };
  }
}

async function listRecords(): Promise<SetVideoBlobRecord[] | null> {
  const result = await listRecordsResult();
  return result.error ? null : result.records;
}

/**
 * Текущий объём хранилища видео: суммарные байты, число записей и общий лимит.
 * Для старых записей без поля `size` размер считается из `blob.size`.
 */
export async function getSetVideoStorageUsage(): Promise<SetVideoStorageUsage> {
  const all = await listRecords();
  const records = all ?? [];
  let totalBytes = 0;
  for (const rec of records) totalBytes += recordSize(rec);
  return { totalBytes, count: records.length, maxBytes: PL_SET_VIDEO_TOTAL_MAX_BYTES };
}

function entryFromRecord(rec: SetVideoBlobRecord): SetVideoBlobEntry | null {
  const id = parseId(rec?.id);
  if (!id) return null;
  const blob = blobFromRecord(rec);
  if (!blob || typeof blob.size !== 'number' || !Number.isFinite(blob.size) || blob.size <= 0) return null;
  const meta: Record<string, unknown> = {
    mime: rec.mime || blob.type || 'video/webm',
    size: Math.round(blob.size),
  };
  const createdAt = recordCreatedAt(rec);
  if (createdAt > 0) meta.createdAt = createdAt;
  if (typeof rec.slot === 'string' && rec.slot.trim()) meta.slot = rec.slot.trim().slice(0, 200);
  return { id, blob, meta };
}

/**
 * Все записи видео для резервной копии: `{ id, blob, meta }`, где `meta` несёт
 * `mime`, `size`, а также `createdAt`/`slot`, если они есть в записи.
 * Строгий вариант: сбой чтения IndexedDB не глотается, а возвращается в
 * `error` (`entries: []`, `error: <строка>`); никогда не бросает.
 */
export async function listSetVideoBlobsStrict(): Promise<{ entries: SetVideoBlobEntry[]; error: string | null }> {
  try {
    const result = await listRecordsResult();
    if (result.error) return { entries: [], error: result.error };
    const entries: SetVideoBlobEntry[] = [];
    for (const rec of result.records) {
      const entry = entryFromRecord(rec);
      if (entry) entries.push(entry);
    }
    return { entries, error: null };
  } catch (e) {
    return { entries: [], error: errorText(e) };
  }
}

/**
 * Все записи видео для резервной копии: `{ id, blob, meta }`, где `meta` несёт
 * `mime`, `size`, а также `createdAt`/`slot`, если они есть в записи.
 * При любой ошибке/недоступном IndexedDB — пустой список (никогда не бросает).
 * Для резервной копии, которой важно отличить сбой от «видео нет», есть
 * `listSetVideoBlobsStrict`.
 */
export async function listSetVideoBlobs(): Promise<SetVideoBlobEntry[]> {
  const { entries, error } = await listSetVideoBlobsStrict();
  return error ? [] : entries;
}

/**
 * Восстановить Blob видео под ЗАДАННЫМ id (не генерируя новый): так ссылки
 * `idb:set-video/<id>` из восстановленного `he_pl_set_video` остаются валидными.
 * Принимает и «голый» id, и ссылку `idb:set-video/<id>`. Запись с тем же id
 * перезаписывается. Невалидный id/пустой или слишком большой (> 200 МБ) Blob,
 * сбой записи — `false`; никогда не бросает.
 */
export async function restoreSetVideoBlob(id: string, blob: Blob, meta?: Record<string, unknown>): Promise<boolean> {
  try {
    const cleanId = parseId(id);
    if (!cleanId) return false;
    if (
      !blob ||
      typeof blob !== 'object' ||
      typeof blob.size !== 'number' ||
      !Number.isFinite(blob.size) ||
      blob.size <= 0
    ) {
      return false;
    }
    if (typeof Blob !== 'undefined' && !(blob instanceof Blob)) return false;
    if (blob.size > PL_SET_VIDEO_MAX_BYTES) return false;
    const mimeFromMeta = meta && typeof meta.mime === 'string' ? meta.mime.trim() : '';
    const mime = (mimeFromMeta || String(blob.type || '').trim() || 'video/webm').slice(0, 80);
    const rawCreatedAt = meta ? meta.createdAt : undefined;
    const createdAt =
      typeof rawCreatedAt === 'number' && Number.isFinite(rawCreatedAt) && rawCreatedAt > 0 ? rawCreatedAt : Date.now();
    const slot = meta && typeof meta.slot === 'string' && meta.slot.trim() ? meta.slot.trim().slice(0, 200) : undefined;
    const record: SetVideoBlobRecord = {
      id: cleanId,
      blob,
      mime,
      size: blob.size,
      createdAt,
      ...(slot ? { slot } : {}),
    };
    if (isTestEnv()) {
      memory.set(cleanId, record);
      return true;
    }
    try {
      const db = await openDB();
      return await new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readwrite');
          tx.objectStore(PL_SET_VIDEO_STORE_NAME).put(record);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

/**
 * Удалить ВСЕ записи видео (полная очистка данных / восстановление из копии).
 * Возвращает число удалённых записей; никогда не бросает.
 */
export async function clearAllSetVideoBlobs(): Promise<number> {
  try {
    if (isTestEnv()) {
      const count = memory.size;
      memory.clear();
      return count;
    }
    const all = await listRecords();
    const count = all ? all.length : 0;
    const db = await openDB();
    const cleared = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readwrite');
        tx.objectStore(PL_SET_VIDEO_STORE_NAME).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    return cleared ? count : 0;
  } catch {
    return 0;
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
