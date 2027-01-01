import { describe, expect, it } from 'vitest';
import {
  MOVEMENT_RESULT_DISCLAIMER,
  POSE_IDX,
  angleDeg,
  buildMovementResultJson,
  computeMovementFrameAngles,
  kneeInwardDeg,
  leanFromVerticalDeg,
  movementQualityReasonEn,
  movementQualityReasonRu,
  movementSummaryText,
  segmentReps,
  smoothAngleSeries,
  summarizeMovement,
  tiltFromHorizontalDeg,
  type MovementFrameInput,
  type MovementLandmark,
} from '../movement-analysis.engine';
import {
  MOVEMENT_DISCLAIMER_RU,
  MOVEMENT_MODES,
  MOVEMENT_VIDEO_LIMITS,
  movementModeById,
  type MovementModeProfile,
} from '../../../data/studios/movement-profiles';

/** Синтетический кадр: обе ноги с заданным углом колена, туловище вертикально (или с наклоном). */
function frame(
  t: number,
  kneeL: number,
  kneeR: number = kneeL,
  opts: { trunkLeanDeg?: number; visibility?: number; hipL?: [number, number]; hipR?: [number, number] } = {},
): MovementFrameInput {
  const vis = opts.visibility ?? 0.95;
  const lm: MovementLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const set = (i: number, x: number, y: number) => {
    lm[i] = { x, y, visibility: vis };
  };
  const lean = ((opts.trunkLeanDeg ?? 0) * Math.PI) / 180;
  const hipMidX = 0.5;
  const hipY = 0.45;
  const shY = 0.25;
  const shMidX = hipMidX + Math.tan(lean) * (hipY - shY);
  set(POSE_IDX.lShoulder, shMidX - 0.05, shY);
  set(POSE_IDX.rShoulder, shMidX + 0.05, shY);
  const [hlx, hly] = opts.hipL || [0.45, hipY];
  const [hrx, hry] = opts.hipR || [0.55, hipY];
  set(POSE_IDX.lHip, hlx, hly);
  set(POSE_IDX.rHip, hrx, hry);

  const leg = (side: 'left' | 'right', hipX: number, hipYv: number, deg: number) => {
    const kneeY = hipYv + 0.15;
    const kneeIdx = side === 'left' ? POSE_IDX.lKnee : POSE_IDX.rKnee;
    const ankleIdx = side === 'left' ? POSE_IDX.lAnkle : POSE_IDX.rAnkle;
    const footIdx = side === 'left' ? POSE_IDX.lFoot : POSE_IDX.rFoot;
    set(kneeIdx, hipX, kneeY);
    const theta = ((180 - deg) * Math.PI) / 180;
    // ankle: вниз от колена; при deg=180 — строго вниз (прямая нога).
    set(ankleIdx, hipX + 0.15 * Math.sin(theta), kneeY + 0.15 * Math.cos(theta));
    set(footIdx, hipX + 0.15 * Math.sin(theta) + 0.02, kneeY + 0.15 * Math.cos(theta) + 0.05);
  };
  leg('left', hlx, hly, kneeL);
  leg('right', hrx, hry, kneeR);
  return { t, landmarks: lm };
}

const SQUAT: MovementModeProfile = movementModeById('squat')!;
const GAIT: MovementModeProfile = movementModeById('gait')!;
const SINGLE: MovementModeProfile = movementModeById('single_leg_squat')!;

describe('movement-profiles — 5 режимов', () => {
  it('5 режимов с уникальными id, фазами, метриками и эвристиками', () => {
    expect(MOVEMENT_MODES.map((m) => m.id)).toEqual(['squat', 'single_leg_squat', 'gait', 'jump', 'free']);
    expect(new Set(MOVEMENT_MODES.map((m) => m.id)).size).toBe(5);
    for (const m of MOVEMENT_MODES) {
      expect(m.label.length).toBeGreaterThan(2);
      expect(m.labelEn.length).toBeGreaterThan(2);
      expect(m.phases.length).toBeGreaterThanOrEqual(2);
      expect(m.metrics.length).toBeGreaterThanOrEqual(5);
      expect(m.tipsRu.length).toBeGreaterThanOrEqual(2);
      expect(['knee', 'hip', 'ankle', 'spine', 'neck']).toContain(m.defaultJoint);
      for (const h of m.heuristics) expect(h.noteRu.length).toBeGreaterThan(10);
    }
    expect(movementModeById('nope')).toBeUndefined();
    expect(MOVEMENT_DISCLAIMER_RU).toContain('Не диагноз');
  });
});

