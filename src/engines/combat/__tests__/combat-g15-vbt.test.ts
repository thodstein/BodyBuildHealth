/**
 * combat-g15-vbt.test.ts — G15: целевая скорость штанги (targetVelocity) от
 * РЕАЛЬНОГО pct через ПРО-профиль LVP движения.
 *
 * Инварианты:
 *  - канон mapCombatLift: жимы → bench, приседы → squat, становые/трэп/РДЛ →
 *    deadlift, тяги/подтягивания → row, изоляции на блоке и leg_press → null;
 *  - есть точный workMaxByExercise + вес → pct и targetVelocity из профиля
 *    ИМЕННО этого движения (bench ≠ squat), 2 знака;
 *  - pct вне 30..110 (границы store) → скорости нет: край профиля для 10%/200% —
 *    не прескрипция;
 *  - баллистика/изоляция/неизвестное движение → скорости нет (кривой скорости для
 *    них не существует, «калибровать» их жимом — врать);
 *  - нет якоря / нулевой вес / холд / разминка → ни pct, ни targetVelocity;
 *  - legacy-план: pct уже стоит, скорости нет → скорость добирается из того же pct;
 *  - повторная разметка идемпотентна, VBT-вводов в снимок план не добавляет.
 */
import { describe, it, expect } from 'vitest';
import { annotateCombatPct, combatTargetVelocityForPct } from '../combat-pct';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { isCombatLiftCalibrated, mapCombatLift } from '../combat-vbt.engine';
import { velocityForPct } from '../../pro/vbt.engine';
import type { CombatExercise, CombatInput, CombatPlan } from '../combat.types';

const BASE: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 3,
  bodyweight: 80,
};

/** Округление как в движке: 2 знака. */
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Минимальный план из одного упражнения — чистые случаи pct/targetVelocity. */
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
    id: 'cb_g15_synthetic',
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

const onlyExercise = (plan: CombatPlan): CombatExercise => plan.weeksData[0].sessions[0].exercises[0];

describe('G15: канон mapCombatLift — что вообще калибруется', () => {
  it('жимы → bench, приседы → squat (как было)', () => {
    for (const id of ['bench_bar', 'ohp', 'push_press', 'landmine_press']) expect(mapCombatLift(id), id).toBe('bench');
    for (const id of ['squat', 'front_squat', 'lunge', 'step_up']) expect(mapCombatLift(id), id).toBe('squat');
  });

  it('становые/трэп/РДЛ → deadlift; тяги и подтягивания → row, а не deadlift', () => {
    for (const id of ['deadlift', 'trap_bar_dead', 'rdl']) expect(mapCombatLift(id), id).toBe('deadlift');
    for (const id of ['row_bar', 'fat_bar_row', 'single_arm_row', 'high_pull', 'pulldown'])
      expect(mapCombatLift(id), id).toBe('row');
  });

  it('изоляции на блоке/резинке и leg_press → null (LVP базовых движений не применим)', () => {
    for (const id of ['face_pull', 'band_pull_apart', 'straight_pull']) expect(mapCombatLift(id), id).toBeNull();
    expect(mapCombatLift('leg_press')).toBeNull();
    expect(isCombatLiftCalibrated('face_pull')).toBe(false);
    expect(isCombatLiftCalibrated('band_pull_apart')).toBe(false);
    expect(isCombatLiftCalibrated('leg_press')).toBe(false);
    expect(isCombatLiftCalibrated('row_bar')).toBe(true);
  });

  it('баллистика и ротации по-прежнему null', () => {
    for (const id of ['box_jump', 'med_ball_throw', 'battle_rope', 'landmine_rotation', 'landmine_180', 'mystery_lift'])
      expect(mapCombatLift(id), id).toBeNull();
  });

  it('профиль тяги реально доезжает до targetVelocity: row_bar 100% → row 0.22', () => {
    const plan = syntheticPlan(
      [
        {
          id: 'row_bar',
          name: 'Тяга штанги',
          group: 'back',
          pattern: 'horizontal_pull',
          workSets: [{ reps: 5, rir: 2, weight: 100 }],
        },
      ],
      { workMaxByExercise: { row_bar: 100 } },
    );
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(100);
    expect(set.targetVelocity).toBe(round2(velocityForPct('row', 1)));
    expect(set.targetVelocity).toBe(0.22); // row, не deadlift-0.20
  });
});

