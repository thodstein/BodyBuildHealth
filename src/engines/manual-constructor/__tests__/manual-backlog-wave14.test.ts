/**
 * manual-backlog-wave14.test.ts — волна 14:
 *  - hybrid форма (2): объём/недели LMS-цикла повторяются по кругу при
 *    weeksOverride длиннее цикла (как в экспорте/PDF/ICS), фаза/делод считаются
 *    по номеру недели ЦИКЛА, а не по абсолютному номеру недели программы;
 *  - canReplace работает с упражнениями TA/SS-дополнений (EXERCISE_CATALOG_FULL).
 */
import { describe, expect, it } from 'vitest';
import { createBlank } from '../../user-program/program-store';
import { analyzeManualVolume } from '../manual-volume.engine';
import { canReplace } from '../../../core/exercise-catalog';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { replaceExercise } from '../../training.engine';

function makeHybridWithCycle(cycleId: string, weeksOverride: number) {
  const program = createBlank('hybrid');
  program.meta.id = `hybrid-wrap-${cycleId}-${weeksOverride}`;
  program.meta.title = 'Hybrid wrap';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 3;
  program.meta.weeks = weeksOverride;
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: cycleId, sessionIndices: [0, 1, 2] },
    bbWeeks: [],
    workMax: { squat: 150, bench: 100, deadlift: 180 },
    level: 'intermediate',
    weeksOverride,
    plInBbWeeks: false,
  };
  return program;
}

describe('hybrid форма (2): недели сверх длины цикла повторяют цикл по кругу', () => {
  it('cycle-01 (12 нед) при weeksOverride=14: недели 13–14 повторяют 1–2, а не 12-ю', () => {
    const ana = analyzeManualVolume(makeHybridWithCycle('cycle-01', 14), 'intermediate');

    expect(ana.weeks).toHaveLength(14);
    // Недели 13/14 — те же по составу/объёму, что 1/2 (повтор цикла по кругу).
    expect(ana.weeks[12].phase).toBe(ana.weeks[0].phase);
    expect(ana.weeks[13].phase).toBe(ana.weeks[1].phase);
    expect(ana.weeks[12].totals).toEqual(ana.weeks[0].totals);
    expect(ana.weeks[13].totals).toEqual(ana.weeks[1].totals);
    expect(ana.weeks[12].sessions).toHaveLength(ana.weeks[0].sessions.length);
    expect(ana.weeks[12].sessions.length).toBeGreaterThan(0);
  });

  it('cycle-bb-11 (12 нед, deload 5 и 9) при weeksOverride=17: неделя 17 = цикл-нед 5 → deload', () => {
    const program = makeHybridWithCycle('cycle-bb-11', 17);
    const cycle = getCycleById('cycle-bb-11');
    expect(cycle?.meta.deloadWeeks).toEqual([5, 9]);

    const ana = analyzeManualVolume(program, 'intermediate');
    expect(ana.weeks).toHaveLength(17);

    // Недели 5/9/17 — делод (17 = 12 + 5, повтор цикла по кругу).
    expect(ana.weeks[4].deload).toBe(true);
    expect(ana.weeks[8].deload).toBe(true);
    expect(ana.weeks[16].deload).toBe(true);
    expect(ana.weeks[16].phase).toBe('deload');
    // Повтор недели 5 цикла совпадает с самой неделей 5 по объёму.
    expect(ana.weeks[16].totals).toEqual(ana.weeks[4].totals);
    // Неделодная 13-я неделя = цикл-нед 1 (не делод).
    expect(ana.weeks[12].deload).toBe(false);
    expect(ana.weeks[12].totals).toEqual(ana.weeks[0].totals);
  });
});

describe('canReplace работает с упражнениями TA/SS-дополнений (FULL)', () => {
  it('deficit_snatch → snatch_pull (canReplace из TA-дополнения)', () => {
    expect(canReplace('deficit_snatch', 'snatch_pull')).toBe(true);
  });

  it('базовые замены не сломаны', () => {
    expect(canReplace('bench_bar', 'bench_db')).toBe(true);
    expect(canReplace('bench_bar', 'cable_fly')).toBe(false);
  });

  it('replaceExercise резолвит замену из TA/SS-дополнения (раньше возвращал null)', () => {
    expect(replaceExercise('deficit_snatch', 'snatch_pull')?.id).toBe('snatch_pull');
    expect(replaceExercise('bench_bar', 'bench_db')?.id).toBe('bench_db');
    expect(replaceExercise('bench_bar', 'cable_fly')).toBeNull();
  });
});
