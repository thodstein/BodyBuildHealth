import { db, STORES, deleteSpaceDatabases, deleteWeightPhotoDatabase, readSpaceStores, writeSpaceStores } from './db';
import * as dbApi from './db';
import { listWeightPhotosFor, saveWeightPhotosFor, type WeightPhotoRecord } from '../engines/weight-photo-store';
import {
  STUDIO_PHOTO_MAX_COUNT,
  clearAllStudioPhotos,
  isStudioPhotoLocalFallback,
  isStudioPhotoMemoryBackend,
  listStudioPhotosSnapshot,
  saveStudioPhotosSnapshot,
  type StudioPhoto,
} from '../engines/studios/photo-store';
import {
  clearAllReportPhotos,
  getReportPhotosSnapshot,
  isReportPhotoMemoryBackend,
  isValidReportPhotoCandidate,
  saveReportPhotosFor,
} from '../engines/report-photo-store';
import type { ProgressPhoto } from '../engines/comprehensive-report.engine';
import {
  DATA_SPACE_KEY,
  DEVICE_SALT_KEY,
  HOME_SPACE_ID,
  _resetDataSpaceCache,
  clearAllSessionStorage,
  clearSessionSpaceData,
  clearSpaceData,
  currentSpaceId,
  deviceRawOrFallback,
  isDeviceLevelKey,
  isPhysicalSpaceKey,
  parseRegistry,
  rawKeys,
  readRegistryFromStorage,
  removePhysicalKey,
  toLogicalKey,
  writeRegistryToStorage,
} from './data-space';
import { requestSpacePurge } from './space-purge';
import { listLiveSpaceTokens } from './space-tokens';
import {
  base64ToBytes,
  bytesToBase64,
  deleteAllNoteMedia,
  listNoteMedia,
  noteMediaBytes,
  saveNoteMedia,
} from '../engines/note-media-store';
import { clearAllSetVideoBlobs, listSetVideoBlobsStrict, restoreSetVideoBlob } from './pl-set-video-store';

/** Сырое хранилище: бэкап и полная очистка обязаны видеть все пространства. */
function rawLs() {
  return deviceRawOrFallback(localStorage as unknown as Parameters<typeof deviceRawOrFallback>[0]);
}

export const BACKUP_VERSION = '3.0';

/**
 * Потолок на фото в файле. Фото веса — data URL в base64, и в JSON они
 * раздуваются ещё сильнее; на телефоне `JSON.stringify` такого объёма уже
 * рискует упасть по памяти. Если фото больше лимита — они не попадут в файл
 * целиком (не «часть»), и сводка скажет об этом прямо.
 */
export const MAX_BACKUP_PHOTO_BYTES = 32 * 1024 * 1024;

/**
 * Потолок на вложения заметок в файле копии (в символах base64, то есть
 * примерно в байтах файла). Голос и фото тяжёлые, а файл целиком читается в
 * память при восстановлении (`JSON.parse`), поэтому ограничение честное и с
 * явным флагом «не вошло». 20 МБ выбраны так, чтобы худший случай (32 МБ фото
 * веса + вложения + ключи) оставался ниже лимита чтения копии в 60 МБ.
 */
export const MAX_BACKUP_NOTE_MEDIA_BYTES = 20 * 1024 * 1024;

/**
 * Потолок на видео подходов (desktop, IndexedDB `he_pl_set_video_db`) в файле
 * копии — по СУММЕ СЫРЫХ байт blob'ов. В JSON видео лежат base64 (+33 %
 * объёма), поэтому 24 МБ сырых ≈ 32 МБ в файле: с вложениями заметок
 * (20 МБ) худший случай без фото — ~52 МБ, что влезает в лимит чтения файла
 * копии 60 МБ (`BACKUP_MAX_BYTES` в ProfileSettingsTab). Больший дефолт
 * (например 120 МБ) давал бы копию, которую UI не сможет прочитать при
 * восстановлении. Ролик, который не влезает в остаток лимита, не обрезается —
 * он пропускается, а `approachVideosOmitted` честно говорит «часть не вошла».
 */
export const MAX_BACKUP_APPROACH_VIDEO_BYTES = 24 * 1024 * 1024;

/**
 * Общий бюджет бинарных данных в файле полной копии — по сумме длин
 * payload-строк (base64/`data:`-URL) всех разделов: фото веса, фото студии,
 * фото отчётов, вложения заметок и видео подходов. Отдельные лимиты категорий
 * (32 МБ фото, 20 МБ вложений, 24 МиБ сырых видео ≈ 32 МБ base64) в сумме
 * превышали бы лимит чтения копии в ProfileSettingsTab (`BACKUP_MAX_BYTES` =
 * 60 МБ), и собственная копия оказалась бы нечитаемой. При превышении этого
 * бюджета элементы выкидываются с конца в порядке приоритета
 * `approachVideos` → `reportPhotos` → `studioPhotos` → `noteMedia` → `photos`
 * с соответствующим флагом `*Omitted: true`.
 */
export const MAX_BACKUP_TOTAL_BASE64_BYTES = 48 * 1024 * 1024;

/**
 * Сколько фото отчётов хранит одно пространство (`MAX_PHOTOS` в
 * `report-photo-store.ts`). Файл с большим списком — повреждённый/правленый
 * руками: отклоняем целиком, а не обрезаем молча (иначе счётчик «записано»
 * врал бы, а часть фото пропадала бы без предупреждения).
 */
export const REPORT_PHOTO_MAX_COUNT = 4;

/** Вложение заметки в файле копии: метаданные + байты в base64. */
export interface NoteMediaBackupRecord {
  id: string;
  noteId: string;
  kind: 'photo' | 'audio' | 'pdf' | 'scan';
  mime: string;
  size: number;
  durationMs?: number;
  name?: string;
  createdAt: number;
  /** Байты файла в base64 (переживают JSON без потерь). */
  data: string;
}

/**
 * Видео подхода в файле копии: id из ссылки `idb:set-video/<id>`, метаданные
 * и байты в base64. Метка слота/время создания — если известны в записи.
 */
export interface ApproachVideoBackupRecord {
  id: string;
  mime: string;
  size: number;
  /** Байты видео в base64 (переживают JSON без потерь). */
  data: string;
  /** Момент создания (UTC-мс), если известен. */
  createdAt?: number;
  /** Метка слота (`дата|упражнение|подход`), если известна. */
  slot?: string;
}

/** Вид вложения из бэкапа (старые копии знали только photo/audio). */
const backupMediaKind = (v: unknown): NoteMediaBackupRecord['kind'] =>
  v === 'audio' ? 'audio' : v === 'pdf' ? 'pdf' : v === 'scan' ? 'scan' : 'photo';

export interface AppBackup {
  app: 'health-engine';
  version: string;
  createdAt: string; // ISO timestamp
  /**
   * Легаси-поле (формат 1.0): база ТОГО пространства, в котором делали экспорт.
   * Читается старыми версиями приложения и пишется в домашнюю базу при
   * восстановлении файла, где нет `spaceStores`.
   */
  stores: Record<string, any[]>;
  /**
   * База каждого пространства: `{ home: {…}, '<spaceId>': {…} }`. Без этого
   * бэкап уносил бы тренировки и анализы только открытого атлета — а остальные
   * после смены телефона терялись бы.
   */
  spaceStores?: Record<string, Record<string, any[]>>;
  /**
   * Фото веса по пространствам (формат 3.0). Они лежат в отдельной базе
   * IndexedDB, в `spaceStores` не попадают — без этого поля «полная копия»
   * молча теряла бы фото при смене телефона.
   */
  photoStores?: Record<string, WeightPhotoRecord[]>;
  /** Фото не влезли по объёму: пустой `photoStores` значит «не смогли», а не «фото не было». */
  photosOmitted?: boolean;
  /**
   * Фото прогресса студии восстановления по пространствам (формат 3.0+): лежат
   * в отдельной базе IndexedDB, в `spaceStores` не попадают.
   */
  studioPhotoStores?: Record<string, StudioPhoto[]>;
  /** Фото студии не влезли по объёму (или хранилище не прочиталось). */
  studioPhotosOmitted?: boolean;
  /**
   * Фото прогресса комплексного отчёта по пространствам (формат 3.0+): лежат
   * в отдельной базе IndexedDB `he_report_photos_db*`, в `spaceStores` не попадают.
   */
  reportPhotoStores?: Record<string, ProgressPhoto[]>;
  /** Фото отчётов не влезли по объёму (или хранилище не прочиталось). */
  reportPhotosOmitted?: boolean;
  /**
   * Вложения заметок (фото/голос) — третья отдельная база. Без этого поля
   * после переноса на новый телефон заметка приезжала бы с метаданными
   * вложений и пустым хранилищем, то есть «Фото не найдено».
   */
  noteMedia?: NoteMediaBackupRecord[];
  /** Вложения не влезли по объёму — так же честно, как `photosOmitted`. */
  noteMediaOmitted?: boolean;
  /**
   * Видео подходов (desktop, IndexedDB `he_pl_set_video_db`) в base64. Без
   * этого поля «полная копия» теряла бы ролики, а восстановленные ссылки
   * `idb:set-video/<id>` в `he_pl_set_video` вели бы в пустоту. Пустой массив —
   * «видео не было» (поле присутствует в новых копиях всегда).
   */
  approachVideos?: ApproachVideoBackupRecord[];
  /** Часть видео не вошла в лимит объёма файла (или хранилище не прочиталось). */
  approachVideosOmitted?: boolean;
  localStorage: Record<string, string>;
}

const EMPTY_STORES = (): Record<string, any[]> => {
  const out: Record<string, any[]> = {};
  for (const s of STORES) out[s] = [];
  return out;
};

/** Все пространства устройства: домашнее + атлеты из реестра. */
function allSpaceIds(): string[] {
  const ids = [HOME_SPACE_ID];
  try {
    for (const s of parseRegistry(rawLs().getItem(DATA_SPACE_KEY)).spaces) {
      if (s.id && s.id !== HOME_SPACE_ID) ids.push(s.id);
    }
  } catch {
    /* реестр недоступен — хотя бы домашнее пространство */
  }
  return Array.from(new Set(ids));
}

