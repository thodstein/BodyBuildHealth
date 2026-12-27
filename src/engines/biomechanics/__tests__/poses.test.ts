import { describe, expect, it } from 'vitest';
import {
  BODYBUILDING_POSES_SOURCE_NOTE,
  DOUBLE_BICEPS_FRONT_REFERENCE,
  POSE_DEFINITIONS,
  POSE_IDS,
  angleDeg,
  evaluateBodybuildingPose,
  formatPoseAngleRu,
  poseViewHintRu,
  type MeasurePoseId,
  type PoseLandmarkLike,
} from '../poses';

const MEASURE_POSE_IDS: readonly MeasurePoseId[] = [
  'side_chest',
  'triceps_side',
  'lat_spread_front',
  'lat_spread_back',
  'abs_thigh',
  'most_muscular',
];

const D2R = Math.PI / 180;

function fromPolar(origin: { x: number; y: number }, deg: number, len: number) {
  return { x: origin.x + Math.cos(deg * D2R) * len, y: origin.y + Math.sin(deg * D2R) * len };
}

function blankLandmarks(visibility: number | undefined = 0.95): PoseLandmarkLike[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
}

interface FrontDoubleBicepsSpec {
  leftShoulderDeg?: number;
  rightShoulderDeg?: number;
  leftElbowDeg?: number;
  rightElbowDeg?: number;
  withLegs?: boolean;
  visibility?: number | undefined;
}

/**
 * Геометрия спереди: плечи на y=0.30, локоть отведён под углом shoulderDeg,
 * предплечье — под углом elbowDeg к плечу. Углы совпадают с DOUBLE_BICEPS-ориентирами.
 */
function buildFrontDoubleBiceps(spec: FrontDoubleBicepsSpec = {}): PoseLandmarkLike[] {
  const {
    leftShoulderDeg = 155,
    rightShoulderDeg = 160,
    leftElbowDeg = 90,
    rightElbowDeg = 95,
    withLegs = true,
    visibility = 0.95,
  } = spec;
  const lm = blankLandmarks(visibility);
  const set = (idx: number, p: { x: number; y: number }) => {
    lm[idx] = { x: p.x, y: p.y, visibility };
  };
  const LS = { x: 0.42, y: 0.3 };
  const RS = { x: 0.58, y: 0.3 };
  const LE = fromPolar(LS, leftShoulderDeg, 0.11);
  const LW = fromPolar(LE, leftShoulderDeg + 180 - leftElbowDeg, 0.11);
  const RE = fromPolar(RS, 180 + rightShoulderDeg, 0.11);
  const RW = fromPolar(RE, rightShoulderDeg + rightElbowDeg, 0.11);
  set(11, LS);
  set(12, RS);
  set(13, LE);
  set(14, RE);
  set(15, LW);
  set(16, RW);
  if (withLegs) {
    set(23, { x: 0.44, y: 0.55 });
    set(24, { x: 0.56, y: 0.55 });
    set(25, { x: 0.44, y: 0.72 });
    set(26, { x: 0.56, y: 0.72 });
    set(27, { x: 0.44, y: 0.9 });
    set(28, { x: 0.56, y: 0.9 });
  }
  return lm;
}

/**
 * Та же геометрия, но в пиксельном пространстве кадра width×height: точки строятся полярно
 * в пикселях и переводятся в нормализованные координаты MediaPipe (x/width, y/height).
 * Углы в пикселях равны заданным shoulder/elbow, хотя нормализованные координаты искажены аспектом.
 */
function buildFrontDoubleBicepsInFrame(
  width: number,
  height: number,
  spec: FrontDoubleBicepsSpec = {},
): PoseLandmarkLike[] {
  const {
    leftShoulderDeg = 160,
    rightShoulderDeg = 160,
    leftElbowDeg = 90,
    rightElbowDeg = 95,
    withLegs = true,
    visibility = 0.95,
  } = spec;
  const lm = blankLandmarks(visibility);
  const fromPolarPx = (origin: { px: number; py: number }, deg: number, len: number) => ({
    px: origin.px + Math.cos(deg * D2R) * len,
    py: origin.py + Math.sin(deg * D2R) * len,
  });
  const setPx = (idx: number, p: { px: number; py: number }) => {
    lm[idx] = { x: p.px / width, y: p.py / height, visibility };
  };
  const armPx = 0.11 * width;
  const LS = { px: 0.42 * width, py: 0.3 * height };
  const RS = { px: 0.58 * width, py: 0.3 * height };
  const LE = fromPolarPx(LS, leftShoulderDeg, armPx);
  const LW = fromPolarPx(LE, leftShoulderDeg + 180 - leftElbowDeg, armPx);
  const RE = fromPolarPx(RS, 180 + rightShoulderDeg, armPx);
  const RW = fromPolarPx(RE, rightShoulderDeg + rightElbowDeg, armPx);
  setPx(11, LS);
  setPx(12, RS);
  setPx(13, LE);
  setPx(14, RE);
  setPx(15, LW);
  setPx(16, RW);
  if (withLegs) {
    setPx(23, { px: 0.44 * width, py: 0.55 * height });
    setPx(24, { px: 0.56 * width, py: 0.55 * height });
    setPx(25, { px: 0.44 * width, py: 0.72 * height });
    setPx(26, { px: 0.56 * width, py: 0.72 * height });
    setPx(27, { px: 0.44 * width, py: 0.9 * height });
    setPx(28, { px: 0.56 * width, py: 0.9 * height });
  }
  return lm;
}

