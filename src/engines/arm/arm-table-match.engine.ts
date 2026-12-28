/**
 * arm-table-match.engine.ts — детерминированная учебная модель «борьбы за столом» для
 * вкладки «Борьба за столом» (3D-симуляция + корректировка углов + нагрузка слабых точек).
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 *  - это не физическая симуляция мышц и не измерение: нагрузка слабой точки — эвристика по
 *    удалённости введённого угла от рабочего диапазона ARM_BIOMECH (положение внутри/вне
 *    диапазона), а исход поединка — детерминированная модель «тяги» (без случайности);
 *  - ориентиры углов — практика/методика проекта, не норматив и не диагноз;
 *  - никаких часов/случайности внутри: время и dt передаются снаружи (тестируемо и детерминировано).
 */
import {
  ARM_BIOMECH,
  angleJointForWeakPoint,
  armAngleValueForWeakPoint,
  type ArmWeakPoint,
} from './arm-biomechanics.engine';
import { armWrestlingTechnique, type ArmWrestlingTechniqueId } from '../../data/arm-biomechanics-wrestling';

export interface ArmMatchAngles {
  wrist: number;
  elbow: number;
  forearm: number;
}

export const ARM_MATCH_DEFAULT_ANGLES: ArmMatchAngles = { wrist: 10, elbow: 110, forearm: 90 };
export const ARM_MATCH_LIMITS = {
  wrist: [-25, 50] as const,
  elbow: [60, 150] as const,
  forearm: [40, 170] as const,
};

