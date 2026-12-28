/**
 * anthropometry.ts — антропометрические регрессии Winter (2009) и de Leva (1996),
 * массы/центры масс/моменты инерции сегментов, общий центр масс системы «тело + снаряд».
 * Все таблицы детерминированы; доли масс нормируются на 1.0.
 */
import type { Anthropometry, Sex, Vec2 } from './types';

export const GRAVITY = 9.80665;

/**
 * Параметры сегмента по de Leva (1996), Table 4, p. 1228
 * (DOI 10.1016/0021-9290(95)00178-6, PMID 8872282).
 *
 * Оси (важно): статья de Leva НЕ задаёт x/y/z; колонки называются Sagittal r
 * (ось передне-задняя, AP), Transverse r (медиолатеральная ось ML — ось вращения
 * в сагиттальной плоскости) и Longitudinal r (вдоль сегмента). В нашем 2D-движке
 * x–y — сагиттальная плоскость, ось вращения z = медиолатеральная, поэтому:
 * - `gyrationRatio` = de Leva **Transverse r** (ML; используется в `segmentInertiaKgM2`
 *   и всей 2D-динамике);
 * - `sagittalAxisGyrationRatio` = de Leva **Sagittal r** (AP);
 * - `longitudinalGyrationRatio` = de Leva **Longitudinal r** (вдоль сегмента).
 * Направления осей в статье формально не зафиксированы (стандартное анатомическое
 * прочтение); полный триплет сохранён, чтобы не терять данные Table 4.
 */
export interface SegmentInertiaSpec {
  /** Доля массы тела. */
  massFraction: number;
  /** Положение ЦМ вдоль сегмента от проксимального конца (доля длины). */
  comRatio: number;
  /** Радиус инерции относительно медиолатеральной оси (de Leva Transverse r; доля длины сегмента) — ось вращения z в сагиттальной плоскости x–y. */
  gyrationRatio: number;
  /** Радиус инерции относительно передне-задней оси (de Leva Sagittal r, AP; доля длины сегмента). */
  sagittalAxisGyrationRatio: number;
  /** Радиус инерции относительно продольной оси сегмента (de Leva Longitudinal r; доля длины сегмента). */
  longitudinalGyrationRatio: number;
}

/**
 * de Leva (1996), Table 4, p. 1228 (DOI 10.1016/0021-9290(95)00178-6, PMID 8872282).
 * Значения M / F: масса (% массы тела, доля), CM (% длины от origin строки Table 4),
 * радиусы инерции (доли длины сегмента; порядок полей: Transverse→gyrationRatio,
 * Sagittal→sagittalAxisGyrationRatio, Longitudinal→longitudinalGyrationRatio).
 *
 * Выбор строк Table 4 под landmark-схему модели (точки в кадре full-body.ts):
 * - head: VERT→CERV (альтернативная строка; радиус инерции головы считается при
 *   антропометрической длине 0.13H ≈ VERT→CERV 0.14H; ЦМ головы в кадрах `full-body.ts` —
 *   по landmark-прокси CRANIO_CERVICAL→ATLANTO_AXIAL (длина 0.04H), `comRatio` применяется
 *   именно к этому прокси-отрезку, а не к полной длине головы);
 * - trunk: CERV→MIDH (альтернативная строка; de Leva origin = CERV, а в модели
 *   prox = SACROILIAC ≈ MIDH ⇒ comRatio = 1 − CM_from_CERV);
 * - upperArm: SJC→EJC (основная); forearm: EJC→WJC (основная);
 * - hand: WJC→DAC3 (альтернативная строка; модель WRIST→FINGER_DIP, длина 0.10H,
 *   что ближе к WJC→DAC3, чем к WJC→MET3);
 * - thigh: HJC→KJC, shank: KJC→LMAL, foot: HEEL→TTIP (основные).
 *
 * Суммы долей массы (с учётом двусторонних сегментов):
 * MALE = 6.94 + 43.46 + 2*(2.71+1.62+0.61) + 2*(14.16+4.33+1.37) = 100.00%;
 * FEMALE = 6.68 + 42.57 + 2*(2.55+1.38+0.56) + 2*(14.78+4.81+1.29) = 99.99%
 * (нормируется `normalizedBodyFractions`).
 */