function criterionById(
  result: ReturnType<typeof evaluateBodybuildingPose>,
  id: string,
): ReturnType<typeof evaluateBodybuildingPose>['criteria'][number] {
  const found = result.criteria.find((c) => c.id === id);
  expect(found, `критерий ${id} должен существовать`).toBeTruthy();
  return found!;
}

const hasCyrillic = (s: string) => /[А-Яа-яЁё]/.test(s);

describe('poses.ts — angleDeg', () => {
  it('считает углы на известных треугольниках (0..180, округление до 0.1)', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(90);
    expect(angleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBe(180);
    expect(angleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: Math.sqrt(3) / 2 })).toBeCloseTo(60, 1);
    expect(angleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 })).toBe(45);
  });

  it('устойчив к NaN, нулю и мусору — возвращает NaN, не бросает', () => {
    expect(Number.isNaN(angleDeg({ x: NaN, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }))).toBe(true);
    expect(Number.isNaN(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }))).toBe(true);
    expect(Number.isNaN(angleDeg({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }))).toBe(true);
    expect(Number.isNaN(angleDeg(null, { x: 0, y: 0 }, { x: 1, y: 0 }))).toBe(true);
    expect(Number.isNaN(angleDeg(undefined, undefined, undefined))).toBe(true);
    expect(() => angleDeg({ x: Infinity, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).not.toThrow();
  });

  it('учитывает аспект кадра: 45° в пикселях на 1280×778 дают 45°, без размеров — искажённый угол', () => {
    const frame = { width: 1280, height: 778 };
    const A = { x: 400 / frame.width, y: 300 / frame.height }; // над B
    const B = { x: 400 / frame.width, y: 500 / frame.height };
    const C = { x: 600 / frame.width, y: 300 / frame.height }; // правее на высоте A
    // В пикселях B→A = (0, -200), B→C = (200, -200) → 45°.
    expect(angleDeg(A, B, C, frame)).toBeCloseTo(45, 1);
    expect(angleDeg(A, B, C, { aspect: frame.width / frame.height })).toBeCloseTo(45, 1);
    // В старом normalized-пространстве (1:1) тот же треугольник даёт ~31°.
    const legacy = angleDeg(A, B, C);
    expect(legacy).toBeLessThan(40);
    expect(legacy).not.toBeCloseTo(45, 0);
  });
});

describe('poses.ts — formatPoseAngleRu и определения', () => {
  it('форматирует углы с ° и округлением до 0.1', () => {
    expect(formatPoseAngleRu(90)).toBe('90.0°');
    expect(formatPoseAngleRu(90.04)).toBe('90.0°');
    expect(formatPoseAngleRu(90.06)).toBe('90.1°');
    expect(formatPoseAngleRu(null)).toBe('—');
    expect(formatPoseAngleRu(NaN)).toBe('—');
  });

  it('экспортирует все классические позы и русские определения; источник — референсный прототип, не судейство', () => {
    expect(POSE_IDS).toEqual([
      'double_biceps_front',
      'double_biceps_back',
      'side_chest',
      'triceps_side',
      'lat_spread_front',
      'lat_spread_back',
      'abs_thigh',
      'most_muscular',
      'free',
    ]);
    expect(POSE_IDS.length).toBe(9);
    expect(Object.keys(POSE_DEFINITIONS).sort()).toEqual([...POSE_IDS].sort());
    expect(POSE_DEFINITIONS.double_biceps_front.labelRu).toBe('Двойной бицепс спереди');
    expect(POSE_DEFINITIONS.double_biceps_front.kind).toBe('reference');
    expect(POSE_DEFINITIONS.double_biceps_back.labelRu).toBe('Двойной бицепс сзади');
    expect(POSE_DEFINITIONS.double_biceps_back.kind).toBe('reference');
    expect(POSE_DEFINITIONS.double_biceps_back.referenceNoteRu).toMatch(/перенесены с переднего ракурса/);
    expect(POSE_DEFINITIONS.double_biceps_back.referenceNoteRu).toMatch(/не судейская оценка/);
    expect(POSE_DEFINITIONS.double_biceps_back.criteriaSummaryRu.join(' ')).toMatch(/60–110°/);
    expect(POSE_DEFINITIONS.double_biceps_back.criteriaSummaryRu.join(' ')).toMatch(/≥140°/);
    expect(POSE_DEFINITIONS.double_biceps_back.criteriaSummaryRu.join(' ')).toMatch(/перенесён/);
    expect(POSE_DEFINITIONS.free.labelRu).toBe('Свободная поза');
    expect(POSE_DEFINITIONS.free.kind).toBe('free');
    for (const id of MEASURE_POSE_IDS) {
      const def = POSE_DEFINITIONS[id];
      expect(def.kind).toBe('measure');
      expect(def.id).toBe(id);
      expect(hasCyrillic(def.labelRu)).toBe(true);
      expect(def.descriptionRu).toMatch(/вердикт не выносится/);
      expect(def.referenceNoteRu).toBe('Ориентиры не калиброваны; только измерения, без оценки.');
      expect(def.criteriaSummaryRu.length).toBeGreaterThan(0);
      expect(def.criteriaSummaryRu.join(' ')).not.toMatch(/\d/);
    }
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/референсного прототипа/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/не судейские нормы/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/не медицинские нормативы/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/перенесены с переднего ракурса на задний/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/не судейская оценка/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).toMatch(/измерения без калиброванных ориентиров и без вердикта/);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).not.toMatch(/https?:\/\//i);
    expect(BODYBUILDING_POSES_SOURCE_NOTE).not.toMatch(/BODYBUILDING-POSES-DETECTION|guilhermegobbo|github/i);
    expect(DOUBLE_BICEPS_FRONT_REFERENCE).toMatchObject({
      elbowMinDeg: 60,
      elbowMaxDeg: 110,
      shoulderMinDeg: 140,
      symmetryMaxDeltaDeg: 15,
      visibilityMin: 0.5,
    });
  });
});

