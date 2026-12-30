/**
 * disciplines.ts — профили дисциплин ТЗ 10:
 *  - ББ (SMH, пауза vs отбив, Momentum Ratio, Effective TUT, Lengthened Partials, SFR, Stimulating Reps);
 *  - ПЛ (виртуальный судья IPF/WRPF: глубина, пауза, дожим, протяжка; LVP 1ПМ дня и попытки; аудио-команды);
 *  - ТА (5 фаз, Bar Loop, Scoop, early arm bend, Catch Drop, Power W/kg, Split Jerk Dip/Press-Out).
 */
import { GRAVITY } from './anthropometry';
import type { CvAnalysisResult } from './cv-pipeline';
import type { MuscleLoadRankingRow } from './muscles';
import type { BottomToTopProfile, SimulationCurve } from './simulator';
import type { DisciplineProfile, ExerciseBiomechanicsConfig } from './types';
import {
  estimateOneRmFromVelocity,
  fitLoadVelocityRegression,
  planCompetitionAttempts,
  sfrIndex,
  stimulatingReps,
  type LvpPoint,
  type VbtRep,
} from './vbt';

// ────────────────────────────── ББ ──────────────────────────────

export interface SmhInput {
  phasePct: number;
  timestampMs?: number;
  activation: number;
  /** Нормированная длина волокна (1.0 — оптимум, >1 — растяжение). */
  normLength: number;
  momentNm: number;
  fiberLengthThreshold?: number;
}

export interface SmhResult {
  /** Индекс растянутой позиции 0..100. */
  smhIndex: number;
  stretchSec: number;
  stretchPeakMomentPct: number;
  totalDurationSec: number;
  zone: 'STRETCHED' | 'MID' | 'SHORTENED';
  stretchThresholdNorm: number;
}

/** SMH (Stretch-Mediated Hypertrophy): длительность и доля пикового момента в зоне растяжения. */
export function computeSmhIndex(samples: SmhInput[], thresholdNorm = 0.7): SmhResult {
  if (!samples.length) {
    return {
      smhIndex: 0,
      stretchSec: 0,
      stretchPeakMomentPct: 0,
      totalDurationSec: 0,
      zone: 'MID',
      stretchThresholdNorm: 1.1,
    };
  }
  // В конфиге порог 0.70 (доля от максимального растяжения): переводим в нормированную длину ≥1.18.
  const stretchThreshold = thresholdNorm > 1 ? thresholdNorm : 1 + (1 - thresholdNorm) * 0.6;
  const times = samples.map((s) => s.timestampMs ?? s.phasePct * 10); // условные мс при отсутствии PTS
  const totalMs = Math.max(1, times[times.length - 1] - times[0]);
  const peakMoment = Math.max(1, ...samples.map((s) => s.momentNm));
  let stretchMs = 0;
  let weighted = 0;
  let maxStretchMoment = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const nextT = times[Math.min(times.length - 1, i + 1)];
    const dt = i < samples.length - 1 ? Math.max(0, nextT - times[i]) : totalMs / samples.length;
    if (s.normLength >= stretchThreshold) {
      stretchMs += dt;
      weighted += s.activation * (s.momentNm / peakMoment) * dt;
      maxStretchMoment = Math.max(maxStretchMoment, s.momentNm);
    }
  }
  const stretchSec = stretchMs / 1000;
  const smhIndex = Math.max(0, Math.min(100, Math.round(weighted / 1000) * 10));
  const peakSample = samples.reduce((best, s) => (s.momentNm > best.momentNm ? s : best), samples[0]);
  const zone: SmhResult['zone'] =
    peakSample.normLength >= stretchThreshold ? 'STRETCHED' : peakSample.normLength < 0.95 ? 'SHORTENED' : 'MID';
  return {
    smhIndex:
      Math.round(((weighted / Math.max(1, totalMs)) * 100 + (maxStretchMoment / peakMoment) * 20) * 10) / 10 > 100
        ? 100
        : Math.round(((weighted / Math.max(1, totalMs)) * 100 + (maxStretchMoment / peakMoment) * 20) * 10) / 10,
    stretchSec: Math.round(stretchSec * 100) / 100,
    stretchPeakMomentPct: Math.round((maxStretchMoment / peakMoment) * 1000) / 10,
    totalDurationSec: Math.round((totalMs / 1000) * 100) / 100,
    zone,
    stretchThresholdNorm: Math.round(stretchThreshold * 100) / 100,
  };
}

export interface TurnaroundInput {
  pauseBottomMs: number;
  bounceAccelMps2: number;
  velocityAtBottomMps?: number;
  minPauseMs?: number;
  bounceThresholdMps2?: number;
  maxPauseVelocityMps?: number;
}

export interface TurnaroundResult {
  type: 'PAUSE' | 'TOUCH_AND_GO' | 'BOUNCE';
  pauseMs: number;
  bounceAccelMps2: number;
  stretchBonus: number;
  penalty: number;
  label: string;
}

/** Различение чистой паузы и упругого отбива (ТЗ 10.2 п.8). */
export function classifyTurnaround(input: TurnaroundInput): TurnaroundResult {
  const minPause = input.minPauseMs ?? 500;
  const bounceThr = input.bounceThresholdMps2 ?? 4.5;
  const maxVel = input.maxPauseVelocityMps ?? 0.03;
  const isPause =
    input.pauseBottomMs >= minPause &&
    (input.velocityAtBottomMps == null || Math.abs(input.velocityAtBottomMps) <= maxVel);
  const isBounce = input.bounceAccelMps2 > bounceThr;
  if (isPause && !isBounce) {
    return {
      type: 'PAUSE',
      pauseMs: input.pauseBottomMs,
      bounceAccelMps2: input.bounceAccelMps2,
      stretchBonus: 5,
      penalty: 0,
      label: `Чистая пауза ${Math.round(input.pauseBottomMs)} мс — гашение рефлекса растяжения`,
    };
  }
  if (isBounce) {
    return {
      type: 'BOUNCE',
      pauseMs: input.pauseBottomMs,
      bounceAccelMps2: input.bounceAccelMps2,
      stretchBonus: 0,
      penalty: -8,
      label: `Упругий отбив ${input.bounceAccelMps2.toFixed(1)} м/с² — потеря натяжения в растяжении`,
    };
  }
  return {
    type: 'TOUCH_AND_GO',
    pauseMs: input.pauseBottomMs,
    bounceAccelMps2: input.bounceAccelMps2,
    stretchBonus: 0,
    penalty: -3,
    label: 'Без паузы (touch-and-go)',
  };
}

export interface EffectiveTutInput {
  phasePct: number;
  timestampMs: number;
  activation: number;
  jointAngleDeg: number;
  /** Порог активации (по умолчанию 0.45). */
  activationThreshold?: number;
  /** Верхние 10–15° локаута, где вес держит скелет (исключаются). */
  lockoutAngleDeg?: number;
}

/** Effective TUT: время под активацией ≥0.45 с вычитанием «мёртвых зон» локаута (ТЗ 10.2 п.10). */
export function computeEffectiveTut(
  samples: EffectiveTutInput[],
  activationThreshold = 0.45,
): {
  effectiveTutSec: number;
  totalSec: number;
  deadZoneSec: number;
} {
  if (samples.length < 2) return { effectiveTutSec: 0, totalSec: 0, deadZoneSec: 0 };
  const sorted = [...samples].sort((a, b) => a.timestampMs - b.timestampMs);
  let effectiveMs = 0;
  let deadMs = 0;
  for (let i = 1; i < sorted.length; i++) {
    const dt = Math.max(0, sorted[i].timestampMs - sorted[i - 1].timestampMs);
    const s = sorted[i - 1];
    const lockout = s.lockoutAngleDeg ?? 165;
    const inLockout = s.jointAngleDeg >= lockout;
    if (inLockout) deadMs += dt;
    else if (s.activation >= activationThreshold) effectiveMs += dt;
  }
  return {
    effectiveTutSec: Math.round((effectiveMs / 1000) * 100) / 100,
    totalSec: Math.round(((sorted[sorted.length - 1].timestampMs - sorted[0].timestampMs) / 1000) * 100) / 100,
    deadZoneSec: Math.round((deadMs / 1000) * 100) / 100,
  };
}

/** Оценка режима Lengthened Partials: поощряет глубокое растяжение в нижней 1/3–1/2 и паузу. */
export function evaluateLengthenedPartials(input: {
  bottomThirdActivation: number;
  bottomStretchNorm: number;
  pauseMs: number;
  bounceAccelMps2: number;
  tempoContinuous: boolean;
}): { eligible: boolean; bonus: number; missingLockoutPenalty: number; note: string } {
  const deep = input.bottomStretchNorm >= 1.15;
  const strong = input.bottomThirdActivation >= 0.45;
  const noBounce = input.bounceAccelMps2 <= 4.5;
  const eligible = deep && strong;
  const bonus = eligible ? (input.pauseMs >= 500 ? 8 : 4) + (input.tempoContinuous ? 3 : 0) - (!noBounce ? 6 : 0) : 0;
  return {
    eligible,
    bonus: Math.max(0, bonus),
    missingLockoutPenalty: eligible ? 0 : -10,
    note: eligible
      ? 'Lengthened Partials: верхний локаут не штрафуется, оценивается глубина растяжения и непрерывность натяжения'
      : 'Недостаточная глубина растяжения для режима Lengthened Partials',
  };
}

// ────────────────────────────── ПЛ ──────────────────────────────

export type PlLift = 'squat' | 'bench' | 'deadlift';

