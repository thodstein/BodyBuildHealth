/**
 * openfoodfacts.passport.test.ts — «паспорт качества» OFF (Nutri-Score, NOVA,
 * nutrient_levels, аллергены/следы/метки, состав) и поля запроса v2-продукта.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { normalizeProduct, offPassport, searchByBarcode } from '../openfoodfacts.engine';

// db-мок объявлен через vi.hoisted, иначе фабрика vi.mock всплывает
// выше инициализации переменных.
const dbMock = vi.hoisted(() => ({
  getAll: vi.fn(async () => [] as any[]),
  get: vi.fn(async () => undefined as any),
  put: vi.fn(async () => undefined),
  delete: vi.fn(async () => undefined),
}));
vi.mock('../../core/db', () => ({ db: dbMock }));

const originalFetch = globalThis.fetch;

function jsonOk(data: any, status = 200) {
  return { ok: true, status, json: async () => data } as any;
}

const basePayload = (extra: Record<string, unknown> = {}) => ({
  code: '4600680251387',
  product_name_ru: 'Продукт',
  nutriments: { 'energy-kcal_100g': 120, proteins_100g: 5, fat_100g: 3, carbohydrates_100g: 18 },
  ...extra,
});

describe('OFF паспорт: normalizeProduct', () => {
  it('nutriscore_grade: b / B / " b " → b', () => {
    expect(normalizeProduct(basePayload({ nutriscore_grade: 'b' }))!.nutriscoreGrade).toBe('b');
    expect(normalizeProduct(basePayload({ nutriscore_grade: 'B' }))!.nutriscoreGrade).toBe('b');
    expect(normalizeProduct(basePayload({ nutriscore_grade: ' b ' }))!.nutriscoreGrade).toBe('b');
  });

  it('nutriscore_grade: unknown / пусто / отсутствие → поле не задано', () => {
    const payloads = [
      basePayload({ nutriscore_grade: 'unknown' }),
      basePayload({ nutriscore_grade: '' }),
      basePayload(),
    ];
    for (const payload of payloads) {
      const product = normalizeProduct(payload)!;
      expect(product.nutriscoreGrade).toBeUndefined();
      expect('nutriscoreGrade' in product).toBe(false);
    }
  });

  it('nova_group: 4 / "3" → 4 / 3; 5 / 0 / "x" → не задано', () => {
    expect(normalizeProduct(basePayload({ nova_group: 4 }))!.novaGroup).toBe(4);
    expect(normalizeProduct(basePayload({ nova_group: '3' }))!.novaGroup).toBe(3);
    for (const nova of [5, 0, 'x', '5', null]) {
      const product = normalizeProduct(basePayload({ nova_group: nova }))!;
      expect(product.novaGroup).toBeUndefined();
      expect('novaGroup' in product).toBe(false);
    }
  });

  it('nutrient_levels: saturated-fat → saturatedFat, мусор отброшен, пустой объект → не задано', () => {
    const product = normalizeProduct(
      basePayload({
        nutrient_levels: { fat: 'low', 'saturated-fat': 'high', sugars: 'medium', salt: 'bogus' },
      }),
    )!;
    expect(product.nutrientLevels).toEqual({ fat: 'low', saturatedFat: 'high', sugars: 'medium' });
    expect(product.nutrientLevels).not.toHaveProperty('salt');

    const empty = normalizeProduct(basePayload({ nutrient_levels: {} }))!;
    expect('nutrientLevels' in empty).toBe(false);

    const garbage = normalizeProduct(
      basePayload({ nutrient_levels: { fat: 'extreme', 'saturated-fat': [], sugars: null, salt: 4 } }),
    )!;
    expect('nutrientLevels' in garbage).toBe(false);
  });

  it('nutrient_levels: живой OFF отдаёт moderate → нормализуется в medium (не теряется)', () => {
    // world.openfoodfacts.org реально отдаёт "moderate" (проверено 30.12.2026, напр. 4600680251387).
    const product = normalizeProduct(
      basePayload({
        nutrient_levels: { fat: 'moderate', 'saturated-fat': 'low', sugars: 'high', salt: 'MODERATE' },
      }),
    )!;
    expect(product.nutrientLevels).toEqual({ fat: 'medium', saturatedFat: 'low', sugars: 'high', salt: 'medium' });
    const passport = offPassport(product);
    expect(passport.nutrientLevels).toEqual({
      fat: 'medium',
      saturatedFat: 'low',
      sugars: 'high',
      salt: 'medium',
    });
  });

  it('allergens: строка en:milk,en:gluten,fr:lait → без префиксов, дедуп; массив тоже поддержан', () => {
    const product = normalizeProduct(basePayload({ allergens: 'en:milk,en:gluten,fr:lait,en:Milk, , en:milk' }))!;
    expect(product.allergens).toEqual(['milk', 'gluten', 'lait']);

    const fromArray = normalizeProduct(basePayload({ allergens: ['en:milk', 'fr:lait,en:gluten', 'en:milk'] }))!;
    expect(fromArray.allergens).toEqual(['milk', 'lait', 'gluten']);

    // Дедуп регистронезависимый, но первое написание сохраняется.
    expect(normalizeProduct(basePayload({ allergens: 'en:Milk,en:milk' }))!.allergens).toEqual(['Milk']);
  });

  it('traces и labels парсятся как allergens; пустые не задаются', () => {
    const product = normalizeProduct(basePayload({ traces: 'en:nuts,en:milk', labels: ['en:organic', 'fr:bio'] }))!;
    expect(product.traces).toEqual(['nuts', 'milk']);
    expect(product.labels).toEqual(['organic', 'bio']);

    const bare = normalizeProduct(basePayload())!;
    expect('allergens' in bare).toBe(false);
    expect('traces' in bare).toBe(false);
    expect('labels' in bare).toBe(false);
  });

  it('allergens ограничены 12 элементами', () => {
    const many = Array.from({ length: 20 }, (_, i) => `en:tag${i}`).join(',');
    const product = normalizeProduct(basePayload({ allergens: many }))!;
    expect(product.allergens).toHaveLength(12);
    expect(product.allergens?.[0]).toBe('tag0');
    expect(product.allergens?.[11]).toBe('tag11');
  });

  it('ingredients_text: пробелы схлопываются, >600 обрезается, пустое → не задано', () => {
    const text = normalizeProduct(basePayload({ ingredients_text: '  Сахар,   соль,\n вода  ' }))!.ingredientsText;
    expect(text).toBe('Сахар, соль, вода');

    const longText = 'а'.repeat(700);
    const truncated = normalizeProduct(basePayload({ ingredients_text: longText }))!.ingredientsText!;
    expect(truncated).toHaveLength(600);
    expect(longText.startsWith(truncated)).toBe(true);

    for (const empty of ['', '   ', undefined]) {
      const product = normalizeProduct(basePayload({ ingredients_text: empty }))!;
      expect(product.ingredientsText).toBeUndefined();
      expect('ingredientsText' in product).toBe(false);
    }
  });

  it('ingredients_analysis_tags: строка/массив → теги без en:; пустое не задано', () => {
    const fromString = normalizeProduct(
      basePayload({ ingredients_analysis_tags: 'en:vegan,en:vegetarian,en:palm-oil-free,en:vegan' }),
    )!;
    expect(fromString.ingredientsAnalysisTags).toEqual(['vegan', 'vegetarian', 'palm-oil-free']);

    const fromArray = normalizeProduct(
      basePayload({ ingredients_analysis_tags: ['en:non-vegan', 'en:non-vegetarian,en:palm-oil'] }),
    )!;
    expect(fromArray.ingredientsAnalysisTags).toEqual(['non-vegan', 'non-vegetarian', 'palm-oil']);

    const bare = normalizeProduct(basePayload({ ingredients_analysis_tags: '' }))!;
    expect('ingredientsAnalysisTags' in bare).toBe(false);
  });

  it('additives_tags / additives_n: строка/массив/число и мусор', () => {
    const product = normalizeProduct(
      basePayload({
        additives_tags: 'en:e330,en:e322,en:e330',
        additives_n: '2',
        ecoscore_grade: 'B',
      }),
    )!;
    expect(product.additivesTags).toEqual(['e330', 'e322']);
    expect(product.additivesN).toBe(2);
    expect(product.ecoscoreGrade).toBe('b');

    const fromArray = normalizeProduct(
      basePayload({ additives_tags: ['en:e100', 'en:e200,en:e100'], additives_n: 0, ecoscore_grade: ' a ' }),
    )!;
    expect(fromArray.additivesTags).toEqual(['e100', 'e200']);
    expect(fromArray.additivesN).toBe(0);
    expect(fromArray.ecoscoreGrade).toBe('a');

    const garbage = normalizeProduct(
      basePayload({ additives_tags: 42, additives_n: 'много', ecoscore_grade: 'unknown' }),
    )!;
    expect('additivesTags' in garbage).toBe(false);
    expect('additivesN' in garbage).toBe(false);
    expect('ecoscoreGrade' in garbage).toBe(false);

    const negative = normalizeProduct(basePayload({ additives_n: -1, ecoscore_grade: 'f' }))!;
    expect('additivesN' in negative).toBe(false);
    expect('ecoscoreGrade' in negative).toBe(false);
  });
});

describe('OFF паспорт: offPassport', () => {
  const full = {
    nutriscoreGrade: 'a' as const,
    novaGroup: 2 as const,
    nutrientLevels: {
      fat: 'low' as const,
      saturatedFat: 'medium' as const,
      sugars: 'low' as const,
      salt: 'low' as const,
    },
    allergens: ['milk', 'gluten'],
    traces: ['nuts'],
    labels: ['organic'],
    ingredientsText: '  овсяные хлопья,   вода  ',
  };

  it('полный продукт → нормализованный паспорт', () => {
    expect(offPassport(full)).toEqual({
      nutriScore: 'a',
      novaGroup: 2,
      nutrientLevels: { fat: 'low', saturatedFat: 'medium', sugars: 'low', salt: 'low' },
      allergens: ['milk', 'gluten'],
      traces: ['nuts'],
      labels: ['organic'],
      ingredientsText: 'овсяные хлопья, вода',
      vegan: 'unknown',
      vegetarian: 'unknown',
      palmOilFree: 'unknown',
      ecoScore: 'unknown',
      additives: { count: null, tags: [] },
    });
  });

  it('новые поля: vegan/vegetarian/palmOilFree, ecoScore, additives из тегов', () => {
    const product = {
      ingredientsAnalysisTags: ['en:vegan', 'en:vegetarian', 'en:palm-oil-free'],
      ecoscoreGrade: 'b' as const,
      additivesTags: ['en:e330', 'en:e322'],
      additivesN: 2,
    };
    const passport = offPassport(product);
    expect(passport.vegan).toBe(true);
    expect(passport.vegetarian).toBe(true);
    expect(passport.palmOilFree).toBe(true);
    expect(passport.ecoScore).toBe('b');
    expect(passport.additives).toEqual({ count: 2, tags: ['e330', 'e322'] });

    const negative = offPassport({
      ingredientsAnalysisTags: ['en:non-vegan', 'en:non-vegetarian', 'en:palm-oil'],
    });
    expect(negative.vegan).toBe(false);
    expect(negative.vegetarian).toBe(false);
    expect(negative.palmOilFree).toBe(false);

    // Противоречивые/мусорные теги → unknown, а не ложное «да/нет».
    const conflicting = offPassport({
      ingredientsAnalysisTags: ['en:vegan', 'en:non-vegan', 'en:maybe-vegetarian', 'en:may-contain-palm-oil', 'мусор'],
    });
    expect(conflicting.vegan).toBe('unknown');
    expect(conflicting.vegetarian).toBe('unknown');
    expect(conflicting.palmOilFree).toBe('unknown');
    expect(offPassport({ ingredientsAnalysisTags: ['en:'], ecoscoreGrade: 'z' as any }).ecoScore).toBe('unknown');
    expect(offPassport({ additivesN: -3, additivesTags: ['en:'] }).additives).toEqual({ count: null, tags: [] });
  });

  it('null / undefined / пустой объект → null и []', () => {
    const emptyPassport = {
      nutriScore: null,
      novaGroup: null,
      nutrientLevels: null,
      allergens: [],
      traces: [],
      labels: [],
      ingredientsText: null,
      vegan: 'unknown',
      vegetarian: 'unknown',
      palmOilFree: 'unknown',
      ecoScore: 'unknown',
      additives: { count: null, tags: [] },
    };
    expect(offPassport(null)).toEqual(emptyPassport);
    expect(offPassport(undefined)).toEqual(emptyPassport);
    expect(offPassport({})).toEqual(emptyPassport);
  });

  it('мусор в полях → null/[] без исключения', () => {
    const garbage = {
      nutriscoreGrade: 5,
      novaGroup: 9,
      nutrientLevels: 'high',
      allergens: 42,
      traces: { a: 1 },
      labels: [1, null, {}, 'en:'],
      ingredientsText: ['не строка'],
      ingredientsAnalysisTags: 42,
      ecoscoreGrade: 7,
      additivesTags: { a: 1 },
      additivesN: 'abc',
    };
    expect(offPassport(garbage as any)).toEqual({
      nutriScore: null,
      novaGroup: null,
      nutrientLevels: null,
      allergens: [],
      traces: [],
      labels: [],
      ingredientsText: null,
      vegan: 'unknown',
      vegetarian: 'unknown',
      palmOilFree: 'unknown',
      ecoScore: 'unknown',
      additives: { count: null, tags: [] },
    });
    // На «не объекте» на верхнем уровне тоже не падаем.
    expect(offPassport(42 as any).allergens).toEqual([]);
    expect(offPassport('product' as any).ingredientsText).toBeNull();
    expect(offPassport('product' as any).vegan).toBe('unknown');
  });

  it('валидирует novaGroup 1..4, nutriScore a..e и уровни nutrientLevels', () => {
    expect(offPassport({ novaGroup: 5 as any }).novaGroup).toBeNull();
    expect(offPassport({ novaGroup: 0 as any }).novaGroup).toBeNull();
    expect(offPassport({ nutriscoreGrade: 'f' as any }).nutriScore).toBeNull();
    expect(offPassport({ nutriscoreGrade: ' C ' as any }).nutriScore).toBe('c');
    expect(offPassport({ nutrientLevels: { fat: 'low', salt: 'nope' } as any }).nutrientLevels).toEqual({
      fat: 'low',
    });
  });

  it('копия массивов и объекта: мутация результата не меняет вход', () => {
    const product = {
      allergens: ['milk'],
      traces: ['nuts'],
      labels: ['organic'],
      nutrientLevels: { fat: 'low' as const },
      ingredientsText: 'состав',
    };
    const passport = offPassport(product);
    passport.allergens.push('peanut');
    passport.traces.push('soy');
    passport.labels.push('bio');
    passport.nutrientLevels!.fat = 'high';
    expect(product.allergens).toEqual(['milk']);
    expect(product.traces).toEqual(['nuts']);
    expect(product.labels).toEqual(['organic']);
    expect(product.nutrientLevels.fat).toBe('low');
  });
});

describe('OFF паспорт: запрос v2-продукта', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    globalThis.localStorage?.clear?.();
    dbMock.get.mockReset();
    dbMock.get.mockResolvedValue(undefined);
    dbMock.put.mockReset();
    dbMock.put.mockResolvedValue(undefined);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('URL v2 запрашивает поля паспорта, ответ разбирается в продукт и паспорт', async () => {
    fetchMock = vi.fn(async () =>
      jsonOk({
        status: 1,
        code: '4607016245515',
        product: {
          code: '4607016245515',
          product_name_ru: 'Овсяные хлопья',
          nutriments: { 'energy-kcal_100g': 340, proteins_100g: 12, fat_100g: 6, carbohydrates_100g: 60 },
          serving_quantity: 100,
          nutriscore_grade: 'a',
          nova_group: 1,
          nutrient_levels: { fat: 'low', 'saturated-fat': 'low', sugars: 'low', salt: 'low' },
          allergens: 'en:gluten',
          traces: 'en:nuts',
          labels: 'en:organic',
          ingredients_text: '  овсяные хлопья  ',
        },
      }),
    ) as any;
    globalThis.fetch = fetchMock as any;

    const product = await searchByBarcode('4607016245515');

    expect(product).toMatchObject({
      barcode: '4607016245515',
      nutriscoreGrade: 'a',
      novaGroup: 1,
      nutrientLevels: { fat: 'low', saturatedFat: 'low', sugars: 'low', salt: 'low' },
      allergens: ['gluten'],
      traces: ['nuts'],
      labels: ['organic'],
      ingredientsText: 'овсяные хлопья',
    });
    expect(offPassport(product)).toEqual({
      nutriScore: 'a',
      novaGroup: 1,
      nutrientLevels: { fat: 'low', saturatedFat: 'low', sugars: 'low', salt: 'low' },
      allergens: ['gluten'],
      traces: ['nuts'],
      labels: ['organic'],
      ingredientsText: 'овсяные хлопья',
      vegan: 'unknown',
      vegetarian: 'unknown',
      palmOilFree: 'unknown',
      ecoScore: 'unknown',
      additives: { count: null, tags: [] },
    });

    const url = fetchMock.mock.calls
      .map((c: any[]) => String(c[0]))
      .find((u) => u.includes('/api/v2/product/4607016245515.json'))!;
    expect(url).toContain('?fields=');
    const fields = new URL(url).searchParams.get('fields')!.split(',');
    for (const field of [
      'nutriscore_grade',
      'nova_group',
      'nutrient_levels',
      'allergens',
      'traces',
      'labels',
      'ingredients_text',
      'ingredients_analysis_tags',
      'additives_tags',
      'additives_n',
      'ecoscore_grade',
    ]) {
      expect(fields).toContain(field);
    }
  });
});
