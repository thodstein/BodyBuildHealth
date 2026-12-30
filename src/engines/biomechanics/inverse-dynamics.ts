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

// ── OpenSim + ТЗ §6.2: расширенная клинико-биомеханическая физика ────────

export interface AchillesSplitResult {
  kneeFlexDeg: number;
  ankleMomentNm: number;
  achillesArmCm: number;
  totalAchillesForceN: number;
  gastrocnemiusPct: number;
  soleusPct: number;
  gastrocnemiusForceN: number;
  soleusForceN: number;
  dominant: 'GASTROCNEMIUS' | 'SOLEUS' | 'BALANCED';
  noteRu: string;
  noteEn: string;
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clampVal((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Разделение нагрузки ахиллова сухожилия между икроножной (gastrocnemius, двусуставная)
 * и камбаловидной (soleus, односуставная) по углу сгибания колена (Rajagopal 2016 / Cresswell 1995):
 * при прямом колене доминирует gastrocnemius (~62%), при сгибании > 60° из-за активной
 * недостаточности икроножной доминирует soleus (~66–76%). Модельная оценка, не диагноз.
 */
export function computeAchillesSplit(
  kneeFlexDeg: number,
  ankleMomentNm: number,
  achillesArmCm = 5.0,
): AchillesSplitResult {
  const flex = clampVal(Number.isFinite(kneeFlexDeg) ? kneeFlexDeg : 0, 0, 150);
  const moment = Number.isFinite(ankleMomentNm) ? Math.abs(ankleMomentNm) : 0;
  const armCm = clampVal(Number.isFinite(achillesArmCm) ? achillesArmCm : 5.0, 3.5, 7.0);
  const gastrocShare = clampVal(0.62 - 0.38 * smoothstep01(15, 85, flex), 0.24, 0.64);
  const soleusShare = 1 - gastrocShare;
  const totalN = moment / (armCm / 100);
  const gastrocN = totalN * gastrocShare;
  const soleusN = totalN * soleusShare;
  const gastrocPct = round1(gastrocShare * 100);
  const soleusPct = round1(100 - gastrocPct);
  const dominant: AchillesSplitResult['dominant'] =
    gastrocPct >= 54 ? 'GASTROCNEMIUS' : soleusPct >= 54 ? 'SOLEUS' : 'BALANCED';

  const noteRu =
    dominant === 'GASTROCNEMIUS'
      ? `Прямое колено (${Math.round(flex)}°): преобладает двусуставная икроножная (${gastrocPct}% против ${soleusPct}% камбаловидной; модельная оценка по Rajagopal 2016).`
      : dominant === 'SOLEUS'
        ? `Согнутое колено (${Math.round(flex)}°): активная недостаточность икроножной переносит нагрузку на камбаловидную (${soleusPct}% против ${gastrocPct}%; модельная оценка по Rajagopal 2016).`
        : `Умеренное сгибание колена (${Math.round(flex)}°): сбалансированный вклад икроножной (${gastrocPct}%) и камбаловидной (${soleusPct}%).`;
  const noteEn =
    dominant === 'GASTROCNEMIUS'
      ? `Extended knee (${Math.round(flex)}°): biarticular gastrocnemius dominates (${gastrocPct}% vs ${soleusPct}% soleus; Rajagopal 2016 model estimate).`
      : dominant === 'SOLEUS'
        ? `Flexed knee (${Math.round(flex)}°): gastrocnemius active insufficiency shifts load to soleus (${soleusPct}% vs ${gastrocPct}%; Rajagopal 2016 model estimate).`
        : `Moderate knee flexion (${Math.round(flex)}°): balanced gastrocnemius (${gastrocPct}%) and soleus (${soleusPct}%) share.`;

  return {
    kneeFlexDeg: round1(flex),
    ankleMomentNm: round1(moment),
    achillesArmCm: round2(armCm),
    totalAchillesForceN: round1(totalN),
    gastrocnemiusPct: gastrocPct,
    soleusPct,
    gastrocnemiusForceN: round1(gastrocN),
    soleusForceN: round1(soleusN),
    dominant,
    noteRu,
    noteEn,
  };
}

export interface ScapulothoracicRhythmResult {
  shoulderAbductionDeg: number;
  glenohumeralDeg: number;
  scapulothoracicDeg: number;
  expectedStDeg: number;
  ratioGhToSt: number;
  shrugCm: number;
  shrugExcessive: boolean;
  status: 'NORMAL' | 'SHRUG_WARNING' | 'IMPINGEMENT_RISK';
  noteRu: string;
  noteEn: string;
}

/**
 * Лопаточно-плечевой ритм 2:1 (Inman/Codman) и скрининг шрага (верхней элевации лопатки):
 * выше 30° отведения на каждые 2° плечевого сустава приходится ~1° ротации лопатки;
 * избыточный шраг (> 3.0 см) повышает нагрузку на верхнюю трапецию и риск субакромиального конфликта.
 * Биомеханическая скрининговая эвристика, не медицинский диагноз.
 */
export function computeScapulothoracicRhythm(
  shoulderAbductionDeg: number,
  scapularElevationCm = 0,
): ScapulothoracicRhythmResult {
  const abd = clampVal(Number.isFinite(shoulderAbductionDeg) ? shoulderAbductionDeg : 0, 0, 180);
  const shrug = clampVal(Number.isFinite(scapularElevationCm) ? Math.max(0, scapularElevationCm) : 0, 0, 12);
  // Фаза установки (0–30°): лопатка почти стабильна (~15% движения); выше 30° — ритм 2:1 (GH:ST).
  const expectedSt = abd <= 30 ? abd * 0.15 : 4.5 + (abd - 30) / 3;
  // Избыточный шраг уменьшает эффективную «чистую» ротацию вниз/наружу и перегружает верхнюю трапецию.
  const actualSt = clampVal(expectedSt + shrug * 1.4, 0, 65);
  const ghDeg = Math.max(0, abd - expectedSt);
  const ratio = expectedSt > 0.5 ? ghDeg / expectedSt : 2.0;
  const shrugExcessive = shrug > 3.0;
  const impingementRisk = (abd >= 75 && shrug > 4.5) || (abd >= 90 && shrug > 3.5);
  const status: ScapulothoracicRhythmResult['status'] = impingementRisk
    ? 'IMPINGEMENT_RISK'
    : shrugExcessive
      ? 'SHRUG_WARNING'
      : 'NORMAL';

  const noteRu =
    status === 'IMPINGEMENT_RISK'
      ? `Отведение ${Math.round(abd)}° с подъёмом плеч +${round1(shrug)} см: нарушение ритма 2:1 и скрининговый риск субакромиального конфликта — опусти лопатки (не диагноз).`
      : status === 'SHRUG_WARNING'
        ? `Зафиксирован шраг +${round1(shrug)} см (> 3.0 см) при отведении ${Math.round(abd)}°: избыточное включение верхней трапеции — стабилизируй лопатки книзу.`
        : `Лопаточно-плечевой ритм в норме (GH ${round1(ghDeg)}° : ST ${round1(expectedSt)}°, соотношение ~${round2(ratio)}:1; модельная оценка).`;
  const noteEn =
    status === 'IMPINGEMENT_RISK'
      ? `Abduction ${Math.round(abd)}° with +${round1(shrug)} cm shrug: altered 2:1 rhythm and screening impingement risk — depress scapulae (not a medical diagnosis).`
      : status === 'SHRUG_WARNING'
        ? `Excessive scapular elevation +${round1(shrug)} cm (> 3.0 cm) at ${Math.round(abd)}° abduction: upper-trap dominance — pack scapulae down.`
        : `Scapulothoracic rhythm nominal (GH ${round1(ghDeg)}° : ST ${round1(expectedSt)}°, ratio ~${round2(ratio)}:1; model estimate).`;

  return {
    shoulderAbductionDeg: round1(abd),
    glenohumeralDeg: round1(ghDeg),
    scapulothoracicDeg: round1(actualSt),
    expectedStDeg: round1(expectedSt),
    ratioGhToSt: round2(ratio),
    shrugCm: round2(shrug),
    shrugExcessive,
    status,
    noteRu,
    noteEn,
  };
}

export interface PelvicHipBiomechResult {
  pelvicDropDeg: number;
  trendelenburgPositive: boolean;
  trendelenburgSeverity: 'NONE' | 'MILD' | 'MODERATE';
  hipFlexDeg: number;
  hipInternalRotDeg: number;
  faiRisk: 'LOW' | 'MODERATE' | 'HIGH';
  noteRu: string;
  noteEn: string;
}

/**
 * Скрининг перекоса таза (признак Тренделенбурга > 4°) и геометрии FAI (импинджмента ТБС
 * при глубоком сгибании > 110° + внутренней ротации бедра > 15°).
 * Биомеханическая скрининговая эвристика, НЕ медицинский диагноз.
 */
export function assessPelvicHipBiomechanics(
  pelvicDropDeg: number,
  hipFlexDeg: number,
  hipInternalRotDeg = 0,
): PelvicHipBiomechResult {
  const drop = clampVal(Number.isFinite(pelvicDropDeg) ? Math.abs(pelvicDropDeg) : 0, 0, 35);
  const flex = clampVal(Number.isFinite(hipFlexDeg) ? hipFlexDeg : 0, 0, 160);
  const irot = clampVal(Number.isFinite(hipInternalRotDeg) ? hipInternalRotDeg : 0, -45, 60);

  const trendelenburgSeverity: PelvicHipBiomechResult['trendelenburgSeverity'] =
    drop > 8 ? 'MODERATE' : drop > 4 ? 'MILD' : 'NONE';
  const trendelenburgPositive = trendelenburgSeverity !== 'NONE';

  const faiRisk: PelvicHipBiomechResult['faiRisk'] =
    flex >= 115 && irot >= 18 ? 'HIGH' : (flex >= 105 && irot >= 12) || (flex >= 125 && irot >= 8) ? 'MODERATE' : 'LOW';

  const partsRu: string[] = [];
  const partsEn: string[] = [];
  if (trendelenburgPositive) {
    partsRu.push(`перекос таза ${round1(drop)}° (> 4°, паттерн Тренделенбурга — слабость средней ягодичной)`);
    partsEn.push(`pelvic drop ${round1(drop)}° (> 4°, Trendelenburg pattern — gluteus medius deficit)`);
  }
  if (faiRisk !== 'LOW') {
    partsRu.push(
      `глубокое сгибание ТБС ${Math.round(flex)}° + внутр. ротация ${Math.round(irot)}° (скрининг FAI: ${faiRisk})`,
    );
    partsEn.push(
      `deep hip flexion ${Math.round(flex)}° + internal rotation ${Math.round(irot)}° (FAI screening: ${faiRisk})`,
    );
  }
  const noteRu = partsRu.length
    ? `Скрининг ТБС/таза (не диагноз): ${partsRu.join('; ')}. Проверь ширину стойки и разворот носков.`
    : `Положение таза (${round1(drop)}°) и сгибание ТБС (${Math.round(flex)}°) в комфортном биомеханическом диапазоне (скрининговая оценка).`;
  const noteEn = partsEn.length
    ? `Pelvic/hip screening (not a diagnosis): ${partsEn.join('; ')}. Review stance width and toe-out angle.`
    : `Pelvic tilt (${round1(drop)}°) and hip flexion (${Math.round(flex)}°) within nominal biomechanical window (screening estimate).`;

  return {
    pelvicDropDeg: round1(drop),
    trendelenburgPositive,
    trendelenburgSeverity,
    hipFlexDeg: round1(flex),
    hipInternalRotDeg: round1(irot),
    faiRisk,
    noteRu,
    noteEn,
  };
}

export interface FullSpineMomentsInput {
  l4l5MomentNm: number;
  l4l5CompressionN?: number;
  l4l5ShearN?: number;
  /** Наклон корпуса от вертикали, градусы (0° — строго вертикально, 90° — горизонтально). */
  trunkLeanDeg: number;
  /** Изменение грудного кифоза относительно старта, градусы. */
  thoracicKyphosisDeltaDeg?: number;
  /** Сгибание шеи вперёд относительно линии корпуса, градусы. */
  cervicalFlexDeg?: number;
  bodyMassKg?: number;
  loadKg?: number;
}

export interface FullSpineMomentsResult {
  l5s1: { momentNm: number; compressionN: number; shearN: number };
  l4l5: { momentNm: number; compressionN: number; shearN: number };
  t1t12: { momentNm: number; kyphosisDeltaDeg: number; kyphosisWarning: boolean; loadFactor: number };
  c1c7: { momentNm: number; flexDeg: number; forwardHeadStressFactor: number; neckWarning: boolean };
  noteRu: string;
  noteEn: string;
}

/**
 * Многосегментная модель моментов позвоночника (C1–C7, T1–T12, L4–L5, L5–S1) по ТЗ §6.2:
 * опирается на момент L4–L5, наклон корпуса, дельту грудного кифоза и сгибание шеи
 * (de Leva 1996 + Chaffin + Hansraj). Модельная оценка, не медицинский диагноз.
 */
export function computeFullSpineMoments(input: FullSpineMomentsInput): FullSpineMomentsResult {
  const l4Moment = Math.max(0, Number.isFinite(input.l4l5MomentNm) ? input.l4l5MomentNm : 0);
  const bw = clampVal(Number.isFinite(input.bodyMassKg) ? (input.bodyMassKg as number) : 80, 40, 180);
  const load = Math.max(0, Number.isFinite(input.loadKg) ? (input.loadKg as number) : 0);
  const leanDeg = clampVal(Number.isFinite(input.trunkLeanDeg) ? Math.abs(input.trunkLeanDeg) : 0, 0, 90);
  const leanRad = (leanDeg * Math.PI) / 180;
  const kyphosis = clampVal(
    Number.isFinite(input.thoracicKyphosisDeltaDeg) ? (input.thoracicKyphosisDeltaDeg as number) : 0,
    -20,
    45,
  );
  const cervFlex = clampVal(
    Number.isFinite(input.cervicalFlexDeg) ? Math.abs(input.cervicalFlexDeg as number) : 0,
    0,
    65,
  );
  const cervRad = (cervFlex * Math.PI) / 180;

  const upperMass = bw * 0.55 + load;
  const estL4Comp = upperMass * GRAVITY * Math.cos(leanRad) + l4Moment / ERECTOR_INTERNAL_ARM_M;
  const estL4Shear = upperMass * GRAVITY * Math.sin(leanRad);
  const l4Comp =
    typeof input.l4l5CompressionN === 'number' && Number.isFinite(input.l4l5CompressionN)
      ? Math.max(0, input.l4l5CompressionN)
      : estL4Comp;
  const l4Shear =
    typeof input.l4l5ShearN === 'number' && Number.isFinite(input.l4l5ShearN)
      ? Math.max(0, input.l4l5ShearN)
      : estL4Shear;

  // L5–S1: более длинное плечо к мысу крестца (~1.08×) и дополнительный сдвиг по наклону крестца.
  const l5s1Moment = l4Moment * 1.08;
  const l5s1Comp = l4Comp * 1.04;
  const l5s1Shear = l4Shear + l4Comp * 0.14 * Math.sin(Math.min(Math.PI / 2, leanRad + 0.35));

  // T1–T12: ~52–68% поясничного момента + рост рычага при грудном кифозе (округлении).
  const kyphFactor = 1 + Math.max(0, kyphosis) * 0.015;
  const tMoment = l4Moment * (0.54 + 0.12 * Math.sin(leanRad)) * kyphFactor;
  const kyphWarning = kyphosis > 12;

  // C1–C7: масса головы+шеи ~6.94% массы тела (de Leva 1996); нагрузка растёт с углом сгибания (Hansraj).
  const headMassKg = bw * 0.0694;
  const headLeverM = 0.025 + 0.12 * Math.sin(cervRad) + 0.03 * Math.sin(leanRad);
  const cMoment = headMassKg * GRAVITY * headLeverM;
  const forwardHeadStressFactor = round2(1 + 3.9 * smoothstep01(0, 60, cervFlex));
  const neckWarning = cervFlex > 25;

  const warningsRu: string[] = [];
  const warningsEn: string[] = [];
  if (l5s1Comp > 3400) {
    warningsRu.push(`компрессия L5–S1 ~${Math.round(l5s1Comp)} Н (> 3400 Н NIOSH)`);
    warningsEn.push(`L5–S1 compression ~${Math.round(l5s1Comp)} N (> 3400 N NIOSH)`);
  }
  if (kyphWarning) {
    warningsRu.push(`округление T1–T12 +${round1(kyphosis)}°`);
    warningsEn.push(`T1–T12 thoracic rounding +${round1(kyphosis)}°`);
  }
  if (neckWarning) {
    warningsRu.push(`сгибание C1–C7 ${Math.round(cervFlex)}° (×${forwardHeadStressFactor})`);
    warningsEn.push(`C1–C7 flexion ${Math.round(cervFlex)}° (×${forwardHeadStressFactor})`);
  }

  const noteRu = warningsRu.length
    ? `Сегментная оценка позвоночника (модель, не диагноз): ${warningsRu.join('; ')}.`
    : `Сегментная нагрузка позвоночника C1–C7 / T1–T12 / L4–L5 / L5–S1 в контролируемых границах (модельная оценка).`;
  const noteEn = warningsEn.length
    ? `Multi-segment spine estimate (model, not diagnosis): ${warningsEn.join('; ')}.`
    : `Spine load across C1–C7 / T1–T12 / L4–L5 / L5–S1 within controlled model bounds.`;

  return {
    l5s1: { momentNm: round1(l5s1Moment), compressionN: round1(l5s1Comp), shearN: round1(l5s1Shear) },
    l4l5: { momentNm: round1(l4Moment), compressionN: round1(l4Comp), shearN: round1(l4Shear) },
    t1t12: {
      momentNm: round1(tMoment),
      kyphosisDeltaDeg: round1(kyphosis),
      kyphosisWarning: kyphWarning,
      loadFactor: round2(kyphFactor),
    },
    c1c7: {
      momentNm: round2(cMoment),
      flexDeg: round1(cervFlex),
      forwardHeadStressFactor,
      neckWarning,
    },
    noteRu,
    noteEn,
  };
}
