/**
 * muscles.ts — каталог мышечных пучков (номенклатура ТЗ 4.3), модель активации
 * (PCSA × MA(θ) × FL(θ), двусуставность, geometry_modifiers), палитра Heatmap
 * и информационная карточка пучка.
 */
import { MUSCLE_SPECIFIC_TENSION_N_PER_CM2 } from './anthropometry';
import type {
  EquipmentConfig,
  ExerciseBiomechanicsConfig,
  GeometryModifiers,
  JointKey,
  MuscleBundleConfig,
  MuscleLayer,
  MuscleMode,
} from './types';

export interface MuscleBundleDef {
  id: string;
  groupId: string;
  nameLatin: string;
  nameRu: string;
  layer: MuscleLayer;
  joints: JointKey[];
  /** Анатомический физиологический поперечник, см². */
  pcsaCm2: number;
  maxIsometricForceN: number;
  biarticular: boolean;
  /** Угол сустава (первичный), при котором волокно имеет оптимальную длину (FL=1). */
  optimalAngleDeg: number;
  /** Насколько меняется нормированная длина на градус отклонения от оптимального угла. */
  stretchPerDeg: number;
  /** Доп. сустав для двусуставных мышц (знак: +1 — длина растёт с увеличением угла). */
  extraStretch?: { joint: JointKey; perDeg: number };
  infoRu: string;
  /** Кривая моментного плеча по умолчанию (угол → см). */
  defaultMomentArm: Array<{ jointAngle: number; armCm: number }>;
  defaultLengthTension: Array<{ normLength: number; forceFactor: number }>;
}

const FL_DEFAULT = [
  { normLength: 0.6, forceFactor: 0.45 },
  { normLength: 1.0, forceFactor: 1.0 },
  { normLength: 1.3, forceFactor: 0.72 },
];
const FL_LONG = [
  { normLength: 0.65, forceFactor: 0.5 },
  { normLength: 1.0, forceFactor: 1.0 },
  { normLength: 1.35, forceFactor: 0.7 },
];

function arm(angles: number[], cms: number[]): Array<{ jointAngle: number; armCm: number }> {
  return angles.map((jointAngle, i) => ({ jointAngle, armCm: cms[i] }));
}

function def(
  id: string,
  groupId: string,
  nameLatin: string,
  nameRu: string,
  layer: MuscleLayer,
  joints: JointKey[],
  pcsaCm2: number,
  optimalAngleDeg: number,
  stretchPerDeg: number,
  infoRu: string,
  defaultMomentArm: Array<{ jointAngle: number; armCm: number }>,
  opts?: {
    biarticular?: boolean;
    extraStretch?: { joint: JointKey; perDeg: number };
    fl?: Array<{ normLength: number; forceFactor: number }>;
  },
): MuscleBundleDef {
  return {
    id,
    groupId,
    nameLatin,
    nameRu,
    layer,
    joints,
    pcsaCm2,
    maxIsometricForceN: pcsaCm2 * MUSCLE_SPECIFIC_TENSION_N_PER_CM2,
    biarticular: !!opts?.biarticular,
    optimalAngleDeg,
    stretchPerDeg,
    extraStretch: opts?.extraStretch,
    infoRu,
    defaultMomentArm,
    defaultLengthTension: opts?.fl ?? FL_DEFAULT,
  };
}

