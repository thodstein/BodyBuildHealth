/**
 * inverse-dynamics.ts — рекурсивная обратная динамика Ньютона–Эйлера «сверху вниз»
 * (Top-Down): снаряд → плечи/локти → L4–L5 → ТБС → колено → голеностоп.
 *
 * Инвариант (DoD-9): моменты L4–L5 не зависят от масс голеней и стоп, а момент колена —
 * от стопы; это обеспечивается строгим отбором сегментов «выше сустава» (Above(j)).
 * Формулы соответствуют ТЗ 6.2; плечи сил возвращаются в см.
 */
import { GRAVITY } from './anthropometry';
import { angleAt } from './kinematics';
import type {
  EquipmentConfig,
  InverseDynamicsInput,
  InverseDynamicsResult,
  JointDynamics,
  JointKey,
  SegmentDynamicState,
  Vec2,
} from './types';

const ERECTOR_INTERNAL_ARM_M = 0.05;

/** Канонический id сегмента по его положению в кинематической цепи. */
export function segmentChainLevel(seg: Pick<SegmentDynamicState, 'id' | 'distalOf'>): number {
  const id = seg.id.toLowerCase();
  if (id.includes('foot')) return 0;
  if (id.includes('shank') || id.includes('tibia') || id.includes('calf')) return 1;
  if (id.includes('thigh') || id.includes('femur')) return 2;
  if (id.includes('pelvis') || id.includes('lower_trunk') || id.includes('lowertrunk')) return 3;
  if (id.includes('trunk') || id.includes('torso') || id.includes('spine')) return 4;
  if (id.includes('arm') || id.includes('forearm') || id.includes('hand') || id.includes('head')) return 5;
  if (id.includes('bar') || id.includes('load')) return 6;
  if (seg.distalOf) {
    const order: JointKey[] = ['ANKLE', 'KNEE', 'HIP', 'LUMBAR_L4_L5', 'SHOULDER', 'ELBOW', 'WRIST'];
    const idx = order.indexOf(seg.distalOf);
    if (idx >= 0) return Math.min(5, Math.max(0, idx));
  }
  return 4;
}

/**
 * Входит ли сегмент в подмножество Above(j) (сегменты проксимальнее сустава).
 * Уровни: foot 0 < shank 1 < thigh 2 < pelvis 3 < trunk 4 < arms/head 5 < bar 6.
 *  - ANKLE (голеностоп): выше — всё, кроме стопы (уровень > 0);
 *  - KNEE: выше — уровень > 1 (бедро и всё проксимальнее);
 *  - HIP: выше — уровень > 2 (таз/туловище/руки/голова/снаряд);
 *  - LUMBAR_L4_L5: выше — уровень > 3 (грудная часть туловища, руки, голова, снаряд).
 */
export function isSegmentAbove(
  seg: Pick<SegmentDynamicState, 'id' | 'distalOf'>,
  joint: 'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5',
): boolean {
  const level = segmentChainLevel(seg);
  switch (joint) {
    case 'ANKLE':
      return level > 0;
    case 'KNEE':
      return level > 1;
    case 'HIP':
      return level > 2;
    case 'LUMBAR_L4_L5':
      return level > 3;
  }
}

function jointMomentFor(
  jointPos: Vec2,
  joint: 'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5',
  input: Pick<InverseDynamicsInput, 'segments' | 'bar'>,
): { momentNm: number; leverArmCm: number; aboveMassKg: number } {
  let moment = 0;
  let maxArm = 0;
  let aboveMass = 0;
  const dir = input.bar.forceDirection ?? { x: 0, y: -1 };
  const dirLen = Math.hypot(dir.x, dir.y) || 1;
  const ux = dir.x / dirLen;
  const uy = dir.y / dirLen;
  const isVertical = Math.abs(ux) < 1e-9;
  // Модель внешней силы:
  //  • FREE_WEIGHT (вертикаль): F = m·(g + a_y) вниз, плечо = |x_bar − x_joint|;
  //  • трос/блок/рычаг: натяжение T = m·(g + a_along) вдоль unit-вектора тяги,
  //    плечо = перпендикулярная дистанция |r × u| (гравитация входит в натяжение
  //    грузового стека, а не в вертикальную проекцию).
  const barAccel = isVertical
    ? GRAVITY + (Number.isFinite(input.bar.accelY) ? input.bar.accelY : 0)
    : GRAVITY + (Number.isFinite(input.bar.accelAlong) ? (input.bar.accelAlong as number) : 0);
  if (input.bar.massKg > 0) {
    const rx = input.bar.x - jointPos.x;
    const ry = input.bar.y - jointPos.y;
    // Перпендикулярное плечо силы: |r × u| (для вертикальной силы = |x_bar − x_joint|).
    const barArm = Math.abs(rx * uy - ry * ux);
    moment += input.bar.massKg * barAccel * barArm;
    aboveMass += input.bar.massKg;
    maxArm = Math.max(maxArm, barArm);
  }
  for (const seg of input.segments) {
    if (!isSegmentAbove(seg, joint)) continue;
    const armAbs = Math.abs(seg.comX - jointPos.x);
    const verticalAccel = GRAVITY + (Number.isFinite(seg.accelY) ? seg.accelY : 0);
    moment += seg.massKg * verticalAccel * armAbs + seg.inertiaKgM2 * Math.abs(seg.alphaRad);
    aboveMass += seg.massKg;
    maxArm = Math.max(maxArm, armAbs);
  }
  return { momentNm: Math.max(0, moment), leverArmCm: maxArm * 100, aboveMassKg: aboveMass };
}

