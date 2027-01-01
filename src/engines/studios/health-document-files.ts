/**
 * health-document-files.ts — локальное хранилище файлов медицинских документов
 * (V3 «Документы» раздела «Визит и документы» студии «Здоровье»).
 *
 * Зачем: в реестре `health-documents.ts` лежат только метаданные (localStorage,
 * ключ `he_health_documents_v1`), а сам файл (PDF/фото, до 25 МБ) без отдельного
 * хранилища жил лишь в памяти экрана и терялся после перезагрузки. Здесь файлы
 * лежат в отдельной IndexedDB `he_health_documents_files_db` (store `files`,
 * keyPath `id`): одна запись `{ id, name, type, size, blob, savedAt }` на документ.
 *
 * Контракт:
 *  • все публичные операции async и НИКОГДА не бросают: при отказе возвращают
 *    `false` / `null` / `[]`;
 *  • в VITEST (`process.env.VITEST === 'true'`) используется in-memory Map —
 *    детерминированно, без IndexedDB; `_resetHealthDocumentFilesForTests()`
 *    очищает состояние между тестами;
 *  • если IndexedDB недоступен или падает (приватный режим/квота), файл
 *    сохраняется в in-memory Map текущей сессии: чтение в этой сессии работает,
 *    но `saveDocumentFile` честно возвращает `false` — после перезагрузки файла
 *    не будет (UI покажет это пользователю);
 *  • операции идут через очередь, чтобы параллельные save/remove/clear не теряли
 *    записи;
 *  • пустой файл (size 0) сохраняется — OCR сам скажет, что читать нечего.
 */

export const HEALTH_DOCUMENT_FILES_DB = 'he_health_documents_files_db';
export const HEALTH_DOCUMENT_FILE_MAX_BYTES = 25 * 1024 * 1024;

const STORE_NAME = 'files';
const DB_VERSION = 1;
const MAX_ID_LENGTH = 80;
const MAX_NAME_LENGTH = 260;
const DEFAULT_NAME = 'document';

interface StoredDocumentFile {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  savedAt: string;
}

const isVitestEnv = (): boolean => typeof process !== 'undefined' && process.env?.VITEST === 'true';

function idbPresent(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && !!indexedDB && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

/** In-memory Map: основное хранилище для VITEST и сессионный fallback в production. */
const memoryStore = new Map<string, StoredDocumentFile>();
let dbPromise: Promise<IDBDatabase> | null = null;
let opChain: Promise<unknown> = Promise.resolve();

/** Очередь операций: параллельные save/remove/clear не должны перетирать друг друга. */
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = opChain.then(fn, fn);
  opChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Сброс состояния хранилища между тестами. */
export function _resetHealthDocumentFilesForTests(): void {
  memoryStore.clear();
  const pending = dbPromise;
  dbPromise = null;
  opChain = Promise.resolve();
  if (pending) {
    void pending
      .then((db) => {
        try {
          db.close();
        } catch {
          return;
        }
      })
      .catch(() => undefined);
  }
}

function normalizeDocId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!id || id.length > MAX_ID_LENGTH) return null;
  return id;
}

function isBlobLike(value: unknown): value is Blob {
  if (!value || typeof value !== 'object') return false;
  let nativeBlob = false;
  try {
    nativeBlob = typeof Blob !== 'undefined' && value instanceof Blob;
  } catch {
    nativeBlob = false;
  }
  if (nativeBlob) return true;
  const rec = value as { size?: unknown; type?: unknown; arrayBuffer?: unknown; text?: unknown; slice?: unknown };
  return (
    typeof rec.size === 'number' &&
    Number.isFinite(rec.size) &&
    rec.size >= 0 &&
    typeof rec.type === 'string' &&
    (typeof rec.arrayBuffer === 'function' || typeof rec.text === 'function' || typeof rec.slice === 'function')
  );
}

