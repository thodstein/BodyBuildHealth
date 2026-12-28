/**
 * Enhanced nutrition diary storage system with:
 * - Data validation
 * - Migration support
 * - Quota error handling
 * - Type safety
 * - Unified storage (replaces dual nutrition_diary / he_food_log)
 */

import { DiaryMealItem, DiaryDay, DiaryData } from './diary-storage';

// Version tracking for migrations
const STORAGE_VERSION = 2;
const DIARY_KEY = 'nutrition_diary_v2';
const LEGACY_KEYS = ['nutrition_diary', 'he_food_log'];
/** FIX (аудит NUT-01): карантин битых данных — дневник не удаляется молча. */
const QUARANTINE_KEY = 'nutrition_diary_v2_quarantine';
const diaryListeners = new Set<(data: DiaryData) => void>();

// Validation helpers
export function isValidMealItem(item: unknown): item is DiaryMealItem {
  if (typeof item !== 'object' || item === null) return false;
  const m = item as Record<string, unknown>;
  return (
    typeof m['name'] === 'string' &&
    typeof m['kcal'] === 'number' &&
    typeof m['p'] === 'number' &&
    typeof m['f'] === 'number' &&
    typeof m['c'] === 'number' &&
    Number.isFinite(m['kcal'] as number) &&
    Number.isFinite(m['p'] as number) &&
    Number.isFinite(m['f'] as number) &&
    Number.isFinite(m['c'] as number) &&
    (m['kcal'] as number) >= 0 &&
    (m['p'] as number) >= 0 &&
    (m['f'] as number) >= 0 &&
    (m['c'] as number) >= 0
  );
}

function isValidDay(day: unknown): day is DiaryDay {
  if (typeof day !== 'object' || day === null) return false;
  const d = day as Record<string, unknown>;
  if (typeof d['meals'] !== 'object' || d['meals'] === null) return false;
  const meals = d['meals'] as Record<string, unknown>;
  return Object.values(meals).every((items: unknown) => Array.isArray(items) && items.every(isValidMealItem));
}

function isValidData(data: unknown): data is DiaryData {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return false;
  return Object.entries(data).every(
    ([date, day]) => typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}$/) && isValidDay(day),
  );
}

// Migration functions
/** FIX (аудит NUT-23): «250 г» → 250, а не 100 из-за `Number("250 г") = NaN`. */
function coerceQty(q: unknown): number {
  if (typeof q === 'number' && Number.isFinite(q) && q > 0) return Math.round(q);
  if (typeof q === 'string') {
    const m = q.replace(',', '.').match(/\d+(?:\.\d+)?/);
    const n = m ? Number(m[0]) : NaN;
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return 100;
}

/** Только непустые строковые заметки (аддитивное поле mealNotes). */
function sanitizeMealNotes(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [meal, note] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof meal !== 'string' || !meal.trim()) continue;
    if (typeof note !== 'string') continue;
    const text = note.trim().slice(0, 300);
    if (text) out[meal] = text;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mergeMealNotes(a: unknown, b: unknown): Record<string, string> | undefined {
  return sanitizeMealNotes({ ...(sanitizeMealNotes(a) || {}), ...(sanitizeMealNotes(b) || {}) });
}

/**
 * FIX (аудит NUT-01): спасаем всё, что валидно, вместо удаления дневника.
 * Битая запись/день выпадают, остальное остаётся; исходный JSON уходит в карантин.
 */
function salvageDiary(raw: unknown): { data: DiaryData; dropped: number } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { data: {}, dropped: 1 };
  }
  const out: DiaryData = {};
  let dropped = 0;
  for (const [date, day] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof day !== 'object' || day === null) {
      dropped++;
      continue;
    }
    const meals = (day as Record<string, unknown>)['meals'];
    if (typeof meals !== 'object' || meals === null || Array.isArray(meals)) {
      dropped++;
      continue;
    }
    const mealsOut: Record<string, DiaryMealItem[]> = {};
    for (const [mealType, items] of Object.entries(meals as Record<string, unknown>)) {
      if (!Array.isArray(items)) {
        dropped++;
        continue;
      }
      const good = items.filter(isValidMealItem) as DiaryMealItem[];
      dropped += items.length - good.length;
      if (good.length > 0) mealsOut[mealType] = good;
    }
    const notes = sanitizeMealNotes((day as Record<string, unknown>)['mealNotes']);
    if (Object.keys(mealsOut).length > 0 || notes) {
      out[date] = notes ? { meals: mealsOut, mealNotes: notes } : { meals: mealsOut };
    }
  }
  return { data: out, dropped };
}

