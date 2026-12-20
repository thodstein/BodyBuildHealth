/**
 * food-favorites.ts — избранные продукты (⭐) дневника и каталога.
 *
 * Раньше в `he_food_favs` лежали только id, а список избранного собирался
 * поиском по FOOD_DB. Продукты сетей (`retail:…`) и продукты, распознанные с
 * упаковки, в FOOD_DB не живут — они молча пропадали из «Избранного» и из
 * «Быстрого добавления». Теперь рядом с id лежит снимок продукта
 * (`he_food_favs_meta`), поэтому избранным может быть любой продукт.
 * Старый формат (массив строк) читается как есть — миграция не нужна.
 */
import { FOOD_DB } from '../../../../core/nutrition-database';

export interface FavFood {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  category?: string;
  /**
   * Клетчатка на 100 г и микросы: раньше снимок избранного хранил только КБЖУ,
   * поэтому продукт из ⭐ давал 0 г клетчатки, хотя из поиска — реальные граммы.
   */
  fiber?: number;
  micros?: Record<string, number>;
  /** Источник продукта (off/ru_retail/custom/…): виджет сохраняет его в записи дневника. */
  source?: string;
  /**
   * Порция упаковки («30 г (1 мерная ложка)») и типовой вес порции: нужны
   * «быстрому добавлению» (виджет APK), иначе порошок 400 ккал/100 г
   * добавлялся порцией 100 г вместо реальных 30 г.
   */
  servingSize?: string;
  defaultPortion?: number;
  /** Готовая порция в граммах — считается из servingSize/defaultPortion. */
  qty?: number;
}

/**
 * Порция продукта в граммах из `servingSize`/`defaultPortion`.
 * «30 г (1 мерная ложка)» → 30, «250 мл» → 250, «100 г» → 100.
 * Нет данных — undefined (вызывающий берёт 100 г).
 */
export function servingQtyGrams(
  food: { servingSize?: unknown; defaultPortion?: unknown } | null | undefined,
): number | undefined {
  const direct = Number(food?.defaultPortion);
  if (Number.isFinite(direct) && direct > 0 && direct <= 2000) return Math.round(direct);
  const text = String(food?.servingSize ?? '');
  // Только граммы/миллилитры: из «1 шт» или «1 порция» нельзя делать 1 г.
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:г|гр|мл)(?![а-яёa-z])/i);
  if (!m) return undefined;
  const grams = Number.parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(grams) && grams > 0 && grams <= 2000 ? Math.round(grams) : undefined;
}

/** Только числовые микросы: в избранное не тащим undefined/строки из localStorage. */
function cleanMicros(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const num = Number(raw);
    if (Number.isFinite(num)) out[key] = num;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const IDS_KEY = 'he_food_favs';
const META_KEY = 'he_food_favs_meta';
/** Сколько последних продуктов держим в избранном. */
const LIMIT = 100;

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export function readFavIds(): string[] {
  const value = readJson<unknown>(IDS_KEY, []);
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

export function readFavMeta(): Record<string, FavFood> {
  const value = readJson<unknown>(META_KEY, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, FavFood>) : {};
}

export function isFavorite(id: string): boolean {
  return !!id && readFavIds().includes(id);
}

/**
 * Положить в начало избранного (как «недавние»): последнее добавленное всегда
 * под рукой. `limit` меньше 100 — для авто-избранного из поиска.
 */
export function touchFavorite(food: FavFood, limit: number = LIMIT): void {
  if (!food || !food.id) return;
  try {
    const ids = [food.id, ...readFavIds().filter((id) => id !== food.id)].slice(0, limit);
    const qty = servingQtyGrams(food);
    const source = typeof food.source === 'string' ? food.source.trim().slice(0, 24) : '';
    const meta = readFavMeta();
    meta[food.id] = {
      id: food.id,
      name: food.name || 'Продукт',
      kcal: Number(food.kcal) || 0,
      protein: Number(food.protein) || 0,
      fat: Number(food.fat) || 0,
      carbs: Number(food.carbs) || 0,
      category: food.category,
      ...(source ? { source } : {}),
      // Снимок обязан помнить клетчатку: иначе один и тот же продукт считался
      // по-разному в зависимости от того, добавлен он из поиска или из ⭐.
      fiber: Number.isFinite(Number(food.fiber)) ? Number(food.fiber) : undefined,
      micros: cleanMicros(food.micros),
      servingSize: typeof food.servingSize === 'string' ? food.servingSize : undefined,
      defaultPortion:
        Number.isFinite(Number(food.defaultPortion)) && Number(food.defaultPortion) > 0
          ? Number(food.defaultPortion)
          : undefined,
      qty,
    };
    localStorage.setItem(IDS_KEY, JSON.stringify(ids));
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* приватный режим / квота */
  }
}

export function addFavorite(food: FavFood): void {
  touchFavorite(food);
}

export function removeFavorite(id: string): void {
  if (!id) return;
  try {
    localStorage.setItem(IDS_KEY, JSON.stringify(readFavIds().filter((x) => x !== id)));
    const meta = readFavMeta();
    if (meta[id]) {
      delete meta[id];
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    }
  } catch {
    /* ignore */
  }
}

/** Возвращает новое состояние: true — теперь в избранном. */
export function toggleFavorite(food: FavFood): boolean {
  if (isFavorite(food.id)) {
    removeFavorite(food.id);
    return false;
  }
  addFavorite(food);
  return true;
}

/** id → продукт: сначала FOOD_DB, затем снимок (сети, свои продукты). */
export function resolveFavorites(): FavFood[] {
  const meta = readFavMeta();
  const out: FavFood[] = [];
  const seen = new Set<string>();
  for (const id of readFavIds()) {
    if (seen.has(id)) continue;
    const fromDb = (FOOD_DB as any[]).find((f) => f && f.id === id);
    const food: FavFood | undefined = fromDb || meta[id];
    if (!food || !food.name) continue;
    seen.add(id);
    const source =
      typeof (food as any).source === 'string'
        ? String((food as any).source)
            .trim()
            .slice(0, 24)
        : '';
    out.push({
      id,
      name: food.name,
      kcal: Number((food as any).kcal) || 0,
      protein: Number((food as any).protein) || 0,
      fat: Number((food as any).fat) || 0,
      carbs: Number((food as any).carbs) || 0,
      category: (food as any).category,
      ...(source ? { source } : {}),
      fiber: Number.isFinite(Number((food as any).fiber)) ? Number((food as any).fiber) : undefined,
      micros: cleanMicros((food as any).micros),
      servingSize: typeof (food as any).servingSize === 'string' ? (food as any).servingSize : undefined,
      defaultPortion:
        Number.isFinite(Number((food as any).defaultPortion)) && Number((food as any).defaultPortion) > 0
          ? Number((food as any).defaultPortion)
          : undefined,
      qty:
        servingQtyGrams(food as any) ??
        (Number.isFinite(Number((food as any).qty)) && Number((food as any).qty) > 0
          ? Math.round(Number((food as any).qty))
          : undefined),
    });
  }
  return out;
}
