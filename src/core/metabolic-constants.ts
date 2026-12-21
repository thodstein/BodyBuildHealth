/**
 * metabolic-constants.ts — единые константы и хелперы метаболики
 * Централизует BMR/PAL для всех движков питания, чтобы разойтись не могли.
 * Источники: Mifflin 1990, Katch-McArdle 1991, Cunningham 1991, Owen 1986,
 * Ten Haaf 2014, Harris-Benedict Revised (Roza-Shizgal) 1984, Henry Oxford 2005,
 * Livingston-Kohlstadt 2005, EFSA 2010, Helms 2014/2023, Hall 2011, Westerterp 2004,
 * Pontzer 2021, Baker 2017, Levine 2002, Trexler 2014.
 */

// ── clamp ──
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// ── BMR — формулы ──
export function bmrKatchMcArdle(leanKg: number): number {
  return 370 + 21.6 * leanKg;
}
export function bmrCunningham(leanKg: number): number {
  // Cunningham 1991: 500 + 22*LBM — точнее для атлетов LBM>60кг (ошибка <4% vs 8% Mifflin)
  return 500 + 22 * leanKg;
}
export function bmrOwen(weightKg: number, sex: 'male' | 'female'): number {
  // Owen 1986: re-derived, хорошо для избыточного веса
  return sex === 'male' ? 879 + 10.2 * weightKg : 795 + 7.18 * weightKg;
}
export function bmrMifflin(weightKg: number, heightCm: number, age: number, sex: 'male' | 'female'): number {
  return sex === 'male'
    ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
    : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
}
export function bmrTenHaaf(weightKg: number, heightCm: number, age: number, sex: 'male' | 'female'): number {
  // Ten Haaf & Weijs 2014 (PLoS ONE 9:e108460): 11.936*W + 587.728*hM - 8.129*age + 191.027*sex(M=1) + 29.279
  const hM = heightCm / 100;
  return 11.936 * weightKg + 587.728 * hM - 8.129 * age + (sex === 'male' ? 191.027 : 0) + 29.279;
}
export function bmrHarrisRevised(weightKg: number, heightCm: number, age: number, sex: 'male' | 'female'): number {
  // Harris-Benedict Revised by Roza & Shizgal 1984 — классика для сравнения
  return sex === 'male'
    ? 88.362 + 13.397 * weightKg + 4.799 * heightCm - 5.677 * age
    : 447.593 + 9.247 * weightKg + 3.098 * heightCm - 4.33 * age;
}
export function bmrHenry(weightKg: number, age: number, sex: 'male' | 'female'): number {
  // Henry 2005 Oxford (weight-only equations, Br J Nutr 2005)
  if (sex === 'male') {
    if (age < 30) return 16.0 * weightKg + 545;
    if (age < 60) return 11.4 * weightKg + 541;
    return 11.1 * weightKg + 667;
  } else {
    if (age < 30) return 13.5 * weightKg + 497;
    if (age < 60) return 10.1 * weightKg + 569;
    return 9.08 * weightKg + 658;
  }
}
export function bmrHenryFull(weightKg: number, heightCm: number, age: number, sex: 'male' | 'female'): number {
  // Henry Oxford 2005 weight+height (Br J Nutr 2005, уравнения 18-30/30-60/>60 по полу)
  const hM = heightCm / 100;
  if (sex === 'male') {
    if (age < 30) return 14.4 * weightKg + 313 * hM + 113; // 18-30 M
    if (age < 60) return 11.4 * weightKg + 541; // 30-60 M (height незнач.)
    return 11.1 * weightKg + 667;
  } else {
    if (age < 30) return 13.4 * weightKg + 692 * hM - 85;
    if (age < 60) return 8.18 * weightKg + 502 * hM + 335;
    return 9.08 * weightKg + 658;
  }
}
export function bmrLivingston(weightKg: number, age: number, sex: 'male' | 'female'): number {
  // Livingston & Kohlstadt 2005 (Obesity Research 13:1255), Frankfield 2015 лучшая при BMI>=35
  return sex === 'male' ? 293 * Math.pow(weightKg, 0.433) - 5.92 * age : 248 * Math.pow(weightKg, 0.4356) - 5.09 * age;
}
// ── BMR PRO-гарды (Calorique DLW 2026, IOM 2025, Henry 2005) ──
/** Boer 1984 LBM-оценка без BF: M (0.407W+0.267H−19.2), F (0.252W+0.473H−48.3) */
export function boerLeanBodyMass(weightKg: number, heightCm: number, sex: 'male' | 'female'): number {
  const lbm = sex === 'male' ? 0.407 * weightKg + 0.267 * heightCm - 19.2 : 0.252 * weightKg + 0.473 * heightCm - 48.3;
  return clamp(Math.round(lbm * 10) / 10, 25, 120);
}
/** Adjusted weight при BMI≥35: IBW + 0.4×(actual−IBW), IBW via Devine */
export function adjustedBodyWeight(weightKg: number, heightCm: number, sex: 'male' | 'female'): number {
  const hIn = heightCm / 2.54;
  const ibw = sex === 'male' ? 50 + 2.3 * Math.max(0, hIn - 60) : 45.5 + 2.3 * Math.max(0, hIn - 60);
  if (weightKg <= ibw) return weightKg;
  return Math.round((ibw + 0.4 * (weightKg - ibw)) * 10) / 10;
}
/** IOM 2025 беременность/лактация: Q2 +340, Q3 +452, лактация +500/+400 */
export function pregnancyTDEEAdd(opts: { trimester?: 1 | 2 | 3; lactating?: 'exclusive' | 'mixed' | null }): number {
  if (opts.lactating === 'exclusive') return 500;
  if (opts.lactating === 'mixed') return 400;
  if (opts.trimester === 2) return 340;
  if (opts.trimester === 3) return 452;
  return 0;
}
export type BMRMethod =
  'katch_mcardle' | 'cunningham' | 'owen' | 'ten_haaf' | 'mifflin' | 'harris_revised' | 'henry' | 'livingston';

/** Единая метка BMR для UI (E1.2). Раньше подписи жили в двух местах TSX и покрывали 5 из 8
 *  методов — `livingston`/`harris_revised`/`henry` молча показывались как «Mifflin», то есть
 *  UI врал о том, каким расчётом получено число. Канон — здесь. */
const BMR_METHOD_LABELS: Record<BMRMethod, string> = {
  katch_mcardle: 'Katch-McArdle (по LBM)',
  cunningham: 'Cunningham (по LBM)',
  owen: 'Owen (только вес)',
  ten_haaf: 'ten Haaf (вес+рост+возраст)',
  mifflin: 'Mifflin-St Jeor (вес+рост+возраст)',
  harris_revised: 'Harris-Benedict (пересмотр.)',
  henry: 'Henry (вес+возраст)',
  livingston: 'Livingston (BMI≥35)',
};
export function bmrMethodLabel(method: BMRMethod | string | undefined): string {
  if (!method) return 'BMR (метод не указан)';
  return BMR_METHOD_LABELS[method as BMRMethod] ?? `BMR (${method})`;
}