export const DE_LEVA_BODY: Record<Sex, Record<string, SegmentInertiaSpec>> = {
  MALE: {
    // head VERT→CERV: 6.94%, 50.02, Sag 30.3, Trans 31.5, Long 26.1
    head: {
      massFraction: 0.0694,
      comRatio: 0.5002,
      gyrationRatio: 0.315,
      sagittalAxisGyrationRatio: 0.303,
      longitudinalGyrationRatio: 0.261,
    },
    // trunk CERV→MIDH: 43.46%, 51.38, Sag 32.8, Trans 30.6, Long 16.9; origin перевёрнут: 1 − 0.5138
    trunk: {
      massFraction: 0.4346,
      comRatio: 0.4862,
      gyrationRatio: 0.306,
      sagittalAxisGyrationRatio: 0.328,
      longitudinalGyrationRatio: 0.169,
    },
    // upperArm SJC→EJC: 2.71%, 57.72, Sag 28.5, Trans 26.9, Long 15.8
    upperArm: {
      massFraction: 0.0271,
      comRatio: 0.5772,
      gyrationRatio: 0.269,
      sagittalAxisGyrationRatio: 0.285,
      longitudinalGyrationRatio: 0.158,
    },
    // forearm EJC→WJC: 1.62%, 45.74, Sag 27.6, Trans 26.5, Long 12.1
    forearm: {
      massFraction: 0.0162,
      comRatio: 0.4574,
      gyrationRatio: 0.265,
      sagittalAxisGyrationRatio: 0.276,
      longitudinalGyrationRatio: 0.121,
    },
    // hand WJC→DAC3: 0.61%, 36.24, Sag 28.8, Trans 23.5, Long 18.4
    hand: {
      massFraction: 0.0061,
      comRatio: 0.3624,
      gyrationRatio: 0.235,
      sagittalAxisGyrationRatio: 0.288,
      longitudinalGyrationRatio: 0.184,
    },
    // thigh HJC→KJC: 14.16%, 40.95, Sag 32.9, Trans 32.9, Long 14.9
    thigh: {
      massFraction: 0.1416,
      comRatio: 0.4095,
      gyrationRatio: 0.329,
      sagittalAxisGyrationRatio: 0.329,
      longitudinalGyrationRatio: 0.149,
    },
    // shank KJC→LMAL: 4.33%, 44.59, Sag 25.5, Trans 24.9, Long 10.3
    shank: {
      massFraction: 0.0433,
      comRatio: 0.4459,
      gyrationRatio: 0.249,
      sagittalAxisGyrationRatio: 0.255,
      longitudinalGyrationRatio: 0.103,
    },
    // foot HEEL→TTIP: 1.37%, 44.15, Sag 25.7, Trans 24.5, Long 12.4
    foot: {
      massFraction: 0.0137,
      comRatio: 0.4415,
      gyrationRatio: 0.245,
      sagittalAxisGyrationRatio: 0.257,
      longitudinalGyrationRatio: 0.124,
    },
  },
  FEMALE: {
    // head VERT→CERV: 6.68%, 48.41, Sag 27.1, Trans 29.5, Long 26.1
    head: {
      massFraction: 0.0668,
      comRatio: 0.4841,
      gyrationRatio: 0.295,
      sagittalAxisGyrationRatio: 0.271,
      longitudinalGyrationRatio: 0.261,
    },
    // trunk CERV→MIDH: 42.57%, 49.64, Sag 30.7, Trans 29.2, Long 14.7; origin перевёрнут: 1 − 0.4964
    trunk: {
      massFraction: 0.4257,
      comRatio: 0.5036,
      gyrationRatio: 0.292,
      sagittalAxisGyrationRatio: 0.307,
      longitudinalGyrationRatio: 0.147,
    },
    // upperArm SJC→EJC: 2.55%, 57.54, Sag 27.8, Trans 26.0, Long 14.8
    upperArm: {
      massFraction: 0.0255,
      comRatio: 0.5754,
      gyrationRatio: 0.26,
      sagittalAxisGyrationRatio: 0.278,
      longitudinalGyrationRatio: 0.148,
    },
    // forearm EJC→WJC: 1.38%, 45.59, Sag 26.1, Trans 25.7, Long 9.4
    forearm: {
      massFraction: 0.0138,
      comRatio: 0.4559,
      gyrationRatio: 0.257,
      sagittalAxisGyrationRatio: 0.261,
      longitudinalGyrationRatio: 0.094,
    },
    // hand WJC→DAC3: 0.56%, 34.27, Sag 24.4, Trans 20.8, Long 15.4
    hand: {
      massFraction: 0.0056,
      comRatio: 0.3427,
      gyrationRatio: 0.208,
      sagittalAxisGyrationRatio: 0.244,
      longitudinalGyrationRatio: 0.154,
    },
    // thigh HJC→KJC: 14.78%, 36.12, Sag 36.9, Trans 36.4, Long 16.2
    thigh: {
      massFraction: 0.1478,
      comRatio: 0.3612,
      gyrationRatio: 0.364,
      sagittalAxisGyrationRatio: 0.369,
      longitudinalGyrationRatio: 0.162,
    },
    // shank KJC→LMAL: 4.81%, 44.16, Sag 27.1, Trans 26.7, Long 9.3
    shank: {
      massFraction: 0.0481,
      comRatio: 0.4416,
      gyrationRatio: 0.267,
      sagittalAxisGyrationRatio: 0.271,
      longitudinalGyrationRatio: 0.093,
    },
    // foot HEEL→TTIP: 1.29%, 40.14, Sag 29.9, Trans 27.9, Long 13.9
    foot: {
      massFraction: 0.0129,
      comRatio: 0.4014,
      gyrationRatio: 0.279,
      sagittalAxisGyrationRatio: 0.299,
      longitudinalGyrationRatio: 0.139,
    },
  },
};

