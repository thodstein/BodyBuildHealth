/**
 * portion-memory.ts — локальная память порций и единиц дневника.
 *
 * Человек не должен каждый раз вводить 180 г курицы или 30 г протеина:
 * помним последнюю порцию продукта, обычную порцию для приёма (завтрак/обед/
 * ужин/перекус), а также порцию с упаковки/единицу («1 шт = 45 г»).
 * Всё хранится локально в localStorage, без сети и без персональных данных.
 */
import { servingQtyGrams } from './food-favorites';

export interface PortionMemoryEntry {
  key: string;
  name: string;
  lastGrams: number;
  /** Обычная порция по приёму пищи: 'Завтрак' → 150. */
  meals: Record<string, number>;
  uses: number;
  updatedAt: number;
}

export interface PortionMemoryMap {
  v: 1;
  entries: Record<string, PortionMemoryEntry>;
}

export interface PortionSuggestions {
  last?: number;
  usualMeal?: number;
  serving?: number;
  unitLabel?: string;
  serviceUnitGrams?: number;
  key: string;
}

const KEY = 'he_portion_memory_v1';
const MAX_ENTRIES = 240;
const MAX_GRAMS = 5000;
const MIN_GRAMS = 1;

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function normalizeName(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function portionFoodKey(food: { id?: unknown; name?: unknown; barcode?: unknown } | null | undefined): string {
  const barcode = String(food?.barcode ?? '').replace(/\D/g, '');
  if (barcode.length >= 8) return `bc:${barcode}`;
  const id = String(food?.id ?? '').trim();
  if (id) return `id:${id.slice(0, 64)}`;
  return `n:${normalizeName(food?.name)}`;
}

function clampGrams(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < MIN_GRAMS || n > MAX_GRAMS) return null;
  return Math.round(n);
}

export function readPortionMemory(): PortionMemoryMap {
  const store = storage();
  if (!store) return { v: 1, entries: {} };
  try {
    const raw = store.getItem(KEY);
    if (!raw) return { v: 1, entries: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.entries || typeof parsed.entries !== 'object') {
      return { v: 1, entries: {} };
    }
    const entries: Record<string, PortionMemoryEntry> = {};
    for (const [key, value] of Object.entries(parsed.entries as Record<string, unknown>)) {
      const e = value as Partial<PortionMemoryEntry> | null;
      if (!e || typeof e !== 'object') continue;
      const lastGrams = clampGrams(e.lastGrams);
      if (!lastGrams) continue;
      const meals: Record<string, number> = {};
      if (e.meals && typeof e.meals === 'object') {
        for (const [meal, grams] of Object.entries(e.meals as Record<string, unknown>)) {
          const g = clampGrams(grams);
          if (meal && g) meals[String(meal).slice(0, 32)] = g;
        }
      }
      entries[String(key).slice(0, 96)] = {
        key: String(key).slice(0, 96),
        name: String(e.name ?? '').slice(0, 80),
        lastGrams,
        meals,
        uses: Math.max(1, Math.round(Number(e.uses) || 1)),
        updatedAt: Math.max(0, Number(e.updatedAt) || 0),
      };
    }
    return { v: 1, entries };
  } catch {
    return { v: 1, entries: {} };
  }
}

function writePortionMemory(map: PortionMemoryMap): boolean {
  const store = storage();
  if (!store) return false;
  try {
    const entries = Object.values(map.entries);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      map.entries = Object.fromEntries(entries.slice(0, MAX_ENTRIES).map((e) => [e.key, e]));
    }
    store.setItem(KEY, JSON.stringify({ v: 1, entries: map.entries }));
    return true;
  } catch {
    return false;
  }
}

/** Запомнить порцию продукта; по желанию — как обычную для приёма пищи. */
export function rememberPortion(
  food: { id?: unknown; name?: unknown; barcode?: unknown } | null | undefined,
  grams: number,
  mealType?: string,
): boolean {
  const g = clampGrams(grams);
  if (!food || !g) return false;
  const key = portionFoodKey(food);
  const map = readPortionMemory();
  const prev = map.entries[key];
  const meal = String(mealType ?? '')
    .trim()
    .slice(0, 32);
  const meals = { ...(prev?.meals || {}) };
  if (meal) meals[meal] = g;
  map.entries[key] = {
    key,
    name: String(food.name ?? prev?.name ?? '').slice(0, 80),
    lastGrams: g,
    meals,
    uses: (prev?.uses || 0) + 1,
    updatedAt: Date.now(),
  };
  return writePortionMemory(map);
}

export function clearPortionMemory(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Подсказки для PortionSheet/быстрого добавления: последняя порция, обычная
 * для этого приёма, порция с упаковки/дефолтная и единица («1 шт (45 г)»).
 */
export function getPortionSuggestions(
  food:
    | { id?: unknown; name?: unknown; barcode?: unknown; servingSize?: unknown; defaultPortion?: unknown }
    | null
    | undefined,
  mealType?: string,
): PortionSuggestions {
  const key = portionFoodKey(food);
  const entry = readPortionMemory().entries[key];
  const serving = servingQtyGrams(food as any) ?? undefined;
  const unit = extractServingUnit(food?.servingSize);
  const meal = String(mealType ?? '').trim();
  return {
    key,
    last: entry?.lastGrams,
    usualMeal: meal ? entry?.meals?.[meal] : undefined,
    serving,
    unitLabel: unit?.label,
    serviceUnitGrams: unit?.grams,
  };
}

/**
 * Разбор этикетки порции: «1 шт (45 г)» → {label: '1 шт', grams: 45},
 * «1 ст. л. = 15 г», «100 г» → null (это не единица-штука, а вес).
 */
export function extractServingUnit(servingSize: unknown): { label: string; grams: number } | null {
  const text = String(servingSize ?? '').trim();
  if (!text) return null;
  const gramsMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:г|гр|g|мл|ml)(?![а-яёa-z])/i);
  if (!gramsMatch) return null;
  const grams = Number.parseFloat(gramsMatch[1].replace(',', '.'));
  if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return null;
  const before = text
    .slice(0, gramsMatch.index)
    .replace(/[()=:\-,]/g, ' ')
    .trim();
  const isWeightOnly = /^(\d+(?:[.,]\d+)?\s*)?(?:г|гр|g|мл|ml)?$/i.test(before) && !/\d+\s*[а-яa-z]/i.test(before);
  if (!before || isWeightOnly) return null;
  const label = before.replace(/\s+/g, ' ').slice(0, 24);
  const countMatch = label.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!countMatch) return null;
  return { label: label, grams: Math.round(grams * 10) / 10 };
}

/** Количество единиц (шт/ломтик) для граммов и обратно — без выдуманной плотности. */
export function gramsToUnits(grams: number, unitGrams?: number): number | null {
  const g = Number(grams);
  const u = Number(unitGrams);
  if (!Number.isFinite(g) || !Number.isFinite(u) || u <= 0) return null;
  return Math.round((g / u) * 100) / 100;
}

export function unitsToGrams(units: number, unitGrams?: number): number | null {
  const n = Number(units);
  const u = Number(unitGrams);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(u) || u <= 0) return null;
  return Math.max(MIN_GRAMS, Math.min(MAX_GRAMS, Math.round(n * u)));
}