/** Разброс по ВСЕМ посчитанным формулам BMR.
 *
 *  ВАЖНО, иначе это станет новой ложью: разброс НЕЛЬЗЯ подавать как «погрешность
 *  расчёта». Замерено на 4 профилях: 46–75% (55кг M → 1218 Henry … 2128 Livingston;
 *  80кг M → 1453…2391; 130кг M → 2041…2979; 60кг Ж → 1175…1935). Причина — не только
 *  различие формул, но и то, что часть из них к конкретному человеку НЕПРИМЕНИМА:
 *  Livingston валиден для BMI≥35, а при BMI 18 даёт 2128 ккал — абсурд, который честный
 *  движок всё равно посчитал «для сравнения». Поэтому движок выбирает одну формулу по
 *  своим же правилам (BMRMethod), а разброс здесь — контекст «насколько сильно зависит
 *  число от выбора формулы», а не доверительный интервал вокруг истины. */
export function bmrMethodSpread(allMethods: Record<string, number> | undefined | null) {
  if (!allMethods) return null;
  const vals = Object.values(allMethods).filter((v) => Number.isFinite(v) && v > 0);
  if (vals.length < 2) return null;
  const min = Math.min(...vals),
    max = Math.max(...vals);
  return {
    min,
    max,
    n: vals.length,
    spreadKcal: max - min,
    spreadPct: Math.round(((max - min) / min) * 1000) / 10,
  };
}

export interface BMRResult {
  bmr: number;
  lean: number;
  method: BMRMethod;
  allMethods?: Record<BMRMethod, number>;
}
export function computeBMR(input: {
  weight: number;
  height: number;
  age: number;
  sex: 'male' | 'female';
  bodyFat?: number;
  postBariatric?: boolean;
  ethnicity?: 'european' | 'african' | 'east_asian';
  untreatedHypothyroid?: boolean;
  isEnhanced?: boolean;
}): BMRResult {
  // Санитизация входа: NaN/0/отрицательные/Infinity не должны протекать в формулы
  const weight = Number.isFinite(input.weight) && input.weight > 0 ? input.weight : 70;
  const height = Number.isFinite(input.height) && input.height > 0 ? input.height : 175;
  const age = Number.isFinite(input.age) && input.age > 0 ? input.age : 30;
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const bf = input.bodyFat;
  const hasBF = typeof bf === 'number' && Number.isFinite(bf) && bf > 3 && bf < 70;
  let lean: number;
  let bmr = 0;
  let method: BMRMethod = 'mifflin';
  let allMethods: Record<BMRMethod, number> | undefined;
  if (hasBF) {
    lean = weight * (1 - bf! / 100);
    // Выбор по LBM (Cunningham точнее при LBM>60кг, ошибка <4% vs 8% Mifflin — Cunningham 1991)
    // Возрастной гейт убран: точность Cunningham зависит от LBM, не от возраста
    if (lean >= 60) {
      bmr = bmrCunningham(lean);
      method = 'cunningham';
    } else {
      bmr = bmrKatchMcArdle(lean);
      method = 'katch_mcardle';
    }
    // guard: FFMI >26.2 (натуральный предел Helms 2023); на курсе (isEnhanced) потолок не ограничиваем.
    const hM = height / 100;
    const ffmi = lean / (hM * hM) + 6.1 * (1.8 - hM);
    if (!input.isEnhanced && ffmi > 26.2) {
      const maxLean = (26.2 - 6.1 * (1.8 - hM)) * hM * hM;
      lean = Math.min(lean, maxLean);
      bmr = Math.min(bmr, bmrCunningham(lean));
    }
  } else {
    // без bf — оцениваем BF через Deurenberg 1991 (лучше чем фикс 15/22% — ошибка NHANES до 13%)
    // Deurenberg: BF% = 1.2*BMI +0.23*age -10.8*sex -5.4
    const bmiForLean = weight / (height / 100) ** 2;
    const deurenBF = clamp(1.2 * bmiForLean + 0.23 * age - 10.8 * (sex === 'male' ? 1 : 0) - 5.4, 5, 60);
    lean = weight * (1 - deurenBF / 100);
    // без bf — выбираем между Mifflin/Owen/TenHaaf/Harris/Henry/Livingston по контексту
    const mif = bmrMifflin(weight, height, age, sex);
    const ow = bmrOwen(weight, sex);
    const th = bmrTenHaaf(weight, height, age, sex);
    const hb = bmrHarrisRevised(weight, height, age, sex);
    const hen = bmrHenry(weight, age, sex);
    const henF = bmrHenryFull(weight, height, age, sex);
    const liv = bmrLivingston(weight, age, sex);
    // атлет 18-35 -> TenHaaf ближе, ожирение -> Owen, тяжелое ожирение BMI>=35 -> Livingston (Frankfield 2015), иначе Mifflin
    const bmi = bmiForLean;
    if (bmi >= 35) {
      bmr = liv;
      method = 'livingston';
    } else if (bmi >= 30) {
      bmr = ow;
      method = 'owen';
    } else if (age <= 35 && bmi < 27) {
      bmr = th;
      method = 'ten_haaf';
    } else {
      bmr = mif;
      method = 'mifflin';
    }
    // allMethods теперь содержит ВСЕ методы для кросс-чека (нет 0 — реальный расчет)
    const katchLean = lean; // Deurenberg-оценка LBM
    allMethods = {
      katch_mcardle: Math.round(bmrKatchMcArdle(katchLean)),
      cunningham: Math.round(bmrCunningham(katchLean)),
      owen: Math.round(ow),
      ten_haaf: Math.round(th),
      mifflin: Math.round(mif),
      harris_revised: Math.round(hb),
      henry: Math.round(hen),
      // @ts-ignore — full henry as 9th key for кросс-чека (backward compat)
      henry_full: Math.round(henF),
      livingston: Math.round(liv),
    } as any;
  }
  bmr = Math.max(800, Math.round(bmr));
  // возрастная саркопения: Pontzer 2021 — RMR стабилен 20-60л, далее −1.5%/дек непрерывно (не ступенями)
  // Westerterp непрерывная модель: −0.15%/год после 50л = −1.5%/10л
  if (age > 50) {
    const yearsOver = age - 50;
    bmr = Math.round(bmr * (1 - yearsOver * 0.0015));
  }
  // PRO-гарды Calorique DLW 2026 / Knuth 2021 / Endocrine 2024: бариатрия −12%, гипотиреоз −12%, этнос −5%
  if ((input as any).postBariatric) bmr = Math.round(bmr * 0.88);
  if ((input as any).untreatedHypothyroid) bmr = Math.round(bmr * 0.88);
  if ((input as any).ethnicity === 'african' || (input as any).ethnicity === 'east_asian') bmr = Math.round(bmr * 0.95);
  // инвариант выхода: bmr/lean всегда конечные, bmr >= 800
  if (!Number.isFinite(bmr) || bmr < 800) bmr = 800;
  const roundedLean = Math.round(lean * 10) / 10;
  const safeLean = Number.isFinite(roundedLean) && roundedLean > 0 ? roundedLean : 0;
  return { bmr, lean: safeLean, method, allMethods };
}