/** Sub-trunk сегмент de Leva: параметры + точки строки Table 4. */
export interface TrunkPartInertiaSpec extends SegmentInertiaSpec {
  /** Проксимальная → дистальная точки сегмента в de Leva (Table 4, p. 1228). */
  endpoints: 'SUPR→XYPH' | 'XYPH→OMPH' | 'OMPH→MIDH';
}

/**
 * Sub-trunk сегменты de Leva (1996), Table 4, p. 1228 (UPT/MPT/LPT, основные строки):
 * UPT SUPR→XYPH, MPT XYPH→OMPH, LPT OMPH→MIDH; comRatio — от origin строки
 * (SUPR / XYPH / OMPH), gyrationRatio = Transverse r (ML), sagittalAxis = Sagittal r (AP),
 * longitudinal = Longitudinal r. Суммы масс sub-trunk = масса trunk: MALE 43.46%, FEMALE 42.57%.
 *
 * Сохранены как источник Table 4, но НЕ используются для строк динамики:
 * в кадре нет landmark-геометрии XYPH/OMPH, а честная дистальная цепь позвоночника
 * требует двусторонних нагрузок рук (шейный/грудной/поясничный отделы не добавляются).
 */
export const DE_LEVA_TRUNK_PARTS: Record<Sex, Record<'upper' | 'middle' | 'lower', TrunkPartInertiaSpec>> = {
  MALE: {
    // UPT SUPR→XYPH: 15.96%, 29.99, Sag 71.6, Trans 45.4, Long 65.9
    upper: {
      massFraction: 0.1596,
      comRatio: 0.2999,
      gyrationRatio: 0.454,
      sagittalAxisGyrationRatio: 0.716,
      longitudinalGyrationRatio: 0.659,
      endpoints: 'SUPR→XYPH',
    },
    // MPT XYPH→OMPH: 16.33%, 45.02, Sag 48.2, Trans 38.3, Long 46.8
    middle: {
      massFraction: 0.1633,
      comRatio: 0.4502,
      gyrationRatio: 0.383,
      sagittalAxisGyrationRatio: 0.482,
      longitudinalGyrationRatio: 0.468,
      endpoints: 'XYPH→OMPH',
    },
    // LPT OMPH→MIDH: 11.17%, 61.15, Sag 61.5, Trans 55.1, Long 58.7
    lower: {
      massFraction: 0.1117,
      comRatio: 0.6115,
      gyrationRatio: 0.551,
      sagittalAxisGyrationRatio: 0.615,
      longitudinalGyrationRatio: 0.587,
      endpoints: 'OMPH→MIDH',
    },
  },
  FEMALE: {
    // UPT SUPR→XYPH: 15.45%, 20.77, Sag 74.6, Trans 50.2, Long 71.8
    upper: {
      massFraction: 0.1545,
      comRatio: 0.2077,
      gyrationRatio: 0.502,
      sagittalAxisGyrationRatio: 0.746,
      longitudinalGyrationRatio: 0.718,
      endpoints: 'SUPR→XYPH',
    },
    // MPT XYPH→OMPH: 14.65%, 45.12, Sag 43.3, Trans 35.4, Long 41.5
    middle: {
      massFraction: 0.1465,
      comRatio: 0.4512,
      gyrationRatio: 0.354,
      sagittalAxisGyrationRatio: 0.433,
      longitudinalGyrationRatio: 0.415,
      endpoints: 'XYPH→OMPH',
    },
    // LPT OMPH→MIDH: 12.47%, 49.20, Sag 43.3, Trans 40.2, Long 44.4
    lower: {
      massFraction: 0.1247,
      comRatio: 0.492,
      gyrationRatio: 0.402,
      sagittalAxisGyrationRatio: 0.433,
      longitudinalGyrationRatio: 0.444,
      endpoints: 'OMPH→MIDH',
    },
  },
};