/**
 * Байты Blob'а для упаковки видео в base64. В jsdom/старом WebView
 * `Blob.arrayBuffer` может отсутствовать или падать — тогда читаем через
 * FileReader (тот же путь, что в note-media-store). null — прочитать не вышло.
 */
async function readBlobBytesForBackup(blob: Blob): Promise<Uint8Array | null> {
  try {
    if (typeof blob.arrayBuffer === 'function') {
      const buffer = await blob.arrayBuffer();
      if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
    }
  } catch {
    /* ниже FileReader */
  }
  if (typeof FileReader === 'undefined') return null;
  return new Promise<Uint8Array | null>((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result instanceof ArrayBuffer ? new Uint8Array(reader.result) : null);
      reader.onerror = () => resolve(null);
      reader.readAsArrayBuffer(blob);
    } catch {
      resolve(null);
    }
  });
}

function payloadStringLength(value: unknown): number {
  return typeof value === 'string' ? value.length : 0;
}

function weightPhotoStoresPayloadLength(stores: Record<string, WeightPhotoRecord[]>): number {
  let total = 0;
  for (const rows of Object.values(stores)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || !Array.isArray(row.photos)) continue;
      for (const photo of row.photos) total += payloadStringLength(photo);
    }
  }
  return total;
}

function studioPhotoStoresPayloadLength(stores: Record<string, StudioPhoto[]>): number {
  let total = 0;
  for (const photos of Object.values(stores)) {
    if (!Array.isArray(photos)) continue;
    for (const photo of photos) total += payloadStringLength(photo?.src);
  }
  return total;
}

function reportPhotoStoresPayloadLength(stores: Record<string, ProgressPhoto[]>): number {
  let total = 0;
  for (const photos of Object.values(stores)) {
    if (!Array.isArray(photos)) continue;
    for (const photo of photos) total += payloadStringLength(photo?.dataUrl);
  }
  return total;
}

function noteMediaPayloadLength(list: NoteMediaBackupRecord[]): number {
  let total = 0;
  for (const item of list) total += payloadStringLength(item?.data);
  return total;
}

function approachVideosPayloadLength(list: ApproachVideoBackupRecord[]): number {
  let total = 0;
  for (const item of list) total += payloadStringLength(item?.data);
  return total;
}

/** Выкинуть последний photo-payload из фото веса; null — выкидывать больше нечего. */
function dropLastWeightPhotoPayload(stores: Record<string, WeightPhotoRecord[]>): number | null {
  const spaceIds = Object.keys(stores);
  for (let i = spaceIds.length - 1; i >= 0; i -= 1) {
    const spaceId = spaceIds[i];
    const rows = stores[spaceId];
    if (!Array.isArray(rows)) {
      delete stores[spaceId];
      continue;
    }
    while (rows.length > 0) {
      const row = rows[rows.length - 1];
      if (!row || !Array.isArray(row.photos) || row.photos.length === 0) {
        rows.pop();
        continue;
      }
      const dropped = row.photos.pop();
      if (row.photos.length === 0) rows.pop();
      if (rows.length === 0) delete stores[spaceId];
      return payloadStringLength(dropped);
    }
    delete stores[spaceId];
  }
  return null;
}

/** Выкинуть последний элемент из map «пространство → массив»; null — всё пусто. */
function dropLastFromArrayMap<T>(map: Record<string, T[]>, payloadOf: (item: T | undefined) => number): number | null {
  const spaceIds = Object.keys(map);
  for (let i = spaceIds.length - 1; i >= 0; i -= 1) {
    const spaceId = spaceIds[i];
    const rows = map[spaceId];
    if (!Array.isArray(rows) || rows.length === 0) {
      delete map[spaceId];
      continue;
    }
    const item = rows.pop();
    if (rows.length === 0) delete map[spaceId];
    return payloadOf(item);
  }
  return null;
}

function dropLastFlatPayload<T>(list: T[], payloadOf: (item: T | undefined) => number): number | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  return payloadOf(list.pop());
}

/**
 * Подогнать суммарную длину бинарных payload'ов под общий бюджет, выкидывая
 * элементы с конца в порядке приоритета: видео подходов → фото отчётов →
 * фото студии → вложения заметок → фото веса. Возвращает, какие разделы
 * затронуты (им ставится `*Omitted: true`).
 */
function trimBackupBinaryPayloads(args: {
  photoStores: Record<string, WeightPhotoRecord[]>;
  studioPhotoStores: Record<string, StudioPhoto[]>;
  reportPhotoStores: Record<string, ProgressPhoto[]>;
  noteMedia: NoteMediaBackupRecord[];
  approachVideos: ApproachVideoBackupRecord[];
  maxBytes: number;
}): {
  photos: boolean;
  studioPhotos: boolean;
  reportPhotos: boolean;
  noteMedia: boolean;
  approachVideos: boolean;
} {
  const { photoStores, studioPhotoStores, reportPhotoStores, noteMedia, approachVideos, maxBytes } = args;
  let total =
    weightPhotoStoresPayloadLength(photoStores) +
    studioPhotoStoresPayloadLength(studioPhotoStores) +
    reportPhotoStoresPayloadLength(reportPhotoStores) +
    noteMediaPayloadLength(noteMedia) +
    approachVideosPayloadLength(approachVideos);
  const dropped = {
    photos: false,
    studioPhotos: false,
    reportPhotos: false,
    noteMedia: false,
    approachVideos: false,
  };
  const dropUntilFits = (dropOne: () => number | null, mark: () => void): void => {
    while (total > maxBytes) {
      const removedLength = dropOne();
      if (removedLength === null) break;
      total -= removedLength;
      mark();
    }
  };
  dropUntilFits(
    () => dropLastFlatPayload(approachVideos, (item) => payloadStringLength(item?.data)),
    () => {
      dropped.approachVideos = true;
    },
  );
  dropUntilFits(
    () => dropLastFromArrayMap(reportPhotoStores, (photo) => payloadStringLength(photo?.dataUrl)),
    () => {
      dropped.reportPhotos = true;
    },
  );
  dropUntilFits(
    () => dropLastFromArrayMap(studioPhotoStores, (photo) => payloadStringLength(photo?.src)),
    () => {
      dropped.studioPhotos = true;
    },
  );
  dropUntilFits(
    () => dropLastFlatPayload(noteMedia, (item) => payloadStringLength(item?.data)),
    () => {
      dropped.noteMedia = true;
    },
  );
  dropUntilFits(
    () => dropLastWeightPhotoPayload(photoStores),
    () => {
      dropped.photos = true;
    },
  );
  return dropped;
}

