/**
 * photo-store.ts — фото прогресса раздела «Замеры и фото» студии восстановления.
 *
 * Зачем: base64-фото в localStorage (`he_body_photos_v1`) быстро упираются в квоту
 * (~5 МБ на origin) и раздувают каждую операцию чтения/записи. Здесь фото лежат
 * в отдельной IndexedDB **своего пространства данных** (как weight-photo-store и
 * report-photo-store), одно фото — одна запись с ключом `id`.
 *
 * Контракт:
 *  • все публичные операции async и НИКОГДА не бросают: при сбое возвращают
 *    `{ ok: false, photos: <прежний список> }` (или прежний список из load);
 *  • в VITEST используется in-memory Map (детерминированно, без IndexedDB);
 *  • если IndexedDB нет или он недоступен (приватный режим/сбой чтения),
 *    работает localStorage-фолбэк по тому же легаси-ключу `he_body_photos_v1`;
 *  • легаси-ключ мигрируется один раз и удаляется ТОЛЬКО после успешной записи
 *    в IndexedDB; при этом легаси и существующие фото в IndexedDB
 *    объединяются (легаси старее, текущие новее, дубли отбрасываются);
 *  • лимит — 60 последних фото (как было в localStorage-версии);
 *  • мутации (add/delete/load/clear/snapshot) идут через очередь, чтобы
 *    параллельные вызовы не теряли обновления.
 */
import { HOME_SPACE_ID, currentSpaceId, toPhysicalKey } from '../../core/data-space';

const DB_NAME = 'he_studio_photos_db';
const STORE_NAME = 'photos';
const DB_VERSION = 1;

export const STUDIO_PHOTO_LEGACY_KEY = 'he_body_photos_v1';
export const STUDIO_PHOTO_MAX_COUNT = 60;
/** Лимит бинарных данных одного фото (до base64-раздутия) — 700 КБ. */
export const STUDIO_PHOTO_MAX_BYTES = 700 * 1024;

/** Ракурс фото прогресса (D-07): Front/Back/Side. Старые фото могут быть без слота. */
export type StudioPhotoSlot = 'front' | 'back' | 'side';

export interface StudioPhoto {
  id: string;
  date: string;
  label?: string;
  src?: string;
  slot?: StudioPhotoSlot;
}

export interface StudioPhotoInput {
  id?: string;
  date: string;
  label?: string;
  src?: string;
  slot?: StudioPhotoSlot;
}

export interface StudioPhotoResult {
  ok: boolean;
  photos: StudioPhoto[];
}

type PhotoRef = string | { id?: string; date?: string; label?: string; src?: string; slot?: StudioPhotoSlot };

function normalizePhotoSlot(value: unknown): StudioPhotoSlot | undefined {
  return value === 'front' || value === 'back' || value === 'side' ? value : undefined;
}

/**
 * Оценка размера бинарных данных data URL (base64 → байты) для лимита 700 КБ.
 * Для обычной строки без data:-префикса возвращает её длину.
 */
export function estimatePhotoDataUrlBytes(src: string): number {
  if (!src) return 0;
  if (!src.startsWith('data:')) return src.length;
  const comma = src.indexOf(',');
  if (comma < 0) return src.length;
  const header = src.slice(0, comma);
  const payload = src.slice(comma + 1);
  if (/;base64/i.test(header)) {
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
  }
  return payload.length;
}

/** Имя базы фото для пространства: home — без изменений, атлет — со своим id. */
export function studioPhotoDbNameFor(spaceId: string): string {
  if (!spaceId || spaceId === HOME_SPACE_ID) return DB_NAME;
  return `${DB_NAME}__${spaceId}`;
}

const isVitestEnv = () => typeof process !== 'undefined' && process.env?.VITEST === 'true';
const idbPresent = () => typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';

/** In-memory фолбэк для тестов: ключ — spaceId. */
export const studioPhotosMemoryStore = new Map<string, StudioPhoto[]>();

type TestStorageMode = 'memory' | 'local' | 'idb';
let testStorageMode: TestStorageMode = 'memory';

/** Тестовая имитация недоступного IndexedDB (production не вызывает). */
export function _setStudioPhotoStorageModeForTests(mode: TestStorageMode): void {
  testStorageMode = mode;
}

/** Сброс состояния хранилища между тестами. */
export function _resetStudioPhotosForTests(): void {
  studioPhotosMemoryStore.clear();
  dbPromises.clear();
  testStorageMode = 'memory';
  photoSeq = 0;
  opChain = Promise.resolve();
}

