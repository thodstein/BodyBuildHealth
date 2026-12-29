import { describe, expect, it } from 'vitest';
import { FOOD_DB } from '../../../core/nutrition-database';
import { computePeriWorkoutNutrition } from '../../nutrition-periworkout.engine';
import {
  periCaffeineNote,
  periElectrolyteNote,
  suggestPostWorkoutFoods,
  suggestPreWorkoutFoods,
  type FoodSuggestion,
} from '../peri-suggestions.engine';

const foodById = new Map(FOOD_DB.map((f) => [f.id, f]));

function expectSuggestionMatchesDb(s: FoodSuggestion): void {
  const food = foodById.get(s.id);
  expect(food).toBeDefined();
  expect(s.name).toBe(food!.name);
  expect(s.grams % 5).toBe(0);
  expect(s.grams).toBeGreaterThanOrEqual(20);
  expect(s.grams).toBeLessThanOrEqual(400);
  expect(s.kcal).toBe(Math.round((food!.kcal * s.grams) / 100));
  expect(s.carbsG).toBeCloseTo((food!.carbs * s.grams) / 100, 1);
  expect(s.proteinG).toBeCloseTo((food!.protein * s.grams) / 100, 1);
  expect(s.reason.length).toBeGreaterThan(10);
}

describe('peri-suggestions: еда до тренировки', () => {
  it('подбирает валидные продукты FOOD_DB под цель по углеводам (низкий жир/белок)', () => {
    const list = suggestPreWorkoutFoods(60);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(3);

    for (const s of list) {
      expectSuggestionMatchesDb(s);
      const food = foodById.get(s.id)!;
      expect(['grain', 'carb', 'veg_fruit']).toContain(food.category);
      expect(food.carbs).toBeGreaterThanOrEqual(10);
      expect(food.fat).toBeLessThanOrEqual(5);
      expect(food.protein).toBeLessThanOrEqual(12);
      // Порция подобрана под цель (если не упёрлась в кламп 20–400 г).
      expect(Math.abs(s.carbsG - 60)).toBeLessThanOrEqual(6);
    }
    // Скор по углеводам убывает.
    for (let i = 1; i < list.length; i++) {
      expect(foodById.get(list[i - 1].id)!.carbs).toBeGreaterThanOrEqual(foodById.get(list[i].id)!.carbs);
    }
  });

  it('limit, excludeIds и пустые цели', () => {
    const top = suggestPreWorkoutFoods(60, { limit: 1 });
    expect(top).toHaveLength(1);

    const excluded = suggestPreWorkoutFoods(60, { limit: 2, excludeIds: [top[0].id] });
    expect(excluded).toHaveLength(2);
    expect(excluded.some((s) => s.id === top[0].id)).toBe(false);

    expect(suggestPreWorkoutFoods(0)).toEqual([]);
    expect(suggestPreWorkoutFoods(-20)).toEqual([]);
    expect(suggestPreWorkoutFoods(Number.NaN)).toEqual([]);
    expect(suggestPreWorkoutFoods(60, { limit: 0 })).toEqual([]);
  });

  it('порция клампится 20–400 г на экстремальных целях', () => {
    const tiny = suggestPreWorkoutFoods(1, { limit: 1 });
    expect(tiny[0].grams).toBe(20);
    expect(tiny[0].reason).toContain('ограничена');
    const huge = suggestPreWorkoutFoods(1000, { limit: 1 });
    expect(huge[0].grams).toBe(400);
    expect(huge[0].reason).toContain('ограничена');
  });

  it('детерминирован и не мутирует FOOD_DB', () => {
    const before = FOOD_DB.length;
    const a = suggestPreWorkoutFoods(60, { limit: 3 });
    const b = suggestPreWorkoutFoods(60, { limit: 3 });
    expect(b).toEqual(a);
    expect(FOOD_DB.length).toBe(before);
  });
});

