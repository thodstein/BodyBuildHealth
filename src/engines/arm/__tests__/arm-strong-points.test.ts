/**
 * arm-strong-points.test.ts — сильные стороны в ARM-планировщике:
 * 1) builder учитывает `strongPoints` (поддерживающий объём ×0.9, слабая зона приоритетнее);
 * 2) техника (hook/toproll/press) реально меняет программу (MRV техника-спец + rationale);
 * 3) `arm-technique-advisor` связывает слабые/сильные зоны с подсказкой техники.
 */
import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { recommendArmTechnique } from '../arm-technique-advisor.engine';
import { ARM_MUSCLES, type ArmBuilderInput } from '../arm-types';
import { ARM_TENDON_MUSCLES } from '../arm-tendon-sets.engine';

const BASE: ArmBuilderInput = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
  daysPerWeek: 4,
  mode: 'standard',
  planStartWeek: '2027-01-04',
  workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
};

const mrvOf = (plan: ReturnType<typeof buildArmPlan>, muscle: string): number =>
  Number((plan.volumeTargets as Record<string, { mrv?: number }> | undefined)?.[muscle]?.mrv);

function build(patch: Partial<ArmBuilderInput>) {
  const raw = buildArmPlan({ ...BASE, ...patch });
  return finalizeArmPlan(raw, { level: 'intermediate' });
}

