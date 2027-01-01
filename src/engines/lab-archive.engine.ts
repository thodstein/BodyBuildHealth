/**
 * lab-archive.engine.ts — локальный архив бланков анализов (OCR-текст).
 *
 * Чистый слой без React/DOM: хранилище — localStorage (`he_lab_archive_v1`).
 * Запись — это распознанный текст бланка вместе с календарной датой
 * (`YYYY-MM-DD`, только канон `core/local-date`), необязательной
 * лабораторией, названием, метками и числом маркеров.
 *
 * Инварианты:
 *  - не больше `LAB_ARCHIVE_LIMIT` (200) записей;
 *  - `ocrText` обрезается до `LAB_ARCHIVE_OCR_MAX` (20 000) символов;
 *  - запись подтверждается обратным чтением (read-back), иначе — ошибка `quota`;
 *  - мусор в localStorage игнорируется поштучно, а не роняет список;
 *  - id детерминированный: `a_<timestamp base36>_<счётчик base36>`, без случайных значений.
 *
 * Экспорт/импорт JSON — конверт `{ format: 'lab-archive', version: 1, exportedAt, entries }`;
 * при импорте дополнительно принимается голый массив записей (строгая валидация каждой).
 */
import { isIsoDate } from '../core/local-date';

export const LAB_ARCHIVE_KEY = 'he_lab_archive_v1';
export const LAB_ARCHIVE_LIMIT = 200;
export const LAB_ARCHIVE_OCR_MAX = 20_000;
export const LAB_ARCHIVE_TITLE_MAX = 200;
export const LAB_ARCHIVE_LAB_MAX = 120;
export const LAB_ARCHIVE_TAG_MAX = 40;
export const LAB_ARCHIVE_TAGS_MAX = 20;
export const LAB_ARCHIVE_FORMAT = 'lab-archive';
export const LAB_ARCHIVE_VERSION = 1;

export type LabArchiveErrorCode = 'invalid_json' | 'wrong_format' | 'bad_entry' | 'empty' | 'quota' | 'limit';

/** Ошибка архива с машинным кодом: UI показывает честный текст, тесты — код. */
export class LabArchiveError extends Error {
  readonly code: LabArchiveErrorCode;

  constructor(code: LabArchiveErrorCode, message: string) {
    super(message);
    this.name = 'LabArchiveError';
    this.code = code;
  }
}

export interface LabArchiveEntry {
  id: string;
  /** Календарная дата бланка `YYYY-MM-DD` (локальный календарь). */
  date: string;
  /** Лаборатория (произвольная строка, необязательна). */
  lab?: string;
  title: string;
  /** Распознанный текст бланка; хранится не длиннее `LAB_ARCHIVE_OCR_MAX`. */
  ocrText: string;
  tags?: string[];
  markersCount?: number;
  /** ISO-таймстемп события (UTC корректен). */
  createdAt: string;
  updatedAt: string;
}

export interface LabArchiveInput {
  date: string;
  lab?: string;
  title: string;
  ocrText: string;
  tags?: string[];
  markersCount?: number;
}

export interface LabArchivePatch {
  date?: string;
  lab?: string;
  title?: string;
  ocrText?: string;
  tags?: string[];
  markersCount?: number;
}

export interface LabArchiveAddOptions {
  /** Инъектируемый генератор id для тестов; по умолчанию детерминированный. */
  idGen?: () => string;
  /** Инъектируемые часы для тестов. */
  now?: () => Date;
}

export interface LabArchiveUpdateOptions {
  now?: () => Date;
}

export interface LabArchiveSearchFilters {
  lab?: string;
  dateFrom?: string;
  dateTo?: string;
  tag?: string;
}

export interface LabArchiveLabStat {
  lab: string;
  count: number;
  lastDate: string;
}

export interface LabArchiveStats {
  total: number;
  labs: LabArchiveLabStat[];
}

export interface LabArchiveExport {
  format: typeof LAB_ARCHIVE_FORMAT;
  version: typeof LAB_ARCHIVE_VERSION;
  exportedAt: string;
  entries: LabArchiveEntry[];
}

export interface LabArchiveImportResult {
  added: number;
  skipped: number;
  total: number;
  entries: LabArchiveEntry[];
}

