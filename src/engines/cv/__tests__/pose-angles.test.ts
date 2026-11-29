import { describe, expect, it } from 'vitest';
import { armPoseAnglesFromLandmarks, hasArmPoseAngles, poseJointAngle, type PosePoint } from '../pose-angles.engine';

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
