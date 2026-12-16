/**
 * Product Usefulness v2 Engine — Динамический скоринг продуктов питания
 * для бодибилдинга с учётом фазы, фармакологии, анализов и тайминга.
 *
 * ТЗ: D:\ТЗ\Планировщик\ (3 файла)
 */

import { FOOD_DB, calcBBQualityScore, type FoodItem } from '../core/nutrition-database';
import { getMicro, getOmega3Grams } from "../core/nutrition-micros";
import { localIsoDate } from '../core/local-date';
import { loadCustomFoods, customFoodToFoodItem } from './meal-custom-food';

function getV2CatalogFoods(): FoodItem[] {
  const custom = loadCustomFoods().map(customFoodToFoodItem);
  if (custom.length === 0) return FOOD_DB;
  const seen = new Set(FOOD_DB.map((f) => f.id));
  return [...FOOD_DB, ...custom.filter((c) => !seen.has(c.id))];
}

function findV2Food(id: string): FoodItem | undefined {
  const hit = FOOD_DB.find((f) => f.id === id);
  if (hit) return hit;
  const custom = loadCustomFoods().find((c) => c.id === id);
  return custom ? customFoodToFoodItem(custom) : undefined;
}

// ═══════════════════════════════════════════════════════════════════
// 1. TYPES
// ═══════════════════════════════════════════════════════════════════

export type Phase = 'LEAN_MASS' | 'EXTREME_CUT' | 'PEAK_WEEK' | 'POST_CYCLE' | 'MOST' | 'HEALTH';
export type MealTiming = 'regular' | 'pre_workout' | 'intra_workout' | 'post_workout' | 'before_bed' | 'detox' | 'cheat_meal' | 'balanced' | 'carb_load';

export interface UserDietProfile {
  // Блок А — спортивные метрики
  sex: 'male' | 'female';
  weightKg: number;
  bodyFatPct: number;
  lbm: number;
  discipline: 'bodybuilding' | 'powerlifting';
  phase: Phase;
  histamineSensitive: boolean;

  // Блок Б — анализы (все опциональны)
  labs: {
    hematocrit?: number; hemoglobin?: number; hdl?: number; ldl?: number;
    alt?: number; ast?: number; urea?: number; creatinine?: number;
    estradiol?: number; prolactin?: number; testosterone?: number;
    tsh?: number; crp?: number; ferritin?: number;
    homocysteine?: number; gfr?: number; bilirubin_total?: number;
    uric_acid?: number; glucose_fasting?: number; insulin_fasting?: number;
    homa_ir?: number;
  };

  // Блок В — фармакология
  pharma: {
    AAS_ORAL: boolean; AAS_INJECTABLE: boolean; HGH: boolean;
    DIURETICS: boolean; STIMULATORS: boolean; INSULIN_USE: boolean;
    SARMS_PROHORMONES: boolean; PCT_MEDS: boolean;
    LIVER_SUPPORT: boolean; GUT_SUPPORT: boolean; DETOX_SUPPORT: boolean;
    FIBER_SUPPLEMENT: boolean; DIGESTIVE_ENZYMES: boolean;
    VIT_MIN_SUPPLEMENT: boolean; OMEGA3_SUPPLEMENT: boolean;
  };
}

export interface V2ScoreResult {
  total: number;
  bbScore: number;
  phaseMod: number;
  pharmaMod: number;
  labMod: number;
  timingMod: number;
  label: string;
  color: string;
  factors: FactorDetail[];
}

export interface FactorDetail {
  text: string;
  impact: number;
  icon: string;
}

export interface MealScoreV2 {
  compositeScore: number;
  maxPossible: number;
  productScores: { id: string; name: string; score: number; weightG: number; contribution: number }[];
  weakLinks: string[];
  macros: { kcal: number; protein: number; fat: number; carbs: number; fiber: number };
  modifiers: { name: string; value: number }[];
  label: string;
  color: string;
}

export interface DailyDietReport {
  date: string;
  totalKcal: number;
  mtorTriggered: boolean;
  mtorDeficitMg: number;
  /** Real daily glycemic load: sum(available carbs * GI / 100). */
  giLoad: number;
  giLoadWarning: boolean;
  cortisolRisk: boolean;
  ammoniaRisk: boolean;
  ammoniaScore: number;
  electrolyteRisk: boolean;
  potassiumMg: number;
  magnesiumMg: number;
  insulinRicohet: boolean;
  pralTotal: number;
  pralWarning: string | null;
  omegaRatio: number;
  omegaWarning: string | null;
  microDeficits: string[];
  homaIr: number | null;
  // Phase 2 modules
  diaas: number;
  diaasLimitingAA: string;
  diaasWarning: string | null;
  antinutrientWarning: string | null;
  glutathioneWarning: string | null;
  histamineWarning: string | null;
  histamineSensitive: boolean;
  // N4: перегруженность приёма — крупяная/углеводная порция упирается в разумный потолок.
  maxSinglePortionG: number;
  overloadWarning: boolean;
  hctWarning: string | null;
}

export function getDefaultProfile(): UserDietProfile {
  const p: UserDietProfile = {
    sex: 'male', weightKg: 80, bodyFatPct: 15, lbm: 0, discipline: 'bodybuilding', phase: 'LEAN_MASS',
    histamineSensitive: false,
    labs: {},
    pharma: {
      AAS_ORAL: false, AAS_INJECTABLE: false, HGH: false, DIURETICS: false,
      STIMULATORS: false, INSULIN_USE: false, SARMS_PROHORMONES: false, PCT_MEDS: false,
      LIVER_SUPPORT: false, GUT_SUPPORT: false, DETOX_SUPPORT: false,
      FIBER_SUPPLEMENT: false, DIGESTIVE_ENZYMES: false,
      VIT_MIN_SUPPLEMENT: false, OMEGA3_SUPPLEMENT: false,
    },
  };
  p.lbm = p.weightKg * (100 - p.bodyFatPct) / 100;
  return p;
}

// ═══════════════════════════════════════════════════════════════════
// 2. HELPER: SCORE LABEL
// ═══════════════════════════════════════════════════════════════════

