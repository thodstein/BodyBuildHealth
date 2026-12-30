import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repeatItemKey } from '../../../ui/screens/NutritionScreen_parts/diary/diary-quick-repeat';
import {
  buildQuickAddBatch,
  commitQuickFoodItems,
  quickAddDedupeKey,
  sanitizeQuickFoodItem,
  type QuickDiaryData,
  type QuickFoodItem,
} from '../food-quick-add.engine';

const item = (over: Partial<QuickFoodItem> = {}): QuickFoodItem => ({
  name: 'Яйцо куриное целое',
  kcal: 165,
  p: 12.6,
  f: 11,
  c: 0.7,
  qty: 120,
  foodId: 'egg_whole',
  ...over,
});

function createFakeStore(initial: QuickDiaryData = {}) {
  let data: QuickDiaryData = JSON.parse(JSON.stringify(initial)) as QuickDiaryData;
  let failWith: unknown = null;
  let persist = true;
  const write = vi.fn((next: QuickDiaryData) => {
    if (failWith) throw failWith;
    if (persist) data = JSON.parse(JSON.stringify(next)) as QuickDiaryData;
  });
  return {
    read: () => data,
    write,
    snapshot: () => data,
    fail: (e: unknown) => {
      failWith = e;
    },
    setPersist: (value: boolean) => {
      persist = value;
    },
  };
}

describe('food-quick-add: слой движка без UI-импортов', () => {
  it('движок не импортирует ui/screens (read/write инжектятся вызывающим)', () => {
    const src = readFileSync(resolve(__dirname, '..', 'food-quick-add.engine.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*ui\//);
    expect(src).not.toMatch(/import[^;]*from\s+['"][^'"]*(?:diary-storage|NutritionScreen_parts)/);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports).toEqual(['../../core/local-date']);
  });
});

describe('food-quick-add: sanitizeQuickFoodItem', () => {
  it('обрезает имя, клампит отрицательные числа в 0, чистит опциональные поля', () => {
    const res = sanitizeQuickFoodItem({
      name: '  Творог 5%  ',
      kcal: -10,
      p: 16,
      f: -2,
      c: 3,
      qty: 200,
      foodId: '  cottage_cheese_5 ',
      category: ' ',
      micros: { calcium: 120, bad: Number.NaN, neg: -5 },
      barcode: '',
      source: ' nl ',
      time: '09:05',
      foodState: 'raw',
    });
    expect(res).toEqual({
      name: 'Творог 5%',
      kcal: 0,
      p: 16,
      f: 0,
      c: 3,
      qty: 200,
      foodId: 'cottage_cheese_5',
      micros: { calcium: 120, neg: 0 },
      source: 'nl',
      time: '09:05',
      foodState: 'raw',
    });
    // Возвращается новая копия, а не тот же объект.
    const raw = { name: 'Банан', kcal: 90, p: 1, f: 0, c: 23, micros: { k: 400 } };
    const clean = sanitizeQuickFoodItem(raw);
    expect(clean).not.toBe(raw);
    expect(clean?.micros).not.toBe(raw.micros);
  });

  it('отбрасывает невалидные: NaN/Infinity, пустое имя, не-объект, отсутствующие КБЖУ', () => {
    expect(sanitizeQuickFoodItem(null)).toBeNull();
    expect(sanitizeQuickFoodItem('строка')).toBeNull();
    expect(sanitizeQuickFoodItem([])).toBeNull();
    expect(sanitizeQuickFoodItem({ name: '   ', kcal: 10, p: 1, f: 1, c: 1 })).toBeNull();
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: Number.NaN, p: 1, f: 1, c: 1 })).toBeNull();
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: 10, p: Number.POSITIVE_INFINITY, f: 1, c: 1 })).toBeNull();
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: 10, p: 1, f: 1 })).toBeNull();
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: '10', p: 1, f: 1, c: 1 })).toBeNull();
  });

  it('отрицательный и NaN qty не ломают запись: отрицательный → 0, NaN → поле опущено', () => {
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: 1, p: 0, f: 0, c: 0, qty: -3 })?.qty).toBe(0);
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: 1, p: 0, f: 0, c: 0, qty: Number.NaN })).not.toHaveProperty('qty');
    expect(sanitizeQuickFoodItem({ name: 'X', kcal: 1, p: 0, f: 0, c: 0, qty: 120.6 })?.qty).toBe(121);
  });
});