const dbPromises = new Map<string, Promise<IDBDatabase>>();
let photoSeq = 0;
let opChain: Promise<unknown> = Promise.resolve();

/** Очередь мутаций: параллельные add/delete/load не должны перетирать друг друга. */
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = opChain.then(fn, fn);
  opChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function nextPhotoId(): string {
  photoSeq += 1;
  return `photo-${Date.now().toString(36)}-${photoSeq}`;
}

function cleanText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function normalizePhoto(raw: unknown, usedIds: Set<string>): StudioPhoto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const date = typeof rec.date === 'string' ? rec.date.trim() : '';
  if (!date) return null;
  let id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!id || usedIds.has(id)) id = nextPhotoId();
  while (usedIds.has(id)) id = nextPhotoId();
  usedIds.add(id);
  const photo: StudioPhoto = { id, date };
  const label = cleanText(rec.label);
  if (label) photo.label = label;
  if (typeof rec.src === 'string' && rec.src) photo.src = rec.src;
  const slot = normalizePhotoSlot(rec.slot);
  if (slot) photo.slot = slot;
  return photo;
}

function normalizePhotoList(input: unknown): StudioPhoto[] {
  if (!Array.isArray(input)) return [];
  const usedIds = new Set<string>();
  const out: StudioPhoto[] = [];
  for (const item of input) {
    const photo = normalizePhoto(item, usedIds);
    if (photo) out.push(photo);
  }
  return out.slice(-STUDIO_PHOTO_MAX_COUNT);
}

function normalizeIdbRows(rows: readonly unknown[]): StudioPhoto[] {
  const ordered = rows
    .map((row, index) => {
      const order =
        row && typeof row === 'object' && typeof (row as { order?: unknown }).order === 'number'
          ? (row as { order: number }).order
          : index;
      return { row, order: Number.isFinite(order) ? order : index };
    })
    .sort((a, b) => a.order - b.order);
  return normalizePhotoList(ordered.map((entry) => entry.row));
}

function photoContentKey(photo: Pick<StudioPhoto, 'date' | 'label' | 'src'>): string {
  return `${photo.date}\u0000${photo.label ?? ''}\u0000${photo.src ?? ''}`;
}

function samePhotos(a: readonly StudioPhoto[], b: readonly StudioPhoto[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].id !== b[i].id ||
      a[i].date !== b[i].date ||
      (a[i].label ?? '') !== (b[i].label ?? '') ||
      (a[i].src ?? '') !== (b[i].src ?? '') ||
      (a[i].slot ?? '') !== (b[i].slot ?? '')
    ) {
      return false;
    }
  }
  return true;
}

function buildStudioPhoto(entry: StudioPhotoInput, existingIds: ReadonlySet<string>): StudioPhoto | null {
  if (!entry || typeof entry !== 'object') return null;
  const date = typeof entry.date === 'string' ? entry.date.trim() : '';
  if (!date) return null;
  let id = typeof entry.id === 'string' ? entry.id.trim() : '';
  if (!id || existingIds.has(id)) id = nextPhotoId();
  while (existingIds.has(id)) id = nextPhotoId();
  const photo: StudioPhoto = { id, date };
  const label = cleanText(entry.label);
  if (label) photo.label = label;
  if (typeof entry.src === 'string' && entry.src) {
    // Лимит 700 КБ: слишком большое фото отклоняем до записи (квота устройства).
    if (estimatePhotoDataUrlBytes(entry.src) > STUDIO_PHOTO_MAX_BYTES) return null;
    photo.src = entry.src;
  }
  const slot = normalizePhotoSlot(entry.slot);
  if (slot) photo.slot = slot;
  return photo;
}

function matchesRef(
  photo: StudioPhoto,
  ref: { date?: string; label?: string; src?: string; slot?: StudioPhotoSlot },
): boolean {
  if (typeof ref.date !== 'string' || photo.date !== ref.date) return false;
  if ((photo.label ?? '') !== (ref.label ?? '')) return false;
  if ((photo.slot ?? '') !== (ref.slot ?? '')) return false;
  return (photo.src ?? '') === (ref.src ?? '');
}

/**
 * Найти индекс удаляемого фото. Основной путь — по id; для легаси-записей без id
 * (localStorage-фолбэк) — по индексу/дате из списка, который показан пользователю.
 */
