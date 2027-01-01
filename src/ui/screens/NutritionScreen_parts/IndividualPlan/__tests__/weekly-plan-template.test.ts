/**
 * weekly-plan-template.test.ts — D-09: недельный шаблон рациона (модель,
 * даты, единственный активный, хранилище he_meal_plan_week_v1 с валидацией),
 * автозаполнение дневника по шаблону/дате и масштаб позиции recipe_scale.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  WEEK_PLAN_STORAGE_KEY,
  WEEK_PLAN_MAX_TEMPLATES,
  applyRecipeScale,
  buildWeeklyPlanDiaryAutofill,
  createWeeklyPlanTemplate,
  deleteWeeklyPlanTemplate,
  getActiveWeeklyPlanTemplateForDate,
  getRecipeScale,
  normalizeRecipeScale,
  readWeeklyPlanStore,
  readWeeklyPlanStoreResult,
  scaleRecipeMacros,
  setActiveWeeklyPlanTemplate,
  updateWeeklyPlanTemplate,
  type MealItem,
  type WeeklyPlanDay,
  type WeeklyPlanOptions,
  type WeeklyPlanStore,
} from '../meal-plan-engine';
import { reconcileDay, type ReconMeal } from '../planner-day-reconciler';

interface MockStorage extends Storage {
  map: Map<string, string>;
  failNextSet: boolean;
  silentIgnoreSet: boolean;
}

function makeStorage(): MockStorage {
  const map = new Map<string, string>();
  const storage: MockStorage = {
    map,
    failNextSet: false,
    silentIgnoreSet: false,
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (storage.failNextSet) {
        storage.failNextSet = false;
        throw new DOMException('quota', 'QuotaExceededError');
      }
      if (storage.silentIgnoreSet) return;
      map.set(key, String(value));
    },
  };
  return storage;
}

function sampleDays(): WeeklyPlanDay[] {
  return [
    {
      dayIndex: 0,
      isTrainingDay: true,
      meals: [
        {
          label: 'Завтрак',
          type: 'breakfast',
          time: '08:00',
          items: [
            {
              id: 'chicken_breast',
              name: 'Куриная грудка',
              role: 'protein',
              amount: 200,
              kcal: 330,
              p: 62,
              f: 7.2,
              c: 0,
              fiber: 0,
            },
            {
              id: 'oats',
              name: 'Овсянка',
              role: 'carb_slow',
              amount: 80,
              kcal: 300,
              p: 10.5,
              f: 5.2,
              c: 53.6,
              fiber: 8.2,
              leucine_mg: 700,
            },
          ],
        },
        {
          type: 'lunch',
          items: [
            { id: 'rice_white', name: 'Рис белый', role: 'carb_slow', amount: 150, kcal: 500, p: 10, f: 1, c: 110 },
          ],
        },
      ],
    },
    {
      dayIndex: 1,
      meals: [
        {
          type: 'lunch',
          items: [{ id: 'salmon', name: 'Лосось', role: 'protein', amount: 150, kcal: 300, p: 30, f: 18, c: 0 }],
        },
      ],
    },
  ];
}

describe('недельный шаблон рациона: CRUD, даты, один активный', () => {
  let storage: MockStorage;
  beforeEach(() => {
    storage = makeStorage();
  });
  const opts = (now: number, extra: Partial<WeeklyPlanOptions> = {}): WeeklyPlanOptions => ({
    storage,
    now,
    ...extra,
  });

  it('валидация создания: имя, даты, дни', () => {
    expect(
      createWeeklyPlanTemplate({ name: '   ', startDate: '2026-01-05', endDate: '2026-01-11' }, opts(1000)).error,
    ).toBe('name');
    expect(
      createWeeklyPlanTemplate({ name: 'Неделя', startDate: '2026-01-11', endDate: '2026-01-05' }, opts(1000)).error,
    ).toBe('dates');
    expect(
      createWeeklyPlanTemplate({ name: 'Неделя', startDate: '2026-02-30', endDate: '2026-03-05' }, opts(1000)).error,
    ).toBe('dates');
    expect(
      createWeeklyPlanTemplate(
        {
          name: 'Неделя',
          startDate: '2026-01-05',
          endDate: '2026-01-11',
          days: [{ dayIndex: 9, meals: [] }],
        },
        opts(1000),
      ).error,
    ).toBe('days');
    const ok = createWeeklyPlanTemplate(
      { name: 'Неделя', startDate: '2026-01-05', endDate: '2026-01-11', days: sampleDays() },
      opts(1000, { id: 'week_1' }),
    );
    expect(ok.ok).toBe(true);
    expect(ok.template).toMatchObject({
      id: 'week_1',
      name: 'Неделя',
      startDate: '2026-01-05',
      endDate: '2026-01-11',
      active: false,
    });
    expect(ok.template?.days).toHaveLength(2);
    // дубль id
    expect(
      createWeeklyPlanTemplate(
        { name: 'Другая', startDate: '2026-01-05', endDate: '2026-01-11' },
        opts(1001, { id: 'week_1' }),
      ).error,
    ).toBe('duplicate');
  });

  it('не более одного активного: новый активный выключает прежние; поиск активного на дату', () => {
    const a = createWeeklyPlanTemplate(
      { name: 'A', startDate: '2026-01-05', endDate: '2026-01-11', active: true, days: sampleDays() },
      opts(1000),
    );
    const b = createWeeklyPlanTemplate(
      { name: 'B', startDate: '2026-01-12', endDate: '2026-01-18', active: true, days: sampleDays() },
      opts(2000),
    );
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    let store = readWeeklyPlanStore(storage);
    expect(store.templates.filter((t) => t.active)).toHaveLength(1);
    expect(store.templates.find((t) => t.id === a.template?.id)?.active).toBe(false);
    expect(store.templates.find((t) => t.id === b.template?.id)?.active).toBe(true);

    // A выключен → на его дату активного шаблона нет
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-10')).toBeNull();
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-15')?.id).toBe(b.template?.id);
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-19')).toBeNull();
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-04')).toBeNull();
    expect(getActiveWeeklyPlanTemplateForDate(store, 'не дата')).toBeNull();

    // активация A выключает B
    const setA = setActiveWeeklyPlanTemplate(a.template!.id, true, opts(3000));
    expect(setA.ok).toBe(true);
    store = readWeeklyPlanStore(storage);
    expect(store.templates.filter((t) => t.active)).toHaveLength(1);
    expect(store.templates.find((t) => t.id === a.template?.id)?.active).toBe(true);
    expect(store.templates.find((t) => t.id === b.template?.id)?.active).toBe(false);
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-07')?.id).toBe(a.template?.id);
    expect(getActiveWeeklyPlanTemplateForDate(store, '2026-01-15')).toBeNull();

    // деактивация
    const off = setActiveWeeklyPlanTemplate(a.template!.id, false, opts(3500));
    expect(off.ok).toBe(true);
    expect(readWeeklyPlanStore(storage).templates.every((t) => !t.active)).toBe(true);
  });

  it('обновление/удаление, лимит шаблонов и честная запись (quota/read-back)', () => {
    const created = createWeeklyPlanTemplate(
      { name: 'База', startDate: '2026-01-05', endDate: '2026-01-11', days: sampleDays() },
      opts(1000),
    );
    const id = created.template!.id;
    const updated = updateWeeklyPlanTemplate(
      id,
      { name: 'База 2', startDate: '2026-01-06', endDate: '2026-01-12', active: true, days: [sampleDays()[1]] },
      opts(2000),
    );
    expect(updated.ok).toBe(true);
    expect(updated.template).toMatchObject({
      name: 'База 2',
      startDate: '2026-01-06',
      endDate: '2026-01-12',
      active: true,
    });
    expect(updated.template?.days).toHaveLength(1);
    expect(updateWeeklyPlanTemplate(id, { endDate: '2026-01-01' }, opts(2500)).error).toBe('dates');
    expect(updateWeeklyPlanTemplate(id, { name: '  ' }, opts(2600)).error).toBe('name');
    expect(updateWeeklyPlanTemplate('nope', { name: 'x' }, opts(2700)).error).toBe('not_found');
    expect(deleteWeeklyPlanTemplate('nope', opts(2800)).error).toBe('not_found');

    // персистентность + валидация чтения
    const read = readWeeklyPlanStoreResult(storage);
    expect(read.persisted).toBe(true);
    expect(read.damaged).toBe(false);
    expect(read.store.templates).toHaveLength(1);
    expect(read.store.templates[0].days[0].meals[0].items[0]).toMatchObject({
      id: 'salmon',
      amount: 150,
      kcal: 300,
      p: 30,
    });

    // quota → fail, стор не меняется
    storage.failNextSet = true;
    expect(updateWeeklyPlanTemplate(id, { name: 'X' }, opts(3000)).error).toBe('quota');
    storage.failNextSet = false;
    // silent ignore (read-back расхождение) → quota
    storage.silentIgnoreSet = true;
    expect(deleteWeeklyPlanTemplate(id, opts(3100)).error).toBe('quota');
    storage.silentIgnoreSet = false;
    expect(readWeeklyPlanStore(storage).templates[0].name).toBe('База 2');

    // лимит
    for (let i = readWeeklyPlanStore(storage).templates.length; i < WEEK_PLAN_MAX_TEMPLATES; i += 1) {
      expect(
        createWeeklyPlanTemplate(
          { name: `Шаблон ${i}`, startDate: '2026-01-05', endDate: '2026-01-11' },
          opts(4000 + i),
        ).ok,
      ).toBe(true);
    }
    expect(
      createWeeklyPlanTemplate({ name: 'Лишний', startDate: '2026-01-05', endDate: '2026-01-11' }, opts(5000)).error,
    ).toBe('limit');
  });

  it('валидация хранилища he_meal_plan_week_v1: битый JSON, лишние активные, битые позиции', () => {
    expect(WEEK_PLAN_STORAGE_KEY).toBe('he_meal_plan_week_v1');
    expect(readWeeklyPlanStoreResult(storage)).toMatchObject({ persisted: false, damaged: false });

    storage.map.set(WEEK_PLAN_STORAGE_KEY, '{битый json');
    const damaged = readWeeklyPlanStoreResult(storage);
    expect(damaged.damaged).toBe(true);
    expect(damaged.store.templates).toEqual([]);
    expect(readWeeklyPlanStore(storage).templates).toEqual([]);

    const raw = {
      version: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
      templates: [
        {
          id: 't1',
          name: 'Первый',
          startDate: '2026-01-05',
          endDate: '2026-01-11',
          active: true,
          days: [
            {
              dayIndex: 0,
              isTrainingDay: true,
              meals: [
                {
                  label: 'Завтрак',
                  items: [
                    { id: 'chicken', name: 'Курица', amount: 200, kcal: 330, p: 62, f: 7, c: 0, recipe_scale: 1.5 },
                    { id: 'bad', amount: 0, kcal: 10, p: 1, f: 0, c: 0 },
                    { id: 'rice', amount: 100, kcal: 340, p: 7, f: 1, c: 75, scale: 2 },
                  ],
                },
                { items: [] },
              ],
            },
          ],
        },
        {
          id: 't2',
          name: 'Второй',
          startDate: '2026-01-12',
          endDate: '2026-01-18',
          active: true,
          days: [],
        },
        { id: 't3', name: '', startDate: '2026-01-12', endDate: '2026-01-18', days: [] },
        { id: 't4', name: 'Кривые даты', startDate: '2026-01-12', endDate: '2026-01-01', days: [] },
      ],
    };
    storage.map.set(WEEK_PLAN_STORAGE_KEY, JSON.stringify(raw));
    const res = readWeeklyPlanStoreResult(storage);
    expect(res.damaged).toBe(false);
    expect(res.store.templates.map((t) => t.id)).toEqual(['t1', 't2']);
    const templates = res.store.templates;
    expect(templates[0].active).toBe(true);
    expect(templates[1].active).toBe(false); // второй активный погашен
    const items = templates[0].days[0].meals[0].items;
    expect(items.map((i) => i.id)).toEqual(['chicken', 'rice']);
    expect(items[0].recipe_scale).toBe(1.5);
    expect(items[1].recipe_scale).toBe(2);
    expect(templates[0].days[0].meals).toHaveLength(1);
  });
});

describe('автозаполнение дневника по недельному шаблону', () => {
  let storage: MockStorage;
  beforeEach(() => {
    storage = makeStorage();
  });

  it('шаблон + дата → позиции дневника, «следующий день», вне диапазона null, без мутации', () => {
    const created = createWeeklyPlanTemplate(
      { name: 'Неделя', startDate: '2026-01-05', endDate: '2026-01-11', active: true, days: sampleDays() },
      { storage, now: 1000 },
    );
    const tpl = created.template!;
    const snapshot = JSON.stringify(tpl);

    const day0 = buildWeeklyPlanDiaryAutofill(tpl, '2026-01-05');
    expect(day0).not.toBeNull();
    expect(day0!.dateISO).toBe('2026-01-05');
    expect(day0!.templateId).toBe(tpl.id);
    expect(day0!.dayIndex).toBe(0);
    expect(day0!.isTrainingDay).toBe(true);
    // приём без label маппится по type: lunch → Обед
    expect(Object.keys(day0!.meals)).toEqual(['Завтрак', 'Обед']);
    expect(day0!.meals['Завтрак']).toHaveLength(2);
    expect(day0!.meals['Завтрак'][0]).toMatchObject({
      name: 'Куриная грудка',
      qty: 200,
      kcal: 330,
      p: 62,
      f: 7.2,
      c: 0,
      foodId: 'chicken_breast',
      source: 'plan',
      time: '08:00',
    });
    expect(day0!.meals['Завтрак'][1].micros?.['fiber_g']).toBe(8.2);
    expect(day0!.positions).toHaveLength(3);
    expect(day0!.positions[2]).toMatchObject({ mealKey: 'Обед' });
    expect(day0!.totals).toMatchObject({ kcal: 1130, p: 82.5 });
    expect(day0!.totals.f).toBeCloseTo(13.4, 1);
    expect(day0!.totals.fiber).toBe(8.2);

    const next = buildWeeklyPlanDiaryAutofill(tpl, '2026-01-05', { nextDay: true });
    expect(next).not.toBeNull();
    expect(next!.dateISO).toBe('2026-01-06');
    expect(next!.dayIndex).toBe(1);
    expect(next!.isTrainingDay).toBe(false);
    expect(next!.meals['Обед']).toHaveLength(1);
    expect(next!.meals['Обед'][0]).toMatchObject({ name: 'Лосось', qty: 150, foodId: 'salmon' });

    // вне диапазона дат / null-шаблон / невалидная дата
    expect(buildWeeklyPlanDiaryAutofill(tpl, '2026-01-04')).toBeNull();
    expect(buildWeeklyPlanDiaryAutofill(tpl, '2026-01-12')).toBeNull();
    expect(buildWeeklyPlanDiaryAutofill(tpl, 'не дата')).toBeNull();
    expect(buildWeeklyPlanDiaryAutofill(null, '2026-01-05')).toBeNull();

    // чистая функция: шаблон не мутирован
    expect(JSON.stringify(tpl)).toBe(snapshot);
  });

  it('день без расписания в шаблоне → пустой autofill, дата в диапазоне', () => {
    const created = createWeeklyPlanTemplate(
      {
        name: 'Частичная',
        startDate: '2026-01-05',
        endDate: '2026-01-11',
        active: true,
        days: [sampleDays()[0]],
      },
      { storage, now: 2000 },
    );
    const emptyDay = buildWeeklyPlanDiaryAutofill(created.template!, '2026-01-07');
    expect(emptyDay).not.toBeNull();
    expect(emptyDay!.dayIndex).toBe(2);
    expect(emptyDay!.positions).toEqual([]);
    expect(emptyDay!.meals).toEqual({});
    expect(emptyDay!.totals).toEqual({ kcal: 0, p: 0, f: 0, c: 0, fiber: 0 });
  });
});

describe('recipe_scale: поле масштаба позиции и функции масштабирования', () => {
  it('getRecipeScale/normalizeRecipeScale: по умолчанию 1, алиас scale, невалидное → 1, клампы', () => {
    expect(getRecipeScale(undefined)).toBe(1);
    expect(getRecipeScale({})).toBe(1);
    expect(getRecipeScale({ recipe_scale: 1.5 })).toBe(1.5);
    expect(getRecipeScale({ scale: 2 })).toBe(2);
    expect(getRecipeScale({ recipe_scale: 2, scale: 5 })).toBe(2);
    expect(normalizeRecipeScale('1,25')).toBe(1.25);
    expect(normalizeRecipeScale(0)).toBe(1);
    expect(normalizeRecipeScale(-3)).toBe(1);
    expect(normalizeRecipeScale('abc')).toBe(1);
    expect(normalizeRecipeScale(1000)).toBe(20);
    expect(normalizeRecipeScale(0.0001)).toBe(0.05);
  });

  it('scaleRecipeMacros множит количество/КБЖУ/клетчатку/лейцин, не мутируя исходник', () => {
    const item = {
      id: 'chicken_breast',
      name: 'Куриная грудка',
      amount: 200,
      kcal: 330,
      p: 62,
      f: 7.2,
      c: 0,
      fiber: 1.2,
      leucine_mg: 4800,
      recipe_scale: 1,
    };
    const scaled = scaleRecipeMacros(item, 1.5);
    expect(scaled).toMatchObject({
      amount: 300,
      kcal: 495,
      p: 93,
      f: 10.8,
      c: 0,
      fiber: 1.8,
      leucine_mg: 7200,
    });
    expect(item.amount).toBe(200);
    expect(item.kcal).toBe(330);
  });

  it('applyRecipeScale устанавливает абсолютный масштаб идемпотентно и возвращает к базе при 1', () => {
    const base: MealItem = {
      id: 'rice',
      name: 'Рис',
      amount: 100,
      kcal: 340,
      p: 7,
      f: 1,
      c: 75,
      fiber: 1.2,
      role: 'carb_slow',
    };
    const half = applyRecipeScale(base, 0.5);
    expect(half).toMatchObject({ amount: 50, kcal: 170, p: 3.5, f: 0.5, c: 37.5, fiber: 0.6, recipe_scale: 0.5 });
    const twice = applyRecipeScale(half, 2);
    expect(twice).toMatchObject({ amount: 200, kcal: 680, p: 14, f: 2, c: 150, fiber: 2.4, recipe_scale: 2 });
    // идемпотентность: повторный вызов с тем же масштабом не меняет числа
    expect(applyRecipeScale(twice, 2)).toMatchObject({ amount: 200, kcal: 680, p: 14, recipe_scale: 2 });
    // сброс к базовой порции
    const back = applyRecipeScale(twice, 1);
    expect(back).toMatchObject({ amount: 100, kcal: 340, p: 7, f: 1, c: 75, fiber: 1.2, recipe_scale: 1 });
    // исходник не мутирован
    expect(base).toMatchObject({ amount: 100, kcal: 340 });
    expect(base.recipe_scale).toBeUndefined();
  });

  it('reconciler сохраняет и пропорционально обновляет recipe_scale при изменении порции', () => {
    const meals: ReconMeal[] = [
      {
        type: 'lunch',
        items: [
          { id: 'chicken', role: 'protein', amount: 200, kcal: 247, p: 46, f: 7, c: 0, recipe_scale: 2 },
          { id: 'rice', role: 'carb_slow', amount: 100, kcal: 349, p: 7, f: 1, c: 78 },
        ],
      },
    ];
    const r = reconcileDay(
      meals,
      { kcal: 300, p: 20, f: 5, c: 20 },
      { snap: (_it, g) => Math.round(g / 5) * 5, maxIter: 6 },
    );
    const chicken = r.meals[0].items.find((i) => i.id === 'chicken')!;
    expect(chicken.amount).not.toBe(200);
    expect(chicken.recipe_scale).toBeCloseTo(2 * (chicken.amount / 200), 2);
    // вход не мутирован
    expect(meals[0].items[0].recipe_scale).toBe(2);
    expect(meals[0].items[0].amount).toBe(200);
  });
});

// Проверка типа: стор шаблона сериализуем и читаем обратно (round-trip).
describe('WeeklyPlanStore round-trip', () => {
  it('serialize/read сохраняют шаблон и даты', () => {
    const storage = makeStorage();
    const created = createWeeklyPlanTemplate(
      { name: 'Раунд', startDate: '2026-03-02', endDate: '2026-03-08', active: true, days: sampleDays() },
      { storage, now: 1000 },
    );
    expect(created.ok).toBe(true);
    const store: WeeklyPlanStore = readWeeklyPlanStore(storage);
    expect(store.version).toBe(1);
    expect(store.templates[0].startDate).toBe('2026-03-02');
    expect(store.templates[0].endDate).toBe('2026-03-08');
  });
});