describe('food-quick-add: quickAddDedupeKey согласован с repeatItemKey', () => {
  it('имя+количество+foodId: число и старая строка «100 г» — одна порция', () => {
    expect(quickAddDedupeKey({ name: ' Яйца ', qty: 100 })).toBe(quickAddDedupeKey({ name: 'яйца', qty: '100 г' }));
    expect(quickAddDedupeKey({ name: 'Яйца', qty: 100 })).not.toBe(quickAddDedupeKey({ name: 'Яйца', qty: 150 }));
    expect(quickAddDedupeKey({ name: 'Яйца', qty: 100, foodId: 'egg_whole' })).not.toBe(
      quickAddDedupeKey({ name: 'Яйца', qty: 100 }),
    );
    expect(quickAddDedupeKey(null)).toBe('');
  });

  it('совпадает с repeatItemKey на нескольких входах, включая legacy-строки', () => {
    const cases: Array<{ name?: unknown; qty?: unknown; foodId?: unknown }> = [
      { name: ' Яйца ', qty: '100 Г' },
      { name: 'Творог 5%', qty: 200, foodId: 'cottage_cheese_5' },
      { name: 'Банан', qty: 118.4, foodId: 'banana' },
      { name: 'Кофе', qty: '200 мл' },
      { name: 'Хлеб' },
    ];
    for (const c of cases) {
      expect(quickAddDedupeKey(c)).toBe(repeatItemKey(c));
    }
  });
});

describe('food-quick-add: buildQuickAddBatch', () => {
  it('отбрасывает существующие позиции и дубли внутри пачки, считая duplicates', () => {
    const existing = [item()];
    const candidates = [
      item(),
      item({ name: 'Банан', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 118, foodId: 'banana' }),
      item({ name: 'Банан', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 118, foodId: 'banana' }),
      item({ name: 'Творог 5%', qty: 200, foodId: 'cottage_cheese_5' }),
    ];
    const batch = buildQuickAddBatch(existing, candidates);
    expect(batch.toAdd.map((x) => x.name)).toEqual(['Банан', 'Творог 5%']);
    expect(batch.duplicates).toBe(2);
  });

  it('та же позиция с другим количеством — не дубль', () => {
    const existing = [item({ qty: 120 })];
    const batch = buildQuickAddBatch(existing, [item({ qty: 240 })]);
    expect(batch.toAdd).toHaveLength(1);
    expect(batch.duplicates).toBe(0);
  });

  it('не мутирует входные массивы и объекты; возвращает копии', () => {
    const existing = [item({ micros: { zinc: 1 } })];
    const candidate = item({ name: 'Яблоко', kcal: 94, p: 0.5, f: 0.3, c: 25, qty: 180, foodId: 'apple' });
    const existingSnapshot = JSON.parse(JSON.stringify(existing));
    const candidatesSnapshot = JSON.parse(JSON.stringify([candidate]));
    const batch = buildQuickAddBatch(existing, [candidate]);
    expect(batch.toAdd).toHaveLength(1);
    expect(batch.toAdd[0]).not.toBe(candidate);
    batch.toAdd[0].name = 'Изменено';
    expect(candidate.name).toBe('Яблоко');
    expect(existing).toEqual(existingSnapshot);
    expect([candidate]).toEqual(candidatesSnapshot);
  });

  it('невалидные кандидаты (NaN/пустое имя) отбрасываются и не считаются дублями', () => {
    const batch = buildQuickAddBatch(
      [],
      [
        item({ name: '   ' }),
        item({ kcal: Number.NaN }),
        item({ name: 'Овсянка', kcal: 300, p: 10, f: 5, c: 50, qty: 80, foodId: 'oats' }),
      ],
    );
    expect(batch.toAdd).toHaveLength(1);
    expect(batch.toAdd[0].name).toBe('Овсянка');
    expect(batch.duplicates).toBe(0);
  });

  it('пустые/undefined входы не падают', () => {
    expect(buildQuickAddBatch(undefined, undefined)).toEqual({ toAdd: [], duplicates: 0 });
    expect(buildQuickAddBatch([], [])).toEqual({ toAdd: [], duplicates: 0 });
  });
});

