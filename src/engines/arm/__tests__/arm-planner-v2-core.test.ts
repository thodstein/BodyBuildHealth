import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import {
  ARM_BUILDER_INPUT_FIELDS,
  ARM_INPUT_REGISTRY,
  armFunctionalInputFields,
  armInputRegistryMissing,
  getArmInputSpec,
} from '../arm-input-registry';
import { armInputHasErrors, armModeFields, resolveArmInput } from '../arm-input-contract';
import {
  computeArmVolumeAllocation,
  armVolumeStatus,
  armDeloadMultiplier,
  armAutoDeloadReason,
} from '../arm-volume-allocation.engine';
import {
  armSessionBudget,
  isAutoPatternRequest,
  resolveArmSchedule,
  trimArmPlanToSessionBudget,
} from '../arm-schedule-solver';
import { applyArmSelectionConstraintsToPlan, rankArmExerciseCandidates } from '../arm-exercise-selector.engine';
import { applyArmLoadIncrementToPlan, estimateArmLoadFromWorkMax, roundArmLoad } from '../arm-load-prescription';
import {
  emptyArmMeasurements,
  armBenchToMeasurements,
  measurementsToArmBench,
  mergeArmMeasurements,
  normalizeArmMeasurements,
  ARM_MEASUREMENT_KEYS,
} from '../arm-measurements.engine';
import { recalibrateArmWeights } from '../arm-weight-recalibration.engine';
import { calibrateArmMevV2 } from '../arm-mev-calibration-v2.engine';
import { suggestArmPlateauReplacement } from '../arm-plateau-replace.engine';
import { armCompatScore, buildArmQuickStartInput, recommendArmPrograms } from '../arm-compat';
import { buildArmAnnualTimeline } from '../arm-annual-model';
import {
  ARM_FEATURE_FLAG_DEFAULTS,
  getArmFeatureFlags,
  resetArmFeatureFlags,
  setArmFeatureFlag,
} from '../arm-feature-flags';
import { migrateArmStorage, resetArmMigrationMarker } from '../arm-storage-migrations';
import { buildArmRuntimePayload, armRuntimeLogToFacts, writeArmRuntimeForWeek } from '../arm-plan-runtime-bridge';

const BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 8,
  daysPerWeek: 4,
  workMax: {
    wrist_flexors: 30,
    wrist_extensors: 18,
    pronators: 22,
    supinators: 20,
    risers: 16,
    brachialis: 28,
    biceps_long: 30,
    brachioradialis: 24,
    back_pressure: 40,
    side_pressure: 34,
    grip_support: 45,
    grip_pinch: 20,
    grip_crush: 35,
    shoulder_stab: 20,
    core_anchor: 30,
  },
};

function totalSets(plan: any): number {
  let n = 0;
  for (const w of plan.weeks) for (const s of w.sessions) for (const ex of s.exercises) n += ex.sets;
  return n;
}

function allWeights(plan: any): number[] {
  const out: number[] = [];
  for (const w of plan.weeks)
    for (const s of w.sessions)
      for (const ex of s.exercises) for (const set of ex.workSets) if (set.weight > 0) out.push(set.weight);
  return out;
}

