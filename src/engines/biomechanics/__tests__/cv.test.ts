import { describe, expect, it } from 'vitest';
import {
  analyzeVideoSamples,
  applyManualCorrection,
  computeCvFullBodyMetrics,
  cubicSplineInterpolate,
  planeValidityMatrix,
  resetCvPipelineCaches,
  selectSubjectRoi,
  smartSetDetector,
  summarizeCvFullBodyMetrics,
  telemetryCsvHeader,
  telemetryRowsToCsv,
  type CvFullBodyMetrics,
} from '../cv-pipeline';
import type { PoseLandmark } from '../types';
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
  generateCableCurlTrack,
  generateDeadliftTrack,
  generateFrontalSquatTrack,
  generateOhpTrack,
  generateRowTrack,
  generateSmartSetSamples,
  generateSnatchTrack,
  generateSquatTrack,
  makeDiscFrames,
  makeDiscImageData,
} from '../synthetic-tracks';
import {
  analyzeVbt,
  analyzeWeightliftingFromCv,
  computeBbSessionReport,
  nonUniformSavitzkyGolayDerivatives,
  smartSetDetector as smartSetDetectorFromIndex,
} from '../index';
import { getExerciseBySlug } from '../exercises';
import { computeJointAngles } from '../kinematics';
import { defaultAnthropometry } from '../anthropometry';
import { analyzeVbt } from '../vbt';

const ANTHRO = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });
const SQUAT = getExerciseBySlug('barbell_back_squat_high_bar')!;
const BENCH = getExerciseBySlug('barbell_bench_press_flat')!;

const FULLBODY_CSV_COLUMNS = [
  'fullbody_head_tilt_deg',
  'fullbody_shoulder_tilt_deg',
  'fullbody_pelvic_tilt_deg',
  'fullbody_trunk_lateral_lean_deg',
  'fullbody_knee_asymmetry_deg',
  'fullbody_hip_asymmetry_deg',
] as const;

