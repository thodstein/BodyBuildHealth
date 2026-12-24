import { beforeEach, describe, expect, it } from 'vitest';
import {
  VIDEO_PRO_SESSIONS_KEY,
  buildFrameSeriesCsv,
  compareVideoSessions,
  deleteVideoSession,
  loadVideoSessions,
  saveVideoSession,
  updateVideoSessionNote,
  updateVideoSessionWeight,
} from '../video-session-store';
import type { AnalyzedVideoFrame } from '../pose-engine';

describe('video-session-store', () => {
  beforeEach(() => {
    localStorage.removeItem(VIDEO_PRO_SESSIONS_KEY);
  });

  it('saves, filters by lift, and deletes sessions cleanly', () => {
    const s1 = saveVideoSession({
      lift: 'squat',
      weightKg: 140,
      metrics: {
        elbowAvgDeg: null,
        gripRatio: null,
        barVelocity: 0.65,
        meanConcentricMs: 0.52,
        barXLoopCm: 3.1,
        romCm: 62,
        bridge: null,
        frames: [],
      },
      scorecard: { score: 92, grade: 'PRO', summary: 'ok', faults: [], positives: [] },
    });
    saveVideoSession({
      lift: 'bench',
      weightKg: 100,
      metrics: { elbowAvgDeg: 55, gripRatio: 1.45, barVelocity: 0.48, bridge: true, frames: [] },
      scorecard: { score: 84, grade: 'GOOD', summary: 'ok', faults: [], positives: [] },
    });
    expect(loadVideoSessions().length).toBe(2);
    expect(loadVideoSessions('squat').length).toBe(1);
    updateVideoSessionWeight(s1.id, 152.5);
    updateVideoSessionNote(s1.id, 'Глубина отличная');
    expect(loadVideoSessions('squat')[0].weightKg).toBe(152.5);
    expect(loadVideoSessions('squat')[0].note).toBe('Глубина отличная');
    deleteVideoSession(s1.id);
    expect(loadVideoSessions('squat').length).toBe(0);
  });

  it('compareVideoSessions produces accurate deltas', () => {
    const diff = compareVideoSessions(
      { vmax: 0.72, xLoopCm: 2.5, romCm: 60, score: 94 },
      { vmax: 0.6, xLoopCm: 4.5, romCm: 58, score: 82 },
    );
    expect(diff.velocityDeltaPct).toBe(20);
    expect(diff.xLoopDeltaCm).toBe(-2);
    expect(diff.romDeltaCm).toBe(2);
    expect(diff.scoreDelta).toBe(12);
    expect(diff.lines.join(' ')).toContain('+20%');
  });

  it('buildFrameSeriesCsv formats Kinovea/Excel CSV rows', () => {
    const frames: AnalyzedVideoFrame[] = [
      {
        t: 0.5,
        landmarks: [],
        barNorm: { x: 0.5, y: 0.4 },
        barPx: { x: 180, y: 256 },
        kneeDeg: 95,
        hipDeg: 88,
        trunkDeg: 32,
        elbowDeg: null,
        ankleDeg: 72,
        velocityMs: 0.42,
        phase: 'concentric',
      },
    ];
    const csv = buildFrameSeriesCsv(frames, { w: 360, h: 640 }, 0.25);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('t_s,x_cm,y_cm,velocity_ms,phase,knee_deg,hip_deg,trunk_deg,elbow_deg,ankle_deg,accel_ms2,bar_tilt_deg,com_x,com_y');
    expect(lines[1]).toContain('0.500,45.00,96.00,0.420,concentric,95.0,88.0,32.0,,72.0');
  });
});
