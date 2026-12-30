import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FOOD_DB } from '../../../core/nutrition-database';
import { localIsoDate } from '../../../core/local-date';
import { addMealEntryV2 } from '../../../ui/screens/NutritionScreen_parts/diary-storage-v2';
import { suggestPostWorkoutFoods, suggestPreWorkoutFoods } from '../peri-suggestions.engine';
import {
  PERI_MEAL_SLOTS,
  appendPeriFoodToDiary,
  resolvePeriDiaryItem,
  type PeriDiaryItem,
} from '../peri-diary-log.engine';

const DIARY_KEY = 'nutrition_diary_v2';

function readDiary(): Record<string, any> {
  return JSON.parse(localStorage.getItem(DIARY_KEY) || 'null');
}

/** Та же запись, что делает компонент: инъекция addMealEntryV2 в движок. */
const writeToDiary = (dateISO: string, meal: string, item: PeriDiaryItem) => addMealEntryV2(dateISO, meal, item);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('peri-diary-log: слой движка без UI-импортов', () => {
  it('движок не импортирует ui/screens (запись инжектится вызывающим)', () => {
    const src = readFileSync(resolve(__dirname, '..', 'peri-diary-log.engine.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*ui\//);
    expect(src).not.toMatch(/import[^;]*from\s+['"][^'"]*(?:diary-storage-v2|diary-item-stamp)/);
  });
});

describe('peri-diary-log: resolvePeriDiaryItem', () => {
  it('резолвит подсказку по id из FOOD_DB и считает КБЖУ/штамп на порцию', () => {
    const suggestion = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    expect(suggestion).toBeDefined();
    const fixed = new Date(2026, 11, 30, 9, 5);
    const res = resolvePeriDiaryItem(suggestion, { now: fixed });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const food = FOOD_DB.find((f) => f.id === suggestion.id)!;
    expect(res.item.foodId).toBe(food.id);
    expect(res.item.name).toBe(food.name);
    expect(res.item.qty).toBe(suggestion.grams);
    expect(res.item.kcal).toBe(Math.round((food.kcal * suggestion.grams) / 100));
    expect(res.item.p).toBeCloseTo((food.protein * suggestion.grams) / 100, 1);
    expect(res.item.f).toBeCloseTo((food.fat * suggestion.grams) / 100, 1);
    expect(res.item.c).toBeCloseTo((food.carbs * suggestion.grams) / 100, 1);
    expect(res.foodId).toBe(food.id);
    expect(res.item.time).toBe('09:05');
    expect(res.item.source).toBe('db');
    if (food.foodState) expect(res.item.foodState).toBe(food.foodState);
    // Чистый резолв ничего не пишет в хранилище.
    expect(localStorage.getItem(DIARY_KEY)).toBeNull();
  });

  it('явное валидное время важнее now; мусорное время игнорируется', () => {
    const suggestion = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    const fixed = new Date(2026, 11, 30, 9, 5);
    const explicit = resolvePeriDiaryItem(suggestion, { now: fixed, time: '18:45' });
    expect(explicit.ok && explicit.item.time).toBe('18:45');
    const bad = resolvePeriDiaryItem(suggestion, { now: fixed, time: '25:99' });
    expect(bad.ok && bad.item.time).toBe('09:05');
  });

  it('fallback по точному имени, если id не найден; без макросов — честная ошибка', () => {
    const food = FOOD_DB.find((f) => /курин|chicken/i.test(f.name)) || FOOD_DB[0];
    const byName = resolvePeriDiaryItem({
      id: 'нет-такого-id',
      name: food.name.toUpperCase(),
      grams: 150,
      kcal: 0,
      carbsG: 0,
      proteinG: 0,
      reason: 'test',
    });
    expect(byName.ok).toBe(true);

    const missing = resolvePeriDiaryItem({
      id: 'нет-такого-id',
      name: 'Несуществующий продукт',
      grams: 150,
      kcal: 100,
      carbsG: 10,
      proteinG: 10,
      reason: 'test',
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toBe('Не удалось найти КБЖУ для Несуществующий продукт');

    const badGrams = resolvePeriDiaryItem({
      id: food.id,
      name: food.name,
      grams: Number.NaN,
      kcal: 100,
      carbsG: 10,
      proteinG: 10,
      reason: 'test',
    });
    expect(badGrams.ok).toBe(false);
  });
});

describe('peri-diary-log: appendPeriFoodToDiary', () => {
  it('создаёт дневник с нуля: pre → слот «До тренировки», post → «После тренировки»', () => {
    const pre = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    const post = suggestPostWorkoutFoods(60, 30, { limit: 2 });
    expect(post.length).toBeGreaterThan(0);

    const updated = vi.fn();
    window.addEventListener('he-diary-updated', updated);

    const preRes = appendPeriFoodToDiary(pre, 'pre', {
      date: '2026-12-30',
      now: new Date(2026, 11, 30, 8, 0),
      write: writeToDiary,
    });
    const postRes = appendPeriFoodToDiary(post[0], 'post', {
      date: '2026-12-30',
      now: new Date(2026, 11, 30, 20, 15),
      write: writeToDiary,
    });

    window.removeEventListener('he-diary-updated', updated);

    expect(preRes.ok).toBe(true);
    expect(postRes.ok).toBe(true);
    expect(PERI_MEAL_SLOTS).toEqual({ pre: 'До тренировки', post: 'После тренировки' });
    expect(updated).toHaveBeenCalledTimes(2);

    const diary = readDiary();
    expect(diary.__version).toBe(2);
    expect(diary['2026-12-30'].meals['До тренировки']).toHaveLength(1);
    expect(diary['2026-12-30'].meals['После тренировки']).toHaveLength(1);
    expect(diary['2026-12-30'].meals['До тренировки'][0].name).toBe(pre.name);
    expect(diary['2026-12-30'].meals['После тренировки'][0].name).toBe(post[0].name);
    expect(diary['2026-12-30'].meals['После тренировки'][0].time).toBe('20:15');
  });

  it('дописывает к существующему дню/приёму и не трогает чужие данные', () => {
    const existing = {
      '2026-12-29': { meals: { Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 5, c: 50 }] } },
      '2026-12-30': { meals: { Завтрак: [{ name: 'Яйца', kcal: 150, p: 12, f: 10, c: 1 }] } },
    };
    localStorage.setItem(DIARY_KEY, JSON.stringify({ ...existing, __version: 2 }));
    const pre = suggestPreWorkoutFoods(60, { limit: 1 })[0];

    const res = appendPeriFoodToDiary(pre, 'pre', {
      date: '2026-12-30',
      now: new Date(2026, 11, 30, 10, 30),
      write: writeToDiary,
    });
    expect(res.ok).toBe(true);

    const diary = readDiary();
    expect(diary['2026-12-29'].meals['Завтрак'][0].name).toBe('Овсянка');
    expect(diary['2026-12-30'].meals['Завтрак']).toHaveLength(1);
    expect(diary['2026-12-30'].meals['До тренировки']).toHaveLength(1);
    expect(diary['2026-12-30'].meals['До тренировки'][0].kcal).toBe(pre.kcal);
    expect(diary['2026-12-30'].meals['До тренировки'][0].c).toBeCloseTo(pre.carbsG, 1);
    expect(diary['2026-12-30'].meals['До тренировки'][0].p).toBeCloseTo(pre.proteinG, 1);
  });

  it('невалидная календарная дата (2026-02-31) → падает на сегодня, а не пишет битый день', () => {
    const pre = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    const fixedNow = new Date(2026, 11, 30, 8, 0);
    for (const badDate of ['2026-02-31', '2026-13-99', '2026-2-3', 'not-a-date']) {
      localStorage.clear();
      const res = appendPeriFoodToDiary(pre, 'pre', { date: badDate, now: fixedNow, write: writeToDiary });
      expect(res.ok).toBe(true);
      expect(res.date).toBe('2026-12-30');
      const diary = readDiary();
      expect(diary[badDate]).toBeUndefined();
      expect(diary['2026-12-30'].meals['До тренировки']).toHaveLength(1);
    }
    // Без даты и now — локальная сегодняшняя дата (не UTC-сдвиг).
    localStorage.clear();
    const todayRes = appendPeriFoodToDiary(pre, 'pre', { write: writeToDiary });
    expect(todayRes.date).toBe(localIsoDate());
    expect(readDiary()[localIsoDate()].meals['До тренировки']).toHaveLength(1);
  });

  it('неизвестный продукт → ошибка и дневник не меняется (write не вызывается)', () => {
    const write = vi.fn();
    const res = appendPeriFoodToDiary(
      {
        id: 'unknown-food',
        name: 'Мифический продукт',
        grams: 200,
        kcal: 200,
        carbsG: 20,
        proteinG: 20,
        reason: 'test',
      },
      'pre',
      { date: '2026-12-30', write },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toBe('Не удалось найти КБЖУ для Мифический продукт');
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(DIARY_KEY)).toBeNull();
  });

  it('квота localStorage через инжектированный addMealEntryV2 → честная ошибка без записи', () => {
    const pre = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === DIARY_KEY) throw new DOMException('quota', 'QuotaExceededError');
      original(key, value);
    });

    const res = appendPeriFoodToDiary(pre, 'pre', { date: '2026-12-30', write: writeToDiary });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('Не сохранилось: хранилище переполнено');
    expect(localStorage.getItem(DIARY_KEY)).toBeNull();
  });

  it('квота/прочая ошибка от инжектированного write распознаётся по имени ошибки', () => {
    const pre = suggestPreWorkoutFoods(60, { limit: 1 })[0];
    const quotaWrite = vi.fn(() => {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    });
    const quotaRes = appendPeriFoodToDiary(pre, 'pre', { date: '2026-12-30', write: quotaWrite });
    expect(quotaRes.ok).toBe(false);
    expect(quotaRes.error).toBe('Не сохранилось: хранилище переполнено');

    const uiQuotaWrite = vi.fn(() => {
      const err = new Error('quota');
      err.name = 'StorageQuotaError';
      throw err;
    });
    const uiQuotaRes = appendPeriFoodToDiary(pre, 'post', { date: '2026-12-30', write: uiQuotaWrite });
    expect(uiQuotaRes.ok).toBe(false);
    expect(uiQuotaRes.error).toBe('Не сохранилось: хранилище переполнено');

    const genericWrite = vi.fn(() => {
      throw new Error('boom');
    });
    const genericRes = appendPeriFoodToDiary(pre, 'post', { date: '2026-12-30', write: genericWrite });
    expect(genericRes.ok).toBe(false);
    expect(genericRes.error).toBe('Не удалось записать в дневник');
  });
});