describe('ARM-R01 input contract + registry', () => {
  it('registry covers every ArmBuilderInput field and has no decorative entries', () => {
    expect(armInputRegistryMissing()).toEqual([]);
    expect(ARM_BUILDER_INPUT_FIELDS.length).toBeGreaterThanOrEqual(150);
    for (const f of ARM_BUILDER_INPUT_FIELDS) {
      const spec = getArmInputSpec(f);
      expect(spec, f).toBeTruthy();
      expect(['functional', 'context', 'meta']).toContain(spec!.status);
      expect(spec!.effect.trim().length).toBeGreaterThan(3);
      expect(spec!.explanation.trim().length).toBeGreaterThan(3);
      expect(spec!.modes.length).toBeGreaterThan(0);
    }
    expect(Object.values(ARM_INPUT_REGISTRY).some((s) => (s.status as string) === 'decorative')).toBe(false);
    expect(armFunctionalInputFields().length).toBeGreaterThan(120);
  });

  it('mode filters fields for Fast/Standard/Pro', () => {
    const fast = armModeFields('fast');
    const pro = armModeFields('pro');
    expect(fast.length).toBeGreaterThan(5);
    expect(pro.length).toBeGreaterThan(fast.length);
    expect(fast).toContain('discipline');
    expect(fast).not.toContain('volumeRamp');
  });

  it('resolveArmInput: gym profile equipment, auto split, weight class, validation', () => {
    const r = resolveArmInput({
      discipline: 'armwrestling',
      patternId: 'auto',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 8,
      daysPerWeek: 9,
      gymProfileId: 'travel',
      bodyWeightKg: 82,
      sex: 'male',
      volumeGoal: 'mrv',
      maxSessionMinutes: 10,
      recoveryMultOverride: 3,
      soreness010: 8,
    } as any);
    expect(r.effectiveEquipment).toEqual(['band', 'bodyweight']);
    expect(r.autoSplitRequested).toBe(true);
    expect(r.input.maxSessionMinutes).toBe(15);
    expect(r.input.recoveryMultOverride).toBe(1.5);
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.appliedRules).toContain('soreness010:high');
    expect(r.derivedWeightClass).toBeTruthy();
    expect(armInputHasErrors(r)).toBe(false);
    const bad = resolveArmInput({ ...BASE, weeks: 0 } as any);
    expect(armInputHasErrors(bad)).toBe(true);
  });
});

