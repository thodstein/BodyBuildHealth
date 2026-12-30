/**
 * report-photo-store.ts — фото прогресса комплексного отчёта в IndexedDB.
 *
 * Зачем: base64-фото в localStorage (`he_progress_photos`) быстро упирались в
 * квоту и раздували каждую операцию чтения/записи. Здесь фото лежат в
 * отдельной IndexedDB **своего пространства данных** (как weight-photo-store),
 * пишутся с проверкой свободного места и read-back; при квоте/сбое вызывающий
 * получает честную ошибку, а не «сохранено».
 *
 * В тестовом окружении (VITEST) используется in-memory Map — тем же
 * контрактом, что weight-photo-store. В production без IndexedDB (приватный
 * режим/ограниченный WebView) память НЕ подменяет хранилище: чтение отдаёт [],
 * запись бросает честную ошибку. Легаси-ключ `he_progress_photos` мигрируется
 * один раз и удаляется только после успешной записи в IDB; при неудаче фото
 * возвращаются из легаси-ключа, а сам ключ остаётся на месте.
 */
import { HOME_SPACE_ID, currentSpaceId, toPhysicalKey } from '../core/data-space';
import type { ProgressPhoto } from './comprehensive-report.engine';

const DB_NAME = 'he_report_photos_db';
const STORE_NAME = 'photos';
const DB_VERSION = 1;
const RECORD_KEY = 'progress';
const LEGACY_KEY = 'he_progress_photos';
const MAX_PHOTOS = 4;

export function reportPhotoDbNameFor(spaceId: string): string {
  if (!spaceId || spaceId === HOME_SPACE_ID) return DB_NAME;
  return `${DB_NAME}__${spaceId}`;
}

const isTestEnv = () => typeof process !== 'undefined' && process.env?.VITEST === 'true';

interface StoredRecord {
  photos: ProgressPhoto[];
  updatedAt: number;
}

/** In-memory фолбэк для тестов: ключ — spaceId. */
export const reportPhotosMemoryStore = new Map<string, StoredRecord>();

type TestWriteMode = 'ok' | 'throw' | 'silent' | 'no-idb';
let testWriteMode: TestWriteMode = 'ok';

/** Тестовая имитация квоты/молчаливой потери записи/отсутствия IDB (production не вызывает). */
export function _setReportPhotoWriteModeForTests(mode: TestWriteMode): void {
  testWriteMode = mode;
}

/**
 * In-memory backend (только VITEST): softClear должен чистить и его.
 * Режим 'no-idb' имитирует production без IndexedDB — память не используется.
 */
export function isReportPhotoMemoryBackend(): boolean {
  return isTestEnv() && testWriteMode !== 'no-idb';
}

/** IndexedDB реально доступен (в режиме 'no-idb' считается выключенным). */
function isIdbAvailable(): boolean {
  if (testWriteMode === 'no-idb') return false;
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function reportPhotoStorageUnavailableError(): Error {
  return new Error('Хранилище фото отчётов недоступно: IndexedDB выключен');
}

function removeLegacyKey(spaceId: string): void {
  try {
    localStorage.removeItem(toPhysicalKey(spaceId, LEGACY_KEY));
  } catch {
    /* localStorage недоступен — чистить нечего */
  }
}

const dbPromises = new Map<string, Promise<IDBDatabase>>();

function openDBFor(spaceId: string): Promise<IDBDatabase> {
  if (isReportPhotoMemoryBackend()) return Promise.resolve({} as IDBDatabase);
  if (!isIdbAvailable()) return Promise.reject(reportPhotoStorageUnavailableError());
  const cached = dbPromises.get(spaceId);
  if (cached) return cached;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(reportPhotoDbNameFor(spaceId), DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromises.set(spaceId, promise);
  promise.catch(() => dbPromises.delete(spaceId));
  return promise;
}

/** Закрыть соединение пространства (перед удалением базы). */
export async function closeReportPhotoDb(spaceId: string): Promise<void> {
  const promise = dbPromises.get(spaceId);
  dbPromises.delete(spaceId);
  if (!promise) return;
  try {
    const db = await promise;
    db.close();
  } catch {
    /* соединения и не было */
  }
}

export function isValidReportPhotoCandidate(value: unknown): value is ProgressPhoto {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<ProgressPhoto>;
  if (typeof p.date !== 'string' || typeof p.dataUrl !== 'string') return false;
  if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(p.dataUrl)) return false;
  if (p.angle !== 'front' && p.angle !== 'side' && p.angle !== 'back' && p.angle !== 'other') return false;
  return true;
}

function normalizePhotos(input: unknown): ProgressPhoto[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(isValidReportPhotoCandidate)
    .map((p) => ({
      date: p.date,
      dataUrl: p.dataUrl,
      angle: p.angle,
      ...(typeof p.label === 'string' && p.label.trim() ? { label: p.label.trim() } : {}),
    }))
    .slice(-MAX_PHOTOS);
}

function photoBytes(photos: readonly ProgressPhoto[]): number {
  let total = 0;
  for (const p of photos) total += Math.ceil((p.dataUrl.length * 3) / 4);
  return total;
}

/** Проверка свободного места (если браузер отдаёт StorageManager.estimate). */
async function ensureQuotaForBytes(bytes: number): Promise<void> {
  try {
    const storage =
      typeof navigator !== 'undefined' ? (navigator as unknown as { storage?: StorageManager }).storage : null;
    if (!storage || typeof storage.estimate !== 'function') return;
    const est = await storage.estimate();
    if (!est || !Number.isFinite(est.quota) || !Number.isFinite(est.usage)) return;
    const reserve = 1_000_000;
    if (Number(est.usage) + bytes + reserve > Number(est.quota)) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
  } catch (e) {
    if (e && typeof e === 'object' && (e as { name?: string }).name === 'QuotaExceededError') throw e;
    /* StorageManager недоступен/бросает — решает транзакция IDB */
  }
}

async function readFor(spaceId: string): Promise<ProgressPhoto[]> {
  if (isReportPhotoMemoryBackend()) return [...(reportPhotosMemoryStore.get(spaceId)?.photos ?? [])];
  if (!isIdbAvailable()) return [];
  const db = await openDBFor(spaceId);
  return await new Promise<ProgressPhoto[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
    req.onsuccess = () => {
      const rec = req.result as StoredRecord | undefined;
      resolve(normalizePhotos(rec?.photos));
    };
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
  });
}