export interface PlFrameSample {
  tMs: number;
  phasePct?: number;
  /** Вертикальная позиция грифа, см (вверх — больше). */
  barYCm?: number;
  barVyMps?: number;
  kneeDeg?: number;
  hipDeg?: number;
  /** Вертикальные координаты таза и верха колена, см (y вверх). */
  hipYCm?: number;
  kneeYCm?: number;
  heelLiftCm?: number;
  gluteLiftCm?: number;
  elbowDeg?: number;
  /** Признак «протяжки» (hitching) на кадре (опционально из CV). */
  hitching?: boolean;
}

export interface PlViolation {
  code:
    | 'NO_DEPTH'
    | 'DOUBLE_MOVEMENT'
    | 'NO_PAUSE'
    | 'CHEST_BOUNCE'
    | 'GLUTE_LIFT'
    | 'HEEL_LIFT'
    | 'DOWNWARD_MOTION'
    | 'NO_LOCKOUT'
    | 'HITCHING'
    | 'INSUFFICIENT_SIGNAL';
  label: string;
  timeMs: number;
}

export interface PlJudgeResult {
  verdict: 'GOOD_LIFT' | 'NO_LIFT';
  lights: [boolean, boolean, boolean];
  passed: boolean;
  violations: PlViolation[];
  depthCm?: number;
  pauseMs?: number;
  lift: PlLift;
  commandTimeline: Array<{ command: string; atMs: number }>;
}

/** Уровень «удовлетворённости» результата: 3 белых огня = зачёт. */
export function judgePowerliftingLift(input: {
  lift: PlLift;
  samples: PlFrameSample[];
  federation?: 'IPF' | 'WRPF' | 'FPR';
  minBenchPauseMs?: number;
  requireParallelDepth?: boolean;
}): PlJudgeResult {
  const lift = input.lift;
  const samples = [...input.samples].sort((a, b) => a.tMs - b.tMs);
  const violations: PlViolation[] = [];
  if (samples.length < 2) {
    return {
      verdict: 'NO_LIFT',
      lights: [false, false, false],
      passed: false,
      violations: [{ code: 'INSUFFICIENT_SIGNAL', label: 'Недостаточно кадров для судейства', timeMs: 0 }],
      lift,
      commandTimeline: [],
    };
  }
  const minPause = input.minBenchPauseMs ?? 500;
  let depthOk = true;
  let techOk = true;
  let completionOk = true;

  const bars = samples.map((s) => s.barYCm).filter((v): v is number => typeof v === 'number');
  const minBar = bars.length ? Math.min(...bars) : 0;
  const maxBar = bars.length ? Math.max(...bars) : 0;
  const barRange = Math.max(0, maxBar - minBar);

  if (lift === 'squat') {
    // Глубина: тазобедренная складка ниже верхней точки колена.
    const depthSamples = samples.filter((s) => typeof s.hipYCm === 'number' && typeof s.kneeYCm === 'number');
    let depthCm = 0;
    if (depthSamples.length) {
      depthCm = Math.max(...depthSamples.map((s) => (s.kneeYCm as number) - (s.hipYCm as number)));
      if (depthCm < 0 && input.requireParallelDepth !== false) {
        depthOk = false;
        const t = depthSamples.reduce(
          (min, s) =>
            (s.kneeYCm as number) - (s.hipYCm as number) < min.d
              ? { d: (s.kneeYCm as number) - (s.hipYCm as number), t: s.tMs }
              : min,
          {
            d: Infinity,
            t: depthSamples[0].tMs,
          },
        ).t;
        violations.push({ code: 'NO_DEPTH', label: 'Глубина ниже параллели не достигнута', timeMs: t });
      }
    } else {
      // Фолбэк по углам: параллель — сгибание колена ≤ ~100° и ТБС не выше колена.
      const deepest = samples.reduce((best, s) => ((s.kneeDeg ?? 180) < (best.kneeDeg ?? 180) ? s : best), samples[0]);
      const knee = deepest.kneeDeg ?? 180;
      const hip = deepest.hipDeg ?? 180;
      if (knee > 105 || hip > 115) {
        depthOk = false;
        violations.push({
          code: 'NO_DEPTH',
          label: 'Глубина ниже параллели не достигнута (по углам)',
          timeMs: deepest.tMs,
        });
      }
    }
    // Двойное движение на вставании: после начала подъёма гриф опускается более 2 см и снова идёт вверх.
    const barSamples = samples.filter((s) => typeof s.barYCm === 'number');
    if (barSamples.length) {
      const bottomIdx = barSamples.findIndex((s) => s.barYCm === minBar);
      for (let i = bottomIdx + 1; i < barSamples.length - 1; i++) {
        const cur = barSamples[i].barYCm as number;
        const next = barSamples[i + 1].barYCm as number;
        if (next < cur - 2 && barSamples.slice(i + 1).some((k) => (k.barYCm ?? 0) > cur + 1)) {
          completionOk = false;
          violations.push({
            code: 'DOUBLE_MOVEMENT',
            label: 'Двойное движение на вставании',
            timeMs: barSamples[i].tMs,
          });
          break;
        }
      }
    }
    // Отрыв пяток от пола (техническое нарушение в приседе ПЛ).
    const heelLift = Math.max(0, ...samples.map((s) => s.heelLiftCm ?? 0));
    if (heelLift > 2) {
      techOk = false;
      violations.push({
        code: 'HEEL_LIFT',
        label: `Отрыв пяток от пола ${heelLift.toFixed(1)} см`,
        timeMs: samples.find((s) => (s.heelLiftCm ?? 0) > 2)?.tMs ?? 0,
      });
    }
  } else if (lift === 'bench') {
    // Пауза на груди: устойчивое удержание грифа в нижней точке, |vy| ≤ 0.02 м/с, ≥ 500 мс.
    const stableBottom = samples.filter(
      (s) =>
        typeof s.barYCm === 'number' &&
        s.barYCm <= minBar + Math.max(1.5, barRange * 0.04) &&
        Math.abs(s.barVyMps ?? 0) <= 0.02,
    );
    const pauseMs = stableBottom.length >= 2 ? stableBottom[stableBottom.length - 1].tMs - stableBottom[0].tMs : 0;
    const maxPauseVel = Math.max(0, ...stableBottom.map((s) => Math.abs(s.barVyMps ?? 0)));
    if (pauseMs < minPause || (stableBottom.length > 0 && maxPauseVel > 0.02)) {
      depthOk = false;
      violations.push({
        code: 'NO_PAUSE',
        label: `Нет чёткой паузы на груди (${Math.round(pauseMs)} мс, скорость ${maxPauseVel.toFixed(2)} м/с)`,
        timeMs: stableBottom[0]?.tMs ?? samples[0].tMs,
      });
    }
    const gluteLift = Math.max(0, ...samples.map((s) => s.gluteLiftCm ?? 0));
    if (gluteLift > 2) {
      techOk = false;
      violations.push({
        code: 'GLUTE_LIFT',
        label: `Отрыв таза от скамьи ${gluteLift.toFixed(1)} см`,
        timeMs: samples.find((s) => (s.gluteLiftCm ?? 0) > 2)?.tMs ?? 0,
      });
    }
    const heelLift = Math.max(0, ...samples.map((s) => s.heelLiftCm ?? 0));
    if (heelLift > 2) {
      techOk = false;
      violations.push({
        code: 'HEEL_LIFT',
        label: `Отрыв пяток от пола ${heelLift.toFixed(1)} см`,
        timeMs: samples.find((s) => (s.heelLiftCm ?? 0) > 2)?.tMs ?? 0,
      });
    }
    // Обратный ход грифа вниз при дожиме.
    const barSamples = samples.filter((s) => typeof s.barYCm === 'number');
    const bottomIdx = barSamples.findIndex((s) => s.barYCm === minBar);
    for (let i = Math.max(1, bottomIdx + 2); i < barSamples.length; i++) {
      const drop = (barSamples[i - 1].barYCm as number) - (barSamples[i].barYCm as number);
      if (drop > 1.5) {
        completionOk = false;
        violations.push({
          code: 'DOWNWARD_MOTION',
          label: 'Обратный ход грифа вниз во время дожима',
          timeMs: barSamples[i].tMs,
        });
        break;
      }
    }
    // Полный локаут локтей в конце.
    const lastElbow = samples[samples.length - 1].elbowDeg;
    if (typeof lastElbow === 'number' && lastElbow < 170) {
      completionOk = false;
      violations.push({
        code: 'NO_LOCKOUT',
        label: `Нет полного локаута локтей (${Math.round(lastElbow)}°)`,
        timeMs: samples[samples.length - 1].tMs,
      });
    }
    return finalizePlJudge(lift, samples, violations, { depthOk, techOk, completionOk, pauseMs });
  } else {
    // Становая: протяжка/подбив (hitching): замирания/реверсы вверх после прохождения колена.
    let stalls = 0;
    let lastUpIdx = -1;
    let flagged = false;
    const barSamples = samples.filter((s) => typeof s.barYCm === 'number');
    if (barSamples.length) {
      for (let i = 1; i < barSamples.length; i++) {
        const dy = (barSamples[i].barYCm as number) - (barSamples[i - 1].barYCm as number);
        const pastKnee = barSamples[i - 1].kneeDeg != null && barSamples[i - 1].kneeDeg! > 140;
        if (pastKnee && Math.abs(dy) < 0.3 && (barSamples[i].barVyMps ?? 0) <= 0.05) {
          stalls++;
        }
        if (pastKnee && dy > 0.1) lastUpIdx = i;
        if (
          pastKnee &&
          dy < -0.5 &&
          barSamples.slice(i + 1).some((k) => (k.barYCm ?? 0) > (barSamples[i].barYCm ?? 0))
        ) {
          completionOk = false;
          if (!flagged) {
            flagged = true;
            violations.push({
              code: 'DOWNWARD_MOTION',
              label: 'Просадка грифа вниз до фиксации',
              timeMs: barSamples[i].tMs,
            });
          }
        }
      }
      if (stalls >= 2 || samples.some((s) => s.hitching)) {
        techOk = false;
        const hitSample =
          samples.find((s) => s.hitching) ??
          barSamples[Math.min(barSamples.length - 1, Math.floor(barSamples.length * 0.7))];
        violations.push({
          code: 'HITCHING',
          label: 'Протяжка/подбив штанги по бёдрам (hitching/ramping)',
          timeMs: hitSample.tMs,
        });
      }
      void lastUpIdx;
    }
    const lastKnee = samples[samples.length - 1].kneeDeg;
    const lastHip = samples[samples.length - 1].hipDeg;
    if ((typeof lastKnee === 'number' && lastKnee < 165) || (typeof lastHip === 'number' && lastHip < 160)) {
      completionOk = false;
      violations.push({
        code: 'NO_LOCKOUT',
        label: 'Не полное распрямление коленей/ТБС в финале',
        timeMs: samples[samples.length - 1].tMs,
      });
    }
  }

  return finalizePlJudge(lift, samples, violations, { depthOk, techOk, completionOk });
}

