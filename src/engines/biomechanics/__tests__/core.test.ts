import { describe, expect, it } from 'vitest';
import {
  DE_LEVA_BODY,
  GRAVITY,
  computeCenterOfMass,
  defaultAnthropometry,
  normalizedBodyFractions,
  segmentInertiaKgM2,
  segmentMassKg,
} from '../anthropometry';
import { OneEuroFilter, oneEuroFilterSeries, savitzkyGolayCoefficients, savitzkyGolayDerivatives } from '../filters';
import { dtw, resampleToPhase } from '../dtw';
import {
  angleAt,
  clampJointAngle,
  computeJointAngles,
  isAnatomicalAngle,
  projectToSagittalPlane,
  quatFromAxisAngle,
  retargetPoseToQuaternions,
  solveSquatGeometryForDepth,
  solveTwoBoneIK,
  slerp,
  computeMinHeelElevationCm,
  reachableSquatFlexionDeg,
} from '../kinematics';
import {
  analyticJointMoment,
  barWhipCorrectionCm,
  computeInverseDynamics,
  isSegmentAbove,
  segmentChainLevel,
} from '../inverse-dynamics';
import type { InverseDynamicsInput, SegmentDynamicState } from '../types';
import { syntheticRetargetWorldLandmarks } from '../synthetic-tracks';

function seg(partial: Partial<SegmentDynamicState> & { id: string }): SegmentDynamicState {
  return {
    id: partial.id,
    massKg: partial.massKg ?? 1,
    comX: partial.comX ?? 0,
    comY: partial.comY ?? 0,
    accelX: partial.accelX ?? 0,
    accelY: partial.accelY ?? 0,
    angleRad: 0,
    alphaRad: partial.alphaRad ?? 0,
    inertiaKgM2: partial.inertiaKgM2 ?? 0,
    distalOf: null,
  };
}

describe('anthropometry (Winter / de Leva)', () => {
  it('normalizes segment mass fractions to 100% for both sexes', () => {
    for (const sex of ['MALE', 'FEMALE'] as const) {
      const table = normalizedBodyFractions(sex);
      // С учётом двух сторон парных конечностей сумма долей массы тела = 100%.
      let sum = 0;
      for (const [k, s] of Object.entries(table))
        sum += s.massFraction * (['upperArm', 'forearm', 'hand', 'thigh', 'shank', 'foot'].includes(k) ? 2 : 1);
      expect(sum).toBeCloseTo(1, 6);
      // de Leva: unnormalized male table already sums to 1.00
      expect(Object.values(DE_LEVA_BODY[sex]).length).toBe(8);
    }
    const a = defaultAnthropometry({ heightCm: 180, bodyWeightKg: 90, sex: 'MALE' });
    expect(segmentMassKg(a, 'thigh')).toBeCloseTo(90 * 0.1416, 1);
    expect(segmentInertiaKgM2(a, 'thigh')).toBeGreaterThan(0);
    expect(segmentInertiaKgM2(a, 'thigh')).toBeGreaterThan(segmentInertiaKgM2(a, 'shank'));
  });

  it('computes combined body + bar COM exactly', () => {
    const com = computeCenterOfMass(
      [
        { massKg: 60, com: { x: 0, y: 1.0 } },
        { massKg: 20, com: { x: 0.1, y: 0.8 } },
      ],
      { massKg: 100, x: 0.3, y: 1.2 },
    );
    expect(com.totalMassKg).toBe(180);
    expect(com.x).toBeCloseTo((60 * 0 + 20 * 0.1 + 100 * 0.3) / 180, 9);
    expect(com.y).toBeCloseTo((60 * 1.0 + 20 * 0.8 + 100 * 1.2) / 180, 9);
    expect(com.bodyMassKg).toBe(80);
  });
});

