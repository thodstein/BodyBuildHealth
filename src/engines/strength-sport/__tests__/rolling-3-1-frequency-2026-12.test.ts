import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

const IN = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 3,
  patternId: 'wl_rolling_3_1',
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
} as any;

const HIGH_OUTSIDE = { sessionsPerWeek: 5, avgDurationMin: 90, avgSRPE: 8, interference: 'high' };

describe('Rolling 3/1: frequencyPenalty видит фактические 6 сессий/нед, а не слайдер 3×', () => {
  it('high outside при слайдере 3× снимает rolling: не rolling-паттерн, ≤3 сессий/нед, rationale frequencyPenalty', () => {
    const plan = buildStrengthSportPlan({ ...IN, outsideLoad: HIGH_OUTSIDE } as any);
    expect(plan.patternId).not.toBe('wl_rolling_3_1');
    const text = plan.rationale.join(' ');
    expect(text).toContain('frequencyPenalty');
    // В причине — фактическая частота rolling (6), а не выбранные 3: «зал 6× → 3×».
    expect(text).toContain('зал 6× → 3×');
    for (const wk of plan.weeksData) expect(wk.sessions.length).toBeLessThanOrEqual(3);
    // Снапшот: слайдер остаётся запрошенным 3, фактическая частота — 3 (паттерн wl_3).
    expect(plan.inputSnapshot?.daysPerWeek).toBe(3);
    expect(plan.inputSnapshot?.sessionsPerWeekActual).toBe(3);
  });

  it('контроль без outside: rolling 3/1 остаётся и даёт 6/5 сессий; слайдер в снапшоте — 3', () => {
    const plan = buildStrengthSportPlan({ ...IN } as any);
    expect(plan.patternId).toBe('wl_rolling_3_1');
    expect(plan.weeksData.map((w) => w.sessions.length)).toEqual([6, 5]);
    expect(plan.inputSnapshot?.daysPerWeek).toBe(3);
    expect(plan.inputSnapshot?.sessionsPerWeekActual).toBe(6);
  });
});
