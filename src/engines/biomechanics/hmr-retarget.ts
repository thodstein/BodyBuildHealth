/**
 * hmr-retarget.ts — приближённый ретаргет кадров полного тела (`FullBodyFrame`, 35 суставов)
 * на живой LBS-риг human-muscle-rig v1.2.0 (HMR, 118 костей) для «Анатомия · 3D → Live rig».
 *
 * Источник rest-позиций и иерархии: human-muscle-rig v1.2.0 (`robin38n/human-muscle-rig`,
 * CC BY 4.0; © 2026 Robin Neubauer; adapted from BodyParts3D © DBCLS, CC BY 4.0), метаданные
 * `human-muscle-rig.json` → `joints[].position` (метры; +Y up, +Z front, +X left; rest-кватернионы
 * узлов GLB — identity). Сам JSON в репозиторий не входит — нужные константы выписаны ниже.
 *
 * Математика (детерминированная, без внешних зависимостей):
 *  - координаты кадра (x вперёд, y вверх, z вправо) → HMR: (X, Y, Z) = (−z, y, x);
 *  - для каждой aim-кости: rest-направление из rest-позиций HMR, target-направление из позиций
 *    кадра; delta = setFromUnitVectors(restDir, targetDir) — мировой кватернион (rest = identity);
 *    локальный = inv(parentWorld) * delta; parentWorld — ближайший aim-предок (промежуточные
 *    кости girdle/shoulder/acromion/scapula/radius/clavicle — identity относительно родителя);
 *  - при нулевой длине/NaN цель пропускается (кость не попадает в quaternions, не портит остальные).
 *
 * Честные границы (см. HMR_RETARGET_NOTE_RU/EN, HMR_SUPPORTED_JOINTS / HMR_UNSUPPORTED_JOINTS):
 *  - позвоночник — 5 сегментов HMR вдоль ломаной
 *    SACROILIAC→LUMBAR_L4_L5→LUMBAR_SPINE→THORACIC_SPINE→CERVICAL_SPINE (равномерная передискретизация);
 *  - шея/голова — CERVICAL_SPINE→CRANIO_CERVICAL→ATLANTO_AXIAL (head наследует neck_02, локально identity);
 *  - рука — SHOULDER→ELBOW→WRIST→FINGER_MCP (upper_arm/forearm/hand; предплечье HMR forearm→hand,
 *    radius — identity); нога — HIP→KNEE→ANKLE→MTP→TOE_IP (thigh/shin/foot/toes);
 *  - ключица, лопатка, рёбра, ВНЧС, лучелоктевые, пальцы кисти, подтаранный/предплюсна,
 *    пателлофеморальный, тибифибулярные, лонное сочленение — НЕ анимируются (identity);
 *  - таз не вращается (identity); двигается только локальная позиция `pelvis` = rest + масштабированная
 *    (рост HMR 1.71 м / рост модели) дельта середины HIP L/R от нейтрального hipY модели, clamp ±0.4 м
 *    по каждой оси; root не трогаем (groundOffset сохраняется);
 *  - это приблизительный aim-ретаргет, НЕ суставная точность и не медицинская оценка; мышцы/Heatmap
 *    не ретаргетятся (LBS-скиннинг HMR деформирует меш по костям). Анатомическая справка, не диагноз.
 *
 * Детерминированно (без Math.random и Date.now), входные данные не мутируются.
 */
import { normalizeAnthropometry } from './anthropometry';
import { simulateFullBodyMotion } from './full-body';
import type { FullBodyFrame, FullBodyMotionSpec } from './full-body';
import type { Anthropometry, Vec3 } from './types';

// ── Публичные типы ───────────────────────────────────────────────────────────

/** Кватернион [x, y, z, w] (unit, finite). */
export type HmrQuat = [number, number, number, number];

/**
 * Внешняя поза для живого рига HMR: локальные rest-кватернионы костей по именам узлов GLB
 * (x, y, z, w) + необязательная локальная позиция таза (метры, относительно root).
 */
export interface HmrExternalPose {
  quaternions: Record<string, HmrQuat>;
  pelvisPosition?: [number, number, number];
}

