/**
 * prevent-equations.ts — коэффициенты и расчёт PREVENT (AHA 2023/2024): 10- и 30-летний
 * риск общего ССЗ (ASCVD + сердечная недостаточность), возраст 30–79 лет.
 *
 * Источники:
 *  - Khan SS et al. Novel Prediction Equations for Absolute Risk Assessment of Total
 *    Cardiovascular Disease Incorporating Cardiovascular-Kidney-Metabolic Health:
 *    A Scientific Statement From the AHA. Circulation 2023;148(24):1982-2004.
 *    PMID 37947094. DOI 10.1161/CIR.0000000000001191
 *  - Khan SS et al. Development and Validation of the AHA PREVENT Equations.
 *    Circulation 2024;149(6):430-449. PMID 37947085. DOI 10.1161/CIRCULATIONAHA.123.067626
 *  - Коэффициенты (включая поправку erratum от 2026-10-14 для HbA1c) сверены с открытой
 *    реализацией preventr 0.12.2 (MIT; M. Mayer, CRAN, 2026-10-31), объекты sysdata.rda
 *    base_/hba1c_/uacr_/full_{10,30}yr; её тесты воспроизводят опубликованные значения
 *    (10y/30y total CVD: ♀ 0.147/0.530 base, 0.181/0.557 +HbA1c 9.2%, 0.181/0.565 +UACR 92,
 *    0.181/0.539 full; ♂ 0.163/0.514, 0.185/0.525, 0.195/0.535, 0.185/0.509).
 *  - SDI (Social Deprivation Index по ZIP США) приложению недоступен: в модели full член
 *    «Missing SDI» = 1 (так предусмотрено опубликованной моделью PREVENT).
 *
 * Модуль чистый, детерминированный: без React/DOM/сети. Единицы: возраст — годы, САД —
 * мм рт. ст., холестерин — ммоль/л, eGFR — мл/мин/1.73 м², ИМТ — кг/м², HbA1c — %, UACR — мг/г.
 */

export type PreventSex = 'male' | 'female';
export type PreventModelId = 'base' | 'hba1c' | 'uacr' | 'full';

/** Канонический порядок членов линейного предиктора PREVENT (32 члена). */
const TERM_ORDER = [
  'age',
  'age_squared',
  'non_hdl_c',
  'hdl_c',
  'sbp_lt_110',
  'sbp_gte_110',
  'dm',
  'smoking',
  'bmi_lt_30',
  'bmi_gte_30',
  'egfr_lt_60',
  'egfr_gte_60',
  'bp_tx',
  'statin',
  'bp_tx_sbp_gte_110',
  'statin_non_hdl_c',
  'age_non_hdl_c',
  'age_hdl_c',
  'age_sbp_gte_110',
  'age_dm',
  'age_smoking',
  'age_bmi_gte_30',
  'age_egfr_lt_60',
  'sdi_4_to_6',
  'sdi_7_to_10',
  'missing_sdi',
  'ln_uacr',
  'missing_uacr',
  'hba1c_no_dm',
  'hba1c_dm',
  'missing_hba1c',
  'constant',
] as const;

type PreventTerm = (typeof TERM_ORDER)[number];

