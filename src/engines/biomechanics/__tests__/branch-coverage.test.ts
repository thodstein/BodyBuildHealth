/**
 * branch-coverage.test.ts — целевое покрытие веток ядра биомеханики (DoD-6 ≥ 85%):
 * проверяет граничные и альтернативные ветки archetype, closed-loop, dtw, exercises,
 * filters, glb, inverse-dynamics, matchmaker, sync, whatif и generateMultiRepFatigueSquatTrack.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultAnthropometry } from '../anthropometry';
import { buildArchetypeCard, measureFromPose, scanTwoPhotos, type ScanMeasurements } from '../archetype';
import {
  buildAutoregApplyPayload,
  buildClosedLoopContract,
  buildVolumeApplyPayload,
  closedLoopSummaryLines,
  readClosedLoopContract,
  saveClosedLoopContract,
} from '../closed-loop';
import { dtw, resampleToPhase, warpSeriesBToA } from '../dtw';
import {
  createCustomExercise,
  deleteCustomExercise,
  exportCatalogJson,
  getBuiltinCatalogInfo,
  getExerciseById,
  getExerciseBySlug,
  getExerciseCatalog,
  getExerciseOrSynthesizeBySlug,
  listCategories,
  listExercises,
  loadCustomExercises,
  saveCustomExercise,
  validateExerciseConfig,
} from '../exercises';
import {
  OneEuroFilter,
  invertMatrix,
  nonUniformSavitzkyGolayDerivatives,
  numericDerivative,
  oneEuroFilter2D,
  oneEuroFilterSeries,
  savitzkyGolayCoefficients,
  savitzkyGolayDerivatives,
} from '../filters';
import {
  RIG_MANIFEST,
  importUserGlb,
  isGlbBytes,
  readGlbJson,
  readGlbSummary,
  validateAnatomyGlb,
  validateGlbBufferLayout,
  validateRigManifest,
} from '../glb';
import {
  assessPelvicHipBiomechanics,
  computeAchillesSplit,
  computeFullSpineMoments,
  computeScapulothoracicRhythm,
} from '../inverse-dynamics';
import { MP } from '../kinematics';
import { buildExerciseSafetyForTarget, estimatedWorkingLoadKg, rankExercisesForTarget } from '../matchmaker';
import { analyzeVideoSamples } from '../cv-pipeline';
import {
  BiomechanicsSyncManager,
  createBiomechanicsSyncManager,
  sha256Hex,
  validateOtaManifest,
  verifySha256,
} from '../sync';
import { generateMultiRepFatigueSquatTrack } from '../synthetic-tracks';
import { buildBiomechanicsPdf, buildReportSvg } from '../export';
import {
  buildLoopSummary,
  compareSessions,
  computeVbtAutoregulation,
  exportBiomechBackup,
  importBiomechBackup,
  summarizeCurveForDiary,
} from '../store';
import {
  buildLiveVbtCues,
  depthFeedbackCue,
  liveGuardState,
  mergeThermalStatus,
  planMetronomeCues,
  planPlCompetitionCommands,
  thermalStatusFromLatency,
} from '../live';
import {
  disciplineColor,
  disciplineLabel,
  evaluateLengthenedPartials,
  judgePowerliftingLift,
  rateExerciseBiomechanics,
  analyzeWeightliftingLift,
  classifyTurnaround,
} from '../disciplines';
import {
  KalmanFilter2D,
  convertBarTrackToCm,
  scaleFromDisc,
  scaleFromHeight,
  scaleFromSegment,
  trackBarHybrid,
} from '../cv-bar-tracker';
import {
  clampSwingAngle,
  clampTwistAngle,
  decomposeSwingTwist,
  projectToSagittalPlane,
  retargetWorldLandmarksToRig,
  smoothRetargetQuaternions,
  solveTwoBoneIK,
} from '../kinematics';
import { simulateExerciseCurve } from '../simulator';
import { optimizeWhatIf } from '../whatif';
import type { ExerciseBiomechanicsConfig, PoseLandmark } from '../types';

function makeGlbBytes(jsonObj: unknown, binLen = 0): Uint8Array {
  const rawJson = typeof jsonObj === 'string' ? jsonObj : JSON.stringify(jsonObj);
  const enc = new TextEncoder().encode(rawJson);
  const paddedJsonLen = Math.ceil(enc.length / 4) * 4;
  const paddedBinLen = Math.ceil(binLen / 4) * 4;
  const totalLen = 12 + 8 + paddedJsonLen + (paddedBinLen > 0 ? 8 + paddedBinLen : 0);
  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, paddedJsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(enc, 20);
  for (let i = enc.length; i < paddedJsonLen; i++) out[20 + i] = 0x20;
  if (paddedBinLen > 0) {
    const off = 20 + paddedJsonLen;
    dv.setUint32(off, paddedBinLen, true);
    dv.setUint32(off + 4, 0x004e4942, true);
  }
  return out;
}

function makePose33(scale = 1): PoseLandmark[] {
  const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
  lm[MP.NOSE] = { x: 0.5, y: 0.12, z: 0, visibility: 0.99 };
  lm[MP.LEFT_SHOULDER] = { x: 0.4, y: 0.25, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_SHOULDER] = { x: 0.6, y: 0.25, z: 0, visibility: 0.99 };
  lm[MP.LEFT_ELBOW] = { x: 0.32, y: 0.38, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_ELBOW] = { x: 0.68, y: 0.38, z: 0, visibility: 0.99 };
  lm[MP.LEFT_WRIST] = { x: 0.24, y: 0.5, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_WRIST] = { x: 0.76, y: 0.5, z: 0, visibility: 0.99 };
  lm[MP.LEFT_HIP] = { x: 0.44, y: 0.52, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_HIP] = { x: 0.56, y: 0.52, z: 0, visibility: 0.99 };
  lm[MP.LEFT_KNEE] = { x: 0.44, y: 0.73 * scale, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_KNEE] = { x: 0.56, y: 0.73 * scale, z: 0, visibility: 0.99 };
  lm[MP.LEFT_ANKLE] = { x: 0.44, y: 0.94 * scale, z: 0, visibility: 0.99 };
  lm[MP.RIGHT_ANKLE] = { x: 0.56, y: 0.94 * scale, z: 0, visibility: 0.99 };
  return lm;
}

describe('Wave 5 — Multi-Rep Fatigue Squat Track (ТЗ §7.1, §7.4)', () => {
  it('generates deterministic 3-rep fatigue set triggering Velocity Loss and Fatigue Drift', () => {
    const tr = generateMultiRepFatigueSquatTrack({ reps: 3, fps: 15, loadKg: 120 });
    expect(tr.frames.length).toBeGreaterThan(80);
    expect(tr.meta.variant).toBe('fatigue_set');
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const res = analyzeVideoSamples(tr.frames, {
      exercise: squat,
      anthropometry: defaultAnthropometry({}),
      calibration: { mode: 'height', pixelHeight: 400 },
      discipline: 'POWERLIFTING',
      loadKg: 120,
    });
    expect(res.vbt.reps.length).toBeGreaterThanOrEqual(2);
    expect(res.vbt.velocityLossPct).toBeGreaterThan(5);
    expect(res.repAnalysis?.fatigueSummary.repCount).toBeGreaterThanOrEqual(2);
    expect(res.repAnalysis?.fatigueDrift.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Wave 5 — Branch coverage: archetype, dtw, filters', () => {
  it('archetype: all 5 archetype classes, worldLandmarks, degenerate & invalid inputs', () => {
    expect(measureFromPose([])).toBeNull();
    const zeroTorso = makePose33();
    zeroTorso[MP.LEFT_HIP] = { ...zeroTorso[MP.LEFT_SHOULDER] };
    zeroTorso[MP.RIGHT_HIP] = { ...zeroTorso[MP.RIGHT_SHOULDER] };
    expect(measureFromPose(zeroTorso)).toBeNull();

    const lm = makePose33();
    const mNorm = measureFromPose(lm, { imageWidth: 640, imageHeight: 480, heightCm: 180 });
    expect(mNorm).not.toBeNull();
    // Small vertical span fallback (nose == ankle)
    const flatSpan = makePose33();
    flatSpan[MP.NOSE] = { ...flatSpan[MP.LEFT_ANKLE] };
    expect(measureFromPose(flatSpan, { imageWidth: 640, imageHeight: 480 })).not.toBeNull();
    // worldLandmarks branch
    const mWorld = measureFromPose(lm, { worldLandmarks: lm });
    expect(mWorld).not.toBeNull();

    const base: ScanMeasurements = {
      heightCm: 178,
      thighCm: 44,
      shankCm: 42,
      torsoCm: 46,
      upperArmCm: 33,
      forearmCm: 26,
      shoulderWidthCm: 41,
      armSpanCm: 178,
      apeIndexRatio: 1.0,
      apeIndexCm: 0,
      femurToTorso: 0.95,
      tibiaToFemur: 0.95,
      humerusToTorso: 0.72,
    };
    expect(buildArchetypeCard(base).archetypeId).toBe('BALANCED');
    expect(
      buildArchetypeCard({ ...base, femurToTorso: 1.05, tibiaToFemur: 1.02, apeIndexRatio: 1.04 }).archetypeId,
    ).toBe('LONG_LEVER_QUAD');
    expect(
      buildArchetypeCard({ ...base, femurToTorso: 0.96, tibiaToFemur: 0.88, apeIndexRatio: 1.05 }).archetypeId,
    ).toBe('LONG_LEVER_BACK');
    expect(
      buildArchetypeCard({ ...base, femurToTorso: 0.82, tibiaToFemur: 1.02, apeIndexRatio: 0.96 }).archetypeId,
    ).toBe('SHORT_LEVER_QUAD');
    expect(
      buildArchetypeCard({ ...base, femurToTorso: 0.82, tibiaToFemur: 0.88, apeIndexRatio: 0.96 }).archetypeId,
    ).toBe('SHORT_LEVER_BACK');

    expect(scanTwoPhotos({ frontalLandmarks: [] })).toBeNull();
    const scanSingle = scanTwoPhotos({ frontalLandmarks: lm, frontalImageWidth: 640, frontalImageHeight: 480 });
    expect(scanSingle?.card.confidence).toBe(0.78);
    const scanDual = scanTwoPhotos({
      frontalLandmarks: lm,
      sagittalLandmarks: lm,
      frontalImageWidth: 640,
      frontalImageHeight: 480,
      sagittalImageWidth: 640,
      sagittalImageHeight: 480,
      sex: 'FEMALE',
      bodyWeightKg: 62,
    });
    expect(scanDual?.card.confidence).toBe(0.9);
  });

  it('dtw: empty, vector series, window constraint, warpSeriesBToA, resampleToPhase edge cases', () => {
    expect(dtw([], [1, 2]).distance).toBe(Infinity);
    const vecRes = dtw(
      [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
      [
        [0, 0],
        [0.5, 0.5],
        [1.5, 1.5],
        [2, 2],
      ],
      { window: 1 },
    );
    expect(vecRes.path.length).toBeGreaterThanOrEqual(3);
    expect(warpSeriesBToA([10, 20, 30, 40], vecRes).length).toBe(3);
    // Mixed type fallback branch
    expect(
      dtw(
        [1, 2],
        [
          [1, 2],
          [2, 3],
        ],
      ).distance,
    ).toBe(0);
    expect(resampleToPhase([], 5)).toEqual([0, 0, 0, 0, 0]);
    expect(resampleToPhase([7], 4)).toEqual([7, 7, 7, 7]);
    expect(resampleToPhase([0, 10], 3)).toEqual([0, 5, 10]);
  });

  it('filters: OneEuro edge cases, 2D filter, SG uniform/non-uniform, duplicate PTS, degenerate invertMatrix', () => {
    OneEuroFilter.reset();
    const f = new OneEuroFilter();
    expect(f.filter(Number.NaN, 0)).toBe(0);
    expect(f.filter(10, 0)).toBe(10);
    expect(f.filter(12, 0)).toBe(10); // non-increasing time
    expect(f.filter(12, 0.1)).toBeGreaterThan(10);
    f.reset();
    expect(oneEuroFilterSeries([1, 2, 3], [0, 0.033, 0.066]).length).toBe(3);
    const pts2d = oneEuroFilter2D([
      { tSec: 0, x: 0, y: 0 },
      { tSec: 0.05, x: 1, y: 2 },
    ]);
    expect(pts2d.length).toBe(2);

    const coeffs = savitzkyGolayCoefficients(5, 2);
    expect(coeffs.smooth.length).toBe(5);
    expect(savitzkyGolayDerivatives([], [])).toEqual([]);
    expect(nonUniformSavitzkyGolayDerivatives([], [])).toEqual([]);
    expect(nonUniformSavitzkyGolayDerivatives([0.5], [3.2])).toEqual([
      { tSec: 0.5, value: 3.2, velocity: 0, acceleration: 0 },
    ]);
    // Duplicate timestamps + non-finite values fallback
    const dup = nonUniformSavitzkyGolayDerivatives([1, 1, 1, Number.NaN], [5, 5, 5, Number.NaN], 1, 2);
    expect(dup[0].velocity).toBe(0);
    const numD = numericDerivative([0, 0, 1, 2], [0, 0, 2, 6]);
    expect(numD.velocity.length).toBe(4);
    // Singular matrix regularization path
    const inv = invertMatrix([
      [0, 0],
      [0, 0],
    ]);
    expect(inv.length).toBe(2);
  });
});

describe('Wave 5 — Branch coverage: closed-loop, exercises, glb, inverse-dynamics, matchmaker, whatif, sync', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('closed-loop: all VL brackets, legacy bundle heuristics, empty/populated contracts & storage', () => {
    const emptyContract = buildClosedLoopContract({
      sessionsCount: 0,
      avgScore: 0,
      weeklyBundleTonnageKg: {},
      scoreTrend: [],
      velocityTrend: [],
      autoregulation: null,
    });
    expect(buildVolumeApplyPayload(emptyContract)).toBeNull();
    expect(closedLoopSummaryLines(emptyContract).length).toBe(1);

    const richContract = buildClosedLoopContract({
      sessionsCount: 3,
      avgScore: 58,
      weeklyBundleTonnageKg: {
        legacy_quadriceps_x: 100,
        legacy_glute_x: 80,
        legacy_adductor_x: 50,
        legacy_femoris_x: 60,
        legacy_gastrocnemius_x: 40,
        legacy_pectoralis_x: 70,
        legacy_latissimus_x: 90,
        legacy_trapezius_x: 30,
        legacy_erector_x: 45,
        legacy_deltoideus_x: 55,
        legacy_triceps_brachii_x: 35,
        legacy_biceps_brachii_x: 25,
        legacy_unknown_x: 15,
        zero_bundle: 0,
      },
      scoreTrend: [55, 58, 60],
      velocityTrend: [0.4, 0.42, 0.45],
      autoregulation: { recommendedLoadKg: 95, recommendedRir: 3, deltaPct: -5, note: 'reduce' },
    });
    expect(richContract.rirShift).toBe(1);
    expect(buildVolumeApplyPayload(richContract)).not.toBeNull();
    expect(buildAutoregApplyPayload(richContract).kind).toBe('pri');
    expect(saveClosedLoopContract(richContract)).toBe(true);
    expect(readClosedLoopContract()?.sessionsCount).toBe(3);

    // Seed sessions for VL > 30, > 22, > 15, > 0 branches
    for (const vl of [35, 25, 18, 6, 0]) {
      localStorage.setItem(
        'he_biomech_video_sessions_v1',
        JSON.stringify([
          {
            id: `s_${vl}`,
            created_at: 1000 + vl,
            vbt_summary_json: JSON.stringify({ velocityLossPct: vl, estimated1RMKg: 140 }),
          },
        ]),
      );
      const c = buildClosedLoopContract({
        sessionsCount: 1,
        avgScore: 85,
        weeklyBundleTonnageKg: { vastus_lateralis: 200 },
        scoreTrend: [85],
        velocityTrend: [0.5],
        autoregulation: { recommendedLoadKg: 100, recommendedRir: 2, deltaPct: 0, note: 'ok' },
      });
      expect(closedLoopSummaryLines(c).length).toBe(3);
      expect(buildAutoregApplyPayload(c).label).toContain('объём');
    }
  });

  it('exercises: validation failures, custom builder overrides, filters, categories, OTA version override', () => {
    expect(getBuiltinCatalogInfo().count).toBeGreaterThanOrEqual(32);
    expect(listCategories().length).toBeGreaterThan(2);
    const squatId = getExerciseBySlug('barbell_back_squat_high_bar')!.id;
    expect(getExerciseById(squatId)).toBeTruthy();
    expect(getExerciseOrSynthesizeBySlug('nonexistent_machine_xyz_999').slug).toBeTruthy();
    const squatCat = getExerciseBySlug('barbell_back_squat_high_bar')!.category;
    expect(listExercises({ discipline: 'POWERLIFTING', plane: 'SAGITTAL', category: squatCat }).length).toBeGreaterThan(
      0,
    );

    expect(validateExerciseConfig(null).valid).toBe(false);
    expect(
      validateExerciseConfig({
        id: '',
        slug: '',
        name_ru: '',
        version: 0,
        planes: [],
        active_joints: [{ joint: 'UNKNOWN' as any, min_deg: 90, max_deg: 80, target_bottom_deg: 120 }],
        muscle_bundles: [{ bundle_id: '', pcsa_weight: 0, moment_arm_curve: [], length_tension_curve: [] } as any],
        scoring_weights: { trajectory: 0.5, safety: 0.5, rom: 0.5, load_distribution: 0.5, tempo_control: 0.5 },
        error_rules: { butt_wink_delta_deg: 0, max_shear_force_newtons: 0 } as any,
        kinematic_model: { jointCurves: [] } as any,
      }).issues.length,
    ).toBeGreaterThan(8);

    const custom = createCustomExercise({
      nameRu: 'Гакк-присед тест',
      baseSlug: 'barbell_back_squat_high_bar',
      loadType: 'CABLE_PULLEY',
      guideAngleDeg: 50,
      leverPivotCm: { x: -25, y: 30 },
      barAttach: 'UPPER_BACK',
      jointOverrides: [{ joint: 'KNEE', startDeg: 175, bottomDeg: 75, endDeg: 175 }],
      targetBundles: ['vastus_lateralis'],
    });
    saveCustomExercise(custom);
    expect(loadCustomExercises().length).toBe(1);
    expect(listExercises({ customOnly: true }).length).toBe(1);
    expect(exportCatalogJson()).toContain(custom.slug);
    expect(deleteCustomExercise(custom.id)).toBe(true);
    expect(deleteCustomExercise('missing_id')).toBe(false);

    // Malformed custom & stored OTA JSON fallback
    localStorage.setItem('he_biomech_custom_exercises_v1', '{bad json');
    expect(loadCustomExercises()).toEqual([]);
    localStorage.setItem('he_biomech_exercise_configs_v1', '[{"json_payload":"{bad"}]');
    expect(getExerciseCatalog().length).toBeGreaterThan(30);
  });

  it('glb: invalid containers, buffer layout bounds, primitive names, missing bundles, manifest validation', () => {
    expect(isGlbBytes(new Uint8Array(4))).toBe(false);
    expect(readGlbSummary(new Uint8Array(4))).toBeNull();
    expect(readGlbJson(new Uint8Array(4))).toBeNull();
    expect(readGlbSummary(makeGlbBytes('{broken json'))).toBeNull();
    expect(readGlbJson(makeGlbBytes('{broken json'))).toBeNull();

    // Valid container with bad bufferViews, bad accessors, primitive name, missing skin/PBR/textures
    const badGlb = makeGlbBytes(
      {
        asset: { version: '2.0', generator: 'test' },
        scenes: [{}],
        nodes: [{ name: 'sphere' }],
        meshes: [{ name: 'box', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 } }] }],
        buffers: [{ byteLength: 16 }],
        bufferViews: [{ byteOffset: 0, byteLength: 64 }],
        accessors: [
          { bufferView: 99, componentType: 5126, type: 'VEC3', count: 3 },
          { bufferView: 0, componentType: 9999, type: 'BAD', count: 3 },
          { bufferView: 0, componentType: 5126, type: 'VEC3', count: 10 },
        ],
      },
      16,
    );
    expect(isGlbBytes(badGlb)).toBe(true);
    expect(readGlbJson(badGlb)?.asset?.version).toBe('2.0');
    const layoutIssues = validateGlbBufferLayout(badGlb);
    expect(layoutIssues.length).toBeGreaterThanOrEqual(3);
    const val = importUserGlb(badGlb);
    expect(val.valid).toBe(false);
    expect(val.importable).toBe(false);
    expect(val.issues.some((i) => i.includes('примитивы'))).toBe(true);

    expect(validateAnatomyGlb(new Uint8Array(8)).valid).toBe(false);
    expect(validateRigManifest(RIG_MANIFEST).valid).toBe(true);
    expect(validateRigManifest(null as any).valid).toBe(false);
    expect(
      validateRigManifest({
        ...RIG_MANIFEST,
        rig: {
          root: 'missing_root',
          bones: [
            { name: 'b1', humanoid: 'Hips', parent: 'ghost_parent', mpFrom: -1, mpTo: 40 },
            { name: 'b1', humanoid: 'Spine', parent: null, mpFrom: 0, mpTo: 1 },
          ],
        },
        muscleBundles: [
          { bundleId: 'm1', mesh: 'mesh1', layer: 'BAD', groupId: 'g', joints: [] },
          { bundleId: 'm1', mesh: 'mesh1', layer: 'DEEP', groupId: 'g', joints: [] },
        ],
        mediapipeMapping: {},
      }).valid,
    ).toBe(false);
  });

  it('inverse-dynamics: Wave 3 Achilles/Scapula/PelvicHip/FullSpine warning & normal branches', () => {
    expect(computeAchillesSplit(15, 120).dominant).toBe('GASTROCNEMIUS');
    expect(computeAchillesSplit(95, 120).dominant).toBe('SOLEUS');
    expect(computeAchillesSplit(38, 120).dominant).toBe('BALANCED');

    expect(computeScapulothoracicRhythm(20, 0).status).toBe('NORMAL');
    expect(computeScapulothoracicRhythm(60, 3.6).status).toBe('SHRUG_WARNING');
    expect(computeScapulothoracicRhythm(110, 5.0).status).toBe('IMPINGEMENT_RISK');

    expect(assessPelvicHipBiomechanics(1, 80, 0).faiRisk).toBe('LOW');
    expect(assessPelvicHipBiomechanics(6, 110, 14).trendelenburgSeverity).toBe('MILD');
    const highFai = assessPelvicHipBiomechanics(10, 125, 22);
    expect(highFai.trendelenburgSeverity).toBe('MODERATE');
    expect(highFai.faiRisk).toBe('HIGH');

    const spineLow = computeFullSpineMoments({ l4l5MomentNm: 60, trunkLeanDeg: 10 });
    expect(spineLow.t1t12.kyphosisWarning).toBe(false);
    const spineHigh = computeFullSpineMoments({
      l4l5MomentNm: 320,
      l4l5CompressionN: 4200,
      l4l5ShearN: 1500,
      trunkLeanDeg: 55,
      thoracicKyphosisDeltaDeg: 18,
      cervicalFlexDeg: 35,
      bodyMassKg: 95,
      loadKg: 140,
    });
    expect(spineHigh.t1t12.kyphosisWarning).toBe(true);
    expect(spineHigh.c1c7.neckWarning).toBe(true);
    expect(spineHigh.noteEn).toContain('NIOSH');
  });

  it('matchmaker & whatif: all goals, rehab zones, load estimators & recommendation branches', () => {
    const anthro = defaultAnthropometry({});
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const bench = getExerciseBySlug('barbell_bench_press_flat')!;
    expect(estimatedWorkingLoadKg(squat, 80)).toBeGreaterThan(0);
    expect(estimatedWorkingLoadKg(bench, 80)).toBeGreaterThan(0);

    const checkAllZones = buildExerciseSafetyForTarget('vastus_lateralis', {
      active: true,
      zones: ['L4_L5', 'PATELLOFEMORAL', 'SHOULDER_IMPINGEMENT', 'ELBOW_LIGAMENTS'],
    });
    expect(checkAllZones(squat).length).toBeGreaterThan(0);
    const mmRehab = rankExercisesForTarget({
      targetBundleId: 'vastus_lateralis',
      anthropometry: anthro,
      restrictions: { active: true, zones: ['L4_L5', 'KNEE'] },
      limit: 5,
    });
    expect(mmRehab.results.length).toBeGreaterThan(0);
    expect(rankExercisesForTarget({ targetBundleId: 'nonexistent_bundle_zzz', anthropometry: anthro }).results).toEqual(
      [],
    );

    for (const goal of ['quadriceps', 'glutes', 'minimize_shear', 'offload_knee', 'power'] as const) {
      const r = optimizeWhatIf({
        exercise: squat,
        anthropometry: anthro,
        goal,
        loadKg: 120,
        rehabActive: goal === 'minimize_shear',
        rehabMaxShearN: goal === 'minimize_shear' ? 50 : 1200,
      });
      expect(r.recommendation.length).toBeGreaterThan(10);
    }
  });

  it('sync: SHA-256, OTA manifest validation, offline/disabled skip, applyOtaExercises & pushPendingReports', async () => {
    const hash = sha256Hex('abc');
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(verifySha256('abc', hash)).toBe(true);
    expect(verifySha256('abc', '0'.repeat(64))).toBe(false);

    expect(validateOtaManifest(null).valid).toBe(false);
    expect(validateOtaManifest({ version: 0, exercises: 'bad' }).valid).toBe(false);
    expect(validateOtaManifest({ version: 1, exercises: [{ slug: 'x', url: '/x', sha256: 'short' }] }).valid).toBe(
      false,
    );

    const disabledMgr = createBiomechanicsSyncManager({ settings: { enabled: false } });
    expect((await disabledMgr.fetchManifest()).skipped).toBe('disabled');
    expect((await disabledMgr.syncAll()).status.active).toBe(false);

    const validEx: ExerciseBiomechanicsConfig = {
      ...getExerciseBySlug('barbell_back_squat_high_bar')!,
      version: 99,
    };
    const validExJson = JSON.stringify(validEx);
    const validExHash = sha256Hex(validExJson);
    const manifestJson = JSON.stringify({
      version: 2,
      exercises: [
        { slug: validEx.slug, url: '/ota/ok.json', sha256: validExHash, version: 99 },
        { slug: 'bad_hash', url: '/ota/bad_hash.json', sha256: 'a'.repeat(64), version: 2 },
        { slug: 'bad_http', url: '/ota/404.json', sha256: 'b'.repeat(64), version: 2 },
      ],
    });

    const mgr: BiomechanicsSyncManager = createBiomechanicsSyncManager({
      settings: { enabled: true, videoBackupEnabled: true },
      transport: {
        isOnline: () => true,
        fetchText: async (url) => {
          if (url.includes('manifest')) return { ok: true, status: 200, text: manifestJson };
          if (url.includes('ok.json')) return { ok: true, status: 200, text: validExJson };
          if (url.includes('bad_hash')) return { ok: true, status: 200, text: '{"tampered":true}' };
          if (url.includes('404')) return { ok: false, status: 404, text: '' };
          if (url.includes('/sessions')) return { ok: true, status: 200, text: '{"ok":true}' };
          return { ok: false, status: 500, text: '' };
        },
      },
    });
    localStorage.setItem(
      'he_biomech_video_sessions_v1',
      JSON.stringify([
        {
          id: 'sync_s1',
          exercise_id: validEx.id,
          created_at: 1000,
          discipline_profile: 'POWERLIFTING',
          load_weight_kg: 100,
          total_score: 85,
          video_local_uri: 'local://vid.mp4',
          sub_scores_json: '{}',
          detected_errors_json: '[]',
          vbt_summary_json: '{}',
          muscle_load_summary_json: '{}',
          coach_verdict_json: '{}',
          sync_status: 'LOCAL_ONLY',
        },
      ]),
    );
    const synced = await mgr.syncAll();
    expect(synced.ota?.applied).toContain(validEx.slug);
    expect(synced.ota?.failed.length).toBe(2);
    expect(synced.reports?.synced).toBe(1);
    // Re-running OTA skips already up-to-date version
    const secondOta = await mgr.applyOtaExercises(JSON.parse(manifestJson));
    expect(secondOta.skipped).toContain(validEx.slug);
    mgr.setSettings({ enabled: false });
    expect(mgr.isOnline()).toBe(false);
  });

  it('store, live, disciplines & export: backup/restore, PL commands, rating variants & SVG/PDF', () => {
    // store.ts
    expect(computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 35 }).deltaPct).toBe(-7.5);
    expect(computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 24 }).deltaPct).toBe(-5);
    expect(computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 18 }).deltaPct).toBe(-2.5);
    expect(computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 4, estimated1RMKg: 100 }).deltaPct).toBe(
      2.5,
    );
    expect(computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 12 }).deltaPct).toBe(0);

    expect(compareSessions('missing_a', 'missing_b')).toBeNull();
    expect(importBiomechBackup('{bad')).toBe(false);
    expect(importBiomechBackup('[]')).toBe(false);
    expect(importBiomechBackup('{}')).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ schemaVersion: 99 }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ anthropometry: [{ user_id: 1 }] }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ sessions: [{ id: 1 }] }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ reps: [{ id: 1 }] }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ diary: [{ id: 1 }] }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ golden: { sessionId: 1 } }))).toBe(false);
    expect(importBiomechBackup(JSON.stringify({ exerciseConfigs: [{ id: 1 }] }))).toBe(false);
    const backup = exportBiomechBackup();
    expect(importBiomechBackup(backup)).toBe(true);
    expect(buildLoopSummary().sessionsCount).toBeGreaterThanOrEqual(0);

    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const curve = simulateExerciseCurve({
      exercise: squat,
      anthropometry: defaultAnthropometry({}),
      loadKg: 100,
      stepPct: 25,
    });
    expect(summarizeCurveForDiary(curve).peakKneeMomentNm).toBeGreaterThanOrEqual(0);

    // live.ts — PL commands across lifts & phases
    for (const slug of ['barbell_back_squat_high_bar', 'barbell_bench_press_flat', 'conventional_deadlift', 'curl']) {
      for (const phase of ['SETUP', 'DESCENDING', 'BOTTOM', 'PAUSE', 'ASCENDING', 'LOCKOUT', 'RACK'] as const) {
        const plan = planPlCompetitionCommands(slug, phase, {
          tMs: 1000,
          barStill: phase === 'SETUP',
          pauseMs: 200,
          minBenchPauseMs: 500,
          locale: phase === 'LOCKOUT' ? 'ru' : 'en',
        });
        expect(plan.phase).toBe(phase);
      }
    }
    expect(mergeThermalStatus('LIGHT', 'SEVERE')).toBe('SEVERE');
    expect(thermalStatusFromLatency(30, 60)).not.toBe('NONE');
    expect(liveGuardState({ thermalStatus: 'MODERATE', batteryPct: 10 }).inferenceFps).toBeLessThanOrEqual(20);
    expect(buildLiveVbtCues([{ mcvMps: 0.6 }, { mcvMps: 0.45 }], { targetVelocityLossPct: 20 }).stopAtRep).toBe(1);
    expect(buildLiveVbtCues([]).cues).toEqual([]);
    expect(planMetronomeCues(3, 8, { pauseSec: 1 }).length).toBeGreaterThan(0);
    expect(depthFeedbackCue(true, 1200).beep).toBe(true);
    expect(depthFeedbackCue(false, 1200).beep).toBe(false);

    // disciplines.ts — labels, colors & MuscleView rating across all archetypes
    for (const d of ['BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING'] as const) {
      expect(disciplineLabel(d).length).toBeGreaterThan(3);
      expect(disciplineColor(d)).toMatch(/^#/);
    }
    for (const slug of [
      'barbell_back_squat_high_bar',
      'barbell_bench_press_flat',
      'leg_press_45',
      'dumbbell_bench_press',
      'cable_lateral_raise',
      'pull_up_weighted',
      'bulgarian_split_squat',
      'snatch',
    ]) {
      const ex = getExerciseBySlug(slug);
      if (ex) {
        const rating = rateExerciseBiomechanics(ex);
        expect(rating.overall).toBeGreaterThanOrEqual(1);
        expect(rating.overall).toBeLessThanOrEqual(5);
      }
    }

    // export.ts — SVG & PDF RU/EN
    const summaryBase = {
      title: 'Тест отчёт',
      exerciseName: 'Присед',
      discipline: 'Пауэрлифтинг',
      totalScore: 84,
      grade: 'A',
      components: { trajectory: 85, safety: 82, rom: 88, loadDistribution: 80, tempo: 85 },
      verdict: { plus: 'Хорошая глубина', loss: 'Лёгкий дрейф', cue: 'Грудь выше' },
      vbt: { mcv: 0.52, pcv: 0.72, velocityLossPct: 12, rir: 2, oneRmKg: 140, reps: 3 },
      defects: [{ message: 'Лёгкий клевок таза', cue: 'Контроль таза', severity: 'warning' }],
      muscleHeat: [{ name: 'Quad', activationPct: 90, color: '#EF4444' }],
      generatedAt: 1735000000000,
    };
    expect(buildReportSvg(summaryBase, 'ru')).toContain('<svg');
    expect(buildReportSvg({ ...summaryBase, defects: [] }, 'en')).toContain('No critical defects found');
    expect(buildBiomechanicsPdf(summaryBase).byteLength).toBeGreaterThan(200);
  });

  it('Wave 6 — cv-bar-tracker, kinematics & disciplines edge branches', () => {
    // cv-bar-tracker.ts
    expect(scaleFromDisc(100, 450).cmPerPx).toBeCloseTo(0.45, 2);
    expect(scaleFromHeight(180, 400).cmPerPx).toBeGreaterThan(0);
    expect(scaleFromSegment(50, 100).cmPerPx).toBeCloseTo(2, 2);
    const kf = new KalmanFilter2D();
    expect(kf.predict(0.033).vx).toBe(0);
    kf.update(10, 20, 0.033);
    const pred = kf.predict(0.033);
    expect(Number.isFinite(pred.x)).toBe(true);
    const upd = kf.update(11, 21, 0.033, 0.9);
    expect(Number.isFinite(upd.x)).toBe(true);

    const gray = new Float32Array(32 * 32).fill(50);
    const track = trackBarHybrid(
      [
        { tMs: 0, gray, width: 32, height: 32 },
        { tMs: 33, gray, width: 32, height: 32 },
        { tMs: 66, gray, width: 32, height: 32 },
      ],
      { x: 16, y: 16, r: 4, source: 'TAP', confidence: 0.9 },
    );
    expect(track.points.length).toBe(3);
    const cmPts = convertBarTrackToCm(track.points, scaleFromSegment(10, 10).cmPerPx, {
      originXPx: 16,
      floorYPx: 30,
    });
    expect(cmPts.length).toBe(3);

    // kinematics.ts
    const lm = makePose33();
    expect(projectToSagittalPlane(lm).azimuthDeg).toBeGreaterThanOrEqual(0);
    const ik = solveTwoBoneIK({ x: 0, y: 0, z: 0 }, { x: 0.5, y: 0.2, z: 0 }, 0.4, 0.4, { x: 0, y: 0, z: 1 });
    expect(Number.isFinite(ik.joint.x)).toBe(true);
    const idQ = { x: 0, y: 0, z: 0, w: 1 };
    const st = decomposeSwingTwist({ x: 0, y: 0.3827, z: 0, w: 0.9239 }, { x: 0, y: 1, z: 0 });
    expect(st.twistAngleDeg).toBeGreaterThan(30);
    expect(clampTwistAngle(idQ, { x: 0, y: 1, z: 0 }, -20, 20).w).toBeCloseTo(1, 3);
    expect(clampSwingAngle({ x: 0.707, y: 0, z: 0, w: 0.707 }, { x: 0, y: 1, z: 0 }, 30).w).toBeGreaterThan(0);
    const qMap = new Map([['upper_arm_l', idQ]]);
    expect(smoothRetargetQuaternions(null, qMap).size).toBe(1);
    expect(smoothRetargetQuaternions({ upper_arm_l: idQ }, { upper_arm_l: idQ }, 0.35).upper_arm_l.w).toBeCloseTo(1, 3);
    const ret = retargetWorldLandmarksToRig(lm, { clampAllJoints: true });
    expect(ret.quaternions.size).toBeGreaterThan(0);

    // disciplines.ts
    expect(classifyTurnaround({ bounceAccelMps2: 12, pauseBottomMs: 0, velocityAtBottomMps: 0.05 }).type).toBe(
      'BOUNCE',
    );
    expect(classifyTurnaround({ bounceAccelMps2: 1.5, pauseBottomMs: 800, velocityAtBottomMps: 0.01 }).type).toBe(
      'PAUSE',
    );
    expect(classifyTurnaround({ bounceAccelMps2: 1.5, pauseBottomMs: 100 }).type).toBe('TOUCH_AND_GO');
    expect(
      evaluateLengthenedPartials({
        bottomThirdActivation: 0.7,
        bottomStretchNorm: 1.25,
        pauseMs: 600,
        bounceAccelMps2: 1.0,
        tempoContinuous: true,
      }).eligible,
    ).toBe(true);
    const squatJudge = judgePowerliftingLift({
      lift: 'squat',
      samples: [
        { tMs: 0, barYCm: 100, barVyMps: 0, kneeDeg: 170, hipYCm: 100, kneeYCm: 50 },
        { tMs: 1000, barYCm: 50, barVyMps: 0, kneeDeg: 95, hipYCm: 58, kneeYCm: 50 },
        { tMs: 2000, barYCm: 100, barVyMps: 0, kneeDeg: 170, hipYCm: 100, kneeYCm: 50 },
      ],
    });
    expect(squatJudge.verdict).toBe('NO_LIFT');
    const wl = analyzeWeightliftingLift({
      lift: 'snatch',
      loadKg: 100,
      bodyWeightKg: 80,
      heightCm: 178,
      samples: Array.from({ length: 12 }, (_, i) => ({
        tMs: i * 120,
        xCm: i === 6 ? 12 : 0,
        yCm: i < 8 ? 50 + i * 15 : 170 - (i - 8) * 6,
        elbowDeg: i === 3 ? 150 : 175,
        kneeDeg: 90 + i * 8,
        hipDeg: 80 + i * 9,
      })),
    });
    expect(wl.power.peakPowerW).toBeGreaterThanOrEqual(0);
  });
});
