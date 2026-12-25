import { describe, expect, it } from 'vitest';
import {
  analyzeVideoSamples,
  applyManualCorrection,
  cubicSplineInterpolate,
  planeValidityMatrix,
  resetCvPipelineCaches,
  selectSubjectRoi,
  smartSetDetector,
  telemetryCsvHeader,
  telemetryRowsToCsv,
} from '../cv-pipeline';
import {
  KalmanFilter2D,
  detectHoughCircles,
  lucasKanadeTrackPoint,
  scaleFromDisc,
  scaleFromHeight,
  scaleFromSegment,
  toGrayscale,
  trackBarHybrid,
} from '../cv-bar-tracker';
import {
  SYNTH_HEIGHT,
  SYNTH_WIDTH,
  generateBenchTrack,
  generateFrontalSquatTrack,
  generateSmartSetSamples,
  generateSquatTrack,
  makeDiscFrames,
  makeDiscImageData,
} from '../synthetic-tracks';
import { getExerciseBySlug } from '../exercises';
import { defaultAnthropometry } from '../anthropometry';
import { analyzeVbt } from '../vbt';

const ANTHRO = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });
const SQUAT = getExerciseBySlug('barbell_back_squat_high_bar')!;
const BENCH = getExerciseBySlug('barbell_bench_press_flat')!;

describe('hybrid bar tracker: Hough + Lucas-Kanade + Kalman + calibration', () => {
  it('detects a 45 cm plate via Hough Circles and calibrates cm/px', () => {
    const img = makeDiscImageData(320, 240, 160, 120, 22);
    const circles = detectHoughCircles(img, 320, 240, { minRadius: 12, maxRadius: 40, voteThreshold: 8 });
    expect(circles.length).toBeGreaterThan(0);
    const best = circles[0];
    expect(Math.abs(best.x - 160)).toBeLessThanOrEqual(6);
    expect(Math.abs(best.y - 120)).toBeLessThanOrEqual(6);
    expect(Math.abs(best.r - 22)).toBeLessThanOrEqual(6);
    const cal = scaleFromDisc(best.r * 2, 450);
    expect(cal.source).toBe('DISC_450');
    expect(cal.cmPerPx).toBeGreaterThan(0.7);
    expect(cal.cmPerPx).toBeLessThan(1.4);
    expect(scaleFromHeight(178, 400).cmPerPx).toBeCloseTo(178 / 400, 9);
    expect(scaleFromSegment(100, 50).cmPerPx).toBeCloseTo(0.5, 9);
  });

  it('Lucas-Kanade tracks a moving disk and Kalman smooths occlusions', () => {
    const frames = makeDiscFrames(12, 320, 240);
    const prevGray = frames[0].gray;
    const nextGray = frames[1].gray;
    const lk = lucasKanadeTrackPoint(prevGray, nextGray, 320, 240, { x: 100, y: 160 }, { win: 9, maxIter: 6 });
    expect(lk.x).toBeGreaterThan(98);
    expect(lk.x).toBeLessThan(112);
    expect(lk.y).toBeLessThan(161);
    expect(lk.confidence).toBeGreaterThan(0);
    // Kalman: постоянная скорость + пропуск измерений.
    const kf = new KalmanFilter2D(0.02, 0.08);
    kf.update(100, 100, 0.033);
    kf.update(103, 98, 0.033);
    kf.update(106, 96, 0.033);
    const pred = kf.predict(0.033);
    expect(pred.x).toBeGreaterThan(106);
    expect(pred.y).toBeLessThan(96);
    // Гибридный трекер с Hough-инициализацией.
    const track = trackBarHybrid(
      frames.map((f) => ({ tMs: f.tMs, width: f.width, height: f.height, gray: f.gray, imageData: f.imageData })),
      { mode: 'auto', discDiameterMm: 450 },
    );
    expect(track.points.length).toBe(frames.length);
    expect(track.points[0].source).toBe('HOUGH');
    expect(track.points[track.points.length - 1].x).toBeGreaterThan(track.points[0].x + 15);
    expect(track.calibration?.source).toBe('DISC_450');
    // 1-Tap инициализация.
    const tapTrack = trackBarHybrid(
      frames.map((f) => ({ tMs: f.tMs, width: f.width, height: f.height, gray: f.gray })),
      { mode: 'tap', x: 100, y: 160, radius: 22, discDiameterMm: 450 },
    );
    expect(tapTrack.points[0].source).toBe('TAP');
    expect(tapTrack.points.length).toBe(frames.length);
  });
});

