import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthSportReport } from '../strength-sport-finalize.engine';

const base = {
  mode: 'weightlifting' as const,
  level: 'intermediate' as const,
  weeks: 8,
  daysPerWeek: 4,
  workMax: { snatch: 85, cleanJerk: 105, backSquat: 150, frontSquat: 125, deadlift: 180, overheadPress: 60 },
} as any;

describe('Параметрический ТА-билдер: mock-старт', () => {
  it('peaking + дата старта → plan.mockMeet 3+3, совпадает с заявками wlMeetPlan', () => {
    const p = buildStrengthSportPlan({
      ...base,
      goal: 'peaking',
      competitionDate: '2026-12-20',
      startDate: '2026-10-25',
    });
    expect(p.mockMeet).toBeTruthy();
    expect(p.mockMeet!.snatch).toHaveLength(3);
    expect(p.mockMeet!.cleanJerk).toHaveLength(3);
    expect(p.mockMeet!.total).toBe(p.mockMeet!.snatch[2] + p.mockMeet!.cleanJerk[2]);
    expect(p.wlMeetPlan).toBeTruthy();
    expect(p.mockMeet!.snatch).toEqual([
      p.wlMeetPlan!.snatch.opener,
      p.wlMeetPlan!.snatch.second,
      p.wlMeetPlan!.snatch.third,
    ]);
    expect(p.mockMeet!.cleanJerk).toEqual([
      p.wlMeetPlan!.cleanJerk.opener,
      p.wlMeetPlan!.cleanJerk.second,
      p.wlMeetPlan!.cleanJerk.third,
    ]);
    expect(p.mockMeet!.snatchWarmup?.length).toBeGreaterThan(0);
    expect(p.rationale.some((r) => r.includes('Mock-старт'))).toBe(true);
    expect(buildStrengthSportReport(p)).toContain('Mock-старт');
  });

  it('без даты старта или без peaking — mock не навязывается', () => {
    expect(buildStrengthSportPlan({ ...base, goal: 'peaking' }).mockMeet).toBeFalsy();
    expect(
      buildStrengthSportPlan({ ...base, goal: 'strength', competitionDate: '2026-12-20', startDate: '2026-10-25' })
        .mockMeet,
    ).toBeFalsy();
  });
});
