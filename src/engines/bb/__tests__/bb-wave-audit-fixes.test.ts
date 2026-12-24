import { describe, expect, it, beforeEach } from 'vitest';
import { buildBBPlan } from '../bb-builder.engine';
import { applyVolumeProgression, extractMesocycleProgression } from '../bb-mesocycle-progression.engine';
import { applyClosedLoopToRuntime, evaluateClosedLoopAdaptation } from '../bb-closed-loop.engine';
import { PERSONAL_SFR_STORAGE_KEY, normalizeSfrExerciseKey } from '../bb-personal-sfr.engine';
import { applyRomProfileToPlan, normalizeBBRomProfile } from '../bb-rom-profile';
import { buildBBPlanExplanationEn, formatBBPlanExplanationTextEn } from '../bb-explanations-en.engine';
import { buildBBGuardrailsEn } from '../bb-guardrails-en.engine';

const baseWorkMax = {
  chest: 100,
  back: 100,
  quads: 120,
  hamstrings: 80,
  shoulders: 60,
  biceps: 40,
  triceps: 45,
  calves: 100,
  glutes: 100,
  abs: 40,
  forearms: 30,
};

describe('BB-Auto Audit Fixes (Waves BB-1..BB-4)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('adds optional exercises for multiple weakPoints (break -> continue fix)', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      workMax: baseWorkMax,
      weakPoints: ['chest', 'biceps', 'triceps'],
    });
    const weakOptionals = new Set<string>();
    for (const w of plan.weeks) {
      for (const s of w.sessions) {
        for (const ex of s.exercises) {
          if ((ex as any).optional && String((ex as any).comment || '').includes('Слабая группа')) {
            weakOptionals.add(ex.muscle);
          }
        }
      }
    }
    expect(weakOptionals.size).toBeGreaterThanOrEqual(2);
  });

  it('deduplicates previousPlan in extractMesocycleProgression and tracks exerciseStaleness', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      workMax: baseWorkMax,
    });
    const pSingle = extractMesocycleProgression(plan, 'intermediate', 'mass', []);
    const pDup = extractMesocycleProgression(plan, 'intermediate', 'mass', [plan]);
    expect(pDup.volumeDelta).toEqual(pSingle.volumeDelta);
    expect(pSingle.exerciseStaleness).toBeDefined();
    expect(Object.keys(pSingle.exerciseStaleness || {}).length).toBeGreaterThan(0);
    expect(applyVolumeProgression('chest', -5, pSingle)).toBe(0);
    expect(applyVolumeProgression('chest', 25, pSingle, 20)).toBe(20);
  });

  it('scopes volume_down in applyClosedLoopToRuntime to targetMuscles only', () => {
    const runtime = {
      days: [
        {
          exercises: [
            { name: 'Жим лёжа', muscle: 'chest', sets: 4, rir: 1 },
            { name: 'Подъём на бицепс', muscle: 'biceps', sets: 4, rir: 1 },
          ],
        },
      ],
    };
    const next = applyClosedLoopToRuntime(runtime, [
      {
        id: 'cl-vol',
        kind: 'volume_down',
        priority: 'high',
        title: 'Снизить объём',
        rationale: 'Усталость груди',
        targetMuscles: ['chest'],
      },
    ]);
    expect(next?.days[0].exercises[0].sets).toBe(3);
    expect(next?.days[0].exercises[0].rir).toBe(2);
    expect(next?.days[0].exercises[1].sets).toBe(4);
    expect(next?.days[0].exercises[1].rir).toBe(1);
  });

  it('emits and executes sfr_swap when personal joint discomfort is high', () => {
    const exName = 'Жим штанги лёжа';
    const key = normalizeSfrExerciseKey(exName);
    localStorage.setItem(
      PERSONAL_SFR_STORAGE_KEY,
      JSON.stringify({
        [key]: {
          exerciseKey: key,
          samples: 3,
          personalSfr: 1.5,
          avgPump: 2,
          avgSoreness: 4,
          avgJointDiscomfort: 2.5,
          lastObservedAt: new Date().toISOString(),
        },
      }),
    );
    const runtime: { days: Array<{ exercises: Array<{ name: string; muscle: string; sets: number; rir: number; sfrSwapped?: boolean }> }> } = {
      days: [
        {
          exercises: [{ name: exName, muscle: 'chest', sets: 3, rir: 2 }],
        },
      ],
    };
    const report = evaluateClosedLoopAdaptation({ sessions: [], runtime, wearable: null });
    const swapRec = report.recommendations.find((r) => r.kind === 'sfr_swap');
    expect(swapRec).toBeDefined();
    expect(swapRec?.targetExercises).toContain(exName);

    const next = applyClosedLoopToRuntime(runtime, report.recommendations);
    expect(next?.days[0].exercises[0].name).not.toBe(exName);
    expect(next?.days[0].exercises[0].sfrSwapped).toBe(true);
  });

  it('covers bb-rom-profile, EN explanations, and EN guardrails', () => {
    expect(normalizeBBRomProfile('lengthened_partial')).toBe('lengthened_partial');
    expect(normalizeBBRomProfile('unknown')).toBe('full');
    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      workMax: baseWorkMax,
    });
    applyRomProfileToPlan(plan, 'stretch_emphasis');
    expect((plan as any).romProfile).toBe('stretch_emphasis');

    const blocks = buildBBPlanExplanationEn(plan);
    expect(blocks.length).toBeGreaterThan(0);
    expect(formatBBPlanExplanationTextEn(plan).length).toBeGreaterThan(20);
    const guards = buildBBGuardrailsEn(plan);
    expect(Array.isArray(guards)).toBe(true);
  });
});
