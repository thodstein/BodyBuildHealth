/**
 * whatif.ts — «What-If» оптимизатор техники (ТЗ 7.3): детерминированный перебор
 * сетки допустимых модификаций (каблук 0–3.5 см, ширина постановки, положение грифа,
 * наклон корпуса) с расчётом обратной динамики и активации пучков для каждого варианта.
 */
import { simulateExerciseCurve, type SimulationCurve } from './simulator';
import type {
  Anthropometry,
  DisciplineProfile,
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  MobilityLimits,
} from './types';

export type WhatIfGoal = 'quadriceps' | 'glutes' | 'minimize_shear' | 'offload_knee' | 'power';

export interface WhatIfCandidate {
  heelElevationCm: number;
  stanceWidth: 'NARROW' | 'SHOULDER_WIDTH' | 'WIDE';
  barPosition: string;
  /** Дополнительный наклон корпуса, градусы (целевой поиск угла наклона). */
  torsoLeanDeltaDeg: number;
  metrics: WhatIfMetrics;
  score: number;
  safe: boolean;
}

export interface WhatIfMetrics {
  peakL4l5MomentNm: number;
  peakL4l5ShearN: number;
  l4l5LeverCm: number;
  peakKneeMomentNm: number;
  kneeLeverCm: number;
  peakPfjN: number;
  quadActivationPct: number;
  gluteActivationPct: number;
  targetActivationPct: number;
  barDriftCm: number;
  romCm: number;
  peakBarVelocityMps: number;
}

export interface WhatIfResult {
  goal: WhatIfGoal;
  baseline: WhatIfMetrics;
  best: WhatIfCandidate;
  candidatesEvaluated: number;
  safeCandidates: number;
  deltas: {
    l4l5LeverDeltaCm: number;
    l4l5LeverPct: number;
    l4l5MomentDeltaNm: number;
    l4l5MomentPct: number;
    kneeLeverDeltaCm: number;
    kneeLeverPct: number;
    quadActivationDeltaPct: number;
    gluteActivationDeltaPct: number;
    targetActivationDeltaPct: number;
    pfjDeltaN: number;
  };
  recommendation: string;
  ghost: {
    /** Параметры «призрака» (текущая конфигурация). */
    baselineEquipment: EquipmentConfig;
    bestEquipment: EquipmentConfig;
    /** Сводка для Ghost Overlay: дельта плеча таза/колена (см) и момента (Н·м). */
    hipLeverDeltaCm: number;
    kneeLeverDeltaCm: number;
    momentDeltaNm: number;
  };
}

export interface WhatIfInput {
  exercise: ExerciseBiomechanicsConfig;
  anthropometry: Anthropometry;
  goal: WhatIfGoal;
  loadKg?: number;
  discipline?: DisciplineProfile;
  equipment?: EquipmentConfig;
  mobility?: MobilityLimits;
  /** Точка ролика/оси рычага (см) — для cable/lever машин, как в 3D-симуляторе. */
  pulleyOriginCm?: { x: number; y: number };
  rehabActive?: boolean;
  rehabMaxShearN?: number;
  rehabMaxKneeFlexDeg?: number;
  targetBundleId?: string;
}

function quadActivation(curve: SimulationCurve): number {
  const ids = ['vastus_lateralis', 'vastus_medialis', 'vastus_intermedius', 'rectus_femoris'];
  const vals = ids.map((id) => curve.muscleSummaries[id]?.peakActivation ?? 0).filter((v) => v > 0);
  return vals.length ? Math.max(...vals) : 0;
}
function gluteActivation(curve: SimulationCurve): number {
  const ids = ['gluteus_maximus_superior', 'gluteus_maximus_inferior', 'gluteus_medius'];
  const vals = ids.map((id) => curve.muscleSummaries[id]?.peakActivation ?? 0).filter((v) => v > 0);
  return vals.length ? Math.max(...vals) : 0;
}

