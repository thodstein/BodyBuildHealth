/**
 * user-recipes.ts — единое хранилище пользовательских рецептов и избранного.
 *
 * В приложении исторически две «мои рецепты»-базы:
 *  - `he_recipes`   — Кухня (Рецепты → «Мои рецепты»);
 *  - `he_user_recipes` — конструктор рецептов планировщика.
 * Из-за этого рецепт, созданный в одном месте, не находился в другом. Здесь
 * один нормализованный список: читаем оба ключа и склеиваем по названию,
 * новый рецепт пишем в ОБА ключа (planer-совместимый формат), а удаление
 * убирает его отовсюду.
 *
 * Избранное — тот же ключ, что у планировщика (`he_recipe_fav`, массив имён),
 * поэтому звёздочка в дневнике/Кухне сразу видна планировщику и наоборот.
 */

import type { DiaryRecipeComponent } from '../diary-storage';
import { StorageQuotaError } from '../diary-storage-v2';

export const USER_RECIPES_KEY = 'he_recipes';
export const PLANNER_RECIPES_KEY = 'he_user_recipes';
export const FAVORITE_RECIPES_KEY = 'he_recipe_fav';

/** Рецепт не лёг в localStorage (квота/приватный режим) — форма не должна закрываться с тостом успеха. */
export class RecipeStorageError extends StorageQuotaError {
  constructor(message = 'Не удалось сохранить рецепт: хранилище переполнено') {
    super(message);
    this.name = 'RecipeStorageError';
  }
}

export interface UserRecipeRecord {
  id: string;
  name: string;
  ingredients: string[];
  /**
   * Состав с КБЖУ каждого продукта на его вес. Появляется, когда пользователь
   * ввёл КБЖУ руками (или они подставились из каталога): продукты вне FOOD_DB
   * иначе оставались нулевыми и блюдо недосчитывало калории.
   */
  ingredientRows?: DiaryRecipeComponent[];
  instructions: string[];
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  /** Приём пищи в терминах планировщика: breakfast/lunch/dinner/snack. */
  meal?: string;
  prepTimeMin?: number;
  tags?: string[];
  description?: string;
  createdAt?: number;
  /** Откуда пришёл рецепт — только для отладки/миграции. */
  source?: 'kitchen' | 'planner';
}

export interface UserRecipeInput {
  name: string;
  ingredients?: string[] | string;
  /** Состав с КБЖУ по продуктам (вес в граммах, КБЖУ — на этот вес). */
  ingredientRows?: DiaryRecipeComponent[];
  instructions?: string[] | string;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  meal?: string;
  prepTimeMin?: number;
  tags?: string[] | string;
  description?: string;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const slug = (text: string): string => {
  let h = 5381;
  const s = text.toLowerCase().replace(/ё/g, 'е');
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
};

function toLines(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string')
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  return [];
}

function toTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string')
    return value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  return [];
}

const round1 = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 10) / 10;

/** Вес может прийти числом, «200» или «200 г» — берём первое число. */
function parseRowQty(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const match = String(value ?? '').match(/(\d+(?:[.,]\d+)?)/);
  return match ? Number(match[1].replace(',', '.')) || 0 : 0;
}

/**
 * Состав с КБЖУ из любого источника (`he_recipes`, планировщик, старые записи).
 * Понимает и `kcal/protein/fat/carbs`, и короткие `p/f/c`, и `grams/weight`.
 */
export function toIngredientRows(value: unknown): DiaryRecipeComponent[] {
  if (!Array.isArray(value)) return [];
  const rows: DiaryRecipeComponent[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const name = String(item.name || '').trim();
    if (!name) continue;
    const qty = Math.max(1, Math.round(parseRowQty(item.qty ?? item.grams ?? item.weight) || 100));
    rows.push({
      name,
      qty,
      kcal: Math.round(num(item.kcal)),
      p: round1(num(item.p ?? item.protein)),
      f: round1(num(item.f ?? item.fat)),
      c: round1(num(item.c ?? item.carbs)),
      ...(String(item.foodId || '').trim() ? { foodId: String(item.foodId) } : {}),
    });
  }
  return rows;
}

