/**
 * synthetic-tracks.ts — детерминированный нативный генератор синтетических
 * кинематических треков (без Python, без случайных величин) для интеграционного
 * и сквозного тестирования CV/VBT/дефектов (ТЗ Этап 1 п.12, DoD-8/9/10).
 * Сценарии: эталонный присед, Butt Wink, Good Morning, Knee Valgus (фронт),
 * съёмка под 30°, окклюзия колена, жим лёжа (пауза 0.5 с / отбив),
 * рывок (Bar Loop / Press-Out / Early Arm Bend / Catch Drop), VFR 30/60/120.
 */
import { defaultAnthropometry } from './anthropometry';
import { angleAt, clamp, degToRad, MP, rotateVecByQuat, quatFromAxisAngle, type Quat } from './kinematics';
import type { PlFrameSample } from './disciplines';
import type { PoseFrame, PoseLandmark, Vec2, Vec3 } from './types';
import type { CvFrameInput } from './cv-pipeline';
import type { WlSample } from './disciplines';

export const SYNTH_WIDTH = 640;
export const SYNTH_HEIGHT = 480;

export function syntheticAnthropometry() {
  return defaultAnthropometry({ sex: 'MALE', heightCm: 178, bodyWeightKg: 82 });
}

function smooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** t фазы 0..100: 0 на старте/финише, 1 в нижней точке. */
function flexT(phasePct: number): number {
  const p = clamp(phasePct, 0, 100);
  return p <= 50 ? smooth(p / 50) : smooth((100 - p) / 50);
}

interface MathPosePoints {
  ankle: Vec2;
  knee: Vec2;
  hip: Vec2;
  shoulder: Vec2;
  elbow: Vec2;
  wrist: Vec2;
  head: Vec2;
  midHip: Vec2;
  midShoulder: Vec2;
  toe: Vec2;
  heel: Vec2;
  footIndex: Vec2;
}

function rot(v: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** Строит сагиттальную позу приседа в метрах (x вперёд, y вверх). */
export function buildSquatPoseMath(
  phasePct: number,
  variant: 'ideal' | 'butt_wink' | 'good_morning' = 'ideal',
): MathPosePoints {
  const a = syntheticAnthropometry();
  const t = flexT(phasePct);
  const kneeDeg = 175 - 110 * t;
  const ankleAngle = 110 - 30 * t;
  let leanDeg = 38 * t;
  if (variant === 'butt_wink' && phasePct >= 25 && phasePct <= 60) {
    const bump = clamp(1 - Math.abs(phasePct - 50) / 18, 0, 1);
    leanDeg += 16 * smooth(bump);
  }
  if (variant === 'good_morning' && phasePct > 50 && phasePct <= 75) {
    // На вставании таз уходит вверх, корпус остаётся наклонённым (Good Morning).
    const asc = clamp((phasePct - 50) / 25, 0, 1);
    leanDeg = 38 * (1 - asc * 0.1) + 30 * asc;
  }
  const betaRad = degToRad((110 - ankleAngle) * 0.85);
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const ankle: Vec2 = { x: 0, y: 0.08 };
  const knee: Vec2 = { x: ankle.x + Lsh * Math.sin(betaRad), y: ankle.y + Lsh * Math.cos(betaRad) };
  const kneeToAnkle = { x: ankle.x - knee.x, y: ankle.y - knee.y };
  const hipDir = rot(kneeToAnkle, -degToRad(kneeDeg));
  const hlen = Math.hypot(hipDir.x, hipDir.y) || 1;
  const hip: Vec2 = { x: knee.x + (hipDir.x / hlen) * Lth, y: Math.max(0.06, knee.y + (hipDir.y / hlen) * Lth) };
  const leanRad = degToRad(leanDeg);
  const shoulder: Vec2 = { x: hip.x + Math.sin(leanRad) * Ltor, y: hip.y + Math.cos(leanRad) * Ltor };
  const Lfoot = (a.footLengthCm ?? 27) / 100;
  const heel: Vec2 = { x: ankle.x - 0.04, y: 0.02 };
  const toe: Vec2 = { x: ankle.x + Lfoot * 0.75, y: 0.02 };
  const footIndex: Vec2 = { x: ankle.x + Lfoot, y: 0.025 };
  const head: Vec2 = { x: shoulder.x + Math.sin(leanRad) * 0.12, y: shoulder.y + Math.cos(leanRad) * 0.12 + 0.05 };
  // Руки на грифе у трапеции.
  const bar: Vec2 = { x: shoulder.x - 0.03, y: shoulder.y + 0.1 };
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;
  // Простая IK: локоть ниже/назад от середины shoulder-bar.
  const mid = { x: (shoulder.x + bar.x) / 2, y: (shoulder.y + bar.y) / 2 };
  const dist = Math.hypot(bar.x - shoulder.x, bar.y - shoulder.y) || 1e-6;
  const h = Math.sqrt(Math.max(0, Math.max(Lupper, Lfore) ** 2 - (dist / 2) ** 2));
  const elbow: Vec2 = { x: mid.x - h * 0.85, y: mid.y - h * 0.4 };
  const wrist: Vec2 = { x: bar.x, y: bar.y };
  const midHip: Vec2 = { x: hip.x - Math.sin(leanRad) * 0.04, y: hip.y };
  const midShoulder: Vec2 = { x: shoulder.x, y: shoulder.y };
  return { ankle, knee, hip, shoulder, elbow, wrist, head, midHip, midShoulder, toe, heel, footIndex };
}

function blankLandmarks(): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99, presence: 0.99 }));
}

interface PixelMapping {
  width: number;
  height: number;
  pxPerM: number;
  floorY: number;
  centerX: number;
}

function defaultMapping(width = SYNTH_WIDTH, height = SYNTH_HEIGHT): PixelMapping {
  const pxPerM = (height * 0.8) / 1.78;
  return { width, height, pxPerM, floorY: height * 0.93, centerX: width * 0.5 };
}

function toPx(p: Vec2, m: PixelMapping): { x: number; y: number } {
  return { x: m.centerX + p.x * m.pxPerM, y: m.floorY - p.y * m.pxPerM };
}

/** Назначает 33 2D-точки по сагиттальной позе (левая/правая конечности почти совпадают). */
function landmarksFromMathPose(p: MathPosePoints, m: PixelMapping): PoseLandmark[] {
  const lm = blankLandmarks();
  const set = (idx: number, pt: Vec2, vis = 0.99) => {
    const px = toPx(pt, m);
    lm[idx] = { x: px.x / m.width, y: px.y / m.height, z: 0, visibility: vis, presence: vis };
  };
  const off = (pt: Vec2, dx: number): Vec2 => ({ x: pt.x + dx, y: pt.y });
  // Левая сторона dx=-0.01м, правая +0.01м.
  set(MP.NOSE, { x: p.head.x + 0.08, y: p.head.y + 0.02 });
  set(MP.LEFT_EYE, { x: p.head.x + 0.06, y: p.head.y + 0.04 });
  set(MP.RIGHT_EYE, { x: p.head.x + 0.06, y: p.head.y + 0.04 });
  set(MP.LEFT_EAR, { x: p.head.x, y: p.head.y + 0.02 });
  set(MP.RIGHT_EAR, { x: p.head.x, y: p.head.y + 0.02 });
  for (const [side, s] of [
    ['LEFT', -1],
    ['RIGHT', 1],
  ] as const) {
    const dx = s * 0.01;
    const sh = side === 'LEFT' ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER;
    const el = side === 'LEFT' ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW;
    const wr = side === 'LEFT' ? MP.LEFT_WRIST : MP.RIGHT_WRIST;
    const pk = side === 'LEFT' ? MP.LEFT_PINKY : MP.RIGHT_PINKY;
    const ix = side === 'LEFT' ? MP.LEFT_INDEX : MP.RIGHT_INDEX;
    const th = side === 'LEFT' ? MP.LEFT_THUMB : MP.RIGHT_THUMB;
    const hi = side === 'LEFT' ? MP.LEFT_HIP : MP.RIGHT_HIP;
    const kn = side === 'LEFT' ? MP.LEFT_KNEE : MP.RIGHT_KNEE;
    const an = side === 'LEFT' ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE;
    const hl = side === 'LEFT' ? MP.LEFT_HEEL : MP.RIGHT_HEEL;
    const fi = side === 'LEFT' ? MP.LEFT_FOOT_INDEX : MP.RIGHT_FOOT_INDEX;
    set(sh, off(p.shoulder, dx));
    set(el, off(p.elbow, dx));
    set(wr, off(p.wrist, dx));
    set(pk, off(p.wrist, dx + 0.01));
    set(ix, off(p.wrist, dx + 0.015));
    set(th, off(p.wrist, dx - 0.01));
    set(hi, off(p.midHip, dx * 2));
    set(kn, off(p.knee, dx * 2));
    set(an, off(p.ankle, dx * 2));
    set(hl, off(p.heel, dx * 2));
    set(fi, off(p.footIndex, dx * 2));
  }
  return lm;
}