describe('poses.ts — двойной бицепс спереди', () => {
  it('корректные углы (локти 90/95, плечи 155/160) → good, все критерии passed', () => {
    const lm = buildFrontDoubleBiceps();
    const r = evaluateBodybuildingPose('double_biceps_front', lm);

    expect(r.poseId).toBe('double_biceps_front');
    expect(r.personFound).toBe(true);
    expect(r.visibilityOk).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.verdict).toBe('good');
    expect(r.headlineRu).toBe('Хорошо');
    expect(r.angles.leftElbow).toBeCloseTo(90, 1);
    expect(r.angles.rightElbow).toBeCloseTo(95, 1);
    expect(r.angles.leftShoulder).toBeCloseTo(155, 1);
    expect(r.angles.rightShoulder).toBeCloseTo(160, 1);
    expect(r.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(r.symmetry.shoulderDelta).toBeCloseTo(5, 1);

    expect(r.criteria.map((c) => c.id)).toEqual([
      'elbow_left',
      'elbow_right',
      'shoulder_left',
      'shoulder_right',
      'symmetry_elbow',
      'symmetry_shoulder',
    ]);
    for (const c of r.criteria) {
      expect(c.passed).toBe(true);
      expect(c.severity).toBe('ok');
    }
    expect(r.warningsRu).toEqual([]);
    expect(r.tipsRu.length).toBeGreaterThan(0);
    expect(r.summaryRu).toMatch(/Ориентиры двойного бицепса спереди выполнены/);
    expect(r.summaryRu).toMatch(/90\.0°/);
  });

  it('отсутствие visibility считается видимой точкой (good)', () => {
    const lm = buildFrontDoubleBiceps({ visibility: undefined });
    const r = evaluateBodybuildingPose('double_biceps_front', lm);
    expect(r.verdict).toBe('good');
    expect(r.visibilityOk).toBe(true);
  });

  it('локоть 120° → fail с русским пояснением, verdict fix', () => {
    const lm = buildFrontDoubleBiceps({ leftElbowDeg: 120 });
    const r = evaluateBodybuildingPose('double_biceps_front', lm);

    expect(r.verdict).toBe('fix');
    expect(r.ok).toBe(false);
    expect(r.headlineRu).toBe('Проверьте углы');
    const elbow = criterionById(r, 'elbow_left');
    expect(elbow.valueDeg).toBeCloseTo(120, 1);
    expect(elbow.passed).toBe(false);
    expect(elbow.severity).toBe('fail');
    expect(elbow.requiredRu).toMatch(/60–110°/);
    expect(elbow.noteRu).toMatch(/[А-Яа-яЁё]/);
    expect(elbow.noteRu).toMatch(/120\.0°/);
    expect(r.summaryRu).toMatch(/отклонения от ориентиров/);
  });

  it('плечо 130° → fail, verdict fix', () => {
    const lm = buildFrontDoubleBiceps({ leftShoulderDeg: 130 });
    const r = evaluateBodybuildingPose('double_biceps_front', lm);

    expect(r.verdict).toBe('fix');
    const shoulder = criterionById(r, 'shoulder_left');
    expect(shoulder.valueDeg).toBeCloseTo(130, 1);
    expect(shoulder.passed).toBe(false);
    expect(shoulder.severity).toBe('fail');
    expect(shoulder.requiredRu).toMatch(/≥140°/);
    expect(shoulder.noteRu).toMatch(/[А-Яа-яЁё]/);
    // правый плечевой угол остался в ориентире
    expect(criterionById(r, 'shoulder_right').passed).toBe(true);
  });

  it('асимметрия 25° при углах в ориентирах → зелёный вердикт с warn-критерием и предупреждением', () => {
    const lm = buildFrontDoubleBiceps({ leftElbowDeg: 75, rightElbowDeg: 100 });
    const r = evaluateBodybuildingPose('double_biceps_front', lm);

    expect(r.verdict).toBe('good');
    expect(r.ok).toBe(true);
    expect(r.headlineRu).toMatch(/проверьте симметрию/i);
    expect(r.symmetry.elbowDelta).toBeCloseTo(25, 1);
    expect(criterionById(r, 'elbow_left').passed).toBe(true);
    expect(criterionById(r, 'elbow_right').passed).toBe(true);
    const sym = criterionById(r, 'symmetry_elbow');
    expect(sym.passed).toBe(false);
    expect(sym.severity).toBe('warn');
    expect(sym.requiredRu).toMatch(/≤15°/);
    expect(sym.requiredRu).toMatch(/эвристика/);
    expect(sym.noteRu).toMatch(/скрининговая эвристика/);
    expect(r.warningsRu.join(' ')).toMatch(/Симметрия L\/R/);
    expect(r.summaryRu).toMatch(/симметрия L\/R выходит за 15°/);
  });

  it('visibility 0.2 у ключевой точки → personFound:false, no_person, без вердикта', () => {
    const lm = buildFrontDoubleBiceps();
    lm[15] = { ...lm[15], visibility: 0.2 };
    const r = evaluateBodybuildingPose('double_biceps_front', lm);

    expect(r.personFound).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.visibilityOk).toBe(false);
    expect(r.verdict).toBe('no_person');
    expect(r.headlineRu).toBe('Нет человека');
    expect(r.criteria).toEqual([]);
    expect(r.summaryRu).toMatch(/Человек не найден/);
    expect(r.summaryRu).toMatch(/Вердикт не выносится/);
    expect(r.warningsRu.join(' ')).toMatch(/левое запястье/);
    expect(r.warningsRu.join(' ')).toMatch(/visibility/);
  });

  it('пустой массив и мусор → no_person, без исключений', () => {
    const empty = evaluateBodybuildingPose('double_biceps_front', []);
    expect(empty.verdict).toBe('no_person');
    expect(empty.personFound).toBe(false);
    expect(empty.visibilityOk).toBe(false);
    expect(empty.summaryRu).toMatch(/Человек не найден на кадре/);
    expect(empty.warningsRu.length).toBeGreaterThan(0);

    const garbage = [{ x: NaN, y: NaN }, null, undefined, { x: 'oops', y: 0.5 }] as unknown as PoseLandmarkLike[];
    expect(() => evaluateBodybuildingPose('double_biceps_front', garbage)).not.toThrow();
    const g = evaluateBodybuildingPose('double_biceps_front', garbage);
    expect(g.verdict).toBe('no_person');

    expect(() => evaluateBodybuildingPose('double_biceps_front', null)).not.toThrow();
    expect(evaluateBodybuildingPose('double_biceps_front', null).verdict).toBe('no_person');
  });

  it('вырожденные точки (локоть совпадает с плечом) → критерий fail с null, без исключения', () => {
    const lm = buildFrontDoubleBiceps();
    lm[13] = { ...lm[11] };
    const r = evaluateBodybuildingPose('double_biceps_front', lm);
    expect(r.verdict).toBe('fix');
    const elbow = criterionById(r, 'elbow_left');
    expect(elbow.valueDeg).toBeNull();
    expect(elbow.passed).toBe(false);
    expect(elbow.severity).toBe('fail');
    expect(elbow.noteRu).toMatch(/не рассчитан/);
  });

  it('valueDeg === null → подсказка «Угол не рассчитан — проверьте кадр и видимость точек», без ложных «согните/раскройте»', () => {
    const lm = buildFrontDoubleBiceps();
    lm[13] = { ...lm[11] };
    const r = evaluateBodybuildingPose('double_biceps_front', lm);
    expect(criterionById(r, 'elbow_left').valueDeg).toBeNull();
    expect(criterionById(r, 'shoulder_left').valueDeg).toBeNull();

    const tips = r.tipsRu.join('\n');
    expect(tips).toMatch(/Угол не рассчитан — проверьте кадр и видимость точек/);
    expect(tips).toMatch(/локоть слева/);
    expect(tips).toMatch(/плечо слева/);
    expect(tips).not.toMatch(/Согните руку/);
    expect(tips).not.toMatch(/Разогните руку/);
    expect(tips).not.toMatch(/Раскройте плечо/);
    expect(tips).not.toMatch(/больше 110°/);
    expect(tips).not.toMatch(/меньше 140°/);
  });

  it('аспект кадра 1280×778: 90° в пикселях → корректные углы и verdict good; без размеров normalized-пространство давало бы fix', () => {
    const frame = { width: 1280, height: 778 };
    const lm = buildFrontDoubleBicepsInFrame(frame.width, frame.height);
    const r = evaluateBodybuildingPose('double_biceps_front', lm, frame);

    expect(r.verdict).toBe('good');
    expect(r.ok).toBe(true);
    expect(r.angles.leftElbow).toBeCloseTo(90, 1);
    expect(r.angles.rightElbow).toBeCloseTo(95, 1);
    expect(r.angles.leftShoulder).toBeCloseTo(160, 1);
    expect(r.angles.rightShoulder).toBeCloseTo(160, 1);
    expect(r.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(r.symmetry.shoulderDelta).toBeCloseTo(0, 1);
    for (const id of ['elbow_left', 'elbow_right', 'shoulder_left', 'shoulder_right']) {
      expect(criterionById(r, id).passed).toBe(true);
    }
    expect(r.warningsRu).toEqual([]);

    const byAspect = evaluateBodybuildingPose('double_biceps_front', lm, {
      aspect: frame.width / frame.height,
    });
    expect(byAspect.angles.leftElbow).toBeCloseTo(90, 1);
    expect(byAspect.verdict).toBe('good');

    // Старое поведение без размеров (1:1): тот же кадр искажает углы и переклассифицирует good → fix.
    const legacy = evaluateBodybuildingPose('double_biceps_front', lm);
    expect(legacy.angles.leftElbow).not.toBeNull();
    expect(Math.abs((legacy.angles.leftElbow ?? 0) - 90)).toBeGreaterThan(5);
    expect(legacy.angles.rightElbow).not.toBeNull();
    expect(legacy.angles.rightElbow as number).toBeGreaterThan(110);
    expect(criterionById(legacy, 'elbow_right').passed).toBe(false);
    expect(legacy.verdict).toBe('fix');
  });

  it('все критерии имеют непустые русские labelRu/requiredRu/noteRu', () => {
    const r = evaluateBodybuildingPose('double_biceps_front', buildFrontDoubleBiceps({ leftElbowDeg: 120 }));
    expect(r.criteria.length).toBeGreaterThan(0);
    for (const c of r.criteria) {
      expect(c.labelRu.trim().length).toBeGreaterThan(0);
      expect(c.requiredRu.trim().length).toBeGreaterThan(0);
      expect(c.noteRu.trim().length).toBeGreaterThan(0);
      expect(hasCyrillic(c.labelRu)).toBe(true);
      expect(hasCyrillic(c.requiredRu)).toBe(true);
      expect(hasCyrillic(c.noteRu)).toBe(true);
    }
    expect(r.criteria.some((c) => c.labelRu.includes('60–110°') || c.requiredRu.includes('60–110°'))).toBe(true);
  });

  it('детерминирован: одинаковый вход → глубоко равный результат', () => {
    const lm = buildFrontDoubleBiceps({ leftElbowDeg: 120 });
    const a = evaluateBodybuildingPose('double_biceps_front', lm);
    const b = evaluateBodybuildingPose('double_biceps_front', lm);
    expect(a).toEqual(b);
  });
});

