import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import { applyBridgePayloadDispatch, type BridgeCtx } from '../planner-bridge-handlers';
import { saveTextFileApk } from '../../../../core/apk-share';
import { annualBlockCtxToPrepPatch, applyManualSupersetTo } from '../bb-auto-constructor-shared';
import { buildPlanValidationView } from '../bb-plan-validation-view';
import { getLastBBPlansStoreError, saveBBPlanVariant } from '../bb-plans-store';
import { buildBBPlan } from '../../../../engines/bb/bb-builder.engine';

describe('BB-Auto critical audit 2026-12 (UI, controller, store, bridge regressions)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('priHandler averages per-muscle weekly sets across multi-week BB plans instead of summing all weeks', () => {
    const prog = createBlank('bb');
    prog.bb!.weeks = Array.from({ length: 4 }, (_, wi) => ({
      week: wi + 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `s-${wi}`,
          name: 'Push',
          focus: 'chest',
          blocks: [
            {
              id: `b-${wi}`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: Array.from({ length: 10 }, () => ({ reps: 10, rir: 2, weight: 80, restSec: 90 })),
            },
          ],
        },
      ],
    })) as any;

    const update = vi.fn();
    const ctx: BridgeCtx = {
      program: prog,
      dir: 'bb',
      update,
      onChange: vi.fn(),
      showToast: vi.fn(),
      tprofile: {} as BridgeCtx['tprofile'],
    };

    applyBridgePayloadDispatch({ kind: 'pri', label: 'test', data: { volumeSets: 10 }, ts: 1 }, ctx);
    expect(update).toHaveBeenCalledTimes(1);
    const updatedWeeks = update.mock.calls[0][0].bb.weeks;
    expect(updatedWeeks[0].sessions[0].blocks[0].sets).toHaveLength(10);
  });

  it('apk-share: omits UTF-8 BOM for .ics and .json exports while keeping BOM on .csv', async () => {
    const capturedPayloads: string[] = [];
    const OrigBlob = globalThis.Blob;
    globalThis.Blob = class MockBlob extends OrigBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        capturedPayloads.push((parts || []).map((p) => String(p)).join(''));
      }
    } as any;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
    try {
      await saveTextFileApk('prep.ics', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR', 'text/calendar;charset=utf-8');
      await saveTextFileApk('plan.json', '{"a":1}', 'application/json;charset=utf-8');
      await saveTextFileApk('log.csv', 'col1;col2\r\n1;2', 'text/csv;charset=utf-8');

      const [icsText, jsonText, csvText] = capturedPayloads;
      expect(icsText.charCodeAt(0)).not.toBe(0xfeff);
      expect(jsonText.charCodeAt(0)).not.toBe(0xfeff);
      expect(JSON.parse(jsonText)).toEqual({ a: 1 });
      expect(csvText.charCodeAt(0)).toBe(0xfeff);
    } finally {
      globalThis.Blob = OrigBlob;
      clickSpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('annualBlockCtxToPrepPatch emits canonical CarbLoadStrategy values', () => {
    const p1 = annualBlockCtxToPrepPatch({ peakWeek: true, weeks: 10, peakConfig: { carbLoadStrategy: 'front' } });
    const p2 = annualBlockCtxToPrepPatch({ peakWeek: true, weeks: 10, peakConfig: { carbLoadStrategy: 'back' } });
    const p3 = annualBlockCtxToPrepPatch({ peakWeek: true, weeks: 10, peakConfig: { carbLoadStrategy: 'undulating' } });
    expect(p1?.prepCarbMode).toBe('front');
    expect(p2?.prepCarbMode).toBe('back');
    expect(p3?.prepCarbMode).toBe('undulating');
  });

  it('applyManualSupersetTo zeroes rest only on slot 0 and keeps partner rest on slot 1', () => {
    const ses: Array<{
      name: string;
      muscle: string;
      restSeconds: number;
      workSets: { reps: number; weight: number; restSeconds: number }[];
      supersetSlot?: number;
    }> = [
      { name: 'Жим штанги лёжа', muscle: 'chest', restSeconds: 120, workSets: [{ reps: 8, weight: 80, restSeconds: 120 }] },
      { name: 'Тяга штанги в наклоне', muscle: 'back', restSeconds: 120, workSets: [{ reps: 8, weight: 80, restSeconds: 120 }] },
    ];
    expect(applyManualSupersetTo(ses, 0, 'антагонист')).toBe(true);
    expect(ses[0].supersetSlot).toBe(0);
    expect(ses[0].restSeconds).toBe(0);
    expect(ses[1].supersetSlot).toBe(1);
    expect(ses[1].restSeconds).toBe(120);
    expect(ses[1].workSets[0].restSeconds).toBe(120);
  });

  it('buildPlanValidationView deduplicates identical issues accurately across errors and warnings', () => {
    const plan = buildBBPlan({
      patternId: 'upper_lower_4',
      weeks: 4,
      level: 'intermediate',
      goal: 'mass',
      equipment: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'],
      workMax: { chest: 100, back: 100, quads: 120, hamstrings: 90, shoulders: 60 },
      excludedExercises: [],
    });
    // Force two repeated identical errors (invalid weight/reps on multiple weeks) to verify deduplicated count > 1
    for (let wi = 0; wi < 2; wi++) {
      const ex = plan.weeks[wi].sessions[0].exercises[0];
      ex.workSets[0].reps = 0;
    }
    const view = buildPlanValidationView(plan);
    const invalidErr = view.errors.find((e) => e.code === 'invalid_work_set');
    expect(invalidErr).toBeDefined();
    expect(invalidErr!.count).toBeGreaterThanOrEqual(2);
  });

  it('bb-plans-store generates unique IDs on same-ms saves and rolls back returned list on unrecoverable QuotaExceededError', () => {
    const dummyPlan = { weeks: [{ week: 1, sessions: [{ exercises: [{ name: 'Жим', sets: 3 }] }] }] };
    const params: any = {
      level: 'intermediate',
      goal: 'mass',
      trainingFocus: 'hypertrophy',
      daysPerWeek: 4,
      weeks: 4,
      volumeGoal: 'mav',
      loadStrategy: 'double_progression',
      deloadType: 'pump',
      intensityTechnique: 'none',
      methodology: 'compound_first',
      equipment: ['barbell'],
      peds: [],
      planMode: 'generic_split',
    };
    const metrics: any = { totalSetsPerWeek: 20, sessionsPerWeek: 4 };
    const r1 = saveBBPlanVariant('Plan A', dummyPlan, params, metrics);
    const r2 = saveBBPlanVariant('Plan B', dummyPlan, params, metrics);
    expect(r2).toHaveLength(2);
    expect(r1[0].id).not.toBe(r2[0].id);

    const throwQuota = () => {
      const err: any = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      err.code = 22;
      throw err;
    };
    const spyOwn = vi.spyOn(localStorage, 'setItem').mockImplementation(throwQuota);
    try {
      const r3 = saveBBPlanVariant('Plan Unsaved', dummyPlan, params, metrics);
      expect(getLastBBPlansStoreError()).toContain('QuotaExceededError');
      expect(r3.some((p) => p.name === 'Plan Unsaved')).toBe(false);
    } finally {
      spyOwn.mockRestore();
    }
  });
});
