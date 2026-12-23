/**
 * pl-pro-autoreg.test.ts — Wave 4 PL-Auto PRO features tests:
 * PlExecutionProBar helpers, PlPreBuildPreviewBar Prilepin & DOTS,
 * sex/Masters/equipped cycle ranking, and intel-signals PL meet countdown.
 */
import { describe, it, expect } from 'vitest';
import {
  estimateE1rmToday,
  computeBackOffWeight,
  computeRpeDriftAdvisory,
} from '../../../ui/screens/TrainingScreen_parts/PlExecutionProBar';
import {
  calcTemplatePrilepinPreview,
  estimateDots,
} from '../../../ui/screens/SRCBBScreen_parts/PlPreBuildPreviewBar';
import { rankCycles } from '../lms-selector.engine';
import { buildIntelDailyBrief, type IntelSignalsSnapshot } from '../../pro/intel-signals.engine';
import { CYCLE_01 } from '../../../data/lms-cycles/cycle-01';

describe('PlExecutionProBar helpers', () => {
  it('estimateE1rmToday: 100×5 @ RIR 2 (eff 7 reps) rounds to 2.5 kg plates', () => {
    const e1rm = estimateE1rmToday(100, 5, 2);
    expect(e1rm).toBeGreaterThan(120);
    expect(e1rm % 2.5).toBe(0);
  });

  it('estimateE1rmToday returns 0 on invalid input', () => {
    expect(estimateE1rmToday(0, 5, 0)).toBe(0);
    expect(estimateE1rmToday(100, 0, 0)).toBe(0);
  });

  it('computeBackOffWeight rounds to 2.5 kg plate step', () => {
    const w = computeBackOffWeight(160, 0.15);
    expect(w).toBe(135);
    expect(w % 2.5).toBe(0);
  });

  it('computeRpeDriftAdvisory detects caution (+1 RIR) and deload (+2 RIR)', () => {
    expect(computeRpeDriftAdvisory(1, 3)?.level).toBe('deload');
    expect(computeRpeDriftAdvisory(2, 3)?.level).toBe('caution');
    expect(computeRpeDriftAdvisory(3, 3)?.level).toBe('ok');
    expect(computeRpeDriftAdvisory(undefined, 3)).toBeNull();
  });
});

describe('PlPreBuildPreviewBar Prilepin & DOTS', () => {
  it('computes non-zero weekly tonnage and zone set counts', () => {
    const stats = calcTemplatePrilepinPreview(CYCLE_01, 160, 110, 200);
    expect(stats.totalSets).toBeGreaterThan(0);
    expect(stats.weeklyTonnageKg).toBeGreaterThan(0);
    expect(stats.lt70 + stats.z70_80 + stats.z80_90 + stats.gt90).toBe(stats.totalSets);
  });

  it('estimateDots returns realistic competitive scores for male & female', () => {
    const maleDots = estimateDots(600, 90, 'male');
    const femaleDots = estimateDots(400, 63, 'female');
    expect(maleDots).toBeGreaterThan(340);
    expect(maleDots).toBeLessThan(460);
    expect(femaleDots).toBeGreaterThan(360);
    expect(femaleDots).toBeLessThan(520);
  });
});

describe('lms-selector sex / Masters / equipped ranking', () => {
  it('gives female bonus to cycle-pl-f-base-12 and mentions Masters/equipped guidance', () => {
    const ranked = rankCycles({
      goal: 'strength',
      level: 'II-KMS',
      bodyWeight: 60,
      daysPerWeek: 3,
      direction: 'powerlifting',
      sex: 'female',
      age: 45,
      gear: 'equipped',
    });
    const femaleCycle = ranked.find((r) => /pl-f-/i.test(r.cycle.meta.id));
    if (femaleCycle) {
      expect(femaleCycle.rationale.some((s) => /женщин/i.test(s))).toBe(true);
    }
    expect(ranked[0].rationale.some((s) => /Masters/i.test(s) || /Экипировка/i.test(s))).toBe(true);
  });
});

describe('intel-signals PL meet countdown', () => {
  it('surfaces pl-meet-countdown signal when plMeetWeeksLeft is present', () => {
    const signals: IntelSignalsSnapshot = {
      acwrRatio: 1.0,
      acwrZone: 'optimal',
      readinessRecovery: 82,
      strengthTotalKg: 520,
      strengthDots: 360,
      jointPainMax: null,
      jointPhase: null,
      jointName: null,
      qualityScore: 80,
      volumeSets: null,
      volumeTonnageKg: null,
      tempoLabel: null,
      periodMode: null,
      metabolicKcal: null,
      metabolicWaterMl: null,
      bbWeakCount: null,
      armWeakCount: null,
      armliftActiveCount: null,
      wlWeakCount: null,
      smWeakCount: null,
      labSelectedCount: null,
      mixSavedCount: null,
      plMeetWeeksLeft: 2,
    };
    const brief = buildIntelDailyBrief(signals);
    expect(brief.some((b) => b.id === 'pl-meet-countdown' && b.division === 'pl')).toBe(true);
  });
});
