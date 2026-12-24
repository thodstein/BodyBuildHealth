import { describe, expect, it } from 'vitest';
import { buildBBPlan, type BBSession } from '../bb-builder.engine';
import { SPLIT_PATTERNS } from '../bb-split-patterns';
import { sessionLimitsFor } from '../bb-volume.engine';

const workMax = { chest: 100, back: 120, shoulders: 60, arms: 50, quads: 140, hamstrings: 100, glutes: 140, calves: 80, abs: 60, traps: 80, forearms: 40 };

// Рабочие упражнения без разминочных (warmupActivator) и optional-добивок
// («при наличии сил» ⚡) — обе категории вне капов сессии.
const working = (session: BBSession) => session.exercises.filter((e) => !e.warmupActivator && !e.optional);

describe('BB exercise-count benchmark', () => {
  it('keeps natural plans within session caps across every split', () => {
    for (const pattern of SPLIT_PATTERNS) {
      const plan = buildBBPlan({ patternId: pattern.id, level: 'intermediate', goal: 'mass', weeks: 4, workMax });
      for (const week of plan.weeks) for (const session of week.sessions) {
        const exs = working(session);
        const lim = sessionLimitsFor({ level: 'intermediate' }, { id: pattern.id });
        expect(exs.length, pattern.id).toBeLessThanOrEqual(lim.maxExercises);
        expect(exs.reduce((sum, exercise) => sum + exercise.sets, 0), pattern.id).toBeLessThanOrEqual(lim.maxWorkingSets);
      }
    }
  }, 30000);

  it('allows enhanced detail only where PED volume is explicitly requested', () => {
    const natural = buildBBPlan({ patternId: 'upper_lower_4', level: 'intermediate', goal: 'mass', weeks: 4, workMax });
    const enhanced = buildBBPlan({ patternId: 'upper_lower_4', level: 'enhanced', goal: 'mass', weeks: 4, workMax, pedDoses: { AAS: 500 }, courseIntensity: 'moderate' });
    const naturalMax = Math.max(...natural.weeks.flatMap(week => week.sessions.map(session => working(session).length)));
    const enhancedMax = Math.max(...enhanced.weeks.flatMap(week => week.sessions.map(session => working(session).length)));
    const lim = sessionLimitsFor({ level: 'enhanced', peds: ['AAS'], courseIntensity: 'moderate' }, { id: 'upper_lower_4' });
    expect(enhancedMax).toBeGreaterThanOrEqual(naturalMax);
    expect(enhancedMax).toBeLessThanOrEqual(lim.maxExercises);
  }, 30000);

  it('gives experienced enhanced athletes a larger back/session budget', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4', level: 'enhanced', trainingYears: 6,
      goal: 'mass', weeks: 4, workMax, pedDoses: { AAS: 500 }, courseIntensity: 'moderate',
    });
    const maxSets = Math.max(...plan.weeks.flatMap(w => w.sessions.map(s => working(s).reduce((n, e) => n + e.sets, 0))));
    const maxExercises = Math.max(...plan.weeks.flatMap(w => w.sessions.map(s => working(s).length)));
    expect(maxSets).toBeGreaterThan(24);
    expect(maxExercises).toBeGreaterThan(10);
    // Re-baseline (аудит 2026-11, P0-17): lateCap больше не режет onCourse (60/16)
    // до натуральных 40 сетов; сессия experienced enhanced 6+ укладывается в
    // канонический про-лимит sessionLimitsFor (≤ 60 сетов, ≤ 16 упражнений).
    expect(maxSets).toBeGreaterThanOrEqual(30);
    expect(maxSets).toBeLessThanOrEqual(60);
    expect(maxExercises).toBeLessThanOrEqual(16);
  }, 30000);

  it('does not keep two vertical-pull variants in one generic back session', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4', level: 'enhanced', trainingYears: 6,
      goal: 'mass', weeks: 1, workMax, pedDoses: { AAS: 500 }, courseIntensity: 'moderate',
    });
    for (const session of plan.weeks[0].sessions) {
      const backPulls = session.exercises.filter(e => e.muscle === 'back' && /подтяг|pull.?up|chin|верхн.*блок|lat.?pull|пуллдаун|vertical_pull/i.test(e.name));
      expect(backPulls.length).toBeLessThanOrEqual(1);
    }
  }, 30000);
});