export const LAB_ARCHIVE_CSV_HEADERS = [
  'Дата',
  'Название',
  'Лаборатория',
  'Теги',
  'Маркеров',
  'Создано',
  'Обновлено',
  'Текст',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && Number.isFinite(Date.parse(trimmed));
}

/** Нормализация строки для поиска и дедупа: нижний регистр, ё → е. */
function normalizeSearch(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');
}

function normalizeLab(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const lab = value.trim().slice(0, LAB_ARCHIVE_LAB_MAX).trim();
  return lab ? lab : undefined;
}

function normalizeOcrText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n?/g, '\n').trim().slice(0, LAB_ARCHIVE_OCR_MAX);
}

function normalizeTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, LAB_ARCHIVE_TAG_MAX).trim();
    if (!tag) continue;
    const key = normalizeSearch(tag);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= LAB_ARCHIVE_TAGS_MAX) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizeMarkersCount(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.trunc(value);
}

function requireDate(value: unknown): string {
  const date = typeof value === 'string' ? value.trim() : '';
  if (!isIsoDate(date)) {
    throw new LabArchiveError('bad_entry', 'Дата должна быть в формате ГГГГ-ММ-ДД');
  }
  return date;
}

interface NormalizedFields {
  date: string;
  title: string;
  ocrText: string;
  lab?: string;
  tags?: string[];
  markersCount?: number;
}

function normalizeInput(input: LabArchiveInput): NormalizedFields {
  if (!isRecord(input)) {
    throw new LabArchiveError('bad_entry', 'Некорректные данные бланка');
  }
  const date = requireDate(input.date);
  const titleRaw = typeof input.title === 'string' ? input.title.trim() : '';
  if (!titleRaw) throw new LabArchiveError('bad_entry', 'Укажите название бланка');
  const title = titleRaw.slice(0, LAB_ARCHIVE_TITLE_MAX);
  const ocrText = normalizeOcrText(input.ocrText);
  if (!ocrText) throw new LabArchiveError('bad_entry', 'Вставьте текст бланка или выберите файл');
  let markersCount: number | undefined;
  if (input.markersCount !== undefined) {
    if (typeof input.markersCount !== 'number' || !Number.isFinite(input.markersCount) || input.markersCount < 0) {
      throw new LabArchiveError('bad_entry', 'Число маркеров должно быть неотрицательным числом');
    }
    markersCount = Math.trunc(input.markersCount);
  }
  const lab = normalizeLab(input.lab);
  const tags = normalizeTags(input.tags);
  return {
    date,
    title,
    ocrText,
    ...(lab ? { lab } : {}),
    ...(tags ? { tags } : {}),
    ...(markersCount !== undefined ? { markersCount } : {}),
  };
}

/** Толерантный разбор записи из localStorage: битая запись → null (игнор). */
function sanitizeStoredEntry(raw: unknown): LabArchiveEntry | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isIsoDate(date)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, LAB_ARCHIVE_TITLE_MAX) : '';
  if (!title) return null;
  const ocrText = normalizeOcrText(raw.ocrText);
  if (!ocrText) return null;
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt.trim() : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt.trim() : '';
  if (!isTimestamp(createdAt) || !isTimestamp(updatedAt)) return null;
  const entry: LabArchiveEntry = { id, date, title, ocrText, createdAt, updatedAt };
  const lab = normalizeLab(raw.lab);
  if (lab) entry.lab = lab;
  const tags = normalizeTags(raw.tags);
  if (tags) entry.tags = tags;
  const markersCount = normalizeMarkersCount(raw.markersCount);
  if (markersCount !== undefined) entry.markersCount = markersCount;
  return entry;
}

