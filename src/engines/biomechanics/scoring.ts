/**
 * scoring.ts — итоговая оценка техники 0–100 (ТЗ 6.4), детектор биомеханических
 * дефектов, детерминированный «Вердикт тренера» из 3 пунктов и рекомендации.
 */
import { clamp } from './kinematics';
import type { DisciplineProfile, ExerciseBiomechanicsConfig, FullBodyJointKey } from './types';

export type DefectCode =
  | 'BUTT_WINK'
  | 'GOOD_MORNING'
  | 'KNEE_VALGUS'
  | 'HEEL_LIFT'
  | 'BAR_DRIFT'
  | 'EXCESSIVE_SHEAR'
  | 'EXCESSIVE_COMPRESSION'
  | 'EARLY_ARM_BEND'
  | 'BAR_LOOP'
  | 'CATCH_DROP'
  | 'PRESS_OUT'
  | 'PAUSE_TOO_SHORT'
  | 'BOUNCE'
  | 'NO_PARALLEL_DEPTH'
  | 'HITCHING'
  | 'UNCONTROLLED_ECCENTRIC'
  | 'LATERAL_ASYMMETRY'
  | 'SCAPULAR_ELEVATION'
  | 'ANKLE_PRONATION';

/** Единые дефолты расширенных порогов 14-ти `ErrorRules` (docs/1 §8.3). */
export const DEFAULT_EXTENDED_ERROR_RULES = {
  elbow_flare_max_deg: 75,
  forearm_stack_max_deg: 12,
  wrist_extension_max_deg: 25,
  thoracic_kyphosis_max_delta_deg: 10,
  pelvic_tilt_max_delta_deg: 10,
  cervical_hyperextension_max_deg: 20,
  scapular_elevation_max_cm: 3.0,
  ankle_pronation_max_deg: 8.0,
} as const;

export interface DetectedDefect {
  code: DefectCode;
  severity: 'warning' | 'danger';
  /** Таймкод/фаза, где дефект максимален. */
  timestampMs?: number;
  phasePct?: number;
  value: number;
  threshold: number;
  message: string;
  cue: string;
  segment?: 'KNEE' | 'HIP' | 'LUMBAR' | 'ANKLE' | 'SHOULDER' | 'ELBOW' | 'BAR';
}

export interface TechniqueSample {
  phasePct: number;
  timestampMs?: number;
  /** Горизонтальное положение грифа относительно вертикали равновесия, см. */
  barDriftCm: number;
  barVyMps: number;
  barAyMps2?: number;
  kneeDeg?: number;
  hipDeg?: number;
  ankleDeg?: number;
  shoulderDeg?: number;
  elbowDeg?: number;
  lumbarDeg?: number;
  /** Изменение поясничного угла (Butt Wink), градусы (абсолютная дельта от старта). */
  lumbarDeltaDeg?: number;
  /** Вальгус колена, градусы (медиальное отклонение). */
  kneeValgusDeg?: number;
  /** Отрыв пятки, см. */
  heelLiftCm?: number;
  kneeValgusCm?: number;
  shearN?: number;
  compressionN?: number;
  hipMomentNm?: number;
  kneeMomentNm?: number;
  shoulderMomentNm?: number;
  elbowMomentNm?: number;
  /** Асимметрия L/R, % разницы. */
  asymmetryPct?: number;
  /** Избыточный подъём лопаток/плечевого пояса (шраг), см (ТЗ §8.3). */
  scapularElevationCm?: number;
  /** Пронация голеностопа/стопы (завал свода внутрь), градусы (ТЗ §8.3). */
  anklePronationDeg?: number;
  /** Индивидуальная активация целевого пучка, 0..1. */
  targetActivation?: number;
  /**
   * Углы суставов полного тела (35 id каталога) в конвенции включённого угла, как в спеках/кадрах
   * full-body (KNEE 180° = разогнуто). Имеет приоритет над legacy-полями kneeDeg/hipDeg/… для ROM.
   */
  jointAngles?: Partial<Record<FullBodyJointKey, number>>;
}

export interface ScoreTempoInput {
  eccentricSec?: number;
  concentricSec?: number;
  pauseSec?: number;
  bounceAccelMps2?: number;
  vibrationAtTurnaround?: number;
}

export interface ScoreOptions {
  discipline?: DisciplineProfile;
  bathroom?: never;
  rehabActive?: boolean;
  rehabMaxShearN?: number;
  rehabMaxKneeFlexDeg?: number;
  lengthenedPartials?: boolean;
  tempo?: ScoreTempoInput;
  /** Целевой пучок для оценки распределения нагрузки (ББ). */
  targetBundleId?: string;
  /** Валидность ракурса: фронтальные дефекты N/A при сагиттальной съёмке. */
  planeView?: 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'SIDE_FRONT';
}

export interface ScoreComponents {
  trajectory: number;
  safety: number;
  rom: number;
  loadDistribution: number;
  tempo: number;
}

export type ScoreGrade = 'A' | 'B' | 'C' | 'D';

export interface CoachVerdict {
  plus: string;
  loss: string;
  cue: string;
}

export interface TechniqueScore {
  total: number;
  grade: ScoreGrade;
  components: ScoreComponents;
  weights: ScoreComponents;
  defects: DetectedDefect[];
  verdict: CoachVerdict;
  recommendations: string[];
  discipline: DisciplineProfile;
}

/** Веса формулы оценки по дисциплинам (ТЗ Раздел 10.1). */
export function scoringWeightsFor(
  discipline: DisciplineProfile,
  exercise?: ExerciseBiomechanicsConfig,
): ScoreComponents {
  if (discipline === 'BODYBUILDING') {
    return { trajectory: 0.15, safety: 0.2, rom: 0.2, loadDistribution: 0.25, tempo: 0.2 };
  }
  if (discipline === 'POWERLIFTING') {
    return { trajectory: 0.25, safety: 0.2, rom: 0.25, loadDistribution: 0.15, tempo: 0.15 };
  }
  if (discipline === 'WEIGHTLIFTING') {
    return { trajectory: 0.25, safety: 0.2, rom: 0.15, loadDistribution: 0.2, tempo: 0.2 };
  }
  return exercise?.scoring_weights
    ? {
        trajectory: exercise.scoring_weights.trajectory,
        safety: exercise.scoring_weights.safety,
        rom: exercise.scoring_weights.rom,
        loadDistribution: exercise.scoring_weights.load_distribution,
        tempo: exercise.scoring_weights.tempo_control,
      }
    : { trajectory: 0.25, safety: 0.25, rom: 0.2, loadDistribution: 0.15, tempo: 0.15 };
}

function rms(values: number[]): number {
  if (!values.length) return 0;
  return Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length);
}