const PREVENT_COEF: Record<string, { female: number[]; male: number[] }> = {
  base_10yr: {
    female: [
      0.7939329, 0, 0.0305239, -0.1606857, -0.2394003, 0.3600781, 0.8667604, 0.5360739, 0, 0, 0.6045917, 0.0433769,
      0.3151672, -0.1477655, -0.0663612, 0.1197879, -0.0819715, 0.0306769, -0.0946348, -0.27057, -0.078715, 0,
      -0.1637806, 0, 0, 0, 0, 0, 0, 0, 0, -3.307728,
    ],
    male: [
      0.7688528, 0, 0.0736174, -0.0954431, -0.4347345, 0.3362658, 0.7692857, 0.4386871, 0, 0, 0.5378979, 0.0164827,
      0.288879, -0.1337349, -0.0475924, 0.150273, -0.0517874, 0.0191169, -0.1049477, -0.2251948, -0.0895067, 0,
      -0.1543702, 0, 0, 0, 0, 0, 0, 0, 0, -3.031168,
    ],
  },
  base_30yr: {
    female: [
      0.5503079, -0.0928369, 0.0409794, -0.1663306, -0.1628654, 0.3299505, 0.6793894, 0.3196112, 0, 0, 0.1857101,
      0.0553528, 0.2894, -0.075688, -0.056367, 0.1071019, -0.0751438, 0.0301786, -0.0998776, -0.3206166, -0.1607862, 0,
      -0.1450788, 0, 0, 0, 0, 0, 0, 0, 0, -1.318827,
    ],
    male: [
      0.4627309, -0.0984281, 0.0836088, -0.1029824, -0.2140352, 0.2904325, 0.5331276, 0.2141914, 0, 0, 0.1155556,
      0.0603775, 0.232714, -0.0272112, -0.0384488, 0.134192, -0.0511759, 0.0165865, -0.1101437, -0.2585943, -0.1566406,
      0, -0.1166776, 0, 0, 0, 0, 0, 0, 0, 0, -1.148204,
    ],
  },
  hba1c_10yr: {
    female: [
      0.7858178, 0, 0.0194438, -0.1521964, -0.2296681, 0.3465777, 0.5366241, 0.5411682, 0, 0, 0.5931898, 0.0472458,
      0.3158567, -0.1535174, -0.0687752, 0.1054746, -0.0761119, 0.0307469, -0.0905966, -0.2241857, -0.080186, 0,
      -0.1667286, 0, 0, 0, 0, 0, 0.1338348, 0.1622409, -0.0142496, -3.306162,
    ],
    male: [
      0.7699177, 0, 0.0605093, -0.0888525, -0.417713, 0.3288657, 0.4759471, 0.4385663, 0, 0, 0.5334616, 0.0206431,
      0.2917524, -0.1383313, -0.0482622, 0.1393796, -0.0463501, 0.0205926, -0.1037717, -0.1737697, -0.0915839, 0,
      -0.1637039, 0, 0, 0, 0, 0, 0.13159, 0.1295185, -0.0128373, -3.040901,
    ],
  },
  hba1c_30yr: {
    female: [
      0.5343493, -0.0952314, 0.0298124, -0.1578451, -0.1504488, 0.3173368, 0.4314738, 0.3209399, 0, 0, 0.1771435,
      0.0582828, 0.2888947, -0.0795886, -0.0600438, 0.0920598, -0.0696108, 0.0308807, -0.0954051, -0.2763408,
      -0.1623944, 0, -0.1430514, 0, 0, 0, 0, 0, 0.0940543, 0.1116486, -0.0024798, -1.341059,
    ],
    male: [
      0.4519873, -0.101624, 0.0700456, -0.0968005, -0.1923527, 0.2827043, 0.3417152, 0.2105272, 0, 0, 0.1113291,
      0.0640135, 0.2334248, -0.0299421, -0.0393204, 0.1228854, -0.0463737, 0.0184599, -0.1085744, -0.2208049,
      -0.1577978, 0, -0.1179375, 0, 0, 0, 0, 0, 0.0768169, 0.0777295, 0.0092204, -1.180767,
    ],
  },
  uacr_10yr: {
    female: [
      0.7969249, 0, 0.0256635, -0.1588107, -0.2255701, 0.3396649, 0.8047515, 0.5285338, 0, 0, 0.4803511, 0.0434472,
      0.2985207, -0.1497787, -0.0742889, 0.106756, -0.0778126, 0.0306768, -0.0907168, -0.2705122, -0.0830564, 0,
      -0.1389249, 0, 0, 0, 0.1793037, 0.0132073, 0, 0, 0, -3.738341,
    ],
    male: [
      0.7768655, 0, 0.0659949, -0.0951111, -0.420667, 0.3120151, 0.698521, 0.4314669, 0, 0, 0.3841364, 0.009384,
      0.2676494, -0.1390966, -0.0579315, 0.1383719, -0.0488332, 0.0200406, -0.102454, -0.2236355, -0.089485, 0,
      -0.1321848, 0, 0, 0, 0.1887974, 0.0916979, 0, 0, 0, -3.510705,
    ],
  },
  uacr_30yr: {
    female: [
      0.5491768, -0.0937311, 0.0359847, -0.1642965, -0.1483404, 0.313353, 0.6253766, 0.3147172, 0, 0, 0.1094663,
      0.0550705, 0.2782433, -0.0786239, -0.0628947, 0.093204, -0.0710685, 0.0306363, -0.0951455, -0.3168231, -0.1636391,
      0, -0.1265483, 0, 0, 0, 0.1142251, -0.0055863, 0, 0, 0, -1.583738,
    ],
    male: [
      0.464491, -0.0998895, 0.0757606, -0.1031778, -0.1990714, 0.2715816, 0.4754637, 0.2069672, 0, 0, 0.0331103,
      0.0540474, 0.2189911, -0.0331044, -0.04534, 0.1214535, -0.0483995, 0.0178997, -0.1059324, -0.2492861, -0.1561543,
      0, -0.1012429, 0, 0, 0, 0.1007571, 0.0572456, 0, 0, 0, -1.398727,
    ],
  },
  full_10yr: {
    female: [
      0.7716794, 0, 0.0062109, -0.1547756, -0.1933123, 0.3071217, 0.496753, 0.466605, 0, 0, 0.4780697, 0.0529077,
      0.3034892, -0.1556524, -0.0667026, 0.1061825, -0.0742271, 0.0288245, -0.0875188, -0.2267102, -0.0676125, 0,
      -0.1493231, 0.1361989, 0.2261596, 0.1804508, 0.1645922, 0.0198413, 0.1298513, 0.1412555, -0.0031658, -3.860385,
    ],
    male: [
      0.7847578, 0, 0.0534485, -0.0911282, -0.4921973, 0.2972415, 0.4527054, 0.3726641, 0, 0, 0.3886854, 0.0081661,
      0.2508052, -0.1538484, -0.0474695, 0.1415382, -0.0436455, 0.0199549, -0.1022686, -0.1762507, -0.0715873, 0,
      -0.1428668, 0.0802431, 0.275073, 0.144759, 0.1772853, 0.1095674, 0.1165698, 0.1048297, -0.0230072, -3.631387,
    ],
  },
  full_30yr: {
    female: [
      0.5073749, -0.0981751, 0.0162303, -0.1617147, -0.1111241, 0.282946, 0.4004069, 0.2918701, 0, 0, 0.1017102,
      0.0622643, 0.2872416, -0.0768135, -0.0557282, 0.0917585, -0.0679131, 0.029076, -0.0907755, -0.2702118, -0.1373216,
      0, -0.1255864, 0.1067741, 0.1853138, 0.1567115, 0.1028065, -0.0006181, 0.0925285, 0.0975598, 0.0101713, -1.748475,
    ],
    male: [
      0.4427595, -0.1064108, 0.0629381, -0.1015427, -0.2542326, 0.2549679, 0.333835, 0.1873833, 0, 0, 0.0246102,
      0.0552014, 0.1979729, -0.0407714, -0.0365522, 0.1232822, -0.0441334, 0.0177865, -0.1046657, -0.2116113,
      -0.1277905, 0, -0.0955922, 0.0256704, 0.1887637, 0.089241, 0.0894596, 0.0710124, 0.0676202, 0.063409, 0.0038783,
      -1.504558,
    ],
  },
};

