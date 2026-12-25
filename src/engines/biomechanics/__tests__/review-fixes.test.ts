/**
 * Регрессионные тесты по замечаниям ревью: aspect-corrected скан, ручные правки,
 * ретаргетинг/ROM, What-If/Safe Zone, Good Morning, ПЛ-судья, LK/Kalman, store, PDF, sync.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { getExerciseBySlug, createCustomExercise } from '../exercises';
import { defaultAnthropometry } from '../anthropometry';
import { analyzeVideoSamples, applyManualCorrectionWithFrames } from '../cv-pipeline';
import { measureFromPose, scanTwoPhotos } from '../archetype';
import {
  MP,
  dot3,
  normalize3,
  radToDeg,
  modelLandmarksFromWorld,
  retargetPoseToQuaternions,
  rotateVecByQuat,
} from '../kinematics';
import {
  generateFrontalSquatTrack,
  generatePowerliftingJudgeSamples,
  generateSquatTrack,
  makeDiscFrames,
  syntheticRetargetWorldLandmarks,
} from '../synthetic-tracks';
import { detectTechniqueDefects, computeTechniqueScore } from '../scoring';
import { evaluateSafeZoneTelemetry, evaluateSafeZoneFrames, resolveSafeZoneLimits } from '../safe-zone';
import { simulateExerciseCurve, torsoLeanDeg } from '../simulator';
import { optimizeWhatIf } from '../whatif';
import { judgePowerliftingLift, generateRefereeCommands } from '../disciplines';
import { analyzeVbt } from '../vbt';
import {
  STORE_KEYS,
  importBiomechBackup,
  exportBiomechBackup,
  loadAnthropometryRecords,
  loadSessions,
  saveAnalysisSession,
  saveExerciseConfigRecord,
  saveMobilityLimits,
  saveRehabRestrictions,
  serializePoseTrack,
} from '../store';
import { buildBiomechanicsPdf, buildSummaryFromAnalysis, parseJpegInfo } from '../export';
import { lucasKanadeTrackPoint } from '../cv-bar-tracker';
import { createBiomechanicsSyncManager } from '../sync';
import { validateAnatomyGlb, validateGlbBufferLayout } from '../glb';
import type { PoseLandmark, Vec3 } from '../types';

const SQUAT = getExerciseBySlug('barbell_back_squat_high_bar')!;
const ANTHRO = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });

function cloneFrames<T>(list: T[]): T[] {
  return JSON.parse(JSON.stringify(list)) as T[];
}

describe('P1 fixes: archetype aspect correction & manual corrections', () => {
  it('measureFromPose uses explicit image width/height for normalized landmarks', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 15 });
    // На стойке в полный рост вертикальный масштаб корректен.
    const standing = track.frames[0];
    const trueDims = measureFromPose(standing.landmarks!, {
      heightCm: 178,
      imageWidth: standing.width,
      imageHeight: standing.height,
    });
    expect(trueDims).not.toBeNull();
    expect(trueDims!.thighCm).toBeGreaterThan(30);
    expect(trueDims!.thighCm).toBeLessThan(70);
    // В нижней точке бедро наклонено: без учёта соотношения сторон кадра длина искажается.
    const mid = track.frames[Math.floor(track.frames.length * 0.5)];
    const trueMid = measureFromPose(mid.landmarks!, {
      heightCm: 178,
      imageWidth: mid.width,
      imageHeight: mid.height,
    });
    const distorted = measureFromPose(mid.landmarks!, {
      heightCm: 178,
      imageWidth: mid.height,
      imageHeight: mid.height,
    });
    expect(distorted).not.toBeNull();
    expect(Math.abs(trueMid!.thighCm - distorted!.thighCm)).toBeGreaterThan(0.5);
    const scan = scanTwoPhotos({
      frontalLandmarks: standing.landmarks!,
      frontalImageWidth: standing.width,
      frontalImageHeight: standing.height,
      heightCm: 178,
      sex: 'MALE',
      bodyWeightKg: 82,
    });
    expect(scan).not.toBeNull();
    expect(scan!.anthropometry.source).toBe('CV_CALIBRATED');
    expect(scan!.anthropometry.heightCm).toBeCloseTo(178, 1);
    // Anthropometry нормализована (конечные размеры в разумных границах).
    expect(scan!.anthropometry.thighCm).toBeGreaterThan(20);
    expect(scan!.anthropometry.thighCm).toBeLessThan(80);
  });

  it('manual bar corrections accumulate as deltas on top of wrist-fallback track', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 15 });
    // Убираем barPx — трекер переходит в fallback по центру запястий.
    const frames = cloneFrames(track.frames).map((f) => ({ ...f, barPx: undefined }));
    const opts = {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      calibration: { mode: 'height' as const, pixelHeight: 400 },
    };
    const mid = Math.floor(frames.length / 2);
    const t0 = frames[mid].tMs;
    const first = applyManualCorrectionWithFrames(frames, opts, { tMs: t0, barDeltaPx: { dx: 3, dy: -2 } });
    expect(first.frames[mid].manual?.barDeltaPx).toEqual({ dx: 3, dy: -2 });
    const second = applyManualCorrectionWithFrames(first.frames, opts, { tMs: t0, barDeltaPx: { dx: 4, dy: 1 } });
    expect(second.frames[mid].manual?.barDeltaPx).toEqual({ dx: 7, dy: -1 });
    // Остальные кадры сохраняют автотрек (не затёрты ручной правкой).
    expect(second.frames[mid + 1].manual).toBeUndefined();
    expect(Number.isFinite(second.result.frames[mid + 1].barXCm)).toBe(true);
    // Смещение +4 px даёт сдвиг грифа по X на 4 px × (178/400) см.
    const dxCm = second.result.frames[mid].barXCm - first.result.frames[mid].barXCm;
    expect(dxCm).toBeCloseTo(4 * (178 / 400), 1);
  });
});

describe('P1 fixes: retargeting coordinates and ROM clamp', () => {
  const restDown: Vec3 = { x: 0, y: -1, z: 0 };
  const angleBetween = (a: Vec3, b: Vec3): number =>
    radToDeg(Math.acos(Math.max(-1, Math.min(1, dot3(normalize3(a), normalize3(b))))));

  function includeAngleAfterRetarget(lm: PoseLandmark[], rom?: [number, number]): number {
    const qs = retargetPoseToQuaternions(lm, rom ? { romLimits: { KNEE: rom } } : {});
    const lower = qs.get('LeftLowerLeg');
    expect(lower).toBeTruthy();
    const lowerDir = rotateVecByQuat(restDown, lower!);
    const hip = lm[MP.LEFT_HIP];
    const knee = lm[MP.LEFT_KNEE];
    // MediaPipe world: y вниз → в модель y-up: (x, -y, z).
    const hipKneeDir: Vec3 = { x: hip.x - knee.x, y: -(hip.y - knee.y), z: hip.z - knee.z };
    return angleBetween(hipKneeDir, lowerDir);
  }

  it('clamps hyper-flexed knee to lower ROM bound (20°) and limits to custom [20,160]', () => {
    const lm = syntheticRetargetWorldLandmarks(120).map((l) => ({ ...l }));
    const setMath = (idx: number, x: number, yUp: number, z: number) => {
      lm[idx] = { ...lm[idx], x, y: -yUp, z, visibility: 0.99, presence: 0.99 };
    };
    // Почти полностью сложенное колено (включённый угол ~2°) → клэмп к 20°.
    setMath(MP.LEFT_HIP, 0, 0.95, -0.1);
    setMath(MP.LEFT_KNEE, 0.2, 0.75, -0.1);
    setMath(MP.LEFT_ANKLE, 0.13, 0.82, -0.1);
    const folded = includeAngleAfterRetarget(lm, [20, 180]);
    expect(folded).toBeGreaterThanOrEqual(19);
    expect(folded).toBeLessThanOrEqual(21.5);

    // Почти разогнутое колено (~176°) с верхним лимитом 160° → клэмп к 160°.
    setMath(MP.LEFT_HIP, 0, 0.95, -0.1);
    setMath(MP.LEFT_KNEE, 0.02, 0.55, -0.1);
    setMath(MP.LEFT_ANKLE, 0.06, 0.14, -0.1);
    const straightClamped = includeAngleAfterRetarget(lm, [20, 160]);
    expect(straightClamped).toBeGreaterThanOrEqual(158);
    expect(straightClamped).toBeLessThanOrEqual(161.5);
  });

  it('upright limb orientation without double Y flip (MEDIAPIPE_WORLD and MODEL coords)', () => {
    // MEDIAPIPE_WORLD: y вниз; рука направлена вниз ≈ (0,-1,0) в модели.
    const world = syntheticRetargetWorldLandmarks(120);
    const qsWorld = retargetPoseToQuaternions(world, { romLimits: { KNEE: [20, 180] } });
    const armDirWorld = rotateVecByQuat(restDown, qsWorld.get('LeftUpperArm')!);
    expect(armDirWorld.y).toBeLessThan(-0.8);

    // MODEL: y уже вверх, x — латераль, z — вперёд. Двойной flip запрещён.
    const model = syntheticRetargetWorldLandmarks(120).map((l) => ({ ...l, y: -l.y })) as PoseLandmark[];
    // Переставляем оси в модельные: x латераль, z вперёд (как в modelLandmarksFromWorld).
    const modelCoords = model.map((l) => ({ ...l, x: l.z, z: l.x }));
    const qsModel = retargetPoseToQuaternions(modelCoords, {
      coords: 'MODEL',
      romLimits: { KNEE: [20, 180] },
    });
    const armDirModel = rotateVecByQuat(restDown, qsModel.get('LeftUpperArm')!);
    expect(armDirModel.y).toBeLessThan(-0.8);
  });
});

describe('P2 fixes: Good Morning, PL judge, Safe Zone telemetry, LK confidence', () => {
  it('Good Morning synthetic track triggers GOOD_MORNING defect via world sagittal angles', () => {
    const gm = generateSquatTrack({ variant: 'good_morning', durationMs: 4000, fps: 15 });
    const res = analyzeVideoSamples(gm.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.defects.some((d) => d.code === 'GOOD_MORNING')).toBe(true);
    // В сагиттальной проекции наклон корпуса не теряется (не 0° на всём треке).
    expect(Math.max(...res.frames.map((f) => f.trunkFromVerticalDeg))).toBeGreaterThan(20);
  });

  it('PL squat judge flags heel lift and uses Squat/Rack commands without Down', () => {
    const samples = generatePowerliftingJudgeSamples('squat', 'good').map((s) => ({ ...s, heelLiftCm: 3.2 }));
    const judged = judgePowerliftingLift({ lift: 'squat', samples });
    expect(judged.violations.some((v) => v.code === 'HEEL_LIFT')).toBe(true);
    expect(judged.passed).toBe(false);
    const cmds = generateRefereeCommands(samples, 'squat').map((c) => c.command);
    expect(cmds).toContain('Squat');
    expect(cmds).toContain('Rack');
    expect(cmds).not.toContain('Down');
  });

  it('Safe Zone telemetry flags knee valgus and heel lift plus frontal CV pipeline integration', () => {
    const ev = evaluateSafeZoneTelemetry(
      SQUAT,
      [
        {
          phasePct: 50,
          kneeValgusDeg: 9,
          heelLiftCm: 3.1,
          angles: { KNEE: 95 },
          dynamics: { l4l5: { shearN: 100, compressionN: 1200 }, knee: { pfjN: 900 } },
        },
      ],
      { zones: ['L4_L5'], active: true },
    );
    expect(ev.passed).toBe(false);
    expect(ev.flags[0].codes).toEqual(expect.arrayContaining(['KNEE_VALGUS', 'HEEL_LIFT']));
    expect(ev.advice.some((a) => /вальгус/i.test(a))).toBe(true);
    expect(ev.advice.some((a) => /пятк/i.test(a))).toBe(true);

    // Симуляторный путь без CV-вальгуса не должен давать ложных KNEE_VALGUS/HEEL_LIFT.
    const limits = resolveSafeZoneLimits(SQUAT, { zones: ['L4_L5'], active: true });
    expect(limits.maxKneeValgusDeg).toBeGreaterThan(0);
    const curve = simulateExerciseCurve({ exercise: SQUAT, anthropometry: ANTHRO, loadKg: 100, stepPct: 15 });
    const simEval = evaluateSafeZoneFrames(SQUAT, curve.frames, { zones: ['L4_L5'], active: true });
    expect(simEval.flags.every((f) => !f.codes.includes('KNEE_VALGUS') && !f.codes.includes('HEEL_LIFT'))).toBe(true);
  });

  it('Lucas-Kanade confidence is low on flat patch and high on textured moving disc', () => {
    const flatPrev = new Float32Array(160 * 120);
    const flatNext = new Float32Array(160 * 120);
    const flat = lucasKanadeTrackPoint(flatPrev, flatNext, 160, 120, { x: 80, y: 60 });
    expect(flat.confidence).toBeLessThan(0.05);

    const frames = makeDiscFrames(2, 320, 240);
    const lk = lucasKanadeTrackPoint(
      frames[0].gray,
      frames[1].gray,
      frames[0].width,
      frames[0].height,
      { x: 100, y: 160 },
      { win: 9, maxIter: 6 },
    );
    expect(lk.confidence).toBeGreaterThan(0.1);
  });
});

describe('P2 fixes: store, VBT LVP method, PDF JPEG dims, sync bytes & OTA rollback', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function makeAnalysis() {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    return analyzeVideoSamples(track.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
  }

  it('saves real SMH/ROM from telemetry, caps pose_track_json and upserts mobility without prior record', () => {
    const analysis = makeAnalysis();
    expect(analysis.frames.some((f) => f.bundleNormLengths && Object.keys(f.bundleNormLengths).length > 0)).toBe(true);
    const saved = saveAnalysisSession({
      result: analysis,
      exercise: SQUAT,
      videoLocalUri: 'local://test',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
    });
    expect(saved.reps.length).toBeGreaterThan(0);
    expect(saved.reps[0].smh_index).not.toBeNull();
    expect(saved.reps[0].smh_index!).toBeGreaterThanOrEqual(0);
    expect(saved.reps[0].rom_deg).toBeGreaterThan(20);
    expect(saved.reps[0].rom_deg).toBeLessThanOrEqual(180);
    const session = loadSessions().find((s) => s.id === saved.session.id);
    expect(session).toBeTruthy();
    expect(session!.pose_track_json.length).toBeLessThanOrEqual(96_000);

    // serializePoseTrack: 5000 кадров → ≤ 720 точек и ≤ 96 КБ.
    const many = Array.from({ length: 5000 }, (_, i) => ({
      ...analysis.frames[0],
      tMs: i * 10,
      barXCm: i * 0.1,
      barYCm: Math.sin(i / 10),
    }));
    const packed = serializePoseTrack(many);
    expect((JSON.parse(packed) as unknown[]).length).toBeLessThanOrEqual(720);
    expect(packed.length).toBeLessThanOrEqual(96_000);

    // Mobility/rehab upsert без предварительной записи антропометрии.
    localStorage.clear();
    saveMobilityLimits({
      ankleDorsiflexionDeg: 22,
      hipFlexionMaxDeg: 110,
      thoracicShoulderMobilityDeg: 150,
    });
    const recs = loadAnthropometryRecords();
    expect(recs.length).toBe(1);
    expect(recs[0].mobility_limits_json).toContain('22');
    saveRehabRestrictions({ zones: ['L4_L5'], active: true, maxShearForceRehabN: 1100 });
    const recs2 = loadAnthropometryRecords();
    expect(recs2.length).toBe(1);
    expect(recs2[0].rehab_restrictions_json).toContain('L4_L5');
  });

  it('importBiomechBackup validates payloads and keeps existing data on rejection', () => {
    const analysis = makeAnalysis();
    saveAnalysisSession({
      result: analysis,
      exercise: SQUAT,
      videoLocalUri: 'local://valid',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
    });
    const backup = exportBiomechBackup();
    localStorage.setItem(STORE_KEYS.sessions, 'MARKER');
    expect(importBiomechBackup('{"sessions":[{"id":1}]}')).toBe(false);
    expect(localStorage.getItem(STORE_KEYS.sessions)).toBe('MARKER');
    expect(importBiomechBackup(JSON.stringify({ schemaVersion: 999, sessions: [] }))).toBe(false);
    expect(importBiomechBackup('{}')).toBe(false);
    expect(importBiomechBackup(backup)).toBe(true);
    expect(loadSessions().length).toBeGreaterThan(0);
  });

  it('VBT exposes LVP estimate method when warmup load–velocity points are provided', () => {
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    const pts = [
      { loadKg: 100, velocityMps: 0.72 },
      { loadKg: 140, velocityMps: 0.5 },
      { loadKg: 170, velocityMps: 0.32 },
    ];
    const vbt = analyzeVbt(track.barCmTruth, {
      loadKg: 150,
      bodyWeightKg: 82,
      exerciseSlug: 'squat',
      lvpPoints: pts,
    });
    expect(vbt.estimateMethod).toBe('LVP');
    const cv = analyzeVideoSamples(track.frames.map((f) => ({ ...f, barPx: f.barPx })).slice(0, 30), {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 150,
      calibration: { mode: 'height', pixelHeight: 400 },
      lvpPoints: pts,
    });
    expect(cv.oneRmEstimateMethod).toBe('LVP');
  });

  it('PDF embeds real JPEG dimensions and preserves aspect ratio', () => {
    // Минимальный SOF0-заголовок JPEG: 200×100, 3 компоненты.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x03, 0, 0, 0, 0]);
    expect(parseJpegInfo(jpeg)).toEqual({ width: 200, height: 100, components: 3 });
    const analysis = makeAnalysis();
    const summary = buildSummaryFromAnalysis(analysis, SQUAT);
    const pdf = buildBiomechanicsPdf(summary, jpeg);
    let latin = '';
    for (let i = 0; i < pdf.length; i += 1) latin += String.fromCharCode(pdf[i]);
    expect(latin).toContain('/Width 200 /Height 100');
    // Масштаб вписан в 280×210: 200×100 → 280×140 с центрированием по Y (36 + 35 = 71).
    expect(latin).toContain('q 280 0 0 140 36 71 cm /Im1 Do Q');
  });

  it('sync counts UTF-8 bytes for the 30 KB limit and rolls back OTA configs on storage failure', async () => {
    // Кириллица: 16000 символов ≈ 32 КБ > 30 КБ, хотя .length < 30 КБ.
    const analysis = makeAnalysis();
    const big = {
      ...analysis,
      defects: [{ ...analysis.defects[0], message: 'я'.repeat(16000) }],
    } as typeof analysis;
    saveAnalysisSession({
      result: big,
      exercise: SQUAT,
      videoLocalUri: 'local://big',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
    });
    let calls = 0;
    const transport = {
      isOnline: () => true,
      fetchText: async () => {
        calls += 1;
        return { ok: true, status: 200, text: '{}' };
      },
    };
    const mgr = createBiomechanicsSyncManager({
      transport,
      settings: { enabled: true, apiBaseUrl: '/api/test' },
    });
    const report = await mgr.pushPendingReports();
    expect(calls).toBe(0);
    expect(report.skippedTooLarge).toBe(1);
    expect(report.synced).toBe(0);
    expect(loadSessions().some((s) => s.video_local_uri === 'local://big')).toBe(true);

    // OTA: ошибка записи в localStorage → откат, ничего не применено.
    localStorage.clear();
    const cfg = JSON.parse(JSON.stringify(SQUAT));
    cfg.slug = 'ota_test_squat';
    cfg.id = 'ex_ota_test';
    cfg.version = 99;
    const raw = JSON.stringify(cfg);
    const sha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    const hex = Array.from(new Uint8Array(sha))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const otaTransport = {
      isOnline: () => true,
      fetchText: async () => ({ ok: true, status: 200, text: raw }),
    };
    const mgr2 = createBiomechanicsSyncManager({ transport: otaTransport, settings: { enabled: true } });
    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORE_KEYS.exerciseConfigs) throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    try {
      const ota = await mgr2.applyOtaExercises({
        version: 1,
        exercises: [{ slug: 'ota_test_squat', url: '/api/test/ota.json', sha256: hex, version: 99 }],
      });
      expect(ota.applied).toEqual([]);
      expect(ota.failed.length).toBe(1);
      expect(localStorage.getItem(STORE_KEYS.exerciseConfigs)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('custom builder keeps base pattern and applies guide-angle force direction in simulator', () => {
    const custom = createCustomExercise({
      nameRu: 'Хакк-присед 45 тест',
      baseSlug: 'barbell_back_squat_high_bar',
      loadType: 'LEVER_MACHINE',
      guideAngleDeg: 45,
      leverPivotCm: { x: -30, y: 20 },
      barAttach: 'SHOULDERS',
    });
    expect(custom.kinematic_model.pattern).toBe('squat');
    expect(custom.kinematic_model.guideAngleDeg).toBe(45);
    const curve = simulateExerciseCurve({ exercise: custom, anthropometry: ANTHRO, loadKg: 100, stepPct: 25 });
    const f = curve.frames[Math.floor(curve.frames.length / 2)];
    expect(f.bar.forceDirection.x).toBeCloseTo(Math.SQRT1_2, 2);
    expect(f.bar.forceDirection.y).toBeCloseTo(Math.SQRT1_2, 2);
    const free = simulateExerciseCurve({ exercise: SQUAT, anthropometry: ANTHRO, loadKg: 100, stepPct: 25 });
    expect(free.frames[0].bar.forceDirection.y).toBeCloseTo(-1, 5);
  });

  it('GLB assets pass real binary layout check (accessors fit bufferViews, raw float bytes intact)', () => {
    const anatomy = new Uint8Array(readFileSync('public/models/anatomy_athlete.glb'));
    const equipment = new Uint8Array(readFileSync('public/models/equipment_atlas.glb'));
    expect(validateGlbBufferLayout(anatomy)).toEqual([]);
    expect(validateGlbBufferLayout(equipment)).toEqual([]);
    const res = validateAnatomyGlb(anatomy);
    expect(res.valid).toBe(true);
    expect(res.summary?.meshCount).toBeGreaterThanOrEqual(36);
    expect(res.summary?.normalMappedMaterials).toBe(res.summary?.materialCount);
    // Сырые байты POSITION первого меша — настоящие Float32 в пределах человеческого масштаба.
    const dv = new DataView(anatomy.buffer, anatomy.byteOffset, anatomy.byteLength);
    const jsonLen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(anatomy.subarray(20, 20 + jsonLen))) as {
      meshes: Array<{ name: string; primitives: Array<{ attributes: { POSITION: number; JOINTS_0?: number } }> }>;
      accessors: Array<{ bufferView: number; byteOffset?: number; count: number; componentType: number; type: string }>;
      bufferViews: Array<{ byteOffset?: number; byteLength: number }>;
      nodes: Array<{ name?: string; translation?: number[]; children?: number[] }>;
      skins: Array<{ joints: number[]; inverseBindMatrices: number }>;
    };
    const binStart = 20 + jsonLen + 8;
    const acc = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    const bv = json.bufferViews[acc.bufferView];
    const base = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    let finite = 0;
    for (let i = 0; i < Math.min(acc.count * 3, 300); i += 1) {
      const v = dv.getFloat32(base + i * 4, true);
      if (Number.isFinite(v) && Math.abs(v) < 2.5) finite += 1;
    }
    expect(finite).toBeGreaterThan(250);

    // Bind-поза: world-трансляция сустава (сумма локальных по иерархии) + IBM ≈ 0.
    const parentOf = new Map<number, number>();
    json.nodes.forEach((n, ni) => (n.children ?? []).forEach((c) => parentOf.set(c, ni)));
    const worldOf = (ni: number): [number, number, number] => {
      let x = 0;
      let y = 0;
      let z = 0;
      let cur: number | undefined = ni;
      while (cur != null) {
        const t = json.nodes[cur].translation ?? [0, 0, 0];
        x += t[0];
        y += t[1];
        z += t[2];
        cur = parentOf.get(cur);
      }
      return [x, y, z];
    };
    const skin = json.skins[0];
    const ibmAcc = json.accessors[skin.inverseBindMatrices];
    const ibmBv = json.bufferViews[ibmAcc.bufferView];
    const ibmBase = binStart + (ibmBv.byteOffset ?? 0) + (ibmAcc.byteOffset ?? 0);
    skin.joints.forEach((nodeIdx, ji) => {
      const [wx, wy, wz] = worldOf(nodeIdx);
      const tx = dv.getFloat32(ibmBase + ji * 64 + 48, true);
      const ty = dv.getFloat32(ibmBase + ji * 64 + 52, true);
      const tz = dv.getFloat32(ibmBase + ji * 64 + 56, true);
      expect(Math.abs(wx + tx)).toBeLessThan(1e-4);
      expect(Math.abs(wy + ty)).toBeLessThan(1e-4);
      expect(Math.abs(wz + tz)).toBeLessThan(1e-4);
    });

    // Зеркальные половины парных мышц скинятся к костям своей стороны (Left* при x<0, Right* при x>0).
    const muscle = json.meshes.find((m) => m.name === 'muscle_rectus_femoris');
    expect(muscle).toBeTruthy();
    const posAcc = json.accessors[muscle!.primitives[0].attributes.POSITION];
    const jntAcc = json.accessors[muscle!.primitives[0].attributes.JOINTS_0!];
    const posBv = json.bufferViews[posAcc.bufferView];
    const jntBv = json.bufferViews[jntAcc.bufferView];
    const posBase = binStart + (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
    const jntBase = binStart + (jntBv.byteOffset ?? 0) + (jntAcc.byteOffset ?? 0);
    let checked = 0;
    for (let v = 0; v < posAcc.count; v += 1) {
      const x = dv.getFloat32(posBase + v * 12, true);
      if (Math.abs(x) < 0.02) continue;
      const jointIdx = anatomy[jntBase + v * 4];
      const boneName = String(json.nodes[skin.joints[jointIdx]]?.name ?? '');
      if (x < 0) expect(boneName.startsWith('Left')).toBe(true);
      else expect(boneName.startsWith('Right')).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('retargeting model frame from frontal world landmarks has no 90° yaw', () => {
    const frontal = generateFrontalSquatTrack({ durationMs: 1000, fps: 10 });
    const wl = frontal.frames[0].worldLandmarks!;
    const model = modelLandmarksFromWorld(wl);
    expect(model[MP.LEFT_SHOULDER].x).toBeLessThan(-0.1);
    expect(model[MP.RIGHT_SHOULDER].x).toBeGreaterThan(0.1);
    expect(Math.abs(model[MP.LEFT_SHOULDER].z)).toBeLessThan(0.05);
    const qs = retargetPoseToQuaternions(model, { coords: 'MODEL' });
    const hipsQ = qs.get('Hips')!;
    // Hips restDir = +X (left→right); во фронтальной проекции совпадает → кватернион ≈ identity.
    expect(Math.abs(hipsQ.x) + Math.abs(hipsQ.y) + Math.abs(hipsQ.z)).toBeLessThan(0.1);
    expect(Math.abs(hipsQ.w)).toBeGreaterThan(0.99);
  });

  it('frontend plane: asymmetry defect fires and sagittal ROM is excluded from total (no false 0)', () => {
    const samples = [0, 25, 50, 75, 100].map((phasePct) => ({
      phasePct,
      barDriftCm: 0,
      barVyMps: phasePct < 50 ? -0.4 : 0.4,
      kneeDeg: 160,
      hipDeg: 140,
      asymmetryPct: 12,
      kneeMomentNm: 120,
      hipMomentNm: 100,
    }));
    const defects = detectTechniqueDefects(SQUAT, samples, { planeView: 'FRONTAL' });
    expect(defects.some((d) => d.code === 'LATERAL_ASYMMETRY')).toBe(true);
    const score = computeTechniqueScore(SQUAT, samples, { planeView: 'FRONTAL' });
    expect(score.components.rom).toBe(100);
    expect(score.total).toBeGreaterThan(50);
    // Фронтальный синтетический трек больше не получает провал ROM из-за невидимых в плоскости углов.
    const frontal = generateFrontalSquatTrack({ durationMs: 2000, fps: 12 });
    const res = analyzeVideoSamples(frontal.frames, {
      exercise: SQUAT,
      anthropometry: ANTHRO,
      loadKg: 100,
      plane: 'FRONTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    expect(res.score.components.rom).toBeGreaterThan(90);
  });

  it('PL squat DOUBLE_MOVEMENT detector catches bar dip and re-rise after the bottom', () => {
    const samples = generatePowerliftingJudgeSamples('squat', 'good').map((s) => ({ ...s }));
    for (const s of samples) {
      if (s.tMs >= 2100 && s.tMs <= 2140 && typeof s.barYCm === 'number') s.barYCm -= 4;
    }
    const judged = judgePowerliftingLift({ lift: 'squat', samples });
    expect(judged.violations.some((v) => v.code === 'DOUBLE_MOVEMENT')).toBe(true);
    expect(judged.passed).toBe(false);
  });

  it('What-If respects exercise bar_position knobs and explicit barPosition overrides slug', () => {
    const front = getExerciseBySlug('front_squat')!;
    const rFront = optimizeWhatIf({ exercise: front, anthropometry: ANTHRO, goal: 'quadriceps', loadKg: 100 });
    expect(rFront.best.barPosition).toBe('FRONT');
    expect(rFront.recommendation).toContain('Front');
    // 8 уровней каблука × 3 постановки × 1 допустимое положение грифа = 24 кандидата.
    expect(rFront.candidatesEvaluated).toBe(24);

    const lowEx = getExerciseBySlug('barbell_back_squat_low_bar')!;
    // Явное положение грифа перекрывает slug-дефолт (high-bar 38°, front 26°).
    expect(torsoLeanDeg(lowEx, 1, 0, 'HIGH_BAR')).toBeCloseTo(38, 5);
    expect(torsoLeanDeg(lowEx, 1, 0, 'FRONT')).toBeCloseTo(26, 5);
    // Без явного barPosition срабатывает fallback по barAttach (rear delts → low bar 48°).
    expect(torsoLeanDeg(lowEx, 1, 0)).toBeCloseTo(48, 5);
    const high = simulateExerciseCurve({
      exercise: lowEx,
      anthropometry: ANTHRO,
      loadKg: 120,
      equipment: { barPosition: 'HIGH_BAR' },
      stepPct: 10,
    });
    const frontCurve = simulateExerciseCurve({
      exercise: lowEx,
      anthropometry: ANTHRO,
      loadKg: 120,
      equipment: { barPosition: 'FRONT' },
      stepPct: 10,
    });
    expect(Math.abs(high.peakL4l5MomentNm - frontCurve.peakL4l5MomentNm)).toBeGreaterThan(0.1);
  });

  it('exercise catalog applies stored/OTA config versions and falls back after clearing storage', () => {
    const cfg = JSON.parse(JSON.stringify(SQUAT)) as typeof SQUAT;
    cfg.id = 'ex_ota_catalog_test';
    cfg.slug = 'ota_catalog_squat';
    cfg.version = 99;
    cfg.name_ru = 'OTA каталог тест';
    saveExerciseConfigRecord(cfg);
    expect(getExerciseBySlug('ota_catalog_squat')?.version).toBe(99);
    expect(getExerciseBySlug('ota_catalog_squat')?.name_ru).toBe('OTA каталог тест');
    // Старая версия не перетирает актуальную встроенную конфигурацию.
    saveExerciseConfigRecord({ ...SQUAT, version: 0, name_ru: 'Устаревшая версия' });
    expect(getExerciseBySlug('barbell_back_squat_high_bar')?.name_ru).toBe(SQUAT.name_ru);
    localStorage.clear();
    expect(getExerciseBySlug('ota_catalog_squat')).toBeUndefined();
    expect(getExerciseBySlug('barbell_back_squat_high_bar')?.version).toBe(SQUAT.version);
  });
});