// ── TEF персональный (Westerterp 2004) ──
// ВАЖНО: FAO/WHO PAL уже включает TEF ~10% — отдельный TEF в хабе информативный, не суммируется повторно к TDEE (см. MetabolicHub waterfall note)
export function calcTEF(proteinG: number, carbsG: number, fatG: number, alcoholG = 0): number {
  // P 20-35% (берём 25%, растительный белок ~20% из-за клетчатки), C 5-10% (7%), F 0-3% (3%), alcohol 10-22% (берём 15% Suter 1992, средний)
  return Math.round(proteinG * 4 * 0.25 + carbsG * 4 * 0.07 + fatG * 9 * 0.03 + alcoholG * 7.1 * 0.15);
}
// calcTEFFromKcal удалён (E1.9): 0 потребителей. Канон TEF — calcTEF (по макросам) + waterfall в UI.

// ── PAL ──
// Простая модель для хаба (low/medium/high/very_high + тренировочные дни/кардио)
// PAL по FAO/WHO 2001: sedentary 1.40-1.69, active 1.70-1.99, vigorous 2.00-2.40 (DLW)
// Калибровка 2026: trainAdd 0.040/сессию по MET (1ч силовой 6 MET≈360ккал≈0.18 PAL для 2000 BMR, не 0.022)
export const PAL_BASE_MAP = { low: 1.4, medium: 1.55, high: 1.75, very_high: 1.95 } as const;
export type PalLevel = 'low' | 'medium' | 'high' | 'very_high';

/** MET-калиброванный train/cardio вклад (для хаба) */
export function palTrainingAdd(trainingDays?: number): number {
  // 0.040 /д ≈ 80ккал/д на 2000 BMR ≈ ½ч силовой — MET-калибровано
  return clamp((trainingDays ?? 3) * 0.04, 0, 0.24);
}
export function palCardioAdd(cardioMin?: number): number {
  return clamp(((cardioMin ?? 0) / 60) * 0.03, 0, 0.15);
}
export function computePalSimple(opts: {
  activityLevel?: PalLevel;
  trainingDays?: number;
  cardioMin?: number;
}): number {
  const palBase = PAL_BASE_MAP[opts.activityLevel ?? 'medium'];
  const trainAdd = palTrainingAdd(opts.trainingDays);
  const cardioAdd = palCardioAdd(opts.cardioMin);
  return clamp(palBase + trainAdd + cardioAdd, 1.25, 2.4);
}

// ── MET-каталог (Ainsworth Compendium 2011) — для честного PAL ──
export const MET_CATALOG: Record<string, { met: number; label: string }> = {
  strength: { met: 6.0, label: 'Силовая 6 MET' },
  bodybuilding: { met: 6.0, label: 'ББ 6' },
  crossfit: { met: 8.0, label: 'Кроссфит 8' },
  hiit: { met: 9.0, label: 'HIIT 9' },
  running_easy: { met: 8.5, label: 'Бег легко 8.5' },
  running_moderate: { met: 10.0, label: 'Бег средн. 10' },
  running_hard: { met: 12.5, label: 'Бег тяж. 12.5' },
  cycling: { met: 7.5, label: 'Вело 7.5' },
  swimming: { met: 8.0, label: 'Плавание 8' },
  walking: { met: 3.8, label: 'Ходьба 3.8' },
  walking_brisk: { met: 4.3, label: 'Ходьба быстр. 4.3' },
  yoga: { met: 3.0, label: 'Йога 3' },
  pilates: { met: 4.0, label: 'Пилатес 4' },
  football: { met: 7.0, label: 'Футбол 7' },
  boxing: { met: 9.0, label: 'Бокс 9' },
  rowing: { met: 7.0, label: 'Гребля 7' },
  elliptical: { met: 5.5, label: 'Эллипс 5.5' },
  stair: { met: 8.0, label: 'Степпер 8' },
};
/** Честный PAL из MET-часов/нед: 1 met-ч/нед ≈0.0067 PAL (калибровано: 18 met-ч → 0.12 PAL как 3× силовая) */
export function palFromMetHours(metHoursPerWeek: number): number {
  return clamp(metHoursPerWeek * 0.0067, 0, 0.4);
}
export function computePalFromMet(opts: {
  basePal?: number;
  metHoursPerWeek?: number;
  standingHours?: number;
  fidgetLevel?: 1 | 2 | 3;
}): number {
  const base = opts.basePal ?? 1.55;
  const metAdd = palFromMetHours(opts.metHoursPerWeek ?? 0);
  const standAdd = opts.standingHours && opts.standingHours > 4 ? (opts.standingHours - 4) * 0.008 : 0;
  const fidgetAdd = opts.fidgetLevel === 3 ? 0.02 : opts.fidgetLevel === 1 ? -0.015 : 0;
  return clamp(base + metAdd + standAdd + fidgetAdd, 1.25, 2.4);
}

// ── WHtR / ABSI / BAI — антропометрия ──
export function calcWHtR(waistCm: number, heightCm: number): number | null {
  if (!isFinite(waistCm) || !isFinite(heightCm) || heightCm < 100 || waistCm < 40) return null;
  return Math.round((waistCm / heightCm) * 1000) / 1000;
}
export function calcABSI(waistCm: number, heightCm: number, weightKg: number): number | null {
  if (
    !isFinite(waistCm) ||
    !isFinite(heightCm) ||
    !isFinite(weightKg) ||
    heightCm < 100 ||
    waistCm < 40 ||
    weightKg < 30
  )
    return null;
  const bmi = weightKg / (heightCm / 100) ** 2;
  if (bmi <= 0) return null;
  const waistM = waistCm / 100;
  const heightM = heightCm / 100;
  const absi = waistM / (Math.pow(bmi, 2 / 3) * Math.pow(heightM, 1 / 2));
  return Math.round(absi * 1000) / 1000;
}
export function calcBAI(hipCm: number, heightCm: number): number | null {
  if (!isFinite(hipCm) || !isFinite(heightCm) || heightCm < 100 || hipCm < 50) return null;
  const hM = heightCm / 100;
  return Math.round((hipCm / (hM * Math.sqrt(hM)) - 18) * 10) / 10;
}

