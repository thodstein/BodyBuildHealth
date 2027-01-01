/**
 * desktop-storage.ts — оценка локального хранилища и сводка видео подходов
 * для раздела «Данные → Хранилище» Windows-версии.
 *
 * Что здесь есть:
 *  • formatBytes — детерминированный формат размера (Б/КБ/МБ/ГБ или B/KB/MB/GB);
 *  • estimateLocalStorageBytes / summarizeLocalStorageByPrefix — подсчёт ключей
 *    и объёма localStorage в UTF-16 байтах (`(key.length + value.length) * 2`),
 *    с группировкой по префиксам (первое совпадение выигрывает, остальное — `*`);
 *  • listApproachVideos / deleteApproachVideo / pruneApproachVideos — сводка
 *    видео подходов из IndexedDB `he_pl_set_video_db` (object store `videos`).
 *    У `pl-set-video-store` нет публичного списка записей, поэтому чтение идёт
 *    напрямую по тому же object store (имена БД/store — экспортированные
 *    константы стора), а удаление — через его публичный `deleteSetVideoBlob`.
 *    Подписи берутся из ссылок `he_pl_set_video` (`idb:set-video/<id>`);
 *    устаревшие ссылки удалённых роликов подчищаются;
 *  • buildBackupVideoNotice — текст про видео в полной резервной копии: ролики
 *    входят в неё (JSON, в пределах лимита), при превышении — часть не войдёт.
 *
 * Все функции безопасны к ошибкам хранилища: при сбое/отсутствии API
 * возвращают нули/пустой список и никогда не бросают наружу.
 */
import { PL_SET_VIDEO_KEY, parseSetVideoStore } from '../engines/lms/pl-set-video.engine';
import {
  PL_SET_VIDEO_DB_NAME,
  PL_SET_VIDEO_STORE_NAME,
  PL_SET_VIDEO_URI_PREFIX,
  deleteSetVideoBlob,
} from './pl-set-video-store';

export type StorageLocale = 'ru' | 'en';

export type LocalStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'length' | 'key'>;

export interface LocalStorageEstimate {
  keys: number;
  bytes: number;
}

export interface LocalStoragePrefixSummary extends LocalStorageEstimate {
  prefix: string;
}

export interface DesktopApproachVideo {
  id: string;
  label: string;
  bytes: number;
  createdAt: number | null;
}

/** Фабрика сырых записей видео (для тестов/подмены источника). */
export type DesktopVideoRecordFactory = () => Promise<readonly unknown[] | null | undefined>;

export const OTHER_STORAGE_PREFIX = '*';
export const DAY_MS = 24 * 60 * 60 * 1000;

const VIDEO_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;
const IDB_READ_TIMEOUT_MS = 4000;

const BYTE_UNITS: Record<StorageLocale, readonly string[]> = {
  ru: ['Б', 'КБ', 'МБ', 'ГБ'],
  en: ['B', 'KB', 'MB', 'GB'],
};

/**
 * Размер в человекочитаемом виде: «0 Б», «512 Б», «1.5 КБ», «12.3 МБ», «2 ГБ».
 * Дробная часть — до 2 знаков (< 10), до 1 знака (10–99), без дробной (≥ 100);
 * хвостовые нули срезаются. Десятичный разделитель — всегда точка (не зависит
 * от локали ICU); локализуются только единицы (ru/en).
 */
export function formatBytes(bytes: number, locale: StorageLocale = 'ru'): string {
  const units = BYTE_UNITS[locale === 'en' ? 'en' : 'ru'];
  const value = typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (value < 1024) return `${Math.round(value)} ${units[0]}`;
  let scaled = value;
  let unit = 0;
  while (scaled >= 1024 && unit < units.length - 1) {
    scaled /= 1024;
    unit += 1;
  }
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  let text = scaled.toFixed(digits);
  if (digits > 0) {
    text = text.replace(/\.?0+$/, '');
    if (!text) text = '0';
  }
  return `${text} ${units[unit]}`;
}

function resolveStorage(storage?: LocalStorageLike | null): LocalStorageLike | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function entryBytes(key: string, value: string | null): number {
  return (key.length + (value ? value.length : 0)) * 2;
}

