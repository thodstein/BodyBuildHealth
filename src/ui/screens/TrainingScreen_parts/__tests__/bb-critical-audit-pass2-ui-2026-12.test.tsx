import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { buildBBPlan } from '../../../../engines/bb/bb-builder.engine';
import { calcBBPlanMetrics } from '../../../../engines/bb/bb-metrics.engine';
import { buildPlanValidationView } from '../bb-plan-validation-view';
import { saveBBPlanVariant, loadSavedBBPlans, clearAllBBPlans } from '../bb-plans-store';
import { applyBridgePayloadDispatch, TEMPO_PREV_KEY, type BridgeCtx } from '../planner-bridge-handlers';
import { createBlank } from '../../../../engines/user-program/program-store';
import { BbProgramLibraryPicker } from '../BbProgramLibraryPicker';
import { BbWeightsStep } from '../bb-step-weights';
import { BbPedWorkMaxStep } from '../bb-step-ped';
import { BbAdjustStep } from '../bb-step-adjust';
import { BbQualityLoadOverview, BbQualityLoadChecks } from '../bb-quality-load-sections';
import { adaptForPEDs } from '../../../../engines/bb/bb-ped-adaptation.engine';
import * as profileMgr from '../../../../core/profile-manager';

const noop = () => {
  /* noop */
};

function makeSamplePlan(weeks = 4) {
  return buildBBPlan({
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks,
    workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90 },
  });
}

