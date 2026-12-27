/**
 * clinical-risk-scores.ts — клинический слой оценки рисков (Phase 1
 * медицинского решения, docs/RISK-V7-MEDICAL-EVIDENCE-2026-12-27.md).
 *
 * Что это: только проверяемые клинические блоки по каноническим лабораторным
 * порогам приложения и опубликованным данным — без «вероятностей события» и
 * синтетических процентов:
 *  - ССЗ-контекст (популяционные данные ААС + факторы риска по канонам +
 *    официальный SCORE2 ESC 2021 — 10-летний риск ССЗ, возраст 40–69 —
 *    SCORE2-Diabetes ESC 2023 для СД 2 типа 40–69, SCORE2-OP для 70+;
 *    PREVENT AHA 2023/2024 — 10- и 30-летний риск общего ССЗ, возраст 30–79);
 *  - печень: FIB-4 (`calcFIB4`) + флаг 17α-оральных ААС;
 *  - почки: eGFR + UACR → heat map KDIGO 2024;
 *  - гематокрит: `HCT_THRESHOLDS`/`HCT_STEPS`;
 *  - HPG-ось: TT/LH/FSH по `getLabNorm`.
 *
 * Правила:
 *  - каждый порог берётся из существующего канона (`getLabNorm`,
 *    `HCT_THRESHOLDS`, `HCT_STEPS`, `calcFIB4`, `classifyAlbuminuria`,
 *    `gfrCategoryOf`, `UACR_MG_MMOL_TO_MG_G`, `LDL_FLAG_STEPS`, `TG_FLAG_STEPS`,
 *    `HDL_LOW`) или из источников, названных в docs/RISK-V7-MEDICAL-EVIDENCE;
 *  - нет данных → статус `unknown` и честное «нет данных», а не «норма»;
 *  - никаких NaN/Infinity в выходе; модуль чистый (без UI/React), детерминированный.
 */
import { TT_NMOL_TO_NG_DL, UACR_MG_MMOL_TO_MG_G } from '../core/constants';
import { calcFIB4 } from '../core/metabolic-constants';
import { mapToUcumCode } from '../core/labs-mapping';
import { getLabNorm, HCT_STEPS, HCT_THRESHOLDS, HDL_LOW, LDL_FLAG_STEPS, TG_FLAG_STEPS } from './lab-norms.engine';
import { readFlatLabs } from './lab-flat';
import { canonicalLabValues } from './lab-code-bridge';
import { PHARMA_DB } from '../core/pharma-database';
import { resolvePedAlias } from '../data/ped-alias-map';
import { ORAL_17ALPHA_IDS } from '../data/ped-potency-table';
import {
  ckdEpi2021,
  classifyAlbuminuria,
  gfrCategoryOf,
  type AlbuminuriaCategory,
  type GfrCategory,
} from './protein-kidney-tolerance.engine';
import { PREVENT_MODEL_LABEL, computePrevent } from './prevent-equations';

export type ClinicalRiskStatus = 'ok' | 'attention' | 'high' | 'unknown';
export type ClinicalRiskBlockId = 'cvd' | 'hepatic' | 'renal' | 'hematocrit' | 'hpg';

export interface ClinicalRiskBlock {
  id: ClinicalRiskBlockId;
  title: string;
  status: ClinicalRiskStatus;
  /** Краткое значение блока (FIB-4, Gx · Ay · риск, HCT %, TT…); нет — если данных нет. */
  value?: string;
  summary: string;
  details: string[];
  evidence: string[];
}

export interface ClinicalRiskResult {
  blocks: ClinicalRiskBlock[];
  disclaimer: string;
  sources: string[];
}

export interface ClinicalLabInput {
  code?: string;
  name?: string;
  value?: number;
  unit?: string;
  bound?: '<' | '>' | string;
  date?: string;
  /** Архивная (удалённая) запись дневника анализов — в расчёт не идёт. */
  archived?: boolean;
}

export interface ClinicalCourseInput {
  substanceId?: string;
  [key: string]: unknown;
}

export interface ClinicalRiskInput {
  labs: ClinicalLabInput[];
  age?: number;
  sex?: 'male' | 'female';
  course?: ClinicalCourseInput[];
  /** Текущее курение (для SCORE2). */
  smoker?: boolean;
  /** Систолическое АД, мм рт. ст. (для SCORE2; допустимо 60–260). */
  sbp?: number;
  /** Регион риска SCORE2 (ESC 2021). */
  score2Region?: Score2Region;
  /** Диабет в профиле: SCORE2 (<70) не применима, SCORE2-OP (70+) и PREVENT — предиктор. */
  diabetes?: boolean;
  /** Возраст диагностики диабета (лет) — вход SCORE2-Diabetes для 40–69 с СД 2 типа. */
  diabetesAge?: number;
  /** Установленные ССЗ в профиле — SCORE2/SCORE2-OP не применимы (вторичная профилактика). */
  establishedCvd?: boolean;
  /** ИМТ, кг/м² (для PREVENT; из профиля рост/вес). */
  bmi?: number;
  /** Терапия артериальной гипертензии (для PREVENT). */
  bpTreat?: boolean;
  /** Приём статинов (для PREVENT). */
  statin?: boolean;
}

export const CLINICAL_RISK_DISCLAIMER =
  'Клинические шкалы — ориентиры на основе канонических лабораторных порогов и опубликованных данных; это не диагноз, не назначение и не замена врачу. У пользователей ААС валидированных прогнозных шкал нет; при отклонениях обратитесь к врачу.';

/**
 * Источники блока (PMID/DOI — из docs/RISK-V7-MEDICAL-EVIDENCE-2026-12-27.md;
 * DOI проверены Crossref на дату документа).
 */
export const CLINICAL_RISK_SOURCES: readonly string[] = [
  'Windfeld-Mathiasen et al. Circulation 2025;151(12):828-834. PMID 39945117. DOI 10.1161/CIRCULATIONAHA.124.071117',
  'SCORE2 (ESC 2021). Eur Heart J 2021;42:2439-2454. PMID 34120177. DOI 10.1093/eurheartj/ehab309',
  '2021 ESC Guidelines on cardiovascular disease prevention in clinical practice. Eur Heart J 2021;42:3227-3337. PMID 34458905. DOI 10.1093/eurheartj/ehab484 — категории риска SCORE2 (низкий–умеренный / высокий / очень высокий)',
  'SCORE2-OP (70+). Eur Heart J 2021;42:2455-2467. PMID 34120185. DOI 10.1093/eurheartj/ehab312',
  'SCORE2-Diabetes (ESC 2023). Eur Heart J 2023;44(28):2544-2556. PMID 37247330. DOI 10.1093/eurheartj/ehad260 — 10-летний риск ССЗ при СД 2 типа, 40–69 лет',
  '2023 ESC Guidelines for the management of cardiovascular disease in patients with diabetes. Eur Heart J 2023;44(39):4043-4140. PMID 37622663. DOI 10.1093/eurheartj/ehad192 — категории риска SCORE2-Diabetes (низкий / умеренный / высокий / очень высокий)',
  'IFCC–NGSP master equation: NGSP (%) = 0.09148 × IFCC (ммоль/моль) + 2.152. Clin Chem 2004;50(1):166-174. PMID 14709644. DOI 10.1373/clinchem.2003.024802; Clin Chem 2008;54(8):1379-1385. PMID 18539643. DOI 10.1373/clinchem.2008.103556',
  'PREVENT (AHA 2023). Circulation 2023;148(24):1982-2004. PMID 37947094. DOI 10.1161/CIR.0000000000001191',
  'PREVENT equations (AHA 2024). Circulation 2024;149(6):430-449. PMID 37947085. DOI 10.1161/CIRCULATIONAHA.123.067626; поправка (2026-10-27): Circulation, DOI 10.1161/CIR.0000000000001491',
  'Niedfeldt. Curr Sports Med Rep 2018;17(3):97-102. PMID 29521706. DOI 10.1249/JSR.0000000000000467',
  'LiverTox: Androgenic Steroids (NCBI Bookshelf). PMID 31644236',
  'FIB-4 accuracy. Clin Gastroenterol Hepatol 2022;20(11):2525-2533. PMID 34971806. DOI 10.1016/j.cgh.2021.12.034',
  'KDIGO 2024 CKD guideline. Kidney Int 2024;105(4S):S117-S314. PMID 38490803. DOI 10.1016/j.kint.2023.10.018',
  'KDIGO heat map external validation. Blood Adv 2025. PMID 40829106',
  'Ory et al. J Urol 2022;207(6):1295-1301. PMID 35050717. DOI 10.1097/JU.0000000000002437',
  'Camilleri et al. Res Pract Thromb Haemost 2023;7(7):102215. PMID 38077826. DOI 10.1016/j.rpth.2023.102215',
  'Endocrine Society 2018. J Clin Endocrinol Metab. PMID 29562364. DOI 10.1210/jc.2018-00229',
  'AUA 2018. J Urol. PMID 29601923. DOI 10.1016/j.juro.2018.03.115',
  'Vilar Neto et al. Andrologia 2021;53(7):e14062. PMID 33887077. DOI 10.1111/and.14062',
  'Wenker et al. Asian J Androl 2016. PMID 26908067. DOI 10.4103/1008-682X.173938',
  'Coward et al. Fertil Steril 2014. PMID 24636400. DOI 10.1016/j.fertnstert.2014.02.002',
];

/**
 * Пороги FIB-4 — как в существующем приложении (MetabolicHub: <1.30 низкий,
 * 1.30–2.67 серая зона, >2.67 высокий; ориентир, не диагноз — PMID 34971806).
 */
const FIB4_LOW_BELOW = 1.3;
const FIB4_HIGH_ABOVE = 2.67;

type KnownSex = 'male' | 'female';

/** Конечное число из входа (NaN/Infinity/нечисло → undefined). */
function finiteNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function numText(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '—';
  const k = 10 ** digits;
  return String(Math.round(v * k) / k);
}

function positive(values: Record<string, number>, code: string): number | undefined {
  const v = values[code];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
}