/** Детектор биомеханических дефектов по выборке кадров/фаз. */
export function detectTechniqueDefects(
  exercise: ExerciseBiomechanicsConfig,
  samples: TechniqueSample[],
  opts: ScoreOptions = {},
): DetectedDefect[] {
  const defects: DetectedDefect[] = [];
  if (!samples.length) return defects;
  const rules = exercise.error_rules;
  const profile = opts.discipline ?? 'BODYBUILDING';
  const plane = opts.planeView ?? 'SAGITTAL';
  const frontalValid = plane === 'FRONTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';
  const sagittalValid = plane === 'SAGITTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';
  const maxShear = opts.rehabActive ? (opts.rehabMaxShearN ?? 1200) : rules.max_shear_force_newtons;

  // Butt Wink: падение поясничного угла > порога при глубоком сгибании колена.
  if (sagittalValid) {
    let worstBw: TechniqueSample | null = null;
    let worstBwVal = 0;
    for (const s of samples) {
      const delta = s.lumbarDeltaDeg ?? 0;
      const kneeFlex = s.kneeDeg != null ? 180 - s.kneeDeg : 0;
      if (kneeFlex > 100 && delta > (worstBw?.lumbarDeltaDeg ?? 0) && delta > 0) {
        worstBw = s;
        worstBwVal = delta;
      }
    }
    if (worstBw && worstBwVal > rules.butt_wink_delta_deg) {
      defects.push({
        code: 'BUTT_WINK',
        severity: worstBwVal > 8 ? 'danger' : 'warning',
        phasePct: worstBw.phasePct,
        timestampMs: worstBw.timestampMs,
        value: round1(worstBwVal),
        threshold: rules.butt_wink_delta_deg,
        message: `Клевок таза (Butt Wink): ротация поясницы ${round1(worstBwVal)}° при сгибании колена >100°`,
        cue: 'Останови глубину до нейтрального таза или добавь мобильности ТБС/голеностопа',
        segment: 'LUMBAR',
      });
    }
  }

  // Good Morning Squat: опережающий подъём таза (угловая скорость колена > 1.8× ТБС и наклон > 8°).
  if (sagittalValid && samples.some((s) => s.kneeDeg != null && s.hipDeg != null)) {
    let worstGm: TechniqueSample | null = null;
    let worstGmVal = 0;
    let peakRatio = 0;
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1];
      const s = samples[i];
      if (!(s.phasePct >= 50 && s.phasePct <= 80)) continue;
      if (s.kneeDeg == null || s.hipDeg == null || p.kneeDeg == null || p.hipDeg == null) continue;
      const dKnee = Math.abs(s.kneeDeg - p.kneeDeg);
      const dHip = Math.abs(s.hipDeg - p.hipDeg);
      if (dHip < 1e-6) continue;
      const ratio = dKnee / dHip;
      if (ratio > rules.good_morning_hip_rise_ratio && ratio > worstGmVal) {
        worstGmVal = ratio;
        worstGm = s;
        peakRatio = ratio;
      }
    }
    if (worstGm) {
      defects.push({
        code: 'GOOD_MORNING',
        severity: peakRatio > 2.2 ? 'danger' : 'warning',
        phasePct: worstGm.phasePct,
        timestampMs: worstGm.timestampMs,
        value: round1(peakRatio),
        threshold: rules.good_morning_hip_rise_ratio,
        message: 'Сквот-утро (Good Morning): таз уходит вверх быстрее разгибания коленей',
        cue: 'Держи грудь поднятой и разгибай колени и таз синхронно из ямы',
        segment: 'HIP',
      });
    }
  }

  // Knee Valgus (фронтальная плоскость).
  if (frontalValid) {
    const worst = samples.reduce<TechniqueSample | null>((acc, s) => {
      const v = s.kneeValgusDeg ?? (s.kneeValgusCm != null ? s.kneeValgusCm * 1.1 : 0);
      if (v > (acc ? (acc.kneeValgusDeg ?? 0) : 0)) return { ...s, kneeValgusDeg: v };
      return acc;
    }, null);
    const v = worst?.kneeValgusDeg ?? 0;
    if (worst && v > rules.knee_valgus_max_deg) {
      defects.push({
        code: 'KNEE_VALGUS',
        severity: v > rules.knee_valgus_max_deg + 3 ? 'danger' : 'warning',
        phasePct: worst.phasePct,
        timestampMs: worst.timestampMs,
        value: round1(v),
        threshold: rules.knee_valgus_max_deg,
        message: `Вальгусный завал колена ${round1(v)}° (>${rules.knee_valgus_max_deg}°)`,
        cue: 'Раскрывай колени по линии носков на выходе из ямы',
        segment: 'KNEE',
      });
    }
  }

  // Heel Lift.
  if (sagittalValid) {
    const worst = samples.reduce<TechniqueSample | null>(
      (acc, s) => ((s.heelLiftCm ?? 0) > (acc?.heelLiftCm ?? 0) ? s : acc),
      null,
    );
    if (worst && (worst.heelLiftCm ?? 0) > rules.heel_lift_max_cm) {
      defects.push({
        code: 'HEEL_LIFT',
        severity: (worst.heelLiftCm ?? 0) > rules.heel_lift_max_cm * 2 ? 'danger' : 'warning',
        phasePct: worst.phasePct,
        timestampMs: worst.timestampMs,
        value: round1(worst.heelLiftCm ?? 0),
        threshold: rules.heel_lift_max_cm,
        message: `Отрыв пятки ${round1(worst.heelLiftCm ?? 0)} см (>${rules.heel_lift_max_cm} см)`,
        cue: 'Подними пятки на 1–2 см или работай над дорсифлексией голеностопа',
        segment: 'ANKLE',
      });
    }
  }

  // Траектория грифа: RMS/макс дрейф.
  if (sagittalValid) {
    const drifts = samples.map((s) => Math.abs(s.barDriftCm));
    const maxDrift = Math.max(...drifts, 0);
    const rmsDrift = rms(drifts);
    if (maxDrift > rules.bar_drift_max_cm || rmsDrift > 2.5) {
      const worstIdx = drifts.indexOf(maxDrift);
      defects.push({
        code: profile === 'WEIGHTLIFTING' ? 'BAR_LOOP' : 'BAR_DRIFT',
        severity: maxDrift > rules.bar_drift_max_cm * 1.6 ? 'danger' : 'warning',
        phasePct: samples[worstIdx]?.phasePct,
        timestampMs: samples[worstIdx]?.timestampMs,
        value: round1(profile === 'WEIGHTLIFTING' ? maxDrift : rmsDrift),
        threshold: profile === 'WEIGHTLIFTING' ? exercise.wl_profile.max_bar_loop_cm : rules.bar_drift_max_cm,
        message:
          profile === 'WEIGHTLIFTING'
            ? `Петля грифа ${round1(maxDrift)} см вперёд`
            : `Дрейф грифа: RMS ${round1(rmsDrift)} см, макс ${round1(maxDrift)} см`,
        cue:
          profile === 'WEIGHTLIFTING'
            ? 'Держи гриф ближе к телу после контакта — убирай вылет вперёд'
            : 'Веди гриф строго над серединой стопы',
        segment: 'BAR',
      });
    }
  }

  // Срез/компрессия L4–L5.
  {
    let worstShear: TechniqueSample | null = null;
    for (const s of samples) if ((s.shearN ?? 0) > (worstShear?.shearN ?? 0)) worstShear = s;
    if (worstShear && (worstShear.shearN ?? 0) > maxShear) {
      defects.push({
        code: 'EXCESSIVE_SHEAR',
        severity: (worstShear.shearN ?? 0) > maxShear * 1.2 ? 'danger' : 'warning',
        phasePct: worstShear.phasePct,
        timestampMs: worstShear.timestampMs,
        value: Math.round(worstShear.shearN ?? 0),
        threshold: maxShear,
        message: `Сдвиговая нагрузка L4–L5 ${Math.round(worstShear.shearN ?? 0)} Н > ${maxShear} Н`,
        cue: 'Уменьши наклон корпуса/вес или добавь пояс и наклон таза',
        segment: 'LUMBAR',
      });
    }
  }

  // ББ: пауза vs отбив и эксцентрика.
  if (profile === 'BODYBUILDING' && opts.tempo) {
    const t = opts.tempo;
    if (t.bounceAccelMps2 != null && t.bounceAccelMps2 > exercise.bb_profile.bounce_accel_threshold_mps2) {
      defects.push({
        code: 'BOUNCE',
        severity: 'warning',
        value: round1(t.bounceAccelMps2),
        threshold: exercise.bb_profile.bounce_accel_threshold_mps2,
        message: `Упругий отбив ${round1(t.bounceAccelMps2)} м/с² — теряется натяжение в растяжении`,
        cue: 'Гаси инерцию и держи паузу 0.5–1 с в растянутой точке',
        segment: 'LUMBAR',
      });
    }
    const [lo, hi] = exercise.bb_profile.target_eccentric_sec;
    if (t.eccentricSec != null && t.eccentricSec > 0 && (t.eccentricSec < lo || t.eccentricSec > hi)) {
      defects.push({
        code: 'UNCONTROLLED_ECCENTRIC',
        severity: t.eccentricSec < lo ? 'warning' : 'warning',
        value: round1(t.eccentricSec),
        threshold: lo,
        message:
          t.eccentricSec < lo
            ? `Быстрая эксцентрика ${round1(t.eccentricSec)} с (<${lo} с)`
            : `Затяжная эксцентрика ${round1(t.eccentricSec)} с (>${hi} с)`,
        cue: `Контролируй опускание в коридоре ${lo}–${hi} с`,
        segment: 'BAR',
      });
    }
  }

  // ПЛ: параллель, пауза на груди (по выборке).
  if (profile === 'POWERLIFTING' && exercise.pl_profile.require_parallel_depth) {
    const minHip = Math.min(...samples.map((s) => s.hipDeg ?? 180));
    const minKnee = Math.min(...samples.map((s) => s.kneeDeg ?? 180));
    // Условная проверка параллели: угол ТБС в нижней точке должен быть не выше, чем угол колена (глубина).
    if (/squat/.test(exercise.slug) && minHip != null && minKnee != null && minHip > minKnee + 8) {
      defects.push({
        code: 'NO_PARALLEL_DEPTH',
        severity: 'danger',
        phasePct: 50,
        value: round1(minHip - minKnee),
        threshold: 8,
        message: 'Глубина ниже параллели не достигнута (ТБС выше колена)',
        cue: 'Опускайся до прохождения тазобедренной складки ниже верха колена',
        segment: 'HIP',
      });
    }
  }

  // ТА: раннее сгибание рук и Press-Out.
  if (profile === 'WEIGHTLIFTING' && samples.some((s) => s.elbowDeg != null)) {
    const early = samples.find(
      (s) =>
        s.phasePct <= 60 && s.elbowDeg != null && s.elbowDeg < 180 - exercise.wl_profile.early_arm_bend_max_deg - 10,
    );
    if (early && /snatch|clean/.test(exercise.slug)) {
      defects.push({
        code: 'EARLY_ARM_BEND',
        severity: 'warning',
        phasePct: early.phasePct,
        timestampMs: early.timestampMs,
        value: round1(180 - (early.elbowDeg ?? 180)),
        threshold: exercise.wl_profile.early_arm_bend_max_deg,
        message: `Раннее сгибание рук на тяге: локоть ${round1(early.elbowDeg ?? 180)}°`,
        cue: 'Держи руки расслабленными прямыми до завершения подрыва',
        segment: 'ELBOW',
      });
    }
  }

  // Асимметрия L/R (фронтальная плоскость).
  if (frontalValid) {
    const worstAsym = samples.reduce<TechniqueSample | null>(
      (acc, s) => ((s.asymmetryPct ?? 0) > (acc?.asymmetryPct ?? 0) ? s : acc),
      null,
    );
    if (worstAsym && (worstAsym.asymmetryPct ?? 0) > 8) {
      defects.push({
        code: 'LATERAL_ASYMMETRY',
        severity: (worstAsym.asymmetryPct ?? 0) > 15 ? 'danger' : 'warning',
        phasePct: worstAsym.phasePct,
        timestampMs: worstAsym.timestampMs,
        value: round1(worstAsym.asymmetryPct ?? 0),
        threshold: 8,
        message: `Межсторонняя асимметрия ${round1(worstAsym.asymmetryPct ?? 0)}%`,
        cue: 'Выровняй таз/плечи и добавь одностороннюю коррекцию слабой стороны',
        segment: 'HIP',
      });
    }
  }

  // Избыточный подъём лопаток (шраг) — scapular_elevation_max_cm (ТЗ §8.3).
  {
    const scapMax = rules.scapular_elevation_max_cm ?? DEFAULT_EXTENDED_ERROR_RULES.scapular_elevation_max_cm;
    const worstScap = samples.reduce<TechniqueSample | null>(
      (acc, s) => ((s.scapularElevationCm ?? 0) > (acc?.scapularElevationCm ?? 0) ? s : acc),
      null,
    );
    const val = worstScap?.scapularElevationCm ?? 0;
    if (worstScap && val > scapMax) {
      defects.push({
        code: 'SCAPULAR_ELEVATION',
        severity: val > scapMax * 1.6 ? 'danger' : 'warning',
        phasePct: worstScap.phasePct,
        timestampMs: worstScap.timestampMs,
        value: round1(val),
        threshold: scapMax,
        message: `Подъём плечевого пояса (шраг) ${round1(val)} см (>${scapMax} см)`,
        cue: 'Опусти и сведи лопатки вниз-назад (депрессия лопаток), не тяни плечи к ушам',
        segment: 'SHOULDER',
      });
    }
  }

  // Пронация стопы/голеностопа (завал свода внутрь) — ankle_pronation_max_deg (ТЗ §8.3).
  {
    const pronMax = rules.ankle_pronation_max_deg ?? DEFAULT_EXTENDED_ERROR_RULES.ankle_pronation_max_deg;
    const worstPron = samples.reduce<TechniqueSample | null>(
      (acc, s) => ((s.anklePronationDeg ?? 0) > (acc?.anklePronationDeg ?? 0) ? s : acc),
      null,
    );
    const val = worstPron?.anklePronationDeg ?? 0;
    if (worstPron && val > pronMax) {
      defects.push({
        code: 'ANKLE_PRONATION',
        severity: val > pronMax + 5 ? 'danger' : 'warning',
        phasePct: worstPron.phasePct,
        timestampMs: worstPron.timestampMs,
        value: round1(val),
        threshold: pronMax,
        message: `Избыточная пронация стопы ${round1(val)}° (>${pronMax}°)`,
        cue: 'Удерживай свод стопы и трипод (пятка + 1-я + 5-я плюсневые), не заваливай стопу внутрь',
        segment: 'ANKLE',
      });
    }
  }

  return defects;
}