describe('peri-suggestions: еда после тренировки', () => {
  it('белковый + углеводный источник: сумма белка покрывает значимую часть цели', () => {
    const list = suggestPostWorkoutFoods(60, 30);
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.length).toBeLessThanOrEqual(3);
    for (const s of list) expectSuggestionMatchesDb(s);

    const proteinItem = list.find((s) => s.reason.includes('белка'));
    const carbItem = list.find((s) => s.reason.includes('углеводов'));
    expect(proteinItem).toBeDefined();
    expect(carbItem).toBeDefined();
    expect(proteinItem!.proteinG).toBeGreaterThanOrEqual(15); // ≥ ~50% цели 30 г
    expect(Math.abs(carbItem!.carbsG - 60)).toBeLessThanOrEqual(6);

    const food = foodById.get(proteinItem!.id)!;
    expect(food.protein).toBeGreaterThanOrEqual(12);
    expect(food.fat).toBeLessThanOrEqual(15);
    const sumProtein = list.reduce((sum, s) => sum + s.proteinG, 0);
    expect(sumProtein).toBeGreaterThanOrEqual(15);
  });

  it('limit=1 отдаёт белковый источник; excludeIds исключает продукт; нулевые цели → []', () => {
    const one = suggestPostWorkoutFoods(60, 30, { limit: 1 });
    expect(one).toHaveLength(1);
    expect(one[0].reason).toContain('белка');

    const two = suggestPostWorkoutFoods(60, 30);
    const proteinTop = two[0].id;
    const withoutTop = suggestPostWorkoutFoods(60, 30, { excludeIds: [proteinTop] });
    expect(withoutTop.length).toBeGreaterThan(0);
    expect(withoutTop.some((s) => s.id === proteinTop)).toBe(false);

    expect(suggestPostWorkoutFoods(0, 0)).toEqual([]);
    expect(suggestPostWorkoutFoods(Number.NaN, Number.NaN)).toEqual([]);
    expect(suggestPostWorkoutFoods(60, 30, { limit: 0 })).toEqual([]);
    // Только углеводы или только белок тоже поддерживаются.
    expect(suggestPostWorkoutFoods(60, 0)).toHaveLength(1);
    expect(suggestPostWorkoutFoods(0, 30)).toHaveLength(1);
  });

  it('детерминирован', () => {
    expect(suggestPostWorkoutFoods(60, 30)).toEqual(suggestPostWorkoutFoods(60, 30));
  });
});

describe('peri-suggestions: электролиты', () => {
  it('длительная потная сессия: жидкость из computePeriWorkoutNutrition, без числовой дозы натрия', () => {
    const input = { sweatRateLPerHr: 1.2, durationMin: 90, bodyWeightKg: 80 };
    const plan = computePeriWorkoutNutrition({
      sessionVolume: 0,
      durationMin: 90,
      bodyWeight: 80,
      sweatRateLPerHr: 1.2,
    });
    const note = periElectrolyteNote(input);
    expect(note).not.toBeNull();
    expect(note!.tone).toBe('info');
    expect(note!.source).toBe('ACSM/ISSN position stands (общий ориентир)');
    expect(note!.text).toContain(`~${plan.intra.fluidMlPerH} мл/ч`);
    expect(note!.text).not.toMatch(/\d+\s*мг/);
    expect(note!.text).toContain('не медицинская норма');
    expect(periElectrolyteNote(input)).toEqual(note);
  });

  it('короткая сессия или нет данных о поте → null', () => {
    expect(periElectrolyteNote({ sweatRateLPerHr: 1.2, durationMin: 45, bodyWeightKg: 80 })).toBeNull();
    expect(periElectrolyteNote({ durationMin: 90, bodyWeightKg: 80 })).toBeNull();
    expect(periElectrolyteNote({ sweatRateLPerHr: 1.2, bodyWeightKg: 80 })).toBeNull();
    expect(periElectrolyteNote({ sweatRateLPerHr: 0, durationMin: 90 })).toBeNull();
  });
});

describe('peri-suggestions: кофеин', () => {
  it('диапазон мг по весу (3–6 мг/кг), кап 400 мг/сут, ISSN 2021', () => {
    const r80 = periCaffeineNote({ bodyWeightKg: 80 });
    expect(r80.rangeMg).toEqual([240, 400]);
    expect(r80.source).toBe('ISSN position stand 2021 (caffeine)');
    expect(r80.text).toContain('240–400 мг');
    expect(r80.text).toContain('30–60 мин');
    expect(r80.text).toContain('400');

    expect(periCaffeineNote({ bodyWeightKg: 60 }).rangeMg).toEqual([180, 360]);
    expect(periCaffeineNote({ bodyWeightKg: 100 }).rangeMg).toEqual([300, 400]);
    expect(periCaffeineNote({ bodyWeightKg: 50, timingHoursBefore: 2 }).text).toContain('за 2 ч');
    expect(periCaffeineNote({ bodyWeightKg: 50, timingHoursBefore: 0.5 }).text).toContain('0.5 ч');
  });

  it('без веса — rangeMg=null, но текст и источник есть', () => {
    const noWeight = periCaffeineNote({});
    expect(noWeight.rangeMg).toBeNull();
    expect(noWeight.text).toContain('3–6 мг/кг');
    expect(noWeight.source).toContain('ISSN');
    expect(periCaffeineNote({ bodyWeightKg: 0 }).rangeMg).toBeNull();
    expect(periCaffeineNote({ bodyWeightKg: -5 }).rangeMg).toBeNull();
    expect(periCaffeineNote({ bodyWeightKg: Number.NaN }).rangeMg).toBeNull();
  });
});