describe('movement-analysis — геометрия', () => {
  it('angleDeg: 180 прямая, 90 прямой угол, null при совпадающих точках', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 })).toBeCloseTo(180, 5);
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90, 5);
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0.866, y: 0.5 })).toBeCloseTo(60, 0);
  });

  it('наклоны: leanFromVerticalDeg и tiltFromHorizontalDeg', () => {
    expect(leanFromVerticalDeg({ x: 0, y: 0 }, { x: 0, y: -1 })).toBeCloseTo(0, 5);
    expect(leanFromVerticalDeg({ x: 0, y: 0 }, { x: 1, y: -1 })).toBeCloseTo(45, 5);
    expect(leanFromVerticalDeg({ x: 0, y: 0 }, { x: 0, y: 0 })).toBeNull();
    expect(tiltFromHorizontalDeg({ x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(0, 5);
    expect(tiltFromHorizontalDeg({ x: 0, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(45, 5);
  });

  it('kneeInwardDeg: колено ровно на линии → ~0; внутрь → >0', () => {
    const hip = { x: 0.4, y: 0.4 };
    const ankle = { x: 0.4, y: 0.8 };
    expect(kneeInwardDeg(hip, { x: 0.4, y: 0.6 }, ankle, 'left') as number).toBeCloseTo(0, 5);
    // левое колено: внутрь = в сторону центра (меньше x при левой ноге справа на экране)
    expect(kneeInwardDeg(hip, { x: 0.35, y: 0.6 }, ankle, 'left') as number).toBeGreaterThan(0);
    expect(kneeInwardDeg(hip, { x: 0.45, y: 0.6 }, ankle, 'right') as number).toBeGreaterThan(0);
    expect(kneeInwardDeg(hip, { x: 0.4, y: 0.4 }, ankle, 'left')).toBeNull();
  });

  it('computeMovementFrameAngles: стоя прямо → колено ~180, наклон ~0, видимость 0.95', () => {
    const a = computeMovementFrameAngles(frame(0, 180));
    expect(a.kneeL).toBeCloseTo(180, 0);
    expect(a.kneeR).toBeCloseTo(180, 0);
    expect(a.hipL).toBeCloseTo(180, 0);
    expect(a.trunkLean).toBeCloseTo(0, 1);
    expect(a.visibility).toBeCloseTo(0.95, 2);
    expect(a.kneeL).not.toBeNull();
    expect(a.kneeInL).not.toBeNull();
  });

  it('computeMovementFrameAngles: присед 90° → угол колена ~90, наклон туловища 30°', () => {
    const a = computeMovementFrameAngles(frame(0.5, 90, 90, { trunkLeanDeg: 30 }));
    expect(a.kneeL as number).toBeCloseTo(90, 0);
    expect(a.trunkLean as number).toBeCloseTo(30, 0);
    expect(a.pelvicTilt as number).toBeCloseTo(0, 1);
  });

  it('пустой кадр: все углы null, видимость 0', () => {
    const a = computeMovementFrameAngles({ t: 0, landmarks: [] });
    expect(a.kneeL).toBeNull();
    expect(a.trunkLean).toBeNull();
    expect(a.visibility).toBe(0);
  });
});

describe('movement-analysis — сглаживание и повторы', () => {
  it('smoothAngleSeries сглаживает и игнорирует null', () => {
    const sm = smoothAngleSeries([100, 110, 120, null, 100], 1);
    expect(sm[1]).toBeCloseTo(110, 5);
    expect(sm[3]).toBeNull();
    expect(sm[0]).toBeCloseTo(105, 5);
    expect(smoothAngleSeries([], 2)).toEqual([]);
  });

  it('segmentReps: 3 приседания → 3 повтора с фазами, ROM и темпом', () => {
    const seq = [170, 150, 120, 95, 90, 95, 120, 145, 170];
    const frames: MovementFrameInput[] = [];
    let t = 0;
    for (let rep = 0; rep < 3; rep += 1) {
      for (const k of seq) {
        frames.push(frame(t, k));
        t += 0.4;
      }
    }
    const angles = frames.map(computeMovementFrameAngles);
    const reps = segmentReps(angles, { minRomDeg: 20 });
    expect(reps).toHaveLength(3);
    for (const r of reps) {
      expect(r.maxAngle).toBeGreaterThan(160);
      expect(r.minAngle).toBeLessThan(100);
      expect(r.romDeg).toBeGreaterThan(60);
      expect(r.eccentricMs).toBeGreaterThan(0);
      expect(r.concentricMs).toBeGreaterThan(0);
      expect(r.tempo).not.toBeNull();
    }
    expect(reps.map((r) => r.index)).toEqual([0, 1, 2]);
  });

  it('segmentReps: малая амплитуда (< minRom) не считается повтором', () => {
    const angles = [170, 160, 150, 160, 170].map((k, i) => computeMovementFrameAngles(frame(i * 0.4, k)));
    expect(segmentReps(angles, { minRomDeg: 20 })).toEqual([]);
  });
});

describe('movement-analysis — summarizeMovement', () => {
  const squatFrames = (): MovementFrameInput[] => {
    const seq = [170, 150, 120, 95, 90, 95, 120, 145, 170];
    const out: MovementFrameInput[] = [];
    let t = 0;
    for (let rep = 0; rep < 3; rep += 1) {
      for (const k of seq) {
        out.push(frame(t, k));
        t += 0.4;
      }
    }
    return out;
  };

  it('присед 3 повтора: метрики, флаг глубокого приседа, симметрия 0', () => {
    const res = summarizeMovement(squatFrames(), SQUAT);
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('squat');
    expect(res.repCount).toBe(3);
    expect(res.reps).toHaveLength(3);
    expect(res.stepCount).toBeNull();
    expect(res.kneeMinDeg as number).toBeLessThan(95);
    expect(res.peakKneeFlexionDeg as number).toBeGreaterThan(85);
    expect(res.kneeRomDeg as number).toBeGreaterThan(60);
    expect(res.trunkLeanMaxDeg as number).toBeLessThan(5);
    expect(res.symmetry.kneeDeltaDeg as number).toBeLessThan(1);
    expect(res.flags.map((f) => f.id)).toContain('deep_squat');
    expect(res.flags.every((f) => f.heuristic === true)).toBe(true);
    expect(res.meanTempo as number).toBeGreaterThan(0.5);
    expect(typeof res.meanEccentricMs).toBe('number');
    expect(typeof res.meanConcentricMs).toBe('number');
    expect(res.meanVisibility).toBeCloseTo(0.95, 2);
    expect(res.frames).toHaveLength(27);
  });

  it('асимметрия колен L/R > 10° → флаг knee_symmetry', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 12; i += 1) frames.push(frame(i * 0.3, 90, 125));
    const res = summarizeMovement(frames, SQUAT);
    expect(res.ok).toBe(true);
    expect(res.symmetry.kneeDeltaDeg as number).toBeGreaterThan(10);
    expect(res.flags.map((f) => f.id)).toContain('knee_symmetry');
    expect(res.symmetry.framesBoth).toBe(12);
  });

  it('наклон туловища > 45° → флаг trunk_lean', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 10; i += 1) frames.push(frame(i * 0.5, 120, 120, { trunkLeanDeg: 55 }));
    const res = summarizeMovement(frames, SQUAT);
    expect(res.trunkLeanMaxDeg as number).toBeGreaterThan(45);
    expect(res.flags.map((f) => f.id)).toContain('trunk_lean');
  });

  it('вальгус-тренд (single_leg_squat): колено внутрь → флаг knee_valgus', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 12; i += 1) {
      const f = frame(i * 0.3, 100, 100);
      // сдвигаем колени внутрь (к центру): левое — влево, правое — вправо
      f.landmarks[POSE_IDX.lKnee] = { ...f.landmarks[POSE_IDX.lKnee], x: f.landmarks[POSE_IDX.lKnee].x - 0.03 };
      f.landmarks[POSE_IDX.rKnee] = { ...f.landmarks[POSE_IDX.rKnee], x: f.landmarks[POSE_IDX.rKnee].x + 0.03 };
      frames.push(f);
    }
    const res = summarizeMovement(frames, SINGLE);
    expect(res.ok).toBe(true);
    expect(res.flags.map((f) => f.id)).toContain('knee_valgus');
  });

  it('ходьба: шаги и кадэнс, без повторов', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 40; i += 1) {
      const k = 168 - 35 * Math.max(0, Math.sin((i / 40) * Math.PI * 6));
      frames.push(frame(i * 0.2, k));
    }
    const res = summarizeMovement(frames, GAIT);
    expect(res.ok).toBe(true);
    expect(res.repCount).toBe(0);
    expect(res.stepCount).toBeGreaterThanOrEqual(2);
    expect(res.cadenceStepsPerMin as number).toBeGreaterThan(0);
    expect(res.reps.length).toBe(res.stepCount);
  });

  it('free: без сегментации повторов и шагов, метрики считаются', () => {
    const res = summarizeMovement(squatFrames(), movementModeById('free')!);
    expect(res.ok).toBe(true);
    expect(res.repCount).toBe(0);
    expect(res.stepCount).toBeNull();
    expect(res.kneeMinDeg).not.toBeNull();
  });

  it('quality-gate: no_pose / too_few_frames / low_visibility / too_short', () => {
    expect(summarizeMovement([], SQUAT)).toMatchObject({ ok: false, reason: 'no_pose' });
    expect(summarizeMovement([frame(0, 170), frame(0.5, 170), frame(1, 170)], SQUAT)).toMatchObject({
      ok: false,
      reason: 'too_few_frames',
    });
    const lowVis = Array.from({ length: 10 }, (_, i) => frame(i * 0.3, 170, 170, { visibility: 0.2 }));
    expect(summarizeMovement(lowVis, SQUAT)).toMatchObject({ ok: false, reason: 'low_visibility' });
    const short = Array.from({ length: 8 }, (_, i) => frame(i * 0.05, 170));
    expect(summarizeMovement(short, SQUAT)).toMatchObject({ ok: false, reason: 'too_short' });
    expect(summarizeMovement(short, SQUAT).frames.length).toBe(8);
  });

  it('детерминизм: одинаковый вход → одинаковый результат', () => {
    const a = summarizeMovement(squatFrames(), SQUAT);
    const b = summarizeMovement(squatFrames(), SQUAT);
    expect(a).toEqual(b);
  });

  it('пороги по умолчанию и подписи причин', () => {
    expect(MOVEMENT_VIDEO_LIMITS.minUsableFrames).toBeGreaterThan(2);
    expect(movementQualityReasonRu('low_visibility')).toContain('не удалось оценить');
    expect(movementQualityReasonEn('low_visibility')).toContain('could not evaluate');
    expect(movementQualityReasonRu(undefined)).toContain('Не удалось');
    expect(movementQualityReasonEn('no_pose')).toContain('No pose');
  });
});

