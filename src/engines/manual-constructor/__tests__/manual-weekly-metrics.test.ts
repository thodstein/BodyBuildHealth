/**
 * manual-weekly-metrics.test.ts — недельная динамика ручной программы:
 * тоннаж, средний RIR, лучший e1RM (Epley+RIR) по неделям; deload-бейдж,
 * bodyweight без весов → null, warmupActivator вне объёма, пустая программа,
 * partial-флаг для hybrid формы 2.
 */
import { describe, expect, it } from 'vitest';
import { computeWeeklyProgressionMetrics } from '../manual-weekly-metrics';
import { applyDupToManualProgram } from '../manual-dup.engine';
import { createBlank } from '../../user-program/program-store';
import type { UserBlock, UserProgram, UserSession, UserSet, UserWeek } from '../../user-program/user-program.types';

function mkBlock(id: string, muscle: string, sets: UserSet[], extra: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: 'Упражнение ' + id,
    muscle,
    role: 'primary',
    sets,
    ...extra,
  };
}

function mkSession(id: string, blocks: UserBlock[]): UserSession {
  return { id, name: 'День ' + id, focus: '', blocks };
}

function mkWeek(n: number, sessions: UserSession[], extra: Partial<UserWeek> = {}): UserWeek {
  return { week: n, phase: 'accumulation', deload: false, sessions, ...extra };
}

function bbProgram(weeks: UserWeek[]): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'weekly-metrics-bb';
  p.meta.weeks = weeks.length;
  p.bb!.weeks = weeks;
  return p;
}

