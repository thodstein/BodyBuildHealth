/**
 * time-since-last-cycle.test.ts — каноническое значение timeSinceLastCycle из
 * профиля ('1-3mo') должно считаться свежим курсом в риск-модели, как и легаси '<3mo'.
 */
import { describe, it, expect } from 'vitest';
import { calcAllRisks } from '../engine-helpers';
import type { CalculatorState } from '../types';

function mockState(timeSinceLastCycle: string): CalculatorState {
  return {
    profile: {
      weight: 80,
      age: 30,
      sex: 'male',
      workoutsPerWeek: 4,
      avgWorkoutMinutes: 60,
      sleepHours: 7,
      stressLevel: 3,
      smoker: false,
      alcohol: 'never',
      caffeineMg: 200,
    },
    neuro: {
      dopamineScore: 5,
      serotoninScore: 5,
      gabaBalance: 'balance',
      memoryIssues: false,
      focusIssues: false,
      slowThinking: false,
      coordinationIssues: false,
      aggressionScore: 3,
      headaches: false,
      weatherDependent: false,
      sleepQuality: 'good',
    },
    pharma: {
      phase: 'course',
      aas: [],
      hasGH: false,
      hasIGF: false,
      hasInsulin: false,
      hasHCG: false,
      hasAI: false,
      hasCaber: false,
      hasSERM: false,
      hasSARMs: false,
      hasMGF: false,
      hasGLP1: false,
    },
    goals: {
      healthMaintenance: true,
      competitionPrep: false,
      sleepRecovery: false,
      lipidCorrection: false,
      bloodThinning: false,
      liverDetox: false,
      bpControl: false,
      trainingCycle: 'maintenance',
      cycleWeeks: 12,
      previousCycles: 1,
      timeSinceLastCycle,
    },
    hepatobiliary: {
      altAstElevation: 'normal',
      ggtElevation: 'normal',
      bilirubinElevation: 'normal',
      fattyLiver: false,
      cholecystitis: false,
      alcoholHistory: 'none',
    },
    urinary: {
      creatinineElevation: 'normal',
      ureaElevation: 'normal',
      proteinuria: false,
      nephrotoxicDrugs: false,
      hypertension: false,
      diabetes: false,
      urinationPattern: 'normal',
    },
    cardio: {
      bpStage: 'normal',
      heartRate: 70,
      ldlElevation: 'normal',
      hdlLow: false,
      triglycerides: 'normal',
      hctElevation: 'normal',
      previousCVD: false,
      familyCVD: false,
    },
    oda: { jointPain: 'none', ligamentIssues: false, backPain: false, injuries: [] },
    labs: { preCourse: null, midCourse: null, postPCT: null, fullPanel: null },
    nutrition: {
      calories: 2500,
      proteinG: 150,
      fatG: 80,
      carbsG: 250,
      waterL: 3,
      saltIntake: 'normal',
      omega3: false,
      fiberG: 25,
      proteinGPerKg: 1.8,
      sodiumMg: 3000,
      potassiumMg: 3000,
    },
    contraindications: {
      allergies: '',
      hasCVD: false,
      hasThrombophilia: false,
      hasGI: false,
      hasProstateIssues: false,
      hasDiabetes: false,
      hasEpilepsy: false,
      hasMentalIllness: false,
      hasLiverDisease: false,
      hasKidneyDisease: false,
    },
    journal: { positive: [], negative: [] },
    epicrisis: {
      pastGyno: false,
      pastLibidoDrop: false,
      pastHctSpike: false,
      pastLiverIssues: false,
      pastKidneyIssues: false,
    },
    toxicLoad: {
      hazardousWork: false,
      regularNSAIDs: false,
      otherHeavyDrugs: false,
      bowelFrequency: 'regular',
    },
    dental: {
      bleedingGums: false,
      looseTeeth: false,
      nightGrinding: false,
      boneFractures: false,
      cramps: false,
    },
    genetics: { cyp19a1: 'normal', srd5a2: 'normal', arSensitivity: 'normal', mthfr: 'normal' },
    gi: {
      bloating: false,
      heartburn: false,
      diarrhea: false,
      constipation: false,
      diagnosedIBS: false,
      enzymeSupport: false,
      probioticUse: false,
    },
    psych: { fearOfLoss: 0, mirrorObsession: 0, apathyOffCycle: 0 },
    injection: { glutes: 'ok', quads: 'ok', delts: 'ok', localAreas: 'ok' },
    powerLevel: 'mid',
    courseWeek: 6,
  } as CalculatorState;
}

describe('timeSinceLastCycle — свежий курс', () => {
  it('канон 1-3mo даёт тот же +10 к endocrine, что легаси <3mo и none', () => {
    const recent = calcAllRisks(mockState('1-3mo')).endocrine;
    const legacy = calcAllRisks(mockState('<3mo')).endocrine;
    const none = calcAllRisks(mockState('none')).endocrine;
    const older = calcAllRisks(mockState('3-6mo')).endocrine;

    expect(recent).toBe(legacy);
    expect(recent).toBe(none);
    expect(recent - older).toBe(10);
  });
});