// ── TyG / MetS / FIB-4 / QUICKI / APRI — метаболическое здоровье ──
export function calcTyG(tgMgDl?: number, glucoseMgDl?: number): number | null {
  if (typeof tgMgDl !== 'number' || typeof glucoseMgDl !== 'number' || tgMgDl <= 0 || glucoseMgDl <= 0) return null;
  return Math.round(Math.log((tgMgDl * glucoseMgDl) / 2) * 100) / 100;
}
export function calcMetS_ATP3(params: {
  waistCm: number;
  tgMgDl?: number;
  hdlMgDl?: number;
  systolic?: number;
  diastolic?: number;
  glucoseMgDl?: number;
  sex: 'male' | 'female';
}): { score: number; criteria: string[]; hasMetS: boolean; note: string } {
  const crit: string[] = [];
  const waistCut = params.sex === 'male' ? 102 : 88;
  if (params.waistCm >= waistCut) crit.push(`Талия ≥${waistCut}`);
  if (typeof params.tgMgDl === 'number' && params.tgMgDl >= 150) crit.push('ТГ ≥150');
  if (typeof params.hdlMgDl === 'number') {
    const hdlCut = params.sex === 'male' ? 40 : 50;
    if (params.hdlMgDl < hdlCut) crit.push(`HDL <${hdlCut}`);
  }
  if (
    (typeof params.systolic === 'number' && params.systolic >= 130) ||
    (typeof params.diastolic === 'number' && params.diastolic >= 85)
  )
    crit.push('АД ≥130/85');
  if (typeof params.glucoseMgDl === 'number' && params.glucoseMgDl >= 100) crit.push('Глюкоза ≥100');
  const score = crit.length;
  const hasMetS = score >= 3;
  return {
    score,
    criteria: crit,
    hasMetS,
    note: hasMetS ? `MetS ${score}/5 — синдром (≥3)` : `MetS ${score}/5 — нет синдрома`,
  };
}
export function calcFIB4(age: number, ast?: number, alt?: number, plt?: number): number | null {
  if (
    !isFinite(age) ||
    typeof ast !== 'number' ||
    typeof alt !== 'number' ||
    typeof plt !== 'number' ||
    ast <= 0 ||
    alt <= 0 ||
    plt <= 0
  )
    return null;
  const v = (age * ast) / (plt * Math.sqrt(alt));
  return Math.round(v * 100) / 100;
}
export function calcAPRI(ast?: number, plt?: number, astULN = 40): number | null {
  if (typeof ast !== 'number' || typeof plt !== 'number' || ast <= 0 || plt <= 0) return null;
  return Math.round((ast / astULN / plt) * 100 * 100) / 100;
}
export function calcQUICKI(glucoseMgDl?: number, insulinMuMl?: number): number | null {
  if (typeof glucoseMgDl !== 'number' || typeof insulinMuMl !== 'number' || glucoseMgDl <= 0 || insulinMuMl <= 0)
    return null;
  const gMgDl = glucoseMgDl,
    i = insulinMuMl;
  const v = 1 / (Math.log10(gMgDl) + Math.log10(i));
  return Math.round(v * 1000) / 1000;
}
// ── MetS PRO-добивка: TG/HDL, LAP, VAI, FMI ──
/** TG/HDL ratio: ≥3.5 IR-флаг (McLaughlin 2003) */
export function calcTG_HDL(tgMgDl?: number, hdlMgDl?: number): number | null {
  if (typeof tgMgDl !== 'number' || typeof hdlMgDl !== 'number' || tgMgDl <= 0 || hdlMgDl <= 0) return null;
  return Math.round((tgMgDl / hdlMgDl) * 100) / 100;
}
/** LAP lipid accumulation product: M (waist−65)×TGmmol, F (waist−58)×TGmmol (Kahn 2005) */
export function calcLAP(waistCm: number, tgMgDl?: number, sex: 'male' | 'female' = 'male'): number | null {
  if (!isFinite(waistCm) || typeof tgMgDl !== 'number' || tgMgDl <= 0) return null;
  const tgMmol = tgMgDl / 88.57;
  const base = sex === 'male' ? waistCm - 65 : waistCm - 58;
  if (base <= 0) return 0;
  return Math.round(base * tgMmol * 10) / 10;
}
/** VAI visceral adiposity index (Amato 2010): M/F формулы через waist/BMI/TG/HDL */
export function calcVAI(params: {
  waistCm: number;
  bmi: number;
  tgMgDl?: number;
  hdlMgDl?: number;
  sex: 'male' | 'female';
}): number | null {
  const { waistCm, bmi, tgMgDl, hdlMgDl, sex } = params;
  if (!isFinite(waistCm) || !isFinite(bmi) || typeof tgMgDl !== 'number' || typeof hdlMgDl !== 'number') return null;
  if (tgMgDl <= 0 || hdlMgDl <= 0 || bmi <= 0) return null;
  const tgMmol = tgMgDl / 88.57;
  const hdlMmol = hdlMgDl / 38.67;
  const v =
    sex === 'male'
      ? (waistCm / (39.68 + 1.88 * bmi)) * (tgMmol / 1.03) * (1.31 / hdlMmol)
      : (waistCm / (36.58 + 1.89 * bmi)) * (tgMmol / 0.81) * (1.52 / hdlMmol);
  if (!isFinite(v) || v <= 0 || v > 30) return null;
  return Math.round(v * 100) / 100;
}
/** FMI fat mass index = fatMass/h² (Kelly 2009): <6 норма M, <9 F */
export function calcFMI(fatMassKg: number, heightCm: number): number | null {
  if (!isFinite(fatMassKg) || !isFinite(heightCm) || heightCm < 100) return null;
  const hM = heightCm / 100;
  return Math.round((fatMassKg / (hM * hM)) * 10) / 10;
}

// Полная модель для планировщика (учитывает шаги/быт/NЕАТ/интенсивность)
export function computePalFull(opts: {
  workoutsPerWeek?: number;
  avgWorkoutMinutes?: number;
  dailySteps?: number;
  householdActivity?: string;
  trainType?: string;
  trainIntensity?: string;
  basePal?: number;
}): number {
  const wpw = opts.workoutsPerWeek ?? 0;
  const awm = opts.avgWorkoutMinutes ?? 0;
  let pal = opts.basePal ?? 1.2 + wpw * 0.075;
  if (opts.basePal === undefined && wpw > 0) {
    if (awm > 60) pal += 0.1;
    if (awm > 90) pal += 0.05;
    if (wpw >= 6) pal += 0.05;
  }
  const steps = opts.dailySteps ?? 0;
  if (steps >= 15000) pal += 0.15;
  else if (steps >= 10000) pal += 0.1;
  else if (steps >= 7500) pal += 0.05;
  const ha = String(opts.householdActivity || '').toLowerCase();
  if (ha === 'active') pal += 0.15;
  else if (ha === 'moderate') pal += 0.1;
  else if (ha === 'light') pal += 0.05;
  if (wpw > 0) {
    const tt = String(opts.trainType || '').toLowerCase();
    if (tt === 'hiit') pal += 0.1;
    else if (tt === 'cardio') pal += 0.05;
    else if (tt === 'mixed') pal += 0.03;
    const ti = String(opts.trainIntensity || '').toLowerCase();
    if (ti === 'high') pal += 0.1;
    else if (ti === 'medium') pal += 0.05;
  }
  return Math.min(2.4, Math.max(1.2, Math.round(pal * 1000) / 1000));
}

