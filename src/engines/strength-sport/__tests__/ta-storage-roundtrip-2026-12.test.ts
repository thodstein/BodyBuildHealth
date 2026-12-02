import { beforeEach, describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { loadStrengthSportPlan, saveStrengthSportPlan } from '../strength-sport-storage';

const ROLLING = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 3,
  patternId: 'wl_rolling_3_1',
  startDate: '2026-12-07',
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
  equipment: ['barbell', 'other'],
} as any;

beforeEach(() => localStorage.clear());

describe('strength-sport storage: миграция и round-trip ТА-полей', () => {
  it('старый rolling-план: daysPerWeek=6 без actual мигрируется в 3 / 6', () => {
    const plan = buildStrengthSportPlan(ROLLING);
    // имитируем план до 2026-12
    (plan.inputSnapshot as any).daysPerWeek = 6;
    delete (plan.inputSnapshot as any).sessionsPerWeekActual;

    expect(saveStrengthSportPlan(plan)).toBe(true);
    const loaded = loadStrengthSportPlan()!;
    expect(loaded.inputSnapshot?.patternId).toBe('wl_rolling_3_1');
    expect(loaded.inputSnapshot?.daysPerWeek).toBe(3);
    expect(loaded.inputSnapshot?.sessionsPerWeekActual).toBe(6);
  });

  it('mockMeetWeek и mockMeet переживают save/load', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-comp-12',
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 5,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(plan.mockMeetWeek).toBe(12);
    expect(saveStrengthSportPlan(plan)).toBe(true);
    const loaded = loadStrengthSportPlan()!;
    expect(loaded.mockMeetWeek).toBe(12);
    expect(loaded.mockMeet?.week).toBe(12);
    expect(loaded.mockMeet?.snatch).toEqual(plan.mockMeet?.snatch);
  });
});