function finalizePlJudge(
  lift: PlLift,
  samples: PlFrameSample[],
  violations: PlViolation[],
  flags: { depthOk: boolean; techOk: boolean; completionOk: boolean; pauseMs?: number },
): PlJudgeResult {
  const primary = lift === 'bench' ? flags.depthOk : flags.depthOk;
  // Три огня: глубина/пауза, техника (таз/пятки/hitching), завершение (локаут/двойное движение).
  const lights: [boolean, boolean, boolean] = [primary, flags.techOk, flags.completionOk];
  const passed = lights.every(Boolean);
  return {
    verdict: passed ? 'GOOD_LIFT' : 'NO_LIFT',
    lights,
    passed,
    violations,
    lift,
    pauseMs: flags.pauseMs,
    depthCm: undefined,
    commandTimeline: generateRefereeCommands(samples, lift),
  };
}

/** Офлайн-аудио-симулятор судейских команд ПЛ (ТЗ 10.3 п.18): Squat/Rack, Start/Press/Rack, Start/Down. */
export function generateRefereeCommands(
  samples: PlFrameSample[],
  lift: PlLift,
): Array<{ command: string; atMs: number }> {
  if (!samples.length) return [];
  const sorted = [...samples].sort((a, b) => a.tMs - b.tMs);
  const cmds: Array<{ command: string; atMs: number }> = [];
  const start = sorted[0].tMs;
  const bottomIdx = sorted.reduce(
    (best, s, i) => ((s.barYCm ?? Infinity) < (sorted[best].barYCm ?? Infinity) ? i : best),
    0,
  );
  const bottomMs = sorted[bottomIdx].tMs;
  const endMs = sorted[sorted.length - 1].tMs;
  const firstMove = sorted.find((s) => Math.abs(s.barVyMps ?? 0) > 0.03)?.tMs ?? start;
  if (lift === 'squat') {
    cmds.push({ command: 'Squat', atMs: firstMove });
    cmds.push({ command: 'Rack', atMs: endMs });
  } else if (lift === 'bench') {
    cmds.push({ command: 'Start', atMs: firstMove });
    cmds.push({ command: 'Press', atMs: bottomMs + 500 });
    cmds.push({ command: 'Rack', atMs: endMs });
  } else {
    cmds.push({ command: 'Start', atMs: firstMove });
    cmds.push({ command: 'Down', atMs: endMs });
  }
  return cmds;
}

// ────────────────────────────── ТА ──────────────────────────────

export type WlLift = 'snatch' | 'clean' | 'split_jerk' | 'push_press' | 'snatch_pull' | 'clean_pull';

export interface WlSample {
  tMs: number;
  /** Координаты грифа, см (x вперёд от середины стопы, y вверх от пола). */
  xCm: number;
  yCm: number;
  elbowDeg?: number;
  kneeDeg?: number;
  hipDeg?: number;
  shoulderDeg?: number;
  torsoLeanDeg?: number;
  /** Смещение стопы/разножки, см (опционально). */
  leftFootXCm?: number;
  rightFootXCm?: number;
  dipDepthCm?: number;
  frontFootRatio?: number;
}

export type WlPhaseName = 'FIRST_PULL' | 'KNEE_PASS' | 'SECOND_PULL' | 'TURNOVER' | 'FIXATION';

export interface WlCurvePoint {
  tMs: number;
  phasePct: number;
  xCm: number;
  yCm: number;
  vyMps: number;
  powerW: number;
  phaseName: WlPhaseName;
}

export interface WlPhaseSegmentation {
  phases: Array<{
    name: WlPhaseName;
    startMs: number;
    endMs: number;
  }>;
  peakVelocityMs: number;
  peakVelocityMps: number;
  peakHeightCm: number;
  peakHeightPctBodyHeight: number;
  catchMs: number;
  catchDropCm: number;
  turnoverMs: number;
  barLoopCm: number;
  /** Индекс кадра максимального вылета вперёд (для 2D-стрелки Bar Loop на видео). */
  barLoopFrameIdx?: number;
  firstPullOnSelfCm: number;
  /** Двойное сгибание колен (Scoop / transition) перед подрывом. */
  scoopDetected?: boolean;
  scoopKneeRebendDeg?: number;
  /** Опережающий подъём таза в 1-й тяге (Stripper Pull), градусы нарастания наклона корпуса. */
  stripperPullDeg?: number;
  stripperPullViolation?: boolean;
  earlyArmBendDeg: number;
  earlyArmBendViolation: boolean;
  pressOutDeg: number;
  pressOutViolation: boolean;
  footShiftCm: number;
}

export interface WlAnalysis extends WlPhaseSegmentation {
  lift: WlLift;
  power: {
    peakPowerW: number;
    peakRelativePowerWkg: number;
    firstPullPeakPowerW: number;
    secondPullPeakPowerW: number;
    secondPullPeakPowerWkg: number;
  };
  /** Фазы по фазам 0..100 для синхронизации. */
  phaseBoundariesPct: number[];
  /** 5-фазная S-кривая траектории и мощности (для графика и оверлея). */
  sCurvePoints?: WlCurvePoint[];
  violations: Array<{
    code: 'EARLY_ARM_BEND' | 'BAR_LOOP' | 'CATCH_DROP' | 'PRESS_OUT' | 'ASYMMETRIC_CATCH' | 'STRIPPER_PULL';
    label: string;
    labelEn?: string;
    timeMs: number;
  }>;
  splitJerk?: {
    dipDepthCm: number;
    dipToDriveMs: number;
    torsoVerticalityDeg: number;
    frontFootBalancePct: number;
  };
}