/** world_landmarks (метры): x — вперёд, y — вниз (MediaPipe), z — латераль; при diagonalAzimuthDeg повёрнут. */
function worldFromMathPose(p: MathPosePoints, diagonalAzimuthDeg: number, mapping: PixelMapping): PoseLandmark[] {
  const a = syntheticAnthropometry();
  const ls = blankLandmarks();
  // MediaPipe world-координаты относительны центру таза (origin = mid-hip).
  const originX = p.hip.x;
  const originY = p.hip.y;
  const set = (idx: number, x: number, yUp: number, z: number) => {
    // Перевод в систему MediaPipe world: x — вперёд, y — вниз, z — латераль вправо.
    // Поворот вокруг вертикальной оси (yUp) на угол съёмки.
    const rotQ = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, degToRad(diagonalAzimuthDeg));
    const v: Vec3 = { x: x - originX, y: yUp - originY, z };
    const r = rotateVecByQuat(v, rotQ);
    ls[idx] = { x: r.x, y: -r.y, z: r.z, visibility: 0.99, presence: 0.99 };
  };
  void mapping;
  const halfShoulder = (a.shoulderWidthCm ?? 41) / 200;
  const halfHip = (a.hipWidthCm ?? 34) / 200;
  for (const [side, s] of [
    ['LEFT', -1],
    ['RIGHT', 1],
  ] as const) {
    const sh = side === 'LEFT' ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER;
    const el = side === 'LEFT' ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW;
    const wr = side === 'LEFT' ? MP.LEFT_WRIST : MP.RIGHT_WRIST;
    const hi = side === 'LEFT' ? MP.LEFT_HIP : MP.RIGHT_HIP;
    const kn = side === 'LEFT' ? MP.LEFT_KNEE : MP.RIGHT_KNEE;
    const an = side === 'LEFT' ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE;
    const hl = side === 'LEFT' ? MP.LEFT_HEEL : MP.RIGHT_HEEL;
    const fi = side === 'LEFT' ? MP.LEFT_FOOT_INDEX : MP.RIGHT_FOOT_INDEX;
    set(sh, p.shoulder.x, p.shoulder.y, s * halfShoulder);
    set(el, p.elbow.x, p.elbow.y, s * halfShoulder * 0.95);
    set(wr, p.wrist.x, p.wrist.y, s * halfShoulder * 0.9);
    set(hi, p.hip.x, p.hip.y, s * halfHip);
    set(kn, p.knee.x, p.knee.y, s * halfHip * 0.9);
    set(an, p.ankle.x, p.ankle.y, s * halfHip * 0.85);
    set(hl, p.heel.x, p.heel.y, s * halfHip * 0.85);
    set(fi, p.footIndex.x, p.footIndex.y, s * halfHip * 0.85);
  }
  set(MP.NOSE, p.head.x + 0.08, p.head.y, 0);
  set(MP.LEFT_EAR, p.head.x, p.head.y, -0.07);
  set(MP.RIGHT_EAR, p.head.x, p.head.y, 0.07);
  return ls;
}

export interface SyntheticTrackOptions {
  variant?: 'ideal' | 'butt_wink' | 'good_morning' | 'occlusion';
  width?: number;
  height?: number;
  durationMs?: number;
  /** Частота кадров или массив интервалов (VFR), мс. */
  fps?: number;
  vfrDtsMs?: number[];
  /** Угол съёмки (0 — сагиттальная, 30 — диагональ). */
  diagonalAzimuthDeg?: number;
  loadKg?: number;
}

export interface SyntheticTrackResult {
  frames: CvFrameInput[];
  barCmTruth: Array<{ tMs: number; xCm: number; yCm: number }>;
  framePts: number[];
  meta: { variant: string; width: number; height: number; diagonalAzimuthDeg: number; loadKg: number };
}

/** Генератор синтетического трека приседа (33 точки + world + гриф). */
export function generateSquatTrack(opts: SyntheticTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const durationMs = opts.durationMs ?? 4000;
  const fps = opts.fps ?? 30;
  const azimuth = opts.diagonalAzimuthDeg ?? 0;
  const mapping = defaultMapping(width, height);
  const times: number[] = [];
  if (opts.vfrDtsMs?.length) {
    let t = 0;
    times.push(0);
    let k = 0;
    while (t < durationMs) {
      t += opts.vfrDtsMs[k % opts.vfrDtsMs.length];
      k++;
      if (t <= durationMs + 1) times.push(t);
    }
  } else {
    const dt = 1000 / fps;
    for (let t = 0; t <= durationMs + 1e-6; t += dt) times.push(Math.round(t * 1000) / 1000);
  }
  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const basePose = buildSquatPoseMath(
    50,
    variant === 'occlusion'
      ? 'ideal'
      : variant === 'butt_wink'
        ? 'butt_wink'
        : variant === 'good_morning'
          ? 'good_morning'
          : 'ideal',
  );
  const originXpx = toPx({ x: 0, y: 0 }, mapping).x;
  for (const tMs of times) {
    const phase = (tMs / durationMs) * 100;
    const pose = buildSquatPoseMath(
      phase,
      variant === 'occlusion'
        ? 'ideal'
        : variant === 'butt_wink'
          ? 'butt_wink'
          : variant === 'good_morning'
            ? 'good_morning'
            : 'ideal',
    );
    const lm = landmarksFromMathPose(pose, mapping);
    if (variant === 'occlusion') {
      // Перекрытие колена: visibility < 0.5 в средней трети повторения.
      if (phase >= 25 && phase <= 60) {
        lm[MP.LEFT_KNEE] = { ...lm[MP.LEFT_KNEE], visibility: 0.25, presence: 0.25 };
        lm[MP.RIGHT_KNEE] = { ...lm[MP.RIGHT_KNEE], visibility: 0.25, presence: 0.25 };
      }
    }
    const wlm = worldFromMathPose(pose, azimuth, mapping);
    const barPx = toPx(pose.wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: pose.wrist.x * 100, yCm: pose.wrist.y * 100 });
  }
  void basePose;
  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant, width, height, diagonalAzimuthDeg: azimuth, loadKg: opts.loadKg ?? 100 },
  };
}

/**
 * Детерминированный 3-повторный синтетический трек приседа с нарастающим утомлением (ТЗ §7.1, §7.4):
 *  - Повтор 1 (свежий): быстрая концентрика (1.1 с), полная глубина, нейтральный корпус;
 *  - Повтор 2 (умеренное утомление): концентрика 1.45 с, наклон корпуса +3.5°, дрейф +1.6 см;
 *  - Повтор 3 (высокое утомление): концентрика 1.95 с (VL ≈ 30–35%), наклон +7.5°, дрейф +3.4 см, глубина -4 см.
 */