/** Строгий разбор записи для импорта JSON: любое нарушение — `bad_entry`. */
function strictParseEntry(raw: unknown, index: number): LabArchiveEntry {
  const where = `Запись ${index + 1}`;
  if (!isRecord(raw)) throw new LabArchiveError('bad_entry', `${where}: ожидается объект`);
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) throw new LabArchiveError('bad_entry', `${where}: не указан id`);

  const rawDate = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isIsoDate(rawDate)) {
    throw new LabArchiveError('bad_entry', `${where}: некорректная дата (нужен формат ГГГГ-ММ-ДД)`);
  }
  const titleRaw = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!titleRaw) throw new LabArchiveError('bad_entry', `${where}: пустое название`);
  const ocrText = normalizeOcrText(raw.ocrText);
  if (!ocrText) throw new LabArchiveError('bad_entry', `${where}: пустой текст бланка`);

  if (raw.lab !== undefined && typeof raw.lab !== 'string') {
    throw new LabArchiveError('bad_entry', `${where}: поле lab должно быть строкой`);
  }
  const lab = raw.lab === undefined ? undefined : normalizeLab(raw.lab);

  let tags: string[] | undefined;
  if (raw.tags !== undefined) {
    if (!Array.isArray(raw.tags) || raw.tags.some((tag) => typeof tag !== 'string')) {
      throw new LabArchiveError('bad_entry', `${where}: поле tags должно быть массивом строк`);
    }
    tags = normalizeTags(raw.tags);
  }

  let markersCount: number | undefined;
  if (raw.markersCount !== undefined) {
    if (typeof raw.markersCount !== 'number' || !Number.isFinite(raw.markersCount) || raw.markersCount < 0) {
      throw new LabArchiveError('bad_entry', `${where}: markersCount должно быть неотрицательным числом`);
    }
    markersCount = Math.trunc(raw.markersCount);
  }

  if (!isTimestamp(raw.createdAt)) {
    throw new LabArchiveError('bad_entry', `${where}: некорректное createdAt`);
  }
  if (!isTimestamp(raw.updatedAt)) {
    throw new LabArchiveError('bad_entry', `${where}: некорректное updatedAt`);
  }
  const createdAt = raw.createdAt.trim();
  const updatedAt = raw.updatedAt.trim();

  return {
    id,
    date: rawDate,
    title: titleRaw.slice(0, LAB_ARCHIVE_TITLE_MAX),
    ocrText,
    createdAt,
    updatedAt,
    ...(lab ? { lab } : {}),
    ...(tags ? { tags } : {}),
    ...(markersCount !== undefined ? { markersCount } : {}),
  };
}

function compareArchiveEntries(a: LabArchiveEntry, b: LabArchiveEntry): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
}

function archiveEntryKey(entry: LabArchiveEntry): string {
  return `${entry.date}\u0000${normalizeSearch(entry.title.trim())}\u0000${normalizeSearch((entry.lab ?? '').trim())}`;
}

function readStoredArchiveRaw(): unknown[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LAB_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Записать отсортированный список с read-back; несовпадение/квота → `quota`. */
function writeArchiveEntries(entries: readonly LabArchiveEntry[]): LabArchiveEntry[] {
  const sorted = entries.slice().sort(compareArchiveEntries).slice(0, LAB_ARCHIVE_LIMIT);
  const payload = JSON.stringify(sorted);
  try {
    if (typeof localStorage === 'undefined') {
      throw new LabArchiveError('quota', 'Хранилище устройства недоступно');
    }
    localStorage.setItem(LAB_ARCHIVE_KEY, payload);
  } catch (err) {
    if (err instanceof LabArchiveError) throw err;
    throw new LabArchiveError('quota', 'Не удалось сохранить архив: хранилище переполнено или недоступно');
  }
  let back: string | null = null;
  try {
    back = localStorage.getItem(LAB_ARCHIVE_KEY);
  } catch {
    back = null;
  }
  if (back !== payload) {
    throw new LabArchiveError('quota', 'Не удалось сохранить архив: запись не подтвердилась');
  }
  return sorted;
}

let archiveIdSeq = 0;

function nextArchiveId(existing: readonly LabArchiveEntry[], nowDate: Date): string {
  const ms = Number.isFinite(nowDate.getTime()) ? Math.max(0, nowDate.getTime()) : 0;
  const stamp = ms.toString(36);
  const used = new Set(existing.map((entry) => entry.id));
  let id = '';
  do {
    archiveIdSeq += 1;
    id = `a_${stamp}_${archiveIdSeq.toString(36).padStart(4, '0')}`;
  } while (used.has(id));
  return id;
}

function resolveNowDate(options?: { now?: () => Date }): Date {
  const date = options?.now ? options.now() : new Date();
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new LabArchiveError('bad_entry', 'Некорректная дата создания записи');
  }
  return date;
}