// ~30 Н/см² (PCSA → максимальная изометрическая сила). Проверяемый ориентир для этого значения —
// Erskine et al. 2009 (Eur J Appl Physiol, DOI 10.1007/s00421-009-1085-7, PMID 19468746): in vivo
// m. quadriceps femoris, n=27, 30 ± 5 Н/см². Единого σ в литературе нет: Arnold 2010 / Wickiewicz 1983
// (через Montefiori 2020, DOI 10.1371/journal.pone.0242973) — 61 Н/см²; Maganaris 2001 (PMID 11181594)
// soleus/TA in vivo — 15.0–15.5 Н/см²; O'Brien 2010 (PMID 19748968) quadriceps — ~55–60 Н/см².
// Реестр PCSA/Fmax (muscle-source-registry.ts) — справочный и в этот расчёт не подключается.
export const MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30;

const BILATERAL_SEGMENTS = new Set(['upperArm', 'forearm', 'hand', 'thigh', 'shank', 'foot']);

/** Нормализует таблицу масс de Leva: парные конечности учитываются с двух сторон (сумма = 1.0). */
export function normalizedBodyFractions(sex: Sex): Record<string, SegmentInertiaSpec> {
  const table = DE_LEVA_BODY[sex] ?? DE_LEVA_BODY.MALE;
  const sum = Object.entries(table).reduce(
    (acc, [k, s]) => acc + s.massFraction * (BILATERAL_SEGMENTS.has(k) ? 2 : 1),
    0,
  );
  const out: Record<string, SegmentInertiaSpec> = {};
  for (const [k, v] of Object.entries(table)) out[k] = { ...v, massFraction: v.massFraction / sum };
  return out;
}

/** Длины сегментов по росту (Drillis & Contini / Winter, доли роста). */
export const SEGMENT_LENGTH_RATIO = {
  thigh: 0.245,
  shank: 0.246,
  torso: 0.288,
  upperArm: 0.186,
  forearm: 0.146,
  foot: 0.152,
  shoulderWidth: 0.229,
  hipWidth: 0.191,
} as const;