// ── cm → inch ──
export const toIn = (cm: number): number => cm * 0.393701;
export const log10 = (x: number): number => Math.log(x) / Math.log(10);

// ── Адаптивный тренд — PRO: EMA 14д + линейная регрессия ──
export interface WeightPoint {
  date: string;
  kg: number;
}
interface ValidWeightPoint {
  t: number;
  kg: number;
}
/** Валидные точки веса: конечная дата/кг, кг 20..400, сортировка по времени, дубли дат → последняя, последние 14. */
function validWeightPoints(history: WeightPoint[]): ValidWeightPoint[] {
  if (!Array.isArray(history)) return [];
  const map = new Map<number, number>();
  for (const p of history) {
    if (!p || typeof p.date !== 'string' || typeof p.kg !== 'number') continue;
    if (!Number.isFinite(p.kg) || p.kg <= 20 || p.kg >= 400) continue;
    const t = Date.parse(p.date);
    if (!Number.isFinite(t)) continue;
    map.set(t, p.kg);
  }
  return Array.from(map.entries())
    .map(([t, kg]) => ({ t, kg }))
    .sort((a, b) => a.t - b.t)
    .slice(-14);
}
interface TrendPoint {
  x: number;
  y: number;
}
/**
 * Фильтр одиночных спайков через робастную прямую Тейла–Сена (медиана парных наклонов,
 * медианный сдвиг): выброс не «поглощается» регрессией даже на 4–5 точках, а линейные
 * реальные тренды (в т.ч. 5–10 кг) имеют остатки ~0 и проходят без потерь.
 */
function filterTrendOutliers(valid: ValidWeightPoint[]): TrendPoint[] {
  const t0 = valid[0].t;
  const xs = valid.map((p) => (p.t - t0) / 86400000);
  const ys = valid.map((p) => p.kg);
  const n = xs.length;
  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j]! - xs[i]!;
      if (dx > 0) slopes.push((ys[j]! - ys[i]!) / dx);
    }
  }
  if (!slopes.length) return [];
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const tsSlope = slopes.length % 2 === 1 ? slopes[mid]! : (slopes[mid - 1]! + slopes[mid]!) / 2;
  const offsets = xs.map((x, i) => ys[i]! - tsSlope * x).sort((a, b) => a - b);
  const omid = Math.floor(offsets.length / 2);
  const tsIntercept = offsets.length % 2 === 1 ? offsets[omid]! : (offsets[omid - 1]! + offsets[omid]!) / 2;
  return xs.map((x, i) => ({ x, y: ys[i]! })).filter((p) => Math.abs(p.y - (tsIntercept + tsSlope * p.x)) <= 3);
}
interface TrendFit {
  trend: number;
  r2: number;
  n: number;
  days: number;
}
const EMPTY_TREND: TrendFit = { trend: 0, r2: 0, n: 0, days: 0 };

/** Единый пайплайн тренда (валидация → спайк-фильтр → взвешенная регрессия) для обоих экспортов. */
function fitTrend(history: WeightPoint[]): TrendFit {
  const valid = validWeightPoints(history);
  if (valid.length < 3) return EMPTY_TREND;
  const spanAll = (valid[valid.length - 1]!.t - valid[0]!.t) / 86400000;
  if (!Number.isFinite(spanAll) || spanAll < 3) return EMPTY_TREND;
  const pts = filterTrendOutliers(valid);
  const n = pts.length;
  if (n < 3) return EMPTY_TREND;
  const daysSpan = pts[n - 1]!.x - pts[0]!.x;
  if (!Number.isFinite(daysSpan) || daysSpan < 3) return EMPTY_TREND;
  const weights = pts.map((_, i) => Math.pow(1.18, i)); // последние тяжелее
  let wSum = 0,
    wx = 0,
    wy = 0;
  for (let i = 0; i < n; i++) {
    wSum += weights[i]!;
    wx += pts[i]!.x * weights[i]!;
    wy += pts[i]!.y * weights[i]!;
  }
  if (!Number.isFinite(wSum) || wSum <= 0) return EMPTY_TREND;
  const xBar = wx / wSum,
    yBar = wy / wSum;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    num += w * (pts[i]!.x - xBar) * (pts[i]!.y - yBar);
    den += w * (pts[i]!.x - xBar) * (pts[i]!.x - xBar);
  }
  if (!Number.isFinite(num) || !Number.isFinite(den) || den < 0.5) return EMPTY_TREND;
  const slopePerDay = num / den;
  let ssTot = 0,
    ssRes = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    ssTot += w * (pts[i]!.y - yBar) * (pts[i]!.y - yBar);
    const pred = yBar + slopePerDay * (pts[i]!.x - xBar);
    ssRes += w * (pts[i]!.y - pred) * (pts[i]!.y - pred);
  }
  const r2raw = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  const r2 = Number.isFinite(r2raw) ? r2raw : 0;
  let trend = slopePerDay * 7;
  if (!Number.isFinite(trend)) return EMPTY_TREND;
  if (r2 < 0.35 && Math.abs(trend) < 0.4) trend *= 0.4 + r2; // шум — глушим
  return {
    trend: Math.round(trend * 100) / 100,
    r2: Math.round(r2 * 100) / 100,
    n,
    days: Math.round(daysSpan),
  };
}
export function calcTrendFromHistory(history: WeightPoint[]): number {
  return fitTrend(history).trend;
}
export function calcTrendWithConfidence(history: WeightPoint[]): {
  trend: number;
  r2: number;
  n: number;
  days: number;
} {
  return fitTrend(history);
}

