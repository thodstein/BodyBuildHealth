import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT_RU,
  MUSCLE_RU,
  catalogV2Stats,
  equipmentLabelRu,
  exerciseV2Alternatives,
  getExerciseV2,
  loadExerciseCatalogV2,
  muscleLabelRu,
  searchExerciseCatalogV2,
  type ExerciseV2,
} from '../exercise-catalog-v2.engine';

const BENCH_ID = 'Barbell_Bench_Press_-_Medium_Grip';
const BENCH_NAME = 'Barbell Bench Press - Medium Grip';

function includesMuscle(ex: ExerciseV2, muscle: string): boolean {
  return ex.primary.includes(muscle) || ex.secondary.includes(muscle);
}

function asCatalog(items: unknown[]): ExerciseV2[] {
  return items as unknown as ExerciseV2[];
}

function makeExercise(
  id: string,
  name: string,
  primary: string[],
  equipment: string,
  mechanic = 'compound',
  category = 'strength',
): ExerciseV2 {
  return {
    id,
    name,
    force: 'push',
    level: 'beginner',
    mechanic,
    equipment,
    primary,
    secondary: [],
    category,
    instructions: [],
  };
}

describe('exercise-catalog-v2 — загрузка и схема', () => {
  it('загружает 897 упражнений с уникальными id, отсортированными по названию', () => {
    const catalog = loadExerciseCatalogV2();
    expect(catalog.length).toBe(897);
    expect(catalog.length).toBeGreaterThanOrEqual(800);
    expect(new Set(catalog.map((e) => e.id)).size).toBe(catalog.length);

    const names = catalog.map((e) => e.name);
    const sorted = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(names).toEqual(sorted);
  });

  it('схема записей валидна: id/name непустые, массивы и строки корректны', () => {
    const catalog = loadExerciseCatalogV2();
    for (const ex of catalog) {
      expect(typeof ex.id).toBe('string');
      expect(ex.id.length).toBeGreaterThan(0);
      expect(typeof ex.name).toBe('string');
      expect(ex.name.length).toBeGreaterThan(0);
      expect(Array.isArray(ex.primary)).toBe(true);
      expect(ex.primary.length).toBeGreaterThan(0);
      expect(Array.isArray(ex.secondary)).toBe(true);
      expect(Array.isArray(ex.instructions)).toBe(true);
      expect(ex.primary.every((m) => typeof m === 'string' && m.length > 0)).toBe(true);
      for (const key of ['force', 'level', 'mechanic', 'equipment', 'category'] as const) {
        expect(ex[key] === null || (typeof ex[key] === 'string' && ex[key]!.length > 0)).toBe(true);
      }
      expect(ex.name).toBe(ex.name.trim());
    }
  });

  it('getExerciseV2 находит по id/названию и возвращает undefined для неизвестного', () => {
    const bench = getExerciseV2(BENCH_ID);
    expect(bench).toBeDefined();
    expect(bench!.name).toBe(BENCH_NAME);
    expect(bench!.primary).toContain('chest');
    expect(bench!.equipment).toBe('barbell');
    expect(bench!.mechanic).toBe('compound');

    expect(getExerciseV2(BENCH_NAME)?.id).toBe(BENCH_ID);
    expect(getExerciseV2(BENCH_ID.toLowerCase())?.id).toBe(BENCH_ID);
    expect(getExerciseV2('no_such_exercise_id')).toBeUndefined();
    expect(getExerciseV2('   ')).toBeUndefined();
  });

  it('loadExerciseCatalogV2 возвращает копию — мутация не ломает кэш', () => {
    const first = loadExerciseCatalogV2();
    first[0].primary.push('mutated');
    first.pop();
    const second = loadExerciseCatalogV2();
    expect(second.length).toBe(897);
    expect(second[0].primary).not.toContain('mutated');
  });
});

