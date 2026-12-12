/**
 * bb-ped-adaptation.engine.ts — адаптация BB-плана под фармакологию (Этап BB15/BB15b).
 * PED: ААС + ИНСУЛИН + MGF + IGF-1 + ГР. Каждое вещество по-своему влияет на
 * MRV/частоту/объём/восстановление/пери-тренировочное питание.
 *
 * Данные PED берутся из pharma-database/course (READ-only, не модифицируем —
 * параллельный агент владеет фарма-блоком). Здесь — только логика адаптации тренировки.
 *
 * DOSE-AWARE (v2): множитель MRV/восстановления зависит от ДОЗЫ вещества, а не только
 * от факта его наличия. 250 мг теста ≠ 2000 мг теста по влиянию на толерантность к
 * объёму. Пороги основаны на клинических данных (Israetel RP, Helms MAAS) и
 * интерполируются линейно между контрольными точками.
 */

export type PED = 'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH';

export type CourseIntensity = 'mild' | 'moderate' | 'heavy';

export interface PEDEffect {
  ped: PED;
  mrvMultiplier: number;      // множитель MRV (толерантность к объёму) — БАЗА (средняя доза)
  recoveryMultiplier: number; // скорость восстановления — БАЗА
  periWorkoutCarbs?: 'high' | 'moderate' | 'low'; // углеводы вокруг тренировки
  notes: string;
}

/** Базовые эффекты PED (для совместимости со старым API — без доз).
 *  При наличии doseAwareDoses эти значения ОБОГОЩАЮТСЯ дозо-зависимым множителем. */
export const PED_EFFECTS: Record<PED, PEDEffect> = {
  AAS: {
    ped: 'AAS',
    mrvMultiplier: 1.35, recoveryMultiplier: 1.35,
    periWorkoutCarbs: 'moderate',
    notes: 'ААС (500 мг тест/нед): синтез белка ×2-3, восстановление ↑↑. Базовый MRV ×1.35 (Israetel enhanced). С diminishing 0.85 → эффективный ×1.30 в соло. Каждые +250 мг ≈ +5% к MRV.',
  },
  insulin: {
    ped: 'insulin',
    mrvMultiplier: 1.28, recoveryMultiplier: 1.25,
    periWorkoutCarbs: 'high',
    notes: 'Инсулин: суперкомпенсация гликогена, шунт нутриентов в клетку. Базовый MRV ×1.28 (с diminishing → эффективный ×1.24 в соло). Требует высоких углеводов вокруг тренировки.',
  },
  MGF: {
    ped: 'MGF',
    mrvMultiplier: 1.10, recoveryMultiplier: 1.12,
    notes: 'MGF (PEG-MGF): локальная активация сателлитных клеток. Базовый MRV ×1.10 (с diminishing → ×1.085 в соло). Эффект ограничен тренируемыми мышцами.',
  },
  IGF1: {
    ped: 'IGF1',
    mrvMultiplier: 1.18, recoveryMultiplier: 1.18,
    notes: 'IGF-1 LR3: системный анаболизм, гиперплазия. Базовый MRV ×1.18 (с diminishing → ×1.153 в соло).',
  },
  GH: {
    ped: 'GH',
    mrvMultiplier: 1.22, recoveryMultiplier: 1.25,
    notes: 'ГР (4 МЕ/день): ремонт соединительной ткани, липолиз. Базовый MRV ×1.22 (с diminishing → ×1.187 в соло). Синергия с инсулином (IGF-1↑).',
  },
};

/**
 * Метаданные PED: единицы измерения и testosterone-equivalent factor (tEq).
 * tEq используется ТОЛЬКО для risk-threshold расчёта (не для MRV-интерполяции).
 * Trenbolone (tEq=2.5) 500 мг = 1250 мг T-equiv → ближе к порогу 1500.
 * Nandrolone (tEq=0.7) 500 мг = 350 мг T-equiv → ниже порога.
 * Для не-андрогенных PED (insulin/GH/MGF/IGF1) tEq=0 (не применимо).
 *
 * Сейчас tEq для AAS=1.0 (чистый тестостерон). При расширении системы на
 * отдельные вещества (Tren/Nandrolone/Equipoise) — добавить записи с tEq>1.
 */
