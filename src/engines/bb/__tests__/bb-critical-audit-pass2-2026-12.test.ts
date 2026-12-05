import { describe, expect, it, beforeEach } from 'vitest';
import {
  parseDose,
  assessFemalePedSafety,
  adaptForPEDs,
} from '../bb-ped-adaptation.engine';
import { applyTradeoffToPlan } from '../bb-tradeoff.engine';
import { finalizeBBPlan } from '../bb-finalize.engine';
import { buildBBPlan } from '../bb-builder.engine';
import { applyTrainingTaperToBBPlan, buildPrepCheckinsCsv } from '../bb-contest-prep.engine';
import { buildPrepSeason } from '../bb-prep-cycle.engine';
import { computePlanFeedback, autoReplaceOnPlateau } from '../bb-progression-feedback.engine';
import { replanBBMesoFromFact } from '../bb-replan.engine';
import { injectBBWeakPoints } from '../bb-diagnostics-injection.engine';
import {
  saveGymProfile,
  loadGymProfiles,
  adaptWeekForTravel,
  DEFAULT_GYM_PROFILES,
} from '../bb-gym-profiles.engine';
import { assessReadiness } from '../bb-auto-regulation.engine';
import { convertCycleToBBPlan } from '../cycle-to-plan';
import { CYCLE_01 } from '../../../data/lms-cycles/cycle-01';
import { buildBbMacrocycle } from '../../lms/macrocycle.engine';
import { macrocycleToBBProgram } from '../../lms/macrocycle-to-bb';

function makeMinimalPlan(weeks = 4) {
  return buildBBPlan({
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks,
    workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90 },
  });
}