export async function collectBackup(opts?: {
  maxPhotoBytes?: number;
  maxNoteMediaBytes?: number;
  maxApproachVideoBytes?: number;
  maxTotalBinaryBytes?: number;
}): Promise<AppBackup> {
  await db.init();
  const spaceIds = allSpaceIds();
  // База каждого пространства: атлеты живут в своих базах IndexedDB.
  const spaceStores: Record<string, Record<string, any[]>> = {};
  for (const spaceId of spaceIds) {
    const data = await readSpaceStores(spaceId);
    const hasRecords = Object.values(data).some((records) => records.length > 0);
    if (hasRecords) spaceStores[spaceId] = data;
  }
  // Легаси-поле — база открытого пространства (так его прочитают старые версии).
  const current = currentSpaceId();
  const stores = spaceStores[current] ?? (current !== HOME_SPACE_ID ? await readSpaceStores(current) : EMPTY_STORES());

  const local: Record<string, string> = {};
  // Перечисляем СЫРЫЕ ключи: бэкап должен унести все пространства (атлетов),
  // а не только то, в котором сейчас открыто приложение. Ключи атлетов уже
  // физические (`he_ath_…__…`), поэтому восстановление кладёт их на место.
  const raw = rawLs();
  for (const k of rawKeys(raw)) {
    // Соль шифрования IndexedDB не начинается с `he_`, но без неё после
    // восстановления часть записей не расшифруется (secureDB упадёт в plaintext).
    if (!k.startsWith('he_') && k !== DEVICE_SALT_KEY) continue;
    // Сессия/биометрия/PIN/токены синхронизации/идентификатор устройства —
    // свойства ЭТОГО телефона, а не пользовательские данные. В файл они не
    // попадают: копия не должна уносить секреты и не должна перетирать их при
    // восстановлении (старые файлы могут их содержать — importBackup их игнорирует).
    if (isRestorePreservedKey(k) && k !== DEVICE_SALT_KEY) continue;
    try {
      local[k] = raw.getItem(k) || '';
    } catch {
      /* один сбойный ключ не должен срывать весь бэкап */
    }
  }

  // Фото веса — в отдельной базе на каждое пространство, поэтому в `spaceStores`
  // их нет. Считаем объём ДО того, как класть в файл: base64 в JSON тяжёлый.
  let photoStores: Record<string, WeightPhotoRecord[]> = {};
  let photoBytes = 0;
  let photosOmitted = false;
  for (const spaceId of spaceIds) {
    const rows = await listWeightPhotosFor(spaceId);
    if (!rows || !rows.length) continue;
    photoBytes += rows.reduce(
      (sum, r) => sum + r.photos.reduce((s, p) => s + (typeof p === 'string' ? p.length : 0), 0),
      0,
    );
    if (photoBytes > (opts?.maxPhotoBytes ?? MAX_BACKUP_PHOTO_BYTES)) {
      photosOmitted = true;
      break;
    }
    photoStores[spaceId] = rows;
  }
  if (photosOmitted) photoStores = {};

  // Фото студии восстановления — тоже отдельные базы на пространство.
  let studioPhotoStores: Record<string, StudioPhoto[]> = {};
  let studioPhotoBytes = 0;
  let studioPhotosOmitted = false;
  for (const spaceId of spaceIds) {
    let photos: StudioPhoto[] | null;
    try {
      photos = await listStudioPhotosSnapshot(spaceId);
    } catch {
      photos = null;
    }
    if (photos === null) {
      studioPhotosOmitted = true;
      studioPhotoStores = {};
      break;
    }
    if (!photos.length) continue;
    const sizeBytes = photos.reduce((sum, p) => sum + (typeof p.src === 'string' ? p.src.length : 0), 0);
    if (studioPhotoBytes + sizeBytes > (opts?.maxPhotoBytes ?? MAX_BACKUP_PHOTO_BYTES)) {
      studioPhotosOmitted = true;
      studioPhotoStores = {};
      break;
    }
    studioPhotoBytes += sizeBytes;
    studioPhotoStores[spaceId] = photos;
  }

  // Фото прогресса отчётов — тоже отдельные базы на пространство
  // (`he_report_photos_db*`). Сбой чтения/лимит — честный флаг omitted.
  let reportPhotoStores: Record<string, ProgressPhoto[]> = {};
  let reportPhotoBytes = 0;
  let reportPhotosOmitted = false;
  for (const spaceId of spaceIds) {
    let photos: ProgressPhoto[] | null;
    try {
      photos = await getReportPhotosSnapshot(spaceId);
    } catch {
      photos = null;
    }
    if (photos === null) {
      reportPhotosOmitted = true;
      reportPhotoStores = {};
      break;
    }
    if (!photos.length) continue;
    const sizeBytes = photos.reduce((sum, p) => sum + (typeof p.dataUrl === 'string' ? p.dataUrl.length : 0), 0);
    if (reportPhotoBytes + sizeBytes > (opts?.maxPhotoBytes ?? MAX_BACKUP_PHOTO_BYTES)) {
      reportPhotosOmitted = true;
      reportPhotoStores = {};
      break;
    }
    reportPhotoBytes += sizeBytes;
    reportPhotoStores[spaceId] = photos;
  }

  // Вложения заметок (фото/голос) — своя база уровня устройства. Считаем объём
  // ДО упаковки: base64-в-JSON тяжёлый, а восстановление читает файл целиком.
  let noteMedia: NoteMediaBackupRecord[] = [];
  let mediaBytesTotal = 0;
  let noteMediaOmitted = false;
  try {
    const listed = await listNoteMedia();
    // null — хранилище вложений не прочиталось: это потеря данных, а не «пусто».
    if (listed === null) noteMediaOmitted = true;
    const rows = listed ?? [];
    for (const row of rows) {
      const bytes = await noteMediaBytes(row);
      if (!bytes || bytes.byteLength === 0) {
        noteMediaOmitted = true;
        continue;
      }
      const payload = bytesToBase64(bytes);
      if (!payload) {
        noteMediaOmitted = true;
        continue;
      }
      // Считаем размер В ФАЙЛЕ (base64), а не сырые байты: иначе лимит файла
      // на 33 % оптимистичнее реальности.
      if (mediaBytesTotal + payload.length > (opts?.maxNoteMediaBytes ?? MAX_BACKUP_NOTE_MEDIA_BYTES)) {
        noteMediaOmitted = true;
        break;
      }
      mediaBytesTotal += payload.length;
      noteMedia.push({
        id: row.id,
        noteId: row.noteId || '',
        kind: backupMediaKind(row.kind),
        mime: row.mime || 'application/octet-stream',
        size: Number.isFinite(row.size) ? row.size : bytes.byteLength,
        ...(typeof row.durationMs === 'number' ? { durationMs: row.durationMs } : {}),
        ...(row.name ? { name: row.name } : {}),
        createdAt: Number.isFinite(row.createdAt) ? row.createdAt : Date.now(),
        data: payload,
      });
    }
  } catch {
    // Хранилище не читается — это не «вложений не было», но копию ломать нельзя.
    noteMedia = [];
    noteMediaOmitted = true;
  }
  if (noteMediaOmitted) noteMedia = [];

  // Видео подходов (desktop, IndexedDB `he_pl_set_video_db`) — уровень
  // устройства, как и вложения заметок. В файл кладём base64: JSON переживает
  // перенос без потерь. Лимит считаем по СЫРЫМ байтам роликов (base64 в файле
  // занимает ещё +33 %). Ролик, который не влезает в остаток лимита, не
  // обрезаем — пропускаем и ставим `approachVideosOmitted`, как у фото.
  // Новые ролики (по createdAt) идут первыми: при нехватке места уцелеют
  // последние записи. `approachVideos: []` в копии значит «видео не было».
  let approachVideos: ApproachVideoBackupRecord[] = [];
  let approachVideoBytes = 0;
  let approachVideosOmitted = false;
  try {
    // Строгое чтение: сбой IDB (а не «видео нет») обязан стать omitted, иначе
    // копия молча уехала бы без роликов и с виду была бы полной.
    const listedVideos = await listSetVideoBlobsStrict();
    if (listedVideos.error) {
      approachVideos = [];
      approachVideosOmitted = true;
    } else {
      const entries = Array.isArray(listedVideos.entries) ? listedVideos.entries : [];
      const rawMaxVideoBytes = opts?.maxApproachVideoBytes;
      const maxVideoBytes =
        typeof rawMaxVideoBytes === 'number' && Number.isFinite(rawMaxVideoBytes) && rawMaxVideoBytes >= 0
          ? rawMaxVideoBytes
          : MAX_BACKUP_APPROACH_VIDEO_BYTES;
      const createdMs = (meta: Record<string, unknown> | undefined): number => {
        const raw = meta?.createdAt;
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      };
      const ordered = entries.slice().sort((a, b) => {
        const at = createdMs(a.meta);
        const bt = createdMs(b.meta);
        if (bt !== at) return bt - at;
        return String(a.id).localeCompare(String(b.id));
      });
      for (const entry of ordered) {
        try {
          if (!entry || typeof entry.id !== 'string') {
            approachVideosOmitted = true;
            continue;
          }
          const blob = entry.blob;
          if (!blob || typeof blob !== 'object' || typeof blob.size !== 'number' || !(blob.size > 0)) {
            approachVideosOmitted = true;
            continue;
          }
          const bytes = await readBlobBytesForBackup(blob);
          if (!bytes || bytes.byteLength === 0) {
            approachVideosOmitted = true;
            continue;
          }
          if (approachVideoBytes + bytes.byteLength > maxVideoBytes) {
            approachVideosOmitted = true;
            continue;
          }
          const payload = bytesToBase64(bytes);
          if (!payload) {
            approachVideosOmitted = true;
            continue;
          }
          const meta = entry.meta && typeof entry.meta === 'object' ? entry.meta : {};
          const mime =
            typeof meta.mime === 'string' && meta.mime.trim()
              ? meta.mime.trim().slice(0, 80)
              : String(blob.type || 'video/webm').slice(0, 80);
          const createdAt =
            typeof meta.createdAt === 'number' && Number.isFinite(meta.createdAt) && meta.createdAt > 0
              ? meta.createdAt
              : undefined;
          const slot = typeof meta.slot === 'string' && meta.slot.trim() ? meta.slot.trim().slice(0, 200) : undefined;
          approachVideoBytes += bytes.byteLength;
          approachVideos.push({
            id: entry.id,
            mime,
            size: bytes.byteLength,
            ...(createdAt !== undefined ? { createdAt } : {}),
            ...(slot ? { slot } : {}),
            data: payload,
          });
        } catch {
          // Один сбойный ролик не должен ронять всю копию — честно помечаем «не вошло».
          approachVideosOmitted = true;
        }
      }
    }
  } catch {
    // Хранилище видео не читается — это не «видео не было», но копию не ломаем.
    approachVideos = [];
    approachVideosOmitted = true;
  }

  // Общий бюджет бинарных данных: отдельные лимиты категорий в сумме могут
  // превысить лимит чтения файла копии. Режем с конца по приоритету и честно
  // помечаем затронутые разделы `*Omitted`.
  const rawTotalBinaryBytes = opts?.maxTotalBinaryBytes;
  const maxTotalBinaryBytes =
    typeof rawTotalBinaryBytes === 'number' && Number.isFinite(rawTotalBinaryBytes) && rawTotalBinaryBytes >= 0
      ? Math.floor(rawTotalBinaryBytes)
      : MAX_BACKUP_TOTAL_BASE64_BYTES;
  const droppedByBudget = trimBackupBinaryPayloads({
    photoStores,
    studioPhotoStores,
    reportPhotoStores,
    noteMedia,
    approachVideos,
    maxBytes: maxTotalBinaryBytes,
  });
  photosOmitted = photosOmitted || droppedByBudget.photos;
  studioPhotosOmitted = studioPhotosOmitted || droppedByBudget.studioPhotos;
  reportPhotosOmitted = reportPhotosOmitted || droppedByBudget.reportPhotos;
  noteMediaOmitted = noteMediaOmitted || droppedByBudget.noteMedia;
  approachVideosOmitted = approachVideosOmitted || droppedByBudget.approachVideos;

  return {
    app: 'health-engine',
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    stores,
    spaceStores,
    ...(Object.keys(photoStores).length ? { photoStores } : {}),
    ...(photosOmitted ? { photosOmitted: true } : {}),
    ...(Object.keys(studioPhotoStores).length ? { studioPhotoStores } : {}),
    ...(studioPhotosOmitted ? { studioPhotosOmitted: true } : {}),
    ...(Object.keys(reportPhotoStores).length ? { reportPhotoStores } : {}),
    ...(reportPhotosOmitted ? { reportPhotosOmitted: true } : {}),
    ...(noteMedia.length ? { noteMedia } : {}),
    ...(noteMediaOmitted ? { noteMediaOmitted: true } : {}),
    approachVideos,
    ...(approachVideosOmitted ? { approachVideosOmitted: true } : {}),
    localStorage: local,
  };
}

/**
 * «Забыть всех атлетов»: удалить данные всех пространств атлетов, не трогая
 * домашнее. Это НЕ `softClear` (он вычищает и собственные дневники тренера):
 * здесь человек закончил работу с людьми или отдаёт телефон, но свои данные
 * сохраняет.
 *
 * Пространства, к которым ЭТОТ телефон подключился по чужому коду (роль
 * `athlete`), остаются: это не «его атлеты». Стереть чужую облачную копию
 * кнопкой «забыть своих» нельзя — отключиться можно только осознанно, в карточке
 * «Телефон атлета».
 *
 * Возвращает число удалённых пространств — его показывают в подтверждении, а не
 * пишут «все данные удалены» без цифры.
 */
