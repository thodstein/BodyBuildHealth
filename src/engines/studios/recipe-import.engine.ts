/**
 * recipe-import.engine.ts — импорт рецепта из schema.org JSON-LD / HTML.
 *
 * Чистый клиентский слой без сети и без DOM: пользователь вставляет JSON-LD
 * (или HTML страницы с `<script type="application/ld+json">`), движок вытаскивает
 * объекты `@type: Recipe` (в том числе из `@graph` и массивов), разбирает поля
 * schema.org и собирает черновик под форму «Создать рецепт».
 *
 * Честность:
 *  - без объекта Recipe / названия / ингредиентов возвращается `ok: false`
 *    с человекочитаемой ошибкой, а не пустой «успех»;
 *  - schema.org NutritionInformation по спецификации относится к порции,
 *    поэтому по умолчанию КБЖУ берётся как на порцию; если источник указал
 *    КБЖУ на всё блюдо, вызывающий передаёт `nutritionBasis: 'total'` —
 *    значения делятся на число порций (`recipeYield`);
 *  - единицы ингредиентов нормализуются в `g` / `kg` / `ml` / `l` / `pcs` /
 *    `tbsp` / `tsp` / `cup` и т.д.; «2 яйца» без единицы — это `pcs`.
 */

export interface SchemaRecipeNutrition {
  /** ккал; если в источнике только кДж — пересчитано (1 ккал = 4,184 кДж). */
  calories?: number;
  /** Белки, г. */
  proteinContent?: number;
  /** Жиры, г. */
  fatContent?: number;
  /** Углеводы, г. */
  carbohydrateContent?: number;
  /** Пищевые волокна, г. */
  fiberContent?: number;
  /** Сахара, г. */
  sugarContent?: number;
  /** Натрий, мг. */
  sodiumContent?: number;
  /** Холестерин, мг. */
  cholesterolContent?: number;
  /** Насыщенные жиры, г. */
  saturatedFatContent?: number;
  /** Транс-жиры, г. */
  transFatContent?: number;
  /** Ненасыщенные жиры, г. */
  unsaturatedFatContent?: number;
}

export type RecipeNutritionBasis = 'serving' | 'total';

export interface SchemaRecipe {
  name: string;
  description?: string;
  /** Строки ингредиентов как в источнике (объекты сведены к строке). */
  ingredients: string[];
  instructions: string[];
  /** Число порций из recipeYield (если удалось выделить число). */
  servings?: number;
  /** Исходная подпись recipeYield, например «4 порции». */
  yieldLabel?: string;
  prepTimeMin?: number;
  cookTimeMin?: number;
  totalTimeMin?: number;
  nutrition?: SchemaRecipeNutrition;
  image: string[];
  category: string[];
  cuisine: string[];
  sourceUrl?: string;
}

export interface RecipeImportResult {
  ok: boolean;
  errors: string[];
  recipe?: SchemaRecipe;
}

export type RecipeIngredientUnit =
  | 'g'
  | 'kg'
  | 'ml'
  | 'l'
  | 'pcs'
  | 'tbsp'
  | 'tsp'
  | 'cup'
  | 'pinch'
  | 'clove'
  | 'slice'
  | 'piece'
  | 'bunch'
  | 'can'
  | 'pack'
  | '';

export interface RecipeIngredientPosition {
  /** Исходная строка ингредиента. */
  raw: string;
  /** Название без количества и единицы. */
  name: string;
  qty?: number;
  unit: RecipeIngredientUnit;
  /** Оценка веса в граммах для поля формы «г»; null — единица не переводится однозначно. */
  grams: number | null;
}

export interface RecipeImportDraft {
  name: string;
  description: string;
  instructions: string[];
  ingredients: RecipeIngredientPosition[];
  /** Строки для старого формата хранения: «Курица 200 г». */
  ingredientLines: string[];
  servings: number;
  yieldLabel?: string;
  prepTimeMin: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  /** Удалось ли извлечь хоть одно поле nutrition. */
  hasNutrition: boolean;
  /** КБЖУ на порцию (после деления на servings, если `nutritionBasis === 'total'`). */
  nutrition: SchemaRecipeNutrition;
  tags: string[];
  image: string[];
  sourceUrl?: string;
}