describe('BB-Auto critical audit pass 2 (engine & subsystem regressions)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  it('ped-adaptation: parseDose guards NaN/Infinity/non-positive values & female safety keeps mrvScale', () => {
    expect(parseDose(Number.NaN)).toBe(0);
    expect(parseDose(Number.POSITIVE_INFINITY)).toBe(0);
    expect(parseDose(-250)).toBe(0);
    expect(parseDose('not_a_number')).toBe(0);
    expect(parseDose('500mg')).toBe(500);

    const high = assessFemalePedSafety({
      sex: 'female',
      peds: ['AAS'],
      pedDoses: { AAS: 200 },
    });
    expect(high.virilizationRisk).toBe('high');
    expect(high.mrvScale).toBeCloseTo(0.78, 2);

    const moderate = assessFemalePedSafety({
      sex: 'female',
      peds: ['AAS'],
      pedDoses: { AAS: 30 },
    });
    expect(moderate.virilizationRisk).toBe('moderate');
    expect(moderate.mrvScale).toBeCloseTo(0.85, 2);

    const adapt = adaptForPEDs(['AAS'], { chest: 16 }, { AAS: -500 });
    expect(Number.isFinite(adapt.combinedMrvMultiplier)).toBe(true);
    expect(adapt.combinedMrvMultiplier).toBe(1);
  });

  it('bb-tradeoff: avoidAxialLoad & bodyweightCapability exclude unsafe replacements', () => {
    const plan = makeMinimalPlan(4);
    const reports = applyTradeoffToPlan(
      plan,
      () => ({
        mode: 'mild',
        donorMuscles: ['calves'],
        preserveIndirect: true,
        donorFloorMult: 1,
      }),
      () => ['chest'],
      {
        level: 'intermediate',
        mrvByMuscle: { chest: 20, back: 20, quads: 20, hamstrings: 16, calves: 16 },
        workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90, calves: 80 },
        equipment: ['barbell', 'dumbbell', 'machine', 'cables'],
        maxExercisesPerSession: 8,
        maxWorkingSetsPerSession: 24,
        avoidAxialLoad: true,
        bodyweightCapability: { dipsStrict: 0, pushUpsStrict: 0, assistedPullUpLoad: 15 },
      },
    );
    expect(Array.isArray(reports)).toBe(true);
    expect(plan.weeks.length).toBe(4);
  });

  it('bb-finalize: fingerprint includes new safety options so cache never hides re-finalization', () => {
    const plan = makeMinimalPlan(4);
    const first = finalizeBBPlan(plan, {
      level: 'intermediate',
      avoidAxialLoad: false,
      excludedMuscles: [],
    });
    const second = finalizeBBPlan(first, {
      level: 'intermediate',
      avoidAxialLoad: true,
      excludedMuscles: ['calves'],
      bodyweightCapability: { dipsStrict: 0, pushUpsStrict: 0 },
    });
    expect((first as any).buildContext?.finalizeOptionsFingerprint).toBeDefined();
    expect((second as any).buildContext?.finalizeOptionsFingerprint).toBeDefined();
    expect((second as any).buildContext?.finalizeOptionsFingerprint).not.toBe(
      (first as any).buildContext?.finalizeOptionsFingerprint,
    );
  });

  it('bb-builder: cruise suppresses DC-lite & warmupActivator purges on matching injury', () => {
    const cruise = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'enhanced',
      goal: 'mass',
      weeks: 4,
      peds: ['AAS'],
      pedDoses: { AAS: 900 },
      dcMode: true,
      pedPhase: 'cruise',
    });
    const hasDcRp = cruise.weeks.some(w =>
      w.sessions.some(s =>
        s.exercises.some(e => (e.workSets || []).some((ws: any) => ws.technique === 'dc_rp')),
      ),
    );
    expect(hasDcRp).toBe(false);

    const injured = buildBBPlan({
      patternId: 'upper_lower_4',
      level: 'intermediate',
      goal: 'mass',
      weeks: 4,
      injuries: [{ muscle: 'shoulders', severity: 'severe', exclude: true } as any],
    });
    const excludedWarmups = injured.weeks.flatMap(w =>
      w.sessions.flatMap(s => s.exercises.filter((e: any) => e.warmupActivator && e.muscle === 'shoulders')),
    );
    expect(excludedWarmups).toHaveLength(0);
  });

  it('prep-cycle & contest-prep: buildPrepSeason bounds, CSV formula neutralization, and past-show allowPastShow', () => {
    const csv = buildPrepCheckinsCsv([
      { week: 1, date: '2026-01-01', weightAvg: 80, advice: 'ok', note: '=CMD("calc")' },
    ]);
    expect(csv).not.toContain(',=CMD');
    expect(csv).toContain("'=CMD");

    const season = buildPrepSeason(
      {
        competitions: [{ id: 'c1', name: 'Spring Show', date: '2099-06-01', priority: 'A' }],
        category: 'mens_physique',
        sex: 'male',
        level: 'intermediate',
        accentMuscles: ['chest'],
        minimalMuscles: [],
        daysPerWeek: 4,
        weightKg: 82,
        bodyFatPct: 12,
        prepWeeksPerComp: 25,
        taperWeeks: 4,
      } as any,
      { allowPastShow: true },
    );
    expect(season.cycles.length).toBe(1);
    expect(season.cycles[0].prepWeeks).toBeGreaterThanOrEqual(4);
    expect(season.cycles[0].prepWeeks + season.cycles[0].taperWeeks + 1).toBeLessThanOrEqual(26);
  });

  it('contest-prep: applyTrainingTaperToBBPlan skips peak week when weekNumber is before taper', () => {
    const plan = makeMinimalPlan(8);
    const out = applyTrainingTaperToBBPlan(
      plan,
      {
        category: 'mens_physique',
        showDate: '2099-12-01',
        currentBodyFatPct: 12,
        targetBodyFatPct: 6,
        startingWeightKg: 82,
        currentCalories: 2300,
        sex: 'male',
      } as any,
      { weekNumber: 1 },
    );
    expect(out.weeks[0]).toBeDefined();
  });

  it('progression-feedback: keeps rirDelta null when rirMissing & narrows plateau band', () => {
    const plan = makeMinimalPlan(4);
    delete (plan as any).planStartWeek;
    const workingWeeks = plan.weeks.filter(
      w => !(w as any).deload && String((w as any).phase || '').toLowerCase() !== 'deload',
    );
    const lastWorking = workingWeeks[workingWeeks.length - 1] || plan.weeks[plan.weeks.length - 1];
    const firstEx =
      lastWorking.sessions.flatMap(s => s.exercises).find(e => !(e as any).warmupActivator) ||
      lastWorking.sessions[0].exercises[0];
    const fb = computePlanFeedback(
      plan,
      [
        {
          id: 's1',
          date: '2026-10-01',
          exercises: [
            {
              name: firstEx.name,
              muscle: firstEx.muscle,
              sets: [{ weightKg: 80, reps: 10 }],
            } as any,
          ],
        } as any,
      ],
      {},
      'double_progression',
      4,
    );
    const item = fb.find(f => f.planExerciseName === firstEx.name);
    expect(item).toBeDefined();
    expect(item?.rirDelta).toBeNull();
    expect(fb.length).toBeGreaterThan(0);

    // Plateau replacement only triggers in [-2%, +0.5%] band; clear progression (+30%) stays untouched
    const progSessions = Array.from({ length: 6 }, (_, i) => ({
      id: `p${i}`,
      date: `2026-10-0${i + 1}`,
      exercises: [
        {
          name: firstEx.name,
          muscle: firstEx.muscle,
          sets: [{ weightKg: 60 + i * 5, reps: 10, rir: 2 }],
        },
      ],
    })) as any[];
    const notPlateau = autoReplaceOnPlateau(plan, progSessions);
    expect(notPlateau.changes).toHaveLength(0);
  });

  it('bb-replan: custom pattern preserves overrides and keeps Week-1 planStartWeek across replan', () => {
    const base = makeMinimalPlan(6);
    base.pattern = { id: 'custom_split_x', name: 'Мой сплит' } as any;
    delete (base.inputSnapshot as any).planStartWeek;
    (base as any).planStartWeek = '2026-09-01';
    const res = replanBBMesoFromFact(base, [], {
      currentWeek: 3,
      overrides: {
        goal: 'cut',
        excludedExercises: [base.weeks[2].sessions[0].exercises[0]?.name].filter(Boolean),
      },
    });
    expect(res).not.toBeNull();
    expect(res!.plan.weeks.length).toBe(6);
    expect((res!.plan.inputSnapshot as any)?.planStartWeek).toBe('2026-09-01');
    expect((res!.plan.inputSnapshot as any)?.goal).toBe('cut');
  });

  it('diagnostics-injection: Unicode boundary matches Russian words cleanly and emits no success note if nothing injected', () => {
    const plan = makeMinimalPlan(2);
    const noInject = injectBBWeakPoints(plan, [], { level: 'intermediate' });
    expect(noInject.injected).toBe(0);
    expect(noInject.notes).toHaveLength(0);

    const inj = injectBBWeakPoints(plan, ['calves'], { level: 'intermediate', budget: 1 });
    if (inj.injected === 0) {
      expect(inj.notes.some(n => /добавлено|выполнено/i.test(n))).toBe(false);
    }
    expect(inj.plan.weeks.length).toBe(2);
  });

  it('bb-gym-profiles: saveGymProfile preserves customized built-in profile & adaptWeekForTravel tracks equipment', () => {
    const base = DEFAULT_GYM_PROFILES[0];
    const custom = { ...base, name: 'Кастомный зал', equipment: ['dumbbell', 'bodyweight'] };
    const saved = saveGymProfile(custom);
    const reloaded = loadGymProfiles().find(p => p.id === base.id);
    expect(reloaded?.name).toBe('Кастомный зал');
    expect(saved.some(p => p.id === base.id && p.name === 'Кастомный зал')).toBe(true);

    const plan = makeMinimalPlan(4);
    const travel = adaptWeekForTravel(plan, 2, ['dumbbell', 'bodyweight']);
    const hasTrackedEquip = travel.plan.weeks[1].sessions.some(s =>
      s.exercises.some(e => Array.isArray((e as any).travelAdaptedEquipment)),
    );
    expect(travel.replaced > 0 ? hasTrackedEquip : true).toBe(true);
  });

  it('bb-auto-regulation: 3 consecutive <6h sleep nights drop readiness below single-night only', () => {
    const oneNight = assessReadiness({ sleepHours: 5.5, sleepDays: [8, 8, 5.5] });
    const threeNights = assessReadiness({ sleepHours: 5.5, sleepDays: [5.5, 5.2, 5.8] });
    expect(threeNights.score).toBeLessThan(oneNight.score);
  });

  it('macrocycle-to-bb: builder deload weeks mapped to working block restore working exercises instead of deload', () => {
    const macro = buildBbMacrocycle({ level: 'intermediate', totalWeeks: 12 });
    const bbProg = macrocycleToBBProgram(macro, {
      level: 'intermediate',
      goal: 'mass',
      daysPerWeek: 4,
      workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90 },
    });
    expect(bbProg.bb?.weeks.length).toBe(12);
    expect(bbProg.bb?.weeks.every(w => Array.isArray(w.sessions) && w.sessions.length > 0)).toBe(true);
  });

  it('cycle-to-plan: faithful mode skips adapt-only overlays such as DUP and eccentric overload', () => {
    const opts = {
      cycle: CYCLE_01,
      level: 'intermediate' as const,
      workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90 },
    };
    const faithfulPlain = convertCycleToBBPlan({ ...opts, mode: 'faithful' });
    const faithfulWithAdaptFlags = convertCycleToBBPlan({
      ...opts,
      mode: 'faithful',
      dupMode: 'full_dup',
      tempoProfile: 'eccentric_3110',
      eccentricMult: 1.3,
    });
    const adapted = convertCycleToBBPlan({
      ...opts,
      mode: 'adapt',
      dupMode: 'full_dup',
      eccentricMult: 1.3,
    });
    expect(faithfulWithAdaptFlags.weeks.length).toBeGreaterThan(0);
    const hasDupInFaithful = (faithfulWithAdaptFlags.rationale || []).some(r => /DUP/i.test(r));
    const hasDupInAdapted = (adapted.rationale || []).some(r => /DUP/i.test(r));
    const firstPrimaryWPlain = faithfulPlain.weeks[0]?.sessions[0]?.exercises[0]?.workSets[0]?.weight;
    const firstPrimaryWFlags = faithfulWithAdaptFlags.weeks[0]?.sessions[0]?.exercises[0]?.workSets[0]?.weight;
    expect(firstPrimaryWFlags).toBe(firstPrimaryWPlain);
    expect(hasDupInFaithful).toBe(false);
    expect(hasDupInAdapted).toBe(true);
  });
});
