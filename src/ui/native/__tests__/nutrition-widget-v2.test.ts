import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localIsoDate } from '../../../core/local-date';
import { addDaysIso, applyWidgetQueue, collectNutrition, collectWidgetFoodCatalog } from '../widget-sync';
import { writeDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';
import { syncNutritionWidget, nutritionFoodsVersion, readFallbackSnapshot } from '../../../core/widget-bridge';
import { readDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';
import { FOOD_DB } from '../../../core/nutrition-database';
import { RU_RETAIL_FOODS } from '../../../data/ru-retail-foods';
import { addFavorite } from '../../screens/NutritionScreen_parts/diary/food-favorites';

beforeEach(() => {
  localStorage.clear();
});

describe('виджет «Питание» v2: умные чипы и каталог', () => {
  it('collectNutrition отдаёт quickGroups: обычный приём и «как вчера» с явным приёмом', () => {
    const today = localIsoDate();
    const y1 = addDaysIso(today, -1);
    const y2 = addDaysIso(today, -2);
    const breakfast = [
      { name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250 },
      { name: 'Кофе', kcal: 20, p: 1, f: 0, c: 2, qty: 200 },
    ];
    writeDiaryV2({
      [y1]: {
        meals: { Завтрак: breakfast, Обед: [{ name: 'Курица с рисом', kcal: 520, p: 45, f: 10, c: 60, qty: 350 }] },
      },
      [y2]: { meals: { Завтрак: breakfast } },
    } as any);
    const snap = collectNutrition();
    expect(snap.v).toBe(2);
    expect(snap.updatedAt).toBeGreaterThan(0);
    expect(Array.isArray(snap.quickGroups)).toBe(true);
    const usual = snap.quickGroups.filter((q) => q.group === 'usual');
    expect(usual.some((q) => q.name === 'Обычный завтрак' && q.meal === 'Завтрак')).toBe(true);
    expect(usual.every((q) => q.source === 'template')).toBe(true);
    const repeat = snap.quickGroups.filter((q) => q.group === 'repeat');
    expect(repeat.some((q) => q.name.startsWith('Как вчера') && q.meal === 'Обед')).toBe(true);
    expect(repeat.find((q) => q.meal === 'Обед')?.kcal).toBe(520);
    expect(repeat.every((q) => q.source === 'template')).toBe(true);
    // Недавние без source в дневнике не получают синтетический source.
    const recent = snap.quickGroups.filter((q) => q.group === 'recent');
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.every((q) => q.source === undefined)).toBe(true);
    // legacy quick не сломан (избранное/недавние, до 6)
    expect(snap.quick.length).toBeLessThanOrEqual(6);
  });

  it('чип «Из плана»: агрегат по приёму, группа plan и пропуск уже импортированного приёма', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_saved_nutrition_plans',
      JSON.stringify([
        {
          dayPlan: {
            meals: [
              {
                label: 'Завтрак',
                items: [
                  { name: 'Овсянка', amount: 200, kcal: 310.4, p: 11.6, f: 6.2, c: 51.4 },
                  { name: 'Банан', amount: 120, kcal: 110.4, p: 1.4, f: 0.4, c: 26.8 },
                ],
              },
              {
                label: 'Обед',
                items: [{ name: 'Курица', amount: 150, kcal: 250, p: 45, f: 5, c: 0 }],
              },
            ],
          },
        },
      ]),
    );

    const snap = collectNutrition();
    const plan = snap.quickGroups.filter((q) => q.group === 'plan');
    expect(plan.map((q) => q.name)).toEqual(expect.arrayContaining(['Из плана · Завтрак', 'Из плана · Обед']));
    expect(plan.find((q) => q.name === 'Из плана · Завтрак')).toMatchObject({
      meal: 'Завтрак',
      kcal: 421,
      p: 13,
      f: 7,
      c: 78,
      qty: 320,
      group: 'plan',
      source: 'plan',
    });
    expect(plan.find((q) => q.name === 'Из плана · Обед')).toMatchObject({
      meal: 'Обед',
      kcal: 250,
      qty: 150,
      group: 'plan',
      source: 'plan',
    });
    // Legacy quick планом не тронут.
    expect(snap.quick.some((q) => q.group === 'plan')).toBe(false);

    // Сегодня в «Обед» уже импортирован план (source: 'plan') — чип обеда пропадает,
    // «Завтрак» остаётся.
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: 'Курица', kcal: 250, p: 45, f: 5, c: 0, qty: 150, source: 'plan' }],
        },
      },
    } as any);
    const afterLunch = collectNutrition().quickGroups.filter((q) => q.group === 'plan');
    expect(afterLunch.map((q) => q.name)).toContain('Из плана · Завтрак');
    expect(afterLunch.map((q) => q.name)).not.toContain('Из плана · Обед');

    // Запись с именем «Из плана · …» в приёме — тоже признак, что план уже внесён.
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Из плана · Завтрак', kcal: 421, p: 13, f: 7, c: 78, qty: 320 }],
          Обед: [{ name: 'Курица', kcal: 250, p: 45, f: 5, c: 0, qty: 150, source: 'plan' }],
        },
      },
    } as any);
    const afterNamed = collectNutrition().quickGroups.filter((q) => q.group === 'plan');
    expect(afterNamed).toHaveLength(0);
  });

  it('провенанс умных чипов: favorite и recent несут реальный source, без синтетики', () => {
    const today = localIsoDate();
    addFavorite({
      id: 'off:fav-provenance',
      name: 'Творог из избранного',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
      source: 'label_photo',
    });
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            { name: 'Суперфуд', kcal: 200, p: 10, f: 5, c: 20, qty: 100, source: 'card_text' },
            { name: 'Домашнее блюдо', kcal: 300, p: 15, f: 10, c: 30, qty: 100 },
          ],
        },
      },
    } as any);
    const groups = collectNutrition().quickGroups;
    const favChip = groups.find((q) => q.group === 'favorite' && q.foodId === 'off:fav-provenance');
    expect(favChip).toMatchObject({ source: 'label_photo' });
    const recentWithSource = groups.find((q) => q.group === 'recent' && q.name === 'Суперфуд');
    expect(recentWithSource).toMatchObject({ source: 'card_text' });
    const recentNoSource = groups.find((q) => q.group === 'recent' && q.name === 'Домашнее блюдо');
    expect(recentNoSource).toBeTruthy();
    expect(recentNoSource).not.toHaveProperty('source');
  });

  it('каталог: набор приёма приводится к КБЖУ на 100 г с весом набора', () => {
    localStorage.setItem(
      'he_meal_presets',
      JSON.stringify([
        {
          name: 'Завтрак (набор)',
          items: [
            // КБЖУ позиций набора — на 100 г; вес позиции умножает их на qty/100.
            { name: 'Овсянка', kcal: 350, p: 12, f: 6, c: 60, qty: 200, foodId: 'oats' },
            { name: 'Банан', kcal: 90, p: 1, f: 0, c: 23, qty: 100 },
          ],
        },
        {
          name: 'Перекус',
          items: [{ name: 'Яблоко', kcal: 52, p: 1, f: 0, c: 14, qty: 0 }],
        },
        { name: 'Пустой набор', items: [] },
        { name: 'Нулевой', items: [{ name: 'Вода', kcal: 0, p: 0, f: 0, c: 0, qty: 200 }] },
      ]),
    );

    const catalog = collectWidgetFoodCatalog();
    const breakfast = catalog.find((f) => f.name === 'Завтрак (набор)');
    // Вес 300 г; итог 790 ккал / 25 б / 12 ж / 143 у → на 100 г: 263 / 8 / 4 / 48.
    expect(breakfast).toMatchObject({
      id: 'preset:Завтрак (набор)',
      kcal: 263,
      p: 8,
      f: 4,
      c: 48,
      portionG: 300,
      servingLabel: 'набор · 300 г',
      aliases: ['Завтрак (набор)'],
      category: 'other',
      source: 'preset',
    });
    // Позиция без qty считается порцией 100 г.
    expect(catalog.find((f) => f.name === 'Перекус')).toMatchObject({
      kcal: 52,
      p: 1,
      f: 0,
      c: 14,
      portionG: 100,
      servingLabel: 'набор · 100 г',
      source: 'preset',
    });
    expect(catalog.some((f) => f.name === 'Пустой набор' || f.name === 'Нулевой')).toBe(false);
  });

  it('каталог: строковый qty в наборе («250 г», «100,5») разбирается, а не падает до 100 г', () => {
    localStorage.setItem(
      'he_meal_presets',
      JSON.stringify([
        {
          name: 'Старый набор',
          items: [
            // legacy-формат дневника: qty строкой с единицами и запятой.
            { name: 'Овсянка', kcal: 350, p: 12, f: 6, c: 60, qty: '250 г' },
            { name: 'Йогурт', kcal: 100, p: 5, f: 3, c: 10, qty: '100,5 г' },
            // Неразобранный qty → прежняя порция 100 г.
            { name: 'Мёд', kcal: 300, p: 0, f: 0, c: 80, qty: 'нет' },
          ],
        },
      ]),
    );
    const catalog = collectWidgetFoodCatalog();
    const preset = catalog.find((f) => f.name === 'Старый набор');
    // Вес 250 + 100.5 + 100 = 450.5 г; итог 1275.5 ккал / 35.025 б / 18.015 ж / 240.05 у
    // → на 100 г: 283 / 8 / 4 / 53, порция 451 г.
    expect(preset).toMatchObject({
      id: 'preset:Старый набор',
      kcal: 283,
      p: 8,
      f: 4,
      c: 53,
      portionG: 451,
      servingLabel: 'набор · 450.5 г',
      source: 'preset',
    });
  });

  it('каталог: рецепт попадает только с весами ingredientRows, КБЖУ пересчитано на 100 г', () => {
    localStorage.setItem(
      'he_recipes',
      JSON.stringify([
        {
          id: 'r-curry',
          name: 'Курица с рисом',
          ingredients: ['Курица 150 г', 'Рис 150 г'],
          // Итоги записи не используем: считаем по строкам ингредиентов.
          kcal: 999,
          protein: 99,
          fat: 99,
          carbs: 99,
          tags: ['ужин', 'Рис'],
          ingredientRows: [
            { name: 'Курица', qty: 150, kcal: 250, p: 45, f: 5, c: 0 },
            { name: 'Рис', qty: 150, kcal: 200, p: 4, f: 1, c: 42 },
          ],
        },
        {
          // Старый рецепт без ingredientRows: веса неизвестны — не выдумываем 100 г.
          id: 'r-lines',
          name: 'Без весов',
          ingredients: ['Курица 200 г', 'Рис 100 г'],
          kcal: 500,
          p: 50,
          f: 10,
          c: 60,
        },
      ]),
    );

    const catalog = collectWidgetFoodCatalog();
    const recipe = catalog.find((f) => f.name === 'Курица с рисом');
    // Вес 300 г; итог 450 ккал / 49 б / 6 ж / 42 у → на 100 г: 150 / 16 / 2 / 14.
    expect(recipe).toMatchObject({
      id: 'recipe:r-curry',
      kcal: 150,
      p: 16,
      f: 2,
      c: 14,
      portionG: 300,
      servingLabel: '1 порция · 300 г',
      category: 'other',
      source: 'recipe',
    });
    expect(recipe?.aliases).toEqual(expect.arrayContaining(['Курица с рисом', 'ужин', 'Рис']));
    expect(catalog.some((f) => f.name === 'Без весов')).toBe(false);
    expect(catalog.filter((f) => f.source === 'recipe')).toHaveLength(1);
  });

  it('каталог: избранное хранит настоящий source и kind «favorite», без синтетики', () => {
    addFavorite({
      id: 'off:fav-catalog',
      name: 'Творог из избранного (каталог)',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
      source: 'label_photo',
    });
    addFavorite({
      id: 'off:fav-catalog-infer',
      name: 'Йогурт из избранного без source',
      kcal: 60,
      protein: 5,
      fat: 3,
      carbs: 4,
    });
    addFavorite({
      id: 'fav-no-prefix',
      name: 'Избранное без источника',
      kcal: 100,
      protein: 10,
      fat: 5,
      carbs: 5,
    });
    const catalog = collectWidgetFoodCatalog();
    expect(catalog.find((f) => f.name === 'Творог из избранного (каталог)')).toMatchObject({
      source: 'label_photo',
      kind: 'favorite',
    });
    expect(catalog.find((f) => f.name === 'Йогурт из избранного без source')).toMatchObject({
      source: 'off',
      kind: 'favorite',
    });
    const noSource = catalog.find((f) => f.name === 'Избранное без источника');
    expect(noSource).toMatchObject({ kind: 'favorite' });
    expect(noSource).not.toHaveProperty('source');
    expect(catalog.some((f) => f.source === 'favorite' || f.source === 'recent')).toBe(false);
  });

  it('каталог: недавний FOOD_DB остаётся source «db» без kind, а недавнее блюдо вне каталогов — реальный source и kind «recent»', () => {
    const today = localIsoDate();
    const chicken = FOOD_DB.find((f) => f.id === 'chicken_breast')!;
    expect(chicken).toBeTruthy();
    // Недавний продукт, уже существующий в FOOD_DB, не меняет каталог и его
    // версию: иначе каждая запись дневника пересылала бы виджету весь каталог.
    const baseCatalog = collectWidgetFoodCatalog();
    const baseVersion = nutritionFoodsVersion(baseCatalog);
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: chicken.name, foodId: chicken.id, kcal: 165, p: 31, f: 3.6, c: 0, qty: 150 }],
        },
      },
    } as any);
    const afterDbRecent = collectWidgetFoodCatalog();
    expect(nutritionFoodsVersion(afterDbRecent)).toBe(baseVersion);
    const dbRecentItem = afterDbRecent.find((f) => f.id === chicken.id);
    expect(dbRecentItem?.source).toBe('db');
    expect(dbRecentItem).not.toHaveProperty('kind');

    // Legacy-запись без foodId с тем же именем не дублирует продукт каталога
    // и не меняет версию.
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: chicken.name, kcal: 165, p: 31, f: 3.6, c: 0, qty: 150 }],
        },
      },
    } as any);
    const afterLegacyName = collectWidgetFoodCatalog();
    expect(nutritionFoodsVersion(afterLegacyName)).toBe(baseVersion);
    const normalizeName = (v: string) => v.trim().toLowerCase().replace(/ё/g, 'е');
    expect(afterLegacyName.filter((f) => normalizeName(f.name) === normalizeName(chicken.name))).toHaveLength(1);
    expect(afterLegacyName.some((f) => f.source === 'favorite' || f.source === 'recent')).toBe(false);

    // Недавнее блюдо вне каталогов сохраняет настоящий source записи (не
    // синтетический 'recent') и получает kind: 'recent' для буста поиска.
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            { name: chicken.name, foodId: chicken.id, kcal: 165, p: 31, f: 3.6, c: 0, qty: 150 },
            { name: 'Домашний суп', kcal: 250, p: 10, f: 5, c: 30, qty: 250, source: 'manual' },
            { name: 'Домашняя каша', kcal: 180, p: 6, f: 4, c: 30, qty: 100 },
          ],
        },
      },
    } as any);
    const catalog = collectWidgetFoodCatalog();
    const dbItem = catalog.find((f) => f.id === chicken.id);
    expect(dbItem?.source).toBe('db');
    expect(dbItem).not.toHaveProperty('kind');
    expect(catalog.some((f) => f.id === chicken.id && f.source === 'recent')).toBe(false);
    const recentOnly = catalog.find((f) => f.name === 'Домашний суп');
    expect(recentOnly).toMatchObject({ source: 'manual', kind: 'recent', kcal: 100, p: 4, f: 2, c: 12 });
    // Без source в дневнике синтетику не подставляем: поля source нет, kind остаётся.
    const recentNoSource = catalog.find((f) => f.name === 'Домашняя каша');
    expect(recentNoSource).toMatchObject({ kind: 'recent', kcal: 180, p: 6, f: 4, c: 30 });
    expect(recentNoSource).not.toHaveProperty('source');
    expect(catalog.some((f) => f.source === 'favorite' || f.source === 'recent')).toBe(false);
    // Недавние идут после каталогов: FOOD_DB-продукт уже занял своё место раньше.
    expect(catalog.indexOf(recentOnly!)).toBeGreaterThan(catalog.indexOf(dbItem!));
    expect(nutritionFoodsVersion(catalog)).not.toBe(baseVersion);
  });

  it('очередь виджета: foodId из сетей/клетчатки/своих/пресетов сохраняет source и микро', () => {
    const today = localIsoDate();
    const retail = RU_RETAIL_FOODS.find((f) => f.id === 'ru_nemoloko_oat_32')!;
    expect(retail).toBeTruthy();
    const custom = {
      id: 'custom:my-cottage',
      name: 'Мой творог',
      kcal: 100,
      protein: 18,
      fat: 2,
      carbs: 2,
      fiber: 3,
      category: 'dairy',
      servingSize: '200 г',
    };
    localStorage.setItem('custom_foods_v1', JSON.stringify([custom]));
    const ts = Date.now();
    const res = applyWidgetQueue([
      {
        type: 'food',
        name: retail.name,
        kcal: 50,
        p: 1,
        f: 0,
        c: 8,
        qty: 200,
        meal: 'breakfast',
        foodId: retail.id,
        ts: ts + 1,
      },
      {
        type: 'food',
        name: 'Псиллиум',
        kcal: 38,
        p: 0,
        f: 0,
        c: 10,
        qty: 10,
        meal: 'breakfast',
        foodId: 'psyllium_husk_powder',
        ts: ts + 2,
      },
      {
        type: 'food',
        name: custom.name,
        kcal: 200,
        p: 36,
        f: 4,
        c: 4,
        qty: 200,
        meal: 'lunch',
        foodId: custom.id,
        ts: ts + 3,
      },
      {
        type: 'food',
        name: 'Набор из виджета',
        kcal: 263,
        p: 8,
        f: 4,
        c: 48,
        qty: 100,
        meal: 'lunch',
        foodId: 'preset:Завтрак (набор)',
        ts: ts + 4,
      },
      {
        type: 'food',
        name: 'Рецепт из виджета',
        kcal: 150,
        p: 16,
        f: 2,
        c: 14,
        qty: 100,
        meal: 'dinner',
        foodId: 'recipe:r-curry',
        ts: ts + 5,
      },
      {
        // Явный source из очереди важнее источника каталога.
        type: 'food',
        name: retail.name,
        kcal: 50,
        p: 1,
        f: 0,
        c: 8,
        qty: 100,
        meal: 'dinner',
        foodId: retail.id,
        source: 'card_text',
        ts: ts + 6,
      },
    ]);
    expect(res.foods).toBe(6);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary[today].meals['Завтрак'][0]).toMatchObject({
      foodId: retail.id,
      source: 'ru_retail',
      micros: { fiber_g: 1 },
    });
    expect(diary[today].meals['Завтрак'][1]).toMatchObject({
      foodId: 'psyllium_husk_powder',
      source: 'ru_fiber',
      micros: { Fe: 1.8, fiber_g: 7.5 },
    });
    expect(diary[today].meals['Обед'][0]).toMatchObject({
      foodId: custom.id,
      source: 'custom',
      micros: { fiber_g: 6 },
    });
    expect(diary[today].meals['Обед'][1]).toMatchObject({
      foodId: 'preset:Завтрак (набор)',
      source: 'preset',
    });
    expect(diary[today].meals['Ужин'][0]).toMatchObject({ foodId: 'recipe:r-curry', source: 'recipe' });
    expect(diary[today].meals['Ужин'][1]).toMatchObject({ foodId: retail.id, source: 'card_text' });
  });

  it('очередь виджета: избранный продукт вне каталогов (off:) сохраняет source, микро и клетчатку', () => {
    const today = localIsoDate();
    addFavorite({
      id: 'off:fav-cottage',
      name: 'Творог OFF 5%',
      kcal: 121,
      protein: 16,
      fat: 5,
      carbs: 3,
      fiber: 5,
      micros: { Ca: 120 },
      source: 'off',
    });
    // Без source источник тоже выводится из префикса off:.
    addFavorite({
      id: 'off:fav-no-source',
      name: 'Йогурт OFF',
      kcal: 60,
      protein: 5,
      fat: 3,
      carbs: 4,
      fiber: 3,
      micros: { Fe: 2 },
    });
    const ts = Date.now();
    const res = applyWidgetQueue([
      {
        type: 'food',
        name: 'Творог OFF 5%',
        kcal: 242,
        p: 32,
        f: 10,
        c: 6,
        qty: 200,
        meal: 'breakfast',
        foodId: 'off:fav-cottage',
        ts: ts + 1,
      },
      {
        type: 'food',
        name: 'Йогурт OFF',
        kcal: 60,
        p: 5,
        f: 3,
        c: 4,
        qty: 100,
        meal: 'breakfast',
        foodId: 'off:fav-no-source',
        ts: ts + 2,
      },
    ]);
    expect(res.foods).toBe(2);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary[today].meals['Завтрак'][0]).toMatchObject({
      foodId: 'off:fav-cottage',
      source: 'off',
      micros: { Ca: 240, fiber_g: 10 },
    });
    expect(diary[today].meals['Завтрак'][1]).toMatchObject({
      foodId: 'off:fav-no-source',
      source: 'off',
      micros: { Fe: 2, fiber_g: 3 },
    });
  });

  it('очередь виджета: недавняя запись вне каталогов (off:) отдаёт source, микро и клетчатку на 100 г', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            {
              name: 'Недавний продукт',
              foodId: 'off:recent-1',
              qty: 200,
              kcal: 400,
              p: 20,
              f: 10,
              c: 40,
              source: 'off',
              micros: { Ca: 240, fiber_g: 4 },
            },
          ],
        },
      },
    } as any);
    const res = applyWidgetQueue([
      {
        type: 'food',
        name: 'Недавний продукт',
        kcal: 200,
        p: 10,
        f: 5,
        c: 20,
        qty: 100,
        meal: 'dinner',
        foodId: 'off:recent-1',
        ts: Date.now() + 1,
      },
    ]);
    expect(res.foods).toBe(1);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary[today].meals['Ужин'][0]).toMatchObject({
      foodId: 'off:recent-1',
      source: 'off',
      micros: { Ca: 120, fiber_g: 2 },
    });
  });

  it('очередь виджета: группа чипа даёт source, если его не прислали; явный source важнее', () => {
    const today = localIsoDate();
    const ts = Date.now();
    const res = applyWidgetQueue([
      {
        type: 'food',
        name: 'Завтрак из плана',
        kcal: 421,
        p: 13,
        f: 7,
        c: 78,
        qty: 320,
        meal: 'breakfast',
        group: 'plan',
        ts: ts + 1,
      },
      {
        type: 'food',
        name: 'Обычный завтрак',
        kcal: 320,
        p: 13,
        f: 6,
        c: 52,
        qty: 250,
        meal: 'breakfast',
        group: 'usual',
        ts: ts + 2,
      },
      {
        type: 'food',
        name: 'Как вчера · Обед',
        kcal: 520,
        p: 45,
        f: 10,
        c: 60,
        qty: 350,
        meal: 'lunch',
        group: 'repeat',
        ts: ts + 3,
      },
      {
        type: 'food',
        name: 'Явный источник',
        kcal: 100,
        p: 1,
        f: 1,
        c: 1,
        qty: 100,
        meal: 'lunch',
        group: 'plan',
        source: 'card_text',
        ts: ts + 4,
      },
    ]);
    expect(res.foods).toBe(4);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    const breakfast = diary[today].meals['Завтрак'];
    expect(breakfast.find((i) => i.name === 'Завтрак из плана')).toMatchObject({ source: 'plan' });
    expect(breakfast.find((i) => i.name === 'Обычный завтрак')).toMatchObject({ source: 'template' });
    const lunch = diary[today].meals['Обед'];
    expect(lunch.find((i) => i.name === 'Как вчера · Обед')).toMatchObject({ source: 'template' });
    expect(lunch.find((i) => i.name === 'Явный источник')).toMatchObject({ source: 'card_text' });
  });

  it('syncNutritionWidget клампит quickGroups до 12 и сохраняет v/updatedAt', async () => {
    const result = await syncNutritionWidget({
      kcal: 100,
      targetKcal: 2000,
      protein: 10,
      fat: 5,
      carbs: 20,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 0,
      waterTargetMl: 2000,
      quick: [{ name: 'Чип', kcal: 100, p: 1, f: 1, c: 1 }],
      quickGroups: [
        ...Array.from({ length: 15 }, (_, i) => ({
          name: `Обычный приём ${i}`,
          kcal: 100,
          p: 1,
          f: 1,
          c: 1,
          group: 'usual' as const,
          meal: 'Завтрак',
        })),
        { name: '  ', kcal: 0, p: 0, f: 0, c: 0, group: 'repeat' as const },
      ],
    });
    expect(result).toBe(false);
    const snap = readFallbackSnapshot('nutrition') as any;
    expect(snap.v).toBe(2);
    expect(typeof snap.updatedAt).toBe('number');
    expect(snap.quickGroups).toHaveLength(12);
    expect(snap.quickGroups.every((q: any) => q.name.trim().length > 0)).toBe(true);
    expect(snap.quickGroups[0].meal).toBe('Завтрак');
  });

  it('единый каталог виджета включает RU_RETAIL (ВкусВилл/Bombbar), свои продукты и FOOD_DB', () => {
    localStorage.setItem(
      'custom_foods_v1',
      JSON.stringify([
        {
          id: 'custom:my-cottage',
          name: 'Мой творог',
          kcal: 100,
          protein: 18,
          fat: 2,
          carbs: 2,
          fiber: 0,
          category: 'dairy',
          servingSize: '200 г',
        },
      ]),
    );
    const catalog = collectWidgetFoodCatalog();
    expect(catalog.some((f) => f.name === 'Мой творог' && f.portionG === 200 && f.source === 'custom')).toBe(true);
    expect(catalog.some((f) => /Bombbar/i.test(f.name) && f.brand)).toBe(true);
    expect(catalog.some((f) => /ВкусВилл/i.test(f.name) && f.source === 'ru_retail')).toBe(true);
    expect(catalog.some((f) => f.source === 'db')).toBe(true);
    expect(catalog.every((f) => f.name.length <= 64 && f.kcal >= 0 && f.kcal <= 900)).toBe(true);
    // Версия каталога меняется при изменении состава/бренда.
    const v1 = nutritionFoodsVersion(catalog);
    const v2 = nutritionFoodsVersion([...catalog, { name: 'Новый продукт', kcal: 1, p: 0, f: 0, c: 0 }]);
    expect(v2).not.toBe(v1);
    expect(v1.startsWith('v3|')).toBe(true);
  });

  it('nutritionFoodsVersion меняется при правке макросов/алиасов/порции/источника', () => {
    const base = [
      {
        id: 'f1',
        name: 'Творог',
        kcal: 100,
        p: 16,
        f: 5,
        c: 3,
        aliases: ['творог'],
        portionG: 100,
        servingLabel: '100 г',
        category: 'dairy',
        source: 'db',
      },
    ];
    const v0 = nutritionFoodsVersion(base);
    const variants = [
      { ...base[0], kcal: 101 },
      { ...base[0], p: 17 },
      { ...base[0], f: 6 },
      { ...base[0], c: 4 },
      { ...base[0], aliases: ['творог', 'творожок'] },
      { ...base[0], portionG: 200 },
      { ...base[0], servingLabel: '200 г' },
      { ...base[0], category: 'protein' },
      { ...base[0], source: 'custom' },
    ];
    for (const item of variants) {
      expect(nutritionFoodsVersion([item])).not.toBe(v0);
    }
  });

  it('syncAllWidgets передаёт quickGroups в нативный syncNutrition', async () => {
    const today = localIsoDate();
    const y1 = addDaysIso(today, -1);
    const y2 = addDaysIso(today, -2);
    const breakfast = [{ name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250 }];
    writeDiaryV2({
      [y1]: { meals: { Завтрак: breakfast } },
      [y2]: { meals: { Завтрак: breakfast } },
    } as any);

    const syncNutrition = vi.fn(async () => ({ ok: true }));
    vi.resetModules();
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
      registerPlugin: () => ({
        drainQueue: async () => ({ items: '[]', count: 0 }),
        drainWorkoutQueue: async () => ({ items: '[]', count: 0 }),
        ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
        syncTraining: async () => ({ ok: true }),
        syncWorkout: async () => ({ ok: true }),
        syncCompliance: async () => ({ ok: true }),
        syncNutrition,
        syncNutritionFoods: async () => ({ ok: true }),
        syncCalendar: async () => ({ ok: true }),
        syncNotes: async () => ({ ok: true }),
      }),
    }));
    try {
      const { syncAllWidgets } = await import('../widget-sync');
      const res = await syncAllWidgets();
      expect(res.nutritionOk).toBe(true);
      expect(syncNutrition).toHaveBeenCalledTimes(1);
      const payload = syncNutrition.mock.calls[0][0] as any;
      expect(Array.isArray(payload.quickGroups)).toBe(true);
      expect(payload.quickGroups.some((q: any) => q.group === 'usual' && q.name === 'Обычный завтрак')).toBe(true);
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.resetModules();
    }
  });
});
