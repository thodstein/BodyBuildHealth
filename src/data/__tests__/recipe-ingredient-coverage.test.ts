/**
 * DATA-06: текстовые ингредиенты, которые реально есть в рецепте, должны попадать
 * в макросы — но только по явным алиасам и явным граммам, без fuzzy-матчинга.
 *
 * Регресс-лок:
 *  - «Семена чиа 15 г» добавляет chia_seeds ровно 15 г;
 *  - «Тыква 100 г» при уже учтённой squash_kabocha не добавляет pumpkin;
 *  - без граммов / «шт» / «ст.л.» строка не даёт дефолтных 100 г;
 *  - каждый алиас существует в FOOD_DB и не создаёт дубль семейства;
 *  - точных текстовых остатков не больше замеренного долга (255 рецептов / 342 пары).
 */
import { describe, it, expect } from 'vitest';
import { FOOD_DB } from '../../core/nutrition-database';
import type { Recipe } from '../../engines/nutrition-periodization.engine';
import { RECIPE_DB } from '../recipe-db';
import { RECIPE_INGREDIENT_ALIASES, INGREDIENT_FAMILIES, decomposeRecipeRaw } from '../recipe-decompose';

const FOOD_IDS = new Set(FOOD_DB.map((f) => f.id));

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').trim().replace(/\s+/g, ' ');
}

/** Имя блюда без количества/единицы — для census точных текстовых остатков. */
function stripQuantity(line: string): string {
  const normalized = normalizeText(line);
  const m = normalized.match(
    /^(.*?)(?:\s*[—–-]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|шт|ст\.?\s*л\.?|ч\.?\s*л\.?|стакан)?\s*$/,
  );
  return (m ? m[1] : normalized).trim();
}

/** Первое вхождение имени, как FOOD_DB.find/findFoodByName (порядок FOOD_DB). */
const FOOD_NAME_TO_ID = new Map<string, string>();
for (const f of FOOD_DB) {
  const name = normalizeText(f.name || '');
  if (name && !FOOD_NAME_TO_ID.has(name)) FOOD_NAME_TO_ID.set(name, f.id);
}

function testRecipe(patch: Partial<Recipe>): Recipe {
  return {
    name: 'Тестовый рецепт',
    meal: 'lunch',
    prepTimeMin: 5,
    kcal: 300,
    protein: 20,
    fat: 10,
    carbs: 30,
    ingredients: [],
    instructions: [],
    tags: [],
    ingredientIds: ['chicken_breast'],
    portions: { chicken_breast: 100 },
    ...patch,
  };
}

const familyOf = (id: string): string => INGREDIENT_FAMILIES[id] ?? id;

