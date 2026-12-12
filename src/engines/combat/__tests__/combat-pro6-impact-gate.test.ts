/**
 * combat-pro6-impact-gate.test.ts — PRO-6 impact-gate: lowImpactMode нельзя
 * обойти листом замены, а сводка impactLoad обязана считаться по факту.
 *
 * 1) violatesLowImpact — единый членский гейт (4 высокоударных id).
 * 2) validateCombatPlan называет высокоударный id, попавший в план при
 *    включённом режиме; без флага предупреждения нет.
 * 3) recomputeImpactLoad восстанавливает сводку после ручной правки/порчи.
 */
import { describe, it, expect } from 'vitest';
import { HIGH_IMPACT_IDS, violatesLowImpact } from '../combat-selection';
import { buildCombatPlan, validateCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan, recomputeImpactLoad } from '../combat-finalize.engine';
import { inCombatGroup } from '../combat-groups';
import type { CombatInput, CombatPlan } from '../combat.types';

const makeInput = (over: Partial<CombatInput> = {}): CombatInput =>
  ({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    ...over,
  }) as CombatInput;

const build = (over: Partial<CombatInput> = {}) => finalizeCombatPlan(buildCombatPlan(makeInput(over)));

/** Высокоударное упражнение, вставленное в план «руками» (лист замены в обход). */
const manualJump = () => ({
  id: 'box_jump',
  name: 'Прыжок на тумбу',
  group: 'legs',
  pattern: 'squat',
  role: 'accessory',
  character: 'лёг',
  sets: 3,
  reps: '5',
  rir: 2,
  weight: 0,
  workSets: [
    { reps: 5, rir: 2, weight: 0 },
    { reps: 5, rir: 2, weight: 0 },
    { reps: 5, rir: 2, weight: 0 },
  ],
});

const flushTotals = (plan: CombatPlan) => {
  for (const wk of plan.weeksData)
    wk.totalSets = wk.sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
};

const factPlyoSets = (plan: CombatPlan) =>
  plan.weeksData.reduce(
    (s, wk) =>
      s +
      wk.sessions.reduce(
        (a, sess) => a + sess.exercises.filter((e) => inCombatGroup(e.id, 'plyo')).reduce((x, e) => x + e.sets, 0),
        0,
      ),
    0,
  );

describe('PRO-6 impact-gate: HIGH_IMPACT_IDS / violatesLowImpact', () => {
  it('4 высокоударных id — true, остальные id строгих групп — false', () => {
    expect([...HIGH_IMPACT_IDS]).toEqual(['box_jump', 'depth_jump', 'broad_jump', 'med_ball_slam']);
    for (const id of HIGH_IMPACT_IDS) expect(violatesLowImpact(id), id).toBe(true);
    for (const id of ['med_ball_rot_throw', 'landmine_180', 'battle_rope'])
      expect(violatesLowImpact(id), id).toBe(false);
  });
});

describe('PRO-6 impact-gate: validateCombatPlan называет обойдённый id', () => {
  it('lowImpactMode:true + вставленный box_jump → warning с id', () => {
    const plan = build({ lowImpactMode: true, fightStyle: 'striker' });
    plan.weeksData[0].sessions[0].exercises.push(manualJump() as any);
    flushTotals(plan);

    const v = validateCombatPlan(plan);
    const hit = v.warnings.find((w) => w.includes('меньше ударной нагрузки') && w.includes('box_jump'));
    expect(hit, `warnings: ${v.warnings.join(' | ')}`).toBeTruthy();
    expect(hit).toContain('замените упражнение');
  });

  it('warning свежий: после удаления box_jump старая копия из validation не переживает пересчёт', () => {
    const plan = build({ lowImpactMode: true, fightStyle: 'striker' });
    plan.weeksData[0].sessions[0].exercises.push(manualJump() as any);
    flushTotals(plan);
    plan.validation = validateCombatPlan(plan);
    expect(plan.validation.warnings.some((w) => w.includes('box_jump') && w.includes('меньше ударной нагрузки'))).toBe(
      true,
    );

    plan.weeksData[0].sessions[0].exercises = plan.weeksData[0].sessions[0].exercises.filter(
      (e) => e.id !== 'box_jump',
    );
    flushTotals(plan);
    const fresh = validateCombatPlan(plan);
    expect(fresh.warnings.some((w) => w.includes('меньше ударной нагрузки'))).toBe(false);
  });

  it('без флага lowImpactMode того же warning нет (режим не выдумывает ограничение)', () => {
    const plan = build({ lowImpactMode: true, fightStyle: 'striker' });
    plan.weeksData[0].sessions[0].exercises.push(manualJump() as any);
    flushTotals(plan);
    delete (plan.inputSnapshot as any).lowImpactMode;

    const v = validateCombatPlan(plan);
    expect(v.warnings.some((w) => w.includes('меньше ударной нагрузки') && w.includes('box_jump'))).toBe(false);
  });
});

describe('PRO-6 impact-gate: recomputeImpactLoad честен после правок', () => {
  it('порча plyoSets/jumpSets восстанавливается по фактическим сетам, perWeek = недели', () => {
    const plan = build({ fightStyle: 'striker' });
    expect(plan.impactLoad).toBeTruthy();
    plan.impactLoad!.plyoSets = 999;
    plan.impactLoad!.jumpSets = 999;

    recomputeImpactLoad(plan);

    expect(plan.impactLoad!.plyoSets).toBe(factPlyoSets(plan));
    expect(plan.impactLoad!.plyoSets).not.toBe(999);
    // PRO-7: jumpSets включает слэм (HIGH_IMPACT_IDS), plyoSets — только прыжки.
    expect(plan.impactLoad!.jumpSets).toBeGreaterThanOrEqual(plan.impactLoad!.plyoSets);
    expect(plan.impactLoad!.jumpSets).toBeGreaterThan(0);
    expect(plan.impactLoad!.perWeek.length).toBe(plan.weeks);
    expect(plan.impactLoad!.perWeek.every((n) => n >= 0)).toBe(true);
    expect(plan.impactLoad!.perWeek.reduce((s, n) => s + n, 0)).toBe(plan.impactLoad!.plyoSets);
  });

  it('lowImpactMode: сводка остаётся нулевой по прыжкам после пересчёта', () => {
    const plan = build({ lowImpactMode: true, fightStyle: 'striker' });
    recomputeImpactLoad(plan);
    expect(plan.impactLoad!.jumpSets).toBe(0);
  });
});