function legacyJointAngle(s: TechniqueSample, joint: FullBodyJointKey): number | undefined {
  return joint === 'KNEE'
    ? s.kneeDeg
    : joint === 'HIP'
      ? s.hipDeg
      : joint === 'ANKLE'
        ? s.ankleDeg
        : joint === 'SHOULDER'
          ? s.shoulderDeg
          : joint === 'ELBOW'
            ? s.elbowDeg
            : joint === 'LUMBAR_L4_L5'
              ? s.lumbarDeg
              : undefined;
}

/**
 * Достигнутый угол сустава (min по сэмплам, включённый угол). Сначала берётся конечное значение
 * `jointAngles[joint]` (карта полного тела — работает для WRIST и любых 35 id каталога), иначе —
 * прежний legacy-переключатель по плоским полям. Без `jointAngles` поведение идентично прежнему.
 */
export function targetJointForJoint(joint: FullBodyJointKey, samples: TechniqueSample[]): number | null {
  const values: number[] = [];
  for (const s of samples) {
    const mapped = s.jointAngles?.[joint];
    const v = typeof mapped === 'number' && Number.isFinite(mapped) ? mapped : legacyJointAngle(s, joint);
    if (typeof v === 'number' && Number.isFinite(v)) values.push(v);
  }
  return values.length ? Math.min(...values) : null;
}

