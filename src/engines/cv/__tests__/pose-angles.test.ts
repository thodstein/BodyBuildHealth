import { describe, expect, it } from 'vitest';
import {
  armPoseAnglesFromLandmarks,
  hasArmPoseAngles,
  hasArmPoseSummaryCore,
  poseJointAngle,
  summarizeArmPoseFrames,
  type ArmPoseSummary,
  type PosePoint,
} from '../pose-angles.engine';

function landmarks(overrides: Record<number, PosePoint> = {}): PosePoint[] {
  const base: PosePoint[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.9 }));
  // Базовая поза: обе руки выпрямлены вниз (180° локоть/плечо), кисть прямо.
  const set = (i: number, x: number, y: number) => (base[i] = { x, y, visibility: 0.9 });
  for (const [s, e, w, f, h] of [
    [11, 13, 15, 19, 23],
    [12, 14, 16, 20, 24],
  ] as const) {
    set(h, 0, -1);
    set(s, 0, 0);
    set(e, 0, 1);
    set(w, 0, 2);
    set(f, 0, 3);
  }
  for (const [i, p] of Object.entries(overrides)) base[Number(i)] = p;
  return base;
}

describe('armPoseAnglesFromLandmarks', () => {
  it('прямая рука — локоть/плечо 180°, кисть 180°', () => {
    const a = armPoseAnglesFromLandmarks(landmarks());
    expect(a.left.elbow).toBe(180);
    expect(a.left.shoulder).toBe(180);
    expect(a.left.wrist).toBe(180);
    expect(a.right.elbow).toBe(180);
    expect(hasArmPoseAngles(a)).toBe(true);
  });

  it('согнутый локоть 90°, отклонение кисти 90°', () => {
    const a = armPoseAnglesFromLandmarks(
      landmarks({
        15: { x: 1, y: 1, visibility: 0.9 }, // запястье вбок → локоть 90
        19: { x: 1, y: 2, visibility: 0.9 }, // палец вниз → кисть 90
      }),
    );
    expect(a.left.elbow).toBe(90);
    expect(a.left.wrist).toBe(90);
    expect(a.right.elbow).toBe(180);
  });

  it('низкая видимость/отсутствие точек → null, а не 0°', () => {
    const a = armPoseAnglesFromLandmarks(
      landmarks({
        13: { x: 0, y: 1, visibility: 0.1 }, // локоть почти не виден
        11: { x: 0, y: 0, visibility: 0.1 },
      }),
    );
    expect(a.left.elbow).toBeNull();
    expect(a.left.shoulder).toBeNull();
    expect(armPoseAnglesFromLandmarks(null).left.elbow).toBeNull();
    expect(poseJointAngle(null, { x: 0, y: 0 }, null)).toBeNull();
    expect(hasArmPoseAngles(armPoseAnglesFromLandmarks(null))).toBe(false);
  });

  it('битые координаты (NaN) не дают NaN-угол', () => {
    const a = armPoseAnglesFromLandmarks(landmarks({ 14: { x: NaN, y: 0, visibility: 0.9 } }));
    expect(a.right.elbow).toBeNull();
  });
});

/** Согнутая левая рука: локоть и кисть по 90°, плечо остаётся 180°. */
const bentLeft = (): PosePoint[] =>
  landmarks({
    15: { x: 1, y: 1, visibility: 0.9 },
    19: { x: 1, y: 2, visibility: 0.9 },
  });

/** Кадр без позы: все точки рук/таза ниже порога видимости → углов нет. */
const poseLess = (): PosePoint[] => {
  const hidden: Record<number, PosePoint> = {};
  for (let i = 11; i <= 24; i++) hidden[i] = { x: 0, y: 0, visibility: 0.05 };
  return landmarks(hidden);
};

describe('summarizeArmPoseFrames', () => {
  it('min/max/median по валидным кадрам, n кадров', () => {
    const s = summarizeArmPoseFrames([landmarks(), bentLeft(), landmarks()]);
    expect(s.left.elbow).toEqual({ min: 90, max: 180, median: 180, n: 3 });
    expect(s.left.shoulder).toEqual({ min: 180, max: 180, median: 180, n: 3 });
    expect(s.left.wrist.min).toBe(90);
    expect(s.left.wrist.max).toBe(180);
    expect(s.right.elbow).toEqual({ min: 180, max: 180, median: 180, n: 3 });
    expect(s.n).toBe(3);
    expect(s.frames).toBe(3);
  });

  it('чётное число значений — медиана средняя двух центральных', () => {
    const s = summarizeArmPoseFrames([bentLeft(), landmarks()]);
    expect(s.left.elbow.median).toBe(135);
    expect(s.left.elbow.min).toBe(90);
    expect(s.left.elbow.max).toBe(180);
  });

  it('кадры без позы игнорируются (n меньше frames), null не считается', () => {
    const s = summarizeArmPoseFrames([poseLess(), landmarks(), poseLess()]);
    expect(s.frames).toBe(3);
    expect(s.n).toBe(1);
    expect(s.left.elbow).toEqual({ min: 180, max: 180, median: 180, n: 1 });
  });

  it('пусто → все null и n=0, без NaN', () => {
    const s = summarizeArmPoseFrames([]);
    expect(s.n).toBe(0);
    expect(s.frames).toBe(0);
    for (const side of [s.left, s.right]) {
      for (const joint of [side.shoulder, side.elbow, side.wrist]) {
        expect(joint).toEqual({ min: null, max: null, median: null, n: 0 });
      }
    }
    const empty = summarizeArmPoseFrames(null);
    expect(empty.n).toBe(0);
    expect(empty.left.elbow.median).toBeNull();
  });

  it('битые координаты не дают NaN в сводке', () => {
    const s = summarizeArmPoseFrames([landmarks({ 14: { x: NaN, y: 0, visibility: 0.9 } })]);
    expect(s.right.elbow.min).toBeNull();
    expect(s.right.elbow.median).toBeNull();
    for (const side of [s.left, s.right]) {
      for (const joint of [side.shoulder, side.elbow, side.wrist]) {
        expect(Number.isNaN(joint.min as number)).toBe(false);
        expect(Number.isNaN(joint.median as number)).toBe(false);
      }
    }
  });

  it('hasArmPoseSummaryCore: один кадр/только кисть — не «измерено»', () => {
    const wristOnly: ArmPoseSummary = JSON.parse(JSON.stringify(summarizeArmPoseFrames([])));
    wristOnly.frames = 3;
    wristOnly.n = 3;
    wristOnly.left.wrist = { min: 150, max: 170, median: 160, n: 3 };
    expect(hasArmPoseSummaryCore(wristOnly)).toBe(false);
    expect(hasArmPoseSummaryCore(null)).toBe(false);
    const oneFrame = summarizeArmPoseFrames([landmarks()]);
    expect(hasArmPoseSummaryCore(oneFrame)).toBe(false);
    const threeFrames = summarizeArmPoseFrames([landmarks(), landmarks(), landmarks()]);
    expect(hasArmPoseSummaryCore(threeFrames)).toBe(true);
  });
});