function resolveName(file: Blob, opts?: { name?: string }): string {
  const optName = typeof opts?.name === 'string' ? opts.name.trim() : '';
  const fileObj = file as Blob & { name?: unknown };
  const fileName = typeof fileObj.name === 'string' ? fileObj.name.trim() : '';
  const raw = optName || fileName || DEFAULT_NAME;
  const clamped = raw.slice(0, MAX_NAME_LENGTH).trim();
  return clamped || DEFAULT_NAME;
}

function toStoredBlob(file: Blob, mime: string): Blob {
  try {
    if (typeof file.slice === 'function') {
      const sliced = file.slice(0, file.size, mime);
      if (isBlobLike(sliced)) return sliced;
    }
  } catch {
    return file;
  }
  return file;
}

function normalizeStoredFile(raw: unknown, expectedId?: string): StoredDocumentFile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!id || id.length > MAX_ID_LENGTH) return null;
  if (expectedId && id !== expectedId) return null;
  const rawBlob = rec.blob;
  if (!isBlobLike(rawBlob)) return null;
  const blob = rawBlob;
  const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
  const name = (rawName || DEFAULT_NAME).slice(0, MAX_NAME_LENGTH);
  const type = typeof rec.type === 'string' ? rec.type : typeof blob.type === 'string' ? blob.type : '';
  const rawSize = Number(rec.size);
  const size =
    Number.isFinite(rawSize) && rawSize >= 0 ? Math.round(rawSize) : typeof blob.size === 'number' ? blob.size : 0;
  const savedAt = typeof rec.savedAt === 'string' ? rec.savedAt : '';
  return { id, name, type, size, blob, savedAt };
}

async function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return await blob.arrayBuffer();
  }
  if (typeof FileReader === 'undefined') return new ArrayBuffer(0);
  return await new Promise<ArrayBuffer>((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result instanceof ArrayBuffer ? reader.result : new ArrayBuffer(0));
      reader.onerror = () => resolve(new ArrayBuffer(0));
      reader.readAsArrayBuffer(blob);
    } catch {
      resolve(new ArrayBuffer(0));
    }
  });
}

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return await blob.text();
  }
  const buffer = await readBlobArrayBuffer(blob);
  try {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(buffer);
  } catch {
    return '';
  }
  return '';
}

function recordToFile(record: StoredDocumentFile | null): File | null {
  if (!record) return null;
  const blob = record.blob;
  if (!isBlobLike(blob)) return null;
  const mime = record.type || (typeof blob.type === 'string' ? blob.type : '');
  const name = record.name || DEFAULT_NAME;
  let nativeFile: File | null = null;
  if (typeof File === 'function') {
    try {
      nativeFile = new File([blob], name, { type: mime });
    } catch {
      // Старый WebView: конструктор File может не принимать Blob-часть — ниже совместимый объект.
      nativeFile = null;
    }
  }
  if (nativeFile) return nativeFile;
  try {
    const fallback: Record<string, unknown> = {
      name,
      type: mime,
      size: typeof blob.size === 'number' && Number.isFinite(blob.size) ? blob.size : record.size,
      lastModified: Date.now(),
      arrayBuffer: () => readBlobArrayBuffer(blob),
      text: () => readBlobText(blob),
    };
    if (typeof blob.slice === 'function') {
      fallback.slice = (start?: number, end?: number, contentType?: string) => blob.slice(start, end, contentType);
    }
    return fallback as unknown as File;
  } catch {
    return null;
  }
}

/* ── IndexedDB backend ─────────────────────────────────────────────────── */

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!idbPresent()) {
      reject(new Error('IndexedDB недоступен'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(HEALTH_DOCUMENT_FILES_DB, DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Не удалось открыть базу файлов документов'));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (db && db.objectStoreNames && !db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Не удалось открыть базу файлов документов'));
    req.onblocked = () => reject(new Error('База файлов документов заблокирована другим окном'));
  });
  dbPromise = promise;
  promise.catch(() => {
    if (dbPromise === promise) dbPromise = null;
  });
  return promise;
}

