/**
 * custom-exercise-store.ts — E-03: свои упражнения и медиа (только на устройстве).
 *
 * Хранение — localStorage `he_custom_exercises_v1` (try/catch, SSR-safe).
 * Медиа принимается только как base64 data URL: image/png|jpeg|webp|gif или
 * video/mp4, не больше 2 000 000 символов (~2 МБ). Внешние URL, SVG и прочие
 * схемы отклоняются. Медиа остаётся локальным и никуда не отправляется.
 *
 * Примечание о приватности: вырезать EXIF/геолокацию из уже готового data URL
 * на клиенте без перекодирования байтов (canvas/повторное кодирование) нельзя —
 * поэтому исходные метаданные файла могут сохраняться; ограничивайтесь
 * локальным хранением и не публикуйте data URL наружу. Само приложение медиа
 * не экспортирует в сеть.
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

function persistCustomExercises(list: CustomExercise[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(list));
  } catch {
    /* переполнение квоты/запрет хранилища — не роняем UI */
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
