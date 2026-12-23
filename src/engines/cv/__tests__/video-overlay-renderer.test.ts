import { describe, expect, it } from 'vitest';
import {
  computeContainRect,
  findFrameAtTime,
  velocityColor,
  POSE_CONNECTIONS,
} from '../video-overlay-renderer';
import type { AnalyzedVideoFrame } from '../pose-engine';

describe('video-overlay-renderer', () => {
  it('computeContainRect fits portrait 9:16 inside landscape canvas with pillarbox', () => {
    const r = computeContainRect(1000, 500, 1080, 1920);
    expect(r.h).toBeCloseTo(500, 1);
    expect(r.w).toBeCloseTo(281.25, 1);
    expect(r.x).toBeCloseTo((1000 - 281.25) / 2, 1);
    expect(r.y).toBe(0);
  });

  it('computeContainRect fits landscape 16:9 inside portrait canvas with letterbox', () => {
    const r = computeContainRect(360, 640, 1920, 1080);
    expect(r.w).toBeCloseTo(360, 1);
    expect(r.h).toBeCloseTo(202.5, 1);
    expect(r.x).toBe(0);
    expect(r.y).toBeCloseTo((640 - 202.5) / 2, 1);
  });

  it('findFrameAtTime returns nearest frame via binary search', () => {
    const frames: AnalyzedVideoFrame[] = [0, 0.5, 1.0, 1.5].map((t) => ({
      t,
      landmarks: [],
      barNorm: null,
      barPx: null,
      kneeDeg: null,
      hipDeg: null,
      trunkDeg: null,
      elbowDeg: null,
      ankleDeg: null,
      velocityMs: null,
      phase: 'idle',
    }));
    expect(findFrameAtTime(frames, 0.42)?.t).toBe(0.5);
    expect(findFrameAtTime(frames, 1.1)?.t).toBe(1.0);
    expect(findFrameAtTime(frames, 99)?.t).toBe(1.5);
    expect(findFrameAtTime([], 0.5)).toBeNull();
  });

  it('velocityColor separates eccentric, fast, mid and slow concentric segments', () => {
    expect(velocityColor(0.9, 1.0)).toBe('#22c55e');
    expect(velocityColor(0.5, 1.0)).toBe('#f59e0b');
    expect(velocityColor(0.2, 1.0)).toBe('#ef4444');
    expect(velocityColor(-0.4, 1.0)).toContain('148, 163, 184');
  });

  it('POSE_CONNECTIONS covers valid BlazePose indices 0..32', () => {
    expect(POSE_CONNECTIONS.length).toBeGreaterThanOrEqual(16);
    for (const [a, b] of POSE_CONNECTIONS) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(33);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(33);
    }
  });
});