/** Строки состава для старых читателей: «Курица 200 г». */
function ingredientLinesFromRows(rows: DiaryRecipeComponent[]): string[] {
  return rows.map((row) => (row.qty > 0 ? `${row.name} ${Math.round(row.qty)} г` : row.name));
}

export function recipeKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUserRecipe(raw: any, source?: 'kitchen' | 'planner'): UserRecipeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim();
  if (!name) return null;
  const ingredientRows = toIngredientRows(raw.ingredientRows);
  const ingredients = toLines(raw.ingredients);
  return {
    id: String(raw.id || `user-${slug(name)}`),
    name,
    ingredients: ingredients.length > 0 ? ingredients : ingredientLinesFromRows(ingredientRows),
    ...(ingredientRows.length > 0 ? { ingredientRows } : {}),
    instructions: toLines(raw.instructions),
    kcal: num(raw.kcal),
    protein: num(raw.protein ?? raw.p),
    fat: num(raw.fat ?? raw.f),
    carbs: num(raw.carbs ?? raw.c),
    ...(typeof raw.meal === 'string' && raw.meal ? { meal: raw.meal } : {}),
    ...(num(raw.prepTimeMin ?? raw.prepTime) ? { prepTimeMin: num(raw.prepTimeMin ?? raw.prepTime) } : {}),
    ...(toTags(raw.tags).length > 0 ? { tags: toTags(raw.tags) } : {}),
    ...(typeof raw.description === 'string' && raw.description.trim() ? { description: raw.description } : {}),
    ...(num(raw.createdAt) ? { createdAt: num(raw.createdAt) } : {}),
    ...(source ? { source } : {}),
  };
}

function readJsonArray(key: string): any[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray(key: string, value: unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    /* private mode / quota */
    return false;
  }
}