type JsonRecord = Record<string, unknown>;

const NUTRITION_FIELDS: ReadonlyArray<{ key: keyof SchemaRecipeNutrition; unit: 'kcal' | 'g' | 'mg' }> = [
  { key: 'calories', unit: 'kcal' },
  { key: 'proteinContent', unit: 'g' },
  { key: 'fatContent', unit: 'g' },
  { key: 'carbohydrateContent', unit: 'g' },
  { key: 'fiberContent', unit: 'g' },
  { key: 'sugarContent', unit: 'g' },
  { key: 'sodiumContent', unit: 'mg' },
  { key: 'cholesterolContent', unit: 'mg' },
  { key: 'saturatedFatContent', unit: 'g' },
  { key: 'transFatContent', unit: 'g' },
  { key: 'unsaturatedFatContent', unit: 'g' },
];
const NUTRITION_KEYS: ReadonlyArray<keyof SchemaRecipeNutrition> = NUTRITION_FIELDS.map((field) => field.key);

const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const TYPE_ATTR_RE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const NUMBER_TOKEN_RE = /(\d{1,3}(?:[ ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)/;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function round0(value: number): number {
  return Math.round(value);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function cleanText(value: unknown): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function toTextList(value: unknown): string[] {
  if (typeof value === 'string') {
    const text = cleanText(value);
    return text ? [text] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      const text = cleanText(item);
      if (text && !out.includes(text)) out.push(text);
    }
    return out;
  }
  return [];
}

function typeIncludesRecipe(value: unknown): boolean {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === 'recipe') return true;
    if (/[/#:]recipe$/.test(normalized)) return true;
    return normalized.split(/[\s,]+/).includes('recipe');
  }
  if (Array.isArray(value)) return value.some((item) => typeIncludesRecipe(item));
  return false;
}

function collectRecipeObjects(value: unknown, out: JsonRecord[], seen: Set<unknown>, depth = 0): void {
  if (depth > 12 || value === null || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectRecipeObjects(item, out, seen, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  if (typeIncludesRecipe(value['@type'])) out.push(value);
  if ('@graph' in value) collectRecipeObjects(value['@graph'], out, seen, depth + 1);
  if ('mainEntity' in value) collectRecipeObjects(value.mainEntity, out, seen, depth + 1);
  if ('itemListElement' in value) collectRecipeObjects(value.itemListElement, out, seen, depth + 1);
}

function cleanJsonBlock(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<!--/, '')
    .replace(/-->\s*$/, '')
    .trim();
}

function extractWithInfo(input: string): {
  candidates: unknown[];
  scriptCount: number;
  invalidBlocks: number;
  parseError?: string;
} {
  const text = String(input ?? '').trim();
  const out: JsonRecord[] = [];
  const seen = new Set<unknown>();
  let scriptCount = 0;
  let invalidBlocks = 0;
  let parseError: string | undefined;

  const consume = (raw: string): boolean => {
    try {
      const parsed: unknown = JSON.parse(cleanJsonBlock(raw));
      collectRecipeObjects(parsed, out, seen);
      return true;
    } catch (error) {
      invalidBlocks += 1;
      if (!parseError) parseError = error instanceof Error ? error.message : 'некорректный JSON';
      return false;
    }
  };

  if (!text) return { candidates: [], scriptCount: 0, invalidBlocks: 0 };

  if (text.startsWith('{') || text.startsWith('[')) {
    const ok = consume(text);
    return {
      candidates: out,
      scriptCount: 0,
      invalidBlocks: ok ? 0 : 1,
      ...(parseError ? { parseError } : {}),
    };
  }

  SCRIPT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SCRIPT_RE.exec(text)) !== null) {
    const attrs = match[1] || '';
    const typeMatch = TYPE_ATTR_RE.exec(attrs);
    const typeValue = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').toLowerCase();
    if (!typeValue.includes('application/ld+json')) continue;
    scriptCount += 1;
    consume(match[2] || '');
  }
  return {
    candidates: out,
    scriptCount,
    invalidBlocks,
    ...(parseError ? { parseError } : {}),
  };
}

/**
 * Достаёт из HTML все `<script type="application/ld+json">` (или парсит текст
 * как JSON) и возвращает объекты, у которых `@type` содержит `Recipe`
 * (включая `@graph`, массивы и вложенные `mainEntity` / `itemListElement`).
 */
export function extractRecipeCandidates(input: string): unknown[] {
  return extractWithInfo(input).candidates;
}

export function parseIsoDurationMinutes(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  const match =
    /^(-)?P(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i.exec(
      text,
    );
  if (!match || match[1]) return undefined;
  const num = (raw: string | undefined): number => {
    if (!raw) return 0;
    const parsed = Number.parseFloat(raw.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const weeks = num(match[2]);
  const days = num(match[3]);
  const hours = num(match[4]);
  const minutes = num(match[5]);
  const seconds = num(match[6]);
  const total = weeks * 7 * 1440 + days * 1440 + hours * 60 + minutes + seconds / 60;
  if (!Number.isFinite(total) || total <= 0) return undefined;
  return Math.max(1, Math.round(total));
}

function parseNutrientNumber(raw: unknown, unit: 'kcal' | 'g' | 'mg'): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : undefined;
  }
  if (typeof raw !== 'string') return undefined;
  const text = raw.replace(/\u00a0/g, ' ').trim();
  if (!text) return undefined;
  const match = NUMBER_TOKEN_RE.exec(text);
  if (!match) return undefined;
  const value = Number.parseFloat(match[1].replace(/\s+/g, '').replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return undefined;
  const lower = text.toLowerCase();
  const hasKj = /кдж|kj(?![a-z])/.test(lower);
  const hasKcal = /ккал|kcal/.test(lower);
  if (unit === 'kcal') {
    if (hasKj && !hasKcal) return round1(value / 4.184);
    return value;
  }
  const hasMicro = /мкг|mcg|µg|μg|ug(?![a-z])/.test(lower);
  const hasMg = /мг|mg(?![a-z])/.test(lower);
  const hasG = /г(?![а-яё])|g(?![a-z])/.test(lower);
  if (unit === 'g') {
    if (hasMicro) return value / 1_000_000;
    if (hasMg) return value / 1000;
    return value;
  }
  // mg (натрий, холестерин)
  if (hasMicro) return value / 1000;
  if (hasMg) return value;
  if (hasG) return value * 1000;
  return value;
}

function parseNutritionObject(value: unknown): SchemaRecipeNutrition | undefined {
  const raw = Array.isArray(value) ? value.find((item) => isRecord(item)) : value;
  if (!isRecord(raw)) return undefined;
  const out: Partial<Record<keyof SchemaRecipeNutrition, number>> = {};
  for (const field of NUTRITION_FIELDS) {
    const parsed = parseNutrientNumber(raw[field.key], field.unit);
    if (parsed !== undefined) out[field.key] = parsed;
  }
  return Object.keys(out).length > 0 ? (out as SchemaRecipeNutrition) : undefined;
}

function ingredientText(item: unknown): string {
  if (typeof item === 'string') return item.replace(/\s+/g, ' ').trim();
  if (!isRecord(item)) return '';
  const name = cleanText(item.name ?? item.text ?? item['@value'] ?? item.value);
  const quantity = cleanText(item.quantity ?? item.amount);
  if (quantity && name && !name.includes(quantity)) return `${quantity} ${name}`;
  return name;
}

function normalizeIngredients(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  const items = Array.isArray(value) ? value : [value];
  const out: string[] = [];
  for (const item of items) {
    const text = ingredientText(item);
    if (text) out.push(text);
  }
  return out;
}

function stepsFromUnknown(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => cleanText(line))
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap((item) => stepsFromUnknown(item));
  if (isRecord(value)) {
    if (value.itemListElement !== undefined) return stepsFromUnknown(value.itemListElement);
    const text = cleanText(value.text ?? value.name ?? value['@value']);
    return text ? [text] : [];
  }
  return [];
}

function extractInstructions(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') return stepsFromUnknown(value);
  if (Array.isArray(value)) return value.flatMap((step) => extractInstructions(step));
  if (isRecord(value)) return stepsFromUnknown(value);
  return [];
}

function parseYieldInfo(value: unknown): { servings?: number; label?: string } {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return {};
    const servings = Math.max(1, Math.round(value));
    return { servings, label: String(servings) };
  }
  const texts: string[] = [];
  if (typeof value === 'string') {
    const text = cleanText(value);
    if (text) texts.push(text);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      const text = cleanText(item);
      if (text) texts.push(text);
    }
  }
  if (texts.length === 0) return {};
  const label = texts[0];
  for (const text of texts) {
    const match = NUMBER_TOKEN_RE.exec(text);
    if (!match) continue;
    const parsed = Number.parseFloat(match[1].replace(/\s+/g, '').replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) return { servings: Math.max(1, Math.round(parsed)), label };
  }
  return { label };
}