export function generateMultiRepFatigueSquatTrack(
  opts: { reps?: number; fps?: number; width?: number; height?: number; loadKg?: number } = {},
): SyntheticTrackResult {
  const repCount = Math.max(2, Math.min(5, Math.round(opts.reps ?? 3)));
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const fps = opts.fps ?? 15;
  const dt = 1000 / fps;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Lfoot = (a.footLengthCm ?? 27) / 100;
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];
  let tMs = 0;

  const pushPose = (pose: MathPosePoints) => {
    const tRounded = Math.round(tMs * 1000) / 1000;
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(pose.wrist, mapping);
    frames.push({
      tMs: tRounded,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.96 },
    });
    truth.push({ tMs: tRounded, xCm: pose.wrist.x * 100, yCm: pose.wrist.y * 100 });
    times.push(tRounded);
    tMs += dt;
  };

  // Короткая статика на старте (0.4 с) для чёткой сегментации VBT.
  for (let k = 0; k < Math.max(3, Math.round((400 / 1000) * fps)); k++) {
    pushPose(buildSquatPoseMath(0, 'ideal'));
  }

  for (let r = 0; r < repCount; r++) {
    const f = repCount > 1 ? r / (repCount - 1) : 0; // 0 → 0.5 → 1.0
    const eccMs = 1500 + r * 120;
    const pauseMs = 150;
    const concMs = 1050 + f * 950; // 1.05 с → 1.52 с → 2.00 с
    const depthScale = 1 - f * 0.085; // укорочение глубины к 3-му повтору
    const extraLeanDeg = f * 9.5; // нарастающая компенсация наклоном корпуса
    const extraDriftM = f * 0.036; // нарастающий горизонтальный дрейф вперёд

    const buildFatiguedPose = (u01: number, isConcentric: boolean): MathPosePoints => {
      const t = smooth(u01) * depthScale;
      const kneeDeg = 175 - 110 * t;
      const ankleAngle = 110 - 30 * t;
      const leanBump = isConcentric ? extraLeanDeg * Math.sin(u01 * Math.PI) : extraLeanDeg * 0.45 * t;
      const leanDeg = 36 * t + leanBump;
      const betaRad = degToRad((110 - ankleAngle) * 0.85);
      const ankle: Vec2 = { x: 0, y: 0.08 };
      const knee: Vec2 = { x: ankle.x + Lsh * Math.sin(betaRad), y: ankle.y + Lsh * Math.cos(betaRad) };
      const kneeToAnkle = { x: ankle.x - knee.x, y: ankle.y - knee.y };
      const hipDir = rot(kneeToAnkle, -degToRad(kneeDeg));
      const hlen = Math.hypot(hipDir.x, hipDir.y) || 1;
      const hip: Vec2 = { x: knee.x + (hipDir.x / hlen) * Lth, y: Math.max(0.06, knee.y + (hipDir.y / hlen) * Lth) };
      const leanRad = degToRad(leanDeg);
      const shoulder: Vec2 = { x: hip.x + Math.sin(leanRad) * Ltor, y: hip.y + Math.cos(leanRad) * Ltor };
      const heel: Vec2 = { x: ankle.x - 0.04, y: 0.02 };
      const toe: Vec2 = { x: ankle.x + Lfoot * 0.75, y: 0.02 };
      const footIndex: Vec2 = { x: ankle.x + Lfoot, y: 0.025 };
      const head: Vec2 = {
        x: shoulder.x + Math.sin(leanRad) * 0.12,
        y: shoulder.y + Math.cos(leanRad) * 0.12 + 0.05,
      };
      const driftX = (isConcentric ? extraDriftM : extraDriftM * 0.4) * Math.sin(u01 * Math.PI);
      const bar: Vec2 = { x: shoulder.x - 0.03 + driftX, y: shoulder.y + 0.1 };
      const mid = { x: (shoulder.x + bar.x) / 2, y: (shoulder.y + bar.y) / 2 };
      const dist = Math.hypot(bar.x - shoulder.x, bar.y - shoulder.y) || 1e-6;
      const h = Math.sqrt(Math.max(0, Math.max(Lupper, Lfore) ** 2 - (dist / 2) ** 2));
      const elbow: Vec2 = { x: mid.x - h * 0.85, y: mid.y - h * 0.4 };
      return {
        ankle,
        knee,
        hip,
        shoulder,
        elbow,
        wrist: bar,
        head,
        midHip: { x: hip.x - Math.sin(leanRad) * 0.04, y: hip.y },
        midShoulder: shoulder,
        toe,
        heel,
        footIndex,
      };
    };

    const eccSteps = Math.max(6, Math.round((eccMs / 1000) * fps));
    for (let k = 0; k < eccSteps; k++) {
      pushPose(buildFatiguedPose(k / eccSteps, false));
    }
    const pauseSteps = Math.max(2, Math.round((pauseMs / 1000) * fps));
    for (let k = 0; k < pauseSteps; k++) {
      pushPose(buildFatiguedPose(1, false));
    }
    const concSteps = Math.max(6, Math.round((concMs / 1000) * fps));
    for (let k = 1; k <= concSteps; k++) {
      pushPose(buildFatiguedPose(1 - k / concSteps, true));
    }
    // Пауза наверху между повторами (0.45 с)
    const restSteps = Math.max(4, Math.round((450 / 1000) * fps));
    for (let k = 0; k < restSteps; k++) {
      pushPose(buildSquatPoseMath(0, 'ideal'));
    }
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: 'fatigue_set', width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 120 },
  };
}

/**
 * Фронтальный трек приседа (вид спереди) для Knee Valgus / асимметрии / бар-тилта.
 * valgusCm — медиальное смещение колена в см (0 — норма).
 */
export function generateFrontalSquatTrack(
  opts: { valgusCm?: number; durationMs?: number; fps?: number; width?: number; height?: number } = {},
): SyntheticTrackResult {
  const valgusCm = opts.valgusCm ?? 8;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const durationMs = opts.durationMs ?? 3000;
  const fps = opts.fps ?? 30;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const halfShoulder = (a.shoulderWidthCm ?? 41) / 200;
  const halfHip = (a.hipWidthCm ?? 34) / 200;
  const frames: CvFrameInput[] = [];
  const times: number[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const dt = 1000 / fps;
  for (let t = 0; t <= durationMs + 1e-6; t += dt) times.push(t);
  for (const tMs of times) {
    const phase = (tMs / durationMs) * 100;
    const t = flexT(phase);
    const drop = 0.28 * t;
    const hipY = 0.95 - drop;
    const kneeY = 0.52 - drop * 0.9;
    const shoulderY = hipY + a.torsoCm / 100;
    const kneeMedial = (valgusCm / 100) * t;
    const lm = blankLandmarks();
    const set = (idx: number, xM: number, yM: number) => {
      const px = toPx({ x: xM, y: yM }, mapping);
      lm[idx] = { x: px.x / width, y: px.y / height, z: 0, visibility: 0.99, presence: 0.99 };
    };
    // Левая сторона — x<0 (в кадре слева), правая — x>0.
    set(MP.LEFT_SHOULDER, -halfShoulder, shoulderY);
    set(MP.RIGHT_SHOULDER, halfShoulder, shoulderY);
    set(MP.LEFT_HIP, -halfHip, hipY);
    set(MP.RIGHT_HIP, halfHip, hipY);
    set(MP.LEFT_KNEE, -halfHip - 0.02 + kneeMedial, kneeY);
    set(MP.RIGHT_KNEE, halfHip + 0.02 - kneeMedial, kneeY);
    set(MP.LEFT_ANKLE, -halfHip - 0.03, 0.08);
    set(MP.RIGHT_ANKLE, halfHip + 0.03, 0.08);
    set(MP.LEFT_HEEL, -halfHip - 0.03, 0.02);
    set(MP.RIGHT_HEEL, halfHip + 0.03, 0.02);
    set(MP.LEFT_FOOT_INDEX, -halfHip - 0.03, 0.02);
    set(MP.RIGHT_FOOT_INDEX, halfHip + 0.03, 0.02);
    set(MP.LEFT_ELBOW, -halfShoulder - 0.04, shoulderY - 0.12);
    set(MP.RIGHT_ELBOW, halfShoulder + 0.04, shoulderY - 0.12);
    set(MP.LEFT_WRIST, -halfShoulder - 0.04, shoulderY - 0.24);
    set(MP.RIGHT_WRIST, halfShoulder + 0.04, shoulderY - 0.24);
    set(MP.NOSE, 0, shoulderY + 0.12);
    // World landmarks: плечи по x → азимут 90° (фронтальная проекция).
    const wlm = blankLandmarks().map((l) => ({ ...l }));
    const hipOriginY = hipY;
    const wset = (idx: number, x: number, yUp: number, z: number) => {
      wlm[idx] = { x, y: -(yUp - hipOriginY), z, visibility: 0.99, presence: 0.99 };
    };
    wset(MP.LEFT_SHOULDER, -halfShoulder, shoulderY, 0);
    wset(MP.RIGHT_SHOULDER, halfShoulder, shoulderY, 0);
    wset(MP.LEFT_HIP, -halfHip, hipY, 0);
    wset(MP.RIGHT_HIP, halfHip, hipY, 0);
    wset(MP.LEFT_KNEE, -halfHip - 0.02 + kneeMedial, kneeY, 0);
    wset(MP.RIGHT_KNEE, halfHip + 0.02 - kneeMedial, kneeY, 0);
    wset(MP.LEFT_ANKLE, -halfHip - 0.03, 0.08, 0);
    wset(MP.RIGHT_ANKLE, halfHip + 0.03, 0.08, 0);
    wset(MP.LEFT_HEEL, -halfHip - 0.03, 0.02, 0);
    wset(MP.RIGHT_HEEL, halfHip + 0.03, 0.02, 0);
    wset(MP.LEFT_FOOT_INDEX, -halfHip - 0.03, 0.02, 0);
    wset(MP.RIGHT_FOOT_INDEX, halfHip + 0.03, 0.02, 0);
    const barX = 0.0;
    const barY = shoulderY + 0.12;
    const barPx = toPx({ x: barX, y: barY }, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.9 },
    });
    truth.push({ tMs, xCm: barX * 100, yCm: barY * 100 });
  }
  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `frontal_valgus_${valgusCm}`, width, height, diagonalAzimuthDeg: 90, loadKg: 100 },
  };
}

