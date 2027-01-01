import { describe, expect, it } from 'vitest';
import {
  buildRecipeDraftFromSchema,
  extractRecipeCandidates,
  parseIsoDurationMinutes,
  parseRecipeImport,
  parseSchemaIngredientLine,
  parseSchemaRecipe,
  type SchemaRecipeNutrition,
} from '../recipe-import.engine';

const RECIPE_OBJ = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Куриный боул с рисом',
  description: 'Быстрый ужин с высоким белком',
  image: ['https://example.test/bowl.jpg', { '@type': 'ImageObject', url: 'https://example.test/bowl-2.jpg' }],
  recipeCategory: ['Ужин', 'Высокий белок'],
  recipeCuisine: 'Азиатская',
  recipeYield: '4 порции',
  prepTime: 'PT15M',
  cookTime: 'PT30M',
  totalTime: 'PT45M',
  recipeIngredient: ['200 г курицы', '150 г риса', '2 яйца', { name: 'соевый соус', quantity: '1 ст. л.' }],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Отварить рис.' },
    { '@type': 'HowToStep', text: 'Обжарить курицу.' },
  ],
  nutrition: {
    '@type': 'NutritionInformation',
    calories: '210 kcal',
    proteinContent: '12 g',
    fatContent: '3,2 g',
    carbohydrateContent: '14g',
    fiberContent: '2.5 g',
    sugarContent: '4 g',
    sodiumContent: '480 mg',
    cholesterolContent: '35 mg',
    saturatedFatContent: '1.1 g',
    transFatContent: '0 g',
    unsaturatedFatContent: '2,1 g',
  },
};

const RECIPE_HTML = `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify(
  RECIPE_OBJ,
)}</script></head><body><h1>Куриный боул</h1></body></html>`;

describe('extractRecipeCandidates / parseRecipeImport', () => {
  it('достаёт Recipe из HTML script type="application/ld+json"', () => {
    const candidates = extractRecipeCandidates(RECIPE_HTML);
    expect(candidates).toHaveLength(1);
    const result = parseRecipeImport(RECIPE_HTML);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.recipe).toMatchObject({
      name: 'Куриный боул с рисом',
      description: 'Быстрый ужин с высоким белком',
      servings: 4,
      yieldLabel: '4 порции',
      prepTimeMin: 15,
      cookTimeMin: 30,
      totalTimeMin: 45,
      category: ['Ужин', 'Высокий белок'],
      cuisine: ['Азиатская'],
    });
    expect(result.recipe!.ingredients).toEqual(['200 г курицы', '150 г риса', '2 яйца', '1 ст. л. соевый соус']);
    expect(result.recipe!.instructions).toEqual(['Отварить рис.', 'Обжарить курицу.']);
    expect(result.recipe!.image).toEqual(['https://example.test/bowl.jpg', 'https://example.test/bowl-2.jpg']);
    expect(result.recipe!.nutrition).toEqual({
      calories: 210,
      proteinContent: 12,
      fatContent: 3.2,
      carbohydrateContent: 14,
      fiberContent: 2.5,
      sugarContent: 4,
      sodiumContent: 480,
      cholesterolContent: 35,
      saturatedFatContent: 1.1,
      transFatContent: 0,
      unsaturatedFatContent: 2.1,
    } satisfies SchemaRecipeNutrition);
    // Ноль — это распознанное значение, а не пропуск поля.
    expect('transFatContent' in (result.recipe!.nutrition ?? {})).toBe(true);
  });

  it('поддерживает @graph, массив @type и атрибуты script в любом порядке/кавычках', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'Страница рецепта' },
        {
          '@type': ['Recipe', 'NewsArticle'],
          name: 'Суп',
          recipeIngredient: ['1 л воды'],
          recipeInstructions: 'Шаг 1\nШаг 2',
        },
      ],
    };
    const html = `<div><script data-id="x" type='application/ld+json'>${JSON.stringify(payload)}</script></div>`;
    const candidates = extractRecipeCandidates(html);
    expect(candidates).toHaveLength(1);
    const result = parseRecipeImport(html);
    expect(result.ok).toBe(true);
    expect(result.recipe).toMatchObject({
      name: 'Суп',
      ingredients: ['1 л воды'],
      instructions: ['Шаг 1', 'Шаг 2'],
      image: [],
      category: [],
      cuisine: [],
    });
  });

  it('поддерживает чистый JSON-объект, массив и вложенный mainEntity', () => {
    const fromObject = parseRecipeImport(JSON.stringify(RECIPE_OBJ));
    expect(fromObject.ok).toBe(true);
    expect(fromObject.recipe?.name).toBe('Куриный боул с рисом');

    const fromArray = parseRecipeImport(
      JSON.stringify([
        { '@type': 'WebPage', name: 'Не рецепт' },
        { '@type': 'Recipe', name: 'Омлет', recipeIngredient: ['2 яйца'] },
      ]),
    );
    expect(fromArray.ok).toBe(true);
    expect(fromArray.recipe?.name).toBe('Омлет');

    const fromMainEntity = parseRecipeImport(
      JSON.stringify({
        '@type': 'WebPage',
        mainEntity: { '@type': 'Recipe', name: 'Тост', recipeIngredient: ['2 ломтика хлеба'] },
      }),
    );
    expect(fromMainEntity.ok).toBe(true);
    expect(fromMainEntity.recipe?.name).toBe('Тост');
  });

  it('не берёт невалидный первый Recipe, если следующий валиден', () => {
    const result = parseRecipeImport(
      JSON.stringify([
        { '@type': 'Recipe', recipeIngredient: ['1 яйцо'] },
        { '@type': 'Recipe', name: 'Второй', recipeIngredient: ['2 яйца'], recipeInstructions: 'Сварить' },
      ]),
    );
    expect(result.ok).toBe(true);
    expect(result.recipe?.name).toBe('Второй');
  });
});