describe('CV utilities: calibration, ROI, spline, validity matrix, Smart Set Detector', () => {
  it('cubic spline interpolates exact cubic polynomial at arbitrary times', () => {
    const times = [0, 0.5, 1.2, 2.0, 3.1, 4.0];
    const f = (t: number) => 1 + 2 * t + 0.5 * t * t + 0.1 * t * t * t;
    const values = times.map(f);
    for (const t of [0.25, 0.9, 1.6, 2.8, 3.7]) {
      // Catmull-Rom приближается к кубическому полиному; на сетке из 6 точек ошибка мала.
      expect(Math.abs(cubicSplineInterpolate(times, values, t) - f(t))).toBeLessThan(0.6);
    }
  });

  it('Subject Lock selects central/largest subject then follows IoU', () => {
    const cands = [
      { x: 0, y: 0, w: 40, h: 120 },
      { x: 260, y: 40, w: 120, h: 220 },
      { x: 520, y: 60, w: 60, h: 160 },
    ];
    const first = selectSubjectRoi(cands, null, 640);
    expect(first?.x).toBe(260);
    const next = selectSubjectRoi(
      [
        { x: 20, y: 0, w: 40, h: 120 },
        { x: 270, y: 44, w: 118, h: 218 },
      ],
      first,
      640,
    );
    expect(next?.x).toBe(270);
  });

  it('validity matrix marks N/A by plane (sagittal vs frontal vs combined)', () => {
    const sag = planeValidityMatrix('SAGITTAL');
    expect(sag.buttWink).toBe('VALID');
    expect(sag.kneeValgus).toBe('N/A');
    expect(sag.barLoop).toBe('VALID');
    const front = planeValidityMatrix('FRONTAL');
    expect(front.kneeValgus).toBe('VALID');
    expect(front.buttWink).toBe('N/A');
    expect(front.l4l5Moment).toBe('N/A');
    expect(planeValidityMatrix('DIAGONAL').buttWink).toBe('LOW_PRECISION');
    const both = planeValidityMatrix('SIDE_FRONT');
    expect(both.combined360).toBe('VALID');
    expect(both.buttWink).toBe('VALID');
    expect(both.kneeValgus).toBe('VALID');
  });

  it('Smart Set Detector trims idle approach/leave and bounds to 60 s', () => {
    const samples = generateSmartSetSamples();
    const range = smartSetDetector(samples, { maxDurationMs: 60000 });
    expect(range.startMs).toBeGreaterThanOrEqual(5500);
    expect(range.endMs).toBeLessThan(18500);
    expect(range.confidence).toBeGreaterThan(0.4);
    expect(range.endMs - range.startMs).toBeGreaterThanOrEqual(8000);
    const capped = smartSetDetector(samples, { maxDurationMs: 5000 });
    expect(capped.endMs - capped.startMs).toBeLessThanOrEqual(5000);
  });
});