export interface SyntheticBenchTrackOptions {
  variant?: 'pause_500' | 'bounce';
  durationMs?: number;
  fps?: number;
  loadKg?: number;
}

/** Синтетический жим лёжа: гриф 88→62→88 см, пауза 600 мс или отбив. */
export function generateBenchTrack(opts: SyntheticBenchTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'pause_500';
  const width = SYNTH_WIDTH;
  const height = SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  // Фазы: 0–700 мс опускание, пауза 600/0 мс, 700 мс подъём, 300 мс финиш.
  const downMs = 700;
  const pauseMs = variant === 'pause_500' ? 760 : 0;
  const upMs = 700;
  const restMs = 400;
  const total = downMs + pauseMs + upMs + restMs;
  const dt = 1000 / (opts.fps ?? 30);
  for (let t = 0; t <= total; t += dt) {
    let barY: number;
    if (t <= downMs) barY = 0.88 - 0.26 * smooth(t / downMs);
    else if (t <= downMs + pauseMs) barY = 0.62;
    else if (t <= downMs + pauseMs + upMs) barY = 0.62 + 0.26 * smooth((t - downMs - pauseMs) / upMs);
    else barY = 0.88;
    const barX = 0.1;
    const phase = t / total;
    const torsoY = 0.47 + 0.05;
    const shoulder = { x: -0.4, y: 0.62 };
    const wrist = { x: barX, y: barY };
    // Локоть: простой IK вниз.
    const mid = { x: (shoulder.x + wrist.x) / 2, y: (shoulder.y + wrist.y) / 2 };
    const elbow = { x: mid.x + 0.12, y: mid.y - 0.22 };
    const lm = blankLandmarks();
    const set = (idx: number, pt: Vec2) => {
      const px = toPx(pt, mapping);
      lm[idx] = { x: px.x / width, y: px.y / height, z: 0, visibility: 0.99, presence: 0.99 };
    };
    for (const [side, s] of [
      ['LEFT', -1],
      ['RIGHT', 1],
    ] as const) {
      const sh = side === 'LEFT' ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER;
      const el = side === 'LEFT' ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW;
      const wr = side === 'LEFT' ? MP.LEFT_WRIST : MP.RIGHT_WRIST;
      const hi = side === 'LEFT' ? MP.LEFT_HIP : MP.RIGHT_HIP;
      const kn = side === 'LEFT' ? MP.LEFT_KNEE : MP.RIGHT_KNEE;
      const an = side === 'LEFT' ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE;
      const hl = side === 'LEFT' ? MP.LEFT_HEEL : MP.RIGHT_HEEL;
      set(sh, { x: shoulder.x, y: shoulder.y + s * 0.01 });
      set(el, { x: elbow.x, y: elbow.y + s * 0.005 });
      set(wr, { x: wrist.x, y: wrist.y + s * 0.005 });
      set(hi, { x: 0, y: torsoY + s * 0.01 });
      set(kn, { x: 0.3, y: 0.46 + s * 0.01 });
      set(an, { x: 0.38, y: 0.08 });
      set(hl, { x: 0.36, y: 0.02 });
    }
    lm[MP.NOSE] = {
      ...lm[MP.LEFT_SHOULDER],
      x: toPx({ x: shoulder.x - 0.1, y: shoulder.y + 0.04 }, mapping).x / width,
    };
    const barPx = toPx({ x: barX, y: barY }, mapping);
    frames.push({
      tMs: Math.round(t),
      width,
      height,
      landmarks: lm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs: t, xCm: barX * 100, yCm: barY * 100 });
    void phase;
  }
  return {
    frames,
    barCmTruth: truth,
    framePts: frames.map((f) => f.tMs),
    meta: { variant, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 80 },
  };
}

// ── Новые детерминированные демо-треки: Становая тяга, Жим стоя (OHP), Тяга T-Bar/в наклоне ──

function solveArm2D(shoulder: Vec2, wrist: Vec2, lUpper: number, lFore: number, bendBack = true): Vec2 {
  const dx = wrist.x - shoulder.x;
  const dy = wrist.y - shoulder.y;
  const rawD = Math.hypot(dx, dy);
  const d = Math.max(Math.abs(lUpper - lFore) + 1e-4, Math.min(lUpper + lFore - 1e-4, rawD));
  const ux = rawD > 1e-6 ? dx / rawD : 0;
  const uy = rawD > 1e-6 ? dy / rawD : -1;
  const a = (lUpper * lUpper - lFore * lFore + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, lUpper * lUpper - a * a));
  const px = bendBack ? -uy : uy;
  const py = bendBack ? ux : -ux;
  const c1 = { x: shoulder.x + ux * a + px * h, y: shoulder.y + uy * a + py * h };
  const c2 = { x: shoulder.x + ux * a - px * h, y: shoulder.y + uy * a - py * h };
  return bendBack ? (c1.x <= c2.x ? c1 : c2) : c1.x >= c2.x ? c1 : c2;
}

function buildMathPoseFromJoints(
  ankle: Vec2,
  knee: Vec2,
  hip: Vec2,
  shoulder: Vec2,
  elbow: Vec2,
  wrist: Vec2,
  footLengthM = 0.27,
): MathPosePoints {
  const leanRad = Math.atan2(shoulder.x - hip.x, Math.max(1e-4, shoulder.y - hip.y));
  const head: Vec2 = { x: shoulder.x + Math.sin(leanRad) * 0.13, y: shoulder.y + Math.cos(leanRad) * 0.13 + 0.04 };
  const heel: Vec2 = { x: ankle.x - 0.04, y: 0.02 };
  const toe: Vec2 = { x: ankle.x + footLengthM * 0.72, y: 0.02 };
  const footIndex: Vec2 = { x: ankle.x + footLengthM, y: 0.025 };
  return {
    ankle,
    knee,
    hip,
    shoulder,
    elbow,
    wrist,
    head,
    midHip: hip,
    midShoulder: shoulder,
    toe,
    heel,
    footIndex,
  };
}

export interface SyntheticDeadliftTrackOptions {
  variant?: 'ideal' | 'rounded_back' | 'hitching';
  reps?: number;
  fps?: number;
  loadKg?: number;
  width?: number;
  height?: number;
}

/**
 * Детерминированный многоповторный трек становой тяги (вид сбоку + 3D worldLandmarks + гриф).
 * Поддерживает сценарии `ideal`, `rounded_back`, `hitching`.
 */