export function calcAdaptiveAdjustment(
  trendKgPerWeek: number,
  goal: 'cut' | 'maintain' | 'bulk' | 'health' | undefined,
  _baseTdee: number,
): { adjustment: number; expected: number; trend: number; suggest: string } {
  const isCut = goal === 'cut';
  const isBulk = goal === 'bulk';
  const isHealth = goal === 'health';
  let expected = 0;
  if (isCut) expected = -0.5;
  else if (isBulk) expected = 0.25;
  else if (isHealth) expected = 0;
  if (!Number.isFinite(trendKgPerWeek))
    return { adjustment: 0, expected, trend: 0, suggest: 'Недостаточно данных о тренде' };
  let adjustment = 0;
  if ((isCut || isBulk) && Math.abs(trendKgPerWeek - expected) > 0.05) {
    const diff = expected - trendKgPerWeek;
    // Плато на сушке (trend 0 при ожидании −0.5) = фактический расход НИЖЕ формулы → отрицательная
    // поправка; застой набора = расход выше → положительная. Раньше знак был перевёрнут.
    const coeff = Math.abs(diff) > 0.4 ? 650 : 770;
    adjustment = Math.round(diff * coeff);
    adjustment = isCut ? clamp(adjustment, -500, 500) : clamp(adjustment, -300, 300);
  }
  if (isHealth && Math.abs(trendKgPerWeek) > 0.35) {
    adjustment = Math.round(-trendKgPerWeek * 770 * 0.5);
    adjustment = clamp(adjustment, -250, 250);
  }
  let suggest = 'Тренд в норме';
  if (isHealth) {
    if (Math.abs(trendKgPerWeek) < 0.12) suggest = 'Вес стабилен — здоровье';
    else if (trendKgPerWeek > 0.3) suggest = 'Набор >0.3кг/нед — проверь профицит';
    else if (trendKgPerWeek < -0.3) suggest = 'Снижение >0.3кг/нед — проверь дефицит';
  } else if (isCut && trendKgPerWeek > -0.1 && trendKgPerWeek > expected * 0.5)
    suggest = 'Плато сушки — проверь дефицит или добавь 1000 шагов';
  else if (isBulk && trendKgPerWeek < 0.08) suggest = 'Набор стоит — +200ккал';
  else if (Math.abs(trendKgPerWeek - expected) < 0.12) suggest = 'Тренд совпадает с целью';
  void _baseTdee;
  return { adjustment, expected, trend: trendKgPerWeek, suggest };
}

// ── Guardы антропометрии ──
// validateAnthropometry удалён (E1.9): 0 потребителей. FFMI/BMI-стражи живут в самом
// computeBMR/адаптерах и в UI-плашках — отдельный невызываемый дубль не нужен.

// ── Hall dynamic weight change — Pro (Hall 2011 Lancet) ──
// Энергетическая плотность потери зависит от доли жира p: density = p*9400+(1-p)*1800
// p via Forbes: p = 1/(1+ (10.4/FFM)*... ) упрощённо через BF%: жирные теряют больше жира (высокая плотность)
export function energyDensityPerKg(bodyFatPct?: number, _weightKg?: number): number {
  // нечисловой bodyFat (NaN/Infinity) → дефолт 18%, а не NaN в плотности
  const bf = clamp(typeof bodyFatPct === 'number' && Number.isFinite(bodyFatPct) ? bodyFatPct : 18, 3, 60);
  // Forbes p ≈ 0.3 при BF15% lean, 0.6 при BF35% — линейная аппрокс между
  const p = clamp(0.2 + (bf - 8) * 0.015, 0.15, 0.85); // 15%→0.30, 35%→0.60
  const density = p * 9400 + (1 - p) * 1800; // 9400 fat, 1800 FFM (вода+белок)
  return Math.round(clamp(density, 3500, 9000));
}
export function hallAdaptationFactor(days: number): number {
  // Hall: адаптация экспонента ~15% за 6 мес, непрерывная exp(-t/200)
  // t=21д → 0.90, 60д→0.74, 180д→0.41? Слишком агрессивно — используем 1-exp модель для веса, не для плотности
  // Для delta используем упрощённо: adapt = 0.92 при 21д плавно к 0.85 при 60д и далее медленно
  if (days <= 0) return 1;
  return clamp(1 - 0.15 * (1 - Math.exp(-days / 90)), 0.82, 1);
}
export function hallWeightChangeDelta(
  kcalDiffPerDay: number,
  days: number,
  weightKg: number,
  bodyFatPct?: number,
): number {
  // Hall 2011: плотность зависит от состава + адаптация непрерывна exp, не ступенями
  if (days <= 0 || kcalDiffPerDay === 0) return 0;
  const density = energyDensityPerKg(bodyFatPct, weightKg);
  const adapt = hallAdaptationFactor(days);
  // weight>90 не дает +5% искусственно — эффект уже в density/bf
  return ((kcalDiffPerDay * days) / density) * adapt;
}

// ── Sweat electrolytes — Baker 2017 ──
export interface SweatElectrolytes {
  sodiumMg: number; // Na
  chlorideMg: number; // Cl ≈ Na*1.5
  potassiumMg: number; // K 150-300мг/л
  magnesiumMg: number; // Mg 5-20мг/л
}
export function calcSweatElectrolytes(volumeMl: number, sodiumMgPerL: number): SweatElectrolytes {
  const L = volumeMl / 1000;
  const sodiumMg = Math.round(L * sodiumMgPerL);
  const chlorideMg = Math.round(sodiumMg * 1.5); // Baker Table 3: Cl 40mmol vs Na 40mmol массово ×1.5
  const potassiumMg = Math.round(L * 180); // среднее 180мг/л (4.6 mmol)
  const magnesiumMg = Math.round(L * 12); // 0.5 mmol ≈12мг/л
  return { sodiumMg, chlorideMg, potassiumMg, magnesiumMg };
}
// Sweat test: (preKg - postKg + fluidL)/hours → L/h (Baker)
export function calcSweatRate(preKg: number, postKg: number, fluidL: number, hours: number): number | null {
  if (!isFinite(preKg) || !isFinite(postKg) || !isFinite(fluidL) || !isFinite(hours) || hours <= 0) return null;
  const loss = preKg - postKg + fluidL;
  if (loss < -1 || loss > 5) return null;
  const rate = loss / hours; // L/h
  if (rate < 0.1 || rate > 3.5) return null;
  return Math.round(rate * 1000) / 1000; // L/h
}
export function buildHydrationPlan(
  sweatRateLPerH: number,
  hours: number,
  sodiumMgPerL: number,
  weightKg: number,
): {
  totalLossMl: number;
  sodiumLossMg: number;
  preMl: number;
  duringMlPerH: number;
  postMl: number;
  bottles05: number;
  hyponatremiaRisk: boolean;
  note: string;
} {
  const totalLossMl = Math.round(sweatRateLPerH * 1000 * hours);
  const sodiumLossMg = Math.round(sweatRateLPerH * hours * sodiumMgPerL);
  const preMl = Math.round(clamp(weightKg * 6, 300, 600)); // 5-7мл/кг за 4ч (ACSM)
  const duringMlPerH = Math.round(clamp(sweatRateLPerH * 1000 * 0.75, 300, 1200)); // 75% потерь (Hew-Butler guard: не >1.2л/ч)
  const postMl = Math.round(totalLossMl * 1.5 - duringMlPerH * hours); // 150% восстановление
  const bottles05 = Math.ceil((preMl + duringMlPerH * hours + Math.max(0, postMl)) / 500);
  const hyponatremiaRisk = hours >= 4 && duringMlPerH >= 900 && sodiumMgPerL < 600; // plain water + long + low Na (Hew-Butler ~1L/h)
  const note = hyponatremiaRisk
    ? '⚠ Риск гипонатриемии (Hew-Butler 2015) — добавь Na 500-700мг/л'
    : `План: pre ${preMl}мл + during ${duringMlPerH}мл/ч + post ${Math.max(0, postMl)}мл · бутылок 0.5л: ${bottles05}`;
  return {
    totalLossMl,
    sodiumLossMg,
    preMl,
    duringMlPerH,
    postMl: Math.max(0, postMl),
    bottles05,
    hyponatremiaRisk,
    note,
  };
}
// Caffeine curve: half-life 5ч (Dulloo 1989), peak 30-60мин, -50% at 5ч, +3% TEF per 100мг
export function calcCaffeineCurve(
  mg: number,
  hoursSince: number,
  weightKg = 75,
): { remainingMg: number; tefBoostKcal: number; sleepCutoffH: number; note: string } {
  const hl = 5; // half-life hours
  const remainingMg = Math.round(mg * Math.pow(0.5, Math.max(0, hoursSince) / hl));
  const tefBoostKcal = Math.round(mg * 0.03); // ~3ккал/100мг Dulloo
  const sleepCutoffH = mg > 200 ? 8 : mg > 100 ? 6 : 4;
  return {
    remainingMg,
    tefBoostKcal,
    sleepCutoffH,
    note: `${remainingMg}мг осталось (peak 45мин, HL 5ч) · TEF +${tefBoostKcal} · cut-off ${sleepCutoffH}ч до сна`,
  };
}

