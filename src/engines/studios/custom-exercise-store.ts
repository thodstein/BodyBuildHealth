/**
 * custom-exercise-store.ts — E-03: свои упражнения и медиа (только на устройстве).
 *
 * Хранение — localStorage `he_custom_exercises_v1` (try/catch, SSR-safe).
 * Медиа принимается только как base64 data URL: image/png|jpeg|webp|gif или
 * video/mp4, не больше 2 000 000 символов (~2 МБ). Внешние URL, SVG и прочие
 * схемы отклоняются. Медиа остаётся локальным и никуда не отправляется.
 *
 * Приватность фото: `stripImageMetadata` перекодирует изображение через canvas
 * (PNG → PNG, JPEG/WebP → JPEG 0.9), чтобы убрать EXIF/GPS из data URL. Если
 * canvas/Image недоступны (jsdom, очень старый WebView) или декодирование не
 * удалось, возвращается исходный data URL с `stripped: false` — вызывающий код
 * обязан честно сказать «Метаданные не удалось очистить — фото сохранено как
 * есть». GIF (анимация) и видео не перекодируются. Медиа остаётся локальным:
 * в сеть не отправляется.
 */

export interface CustomExerciseMedia {
  dataUrl: string;
  kind: 'image' | 'gif' | 'video';
  addedAt: string;
}

export interface CustomExercise {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  pattern?: string;
  mechanic?: 'compound' | 'isolation';
  notes?: string;
  media?: CustomExerciseMedia | null;
  createdAt: string;
  updatedAt: string;
}

export const CUSTOM_EXERCISES_KEY = 'he_custom_exercises_v1';

/** Формат и версия файла экспорта своих упражнений (конверт для импорта/бэкапа). */
export const CUSTOM_EXERCISES_EXPORT_FORMAT = 'he_custom_exercises';
export const CUSTOM_EXERCISES_EXPORT_VERSION = 1;

/** Лимит размера файла импорта своих упражнений (1 МБ, UTF-8). */
export const MAX_CUSTOM_EXERCISES_EXPORT_BYTES = 1024 * 1024;

/** Максимальная длина data URL в символах (~2 МБ; base64 ~1.5 МБ бинарных данных). */
const MAX_MEDIA_DATA_URL_CHARS = 2_000_000;

const MEDIA_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif)|video\/mp4);base64,([A-Za-z0-9+/]+={0,2})$/i;

let idCounter = 0;

function toRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function validDateString(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return Number.isFinite(Date.parse(trimmed)) ? trimmed : fallback;
}

function optionalTrim(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function parseMechanic(value: unknown): 'compound' | 'isolation' | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'compound' || normalized === 'isolation') return normalized;
  return undefined;
}

function normalizeMuscles(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Проверить и нормализовать медиа как base64 data URL.
 * Разрешены только image/png, image/jpeg, image/webp, image/gif и video/mp4;
 * пробелы вырезаются; пустые, не-data и слишком большие (> 2 000 000 символов)
 * значения отклоняются (null). kind (если передан) проверяется на совместимость.
 */
export function normalizeMediaDataUrl(dataUrl: string, kind?: string): string | null {
  if (typeof dataUrl !== 'string') return null;
  const compact = dataUrl.replace(/\s+/g, '');
  if (!compact || compact.length > MAX_MEDIA_DATA_URL_CHARS) return null;
  const match = MEDIA_DATA_URL_RE.exec(compact);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const payload = match[2];
  if (!payload) return null;
  if (typeof kind === 'string' && kind.trim()) {
    const expected = kind.trim().toLowerCase();
    const isImage = mime.startsWith('image/');
    const isVideo = mime.startsWith('video/');
    if (expected === 'video' && !isVideo) return null;
    if (expected === 'image' && !isImage) return null;
    if (expected === 'gif' && mime !== 'image/gif') return null;
  }
  return `data:${mime};base64,${payload}`;
}

function detectMediaKind(dataUrl: string): 'image' | 'gif' | 'video' | null {
  const match = /^data:([^;]+);base64,/i.exec(dataUrl);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (mime === 'video/mp4') return 'video';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') return 'image';
  return null;
}

function normalizeMedia(raw: unknown, now: string): CustomExerciseMedia | null {
  const rec = toRecord(raw);
  if (!rec) return null;
  const dataUrl = normalizeMediaDataUrl(typeof rec.dataUrl === 'string' ? rec.dataUrl : '');
  if (!dataUrl) return null;
  const kind = detectMediaKind(dataUrl);
  if (!kind) return null;
  const addedAt = typeof rec.addedAt === 'string' && rec.addedAt.trim() ? rec.addedAt.trim() : now;
  return { dataUrl, kind, addedAt };
}

export interface StripImageMetadataResult {
  dataUrl: string;
  stripped: boolean;
}

/** Таймаут декодирования Image при очистке метаданных (мс). */
const IMAGE_STRIP_TIMEOUT_MS = 2500;

/**
 * Во что перекодировать изображение для очистки метаданных:
 * PNG → PNG (сохраняем прозрачность), JPEG/WebP → JPEG 0.9.
 * GIF (анимация), видео и не-медиа не перекодируются (null).
 */
export function stripImageTargetMime(dataUrl: string): 'image/png' | 'image/jpeg' | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/jpeg' || mime === 'image/webp') return 'image/jpeg';
  return null;
}