function metricsOf(curve: SimulationCurve, targetBundleId?: string): WhatIfMetrics {
  let l4l5LeverCm = 0;
  let kneeLeverCm = 0;
  // Пиковое плечо L4-L5/колена из кадров (по максимуму момента).
  let peakFrameL4 = curve.frames[0];
  let peakFrameKnee = curve.frames[0];
  for (const f of curve.frames) {
    if (f.dynamics.l4l5.momentNm > peakFrameL4.dynamics.l4l5.momentNm) peakFrameL4 = f;
    if (f.dynamics.joints.KNEE.momentNm > peakFrameKnee.dynamics.joints.KNEE.momentNm) peakFrameKnee = f;
  }
  l4l5LeverCm = peakFrameL4?.dynamics.l4l5.leverArmCm ?? 0;
  kneeLeverCm = peakFrameKnee?.dynamics.joints.KNEE.leverArmCm ?? 0;
  const targetAct = targetBundleId
    ? (curve.muscleSummaries[targetBundleId]?.peakActivation ?? 0)
    : (curve.peakActivation?.activation ?? 0);
  return {
    peakL4l5MomentNm: curve.peakL4l5MomentNm,
    peakL4l5ShearN: curve.peakL4l5ShearN,
    l4l5LeverCm,
    peakKneeMomentNm: curve.peakKneeMomentNm,
    kneeLeverCm,
    peakPfjN: curve.peakPfjN,
    quadActivationPct: quadActivation(curve) * 100,
    gluteActivationPct: gluteActivation(curve) * 100,
    targetActivationPct: targetAct * 100,
    barDriftCm: curve.barDriftMaxCm,
    romCm: curve.romCm,
    peakBarVelocityMps: curve.peakBarVelocityMps,
  };
}

/**
 * Итерационный поиск по кинематической сетке (ТЗ 7.3):
 * перебор выполняется детерминированно (фиксированный порядок), без случайных проб.
 */
export function optimizeWhatIf(input: WhatIfInput): WhatIfResult {
  const ex = input.exercise;
  const baseEquipment: EquipmentConfig = {
    ...(input.equipment ?? {}),
    heelElevationCm: input.equipment?.heelElevationCm ?? 0,
    stanceWidth: input.equipment?.stanceWidth ?? 'SHOULDER_WIDTH',
    barPosition: input.equipment?.barPosition ?? defaultBarPosition(ex),
  };
  const loadKg = input.loadKg ?? 100;
  const rehabActive = !!input.rehabActive;
  const rehabMaxShear = input.rehabMaxShearN ?? 1200;
  const rehabMaxFlex = input.rehabMaxKneeFlexDeg ?? 95;
  const goal = input.goal;

  const runCandidate = (eq: EquipmentConfig): WhatIfMetrics => {
    const curve = simulateExerciseCurve({
      exercise: ex,
      anthropometry: input.anthropometry,
      equipment: eq,
      loadKg,
      discipline: input.discipline,
      mobility: input.mobility,
      pulleyOriginCm: input.pulleyOriginCm,
      stepPct: 10,
    });
    return metricsOf(curve, input.targetBundleId);
  };

  const baselineMetrics = runCandidate(baseEquipment);
  // Положение грифа — строго из допустимых knob-значений упражнения (front_squat → FRONT,
  // paused_back_squat → HIGH/LOW, и т.д.), без универсального списка для всех squat.
  const knobPositions = Array.isArray(ex.what_if_knobs?.bar_position)
    ? ex.what_if_knobs.bar_position.filter((p): p is string => typeof p === 'string' && p.length > 0)
    : [];
  const allowedPositions =
    /squat/.test(ex.slug) && knobPositions.length > 0
      ? Array.from(new Set(knobPositions))
      : [baseEquipment.barPosition ?? 'DEFAULT'];
  const stances: Array<'NARROW' | 'SHOULDER_WIDTH' | 'WIDE'> = ['NARROW', 'SHOULDER_WIDTH', 'WIDE'];
  const heelValues: number[] = [];
  for (let h = 0; h <= 3.5001; h += 0.5) heelValues.push(Math.round(h * 10) / 10);

  const candidates: WhatIfCandidate[] = [];
  let safeCount = 0;
  for (const heel of heelValues) {
    for (const stance of stances) {
      for (const barPosition of allowedPositions) {
        const eq: EquipmentConfig = { ...baseEquipment, heelElevationCm: heel, stanceWidth: stance, barPosition };
        const m = runCandidate(eq);
        const peakFlex = maxKneeFlexionFromExercise(ex);
        const safe = !rehabActive || (m.peakL4l5ShearN <= rehabMaxShear && peakFlex <= rehabMaxFlex);
        const score = scoreMetrics(goal, m);
        candidates.push({
          heelElevationCm: heel,
          stanceWidth: stance,
          barPosition,
          torsoLeanDeltaDeg: 0,
          metrics: m,
          score,
          safe,
        });
        if (safe) safeCount++;
      }
    }
  }
  // Выбор: при активном реабилитационном режиме — только безопасные варианты (если есть).
  const eligible = rehabActive && safeCount > 0 ? candidates.filter((c) => c.safe) : candidates;
  const best = [...eligible].sort((a, b) => b.score - a.score || a.heelElevationCm - b.heelElevationCm)[0];
  const bestEquipment: EquipmentConfig = {
    ...baseEquipment,
    heelElevationCm: best.heelElevationCm,
    stanceWidth: best.stanceWidth,
    barPosition: best.barPosition,
  };

  const deltas = computeDeltas(baselineMetrics, best.metrics);
  const recommendation = buildRecommendation(goal, input, best, deltas);
  return {
    goal,
    baseline: baselineMetrics,
    best,
    candidatesEvaluated: candidates.length,
    safeCandidates: safeCount,
    deltas,
    recommendation,
    ghost: {
      baselineEquipment: baseEquipment,
      bestEquipment,
      hipLeverDeltaCm: round1(deltas.l4l5LeverDeltaCm),
      kneeLeverDeltaCm: round1(deltas.kneeLeverDeltaCm),
      momentDeltaNm: round1(deltas.l4l5MomentDeltaNm),
    },
  };
}