function extractImageUrls(value: unknown, depth = 0): string[] {
  if (depth > 4) return [];
  if (typeof value === 'string') {
    const url = value.trim();
    return url ? [url] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      for (const url of extractImageUrls(item, depth + 1)) {
        if (!out.includes(url)) out.push(url);
      }
    }
    return out;
  }
  if (isRecord(value)) {
    for (const key of ['url', 'contentUrl', '@id']) {
      const found = extractImageUrls(value[key], depth + 1);
      if (found.length > 0) return found;
    }
  }
  return [];
}

function sourceUrlFrom(value: unknown): string | undefined {
  const raw = isRecord(value) ? (value.url ?? value['@id']) : value;
  if (typeof raw !== 'string') return undefined;
  const url = raw.trim();
  return url || undefined;
}

/**
 * Разбирает один объект schema.org Recipe. Без `@type: Recipe`, `name` или
 * `recipeIngredient` возвращает `ok: false` и список ошибок.
 */
export function parseSchemaRecipe(obj: unknown): RecipeImportResult {
  if (!isRecord(obj)) {
    return { ok: false, errors: ['Ожидался объект schema.org Recipe.'] };
  }
  if (!typeIncludesRecipe(obj['@type'])) {
    return { ok: false, errors: ['В объекте нет @type Recipe (schema.org).'] };
  }

  const errors: string[] = [];
  const name = cleanText(obj.name);
  if (!name) errors.push('В рецепте не указано название (name).');
  const ingredients = normalizeIngredients(obj.recipeIngredient);
  if (ingredients.length === 0) errors.push('В рецепте не указаны ингредиенты (recipeIngredient).');
  if (errors.length > 0) return { ok: false, errors };

  const instructions = extractInstructions(obj.recipeInstructions);
  const yieldInfo = parseYieldInfo(obj.recipeYield);
  const prepTimeMin = parseIsoDurationMinutes(obj.prepTime);
  const cookTimeMin = parseIsoDurationMinutes(obj.cookTime);
  const totalTimeMin = parseIsoDurationMinutes(obj.totalTime);
  const nutrition = parseNutritionObject(obj.nutrition);
  const description = cleanText(obj.description);
  const sourceUrl = sourceUrlFrom(obj.url) ?? sourceUrlFrom(obj.mainEntityOfPage);

  const recipe: SchemaRecipe = {
    name,
    ingredients,
    instructions,
    image: extractImageUrls(obj.image),
    category: toTextList(obj.recipeCategory),
    cuisine: toTextList(obj.recipeCuisine),
    ...(description ? { description } : {}),
    ...(yieldInfo.servings !== undefined ? { servings: yieldInfo.servings } : {}),
    ...(yieldInfo.label ? { yieldLabel: yieldInfo.label } : {}),
    ...(prepTimeMin !== undefined ? { prepTimeMin } : {}),
    ...(cookTimeMin !== undefined ? { cookTimeMin } : {}),
    ...(totalTimeMin !== undefined ? { totalTimeMin } : {}),
    ...(nutrition ? { nutrition } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
  };
  return { ok: true, errors: [], recipe };
}

/**
 * Полный разбор вставленного текста: JSON-LD / HTML / чистый JSON.
 * Возвращает первый валидный Recipe либо честную ошибку.
 */
export function parseRecipeImport(input: string): RecipeImportResult {
  const text = String(input ?? '').trim();
  if (!text) return { ok: false, errors: ['Вставьте JSON-LD, HTML или JSON рецепта.'] };

  const info = extractWithInfo(text);
  if (info.candidates.length === 0) {
    if (info.scriptCount > 0 && info.invalidBlocks >= info.scriptCount && info.invalidBlocks > 0) {
      return { ok: false, errors: [`Не удалось разобрать JSON-LD: ${info.parseError ?? 'некорректный JSON'}.`] };
    }
    if (info.scriptCount === 0) {
      if (info.invalidBlocks > 0) {
        return { ok: false, errors: [`Не удалось разобрать JSON: ${info.parseError ?? 'некорректный JSON'}.`] };
      }
      return {
        ok: false,
        errors: ['В тексте не найден блок <script type="application/ld+json"> или JSON-LD рецепта.'],
      };
    }
    return { ok: false, errors: ['В JSON-LD не найден объект с @type Recipe (schema.org).'] };
  }

  const failures: string[] = [];
  for (let index = 0; index < info.candidates.length; index += 1) {
    const result = parseSchemaRecipe(info.candidates[index]);
    if (result.ok && result.recipe) return result;
    const prefix = info.candidates.length > 1 ? `Рецепт #${index + 1}: ` : '';
    for (const message of result.errors) failures.push(`${prefix}${message}`);
  }
  return { ok: false, errors: failures.length > 0 ? failures : ['Не удалось разобрать рецепт.'] };
}

// ─── Ингредиенты ────────────────────────────────────────────────────────

interface UnitDefinition {
  unit: RecipeIngredientUnit;
  /** Сколько граммов в одной единице; null — однозначно перевести нельзя. */
  gramsPerUnit: number | null;
  pattern: string;
}

const UNIT_DEFINITIONS: readonly UnitDefinition[] = [
  {
    unit: 'tbsp',
    gramsPerUnit: 15,
    pattern: 'ст\\.?\\s*л\\.?|столов(?:ая|ой|ые|ых|ую)\\s+ложк[а-яё]*|tablespoons?|tbsp\\.?',
  },
  {
    unit: 'tsp',
    gramsPerUnit: 5,
    pattern: 'ч\\.?\\s*л\\.?|чай(?:ная|ной|ные|ных|ную)\\s+ложк[а-яё]*|teaspoons?|tsp\\.?',
  },
  { unit: 'kg', gramsPerUnit: 1000, pattern: 'килограмм(?:а|ов)?|кг|kilograms?|kgs?\\.?' },
  { unit: 'g', gramsPerUnit: 1, pattern: 'грамм(?:а|ов)?|гр\\.?|г\\.?|grams?|gr\\.?|g\\.?' },
  { unit: 'ml', gramsPerUnit: 1, pattern: 'миллилитр(?:а|ов)?|мл|milliliters?|millilitres?|ml\\.?' },
  { unit: 'l', gramsPerUnit: 1000, pattern: 'литр(?:а|ов)?|л\\.?|liters?|litres?|l\\.?' },
  { unit: 'pcs', gramsPerUnit: 60, pattern: 'штук[а-яё]*|шт\\.?|pieces?|pcs\\.?' },
  { unit: 'cup', gramsPerUnit: 200, pattern: 'стакан(?:а|ов)?|cups?' },
  { unit: 'pinch', gramsPerUnit: null, pattern: 'щепотк[а-яё]*|pinch(?:es)?' },
  { unit: 'clove', gramsPerUnit: null, pattern: 'зубчик(?:а|ов)?|зубц(?:а|ов)?|cloves?' },
  { unit: 'slice', gramsPerUnit: null, pattern: 'ломтик(?:а|ов)?|slices?' },
  { unit: 'piece', gramsPerUnit: null, pattern: 'кусоч(?:ек|ка|ков)|кусок|куска|кусков' },
  { unit: 'bunch', gramsPerUnit: null, pattern: 'пучок|пучка|пучков|bunch(?:es)?' },
  { unit: 'can', gramsPerUnit: null, pattern: 'банк[а-яё]*|cans?' },
  { unit: 'pack', gramsPerUnit: null, pattern: 'упаковк[а-яё]*|пачк[а-яё]*|packages?|packs?' },
];

function matchUnitAtStart(text: string): { def: UnitDefinition; consumed: number } | null {
  for (const def of UNIT_DEFINITIONS) {
    const re = new RegExp(`^(?:${def.pattern})(?=\\s|$|[.,;:)])`, 'i');
    const match = re.exec(text);
    if (match && match[0].length > 0) return { def, consumed: match[0].length };
  }
  return null;
}

function unitFromToken(token: string): UnitDefinition | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  for (const def of UNIT_DEFINITIONS) {
    const re = new RegExp(`^(?:${def.pattern})$`, 'i');
    if (re.test(trimmed)) return def;
  }
  return null;
}

