import { describe, expect, it } from 'vitest';
import { deriveBBPedFromPharma } from '../bb-course-sync';
import { adaptForPEDs } from '../bb-ped-adaptation.engine';
import { recommendPEDMethodology } from '../bb-ped-methodology.engine';
import { isWeightReachable } from '../bb-plates.engine';
import { wasInPreviousMeso } from '../bb-mesocycle-progression.engine';
import { convertCycleToBBPlan, type CycleToPlanInput } from '../cycle-to-plan';
import { applyPrepPeakReduction } from '../bb-prep-cycle.engine';
import { CYCLE_01 } from '../../../data/lms-cycles/cycle-01';

describe('BB-Auto critical audit 2026-12 (engine regressions)', () => {
  it('course-sync: GH secretagogue peptides do not inflate recombinant GH IU; Apidra maps to insulin; cruise caps blast AAS', () => {
    const resPeptide = deriveBBPedFromPharma({
      phase: 'course',
      onCourse: true,
      substances: [
        { id: 'ipamorelin', name: 'Ipamorelin', weeklyDose: 2100, unit: 'mcg' },
        { id: 'mk677', name: 'MK-677', weeklyDose: 175, unit: 'mg' },
        { id: 'apidra', name: 'Apidra', weeklyDose: 70, unit: 'IU' },
      ],
    });
    expect(resPeptide.peds).not.toContain('GH');
    expect(resPeptide.pedDoses.GH).toBeUndefined();
    expect(resPeptide.peds).toContain('insulin');
    expect(resPeptide.pedDoses.insulin).toBe(10);

    const resHgh = deriveBBPedFromPharma({
      phase: 'course',
      onCourse: true,
      substances: [{ id: 'somatropin', name: 'Somatropin HGH', category: 'hgh', weeklyDose: 28, unit: 'IU' }],
    });
    expect(resHgh.peds).toContain('GH');
    expect(resHgh.pedDoses.GH).toBe(4);

    const resCruise = deriveBBPedFromPharma({
      phase: 'cruise',
      onCourse: true,
      substances: [
        { id: 'test_e', name: 'Testosterone Enanthate', weeklyDose: 600, unit: 'mg' },
        { id: 'tren_a', name: 'Trenbolone Acetate', weeklyDose: 350, unit: 'mg' },
      ],
    });
    expect(resCruise.phase).toBe('cruise');
    expect(resCruise.pedDoses.AAS).toBeLessThanOrEqual(200);
    expect(resCruise.pedDoses.tren_a).toBeUndefined();
  });

  it('ped-adaptation: single-substance key and aggregated AAS match without 2x double-count', () => {
    const base = { chest: 20, back: 22 };
    const singleKey = adaptForPEDs(['AAS'], base, { test_e: 500 }, 'moderate');
    const canonicalKey = adaptForPEDs(['AAS'], base, { AAS: 500 }, 'moderate');
    expect(singleKey.combinedMrvMultiplier).toBeCloseTo(canonicalKey.combinedMrvMultiplier, 4);
  });

  it('ped-methodology: estradiol < 15 pg/mL triggers jointGuard', () => {
    const lowE2 = recommendPEDMethodology({
      peds: ['AAS'],
      pedDoses: { AAS: 400 },
      level: 'advanced',
      estradiolPgMl: 10,
    });
    expect(lowE2.jointGuard).toBe(true);

    const normalE2 = recommendPEDMethodology({
      peds: ['AAS'],
      pedDoses: { AAS: 400 },
      level: 'advanced',
      estradiolPgMl: 35,
    });
    expect(normalE2.jointGuard).toBe(false);
  });

  it('plates: isWeightReachable guards NaN, Infinity, non-positive weight, and sub-bar weights', () => {
    expect(isWeightReachable(Number.NaN, [20, 10, 5], 20)).toBe(false);
    expect(isWeightReachable(Number.POSITIVE_INFINITY, [20, 10, 5], 20)).toBe(false);
    expect(isWeightReachable(0, [20, 10, 5], 20)).toBe(false);
    expect(isWeightReachable(15, [20, 10, 5], 20)).toBe(false);
    expect(isWeightReachable(60, [20, 10, 5], 20)).toBe(true);
  });

  it('mesocycle-progression: wasInPreviousMeso rejects empty names and empty history strings', () => {
    const prog = {
      previousExercises: ['', '   ', 'Жим штанги лёжа'],
      weightDeltaPct: 0.025,
      rirDelta: 0,
      volumeDelta: 0,
      peakWeights: {},
    } as any;
    expect(wasInPreviousMeso('', prog)).toBe(false);
    expect(wasInPreviousMeso('   ', prog)).toBe(false);
    expect(wasInPreviousMeso('Приседания', prog)).toBe(false);
    expect(wasInPreviousMeso('Жим штанги лёжа', prog)).toBe(true);
  });

  it('cycle-to-plan: pct/off suppress PED volume boosts and leg curl maps to hamstrings', () => {
    const wm = { chest: 100, back: 110, quads: 140, hamstrings: 90, shoulders: 60, biceps: 40, triceps: 45 };
    const eq = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'];
    const onCoursePlan = convertCycleToBBPlan({
      cycle: CYCLE_01,
      workMax: wm,
      peds: ['AAS', 'GH'],
      pedDoses: { AAS: 750, GH: 4 },
      pedPhase: 'course' as unknown as CycleToPlanInput['pedPhase'],
      level: 'enhanced',
      equipment: eq,
      mode: 'adapt',
    });
    const pctPlan = convertCycleToBBPlan({
      cycle: CYCLE_01,
      workMax: wm,
      peds: ['AAS', 'GH'],
      pedDoses: { AAS: 750, GH: 4 },
      pedPhase: 'pct',
      level: 'enhanced',
      equipment: eq,
      mode: 'adapt',
    });
    expect(Number((pctPlan as any).mrvMultiplier)).toBeLessThan(Number((onCoursePlan as any).mrvMultiplier));
    expect(pctPlan.rationale.some((r) => r.includes('ПКТ'))).toBe(true);

    const legCurlCycle = {
      meta: { ...CYCLE_01.meta, weeks: 4, sessionsPerWeek: 2 },
      week1: [
        {
          exercises: [
            { name: 'Сгибания ног лёжа', load: 'Умеренная', sets: [{ sets: 3, reps: 12, pct: 0.65 }] },
            { name: 'Жим штанги лёжа', load: 'Тяжелая', sets: [{ sets: 3, reps: 8, pct: 0.75 }] },
          ],
        },
        {
          exercises: [
            { name: 'Тяга штанги в наклоне', load: 'Тяжелая', sets: [{ sets: 3, reps: 8, pct: 0.75 }] },
          ],
        },
      ],
    } as any;
    const legCurlPlan = convertCycleToBBPlan({
      cycle: legCurlCycle,
      workMax: wm,
      level: 'intermediate',
      equipment: eq,
      mode: 'faithful',
    });
    const legCurlEx = legCurlPlan.weeks[0].sessions[0].exercises.find((e) =>
      String(e.name).toLowerCase().includes('сгибания ног'),
    );
    expect(legCurlEx?.muscle).toBe('hamstrings');
    // Lower RIR (heavier effort) in later weeks should not yield lower weight than easier RIR when template % equal
    const w0w = legCurlPlan.weeks[0].sessions[0].exercises[1].workSets[0].weight;
    const wLastw = legCurlPlan.weeks[3].sessions[0].exercises[1].workSets[0].weight;
    expect(wLastw).toBeGreaterThanOrEqual(w0w);
  });

  it('prep-cycle: applyPrepPeakReduction halves workSets weights and maintains 2 sets', () => {
    const plan: any = {
      weeks: [
        {
          week: 4,
          contestPhase: 'peak_week',
          sessions: [
            {
              exercises: [
                {
                  name: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  sets: 4,
                  weight: 100,
                  workSets: [
                    { reps: 8, rir: 1, weight: 100 },
                    { reps: 8, rir: 1, weight: 100 },
                    { reps: 8, rir: 1, weight: 100 },
                    { reps: 8, rir: 1, weight: 100 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const res = applyPrepPeakReduction(plan);
    const ex = res.weeks[0].sessions[0].exercises[0];
    expect(ex.sets).toBe(2);
    expect(ex.workSets).toHaveLength(2);
    expect(ex.workSets[0].weight).toBe(50);
    expect(ex.workSets[1].weight).toBe(50);
  });
});
