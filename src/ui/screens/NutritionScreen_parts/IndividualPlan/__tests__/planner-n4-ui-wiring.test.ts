import { describe, it, expect, beforeEach } from 'vitest';
import { migratePlannerStorage, PLANNER_SCHEMA_VERSION } from '../planner-storage';
import { explainDayPlan, dayWorstAxis } from '../planner-day-explain';
import { snapshotFromDayPlan } from '../planner-ab-compare';
import { resolveVisibleDayPlan } from '../IndividualPlanResults';

function ensureStorage(): Storage {
  if (typeof globalThis.localStorage !== 'undefined') return globalThis.localStorage;
  const map = new Map<string, string>();
  const mock = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  } as Storage;
  (globalThis as any).localStorage = mock;
  return mock;
}

describe('Wave N4 — UI state wiring, migration order & bilateral telemetry', () => {
  beforeEach(() => {
    ensureStorage().clear();
  });

  it('migrates legacy prefs v5 -> v7 preserving carbPeriodization & varietyLevel before deleting legacy keys', () => {
    const ls = ensureStorage();
    const cases: Array<{ legacy: Record<string, any>; expectPeriod: string; expectVariety: string }> = [
      {
        legacy: { cyclingMode: 'butch', variety: 'minimal', nutrLevel: 'high', useRecipesInPlan: true },
        expectPeriod: 'butch',
        expectVariety: 'low',
      },
      {
        legacy: { dietPauseMode: 'refeed', variety: 'medium', hungerLevel: 'high' },
        expectPeriod: 'refeed',
        expectVariety: 'medium',
      },
      {
        legacy: { periodizationEnabled: true, cyclingMode: 'macro', variety: 'max' },
        expectPeriod: 'wave',
        expectVariety: 'high',
      },
      {
        legacy: { cyclingMode: 'macro', carbCapGPerKg: 2.5 },
        expectPeriod: 'carb_cycle',
        expectVariety: 'high',
      },
    ];

    for (const c of cases) {
      ls.clear();
      ls.setItem('he_planner_schema_version', '5');
      ls.setItem('he_planner_prefs', JSON.stringify(c.legacy));

      migratePlannerStorage();

      expect(ls.getItem('he_planner_schema_version')).toBe(String(PLANNER_SCHEMA_VERSION));
      const migrated = JSON.parse(ls.getItem('he_planner_prefs') || '{}');
      expect(migrated.carbPeriodization).toBe(c.expectPeriod);
      expect(migrated.varietyLevel).toBe(c.expectVariety);
      expect('cyclingMode' in migrated).toBe(false);
      expect('dietPauseMode' in migrated).toBe(false);
      expect('periodizationEnabled' in migrated).toBe(false);
      expect('nutrLevel' in migrated).toBe(false);
      expect('useRecipesInPlan' in migrated).toBe(false);
      expect('hungerLevel' in migrated).toBe(false);
      expect('carbCapGPerKg' in migrated).toBe(false);
    }
  });

  it('explainDayPlan manualLocked=true identifies protein overshoot as worstAxis in causes & devPct', () => {
    const plan = {
      totals: { kcal: 2498, p: 182, f: 70, c: 285 },
      notes: ['✓ День сведён: 0.4%', '➕ Финальный добор сходимости: овсянка +40г'],
      passJournal: [{ id: 'p1', label: 'Баланс КБЖУ', devBefore: 5.2, devAfter: 0.4 }],
    };
    const targets = { kcal: 2500, p: 150, f: 70, c: 285 };

    const exManual = explainDayPlan(plan, targets, { manualLocked: true, tolerance: 2 });
    expect(exManual.within).toBe(false);
    expect(exManual.devPct).toBeCloseTo(21.3, 1);
    const worstManual = dayWorstAxis(exManual.axes, true);
    expect(worstManual?.key).toBe('p');
    const notConv = exManual.causes.find((c) => c.id === 'not-converged');
    expect(notConv?.raw).toContain('«Б»');
    expect(notConv?.raw).toContain('182');
    expect(exManual.journal).toHaveLength(1);
    expect(exManual.fixes.length).toBeGreaterThanOrEqual(1);
  });

  it('snapshotFromDayPlan captures propagated day.notes for A/B comparison', () => {
    const day = {
      totals: { kcal: 2500, p: 180, f: 70, c: 287, fiber: 34 },
      notes: ['✓ День сведён: 0.8%', '📝 Заметка: без молочки'],
      meals: [
        {
          label: 'Завтрак',
          time: '08:00',
          totals: { kcal: 650, p: 45, f: 18, c: 75 },
          items: [{ id: 'oats', name: 'Овсянка', amount: 80, p: 10, f: 5, c: 50, kcal: 290 }],
        },
      ],
    };
    const snap = snapshotFromDayPlan('A', day, { name: 'Тест A' });
    expect(snap).not.toBeNull();
    expect(snap!.notes).toEqual(['✓ День сведён: 0.8%', '📝 Заметка: без молочки']);
  });

  it('resolveVisibleDayPlan selects the right day in 1/3/7-day modes', () => {
    const d0 = { id: 'd0' };
    const d1 = { id: 'd1' };
    const d2 = { id: 'd2' };
    const d5 = { id: 'd5' };
    expect(resolveVisibleDayPlan({ planDays: 1, selectedDayIndex: 2, dayPlan: d0 })).toEqual({
      day: d0,
      index: 0,
      total: 1,
    });
    expect(
      resolveVisibleDayPlan({
        planDays: 3,
        selectedDayIndex: 2,
        dayPlan: d0,
        threeDayPlan: { days: [d0, d1, d2] },
      }),
    ).toEqual({ day: d2, index: 2, total: 3 });
    expect(
      resolveVisibleDayPlan({
        planDays: 7,
        selectedDayIndex: 5,
        dayPlan: d0,
        weekPlan: { days: [d0, d1, d2, d0, d1, d5, d2] },
      }),
    ).toEqual({ day: d5, index: 5, total: 7 });
  });
});