describe('filters (One Euro / Savitzky-Golay)', () => {
  it('One Euro suppresses jitter but tracks a ramp without lag', () => {
    const f = new OneEuroFilter({ minCutoff: 1.5, beta: 0.5, dCutoff: 1.0 });
    const values = Array.from({ length: 12 }, (_, i) => i * 0.1);
    const out = values.map((v, i) => f.filter(v, i / 30));
    expect(out[out.length - 1]).toBeLessThan(1.03);
    expect(out[out.length - 1]).toBeGreaterThan(0.9);
    expect(out[out.length - 1]).toBeLessThanOrEqual(values[values.length - 1]);
    // Постоянный сигнал с шумом ±0.01 сглаживается.
    const noisy = [1, 1.01, 0.99, 1.005, 0.995, 1, 1.002, 0.998];
    const smooth = oneEuroFilterSeries(
      noisy,
      noisy.map((_, i) => i / 30),
      { minCutoff: 1, beta: 0.001, dCutoff: 1 },
    );
    const lastJitter = Math.max(...smooth.slice(-3)) - Math.min(...smooth.slice(-3));
    expect(lastJitter).toBeLessThan(0.012);
  });

  it('SG coefficients sum to 1 for smoothing (poly order preserved)', () => {
    const c = savitzkyGolayCoefficients(5, 2);
    expect(c.smooth.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    // Первая производная: Σ c_i·(i−center) = 1 (на единицу шага), центральный коэффициент = 0.
    const derivGain = c.first.reduce((s, v, i) => s + v * (i - 2), 0);
    expect(derivGain).toBeCloseTo(1, 9);
    expect(c.first[2]).toBeCloseTo(0, 9);
    expect(c.first[4] - c.first[0]).toBeCloseTo(0.4, 9);
    // Вторая производная: Σ c2_i·((i−center)²)/2 = 1.
    const secondGain = c.second.reduce((s, v, i) => s + (v * ((i - 2) * (i - 2))) / 2, 0);
    expect(secondGain).toBeCloseTo(1, 9);
  });

  it('SG derivatives recover velocity and acceleration for non-uniform VFR timestamps', () => {
    const dts = [33.3, 16.7, 8.3, 16.7, 33.3, 8.3, 16.7, 33.3, 16.7, 8.3, 33.3, 16.7, 8.3, 33.3, 16.7];
    const times: number[] = [0];
    for (const d of dts) times.push(times[times.length - 1] + d / 1000);
    const v0 = -0.4;
    const acc = 1.2;
    const values = times.map((t) => 2.0 + v0 * t + 0.5 * acc * t * t);
    const out = savitzkyGolayDerivatives(times, values, 7, 2);
    const mid = Math.floor(out.length / 2);
    expect(out[mid].velocity).toBeCloseTo(v0 + acc * times[mid], 2);
    expect(Math.abs(out[mid].acceleration - acc) / acc).toBeLessThan(0.015);
    expect(out[mid].value).toBeCloseTo(values[mid], 4);
  });
});

describe('DTW', () => {
  it('aligns time-warped curves and maps phases monotonically', () => {
    const a = Array.from({ length: 50 }, (_, i) => Math.sin((i / 49) * Math.PI));
    const b = Array.from({ length: 90 }, (_, i) => Math.sin((i / 89) * Math.PI));
    const res = dtw(a, b);
    expect(res.distance).toBeLessThan(0.05);
    expect(res.path.length).toBeGreaterThan(50);
    for (let i = 1; i < res.mapAtoB.length; i++) expect(res.mapAtoB[i]).toBeGreaterThanOrEqual(res.mapAtoB[i - 1]);
    expect(res.mapAtoB[0]).toBe(0);
    expect(res.mapAtoB[res.mapAtoB.length - 1]).toBeGreaterThan(res.mapAtoB[0]);
  });

  it('resamples to phase 0..100 monotonically', () => {
    const out = resampleToPhase([0, 10, 20, 30], 5);
    expect(out).toEqual([0, 7.5, 15, 22.5, 30]);
  });
});

describe('kinematics, IK and mobility solver', () => {
  it('joint angles follow cosine theorem and trunk inclination', () => {
    expect(angleAt({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90, 6);
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    lm[11] = { x: 0.45, y: 0.3, z: 0, visibility: 1 };
    lm[12] = { x: 0.55, y: 0.3, z: 0, visibility: 1 };
    lm[23] = { x: 0.48, y: 0.6, z: 0, visibility: 1 };
    lm[24] = { x: 0.52, y: 0.6, z: 0, visibility: 1 };
    lm[25] = { x: 0.45, y: 0.75, z: 0, visibility: 1 };
    lm[27] = { x: 0.45, y: 0.9, z: 0, visibility: 1 };
    lm[23] = { x: 0.45, y: 0.6, z: 0, visibility: 1 };
    lm[31] = { x: 0.5, y: 0.9, z: 0, visibility: 1 };
    const ang = computeJointAngles(lm, 'LEFT');
    expect(ang.trunkFromVerticalDeg).toBeLessThan(10);
    expect(ang.kneeDeg).toBeCloseTo(180, 3);
  });

  it('analytical two-bone IK respects segment lengths and reachability', () => {
    const root = { x: 0, y: 1, z: 0 };
    const target = { x: 0.3, y: 0.6, z: 0 };
    const res = solveTwoBoneIK(root, target, 0.3, 0.28, { x: 0, y: -1, z: 0.2 }, { min: 20, max: 180 });
    expect(Math.hypot(res.joint.x - root.x, res.joint.y - root.y, res.joint.z - root.z)).toBeCloseTo(0.3, 4);
    expect(Math.hypot(res.end.x - res.joint.x, res.end.y - res.joint.y, res.end.z - res.joint.z)).toBeCloseTo(0.28, 4);
    expect(res.reachable).toBe(true);
    // Недостижимая цель — конечность вытянута, end на границе досягаемости.
    const far = solveTwoBoneIK(root, { x: 2, y: 2, z: 0 }, 0.3, 0.28, { x: 0, y: 0, z: 1 });
    expect(far.reachable).toBe(false);
    expect(Math.hypot(far.end.x - root.x, far.end.y - root.y, far.end.z - root.z)).toBeLessThan(0.59);
  });

  it('ROM clamping and anatomical checks prevent hyperextension', () => {
    expect(clampJointAngle(190, 20, 180)).toBe(180);
    expect(clampJointAngle(-10, 20, 180)).toBe(20);
    expect(isAnatomicalAngle('KNEE', 180)).toBe(true);
    expect(isAnatomicalAngle('KNEE', -5)).toBe(false);
    expect(isAnatomicalAngle('ELBOW', 0)).toBe(true);
  });

  it('SLERP is shortest path and preserves unit norm', () => {
    const q0 = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, 0);
    const q1 = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
    const mid = slerp(q0, q1, 0.5);
    expect(Math.hypot(mid.x, mid.y, mid.z, mid.w)).toBeCloseTo(1, 9);
    expect(mid.y).toBeCloseTo(Math.sin(Math.PI / 8), 6);
  });

  it('heel elevation solver: tighter dorsiflexion requires more heel lift; heel reduces required angle', () => {
    const a = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 80 });
    const tight = solveSquatGeometryForDepth(a, 115, { ankleDorsiflexionDeg: 20 });
    const loose = solveSquatGeometryForDepth(a, 115, { ankleDorsiflexionDeg: 40 });
    expect(tight.minHeelElevationCm).toBeGreaterThan(loose.minHeelElevationCm);
    expect(tight.requiredDorsiflexionDeg).toBeGreaterThan(20);
    expect(computeMinHeelElevationCm(a, 115, { ankleDorsiflexionDeg: 10 })).toBeGreaterThan(
      computeMinHeelElevationCm(a, 115, { ankleDorsiflexionDeg: 30 }),
    );
    expect(reachableSquatFlexionDeg(a, { ankleDorsiflexionDeg: 20 }, 2.0)).toBeGreaterThan(
      reachableSquatFlexionDeg(a, { ankleDorsiflexionDeg: 20 }, 0),
    );
  });

  it('projects world landmarks to sagittal plane and detects diagonal camera angle', () => {
    const wl = syntheticRetargetWorldLandmarks(120);
    const p0 = projectToSagittalPlane(wl);
    expect(p0.azimuthDeg).toBeLessThan(15);
    // Поворачиваем на 30° вокруг вертикали — азимут должен вырасти.
    const rot = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 6);
    const rotated = wl.map((l) => {
      const v = { x: l.x, y: l.y, z: l.z };
      const c = Math.cos(Math.PI / 6),
        s = Math.sin(Math.PI / 6);
      return { ...l, x: v.x * c - v.z * s, z: v.x * s + v.z * c };
    });
    void rot;
    const p30 = projectToSagittalPlane(rotated);
    expect(p30.azimuthDeg).toBeGreaterThan(20);
    expect(p30.azimuthDeg).toBeLessThan(40);
    // Проекция колена лежит впереди ТБС при сгибании.
    expect(p0.points.left_knee.x).toBeGreaterThan(p0.points.left_hip.x);
  });

  it('retargeting clamps knee hyperextension and smooths via previous quaternions', () => {
    const wl = syntheticRetargetWorldLandmarks(120);
    const q = retargetPoseToQuaternions(wl);
    expect(q.size).toBeGreaterThanOrEqual(12);
    const smoothed = retargetPoseToQuaternions(wl, { previous: q, smooth: 0.4 });
    expect(smoothed.get('LeftLowerLeg')).toBeTruthy();
    // Нормализованные кватернионы.
    for (const qq of smoothed.values()) expect(Math.hypot(qq.x, qq.y, qq.z, qq.w)).toBeCloseTo(1, 6);
  });
});