export const PED_META: Record<PED, { unit: string; tEq: number }> = {
  AAS: { unit: 'мг/нед', tEq: 1.0 },
  insulin: { unit: 'МЕ/день', tEq: 0 },
  MGF: { unit: 'мкг/нед', tEq: 0 },
  IGF1: { unit: 'мкг/день', tEq: 0 },
  GH: { unit: 'МЕ/день', tEq: 0 },
};

/**
 * Testosterone-equivalent факторы отдельных ААС-веществ (Фаза 2.9).
 * Агрегированный ключ `AAS` = чистый тестостерон (tEq 1.0). Если в pedDoses
 * переданы конкретные вещества (tren/deca/eq/prim/masteron…), их дозы
 * конвертируются по этим факторам для честного risk-threshold расчёта.
 */
export const AAS_SUBSTANCE_TEQ: Record<string, number> = {
  // эфиры тестостерона / чистый тест
  test: 1.0, test_e: 1.0, test_enan: 1.0, test_c: 1.0, test_cyp: 1.0, test_p: 1.0, test_prop: 1.0, test_susp: 1.0, sustanon: 1.0,
  // 19-нор (прогестиновая активность)
  deca: 0.7, nandrolone: 0.7, npp: 0.7, deca_200: 0.7,
  // trenbolone — самый андрогенный (trena = Tren Acetate, не Tbol)
  tren: 2.5, tren_ace: 2.5, tren_acet: 2.5, trena: 2.5, tren_e: 2.5, tren_hex: 2.5,
  // прочие инъекционные
  // 26.09.2026 (аудит): `bold_undec` — КАНОНИЧЕСКИЙ id болденона (ped-alias-map:
  // boldenone → bold_undec). Без него resolveTequivKey('bold_undec') возвращал ''
  // и доза болденона молча выпадала из T-эквивалента (риск-порог занижался).
  equipoise: 0.9, eq: 0.9, boldenone: 0.9, bold_undec: 0.9, boldenone_undecylenate: 0.9,
  primobolan: 0.5, prim: 0.5, prim_enan: 0.5,
  masteron: 0.9, drostanolone: 0.9, drost: 0.9,
  dhb: 1.0, trest: 3.0, ment: 3.0, trestolone: 3.0,
  // оральные 17α и SARMs
  winstrol: 2.0, stan: 2.0, stanozolol: 2.0,
  anavar: 0.8, oxan: 0.8, oxandrolone: 0.8,
  dianabol: 3.5, dbol: 3.5, methand: 3.5, methandienone: 3.5,
  anadrol: 3.5, oxymetholone: 3.5, adrol: 3.5,
  turinabol: 1.5, tbol: 1.5,
  superdrol: 4.0, sdrol: 4.0,
  proviron: 0.6, mesterolone: 0.6,
  halotestin: 5.0, fluoxymesterone: 5.0, halo: 5.0,
  sarm: 0.4, ostarine: 0.3, lgd: 0.5, lgd4033: 0.5, rad140: 0.5, yk11: 0.8,
};

function resolveTequivKey(raw: string): string {
  const k = String(raw).toLowerCase().replace(/[^a-z0-9_]/g, '').trim();
  if (AAS_SUBSTANCE_TEQ[k] != null) return k;
  const aliasMap: Record<string, string> = {
    bold_cyp: 'boldenone',
    bold_ace: 'boldenone',
    nandro_dec: 'nandrolone',
  };
  if (aliasMap[k]) return aliasMap[k];
  // Частичные совпадения: 'tren_acetate' → tren; 'deca_200' → deca; 'eq' → eq
  const parts = [k];
  for (const cand of Object.keys(AAS_SUBSTANCE_TEQ)) {
    if (k.startsWith(cand) && AAS_SUBSTANCE_TEQ[k] == null) parts.push(cand);
  }
  for (const p of parts) if (AAS_SUBSTANCE_TEQ[p] != null) return p;
  return '';
}

/**
 * Суммарная тестостерон-эквивалентная доза из pedDoses.
 * Учитывает агрегированный `AAS` ключ (tEq 1.0) + конкретные вещества.
 */