describe('ARM-R02 generation v2 inputs', () => {
  it('volumeGoal / volumeRamp / volumeWave change the plan; deterministic', () => {
    const base = buildArmPlan({ ...BASE });
    const again = buildArmPlan({ ...BASE });
    expect(JSON.stringify(base.weeks)).toBe(JSON.stringify(again.weeks));
    const mev = buildArmPlan({ ...BASE, volumeGoal: 'mev' });
    const mrv = buildArmPlan({ ...BASE, volumeGoal: 'mrv' });
    expect(totalSets(mrv)).toBeGreaterThanOrEqual(totalSets(mev));
    expect(totalSets(mrv)).not.toBe(totalSets(mev));
    expect(mrv.rationale.join(' ')).toContain('volumeGoal');
    const pre = buildArmPlan({ ...BASE, volumeRamp: 'preloaded' });
    expect(JSON.stringify(pre.weeks[0])).not.toBe(JSON.stringify(base.weeks[0]));
    const wave = buildArmPlan({ ...BASE, volumeWave: true });
    expect(JSON.stringify(wave.weeks)).not.toBe(JSON.stringify(base.weeks));
  });

  it('auto split works for empty/auto patternId and reports meta; explicit pattern stays', () => {
    expect(isAutoPatternRequest({ patternId: 'auto' } as any)).toBe(true);
    const auto = buildArmPlan({ ...BASE, patternId: '', daysPerWeek: 3, autoSplit: true } as any);
    expect(auto.pattern).toBeTruthy();
    expect(auto.generationMeta?.autoSplitReason).toBeTruthy();
    expect(auto.rationale.join(' ')).toContain('авто-подбор');
    const explicit = resolveArmSchedule({ ...BASE, patternId: 'arm_5_specialized' } as any);
    expect(explicit.auto).toBe(false);
    expect(explicit.pattern.id).toBe('arm_5_specialized');
  });

  it('maxSessionMinutes trims sessions (builder + finalize idempotent)', () => {
    const plan = finalizeArmPlan(buildArmPlan({ ...BASE, maxSessionMinutes: 30 } as any), { level: 'intermediate' });
    const budget = armSessionBudget(30);
    expect(budget.active).toBe(true);
    for (const w of plan.weeks) {
      for (const s of w.sessions) {
        expect(s.exercises.length).toBeLessThanOrEqual(budget.maxExercises);
        expect(s.exercises.reduce((a, e) => a + e.sets, 0)).toBeLessThanOrEqual(budget.maxSets);
      }
    }
    const before = JSON.stringify(plan.weeks);
    trimArmPlanToSessionBudget(plan, 30);
    expect(JSON.stringify(plan.weeks)).toBe(before);
  });

  it('autoDeload / deloadType / loadStrategy / recovery / HRV / soreness have real effects', () => {
    expect(armAutoDeloadReason({ ...BASE, autoDeload: true, acwrRatio: 1.4 } as any)).toContain('ACWR');
    expect(armDeloadMultiplier('full_rest')).toBeLessThan(armDeloadMultiplier('volume'));
    const auto = buildArmPlan({ ...BASE, autoDeload: true, acwrRatio: 1.5 } as any);
    expect(auto.weeks[0].phase).toBe('deload');
    const lin = buildArmPlan({ ...BASE, loadStrategy: 'linear' } as any);
    expect(lin.progressionStyle).toBe('linear');
    const mix = buildArmPlan({ ...BASE, loadStrategy: 'mixed_weekly' } as any);
    expect(mix.progressionStyle).toBe('wave');
    const rec = buildArmPlan({ ...BASE, recoveryMultOverride: 0.8 } as any);
    expect(rec.recoveryMult).toBeCloseTo(0.8, 3);
    const hrv = buildArmPlan({ ...BASE, hrvMs: 40, hrvBaselineMs: 60 } as any);
    expect(hrv.recoveryMult!).toBeLessThan(buildArmPlan({ ...BASE }).recoveryMult! + 0.01);
    expect(hrv.rationale.join(' ')).toContain('HRV');
    const sore = buildArmPlan({ ...BASE, soreness010: 8 } as any);
    const base = buildArmPlan({ ...BASE });
    expect(totalSets(sore)).toBeLessThanOrEqual(totalSets(base));
    expect(sore.rationale.join(' ')).toContain('soreness');
    const neural = buildArmPlan({ ...BASE, deloadType: 'neural' } as any);
    const full = buildArmPlan({ ...BASE, deloadType: 'full_rest' } as any);
    expect(totalSets(full)).toBeLessThanOrEqual(totalSets(neural));
  });

  it('avoidAxialLoad / fewerCompound / loadIncrementKg / volumeLandmarks status / gripAuto', () => {
    const base = buildArmPlan({ ...BASE });
    const fewer = buildArmPlan({ ...BASE, fewerCompound: true } as any);
    expect(totalSets(fewer)).toBeLessThanOrEqual(totalSets(base));
    expect(fewer.rationale.join(' ')).toContain('меньше многосуставных');
    const avoid = buildArmPlan({ ...BASE, legsAnchor: true, avoidAxialLoad: true } as any);
    const baseLegs = buildArmPlan({ ...BASE, legsAnchor: true } as any);
    expect(totalSets(avoid)).toBeLessThanOrEqual(totalSets(baseLegs));
    const inc = buildArmPlan({ ...BASE, loadIncrementKg: 1 } as any);
    for (const w of allWeights(inc)) expect(Math.abs(w - Math.round(w))).toBeLessThan(1e-6);
    expect(base.volumeLandmarks?.every((x: any) => x.status !== 'optimal')).toBe(true);
    const g = buildArmPlan({ ...BASE, gripAuto: true } as any);
    expect(g.weeks.length).toBe(8);
    expect(g.rationale.length).toBeGreaterThan(0);
  });

  it('allocation/schedule/selector/load helpers behave and are deterministic', () => {
    const alloc = computeArmVolumeAllocation({
      ...BASE,
      volumeGoal: 'mev',
      volumeRamp: 'preloaded',
      volumeWave: true,
    } as any);
    expect(alloc.goalMult).toBeLessThan(1);
    expect(alloc.weekMultiplier(1, 'accumulation', 1)).not.toBe(1);
    expect(armVolumeStatus(2, 4, 8, 12)).toBe('below_mev');
    expect(armVolumeStatus(14, 4, 8, 12)).toBe('over_mrv');
    const ranked = rankArmExerciseCandidates({ equipment: ['dumbbell'], style: 'hook', fewerCompound: true });
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[ranked.length - 1].score);
    expect(roundArmLoad(24.3, 1)).toBe(24);
    expect(estimateArmLoadFromWorkMax(30, 0.82, 1, 0.5)).toBe(24.5);
    const p = buildArmPlan({ ...BASE });
    applyArmLoadIncrementToPlan(p, 1);
    for (const w of allWeights(p)) expect(Math.abs(w - Math.round(w))).toBeLessThan(1e-6);
  });
});