export async function forgetAllAthletes(): Promise<{ spaces: number }> {
  const reg = readRegistryFromStorage();
  const joined = new Set(
    listLiveSpaceTokens()
      .filter((r) => r.role === 'athlete')
      .map((r) => r.spaceId),
  );
  const ids = reg.spaces.filter((s) => s.id !== HOME_SPACE_ID && !joined.has(s.id)).map((s) => s.id);
  // Базы удаляем ДО локальных ключей и записи реестра: если IndexedDB откажет,
  // данные атлетов на телефоне останутся целиком, а реестр — прежним. Пока кэш
  // активного пространства прежний, `deleteSpaceDatabases` закроет соединение
  // этого пространства (иначе удаление упрётся в «блокировано»).
  if (ids.length) await deleteSpaceDatabases(ids);
  const raw = rawLs();
  for (const id of ids) {
    // Ключи чистим по префиксу, а не по наличию записи в реестре: осиротевшие
    // ключи (реестр переписывали) относятся к тому же человеку.
    clearSpaceData(raw, id);
    // Черновики в sessionStorage — тоже его данные.
    clearSessionSpaceData(id);
  }
  writeRegistryToStorage({
    ...reg,
    // Открытое подключённое пространство нельзя «выкинуть» молча: активность
    // остаётся на нём, иначе телефон прыгнет домой без объяснения.
    active: joined.has(reg.active) ? reg.active : HOME_SPACE_ID,
    spaces: reg.spaces.filter((s) => s.id === HOME_SPACE_ID || joined.has(s.id)),
  });
  // В облаке остались бы копии их дневников — «забыли» было бы правдой только
  // на этом телефоне.
  requestSpacePurge(ids);
  return { spaces: ids.length };
}

export function exportToJSON(b: AppBackup): string {
  return JSON.stringify(b, null, 2);
}

/**
 * Готовый файл копии: имя и текст. Само сохранение — забота UI: на веб это
 * скачивание, в APK — Documents + share (`core/apk-share`), и только там
 * известно, что сработало и что сказать пользователю.
 */
export async function backupFile(): Promise<{
  name: string;
  text: string;
  /** Что именно попало в файл: по этой сводке UI честно говорит про вложения. */
  info: ReturnType<typeof describeBackup>;
}> {
  const b = await collectBackup();
  return {
    name: `health-engine-backup-${b.createdAt.slice(0, 10)}.json`,
    text: exportToJSON(b),
    info: describeBackup(b),
  };
}

/**
 * Короткая сводка файла для подтверждения перед заменой: сколько пространств и
 * сколько записей в базе. Нужна, чтобы «восстановить» не было кнопкой-лотереей:
 * человек видит, что именно заменит его данные.
 */
export function describeBackup(b: AppBackup): {
  spaces: number;
  records: number;
  keys: number;
  /** Сколько фото веса войдёт (или вошло) в файл. */
  photos: number;
  photoBytes: number;
  /** Фото не влезли по объёму — это не то же самое, что «фото не было». */
  photosOmitted: boolean;
  /** Вложений заметок в файле и их суммарный объём в байтах. */
  noteMedia: number;
  noteMediaBytes: number;
  /** Вложения не влезли по объёму (или хранилище не читалось). */
  noteMediaOmitted: boolean;
  /** Фото студии в файле и их суммарный объём (поле есть, только если они есть). */
  studioPhotos?: number;
  studioPhotoBytes?: number;
  /** Фото студии не влезли по объёму (поле есть, только если это так). */
  studioPhotosOmitted?: boolean;
  /** Фото отчётов в файле и их суммарный объём (поле есть, только если они есть). */
  reportPhotos?: number;
  reportPhotoBytes?: number;
  /** Фото отчётов не влезли по объёму (поле есть, только если это так). */
  reportPhotosOmitted?: boolean;
  /** Видео подходов в файле и их суммарный объём в байтах (поле есть, только если они есть). */
  approachVideos?: number;
  approachVideoBytes?: number;
  /** Часть видео не вошла по лимиту (поле есть, только если это так). */
  approachVideosOmitted?: boolean;
  createdAt: string;
} {
  const safe: Partial<AppBackup> = isPlainRecord(b) ? (b as unknown as Partial<AppBackup>) : {};
  const fallbackStores = isPlainRecord(safe.stores) ? (safe.stores as Record<string, any[]>) : {};
  const spaceStores = isPlainRecord(safe.spaceStores)
    ? (safe.spaceStores as Record<string, Record<string, any[]>>)
    : {};
  const perSpace: Record<string, Record<string, any[]>> = Object.keys(spaceStores).length
    ? spaceStores
    : { [HOME_SPACE_ID]: fallbackStores };
  let records = 0;
  for (const stores of Object.values(perSpace)) {
    if (!isPlainRecord(stores)) continue;
    for (const arr of Object.values(stores)) {
      if (Array.isArray(arr)) records += arr.length;
    }
  }
  let photos = 0;
  let photoBytes = 0;
  const photoStoresRaw: unknown = safe.photoStores;
  if (isPlainRecord(photoStoresRaw)) {
    for (const rows of Object.values(photoStoresRaw)) {
      if (!Array.isArray(rows)) continue;
      for (const r of rows) {
        if (!isPlainRecord(r) || !Array.isArray(r.photos)) continue;
        photos += r.photos.length;
        for (const p of r.photos) if (typeof p === 'string') photoBytes += p.length;
      }
    }
  }
  let studioPhotos = 0;
  let studioPhotoBytes = 0;
  const studioPhotoStoresRaw: unknown = safe.studioPhotoStores;
  if (isPlainRecord(studioPhotoStoresRaw)) {
    for (const list of Object.values(studioPhotoStoresRaw)) {
      if (!Array.isArray(list)) continue;
      for (const p of list) {
        if (!isPlainRecord(p)) continue;
        studioPhotos += 1;
        if (typeof p.src === 'string') studioPhotoBytes += p.src.length;
      }
    }
  }
  let reportPhotos = 0;
  let reportPhotoBytes = 0;
  const reportPhotoStoresRaw: unknown = safe.reportPhotoStores;
  if (isPlainRecord(reportPhotoStoresRaw)) {
    for (const list of Object.values(reportPhotoStoresRaw)) {
      if (!Array.isArray(list)) continue;
      for (const p of list) {
        if (!isPlainRecord(p)) continue;
        reportPhotos += 1;
        if (typeof p.dataUrl === 'string') reportPhotoBytes += p.dataUrl.length;
      }
    }
  }
  let noteMediaCount = 0;
  let noteMediaBytes = 0;
  const noteMediaRaw: unknown = safe.noteMedia;
  const noteMediaList = Array.isArray(noteMediaRaw) ? noteMediaRaw : [];
  for (const m of noteMediaList) {
    if (!isPlainRecord(m) || typeof m.data !== 'string') continue;
    noteMediaCount += 1;
    // Длина base64 → байты: так считаем то, что реально лежит в файле.
    noteMediaBytes += Math.floor((m.data.length * 3) / 4);
  }
  let approachVideoCount = 0;
  let approachVideoBytes = 0;
  const approachVideosRaw: unknown = safe.approachVideos;
  const approachList = Array.isArray(approachVideosRaw) ? approachVideosRaw : [];
  for (const v of approachList) {
    if (!isPlainRecord(v) || typeof v.data !== 'string') continue;
    approachVideoCount += 1;
    // Длина base64 → байты с учётом паддинга '=': точнее, чем floor(len*3/4).
    const padding = v.data.endsWith('==') ? 2 : v.data.endsWith('=') ? 1 : 0;
    approachVideoBytes += Math.max(0, Math.floor((v.data.length * 3) / 4) - padding);
  }
  const localStorageRaw: unknown = safe.localStorage;
  return {
    spaces: Object.keys(perSpace).length,
    records,
    keys: isPlainRecord(localStorageRaw) ? Object.keys(localStorageRaw).length : 0,
    photos,
    photoBytes,
    photosOmitted: safe.photosOmitted === true,
    noteMedia: noteMediaCount,
    noteMediaBytes,
    noteMediaOmitted: safe.noteMediaOmitted === true,
    ...(studioPhotos > 0 ? { studioPhotos, studioPhotoBytes } : {}),
    ...(safe.studioPhotosOmitted === true ? { studioPhotosOmitted: true } : {}),
    ...(reportPhotos > 0 ? { reportPhotos, reportPhotoBytes } : {}),
    ...(safe.reportPhotosOmitted === true ? { reportPhotosOmitted: true } : {}),
    ...(approachVideoCount > 0 ? { approachVideos: approachVideoCount, approachVideoBytes } : {}),
    ...(safe.approachVideosOmitted === true ? { approachVideosOmitted: true } : {}),
    createdAt: typeof safe.createdAt === 'string' ? safe.createdAt : '',
  };
}

export function parseBackup(text: string): AppBackup {
  const b = JSON.parse(text);
  if (b?.app !== 'health-engine') {
    throw new Error('Неизвестный файл бэкапа');
  }
  return b as AppBackup;
}

/** Итог восстановления: UI обязан показать частичный сбой, а не «✅». */
export interface ImportBackupResult {
  ok: boolean;
  keysWritten: number;
  keysRemoved: number;
  /** Ключи, которые не удалось записать (например, квота localStorage). */
  failedKeys: string[];
  /** Старые ключи, которые не удалось удалить при замене. */
  failedRemovals: string[];
  photosWritten: number;
  /** Пары `spaceId/date`, которые не удалось записать. */
  failedPhotos: string[];
  studioPhotosWritten?: number;
  /** Пространства, чьи фото студии не удалось записать. */
  failedStudioPhotos?: string[];
  reportPhotosWritten?: number;
  /** Пространства, чьи фото отчётов не удалось записать. */
  failedReportPhotos?: string[];
  spacesRemoved: number;
  noteMediaWritten: number;
  noteMediaFailed: number;
  /** Восстановлено видео подходов (desktop, IndexedDB `he_pl_set_video_db`). */
  approachVideosWritten?: number;
  /** Видео, которые не удалось восстановить (битая запись); импорт не сорван. */
  approachVideosFailed?: number;
  /** Восстановление откатилось к состоянию до импорта: данные не изменены. */
  rolledBack?: boolean;
  /** Человекочитаемые причины всех сбоев; пусто — восстановление полное. */
  errors: string[];
}

/**
 * Ключи вне пользовательских данных: их отсутствие в файле не повод их стирать.
 * Это сессия/тема/биометрия/синк/черновики — свойства ЭТОГО устройства.
 */