export function computeAASEquivDose(pedDoses?: Record<string, number>): number {
  const doses = pedDoses || {};
  const aasVal = parseDose(doses['AAS']) * (PED_META.AAS?.tEq ?? 1.0);
  let specificTotal = 0;
  for (const [k, v] of Object.entries(doses)) {
    if (k === 'AAS') continue;
    const canon = resolveTequivKey(k);
    if (!canon || AAS_SUBSTANCE_TEQ[canon] == null) continue;
    specificTotal += parseDose(v) * AAS_SUBSTANCE_TEQ[canon];
  }
  if (aasVal > 0 && specificTotal > 0 && Math.abs(aasVal - Math.round(specificTotal)) <= 2) {
    return Math.round(specificTotal * 10) / 10;
  }
  return Math.round((aasVal + specificTotal) * 10) / 10;
}

/**
 * Дозо-зависимые множители MRV для каждого PED.
 * Ключ — порог дозы, значение — множитель MRV (относительно натурала = 1.0).
 * Интерполяция линейна между порогами; выше последнего — cap.
 *
 * Источники: Israetel RP (enhanced volume landmarks), Helms MAAS, Pediaa/muscle-
 * builder Pro данные. Пороги подобраны под реальную практику бодибилдинга.
 *
 * Единицы доз:
 *  - AAS: мг тестостерона-эквивалента / нед (test-e = 1.0, deca = 0.7×мг, tren = 2.5×мг)
 *  - insulin: МЕ / день
 *  - MGF: мкг / нед
 *  - IGF1: мкг / день
 *  - GH: МЕ / день
 */
const PED_DOSE_CURVES: Record<PED, { threshold: number; mrv: number; rec: number }[]> = {
  AAS: [
    { threshold: 0,    mrv: 1.00, rec: 1.00 },   // натурал
    { threshold: 125,  mrv: 1.10, rec: 1.10 },   // TRT-низ
    { threshold: 250,  mrv: 1.18, rec: 1.18 },   // TRT-высокий / лёгкий курс
    { threshold: 500,  mrv: 1.35, rec: 1.35 },   // стандартный курс
    { threshold: 750,  mrv: 1.45, rec: 1.42 },
    { threshold: 1000, mrv: 1.52, rec: 1.48 },   // продвинутый курс
    { threshold: 1500, mrv: 1.60, rec: 1.54 },
    { threshold: 2000, mrv: 1.66, rec: 1.58 },   // heavy курс
    { threshold: 3000, mrv: 1.70, rec: 1.62 },   // cap (mega-dose, >3000 не добавляет)
  ],
  insulin: [
    { threshold: 0,  mrv: 1.00, rec: 1.00 },
    { threshold: 5,  mrv: 1.15, rec: 1.12 },
    { threshold: 10, mrv: 1.28, rec: 1.22 },
    { threshold: 15, mrv: 1.32, rec: 1.26 },
    { threshold: 20, mrv: 1.35, rec: 1.28 },
    { threshold: 30, mrv: 1.38, rec: 1.30 },
    { threshold: 40, mrv: 1.40, rec: 1.32 },  // cap
  ],
  MGF: [
    { threshold: 0,   mrv: 1.00, rec: 1.00 },
    { threshold: 100, mrv: 1.05, rec: 1.06 },
    { threshold: 200, mrv: 1.10, rec: 1.10 },
    { threshold: 300, mrv: 1.13, rec: 1.12 },
    { threshold: 400, mrv: 1.15, rec: 1.14 },  // cap
  ],
  IGF1: [
    { threshold: 0,  mrv: 1.00, rec: 1.00 },
    { threshold: 25, mrv: 1.10, rec: 1.10 },
    { threshold: 50, mrv: 1.18, rec: 1.16 },
    { threshold: 75, mrv: 1.22, rec: 1.19 },
    { threshold: 100, mrv: 1.25, rec: 1.22 },  // cap
  ],
  GH: [
    { threshold: 0,  mrv: 1.00, rec: 1.00 },
    { threshold: 2,  mrv: 1.15, rec: 1.18 },
    { threshold: 4,  mrv: 1.22, rec: 1.25 },
    { threshold: 6,  mrv: 1.27, rec: 1.29 },
    { threshold: 8,  mrv: 1.30, rec: 1.32 },
    { threshold: 12, mrv: 1.33, rec: 1.35 },
    { threshold: 15, mrv: 1.35, rec: 1.37 },  // cap
  ],
};