// ── Константы rest-позиций HMR v1.2.0 (CC BY 4.0) ────────────────────────────

/** Рост/масштаб rest-модели HMR (м), ориентир для нормировки дельты таза. */
export const HMR_HEIGHT_M = 1.71;
/** Предел смещения таза по каждой оси (м) от rest-позиции — модель остаётся у пола/сетки. */
export const HMR_PELVIS_CLAMP_M = 0.4;

/**
 * Rest-позиции ключевых костей HMR (метры, мировые координаты rest-позы: +Y вверх, +Z вперёд,
 * +X влево). Правая сторона (`_r`) — из `human-muscle-rig.json` v1.2.0; левая (`_l`) — зеркало по X.
 */
const HMR_REST_RIGHT: Readonly<Record<string, readonly [number, number, number]>> = {
  root: [0, 0, 0],
  pelvis: [0, 0.855019, 0.037071],
  spine_01: [0, 0.909299, 0.072512],
  spine_02: [0, 0.972001, 0.093716],
  spine_03: [0, 1.040565, 0.093418],
  spine_04: [0, 1.12761, 0.068738],
  spine_05: [0, 1.233115, 0.048403],
  neck_01: [0, 1.3659, 0.078694],
  neck_02: [0, 1.41402, 0.082749],
  head: [0, 1.479274, 0.071396],
  upper_arm_r: [-0.161066, 1.315096, 0.075001],
  forearm_r: [-0.210236, 1.048949, 0.065035],
  radius_r: [-0.227281, 1.035313, 0.070181],
  hand_r: [-0.248438, 0.809943, 0.117124],
  middle_01_r: [-0.265746, 0.722612, 0.138727],
  thigh_r: [-0.087266, 0.811493, 0.078955],
  shin_r: [-0.074352, 0.38936, 0.078144],
  foot_r: [-0.070342, -0.01007, 0.074233],
  toes_r: [-0.124187, -0.060608, 0.175462],
};

/** Rest-позиции HMR (обе стороны: `_l` получен зеркалом X из `_r`). */
export const HMR_REST_POSITIONS: Readonly<Record<string, readonly [number, number, number]>> = (() => {
  const out: Record<string, readonly [number, number, number]> = {};
  for (const [name, p] of Object.entries(HMR_REST_RIGHT)) {
    out[name] = Object.freeze([p[0], p[1], p[2]] as [number, number, number]);
    if (name.endsWith('_r')) {
      out[`${name.slice(0, -2)}_l`] = Object.freeze([-p[0], p[1], p[2]] as [number, number, number]);
    }
  }
  return Object.freeze(out);
})();

export const HMR_REST_PELVIS: readonly [number, number, number] = HMR_REST_POSITIONS.pelvis;

// ── Состав ретаргета: поддерживаемые/неподдержанные суставы каталога 35 ──────

/** Aim-кости HMR, которые реально получают кватернион (22 шт.). */
export const HMR_RETARGET_BONES: readonly string[] = Object.freeze([
  'spine_01',
  'spine_02',
  'spine_03',
  'spine_04',
  'spine_05',
  'neck_01',
  'neck_02',
  'head',
  'upper_arm_l',
  'upper_arm_r',
  'forearm_l',
  'forearm_r',
  'hand_l',
  'hand_r',
  'thigh_l',
  'thigh_r',
  'shin_l',
  'shin_r',
  'foot_l',
  'foot_r',
  'toes_l',
  'toes_r',
]);

/**
 * Суставы каталога 35, чьи позиции задают aim-цели (16 ID; парные суставы — обе стороны):
 * SACROILIAC, LUMBAR_L4_L5, LUMBAR_SPINE, THORACIC_SPINE, CERVICAL_SPINE, CRANIO_CERVICAL,
 * ATLANTO_AXIAL + SHOULDER/ELBOW/WRIST/FINGER_MCP + HIP/KNEE/ANKLE/MTP/TOE_IP.
 */