/** Фазовый анализ ТА (ТЗ 10.4): 5 фаз, Bar Loop, Scoop, Early Arm Bend, Catch Drop, Power, Press-Out. */
export function analyzeWeightliftingLift(input: {
  lift: WlLift;
  samples: WlSample[];
  loadKg: number;
  bodyWeightKg: number;
  heightCm: number;
  maxBarLoopCm?: number;
  maxCatchDropCm?: number;
  earlyArmBendMaxDeg?: number;
}): WlAnalysis {
  const samples = [...input.samples].sort((a, b) => a.tMs - b.tMs);
  const n = samples.length;
  if (n < 2) {
    return {
      lift: input.lift,
      phases: [],
      peakVelocityMs: 0,
      peakVelocityMps: 0,
      peakHeightCm: 0,
      peakHeightPctBodyHeight: 0,
      catchMs: 0,
      catchDropCm: 0,
      turnoverMs: 0,
      barLoopCm: 0,
      barLoopFrameIdx: 0,
      firstPullOnSelfCm: 0,
      scoopDetected: false,
      scoopKneeRebendDeg: 0,
      stripperPullDeg: 0,
      stripperPullViolation: false,
      earlyArmBendDeg: 0,
      earlyArmBendViolation: false,
      pressOutDeg: 0,
      pressOutViolation: false,
      footShiftCm: 0,
      power: {
        peakPowerW: 0,
        peakRelativePowerWkg: 0,
        firstPullPeakPowerW: 0,
        secondPullPeakPowerW: 0,
        secondPullPeakPowerWkg: 0,
      },
      phaseBoundariesPct: [],
      sCurvePoints: [],
      violations: [],
    };
  }
  const t0 = samples[0].tMs;
  const tEnd = samples[n - 1].tMs;
  const dtSec = (i: number) => {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    return Math.max(1e-4, (samples[i1].tMs - samples[i0].tMs) / 1000);
  };
  const vy: number[] = [];
  const ay: number[] = [];
  const vx: number[] = [];
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = dtSec(i);
    vy.push((samples[i1].yCm - samples[i0].yCm) / 100 / dt);
    vx.push((samples[i1].xCm - samples[i0].xCm) / 100 / dt);
  }
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = Math.max(1e-4, (samples[i1].tMs - samples[i0].tMs) / 1000);
    ay.push((vy[i1] - vy[i0]) / dt);
  }
  let peakVelIdx = 0;
  for (let i = 1; i < n; i++) if (vy[i] > vy[peakVelIdx]) peakVelIdx = i;
  const peakVelocityMs = samples[peakVelIdx].tMs;
  const peakVelocityMps = Math.max(0, vy[peakVelIdx]);
  const peakIdx = samples.reduce((best, s, i) => (s.yCm >= samples[best].yCm ? i : best), 0);
  const peakHeightCm = samples[peakIdx].yCm;
  // Catch: первое после пика высоты затухание |vy| < 0.05 м/с на 3 кадра подряд (или конец записи).
  let catchIdx = n - 1;
  for (let i = peakIdx; i < n - 2; i++) {
    if (Math.abs(vy[i]) < 0.05 && Math.abs(vy[i + 1]) < 0.05 && Math.abs(vy[i + 2]) < 0.05) {
      catchIdx = i;
      break;
    }
  }
  const catchMs = samples[catchIdx].tMs;
  const catchDropCm = Math.max(0, peakHeightCm - samples[catchIdx].yCm);
  const turnoverMs = Math.max(0, catchMs - peakVelocityMs);
  // Пересечение колена: y ≈ 45% роста (или 50 см для 1.78м).
  const kneeHeightCm = input.heightCm * 0.285;
  let kneeIdx = samples.findIndex((s) => s.yCm >= kneeHeightCm);
  if (kneeIdx < 0) kneeIdx = Math.max(1, Math.floor(n * 0.35));
  // Bar Loop: максимальный вылет вперёд (x) после контакта (между kneeIdx и catchIdx) относительно старта.
  let barLoopCm = 0;
  let barLoopFrameIdx = kneeIdx;
  const startX = samples[0].xCm;
  const contactIdx = Math.max(kneeIdx, peakVelIdx);
  for (let i = contactIdx; i <= Math.min(n - 1, catchIdx); i++) {
    const loop = samples[i].xCm - startX;
    if (loop > barLoopCm) {
      barLoopCm = loop;
      barLoopFrameIdx = i;
    }
  }
  // Scoop (двойное сгибание колена при подведении под гриф перед подрывом).
  let maxKneeBeforePeak = 0;
  let scoopKneeRebendDeg = 0;
  for (let i = 0; i <= peakVelIdx; i++) {
    const k = samples[i].kneeDeg;
    if (typeof k !== 'number' || !Number.isFinite(k)) continue;
    if (k > maxKneeBeforePeak) maxKneeBeforePeak = k;
    else if (i >= kneeIdx) scoopKneeRebendDeg = Math.max(scoopKneeRebendDeg, maxKneeBeforePeak - k);
  }
  const scoopDetected = scoopKneeRebendDeg >= 5;
  // Stripper Pull: нарастание наклона корпуса вперёд > 10° в первой тяге (таз поднимается быстрее плеч).
  const startTorso = samples[0].torsoLeanDeg;
  let stripperPullDeg = 0;
  if (typeof startTorso === 'number' && Number.isFinite(startTorso)) {
    for (let i = 1; i <= kneeIdx; i++) {
      const tl = samples[i].torsoLeanDeg;
      if (typeof tl === 'number' && Number.isFinite(tl)) {
        stripperPullDeg = Math.max(stripperPullDeg, tl - startTorso);
      }
    }
  }
  const stripperPullViolation = stripperPullDeg > 10;
  // First pull on self: смещение грифа на себя (назад) к моменту прохождения колен.
  const firstPullOnSelfCm = samples[0].xCm - samples[kneeIdx].xCm;
  // Early arm bend: минимальный угол локтя до пика скорости.
  let earlyArmBendDeg = 0;
  for (let i = 0; i <= peakVelIdx; i++) {
    if (typeof samples[i].elbowDeg === 'number')
      earlyArmBendDeg = Math.max(earlyArmBendDeg, 180 - (samples[i].elbowDeg as number));
  }
  const maxEarly = input.earlyArmBendMaxDeg ?? 15;
  const earlyArmBendViolation = earlyArmBendDeg > maxEarly;
  // Press-out (IWF): после приёма локоть продолжает разгибаться >10°, пока гриф уже зафиксирован.
  let pressOutDeg = 0;
  const postCatch = samples.slice(catchIdx);
  if (postCatch.length >= 2) {
    const elbows = postCatch.map((s) => s.elbowDeg).filter((v): v is number => typeof v === 'number');
    if (elbows.length >= 2) pressOutDeg = Math.max(0, elbows[elbows.length - 1] - elbows[0]);
  }
  const pressOutViolation = pressOutDeg > 10;
  // Смещение стоп (разножка).
  let footShiftCm = 0;
  for (const s of samples) {
    if (typeof s.leftFootXCm === 'number' || typeof s.rightFootXCm === 'number') {
      footShiftCm = Math.max(footShiftCm, Math.abs((s.rightFootXCm ?? 0) - (s.leftFootXCm ?? 0)) / 2);
    }
  }
  // Мощность: P = m*(g+a)*v.
  let peakPower = 0;
  let firstPullPower = 0;
  let secondPullPower = 0;
  const m = Math.max(0, input.loadKg);
  for (let i = 0; i < n; i++) {
    const p = m * (GRAVITY + ay[i]) * vy[i];
    if (p > peakPower) peakPower = p;
    const beforeContact = samples[i].yCm < Math.max(kneeHeightCm, samples[contactIdx]?.yCm ?? kneeHeightCm);
    if (beforeContact) firstPullPower = Math.max(firstPullPower, p);
    else if (samples[i].tMs <= peakVelocityMs) secondPullPower = Math.max(secondPullPower, p);
  }
  const bw = Math.max(1, input.bodyWeightKg);
  const boundaryMs = [t0, samples[kneeIdx].tMs, peakVelocityMs, catchMs, tEnd];
  const names: WlPhaseSegmentation['phases'][number]['name'][] = [
    'FIRST_PULL',
    'KNEE_PASS',
    'SECOND_PULL',
    'TURNOVER',
    'FIXATION',
  ];
  const phases = names.map((name, i) => ({ name, startMs: boundaryMs[i], endMs: boundaryMs[Math.min(4, i + 1)] }));
  const span = Math.max(1, tEnd - t0);
  const phaseBoundariesPct = boundaryMs.map((ms) => Math.round(((ms - t0) / span) * 1000) / 10);

  const violations: WlAnalysis['violations'] = [];
  const maxLoop = input.maxBarLoopCm ?? 6;
  const maxDrop = input.maxCatchDropCm ?? 12;
  if (earlyArmBendViolation) {
    violations.push({
      code: 'EARLY_ARM_BEND',
      label: `Раннее сгибание рук ${Math.round(earlyArmBendDeg)}° (>${maxEarly}°)`,
      labelEn: `Early arm bend ${Math.round(earlyArmBendDeg)}° (>${maxEarly}°)`,
      timeMs: peakVelocityMs,
    });
  }
  if (stripperPullViolation) {
    violations.push({
      code: 'STRIPPER_PULL',
      label: `Опережающий подъём таза Stripper Pull (+${round1(stripperPullDeg)}° наклона)`,
      labelEn: `Stripper pull: hips rose early (+${round1(stripperPullDeg)}° torso lean)`,
      timeMs: samples[kneeIdx].tMs,
    });
  }
  if (barLoopCm > maxLoop) {
    violations.push({
      code: 'BAR_LOOP',
      label: `Петля грифа вперёд ${barLoopCm.toFixed(1)} см (>${maxLoop} см)`,
      labelEn: `Bar loop forward ${barLoopCm.toFixed(1)} cm (>${maxLoop} cm)`,
      timeMs: samples[barLoopFrameIdx]?.tMs ?? samples[contactIdx].tMs,
    });
  }
  if (catchDropCm > maxDrop) {
    violations.push({
      code: 'CATCH_DROP',
      label: `Провал штанги Catch Drop ${catchDropCm.toFixed(1)} см (>${maxDrop} см)`,
      labelEn: `Catch drop ${catchDropCm.toFixed(1)} cm (>${maxDrop} cm)`,
      timeMs: catchMs,
    });
  }
  if (pressOutViolation) {
    violations.push({
      code: 'PRESS_OUT',
      label: `Дожим локтей Press-Out ${Math.round(pressOutDeg)}°`,
      labelEn: `Elbow press-out ${Math.round(pressOutDeg)}°`,
      timeMs: catchMs,
    });
  }
  if (
    samples.some(
      (s) =>
        typeof s.leftFootXCm === 'number' &&
        typeof s.rightFootXCm === 'number' &&
        Math.abs((s.leftFootXCm as number) - (s.rightFootXCm as number)) > 70,
    )
  ) {
    violations.push({
      code: 'ASYMMETRIC_CATCH',
      label: 'Асимметричная разножка (>70 см между стопами)',
      labelEn: 'Asymmetric split catch (>70 cm stance)',
      timeMs: catchMs,
    });
  }

  const phaseForMs = (ms: number): WlPhaseName => {
    if (ms <= samples[kneeIdx].tMs) return 'FIRST_PULL';
    if (ms <= peakVelocityMs) return 'SECOND_PULL';
    if (ms <= catchMs) return 'TURNOVER';
    return 'FIXATION';
  };
  const sCurvePoints: WlCurvePoint[] = samples.map((s, i) => ({
    tMs: s.tMs,
    phasePct: Math.round(((s.tMs - t0) / span) * 1000) / 10,
    xCm: round1(s.xCm),
    yCm: round1(s.yCm),
    vyMps: round2(vy[i]),
    powerW: Math.round(m * (GRAVITY + ay[i]) * vy[i]),
    phaseName: i === kneeIdx ? 'KNEE_PASS' : phaseForMs(s.tMs),
  }));

  let splitJerk: WlAnalysis['splitJerk'];
  if (input.lift === 'split_jerk') {
    let dipDepthCm = 0;
    let dipIdx = 0;
    let foundDip = false;
    for (let i = 1; i < n; i++) {
      if (samples[i].dipDepthCm != null && (samples[i].dipDepthCm as number) > dipDepthCm) {
        dipDepthCm = samples[i].dipDepthCm as number;
        dipIdx = i;
        foundDip = true;
      } else if (!foundDip && samples[i].yCm < samples[dipIdx].yCm) {
        dipIdx = i;
        dipDepthCm = Math.max(0, samples[0].yCm - samples[i].yCm);
      }
    }
    const driveStart = samples.findIndex((s, i) => i > dipIdx && vy[i] > 0.2);
    const dipToDriveMs = driveStart >= 0 ? Math.max(0, samples[driveStart].tMs - samples[dipIdx].tMs) : 0;
    const torsoV = Math.max(0, ...samples.map((s) => Math.abs(s.torsoLeanDeg ?? 0)));
    const front = samples[catchIdx]?.frontFootRatio;
    splitJerk = {
      dipDepthCm: Math.round(dipDepthCm * 10) / 10,
      dipToDriveMs,
      torsoVerticalityDeg: Math.round(torsoV * 10) / 10,
      frontFootBalancePct: front != null ? Math.round(front * 1000) / 10 : 60,
    };
  }

  return {
    lift: input.lift,
    phases,
    peakVelocityMs,
    peakVelocityMps: round2(peakVelocityMps),
    peakHeightCm: round1(peakHeightCm),
    peakHeightPctBodyHeight: Math.round((peakHeightCm / Math.max(1, input.heightCm)) * 1000) / 10,
    catchMs,
    catchDropCm: round1(catchDropCm),
    turnoverMs,
    barLoopCm: round1(barLoopCm),
    barLoopFrameIdx,
    firstPullOnSelfCm: round1(firstPullOnSelfCm),
    scoopDetected,
    scoopKneeRebendDeg: round1(scoopKneeRebendDeg),
    stripperPullDeg: round1(stripperPullDeg),
    stripperPullViolation,
    earlyArmBendDeg: Math.round(earlyArmBendDeg * 10) / 10,
    earlyArmBendViolation,
    pressOutDeg: Math.round(pressOutDeg * 10) / 10,
    pressOutViolation,
    footShiftCm: round1(footShiftCm),
    power: {
      peakPowerW: Math.round(peakPower),
      peakRelativePowerWkg: round2(peakPower / bw),
      firstPullPeakPowerW: Math.round(firstPullPower),
      secondPullPeakPowerW: Math.round(secondPullPower),
      secondPullPeakPowerWkg: round2(secondPullPower / bw),
    },
    phaseBoundariesPct,
    sCurvePoints,
    violations,
    splitJerk,
  };
}

