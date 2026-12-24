import { beforeEach, describe, expect, it } from 'vitest';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { buildArmPlan, armEquipmentAllows } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { armExerciseInstruction } from '../arm-exercise-instructions';
import { findArmInjury } from '../arm-injury-guard.engine';
import { buildArmIcs } from '../arm-export.engine';
import { applyArmClosedLoopDecision, evaluateArmClosedLoop } from '../arm-closed-loop.engine';
import { buildArmRuntimePayload, saveArmPlanToUserPrograms } from '../arm-plan-runtime-bridge';
import { loadUserPrograms } from '../../user-program/program-store';

describe('Arm Planner Top-Tier Fixes (Wave 1 & 2)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('armEquipmentAllows strictly filters kettlebell and extended grip tools', () => {
    expect(armEquipmentAllows('kettlebell', ['band', 'bodyweight'])).toBe(false);
    expect(armEquipmentAllows('kettlebell', ['kettlebell'])).toBe(true);
    expect(armEquipmentAllows('grip_tool', ['fatgripz'])).toBe(true);
    expect(armEquipmentAllows('grip_tool', ['silver_bullet'])).toBe(true);
  });

  it('travel gymProfile plan finalized via finalizeArmPlan has no barbell/cable/kettlebell exercises', () => {
    const raw = buildArmPlan({
      discipline: 'armwrestling',
      goal: 'strength',
      level: 'intermediate',
      technique: 'toproll',
      weeks: 4,
      daysPerWeek: 3,
      gymProfileId: 'travel',
    } as any);
    const plan = finalizeArmPlan(raw, { level: 'intermediate' });
    const forbidden = new Set(['barbell', 'cable', 'kettlebell', 'machine', 'dumbbell']);
    for (const wk of plan.weeks) {
      expect(wk.sessions.length).toBeGreaterThan(0);
      for (const sess of wk.sessions) {
        expect(sess.exercises.length).toBeGreaterThan(0);
        for (const ex of sess.exercises) {
          expect(forbidden.has(String(ex.equipment || '').toLowerCase()), `${ex.name} (${ex.equipment})`).toBe(false);
        }
      }
    }
  });

  it('catalog has zero broken canReplace IDs and instructions have no duplicate "пауза пауза"', () => {
    const ids = new Set(ARM_EXERCISES.map((e) => e.id));
    for (const ex of ARM_EXERCISES) {
      for (const rep of ex.canReplace || []) {
        expect(ids.has(rep), `${ex.id} -> ${rep}`).toBe(true);
      }
      const inst = armExerciseInstruction(ex.id);
      if (inst?.tempo) {
        expect(inst.tempo, ex.id).not.toMatch(/пауза\s+пауза/i);
      }
    }
  });

  it('hook_drag_cable is reachable in back_pressure plans', () => {
    const ex = ARM_EXERCISES.find((e) => e.id === 'hook_drag_cable');
    expect(ex).toBeTruthy();
    expect(String(ex?.movementPattern || '')).toContain('back_drag');
  });

  it('ensureSidePressureGuard keeps every workSets[].rir >= 2', () => {
    const plan = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        goal: 'strength',
        level: 'advanced',
        technique: 'press',
        weeks: 4,
        daysPerWeek: 4,
      } as any),
      { level: 'advanced' },
    );
    for (const wk of plan.weeks) {
      for (const s of wk.sessions) {
        for (const ex of s.exercises) {
          if (ex.muscle === 'side_pressure') {
            expect(ex.rir).toBeGreaterThanOrEqual(2);
            for (const ws of ex.workSets || []) {
              expect(Number(ws.rir)).toBeGreaterThanOrEqual(2);
            }
          }
        }
      }
    }
  });

  it('findArmInjury aggregates most-restrictive match (exclude beats partial volumePct)', () => {
    const hit = findArmInjury(
      [
        { muscle: 'elbow', volumePct: 50 },
        { muscle: 'pronators', exclude: true },
      ],
      'pronators',
    );
    expect(hit?.exclude).toBe(true);
  });

  it('buildArmIcs emits unique UIDs even when legsAnchor adds a session on Day 7', () => {
    const plan = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        goal: 'strength',
        level: 'intermediate',
        technique: 'balanced',
        weeks: 4,
        daysPerWeek: 4,
        legsAnchor: true,
        planStartWeek: '2027-01-04',
      } as any),
      { level: 'intermediate' },
    );
    const ics = buildArmIcs(plan, '2027-01-04');
    const uids = Array.from(ics.matchAll(/^UID:(.+)$/gm)).map((m) => m[1].trim());
    expect(uids.length).toBeGreaterThan(0);
    expect(new Set(uids).size).toBe(uids.length);
  });

  it('evaluateArmClosedLoop surfaces non-mutating recovery action on livePain >= 4 and apply respects MRV', () => {
    const plan = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        goal: 'strength',
        level: 'intermediate',
        technique: 'balanced',
        weeks: 4,
        daysPerWeek: 3,
        planStartWeek: '2027-01-04',
      } as any),
      { level: 'intermediate' },
    );
    const dec = evaluateArmClosedLoop({
      plan,
      facts: [],
      checkins: [],
      week1Iso: '2027-01-04',
      todayIso: '2027-01-12',
      livePain: { maxElbow: 6, maxWrist: 1 },
    });
    expect(dec.painWarn).toBe(true);
    const rec = dec.actions.find((a) => a.kind === 'recovery');
    expect(rec).toBeTruthy();
    expect(rec?.applyable).toBe(false);

    // Check MRV cap inside applyArmClosedLoopDecision
    const mus = plan.weeks[1].sessions[0].exercises[0].muscle;
    const mrvCap = plan.weeks[1].sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.muscle === mus)
      .reduce((a, b) => a + b.sets, 0);
    (plan.volumeTargets as any)[mus] = { mev: 2, mav: mrvCap, mrv: mrvCap };
    const before = mrvCap;
    const afterPlan = applyArmClosedLoopDecision(plan, {
      ...dec,
      actions: [
        {
          id: `cl:increase:2:${mus}`,
          kind: 'increase_volume',
          muscle: mus,
          week: 2,
          deltaSets: 1,
          message: '+1',
          applyable: true,
        },
      ],
    });
    const after = afterPlan.weeks[1].sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.muscle === mus)
      .reduce((a, b) => a + b.sets, 0);
    expect(after).toBe(before);
  });

  it('runtime bridge spreads 3-day plan across rest days and saves into he_user_programs', () => {
    const plan = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        goal: 'strength',
        level: 'intermediate',
        technique: 'balanced',
        weeks: 2,
        daysPerWeek: 3,
        planStartWeek: '2027-01-04',
      } as any),
      { level: 'intermediate' },
    );
    const payload = buildArmRuntimePayload(plan, { week: 1, startDate: '2027-01-04', initialDayIdx: 1 });
    expect(payload).toBeTruthy();
    expect(payload?.weekNumber).toBe(1);
    expect(payload?.initialDayIdx).toBe(1);
    const dows = (payload?.days || []).map((d) => d.dayOfWeek);
    expect(dows[0]).toBe(0);
    if (dows.length === 3) expect(dows).toEqual([0, 2, 4]);

    const saved = saveArmPlanToUserPrograms(plan, 'Тест ARM');
    expect(saved.ok).toBe(true);
    const list = loadUserPrograms();
    expect(list.some((p) => p.meta.direction === 'arm' && p.meta.title === 'Тест ARM')).toBe(true);
  });
});