function locatePhotoIndex(
  stored: readonly StudioPhoto[],
  ref: PhotoRef,
  index?: number,
  current?: readonly StudioPhoto[],
): number {
  const wantedId =
    typeof ref === 'string'
      ? ref.trim()
      : ref && typeof ref === 'object' && typeof ref.id === 'string'
        ? ref.id.trim()
        : '';
  if (wantedId) {
    const byId = stored.findIndex((photo) => photo.id === wantedId);
    if (byId >= 0) return byId;
  }
  const hasIndex = typeof index === 'number' && Number.isInteger(index);
  const currentPhoto = hasIndex && Array.isArray(current) ? current[index as number] : undefined;
  if (hasIndex) {
    const idx = index as number;
    if (currentPhoto) {
      if (idx >= 0 && idx < stored.length && matchesRef(stored[idx], currentPhoto)) return idx;
      const byContent = stored.findIndex((photo) => matchesRef(photo, currentPhoto));
      if (byContent >= 0) return byContent;
    } else if (!current && idx >= 0 && idx < stored.length) {
      if (typeof ref === 'object' && ref) {
        if (!ref.date || matchesRef(stored[idx], ref)) return idx;
      } else if (!wantedId) {
        return idx;
      }
    }
  }
  if (typeof ref === 'object' && ref && typeof ref.date === 'string') {
    const exact = stored.findIndex((photo) => matchesRef(photo, ref));
    if (exact >= 0) return exact;
    const byDate = stored.findIndex((photo) => photo.date === ref.date);
    if (byDate >= 0) return byDate;
  }
  return -1;
}

/* ── localStorage-фолбэк (легаси-ключ he_body_photos_v1) ──────────────── */

function legacyLocalKey(spaceId: string): string {
  return toPhysicalKey(spaceId, STUDIO_PHOTO_LEGACY_KEY);
}

function readLocal(spaceId: string): StudioPhoto[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(legacyLocalKey(spaceId));
    if (!raw) return [];
    return normalizePhotoList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocal(spaceId: string, photos: readonly StudioPhoto[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(legacyLocalKey(spaceId), JSON.stringify(photos.slice(-STUDIO_PHOTO_MAX_COUNT)));
    return true;
  } catch {
    return false;
  }
}

function removeLocal(spaceId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(legacyLocalKey(spaceId));
  } catch {
    /* ignore */
  }
}

/* ── In-memory backend (VITEST) ───────────────────────────────────────── */

function readMemory(spaceId: string): StudioPhoto[] {
  return normalizePhotoList(studioPhotosMemoryStore.get(spaceId) ?? []);
}

function writeMemory(spaceId: string, photos: readonly StudioPhoto[]): void {
  studioPhotosMemoryStore.set(
    spaceId,
    photos.slice(-STUDIO_PHOTO_MAX_COUNT).map((photo) => ({ ...photo })),
  );
}

/* ── IndexedDB backend ────────────────────────────────────────────────── */

function openDBFor(spaceId: string): Promise<IDBDatabase> {
  const cached = dbPromises.get(spaceId);
  if (cached) return cached;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!idbPresent()) {
      reject(new Error('IndexedDB недоступен'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(studioPhotoDbNameFor(spaceId), DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('не удалось открыть базу фото'));
    req.onblocked = () => reject(new Error('база фото заблокирована'));
  });
  dbPromises.set(spaceId, promise);
  promise.catch(() => dbPromises.delete(spaceId));
  return promise;
}

/** Закрыть соединение пространства (перед удалением базы). */
export async function closeStudioPhotoDb(spaceId: string = currentSpaceId()): Promise<void> {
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

async function readIdbRawRows(spaceId: string): Promise<unknown[]> {
  const db = await openDBFor(spaceId);
  return await new Promise<unknown[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error || new Error('не удалось прочитать фото'));
    tx.onerror = () => reject(tx.error || new Error('чтение фото прервано'));
    tx.onabort = () => reject(tx.error || new Error('чтение фото прервано'));
  });
}

async function readIdb(spaceId: string): Promise<StudioPhoto[]> {
  return normalizeIdbRows(await readIdbRawRows(spaceId));
}

async function writeAllIdb(spaceId: string, photos: readonly StudioPhoto[]): Promise<void> {
  const list = photos.slice(-STUDIO_PHOTO_MAX_COUNT).map((photo) => ({ ...photo }));
  const db = await openDBFor(spaceId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    list.forEach((photo, index) => store.put({ ...photo, order: index }));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('не удалось записать фото'));
    tx.onabort = () => reject(tx.error || new Error('запись фото прервана'));
  });
  const back = await readIdb(spaceId);
  if (!samePhotos(back, list)) throw new Error('Фото не подтвердились после записи');
}

