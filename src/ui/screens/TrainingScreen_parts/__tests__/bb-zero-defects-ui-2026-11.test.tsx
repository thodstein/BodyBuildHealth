/**
 * bb-zero-defects-ui-2026-11.test.tsx — Wave 4 UI & Store regression test suite
 * covering fixes from `docs/BB-AUTO-ZERO-DEFECTS-AUDIT-2026-11.md`:
 *  - P0-2 (`BbWeightsStep`): Rules of Hooks when toggling `builtPlan` null ↔ non-null
 *  - P0-4 (`BbParamsStep`): FST-7 visible for enhanced/natural user when effective `pedDoses` is clean
 *  - P1-4 & P1-12 (`BbPlanStep`): no nested `<button>` in day header; mid-meso wizard passes canonical injury & `fromWeek`
 *  - P1-7 (`BbExSwapModal`): `'bands' -> 'band'` normalization, `injuredMuscles` filtering (`shoulders` -> `delt_*`), reset `showAllMuscle`
 *  - P1-10 (`bb-plans-store.ts`): `saveBBPlanVariant` + `loadSavedBBPlans` preserves new methodologies, `'auto'` technique, tempo/meso/session/rehab/pedPhase/customPattern
 *  - P1-13 (`Chip` in `training-ui.tsx`): CSS variable colors do not produce invalid `'var(--text, #fff)1f'`
 *  - P1-14 (`PlanExportCard.tsx`): Russian methodology/phase names, `workSets[0].tempo`/`restSeconds`, `supersetWith`, `technique`, and non-mutating `muscles` sort
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { BbWeightsStep, type BbWeightsStepProps } from '../bb-step-weights';
import { BbParamsStep, type BbParamsStepProps } from '../bb-step-params';
import { BbPlanStep, type BbPlanStepProps } from '../bb-step-plan';
import { BbExSwapModal } from '../bb-step-ex-swap';
import { saveBBPlanVariant, loadSavedBBPlans, clearAllBBPlans } from '../bb-plans-store';
import { Chip } from '../training-ui';
import { PlanExportCard } from '../PlanExportCard';
import { buildBBPlanReportText } from '../../../../engines/bb/bb-report.engine';
import { getBBSuggestions } from '../bb-compat';
import { buildBBPlan } from '../../../../engines/bb/bb-builder.engine';
import { calcBBPlanMetrics } from '../../../../engines/bb/bb-metrics.engine';
import { buildBBPlanReportText } from '../../../../engines/bb/bb-report.engine';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import { clearBBCatalogIndex } from '../../../../engines/bb/bb-catalog-index';
import * as planQualityEngine from '../../../../engines/plan-quality.engine';
import * as apkShare from '../../../../core/apk-share';

const noop = () => {
  /* noop */
};
const setStub = (v: any) => v;

function makeSamplePlan() {
  return buildBBPlan({
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks: 4,
    workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90 },
  });
}