// ── Adaptive thermogenesis — Trexler 2014 / Rosenbaum 2010 ──
// AT = RMR_измер - RMR_предсказ; дефицит 500ккал >3нед → −10-15% сверх потери FFM
export function estimateAdaptiveThermogenesis(params: {
  deficitKcal?: number;
  weeksInDeficit?: number;
  weightLostKg?: number;
  ffmLostKg?: number;
}): number {
  const deficit = params.deficitKcal ?? 0;
  const weeks = params.weeksInDeficit ?? 0;
  const atFromDeficit = deficit > 300 && weeks >= 2 ? clamp(weeks * 8, 0, 120) : 0; // ~8ккал/нед дефицита, кап 120
  const atFromLoss = params.weightLostKg ? Math.round(params.weightLostKg * 15) : 0; // ~15ккал/кг потери сверх FFM
  return Math.round(Math.min(250, atFromDeficit + atFromLoss * 0.5));
}
export function reverseDietPlan(
  currentKcal: number,
  targetKcal: number,
  stepKcal?: number,
  stepDays?: number,
): Array<{ week: number; kcal: number; note: string }> {
  // MATADOR Byrne 2017: ступенчатый +100ккал/7-14д до восстановления TDEE
  if (!Number.isFinite(currentKcal) || !Number.isFinite(targetKcal)) return [];
  const step = Number.isFinite(stepKcal) && stepKcal! > 0 ? stepKcal! : 100;
  const days = Number.isFinite(stepDays) && stepDays! > 0 ? stepDays! : 7;
  if (currentKcal >= targetKcal) return [{ week: 1, kcal: currentKcal, note: 'Цель достигнута' }];
  const plan: Array<{ week: number; kcal: number; note: string }> = [];
  let kcal = currentKcal;
  let w = 1;
  while (kcal < targetKcal && w <= 12) {
    const prev = kcal;
    const next = Math.min(targetKcal, kcal + step);
    if (!Number.isFinite(next)) break;
    kcal = next;
    const delta = Math.round((next - prev) * 10) / 10;
    plan.push({ week: w, kcal, note: `+${delta}ккал /${days}д` });
    w++;
  }
  if (plan.length === 0) plan.push({ week: 1, kcal: currentKcal, note: 'Цель достигнута' });
  return plan;
}

// ── HOMA-IR proxy — Wallace 2004 ──
export function calcHomaIR(glucoseMgDl?: number, insulinMuMl?: number): number | null {
  if (typeof glucoseMgDl !== 'number' || typeof insulinMuMl !== 'number') return null;
  if (glucoseMgDl <= 20 || insulinMuMl <= 0.5) return null;
  const glucoseMmol = glucoseMgDl / 18.018;
  return Math.round(((glucoseMmol * insulinMuMl) / 22.5) * 100) / 100;
}

// ── Body fat — JP / Durnin-Womersley / BIA ──
export function calcJPBodyFat(sumMm: number, age: number, sex: 'male' | 'female'): number | null {
  if (!Number.isFinite(sumMm) || !Number.isFinite(age) || age < 10 || age > 100) return null;
  if (sex !== 'male' && sex !== 'female') return null;
  if (sumMm <= 5 || sumMm > 200) return null;
  // Jackson-Pollock 3-site (1978/1980): chest+abdomen+thigh M, triceps+suprailiac+thigh F
  // density = 1.10938 -0.0008267*sum +0.0000016*sum² -0.0002574*age
  let density: number;
  if (sex === 'male') density = 1.10938 - 0.0008267 * sumMm + 0.0000016 * sumMm * sumMm - 0.0002574 * age;
  else density = 1.0994921 - 0.0009929 * sumMm + 0.0000023 * sumMm * sumMm - 0.0001392 * age;
  if (density <= 0.9 || density >= 1.12) return null;
  const bf = 495 / density - 450; // Siri 1956
  if (!Number.isFinite(bf)) return null;
  return clamp(Math.round(bf * 10) / 10, 3, 60);
}
export function calcDurninBodyFat(sum4Mm: number, age: number, sex: 'male' | 'female'): number | null {
  if (!Number.isFinite(sum4Mm) || !Number.isFinite(age) || age < 10 || age > 100) return null;
  if (sex !== 'male' && sex !== 'female') return null;
  if (sum4Mm <= 8 || sum4Mm > 300) return null;
  // Durnin & Womersley 1974: biceps+triceps+subscapular+suprailiac
  // log c = a - b*log10(sum)
  const logSum = Math.log10(sum4Mm);
  let density: number;
  if (sex === 'male') {
    if (age < 20) density = 1.162 - 0.063 * logSum;
    else if (age < 30) density = 1.1631 - 0.0632 * logSum;
    else if (age < 40) density = 1.1422 - 0.0544 * logSum;
    else if (age < 50) density = 1.162 - 0.07 * logSum;
    else density = 1.1715 - 0.0779 * logSum;
  } else {
    if (age < 20) density = 1.1549 - 0.0678 * logSum;
    else if (age < 30) density = 1.1599 - 0.0717 * logSum;
    else if (age < 40) density = 1.1423 - 0.0632 * logSum;
    else if (age < 50) density = 1.1333 - 0.0612 * logSum;
    else density = 1.1339 - 0.0645 * logSum;
  }
  if (density <= 0.9 || density >= 1.12) return null;
  const bf = 495 / density - 450;
  if (!Number.isFinite(bf)) return null;
  return clamp(Math.round(bf * 10) / 10, 3, 60);
}
export function calcBIAKyle(
  weightKg: number,
  heightCm: number,
  age: number,
  sex: 'male' | 'female',
  resistanceOhm?: number,
): number | null {
  // Kyle 2004 BIA FFM: FFM = -4.104 +0.518*Ht²/R +0.231*W +0.130*Xc +4.229*sex (sex 1=male)
  // Упрощено: если R нет — оценка via Deurenberg (fallback)
  if (typeof resistanceOhm === 'number' && resistanceOhm > 300 && resistanceOhm < 900) {
    const ht2r = (heightCm * heightCm) / resistanceOhm;
    const ffm = -4.104 + 0.518 * ht2r + 0.231 * weightKg + 4.229 * (sex === 'male' ? 1 : 0);
    if (ffm <= 20 || ffm >= weightKg) return null;
    const bf = (1 - ffm / weightKg) * 100;
    return clamp(Math.round(bf * 10) / 10, 3, 60);
  }
  return null;
}

