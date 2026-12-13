/**
 * combat-template.test.ts — PRO-8: заготовка «Новая программа единоборств»
 * объявляла meta.weeks = 8 при одной неделе в теле, из-за чего программа
 * сразу получала COMBAT_META_MISMATCH и публиковалась только 1 неделя.
 */
import { describe, it, expect } from 'vitest';
import { createBlank } from '../program-store';

describe('PRO-8: шаблон единоборств согласован', () => {
  it('meta.weeks совпадает с числом недель тела', () => {
    const p = createBlank('combat');
    expect(p.combat?.weeks.length).toBeGreaterThan(0);
    expect(p.meta.weeks).toBe(p.combat!.weeks.length);
  });
});