function safeKeyCount(storage: LocalStorageLike): number {
  const raw = Number(storage.length);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

/**
 * Оценка localStorage: число ключей и суммарный объём в байтах UTF-16
 * (`(key.length + value.length) * 2`). При исключении/отсутствии storage —
 * `{ keys: 0, bytes: 0 }`.
 */
export function estimateLocalStorageBytes(storage?: LocalStorageLike | null): LocalStorageEstimate {
  try {
    const target = resolveStorage(storage);
    if (!target) return { keys: 0, bytes: 0 };
    const count = safeKeyCount(target);
    let keys = 0;
    let bytes = 0;
    for (let index = 0; index < count; index += 1) {
      const key = target.key(index);
      if (typeof key !== 'string') continue;
      const value = target.getItem(key);
      keys += 1;
      bytes += entryBytes(key, typeof value === 'string' ? value : null);
    }
    return { keys, bytes };
  } catch {
    return { keys: 0, bytes: 0 };
  }
}

/**
 * Группировка localStorage по префиксам: ключ попадает в первый совпавший
 * префикс из списка; всё остальное — в бакет `*` (прочее/other). В результате
 * всегда есть строка на каждый уникальный префикс (даже с нулями) и строка `*`
 * последней. Ошибки чтения дают нулевые бакеты.
 */
export function summarizeLocalStorageByPrefix(
  storage: LocalStorageLike | null | undefined,
  prefixes: readonly string[],
): LocalStoragePrefixSummary[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(prefixes) ? prefixes : []) {
    const prefix = typeof raw === 'string' ? raw : '';
    if (!prefix || prefix === OTHER_STORAGE_PREFIX || seen.has(prefix)) continue;
    seen.add(prefix);
    ordered.push(prefix);
  }
  const buckets = new Map<string, LocalStorageEstimate>();
  for (const prefix of ordered) buckets.set(prefix, { keys: 0, bytes: 0 });
  const other: LocalStorageEstimate = { keys: 0, bytes: 0 };
  try {
    const target = resolveStorage(storage);
    if (target) {
      const count = safeKeyCount(target);
      for (let index = 0; index < count; index += 1) {
        const key = target.key(index);
        if (typeof key !== 'string') continue;
        const value = target.getItem(key);
        const bytes = entryBytes(key, typeof value === 'string' ? value : null);
        let bucket: LocalStorageEstimate = other;
        for (const prefix of ordered) {
          if (key.startsWith(prefix)) {
            bucket = buckets.get(prefix) as LocalStorageEstimate;
            break;
          }
        }
        bucket.keys += 1;
        bucket.bytes += bytes;
      }
    }
  } catch {
    for (const prefix of ordered) buckets.set(prefix, { keys: 0, bytes: 0 });
    other.keys = 0;
    other.bytes = 0;
  }
  const rows: LocalStoragePrefixSummary[] = ordered.map((prefix) => ({
    prefix,
    ...(buckets.get(prefix) as LocalStorageEstimate),
  }));
  rows.push({ prefix: OTHER_STORAGE_PREFIX, ...other });
  return rows;
}

interface VideoRefLabel {
  label: string;
  createdAt: number | null;
}

function cleanLabel(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 160);
}

function readVideoRefLabels(): Map<string, VideoRefLabel> {
  const map = new Map<string, VideoRefLabel>();
  try {
    const storage = resolveStorage();
    const raw = storage?.getItem(PL_SET_VIDEO_KEY) ?? null;
    const store = parseSetVideoStore(raw);
    for (const item of store.items) {
      const uri = String(item.uri ?? '').trim();
      if (!uri.startsWith(PL_SET_VIDEO_URI_PREFIX)) continue;
      const id = uri.slice(PL_SET_VIDEO_URI_PREFIX.length);
      if (!VIDEO_ID_RE.test(id)) continue;
      const label = cleanLabel(`${item.date} · ${item.exercise} · #${item.setNumber}`);
      const parsed = Date.parse(item.createdAt);
      map.set(id, {
        label: label || id,
        createdAt: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
      });
    }
  } catch {
    /* битый localStorage не должен ломать сводку */
  }
  return map;
}

