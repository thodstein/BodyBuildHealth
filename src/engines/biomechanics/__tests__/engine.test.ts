import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MUSCLE_CATALOG,
  buildBundleCard,
  bundleVisibleInLayer,
  computeMuscleActivations,
  computeRelativeSharePct,
  geometryMultiplier,
  heatmapColor,
  heatmapRgb,
} from '../muscles';
import {
  createCustomExercise,
  getBuiltinCatalogInfo,
  getBuiltinExercises,
  getExerciseBySlug,
  listExercises,
  loadCustomExercises,
  saveCustomExercise,
  deleteCustomExercise,
  validateExerciseConfig,
} from '../exercises';
import { simulateExercise, simulateExerciseCurve, barTrajectoryCm, computeSixPointFootCop } from '../simulator';
import {
  buildCoachVerdict,
  computeTechniqueScore,
  detectKineticChainLeaks,
  detectTechniqueDefects,
  scoringWeightsFor,
  targetJointForJoint,
} from '../scoring';
import {
  analyzeWeightliftingFromCv,
  analyzeWeightliftingLift,
  classifyTurnaround,
  computeBbSessionReport,
  computeEffectiveTut,
  computeSmhIndex,
  evaluateLengthenedPartials,
  evaluatePlJudgeLights,
  generateRefereeCommands,
  judgePowerliftingLift,
  rateExerciseBiomechanics,
} from '../disciplines';
import {
  assessPelvicHipBiomechanics,
  computeAchillesSplit,
  computeFullSpineMoments,
  computeScapulothoracicRhythm,
} from '../inverse-dynamics';
import {
  ANATOMICAL_BONE_ROM_LIMITS,
  clampSwingAngle,
  clampTwistAngle,
  decomposeSwingTwist,
  quatFromAxisAngle,
  retargetWorldLandmarksToRig,
  smoothRetargetQuaternions,
  type Quat,
} from '../kinematics';
import {
  analyzeVbt,
  estimateOneRmFromVelocity,
  fitLoadVelocityRegression,
  momentumRatioPct,
  planCompetitionAttempts,
  predictRir,
  sfrIndex,
  stimulatingReps,
} from '../vbt';
import { optimizeWhatIf } from '../whatif';
import {
  evaluateFullBodySafeZone,
  evaluateSafeZoneFrames,
  resolveSafeZoneLimits,
  clampMobilityForRehab,
} from '../safe-zone';
import { FULL_BODY_JOINT_IDS } from '../full-body';
import { buildArchetypeCard, measureFromPose, scanTwoPhotos } from '../archetype';
import { rankExercisesForTarget, estimatedWorkingLoadKg } from '../matchmaker';
import {
  BIOMECH_SCHEMA_VERSION,
  STORE_KEYS,
  buildLoopSummary,
  clearGoldenReference,
  compareSessions,
  computeVbtAutoregulation,
  computeWeeklyBundleTonnage,
  exportBiomechBackup,
  getGoldenReference,
  importBiomechBackup,
  loadSessions,
  migrateBiomechStore,
  saveAnthropometryRecord,
  saveAnalysisSession,
  deleteSession,
  setGoldenReference,
  getSession,
} from '../store';
import {
  BiomechanicsSyncManager,
  sha256Hex,
  validateOtaManifest,
  verifySha256,
  createBiomechanicsSyncManager,
} from '../sync';
import {
  buildAnalysisTelemetryJson,
  buildBiomechanicsPdf,
  buildReportSvg,
  buildSideBySideCompare,
  buildSummaryFromAnalysis,
  buildTelemetryCsv,
  preferredVideoMime,
} from '../export';
import { RIG_MANIFEST, importUserGlb, validateAnatomyGlb, validateRigManifest, readGlbSummary } from '../glb';
import {
  analyzeDualProjection,
  buildLiveVbtCues,
  depthFeedbackCue,
  liveGuardState,
  planMetronomeCues,
  planPlCompetitionCommands,
  speakCueQueue,
} from '../live';
import { defaultAnthropometry } from '../anthropometry';
import {
  generateFrontalSquatTrack,
  generatePowerliftingJudgeSamples,
  generateSquatTrack,
  generateWeightliftingSamples,
  syntheticRetargetWorldLandmarks,
} from '../synthetic-tracks';
import { analyzeVideoSamples } from '../cv-pipeline';
import { getExerciseBySlug as getEx } from '../exercises';

const ROOT = process.cwd();

/** Минимальный RFC-4180-парсер строки CSV (кавычки/удвоенные кавычки) — для проверки колонок телеметрии. */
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

describe('exercise catalog & JSON schema (ТЗ 8.3, 10.1)', () => {
  it('bundles 64+ (69) deterministic offline configs, all valid', () => {
    const info = getBuiltinCatalogInfo();
    expect(info.count).toBeGreaterThanOrEqual(64);
    expect(getBuiltinExercises().length).toBe(69);
    const slugs = getBuiltinExercises().map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const ex of getBuiltinExercises()) {
      const v = validateExerciseConfig(ex);
      expect(v.issues, ex.slug).toEqual([]);
    }
  });

  it('covers BB machines, PL variations, WL movements and cable/pulley load source', () => {
    expect(getExerciseBySlug('leg_extension_machine')).toBeTruthy();
    expect(getExerciseBySlug('paused_back_squat')).toBeTruthy();
    expect(getExerciseBySlug('snatch')).toBeTruthy();
    expect(getExerciseBySlug('clean')).toBeTruthy();
    expect(getExerciseBySlug('split_jerk')).toBeTruthy();
    const pushdown = getExerciseBySlug('triceps_pushdown_cable')!;
    expect(pushdown.load_source.type).toBe('CABLE_PULLEY');
    expect(pushdown.load_source.pulley_origin_cm).toBeTruthy();
    expect(listExercises({ discipline: 'POWERLIFTING' }).length).toBeGreaterThanOrEqual(10);
    expect(MUSCLE_CATALOG.length).toBeGreaterThanOrEqual(30);
  });

  it('Custom Exercise Builder creates, saves, filters and deletes user presets', () => {
    localStorage.clear();
    const custom = createCustomExercise({
      nameRu: 'Гакк-машина 45° тест',
      baseSlug: 'barbell_back_squat_high_bar',
      loadType: 'LEVER_MACHINE',
      guideAngleDeg: 45,
      leverPivotCm: { x: -30, y: 20 },
      barAttach: 'SHOULDERS',
      jointOverrides: [{ joint: 'KNEE', startDeg: 170, bottomDeg: 80, endDeg: 170 }],
      targetBundles: ['vastus_lateralis', 'vastus_medialis', 'gluteus_maximus_superior'],
    });
    expect(custom.isCustom).toBe(true);
    expect(custom.slug.startsWith('custom_')).toBe(true);
    expect(custom.kinematic_model.pattern).toBe('squat');
    expect(custom.kinematic_model.guideAngleDeg).toBe(45);
    expect(validateExerciseConfig(custom).valid).toBe(true);
    saveCustomExercise(custom);
    expect(loadCustomExercises().some((e) => e.id === custom.id)).toBe(true);
    expect(listExercises({ customOnly: true }).length).toBe(1);
    expect(deleteCustomExercise(custom.id)).toBe(true);
    expect(loadCustomExercises().length).toBe(0);
  });
});

describe('muscle activation model, geometry modifiers & heatmap', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
  const a = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });

  it('computes bounded activations with mode, contribution and moment-arm curves', () => {
    const res = computeMuscleActivations({
      config: squat,
      jointMomentsNm: { KNEE: 220, HIP: 160, LUMBAR_L4_L5: 180, ANKLE: 80 },
      jointAnglesDeg: { KNEE: 90, HIP: 80, ANKLE: 85, LUMBAR_L4_L5: 174 },
      geometry: { stanceWidth: 'WIDE', footFlareDeg: 30, barPosition: 'HIGH_BAR' },
      angularVelocitiesDegPerSec: { KNEE: 40, HIP: 20 },
    });
    expect(res.ordered.length).toBeGreaterThan(5);
    for (const b of Object.values(res.bundles)) {
      expect(b.activation).toBeGreaterThanOrEqual(0);
      expect(b.activation).toBeLessThanOrEqual(1);
      expect(Number.isFinite(b.contributionNm)).toBe(true);
    }
    expect(res.bundles.vastus_lateralis.activation).toBeGreaterThan(0.2);
    expect(res.bundles.vastus_lateralis.mode).toBe('CONCENTRIC');
    expect(res.peakBundleId).toBeTruthy();
  });

  it('geometry modifiers deterministically change bundle load (stance/foot flare/grip/incline/pronation)', () => {
    expect(geometryMultiplier('adductor_magnus', squat.geometry_modifiers, { stanceWidth: 'WIDE' })).toBeCloseTo(
      1.25,
      6,
    );
    expect(geometryMultiplier('adductor_magnus', squat.geometry_modifiers, { stanceWidth: 'NARROW' })).toBeCloseTo(
      0.85,
      6,
    );
    expect(geometryMultiplier('gluteus_maximus_inferior', squat.geometry_modifiers, { footFlareDeg: 30 })).toBeCloseTo(
      1.15,
      6,
    );
    expect(geometryMultiplier('gluteus_maximus_inferior', squat.geometry_modifiers, { footFlareDeg: 0 })).toBeCloseTo(
      0.9,
      6,
    );
    expect(geometryMultiplier('triceps_brachii_lateralis', squat.geometry_modifiers, { gripWidthCm: 25 })).toBeCloseTo(
      1.2,
      6,
    );
    expect(
      geometryMultiplier('pectoralis_major_sternocostalis', squat.geometry_modifiers, { gripWidthCm: 85 }),
    ).toBeCloseTo(1.15, 6);
    expect(
      geometryMultiplier('pectoralis_major_clavicularis', squat.geometry_modifiers, { benchInclineDeg: 30 }),
    ).toBeCloseTo(1.35, 5);
    expect(
      geometryMultiplier('pectoralis_major_sternocostalis', squat.geometry_modifiers, { benchInclineDeg: 0 }),
    ).toBeCloseTo(1.2, 5);
    expect(
      geometryMultiplier('biceps_brachii_longum', squat.geometry_modifiers, { forearmRotation: 'SUPINATED' }),
    ).toBeCloseTo(1.3, 5);
    expect(geometryMultiplier('brachialis', squat.geometry_modifiers, { forearmRotation: 'PRONATED' })).toBeCloseTo(
      1.25,
      5,
    );
  });

  it('heatmap gradient matches ТЗ palette boundaries and bundle card has required fields', () => {
    expect(heatmapColor(0)).toBe('#334155');
    expect(heatmapColor(0.2)).toBe('#334155');
    expect(heatmapColor(0.45)).toBe('#0EA5E9');
    expect(heatmapColor(0.7)).toBe('#F59E0B');
    expect(heatmapColor(0.85)).toBe('#F97316');
    expect(heatmapColor(1)).toBe('#EF4444');
    expect(heatmapRgb(0.6)[0]).toBeGreaterThan(0);
    const card = buildBundleCard('vastus_lateralis', {
      activation: 0.84,
      peakActivation: 0.92,
      peakAngleDeg: 98,
      mode: 'CONCENTRIC',
      contributionNm: 62,
      normLength: 1.2,
    });
    expect(card?.activationPct).toBe(84);
    expect(card?.peakPct).toBe(92);
    expect(card?.nameLatin).toContain('vastus lateralis');
    expect(card?.contributionNm).toBe(62);
    expect(card?.infoRu.length).toBeGreaterThan(10);
    expect(bundleVisibleInLayer('DEEP', 1)).toBe(false);
    expect(bundleVisibleInLayer('DEEP', 2)).toBe(true);
    expect(bundleVisibleInLayer('SUPERFICIAL', 3)).toBe(false);
  });

  it('simulator: deterministic full curve, peak bundle, bar path, CoM, CoP and cable load', () => {
    const f1 = simulateExercise({
      exercise: squat,
      anthropometry: a,
      phasePct: 50,
      loadKg: 120,
      equipment: { barPosition: 'HIGH_BAR' },
    });
    const f2 = simulateExercise({
      exercise: squat,
      anthropometry: a,
      phasePct: 50,
      loadKg: 120,
      equipment: { barPosition: 'HIGH_BAR' },
    });
    expect(f1.bar.massKg).toBe(120);
    expect(f1.dynamics.l4l5.momentNm).toBeCloseTo(f2.dynamics.l4l5.momentNm, 9);
    expect(f1.dynamics.joints.KNEE.momentNm).toBeGreaterThan(0);
    expect(f1.com.totalMassKg).toBeCloseTo(82 + 120, 1);
    expect(f1.cop.alongFootPct).toBeGreaterThanOrEqual(0);
    expect(f1.cop.heelLoadPct + f1.cop.toeLoadPct).toBeCloseTo(100, 6);
    const curve = simulateExerciseCurve({ exercise: squat, anthropometry: a, loadKg: 120, stepPct: 5 });
    expect(curve.frames.length).toBe(21);
    expect(curve.peakKneeMomentNm).toBeGreaterThan(curve.frames[0].dynamics.joints.KNEE.momentNm);
    expect(curve.peakPfjN).toBeGreaterThan(0);
    expect(curve.peakL4l5ShearN).toBeGreaterThan(0);
    expect(curve.peakActivation?.activation).toBeGreaterThan(0.2);
    // В нижней точке гриф ниже, чем в стартовой.
    expect(f1.pose.barHeightCm).toBeLessThan(
      simulateExercise({ exercise: squat, anthropometry: a, phasePct: 0, loadKg: 120 }).pose.barHeightCm - 20,
    );
    // Траектория и Cable-источник.
    const traj = barTrajectoryCm({ exercise: squat, anthropometry: a, loadKg: 120, stepPct: 25 });
    expect(traj.length).toBe(5);
    expect(traj.every((p) => Number.isFinite(p.yCm))).toBe(true);
    const cable = getEx('triceps_pushdown_cable')!;
    const cableFrame = simulateExercise({ exercise: cable, anthropometry: a, phasePct: 50, loadKg: 30 });
    expect(cableFrame.loadSourceType).toBe('CABLE_PULLEY');
    expect(Math.hypot(cableFrame.bar.forceDirection.x, cableFrame.bar.forceDirection.y)).toBeCloseTo(1, 5);
    // Увеличение веса увеличивает моменты.
    const heavy = simulateExercise({ exercise: squat, anthropometry: a, phasePct: 50, loadKg: 170 });
    expect(heavy.dynamics.l4l5.momentNm).toBeGreaterThan(f1.dynamics.l4l5.momentNm);
    // Модификатор постановки ног меняет активацию приводящей.
    const wide = simulateExercise({
      exercise: squat,
      anthropometry: a,
      phasePct: 50,
      loadKg: 120,
      equipment: { stanceWidth: 'WIDE' },
    });
    const narrow = simulateExercise({
      exercise: squat,
      anthropometry: a,
      phasePct: 50,
      loadKg: 120,
      equipment: { stanceWidth: 'NARROW' },
    });
    expect(wide.activations.bundles.adductor_magnus.activation).toBeGreaterThanOrEqual(
      narrow.activations.bundles.adductor_magnus.activation,
    );
  });
});