async function idbPut(record: StoredDocumentFile): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, err?: unknown): void => {
      if (settled) return;
      settled = true;
      if (ok) resolve();
      else reject(err instanceof Error ? err : new Error('Не удалось сохранить файл документа'));
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false, tx.error);
      tx.onabort = () => finish(false, tx.error);
      const req = tx.objectStore(STORE_NAME).put(record);
      if (req) req.onerror = () => finish(false, req.error);
    } catch (err) {
      finish(false, err);
    }
  });
}

async function idbGet(id: string): Promise<unknown> {
  const db = await openDb();
  return await new Promise<unknown>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, value?: unknown): void => {
      if (settled) return;
      settled = true;
      if (ok) resolve(value);
      else reject(value instanceof Error ? value : new Error('Не удалось прочитать файл документа'));
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      tx.onerror = () => finish(false, tx.error);
      tx.onabort = () => finish(false, tx.error);
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => finish(true, req.result);
      req.onerror = () => finish(false, req.error);
    } catch (err) {
      finish(false, err);
    }
  });
}

async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, err?: unknown): void => {
      if (settled) return;
      settled = true;
      if (ok) resolve();
      else reject(err instanceof Error ? err : new Error('Не удалось удалить файл документа'));
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false, tx.error);
      tx.onabort = () => finish(false, tx.error);
      const req = tx.objectStore(STORE_NAME).delete(id);
      if (req) req.onerror = () => finish(false, req.error);
    } catch (err) {
      finish(false, err);
    }
  });
}

async function idbClear(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, err?: unknown): void => {
      if (settled) return;
      settled = true;
      if (ok) resolve();
      else reject(err instanceof Error ? err : new Error('Не удалось очистить файлы документов'));
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false, tx.error);
      tx.onabort = () => finish(false, tx.error);
      const req = tx.objectStore(STORE_NAME).clear();
      if (req) req.onerror = () => finish(false, req.error);
    } catch (err) {
      finish(false, err);
    }
  });
}

async function idbGetKeys(): Promise<string[]> {
  const db = await openDb();
  return await new Promise<string[]>((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean, value?: unknown): void => {
      if (settled) return;
      settled = true;
      if (ok) resolve(Array.isArray(value) ? value.filter((k): k is string => typeof k === 'string') : []);
      else reject(value instanceof Error ? value : new Error('Не удалось прочитать список файлов документов'));
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      tx.onerror = () => finish(false, tx.error);
      tx.onabort = () => finish(false, tx.error);
      const store = tx.objectStore(STORE_NAME);
      if (typeof store.getAllKeys === 'function') {
        const req = store.getAllKeys();
        req.onsuccess = () => finish(true, Array.isArray(req.result) ? req.result : []);
        req.onerror = () => finish(false, req.error);
      } else {
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          const ids = rows
            .map((row) => (row && typeof row === 'object' ? (row as { id?: unknown }).id : undefined))
            .filter((id): id is string => typeof id === 'string');
          finish(true, ids);
        };
        req.onerror = () => finish(false, req.error);
      }
    } catch (err) {
      finish(false, err);
    }
  });
}

/* ── Публичный API ─────────────────────────────────────────────────────── */

/**
 * Сохранить файл документа. `true` — файл лёг в IndexedDB и переживёт
 * перезагрузку; `false` — невалидные данные/превышен лимит/IndexedDB недоступен
 * (тогда при возможности файл остаётся в памяти только текущей сессии).
 */