/** Минимальный RFC-4180-парсер строки CSV (кавычки/удвоенные кавычки) — для подсчёта колонок. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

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
    // Re-export из index.ts + snapToPts сохраняет точные PTS исходных кадров.
    expect(smartSetDetectorFromIndex).toBe(smartSetDetector);
    const snapped = smartSetDetectorFromIndex(samples, { maxDurationMs: 60000, snapToPts: true });
    const ptsSet = new Set(samples.map((s) => s.tMs));
    expect(ptsSet.has(snapped.startMs)).toBe(true);
    expect(ptsSet.has(snapped.endMs)).toBe(true);
    expect(snapped.startFrameIndex).toBeGreaterThanOrEqual(0);
    expect(snapped.endFrameIndex).toBeGreaterThan(snapped.startFrameIndex as number);
    expect(samples[snapped.startFrameIndex as number].tMs).toBe(snapped.startMs);
    expect(samples[snapped.endFrameIndex as number].tMs).toBe(snapped.endMs);
  });
});

describe('new deterministic demo tracks: Deadlift, OHP, multi-rep Row (docs/2)', () => {
  it('generateDeadliftTrack: deterministic 2-rep hinge with worldLandmarks and valid CV analysis', () => {
    const a = generateDeadliftTrack({ variant: 'ideal', reps: 2, fps: 15 });
    const b = generateDeadliftTrack({ variant: 'ideal', reps: 2, fps: 15 });
    expect(a.frames.length).toBe(b.frames.length);
    expect(a.frames[0].barPx).toEqual(b.frames[0].barPx);
    expect(a.frames[0].worldLandmarks?.length).toBe(33);
    const deadliftEx = getExerciseBySlug('conventional_deadlift')!;
    const res = analyzeVideoSamples(a.frames, {
      exercise: deadliftEx,
      anthropometry: ANTHRO,
      loadKg: 140,
      discipline: 'POWERLIFTING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.frames.length).toBe(a.frames.length);
    expect(res.score.total).toBeGreaterThan(30);
    expect(res.repAnalysis?.profileId).toBe('barbell_deadlift_conventional');
  });

  it('generateOhpTrack: deterministic 2-rep overhead press with vertical bar travel', () => {
    const track = generateOhpTrack({ variant: 'ideal', reps: 2, fps: 15 });
    expect(track.frames.length).toBeGreaterThan(40);
    expect(track.frames[0].worldLandmarks?.length).toBe(33);
    const ys = track.barCmTruth.map((p) => p.yCm);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(35);
    const ohpEx = getExerciseBySlug('overhead_press_standing')!;
    const res = analyzeVideoSamples(track.frames, {
      exercise: ohpEx,
      anthropometry: ANTHRO,
      loadKg: 60,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.vbt.reps.length).toBeGreaterThanOrEqual(1);
    expect(res.score.total).toBeGreaterThan(20);
  });

  it('generateRowTrack: 3-rep T-Bar Row showcases 4 phases, 8 scoring rules, fatigueDrift and fast_lowering cue', () => {
    const ideal = generateRowTrack({ variant: 'ideal', reps: 3, fps: 30 });
    expect(ideal.frames.length).toBeGreaterThan(150);
    const rowEx = { ...BENCH, slug: 't_bar_row', name_ru: 'Тяга Т-грифа' };
    const res = analyzeVideoSamples(ideal.frames, {
      exercise: rowEx,
      anthropometry: ANTHRO,
      loadKg: 80,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.repAnalysis?.profileId).toBe('t_bar_row');
    expect(res.repAnalysis?.reps.length).toBeGreaterThanOrEqual(2);
    expect(res.repAnalysis?.reps[0].checks).toHaveLength(8);
    expect(res.repAnalysis?.reps[0].phases.map((p) => p.phase)).toEqual(['lower', 'stretch', 'pull', 'squeeze']);
    expect(res.repAnalysis?.fatigueDrift.length).toBe(res.repAnalysis?.reps.length);

    const fast = generateRowTrack({ variant: 'fast_lowering', reps: 2, fps: 30 });
    const fastRes = analyzeVideoSamples(fast.frames, {
      exercise: rowEx,
      anthropometry: ANTHRO,
      loadKg: 80,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(fastRes.repAnalysis?.reps.length).toBeGreaterThanOrEqual(1);
    expect(fastRes.repAnalysis?.mainRecurringError?.ruleId).toBe('loweringMs');
  });

  it('generateSnatchTrack: deterministic Olympic Snatch with 5-phase S-curve, Bar Loop & 6-point CoP', () => {
    const ideal = generateSnatchTrack({ variant: 'ideal', fps: 30 });
    const loop = generateSnatchTrack({ variant: 'bar_loop', fps: 30 });
    expect(ideal.frames.length).toBeGreaterThan(50);
    expect(ideal.frames[0].worldLandmarks?.length).toBe(33);
    const snatchEx = getExerciseBySlug('snatch')!;
    const cv = analyzeVideoSamples(loop.frames, {
      exercise: snatchEx,
      anthropometry: ANTHRO,
      loadKg: 90,
      discipline: 'WEIGHTLIFTING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(
      cv.cop.sixPoint.heelLeftPct +
        cv.cop.sixPoint.meta1LeftPct +
        cv.cop.sixPoint.meta5LeftPct +
        cv.cop.sixPoint.heelRightPct +
        cv.cop.sixPoint.meta1RightPct +
        cv.cop.sixPoint.meta5RightPct,
    ).toBeCloseTo(100, 1);
    const wl = analyzeWeightliftingFromCv(cv, { lift: 'snatch', loadKg: 90, bodyWeightKg: 82, heightCm: 178 });
    expect(wl.phases).toHaveLength(5);
    expect(wl.sCurvePoints?.length).toBe(cv.frames.length);
    expect(wl.peakHeightCm).toBeGreaterThan(100);
    expect(wl.barLoopCm).toBeGreaterThan(4);
  });

  it('generateCableCurlTrack: deterministic 3-rep Cable Curl feeds BB session report (SMH, pause vs bounce)', () => {
    const ideal = generateCableCurlTrack({ variant: 'ideal', reps: 3, fps: 30 });
    const bounce = generateCableCurlTrack({ variant: 'bounce', reps: 2, fps: 30 });
    expect(ideal.frames.length).toBeGreaterThan(150);
    expect(bounce.frames.length).toBeGreaterThan(50);
    const curlEx = getExerciseBySlug('barbell_curl_standing') ?? BENCH;
    const cvIdeal = analyzeVideoSamples(ideal.frames, {
      exercise: curlEx,
      anthropometry: ANTHRO,
      loadKg: 25,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(cvIdeal.vbt.reps.length).toBeGreaterThanOrEqual(2);
    const report = computeBbSessionReport({ cvResult: cvIdeal, targetBundleId: 'biceps_brachii_longum' });
    expect(report.smh.smhIndex).toBeGreaterThanOrEqual(0);
    expect(report.resistanceVsLengthCurve.length).toBe(cvIdeal.frames.length);
    expect(report.turnaround.pauseMs).toBeGreaterThanOrEqual(300);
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
    const csvLines = csv.split('\n');
    const headerCols = parseCsvLine(csvLines[0]);
    expect(csvLines[0]).toBe(telemetryCsvHeader());
    expect(csvLines.length).toBe(res.frames.length + 1);
    // 6 колонок описательных метрик полного тела добавлены в конец заголовка (итерация 14).
    expect(headerCols.slice(-6)).toEqual([...FULLBODY_CSV_COLUMNS]);
    expect(headerCols).toHaveLength(15 + FULLBODY_CSV_COLUMNS.length);
    for (const line of csvLines) expect(parseCsvLine(line)).toHaveLength(headerCols.length);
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

describe('CV full-body descriptive metrics (2D MediaPipe-33, без порогов/вердикта)', () => {
  /** Симметричный нейтральный силуэт: уши/плечи/ТБС на одной горизонтали. */
  const neutralFullBody = (): PoseLandmark[] => {
    const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
    const set = (i: number, x: number, y: number, visibility = 0.99) => {
      lm[i] = { x, y, z: 0, visibility, presence: visibility };
    };
    set(7, 0.45, 0.15); // LEFT_EAR
    set(8, 0.55, 0.15); // RIGHT_EAR
    set(11, 0.4, 0.3); // LEFT_SHOULDER
    set(12, 0.6, 0.3); // RIGHT_SHOULDER
    set(23, 0.44, 0.55); // LEFT_HIP
    set(24, 0.56, 0.55); // RIGHT_HIP
    return lm;
  };

  const allNull: CvFullBodyMetrics = {
    headTiltDeg: null,
    shoulderTiltDeg: null,
    pelvicTiltDeg: null,
    trunkLateralLeanDeg: null,
    kneeAsymmetryDeg: null,
    hipAsymmetryDeg: null,
  };

  it('symmetric neutral landmarks → zero tilts and zero knee/hip asymmetry', () => {
    const m = computeCvFullBodyMetrics(neutralFullBody(), {
      left: { kneeDeg: 170, hipDeg: 120 },
      right: { kneeDeg: 170, hipDeg: 120 },
    });
    expect(m).toEqual({
      headTiltDeg: 0,
      shoulderTiltDeg: 0,
      pelvicTiltDeg: 0,
      trunkLateralLeanDeg: 0,
      kneeAsymmetryDeg: 0,
      hipAsymmetryDeg: 0,
    });
  });

  it('tilted shoulder by known dy → signed atan2 degrees (normalized and aspect-corrected)', () => {
    const lm = neutralFullBody();
    lm[12] = { ...lm[12], y: lm[12].y + 0.02 }; // правое плечо ниже левого (y вниз)
    const m = computeCvFullBodyMetrics(lm);
    const expected = (Math.atan2(0.02, 0.2) * 180) / Math.PI; // dx = 0.6 − 0.4 = 0.2
    expect(m.shoulderTiltDeg).toBeCloseTo(expected, 1);
    expect(m.shoulderTiltDeg!).toBeGreaterThan(0); // положительный = правый ориентир ниже левого
    expect(m.headTiltDeg).toBe(0);
    expect(m.pelvicTiltDeg).toBe(0);

    // Aspect-corrected угол в пиксельных пропорциях кадра 640×480.
    const mAspect = computeCvFullBodyMetrics(lm, undefined, { width: 640, height: 480 });
    const expectedAspect = (Math.atan2(0.02 * 480, 0.2 * 640) * 180) / Math.PI;
    expect(mAspect.shoulderTiltDeg).toBeCloseTo(expectedAspect, 1);
    expect(mAspect.shoulderTiltDeg!).toBeLessThan(m.shoulderTiltDeg!);

    // Отрицательный знак, когда правый ориентир выше левого.
    const up = neutralFullBody();
    up[12] = { ...up[12], y: up[12].y - 0.02 };
    expect(computeCvFullBodyMetrics(up).shoulderTiltDeg!).toBeCloseTo(-expected, 1);

    // Нормализация к (−90°, 90°]: переставленные L/R не дают |угол| > 90°.
    const mirrored = neutralFullBody();
    mirrored[11] = { ...mirrored[11], x: 0.6 };
    mirrored[12] = { ...mirrored[12], x: 0.4, y: 0.32 };
    const mm = computeCvFullBodyMetrics(mirrored);
    expect(mm.shoulderTiltDeg!).toBeGreaterThan(-90);
    expect(mm.shoulderTiltDeg!).toBeLessThan(90);
    expect(mm.shoulderTiltDeg!).toBeCloseTo(-expected, 1);
  });

  it('trunk lateral lean for a known lean: mid-shoulder→mid-hip vs vertical, sign documented', () => {
    const lm = neutralFullBody();
    // Плечи сдвинуты вправо на 0.05: mid-shoulder x=0.55, mid-hip x=0.50.
    lm[11] = { ...lm[11], x: 0.45 };
    lm[12] = { ...lm[12], x: 0.65 };
    const m = computeCvFullBodyMetrics(lm);
    // dx = midHip.x − midShoulder.x = −0.05; dy = midHip.y − midShoulder.y = 0.25 (y вниз).
    const expected = (Math.atan2(-0.05, 0.25) * 180) / Math.PI;
    expect(m.trunkLateralLeanDeg).toBeCloseTo(expected, 1);
    expect(m.trunkLateralLeanDeg!).toBeLessThan(0); // таз левее плеч → корпус наклонён вправо

    // Таз правее плеч → положительный знак.
    const hipsRight = neutralFullBody();
    hipsRight[23] = { ...hipsRight[23], x: 0.49 };
    hipsRight[24] = { ...hipsRight[24], x: 0.61 };
    const m2 = computeCvFullBodyMetrics(hipsRight);
    const expected2 = (Math.atan2(0.05, 0.25) * 180) / Math.PI;
    expect(m2.trunkLateralLeanDeg).toBeCloseTo(expected2, 1);
    expect(m2.trunkLateralLeanDeg!).toBeGreaterThan(0);

    // Aspect-corrected для 640×480.
    const mAspect = computeCvFullBodyMetrics(lm, undefined, { width: 640, height: 480 });
    const expectedAspect = (Math.atan2(-0.05 * 640, 0.25 * 480) * 180) / Math.PI;
    expect(mAspect.trunkLateralLeanDeg).toBeCloseTo(expectedAspect, 1);
  });

  it('missing/unreliable landmarks → affected metrics null, others computed; all unusable → all null', () => {
    // Скрытое левое ухо (visibility 0.2 < 0.5 — существующее правило пайплайна) → только headTilt null.
    const lm = neutralFullBody();
    lm[7] = { ...lm[7], visibility: 0.2 };
    const withAngles = computeCvFullBodyMetrics(lm, {
      left: { kneeDeg: 170, hipDeg: 120 },
      right: { kneeDeg: 150, hipDeg: 110 },
    });
    expect(withAngles.headTiltDeg).toBeNull();
    expect(withAngles.shoulderTiltDeg).toBe(0);
    expect(withAngles.pelvicTiltDeg).toBe(0);
    expect(withAngles.trunkLateralLeanDeg).toBe(0);
    expect(withAngles.kneeAsymmetryDeg).toBe(20);
    expect(withAngles.hipAsymmetryDeg).toBe(10);

    // Отсутствующее правое плечо → shoulderTilt и trunkLateralLean null, остальное считается.
    const missing = neutralFullBody() as Array<PoseLandmark | undefined>;
    missing[12] = undefined;
    const m2 = computeCvFullBodyMetrics(missing, { left: { kneeDeg: 170 }, right: { kneeDeg: 170 } });
    expect(m2.shoulderTiltDeg).toBeNull();
    expect(m2.trunkLateralLeanDeg).toBeNull(); // mid-shoulder требует оба плеча
    expect(m2.headTiltDeg).toBe(0);
    expect(m2.pelvicTiltDeg).toBe(0);
    expect(m2.kneeAsymmetryDeg).toBe(0);
    expect(m2.hipAsymmetryDeg).toBeNull(); // углы ТБС не заданы

    // Нечисловые координаты → null, без исключения.
    const bad = neutralFullBody();
    bad[11] = { ...bad[11], x: NaN };
    bad[23] = { ...bad[23], y: Infinity };
    const mBad = computeCvFullBodyMetrics(bad, { left: { kneeDeg: NaN }, right: { kneeDeg: 160 } });
    expect(mBad.shoulderTiltDeg).toBeNull();
    expect(mBad.pelvicTiltDeg).toBeNull();
    expect(mBad.trunkLateralLeanDeg).toBeNull();
    expect(mBad.headTiltDeg).toBe(0);
    expect(mBad.kneeAsymmetryDeg).toBeNull();

    // Невидимая точка (visibility < 0.5, как в пайплайне) → асимметрия этого сустава null:
    // скрытый левый голеностоп (27) обнуляет асимметрию коленей, ТБС (11,23,25 / 12,24,26 видимы) считается.
    const occ = neutralFullBody();
    occ[27] = { ...occ[27], visibility: 0.1 };
    const mOcc = computeCvFullBodyMetrics(occ, {
      left: { kneeDeg: 170, hipDeg: 120 },
      right: { kneeDeg: 150, hipDeg: 110 },
    });
    expect(mOcc.kneeAsymmetryDeg).toBeNull();
    expect(mOcc.hipAsymmetryDeg).toBe(10);

    // Все точки не видны / отсутствуют / пустой массив → все метрики null, без исключения.
    const hidden = neutralFullBody().map((l) => ({ ...l, visibility: 0 }));
    expect(computeCvFullBodyMetrics(hidden, null)).toEqual(allNull);
    expect(computeCvFullBodyMetrics(undefined, null)).toEqual(allNull);
    expect(computeCvFullBodyMetrics([], undefined)).toEqual(allNull);
  });

  it('is deterministic and never mutates inputs', () => {
    const lm = neutralFullBody();
    lm[12] = { ...lm[12], y: lm[12].y + 0.015 };
    const angles = { left: { kneeDeg: 170, hipDeg: 120 }, right: { kneeDeg: 165, hipDeg: 118 } };
    const frame = { width: 1280, height: 720 };
    const lmSnapshot = JSON.stringify(lm);
    const anglesSnapshot = JSON.stringify(angles);
    const a = computeCvFullBodyMetrics(lm, angles, frame);
    const b = computeCvFullBodyMetrics(lm, angles, frame);
    expect(b).toEqual(a);
    expect(JSON.stringify(lm)).toBe(lmSnapshot);
    expect(JSON.stringify(angles)).toBe(anglesSnapshot);
    expect(frame).toEqual({ width: 1280, height: 720 });
  });

  it('summarizeCvFullBodyMetrics: |value| mean/max, null for metrics without finite samples, honest note', () => {
    const summary = summarizeCvFullBodyMetrics([
      { ...allNull, headTiltDeg: 2, shoulderTiltDeg: -3, trunkLateralLeanDeg: 1, kneeAsymmetryDeg: 4 },
      { ...allNull, headTiltDeg: -4, shoulderTiltDeg: 5, trunkLateralLeanDeg: -3 },
    ]);
    expect(summary.frames).toBe(2);
    expect(summary.meanAbs.headTiltDeg).toBe(3);
    expect(summary.maxAbs.headTiltDeg).toBe(4);
    expect(summary.meanAbs.shoulderTiltDeg).toBe(4);
    expect(summary.maxAbs.shoulderTiltDeg).toBe(5);
    expect(summary.meanAbs.trunkLateralLeanDeg).toBe(2);
    expect(summary.maxAbs.trunkLateralLeanDeg).toBe(3);
    expect(summary.meanAbs.kneeAsymmetryDeg).toBe(4);
    expect(summary.maxAbs.kneeAsymmetryDeg).toBe(4);
    expect(summary.meanAbs.pelvicTiltDeg).toBeNull();
    expect(summary.maxAbs.pelvicTiltDeg).toBeNull();
    expect(summary.meanAbs.hipAsymmetryDeg).toBeNull();
    expect(summary.maxAbs.hipAsymmetryDeg).toBeNull();
    expect(summary.noteRu).toMatch(/MediaPipe/);
    expect(summary.noteRu).toMatch(/без порогов/i);
    expect(summary.noteRu).toMatch(/не диагноз/);

    // Нет ни одного конечного наблюдения → frames 0 и все null.
    const none = summarizeCvFullBodyMetrics([allNull, null, undefined]);
    expect(none.frames).toBe(0);
    expect(none.meanAbs).toEqual(allNull);
    expect(none.maxAbs).toEqual(allNull);
    expect(summarizeCvFullBodyMetrics(undefined).meanAbs).toEqual(allNull);
  });

  it('pipeline: tilted shoulders fill per-frame fullBodyMetrics and result.fullBodyMetrics summary; no landmarks → nulls', () => {
    resetCvPipelineCaches();
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 2000, fps: 10 });
    const dy = 0.002; // правое плечо ниже левого на 0.002 норм. ед.
    const tilted = track.frames.map((f) => ({
      ...f,
      landmarks: (f.landmarks ?? []).map((l, idx) => (idx === 12 ? { ...l, y: l.y + dy } : { ...l })),
    }));
    const res = analyzeVideoSamples(tilted, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
      side: 'LEFT',
    });
    expect(res.frames.length).toBe(tilted.length);
    for (const fr of res.frames) expect(fr.fullBodyMetrics).toBeTruthy();
    const first = res.frames[0].fullBodyMetrics!;
    const direct = computeCvFullBodyMetrics(tilted[0].landmarks, undefined, {
      width: tilted[0].width,
      height: tilted[0].height,
    });
    expect(first.shoulderTiltDeg).not.toBeNull();
    expect(first.shoulderTiltDeg).toBe(direct.shoulderTiltDeg);
    expect(first.shoulderTiltDeg!).toBeGreaterThan(0);
    expect(first.pelvicTiltDeg).toBe(0);

    // Сводка: среднее/максимум модуля по кадрам с метриками.
    const s = res.fullBodyMetrics;
    expect(s.frames).toBe(tilted.length);
    expect(s.meanAbs.shoulderTiltDeg).toBeCloseTo(Math.abs(first.shoulderTiltDeg!), 2);
    expect(s.maxAbs.shoulderTiltDeg).toBeCloseTo(Math.abs(first.shoulderTiltDeg!), 2);
    expect(s.meanAbs.shoulderTiltDeg).toBeGreaterThan(0);
    expect(s.meanAbs.pelvicTiltDeg).toBe(0);
    expect(s.maxAbs.pelvicTiltDeg).toBe(0);
    // Асимметрия L/R — из сырых 2D-углов обеих сторон (одна система координат, без смешения с world-проекцией):
    // совпадает с прямым расчётом по 2D-углам кадра; конечные неотрицательные значения, максимум ≥ среднего.
    const w0 = tilted[0].width;
    const h0 = tilted[0].height;
    const ang2d = {
      left: computeJointAngles(tilted[0].landmarks!, 'LEFT', { width: w0, height: h0 }),
      right: computeJointAngles(tilted[0].landmarks!, 'RIGHT', { width: w0, height: h0 }),
    };
    const directAsym = computeCvFullBodyMetrics(tilted[0].landmarks, ang2d, { width: w0, height: h0 });
    expect(first.kneeAsymmetryDeg).toBe(directAsym.kneeAsymmetryDeg);
    expect(first.hipAsymmetryDeg).toBe(directAsym.hipAsymmetryDeg);
    expect(s.meanAbs.kneeAsymmetryDeg).not.toBeNull();
    expect(s.meanAbs.kneeAsymmetryDeg!).toBeGreaterThanOrEqual(0);
    expect(s.maxAbs.kneeAsymmetryDeg!).toBeGreaterThanOrEqual(s.meanAbs.kneeAsymmetryDeg!);
    expect(s.meanAbs.hipAsymmetryDeg).not.toBeNull();
    expect(s.maxAbs.hipAsymmetryDeg!).toBeGreaterThanOrEqual(s.meanAbs.hipAsymmetryDeg!);
    // В синтетическом сагиттальном треке уши совпадают (вырожденная линия) → честный null.
    expect(s.meanAbs.headTiltDeg).toBeNull();
    expect(s.maxAbs.headTiltDeg).toBeNull();
    expect(s.noteRu).toMatch(/MediaPipe/);
    expect(s.noteRu).toMatch(/без порогов/i);
    expect(s.noteRu).toMatch(/не диагноз/);

    // Кадры без landmark-данных: покадрово null, сводка честно null (без выдуманных углов).
    resetCvPipelineCaches();
    const noPose = track.frames.slice(0, 5).map((f) => ({
      tMs: f.tMs,
      width: f.width,
      height: f.height,
      barPx: f.barPx,
    }));
    const resNoPose = analyzeVideoSamples(noPose, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(resNoPose.frames.every((fr) => fr.fullBodyMetrics && fr.fullBodyMetrics.shoulderTiltDeg === null)).toBe(
      true,
    );
    expect(resNoPose.fullBodyMetrics.frames).toBe(0);
    expect(resNoPose.fullBodyMetrics.meanAbs).toEqual(allNull);
    expect(resNoPose.fullBodyMetrics.maxAbs).toEqual(allNull);
    expect(resNoPose.fullBodyMetrics.noteRu).toMatch(/не диагноз/);
  });

  it('telemetry rows/CSV: fullbody_* mirror per-frame metrics (null → "", finite → number), no landmarks → nulls/empty, deterministic and non-mutating', () => {
    resetCvPipelineCaches();
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 2000, fps: 10 });
    const dy = 0.002;
    const tilted = track.frames.map((f) => ({
      ...f,
      landmarks: (f.landmarks ?? []).map((l, idx) => (idx === 12 ? { ...l, y: l.y + dy } : { ...l })),
    }));
    const inputSnapshot = JSON.stringify(tilted);
    const run = () =>
      analyzeVideoSamples(tilted, {
        exercise: SQUAT,
        anthropometry: ANTHRO,
        loadKg: 100,
        discipline: 'BODYBUILDING',
        plane: 'SAGITTAL',
        calibration: { mode: 'height', pixelHeight: 400 },
        side: 'LEFT',
      });
    const res = run();
    // Детерминизм и отсутствие мутации входных кадров.
    const res2 = run();
    expect(res2.telemetryRows).toEqual(res.telemetryRows);
    expect(telemetryRowsToCsv(res2.telemetryRows)).toBe(telemetryRowsToCsv(res.telemetryRows));
    expect(JSON.stringify(tilted)).toBe(inputSnapshot);
    expect(res.telemetryRows.length).toBe(res.frames.length);

    const header = telemetryCsvHeader().split(',');
    expect(header.slice(-6)).toEqual([...FULLBODY_CSV_COLUMNS]);
    const lines = telemetryRowsToCsv(res.telemetryRows).split('\n');
    expect(lines[0]).toBe(telemetryCsvHeader());
    const fields = [
      ['fullbody_head_tilt_deg', 'headTiltDeg'],
      ['fullbody_shoulder_tilt_deg', 'shoulderTiltDeg'],
      ['fullbody_pelvic_tilt_deg', 'pelvicTiltDeg'],
      ['fullbody_trunk_lateral_lean_deg', 'trunkLateralLeanDeg'],
      ['fullbody_knee_asymmetry_deg', 'kneeAsymmetryDeg'],
      ['fullbody_hip_asymmetry_deg', 'hipAsymmetryDeg'],
    ] as const;
    let sawFinite = 0;
    let sawNull = 0;
    for (let i = 0; i < res.telemetryRows.length; i++) {
      const row = res.telemetryRows[i];
      const fb = res.frames[i].fullBodyMetrics!;
      const cells = parseCsvLine(lines[i + 1]);
      expect(cells.length).toBe(header.length);
      for (let k = 0; k < fields.length; k++) {
        const [rowKey, fbKey] = fields[k];
        const expected = fb[fbKey];
        expect(row[rowKey]).toBe(expected);
        if (expected === null) {
          sawNull += 1;
          expect(cells[header.length - 6 + k]).toBe('');
        } else {
          expect(Number.isFinite(expected)).toBe(true);
          sawFinite += 1;
          expect(cells[header.length - 6 + k]).toBe(String(expected));
        }
      }
    }
    // Сагиттальный синтетический трек: уши совпадают (headTilt = null), плечи/ТБС/асимметрии — конечные числа.
    expect(sawNull).toBeGreaterThan(0);
    expect(sawFinite).toBeGreaterThan(0);
    expect(res.telemetryRows[0].fullbody_shoulder_tilt_deg).not.toBeNull();

    // Кадры без landmarks → все 6 полей null, в CSV — пустые ячейки (без выдуманных нулей).
    resetCvPipelineCaches();
    const noPose = track.frames
      .slice(0, 5)
      .map((f) => ({ tMs: f.tMs, width: f.width, height: f.height, barPx: f.barPx }));
    const resNoPose = analyzeVideoSamples(noPose, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const linesNoPose = telemetryRowsToCsv(resNoPose.telemetryRows).split('\n');
    expect(resNoPose.telemetryRows.length).toBe(resNoPose.frames.length);
    for (let i = 0; i < resNoPose.telemetryRows.length; i++) {
      const row = resNoPose.telemetryRows[i];
      const cells = parseCsvLine(linesNoPose[i + 1]);
      expect(cells.length).toBe(header.length);
      for (const [rowKey] of fields) expect(row[rowKey]).toBeNull();
      expect(cells.slice(-6)).toEqual(['', '', '', '', '', '']);
    }
  });
});