const RESTORE_PRESERVED_KEYS = new Set<string>([
  DEVICE_SALT_KEY,
  'he_session_v2',
  'he_crypto_key',
  'he_last_active',
  'he_coach_lock',
  // PIN-замок заметок — свойство ЭТОГО устройства, как и PIN режима тренера:
  // в копию не попадает и при восстановлении не перезаписывается/не удаляется.
  'he_coach_notes_lock',
  'he_coach_space_tokens',
  'he_sync_tg_token_v1',
  'he_sync_meta_v1',
  'he_sync_meta_idb_v1',
  'he_sync_purge_pending_v1',
  'he_theme',
  'he_app_theme',
  'he_apk_theme_v1',
  'he_apk_accent_v1',
  'he_apk_system_hex_v1',
  'he_app_update_v1',
  'he_timer_sound_settings',
  'he_notification_log',
  'he_webauthn_cred_v1',
  'he_manual_onboarding_done',
  'he_lift_master_onboard_v1',
  'he_biometry_enabled',
  'he_biometry_lock',
  'he_note_media_key_v1',
  'he_reminders_v1',
  'he_sup_reminder_v1',
  'he_sup_reminder_state_v1',
  'he_pharma_remind_v1',
  'he_notify_prefs_v1',
  'he_notify_due_ids_v1',
  // Отслеживаемые id напоминаний единоборств: после restore cancel-only снимает
  // старые будильники 660000+, затем rescheduleStoredReminderAlarms пересоберёт
  // их под восстановленный профиль (как he_notify_due_ids_v1).
  'he_combat_reminder_ids_v1',
  // Напоминания протоколов и студий: префы и tracked id — свойства устройства
  // (как he_reminders_v1): не уезжают в копию, не перетираются из неё и не
  // удаляются restore-ом, иначе старые будильники остаются неотменяемыми.
  'he_protocol_reminders_v1',
  'he_protocol_reminder_ids_v1',
  'he_studio_reminders_v1',
  'he_studio_reminder_ids_v1',
  'he_device_id_v1',
  // X-03 AI-коуч (BYOK): API-ключ — секрет ЭТОГО устройства, как токен синка.
  // В файл копии не попадает (её пересылают/кладут в облако), при
  // восстановлении не перетирается и не удаляется.
  'he_ai_coach_v1',
  // D-31 AI-коуч BYOK (провайдер/модель/локальный API-ключ): как и legacy-ключ,
  // секрет ЭТОГО устройства — не уезжает в копию и не перетирается restore-ом.
  'he_ai_coach_byok_v1',
  // Windows-версия: device-level ключи из `core/data-space.ts` (замок входа
  // `he_desktop_lock_v1`, троттлинг попыток и настройки оболочки устройства).
  // Как и `he_coach_lock`, в копию не уезжают и при восстановлении не
  // перезаписываются/не удаляются: чужой PIN/замок не должен приехать из файла.
  // Префикс `he_desktop_` целиком не берём — пользовательские настройки
  // Windows-версии вне этого списка (например, шрифт статей) переносить можно.
  'he_desktop_lock_v1',
  'he_desktop_lock_throttle_v1',
  'he_desktop_nav_collapsed_v1',
  'he_desktop_density_v1',
  'he_desktop_glass_v1',
  'he_desktop_motion_v1',
  'he_desktop_workspace_v1',
  'he_desktop_recent_commands_v1',
  'he_desktop_workspaces_v1',
  'he_desktop_home_layout_v1',
  'he_desktop_keybindings_v1',
  'he_desktop_onboarding_v1',
  'he_desktop_whats_new_seen_v1',
  'he_desktop_ui_scale_v1',
  'he_desktop_theme_mode_v1',
  'he_desktop_sidebar_width_v1',
  'he_desktop_sidebar_groups_v1',
  'he_desktop_vertical_tabs_v1',
]);
const RESTORE_PRESERVED_PREFIXES = [
  'he_draft_',
  'he_sync_',
  'he_nav_',
  'he_admin_',
  'he_data_space_',
  'he_biometry_',
  'he_webauthn_',
];

function isBackupUserKey(key: string): boolean {
  return key.startsWith('he_') || key === DEVICE_SALT_KEY;
}

/**
 * Служебный/устройственный ключ, который нельзя удалять только потому, что его
 * нет в файле. Реестр пространств — исключение: если файл его не содержит,
 * восстановление возвращает домашнее пространство и убирает старых атлетов.
 */
function isRestorePreservedKey(key: string): boolean {
  if (key === DATA_SPACE_KEY) return false;
  const logical = toLogicalKey(key);
  if (logical === DATA_SPACE_KEY) return false;
  if (RESTORE_PRESERVED_KEYS.has(key) || RESTORE_PRESERVED_KEYS.has(logical)) return true;
  for (const prefix of RESTORE_PRESERVED_PREFIXES) {
    if (key.startsWith(prefix) || logical.startsWith(prefix)) return true;
  }
  return false;
}

function restoreErrorText(e: unknown): string {
  if (e instanceof Error) return e.message || e.name;
  return String(e ?? 'неизвестная ошибка');
}

/**
 * Удалить физический ключ при замене. `removePhysicalKey` уведомляет синк
 * (надгробие), но через живой шов трактует нефизический ключ как ключ АКТИВНОГО
 * пространства: домашний `he_weight_log` при открытом атлете удалил бы его
 * копию у атлета. Такие ключи удаляем напрямую из сырого хранилища.
 */
function removeRestoreKey(raw: ReturnType<typeof rawLs>, key: string, activeSpaceId: string = currentSpaceId()): void {
  const homeKeyWhileAthleteActive =
    activeSpaceId !== HOME_SPACE_ID && !isDeviceLevelKey(key) && !isPhysicalSpaceKey(key);
  if (homeKeyWhileAthleteActive) {
    raw.removeItem(key);
    return;
  }
  removePhysicalKey(raw, key);
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function validateStoreMap(v: unknown, path: string): string | null {
  if (!isPlainRecord(v)) return `поле ${path} должно быть объектом`;
  for (const [store, records] of Object.entries(v)) {
    if (!Array.isArray(records)) return `список ${path}.${store} должен быть массивом`;
  }
  return null;
}

/**
 * Проверка формы файла ДО любых удалений. Мало проверить `app` в parseBackup:
 * битый `spaceStores` раньше приводил к тому, что старые базы очищались, а
 * новые не записывались — «восстановление» уничтожало данные.
 */
function validateBackupShape(b: unknown): string | null {
  if (!isPlainRecord(b)) return 'в файле нет объекта копии';
  if (!isPlainRecord(b.localStorage)) return 'поле localStorage должно быть объектом';
  for (const [key, value] of Object.entries(b.localStorage)) {
    if (typeof value !== 'string') return `значение localStorage.${key} должно быть строкой`;
  }
  if (b.stores === undefined && b.spaceStores === undefined) {
    return 'в копии нет данных базы (stores/spaceStores)';
  }
  if (b.stores !== undefined) {
    const err = validateStoreMap(b.stores, 'stores');
    if (err) return err;
  }
  if (b.spaceStores !== undefined) {
    if (!isPlainRecord(b.spaceStores)) return 'поле spaceStores должно быть объектом';
    for (const [spaceId, stores] of Object.entries(b.spaceStores)) {
      const err = validateStoreMap(stores, `spaceStores.${spaceId}`);
      if (err) return err;
    }
  }
  if (b.photoStores !== undefined) {
    if (!isPlainRecord(b.photoStores)) return 'поле photoStores должно быть объектом';
    for (const [spaceId, rows] of Object.entries(b.photoStores)) {
      if (!Array.isArray(rows)) return `photoStores.${spaceId} должно быть массивом`;
      for (const row of rows) {
        if (!isPlainRecord(row) || typeof row.date !== 'string' || !Array.isArray(row.photos)) {
          return `photoStores.${spaceId} содержит строку без date/photos`;
        }
        if (row.photos.some((p) => typeof p !== 'string')) {
          return `photoStores.${spaceId}.${row.date}: photos должен быть списком строк`;
        }
      }
    }
  }
  if (b.studioPhotoStores !== undefined) {
    if (!isPlainRecord(b.studioPhotoStores)) return 'поле studioPhotoStores должно быть объектом';
    for (const [spaceId, photos] of Object.entries(b.studioPhotoStores)) {
      if (!Array.isArray(photos)) return `studioPhotoStores.${spaceId} должно быть массивом`;
      if (photos.length > STUDIO_PHOTO_MAX_COUNT) {
        return `studioPhotoStores.${spaceId} содержит больше ${STUDIO_PHOTO_MAX_COUNT} фото`;
      }
      for (const photo of photos) {
        if (!isPlainRecord(photo) || typeof photo.date !== 'string') {
          return `studioPhotoStores.${spaceId} содержит фото без date`;
        }
        if (photo.id !== undefined && typeof photo.id !== 'string') {
          return `studioPhotoStores.${spaceId} содержит фото с нестроковым id`;
        }
        if (photo.label !== undefined && typeof photo.label !== 'string') {
          return `studioPhotoStores.${spaceId} содержит фото с нестроковым label`;
        }
        if (photo.src !== undefined && typeof photo.src !== 'string') {
          return `studioPhotoStores.${spaceId} содержит фото с нестроковым src`;
        }
      }
    }
  }
  if (b.reportPhotoStores !== undefined) {
    if (!isPlainRecord(b.reportPhotoStores)) return 'поле reportPhotoStores должно быть объектом';
    for (const [spaceId, photos] of Object.entries(b.reportPhotoStores)) {
      if (!Array.isArray(photos)) return `reportPhotoStores.${spaceId} должно быть массивом`;
      if (photos.length > REPORT_PHOTO_MAX_COUNT) {
        return `reportPhotoStores.${spaceId} содержит больше ${REPORT_PHOTO_MAX_COUNT} фото`;
      }
      for (const photo of photos) {
        if (!isValidReportPhotoCandidate(photo)) {
          return `reportPhotoStores.${spaceId} содержит фото без date или с некорректными dataUrl/angle`;
        }
        if (photo.label !== undefined && typeof photo.label !== 'string') {
          return `reportPhotoStores.${spaceId} содержит фото с нестроковым label`;
        }
      }
    }
  }
  if (b.noteMedia !== undefined && !Array.isArray(b.noteMedia)) return 'поле noteMedia должно быть массивом';
  if (b.approachVideos !== undefined && !Array.isArray(b.approachVideos)) {
    return 'поле approachVideos должно быть массивом';
  }
  return null;
}

function cloneStoreMap(stores: Record<string, any[]>): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const [store, list] of Object.entries(stores || {})) {
    out[store] = Array.isArray(list) ? [...list] : [];
  }
  return out;
}

