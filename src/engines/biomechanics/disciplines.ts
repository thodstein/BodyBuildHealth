/**
 * disciplines.ts — профили дисциплин ТЗ 10:
 *  - ББ (SMH, пауза vs отбив, Momentum Ratio, Effective TUT, Lengthened Partials, SFR, Stimulating Reps);
 *  - ПЛ (виртуальный судья IPF/WRPF: глубина, пауза, дожим, протяжка; LVP 1ПМ дня и попытки; аудио-команды);
 *  - ТА (5 фаз, Bar Loop, Scoop, early arm bend, Catch Drop, Power W/kg, Split Jerk Dip/Press-Out).
 */
import { GRAVITY } from './anthropometry';
import type { DisciplineProfile } from './types';
import type { VbtRep } from './vbt';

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

export interface WlPhaseSegmentation {
  phases: Array<{
    name: 'FIRST_PULL' | 'KNEE_PASS' | 'SECOND_PULL' | 'TURNOVER' | 'FIXATION';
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
  firstPullOnSelfCm: number;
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
  violations: Array<{
    code: 'EARLY_ARM_BEND' | 'BAR_LOOP' | 'CATCH_DROP' | 'PRESS_OUT' | 'ASYMMETRIC_CATCH';
    label: string;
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
      firstPullOnSelfCm: 0,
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
  const startX = samples[0].xCm;
  const contactIdx = Math.max(kneeIdx, peakVelIdx);
  for (let i = contactIdx; i <= Math.min(n - 1, catchIdx); i++) {
    barLoopCm = Math.max(barLoopCm, samples[i].xCm - startX);
  }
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
      timeMs: peakVelocityMs,
    });
  }
  if (barLoopCm > maxLoop) {
    violations.push({
      code: 'BAR_LOOP',
      label: `Петля грифа вперёд ${barLoopCm.toFixed(1)} см (>${maxLoop} см)`,
      timeMs: samples[contactIdx].tMs,
    });
  }
  if (catchDropCm > maxDrop) {
    violations.push({
      code: 'CATCH_DROP',
      label: `Провал штанги Catch Drop ${catchDropCm.toFixed(1)} см (>${maxDrop} см)`,
      timeMs: catchMs,
    });
  }
  if (pressOutViolation) {
    violations.push({
      code: 'PRESS_OUT',
      label: `Дожим локтей Press-Out ${Math.round(pressOutDeg)}°`,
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
      timeMs: catchMs,
    });
  }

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
    firstPullOnSelfCm: round1(firstPullOnSelfCm),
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
    violations,
    splitJerk,
  };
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