function labelScore(s: number): { label: string; color: string; icon: string } {
  if (s >= 8.0) return { label: 'Идеально', color: '#22c55e', icon: '✅' };
  if (s >= 5.0) return { label: 'Допустимо', color: '#f59e0b', icon: '⚠️' };
  return { label: 'Критический риск', color: '#ef4444', icon: '🚨' };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function pct(v: number | undefined, scale: number): number {
  return (v ?? 0) * scale;
}

function safeWeight(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// ═══════════════════════════════════════════════════════════════════
// 3. STEP 1: PHASE MODIFIERS
// ═══════════════════════════════════════════════════════════════════

function applyPhaseModifiers(score: number, f: FoodItem, p: UserDietProfile): { score: number; factors: FactorDetail[] } {
  const ff: FactorDetail[] = [];
  const cals = f.kcal;
  const insulinIdx = f.macro_100g?.insulin_index ?? 75;
  const enzyme = f.gastro_tags?.enzyme_demand_score ?? 3;
  const gi = f.gi;
  const fodmap = f.gastro_tags?.fodmap_group ?? 'LOW';
  const fiber = f.fiber;
  const sugar = f.macro_100g?.carbs_sugar ?? 0;
  const satFat = getMicro(f, 'SatFat');
  const animalP = f.macro_100g?.proteins_animal ?? 0;
  const plantP = f.macro_100g?.proteins_plant ?? 0;
  const sodium = getMicro(f, 'Na');
  const potassium = getMicro(f, 'K');
  const cholesterol = getMicro(f, 'Cholesterol');

  const totalProtein = animalP + plantP;

  switch (p.phase) {
    case 'EXTREME_CUT':
      score -= Math.max(0, (totalProtein > 0 ? cals / totalProtein - 8 : 15) / 3) + insulinIdx / 30;
      if (fodmap === 'HIGH') { score -= 2.5; ff.push({ text: 'HIGH FODMAP на сушке', impact: -2.5, icon: '⚠️' }); }
      if (fiber > 4) { score += 1.5; ff.push({ text: 'Клетчатка >4г на сушке', impact: 1.5, icon: '✅' }); }
      if (sugar > 5) { score -= 3.0; ff.push({ text: 'Сахар >5г на сушке', impact: -3.0, icon: '🚨' }); }
      if (satFat > 5) { score -= 2.0; ff.push({ text: 'Насыщ.жиры >5г на сушке', impact: -2.0, icon: '⚠️' }); }
      if (f.metabolic_flags?.insulin_sensitivity_impact === 'NEGATIVE') { score -= 2.0; ff.push({ text: 'Инсулин-сенс NEG на сушке', impact: -2.0, icon: '⚠️' }); }
      break;
    case 'PEAK_WEEK':
      if (f.category === 'veg_fruit') { score -= 5.0; ff.push({ text: 'Овощи/фрукты ограничены на пике', impact: -5.0, icon: '🚨' }); }
      else if (f.category === 'grain' && fodmap === 'LOW') { score += 2.0; ff.push({ text: 'Крупы LOW FODMAP — идеал загрузки', impact: 2.0, icon: '✅' }); }
      if (sodium > 120 && p.pharma.DIURETICS) { score -= 5.0; ff.push({ text: 'Na >120мг + диуретики', impact: -5.0, icon: '🚨' }); }
      if (potassium < 100) { score -= 2.0; ff.push({ text: 'K <100мг на пике', impact: -2.0, icon: '⚠️' }); }
      if (getMicro(f, 'Iodine') > 50 || f.metabolic_flags?.thyroid_support_level === 'HIGH') { score += 0.5; ff.push({ text: 'Поддержка щитовидки', impact: 0.5, icon: '✅' }); }
      break;
    case 'LEAN_MASS':
      score += cals / 60 - enzyme / 2;
      if (f.gastro_tags?.gastric_emptying_speed === 'SLOW') { score -= 2.0; ff.push({ text: 'Тяжёлая еда — снижает аппетит', impact: -2.0, icon: '⚠️' }); }
      if (f.protein < 10) { score -= 1.5; ff.push({ text: 'Мало белка для набора', impact: -1.5, icon: '⚠️' }); }
      if (plantP > 10) { score += 0.5; ff.push({ text: 'Растительный белок', impact: 0.5, icon: '✅' }); }
      if ((f.specific_compounds_100g?.coenzyme_q10_mg ?? 0) > 5) { score += 0.5; ff.push({ text: 'CoQ10 для энергии', impact: 0.5, icon: '✅' }); }
      break;
    case 'POST_CYCLE':
    case 'MOST':
      score += (animalP > 15 ? 1.0 : -1.0);
      if (cholesterol >= 50 && cholesterol <= 150) { score += 2.0; ff.push({ text: 'Холестерин 50-150 — субстрат тестостерона', impact: 2.0, icon: '✅' }); }
      if (f.metabolic_flags?.detox_support_level === 'HIGH') { score += 1.0; ff.push({ text: 'Детокс-поддержка', impact: 1.0, icon: '✅' }); }
      if (f.metabolic_flags?.cns_impact === 'STIMULANT') { score -= 1.0; ff.push({ text: 'Стимуляция ЦНС на ПКТ', impact: -1.0, icon: '⚠️' }); }
      if (getMicro(f, 'VitD') > 5) { score += 1.0; ff.push({ text: 'Витамин D для гормонов', impact: 1.0, icon: '✅' }); }
      break;
    case 'HEALTH':
      if (fiber > 4) { score += 1.2; ff.push({ text: 'Клетчатка >4г — здоровье', impact: 1.2, icon: '✅' }); }
      if (f.category === 'veg_fruit') { score += 1.5; ff.push({ text: 'Овощи/фрукты — здоровье', impact: 1.5, icon: '✅' }); }
      if (f.category === 'protein' && animalP > 20 && (f.trace_elements_100g?.iron_heme_mg ?? 0) > 2) { score -= 0.8; ff.push({ text: 'Красное мясо умеренно — здоровье', impact: -0.8, icon: '⚠️' }); }
      if (satFat > 5) { score -= 1.5; ff.push({ text: 'Насыщ. жиры — здоровье', impact: -1.5, icon: '⚠️' }); }
      if (getMicro(f, 'Omega3') > 300) { score += 1.0; ff.push({ text: 'Омега-3 — здоровье', impact: 1.0, icon: '✅' }); }
      if (sugar > 5) { score -= 1.8; ff.push({ text: 'Сахар — здоровье', impact: -1.8, icon: '⚠️' }); }
      break;
  }
  return { score, factors: ff };
}

// ═══════════════════════════════════════════════════════════════════
// 4. STEP 2: PHARMA MODIFIERS
// ═══════════════════════════════════════════════════════════════════

function applyPharmaModifiers(score: number, f: FoodItem, p: UserDietProfile): { score: number; factors: FactorDetail[] } {
  const ff: FactorDetail[] = [];
  const atherogenic = f.metabolic_flags?.atherogenic_potential ?? 'LOW';
  const insulinIdx = f.macro_100g?.insulin_index ?? 75;
  const cns = f.metabolic_flags?.cns_impact ?? 'NEUTRAL';
  const detox = f.metabolic_flags?.detox_support_level ?? 'LOW';
  const gutIrr = f.gastro_tags?.gut_irritant_potential ?? 'LOW';
  const enzyme = f.gastro_tags?.enzyme_demand_score ?? 3;
  const sodium = getMicro(f, 'Na');
  const o3 = getMicro(f, 'Omega3');
  const o6 = f.macro_100g?.omega_6_mg ?? 0;
  const fiber = f.fiber;
  const protein = f.protein;
  const category = f.category;

  if (p.pharma.AAS_ORAL && atherogenic === 'HIGH') { score -= 4.5; ff.push({ text: 'Оральные ААС + атерогенность', impact: -4.5, icon: '🚨' }); }
  if (p.pharma.HGH && (insulinIdx > 70 || f.gi > 65)) { score -= 4.0; ff.push({ text: 'HGH + высокий ГИ/ИИ', impact: -4.0, icon: '🚨' }); }
  if (p.pharma.DIURETICS && sodium > 120) { score -= 5.0; ff.push({ text: 'Диуретики + натрий', impact: -5.0, icon: '🚨' }); }
  if (p.pharma.STIMULATORS && cns === 'STIMULANT') { score -= 4.0; ff.push({ text: 'Стимуляторы + ЦНС-стимуляция', impact: -4.0, icon: '🚨' }); }
  if (p.pharma.STIMULATORS && cns === 'SEDATIVE') { score += 3.0; ff.push({ text: 'Седативный продукт + стимуляторы', impact: 3.0, icon: '✅' }); }
  if (!p.pharma.LIVER_SUPPORT && category === 'protein' && protein > 20) { score -= 1.5; ff.push({ text: 'Нагрузка на печень без поддержки', impact: -1.5, icon: '⚠️' }); }
  if (p.pharma.LIVER_SUPPORT && detox === 'HIGH') { score += 2.0; ff.push({ text: 'Детокс + поддержка печени', impact: 2.0, icon: '✅' }); }
  if (!p.pharma.GUT_SUPPORT && gutIrr === 'HIGH') { score -= 2.0; ff.push({ text: 'Раздражение ЖКТ без поддержки', impact: -2.0, icon: '⚠️' }); }
  if (p.pharma.DETOX_SUPPORT && (f.metabolic_flags?.heavy_metal_risk ?? 'LOW') === 'HIGH') { score += 1.0; }
  if (p.pharma.DETOX_SUPPORT && (f.metabolic_flags?.ammonia_source_level ?? 'LOW') === 'HIGH') { score += 1.5; }
  if (!p.pharma.FIBER_SUPPLEMENT && fiber < 2) { score -= 1.0; ff.push({ text: 'Мало клетчатки без добавки', impact: -1.0, icon: '⚠️' }); }
  if (!p.pharma.DIGESTIVE_ENZYMES && enzyme > 7) { score -= 2.0; ff.push({ text: 'Высокая ферментная нагрузка', impact: -2.0, icon: '⚠️' }); }
  if (!p.pharma.VIT_MIN_SUPPLEMENT && (getMicro(f, 'VitD') < 5 || getMicro(f, 'Mg') < 100)) { score -= 0.5; }
  if (!p.pharma.OMEGA3_SUPPLEMENT && o6 > 0 && o3 / Math.max(o6, 1) < 0.2) { score -= 1.0; }

  return { score, factors: ff };
}

// ═══════════════════════════════════════════════════════════════════
// 5. STEP 3: LAB MODIFIERS
// ═══════════════════════════════════════════════════════════════════

function applyLabModifiers(score: number, f: FoodItem, p: UserDietProfile): { score: number; factors: FactorDetail[] } {
  const ff: FactorDetail[] = [];
  const L = p.labs;
  if (!L) return { score, factors: ff };

  const gi = f.gi;
  const o3 = getMicro(f, 'Omega3');
  const o6 = f.macro_100g?.omega_6_mg ?? 0;
  const atherogenic = f.metabolic_flags?.atherogenic_potential ?? 'LOW';
  const category = f.category;
  const pral = f.electrolytes_100g?.pral_index ?? 0;
  const protein = f.protein;
  const animalP = f.macro_100g?.proteins_animal ?? 0;
  const potassium = getMicro(f, 'K');
  const sodium = getMicro(f, 'Na');
  const fiber = f.fiber;
  const sugar = f.macro_100g?.carbs_sugar ?? 0;
  const zinc = getMicro(f, 'Zn');
  const ironHeme = f.trace_elements_100g?.iron_heme_mg ?? 0;
  const detox = f.metabolic_flags?.detox_support_level ?? 'LOW';
  const chole = getMicro(f, 'Cholesterol');
  const iodine = getMicro(f, 'Iodine');
  const selenium = getMicro(f, 'Se');
  const chromium = f.trace_elements_100g?.chromium_mcg ?? 0;
  const ala = f.specific_compounds_100g?.alpha_lipoic_acid_mg ?? 0;
  const berberine = f.specific_compounds_100g?.berberine_mg ?? 0;
  const insSens = f.metabolic_flags?.insulin_sensitivity_impact ?? 'NEUTRAL';
  const heavy = f.metabolic_flags?.heavy_metal_risk ?? 'LOW';
  const glycation = f.metabolic_flags?.glycation_potential ?? 'LOW';
  const thyroid = f.metabolic_flags?.thyroid_support_level ?? 'LOW';

  // HCT/HGB — гематокрит + инверсия железа
  if ((L.hematocrit ?? 0) > 51 || (L.hemoglobin ?? 0) > 170) {
    if (gi > 65) score -= 3.0;
    if (o3 > 300) { score += 2.0; ff.push({ text: 'Омега-3 при высоком HCT', impact: 2.0, icon: '✅' }); }
    // Инверсия: при эритроцитозе гемовое железо — враг вязкости (lab-tier ZERO iron)
    if (ironHeme > 2) { score -= 3.5; ff.push({ text: 'Гемовое железо при HCT>51 — вязкость', impact: -3.5, icon: '🚨' }); }
    else if (ironHeme > 0.8) { score -= 1.5; ff.push({ text: 'Железо при высоком HCT', impact: -1.5, icon: '⚠️' }); }
  } else if ((L.hematocrit ?? 0) >= 48) {
    // 48-51 внимание — мягкий штраф за гемовое железо
    if (ironHeme > 3) { score -= 1.5; ff.push({ text: 'Железо при HCT 48-51', impact: -1.5, icon: '⚠️' }); }
  }
  // Lipids
  if ((L.ldl ?? 0) > 4.2 || (L.hdl ?? 0) < 0.8) {
    if (atherogenic === 'HIGH') { score -= 5.0; ff.push({ text: 'Атерогенный продукт при плохих липидах', impact: -5.0, icon: '🚨' }); }
    if (o3 > 200) { score += 2.5; ff.push({ text: 'Омега-3 для липидов', impact: 2.5, icon: '✅' }); }
  }
  // Urea/Creatinine
  // P0-fix: only penalize protein foods when GFR < 60 (real renal impairment).
  // Previously, high creatinine from high-protein diet or creatine supplementation
  // (normal in bodybuilding, GFR > 60) penalized ALL protein foods by -3.5, which
  // produced false "critical risk" warnings for every protein source. Now the
  // protein penalty only applies when GFR is genuinely impaired (< 60 mL/min).
  // The alkalinizing bonus (pral < -3) remains unconditional as it's beneficial
  // regardless of the cause of elevated urea/creatinine.
  if ((L.urea ?? 0) > 8.5 || (L.creatinine ?? 0) > 115) {
    const gfrImpaired = (L.gfr ?? 999) < 60;
    if (gfrImpaired && category === 'protein') { score -= 3.5; ff.push({ text: 'Белковый продукт при почечной недостаточности (GFR<60)', impact: -3.5, icon: '🚨' }); }
    if (pral < -3) { score += 2.5; ff.push({ text: 'Защелачивание при повышенном urea/Cr', impact: 2.5, icon: '✅' }); }
  }
  // E2/PRL
  if ((L.estradiol ?? 0) > 180 || (L.prolactin ?? 0) > 450) {
    const kna = sodium > 0 ? potassium / sodium : 99;
    if (kna < 2) score -= 3.5;
    if (kna > 5) score += 2.0;
    if ((f.specific_compounds_100g?.sulforaphane_mg ?? 0) > 5) { score += 1.5; ff.push({ text: 'Сульфорафан при E2/PRL', impact: 1.5, icon: '✅' }); }
  }
  // CRP
  if ((L.crp ?? 0) > 3) {
    if (glycation === 'HIGH') { score -= 4.0; ff.push({ text: 'AGEs при CRP >3', impact: -4.0, icon: '🚨' }); }
    if (o6 > 1000) score -= 2.0;
    if ((f.specific_compounds_100g?.polyphenols_mg ?? 0) > 100 || (f.specific_compounds_100g?.flavonoids_mg ?? 0) > 50) { score += 2.0; ff.push({ text: 'Полифенолы/флавоноиды против воспаления', impact: 2.0, icon: '✅' }); }
  }
  // Ferritin — анемия, но HCT приоритет
  if ((L.ferritin ?? 999) < 30) {
    const highHct = (L.hematocrit ?? 0) > 51 || (L.hemoglobin ?? 0) > 170;
    if (!highHct && (category === 'protein' || f.id.includes('liver') || f.id.includes('beef')) && ironHeme > 5) { score += 3.5; ff.push({ text: 'Гемовое железо при анемии', impact: 3.5, icon: '✅' }); }
    else if (highHct && ironHeme > 5) { /* HCT >51 — железо не бонусим, гематокрит выше */ }
  }
  // Low T on PCT
  if ((L.testosterone ?? 999) < 12 && (p.phase === 'POST_CYCLE' || p.phase === 'MOST')) {
    if (chole >= 50 && chole <= 150) { score += 2.0; }
    if (zinc > 5) { score += 0.5; }
  }
  // Homocysteine
  if ((L.homocysteine ?? 0) > 15) {
    const b6 = getMicro(f, 'VitB6');
    const b9 = getMicro(f, 'VitB9');
    const b12 = getMicro(f, 'VitB12');
    if (b9 < 50 || b6 < 0.5 || b12 < 1) score -= 3.0;
    if (b9 > 100) { score += 2.0; ff.push({ text: 'Фолат при гомоцистеине', impact: 2.0, icon: '✅' }); }
  }
  // Liver
  if ((L.alt ?? 0) > 45 || (L.ast ?? 0) > 35 || (L.bilirubin_total ?? 0) > 20) {
    if (detox === 'HIGH') score += 2.0;
    if ((f.gastro_tags?.enzyme_demand_score ?? 3) > 7) score -= 3.0;
    if (getMicro(f, 'SatFat') > 10) score -= 2.5;
  }
  // Uric acid
  if ((L.uric_acid ?? 0) > 450) {
    if (animalP > 20) score -= 3.0;
    if (category === 'veg_fruit' && f.fiber > 2) score += 1.0;
  }
  // GFR
  if ((L.gfr ?? 999) < 60) {
    if (protein > 20 && animalP > 15) score -= 4.0;
    if (pral > 5) score -= 2.5;
  }
  // HOMA-IR
  const hir = L.homa_ir ?? ((L.glucose_fasting ?? 0) > 0 && (L.insulin_fasting ?? 0) > 0 ? (L.glucose_fasting! * L.insulin_fasting!) / 22.5 : 0);
  if (hir > 2.5 || (L.glucose_fasting ?? 0) > 6 || (L.insulin_fasting ?? 0) > 15) {
    if (insSens === 'NEGATIVE') { score -= 4.0; ff.push({ text: 'Инсулин-сенс NEG при IR', impact: -4.0, icon: '🚨' }); }
    if (sugar > 10) score -= 3.0;
    if (fiber > 5) score += 1.5;
    if (chromium > 50 || ala > 5 || berberine > 5) { score += 2.0; ff.push({ text: 'Инсулин-сенситайзеры при IR', impact: 2.0, icon: '✅' }); }
  }
  // Thyroid
  if ((L.tsh ?? 0) > 4) {
    if (iodine < 50 || selenium < 20) score -= 2.0;
    if (thyroid === 'HIGH') score += 1.5;
  }

  return { score, factors: ff };
}

// ═══════════════════════════════════════════════════════════════════
// 6. STEP 4: TIMING MODIFIERS
// ═══════════════════════════════════════════════════════════════════

function applyTimingModifiers(score: number, f: FoodItem, p: UserDietProfile, timing?: MealTiming): { score: number; factors: FactorDetail[] } {
  const ff: FactorDetail[] = [];
  const cns = f.metabolic_flags?.cns_impact ?? 'NEUTRAL';
  const insulinIdx = f.macro_100g?.insulin_index ?? 75;
  const leucine = f.amino_acid_profile_100g?.leucine_mg ?? 0;
  const tryptophan = f.amino_acid_profile_100g?.tryptophan_mg ?? 0;
  const detox = f.metabolic_flags?.detox_support_level ?? 'LOW';
  const enzyme = f.gastro_tags?.enzyme_demand_score ?? 3;
  const lignans = f.bioactive_compounds_100g?.lignan_mg ?? 0;
  const i3c = f.bioactive_compounds_100g?.indol_3_carbinol_mg ?? 0;
  const carbs = f.carbs;
  const gi = f.gi;
  const anabolic = f.metabolic_flags?.anabolic_potential ?? 'LOW';

  if (!timing || timing === 'regular') {
    if (cns === 'STIMULANT' && p.pharma.STIMULATORS) { score -= 2.0; ff.push({ text: 'Стимуляция ЦНС без необходимости', impact: -2.0, icon: '⚠️' }); }
    return { score, factors: ff };
  }

  switch (timing) {
    case 'pre_workout': {
      const carbs = f.carbs || 0;
      const fat = f.fat || 0;
      const slow = f.gastro_tags?.gastric_emptying_speed === 'SLOW';
      if (carbs >= 15 && fat <= 10 && f.gi >= 45) { score += 1.5; ff.push({ text: 'Энергия перед тренировкой', impact: 1.5, icon: '✅' }); }
      if (fat > 18) { score -= 2.0; ff.push({ text: 'Жиры >18г замедляют ЖКТ до тренировки', impact: -2.0, icon: '⚠️' }); }
      if (slow) { score -= 1.5; ff.push({ text: 'Медленное опорожнение до тренировки', impact: -1.5, icon: '⚠️' }); }
      break;
    }
    case 'before_bed':
      if (leucine > 1500 && insulinIdx < 50) { score += 3.0; ff.push({ text: 'Лейцин + низкий ИИ перед сном', impact: 3.0, icon: '✅' }); }
      if (insulinIdx > 80) { score -= 4.0; ff.push({ text: 'Высокий ИИ перед сном', impact: -4.0, icon: '🚨' }); }
      if (tryptophan > 200) { score += 2.0; ff.push({ text: 'Триптофан перед сном', impact: 2.0, icon: '✅' }); }
      break;
    case 'post_workout':
      if (anabolic === 'HIGH') { score += 1.0; ff.push({ text: 'Анаболический стимул после тренировки', impact: 1.0, icon: '✅' }); }
      break;
    case 'detox':
      if (detox === 'HIGH') { score += 2.0; ff.push({ text: 'Детокс-усиление', impact: 2.0, icon: '✅' }); }
      if (enzyme > 5) { score -= 1.5; ff.push({ text: 'Высокая ферментная нагрузка на детоксе', impact: -1.5, icon: '⚠️' }); }
      break;
    case 'carb_load':
      if (p.phase === 'PEAK_WEEK' && carbs < 50 && gi < 70) { score -= 3.0; ff.push({ text: 'Мало углеводов для загрузки', impact: -3.0, icon: '🚨' }); }
      if (f.id === 'amylopectin' || f.id === 'dextrose') { score += 2.0; ff.push({ text: 'Амилопектин/декстроза для загрузки', impact: 2.0, icon: '✅' }); }
      break;
  }

  // Post-cycle + lignans
  if ((p.phase === 'POST_CYCLE' || p.phase === 'MOST') && lignans > 100) { score -= 3.0; ff.push({ text: 'Лигнаны повышают ГСПГ', impact: -3.0, icon: '🚨' }); }
  if ((p.phase === 'POST_CYCLE' || p.phase === 'MOST') && i3c > 50) { score += 3.0; ff.push({ text: 'Индол-3-карбинол снижает ГСПГ', impact: 3.0, icon: '✅' }); }

  return { score, factors: ff };
}

// ═══════════════════════════════════════════════════════════════════
// 7. MAIN: CALCULATE OVERALL SCORE
// ═══════════════════════════════════════════════════════════════════

export function calculateOverallScore(
  product: FoodItem,
  profile: UserDietProfile,
  timing?: MealTiming,
): V2ScoreResult {
  // P0-fix: always recalculate bb_quality_score from current food data.
  // Previously `product.bb_quality_score ?? calcBBQualityScore(product)` used
  // a potentially stale pre-computed value (frozen at FOOD_DB load time). If
  // metabolic_flags or other inputs changed, the score would not update.
  // Now we always compute fresh, falling back to the stored value only if
  // calcBBQualityScore returns 0 (missing data).
  const freshScore = calcBBQualityScore(product);
  const bbScore = freshScore > 0 ? freshScore : (product.bb_quality_score ?? freshScore);
  let score = bbScore;

  const r1 = applyPhaseModifiers(score, product, profile);
  score = r1.score;
  const r2 = applyPharmaModifiers(score, product, profile);
  score = r2.score;
  const r3 = applyLabModifiers(score, product, profile);
  score = r3.score;
  const r4 = applyTimingModifiers(score, product, profile, timing);
  score = r4.score;

  score = clamp(score, 1.0, 10.0);
  score = Math.round(score * 10) / 10;

  const allFactors = [...r1.factors, ...r2.factors, ...r3.factors, ...r4.factors];
  const label = labelScore(score);

  return {
    total: score,
    bbScore,
    phaseMod: r1.score - bbScore,
    pharmaMod: r2.score - r1.score,
    labMod: r3.score - r2.score,
    timingMod: r4.score - r3.score,
    label: label.label,
    color: label.color,
    factors: allFactors,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 8. SCORE ALL PRODUCTS + COMPARE
// ═══════════════════════════════════════════════════════════════════

export function deriveV2ProfileFromDataLink(profile: any, course?: any[]): UserDietProfile {
  const base = getDefaultProfile();
  const s = (profile?.settings || profile || {}) as any;
  const p = s.personal || {};
  const labsSum = s.labs?.summary || s.labs || {};
  const pharmaCfg = s.pharma || {};
  const courseList = Array.isArray(course) ? course : [];
  const courseText = courseList.map((c: any) => `${c?.class || ''} ${c?.name || ''} ${c?.type || ''}`.toLowerCase()).join(' ');

  const sex: 'male' | 'female' = p.sex === 'female' ? 'female' : 'male';
  const weightKg = Number(p.weight ?? s.weight) > 0 ? Number(p.weight ?? s.weight) : base.weightKg;
  const rawBf = Number(p.bodyFatPct ?? p.bodyFat ?? s.bodyFatPct);
  const bodyFatPct = Number.isFinite(rawBf) && rawBf >= 3 && rawBf <= 60 ? rawBf : sex === 'female' ? 22 : 15;
  const lbm = Math.round((weightKg * (100 - bodyFatPct) / 100) * 10) / 10;

  const rawGoal = String(s.goals?.primaryGoal || s.primaryGoal || pharmaCfg.phase || '');
  let phase: Phase = 'LEAN_MASS';
  if (/cut|суш|defic/i.test(rawGoal)) phase = 'EXTREME_CUT';
  else if (/peak|пик/i.test(rawGoal)) phase = 'PEAK_WEEK';
  else if (/pct|пкт/i.test(rawGoal)) phase = 'POST_CYCLE';
  else if (/bridge|мост/i.test(rawGoal)) phase = 'MOST';
  else if (/health|здоров|rehab|maint/i.test(rawGoal)) phase = 'HEALTH';

  const pickNum = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      const v = Number(labsSum?.[k]);
      if (Number.isFinite(v) && v > 0) return v;
    }
    return undefined;
  };

  return {
    sex,
    weightKg,
    bodyFatPct,
    lbm,
    discipline: s.training?.discipline === 'powerlifting' ? 'powerlifting' : 'bodybuilding',
    phase,
    histamineSensitive: Boolean(
      s.nutrition?.histamineSensitive ||
      (Array.isArray(s.nutrition?.foodAllergies) && s.nutrition.foodAllergies.some((a: string) => /hist|гист/i.test(a))),
    ),
    labs: {
      hematocrit: pickNum('HCT', 'hematocrit', 'hct'),
      hemoglobin: pickNum('HGB', 'hemoglobin', 'hgb'),
      hdl: pickNum('HDL', 'hdl'),
      ldl: pickNum('LDL', 'ldl'),
      alt: pickNum('ALT', 'alt'),
      ast: pickNum('AST', 'ast'),
      urea: pickNum('UREA', 'urea'),
      creatinine: pickNum('CR', 'creatinine', 'cr'),
      estradiol: pickNum('E2', 'estradiol', 'e2'),
      prolactin: pickNum('PRL', 'prolactin', 'prl'),
      testosterone: pickNum('TT', 'TEST', 'testosterone'),
      tsh: pickNum('TSH', 'tsh'),
      crp: pickNum('CRP', 'crp'),
      ferritin: pickNum('FERRITIN', 'ferritin'),
      homocysteine: pickNum('HOMOCYSTEINE', 'homocysteine'),
      gfr: pickNum('EGFR', 'gfr', 'egfr'),
      bilirubin_total: pickNum('BILIRUBIN', 'bilirubin_total'),
      uric_acid: pickNum('URIC_ACID', 'uric_acid'),
      glucose_fasting: pickNum('GLUCOSE', 'glucose_fasting', 'glucose'),
      insulin_fasting: pickNum('INSULIN', 'insulin_fasting', 'insulin'),
      homa_ir: pickNum('HOMA_IR', 'homa_ir'),
    },
    pharma: {
      AAS_ORAL: Boolean(
        pharmaCfg.hasOralAAS ||
        /орал|оксандролон|станозолол|метан|туринабол|оксиметолон|stanozolol|oxandrolone|methandienone|turinabol|oxymetholone/.test(courseText),
      ),
      AAS_INJECTABLE: Boolean(pharmaCfg.hasAAS || courseList.some((c: any) => c?.class === 'aas' || c?.type === 'ААС')),
      HGH: Boolean(pharmaCfg.hasGH || /hgh|соматроп|гр/.test(courseText)),
      DIURETICS: Boolean(pharmaCfg.hasDiuretics || /диурет|фуросем|спиронолакт|torasemid/.test(courseText)),
      STIMULATORS: Boolean(pharmaCfg.hasStimulants || /кофеин|клен|эфедр|stim/.test(courseText)),
      INSULIN_USE: Boolean(pharmaCfg.hasInsulin || /инсулин/.test(courseText)),
      SARMS_PROHORMONES: Boolean(pharmaCfg.hasSarms || /sarm|сарм|rad-140|ostarine|lgd/.test(courseText)),
      PCT_MEDS: Boolean(pharmaCfg.hasPct || phase === 'POST_CYCLE' || /кломид|тамоксиф|пкт|анастроз/.test(courseText)),
      LIVER_SUPPORT: Boolean(pharmaCfg.hasLiverSupport),
      GUT_SUPPORT: Boolean(pharmaCfg.hasGutSupport),
      DETOX_SUPPORT: Boolean(pharmaCfg.hasDetoxSupport),
      FIBER_SUPPLEMENT: Boolean(pharmaCfg.hasFiber),
      DIGESTIVE_ENZYMES: Boolean(pharmaCfg.hasEnzymes),
      VIT_MIN_SUPPLEMENT: Boolean(pharmaCfg.hasVitMin),
      OMEGA3_SUPPLEMENT: Boolean(pharmaCfg.hasOmega3),
    },
  };
}

export function scoreAllProductsV2(
  profile: UserDietProfile,
  category?: FoodItem['category'],
  timing?: MealTiming,
): { food: FoodItem; score: V2ScoreResult }[] {
  let foods = getV2CatalogFoods();
  if (category) foods = foods.filter(f => f.category === category);
  return foods
    .map(food => {
      try {
        return { food, score: calculateOverallScore(food, profile, timing) };
      } catch {
        return { food, score: { total: 0, bbScore: 0, phaseMod: 0, pharmaMod: 0, labMod: 0, timingMod: 0, label: 'Ошибка', color: '#666', factors: [] } };
      }
    })
    .sort((a, b) => b.score.total - a.score.total);
}

export function compareProductsV2(ids: string[], profile: UserDietProfile): { food: FoodItem; score: V2ScoreResult }[] {
  return ids
    .map(id => findV2Food(id))
    .filter((f): f is FoodItem => !!f)
    .map(food => ({ food, score: calculateOverallScore(food, profile) }))
    .sort((a, b) => b.score.total - a.score.total);
}

// ═══════════════════════════════════════════════════════════════════
// 9. MEAL SCORE V2
// ═══════════════════════════════════════════════════════════════════

export function calcMealScoreV2(
  products: { foodId: string; weightGrams: number }[],
  profile: UserDietProfile,
  timing?: MealTiming,
): MealScoreV2 {
  const entries = products
    .map(p => {
      const food = findV2Food(p.foodId);
      if (!food) return null;
      const score = calculateOverallScore(food, profile, timing);
      const weightG = safeWeight(p.weightGrams);
      return weightG > 0 ? { food, score, weightG } : null;
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  if (entries.length === 0) {
    return { compositeScore: 0, maxPossible: 10, productScores: [], weakLinks: [], macros: { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 }, modifiers: [], label: 'Нет данных', color: '#666' };
  }

  const totalW = entries.reduce((s, e) => s + e.weightG, 0) || entries.length; // FIX save/calc-audit: guard от деления на 0 (веса 0 → NaN)
  const composite = entries.reduce((s, e) => s + e.score.total * e.weightG, 0) / totalW;

  // Macros
  const macros = entries.reduce((acc, e) => {
    const r = e.weightG / 100;
    acc.kcal += e.food.kcal * r;
    acc.protein += e.food.protein * r;
    acc.fat += e.food.fat * r;
    acc.carbs += e.food.carbs * r;
    acc.fiber += e.food.fiber * r;
    return acc;
  }, { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 });

  // Синергетические модификаторы уровня ПРИЁМА (взвешенные без двойного штрафа за каждый продукт)
  const modifiers: { name: string; value: number }[] = [];
  const leucineTotal = entries.reduce((s, e) => s + (e.food.amino_acid_profile_100g?.leucine_mg ?? (e.food.protein || 0) * 75) * e.weightG / 100, 0);
  if (leucineTotal >= 3000) modifiers.push({ name: 'Лейциновый триггер (mTOR)', value: 1.5 });
  const avgEnzyme = entries.reduce((s, e) => s + (e.food.gastro_tags?.enzyme_demand_score ?? 3) * e.weightG, 0) / totalW;
  if (avgEnzyme > 7) modifiers.push({ name: 'Высокая ферментная нагрузка', value: -1.5 });
  const knaEntries = entries.filter(e => getMicro(e.food, 'K') > 0 && getMicro(e.food, 'Na') > 0);
  const knaTotalW = knaEntries.reduce((s, e) => s + e.weightG, 0);
  const kna = knaTotalW > 0 ? knaEntries.reduce((s, e) => s + (getMicro(e.food, 'K') / Math.max(getMicro(e.food, 'Na'), 1)) * e.weightG, 0) / knaTotalW : 99;
  if ((profile.labs.estradiol ?? 0) > 180 && knaTotalW > 0 && kna < 2) modifiers.push({ name: 'Эстрадиоловый отёк', value: -1.5 });
  const atheroWeight = entries.reduce((s, e) => s + (e.food.metabolic_flags?.atherogenic_potential === 'HIGH' ? e.weightG : 0), 0);
  if ((profile.pharma.AAS_ORAL || (profile.labs.ldl ?? 0) > 4.2) && atheroWeight > totalW * 0.25) modifiers.push({ name: 'Липидный/ААС конфликт', value: -1.5 });
  const avgSugar = entries.reduce((s, e) => s + (e.food.macro_100g?.carbs_sugar ?? 0) * e.weightG, 0) / totalW;
  if (avgSugar > 15) modifiers.push({ name: 'Высокий сахар', value: -1.5 });
  const avgFiber = entries.reduce((s, e) => s + e.food.fiber * e.weightG, 0) / totalW;
  if (avgFiber < 2 && macros.carbs > 25) modifiers.push({ name: 'Дефицит клетчатки', value: -0.8 });
  const negInsWeight = entries.reduce((s, e) => s + (e.food.metabolic_flags?.insulin_sensitivity_impact === 'NEGATIVE' ? e.weightG : 0), 0);
  if (negInsWeight > totalW * 0.25) modifiers.push({ name: 'Инсулиновый стресс', value: -1.0 });

  const modSum = modifiers.reduce((s, m) => s + m.value, 0);
  const compositeScore = clamp(composite + modSum, 1.0, 10.0);
  const R = parseFloat(compositeScore.toFixed(1));
  const label = labelScore(R);

  const productScores = entries.map(e => ({
    id: e.food.id,
    name: e.food.name,
    score: e.score.total,
    weightG: e.weightG,
    contribution: totalW > 0 ? e.score.total * e.weightG / totalW : 0,
  }));

  const avgScore = productScores.reduce((s, p) => s + p.score, 0) / productScores.length;
  const weakLinks = productScores
    .filter(p => p.score <= Math.max(3, avgScore - 1.2))
    .map(p => p.name);

  return {
    compositeScore: R,
    maxPossible: 10,
    productScores,
    weakLinks,
    macros: {
      kcal: Math.round(macros.kcal),
      protein: Math.round(macros.protein),
      fat: Math.round(macros.fat),
      carbs: Math.round(macros.carbs),
      fiber: Math.round(macros.fiber),
    },
    modifiers,
    label: label.label,
    color: label.color,
  };
}

// ═══════════════════════════════════════════════════════════════════
// 11. DIAAS: AMINO ACID SCORE
// ═══════════════════════════════════════════════════════════════════

/** FAO/WHO reference amino acid pattern (mg/g protein) for adults */
const FAO_WHO_REF: Record<string, number> = {
  histidine: 15, isoleucine: 30, leucine: 59, lysine: 45,
  methionine_cystine: 22, // SAA
  phenylalanine_tyrosine: 38, // AAA
  threonine: 23, tryptophan: 6, valine: 39,
};

/** Digestibility coefficients by food category */
// P2-fix: added missing categories (veg_fruit, carb, fat, supplement, fast_food, egg).
// Previously these fell through to the 0.85 default, which overstated DIAAS for
// raw veg (real 0.5-0.7) and understated it for refined fats (real 0.95+).
// Values sourced from FAO/WHO 2013 digestibility tables.
const DIGEST: Record<string, number> = {
  protein: 0.95, dairy: 0.97, egg: 0.97, fish: 0.94,
  grain: 0.85, legume: 0.82, nut: 0.88, vegetable: 0.82,
  fruit: 0.85, other: 0.85,
  // Added categories (previously used 0.85 fallback):
  veg_fruit: 0.78,    // mixed veg/fruit — raw veg lowers digestibility
  carb: 0.88,         // processed carb sources (bread, pasta) — higher than raw grain
  fat: 0.95,          // oils/butter — near-complete digestion
  supplement: 0.95,   // whey/casein/creatine powders — highly bioavailable
  fast_food: 0.85,    // mixed processed meals — unknown, default
};

export function calcDIAAS(f: FoodItem): { diaas: number; limitingAA: string; score: number; reliable: boolean } {
  const a = f.amino_acid_profile_100g;
  if (!a || f.protein === 0) return { diaas: 0, limitingAA: '—', score: 0, reliable: false };

  const protG = f.protein;
  const ratios: Record<string, number> = {
    histidine: ((a.histidine_mg ?? 0) / protG) / FAO_WHO_REF.histidine,
    isoleucine: ((a.isoleucine_mg ?? 0) / protG) / FAO_WHO_REF.isoleucine,
    leucine: ((a.leucine_mg ?? 0) / protG) / FAO_WHO_REF.leucine,
    lysine: ((a.lysine_mg ?? 0) / protG) / FAO_WHO_REF.lysine,
    methionine_cystine: (((a.methionine_mg ?? 0) + (a.cysteine_mg ?? 0)) / protG) / FAO_WHO_REF.methionine_cystine,
    // tyrosine not tracked in DB — estimate Tyr ~ 0.6*Phe (FAO AAA = Phe+Tyr)
    phenylalanine_tyrosine: (((a.phenylalanine_mg ?? 0) * 1.6) / protG) / FAO_WHO_REF.phenylalanine_tyrosine,
    threonine: ((a.threonine_mg ?? 0) / protG) / FAO_WHO_REF.threonine,
    tryptophan: ((a.tryptophan_mg ?? 0) / protG) / FAO_WHO_REF.tryptophan,
    valine: ((a.valine_mg ?? 0) / protG) / FAO_WHO_REF.valine,
  };

  const limiting = Object.entries(ratios).reduce((min, curr) => curr[1] < min[1] ? curr : min);
  const coefficient = DIGEST[f.category] ?? 0.85;
  const diaas = Math.min(limiting[1] * coefficient, 1.5);
  // #9 reliability: count amino acids with no data (missing -> 0 ratio artificially limits).
  const missingAA = Object.values(ratios).filter(r => r === 0).length;
  const reliable = missingAA <= 2;

  return {
    diaas: Math.round(diaas * 100) / 100,
    limitingAA: reliable ? limiting[0] : (limiting[0] + ' (неполный профиль)'),
    // P1-fix: raised DIAAS contribution from 1.5/-2.0/0 to 3.0/-2.5/0.
    // DIAAS is the FAO/WHO gold standard for protein quality; a +1.5 bonus for
    // a complete amino acid profile was easily overridden by a single phase/pharma
    // modifier (often -4 to -5). The new +3.0 makes a DIAAS≥1.0 meal meaningfully
    // boost the overall score, while a DIAAS<0.75 meal is still flagged.
    score: diaas >= 1.0 ? 3.0 : diaas < 0.75 ? -2.5 : 0,
    reliable,
  };
}

export function calcMealDIAAS(products: { foodId: string; weightGrams: number }[]): { diaas: number; limitingAA: string; reliable: boolean } {
  const entries = products.map(p => ({ f: findV2Food(p.foodId), w: safeWeight(p.weightGrams) })).filter(e => e.f && e.w > 0);
  const totalW = entries.reduce((s, e) => s + e.w, 0);
  if (totalW === 0) return { diaas: 0, limitingAA: '—', reliable: false };

  // Sum amino acids weighted by weight. ONLY foods with an amino profile contribute
  // protein to the denominator — otherwise protein without amino data inflates the
  // denominator (0 amino acids) and unfairly deflates the meal DIAAS.
  const sum = { histidine: 0, isoleucine: 0, leucine: 0, lysine: 0, methionine: 0, cysteine: 0,
    phenylalanine: 0, tyrosine: 0, threonine: 0, tryptophan: 0, valine: 0, protein: 0 };
  let profiledW = 0;
  for (const e of entries) {
    const a = e.f!.amino_acid_profile_100g;
    const w = e.w / 100;
    if (a) {
      sum.histidine += (a.histidine_mg ?? 0) * w; sum.isoleucine += (a.isoleucine_mg ?? 0) * w;
      sum.leucine += (a.leucine_mg ?? 0) * w; sum.lysine += (a.lysine_mg ?? 0) * w;
      sum.methionine += (a.methionine_mg ?? 0) * w; sum.cysteine += (a.cysteine_mg ?? 0) * w;
      sum.phenylalanine += (a.phenylalanine_mg ?? 0) * w; sum.tyrosine += (a.phenylalanine_mg ?? 0) * 0.6 * w; // Tyr estimated from Phe
      sum.threonine += (a.threonine_mg ?? 0) * w; sum.tryptophan += (a.tryptophan_mg ?? 0) * w;
      sum.valine += (a.valine_mg ?? 0) * w;
      sum.protein += e.f!.protein * w;
      profiledW += w;
    }
  }

  if (sum.protein === 0) return { diaas: 0, limitingAA: '—', reliable: false };

  const ref = FAO_WHO_REF;
  const ratios: Record<string, number> = {
    histidine: (sum.histidine / sum.protein) / ref.histidine,
    isoleucine: (sum.isoleucine / sum.protein) / ref.isoleucine,
    leucine: (sum.leucine / sum.protein) / ref.leucine,
    lysine: (sum.lysine / sum.protein) / ref.lysine,
    methionine_cystine: ((sum.methionine + sum.cysteine) / sum.protein) / ref.methionine_cystine,
    phenylalanine_tyrosine: ((sum.phenylalanine + sum.tyrosine) / sum.protein) / ref.phenylalanine_tyrosine,
    threonine: (sum.threonine / sum.protein) / ref.threonine,
    tryptophan: (sum.tryptophan / sum.protein) / ref.tryptophan,
    valine: (sum.valine / sum.protein) / ref.valine,
  };

  const limiting = Object.entries(ratios).reduce((min, curr) => curr[1] < min[1] ? curr : min);
  const avgBaseW = profiledW > 0 ? profiledW : totalW;
  const avgCoef = entries.reduce((s, e) => {
    const a = e.f!.amino_acid_profile_100g;
    if (!a) return s;
    return s + (DIGEST[e.f!.category] ?? 0.85) * (e.w / 100);
  }, 0) / avgBaseW;
  const diaas = Math.min(limiting[1] * avgCoef, 1.5);
  const mealReliable = entries.every(e => e.f!.amino_acid_profile_100g);
  const missingMeal = Object.values(ratios).filter(r => r === 0).length;
  return { diaas: Math.round(diaas * 100) / 100, limitingAA: (mealReliable && missingMeal <= 2) ? limiting[0] : (limiting[0] + ' (неполный)'), reliable: mealReliable && missingMeal <= 2 };
}
// ═══════════════════════════════════════════════════════════════════

export function analyzeDailyDiet(
  meals: { timing?: MealTiming; products: { foodId: string; weightGrams: number }[] }[],
  profile: UserDietProfile,
): DailyDietReport {
  const allProducts = meals.flatMap(m => m.products.map(p => ({ ...p, weightGrams: safeWeight(p.weightGrams), timing: m.timing })).filter(p => p.weightGrams > 0));
  const totalW = allProducts.reduce((s, p) => s + p.weightGrams, 0);

  // Helper: total of a field
  const sumF = (fn: (f: FoodItem) => number) => allProducts.reduce((s, p) => {
    const f = findV2Food(p.foodId);
    return s + (f ? fn(f) * p.weightGrams / 100 : 0);
  }, 0);

  // Macros
  const kcal = sumF(f => f.kcal);
  const protein = sumF(f => f.protein);

  // mTOR
  // P0-fix: leucine estimate raised from 42 to 75 mg/g protein.
  // Reference (IEAA/FAO): whey ~81, egg ~85, casein ~77, chicken ~77, rice ~81, soy ~80, tofu ~65 mg/g.
  // 42 was an arbitrary understatement that triggered false "mTOR not triggered" warnings
  // for high-protein meals where the amino_acid_profile_100g was missing.
  // 75 is the median of animal+plant protein sources and a conservative lower bound.
  const totalLeucine = sumF(f => f.amino_acid_profile_100g?.leucine_mg ?? f.protein * 75);
  const mtorTriggered = totalLeucine >= 3000;
  const mtorDeficitMg = Math.max(0, 3000 - totalLeucine);

  // Glycemic load: available carbs multiplied by GI. Products without GI do not add GL.
  const giLoad = sumF(f => {
    const gi = f.gi || 0;
    if (gi <= 0) return 0;
    const availableCarbs = Math.max(0, (f.carbs || 0) - (f.fiber || 0));
    return availableCarbs * gi / 100;
  });
  const giLoadThreshold = (profile.pharma.HGH || profile.pharma.INSULIN_USE || (profile.labs.homa_ir ?? 0) > 2.5) ? 80 : 120;
  const giLoadWarning = giLoad > giLoadThreshold;

  // Cortisol
  // P0-fix: cortisolRisk now evaluates ONLY the post-workout meal's high-GI carbs,
  // not the sum of all meals. The previous `sumF(...)` accumulated carbs across all
  // meals which had no relationship to the post-workout window — the condition was
  // comparing the entire day's fast-carb total against the post-workout threshold,
  // producing false negatives whenever any non-post-workout meal contained carbs.
  const postMeal = meals.find(m => m.timing === 'post_workout');
  const cortisolRisk = postMeal
    ? postMeal.products.reduce((s, p) => {
        const f = FOOD_DB.find(x => x.id === p.foodId);
        if (!f) return s;
        const gi = f.gi || 0;
        return s + (gi > 60 ? (f.carbs || 0) * p.weightGrams / 100 : 0);
      }, 0) < profile.weightKg * 0.5
    : false;

  // Ammonia
  const fiber = sumF(f => f.fiber);
  const lbm = profile.lbm;
  const ammoniaThreshold = 2.5;
  const ammoniaScore = lbm > 0 ? protein / lbm : 0;
  const fiberThreshold = profile.pharma.FIBER_SUPPLEMENT ? 16 : 20;
  const ammoniaRisk = ammoniaScore > ammoniaThreshold && fiber < fiberThreshold;

  // Electrolytes
  const potassiumMg = sumF(f => getMicro(f, 'K'));
  const magnesiumMg = sumF(f => getMicro(f, 'Mg'));
  const electrolyteRisk = profile.pharma.DIURETICS && (potassiumMg < 3500 || magnesiumMg < 400);

  // Insulin ricochet
  const intraMeal = meals.find(m => m.timing === 'intra_workout');
  const intraCarbs = intraMeal
    ? intraMeal.products.reduce((s, p) => {
        const f = FOOD_DB.find(x => x.id === p.foodId);
        return s + (f ? (f.carbs || 0) * Math.max(0, p.weightGrams) / 100 : 0);
      }, 0)
    : 0;
  const insulinRicohet = intraMeal && (profile.pharma.HGH || profile.pharma.INSULIN_USE)
    ? (intraCarbs > profile.weightKg && !intraMeal.products.some(p => p.foodId === 'amylopectin'))
    : false;

  // PRAL
  // P1-fix: threshold raised from 10 to 100 mEq/day.
  // PRAL (Remer & Manz) for a high-protein bodybuilding diet typically sums to
  // 150-400 mEq/day across 5 meals (protein foods carry +5..+15 mEq/100g). A
  // threshold of 10 mEq flagged virtually every high-protein plan as "закисление",
  // making the warning noise. 100 mEq is the lower bound where alkalizing
  // countermeasures (veg/fruit) become genuinely advisable.
  const pralTotal = sumF(f => f.electrolytes_100g?.pral_index ?? 0);
  const pralWarning = pralTotal > 100 ? 'Закисление' : pralTotal < -10 ? 'Защелачивание' : null;

  // Omega
  const o3 = sumF(f => getOmega3Grams(f) * 1000);
  const o6 = sumF(f => f.macro_100g?.omega_6_mg ?? 0);
  const omegaRatio = o3 > 0 ? o6 / o3 : o6 > 0 ? 30 : 0;
  const omegaThreshold = profile.pharma.OMEGA3_SUPPLEMENT ? 8 : 5;
  const omegaWarning = omegaRatio > omegaThreshold ? `Омега-6/Омега-3: ${omegaRatio.toFixed(1)}:1 (норма <${omegaThreshold}:1)` : null;

  // Micro deficits (P1-4: профильные таргеты — пол/фаза/PED)
  const microDeficits: string[] = [];
  const noSupp = !profile.pharma.VIT_MIN_SUPPLEMENT;
  const isFemale = profile.sex === 'female';
  const onPED = profile.pharma.AAS_INJECTABLE || profile.pharma.AAS_ORAL || profile.pharma.HGH;
  const zincTotal = sumF(f => getMicro(f, 'Zn'));
  if (zincTotal < 8 && noSupp) microDeficits.push('Цинк');
  const magTotal = sumF(f => getMicro(f, 'Mg'));
  // на андрогенной нагрузке потребность Mg выше (420 против 300)
  const magTarget = onPED ? 420 : 300;
  if (magTotal < magTarget && noSupp) microDeficits.push('Магний');
  if (onPED && noSupp) {
    const kTotal = sumF(f => getMicro(f, 'K'));
    if (kTotal < 4000) microDeficits.push('Калий');
  }
  if (isFemale && noSupp) {
    const feTotal = sumF(f => getMicro(f, 'Fe'));
    if (feTotal < 18) microDeficits.push('Железо');
    const caTotal = sumF(f => getMicro(f, 'Ca'));
    if (caTotal < 1000) microDeficits.push('Кальций');
  }

  // HOMA-IR
  const l = profile.labs;
  const homaIr = (l.glucose_fasting ?? 0) > 0 && (l.insulin_fasting ?? 0) > 0
    ? l.glucose_fasting! * l.insulin_fasting! / 22.5
    : null;

  // ── Phase 2: DIAAS ──
  const allFoods = allProducts.map(p => { const f = findV2Food(p.foodId); return f ? { f, w: p.weightGrams } : null; }).filter(Boolean) as { f: FoodItem; w: number }[];
  const totalProtein = allFoods.reduce((s, e) => s + e.f.protein * e.w / 100, 0);
  let diaas = 0;
  let diaasLimitingAA = '—';
  let diaasWarning: string | null = null;
  if (totalProtein > 0 && allFoods.length > 0) {
    const mealDiaas = calcMealDIAAS(allProducts.map(p => ({ foodId: p.foodId, weightGrams: p.weightGrams })));
    diaas = mealDiaas.diaas;
    diaasLimitingAA = mealDiaas.limitingAA;
    const hasAnimal = allFoods.some(e => e.f.category === 'protein' || e.f.category === 'dairy');
    if (!mealDiaas.reliable) {
      diaasWarning = diaas > 0
        ? `DIAAS ~${diaas.toFixed(2)} (профиль АК неполный${hasAnimal ? ', животный белок учтён' : ''})`
        : hasAnimal ? 'Животный белок (подробный профиль АК не заполнен)' : null;
    } else if (diaas < 0.75) {
      diaasWarning = `Низкий DIAAS (${diaas.toFixed(2)}) — неполноценный белок. Лимитирующая АК: ${diaasLimitingAA}`;
    } else if (diaas >= 1.0) {
      diaasWarning = `✅ Полноценный белок (DIAAS ${diaas.toFixed(2)})`;
    } else {
      diaasWarning = `DIAAS ${diaas.toFixed(2)} — допустимо, лимитирует ${diaasLimitingAA}`;
    }
  }

  // ── Phase 2: Antinutrients ──
  const totalLectins = sumF(f => f.specific_compounds_100g?.lectins_mg ?? 0);
  const totalOxalates = sumF(f => f.specific_compounds_100g?.oxalates_mg ?? 0);
  const antinutrientThreshold = 500;
  let antinutrientWarning: string | null = null;
  if (totalLectins > antinutrientThreshold || totalOxalates > antinutrientThreshold) {
    const parts: string[] = [];
    if (totalLectins > antinutrientThreshold) parts.push(`лектины ${Math.round(totalLectins)}мг`);
    if (totalOxalates > antinutrientThreshold) parts.push(`оксалаты ${Math.round(totalOxalates)}мг`);
    antinutrientWarning = `⚠️ Повышены антинутриенты: ${parts.join(', ')}. Замачивание/термическая обработка бобовых`;
  }

  // ── Phase 2: Glutathione status ──
  const totalCysteine = sumF(f => f.amino_acid_profile_100g?.cysteine_mg ?? 0);
  const totalSelenium = sumF(f => getMicro(f, 'Se'));
  const totalVitC = sumF(f => getMicro(f, 'VitC'));
  const totalB2 = sumF(f => getMicro(f, 'VitB2'));
  const totalB3 = sumF(f => getMicro(f, 'VitB3'));
  let glutathioneWarning: string | null = null;
  if (!profile.pharma.DETOX_SUPPORT && (totalCysteine < 500 || totalSelenium < 50 || totalVitC < 50 || totalB2 < 1 || totalB3 < 10)) {
    const deficits: string[] = [];
    if (totalCysteine < 500) deficits.push('цистеин');
    if (totalSelenium < 50) deficits.push('селен');
    if (totalVitC < 50) deficits.push('вит. C');
    if (totalB2 < 1) deficits.push('B2');
    if (totalB3 < 10) deficits.push('B3');
    glutathioneWarning = `⚠️ Низкая поддержка глутатиона: ${deficits.join(', ')}. Добавьте яйца, бразильские орехи, крестоцветные`;
  }

  // ── Phase 2: Histamine control ──
  let histamineWarning: string | null = null;
  if (profile.histamineSensitive) {
    const histamineLevels = allFoods.map(e => e.f.metabolic_flags?.histamine_level ?? 'LOW');
    const hasHighHistamine = histamineLevels.some(h => h === 'HIGH');
    const highHistamineCount = histamineLevels.filter(h => h === 'HIGH' || h === 'MEDIUM').length;
    if (hasHighHistamine) histamineWarning = `🚨 Высокий гистамин! ${highHistamineCount} продуктов с высоким/средним содержанием. Исключите ферментированные/выдержанные продукты`;
    else if (highHistamineCount >= 3) histamineWarning = `⚠️ ${highHistamineCount} продукта со средним гистамином — возможно накопление`;
  }

  // ── HCT — суточный гематокрит-флаг ──
  let hctWarning: string | null = null;
  const ironHemeTotal = sumF(f => f.trace_elements_100g?.iron_heme_mg ?? 0);
  const hctVal = profile.labs.hematocrit ?? 0;
  const hgbVal = profile.labs.hemoglobin ?? 0;
  if (hctVal > 51 || hgbVal > 170) {
    if (ironHemeTotal > 8) hctWarning = `🚨 HCT ${hctVal}% — гемовое железо ${ironHemeTotal.toFixed(1)}мг/сут высоко (ZERO). Убери печень/говядину`;
    else if (ironHemeTotal > 5) hctWarning = `⚠ HCT ${hctVal}% — железо ${ironHemeTotal.toFixed(1)}мг: сократи красное мясо`;
    else if (pralTotal > 100) hctWarning = `⚠ HCT ${hctVal}% — PRAL ${Math.round(pralTotal)}: закисление повышает вязкость`;
  } else if (hctVal >= 48) {
    if (ironHemeTotal > 12) hctWarning = `⚠ HCT ${hctVal}% — железо ${ironHemeTotal.toFixed(1)}мг высоко (кап 15мг)`;
  }

  return {
    date: localIsoDate(),
    totalKcal: Math.round(kcal),
    mtorTriggered,
    mtorDeficitMg: Math.round(mtorDeficitMg),
    giLoad: Math.round(giLoad),
    giLoadWarning,
    cortisolRisk,
    ammoniaRisk,
    ammoniaScore: Math.round(ammoniaScore * 10) / 10,
    electrolyteRisk,
    potassiumMg: Math.round(potassiumMg),
    magnesiumMg: Math.round(magnesiumMg),
    insulinRicohet,
    pralTotal: Math.round(pralTotal),
    pralWarning,
    omegaRatio: Math.round(omegaRatio * 10) / 10,
    omegaWarning,
    microDeficits,
    homaIr: homaIr ? Math.round(homaIr * 10) / 10 : null,
    diaas: Math.round(diaas * 100) / 100,
    diaasLimitingAA,
    diaasWarning,
    antinutrientWarning,
    glutathioneWarning,
    histamineWarning,
    histamineSensitive: profile.histamineSensitive,
    hctWarning,
    // N4: максимальная одиночная порция (г) — если ≥280 г, приём перегружен (каша/крупа).
    maxSinglePortionG: Math.round(allProducts.reduce((s, p) => Math.max(s, p.weightGrams), 0)),
    overloadWarning: allProducts.some(p => p.weightGrams >= 280),
  };
}