function loadImageForStrip(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        try {
          clearTimeout(timer);
        } catch {
          /* ignore */
        }
        timer = null;
      }
      resolve(value);
    };
    try {
      const img = new Image();
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      timer = setTimeout(() => finish(null), IMAGE_STRIP_TIMEOUT_MS);
      img.src = src;
    } catch {
      finish(null);
    }
  });
}

/**
 * Очистить метаданные изображения (EXIF/GPS) перекодированием через canvas.
 * PNG остаётся PNG (прозрачность), JPEG/WebP перекодируются в JPEG 0.9;
 * GIF/видео/невалидный data URL возвращаются как есть со `stripped: false`.
 * При недоступном canvas/Image (jsdom, старый WebView), ошибке декодирования
 * или таймауте — исходный (нормализованный) data URL и `stripped: false`.
 */
export async function stripImageMetadata(dataUrl: string): Promise<StripImageMetadataResult> {
  const raw = typeof dataUrl === 'string' ? dataUrl : '';
  const normalized = normalizeMediaDataUrl(raw);
  if (!normalized) return { dataUrl: raw, stripped: false };
  const targetMime = stripImageTargetMime(normalized);
  if (!targetMime) return { dataUrl: normalized, stripped: false };
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataUrl: normalized, stripped: false };
  }
  // jsdom без canvas-бэкенда: не дёргаем getContext/Image — иначе шум и
  // ожидание таймаута на каждый файл (тот же приём, что в core/ocr-engine.ts).
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return { dataUrl: normalized, stripped: false };
  }
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    canvas = document.createElement('canvas');
    ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  } catch {
    ctx = null;
  }
  if (!canvas || !ctx || typeof canvas.toDataURL !== 'function') {
    return { dataUrl: normalized, stripped: false };
  }
  const image = await loadImageForStrip(normalized);
  if (!image) return { dataUrl: normalized, stripped: false };
  const width = image.naturalWidth || image.width || 0;
  const height = image.naturalHeight || image.height || 0;
  if (!width || !height) return { dataUrl: normalized, stripped: false };
  try {
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(image, 0, 0);
    const encoded = targetMime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
    const clean = normalizeMediaDataUrl(typeof encoded === 'string' ? encoded : '');
    if (!clean) return { dataUrl: normalized, stripped: false };
    return { dataUrl: clean, stripped: true };
  } catch {
    return { dataUrl: normalized, stripped: false };
  }
}

function generateId(existing: Set<string>): string {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    idCounter += 1;
    const id = `custom_${Date.now().toString(36)}_${idCounter}`;
    if (!existing.has(id)) return id;
  }
  return `custom_${Date.now().toString(36)}_${idCounter}_${existing.size}`;
}

function sanitizeExercise(raw: unknown, now: string): CustomExercise | null {
  const rec = toRecord(raw);
  if (!rec) return null;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!id || !name) return null;
  const out: CustomExercise = {
    id,
    name,
    primaryMuscles: normalizeMuscles(rec.primaryMuscles),
    secondaryMuscles: normalizeMuscles(rec.secondaryMuscles),
    equipment: typeof rec.equipment === 'string' ? rec.equipment.trim() : '',
    media: normalizeMedia(rec.media, now),
    createdAt: validDateString(rec.createdAt, now),
    updatedAt: validDateString(rec.updatedAt, now),
  };
  const pattern = optionalTrim(rec.pattern);
  if (pattern) out.pattern = pattern;
  const mechanic = parseMechanic(rec.mechanic);
  if (mechanic) out.mechanic = mechanic;
  const notes = optionalTrim(rec.notes);
  if (notes) out.notes = notes;
  return out;
}