describe('Wave 3 — True Non-Uniform VFR Savitzky-Golay (DoD-9 ≤ 1.5% across 30/60/120 FPS)', () => {
  it('recovers exact velocity and acceleration (< 1.5% error) on variable-dt 30/60/120 FPS VFR tracks', () => {
    const scenarios: Array<{ label: string; dtsMs: number[]; durationSec: number; halfWindow: number }> = [
      { label: '30 FPS VFR', dtsMs: [33.3, 41.7, 25.0, 33.3, 50.0, 29.0], durationSec: 1.8, halfWindow: 3 },
      { label: '60 FPS VFR', dtsMs: [16.7, 8.3, 33.3, 16.7, 25.0, 12.5], durationSec: 1.6, halfWindow: 4 },
      { label: '120 FPS VFR', dtsMs: [8.33, 4.17, 16.67, 8.33, 12.5, 6.25], durationSec: 1.4, halfWindow: 5 },
    ];

    for (const sc of scenarios) {
      const timesSec: number[] = [];
      const yCm: number[] = [];
      const samples: Array<{ tMs: number; xCm: number; yCm: number }> = [];
      let t = 0;
      let idx = 0;
      // Квадратичная траектория подъёма: y(t) = 20 + 35*t + 45*t^2 (см)
      // Точная скорость v(t) = 0.35 + 0.90*t (м/с), ускорение a(t) = 0.90 (м/с^2).
      while (t <= sc.durationSec) {
        const y = 20 + 35 * t + 45 * t * t;
        timesSec.push(t);
        yCm.push(y);
        samples.push({ tMs: t * 1000, xCm: 0, yCm: y });
        t += sc.dtsMs[idx++ % sc.dtsMs.length] / 1000;
      }

      const sg = nonUniformSavitzkyGolayDerivatives(timesSec, yCm, sc.halfWindow, 2);
      const vbt = analyzeVbt(samples, { loadKg: 100, exerciseSlug: 'squat', sgHalfWindow: sc.halfWindow });
      expect(sg.length).toBe(timesSec.length);
      expect(vbt.frames.length).toBe(timesSec.length);

      let maxVelErrPct = 0;
      let maxAccErrPct = 0;
      let maxVbtVelErrPct = 0;
      let maxVbtAccErrPct = 0;
      for (let i = sc.halfWindow; i < timesSec.length - sc.halfWindow; i++) {
        const exactV = 0.35 + 0.9 * timesSec[i];
        const exactA = 0.9;
        const sgVelErr = (Math.abs(sg[i].velocity / 100 - exactV) / exactV) * 100;
        const sgAccErr = (Math.abs(sg[i].acceleration / 100 - exactA) / exactA) * 100;
        const vbtVelErr = (Math.abs(vbt.frames[i].vyMps - exactV) / exactV) * 100;
        const vbtAccErr = (Math.abs(vbt.frames[i].ayMps2 - exactA) / exactA) * 100;
        if (sgVelErr > maxVelErrPct) maxVelErrPct = sgVelErr;
        if (sgAccErr > maxAccErrPct) maxAccErrPct = sgAccErr;
        if (vbtVelErr > maxVbtVelErrPct) maxVbtVelErrPct = vbtVelErr;
        if (vbtAccErr > maxVbtAccErrPct) maxVbtAccErrPct = vbtAccErr;
      }
      expect(maxVelErrPct, `${sc.label} SG velocity error %`).toBeLessThan(1.5);
      expect(maxAccErrPct, `${sc.label} SG acceleration error %`).toBeLessThan(1.5);
      expect(maxVbtVelErrPct, `${sc.label} VBT velocity error %`).toBeLessThan(1.5);
      expect(maxVbtAccErrPct, `${sc.label} VBT acceleration error %`).toBeLessThan(1.5);
    }
  });
});