describe('scoring 0–100, defects and coach verdict (ТЗ 6.4)', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
  const baseSamples = Array.from({ length: 21 }, (_, i) => {
    const p = i * 5;
    const t = p <= 50 ? p / 50 : (100 - p) / 50;
    const flex = Math.sin((t * Math.PI) / 2);
    return {
      phasePct: p,
      barDriftCm: p === 50 ? 1.2 : 0.4,
      barVyMps: p < 50 ? -0.25 : p > 50 ? 0.3 : 0,
      barAyMps2: 0.5,
      kneeDeg: 175 - 110 * flex,
      hipDeg: 170 - 100 * flex,
      ankleDeg: 110 - 30 * flex,
      lumbarDeg: 178 - 6 * flex,
      lumbarDeltaDeg: 0,
      kneeValgusDeg: 1,
      heelLiftCm: 0,
      shearN: 900,
      compressionN: 3000,
      hipMomentNm: 150 * flex,
      kneeMomentNm: 200 * flex,
    };
  });

  it('uses discipline-specific weights summing to 1 and returns A-grade for clean sample', () => {
    for (const d of ['BODYBUILDING', 'POWERLIFTING', 'WEIGHTLIFTING'] as const) {
      const w = scoringWeightsFor(d);
      const sum = w.trajectory + w.safety + w.rom + w.loadDistribution + w.tempo;
      expect(sum).toBeCloseTo(1, 6);
    }
    expect(scoringWeightsFor('BODYBUILDING').loadDistribution).not.toBe(
      scoringWeightsFor('POWERLIFTING').loadDistribution,
    );
    const score = computeTechniqueScore(squat, baseSamples, {
      discipline: 'BODYBUILDING',
      planeView: 'SAGITTAL',
      tempo: { eccentricSec: 3, bounceAccelMps2: 1 },
    });
    expect(score.total).toBeGreaterThanOrEqual(85);
    expect(score.components.trajectory).toBeGreaterThan(90);
    expect(score.verdict.plus.length).toBeGreaterThan(5);
    expect(score.verdict.loss.length).toBeGreaterThan(5);
    expect(score.verdict.cue.length).toBeGreaterThan(5);
    expect(['A', 'B']).toContain(score.grade);
  });

  it('detects Butt Wink, Knee Valgus (frontal only), Heel Lift and excessive shear; frontal metrics N/A in sagittal', () => {
    const bad = baseSamples.map((s) => ({
      ...s,
      lumbarDeltaDeg: s.phasePct >= 45 && s.phasePct <= 60 ? 10 : 0,
      heelLiftCm: s.phasePct === 50 ? 2.4 : 0,
      shearN: s.phasePct === 50 ? 2100 : 800,
      kneeValgusDeg: 8,
    }));
    const sag = detectTechniqueDefects(squat, bad, { planeView: 'SAGITTAL' });
    expect(sag.map((d) => d.code)).toContain('BUTT_WINK');
    expect(sag.map((d) => d.code)).toContain('HEEL_LIFT');
    expect(sag.map((d) => d.code)).toContain('EXCESSIVE_SHEAR');
    expect(sag.map((d) => d.code)).not.toContain('KNEE_VALGUS'); // N/A для сагиттальной съёмки
    const front = detectTechniqueDefects(squat, bad, { planeView: 'FRONTAL' });
    expect(front.map((d) => d.code)).toContain('KNEE_VALGUS');
    expect(front.map((d) => d.code)).not.toContain('BUTT_WINK');
    const badScore = computeTechniqueScore(squat, bad, { discipline: 'BODYBUILDING', planeView: 'SAGITTAL' });
    expect(badScore.components.safety).toBeLessThan(80);
    expect(badScore.total).toBeLessThan(95);
    expect(badScore.defects.some((d) => d.severity === 'danger' || d.severity === 'warning')).toBe(true);
    expect(badScore.verdict.loss).toMatch(/Butt Wink|Отрыв|Сдвиг|Клевок/);
  });

  it('coach verdict is deterministic and carries 3 actionable points', () => {
    const v = buildCoachVerdict({
      components: { trajectory: 95, safety: 70, rom: 90, loadDistribution: 80, tempo: 85 },
      weights: scoringWeightsFor('POWERLIFTING'),
      defects: [
        {
          code: 'KNEE_VALGUS',
          severity: 'warning',
          value: 7,
          threshold: 5,
          message: 'Вальгус 7°',
          cue: 'Раскрывай колени по линии носков',
          segment: 'KNEE',
        },
      ],
      discipline: 'POWERLIFTING',
      samples: baseSamples,
    });
    expect(v.cue).toContain('колени');
    expect(v.loss).toContain('Вальгус');
    expect(v.plus).toContain('траектория');
  });
});

