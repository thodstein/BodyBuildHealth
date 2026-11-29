import { describe, expect, it } from 'vitest';
import { buildArmMacrocycle } from '../../arm/arm-macrocycle.engine';
import { workMaxFromArmPlan } from '../../arm/arm-annual';
import { annualPlanFromMacro, buildAnnualBlock, buildAnnualPlan } from '../block-builders.engine';

describe('ARM annual: перенос workMax между блоками', () => {
  it('второй блок наследует фактические максимумы первого', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    expect(plan.blocks.length).toBeGreaterThanOrEqual(2);
    const first = buildAnnualBlock(
      { ...plan.blocks[0], config: { ...plan.blocks[0].config, workMax: { wrist_flexors: 80, pronators: 60 } } },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(first.status).toBe('built');
    const inherited = workMaxFromArmPlan(first.result!.armPlan as any);
    expect(inherited.wrist_flexors).toBeGreaterThan(0);

    const withFirst = { ...plan, blocks: [first, ...plan.blocks.slice(1)] };
    const second = buildAnnualBlock(withFirst.blocks[1], withFirst, macro, { level: 'intermediate' });
    expect(second.status).toBe('built');
    const wm = ((second.result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    // Явного workMax у второго блока не было — пришёл из первого.
    expect(wm.wrist_flexors).toBeGreaterThan(0);
    expect(wm.wrist_flexors).toBeCloseTo(inherited.wrist_flexors!, -1);
  });

  it('buildAnnualPlan несёт прогресс последовательно (свежий блок 1 виден блоку 2)', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const seeded = {
      ...plan,
      blocks: plan.blocks.map((b, i) =>
        i === 0 ? { ...b, config: { ...b.config, workMax: { wrist_flexors: 80 } } } : b,
      ),
    };
    const out = buildAnnualPlan(seeded, macro, { level: 'intermediate', rebuild: 'all' });
    expect(out.failed).toBe(0);
    const arms = out.plan.blocks.filter((b) => b.ref.kind === 'ARM' && b.result?.armPlan);
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const secondWm = ((arms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(secondWm.wrist_flexors).toBeGreaterThan(0);
  });
});
