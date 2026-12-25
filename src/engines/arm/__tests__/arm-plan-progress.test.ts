import { describe, expect, it } from 'vitest';
import { armPlanProgress, armPlanStats, formatArmIsoDateRu, parseArmIsoDay } from '../arm-plan-progress';
import type { ArmPlan } from '../arm-types';

function makePlan(weeks = 4): ArmPlan {
  const mk = (n: number, sets: number, deload = false, phase = 'accumulation') => ({
    week: n,
    phase,
    deload,
    sessions: [
      {
        day: 1,
        weekOffset: n,
        character: 'тяжёлая',
        sessionTag: 'TableHeavy',
        durationMin: 50,
        exercises: [
          {
            muscle: 'wrist_flexors',
            name: 'Сгибание кисти',
            role: 'primary',
            character: 'тяжёлая',
            sets,
            repsRange: [6, 8],
            rir: 2,
            workSets: [],
          },
        ],
      },
      {
        day: 2,
        weekOffset: n,
        character: 'техника',
        sessionTag: 'TableTech',
        durationMin: 40,
        exercises: [
          {
            muscle: 'pronators',
            name: 'Пронация',
            role: 'accessory',
            character: 'техника',
            sets: 2,
            repsRange: [8, 10],
            rir: 3,
            workSets: [],
          },
        ],
      },
    ],
  });
  return {
    pattern: { id: 'p', name: 'P', schedule: [] } as any,
    weeks: Array.from({ length: weeks }, (_, i) =>
      mk(i + 1, i === 1 ? 6 : 3, i === 2, i === 2 ? 'deload' : i === 3 ? 'peaking' : 'accumulation'),
    ) as any,
    rotationMuscleVolume: {},
    rationale: [],
    inputSnapshot: { planStartWeek: '2027-01-04' },
  } as any;
}

describe('arm-plan-progress — сводка и календарный прогресс', () => {
  it('parseArmIsoDay валидирует дату и отклоняет мусор/несуществующие дни', () => {
    expect(parseArmIsoDay('2027-01-04')).toBe(Date.UTC(2027, 0, 4));
    expect(parseArmIsoDay('2027-02-30')).toBeNull();
    expect(parseArmIsoDay('04.01.2027')).toBeNull();
    expect(parseArmIsoDay('')).toBeNull();
    expect(formatArmIsoDateRu('2027-01-04')).toBe('04.01.2027');
  });

  it('armPlanStats считает недели, сессии, сеты, пик, делоды, пики и среднюю длительность', () => {
    const st = armPlanStats(makePlan(4));
    expect(st.weeks).toBe(4);
    expect(st.totalSessions).toBe(8);
    expect(st.totalSets).toBe(3 + 2 + 6 + 2 + 3 + 2 + 3 + 2);
    expect(st.peakWeek).toBe(2);
    expect(st.peakSets).toBe(8);
    expect(st.deloadWeeks).toBe(1);
    expect(st.peakingWeeks).toBe(1);
    expect(st.avgSessionMinutes).toBe(45);
    expect(st.totalMinutes).toBe(360);
    expect(st.startIso).toBe('2027-01-04');
  });

  it('armPlanProgress: до старта / активная неделя / завершено', () => {
    const plan = makePlan(4);
    const before = armPlanProgress(plan, '2027-01-01');
    expect(before.status).toBe('before');
    expect(before.daysUntilStart).toBe(3);
    expect(before.currentWeek).toBeNull();

    const w1 = armPlanProgress(plan, '2027-01-04');
    expect(w1.status).toBe('active');
    expect(w1.currentWeek).toBe(1);
    expect(w1.currentWeekIndex).toBe(0);
    expect(w1.weekPhase).toBe('accumulation');

    const w2 = armPlanProgress(plan, '2027-01-11');
    expect(w2.status).toBe('active');
    expect(w2.currentWeek).toBe(2);

    const w4 = armPlanProgress(plan, '2027-01-31');
    expect(w4.status).toBe('active');
    expect(w4.currentWeek).toBe(4);
    expect(w4.weekPhase).toBe('peaking');

    const done = armPlanProgress(plan, '2027-02-01');
    expect(done.status).toBe('completed');
    expect(done.currentWeek).toBeNull();
    expect(done.elapsedWeeks).toBe(4);
  });

  it('без даты старта/невалидный план — честный unknown и нули, без исключений', () => {
    const empty = { weeks: [], rationale: [] } as any;
    expect(armPlanStats(empty).weeks).toBe(0);
    expect(armPlanStats(null).totalSets).toBe(0);
    expect(armPlanProgress(empty, '2027-01-04').status).toBe('unknown');
    const p = makePlan(2);
    (p as any).inputSnapshot = {};
    expect(armPlanProgress(p, '2027-01-04').status).toBe('unknown');
    expect(armPlanProgress(p, 'not-a-date').status).toBe('unknown');
  });
});
