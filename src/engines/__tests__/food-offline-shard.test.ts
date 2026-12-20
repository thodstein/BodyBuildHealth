import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearFoodOfflineShard,
  getLoadedFoodShard,
  loadFoodOfflineShard,
  searchFoodOfflineShard,
} from '../food-offline-shard';

beforeEach(() => {
  clearFoodOfflineShard();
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
    // Второй вызов берёт кэш из памяти, без сети.
    const again = await loadFoodOfflineShard({ fetcher });
    expect(again).toHaveLength(2);
    expect((fetcher as any).mock.calls.length).toBe(1);
  });
  it('сеть упала → пустой массив, без исключения', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    await expect(loadFoodOfflineShard({ fetcher })).resolves.toEqual([]);
    expect(searchFoodOfflineShard('творог')).toEqual([]);
  });
});
