import { describe, expect, it } from 'vitest';
import {
  computeContainRect,
  drawCoachMarkups,
  drawComBalanceOverlay,
  drawGhostSessionPath,
  drawLiveCameraHud,
  drawReferenceGrid,
  drawSquatDepthLine,
  drawTouchLoupe,
  drawVelocityVectorAndTilt,
  exportAnnotatedVideo,
  findFrameAtTime,
  velocityColor,
  POSE_CONNECTIONS,
  DEFAULT_OVERLAY_LAYERS,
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

  it('drawCoachMarkups renders lines, arrows, circles, horizons, plumb guides and angle protractors', () => {
    const calls: string[] = [];
    const mockCtx: any = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => calls.push('quad'),
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      clip: () => calls.push('clip'),
      fillRect: () => {},
      drawImage: () => {},
      stroke: () => calls.push('stroke'),
      fill: () => calls.push('fill'),
      setLineDash: () => {},
      fillText: () => calls.push('text'),
      measureText: () => ({ width: 20 }),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
    };
    const rect = { x: 0, y: 0, w: 360, h: 640 };
    drawCoachMarkups(
      mockCtx,
      rect,
      [
        { kind: 'line', p1: { x: 0.2, y: 0.2 }, p2: { x: 0.8, y: 0.3 }, color: '#22c55e' },
        { kind: 'arrow', p1: { x: 0.2, y: 0.4 }, p2: { x: 0.7, y: 0.5 }, color: '#ef4444' },
        { kind: 'circle', center: { x: 0.5, y: 0.5 }, radiusNorm: 0.1 },
        { kind: 'plumb', x: 0.5 },
        { kind: 'horizon', y: 0.6 },
        { kind: 'angle', a: { x: 0.3, y: 0.3 }, b: { x: 0.3, y: 0.6 }, c: { x: 0.6, y: 0.6 } },
        {
          kind: 'pen',
          points: [
            { x: 0.1, y: 0.2 },
            { x: 0.2, y: 0.3 },
            { x: 0.3, y: 0.25 },
          ],
          color: '#facc15',
        },
      ],
      [{ x: 0.1, y: 0.1 }],
    );
    drawReferenceGrid(mockCtx, rect);
    drawGhostSessionPath(mockCtx, rect, [
      { x: 0.5, y: 0.2 },
      { x: 0.52, y: 0.6 },
    ]);
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
    lm[23] = { x: 0.45, y: 0.72, visibility: 0.9 };
    lm[25] = { x: 0.55, y: 0.68, visibility: 0.9 };
    expect(drawSquatDepthLine(mockCtx, rect, lm, 'left')).toBe(true);
    drawLiveCameraHud(mockCtx, rect, lm, { recording: true, elapsedSec: 12, liveKneeDeg: 90 });
    expect(drawComBalanceOverlay(mockCtx, rect, { comNorm: { x: 0.5, y: 0.5 }, landmarks: lm })).toBe(true);
    drawVelocityVectorAndTilt(mockCtx, rect, {
      barNorm: { x: 0.5, y: 0.4 },
      barSmooth: { x: 0.5, y: 0.4 },
      velocityMs: 0.72,
      barTiltDeg: 5.5,
      landmarks: lm,
    });
    drawTouchLoupe(mockCtx, rect, { x: 0.5, y: 0.5 }, { width: 360, height: 640 } as any, '45 см');
    expect(calls).toContain('stroke');
    expect(calls).toContain('quad');
    expect(calls).toContain('text');
    expect(calls).toContain('save');
    expect(calls).toContain('restore');
  });

  it('exportAnnotatedVideo returns null gracefully when MediaRecorder is unavailable', async () => {
    const res = await exportAnnotatedVideo(
      new Blob(['x'], { type: 'video/mp4' }),
      [],
      [],
      DEFAULT_OVERLAY_LAYERS,
    );
    expect(res).toBeNull();
  });
});