/** Расчёт пяти компонентов оценки 0–100 и итогового балла. */
export function computeTechniqueScore(
  exercise: ExerciseBiomechanicsConfig,
  samples: TechniqueSample[],
  opts: ScoreOptions = {},
): TechniqueScore {
  const discipline = opts.discipline ?? 'BODYBUILDING';
  const weights = scoringWeightsFor(discipline, exercise);
  const defects = detectTechniqueDefects(exercise, samples, opts);
  const plane = opts.planeView ?? 'SAGITTAL';
  const frontalValid = plane === 'FRONTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';
  const sagittalValid = plane === 'SAGITTAL' || plane === 'DIAGONAL' || plane === 'SIDE_FRONT';

  // 1. Траектория: RMS дрейфа; штраф −5 за каждый 1 см свыше допуска.
  const driftVals = samples.map((s) => Math.abs(s.barDriftCm));
  const rmsDrift = rms(driftVals);
  const trajTolerance = discipline === 'WEIGHTLIFTING' ? 3.5 : 2.5;
  let sTraj = 100;
  if (sagittalValid && rmsDrift > trajTolerance) sTraj = clamp(100 - 5 * (rmsDrift - trajTolerance), 0, 100);
  if (!sagittalValid && frontalValid) {
    // Во фронтальной плоскости траектория оценивается по перекосу грифа/асимметрии.
    const asym = Math.max(0, ...samples.map((s) => s.asymmetryPct ?? 0));
    sTraj = clamp(100 - Math.max(0, asym - 5) * 4, 0, 100);
  }

  // 2. Безопасность: старт 100 минус штрафы за найденные дефекты.
  let sSafety = 100;
  for (const d of defects) {
    if (d.code === 'EXCESSIVE_SHEAR') sSafety -= d.severity === 'danger' ? 22 : 14;
    else if (d.code === 'BUTT_WINK') sSafety -= d.severity === 'danger' ? 20 : 10;
    else if (d.code === 'KNEE_VALGUS') sSafety -= d.severity === 'danger' ? 18 : 10;
    else if (d.code === 'HEEL_LIFT') sSafety -= d.severity === 'danger' ? 15 : 8;
    else if (d.code === 'GOOD_MORNING') sSafety -= d.severity === 'danger' ? 16 : 8;
    else if (d.code === 'BAR_LOOP' || d.code === 'BAR_DRIFT') sSafety -= d.severity === 'danger' ? 8 : 4;
    else if (d.code === 'LATERAL_ASYMMETRY') sSafety -= d.severity === 'danger' ? 12 : 6;
    else if (d.code === 'SCAPULAR_ELEVATION' || d.code === 'ANKLE_PRONATION')
      sSafety -= d.severity === 'danger' ? 10 : 6;
    else if (
      d.code === 'NO_PARALLEL_DEPTH' ||
      d.code === 'BOUNCE' ||
      d.code === 'EARLY_ARM_BEND' ||
      d.code === 'PRESS_OUT'
    )
      sSafety -= 8;
  }
  if (opts.rehabActive) {
    // В режиме реабилитации любые опасные дефекты весят больше.
    const dangerCount = defects.filter((d) => d.severity === 'danger').length;
    sSafety -= dangerCount * 4;
  }
  sSafety = clamp(sSafety, 0, 100);

  // 3. ROM: достижение нормативного угла в нижней точке по active_joints.
  // Во фронтальной плоскости сагиттальные углы сгибания не измеряются (N/A) — компонент
  // не штрафуем и исключаем его вес из итогового балла (перенормировка остальных).
  let romNumerator = 0;
  let romDenominator = 0;
  for (const aj of exercise.active_joints) {
    const achievedMin = targetJointForJoint(aj.joint, samples);
    if (achievedMin == null) continue;
    const target = aj.target_bottom_deg ?? aj.min_deg;
    const deficit = Math.max(0, achievedMin - target);
    const scale = Math.max(15, Math.abs(aj.max_deg - target) * 0.35);
    const jointScore = clamp(100 * (1 - deficit / scale), 0, 100);
    const jointWeight = aj.joint === 'LUMBAR_L4_L5' ? 0.15 : 1;
    romNumerator += jointScore * jointWeight;
    romDenominator += jointWeight;
  }
  let sRom = !sagittalValid ? 100 : romDenominator > 0 ? romNumerator / romDenominator : 100;
  if (opts.lengthenedPartials) {
    // Lengthened Partials: верхний локаут не требуется, оцениваем растяжение в нижней точке.
    const depthSamples = samples.filter((s) => s.phasePct >= 35 && s.phasePct <= 65);
    const deepest = depthSamples.length ? Math.max(...depthSamples.map((s) => s.targetActivation ?? 0)) : 0;
    sRom = clamp(Math.max(sRom, 70 + deepest * 30), 0, 100);
  }
  void exercise.bb_profile.target_eccentric_sec;

  // 4. Распределение нагрузки: пиковое соотношение моментов ТБС/колено (или плечо/локоть для жимов).
  const peakHip = Math.max(0, ...samples.map((s) => s.hipMomentNm ?? 0));
  const peakKnee = Math.max(0, ...samples.map((s) => s.kneeMomentNm ?? 0));
  let sLoad = 100;
  if (peakKnee > 5 && peakHip > 5) {
    const ratio = peakHip / peakKnee;
    let lo = 0.4;
    let hi = 1.25;
    if (exercise.kinematic_model.pattern === 'hinge') {
      lo = 1.2;
      hi = 4.0;
    } else if (exercise.kinematic_model.pattern === 'lunge') {
      lo = 0.5;
      hi = 1.5;
    }
    if (ratio < lo) sLoad = clamp(100 - ((lo - ratio) / lo) * 60, 0, 100);
    else if (ratio > hi) sLoad = clamp(100 - ((ratio - hi) / hi) * 60, 0, 100);
  } else if (discipline === 'BODYBUILDING' && opts.targetBundleId) {
    const targetActive = samples.some((s) => s.targetActivation != null);
    if (targetActive) {
      const peakTarget = Math.max(0, ...samples.map((s) => s.targetActivation ?? 0));
      sLoad = clamp(60 + peakTarget * 40, 0, 100);
    }
  }
  // Если соотношение моментов ушло в Good Morning (ratio > 1.6 при приседе) — штраф.
  if (exercise.kinematic_model.pattern === 'squat' && peakKnee > 5 && peakHip / peakKnee > 1.5) {
    sLoad = clamp(sLoad - 15, 0, 100);
  }

  // 5. Темп и плавность.
  let sTempo = 100;
  const tempo = opts.tempo;
  if (tempo?.eccentricSec != null) {
    if (discipline === 'BODYBUILDING') {
      const [lo, hi] = exercise.bb_profile.target_eccentric_sec;
      if (tempo.eccentricSec < lo) sTempo -= Math.min(40, (lo - tempo.eccentricSec) * 25);
      if (tempo.eccentricSec > hi + 1) sTempo -= Math.min(25, (tempo.eccentricSec - hi) * 10);
    } else if (tempo.eccentricSec < 0.5) {
      sTempo -= 20;
    }
  }
  if (tempo?.bounceAccelMps2 != null && discipline === 'BODYBUILDING') {
    if (tempo.bounceAccelMps2 > exercise.bb_profile.bounce_accel_threshold_mps2) {
      sTempo -= Math.min(35, (tempo.bounceAccelMps2 - exercise.bb_profile.bounce_accel_threshold_mps2) * 8);
    }
  }
  if (tempo?.vibrationAtTurnaround != null) sTempo -= Math.min(30, tempo.vibrationAtTurnaround * 20);
  // Из выборки: равномерность вертикальной скорости в эксцентрике (фаза 0..50) и отсутствие «обвала».
  const eccSamples = samples.filter((s) => s.phasePct > 5 && s.phasePct < 45);
  if (eccSamples.length >= 3) {
    const vys = eccSamples.map((s) => s.barVyMps);
    const mean = vys.reduce((a, b) => a + b, 0) / vys.length;
    const sd = Math.sqrt(vys.reduce((a, b) => a + (b - mean) ** 2, 0) / vys.length);
    const cv = Math.abs(mean) > 1e-4 ? sd / Math.abs(mean) : 0;
    sTempo -= clamp((cv - 0.35) * 45, 0, 30);
    const peakEccAccel = Math.max(0, ...eccSamples.map((s) => s.barAyMps2 ?? 0));
    if (peakEccAccel > 9.5) sTempo -= 10; // свободное падение/рывок
  }
  // Вибрации в точке разворота (50%) по соседним фазам.
  const turn = samples.filter((s) => s.phasePct >= 45 && s.phasePct <= 55);
  if (turn.length >= 2) {
    const accs = turn.map((s) => s.barAyMps2 ?? 0);
    const range = Math.max(...accs) - Math.min(...accs);
    if (range > 12) sTempo -= Math.min(15, (range - 12) * 2);
  }
  sTempo = clamp(sTempo, 0, 100);

  const components: ScoreComponents = {
    trajectory: round1(sTraj),
    safety: round1(sSafety),
    rom: round1(sRom),
    loadDistribution: round1(sLoad),
    tempo: round1(sTempo),
  };
  const total = round1(clamp(scoreWeightedTotal(weights, components, sagittalValid), 0, 100));
  const grade: ScoreGrade = total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 65 ? 'C' : 'D';
  const verdict = buildCoachVerdict({ components, weights, defects, discipline, samples });
  const recommendations = buildRecommendations(defects, components, verdict);
  return { total, grade, components, weights, defects, verdict, recommendations, discipline };
}