describe('discipline profiles (BB / PL / WL, ТЗ 10)', () => {
  it('BB: SMH index, pause vs bounce, Effective TUT, Lengthened Partials, SFR, stimulating reps', () => {
    const smh = computeSmhIndex(
      Array.from({ length: 20 }, (_, i) => ({
        phasePct: i * 5,
        timestampMs: i * 200,
        activation: 0.8,
        normLength: i >= 8 && i <= 14 ? 1.3 : 0.95,
        momentNm: 150 + (i >= 8 ? 30 : 0),
      })),
      0.7,
    );
    expect(smh.smhIndex).toBeGreaterThan(10);
    expect(smh.stretchSec).toBeGreaterThan(0.5);
    expect(smh.zone).toBe('STRETCHED');
    const pause = classifyTurnaround({ pauseBottomMs: 700, bounceAccelMps2: 1.5, velocityAtBottomMps: 0.01 });
    expect(pause.type).toBe('PAUSE');
    expect(pause.stretchBonus).toBeGreaterThan(0);
    const bounce = classifyTurnaround({ pauseBottomMs: 100, bounceAccelMps2: 8 });
    expect(bounce.type).toBe('BOUNCE');
    expect(bounce.penalty).toBeLessThan(0);
    const tut = computeEffectiveTut(
      Array.from({ length: 11 }, (_, i) => ({
        phasePct: i * 10,
        timestampMs: i * 200,
        activation: 0.8,
        jointAngleDeg: i > 7 && i < 10 ? 170 : 100,
      })),
    );
    expect(tut.effectiveTutSec).toBeGreaterThan(1);
    expect(tut.deadZoneSec).toBeGreaterThan(0.3);
    const partials = evaluateLengthenedPartials({
      bottomThirdActivation: 0.8,
      bottomStretchNorm: 1.3,
      pauseMs: 600,
      bounceAccelMps2: 1,
      tempoContinuous: true,
    });
    expect(partials.eligible).toBe(true);
    expect(partials.bonus).toBeGreaterThan(0);
    expect(partials.missingLockoutPenalty).toBe(0);
    expect(sfrIndex(80, 4000)).toBeCloseTo(20, 2);
    expect(
      momentumRatioPct({
        trunkInertiaKgM2: 1,
        trunkAlphaRadS2: 1,
        barMassKg: 100,
        barAccelInitMps2: 1,
        barLeverArmM: 0.3,
        totalMomentNm: 300,
      }),
    ).toBeGreaterThan(10);
  });

  it('PL: virtual judge handles squat depth, bench pause/glute, deadlift hitching', () => {
    const goodSquat = judgePowerliftingLift({
      lift: 'squat',
      samples: generatePowerliftingJudgeSamples('squat', 'good'),
    });
    expect(goodSquat.verdict).toBe('GOOD_LIFT');
    expect(goodSquat.lights).toEqual([true, true, true]);
    const badSquat = judgePowerliftingLift({
      lift: 'squat',
      samples: generatePowerliftingJudgeSamples('squat', 'fault'),
    });
    expect(badSquat.verdict).toBe('NO_LIFT');
    expect(badSquat.violations.some((v) => v.code === 'NO_DEPTH')).toBe(true);
    const goodBench = judgePowerliftingLift({
      lift: 'bench',
      samples: generatePowerliftingJudgeSamples('bench', 'good'),
    });
    expect(goodBench.verdict).toBe('GOOD_LIFT');
    const badBench = judgePowerliftingLift({
      lift: 'bench',
      samples: generatePowerliftingJudgeSamples('bench', 'fault'),
    });
    expect(badBench.verdict).toBe('NO_LIFT');
    expect(badBench.violations.some((v) => v.code === 'NO_PAUSE' || v.code === 'GLUTE_LIFT')).toBe(true);
    const goodDl = judgePowerliftingLift({
      lift: 'deadlift',
      samples: generatePowerliftingJudgeSamples('deadlift', 'good'),
    });
    expect(goodDl.verdict).toBe('GOOD_LIFT');
    const badDl = judgePowerliftingLift({
      lift: 'deadlift',
      samples: generatePowerliftingJudgeSamples('deadlift', 'fault'),
    });
    expect(badDl.verdict).toBe('NO_LIFT');
    expect(badDl.violations.some((v) => v.code === 'HITCHING')).toBe(true);
    const cmds = generateRefereeCommands(generatePowerliftingJudgeSamples('bench', 'good'), 'bench');
    expect(cmds.map((c) => c.command)).toEqual(expect.arrayContaining(['Start', 'Press', 'Rack']));
  });

  it('PL: LVP regression, 1RM day estimation and competition attempts', () => {
    const pts = [
      { loadKg: 100, velocityMps: 0.72 },
      { loadKg: 140, velocityMps: 0.5 },
      { loadKg: 170, velocityMps: 0.32 },
    ];
    const reg = fitLoadVelocityRegression(pts);
    expect(reg.valid).toBe(true);
    expect(reg.slope).toBeLessThan(0);
    const est = estimateOneRmFromVelocity(170, 0.32, 0.25, { points: pts });
    expect(est.method).toBe('LVP');
    expect(est.oneRmKg).toBeGreaterThan(170);
    const plan = planCompetitionAttempts(est.oneRmKg);
    expect(plan.attemptsKg[0]).toBeLessThan(plan.attemptsKg[1]);
    expect(plan.attemptsKg[2]).toBeGreaterThanOrEqual(plan.attemptsKg[1]);
    // Одиночная оценка без LVP-точек.
    const single = estimateOneRmFromVelocity(100, 0.5, 0.25);
    expect(single.method).toBe('VELOCITY_SINGLE');
    expect(single.oneRmKg).toBeGreaterThan(100);
  });

  it('WL: 5 phases, bar loop, early arm bend, catch drop, press-out, power and split jerk dip', () => {
    const ideal = analyzeWeightliftingLift({
      lift: 'snatch',
      samples: generateWeightliftingSamples('ideal'),
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(ideal.phases.length).toBe(5);
    expect(ideal.power.peakPowerW).toBeGreaterThan(500);
    expect(ideal.power.secondPullPeakPowerWkg).toBeGreaterThan(1);
    expect(ideal.peakHeightCm).toBeGreaterThan(120);
    expect(ideal.earlyArmBendViolation).toBe(false);
    const loop = analyzeWeightliftingLift({
      lift: 'snatch',
      samples: generateWeightliftingSamples('bar_loop'),
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(loop.barLoopCm).toBeGreaterThan(6);
    expect(loop.violations.some((v) => v.code === 'BAR_LOOP')).toBe(true);
    const early = analyzeWeightliftingLift({
      lift: 'snatch',
      samples: generateWeightliftingSamples('early_arm_bend'),
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(early.earlyArmBendViolation).toBe(true);
    const drop = analyzeWeightliftingLift({
      lift: 'snatch',
      samples: generateWeightliftingSamples('catch_drop'),
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(drop.catchDropCm).toBeGreaterThan(12);
    expect(drop.violations.some((v) => v.code === 'CATCH_DROP')).toBe(true);
    const press = analyzeWeightliftingLift({
      lift: 'split_jerk',
      samples: generateWeightliftingSamples('press_out'),
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(press.pressOutViolation || press.violations.some((v) => v.code === 'PRESS_OUT')).toBe(true);
    expect(press.splitJerk?.dipDepthCm).toBeGreaterThan(0);
  });

  it('VBT: segmentation, MCV/PCV, sticking point, velocity loss, RIR, 1RM, power & VFR robustness', () => {
    // Синтетический ряд из 3 повторений с VFR-метками.
    const dts = [16.7, 33.3, 8.3, 16.7, 33.3];
    const samples: Array<{ tMs: number; xCm: number; yCm: number }> = [];
    let t = 0;
    let di = 0;
    const add = (y: number) => {
      samples.push({ tMs: t, xCm: 1 + 0.5 * Math.sin(t / 400), yCm: y });
      t += dts[di++ % dts.length];
    };
    for (let k = 0; k < 3; k++) {
      const amp = 55 - k * 5;
      for (let i = 0; i <= 40; i++) add(22 + amp * (0.5 - 0.5 * Math.cos((Math.PI * i) / 40)));
      for (let i = 0; i <= 12; i++) add(22 + 0.5 * (1 - Math.cos((Math.PI * i) / 12)));
      for (let i = 0; i <= 12; i++) add(22 + 0.5 * (1 - Math.cos((Math.PI * i) / 12)));
    }
    const vbt = analyzeVbt(samples, { loadKg: 100, bodyWeightKg: 82, exerciseSlug: 'squat' });
    expect(vbt.frameCount).toBe(samples.length);
    // Разделение по кадрам: первый кадр dt = 0, далее фактические PTS.
    expect(vbt.reps.length).toBeGreaterThanOrEqual(2);
    if (vbt.reps.length >= 2) {
      expect(vbt.reps[0].mcvMps).toBeGreaterThan(vbt.reps[1].mcvMps);
      expect(vbt.reps[0].concentricMs).toBeGreaterThan(0);
      expect(vbt.reps[0].peakPowerW).toBeGreaterThan(0);
      expect(vbt.velocityLossPct).toBeGreaterThan(0);
      expect(vbt.estimated1RMKg).toBeGreaterThan(100);
      expect(predictRir(vbt.velocityLossPct)).toBeGreaterThanOrEqual(0);
    }
    expect(stimulatingReps([{ ...({} as any), mcvMps: 0.6 }, { mcvMps: 0.5 }, { mcvMps: 0.3 }] as any, 25)).toBe(2);
  });
});

describe('What-If optimizer, Safe Zone, archetype & matchmaker (ТЗ 7)', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
  const a = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });

  it('What-If searches deterministic grid and improves objective; respects Safe Zone', () => {
    const res = optimizeWhatIf({
      exercise: squat,
      anthropometry: a,
      goal: 'quadriceps',
      loadKg: 120,
      equipment: { heelElevationCm: 0, stanceWidth: 'SHOULDER_WIDTH', barPosition: 'HIGH_BAR' },
    });
    expect(res.candidatesEvaluated).toBeGreaterThanOrEqual(8 * 3);
    expect(Number.isFinite(res.best.score)).toBe(true);
    expect(res.best.score).toBeGreaterThan(0);
    expect(res.deltas.quadActivationDeltaPct).toBeGreaterThanOrEqual(0);
    expect(res.recommendation).toContain('Каблук');
    expect(res.ghost.hipLeverDeltaCm).toBeCloseTo(res.deltas.l4l5LeverDeltaCm, 6);
    // Положение грифа (High/Low/Front) реально меняет наклон корпуса и механику моментов.
    const high = simulateExerciseCurve({
      exercise: squat,
      anthropometry: a,
      loadKg: 120,
      equipment: { barPosition: 'HIGH_BAR' },
      stepPct: 10,
    });
    const low = simulateExerciseCurve({
      exercise: squat,
      anthropometry: a,
      loadKg: 120,
      equipment: { barPosition: 'LOW_BAR' },
      stepPct: 10,
    });
    expect(Math.abs(low.peakL4l5MomentNm - high.peakL4l5MomentNm)).toBeGreaterThan(0.5);
    expect(Math.abs(low.peakL4l5ShearN - high.peakL4l5ShearN)).toBeGreaterThan(1);
    const shear = optimizeWhatIf({ exercise: squat, anthropometry: a, goal: 'minimize_shear', loadKg: 140 });
    expect(shear.best.metrics.peakL4l5ShearN).toBeLessThanOrEqual(shear.baseline.peakL4l5ShearN + 1e-6);
    const safe = optimizeWhatIf({
      exercise: squat,
      anthropometry: a,
      goal: 'glutes',
      loadKg: 140,
      rehabActive: true,
      rehabMaxShearN: 1200,
    });
    expect(safe.recommendation).toContain('Safe Zone');
    if (safe.safeCandidates > 0) {
      expect(safe.best.metrics.peakL4l5ShearN).toBeLessThanOrEqual(1200);
      expect(safe.best.safe).toBe(true);
    } else {
      // Нет безопасных вариантов — рекомендация обязана честно сообщать об этом.
      expect(safe.recommendation).toMatch(/безопасных вариантов.*нет/);
      expect(safe.best.safe).toBe(false);
    }
  });

  it('Safe Zone tightens limits by pathology zone and flags dangerous phases', () => {
    const limits = resolveSafeZoneLimits(squat, { zones: ['L4_L5', 'PATELLOFEMORAL'], active: true });
    expect(limits.maxShearForceRehabN).toBeLessThanOrEqual(1200);
    expect(limits.maxKneeFlexionRehabDeg).toBeLessThanOrEqual(95);
    const curve = simulateExerciseCurve({ exercise: squat, anthropometry: a, loadKg: 160, stepPct: 10 });
    const evalOff = evaluateSafeZoneFrames(squat, curve.frames, { zones: ['L4_L5'], active: false });
    expect(evalOff.active).toBe(false);
    const evalOn = evaluateSafeZoneFrames(squat, curve.frames, { zones: ['L4_L5', 'PATELLOFEMORAL'], active: true });
    expect(evalOn.active).toBe(true);
    expect(evalOn.flags.length).toBeGreaterThan(0);
    expect(evalOn.passed).toBe(false);
    expect(evalOn.advice.length).toBeGreaterThan(0);
    const mobility = clampMobilityForRehab(
      { ankleDorsiflexionDeg: 30, hipFlexionMaxDeg: 130, thoracicShoulderMobilityDeg: 150 },
      { zones: ['KNEE'], active: true },
    );
    expect(mobility.hipFlexionMaxDeg).toBeLessThanOrEqual(100);
  });

  it('archetype card from 2-photo pose scan computes Ape Index and recommendations', () => {
    const lm = syntheticRetargetWorldLandmarks(140);
    const m = measureFromPose(lm, { heightCm: 178, worldLandmarks: lm });
    expect(m).not.toBeNull();
    expect(m!.torsoCm).toBeGreaterThan(20);
    expect(m!.apeIndexRatio).toBeGreaterThan(0.7);
    const card = buildArchetypeCard(m!, 'CV_CALIBRATED', 0.9);
    expect(card.archetypeId).toBeTruthy();
    expect(card.recommendations.stanceWidth.length).toBeGreaterThan(5);
    const scan = scanTwoPhotos({
      frontalLandmarks: lm,
      frontalWorldLandmarks: lm,
      sagittalLandmarks: lm,
      sagittalWorldLandmarks: lm,
      heightCm: 178,
      sex: 'MALE',
      bodyWeightKg: 82,
    });
    expect(scan?.anthropometry.source).toBe('CV_CALIBRATED');
    expect(scan?.card.confidence).toBeGreaterThan(0.7);
  });

  it('Matchmaker ranks exercises for target bundle, adds SFR/SMH and respects rehab filtering', () => {
    const res = rankExercisesForTarget({
      targetBundleId: 'vastus_lateralis',
      anthropometry: a,
      discipline: 'BODYBUILDING',
      limit: 8,
    });
    expect(res.results.length).toBeGreaterThan(2);
    expect(res.results[0].targetPeakActivationPct).toBeGreaterThan(0);
    expect(res.results[0].smhIndex).toBeGreaterThanOrEqual(0);
    expect(res.results[0].preset.note.length).toBeGreaterThan(5);
    for (let i = 1; i < res.results.length; i++)
      expect(res.results[i - 1].score).toBeGreaterThanOrEqual(res.results[i].score);
    const rehab = rankExercisesForTarget({
      targetBundleId: 'vastus_lateralis',
      anthropometry: a,
      restrictions: { active: true, zones: ['PATELLOFEMORAL'] },
      limit: 8,
    });
    expect(rehab.note).toContain('Safe Zone');
    expect(estimatedWorkingLoadKg(squat, 80)).toBeGreaterThan(30);
  });
});

describe('local store, closed-loop, sync, export and GLB contract (ТЗ 8, 7.6, 7.8, 4.2)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function makeAnalysis() {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const track = generateSquatTrack({ variant: 'ideal', durationMs: 4000, fps: 15 });
    return analyzeVideoSamples(track.frames, {
      exercise: squat,
      anthropometry: defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82 }),
      loadKg: 100,
      discipline: 'BODYBUILDING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
  }

  it('migrates store schema, saves anthropometry and atomically stores session + reps', () => {
    const mig = migrateBiomechStore();
    expect(mig.migrated).toBe(true);
    expect(Number(localStorage.getItem(STORE_KEYS.schemaVersion))).toBe(BIOMECH_SCHEMA_VERSION);
    saveAnthropometryRecord({
      anthropometry: { ...defaultAnthropometry({ heightCm: 180, bodyWeightKg: 84 }), source: 'MANUAL' },
      mobility: { ankleDorsiflexionDeg: 25, hipFlexionMaxDeg: 120, thoracicShoulderMobilityDeg: 150 },
    });
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const analysis = makeAnalysis();
    const saved = saveAnalysisSession({
      result: analysis,
      exercise: squat,
      videoLocalUri: 'content://media/external/video/1',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 100,
      equipment: { belt: true },
      workoutLogId: 'wl_1',
    });
    expect(saved.session.frame_timestamps_mode).toBe('PTS_VFR');
    expect(saved.session.total_score).toBeGreaterThan(0);
    expect(saved.reps.length).toBe(analysis.vbt.reps.length);
    expect(getSession(saved.session.id)?.reps.length).toBe(saved.reps.length);
    expect(loadSessions().length).toBe(1);
    // Golden reference.
    expect(setGoldenReference(saved.session.id)).toBe(true);
    expect(getGoldenReference()?.sessionId).toBe(saved.session.id);
    clearGoldenReference();
    expect(getGoldenReference()).toBeNull();
    // Closed-loop.
    const tonnage = computeWeeklyBundleTonnage(Date.now() - 86400000);
    expect(Object.keys(tonnage).length).toBeGreaterThan(0);
    const loop = buildLoopSummary();
    expect(loop.sessionsCount).toBe(1);
    expect(loop.scoreTrend.length).toBe(1);
    expect(loop.autoregulation?.recommendedLoadKg).toBeGreaterThan(0);
    const auto = computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: 28 });
    expect(auto.recommendedLoadKg).toBeLessThan(100);
    expect(auto.recommendedLoadKg % 2.5).toBe(0);
    // Backup/restore.
    const backup = exportBiomechBackup();
    expect(importBiomechBackup(backup)).toBe(true);
    // Compare.
    const saved2 = saveAnalysisSession({
      result: analysis,
      exercise: squat,
      videoLocalUri: 'content://x/2',
      plane: 'SAGITTAL',
      discipline: 'BODYBUILDING',
      loadWeightKg: 110,
      createdAt: Date.now() + 1000,
    });
    const cmp = compareSessions(saved.session.id, saved2.session.id);
    expect(cmp?.loadDeltaKg).toBe(10);
    // Delete cascade.
    expect(deleteSession(saved.session.id)).toBe(true);
    expect(getSession(saved.session.id)).toBeNull();
  });

  it('sync manager is fully offline-first and validates SHA-256 OTA', async () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(verifySha256('{"a":1}', sha256Hex('{"a":1}'))).toBe(true);
    expect(verifySha256('{"a":1}', '0'.repeat(64))).toBe(false);
    // Оффлайн/выключено: сеть не инициализируется.
    let fetchCalls = 0;
    const offline = createBiomechanicsSyncManager({
      transport: {
        isOnline: () => false,
        fetchText: async () => {
          fetchCalls++;
          return { ok: true, status: 200, text: '{}' };
        },
      },
      settings: { enabled: true },
    });
    const st = offline.status();
    expect(st.active).toBe(false);
    expect((await offline.fetchManifest()).skipped).toBe('offline');
    expect((await offline.syncAll()).reports).toBeUndefined();
    expect(fetchCalls).toBe(0);
    // Выключено: даже при онлайне не активен.
    const disabled = createBiomechanicsSyncManager({
      transport: {
        isOnline: () => true,
        fetchText: async () => {
          fetchCalls++;
          return { ok: true, status: 200, text: '{}' };
        },
      },
      settings: { enabled: false },
    });
    expect((await disabled.fetchManifest()).skipped).toBe('disabled');
    expect(fetchCalls).toBe(0);
    // Онлайн: манифест + OTA с проверкой SHA-256 + отправка сессии.
    const squatJson = JSON.stringify({ ...getExerciseBySlug('barbell_back_squat_high_bar')!, version: 2 });
    const map: Record<string, string> = {
      '/api/v1/biomechanics/manifest.json': JSON.stringify({
        version: 2,
        exercises: [
          { slug: 'barbell_back_squat_high_bar', url: '/ota/squat.json', sha256: sha256Hex(squatJson), version: 2 },
        ],
      }),
      '/ota/squat.json': squatJson,
      '/api/v1/biomechanics/sessions': '{"ok":true}',
    };
    const online = new BiomechanicsSyncManager({
      transport: {
        isOnline: () => true,
        fetchText: async (url, init) => {
          fetchCalls++;
          return { ok: true, status: 200, text: map[url] ?? (init?.method === 'POST' ? '{"ok":true}' : '{}') };
        },
      },
      settings: {
        enabled: true,
        manifestUrl: '/api/v1/biomechanics/manifest.json',
        apiBaseUrl: '/api/v1/biomechanics',
      },
    });
    expect(online.status().active).toBe(true);
    const mf = await online.fetchManifest();
    expect(mf.ok).toBe(true);
    const ota = await online.applyOtaExercises(mf.manifest!);
    expect(ota.applied).toContain('barbell_back_squat_high_bar');
    expect(ota.failed).toEqual([]);
    expect(validateOtaManifest({ version: 0 }).valid).toBe(false);
    expect(fetchCalls).toBeGreaterThanOrEqual(2);
  });

  it('exports CSV/JSON telemetry, SVG/PDF report and side-by-side compare', () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const analysis = makeAnalysis();
    const csv = buildTelemetryCsv(analysis);
    const csvLines = csv.split('\n');
    const csvHeader = csvLines[0].split(',');
    const fbCols = [
      'fullbody_head_tilt_deg',
      'fullbody_shoulder_tilt_deg',
      'fullbody_pelvic_tilt_deg',
      'fullbody_trunk_lateral_lean_deg',
      'fullbody_knee_asymmetry_deg',
      'fullbody_hip_asymmetry_deg',
    ] as const;
    expect(csvLines[0]).toContain('PTS_ms');
    expect(csvHeader.slice(-6)).toEqual([...fbCols]);
    expect(csvLines.length).toBe(analysis.telemetryRows.length + 1);
    expect(csvLines.length).toBeGreaterThan(10);
    for (let i = 0; i < analysis.telemetryRows.length; i++) {
      const row = analysis.telemetryRows[i];
      const cells = parseCsvLine(csvLines[i + 1]);
      expect(cells.length).toBe(csvHeader.length);
      const expectedTail = fbCols.map((k) => {
        const v = row[k];
        return typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
      });
      expect(cells.slice(-6)).toEqual(expectedTail);
      // Поля строки = покадровые метрики кадра (null, если нет данных).
      const fb = analysis.frames[i].fullBodyMetrics!;
      expect(row.fullbody_head_tilt_deg).toBe(fb.headTiltDeg);
      expect(row.fullbody_shoulder_tilt_deg).toBe(fb.shoulderTiltDeg);
      expect(row.fullbody_pelvic_tilt_deg).toBe(fb.pelvicTiltDeg);
      expect(row.fullbody_trunk_lateral_lean_deg).toBe(fb.trunkLateralLeanDeg);
      expect(row.fullbody_knee_asymmetry_deg).toBe(fb.kneeAsymmetryDeg);
      expect(row.fullbody_hip_asymmetry_deg).toBe(fb.hipAsymmetryDeg);
    }
    const json = JSON.parse(buildAnalysisTelemetryJson(analysis));
    expect(json.schema).toBe('biomechanics.telemetry.v1');
    expect(json.frames.length).toBe(analysis.frames.length);
    for (const k of fbCols) {
      const v = json.frames[0][k];
      expect(v === null || (typeof v === 'number' && Number.isFinite(v))).toBe(true);
      expect(v).toBe(analysis.telemetryRows[0][k]);
    }
    // Уши синтетического сагиттального силуэта совпадают → честный null; плечи — конечное число.
    expect(json.frames[0].fullbody_head_tilt_deg).toBeNull();
    expect(typeof json.frames[0].fullbody_shoulder_tilt_deg).toBe('number');
    expect(json.fullBodyMetrics.frames).toBeGreaterThan(0);
    expect(json.fullBodyMetrics.noteRu).toContain('не диагноз');
    expect(json.fullBodyMetrics.meanAbs).toHaveProperty('shoulderTiltDeg');
    expect(json.fullBodyMetrics.maxAbs).toHaveProperty('kneeAsymmetryDeg');
    const summary = buildSummaryFromAnalysis(analysis, squat);
    const svg = buildReportSvg(summary);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Heatmap');
    const pdf = buildBiomechanicsPdf(summary);
    const pdfHead = String.fromCharCode(...pdf.slice(0, 8));
    expect(pdfHead.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.length).toBeGreaterThan(800);
    const withImg = buildBiomechanicsPdf(summary, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    expect(String.fromCharCode(...withImg.slice(0, 4))).toBe('%PDF');
    const cmp = buildSideBySideCompare({
      before: { score: 70, mcv: 0.5, drift: 4, loadKg: 100, label: 'A' },
      after: { score: 86, mcv: 0.6, drift: 2, loadKg: 105, label: 'B' },
    });
    expect(cmp.rows.length).toBe(4);
    expect(cmp.rows[0].delta).toBe('+16.0');
    expect(typeof preferredVideoMime()).toBe('string');
  });

  it('export summary/SVG: RU default identical to explicit ru; EN title/names/labels with no Cyrillic', () => {
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const analysis = makeAnalysis();

    // RU: дефолт байт-в-байт равен явному 'ru' (без timestamp generatedAt).
    const ruDefault = buildSummaryFromAnalysis(analysis, squat);
    const ruExplicit = buildSummaryFromAnalysis(analysis, squat, 'Бодибилдинг', 'ru');
    const { generatedAt: g1, ...ruFields } = ruDefault;
    const { generatedAt: g2, ...ruFieldsExplicit } = ruExplicit;
    expect(typeof g1).toBe('number');
    expect(typeof g2).toBe('number');
    expect(ruFields).toEqual(ruFieldsExplicit);
    expect(ruDefault.title).toBe(`Биомеханический разбор · ${squat.name_ru}`);
    expect(ruDefault.exerciseName).toBe(squat.name_ru);
    const stripTs = (svg: string) => svg.replace(/Offline report · [^<]+/, 'Offline report · TS');
    const ruSvg = buildReportSvg(ruDefault);
    expect(stripTs(ruSvg)).toBe(stripTs(buildReportSvg(ruExplicit, 'ru')));
    for (const marker of [
      'Биомеханический разбор',
      'Балл',
      'м/с',
      '1ПМ≈',
      'кг',
      'Траектория',
      'Безопасность',
      'Амплитуда',
      'Баланс',
      'Темп',
      'Вердикт тренера',
      'Heatmap пучков (пик, %)',
    ]) {
      expect(ruSvg).toContain(marker);
    }

    // EN: title/exerciseName из name_en; подписи/единицы SVG — EN, кириллицы нет.
    const enResult = {
      ...analysis,
      verdict: { plus: 'Stable bar path (90/100)', loss: 'No obvious losses', cue: 'Keep a steady tempo' },
      defects: [],
    };
    const enSummary = buildSummaryFromAnalysis(enResult, squat, 'Bodybuilding (BB)', 'en');
    expect(enSummary.title).toBe(`Biomechanics analysis · ${squat.name_en}`);
    expect(enSummary.exerciseName).toBe(squat.name_en);
    expect(enSummary.discipline).toBe('Bodybuilding (BB)');
    const enSvg = buildReportSvg(enSummary, 'en');
    for (const marker of [
      'Biomechanics analysis',
      'Bodybuilding (BB)',
      'Score ',
      'm/s',
      'kg',
      '1RM≈',
      'Trajectory',
      'Safety',
      'ROM',
      'Load balance',
      'Tempo',
      'No critical defects found',
      'Coach verdict',
      'Muscle Heatmap (peak, %)',
    ]) {
      expect(enSvg).toContain(marker);
    }
    expect(enSvg).not.toMatch(/[А-Яа-яЁё]/);
    expect(enSvg).not.toContain('Балл');

    // EN с дефектами (EN-текст уже локализованного результата) — тоже без кириллицы.
    const enSummaryDefects = buildSummaryFromAnalysis(
      {
        ...enResult,
        defects: [
          {
            code: 'BUTT_WINK' as const,
            severity: 'warning' as const,
            value: 12,
            threshold: 10,
            message: 'Butt Wink: lumbar rotation 12° with knee flexion >100°',
            cue: 'Stop depth at a neutral pelvis or add hip/ankle mobility',
          },
        ],
      },
      squat,
      'Bodybuilding (BB)',
      'en',
    );
    expect(enSummaryDefects.defects).toHaveLength(1);
    const enSvgDefects = buildReportSvg(enSummaryDefects, 'en');
    expect(enSvgDefects).toContain('Butt Wink');
    expect(enSvgDefects).not.toContain('No critical defects found');
    expect(enSvgDefects).not.toMatch(/[А-Яа-яЁё]/);
    // PDF-транслитерация: градусы и типографские кавычки не превращаются в «?».
    const enPdfDefects = Buffer.from(buildBiomechanicsPdf(enSummaryDefects)).toString('latin1');
    expect(enPdfDefects).toContain('12 deg');
    expect(enPdfDefects).not.toContain('12?');
    const quotedSummary = buildSummaryFromAnalysis(
      {
        ...enResult,
        verdict: {
          plus: 'Stable bar path (90/100)',
          loss: 'Loss in the “trajectory” component: 12/100',
          cue: 'Keep a steady tempo',
        },
      },
      squat,
      'Bodybuilding (BB)',
      'en',
    );
    const quotedPdf = Buffer.from(buildBiomechanicsPdf(quotedSummary)).toString('latin1');
    expect(quotedPdf).toContain('Loss in the "trajectory" component');
    expect(quotedPdf).not.toContain('?trajectory?');

    // Fallback: пустой/пробельный/отсутствующий name_en → name_ru.
    const fallbackBlank = buildSummaryFromAnalysis(analysis, { ...squat, name_en: '   ' }, 'Bodybuilding (BB)', 'en');
    expect(fallbackBlank.exerciseName).toBe(squat.name_ru);
    expect(fallbackBlank.title).toBe(`Biomechanics analysis · ${squat.name_ru}`);
    const fallbackUndef = buildSummaryFromAnalysis(
      analysis,
      { ...squat, name_en: undefined },
      'Bodybuilding (BB)',
      'en',
    );
    expect(fallbackUndef.exerciseName).toBe(squat.name_ru);
  });

  it('Thermal & Live Power Guard pauses 3D while camera live, throttles 30→20 FPS; live VBT cues; dual Side+Front 360 report (DoD-10)', async () => {
    const live = liveGuardState({ cameraActive: true, thermalStatus: 'NONE' });
    expect(live.render3dActive).toBe(false);
    expect(live.lightweightHud).toBe(true);
    expect(live.inferenceFps).toBe(30);
    const hot = liveGuardState({ cameraActive: true, thermalStatus: 'MODERATE' });
    expect(hot.throttled).toBe(true);
    expect(hot.inferenceFps).toBe(20);
    expect(hot.audioFeedbackEnabled).toBe(true);
    const severe = liveGuardState({ cameraActive: false, thermalStatus: 'SEVERE' });
    expect(severe.render3dActive).toBe(false);
    expect(severe.inferenceFps).toBeLessThanOrEqual(20);
    const rest = liveGuardState({ cameraActive: false, thermalStatus: 'NONE' });
    expect(rest.render3dActive).toBe(true);
    // Голосовая озвучка скорости с отсечкой по Velocity Loss.
    const plan = buildLiveVbtCues([{ mcvMps: 0.64 }, { mcvMps: 0.58 }, { mcvMps: 0.49 }], {
      targetVelocityLossPct: 20,
    });
    expect(plan.cues[0].spoken).toBe('0.64…');
    expect(plan.cues[1].spoken).toBe('0.58…');
    expect(plan.cues[2].stopSignal).toBe(true);
    expect(plan.cues[2].spoken).toContain('стоп');
    expect(plan.stopAtRep).toBe(2);
    expect(planMetronomeCues(3, 9).length).toBeGreaterThan(5);
    expect(depthFeedbackCue(true, 1000).beep).toBe(true);
    // Голос: speakCueQueue → web SpeechSynthesis fallback (вне APK nativeSpeak асинхронно возвращает false);
    // opts.lang по умолчанию 'ru-RU', EN — 'en-US'; пустая очередь → false.
    {
      const spoken: Array<{ text: string; lang: string }> = [];
      const win = window as unknown as { speechSynthesis?: unknown };
      const glob = globalThis as unknown as { SpeechSynthesisUtterance?: unknown };
      const origSynth = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
      const origUtter = glob.SpeechSynthesisUtterance;
      class FakeUtterance {
        text: string;
        lang = '';
        rate = 1;
        constructor(text: string) {
          this.text = text;
        }
      }
      const fakeSynth = {
        speak: (u: { text: string; lang: string }) => {
          spoken.push({ text: u.text, lang: u.lang });
        },
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fakeSynth, configurable: true });
      Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', { value: FakeUtterance, configurable: true });
      try {
        expect(speakCueQueue([])).toBe(false);
        expect(speakCueQueue(['0.64…'])).toBe(true);
        expect(speakCueQueue(['0.49 — stop!'], { lang: 'en-US' })).toBe(true);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        expect(spoken).toEqual([
          { text: '0.64…', lang: 'ru-RU' },
          { text: '0.49 — stop!', lang: 'en-US' },
        ]);
      } finally {
        if (origSynth) Object.defineProperty(window, 'speechSynthesis', origSynth);
        else delete win.speechSynthesis;
        if (origUtter === undefined) delete glob.SpeechSynthesisUtterance;
        else Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', { value: origUtter, configurable: true });
      }
    }
    // Двухпроекционная сессия: Side + Front → 360°.
    const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
    const a = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82 });
    const sideRes = analyzeVideoSamples(generateSquatTrack({ variant: 'ideal', durationMs: 3000, fps: 12 }).frames, {
      exercise: squat,
      anthropometry: a,
      loadKg: 100,
      discipline: 'POWERLIFTING',
      plane: 'SAGITTAL',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const frontRes = analyzeVideoSamples(generateFrontalSquatTrack({ valgusCm: 9, durationMs: 3000, fps: 12 }).frames, {
      exercise: squat,
      anthropometry: a,
      loadKg: 100,
      discipline: 'POWERLIFTING',
      calibration: { mode: 'height', pixelHeight: 400 },
    });
    const dual = analyzeDualProjection(sideRes, frontRes);
    expect(dual.validity.combined360).toBe('VALID');
    expect(dual.validity.buttWink).toBe('VALID');
    expect(dual.validity.kneeValgus).toBe('VALID');
    expect(dual.defects.some((d) => d.code === 'KNEE_VALGUS')).toBe(true);
    expect(dual.combinedScore).toBeGreaterThan(0);
  });

  it('GLB asset & rig manifest satisfy anatomy contract (skin, 34 PBR muscle sub-meshes, 0 primitives)', () => {
    const manifestCheck = validateRigManifest(RIG_MANIFEST);
    expect(manifestCheck.issues).toEqual([]);
    expect(manifestCheck.valid).toBe(true);
    expect(RIG_MANIFEST.muscleBundles.length).toBeGreaterThanOrEqual(24);
    const glb = readFileSync(join(ROOT, 'public/models/anatomy_athlete.glb'));
    const res = validateAnatomyGlb(glb);
    expect(res.issues).toEqual([]);
    expect(res.valid).toBe(true);
    expect(res.summary?.skinCount).toBe(1);
    expect(res.summary?.jointCount).toBeGreaterThanOrEqual(14);
    expect(res.stats.muscleBundlesFound).toBe(RIG_MANIFEST.muscleBundles.length);
    expect(res.stats.primitiveModels).toBe(0);
    expect(res.stats.sizeMB).toBeLessThanOrEqual(35);
    expect(res.summary?.pbrMaterialCount).toBeGreaterThan(30);
    expect(res.summary?.normalMappedMaterials).toBeGreaterThan(30);
    expect(res.summary?.textureCount).toBeGreaterThanOrEqual(3);
    expect(importUserGlb(glb).importable).toBe(true);
    // Обычный (не анатомический) GLB отклоняется валидатором.
    const hulk = readFileSync(join(ROOT, 'public/hulk.glb'));
    expect(validateAnatomyGlb(hulk).valid).toBe(false);
    // Повреждённый контейнер.
    expect(validateAnatomyGlb(new Uint8Array([1, 2, 3])).valid).toBe(false);
    expect(readGlbSummary(glb)?.validContainer).toBe(true);
  });
});

describe('full-body Safe Zone adapter (honest unassessed joints, no invented limits)', () => {
  it('handles empty frames: passed, no flags, all 35 catalog joints unassessed', () => {
    const res = evaluateFullBodySafeZone([], { zones: ['KNEE', 'L4_L5'], active: true });
    expect(res.passed).toBe(true);
    expect(res.flags).toEqual([]);
    expect(res.worstPhase).toBeNull();
    expect(res.assessedJoints).toEqual([]);
    expect(res.unassessedJoints).toHaveLength(35);
    expect(res.unassessedJoints).toEqual([...FULL_BODY_JOINT_IDS]);
  });

  it('noteRu honestly marks unassessed joints as not a PASS and not a diagnosis', () => {
    const res = evaluateFullBodySafeZone([], null);
    expect(res.noteRu).toMatch(/unassessed/);
    expect(res.noteRu).toMatch(/не PASS/);
    expect(res.noteRu).toMatch(/не диагноз/);
    expect(res.noteRu).toMatch(/Safe Zone/);
  });

  it('evaluates only sourced limits: knee flexion/valgus, heel lift, L4-L5 shear, PFJ', () => {
    const pfZone = { zones: ['PATELLOFEMORAL' as const], active: true };
    // KNEE=85 → сгибание 95° не превышает лимит 95° (PATELLOFEMORAL) → без флага.
    const ok = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 85 } }], pfZone);
    expect(ok.passed).toBe(true);
    expect(ok.flags).toEqual([]);
    expect(ok.assessedJoints).toEqual(['KNEE']);
    // KNEE=80 → сгибание 100° > 95° → KNEE_FLEXION.
    const flex = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 80 } }], pfZone);
    expect(flex.passed).toBe(false);
    expect(flex.flags[0].codes).toContain('KNEE_FLEXION');
    expect(flex.flags[0].kneeFlexionDeg).toBe(100);
    // KNEE=160 → сгибание 20° → без флага; KNEE>180 (переразгибание) → сгибание 0.
    const ext = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 160 } }], pfZone);
    expect(ext.flags).toEqual([]);
    expect(ext.passed).toBe(true);
    const hyper = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 200 } }], pfZone);
    expect(hyper.flags).toEqual([]);
    expect(hyper.passed).toBe(true);
    // Без KNEE → без флага и KNEE не в assessedJoints.
    const missing = evaluateFullBodySafeZone([{ phasePct: 50, shearN: 10 }], pfZone);
    expect(missing.flags).toEqual([]);
    expect(missing.assessedJoints).not.toContain('KNEE');
    // Вальгус 12° (и отрицательный знак) → KNEE_VALGUS; KNEE оценивается и по kneeValgusDeg.
    const valgus = evaluateFullBodySafeZone([{ phasePct: 30, kneeValgusDeg: 12 }], { zones: ['KNEE'], active: true });
    expect(valgus.flags[0].codes).toContain('KNEE_VALGUS');
    expect(valgus.assessedJoints).toContain('KNEE');
    const negValgus = evaluateFullBodySafeZone([{ phasePct: 30, kneeValgusDeg: -12 }], {
      zones: ['KNEE'],
      active: true,
    });
    expect(negValgus.flags[0].codes).toContain('KNEE_VALGUS');
    // Пятка 2.5 см → HEEL_LIFT; оценён только ANKLE.
    const heel = evaluateFullBodySafeZone([{ phasePct: 40, heelLiftCm: 2.5 }], { zones: ['KNEE'], active: true });
    expect(heel.flags[0].codes).toContain('HEEL_LIFT');
    expect(heel.assessedJoints).toEqual(['ANKLE']);
    // Сдвиг 1300 Н в зоне L4_L5 (лимит 1200 Н) → L4_L5_SHEAR; оценён только LUMBAR_L4_L5.
    const shear = evaluateFullBodySafeZone([{ phasePct: 50, shearN: 1300 }], { zones: ['L4_L5'], active: true });
    expect(shear.flags[0].codes).toContain('L4_L5_SHEAR');
    expect(shear.assessedJoints).toEqual(['LUMBAR_L4_L5']);
    // PFJ 3600 Н > 3500 Н (зона KNEE) → PFJ_LOAD; оценён PATELLOFEMORAL.
    const pfj = evaluateFullBodySafeZone([{ phasePct: 50, pfjN: 3600 }], { zones: ['KNEE'], active: true });
    expect(pfj.flags[0].codes).toContain('PFJ_LOAD');
    expect(pfj.assessedJoints).toEqual(['PATELLOFEMORAL']);
    // baseLimits перекрывает дефолт (вальгус 12° при лимите 15° не флагуется, при дефолте 5° — флагуется).
    const valgusDefault = evaluateFullBodySafeZone([{ phasePct: 30, kneeValgusDeg: 12 }], {
      zones: ['KNEE'],
      active: true,
    });
    expect(valgusDefault.flags[0].codes).toContain('KNEE_VALGUS');
    const valgusOverride = evaluateFullBodySafeZone(
      [{ phasePct: 30, kneeValgusDeg: 12 }],
      { zones: ['KNEE'], active: true },
      { maxKneeValgusDeg: 15 },
    );
    expect(valgusOverride.flags).toEqual([]);
    // Пользовательский лимит компрессии не ослабляет базу (Math.min): 8000 при дефолте 6000 → 6000;
    // baseLimits 2000 + ограничение 5000 → 2000 (а не 5000).
    const compDefault = evaluateFullBodySafeZone([{ phasePct: 50, compressionN: 6500 }], {
      zones: [],
      active: true,
      maxCompressionRehabN: 8000,
    });
    expect(compDefault.limits.maxCompressionRehabN).toBe(6000);
    expect(compDefault.flags[0].codes).toContain('L4_L5_COMPRESSION');
    const compBase = evaluateFullBodySafeZone(
      [{ phasePct: 50, compressionN: 2500 }],
      { zones: [], active: true, maxCompressionRehabN: 5000 },
      { maxCompressionRehabN: 2000 },
    );
    expect(compBase.limits.maxCompressionRehabN).toBe(2000);
    expect(compBase.flags[0].codes).toContain('L4_L5_COMPRESSION');
  });

  it('keeps legacy active semantics: explicit active:false wins over zones, undefined follows zones', () => {
    const hardOff = evaluateFullBodySafeZone(
      [{ phasePct: 50, jointAngles: { KNEE: 60 }, heelLiftCm: 4, shearN: 5000, pfjN: 9000, kneeValgusDeg: 20 }],
      { zones: [], active: false },
    );
    expect(hardOff.active).toBe(false);
    expect(hardOff.flags).toEqual([]);
    expect(hardOff.passed).toBe(true);
    // Safe Zone выключен → лимиты не применялись: никто не «оценён» (не PASS), все 35 — unassessed.
    expect(hardOff.assessedJoints).toEqual([]);
    expect(hardOff.unassessedJoints).toHaveLength(35);
    const zoneButOff = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 60 }, shearN: 5000 }], {
      zones: ['L4_L5'],
      active: false,
    });
    expect(zoneButOff.active).toBe(false);
    expect(zoneButOff.flags).toEqual([]);
    expect(zoneButOff.assessedJoints).toEqual([]);
    expect(zoneButOff.unassessedJoints).toEqual([...FULL_BODY_JOINT_IDS]);
    // active не задан, но zones непустые → активно (как в legacy).
    const zonesImplyActive = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 70 } }], {
      zones: ['KNEE'],
    });
    expect(zonesImplyActive.active).toBe(true);
    expect(zonesImplyActive.flags[0].codes).toContain('KNEE_FLEXION');
  });

  it('partitions the 35-joint catalog into assessed/unassessed without inventing limits', () => {
    const res = evaluateFullBodySafeZone(
      [
        { phasePct: 50, jointAngles: { KNEE: 90, THORACIC_SPINE: 20, WRIST: 150 } },
        { phasePct: 75, shearN: 800 },
      ],
      { zones: ['KNEE', 'L4_L5'], active: true },
    );
    // THORACIC_SPINE/WRIST не имеют лимитов Safe Zone → остаются unassessed даже при переданных углах.
    expect(res.assessedJoints).toEqual(['LUMBAR_L4_L5', 'KNEE']);
    expect(res.unassessedJoints).toContain('THORACIC_SPINE');
    expect(res.unassessedJoints).toContain('WRIST');
    expect(res.assessedJoints).not.toContain('THORACIC_SPINE');
    expect(res.assessedJoints).not.toContain('WRIST');
    // Разбиение каталога: без пересечений, объединение = все 35 id в порядке каталога.
    expect(res.assessedJoints.length + res.unassessedJoints.length).toBe(35);
    expect(new Set([...res.assessedJoints, ...res.unassessedJoints]).size).toBe(35);
    expect(new Set<string>([...res.assessedJoints, ...res.unassessedJoints])).toEqual(
      new Set<string>(FULL_BODY_JOINT_IDS),
    );
    const order = Array.from(FULL_BODY_JOINT_IDS);
    const assessedOrder = res.assessedJoints.map((j) => order.indexOf(j));
    expect(assessedOrder).toEqual([...assessedOrder].sort((a, b) => a - b));
    const unassessedOrder = res.unassessedJoints.map((j) => order.indexOf(j));
    expect(unassessedOrder).toEqual([...unassessedOrder].sort((a, b) => a - b));
  });

  it('is deterministic, does not mutate inputs and never throws on bad data', () => {
    const frames = [
      {
        phasePct: 50,
        jointAngles: { KNEE: 80 },
        shearN: 1300,
        compressionN: 5600,
        kneeValgusDeg: -12,
        heelLiftCm: 2.5,
        pfjN: 3600,
      },
      { phasePct: 100, jointAngles: { KNEE: 175 } },
    ];
    const snapshot = JSON.stringify(frames);
    const restrictions = { zones: ['L4_L5', 'KNEE'] as Array<'L4_L5' | 'KNEE'>, active: true };
    const first = evaluateFullBodySafeZone(frames, restrictions);
    const second = evaluateFullBodySafeZone(frames, restrictions);
    expect(second).toEqual(first);
    expect(first.flags.length).toBeGreaterThan(0);
    expect(JSON.stringify(frames)).toBe(snapshot);
    // Битые/нечисловые значения не бросают и не дают ложных флагов.
    const bad = evaluateFullBodySafeZone(
      [
        {
          phasePct: Number.NaN,
          jointAngles: { KNEE: Number.NaN },
          shearN: Number.POSITIVE_INFINITY,
          kneeValgusDeg: Number.NaN,
          heelLiftCm: Number.NEGATIVE_INFINITY,
          pfjN: Number.NaN,
        },
      ],
      { zones: ['L4_L5', 'KNEE'], active: true },
    );
    expect(bad.flags).toEqual([]);
    expect(bad.assessedJoints).toEqual([]);
    expect(bad.unassessedJoints).toHaveLength(35);
  });
});