/**
 * Список записей архива: мусор игнорируется, дубли id отбрасываются,
 * лимит 200 соблюдается, порядок — дата desc, затем createdAt desc.
 */
export function listLabArchive(): LabArchiveEntry[] {
  const out: LabArchiveEntry[] = [];
  const seen = new Set<string>();
  for (const item of readStoredArchiveRaw()) {
    const entry = sanitizeStoredEntry(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push(entry);
  }
  out.sort(compareArchiveEntries);
  return out.slice(0, LAB_ARCHIVE_LIMIT);
}

/** Запись по id или `null`. */
export function getLabArchiveEntry(id: string): LabArchiveEntry | null {
  const clean = typeof id === 'string' ? id.trim() : '';
  if (!clean) return null;
  return listLabArchive().find((entry) => entry.id === clean) ?? null;
}

/**
 * Добавить бланк в архив. Валидация даты/названия/текста → `bad_entry`,
 * лимит 200 → `limit`, сбой записи → `quota`.
 */
export function addLabArchiveEntry(input: LabArchiveInput, options?: LabArchiveAddOptions): LabArchiveEntry {
  const fields = normalizeInput(input);
  const existing = listLabArchive();
  if (existing.length >= LAB_ARCHIVE_LIMIT) {
    throw new LabArchiveError('limit', `Достигнут лимит архива (${LAB_ARCHIVE_LIMIT} записей)`);
  }
  const nowDate = resolveNowDate(options);
  const nowIso = nowDate.toISOString();

  let id: string;
  if (options?.idGen) {
    const generated = options.idGen();
    id = typeof generated === 'string' ? generated.trim() : '';
    if (!id) throw new LabArchiveError('bad_entry', 'Генератор id вернул пустой идентификатор');
    if (existing.some((entry) => entry.id === id)) {
      throw new LabArchiveError('bad_entry', `Запись с id «${id}» уже есть в архиве`);
    }
  } else {
    id = nextArchiveId(existing, nowDate);
  }

  const entry: LabArchiveEntry = {
    id,
    date: fields.date,
    title: fields.title,
    ocrText: fields.ocrText,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...(fields.lab ? { lab: fields.lab } : {}),
    ...(fields.tags ? { tags: fields.tags } : {}),
    ...(fields.markersCount !== undefined ? { markersCount: fields.markersCount } : {}),
  };
  writeArchiveEntries([...existing, entry]);
  return entry;
}

/**
 * Обновить запись по id. Неизвестный id → `null` (без записи в хранилище).
 * `createdAt` сохраняется, `updatedAt` обновляется. Пустые `lab`/`tags`/`markersCount`
 * очищают соответствующее поле.
 */
export function updateLabArchiveEntry(
  id: string,
  patch: LabArchivePatch,
  options?: LabArchiveUpdateOptions,
): LabArchiveEntry | null {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!cleanId) return null;
  const existing = listLabArchive();
  const idx = existing.findIndex((entry) => entry.id === cleanId);
  if (idx < 0) return null;
  if (!isRecord(patch)) throw new LabArchiveError('bad_entry', 'Некорректные данные изменения');

  const next: LabArchiveEntry = { ...existing[idx] };
  if (patch.date !== undefined) next.date = requireDate(patch.date);
  if (patch.title !== undefined) {
    const titleRaw = typeof patch.title === 'string' ? patch.title.trim() : '';
    if (!titleRaw) throw new LabArchiveError('bad_entry', 'Укажите название бланка');
    next.title = titleRaw.slice(0, LAB_ARCHIVE_TITLE_MAX);
  }
  if (patch.ocrText !== undefined) {
    const ocrText = normalizeOcrText(patch.ocrText);
    if (!ocrText) throw new LabArchiveError('bad_entry', 'Вставьте текст бланка или выберите файл');
    next.ocrText = ocrText;
  }
  if ('lab' in patch) {
    const lab = normalizeLab(patch.lab);
    if (lab) next.lab = lab;
    else delete next.lab;
  }
  if ('tags' in patch) {
    const tags = normalizeTags(patch.tags);
    if (tags) next.tags = tags;
    else delete next.tags;
  }
  if ('markersCount' in patch) {
    if (patch.markersCount === undefined) {
      delete next.markersCount;
    } else {
      if (typeof patch.markersCount !== 'number' || !Number.isFinite(patch.markersCount) || patch.markersCount < 0) {
        throw new LabArchiveError('bad_entry', 'Число маркеров должно быть неотрицательным числом');
      }
      next.markersCount = Math.trunc(patch.markersCount);
    }
  }
  next.updatedAt = resolveNowDate(options).toISOString();
  existing[idx] = next;
  writeArchiveEntries(existing);
  return next;
}

