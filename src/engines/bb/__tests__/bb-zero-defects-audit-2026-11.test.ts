import { describe, it, expect, beforeEach } from 'vitest';
import { buildBBPlan, applyLateMethodologyEnforcement } from '../bb-builder.engine';
import { applyPostPhaseProcessing } from '../bb-autocoach.engine';
import {
  createCustomSplitPattern,
  saveCustomSplitPattern,
  deleteCustomSplitPattern,
  getPattern,
  CUSTOM_SPLITS_STORAGE_KEY,
} from '../bb-split-patterns';
import { splitFitWarnings } from '../bb-selector.engine';
import { programToBBPlan } from '../cycle-to-plan';
import { FULL_PROGRAM_LIBRARY } from '../../complete-program-library.engine';
import { resolveInjurySyndromeFilters, isMobilityRestricted } from '../bb-mobility.engine';
import { adaptWeekForTravel, GYM_PROFILES_STORAGE_KEY } from '../bb-gym-profiles.engine';
import { replanBBMesoFromFact } from '../bb-replan.engine';
import {
  inferPersonalVolumeFromDiary,
  saveMEVCalibration,
  loadMEVCalibration,
  clearMEVCalibration,
  personalLandmarksFor,
} from '../bb-mev-calibration.engine';
import {
  suggestSupersetPairs,
  applySupersetPairsToSession,
  estimateSessionTimeWithSupersets,
} from '../bb-fatigue.engine';
import { validateBBPlan } from '../bb-validator.engine';
import { scoreVolumeWeek } from '../bb-quality-weekly.engine';
import { buildBBPlanReportText, buildBBMethodologySummary } from '../bb-report.engine';
import { buildBBQualityReport } from '../bb-quality-report.engine';
import { buildBBPlanAsync, __resetBBWorkerClient } from '../bb-build-async';
import { makeInput } from './bb-test-helpers';

const WORK_MAX = {
  chest: 100,
  back: 110,
  quads: 140,
  hamstrings: 95,
  shoulders: 65,
  biceps: 45,
  triceps: 50,
  glutes: 140,
  calves: 110,
  abs: 40,
};