describe('movement-analysis — экспорт', () => {
  it('buildMovementResultJson: версия, дисклеймер, кривые, число кадров', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 12; i += 1) frames.push(frame(i * 0.4, 170 - (i % 4) * 20));
    const res = summarizeMovement(frames, SQUAT);
    const json = buildMovementResultJson(res, SQUAT, '2027-01-02T00:00:00.000Z');
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(1);
    expect(parsed.kind).toBe('movement-analysis');
    expect(parsed.createdAt).toBe('2027-01-02T00:00:00.000Z');
    expect(parsed.mode).toBe('squat');
    expect(parsed.disclaimer).toBe(MOVEMENT_RESULT_DISCLAIMER);
    expect(parsed.summary.frames).toBe(12);
    expect(parsed.curves).toHaveLength(12);
    expect(parsed.curves[0]).toHaveProperty('kneeL');
    expect(parsed.curves[0]).toHaveProperty('trunkLean');
    expect(parsed.profileHeuristics.length).toBeGreaterThan(0);
  });

  it('movementSummaryText: ok и отказ', () => {
    const frames: MovementFrameInput[] = [];
    for (let i = 0; i < 12; i += 1) frames.push(frame(i * 0.4, 170 - Math.min(80, i * 10)));
    const ok = summarizeMovement(frames, SQUAT);
    const text = movementSummaryText(ok, 'Приседание');
    expect(text).toContain('Приседание');
    expect(text).toContain('мин. угол колена');
    const bad = summarizeMovement([], SQUAT);
    expect(movementSummaryText(bad, 'Приседание')).toContain('не удалось оценить');
  });
});