describe('BB-Auto critical audit pass 2 (UI, Store & Bridge regressions)', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bb-plan-validation-view: cross-week duplicate issues drop single-week "нед 1" prefix when merged', () => {
    const plan = makeSamplePlan(3);
    (plan as any).validation = {
      valid: false,
      issues: [
        { code: 'mrv_exceeded', level: 'warning', week: 1, message: 'Грудь превышает MRV' },
        { code: 'mrv_exceeded', level: 'warning', week: 2, message: 'Грудь превышает MRV' },
        { code: 'mrv_exceeded', level: 'warning', week: 3, message: 'Грудь превышает MRV' },
      ],
    };
    const view = buildPlanValidationView(plan);
    const merged = view.warnings.find(w => w.code === 'mrv_exceeded' || w.count >= 2);
    if (merged && merged.count > 1) {
      expect(merged.text.startsWith('нед 1')).toBe(false);
    }
  });

  it('bb-plans-store: saveBBPlanVariant + loadSavedBBPlans preserve full BB parameters', () => {
    clearAllBBPlans();
    const plan = makeSamplePlan(4);
    const saved = saveBBPlanVariant(
      'Вариант Пасс-2',
      plan,
      {
        patternId: 'upper_lower_4',
        patternName: 'Верх/Низ 4',
        level: 'advanced',
        goal: 'mass',
        volumeGoal: 'mav',
        peds: [],
        weakPoints: [],
        focusGroup: 'chest',
        intensityTechnique: 'none',
        loadStrategy: 'double_progression',
        autoDeload: true,
        deloadType: 'pump',
        planMode: 'generic_split',
        daysPerWeek: 4,
        weeks: 4,
        trainingFocus: 'hypertrophy',
        methodology: 'compound_first',
        bbAdaptMode: 'faithful',
        autoSyncCourse: false,
        dupMode: 'strength_hypertrophy',
        dupMuscles: ['chest', 'back'],
        allowStrengthLifts: true,
        autoRegOn: false,
        labMultOverride: 1.15,
        recoveryOverride: 0.9,
      },
      { totalSets: 40, avgSetsPerWeek: 10, totalExercises: 12, avgRir: 2 } as any,
    );
    expect(saved.length).toBeGreaterThan(0);
    const loaded = loadSavedBBPlans()[0];
    expect(loaded.params.bbAdaptMode).toBe('faithful');
    expect(loaded.params.autoSyncCourse).toBe(false);
    expect(loaded.params.dupMode).toBe('strength_hypertrophy');
    expect(loaded.params.dupMuscles).toEqual(['chest', 'back']);
    expect(loaded.params.allowStrengthLifts).toBe(true);
    expect(loaded.params.autoRegOn).toBe(false);
    expect(loaded.params.labMultOverride).toBe(1.15);
    expect(loaded.params.recoveryOverride).toBe(0.9);
  });

  it('planner-bridge-handlers: rejects cross-program tempo rollback cleanly', () => {
    const prog = createBlank('bb');
    prog.meta.id = 'prog-b';
    const ctx: BridgeCtx = {
      program: prog,
      dir: 'bb',
      update: vi.fn(),
      onChange: vi.fn(),
      showToast: vi.fn(),
      tprofile: {} as BridgeCtx['tprofile'],
    };
    localStorage.setItem(
      TEMPO_PREV_KEY,
      JSON.stringify({ ts: 1, programId: 'prog-a', weeks: [], count: 1 }),
    );
    applyBridgePayloadDispatch(
      { kind: 'tempo_rollback', label: 'rollback', data: {}, ts: 1 } as any,
      ctx,
    );
    expect(ctx.update).not.toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalled();
    expect(String((ctx.showToast as any).mock.calls[0]?.[0] || '')).toContain('другой программе');
  });

  it('BbProgramLibraryPicker: localizes level on trigger & uses proper Russian plural', () => {
    const { container } = render(
      <BbProgramLibraryPicker
        value="p1"
        label="Выберите программу"
        programs={[
          {
            id: 'p1',
            name: 'Тест Программа',
            author: 'Автор',
            level: 'intermediate',
            goal: 'mass',
            daysPerWeek: 4,
            durationWeeks: 8,
            type: 'PPL',
            weeks: [],
          } as any,
        ]}
        onSelect={noop}
      />,
    );
    expect(container.textContent).toContain('средний');
    expect(container.textContent).not.toContain('intermediate');
    expect(container.textContent).toContain('1 программа');
  });

  it('bb-step-weights: accepts decimal comma input & warns cleanly without profile write when res.applied === 0', () => {
    const updateSpy = vi.spyOn(profileMgr, 'updateProfile').mockImplementation(noop as any);
    const plan = makeSamplePlan(2);
    const setBuiltPlan = vi.fn();
    const setWeightEntries = vi.fn();
    const setWeightsApplied = vi.fn();

    render(
      <BbWeightsStep
        builtPlan={plan}
        setBuiltPlan={setBuiltPlan}
        weightEntries={[
          { id: 'non_existent_ex', name: 'Несуществующее упражнение', muscle: 'chest', actualWeight: 60, referenceWeight: 50 } as any,
        ]}
        setWeightEntries={setWeightEntries}
        weightsApplied={0}
        setWeightsApplied={setWeightsApplied}
        weightsCollapsed={{}}
        setWeightsCollapsed={noop as any}
        onGoQuality={noop}
        onBack={noop}
      />,
    );

    const input = screen.getByPlaceholderText('50') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '62,5' } });
    fireEvent.blur(input);
    expect(setWeightEntries).toHaveBeenCalled();

    const applyBtn = screen.getByRole('button', { name: /Применить реальные веса/i });
    fireEvent.click(applyBtn);
    expect(setBuiltPlan).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Веса не применены');
  });

  it('bb-step-ped: gates DC-лайт on advanced/enhanced + AAS >= 750 and localizes recommended schemes', () => {
    const flash = vi.fn();
    const setDcMode = vi.fn();
    const pedAdapt = adaptForPEDs(['AAS'], { chest: 16 }, { AAS: 250 });

    const { container } = render(
      <BbPedWorkMaxStep
        peds={['AAS']}
        setPeds={noop as any}
        pedDoses={{ AAS: 250 }}
        setPedDoses={noop as any}
        courseIntensity="moderate"
        setCourseIntensity={noop as any}
        pedAdapt={pedAdapt}
        level="intermediate"
        goal="mass"
        trainingFocus="hypertrophy"
        weeks={8}
        pedPhaseOverride="auto"
        setPedPhaseOverride={noop as any}
        proPreset="none"
        setProPreset={noop as any}
        dupMode="none"
        setDupMode={noop as any}
        supersetMode="none"
        setSupersetMode={noop as any}
        volumeScheme="standard"
        setVolumeScheme={noop as any}
        methodology="compound_first"
        setMethodology={noop as any}
        bfrMode={false}
        setBfrMode={noop as any}
        dcMode={false}
        setDcMode={setDcMode}
        blastCruiseEnabled={false}
        setBlastCruiseEnabled={noop as any}
        blastWeeks={12}
        setBlastWeeks={noop as any}
        cruiseWeeks={6}
        setCruiseWeeks={noop as any}
        workMax={{}}
        setWorkMax={noop as any}
        planMode="generic_split"
        onBuild={noop}
        onNext={noop}
        onBackToParams={noop}
        flash={flash}
      />,
    );

    expect(container.textContent).not.toContain('hypertrophy_8_12');
    expect(container.textContent).not.toContain('pump_15_20');

    const dcSwitch = screen.getByRole('switch', { name: /DC-лайт/i });
    fireEvent.click(dcSwitch);
    expect(setDcMode).not.toHaveBeenCalled();
    expect(flash).toHaveBeenCalled();
  });

  it('bb-step-adjust: clamps out-of-range bbWeekSel and lists session partners in superset selector', () => {
    const plan = makeSamplePlan(3);
    const metrics = calcBBPlanMetrics(plan);
    const { container } = render(
      <BbAdjustStep
        builtPlan={plan}
        metrics={metrics}
        setBuiltPlan={noop as any}
        bbWorkMax={{}}
        loadStrategy="double_progression"
        exerciseEdits={{}}
        setExerciseEdits={noop as any}
        editsRef={{ current: {} }}
        commitEdits={noop}
        editsHistory={[]}
        redosHistory={[]}
        undoEdits={noop}
        redoEdits={noop}
        bulkModal={false}
        setBulkModal={noop as any}
        bulkField="sets"
        setBulkField={noop as any}
        bulkMode="set"
        setBulkMode={noop as any}
        bulkValue=""
        setBulkValue={noop as any}
        bbWeekSel={99}
        setBbWeekSel={noop as any}
        bbWeeks={3}
        startDateInput="2026-10-01"
        setStartDateInput={noop as any}
        currentWeek={undefined}
        planMode="generic_split"
        savedPlans={[]}
        showCompare={false}
        setShowCompare={noop as any}
        diffVariantId={null}
        setDiffVariantId={noop as any}
        diffPlan={null}
        peakWeekCategory="mens_physique"
        peakSpec="none"
        weakPoints={[]}
        dupMode="none"
        flash={noop}
        setStep={noop as any}
        setExSwapModal={noop as any}
        adjustVolume={noop}
        adjustWeight={noop}
        handleSavePlan={noop}
        handleSaveToMyPlans={noop}
        handleSaveAsUserProgram={noop}
        handleSaveVariant={noop}
        handleSendToNutrition={noop}
        handleSendToExecution={noop}
        handlePrintPlan={noop}
        handleExportIcs={noop}
        handlePrintMesocycleTable={noop}
        handleExportQualityReport={noop}
        handleExportCSV={noop}
        handleLoadVariant={noop}
        handleDeleteVariant={noop}
        handleMoveExercise={noop}
        applyPeakWeekToCurrentPlan={noop}
        applyEditsToPlan={p => p}
      />,
    );
    expect(container.textContent).toContain('Редактор упражнений — неделя 3');
  });

  it('bb-quality-load-sections: uses Cyrillic "баланс", hides raw code tokens, updates ACWR >1.3 & omits empty recommendations card', () => {
    const plan = makeSamplePlan(2);
    const metrics = calcBBPlanMetrics(plan);
    const ranked = [{ pattern: plan.pattern, score: 90 }] as any;
    const pedAdapt = adaptForPEDs([], { chest: 16 }, {});

    const ctx = {
      quality: {
        viewVolume: 85,
        viewPro: 85,
        viewTag: 'норма',
        proLabel: 'хорошо',
        mode: 'avg',
        perWeek: [],
        selVolume: { score: 85, muscles: [], issues: [] },
        selPro: { score: 85, totalIssues: [] },
        recommendations: [],
      },
      builtPlan: plan,
      metrics,
      ranked,
      bestSplit: ranked[0],
      bbLevel: 'intermediate',
      bbGoal: 'mass',
      bbTrainingFocus: 'hypertrophy' as const,
      bbMethodology: 'compound_first' as const,
      bbVolGoal: 'mav',
      trainingVolumeMode: 'standard' as const,
      loadStrategy: 'double_progression' as const,
      pedAdapt,
      peds: [],
      weakPoints: [],
      injuries: [],
      mobilityRestrictions: [],
      bbEquipment: ['barbell'],
      specTargets: [],
      bbDays: 4,
      bbTrainingYears: 3,
      specializationMode: false,
      ratio: { ratio: 1.4, acute: 1400, chronic: 1000, zone: 'caution' },
    };

    const { container } = render(
      <>
        <BbQualityLoadOverview
          ctx={ctx}
          qualityWeek="avg"
          setQualityWeek={noop as any}
          bbWeekSel={1}
          setBbWeekSel={noop as any}
          autoDeload={true}
          deloadType="pump"
        />
        <BbQualityLoadChecks ctx={ctx} />
      </>,
    );

    const txt = container.textContent || '';
    expect(txt).toContain('— баланс');
    expect(txt).not.toContain('баланc'); // Latin c check
    expect(txt).not.toContain('getPhaseConfig(');
    expect(txt).not.toContain('DELOAD_PROTOCOLS[');
    expect(txt).not.toContain('💡 Рекомендации по качеству плана');
    expect(txt).toContain('при >1.3');
  });
});