/** Удалить запись по id. `true` — запись была и удалена. */
export function removeLabArchiveEntry(id: string): boolean {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!cleanId) return false;
  const existing = listLabArchive();
  const next = existing.filter((entry) => entry.id !== cleanId);
  if (next.length === existing.length) return false;
  writeArchiveEntries(next);
  return true;
}

/**
 * Поиск по архиву: title/lab/ocrText/tags без учёта регистра, ё → е.
 * Несколько слов запроса ищутся по принципу «все должны встретиться».
 * Фильтры: лаборатория и тег — точное совпадение (без регистра), даты включительно.
 * Сортировка: дата desc, затем createdAt desc.
 */
export function searchLabArchive(query: string, filters?: LabArchiveSearchFilters): LabArchiveEntry[] {
  const entries = listLabArchive();
  const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const labFilter = normalizeSearch(filters?.lab).trim();
  const tagFilter = normalizeSearch(filters?.tag).trim();
  const rawFrom = typeof filters?.dateFrom === 'string' ? filters.dateFrom.trim() : '';
  const rawTo = typeof filters?.dateTo === 'string' ? filters.dateTo.trim() : '';
  const dateFrom = isIsoDate(rawFrom) ? rawFrom : '';
  const dateTo = isIsoDate(rawTo) ? rawTo : '';

  return entries.filter((entry) => {
    if (dateFrom && entry.date < dateFrom) return false;
    if (dateTo && entry.date > dateTo) return false;
    if (labFilter && normalizeSearch(entry.lab ?? '') !== labFilter) return false;
    if (tagFilter && !(entry.tags ?? []).some((tag) => normalizeSearch(tag) === tagFilter)) return false;
    if (tokens.length > 0) {
      const haystack = normalizeSearch([entry.title, entry.lab ?? '', entry.ocrText, ...(entry.tags ?? [])].join(' '));
      if (tokens.some((token) => !haystack.includes(token))) return false;
    }
    return true;
  });
}

/** Статистика: всего записей и сгруппированные по лаборатории (count desc). */
export function labArchiveStats(entries: readonly LabArchiveEntry[]): LabArchiveStats {
  const list: readonly LabArchiveEntry[] = Array.isArray(entries) ? entries : [];
  const byLab = new Map<string, LabArchiveLabStat>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const lab = typeof entry.lab === 'string' ? entry.lab.trim() : '';
    if (!lab) continue;
    const key = normalizeSearch(lab);
    const date = typeof entry.date === 'string' ? entry.date : '';
    const prev = byLab.get(key);
    if (prev) {
      prev.count += 1;
      if (date > prev.lastDate) prev.lastDate = date;
    } else {
      byLab.set(key, { lab, count: 1, lastDate: date });
    }
  }
  const labs = [...byLab.values()].sort(
    (a, b) => b.count - a.count || a.lab.localeCompare(b.lab, 'ru') || b.lastDate.localeCompare(a.lastDate),
  );
  return { total: list.length, labs };
}