function migrateV1ToV2(data: DiaryData): DiaryData {
  // V1 → V2: normalize micros, ensure qty is number
  const migrated: DiaryData = {};
  for (const [date, day] of Object.entries(data)) {
    const newMeals: Record<string, DiaryMealItem[]> = {};
    for (const [mealType, items] of Object.entries(day.meals || {})) {
      newMeals[mealType] = items.map((item) => ({
        ...item,
        qty: coerceQty(item.qty),
        micros: item.micros || {},
      }));
    }
    const notes = sanitizeMealNotes(day.mealNotes);
    migrated[date] = notes ? { meals: newMeals, mealNotes: notes } : { meals: newMeals };
  }
  return migrated;
}

function runMigrations(data: DiaryData, fromVersion: number): DiaryData {
  let result = data;
  if (fromVersion < 2) result = migrateV1ToV2(result);
  return result;
}

// Storage error handling
export class StorageQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageValidationError';
  }
}

// Main storage API
export function readDiaryV2(): DiaryData {
  try {
    const raw = localStorage.getItem(DIARY_KEY);
    if (!raw) return migrateFromLegacy();

    const parsed = JSON.parse(raw);
    const version = typeof parsed?.__version === 'number' ? parsed.__version : 1;
    const { __version: _version, ...dataWithoutVersion } = parsed;

    if (!isValidData(dataWithoutVersion)) {
      // FIX (аудит NUT-01): раньше здесь стоял `removeItem` — одна битая строка стирала
      // весь дневник. Теперь: карантин исходника + спасение валидных дней/позиций.
      const { data: salvaged, dropped } = salvageDiary(dataWithoutVersion);
      console.warn(
        `[DiaryStorage] Invalid data format: salvaged ${Object.keys(salvaged).length} days, dropped ${dropped}`,
      );
      try {
        localStorage.setItem(
          QUARANTINE_KEY,
          JSON.stringify({ at: new Date().toISOString(), dropped, raw: dataWithoutVersion }),
        );
      } catch {
        // Карантин не обязан влезть (квота) — главное не удалять данные.
      }
      if (Object.keys(salvaged).length > 0) {
        try {
          writeDiaryV2(salvaged);
        } catch {
          // Не смогли перезаписать — вернём спасённое в память, исходник остаётся в карантине.
        }
        return salvaged;
      }
      // Спасать нечего: НЕ удаляем ключ, чтобы данные можно было выгрузить/починить.
      return migrateFromLegacy();
    }

    const migrated = runMigrations(dataWithoutVersion, version);
    if (version < STORAGE_VERSION) writeDiaryV2(migrated);
    return migrated;
  } catch (e) {
    console.error('[DiaryStorage] Read error:', e);
    return {};
  }
}

export function writeDiaryV2(data: DiaryData): void {
  try {
    const payload = JSON.stringify({ ...data, __version: STORAGE_VERSION });
    localStorage.setItem(DIARY_KEY, payload);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      // FIX button-audit: раньше при quota писатель молча обрезал историю до 90
      // дней и сохранял урезанное — saveDiary возвращал «успех», а дни старше
      // 90 исчезали без баннера и совета экспортировать. Теперь честный отказ:
      // вызывающий получит false и покажет ошибку, ничего не теряя молча.
      throw new StorageQuotaError('LocalStorage quota exceeded. Please export your data and clear old entries.');
    }
    throw e;
  }
  diaryListeners.forEach((listener) => {
    try {
      listener(data);
    } catch (error) {
      console.error('[DiaryStorage] Listener error:', error);
    }
  });
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('he-diary-updated'));
    }
  } catch {}
}

