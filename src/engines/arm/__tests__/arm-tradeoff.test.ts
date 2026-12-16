import { describe, expect, it } from 'vitest';
import { applyArmTradeoffToPlan, normalizeArmTradeoff } from '../arm-tradeoff.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { getArmLandmarks } from '../arm-volume-landmarks.engine';
import { aggregateArmVolume, perExerciseCap } from '../arm-volume.engine';

function mkEx(muscle: string, sets: number, extra: Record<string, unknown> = {}): any {
  return {
    muscle,
    name: `${muscle} ex`,
    role: 'primary',
    character: 'тяж',
    sets,
    repsRange: [6, 10],
    rir: 2,
    workSets: Array.from({ length: sets }, () => ({ reps: 8, rir: 2, weight: 20 })),
    ...extra,
  };
}

function mkPlan(sessions: any[][], extras: Record<string, unknown> = {}, weekNo = 1): any {
  return {
    pattern: { id: 'test', name: 'Test' },
    discipline: 'armwrestling',
    level: 'intermediate',
    weeks: [
      {
        week: weekNo,
        phase: 'accumulation',
        sessions: sessions.map((exercises, i) => ({
          day: i + 1,
          weekOffset: 0,
          character: 'тяж',
          sessionTag: i === 0 ? 'TableHeavy' : 'GripHeavy',
          exercises,
        })),
      },
    ],
    rationale: [],
    ...extras,
  };
}

function schedule(
  mode: 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor',
  donors: string[],
  targets: string[],
  weekStart = 1,
  weekEnd = 1,
): any {
  return { blocks: [{ weekStart, weekEnd, targets, tradeoff: { mode, donorMuscles: donors } }] };
}

function expectIntegrity(plan: any): void {
  for (const week of plan.weeks) {
    for (const sess of week.sessions) {
      for (const ex of sess.exercises) {
        expect(ex.sets, `${ex.name}: sets === workSets.length`).toBe(ex.workSets.length);
      }
    }
  }
}

describe('arm-tradeoff: reduce_direct_to_floor', () => {
  it('снимает ровно дефицит до MEV (а не 1 сет на упражнение)', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)]]);
    const mev = getArmLandmarks('intermediate', 'wrist_flexors').mev;
    expect(mev).toBe(8);
    applyArmTradeoffToPlan(plan, schedule('reduce_direct_to_floor', ['wrist_flexors'], ['pronators']), 'intermediate');
    const [donor, target] = plan.weeks[0].sessions[0].exercises;
    expect(donor.sets).toBe(mev);
    expect(donor.workSets.length).toBe(mev);
    expect(target.sets).toBe(5); // +4 перенесённых сета
    expect(target.workSets.length).toBe(5);
    expectIntegrity(plan);
  });

  it('переносит ровно снятое количество и не добавляет сверх removed', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)], [mkEx('pronators', 1)]]);
    const beforeTargets = plan.weeks[0].sessions.reduce(
      (a: number, s: any) =>
        a + s.exercises.filter((e: any) => e.muscle === 'pronators').reduce((x: number, e: any) => x + e.sets, 0),
      0,
    );
    applyArmTradeoffToPlan(plan, schedule('reduce_direct_to_floor', ['wrist_flexors'], ['pronators']), 'intermediate');
    const afterTargets = plan.weeks[0].sessions.reduce(
      (a: number, s: any) =>
        a + s.exercises.filter((e: any) => e.muscle === 'pronators').reduce((x: number, e: any) => x + e.sets, 0),
      0,
    );
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBe(8);
    expect(afterTargets - beforeTargets).toBe(4);
    expectIntegrity(plan);
  });

  it('уважает per-exercise cap и MRV цели, не превышая снятое количество', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('side_pressure', 2)]]);
    applyArmTradeoffToPlan(
      plan,
      schedule('reduce_direct_to_floor', ['wrist_flexors'], ['side_pressure']),
      'intermediate',
    );
    const [donor, target] = plan.weeks[0].sessions[0].exercises;
    const cap = perExerciseCap('side_pressure', 'intermediate');
    expect(cap).toBe(3);
    expect(donor.sets).toBe(8);
    expect(target.sets).toBe(cap); // 2 -> 3, дальше cap; 3 сета остались непереданными
    expect(target.sets - 2).toBeLessThanOrEqual(12 - 8);
    expectIntegrity(plan);
  });

  it('не добавляет целевым, если снимать нечего (донор на полу)', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 8), mkEx('pronators', 2)]]);
    applyArmTradeoffToPlan(plan, schedule('reduce_direct_to_floor', ['wrist_flexors'], ['pronators']), 'intermediate');
    const [donor, target] = plan.weeks[0].sessions[0].exercises;
    expect(donor.sets).toBe(8);
    expect(target.sets).toBe(2);
    expectIntegrity(plan);
  });
});