// ── Единые UI-ready отчёты дисциплин (ББ / ПЛ / ТА; Wave 2) ────────────────

export interface BbResistanceCurvePoint {
  phasePct: number;
  romPct: number;
  resistancePct: number;
  lengthNorm: number;
  activationPct: number;
  inStretchZone: boolean;
}

export interface BbSessionReport {
  targetBundleId: string;
  smh: SmhResult;
  stretchZonePhaseRange: [number, number];
  resistanceVsLengthCurve: BbResistanceCurvePoint[];
  turnaround: TurnaroundResult;
  momentumRatioPct: number;
  momentumWarning: boolean;
  effectiveTutSec: number;
  deadZoneSec: number;
  totalDurationSec: number;
  sfr: number;
  stimulatingRepsCount: number;
  lengthenedPartials: ReturnType<typeof evaluateLengthenedPartials> & { enabled: boolean };
  rankedMuscles: MuscleLoadRankingRow[];
  bottomToTop: BottomToTopProfile | null;
  summaryRu: string;
  summaryEn: string;
}

export interface BbSessionReportInput {
  curve?: SimulationCurve | null;
  cvResult?: CvAnalysisResult | null;
  targetBundleId?: string;
  loadKg?: number;
  bodyWeightKg?: number;
  lengthenedPartials?: boolean;
  minPauseMs?: number;
  bounceThresholdMps2?: number;
}

/**
 * Единый отчёт бодибилдинга (ТЗ §10.2): SMH + двойная кривая «сопротивление vs длина волокна»,
 * пауза vs отбив, Momentum Ratio %, Effective TUT, SFR, Stimulating Reps, Lengthened Partials
 * и таблица ранжирования пучков Σ = 100% («Больше → Меньше»).
 */
export function computeBbSessionReport(input: BbSessionReportInput): BbSessionReport {
  const curve = input.curve ?? null;
  const cv = input.cvResult ?? null;
  const rankedMuscles = curve?.bottomToTopProfile?.rankedMuscles ?? [];
  const defaultTarget =
    input.targetBundleId ??
    rankedMuscles[0]?.bundleId ??
    curve?.peakActivation?.bundleId ??
    (cv?.frames[0] ? Object.keys(cv.frames[0].activations)[0] : undefined) ??
    'vastus_lateralis';

  const smhSamples: SmhInput[] = [];
  const tutSamples: EffectiveTutInput[] = [];
  let maxMoment = 1;
  let maxPeakL4 = 1;
  const rawCurvePts: Array<{ phasePct: number; momentNm: number; lengthNorm: number; activation: number }> = [];

  if (curve && curve.frames.length > 0) {
    for (const f of curve.frames) {
      const b = f.activations.bundles[defaultTarget] ?? f.activations.ordered[0];
      const act = b?.activation ?? 0;
      const normLen = b?.normLength ?? 1;
      const mom = b?.contributionNm ?? Math.max(f.dynamics.joints.KNEE.momentNm, f.dynamics.joints.HIP.momentNm);
      maxMoment = Math.max(maxMoment, mom);
      maxPeakL4 = Math.max(maxPeakL4, f.dynamics.l4l5.compressionN + f.dynamics.l4l5.shearN);
      smhSamples.push({
        phasePct: f.phasePct,
        timestampMs: Math.round(f.tSec * 1000),
        activation: act,
        normLength: normLen,
        momentNm: mom,
      });
      tutSamples.push({
        phasePct: f.phasePct,
        timestampMs: Math.round(f.tSec * 1000),
        activation: act,
        jointAngleDeg: b?.primaryAngleDeg ?? f.pose.angles.kneeDeg,
      });
      rawCurvePts.push({ phasePct: f.phasePct, momentNm: mom, lengthNorm: normLen, activation: act });
    }
  } else if (cv && cv.frames.length > 0) {
    for (const f of cv.frames) {
      const act = f.activations[defaultTarget] ?? Math.max(0, ...Object.values(f.activations));
      const normLen = f.bundleNormLengths?.[defaultTarget] ?? 1 + (1 - Math.abs(f.phasePct - 50) / 50) * 0.25;
      const mom = Math.max(f.dynamics.joints.KNEE.momentNm, f.dynamics.joints.HIP.momentNm, f.dynamics.l4l5.momentNm);
      maxMoment = Math.max(maxMoment, mom);
      maxPeakL4 = Math.max(maxPeakL4, f.dynamics.l4l5.compressionN + f.dynamics.l4l5.shearN);
      smhSamples.push({
        phasePct: f.phasePct,
        timestampMs: f.tMs,
        activation: act,
        normLength: normLen,
        momentNm: mom,
      });
      tutSamples.push({
        phasePct: f.phasePct,
        timestampMs: f.tMs,
        activation: act,
        jointAngleDeg: f.angles.KNEE ?? f.angles.ELBOW ?? 110,
      });
      rawCurvePts.push({ phasePct: f.phasePct, momentNm: mom, lengthNorm: normLen, activation: act });
    }
  }

  const smh = computeSmhIndex(smhSamples, 0.7);
  const tut = computeEffectiveTut(tutSamples, 0.45);
  const stretchMin = smh.stretchThresholdNorm;

  let stretchLo = 50;
  let stretchHi = 50;
  let foundStretch = false;
  const resistanceVsLengthCurve: BbResistanceCurvePoint[] = rawCurvePts.map((pt) => {
    const inStretch = pt.lengthNorm >= stretchMin;
    if (inStretch) {
      if (!foundStretch) {
        stretchLo = pt.phasePct;
        stretchHi = pt.phasePct;
        foundStretch = true;
      } else {
        stretchLo = Math.min(stretchLo, pt.phasePct);
        stretchHi = Math.max(stretchHi, pt.phasePct);
      }
    }
    return {
      phasePct: round1(pt.phasePct),
      romPct: round1(Math.abs(pt.phasePct - 50) * 2),
      resistancePct: round1((pt.momentNm / Math.max(1e-6, maxMoment)) * 100),
      lengthNorm: round2(pt.lengthNorm),
      activationPct: round1(pt.activation * 100),
      inStretchZone: inStretch,
    };
  });
  const stretchZonePhaseRange: [number, number] = foundStretch ? [round1(stretchLo), round1(stretchHi)] : [35, 65];

  const firstRep = cv?.vbt.reps[0];
  let bounceAccel = 1.2;
  let pauseBottomMs = firstRep ? firstRep.pauseBottomMs : 550;
  if (cv && cv.frames.length > 2) {
    const bottomFrames = cv.frames.filter((f) => f.phasePct >= 40 && f.phasePct <= 60);
    if (bottomFrames.length) bounceAccel = Math.max(...bottomFrames.map((f) => Math.abs(f.barAyMps2)));
  } else if (curve && curve.frames.length > 2) {
    const bottomFrames = curve.frames.filter((f) => f.phasePct >= 42 && f.phasePct <= 58);
    if (bottomFrames.length) bounceAccel = Math.max(...bottomFrames.map((f) => Math.abs(f.bar.ay)));
  }
  const turnaround = classifyTurnaround({
    pauseBottomMs,
    bounceAccelMps2: round1(bounceAccel),
    minPauseMs: input.minPauseMs ?? 500,
    bounceThresholdMps2: input.bounceThresholdMps2 ?? 4.5,
  });

  const momWarn = firstRep
    ? momentumWarningFromVbt(firstRep, 20)
    : {
        ratioPct: round1(Math.min(100, Math.max(0, (bounceAccel / 12) * 25))),
        warning: bounceAccel > 6,
      };
  const peakTargetAct = rawCurvePts.length ? Math.max(...rawCurvePts.map((p) => p.activation)) : 0;
  const sfr = sfrIndex(peakTargetAct * 100, maxPeakL4);
  const stimCount = cv && cv.vbt.reps.length ? stimulatingReps(cv.vbt.reps, 20) : peakTargetAct >= 0.7 ? 1 : 0;

  const bottomPts = rawCurvePts.filter((p) => p.phasePct >= 35 && p.phasePct <= 65);
  const bottomAct = bottomPts.length ? Math.max(...bottomPts.map((p) => p.activation)) : peakTargetAct;
  const bottomStretch = bottomPts.length ? Math.max(...bottomPts.map((p) => p.lengthNorm)) : 1.0;
  const lpEval = evaluateLengthenedPartials({
    bottomThirdActivation: bottomAct,
    bottomStretchNorm: bottomStretch,
    pauseMs: pauseBottomMs,
    bounceAccelMps2: bounceAccel,
    tempoContinuous: turnaround.type !== 'BOUNCE',
  });

  const summaryRu = `ББ-профиль: SMH ${smh.smhIndex}/100 (${smh.stretchSec} с в растяжении), Effective TUT ${tut.effectiveTutSec} с, SFR ${sfr}, инерция ${momWarn.ratioPct}%.`;
  const summaryEn = `BB profile: SMH ${smh.smhIndex}/100 (${smh.stretchSec} s stretched), Effective TUT ${tut.effectiveTutSec} s, SFR ${sfr}, momentum ${momWarn.ratioPct}%.`;

  return {
    targetBundleId: defaultTarget,
    smh,
    stretchZonePhaseRange,
    resistanceVsLengthCurve,
    turnaround,
    momentumRatioPct: momWarn.ratioPct,
    momentumWarning: momWarn.warning,
    effectiveTutSec: tut.effectiveTutSec,
    deadZoneSec: tut.deadZoneSec,
    totalDurationSec: tut.totalSec,
    sfr,
    stimulatingRepsCount: stimCount,
    lengthenedPartials: { ...lpEval, enabled: input.lengthenedPartials === true },
    rankedMuscles,
    bottomToTop: curve?.bottomToTopProfile ?? null,
    summaryRu,
    summaryEn,
  };
}