export function saveDocumentFile(docId: string, file: Blob, opts?: { name?: string }): Promise<boolean> {
  return enqueue(async () => {
    try {
      const id = normalizeDocId(docId);
      if (!id) return false;
      if (!isBlobLike(file)) return false;
      const rawSize = Number(file.size);
      if (!Number.isFinite(rawSize) || rawSize < 0 || rawSize > HEALTH_DOCUMENT_FILE_MAX_BYTES) return false;
      const mime = typeof file.type === 'string' ? file.type : '';
      const record: StoredDocumentFile = {
        id,
        name: resolveName(file, opts),
        type: mime,
        size: Math.round(rawSize),
        blob: toStoredBlob(file, mime),
        savedAt: new Date().toISOString(),
      };
      if (isVitestEnv()) {
        memoryStore.set(id, record);
        return true;
      }
      if (!idbPresent()) {
        memoryStore.set(id, record);
        return false;
      }
      try {
        await idbPut(record);
        memoryStore.delete(id);
        return true;
      } catch {
        memoryStore.set(id, record);
        return false;
      }
    } catch {
      return false;
    }
  }).catch(() => false);
}

/**
 * Прочитать файл документа как `File` (имя/тип/содержимое). `null` — файла нет
 * или хранилище недоступно. Никогда не бросает.
 */
export function loadDocumentFile(docId: string): Promise<File | null> {
  return enqueue(async () => {
    try {
      const id = normalizeDocId(docId);
      if (!id) return null;
      const fallback = memoryStore.get(id);
      if (fallback) return recordToFile(fallback);
      if (isVitestEnv() || !idbPresent()) return null;
      try {
        const raw = await idbGet(id);
        const record = normalizeStoredFile(raw, id);
        return recordToFile(record);
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  }).catch(() => null);
}

/** Есть ли сохранённый файл документа (в IndexedDB или сессионном fallback). */
export function hasDocumentFile(docId: string): Promise<boolean> {
  return enqueue(async () => {
    try {
      const id = normalizeDocId(docId);
      if (!id) return false;
      if (memoryStore.has(id)) return true;
      if (isVitestEnv() || !idbPresent()) return false;
      try {
        const raw = await idbGet(id);
        return normalizeStoredFile(raw, id) !== null;
      } catch {
        return false;
      }
    } catch {
      return false;
    }
  }).catch(() => false);
}

/** Идентификаторы документов, для которых есть сохранённый файл (отсортированы). */
export function listDocumentFileIds(): Promise<string[]> {
  return enqueue(async () => {
    try {
      const ids = new Set<string>();
      for (const key of memoryStore.keys()) {
        const id = normalizeDocId(key);
        if (id) ids.add(id);
      }
      if (!isVitestEnv() && idbPresent()) {
        let keys: string[] = [];
        try {
          keys = await idbGetKeys();
        } catch {
          // IndexedDB недоступен — отдаём идентификаторы сессионного fallback.
          keys = [];
        }
        for (const key of keys) {
          const id = normalizeDocId(key);
          if (id) ids.add(id);
        }
      }
      return Array.from(ids).sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
  }).catch(() => []);
}

/**
 * Удалить файл документа из IndexedDB и сессионного fallback. `true` — запись
 * существовала и удалена; `false` — файла не было/удалить не удалось.
 */
export function removeDocumentFile(docId: string): Promise<boolean> {
  return enqueue(async () => {
    try {
      const id = normalizeDocId(docId);
      if (!id) return false;
      const hadMemory = memoryStore.delete(id);
      if (isVitestEnv() || !idbPresent()) return hadMemory;
      try {
        const raw = await idbGet(id);
        if (raw === undefined || raw === null) return hadMemory;
        await idbDelete(id);
        return true;
      } catch {
        return hadMemory;
      }
    } catch {
      return false;
    }
  }).catch(() => false);
}

/** Удалить все сохранённые файлы документов (IndexedDB и сессионный fallback). */
export function clearDocumentFiles(): Promise<void> {
  return enqueue(async () => {
    try {
      memoryStore.clear();
      if (isVitestEnv() || !idbPresent()) return;
      try {
        await idbClear();
      } catch {
        return;
      }
    } catch {
      return;
    }
  }).catch(() => undefined);
}