describe('arm-tradeoff: remove_direct_when_indirect_covers_floor', () => {
  it('снимает прямую до пола, когда косвенная нагрузка закрывает MEV', () => {
    // hammer_curl даёт wrist_flexors 0.3 × 30 = 9 >= MEV 8.
    const plan = mkPlan([
      [mkEx('wrist_flexors', 12), mkEx('pronators', 1)],
      [mkEx('brachialis', 30, { movementPattern: 'hammer_curl' })],
    ]);
    applyArmTradeoffToPlan(
      plan,
      schedule('remove_direct_when_indirect_covers_floor', ['wrist_flexors'], ['pronators']),
      'intermediate',
    );
    const donor = plan.weeks[0].sessions[0].exercises[0];
    expect(donor.sets).toBe(1); // пол упражнения — 1 сет
    expect(donor.workSets.length).toBe(1);
    expectIntegrity(plan);
  });

  it('при неполной косвенной снижает прямую только до остатка MEV', () => {
    // 10 × 0.3 = 3 < MEV 8 → прямой остаток 5, эффективный 8.
    const plan = mkPlan([
      [mkEx('wrist_flexors', 12), mkEx('pronators', 1)],
      [mkEx('brachialis', 10, { movementPattern: 'hammer_curl' })],
    ]);
    applyArmTradeoffToPlan(
      plan,
      schedule('remove_direct_when_indirect_covers_floor', ['wrist_flexors'], ['pronators']),
      'intermediate',
    );
    const donor = plan.weeks[0].sessions[0].exercises[0];
    expect(donor.sets).toBe(5);
    expect(aggregateArmVolume([plan.weeks[0] as any]).wrist_flexors.effectiveSets).toBeGreaterThanOrEqual(
      getArmLandmarks('intermediate', 'wrist_flexors').mev,
    );
    expectIntegrity(plan);
  });

  it('без косвенной — безопасный фолбэк до прямого MEV', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)]]);
    applyArmTradeoffToPlan(
      plan,
      schedule('remove_direct_when_indirect_covers_floor', ['wrist_flexors'], ['pronators']),
      'intermediate',
    );
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBe(8);
    expectIntegrity(plan);
  });

  it('использует weeklyVolume, если паттерны упражнений не дают косвенной', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)]], {
      weeklyVolume: { 1: { wrist_flexors: { directSets: 12, effectiveSets: 20, tendonSets: 12 } } },
    });
    applyArmTradeoffToPlan(
      plan,
      schedule('remove_direct_when_indirect_covers_floor', ['wrist_flexors'], ['pronators']),
      'intermediate',
    );
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBe(1);
    expectIntegrity(plan);
  });
});