// Migrate from legacy storage systems
function migrateFromLegacy(): DiaryData {
  for (const key of LEGACY_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (isValidData(parsed)) {
        console.log(`[DiaryStorage] Migrated data from ${key}`);
        const migrated = migrateV1ToV2(parsed);
        writeDiaryV2(migrated);
        localStorage.removeItem(key); // Remove legacy data
        return migrated;
      }
    } catch {
      // Ignore parse errors for legacy data
    }
  }
  return {};
}

// CRUD operations with validation
export function getDayV2(dateISO: string): DiaryDay | undefined {
  const data = readDiaryV2();
  return data[dateISO];
}

export function setDayV2(dateISO: string, day: DiaryDay): void {
  if (!isValidDay(day)) throw new StorageValidationError('Invalid day format');
  const data = readDiaryV2();
  data[dateISO] = day;
  writeDiaryV2(data);
}

export function addMealEntryV2(dateISO: string, mealType: string, item: DiaryMealItem): void {
  if (!isValidMealItem(item)) throw new StorageValidationError('Invalid meal item');
  const data = readDiaryV2();
  if (!data[dateISO]) data[dateISO] = { meals: {} };
  if (!data[dateISO].meals[mealType]) data[dateISO].meals[mealType] = [];
  data[dateISO].meals[mealType].push(item);
  writeDiaryV2(data);
}

export function removeMealEntryV2(dateISO: string, mealType: string, index: number): void {
  const data = readDiaryV2();
  if (!data[dateISO]?.meals[mealType]) return;
  if (!Number.isInteger(index) || index < 0 || index >= data[dateISO].meals[mealType].length) return;
  data[dateISO].meals[mealType].splice(index, 1);
  if (data[dateISO].meals[mealType].length === 0) {
    delete data[dateISO].meals[mealType];
    if (data[dateISO].mealNotes) {
      delete data[dateISO].mealNotes[mealType];
      if (Object.keys(data[dateISO].mealNotes).length === 0) delete data[dateISO].mealNotes;
    }
  }
  if (Object.keys(data[dateISO].meals).length === 0 && !data[dateISO].mealNotes) delete data[dateISO];
  writeDiaryV2(data);
}

export function deleteDayV2(dateISO: string): void {
  const data = readDiaryV2();
  delete data[dateISO];
  writeDiaryV2(data);
}

export function clearDiaryV2(): void {
  localStorage.removeItem(DIARY_KEY);
  diaryListeners.forEach((listener) => {
    try {
      listener({});
    } catch (error) {
      console.error('[DiaryStorage] Listener error:', error);
    }
  });
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('he-diary-updated'));
    }
  } catch {}
}

// Export/Import
export function exportDiaryJSON(): string {
  const data = readDiaryV2();
  return JSON.stringify(data, null, 2);
}

export function importDiaryJSON(json: string): { success: boolean; error?: string } {
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { success: false, error: 'Invalid data format' };
    }
    const { __version: _version, ...dataWithoutVersion } = parsed as Record<string, unknown>;
    if (!isValidData(dataWithoutVersion)) return { success: false, error: 'Invalid data format' };
    const data = readDiaryV2();
    const merged: DiaryData = { ...data };
    for (const [date, incomingDay] of Object.entries(dataWithoutVersion as DiaryData)) {
      const existing = merged[date];
      if (!existing) {
        merged[date] = incomingDay;
        continue;
      }
      const notes = mergeMealNotes(existing.mealNotes, incomingDay.mealNotes);
      merged[date] = {
        meals: { ...existing.meals },
        ...(notes ? { mealNotes: notes } : {}),
      };
      for (const [meal, items] of Object.entries(incomingDay.meals)) {
        merged[date].meals[meal] = [...(merged[date].meals[meal] || []), ...items];
      }
    }
    writeDiaryV2(merged);
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Parse error' };
  }
}