/** Интерполяция множителя по дозе на кривой PED. */
function interpolateDose(ped: PED, dose: number): { mrv: number; rec: number } {
  const curve = PED_DOSE_CURVES[ped];
  if (!curve || curve.length === 0) return { mrv: 1, rec: 1 };
  if (!Number.isFinite(dose) || dose <= 0) return { mrv: 1, rec: 1 };
  // Ниже первого порога (или threshold=0) — берём первый ненулевой
  let prev = curve[0];
  for (let i = 1; i < curve.length; i++) {
    const pt = curve[i];
    if (dose <= pt.threshold) {
      const span = pt.threshold - prev.threshold;
      if (span <= 0) return { mrv: pt.mrv, rec: pt.rec };
      const t = (dose - prev.threshold) / span;
      return {
        mrv: prev.mrv + (pt.mrv - prev.mrv) * t,
        rec: prev.rec + (pt.rec - prev.rec) * t,
      };
    }
    prev = pt;
  }
  // Выше последнего порога — cap
  const last = curve[curve.length - 1];
  return { mrv: last.mrv, rec: last.rec };
}

/** Порог-кап дозы PED: выше него MRV/восстановление больше не растут
 *  (последняя точка кривой). Экспортируется для UI-подсказок. */
export function getPedCap(ped: PED): number {
  const curve = PED_DOSE_CURVES[ped];
  return curve && curve.length > 0 ? curve[curve.length - 1].threshold : 0;
}

/** Унифицированный парсер дозы: число → как есть; строка "500mg"/"1,5г" → число.
 *  P2-2: русская запятая "500,5" → "500.5" перед regex (иначе → 5005).
 *  P0-2: используется и для perPED.dose, и для aasDose (risk-threshold) —
 *  ранее aasDose использовал Number() который возвращал NaN для "500mg".
 *  Fix: г→мг ×1000, мкг остаётся мкг (порядок проверки: мкг → мг → г). */
export function parseDose(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  if (raw != null) {
    const s = String(raw).toLowerCase();
    const num = parseFloat(s.replace(',', '.').replace(/[^0-9.]/g, '')) || 0;
    if (s.includes('мкг') || s.includes('mcg') || s.includes('μg')) return num;
    if (s.includes('мг') || s.includes('mg')) return num;
    if (s.includes('г') || s.includes('g')) return num * 1000;
    return num;
  }
  return 0;
}

/** Множитель courseIntensity — дополнительный boost сверх PED-доз.
 *  Отражает: оральные 17α, высокая частота, прочие факторы "тяжести" курса
 *  не учтённые напрямую дозами ААС/ГР/инсулина. */
const COURSE_INTENSITY_MULT: Record<CourseIntensity, number> = {
  mild: 1.00,
  moderate: 1.04,
  heavy: 1.08,
};

/**
 * Потолок пептидного множителя объёма (MGF/IGF-1).
 * Кривые этих препаратов заканчиваются на ×1.15/×1.25, с убывающей отдачей и
 * интенсивностью — практический максимум стека MGF+IGF-1 ≈ ×1.35. Потолок
 * защищает от случайного «курсового» значения в этом тире.
 */
export const PEPTIDE_MRV_CEILING = 1.4;

/**
 * Дозо-зависимый множитель объёма ТОЛЬКО для пептидов (MGF/IGF-1) — та же
 * кривая и убывающая отдача (×0.85 на препарат), что в `adaptForPEDs`, но без
 * AAS/GH/инсулина. Нужен бюджету/MRV: IGF1-соло не должен получать курс-тир
 * (×2.0), но и не должен оставаться натуралом — его кривая ×1.13–1.24.
 */
export function peptideMrvMultOf(
  peds: string[] = [],
  doses?: Record<string, number>,
  courseIntensity?: string,
): number {
  const d = doses || {};
  const has = (re: RegExp) => peds.some((p) => re.test(String(p)));
  const intensity: CourseIntensity = courseIntensity === 'mild' || courseIntensity === 'heavy'
    ? courseIntensity
    : 'moderate';
  let mult = 1;
  for (const ped of ['MGF', 'IGF1'] as PED[]) {
    const nameHit = ped === 'MGF' ? has(/^(?:peg[-_]?)?mgf$/i) : has(/^igf/i);
    const raw = ped === 'IGF1' ? d['IGF1'] ?? d['IGF'] ?? d['IGF1_LR3'] : d['MGF'] ?? d['PEG-MGF'] ?? d['peg_mgf'];
    const dose = parseDose(raw);
    if (!nameHit && !(dose > 0)) continue;
    // Без дозы — база препарата (как в adaptForPEDs), с дозой — интерполяция кривой.
    const base = dose > 0
      ? interpolateDose(ped, dose)
      : { mrv: PED_EFFECTS[ped].mrvMultiplier };
    mult += (base.mrv - 1) * 0.85;
  }
  if (mult > 1) mult *= COURSE_INTENSITY_MULT[intensity];
  return Math.min(mult, PEPTIDE_MRV_CEILING);
}