export const HMR_SUPPORTED_JOINTS: readonly string[] = Object.freeze([
  'SACROILIAC',
  'LUMBAR_L4_L5',
  'LUMBAR_SPINE',
  'THORACIC_SPINE',
  'CERVICAL_SPINE',
  'CRANIO_CERVICAL',
  'ATLANTO_AXIAL',
  'SHOULDER',
  'ELBOW',
  'WRIST',
  'FINGER_MCP',
  'HIP',
  'KNEE',
  'ANKLE',
  'MTP',
  'TOE_IP',
]);

/** Суставы каталога 35 (19 ID), которые ретаргет не анимирует (identity относительно родителя). */
export const HMR_UNSUPPORTED_JOINTS: readonly string[] = Object.freeze([
  'TEMPOROMANDIBULAR',
  'COSTOVERTEBRAL',
  'PUBIC_SYMPHYSIS',
  'STERNOCLAVICULAR',
  'ACROMIOCLAVICULAR',
  'SCAPULOTHORACIC',
  'PROXIMAL_RADIOULNAR',
  'DISTAL_RADIOULNAR',
  'THUMB_CMC',
  'THUMB_MCP',
  'THUMB_IP',
  'FINGER_PIP',
  'FINGER_DIP',
  'PATELLOFEMORAL',
  'PROXIMAL_TIBIOFIBULAR',
  'DISTAL_TIBIOFIBULAR',
  'SUBTALAR',
  'MIDTARSAL',
  'TARSOMETATARSAL',
]);

const SUPPORTED_LIST = HMR_SUPPORTED_JOINTS.join(', ');
const UNSUPPORTED_LIST = HMR_UNSUPPORTED_JOINTS.join(', ');

/**
 * Честная пометка RU: приблизительность ретаргета и явный список поддержанных/неподдержанных суставов.
 * Числа сверены с каталогом: 22 aim-кости HMR, 16 из 35 ID суставов задают цели, 19 из 35 не поддержаны.
 */
export const HMR_RETARGET_NOTE_RU =
  'Ретаргет приблизительный: 16 из 35 суставов каталога задают цели 22 aim-костей HMR ' +
  `(осевая цепочка: SACROILIAC → 5 сегментов позвоночника → шея/голова; конечности: SHOULDER/ELBOW/WRIST/FINGER_MCP и HIP/KNEE/ANKLE/MTP/TOE_IP; целиком: ${SUPPORTED_LIST}; ` +
  '5 сегментов позвоночника восстанавливаются вдоль осевой ломаной, кисть/стопа/пальцы упрощены). ' +
  `19 из 35 суставов не поддержаны/упрощены (identity относительно родителя): ${UNSUPPORTED_LIST} — ключица, лопатка, рёбра, ВНЧС, лучелоктевые, пальцы кисти, предплюсна. ` +
  'Это не суставная точность; анатомическая справка, не диагноз.';

/** Честная пометка EN (без кириллицы) — аналог HMR_RETARGET_NOTE_RU. */
export const HMR_RETARGET_NOTE_EN =
  'Retarget is approximate: 16 of the 35 catalog joints drive 22 HMR aim bones ' +
  `(axial chain: SACROILIAC → 5 spine segments → neck/head; limbs: SHOULDER/ELBOW/WRIST/FINGER_MCP and HIP/KNEE/ANKLE/MTP/TOE_IP; full list: ${SUPPORTED_LIST}; ` +
  '5 spine segments are resampled along the axial polyline, hand/foot/toes are simplified). ' +
  `19 of the 35 joints are not supported / simplified (identity relative to parent): ${UNSUPPORTED_LIST} — clavicle, scapula, ribs, TMJ, radioulnar joints, hand fingers, midfoot. ` +
  'This is not joint-level accuracy; anatomical reference, not a diagnosis.';

// ── Чистая векторная/кватернионная математика ────────────────────────────────

type Vec3Tuple = [number, number, number];
type Vec3Read = readonly [number, number, number];

const IDENTITY_QUAT: HmrQuat = [0, 0, 0, 1];
const MIN_VECTOR_LEN = 1e-6;

function normalize3(v: Vec3Read): Vec3Tuple | null {
  const [x, y, z] = v;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  const len = Math.hypot(x, y, z);
  if (!(len > MIN_VECTOR_LEN) || !Number.isFinite(len)) return null;
  return [x / len, y / len, z / len];
}