/** Модель надколенниково-бедренной реакции (PFJ) и тибиофеморального сдвига. */
export function computeKneeJointForces(
  kneeMomentNm: number,
  kneeFlexionDeg: number,
): {
  quadricepsForceN: number;
  hamstringsForceN: number;
  pfjN: number;
  tibiofemoralShearN: number;
  patellarTendonArmM: number;
} {
  const flex = Math.max(0, Math.min(150, kneeFlexionDeg));
  const flexRad = (flex * Math.PI) / 180;
  // Плечо связки надколенника растёт с углом сгибания (0.02 → 0.055 м).
  const patellarTendonArmM = 0.02 + 0.035 * Math.sin(flexRad);
  const quadForce = kneeMomentNm / Math.max(0.01, patellarTendonArmM);
  // Угол между квадрицепсом и связкой надколенника ~90–135°.
  const tendonAngleDeg = 90 + 0.3 * flex;
  const pfj = 2 * quadForce * Math.sin((tendonAngleDeg * Math.PI) / 360);
  // Хамстринги обеспечивают ко-контракцию (стабилизация) ~45% усилия квадрицепса.
  const hamForce = quadForce * 0.45;
  const quadShearAngle = (Math.min(80, Math.max(10, 90 - flex)) * Math.PI) / 180;
  const hamShearAngle = (Math.min(80, Math.max(10, flex * 0.8)) * Math.PI) / 180;
  const tibiofemoralShear = Math.abs(quadForce * Math.cos(quadShearAngle) - hamForce * Math.cos(hamShearAngle));
  return {
    quadricepsForceN: quadForce,
    hamstringsForceN: hamForce,
    pfjN: Math.max(0, pfj),
    tibiofemoralShearN: tibiofemoralShear,
    patellarTendonArmM,
  };
}

/**
 * Поправка на прогиб грифа (Bar Whip): при рабочем весе ≥160 кг упругий гриф
 * (DEADLIFT_WHIP_BAR / WL_OLYMPIC_BAR) отстаёт от центра грифа на 3–8 см на срыве.
 */
export function barWhipCorrectionCm(loadKg: number, barType?: EquipmentConfig['barType']): number {
  if (!barType || barType === 'STIFF_POWER_BAR') return 0;
  if (loadKg < 160) return 0;
  const base = barType === 'DEADLIFT_WHIP_BAR' ? 0.12 : 0.1; // см на кг сверх 160
  const raw = 3 + (loadKg - 160) * base;
  return Math.round(Math.max(3, Math.min(8, raw)) * 10) / 10;
}