describe('parseSchemaRecipe — инструкции, выход, время, nutrition', () => {
  it('HowToSection разворачивается в шаги; строка и массив строк тоже понимаются', () => {
    const result = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Пирог',
      recipeIngredient: ['200 г муки', '2 яйца'],
      recipeInstructions: [
        {
          '@type': 'HowToSection',
          name: 'Тесто',
          itemListElement: [
            { '@type': 'HowToStep', text: 'Смешать муку и яйца.' },
            { '@type': 'HowToStep', text: 'Вымесить.' },
          ],
        },
        { '@type': 'HowToStep', text: 'Выпекать 30 минут.' },
      ],
    });
    expect(result.ok).toBe(true);
    expect(result.recipe?.instructions).toEqual(['Смешать муку и яйца.', 'Вымесить.', 'Выпекать 30 минут.']);

    const arrayOfStrings = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Каша',
      recipeIngredient: ['100 г овсянки'],
      recipeInstructions: ['Залить кипятком.', 'Дать постоять.'],
    });
    expect(arrayOfStrings.recipe?.instructions).toEqual(['Залить кипятком.', 'Дать постоять.']);

    const singleString = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Бутерброд',
      recipeIngredient: ['2 ломтика хлеба'],
      recipeInstructions: 'Намазать маслом\nПоложить сыр',
    });
    expect(singleString.recipe?.instructions).toEqual(['Намазать маслом', 'Положить сыр']);
  });

  it('ISO-8601 длительности → минуты', () => {
    expect(parseIsoDurationMinutes('PT30M')).toBe(30);
    expect(parseIsoDurationMinutes('PT1H30M')).toBe(90);
    expect(parseIsoDurationMinutes('P1DT2H')).toBe(1560);
    expect(parseIsoDurationMinutes('PT45S')).toBe(1);
    expect(parseIsoDurationMinutes('PT1H15M30S')).toBe(76);
    expect(parseIsoDurationMinutes('PT0M')).toBeUndefined();
    expect(parseIsoDurationMinutes('не время')).toBeUndefined();
    expect(parseIsoDurationMinutes(42)).toBeUndefined();
  });

  it('recipeYield: число и строка «4 порции» / «2-3 servings»', () => {
    expect(
      parseSchemaRecipe({ '@type': 'Recipe', name: 'A', recipeIngredient: ['x'], recipeYield: 4 }).recipe?.servings,
    ).toBe(4);
    expect(
      parseSchemaRecipe({ '@type': 'Recipe', name: 'A', recipeIngredient: ['x'], recipeYield: '4 порции' }).recipe,
    ).toMatchObject({ servings: 4, yieldLabel: '4 порции' });
    expect(
      parseSchemaRecipe({ '@type': 'Recipe', name: 'A', recipeIngredient: ['x'], recipeYield: '2-3 servings' }).recipe,
    ).toMatchObject({ servings: 2, yieldLabel: '2-3 servings' });
    const noYield = parseSchemaRecipe({ '@type': 'Recipe', name: 'A', recipeIngredient: ['x'] }).recipe;
    expect(noYield?.servings).toBeUndefined();
  });

  it('nutrition: кДж→ккал, запятая, мг для натрия/холестерина, единицы по умолчанию', () => {
    const recipe = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Энергетический батончик',
      recipeIngredient: ['1 батончик'],
      nutrition: {
        calories: '880 kJ',
        proteinContent: '12,5 g',
        fatContent: '5.0g',
        carbohydrateContent: '40 g',
        fiberContent: '6 g',
        sugarContent: '12 g',
        sodiumContent: '1.2 g',
        cholesterolContent: '12 mcg',
        saturatedFatContent: '2 g',
        transFatContent: '0 g',
        unsaturatedFatContent: '3 g',
      },
    }).recipe;
    expect(recipe?.nutrition).toEqual({
      calories: 210.3,
      proteinContent: 12.5,
      fatContent: 5,
      carbohydrateContent: 40,
      fiberContent: 6,
      sugarContent: 12,
      sodiumContent: 1200,
      cholesterolContent: 0.012,
      saturatedFatContent: 2,
      transFatContent: 0,
      unsaturatedFatContent: 3,
    });
  });

  it('nutrition без единиц измерения тоже читается', () => {
    const recipe = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Простой',
      recipeIngredient: ['1 шт'],
      nutrition: { calories: 120, proteinContent: 10, fatContent: 2, carbohydrateContent: 15 },
    }).recipe;
    expect(recipe?.nutrition).toEqual({ calories: 120, proteinContent: 10, fatContent: 2, carbohydrateContent: 15 });
  });

  it('честные ошибки: нет Recipe / имени / ингредиентов / мусор', () => {
    expect(parseSchemaRecipe(null).ok).toBe(false);
    expect(parseSchemaRecipe({ '@type': 'Article', name: 'Статья' }).errors.join(' ')).toMatch(/@type Recipe/i);
    expect(parseSchemaRecipe({ '@type': 'Recipe', recipeIngredient: ['1 яйцо'] }).errors.join(' ')).toMatch(
      /название/i,
    );
    expect(parseSchemaRecipe({ '@type': 'Recipe', name: 'Пусто' }).errors.join(' ')).toMatch(/ингредиент/i);
    expect(parseSchemaRecipe({ '@type': 'Recipe', recipeIngredient: [] }).ok).toBe(false);

    expect(parseRecipeImport('').ok).toBe(false);
    expect(parseRecipeImport('просто текст без разметки').errors[0]).toMatch(/не найден блок/i);
    expect(parseRecipeImport('<html><body>Нет разметки</body></html>').ok).toBe(false);

    const webPageOnly = `<script type="application/ld+json">${JSON.stringify({ '@type': 'WebPage', name: 'x' })}</script>`;
    expect(parseRecipeImport(webPageOnly).errors[0]).toMatch(/@type Recipe/i);

    const brokenScript = '<script type="application/ld+json">{broken</script>';
    const broken = parseRecipeImport(brokenScript);
    expect(broken.ok).toBe(false);
    expect(broken.errors[0]).toMatch(/Не удалось разобрать JSON-LD/i);

    const brokenJson = parseRecipeImport('{broken');
    expect(brokenJson.ok).toBe(false);
    expect(brokenJson.errors[0]).toMatch(/Не удалось разобрать JSON/i);

    expect(
      parseRecipeImport('<script type="application/ld+json">{"@type":"Recipe"}</script>').errors.join(' '),
    ).toMatch(/название/i);
  });
});