function normalizeQuat(q: HmrQuat): HmrQuat | null {
  const [x, y, z, w] = q;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) return null;
  const len = Math.hypot(x, y, z, w);
  if (!(len > 1e-9) || !Number.isFinite(len)) return null;
  return [x / len, y / len, z / len, w / len];
}

/** Произведение Гамильтона a * b (сначала b, затем a — как THREE.Quaternion.multiply). */
function quatMul(a: HmrQuat, b: HmrQuat): HmrQuat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Обратный кватернион для unit-кватерниона (conjugate). */
function quatConj(q: HmrQuat): HmrQuat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/**
 * Кватернион поворота от unit-вектора a к unit-вектору b (аналог THREE.Quaternion.setFromUnitVectors):
 * q = [cross(a,b), 1 + dot(a,b)], нормализуется; для противоположных векторов — 180° вокруг
 * ортогональной оси. null при невалидных данных.
 */
function quatFromUnitVectors(a: Vec3Read, b: Vec3Read): HmrQuat | null {
  const r = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + 1;
  if (!Number.isFinite(r)) return null;
  let cx: number;
  let cy: number;
  let cz: number;
  let cw: number;
  if (r < 1e-9) {
    // Противоположные направления: 180° вокруг оси, ортогональной a.
    cw = 0;
    if (Math.abs(a[0]) > Math.abs(a[2])) {
      cx = -a[1];
      cy = a[0];
      cz = 0;
    } else {
      cx = 0;
      cy = -a[2];
      cz = a[1];
    }
  } else {
    cw = r;
    cx = a[1] * b[2] - a[2] * b[1];
    cy = a[2] * b[0] - a[0] * b[2];
    cz = a[0] * b[1] - a[1] * b[0];
  }
  return normalizeQuat([cx, cy, cz, cw]);
}

/** Кватернион → угол поворота в градусах (для тестов/диагностики, детерминированно). */
export function quatAngleDeg(q: HmrQuat): number {
  const w = Math.min(1, Math.max(-1, Math.abs(q[3])));
  return (2 * Math.acos(w) * 180) / Math.PI;
}

/** Координаты кадра (x вперёд, y вверх, z вправо) → HMR (X влево = −z, Y = y, Z вперёд = x). */
function frameToHmr(v: Vec3): Vec3Tuple | null {
  if (!v || typeof v !== 'object') return null;
  const { x, y, z } = v;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [-z, y, x];
}