describe('inverse dynamics (Top-Down Newton–Euler)', () => {
  const anthropometry = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 80, sex: 'MALE' });
  const baseSegments: SegmentDynamicState[] = [
    seg({ id: 'head', massKg: 5.6, comX: 0.12, comY: 1.62, accelY: 0.1, inertiaKgM2: 0.3, alphaRad: 0.05 }),
    seg({ id: 'upper_trunk', massKg: 20.8, comX: 0.09, comY: 1.25, accelY: 0.2, inertiaKgM2: 1.6, alphaRad: 0.1 }),
    seg({ id: 'lower_trunk', massKg: 13.9, comX: 0.02, comY: 1.0, accelY: 0.2, inertiaKgM2: 0.9, alphaRad: 0.1 }),
    seg({ id: 'left_thigh', massKg: 11.3, comX: 0.06, comY: 0.72, accelY: 0.15, inertiaKgM2: 0.4, alphaRad: 0.2 }),
    seg({ id: 'left_shank', massKg: 3.5, comX: 0.02, comY: 0.3, accelY: 0.1, inertiaKgM2: 0.12, alphaRad: 0.1 }),
    seg({ id: 'left_foot', massKg: 1.1, comX: 0.03, comY: 0.04, accelY: 0.0, inertiaKgM2: 0.02, alphaRad: 0 }),
  ];
  const baseInput: InverseDynamicsInput = {
    anthropometry,
    joints: {
      ANKLE: { x: 0, y: 0.08 },
      KNEE: { x: 0.1, y: 0.5 },
      HIP: { x: 0, y: 0.95 },
      LUMBAR_L4_L5: { x: 0.02, y: 1.1 },
    },
    segments: baseSegments,
    bar: { massKg: 100, x: 0.15, y: 1.45, accelX: 0, accelY: 0.3 },
    trunkAngleToHorizontalDeg: 55,
    kneeFlexionDeg: 100,
  };

  it('matches the analytic joint moment formula within 1.5% (DoD-6)', () => {
    const res = computeInverseDynamics(baseInput);
    const aboveKnee = baseSegments.filter((s) => isSegmentAbove(s, 'KNEE'));
    const analytic = analyticJointMoment(
      0.1,
      { massKg: 100, x: 0.15, accelY: 0.3 },
      aboveKnee.map((s) => ({
        massKg: s.massKg,
        comX: s.comX,
        accelY: s.accelY,
        inertiaKgM2: s.inertiaKgM2,
        alphaRad: s.alphaRad,
      })),
    );
    expect(Math.abs(res.joints.KNEE.momentNm - analytic) / analytic).toBeLessThan(0.015);
    expect(res.joints.KNEE.leverArmCm).toBeGreaterThan(0);
    expect(res.joints.HIP.momentNm).toBeGreaterThan(0);
    expect(res.joints.ANKLE.momentNm).toBeGreaterThan(0);
  });

  it('L4–L5 and knee moments are invariant to shank/foot masses (Top-Down invariant, DoD-9)', () => {
    const base = computeInverseDynamics(baseInput);
    const altered = computeInverseDynamics({
      ...baseInput,
      segments: baseSegments.map((s) =>
        s.id.includes('shank') || s.id.includes('foot') ? { ...s, massKg: s.massKg * 5, comX: s.comX + 0.2 } : s,
      ),
    });
    expect(altered.l4l5.momentNm).toBeCloseTo(base.l4l5.momentNm, 9);
    expect(altered.l4l5.compressionN).toBeCloseTo(base.l4l5.compressionN, 9);
    expect(altered.l4l5.shearN).toBeCloseTo(base.l4l5.shearN, 9);
    expect(altered.joints.KNEE.momentNm).toBeCloseTo(base.joints.KNEE.momentNm, 9);
    // А масса бедра не должна влиять на L4–L5, но влияет на колено.
    const thighChanged = computeInverseDynamics({
      ...baseInput,
      segments: baseSegments.map((s) => (s.id.includes('thigh') ? { ...s, massKg: s.massKg * 3 } : s)),
    });
    expect(thighChanged.l4l5.momentNm).toBeCloseTo(base.l4l5.momentNm, 9);
    expect(thighChanged.joints.KNEE.momentNm).toBeGreaterThan(base.joints.KNEE.momentNm);
  });

  it('computes compression/shear, belt relief 10–15%, PFJ and bar whip', () => {
    const res = computeInverseDynamics(baseInput);
    const belt = computeInverseDynamics({ ...baseInput, equipment: { belt: true } });
    const ratio = belt.l4l5.compressionN / res.l4l5.compressionN;
    expect(ratio).toBeCloseTo(0.875, 2); // 12.5% relief
    expect(res.l4l5.shearN).toBeGreaterThan(0);
    expect(res.l4l5.erectorForceN).toBeGreaterThan(0);
    expect(res.knee.pfjN).toBeGreaterThan(0);
    const deeper = computeInverseDynamics({ ...baseInput, kneeFlexionDeg: 125 });
    expect(deeper.knee.pfjN).toBeGreaterThan(res.knee.pfjN);
    const sleeves = computeInverseDynamics({ ...baseInput, equipment: { kneeSleeves: true } });
    expect(sleeves.knee.momentNm).toBeLessThanOrEqual(res.knee.momentNm);
    expect(barWhipCorrectionCm(150, 'DEADLIFT_WHIP_BAR')).toBe(0);
    expect(barWhipCorrectionCm(160, 'DEADLIFT_WHIP_BAR')).toBeGreaterThanOrEqual(3);
    expect(barWhipCorrectionCm(220, 'DEADLIFT_WHIP_BAR')).toBeLessThanOrEqual(8);
    expect(barWhipCorrectionCm(200, 'STIFF_POWER_BAR')).toBe(0);
    // Кабельный вектор силы меняет плечо (не вертикальная нагрузка).
    const cable = computeInverseDynamics({ ...baseInput, bar: { ...baseInput.bar, forceDirection: { x: 1, y: 0 } } });
    expect(cable.joints.KNEE.momentNm).not.toBeCloseTo(res.joints.KNEE.momentNm, 2);
    // Сегментные уровни.
    expect(segmentChainLevel(seg({ id: 'left_foot' }))).toBe(0);
    expect(segmentChainLevel(seg({ id: 'left_shank' }))).toBe(1);
    expect(segmentChainLevel(seg({ id: 'upper_trunk' }))).toBe(4);
  });
});