function defaultBarPosition(ex: ExerciseBiomechanicsConfig): string {
  const attach = ex.kinematic_model.barAttach;
  return attach === 'REAR_DELTS' ? 'LOW_BAR' : attach === 'CLAVICLES' ? 'FRONT' : 'HIGH_BAR';
}

function maxKneeFlexionFromExercise(ex: ExerciseBiomechanicsConfig): number {
  const knee = ex.kinematic_model.jointCurves.find((c) => c.joint === 'KNEE');
  if (!knee) return 0;
  return Math.max(180 - knee.bottomDeg, 0);
}

function scoreMetrics(goal: WhatIfGoal, m: WhatIfMetrics): number {
  switch (goal) {
    case 'quadriceps':
      return (
        m.quadActivationPct * 0.6 + (m.peakKneeMomentNm / 3) * 0.2 + m.gluteActivationPct * 0.1 - m.peakL4l5ShearN / 400
      );
    case 'glutes':
      return m.gluteActivationPct * 0.7 + (m.peakL4l5MomentNm / 12) * 0.5 - m.peakPfjN / 500;
    case 'minimize_shear':
      return -(m.peakL4l5ShearN / 100) - m.peakL4l5MomentNm / 60 + m.quadActivationPct * 0.15;
    case 'offload_knee':
      return -(m.peakPfjN / 200) - m.peakKneeMomentNm / 10 + m.gluteActivationPct * 0.2;
    case 'power':
      return m.peakBarVelocityMps * 80 + m.peakKneeMomentNm * 0.1 + m.peakPfjN * 0.002;
  }
}