function readLeadingQuantity(text: string): { value: number; rest: string } | null {
  let match = /^(\d+)\s+(\d+)\s*\/\s*(\d+)(?=\s|$)/.exec(text);
  if (match) {
    const den = Number(match[3]);
    if (den > 0) {
      const value = Number(match[1]) + Number(match[2]) / den;
      return { value: Math.round(value * 100) / 100, rest: text.slice(match[0].length).trim() };
    }
  }
  match = /^(\d+)\s*\/\s*(\d+)(?=\s|$)/.exec(text);
  if (match) {
    const den = Number(match[2]);
    if (den > 0) {
      const value = Math.round((Number(match[1]) / den) * 100) / 100;
      return { value, rest: text.slice(match[0].length).trim() };
    }
  }
  match = /^(\d+(?:[.,]\d+)?)(?=\s|$)/.exec(text);
  if (match) {
    const value = Number.parseFloat(match[1].replace(',', '.'));
    return { value, rest: text.slice(match[0].length).trim() };
  }
  match = /^(\d+(?:[.,]\d+)?)(?=[a-zа-яё])/i.exec(text);
  if (match) {
    const value = Number.parseFloat(match[1].replace(',', '.'));
    return { value, rest: text.slice(match[0].length).trim() };
  }
  return null;
}