/** Основной расчёт обратной динамики по входу из ТЗ 6.2. */
export function computeInverseDynamics(input: InverseDynamicsInput): InverseDynamicsResult {
  const jointsPos: Record<'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5', Vec2> = {
    ANKLE: input.joints.ANKLE ?? { x: 0, y: 0.08 },
    KNEE: input.joints.KNEE ?? { x: 0.05, y: 0.5 },
    HIP: input.joints.HIP ?? { x: 0, y: 0.95 },
    LUMBAR_L4_L5: input.joints.LUMBAR_L4_L5 ?? { x: 0, y: 1.05 },
  };
  const raw: Record<
    'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5',
    { momentNm: number; leverArmCm: number; aboveMassKg: number }
  > = {
    ANKLE: jointMomentFor(jointsPos.ANKLE, 'ANKLE', input),
    KNEE: jointMomentFor(jointsPos.KNEE, 'KNEE', input),
    HIP: jointMomentFor(jointsPos.HIP, 'HIP', input),
    LUMBAR_L4_L5: jointMomentFor(jointsPos.LUMBAR_L4_L5, 'LUMBAR_L4_L5', input),
  };

  const equipment = input.equipment ?? {};
  const extAssist = input.externalAssistMomentsNm ?? {};
  // Наколенники/бинты дают упругий разгибающий момент в нижней трети амплитуды (сгибание > 90°).
  const sleeveAssistFrac = equipment.kneeSleeves
    ? 0.08 * Math.max(0, Math.min(1, (input.kneeFlexionDeg - 90) / 30))
    : 0;
  const kneeBaseMoment = raw.KNEE.momentNm;
  const kneeAssistNm = kneeBaseMoment * sleeveAssistFrac + (extAssist.KNEE ?? 0);
  const kneeMomentEffective = Math.max(0, kneeBaseMoment - kneeAssistNm);
  const hipMomentEffective = Math.max(0, raw.HIP.momentNm - (extAssist.HIP ?? 0));

  const kneeForces = computeKneeJointForces(kneeMomentEffective, input.kneeFlexionDeg);

  // Спинальные нагрузки L4–L5 / L5–S1 (ТЗ 6.2 п.3).
  const trunkRad = (Math.max(0, Math.min(90, input.trunkAngleToHorizontalDeg)) * Math.PI) / 180;
  const barAy = Number.isFinite(input.bar.accelY) ? input.bar.accelY : 0;
  const l4AboveMass = raw.LUMBAR_L4_L5.aboveMassKg;
  const erectorForce = raw.LUMBAR_L4_L5.momentNm / ERECTOR_INTERNAL_ARM_M;
  const beltReliefPct = equipment.belt ? 12.5 : 0; // пояс: 10–15% (среднее 12.5%)
  // aboveMassKg из jointMomentFor уже включает массу штанги (m_upper_body + m_bar) — без двойного счёта.
  const axialFactor = l4AboveMass * (GRAVITY + barAy);
  const compressionRaw = axialFactor * Math.sin(trunkRad) + erectorForce;
  const compression = compressionRaw * (1 - beltReliefPct / 100);
  const shear = Math.abs(axialFactor * Math.cos(trunkRad));

  const whip = barWhipCorrectionCm(input.bar.massKg, equipment.barType);
  // Если гриф «гуляет», фактическое ускорение снаряда для момента корректируется на прогрессию
  // (поправка отражается в barWhipCorrectionCm и в VBT-модуле, момент остаётся по Ньютону–Эйлеру).

  const joints: Record<'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR_L4_L5', JointDynamics> = {
    ANKLE: { momentNm: raw.ANKLE.momentNm, leverArmCm: raw.ANKLE.leverArmCm },
    KNEE: { momentNm: kneeMomentEffective, leverArmCm: raw.KNEE.leverArmCm },
    HIP: { momentNm: hipMomentEffective, leverArmCm: raw.HIP.leverArmCm },
    LUMBAR_L4_L5: {
      momentNm: raw.LUMBAR_L4_L5.momentNm,
      leverArmCm: raw.LUMBAR_L4_L5.leverArmCm,
      compressionN: compression,
      shearN: shear,
    },
  };

  return {
    joints,
    l4l5: {
      momentNm: raw.LUMBAR_L4_L5.momentNm,
      leverArmCm: raw.LUMBAR_L4_L5.leverArmCm,
      compressionN: compression,
      shearN: shear,
      erectorForceN: erectorForce,
      beltReliefPct,
    },
    knee: {
      momentNm: kneeMomentEffective,
      leverArmCm: raw.KNEE.leverArmCm,
      pfjN: kneeForces.pfjN,
      tibiofemoralShearN: kneeForces.tibiofemoralShearN,
      quadricepsForceN: kneeForces.quadricepsForceN,
      hamstringsForceN: kneeForces.hamstringsForceN,
    },
    barWhipCorrectionCm: whip,
    gravity: GRAVITY,
  };
}

/**
 * Расчёт моментов по аналитической формуле ТЗ для одного сустава (для верификации DoD-6 ≤1.5%).
 * Возвращает Н·м строго по `m_bar*(g+a_bar)*d_bar + Σ m_seg*(g+a_seg)*d_seg + I*α`.
 */
export function analyticJointMoment(
  jointX: number,
  bar: { massKg: number; x: number; accelY: number },
  segmentsAbove: Array<{ massKg: number; comX: number; accelY: number; inertiaKgM2: number; alphaRad: number }>,
): number {
  let m = 0;
  if (bar.massKg > 0) m += bar.massKg * (GRAVITY + bar.accelY) * Math.abs(bar.x - jointX);
  for (const s of segmentsAbove) {
    m += s.massKg * (GRAVITY + s.accelY) * Math.abs(s.comX - jointX) + s.inertiaKgM2 * Math.abs(s.alphaRad);
  }
  return m;
}

/** Угол в колене по 2D-точкам (обёртка для тестов/симулятора). */
export function kneeAngleFromPoints(hip: Vec2, knee: Vec2, ankle: Vec2): number {
  return angleAt(hip, knee, ankle);
}