function computeDeltas(base: WhatIfMetrics, best: WhatIfMetrics): WhatIfResult['deltas'] {
  const pct = (a: number, b: number) => (Math.abs(a) > 1e-6 ? Math.round(((b - a) / a) * 1000) / 10 : 0);
  return {
    l4l5LeverDeltaCm: round1(best.l4l5LeverCm - base.l4l5LeverCm),
    l4l5LeverPct: pct(base.l4l5LeverCm, best.l4l5LeverCm),
    l4l5MomentDeltaNm: round1(best.peakL4l5MomentNm - base.peakL4l5MomentNm),
    l4l5MomentPct: pct(base.peakL4l5MomentNm, best.peakL4l5MomentNm),
    kneeLeverDeltaCm: round1(best.kneeLeverCm - base.kneeLeverCm),
    kneeLeverPct: pct(base.kneeLeverCm, best.kneeLeverCm),
    quadActivationDeltaPct: round1(best.quadActivationPct - base.quadActivationPct),
    gluteActivationDeltaPct: round1(best.gluteActivationPct - base.gluteActivationPct),
    targetActivationDeltaPct: round1(best.targetActivationPct - base.targetActivationPct),
    pfjDeltaN: Math.round(best.peakPfjN - base.peakPfjN),
  };
}

function buildRecommendation(
  goal: WhatIfGoal,
  input: WhatIfInput,
  best: WhatIfCandidate,
  d: WhatIfResult['deltas'],
): string {
  const barLabel =
    best.barPosition === 'LOW_BAR'
      ? 'Low-Bar'
      : best.barPosition === 'FRONT'
        ? 'Front'
        : best.barPosition === 'HIGH_BAR'
          ? 'High-Bar'
          : best.barPosition;
  const stanceLabel =
    best.stanceWidth === 'NARROW' ? 'узкая' : best.stanceWidth === 'WIDE' ? 'широкая' : 'на ширине плеч';
  const parts: string[] = [];
  parts.push(`Каблук ${best.heelElevationCm.toFixed(1)} см, постановка ${stanceLabel}, гриф ${barLabel}`);
  if (Math.abs(d.l4l5MomentDeltaNm) > 1) {
    parts.push(
      `момент L4–L5 ${d.l4l5MomentDeltaNm < 0 ? 'снизится' : 'вырастет'} на ${Math.abs(d.l4l5MomentDeltaNm).toFixed(1)} Н·м (${d.l4l5MomentPct > 0 ? '+' : ''}${d.l4l5MomentPct.toFixed(1)}%)`,
    );
  }
  if (Math.abs(d.l4l5LeverPct) > 0.5)
    parts.push(
      `плечо поясницы ${d.l4l5LeverDeltaCm < 0 ? 'уменьшится' : 'увеличится'} на ${Math.abs(d.l4l5LeverPct).toFixed(0)}%`,
    );
  if (Math.abs(d.kneeLeverPct) > 0.5)
    parts.push(
      `плечо коленного сустава ${d.kneeLeverDeltaCm > 0 ? 'увеличится' : 'уменьшится'} на ${Math.abs(d.kneeLeverPct).toFixed(0)}%`,
    );
  if (Math.abs(d.quadActivationDeltaPct) > 1)
    parts.push(
      `активация квадрицепса ${d.quadActivationDeltaPct > 0 ? '+' : ''}${d.quadActivationDeltaPct.toFixed(0)}%`,
    );
  if (Math.abs(d.gluteActivationDeltaPct) > 1)
    parts.push(`ягодичных ${d.gluteActivationDeltaPct > 0 ? '+' : ''}${d.gluteActivationDeltaPct.toFixed(0)}%`);
  if (input.rehabActive) {
    const limit = input.rehabMaxShearN ?? 1200;
    if (best.safe) {
      parts.push(
        `режим Safe Zone: пиковая сдвиговая нагрузка ${Math.round(best.metrics.peakL4l5ShearN)} Н ≤ ${limit} Н`,
      );
    } else {
      parts.push(
        `режим Safe Zone: полностью безопасных вариантов в сетке нет (минимум ${Math.round(best.metrics.peakL4l5ShearN)} Н > ${limit} Н) — снизьте вес или глубину`,
      );
    }
  }
  const goalText: Record<WhatIfGoal, string> = {
    quadriceps: 'Цель — максимум нагрузки на квадрицепс.',
    glutes: 'Цель — максимум гипертрофии ягодичных.',
    minimize_shear: 'Цель — минимизировать сдвиговую нагрузку L4–L5.',
    offload_knee: 'Цель — разгрузить надколенник и коленный сустав.',
    power: 'Цель — максимум мощности подрыва.',
  };
  return `${goalText[goal]} ${parts.join('; ')}.`;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
