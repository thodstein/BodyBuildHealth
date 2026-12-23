import { describe, expect, it } from 'vitest';
import { buildBBPlan } from '../bb-builder.engine';
import { SPLIT_PATTERNS } from '../bb-split-patterns';
import { sessionLimitsFor } from '../bb-volume.engine';

const workMax = { chest: 100, back: 120, shoulders: 60, arms: 50, quads: 140, hamstrings: 100, glutes: 140, calves: 80, abs: 60, traps: 80, forearms: 40 };

function structuralSnapshot(plan: ReturnType<typeof buildBBPlan>) {
  return plan.weeks.map(week => week.sessions.map(session => session.exercises.map(exercise => ({
    name: exercise.name,
    muscle: exercise.muscle,
    role: exercise.role,
    sets: exercise.sets,
    workSets: exercise.workSets.map(set => ({ reps: set.reps, rir: set.rir, weight: set.weight })),
  }))));
}

describe('BB deterministic and property invariants', () => {
  it('returns the same structural plan for identical inputs', () => {
    const input = { patternId: 'upper_lower_4', level: 'intermediate' as const, goal: 'mass' as const, weeks: 6, workMax, volumeGoal: 'mav' as const, trainingFocus: 'hypertrophy' as const };
    expect(structuralSnapshot(buildBBPlan(input))).toEqual(structuralSnapshot(buildBBPlan(input)));
  });

  it('keeps primary slots deterministic across the phase block', () => {
    const input = { patternId: 'upper_lower_4', level: 'intermediate' as const, goal: 'mass' as const, weeks: 6, workMax, volumeGoal: 'mav' as const };
    const extractPrimaries = (p: ReturnType<typeof buildBBPlan>) =>
      p.weeks.slice(0, 3).map((w) =>
        w.sessions.map((s) =>
          s.exercises.filter((e) => e.role === 'primary').map((e) => `${e.muscle}:${e.name}`),
        ),
      );
    const planA = buildBBPlan(input);
    const planB = buildBBPlan(input);
    const primariesA = extractPrimaries(planA);
    expect(primariesA.length).toBe(3);
    expect(primariesA).toEqual(extractPrimaries(planB));

    // Якорное базовое движение груди (1-й primary в каждом Upper) стабильно все 3 недели блока.
    const chestAnchors = planA.weeks.slice(0, 3).flatMap((w) =>
      w.sessions
        .map((s) => s.exercises.find((e) => e.role === 'primary' && e.muscle === 'chest')?.name)
        .filter((n): n is string => Boolean(n)),
    );
    expect(chestAnchors.length).toBeGreaterThanOrEqual(3);
    expect(new Set(chestAnchors).size).toBe(1);
  });

  it.each(SPLIT_PATTERNS)('keeps structural invariants for %s', pattern => {
    const plan = buildBBPlan({ patternId: pattern.id, level: 'intermediate', goal: 'mass', weeks: 4, workMax });
    for (const week of plan.weeks) for (const session of week.sessions) {
      // Разминочное упражнение (warmupActivator) и optional-добивки
      // («при наличии сил» ⚡) не входят в лимит рабочих упражнений.
      const working = session.exercises.filter((ex: any) => !ex.warmupActivator && !ex.optional);
      const lim = sessionLimitsFor({ level: 'intermediate', patternId: pattern.id }).maxExercises;
      expect(working.length).toBeLessThanOrEqual(lim);
      for (const exercise of session.exercises) {
        expect(exercise.sets).toBeGreaterThanOrEqual(1);
        expect(exercise.workSets).toHaveLength(exercise.sets);
        expect(exercise.workSets.every(set => set.reps > 0 && set.weight >= 0 && set.rir >= 0 && set.rir <= 5)).toBe(true);
      }
    }
  }, 30000);
});
