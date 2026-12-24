import { describe, expect, it, beforeEach } from 'vitest';
import {
  PERSONAL_SFR_STORAGE_KEY,
  normalizeSfrExerciseKey,
  personalSfrScoringPenalty,
  suggestNextWeekSetDelta,
} from '../bb-personal-sfr.engine';
import { compressRuntimeForExpressMode } from '../bb-closed-loop.engine';
import { expandPlanToTargets } from '../cycle-to-plan-volume';
import { buildBBPlan } from '../bb-builder.engine';

describe('Wave BB-5..BB-7 PRO autoreg, express & backfill', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('suggests +1 / 0 / -1 set delta from pump, soreness, and joint discomfort', () => {
    expect(suggestNextWeekSetDelta({ pumpScore: 5, sorenessScore: 2, jointDiscomfort: 0 }).delta).toBe(1);
    expect(suggestNextWeekSetDelta({ pumpScore: 3, sorenessScore: 3, jointDiscomfort: 0 }).delta).toBe(0);
    expect(suggestNextWeekSetDelta({ pumpScore: 4, sorenessScore: 4, jointDiscomfort: 0 }).delta).toBe(-1);
    expect(suggestNextWeekSetDelta({ pumpScore: 5, sorenessScore: 1, jointDiscomfort: 2 }).delta).toBe(-1);
  });

  it('penalizes painful/low-SFR exercises and rewards high-SFR exercises in scoring', () => {
    const bad = 'Французский жим лёжа';
    const good = 'Разгибания на трицепс в блоке';
    const store = {
      [normalizeSfrExerciseKey(bad)]: {
        exerciseKey: normalizeSfrExerciseKey(bad),
        samples: 3,
        personalSfr: 1.8,
        avgPump: 2,
        avgSoreness: 4,
        avgJointDiscomfort: 2.3,
        lastObservedAt: new Date().toISOString(),
      },
      [normalizeSfrExerciseKey(good)]: {
        exerciseKey: normalizeSfrExerciseKey(good),
        samples: 4,
        personalSfr: 4.5,
        avgPump: 5,
        avgSoreness: 2,
        avgJointDiscomfort: 0,
        lastObservedAt: new Date().toISOString(),
      },
    };
    localStorage.setItem(PERSONAL_SFR_STORAGE_KEY, JSON.stringify(store));
    expect(personalSfrScoringPenalty({ name: bad })).toBe(-12);
    expect(personalSfrScoringPenalty({ name: good })).toBe(3);
  });

  it('compresses a runtime day into Express mode (superset pairs + 60s rest)', () => {
    type ExpressExercise = { name: string; role: string; type: string; restSeconds: number; supersetGroup?: number };
    const rt: { days: Array<{ exercises: ExpressExercise[] }> } = {
      days: [
        {
          exercises: [
            { name: 'Жим штанги лёжа', role: 'primary', type: 'compound', restSeconds: 180 },
            { name: 'Разводка гантелей', role: 'accessory', type: 'isolation', restSeconds: 90 },
            { name: 'Подъём на бицепс', role: 'accessory', type: 'isolation', restSeconds: 90 },
          ],
        },
      ],
    };
    const next = compressRuntimeForExpressMode(rt, 0);
    expect((next?.days[0] as any).expressMode).toBe(true);
    expect(next?.days[0].exercises[0].restSeconds).toBe(180);
    expect(next?.days[0].exercises[1].restSeconds).toBe(60);
    expect(next?.days[0].exercises[2].restSeconds).toBe(60);
    expect(next?.days[0].exercises[1].supersetGroup).toBeDefined();
    expect(next?.days[0].exercises[2].supersetGroup).toBe(next?.days[0].exercises[1].supersetGroup);
  });

  it('backfills a missing target muscle in expandPlanToTargets instead of skipping', () => {
    const plan: any = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              day: 1,
              exercises: [
                {
                  muscle: 'chest',
                  name: 'Жим штанги лёжа',
                  role: 'primary',
                  sets: 4,
                  workSets: [{ reps: 8, rir: 2, weight: 80 }],
                },
              ],
            },
          ],
        },
      ],
    };
    expandPlanToTargets(
      plan,
      {
        calves: { targetSets: 6 } as any,
      },
      { level: 'intermediate' },
    );
    const hasCalves = plan.weeks[0].sessions[0].exercises.some((e: any) => e.muscle === 'calves');
    expect(hasCalves).toBe(true);
  });

  it('adds mastersAdjust prehab & recovery rationale when age >= 40', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      age: 52,
      workMax: {
        chest: 80,
        back: 80,
        quads: 100,
        hamstrings: 70,
        shoulders: 50,
        biceps: 30,
        triceps: 35,
        calves: 80,
        glutes: 80,
        abs: 30,
        forearms: 25,
      },
    });
    const hasMasters = (plan.rationale || []).some((line: string) => /Masters \(52\+\)/.test(line));
    expect(hasMasters).toBe(true);
  });
});