describe('parseSchemaIngredientLine', () => {
  it('граммовка и штуки: «200 г курицы» → g, «2 яйца» → pcs', () => {
    expect(parseSchemaIngredientLine('200 г курицы')).toMatchObject({
      qty: 200,
      unit: 'g',
      name: 'курицы',
      grams: 200,
    });
    expect(parseSchemaIngredientLine('200г курицы')).toMatchObject({ qty: 200, unit: 'g', name: 'курицы' });
    expect(parseSchemaIngredientLine('2 яйца')).toMatchObject({ qty: 2, unit: 'pcs', name: 'яйца', grams: 120 });
    expect(parseSchemaIngredientLine('2 eggs')).toMatchObject({ qty: 2, unit: 'pcs', name: 'eggs', grams: 120 });
  });

  it('количество в конце, ложки, килограммы, дробь, без количества', () => {
    expect(parseSchemaIngredientLine('Куриная грудка 200 г')).toMatchObject({
      qty: 200,
      unit: 'g',
      name: 'Куриная грудка',
      grams: 200,
    });
    expect(parseSchemaIngredientLine('1 ст. л. оливкового масла')).toMatchObject({
      qty: 1,
      unit: 'tbsp',
      name: 'оливкового масла',
      grams: 15,
    });
    expect(parseSchemaIngredientLine('2 tbsp olive oil')).toMatchObject({
      qty: 2,
      unit: 'tbsp',
      name: 'olive oil',
      grams: 30,
    });
    expect(parseSchemaIngredientLine('1/2 ч. л. соли')).toMatchObject({
      qty: 0.5,
      unit: 'tsp',
      name: 'соли',
      grams: 3,
    });
    expect(parseSchemaIngredientLine('0,5 кг картофеля')).toMatchObject({
      qty: 0.5,
      unit: 'kg',
      name: 'картофеля',
      grams: 500,
    });
    const noQuantity = parseSchemaIngredientLine('Соль по вкусу');
    expect(noQuantity).toMatchObject({ unit: '', name: 'Соль по вкусу', grams: null });
    expect(noQuantity.qty).toBeUndefined();
  });
});