/** Строит антропометрию из роста/веса/пола; явно заданные длины сохраняются. */
export function defaultAnthropometry(input: {
  sex?: Sex;
  heightCm?: number;
  bodyWeightKg?: number;
  shankCm?: number;
  thighCm?: number;
  torsoCm?: number;
  upperArmCm?: number;
  forearmCm?: number;
  shoulderWidthCm?: number;
  hipWidthCm?: number;
  footLengthCm?: number;
  apeIndex?: number | null;
  source?: Anthropometry['source'];
  updatedAt?: number;
}): Anthropometry {
  const sex: Sex = input.sex === 'FEMALE' ? 'FEMALE' : 'MALE';
  const heightCm = clampNum(input.heightCm, 120, 230, 178);
  const bodyWeightKg = clampNum(input.bodyWeightKg, 35, 250, 80);
  const len = (v: number | undefined, fallback: number, lo: number, hi: number) =>
    round2(clampNum(v ?? fallback, lo, hi, fallback));
  return {
    sex,
    heightCm,
    bodyWeightKg,
    shankCm: len(input.shankCm, heightCm * SEGMENT_LENGTH_RATIO.shank, 20, 70),
    thighCm: len(input.thighCm, heightCm * SEGMENT_LENGTH_RATIO.thigh, 25, 70),
    torsoCm: len(input.torsoCm, heightCm * SEGMENT_LENGTH_RATIO.torso, 30, 80),
    upperArmCm: len(input.upperArmCm, heightCm * SEGMENT_LENGTH_RATIO.upperArm, 18, 50),
    forearmCm: len(input.forearmCm, heightCm * SEGMENT_LENGTH_RATIO.forearm, 15, 45),
    shoulderWidthCm: len(input.shoulderWidthCm, heightCm * SEGMENT_LENGTH_RATIO.shoulderWidth, 25, 65),
    hipWidthCm: len(input.hipWidthCm, heightCm * SEGMENT_LENGTH_RATIO.hipWidth, 20, 60),
    footLengthCm: len(input.footLengthCm, heightCm * SEGMENT_LENGTH_RATIO.foot, 18, 38),
    apeIndex: typeof input.apeIndex === 'number' && Number.isFinite(input.apeIndex) ? input.apeIndex : null,
    source: input.source === 'CV_CALIBRATED' ? 'CV_CALIBRATED' : 'MANUAL',
    updatedAt: input.updatedAt,
  };
}

/** Приводит произвольный частичный ввод к валидной антропометрии. */
export function normalizeAnthropometry(a: Partial<Anthropometry> | null | undefined): Anthropometry {
  const base = defaultAnthropometry({
    sex: a?.sex,
    heightCm: a?.heightCm,
    bodyWeightKg: a?.bodyWeightKg,
  });
  if (!a) return base;
  const num = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  return {
    ...base,
    sex: a.sex === 'FEMALE' ? 'FEMALE' : 'MALE',
    heightCm: num(a.heightCm, 120, 230, base.heightCm),
    bodyWeightKg: num(a.bodyWeightKg, 35, 250, base.bodyWeightKg),
    shankCm: num(a.shankCm, 20, 70, base.shankCm),
    thighCm: num(a.thighCm, 25, 70, base.thighCm),
    torsoCm: num(a.torsoCm, 30, 80, base.torsoCm),
    upperArmCm: num(a.upperArmCm, 18, 50, base.upperArmCm),
    forearmCm: num(a.forearmCm, 15, 45, base.forearmCm),
    shoulderWidthCm: num(a.shoulderWidthCm, 25, 65, base.shoulderWidthCm!),
    hipWidthCm: num(a.hipWidthCm, 20, 60, base.hipWidthCm!),
    footLengthCm: num(a.footLengthCm, 18, 38, base.footLengthCm!),
    apeIndex: typeof a.apeIndex === 'number' && Number.isFinite(a.apeIndex) ? a.apeIndex : null,
    source: a.source === 'CV_CALIBRATED' ? 'CV_CALIBRATED' : 'MANUAL',
    updatedAt: a.updatedAt,
  };
}