/** Взвешенная сумма компонентов; при недоступности сагиттальной амплитуды её вес исключается. */
function scoreWeightedTotal(weights: ScoreComponents, c: ScoreComponents, sagittalValid: boolean): number {
  if (sagittalValid) {
    return (
      weights.trajectory * c.trajectory +
      weights.safety * c.safety +
      weights.rom * c.rom +
      weights.loadDistribution * c.loadDistribution +
      weights.tempo * c.tempo
    );
  }
  const rest = weights.trajectory + weights.safety + weights.loadDistribution + weights.tempo;
  if (rest <= 1e-6) return c.safety;
  return (
    (weights.trajectory * c.trajectory +
      weights.safety * c.safety +
      weights.loadDistribution * c.loadDistribution +
      weights.tempo * c.tempo) /
    rest
  );
}

/** Детерминированный «Вердикт тренера»: плюс, точка потерь, одно практическое кью. */
export function buildCoachVerdict(input: {
  components: ScoreComponents;
  weights: ScoreComponents;
  defects: DetectedDefect[];
  discipline: DisciplineProfile;
  samples?: TechniqueSample[];
}): CoachVerdict {
  const { components, defects, discipline } = input;
  const entries: Array<[keyof ScoreComponents, number, string]> = [
    [
      'trajectory',
      components.trajectory,
      discipline === 'WEIGHTLIFTING'
        ? 'Стабильная S-траектория грифа без лишней петли'
        : 'Стабильная вертикальная траектория грифа',
    ],
    ['safety', components.safety, 'Безопасная геометрия суставов и контролируемая осевая нагрузка'],
    ['rom', components.rom, 'Полная целевая амплитуда в нижней точке'],
    ['loadDistribution', components.loadDistribution, 'Правильный баланс моментов ТБС/колено под профиль упражнения'],
    ['tempo', components.tempo, 'Контролируемый темп без паразитных вибраций'],
  ];
  const best = [...entries].sort((a, b) => b[1] - a[1])[0];
  const worst = [...entries].sort((a, b) => a[1] - b[1])[0];
  const danger = defects.find((d) => d.severity === 'danger') ?? defects[0];
  let lossText: string;
  let cue: string;
  if (danger) {
    lossText = `${danger.message} (${danger.cue.toLowerCase()})`;
    cue = danger.cue;
  } else if (worst[1] < 88) {
    lossText = `Потери в компоненте «${labelForComponent(worst[0])}»: ${Math.round(worst[1])}/100`;
    cue = cueForComponent(worst[0], components, styleForDiscipline(discipline));
  } else {
    lossText = 'Явных потерь нет — резерв в тонкой настройке техники и темпа';
    cue = cueForComponent(worst[0], components, styleForDiscipline(discipline));
  }
  const plusText =
    best[1] >= 70 ? `${best[2]} (${Math.round(best[1])}/100)` : 'Базовая техника выполнена без критических нарушений';
  return { plus: plusText, loss: lossText, cue };
}

function labelForComponent(c: keyof ScoreComponents): string {
  switch (c) {
    case 'trajectory':
      return 'траектория';
    case 'safety':
      return 'безопасность';
    case 'rom':
      return 'амплитуда';
    case 'loadDistribution':
      return 'распределение нагрузки';
    case 'tempo':
      return 'темп';
  }
}

function styleForDiscipline(d: DisciplineProfile): string {
  return d === 'BODYBUILDING' ? 'bb' : d === 'POWERLIFTING' ? 'pl' : 'wl';
}