/** Номенклатура пучков Раздела 4.3 + вспомогательные для голеностопа/коракса. */
export const MUSCLE_CATALOG: MuscleBundleDef[] = [
  def(
    'rectus_femoris',
    'quadriceps',
    'm. rectus femoris',
    'Прямая мышца бедра',
    'SUPERFICIAL',
    ['KNEE', 'HIP'],
    20,
    105,
    1 / 180,
    'Двусуставный разгибатель колена и сгибатель ТБС; при глубоком приседе растягивается в обоих суставах (парадокс Ломбарда).',
    arm([180, 120, 90, 60], [3.8, 4.4, 3.9, 3.1]),
    { biarticular: true, extraStretch: { joint: 'HIP', perDeg: -1 / 360 }, fl: FL_LONG },
  ),
  def(
    'vastus_lateralis',
    'quadriceps',
    'm. vastus lateralis',
    'Латеральная широкая мышца',
    'SUPERFICIAL',
    ['KNEE'],
    55,
    115,
    1 / 180,
    'Мощный разгибатель колена; ведущий вклад в диапазоне 90–60°, максимальное плечо в середине амплитуды.',
    arm([180, 120, 90, 60], [4.1, 4.8, 4.3, 3.4]),
    { fl: FL_LONG },
  ),
  def(
    'vastus_medialis',
    'quadriceps',
    'm. vastus medialis',
    'Медиальная широкая мышца',
    'SUPERFICIAL',
    ['KNEE'],
    32,
    100,
    1 / 170,
    'Отвечает за медиальную стабилизацию надколенника; активнее в глубокой флексии и на разгибании.',
    arm([180, 120, 90, 60], [3.2, 3.9, 4.2, 3.8]),
  ),
  def(
    'vastus_intermedius',
    'quadriceps',
    'm. vastus intermedius',
    'Промежуточная широкая мышца',
    'DEEP',
    ['KNEE'],
    26,
    110,
    1 / 180,
    'Глубокий разгибатель колена, стабилизатор надколенника на всей амплитуде.',
    arm([180, 120, 90, 60], [3.7, 4.4, 4.0, 3.2]),
  ),
  def(
    'gluteus_maximus_superior',
    'glutes',
    'm. gluteus maximus, pars superior',
    'Большая ягодичная: верхние волокна',
    'SUPERFICIAL',
    ['HIP'],
    42,
    95,
    1 / 180,
    'Верхние волокна большой ягодичной: разгибание и наружная ротация ТБС, сильнее при глубоком сгибании.',
    arm([180, 120, 90, 55], [7.2, 6.0, 5.0, 3.4]),
    { fl: FL_LONG },
  ),
  def(
    'gluteus_maximus_inferior',
    'glutes',
    'm. gluteus maximus, pars inferior',
    'Большая ягодичная: нижние волокна',
    'SUPERFICIAL',
    ['HIP'],
    30,
    85,
    1 / 190,
    'Нижние волокна: разгибание ТБС; растягиваются в нижней точке седа, чувствительны к развороту носков.',
    arm([180, 90, 55], [7.8, 5.2, 3.1]),
  ),
  def(
    'gluteus_medius',
    'glutes',
    'm. gluteus medius',
    'Средняя ягодичная',
    'SUPERFICIAL',
    ['HIP'],
    24,
    90,
    1 / 220,
    'Фронтальный стабилизатор таза; ограничивает вальгусный завал колена и латеральный сдвиг.',
    arm([180, 90, 55], [4.6, 4.2, 3.6]),
  ),
  def(
    'adductor_magnus',
    'adductors',
    'm. adductor magnus',
    'Большая приводящая',
    'DEEP',
    ['HIP'],
    36,
    80,
    1 / 150,
    'Экстензор ТБС в глубоком седе; при широкой постановке стоп вклад растёт.',
    arm([180, 90, 55], [3.0, 5.5, 6.8]),
  ),
  def(
    'biceps_femoris_longum',
    'hamstrings',
    'm. biceps femoris, caput longum',
    'Бицепс бедра: длинная головка',
    'SUPERFICIAL',
    ['HIP', 'KNEE'],
    15,
    100,
    1 / 180,
    'Двусуставный сгибатель колена и экстензор ТБС; растягивается при сгибании ТБС и разгибании колена.',
    arm([180, 120, 90, 60], [2.6, 3.3, 3.8, 3.2]),
    { biarticular: true, extraStretch: { joint: 'HIP', perDeg: -1 / 300 } },
  ),
  def(
    'biceps_femoris_breve',
    'hamstrings',
    'm. biceps femoris, caput breve',
    'Бицепс бедра: короткая головка',
    'DEEP',
    ['KNEE'],
    9,
    95,
    1 / 150,
    'Односуставный сгибатель колена; стабилизатор угла сгибания.',
    arm([180, 120, 90, 60], [2.2, 2.9, 3.4, 3.0]),
  ),
  def(
    'semitendinosus_semimembranosus',
    'hamstrings',
    'm. semitendinosus / semimembranosus',
    'Полусухожильная и полуперепончатая',
    'SUPERFICIAL',
    ['HIP', 'KNEE'],
    26,
    100,
    1 / 190,
    'Медиальные хамстринги: разгибание ТБС и сгибание колена, стабилизация в глубоком приседе.',
    arm([180, 120, 90, 60], [2.7, 3.5, 4.0, 3.5]),
    { biarticular: true, extraStretch: { joint: 'HIP', perDeg: -1 / 320 } },
  ),
  def(
    'erector_spinae_lumbar',
    'spinal_erectors',
    'm. erector spinae, pars lumbalis',
    'Разгибатели спины: поясничный отдел',
    'DEEP',
    ['LUMBAR_L4_L5'],
    30,
    172,
    1 / 240,
    'Изометрически удерживает поясничный отдел; внутреннее плечо ~5 см, ключевой стабилизатор L4–L5.',
    arm([180, 160, 130], [5.0, 4.8, 4.2]),
  ),
  def(
    'erector_spinae_thoracicus',
    'spinal_erectors',
    'm. erector spinae, pars thoracica',
    'Разгибатели спины: грудной отдел',
    'DEEP',
    ['LUMBAR_L4_L5'],
    24,
    172,
    1 / 240,
    'Грудной отдел разгибателей: разгибание и стабилизация позвоночника.',
    arm([180, 160, 130], [4.7, 4.5, 4.0]),
  ),
  def(
    'latissimus_dorsi_superior',
    'lats',
    'm. latissimus dorsi, pars superior',
    'Широчайшая спины: верхние пучки',
    'SUPERFICIAL',
    ['SHOULDER'],
    20,
    160,
    1 / 220,
    'Приводит и разгибает плечо; верхние пучки активнее в горизонтальной тяге.',
    arm([180, 120, 90, 45], [4.5, 4.0, 3.2, 2.4]),
  ),
  def(
    'latissimus_dorsi_inferior',
    'lats',
    'm. latissimus dorsi, pars inferior',
    'Широчайшая спины: нижние пучки',
    'SUPERFICIAL',
    ['SHOULDER'],
    16,
    160,
    1 / 220,
    'Нижние пучки: разгибание и приведение плеча в вертикальной тяге.',
    arm([180, 120, 90, 45], [4.0, 3.6, 2.8, 2.0]),
  ),
  def(
    'trapezius_upper',
    'traps',
    'm. trapezius, pars descendens',
    'Трапециевидная: верхняя порция',
    'SUPERFICIAL',
    ['SHOULDER'],
    14,
    150,
    1 / 200,
    'Поднимает и стабилизирует лопатку/плечевой пояс.',
    arm([180, 120, 90, 45], [3.0, 2.8, 2.4, 1.8]),
  ),
  def(
    'trapezius_middle',
    'traps',
    'm. trapezius, pars transversa',
    'Трапециевидная: средняя порция',
    'SUPERFICIAL',
    ['SHOULDER'],
    16,
    120,
    1 / 220,
    'Ретракция лопатки; стабилизирует плечевой пояс в тягах.',
    arm([180, 120, 90, 45], [3.2, 3.0, 2.4, 1.6]),
  ),
  def(
    'trapezius_lower',
    'traps',
    'm. trapezius, pars ascendens',
    'Трапециевидная: нижняя порция',
    'DEEP',
    ['SHOULDER'],
    14,
    100,
    1 / 220,
    'Депрессия и стабилизация лопатки при тягах и жимах над головой.',
    arm([180, 120, 90, 45], [2.6, 2.6, 2.2, 1.6]),
  ),
  def(
    'pectoralis_major_clavicularis',
    'chest',
    'm. pectoralis major, pars clavicularis',
    'Грудная: ключичная порция',
    'SUPERFICIAL',
    ['SHOULDER'],
    18,
    100,
    1 / 150,
    'Сгибание плеча; доминирует при наклоне скамьи 30–45°.',
    arm([180, 120, 90, 45], [4.5, 5.2, 4.8, 3.6]),
  ),
  def(
    'pectoralis_major_sternocostalis',
    'chest',
    'm. pectoralis major, pars sternocostalis',
    'Грудная: грудино-рёберная порция',
    'SUPERFICIAL',
    ['SHOULDER'],
    30,
    90,
    1 / 140,
    'Горизонтальное приведение и сгибание плеча; ведущая порция в жиме лёжа.',
    arm([180, 120, 90, 45], [4.0, 5.6, 5.8, 4.4]),
  ),
  def(
    'pectoralis_major_abdominalis',
    'chest',
    'm. pectoralis major, pars abdominalis',
    'Грудная: абдоминальная порция',
    'DEEP',
    ['SHOULDER'],
    10,
    80,
    1 / 140,
    'Нижняя порция грудной: приведение плеча вниз; активнее в жимах под углом вниз.',
    arm([180, 120, 90, 45], [3.0, 4.2, 4.6, 3.6]),
  ),
  def(
    'deltoideus_anterior',
    'deltoids',
    'm. deltoideus, pars anterior',
    'Дельтовидная: передний пучок',
    'SUPERFICIAL',
    ['SHOULDER'],
    15,
    110,
    1 / 170,
    'Сгибание и внутренняя ротация плеча; передний пучок в жимах.',
    arm([180, 120, 90, 45], [4.0, 4.4, 3.8, 2.8]),
  ),
  def(
    'deltoideus_lateralis',
    'deltoids',
    'm. deltoideus, pars lateralis',
    'Дельтовидная: средний пучок',
    'SUPERFICIAL',
    ['SHOULDER'],
    15,
    90,
    1 / 180,
    'Отведение плеча в сторону; пик момента в диапазоне 60–100°.',
    arm([180, 120, 90, 45], [3.4, 4.2, 4.4, 3.0]),
  ),
  def(
    'deltoideus_posterior',
    'deltoids',
    'm. deltoideus, pars posterior',
    'Дельтовидная: задний пучок',
    'SUPERFICIAL',
    ['SHOULDER'],
    12,
    70,
    1 / 180,
    'Разгибание и наружная ротация плеча; задний пучок в тягах.',
    arm([180, 120, 90, 45], [2.8, 3.4, 3.8, 3.2]),
  ),
  def(
    'biceps_brachii_longum',
    'biceps',
    'm. biceps brachii, caput longum',
    'Бицепс плеча: длинная головка',
    'SUPERFICIAL',
    ['ELBOW', 'SHOULDER'],
    8,
    90,
    1 / 100,
    'Двусуставный сгибатель локтя и плеча; сильнее при супинации.',
    arm([150, 90, 45], [3.0, 3.6, 3.2]),
    { biarticular: true, extraStretch: { joint: 'SHOULDER', perDeg: -1 / 360 } },
  ),
  def(
    'biceps_brachii_breve',
    'biceps',
    'm. biceps brachii, caput breve',
    'Бицепс плеча: короткая головка',
    'DEEP',
    ['ELBOW', 'SHOULDER'],
    7,
    90,
    1 / 100,
    'Сгибатель локтя и стабилизатор плеча.',
    arm([150, 90, 45], [2.8, 3.4, 3.0]),
    { biarticular: true },
  ),
  def(
    'brachialis',
    'biceps',
    'm. brachialis',
    'Плечевая мышца',
    'DEEP',
    ['ELBOW'],
    12,
    90,
    1 / 110,
    'Чистый сгибатель локтя независимо от ротации предплечья.',
    arm([150, 90, 45], [2.6, 3.2, 2.8]),
  ),
  def(
    'triceps_brachii_lateralis',
    'triceps',
    'm. triceps brachii, caput laterale',
    'Трицепс: латеральная головка',
    'SUPERFICIAL',
    ['ELBOW'],
    15,
    100,
    1 / 130,
    'Разгибает локоть; активнее при хвате тросика сверху.',
    arm([150, 90, 45], [2.6, 3.2, 3.0]),
  ),
  def(
    'triceps_brachii_medialis',
    'triceps',
    'm. triceps brachii, caput mediale',
    'Трицепс: медиальная головка',
    'DEEP',
    ['ELBOW'],
    12,
    90,
    1 / 130,
    'Глубокий разгибатель локтя, стабилизатор на всей амплитуде.',
    arm([150, 90, 45], [2.4, 3.0, 2.8]),
  ),
  def(
    'triceps_brachii_longum',
    'triceps',
    'm. triceps brachii, caput longum',
    'Трицепс: длинная головка',
    'SUPERFICIAL',
    ['ELBOW', 'SHOULDER'],
    14,
    100,
    1 / 140,
    'Двусуставный разгибатель локтя и плеча; растягивается при поднятой руке.',
    arm([150, 90, 45], [2.8, 3.4, 3.2]),
    { biarticular: true },
  ),
  def(
    'gastrocnemius_medialis',
    'calves',
    'm. gastrocnemius, caput mediale',
    'Икроножная: медиальная головка',
    'SUPERFICIAL',
    ['ANKLE', 'KNEE'],
    12,
    90,
    1 / 120,
    'Двусуставный подошвенный сгибатель; растягивается при дорсифлексии и разогнутом колене.',
    arm([150, 90, 45], [4.0, 4.4, 3.6]),
    { biarticular: true },
  ),
  def(
    'gastrocnemius_lateralis',
    'calves',
    'm. gastrocnemius, caput laterale',
    'Икроножная: латеральная головка',
    'SUPERFICIAL',
    ['ANKLE', 'KNEE'],
    10,
    90,
    1 / 120,
    'Латеральная головка: подошвенное сгибание голеностопа.',
    arm([150, 90, 45], [3.6, 4.0, 3.2]),
    { biarticular: true },
  ),
  def(
    'soleus',
    'calves',
    'm. soleus',
    'Камбаловидная',
    'DEEP',
    ['ANKLE'],
    22,
    95,
    1 / 130,
    'Основной постуральный подошвенный сгибатель, стабилизирует голень.',
    arm([150, 90, 45], [3.4, 3.8, 3.2]),
  ),
  def(
    'tibialis_anterior',
    'calves',
    'm. tibialis anterior',
    'Передняя большеберцовая',
    'SUPERFICIAL',
    ['ANKLE'],
    8,
    100,
    1 / 110,
    'Дорсифлексия и контроль постановки стопы; дефицит mobility -> отрыв пятки.',
    arm([150, 90, 45], [2.4, 2.8, 2.4]),
  ),
];