export interface PreventInput {
  age?: number;
  sex?: PreventSex;
  sbp?: number;
  /** Терапия артериальной гипертензии (антигипертензивные препараты). */
  bpTreat?: boolean;
  /** Общий холестерин, ммоль/л. */
  totalCholMmol?: number;
  /** ЛПВП, ммоль/л. */
  hdlMmol?: number;
  /** Приём статинов. */
  statin?: boolean;
  diabetes?: boolean;
  smoking?: boolean;
  /** eGFR, мл/мин/1.73 м² (из анализа или CKD-EPI 2021). */
  egfr?: number;
  /** ИМТ, кг/м². */
  bmi?: number;
  /** HbA1c, % (опциональный предиктор; расширяет модель до +HbA1c). */
  hba1cPct?: number;
  /** UACR, мг/г (опциональный предиктор; расширяет модель до +UACR). */
  uacrMgG?: number;
  /**
   * Дециль SDI (Social Deprivation Index, 1–10; США, по ZIP) — предиктор только
   * модели full; вне США обычно отсутствует → в модель идёт член «Missing SDI».
   */
  sdiDecile?: number;
  /** Установленные ССЗ — критерий исключения (модель для первичной профилактики). */
  establishedCvd?: boolean;
}

export type PreventModel = 'base' | 'hba1c' | 'uacr' | 'full';

