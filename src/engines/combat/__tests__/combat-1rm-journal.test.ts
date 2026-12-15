/**
 * combat-1rm-journal.test.ts — датированный журнал тестов 1ПМ (G2/G7).
 * Без нормативов: только Epley и честная нормализация.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { COMBAT_1RM_KEY, addCombat1Rm, bestCombat1Rm, loadCombat1Rm, removeCombat1Rm } from '../combat-1rm-journal';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  } as unknown as Storage;
};

describe('G2/G7: журнал 1ПМ', () => {
  let store: Storage;
  beforeEach(() => {
    store = mem();
  });

  it('добавляет/дедуплицирует по date+exerciseId и считает e1RM Epley', () => {
    expect(addCombat1Rm({ date: '2026-12-14', exerciseId: 'Bench_Bar', weightKg: 100, reps: 1 }, store)).toMatchObject({
      exerciseId: 'bench_bar',
      weightKg: 100,
      e1rm: 103,
    });
    addCombat1Rm({ date: '2026-12-14', exerciseId: 'bench_bar', weightKg: 90, reps: 5 }, store);
    const all = loadCombat1Rm(store);
    expect(all).toHaveLength(1);
    expect(all[0].weightKg).toBe(90);
    expect(all[0].e1rm).toBe(Math.round(90 * (1 + 5 / 30))); // Epley, без нормативов
  });

  it('мусор/диапазоны отбрасываются, cap и сортировка', () => {
    expect(addCombat1Rm({ exerciseId: 'bench_bar', weightKg: 0 }, store)).toBeNull();
    expect(addCombat1Rm({ exerciseId: '', weightKg: 100 }, store)).toBeNull();
    for (let i = 0; i < 205; i++)
      addCombat1Rm(
        { date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, exerciseId: 'squat', weightKg: 100 + i, reps: 1 },
        store,
      );
    expect(loadCombat1Rm(store).length).toBeLessThanOrEqual(200);
    const dates = loadCombat1Rm(store).map((e) => e.date);
    expect([...dates].sort()).toEqual(dates);
  });

  it('лучший e1RM по упражнению и удаление', () => {
    addCombat1Rm({ date: '2026-12-01', exerciseId: 'bench_bar', weightKg: 100, reps: 1 }, store);
    addCombat1Rm({ date: '2026-12-08', exerciseId: 'bench_bar', weightKg: 95, reps: 3 }, store);
    const best = bestCombat1Rm(loadCombat1Rm(store), 'BENCH_BAR')!;
    expect(best.weightKg).toBe(95);
    expect(best.e1rm).toBeGreaterThan(100);
    removeCombat1Rm('2026-12-08', 'bench_bar', store);
    expect(loadCombat1Rm(store)).toHaveLength(1);
  });

  it('legacy/junk JSON не бросает', () => {
    store.setItem(COMBAT_1RM_KEY, '{oops');
    expect(loadCombat1Rm(store)).toEqual([]);
  });

  it('журнал читается в UI (не write-only)', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    const ctor = readFileSync(resolve(process.cwd(), 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');
    expect(ctor).toContain('loadCombat1Rm');
    expect(ctor).toContain('Журнал 1ПМ');
  });
});
