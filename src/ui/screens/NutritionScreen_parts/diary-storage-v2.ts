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
    if (Object.keys(mealsOut).length > 0) out[date] = { meals: mealsOut };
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
    migrated[date] = { meals: newMeals };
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
  if (data[dateISO].meals[mealType].length === 0) delete data[dateISO].meals[mealType];
  if (Object.keys(data[dateISO].meals).length === 0) delete data[dateISO];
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
      merged[date] = {
        meals: { ...existing.meals },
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
  const rows: string[] = ['Date,Meal,Food,Qty (g),Kcal,Protein (g),Fat (g),Carbs (g)'];
  for (const [date, day] of Object.entries(data)) {
    for (const [meal, items] of Object.entries(day.meals)) {
      for (const item of items) {
        rows.push([date, meal, item.name, item.qty || 100, item.kcal, item.p, item.f, item.c].map(csv).join(','));
      }
    }
  }
  return rows.join('\n');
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