describe('computeWeeklyProgressionMetrics', () => {
  it('2 недели (обычная + deload): tonnage/e1rmMax/avgRir считаются по сетам', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
          ]),
          mkBlock(
            'b2',
            'back',
            [
              { reps: '10-12', rir: 3, weight: 50 },
              { reps: '10-12', rir: 3, weight: 50 },
            ],
            { role: 'accessory', type: 'isolation' },
          ),
        ]),
      ]),
      mkWeek(
        2,
        [
          mkSession('s2', [
            mkBlock('b3', 'chest', [
              { reps: 10, rir: 4, weight: 40 },
              { reps: 10, rir: 4, weight: 40 },
            ]),
          ]),
        ],
        { phase: 'deload', deload: true },
      ),
    ]);

    const m = computeWeeklyProgressionMetrics(program);
    expect(m.rows).toHaveLength(2);

    const [w1, w2] = m.rows;
    expect(w1).toMatchObject({
      week: 1,
      phase: 'accumulation',
      deload: false,
      exercises: 2,
      sets: 5,
      // 3×100×8 + 2×50×10 = 2400 + 1000
      tonnage: 3400,
      avgRir: 2.4,
      // Epley+RIR: 100*(1+(8+2)/30)=133.333… → 133.3; 50*(1+(10+3)/30)=71.667
      e1rmMax: 133.3,
    });
    expect(w2).toMatchObject({
      week: 2,
      phase: 'deload',
      deload: true,
      exercises: 1,
      sets: 2,
      tonnage: 800,
      avgRir: 4,
      // 40*(1+(10+4)/30)=58.667… → 58.7
      e1rmMax: 58.7,
    });

    expect(m.totalTonnage).toBe(4200);
    expect(m.bestE1rm).toBe(133.3);
  });

  it('bodyweight/без весов: tonnage/e1rmMax/avgRir = null, упражнения и сеты считаются', () => {
    const sets = [
      { reps: 12, weight: 0 },
      { reps: '10-12' },
      { reps: 'AMRAP', weight: 20 }, // вес есть, но reps без цифр → не в тоннаж/e1RM
    ] as unknown as UserSet[];
    const program = bbProgram([mkWeek(1, [mkSession('s1', [mkBlock('b1', 'core', sets, { isBodyweight: true })])])]);
    const m = computeWeeklyProgressionMetrics(program);

    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({
      week: 1,
      exercises: 1,
      sets: 3,
      tonnage: null,
      avgRir: null,
      e1rmMax: null,
    });
    expect(m.totalTonnage).toBe(0);
    expect(m.bestE1rm).toBeNull();
  });

  it('AMRAP-сет с весом не идёт в тоннаж/e1RM, но числовой RIR и сет учитываются', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 'AMRAP', rir: 1, weight: 100 },
            { reps: 8, rir: 3, weight: 80 },
          ]),
        ]),
      ]),
    ]);
    const m = computeWeeklyProgressionMetrics(program);
    expect(m.rows[0].sets).toBe(2);
    expect(m.rows[0].tonnage).toBe(640);
    expect(m.rows[0].avgRir).toBe(2);
    // округление e1rmMax до 0.1: 80*(1+(8+3)/30)=109.333… → 109.3
    expect(m.rows[0].e1rmMax).toBe(109.3);
  });

  it('без числового RIR e1RM считается с дефолтным rir=2 (не как rir=0): w*(1+(reps+2)/30)', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [{ reps: 8, weight: 100 } as UserSet]),
          mkBlock('b2', 'chest', [{ reps: 8, rir: 2, weight: 100 }]),
          mkBlock('b3', 'chest', [{ reps: 8, rir: 0, weight: 100 }]),
        ]),
      ]),
    ]);
    const m = computeWeeklyProgressionMetrics(program);
    // 100*(1+(8+2)/30)=133.333… → 133.3; отсутствие RIR даёт тот же e1RM, что и rir=2,
    // и не 126.7 (rir=0 «до отказа»), как считалось раньше.
    expect(m.rows[0].e1rmMax).toBe(133.3);

    // Один сет без RIR: тот же дефолт 2, а не 0.
    const onlyMissing = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, weight: 100 } as UserSet])])]),
    ]);
    expect(computeWeeklyProgressionMetrics(onlyMissing).rows[0].e1rmMax).toBe(133.3);

    // Явный rir=0 по-прежнему честный отказ: 100*(1+8/30)=126.667 → 126.7.
    const zero = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 0, weight: 100 }])])]),
    ]);
    expect(computeWeeklyProgressionMetrics(zero).rows[0].e1rmMax).toBe(126.7);
  });

  it('e1RM (Epley+RIR) сохраняется до/после DUP: 100×10 RIR2 → 140; heavy DUP 5×RIR1 ≈ 140', () => {
    const beforeProgram = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 10, rir: 2, weight: 100 }])])]),
    ]);
    const before = computeWeeklyProgressionMetrics(beforeProgram);
    expect(before.rows[0].e1rmMax).toBe(140);
    expect(before.bestE1rm).toBe(140);

    const afterProgram = applyDupToManualProgram(beforeProgram, { mode: 'full_dup', cycleDays: 3 }).program;
    const set = afterProgram.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.reps).toBe(5);
    expect(set.rir).toBe(1);
    expect(set.weight).toBe(116.7);
    const after = computeWeeklyProgressionMetrics(afterProgram);
    expect(after.rows[0].e1rmMax).toBe(140);
    expect(Math.abs(after.rows[0].e1rmMax! - before.rows[0].e1rmMax!)).toBeLessThanOrEqual(0.1);
  });

  it('warmupActivator не входит в упражнения/сеты/тоннаж/RIR/e1RM', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('warm', 'chest', [{ reps: 15, rir: 5, weight: 20 }], { warmupActivator: true }),
          mkBlock('b1', 'chest', [
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
          ]),
        ]),
      ]),
    ]);
    const m = computeWeeklyProgressionMetrics(program);
    expect(m.rows[0]).toMatchObject({
      exercises: 1,
      sets: 2,
      tonnage: 1600,
      avgRir: 2,
      e1rmMax: 133.3,
    });
  });

  it('пустая программа → rows=[], totalTonnage=0, bestE1rm=null', () => {
    const program = bbProgram([]);
    expect(computeWeeklyProgressionMetrics(program)).toEqual({
      rows: [],
      totalTonnage: 0,
      bestE1rm: null,
    });
  });

  it('источник недель: arm/combat/hybrid bbWeeks', () => {
    const week = mkWeek(1, [mkSession('s1', [mkBlock('b1', 'quads', [{ reps: 5, rir: 2, weight: 100 }])])]);

    const arm = createBlank('arm');
    arm.arm!.weeks = [week];
    expect(computeWeeklyProgressionMetrics(arm).rows[0].tonnage).toBe(500);

    const combat = createBlank('combat');
    combat.combat!.weeks = [week];
    expect(computeWeeklyProgressionMetrics(combat).rows[0].tonnage).toBe(500);

    const hybrid = createBlank('hybrid');
    hybrid.hybrid!.plRef.sourceCycleId = ''; // без ПЛ-цикла partial не выставляется
    hybrid.hybrid!.bbWeeks = [week];
    expect(computeWeeklyProgressionMetrics(hybrid).rows[0].tonnage).toBe(500);
    expect(computeWeeklyProgressionMetrics(hybrid).partial).toBeUndefined();
  });

  it('hybrid форма 2 (plRef.sourceCycleId есть, ПЛ-сила не встроена) → partial=true', () => {
    const hybrid = createBlank('hybrid');
    hybrid.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    hybrid.hybrid!.plInBbWeeks = false;
    hybrid.hybrid!.bbWeeks = [
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 2, weight: 100 }])])]),
    ];
    const m = computeWeeklyProgressionMetrics(hybrid);
    expect(m.partial).toBe(true);
    expect(m.rows[0].tonnage).toBe(800);
  });

  it('hybrid встроенная ПЛ-сила (plInBbWeeks: true / focus squat) → partial не выставляется', () => {
    const embedded = createBlank('hybrid');
    embedded.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    embedded.hybrid!.plInBbWeeks = true;
    embedded.hybrid!.bbWeeks = [
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 2, weight: 100 }])])]),
    ];
    expect(computeWeeklyProgressionMetrics(embedded).partial).toBeUndefined();

    const legacy = createBlank('hybrid');
    legacy.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    delete (legacy.hybrid as { plInBbWeeks?: boolean }).plInBbWeeks;
    legacy.hybrid!.bbWeeks = [
      mkWeek(1, [
        {
          ...mkSession('s1', [mkBlock('b1', 'quads', [{ reps: 5, rir: 2, weight: 100 }])]),
          focus: 'squat',
        },
      ]),
    ];
    expect(computeWeeklyProgressionMetrics(legacy).partial).toBeUndefined();
  });

  it('детерминированность: два вызова дают одинаковый результат', () => {
    const program = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: '8-10', rir: 2, weight: 82.5 }])])]),
    ]);
    const a = computeWeeklyProgressionMetrics(program);
    const b = computeWeeklyProgressionMetrics(program);
    expect(a).toEqual(b);
    // 82.5×8=660; Epley+RIR 82.5*(1+(8+2)/30)=110
    expect(a.rows[0].tonnage).toBe(660);
    expect(a.rows[0].e1rmMax).toBe(110);
  });
});