function normalizeVideoRecord(raw: unknown, labels: Map<string, VideoRefLabel>): DesktopApproachVideo | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const id = typeof source.id === 'string' ? source.id.trim() : '';
  if (!VIDEO_ID_RE.test(id) || id.includes('..')) return null;
  const ref = labels.get(id);
  let bytes = 0;
  const sizeRaw = Number(source.size);
  if (typeof source.size === 'number' && Number.isFinite(sizeRaw) && sizeRaw > 0) {
    bytes = Math.round(sizeRaw);
  } else {
    const blob = source.blob as { size?: unknown } | null | undefined;
    const blobSize = blob && typeof blob === 'object' ? Number(blob.size) : NaN;
    if (Number.isFinite(blobSize) && blobSize > 0) bytes = Math.round(blobSize);
  }
  let createdAt: number | null = null;
  const createdRaw = Number(source.createdAt);
  if (typeof source.createdAt === 'number' && Number.isFinite(createdRaw) && createdRaw > 0) {
    createdAt = Math.floor(createdRaw);
  } else if (ref && ref.createdAt !== null) {
    createdAt = ref.createdAt;
  }
  const slot = typeof source.slot === 'string' ? cleanLabel(source.slot.replace(/\|/g, ' · ')) : '';
  const label = ref?.label || slot || id;
  return { id, label, bytes, createdAt };
}

/** Чтение записей видео из IndexedDB `he_pl_set_video_db` → `videos`. */
function readIndexedDbVideoRecords(): Promise<unknown[]> {
  return new Promise((resolve) => {
    let settled = false;
    let db: IDBDatabase | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (rows: unknown[]) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      try {
        db?.close();
      } catch {
        /* соединение уже закрыто */
      }
      resolve(rows);
    };
    timer = setTimeout(() => finish([]), IDB_READ_TIMEOUT_MS);
    try {
      if (typeof indexedDB === 'undefined') {
        finish([]);
        return;
      }
      const req = indexedDB.open(PL_SET_VIDEO_DB_NAME);
      req.onupgradeneeded = () => {
        try {
          const upgradeDb = req.result;
          if (upgradeDb && !upgradeDb.objectStoreNames.contains(PL_SET_VIDEO_STORE_NAME)) {
            upgradeDb.createObjectStore(PL_SET_VIDEO_STORE_NAME, { keyPath: 'id' });
          }
        } catch {
          /* схема создастся самим стором при первой записи */
        }
      };
      req.onerror = () => finish([]);
      req.onblocked = () => finish([]);
      req.onsuccess = () => {
        db = req.result;
        try {
          if (!db.objectStoreNames.contains(PL_SET_VIDEO_STORE_NAME)) {
            finish([]);
            return;
          }
          const tx = db.transaction(PL_SET_VIDEO_STORE_NAME, 'readonly');
          const allReq = tx.objectStore(PL_SET_VIDEO_STORE_NAME).getAll();
          allReq.onsuccess = () => {
            finish(Array.isArray(allReq.result) ? allReq.result : []);
          };
          allReq.onerror = () => finish([]);
          tx.onerror = () => finish([]);
          tx.onabort = () => finish([]);
        } catch {
          finish([]);
        }
      };
    } catch {
      finish([]);
    }
  });
}

/**
 * Сводка видео подходов: `{ id, label, bytes, createdAt }`, новые первыми.
 * `factory` подменяет источник сырых записей (тесты); по умолчанию — IndexedDB.
 * Ошибки чтения → пустой список.
 */
export async function readVideoStoreSummary(factory?: DesktopVideoRecordFactory): Promise<DesktopApproachVideo[]> {
  try {
    const labels = readVideoRefLabels();
    const rawRows = await (factory ? factory() : readIndexedDbVideoRecords());
    const rows = Array.isArray(rawRows) ? rawRows : [];
    const seen = new Set<string>();
    const out: DesktopApproachVideo[] = [];
    for (const row of rows) {
      const video = normalizeVideoRecord(row, labels);
      if (!video || seen.has(video.id)) continue;
      seen.add(video.id);
      out.push(video);
    }
    out.sort((a, b) => {
      const at = a.createdAt ?? -1;
      const bt = b.createdAt ?? -1;
      if (bt !== at) return bt - at;
      return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
    });
    return out;
  } catch {
    return [];
  }
}

/** Публичный список видео подходов (пустой список при любой ошибке). */
export async function listApproachVideos(): Promise<DesktopApproachVideo[]> {
  try {
    return await readVideoStoreSummary();
  } catch {
    return [];
  }
}