export interface PlAccessoryRecommendation {
  slug: string;
  titleRu: string;
  titleEn: string;
  reasonRu: string;
  reasonEn: string;
}

export interface PlJudgeLightsReport {
  lift: PlLift;
  verdict: 'GOOD_LIFT' | 'NO_LIFT';
  lights: [boolean, boolean, boolean];
  lightDetails: Array<{ position: 'LEFT' | 'CENTER' | 'RIGHT'; white: boolean; labelRu: string; labelEn: string }>;
  violations: Array<PlViolation & { labelEn: string }>;
  depthCm?: number;
  pauseMs?: number;
  stickingPoint: {
    detected: boolean;
    phasePct: number;
    frameIndex: number;
    barHeightCm: number;
    minVelocityMps: number;
    timeMs: number;
    zone: 'BOTTOM' | 'MID' | 'LOCKOUT';
    labelRu: string;
    labelEn: string;
  } | null;
  accessoryRecommendations: PlAccessoryRecommendation[];
  lvp: {
    points: LvpPoint[];
    regression: ReturnType<typeof fitLoadVelocityRegression>;
    oneRmDayKg: number;
    method: 'LVP' | 'VELOCITY_SINGLE' | 'NONE';
    attempts: ReturnType<typeof planCompetitionAttempts>;
  };
  commandTimeline: Array<{ command: string; atMs: number }>;
  summaryRu: string;
  summaryEn: string;
}

const PL_VIOLATION_EN: Record<PlViolation['code'], string> = {
  NO_DEPTH: 'Depth below parallel not reached',
  DOUBLE_MOVEMENT: 'Double movement during ascent',
  NO_PAUSE: 'Insufficient pause on chest',
  CHEST_BOUNCE: 'Bar bounced off chest',
  GLUTE_LIFT: 'Glutes lifted off bench',
  HEEL_LIFT: 'Heels lifted off floor',
  DOWNWARD_MOTION: 'Downward bar motion during press/pull',
  NO_LOCKOUT: 'Incomplete lockout at finish',
  HITCHING: 'Hitching / ramping along thighs',
  INSUFFICIENT_SIGNAL: 'Insufficient frames for judging',
};

function plLiftFromSlugOrDefault(slug?: string, explicit?: PlLift): PlLift {
  if (explicit) return explicit;
  const s = String(slug ?? '').toLowerCase();
  if (/bench|board/.test(s)) return 'bench';
  if (/deadlift|rdl|sumo|block_pull/.test(s)) return 'deadlift';
  return 'squat';
}

function plAccessoriesFor(
  lift: PlLift,
  zone: 'BOTTOM' | 'MID' | 'LOCKOUT',
  violations: ReadonlyArray<PlViolation>,
): PlAccessoryRecommendation[] {
  const recs: PlAccessoryRecommendation[] = [];
  if (lift === 'squat') {
    if (zone === 'BOTTOM' || violations.some((v) => v.code === 'NO_DEPTH')) {
      recs.push({
        slug: 'paused_back_squat',
        titleRu: 'Присед с паузой внизу',
        titleEn: 'Paused back squat',
        reasonRu: 'Усиливает старт из ямы и контроль глубины ниже параллели',
        reasonEn: 'Builds strength out of the hole and depth consistency',
      });
    }
    recs.push({
      slug: 'front_squat',
      titleRu: 'Фронтальный присед',
      titleEn: 'Front squat',
      reasonRu: 'Укрепляет квадрицепс и вертикальность корпуса в мёртвой точке',
      reasonEn: 'Reinforces quads and upright torso through the sticking zone',
    });
  } else if (lift === 'bench') {
    if (zone === 'BOTTOM' || violations.some((v) => v.code === 'NO_PAUSE')) {
      recs.push({
        slug: 'competition_bench_press',
        titleRu: 'Соревновательный жим с паузой',
        titleEn: 'Competition paused bench press',
        reasonRu: 'Отрабатывает срыв с груди после чёткой паузы 0.5–1 с',
        reasonEn: 'Builds explosive drive off the chest after a clean pause',
      });
    }
    if (zone === 'LOCKOUT' || zone === 'MID' || violations.some((v) => v.code === 'NO_LOCKOUT')) {
      recs.push({
        slug: 'board_press',
        titleRu: 'Жим с бруска (Board Press)',
        titleEn: 'Board press',
        reasonRu: 'Перегружает верхнюю половину амплитуды и локаут',
        reasonEn: 'Overloads mid-range and lockout strength',
      });
      recs.push({
        slug: 'triceps_pushdown_cable',
        titleRu: 'Разгибания на трицепс в блоке',
        titleEn: 'Cable triceps pushdown',
        reasonRu: 'Изолированно усиливает дожим локтей в верхней точке',
        reasonEn: 'Targets triceps lockout strength',
      });
    }
  } else {
    if (zone === 'BOTTOM') {
      recs.push({
        slug: 'deficit_deadlift',
        titleRu: 'Становая тяга из ямы (дефицит)',
        titleEn: 'Deficit deadlift',
        reasonRu: 'Усиливает стартовый срыв штанги с помоста',
        reasonEn: 'Strengthens initial pull off the floor',
      });
    } else {
      recs.push({
        slug: 'block_pull_deadlift',
        titleRu: 'Становая тяга с плинтов',
        titleEn: 'Block pull deadlift',
        reasonRu: 'Укрепляет дотяжку и локаут выше колен без протяжки',
        reasonEn: 'Builds lockout strength above the knee without hitching',
      });
    }
    recs.push({
      slug: 'romanian_deadlift',
      titleRu: 'Румынская тяга',
      titleEn: 'Romanian deadlift',
      reasonRu: 'Укрепляет заднюю цепь и стабильность поясницы',
      reasonEn: 'Builds posterior chain rigidity through the hinge',
    });
  }
  return recs.slice(0, 3);
}

/**
 * UI-ready судейский отчёт ПЛ (IPF/WRPF, ТЗ §10.3):
 * 3 белых/красных огня, точные таймкоды нарушений, Sticking Point с кликабельными
 * подсобными упражнениями каталога, LVP-регрессия «1ПМ дня» и план 3 соревновательных попыток.
 */