/**
 * Записать список в localStorage с проверкой чтением (некоторые WebView при
 * переполнении квоты не бросают исключение, а молча теряют запись). При сбое —
 * best-effort откат прежнего значения; возвращает true только при успехе.
 */
function persistCustomExercises(list: CustomExercise[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  const payload = JSON.stringify(list);
  let prev: string | null = null;
  try {
    prev = localStorage.getItem(CUSTOM_EXERCISES_KEY);
  } catch {
    prev = null;
  }
  try {
    localStorage.setItem(CUSTOM_EXERCISES_KEY, payload);
    if (localStorage.getItem(CUSTOM_EXERCISES_KEY) !== payload) throw new Error('read-back mismatch');
    return true;
  } catch {
    // Переполнение квоты/запрет хранилища — не роняем UI, но откатываем прежнее значение.
    try {
      if (prev === null) localStorage.removeItem(CUSTOM_EXERCISES_KEY);
      else localStorage.setItem(CUSTOM_EXERCISES_KEY, prev);
    } catch {
      /* откат не удался — хранение недоступно */
    }
    return false;
  }
}

/** Прочитать свои упражнения из localStorage (битые данные → []). */
export function loadCustomExercises(): CustomExercise[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_EXERCISES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = nowIso();
    const seen = new Set<string>();
    const out: CustomExercise[] = [];
    for (const item of parsed) {
      const ex = sanitizeExercise(item, now);
      if (!ex || seen.has(ex.id)) continue;
      seen.add(ex.id);
      out.push(ex);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Создать или обновить своё упражнение. Пустое название отклоняется (список без
 * изменений). id либо берётся из input.id (если уже есть — обновление), либо
 * генерируется `custom_<base36 time>_<counter>` с проверкой уникальности.
 * Одинаковые названия разрешены — различаются по id.
 */
export function saveCustomExercise(input: Partial<CustomExercise> & { name: string }): CustomExercise[] {
  const current = loadCustomExercises();
  const raw = toRecord(input);
  if (!raw) return current;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return current;

  const now = nowIso();
  const existingIds = new Set(current.map((e) => e.id));
  const requestedId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = requestedId || generateId(existingIds);
  const idx = current.findIndex((e) => e.id === id);
  const prev = idx >= 0 ? current[idx] : null;

  const record = prev
    ? sanitizeExercise({ ...prev, ...raw, id, name, createdAt: prev.createdAt, updatedAt: now }, now)
    : sanitizeExercise({ ...raw, id, name, createdAt: now, updatedAt: now }, now);
  if (!record) return current;

  const next = idx >= 0 ? current.map((e, i) => (i === idx ? record : e)) : [...current, record];
  persistCustomExercises(next);
  return next;
}

/** Обновить упражнение по id; неизвестный id → список без изменений. */
export function updateCustomExercise(id: string, patch: Partial<CustomExercise>): CustomExercise[] {
  const current = loadCustomExercises();
  const key = typeof id === 'string' ? id.trim() : '';
  const patchRaw = toRecord(patch);
  if (!key || !patchRaw) return current;
  const idx = current.findIndex((e) => e.id === key);
  if (idx < 0) return current;
  const prev = current[idx];
  const now = nowIso();
  const patchName = typeof patchRaw.name === 'string' ? patchRaw.name.trim() : '';
  const record = sanitizeExercise(
    {
      ...prev,
      ...patchRaw,
      id: prev.id,
      name: patchName || prev.name,
      createdAt: prev.createdAt,
      updatedAt: now,
    },
    now,
  );
  if (!record) return current;
  const next = current.map((e, i) => (i === idx ? record : e));
  persistCustomExercises(next);
  return next;
}

/** Удалить упражнение по id; возвращает обновлённый список. */
export function deleteCustomExercise(id: string): CustomExercise[] {
  const current = loadCustomExercises();
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return current;
  const next = current.filter((e) => e.id !== key);
  if (next.length !== current.length) persistCustomExercises(next);
  return next;
}

/**
 * Импорт JSON (массив или { exercises: [...] }). Некорректный JSON/структура
 * возвращают текущий список с ошибкой. Дубликаты по id пропускаются (skipped),
 * записи без id получают новый сгенерированный id, пустые названия/не-объекты
 * пропускаются с записью в errors. Валидные упражнения добавляются и
 * сохраняются в localStorage.
 */
export function importCustomExercises(json: string): {
  exercises: CustomExercise[];
  added: number;
  skipped: number;
  errors: string[];
} {
  const current = loadCustomExercises();
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof json === 'string' ? json : String(json ?? ''));
  } catch {
    return { exercises: current, added: 0, skipped: 0, errors: ['Некорректный JSON — импорт отменён'] };
  }

  let list: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    list = parsed;
  } else {
    const obj = toRecord(parsed);
    if (obj && Array.isArray(obj.exercises)) list = obj.exercises;
  }
  if (!list) {
    return {
      exercises: current,
      added: 0,
      skipped: 0,
      errors: ['Ожидался массив упражнений или объект { exercises: [...] }'],
    };
  }

  const merged = [...current];
  const ids = new Set(current.map((e) => e.id));
  const now = nowIso();
  let added = 0;
  let skipped = 0;

  for (let i = 0; i < list.length; i += 1) {
    const rec = toRecord(list[i]);
    if (!rec) {
      skipped += 1;
      errors.push(`Запись ${i + 1}: не объект`);
      continue;
    }
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) {
      skipped += 1;
      errors.push(`Запись ${i + 1}: пустое название`);
      continue;
    }
    let id = typeof rec.id === 'string' ? rec.id.trim() : '';
    if (id && ids.has(id)) {
      skipped += 1;
      continue;
    }
    if (!id) id = generateId(ids);
    const record = sanitizeExercise({ ...rec, id, name }, now);
    if (!record) {
      skipped += 1;
      errors.push(`Запись ${i + 1}: некорректные данные`);
      continue;
    }
    ids.add(record.id);
    merged.push(record);
    added += 1;
  }

  if (added > 0) persistCustomExercises(merged);
  return { exercises: merged, added, skipped, errors };
}

