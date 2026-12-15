/**
 * combat-variant-rir.test.ts — A/B-варианты, различающиеся только RIR,
 * обязаны иметь разные id (иначе второй вытесняет первый).
 */
import { describe, it, expect } from 'vitest';
import { variantFromPlan } from '../combat-variants';
import type { CombatPlan } from '../combat.types';

const mk = (rir: number): CombatPlan =>
  ({
    id: 'cb_v',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 1,
    patternId: 'combat_2a',
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'full_power',
            character: 'тяж',
            exercises: [
              {
                id: 'bench_bar',
                name: 'Жим',
                group: 'chest',
                pattern: 'horizontal_push',
                role: 'primary',
                character: 'тяж',
                sets: 3,
                reps: '5-8',
                rir,
                weight: 80,
                workSets: [
                  { weight: 80, reps: 6, rir },
                  { weight: 80, reps: 6, rir },
                  { weight: 80, reps: 6, rir },
                ],
              },
            ],
          },
        ],
      },
    ],
  }) as any;

describe('A/B варианты: RIR входит в идентичность', () => {
  it('тот же состав, разный RIR → разные id; тот же RIR → тот же id', () => {
    const a = variantFromPlan(mk(1), 'A');
    const b = variantFromPlan(mk(3), 'B');
    expect(a.id).not.toBe(b.id);
    expect(variantFromPlan(mk(1), 'A2').id).toBe(a.id);
  });
});