describe('recipe-decompose: покрытие текстовых ингредиентов (DATA-06)', () => {
  it('добавляет «Семена чиа 15 г» как chia_seeds 15 г', () => {
    const items = decomposeRecipeRaw(testRecipe({ ingredients: ['Семена чиа 15 г'] }));
    const chia = items.find((i) => i.id === 'chia_seeds');
    expect(chia, `items: ${items.map((i) => i.id).join(', ')}`).toBeDefined();
    expect(chia?.amount).toBe(15);
  });

  it('не добавляет коровье milk к «миндальному молоку» (DATA-06, ревью)', () => {
    const items = decomposeRecipeRaw(
      testRecipe({
        meal: 'breakfast',
        ingredientIds: ['milk_almond_unsweet'],
        portions: { milk_almond_unsweet: 200 },
        ingredients: ['Миндальное молоко 200 мл'],
      }),
    );
    expect(items.some((i) => i.id === 'milk')).toBe(false);
    expect(items.some((i) => i.id === 'milk_almond_unsweet')).toBe(true);
  });

  it('не добавляет pumpkin, если в ingredientIds уже есть squash_kabocha', () => {
    const items = decomposeRecipeRaw(
      testRecipe({
        ingredientIds: ['squash_kabocha'],
        portions: { squash_kabocha: 100 },
        ingredients: ['Тыква 100 г'],
      }),
    );
    const ids = items.map((i) => i.id);
    expect(ids).toContain('squash_kabocha');
    expect(ids).not.toContain('pumpkin');
  });

  it('семейство блокирует и другие дубли: cod / shrimp', () => {
    const codItems = decomposeRecipeRaw(
      testRecipe({
        ingredientIds: ['cod'],
        portions: { cod: 100 },
        ingredients: ['Треска 200 г'],
      }),
    );
    expect(codItems.map((i) => i.id)).not.toContain('white_fish_cod');

    const shrimpItems = decomposeRecipeRaw(
      testRecipe({
        ingredientIds: ['seafood_shrimp_tiger'],
        portions: { seafood_shrimp_tiger: 100 },
        ingredients: ['Креветки 150 г'],
      }),
    );
    expect(shrimpItems.map((i) => i.id)).not.toContain('shrimp');
  });

  it('пропускает алиас без граммов и с «шт» / «ст.л.» (дефолт 100 г запрещён)', () => {
    const items = decomposeRecipeRaw(
      testRecipe({
        ingredients: ['Семена чиа', 'Манго 1 шт', 'Оливковое масло 1 ст.л.', 'Томатная паста'],
      }),
    );
    const ids = items.map((i) => i.id);
    expect(ids).not.toContain('chia_seeds');
    expect(ids).not.toContain('fruit_mango');
    expect(ids).not.toContain('olive_oil');
    expect(ids).not.toContain('tomato_paste');
  });

  it('нормализует ё→е перед поиском алиаса', () => {
    const items = decomposeRecipeRaw(testRecipe({ ingredients: ['Чёрника 80 г'] }));
    expect(items.find((i) => i.id === 'blueberries')?.amount).toBe(80);
  });

  it('семьи ловят известные дубли id', () => {
    const pairs: Array<[string, string]> = [
      ['pumpkin', 'squash_kabocha'],
      ['cheese_ricotta', 'cheese_hard'],
      ['cheese_hard', 'cheese_parmesan'],
      ['whey_protein', 'whey_isolate'],
      ['oats', 'oats_dry'],
      ['cod', 'white_fish_cod'],
    ];
    for (const [a, b] of pairs) {
      expect(INGREDIENT_FAMILIES[a], `${a} / ${b}`).toBe(INGREDIENT_FAMILIES[b]);
    }
  });

  it('каждый алиас нормализован и указывает на существующий FOOD_DB id', () => {
    for (const [name, id] of Object.entries(RECIPE_INGREDIENT_ALIASES)) {
      expect(normalizeText(name), `ключ «${name}»`).toBe(name);
      expect(FOOD_IDS.has(id), `«${name}» → ${id}`).toBe(true);
    }
  });

  it('алиасы не создают дубль семейства ни в одном рецепте RECIPE_DB', () => {
    const bad: string[] = [];
    for (const r of RECIPE_DB) {
      const seen = new Map<string, string>();
      for (const item of decomposeRecipeRaw(r)) {
        const family = familyOf(item.id);
        const prev = seen.get(family);
        if (prev !== undefined && prev !== item.id) bad.push(`${r.name}: ${prev} + ${item.id}`);
        seen.set(family, item.id);
      }
    }
    expect(bad.slice(0, 10), bad.slice(0, 10).join('\n')).toEqual([]);
  });

  it('census: точных текстовых остатков не больше 255 рецептов / 342 пар', () => {
    const recipes = new Set<string>();
    let pairs = 0;
    for (const r of RECIPE_DB) {
      const ids = new Set(r.ingredientIds || []);
      for (const line of r.ingredients || []) {
        const name = stripQuantity(line);
        if (!name) continue;
        const id = FOOD_NAME_TO_ID.get(name);
        if (!id || ids.has(id)) continue;
        recipes.add(r.name);
        pairs++;
      }
    }
    expect(pairs, `exact-name residual pairs: ${pairs}`).toBeGreaterThan(0);
    expect(pairs, `exact-name residual pairs: ${pairs}`).toBeLessThanOrEqual(342);
    expect(recipes.size, `exact-name residual recipes: ${recipes.size}`).toBeGreaterThan(0);
    expect(recipes.size, `exact-name residual recipes: ${recipes.size}`).toBeLessThanOrEqual(255);
  });
});