describe('poses.ts — свободная поза (free)', () => {
  it('возвращает измерения и neutral без вердикта good/fix', () => {
    const lm = buildFrontDoubleBiceps();
    const r = evaluateBodybuildingPose('free', lm);

    expect(r.poseId).toBe('free');
    expect(r.personFound).toBe(true);
    expect(r.verdict).toBe('neutral');
    expect(r.ok).toBe(true);
    expect(r.visibilityOk).toBe(true);
    expect(r.angles.leftElbow).toBeCloseTo(90, 1);
    expect(r.angles.rightElbow).toBeCloseTo(95, 1);
    expect(r.angles.leftShoulder).toBeCloseTo(155, 1);
    expect(r.angles.rightShoulder).toBeCloseTo(160, 1);
    expect(r.angles.leftKnee).toBeCloseTo(180, 0);
    expect(r.angles.rightKnee).toBeCloseTo(180, 0);
    expect(r.angles.leftHip).not.toBeNull();
    expect(r.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(r.symmetry.kneeDelta).not.toBeNull();
    expect(r.headlineRu).not.toBe('Хорошо');
    expect(r.headlineRu).not.toBe('Проверьте углы');
    expect(r.summaryRu).toMatch(/Свободная поза: измерения без вердикта/);
    expect(r.summaryRu).toMatch(/Выберите позу «Двойной бицепс спереди»/);
    expect(r.criteria.length).toBeGreaterThan(0);
    for (const c of r.criteria) {
      expect(c.severity).toBe('info');
      expect(c.passed).toBe(true);
      expect(c.labelRu.trim().length).toBeGreaterThan(0);
      expect(c.requiredRu.trim().length).toBeGreaterThan(0);
      expect(hasCyrillic(c.labelRu)).toBe(true);
      expect(hasCyrillic(c.requiredRu)).toBe(true);
      expect(hasCyrillic(c.noteRu)).toBe(true);
    }
    expect(r.tipsRu.join(' ')).toMatch(/Двойной бицепс спереди/);
  });

  it('без ног считает только руки, предупреждает о невидимых точках ног и остаётся neutral', () => {
    const lm = buildFrontDoubleBiceps({ withLegs: false });
    const r = evaluateBodybuildingPose('free', lm);

    expect(r.verdict).toBe('neutral');
    expect(r.personFound).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.angles.leftElbow).not.toBeNull();
    expect(r.angles.leftKnee).toBeNull();
    expect(r.angles.leftHip).toBeNull();
    expect(r.visibilityOk).toBe(false);
    expect(r.warningsRu.join(' ')).toMatch(/Точки ног видны не полностью/);
  });

  it('пустой массив → no_person и в свободной позе', () => {
    const r = evaluateBodybuildingPose('free', []);
    expect(r.verdict).toBe('no_person');
    expect(r.personFound).toBe(false);
    expect(r.headlineRu).toBe('Нет человека');
    expect(r.summaryRu).toMatch(/Человек не найден/);
    expect(r.criteria).toEqual([]);
  });

  it('все точки с visibility 0.1 → no_person без измерений', () => {
    const lm = buildFrontDoubleBiceps({ visibility: 0.1 });
    const r = evaluateBodybuildingPose('free', lm);
    expect(r.verdict).toBe('no_person');
    expect(r.personFound).toBe(false);
    expect(r.angles.leftElbow).toBeNull();
  });
});

