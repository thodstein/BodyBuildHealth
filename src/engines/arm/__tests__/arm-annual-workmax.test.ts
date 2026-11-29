import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { workMaxFromArmPlan } from '../arm-annual';

describe('workMaxFromArmPlan (годовая автосборка)', () => {
  it('восстанавливает максимум из рабочего веса последней рабочей недели', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'toproll',
        weeks: 8,
        workMax: { wrist_flexors: 80, pronators: 60 },
      } as any),
      { level: 'intermediate' },
    );
    const wm = workMaxFromArmPlan(plan);
    expect(wm.wrist_flexors).toBeGreaterThan(0);
    expect(wm.pronators).toBeGreaterThan(0);
    // Восстановление через % дня не должно давать фантастический максимум.
    expect(wm.wrist_flexors!).toBeLessThanOrEqual(160);
    expect(wm.pronators!).toBeLessThanOrEqual(120);
  });

  it('без весов и без плана — пусто, без исключения', () => {
    expect(workMaxFromArmPlan(null)).toEqual({});
    const plan: any = {
      weeks: [{ week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', workSets: [{ weight: 0 }] }] }] }],
    };
    expect(workMaxFromArmPlan(plan)).toEqual({});
  });
});