function removeVideoRefs(ids: readonly string[]): void {
  if (!ids.length) return;
  try {
    const storage = resolveStorage();
    if (!storage) return;
    const raw = storage.getItem(PL_SET_VIDEO_KEY);
    if (!raw) return;
    const store = parseSetVideoStore(raw);
    const drop = new Set(ids);
    const kept = store.items.filter((item) => {
      const uri = String(item.uri ?? '').trim();
      if (!uri.startsWith(PL_SET_VIDEO_URI_PREFIX)) return true;
      const id = uri.slice(PL_SET_VIDEO_URI_PREFIX.length);
      return !drop.has(id);
    });
    if (kept.length === store.items.length) return;
    storage.setItem(PL_SET_VIDEO_KEY, JSON.stringify({ version: 1, items: kept }));
  } catch {
    /* квота/недоступный storage — не повод падать */
  }
}

/**
 * Удалить ролик по id (или ссылке `idb:set-video/<id>`) через
 * `deleteSetVideoBlob`; заодно убирает ссылку из `he_pl_set_video`.
 * true — запись существовала и удалена.
 */
export async function deleteApproachVideo(id: string): Promise<boolean> {
  const clean = typeof id === 'string' ? id.trim() : '';
  if (!clean || clean.length > 256) return false;
  const rawId = clean.startsWith(PL_SET_VIDEO_URI_PREFIX) ? clean.slice(PL_SET_VIDEO_URI_PREFIX.length) : clean;
  if (!VIDEO_ID_RE.test(rawId) || rawId.includes('..')) return false;
  try {
    const removed = await deleteSetVideoBlob(rawId);
    if (!removed) return false;
    removeVideoRefs([rawId]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Удалить ролики старше `keepDays` дней (по `createdAt`). Записи без
 * `createdAt` не трогаем (возраст неизвестен). Некорректный `keepDays` (≤ 0,
 * NaN) — ничего не удаляем. Возвращает число удалённых записей.
 */
export async function pruneApproachVideos(keepDays: number, now?: number): Promise<number> {
  const days = typeof keepDays === 'number' ? keepDays : NaN;
  if (!Number.isFinite(days) || days <= 0) return 0;
  const current = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const cutoff = current - days * DAY_MS;
  try {
    const videos = await readVideoStoreSummary();
    const removedIds: string[] = [];
    for (const video of videos) {
      if (video.createdAt === null || !Number.isFinite(video.createdAt)) continue;
      if (video.createdAt >= cutoff) continue;
      try {
        if (await deleteSetVideoBlob(video.id)) removedIds.push(video.id);
      } catch {
        /* отдельный сбойный ролик не останавливает очистку */
      }
    }
    if (removedIds.length) removeVideoRefs(removedIds);
    return removedIds.length;
  } catch {
    return 0;
  }
}

/** Опции текста о видео в резервной копии. */
export interface BackupVideoNoticeOptions {
  /** Часть видео не влезла в лимит размера копии (`approachVideosOmitted`). */
  omitted?: boolean;
}

/**
 * Текст для баннера про видео подходов и полную резервную копию: ролики
 * ВХОДЯТ в копию (JSON, base64) в пределах лимита объёма; очень большие
 * архивы могут не уместиться. При `opts.omitted === true` честно говорит, что
 * часть видео в лимит не войдёт/не вошла. Для `videoCount <= 0` — пустая строка.
 */
export function buildBackupVideoNotice(
  videoCount: number,
  locale: StorageLocale,
  opts?: BackupVideoNoticeOptions,
): string {
  const count = Number.isFinite(videoCount) && videoCount > 0 ? Math.floor(videoCount) : 0;
  if (count <= 0) return '';
  const omitted = opts?.omitted === true;
  if (locale === 'en') {
    return omitted
      ? `Approach videos (${count}) go into the full backup (JSON), but some will not fit the size limit and will be skipped.`
      : `Approach videos (${count}) go into the full backup (JSON); very large archives may not fit the size limit.`;
  }
  return omitted
    ? `Видео подходов (${count}) входят в полную резервную копию (JSON), но часть не уместится в лимит и не войдёт.`
    : `Видео подходов (${count}) входят в полную резервную копию (JSON); очень большие архивы могут не уместиться в лимит.`;
}