async function writeFor(spaceId: string, photos: ProgressPhoto[]): Promise<void> {
  if (isReportPhotoMemoryBackend()) {
    reportPhotosMemoryStore.set(spaceId, { photos, updatedAt: Date.now() });
    return;
  }
  if (!isIdbAvailable()) throw reportPhotoStorageUnavailableError();
  const db = await openDBFor(spaceId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ id: RECORD_KEY, photos, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
  });
}

export async function readReportPhotos(): Promise<ProgressPhoto[]> {
  return readFor(currentSpaceId());
}

async function saveFor(spaceId: string, photos: ProgressPhoto[]): Promise<void> {
  if (!Array.isArray(photos) || photos.some((p) => !isValidReportPhotoCandidate(p))) {
    throw new Error('Некорректные данные фото');
  }
  if (!isReportPhotoMemoryBackend() && !isIdbAvailable()) {
    throw reportPhotoStorageUnavailableError();
  }
  const list = normalizePhotos(photos);
  if (testWriteMode === 'throw') {
    const err = new Error('QuotaExceededError');
    err.name = 'QuotaExceededError';
    throw err;
  }
  const bytes = photoBytes(list);
  await ensureQuotaForBytes(bytes);
  if (testWriteMode !== 'silent') await writeFor(spaceId, list);
  const back = await readFor(spaceId);
  if (JSON.stringify(back) !== JSON.stringify(list)) throw new Error('Фото не подтвердились после записи');
}

/**
 * Сохранить фото прогресса текущего пространства. Проверяет квоту,
 * делает read-back и бросает ошибку, если запись не подтвердилась.
 */
export async function saveReportPhotos(photos: ProgressPhoto[]): Promise<void> {
  await saveFor(currentSpaceId(), photos);
}

/**
 * Заменить фото конкретного пространства (резервная копия/откат).
 * Та же проверка и read-back, что у saveReportPhotos; бросает при сбое.
 */
export async function saveReportPhotosFor(spaceId: string, photos: ProgressPhoto[]): Promise<void> {
  await saveFor(spaceId, photos);
}

/** Очистить фото конкретного пространства (память/IndexedDB/легаси-ключ). */
export async function clearAllReportPhotos(spaceId: string = currentSpaceId()): Promise<void> {
  if (isReportPhotoMemoryBackend()) {
    reportPhotosMemoryStore.delete(spaceId);
    removeLegacyKey(spaceId);
    return;
  }
  if (!isIdbAvailable()) {
    // IndexedDB выключен (production): фото могли жить только в легаси-ключе —
    // убираем его best-effort и не бросаем.
    removeLegacyKey(spaceId);
    return;
  }
  const db = await openDBFor(spaceId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(RECORD_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  removeLegacyKey(spaceId);
}

export async function clearReportPhotos(): Promise<void> {
  await clearAllReportPhotos(currentSpaceId());
}

/** Снимок всех фото пространства для undo сброса (null — прочитать не удалось). */
export async function getReportPhotosSnapshot(spaceId = currentSpaceId()): Promise<ProgressPhoto[] | null> {
  try {
    return await readFor(spaceId);
  } catch {
    return null;
  }
}

export async function restoreReportPhotos(snapshot: ProgressPhoto[]): Promise<void> {
  await saveReportPhotos(normalizePhotos(snapshot));
}

/**
 * Прочитать фото с одноразовой миграцией из легаси `he_progress_photos`.
 * Легаси-ключ удаляется только после успешной записи в IndexedDB; если запись
 * не удалась (например, IndexedDB выключен), возвращаются легаси-фото, а ключ
 * остаётся на месте.
 */
export async function loadReportPhotosWithMigration(): Promise<ProgressPhoto[]> {
  const current = await readReportPhotos();
  const key = toPhysicalKey(currentSpaceId(), LEGACY_KEY);
  let legacy: ProgressPhoto[] = [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return current;
    legacy = normalizePhotos(JSON.parse(raw));
    if (legacy.length === 0) {
      localStorage.removeItem(key);
      return current;
    }
    // Уже есть актуальные фото в IDB — легаси-хвост просто убираем.
    if (current.length > 0) {
      localStorage.removeItem(key);
      return current;
    }
  } catch {
    return current;
  }
  try {
    await saveReportPhotos(legacy);
  } catch {
    // Запись не подтвердилась — легаси-ключ не трогаем, чтобы фото не потерялись.
    return legacy;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  return legacy;
}