async function addIdbPhoto(
  spaceId: string,
  photo: StudioPhoto,
  current: readonly StudioPhoto[],
  expected: readonly StudioPhoto[],
): Promise<void> {
  const rows = await readIdbRawRows(spaceId);
  let maxOrder = -1;
  for (const row of rows) {
    if (row && typeof row === 'object' && typeof (row as { order?: unknown }).order === 'number') {
      const order = (row as { order: number }).order;
      if (Number.isFinite(order) && order > maxOrder) maxOrder = order;
    }
  }
  const overflowIds = current.slice(0, Math.max(0, current.length + 1 - STUDIO_PHOTO_MAX_COUNT)).map((p) => p.id);
  const db = await openDBFor(spaceId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ ...photo, order: maxOrder + 1 });
    for (const id of overflowIds) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('не удалось записать фото'));
    tx.onabort = () => reject(tx.error || new Error('запись фото прервана'));
  });
  const back = await readIdb(spaceId);
  if (!samePhotos(back, expected)) throw new Error('Фото не подтвердились после записи');
}

async function deleteIdbPhoto(spaceId: string, targetId: string, expected: readonly StudioPhoto[]): Promise<void> {
  const db = await openDBFor(spaceId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(targetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('не удалось удалить фото'));
    tx.onabort = () => reject(tx.error || new Error('удаление фото прервано'));
  });
  const back = await readIdb(spaceId);
  if (!samePhotos(back, expected)) throw new Error('Список фото не подтвердился после удаления');
}

/* ── Выбор backend и публичный API ───────────────────────────────────── */

function useLocalBackend(): boolean {
  if (!idbPresent()) return true;
  if (isVitestEnv()) return testStorageMode === 'local';
  return false;
}

/** Работает ли фото-хранилище в localStorage-фолбэке (нет IndexedDB). */
export function isStudioPhotoLocalFallback(): boolean {
  return useLocalBackend();
}

/** In-memory backend (VITEST): softClear должен чистить и его, не только базу. */
export function isStudioPhotoMemoryBackend(): boolean {
  return useMemoryBackend();
}

function useMemoryBackend(): boolean {
  return isVitestEnv() && testStorageMode === 'memory';
}

async function readBackend(spaceId: string): Promise<StudioPhoto[]> {
  if (useMemoryBackend()) return readMemory(spaceId);
  return readIdb(spaceId);
}

async function writeAllBackend(spaceId: string, photos: readonly StudioPhoto[]): Promise<void> {
  const list = photos.slice(-STUDIO_PHOTO_MAX_COUNT).map((photo) => ({ ...photo }));
  if (useMemoryBackend()) {
    writeMemory(spaceId, list);
    if (!samePhotos(readMemory(spaceId), list)) throw new Error('Фото не подтвердились после записи');
    return;
  }
  await writeAllIdb(spaceId, list);
}

async function addToBackend(
  spaceId: string,
  photo: StudioPhoto,
  current: readonly StudioPhoto[],
  expected: readonly StudioPhoto[],
): Promise<void> {
  if (useMemoryBackend()) {
    writeMemory(spaceId, expected);
    if (!samePhotos(readMemory(spaceId), expected)) throw new Error('Фото не подтвердились после записи');
    return;
  }
  await addIdbPhoto(spaceId, photo, current, expected);
}

async function removeFromBackend(spaceId: string, targetId: string, expected: readonly StudioPhoto[]): Promise<void> {
  if (useMemoryBackend()) {
    writeMemory(spaceId, expected);
    if (!samePhotos(readMemory(spaceId), expected)) throw new Error('Список фото не подтвердился после удаления');
    return;
  }
  await deleteIdbPhoto(spaceId, targetId, expected);
}

function addLocal(spaceId: string, entry: StudioPhotoInput): StudioPhotoResult {
  const current = readLocal(spaceId);
  const photo = buildStudioPhoto(entry, new Set(current.map((p) => p.id)));
  if (!photo) return { ok: false, photos: current };
  const next = [...current, photo].slice(-STUDIO_PHOTO_MAX_COUNT);
  if (!writeLocal(spaceId, next)) return { ok: false, photos: current };
  const back = readLocal(spaceId);
  if (!samePhotos(back, next)) return { ok: false, photos: current };
  return { ok: true, photos: back };
}