function clonePhotoRows(rows: WeightPhotoRecord[]): WeightPhotoRecord[] {
  const out: WeightPhotoRecord[] = [];
  for (const row of rows || []) {
    if (!row || typeof row.date !== 'string' || !Array.isArray(row.photos)) continue;
    out.push({ ...row, photos: [...row.photos] });
  }
  return out;
}

// Full replace (restore). Caller wraps parseBackup in try/catch.
export async function importBackup(b: AppBackup): Promise<ImportBackupResult> {
  const emptyFailure = (errors: string[], rolledBack = true): ImportBackupResult => ({
    ok: false,
    keysWritten: 0,
    keysRemoved: 0,
    failedKeys: [],
    failedRemovals: [],
    photosWritten: 0,
    failedPhotos: [],
    studioPhotosWritten: 0,
    failedStudioPhotos: [],
    reportPhotosWritten: 0,
    failedReportPhotos: [],
    spacesRemoved: 0,
    noteMediaWritten: 0,
    noteMediaFailed: 0,
    approachVideosWritten: 0,
    approachVideosFailed: 0,
    rolledBack,
    errors,
  });

  // Форма файла проверяется ДО любого удаления: битый spaceStores не должен
  // очистить старые базы.
  const shapeError = validateBackupShape(b);
  if (shapeError) return emptyFailure([`Файл копии повреждён: ${shapeError}`]);

  // Ключи восстанавливаем СЫРЫМИ: в файле они уже физические
  // (`he_ath_<spaceId>__…`), и через шов домашний профиль попал бы в текущее
  // пространство — то есть в данные атлета.
  const raw = rawLs();
  const backupLocal = b.localStorage || {};
  // Устройственные/секретные ключи (сессия, биометрия, PIN, токены синка,
  // device id) из старых копий не пишем: локальные значения остаются как есть.
  const backupKeys = new Set(Object.keys(backupLocal).filter((k) => !isRestorePreservedKey(k)));
  const errors: string[] = [];
  const failedKeys: string[] = [];
  const failedRemovals: string[] = [];
  const failedPhotos: string[] = [];
  const failedStudioPhotos: string[] = [];
  const failedReportPhotos: string[] = [];
  let keysWritten = 0;
  let keysRemoved = 0;
  let photosWritten = 0;
  let studioPhotosWritten = 0;
  let reportPhotosWritten = 0;
  let spacesRemoved = 0;
  let noteMediaWritten = 0;
  let noteMediaFailed = 0;
  let approachVideosWritten = 0;
  let approachVideosFailed = 0;

  // Пространства ЭТОГО устройства запоминаем до перезаписи реестра: их старые
  // базы/фото, которых нет в файле, восстановление обязано убрать.
  const localSpaceIds = allSpaceIds();
  // Базы: у каждого пространства своя. Файлы формата 1.0 содержат одну базу —
  // это база домашнего пространства (изоляции тогда не было).
  const perSpace: Record<string, Record<string, any[]>> = b.spaceStores && Object.keys(b.spaceStores).length
    ? b.spaceStores
    : { [HOME_SPACE_ID]: b.stores || {} };
  const backupMainSpaces = new Set<string>(Object.keys(perSpace));
  const keptSpaces = new Set<string>([
    ...backupMainSpaces,
    ...Object.keys(b.photoStores || {}),
    ...Object.keys(b.studioPhotoStores || {}),
    ...Object.keys(b.reportPhotoStores || {}),
  ]);
  const extraSpaces = localSpaceIds.filter((id) => !backupMainSpaces.has(id));
  const extraAthleteSpaces = extraSpaces.filter((id) => id !== HOME_SPACE_ID);
  const mainAffected = new Set<string>([...Object.keys(perSpace), ...extraSpaces]);

  // Снимок старых данных ДО первой записи/удаления. При сбое на любом шаге
  // возвращаем всё это обратно, а не оставляем «полувосстановление».
  const currentKeys = rawKeys(raw);
  const oldKeyValues = new Map<string, string | null>();
  for (const k of currentKeys) {
    if (!isBackupUserKey(k) && !backupKeys.has(k)) continue;
    try {
      oldKeyValues.set(k, raw.getItem(k));
    } catch {
      oldKeyValues.set(k, null);
    }
  }
  for (const k of backupKeys) {
    if (oldKeyValues.has(k)) continue;
    try {
      oldKeyValues.set(k, raw.getItem(k));
    } catch {
      oldKeyValues.set(k, null);
    }
  }
  let oldActiveSpaceId = HOME_SPACE_ID;
  try {
    oldActiveSpaceId = parseRegistry(raw.getItem(DATA_SPACE_KEY)).active;
  } catch {
    oldActiveSpaceId = HOME_SPACE_ID;
  }

  const oldMainSnapshots = new Map<string, Record<string, any[]>>();
  for (const spaceId of mainAffected) {
    try {
      oldMainSnapshots.set(spaceId, cloneStoreMap(await readSpaceStores(spaceId)));
    } catch (e) {
      return emptyFailure([`Не удалось сохранить снимок старой базы ${spaceId}: ${restoreErrorText(e)}`]);
    }
  }

  // Фото веса — в свои базы (по пространству). Восстановление ЗАМЕНЯЕТ фото:
  // старые даты/пространства, которых нет в файле, не должны остаться рядом.
  const photoSpaces = new Set<string>([...localSpaceIds, ...keptSpaces]);
  const oldPhotoSnapshots = new Map<string, WeightPhotoRecord[]>();
  for (const spaceId of photoSpaces) {
    try {
      const rows = await listWeightPhotosFor(spaceId);
      if (rows === null || rows === undefined) {
        return emptyFailure([`Не удалось прочитать старые фото веса пространства ${spaceId}`]);
      }
      oldPhotoSnapshots.set(spaceId, clonePhotoRows(rows));
    } catch (e) {
      return emptyFailure([`Не удалось прочитать старые фото веса пространства ${spaceId}: ${restoreErrorText(e)}`]);
    }
  }

  // Фото студии восстановления — тоже по базе на пространство; снимок нужен
  // для отката, если восстановление сорвётся.
  const oldStudioSnapshots = new Map<string, StudioPhoto[]>();
  for (const spaceId of photoSpaces) {
    try {
      const photos = await listStudioPhotosSnapshot(spaceId);
      if (photos === null) {
        return emptyFailure([`Не удалось прочитать старые фото студии пространства ${spaceId}`]);
      }
      oldStudioSnapshots.set(
        spaceId,
        photos.map((p) => ({ ...p })),
      );
    } catch (e) {
      return emptyFailure([`Не удалось прочитать старые фото студии пространства ${spaceId}: ${restoreErrorText(e)}`]);
    }
  }

  // Фото отчётов — тоже по базе на пространство; снимок для отката.
  const oldReportSnapshots = new Map<string, ProgressPhoto[]>();
  for (const spaceId of photoSpaces) {
    try {
      const photos = await getReportPhotosSnapshot(spaceId);
      if (photos === null) {
        return emptyFailure([`Не удалось прочитать старые фото отчётов пространства ${spaceId}`]);
      }
      oldReportSnapshots.set(
        spaceId,
        photos.map((p) => ({ ...p })),
      );
    } catch (e) {
      return emptyFailure([`Не удалось прочитать старые фото отчётов пространства ${spaceId}: ${restoreErrorText(e)}`]);
    }
  }

  // Вложения заметок — одна база на устройство; снимок записей (с байтами)
  // позволит вернуть их, если запись новых сорвётся.
  let oldNoteMedia: Awaited<ReturnType<typeof listNoteMedia>> = [];
  try {
    const rows = await listNoteMedia();
    if (rows === null) return emptyFailure(['Не удалось прочитать старые вложения заметок']);
    oldNoteMedia = Array.isArray(rows) ? rows : [];
  } catch (e) {
    return emptyFailure([`Не удалось прочитать старые вложения заметок: ${restoreErrorText(e)}`]);
  }

  const touchedBackupKeys = [...backupKeys];
  const writtenMainSpaces: string[] = [];
  const photoModified = new Set<string>();
  const studioModified = new Set<string>();
  const reportModified = new Set<string>();
  let noteMediaModified = false;
  let extraDeleteAttempted = false;

  const rollbackKeys = (): boolean => {
    let ok = true;
    for (const key of touchedBackupKeys) {
      const old = oldKeyValues.has(key) ? oldKeyValues.get(key) : null;
      try {
        let current: string | null = null;
        try {
          current = raw.getItem(key);
        } catch {
          current = null;
        }
        if (old == null) {
          if (current !== null) raw.removeItem(key);
        } else if (current !== old) {
          raw.setItem(key, old);
        }
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старый ключ ${key}: ${restoreErrorText(e)}`);
      }
    }
    return ok;
  };

  const rollbackAll = async (): Promise<boolean> => {
    let ok = true;
    for (const spaceId of writtenMainSpaces) {
      if (!localSpaceIds.includes(spaceId)) {
        try {
          await deleteSpaceDatabases([spaceId]);
        } catch (e) {
          ok = false;
          errors.push(`не удалось убрать созданную базу ${spaceId}: ${restoreErrorText(e)}`);
        }
        continue;
      }
      try {
        await writeSpaceStores(spaceId, oldMainSnapshots.get(spaceId) ?? {}, { throwOnError: true });
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старую базу ${spaceId}: ${restoreErrorText(e)}`);
      }
    }
    if (extraDeleteAttempted) {
      for (const spaceId of extraAthleteSpaces) {
        try {
          await writeSpaceStores(spaceId, oldMainSnapshots.get(spaceId) ?? {}, { throwOnError: true });
        } catch (e) {
          ok = false;
          errors.push(`не удалось вернуть старую базу ${spaceId}: ${restoreErrorText(e)}`);
        }
      }
    }
    for (const spaceId of photoModified) {
      try {
        await deleteWeightPhotoDatabase(spaceId);
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старые фото веса ${spaceId}: ${restoreErrorText(e)}`);
      }
      for (const row of oldPhotoSnapshots.get(spaceId) ?? []) {
        try {
          await saveWeightPhotosFor(spaceId, row.date, [...row.photos]);
        } catch (e) {
          ok = false;
          errors.push(`не удалось вернуть старые фото веса ${spaceId}/${row.date}: ${restoreErrorText(e)}`);
        }
      }
    }
    for (const spaceId of studioModified) {
      try {
        if (!localSpaceIds.includes(spaceId)) {
          // Пространство было только в отклонённом файле: запись пустого
          // снимка воссоздала бы его базу фото (фантом в списке баз) —
          // убираем её вместе с содержимым.
          if (isStudioPhotoMemoryBackend() || isStudioPhotoLocalFallback()) await clearAllStudioPhotos(spaceId);
          await deleteStudioPhotoDatabaseIfPresent(spaceId);
          continue;
        }
        await saveStudioPhotosSnapshot(spaceId, oldStudioSnapshots.get(spaceId) ?? []);
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старые фото студии ${spaceId}: ${restoreErrorText(e)}`);
      }
    }
    for (const spaceId of reportModified) {
      const oldPhotos = oldReportSnapshots.get(spaceId) ?? [];
      try {
        if (!localSpaceIds.includes(spaceId)) {
          // То же для фото отчётов: clearAllReportPhotos открыл бы базу
          // нового пространства заново, поэтому удаляем её целиком.
          if (isReportPhotoMemoryBackend()) await clearAllReportPhotos(spaceId);
          await deleteReportPhotoDatabaseIfPresent(spaceId);
          continue;
        }
        if (oldPhotos.length) await saveReportPhotosFor(spaceId, oldPhotos);
        else await clearAllReportPhotos(spaceId);
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старые фото отчётов ${spaceId}: ${restoreErrorText(e)}`);
      }
    }
    if (noteMediaModified) {
      try {
        await deleteAllNoteMedia();
      } catch (e) {
        ok = false;
        errors.push(`не удалось вернуть старые вложения заметок: ${restoreErrorText(e)}`);
      }
      for (const rec of oldNoteMedia || []) {
        try {
          const saved = await saveNoteMedia(rec);
          if (!saved) {
            ok = false;
            errors.push(`не удалось вернуть вложение заметки ${rec.id}`);
          }
        } catch (e) {
          ok = false;
          errors.push(`не удалось вернуть вложение заметки ${rec.id}: ${restoreErrorText(e)}`);
        }
      }
    }
    if (!rollbackKeys()) ok = false;
    _resetDataSpaceCache();
    return ok;
  };

  const failWithRollback = async (): Promise<ImportBackupResult> => {
    const rolledBack = await rollbackAll();
    if (rolledBack) {
      keysWritten = 0;
      keysRemoved = 0;
      photosWritten = 0;
      studioPhotosWritten = 0;
      reportPhotosWritten = 0;
      spacesRemoved = 0;
      noteMediaWritten = 0;
      noteMediaFailed = 0;
      approachVideosWritten = 0;
      approachVideosFailed = 0;
    }
    return {
      ok: false,
      keysWritten,
      keysRemoved,
      failedKeys,
      failedRemovals,
      photosWritten,
      failedPhotos,
      studioPhotosWritten,
      failedStudioPhotos,
      reportPhotosWritten,
      failedReportPhotos,
      spacesRemoved,
      noteMediaWritten,
      noteMediaFailed,
      approachVideosWritten,
      approachVideosFailed,
      rolledBack,
      errors,
    };
  };

  // 1) Пишем новые ключи (не удаляя старые): при сбое квоты откатываем записанное.
  let keyWriteFailed = false;
  for (const k of backupKeys) {
    try {
      raw.setItem(k, backupLocal[k]);
      keysWritten += 1;
    } catch (e) {
      // Квота/приватный режим: не глотаем — возвращаем список для честного UI.
      failedKeys.push(k);
      errors.push(`не удалось записать ключ ${k}: ${restoreErrorText(e)}`);
      keyWriteFailed = true;
      break;
    }
  }
  if (keyWriteFailed) return failWithRollback();

  // 2) Базы пространств из файла перезаписываем целиком (writeSpaceStores чистит сторы).
  let dbWriteFailed = false;
  for (const [spaceId, stores] of Object.entries(perSpace)) {
    try {
      await writeSpaceStores(spaceId, stores, { throwOnError: true });
      writtenMainSpaces.push(spaceId);
    } catch (e) {
      errors.push(`не удалось записать базу пространства ${spaceId}: ${restoreErrorText(e)}`);
      dbWriteFailed = true;
      break;
    }
  }
  // Пространства, которых в файле нет, — удаляем их старые базы (включая home:
  // домашнюю БД нельзя удалить целиком, поэтому чистим её сторы).
  if (!dbWriteFailed && extraSpaces.includes(HOME_SPACE_ID)) {
    try {
      await writeSpaceStores(HOME_SPACE_ID, {}, { throwOnError: true });
      writtenMainSpaces.push(HOME_SPACE_ID);
      spacesRemoved += 1;
    } catch (e) {
      errors.push(`не удалось очистить домашнюю базу: ${restoreErrorText(e)}`);
      dbWriteFailed = true;
    }
  }
  if (dbWriteFailed) return failWithRollback();

  // 3) Фото веса.
  if (photoSpaces.size) {
    let photoError = false;
    for (const spaceId of photoSpaces) {
      try {
        await deleteWeightPhotoDatabase(spaceId);
        photoModified.add(spaceId);
      } catch (e) {
        errors.push(`не удалось очистить старые фото веса ${spaceId}: ${restoreErrorText(e)}`);
        photoError = true;
        break;
      }
    }
    if (!photoError) {
      outerPhotos: for (const [spaceId, rows] of Object.entries(b.photoStores || {})) {
        for (const row of rows) {
          try {
            await saveWeightPhotosFor(spaceId, row.date, row.photos);
            photosWritten += row.photos.length;
          } catch (e) {
            const id = `${spaceId}/${row.date}`;
            failedPhotos.push(id);
            errors.push(`не удалось восстановить фото веса ${id}: ${restoreErrorText(e)}`);
            photoError = true;
            break outerPhotos;
          }
        }
      }
    }
    if (photoError) return failWithRollback();
  }

  // 3b) Фото студии восстановления (отдельные базы по пространствам). В
  // localStorage-фолбэке хранилище — легаси-ключ, который уже восстановлен
  // шагом 1, поэтому там чистить нечего (лишние ключи уберёт шаг 6).
  if (photoSpaces.size) {
    let studioError = false;
    if (!isStudioPhotoLocalFallback()) {
      for (const spaceId of photoSpaces) {
        try {
          await saveStudioPhotosSnapshot(spaceId, []);
          studioModified.add(spaceId);
        } catch (e) {
          errors.push(`не удалось очистить старые фото студии ${spaceId}: ${restoreErrorText(e)}`);
          studioError = true;
          break;
        }
      }
    }
    if (!studioError) {
      outerStudioPhotos: for (const [spaceId, photos] of Object.entries(b.studioPhotoStores || {})) {
        try {
          await saveStudioPhotosSnapshot(spaceId, photos);
          studioModified.add(spaceId);
          studioPhotosWritten += photos.length;
        } catch (e) {
          failedStudioPhotos.push(spaceId);
          errors.push(`не удалось восстановить фото студии ${spaceId}: ${restoreErrorText(e)}`);
          studioError = true;
          break outerStudioPhotos;
        }
      }
    }
    if (studioError) return failWithRollback();
  }

  // 3c) Фото прогресса комплексного отчёта (`he_report_photos_db*` по
  // пространствам). Восстановление заменяет их: старые, которых нет в файле,
  // не должны остаться рядом с новыми.
  if (photoSpaces.size) {
    let reportError = false;
    for (const spaceId of photoSpaces) {
      try {
        await clearAllReportPhotos(spaceId);
        reportModified.add(spaceId);
      } catch (e) {
        errors.push(`не удалось очистить старые фото отчётов ${spaceId}: ${restoreErrorText(e)}`);
        reportError = true;
        break;
      }
    }
    if (!reportError) {
      outerReportPhotos: for (const [spaceId, photos] of Object.entries(b.reportPhotoStores || {})) {
        try {
          await saveReportPhotosFor(spaceId, photos);
          reportModified.add(spaceId);
          reportPhotosWritten += photos.length;
        } catch (e) {
          failedReportPhotos.push(spaceId);
          errors.push(`не удалось восстановить фото отчётов ${spaceId}: ${restoreErrorText(e)}`);
          reportError = true;
          break outerReportPhotos;
        }
      }
    }
    if (reportError) return failWithRollback();
  }

  // 4) Вложения заметок: восстановление ЗАМЕНЯЕТ данные, поэтому старую базу
  // вложений чистим — иначе файлы прошлой установки остались бы сиротами и
  // занимали место до следующего открытия «Заметок».
  let noteError = false;
  try {
    await deleteAllNoteMedia();
    noteMediaModified = true;
  } catch (e) {
    errors.push(`не удалось очистить старые вложения заметок: ${restoreErrorText(e)}`);
    noteError = true;
  }
  if (!noteError) {
    for (const rec of b.noteMedia || []) {
      if (!rec || typeof rec.id !== 'string' || typeof rec.data !== 'string') continue;
      try {
        const bytes = base64ToBytes(rec.data);
        if (!bytes.length) continue;
        const saved = await saveNoteMedia({
          id: rec.id.slice(0, 80),
          noteId: String(rec.noteId || '').slice(0, 80),
          kind: backupMediaKind(rec.kind),
          mime: String(rec.mime || 'application/octet-stream').slice(0, 80),
          size: Number.isFinite(rec.size) ? rec.size : bytes.length,
          ...(Number.isFinite(rec.durationMs) ? { durationMs: rec.durationMs as number } : {}),
          ...(rec.name ? { name: String(rec.name).slice(0, 120) } : {}),
          createdAt: Number.isFinite(rec.createdAt) ? rec.createdAt : Date.now(),
          bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        });
        if (!saved) {
          noteMediaFailed += 1;
          errors.push(`не удалось сохранить вложение заметки ${rec.id}`);
          noteError = true;
          break;
        }
        noteMediaWritten += 1;
      } catch (e) {
        noteMediaFailed += 1;
        errors.push(`не удалось сохранить вложение заметки ${rec.id}: ${restoreErrorText(e)}`);
        noteError = true;
        break;
      }
    }
  }
  if (noteError) return failWithRollback();

  // 5) Удаляем базы пространств, которых в файле нет. Их старые данные уже в
  // снимке: сбой удаления откатывает всё восстановление, а не оставляет смесь.
  if (extraAthleteSpaces.length) {
    extraDeleteAttempted = true;
    try {
      await deleteSpaceDatabases(extraAthleteSpaces);
      spacesRemoved += extraAthleteSpaces.length;
    } catch (e) {
      errors.push(`не удалось удалить старые базы пространств: ${restoreErrorText(e)}`);
      return failWithRollback();
    }
  }

  // 6) Замена завершена: только теперь убираем старые пользовательские ключи.
  // Служебные/устройственные (сессия, тема, черновики, синк) остаются.
  const keysToRemove = currentKeys.filter((k) => !backupKeys.has(k) && isBackupUserKey(k) && !isRestorePreservedKey(k));
  for (const k of keysToRemove) {
    try {
      // Через живой метод: синхронизация узнает об удалении и отправит надгробие.
      removeRestoreKey(raw, k, oldActiveSpaceId);
      keysRemoved += 1;
    } catch (e) {
      failedRemovals.push(k);
      errors.push(`не удалось удалить старый ключ ${k}: ${restoreErrorText(e)}`);
    }
  }
  _resetDataSpaceCache();

  // Черновики в sessionStorage принадлежат тому, кто работал здесь до восстановления.
  // После полного восстановления бэкапа они не «его» — снимаем, чтобы не подставить
  // чужие цифры в открытую форму. При откате их не трогаем.
  if (errors.length === 0) {
    try {
      clearAllSessionStorage();
    } catch {
      /* среда без sessionStorage */
    }
  }

  // Старые напоминания (и их диапазоны id) снимаем при любом состоявшемся
  // восстановлении: иначе после перезапуска сработали бы будильники прежнего
  // профиля. Если мастер включён, сразу пересобираем разовые (после reload
  // приложение сделает это повторно — идемпотентно).
  try {
    const notify = await import('./notifications');
    await notify.cancelAllUserNotifications(undefined, undefined, { preserveState: true });
    try {
      const master = typeof notify.isMasterNotificationsEnabled === 'function' && notify.isMasterNotificationsEnabled();
      if (master && typeof notify.syncDueNotifications === 'function') {
        await Promise.resolve(notify.syncDueNotifications()).catch(() => undefined);
      }
      if (master && typeof notify.rescheduleStoredReminderAlarms === 'function') {
        await Promise.resolve(notify.rescheduleStoredReminderAlarms()).catch(() => undefined);
      }
    } catch {
      /* мастер/расписание недоступны — reload всё равно пересоберёт */
    }
  } catch {
    /* напоминания — необязательный слой; само восстановление уже применено */
  }

  // Облачные копии удалённых пространств атлетов тоже должны уйти. Подключённые
  // к чужому тренеру (роль athlete) не трогаем — как в forgetAllAthletes.
  if (extraAthleteSpaces.length) {
    const joined = new Set(
      listLiveSpaceTokens()
        .filter((r) => r.role === 'athlete')
        .map((r) => r.spaceId),
    );
    requestSpacePurge(extraAthleteSpaces.filter((id) => !joined.has(id)));
  }

  // 7) Видео подходов (desktop, IndexedDB `he_pl_set_video_db`). Шаг последний —
  // после него нет отката, поэтому старые видео не теряются при сбое предыдущих
  // шагов. Правила замены:
  //  • старая копия без поля approachVideos — очищаем все blob'ы (ссылки в
  //    старых копиях битые, иначе ролики остались бы сиротами);
  //  • approachVideosOmitted === true — частичная копия: существующие blob'ы НЕ
  //    очищаем (ролики, не вошедшие в файл, не должны удаляться), включённые
  //    восстанавливаем поверх своих id;
  //  • полный список без omitted — заменяем видео целиком.
  // Сбой отдельного ролика (битая base64/невалидный id) не валит импорт
  // откатом, но это и не «успех»: считаем в `approachVideosFailed`, добавляем
  // ошибку и возвращаем ok: false (rolledBack: false), успешные остаются.
  const approachVideosFromBackup = Array.isArray(b.approachVideos) ? b.approachVideos : [];
  const replaceApproachVideos = b.approachVideos === undefined || b.approachVideosOmitted !== true;
  if (replaceApproachVideos) {
    try {
      await clearAllSetVideoBlobs();
    } catch {
      /* очистка старого хранилища видео не должна срывать восстановление */
    }
  }
  for (const rec of approachVideosFromBackup) {
    try {
      if (!rec || typeof rec.id !== 'string' || typeof rec.data !== 'string' || !rec.id.trim() || !rec.data) {
        approachVideosFailed += 1;
        continue;
      }
      const bytes = base64ToBytes(rec.data);
      if (!bytes.length) {
        approachVideosFailed += 1;
        continue;
      }
      const mime = typeof rec.mime === 'string' && rec.mime.trim() ? rec.mime.trim().slice(0, 80) : 'video/webm';
      let blob: Blob;
      try {
        blob = new Blob([bytes], { type: mime });
      } catch {
        approachVideosFailed += 1;
        continue;
      }
      const meta: Record<string, unknown> = { mime };
      if (typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0) {
        meta.createdAt = rec.createdAt;
      }
      if (typeof rec.slot === 'string' && rec.slot.trim()) meta.slot = rec.slot.trim().slice(0, 200);
      const saved = await restoreSetVideoBlob(rec.id, blob, meta);
      if (saved) approachVideosWritten += 1;
      else approachVideosFailed += 1;
    } catch {
      approachVideosFailed += 1;
    }
  }
  if (approachVideosFailed > 0) {
    errors.push(`не восстановлено видео подходов: ${approachVideosFailed}`);
  }

  return {
    ok: errors.length === 0,
    keysWritten,
    keysRemoved,
    failedKeys,
    failedRemovals,
    photosWritten,
    failedPhotos,
    studioPhotosWritten,
    failedStudioPhotos,
    reportPhotosWritten,
    failedReportPhotos,
    spacesRemoved,
    noteMediaWritten,
    noteMediaFailed,
    approachVideosWritten,
    approachVideosFailed,
    rolledBack: false,
    errors,
  };
}

/**
 * Удалить базу фото студии пространства. В тестовых моках `./db` нового
 * экспорта может не быть — тогда чистим содержимое хранилища (в VITEST это
 * память), чтобы «Очистить дневники»/softClear не оставляли фото.
 */
async function deleteStudioPhotoDatabaseIfPresent(spaceId: string): Promise<void> {
  if ('deleteStudioPhotoDatabase' in dbApi && typeof dbApi.deleteStudioPhotoDatabase === 'function') {
    await dbApi.deleteStudioPhotoDatabase(spaceId);
    return;
  }
  await clearAllStudioPhotos(spaceId).catch(() => undefined);
}

/**
 * Удалить базу фото отчётов пространства. В тестовых моках `./db` нового
 * экспорта может не быть — тогда чистим содержимое хранилища (в VITEST это
 * память), чтобы softClear не оставлял фото.
 */
async function deleteReportPhotoDatabaseIfPresent(spaceId: string): Promise<void> {
  if ('deleteReportPhotoDatabase' in dbApi && typeof dbApi.deleteReportPhotoDatabase === 'function') {
    await dbApi.deleteReportPhotoDatabase(spaceId);
    return;
  }
  await clearAllReportPhotos(spaceId).catch(() => undefined);
}

// Soft clear: wipe everything EXCEPT he_profile_v2 + he_session_v2
export async function softClear(): Promise<void> {
  await db.init();
  const raw = rawLs();
  // Пространства атлетов помним ДО зачистки: их базы IndexedDB нужно удалить,
  // иначе «удалил все данные» оставило бы дневники/анализы атлетов на диске.
  const athleteSpaces = parseRegistry(raw.getItem(DATA_SPACE_KEY))
    .spaces.filter((s) => s.id !== HOME_SPACE_ID)
    .map((s) => s.id);

  const keep = new Set(['he_profile_v2', 'he_session_v2']);
  const toRemove: string[] = [];
  for (const k of rawKeys(raw)) {
    if (!k.startsWith('he_') || keep.has(k)) continue;
    toRemove.push(k);
  }
  for (const k of toRemove) {
    try {
      // Через живой метод: синхронизация ставит поверх свой removeItem и только
      // так узнаёт об удалении. Иначе в облаке остались бы копии удалённого.
      removePhysicalKey(raw, k);
    } catch {
      /* ignore */
    }
  }
  // Базы: домашнюю чистим по сторам, базы атлетов удаляем целиком. Чистить
  // только открытое пространство нельзя: если сброс нажали, находясь в данных
  // атлета, домашняя база осталась бы с дневниками и анализами.
  await writeSpaceStores(HOME_SPACE_ID, {});
  // Фотографии веса лежат в отдельной базе и в сторы основной не попадают —
  // без этого «удалил все данные» оставило бы их на диске.
  await deleteWeightPhotoDatabase(HOME_SPACE_ID);
  // Фото студии и отчётов — тоже отдельные базы домашнего пространства.
  await deleteStudioPhotoDatabaseIfPresent(HOME_SPACE_ID);
  if (isStudioPhotoMemoryBackend()) await clearAllStudioPhotos(HOME_SPACE_ID).catch(() => undefined);
  await deleteReportPhotoDatabaseIfPresent(HOME_SPACE_ID);
  if (isReportPhotoMemoryBackend()) await clearAllReportPhotos(HOME_SPACE_ID).catch(() => undefined);
  _resetDataSpaceCache();
  // Черновики атлетов в sessionStorage относятся к «всем данным» так же, как
  // их ключи в localStorage: после сброса они не должны всплыть заново.
  try {
    clearAllSessionStorage();
  } catch {
    /* среда без sessionStorage */
  }
  await deleteSpaceDatabases(athleteSpaces);
  // Базы атлетов удалены целиком — у этих записей в облаке нет надгробий,
  // поэтому просим убрать их префиксы из облака отдельно.
  requestSpacePurge(athleteSpaces);
}