export function generateDeadliftTrack(opts: SyntheticDeadliftTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const reps = Math.max(1, Math.min(6, Math.round(opts.reps ?? 2)));
  const fps = opts.fps ?? 30;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Larm = (a.upperArmCm + a.forearmCm) / 100;
  const dt = 1000 / fps;

  const pullMs = 1150;
  const holdMs = 350;
  const lowerMs = 1400;
  const pauseFloorMs = 300;
  const cycleMs = pullMs + holdMs + lowerMs + pauseFloorMs;
  const totalMs = reps * cycleMs;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];

  for (let t = 0; t <= totalMs + 1e-6; t += dt) {
    const tMs = Math.round(t * 1000) / 1000;
    const repIdx = Math.min(reps - 1, Math.floor(t / cycleMs));
    const local = t - repIdx * cycleMs;
    const speedFactor = 1 + repIdx * 0.1;
    const effPull = Math.min(pullMs * 1.15, pullMs * speedFactor);

    // u = 0 в нижней точке (пол), u = 1 в локауте вверху.
    let u = 0;
    if (local < effPull) {
      u = smooth(local / effPull);
      if (variant === 'hitching' && u > 0.55 && u < 0.85) {
        u = 0.55 + Math.floor(((u - 0.55) / 0.3) * 4) * 0.07;
      }
    } else if (local < pullMs + holdMs) {
      u = 1;
    } else if (local < pullMs + holdMs + lowerMs) {
      u = 1 - smooth((local - pullMs - holdMs) / lowerMs);
    } else {
      u = 0;
    }

    const barX = variant === 'rounded_back' ? 0.08 + 0.05 * (1 - u) : 0.06;
    const ankle: Vec2 = { x: 0, y: 0.08 };
    // Голень почти вертикальна у пола (14°), выпрямляется к локауту (2°).
    const shinLean = degToRad(14 * (1 - u) + 2 * u);
    const knee: Vec2 = { x: ankle.x + Lsh * Math.sin(shinLean), y: ankle.y + Lsh * Math.cos(shinLean) };
    // Бедро от горизонтально-наклонённого (52° от вертикали назад) до вертикального (4°).
    const thighBack = degToRad(58 * (1 - u) + 4 * u);
    const hip: Vec2 = { x: knee.x - Lth * Math.sin(thighBack), y: knee.y + Lth * Math.cos(thighBack) };
    // Корпус от ~56° наклона вперёд до 0°; при rounded_back сильнее наклон вперёд.
    const baseLean = (variant === 'rounded_back' ? 68 : 54) * (1 - u);
    const leanRad = degToRad(baseLean);
    const shoulder: Vec2 = { x: hip.x + Ltor * Math.sin(leanRad), y: hip.y + Ltor * Math.cos(leanRad) };
    const barY = Math.max(0.225, shoulder.y - Larm * 0.96);
    const wrist: Vec2 = { x: barX, y: barY };
    const elbow: Vec2 = { x: (shoulder.x + wrist.x) / 2, y: (shoulder.y + wrist.y) / 2 };

    const pose = buildMathPoseFromJoints(ankle, knee, hip, shoulder, elbow, wrist, (a.footLengthCm ?? 27) / 100);
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: wrist.x * 100, yCm: wrist.y * 100 });
    times.push(tMs);
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `deadlift_${variant}`, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 140 },
  };
}

export interface SyntheticOhpTrackOptions {
  variant?: 'ideal' | 'hyperextension' | 'bar_forward';
  reps?: number;
  fps?: number;
  loadKg?: number;
  width?: number;
  height?: number;
}

/**
 * Детерминированный многоповторный трек армейского жима стоя (OHP) с 3D worldLandmarks + гриф.
 */
export function generateOhpTrack(opts: SyntheticOhpTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const reps = Math.max(1, Math.min(6, Math.round(opts.reps ?? 2)));
  const fps = opts.fps ?? 30;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;
  const dt = 1000 / fps;

  const downMs = 1100;
  const pauseRackMs = 250;
  const pressMs = 850;
  const holdTopMs = 300;
  const cycleMs = downMs + pauseRackMs + pressMs + holdTopMs;
  const totalMs = reps * cycleMs;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];

  for (let t = 0; t <= totalMs + 1e-6; t += dt) {
    const tMs = Math.round(t * 1000) / 1000;
    const repIdx = Math.min(reps - 1, Math.floor(t / cycleMs));
    const local = t - repIdx * cycleMs;
    const effPress = pressMs * (1 + repIdx * 0.12);

    // u = 1 наверху (локаут), u = 0 на ключицах.
    let u = 1;
    if (local < downMs) {
      u = 1 - smooth(local / downMs);
    } else if (local < downMs + pauseRackMs) {
      u = 0;
    } else if (local < downMs + pauseRackMs + effPress) {
      u = smooth((local - downMs - pauseRackMs) / effPress);
    } else {
      u = 1;
    }

    const ankle: Vec2 = { x: 0, y: 0.08 };
    const knee: Vec2 = { x: 0.01, y: 0.08 + Lsh };
    const hip: Vec2 = { x: 0.0, y: knee.y + Lth };
    const backLeanDeg = variant === 'hyperextension' ? -14 * u : -2 * (1 - u);
    const leanRad = degToRad(backLeanDeg);
    const shoulder: Vec2 = { x: hip.x + Ltor * Math.sin(leanRad), y: hip.y + Ltor * Math.cos(leanRad) };

    const barStartY = shoulder.y - 0.01;
    const barEndY = shoulder.y + (Lupper + Lfore) * 0.96;
    const barY = barStartY + (barEndY - barStartY) * u;
    const barX =
      variant === 'bar_forward'
        ? shoulder.x + 0.12 + 0.06 * Math.sin(Math.PI * u)
        : shoulder.x + 0.08 * (1 - u) + 0.01 * u;
    const wrist: Vec2 = { x: barX, y: barY };
    const elbow = solveArm2D(shoulder, wrist, Lupper, Lfore, false);

    const pose = buildMathPoseFromJoints(ankle, knee, hip, shoulder, elbow, wrist, (a.footLengthCm ?? 27) / 100);
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: wrist.x * 100, yCm: wrist.y * 100 });
    times.push(tMs);
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `ohp_${variant}`, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 60 },
  };
}

export interface SyntheticRowTrackOptions {
  variant?: 'ideal' | 'fast_lowering' | 'short_rom' | 'torso_swing';
  reps?: number;
  fps?: number;
  loadKg?: number;
  width?: number;
  height?: number;
}

/**
 * Детерминированный многоповторный трек тяги T-Bar / штанги в наклоне (по умолчанию 3 повтора),
 * специально откалиброванный под ВСЕ 4 фазы (`lower`, `stretch`, `pull`, `squeeze`) и ВСЕ 8 правил
 * профиля `t_bar_row` из `docs/2` (`video-analysis-profiles.json`):
 *  - `ideal`: опускание ~1.7 с (пауза внизу ~0.25 с), тяга 0.72/0.82/0.95 с (дрейф скорости!),
 *    фиксация вверху ~0.42 с, локоть ~156° внизу / ~74° вверху, ход рукояти ~34 см, корпус стабилен;
 *  - `fast_lowering`: быстрое опускание ~0.55 с (триггерит подсказку `loweringMs` и `mainRecurringError`);
 *  - `short_rom`: укороченная амплитуда;
 *  - `torso_swing`: избыточная раскачка корпуса (>12°).
 */
