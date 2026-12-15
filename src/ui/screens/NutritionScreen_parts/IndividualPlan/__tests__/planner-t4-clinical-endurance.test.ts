import { describe, it, expect } from 'vitest';
import { computePeriWorkoutNutrition } from '../../../../../engines/nutrition-periworkout.engine';
import { intraWindowCapacityG, resolvePeriBudget } from '../planner-peri-budget';
import { computePlannerTargets } from '../planner-targets';
import { getMenstrualPhaseNutrition, perimenopauseProteinFloorG } from '../planner-female-cycle';
import { minSafeKcalForEA } from '../planner-ea.engine';
import { buildDayPlanAsync } from '../meal-plan-worker-client';

describe('Wave T4: Clinical Protocols, Endurance 60-120 g/h & Worker Offload', () => {
  describe('Endurance / Hybrid Peri-Workout + Gut Training', () => {
    it('keeps default strength intra cap at 40 g/h (max 90 g) while scaling endurance up to 120 g/h with 1:0.8 ratio', () => {
      expect(intraWindowCapacityG(120)).toBe(80);
      expect(intraWindowCapacityG(180)).toBe(90);

      expect(intraWindowCapacityG(180, { sportMode: 'endurance', gutTrainingWeeks: 0 })).toBe(180);
      expect(intraWindowCapacityG(180, { sportMode: 'endurance', gutTrainingWeeks: 6 })).toBe(360);

      const planEndurance = computePeriWorkoutNutrition({
        sessionVolume: 0,
        durationMin: 180,
        bodyWeight: 72,
        intensity: 'high',
        sportMode: 'endurance',
        gutTrainingWeeks: 6,
        sweatRateLPerHr: 1.2,
        twoADay: true,
      });

      expect(planEndurance.intra.carbsGPerH).toBeGreaterThanOrEqual(90);
      expect(planEndurance.intra.carbsGPerH).toBeLessThanOrEqual(120);
      expect(planEndurance.intra.carbRatio).toBe('1:0.8');
      expect(planEndurance.intra.sodiumMgPerH).toBe(Math.round(1.2 * 800));
      expect(planEndurance.post.carbsG).toBeGreaterThanOrEqual(Math.round(72 * 1.1));

      const budget = resolvePeriBudget({
        bodyWeight: 72,
        sportMode: 'endurance',
        gutTrainingWeeks: 6,
        fallback: { tonnageKg: 0, durationMin: 180, intensity: 'high' },
      });
      expect(budget).not.toBeNull();
      expect(budget!.intraCarbG).toBeGreaterThanOrEqual(270);
    });
  });

  describe('GLP-1, Perimenopause/Menopause & Active RED-S Guard', () => {
    it('supports oral semaglutide/liraglutide GLP-1 with LBM protein scaling and hormonal fat floor', () => {
      const targets = computePlannerTargets({
        weightKg: 115,
        heightCm: 170,
        age: 42,
        sex: 'female',
        goal: 'cutting',
        phase: 'cutting',
        bodyFatPct: 38,
        workoutsPerWeek: 3,
        avgWorkoutMinutes: 45,
        dailySteps: 7000,
        householdActivity: 'light',
        trainType: 'mixed',
        trainIntensity: 'medium',
        surplusPct: 0,
        injections: [{ type: 'Рибелсус (Rybelsus)', dose: 7 }],
        weightAdaptMode: false,
        weightLogWeek: [],
        expectedLossKgWeek: 0.5,
        metabolicAdaptEnabled: false,
        metabolicAdaptPct: 0,
        manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
      });
      expect(targets.fats).toBeGreaterThanOrEqual(30);
      // Should not scale protein excessively off obese total body weight (115 * 2.5 = 288g)
      expect(targets.protein).toBeLessThan(210);
      expect(targets.warnings?.some((w) => /GLP-1/i.test(w))).toBe(true);
    });

    it('supports perimenopause/menopause leucine protein floor and disables rigid modulo cycle phase when irregularCycleOrOcp=true', () => {
      expect(perimenopauseProteinFloorG(65, 'perimenopause')).toBeGreaterThanOrEqual(35);
      expect(getMenstrualPhaseNutrition('luteal', { irregularCycleOrOcp: true })).toBeNull();
      expect(getMenstrualPhaseNutrition('luteal')).not.toBeNull();

      const t = computePlannerTargets({
        weightKg: 64,
        heightCm: 166,
        age: 51,
        sex: 'female',
        goal: 'maintenance',
        phase: 'maintenance',
        lifeStage: 'perimenopause',
        bodyFatPct: 24,
        workoutsPerWeek: 3,
        avgWorkoutMinutes: 60,
        dailySteps: 8000,
        householdActivity: 'light',
        trainType: 'mixed',
        trainIntensity: 'medium',
        surplusPct: 0,
        injections: [],
        weightAdaptMode: false,
        weightLogWeek: [],
        expectedLossKgWeek: 0,
        metabolicAdaptEnabled: false,
        metabolicAdaptPct: 0,
        manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
      });
      expect(t.warnings?.some((w) => /Перименопауза/i.test(w))).toBe(true);
    });

    it('clamps extreme deficit via active RED-S guard unless contestPrepPeakOverride is set', () => {
      const floor = minSafeKcalForEA(50, 450, 'female');
      expect(floor).toBe(Math.round(50 * 25 + 450));

      const guarded = computePlannerTargets({
        weightKg: 58,
        heightCm: 168,
        age: 26,
        sex: 'female',
        goal: 'mini_cut',
        phase: 'cutting',
        bodyFatPct: 16,
        workoutsPerWeek: 7,
        avgWorkoutMinutes: 150,
        dailySteps: 18000,
        householdActivity: 'active',
        trainType: 'cardio',
        trainIntensity: 'high',
        surplusPct: 0,
        injections: [],
        weightAdaptMode: true,
        weightLogWeek: [58.0, 58.0, 58.0, 58.0],
        expectedLossKgWeek: 0.7,
        metabolicAdaptEnabled: true,
        metabolicAdaptPct: 15,
        manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
      });
      expect(guarded.kcal).toBeGreaterThanOrEqual(minSafeKcalForEA(58 * 0.84, 0, 'female'));
    });
  });

  describe('Web Worker client synchronous fallback in Node/Vitest', () => {
    it('builds a valid DayPlanV2 cleanly via buildDayPlanAsync', async () => {
      const plan = await buildDayPlanAsync({
        weightKg: 82,
        lbmKg: 70,
        bodyFatPct: 15,
        sex: 'male',
        goalKcal: 2600,
        goalProteinG: 180,
        goalFatG: 75,
        goalCarbsG: 301,
        mealsCount: 4,
        isTrainingDay: true,
        budget: 'medium',
        dayOffset: 0,
        cyclePhase: 'none',
        variety: 'medium',
        goal: 'maintenance',
        quality: 'full',
        excludedIds: new Set(),
        allergenTags: new Set(),
      } as any);
      expect(plan.meals.length).toBeGreaterThanOrEqual(4);
      expect(plan.withinTolerance).toBe(true);
    });
  });
});