export type PreventResult =
  | { status: 'ok'; model: PreventModel; risk10Pct: number; risk30Pct: number }
  | { status: 'unavailable'; missing: string[]; reason: string };

export const PREVENT_MODEL_LABEL: Record<PreventModel, string> = {
  base: 'базовая',
  hba1c: '+HbA1c',
  uacr: '+UACR',
  full: '+HbA1c +UACR',
};

/** Допустимые диапазоны входов PREVENT (как в preventr 0.12.2 и уравнениях AHA). */
const PREVENT_RANGE = {
  ageMin: 30,
  ageMax: 79,
  sbpMin: 90,
  sbpMax: 180,
  cholMin: 130 * 0.02586, // 3.36 ммоль/л (130 мг/дл)
  cholMax: 320 * 0.02586, // 8.28 ммоль/л (320 мг/дл)
  hdlMin: 20 * 0.02586, // 0.52 ммоль/л (20 мг/дл)
  hdlMax: 100 * 0.02586, // 2.59 ммоль/л (100 мг/дл)
  egfrMin: 15,
  egfrMax: 140,
  bmiMin: 18.5,
  bmiMax: 39.9,
  hba1cMin: 4.5,
  hba1cMax: 15,
  uacrMin: 0.1,
  uacrMax: 25000,
} as const;

const PREVENT_FIELD_LABEL = {
  age: 'возраст 30–79',
  sex: 'пол',
  sbp: 'САД',
  bpTreat: 'терапия АГ',
  totalCholMmol: 'общий холестерин (ОХС)',
  hdlMmol: 'ЛПВП',
  statin: 'статины',
  diabetes: 'диабет',
  smoking: 'статус курения',
  egfr: 'eGFR',
  bmi: 'ИМТ',
} as const;