function makeBaseParamsProps(over: Partial<BbParamsStepProps> = {}): BbParamsStepProps {
  return {
    planMode: 'generic_split',
    setPlanMode: noop as any,
    specializationSelection: null,
    mevCal: null,
    setMevCal: noop as any,
    mevDraft: { pump: 4, soreness: 2, performance: 4 },
    setMevDraft: noop as any,
    startMEVCalibration: noop,
    commitMEVWeek: noop,
    resetMEVCalibration: noop,
    bbSource: 'cycle',
    setBbSource: noop as any,
    selectedCycleId: '',
    setSelectedCycleId: noop as any,
    bbCyclesList: [],
    setBbDays: noop as any,
    setBbWeeks: noop as any,
    selectedProgramId: null,
    bbLibraryPrograms: [],
    applyProgramToBb: noop as any,
    bbAdaptMode: 'adapt',
    setBbAdaptMode: noop as any,
    bbLevel: 'enhanced',
    setBbLevel: noop as any,
    bbGoal: 'mass',
    setBbGoal: noop as any,
    bbTrainingYears: 4,
    setBbTrainingYears: noop as any,
    bbDays: 4,
    bbWeeks: 8,
    bbSuggest: getBBSuggestions('mass', 'enhanced'),
    bbTrainingFocus: 'hypertrophy',
    setBbTrainingFocus: noop as any,
    bbMethodology: 'compound_first',
    setBbMethodology: noop as any,
    intensityTech: 'none',
    setIntensityTech: noop as any,
    dupMode: 'none',
    setDupMode: noop as any,
    dupRecommendChip: null,
    dupMuscles: [],
    setDupMuscles: noop as any,
    supersetMode: 'none',
    setSupersetMode: noop as any,
    volumeScheme: 'standard',
    setVolumeScheme: noop as any,
    pedDoses: {},
    peds: [],
    onCourse: false,
    loadStrategy: 'double_progression',
    setLoadStrategy: noop as any,
    onUserLoadStrategy: setStub,
    deloadType: 'pump',
    setDeloadType: noop as any,
    onUserDeloadType: setStub,
    onUserIntensityTech: setStub,
    eccentricMult: 1,
    setEccentricMult: noop as any,
    calorieSurplus: 0,
    setCalorieSurplus: noop as any,
    rotationMode: 'variety',
    setRotationMode: noop as any,
    intensityLevel: 'moderate',
    intensityLevelSetter: undefined as any,
    setIntensityLevel: noop as any,
    bbVolGoal: 'mav',
    setBbVolGoal: noop as any,
    onUserVolGoal: setStub,
    bbVolumeRamp: 'standard',
    setBbVolumeRamp: noop as any,
    volumeWave: false,
    setVolumeWave: noop as any,
    trainingVolumeMode: 'standard',
    setTrainingVolumeMode: noop as any,
    avoidAxialLoadUi: false,
    setAvoidAxialLoadUi: noop as any,
    fewerCompound: false,
    setFewerCompound: noop as any,
    allowStrengthLifts: false,
    setAllowStrengthLifts: noop as any,
    abRotation: false,
    setAbRotation: noop as any,
    packingV2: false,
    setPackingV2: noop as any,
    autoRegOn: false,
    setAutoRegOn: noop as any,
    labAdjust: { mrvMultiplier: 1, warnings: [] } as any,
    labMultOverride: null,
    setLabMultOverride: noop as any,
    recoveryOverride: null,
    setRecoveryOverride: noop as any,
    bbFavEx: [],
    setBbFavEx: noop as any,
    bbExclEx: [],
    setBbExclEx: noop as any,
    syncProf: noop,
    bbEquipment: [],
    setBbEquipment: noop as any,
    platePreset: 'standard',
    setPlatePreset: noop as any,
    isFemaleProfile: false,
    cycleDay: undefined,
    setCycleDay: noop as any,
    targetBodyFat: undefined,
    setTargetBodyFat: noop as any,
    wearableData: null,
    setWearableTick: noop as any,
    injuries: [],
    setInjuries: noop as any,
    rehabMuscles: [],
    setRehabMuscles: noop as any,
    mobilityRestrictions: [],
    setMobilityRestrictions: noop as any,
    autoDeload: false,
    setAutoDeload: noop as any,
    savedPlans: [],
    usePreviousPlan: false,
    setUsePreviousPlan: noop as any,
    tempoProfile: 'auto',
    setTempoProfile: noop as any,
    mesoTemplate: 'classic',
    setMesoTemplate: noop as any,
    maxSessionMinutes: 0,
    setMaxSessionMinutes: noop as any,
    rehabWeekStart: 1,
    setRehabWeekStart: noop as any,
    flash: noop,
    setStep: noop as any,
    ...over,
  } as BbParamsStepProps;
}