describe('G15: targetVelocity от реального pct и профиля LVP движения', () => {
  it('bench_bar: якорь 100, вес 100 → pct 100 и скорость профиля bench (0.16), 2 знака', () => {
    expect(mapCombatLift('bench_bar')).toBe('bench');
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 100 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(100);
    expect(set.targetVelocity).toBe(round2(velocityForPct('bench', 1)));
    expect(set.targetVelocity).toBe(0.16); // MVT жима лёжа (Gonzalez-Badillo)
    expect(set.targetVelocity!).toBeGreaterThanOrEqual(0.1);
    expect(set.targetVelocity!).toBeLessThanOrEqual(1.5);
  });

  it('профиль — ИМЕННО движения: squat 100% → 0.30, не bench-0.16', () => {
    const plan = syntheticPlan(
      [{ id: 'squat', name: 'Присед', group: 'legs', pattern: 'squat', workSets: [{ reps: 5, rir: 2, weight: 100 }] }],
      {
        workMaxByExercise: { squat: 100 },
      },
    );
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(100);
    expect(set.targetVelocity).toBe(round2(velocityForPct('squat', 1)));
    expect(set.targetVelocity).toBe(0.3);
  });

  it('разные веса → скорость падает с ростом %1RM (не константа)', () => {
    const plan = syntheticPlan(
      [
        {
          id: 'bench_bar',
          workSets: [
            { reps: 5, rir: 2, weight: 60 },
            { reps: 5, rir: 2, weight: 80 },
            { reps: 5, rir: 2, weight: 100 },
          ],
        },
      ],
      { workMaxByExercise: { bench_bar: 100 } },
    );
    annotateCombatPct(plan);
    const sets = onlyExercise(plan).workSets;
    expect(sets.map((s) => s.pct)).toEqual([60, 80, 100]);
    expect(sets.map((s) => s.targetVelocity)).toEqual([
      round2(velocityForPct('bench', 0.6)),
      round2(velocityForPct('bench', 0.8)),
      round2(velocityForPct('bench', 1)),
    ]);
    expect(sets[0].targetVelocity!).toBeGreaterThan(sets[1].targetVelocity!);
    expect(sets[1].targetVelocity!).toBeGreaterThan(sets[2].targetVelocity!);
  });

  it('округление до 2 знаков на нецелом pct (73% → 0.56)', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 73 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(73);
    expect(set.targetVelocity).toBe(0.56); // интерполяция LVP bench 70–80%
    expect(set.targetVelocity).toBe(round2(velocityForPct('bench', 0.73)));
  });
});