function numOr(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.').trim()) : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Границы слайдеров/полей: кисть -25..50°, локоть 60..150°, предплечье 40..170°. */
export function clampArmMatchAngles(input: Partial<ArmMatchAngles> | null | undefined): ArmMatchAngles {
  const a = input || {};
  return {
    wrist: clampNum(
      numOr(a.wrist, ARM_MATCH_DEFAULT_ANGLES.wrist),
      ARM_MATCH_LIMITS.wrist[0],
      ARM_MATCH_LIMITS.wrist[1],
    ),
    elbow: clampNum(
      numOr(a.elbow, ARM_MATCH_DEFAULT_ANGLES.elbow),
      ARM_MATCH_LIMITS.elbow[0],
      ARM_MATCH_LIMITS.elbow[1],
    ),
    forearm: clampNum(
      numOr(a.forearm, ARM_MATCH_DEFAULT_ANGLES.forearm),
      ARM_MATCH_LIMITS.forearm[0],
      ARM_MATCH_LIMITS.forearm[1],
    ),
  };
}

/** Разбор трёх строковых полей панели (пустое/нечисло → дефолт). */
export function parseArmMatchAngles(wristStr: string, elbowStr: string, forearmStr: string): ArmMatchAngles {
  return clampArmMatchAngles({
    wrist: wristStr.trim() ? numOr(wristStr, ARM_MATCH_DEFAULT_ANGLES.wrist) : ARM_MATCH_DEFAULT_ANGLES.wrist,
    elbow: elbowStr.trim() ? numOr(elbowStr, ARM_MATCH_DEFAULT_ANGLES.elbow) : ARM_MATCH_DEFAULT_ANGLES.elbow,
    forearm: forearmStr.trim() ? numOr(forearmStr, ARM_MATCH_DEFAULT_ANGLES.forearm) : ARM_MATCH_DEFAULT_ANGLES.forearm,
  });
}

/** Короткие EN-подписи 12 слабых точек (RU-подписи — в ARM_BIOMECH[wp].label). */
export const ARM_WEAK_POINT_LABELS_EN: Record<ArmWeakPoint, string> = {
  cup_start: 'Cup — start (wrist opens on ReadyGo)',
  cup_hold: 'Cup — hold under pull (mid)',
  rising_top: 'Rising — knuckle height drops',
  pron_open: 'Pronation — toproll entry does not open',
  pron_lock: 'Pronation — lock does not hold under load',
  sup_cup: 'Supination + cup — hook start',
  sup_drag: 'Supination — drag middle (hook pull)',
  side_mid: 'Side pressure — middle of the table',
  side_pin: 'Side — pin to pad (humerus risk)',
  back_start: 'Back pressure — start (pull to self)',
  back_drag: 'Back pressure — middle (drag + control)',
  contain_fingers: 'Containment — fingers/thumb (pinch)',
};

/** Краткие EN-кью для слабых точек (смысл RU loadCues, без брендов и дозировок). */
export const ARM_WEAK_POINT_CUES_EN: Record<ArmWeakPoint, string> = {
  cup_start: 'Elbow ≤120°, wrist curls toward the little finger; hold the cup on the start.',
  cup_hold: 'Hold the cup under the opponent’s pull without pulling with the elbow.',
  rising_top: 'Lift through the fingers (knuckle height), keep the shoulder from cheating up.',
  pron_open: 'Elbow 90° by the body, rotate toward the little finger to open the toproll.',
  pron_lock: 'Hold the pronated lock under load; keep the wrist high and the forearm strong.',
  sup_cup: 'Pull the elbow toward the hip and supinate while cupping; secure the wrist.',
  sup_drag: 'Supinate and drag to the hip; keep the wrist fixed and the elbow close.',
  side_mid: 'Elbow on the pad at table height, press perpendicular and slowly.',
  side_pin: 'Finish with a controlled side press; never snap the arm at the start.',
  back_start: 'Pull the arm toward yourself at the start to set the hook/toproll.',
  back_drag: 'Hand toward the pocket, elbow tight, square torso (anti-rotation).',
  contain_fingers: 'Keep the fingers closed around the opponent’s hand; pinch hold, do not open.',
};

export function armMatchWeakPointLabel(wp: ArmWeakPoint, locale: 'ru' | 'en' = 'ru'): string {
  if (locale === 'en') return ARM_WEAK_POINT_LABELS_EN[wp] || wp;
  return ARM_BIOMECH[wp]?.label || wp;
}

export type ArmMatchLoadLevel = 'ok' | 'warn' | 'danger';

export interface ArmMatchLoad {
  weakPoint: ArmWeakPoint;
  /** RU-подпись (для совместимости; в EN UI используйте armMatchWeakPointLabel). */
  label: string;
  joint: 'wrist' | 'elbow' | 'forearm' | 'none';
  angle: number | null;
  range: [number, number];
  inRange: boolean | null;
  /** 0..100: эвристика по удалённости угла от рабочего диапазона (не измерение). */
  loadPct: number;
  level: ArmMatchLoadLevel;
  correctionRu: string;
  correctionEn: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Нагрузка слабой точки: внутри диапазона 20..50% (к границе — выше, >80% ширины → warn),
 * вне диапазона 62..95% (danger); для точек без числового угла (плечо/спина/пальцы) — 45%
 * и честная пометка «контроль по технике/нагрузке».
 */
export function armMatchLoadForWeakPoint(wp: ArmWeakPoint, anglesInput: Partial<ArmMatchAngles>): ArmMatchLoad {
  const bio = ARM_BIOMECH[wp];
  const angles = clampArmMatchAngles(anglesInput);
  const joint = angleJointForWeakPoint(wp);
  const range: [number, number] = bio?.angleRangeDeg ? [bio.angleRangeDeg[0], bio.angleRangeDeg[1]] : [0, 0];
  const rawAngle = armAngleValueForWeakPoint(wp, angles);
  const angle = rawAngle == null || !Number.isFinite(rawAngle) ? null : round1(rawAngle);
  const label = bio?.label || wp;
  const cueEn = ARM_WEAK_POINT_CUES_EN[wp] || '';
  if (angle == null || joint === 'none') {
    return {
      weakPoint: wp,
      label,
      joint,
      angle: null,
      range,
      inRange: null,
      loadPct: 45,
      level: 'ok',
      correctionRu: `Числовой угол не задан для точки «${label}» — контроль по технике и нагрузке: ${
        bio?.loadCues || 'см. методику'
      }`,
      correctionEn: `No single joint angle applies to this weak point (${ARM_WEAK_POINT_LABELS_EN[wp]}): control by technique and load — ${cueEn}`,
    };
  }
  const [lo, hi] = range;
  const center = (lo + hi) / 2;
  const half = Math.max(0.5, (hi - lo) / 2);
  const margin = Math.abs(angle - center) / half;
  if (margin <= 1) {
    const loadPct = Math.round(20 + 30 * margin);
    const level: ArmMatchLoadLevel = margin > 0.8 ? 'warn' : 'ok';
    const correctionRu =
      level === 'warn'
        ? `Угол ${angle}° у границы ${lo}–${hi}° — близко к срыву: ${bio.loadCues}`
        : `Угол ${angle}° в диапазоне ${lo}–${hi}° — норма для точки; держите позицию.`;
    const correctionEn =
      level === 'warn'
        ? `Angle ${angle}° is near the ${lo}–${hi}° edge — close to failing: ${cueEn}`
        : `Angle ${angle}° is within ${lo}–${hi}° — OK for this point; keep the position.`;
    return { weakPoint: wp, label, joint, angle, range, inRange: true, loadPct, level, correctionRu, correctionEn };
  }
  const over = Math.min(1, margin - 1);
  const loadPct = Math.round(62 + 33 * over);
  const dir = angle > center ? 'уменьшите' : 'увеличьте';
  const dirEn = angle > center ? 'reduce' : 'increase';
  return {
    weakPoint: wp,
    label,
    joint,
    angle,
    range,
    inRange: false,
    loadPct,
    level: 'danger',
    correctionRu: `Угол ${angle}° вне ${lo}–${hi}° — ${dir} угол: ${bio.loadCues}`,
    correctionEn: `Angle ${angle}° is outside ${lo}–${hi}° — ${dirEn} the angle: ${cueEn}`,
  };
}

/** Нагрузки для техники: выбранная точка первой, затем остальные слабые точки техники (без дублей). */
export function armMatchLoads(
  techniqueId: ArmWrestlingTechniqueId | string,
  angles: Partial<ArmMatchAngles>,
  selectedWp?: ArmWeakPoint | null,
): ArmMatchLoad[] {
  const tech = armWrestlingTechnique(techniqueId as ArmWrestlingTechniqueId);
  const techWps = (tech.weakPoints || []) as ArmWeakPoint[];
  const ordered: ArmWeakPoint[] = [];
  if (selectedWp && ARM_BIOMECH[selectedWp]) ordered.push(selectedWp);
  for (const wp of techWps) if (ARM_BIOMECH[wp] && !ordered.includes(wp)) ordered.push(wp);
  return ordered.map((wp) => armMatchLoadForWeakPoint(wp, angles));
}

/**
 * Сила/запас для «перетягивания»: 0..1. База — выбранная (первая) слабая точка: чем выше
 * её нагрузка, тем меньше запас; danger-точка режет запас до ≤0.3. Остальные точки техники
 * информативны и штрафуют только за danger (−0.12), т.к. их рабочие диапазоны могут не
 * пересекаться одновременно (например, pron_open 90–120° и pron_lock 130–160°).
 */
export function armMatchPower(loads: readonly ArmMatchLoad[]): number {
  if (!loads.length) return 0.5;
  const primary = loads[0];
  let p = 1 - primary.loadPct / 100;
  if (primary.level === 'danger') p = Math.min(p, 0.3);
  if (loads.slice(1).some((l) => l.level === 'danger')) p -= 0.12;
  return clampNum(p, 0.05, 0.95);
}

export type ArmMatchPhase = 'ready' | 'go' | 'attack' | 'defend' | 'middle' | 'pin_win' | 'pin_loss';

export interface ArmMatchState {
  /** Секунды с момента старта. */
  t: number;
  /** -1 (нас прижали) .. +1 (мы прижали соперника). */
  progress: number;
  phase: ArmMatchPhase;
}

export function armMatchInitialState(): ArmMatchState {
  return { t: 0, progress: 0, phase: 'ready' };
}

export function armMatchPhaseFor(progress: number, t: number, started: boolean): ArmMatchPhase {
  if (!started) return 'ready';
  if (progress >= 0.999) return 'pin_win';
  if (progress <= -0.999) return 'pin_loss';
  if (t < 1) return 'go';
  if (progress > 0.08) return 'attack';
  if (progress < -0.08) return 'defend';
  return 'middle';
}

/**
 * Один детерминированный шаг поединка: соперник тянет по синусоиде 0.5±0.22,
 * наш драйв = power; скорость = (power - opponent) * 0.55; progress в [-1, 1].
 */
export function stepArmMatch(state: ArmMatchState, dtSec: number, power: number): ArmMatchState {
  const dt = clampNum(Number.isFinite(dtSec) ? dtSec : 0, 0, 0.1);
  if (dt <= 0) return state;
  if (state.phase === 'pin_win' || state.phase === 'pin_loss') {
    return { t: state.t + dt, progress: state.progress, phase: state.phase };
  }
  const t = state.t + dt;
  const p = clampNum(power, 0, 1);
  const opponent = 0.5 + 0.22 * Math.sin(t * 1.6);
  const velocity = (p - opponent) * 0.55;
  const progress = clampNum(state.progress + velocity * dt, -1, 1);
  return { t, progress, phase: armMatchPhaseFor(progress, t, true) };
}

export interface ArmMatchPose {
  own: { forearmTargetDeg: number; twistDeg: number; wristDeg: number; tiltDeg: number };
  opp: { forearmTargetDeg: number; twistDeg: number; wristDeg: number; tiltDeg: number };
  /** Детерминированное «дрожание» борьбы (градусы), затухает к моменту фиксации. */
  wobbleDeg: number;
}

/**
 * Поза для 3D-рига (градусы):
 *  - forearmTargetDeg — угол предплечья от вертикали (+Y) вперёд (+Z), 55..112°;
 *  - twistDeg — ротация предплечья (− супинация, + пронация), (forearm − 90)°;
 *  - wristDeg — сгибание/разгибание кисти (вход кисть, °);
 *  - tiltDeg — наклон корпуса/руки по прогрессу (прижатие к подушке).
 */
export function armMatchPose(
  techniqueId: ArmWrestlingTechniqueId | string,
  anglesInput: Partial<ArmMatchAngles>,
  progress: number,
  t: number,
): ArmMatchPose {
  const a = clampArmMatchAngles(anglesInput);
  const p = clampNum(progress, -1, 1);
  // 70° от вертикали при локте 90° — предплечье идёт вверх-вперёд, кисти сходятся над столом;
  // чем больше согнут локоть, тем круче предплечье вверх (и наоборот).
  const techBias = techniqueId === 'press' ? 8 : techniqueId === 'toproll' ? -4 : 0;
  const baseTarget = clampNum(70 - (a.elbow - 90) * 0.6 + techBias, 38, 96);
  const twist = clampNum((a.forearm - 90) * 1.0, -60, 70);
  const wrist = clampNum(a.wrist, -25, 50);
  const wobbleDeg = Math.sin(t * 5.2) * 3.5 * (1 - Math.min(1, Math.abs(p)));
  return {
    own: {
      forearmTargetDeg: clampNum(baseTarget + p * 16 + wobbleDeg * 0.6, 40, 130),
      twistDeg: clampNum(twist + p * 10, -75, 80),
      wristDeg: wrist,
      tiltDeg: p * 16,
    },
    opp: {
      forearmTargetDeg: clampNum(baseTarget + 8 - p * 26 - wobbleDeg * 0.6, 35, 130),
      twistDeg: clampNum(-twist * 0.6 + p * 14, -75, 80),
      wristDeg: clampNum(10 - p * 20 + wobbleDeg * 0.4, -25, 50),
      tiltDeg: -p * 20 - wobbleDeg * 0.5,
    },
    wobbleDeg,
  };
}
