import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localIsoDate } from '../../../core/local-date';
import { addDaysIso, collectNutrition, collectWidgetFoodCatalog } from '../widget-sync';
import { writeDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';
import { syncNutritionWidget, nutritionFoodsVersion, readFallbackSnapshot } from '../../../core/widget-bridge';
import { readDiaryV2 } from '../../screens/NutritionScreen_parts/diary-storage-v2';

beforeEach(() => {
  localStorage.clear();
});

describe('виджет «Питание» v2: умные чипы и каталог', () => {
  it('collectNutrition отдаёт quickGroups: обычный приём и «как вчера» с явным приёмом', () => {
    const today = localIsoDate();
    const y1 = addDaysIso(today, -1);
    const y2 = addDaysIso(today, -2);
    const breakfast = [
      { name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250 },
      { name: 'Кофе', kcal: 20, p: 1, f: 0, c: 2, qty: 200 },
    ];
    writeDiaryV2({
      [y1]: {
        meals: { Завтрак: breakfast, Обед: [{ name: 'Курица с рисом', kcal: 520, p: 45, f: 10, c: 60, qty: 350 }] },
      },
      [y2]: { meals: { Завтрак: breakfast } },
    } as any);
    const snap = collectNutrition();
    expect(snap.v).toBe(2);
    expect(snap.updatedAt).toBeGreaterThan(0);
    expect(Array.isArray(snap.quickGroups)).toBe(true);
    const usual = snap.quickGroups.filter((q) => q.group === 'usual');
    expect(usual.some((q) => q.name === 'Обычный завтрак' && q.meal === 'Завтрак')).toBe(true);
    const repeat = snap.quickGroups.filter((q) => q.group === 'repeat');
    expect(repeat.some((q) => q.name.startsWith('Как вчера') && q.meal === 'Обед')).toBe(true);
    expect(repeat.find((q) => q.meal === 'Обед')?.kcal).toBe(520);
    // legacy quick не сломан (избранное/недавние, до 6)
    expect(snap.quick.length).toBeLessThanOrEqual(6);
  });

  it('syncNutritionWidget клампит quickGroups до 12 и сохраняет v/updatedAt', async () => {
    const result = await syncNutritionWidget({
      kcal: 100,
      targetKcal: 2000,
      protein: 10,
      fat: 5,
      carbs: 20,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 0,
      waterTargetMl: 2000,
      quick: [{ name: 'Чип', kcal: 100, p: 1, f: 1, c: 1 }],
      quickGroups: [
        ...Array.from({ length: 15 }, (_, i) => ({
          name: `Обычный приём ${i}`,
          kcal: 100,
          p: 1,
          f: 1,
          c: 1,
          group: 'usual' as const,
          meal: 'Завтрак',
        })),
        { name: '  ', kcal: 0, p: 0, f: 0, c: 0, group: 'repeat' as const },
      ],
    });
    expect(result).toBe(false);
    const snap = readFallbackSnapshot('nutrition') as any;
    expect(snap.v).toBe(2);
    expect(typeof snap.updatedAt).toBe('number');
    expect(snap.quickGroups).toHaveLength(12);
    expect(snap.quickGroups.every((q: any) => q.name.trim().length > 0)).toBe(true);
    expect(snap.quickGroups[0].meal).toBe('Завтрак');
  });

  it('единый каталог виджета включает RU_RETAIL (ВкусВилл/Bombbar), свои продукты и FOOD_DB', () => {
    localStorage.setItem(
      'custom_foods_v1',
      JSON.stringify([
        {
          id: 'custom:my-cottage',
          name: 'Мой творог',
          kcal: 100,
          protein: 18,
          fat: 2,
          carbs: 2,
          fiber: 0,
          category: 'dairy',
          servingSize: '200 г',
        },
      ]),
    );
    const catalog = collectWidgetFoodCatalog();
    expect(catalog.some((f) => f.name === 'Мой творог' && f.portionG === 200 && f.source === 'custom')).toBe(true);
    expect(catalog.some((f) => /Bombbar/i.test(f.name) && f.brand)).toBe(true);
    expect(catalog.some((f) => /ВкусВилл/i.test(f.name) && f.source === 'ru_retail')).toBe(true);
    expect(catalog.some((f) => f.source === 'db')).toBe(true);
    expect(catalog.every((f) => f.name.length <= 64 && f.kcal >= 0 && f.kcal <= 900)).toBe(true);
    // Версия каталога меняется при изменении состава/бренда.
    const v1 = nutritionFoodsVersion(catalog);
    const v2 = nutritionFoodsVersion([...catalog, { name: 'Новый продукт', kcal: 1, p: 0, f: 0, c: 0 }]);
    expect(v2).not.toBe(v1);
    expect(v1.startsWith('v3|')).toBe(true);
  });

  it('nutritionFoodsVersion меняется при правке макросов/алиасов/порции/источника', () => {
    const base = [
      {
        id: 'f1',
        name: 'Творог',
        kcal: 100,
        p: 16,
        f: 5,
        c: 3,
        aliases: ['творог'],
        portionG: 100,
        servingLabel: '100 г',
        category: 'dairy',
        source: 'db',
      },
    ];
    const v0 = nutritionFoodsVersion(base);
    const variants = [
      { ...base[0], kcal: 101 },
      { ...base[0], p: 17 },
      { ...base[0], f: 6 },
      { ...base[0], c: 4 },
      { ...base[0], aliases: ['творог', 'творожок'] },
      { ...base[0], portionG: 200 },
      { ...base[0], servingLabel: '200 г' },
      { ...base[0], category: 'protein' },
      { ...base[0], source: 'custom' },
    ];
    for (const item of variants) {
      expect(nutritionFoodsVersion([item])).not.toBe(v0);
    }
  });

  it('syncAllWidgets передаёт quickGroups в нативный syncNutrition', async () => {
    const today = localIsoDate();
    const y1 = addDaysIso(today, -1);
    const y2 = addDaysIso(today, -2);
    const breakfast = [{ name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250 }];
    writeDiaryV2({
      [y1]: { meals: { Завтрак: breakfast } },
      [y2]: { meals: { Завтрак: breakfast } },
    } as any);

    const syncNutrition = vi.fn(async () => ({ ok: true }));
    vi.resetModules();
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
      registerPlugin: () => ({
        drainQueue: async () => ({ items: '[]', count: 0 }),
        drainWorkoutQueue: async () => ({ items: '[]', count: 0 }),
        ackWorkoutQueue: async () => ({ ok: true, queue: 0 }),
        syncTraining: async () => ({ ok: true }),
        syncWorkout: async () => ({ ok: true }),
        syncCompliance: async () => ({ ok: true }),
        syncNutrition,
        syncNutritionFoods: async () => ({ ok: true }),
        syncCalendar: async () => ({ ok: true }),
        syncNotes: async () => ({ ok: true }),
      }),
    }));
    try {
      const { syncAllWidgets } = await import('../widget-sync');
      const res = await syncAllWidgets();
      expect(res.nutritionOk).toBe(true);
      expect(syncNutrition).toHaveBeenCalledTimes(1);
      const payload = syncNutrition.mock.calls[0][0] as any;
      expect(Array.isArray(payload.quickGroups)).toBe(true);
      expect(payload.quickGroups.some((q: any) => q.group === 'usual' && q.name === 'Обычный завтрак')).toBe(true);
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.resetModules();
    }
  });
});
