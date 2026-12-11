/**
 * DATA-06b: текстовые алиасы материализованы в `ingredientIds`/`portions` при сборке
 * RECIPE_DB — точечное исключение продукта и batch-план по portions теперь их видят.
 *
 * Замки:
 *  - каждый текстовый алиас покрыт id или семейством (до материализации 7 сливок
 *    не были ни тем, ни другим);
 *  - материализация добавляет граммовку с шагом 5 г и идемпотентна;
 *  - 7 реальных сливочных добавок получили 320 г `cream_10` суммарно;
 *  - в ids нет двух разных id одной семьи (двойной молочный жир и т.п.);
 *  - шапка каждого рецепта равна свежей sync по декомпозиции (макросы не поехали).
 */
import { describe, it, expect } from 'vitest';
import type { Recipe } from '../../engines/nutrition-periodization.engine';
import { RECIPE_DB, portionCapFor } from '../recipe-db';
import {
  CANNED_SUBSTITUTE,
  INGREDIENT_FAMILIES,
  RECIPE_INGREDIENT_ALIASES,
  decomposeRecipeRaw,
  isCannedFoodId,
  materializeRecipeAliases,
  syncRecipeHeaderFromDecomposition,
} from '../recipe-decompose';

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').trim().replace(/\s+/g, ' ');
}

