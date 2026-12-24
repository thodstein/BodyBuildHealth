import { describe, expect, it } from 'vitest';
import { analyzeTechnicalFaults } from '../video-fault-detector';
import type { PoseMetrics, AnalyzedVideoFrame } from '../pose-engine';

const mkLm = (over: Record<number, { x: number; y: number }>) => {
  const arr = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  for (const [k, v] of Object.entries(over)) arr[Number(k)] = { ...v, visibility: 0.9 };
  return arr;
};

describe('video-fault-detector', () => {
  it('flags shallow squat depth and highlights hip/knee joints', () => {
    const deepFrame: AnalyzedVideoFrame = {
      t: 0.8,
      landmarks: mkLm({
        23: { x: 0.45, y: 0.55 },
        24: { x: 0.45, y: 0.55 },
        25: { x: 0.55, y: 0.68 },
        26: { x: 0.55, y: 0.68 },
      }),
      barNorm: { x: 0.5, y: 0.3 },
      barPx: { x: 180, y: 192 },
      kneeDeg: 118,
      hipDeg: 110,
      trunkDeg: 30,
      elbowDeg: null,
      ankleDeg: 75,
      velocityMs: 0,
      phase: 'bottom',
      activeSide: 'left',
    };
    const m: PoseMetrics = {
      elbowAvgDeg: null,
      gripRatio: null,
      barVelocity: 0.65,
      bridge: null,
      kneeMinDeg: 118,
      trunkMaxDeg: 30,
      barXLoopCm: 2.8,
      frames: [deepFrame],
      reps: [{ repIndex: 1, startT: 0, bottomT: 0.8, endT: 1.6, romCm: 48, meanConcentricMs: 0.55, peakConcentricMs: 0.65, velocityLossPct: null, stickingT: 1.1, stickingKneeDeg: 130, stickingElbowDeg: null, stickingPhase: null, xLoopCm: 2.8 }],
    };
    const sc = analyzeTechnicalFaults(m, 'squat');
    expect(sc.faults.some((f) => f.id === 'squat_shallow_depth')).toBe(true);
    expect(sc.score).toBeLessThan(85);
    const depthFault = sc.faults.find((f) => f.id === 'squat_shallow_depth')!;
    expect(depthFault.highlightJoints).toContain(25);
  });

  it('scores a clean deep squat as PRO with positive cues', () => {
    const deepFrame: AnalyzedVideoFrame = {
      t: 0.9,
      landmarks: mkLm({
        11: { x: 0.48, y: 0.32 },
        12: { x: 0.48, y: 0.32 },
        23: { x: 0.44, y: 0.72 },
        24: { x: 0.44, y: 0.72 },
        25: { x: 0.58, y: 0.68 },
        26: { x: 0.58, y: 0.68 },
      }),
      barNorm: { x: 0.5, y: 0.32 },
      barPx: { x: 180, y: 204 },
      kneeDeg: 86,
      hipDeg: 75,
      trunkDeg: 28,
      elbowDeg: null,
      ankleDeg: 70,
      velocityMs: 0,
      phase: 'bottom',
      activeSide: 'left',
    };
    const m: PoseMetrics = {
      elbowAvgDeg: null,
      gripRatio: null,
      barVelocity: 0.72,
      bridge: null,
      kneeMinDeg: 86,
      trunkMaxDeg: 32,
      barXLoopCm: 2.4,
      velocityLossPct: 8,
      frames: [deepFrame],
      reps: [
        { repIndex: 1, startT: 0, bottomT: 0.9, endT: 1.7, romCm: 62, meanConcentricMs: 0.58, peakConcentricMs: 0.72, velocityLossPct: 0, stickingT: 1.2, stickingKneeDeg: 112, stickingElbowDeg: null, stickingPhase: null, xLoopCm: 2.4 },
        { repIndex: 2, startT: 1.8, bottomT: 2.6, endT: 3.4, romCm: 61, meanConcentricMs: 0.53, peakConcentricMs: 0.66, velocityLossPct: 8, stickingT: 2.9, stickingKneeDeg: 114, stickingElbowDeg: null, stickingPhase: null, xLoopCm: 2.7 },
      ],
    };
    const sc = analyzeTechnicalFaults(m, 'squat');
    expect(sc.score).toBe(100);
    expect(sc.grade).toBe('PRO');
    expect(sc.faults).toEqual([]);
    expect(sc.positives.length).toBeGreaterThanOrEqual(2);
  });

  it('detects bench elbow flare and excessive bar loop', () => {
    const m: PoseMetrics = {
      elbowAvgDeg: 82,
      gripRatio: 1.5,
      barVelocity: 0.45,
      bridge: true,
      barXLoopCm: 12.5,
      frames: [],
      reps: [],
    };
    const sc = analyzeTechnicalFaults(m, 'bench');
    expect(sc.faults.some((f) => f.id === 'bench_elbow_flare')).toBe(true);
    expect(sc.faults.some((f) => f.id === 'bar_path_loop_crit')).toBe(true);
    expect(sc.grade).toBe('FIX');
  });

  it('detects bilateral bar tilt, squat knee valgus, short bench pause and WL incomplete extension', () => {
    const sq = analyzeTechnicalFaults(
      {
        elbowAvgDeg: null,
        gripRatio: null,
        barVelocity: 0.6,
        bridge: null,
        kneeMinDeg: 85,
        minKneeValgusRatio: 0.7,
        maxBarTiltDeg: 8.5,
        frames: [],
        reps: [],
      },
      'squat',
    );
    expect(sq.faults.some((f) => f.id === 'squat_knee_valgus')).toBe(true);
    expect(sq.faults.some((f) => f.id === 'bar_tilt_asymmetry')).toBe(true);

    const bn = analyzeTechnicalFaults(
      {
        elbowAvgDeg: 55,
        gripRatio: 1.45,
        barVelocity: 0.5,
        bridge: true,
        frames: [],
        reps: [
          {
            repIndex: 1,
            startT: 0,
            bottomT: 0.8,
            endT: 1.5,
            romCm: 42,
            meanConcentricMs: 0.5,
            peakConcentricMs: 0.65,
            velocityLossPct: null,
            stickingT: null,
            stickingKneeDeg: null,
            stickingElbowDeg: null,
            stickingPhase: null,
            xLoopCm: 3,
            eccentricSec: 0.7,
            pauseSec: 0.1,
            concentricSec: 0.7,
          },
        ],
      },
      'bench',
    );
    const pauseFault = bn.faults.find((f) => f.id === 'bench_short_pause');
    expect(pauseFault?.severity).toBe('info');
    expect(bn.score).toBe(100); // info fault carries zero score penalty

    const wl = analyzeTechnicalFaults(
      {
        elbowAvgDeg: null,
        gripRatio: null,
        barVelocity: 1.2,
        bridge: null,
        frames: Array.from({ length: 6 }, (_, i) => ({
          t: i * 0.1,
          landmarks: [],
          barNorm: null,
          barPx: null,
          kneeDeg: 130,
          hipDeg: 145,
          trunkDeg: 25,
          elbowDeg: 170,
          ankleDeg: 80,
          velocityMs: 1.1,
          phase: 'concentric' as const,
        })),
        reps: [],
      },
      'snatch' as any,
    );
    expect(wl.faults.some((f) => f.id === 'wl_incomplete_extension')).toBe(true);
  });
});