describe('G15: нет реального pct или движение не калибруется → скорости нет', () => {
  it('баллистика/холды: box_jump и hollow_hold не получают ни pct, ни targetVelocity', () => {
    const plan = syntheticPlan(
      [
        {
          id: 'box_jump',
          name: 'Запрыгивания',
          group: 'legs',
          pattern: 'jump',
          workSets: [{ reps: 5, rir: 2, weight: 40 }],
        },
        {
          id: 'hollow_hold',
          name: 'Холлоу-холд',
          group: 'core',
          pattern: 'isolation',
          workSets: [{ reps: 1, rir: 2, weight: 20 }],
        },
      ],
      { workMaxByExercise: { box_jump: 80, hollow_hold: 40 } },
    );
    annotateCombatPct(plan);
    for (const ex of plan.weeksData[0].sessions[0].exercises) {
      expect(ex.workSets[0].pct, ex.id).toBeUndefined();
      expect(ex.workSets[0].targetVelocity, ex.id).toBeUndefined();
    }
  });

  it('нулевой вес: ни pct, ни targetVelocity', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 0 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    expect(onlyExercise(plan).workSets[0].pct).toBeUndefined();
    expect(onlyExercise(plan).workSets[0].targetVelocity).toBeUndefined();
  });

  it('нет якоря: pct нет — и скорости тоже нет (не выдумываем ни то, ни другое)', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 80 }] }]);
    annotateCombatPct(plan);
    expect(onlyExercise(plan).workSets[0].pct).toBeUndefined();
    expect(onlyExercise(plan).workSets[0].targetVelocity).toBeUndefined();
  });

  it('неизвестное движение: pct от точного якоря есть, скорости нет (нет калибровки)', () => {
    const plan = syntheticPlan(
      [
        {
          id: 'mystery_lift',
          name: 'X',
          group: 'other',
          pattern: 'unknown',
          workSets: [{ reps: 5, rir: 2, weight: 80 }],
        },
      ],
      { workMaxByExercise: { mystery_lift: 100 } },
    );
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(80);
    expect(set.targetVelocity).toBeUndefined();
    expect(combatTargetVelocityForPct('mystery_lift', 80)).toBeNull();
  });

  it('pct вне 30..110: pct остаётся правдой, а скорости края профиля нет', () => {
    expect(combatTargetVelocityForPct('bench_bar', 29)).toBeNull();
    expect(combatTargetVelocityForPct('bench_bar', 10)).toBeNull();
    expect(combatTargetVelocityForPct('bench_bar', 111)).toBeNull();
    expect(combatTargetVelocityForPct('bench_bar', 200)).toBeNull();
    // границы 30..110 включены
    expect(combatTargetVelocityForPct('bench_bar', 30)).toBe(round2(velocityForPct('bench', 0.3)));
    expect(combatTargetVelocityForPct('bench_bar', 110)).toBe(round2(velocityForPct('bench', 1)));

    const low = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 10 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(low);
    expect(onlyExercise(low).workSets[0].pct).toBe(10);
    expect(onlyExercise(low).workSets[0].targetVelocity).toBeUndefined();

    const high = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 200 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(high);
    expect(onlyExercise(high).workSets[0].pct).toBe(200);
    expect(onlyExercise(high).workSets[0].targetVelocity).toBeUndefined();
  });

  it('разминка не прескрибируется в скорости (warmupSets не трогаем)', () => {
    const plan = syntheticPlan(
      [
        {
          id: 'bench_bar',
          warmupSets: [{ reps: 5, rir: 4, weight: 40 }],
          workSets: [{ reps: 5, rir: 2, weight: 100 }],
        },
      ],
      { workMaxByExercise: { bench_bar: 100 } },
    );
    annotateCombatPct(plan);
    const ex = onlyExercise(plan);
    expect(ex.warmupSets![0].pct).toBeUndefined();
    expect(ex.warmupSets![0].targetVelocity).toBeUndefined();
    expect(ex.workSets[0].targetVelocity).toBe(0.16);
  });
});