export function exportDiaryCSV(): string {
  const data = readDiaryV2();
  // Формульная инъекция Excel: ячейка с ведущим = + - @ выполняется при открытии.
  // Гард — префикс-апостроф ВНУТРИ кавычек (прецедент дневника тренировок).
  const csv = (value: unknown) => {
    const raw = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  // Основные 8 колонок сохранены для совместимости; дальше — аддитивные поля записи,
  // чтобы round-trip собственного CSV не терял micros/foodState/время/источник.
  const rows: string[] = [
    'Date,Meal,Food,Qty (g),Kcal,Protein (g),Fat (g),Carbs (g),Time,FoodId,FoodState,Source,Barcode,Micros',
  ];
  for (const [date, day] of Object.entries(data)) {
    for (const [meal, items] of Object.entries(day.meals)) {
      for (const item of items) {
        rows.push(
          [
            date,
            meal,
            item.name,
            item.qty || 100,
            item.kcal,
            item.p,
            item.f,
            item.c,
            item.time || '',
            item.foodId || '',
            item.foodState || '',
            item.source || '',
            item.barcode || '',
            item.micros && Object.keys(item.micros).length > 0 ? JSON.stringify(item.micros) : '',
          ]
            .map(csv)
            .join(','),
        );
      }
    }
  }
  return rows.join('\n');
}

// ─── CSV import: round-trip собственного экспорта ────────────────────────────

export interface DiaryCsvPreviewRow {
  /** Номер строки в файле (1-based, шапка = строка 1). */
  line: number;
  date: string;
  meal: string;
  item: DiaryMealItem;
}

export interface DiaryCsvSkippedRow {
  line: number;
  reason: string;
}

export interface DiaryCsvParseResult {
  rows: DiaryCsvPreviewRow[];
  skipped: DiaryCsvSkippedRow[];
  days: string[];
  totalItems: number;
  error?: string;
}

export interface DiaryCsvImportResult {
  success: boolean;
  error?: string;
  imported: number;
  skipped: number;
  duplicates: number;
  days: number;
}

/** Снять защитный префикс-апостроф формулы Excel (обратная операция к exportDiaryCSV). */
function unescapeCsvFormula(value: string): string {
  const s = String(value ?? '');
  return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s;
}

/** RFC-4180-подобный разбор: кавычки, удвоенные кавычки, запятые и переводы строк внутри. */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Полностью пустые строки (хвостовой перевод строки) не считаем данными.
  return rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
}

const CSV_HEADER_ALIASES: Record<string, string> = {
  date: 'date',
  дата: 'date',
  meal: 'meal',
  приём: 'meal',
  прием: 'meal',
  food: 'food',
  продукт: 'food',
  'qty (g)': 'qty',
  qty: 'qty',
  'кол-во': 'qty',
  количество: 'qty',
  kcal: 'kcal',
  ккал: 'kcal',
  'protein (g)': 'p',
  protein: 'p',
  'белки (г)': 'p',
  белки: 'p',
  'fat (g)': 'f',
  fat: 'f',
  'жиры (г)': 'f',
  жиры: 'f',
  'carbs (g)': 'c',
  carbs: 'c',
  'углеводы (г)': 'c',
  углеводы: 'c',
  time: 'time',
  время: 'time',
  foodid: 'foodId',
  'food id': 'foodId',
  foodstate: 'foodState',
  source: 'source',
  barcode: 'barcode',
  micros: 'micros',
};

