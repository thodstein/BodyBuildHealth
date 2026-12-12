/**
 * Миграция дубля «Сметана 10%»: в FOOD_DB остаётся один канонический id
 * `sour_cream_10`, старый `cream_sour_10` резолвится через легаси-алиас,
 * сохранённые id в localStorage переписываются один раз (v2).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FOOD_DB, findFoodById, findFoodByName } from '../nutrition-database';
import { runStorageMigrations } from '../storage-migration';

const LEGACY = 'cream_sour_10';
const CANON = 'sour_cream_10';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('FOOD_DB: дубль сметаны слит', () => {
  it('в FOOD_DB нет legacy-id, канонический id один', () => {
    expect(FOOD_DB.filter((f) => f.id === LEGACY)).toHaveLength(0);
    expect(FOOD_DB.filter((f) => f.id === CANON)).toHaveLength(1);
    expect(FOOD_DB.filter((f) => f.name === 'Сметана 10%')).toHaveLength(1);
  });

  it('findFoodById резолвит legacy-id в канонический продукт', () => {
    const legacy = findFoodById(LEGACY);
    const canon = findFoodById(CANON);
    expect(legacy?.id).toBe(CANON);
    expect(legacy).toBe(canon);
    expect(legacy?.kcal).toBe(118);
    expect(findFoodByName('Сметана 10%')?.id).toBe(CANON);
  });
});

describe('storage-migration v2: сохранённые food-id', () => {
  it('переписывает дневник, планы, избранное и исключения', () => {
    localStorage.setItem('he_storage_migration_version', '1');
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        '2026-12-12': { meals: { breakfast: [{ name: 'Сметана', foodId: LEGACY, qty: 30 }] } },
      }),
    );
    localStorage.setItem(
      'he_plan_month',
      JSON.stringify({ days: [{ meals: [{ items: [{ id: LEGACY, amount: 30 }] }] }] }),
    );
    localStorage.setItem('he_preferred_foods', JSON.stringify([LEGACY, 'salmon']));
    localStorage.setItem('he_excluded_foods', JSON.stringify([LEGACY]));
    localStorage.setItem('he_preferred_by_meal', JSON.stringify({ lunch: [LEGACY] }));
    localStorage.setItem('he_food_patterns', JSON.stringify({ [LEGACY]: { n: 2 } }));

    runStorageMigrations();

    expect(localStorage.getItem('he_storage_migration_version')).toBe('2');
    expect(localStorage.getItem('nutrition_diary_v2')).toContain(CANON);
    expect(localStorage.getItem('nutrition_diary_v2')).not.toContain(LEGACY);
    expect(localStorage.getItem('he_plan_month')).toContain(CANON);
    expect(localStorage.getItem('he_plan_month')).not.toContain(LEGACY);
    expect(JSON.parse(localStorage.getItem('he_preferred_foods') || '[]')).toEqual([CANON, 'salmon']);
    expect(JSON.parse(localStorage.getItem('he_excluded_foods') || '[]')).toEqual([CANON]);
    expect(JSON.parse(localStorage.getItem('he_preferred_by_meal') || '{}')).toEqual({ lunch: [CANON] });
    expect(JSON.parse(localStorage.getItem('he_food_patterns') || '{}')).toEqual({ [CANON]: { n: 2 } });
  });

  it('идемпотентна и не трогает битый JSON', () => {
    localStorage.setItem('he_storage_migration_version', '1');
    localStorage.setItem('he_preferred_foods', JSON.stringify([LEGACY]));
    localStorage.setItem('he_food_favs', '{broken');
    runStorageMigrations();
    expect(JSON.parse(localStorage.getItem('he_preferred_foods') || '[]')).toEqual([CANON]);
    expect(localStorage.getItem('he_food_favs')).toBe('{broken');
    const first = localStorage.getItem('he_preferred_foods');
    runStorageMigrations();
    expect(localStorage.getItem('he_preferred_foods')).toBe(first);
  });
});
