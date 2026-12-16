import { describe, it, expect } from 'vitest';
import {
  calcProteinKidney,
  ckdEpi2021,
  ckdEpi2021Cys,
  gfrCategoryOf,
} from '../protein-kidney-tolerance.engine';
import { calcKbjuMatchScore } from '../kbju-food-match.engine';
import { generateNutritionReport, MICRO_LABELS } from '../nutrition-report.engine';
import { analyzeNutrientGaps } from '../nutrient-gap-filler.engine';
import { deriveV2ProfileFromDataLink } from '../product-usefulness-v2.engine';
import { FOOD_DB } from '../../core/nutrition-database';

describe('Wave NB5-NB8 Nutrition Calculators & Engine Invariants', () => {
  describe('protein-kidney-tolerance.engine', () => {
    it('classifies CKD-EPI 2021 stages across eGFR values', () => {
      const g1 = ckdEpi2021(72, 28, 'male');
      expect(g1).toBeGreaterThanOrEqual(90);
      expect(gfrCategoryOf(g1)).toBe('G1');
      expect(gfrCategoryOf(72)).toBe('G2');
      expect(gfrCategoryOf(50)).toBe('G3a');
      expect(gfrCategoryOf(38)).toBe('G3b');
      expect(gfrCategoryOf(22)).toBe('G4');
      expect(gfrCategoryOf(12)).toBe('G5');
    });

    it('uses cystatin-C to avoid muscle/creatine false-low eGFR and tightens cap on severe CKD', () => {
      const healthyCystatin = ckdEpi2021Cys(0.75, 30, 'male');
      expect(healthyCystatin).toBeGreaterThan(95);

      const healthyAthlete = calcProteinKidney({
        weightKg: 90,
        age: 29,
        sex: 'male',
        training: 'athlete',
        goal: 'bulk',
        proteinGPerDay: 180,
        waterMlPerDay: 3500,
        creatinineUmolL: 85,
        cystatinCMgL: 0.78,
        ureaMmolL: 5.5,
      });
      const impairedPatient = calcProteinKidney({
        weightKg: 90,
        age: 52,
        sex: 'male',
        training: 'recreational',
        goal: 'maintain',
        proteinGPerDay: 160,
        waterMlPerDay: 1800,
        creatinineUmolL: 185,
        ureaMmolL: 12.5,
        hypertension: true,
      });

      expect(healthyAthlete.capGPerKg).toBeGreaterThan(impairedPatient.capGPerKg);
      expect(impairedPatient.score).toBeGreaterThan(healthyAthlete.score);
      expect(impairedPatient.capGPerKg).toBeLessThanOrEqual(1.3);
      expect(Number.isFinite(healthyAthlete.rslMOsmPerDay)).toBe(true);
    });
  });

  describe('calcKbjuMatchScore L1 caloric overlap', () => {
    it('prefers protein-dominant chicken_breast over pure-fat butter on a protein deficit', () => {
      const chicken = FOOD_DB.find((f) => f.id === 'chicken_breast')!;
      const butter = FOOD_DB.find((f) => f.id === 'butter')!;
      const target = { kcal: 600, protein: 40, fat: 10, carbs: 10 };

      const chickenScore = calcKbjuMatchScore(chicken, target);
      const butterScore = calcKbjuMatchScore(butter, target);

      expect(chickenScore.matchScore).toBeGreaterThanOrEqual(55);
      expect(butterScore.matchScore).toBeLessThan(35);
    });
  });

  describe('nutrition-report.engine multi-day TDEE & MICRO_LABELS', () => {
    it('uses per-day userTDEE across 7-day reports without period^2 inflation', () => {
      const report = generateNutritionReport({
        meals: [
          {
            label: 'Неделя',
            items: [{ name: 'Куриная грудка', id: 'chicken_breast', amount: 1400, kcal: 2310, p: 434, f: 50, c: 0 }],
            totals: { kcal: 17500, p: 1120, f: 490, c: 2100 },
          },
        ],
        totals: { kcal: 17500, p: 1120, f: 490, c: 2100 },
        targets: { kcal: 2500, protein: 160, fats: 70, carbs: 300 },
        userWeight: 80,
        userTDEE: 2500,
        periodDays: 7,
        healthIssues: [],
        planType: 'classic',
        variety: 'medium',
        budget: 'medium',
        allergens: [],
        cyclingMode: 'none',
        goal: 'maintenance',
      });

      expect(report.kbjuPct.kcal).toBe(100);
      expect(report.weightDynamicsBasic.weeklyKg).toBeLessThanOrEqual(0.2);
      expect(report.weightDynamicsBasic.direction).toBe('maintenance');
      expect(report.pral).toBeDefined();
      expect(MICRO_LABELS.VitC).toBeTruthy();
      expect(MICRO_LABELS.Omega3).toBeTruthy();
    });
  });

  describe('analyzeNutrientGaps sex-specific targets & deriveV2ProfileFromDataLink', () => {
    it('adjusts iron and zinc targets between male and female athletes', () => {
      const meal = [{ foodId: 'chicken_breast', weightGrams: 150 }];
      const maleGaps = analyzeNutrientGaps(meal, { sex: 'male' });
      const femaleGaps = analyzeNutrientGaps(meal, { sex: 'female' });

      const feMale = maleGaps.gaps.find((g) => g.nutrient === 'iron');
      const feFemale = femaleGaps.gaps.find((g) => g.nutrient === 'iron');
      const znMale = maleGaps.gaps.find((g) => g.nutrient === 'zinc');
      const znFemale = femaleGaps.gaps.find((g) => g.nutrient === 'zinc');

      expect(feMale?.target).toBe(8);
      expect(feFemale?.target).toBe(18);
      expect(znMale?.target).toBe(11);
      expect(znFemale?.target).toBe(8);
    });

    it('derives phase, labs and LBM cleanly from unified profile', () => {
      const derived = deriveV2ProfileFromDataLink(
        {
          settings: {
            personal: { sex: 'male', weight: 100, bodyFatPct: 20 },
            goals: { primaryGoal: 'cutting' },
            labs: { summary: { hematocrit: 49, alt: 42 } },
            pharma: { phase: 'course' },
          },
        },
        [{ name: 'Оксандролон', class: 'oral_17aa' }],
      );

      expect(derived.lbm).toBeCloseTo(80, 1);
      expect(derived.phase).toBe('EXTREME_CUT');
      expect(derived.labs.hematocrit).toBe(49);
      expect(derived.pharma.AAS_ORAL).toBe(true);
    });
  });

  describe('FOOD_DB fast_food per-100g normalization sanity', () => {
    it('keeps all fast_food entries within realistic per-100g caloric bounds', () => {
      const normalizedIds = [
        'kharcho_soup',
        'lagman',
        'dolma',
        'khachapuri',
        'chebureki',
        'pyanse',
        'wok_chicken',
        'poke_salmon',
        'tom_yam_shrimp',
        'miso_soup',
        'fried_rice_egg',
        'schnitzel_chicken',
        'kotleta_kiev',
      ];
      for (const id of normalizedIds) {
        const dish = FOOD_DB.find((f) => f.id === id);
        expect(dish, `Missing ${id}`).toBeDefined();
        expect(dish!.kcal).toBeLessThanOrEqual(450);
        expect(dish!.protein).toBeLessThanOrEqual(35);
      }
    });
  });
});