describe('food-quick-add: commitQuickFoodItems', () => {
  it('создаёт день и приём с нуля, пишет одной копией и сохраняет чужие данные', () => {
    const initial: QuickDiaryData = {
      '2026-12-29': {
        meals: { Завтрак: [item({ name: 'Овсянка', foodId: 'oats' })] },
        mealNotes: { Завтрак: 'кафе' },
      },
    };
    const origin = JSON.parse(JSON.stringify(initial)) as QuickDiaryData;
    const store = createFakeStore(initial);

    const res = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [item(), item({ name: 'Банан', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 118, foodId: 'banana' })],
      read: store.read,
      write: store.write,
    });

    expect(res).toEqual({ ok: true, added: 2, duplicates: 0 });
    expect(store.write).toHaveBeenCalledTimes(1);
    const saved = store.snapshot();
    expect(saved['2026-12-29']).toEqual(initial['2026-12-29']);
    expect(saved['2026-12-30'].meals['Завтрак']).toHaveLength(2);
    expect(saved['2026-12-30'].meals['Завтрак'][1]).toMatchObject({ name: 'Банан', kcal: 105, qty: 118 });
    // Входные данные не мутированы.
    expect(initial).toEqual(origin);
    // write получил новый объект, а не тот же, что вернул read.
    const written = store.write.mock.calls[0][0];
    expect(written).not.toBe(initial);
    expect(written['2026-12-29']).not.toBe(initial['2026-12-29']);
    expect(initial['2026-12-29'].meals['Завтрак']).toHaveLength(1);
  });

  it('дубли существующих и внутри пачки не добавляются; повтор → added 0, write не зовётся', () => {
    const store = createFakeStore({
      '2026-12-30': { meals: { Завтрак: [item()] } },
    });
    const first = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [
        item(),
        item({ name: 'Банан', foodId: 'banana', qty: 118 }),
        item({ name: 'Банан', foodId: 'banana', qty: 118 }),
      ],
      read: store.read,
      write: store.write,
    });
    expect(first).toEqual({ ok: true, added: 1, duplicates: 2 });
    expect(store.snapshot()['2026-12-30'].meals['Завтрак']).toHaveLength(2);

    store.write.mockClear();
    const second = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [item(), item({ name: 'Банан', foodId: 'banana', qty: 118 })],
      read: store.read,
      write: store.write,
    });
    expect(second).toEqual({ ok: true, added: 0, duplicates: 2 });
    expect(store.write).not.toHaveBeenCalled();
    expect(store.snapshot()['2026-12-30'].meals['Завтрак']).toHaveLength(2);
  });

  it('разные приёмы и даты не конфликтуют: та же позиция в другой приём/день добавляется', () => {
    const store = createFakeStore({
      '2026-12-30': { meals: { Завтрак: [item()] } },
    });
    const dinner = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Ужин',
      items: [item()],
      read: store.read,
      write: store.write,
    });
    expect(dinner).toEqual({ ok: true, added: 1, duplicates: 0 });
    const tomorrow = commitQuickFoodItems({
      dateISO: '2026-12-31',
      meal: 'Завтрак',
      items: [item()],
      read: store.read,
      write: store.write,
    });
    expect(tomorrow).toEqual({ ok: true, added: 1, duplicates: 0 });
    const saved = store.snapshot();
    expect(saved['2026-12-30'].meals['Завтрак']).toHaveLength(1);
    expect(saved['2026-12-30'].meals['Ужин']).toHaveLength(1);
    expect(saved['2026-12-31'].meals['Завтрак']).toHaveLength(1);
  });

  it('пустой/невалидный ввод не пишет: added 0, duplicates 0; имя приёма тримится', () => {
    const store = createFakeStore({});
    const empty = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Ужин',
      items: [item({ name: '  ', kcal: Number.NaN })],
      read: store.read,
      write: store.write,
    });
    expect(empty).toEqual({ ok: true, added: 0, duplicates: 0 });
    expect(store.write).not.toHaveBeenCalled();

    const res = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: '  До тренировки  ',
      items: [item()],
      read: store.read,
      write: store.write,
    });
    expect(res).toEqual({ ok: true, added: 1, duplicates: 0 });
    expect(store.snapshot()['2026-12-30'].meals['До тренировки']).toHaveLength(1);
  });

  it('невалидная дата/приём/аргументы → {ok:false,error:"invalid"}, write не вызывается', () => {
    const store = createFakeStore({});
    for (const badDate of ['2026-02-31', '2026-13-99', '2026-2-3', '', 'not-a-date', '2026-12-30T00:00:00Z']) {
      const res = commitQuickFoodItems({
        dateISO: badDate,
        meal: 'Завтрак',
        items: [item()],
        read: store.read,
        write: store.write,
      });
      expect(res, badDate).toEqual({ ok: false, error: 'invalid' });
    }
    for (const badMeal of ['', '   ', null as unknown as string, undefined as unknown as string]) {
      const res = commitQuickFoodItems({
        dateISO: '2026-12-30',
        meal: badMeal,
        items: [item()],
        read: store.read,
        write: store.write,
      });
      expect(res, String(badMeal)).toEqual({ ok: false, error: 'invalid' });
    }
    const badItems = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: null as unknown as QuickFoodItem[],
      read: store.read,
      write: store.write,
    });
    expect(badItems).toEqual({ ok: false, error: 'invalid' });
    const badWriter = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [item()],
      read: store.read,
      write: null as unknown as (data: QuickDiaryData) => void,
    });
    expect(badWriter).toEqual({ ok: false, error: 'invalid' });
    expect(store.write).not.toHaveBeenCalled();
    expect(store.snapshot()).toEqual({});
  });

  it('квота localStorage (DOMException/StorageQuotaError/имя) → quota, данные не меняются', () => {
    const cases: unknown[] = [
      new DOMException('quota', 'QuotaExceededError'),
      Object.assign(new Error('quota'), { name: 'StorageQuotaError' }),
      Object.assign(new Error('quota'), { name: 'QuotaExceededError' }),
    ];
    for (const err of cases) {
      const store = createFakeStore({});
      store.fail(err);
      const res = commitQuickFoodItems({
        dateISO: '2026-12-30',
        meal: 'Завтрак',
        items: [item()],
        read: store.read,
        write: store.write,
      });
      expect(res).toEqual({ ok: false, error: 'quota' });
      expect(store.snapshot()).toEqual({});
    }
  });

  it('прочая ошибка write → write; read-back провал (no-op/частичная запись) → write', () => {
    const failed = createFakeStore({});
    failed.fail(new Error('boom'));
    expect(
      commitQuickFoodItems({
        dateISO: '2026-12-30',
        meal: 'Завтрак',
        items: [item()],
        read: failed.read,
        write: failed.write,
      }),
    ).toEqual({ ok: false, error: 'write' });

    // write молча ничего не сохранил (no-op) → read-back не находит позицию.
    const noop = createFakeStore({});
    noop.setPersist(false);
    expect(
      commitQuickFoodItems({
        dateISO: '2026-12-30',
        meal: 'Завтрак',
        items: [item()],
        read: noop.read,
        write: noop.write,
      }),
    ).toEqual({ ok: false, error: 'write' });
    expect(noop.snapshot()).toEqual({});

    // частичная запись (сохранилась только последняя позиция) → write.
    const stored: QuickDiaryData = {};
    const res = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [item(), item({ name: 'Банан', kcal: 105, p: 1.3, f: 0.4, c: 27, qty: 118, foodId: 'banana' })],
      read: () => stored,
      write: (next) => {
        const list = next['2026-12-30'].meals['Завтрак'];
        stored['2026-12-30'] = { meals: { Завтрак: [list[list.length - 1]] } };
      },
    });
    expect(res).toEqual({ ok: false, error: 'write' });
  });

  it('read, бросивший исключение, не пробрасывается наружу', () => {
    const res = commitQuickFoodItems({
      dateISO: '2026-12-30',
      meal: 'Завтрак',
      items: [item()],
      read: () => {
        throw new Error('storage broken');
      },
      write: vi.fn(),
    });
    expect(res).toEqual({ ok: false, error: 'write' });
  });
});