describe('exercise-catalog-v2 — русские подписи и алиасы', () => {
  it('MUSCLE_RU содержит все 20 мышц free-exercise-db с непустыми русскими подписями', () => {
    const keys = [
      'abdominals',
      'abductors',
      'adductors',
      'biceps',
      'calves',
      'chest',
      'forearms',
      'glutes',
      'hamstrings',
      'lats',
      'lower back',
      'middle back',
      'neck',
      'quadriceps',
      'shoulders',
      'traps',
      'triceps',
      'cardio',
      'full body',
      'upper back',
    ];
    expect(Object.keys(MUSCLE_RU).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(MUSCLE_RU[key].length).toBeGreaterThan(0);
      expect(MUSCLE_RU[key]).not.toBe(key);
    }
    expect(muscleLabelRu('chest')).toBe('Грудь');
    expect(muscleLabelRu('  CHEST ')).toBe('Грудь');
    expect(muscleLabelRu('грудь')).toBe('Грудь');
    expect(muscleLabelRu('unknown-muscle')).toBe('unknown-muscle');
    expect(muscleLabelRu('')).toBe('');
  });

  it('EQUIPMENT_RU содержит все 12 видов оборудования с русскими подписями', () => {
    const keys = [
      'body only',
      'machine',
      'other',
      'cable',
      'barbell',
      'dumbbell',
      'e-z curl bar',
      'kettlebells',
      'medicine ball',
      'exercise ball',
      'foam roll',
      'bands',
    ];
    expect(Object.keys(EQUIPMENT_RU).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(EQUIPMENT_RU[key].length).toBeGreaterThan(0);
      expect(EQUIPMENT_RU[key]).not.toBe(key);
    }
    expect(equipmentLabelRu('barbell')).toBe('Штанга');
    expect(equipmentLabelRu(' Dumbbell ')).toBe('Гантели');
    expect(equipmentLabelRu('штанга')).toBe('Штанга');
    expect(equipmentLabelRu('unknown-equipment')).toBe('unknown-equipment');
    expect(equipmentLabelRu('')).toBe('');
  });
});

