import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  collectIntelSignals,
  readHubBadgeMap,
  buildIntelDailyBrief,
  buildAthleteProReportText,
  buildAthleteProReportHtml,
  setPendingPlateWeight,
  consumePendingPlateWeight,
} from '../intel-signals.engine';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('intel-signals.engine', () => {
  it('reads real persisted snapshots into badges across hubs', () => {
    localStorage.setItem(
      'he_strength_hub_snapshot_v1',
      JSON.stringify({ sex: 'male', bw: 90, squat: 180, bench: 120, dead: 200, ohp: 75 }),
    );
    localStorage.setItem('he_joint_master_snap_v1', JSON.stringify({ joint: 'shoulder', pain: 6, phase: 'subacute' }));
    localStorage.setItem('he_quality_history_v1', JSON.stringify([{ score: 58 }]));
    localStorage.setItem('he_volume_hub_rows_v1', JSON.stringify([{ weight: 100, reps: 5, sets: 4 }]));
    localStorage.setItem(
      'he_tempo_hub_v1',
      JSON.stringify({ customTempo: { eccentric: 2, bottomPause: 0, concentric: 1, topPause: 0 }, explosive: true }),
    );
    localStorage.setItem('he_period_hub_mode_v1', 'taper');
    localStorage.setItem('he_metabolic_snapshot_v6', JSON.stringify({ targetKcal: 2650, waterMl: 3200 }));
    localStorage.setItem('he_bb_last_weak_heads', JSON.stringify(['upper_chest', 'rear_delt']));

    const sig = collectIntelSignals(62);
    expect(sig.strengthTotalKg).toBe(500);
    expect(sig.strengthDots).toBeGreaterThan(200);
    expect(sig.jointPainMax).toBe(6);
    expect(sig.jointName).toBe('плечо');
    expect(sig.qualityScore).toBe(58);
    expect(sig.volumeSets).toBe(4);
    expect(sig.volumeTonnageKg).toBe(2000);
    expect(sig.tempoLabel).toBe('2-0-X-0');
    expect(sig.periodMode).toBe('Тапер');
    expect(sig.metabolicKcal).toBe(2650);
    expect(sig.bbWeakCount).toBe(2);

    const badges = readHubBadgeMap(sig);
    expect(badges.strength_analysis?.text).toContain('500 кг');
    expect(badges.joints_ortho?.text).toContain('боль 6/10');
    expect(badges.quality_hub?.text).toBe('58/100');
    expect(badges.volume_hub?.text).toContain('4 сета');
    expect(badges.tempo_hub?.text).toBe('2-0-X-0');
    expect(badges.periodization_taper_hub?.text).toBe('Тапер');
    expect(badges.metabolic_hub?.text).toContain('2650 ккал');
    expect(badges.bb_diagnostics_hub?.text).toContain('2 слабые');
  });

  it('builds prioritized Smart Daily Brief signals (max 3)', () => {
    const brief = buildIntelDailyBrief({
      acwrRatio: 1.55,
      acwrZone: 'dangerous',
      readinessRecovery: 48,
      strengthTotalKg: null,
      strengthDots: null,
      jointPainMax: 7,
      jointPhase: 'acute',
      jointName: 'колено',
      qualityScore: 52,
      volumeSets: 18,
      volumeTonnageKg: 10000,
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
    });
    expect(brief).toHaveLength(3);
    expect(brief[0].id).toBe('joint-alert');
    expect(brief[1].id).toBe('acwr-high');
    expect(brief[2].id).toBe('quality-low');
  });

  it('passes pending plate weight once and escapes HTML in report', () => {
    setPendingPlateWeight(112.5);
    expect(consumePendingPlateWeight()).toBe(112.5);
    expect(consumePendingPlateWeight()).toBeNull();

    const sig = collectIntelSignals(80);
    sig.jointName = '<script>alert(1)</script>';
    sig.jointPainMax = 4;
    const text = buildAthleteProReportText(sig);
    expect(text).toContain('ОТЧЁТ АТЛЕТА PRO');
    const html = buildAthleteProReportHtml(sig);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('reads real JointMasterCard phasePain map when pain number is absent', () => {
    localStorage.setItem(
      'he_joint_master_snap_v1',
      JSON.stringify({ joint: 'bench', phasePain: { shoulder: 'normal', elbow: 'acute' } }),
    );
    const sig = collectIntelSignals(75);
    expect(sig.jointPhase).toBe('acute');
    expect(sig.jointName).toBe('локоть');
    const badges = readHubBadgeMap(sig);
    expect(badges.joints_ortho?.text).toBe('Острая фаза');
    const brief = buildIntelDailyBrief(sig);
    expect(brief[0]?.id).toBe('joint-alert');
    expect(brief[0]?.severity).toBe('critical');
  });
});