function isValidIsoDateString(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

function parseCsvNumberCell(raw: string): number | null {
  const s = unescapeCsvFormula(String(raw ?? '').trim()).replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseCsvQtyCell(raw: string): number | null {
  const s = unescapeCsvFormula(String(raw ?? '').trim());
  if (!s) return 100;
  if (/^-\s*\d/.test(s)) return null; // отрицательная порция — битая строка, не выдёргиваем «5» из «-5»
  const m = s.replace(',', '.').match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

const CSV_FOOD_STATES = new Set(['raw', 'cooked', 'dry', 'powder', 'liquid', 'as_is']);

/**
 * Разбор CSV дневника (собственный формат exportDiaryCSV и его старые 8-колоночные файлы).
 * Валидирует каждую строку: битые/неполные уходят в `skipped` с причиной и номером строки,
 * валидные — в `rows` для предпросмотра перед импортом.
 */
export function parseDiaryCSV(text: string): DiaryCsvParseResult {
  const table = parseCsvRows(text);
  if (table.length === 0) {
    return { rows: [], skipped: [], days: [], totalItems: 0, error: 'Файл пуст' };
  }
  const header = table[0].map((cell) =>
    unescapeCsvFormula(String(cell ?? '').trim())
      .toLowerCase()
      .replace(/\s+/g, ' '),
  );
  const col: Record<string, number> = {};
  header.forEach((h, i) => {
    const key = CSV_HEADER_ALIASES[h];
    if (key && col[key] === undefined) col[key] = i;
  });
  const required = ['date', 'meal', 'food', 'kcal', 'p', 'f', 'c'];
  if (required.some((k) => col[k] === undefined)) {
    return {
      rows: [],
      skipped: [],
      days: [],
      totalItems: 0,
      error: 'Неверная шапка CSV: нужны колонки Date, Meal, Food, Kcal, Protein (g), Fat (g), Carbs (g)',
    };
  }

  const get = (row: string[], key: string): string => {
    const idx = col[key];
    if (idx === undefined) return '';
    return String(row[idx] ?? '');
  };

  const rows: DiaryCsvPreviewRow[] = [];
  const skipped: DiaryCsvSkippedRow[] = [];

  for (let i = 1; i < table.length; i++) {
    const line = i + 1;
    const raw = table[i];
    const date = unescapeCsvFormula(get(raw, 'date')).trim();
    if (!isValidIsoDateString(date)) {
      skipped.push({ line, reason: 'некорректная дата' });
      continue;
    }
    const meal = unescapeCsvFormula(get(raw, 'meal')).trim();
    if (!meal) {
      skipped.push({ line, reason: 'пустой приём пищи' });
      continue;
    }
    const name = unescapeCsvFormula(get(raw, 'food')).trim();
    if (!name) {
      skipped.push({ line, reason: 'пустое название продукта' });
      continue;
    }
    const kcal = parseCsvNumberCell(get(raw, 'kcal'));
    const p = parseCsvNumberCell(get(raw, 'p'));
    const f = parseCsvNumberCell(get(raw, 'f'));
    const c = parseCsvNumberCell(get(raw, 'c'));
    if (kcal === null || p === null || f === null || c === null) {
      skipped.push({ line, reason: 'нечисловые КБЖУ' });
      continue;
    }
    if (kcal < 0 || p < 0 || f < 0 || c < 0) {
      skipped.push({ line, reason: 'отрицательные КБЖУ' });
      continue;
    }
    const qty = parseCsvQtyCell(get(raw, 'qty'));
    if (qty === null) {
      skipped.push({ line, reason: 'некорректное количество' });
      continue;
    }
    const item: DiaryMealItem = { name, kcal, p, f, c, qty };
    const time = unescapeCsvFormula(get(raw, 'time')).trim();
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) item.time = time;
    const foodId = unescapeCsvFormula(get(raw, 'foodId')).trim();
    if (foodId) item.foodId = foodId;
    const foodState = unescapeCsvFormula(get(raw, 'foodState')).trim();
    if (CSV_FOOD_STATES.has(foodState)) item.foodState = foodState;
    const source = unescapeCsvFormula(get(raw, 'source')).trim();
    if (source) item.source = source;
    const barcode = unescapeCsvFormula(get(raw, 'barcode')).trim();
    if (barcode) item.barcode = barcode;
    const microsRaw = unescapeCsvFormula(get(raw, 'micros')).trim();
    if (microsRaw) {
      try {
        const parsed = JSON.parse(microsRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const micros: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            const n = Number(v);
            if (Number.isFinite(n)) micros[k] = n;
          }
          if (Object.keys(micros).length > 0) item.micros = micros;
        }
      } catch {
        /* micros необязательны: строка остаётся валидной, просто без микро */
      }
    }
    if (!isValidMealItem(item)) {
      skipped.push({ line, reason: 'запись не прошла валидацию' });
      continue;
    }
    rows.push({ line, date, meal, item });
  }

  const days = [...new Set(rows.map((r) => r.date))].sort();
  return { rows, skipped, days, totalItems: rows.length };
}

function diaryItemDedupKey(item: DiaryMealItem): string {
  return [
    String(item.name || '')
      .trim()
      .toLowerCase(),
    Number(item.qty) || 100,
    Number(item.kcal) || 0,
    Number(item.p) || 0,
    Number(item.f) || 0,
    Number(item.c) || 0,
  ].join('|');
}

/**
 * Импорт CSV в дневник. Политика слияния (по умолчанию):
 *  - существующие дни и приёмы НЕ заменяются — позиции добавляются к ним;
 *  - точные дубликаты (дата + приём + название + порция + КБЖУ) пропускаются
 *    (`skipDuplicates: false` отключает проверку);
 *  - битые строки не роняют импорт — возвращаются в `skipped`.
 */
export function importDiaryCSV(text: string, options: { skipDuplicates?: boolean } = {}): DiaryCsvImportResult {
  const skipDuplicates = options.skipDuplicates !== false;
  const parsed = parseDiaryCSV(text);
  if (parsed.error) {
    return { success: false, error: parsed.error, imported: 0, skipped: 0, duplicates: 0, days: 0 };
  }
  if (parsed.rows.length === 0) {
    return {
      success: false,
      error: 'Нет валидных строк для импорта',
      imported: 0,
      skipped: parsed.skipped.length,
      duplicates: 0,
      days: 0,
    };
  }
  const data = readDiaryV2();
  const merged: DiaryData = { ...data };
  let imported = 0;
  let duplicates = 0;
  const touchedDays = new Set<string>();

  for (const row of parsed.rows) {
    const existingDay = merged[row.date];
    const day: DiaryDay = existingDay ? { ...existingDay, meals: { ...(existingDay.meals || {}) } } : { meals: {} };
    const list = Array.isArray(day.meals[row.meal]) ? day.meals[row.meal] : [];
    const clonedList = [...list];
    if (skipDuplicates) {
      const key = diaryItemDedupKey(row.item);
      if (clonedList.some((it) => diaryItemDedupKey(it) === key)) {
        duplicates++;
        continue;
      }
    }
    clonedList.push({ ...row.item });
    day.meals[row.meal] = clonedList;
    merged[row.date] = day;
    imported++;
    touchedDays.add(row.date);
  }

  if (imported > 0) {
    try {
      writeDiaryV2(merged);
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : 'Не удалось записать дневник',
        imported: 0,
        skipped: parsed.skipped.length,
        duplicates,
        days: 0,
      };
    }
  }
  return {
    success: true,
    imported,
    skipped: parsed.skipped.length,
    duplicates,
    days: touchedDays.size,
  };
}

/**
 * Безопасное чтение массива из localStorage.
 * Битый скаляр/объект прошлых версий ронял `.map/.filter` в рендере
 * (тот же класс, что чинился в планировщике): вместо краха — [].
 */
export function readJSONArr<T>(key: string): T[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

// Storage event listener
export function onDiaryChangeV2(callback: (data: DiaryData) => void): () => void {
  diaryListeners.add(callback);
  const handler = (e: StorageEvent) => {
    if (e.key === DIARY_KEY) {
      try {
        const data = readDiaryV2();
        callback(data);
      } catch {
        // Ignore read errors
      }
    }
  };
  window.addEventListener('storage', handler);
  return () => {
    diaryListeners.delete(callback);
    window.removeEventListener('storage', handler);
  };
}

// Get storage info
export function getStorageInfo(): { daysStored: number; estimatedSizeKB: number; version: number } {
  const data = readDiaryV2();
  const json = JSON.stringify(data);
  return {
    daysStored: Object.keys(data).length,
    estimatedSizeKB: new Blob([json]).size / 1024,
    version: STORAGE_VERSION,
  };
}

// Re-export types for compatibility
export type { DiaryMealItem, DiaryDay, DiaryData } from './diary-storage';
