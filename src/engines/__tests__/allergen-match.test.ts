/**
 * allergen-match.test.ts — сопоставление аллергенов/следов OFF с профилем:
 * нормализация/синонимы, пустые и мусорные теги → unknown (без ложного «чисто»),
 * чтение «моих аллергенов» и Sync Allergens по сохранённым OFF-продуктам.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALLERGEN_LABELS_RU,
  ALLERGEN_SYNC_STORAGE_KEY,
  COMMON_ALLERGENS,
  OFF_CACHE_STORAGE_KEY,
  canonicalAllergenKeys,
  matchAllergens,
  normalizeAllergenToken,
  readAllergenSyncState,
  readMyAllergens,
  readSavedOffProducts,
  runSavedOffAllergenSync,
  syncAllergensForSavedProducts,
} from '../allergen-match';

beforeEach(() => {
  localStorage.clear();
});

describe('allergen-match: нормализация и словарь', () => {
  it('lower-case, ё→е, trim, префикс en:, дефисы/подчёркивания', () => {
    expect(normalizeAllergenToken('  МОЛОЧКА  ')).toBe('молочка');
    expect(normalizeAllergenToken('МЁД')).toBe('мед');
    expect(normalizeAllergenToken('en:Milk')).toBe('milk');
    expect(normalizeAllergenToken('en:sesame-seeds')).toBe('sesame seeds');
    expect(normalizeAllergenToken('tree_nuts')).toBe('tree nuts');
  });

  it('15 общих аллергенов: EU 14 + гречка, у всех есть русская подпись', () => {
    expect(COMMON_ALLERGENS).toHaveLength(15);
    for (const key of COMMON_ALLERGENS) {
      expect(ALLERGEN_LABELS_RU[key]).toBeTruthy();
    }
    expect(COMMON_ALLERGENS).toContain('buckwheat');
    expect(COMMON_ALLERGENS).toContain('molluscs');
    expect(COMMON_ALLERGENS).toContain('sulphites');
  });

  it('синонимы RU/EN → канонические ключи', () => {
    expect(canonicalAllergenKeys('lactose')).toEqual(['milk']);
    expect(canonicalAllergenKeys('молоко')).toEqual(['milk']);
    expect(canonicalAllergenKeys('молочка')).toEqual(['milk']);
    expect(canonicalAllergenKeys('dairy')).toEqual(['milk']);
    expect(canonicalAllergenKeys('глютен')).toEqual(['wheat_gluten']);
    expect(canonicalAllergenKeys('орехи')).toEqual(['tree_nuts']);
    expect(canonicalAllergenKeys('nuts')).toEqual(['tree_nuts']);
    expect(canonicalAllergenKeys('Мёд')).toEqual(['honey']);
    expect(canonicalAllergenKeys('Гречка')).toEqual(['buckwheat']);
    expect(canonicalAllergenKeys('кунжут')).toEqual(['sesame']);
    expect(canonicalAllergenKeys('морепродукты')).toEqual(['shellfish', 'molluscs']);
    expect(canonicalAllergenKeys('en:crustaceans')).toEqual(['shellfish']);
  });

  it('пользовательский аллерген вне словаря сохраняется нормализованной строкой', () => {
    expect(canonicalAllergenKeys('  Манго ')).toEqual(['манго']);
    expect(canonicalAllergenKeys('киви')).toEqual(['kiwi']);
  });

  it('пустые и мусорные значения → пустой список ключей', () => {
    for (const bad of ['', '   ', 'en:', 'unknown', 'none', '123', 42, null, undefined, 'a', '---']) {
      expect(canonicalAllergenKeys(bad)).toEqual([]);
    }
  });
});

describe('allergen-match: пересечение с «моими аллергенами»', () => {
  it('прямое совпадение allergens → match + matched и фраза-подсказка', () => {
    const res = matchAllergens({ allergens: ['en:milk', 'gluten', 'soy'], traces: [] }, ['молоко']);
    expect(res.status).toBe('match');
    expect(res.matched).toEqual(['milk']);
    expect(res.reason).toContain('молоко');
    expect(res.reason).toContain('упаковк');
  });

  it('несколько совпадений: дедуп и порядок тегов продукта', () => {
    const res = matchAllergens({ allergens: ['milk', 'milk', 'gluten', 'soy'] }, ['молочка', 'глютен']);
    expect(res.status).toBe('match');
    expect(res.matched).toEqual(['milk', 'wheat_gluten']);
  });

  it('совпадение только в traces → maybe_traces', () => {
    const res = matchAllergens({ allergens: ['soy'], traces: ['en:peanuts'] }, ['арахис']);
    expect(res.status).toBe('maybe_traces');
    expect(res.matched).toEqual(['peanuts']);
    expect(res.reason).toContain('следы');
  });

  it('прямое совпадение важнее следов', () => {
    const res = matchAllergens({ allergens: ['milk'], traces: ['milk'] }, ['lactose']);
    expect(res.status).toBe('match');
  });

  it('есть валидные теги, пересечений нет → clear', () => {
    const res = matchAllergens({ allergens: ['gluten'], traces: ['soy'] }, ['молоко']);
    expect(res.status).toBe('clear');
    expect(res.matched).toEqual([]);
    expect(res.reason).toContain('упаковк');
  });

  it('пользовательский аллерген по точному нормализованному совпадению', () => {
    expect(matchAllergens({ allergens: ['Манго'] }, ['манго']).status).toBe('match');
    expect(matchAllergens({ allergens: ['kiwi'] }, ['киви']).status).toBe('match');
  });

  it('пустые/мусорные теги продукта → unknown (не ложный clear)', () => {
    const badSources = [
      { allergens: [], traces: [] },
      { allergens: undefined, traces: undefined },
      {},
      {
        allergens: ['', '  ', 'en:', 'unknown', 'none', '123'],
        traces: [42 as unknown as string, null as unknown as string],
      },
    ];
    for (const src of badSources) {
      const res = matchAllergens(src, ['молоко']);
      expect(res.status).toBe('unknown');
      expect(res.matched).toEqual([]);
      expect(res.reason).toContain('упаковк');
    }
    expect(matchAllergens(null, ['молоко']).status).toBe('unknown');
    expect(matchAllergens(undefined, ['молоко']).status).toBe('unknown');
  });

  it('пустой или мусорный список «моих аллергенов» → unknown', () => {
    expect(matchAllergens({ allergens: ['milk'] }, []).status).toBe('unknown');
    expect(matchAllergens({ allergens: ['milk'] }, undefined).status).toBe('unknown');
    expect(matchAllergens({ allergens: ['milk'] }, ['', 'unknown', '123']).status).toBe('unknown');
  });
});

describe('allergen-match: чтение «моих аллергенов» из профиля', () => {
  it('читает nutrition.foodAllergies из unified-profile (he_profile_v2)', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { nutrition: { foodAllergies: ['milk', 'рыба', 'milk'] } } }),
    );
    expect(readMyAllergens()).toEqual(['milk', 'рыба']);
  });

  it('fallback на legacy he_food_allergens, если профиль пуст', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    localStorage.setItem('he_food_allergens', JSON.stringify(['lactose', 'орехи']));
    expect(readMyAllergens()).toEqual(['lactose', 'орехи']);
  });

  it('нет данных или мусор → []', () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    expect(readMyAllergens()).toEqual([]);
    localStorage.setItem('he_food_allergens', '{не json');
    expect(readMyAllergens()).toEqual([]);
    localStorage.setItem('he_food_allergens', JSON.stringify(['', 42, null, 'соя']));
    expect(readMyAllergens()).toEqual(['соя']);
  });
});

describe('allergen-match: Sync Allergens сохранённых OFF-продуктов', () => {
  it('чистая функция: список продуктов × аллергены → карта по barcode/id', () => {
    const products = [
      { barcode: '111', allergens: ['milk'], traces: [] },
      { barcode: '222', allergens: ['soy'], traces: ['nuts'] },
      { id: '333', allergens: ['gluten'] },
      { barcode: '', allergens: ['milk'] },
    ];
    const result = syncAllergensForSavedProducts(products, ['молоко', 'орехи']);
    expect(result).toEqual({
      '111': { status: 'match', matched: ['milk'] },
      '222': { status: 'maybe_traces', matched: ['tree_nuts'] },
      '333': { status: 'clear', matched: [] },
    });
    expect(Object.keys(result)).toHaveLength(3);
    // вход не мутирован
    expect(products[0].allergens).toEqual(['milk']);
  });

  it('пишет результат в he_off_allergen_sync_v1 из he_off_cache и возвращает сводку', () => {
    localStorage.setItem(
      OFF_CACHE_STORAGE_KEY,
      JSON.stringify({
        '4600001': { barcode: '4600001', allergens: ['milk'], traces: [] },
        '4600002': { allergens: ['soy'], traces: [] },
        '4600003': { allergens: [], traces: [] },
      }),
    );
    const summary = runSavedOffAllergenSync(['молоко']);
    expect(summary.total).toBe(3);
    expect(summary.matched).toBe(1);
    expect(summary.clear).toBe(1);
    expect(summary.unknown).toBe(1);
    expect(summary.maybeTraces).toBe(0);

    const state = readAllergenSyncState();
    expect(state?.version).toBe(1);
    expect(state?.allergens).toEqual(['молоко']);
    expect(state?.items['4600001']).toEqual({ status: 'match', matched: ['milk'] });
    expect(state?.items['4600002']).toEqual({ status: 'clear', matched: [] });
    expect(state?.items['4600003']).toEqual({ status: 'unknown', matched: [] });

    const raw = JSON.parse(localStorage.getItem(ALLERGEN_SYNC_STORAGE_KEY) || '{}');
    expect(raw.items['4600001'].status).toBe('match');
  });

  it('пустой кэш → total 0, сохранённые OFF-продукты читаются без падений', () => {
    expect(readSavedOffProducts()).toEqual([]);
    const summary = runSavedOffAllergenSync(['молоко']);
    expect(summary.total).toBe(0);
    expect(summary.matched).toBe(0);

    localStorage.setItem(OFF_CACHE_STORAGE_KEY, '{битый json');
    expect(readSavedOffProducts()).toEqual([]);
  });
});
