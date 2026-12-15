import { describe, it, expect } from 'vitest';
import { mergeNutritionDiaryV2 } from '../cloud-kv';

describe('Wave T4: cloud-kv per-date nutrition_diary_v2 merge', () => {
  it('preserves offline entries from both devices across overlapping and distinct dates without duplicates', () => {
    const remote = JSON.stringify({
      '2026-12-10': {
        meals: {
          Завтрак: [{ name: 'Овсянка', qty: 80, kcal: 280, planTag: 'plan:2026-12-10:Завтрак:oats:80' }],
        },
      },
      '2026-12-11': {
        meals: {
          Обед: [{ name: 'Лосось', qty: 150, kcal: 310 }],
        },
      },
    });

    const local = JSON.stringify({
      '2026-12-10': {
        meals: {
          Завтрак: [{ name: 'Овсянка', qty: 80, kcal: 280, planTag: 'plan:2026-12-10:Завтрак:oats:80' }],
          Ужин: [{ name: 'Куриная грудка', qty: 200, kcal: 220 }],
        },
      },
      '2026-12-12': {
        meals: {
          Перекус: [{ name: 'Яблоко', qty: 150, kcal: 78 }],
        },
      },
    });

    const { text, changedFromRemote } = mergeNutritionDiaryV2(local, remote);
    expect(changedFromRemote).toBe(true);
    const parsed = JSON.parse(text);

    expect(parsed['2026-12-10'].meals.Завтрак).toHaveLength(1);
    expect(parsed['2026-12-10'].meals.Ужин).toHaveLength(1);
    expect(parsed['2026-12-11'].meals.Обед).toHaveLength(1);
    expect(parsed['2026-12-12'].meals.Перекус).toHaveLength(1);
  });

  it('reports changedFromRemote=false when local is a strict subset of remote', () => {
    const remote = JSON.stringify({
      '2026-12-10': {
        meals: {
          Завтрак: [{ name: 'Яйца', qty: 110, kcal: 170 }],
        },
      },
    });
    const local = JSON.stringify({
      '2026-12-10': {
        meals: {
          Завтрак: [{ name: 'Яйца', qty: 110, kcal: 170 }],
        },
      },
    });
    const { changedFromRemote } = mergeNutritionDiaryV2(local, remote);
    expect(changedFromRemote).toBe(false);
  });
});
