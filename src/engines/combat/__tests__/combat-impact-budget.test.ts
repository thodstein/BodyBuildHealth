/**
 * combat-impact-budget.test.ts — G17: личный бюджет без нормы.
 * Дефолтного порога нет; сравнение только с честным perWeek.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  COMBAT_IMPACT_BUDGET_KEY,
  clearCombatImpactBudget,
  combatImpactBudgetStatus,
  readCombatImpactBudget,
  saveCombatImpactBudget,
} from '../combat-impact-budget';
import type { CombatPlan } from '../combat.types';

const plan = (perWeek: number[]): CombatPlan =>
  ({
    weeksData: perWeek.map((_, i) => ({ week: i + 1 })),
    impactLoad: {
      plyoSets: perWeek.reduce((a, b) => a + b, 0),
      jumpSets: 0,
      hardSparSessions: 0,
      perWeek,
    },
  }) as any;

const memStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size;
    },
  } as unknown as Storage;
};

describe('G17: личный impact-бюджет', () => {
  let store: Storage;
  beforeEach(() => {
    store = memStore();
  });
  afterEach(() => clearCombatImpactBudget(store));

  it('нет бюджета → null, без дефолтной «нормы»', () => {
    expect(readCombatImpactBudget(store)).toEqual({ plyoPerWeek: null });
    expect(combatImpactBudgetStatus(plan([4, 5]), { plyoPerWeek: null })).toBeNull();
    expect(combatImpactBudgetStatus(plan([4, 5]), undefined)).toBeNull();
    expect(combatImpactBudgetStatus(null, { plyoPerWeek: 4 })).toBeNull();
  });

  it('сохранение/чтение/очистка + мусор клампится, не выдумывает порог', () => {
    expect(saveCombatImpactBudget({ plyoPerWeek: 12 }, store)).toEqual({ plyoPerWeek: 12 });
    expect(readCombatImpactBudget(store)).toEqual({ plyoPerWeek: 12 });
    store.setItem(COMBAT_IMPACT_BUDGET_KEY, '{broken');
    expect(readCombatImpactBudget(store)).toEqual({ plyoPerWeek: null });
    store.setItem(COMBAT_IMPACT_BUDGET_KEY, JSON.stringify({ plyoPerWeek: 999 }));
    expect(readCombatImpactBudget(store).plyoPerWeek).toBe(200);
    store.setItem(COMBAT_IMPACT_BUDGET_KEY, JSON.stringify({ plyoPerWeek: -5 }));
    expect(readCombatImpactBudget(store).plyoPerWeek).toBeNull();
    clearCombatImpactBudget(store);
    expect(readCombatImpactBudget(store).plyoPerWeek).toBeNull();
  });

  it('over/under считается по факту perWeek, подпись говорит «личный ориентир»', () => {
    const st = combatImpactBudgetStatus(plan([4, 8, 3]), { plyoPerWeek: 6 })!;
    expect(st.budget).toBe(6);
    expect(st.weeks.map((w) => w.value)).toEqual([4, 8, 3]);
    expect(st.overWeeks).toEqual([2]);
    expect(st.label).toContain('личный ориентир');
    expect(st.label).toContain('не медицинская норма');
  });

  it('UI-связка: конструктор сохраняет бюджет, intel показывает статус с оговоркой', () => {
    const root = resolve(__dirname, '../../../..');
    const ctor = readFileSync(resolve(root, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');
    expect(ctor).toContain('saveCombatImpactBudget');
    expect(ctor).toContain('impactBudget={{ plyoPerWeek: impactBudget }}');
    expect(ctor).toContain('не медицинская норма');
    const intel = readFileSync(resolve(root, 'src/ui/screens/combat/cb-camp-intel.tsx'), 'utf8');
    expect(intel).toContain('combatImpactBudgetStatus');
    expect(intel).toContain('budget.label');
  });
});