describe('scoring with full-body jointAngles (ROM via targetJointForJoint)', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
  const bench = getExerciseBySlug('barbell_bench_press_flat')!;
  const flatSamples = [
    {
      phasePct: 0,
      barDriftCm: 0.5,
      barVyMps: -0.2,
      kneeDeg: 170,
      hipDeg: 170,
      ankleDeg: 105,
      lumbarDeg: 176,
      kneeMomentNm: 40,
      hipMomentNm: 30,
    },
    {
      phasePct: 50,
      barDriftCm: 1.0,
      barVyMps: 0,
      kneeDeg: 70,
      hipDeg: 75,
      ankleDeg: 85,
      lumbarDeg: 172,
      kneeMomentNm: 220,
      hipMomentNm: 180,
    },
    {
      phasePct: 100,
      barDriftCm: 0.4,
      barVyMps: 0.25,
      kneeDeg: 172,
      hipDeg: 168,
      ankleDeg: 106,
      lumbarDeg: 177,
      kneeMomentNm: 35,
      hipMomentNm: 25,
    },
  ];

  it('targetJointForJoint prefers jointAngles map, falls back to legacy fields and resolves any catalog joint', () => {
    // Карта jointAngles имеет приоритет над плоским kneeDeg.
    expect(
      targetJointForJoint('KNEE', [
        { phasePct: 0, barDriftCm: 0, barVyMps: 0, kneeDeg: 160, jointAngles: { KNEE: 120 } },
      ]),
    ).toBe(120);
    // Без карты — прежнее поведение: min по кадрам.
    expect(
      targetJointForJoint('KNEE', [
        { phasePct: 0, barDriftCm: 0, barVyMps: 0, kneeDeg: 160 },
        { phasePct: 50, barDriftCm: 0, barVyMps: 0, kneeDeg: 95 },
      ]),
    ).toBe(95);
    // WRIST отсутствует среди legacy-полей → без карты null, с картой резолвится.
    expect(targetJointForJoint('WRIST', [{ phasePct: 50, barDriftCm: 0, barVyMps: 0 }])).toBeNull();
    expect(
      targetJointForJoint('WRIST', [
        { phasePct: 0, barDriftCm: 0, barVyMps: 0 },
        { phasePct: 50, barDriftCm: 0, barVyMps: 0, jointAngles: { WRIST: 165 } },
      ]),
    ).toBe(165);
    // Любой сустав каталога полного тела (THORACIC_SPINE), min по кадрам карты.
    expect(
      targetJointForJoint('THORACIC_SPINE', [
        { phasePct: 0, barDriftCm: 0, barVyMps: 0, jointAngles: { THORACIC_SPINE: 30 } },
        { phasePct: 50, barDriftCm: 0, barVyMps: 0, jointAngles: { THORACIC_SPINE: 12 } },
      ]),
    ).toBe(12);
    // Нет конечных данных — null (NaN игнорируется).
    expect(
      targetJointForJoint('THORACIC_SPINE', [
        { phasePct: 50, barDriftCm: 0, barVyMps: 0, jointAngles: { THORACIC_SPINE: Number.NaN } },
      ]),
    ).toBeNull();
    expect(targetJointForJoint('ANKLE', [])).toBeNull();
  });

  it('computeTechniqueScore without jointAngles keeps the known deterministic score/verdict', () => {
    const a = computeTechniqueScore(squat, flatSamples, { discipline: 'BODYBUILDING' });
    const b = computeTechniqueScore(squat, flatSamples, { discipline: 'BODYBUILDING' });
    expect(b).toEqual(a);
    expect(a.components.rom).toBeCloseTo(81.4, 1);
    expect(a.total).toBeCloseTo(96.3, 1);
    expect(a.grade).toBe('A');
    expect(a.defects).toEqual([]);
    expect(a.verdict.plus.length).toBeGreaterThan(5);
    expect(a.verdict.loss.length).toBeGreaterThan(5);
    expect(a.verdict.cue.length).toBeGreaterThan(5);
  });

  it('computeTechniqueScore with jointAngles overrides flat fields and changes ROM consistently', () => {
    const flat = computeTechniqueScore(squat, flatSamples, { discipline: 'BODYBUILDING' });
    const mappedSamples = flatSamples.map((s) => ({
      ...s,
      jointAngles: { ANKLE: 115, KNEE: 175, HIP: 175, LUMBAR_L4_L5: 178 },
    }));
    const mapped = computeTechniqueScore(squat, mappedSamples, { discipline: 'BODYBUILDING' });
    expect(Number.isFinite(mapped.total)).toBe(true);
    expect(mapped.total).toBeGreaterThanOrEqual(0);
    expect(mapped.total).toBeLessThanOrEqual(100);
    expect(['A', 'B', 'C', 'D']).toContain(mapped.grade);
    // Почти прямые углы из карты → глубокий дефицит ROM (низкий балл), плоские поля не участвуют.
    expect(mapped.components.rom).toBeCloseTo(2.9, 1);
    expect(mapped.components.rom).toBeLessThan(flat.components.rom);
    expect(mapped.total).toBeLessThan(flat.total);
    expect(mapped.components.safety).toBe(flat.components.safety);
  });

  it('ROM resolves WRIST via jointAngles for every active_joints entry (bench press)', () => {
    const base = [
      { phasePct: 0, barDriftCm: 0.3, barVyMps: -0.2, shoulderDeg: 120, elbowDeg: 150 },
      { phasePct: 50, barDriftCm: 0.6, barVyMps: 0, shoulderDeg: 80, elbowDeg: 95 },
      { phasePct: 100, barDriftCm: 0.3, barVyMps: 0.2, shoulderDeg: 120, elbowDeg: 150 },
    ];
    expect(bench.active_joints.map((j) => j.joint)).toContain('WRIST');
    const withoutMap = computeTechniqueScore(bench, base, { discipline: 'BODYBUILDING' });
    const neutralWrist = computeTechniqueScore(
      bench,
      base.map((s) => ({ ...s, jointAngles: { WRIST: 150 } })),
      { discipline: 'BODYBUILDING' },
    );
    const overextendedWrist = computeTechniqueScore(
      bench,
      base.map((s) => ({ ...s, jointAngles: { WRIST: 195 } })),
      { discipline: 'BODYBUILDING' },
    );
    // WRIST=150 ≤ target 180 → полный балл за сустав → ROM выше, чем без WRIST (раньше сустав пропускался).
    expect(withoutMap.components.rom).toBeCloseTo(79.1, 1);
    expect(neutralWrist.components.rom).toBeCloseTo(86.1, 1);
    expect(neutralWrist.components.rom).toBeGreaterThan(withoutMap.components.rom);
    // WRIST=195 > target 180 → дефицит 15° при шкале 15° → 0 за сустав → ROM ниже.
    expect(overextendedWrist.components.rom).toBeCloseTo(52.7, 1);
    expect(overextendedWrist.components.rom).toBeLessThan(withoutMap.components.rom);
    for (const res of [withoutMap, neutralWrist, overextendedWrist]) {
      expect(Number.isFinite(res.total)).toBe(true);
      expect(res.total).toBeGreaterThanOrEqual(0);
      expect(res.total).toBeLessThanOrEqual(100);
      expect(['A', 'B', 'C', 'D']).toContain(res.grade);
    }
  });
});