function cleanupIngredientName(text: string): string {
  return text
    .replace(/^[\s,.:;–—-]+/, '')
    .replace(/^of\s+/i, '')
    .replace(/[\s,;:–—-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function gramsFor(qty: number, gramsPerUnit: number | null): number | null {
  if (gramsPerUnit === null) return null;
  if (!Number.isFinite(qty) || qty <= 0) return null;
  return Math.max(1, Math.round(qty * gramsPerUnit));
}

function unitlessUnit(qty: number): RecipeIngredientUnit {
  return Number.isInteger(qty) && qty >= 50 ? 'g' : 'pcs';
}

/**
 * Строка ингредиента schema.org → позиция: количество, единица и название.
 * Понимает «200 г курицы», «2 яйца», «Куриная грудка 200 г»,
 * «1 ст. л. оливкового масла», «2 tbsp olive oil», «1/2 ч. л. соли».
 */
export function parseSchemaIngredientLine(rawLine: string): RecipeIngredientPosition {
  const raw = String(rawLine ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return { raw: '', name: '', unit: '', grams: null };

  const stripped = raw.replace(/^(?:[-–—•*·]+|\d+[.)])\s+/, '').trim();
  const leading = readLeadingQuantity(stripped);
  if (leading && Number.isFinite(leading.value) && leading.value > 0) {
    const qty = leading.value;
    const unitMatch = matchUnitAtStart(leading.rest);
    if (unitMatch) {
      const restAfterUnit = leading.rest.slice(unitMatch.consumed);
      const name = cleanupIngredientName(restAfterUnit) || raw;
      return {
        raw,
        name,
        qty,
        unit: unitMatch.def.unit,
        grams: gramsFor(qty, unitMatch.def.gramsPerUnit),
      };
    }
    // «2 яйца» / «2 eggs» без единицы: считаем штуками (крупное число без
    // единицы — граммы, чтобы «200 курицы» не стало 200 штуками).
    const unit = unitlessUnit(qty);
    const name = cleanupIngredientName(leading.rest) || raw;
    return {
      raw,
      name,
      qty,
      unit,
      grams: unit === 'g' ? Math.max(1, Math.round(qty)) : Math.max(1, Math.round(qty * 60)),
    };
  }

  // Количество в конце: «Куриная грудка 200 г», «Яйца 2 шт».
  const trailing = /^(.+?)\s+(\d+(?:[.,]\d+)?)(?:\s+([a-zа-яё.]+))?\s*$/i.exec(stripped);
  if (trailing) {
    const namePart = cleanupIngredientName(trailing[1]);
    const qty = Number.parseFloat(trailing[2].replace(',', '.'));
    const unitToken = trailing[3];
    if (namePart && Number.isFinite(qty) && qty > 0) {
      if (unitToken) {
        const def = unitFromToken(unitToken);
        if (def) {
          return { raw, name: namePart, qty, unit: def.unit, grams: gramsFor(qty, def.gramsPerUnit) };
        }
      } else {
        const unit = unitlessUnit(qty);
        return {
          raw,
          name: namePart,
          qty,
          unit,
          grams: unit === 'g' ? Math.max(1, Math.round(qty)) : Math.max(1, Math.round(qty * 60)),
        };
      }
    }
  }

  return { raw, name: cleanupIngredientName(stripped) || raw, unit: '', grams: null };
}

/**
 * Черновик рецепта под форму из разобранного schema.org Recipe.
 *
 * @param schema — результат `parseSchemaRecipe`.
 * @param yieldCount — переопределить число порций (если пользователь поправил).
 * @param nutritionBasis — `'serving'` (по спецификации schema.org) или
 *   `'total'` (КБЖУ на всё блюдо: значения делятся на число порций).
 */
export function buildRecipeDraftFromSchema(
  schema: SchemaRecipe,
  yieldCount?: number,
  nutritionBasis: RecipeNutritionBasis = 'serving',
): RecipeImportDraft {
  const override =
    typeof yieldCount === 'number' && Number.isFinite(yieldCount) && yieldCount > 0
      ? Math.max(1, Math.round(yieldCount))
      : undefined;
  const servings = override ?? schema.servings ?? 1;
  const divisor = nutritionBasis === 'total' && servings > 0 ? servings : 1;

  const nutrition: SchemaRecipeNutrition = {};
  if (schema.nutrition) {
    for (const key of NUTRITION_KEYS) {
      const value = schema.nutrition[key];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        const scaled = value / divisor;
        nutrition[key] = key === 'calories' ? round0(scaled) : round1(scaled);
      }
    }
  }
  const hasNutrition = Object.keys(nutrition).length > 0;

  const ingredients = schema.ingredients.map((line) => parseSchemaIngredientLine(line));
  const ingredientLines = ingredients.map((row) => (row.grams !== null ? `${row.name} ${row.grams} г` : row.name));
  const prepSum = (schema.prepTimeMin ?? 0) + (schema.cookTimeMin ?? 0);
  const prepTimeMin = schema.totalTimeMin ?? (prepSum > 0 ? prepSum : 0);

  const tags: string[] = [];
  for (const tag of [...schema.category, ...schema.cuisine]) {
    const cleaned = tag.trim();
    if (cleaned && !tags.includes(cleaned)) tags.push(cleaned);
  }

  return {
    name: schema.name,
    description: schema.description ?? '',
    instructions: [...schema.instructions],
    ingredients,
    ingredientLines,
    servings,
    ...(schema.yieldLabel ? { yieldLabel: schema.yieldLabel } : {}),
    prepTimeMin,
    kcal: nutrition.calories ?? 0,
    protein: nutrition.proteinContent ?? 0,
    fat: nutrition.fatContent ?? 0,
    carbs: nutrition.carbohydrateContent ?? 0,
    hasNutrition,
    nutrition,
    tags,
    image: [...schema.image],
    ...(schema.sourceUrl ? { sourceUrl: schema.sourceUrl } : {}),
  };
}
