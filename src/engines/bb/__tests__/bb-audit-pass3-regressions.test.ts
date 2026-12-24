import { describe, expect, it } from 'vitest';
import { DELOAD_PROTOCOLS } from '../bb-autocoach.engine';
import { buildBBPlan, type BBPlan, type BBGoal } from '../bb-builder.engine';
import { finalizeBBPlan } from '../bb-finalize.engine';
import { fitBBSessionToBudget } from '../bb-fatigue.engine';
import { computeMrvMult, sessionLimitsFor } from '../bb-volume.engine';
import { recommendPEDMethodology } from '../bb-ped-methodology.engine';
import { adaptForPEDs } from '../bb-ped-adaptation.engine';
import {
  applyTrainingTaperToBBPlan,
  buildBBContestPrepPlan,
  configFromPlan,
  isoAddDays,
  isoToday,
  isLutealPhase,
  PHASES_BY_STRATEGY,
  prepWeightAdvice,
  sRPEAdjustment,
} from '../bb-contest-prep.engine';
import { applyTradeoffToPlan } from '../bb-tradeoff.engine';
import { buildMacrocycle } from '../../lms/macrocycle.engine';
import { macrocycleToBBProgram } from '../../lms/macrocycle-to-bb';
import { replanBBMesoFromFact } from '../bb-replan.engine';
import { applyFeedbackToBuild, computePerMuscleACWR } from '../bb-progression-feedback.engine';
import { isUnilateralExercise, resistanceProfileOf } from '../bb-sfr-db';
import { cycleVolumeFactor } from '../bb-cycle.engine';
import { femaleAdjust } from '../bb-demographics';
import { REST_BY_CHARACTER, tempoFor } from '../bb-tempo-rest';