describe('G15: legacy-план с pct без скорости — скорость добирается', () => {
  it('pct уже стоит → targetVelocity из этого pct, pct не пересчитывается', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 80, pct: 80 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    const set = onlyExercise(plan).workSets[0];
    expect(set.pct).toBe(80);
    expect(set.targetVelocity).toBe(0.47);
    const before = JSON.parse(JSON.stringify(plan));
    annotateCombatPct(plan);
    expect(plan).toEqual(before);
  });

  it('pct есть, но движение не калибруется или pct вне 30..110 → скорости не появляется', () => {
    const plan = syntheticPlan([
      {
        id: 'face_pull',
        name: 'Face pull',
        group: 'shoulders',
        pattern: 'isolation',
        workSets: [{ reps: 15, rir: 2, weight: 25, pct: 100 }],
      },
      { id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 10, pct: 10 }] },
    ]);
    annotateCombatPct(plan);
    for (const ex of plan.weeksData[0].sessions[0].exercises) {
      expect(ex.workSets[0].pct, ex.id).toBeDefined();
      expect(ex.workSets[0].targetVelocity, ex.id).toBeUndefined();
    }
  });

  it('повторный finalize старого плана: pct цел, скорость восстановлена, второй прогон стабилен', () => {
    const fresh = finalizeCombatPlan(buildCombatPlan({ ...BASE, workMaxByExercise: { bench_bar: 80 } }));
    const legacy: CombatPlan = JSON.parse(JSON.stringify(fresh));
    let stripped = 0;
    for (const w of legacy.weeksData)
      for (const s of w.sessions)
        for (const e of s.exercises)
          for (const st of e.workSets)
            if (st.targetVelocity != null) {
              delete st.targetVelocity;
              stripped++;
            }
    expect(stripped).toBeGreaterThan(0);
    const pctBefore = legacy.weeksData[0].sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.id === 'bench_bar')!
      .workSets.map((s) => s.pct);

    const upgraded = finalizeCombatPlan(legacy);
    const bench = upgraded.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'bench_bar')!;
    expect(bench.workSets.map((s) => s.pct)).toEqual(pctBefore);
    expect(bench.workSets.some((s) => s.targetVelocity != null)).toBe(true);

    const stable = JSON.parse(JSON.stringify(upgraded));
    finalizeCombatPlan(upgraded);
    expect(upgraded).toEqual(stable);
  });
});

describe('G15: идемпотентность и граница снимка', () => {
  it('реальный finalize-план: скорость только у калибруемых сетов с pct, в границах 0.1..1.5', () => {
    const plan = finalizeCombatPlan(buildCombatPlan({ ...BASE, workMaxByExercise: { bench_bar: 80 } }));
    for (const ex of plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises)))
      for (const set of ex.workSets) {
        if (set.targetVelocity == null) continue;
        expect(typeof set.pct, ex.id).toBe('number');
        expect(mapCombatLift(ex.id), ex.id).not.toBeNull();
        expect(set.targetVelocity, ex.id).toBeGreaterThanOrEqual(0.1);
        expect(set.targetVelocity, ex.id).toBeLessThanOrEqual(1.5);
      }
    const bench = plan.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'bench_bar')!;
    const fullPct = bench.workSets.filter((s) => s.pct === 100);
    expect(fullPct.length).toBeGreaterThan(0);
    expect(fullPct.every((s) => s.targetVelocity === 0.16)).toBe(true);
  });

  it('повторная разметка не меняет ни pct, ни targetVelocity (deep equal)', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 80 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    const first = onlyExercise(plan).workSets[0].targetVelocity;
    const before = JSON.parse(JSON.stringify(plan));
    annotateCombatPct(plan);
    expect(plan).toEqual(before);
    expect(onlyExercise(plan).workSets[0].targetVelocity).toBe(first);
  });

  it('аннотация не пишет VBT-вводы в снимок плана (граница «VBT убран из UI»)', () => {
    const plan = syntheticPlan([{ id: 'bench_bar', workSets: [{ reps: 5, rir: 2, weight: 80 }] }], {
      workMaxByExercise: { bench_bar: 100 },
    });
    annotateCombatPct(plan);
    const snap = plan.inputSnapshot as unknown as Record<string, unknown>;
    expect(snap).not.toHaveProperty('velocityLossPct');
    expect(snap).not.toHaveProperty('vbtHistory');
    expect(snap).not.toHaveProperty('velocityLossPerLift');
    expect(onlyExercise(plan).workSets[0].targetVelocity).toBe(0.47);
  });
});
