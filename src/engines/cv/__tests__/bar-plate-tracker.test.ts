import { describe, expect, it } from 'vitest';
import {
  extractPatch,
  matchTemplateInWindow,
  trackPlateOnFrames,
  applyPlateTrackToFrames,
  summarizePlateTrackQuality,
  type TrackableImageFrame,
} from '../bar-plate-tracker';
import type { AnalyzedVideoFrame } from '../pose-engine';

function makeSyntheticImage(w: number, h: number, cx: number, cy: number, r = 9): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, y - cy);
      // Яркий круг-диск на тёмном фоне (высокий контраст ZNCC).
      const lum = d <= r ? 235 : 30;
      const idx = (y * w + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = 255;
    }
  }
  return { width: w, height: h, data } as unknown as ImageData;
}

describe('bar-plate-tracker', () => {
  it('extractPatch returns zero-mean patch with strong variance on plate edge', () => {
    const img = makeSyntheticImage(80, 80, 40, 40, 8);
    const patch = extractPatch(img, 40, 40, 6);
    expect(patch.length).toBe(13 * 13);
    const mean = patch.reduce((s, v) => s + v, 0) / patch.length;
    expect(Math.abs(mean)).toBeLessThan(1e-3);
  });

  it('matchTemplateInWindow recovers shifted plate center accurately', () => {
    const img0 = makeSyntheticImage(100, 100, 40, 40, 8);
    const img1 = makeSyntheticImage(100, 100, 46, 37, 8);
    const tpl = extractPatch(img0, 40, 40, 8);
    const hit = matchTemplateInWindow(img1, tpl, 8, 40, 40, 16);
    expect(hit.score).toBeGreaterThan(0.9);
    expect(Math.abs(hit.x - 46)).toBeLessThan(1.2);
    expect(Math.abs(hit.y - 37)).toBeLessThan(1.2);
  });

  it('trackPlateOnFrames tracks forward and backward from mid-frame seed', () => {
    const w = 100;
    const h = 100;
    const positions = [
      { x: 50, y: 25 },
      { x: 50, y: 33 },
      { x: 51, y: 41 },
      { x: 52, y: 49 },
      { x: 52, y: 57 },
    ];
    const frames: TrackableImageFrame[] = positions.map((p, i) => ({
      t: i * 0.1,
      width: w,
      height: h,
      imageData: makeSyntheticImage(w, h, p.x, p.y, 7),
    }));
    const track = trackPlateOnFrames(frames, {
      xNorm: positions[2].x / w,
      yNorm: positions[2].y / h,
      frameIndex: 2,
      radiusNorm: 0.08,
    });
    expect(track.length).toBe(5);
    expect(Math.abs(track[0].yNorm * h - 25)).toBeLessThanOrEqual(5);
    expect(Math.abs(track[4].yNorm * h - 57)).toBeLessThanOrEqual(5);
    expect(track[2].score).toBe(1);
    const q = summarizePlateTrackQuality(track);
    expect(q.quality).toBe('high');
    expect(q.lostCount).toBe(0);
  });

  it('summarizePlateTrackQuality classifies high, medium and low tracks', () => {
    expect(
      summarizePlateTrackQuality([
        { t: 0, xNorm: 0.5, yNorm: 0.5, score: 0.9 },
        { t: 0.1, xNorm: 0.5, yNorm: 0.5, score: 0.85 },
      ]).quality,
    ).toBe('high');
    expect(
      summarizePlateTrackQuality([
        { t: 0, xNorm: 0.5, yNorm: 0.5, score: 0.55 },
        { t: 0.1, xNorm: 0.5, yNorm: 0.5, score: 0.52 },
      ]).quality,
    ).toBe('medium');
    const low = summarizePlateTrackQuality([
      { t: 0, xNorm: 0.5, yNorm: 0.5, score: 0.2 },
      { t: 0.1, xNorm: 0.5, yNorm: 0.5, score: 0.15 },
    ]);
    expect(low.quality).toBe('low');
    expect(low.lostCount).toBe(2);
  });

  it('applyPlateTrackToFrames replaces barNorm/barPx on matching timestamps', () => {
    const base: AnalyzedVideoFrame[] = [0, 0.1, 0.2].map((t) => ({
      t,
      landmarks: [],
      barNorm: { x: 0.1, y: 0.1 },
      barPx: { x: 10, y: 10 },
      kneeDeg: null,
      hipDeg: null,
      trunkDeg: null,
      elbowDeg: null,
      ankleDeg: null,
      velocityMs: null,
      phase: 'idle',
    }));
    const out = applyPlateTrackToFrames(
      base,
      [
        { t: 0, xNorm: 0.5, yNorm: 0.2, score: 1 },
        { t: 0.1, xNorm: 0.5, yNorm: 0.4, score: 0.95 },
        { t: 0.2, xNorm: 0.5, yNorm: 0.6, score: 0.94 },
      ],
      { w: 400, h: 600 },
    );
    expect(out[1].barNorm).toEqual({ x: 0.5, y: 0.4 });
    expect(out[1].barPx).toEqual({ x: 200, y: 240 });
  });
});