describe('exercise-catalog-v2 — поиск и фильтры', () => {
  it('query "bench" находит Bench Press (регистронезависимо)', () => {
    const lower = searchExerciseCatalogV2({ query: 'bench', limit: 200 });
    const upper = searchExerciseCatalogV2({ query: 'BENCH', limit: 200 });
    expect(lower.length).toBeGreaterThan(0);
    expect(lower.some((e) => e.id === BENCH_ID)).toBe(true);
    expect(upper.map((e) => e.id)).toEqual(lower.map((e) => e.id));
  });

  it('русский query "грудь" находит упражнения на грудь через RU-подпись мышцы', () => {
    const byRu = searchExerciseCatalogV2({ query: 'грудь', limit: 200 });
    const byChest = searchExerciseCatalogV2({ muscle: 'chest', limit: 200 });
    expect(byRu.length).toBeGreaterThan(0);
    expect(byRu.every((e) => includesMuscle(e, 'chest'))).toBe(true);
    expect(byRu.map((e) => e.id)).toEqual(byChest.map((e) => e.id));
  });

  it('русский query "штанга" находит упражнения со штангой/EZ-грифом', () => {
    const res = searchExerciseCatalogV2({ query: 'штанга', limit: 200 });
    expect(res.length).toBeGreaterThan(0);
    expect(res.some((e) => e.id === BENCH_ID)).toBe(true);
    expect(res.every((e) => e.equipment === 'barbell' || e.equipment === 'e-z curl bar')).toBe(true);
  });

  it('фильтр muscle матчит primary или secondary (chest, регистр и RU-алиас)', () => {
    const chest = searchExerciseCatalogV2({ muscle: 'chest', limit: 200 });
    expect(chest.length).toBeGreaterThan(50);
    expect(chest.every((e) => includesMuscle(e, 'chest'))).toBe(true);
    expect(chest.some((e) => e.id === BENCH_ID)).toBe(true);

    const chestRu = searchExerciseCatalogV2({ muscle: 'ГРУДЬ', limit: 200 });
    expect(chestRu.map((e) => e.id)).toEqual(chest.map((e) => e.id));
  });

  it('точные фильтры equipment/level/mechanic/force/category комбинируются', () => {
    const all = loadExerciseCatalogV2();
    const expected = all.filter(
      (e) =>
        includesMuscle(e, 'chest') &&
        e.equipment === 'barbell' &&
        e.level === 'beginner' &&
        e.mechanic === 'compound' &&
        e.force === 'push' &&
        e.category === 'strength',
    );
    const res = searchExerciseCatalogV2(
      {
        muscle: 'CHEST',
        equipment: 'Barbell',
        level: 'BEGINNER',
        mechanic: 'Compound',
        force: 'PUSH',
        category: 'Strength',
        limit: 200,
      },
      all,
    );
    expect(res.map((e) => e.id)).toEqual(expected.map((e) => e.id));
    expect(res.length).toBeGreaterThan(0);
    expect(res.some((e) => e.id === BENCH_ID)).toBe(true);
    for (const ex of res) {
      expect(ex.equipment).toBe('barbell');
      expect(ex.level).toBe('beginner');
      expect(ex.mechanic).toBe('compound');
      expect(ex.force).toBe('push');
      expect(ex.category).toBe('strength');
    }
  });

  it('query токенизируется: все токены должны совпасть; лишний токен → []', () => {
    const both = searchExerciseCatalogV2({ query: 'bench barbell', limit: 200 });
    expect(both.length).toBeGreaterThan(0);
    expect(both.some((e) => e.id === BENCH_ID)).toBe(true);
    for (const ex of both) {
      const haystack = [
        ex.name,
        ex.category ?? '',
        ...ex.instructions,
        ...ex.primary,
        ...ex.secondary,
        ...ex.primary.map(muscleLabelRu),
        ...ex.secondary.map(muscleLabelRu),
        ex.equipment ?? '',
        equipmentLabelRu(ex.equipment ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      expect(haystack).toContain('bench');
      expect(haystack).toContain('barbell');
    }
    expect(searchExerciseCatalogV2({ query: 'bench zzzzznotfoundtoken' })).toEqual([]);
  });

  it('неизвестные значения фильтров и запроса дают []', () => {
    expect(searchExerciseCatalogV2({ muscle: 'nonexistent-muscle' })).toEqual([]);
    expect(searchExerciseCatalogV2({ equipment: 'spaceship' })).toEqual([]);
    expect(searchExerciseCatalogV2({ level: 'superhuman' })).toEqual([]);
    expect(searchExerciseCatalogV2({ category: 'nonexistent' })).toEqual([]);
    expect(searchExerciseCatalogV2({ query: 'zzzz-no-such-token' })).toEqual([]);
  });

  it('limit: по умолчанию 50, максимум 200, малые значения соблюдаются', () => {
    expect(searchExerciseCatalogV2({})).toHaveLength(50);
    expect(searchExerciseCatalogV2({ limit: 5 })).toHaveLength(5);
    expect(searchExerciseCatalogV2({ limit: 1 })).toHaveLength(1);
    expect(searchExerciseCatalogV2({ limit: 100 })).toHaveLength(100);
    expect(searchExerciseCatalogV2({ limit: 999 })).toHaveLength(200);
    expect(searchExerciseCatalogV2({ limit: Number.NaN })).toHaveLength(50);
    expect(searchExerciseCatalogV2({ limit: 0 })).toHaveLength(1);
  });

  it('выдача детерминирована при повторных вызовах', () => {
    const filters = { muscle: 'chest', equipment: 'dumbbell', query: 'press' };
    const first = searchExerciseCatalogV2(filters).map((e) => e.id);
    const second = searchExerciseCatalogV2(filters).map((e) => e.id);
    expect(second).toEqual(first);
  });

  it('санитизирует переданный каталог: битые записи, trim, дедуп по id (первый побеждает), сортировка', () => {
    const dirty = [
      {
        id: ' b ',
        name: ' Beta ',
        force: 'push',
        level: ' beginner ',
        mechanic: 'compound',
        equipment: ' barbell ',
        primary: [' chest ', 42, ''],
        secondary: 'nope',
        category: ' strength ',
        instructions: [' step one ', 7, ''],
      },
      { id: 'a', name: 'Alpha', primary: ['lats'], secondary: ['biceps'], instructions: ['row'] },
      { id: 'b', name: 'Duplicate', primary: ['chest'] },
      { id: '', name: 'No id' },
      { id: 'c', name: '   ' },
      null,
      'junk',
    ];
    const res = searchExerciseCatalogV2({}, asCatalog(dirty));
    expect(res.map((e) => e.id)).toEqual(['a', 'b']);
    const beta = res.find((e) => e.id === 'b')!;
    expect(beta.name).toBe('Beta');
    expect(beta.force).toBe('push');
    expect(beta.level).toBe('beginner');
    expect(beta.mechanic).toBe('compound');
    expect(beta.equipment).toBe('barbell');
    expect(beta.primary).toEqual(['chest']);
    expect(beta.secondary).toEqual([]);
    expect(beta.category).toBe('strength');
    expect(beta.instructions).toEqual(['step one']);
    const alpha = res.find((e) => e.id === 'a')!;
    expect(alpha.force).toBeNull();
    expect(alpha.secondary).toEqual(['biceps']);
  });
});

describe('exercise-catalog-v2 — статистика', () => {
  it('catalogV2Stats: total 897 и уникальные отсортированные списки', () => {
    const stats = catalogV2Stats();
    expect(stats.total).toBe(897);
    expect(stats.muscles).toContain('chest');
    expect(stats.muscles).toContain('quadriceps');
    expect(stats.muscles.length).toBeGreaterThanOrEqual(17);
    expect(stats.equipment).toContain('barbell');
    expect(stats.equipment).toContain('dumbbell');
    expect(stats.levels).toEqual(['beginner', 'expert', 'intermediate']);
    expect(stats.categories).toContain('strength');
    for (const list of [stats.muscles, stats.equipment, stats.levels, stats.categories]) {
      expect(new Set(list).size).toBe(list.length);
      expect(list).toEqual([...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    }
  });

  it('catalogV2Stats считает переданный каталог', () => {
    const custom = asCatalog([
      makeExercise('b', 'Beta', ['chest'], 'barbell'),
      { id: 'a', name: 'Alpha', primary: ['lats', 'biceps'], secondary: [], instructions: [] },
    ]);
    expect(catalogV2Stats(custom)).toEqual({
      total: 2,
      muscles: ['biceps', 'chest', 'lats'],
      equipment: ['barbell'],
      levels: ['beginner'],
      categories: ['strength'],
    });
  });
});

describe('exercise-catalog-v2 — альтернативы', () => {
  it('для жима лёжа возвращает 1..6 альтернатив без самого упражнения', () => {
    const alts = exerciseV2Alternatives(BENCH_ID);
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.length).toBeLessThanOrEqual(6);
    expect(alts.every((e) => e.id !== BENCH_ID)).toBe(true);
    for (const alt of alts) {
      const samePrimary = alt.primary.includes('chest');
      const sameMechanicCategory = alt.mechanic === 'compound' && alt.category === 'strength';
      expect(samePrimary || sameMechanicCategory).toBe(true);
    }
    // Тот же результат по названию упражнения (fallback).
    expect(exerciseV2Alternatives(BENCH_NAME).map((e) => e.id)).toEqual(alts.map((e) => e.id));
  });

  it('ранжирует по общим основным мышцам → тому же оборудованию → названию, максимум 6', () => {
    const custom = [
      makeExercise('self', 'Self Press', ['chest', 'triceps'], 'barbell'),
      makeExercise('share1A', 'A One', ['chest'], 'dumbbell'),
      makeExercise('share1B', 'B Equip', ['chest'], 'barbell'),
      makeExercise('share2', 'D Two', ['chest', 'triceps'], 'dumbbell'),
      makeExercise('mech', 'C Mech', ['lats'], 'barbell'),
      makeExercise('iso', 'Y Iso', ['chest'], 'barbell', 'isolation'),
      makeExercise('none', 'Z None', ['calves'], 'barbell', 'compound', 'cardio'),
    ];
    const alts = exerciseV2Alternatives('self', custom);
    expect(alts.map((e) => e.id)).toEqual(['share2', 'share1B', 'iso', 'share1A', 'mech']);
    expect(alts.some((e) => e.id === 'none')).toBe(false);

    const many = [makeExercise('self', 'Self', ['chest'], 'barbell')];
    for (let i = 0; i < 9; i += 1) {
      many.push(makeExercise(`c${i}`, `Cand ${i}`, ['chest'], 'barbell'));
    }
    const top = exerciseV2Alternatives('self', many);
    expect(top).toHaveLength(6);
    expect(top.map((e) => e.name)).toEqual(['Cand 0', 'Cand 1', 'Cand 2', 'Cand 3', 'Cand 4', 'Cand 5']);
  });

  it('неизвестный id → []', () => {
    expect(exerciseV2Alternatives('nope')).toEqual([]);
    expect(exerciseV2Alternatives('')).toEqual([]);
  });
});