function cueForComponent(c: keyof ScoreComponents, components: ScoreComponents, style: string): string {
  switch (c) {
    case 'trajectory':
      return style === 'wl'
        ? 'Убери горизонтальный вылет после контакта — веди гриф вдоль бёдер'
        : 'Держи гриф над серединой стопы на всей амплитуде';
    case 'safety':
      return 'Разгрузи опасный сустав: проверь постановку, глубину и темп';
    case 'rom':
      return 'Добавь контролируемую глубину до целевого угла без потери нейтрального таза';
    case 'loadDistribution':
      return 'Перераспредели нагрузку: начни движение целевым суставом, не «сбрасывай» на поясницу';
    case 'tempo':
      return components.tempo < 60
        ? 'Гаси инерцию и держи паузу 0.5–1 с в нижней точке'
        : 'Сохрани темп: 2–4 с эксцентрика и пауза в растяжении';
  }
}

function buildRecommendations(defects: DetectedDefect[], components: ScoreComponents, verdict: CoachVerdict): string[] {
  const out: string[] = [];
  for (const d of defects) {
    if (d.phasePct != null)
      out.push(`${d.phasePct}%: ${d.cue}${d.timestampMs != null ? ` (${Math.round(d.timestampMs)} мс)` : ''}`);
    else out.push(d.cue);
  }
  if (components.rom < 85) out.push('Увеличь целевую глубину (или проверь мобильность голеностопа/ТБС в Safe Zone)');
  if (components.trajectory < 85) out.push('Сделай 2–3 подхода с паузой у середины стопы и темпом 3-1-1');
  if (!out.length) out.push(verdict.cue);
  return Array.from(new Set(out)).slice(0, 8);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

// ── Детектор утечек кинетической цепи (ТЗ §6.2 п.10) ───────────────────────

export type KineticChainDirection = 'ASCENDING' | 'DESCENDING' | 'CORE_BRACE';

export interface KineticChainFrameLike {
  phasePct?: number;
  heelLiftCm?: number | null;
  kneeValgusDeg?: number | null;
  lumbarDeltaDeg?: number | null;
  trunkFromVerticalDeg?: number | null;
  barDriftCm?: number | null;
  barXCm?: number | null;
  shearN?: number | null;
  asymmetryPct?: number | null;
  elbowDeg?: number | null;
  shoulderDeg?: number | null;
  dynamics?: { l4l5?: { shearN?: number | null; compressionN?: number | null } } | null;
  angles?: {
    ELBOW?: number | null;
    SHOULDER?: number | null;
    HIP?: number | null;
    KNEE?: number | null;
    ANKLE?: number | null;
  } | null;
  fullBodyMetrics?: {
    headTiltDeg?: number | null;
    shoulderTiltDeg?: number | null;
    pelvicTiltDeg?: number | null;
    trunkLateralLeanDeg?: number | null;
    kneeAsymmetryDeg?: number | null;
    hipAsymmetryDeg?: number | null;
  } | null;
}

export interface KineticChainLeak {
  id: string;
  direction: KineticChainDirection;
  rootCauseJoint:
    'ANKLE' | 'KNEE' | 'HIP' | 'LUMBAR' | 'CORE' | 'THORACIC' | 'CERVICAL' | 'SHOULDER' | 'ELBOW' | 'WRIST';
  cascadeChain: string[];
  cascadeChainRu: string[];
  cascadeChainEn: string[];
  severity: 'warning' | 'danger';
  defectCodes: DefectCode[];
  titleRu: string;
  titleEn: string;
  rootCauseRu: string;
  rootCauseEn: string;
  chainRu: string;
  chainEn: string;
  evidenceRu: string;
  evidenceEn: string;
  cueRu: string;
  cueEn: string;
}

function maxFinite(values: Array<number | null | undefined>, abs = false): number {
  let out = 0;
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const x = abs ? Math.abs(v) : v;
    if (x > out) out = x;
  }
  return out;
}

/**
 * Детерминированный детектор утечек кинетической цепи (ТЗ §6.2 п.10):
 *  - восходящий каскад (стопа/пятка → вальгус колена → сдвиг таза → сдвиг L4–L5);
 *  - стержневой коллапс (потеря внутрибрюшного давления/брайсинга → Butt Wink/Good Morning → утечка силы на гриф);
 *  - нисходящий каскад (шея/грудной отдел → плечо/отведение локтей → предплечье/кисть/траектория).
 * Входы совместимы и с `TechniqueSample[]`, и с `CvTelemetryFrame[]`; не мутирует входы.
 */
