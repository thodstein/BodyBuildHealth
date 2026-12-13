/**
 * combat-pct.test.ts — G2: %1RM от РЕАЛЬНОГО якоря пользователя.
 *
 * Инварианты:
 *  - точный workMaxByExercise[id] даёт pct 100 на весе, равном якорю;
 *  - групповой workMax — НЕ якорь: аксессуар из группы (face_pull) pct не получает;
 *  - без введённого максимума / нулевой вес / собственный вес / сани / переноски —
 *    pct НЕ ставится (движок не выдумывает якорь из BW-эвристик и дефолтов);
 *  - аннотация не клампит pct (10% и 200% — правда о весе), повторная разметка
 *    идемпотентна; границы 30..110 применяет только мост в UserSet;
 *  - мост в UserSet кладёт pctOf1RM в 0.3..1.1 + weightMode 'pct', кг сохраняет,
 *    а процент вне границ отбрасывает;
 *  - plan.id не меняется (билдер не трогаем).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { combatPlanToUserProgram } from '../combat-integration.engine';
import { annotateCombatPct, combatPctAnchor, COMBAT_PCT_MAX, COMBAT_PCT_MIN } from '../combat-pct';
import type { CombatExercise, CombatInput, CombatPlan } from '../combat.types';

const BASE: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 3,
  bodyweight: 80,
};

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...BASE, ...over });
const finalize = (over: Partial<CombatInput> = {}): CombatPlan => finalizeCombatPlan(build(over));
const allExercises = (plan: CombatPlan): CombatExercise[] =>
  plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const exById = (plan: CombatPlan, id: string, week = 1): CombatExercise => {
  const ex = plan.weeksData
    .find((w) => w.week === week)!
    .sessions.flatMap((s) => s.exercises)
    .find((e) => e.id === id);
  if (!ex) throw new Error(`нет упражнения ${id} в неделе ${week}`);
  return ex;
};

/** Минимальный план из одного упражнения — для чистых случаев pct. */
function syntheticPlan(exercises: Partial<CombatExercise>[], snapshot: Partial<CombatInput> = {}): CombatPlan {
  const full: CombatExercise[] = exercises.map((over) => ({
    id: 'bench_bar',
    name: 'Жим лёжа',
    group: 'chest',
    pattern: 'horizontal_push',
    role: 'primary',
    character: 'тяж',
    sets: 1,
    reps: '5',
    rir: 2,
    weight: 50,
    workSets: [{ reps: 5, rir: 2, weight: 50 }],
    ...over,
  }));
  return {
    id: 'cb_pct_synthetic',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [
      {
        week: 1,
        phase: 'gpp',
        sessions: [{ day: 1, week: 1, sessionTag: 'upper_power', character: 'тяж', exercises: full }],
      },
    ],
    rationale: [],
    inputSnapshot: { ...BASE, ...snapshot },
  };
}