export interface PEDAdaptation {
  activePEDs: PED[];
  pedDoses: Record<string, number>;
  courseIntensity: CourseIntensity;
  combinedMrvMultiplier: number;
  combinedRecoveryMultiplier: number;
  periWorkoutCarbs: 'high' | 'moderate' | 'low';
  adjustedMrv: Record<string, number>; // muscle -> скорректированный MRV
  perPED: { ped: PED; dose: number; mrvMult: number; recMult: number }[];
  rationale: string[];
  risks: string[];
}

/**
 * Рассчитать адаптацию по активным PED.
 * @param activePEDs — список активных веществ
 * @param baseMrv — базовый MRV по мышцам (из volume-landmarks)
 * @param pedDoses — дозы PED (мг/нед или МЕ/день или мкг). Ключи: 'AAS','insulin','MGF','IGF1','GH'.
 *                   Если не переданы — используется базовый множитель PED_EFFECTS (старый behaviour).
 * @param courseIntensity — интенсивность курса (mild/moderate/heavy). Дополнительный MRV boost.
 */
export function adaptForPEDs(
  activePEDs: PED[],
  baseMrv: Record<string, number>,
  pedDoses?: Record<string, number>,
  courseIntensity?: CourseIntensity,
): PEDAdaptation {
  const doses = pedDoses || {};
  const intensity: CourseIntensity = courseIntensity || 'moderate';
  const intensityMult = COURSE_INTENSITY_MULT[intensity];

  let mrvMult = 1, recMult = 1;
  let carbs: 'high' | 'moderate' | 'low' = 'moderate';
  const rationale: string[] = [];
  const risks: string[] = [];
  const perPED: { ped: PED; dose: number; mrvMult: number; recMult: number }[] = [];

  for (const ped of activePEDs) {
    const base = PED_EFFECTS[ped];
    if (!base) continue;
    // P2-12: previously `Number(doses[ped]) || 0` silently returned 0 for string doses
    // like "500mg" (NaN → 0 → fallback to base multiplier, losing dose-aware precision).
    // P0-2: unified parser via parseDose() — handles "500mg", "1,5г", numbers.
    // Если агрегированный ключ 'AAS' не задан явно, но в pedDoses переданы
    // отдельные вещества (test_e/tren_ace/deca...), берём их T-equiv как дозу AAS.
    const explicitAas = parseDose(doses['AAS']);
    const equivAas = ped === 'AAS' && !(explicitAas > 0) ? computeAASEquivDose(doses) : 0;
    const rawDose = ped === 'AAS' && !(explicitAas > 0) ? equivAas : parseDose(doses[ped]);
    const dose = rawDose;
    const doseProvided = (ped in doses) || (ped === 'AAS' && equivAas > 0);
    let doseMrv: number, doseRec: number;
    if (doseProvided && PED_DOSE_CURVES[ped]) {
      const interp = interpolateDose(ped, dose);
      doseMrv = interp.mrv;
      doseRec = interp.rec;
    } else {
      doseMrv = base.mrvMultiplier;
      doseRec = base.recoveryMultiplier;
    }
    // Комбинирование с убывающей отдачей — diminishing 0.85.
    mrvMult += (doseMrv - 1) * 0.85;
    recMult += (doseRec - 1) * 0.85;
    if (base.periWorkoutCarbs === 'high') carbs = 'high';
    perPED.push({ ped, dose, mrvMult: doseMrv, recMult: doseRec });
    const doseStr = dose > 0 ? ` (${dose} ${ped === 'AAS' ? 'мг/нед' : ped === 'insulin' || ped === 'GH' ? 'МЕ/день' : 'мкг'})` : '';
    rationale.push(`${ped}${doseStr}: MRV ×${doseMrv.toFixed(2)}, восст ×${doseRec.toFixed(2)} — ${base.notes}`);
    // Кап-пояснение: выше порога кривая не растёт — повышение дозы бестолку.
    if (doseProvided && dose > getPedCap(ped)) {
      rationale.push(`${ped}: доза ${dose} выше капа ${getPedCap(ped)} — дальнейшее повышение НЕ увеличивает MRV/восстановление (потолок кривой).`);
    }
  }

  // GH + инсулин синергия: IGF-1 × инсулин = +15% к комбинированному эффекту
  const hasGH = activePEDs.includes('GH');
  const hasInsulin = activePEDs.includes('insulin');
  if (hasGH && hasInsulin) {
    const ghMrv = perPED.find(p => p.ped === 'GH')?.mrvMult ?? 1;
    const insMrv = perPED.find(p => p.ped === 'insulin')?.mrvMult ?? 1;
    const ghRec = perPED.find(p => p.ped === 'GH')?.recMult ?? 1;
    const insRec = perPED.find(p => p.ped === 'insulin')?.recMult ?? 1;
    const synergyMrv = (ghMrv - 1) * (insMrv - 1) * 0.15;
    const synergyRec = (ghRec - 1) * (insRec - 1) * 0.15;
    mrvMult += synergyMrv;
    recMult += synergyRec;
    rationale.push(`GH+инсулин синергия: +MRV ×${(1+synergyMrv).toFixed(3)}, +восст ×${(1+synergyRec).toFixed(3)} (IGF-1 × инсулин).`);
  }

  // Course intensity boost (поверх PED-множителя)
  // P0-fix: используем mrvMult > 1 вместо perPED.length > 0 —
  // если все PED имеют dose=0 (явно отключены), mrvMult остаётся 1.0
  // и intensity не применяется (корректно: нет PED → нет intensity boost).
  if (mrvMult > 1 && intensityMult > 1) {
    mrvMult *= intensityMult;
    rationale.push(`Интенсивность курса (${intensity}): дополнительный MRV ×${intensityMult.toFixed(2)} (оральные/частота/прочее).`);
  }

  // Суммарный множитель: натурал = 1.0, соло-ААС 500мг = ~1.30, полный стек heavy = до 2.0
  // P1-1: cap повышен с 1.85 → 2.0 — мега-стек (AAS 3000+insulin 40+GH 15+IGF1 100+MGF 400)
  // оправдывает больший MRV, разница между AAS-only и полным стеком не должна стираться.
  // B8: recMult cap синхрон с mrvMult, чтобы не было рассинхрона.
  mrvMult = Math.min(mrvMult, 2.0);
  recMult = Math.min(recMult, 2.0);
  const adjustedMrv: Record<string, number> = {};
  for (const m of Object.keys(baseMrv)) adjustedMrv[m] = Math.round(baseMrv[m] * mrvMult);

  // риски (BB15c — интеграция с risk-engine/pharma-interactions)
  // P0-2: унифицированный парсер (ранее Number() возвращал NaN для "1500mg" → warning не срабатывал).
  // P2-3: PED_META.tEq — testosterone-equivalent factor для risk-threshold.
  // Tren (tEq=2.5) 500 мг = 750 T-equiv → ближе к порогу 1500. Пока AAS tEq=1.0.
  const aasDose = parseDose(doses['AAS']);
  // Фаза 2.9: T-equiv учитывает конкретные ААС-вещества (tren ×2.5, deca ×0.7, …),
  // а не только агрегированный ключ AAS (tEq 1.0).
  const aasTEquiv = computeAASEquivDose(doses);
  if (activePEDs.includes('insulin')) risks.push('Инсулин: риск гипогликемии — контроль глюкозы, достаточные углеводы вокруг тренировки.');
  if (activePEDs.includes('GH')) risks.push('ГР: инсулинорезистентность при длительном использовании, возможны отёки.');
  if (activePEDs.includes('insulin') && activePEDs.includes('GH')) risks.push('Инсулин + ГР: синергия, но рост риска гипогликемии и инсулинорезистентности.');
  // P1-4: risks для IGF1 и MGF — ранее отсутствовали.
  if (activePEDs.includes('IGF1')) risks.push('IGF-1: риск гипогликемии (схож с инсулином), возможна артралгия.');
  if (activePEDs.includes('MGF')) risks.push('MGF: непредсказуемая локальная гипертрофия, отёчность, болезненность в месте инъекции.');
  if (activePEDs.includes('AAS')) {
    risks.push('ААС: контроль гематокрита, эстрадиола, липидов, оси HPTA.');
    const shownAas = aasDose > 0 ? aasDose : Math.round(aasTEquiv);
    if (aasTEquiv >= 1500) risks.push(`⚠ Высокая доза ААС (${shownAas} мг/нед, T-equiv ${aasTEquiv}): риск эритроцитоза (HCT>54), гипертонии, дислипидемии. Сократить объём при росте АД/усталости.`);
  }
  if (activePEDs.length > 0) {
    rationale.push('ⓘ Оценки MRV/T-equiv ориентировочные (harm-reduction модель, не медназначение) — корректируйте объём по восстановлению и анализам.');
  }

  return {
    activePEDs, pedDoses: doses, courseIntensity: intensity,
    combinedMrvMultiplier: mrvMult,
    combinedRecoveryMultiplier: recMult, periWorkoutCarbs: carbs, adjustedMrv,
    perPED, rationale, risks,
  };
}

