import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { sessionLimitsForArm } from '../arm-volume.engine';
import { ARM_MUSCLES } from '../arm-types';

const BASE = {
  discipline: 'armwrestling' as const,
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength' as const,
  technique: 'toproll' as const,
  weeks: 8,
};

const make = (extra: Record<string, unknown> = {}) =>
  finalizeArmPlan(buildArmPlan({ ...BASE, ...extra } as any), { level: 'intermediate' }) as any;

const normalWeeks = (plan: any) => plan.weeks.filter((w: any) => !w.deload && !w.taper && w.phase !== 'peaking');

const weeksWith2 = (plan: any, muscle: string) =>
  normalWeeks(plan).filter(
    (w: any) => w.sessions.filter((s: any) => s.exercises.some((e: any) => e.muscle === muscle)).length >= 2,
  ).length;

describe('coveragePriority: частота 2×/нед без смены канона по умолчанию', () => {
  it('по умолчанию лимит не меняется', () => {
    expect(
      sessionLimitsForArm({ level: 'intermediate', discipline: 'armwrestling', sessionTag: 'TableHeavy' }),
    ).toEqual({
      maxExercises: 6,
      maxSets: 24,
    });
    expect(
      sessionLimitsForArm({
        level: 'intermediate',
        discipline: 'armwrestling',
        sessionTag: 'TableHeavy',
        coveragePriority: true,
      }),
    ).toEqual({
      maxExercises: 8,
      maxSets: 28,
    });
  });

  it('с опцией план получает 7 упражнений и частоту 2× у отстающих', () => {
    const plain = make();
    const prio = make({ coveragePriority: true });
    const plainMax = Math.max(
      ...normalWeeks(plain).flatMap((w: any) => w.sessions.map((s: any) => s.exercises.length)),
    );
    const prioMax = Math.max(...normalWeeks(prio).flatMap((w: any) => w.sessions.map((s: any) => s.exercises.length)));
    expect(plainMax).toBeLessThanOrEqual(7); // TableTech канон 7
    expect(prioMax).toBeGreaterThanOrEqual(8);

    const targets = ['side_pressure', 'grip_support', 'biceps_long', 'brachioradialis'];
    const improved = targets.filter((m) => weeksWith2(prio, m) > weeksWith2(plain, m));
    expect(improved.length).toBeGreaterThan(0);
    // side_pressure — ключевая: разносится ДО MEV-floor и получает 2×.
    expect(weeksWith2(prio, 'side_pressure')).toBeGreaterThan(0);
    expect(weeksWith2(prio, 'biceps_long')).toBeGreaterThan(0);
    for (const m of ARM_MUSCLES) {
      expect(weeksWith2(prio, m)).toBeGreaterThanOrEqual(weeksWith2(plain, m));
    }
  });

  it('инварианты: лимиты сессии, sets===workSets, MRV, валидация', () => {
    const prio = make({ coveragePriority: true });
    for (const wk of normalWeeks(prio)) {
      for (const s of wk.sessions) {
        const lim = sessionLimitsForArm({
          level: 'intermediate',
          discipline: 'armwrestling',
          sessionTag: s.sessionTag,
          coveragePriority: true,
        });
        expect(s.exercises.length).toBeLessThanOrEqual(lim.maxExercises);
        expect(s.exercises.reduce((a: number, e: any) => a + e.sets, 0)).toBeLessThanOrEqual(lim.maxSets);
        for (const e of s.exercises) expect(e.sets).toBe(e.workSets.length);
      }
    }
    expect(prio.validation).toBeTruthy();
    expect(prio.validation.errors).toEqual([]);
  });

  it('side 2× не нарушает humerus-гейт: ≤3 сета/сессию первые 4 нед, RIR≥2', () => {
    const plan = make({ coveragePriority: true });
    for (const wk of plan.weeks as any[]) {
      for (const s of wk.sessions) {
        for (const e of s.exercises) {
          if (e.muscle !== 'side_pressure') continue;
          expect(e.sets, `Н${wk.week} ${s.sessionTag}`).toBeLessThanOrEqual(3);
          expect(Number(e.rir)).toBeGreaterThanOrEqual(2);
        }
      }
      if (wk.week <= 4) {
        const weekly = wk.sessions
          .flatMap((s: any) => s.exercises)
          .filter((e: any) => e.muscle === 'side_pressure')
          .reduce((a: number, e: any) => a + e.sets, 0);
        expect(weekly, `Н${wk.week} weekly side`).toBeLessThanOrEqual(5);
      }
    }
  });

  it('детерминизм', () => {
    const a = JSON.stringify(make({ coveragePriority: true }));
    const b = JSON.stringify(make({ coveragePriority: true }));
    expect(a).toBe(b);
  });
});