export function generateRowTrack(opts: SyntheticRowTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const reps = Math.max(1, Math.min(6, Math.round(opts.reps ?? 3)));
  const fps = opts.fps ?? 30;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;
  const dt = 1000 / fps;

  // Тайминги под профиль t_bar_row (lowering 1500–2000 мс, pull 500–2500 мс, squeeze ≥ 250 мс).
  const lowerMs = variant === 'fast_lowering' ? 560 : 1480;
  const stretchPauseMs = variant === 'fast_lowering' ? 120 : 260;
  const pullBaseMs = 720;
  const squeezeMs = 420;
  const leadTopMs = 150;

  const repWindows: Array<{ start: number; lowerEnd: number; stretchEnd: number; pullEnd: number; end: number }> = [];
  let cursor = leadTopMs;
  for (let i = 0; i < reps; i++) {
    const start = cursor;
    const lowerEnd = start + lowerMs;
    const stretchEnd = lowerEnd + stretchPauseMs;
    // Небольшой реалистичный рост длительности подъёма (демонстрация fatigueDrift / peakSpeedVsRep1Pct).
    const pullMs = Math.round(pullBaseMs + i * 110);
    const pullEnd = stretchEnd + pullMs;
    const end = pullEnd + (i < reps - 1 ? squeezeMs : 250);
    repWindows.push({ start, lowerEnd, stretchEnd, pullEnd, end });
    cursor = end;
  }
  const totalMs = cursor;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];

  for (let t = 0; t <= totalMs + 1e-6; t += dt) {
    const tMs = Math.round(t * 1000) / 1000;
    // u = 1 в верхней точке (squeeze), u = 0 в нижней точке (stretch).
    let u = 1;
    for (const w of repWindows) {
      if (t < w.start) {
        u = 1;
        break;
      }
      if (t <= w.lowerEnd) {
        u = 1 - smooth((t - w.start) / Math.max(1, w.lowerEnd - w.start));
        break;
      }
      if (t <= w.stretchEnd) {
        u = 0;
        break;
      }
      if (t <= w.pullEnd) {
        u = smooth((t - w.stretchEnd) / Math.max(1, w.pullEnd - w.stretchEnd));
        break;
      }
      if (t <= w.end) {
        u = 1;
        break;
      }
    }

    const ankle: Vec2 = { x: 0, y: 0.08 };
    const knee: Vec2 = { x: 0.08, y: 0.08 + Math.sqrt(Math.max(0.01, Lsh * Lsh - 0.08 * 0.08)) };
    const hip: Vec2 = { x: -0.14, y: knee.y + Math.sqrt(Math.max(0.01, Lth * Lth - 0.22 * 0.22)) };

    const swingDeg = variant === 'torso_swing' ? 16 * u : 2 * u;
    const leanRad = degToRad(50 - swingDeg);
    const shoulder: Vec2 = { x: hip.x + Ltor * Math.sin(leanRad), y: hip.y + Ltor * Math.cos(leanRad) };

    // Координаты рукояти/грифа относительно плеча под заданные углы локтя (~156° внизу, ~74° вверху).
    const botReach = variant === 'short_rom' ? (Lupper + Lfore) * 0.82 : (Lupper + Lfore) * 0.975;
    const topReach = variant === 'short_rom' ? (Lupper + Lfore) * 0.72 : (Lupper + Lfore) * 0.62;
    const botWrist: Vec2 = { x: shoulder.x + 0.04, y: shoulder.y - botReach };
    const topWrist: Vec2 = { x: shoulder.x - 0.14, y: shoulder.y - topReach * 0.64 };
    // Делаем ход рукояти строго вертикально доминирующим (>= 30 см в ideal), чтобы VBT стабильно видел все 3 повтора.
    const wrist: Vec2 = {
      x: botWrist.x + (topWrist.x - botWrist.x) * u,
      y: botWrist.y + (topWrist.y - botWrist.y) * u,
    };
    const elbow = solveArm2D(shoulder, wrist, Lupper, Lfore, true);

    const pose = buildMathPoseFromJoints(ankle, knee, hip, shoulder, elbow, wrist, (a.footLengthCm ?? 27) / 100);
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: wrist.x * 100, yCm: wrist.y * 100 });
    times.push(tMs);
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `row_${variant}`, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 80 },
  };
}

export interface SyntheticSnatchTrackOptions {
  variant?: 'ideal' | 'bar_loop' | 'catch_drop' | 'early_arm_bend';
  fps?: number;
  loadKg?: number;
  width?: number;
  height?: number;
}

/**
 * Детерминированный трек олимпийского рывка (Snatch) с S-траекторией грифа, 5 фазами ТА,
 * 33 точками MediaPipe + 3D worldLandmarks + гриф (для ТА-аналитики и оверлея S-кривой).
 */
export function generateSnatchTrack(opts: SyntheticSnatchTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const fps = opts.fps ?? 30;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;
  const dt = 1000 / fps;
  const totalMs = 2000;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];

  for (let t = 0; t <= totalMs + 1e-6; t += dt) {
    const tMs = Math.round(t * 1000) / 1000;
    const p = t / totalMs; // 0..0.28 first pull, 0.28..0.50 second pull, 0.50..0.70 turnover, 0.70..1.0 fixation

    let barX = 0.05;
    let barY = 0.225;
    let squatDepth = 0.75; // 1 = глубокий сед, 0 = стоя
    let torsoDeg = 52;

    if (p <= 0.28) {
      const u = smooth(p / 0.28);
      barY = 0.225 + 0.32 * u;
      barX = 0.05 - 0.03 * Math.sin(Math.PI * u); // тяга на себя к коленям
      squatDepth = 0.75 - 0.35 * u;
      torsoDeg = 52 - 8 * u;
    } else if (p <= 0.5) {
      const u = smooth((p - 0.28) / 0.22);
      barY = 0.545 + 0.72 * u;
      // Scoop + взрывной контакт у паха
      barX = 0.02 - 0.025 * Math.sin(Math.PI * u) + (variant === 'bar_loop' ? 0.095 * u : 0.02 * u);
      squatDepth = 0.4 - 0.38 * u;
      torsoDeg = 44 - 40 * u;
    } else if (p <= 0.72) {
      const u = smooth((p - 0.5) / 0.22);
      const peakY = variant === 'catch_drop' ? 1.56 : 1.52;
      const catchY = variant === 'catch_drop' ? 1.38 : 1.46;
      barY =
        1.265 +
        (peakY - 1.265) * Math.sin((Math.PI * u) / 2) -
        (peakY - catchY) * smooth(clamp((u - 0.45) / 0.55, 0, 1));
      barX = variant === 'bar_loop' ? 0.115 * (1 - u * 0.5) : 0.04 * (1 - u * 0.6);
      squatDepth = 0.02 + 0.72 * u; // быстрый уход в подсед
      torsoDeg = 4 + 14 * u;
    } else {
      const u = smooth((p - 0.72) / 0.28);
      const catchY = variant === 'catch_drop' ? 1.38 : 1.46;
      barY = catchY + (1.82 - catchY) * u; // вставание с фиксацией над головой
      barX = 0.015 * (1 - u);
      squatDepth = 0.74 * (1 - u);
      torsoDeg = 18 * (1 - u);
    }

    const ankle: Vec2 = { x: 0, y: 0.08 };
    const shinRad = degToRad(6 + 22 * squatDepth);
    const knee: Vec2 = { x: ankle.x + Lsh * Math.sin(shinRad), y: ankle.y + Lsh * Math.cos(shinRad) };
    const thighRad = degToRad(8 + 64 * squatDepth);
    const hip: Vec2 = { x: knee.x - Lth * Math.sin(thighRad), y: Math.max(0.18, knee.y + Lth * Math.cos(thighRad)) };
    const leanRad = degToRad(torsoDeg);
    const shoulder: Vec2 = { x: hip.x + Ltor * Math.sin(leanRad), y: hip.y + Ltor * Math.cos(leanRad) };

    const wrist: Vec2 = { x: barX, y: barY };
    let elbow: Vec2;
    if (p < 0.5) {
      // Прямые руки до подрыва (или раннее сгибание в варианте early_arm_bend).
      if (variant === 'early_arm_bend' && p > 0.2) {
        elbow = solveArm2D(shoulder, { x: barX, y: Math.min(shoulder.y - 0.12, barY + 0.08) }, Lupper, Lfore, true);
      } else {
        elbow = { x: (shoulder.x + wrist.x) / 2, y: (shoulder.y + wrist.y) / 2 };
      }
    } else {
      elbow = solveArm2D(shoulder, wrist, Lupper, Lfore, false);
    }

    const pose = buildMathPoseFromJoints(ankle, knee, hip, shoulder, elbow, wrist, (a.footLengthCm ?? 27) / 100);
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: wrist.x * 100, yCm: wrist.y * 100 });
    times.push(tMs);
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `snatch_${variant}`, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 90 },
  };
}

export interface SyntheticCableCurlTrackOptions {
  variant?: 'ideal' | 'bounce' | 'momentum';
  reps?: number;
  fps?: number;
  loadKg?: number;
  width?: number;
  height?: number;
}

/**
 * Детерминированный многоповторный трек сгибаний рук на бицепс в блоке (Cable Curl)
 * для демонстрации ББ-профиля: SMH в растяжении (плечо слегка отведено назад),
 * чистая пауза vs отбив (`bounce`) и читинг/инерция корпусом (`momentum`).
 */