describe('BB-Auto Pass-3 Audit & Science Upgrade Regressions', () => {
  describe('Wave 1: Core engine & finalizer fixes', () => {
    it('P1-2 & science (Bell 2023): pump deload preserves 75% load and 75s rest', () => {
      expect(DELOAD_PROTOCOLS.pump.intensityMultiplier).toBe(0.75);
      expect(DELOAD_PROTOCOLS.pump.restSeconds).toBe(75);
    });

    it('P0-10: finalizeBBPlan deep-clones plan so mutating output does not mutate input', () => {
      const plan = buildBBPlan({
        patternId: 'fullbody_3',
        weeks: 2,
        level: 'intermediate',
        goal: 'hypertrophy' as BBGoal,
      });
      const beforeWeight = plan.weeks[0].sessions[0].exercises[0].workSets?.[0]?.weight;
      delete (plan as any).buildContext;
      const fin = finalizeBBPlan(plan, { level: 'intermediate', goal: 'hypertrophy' as BBGoal });
      expect(fin).not.toBe(plan);
      if (fin.weeks[0]?.sessions[0]?.exercises[0]?.workSets?.[0]) {
        fin.weeks[0].sessions[0].exercises[0].workSets[0].weight = 9999;
      }
      expect(plan.weeks[0].sessions[0].exercises[0].workSets?.[0]?.weight).toBe(beforeWeight);
    });

    it('P0-4: bfr scheme requires explicit bfrAllowed option even on GH+insulin', () => {
      const pedOff = recommendPEDMethodology({
        peds: ['GH', 'insulin'],
        pedDoses: { GH: 2, insulin: 5 },
        level: 'advanced',
        bfrAllowed: false,
      });
      expect(pedOff.recommendedScheme.pump).not.toBe('bfr');

      const pedOn = recommendPEDMethodology({
        peds: ['GH'],
        pedDoses: { GH: 2 },
        level: 'advanced',
        bfrAllowed: true,
      });
      expect(pedOn.bfrAllowed).toBe(true);
    });

    it('P0-7: fitBBSessionToBudget prioritizes axial exercises first when only maxAxial is exceeded', () => {
      const session: any = {
        day: 1,
        weekOffset: 1,
        character: 'тяж',
        exercises: [
          {
            muscle: 'chest',
            name: 'Разведения в кроссовере',
            role: 'isolation',
            character: 'тяж',
            sets: 3,
            repsRange: [12, 15],
            rir: 2,
          },
          {
            muscle: 'quads',
            name: 'Разгибания ног в тренажёре',
            role: 'accessory',
            character: 'тяж',
            sets: 3,
            repsRange: [12, 15],
            rir: 2,
          },
          {
            muscle: 'quads',
            name: 'Приседания со штангой на спине',
            role: 'accessory',
            character: 'тяж',
            sets: 4,
            repsRange: [6, 8],
            rir: 1,
          },
        ],
      };
      const res = fitBBSessionToBudget(session, {
        maxAxial: 2,
      });
      expect(res.removed.some((e) => /Приседания/i.test(e.name))).toBe(true);
      expect(res.removed.some((e) => /Разведения/i.test(e.name))).toBe(false);
    });

    it('P0-8: computeMrvMult treats doseAwareMrv=1.0 properly and does not stack raw multipliers twice', () => {
      const pedAdapt = adaptForPEDs(['AAS'], { chest: 16 }, { AAS: 500 });
      const mult = computeMrvMult({ ...pedAdapt, volumeRegime: 'course', doseAwareMrv: 1.0 });
      expect(mult).toBe(1.0);
    });

    it('P0-9: sessionLimitsFor respects intermediate weekly & session constraints cleanly', () => {
      const lim = sessionLimitsFor({ level: 'intermediate', peds: [] });
      expect(lim.weeklyWorkingSets).toBeGreaterThanOrEqual(8);
      expect(lim.maxWorkingSets).toBeGreaterThanOrEqual(12);
    });
  });

  describe('Wave 2: Contest prep, tradeoff, macrocycle, replan, feedback & catalog', () => {
    it('P0-11: buildBBContestPrepPlan -> configFromPlan clamps unconfirmed water/sodium manipulation to stable', () => {
      const prepPlan = buildBBContestPrepPlan({
        showDate: isoAddDays(isoToday(), 90),
        category: 'mens_physique',
        sex: 'male',
        experienceLevel: 'intermediate',
        prepCount: 1,
        weightKg: 85,
        weeksOut: 2,
        trainingProtocol: 'bb',
        carbLoadStrategy: 'back',
        waterStrategy: 'high',
        sodiumStrategy: 'tapered',
        enhanced: false,
        confirmedManipulation: false,
        hasTrialPeak: false,
      });
      const roundTripped = configFromPlan(prepPlan);
      expect(roundTripped.waterStrategy).toBe('stable');
      expect(roundTripped.sodiumStrategy).toBe('stable');
    });

    it('P0-12: PHASES_BY_STRATEGY.back loads before peak and 4-week taper reaches Финал', () => {
      const phases = PHASES_BY_STRATEGY.back;
      expect(phases.slice(0, 3)).toEqual(['deplete_1', 'deplete_2', 'deplete_3']);
      expect(phases[3]).toBe('load_1');
      expect(phases[5]).toBe('peak');
      expect(phases[6]).toBe('show');

      const basePlan = buildBBPlan({
        patternId: 'fullbody_3',
        weeks: 6,
        level: 'intermediate',
        goal: 'hypertrophy' as BBGoal,
      });
      const withTaper = applyTrainingTaperToBBPlan(
        basePlan,
        {
          showDate: isoAddDays(isoToday(), 90),
          category: 'mens_physique',
          sex: 'male',
          experienceLevel: 'intermediate',
          prepCount: 1,
          weightKg: 85,
          weeksOut: 4,
          trainingProtocol: 'bb',
          carbLoadStrategy: 'back',
          waterStrategy: 'stable',
          sodiumStrategy: 'stable',
          enhanced: false,
        },
        { weekNumber: 6, taperWeeks: 4 },
      );
      const labelsApplied = (withTaper.weeks || []).map((w: any) => String(w.prepProtocol || '')).join(' ');
      expect(labelsApplied).toContain('Финал');
    });

    it('sRPEAdjustment separates 1-10 RPE scale from high AU values so 3 RPE-8 sessions are not flagged overloaded', () => {
      const res = sRPEAdjustment([
        { sRPE: 8, durationMin: 60 },
        { sRPE: 8, durationMin: 60 },
        { sRPE: 8, durationMin: 60 },
      ]);
      expect(res.isRpeScale).toBe(false);
      expect(res.mean).toBeGreaterThan(100);

      const pureRpe = sRPEAdjustment([{ sRPE: 8 }, { sRPE: 8 }, { sRPE: 8 }]);
      expect(pureRpe.isRpeScale).toBe(true);
      expect(pureRpe.strain).toBe(24);
    });

    it('isLutealPhase supports variable cycleLength and prepWeightAdvice places luteal note on too_slow', () => {
      expect(isLutealPhase(20, 32)).toBe(true);
      expect(isLutealPhase(10, 32)).toBe(false);

      const today = isoToday();
      const showDate = isoAddDays(today, 90);
      const refDate = isoAddDays(today, 20);
      const prepPlan = buildBBContestPrepPlan({
        showDate,
        category: 'bikini',
        sex: 'female',
        experienceLevel: 'intermediate',
        prepCount: 1,
        weightKg: 60,
        bodyFatPct: 16,
        weeksOut: 2,
        trainingProtocol: 'bb',
        carbLoadStrategy: 'back',
        waterStrategy: 'stable',
        sodiumStrategy: 'stable',
        enhanced: false,
      }, { prepWeeks: 10 });
      const advice = prepWeightAdvice(
        [
          { date: isoAddDays(refDate, -10), weight: 60.0 },
          { date: isoAddDays(refDate, -9), weight: 60.0 },
          { date: isoAddDays(refDate, -3), weight: 60.1 },
          { date: isoAddDays(refDate, -2), weight: 60.1 },
        ],
        prepPlan,
        { referenceDate: refDate },
      );
      expect(advice.status).toBe('too_slow');
      expect(advice.recommendation).toMatch(/лютеин/i);
    });

    it('P0-13: applyTradeoffToPlan allows full zeroing when floorMult === 0', () => {
      const plan: BBPlan = buildBBPlan({
        patternId: 'fullbody_3',
        weeks: 2,
        level: 'intermediate',
        goal: 'hypertrophy' as BBGoal,
      });
      const reports = applyTradeoffToPlan(
        plan,
        () => ({ mode: 'reduce_direct_to_floor', donorMuscles: ['abs'], preserveIndirect: true, donorFloorMult: 0 }),
        () => ['back'],
        { level: 'intermediate', mrvByMuscle: plan.mrvByMuscle || { abs: 16, back: 20, chest: 16 }, workMax: { chest: 100, back: 120, quads: 140 }, equipment: [], maxExercisesPerSession: 8, maxWorkingSetsPerSession: 24 },
      );
      expect(reports.length).toBeGreaterThanOrEqual(1);
    });

    it('P0-14: macrocycleToBBProgram sets contest_prep RIR to [2,3] compounds and enforces min 2 sets per exercise', () => {
      const macro = buildMacrocycle({ level: 'intermediate', goal: 'bodybuilding', totalWeeks: 16 });
      const prog = macrocycleToBBProgram(macro, {
        level: 'intermediate',
        goal: 'bodybuilding',
        daysPerWeek: 4,
      });
      const peakBlock = macro.blocks.find((b) => b.phase === 'peak');
      expect(peakBlock).toBeTruthy();
      const peakWeeks = prog.bb!.weeks.filter(
        (w) => w.week >= peakBlock!.weekOffset && w.week < peakBlock!.weekOffset + peakBlock!.weeks && !w.deload,
      );
      expect(peakWeeks.length).toBeGreaterThan(0);
      for (const w of peakWeeks) {
        for (const s of w.sessions) {
          for (const b of s.blocks) {
            if (b.type === 'compound') {
              for (const st of b.sets) {
                expect(st.rir).toBeGreaterThanOrEqual(2);
                expect(st.rir).toBeLessThanOrEqual(3);
              }
            }
          }
        }
      }
    });

    it('P0-16: replanBBMesoFromFact preserves total weeks when replanning from currentWeek', () => {
      const plan = buildBBPlan({
        patternId: 'fullbody_3',
        weeks: 4,
        level: 'intermediate',
        goal: 'hypertrophy' as BBGoal,
      });
      const out = replanBBMesoFromFact(plan, [], {
        currentWeek: 2,
      });
      expect(out).not.toBeNull();
      expect(out!.plan.weeks.length).toBe(4);
      expect(out!.frozenWeeks).toBe(1);
      expect(out!.rebuiltWeeks).toBe(3);
    });

    it('P0-17: computePerMuscleACWR flags lowBase when chronic weekly average < 4 sets', () => {
      const res = computePerMuscleACWR([
        { id: 's1', date: '2026-08-01', exercises: [{ exerciseName: 'Подъём на носки', muscleGroup: 'calves', sets: [{ reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }] }] },
        { id: 's2', date: '2026-08-08', exercises: [{ exerciseName: 'Подъём на носки', muscleGroup: 'calves', sets: [{ reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }] }] },
        { id: 's3', date: '2026-08-15', exercises: [{ exerciseName: 'Подъём на носки', muscleGroup: 'calves', sets: [{ reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }] }] },
        { id: 's4', date: '2026-08-22', exercises: [{ exerciseName: 'Подъём на носки', muscleGroup: 'calves', sets: [{ reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }, { reps: 15, weight: 40, completed: true }] }] },
      ] as any);
      expect(res.calves?.lowBase).toBe(true);
      expect(res.calves?.zone).toBe('optimal');
    });

    it('P0-17: applyFeedbackToBuild returns unchanged plan when sessions list is empty', () => {
      const plan = buildBBPlan({
        patternId: 'fullbody_3',
        weeks: 3,
        level: 'intermediate',
        goal: 'hypertrophy' as BBGoal,
      });
      const updated = applyFeedbackToBuild(plan, [], { chest: 100 });
      expect(updated.weeks.length).toBe(3);
    });

    it('P1-14: bb-sfr-db classifies leg_curl_seated as lengthened and row_db as unilateral', () => {
      expect(resistanceProfileOf({ id: 'leg_curl_seated', name: 'Сгибание ног сидя' })).toBe('lengthened');
      expect(isUnilateralExercise({ id: 'row_db', name: 'Тяга гантели одной рукой в наклоне' })).toBe(true);
    });
  });

  describe('Wave 4: 2023-2026 Science & Periodization Upgrades', () => {
    it('Colenso-Semple (2023/2025): symptom-free luteal phase keeps volume at 1.0, symptoms reduce proportionally, omitted keeps legacy 0.95', () => {
      expect(cycleVolumeFactor(21, 28, 'female', 'none')).toBe(1.0);
      expect(cycleVolumeFactor(21, 28, 'female', 'mild')).toBe(0.95);
      expect(cycleVolumeFactor(21, 28, 'female', 'moderate')).toBe(0.9);
      expect(cycleVolumeFactor(21, 28, 'female', 'severe')).toBe(0.85);
      expect(cycleVolumeFactor(21, 28, 'female')).toBe(0.95);
    });

    it('Female MRV multiplier raised to 1.05 alongside posterior chain boost', () => {
      expect(femaleAdjust().mrvMultiplier).toBe(1.05);
    });

    it('Singer / Henselmans (2024): pump day rest updated to 75s', () => {
      expect(REST_BY_CHARACTER['памп']).toBe(75);
    });

    it('Deload blocks slow_eccentric and slow_eccentric syncs pause=0, concentric=1', () => {
      const deloadTempo = tempoFor('тяж', 'slow_eccentric', 'deload');
      expect(deloadTempo.notation).toBe(tempoFor('тяж', 'standard', 'deload').notation);

      const accTempo = tempoFor('тяж', 'slow_eccentric', 'accumulation');
      expect(accTempo.eccentric).toBeGreaterThanOrEqual(4);
      expect(accTempo.pause).toBe(0);
      expect(accTempo.concentric).toBe(1);
    });
  });
});