describe('poses.ts — двойной бицепс сзади (пороги перенесены с переднего ракурса)', () => {
  const BACK_REQUIRED_NOTE = /перенесён с переднего ракурса на задний; не судейская оценка/;

  it('те же ориентиры, что у переднего: корректные углы → good, poseId — double_biceps_back, пометка о переносе', () => {
    const r = evaluateBodybuildingPose('double_biceps_back', buildFrontDoubleBiceps());

    expect(r.poseId).toBe('double_biceps_back');
    expect(r.personFound).toBe(true);
    expect(r.visibilityOk).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.verdict).toBe('good');
    expect(r.headlineRu).toBe('Хорошо');
    expect(r.angles.leftElbow).toBeCloseTo(90, 1);
    expect(r.angles.rightElbow).toBeCloseTo(95, 1);
    expect(r.angles.leftShoulder).toBeCloseTo(155, 1);
    expect(r.angles.rightShoulder).toBeCloseTo(160, 1);
    expect(r.symmetry.elbowDelta).toBeCloseTo(5, 1);
    expect(r.criteria.map((c) => c.id)).toEqual([
      'elbow_left',
      'elbow_right',
      'shoulder_left',
      'shoulder_right',
      'symmetry_elbow',
      'symmetry_shoulder',
    ]);
    for (const c of r.criteria) {
      expect(c.passed).toBe(true);
      expect(c.severity).toBe('ok');
    }
    expect(r.summaryRu).toMatch(/Ориентиры двойного бицепса сзади выполнены/);
    expect(r.summaryRu).toMatch(/перенесены с переднего ракурса прототипа на задний/);
    expect(r.summaryRu).toMatch(/не судейская оценка/);
    expect(criterionById(r, 'elbow_left').requiredRu).toMatch(/60–110°/);
    expect(criterionById(r, 'elbow_left').requiredRu).toMatch(BACK_REQUIRED_NOTE);
    expect(criterionById(r, 'shoulder_left').requiredRu).toMatch(/≥140°/);
    expect(criterionById(r, 'shoulder_left').requiredRu).toMatch(BACK_REQUIRED_NOTE);
    expect(criterionById(r, 'symmetry_elbow').requiredRu).toMatch(/≤15°/);
    expect(criterionById(r, 'symmetry_elbow').requiredRu).toMatch(/эвристика/);
    expect(r.warningsRu).toEqual([]);
  });

  it('отклонения локтя/плеча → verdict fix с пометкой о переносе порогов', () => {
    const elbow = evaluateBodybuildingPose('double_biceps_back', buildFrontDoubleBiceps({ leftElbowDeg: 120 }));
    expect(elbow.poseId).toBe('double_biceps_back');
    expect(elbow.verdict).toBe('fix');
    expect(elbow.ok).toBe(false);
    expect(elbow.headlineRu).toBe('Проверьте углы');
    expect(criterionById(elbow, 'elbow_left').passed).toBe(false);
    expect(criterionById(elbow, 'elbow_left').severity).toBe('fail');
    expect(criterionById(elbow, 'elbow_left').requiredRu).toMatch(BACK_REQUIRED_NOTE);
    expect(elbow.summaryRu).toMatch(/Есть отклонения от ориентиров/);
    expect(elbow.summaryRu).toMatch(/перенесены с переднего ракурса прототипа на задний/);
    expect(elbow.summaryRu).toMatch(/не судейская оценка/);

    const shoulder = evaluateBodybuildingPose('double_biceps_back', buildFrontDoubleBiceps({ leftShoulderDeg: 130 }));
    expect(shoulder.poseId).toBe('double_biceps_back');
    expect(shoulder.verdict).toBe('fix');
    expect(criterionById(shoulder, 'shoulder_left').passed).toBe(false);
    expect(criterionById(shoulder, 'shoulder_left').requiredRu).toMatch(BACK_REQUIRED_NOTE);
  });

  it('асимметрия 25° при углах в ориентирах → good + warn-критерий и пометка о переносе', () => {
    const r = evaluateBodybuildingPose(
      'double_biceps_back',
      buildFrontDoubleBiceps({ leftElbowDeg: 75, rightElbowDeg: 100 }),
    );
    expect(r.poseId).toBe('double_biceps_back');
    expect(r.verdict).toBe('good');
    expect(r.headlineRu).toMatch(/проверьте симметрию/i);
    expect(r.symmetry.elbowDelta).toBeCloseTo(25, 1);
    expect(criterionById(r, 'symmetry_elbow').severity).toBe('warn');
    expect(r.warningsRu.join(' ')).toMatch(/Симметрия L\/R/);
    expect(r.summaryRu).toMatch(/перенесены с переднего ракурса прототипа на задний/);
    expect(r.summaryRu).toMatch(/не судейская оценка/);
  });

  it('нет человека/точек → no_person с poseId double_biceps_back и подсказкой про задний ракурс', () => {
    const empty = evaluateBodybuildingPose('double_biceps_back', []);
    expect(empty.poseId).toBe('double_biceps_back');
    expect(empty.verdict).toBe('no_person');
    expect(empty.personFound).toBe(false);
    expect(empty.criteria).toEqual([]);
    expect(empty.summaryRu).toMatch(/Человек не найден/);
    expect(empty.summaryRu).toMatch(/сзади/);

    const hidden = evaluateBodybuildingPose('double_biceps_back', buildFrontDoubleBiceps({ visibility: 0.2 }));
    expect(hidden.poseId).toBe('double_biceps_back');
    expect(hidden.verdict).toBe('no_person');
    expect(hidden.warningsRu.join(' ')).toMatch(/visibility/);

    const garbage = [{ x: NaN, y: 0 }, null, undefined] as unknown as PoseLandmarkLike[];
    expect(() => evaluateBodybuildingPose('double_biceps_back', garbage)).not.toThrow();
    expect(evaluateBodybuildingPose('double_biceps_back', garbage).verdict).toBe('no_person');
  });

  it('детерминирован: одинаковый вход → глубоко равный результат', () => {
    const lm = buildFrontDoubleBiceps({ rightElbowDeg: 120 });
    expect(evaluateBodybuildingPose('double_biceps_back', lm)).toEqual(
      evaluateBodybuildingPose('double_biceps_back', lm),
    );
  });
});