export const MUSCLE_BY_ID: Record<string, MuscleBundleDef> = Object.fromEntries(MUSCLE_CATALOG.map((d) => [d.id, d]));

export function getBundleDef(bundleId: string): MuscleBundleDef | undefined {
  return MUSCLE_BY_ID[bundleId];
}

/** Интерполяция табличной кривой (линейная, по отсортированному X). */
export function interpolateCurveX(points: Array<{ x: number; y: number }>, x: number): number {
  if (!points.length) return 0;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (x <= sorted[0].x) return sorted[0].y;
  if (x >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 1; i < sorted.length; i++) {
    if (x <= sorted[i].x) {
      const a = sorted[i - 1];
      const b = sorted[i];
      const t = (x - a.x) / Math.max(1e-9, b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return sorted[sorted.length - 1].y;
}

/** Моментное плечо пучка при угле сустава (см) по кривой упражнения или паспорту. */
export function momentArmAt(
  entry: MuscleBundleConfig | undefined,
  def: MuscleBundleDef | undefined,
  angleDeg: number,
): number {
  const curve = entry?.moment_arm_curve?.length ? entry.moment_arm_curve : (def?.defaultMomentArm ?? []);
  return interpolateCurveX(
    curve.map((p) => ({ x: p.jointAngle, y: p.armCm })),
    angleDeg,
  );
}

/** Нормированная длина волокна: 1.0 — оптимальная, >1.3 — глубокое растяжение. */
export function normalizedFiberLength(
  def: MuscleBundleDef,
  jointAngles: Partial<Record<JointKey, number>>,
  primaryJoint?: JointKey,
): number {
  const joint = primaryJoint ?? def.joints[0] ?? 'KNEE';
  const angle = jointAngles[joint];
  let norm = 1;
  if (typeof angle === 'number' && Number.isFinite(angle)) {
    norm += (def.optimalAngleDeg - angle) * def.stretchPerDeg;
  }
  if (def.extraStretch) {
    const extraAngle = jointAngles[def.extraStretch.joint];
    if (typeof extraAngle === 'number' && Number.isFinite(extraAngle)) {
      // Меньший угол сустава (сгибание) растягивает волокно → нормированная длина растёт.
      norm += (def.optimalAngleDeg - extraAngle) * Math.abs(def.extraStretch.perDeg);
    }
  }
  return Math.max(0.45, Math.min(1.6, norm));
}

/** Фактор сила–длина по кривой (или дефолтной). */
export function forceLengthFactor(
  entry: MuscleBundleConfig | undefined,
  def: MuscleBundleDef | undefined,
  normLength: number,
): number {
  const curve = entry?.length_tension_curve?.length
    ? entry.length_tension_curve
    : (def?.defaultLengthTension ?? FL_DEFAULT);
  return interpolateCurveX(
    curve.map((p) => ({ x: p.normLength, y: p.forceFactor })),
    normLength,
  );
}

export interface GeometryState {
  stanceWidth?: 'NARROW' | 'SHOULDER_WIDTH' | 'WIDE';
  footFlareDeg?: number;
  gripWidthCm?: number;
  benchInclineDeg?: number;
  forearmRotation?: 'SUPINATED' | 'NEUTRAL' | 'PRONATED';
  barPosition?: string;
  heelElevationCm?: number;
}

function clampM(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Многофакторные геометрические модификаторы (ТЗ 6.3 п.5): детерминированно
 * меняют вклад пучка от ширины постановки, разворота носков, наклона скамьи,
 * ширины хвата и ротации предплечья.
 */
export function geometryMultiplier(
  bundleId: string,
  mods: GeometryModifiers | undefined,
  state: GeometryState | undefined,
): number {
  if (!mods || !state) return 1;
  let mult = 1;
  const sw = mods.stance_width;
  if (sw && state.stanceWidth) {
    if (bundleId === sw.target_bundle) {
      mult *= state.stanceWidth === 'NARROW' ? sw.narrow_mult : state.stanceWidth === 'WIDE' ? sw.wide_mult : 1;
    }
  }
  const ff = mods.foot_flare_deg;
  if (ff && typeof state.footFlareDeg === 'number' && bundleId === ff.target_bundle) {
    const t = clampM(state.footFlareDeg, 0, 30) / 30;
    mult *= ff.flare_0_mult + (ff.flare_30_mult - ff.flare_0_mult) * t;
  }
  const gw = mods.grip_width;
  if (gw && typeof state.gripWidthCm === 'number') {
    // narrow ≤ 30 см, wide ≥ 80 см (условная ширина хвата)
    if (bundleId.startsWith('triceps') && state.gripWidthCm <= 30) mult *= gw.narrow_triceps_mult;
    if (bundleId.startsWith('pectoralis') && state.gripWidthCm >= 80) mult *= gw.wide_pectoral_mult;
  }
  const bi = mods.bench_incline_deg;
  if (bi && typeof state.benchInclineDeg === 'number') {
    if (state.benchInclineDeg >= 20 && bundleId === 'pectoralis_major_clavicularis') {
      mult *= bi.incline_30_clavicular_mult * clampM(state.benchInclineDeg / 30, 0.5, 1.4);
    }
    if (
      state.benchInclineDeg < 20 &&
      (bundleId === 'pectoralis_major_sternocostalis' || bundleId === 'pectoralis_major_abdominalis')
    ) {
      mult *= bi.flat_sternocostal_mult;
    }
  }
  const fr = mods.forearm_rotation;
  if (fr && state.forearmRotation) {
    if (state.forearmRotation === 'SUPINATED' && bundleId === 'biceps_brachii_longum') mult *= fr.supinated_biceps_mult;
    if (state.forearmRotation === 'PRONATED' && bundleId === 'brachialis') mult *= fr.pronated_brachialis_mult;
  }
  return mult;
}

/** Геометрия из EquipmentConfig (для симулятора и видео). */
export function geometryStateFromEquipment(eq?: EquipmentConfig): GeometryState {
  return {
    stanceWidth: eq?.stanceWidth,
    footFlareDeg: eq?.footFlareDeg,
    gripWidthCm: eq?.gripWidthCm,
    benchInclineDeg: eq?.benchInclineDeg,
    forearmRotation: eq?.forearmRotation,
    barPosition: eq?.barPosition,
    heelElevationCm: eq?.heelElevationCm,
  };
}

export interface ActivationInput {
  config: ExerciseBiomechanicsConfig;
  jointMomentsNm: Partial<Record<JointKey, number>>;
  jointAnglesDeg: Partial<Record<JointKey, number>>;
  geometry?: GeometryState;
  /** Угловые скорости (град/с) для определения режима (эксцентрика/концентрика). */
  angularVelocitiesDegPerSec?: Partial<Record<JointKey, number>>;
  /** Ограничить активацию только этими пучками (например, целевой пучок What-If). */
  bundleFilter?: string[];
}

export interface BundleActivation {
  bundleId: string;
  activation: number;
  /** Относительная доля вклада пучка на кадре (%, Σ = 100.0 ± 0.1 при наличии нагрузки; ТЗ §6.3). */
  relativeSharePct: number;
  /** Мгновенный механический вклад в момент сустава, Н·м. */
  contributionNm: number;
  /** Основной сустав, через который пучок реализует вклад. */
  joint: JointKey;
  primaryAngleDeg: number;
  normLength: number;
  forceLengthFactor: number;
  mode: MuscleMode;
  momentArmCm: number;
  active: boolean;
}

export interface MuscleLoadRankingRow {
  bundleId: string;
  nameRu: string;
  nameLatin: string;
  groupId: string;
  relativeSharePct: number;
  peakActivationPct: number;
  meanActivationPct: number;
  peakAngleDeg: number;
  peakPhasePct: number;
  bottomSharePct: number;
  midSharePct: number;
  topSharePct: number;
  contributionNm: number;
  color: string;
}

/**
 * Расчёт относительных долей нагрузки пучков `RelativeSharePct` (ТЗ §6.3):
 *  weight_k = Activation_k × PCSA_k (фолбэк к contributionNm при нулевом PCSA),
 *  нормируется к сумме ровно 100.0% (остаток округления добавляется крупнейшему пучку).
 */
export function computeRelativeSharePct(
  bundles: Readonly<Record<string, Pick<BundleActivation, 'bundleId' | 'activation' | 'contributionNm'>>>,
): Record<string, number> {
  const entries = Object.values(bundles);
  if (!entries.length) return {};
  const raw: Array<{ id: string; w: number }> = [];
  let total = 0;
  for (const b of entries) {
    const def = getBundleDef(b.bundleId);
    const pcsa = def ? def.pcsaCm2 : 10;
    const w = Math.max(0, b.activation) * pcsa;
    raw.push({ id: b.bundleId, w });
    total += w;
  }
  if (total <= 1e-9) {
    // Фолбэк к абсолютному моменту, если активации обнулены при малом весе.
    total = 0;
    for (let i = 0; i < entries.length; i++) {
      const w = Math.max(0, entries[i].contributionNm);
      raw[i].w = w;
      total += w;
    }
  }
  const out: Record<string, number> = {};
  if (total <= 1e-9) {
    for (const r of raw) out[r.id] = 0;
    return out;
  }
  let sum = 0;
  let topId = raw[0].id;
  let topW = -1;
  for (const r of raw) {
    const pct = Math.round((r.w / total) * 1000) / 10;
    out[r.id] = pct;
    sum += pct;
    if (r.w > topW || (r.w === topW && r.id < topId)) {
      topW = r.w;
      topId = r.id;
    }
  }
  const residual = Math.round((100 - sum) * 10) / 10;
  if (Math.abs(residual) >= 0.05 && topId in out) {
    out[topId] = Math.round((out[topId] + residual) * 10) / 10;
  }
  return out;
}

export interface ActivationResult {
  bundles: Record<string, BundleActivation>;
  ordered: BundleActivation[];
  peakBundleId: string | null;
  peakActivation: number;
}

/**
 * Модель активации пучков (ТЗ 6.3):
 *  Activation_k = [M_j · (PCSA_k · MA_k(θ) · FL_k(θ)) / Σ_m(...)] / (MA_k(θ) · Fmax_k)
 *  (эквивалентно требуемому усилию пучка / максимальной изометрической силе; клип 0..1).
 * Для двусуставных пучков учитываются вклады обоих суставов и длина волокна по обоим углам.
 */
export function computeMuscleActivations(input: ActivationInput): ActivationResult {
  const { config, jointMomentsNm, jointAnglesDeg } = input;
  const entries = config.muscle_bundles ?? [];
  const result: Record<string, BundleActivation> = {};

  // Для каждого сустава — нормировочная сумма весов по всем пучкам, действующим на этот сустав.
  const jointKeys: JointKey[] = Array.from(new Set(entries.flatMap((e) => e.joints)));
  const denomByJoint: Partial<Record<JointKey, number>> = {};
  const weights: Record<
    string,
    Partial<Record<JointKey, { weight: number; maCm: number; fl: number; normLen: number; mult: number }>>
  > = {};
  for (const entry of entries) {
    const def = getBundleDef(entry.bundle_id);
    if (!def) continue;
    weights[entry.bundle_id] = {};
    for (const joint of entry.joints) {
      const angle = jointAnglesDeg[joint] ?? 90;
      const maCm = momentArmAt(entry, def, angle);
      const normLen = normalizedFiberLength(def, jointAnglesDeg, joint);
      const fl = forceLengthFactor(entry, def, normLen);
      const mult = geometryMultiplier(entry.bundle_id, config.geometry_modifiers, input.geometry);
      const weight = (entry.pcsa_weight || def.pcsaCm2) * (entry.pcsa_weight ? 1 : 1) * maCm * fl * mult;
      weights[entry.bundle_id][joint] = { weight, maCm, fl, normLen, mult };
      denomByJoint[joint] = (denomByJoint[joint] ?? 0) + Math.max(0, weight);
    }
  }

  for (const entry of entries) {
    const def = getBundleDef(entry.bundle_id);
    if (!def) continue;
    if (input.bundleFilter && !input.bundleFilter.includes(entry.bundle_id)) continue;
    let forceTotal = 0;
    let contribution = 0;
    let primaryJoint: JointKey = entry.joints[0] ?? 'KNEE';
    let bestShare = -1;
    let primaryAngle = jointAnglesDeg[primaryJoint] ?? 90;
    let normLen = 1;
    let fl = 1;
    let maCm = momentArmAt(entry, def, primaryAngle);
    for (const joint of entry.joints) {
      const jointMoment = Math.max(0, jointMomentsNm[joint] ?? 0);
      const w = weights[entry.bundle_id]?.[joint];
      if (!w) continue;
      const denom = denomByJoint[joint] ?? 0;
      if (jointMoment <= 0 || denom <= 0) continue;
      const share = Math.max(0, w.weight) / denom;
      const torque = jointMoment * share;
      const maM = Math.max(0.005, w.maCm / 100);
      const force = torque / maM;
      const fmax = Math.max(1, def.maxIsometricForceN);
      forceTotal += force / fmax;
      contribution += torque;
      if (share > bestShare) {
        bestShare = share;
        primaryJoint = joint;
        primaryAngle = jointAnglesDeg[joint] ?? 90;
        normLen = w.normLen;
        fl = w.fl;
        maCm = w.maCm;
      }
    }
    const activation = clampM(forceTotal, 0, 1);
    const angVel = input.angularVelocitiesDegPerSec?.[primaryJoint];
    const mode = muscleModeFor(entry.bundle_id, angVel, def);
    result[entry.bundle_id] = {
      bundleId: entry.bundle_id,
      activation,
      relativeSharePct: 0,
      contributionNm: contribution,
      joint: primaryJoint,
      primaryAngleDeg: primaryAngle,
      normLength: normLen,
      forceLengthFactor: fl,
      mode,
      momentArmCm: maCm,
      active: activation > 0.02,
    };
  }

  const shares = computeRelativeSharePct(result);
  for (const [id, b] of Object.entries(result)) {
    b.relativeSharePct = shares[id] ?? 0;
  }

  const ordered = Object.values(result).sort(
    (a, b) =>
      b.activation - a.activation || b.relativeSharePct - a.relativeSharePct || (a.bundleId < b.bundleId ? -1 : 1),
  );
  return {
    bundles: result,
    ordered,
    peakBundleId: ordered[0]?.bundleId ?? null,
    peakActivation: ordered[0]?.activation ?? 0,
  };
}

/** Режим работы пучка: экстенсоры при увеличении угла — концентрика, при уменьшении — эксцентрика. */
function muscleModeFor(bundleId: string, angularVel: number | undefined, def: MuscleBundleDef): MuscleMode {
  if (typeof angularVel !== 'number' || !Number.isFinite(angularVel) || Math.abs(angularVel) < 3) return 'ISOMETRIC';
  // Флексоры (хамстринги, бицепс, икроножная и т.д.) активны при уменьшении угла → знак инвертируется.
  const flexor =
    bundleId.includes('hamstrings') ||
    bundleId.includes('biceps_femoris') ||
    bundleId.includes('semitendinosus') ||
    bundleId.includes('biceps_brachii') ||
    bundleId.includes('brachialis') ||
    bundleId.includes('gastrocnemius') ||
    bundleId.includes('tibialis') ||
    bundleId.includes('pectoralis') ||
    bundleId.includes('latissimus');
  const effective = flexor ? -angularVel : angularVel;
  if (Math.abs(effective) < 3) return 'ISOMETRIC';
  void def;
  return effective > 0 ? 'CONCENTRIC' : 'ECCENTRIC';
}

// ── Heatmap палитра ТЗ 4.4 ───────────────────────────────────────────────

export const HEATMAP_STOPS: ReadonlyArray<{ upTo: number; hex: string; label: string }> = [
  { upTo: 0.2, hex: '#334155', label: 'Покой / низкая' },
  { upTo: 0.45, hex: '#0EA5E9', label: 'Умеренная' },
  { upTo: 0.7, hex: '#F59E0B', label: 'Высокая' },
  { upTo: 0.85, hex: '#F97316', label: 'Субмаксимальная' },
  { upTo: 1.0, hex: '#EF4444', label: 'Предельная' },
];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Цвет Heatmap для интенсивности 0..1 (непрерывная интерполяция между опорными цветами). */
export function heatmapColor(activation: number): string {
  const a = clampM(activation, 0, 1);
  if (a <= 0.2) return '#334155';
  const stops = HEATMAP_STOPS;
  for (let i = 1; i < stops.length; i++) {
    if (a <= stops[i].upTo) {
      const prev = stops[i - 1];
      const cur = stops[i];
      const t = (a - prev.upTo) / Math.max(1e-9, cur.upTo - prev.upTo);
      const c0 = hexToRgb(prev.hex);
      const c1 = hexToRgb(cur.hex);
      const rgb = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
      return `#${rgb
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()}`;
    }
  }
  return '#EF4444';
}

export function heatmapRgb(activation: number): [number, number, number] {
  return hexToRgb(heatmapColor(activation));
}

export interface BundleCard {
  bundleId: string;
  nameLatin: string;
  nameRu: string;
  groupId: string;
  layer: MuscleLayer;
  activationPct: number;
  peakPct: number;
  peakAngleDeg: number;
  mode: MuscleMode;
  contributionNm: number;
  normLengthPct: number;
  infoRu: string;
  color: string;
}

/** Информационная карточка пучка (ТЗ 4.4) — латынь, RU, %, пик с углом, режим, вклад Н·м. */
export function buildBundleCard(
  bundleId: string,
  state: {
    activation: number;
    peakActivation?: number;
    peakAngleDeg?: number;
    mode?: MuscleMode;
    contributionNm?: number;
    normLength?: number;
  },
): BundleCard | null {
  const def = getBundleDef(bundleId);
  if (!def) return null;
  const peak = Math.max(state.activation, state.peakActivation ?? state.activation);
  return {
    bundleId,
    nameLatin: def.nameLatin,
    nameRu: def.nameRu,
    groupId: def.groupId,
    layer: def.layer,
    activationPct: Math.round(clampM(state.activation, 0, 1) * 100),
    peakPct: Math.round(clampM(peak, 0, 1) * 100),
    peakAngleDeg: Math.round(state.peakAngleDeg ?? 0),
    mode: state.mode ?? 'ISOMETRIC',
    contributionNm: Math.round((state.contributionNm ?? 0) * 10) / 10,
    normLengthPct: Math.round((state.normLength ?? 1) * 100),
    infoRu: def.infoRu,
    color: heatmapColor(state.activation),
  };
}

/** Слой видимости пучка по глубине (ТЗ 4.1): кожа → поверхностные → глубокие → скелет. */
export function bundleVisibleInLayer(layer: MuscleLayer, depth: 0 | 1 | 2 | 3): boolean {
  if (depth >= 3) return false; // только скелет
  if (depth === 2) return true; // поверхностные + глубокие
  if (depth <= 1) return layer === 'SUPERFICIAL';
  return true;
}