describe('ARM builder: strongPoints (сильные стороны)', () => {
  it('без strongPoints недели и rationale идентичны базовым (поведение по умолчанию не меняется)', () => {
    const a = build({});
    const b = build({ strongPoints: [] });
    const c = build({ strongPoints: ['not_a_muscle', '__proto__'] });
    const core = (p: ReturnType<typeof build>) => JSON.stringify({ weeks: p.weeks, rationale: p.rationale });
    expect(core(a)).toBe(core(b));
    expect(core(a)).toBe(core(c));
    expect(a.rationale.join(' ')).not.toContain('Сильные зоны');
  });

  it('сильные зоны получают поддерживающий объём ×0.9 и строку в rationale', () => {
    const base = build({});
    const withStrong = build({ strongPoints: ['pronators', 'risers'] });
    const basePron = mrvOf(base, 'pronators');
    const strongPron = mrvOf(withStrong, 'pronators');
    expect(basePron).toBeGreaterThan(3);
    expect(strongPron).toBeLessThan(basePron);
    expect(strongPron).toBeLessThanOrEqual(Math.round(basePron * 0.9));
    expect(strongPron).toBeGreaterThanOrEqual(Math.max(3, Math.floor(basePron * 0.9)));
    const rationale = withStrong.rationale.join('\n');
    expect(rationale).toContain('Сильные зоны');
    expect(rationale).toMatch(/Пронаторы|pronators/i);
    // нетронутые мышцы не изменились
    expect(mrvOf(withStrong, 'brachialis')).toBe(mrvOf(base, 'brachialis'));
  });

  it('малые MRV (≤5) тоже снижаются: ×0.9 не съедается округлением (в т.ч. при lab-множителе)', () => {
    for (const patch of [
      { labMrvMultiplier: 0.6 },
      { level: 'beginner', labMrvMultiplier: 0.6 },
    ] as Partial<ArmBuilderInput>[]) {
      const base = build({ ...patch });
      const strong = build({ ...patch, strongPoints: [...ARM_MUSCLES] });
      let low = 0;
      for (const m of ARM_MUSCLES) {
        const b = mrvOf(base, m);
        const s = mrvOf(strong, m);
        if (b === undefined || s === undefined) continue;
        if (b > 3) expect(s, `${m}: ${b} → ${s}`).toBeLessThan(b);
        else expect(s, m).toBe(3);
        if (b <= 5) low++;
      }
      expect(low).toBeGreaterThan(0);
    }
  });

  it('strongPoints: tendon-cap, humerus-cap и gripFocus не блокируют ×0.9', () => {
    const tendon = [...ARM_TENDON_MUSCLES];
    expect(tendon.length).toBeGreaterThan(0);
    const base = build({});
    const strong = build({ strongPoints: tendon });
    for (const m of tendon) {
      const b = mrvOf(base, m);
      const s = mrvOf(strong, m);
      if (b === undefined || s === undefined) continue;
      if (b > 3) expect(s, `tendon ${m}: ${b} → ${s}`).toBeLessThan(b);
      else expect(s, m).toBe(3);
    }
    // side_pressure под humerus-cap (base × 1.2) тоже снижается у сильной зоны.
    const spBase = mrvOf(base, 'side_pressure');
    const spStrong = mrvOf(build({ strongPoints: ['side_pressure'] }), 'side_pressure');
    if (spBase > 3) expect(spStrong, `side_pressure: ${spBase} → ${spStrong}`).toBeLessThan(spBase);
    // gripFocus (×1.15) + strong ×0.9: сильная зона ниже той же с gripFocus без strongPoints.
    const gBase = mrvOf(build({ gripFocus: 'crush' }), 'grip_crush');
    const gStrong = mrvOf(build({ gripFocus: 'crush', strongPoints: ['grip_crush'] }), 'grip_crush');
    if (gBase > 3) expect(gStrong, `grip_crush: ${gBase} → ${gStrong}`).toBeLessThan(gBase);
  });

  it('слабая зона приоритетнее сильной: одна и та же мышца не получает ×0.9', () => {
    const withWeak = build({ weakPoints: ['pronators'] });
    const withBoth = build({ weakPoints: ['pronators'], strongPoints: ['pronators'] });
    expect(mrvOf(withBoth, 'pronators')).toBe(mrvOf(withWeak, 'pronators'));
    expect(withBoth.rationale.join(' ')).not.toContain('Сильные зоны');
  });

  it('focusGroup и цель спец-блока исключают мышцу из strong-support', () => {
    const strong = build({ strongPoints: ['pronators', 'risers'] });
    const focused = build({ strongPoints: ['pronators', 'risers'], focusGroup: 'pronators' });
    const base = build({});
    // focusGroup даёт ×1.3, strong ×0.9 не применяется к pronators
    expect(mrvOf(focused, 'pronators')).toBeGreaterThan(mrvOf(strong, 'pronators'));
    expect(mrvOf(focused, 'pronators')).toBeGreaterThanOrEqual(mrvOf(base, 'pronators'));
    // остальные сильные зоны (risers) по-прежнему ×0.9
    expect(mrvOf(focused, 'risers')).toBe(mrvOf(strong, 'risers'));
  });

  it('план с strongPoints детерминирован', () => {
    const a = build({ strongPoints: ['pronators'] });
    const b = build({ strongPoints: ['pronators'] });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('алиасы и пробелы нормализуются: weak/focus приоритетнее strong (cup_medial → wrist_flexors)', () => {
    const weak = build({ weakPoints: ['cup_medial'] });
    const both = build({ weakPoints: [' CUP_MEDIAL '], strongPoints: [' wrist_flexors ', ' pronators '] });
    // слабая зона (алиас) остаётся слабой: ×0.9 к ней не применяется
    expect(mrvOf(both, 'wrist_flexors')).toBe(mrvOf(weak, 'wrist_flexors'));
    const m = /Сильные зоны \(([^)]*)\)/.exec(both.rationale.join('\n'));
    expect(m).toBeTruthy();
    expect(m![1]).toContain('Пронаторы');
    expect(m![1]).not.toContain('Сгибатели кисти');
    // алиас в focusGroup нормализуется и исключает мышцу из strong-support
    const focused = build({ focusGroup: 'cup_medial', strongPoints: ['wrist_flexors'] });
    expect(focused.rationale.join(' ')).not.toContain('Сильные зоны');
    expect(mrvOf(focused, 'wrist_flexors')).toBeGreaterThan(mrvOf(weak, 'wrist_flexors'));
  });
});

describe('ARM builder: техника реально меняет программу', () => {
  it('hook / toproll / press дают разные MRV техника-спец мышц и строку техники в rationale', () => {
    const hook = build({ technique: 'hook' });
    const toproll = build({ technique: 'toproll' });
    const press = build({ technique: 'press' });
    const balanced = build({ technique: 'balanced' });
    // hook ×1.3 на supinators/brachialis; toproll ×1.3 на pronators/risers; press ×1.3 на side_pressure
    expect(mrvOf(hook, 'supinators')).toBeGreaterThan(mrvOf(balanced, 'supinators'));
    expect(mrvOf(toproll, 'pronators')).toBeGreaterThan(mrvOf(balanced, 'pronators'));
    expect(mrvOf(press, 'side_pressure')).toBeGreaterThan(mrvOf(balanced, 'side_pressure'));
    expect(hook.rationale.join(' ')).toMatch(/техника: Хук/);
    expect(toproll.rationale.join(' ')).toMatch(/техника: Топролл/);
    expect(press.rationale.join(' ')).toMatch(/техника: Пресс/);
    expect(JSON.stringify(hook)).not.toBe(JSON.stringify(toproll));
  });

  it('техника + слабые зоны + сильные зоны вместе: план валиден и содержит rationale обеих зон', () => {
    const plan = build({
      technique: 'toproll',
      weakPoints: ['wrist_flexors', 'brachialis'],
      strongPoints: ['pronators', 'risers'],
      goal: 'strength',
    });
    expect(plan.weeks.length).toBe(4);
    expect(plan.volumeTargets).toBeTruthy();
    const rationale = plan.rationale.join('\n');
    expect(rationale).toMatch(/техника: Топролл/);
    expect(rationale).toContain('Сильные зоны');
    expect(plan.validation?.blocked?.length || 0).toBe(0);
  });
});

describe('Связка: профиль → подсказка техники → программа', () => {
  it('сильные pronators/risers → совет toproll; план с этой техникой усиливает её мышцы', () => {
    const advice = recommendArmTechnique({ strongMuscles: ['pronators', 'risers'], currentTechnique: 'balanced' });
    expect(advice.recommended).toBe('toproll');
    const chosen = build({ technique: advice.recommended || 'balanced' });
    const balanced = build({ technique: 'balanced' });
    expect(mrvOf(chosen, 'pronators')).toBeGreaterThan(mrvOf(balanced, 'pronators'));
  });

  it('слабые supinators/brachialis + сильные pronators/risers → совет toproll, а не hook', () => {
    const advice = recommendArmTechnique({
      weakMuscles: ['supinators', 'brachialis'],
      strongMuscles: ['pronators', 'risers'],
      currentTechnique: 'balanced',
      deadPoints: ['cup_start'],
    });
    expect(advice.recommended).toBe('toproll');
    expect(advice.confidence).not.toBe('low');
  });
});