function finite(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function fmt(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/**
 * PREVENT (AHA): 10- и 30-летний риск общего ССЗ (ASCVD + СН).
 * Возвращает `unavailable` с причиной вне диапазонов 30–79 лет и при пропусках;
 * опциональные HbA1c (4.5–15 %) и UACR (0.1–25000 мг/г) расширяют модель:
 * только HbA1c → `hba1c`, только UACR → `uacr`, оба → `full`.
 */
export function computePrevent(input: PreventInput | null | undefined): PreventResult {
  const age = finite(input?.age);
  const sex: PreventSex | undefined = input?.sex === 'male' || input?.sex === 'female' ? input.sex : undefined;
  const sbp = finite(input?.sbp);
  const bpTreat = typeof input?.bpTreat === 'boolean' ? input.bpTreat : undefined;
  const totalChol = finite(input?.totalCholMmol);
  const hdl = finite(input?.hdlMmol);
  const statin = typeof input?.statin === 'boolean' ? input.statin : undefined;
  const diabetes = typeof input?.diabetes === 'boolean' ? input.diabetes : undefined;
  const smoking = typeof input?.smoking === 'boolean' ? input.smoking : undefined;
  const egfr = finite(input?.egfr);
  const bmi = finite(input?.bmi);

  // 0. Установленные ССЗ — критерий исключения (модель для первичной профилактики).
  if (input?.establishedCvd === true) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'PREVENT не применим при установленных ССЗ (модель для первичной профилактики)',
    };
  }

  // 1. Возраст вне 30–79 — явная причина, не «нет данных».
  if (age !== undefined && (age < PREVENT_RANGE.ageMin || age > PREVENT_RANGE.ageMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `возраст ${fmt(age)} — PREVENT применим к возрасту ${PREVENT_RANGE.ageMin}–${PREVENT_RANGE.ageMax} лет`,
    };
  }

  // 2. Диапазоны обязательных непрерывных входов.
  if (sbp !== undefined && (sbp < PREVENT_RANGE.sbpMin || sbp > PREVENT_RANGE.sbpMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `САД ${fmt(sbp)} мм рт. ст. вне допустимого диапазона PREVENT ${PREVENT_RANGE.sbpMin}–${PREVENT_RANGE.sbpMax}`,
    };
  }
  if (totalChol !== undefined && (totalChol < PREVENT_RANGE.cholMin || totalChol > PREVENT_RANGE.cholMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `ОХС ${fmt(totalChol)} ммоль/л вне допустимого диапазона PREVENT ${fmt(PREVENT_RANGE.cholMin)}–${fmt(PREVENT_RANGE.cholMax)}`,
    };
  }
  if (hdl !== undefined && (hdl < PREVENT_RANGE.hdlMin || hdl > PREVENT_RANGE.hdlMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `ЛПВП ${fmt(hdl)} ммоль/л вне допустимого диапазона PREVENT ${fmt(PREVENT_RANGE.hdlMin)}–${fmt(PREVENT_RANGE.hdlMax)}`,
    };
  }
  if (egfr !== undefined && (egfr < PREVENT_RANGE.egfrMin || egfr > PREVENT_RANGE.egfrMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `eGFR ${fmt(egfr)} мл/мин/1.73 м² вне допустимого диапазона PREVENT ${PREVENT_RANGE.egfrMin}–${PREVENT_RANGE.egfrMax}`,
    };
  }
  if (bmi !== undefined && (bmi < PREVENT_RANGE.bmiMin || bmi > PREVENT_RANGE.bmiMax)) {
    return {
      status: 'unavailable',
      missing: [],
      reason: `ИМТ ${fmt(bmi)} кг/м² вне допустимого диапазона PREVENT ${PREVENT_RANGE.bmiMin}–${PREVENT_RANGE.bmiMax}`,
    };
  }

  // 3. Обязательные входы.
  const missing: string[] = [];
  if (age === undefined) missing.push(PREVENT_FIELD_LABEL.age);
  if (sex === undefined) missing.push(PREVENT_FIELD_LABEL.sex);
  if (sbp === undefined) missing.push(PREVENT_FIELD_LABEL.sbp);
  if (bpTreat === undefined) missing.push(PREVENT_FIELD_LABEL.bpTreat);
  if (totalChol === undefined || totalChol <= 0) missing.push(PREVENT_FIELD_LABEL.totalCholMmol);
  if (hdl === undefined || hdl <= 0) missing.push(PREVENT_FIELD_LABEL.hdlMmol);
  if (statin === undefined) missing.push(PREVENT_FIELD_LABEL.statin);
  if (diabetes === undefined) missing.push(PREVENT_FIELD_LABEL.diabetes);
  if (smoking === undefined) missing.push(PREVENT_FIELD_LABEL.smoking);
  if (egfr === undefined) missing.push(PREVENT_FIELD_LABEL.egfr);
  if (bmi === undefined) missing.push(PREVENT_FIELD_LABEL.bmi);
  if (
    missing.length > 0 ||
    age === undefined ||
    sex === undefined ||
    sbp === undefined ||
    bpTreat === undefined ||
    totalChol === undefined ||
    hdl === undefined ||
    statin === undefined ||
    diabetes === undefined ||
    smoking === undefined ||
    egfr === undefined ||
    bmi === undefined
  ) {
    return { status: 'unavailable', missing, reason: `нет данных (${missing.join(', ')})` };
  }

  // 4. ОХС должен быть выше ЛПВП.
  if (totalChol <= hdl) {
    return {
      status: 'unavailable',
      missing: [],
      reason: 'общий холестерин (ОХС) ≤ ЛПВП — некорректное соотношение липидов',
    };
  }

  // 5. Опциональные предикторы: вне диапазона — не используем (модель остаётся базовой).
  const rawHb = finite(input?.hba1cPct);
  const hb =
    rawHb !== undefined && rawHb >= PREVENT_RANGE.hba1cMin && rawHb <= PREVENT_RANGE.hba1cMax ? rawHb : undefined;
  const rawUacr = finite(input?.uacrMgG);
  const uacr =
    rawUacr !== undefined && rawUacr >= PREVENT_RANGE.uacrMin && rawUacr <= PREVENT_RANGE.uacrMax ? rawUacr : undefined;
  const rawSdi = finite(input?.sdiDecile);
  const sdiDecile = rawSdi !== undefined && rawSdi >= 1 && rawSdi <= 10 ? Math.round(rawSdi) : undefined;
  const model: PreventModel =
    hb !== undefined && uacr !== undefined ? 'full' : hb !== undefined ? 'hba1c' : uacr !== undefined ? 'uacr' : 'base';

  // 6. Члены линейного предиктора (центрирование как в опубликованных уравнениях PREVENT).
  const a = (age - 55) / 10;
  const nonHdl = totalChol - hdl - 3.5;
  const hdlC = (hdl - 1.3) / 0.3;
  const sbpLt = (Math.min(sbp, 110) - 110) / 20;
  const sbpGte = (Math.max(sbp, 110) - 130) / 20;
  const bmiLt = (Math.min(bmi, 30) - 25) / 5;
  const bmiGte = (Math.max(bmi, 30) - 30) / 5;
  const egfrLt = (Math.min(egfr, 60) - 60) / -15;
  const egfrGte = (Math.max(egfr, 60) - 90) / -15;
  const dm = diabetes ? 1 : 0;
  const smoke = smoking ? 1 : 0;
  const bpTx = bpTreat ? 1 : 0;
  const statinN = statin ? 1 : 0;
  const terms: Record<PreventTerm, number> = {
    age: a,
    age_squared: a * a,
    non_hdl_c: nonHdl,
    hdl_c: hdlC,
    sbp_lt_110: sbpLt,
    sbp_gte_110: sbpGte,
    dm,
    smoking: smoke,
    bmi_lt_30: bmiLt,
    bmi_gte_30: bmiGte,
    egfr_lt_60: egfrLt,
    egfr_gte_60: egfrGte,
    bp_tx: bpTx,
    statin: statinN,
    bp_tx_sbp_gte_110: bpTx * sbpGte,
    statin_non_hdl_c: statinN * nonHdl,
    age_non_hdl_c: a * nonHdl,
    age_hdl_c: a * hdlC,
    age_sbp_gte_110: a * sbpGte,
    age_dm: a * dm,
    age_smoking: a * smoke,
    age_bmi_gte_30: a * bmiGte,
    age_egfr_lt_60: a * egfrLt,
    sdi_4_to_6: sdiDecile !== undefined && sdiDecile >= 4 && sdiDecile <= 6 ? 1 : 0,
    sdi_7_to_10: sdiDecile !== undefined && sdiDecile >= 7 ? 1 : 0,
    missing_sdi: sdiDecile === undefined ? 1 : 0,
    ln_uacr: uacr !== undefined ? Math.log(uacr) : 0,
    missing_uacr: uacr !== undefined ? 0 : 1,
    hba1c_no_dm: hb !== undefined && dm === 0 ? hb - 5.3 : 0,
    hba1c_dm: hb !== undefined && dm === 1 ? hb - 5.3 : 0,
    missing_hba1c: hb !== undefined ? 0 : 1,
    constant: 1,
  };

  const riskFor = (horizon: '10yr' | '30yr'): number => {
    const row = PREVENT_COEF[`${model}_${horizon}`]?.[sex];
    if (!row) return NaN;
    let lp = 0;
    for (let i = 0; i < TERM_ORDER.length; i += 1) {
      lp += row[i] * terms[TERM_ORDER[i]];
    }
    const risk = 1 / (1 + Math.exp(-lp));
    return Math.round(risk * 1000) / 10;
  };

  const risk10Pct = riskFor('10yr');
  const risk30Pct = riskFor('30yr');
  if (!Number.isFinite(risk10Pct) || !Number.isFinite(risk30Pct)) {
    return { status: 'unavailable', missing: [], reason: 'расчёт риска дал некорректное значение' };
  }
  return { status: 'ok', model, risk10Pct, risk30Pct };
}