/** Длина сегмента в метрах. */
export function segmentLengthM(
  a: Anthropometry,
  segment: 'shank' | 'thigh' | 'torso' | 'upperArm' | 'forearm' | 'foot',
): number {
  switch (segment) {
    case 'shank':
      return a.shankCm / 100;
    case 'thigh':
      return a.thighCm / 100;
    case 'torso':
      return a.torsoCm / 100;
    case 'upperArm':
      return a.upperArmCm / 100;
    case 'forearm':
      return a.forearmCm / 100;
    case 'foot':
      return (a.footLengthCm ?? a.heightCm * SEGMENT_LENGTH_RATIO.foot) / 100;
  }
}

/** Масса сегмента, кг (de Leva, нормировано). */
export function segmentMassKg(a: Anthropometry, segment: keyof (typeof DE_LEVA_BODY)['MALE']): number {
  const table = normalizedBodyFractions(a.sex);
  return a.bodyWeightKg * (table[segment]?.massFraction ?? 0);
}

type InertiaSegment = 'trunk' | 'thigh' | 'shank' | 'upperArm' | 'forearm' | 'head' | 'foot' | 'hand';

/**
 * Длина сегмента для радиуса инерции (м): у головы 0.13H и кисти 0.10H — собственные пропорции
 * (≈ VERT→CERV 0.14H и WJC→DAC3 0.108H соответственно; ЦМ в кадрах может считаться по более
 * короткому landmark-прокси — см. `full-body.ts`), trunk = torso (0.288H).
 */
function inertiaSegmentLengthM(a: Anthropometry, segment: InertiaSegment): number {
  switch (segment) {
    case 'trunk':
      return segmentLengthM(a, 'torso');
    case 'shank':
      return segmentLengthM(a, 'shank');
    case 'thigh':
      return segmentLengthM(a, 'thigh');
    case 'upperArm':
      return segmentLengthM(a, 'upperArm');
    case 'forearm':
      return segmentLengthM(a, 'forearm');
    case 'head':
      return (a.heightCm * 0.13) / 100;
    case 'hand':
      return (a.heightCm * 0.1) / 100;
    case 'foot':
      return segmentLengthM(a, 'foot');
  }
}

/**
 * Момент инерции сегмента относительно ЦМ, кг·м², — относительно медиолатеральной оси
 * (ось вращения z в сагиттальной плоскости x–y; de Leva 1996, Table 4, p. 1228, Transverse r).
 */
export function segmentInertiaKgM2(a: Anthropometry, segment: InertiaSegment): number {
  const table = normalizedBodyFractions(a.sex);
  const spec = table[segment];
  if (!spec) return 0;
  const m = a.bodyWeightKg * spec.massFraction;
  const k = spec.gyrationRatio * inertiaSegmentLengthM(a, segment);
  return m * k * k;
}

/** Диагональные компоненты тензора инерции сегмента относительно ЦМ (кг·м²), главные оси de Leva. */
export interface SegmentInertia3D {
  /** Медиолатеральная ось (z; вращение в сагиттальной плоскости) — de Leva Transverse r; равно `segmentInertiaKgM2`. */
  mediolateralKgM2: number;
  /** Передне-задняя ось (AP; вращение во фронтальной плоскости) — de Leva Sagittal r. */
  anteroposteriorKgM2: number;
  /** Продольная ось сегмента — de Leva Longitudinal r. */
  longitudinalKgM2: number;
}

/**
 * Диагональные компоненты тензора инерции сегмента относительно ЦМ по трём радиусам de Leva (1996),
 * Table 4, p. 1228 (Sagittal / Transverse / Longitudinal r) и тому же правилу длин сегментов,
 * что и `segmentInertiaKgM2`. Внедиагональные компоненты de Leva не даёт (главные оси);
 * это не полный 3D-тензор в произвольной системе координат.
 */