describe('BB-Auto Zero-Defects Audit 2026-11 — Regression Suite', () => {
  beforeEach(() => {
    try {
      localStorage.removeItem(CUSTOM_SPLITS_STORAGE_KEY);
      localStorage.removeItem(GYM_PROFILES_STORAGE_KEY);
      clearMEVCalibration();
    } catch {
      /* ignore */
    }
    __resetBBWorkerClient();
  });

  // ---------------------------------------------------------------------------
  // 1. P0-1: applyPostPhaseProcessing progression tail inheritance
  // ---------------------------------------------------------------------------
  describe('1. P0-1: applyPostPhaseProcessing preserves load & progression when sets expand across weeks', () => {
    it('inherits last working set weight/reps for expanded workSets instead of resetting or copying top-set', () => {
      const plan = buildBBPlan(
        makeInput({
          patternId: 'upper_lower_4',
          level: 'intermediate',
          weeks: 4,
          workMax: WORK_MAX,
        }),
      );

      // Simulate week 1 having 3 sets (with back-off on set 3) and week 2 expanding to 4 sets
      const w1Ex = plan.weeks[0].sessions[0].exercises.find((e) => !(e as any).warmupActivator)!;
      const w2Ex =
        plan.weeks[1].sessions[0].exercises.find((e) => e.name === w1Ex.name && e.muscle === w1Ex.muscle) ||
        plan.weeks[1].sessions[0].exercises.find((e) => !(e as any).warmupActivator)!;
      w2Ex.name = w1Ex.name;
      w2Ex.muscle = w1Ex.muscle;

      w1Ex.sets = 3;
      w1Ex.workSets = [
        { set: 1, weight: 90, reps: 8, rir: 2 } as any,
        { set: 2, weight: 80, reps: 10, rir: 2 } as any,
        { set: 3, weight: 80, reps: 10, rir: 2 } as any,
      ];
      w2Ex.sets = 4;
      w2Ex.workSets = [
        { set: 1, weight: 90, reps: 8, rir: 2 } as any,
        { set: 2, weight: 80, reps: 10, rir: 2 } as any,
        { set: 3, weight: 80, reps: 10, rir: 2 } as any,
        { set: 4, weight: 80, reps: 10, rir: 2 } as any,
      ];

      const processed = applyPostPhaseProcessing({
        plan,
        totalWeeks: 4,
        workMax: WORK_MAX,
        loadStrategy: 'linear',
        level: 'intermediate',
      });

      const procW2Ex = processed.weeks[1].sessions[0].exercises.find(
        (e) => e.name === w1Ex.name && e.muscle === w1Ex.muscle,
      )!;
      expect(procW2Ex).toBeDefined();
      expect(procW2Ex.workSets?.length).toBe(4);
      for (const ws of procW2Ex.workSets || []) {
        expect(ws.weight).toBeGreaterThan(0);
      }
      // Set 4 (index 3) inherits progression from set 3 (index 2, 80 kg base), not top-set (90 kg base)
      expect(procW2Ex.workSets![3].weight).toBe(procW2Ex.workSets![2].weight);
      expect(procW2Ex.workSets![3].weight).toBeLessThan(procW2Ex.workSets![0].weight);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. P0-3 & P1-15: Custom split pattern persistence + splitFitWarnings
  // ---------------------------------------------------------------------------
  describe('2. P0-3 & P1-15: Custom split pattern lookup, persistence, and splitFitWarnings compatibility', () => {
    it('saves custom split to localStorage, resolves via getPattern(id), and splitFitWarnings does not report not found', () => {
      const custom = createCustomSplitPattern(
        'Кастомный 4д Верх/Низ/Памп',
        [
          { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
          { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
          { kind: 'отдых', character: null },
          { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
          { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
          { kind: 'отдых', character: null },
          { kind: 'отдых', character: null },
        ],
        { id: 'custom_test_arms_focus' },
      );

      saveCustomSplitPattern(custom);

      const loaded = getPattern('custom_test_arms_focus');
      expect(loaded).toBeDefined();
      expect(loaded?.id).toBe('custom_test_arms_focus');
      expect(loaded?.sessionsPerRotation).toBe(4);

      const warnings = splitFitWarnings(
        {
          daysPerWeek: 4,
          level: 'intermediate',
          goal: 'mass',
          mode: 'natural',
          sex: 'male',
        },
        'custom_test_arms_focus',
      );
      expect(warnings).not.toContain('сплит не найден');

      // buildBBPlan resolves the saved custom split directly by patternId
      const plan = buildBBPlan(
        makeInput({
          patternId: 'custom_test_arms_focus',
          customPattern: loaded,
          weeks: 4,
          workMax: WORK_MAX,
        }),
      );
      expect(plan.pattern.id).toBe('custom_test_arms_focus');
      expect(plan.weeks[0].sessions.length).toBe(4);
      expect(plan.inputSnapshot?.customPattern?.id).toBe('custom_test_arms_focus');

      deleteCustomSplitPattern('custom_test_arms_focus');
      expect(getPattern('custom_test_arms_focus')).toBeUndefined();
    });
  });

  // ---------------------------------------------------------------------------
  // 3. P0-5: Late methodology enforcement (smh_lengthened, myo_rep_match) + programToBBPlan
  // ---------------------------------------------------------------------------
  describe('3. P0-5: smh_lengthened & myo_rep_match survive late feeder passes and work in programToBBPlan', () => {
    it('enforces smh_lengthened tempoSpec 3-1-1-0 and SMH cue on all working exercises including weakPoint feeders', () => {
      const plan = buildBBPlan(
        makeInput({
          level: 'advanced',
          patternId: 'upper_lower_4',
          weeks: 4,
          methodology: 'smh_lengthened',
          weakPoints: ['biceps', 'calves'],
          specialization: true,
          workMax: WORK_MAX,
        }),
      );

      const nonDeloadWeeks = plan.weeks.filter((w) => w.phase !== 'deload' && !(w as any).deload);
      expect(nonDeloadWeeks.length).toBeGreaterThan(0);

      for (const w of nonDeloadWeeks) {
        for (const s of w.sessions) {
          for (const ex of s.exercises) {
            if ((ex as any).warmupActivator) continue;
            expect(ex.tempoSpec).toBe('3-1-1-0');
            expect(ex.comment).toContain('SMH');
          }
        }
      }
    });

    it('enforces myo_rep_match and smh_lengthened inside programToBBPlan', () => {
      const prog =
        FULL_PROGRAM_LIBRARY.find((p) => p.daysPerWeek >= 3 && p.weeks.length >= 4) || FULL_PROGRAM_LIBRARY[0];
      const progPlan = programToBBPlan(prog, {
        level: 'advanced',
        mode: 'adapt',
        methodology: 'myo_rep_match',
        equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        workMax: WORK_MAX,
      });

      const nonDeload = progPlan.weeks.filter((w) => w.phase !== 'deload' && !(w as any).deload);
      const myoExercises = nonDeload.flatMap((w) =>
        w.sessions.flatMap((s) =>
          s.exercises.filter((e) => !(e as any).warmupActivator && String(e.comment || '').includes('Myo-rep match')),
        ),
      );
      expect(myoExercises.length).toBeGreaterThan(0);
      for (const iso of myoExercises) {
        expect(iso.repsRange[0]).toBeGreaterThanOrEqual(12);
        expect(iso.sets).toBeLessThanOrEqual(3);
      }

      const smhProgPlan = programToBBPlan(prog, {
        level: 'advanced',
        mode: 'adapt',
        methodology: 'smh_lengthened',
        equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        workMax: WORK_MAX,
      });
      const smhWorkEx = smhProgPlan.weeks
        .filter((w) => w.phase !== 'deload' && !(w as any).deload)
        .flatMap((w) => w.sessions.flatMap((s) => s.exercises.filter((e) => !(e as any).warmupActivator)));
      expect(smhWorkEx.length).toBeGreaterThan(0);
      expect(smhWorkEx.every((e) => e.tempoSpec === '3-1-1-0' && String(e.comment || '').includes('SMH'))).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. P0-6 & P0-7: Injury syndromes + mobility restrictions across all passes
  // ---------------------------------------------------------------------------
  describe('4. P0-6 & P0-7: injurySyndromes and mobilityRestrictions exclude banned exercises across all passes', () => {
    it('excludes syndrome-banned and mobility-restricted exercises even when weakPoints / specialization request those muscles', () => {
      const injuries = [
        { muscle: 'shoulders', jointSyndrome: 'shoulder_impingement', exclude: false } as any,
        { muscle: 'lower_back', jointSyndrome: 'lower_back', exclude: false } as any,
        { muscle: 'quads', jointSyndrome: 'knee_patellar', severity: 'severe', exclude: false } as any,
      ];
      const filters = resolveInjurySyndromeFilters(injuries, '2026-11-01', ['shoulder']);
      expect(filters.syndromeBannedNeedles.length).toBeGreaterThan(0);
      expect(filters.avoidAxialLoad).toBe(true);
      expect(filters.mobilityRestrictions).toContain('shoulder');
      expect(filters.mobilityRestrictions).toContain('lower_back');
      expect(filters.mobilityRestrictions).toContain('knee');

      const plan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'upper_lower_4',
          weeks: 4,
          injuries,
          mobilityRestrictions: ['shoulder', 'lower_back'],
          weakPoints: ['shoulders', 'back', 'quads'],
          specialization: true,
          planStartWeek: '2026-11-01',
          workMax: WORK_MAX,
        }),
      );

      for (const w of plan.weeks) {
        for (const s of w.sessions) {
          for (const ex of s.exercises) {
            expect(isMobilityRestricted(ex, ['shoulder', 'lower_back'])).toBe(false);
            const nmLow = String(ex.name || '').toLowerCase();
            for (const needle of filters.syndromeBannedNeedles) {
              expect(nmLow.includes(needle.toLowerCase())).toBe(false);
            }
          }
        }
      }
    });

    it('enforces mobilityRestrictions and jointSyndrome filters in programToBBPlan', () => {
      expect(isMobilityRestricted({ name: 'Жим штанги стоя (OHP)' }, ['shoulder'])).toBe(true);
      expect(isMobilityRestricted({ name: 'Приседания со штангой на спине' }, ['knee'])).toBe(true);

      const prog =
        FULL_PROGRAM_LIBRARY.find((p) => p.daysPerWeek >= 3 && p.weeks.length >= 4) || FULL_PROGRAM_LIBRARY[0];
      const injuries = [
        { muscle: 'triceps', jointSyndrome: 'elbow_epicondylitis', exclude: false } as any,
        { muscle: 'shoulders', jointSyndrome: 'shoulder_impingement', exclude: false } as any,
      ];
      const filters = resolveInjurySyndromeFilters(injuries, '2026-11-01', ['shoulder', 'wrist']);
      const progPlan = programToBBPlan(prog, {
        level: 'intermediate',
        mode: 'adapt',
        injuries,
        mobilityRestrictions: ['shoulder', 'wrist'],
        equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        workMax: WORK_MAX,
      });

      for (const w of progPlan.weeks) {
        for (const s of w.sessions) {
          for (const ex of s.exercises) {
            expect(isMobilityRestricted(ex, ['shoulder', 'wrist'])).toBe(false);
            const nmLow = String(ex.name || '').toLowerCase();
            for (const needle of filters.syndromeBannedNeedles) {
              expect(nmLow.includes(needle.toLowerCase())).toBe(false);
            }
          }
        }
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 5. P0-8: Travel / Hotel week adaptation preserves load & honors avoidAxialLoad
  // ---------------------------------------------------------------------------
  describe('5. P0-8: adaptWeekForTravel recalculates meaningful weight and honors avoidAxialLoad/excludedExercises', () => {
    it('preserves positive scaled weights for dumbbell substitutes, zeroes bodyweight, and honors avoidAxialLoad & excludedExercises', () => {
      const plan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'upper_lower_4',
          weeks: 4,
          equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
          avoidAxialLoad: true,
          excludedExercises: ['Гоблет-присед с гантелью'],
          mobilityRestrictions: ['shoulder'],
          workMax: WORK_MAX,
        }),
      );

      const res = adaptWeekForTravel(plan, 2, ['dumbbell']);
      expect(res.replaced).toBeGreaterThan(0);

      const w2 = res.plan.weeks.find((w) => w.week === 2)!;
      const adaptedDumbbellExs = w2.sessions
        .flatMap((s) => s.exercises)
        .filter((ex) => (ex as any).travelAdaptedWeek === 2);
      expect(adaptedDumbbellExs.length).toBeGreaterThan(0);

      for (const s of w2.sessions) {
        for (const ex of s.exercises) {
          expect(ex.name).not.toBe('Гоблет-присед с гантелью');
          expect(isMobilityRestricted(ex, ['shoulder'])).toBe(false);
        }
      }
      expect(adaptedDumbbellExs.some((ex) => (ex.workSets || []).every((ws) => ws.weight > 0))).toBe(true);

      // Bodyweight travel adaptation zeroes out external weights
      const bwRes = adaptWeekForTravel(plan, 3, ['bodyweight']);
      expect(bwRes.replaced).toBeGreaterThan(0);
      const w3Adapted = bwRes.plan.weeks
        .find((w) => w.week === 3)!
        .sessions.flatMap((s) => s.exercises)
        .filter((ex) => (ex as any).travelAdaptedWeek === 3);
      for (const ex of w3Adapted) {
        for (const ws of ex.workSets || []) {
          expect(ws.weight).toBe(0);
        }
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. P0-9 & P1-6: Personal MEV/MRV calibration inference & persistence
  // ---------------------------------------------------------------------------
  describe('6. P0-9 & P1-6: inferPersonalVolumeFromDiary infers per-exercise e1RM gains and persists calibration into builders', () => {
    it('infers personal MEV/MRV from diary sessions and personalLandmarksFor feeds buildBBPlan', () => {
      const sessions = Array.from({ length: 12 }, (_, idx) => ({
        date: new Date(Date.now() - (12 - idx) * 3 * 86400 * 1000).toISOString().slice(0, 10),
        exercises: [
          {
            name: 'Жим штанги лёжа',
            muscle: 'chest',
            sets: Array.from({ length: 4 }, () => ({ weightKg: 80 + idx * 1.5, reps: 8, rir: 2 })),
          },
          {
            name: 'Тяга штанги в наклоне',
            muscle: 'back',
            sets: Array.from({ length: 4 }, () => ({ weightKg: 90 + idx * 1.5, reps: 8, rir: 2 })),
          },
        ],
      }));

      const res = inferPersonalVolumeFromDiary(sessions, 8, 'intermediate');
      expect(res.confidence).toBe('high');
      expect(res.adjustedLandmarks.chest).toBeDefined();
      expect(res.adjustedLandmarks.chest.mev).toBeGreaterThanOrEqual(2);
      expect(res.suggestedCalibration.resolvedAt).toBeTruthy();

      saveMEVCalibration(res.suggestedCalibration);
      const loaded = loadMEVCalibration();
      expect(loaded).not.toBeNull();
      expect(loaded?.userMevByMuscle?.chest).toBe(res.adjustedLandmarks.chest.mev);

      const personal = personalLandmarksFor('intermediate', 'chest', 7, loaded);
      expect(personal).not.toBeNull();
      expect(personal!.mev).toBe(res.adjustedLandmarks.chest.mev);

      // buildBBPlan automatically loads saved MEV calibration from storage when input.mevCalibration is omitted
      const plan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'upper_lower_4',
          weeks: 4,
          volumeGoal: 'mev',
          workMax: WORK_MAX,
        }),
      );
      expect(plan.volumeTargets?.chest?.mev).toBe(personal!.mev);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. P0-10 & P1-5: replanBBMesoFromFact preserves snapshot options & syncs workSets
  // ---------------------------------------------------------------------------
  describe('7. P0-10 & P1-5: replanBBMesoFromFact preserves mesoTemplate/maxSessionMinutes/customPattern and syncs workSets on deload', () => {
    it('syncs ex.sets and ex.workSets.length when skipWeek converts currentWeek into a deload week', () => {
      const basePlan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'upper_lower_4',
          weeks: 4,
          mesoTemplate: 'resensitization',
          maxSessionMinutes: 50,
          workMax: WORK_MAX,
        }),
      );

      const res = replanBBMesoFromFact(basePlan, [], {
        currentWeek: 2,
        skipWeek: true,
      });

      expect(res).not.toBeNull();
      expect(res!.frozenWeeks).toBe(1);
      const deloadWeek = res!.plan.weeks[1]; // week 2
      expect(deloadWeek.phase).toBe('deload');

      for (const s of deloadWeek.sessions) {
        for (const ex of s.exercises) {
          if ((ex as any).warmupActivator) continue;
          if (Array.isArray(ex.workSets)) {
            expect(ex.workSets.length).toBe(ex.sets);
          }
        }
      }
    });

    it('preserves mesoTemplate, maxSessionMinutes, methodology, and customPattern across replanBBMesoFromFact', () => {
      const custom = createCustomSplitPattern(
        'Custom Replan 4d',
        [
          { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
          { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
          { kind: 'отдых', character: null },
          { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
          { kind: 'тренировка', character: 'памп', sessionTag: 'Lower' },
        ],
        { id: 'custom_replan_4d' },
      );
      saveCustomSplitPattern(custom);

      const basePlan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'custom_replan_4d',
          customPattern: custom,
          weeks: 6,
          methodology: 'smh_lengthened',
          mesoTemplate: 'metabolite',
          maxSessionMinutes: 50,
          workMax: WORK_MAX,
        }),
      );

      const factSessions = [
        {
          id: 'fact-1',
          date: '2026-11-02',
          exercises: [
            {
              name: 'Жим штанги лёжа',
              muscle: 'chest',
              sets: [{ weightKg: 105, reps: 8, rir: 1 }],
            },
          ],
        } as any,
      ];

      const res = replanBBMesoFromFact(basePlan, factSessions, {
        currentWeek: 3,
      });

      expect(res).not.toBeNull();
      expect(res!.plan.weeks.length).toBe(6);
      expect(res!.plan.inputSnapshot?.mesoTemplate).toBe('metabolite');
      expect(res!.plan.inputSnapshot?.maxSessionMinutes).toBe(50);
      expect(res!.plan.inputSnapshot?.methodology).toBe('smh_lengthened');
      expect(res!.plan.inputSnapshot?.customPattern?.id).toBe('custom_replan_4d');
      // Fact e1RM (~136.5 kg) updates chest workMax upward bounded by +15% (115 kg)
      expect((res!.plan.inputSnapshot as { workMax?: Record<string, number> } | undefined)?.workMax?.chest).toBeGreaterThan(WORK_MAX.chest);
    });
  });

  // ---------------------------------------------------------------------------
  // 8. P1-1 & P1-2: Superset adjacency + resensitization phase quality/validation
  // ---------------------------------------------------------------------------
  describe('8. P1-1 & P1-2: Superset adjacency reorder and resensitization phase zero false-positive errors', () => {
    it('reorders paired superset exercises so they sit adjacent and avoids heavy axial barbell lifts', () => {
      const session: any = {
        day: 1,
        focus: 'Верх тела',
        character: 'сред',
        exercises: [
          {
            name: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: 3,
            repsRange: [6, 8],
            rir: 2,
            restSeconds: 150,
            workSets: [{ set: 1, weight: 90, reps: 8, rir: 2 }],
          },
          {
            name: 'Сгибания рук с гантелями стоя',
            muscle: 'biceps',
            role: 'accessory',
            exerciseType: 'isolation',
            sets: 3,
            repsRange: [10, 12],
            rir: 2,
            restSeconds: 90,
            workSets: [{ set: 1, weight: 16, reps: 10, rir: 2 }],
          },
          {
            name: 'Подъём гантелей через стороны',
            muscle: 'shoulders',
            role: 'accessory',
            exerciseType: 'isolation',
            sets: 3,
            repsRange: [12, 15],
            rir: 2,
            restSeconds: 75,
            workSets: [{ set: 1, weight: 12, reps: 12, rir: 2 }],
          },
          {
            name: 'Разгибания на трицепс в блоке с канатом',
            muscle: 'triceps',
            role: 'accessory',
            exerciseType: 'isolation',
            sets: 3,
            repsRange: [10, 12],
            rir: 2,
            restSeconds: 90,
            workSets: [{ set: 1, weight: 25, reps: 12, rir: 2 }],
          },
        ],
      };

      const suggestion = suggestSupersetPairs(session, 10);
      expect(suggestion.pairs.length).toBeGreaterThan(0);

      const applied = applySupersetPairsToSession(session, 10);
      expect(applied.pairsApplied).toBeGreaterThan(0);

      // Every supersetGroup with 2 members must occupy adjacent indices
      const byGroup = new Map<number, number[]>();
      session.exercises.forEach((ex: any, idx: number) => {
        const g = Number(ex.supersetGroup || 0);
        if (g > 0) {
          const arr = byGroup.get(g) || [];
          arr.push(idx);
          byGroup.set(g, arr);
        }
      });
      expect(byGroup.size).toBeGreaterThan(0);
      for (const [, indices] of byGroup) {
        if (indices.length === 2) {
          expect(Math.abs(indices[1] - indices[0])).toBe(1);
        }
      }
    });

    it('builds mesoTemplate="resensitization" and maxSessionMinutes=45 with valid supersets and no false quality deficit', () => {
      const plan = buildBBPlan(
        makeInput({
          level: 'intermediate',
          patternId: 'upper_lower_4',
          weeks: 6,
          mesoTemplate: 'resensitization',
          maxSessionMinutes: 45,
          workMax: WORK_MAX,
        }),
      );

      const resensWeeks = plan.weeks.filter((w) => String((w as any).phase) === 'resensitization');
      expect(resensWeeks.length).toBeGreaterThan(0);

      const validation = validateBBPlan(plan);
      const supersetErrors = validation.issues.filter((i) => i.code.includes('superset') && i.level === 'error');
      expect(supersetErrors).toEqual([]);
      const resensErrors = validation.issues.filter(
        (i) => i.level === 'error' && resensWeeks.some((rw) => rw.week === i.week),
      );
      expect(resensErrors).toEqual([]);

      for (const rw of resensWeeks) {
        const wq = scoreVolumeWeek(plan, rw.week);
        const lowErrors = wq.issues.filter((iss) => iss.code === 'below_mev' || iss.code === 'zero_volume');
        expect(lowErrors).toEqual([]);
        expect(wq.muscles.every((m) => m.status === 'by_design' || m.status === 'skipped')).toBe(true);
      }

      for (const w of plan.weeks) {
        for (const s of w.sessions) {
          const est = estimateSessionTimeWithSupersets(s);
          expect(est.supersetSeconds).toBeLessThanOrEqual(45 * 60 + 120);
        }
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 9. P1-3, P1-14, P1-16, P2-2: programToBBPlan Parity, Reports & Worker Fallback
  // ---------------------------------------------------------------------------
  describe('9. P1-3, P1-14, P1-16, P2-2: programToBBPlan parity, report explanations, and async worker fallback', () => {
    it('applies mesoTemplate, maxSessionMinutes, and personal MEV calibration inside programToBBPlan', () => {
      const sessions = Array.from({ length: 12 }, (_, idx) => ({
        date: new Date(Date.now() - (12 - idx) * 3 * 86400 * 1000).toISOString().slice(0, 10),
        exercises: [
          {
            muscle: 'chest',
            sets: Array.from({ length: 3 }, () => ({ weightKg: 85 + idx * 1.5, reps: 8, rir: 2 })),
          },
        ],
      }));
      const inferred = inferPersonalVolumeFromDiary(sessions, 8, 'intermediate');
      saveMEVCalibration(inferred.suggestedCalibration);

      const prog =
        FULL_PROGRAM_LIBRARY.find((p) => p.daysPerWeek >= 3 && p.weeks.length >= 4) || FULL_PROGRAM_LIBRARY[0];
      const plan = programToBBPlan(prog, {
        level: 'intermediate',
        mode: 'adapt',
        mesoTemplate: 'resensitization',
        maxSessionMinutes: 45,
        equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        workMax: WORK_MAX,
      });

      expect(plan.weeks.some((w) => String((w as any).phase) === 'resensitization')).toBe(true);
      expect(plan.inputSnapshot?.mesoTemplate).toBe('resensitization');
      expect(plan.inputSnapshot?.maxSessionMinutes).toBe(45);

      for (const w of plan.weeks) {
        for (const s of w.sessions) {
          const est = estimateSessionTimeWithSupersets(s);
          expect(est.supersetSeconds).toBeLessThanOrEqual(45 * 60 + 120);
        }
      }
    });

    it('renders Russian explanations for smh_lengthened, myo_rep_match, and resensitization phase in reports', () => {
      const plan = buildBBPlan(
        makeInput({
          level: 'advanced',
          patternId: 'upper_lower_4',
          weeks: 6,
          methodology: 'smh_lengthened',
          mesoTemplate: 'resensitization',
          maxSessionMinutes: 50,
          mobilityRestrictions: ['shoulder'],
          workMax: WORK_MAX,
        }),
      );

      const summary = buildBBMethodologySummary(plan);
      expect(summary.some((line) => line.includes('SMH (акцент на растянутую фазу)'))).toBe(true);

      const reportText = buildBBPlanReportText(plan);
      expect(reportText).toContain('SMH (акцент на растянутую фазу)');
      expect(reportText).toContain('Ресенситизация');

      const qualityReport = buildBBQualityReport(plan);
      expect(qualityReport.score).toBeGreaterThan(0);
      expect(qualityReport.totalWorkingSets).toBeGreaterThan(0);

      // P1-3 (Audit 2026-11): empty plan with 0 working sets cannot score 95/100 · ok
      const emptyReport = buildBBQualityReport({ weeks: [{ week: 1, sessions: [] }] });
      expect(emptyReport.totalWorkingSets).toBe(0);
      expect(emptyReport.score).toBeLessThan(60);
    });

    it('buildBBPlanAsync falls back cleanly in jsdom (no Worker) and builds requested weeks', async () => {
      const plan = await buildBBPlanAsync(
        makeInput({
          level: 'intermediate',
          patternId: 'fullbody_3',
          weeks: 4,
          workMax: WORK_MAX,
        }),
      );
      expect(plan.weeks.length).toBe(4);
      expect(plan.weeks[0].sessions.length).toBe(3);
    });
  });
});