function dirBetween(from: Vec3Read | null | undefined, to: Vec3Read | null | undefined): Vec3Tuple | null {
  if (!from || !to) return null;
  return normalize3([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
}

// ── Rest-направления HMR (из rest-позиций) ───────────────────────────────────

function restDirection(fromBone: string, toBone: string, fallback: Vec3Tuple): Vec3Tuple {
  return dirBetween(HMR_REST_POSITIONS[fromBone], HMR_REST_POSITIONS[toBone]) ?? fallback;
}

const SPINE_BONES: readonly string[] = ['spine_01', 'spine_02', 'spine_03', 'spine_04', 'spine_05'];

const REST_DIR_SPINE: readonly Vec3Tuple[] = [
  restDirection('spine_01', 'spine_02', [0, 1, 0]),
  restDirection('spine_02', 'spine_03', [0, 1, 0]),
  restDirection('spine_03', 'spine_04', [0, 1, 0]),
  restDirection('spine_04', 'spine_05', [0, 1, 0]),
  restDirection('spine_05', 'neck_01', [0, 1, 0]),
];

const REST_DIR_NECK_01 = restDirection('neck_01', 'neck_02', [0, 1, 0]);
const REST_DIR_NECK_02 = restDirection('neck_02', 'head', [0, 1, 0]);

const REST_DIR_LIMB: Readonly<Record<'upper_arm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot', Vec3Tuple>> = {
  upper_arm: restDirection('upper_arm_r', 'forearm_r', [0, -1, 0]),
  // Предплечье HMR: forearm → hand (radius висит на forearm и не аимится; hand — на radius).
  forearm: restDirection('forearm_r', 'hand_r', [0, -1, 0]),
  hand: restDirection('hand_r', 'middle_01_r', [0, -1, 0]),
  thigh: restDirection('thigh_r', 'shin_r', [0, -1, 0]),
  shin: restDirection('shin_r', 'foot_r', [0, -1, 0]),
  foot: restDirection('foot_r', 'toes_r', [0, 0, 1]),
};

/**
 * Rest-направление кости toes: у HMR нет дочернего узла у toes, а ступни в rest стоят на полу
 * с небольшим разворотом наружу (toes_r впереди и снаружи от foot_r). Берём горизонтальную проекцию
 * rest-вектора foot_r→toes_r (без наклона вниз) — при нейтральном кадре модели (MTP→TOE_IP вперёд,
 * ступни прямо) носок разворачивается вместе со стопой без лишнего скручивания в МФС.
 */
const REST_DIR_TOES: Vec3Tuple = (() => {
  const foot = HMR_REST_POSITIONS.foot_r;
  const toes = HMR_REST_POSITIONS.toes_r;
  return normalize3([toes[0] - foot[0], 0, toes[2] - foot[2]]) ?? ([0, 0, 1] as Vec3Tuple);
})();

function mirrorX(v: Vec3Read): Vec3Tuple {
  return [-v[0], v[1], v[2]];
}

// ── Иерархия HMR (родители цепочки; промежуточные кости — identity) ──────────

/** Родители aim-костей и промежуточных узлов HMR (имена = `HMR_JOINT_NAMES` v1.2.0; экспорт для тестов целостности). */
export const HMR_RETARGET_PARENT: Readonly<Record<string, string>> = Object.freeze({
  pelvis: 'root',
  spine_01: 'pelvis',
  spine_02: 'spine_01',
  spine_03: 'spine_02',
  spine_04: 'spine_03',
  spine_05: 'spine_04',
  neck_01: 'spine_05',
  neck_02: 'neck_01',
  head: 'neck_02',
  girdle_r: 'spine_05',
  shoulder_r: 'girdle_r',
  acromion_r: 'shoulder_r',
  scapula_r: 'acromion_r',
  upper_arm_r: 'scapula_r',
  forearm_r: 'upper_arm_r',
  radius_r: 'forearm_r',
  hand_r: 'radius_r',
  girdle_l: 'spine_05',
  shoulder_l: 'girdle_l',
  acromion_l: 'shoulder_l',
  scapula_l: 'acromion_l',
  upper_arm_l: 'scapula_l',
  forearm_l: 'upper_arm_l',
  radius_l: 'forearm_l',
  hand_l: 'radius_l',
  thigh_r: 'pelvis',
  shin_r: 'thigh_r',
  foot_r: 'shin_r',
  toes_r: 'foot_r',
  thigh_l: 'pelvis',
  shin_l: 'thigh_l',
  foot_l: 'shin_l',
  toes_l: 'foot_l',
});

// ── Доступ к позициям кадра ──────────────────────────────────────────────────

interface PointSlot {
  pos: Vec3Tuple;
  specified: boolean;
}

type PointSide = 'LEFT' | 'RIGHT' | 'MIDLINE' | 'ANY';

interface FramePointStore {
  slots: Map<string, PointSlot>;
}

function buildPointStore(frame: FullBodyFrame): FramePointStore {
  const slots = new Map<string, PointSlot>();
  const rows = Array.isArray(frame.joints) ? frame.joints : [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const joint = typeof row.joint === 'string' ? row.joint.trim() : '';
    if (!joint) continue;
    const pos = frameToHmr(row.position);
    if (!pos) continue;
    const bucket: PointSide =
      row.side === 'LEFT' ? 'LEFT' : row.side === 'RIGHT' ? 'RIGHT' : row.side === 'MIDLINE' ? 'MIDLINE' : 'ANY';
    const key = `${joint}|${bucket}`;
    const prev = slots.get(key);
    // При дубликатах строк (несколько DOF одного сустава) предпочитаем specified:true, иначе первую.
    if (!prev || (!prev.specified && row.specified === true)) {
      slots.set(key, { pos, specified: row.specified === true });
    }
  }
  return { slots };
}

function pickPoint(store: FramePointStore, joint: string, side: PointSide): Vec3Tuple | null {
  const get = (bucket: PointSide): PointSlot | undefined => store.slots.get(`${joint}|${bucket}`);
  if (side === 'LEFT' || side === 'RIGHT') {
    return get(side)?.pos ?? null;
  }
  if (side === 'MIDLINE') {
    const primary = get('MIDLINE') ?? get('ANY');
    if (primary) return primary.pos;
    return get('LEFT')?.pos ?? get('RIGHT')?.pos ?? null;
  }
  // ANY: для срединных/двусторонних ориентиров (SACROILIAC и т.п.) — specified важнее стороны.
  const candidates = [get('MIDLINE'), get('LEFT'), get('RIGHT'), get('ANY')].filter((s): s is PointSlot => Boolean(s));
  const specified = candidates.find((c) => c.specified);
  return (specified ?? candidates[0])?.pos ?? null;
}

/**
 * Передискретизация ломаной в `count` равных по длине дуги сегментов; возвращает unit-направления
 * каждого сегмента (null для всего результата, если точки неполные или ломаная вырождена).
 */
function resamplePolylineDirs(points: ReadonlyArray<Vec3Read | null>, count: number): Array<Vec3Tuple | null> {
  const out: Array<Vec3Tuple | null> = new Array(count).fill(null);
  if (!(count > 0) || points.length < 2) return out;
  const pts: Vec3Read[] = [];
  for (const p of points) {
    if (!p) return out;
    pts.push(p);
  }
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const seg = Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
    if (!Number.isFinite(seg)) return out;
    cum.push(cum[i - 1] + seg);
  }
  const total = cum[cum.length - 1];
  if (!(total > 1e-5) || !Number.isFinite(total)) return out;
  const at = (dist: number): Vec3Tuple => {
    const d = Math.max(0, Math.min(total, dist));
    let i = 1;
    while (i < pts.length - 1 && cum[i] < d) i += 1;
    const segLen = cum[i] - cum[i - 1];
    const t = segLen > 1e-9 ? (d - cum[i - 1]) / segLen : 0;
    const a = pts[i - 1];
    const b = pts[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  for (let k = 0; k < count; k++) {
    const a = at((k / count) * total);
    const b = at(((k + 1) / count) * total);
    out[k] = normalize3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  }
  return out;
}

// ── Позиция таза ─────────────────────────────────────────────────────────────

/**
 * Нейтральная высота таза модели (`full-body.ts` bodyDims): hipY = ankleY + shank + thigh,
 * ankleY = 0.039·H; длины сегментов — из антропометрии (как в restPosition).
 */
function neutralHipY(a: Anthropometry): number {
  const H = a.heightCm / 100;
  return 0.039 * H + a.shankCm / 100 + a.thighCm / 100;
}

function clampAxis(v: number, limit: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < -limit ? -limit : v > limit ? limit : v;
}

function computePelvisPosition(
  store: FramePointStore,
  anthropometry?: Partial<Anthropometry> | null,
): [number, number, number] | null {
  const hipL = pickPoint(store, 'HIP', 'LEFT');
  const hipR = pickPoint(store, 'HIP', 'RIGHT');
  let hipMid: Vec3Tuple | null = null;
  if (hipL && hipR) {
    hipMid = [(hipL[0] + hipR[0]) / 2, (hipL[1] + hipR[1]) / 2, (hipL[2] + hipR[2]) / 2];
  } else if (hipL) {
    hipMid = hipL;
  } else if (hipR) {
    hipMid = hipR;
  }
  if (!hipMid) return null;

  const a = normalizeAnthropometry(anthropometry);
  const modelHeight = a.heightCm / 100;
  const scale = HMR_HEIGHT_M / modelHeight;
  const neutralY = neutralHipY(a);
  // Дельта от нейтральной середины HIP модели (0, hipY, 0) в HMR-координатах, с масштабом роста HMR.
  const dx = clampAxis((hipMid[0] - 0) * scale, HMR_PELVIS_CLAMP_M);
  const dy = clampAxis((hipMid[1] - neutralY) * scale, HMR_PELVIS_CLAMP_M);
  const dz = clampAxis((hipMid[2] - 0) * scale, HMR_PELVIS_CLAMP_M);
  const rest = HMR_REST_PELVIS;
  const result: [number, number, number] = [rest[0] + dx, rest[1] + dy, rest[2] + dz];
  if (!result.every((n) => Number.isFinite(n))) return null;
  return result;
}

// ── Основной ретаргет кадра ──────────────────────────────────────────────────

function resolveParentWorld(bone: string, worldQ: ReadonlyMap<string, HmrQuat>): HmrQuat {
  let cur: string | undefined = HMR_RETARGET_PARENT[bone];
  const visited = new Set<string>();
  while (cur && !worldQ.has(cur)) {
    if (visited.has(cur)) return IDENTITY_QUAT;
    visited.add(cur);
    cur = HMR_RETARGET_PARENT[cur];
  }
  return (cur && worldQ.get(cur)) || IDENTITY_QUAT;
}

function applyAimBone(
  bone: string,
  restDir: Vec3Read,
  targetDir: Vec3Read | null,
  quaternions: Record<string, HmrQuat>,
  worldQ: Map<string, HmrQuat>,
): void {
  const parentWorld = resolveParentWorld(bone, worldQ);
  // Кость якорится на worldQ родителя при пропуске (identity относительно родителя в rest-позе).
  const restUnit = normalize3(restDir);
  const targetUnit = targetDir ? normalize3(targetDir) : null;
  if (!restUnit || !targetUnit) {
    worldQ.set(bone, parentWorld);
    return;
  }
  const delta = quatFromUnitVectors(restUnit, targetUnit);
  if (!delta) {
    worldQ.set(bone, parentWorld);
    return;
  }
  const local = normalizeQuat(quatMul(quatConj(parentWorld), delta));
  if (!local) {
    worldQ.set(bone, parentWorld);
    return;
  }
  worldQ.set(bone, delta);
  quaternions[bone] = local;
}

/**
 * Ретаргет одного кадра полного тела (`FullBodyFrame`) на скелет HMR v1.2.0.
 * Возвращает `{ quaternions, pelvisPosition? }` или null, если кадр пуст/невалиден
 * (нет валидных позиций или ни одна aim-кость не построена). Вход не мутирует.
 */
export function retargetFullBodyFrameToHmr(
  frame: FullBodyFrame,
  anthropometry?: Partial<Anthropometry> | null,
): HmrExternalPose | null {
  if (!frame || typeof frame !== 'object' || !Array.isArray(frame.joints) || frame.joints.length === 0) return null;
  const store = buildPointStore(frame);
  if (store.slots.size === 0) return null;

  const quaternions: Record<string, HmrQuat> = {};
  const worldQ = new Map<string, HmrQuat>([
    ['root', IDENTITY_QUAT],
    ['pelvis', IDENTITY_QUAT],
  ]);

  // Ось: позвоночник (5 сегментов вдоль ломаной) → шея/голова.
  const spinePoints = [
    pickPoint(store, 'SACROILIAC', 'ANY'),
    pickPoint(store, 'LUMBAR_L4_L5', 'MIDLINE'),
    pickPoint(store, 'LUMBAR_SPINE', 'MIDLINE'),
    pickPoint(store, 'THORACIC_SPINE', 'MIDLINE'),
    pickPoint(store, 'CERVICAL_SPINE', 'MIDLINE'),
  ];
  const spineDirs = resamplePolylineDirs(spinePoints, SPINE_BONES.length);
  for (let i = 0; i < SPINE_BONES.length; i++) {
    applyAimBone(SPINE_BONES[i], REST_DIR_SPINE[i], spineDirs[i] ?? null, quaternions, worldQ);
  }

  const cranio = pickPoint(store, 'CRANIO_CERVICAL', 'MIDLINE');
  const atlanto = pickPoint(store, 'ATLANTO_AXIAL', 'MIDLINE');
  const cervical = spinePoints[spinePoints.length - 1] ?? null;
  applyAimBone('neck_01', REST_DIR_NECK_01, dirBetween(cervical, cranio), quaternions, worldQ);
  const upperNeckDir = dirBetween(cranio, atlanto);
  applyAimBone('neck_02', REST_DIR_NECK_02, upperNeckDir, quaternions, worldQ);
  // Голова наследует neck_02 (та же цель → локальный кватернион ≈ identity).
  applyAimBone('head', REST_DIR_NECK_02, upperNeckDir, quaternions, worldQ);

  // Конечности (L/R): плечо/локоть/кисть и ТБС/колено/стопа/пальцы ног.
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const suffix = side === 'LEFT' ? 'l' : 'r';
    const mirror = side === 'LEFT' ? mirrorX : (v: Vec3Tuple): Vec3Tuple => v;

    const shoulder = pickPoint(store, 'SHOULDER', side);
    const elbow = pickPoint(store, 'ELBOW', side);
    const wrist = pickPoint(store, 'WRIST', side);
    const fingerMcp = pickPoint(store, 'FINGER_MCP', side);
    applyAimBone(
      `upper_arm_${suffix}`,
      mirror(REST_DIR_LIMB.upper_arm),
      dirBetween(shoulder, elbow),
      quaternions,
      worldQ,
    );
    applyAimBone(`forearm_${suffix}`, mirror(REST_DIR_LIMB.forearm), dirBetween(elbow, wrist), quaternions, worldQ);
    applyAimBone(`hand_${suffix}`, mirror(REST_DIR_LIMB.hand), dirBetween(wrist, fingerMcp), quaternions, worldQ);

    const hip = pickPoint(store, 'HIP', side);
    const knee = pickPoint(store, 'KNEE', side);
    const ankle = pickPoint(store, 'ANKLE', side);
    const mtp = pickPoint(store, 'MTP', side);
    const toeIp = pickPoint(store, 'TOE_IP', side);
    applyAimBone(`thigh_${suffix}`, mirror(REST_DIR_LIMB.thigh), dirBetween(hip, knee), quaternions, worldQ);
    applyAimBone(`shin_${suffix}`, mirror(REST_DIR_LIMB.shin), dirBetween(knee, ankle), quaternions, worldQ);
    applyAimBone(`foot_${suffix}`, mirror(REST_DIR_LIMB.foot), dirBetween(ankle, mtp), quaternions, worldQ);
    applyAimBone(`toes_${suffix}`, mirror(REST_DIR_TOES), dirBetween(mtp, toeIp), quaternions, worldQ);
  }

  if (Object.keys(quaternions).length === 0) return null;
  const pelvisPosition = computePelvisPosition(store, anthropometry);
  return pelvisPosition ? { quaternions, pelvisPosition } : { quaternions };
}

/**
 * Ретаргет фазы движения из библиотеки FULL_BODY-спек: фаза округляется и клампится
 * (Math.round(clamp(phasePct, 0, 100)) — тот же кадр, что `simulateFullBodyCurve(spec, { stepPct: 1 })`
 * по индексу, но без расчёта 101 кадра на каждое движение слайдера) → `retargetFullBodyFrameToHmr`.
 * Невалидная спека/ошибка симуляции → null. Спека не мутируется, результат детерминирован.
 */
export function retargetHmrForMotionSpec(
  spec: FullBodyMotionSpec,
  phasePct: number,
  anthropometry?: Partial<Anthropometry> | null,
): HmrExternalPose | null {
  if (!spec || typeof spec !== 'object') return null;
  const a = normalizeAnthropometry(anthropometry);
  const rawPhase = typeof phasePct === 'number' && Number.isFinite(phasePct) ? phasePct : 0;
  const framePct = Math.round(Math.max(0, Math.min(100, rawPhase)));
  let frame: FullBodyFrame;
  try {
    frame = simulateFullBodyMotion(spec, framePct, { anthropometry: a });
  } catch {
    return null;
  }
  if (!frame || !Array.isArray(frame.joints) || frame.joints.length === 0) return null;
  return retargetFullBodyFrameToHmr(frame, a);
}
