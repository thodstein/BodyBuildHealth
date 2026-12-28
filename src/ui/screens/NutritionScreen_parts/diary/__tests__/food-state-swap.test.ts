import { describe, expect, it } from 'vitest';
import { FOOD_STATE_SWAP_PAIRS, findFoodStateCounterpart, resolveFoodStateFor } from '../food-state-swap';

describe('food-state-swap: явные пары состояний', () => {
  it('каждая пара существует в FOOD_DB и состояния различаются', () => {
    for (const [a, b] of FOOD_STATE_SWAP_PAIRS) {
      const fa = { id: a };
      const fb = { id: b };
      const ca = findFoodStateCounterpart(fa);
      const cb = findFoodStateCounterpart(fb);
      expect(ca?.id).toBe(b);
      expect(cb?.id).toBe(a);
      const sa = resolveFoodStateFor({ id: ca!.id });
      const sb = resolveFoodStateFor({ id: cb!.id });
      expect(sa).toBeTruthy();
      expect(sb).toBeTruthy();
      expect(sa).not.toBe(sb);
    }
  });

  it('овсянка: готовая ↔ сухие хлопья, разница КБЖУ кратная', () => {
    const dry = findFoodStateCounterpart({ id: 'oats' });
    expect(dry?.id).toBe('oats_dry');
    expect(resolveFoodStateFor(dry)).toBe('dry');
    expect(dry!.kcal).toBeGreaterThan(300);
    const cooked = findFoodStateCounterpart({ id: 'oats_dry' });
    expect(cooked?.id).toBe('oats');
    expect(resolveFoodStateFor(cooked)).toBe('cooked');
  });

  it('соба: готовая ↔ сухая', () => {
    const dry = findFoodStateCounterpart({ id: 'soba' });
    expect(dry?.id).toBe('pasta_soba_raw');
    expect(resolveFoodStateFor(dry)).toBe('dry');
    expect(findFoodStateCounterpart({ id: 'pasta_soba_raw' })?.id).toBe('soba');
  });

  it('без пары/без id возвращает undefined', () => {
    expect(findFoodStateCounterpart({ id: 'rice_white' })).toBeUndefined();
    expect(findFoodStateCounterpart({ id: 'unknown_product' })).toBeUndefined();
    expect(findFoodStateCounterpart(null)).toBeUndefined();
    expect(findFoodStateCounterpart({ name: 'Овсянка (на воде)' })).toBeUndefined();
  });
});
