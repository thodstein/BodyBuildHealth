import { beforeEach, describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';

const HRV_DANGEROUS = JSON.stringify([
  { hrvMs: 60 },
  { hrvMs: 60 },
  { hrvMs: 60 },
  { hrvMs: 60 },
  { hrvMs: 60 },
  { hrvMs: 60 },
  { hrvMs: 40 },
]);
const HRV_HISTORY = [60, 60, 60, 60, 60, 60, 40];

function firstWeight(plan: any): number {
  for (const w of plan.weeksData) {
    for (const s of w.sessions) {
      for (const e of s.exercises) {
        for (const ws of e.workSets || []) if (ws.weight > 0) return ws.weight;
      }
    }
  }
  return 0;
}

beforeEach(() => {
  localStorage.clear();
});

describe('HRV — только advisory, вес не автоправляется', () => {
  it('builder: dangerous HRV не меняет вес', () => {
    const input = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: { snatch: 85, cleanJerk: 105, backSquat: 150, frontSquat: 125, deadlift: 180, overheadPress: 60 },
    } as any;
    const without = buildStrengthSportPlan(input);
    localStorage.setItem('he_hrv_log', HRV_DANGEROUS);
    const withLs = buildStrengthSportPlan(input);
    // Волна 2A: localStorage builder больше не читает — эффект только через hrvHistory входа.
    expect(firstWeight(withLs)).toBe(firstWeight(without));
    localStorage.removeItem('he_hrv_log');
    const withHrv = buildStrengthSportPlan({ ...input, hrvHistory: HRV_HISTORY });
    expect(firstWeight(withHrv)).toBe(firstWeight(without));
    expect(firstWeight(withHrv)).toBeGreaterThan(0);
  });

  it('cycle: dangerous HRV не меняет вес', () => {
    const input = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 12,
      daysPerWeek: 5,
      workMax: { snatch: 85, cleanJerk: 105, backSquat: 150, frontSquat: 125, deadlift: 180, overheadPress: 60 },
      equipment: ['barbell', 'other'],
    } as any;
    const without = buildSSCyclePlan(SS_TA_COMP_12, input, { cycleMode: 'faithful' });
    const withHrv = buildSSCyclePlan(SS_TA_COMP_12, { ...input, hrvHistory: HRV_HISTORY }, { cycleMode: 'faithful' });
    expect(firstWeight(withHrv)).toBe(firstWeight(without));
    expect(firstWeight(withHrv)).toBeGreaterThan(0);
  });
});