describe('buildRecipeDraftFromSchema', () => {
  const parsed = parseSchemaRecipe(RECIPE_OBJ);

  it('собирает черновик под форму: название, порции, ингредиенты, шаги, КБЖУ на порцию', () => {
    expect(parsed.ok).toBe(true);
    const draft = buildRecipeDraftFromSchema(parsed.recipe!);
    expect(draft).toMatchObject({
      name: 'Куриный боул с рисом',
      description: 'Быстрый ужин с высоким белком',
      servings: 4,
      yieldLabel: '4 порции',
      prepTimeMin: 45,
      kcal: 210,
      protein: 12,
      fat: 3.2,
      carbs: 14,
      hasNutrition: true,
    });
    expect(draft.ingredients).toHaveLength(4);
    expect(draft.ingredients[0]).toMatchObject({ qty: 200, unit: 'g', name: 'курицы' });
    expect(draft.ingredients[2]).toMatchObject({ qty: 2, unit: 'pcs', name: 'яйца' });
    expect(draft.ingredients[3]).toMatchObject({ qty: 1, unit: 'tbsp' });
    expect(draft.ingredientLines).toEqual(['курицы 200 г', 'риса 150 г', 'яйца 120 г', 'соевый соус 15 г']);
    expect(draft.instructions).toEqual(['Отварить рис.', 'Обжарить курицу.']);
    expect(draft.tags).toEqual(['Ужин', 'Высокий белок', 'Азиатская']);
    expect(draft.image).toHaveLength(2);
  });

  it('КБЖУ на всё блюдо делится на число порций; yield можно переопределить', () => {
    const totalSchema = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Суп на кастрюлю',
      recipeIngredient: ['1 л воды'],
      recipeYield: 4,
      nutrition: { calories: '840 kcal', proteinContent: '48 g', fatContent: '24 g', carbohydrateContent: '80 g' },
    }).recipe!;

    expect(buildRecipeDraftFromSchema(totalSchema)).toMatchObject({
      servings: 4,
      kcal: 840,
      protein: 48,
      fat: 24,
      carbs: 80,
    });
    expect(buildRecipeDraftFromSchema(totalSchema, undefined, 'total')).toMatchObject({
      servings: 4,
      kcal: 210,
      protein: 12,
      fat: 6,
      carbs: 20,
    });
    expect(buildRecipeDraftFromSchema(totalSchema, 2, 'total')).toMatchObject({
      servings: 2,
      kcal: 420,
      protein: 24,
      fat: 12,
      carbs: 40,
    });
  });

  it('без nutrition: hasNutrition=false, КБЖУ нули (форма не получит выдуманных значений)', () => {
    const noNutrition = parseSchemaRecipe({
      '@type': 'Recipe',
      name: 'Вода',
      recipeIngredient: ['1 л воды'],
      prepTime: 'PT10M',
      cookTime: 'PT20M',
    }).recipe!;
    const draft = buildRecipeDraftFromSchema(noNutrition);
    expect(draft.hasNutrition).toBe(false);
    expect(draft.nutrition).toEqual({});
    expect(draft).toMatchObject({ kcal: 0, protein: 0, fat: 0, carbs: 0, servings: 1, prepTimeMin: 30 });
  });
});