function parseResidualIngredient(line: string): { name: string; grams: number } | null {
  const normalized = normalizeText(line || '');
  if (!normalized) return null;
  const m = normalized.match(/^(.*?)(?:\s*[—–-]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(г|гр|мл)\.?\s*$/);
  if (!m) return null;
  const name = m[1].trim();
  const grams = Number.parseFloat(m[2].replace(',', '.'));
  if (!name || !Number.isFinite(grams) || grams < 1 || grams > 500) return null;
  return { name, grams };
}

const familyOf = (id: string): string => INGREDIENT_FAMILIES[id] ?? id;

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

const CREAM_ADDED_RECIPES = [
  'Томатная курица креми 30г',
  'Белая фасоль-шпинат скороводка',
  'Нутовая запеканка с фетой',
  'Тоскана чикен 61г',
  'Укропный чикен орзо 40г',
  'Лимонный чикен орзо 39г',
  'Marry Me чечевица 22г',
];

describe('DATA-06b: алиасы материализованы в RECIPE_DB', () => {
  it('каждый текстовый алиас покрыт id или семейством', () => {
    const missing: string[] = [];
    for (const r of RECIPE_DB) {
      if (!r.ingredientIds?.length) continue;
      const ids = new Set(r.ingredientIds);
      const families = new Set(r.ingredientIds.map(familyOf));
      for (const line of r.ingredients || []) {
        const parsed = parseResidualIngredient(line);
        if (!parsed) continue;
        const aliasId = RECIPE_INGREDIENT_ALIASES[parsed.name];
        if (!aliasId) continue;
        if (!ids.has(aliasId) && !families.has(familyOf(aliasId))) missing.push(`${r.name}: ${parsed.name}`);
      }
    }
    expect(missing.slice(0, 10), missing.slice(0, 10).join('\n')).toEqual([]);
  });

  it('materializeRecipeAliases добавляет текст в ids/portions с шагом 5 г', () => {
    const out = materializeRecipeAliases(
      testRecipe({ ingredients: ['Сметана 10% 32 г'], ingredientIds: ['chicken_breast'] }),
    );
    expect(out.ingredientIds).toContain('sour_cream_10');
    expect(out.portions?.sour_cream_10).toBe(30);
    const twice = materializeRecipeAliases(out);
    expect(twice.ingredientIds).toEqual(out.ingredientIds);
    expect(twice.portions).toEqual(out.portions);
  });

  it('материализация не меняет декомпозицию: pre и post дают те же id/граммы/БЖУ', () => {
    const pre = testRecipe({
      ingredientIds: ['chicken_breast'],
      portions: { chicken_breast: 100 },
      ingredients: ['Сметана 10% 32 г'],
    });
    const post = materializeRecipeAliases(pre);
    const facts = (r: typeof pre) => decomposeRecipeRaw(r).map((i) => [i.id, i.amount, i.p, i.f, i.c]);
    expect(facts(post)).toEqual(facts(pre));
  });

  it('материализует несколько алиасов за один проход', () => {
    const out = materializeRecipeAliases(
      testRecipe({ ingredients: ['Чеснок 10 г', 'Лук 20 г'], ingredientIds: ['chicken_breast'] }),
    );
    expect(out.ingredientIds).toEqual(['chicken_breast', 'garlic', 'onion']);
    expect(out.portions).toMatchObject({ garlic: 10, onion: 20 });
  });

  it('алиас, уже стоящий в ingredientIds, не дублируется', () => {
    const out = materializeRecipeAliases(
      testRecipe({
        ingredientIds: ['sour_cream_10'],
        portions: { sour_cream_10: 40 },
        ingredients: ['Сметана 10% 40 г'],
      }),
    );
    expect(out.ingredientIds).toEqual(['sour_cream_10']);
    expect(out.portions).toEqual({ sour_cream_10: 40 });
  });

  it('материализованные порции не превышают кулинарные капы', () => {
    const bad: string[] = [];
    for (const r of RECIPE_DB) {
      for (const [id, grams] of Object.entries(r.portions || {})) {
        const cap = portionCapFor(id);
        if (cap !== undefined && grams > cap) bad.push(`${r.name}: ${id} ${grams} > ${cap}`);
      }
    }
    expect(bad.slice(0, 10), bad.slice(0, 10).join('\n')).toEqual([]);
  });

  it('decompose не добавляет id вне ingredientIds (кроме консервной замены)', () => {
    const bad: string[] = [];
    for (const r of RECIPE_DB) {
      if (!r.ingredientIds?.length) continue;
      const allowed = new Set(r.ingredientIds);
      for (const id of r.ingredientIds) {
        if (isCannedFoodId(id) && CANNED_SUBSTITUTE[id]) allowed.add(CANNED_SUBSTITUTE[id]);
      }
      for (const item of decomposeRecipeRaw(r)) {
        if (!allowed.has(item.id)) bad.push(`${r.name}: +${item.id}`);
      }
    }
    expect(bad.slice(0, 10), bad.slice(0, 10).join('\n')).toEqual([]);
  });

  it('7 реальных сливочных добавок получили 320 г cream_10', () => {
    let total = 0;
    for (const name of CREAM_ADDED_RECIPES) {
      const r = RECIPE_DB.find((x) => x.name === name);
      expect(r, name).toBeDefined();
      expect(r?.ingredientIds, name).toContain('cream_10');
      total += r?.portions?.cream_10 ?? 0;
    }
    expect(total).toBe(320);
  });

  it('в ingredientIds нет двух разных id одной семьи', () => {
    const bad: string[] = [];
    for (const r of RECIPE_DB) {
      const seen = new Map<string, string>();
      for (const id of r.ingredientIds || []) {
        const family = familyOf(id);
        const prev = seen.get(family);
        if (prev !== undefined && prev !== id) bad.push(`${r.name}: ${prev} + ${id}`);
        seen.set(family, id);
      }
    }
    expect(bad.slice(0, 10), bad.slice(0, 10).join('\n')).toEqual([]);
  });

  it('семейный гард не материализует второй молочный жир', () => {
    const cream = RECIPE_DB.filter(
      (r) =>
        (r.ingredientIds || []).includes('sour_cream_15') &&
        (r.ingredients || []).some((l) => /^сметана 10%/i.test(l.trim())),
    );
    expect(cream.length).toBeGreaterThan(0);
    for (const r of cream) {
      expect(r.ingredientIds, r.name).not.toContain('sour_cream_10');
    }
  });

  it('материализованный алиас считается в декомпозиции один раз', () => {
    const cream = RECIPE_DB.filter((r) => (r.ingredientIds || []).includes('cream_10'));
    expect(cream.length).toBeGreaterThan(0);
    for (const r of cream) {
      const items = decomposeRecipeRaw(r).filter((i) => familyOf(i.id) === 'cream_family');
      expect(items, r.name).toHaveLength(1);
    }
  });

  it('шапка каждого рецепта равна свежей sync по декомпозиции', () => {
    const bad: string[] = [];
    for (const r of RECIPE_DB) {
      if (!r.ingredientIds?.length) continue;
      const fresh = syncRecipeHeaderFromDecomposition(r);
      if (fresh.protein !== r.protein || fresh.fat !== r.fat || fresh.carbs !== r.carbs || fresh.kcal !== r.kcal) {
        bad.push(
          `${r.name}: ${r.kcal}/${r.protein}/${r.fat}/${r.carbs} → ${fresh.kcal}/${fresh.protein}/${fresh.fat}/${fresh.carbs}`,
        );
      }
    }
    expect(bad.slice(0, 10), bad.slice(0, 10).join('\n')).toEqual([]);
  });
});