function nonNegative(values: Record<string, number>, code: string): number | undefined {
  const v = values[code];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function knownSex(sex: ClinicalRiskInput['sex']): KnownSex {
  return sex === 'female' ? 'female' : 'male';
}

/**
 * Последняя запись по каждому каноническому коду (строка даты; запись без даты
 * считается самой старой, при равных датах побеждает более поздняя в массиве),
 * затем единицы приводятся к «плоскому миру» каноном (`readFlatLabs`:
 * единица бланка главнее догадки, непереводимые записи не идут в расчёт) и
 * имена — к кодам склада (`canonicalLabValues`).
 */
function readCanonicalLabs(labs: ClinicalLabInput[] | undefined): Record<string, number> {
  if (!Array.isArray(labs) || labs.length === 0) return {};
  const latest = new Map<string, { code: string; value: number; unit?: string; date: string }>();
  for (const raw of labs) {
    if (!raw || typeof raw !== 'object') continue;
    // Архивные (удалённые пользователем) записи в расчёт не идут — иначе старая
    // «последняя по дате» архивная запись подменяла бы актуальные значения.
    if (raw.archived === true) continue;
    const sourceCode = String(raw.code ?? raw.name ?? '').trim();
    if (!sourceCode) continue;
    const code = mapToUcumCode(sourceCode).trim().toUpperCase();
    if (!code) continue;
    const value = finiteNumber(raw.value);
    if (value === undefined) continue;
    const date = typeof raw.date === 'string' ? raw.date : '';
    const prev = latest.get(code);
    if (!prev || date >= prev.date) {
      latest.set(code, { code, value, unit: raw.unit == null ? undefined : String(raw.unit), date });
    }
  }
  if (latest.size === 0) return {};
  const flat = readFlatLabs(
    Array.from(latest.values()).map((entry) => ({ code: entry.code, value: entry.value, unit: entry.unit })),
  );
  return canonicalLabValues(flat.values);
}

// ─────────────────────────────────────────────────────────────────────────────
// 0. SCORE2 (ESC 2021) — 10-летний риск ССЗ (фатальный + нефатальный)
// ─────────────────────────────────────────────────────────────────────────────

export type Score2Region = 'low' | 'moderate' | 'high' | 'very_high';
/** Категории риска SCORE2 по ESC 2021: низкий–умеренный / высокий / очень высокий. */
export type Score2Category = 'low_to_moderate' | 'high' | 'very_high';

export interface Score2Input {
  age?: number;
  sex?: 'male' | 'female';
  smoker?: boolean;
  sbp?: number;
  totalChol?: number;
  hdl?: number;
  region?: Score2Region;
  /** Диабет — критерий исключения SCORE2 (ESC 2021). */
  diabetes?: boolean;
  /** Установленные ССЗ — модель только для первичной профилактики. */
  establishedCvd?: boolean;
}

export type Score2Result =
  | { status: 'ok'; riskPct: number; category: Score2Category }
  | { status: 'unavailable'; missing: string[]; reason: string };

export const SCORE2_CATEGORY_LABEL: Record<Score2Category, string> = {
  low_to_moderate: 'низкий–умеренный риск',
  high: 'высокий риск',
  very_high: 'очень высокий риск',
};

const SCORE2_REGION_LABEL: Record<Score2Region, string> = {
  low: 'низкий',
  moderate: 'умеренный',
  high: 'высокий',
  very_high: 'очень высокий',
};

/** Подписи обязательных входов SCORE2 / SCORE2-OP для сообщения «нет данных». */
const SCORE2_FIELD_LABEL = {
  age: 'возраст 40 и старше',
  sex: 'пол',
  smoker: 'статус курения',
  sbp: 'САД',
  totalChol: 'общий холестерин (ОХС)',
  hdl: 'ЛПВП',
  region: 'регион риска SCORE2',
  diabetes: 'диабет (да/нет)',
} as const;

/**
 * Коэффициенты SCORE2 для возраста 40–69 лет без диабета и установленных ССЗ.
 * Источник: SCORE2 working group, Eur Heart J 2021;42(25):2439-2454, PMID 34120177,
 * DOI 10.1093/eurheartj/ehab309 (Supplementary Material, p. 9); сверено с двумя
 * независимыми открытыми реализациями: dvicencio/RiskScorescvd (R/11_SCORE2_func.R)
 * и raminrzn/score2pexa (R/score2.R).
 * Члены диабета (0.6457·dm ♂ / 0.8096·dm ♀ и взаимодействие с возрастом) в
 * формуле есть для общей калибровки, но в SCORE2 dm всегда 0 (диабет — критерий
 * исключения), поэтому в линейный предиктор не входят.
 */
const SCORE2_COEF = {
  male: {
    age: 0.3742,
    smoke: 0.6012,
    sbp: 0.2777,
    tc: 0.1458,
    hdl: -0.2698,
    ageSmoke: -0.0755,
    ageSbp: -0.0255,
    ageTc: -0.0281,
    ageHdl: 0.0426,
    s0: 0.9605,
  },
  female: {
    age: 0.4648,
    smoke: 0.7744,
    sbp: 0.3131,
    tc: 0.1002,
    hdl: -0.2606,
    ageSmoke: -0.1088,
    ageSbp: -0.0277,
    ageTc: -0.0226,
    ageHdl: 0.0613,
    s0: 0.9776,
  },
} as const;

/**
 * Региональная рекалибровка SCORE2: risk = 1 − exp(−exp(a + b·ln(−ln(1 − p0)))).
 * Пары (a, b) — SCORE2 working group, Eur Heart J 2021;42(25):2439-2454.
 */
const SCORE2_RECALIBRATION: Record<Score2Region, Record<KnownSex, readonly [number, number]>> = {
  low: { male: [-0.5699, 0.7476], female: [-0.738, 0.7019] },
  moderate: { male: [-0.1565, 0.8009], female: [-0.3143, 0.7701] },
  high: { male: [0.3207, 0.936], female: [0.571, 0.9369] },
  very_high: { male: [0.5836, 0.8294], female: [0.9412, 0.8329] },
};

const SCORE2_REGIONS: readonly Score2Region[] = ['low', 'moderate', 'high', 'very_high'];

/**
 * Коэффициенты SCORE2-OP (70 лет и старше; диабет — предиктор модели, в отличие
 * от SCORE2). Источник: SCORE2-OP working group, Eur Heart J 2021;42(25):2455-2467,
 * PMID 34120185, DOI 10.1093/eurheartj/ehab312 (Supplementary Methods Table 3);
 * сверено с открытой реализацией dvicencio/RiskScorescvd 0.4.0
 * (R/11_SCORE2_func.R, MIT) и 10 её валидационными примерами (18.6 / 15.2 /
 * 13.3 / 6.1 / 23.9 / 20.0 / 29.2 / 19.0 / 40.8 / 46.2 %).
 * Формула: p0 = 1 − s0^exp(LP + offset), затем региональная рекалибровка (a, b).
 */
const SCORE2_OP_COEF = {
  male: {
    ageC: 0.0634,
    dm: 0.4245,
    smoke: 0.3524,
    sbp: 0.0094,
    tc: 0.085,
    hdl: -0.3564,
    ageDm: -0.0174,
    ageSmoke: -0.0247,
    ageSbp: -0.0005,
    ageTc: 0.0073,
    ageHdl: 0.0091,
    s0: 0.7576,
    offset: -0.0929,
  },
  female: {
    ageC: 0.0789,
    dm: 0.601,
    smoke: 0.4921,
    sbp: 0.0102,
    tc: 0.0605,
    hdl: -0.304,
    ageDm: -0.0107,
    ageSmoke: -0.0255,
    ageSbp: -0.0004,
    ageTc: -0.0009,
    ageHdl: 0.0154,
    s0: 0.8082,
    offset: -0.229,
  },
} as const;

/** Региональная рекалибровка SCORE2-OP (70+): пары (a, b) — Supplementary Methods Table 3. */
const SCORE2_OP_RECALIBRATION: Record<Score2Region, Record<KnownSex, readonly [number, number]>> = {
  low: { male: [-0.34, 1.19], female: [-0.52, 1.01] },
  moderate: { male: [0.01, 1.25], female: [-0.1, 1.1] },
  high: { male: [0.08, 1.15], female: [0.38, 1.09] },
  very_high: { male: [0.05, 0.7], female: [0.38, 0.69] },
};

/**
 * Категории риска SCORE2 / SCORE2-OP по ESC 2021 (Visseren et al., Eur Heart J
 * 2021;42(34):3227-3337, PMID 34458905, DOI 10.1093/eurheartj/ehab484):
 *  - возраст <50 лет: <2.5% низкий–умеренный, 2.5–<7.5% высокий, ≥7.5% очень высокий;
 *  - возраст 50–69 лет: <5% низкий–умеренный, 5–<10% высокий, ≥10% очень высокий;
 *  - возраст 70 лет и старше (SCORE2-OP): <7.5% низкий–умеренный, 7.5–<15% высокий, ≥15% очень высокий.
 * Категория ставится по округлённому до 0,1% риску, чтобы показанное значение и
 * категория не противоречили.
 */
export function classifyScore2Category(age: number, riskPct: number): Score2Category {
  const lowCut = age < 50 ? 2.5 : age < 70 ? 5 : 7.5;
  const highCut = age < 50 ? 7.5 : age < 70 ? 10 : 15;
  if (riskPct < lowCut) return 'low_to_moderate';
  if (riskPct < highCut) return 'high';
  return 'very_high';
}

/**
 * SCORE2 (40–69 лет) и SCORE2-OP (70 лет и старше) по ESC 2021: 10-летний риск
 * фатального + нефатального ССЗ. Установленные ССЗ — критерий исключения обеих
 * моделей; диабет — критерий исключения SCORE2 (<70; для СД 2 типа 40–69 лет —
 * отдельная модель `computeScore2Diabetes`), но предиктор SCORE2-OP (для 70+
 * требуется явный флаг `diabetes`). Вне диапазонов и при пропусках —
 * unavailable с причиной/списком. Никогда не возвращает NaN/Infinity; риск
 * округляется до 0,1%.
 */
export function computeScore2(input: Score2Input): Score2Result {
  const age = finiteNumber(input?.age);
  const sexRaw: unknown = input?.sex;
  const sex: KnownSex | undefined = sexRaw === 'male' || sexRaw === 'female' ? sexRaw : undefined;
  const smoker = typeof input?.smoker === 'boolean' ? input.smoker : undefined;
  const sbp = finiteNumber(input?.sbp);
  const totalChol = finiteNumber(input?.totalChol);
  const hdl = finiteNumber(input?.hdl);
  const regionRaw: unknown = input?.region;
  const region: Score2Region | undefined =
    typeof regionRaw === 'string' && (SCORE2_REGIONS as readonly string[]).includes(regionRaw)
      ? (regionRaw as Score2Region)
      : undefined;
  const isOp = age !== undefined && age >= 70;

  // 0. Установленные ССЗ — критерий исключения (первичная профилактика, ESC 2021).
  if (input?.establishedCvd === true) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'SCORE2/SCORE2-OP не применимы при установленных ССЗ (модель для первичной профилактики, ESC 2021)',
    };
  }
  // Диабет: для SCORE2 (<70) — критерий исключения; для 70+ — предиктор SCORE2-OP,
  // для 40–69 с СД 2 типа — отдельная модель SCORE2-Diabetes (computeScore2Diabetes).
  if (input?.diabetes === true && !isOp) {
    return {
      status: 'unavailable',
      missing: [],
      reason:
        'SCORE2 не применима при диабете (критерий исключения ESC 2021; для СД 2 типа 40–69 лет — отдельная модель SCORE2-Diabetes)',
    };
  }

  // 1. Возраст < 40 — явная причина: ниже 40 лет ни SCORE2, ни SCORE2-OP не применимы.
  if (age !== undefined && age < 40) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `возраст ${numText(age, 1)} — SCORE2 применим к возрасту 40–69 лет, SCORE2-OP — 70 лет и старше`,
    };
  }

  // 2. САД вне правдоподобного диапазона 60–260 мм рт. ст. — не считаем.
  if (sbp !== undefined && (sbp < 60 || sbp > 260)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `САД ${numText(sbp, 0)} мм рт. ст. вне допустимого диапазона 60–260`,
    };
  }

  // 3. Обязательные входы; нечисловые или ≤0 ОХС/ЛПВП считаются отсутствующими.
  const missing: string[] = [];
  if (age === undefined) missing.push(SCORE2_FIELD_LABEL.age);
  if (sex === undefined) missing.push(SCORE2_FIELD_LABEL.sex);
  if (smoker === undefined) missing.push(SCORE2_FIELD_LABEL.smoker);
  if (sbp === undefined) missing.push(SCORE2_FIELD_LABEL.sbp);
  if (totalChol === undefined || totalChol <= 0) missing.push(SCORE2_FIELD_LABEL.totalChol);
  if (hdl === undefined || hdl <= 0) missing.push(SCORE2_FIELD_LABEL.hdl);
  if (region === undefined) missing.push(SCORE2_FIELD_LABEL.region);
  // Для SCORE2-OP (70+) диабет — предиктор модели, флаг обязателен (нет догадок).
  if (isOp && typeof input?.diabetes !== 'boolean') missing.push(SCORE2_FIELD_LABEL.diabetes);
  if (
    missing.length > 0 ||
    age === undefined ||
    sex === undefined ||
    smoker === undefined ||
    sbp === undefined ||
    totalChol === undefined ||
    hdl === undefined ||
    region === undefined
  ) {
    return { status: 'unavailable', missing, reason: `нет данных (${missing.join(', ')})` };
  }

  // 4. ОХС должен быть выше ЛПВП — иначе значения некорректны.
  if (totalChol <= hdl) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'общий холестерин (ОХС) ≤ ЛПВП — некорректное соотношение липидов',
    };
  }

  // 5. Линейный предиктор и региональная рекалибровка.
  const smoke = smoker ? 1 : 0;
  let riskRawPct: number;
  if (isOp) {
    const dm = input?.diabetes === true ? 1 : 0;
    const c = SCORE2_OP_COEF[sex];
    const ageC = age - 73;
    const sbpC = sbp - 150;
    const tcC = totalChol - 6;
    const hdlC = hdl - 1.4;
    const lp =
      c.ageC * ageC +
      c.dm * dm +
      c.smoke * smoke +
      c.sbp * sbpC +
      c.tc * tcC +
      c.hdl * hdlC +
      c.ageDm * ageC * dm +
      c.ageSmoke * ageC * smoke +
      c.ageSbp * ageC * sbpC +
      c.ageTc * ageC * tcC +
      c.ageHdl * ageC * hdlC;
    const p0 = 1 - c.s0 ** Math.exp(lp + c.offset);
    const [a, b] = SCORE2_OP_RECALIBRATION[region][sex];
    riskRawPct = (1 - Math.exp(-Math.exp(a + b * Math.log(-Math.log(1 - p0))))) * 100;
  } else {
    // Линейный предиктор (центрированные переменные модели SCORE2 40–69).
    const ca = (age - 60) / 5;
    const cs = (sbp - 120) / 20;
    const ct = totalChol - 6;
    const ch = (hdl - 1.3) / 0.5;
    const c = SCORE2_COEF[sex];
    const lp =
      c.age * ca +
      c.smoke * smoke +
      c.sbp * cs +
      c.tc * ct +
      c.hdl * ch +
      c.ageSmoke * ca * smoke +
      c.ageSbp * ca * cs +
      c.ageTc * ca * ct +
      c.ageHdl * ca * ch;
    // Нокалиброванный риск p0 = 1 − S0^exp(LP), затем региональная рекалибровка.
    const p0 = 1 - c.s0 ** Math.exp(lp);
    const [a, b] = SCORE2_RECALIBRATION[region][sex];
    riskRawPct = (1 - Math.exp(-Math.exp(a + b * Math.log(-Math.log(1 - p0))))) * 100;
  }
  if (!Number.isFinite(riskRawPct)) {
    return { status: 'unavailable', missing: [], reason: 'расчёт риска дал некорректное значение' };
  }
  const riskPct = Math.round(riskRawPct * 10) / 10;
  return { status: 'ok', riskPct, category: classifyScore2Category(age, riskPct) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 0b. SCORE2-Diabetes (ESC 2023) — 10-летний риск ССЗ при СД 2 типа, 40–69 лет
// ─────────────────────────────────────────────────────────────────────────────

export type Score2DiabetesCategory = 'low' | 'moderate' | 'high' | 'very_high';

/** Категории риска SCORE2-Diabetes по 2023 ESC Guidelines для СД (PMID 37622663). */
export const SCORE2_DM_CATEGORY_LABEL: Record<Score2DiabetesCategory, string> = {
  low: 'низкий риск',
  moderate: 'умеренный риск',
  high: 'высокий риск',
  very_high: 'очень высокий риск',
};

export interface Score2DiabetesInput {
  age?: number;
  sex?: 'male' | 'female';
  smoker?: boolean;
  sbp?: number;
  totalChol?: number;
  hdl?: number;
  region?: Score2Region;
  /** Сахарный диабет 2 типа (модель только для СД 2). */
  diabetes?: boolean;
  /** Возраст диагностики диабета, лет. */
  diabetesAge?: number;
  /** HbA1c в % (NGSP; канон приложения) — переводится в ммоль/моль по IFCC–NGSP master equation. */
  hba1cPct?: number;
  /** eGFR, мл/мин/1.73 м² (из анализа или CKD-EPI 2021). */
  egfr?: number;
  /** Установленные ССЗ — критерий исключения (модель первичной профилактики). */
  establishedCvd?: boolean;
}

export type Score2DiabetesResult =
  | { status: 'ok'; riskPct: number; category: Score2DiabetesCategory }
  | { status: 'unavailable'; missing: string[]; reason: string };

/** Подписи обязательных входов SCORE2-Diabetes для сообщения «нет данных». */
const SCORE2_DM_FIELD_LABEL = {
  age: 'возраст 40–69',
  sex: 'пол',
  smoker: 'статус курения',
  sbp: 'САД',
  totalChol: 'общий холестерин (ОХС)',
  hdl: 'ЛПВП',
  region: 'регион риска SCORE2',
  diabetesAge: 'возраст диагностики диабета',
  hba1c: 'HbA1c',
  egfr: 'eGFR',
} as const;

/**
 * IFCC–NGSP master equation: NGSP (%) = 0.09148 × IFCC (ммоль/моль) + 2.152
 * (Clin Chem 2004;50:166-174, PMID 14709644; Clin Chem 2008;54:1379-1385, PMID 18539643).
 */
export function ngspToIfccMmolMol(ngspPct: number): number {
  return (ngspPct - 2.152) / 0.09148;
}

/**
 * Коэффициенты SCORE2-Diabetes (расширение SCORE2: возраст, курение, САД, ОХС,
 * ЛПВП, диабет, возраст диагностики, HbA1c, eGFR). Источник: SCORE2-Diabetes
 * Working Group, Eur Heart J 2023;44(28):2544-2556, PMID 37247330,
 * DOI 10.1093/eurheartj/ehad260; сверено с открытой реализацией
 * dvicencio/RiskScorescvd 0.4.0 (R/15_SCORE2-Diabetes_func.R, MIT) и 16
 * значениями из Structured Graphical Abstract статьи (8.4 / 6.1 / 11.0 / 7.6 /
 * 12.5 / 11.1 / 20.3 / 20.6 / 12.9 / 9.8 / 17.2 / 12.7 / 21.0 / 20.4 / 31.2 / 34.0 %).
 */
const SCORE2_DM_COEF = {
  male: {
    age: 0.5368,
    smoke: 0.4774,
    sbp: 0.1322,
    dm: 0.6457,
    tc: 0.1102,
    hdl: -0.1087,
    ageSmoke: -0.0672,
    ageSbp: -0.0268,
    ageDm: -0.0983,
    ageTc: -0.0181,
    ageHdl: 0.0095,
    dmAge: -0.0998,
    hba1c: 0.0955,
    egfr: -0.0591,
    egfr2: 0.0058,
    hba1cAge: -0.0134,
    egfrAge: 0.0115,
    s0: 0.9605,
  },
  female: {
    age: 0.6624,
    smoke: 0.6139,
    sbp: 0.1421,
    dm: 0.8096,
    tc: 0.1127,
    hdl: -0.1568,
    ageSmoke: -0.1122,
    ageSbp: -0.0167,
    ageDm: -0.1272,
    ageTc: -0.02,
    ageHdl: 0.0186,
    dmAge: -0.118,
    hba1c: 0.1173,
    egfr: -0.064,
    egfr2: 0.0062,
    hba1cAge: -0.0196,
    egfrAge: 0.0169,
    s0: 0.9776,
  },
} as const;

/**
 * Категории SCORE2-Diabetes по 2023 ESC Guidelines для СД (Figure 3):
 * <5% низкий, 5–<10% умеренный, 10–<20% высокий, ≥20% очень высокий.
 */
export function classifyScore2DiabetesCategory(riskPct: number): Score2DiabetesCategory {
  if (riskPct < 5) return 'low';
  if (riskPct < 10) return 'moderate';
  if (riskPct < 20) return 'high';
  return 'very_high';
}

/**
 * SCORE2-Diabetes (ESC 2023): 10-летний риск ССЗ у людей 40–69 лет с СД 2 типа
 * без установленных ССЗ. Региональная рекалибровка — те же пары (a, b), что у
 * SCORE2. Никогда не возвращает NaN/Infinity; риск округляется до 0,1%.
 */
export function computeScore2Diabetes(input: Score2DiabetesInput): Score2DiabetesResult {
  const age = finiteNumber(input?.age);
  const sexRaw: unknown = input?.sex;
  const sex: KnownSex | undefined = sexRaw === 'male' || sexRaw === 'female' ? sexRaw : undefined;
  const smoker = typeof input?.smoker === 'boolean' ? input.smoker : undefined;
  const sbp = finiteNumber(input?.sbp);
  const totalChol = finiteNumber(input?.totalChol);
  const hdl = finiteNumber(input?.hdl);
  const regionRaw: unknown = input?.region;
  const region: Score2Region | undefined =
    typeof regionRaw === 'string' && (SCORE2_REGIONS as readonly string[]).includes(regionRaw)
      ? (regionRaw as Score2Region)
      : undefined;
  const diabetesAge = finiteNumber(input?.diabetesAge);
  const hba1cPct = finiteNumber(input?.hba1cPct);
  const egfr = finiteNumber(input?.egfr);

  // 0. Только СД 2 типа и только без установленных ССЗ.
  if (input?.diabetes !== true) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'SCORE2-Diabetes применима только при сахарном диабете 2 типа',
    };
  }
  if (input?.establishedCvd === true) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'SCORE2-Diabetes не применима при установленных ССЗ (модель для первичной профилактики)',
    };
  }

  // 1. Возраст вне 40–69 — явная причина.
  if (age !== undefined && (age < 40 || age >= 70)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `возраст ${numText(age, 1)} — SCORE2-Diabetes применима к возрасту 40–69 лет (для 70+ — SCORE2-OP)`,
    };
  }

  // 2. САД вне правдоподобного диапазона 60–260 мм рт. ст. — не считаем.
  if (sbp !== undefined && (sbp < 60 || sbp > 260)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `САД ${numText(sbp, 0)} мм рт. ст. вне допустимого диапазона 60–260`,
    };
  }

  // 3. Обязательные входы.
  const missing: string[] = [];
  if (age === undefined) missing.push(SCORE2_DM_FIELD_LABEL.age);
  if (sex === undefined) missing.push(SCORE2_DM_FIELD_LABEL.sex);
  if (smoker === undefined) missing.push(SCORE2_DM_FIELD_LABEL.smoker);
  if (sbp === undefined) missing.push(SCORE2_DM_FIELD_LABEL.sbp);
  if (totalChol === undefined || totalChol <= 0) missing.push(SCORE2_DM_FIELD_LABEL.totalChol);
  if (hdl === undefined || hdl <= 0) missing.push(SCORE2_DM_FIELD_LABEL.hdl);
  if (region === undefined) missing.push(SCORE2_DM_FIELD_LABEL.region);
  if (diabetesAge === undefined || diabetesAge <= 0) missing.push(SCORE2_DM_FIELD_LABEL.diabetesAge);
  if (hba1cPct === undefined || hba1cPct <= 0) missing.push(SCORE2_DM_FIELD_LABEL.hba1c);
  if (egfr === undefined || egfr <= 0) missing.push(SCORE2_DM_FIELD_LABEL.egfr);
  if (
    missing.length > 0 ||
    age === undefined ||
    sex === undefined ||
    smoker === undefined ||
    sbp === undefined ||
    totalChol === undefined ||
    hdl === undefined ||
    region === undefined ||
    diabetesAge === undefined ||
    hba1cPct === undefined ||
    egfr === undefined
  ) {
    return { status: 'unavailable', missing, reason: `нет данных (${missing.join(', ')})` };
  }

  // 4. ОХС должен быть выше ЛПВП; возраст диагностики — не позже текущего возраста;
  //    HbA1c должна давать положительное значение в ммоль/моль.
  if (totalChol <= hdl) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'общий холестерин (ОХС) ≤ ЛПВП — некорректное соотношение липидов',
    };
  }
  if (diabetesAge > age) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `возраст диагностики диабета ${numText(diabetesAge, 1)} больше текущего возраста ${numText(age, 1)}`,
    };
  }
  const hba1c = ngspToIfccMmolMol(hba1cPct);
  if (!Number.isFinite(hba1c) || hba1c <= 0) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `HbA1c ${numText(hba1cPct, 1)} % вне допустимого диапазона`,
    };
  }

  // 5. Линейный предиктор (центрированные переменные модели SCORE2-Diabetes).
  const ca = (age - 60) / 5;
  const cs = (sbp - 120) / 20;
  const ct = totalChol - 6;
  const ch = (hdl - 1.3) / 0.5;
  const smoke = smoker ? 1 : 0;
  const dmAgeC = (diabetesAge - 50) / 5;
  const h = (hba1c - 31) / 9.34;
  const lnEgfr = Math.log(egfr);
  const e = (lnEgfr - 4.5) / 0.15;
  const c = SCORE2_DM_COEF[sex];
  const lp =
    c.age * ca +
    c.smoke * smoke +
    c.sbp * cs +
    c.dm +
    c.tc * ct +
    c.hdl * ch +
    c.ageSmoke * ca * smoke +
    c.ageSbp * ca * cs +
    c.ageDm * ca +
    c.ageTc * ca * ct +
    c.ageHdl * ca * ch +
    c.dmAge * dmAgeC +
    c.hba1c * h +
    c.egfr * e +
    c.egfr2 * e * e +
    c.hba1cAge * h * ca +
    c.egfrAge * e * ca;

  // 6. Нокалиброванный риск p0 = 1 − S0^exp(LP), затем региональная рекалибровка.
  const p0 = 1 - c.s0 ** Math.exp(lp);
  const [a, b] = SCORE2_RECALIBRATION[region][sex];
  const riskRawPct = (1 - Math.exp(-Math.exp(a + b * Math.log(-Math.log(1 - p0))))) * 100;
  if (!Number.isFinite(riskRawPct)) {
    return { status: 'unavailable', missing: [], reason: 'расчёт риска дал некорректное значение' };
  }
  const riskPct = Math.round(riskRawPct * 10) / 10;
  return { status: 'ok', riskPct, category: classifyScore2DiabetesCategory(riskPct) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Сердечно-сосудистый контекст (ААС): популяционные данные + факторы риска
// ─────────────────────────────────────────────────────────────────────────────

const CVD_POPULATION_DETAIL =
  'популяционные данные, не индивидуальный прогноз (когорта пользователей ААС, Circulation 2025, PMID 39945117): aHR острый ИМ 3.00 (1.67–5.39), кардиомиопатия 8.90 (4.99–15.88), ВТЭ 2.42 (1.54–3.80), сердечная недостаточность 3.63 (2.01–6.55).';

const CVD_SCORE_DETAIL =
  'SCORE2/PREVENT не рассчитаны: SCORE2 требует возраст 40–69 (при СД 2 типа — SCORE2-Diabetes: возраст диагностики диабета, HbA1c, eGFR; 70+ — SCORE2-OP), пол, статус курения, САД, ОХС, ЛПВП и регион риска; PREVENT — возраст 30–79, пол, САД, терапию АГ, ОХС, ЛПВП, статины, диабет, курение, eGFR и ИМТ; не валидированы у пользователей ААС.';

const SCORE2_CAVEAT_DETAIL =
  'SCORE2 — популяционная оценка ESC 2021; не валидирована у пользователей ААС; применима к 40–69 годам без ССЗ и диабета.';

const SCORE2_OP_CAVEAT_DETAIL =
  'SCORE2-OP — популяционная оценка ESC 2021 для 70 лет и старше (диабет — предиктор модели); не валидирована у пользователей ААС; не применима при установленных ССЗ.';

const PREVENT_CAVEAT_DETAIL =
  'PREVENT — популяционная оценка AHA 2023/2024 (10 и 30 лет, общее ССЗ = ASCVD + сердечная недостаточность); не валидирована у пользователей ААС; SDI (индекс социальной депривации по ZIP США) недоступен — в модели full учтён член «Missing SDI»; PREVENT не применим при возрасте <30 и >79 лет.';

const SCORE2_DM_CAVEAT_DETAIL =
  'SCORE2-Diabetes — популяционная оценка ESC 2023 для СД 2 типа 40–69 лет без установленных ССЗ (HbA1c переведена из % в ммоль/моль по IFCC–NGSP master equation); не валидирована у пользователей ААС; не применима при СД 1 типа; для 70+ — SCORE2-OP.';

const CVD_EVIDENCE: string[] = [
  'Windfeld-Mathiasen et al., Circulation 2025;151(12):828-834, PMID 39945117, DOI 10.1161/CIRCULATIONAHA.124.071117: национальная когорта 1189 пользователей ААС vs 59 450 контролей, среднее наблюдение 11 лет; aHR: острый ИМ 3.00 (1.67–5.39), ЧКВ/АКШ 2.95 (1.68–5.18), ВТЭ 2.42 (1.54–3.80), аритмии 2.26 (1.53–3.32), кардиомиопатия 8.90 (4.99–15.88), сердечная недостаточность 3.63 (2.01–6.55).',
  'SCORE2: Eur Heart J 2021;42:2439-2454, PMID 34120177, DOI 10.1093/eurheartj/ehab309; SCORE2-OP (70+): Eur Heart J 2021;42:2455-2467, PMID 34120185, DOI 10.1093/eurheartj/ehab312 — официальные модели ESC 2021, не валидированы у пользователей ААС.',
  'SCORE2-Diabetes: Eur Heart J 2023;44(28):2544-2556, PMID 37247330, DOI 10.1093/eurheartj/ehad260; категории — 2023 ESC Guidelines for the management of cardiovascular disease in patients with diabetes, Eur Heart J 2023;44(39):4043-4140, PMID 37622663, DOI 10.1093/eurheartj/ehad192 — не валидирована у пользователей ААС.',
  'PREVENT: Circulation 2023;148(24):1982-2004, PMID 37947094, DOI 10.1161/CIR.0000000000001191; уравнения: Circulation 2024;149(6):430-449, PMID 37947085, DOI 10.1161/CIRCULATIONAHA.123.067626; поправка: Circulation 2026, DOI 10.1161/CIR.0000000000001491 — официальные модели AHA, не валидированы у пользователей ААС.',
  '2021 ESC Guidelines on cardiovascular disease prevention in clinical practice. Eur Heart J 2021;42:3227-3337. PMID 34458905. DOI 10.1093/eurheartj/ehab484 — категории риска SCORE2.',
];

type FactorStatus = 'ok' | 'attention' | 'high';

interface RiskFactorAssessment {
  code: string;
  status: FactorStatus;
  line: string;
}

const FACTOR_LABEL_RU: Record<string, string> = {
  LDL: 'ЛПНП',
  HDL: 'ЛПВП',
  TG: 'ТГ',
  GLU: 'глюкоза',
  HBA1C: 'HbA1c',
};

/** Ожидаемые факторы ССЗ-риска блока `cvd`: `ok` — только когда измерены все. */
const CVD_FACTOR_ORDER = ['LDL', 'HDL', 'TG', 'GLU', 'HBA1C'] as const;

/**
 * Факторы ССЗ-риска по каноническим нормам (`getLabNorm`) и каноническим
 * ступеням липидов (`LDL_FLAG_STEPS` 3.0/4.0/5.0, `TG_FLAG_STEPS` 1.7/2.3,
 * `HDL_LOW` ♂1.0/♀1.2 — lab-norms.engine.ts). Своих порогов здесь нет.
 */
function assessCvdRiskFactors(values: Record<string, number>, sex: KnownSex): RiskFactorAssessment[] {
  const out: RiskFactorAssessment[] = [];

  const ldl = positive(values, 'LDL');
  const ldlNorm = getLabNorm('LDL', sex);
  if (ldl !== undefined && ldlNorm) {
    let status: FactorStatus = 'ok';
    let note = `в пределах нормы (${numText(ldlNorm.lln, 1)}–${numText(ldlNorm.uln, 1)} ммоль/л)`;
    if (ldl > ldlNorm.uln) {
      if (ldl >= LDL_FLAG_STEPS.moderate) {
        status = 'high';
        note = `≥${numText(LDL_FLAG_STEPS.moderate, 1)} ммоль/л — выраженное повышение (ВГН ${numText(ldlNorm.uln, 1)})`;
      } else {
        status = 'attention';
        note = `выше ВГН ${numText(ldlNorm.uln, 1)} ммоль/л, но <${numText(LDL_FLAG_STEPS.moderate, 1)} (пограничное повышение)`;
      }
    } else if (ldl < ldlNorm.lln) {
      note = `ниже референсного минимума ${numText(ldlNorm.lln, 1)} ммоль/л (низкий ЛПНП не является фактором ССЗ-риска)`;
    }
    out.push({ code: 'LDL', status, line: `ЛПНП ${numText(ldl, 2)} ммоль/л — ${note}.` });
  }

  const hdl = positive(values, 'HDL');
  const hdlNorm = getLabNorm('HDL', sex);
  if (hdl !== undefined && hdlNorm) {
    const lowCut = HDL_LOW[sex];
    let status: FactorStatus = 'ok';
    let note = `≥${numText(lowCut, 1)} ммоль/л (не низкий)`;
    if (hdl < hdlNorm.lln) {
      status = 'high';
      note = `ниже нижней границы нормы ${numText(hdlNorm.lln, 1)} ммоль/л (низкий ЛПВП)`;
    } else if (hdl < lowCut) {
      status = 'attention';
      note = `выше лабораторной нижней границы ${numText(hdlNorm.lln, 1)}, но ниже кардио-цели ${numText(lowCut, 1)} ммоль/л`;
    }
    out.push({ code: 'HDL', status, line: `ЛПВП ${numText(hdl, 2)} ммоль/л — ${note}.` });
  }

  const tg = positive(values, 'TG');
  const tgNorm = getLabNorm('TG', sex);
  if (tg !== undefined && tgNorm) {
    let status: FactorStatus = 'ok';
    let note = `в пределах нормы (${numText(tgNorm.lln, 1)}–${numText(tgNorm.uln, 1)} ммоль/л)`;
    if (tg > tgNorm.uln) {
      if (tg >= TG_FLAG_STEPS.high) {
        status = 'high';
        note = `≥${numText(TG_FLAG_STEPS.high, 1)} ммоль/л — высокие (ВГН ${numText(tgNorm.uln, 1)})`;
      } else {
        status = 'attention';
        note = `выше ВГН ${numText(tgNorm.uln, 1)} ммоль/л, но <${numText(TG_FLAG_STEPS.high, 1)} (пограничное повышение)`;
      }
    }
    out.push({ code: 'TG', status, line: `Триглицериды ${numText(tg, 2)} ммоль/л — ${note}.` });
  }

  const glu = positive(values, 'GLU');
  const gluNorm = getLabNorm('GLU', sex);
  if (glu !== undefined && gluNorm) {
    let status: FactorStatus = 'ok';
    let note = `в пределах нормы (${numText(gluNorm.lln, 1)}–${numText(gluNorm.uln, 1)} ммоль/л)`;
    if (glu > gluNorm.uln) {
      status = 'high';
      note = `выше ВГН ${numText(gluNorm.uln, 1)} ммоль/л`;
    } else if (glu < gluNorm.lln) {
      status = 'attention';
      note = `ниже нижней границы ${numText(gluNorm.lln, 1)} ммоль/л (проверьте; не фактор ССЗ-риска)`;
    }
    out.push({ code: 'GLU', status, line: `Глюкоза ${numText(glu, 2)} ммоль/л — ${note}.` });
  }

  const hba1c = positive(values, 'HBA1C');
  const hba1cNorm = getLabNorm('HBA1C', sex);
  if (hba1c !== undefined && hba1cNorm) {
    let status: FactorStatus = 'ok';
    let note = `в пределах нормы (${numText(hba1cNorm.lln, 1)}–${numText(hba1cNorm.uln, 1)} %)`;
    if (hba1c > hba1cNorm.uln) {
      status = 'high';
      note = `выше ВГН ${numText(hba1cNorm.uln, 1)} %`;
    } else if (hba1c < hba1cNorm.lln) {
      status = 'attention';
      note = `ниже нижней границы ${numText(hba1cNorm.lln, 1)} %`;
    }
    out.push({ code: 'HBA1C', status, line: `HbA1c ${numText(hba1c, 1)} % — ${note}.` });
  }

  return out;
}

interface CvdScore2Context {
  age?: number;
  sex?: ClinicalRiskInput['sex'];
  smoker?: boolean;
  sbp?: number;
  region?: Score2Region;
  diabetes?: boolean;
  diabetesAge?: number;
  establishedCvd?: boolean;
  bmi?: number;
  bpTreat?: boolean;
  statin?: boolean;
}

const FACTOR_SEVERITY: Record<FactorStatus, number> = { ok: 0, attention: 1, high: 2 };

function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** eGFR для PREVENT: измеренный (EGFR) или CKD-EPI 2021 по креатинину (как в блоке почек). */
function egfrForPrevent(
  values: Record<string, number>,
  age: number | undefined,
  sex: ClinicalRiskInput['sex'],
): number | undefined {
  const measured = positive(values, 'EGFR');
  if (measured !== undefined) return measured;
  const creatinine = positive(values, 'CREATININE');
  if (creatinine === undefined || age === undefined || !(age > 0)) return undefined;
  const computed = ckdEpi2021(creatinine, age, knownSex(sex));
  return Number.isFinite(computed) && computed > 0 ? computed : undefined;
}

function buildCvdBlock(values: Record<string, number>, ctx: CvdScore2Context): ClinicalRiskBlock {
  const sex = ctx.sex;
  const sexKey = knownSex(sex);
  const factors = assessCvdRiskFactors(values, sexKey);
  const totalChol = positive(values, 'CHOL');
  const hdl = positive(values, 'HDL');
  const isOp = ctx.age !== undefined && ctx.age >= 70;
  // 40–69 с диабетом 2 типа → SCORE2-Diabetes (ESC 2023); 70+ → SCORE2-OP; иначе SCORE2.
  const useDiabetes = !isOp && ctx.diabetes === true;
  const scoreLabel = isOp ? 'SCORE2-OP' : useDiabetes ? 'SCORE2-Diabetes' : 'SCORE2';
  const egfr = egfrForPrevent(values, ctx.age, sex);
  const hba1cPct = positive(values, 'HBA1C');

  let scoreOk = false;
  let scoreRiskPct = 0;
  let scoreCategoryLabel = '';
  let scoreSeverity: FactorStatus | undefined;
  let scoreReason = '';
  if (useDiabetes) {
    const dm = computeScore2Diabetes({
      age: ctx.age,
      sex: sex === 'male' || sex === 'female' ? sex : undefined,
      smoker: ctx.smoker,
      sbp: ctx.sbp,
      totalChol,
      hdl,
      region: ctx.region,
      diabetes: ctx.diabetes,
      diabetesAge: ctx.diabetesAge,
      hba1cPct,
      egfr,
      establishedCvd: ctx.establishedCvd,
    });
    if (dm.status === 'ok') {
      scoreOk = true;
      scoreRiskPct = dm.riskPct;
      scoreCategoryLabel = SCORE2_DM_CATEGORY_LABEL[dm.category];
      scoreSeverity = dm.category === 'very_high' ? 'high' : dm.category === 'high' ? 'attention' : 'ok';
    } else {
      scoreReason = dm.reason;
    }
  } else {
    const s2 = computeScore2({
      age: ctx.age,
      sex: sex === 'male' || sex === 'female' ? sex : undefined,
      smoker: ctx.smoker,
      sbp: ctx.sbp,
      totalChol,
      hdl,
      region: ctx.region,
      diabetes: ctx.diabetes,
      establishedCvd: ctx.establishedCvd,
    });
    if (s2.status === 'ok') {
      scoreOk = true;
      scoreRiskPct = s2.riskPct;
      scoreCategoryLabel = SCORE2_CATEGORY_LABEL[s2.category];
      scoreSeverity = s2.category === 'very_high' ? 'high' : s2.category === 'high' ? 'attention' : 'ok';
    } else {
      scoreReason = s2.reason;
    }
  }
  const prevent = computePrevent({
    age: ctx.age,
    sex: sex === 'male' || sex === 'female' ? sex : undefined,
    sbp: ctx.sbp,
    bpTreat: ctx.bpTreat,
    totalCholMmol: totalChol,
    hdlMmol: hdl,
    statin: ctx.statin,
    diabetes: ctx.diabetes,
    smoking: ctx.smoker,
    egfr,
    bmi: ctx.bmi,
    hba1cPct,
    uacrMgG: nonNegative(values, 'UACR'),
    establishedCvd: ctx.establishedCvd,
  });

  const details: string[] = [CVD_POPULATION_DETAIL];
  let value = 'SCORE2/PREVENT: нет данных';
  let riskText = '';
  let categoryLabel = '';
  if (scoreOk) {
    riskText = scoreRiskPct.toFixed(1);
    categoryLabel = scoreCategoryLabel;
    value = `${scoreLabel} ${riskText}% · ${categoryLabel}`;
    if (useDiabetes) {
      details.push(
        `Входные данные SCORE2-Diabetes: возраст ${numText(ctx.age!, 1)}, пол ${
          sex === 'female' ? '♀' : '♂'
        }, курение ${ctx.smoker ? 'да' : 'нет'}, САД ${numText(ctx.sbp!, 0)} мм рт. ст., ОХС ${numText(
          totalChol!,
          1,
        )} ммоль/л, ЛПВП ${numText(hdl!, 1)} ммоль/л, диабет 2 типа да (возраст диагностики ${numText(
          ctx.diabetesAge!,
          1,
        )}), HbA1c ${numText(hba1cPct!, 1)} % = ${numText(ngspToIfccMmolMol(hba1cPct!), 1)} ммоль/моль, eGFR ${numText(
          egfr!,
          1,
        )} мл/мин/1.73 м², регион риска ${SCORE2_REGION_LABEL[ctx.region!]}.`,
      );
      details.push(SCORE2_DM_CAVEAT_DETAIL);
    } else {
      details.push(
        `Входные данные ${scoreLabel}: возраст ${numText(ctx.age!, 1)}, пол ${
          sex === 'female' ? '♀' : '♂'
        }, курение ${ctx.smoker ? 'да' : 'нет'}${
          isOp ? `, диабет ${ctx.diabetes ? 'да' : 'нет'}` : ''
        }, САД ${numText(ctx.sbp!, 0)} мм рт. ст., ОХС ${numText(totalChol!, 1)} ммоль/л, ЛПВП ${numText(
          hdl!,
          1,
        )} ммоль/л, регион риска ${SCORE2_REGION_LABEL[ctx.region!]}.`,
      );
      details.push(isOp ? SCORE2_OP_CAVEAT_DETAIL : SCORE2_CAVEAT_DETAIL);
    }
  } else {
    details.push(`${scoreLabel} ${useDiabetes ? 'не рассчитана' : 'не рассчитан'}: ${sentence(scoreReason)}`);
  }
  if (prevent.status === 'ok') {
    const p10 = prevent.risk10Pct.toFixed(1);
    const p30 = prevent.risk30Pct.toFixed(1);
    details.push(
      `PREVENT (${PREVENT_MODEL_LABEL[prevent.model]}): 10-летний риск общего ССЗ ${p10}%, 30-летний — ${p30}%. Входы: возраст ${numText(
        ctx.age!,
        1,
      )}, пол ${sex === 'female' ? '♀' : '♂'}, САД ${numText(ctx.sbp!, 0)} мм рт. ст. (терапия АГ ${
        ctx.bpTreat ? 'да' : 'нет'
      }), ОХС ${numText(totalChol!, 1)} ммоль/л, ЛПВП ${numText(hdl!, 1)} ммоль/л, статины ${
        ctx.statin ? 'да' : 'нет'
      }, диабет ${ctx.diabetes ? 'да' : 'нет'}, курение ${ctx.smoker ? 'да' : 'нет'}, eGFR ${numText(
        egfr ?? Number.NaN,
        1,
      )} мл/мин/1.73 м², ИМТ ${numText(ctx.bmi!, 1)} кг/м².`,
    );
    details.push(PREVENT_CAVEAT_DETAIL);
    if (!scoreOk) value = `PREVENT 10 лет ${p10}% · 30 лет ${p30}%`;
  } else {
    details.push(`PREVENT не рассчитан: ${sentence(prevent.reason)}`);
  }
  if (!scoreOk && prevent.status !== 'ok') details.push(CVD_SCORE_DETAIL);
  if (sex !== 'male' && sex !== 'female') {
    details.push('Пол не указан — нормы ЛПВП/липидов взяты по мужскому ряду (канон приложения).');
  }
  const measured = new Set(factors.map((f) => f.code));
  const missing = CVD_FACTOR_ORDER.filter((code) => !measured.has(code));
  const missingText = missing.map((code) => FACTOR_LABEL_RU[code] ?? code).join(', ');
  const base = {
    id: 'cvd' as const,
    title: 'Сердечно-сосудистый контекст (ААС)',
    value,
    evidence: CVD_EVIDENCE,
  };

  // Итоговый статус: тяжесть ok < attention < high. Категории ESC 2021/2023 →
  // статус блока: SCORE2 «низкий–умеренный» → ok, «высокий» → attention, «очень
  // высокий» → high; SCORE2-Diabetes «низкий»/«умеренный» → ok, «высокий» →
  // attention, «очень высокий» → high. При неполных факторах (unknown) шкала
  // может повысить статус, но не делает блок «в норме»; иначе — max(факторы,
  // шкала). Без шкалы — прежняя логика статуса по факторам. PREVENT —
  // справочно: категорий/порогов PREVENT в каноне приложения нет, статус он
  // не меняет.
  const score2Status = scoreSeverity;
  const combineStatus = (factorStatus: ClinicalRiskStatus): ClinicalRiskStatus => {
    if (!score2Status) return factorStatus;
    if (factorStatus === 'unknown') {
      return score2Status === 'ok' ? 'unknown' : score2Status;
    }
    const max = Math.max(FACTOR_SEVERITY[factorStatus], FACTOR_SEVERITY[score2Status]);
    return max === 2 ? 'high' : max === 1 ? 'attention' : 'ok';
  };
  const score2Part = scoreOk
    ? `${scoreLabel}: ${riskText}% (${categoryLabel}; не валидирована у пользователей ААС)`
    : '';
  const preventPart =
    prevent.status === 'ok'
      ? `PREVENT: 10 лет ${prevent.risk10Pct.toFixed(1)}%, 30 лет ${prevent.risk30Pct.toFixed(1)}% (не валидирована у пользователей ААС)`
      : '';
  const score2Suffix =
    score2Part && preventPart
      ? `${score2Part}; ${preventPart}.`
      : score2Part
        ? `${score2Part}; PREVENT не рассчитан.`
        : preventPart
          ? `${scoreLabel} не рассчитана; ${preventPart}.`
          : 'SCORE2/PREVENT не рассчитаны.';

  if (factors.length === 0) {
    details.push('Факторы ССЗ-риска (ЛПНП, ЛПВП, ТГ, глюкоза, HbA1c): нет данных.');
    return {
      ...base,
      status: combineStatus('unknown'),
      summary: `популяционные данные, не индивидуальный прогноз; факторы ССЗ-риска (ЛПНП, ЛПВП, ТГ, глюкоза, HbA1c): нет данных; ${score2Suffix}`,
      details,
    };
  }

  for (const factor of factors) details.push(factor.line);

  const abnormal = factors.filter((f) => f.status !== 'ok');
  let factorStatus: ClinicalRiskStatus;
  let summary: string;
  if (abnormal.length > 0) {
    factorStatus = abnormal.some((f) => f.status === 'high') ? 'high' : 'attention';
    summary = `популяционные данные, не индивидуальный прогноз; факторы ССЗ-риска по канону с отклонениями (${abnormal
      .map((f) => FACTOR_LABEL_RU[f.code] ?? f.code)
      .join(', ')}); ${score2Suffix}`;
  } else if (missing.length > 0) {
    // Часть факторов не измерена → «нет данных», а не «в норме» (правило модуля).
    factorStatus = 'unknown';
    details.push(`Измеренные факторы ССЗ-риска в пределах нормы; нет данных: ${missingText}.`);
    summary = `популяционные данные, не индивидуальный прогноз; измеренные факторы ССЗ-риска в пределах нормы, но нет данных: ${missingText}; ${score2Suffix}`;
  } else {
    factorStatus = 'ok';
    summary = `популяционные данные, не индивидуальный прогноз; факторы ССЗ-риска по канону в пределах нормы; ${score2Suffix}`;
  }

  return { ...base, status: combineStatus(factorStatus), summary, details };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Печень: FIB-4 + 17α-оральные ААС
// ─────────────────────────────────────────────────────────────────────────────

const HEPATIC_BASE_DETAILS: string[] = [
  'FIB-4 — ориентир, не диагноз; в общей популяции низкая точность скрининга (Clin Gastroenterol Hepatol 2022, PMID 34971806).',
  '17α-алкилированные оральные ААС гепатотоксичны: холестаз, пелиоз, опухоли (Niedfeldt, Curr Sports Med Rep 2018, PMID 29521706).',
];

const HEPATIC_EVIDENCE: string[] = [
  'Clin Gastroenterol Hepatol 2022;20(11):2525-2533, PMID 34971806, DOI 10.1016/j.cgh.2021.12.034 — FIB-4: низкая точность скрининга фиброза в общей популяции; ориентир, не диагноз.',
  'Niedfeldt, Curr Sports Med Rep 2018;17(3):97-102, PMID 29521706, DOI 10.1249/JSR.0000000000000467 — 17α-алкилированные оральные ААС: холестаз, пелиоз, опухоли.',
  'LiverTox: Androgenic Steroids (NCBI Bookshelf), PMID 31644236 — холестатическое поражение печени; при длительном применении ассоциация с гепатоцеллюлярной карциномой, аденомой, пелиозом.',
];

/**
 * Оральные 17α-алкилированные ААС курса по канону приложения: id приводится
 * `resolvePedAlias`; препарат считается 17α-оральным, если его класс в
 * `PHARMA_DB` — `oral_17aa` (ORAL_17AA_SUBS) или канонический id входит в
 * `ORAL_17ALPHA_IDS` (список для гепаториска, ped-potency-table). Не-17α оралы
 * (местеролон/провирон, метенолона ацетат) не флагуются, как и инъекции.
 */
function oral17AlphaNames(course: ClinicalCourseInput[] | undefined): string[] {
  const names: string[] = [];
  if (!Array.isArray(course)) return names;
  for (const entry of course) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = typeof entry.substanceId === 'string' ? entry.substanceId.trim().toLowerCase() : '';
    if (!raw) continue;
    const canon = resolvePedAlias(raw) || raw;
    const sub = PHARMA_DB[canon];
    if (sub?.class !== 'oral_17aa' && !ORAL_17ALPHA_IDS.has(canon) && !ORAL_17ALPHA_IDS.has(raw)) continue;
    const name = sub?.name ?? canon;
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

function buildHepaticBlock(
  values: Record<string, number>,
  age: number | undefined,
  course: ClinicalCourseInput[] | undefined,
): ClinicalRiskBlock {
  const ast = positive(values, 'AST');
  const alt = positive(values, 'ALT');
  const plt = positive(values, 'PLT');
  const ageOk = finiteNumber(age);
  const validAge = ageOk !== undefined && ageOk > 0 ? ageOk : undefined;

  const fib4 =
    validAge !== undefined && ast !== undefined && alt !== undefined && plt !== undefined
      ? calcFIB4(validAge, ast, alt, plt)
      : null;

  const oralNames = oral17AlphaNames(course);
  const hasOral = oralNames.length > 0;

  const details = [...HEPATIC_BASE_DETAILS];
  if (hasOral) details.push(`В курсе оральный ААС (17α-алкилированный): ${oralNames.join(', ')}.`);

  if (fib4 === null || !Number.isFinite(fib4)) {
    details.push('Нет данных для FIB-4: нужны возраст, АСТ, АЛТ и тромбоциты (PLT).');
    return {
      id: 'hepatic',
      title: 'Печень и 17α-оральные ААС',
      status: hasOral ? 'attention' : 'unknown',
      summary: hasOral
        ? 'в курсе оральный ААС (17α-алкилированный); нет данных для FIB-4 (нужны возраст, АСТ, АЛТ, тромбоциты).'
        : 'нет данных для FIB-4 (нужны возраст, АСТ, АЛТ, тромбоциты).',
      details,
      evidence: HEPATIC_EVIDENCE,
    };
  }

  const fib4Text = fib4.toFixed(2);
  const value = `FIB-4 ${fib4Text}`;
  let status: ClinicalRiskStatus;
  let summary: string;

  if (fib4 < FIB4_LOW_BELOW) {
    status = hasOral ? 'attention' : 'ok';
    summary = hasOral
      ? `FIB-4 ${fib4Text} < ${FIB4_LOW_BELOW} (низкая категория), но в курсе оральный 17α-ААС: контроль печени.`
      : `FIB-4 ${fib4Text} < ${FIB4_LOW_BELOW} — низкая категория; ориентир, не диагноз.`;
    details.push(
      `FIB-4 ${fib4Text} < ${FIB4_LOW_BELOW}: низкая категория; в общей популяции фиброз редок, поэтому точность скрининга ограничена.`,
    );
  } else if (fib4 <= FIB4_HIGH_ABOVE) {
    status = 'attention';
    summary = `FIB-4 ${fib4Text} — неопределённая зона (${FIB4_LOW_BELOW}–${FIB4_HIGH_ABOVE}); ориентир, не диагноз.`;
    details.push(
      `FIB-4 ${fib4Text} в зоне ${FIB4_LOW_BELOW}–${FIB4_HIGH_ABOVE}: неопределённый результат — интерпретация врачом, при необходимости повтор/уточнение.`,
    );
  } else {
    status = 'high';
    summary = `FIB-4 ${fib4Text} > ${FIB4_HIGH_ABOVE} — выше порога; требуется оценка врача.`;
    details.push(
      `FIB-4 ${fib4Text} > ${FIB4_HIGH_ABOVE}: высокий порог шкалы — требуется оценка врачом (гепатолог); шкала не диагноз.`,
    );
  }

  details.push(
    `Расчёт FIB-4: возраст ${numText(validAge!, 0)}, АСТ ${numText(ast!, 1)} Ед/л, АЛТ ${numText(alt!, 1)} Ед/л, тромбоциты ${numText(plt!, 1)} ×10⁹/л.`,
  );

  return {
    id: 'hepatic',
    title: 'Печень и 17α-оральные ААС',
    status,
    value,
    summary,
    details,
    evidence: HEPATIC_EVIDENCE,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Почки: KDIGO 2024 heat map (eGFR × UACR)
// ─────────────────────────────────────────────────────────────────────────────

type RenalRisk = 'low' | 'moderate' | 'high' | 'very_high';

const KIDNEY_RISK_LABEL: Record<RenalRisk, string> = {
  low: 'низкий',
  moderate: 'умеренный',
  high: 'высокий',
  very_high: 'очень высокий',
};

const KIDNEY_RISK_STATUS: Record<RenalRisk, ClinicalRiskStatus> = {
  low: 'ok',
  moderate: 'attention',
  high: 'high',
  very_high: 'high',
};

const RISK_ORDER: RenalRisk[] = ['low', 'moderate', 'high', 'very_high'];
const GFR_ORDER: Array<Exclude<GfrCategory, 'unknown'>> = ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'];
const ALB_ORDER: Array<Exclude<AlbuminuriaCategory, 'unknown'>> = ['A1', 'A2', 'A3'];

/**
 * KDIGO 2024 heat map (Kidney Int 2024;105(4S):S117–S314, PMID 38490803):
 * строки — категории СКФ G1–G5, столбцы — альбуминурия A1–A3.
 */
const KDIGO_HEAT_MAP: Record<
  Exclude<GfrCategory, 'unknown'>,
  Record<Exclude<AlbuminuriaCategory, 'unknown'>, RenalRisk>
> = {
  G1: { A1: 'low', A2: 'moderate', A3: 'high' },
  G2: { A1: 'low', A2: 'moderate', A3: 'high' },
  G3a: { A1: 'moderate', A2: 'high', A3: 'very_high' },
  G3b: { A1: 'high', A2: 'high', A3: 'very_high' },
  G4: { A1: 'very_high', A2: 'very_high', A3: 'very_high' },
  G5: { A1: 'very_high', A2: 'very_high', A3: 'very_high' },
};

function minRenalRisk(risks: RenalRisk[]): RenalRisk | undefined {
  if (risks.length === 0) return undefined;
  return risks.reduce((a, b) => (RISK_ORDER.indexOf(a) <= RISK_ORDER.indexOf(b) ? a : b));
}

const RENAL_NOTE = 'не валидировано у пользователей ААС; при отсутствии UACR/eGFR — нет данных (не «норма»).';

const RENAL_EVIDENCE: string[] = [
  'KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of CKD, Kidney Int 2024;105(4S):S117–S314, PMID 38490803, DOI 10.1016/j.kint.2023.10.018 — категории G1–G5 и A1–A3, heat map риска.',
  'Прогностичность heat map KDIGO: Blood Adv 2025, PMID 40829106; для пользователей ААС внешняя валидация отсутствует.',
];

function buildRenalBlock(
  values: Record<string, number>,
  age: number | undefined,
  sex: ClinicalRiskInput['sex'],
): ClinicalRiskBlock {
  const sexKey = knownSex(sex);
  const ageOk = finiteNumber(age);
  const validAge = ageOk !== undefined && ageOk > 0 ? ageOk : undefined;

  const measuredEgfr = positive(values, 'EGFR');
  const creatinine = positive(values, 'CREATININE');

  let egfr: number | undefined;
  let egfrNote: string | undefined;
  if (measuredEgfr !== undefined) {
    egfr = measuredEgfr;
    egfrNote = `eGFR ${numText(measuredEgfr, 1)} мл/мин/1.73 м² взят из анализа (EGFR).`;
  } else if (creatinine !== undefined && validAge !== undefined) {
    const computed = ckdEpi2021(creatinine, validAge, sexKey);
    if (Number.isFinite(computed) && computed > 0) {
      egfr = computed;
      const sexLabel = sex === 'female' ? '♀' : sex === 'male' ? '♂' : '♂ (пол не указан — мужской путь)';
      egfrNote = `eGFR ${numText(computed, 1)} мл/мин/1.73 м² рассчитан по CKD-EPI 2021 (креатинин ${numText(creatinine, 1)} мкмоль/л, возраст ${numText(validAge, 0)}, ${sexLabel}).`;
    }
  }

  const gfrCat: GfrCategory = egfr !== undefined ? gfrCategoryOf(egfr) : 'unknown';

  const uacr = nonNegative(values, 'UACR');
  let albCat: AlbuminuriaCategory = 'unknown';
  let uacrMmol: number | undefined;
  if (uacr !== undefined) {
    uacrMmol = uacr / UACR_MG_MMOL_TO_MG_G;
    albCat = classifyAlbuminuria(uacrMmol);
  }

  const details: string[] = [];
  if (egfrNote) details.push(egfrNote);
  if (uacr !== undefined && uacrMmol !== undefined) {
    details.push(
      `UACR ${numText(uacr, 1)} мг/г = ${numText(uacrMmol, 2)} мг/ммоль → категория альбуминурии ${albCat}.`,
    );
  } else {
    details.push('UACR — нет данных: категория альбуминурии (A1–A3) неизвестна.');
  }
  if (egfr === undefined) details.push('eGFR — нет данных: категория СКФ (G1–G5) неизвестна.');
  details.push(RENAL_NOTE);

  const base = { id: 'renal' as const, title: 'Почки (KDIGO 2024)', details, evidence: RENAL_EVIDENCE };

  // Обе категории известны → категория риска по heat map.
  if (gfrCat !== 'unknown' && albCat !== 'unknown') {
    const risk = KDIGO_HEAT_MAP[gfrCat][albCat];
    const status = KIDNEY_RISK_STATUS[risk];
    const value = `${gfrCat} · ${albCat} · риск ${KIDNEY_RISK_LABEL[risk]}`;
    return {
      ...base,
      status,
      value,
      summary: `${value} (KDIGO 2024; не валидировано у пользователей ААС).`,
    };
  }

  // Только СКФ известна.
  if (gfrCat !== 'unknown') {
    const gfr: Exclude<GfrCategory, 'unknown'> = gfrCat;
    if (gfr === 'G1' || gfr === 'G2') {
      return {
        ...base,
        status: 'unknown',
        value: `${gfr} · A? · нет данных`,
        summary: `СКФ ${numText(egfr!, 1)} мл/мин/1.73 м² (${gfr}); нет данных: добавьте UACR.`,
      };
    }
    const worst = minRenalRisk(ALB_ORDER.map((a) => KDIGO_HEAT_MAP[gfr][a]));
    const risk = worst ?? 'moderate';
    const status: ClinicalRiskStatus = risk === 'low' ? 'attention' : KIDNEY_RISK_STATUS[risk];
    return {
      ...base,
      status,
      value: `${gfr} · A? · риск ≥ ${KIDNEY_RISK_LABEL[risk]}`,
      summary: `СКФ ${numText(egfr!, 1)} мл/мин/1.73 м² (${gfr}); UACR — нет данных, риск не ниже «${KIDNEY_RISK_LABEL[risk]}».`,
    };
  }

  // Только альбуминурия известна.
  if (albCat !== 'unknown') {
    const alb: Exclude<AlbuminuriaCategory, 'unknown'> = albCat;
    if (alb === 'A1') {
      return {
        ...base,
        status: 'unknown',
        value: 'G? · A1 · нет данных',
        summary: 'альбуминурия A1; eGFR — нет данных, категория G неизвестна.',
      };
    }
    const worst = minRenalRisk(GFR_ORDER.map((g) => KDIGO_HEAT_MAP[g][alb]));
    const risk = worst ?? 'moderate';
    const status: ClinicalRiskStatus = risk === 'low' ? 'attention' : KIDNEY_RISK_STATUS[risk];
    return {
      ...base,
      status,
      value: `G? · ${alb} · риск ≥ ${KIDNEY_RISK_LABEL[risk]}`,
      summary: `альбуминурия ${alb}; eGFR — нет данных, риск не ниже «${KIDNEY_RISK_LABEL[risk]}».`,
    };
  }

  // Нет ни eGFR, ни UACR.
  return {
    ...base,
    status: 'unknown',
    value: 'G? · A? · нет данных',
    summary: 'нет данных: нужны eGFR (или креатинин + возраст) и UACR.',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Гематокрит / эритроцитоз
// ─────────────────────────────────────────────────────────────────────────────

const HEMATOCRIT_EVIDENCE: string[] = [
  'Популяционные данные ТЗТ (не ААС-когорта; внешняя валидация у пользователей ААС отсутствует): Hct ≥52% на терапии тестостероном ассоциирован с MACE/ВТЭ за 1 год: OR 1.35 (1.13–1.61) (J Urol 2022, PMID 35050717). DOI 10.1097/JU.0000000000002437 — Ory et al., J Urol 2022;207(6):1295-1301.',
  'в HAARLEM короткий курс ААС менял факторы свёртывания, но общий баланс не был явно прокоагулянтным и всё обратилось через 3 мес (Res Pract Thromb Haemost 2023, PMID 38077826). DOI 10.1016/j.rpth.2023.102215 — Camilleri et al., 7(7):102215.',
  'это не вероятность тромбоза; обсудите с врачом.',
  'Мониторинг Hct при терапии тестостероном: Endocrine Society 2018 (PMID 29562364, DOI 10.1210/jc.2018-00229); AUA 2018 (PMID 29601923, DOI 10.1016/j.juro.2018.03.115).',
];

function buildHematocritBlock(values: Record<string, number>, sex: ClinicalRiskInput['sex']): ClinicalRiskBlock {
  const sexKey = knownSex(sex);
  const thresholds = HCT_THRESHOLDS[sexKey];
  const steps = HCT_STEPS[sexKey];
  const erythrocytosis = thresholds.erythrocytosis;
  const block = thresholds.block;
  const severe = steps[2];

  const details: string[] = [];
  if (sex !== 'male' && sex !== 'female') {
    details.push('Пол не указан — пороги HCT взяты по мужскому ряду (канон приложения).');
  }
  details.push(
    `Пороги HCT (${sexKey === 'male' ? '♂' : '♀'}, HCT_THRESHOLDS/HCT_STEPS): эритроцитоз ≥${erythrocytosis}%, коррекция/флеботомия ≥${block}%, выраженный ≥${severe}%.`,
  );
  details.push('Данные Hct ≥52% — популяционные ТЗТ (не ААС-когорта); внешней валидации у пользователей ААС нет.');

  const hct = positive(values, 'HCT');
  if (hct === undefined) {
    return {
      id: 'hematocrit',
      title: 'Гематокрит / эритроцитоз',
      status: 'unknown',
      summary: 'нет данных',
      details: ['HCT не введён — оценка по каноническим порогам невозможна.', ...details],
      evidence: HEMATOCRIT_EVIDENCE,
    };
  }

  let status: ClinicalRiskStatus;
  let summary: string;
  let line: string;
  if (hct < erythrocytosis) {
    status = 'ok';
    summary = `в пределах порога эритроцитоза (порог ${erythrocytosis}%)`;
    line = `HCT ${numText(hct, 1)}% < ${erythrocytosis}% — в пределах порога эритроцитоза.`;
  } else if (hct < block) {
    status = 'attention';
    summary = `эритроцитоз (порог ${erythrocytosis}%)`;
    line = `HCT ${numText(hct, 1)}% ≥ ${erythrocytosis}% (порог эритроцитоза), но < ${block}% (порог коррекции).`;
  } else if (hct < severe) {
    status = 'high';
    summary = `порог коррекции/флеботомии (${block}%)`;
    line = `HCT ${numText(hct, 1)}% ≥ ${block}% — порог коррекции/флеботомии (Endocrine Society / AUA).`;
  } else {
    status = 'high';
    summary = 'выраженный эритроцитоз';
    line = `HCT ${numText(hct, 1)}% ≥ ${severe}% (порог коррекции + 4 п.п., HCT_STEPS) — выраженный эритроцитоз.`;
  }
  details.push(line);
  details.push('это не вероятность тромбоза; обсудите с врачом.');

  return {
    id: 'hematocrit',
    title: 'Гематокрит / эритроцитоз',
    status,
    value: `${numText(hct, 1)}%`,
    summary,
    details,
    evidence: HEMATOCRIT_EVIDENCE,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Гормоны (HPG-ось): TT / LH / FSH
// ─────────────────────────────────────────────────────────────────────────────

const HPG_EVIDENCE: string[] = [
  'Vilar Neto et al., Andrologia 2021;53(7):e14062, PMID 33887077, DOI 10.1111/and.14062 — систематический обзор 179 случаев: у 168 гипогонадизм связан с ААС; из 38 с известным исходом полное восстановление лишь у 4 (2 на терапии).',
  'Wenker et al., Asian J Androl 2016, PMID 26908067, DOI 10.4103/1008-682X.173938 — спонтанное восстановление сперматогенеза возможно при достаточном времени, но часть пациентов не восстанавливается.',
  'Coward et al., Fertil Steril 2014, PMID 24636400, DOI 10.1016/j.fertnstert.2014.02.002 — ААС-индуцированный гипогонадизм зависит от дозы, длительности и типа ААС.',
];

function buildHpgBlock(values: Record<string, number>, sex: ClinicalRiskInput['sex']): ClinicalRiskBlock {
  const ttNorm = getLabNorm('TT', sex);
  const lhNorm = getLabNorm('LH', sex);
  const fshNorm = getLabNorm('FSH', sex);

  const ttNmol = positive(values, 'TT');
  const lh = nonNegative(values, 'LH');
  const fsh = nonNegative(values, 'FSH');

  const details: string[] = ['не диагноз, интерпретация врачом (эндокринолог).'];
  if (sex !== 'male' && sex !== 'female') {
    details.push('Пол не указан — нормы взяты по мужскому ряду (канон приложения).');
  }
  if (sex === 'female') {
    details.push(
      'Женские границы ЛГ/ФСГ в каноне не заданы отдельно — используются общие границы; интерпретация врачом.',
    );
  }

  const hasLh = lh !== undefined;
  const hasFsh = fsh !== undefined;

  if (ttNmol === undefined || !ttNorm) {
    details.push('Общий тестостерон (TT) не введён или некорректен — интерпретация HPG-оси невозможна.');
    if (hasLh || hasFsh) details.push('ЛГ/ФСГ без общего тестостерона не классифицируют ось.');
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'unknown',
      summary: 'нет данных',
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  // Канон: TT в «плоском мире» — нмоль/л; `getLabNorm('TT', sex)` — нг/дл.
  const ttLlnNmol = ttNorm.lln / TT_NMOL_TO_NG_DL;
  const ttUlnNmol = ttNorm.uln / TT_NMOL_TO_NG_DL;
  const sexMark = sex === 'female' ? '♀' : sex === 'male' ? '♂' : '♂ (пол не указан)';
  const units: string[] = [`TT ${numText(ttNmol, 1)} нмоль/л`];
  if (hasLh) units.push(`ЛГ ${numText(lh!, 1)} mIU/mL`);
  if (hasFsh) units.push(`ФСГ ${numText(fsh!, 1)} mIU/mL`);
  const value = units.join(' · ');

  details.push(
    `Тестостерон общий ${numText(ttNmol, 1)} нмоль/л; норма (${sexMark}): ${numText(ttLlnNmol, 2)}–${numText(ttUlnNmol, 2)} нмоль/л (getLabNorm('TT', ${sex ?? 'male'})).`,
  );

  const lhUln = lhNorm?.uln;
  const fshUln = fshNorm?.uln;
  const lhElevated = hasLh && lhUln !== undefined && lh! > lhUln;
  const fshElevated = hasFsh && fshUln !== undefined && fsh! > fshUln;

  if (hasLh) {
    details.push(
      `ЛГ ${numText(lh!, 1)} mIU/mL — ${
        lhUln === undefined
          ? 'ВГН не найден'
          : lhElevated
            ? `выше ВГН ${numText(lhUln, 1)} mIU/mL`
            : `не выше ВГН ${numText(lhUln, 1)} mIU/mL`
      }.`,
    );
  } else {
    details.push('ЛГ — нет данных.');
  }
  if (hasFsh) {
    details.push(
      `ФСГ ${numText(fsh!, 1)} mIU/mL — ${
        fshUln === undefined
          ? 'ВГН не найден'
          : fshElevated
            ? `выше ВГН ${numText(fshUln, 1)} mIU/mL`
            : `не выше ВГН ${numText(fshUln, 1)} mIU/mL`
      }.`,
    );
  } else {
    details.push('ФСГ — нет данных.');
  }

  if (ttNmol > ttUlnNmol) {
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'attention',
      value,
      summary: 'тестостерон выше верхней границы нормы (по канону).',
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  if (ttNmol >= ttLlnNmol) {
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'ok',
      value,
      summary: 'тестостерон в пределах нормы (по канону).',
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  // TT ниже нижней границы.
  if (!hasLh && !hasFsh) {
    details.push('Для различения первичного и вторичного гипогонадизма нужны ЛГ и ФСГ.');
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'attention',
      value,
      summary: 'низкий тестостерон; ЛГ/ФСГ — нет данных, паттерн не определить.',
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  if (lhElevated || fshElevated) {
    details.push(
      'Повышенные ЛГ и/или ФСГ на фоне низкого тестостерона: паттерн первичного (гипергонадотропного) гипогонадизма — требуется эндокринолог.',
    );
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'high',
      value,
      summary: 'паттерн первичного гипогонадизма — требуется эндокринолог.',
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  if (!hasLh || !hasFsh) {
    const absent = !hasLh ? 'ЛГ' : 'ФСГ';
    details.push(
      `Для паттерна нужны оба показателя: ${absent} — нет данных; повышение гонадотропинов без него не исключено.`,
    );
    return {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'attention',
      value,
      summary: `низкий тестостерон; паттерн не определить: нет данных ${absent}.`,
      details,
      evidence: HPG_EVIDENCE,
    };
  }

  details.push(
    'Низкий/не повышенный ЛГ и ФСГ на фоне низкого тестостерона: паттерн вторичного (гипогонадотропного) гипогонадизма; на фоне ААС/ПКТ восстановление может занимать месяцы и быть неполным.',
  );
  return {
    id: 'hpg',
    title: 'Гормоны (HPG-ось)',
    status: 'attention',
    value,
    summary:
      'паттерн вторичного (гипогонадотропного) гипогонадизма — характерен для подавления оси ААС/ПКТ; восстановление может занимать месяцы и быть неполным.',
    details,
    evidence: HPG_EVIDENCE,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Публичный вход
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Клиническая оценка по канонам приложения и опубликованным данным.
 *
 * Возвращает 5 блоков в фиксированном порядке: cvd, hepatic, renal, hematocrit, hpg.
 * В блоке cvd SCORE2 (ESC 2021) считается для 40–69 лет без диабета,
 * SCORE2-Diabetes (ESC 2023) — для 40–69 лет с СД 2 типа (нужны возраст
 * диагностики диабета, HbA1c и eGFR), SCORE2-OP — для 70+ (нужны пол, курение,
 * САД, ОХС, ЛПВП, регион риска; для 70+ также флаг диабета), PREVENT
 * (AHA 2023/2024) — для 30–79 лет при наличии САД, терапии АГ, ОХС, ЛПВП,
 * статинов, диабета, курения, eGFR и ИМТ (HbA1c/UACR расширяют модель).
 * Остальные проценты — только опубликованные шкалы; отсутствие данных —
 * `status: 'unknown'` и «нет данных».
 */
export function evaluateClinicalRiskScores(input: ClinicalRiskInput): ClinicalRiskResult {
  const values = readCanonicalLabs(input?.labs);
  const age = finiteNumber(input?.age);
  const sex: ClinicalRiskInput['sex'] = input?.sex === 'male' || input?.sex === 'female' ? input.sex : undefined;
  const course = Array.isArray(input?.course) ? input.course : [];
  const sbp = finiteNumber(input?.sbp);

  return {
    blocks: [
      buildCvdBlock(values, {
        age,
        sex,
        smoker: input?.smoker,
        sbp,
        region: input?.score2Region,
        diabetes: input?.diabetes,
        diabetesAge: finiteNumber(input?.diabetesAge),
        establishedCvd: input?.establishedCvd,
        bmi: finiteNumber(input?.bmi),
        bpTreat: typeof input?.bpTreat === 'boolean' ? input.bpTreat : undefined,
        statin: typeof input?.statin === 'boolean' ? input.statin : undefined,
      }),
      buildHepaticBlock(values, age, course),
      buildRenalBlock(values, age, sex),
      buildHematocritBlock(values, sex),
      buildHpgBlock(values, sex),
    ],
    disclaimer: CLINICAL_RISK_DISCLAIMER,
    sources: [...CLINICAL_RISK_SOURCES],
  };
}
