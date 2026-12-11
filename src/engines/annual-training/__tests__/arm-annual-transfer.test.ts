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
    expect(synced.blocks[0].ref.weightClass).toBe('85');
    const synced2 = syncAnnualPlan(synced, macro);
    expect(synced2.blocks[0].status).toBe('built');
    expect(synced2.blocks[0].ref.weightClass).toBe('85');
    // Hash следит за тем же precedence, что и сборка (config важнее ref):
    // смена config.weightClass должна пометить блок stale.
    const changed = {
      ...synced,
      blocks: [
        { ...synced.blocks[0], config: { ...synced.blocks[0].config, weightClass: '95' } },
        ...synced.blocks.slice(1),
      ],
    };
    expect(syncAnnualPlan(changed, macro).blocks[0].status).toBe('stale');
  });

  it('competitionPriority из макро доезжает в annual-конфиг (B → 2 нед тейпера)', () => {
    const macro: any = {
      type: 'arm',
      level: 'intermediate',
      totalWeeks: 4,
      blocks: [
        {
          weekOffset: 0,
          weeks: 4,
          phase: 'peaking',
          description: 'peak B',
          competitionId: 'comp-b',
          competitionPriority: 'B',
        },
      ],
    };
    const plan = annualPlanFromMacro(macro);
    expect(plan.blocks[0].config.competitionPriority).toBe('B');
    const built = buildAnnualBlock(
      { ...plan.blocks[0], config: { ...plan.blocks[0].config, taper: { enabled: true } } },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(built.status).toBe('built');
    const weeks = (built.result!.armPlan as any).weeks as any[];
    expect(weeks.length).toBe(4);
    expect(weeks.filter((w) => w.taper === true).length).toBe(2);
    expect(weeks[weeks.length - 2].taper).toBe(true);
    expect(weeks[weeks.length - 1].taper).toBe(true);
  });

  it('пересборка upstream ARM помечает downstream built-блок stale', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const first = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    const arms = first.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const stalePlan = {
      ...first.plan,
      blocks: first.plan.blocks.map((b) => (b === arms[0] ? { ...b, status: 'stale' as const } : b)),
    };
    const second = buildAnnualPlan(stalePlan, macro, { level: 'intermediate', sync: false });
    const nextArms = second.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(nextArms[0].status).toBe('built');
    expect(nextArms[1].status).toBe('stale');
  });

  it('workMaxAuto: пересборка downstream берёт свежий перенос, не старое значение', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    const first = buildAnnualBlock(
      { ...plan.blocks[0], config: { ...plan.blocks[0].config, workMax: { wrist_flexors: 100 } } },
      plan,
      macro,
      { level: 'intermediate' },
    );
    expect(first.status).toBe('built');
    const withFirst = { ...plan, blocks: [first, ...plan.blocks.slice(1)] };
    const second = withFirst.blocks[1];
    const auto = buildAnnualBlock(
      {
        ...second,
        config: { ...second.config, workMax: { wrist_flexors: 50 }, workMaxAuto: true } as any,
      },
      withFirst,
      macro,
      { level: 'intermediate' },
    );
    expect(auto.status).toBe('built');
    const autoWm = (auto.result!.armPlan as any).inputSnapshot.workMax as Record<string, number>;
    expect(autoWm.wrist_flexors).toBeGreaterThan(50);

    const explicit = buildAnnualBlock(
      { ...second, config: { ...second.config, workMax: { wrist_flexors: 50 } } as any },
      withFirst,
      macro,
      { level: 'intermediate' },
    );
    const explicitWm = (explicit.result!.armPlan as any).inputSnapshot.workMax as Record<string, number>;
    expect(explicitWm.wrist_flexors).toBe(50);
  });

  it('rebuild all: downstream получает workMax из свежего upstream, не из старого synced', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 100 } } as any;
    plan.blocks[1].config = { ...plan.blocks[1].config, workMaxAuto: true } as any;
    const out = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    expect(out.failed).toBe(0);
    const arms = out.plan.blocks.filter((b) => b.ref.kind === 'ARM' && b.result?.armPlan);
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const wm2 = ((arms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(wm2.wrist_flexors).toBeGreaterThan(0);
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
    expect(synced.blocks[0].ref.weightClass).toBe('85');
    expect(syncAnnualPlan(synced, macro).blocks[0].status).toBe('built');
  });
});