describe('ARM-R15/R16/R18/R13/R22/R07 helper modules', () => {
  it('unified measurements merge/bench bridge', () => {
    expect(ARM_MEASUREMENT_KEYS.length).toBeGreaterThanOrEqual(15);
    const a = armBenchToMeasurements({ rtKg: 60, pinchKg: 20, cocLevel: 2 });
    expect(a.values.rtKg).toBe(60);
    expect(measurementsToArmBench(a).pinchKg).toBe(20);
    const b = normalizeArmMeasurements({ values: { rtKg: 65, axleKg: 150, cocLevel: 9 } });
    expect(b.values.rtKg).toBe(65);
    expect(b.values.cocLevel).toBeUndefined();
    expect(mergeArmMeasurements(a, b).values.axleKg).toBe(150);
    expect(emptyArmMeasurements().version).toBe(1);
  });

  it('weight recalibration from facts and plateau replacement', () => {
    const r = recalibrateArmWeights({
      workMaxByExercise: { wrist_curl_belt: 30 },
      facts: [{ exerciseId: 'wrist_curl_belt', weightKg: 25, reps: 8, rir: 2 }],
    });
    expect(r.applied.length).toBe(1);
    expect(r.workMaxByExercise.wrist_curl_belt).toBeGreaterThan(30);
    expect(r.rationale.join(' ')).toContain('Реальные веса');
    const empty = recalibrateArmWeights({ facts: [] });
    expect(empty.rationale.join(' ')).toContain('нет');
    const rep = suggestArmPlateauReplacement({ exerciseId: 'wrist_curl_belt', stalledWeeks: 3 });
    expect(rep.alternatives.length).toBeGreaterThan(0);
    expect(rep.reason.length).toBeGreaterThan(5);
  });

  it('MEV v2 3-signal calibration', () => {
    const r = calibrateArmMevV2({
      level: 'intermediate',
      signals: [
        { muscle: 'wrist_flexors', pump: 0, soreness: 1, performance: 5 },
        { muscle: 'pronators', pump: 3, soreness: 5, performance: 1 },
      ],
    });
    expect(r.perMuscle.length).toBeGreaterThanOrEqual(18);
    const wf = r.perMuscle.find((x) => x.muscle === 'wrist_flexors')!;
    const pr = r.perMuscle.find((x) => x.muscle === 'pronators')!;
    expect(wf.status).toBe('raised');
    expect(pr.status).toBe('lowered');
    expect(r.rationale.join(' ')).toContain('эвристика');
  });

  it('compat/quick-start/annual timeline', () => {
    const target = {
      id: 'p1',
      title: 'P1',
      discipline: 'armwrestling',
      goals: ['strength'],
      level: ['intermediate'],
      techniques: ['hook'],
      weeks: 8,
      daysPerWeek: 4,
    };
    const c = armCompatScore(target as any, {
      discipline: 'armwrestling',
      goal: 'strength',
      level: 'intermediate',
      technique: 'hook',
      weeks: 8,
      daysPerWeek: 4,
    });
    expect(c.score).toBeGreaterThan(70);
    const rec = recommendArmPrograms(
      { discipline: 'armwrestling', goal: 'strength' },
      [target as any, { ...target, id: 'p2', discipline: 'armlifting' }] as any,
      1,
    );
    expect(rec[0].id).toBe('p1');
    const qs = buildArmQuickStartInput({ level: 'beginner', goal: 'strength', weeks: 6 }, {});
    expect(qs.mode).toBe('fast');
    expect(qs.autoSplit).toBe(true);
    expect(qs.patternId).toBe('auto');
    const tl = buildArmAnnualTimeline({
      weeks: 16,
      startDate: '2027-01-04',
      peaks: [
        { week: 8, priority: 'A', name: 'A' },
        { week: 16, priority: 'B' },
      ],
    });
    expect(tl.weeks.length).toBe(16);
    expect(tl.blocks.length).toBeGreaterThan(0);
    expect(tl.peaks[0].dateIso).toBe('2027-02-22');
    expect(tl.weeks[7].phase).toBe('peaking');
  });

  it('feature flags + storage migrations are safe/idempotent', () => {
    resetArmFeatureFlags();
    expect(getArmFeatureFlags()).toEqual(ARM_FEATURE_FLAG_DEFAULTS);
    expect(setArmFeatureFlag('armModes', false)).toBe(true);
    expect(getArmFeatureFlags().armModes).toBe(false);
    resetArmFeatureFlags();
    const map = new Map<string, string>();
    const store: any = {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };
    store.setItem('he_arm_last_plan', JSON.stringify({ weeks: [], inputSnapshot: { weeks: 8 } }));
    resetArmMigrationMarker(store);
    const m1 = migrateArmStorage(store);
    expect(m1.plansUpdated).toBe(1);
    const saved = JSON.parse(map.get('he_arm_last_plan')!);
    expect(saved.inputVersion).toBe(2);
    expect(saved.inputSnapshot.inputVersion).toBe(2);
    const m2 = migrateArmStorage(store);
    expect(m2.plansUpdated).toBe(0);
  });

  it('PED context integration: pct/declined disables boost; declared on_course passes existing heuristic only', () => {
    const base = buildArmPlan({ ...BASE });
    const pct = buildArmPlan({
      ...BASE,
      pedDoses: { test_e: 500 },
      pedStatus: 'declared',
      pharmaPhase: 'pct',
      linkedSubstances: [{ name: 'testosterone enanthate', dose: 500, unit: 'mg' }],
    } as any);
    expect(pct.rationale.join(' ')).toContain('PED');
    expect(pct.mrvByMuscle?.wrist_flexors).toBe(base.mrvByMuscle?.wrist_flexors);
    const declined = buildArmPlan({ ...BASE, pedDoses: { test_e: 500 }, pedStatus: 'declined' } as any);
    expect(declined.mrvByMuscle?.wrist_flexors).toBe(base.mrvByMuscle?.wrist_flexors);
    const on = buildArmPlan({
      ...BASE,
      pedDoses: { test_e: 500 },
      pedStatus: 'declared',
      pharmaPhase: 'on_course',
      linkedSubstances: [{ name: 'testosterone', dose: 500, unit: 'mg' }],
    } as any);
    expect(on.rationale.join(' ')).toContain('PED');
    expect(Number.isFinite(on.mrvByMuscle?.wrist_flexors)).toBe(true);
  });

  it('runtime bridge builds ARM payload, writes storage and maps log to facts', () => {
    const plan = buildArmPlan({ ...BASE });
    const payload = buildArmRuntimePayload(plan, { week: 2, startDate: '2027-01-04' });
    expect(payload).toBeTruthy();
    expect(payload!.track).toBe('arm');
    expect(payload!.week).toBe(2);
    expect(payload!.days.length).toBeGreaterThan(0);
    expect(payload!.days[0].exercises[0].targetSets.length).toBeGreaterThan(0);
    const map = new Map<string, string>();
    const store: any = {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };
    const res = writeArmRuntimeForWeek(plan, { week: 1, startDate: '2027-01-04', storage: store });
    expect(res.ok).toBe(true);
    expect(JSON.parse(store.getItem('he_pl_runtime')).track).toBe('arm');
    const fact = armRuntimeLogToFacts('2027-01-04', [{ exerciseName: 'Wrist curl', weightKg: 25, reps: 10, rir: 2 }]);
    expect(fact?.exercises[0].name).toBe('Wrist curl');
  });
});