describe('G2: якорь %1RM — только реальный workMax пользователя', () => {
  it('точный workMaxByExercise: вес = якорь → pct 100 на сете и на упражнении', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 80 }] }], {
      workMaxByExercise: { bench_bar: 80 },
    });
    annotateCombatPct(plan);
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.workSets[0].pct).toBe(100);
    expect(ex.pct).toBe(100);
  });

  it('групповой workMax — НЕ якорь: аксессуар группы pct не получает, точный bench — 100', () => {
    const groupOnly: Partial<CombatInput> = { workMax: { quads: 100, shoulders: 100 } };
    expect(combatPctAnchor('squat', groupOnly)).toBeNull();
    expect(combatPctAnchor('face_pull', groupOnly)).toBeNull();
    // точный максимум самого упражнения — законный якорь, даже для аксессуара
    expect(combatPctAnchor('face_pull', { workMaxByExercise: { face_pull: 25 } })).toBe(25);

    const plan = syntheticPlan(
      [
        {
          id: 'face_pull',
          name: 'Face pull',
          group: 'shoulders',
          pattern: 'horizontal_pull',
          role: 'accessory',
          workSets: [{ reps: 15, rir: 2, weight: 25 }],
        },
        {
          id: 'bench_bar',
          name: 'Жим лёжа',
          group: 'chest',
          pattern: 'horizontal_push',
          workSets: [{ reps: 5, rir: 2, weight: 80 }],
        },
      ],
      {
        workMaxByExercise: { bench_bar: 80 },
        workMax: { shoulders: 100, chest: 80 },
      },
    );
    annotateCombatPct(plan);
    const [facePull, bench] = plan.weeksData[0].sessions[0].exercises;
    expect(facePull.workSets[0].pct).toBeUndefined();
    expect(facePull.pct).toBeUndefined();
    expect(bench.workSets[0].pct).toBe(100);
    expect(bench.pct).toBe(100);
  });

  it('вес 0 / нет якоря / собственный вес / сани / переноски / неизвестная группа → pct нет', () => {
    const zero = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 0 }] }], {
      workMaxByExercise: { bench_bar: 80 },
    });
    annotateCombatPct(zero);
    expect(zero.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBeUndefined();

    const bodyweight = syntheticPlan(
      [
        {
          id: 'pullup',
          name: 'Подтягивания',
          group: 'back',
          pattern: 'vertical_pull',
          workSets: [{ reps: 5, rir: 2, weight: 50 }],
        },
      ],
      { workMaxByExercise: { pullup: 100 } },
    );
    annotateCombatPct(bodyweight);
    expect(bodyweight.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBeUndefined();

    const sled = syntheticPlan(
      [
        {
          id: 'sled_push',
          name: 'Сани',
          group: 'legs',
          pattern: 'carry',
          workSets: [{ reps: 10, rir: 2, weight: 40 }],
        },
      ],
      { workMaxByExercise: { sled_push: 80 } },
    );
    annotateCombatPct(sled);
    expect(sled.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBeUndefined();

    const carry = syntheticPlan(
      [
        {
          id: 'farmer_carry',
          name: 'Фермер',
          group: 'grip',
          pattern: 'carry',
          workSets: [{ reps: 30, rir: 2, weight: 40 }],
        },
      ],
      { workMaxByExercise: { farmer_carry: 80 } },
    );
    annotateCombatPct(carry);
    expect(carry.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBeUndefined();

    const unknown = syntheticPlan(
      [
        {
          id: 'mystery_lift',
          name: 'X',
          group: 'other',
          pattern: 'unknown',
          workSets: [{ reps: 5, rir: 2, weight: 50 }],
        },
      ],
      { workMax: { chest: 100 } },
    );
    annotateCombatPct(unknown);
    expect(unknown.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBeUndefined();
    expect(unknown.weeksData[0].sessions[0].exercises[0].pct).toBeUndefined();
  });

  it('реальный план без workMax: ни один сет не получает pct (BW-эвристики/дефолты — не якорь)', () => {
    const plan = finalize();
    for (const ex of allExercises(plan))
      for (const set of ex.workSets) expect(set.pct, `${ex.id} ${set.weight}кг`).toBeUndefined();
  });

  it('аннотация не клампит: 10% и 200% остаются правдой, мост их отбрасывает; 110% — граница store', () => {
    const low = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 10 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(low);
    expect(low.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBe(10);
    const lowProgram: any = combatPlanToUserProgram(low);
    const lowSet = lowProgram.combat.weeks[0].sessions[0].blocks[0].sets[0];
    expect(lowSet.pctOf1RM).toBeUndefined();
    expect(lowSet.weightMode).toBeUndefined();
    expect(lowSet.weight).toBe(10); // кг не потеряны

    const high = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 200 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(high);
    expect(high.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBe(200);
    const highProgram: any = combatPlanToUserProgram(high);
    const highSet = highProgram.combat.weeks[0].sessions[0].blocks[0].sets[0];
    expect(highSet.pctOf1RM).toBeUndefined();
    expect(highSet.weightMode).toBeUndefined();

    const boundary = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 110 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(boundary);
    expect(boundary.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBe(COMBAT_PCT_MAX);
    const boundaryProgram: any = combatPlanToUserProgram(boundary);
    expect(boundaryProgram.combat.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM).toBe(COMBAT_PCT_MAX / 100);

    const lowBoundary = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: COMBAT_PCT_MIN }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(lowBoundary);
    expect(lowBoundary.weeksData[0].sessions[0].exercises[0].workSets[0].pct).toBe(COMBAT_PCT_MIN);
    const lowBoundaryProgram: any = combatPlanToUserProgram(lowBoundary);
    expect(lowBoundaryProgram.combat.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM).toBe(COMBAT_PCT_MIN / 100);
  });

  it('ex.pct — только когда ВСЕ рабочие сеты совпали; разные pct → зеркала нет', () => {
    const mixed = syntheticPlan(
      [
        {
          id: 'bench_bar',
          workSets: [
            { reps: 5, rir: 2, weight: 50 },
            { reps: 5, rir: 2, weight: 60 },
          ],
        },
      ],
      { workMaxByExercise: { bench_bar: 100 } },
    );
    annotateCombatPct(mixed);
    const mixedEx = mixed.weeksData[0].sessions[0].exercises[0];
    expect(mixedEx.workSets.map((s) => s.pct)).toEqual([50, 60]);
    expect(mixedEx.pct).toBeUndefined();

    const same = syntheticPlan(
      [
        {
          id: 'bench_bar',
          workSets: [
            { reps: 5, rir: 2, weight: 100 },
            { reps: 5, rir: 2, weight: 100 },
          ],
        },
      ],
      { workMaxByExercise: { bench_bar: 100 } },
    );
    annotateCombatPct(same);
    expect(same.weeksData[0].sessions[0].exercises[0].pct).toBe(100);
  });
});

describe('G2: финализатор и мост в UserSet', () => {
  it('finalize размечает pct только по точному workMaxByExercise; build — нет; plan.id не меняется', () => {
    const built = build({ workMaxByExercise: { bench_bar: 80 }, workMax: { back: 72.5 } });
    const id = built.id;
    expect(allExercises(built).some((e) => e.workSets.some((s) => s.pct != null))).toBe(false);

    const done = finalizeCombatPlan(built);
    expect(done.id).toBe(id);
    const bench = exById(done, 'bench_bar', 1);
    expect(bench.workSets.every((s) => s.pct != null)).toBe(true);
    expect(bench.workSets[0].pct).toBe(100); // 80 кг при якоре 80
    // Групповой back=72.5 не является 1ПМ row_bar: процент не выдумывается.
    const row = exById(done, 'row_bar', 1);
    expect(row.workSets.every((s) => s.pct == null)).toBe(true);
    expect(row.pct).toBeUndefined();
  });

  it('повторная разметка идемпотентна (deep equal)', () => {
    const plan = finalize({ workMaxByExercise: { bench_bar: 80 } });
    const before = JSON.parse(JSON.stringify(plan));
    annotateCombatPct(plan);
    annotateCombatPct(plan);
    expect(plan).toEqual(before);
  });

  it("мост: pctOf1RM = pct/100 в 0.3..1.1, weightMode 'pct', кг сохранены", () => {
    const plan = finalize({ workMaxByExercise: { bench_bar: 80 } });
    const program: any = combatPlanToUserProgram(plan);
    const sets = program.combat.weeks.flatMap((w: any) =>
      w.sessions.flatMap((s: any) => s.blocks.flatMap((b: any) => b.sets)),
    );
    const withPct = sets.filter((s: any) => s.pctOf1RM != null);
    expect(withPct.length).toBeGreaterThan(0);
    for (const set of withPct) {
      expect(set.pctOf1RM).toBeGreaterThanOrEqual(0.3);
      expect(set.pctOf1RM).toBeLessThanOrEqual(1.1);
      expect(set.weightMode).toBe('pct');
      expect(typeof set.weight).toBe('number'); // кг не потеряны
    }
    expect(withPct.some((s: any) => s.pctOf1RM === 1 && s.weight === 80)).toBe(true);
  });

  it('план без pct: сеты уходят без pctOf1RM/weightMode, как раньше', () => {
    const plan = finalize();
    const program: any = combatPlanToUserProgram(plan);
    const planSets = allExercises(plan).flatMap((e) => e.workSets);
    const programSets = program.combat.weeks.flatMap((w: any) =>
      w.sessions.flatMap((s: any) => s.blocks.flatMap((b: any) => b.sets)),
    );
    expect(programSets.length).toBe(planSets.length);
    expect(programSets.every((s: any) => !('pctOf1RM' in s) && !('weightMode' in s))).toBe(true);
    for (let i = 0; i < planSets.length; i++) {
      const st = planSets[i];
      expect(programSets[i]).toEqual({
        reps: st.reps,
        rir: st.rir,
        weight: st.weight,
        ...(st.tempo ? { tempo: st.tempo } : {}),
        ...(st.restSeconds != null ? { restSec: st.restSeconds } : {}),
        ...(st.holdSeconds != null ? { holdSeconds: st.holdSeconds } : {}),
      });
    }
  });
});
