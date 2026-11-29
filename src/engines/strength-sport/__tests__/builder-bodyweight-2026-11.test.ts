import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan, isBodyweightExerciseSS } from '../strength-sport-builder.engine';

describe('Параметрический билдер: вес тела', () => {
  it('pullup получает 0 кг и pct 0, а не вес штанги', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 5,
      workMax: { backSquat: 150, frontSquat: 125, deadlift: 180, snatch: 85, cleanJerk: 105, overheadPress: 60 },
      favoriteExercises: ['pullup'],
      equipment: ['barbell', 'other'],
    } as any);

    const pullups = plan.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .filter((e) => e.id === 'pullup');
    expect(pullups.length).toBeGreaterThan(0);
    for (const e of pullups) {
      expect(e.weight).toBe(0);
      expect(e.workSets.length).toBeGreaterThan(0);
      for (const ws of e.workSets) {
        expect(ws.weight).toBe(0);
        expect(ws.pct ?? 0).toBe(0);
      }
      expect(e.warmupSets?.length ?? 0).toBe(0);
    }
  });

  it('канон вес-тела: pullup/plank/box_jump — да, back_squat — нет', () => {
    expect(isBodyweightExerciseSS('pullup')).toBe(true);
    expect(isBodyweightExerciseSS('plank')).toBe(true);
    expect(isBodyweightExerciseSS('box_jump')).toBe(true);
    expect(isBodyweightExerciseSS('back_squat')).toBe(false);
    expect(isBodyweightExerciseSS('bulgarian_split')).toBe(false);
  });
});