/** Сериализовать свои упражнения в JSON (для бэкапа/экспорта). */
export function exportCustomExercises(): string {
  return JSON.stringify(loadCustomExercises());
}

export type CustomExercisesParseResult = { ok: true; added: number; skipped: number } | { ok: false; error: string };

/** Размер строки в байтах UTF-8 (без TextEncoder — по длине строки). */
function utf8ByteLength(text: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  } catch {
    /* ignore */
  }
  return text.length;
}

/** Проверить, что JSON экспорта укладывается в лимит импорта (1 МБ, UTF-8). */
export function isCustomExercisesExportWithinLimit(json: string): boolean {
  if (typeof json !== 'string') return false;
  return utf8ByteLength(json) <= MAX_CUSTOM_EXERCISES_EXPORT_BYTES;
}

/**
 * Сериализовать свои упражнения в версионированный конверт для файла экспорта:
 * `{ format: 'he_custom_exercises', version: 1, exportedAt, exercises: [...] }`.
 */
export function serializeCustomExercisesExport(): string {
  return JSON.stringify({
    format: CUSTOM_EXERCISES_EXPORT_FORMAT,
    version: CUSTOM_EXERCISES_EXPORT_VERSION,
    exportedAt: nowIso(),
    exercises: loadCustomExercises(),
  });
}

function normalizeExerciseNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/ё/g, 'е');
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** Строгая проверка записи из файла импорта; возвращает текст ошибки или null. */
function validateExportItem(raw: unknown, index: number): string | null {
  const rec = toRecord(raw);
  if (!rec) return `Запись ${index + 1}: ожидался объект упражнения`;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!name) return `Запись ${index + 1}: пустое название упражнения`;
  if ('id' in rec && rec.id !== undefined && typeof rec.id !== 'string') {
    return `Запись ${index + 1}: поле id должно быть строкой`;
  }
  if ('primaryMuscles' in rec && !isStringArray(rec.primaryMuscles)) {
    return `Запись ${index + 1}: primaryMuscles должен быть массивом строк`;
  }
  if ('secondaryMuscles' in rec && !isStringArray(rec.secondaryMuscles)) {
    return `Запись ${index + 1}: secondaryMuscles должен быть массивом строк`;
  }
  for (const field of ['equipment', 'pattern', 'notes', 'createdAt', 'updatedAt'] as const) {
    if (field in rec && rec[field] !== undefined && typeof rec[field] !== 'string') {
      return `Запись ${index + 1}: поле ${field} должно быть строкой`;
    }
  }
  if ('mechanic' in rec && rec.mechanic !== undefined) {
    if (parseMechanic(rec.mechanic) === undefined) {
      return `Запись ${index + 1}: mechanic должен быть compound или isolation`;
    }
  }
  if ('media' in rec && rec.media !== undefined && rec.media !== null) {
    const media = toRecord(rec.media);
    if (!media || typeof media.dataUrl !== 'string') {
      return `Запись ${index + 1}: некорректное медиа`;
    }
    if (!normalizeMediaDataUrl(media.dataUrl)) {
      return `Запись ${index + 1}: медиа должно быть base64 PNG/JPEG/WebP/GIF/MP4 до ~1,5 МБ`;
    }
  }
  return null;
}

/**
 * Строгий импорт файла своих упражнений (JSON, до 1 МБ UTF-8):
 *  - принимает версионированный конверт `{ format: 'he_custom_exercises', version: 1,
 *    exercises: [...] }` или устаревший плоский массив из exportCustomExercises();
 *  - проверяет все записи целиком: при любом нарушении импорт отменяется
 *    (`{ ok: false, error }`), хранилище не меняется;
 *  - валидные записи получают новые сгенерированные id (импортированные id
 *    игнорируются), дубликаты по названию (без учёта регистра/ё) пропускаются.
 */
export function parseCustomExercisesExport(text: string): CustomExercisesParseResult {
  if (typeof text !== 'string') return { ok: false, error: 'Файл не прочитан — импорт отменён' };
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return { ok: false, error: 'Файл пустой — импорт отменён' };
  if (!isCustomExercisesExportWithinLimit(trimmed)) {
    return { ok: false, error: 'Файл больше 1 МБ — импорт отменён' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Некорректный JSON — импорт отменён' };
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else {
    const obj = toRecord(parsed);
    if (!obj) {
      return { ok: false, error: 'Неизвестный формат файла: ожидается экспорт своих упражнений' };
    }
    if (obj.format !== CUSTOM_EXERCISES_EXPORT_FORMAT || obj.version !== CUSTOM_EXERCISES_EXPORT_VERSION) {
      return {
        ok: false,
        error: 'Неподдерживаемый формат файла: нужен экспорт своих упражнений (format he_custom_exercises, версия 1)',
      };
    }
    if (!Array.isArray(obj.exercises)) {
      return { ok: false, error: 'Повреждённый файл экспорта: поле exercises должно быть массивом' };
    }
    list = obj.exercises;
  }

  if (list.length === 0) return { ok: false, error: 'В файле нет упражнений — импортировать нечего' };
  for (let i = 0; i < list.length; i += 1) {
    const error = validateExportItem(list[i], i);
    if (error) return { ok: false, error };
  }

  const current = loadCustomExercises();
  const ids = new Set(current.map((e) => e.id));
  const names = new Set(current.map((e) => normalizeExerciseNameKey(e.name)));
  const now = nowIso();
  const merged = [...current];
  let added = 0;
  let skipped = 0;

  for (const item of list) {
    const rec = item as Record<string, unknown>;
    const name = (rec.name as string).trim();
    const nameKey = normalizeExerciseNameKey(name);
    if (names.has(nameKey)) {
      skipped += 1;
      continue;
    }
    const id = generateId(ids);
    // Импортированный id игнорируется: запись всегда получает новый локальный id.
    const record = sanitizeExercise({ ...rec, id, name, createdAt: now, updatedAt: now }, now);
    if (!record) {
      skipped += 1;
      continue;
    }
    ids.add(record.id);
    names.add(nameKey);
    merged.push(record);
    added += 1;
  }

  if (added > 0 && !persistCustomExercises(merged)) {
    return { ok: false, error: 'Не удалось сохранить: хранилище переполнено' };
  }
  return { ok: true, added, skipped };
}