describe('poses.ts — позы-измерения (без вердикта и без калиброванных ориентиров)', () => {
  it.each(MEASURE_POSE_IDS)(
    '%s: углы и симметрия измеряются, verdict neutral, criteria пуст, poseId совпадает',
    (id) => {
      const r = evaluateBodybuildingPose(id, buildFrontDoubleBiceps());

      expect(r.poseId).toBe(id);
      expect(r.personFound).toBe(true);
      expect(r.visibilityOk).toBe(true);
      expect(r.ok).toBe(true);
      expect(r.verdict).toBe('neutral');
      expect(r.headlineRu).toBe('Измерения позы (без вердикта)');
      expect(r.headlineRu).not.toBe('Хорошо');
      expect(r.headlineRu).not.toBe('Проверьте углы');
      expect(r.summaryRu).toMatch(/Ориентиры не калиброваны; только измерения, без оценки/);
      expect(r.summaryRu).toMatch(/скрининговая эвристика/);
      expect(r.summaryRu).not.toMatch(/выполнены/);
      expect(r.criteria).toEqual([]);
      expect(r.angles.leftElbow).toBeCloseTo(90, 1);
      expect(r.angles.rightElbow).toBeCloseTo(95, 1);
      expect(r.angles.leftShoulder).toBeCloseTo(155, 1);
      expect(r.angles.rightShoulder).toBeCloseTo(160, 1);
      expect(r.angles.leftKnee).toBeCloseTo(180, 0);
      expect(r.angles.rightKnee).toBeCloseTo(180, 0);
      expect(r.angles.leftHip).not.toBeNull();
      expect(r.angles.rightHip).not.toBeNull();
      expect(r.symmetry.elbowDelta).toBeCloseTo(5, 1);
      expect(r.symmetry.kneeDelta).not.toBeNull();
      expect(r.warningsRu).toEqual([]);
      expect(r.tipsRu.length).toBeGreaterThan(0);
      expect(r.tipsRu.join(' ')).toMatch(/без вердикта/);
    },
  );

  it('асимметрия >15° — только предупреждение-эвристика, вердикт остаётся neutral, критериев нет', () => {
    for (const id of MEASURE_POSE_IDS) {
      const r = evaluateBodybuildingPose(id, buildFrontDoubleBiceps({ leftElbowDeg: 60, rightElbowDeg: 100 }));
      expect(r.poseId).toBe(id);
      expect(r.verdict).toBe('neutral');
      expect(r.ok).toBe(true);
      expect(r.criteria).toEqual([]);
      expect(r.symmetry.elbowDelta).toBeCloseTo(40, 1);
      const warnings = r.warningsRu.join(' ');
      expect(warnings).toMatch(/15°/);
      expect(warnings).toMatch(/эвристика/);
      expect(warnings).toMatch(/вердикт не выносится/);
    }
  });

  it('без ног — предупреждает о невидимых точках ног, остаётся neutral и personFound', () => {
    for (const id of MEASURE_POSE_IDS) {
      const r = evaluateBodybuildingPose(id, buildFrontDoubleBiceps({ withLegs: false }));
      expect(r.poseId).toBe(id);
      expect(r.personFound).toBe(true);
      expect(r.verdict).toBe('neutral');
      expect(r.criteria).toEqual([]);
      expect(r.angles.leftKnee).toBeNull();
      expect(r.angles.leftHip).toBeNull();
      expect(r.visibilityOk).toBe(false);
      expect(r.warningsRu.join(' ')).toMatch(/Точки ног видны не полностью/);
    }
  });

  it('пустой вход/низкая видимость/null → no_person с сохранением poseId, без исключений', () => {
    for (const id of MEASURE_POSE_IDS) {
      const empty = evaluateBodybuildingPose(id, []);
      expect(empty.poseId).toBe(id);
      expect(empty.verdict).toBe('no_person');
      expect(empty.personFound).toBe(false);
      expect(empty.criteria).toEqual([]);

      const low = evaluateBodybuildingPose(id, buildFrontDoubleBiceps({ visibility: 0.1 }));
      expect(low.poseId).toBe(id);
      expect(low.verdict).toBe('no_person');
      expect(low.angles.leftElbow).toBeNull();

      expect(() => evaluateBodybuildingPose(id, null)).not.toThrow();
      const emptyNull = evaluateBodybuildingPose(id, null);
      expect(emptyNull.poseId).toBe(id);
      expect(emptyNull.verdict).toBe('no_person');
    }
  });

  it('аспект кадра применяется и к measure-позам: 1280×778 дают 90°/95°, neutral', () => {
    const frame = { width: 1280, height: 778 };
    const lm = buildFrontDoubleBicepsInFrame(frame.width, frame.height);
    const r = evaluateBodybuildingPose('triceps_side', lm, frame);
    expect(r.poseId).toBe('triceps_side');
    expect(r.verdict).toBe('neutral');
    expect(r.angles.leftElbow).toBeCloseTo(90, 1);
    expect(r.angles.rightElbow).toBeCloseTo(95, 1);
    expect(r.angles.leftShoulder).toBeCloseTo(160, 1);
  });

  it('детерминированы: одинаковый вход → глубоко равный результат', () => {
    const lm = buildFrontDoubleBiceps();
    for (const id of MEASURE_POSE_IDS) {
      expect(evaluateBodybuildingPose(id, lm)).toEqual(evaluateBodybuildingPose(id, lm));
    }
  });
});