function deleteLocal(spaceId: string, ref: PhotoRef, index?: number, current?: StudioPhoto[]): StudioPhotoResult {
  const stored = readLocal(spaceId);
  const idx = locatePhotoIndex(stored, ref, index, current);
  if (idx < 0) return { ok: false, photos: stored };
  const next = stored.filter((_, i) => i !== idx);
  if (!writeLocal(spaceId, next)) return { ok: false, photos: stored };
  const back = readLocal(spaceId);
  if (!samePhotos(back, next)) return { ok: false, photos: stored };
  return { ok: true, photos: back };
}

/**
 * Снимок фото пространства для резервной копии (`null` — прочитать не удалось).
 * Работает в memory/local/idb-режимах и не зависит от открытого пространства.
 */
export async function listStudioPhotosSnapshot(spaceId: string = currentSpaceId()): Promise<StudioPhoto[] | null> {
  try {
    await opChain.catch(() => undefined);
    if (useMemoryBackend()) return readMemory(spaceId);
    if (useLocalBackend()) return readLocal(spaceId);
    return await readIdb(spaceId);
  } catch {
    return null;
  }
}

/** Заменить фото пространства снимком (восстановление копии); бросает при сбое. */
export function saveStudioPhotosSnapshot(spaceId: string, photos: StudioPhoto[]): Promise<void> {
  return enqueue(async () => {
    const list = normalizePhotoList(photos);
    if (useMemoryBackend()) {
      writeMemory(spaceId, list);
      if (!samePhotos(readMemory(spaceId), list)) throw new Error('Фото не подтвердились после записи');
      return;
    }
    if (useLocalBackend()) {
      if (!writeLocal(spaceId, list)) throw new Error('Не удалось записать фото в localStorage');
      if (!samePhotos(readLocal(spaceId), list)) throw new Error('Фото не подтвердились после записи');
      return;
    }
    await writeAllIdb(spaceId, list);
  });
}

/** Очистить все фото пространства (включая localStorage-фолбэк). */
export function clearAllStudioPhotos(spaceId: string = currentSpaceId()): Promise<void> {
  return enqueue(async () => {
    if (useMemoryBackend()) {
      studioPhotosMemoryStore.delete(spaceId);
      removeLocal(spaceId);
      return;
    }
    if (useLocalBackend()) {
      removeLocal(spaceId);
      return;
    }
    const db = await openDBFor(spaceId);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('не удалось очистить фото'));
      tx.onabort = () => reject(tx.error || new Error('очистка фото прервана'));
    });
    removeLocal(spaceId);
  });
}

/**
 * Прочитать фото текущего пространства с одноразовой миграцией легаси
 * `he_body_photos_v1`. Легаси и фото в базе объединяются (легаси старее,
 * текущие новее, дубли отбрасываются); легаси-ключ удаляется только после
 * успешной записи и проверки. Никогда не бросает.
 */
export function loadStudioPhotos(): Promise<StudioPhoto[]> {
  return enqueue(async () => {
    const spaceId = currentSpaceId();
    try {
      if (useLocalBackend()) return readLocal(spaceId);
      let current: StudioPhoto[];
      try {
        current = await readBackend(spaceId);
      } catch {
        // IndexedDB недоступен/сбой чтения — читаем localStorage-фолбэк.
        return readLocal(spaceId);
      }
      return await migrateLegacyLocal(spaceId, current);
    } catch {
      return readLocal(spaceId);
    }
  });
}

/**
 * Разобрать легаси-записи для слияния: вернуть валидные, которых нет среди
 * текущих (по id или по date+label+src), с уникальными id.
 */
function mergeLegacyPhotos(
  rawLegacy: unknown,
  current: readonly StudioPhoto[],
): { hadValid: boolean; legacy: StudioPhoto[] } {
  if (!Array.isArray(rawLegacy)) return { hadValid: false, legacy: [] };
  const currentIds = new Set(current.map((p) => p.id));
  const currentKeys = new Set(current.map(photoContentKey));
  const usedIds = new Set(currentIds);
  const seenKeys = new Set<string>();
  const out: StudioPhoto[] = [];
  let hadValid = false;
  for (const raw of rawLegacy) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const rec = raw as Record<string, unknown>;
    const date = typeof rec.date === 'string' ? rec.date.trim() : '';
    if (!date) continue;
    hadValid = true;
    const label = cleanText(rec.label);
    const src = typeof rec.src === 'string' && rec.src ? rec.src : undefined;
    const explicitId = typeof rec.id === 'string' ? rec.id.trim() : '';
    const key = photoContentKey({ date, label, src });
    if ((explicitId && currentIds.has(explicitId)) || currentKeys.has(key)) continue;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    let id = explicitId;
    if (!id || usedIds.has(id)) id = nextPhotoId();
    while (usedIds.has(id)) id = nextPhotoId();
    usedIds.add(id);
    const photo: StudioPhoto = { id, date };
    if (label) photo.label = label;
    if (src) photo.src = src;
    const slot = normalizePhotoSlot(rec.slot);
    if (slot) photo.slot = slot;
    out.push(photo);
  }
  return { hadValid, legacy: out.slice(-STUDIO_PHOTO_MAX_COUNT) };
}

