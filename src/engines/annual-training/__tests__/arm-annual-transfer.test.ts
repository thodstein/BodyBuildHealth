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
    // auto-перенос downstream: база 80 + факт прошлого блока, кап +15%/блок.
    expect(secondWm.wrist_flexors).toBeGreaterThanOrEqual(80);
    expect(secondWm.wrist_flexors).toBeLessThanOrEqual(80 * 1.15 + 1e-9);
    expect((arms[1].config as any).workMaxAuto).toBe(true);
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

  it('один вызов: пересборка upstream ARM обновляет downstream (не stale, свежий workMax)', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 12 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 80 } };
    const first = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    const arms = first.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const oldWm = ((arms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(oldWm.wrist_flexors).toBeGreaterThanOrEqual(80);
    expect(oldWm.wrist_flexors).toBeLessThanOrEqual(92);

    // Максимум upstream вырос: блок stale (как после syncAnnualPlan). Один вызов
    // «Собрать год» должен пересобрать и downstream — без второго клика.
    const changedPlan = {
      ...first.plan,
      blocks: first.plan.blocks.map((b) =>
        b.ref.blockKey === arms[0].ref.blockKey
          ? { ...b, config: { ...b.config, workMax: { wrist_flexors: 100 } }, status: 'stale' as const }
          : b,
      ),
    };
    const second = buildAnnualPlan(changedPlan, macro, { level: 'intermediate', sync: false });
    const nextArms = second.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(nextArms[0].status).toBe('built');
    expect(nextArms[1].status).toBe('built');
    expect(second.plan.blocks.some((b) => b.status === 'stale')).toBe(false);
    expect(second.failed).toBe(0);
    const newWm = ((nextArms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    // Свежий перенос из пересобранного upstream (прогрессия от факта, кап +15%/блок).
    expect(newWm.wrist_flexors).toBeGreaterThan(oldWm.wrist_flexors!);
    expect(newWm.wrist_flexors).toBeGreaterThanOrEqual(100);
    expect(newWm.wrist_flexors).toBeLessThanOrEqual(115);
    const nextCfgWm = (nextArms[1].config.workMax || {}) as Record<string, number>;
    expect(nextCfgWm.wrist_flexors).toBeCloseTo(newWm.wrist_flexors!, 5);
    expect((nextArms[1].config as any).workMaxAuto).toBe(true);
  });

  it('3-блочная цепочка: built-middle + unbuilt-tail получают свежий workMax за один вызов', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 24 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 80 } };
    const first = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    const arms = first.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(arms.length).toBeGreaterThanOrEqual(3);
    const oldTailWm = ((arms[2].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(oldTailWm.wrist_flexors).toBeGreaterThan(0);

    // upstream stale, middle built, tail unbuilt — раньше tail собирался в первом
    // проходе от старого workMax middle и больше не пересобирался.
    const changedPlan = {
      ...first.plan,
      blocks: first.plan.blocks.map((b) => {
        if (b.ref.blockKey === arms[0].ref.blockKey)
          return { ...b, config: { ...b.config, workMax: { wrist_flexors: 100 } }, status: 'stale' as const };
        if (b.ref.blockKey === arms[2].ref.blockKey)
          return { ...b, status: 'unbuilt' as const, result: undefined, builtAt: undefined };
        return b;
      }),
    };
    const second = buildAnnualPlan(changedPlan, macro, { level: 'intermediate', sync: false });
    const nextArms = second.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(nextArms.every((b) => b.status === 'built')).toBe(true);
    expect(second.plan.blocks.some((b) => b.status === 'stale')).toBe(false);
    const middleWm = ((nextArms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    const tailWm = ((nextArms[2].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(tailWm.wrist_flexors).toBeGreaterThan(oldTailWm.wrist_flexors!);
    // Цепочка: не убывает и каждый прыжок ограничен капом +15%/блок (шаг 0.5 кг).
    const chain = nextArms
      .slice(0, 3)
      .map((b) => Number((b.result!.armPlan as any)?.inputSnapshot?.workMax?.wrist_flexors ?? 0));
    expect(chain[0]).toBe(100);
    for (let i = 1; i < chain.length; i++) {
      expect(chain[i]).toBeGreaterThanOrEqual(chain[i - 1]);
      expect(chain[i]).toBeLessThanOrEqual(chain[i - 1] * 1.15 + 0.5);
    }
    expect(middleWm.wrist_flexors).toBeGreaterThanOrEqual(100);
    expect(middleWm.wrist_flexors).toBeLessThanOrEqual(115);
    expect(tailWm.wrist_flexors).toBeGreaterThanOrEqual(middleWm.wrist_flexors!);
    expect((nextArms[1].config as any).workMaxAuto).toBe(true);
    expect((nextArms[2].config as any).workMaxAuto).toBe(true);
  });

  it('повторная сборка не компаундит прогрессию (идемпотентность), sync не метит auto-блоки stale', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 24 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 80 } };
    const first = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    const second = buildAnnualPlan(first.plan, macro, { rebuild: 'all', level: 'intermediate' });
    expect(first.failed).toBe(0);
    expect(second.failed).toBe(0);
    const wmOf = (p: typeof first.plan) =>
      p.blocks
        .filter((b) => b.ref.kind === 'ARM' && b.result?.armPlan)
        .map(
          (b) =>
            Number(
              (((b.result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>).wrist_flexors,
            ) || 0,
        );
    const w1 = wmOf(first.plan);
    const w2 = wmOf(second.plan);
    expect(w1.length).toBeGreaterThanOrEqual(3);
    expect(w2).toEqual(w1);
    expect(w1[w1.length - 1]).toBeGreaterThan(w1[0]);
    for (let i = 1; i < w1.length; i++) {
      expect(w1[i]).toBeGreaterThanOrEqual(w1[i - 1]);
      expect(w1[i]).toBeLessThanOrEqual(w1[i - 1] * 1.15 + 0.5);
    }
    const synced = syncAnnualPlan(first.plan, macro);
    expect(synced.blocks.filter((b) => b.ref.kind === 'ARM').every((b) => b.status === 'built')).toBe(true);
  });

  it('дисциплина не наследуется от первого ARM-блока: missing config → armwrestling', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 24 });
    const plan = annualPlanFromMacro(macro);
    const arms = plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(arms.length).toBeGreaterThanOrEqual(2);
    plan.blocks = plan.blocks.map((b) =>
      b.ref.blockKey === arms[0].ref.blockKey
        ? { ...b, config: { ...b.config, discipline: 'armlifting' as const } }
        : b.ref.kind === 'ARM'
          ? { ...b, config: { ...b.config, discipline: undefined } }
          : b,
    );
    const out = buildAnnualPlan(plan, macro, { level: 'intermediate', sync: false });
    const next = out.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    const snap = (b: any) => b.result?.armPlan?.inputSnapshot?.discipline;
    expect(snap(next[0])).toBe('armlifting');
    expect(snap(next[1])).toBe('armwrestling');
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
    // Прошлый блок был явным 100: auto берёт свежую прогрессию (100…115), не старые 50.
    expect(autoWm.wrist_flexors).toBeGreaterThanOrEqual(100);
    expect(autoWm.wrist_flexors).toBeLessThanOrEqual(115);
    expect(((auto.config.workMax || {}) as Record<string, number>).wrist_flexors).toBeCloseTo(autoWm.wrist_flexors, 5);

    const explicit = buildAnnualBlock(
      { ...second, config: { ...second.config, workMax: { wrist_flexors: 50 } } as any },
      withFirst,
      macro,
      { level: 'intermediate' },
    );
    const explicitWm = (explicit.result!.armPlan as any).inputSnapshot.workMax as Record<string, number>;
    expect(explicitWm.wrist_flexors).toBe(50);
  });

  it('mixed workMax: auto+workMaxExplicit сохраняет явные ключи профиля, наследуемые обновляет', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 24 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 80 } };
    // Блок 1 — mixed-перенос: workMax материализован не был, явные пронаторы — 60,
    // кисть должна прийти прогрессией от блока 0 и обновляться при его пересборке.
    plan.blocks[1].config = {
      ...plan.blocks[1].config,
      workMaxAuto: true,
      workMaxExplicit: { pronators: 60 },
    };
    const first = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    expect(first.failed).toBe(0);
    const arms = first.plan.blocks.filter((b) => b.ref.kind === 'ARM' && b.result?.armPlan);
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const wm1 = ((arms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(wm1.wrist_flexors).toBeGreaterThanOrEqual(80);
    expect(wm1.wrist_flexors).toBeLessThanOrEqual(92);
    expect(wm1.pronators).toBe(60);
    expect((arms[1].config as any).workMaxAuto).toBe(true);
    expect((arms[1].config as any).workMaxExplicit).toEqual({ pronators: 60 });
    expect(Number(((arms[1].config as any).workMax || {}).wrist_flexors)).toBeCloseTo(wm1.wrist_flexors, 5);

    // Upstream кисть выросла: downstream пересобирается, кисть обновляется, пронаторы — 60.
    const changed = {
      ...first.plan,
      blocks: first.plan.blocks.map((b) =>
        b.ref.blockKey === arms[0].ref.blockKey
          ? { ...b, config: { ...b.config, workMax: { wrist_flexors: 100 } }, status: 'stale' as const }
          : b,
      ),
    };
    const second = buildAnnualPlan(changed, macro, { level: 'intermediate', sync: false });
    expect(second.failed).toBe(0);
    const nextArms = second.plan.blocks.filter((b) => b.ref.kind === 'ARM' && b.result?.armPlan);
    expect(nextArms[0].status).toBe('built');
    expect(nextArms[1].status).toBe('built');
    const wm2 = ((nextArms[1].result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(wm2.wrist_flexors).toBeGreaterThanOrEqual(100);
    expect(wm2.wrist_flexors).toBeLessThanOrEqual(115);
    expect(wm2.pronators).toBe(60);
    expect((nextArms[1].config as any).workMaxAuto).toBe(true);
    expect((nextArms[1].config as any).workMaxExplicit).toEqual({ pronators: 60 });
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
    expect(wm2.wrist_flexors).toBeGreaterThanOrEqual(100);
    expect(wm2.wrist_flexors).toBeLessThanOrEqual(115);
    expect((arms[1].config as any).workMaxAuto).toBe(true);
    expect(((arms[1].config.workMax || {}) as Record<string, number>).wrist_flexors).toBeCloseTo(wm2.wrist_flexors, 5);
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

describe('ARM annual: канонизация явного workMax', () => {
  it('legacy-алиас явного workMax перебивает наследованный канонический ключ', () => {
    const macro = buildArmMacrocycle({ totalWeeks: 24 });
    const plan = annualPlanFromMacro(macro);
    plan.blocks[0].config = { ...plan.blocks[0].config, workMax: { wrist_flexors: 80 } };
    const built = buildAnnualPlan(plan, macro, { rebuild: 'all', level: 'intermediate' });
    const arms = built.plan.blocks.filter((b) => b.ref.kind === 'ARM');
    expect(arms.length).toBeGreaterThanOrEqual(2);
    const updated = {
      ...built.plan,
      blocks: built.plan.blocks.map((b) =>
        b.ref.blockKey === arms[1].ref.blockKey
          ? {
              ...b,
              status: 'stale' as const,
              config: { ...b.config, workMax: { wrist: 70 } as any, workMaxAuto: undefined },
            }
          : b,
      ),
    };
    const out = buildAnnualPlan(updated, macro, { level: 'intermediate', rebuild: 'all', sync: false });
    const second = out.plan.blocks.filter((b) => b.ref.kind === 'ARM')[1];
    const wm = ((second.result!.armPlan as any)?.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(wm.wrist_flexors).toBe(70);
    expect(wm.wrist).toBeUndefined();
  });
});
