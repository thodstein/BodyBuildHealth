import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearFoodOfflineShard,
  deleteIdbCache,
  getLoadedFoodShard,
  loadFoodOfflineShard,
  readIdbCache,
  searchFoodOfflineShard,
  writeIdbCache,
  type FoodShardItem,
} from '../food-offline-shard';

const LEGACY_KEY = 'he_food_shard_v1';

const makeItem = (overrides: Partial<FoodShardItem> = {}): FoodShardItem => ({
  id: 'ru:1',
  name: 'Творог Савушкин 5%',
  brand: 'Савушкин',
  kcal: 121,
  protein: 16,
  fat: 5,
  carbs: 3,
  ...overrides,
});

beforeEach(async () => {
  vi.unstubAllGlobals();
  localStorage.removeItem(LEGACY_KEY);
  await clearFoodOfflineShard();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('food-offline-shard', () => {
  it('загружает шард через fetch, санитизирует и ищет по нему', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          id: 'ru:1',
          name: 'Творог Савушкин 5%',
          brand: 'Савушкин',
          kcal: 121,
          protein: 16,
          fat: 5,
          carbs: 3,
          aliases: ['творог'],
        },
        { name: 'Мусор', kcal: 2000 },
        // Неполные КБЖУ не превращаются в нули — строка отбрасывается.
        { id: 'ru:3', name: 'Без белков', kcal: 100, fat: 2, carbs: 3 },
        { id: 'ru:2', name: 'Овсянка', kcal: 350, protein: 12, fat: 6, carbs: 60, source: 'off' },
      ],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items).toHaveLength(2);
    expect(getLoadedFoodShard()).toHaveLength(2);
    expect(searchFoodOfflineShard('савушкин')[0].name).toContain('Савушкин');
    expect(searchFoodOfflineShard('овсянка')[0].name).toBe('Овсянка');
    // Свежий шард сохраняется в IndexedDB и не пишется в localStorage.
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    const cached = await readIdbCache();
    expect(cached?.map((x) => x.id)).toEqual(['ru:1', 'ru:2']);
    // Второй вызов берёт кэш из памяти, без сети.
    const again = await loadFoodOfflineShard({ fetcher });
    expect(again).toHaveLength(2);
    expect((fetcher as any).mock.calls.length).toBe(1);
  });

  it('строгая санитизация: null/пустые строки/булевы/объекты не превращаются в 0', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        // Обязательные макросы: явный null, пустая/пробельная строка, boolean, массив, объект.
        { id: 'null-protein', name: 'Белок null', kcal: 100, protein: null, fat: 2, carbs: 3 },
        { id: 'empty-kcal', name: 'Калории пустые', kcal: '', protein: 10, fat: 2, carbs: 3 },
        { id: 'ws-protein', name: 'Белок пробелы', kcal: 100, protein: '   ', fat: 2, carbs: 3 },
        { id: 'bool-fat', name: 'Жир boolean', kcal: 100, protein: 10, fat: true, carbs: 3 },
        { id: 'arr-carbs', name: 'Углеводы массив', kcal: 100, protein: 10, fat: 2, carbs: [3] },
        { id: 'obj-kcal', name: 'Калории объект', kcal: {}, protein: 10, fat: 2, carbs: 3 },
        { id: 'nan-kcal', name: 'Калории NaN', kcal: Number.NaN, protein: 10, fat: 2, carbs: 3 },
        { id: 'inf-fat', name: 'Жир Infinity', kcal: 100, protein: 10, fat: Number.POSITIVE_INFINITY, carbs: 3 },
        { id: 'neg-carbs', name: 'Отрицательные углеводы', kcal: 100, protein: 10, fat: 2, carbs: -1 },
        // Необязательные поля с мусором опускаются, а не обнуляются.
        {
          id: 'ws-fiber',
          name: 'Творог',
          kcal: 121,
          protein: 16,
          fat: 5,
          carbs: 3,
          fiber: '   ',
          defaultPortion: true,
        },
        {
          id: 'null-optional',
          name: 'Кефир',
          kcal: 40,
          protein: 3,
          fat: 1,
          carbs: 4,
          fiber: null,
          defaultPortion: null,
        },
        {
          id: 'empty-portion',
          name: 'Йогурт',
          kcal: 70,
          protein: 5,
          fat: 2,
          carbs: 8,
          fiber: false,
          defaultPortion: '',
        },
      ],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items.map((x) => x.id)).toEqual(['ws-fiber', 'null-optional', 'empty-portion']);
    for (const item of items) {
      expect(item).not.toHaveProperty('fiber');
      expect(item).not.toHaveProperty('defaultPortion');
    }
  });

  it('строгая санитизация: числовые строки и числа принимаются', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          id: 'numeric-strings',
          name: 'Числовые строки',
          kcal: '121',
          protein: '16.5',
          fat: '5',
          carbs: '3',
          fiber: '2',
          defaultPortion: '80',
        },
        {
          id: 'numeric-strings-spaces',
          name: 'Пробелы вокруг чисел',
          kcal: ' 40 ',
          protein: ' 3 ',
          fat: '1',
          carbs: '4',
          fiber: ' 0 ',
          defaultPortion: ' 250 ',
        },
        { id: 'plain-numbers', name: 'Числа', kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, defaultPortion: 0 },
      ],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ kcal: 121, protein: 16.5, fat: 5, carbs: 3, fiber: 2, defaultPortion: 80 });
    expect(items[1]).toMatchObject({ kcal: 40, protein: 3, fat: 1, carbs: 4, fiber: 0, defaultPortion: 250 });
    // Ноль — валидное число для КБЖУ/клетчатки, но не для порции (> 0).
    expect(items[2]).toMatchObject({ kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 });
    expect(items[2]).not.toHaveProperty('defaultPortion');
  });

  it('порция defaultPortion: > 2000 г отбрасывается, 250 и 2000 сохраняются', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          id: 'portion-5000',
          name: 'Упаковка 5 кг',
          kcal: 100,
          protein: 5,
          fat: 2,
          carbs: 10,
          defaultPortion: 5000,
        },
        {
          id: 'portion-250',
          name: 'Порция 250 г',
          kcal: 100,
          protein: 5,
          fat: 2,
          carbs: 10,
          defaultPortion: 250,
        },
        {
          id: 'portion-2000',
          name: 'Порция 2000 г',
          kcal: 100,
          protein: 5,
          fat: 2,
          carbs: 10,
          defaultPortion: 2000,
        },
      ],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items.map((x) => x.id)).toEqual(['portion-5000', 'portion-250', 'portion-2000']);
    expect(items[0]).not.toHaveProperty('defaultPortion');
    expect(items[1]).toMatchObject({ defaultPortion: 250 });
    expect(items[2]).toMatchObject({ defaultPortion: 2000 });
  });

  it('сеть упала → пустой массив, без исключения', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    await expect(loadFoodOfflineShard({ fetcher })).resolves.toEqual([]);
    expect(searchFoodOfflineShard('творог')).toEqual([]);
    expect(await readIdbCache()).toBeNull();
  });

  it('использует IndexedDB-кэш без обращения к сети', async () => {
    expect(await writeIdbCache([makeItem({ id: 'idb:1', name: 'Гречка отварная' })])).toBe(true);
    const fetcher = vi.fn(async () => {
      throw new Error('network must not be called');
    }) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Гречка отварная');
    expect((fetcher as any).mock.calls.length).toBe(0);
    expect(getLoadedFoodShard()?.[0].name).toBe('Гречка отварная');
  });

  it('мигрирует legacy-кэш из localStorage в IndexedDB и убирает legacy-ключ', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ v: 2, items: [makeItem({ id: 'legacy:1', name: 'Гречка' })] }));
    const fetcher = vi.fn(async () => {
      throw new Error('network must not be called');
    }) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Гречка');
    expect((fetcher as any).mock.calls.length).toBe(0);
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    const cached = await readIdbCache();
    expect(cached?.[0].name).toBe('Гречка');
  });

  it('устаревший legacy-кэш игнорируется, свежий шард пишется в IDB, а не в localStorage', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ v: 1, items: [makeItem({ id: 'old:1', name: 'Старый шард' })] }));
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [makeItem({ id: 'fresh:1', name: 'Новый шард' })],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items[0].name).toBe('Новый шард');
    expect((fetcher as any).mock.calls.length).toBe(1);
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect((await readIdbCache())?.[0].name).toBe('Новый шард');
  });

  it('force обходит кэш и обновляет IndexedDB', async () => {
    const first = vi.fn(async () => ({
      ok: true,
      json: async () => [makeItem({ id: 'v1', name: 'Версия 1' })],
    })) as unknown as typeof fetch;
    await loadFoodOfflineShard({ fetcher: first });
    const second = vi.fn(async () => ({
      ok: true,
      json: async () => [makeItem({ id: 'v2', name: 'Версия 2' })],
    })) as unknown as typeof fetch;
    const fresh = await loadFoodOfflineShard({ fetcher: second, force: true });
    expect(fresh[0].name).toBe('Версия 2');
    expect((second as any).mock.calls.length).toBe(1);
    expect((await readIdbCache())?.[0].name).toBe('Версия 2');
  });

  it('без IndexedDB читает legacy-кэш и не теряет его при неудачной миграции', async () => {
    vi.stubGlobal('indexedDB', undefined);
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ v: 2, items: [makeItem({ id: 'legacy:2', name: 'Овсянка' })] }));
    expect(await readIdbCache()).toBeNull();
    expect(await writeIdbCache([makeItem()])).toBe(false);
    expect(await deleteIdbCache()).toBe(false);
    const fetcher = vi.fn(async () => {
      throw new Error('network must not be called');
    }) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items[0].name).toBe('Овсянка');
    expect((fetcher as any).mock.calls.length).toBe(0);
    expect(localStorage.getItem(LEGACY_KEY)).not.toBeNull();
  });

  it('ошибка открытия IndexedDB не ломает загрузку через сеть', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('SecurityError');
      },
    });
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [makeItem({ id: 'net:1', name: 'Из сети' })],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items[0].name).toBe('Из сети');
    expect(await readIdbCache()).toBeNull();
  });

  it('clearFoodOfflineShard удаляет память, IndexedDB и legacy-ключ', async () => {
    await writeIdbCache([makeItem()]);
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ v: 2, items: [makeItem()] }));
    await clearFoodOfflineShard();
    expect(getLoadedFoodShard()).toBeNull();
    expect(await readIdbCache()).toBeNull();
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('clear без await не даёт следующей загрузке прочитать старый IDB-кэш', async () => {
    await writeIdbCache([makeItem({ id: 'stale', name: 'Старый кэш' })]);
    clearFoodOfflineShard();
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [],
    })) as unknown as typeof fetch;
    const items = await loadFoodOfflineShard({ fetcher });
    expect(items).toEqual([]);
    expect((fetcher as any).mock.calls.length).toBe(1);
  });

  it('запись в IndexedDB ограничена 3500 позициями', async () => {
    const many = Array.from({ length: 3501 }, (_, i) => makeItem({ id: `ru:${i}`, name: `Продукт ${i}` }));
    expect(await writeIdbCache(many)).toBe(true);
    expect(await readIdbCache()).toHaveLength(3500);
  });
});