async function migrateLegacyLocal(spaceId: string, current: StudioPhoto[]): Promise<StudioPhoto[]> {
  let raw: string | null = null;
  try {
    if (typeof localStorage === 'undefined') return current;
    raw = localStorage.getItem(legacyLocalKey(spaceId));
  } catch {
    return current;
  }
  if (!raw) return current;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Битый JSON не трогаем: фото не теряем молча, показываем то, что есть в базе.
    return current;
  }
  const { hadValid, legacy } = mergeLegacyPhotos(parsed, current);
  if (!hadValid) {
    removeLocal(spaceId);
    return current;
  }
  // Легаси старее, текущие фото новее — последние 60 остаются за текущими.
  const merged = normalizePhotoList([...legacy, ...current]);
  try {
    await writeAllBackend(spaceId, merged);
  } catch {
    // Запись не удалась — легаси-ключ остаётся на месте (повторим в следующий
    // раз), но пользователь видит объединённый список, а не теряет старые фото.
    return merged;
  }
  removeLocal(spaceId);
  return merged;
}

/**
 * Добавить фото в текущее пространство (лимит — 60 последних). Никогда не
 * бросает: `{ ok: false, photos: <прежний список> }` при отказе хранилища.
 */
export function addStudioPhoto(entry: StudioPhotoInput): Promise<StudioPhotoResult> {
  return enqueue(() => addStudioPhotoNow(entry));
}

async function addStudioPhotoNow(entry: StudioPhotoInput): Promise<StudioPhotoResult> {
  const spaceId = currentSpaceId();
  let prior: StudioPhoto[] = [];
  try {
    if (useLocalBackend()) return addLocal(spaceId, entry);
    try {
      prior = await readBackend(spaceId);
    } catch {
      return addLocal(spaceId, entry);
    }
    const photo = buildStudioPhoto(entry, new Set(prior.map((p) => p.id)));
    if (!photo) return { ok: false, photos: prior };
    const next = [...prior, photo].slice(-STUDIO_PHOTO_MAX_COUNT);
    try {
      await addToBackend(spaceId, photo, prior, next);
    } catch {
      return { ok: false, photos: prior };
    }
    return { ok: true, photos: next };
  } catch {
    return { ok: false, photos: prior };
  }
}

/**
 * Удалить одно фото (не все за ту же дату). Основной путь — по id; для
 * легаси-записей без id используется `index` и `current` (список из UI).
 * Никогда не бросает: `{ ok: false, photos: <прежний список> }` при сбое.
 */
export function deleteStudioPhoto(
  idOrPhoto: PhotoRef,
  index?: number,
  current?: StudioPhoto[],
): Promise<StudioPhotoResult> {
  return enqueue(() => deleteStudioPhotoNow(idOrPhoto, index, current));
}

async function deleteStudioPhotoNow(
  idOrPhoto: PhotoRef,
  index?: number,
  current?: StudioPhoto[],
): Promise<StudioPhotoResult> {
  const spaceId = currentSpaceId();
  let prior: StudioPhoto[] = [];
  try {
    if (useLocalBackend()) return deleteLocal(spaceId, idOrPhoto, index, current);
    try {
      prior = await readBackend(spaceId);
    } catch {
      return deleteLocal(spaceId, idOrPhoto, index, current);
    }
    const idx = locatePhotoIndex(prior, idOrPhoto, index, current);
    if (idx < 0) return { ok: false, photos: prior };
    const target = prior[idx];
    const next = prior.filter((_, i) => i !== idx);
    try {
      await removeFromBackend(spaceId, target.id, next);
    } catch {
      return { ok: false, photos: prior };
    }
    return { ok: true, photos: next };
  } catch {
    return { ok: false, photos: prior };
  }
}
