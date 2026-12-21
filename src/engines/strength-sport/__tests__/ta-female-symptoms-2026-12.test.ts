import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { femalePhasePlan } from '../strength-sport-ta-female.engine';

function totalSetsOf(plan: any): number {
  return plan.weeksData.reduce(
    (a: number, wk: any) =>
      a +
      wk.sessions.reduce(
        (x: number, s: any) => x + s.exercises.reduce((y: number, e: any) => y + (Number(e.sets) || 0), 0),
        0,
      ),
    0,
  );
}

function weightsOf(plan: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const wk of plan.weeksData) {
    for (const s of wk.sessions) {
      for (const e of s.exercises) {
        if (!(e.id in out)) out[e.id] = Number(e.workSets?.[0]?.weight ?? e.weight ?? 0);
      }
    }
  }
  return out;
}

function baseInput(extra: Record<string, unknown>): any {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 4,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120, deadlift: 160 },
    sex: 'female',
    bodyweight: 63,
    age: 24,
    ...extra,
  };
}

describe('P1-6: женский режим «по самочувствию» (symptoms) — объём, не веса', () => {
  it('femalePhasePlan: symptoms + чек-ин ≤2.5 → −pct% всех рабочих недель', () => {
    const p = femalePhasePlan(
      { femalePhaseMode: 'symptoms', femaleSymptomVolumePct: 10, checkinScore: 2 },
      '2027-01-04',
      6,
    );
    expect(p.pct).toBe(10);
    expect(p.weeks).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p.note).toContain('по жалобам');

    const good = femalePhasePlan(
      { femalePhaseMode: 'symptoms', femaleSymptomVolumePct: 10, checkinScore: 4 },
      '2027-01-04',
      6,
    );
    expect(good.pct).toBe(0);
    expect(good.weeks).toEqual([]);

    const noCheckin = femalePhasePlan({ femalePhaseMode: 'symptoms', femaleSymptomVolumePct: 10 }, '2027-01-04', 6);
    expect(noCheckin.pct).toBe(0);
    expect(noCheckin.note).toContain('чек-ина нет');

    const off = femalePhasePlan(
      { femalePhaseMode: 'off', femaleSymptomVolumePct: 10, checkinScore: 1 },
      '2027-01-04',
      6,
    );
    expect(off.pct).toBe(0);
    expect(off.note).toBe('');
  });

  it('builder: symptoms при низком чек-ине снижает объём недель, но НЕ меняет workMax и веса штанг', () => {
    const off = buildStrengthSportPlan(baseInput({ femalePhaseMode: 'off', checkinScore: 2 }));
    const sym = buildStrengthSportPlan(
      baseInput({ femalePhaseMode: 'symptoms', femaleSymptomVolumePct: 10, checkinScore: 2 }),
    );
    expect(sym.workMax).toEqual(off.workMax);
    expect(totalSetsOf(sym)).toBeLessThan(totalSetsOf(off));
    expect(weightsOf(sym)).toEqual(weightsOf(off));
    expect((sym.inputSnapshot as any).femalePhaseMode).toBe('symptoms');
    expect((sym.rationale || []).join(' ')).toMatch(/самочувств/);
  });

  it('builder: symptoms при хорошем чек-ине (>2.5) объём не снижает', () => {
    const off = buildStrengthSportPlan(baseInput({ femalePhaseMode: 'off' }));
    const sym = buildStrengthSportPlan(
      baseInput({ femalePhaseMode: 'symptoms', femaleSymptomVolumePct: 10, checkinScore: 4 }),
    );
    expect(totalSetsOf(sym)).toBe(totalSetsOf(off));
    expect(sym.workMax).toEqual(off.workMax);
  });
});