export function evaluatePlJudgeLights(input: {
  lift?: PlLift;
  exerciseSlug?: string;
  samples?: PlFrameSample[];
  cvResult?: CvAnalysisResult | null;
  curve?: SimulationCurve | null;
  federation?: 'IPF' | 'WRPF' | 'FPR';
  minBenchPauseMs?: number;
  requireParallelDepth?: boolean;
  lvpPoints?: LvpPoint[];
  loadKg?: number;
  bodyWeightKg?: number;
  mcvMps?: number;
}): PlJudgeLightsReport {
  const lift = plLiftFromSlugOrDefault(input.exerciseSlug, input.lift);
  let samples: PlFrameSample[] = Array.isArray(input.samples) ? input.samples : [];
  if (!samples.length && input.cvResult?.frames.length) {
    samples = input.cvResult.frames.map((f) => ({
      tMs: f.tMs,
      phasePct: f.phasePct,
      barYCm: f.barYCm,
      barVyMps: f.barVyMps,
      kneeDeg: f.angles.KNEE,
      hipDeg: f.angles.HIP,
      elbowDeg: f.angles.ELBOW,
      heelLiftCm: f.heelLiftCm,
    }));
  } else if (!samples.length && input.curve?.frames.length) {
    samples = input.curve.frames.map((f) => ({
      tMs: Math.round(f.tSec * 1000),
      phasePct: f.phasePct,
      barYCm: f.bar.heightCm,
      barVyMps: f.bar.vy,
      kneeDeg: f.pose.angles.kneeDeg,
      hipDeg: f.pose.angles.hipDeg,
      elbowDeg: f.pose.angles.elbowDeg,
      hipYCm: f.pose.points.hip.y * 100,
      kneeYCm: f.pose.points.knee.y * 100,
      heelLiftCm: 0,
    }));
  }

  const judged = judgePowerliftingLift({
    lift,
    samples,
    federation: input.federation ?? 'IPF',
    minBenchPauseMs: input.minBenchPauseMs ?? 500,
    requireParallelDepth: input.requireParallelDepth,
  });

  // Поиск мёртвой точки (Sticking Point): минимум скорости на концентрике после разворота.
  let stickingPoint: PlJudgeLightsReport['stickingPoint'] = null;
  if (samples.length >= 4) {
    let bottomIdx = 0;
    for (let i = 1; i < samples.length; i++) {
      if ((samples[i].barYCm ?? Infinity) < (samples[bottomIdx].barYCm ?? Infinity)) bottomIdx = i;
    }
    const concStart = lift === 'deadlift' ? 1 : Math.min(samples.length - 2, bottomIdx + 1);
    const concEnd = Math.max(concStart, samples.length - 2);
    let bestIdx = -1;
    let minPosVy = Infinity;
    for (let i = concStart; i <= concEnd; i++) {
      const vy = samples[i].barVyMps ?? 0;
      if (vy > 0.01 && vy < minPosVy) {
        minPosVy = vy;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      const sp = samples[bestIdx];
      const ph = sp.phasePct ?? Math.round((bestIdx / Math.max(1, samples.length - 1)) * 100);
      const zone: 'BOTTOM' | 'MID' | 'LOCKOUT' = ph < 65 ? 'BOTTOM' : ph < 85 ? 'MID' : 'LOCKOUT';
      stickingPoint = {
        detected: true,
        phasePct: round1(ph),
        frameIndex: bestIdx,
        barHeightCm: round1(sp.barYCm ?? 0),
        minVelocityMps: round2(minPosVy),
        timeMs: Math.round(sp.tMs),
        zone,
        labelRu:
          zone === 'BOTTOM'
            ? 'Мёртвая точка на старте из ямы'
            : zone === 'MID'
              ? 'Мёртвая точка в середине подъёма'
              : 'Мёртвая точка на дожиме/локауте',
        labelEn:
          zone === 'BOTTOM'
            ? 'Sticking point out of the bottom'
            : zone === 'MID'
              ? 'Sticking point in mid-range'
              : 'Sticking point near lockout',
      };
    }
  }

  const lvpPts = Array.isArray(input.lvpPoints) ? input.lvpPoints : [];
  const regression = fitLoadVelocityRegression(lvpPts);
  const loadKg = input.loadKg ?? input.curve?.frames[0]?.bar.massKg ?? 100;
  const mcvMps = input.mcvMps ?? (input.cvResult?.vbt.meanConcentricVelocityMps || 0.45);
  const est = estimateOneRmFromVelocity(
    loadKg,
    mcvMps,
    lift === 'bench' ? 0.17 : 0.25,
    lvpPts.length >= 2 ? { points: lvpPts, bodyWeightKg: input.bodyWeightKg } : undefined,
  );
  const attempts = planCompetitionAttempts(est.oneRmKg);

  const lightLabels: Array<{ position: 'LEFT' | 'CENTER' | 'RIGHT'; labelRu: string; labelEn: string }> = [
    {
      position: 'LEFT',
      labelRu: lift === 'bench' ? 'Пауза на груди' : lift === 'squat' ? 'Глубина ниже параллели' : 'Старт и отрыв',
      labelEn: lift === 'bench' ? 'Chest pause' : lift === 'squat' ? 'Parallel depth' : 'Floor drive',
    },
    {
      position: 'CENTER',
      labelRu: lift === 'deadlift' ? 'Чистота без протяжки' : 'Положение стоп / таза',
      labelEn: lift === 'deadlift' ? 'No hitching/ramping' : 'Foot / glute stability',
    },
    {
      position: 'RIGHT',
      labelRu: 'Фиксация и локаут',
      labelEn: 'Lockout & completion',
    },
  ];
  const lightDetails = lightLabels.map((meta, i) => ({
    ...meta,
    white: judged.lights[i],
  }));

  const violations = judged.violations.map((v) => ({
    ...v,
    labelEn: PL_VIOLATION_EN[v.code] ?? v.label,
  }));
  const whiteCount = judged.lights.filter(Boolean).length;
  const zone = stickingPoint?.zone ?? 'BOTTOM';
  const accessoryRecommendations = plAccessoriesFor(lift, zone, judged.violations);

  return {
    lift,
    verdict: judged.verdict,
    lights: judged.lights,
    lightDetails,
    violations,
    depthCm: judged.depthCm,
    pauseMs: judged.pauseMs,
    stickingPoint,
    accessoryRecommendations,
    lvp: {
      points: lvpPts,
      regression,
      oneRmDayKg: est.oneRmKg,
      method: est.method,
      attempts,
    },
    commandTimeline: judged.commandTimeline,
    summaryRu: `${judged.verdict === 'GOOD_LIFT' ? 'ЗАЧЁТ' : 'НЕ ЗАЧЁТ'} (${whiteCount}/3 белых огня) · 1ПМ дня ~${est.oneRmKg} кг (${attempts.attemptsKg.join(' / ')} кг).`,
    summaryEn: `${judged.verdict === 'GOOD_LIFT' ? 'GOOD LIFT' : 'NO LIFT'} (${whiteCount}/3 white lights) · e1RM ~${est.oneRmKg} kg (${attempts.attemptsKg.join(' / ')} kg).`,
  };
}

/** Обёртка: запускает 5-фазный ТА-анализ напрямую из `CvAnalysisResult`. */
export function analyzeWeightliftingFromCv(
  cvResult: CvAnalysisResult,
  opts: { lift?: WlLift; loadKg: number; bodyWeightKg: number; heightCm: number },
): WlAnalysis {
  const samples: WlSample[] = cvResult.frames.map((f) => ({
    tMs: f.tMs,
    xCm: f.barXCm,
    yCm: f.barYCm,
    elbowDeg: f.angles.ELBOW,
    kneeDeg: f.angles.KNEE,
    hipDeg: f.angles.HIP,
    shoulderDeg: f.angles.SHOULDER,
    torsoLeanDeg: f.trunkFromVerticalDeg,
  }));
  return analyzeWeightliftingLift({
    lift: opts.lift ?? 'snatch',
    samples,
    loadKg: opts.loadKg,
    bodyWeightKg: opts.bodyWeightKg,
    heightCm: opts.heightCm,
  });
}

/** Сводка дисциплины для UI/отчёта. */
export function disciplineLabel(d: DisciplineProfile): string {
  return d === 'BODYBUILDING'
    ? 'Бодибилдинг (ББ)'
    : d === 'POWERLIFTING'
      ? 'Пауэрлифтинг (ПЛ)'
      : 'Тяжёлая атлетика (ТА)';
}

export function disciplineColor(d: DisciplineProfile): string {
  return d === 'BODYBUILDING' ? '#22c55e' : d === 'POWERLIFTING' ? '#38bdf8' : '#f59e0b';
}

// ── MuscleView 4-критериальный 5-звёздочный рейтинг упражнения (все 844 упражнения) ──

export type ExerciseRatingCriterionKey = 'stability' | 'overload' | 'activeRom' | 'resistanceMatch';

export interface ExerciseRatingCriterion {
  key: ExerciseRatingCriterionKey;
  score: number;
  labelRu: string;
  labelEn: string;
  rationaleRu: string;
  rationaleEn: string;
}

export interface ExerciseBiomechRating {
  stability: number;
  overload: number;
  activeRom: number;
  resistanceMatch: number;
  /** Итоговая оценка 1.0–5.0. */
  overall: number;
  /** Округление до 0.5 звезды (1.0..5.0) для UI-звёзд. */
  stars: number;
  grade: 'S' | 'A' | 'B' | 'C';
  criteria: ExerciseRatingCriterion[];
  summaryRu: string;
  summaryEn: string;
}

function clampRating(v: number): number {
  return round1(Math.max(1, Math.min(5, v)));
}

/**
 * Детерминированный 4-критериальный рейтинг упражнения (MuscleView-стандарт, 1.0–5.0 ★):
 * оценивает `stability`, `overload`, `activeRom`, `resistanceMatch` и итоговый балл `overall`
 * для любого из 844 упражнений каталога (как нативных, так и синтезированных адаптером).
 */
export function rateExerciseBiomechanics(config: ExerciseBiomechanicsConfig): ExerciseBiomechRating {
  const slug = (config.slug || '').toLowerCase();
  const name = `${config.name_ru || ''} ${config.name_en || ''}`.toLowerCase();
  const pattern = config.kinematic_model?.pattern ?? 'squat';
  const loadType = config.load_source?.type ?? 'FREE_WEIGHT';

  const isMachine =
    loadType === 'LEVER_MACHINE' ||
    /(machine|smith|hack|pendulum|leg_press|pec_deck|chest_supported|preacher|seated_calf|lever|тренаж)/.test(
      `${slug} ${name}`,
    );
  const isCable =
    loadType === 'CABLE_PULLEY' || /(cable|pulley|crossover|lat_pulldown|pushdown|блок|кроссовер)/.test(slug);
  const isDumbbell = /(dumbbell|db_|гантел)/.test(`${slug} ${name}`);
  const isBodyweight = /(pullup|chinup|dip|pushup|plank|bodyweight|подтяг|отжим|турник|брусь)/.test(`${slug} ${name}`);
  const isBarbell = loadType === 'FREE_WEIGHT' && !isDumbbell && !isBodyweight && !isMachine && !isCable;
  const isSupported =
    isMachine ||
    /(bench|seated|incline|decline|preacher|chest_supported|lying|prone|supine|сидя|лёжа|скамь)/.test(
      `${slug} ${name}`,
    );
  const isUnilateral =
    config.kinematic_model?.bilateral === false ||
    pattern === 'lunge' ||
    /(single|unilateral|bulgarian|split|one_arm|one_leg|step_up|выпад|одной|болгар)/.test(`${slug} ${name}`);
  const isBallistic =
    pattern === 'olympic' || /(snatch|clean|jerk|swing|jump|plyo|рывок|толчок)/.test(`${slug} ${name}`);

  // 1. Stability (внешняя опора и контроль траектории, 1.0–5.0).
  let stability = 3.6;
  if (isMachine) stability = 4.8;
  else if (isCable && isSupported) stability = 4.6;
  else if (isCable) stability = 4.2;
  else if (isSupported && !isUnilateral) stability = 4.3;
  else if (isBarbell && !isBallistic) stability = 3.7;
  else if (isDumbbell) stability = 3.5;
  else if (isBodyweight) stability = 3.6;
  if (isUnilateral) stability -= 0.55;
  if (isBallistic) stability -= 0.65;
  if (config.plane_support === 'SAGITTAL' || config.plane_support === 'FRONTAL') stability += 0.1;
  stability = clampRating(stability);

  // 2. Overload (потенциал прогрессии нагрузки и микрошага, 1.0–5.0).
  let overload = 3.8;
  if (isBarbell) overload = 4.8;
  else if (isMachine) overload = 4.6;
  else if (isCable) overload = 4.3;
  else if (isDumbbell) overload = 4.0;
  else if (isBodyweight) overload = 3.3;
  if (pattern === 'squat' || pattern === 'hinge' || pattern === 'press' || pattern === 'pull') overload += 0.15;
  if (pattern === 'isolation' || pattern === 'curl') overload -= 0.2;
  if (isBallistic) overload -= 0.15;
  overload = clampRating(overload);

  // 3. Active ROM (активная амплитуда и стимул в растянутой позиции по jointCurves, 1.0–5.0).
  const curves = config.kinematic_model?.jointCurves ?? [];
  let maxExcursion = 0;
  let totalExcursion = 0;
  for (const c of curves) {
    if (!c) continue;
    const exc = Math.abs((c.startDeg ?? 0) - (c.bottomDeg ?? 0));
    if (exc > maxExcursion) maxExcursion = exc;
    totalExcursion += exc;
  }
  const curveBonus = curves.length > 0 ? Math.min(1.4, maxExcursion / 75 + totalExcursion / 320) : 0.7;
  const stretchBonus =
    (config.bb_profile?.smh_fiber_length_threshold ?? 0.7) >= 0.72 ||
    config.bb_profile?.supports_lengthened_partials ||
    /(rdl|romanian|incline|overhead|fly|pullover|preacher|bulgarian|deep|deficit|stretch|присед|румын|наклон)/.test(
      slug,
    )
      ? 0.45
      : 0.15;
  const activeRom = clampRating(2.9 + curveBonus + stretchBonus);

  // 4. Resistance Match (совпадение профиля сопротивления с кривой силы целевых мышц, 1.0–5.0).
  let resistanceMatch = 3.7;
  if (isCable) resistanceMatch = 4.7;
  else if (isMachine) resistanceMatch = 4.5;
  else if (pattern === 'hinge' || pattern === 'press') resistanceMatch = 4.1;
  else if (pattern === 'squat' || pattern === 'lunge') resistanceMatch = 4.0;
  else if (pattern === 'pull') resistanceMatch = 4.2;
  else if ((pattern === 'isolation' || pattern === 'curl') && isDumbbell) resistanceMatch = 3.4;
  else if (isBallistic) resistanceMatch = 3.6;
  if (config.muscle_bundles?.some((m) => (m.pcsa_weight ?? 0) >= 0.45)) resistanceMatch += 0.15;
  resistanceMatch = clampRating(resistanceMatch);

  const overall = clampRating((stability + overload + activeRom + resistanceMatch) / 4);
  const stars = Math.round(overall * 2) / 2;
  const grade: ExerciseBiomechRating['grade'] =
    overall >= 4.4 ? 'S' : overall >= 3.8 ? 'A' : overall >= 3.1 ? 'B' : 'C';

  const criteria: ExerciseRatingCriterion[] = [
    {
      key: 'stability',
      score: stability,
      labelRu: 'Стабильность',
      labelEn: 'Stability',
      rationaleRu: isMachine
        ? 'Фиксированная опора тренажёра снимает лимит стабилизаторов и позволяет приложить максимум усилия.'
        : isUnilateral
          ? 'Унилатеральная стойка повышает требования к балансу и стабилизации таза.'
          : 'Свободный вектор нагрузки требует активного контроля корпуса и траектории.',
      rationaleEn: isMachine
        ? 'External machine support removes stability bottlenecks for high target-muscle output.'
        : isUnilateral
          ? 'Unilateral stance raises balance and pelvic stabilization demands.'
          : 'Free-path loading demands active trunk bracing and trajectory control.',
    },
    {
      key: 'overload',
      score: overload,
      labelRu: 'Потенциал прогрессии',
      labelEn: 'Overload Potential',
      rationaleRu: isBarbell
        ? 'Штанга обеспечивает точную микропрогрессию и высокий потолок внешнего отягощения.'
        : isMachine || isCable
          ? 'Блочная/рычажная система позволяет точно дозировать вес без потери техники.'
          : 'Ограничивается шагом гантелей или массой тела; требует прогрессии объёма/темпа.',
      rationaleEn: isBarbell
        ? 'Barbell loading supports fine micro-loading and a high absolute ceiling.'
        : isMachine || isCable
          ? 'Stack/lever loading allows clean incremental progression with minimal setup fatigue.'
          : 'Bounded by dumbbell steps or bodyweight; progress via tempo, ROM, or added load.',
    },
    {
      key: 'activeRom',
      score: activeRom,
      labelRu: 'Активная амплитуда (ROM)',
      labelEn: 'Active ROM',
      rationaleRu: `Суммарная угловая экскурсия суставов ~${Math.round(maxExcursion)}° обеспечивает ${activeRom >= 4.2 ? 'глубокий стимул в растянутой позиции (SMH)' : 'контролируемую рабочую амплитуду'}.`,
      rationaleEn: `Peak joint excursion ~${Math.round(maxExcursion)}° delivers ${activeRom >= 4.2 ? 'strong lengthened-position stimulus (SMH)' : 'controlled working range of motion'}.`,
    },
    {
      key: 'resistanceMatch',
      score: resistanceMatch,
      labelRu: 'Профиль сопротивления',
      labelEn: 'Resistance Match',
      rationaleRu: isCable
        ? 'Тросовый вектор держит ровное натяжение по всей дуге без «мёртвых зон» вверху.'
        : isMachine
          ? 'Эксцентрик/рычаг тренажёра согласует момент с силовой кривой целевой мышцы.'
          : 'Гравитационный вектор нагружает преимущественно нижнюю/среднюю часть амплитуды.',
      rationaleEn: isCable
        ? 'Cable line of pull maintains consistent tension across the full arc without lockout dead zones.'
        : isMachine
          ? 'Cam/lever geometry matches external torque to the target muscle strength curve.'
          : 'Gravity-aligned moment arm peaks in the stretched/mid portion of the lift.',
    },
  ];

  const titleRu = config.name_ru || config.slug;
  const titleEn = config.name_en || config.slug;
  return {
    stability,
    overload,
    activeRom,
    resistanceMatch,
    overall,
    stars,
    grade,
    criteria,
    summaryRu: `${titleRu}: рейтинг ${overall}/5.0 (${grade}) — стабильность ${stability}, прогрессия ${overload}, ROM ${activeRom}, профиль ${resistanceMatch}.`,
    summaryEn: `${titleEn}: rated ${overall}/5.0 (${grade}) — stability ${stability}, overload ${overload}, ROM ${activeRom}, resistance match ${resistanceMatch}.`,
  };
}

// ── ББ: индекс Momentum Ratio для VBT-повтора (обёртка) ──
export function momentumWarningFromVbt(rep: VbtRep, thresholdPct = 20): { ratioPct: number; warning: boolean } {
  // Доля инерции оценивается по разнице пиковой и средней скорости в концентрике.
  const ratio =
    rep.pcvMps > 0 && rep.mcvMps > 0 ? Math.max(0, Math.min(100, ((rep.pcvMps - rep.mcvMps) / rep.pcvMps) * 100)) : 0;
  return { ratioPct: Math.round(ratio * 10) / 10, warning: ratio > thresholdPct };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
