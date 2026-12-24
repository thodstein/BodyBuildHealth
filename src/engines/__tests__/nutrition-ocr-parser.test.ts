import { describe, it, expect } from 'vitest';
import { fillMissingMicros, findFood, normalizeOcrArtifacts, parseFatSecretText, parseMicroLine, parseMyFitnessPalText, parseNutritionScreenshot, parseNutritionText, quantityToGrams, parseVerticalNutritionTable } from '../nutrition-ocr-parser';

describe('nutrition-ocr-parser', () => {
  describe('MyFitnessPal APK screenshots', () => {
    it('parses compact US rows, portion units, localized meals and date', () => {
      const meals = parseNutritionText([
        'MyFitnessPal Food Diary',
        'Calories Goal 2,000',
        'Calories Remaining 1,850',
        'September 24, 2026',
        'Breakfast',
        'Oatmeal 1 cup 150 kcal',
        'Protein 5 g',
        'Fat 3 g',
        'Carbs 27 g',
        'Lunch',
        'Chicken Breast | 4 oz | 187 kcal',
      ].join('\n'));
      const items = meals.flatMap(meal => meal.items);
      expect(items.map(item => [item.name, item.qtyGrams, item.kcal])).toEqual([
        ['Oatmeal', 240, 63],
        ['Chicken Breast', 113, 165],
      ]);
      expect(meals[0].date).toBe('2026-09-24');
      expect(meals.map(meal => meal.mealType)).toEqual(['Завтрак', 'Обед']);
      expect(items[0]).toMatchObject({ name: 'Oatmeal', qtyGrams: 240, kcal: 63, p: 2.1, f: 1.3, c: 11.3 });
      expect(items[1].qtyGrams).toBe(113);
    });

    it('parses OCR-separated food, portion and kcal, and keeps unknown foods for review', () => {
      const meals = parseMyFitnessPalText([
        'MyFitnessPal',
        'Calories Goal 2,100',
        'Lunch',
        'Seasoned tempeh',
        '1 serving (85 g)',
        'Calories',
        '160',
        'Protein',
        '18',
        'Carbs',
        '12',
        'Fat',
        '6',
      ].join('\n'));
      const item = meals.flatMap(meal => meal.items)[0];
      expect(item).toMatchObject({ name: 'Seasoned tempeh', qtyGrams: 85, kcal: 188, p: 21.2, c: 14.1, f: 7.1 });
      expect(item.foodId).toBeUndefined();
      expect(item.confidence).toBe(0.5);
    });

    it('does not classify ordinary pasted rows as an MFP provider screen', () => {
      expect(parseMyFitnessPalText('Курица 200 г 330 ккал Б:40 Ж:10 У:0')).toEqual([]);
    });

    it('normalizes the date when MyFitnessPal shows it inline with the meal header', () => {
      const meals = parseMyFitnessPalText([
        'MyFitnessPal',
        'Breakfast September 24, 2026',
        'Chicken Breast 100 g 165 kcal',
      ].join('\n'));
      expect(meals[0]?.date).toBe('2026-09-24');
      expect(meals[0]?.items).toHaveLength(1);
    });

    it('keeps inline meal date and parses compact calories + macro columns', () => {
      const meals = parseMyFitnessPalText([
        'MyFitnessPal Food Diary',
        'Breakfast September 24, 2026',
        'Oatmeal 1 cup 150 kcal 27 3 5',
        'Calories Goal 2,000',
        'Calories Remaining 1,850',
      ].join('\n'));
      expect(meals).toHaveLength(1);
      expect(meals[0]).toMatchObject({ date: '2026-09-24', mealType: 'Завтрак' });
      expect(meals[0].items).toHaveLength(1);
      expect(meals[0].items[0]).toMatchObject({ name: 'Oatmeal', qtyGrams: 240, kcal: 63, c: 11.3, f: 1.3, p: 2.1 });
    });

    it('ignores calorie totals as food rows and rejects impossible calendar dates', () => {
      const meals = parseMyFitnessPalText([
        'MyFitnessPal',
        '09/24/2026',
        'Lunch',
        'Chicken Breast 100 g 165 kcal 0 5 31',
        'Total 165 kcal',
        'Calories Remaining 1,835',
        '02/31/2026',
      ].join('\n'));
      expect(meals).toHaveLength(1);
      expect(meals[0].date).toBe('2026-09-24');
      expect(meals[0].items).toHaveLength(1);
      expect(meals[0].items[0]).toMatchObject({ name: 'Chicken Breast', kcal: 165, p: 31, c: 0 });
    });
  });

  describe('parseFatSecretText', () => {
    it('parses basic item line', () => {
      const text = `Завтрак
Яйца 2 шт 150 ккал Б:15 Ж:10 У:2
Овсянка 100 г 350 ккал Б:12 Ж:7 У:60`;
      const meals = parseFatSecretText(text);
      expect(meals.length).toBeGreaterThanOrEqual(1);
      const items = meals.flatMap(m => m.items);
      const names = items.map(i => i.name);
      expect(names.some(n => n.includes('Яйца'))).toBe(true);
      expect(names.some(n => n.includes('Овсянка'))).toBe(true);
    });

    it('parses FatSecret screenshot rows when macro captions are missing', () => {
      const meals = parseFatSecretText('Завтрак\nChicken breast 200 g 330 kcal 40 10 0');
      const item = meals.flatMap(meal => meal.items)[0];
      expect(item).toMatchObject({ qtyGrams: 200, kcal: 165, p: 20, f: 5, c: 0 });
    });

    it('skips total lines', () => {
      const text = `Завтрак
Яйца 100 г 150 ккал
Итого: 500 ккал`;
      const meals = parseFatSecretText(text);
      const items = meals.flatMap(m => m.items);
      expect(items.every(i => i.kcal > 0)).toBe(true);
    });

    it('parses date from text', () => {
      const text = `01.02.2026
Завтрак
Яйца 100 г 150 ккал`;
      const meals = parseFatSecretText(text);
      expect(meals.length).toBeGreaterThanOrEqual(1);
      // Дата дневника — всегда ISO-ключ: раньше сюда сохранялась сырая строка
      // «01.02.2026», и запись не попадала в день 2026-02-01.
      expect(meals[0].date).toBe('2026-02-01');
    });

    it('handles empty input', () => {
      expect(parseFatSecretText('')).toEqual([]);
      expect(parseFatSecretText('   ')).toEqual([]);
    });

    it('keeps the detected portion and normalizes macros per 100 g', () => {
      const meals = parseFatSecretText('Курица 200 г 330 ккал Б:40 Ж:10 У:0');
      const item = meals[0].items[0];
      expect(item.qty).toBe('200 г');
      expect(item.kcal).toBe(165);
      expect(item.p).toBe(20);
    });

    it('converts piece portions to grams for known foods', () => {
      const meals = parseFatSecretText('Завтрак\nЯйцо 2 шт 140 ккал Б:12 Ж:10 У:1');
      const item = meals[0].items[0];
      expect(item.qtyGrams).toBe(100);
      expect(item.kcal).toBe(140);
    });

    it('keeps quantity when calories come first', () => {
      const meals = parseFatSecretText('250 ккал Курица 150 г');
      const item = meals[0].items[0];
      expect(item.qty).toBe('150 г');
      expect(item.qtyGrams).toBe(150);
      expect(item.kcal).toBeCloseTo(166.7, 0);
    });

    it('reconstructs food rows split across OCR lines', () => {
      const text = [
        'Завтрак',
        'Куриная грудка',
        '200 г',
        '330 ккал Б:40 Ж:10 У:0',
        'Рис',
        '150 г',
        '195 ккал Б:4 Ж:1 У:42',
      ].join('\n');
      const items = parseNutritionText(text).flatMap(meal => meal.items);

      expect(items).toHaveLength(2);
      expect(items.map(item => item.qtyGrams)).toEqual([200, 150]);
      expect(items.map(item => item.name)).toEqual(['Куриная грудка', 'Рис']);
      expect(items[0].kcal).toBe(165);
      expect(items[1].kcal).toBe(130);
    });

    it('parses the common FatSecret vertical food card', () => {
      const text = [
        'Завтрак',
        'Куриная грудка',
        '200 г',
        '330 ккал',
        'Белки 40 г',
        'Жиры 10 г',
        'Углеводы 0 г',
      ].join('\n');
      const item = parseNutritionText(text).flatMap(meal => meal.items)[0];

      expect(item).toMatchObject({ name: 'Куриная грудка', qtyGrams: 200, kcal: 165, p: 20, f: 5, c: 0 });
    });

    it('merges Russian and English OCR passes for one FatSecret meal', () => {
      const text = [
        'Завтрак', 'Куриная грудка', '200 г', '330 ккал', 'Белки 40 г', 'Жиры 10 г', 'Углеводы 0 г',
        'Breakfast', 'Chicken breast', '200 g', '330 kcal', 'Protein 40 g', 'Fat 10 g', 'Carbohydrates 0 g',
      ].join('\n');
      const items = parseNutritionText(text).flatMap(meal => meal.items);

      expect(items).toHaveLength(1);
      expect(items[0].foodId).toBe('chicken_breast');
      expect(items[0].p).toBe(20);
    });

    it('parses the FatSecret Android diary layout with right-aligned calories', () => {
      const text = [
        'Жиры Углев Белк РСК ккал',
        '3®: Завтрак +',
        'Калории',
        'ВорОгорз Кокосовое Масло — 180',
        'для Кулинарии ›',
        '20 г',
        '19,98 0,00 0,00 6%',
        'Гарнец Рисовая Манка 525 ‹',
        '150 г',
        '0,75 117,00 10,50 17%',
        'Стоинг Яичный Протеин 90',
        'Ваниль ›',
        'З0 г',
        '0,09 0,51 21,00 3%',
      ].join('\n');
      const items = parseNutritionText(text).flatMap(meal => meal.items);

      expect(items).toHaveLength(3);
      expect(items.map(item => item.qtyGrams)).toEqual([20, 150, 30]);
      expect(items.map(item => item.kcal)).toEqual([900, 350, 300]);
      expect(items.map(item => item.p)).toEqual([0, 7, 70]);
      expect(items.map(item => item.foodId)).toEqual(['coconut_oil', 'cereal_semolina', 'supp_egg_white_powder']);
      expect(items.map(item => item.name)).toEqual(['Кокосовое масло', 'Рисовая манка', 'Яичный протеин']);
      expect(items.every(item => (item.confidence || 0) >= 0.9)).toBe(true);
    });

    it('ignores FatSecret chrome and deduplicates a repeated screen capture', () => {
      const screen = [
        'Сегодня',
        'СВЕРНУТЬ ^',
        'Жиры Углев Белк РСК ккал',
        '3®: Завтрак +',
        'Калории',
        'ВорОгорз Кокосовое Масло — 180',
        'для Кулинарии ›',
        '20 г',
        '19,98 0,00 0,00 6%',
        'Гарнец Рисовая Манка 525 ‹',
        '150 г',
        '0,75 117,00 10,50 17%',
        'Стоинг Яичный Протеин 90',
        'Ваниль ›',
        'З0 г',
        '0,09 0,51 21,00 3%',
        'Общество Дневник Отчеты Premium',
      ].join('\n');
      const items = parseNutritionText(`${screen}\n${screen}`).flatMap(meal => meal.items);

      expect(items).toHaveLength(3);
      expect(items.every(item => !/Дневник|Premium|СВЕРНУТЬ|Общество/i.test(item.name))).toBe(true);
      expect(items.map(item => item.foodId)).toEqual(['coconut_oil', 'cereal_semolina', 'supp_egg_white_powder']);
    });

    it('does not turn FatSecret footer/navigation into food rows', () => {
      const text = [
        'Сегодня',
        'Жиры Углев Белк РСК ккал',
        'Общество Дневник Отчеты Premium',
        'Куриная грудка 200 г 330 ккал Б:40 Ж:10 У:0',
        'Копировать | Сохранить еду',
      ].join('\n');
      const items = parseNutritionText(text).flatMap(meal => meal.items);

      expect(items).toHaveLength(1);
      expect(items[0].foodId).toBe('chicken_breast');
      expect(items[0].name).not.toMatch(/Дневник|Premium|Копировать/i);
    });

    it('normalizes OCR units and rejects impossible macro columns', () => {
      const items = parseNutritionText('Завтрак\nКурица 200r 330 kcal Б:40 Ж:10 У:0').flatMap(meal => meal.items);
      expect(items[0]).toMatchObject({ qtyGrams: 200, kcal: 165, p: 20, f: 5, c: 0 });

      const impossible = parseNutritionText('Продукт 100 г 100 ккал Б:100 Ж:100 У:100').flatMap(meal => meal.items)[0];
      expect(impossible.p).toBe(0);
      expect(impossible.f).toBe(0);
      expect(impossible.c).toBe(0);
    });

    it('does not trust a fuzzy-only match for a navigation OCR fragment', () => {
      const item = parseNutritionText('для сулин на мил 20 г 100 ккал Б:1 Ж:1 У:1').flatMap(meal => meal.items)[0];
      expect(item?.confidence).toBeLessThan(0.8);
    });

    it('keeps a food and its quantity when OCR has no calories row', () => {
      const items = parseNutritionText('Обед\nОгурец\n100 г').flatMap(meal => meal.items);

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ name: 'Огурец', qtyGrams: 100 });
    });

    it('parses decimal calories with a comma', () => {
      const meals = parseFatSecretText('Курица 150 г 247,5 ккал Б:46,5 Ж:5,4 У:0');
      const item = meals[0].items[0];
      expect(item.kcal).toBe(165);
      expect(item.p).toBe(31);
    });

    it('parses semicolon-delimited exports', () => {
      const meals = parseNutritionText('Курица;200 г;330;40;10;0');
      const item = meals.flatMap(meal => meal.items)[0];
      expect(item.qtyGrams).toBe(200);
      expect(item.kcal).toBe(165);
      expect(item.p).toBe(20);
    });

    it('deduplicates the same item found by both OCR formats', () => {
      const meals = parseNutritionText('Завтрак\nКурица 200 г 330 ккал Б:40 Ж:10 У:0');
      expect(meals.flatMap(meal => meal.items)).toHaveLength(1);
    });

    it('parses micronutrients from a FatSecret-style row', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\nНатрий: 130 мг Калий: 512 мг Магний: 58 мг');
      const item = meals[0].items[0];
      expect(item.micros?.sodium_mg).toBe(130);
      expect(item.micros?.potassium_mg).toBe(512);
      expect(item.micros?.magnesium_mg).toBe(58);
    });

    it('parses compact micronutrient labels from a screenshot', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\nNa 130 mg K 512 mg Mg 58 mg Ca 22 mg');
      const item = meals[0].items[0];
      expect(item.micros?.sodium_mg).toBe(130);
      expect(item.micros?.potassium_mg).toBe(512);
      expect(item.micros?.magnesium_mg).toBe(58);
      expect(item.micros?.calcium_mg).toBe(22);
    });

    it('parses compact vitamin labels', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\nVit A 120 mcg Vit C 15 mg Vit D 2 mcg B12 0,5 mcg');
      const item = meals[0].items[0];
      expect(item.micros?.vitamin_a_mcg).toBe(120);
      expect(item.micros?.vitamin_c_mg).toBe(15);
      expect(item.micros?.vitamin_d_mcg).toBe(2);
      expect(item.micros?.vitamin_b12_mcg).toBe(0.5);
    });

    it('keeps the same food in separate meals', () => {
      const meals = parseNutritionText('Завтрак\nКурица 100 г 165 ккал\nОбед\nКурица 100 г 165 ккал');
      expect(meals).toHaveLength(2);
      expect(meals.flatMap(meal => meal.items)).toHaveLength(2);
    });

    it('parses compact micronutrient tables', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\nNa K Mg Ca\n130 512 58 22 mg');
      const items = meals.flatMap(meal => meal.items);
      expect(items).toHaveLength(1);
      expect(items[0].micros).toMatchObject({ sodium_mg: 130, potassium_mg: 512, magnesium_mg: 58, calcium_mg: 22 });
    });

    it('parses full FatSecret headers and keeps dash columns aligned', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\nSodium (mg) Potassium (mg) Magnesium (mg) Calcium (mg)\n130 — 58 22');
      const item = meals[0].items[0];
      expect(item.micros).toMatchObject({ sodium_mg: 130, magnesium_mg: 58, calcium_mg: 22 });
      expect(item.micros?.potassium_mg).toBeUndefined();
    });

    it('parses multi-column tables with parenthetical units and mixed empty cells', () => {
      const meals = parseFatSecretText('Обед\nГовядина 150 г 250 ккал\nSodium (mg) Potassium (mg) Magnesium (mcg) Calcium (mg) Iron (mg) Zinc (mg)\n110 350 22 18 2.8 4.2');
      const item = meals[0].items[0];
      expect(item.micros).toMatchObject({
        sodium_mg: 110,
        potassium_mg: 350,
        magnesium_mcg: 22,
        calcium_mg: 18,
        iron_mg: 2.8,
        zinc_mg: 4.2,
      });
    });

    it('handles dashed and empty cells in parenthetical-header tables', () => {
      const meals = parseFatSecretText('Завтрак\nЯйца 100 г 143 ккал\nSodium (mg) Potassium (mg) Magnesium (mg) Calcium (mg)\n142 — 12 50');
      const item = meals[0].items[0];
      expect(item.micros?.sodium_mg).toBe(142);
      expect(item.micros?.magnesium_mg).toBe(12);
      expect(item.micros?.calcium_mg).toBe(50);
      expect(item.micros?.potassium_mg).toBeUndefined();
    });

    it('parses compact vitamin values directly', () => {
      expect(parseMicroLine('Vit A 120 mcg Vit C 15 mg B12 0,5 mcg')).toMatchObject({ vitamin_a_mcg: 120, vitamin_c_mg: 15, vitamin_b12_mcg: 0.5 });
    });

    it('не находит микроэлементы внутри слов и не считает «mg» магнием', () => {
      // Раньше `na` без границ слова матчил «baNAna 120 ккал» → 120 мг натрия.
      expect(parseMicroLine('Банан 120 ккал').sodium_mg).toBeUndefined();
      const micros = parseMicroLine('Sodium 130 mg Potassium 300 mg');
      expect(micros).toMatchObject({ sodium_mg: 130, potassium_mg: 300 });
      expect(micros.magnesium_mg).toBeUndefined();
      // Символ Mg по-прежнему читается как магний.
      expect(parseMicroLine('Mg 20')).toMatchObject({ magnesium_mg: 20 });
    });

    it('не принимает произвольную строку за заголовок таблицы микроэлементов', () => {
      // Раньше любой текст без цифр («Завтрак») объявлялся заголовком из всех
      // 13 колонок, и следующая строка чисел уходила в натрий/калий/магний.
      const item = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал\n2,8 3,2 4,7').flatMap(meal => meal.items)[0];
      expect(item.micros?.sodium_mg).toBeUndefined();
      expect(item.micros?.potassium_mg).toBeUndefined();
    });

    it('приводит макросы из БД к калорийности строки, где есть только ккал', () => {
      // «Овсянка 100 г 350 ккал» — калории из дневника, а белки/жиры/углеводы
      // подставлялись из FOOD_DB без пересчёта (варёная овсянка 71 ккал).
      const item = parseNutritionText('Овсянка 100 г 350 ккал').flatMap(meal => meal.items)[0];
      const macroKcal = item.p * 4 + item.f * 9 + item.c * 4;
      expect(item.kcal).toBe(350);
      expect(Math.abs(macroKcal - item.kcal)).toBeLessThan(40);
    });

    it('assigns confidence scores to parsed items', () => {
      const withMacros = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал Б:40 Ж:10 У:0');
      const foodOnly = parseFatSecretText('Завтрак\nКурица 200 г');
      expect(withMacros[0].items[0].confidence!).toBeGreaterThanOrEqual(0.7);
      expect(withMacros[0].items[0].confidence!).toBeGreaterThan(foodOnly[0].items[0].confidence!);
    });

    it('fills missing micronutrients by actual portion without overwriting existing values', () => {
      const micros = fillMissingMicros('Курица', 200, { sodium_mg: 999 });
      expect(micros.sodium_mg).toBe(999);
      expect(micros.potassium_mg).toBeGreaterThan(0);
    });

    it('fills fiber from the catalog food into fiber_g for the actual portion', () => {
      const food = findFood('Овсяные хлопья');
      expect(food?.fiber).toBeGreaterThan(0);
      const micros = fillMissingMicros('Овсяные хлопья', 100);
      expect(micros.fiber_g).toBeGreaterThan(0);
      expect(micros.fiber_g).toBe(food!.fiber);
    });

    it('converts legacy saved portions to grams', () => {
      expect(quantityToGrams('2 ст. л.')).toBe(30);
      expect(quantityToGrams('1 ч. л.')).toBe(5);
      expect(quantityToGrams('2 шт', { id: 'egg_whole' } as any)).toBe(100);
    });

    it('normalizes common OCR misreadings', () => {
      const meals = parseFatSecretText('Завтрак\nKуpицa 200 г 330 ккал Б:35 Ж:7 У:0');
      expect(meals.flatMap(meal => meal.items)).toHaveLength(1);
      expect(meals[0].items[0].foodId).toBe('chicken_breast');
    });

    it('normalizes expanded homoglyph set', () => {
      const meals = parseFatSecretText('Завтрак\n0всянка 100 г 389 ккал Б:13 Ж:7 У:66');
      expect(meals.flatMap(meal => meal.items)).toHaveLength(1);
      expect(meals[0].items[0].foodId).toBe('oats');
    });

    it('parses calories with OCR-substituted zero', () => {
      const meals = parseFatSecretText('Рис 150 г 540 ккал Б:12 Ж:1 У:60');
      const item = meals[0].items[0];
      expect(item.kcal).toBeCloseTo(360, 0);
      expect(item.foodId).toBe('rice_white');
    });

    it('collapses spaced digits caused by OCR artifacts', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 3 3 0 ккал Б:4 0 Ж:1 0 У:0');
      const item = meals[0].items[0];
      expect(item.kcal).toBe(165);
      expect(item.p).toBeCloseTo(20, 0);
      expect(item.f).toBeCloseTo(5, 0);
    });

    it('does not collapse intentional digit-space-digit patterns', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 330 ккал Б:40 Ж:10 У:0');
      const item = meals[0].items[0];
      expect(item.kcal).toBe(165);
      expect(item.p).toBe(20);
      expect(item.f).toBe(5);
    });

    it('склеивает разбитое OCR число только перед единицей, а не колонки макросов', () => {
      // «3 3 0 ккал» — одно число, его надо склеить.
      expect(normalizeOcrArtifacts('Курица 3 3 0 ккал')).toBe('Курица 330 ккал');
      // «150 ккал 27 3 5» — калории и три колонки БЖУ; раньше получалось
      // «153 2735», и макросы подменялись значениями из БД.
      expect(normalizeOcrArtifacts('Oatmeal 1 cup 150 kcal 27 3 5')).toBe('Oatmeal 1 cup 150 ккал 27 3 5');
    });

    it('collapses comma-separated OCR digits with 3 groups', () => {
      const meals = parseFatSecretText('Завтрак\nКурица 200 г 3,3,0 ккал Б:40 Ж:10 У:0');
      const item = meals[0].items[0];
      expect(item.kcal).toBe(165);
      expect(item.p).toBe(20);
      expect(item.f).toBe(5);
    });
  });

  describe('parseNutritionScreenshot', () => {
    it('parses screenshot-style text', () => {
      const text = `Курица грудка 200г 330 ккал Б:35 Ж:7 У:0
Рис белый 150г 540 ккал Б:12 Ж:1 У:28
Итого за день: 870 ккал`;
      const meals = parseNutritionScreenshot(text);
      expect(meals.length).toBeGreaterThanOrEqual(1);
      const items = meals.flatMap(m => m.items);
      expect(items.length).toBeGreaterThanOrEqual(2);
    });

    it('нормализует дату скриншота в ISO-ключ дневника', () => {
      const meals = parseNutritionScreenshot([
        '14.03.2026',
        'Обед',
        'Куриная грудка 200 г · 330 ккал · Б 40 Ж 10 У 0',
      ].join('\n'));
      // Раньше в date сохранялась сырая строка «14.03.2026», и запись не
      // попадала ни в один день дневника.
      expect(meals[0].date).toBe('2026-03-14');
    });

    it('считает ккал для вертикальной таблицы без энергетической ценности', () => {
      const meals = parseNutritionScreenshot(['Белки 12', 'Жиры 6', 'Углеводы 60'].join('\n'));
      expect(meals[0].items[0]).toMatchObject({ p: 12, f: 6, c: 60, kcal: 342 });
    });

    it('creates currentMeal for unrecognized lines', () => {
      const text = `Случайная строка без формата`;
      const meals = parseNutritionScreenshot(text);
      expect(meals.length).toBeGreaterThanOrEqual(0);
    });

    it('filters out empty meals', () => {
      const text = `Завтрак
Итого: 100 ккал`;
      const meals = parseNutritionScreenshot(text);
      expect(meals.every(m => m.items.length > 0)).toBe(true);
    });

    it('recognizes a known food when only name and portion are present', () => {
      const meals = parseNutritionScreenshot('Курица 200 г');
      const item = meals[0].items[0];
      expect(item.qty).toBe('200 г');
      expect(item.kcal).toBeGreaterThan(0);
      expect(item.foodId).toBeTruthy();
    });

    it('tolerates common OCR character substitutions', () => {
      const meals = parseNutritionScreenshot('Курицa 200 г');
      expect(meals.flatMap(meal => meal.items)).toHaveLength(1);
      expect(meals[0].items[0].foodId).toBe('chicken_breast');
    });

    it('parses vertical nutrition tables as fallback when no food items found', () => {
      const text = `Белки: 30 г
Жиры: 10 г
Углеводы: 50 г
Натрий: 130 мг
Калий: 512 мг`;
      const meals = parseNutritionScreenshot(text);
      expect(meals.length).toBeGreaterThanOrEqual(1);
      const item = meals[0].items[0];
      expect(item.micros).toMatchObject({ sodium_mg: 130, potassium_mg: 512 });
      expect(item.p).toBe(30);
      expect(item.f).toBe(10);
      expect(item.c).toBe(50);
    });

    it('parses reversed vertical format (value before label)', () => {
      const text = `30 г  Белки
10 г  Жиры
50 г  Углеводы`;
      const meals = parseNutritionScreenshot(text);
      const item = meals[0].items[0];
      expect(item.p).toBe(30);
      expect(item.f).toBe(10);
      expect(item.c).toBe(50);
    });

    it('converts units in vertical tables (mcg to mg, g to mg)', () => {
      const text = `Витамин C: 150 мг
Витамин D: 20 мкг
Магний: 0.4 г`;
      const meals = parseNutritionScreenshot(text);
      const item = meals[0].items[0];
      expect(item.micros?.vitamin_c_mg).toBe(150);
      expect(item.micros?.vitamin_d_mcg).toBe(20);
      expect(item.micros?.magnesium_mg).toBeCloseTo(400, 0);
    });

    it('parses vertical nutrient table directly', () => {
      const vertical = parseVerticalNutritionTable('Белки: 30 г\nЖиры: 10 г\nУглеводы: 50 г\nНатрий: 130 мг\nКалий: 512 мг');
      expect(vertical).toMatchObject({ p: 30, f: 10, c: 50, sodium_mg: 130, potassium_mg: 512 });
    });

    it('parses vertical vitamins and minerals', () => {
      const vertical = parseVerticalNutritionTable('Витамин C: 150 мг\nВитамин D: 20 мкг\nМагний: 0.4 г');
      expect(vertical.vitamin_c_mg).toBe(150);
      expect(vertical.vitamin_d_mcg).toBe(20);
      expect(vertical.magnesium_mg).toBeCloseTo(400, 0);
    });

    it('collapses spaced digits in quantityToGrams', () => {
      expect(quantityToGrams('3 3 0 г')).toBe(330);
      expect(quantityToGrams('2 0 0 мл')).toBe(200);
    });
  });

  describe('компактные строки дневника (реальные скриншоты FatSecret/MFP)', () => {
    it('разбирает «Имя / 200 г · 330 ккал · Б 40 Ж 10 У 0» с пустыми строками', () => {
      const meals = parseNutritionText([
        'Завтрак',
        '',
        'Куриная грудка',
        '',
        '200 г - 330 ккал - Б 40 Ж10У0',
        'Рис отварной',
        '',
        '150 г- 195 ккал Б4Ж1У42',
      ].join('\n'));
      const items = meals.flatMap(meal => meal.items);
      expect(items.map(item => [item.name, item.qtyGrams, item.kcal])).toEqual([
        ['Куриная грудка', 200, 165],
        ['Рис отварной', 150, 130],
      ]);
      expect(items[0]).toMatchObject({ p: 20, f: 5, c: 0 });
    });

    it('не превращает остаток колонок «200 г - 330 ккал» в продукт', () => {
      const meals = parseNutritionText(['Завтрак', '200 г - 330 ккал - Б 40 Ж10У0'].join('\n'));
      const items = meals.flatMap(meal => meal.items);
      expect(items).toEqual([]);
    });

    it('разбирает колоночную вёрстку «200 г 330 ккал Б40 Ж10 У0»', () => {
      const meals = parseNutritionText([
        'Обед',
        'Творог 5%',
        '200 г 242 ккал Б34 Ж10 У6',
      ].join('\n'));
      const items = meals.flatMap(meal => meal.items);
      expect(items.map(item => [item.name, item.qtyGrams])).toEqual([['Творог 5%', 200]]);
      expect(items[0].kcal).toBe(121);
    });
  });

  // Репорт из АПК: «вместо 130 г рисовой манки вбивает 1 или 130 и 1 калория».
  // Причина — tesseract отдаёт цифры буквами-двойниками («1З0», «13O», «45S»),
  // а parseFloat на таком токене останавливается на первой цифре.
  describe('буквы-двойники цифр в OCR (АПК: 1З0 г → 1 г / 44500 ккал)', () => {
    const confusionCases: Array<[string, string]> = [
      ['1З0', '455'],
      ['13О', '4S5'],
      ['13O', '4S5'],
      ['l30', '455'],
      ['I30', '455'],
      ['1ЗО', '455'],
    ];

    it.each(confusionCases)('порция %s и ккал %s дают 130 г и 350 ккал/100 г', (qty, kcal) => {
      const items = parseNutritionText(`Завтрак\nРисовая манка ${qty} г ${kcal} ккал Б:9 Ж:0,6 У:101`)
        .flatMap(meal => meal.items);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ name: 'Рисовая манка', qtyGrams: 130, kcal: 350 });
      expect(items[0].foodId).toBe('cereal_semolina');
    });

    it('вертикальная карточка с «1З0 г» тоже читается как 130 г', () => {
      const items = parseNutritionText([
        'Завтрак',
        'Рисовая манка',
        '1З0 г',
        '45S ккал',
        'Белки 9 г',
        'Жиры 0,6 г',
        'Углеводы 101 г',
      ].join('\n')).flatMap(meal => meal.items);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ qtyGrams: 130, kcal: 350, p: 6.9, c: 77.7 });
    });

    it('символ «|» в разделителях не считается единицей', () => {
      const items = parseFatSecretText('Курица|200 г|330|40|10|0').flatMap(meal => meal.items);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ qtyGrams: 200, kcal: 165 });
    });

    it('не выдаёт физически невозможные «44500 ккал / 100 г»', () => {
      // Порция съехала в 1 г, ккал остались 455 — прежний код делил на 0.01.
      const items = parseNutritionText('Завтрак\nРисовая манка 1 г 455 ккал').flatMap(meal => meal.items);
      expect(items).toHaveLength(1);
      expect(items[0].kcal).toBeLessThanOrEqual(950);
      expect(items[0].p).toBeLessThanOrEqual(100);
      expect(items[0].confidence).toBeLessThanOrEqual(0.35);
    });
  });
});