describe('kinetic chain leak detector (ТЗ §6.2 п.10) & PL competition commands (ТЗ §10)', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;

  it('detectKineticChainLeaks diagnoses ascending, core-brace and descending cascades deterministically', () => {
    const ascSamples = [
      { phasePct: 20, barDriftCm: 1, barVyMps: -0.2, heelLiftCm: 2.8, kneeValgusDeg: 8, shearN: 2100 },
      {
        phasePct: 50,
        barDriftCm: 5.5,
        barVyMps: 0,
        heelLiftCm: 3.1,
        kneeValgusDeg: 10,
        lumbarDeltaDeg: 9,
        shearN: 2400,
      },
    ];
    const ascDefects = detectTechniqueDefects(squat, ascSamples, { planeView: 'SIDE_FRONT' });
    const leaks1 = detectKineticChainLeaks(ascSamples, ascDefects, squat);
    const leaks2 = detectKineticChainLeaks(ascSamples, ascDefects, squat);
    expect(leaks2).toEqual(leaks1);
    expect(leaks1.some((l) => l.direction === 'ASCENDING' && l.rootCauseJoint === 'ANKLE')).toBe(true);
    expect(leaks1.some((l) => l.direction === 'CORE_BRACE')).toBe(true);
    for (const l of leaks1) {
      expect(l.cascadeChain.length).toBeGreaterThanOrEqual(2);
      expect(l.cueRu.length).toBeGreaterThan(10);
      expect(l.cueEn.length).toBeGreaterThan(10);
      expect(l.rootCauseRu.length).toBeGreaterThan(5);
      expect(l.rootCauseEn.length).toBeGreaterThan(5);
    }

    const descFrames = [
      {
        barXCm: 0,
        fullBodyMetrics: {
          headTiltDeg: 11,
          shoulderTiltDeg: 7,
          pelvicTiltDeg: 0,
          trunkLateralLeanDeg: 0,
          kneeAsymmetryDeg: 0,
          hipAsymmetryDeg: 0,
        },
      },
      {
        barXCm: 7,
        fullBodyMetrics: {
          headTiltDeg: 12,
          shoulderTiltDeg: 8,
          pelvicTiltDeg: 0,
          trunkLateralLeanDeg: 0,
          kneeAsymmetryDeg: 0,
          hipAsymmetryDeg: 0,
        },
      },
    ];
    const descLeaks = detectKineticChainLeaks(
      descFrames,
      [{ code: 'BAR_LOOP', severity: 'warning', value: 7, threshold: 5, message: 'Петля', cue: 'Ближе' }],
      getExerciseBySlug('snatch'),
    );
    expect(descLeaks.some((l) => l.direction === 'DESCENDING')).toBe(true);
    expect(detectKineticChainLeaks([], [], squat)).toEqual([]);
  });

  it('planPlCompetitionCommands emits timed IPF commands for squat, bench, deadlift ready for speakCueQueue', () => {
    const sqStart = planPlCompetitionCommands('barbell_back_squat_high_bar', 'HOLD_START', {
      tMs: 1000,
      barStill: true,
    });
    expect(sqStart.lift).toBe('squat');
    expect(sqStart.speakQueue).toEqual(['Squat']);
    expect(sqStart.commands[0].atMs).toBe(1000);

    const sqRack = planPlCompetitionCommands('barbell_back_squat_high_bar', 'LOCKOUT', {
      tMs: 4200,
      lockoutReached: true,
      barStill: true,
      emitted: ['Squat'],
    });
    expect(sqRack.speakQueue).toEqual(['Rack']);

    const benchHold = planPlCompetitionCommands('barbell_bench_press_flat', 'PAUSE', {
      tMs: 2000,
      pauseMs: 200,
      minBenchPauseMs: 500,
      barStill: true,
      emitted: ['Start'],
    });
    expect(benchHold.speakQueue).toEqual(['Press']);
    expect(benchHold.commands[0].delayMs).toBe(300);
    expect(benchHold.commands[0].atMs).toBe(2300);

    const benchRu = planPlCompetitionCommands('barbell_bench_press_flat', 'LOCKOUT', {
      tMs: 3600,
      lockoutReached: true,
      barStill: true,
      locale: 'ru',
      emitted: ['Start', 'Press'],
    });
    expect(benchRu.speakQueue).toEqual(['Стойки!']);

    const dlDown = planPlCompetitionCommands('barbell_deadlift_conventional', 'LOCKOUT', {
      tMs: 3000,
      lockoutReached: true,
      barStill: true,
    });
    expect(dlDown.lift).toBe('deadlift');
    expect(dlDown.speakQueue).toEqual(['Down']);

    // Не-ПЛ жимы стоя / швунги (overhead_press / ohp / push_press) не классифицируются как bench.
    for (const slug of ['overhead_press_standing', 'ohp', 'push_press', 'barbell_row_bent_over']) {
      const nonPl = planPlCompetitionCommands(slug, 'PAUSE', {
        tMs: 1500,
        pauseMs: 600,
        barStill: true,
      });
      expect(nonPl.lift).toBe('other');
      expect(nonPl.commands).toEqual([]);
      expect(nonPl.speakQueue).toEqual([]);
      expect(nonPl.nextExpected).toBeNull();
    }
  });
});

