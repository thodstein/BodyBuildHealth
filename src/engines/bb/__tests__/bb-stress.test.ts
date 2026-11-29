import { describe, it, expect } from 'vitest';
import { generateEvilPlanInput } from './stress-test-generator';
import { buildBBPlan } from '../bb-builder.engine';
import { convertCycleToBBPlan } from '../cycle-to-plan';

describe('BB-Auto Stress Test - Zero Defect Analysis', () => {
  const iterations = 50;

  it(`should survive ${iterations} iterations of evil inputs without crashing`, () => {
    for (let i = 0; i < iterations; i++) {
      const input = generateEvilPlanInput();
      try {
        const plan = buildBBPlan({ ...input, weeks: 4 } as any);
        expect(plan).toBeDefined();
        // Проверка: сумма сетов не должна быть NaN или < 0
        const totalSets = plan.weeks.reduce(
          (acc, w) => acc + w.sessions.reduce((sAcc, s) => sAcc + s.exercises.reduce((eAcc, e) => eAcc + e.sets, 0), 0),
          0,
        );
        expect(totalSets).toBeGreaterThan(0);
        expect(Number.isFinite(totalSets)).toBe(true);
      } catch (e) {
        throw new Error(`Crash at iteration ${i} with input ${JSON.stringify(input)}: ${e}`);
      }
    }
  });
});
