/**
 * combat-g11-season-fight.test.ts — G11: сезонный режим и дата боя вместе.
 *
 * Регресс ревью: in-season делает все недели «рабочими», поэтому пик тапера
 * нельзя мерить только по ним; бой в середине плана не должен давать ложную
 * ошибку «Fight week >65% пика», а тапер обязан остаться тапером.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan, combatWeeklySetBudget } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';

const mk = (over: any = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: '2026-01-05',
      fightDate: '2026-02-16',
      taperWeeks: 1,
      seasonMode: 'in_season',
      inSeasonSessions: 2,
      ...over,
    } as any),
  );

describe('G11: in-season + дата боя', () => {
  it('тапер остаётся тапером, бой не даёт ложной ошибки, post-fight — переход', () => {
    const p = mk();
    expect(p.validation?.errors || []).toEqual([]);
    const taper = p.weeksData.filter((w) => w.taper);
    expect(taper.length).toBe(1);
    const post = p.weeksData.filter((w) => w.postFight);
    expect(post.length).toBe(1);
    expect(post[0].deload).toBe(true);
    // сезонные недели не тапер и не post-fight
    for (const w of p.weeksData) {
      if (w.inSeason) {
        expect(w.taper).not.toBe(true);
        expect(w.postFight).not.toBe(true);
        expect(w.sessions.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('in-season недели держат ≤40% бюджета и после финализации', () => {
    const p = mk();
    const budget = combatWeeklySetBudget(p.inputSnapshot as any);
    const target = Math.round(budget * 0.4);
    for (const w of p.weeksData) {
      if (w.inSeason) expect(w.totalSets || 0).toBeLessThanOrEqual(target);
    }
  });

  it('старый план без seasonMode не получает in-season недель', () => {
    const p = mk({ seasonMode: undefined, inSeasonSessions: undefined });
    expect(p.weeksData.some((w) => w.inSeason)).toBe(false);
  });
});
