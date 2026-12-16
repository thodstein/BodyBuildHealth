import { describe, expect, it } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import type { UserWeek } from '../../../../engines/user-program/user-program.types';
import { programCounts } from '../program-counts';

function makeWeek(week: number, sessionCount: number, focus = 'chest'): UserWeek {
  return {
    week,
    phase: 'accumulation',
    deload: false,
    sessions: Array.from({ length: sessionCount }, (_, index) => ({
      id: `s_${week}_${index}`,
      name: `День ${index + 1}`,
      focus,
      blocks: [],
    })),
  };
}

function cycle01() {
  const cycle = getCycleById('cycle-01');
  expect(cycle, 'цикл cycle-01 должен быть в реестре LMS').toBeDefined();
  return cycle!;
}

describe('programCounts — PL', () => {
  it('PL LMS с пустыми customWeeks берёт недели/сессии из цикла', () => {
    const cycle = cycle01();
    const program = createBlank('pl');
    program.pl!.sourceCycleId = cycle.meta.id;
    program.pl!.customWeeks = [];

    const counts = programCounts(program);

    expect(counts).toEqual({
      weeks: cycle.meta.weeks,
      sessions: cycle.meta.sessionsPerWeek * cycle.meta.weeks,
    });
    expect(counts.weeks).toBeGreaterThan(0);
    expect(counts.sessions).toBeGreaterThan(0);
  });

  it('PL LMS со стартерным customWeeks всё равно считает по циклу', () => {
    const cycle = cycle01();
    const program = createBlank('pl');
    program.pl!.sourceCycleId = cycle.meta.id;
    expect(program.pl!.customWeeks!.length).toBeGreaterThan(0);

    expect(programCounts(program)).toEqual({
      weeks: cycle.meta.weeks,
      sessions: cycle.meta.sessionsPerWeek * cycle.meta.weeks,
    });
  });

  it('PL custom (sourceCycleId null) — как раньше по customWeeks', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          { name: 'Присед', exercises: [] },
          { name: 'Жим', exercises: [] },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        deload: false,
        days: [{ name: 'Тяга', exercises: [] }],
      },
    ];

    expect(programCounts(program)).toEqual({ weeks: 2, sessions: 3 });
  });

  it('PL с неизвестным sourceCycleId — fallback на customWeeks', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [{ name: 'Присед', exercises: [] }],
      },
    ];

    expect(programCounts(program)).toEqual({ weeks: 1, sessions: 1 });
  });
});

describe('programCounts — hybrid', () => {
  it('embedded (plInBbWeeks: true) — считает только bbWeeks, цикл не добавляет', () => {
    const cycle = cycle01();
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [makeWeek(1, 2), makeWeek(2, 1)];
    program.hybrid!.plInBbWeeks = true;

    expect(programCounts(program)).toEqual({ weeks: 2, sessions: 3 });
  });

  it("embedded по фокусу 'squat' (без флага) — только bbWeeks", () => {
    const cycle = cycle01();
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [makeWeek(1, 1, 'squat'), makeWeek(2, 2, 'chest')];

    expect(programCounts(program)).toEqual({ weeks: 2, sessions: 3 });
  });

  it('separate (plInBbWeeks: false) — weeksOverride: 8 главнее cycle.meta.weeks', () => {
    const cycle = cycle01();
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [makeWeek(1, 1, 'chest'), makeWeek(2, 1, 'back')];
    program.hybrid!.plInBbWeeks = false;
    expect(program.hybrid!.weeksOverride).toBe(8);

    const weeks = Math.max(2, 8);
    expect(programCounts(program)).toEqual({
      weeks,
      sessions: 2 + cycle.meta.sessionsPerWeek * 8,
    });
  });

  it('separate: weeksOverride: 2 при cycle-01 задаёт 2 недели цикла', () => {
    const cycle = cycle01();
    expect(cycle.meta.weeks).toBeGreaterThan(2);
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [makeWeek(1, 1, 'chest'), makeWeek(2, 1, 'back')];
    program.hybrid!.plInBbWeeks = false;
    program.hybrid!.weeksOverride = 2;

    expect(programCounts(program)).toEqual({
      weeks: 2,
      sessions: 2 + cycle.meta.sessionsPerWeek * 2,
    });
  });

  it('separate: weeksOverride клампится 1..52, неположительный — fallback на cycle.meta.weeks', () => {
    const cycle = cycle01();
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [makeWeek(1, 1, 'chest')];
    program.hybrid!.plInBbWeeks = false;

    program.hybrid!.weeksOverride = 100;
    expect(programCounts(program)).toEqual({
      weeks: 52,
      sessions: 1 + cycle.meta.sessionsPerWeek * 52,
    });

    program.hybrid!.weeksOverride = 0;
    expect(programCounts(program)).toEqual({
      weeks: cycle.meta.weeks,
      sessions: 1 + cycle.meta.sessionsPerWeek * cycle.meta.weeks,
    });
  });

  it('separate с пустыми bbWeeks — недели и сессии цикла по weeksOverride', () => {
    const cycle = cycle01();
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = cycle.meta.id;
    program.hybrid!.bbWeeks = [];
    program.hybrid!.plInBbWeeks = false;

    expect(programCounts(program)).toEqual({
      weeks: 8,
      sessions: cycle.meta.sessionsPerWeek * 8,
    });
  });

  it('separate без цикла — только bbWeeks', () => {
    const program = createBlank('hybrid');
    program.hybrid!.plRef.sourceCycleId = '';
    program.hybrid!.bbWeeks = [makeWeek(1, 1), makeWeek(2, 2)];
    program.hybrid!.plInBbWeeks = false;

    expect(programCounts(program)).toEqual({ weeks: 2, sessions: 3 });
  });
});