/** Все пользовательские рецепты из обеих баз, без дублей по названию. */
export function readUserRecipes(): UserRecipeRecord[] {
  const out: UserRecipeRecord[] = [];
  const seen = new Set<string>();
  const push = (list: any[], source: 'kitchen' | 'planner') => {
    for (const raw of list) {
      const recipe = normalizeUserRecipe(raw, source);
      if (!recipe) continue;
      const key = recipeKey(recipe.name);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(recipe);
    }
  };
  // Кухня — главный источник для UI; планировщик дополняет его своими рецептами.
  push(readJsonArray(USER_RECIPES_KEY), 'kitchen');
  push(readJsonArray(PLANNER_RECIPES_KEY), 'planner');
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** Есть ли рецепт с таким названием в какой-либо из баз. */
export function hasUserRecipe(name: string): boolean {
  const key = recipeKey(name);
  return readUserRecipes().some((recipe) => recipeKey(recipe.name) === key);
}

function buildUserRecipe(input: UserRecipeInput): UserRecipeRecord {
  const now = Date.now();
  const ingredientRows = toIngredientRows(input.ingredientRows);
  const ingredients = toLines(input.ingredients);
  return {
    id: `r-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: String(input.name || '').trim(),
    ingredients: ingredients.length > 0 ? ingredients : ingredientLinesFromRows(ingredientRows),
    ...(ingredientRows.length > 0 ? { ingredientRows } : {}),
    instructions: toLines(input.instructions),
    kcal: num(input.kcal),
    protein: num(input.protein),
    fat: num(input.fat),
    carbs: num(input.carbs),
    meal: input.meal || 'lunch',
    prepTimeMin: num(input.prepTimeMin) || 10,
    tags: toTags(input.tags),
    ...(String(input.description || '').trim() ? { description: String(input.description).trim() } : {}),
    createdAt: now,
    source: 'kitchen',
  };
}

/** Запись в обе базы; false — хотя бы одна запись не легла. */
function writeUserRecipe(recipe: UserRecipeRecord): boolean {
  const kitchenRaw = readJsonArray(USER_RECIPES_KEY);
  if (
    !writeJsonArray(USER_RECIPES_KEY, [
      ...kitchenRaw.filter((r) => recipeKey(r?.name) !== recipeKey(recipe.name)),
      recipe,
    ])
  ) {
    return false;
  }

  const plannerRaw = readJsonArray(PLANNER_RECIPES_KEY);
  const plannerRecipe = {
    ...recipe,
    prepTime: recipe.prepTimeMin,
    userCreated: true,
  };
  return writeJsonArray(PLANNER_RECIPES_KEY, [
    ...plannerRaw.filter((r) => recipeKey(r?.name) !== recipeKey(recipe.name)),
    plannerRecipe,
  ]);
}

/**
 * Создаёт рецепт в обеих базах и возвращает нормализованную запись.
 * Планировщик читает `he_user_recipes` (объекты с prepTime/meal/tags),
 * Кухня — `he_recipes`; пишем совместимую с обоими форму.
 * Бросает RecipeStorageError, если запись не легла (квота/приватный режим).
 */
export function saveUserRecipe(input: UserRecipeInput): UserRecipeRecord {
  const recipe = buildUserRecipe(input);
  if (!writeUserRecipe(recipe)) throw new RecipeStorageError();
  return recipe;
}

/**
 * Совместимый API для старых экранов (планировщик): возвращает запись, но о
 * неудачной записи не сообщает. Новый код обязан звать saveUserRecipe и
 * показывать ошибку вместо тоста «сохранено».
 */
export function createUserRecipe(input: UserRecipeInput): UserRecipeRecord {
  const recipe = buildUserRecipe(input);
  writeUserRecipe(recipe);
  return recipe;
}

/** Удаляет рецепт из обеих баз (по id или, если id не совпал, по названию). */
export function deleteUserRecipe(recipe: { id?: string; name?: string }): UserRecipeRecord[] {
  const id = recipe?.id ? String(recipe.id) : '';
  const key = recipe?.name ? recipeKey(recipe.name) : '';
  const removeFrom = (list: any[]) =>
    list.filter((raw) => {
      const rawId = raw?.id ? String(raw.id) : '';
      const matchesId = Boolean(id) && rawId === id;
      const matchesName = Boolean(key) && recipeKey(String(raw?.name || '')) === key;
      return !matchesId && !matchesName;
    });
  const _ok1 = writeJsonArray(USER_RECIPES_KEY, removeFrom(readJsonArray(USER_RECIPES_KEY)));
  const _ok2 = writeJsonArray(PLANNER_RECIPES_KEY, removeFrom(readJsonArray(PLANNER_RECIPES_KEY)));
  // FIX (аудит NUT-22): при квоте удаление не должно выглядеть успешным.
  if (!_ok1 || !_ok2) throw new RecipeStorageError();
  return readUserRecipes();
}

/** Имена избранных рецептов (общий ключ с планировщиком). */
export function readFavoriteRecipeNames(): string[] {
  return readJsonArray(FAVORITE_RECIPES_KEY).filter(
    (name): name is string => typeof name === 'string' && Boolean(name),
  );
}

export function isFavoriteRecipe(name: string): boolean {
  const key = recipeKey(name);
  return readFavoriteRecipeNames().some((favorite) => recipeKey(favorite) === key);
}

/** Переключает избранное; возвращает новое состояние рецепта. */
export function toggleRecipeFavorite(name: string): boolean {
  const target = String(name || '').trim();
  if (!target) return false;
  const key = recipeKey(target);
  const current = readFavoriteRecipeNames();
  const exists = current.some((favorite) => recipeKey(favorite) === key);
  const next = exists ? current.filter((favorite) => recipeKey(favorite) !== key) : [...current, target];
  writeJsonArray(FAVORITE_RECIPES_KEY, next);
  return !exists;
}

/** Убирает рецепт из избранного (например, когда сам рецепт удалён). */
export function removeRecipeFavorite(name: string): void {
  const key = recipeKey(name);
  const current = readFavoriteRecipeNames();
  const next = current.filter((favorite) => recipeKey(favorite) !== key);
  if (next.length !== current.length) writeJsonArray(FAVORITE_RECIPES_KEY, next);
}