/** JSON-экспорт архива (конверт lab-archive v1). */
export function exportLabArchiveJson(): string {
  const payload: LabArchiveExport = {
    format: LAB_ARCHIVE_FORMAT,
    version: LAB_ARCHIVE_VERSION,
    exportedAt: new Date().toISOString(),
    entries: listLabArchive(),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Разбор JSON импорта: конверт lab-archive v1 или голый массив записей.
 * Ошибки: `empty` (пусто/нет записей), `invalid_json`, `wrong_format`, `bad_entry`.
 */
export function parseLabArchiveJson(text: string): LabArchiveEntry[] {
  const raw = typeof text === 'string' ? text.replace(/^\uFEFF/, '').trim() : '';
  if (!raw) throw new LabArchiveError('empty', 'Файл пуст — нет записей для импорта');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LabArchiveError('invalid_json', 'Файл не является корректным JSON');
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (isRecord(parsed)) {
    if (parsed.format !== LAB_ARCHIVE_FORMAT || parsed.version !== LAB_ARCHIVE_VERSION) {
      throw new LabArchiveError('wrong_format', 'Неизвестный формат архива бланков');
    }
    if (!Array.isArray(parsed.entries)) {
      throw new LabArchiveError('wrong_format', 'В файле нет списка записей архива');
    }
    list = parsed.entries;
  } else {
    throw new LabArchiveError('wrong_format', 'Ожидается объект архива или массив записей');
  }
  if (list.length === 0) throw new LabArchiveError('empty', 'В файле нет записей архива');

  const out: LabArchiveEntry[] = [];
  const seen = new Set<string>();
  list.forEach((item, index) => {
    const entry = strictParseEntry(item, index);
    if (seen.has(entry.id)) {
      throw new LabArchiveError('bad_entry', `Запись ${index + 1}: повторяется id «${entry.id}»`);
    }
    seen.add(entry.id);
    out.push(entry);
  });
  return out;
}

/**
 * Слияние без записи в хранилище: дедуп по id или по ключу date+title+lab
 * (название/лаборатория сравниваются без регистра и ё/е). Приоритет у existing.
 */
export function mergeLabArchive(
  existing: readonly LabArchiveEntry[],
  incoming: readonly LabArchiveEntry[],
): LabArchiveEntry[] {
  const out: LabArchiveEntry[] = [];
  const ids = new Set<string>();
  const keys = new Set<string>();
  const add = (raw: unknown): void => {
    const entry = sanitizeStoredEntry(raw);
    if (!entry) return;
    const key = archiveEntryKey(entry);
    if (ids.has(entry.id) || keys.has(key)) return;
    ids.add(entry.id);
    keys.add(key);
    out.push(entry);
  };
  const left: readonly LabArchiveEntry[] = Array.isArray(existing) ? existing : [];
  const right: readonly LabArchiveEntry[] = Array.isArray(incoming) ? incoming : [];
  for (const entry of left) add(entry);
  for (const entry of right) add(entry);
  return out;
}

/**
 * Импорт записей в хранилище: слияние с текущим архивом, лимит 200 → `limit`,
 * сбой записи → `quota`. Возвращает число добавленных/пропущенных записей.
 */
export function importLabArchive(incoming: readonly LabArchiveEntry[]): LabArchiveImportResult {
  const list: readonly LabArchiveEntry[] = Array.isArray(incoming) ? incoming : [];
  const existing = listLabArchive();
  const existingUnique = mergeLabArchive(existing, []);
  const merged = mergeLabArchive(existing, list);
  const added = Math.max(0, merged.length - existingUnique.length);
  if (merged.length > LAB_ARCHIVE_LIMIT) {
    const free = Math.max(0, LAB_ARCHIVE_LIMIT - existingUnique.length);
    throw new LabArchiveError(
      'limit',
      `Лимит архива — ${LAB_ARCHIVE_LIMIT} записей; свободно ${free}, а новых ${added}`,
    );
  }
  const saved = added > 0 ? writeArchiveEntries(merged) : existingUnique;
  return {
    added,
    skipped: Math.max(0, list.length - added),
    total: saved.length,
    entries: saved,
  };
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  const safe = /^'*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV (BOM, разделитель `;`, все данные в кавычках) — для Excel и отчётов. */
export function buildLabArchiveCsv(entries: readonly LabArchiveEntry[]): string {
  const list: readonly LabArchiveEntry[] = Array.isArray(entries) ? entries : [];
  const lines = [LAB_ARCHIVE_CSV_HEADERS.join(';')];
  for (const entry of list) {
    if (!entry) continue;
    lines.push(
      [
        entry.date,
        entry.title,
        entry.lab ?? '',
        (entry.tags ?? []).join(', '),
        entry.markersCount !== undefined ? entry.markersCount : '',
        entry.createdAt,
        entry.updatedAt,
        entry.ocrText,
      ]
        .map(csvCell)
        .join(';'),
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}
