import { describe, expect, it } from 'vitest';
import { buildArmMacrocycle } from '../../arm/arm-macrocycle.engine';
import { workMaxFromArmPlan } from '../../arm/arm-annual';
import { annualPlanFromMacro, buildAnnualBlock, buildAnnualPlan, syncAnnualPlan } from '../block-builders.engine';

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

  it('discipline из конфига доезжает до ARM-блока (иначе армлифтер получал армрестлинг)', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(
      { ...plan.blocks[0], config: { ...plan.blocks[0].config, discipline: 'armlifting' } as any },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(built.status).toBe('built');
    expect((built.result!.armPlan as any).discipline).toBe('armlifting');
  });

  it('taper из UI-конфига доезжает до сохранённого ARM-блока', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(
      {
        ...plan.blocks[0],
        config: { ...plan.blocks[0].config, taper: { enabled: true, weeks: 2 } } as any,
      },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(built.status).toBe('built');
    const weeks = (built.result!.armPlan as any).weeks as any[];
    expect(weeks[weeks.length - 1].taper).toBe(true);
  });

  it('taper без явных недель берёт defaultTaper по приоритету (A=3)', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(
      {
        ...plan.blocks[0],
        config: { ...plan.blocks[0].config, taper: { enabled: true }, competitionPriority: 'A' } as any,
      },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(built.status).toBe('built');
    const weeks = (built.result!.armPlan as any).weeks as any[];
    expect(weeks.slice(-3).every((w: any) => w.taper === true)).toBe(true);
  });

  it('weightClass в config и ref одновременно не делает блок stale', () => {
    const macro: any = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const refWc = { ...plan.blocks[0].ref, weightClass: '85' } as any;
    const built = buildAnnualBlock(
      { ...plan.blocks[0], ref: refWc, config: { weightClass: '90' } as any },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(built.status).toBe('built');
    const withBuilt = { ...plan, blocks: [{ ...built, ref: refWc }, ...plan.blocks.slice(1)] };
    const synced = syncAnnualPlan(withBuilt, macro);
    expect(synced.blocks[0].status).toBe('built');
  });

  it('сборка → sync не помечает ARM-блок stale', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const built = buildAnnualBlock(plan.blocks[0], plan, macro, { level: 'intermediate' });
    const withBuilt = { ...plan, blocks: [built, ...plan.blocks.slice(1)] };
    const synced = syncAnnualPlan(withBuilt, macro);
    expect(synced.blocks[0].status).not.toBe('stale');
    expect(synced.blocks[0].status).toBe('built');
  });

  it('весовая категория только на ref не делает блок stale', () => {
    const macro: any = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const refWithWc = { ...plan.blocks[0].ref, weightClass: '85' } as any;
    const built = buildAnnualBlock({ ...plan.blocks[0], ref: refWithWc, config: {} }, plan, macro, {
      level: 'intermediate',
    });
    expect(built.status).toBe('built');
    expect(built.result!.configHash).toBeTruthy();
    const withBuilt = { ...plan, blocks: [{ ...built, ref: refWithWc }, ...plan.blocks.slice(1)] };
    const synced = syncAnnualPlan(withBuilt, macro);
    expect(synced.blocks[0].status).toBe('built');
  });
});