describe('arm-tradeoff: идемпотентность и пустые входы', () => {
  it('повторный вызов не снимает и не добавляет сеты дважды', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)]]);
    const sched = schedule('reduce_direct_to_floor', ['wrist_flexors'], ['pronators']);
    applyArmTradeoffToPlan(plan, sched, 'intermediate');
    const donorAfter = plan.weeks[0].sessions[0].exercises[0].sets;
    const targetAfter = plan.weeks[0].sessions[0].exercises[1].sets;
    const again = applyArmTradeoffToPlan(plan, sched, 'intermediate');
    expect(again).toBe(plan);
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBe(donorAfter);
    expect(plan.weeks[0].sessions[0].exercises[1].sets).toBe(targetAfter);
    expectIntegrity(plan);
  });

  it('пустые/неприменимые входы — no-op без бросков', () => {
    const plan = mkPlan([[mkEx('wrist_flexors', 12), mkEx('pronators', 1)]]);
    expect(normalizeArmTradeoff(undefined)).toEqual({ mode: 'none', donorMuscles: [] });
    expect(applyArmTradeoffToPlan(plan, { blocks: [] }, 'intermediate')).toBe(plan);
    expect(applyArmTradeoffToPlan(plan, { blocks: [{ weekStart: 1, weekEnd: 1, targets: [] }] }, 'intermediate')).toBe(
      plan,
    );
    expect(
      applyArmTradeoffToPlan(
        plan,
        {
          blocks: [
            {
              weekStart: 1,
              weekEnd: 1,
              targets: ['pronators'],
              tradeoff: { mode: 'none', donorMuscles: ['wrist_flexors'] },
            },
          ],
        },
        'intermediate',
      ),
    ).toBe(plan);
    expect(
      applyArmTradeoffToPlan(
        plan,
        {
          blocks: [
            {
              weekStart: 5,
              weekEnd: 6,
              targets: ['pronators'],
              tradeoff: { mode: 'reduce_direct_to_floor', donorMuscles: ['wrist_flexors'] },
            },
          ],
        },
        'intermediate',
      ),
    ).toBe(plan);
    expect(applyArmTradeoffToPlan(plan, null as any, 'intermediate')).toBe(plan);
    expect(
      applyArmTradeoffToPlan(
        { ...plan, weeks: [] },
        schedule('reduce_direct_to_floor', ['wrist_flexors'], ['pronators']),
        'intermediate',
      ),
    ).toEqual({ ...plan, weeks: [] });
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBe(12);
    expect(plan.weeks[0].sessions[0].exercises[1].sets).toBe(1);
  });
});

describe('arm-tradeoff + finalize: снятый донор не возвращается MEV-floor', () => {
  it('finalizeArmPlan не добивает донора обратно до MEV при remove_direct_when_indirect_covers_floor', () => {
    const plan: any = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'toproll',
      weeks: 4,
      specialization: true,
      weakPoints: ['pronators'],
      specializationSchedule: [
        {
          id: 'b1',
          weekStart: 1,
          weekEnd: 4,
          targets: ['pronators'],
          tradeoff: { mode: 'remove_direct_when_indirect_covers_floor', donorMuscles: ['wrist_flexors'] },
        },
      ],
    } as any);
    const wk = plan.weeks[0];
    const donorEx = wk.sessions.flatMap((s: any) => s.exercises).filter((e: any) => e.muscle === 'wrist_flexors');
    expect(donorEx.length).toBeGreaterThan(0);
    for (const e of donorEx) {
      e.sets = 12;
      e.workSets = Array.from({ length: 12 }, () => ({ reps: 8, rir: 2, weight: 20 }));
    }
    // косвенная на wrist_flexors через hammer_curl ≥ MEV
    wk.sessions[wk.sessions.length - 1].exercises.push(
      mkEx('brachialis', 30, { movementPattern: 'hammer_curl' }),
    );
    const out: any = finalizeArmPlan(plan, { level: 'intermediate' });
    const wkOut = out.weeks.find((w: any) => w.week === 1);
    const directAfter = wkOut.sessions
      .flatMap((s: any) => s.exercises)
      .filter((e: any) => e.muscle === 'wrist_flexors')
      .reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0);
    const mev = getArmLandmarks('intermediate', 'wrist_flexors').mev;
    expect((out as any)._tradeoffApplied).toBe(true);
    expect(directAfter).toBeLessThan(mev);
  });
  it('помечает донора при неполной косвенной, даже если снимать нечего (direct 4 < target 5 < MEV 8)', () => {
    const plan = mkPlan([
      [mkEx('wrist_flexors', 4), mkEx('pronators', 1)],
      [mkEx('brachialis', 13, { movementPattern: 'hammer_curl' })],
    ]);
    applyArmTradeoffToPlan(
      plan,
      schedule('remove_direct_when_indirect_covers_floor', ['wrist_flexors'], ['pronators']),
      'intermediate',
    );
    const donor = plan.weeks[0].sessions[0].exercises[0];
    expect(donor.sets).toBe(4);
    expect((plan.weeks[0] as any).__armTradeoffIndirectDonors).toContain('wrist_flexors');
  });
});