export function generateCableCurlTrack(opts: SyntheticCableCurlTrackOptions = {}): SyntheticTrackResult {
  const variant = opts.variant ?? 'ideal';
  const reps = Math.max(1, Math.min(6, Math.round(opts.reps ?? 3)));
  const fps = opts.fps ?? 30;
  const width = opts.width ?? SYNTH_WIDTH;
  const height = opts.height ?? SYNTH_HEIGHT;
  const mapping = defaultMapping(width, height);
  const a = syntheticAnthropometry();
  const Lsh = a.shankCm / 100;
  const Lth = a.thighCm / 100;
  const Ltor = a.torsoCm / 100;
  const Lupper = a.upperArmCm / 100;
  const Lfore = a.forearmCm / 100;
  const dt = 1000 / fps;

  const eccMs = variant === 'bounce' ? 650 : 2100;
  const pauseMs = variant === 'ideal' ? 600 : variant === 'momentum' ? 200 : 0;
  const concBaseMs = variant === 'bounce' ? 500 : 950;
  const squeezeTopMs = 300;
  const leadMs = 150;

  const windows: Array<{ start: number; eccEnd: number; pauseEnd: number; concEnd: number; end: number }> = [];
  let cursor = leadMs;
  for (let i = 0; i < reps; i++) {
    const start = cursor;
    const eccEnd = start + eccMs;
    const pauseEnd = eccEnd + pauseMs;
    const concEnd = pauseEnd + Math.round(concBaseMs + i * 90);
    const end = concEnd + squeezeTopMs;
    windows.push({ start, eccEnd, pauseEnd, concEnd, end });
    cursor = end;
  }
  const totalMs = cursor;

  const frames: CvFrameInput[] = [];
  const truth: Array<{ tMs: number; xCm: number; yCm: number }> = [];
  const times: number[] = [];

  for (let t = 0; t <= totalMs + 1e-6; t += dt) {
    const tMs = Math.round(t * 1000) / 1000;
    // u = 1 наверху (пиковое сгибание), u = 0 внизу (глубокое растяжение SMH).
    let u = 1;
    for (const w of windows) {
      if (t < w.start) {
        u = 1;
        break;
      }
      if (t <= w.eccEnd) {
        u = 1 - smooth((t - w.start) / Math.max(1, w.eccEnd - w.start));
        break;
      }
      if (t <= w.pauseEnd) {
        u = 0;
        break;
      }
      if (t <= w.concEnd) {
        u = smooth((t - w.pauseEnd) / Math.max(1, w.concEnd - w.pauseEnd));
        break;
      }
      if (t <= w.end) {
        u = 1;
        break;
      }
    }

    const ankle: Vec2 = { x: 0, y: 0.08 };
    const knee: Vec2 = { x: 0.015, y: 0.08 + Lsh };
    const hip: Vec2 = { x: 0, y: knee.y + Lth };
    // При momentum корпус раскачивается назад при старте концентрики.
    const trunkSwingDeg = variant === 'momentum' ? 14 * Math.sin(Math.PI * u) - 10 * u : 2 * (1 - u);
    const leanRad = degToRad(trunkSwingDeg);
    const shoulder: Vec2 = { x: hip.x + Ltor * Math.sin(leanRad), y: hip.y + Ltor * Math.cos(leanRad) };

    // Плечо слегка отведено назад (−14°) для растяжения длинной головки бицепса (SMH).
    const upperAngleRad = degToRad(-14 + (variant === 'momentum' ? 18 * u : 4 * u));
    const elbow: Vec2 = {
      x: shoulder.x + Lupper * Math.sin(upperAngleRad),
      y: shoulder.y - Lupper * Math.cos(upperAngleRad),
    };
    // Угол предплечья: от ~162° (растяжение) до ~42° (пиковое сгибание).
    const foreFromDownRad = degToRad(8 + 122 * u);
    const wrist: Vec2 = {
      x: elbow.x + Lfore * Math.sin(foreFromDownRad),
      y: elbow.y - Lfore * Math.cos(foreFromDownRad),
    };

    const pose = buildMathPoseFromJoints(ankle, knee, hip, shoulder, elbow, wrist, (a.footLengthCm ?? 27) / 100);
    const lm = landmarksFromMathPose(pose, mapping);
    const wlm = worldFromMathPose(pose, 0, mapping);
    const barPx = toPx(wrist, mapping);
    frames.push({
      tMs,
      width,
      height,
      landmarks: lm,
      worldLandmarks: wlm,
      barPx: { x: barPx.x, y: barPx.y, confidence: 0.95 },
    });
    truth.push({ tMs, xCm: wrist.x * 100, yCm: wrist.y * 100 });
    times.push(tMs);
  }

  return {
    frames,
    barCmTruth: truth,
    framePts: times,
    meta: { variant: `cable_curl_${variant}`, width, height, diagonalAzimuthDeg: 0, loadKg: opts.loadKg ?? 25 },
  };
}

// ── Синтетические треки для судейства ПЛ и анализа ТА ───────────────────

/** Сэмплы для виртуального судьи ПЛ (squat depth / bench pause / deadlift hitch). */
export function generatePowerliftingJudgeSamples(
  lift: 'squat' | 'bench' | 'deadlift',
  variant: 'good' | 'fault' = 'good',
): PlFrameSample[] {
  const out: PlFrameSample[] = [];
  const fps = 60;
  const dt = 1000 / fps;
  if (lift === 'squat') {
    const dur = 3600;
    for (let t = 0; t <= dur; t += dt) {
      const p = t / dur;
      const desc = p < 0.4 ? smooth(p / 0.4) : p < 0.5 ? 1 : p < 0.9 ? 1 - smooth((p - 0.5) / 0.4) : 0;
      const barY = 140 - 55 * desc;
      const kneeDeg = 175 - 115 * desc;
      const hipDeg = 170 - 100 * desc;
      // Глубина: тазобедренная складка ниже верха колена на 5 см (глубокий присед),
      // у fault-варианта — выше на 4 см (NO_DEPTH).
      const depthDrop = variant === 'fault' ? 54 : 63;
      const hipY = 95 - depthDrop * desc + (desc > 0 ? 0 : 0);
      const kneeY = 50 - 10 * desc;
      out.push({
        tMs: t,
        phasePct: p * 100,
        barYCm: variant === 'fault' ? barY + 12 : barY, // недостаточная глубина
        barVyMps: 0,
        kneeDeg,
        hipDeg,
        hipYCm: hipY,
        kneeYCm: kneeY,
      });
    }
  } else if (lift === 'bench') {
    const dur = 3600;
    for (let t = 0; t <= dur; t += dt) {
      const down = 900;
      const pause = variant === 'good' ? 650 : 120;
      const up = 900;
      let barY = 88;
      let vy = 0;
      if (t <= down) {
        barY = 88 - 26 * smooth(t / down);
        vy = -0.3 * Math.sin((Math.PI * t) / down);
      } else if (t <= down + pause) {
        barY = 62;
        vy = 0;
      } else if (t <= down + pause + up) {
        barY = 62 + 26 * smooth((t - down - pause) / up);
        vy = 0.3 * Math.sin((Math.PI * (t - down - pause)) / up);
      }
      const lockoutElbow =
        t <= down
          ? 180 - 90 * smooth(t / down)
          : t <= down + pause
            ? 90
            : 90 + 90 * smooth(Math.min(1, (t - down - pause) / up));
      out.push({
        tMs: t,
        phasePct: (t / dur) * 100,
        barYCm: barY,
        barVyMps: vy,
        elbowDeg: lockoutElbow,
        gluteLiftCm: variant === 'fault' && t > down && t < down + pause + up ? 4 : 0,
        heelLiftCm: 0,
      });
    }
  } else {
    const dur = 3400;
    for (let t = 0; t <= dur; t += dt) {
      const p = t / dur;
      let barY: number;
      let kneeDeg = 110;
      if (p < 0.08) barY = 22 + p * 60;
      else if (p < 0.5) barY = 27 + 100 * smooth((p - 0.08) / 0.42);
      else if (p < 0.82) {
        // Протяжка: несколько остановок/подбивов.
        const u = (p - 0.5) / 0.32;
        if (variant === 'fault') {
          const step = Math.floor(u * 4) / 4;
          barY = 127 + (165 - 127) * (step + 0.15);
        } else {
          barY = 127 + 38 * smooth(u);
        }
      } else barY = 165;
      kneeDeg = p < 0.5 ? 110 + 60 * smooth((p - 0.1) / 0.4) : 170;
      out.push({
        tMs: t,
        phasePct: p * 100,
        barYCm: barY,
        barVyMps: 0.3,
        kneeDeg,
        hipDeg: p > 0.9 ? 175 : 120,
        hitching: variant === 'fault' && p > 0.55 && p < 0.8 && Math.floor((p - 0.5) * 32) % 3 === 0,
      });
    }
  }
  return out;
}