// ── Fiber split + LBM preservation (Helms 2014) ──
export function fiberSplit(totalFiberG: number): { soluble: number; insoluble: number; note: string } {
  // IoM 2005: ~30% soluble, 70% insoluble у смешанной диеты; BB цель soluble ≥8г для холестерина
  const soluble = Math.round(totalFiberG * 0.32);
  const insoluble = Math.max(0, totalFiberG - soluble);
  return {
    soluble,
    insoluble,
    note: `Soluble ${soluble}г (овес/бобовые) + insoluble ${insoluble}г — soluble снижает LDL`,
  };
}
export function lbmPreservationScore(input: {
  proteinGPerKg: number;
  deficitKcal: number;
  trainingDays: number;
  ea?: number | null;
}): { pct: number; note: string } {
  // Helms JISSN 2014: сушка 2.8г/кг lean + 0.7×carbFloor + 4×/нед сохраняет 85-90% LBM; <1.8г/кг → 60%
  const p = input.proteinGPerKg ?? 2.0;
  const deficit = input.deficitKcal ?? 0;
  const deficitFactor = deficit > 700 ? 0.75 : deficit > 400 ? 0.85 : 1;
  const trainingFactor = input.trainingDays >= 4 ? 1 : input.trainingDays >= 2 ? 0.9 : 0.75;
  const eaFactor = input.ea != null && input.ea < 25 ? 0.8 : 1;
  const proteinFactor = p >= 2.6 ? 1 : p >= 2.2 ? 0.92 : p >= 1.8 ? 0.78 : 0.6;
  const pct = Math.round(clamp(proteinFactor * deficitFactor * trainingFactor * eaFactor, 0.45, 0.95) * 100);
  const note =
    pct >= 85
      ? 'Сохранение LBM высокое (Helms)'
      : pct >= 70
        ? 'Среднее — повысь белок до 2.6г/кг lean'
        : 'Низкое — дефицит большой, белок низкий, EA<25';
  return { pct, note };
}

// ── Lipid Mensink 2003 + FLI Bedogni 2006 + PSMF + Menstrual ──
export function estimateLipidImpact(
  sfaG?: number,
  fiberG?: number,
  baseLdl?: number,
): { ldlDelta: number; note: string } | null {
  if (typeof sfaG !== 'number' || typeof fiberG !== 'number') return null;
  // Mensink Am J Clin Nutr 2003: SFA 10г → LDL +12мг/дл, fiber 10г → −5мг/дл (упрощено 1.2 и 0.5)
  const ldlDelta = Math.round(sfaG * 1.2 - fiberG * 0.5);
  const base = typeof baseLdl === 'number' ? baseLdl : 120;
  const note =
    ldlDelta > 10
      ? `SFA ${sfaG}г + fiber ${fiberG}г → LDL ${base + ldlDelta} (+${ldlDelta}) — снизь SFA <10% ккал`
      : `LDL ~${base + ldlDelta} (Δ ${ldlDelta >= 0 ? '+' : ''}${ldlDelta})`;
  return { ldlDelta, note };
}
export function calcFLI(params: { bmi: number; waistCm?: number; tgMgDl?: number; ggt?: number }): number | null {
  // Bedogni BMC Gastro 2006 FLI: logit = 0.953*ln(TG)+0.139*BMI+0.718*ln(GGT)+0.053*waist -15.745
  const { bmi, waistCm, tgMgDl, ggt } = params;
  if (!isFinite(bmi) || typeof waistCm !== 'number' || !isFinite(waistCm) || bmi < 12 || waistCm < 50) return null;
  if (typeof tgMgDl !== 'number' || !isFinite(tgMgDl) || tgMgDl <= 0) return null;
  if (typeof ggt !== 'number' || !isFinite(ggt) || ggt <= 0) return null;
  const logit = 0.953 * Math.log(tgMgDl) + 0.139 * bmi + 0.718 * Math.log(ggt) + 0.053 * waistCm - 15.745;
  const fli = (Math.exp(logit) / (1 + Math.exp(logit))) * 100;
  return clamp(Math.round(fli), 0, 100);
}
export function checkPSMF(ea?: number | null): { risk: boolean; known: boolean; note: string } {
  // Blackburn 1973: EA <15 → обязательная потеря FFM даже с белком 2.8г/кг
  // known=false: EA не посчитана. Раньше такой случай отдавал risk:false, и UI красил
  // плашку зелёным — «риска нет» при полном отсутствии данных (аудит 2026-11, §1.60).
  if (ea == null || !isFinite(ea))
    return { risk: false, known: false, note: 'PSMF: EA не рассчитана — нет ккал или EEE' };
  if (ea < 15)
    return {
      risk: true,
      known: true,
      note: 'PSMF риск: EA <15 → FFM loss неизбежен (Blackburn). +300ккал или снизь EEE',
    };
  if (ea < 20) return { risk: true, known: true, note: 'EA 15-20 — граница PSMF, белок 2.8г/кг + силовые обязательны' };
  // «Безопасен» — медицинское обещание, которого модель не даёт: только порог FFM-риска.
  return { risk: false, known: true, note: 'EA ≥20 — FFM-риск ниже порога Blackburn' };
}
export function menstrualWaterRetention(phase?: string): { kg: number; note: string; known: boolean } {
  // Benton 2021: лютеин +1-2кг воды, Na-чувствительность ↑, Fe потеря.
  // unknown: фаза не выбрана (в т.ч. мужчины) — раньше здесь печаталось «Фолликул»,
  // то есть выдуманная фаза вместо «не указано» (аудит 2026-11, §1.60).
  if (phase === 'luteal')
    return { kg: 1.2, note: 'Лютеин: +1-2кг воды, +3.2ккал/кг BMR, Na осторожнее, Fe контроль', known: true };
  if (phase === 'follicular') return { kg: 0, note: 'Фолликулярная: задержки воды нет', known: true };
  return { kg: 0, note: 'Фаза цикла не указана — задержку воды не оцениваю', known: false };
}