export function segmentInertia3DKgM2(a: Anthropometry, segment: InertiaSegment): SegmentInertia3D {
  const table = normalizedBodyFractions(a.sex);
  const spec = table[segment];
  if (!spec) return { mediolateralKgM2: 0, anteroposteriorKgM2: 0, longitudinalKgM2: 0 };
  const m = a.bodyWeightKg * spec.massFraction;
  const lenM = inertiaSegmentLengthM(a, segment);
  const axis = (ratio: number): number => {
    if (!Number.isFinite(ratio)) return 0;
    const k = ratio * lenM;
    return m * k * k;
  };
  return {
    mediolateralKgM2: axis(spec.gyrationRatio),
    anteroposteriorKgM2: axis(spec.sagittalAxisGyrationRatio),
    longitudinalKgM2: axis(spec.longitudinalGyrationRatio),
  };
}

/**
 * ЦМ сегмента между проксимальной и дистальной точками.
 * comRatio берётся из де-Лева для указанного пола (Table 4: значения M и F различаются).
 */
export function segmentCom(
  proximal: Vec2,
  distal: Vec2,
  segment: keyof (typeof DE_LEVA_BODY)['MALE'],
  sex: Sex = 'MALE',
): Vec2 {
  const ratio = DE_LEVA_BODY[sex]?.[segment]?.comRatio ?? 0.5;
  return {
    x: proximal.x + (distal.x - proximal.x) * ratio,
    y: proximal.y + (distal.y - proximal.y) * ratio,
  };
}

export interface ComSegment {
  massKg: number;
  com: Vec2;
  id?: string;
}

export interface ComResult {
  x: number;
  y: number;
  totalMassKg: number;
  bodyMassKg: number;
  barMassKg: number;
  /** Доля веса тела в проекции ЦМ. */
  segments: Array<{ id?: string; massKg: number; com: Vec2 }>;
}

/** Общий ЦМ системы «тело атлета + внешний снаряд» по формуле из ТЗ 6.1. */
export function computeCenterOfMass(segments: ComSegment[], bar?: { massKg: number; x: number; y: number }): ComResult {
  let sumM = 0;
  let sumX = 0;
  let sumY = 0;
  let bodyMassKg = 0;
  for (const s of segments) {
    if (!(s.massKg > 0)) continue;
    bodyMassKg += s.massKg;
    sumM += s.massKg;
    sumX += s.massKg * s.com.x;
    sumY += s.massKg * s.com.y;
  }
  const barMass = bar && bar.massKg > 0 ? bar.massKg : 0;
  if (bar && barMass > 0) {
    sumM += barMass;
    sumX += barMass * bar.x;
    sumY += barMass * bar.y;
  }
  if (sumM <= 0) {
    return { x: 0, y: 0, totalMassKg: 0, bodyMassKg: 0, barMassKg: barMass, segments };
  }
  return {
    x: sumX / sumM,
    y: sumY / sumM,
    totalMassKg: sumM,
    bodyMassKg,
    barMassKg: barMass,
    segments,
  };
}

/** Проекция общего ЦМ на середину стопы (проверка баланса); положительное — вперёд носка. */
export function comBalanceOffsetCm(comX: number, footMidX: number): number {
  return (comX - footMidX) * 100;
}

/** Взвешенный центр масс по нескольким сегментам (низкоуровневый helper). */
export function weightedCom(points: Array<{ x: number; y: number; w: number }>): Vec2 {
  let w = 0;
  let x = 0;
  let y = 0;
  for (const p of points) {
    if (!(p.w > 0)) continue;
    w += p.w;
    x += p.x * p.w;
    y += p.y * p.w;
  }
  return w > 0 ? { x: x / w, y: y / w } : { x: 0, y: 0 };
}

function clampNum(v: unknown, lo: number, hi: number, fb: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