export function detectKineticChainLeaks(
  frames: ReadonlyArray<KineticChainFrameLike> | null | undefined,
  defects: ReadonlyArray<DetectedDefect> | null | undefined,
  exercise?: Pick<ExerciseBiomechanicsConfig, 'slug' | 'error_rules' | 'kinematic_model'> | null,
): KineticChainLeak[] {
  const list = Array.isArray(frames) ? frames : [];
  const defs = Array.isArray(defects) ? defects : [];
  if (list.length === 0 && defs.length === 0) return [];

  const rules = exercise?.error_rules;
  const heelThr = rules?.heel_lift_max_cm ?? 1.5;
  const valgusThr = rules?.knee_valgus_max_deg ?? 5;
  const buttWinkThr = rules?.butt_wink_delta_deg ?? 7.5;
  const shearThr = rules?.max_shear_force_newtons ?? 1800;
  const driftThr = rules?.bar_drift_max_cm ?? 4;
  const pattern = (exercise?.kinematic_model?.pattern ?? '').toLowerCase();

  const hasCode = (c: DefectCode) => defs.some((d) => d.code === c);
  const dangerCode = (c: DefectCode) => defs.some((d) => d.code === c && d.severity === 'danger');

  const maxHeel = maxFinite(list.map((f) => f.heelLiftCm));
  const maxValgus = maxFinite(list.map((f) => f.kneeValgusDeg));
  const maxLumbar = maxFinite(
    list.map((f) => f.lumbarDeltaDeg),
    true,
  );
  const maxShear = maxFinite(list.map((f) => f.shearN ?? f.dynamics?.l4l5?.shearN));
  const maxAsym = maxFinite(list.map((f) => f.asymmetryPct ?? f.fullBodyMetrics?.kneeAsymmetryDeg));
  const maxPelvic = maxFinite(
    list.map((f) => f.fullBodyMetrics?.pelvicTiltDeg),
    true,
  );
  const maxShoulderTilt = maxFinite(
    list.map((f) => f.fullBodyMetrics?.shoulderTiltDeg),
    true,
  );
  const maxHeadTilt = maxFinite(
    list.map((f) => f.fullBodyMetrics?.headTiltDeg),
    true,
  );
  const maxTrunkLat = maxFinite(
    list.map((f) => f.fullBodyMetrics?.trunkLateralLeanDeg),
    true,
  );
  const barDrifts = list.map((f) => f.barDriftCm ?? f.barXCm);
  const barFinite = barDrifts.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const barSpread =
    barFinite.length >= 2 ? Math.max(...barFinite) - Math.min(...barFinite) : maxFinite(barDrifts, true);
  const trunks = list
    .map((f) => f.trunkFromVerticalDeg)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const trunkRange = trunks.length >= 2 ? Math.max(...trunks) - Math.min(...trunks) : 0;

  const leaks: KineticChainLeak[] = [];

  // 1. Восходящий каскад: пятка/голеностоп/пронация → колено → таз → L4–L5.
  const heelLeak = hasCode('HEEL_LIFT') || hasCode('ANKLE_PRONATION') || maxHeel > heelThr;
  const valgusLeak = hasCode('KNEE_VALGUS') || maxValgus > valgusThr;
  const hipLeak = hasCode('LATERAL_ASYMMETRY') || hasCode('GOOD_MORNING') || maxPelvic > 4 || maxAsym > 8;
  const lumbarLeak =
    hasCode('BUTT_WINK') || hasCode('EXCESSIVE_SHEAR') || maxLumbar > buttWinkThr || maxShear > shearThr;

  if (heelLeak && (valgusLeak || hipLeak || lumbarLeak || barSpread > driftThr)) {
    const chainRu = ['Пятка/голеностоп'];
    const chainEn = ['Ankle/heel'];
    const chain = ['ANKLE'];
    const codes: DefectCode[] = [];
    if (hasCode('HEEL_LIFT')) codes.push('HEEL_LIFT');
    if (valgusLeak) {
      chain.push('KNEE_VALGUS');
      chainRu.push('Вальгус колена');
      chainEn.push('Knee valgus');
      if (hasCode('KNEE_VALGUS')) codes.push('KNEE_VALGUS');
    }
    if (hipLeak) {
      chain.push('HIP_SHIFT');
      chainRu.push('Сдвиг/перекос таза');
      chainEn.push('Hip shift');
      if (hasCode('GOOD_MORNING')) codes.push('GOOD_MORNING');
      if (hasCode('LATERAL_ASYMMETRY')) codes.push('LATERAL_ASYMMETRY');
    }
    if (lumbarLeak) {
      chain.push('LUMBAR_SHEAR');
      chainRu.push('Сдвиг L4–L5');
      chainEn.push('L4–L5 shear');
      if (hasCode('BUTT_WINK')) codes.push('BUTT_WINK');
      if (hasCode('EXCESSIVE_SHEAR')) codes.push('EXCESSIVE_SHEAR');
    }
    if (!lumbarLeak && barSpread > driftThr) {
      chain.push('BAR_DRIFT');
      chainRu.push('Дрейф грифа');
      chainEn.push('Bar drift');
      if (hasCode('BAR_DRIFT')) codes.push('BAR_DRIFT');
    }
    const sev: 'warning' | 'danger' =
      dangerCode('HEEL_LIFT') || dangerCode('EXCESSIVE_SHEAR') || maxHeel > heelThr * 2 ? 'danger' : 'warning';
    leaks.push({
      id: 'ascending_ankle_chain',
      direction: 'ASCENDING',
      rootCauseJoint: 'ANKLE',
      cascadeChain: chain,
      cascadeChainRu: chainRu,
      cascadeChainEn: chainEn,
      severity: sev,
      defectCodes: codes,
      titleRu: 'Восходящая утечка от стопы/голеностопа',
      titleEn: 'Ascending ankle/heel kinetic leak',
      rootCauseRu: 'Первопричина: отрыв пятки / дефицит дорсифлексии',
      rootCauseEn: 'Root cause: heel lift / limited dorsiflexion',
      chainRu: chainRu.join(' → '),
      chainEn: chainEn.join(' → '),
      evidenceRu: `пятка ${round1(maxHeel)} см${maxValgus > 0 ? `, вальгус ${round1(maxValgus)}°` : ''}${maxShear > 0 ? `, сдвиг L4–L5 ${Math.round(maxShear)} Н` : ''}`,
      evidenceEn: `heel ${round1(maxHeel)} cm${maxValgus > 0 ? `, valgus ${round1(maxValgus)}°` : ''}${maxShear > 0 ? `, L4–L5 shear ${Math.round(maxShear)} N` : ''}`,
      cueRu: 'Прижми трипод стопы (или добавь каблук 1–2 см) и работай над дорсифлексией — это уберёт цепочку вверх',
      cueEn: 'Root the tripod foot (or add 1–2 cm heel lift) and build ankle dorsiflexion to stop the upward cascade',
    });
  } else if (valgusLeak && (hipLeak || lumbarLeak || maxAsym > 6)) {
    const chain = ['KNEE_VALGUS'];
    const chainRu = ['Вальгус колена'];
    const chainEn = ['Knee valgus'];
    const codes: DefectCode[] = [];
    if (hasCode('KNEE_VALGUS')) codes.push('KNEE_VALGUS');
    if (hipLeak) {
      chain.push('HIP_SHIFT');
      chainRu.push('Сдвиг/перекос таза');
      chainEn.push('Hip shift');
      if (hasCode('LATERAL_ASYMMETRY')) codes.push('LATERAL_ASYMMETRY');
    }
    if (lumbarLeak) {
      chain.push('LUMBAR_SHEAR');
      chainRu.push('Сдвиг L4–L5');
      chainEn.push('L4–L5 shear');
      if (hasCode('EXCESSIVE_SHEAR')) codes.push('EXCESSIVE_SHEAR');
    }
    const sev: 'warning' | 'danger' =
      dangerCode('KNEE_VALGUS') || dangerCode('EXCESSIVE_SHEAR') || maxValgus > valgusThr + 4 ? 'danger' : 'warning';
    leaks.push({
      id: 'ascending_knee_valgus_chain',
      direction: 'ASCENDING',
      rootCauseJoint: 'KNEE',
      cascadeChain: chain,
      cascadeChainRu: chainRu,
      cascadeChainEn: chainEn,
      severity: sev,
      defectCodes: codes,
      titleRu: 'Восходящая утечка через вальгус колена',
      titleEn: 'Ascending knee-valgus kinetic leak',
      rootCauseRu: 'Первопричина: медиальный завал колена',
      rootCauseEn: 'Root cause: medial knee collapse (valgus)',
      chainRu: chainRu.join(' → '),
      chainEn: chainEn.join(' → '),
      evidenceRu: `вальгус ${round1(maxValgus)}°${maxAsym > 0 ? `, асимметрия ${round1(maxAsym)}%` : ''}`,
      evidenceEn: `valgus ${round1(maxValgus)}°${maxAsym > 0 ? `, asymmetry ${round1(maxAsym)}%` : ''}`,
      cueRu: 'Раскрывай колени наружу по линии носков и включай среднюю ягодичную на подъёме',
      cueEn: 'Drive knees out over toes and cue glute medius stability through the ascent',
    });
  }

  // 2. Стержневой коллапс (Core / Bracing): потеря жёсткости корпуса под нагрузкой.
  const coreTriggers = [
    hasCode('BUTT_WINK') || maxLumbar > buttWinkThr,
    hasCode('GOOD_MORNING'),
    hasCode('EXCESSIVE_SHEAR') || maxShear > shearThr,
    hasCode('BOUNCE'),
    maxTrunkLat > 5 && (maxPelvic > 4 || barSpread > driftThr),
  ].filter(Boolean).length;

  if (coreTriggers >= 2) {
    const chain = ['CORE_BRACE'];
    const chainRu = ['Потеря брайсинга кора'];
    const chainEn = ['Core brace collapse'];
    const codes: DefectCode[] = [];
    if (hasCode('BUTT_WINK')) {
      chain.push('LUMBAR_FLEXION');
      chainRu.push('Клевок таза (Butt Wink)');
      chainEn.push('Butt wink');
      codes.push('BUTT_WINK');
    }
    if (hasCode('GOOD_MORNING')) {
      chain.push('EARLY_HIP_RISE');
      chainRu.push('Ранний подъём таза');
      chainEn.push('Early hip rise');
      codes.push('GOOD_MORNING');
    }
    if (hasCode('EXCESSIVE_SHEAR') || maxShear > shearThr) {
      chain.push('LUMBAR_SHEAR');
      chainRu.push('Пиковый сдвиг L4–L5');
      chainEn.push('Peak L4–L5 shear');
      if (hasCode('EXCESSIVE_SHEAR')) codes.push('EXCESSIVE_SHEAR');
    }
    if (hasCode('BAR_DRIFT') || barSpread > driftThr) {
      chain.push('BAR_DRIFT');
      chainRu.push('Дрейф грифа');
      chainEn.push('Bar drift');
      if (hasCode('BAR_DRIFT')) codes.push('BAR_DRIFT');
    }
    const sev: 'warning' | 'danger' =
      dangerCode('EXCESSIVE_SHEAR') || dangerCode('BUTT_WINK') || dangerCode('GOOD_MORNING') ? 'danger' : 'warning';
    leaks.push({
      id: 'core_brace_cascade',
      direction: 'CORE_BRACE',
      rootCauseJoint: 'CORE',
      cascadeChain: chain,
      cascadeChainRu: chainRu,
      cascadeChainEn: chainEn,
      severity: sev,
      defectCodes: codes,
      titleRu: 'Стержневая утечка (брайсинг кора)',
      titleEn: 'Core-brace kinetic leak',
      rootCauseRu: 'Первопричина: потеря жёсткости корпуса (360° brace)',
      rootCauseEn: 'Root cause: loss of 360° trunk bracing',
      chainRu: chainRu.join(' → '),
      chainEn: chainEn.join(' → '),
      evidenceRu: `L4–L5 Δ${round1(maxLumbar)}°, сдвиг ${Math.round(maxShear)} Н, разброс грифа ${round1(barSpread)} см`,
      evidenceEn: `L4–L5 Δ${round1(maxLumbar)}°, shear ${Math.round(maxShear)} N, bar drift ${round1(barSpread)} cm`,
      cueRu: 'Сделай 360° вдох в пояс/живот до старта, зафиксируй рёбра над тазом и гаси отбив в нижней точке',
      cueEn: 'Take a 360° brace before initiating, stack ribs over pelvis, and eliminate bounce at the bottom',
    });
  }

  // 3. Нисходящий каскад: шея/грудной отдел → лопатки/плечо/локти → кисть/траектория.
  const upperDefect =
    hasCode('EARLY_ARM_BEND') || hasCode('PRESS_OUT') || hasCode('BAR_LOOP') || hasCode('SCAPULAR_ELEVATION');
  const upperPattern = pattern === 'press' || pattern === 'pull' || pattern === 'olympic' || upperDefect;
  const upperTilt = maxHeadTilt > 8 || maxShoulderTilt > 5 || (upperPattern && trunkRange > 12);
  if (
    (upperTilt && (upperDefect || barSpread > driftThr || hasCode('BAR_DRIFT'))) ||
    (upperDefect && barSpread > driftThr * 0.8)
  ) {
    const chain = [maxHeadTilt > 8 ? 'CERVICAL' : 'THORACIC'];
    const chainRu = [maxHeadTilt > 8 ? 'Перекос/гиперэкстензия шеи' : 'Грудной отдел/перекос плеч'];
    const chainEn = [maxHeadTilt > 8 ? 'Cervical tilt/extension' : 'Thoracic / shoulder tilt'];
    const codes: DefectCode[] = [];
    if (hasCode('EARLY_ARM_BEND')) {
      chain.push('ELBOW_EARLY_BEND');
      chainRu.push('Раннее сгибание рук');
      chainEn.push('Early arm bend');
      codes.push('EARLY_ARM_BEND');
    } else if (hasCode('PRESS_OUT')) {
      chain.push('ELBOW_PRESS_OUT');
      chainRu.push('Нестабильный дожим локтей');
      chainEn.push('Elbow press-out');
      codes.push('PRESS_OUT');
    } else {
      chain.push('SHOULDER_ELBOW_FLARE');
      chainRu.push('Компенсация плеча/локтей');
      chainEn.push('Shoulder/elbow flare');
    }
    if (hasCode('BAR_LOOP') || hasCode('BAR_DRIFT') || barSpread > driftThr) {
      chain.push('WRIST_BAR_PATH');
      chainRu.push('Смещение кисти/траектории грифа');
      chainEn.push('Wrist stack / bar loop');
      if (hasCode('BAR_LOOP')) codes.push('BAR_LOOP');
      if (hasCode('BAR_DRIFT')) codes.push('BAR_DRIFT');
    }
    const sev: 'warning' | 'danger' =
      dangerCode('BAR_LOOP') || dangerCode('PRESS_OUT') || dangerCode('BAR_DRIFT') ? 'danger' : 'warning';
    leaks.push({
      id: 'descending_upper_chain',
      direction: 'DESCENDING',
      rootCauseJoint: maxHeadTilt > 8 ? 'CERVICAL' : 'THORACIC',
      cascadeChain: chain,
      cascadeChainRu: chainRu,
      cascadeChainEn: chainEn,
      severity: sev,
      defectCodes: codes,
      titleRu: 'Нисходящая утечка верхнего пояса',
      titleEn: 'Descending upper-chain kinetic leak',
      rootCauseRu:
        maxHeadTilt > 8
          ? 'Первопричина: нарушение положения головы/шеи'
          : 'Первопричина: потеря стабильности грудного отдела/лопаток',
      rootCauseEn:
        maxHeadTilt > 8 ? 'Root cause: cervical misalignment' : 'Root cause: thoracic / scapular instability',
      chainRu: chainRu.join(' → '),
      chainEn: chainEn.join(' → '),
      evidenceRu: `плечи Δ${round1(maxShoulderTilt)}°, шея Δ${round1(maxHeadTilt)}°, гриф ${round1(barSpread)} см`,
      evidenceEn: `shoulders Δ${round1(maxShoulderTilt)}°, head Δ${round1(maxHeadTilt)}°, bar ${round1(barSpread)} cm`,
      cueRu: 'Выровняй взгляд (нейтральная шея), сведи и опусти лопатки, держи предплечье строго под грифом',
      cueEn: 'Keep neck neutral, pack scapulae down and back, and stack wrists/forearms directly under the bar',
    });
  }

  const dirOrder: Record<KineticChainDirection, number> = { ASCENDING: 0, CORE_BRACE: 1, DESCENDING: 2 };
  leaks.sort((a, b) => {
    const s = (a.severity === 'danger' ? 0 : 1) - (b.severity === 'danger' ? 0 : 1);
    if (s !== 0) return s;
    return dirOrder[a.direction] - dirOrder[b.direction];
  });
  return leaks;
}