/** Синтетические треки ТА (рывок): ideal / bar_loop / early_arm_bend / press_out / catch_drop. */
export function generateWeightliftingSamples(
  variant: 'ideal' | 'bar_loop' | 'early_arm_bend' | 'press_out' | 'catch_drop' = 'ideal',
): WlSample[] {
  const out: WlSample[] = [];
  const dur = 1600;
  const dt = 1000 / 60;
  for (let t = 0; t <= dur; t += dt) {
    const p = t / dur;
    let x = 0;
    let y: number;
    let elbowDeg = 175;
    // Фазы: 0–0.25 первая тяга, 0.25–0.45 подрыв, 0.45–0.62 уход, 0.62–1 фиксация.
    if (p <= 0.25) {
      y = 22 + 28 * smooth(p / 0.25);
      x = 2.5 * Math.sin((Math.PI * p) / 0.25);
    } else if (p <= 0.45) {
      const u = (p - 0.25) / 0.2;
      y = 50 + 85 * smooth(u);
      x = -3.5 * Math.sin(Math.PI * u);
    } else if (p <= 0.62) {
      const u = (p - 0.45) / 0.17;
      const peak = variant === 'catch_drop' ? 165 : 160;
      const catchY = variant === 'catch_drop' ? 140 : 155;
      y = 135 + (peak - 135) * Math.sin((Math.PI * u) / 2) - (peak - catchY) * smooth(clamp((u - 0.6) / 0.4, 0, 1));
      x = variant === 'bar_loop' ? 9 * Math.sin(Math.PI * clamp(u * 1.2, 0, 1)) : 1.5 * Math.sin(Math.PI * u);
      elbowDeg = 170 - 20 * Math.sin(Math.PI * u);
    } else {
      const u = (p - 0.62) / 0.38;
      const peak = variant === 'catch_drop' ? 165 : 160;
      const catchY = variant === 'catch_drop' ? 140 : 155;
      y = catchY;
      x = variant === 'bar_loop' ? 1.0 * (1 - u) : 0;
      if (variant === 'press_out' && u < 0.5) elbowDeg = 155 + 22 * smooth(u / 0.5);
      else if (variant === 'press_out') elbowDeg = 177;
      else elbowDeg = 172 + 5 * u;
      void peak;
    }
    if (variant === 'early_arm_bend' && p > 0.2 && p < 0.45) elbowDeg = 152;
    out.push({
      tMs: Math.round(t),
      xCm: x,
      yCm: y,
      elbowDeg,
      kneeDeg: p < 0.4 ? 150 : 65,
      hipDeg: p < 0.4 ? 150 : 60,
      shoulderDeg: p > 0.62 ? 178 : 160,
      torsoLeanDeg: 10,
      leftFootXCm: p > 0.5 ? -12 : 0,
      rightFootXCm: p > 0.5 ? 14 : 0,
      dipDepthCm: 6,
    });
  }
  return out;
}

/** Сэмплы для Smart Set Detector: холостой подход к камере → рабочий подход → уход. */
export function generateSmartSetSamples(): Array<{ tMs: number; x: number; y: number }> {
  const out: Array<{ tMs: number; x: number; y: number }> = [];
  for (let t = 0; t < 25000; t += 500) {
    if (t < 5000)
      out.push({ tMs: t, x: 0.2 + t * 0.00004, y: 0.5 }); // холостое движение/подход
    else if (t < 6200)
      out.push({ tMs: t, x: 0.4, y: 0.5 }); // статика перед стартом
    else if (t < 17000) {
      const u = (t - 6200) / 10800;
      const phase = u * Math.PI * 3;
      out.push({ tMs: t, x: 0.45 + 0.02 * Math.sin(phase), y: 0.55 - 0.22 * Math.abs(Math.sin(phase)) });
    } else out.push({ tMs: t, x: 0.45, y: 0.5 });
  }
  return out;
}

/** Синтетический ImageData с диском (для Hough/LK/Kalman тестов). */
export function makeDiscImageData(
  width: number,
  height: number,
  cx: number,
  cy: number,
  r: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const d = Math.hypot(x - cx, y - cy);
      // Фон: градиент; диск: тёмный с ярким ободом и бликом.
      let v = 40 + Math.round((y / height) * 50);
      if (d < r) v = d > r - 3 ? 230 : 35 + Math.round((d / r) * 30);
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Кадры с движущимся диском для гибридного трекера. */
export function makeDiscFrames(
  count = 20,
  width = 320,
  height = 240,
): Array<{
  tMs: number;
  width: number;
  height: number;
  imageData: { data: Uint8ClampedArray; width: number; height: number };
  gray: Float32Array;
}> {
  const out: Array<{
    tMs: number;
    width: number;
    height: number;
    imageData: { data: Uint8ClampedArray; width: number; height: number };
    gray: Float32Array;
  }> = [];
  for (let i = 0; i < count; i++) {
    const cx = 100 + i * 3;
    const cy = 160 - i * 2;
    const img = makeDiscImageData(width, height, cx, cy, 22);
    const gray = new Float32Array(width * height);
    for (let p = 0; p < width * height; p++) gray[p] = img.data[p * 4];
    out.push({ tMs: i * 33.333, width, height, imageData: img, gray });
  }
  return out;
}

// ── Кватернионы для проверки SLERP/retargeting ──────────────────────────

export function syntheticRetargetWorldLandmarks(kneeBendDeg = 120): PoseLandmark[] {
  const lm = blankLandmarks();
  const a = syntheticAnthropometry();
  const set = (idx: number, x: number, yUp: number, z: number) => {
    lm[idx] = { x, y: -yUp, z, visibility: 0.99, presence: 0.99 };
  };
  // Сагиттальная world-поза: x — вперёд, z — латераль (плечи/таз разнесены по z).
  set(MP.LEFT_HIP, 0, 0.95, -0.1);
  set(MP.RIGHT_HIP, 0, 0.95, 0.1);
  set(MP.LEFT_SHOULDER, 0, 1.46, -0.18);
  set(MP.RIGHT_SHOULDER, 0, 1.46, 0.18);
  const Lth = a.thighCm / 100;
  const Lsh = a.shankCm / 100;
  const kflex = degToRad(180 - kneeBendDeg);
  // Колено вперёд (+x), голень назад; hipY=0.95.
  const knee = { x: 0.12, y: 0.95 - Lth * Math.cos(kflex / 2) };
  const ankle = { x: knee.x - Lsh * Math.sin(kflex / 2), y: knee.y - Lsh * Math.cos(kflex / 2) };
  set(MP.LEFT_KNEE, knee.x, knee.y, -0.1);
  set(MP.RIGHT_KNEE, knee.x, knee.y, 0.1);
  set(MP.LEFT_ANKLE, ankle.x, ankle.y, -0.1);
  set(MP.RIGHT_ANKLE, ankle.x, ankle.y, 0.1);
  set(MP.LEFT_FOOT_INDEX, ankle.x + 0.2, 0.03, -0.1);
  set(MP.RIGHT_FOOT_INDEX, ankle.x + 0.2, 0.03, 0.1);
  set(MP.LEFT_ELBOW, 0.05, 1.16, -0.25);
  set(MP.RIGHT_ELBOW, 0.05, 1.16, 0.25);
  set(MP.LEFT_WRIST, 0.14, 0.9, -0.25);
  set(MP.RIGHT_WRIST, 0.14, 0.9, 0.25);
  set(MP.NOSE, 0.08, 1.64, 0);
  return lm;
}

/** Проверка поворота кватерниона (для тестов). */
export function rotationCheck(): { q: Quat; angleDeg: number } {
  const q = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 3);
  return { q, angleDeg: 60 };
}

void angleAt;