export interface FemalePedSafetyResult {
  virilizationRisk: 'none' | 'moderate' | 'high';
  teqMgPerWeek: number;
  warnings: string[];
  redFlags: string[];
  /** Множитель капа MRV для женского курса (дозы у женщин кратно ниже мужских). */
  mrvScale: number;
}

/** Female PED Safety Layer: оценка риска вирилизации, красных флагов и адекватности MRV. */
export function assessFemalePedSafety(input: {
  sex?: string;
  peds?: string[];
  pedDoses?: Record<string, number>;
}): FemalePedSafetyResult {
  if (input.sex !== 'female') {
    return { virilizationRisk: 'none', teqMgPerWeek: 0, warnings: [], redFlags: [], mrvScale: 1 };
  }
  const peds = (input.peds || []).map((x) => String(x).toLowerCase());
  const doses = input.pedDoses || {};
  const teq = computeAASEquivDose(doses);
  const warnings: string[] = [];
  const redFlags: string[] = [];
  const highAndroRe = /tren|test|mast|drost|stan|winstrol|dbol|methan|anadrol|oxymeth|adrol|superdrol|sdrol|halo|deca|nandro|npp|trest|ment|dhb|bold|equip|tbol|turinabol|methyltest|sust/i;
  const hasHighAndro = peds.some((p) => highAndroRe.test(p))
    || Object.entries(doses).some(([k, v]) => parseDose(v) > 0 && highAndroRe.test(k));
  const hasMildFemaleOral = peds.some((p) => /oxan|anavar|prim|aas/.test(p)) || teq > 0;

  let risk: FemalePedSafetyResult['virilizationRisk'] = 'none';
  if (hasHighAndro || teq >= 50) {
    risk = 'high';
    warnings.push(`⚠ Женский профиль: высокий риск вирилизации (${teq > 0 ? `~${teq} мг T-equiv/нед, ` : ''}высокоандрогенный профиль). Безопасные женские протоколы не используют мужские дозировки и стероиды с высоким АИ.`);
  } else if (hasMildFemaleOral) {
    risk = 'moderate';
    warnings.push('⚠ Женский профиль: даже мягкие средства (оксандролон/примоболан) несут дозо- и длительностно-зависимый риск вирилизации. Не применять мужские дозы.');
  }

  if (risk !== 'none') {
    redFlags.push('🚨 Стоп-сигналы вирилизации: огрубение/охриплость голоса, гипертрофия клитора, быстрое оволосение лица/тела, стойкая аменорея — повод немедленно прекратить приём и обратиться к эндокринологу.');
  }

  const mrvScale = risk === 'none' ? 1 : risk === 'high' ? 0.78 : 0.85;
  return { virilizationRisk: risk, teqMgPerWeek: teq, warnings, redFlags, mrvScale };
}

/** Описание для UI. */
export function explainPEDAdaptation(a: PEDAdaptation): string {
  const lines = [
    `Активные PED: ${a.activePEDs.join(', ') || 'нет (натурал)'}`,
    `Суммарный MRV×${a.combinedMrvMultiplier.toFixed(2)}, восстановление×${a.combinedRecoveryMultiplier.toFixed(2)}`,
    `Пери-WO углеводы: ${a.periWorkoutCarbs}`,
    ...a.rationale.map(x => '✓ ' + x),
    ...a.risks.map(x => '! ' + x),
  ];
  return lines.join('\n');
}