describe('Wave 2: RelativeSharePct, BottomToTopProfile, 14 ErrorRules, 6-point CoP, BB/PL/WL reports', () => {
  const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
  const bench = getExerciseBySlug('barbell_bench_press_flat')!;
  const a = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });

  it('simulateExerciseCurve returns RelativeSharePct (Σ=100±0.1) and BottomToTopProfile zones + romCurvePoints', () => {
    const curve = simulateExerciseCurve({ exercise: squat, anthropometry: a, loadKg: 120, stepPct: 5 });
    const shareSum = Object.values(curve.relativeSharesPct).reduce((s, v) => s + v, 0);
    expect(shareSum).toBeGreaterThan(99.9);
    expect(shareSum).toBeLessThan(100.1);
    const prof = curve.bottomToTopProfile;
    expect(prof.totalSharePct).toBeCloseTo(100, 1);
    expect(prof.romCurvePoints.length).toBeGreaterThanOrEqual(10);
    expect(prof.romCurvePoints[0].romPct).toBe(0);
    expect(prof.romCurvePoints[prof.romCurvePoints.length - 1].romPct).toBe(100);
    for (const zone of [prof.zones.bottom, prof.zones.mid, prof.zones.top]) {
      const s = Object.values(zone).reduce((acc, v) => acc + v, 0);
      expect(s).toBeGreaterThan(99.9);
      expect(s).toBeLessThan(100.1);
    }
    expect(prof.rankedMuscles.length).toBeGreaterThan(3);
    for (let i = 1; i < prof.rankedMuscles.length; i++) {
      expect(prof.rankedMuscles[i - 1].relativeSharePct).toBeGreaterThanOrEqual(prof.rankedMuscles[i].relativeSharePct);
    }
    // Single-frame computeRelativeSharePct also sums to 100.0%.
    const f50 = curve.frames.find((f) => f.phasePct === 50)!;
    const fSum = Object.values(computeRelativeSharePct(f50.activations.bundles)).reduce((s, v) => s + v, 0);
    expect(fSum).toBeCloseTo(100, 1);
  });

  it('14 ErrorRules: detects SCAPULAR_ELEVATION and ANKLE_PRONATION and links into kinetic chain leaks', () => {
    const samples = [
      {
        phasePct: 20,
        barDriftCm: 1,
        barVyMps: -0.2,
        scapularElevationCm: 4.5,
        anklePronationDeg: 11,
        kneeValgusDeg: 7,
      },
      {
        phasePct: 50,
        barDriftCm: 5.5,
        barVyMps: 0,
        scapularElevationCm: 5.2,
        anklePronationDeg: 12.5,
        kneeValgusDeg: 8,
      },
    ];
    const defects = detectTechniqueDefects(squat, samples, { planeView: 'SIDE_FRONT' });
    expect(defects.map((d) => d.code)).toContain('SCAPULAR_ELEVATION');
    expect(defects.map((d) => d.code)).toContain('ANKLE_PRONATION');
    const leaks = detectKineticChainLeaks(samples, defects, squat);
    expect(leaks.some((l) => l.direction === 'ASCENDING')).toBe(true);
    expect(leaks.some((l) => l.direction === 'DESCENDING')).toBe(true);
  });

  it('6-point Foot CoP sums to 100.0%, provides 0..1 weights and flags pronation / toe dive', () => {
    const neutral = computeSixPointFootCop({ alongFoot01: 0.5, leftLoadPct: 50, kneeValgusDeg: 0 });
    const sum =
      neutral.heelLeftPct +
      neutral.meta1LeftPct +
      neutral.meta5LeftPct +
      neutral.heelRightPct +
      neutral.meta1RightPct +
      neutral.meta5RightPct;
    expect(sum).toBeCloseTo(100, 1);
    expect(neutral.balanceStatus).toBe('NEUTRAL');
    const wSum = Object.values(neutral.weights01).reduce((s, v) => s + v, 0);
    expect(wSum).toBeCloseTo(1, 2);

    const pronated = computeSixPointFootCop({ alongFoot01: 0.55, leftLoadPct: 50, kneeValgusDeg: 12 });
    expect(pronated.balanceStatus).toBe('PRONATED');
    expect(pronated.anklePronationDeg).toBeGreaterThan(8);

    const dive = computeSixPointFootCop({ alongFoot01: 0.88, leftLoadPct: 50 });
    expect(dive.balanceStatus).toBe('TOE_DIVE');

    const simFrame = simulateExercise({ exercise: squat, anthropometry: a, phasePct: 50, loadKg: 100 });
    expect(simFrame.cop.sixPoint.weights01.heelL).toBeGreaterThan(0);
  });

  it('BB/PL/WL discipline reports produce complete deterministic UI-ready summaries', () => {
    const curve = simulateExerciseCurve({ exercise: squat, anthropometry: a, loadKg: 120, stepPct: 5 });
    const bb = computeBbSessionReport({ curve, lengthenedPartials: true });
    expect(bb.smh.smhIndex).toBeGreaterThanOrEqual(0);
    expect(bb.resistanceVsLengthCurve.length).toBe(curve.frames.length);
    expect(bb.rankedMuscles.length).toBeGreaterThan(3);
    expect(bb.lengthenedPartials.enabled).toBe(true);
    expect(bb.summaryRu.length).toBeGreaterThan(10);
    expect(bb.summaryEn.length).toBeGreaterThan(10);

    const pl = evaluatePlJudgeLights({
      lift: 'bench',
      exerciseSlug: bench.slug,
      samples: generatePowerliftingJudgeSamples('bench', 'good'),
      loadKg: 110,
      mcvMps: 0.42,
      lvpPoints: [
        { loadKg: 70, velocityMps: 0.78 },
        { loadKg: 95, velocityMps: 0.52 },
        { loadKg: 110, velocityMps: 0.36 },
      ],
    });
    expect(pl.verdict).toBe('GOOD_LIFT');
    expect(pl.lights).toEqual([true, true, true]);
    expect(pl.lightDetails).toHaveLength(3);
    expect(pl.lvp.method).toBe('LVP');
    expect(pl.lvp.oneRmDayKg).toBeGreaterThan(110);
    expect(pl.lvp.attempts.attemptsKg).toHaveLength(3);
    expect(pl.accessoryRecommendations.length).toBeGreaterThan(0);

    const wlSamples = generateWeightliftingSamples('bar_loop').map((s, idx) => ({
      ...s,
      torsoLeanDeg: idx < 25 ? 10 + idx * 0.65 : 12,
    }));
    const wl = analyzeWeightliftingLift({
      lift: 'snatch',
      samples: wlSamples,
      loadKg: 100,
      bodyWeightKg: 82,
      heightCm: 178,
    });
    expect(wl.sCurvePoints?.length).toBe(wlSamples.length);
    expect(wl.stripperPullViolation).toBe(true);
    expect(wl.violations.some((v) => v.code === 'STRIPPER_PULL')).toBe(true);
    expect(typeof wl.barLoopFrameIdx).toBe('number');
    expect(typeof analyzeWeightliftingFromCv).toBe('function');
  });
});