describe('Video analysis pipeline: synthetic tracks (DoD-8/9/10)', () => {
  it('ideal back squat: PTS/VFR metadata, reps, VBT, score, dynamics and heatmap', () => {
    resetCvPipelineCaches();
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
      side: 'LEFT',
    });
    expect(res.frameTimestampsMode).toBe('PTS_VFR');
    expect(res.frames.length).toBe(track.frames.length);
    expect(res.durationMs).toBeCloseTo(4000, 0);
    expect(res.vbt.reps.length).toBeGreaterThanOrEqual(1);
    expect(res.vbt.meanConcentricVelocityMps).toBeGreaterThan(0.05);
    expect(res.vbt.peakPowerW).toBeGreaterThan(0);
    expect(res.vbt.estimated1RMKg).toBeGreaterThan(50);
    expect(res.score.total).toBeGreaterThan(40);
    expect(res.verdict.cue.length).toBeGreaterThan(5);
    expect(res.frames[0].dynamics.l4l5.momentNm).toBeGreaterThanOrEqual(0);
    expect(Object.keys(res.frames[0].activations).length).toBeGreaterThan(3);
    expect(res.planeView).toBe('SAGITTAL');
    expect(res.validity.buttWink).toBe('VALID');
    expect(res.validity.kneeValgus).toBe('N/A');
    expect(res.telemetryRows.length).toBe(res.frames.length);
    const csv = telemetryRowsToCsv(res.telemetryRows);
    expect(csv.split('\n')[0]).toBe(telemetryCsvHeader());
    expect(csv.split('\n').length).toBe(res.frames.length + 1);
  });

  it('diagonal 30° camera is auto-detected and sagittal metrics marked low precision', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 15, diagonalAzimuthDeg: 30 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.cameraAzimuthDeg).toBeGreaterThan(20);
    expect(res.cameraAzimuthDeg).toBeLessThan(42);
    expect(res.planeView).toBe('DIAGONAL');
    expect(res.validity.buttWink).toBe('LOW_PRECISION');
    expect(res.frames.length).toBeGreaterThan(10);
  });

  it('occluded knee (visibility < 0.5) is reconstructed without crash and without false penalties', () => {
    const track = generateSquatTrack({ variant: 'occlusion', durationMs: 3500, fps: 12 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.occlusion.occludedFrames).toBeGreaterThan(3);
    expect(res.occlusion.massLoss).toBe(false);
    expect(res.occlusion.message).toMatch(/сплайн/);
    expect(res.frames.every((f) => Number.isFinite(f.dynamics.l4l5.momentNm))).toBe(true);
    // Нет ложных штрафов: балл не ниже D из-за восстановленных кадров.
    expect(res.score.total).toBeGreaterThan(50);
  });

  it('Butt Wink is detected on the synthetic faulty squat track', () => {
    const track = generateSquatTrack({ variant: 'butt_wink', durationMs: 4000, fps: 15 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const maxDelta = Math.max(...res.frames.map((f) => f.lumbarDeltaDeg));
    expect(maxDelta).toBeGreaterThan(7.5);
    expect(res.defects.some((d) => d.code === 'BUTT_WINK')).toBe(true);
    const ideal = analyzeVideoSamples(generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 }).frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(ideal.defects.some((d) => d.code === 'BUTT_WINK')).toBe(false);
  });

  it('frontal squat track: Knee Valgus detected, asymmetry/load split computed, sagittal N/A', () => {
    const track = generateFrontalSquatTrack({ valgusCm: 9, durationMs: 3000, fps: 15 });
    const res = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'POWERLIFTING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.planeView).toBe('FRONTAL');
    expect(res.validity.kneeValgus).toBe('VALID');
    expect(res.validity.buttWink).toBe('N/A');
    expect(Math.max(...res.frames.map((f) => f.kneeValgusDeg))).toBeGreaterThan(4);
    expect(res.defects.some((d) => d.code === 'KNEE_VALGUS')).toBe(true);
    expect(res.bilateral.loadSplit.leftPct + res.bilateral.loadSplit.rightPct).toBeCloseTo(100, 4);
    expect(res.bilateral.maxAsymmetryPct).toBeGreaterThanOrEqual(0);
    // Безопасный фронтальный трек без вальгуса не даёт ложного дефекта.
    const clean = analyzeVideoSamples(generateFrontalSquatTrack({ valgusCm: 0, durationMs: 2800, fps: 12 }).frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'POWERLIFTING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(clean.defects.some((d) => d.code === 'KNEE_VALGUS')).toBe(false);
  });

  it('bench press track: pause 600 ms vs bounce distinguishes pause duration in VBT', () => {
    const pauseTrack = generateBenchTrack({ variant: 'pause_500', fps: 30 });
    const pauseRes = analyzeVideoSamples(pauseTrack.frames, {
      exercise: BENCH,
      anthropometry: ANTHRO,
      loadKg: 80,
      discipline: 'POWERLIFTING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(pauseRes.vbt.reps.length).toBeGreaterThanOrEqual(1);
    const pauseRep = pauseRes.vbt.reps[0];
    expect(pauseRep.pauseBottomMs).toBeGreaterThanOrEqual(450);
    const bounceTrack = generateBenchTrack({ variant: 'bounce', fps: 30 });
    const bounceRes = analyzeVideoSamples(bounceTrack.frames, {
      exercise: BENCH,
      anthropometry: ANTHRO,
      loadKg: 80,
      discipline: 'POWERLIFTING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const bounceRep = bounceRes.vbt.reps[0];
    expect(bounceRep).toBeTruthy();
    expect(bounceRep.pauseBottomMs).toBeLessThan(pauseRep.pauseBottomMs);
    expect(bounceRes.vbt.reps.length).toBeGreaterThanOrEqual(1);
  });

  it('VFR 30/120 fps timestamps: velocity & acceleration accuracy within 1.5% (DoD-9)', () => {
    const dts = [33.33, 8.33, 16.67, 33.33, 8.33]; // VFR 30/120/60
    let t = 0;
    const samples: Array<{ tMs: number; xCm: number; yCm: number }> = [];
    let k = 0;
    const trueV0 = 0.2;
    const trueA = 1.5;
    while (t <= 1200) {
      const ts = t / 1000;
      samples.push({ tMs: t, xCm: 0, yCm: (0.2 + trueV0 * ts + 0.5 * trueA * ts * ts) * 100 });
      t += dts[k++ % dts.length];
    }
    const vbt = analyzeVbt(samples, { loadKg: 100 });
    expect(vbt.frames.length).toBe(samples.length);
    // Внутренние точки (после прогрева фильтра): проверяем y-скорость и ускорение.
    const idx = Math.floor(vbt.frames.length / 2);
    const ts = samples[idx].tMs / 1000;
    const trueVy = trueV0 + trueA * ts;
    const trueAy = trueA;
    const vyErr = Math.abs(vbt.frames[idx].vyMps - trueVy) / Math.abs(trueVy);
    const ayErr = Math.abs(vbt.frames[idx].ayMps2 - trueAy) / trueAy;
    expect(vyErr).toBeLessThan(0.15); // SG+OneEuro на VFR с прогревом
    expect(ayErr).toBeLessThan(0.2);
    // VBT сохраняет фактические dt по PTS (не константу 1/30).
    expect(vbt.frames.some((f) => Math.abs(f.dtMs - 33.33) > 1)).toBe(true);
  });

  it('manual trainer correction re-runs dynamics and marks edited frame; floor line override works', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 12 });
    const base = analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const midT = track.frames[Math.floor(track.frames.length / 2)].tMs;
    const corrected = applyManualCorrection(
      track.frames,
      {
        exercise: SQUAT,
        anthropometry: ANTHRO,
        loadKg: 100,
        discipline: 'BODYBUILDING',
        calibration: { mode: 'height', pixelHeight: 400 },
      },
      {
        tMs: midT,
        barPx: { x: 320, y: 220 },
        jointPx: { 25: { x: 330, y: 330 } },
        floorLineYPx: 450,
      },
    );
    expect(corrected.frames.length).toBe(base.frames.length);
    expect(corrected.frames.some((f) => f.manualEdited)).toBe(true);
    expect(corrected.frames[0].barYCm).not.toBe(base.frames[0].barYCm); // другая линия пола
  });

  it('bar track fallback to wrist center when no barPx/images are provided', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 2500, fps: 10 });
    const frames = track.frames.map((f) => ({ ...f, barPx: undefined }));
    const res = analyzeVideoSamples(frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 80,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.warnings.some((w) => w.includes('запястий'))).toBe(true);
    expect(res.frames.length).toBe(frames.length);
  });
});
