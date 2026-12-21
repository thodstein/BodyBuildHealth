/**
 * ta-storage-chronology-2026-11.test.ts — хронология и дедупликация истории ТА:
 * 1) история остаётся newest-first (UI), но год собирается по startDate по возрастанию;
 * 2) сохранение пишет savedAt в копию плана;
 * 3) одинаковый inputSnapshot заменяет старый план, а не плодит дубликаты.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildAnnualFromSS } from '../strength-sport-annual';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { saveStrengthSportPlan, loadStrengthSportPlans } from '../strength-sport-storage';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  jerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
} as any;

function makePlan(cycleId: string, startDate: string, over: any = {}) {
  return buildSSCyclePlan(
    cycleId,
    {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 5,
      workMax: WM,
      equipment: ['barbell', 'other'],
      startDate,
      ...over,
    } as any,
    { cycleMode: 'faithful' },
  );
}

describe('ТА storage: хронология года и дедупликация', () => {
  let store: any = {};
  let orig: any;
  beforeEach(() => {
    orig = (globalThis as any).localStorage;
    store = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });
  afterEach(() => {
    (globalThis as any).localStorage = orig;
  });

  it('история newest-first, но год сортирует блоки по startDate возрастанию', () => {
    const early = makePlan('ss-ta-general-8', '2026-01-05');
    const late = makePlan('ss-ta-complete-12', '2026-03-02');
    // Сохраняем в обратном порядке: последний сохранённый встаёт в начало истории.
    expect(saveStrengthSportPlan(late)).toBe(true);
    expect(saveStrengthSportPlan(early)).toBe(true);

    const list = loadStrengthSportPlans();
    expect(list.map((p) => p.id)).toEqual([early.id, late.id]); // newest-first для UI
    expect((list[0] as any).savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const annual = buildAnnualFromSS(list);
    expect(annual.blocks.map((b) => (b.plan!.inputSnapshot as any).startDate)).toEqual(['2026-01-05', '2026-03-02']);
    expect(annual.blocks[0].startWeek).toBe(1);
    expect(annual.blocks[1].startWeek).toBe(9);
    expect(annual.totalWeeks).toBe(20);
  });

  it('same inputSnapshot: новый план заменяет старый (без дубликата)', () => {
    const first = makePlan('ss-ta-general-8', '2026-01-05');
    const rebuild = makePlan('ss-ta-general-8', '2026-01-05');
    // Волна 2A: id детерминирован — тот же вход даёт тот же id; дедуп storage идёт по inputSnapshot.
    expect(rebuild.id).toBe(first.id);

    saveStrengthSportPlan(first);
    saveStrengthSportPlan(rebuild);
    const list = loadStrengthSportPlans();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(rebuild.id);
    expect((list[0] as any).savedAt).toBeTruthy();
    // текущий план тоже несёт savedAt
    expect(JSON.parse(store['he_strength_sport_plan_v1']).savedAt).toBeTruthy();
  });

  it('разный inputSnapshot (другая дата старта) — это разные планы', () => {
    saveStrengthSportPlan(makePlan('ss-ta-general-8', '2026-01-05'));
    saveStrengthSportPlan(makePlan('ss-ta-general-8', '2026-01-12'));
    expect(loadStrengthSportPlans()).toHaveLength(2);
  });
});