describe('Wave 3 — Kalidokit-grade retargeting, OpenSim physics & MuscleView 5-star rating', () => {
  it('swing-twist decomposition, anatomical clamping & SLERP smoother work for Map and Record', () => {
    const qTwist120 = quatFromAxisAngle({ x: 0, y: -1, z: 0 }, (120 * Math.PI) / 180);
    const dec = decomposeSwingTwist(qTwist120, { x: 0, y: -1, z: 0 });
    expect(Math.abs(dec.twistAngleDeg)).toBeCloseTo(120, 1);
    expect(dec.swingAngleDeg).toBeLessThan(1);

    const clampedT = clampTwistAngle(qTwist120, { x: 0, y: -1, z: 0 }, -85, 85);
    const decClamped = decomposeSwingTwist(clampedT, { x: 0, y: -1, z: 0 });
    expect(Math.abs(decClamped.twistAngleDeg)).toBeLessThanOrEqual(85.1);

    const qSwing140 = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, (140 * Math.PI) / 180);
    const clampedS = clampSwingAngle(qSwing140, { x: 0, y: -1, z: 0 }, 85);
    expect(decomposeSwingTwist(clampedS, { x: 0, y: -1, z: 0 }).swingAngleDeg).toBeLessThanOrEqual(85.5);

    const prevRec: Record<string, Quat> = { LeftForearm: { x: 0, y: 0, z: 0, w: 1 } };
    const nextRec: Record<string, Quat> = { LeftForearm: clampedT };
    const smoothRec = smoothRetargetQuaternions(prevRec, nextRec, 0.5);
    const qMid = smoothRec.LeftForearm;
    expect(Math.hypot(qMid.x, qMid.y, qMid.z, qMid.w)).toBeCloseTo(1, 5);
    expect(Math.abs(decomposeSwingTwist(qMid, { x: 0, y: -1, z: 0 }).twistAngleDeg)).toBeCloseTo(42.5, 1);

    const prevMap = new Map<string, Quat>([['LeftForearm', { x: 0, y: 0, z: 0, w: 1 }]]);
    const nextMap = new Map<string, Quat>([['LeftForearm', clampedT]]);
    const smoothMap = smoothRetargetQuaternions(prevMap, nextMap, 0.5);
    expect(smoothMap.get('LeftForearm')?.w).toBeCloseTo(qMid.w, 5);

    // retargetWorldLandmarksToRig: noisy/valid 33 world landmarks produce unit quats within anatomical limits.
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.99 }));
    lm[0] = { x: 0, y: -0.65, z: 0.05, visibility: 0.99 };
    lm[11] = { x: -0.2, y: -0.45, z: 0, visibility: 0.99 };
    lm[12] = { x: 0.2, y: -0.45, z: 0, visibility: 0.99 };
    lm[13] = { x: -0.25, y: -0.15, z: 0.02, visibility: 0.99 };
    lm[14] = { x: 0.25, y: -0.15, z: 0.02, visibility: 0.99 };
    lm[15] = { x: -0.28, y: 0.12, z: 0.08, visibility: 0.99 };
    lm[16] = { x: 0.28, y: 0.12, z: 0.08, visibility: 0.99 };
    lm[17] = { x: -0.32, y: 0.18, z: 0.06, visibility: 0.99 };
    lm[18] = { x: 0.32, y: 0.18, z: 0.06, visibility: 0.99 };
    lm[19] = { x: -0.24, y: 0.18, z: 0.14, visibility: 0.99 };
    lm[20] = { x: 0.24, y: 0.18, z: 0.14, visibility: 0.99 };
    lm[23] = { x: -0.12, y: 0, z: 0, visibility: 0.99 };
    lm[24] = { x: 0.12, y: 0, z: 0, visibility: 0.99 };
    lm[25] = { x: -0.12, y: 0.44, z: 0.04, visibility: 0.99 };
    lm[26] = { x: 0.12, y: 0.44, z: 0.04, visibility: 0.99 };
    lm[27] = { x: -0.12, y: 0.86, z: 0, visibility: 0.99 };
    lm[28] = { x: 0.12, y: 0.86, z: 0, visibility: 0.99 };
    lm[31] = { x: -0.12, y: 0.9, z: 0.16, visibility: 0.99 };
    lm[32] = { x: 0.12, y: 0.9, z: 0.16, visibility: 0.99 };
    const rig = retargetWorldLandmarksToRig(lm);
    expect(rig.quaternions.size).toBeGreaterThanOrEqual(10);
    expect(Object.keys(rig.record).length).toBe(rig.quaternions.size);
    for (const [bone, q] of rig.quaternions) {
      expect(Math.hypot(q.x, q.y, q.z, q.w), bone).toBeCloseTo(1, 5);
      const rule = ANATOMICAL_BONE_ROM_LIMITS[bone];
      if (rule) {
        const d = decomposeSwingTwist(q, rule.twistAxis);
        expect(d.swingAngleDeg, `${bone} swing`).toBeLessThanOrEqual(rule.maxSwingDeg + 0.5);
        expect(d.twistAngleDeg, `${bone} twist min`).toBeGreaterThanOrEqual(rule.twistMinDeg - 0.5);
        expect(d.twistAngleDeg, `${bone} twist max`).toBeLessThanOrEqual(rule.twistMaxDeg + 0.5);
      }
    }
  });

  it('OpenSim physics: Achilles split, Scapulothoracic 2:1 rhythm, Trendelenburg/FAI & Full Spine moments', () => {
    const straight = computeAchillesSplit(5, 120);
    const flexed = computeAchillesSplit(80, 120);
    expect(straight.dominant).toBe('GASTROCNEMIUS');
    expect(straight.gastrocnemiusPct).toBeGreaterThan(58);
    expect(flexed.dominant).toBe('SOLEUS');
    expect(flexed.soleusPct).toBeGreaterThan(68);
    expect(straight.gastrocnemiusPct + straight.soleusPct).toBeCloseTo(100, 1);
    expect(flexed.gastrocnemiusForceN + flexed.soleusForceN).toBeCloseTo(flexed.totalAchillesForceN, 0);

    const scapOk = computeScapulothoracicRhythm(90, 1.0);
    const scapShrug = computeScapulothoracicRhythm(90, 4.2);
    expect(scapOk.status).toBe('NORMAL');
    expect(scapOk.ratioGhToSt).toBeGreaterThan(1.7);
    expect(scapOk.ratioGhToSt).toBeLessThan(3.0);
    expect(scapShrug.shrugExcessive).toBe(true);
    expect(scapShrug.status).toBe('IMPINGEMENT_RISK');

    const pelvNormal = assessPelvicHipBiomechanics(1.5, 95, 5);
    const pelvRisk = assessPelvicHipBiomechanics(9.0, 120, 22);
    expect(pelvNormal.trendelenburgPositive).toBe(false);
    expect(pelvNormal.faiRisk).toBe('LOW');
    expect(pelvRisk.trendelenburgPositive).toBe(true);
    expect(pelvRisk.trendelenburgSeverity).toBe('MODERATE');
    expect(pelvRisk.faiRisk).toBe('HIGH');
    expect(pelvRisk.noteEn.toLowerCase()).toContain('not a diagnosis');

    const spine = computeFullSpineMoments({
      l4l5MomentNm: 260,
      trunkLeanDeg: 45,
      thoracicKyphosisDeltaDeg: 16,
      cervicalFlexDeg: 35,
      bodyMassKg: 85,
      loadKg: 140,
    });
    expect(spine.l5s1.momentNm).toBeGreaterThan(spine.l4l5.momentNm);
    expect(spine.t1t12.kyphosisWarning).toBe(true);
    expect(spine.c1c7.neckWarning).toBe(true);
    expect(spine.c1c7.forwardHeadStressFactor).toBeGreaterThan(2.5);
  });

  it('MuscleView 4-criteria 5-star rating covers all 69 flagship exercises deterministically', () => {
    const all = getBuiltinExercises();
    expect(all.length).toBeGreaterThanOrEqual(69);
    for (const ex of all) {
      const r = rateExerciseBiomechanics(ex);
      expect(r.stability, ex.slug).toBeGreaterThanOrEqual(1);
      expect(r.stability, ex.slug).toBeLessThanOrEqual(5);
      expect(r.overload, ex.slug).toBeGreaterThanOrEqual(1);
      expect(r.overload, ex.slug).toBeLessThanOrEqual(5);
      expect(r.activeRom, ex.slug).toBeGreaterThanOrEqual(1);
      expect(r.activeRom, ex.slug).toBeLessThanOrEqual(5);
      expect(r.resistanceMatch, ex.slug).toBeGreaterThanOrEqual(1);
      expect(r.resistanceMatch, ex.slug).toBeLessThanOrEqual(5);
      expect(r.overall, ex.slug).toBeGreaterThanOrEqual(1);
      expect(r.overall, ex.slug).toBeLessThanOrEqual(5);
      expect(r.criteria).toHaveLength(4);
      expect(r.summaryRu.length).toBeGreaterThan(10);
      expect(r.summaryEn.length).toBeGreaterThan(10);
      expect(rateExerciseBiomechanics(ex)).toEqual(r);
    }
    const legPress = getExerciseBySlug('leg_press_45');
    const lunge = getExerciseBySlug('bulgarian_split_squat');
    if (legPress && lunge) {
      expect(rateExerciseBiomechanics(legPress).stability).toBeGreaterThan(rateExerciseBiomechanics(lunge).stability);
    }
  });
});