describe('BB-Auto Zero Defects UI & Store Regression Suite (2026-11)', () => {
  afterEach(() => {
    cleanup();
    clearAllBBPlans();
    vi.restoreAllMocks();
  });

  it('1. P0-2 (BbWeightsStep): toggling builtPlan null <-> non-null does NOT violate React Rules of Hooks', () => {
    const plan = makeSamplePlan();
    const makeWeightsProps = (builtPlan: typeof plan | null): BbWeightsStepProps => ({
      builtPlan,
      setBuiltPlan: noop as any,
      weightEntries: [],
      setWeightEntries: noop as any,
      weightsApplied: 0,
      setWeightsApplied: noop as any,
      weightsCollapsed: {},
      setWeightsCollapsed: noop as any,
      onGoQuality: noop,
      onBack: noop,
    });

    const { rerender, container } = render(React.createElement(BbWeightsStep, makeWeightsProps(null)));
    expect(container.textContent).toBe('');

    expect(() => {
      rerender(React.createElement(BbWeightsStep, makeWeightsProps(plan)));
    }).not.toThrow();
    expect(container.textContent).toContain('Реальные веса по упражнениям');

    expect(() => {
      rerender(React.createElement(BbWeightsStep, makeWeightsProps(null)));
    }).not.toThrow();
    expect(container.textContent).toBe('');
  });

  it('2. P0-4 (BbParamsStep): natural/off-course user with clean pedDoses sees FST-7 in volume scheme selector (not blocked by default GH: 4 joint guard)', () => {
    const { container } = render(
      React.createElement(
        BbParamsStep,
        makeBaseParamsProps({
          bbLevel: 'enhanced',
          onCourse: false,
          peds: [],
          pedDoses: {},
        }),
      ),
    );

    // Hint must NOT show false "Joint-guard активен" when pedDoses is empty
    expect(container.textContent).not.toContain('Joint-guard активен');

    // Open "📦 Схема объёма памп-дней" PopupSelect modal and verify FST-7 option is present
    const schemeBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      (btn.textContent || '').includes('Схема объёма памп-дней'),
    );
    expect(schemeBtn).toBeTruthy();
    fireEvent.click(schemeBtn!);

    expect(document.body.textContent).toContain('FST-7 (7×8-12 одним финишером)');
  });

  it('3. P1-4 & P1-12 (BbPlanStep): day header has no nested <button> inside <button>, and mid-meso wizard on week 2 passes canonical shoulder injury + fromWeek: 2', () => {
    const plan = makeSamplePlan();
    const metrics = calcBBPlanMetrics(plan);
    const onMidMesoReplan = vi.fn();

    const props: BbPlanStepProps = {
      builtPlan: plan,
      metrics,
      bbWeekSel: 2,
      setBbWeekSel: noop as any,
      bbWeeks: 4,
      autoDeload: true,
      weakPoints: [],
      dupMode: 'none',
      autoRegOn: false,
      autoRegResult: null,
      exerciseEdits: {},
      setExerciseEdits: noop as any,
      editMode: null,
      setEditMode: noop as any,
      collapsedDays: new Set(),
      setCollapsedDays: noop as any,
      collapsedExercises: new Set(),
      setCollapsedExercises: noop as any,
      bbTrainingFocus: 'hypertrophy',
      bbLevel: 'intermediate',
      setSubTarget: noop as any,
      handleSendToExecution: noop,
      setWeightEntries: noop as any,
      setWeightsApplied: noop as any,
      setStep: noop as any,
      onApplySupersetsToSession: noop,
      onAdaptTravelWeek: noop,
      onMidMesoReplan,
      actionRow: null,
    };

    const { container } = render(React.createElement(BbPlanStep, props));

    // P1-12: no <button> nested inside another <button>
    expect(container.querySelectorAll('button button').length).toBe(0);

    // P1-4: Mid-meso wizard on week 2 (bbWeekSel=2)
    const wizardBtn = container.querySelector('[data-bb="mid-meso-wizard-btn"]');
    expect(wizardBtn).toBeTruthy();
    fireEvent.click(wizardBtn!);

    const wizardBox = container.querySelector('[data-bb="mid-meso-wizard"]');
    expect(wizardBox).toBeTruthy();
    expect(wizardBox!.textContent).toContain('Мастер корректировки с недели 2');

    // «Новая травма» — кастомный EditorPopupSelect (кнопка-триггер + список в портале).
    const injuryBtn = screen.getByRole('button', { name: 'Новая травма' });
    expect(injuryBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(injuryBtn);
    expect(injuryBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('option', { name: 'Плечо (сустав)' }));
    expect(injuryBtn).toHaveTextContent('Плечо (сустав)');

    const applyBtn = wizardBox!.querySelector('[data-bb="mid-meso-apply-btn"]');
    expect(applyBtn).toBeTruthy();
    fireEvent.click(applyBtn!);

    expect(onMidMesoReplan).toHaveBeenCalledTimes(1);
    const callArg = onMidMesoReplan.mock.calls[0][0];
    expect(callArg.fromWeek).toBe(2);
    expect(callArg.newInjuries).toBeDefined();
    expect(callArg.newInjuries).toHaveLength(1);
    expect(callArg.newInjuries[0]).toMatchObject({
      muscle: 'shoulders',
      jointSyndrome: 'shoulder_impingement',
    });
    expect(callArg.newInjuries[0].from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('4. P1-7 (BbExSwapModal): normalizes "bands" -> "band", filters out injuredMuscles (shoulders -> delt_*), and resets showAllMuscle when reopened for a different exercise', () => {
    const dialogRef = React.createRef<HTMLDivElement>();
    const plan = { weeks: [] } as any;

    // 4a. Normalizes 'bands' equipment to match 'band' catalog items
    const tempBandEx = {
      id: 'chest_fly_band_test',
      name: 'Сведение рук с эспандером стоя',
      group: 'chest',
      type: 'isolation',
      equipment: 'band',
      difficulty: 'beginner',
      jointStress: 'low',
      fatigueCost: 2,
      targetMuscle: 'Грудь',
      order: 4,
      substitutionGroup: 'chest_iso',
      movementPattern: 'isolation_chest',
      canReplace: [],
      cannotReplace: [],
      technique: '',
    };
    (EXERCISE_CATALOG as any[]).push(tempBandEx);
    clearBBCatalogIndex();

    try {
      const { rerender } = render(
        React.createElement(BbExSwapModal, {
          builtPlan: plan,
          exSwapModal: { si: 0, ei: 0, muscle: 'chest', currentName: 'Жим штанги лёжа' },
          exSwapSearch: '',
          setExSwapSearch: noop as any,
          dialogRef,
          equipment: ['bands'],
          onReplace: noop,
          onClose: noop,
        }),
      );

      expect(document.body.textContent).toContain('Сведение рук с эспандером стоя');

      // 4b. Reopening for a strict-group exercise when showAllMuscle was toggled resets showAllMuscle back to false
      rerender(
        React.createElement(BbExSwapModal, {
          builtPlan: plan,
          exSwapModal: {
            si: 0,
            ei: 0,
            muscle: 'chest',
            currentName: 'Жим штанги на наклонной (30°)',
          },
          exSwapSearch: '',
          setExSwapSearch: noop as any,
          dialogRef,
          equipment: ['barbell', 'dumbbell'],
          onReplace: noop,
          onClose: noop,
        }),
      );
      const toggleBtn2 = document.body.querySelector('[data-bb="swap-toggle-all-muscle"]');
      expect(toggleBtn2).toBeTruthy();
      fireEvent.click(toggleBtn2!);
      expect(document.body.textContent).toContain('Показан весь безопасный пул мышцы');

      // Reopen for a different exercise slot -> showAllMuscle resets to false ("Однотипные движения")
      rerender(
        React.createElement(BbExSwapModal, {
          builtPlan: plan,
          exSwapModal: {
            si: 0,
            ei: 1,
            muscle: 'triceps',
            currentName: 'Французский жим лёжа',
          },
          exSwapSearch: '',
          setExSwapSearch: noop as any,
          dialogRef,
          equipment: ['barbell', 'dumbbell'],
          onReplace: noop,
          onClose: noop,
        }),
      );
      expect(document.body.textContent).toContain('Однотипные движения');
      expect(document.body.textContent).not.toContain('Показан весь безопасный пул мышцы');

      // 4c. Injured 'shoulders' filters out exercises targeting delt_* (except currentName)
      rerender(
        React.createElement(BbExSwapModal, {
          builtPlan: plan,
          exSwapModal: {
            si: 0,
            ei: 2,
            muscle: 'shoulders',
            currentName: 'Махи гантелями в стороны',
          },
          exSwapSearch: '',
          setExSwapSearch: noop as any,
          dialogRef,
          injuredMuscles: ['shoulders'],
          onReplace: noop,
          onClose: noop,
        }),
      );
      expect(document.body.textContent).toContain('Группа в активной травме');
      // Only currentName button should remain in the list (disabled)
      expect(document.body.textContent).not.toContain('Махи в стороны на блоке');
      expect(document.body.textContent).not.toContain('Армейский жим стоя');
    } finally {
      const idx = (EXERCISE_CATALOG as any[]).indexOf(tempBandEx);
      if (idx >= 0) (EXERCISE_CATALOG as any[]).splice(idx, 1);
      clearBBCatalogIndex();
    }
  });

  it('5. P1-10 (bb-plans-store.ts): saveBBPlanVariant + loadSavedBBPlans preserves new methodologies, intensityTechnique "auto", tempoProfile, mesoTemplate, maxSessionMinutes, rehabWeekStart, manualPedPhase, and customPattern', () => {
    clearAllBBPlans();
    const dummyPlan = { weeks: [{ week: 1, sessions: [] }], pattern: { name: 'Custom' } };
    const customPattern = {
      id: 'custom_user_4d',
      name: 'Мой кастом 4д',
      rotationDays: 7,
      sessionsPerRotation: 4,
      days: [{ tag: 'Push', label: 'Push', muscles: ['chest', 'shoulders', 'triceps'] }],
    };

    const methodologies = ['hit_heavy_duty', 'smh_lengthened', 'myo_rep_match'] as const;
    for (const methodology of methodologies) {
      saveBBPlanVariant(
        `План ${methodology}`,
        dummyPlan,
        {
          patternId: 'custom_user_4d',
          patternName: 'Мой кастом 4д',
          level: 'advanced',
          goal: 'mass',
          weeks: 6,
          volumeGoal: 'mav',
          peds: ['AAS'],
          weakPoints: ['chest'],
          focusGroup: 'chest',
          intensityTechnique: 'auto',
          loadStrategy: 'double_progression',
          autoDeload: true,
          deloadType: 'pump',
          planMode: 'generic_split',
          methodology,
          tempoProfile: 'controlled_eccentric',
          mesoTemplate: 'resensitization',
          maxSessionMinutes: 60,
          rehabWeekStart: 2,
          rehabMuscles: ['shoulders'],
          manualPedPhase: 'cruise',
          customPattern,
        },
        {
          totalSets: 64,
          avgRir: 2,
          sessionsPerWeek: 4,
          phases: ['accumulation'],
          qualityScore: 92,
          muscleCount: 10,
          mrvMult: 1.15,
        },
      );
    }

    const loaded = loadSavedBBPlans();
    expect(loaded).toHaveLength(3);
    expect(loaded.map((p) => p.params.methodology)).toEqual(['myo_rep_match', 'smh_lengthened', 'hit_heavy_duty']);

    for (const item of loaded) {
      expect(item.params.intensityTechnique).toBe('auto');
      expect(item.params.tempoProfile).toBe('controlled_eccentric');
      expect(item.params.mesoTemplate).toBe('resensitization');
      expect(item.params.maxSessionMinutes).toBe(60);
      expect(item.params.rehabWeekStart).toBe(2);
      expect(item.params.rehabMuscles).toEqual(['shoulders']);
      expect(item.params.manualPedPhase).toBe('cruise');
      expect(item.params.customPattern).toEqual(customPattern);
    }
  });

  it('6. P1-13 (Chip in training-ui.tsx): rendering Chip with CSS var or hex color never produces invalid CSS "var(--text, #fff)1f"', () => {
    const { container: c1 } = render(
      React.createElement(Chip, {
        label: 'Отдых: 90с',
        value: '90с',
        color: 'var(--text, #fff)',
      }),
    );
    const chipVarEl = c1.firstElementChild as HTMLElement;
    expect(chipVarEl).toBeTruthy();
    const rawStyle1 = chipVarEl.getAttribute('style') || '';
    expect(rawStyle1).not.toContain('var(--text, #fff)1f');
    expect(rawStyle1).not.toContain('var(--text, #fff)55');
    expect(rawStyle1).toContain('var(--input-bg');

    const { container: c2 } = render(
      React.createElement(Chip, {
        label: 'Отдых: 90с',
        value: '90с',
        color: '#94a3b8',
      }),
    );
    const chipHexEl = c2.firstElementChild as HTMLElement;
    expect(chipHexEl).toBeTruthy();
    const rawStyle2 = chipHexEl.getAttribute('style') || '';
    expect(rawStyle2).not.toContain('var(--text, #fff)1f');
  });

  it('7. P1-14 (PlanExportCard.tsx): outputs Russian methodology/phase names (HIT Heavy Duty, Ресенситизация), reads workSets[0].tempo & restSeconds, includes supersetWith & technique, and does not mutate qualityResult.muscles order', async () => {
    const copySpy = vi.spyOn(apkShare, 'copyOrShareText').mockResolvedValue('copied' as any);

    const bbPlan: any = {
      methodology: 'hit_heavy_duty',
      weeks: [
        {
          week: 1,
          phase: 'resensitization',
          deload: false,
          sessions: [
            {
              sessionTag: 'Upper A',
              exercises: [
                {
                  name: 'Жим штанги лёжа',
                  muscle: 'chest',
                  sets: 2,
                  rir: 1,
                  supersetWith: 'Тяга штанги в наклоне',
                  workSets: [
                    {
                      weight: 100,
                      reps: 8,
                      tempo: '4-1-1-1',
                      restSeconds: 180,
                      technique: 'rest_pause',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const { container } = render(
      React.createElement(PlanExportCard, {
        bbPlan,
        level: 'advanced',
        meta: { splitName: 'Upper/Lower HIT', weeks: 1 },
      }),
    );

    const copyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Копировать план'),
    );
    expect(copyBtn).toBeTruthy();
    await act(async () => {
      fireEvent.click(copyBtn!);
    });

    expect(copySpy).toHaveBeenCalledTimes(1);
    const exportedText = copySpy.mock.calls[0][0];

    const reportText = buildBBPlanReportText({
      ...bbPlan,
      pattern: { id: 'ul4', name: 'Upper/Lower HIT', sessionsPerRotation: 4, rotationDays: 7, days: [] },
    } as any);
    expect(reportText).toContain('HIT Heavy Duty');
    expect(reportText).toContain('Ресенситизация');

    expect(exportedText).toMatch(/HIT\s*\/?\s*Heavy Duty/);
    expect(exportedText).toContain('Ресенситизация');
    expect(exportedText).toContain('темп 4-1-1-1');
    expect(exportedText).toContain('отдых 180с');
    expect(exportedText).toContain('суперсет с Тяга штанги в наклоне');
    expect(exportedText).toContain('техника rest_pause');

    // Verify rendering PlanExportCard does NOT mutate qualityResult.muscles array order in-place
    const originalMuscles = [
      {
        muscle: 'biceps',
        weeklySets: 6,
        frequency: 2,
        mev: 6,
        mav: 12,
        mrv: 18,
        pctOfMav: 50,
        status: 'in_mav' as const,
        weakPoint: false,
      },
      {
        muscle: 'chest',
        weeklySets: 16,
        frequency: 2,
        mev: 8,
        mav: 16,
        mrv: 22,
        pctOfMav: 100,
        status: 'in_mav' as const,
        weakPoint: false,
      },
      {
        muscle: 'quads',
        weeklySets: 12,
        frequency: 2,
        mev: 8,
        mav: 14,
        mrv: 20,
        pctOfMav: 86,
        status: 'in_mav' as const,
        weakPoint: false,
      },
    ];
    const mockQualityResult: planQualityEngine.PlanQualityResult = {
      score: 90,
      grade: 'A',
      issues: [],
      muscles: originalMuscles,
      summary: ['OK'],
      recommendations: [],
      metadata: {
        totalExercises: 6,
        totalSets: 34,
        totalVolume: 272,
        avgSetsPerDay: 8.5,
        pushPullRatio: '1:1',
        hasDeload: true,
        weakPointCoverage: 100,
      },
    };
    vi.spyOn(planQualityEngine, 'validatePlanQuality').mockReturnValue(mockQualityResult);

    render(
      React.createElement(PlanExportCard, {
        manualResult: {
          splitName: 'Manual Test',
          days: [{ groups: ['chest'], exercises: [] }],
        } as any,
      }),
    );

    // Order of originalMuscles must remain ['biceps', 'chest', 'quads'] (not sorted to ['chest', 'quads', 'biceps'])
    expect(originalMuscles.map((m) => m.muscle)).toEqual(['biceps', 'chest', 'quads']);
  });
});
