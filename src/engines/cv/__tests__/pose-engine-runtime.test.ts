import { describe, expect, it } from 'vitest';
import {
  nextPoseTimestampMs,
  resetPoseLandmarkerForTest,
  recomputePoseMetricsFromFrames,
  smoothSeriesZeroPhase,
  trunkLeanDeg,
  jointAngleDeg,
  type AnalyzedVideoFrame,
  type PoseLandmark,
} from '../pose-engine';
import { fitVideoDimensions, buildSampleTimes } from '../video-frame-sampler';

function makeLandmarks(over: Record<number, Partial<PoseLandmark>>): PoseLandmark[] {
  const arr: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  for (const [k, v] of Object.entries(over)) {
    arr[Number(k)] = { x: 0.5, y: 0.5, visibility: 0.9, ...v };
  }
  return arr;
}

describe('pose-engine runtime & biomechanics', () => {
  it('nextPoseTimestampMs is strictly monotonically increasing even with backward inputs', () => {
    resetPoseLandmarkerForTest();
    const t1 = nextPoseTimestampMs(90000);
    const t2 = nextPoseTimestampMs(1);
    const t3 = nextPoseTimestampMs(t2);
    const t4 = nextPoseTimestampMs(t3 + 10.4);
    expect(t2).toBeGreaterThan(t1);
    expect(t3).toBeGreaterThan(t2);
    expect(t4).toBeGreaterThan(t3);
  });

  it('fitVideoDimensions preserves 9:16 portrait aspect ratio instead of squashing to 4:3', () => {
    const dim = fitVideoDimensions(1080, 1920, 640);
    expect(dim.height).toBe(640);
    expect(dim.width).toBe(360);
    const landscape = fitVideoDimensions(1920, 1080, 640);
    expect(landscape.width).toBe(640);
    expect(landscape.height).toBe(360);
  });

  it('buildSampleTimes handles short and long durations cleanly', () => {
    const short = buildSampleTimes(3, { maxFrames: 120 });
    expect(short.length).toBeGreaterThanOrEqual(30);
    expect(short[0]).toBeGreaterThan(0);
    expect(short[short.length - 1]).toBeLessThan(3);
    const long = buildSampleTimes(30, { maxFrames: 120 });
    expect(long.length).toBeLessThanOrEqual(120);
  });

  it('geometry helpers compute exact joint & trunk angles', () => {
    expect(jointAngleDeg({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90, 1);
    expect(trunkLeanDeg({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.6 })).toBeCloseTo(0, 1);
    expect(trunkLeanDeg({ x: 0.9, y: 0.2 }, { x: 0.5, y: 0.6 })).toBeCloseTo(45, 1);
  });

  it('smoothSeriesZeroPhase preserves peak location without phase lag', () => {
    const sig = [0, 1, 2, 4, 8, 4, 2, 1, 0];
    const sm = smoothSeriesZeroPhase(sig, 2);
    const maxIdx = sm.indexOf(Math.max(...sm));
    expect(maxIdx).toBe(4);
  });

  it('recomputePoseMetricsFromFrames segments squat rep, computes real m/s & max-min xLoop', () => {
    // 1.5s squat: start y=0.20 → bottom y=0.60 at t=0.75 → top y=0.20 at t=1.50
    const N = 21;
    const videoSize = { w: 360, h: 640 };
    const frames: AnalyzedVideoFrame[] = [];
    for (let i = 0; i < N; i++) {
      const t = (i / (N - 1)) * 1.5;
      const p = Math.sin((Math.PI * i) / (N - 1)); // 0 → 1 → 0
      const barY = 0.2 + 0.4 * p;
      const barX = 0.5 + 0.04 * Math.sin(2 * Math.PI * (i / (N - 1)));
      const kneeDeg = Math.round(170 - 85 * p);
      frames.push({
        t,
        landmarks: makeLandmarks({
          11: { x: barX, y: barY },
          23: { x: barX - 0.08, y: barY + 0.22 },
          25: { x: barX + 0.04, y: barY + 0.34 },
          27: { x: barX, y: 0.9 },
        }),
        barNorm: { x: barX, y: barY },
        barPx: { x: barX * videoSize.w, y: barY * videoSize.h },
        kneeDeg,
        hipDeg: kneeDeg,
        trunkDeg: Math.round(10 + 25 * p),
        elbowDeg: null,
        ankleDeg: 75,
        velocityMs: null,
        phase: 'idle',
        activeSide: 'left',
      });
    }
    const m = recomputePoseMetricsFromFrames(frames, 'squat', videoSize, {
      calibrationCmPerPx: 0.25, // 640px * 0.25 = 160 cm height frame; ROM = 0.4 * 640 * 0.25 = 64 cm
    });
    expect(m.calibrationSource).toBe('plate_45cm');
    expect(m.romCm).toBeGreaterThan(50);
    expect(m.barVelocity).not.toBeNull();
    expect(m.barVelocity!).toBeGreaterThan(0.5);
    expect(m.reps?.length).toBeGreaterThanOrEqual(1);
    // xLoop = max-min (~0.08 * 360 * 0.25 ≈ 7.2 cm), NOT summed jitter
    expect(m.barXLoopCm).toBeGreaterThan(3);
    expect(m.barXLoopCm).toBeLessThan(10);
    expect(m.kneeMinDeg).toBeLessThan(95);
    expect(m.elbowAvgDeg).toBeNull();
  });
});