describe('poses.ts — подсказки ракурса (viewHintRu)', () => {
  const FRONT_OR_ARBITRARY = 'спереди (или произвольный ракурс, где видны точки)';

  it('маппинг poseId → ракурс честный: спереди / сзади / сбоку / произвольный', () => {
    expect(poseViewHintRu('double_biceps_front')).toBe(FRONT_OR_ARBITRARY);
    expect(poseViewHintRu('abs_thigh')).toBe(FRONT_OR_ARBITRARY);
    expect(poseViewHintRu('most_muscular')).toBe(FRONT_OR_ARBITRARY);
    expect(poseViewHintRu('double_biceps_back')).toBe('сзади');
    expect(poseViewHintRu('lat_spread_back')).toBe('сзади');
    expect(poseViewHintRu('side_chest')).toBe('сбоку');
    expect(poseViewHintRu('triceps_side')).toBe('сбоку');
    expect(poseViewHintRu('lat_spread_front')).toBe('спереди');
    expect(poseViewHintRu('free')).toBe('произвольный ракурс');
    for (const id of POSE_IDS) {
      expect(POSE_DEFINITIONS[id].viewHintRu).toBe(poseViewHintRu(id));
    }
  });

  it.each(['double_biceps_back', 'lat_spread_back'] as const)(
    '%s без человека: подсказки про ракурс «сзади», не «спереди»',
    (id) => {
      const r = evaluateBodybuildingPose(id, []);
      expect(r.poseId).toBe(id);
      expect(r.verdict).toBe('no_person');
      expect(r.summaryRu).toMatch(/сзади/);
      expect(r.summaryRu).not.toMatch(/спереди/);
      expect(r.tipsRu.join(' ')).toMatch(/сзади/);
      expect(r.tipsRu.join(' ')).not.toMatch(/спереди/);
    },
  );

  it.each(['side_chest', 'triceps_side'] as const)(
    '%s без человека: подсказки про ракурс «сбоку», не «спереди»',
    (id) => {
      const r = evaluateBodybuildingPose(id, []);
      expect(r.poseId).toBe(id);
      expect(r.verdict).toBe('no_person');
      expect(r.summaryRu).toMatch(/сбоку/);
      expect(r.summaryRu).not.toMatch(/спереди/);
      expect(r.tipsRu.join(' ')).toMatch(/сбоку/);
      expect(r.tipsRu.join(' ')).not.toMatch(/спереди/);
    },
  );

  it('lat_spread_front без человека: ракурс «спереди»', () => {
    const r = evaluateBodybuildingPose('lat_spread_front', []);
    expect(r.verdict).toBe('no_person');
    expect(r.summaryRu).toMatch(/спереди/);
    expect(r.tipsRu.join(' ')).toMatch(/спереди/);
  });

  it.each(['double_biceps_front', 'abs_thigh', 'most_muscular'] as const)(
    '%s без человека: «спереди (или произвольный ракурс, где видны точки)»',
    (id) => {
      const r = evaluateBodybuildingPose(id, []);
      expect(r.verdict).toBe('no_person');
      expect(r.summaryRu).toContain(FRONT_OR_ARBITRARY);
      expect(r.tipsRu.join(' ')).toContain(FRONT_OR_ARBITRARY);
    },
  );

  it('free без человека: подсказка «произвольный ракурс», не «спереди»', () => {
    const r = evaluateBodybuildingPose('free', []);
    expect(r.verdict).toBe('no_person');
    expect(r.summaryRu).toContain('произвольный ракурс');
    expect(r.summaryRu).not.toMatch(/спереди/);
    expect(r.tipsRu.join(' ')).toContain('произвольный ракурс');
    expect(r.tipsRu.join(' ')).not.toMatch(/спереди/);
  });

  it('measure-позы в обычном режиме сохраняют свой ракурс в подсказках', () => {
    const lm = buildFrontDoubleBiceps();
    for (const id of MEASURE_POSE_IDS) {
      const r = evaluateBodybuildingPose(id, lm);
      expect(r.verdict).toBe('neutral');
      expect(r.tipsRu.join(' ')).toContain(poseViewHintRu(id));
    }
  });

  it('free в обычном режиме подсказывает произвольный ракурс, а не «спереди»', () => {
    const r = evaluateBodybuildingPose('free', buildFrontDoubleBiceps());
    expect(r.tipsRu[2]).toContain('произвольный ракурс');
    expect(r.tipsRu[2]).not.toMatch(/спереди/);
  });
});
