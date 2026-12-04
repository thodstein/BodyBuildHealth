import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { workMaxFromArmPlan, armPlanToUserWeeks } from '../arm-annual';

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

describe('armPlanToUserWeeks: разминка не теряется при переносе', () => {
  it('warmupSets упражнения доезжают до UserBlock', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'toproll',
        weeks: 4,
        workMax: { wrist_flexors: 80, pronators: 60 },
      } as any),
      { level: 'intermediate' },
    );
    const withWarmup = plan.weeks
      .flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises))
      .filter((e: any) => Array.isArray(e.warmupSets) && e.warmupSets.length);
    expect(withWarmup.length).toBeGreaterThan(0);
    const weeks = armPlanToUserWeeks(plan);
    const blocks = weeks.flatMap((w: any) => w.sessions.flatMap((s: any) => s.blocks));
    expect(blocks.some((b: any) => Array.isArray(b.warmupSets) && b.warmupSets.length > 0)).toBe(true);
    for (const b of blocks) {
      if (!b.warmupSets) continue;
      for (const ws of b.warmupSets) {
        expect(Number.isFinite(ws.load)).toBe(true);
        expect(ws.reps).toBeGreaterThan(0);
      }
    }
  });
});
