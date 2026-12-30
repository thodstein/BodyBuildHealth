/**
 * metabolic-hub.engine.ts — единый движок метаболики (Pro, 14 калькуляторов)
 * Вода / Шаги / КБЖУ / Жир / HPA(StressLoad) / Кровь / EA / Алкоголь / ProteinTiming / Maintenance / AT / ReverseDiet / NEAT / Thyroid / HOMA-IR
 * Формулы: EFSA/IOM, Mifflin+Cunningham/Katch/Owen/TenHaaf/Harris/Henry/Livingston, ISSN/Helms/Morton, US Navy/Hodgdon + JP3/7 + Durnin-Womersley + BIA Kyle,
 * Gabbett ACWR, Hall 2011 (density p*9400), IOC RED-S Mountjoy 2018, Westerterp TEF, Baker 2017 sweat, Levine NEAT 2002, Trexler AT 2014, MATADOR Byrne 2017.
 * ВАЖНО: все AAS-мультипликаторы помечены experimental — не peer-reviewed, вывод через FFM предпочтителен.
 */
import { ruCount, RU_MEALS, RU_POINTS, RU_TRAININGS } from './ru-plural';
import {
  computeBMR as computeBMRBase,
  computePalSimple,
  palTrainingAdd,
  palCardioAdd,
  clamp,
  toIn,
  log10,
  calcTEF,
  calcTrendFromHistory as calcTrendBase,
  calcAdaptiveAdjustment as calcAdaptiveBase,
  calcTrendWithConfidence,
  hallWeightChangeDelta,
  energyDensityPerKg,
  hallAdaptationFactor,
  calcSweatElectrolytes,
  calcSweatRate,
  buildHydrationPlan,
  calcCaffeineCurve,
  estimateAdaptiveThermogenesis,
  reverseDietPlan,
  calcHomaIR,
  calcJPBodyFat,
  calcDurninBodyFat,
  calcBIAKyle,
  fiberSplit,
  lbmPreservationScore,
  estimateLipidImpact,
  calcFLI,
  checkPSMF,
  menstrualWaterRetention,
  calcWHtR,
  calcABSI,
  calcBAI,
  calcTyG,
  calcMetS_ATP3,
  calcFIB4,
  calcAPRI,
  calcQUICKI,
  calcTG_HDL,
  calcLAP,
  calcVAI,
  calcFMI,
  boerLeanBodyMass,
  adjustedBodyWeight,
  pregnancyTDEEAdd,
  MET_CATALOG,
  palFromMetHours,
  computePalFromMet,
  bmrMethodSpread,
  type WeightPoint as WeightPointBase,
} from '../core/metabolic-constants';
import {
  ACTIVITY_CATALOG_60,
  PROFESSION_PAL,
  computePalFromActivity,
  parseWeeklyScheduleTextV2,
  estimateSweatRatePopulation,
  rankBeveragesV2,
  DIAAS_TABLE,
  type ProfessionKind,
} from '../core/activity-catalog';
import { clinicalFloorsForLabs } from './risk-engine-tz-spec';
import { HCT_STEPS, HCT_CORRECTION_MARGIN, getLabNorm } from './lab-norms.engine';

export type WeightPoint = WeightPointBase;
// Доменные типы — декомпозиция монстра MetabolicInput (backward compat: MetabolicInput = пересечение всех)
export type WaterInput = Pick<
  MetabolicInput,
  | 'weight'
  | 'height'
  | 'age'
  | 'sex'
  | 'bodyFat'
  | 'climate'
  | 'humidity'
  | 'sweatRate'
  | 'sweatSodiumMgPerL'
  | 'trainingHours'
  | 'trainingDays'
  | 'cardioMin'
  | 'standingHours'
  | 'creatineUse'
  | 'trimester'
  | 'lactating'
>;
export type StepsInput = Pick<
  MetabolicInput,
  | 'weight'
  | 'height'
  | 'age'
  | 'sex'
  | 'bodyFat'
  | 'steps'
  | 'activityLevel'
  | 'profession'
  | 'trainingDays'
  | 'cardioMin'
  | 'standingHours'
  | 'fidgetLevel'
  | 'weeklyVolumeTons'
  | 'metHoursPerWeek'
  | 'trimester'
  | 'lactating'
  | 'ethnicity'
  | 'postBariatric'
  | 'untreatedHypothyroid'
>;
export type KBJUInput = Pick<
  MetabolicInput,
  | 'weight'
  | 'height'
  | 'age'
  | 'sex'
  | 'bodyFat'
  | 'activityLevel'
  | 'profession'
  | 'trainingDays'
  | 'cardioMin'
  | 'standingHours'
  | 'fidgetLevel'
  | 'weeklyVolumeTons'
  | 'metHoursPerWeek'
  | 'goal'
  | 'onAAS'
  | 'aasDose'
  | 'menstrualPhase'
  | 'tsh'
  | 'ft4'
  | 'proteinSource'
  | 'trimester'
  | 'lactating'
  | 'ethnicity'
  | 'postBariatric'
  | 'untreatedHypothyroid'
>;
export interface MetabolicInput {
  weight: number;
  height: number;
  age: number;
  sex: 'male' | 'female';
  bodyFat?: number;
  neck?: number;
  waist?: number;
  hip?: number;
  /**
   * `bodyFat` — уже РЕШЁННОЕ значение (пользователь ввёл руками/пресет), а не профильный
   * дефолт: тогда `calcBodyFat` не перебивает его калипером/BIA и плитка совпадает с BMR.
   */
  bodyFatAuthoritative?: boolean;
  steps?: number;
  cardioMin?: number;
  trainingDays?: number;
  trainingHours?: number;
  activityLevel?: 'low' | 'medium' | 'high' | 'very_high'; // бытовая NEAT — very_high для 2×/д
  goal?: 'cut' | 'maintain' | 'bulk' | 'health';
  onAAS?: boolean;
  aasDose?: number; // мг/нед тест-экв
  stress?: number;
  sleepHours?: number;
  sleepQuality?: number; // 1-5
  acwr?: number; // для HPA/StressLoad
  // pro-расширения (опциональные, backward compat)
  climate?: 'temperate' | 'hot' | 'cold';
  sweatRate?: number; // мл/ч 400-800 (Baker 2017)
  sweatSodiumMgPerL?: number; // Na в поте 600-1200 мг/л
  humidity?: number; // % 0-100 для климата
  standingHours?: number; // ч стоя в сутки 0-12
  fidgetLevel?: 1 | 2 | 3; // 1 низкий 2 средний 3 высокий — Levine NEAT
  weightHistory?: WeightPoint[]; // для адаптивного TDEE
  // питание-факт
  alcoholG?: number; // г этанола/сут
  caffeineMg?: number; // мг/сут
  fiberG?: number;
  omega3G?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number; // факт макросы для TEF точного
  // цель-срок
  targetWeight?: number;
  targetBF?: number;
  weeksToGoal?: number;
  // женский цикл
  menstrualPhase?: 'follicular' | 'luteal' | 'none';
  tsh?: number;
  ft4?: number; // щитовидка: TSH + FT4 для BMR-коррекции (Kim 2014)
  creatineUse?: boolean;
  // hematology labs
  hct?: number;
  hgb?: number;
  ferritin?: number;
  gfr?: number;
  waterL?: number;
  ironIntakeMg?: number;
  // тренинг-объем
  weeklyVolumeTons?: number; // тонн/нед для EAT точнее
  // новые skinfold/BIA поля (опционально)
  skinfoldSum3?: number; // сумма 3 складок мм JP
  skinfoldSum4?: number; // сумма 4 складок мм Durnin
  biaResistanceOhm?: number; // сопротивление Ом для Kyle BIA
  glucoseMgDl?: number;
  insulinMuMl?: number; // для HOMA-IR
  deficitKcal?: number;
  weeksInDeficit?: number; // для AT
  // P0-2 MET
  metHoursPerWeek?: number; // честные MET-часы/нед (Ainsworth) — альтернатива palTrainingAdd
  // P0-3 RED-S screening
  measuredRMR?: number; // измеренный RMR для ratio
  leafScore?: number; // 0-16 LEAF-Q-lite
  boneFlag?: boolean; // стресс-перелом в анамнезе
  menstrualFlag?: boolean; // аменорея
  // P1-3 metabolic health extra
  hdlMgDl?: number;
  systolic?: number;
  diastolic?: number;
  ast?: number;
  alt?: number;
  plt?: number; // для FIB-4/APRI
  // P2 caffeine timing
  caffeineHoursSince?: number; // ч с последнего кофе
  // PRO v4 — профессия/беременность/этника/бариатрия/акклиматизация/хроника (опционально, backward compat)
  profession?: ProfessionKind; // честная база PAL вместо dropdown
  trimester?: 1 | 2 | 3; // беременность (IOM 2025)
  lactating?: 'exclusive' | 'mixed' | null;
  ethnicity?: 'european' | 'african' | 'east_asian';
  postBariatric?: boolean; // Knuth 2021 −12%
  untreatedHypothyroid?: boolean; // Endocrine 2024 −12%
  acclimated?: boolean; // Periard 10-14д: пот +15%, Na −40%
  alcoholDaysPerWeek?: number; // хроника 0-7 для FLI/EA-связки
  proteinSource?: keyof typeof DIAAS_TABLE | string; // DIAAS-источник белка
}

export const calcTrendFromHistory = calcTrendBase;
export function calcAdaptiveAdjustment(
  trendKgPerWeek: number,
  goal: 'cut' | 'maintain' | 'bulk' | 'health' | undefined,
  baseTdee: number,
): { adjustment: number; expected: number; trend: number; suggest: string } {
  return calcAdaptiveBase(trendKgPerWeek, goal as any, baseTdee);
}

function computeBMR(input: MetabolicInput) {
  return computeBMRBase({ ...input, isEnhanced: Boolean(input.onAAS) } as any);
}

/**
 * Единая щитовидная + базовая поправка BMR для calcSteps и calcKBJU:
 * предотвращает двойной штраф (-12% untreatedHypothyroid в computeBMRBase * lab thyroidMult).
 */
/** Единая поправка BMR по щитовидке (Kim 2014): FT4 ±2.2%/пмоль, TSH>4.5 → ×0.95 при норм. FT4. */
function thyroidLab(ft4?: number, tsh?: number): { mult: number; known: boolean; note: string } {
  const hasFt4 = typeof ft4 === 'number' && Number.isFinite(ft4) && ft4 > 0;
  const hasTsh = typeof tsh === 'number' && Number.isFinite(tsh) && tsh > 0;
  if (!hasFt4 && !hasTsh) {
    return { mult: 1, known: false, note: 'Щитовидка не задана (FT4/TSH) — поправка к BMR не применяется' };
  }
  if (hasFt4) {
    const mult = clamp(1 + (ft4! - 17) * 0.022, 0.88, 1.18);
    if (hasTsh && tsh! > 4.5 && ft4! >= 12 && ft4! <= 22) {
      return {
        mult: clamp(Math.min(mult, 0.95), 0.88, 1.18),
        known: true,
        note: `TSH ${tsh} >4.5 при FT4 ${ft4} (норма) → BMR ×0.95 (субклин. гипо, Kim 2014)`,
      };
    }
    return { mult, known: true, note: `FT4 ${ft4} → BMR ×${mult.toFixed(2)} (Kim 2014 2.2%/pmol)` };
  }
  if (tsh! > 4.5) return { mult: 0.95, known: true, note: `TSH ${tsh} (>4.5) → BMR ×0.95 субклин. гипо` };
  return { mult: 1, known: true, note: 'TSH в норме (0.4–4.0); FT4 не введён' };
}

function computeEffectiveBmr(input: MetabolicInput) {
  const lab = thyroidLab(input.ft4, input.tsh);
  const labThyroidMult = lab.mult;
  const bmrBase = computeBMR(input);
  // computeBMRBase уже умножил на 0.88 при untreatedHypothyroid; не дублируем снижение повторно.
  const effectiveLabMult =
    (input as any).untreatedHypothyroid && labThyroidMult < 1 ? Math.min(1, labThyroidMult / 0.88) : labThyroidMult;
  const bmr = Math.round(bmrBase.bmr * effectiveLabMult);
  // method остаётся чистым enum (bmrMethodLabel знает только 8 методов); поправка — в thyroidMult.
  const method = bmrBase.method;
  return {
    bmr,
    lean: bmrBase.lean,
    method,
    allMethods: bmrBase.allMethods,
    thyroidMult: labThyroidMult,
    effectiveLabMult,
  };
}
/**
 * AAS-мультипликатор — EXPERIMENTAL, не peer-reviewed!
 * Bhasin 1996: 600мг T → +2кг воды (~3% body water), не +12% TDEE. RMR растет через +FFM (Cunningham), не ×1.08.
 * Помечен для UI дисклеймера. Предпочтительно считать TDEE через реальный FFM (Katch/Cunningham с true LBM).
 */
export const AAS_EXPERIMENTAL_NOTE =
  '⚠️ AAS-модель экспериментальна — не peer-reviewed. TDEE на курсе точнее через +FFM (Cunningham), не ×%.';
function aasMult(input: MetabolicInput, maxBoost: number) {
  if (!input.onAAS) return 1;
  const dose = Number.isFinite(input.aasDose) ? clamp(input.aasDose as number, 0, 3000) : 500;
  // Непрерывно: 0 мг → 0.4, 500 мг → 0.78, 800+ мг → 1.0 максимума (выдумано, для UI-диапазона EXP).
  const frac = Math.min(1, 0.4 + 0.6 * (dose / 800));
  return 1 + maxBoost * frac;
}
// ——— PAL дедуп — единая точка PRO (профессия + MET + шаги) ———
export function getEffectivePal(input: MetabolicInput): {
  palEff: number;
  palBase: number;
  trainAdd: number;
  cardioAdd: number;
} {
  // PRO: профессия — честная база (FAO sedentary 1.40 / standing 1.55 / physical 1.75).
  // `'auto'` = «профессию не знаю» → база берётся из бытовой активности (иначе это поле
  // было мёртвым: профессия по умолчанию стояла 'sedentary' и всегда перекрывала выбор).
  const profName = (input as any).profession as string | undefined;
  const profBase = profName && profName !== 'auto' ? PROFESSION_PAL[profName as ProfessionKind] : undefined;
  const palKey = ((input.activityLevel as string) ?? 'medium') as 'low' | 'medium' | 'high' | 'very_high';
  const palBase = profBase ?? ({ low: 1.4, medium: 1.55, high: 1.75, very_high: 1.95 } as const)[palKey] ?? 1.55;
  let trainAdd: number;
  if (typeof input.metHoursPerWeek === 'number' && input.metHoursPerWeek > 0) {
    trainAdd = palFromMetHours(input.metHoursPerWeek);
  } else if (input.weeklyVolumeTons && input.weeklyVolumeTons > 2) {
    trainAdd = clamp(input.weeklyVolumeTons * 0.018, 0.02, 0.24);
  } else {
    trainAdd = palTrainingAdd(input.trainingDays);
  }
  const cardioAdd = palCardioAdd(input.cardioMin);
  // PRO: шаги добавляют честно (7500 +0.02 / 10000 +0.04 / 15000 +0.06), fidget ±
  const stepsAdd =
    (input.steps ?? 0) >= 15000 ? 0.06 : (input.steps ?? 0) >= 10000 ? 0.04 : (input.steps ?? 0) >= 7500 ? 0.02 : 0;
  const fidgetAdd = (input as any).fidgetLevel === 3 ? 0.02 : (input as any).fidgetLevel === 1 ? -0.015 : 0;
  let palEff = clamp(palBase + trainAdd + cardioAdd + stepsAdd + fidgetAdd, 1.25, 2.4);
  if (input.standingHours && input.standingHours > 4)
    palEff = clamp(palEff + (input.standingHours - 4) * 0.008, 1.25, 2.4);
  return { palEff, palBase, trainAdd, cardioAdd };
}
/** PRO-обёртка: computePalFromActivity как единый источник (дедуп computePalSimple/computePalFull).
 * Паритет с getEffectivePal: тоннаж/кардио учитываются той же шкалой (MET-калибровка 2026). */
export function calcPALPro(input: MetabolicInput): number {
  const trainAdd =
    typeof input.metHoursPerWeek === 'number' && input.metHoursPerWeek > 0
      ? palFromMetHours(input.metHoursPerWeek)
      : input.weeklyVolumeTons && input.weeklyVolumeTons > 2
        ? clamp(input.weeklyVolumeTons * 0.018, 0.02, 0.24)
        : palTrainingAdd(input.trainingDays);
  // computePalFromActivity не знает тонны/кардио — добавляем train/cardio той же шкалой, что getEffectivePal
  const profKnown = (input as any).profession && (input as any).profession !== 'auto';
  const base = computePalFromActivity({
    profession: profKnown ? (input as any).profession : undefined,
    basePal: profKnown
      ? undefined
      : (({ low: 1.4, medium: 1.55, high: 1.75, very_high: 1.95 } as const)[
          ((input.activityLevel as string) ?? 'medium') as 'low' | 'medium' | 'high' | 'very_high'
        ] ?? 1.55),
    metHoursPerWeek:
      typeof input.metHoursPerWeek === 'number' && input.metHoursPerWeek > 0 ? input.metHoursPerWeek : undefined,
    standingHours: input.standingHours,
    fidgetLevel: input.fidgetLevel,
    dailySteps: input.steps,
  });
  const extra =
    (typeof input.metHoursPerWeek === 'number' && input.metHoursPerWeek > 0 ? 0 : trainAdd) +
    palCardioAdd(input.cardioMin);
  return clamp(Math.round((base + extra) * 100) / 100, 1.25, 2.4);
}

// ——— Вода ——— (EFSA 2010 + IOM 2004 + Baker 2017)
// IOM: 35мл/кг мужчины ≤60 лет, 33мл/кг женщины ≤60 лет, 30мл/кг >60 лет — более точно чем lean*40/fat*20 (экспериментальная модель)
// Baker 2017: Na/Cl/K/Mg полный панель
export function calcWater(input: MetabolicInput) {
  const weightSafe = Number.isFinite(input.weight) && input.weight > 0 ? input.weight : 0;
  const heightSafe = Number.isFinite(input.height) && input.height > 0 ? input.height : 175;
  const ageSafe = Number.isFinite(input.age) && input.age > 0 ? input.age : 30;
  const sexSafe: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const bfSafe =
    typeof input.bodyFat === 'number' && Number.isFinite(input.bodyFat) && input.bodyFat > 3 && input.bodyFat < 70
      ? input.bodyFat
      : undefined;
  const { lean } = computeBMR({
    ...input,
    weight: weightSafe > 0 ? weightSafe : 70,
    height: heightSafe,
    age: ageSafe,
    sex: sexSafe,
    bodyFat: bfSafe,
  } as MetabolicInput);
  const num = (v: unknown, lo: number, hi: number, def: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def;
  const fatMass = Math.max(0, weightSafe - lean);
  const hasBF = bfSafe !== undefined;
  // IOM возраст/пол-корректированная база, lean*40/fat*20 — экспериментальная альтернатива (покажем оба)
  const iomPerKg = sexSafe === 'female' ? (ageSafe > 60 ? 30 : 33) : ageSafe > 60 ? 30 : 35;
  const baseIOM = Math.round(weightSafe * iomPerKg);
  const baseLeanModel = hasBF && weightSafe > 0 ? Math.round(lean * 40 + fatMass * 20) : baseIOM;
  // По умолчанию — IOM (доказательно), lean-модель — справка (Pro)
  const base = baseIOM;
  // IOM вода: беременность +300мл (только женщины, триместр 1–3), лактация +700мл (эксклюзив) / +400мл (смешанная)
  const trimester = (input as any).trimester;
  const validTrimester = trimester === 1 || trimester === 2 || trimester === 3;
  const pregWaterAdd =
    sexSafe === 'female'
      ? input.lactating === 'exclusive'
        ? 700
        : input.lactating === 'mixed'
          ? 400
          : validTrimester
            ? 300
            : 0
      : 0;
  // Аудит 2026-11: trainingHours/cardioMin — это НЕДЕЛЬНЫЙ объём (UI передаёт
  // trainingDays×1.15 и мин/нед). Раньше недельный пот прибавлялся к СУТОЧНОЙ
  // норме воды — при 4 тренировках по часу норма раздувалась на ~2.3 л
  // (83 кг: ~6.0 л вместо ~3.4 л). Теперь недельный пот делится на 7 дней,
  // а электролиты считаются на ОДНУ тренировку (как и подписано в UI).
  const trainingDaysRaw =
    typeof input.trainingDays === 'number' && Number.isFinite(input.trainingDays)
      ? clamp(input.trainingDays, 0, 14)
      : null;
  const trainingDaysSafe = trainingDaysRaw ?? 3;
  const rawWeeklyTrainHours =
    typeof input.trainingHours === 'number' && Number.isFinite(input.trainingHours)
      ? input.trainingHours
      : trainingDaysSafe * 1.1;
  const weeklyTrainHours = clamp(rawWeeklyTrainHours, 0, 14);
  const weeklyCardioMin =
    typeof input.cardioMin === 'number' && Number.isFinite(input.cardioMin) ? Math.max(0, input.cardioMin) : 0;
  const sweat = num(input.sweatRate, 200, 2000, 600);
  const humidity = num(input.humidity, 0, 100, 0);
  const standingHours = num(input.standingHours, 0, 16, 0);
  const sweatNaPerL = num(input.sweatSodiumMgPerL, 200, 2000, 900);
  const weeklySweatMl = weeklyTrainHours * sweat * 0.85 + weeklyCardioMin * 7;
  const training = Math.round(weeklySweatMl / 7);
  // климат: Sawka WBGT нелинейно — упрощено +600 жара +8*(hum-60), холод −150
  let climateAdd = 0;
  if (input.climate === 'hot') {
    climateAdd = 600 + (humidity > 60 ? Math.round((humidity - 60) * 8) : 0);
  } else if (input.climate === 'cold') climateAdd = -150;
  // стоячие часы: +80мл/ч (NEAT вода, скромная оценка)
  const standingAdd = Math.round(standingHours * 80);
  // креатин: Powers 2003 — задержка 0.5-1л только 1ю неделю, не постоянно. Даем только если явно указано loading
  const creatineAdd = input.creatineUse ? 300 : 0;
  const creatineNote = input.creatineUse ? ' (1я нед загрузки)' : '';
  const nat = Math.round(base + training + climateAdd + standingAdd + creatineAdd + pregWaterAdd);
  const boost = aasMult(input, 0.12) - 1; // experimental
  const aas = Math.round(nat * (1 + boost));
  const perHour = Math.round(nat / 16);
  const perHourAAS = Math.round(aas / 16);
  // Электролиты по Baker 2017: Na 900мг/л средн., Cl 1.5×Na, K 180мг/л, Mg 12мг/л
  // — на ОДНУ тренировку (не на неделю): sessionHours = недельные часы / число тренировок
  // Если задан только недельный trainingHours без trainingDays — считаем одной сессией;
  // если trainingDays нет вовсе (или NaN/Infinity) — распределяем на 3 дня по умолчанию.
  const sessionDays =
    trainingDaysRaw ??
    (typeof input.trainingHours === 'number' && Number.isFinite(input.trainingHours) ? 1 : trainingDaysSafe);
  const sessionHours = sessionDays > 0 ? weeklyTrainHours / Math.max(1, sessionDays) : weeklyTrainHours;
  // кардио тоже потеет: его минуты/нед → часы/день → мл пота за день кардио
  const sessionSweatMl = sessionHours * sweat + (weeklyCardioMin / 7 / 60) * sweat;
  const electrolytes = calcSweatElectrolytes(sessionSweatMl, sweatNaPerL);
  const sweatNaG = Math.round(electrolytes.sodiumMg / 100) / 10;
  const sweatClG = Math.round(electrolytes.chlorideMg / 100) / 10;
  const sweatKG = Math.round((electrolytes.potassiumMg / 1000) * 10) / 10;
  const sweatMgMg = electrolytes.magnesiumMg;
  return {
    nat,
    aas,
    delta: aas - nat,
    perHour,
    perHourAAS,
    sweatNaG,
    sweatClG,
    sweatKG,
    sweatMgMg,
    electrolytes, // полный панель Baker
    baseIOM,
    baseLeanModel,
    iomPerKg,
    note: input.onAAS
      ? `ААС EXP: +${Math.round(boost * 100)}% (Na/H2O) ${AAS_EXPERIMENTAL_NOTE}. Na ~${sweatNaG}г/тр, K ${sweatKG}г`
      : `IOM ${iomPerKg}мл/кг → ${baseIOM}мл + пот ${sweat}мл/ч. Lean-модель ${baseLeanModel}мл (эксп.). Жара ${climateAdd}мл${standingAdd ? `, стоя +${standingAdd}` : ''}${creatineAdd ? `, креатин +${creatineAdd}${creatineNote}` : ''}${pregWaterAdd ? `, беременность/лактация +${pregWaterAdd} (IOM)` : ''}`,
    breakdown: {
      base: Math.round(base),
      training: Math.round(training),
      climate: climateAdd,
      standing: standingAdd,
      creatine: creatineAdd,
      pregnancy: pregWaterAdd,
      lean: Math.round(lean),
      fatMass: Math.round(fatMass),
      sweatNaG,
      sweatClG,
      sweatKG,
      sweatMgMg,
      baseIOM,
      baseLeanModel,
      weeklySweatMl: Math.round(weeklySweatMl),
      sessionSweatMl: Math.round(sessionSweatMl),
    },
  };
}

// ——— Честная оговорка к TDEE по формуле (E1.1 / A10) ———
// Pontzer & Trexler 2026 (Curr Biol, PMID 41653928): подогнанный к реальности расход может
// отличаться от формульного сильнее всего у очень активных; Pontzer — наименьшая адаптация
// (~100% от формулы), Trexler — заметная адаптация + замедление восстановления.
//
// ГЛАВНОЕ: из этого НЕЛЬЗЯ делать «формула +30%». Это враньё в обе стороны — завысит цель
// на треть у тех, кому повезло с адаптацией. Правильно: показывать формулу как оценку и
// сверять её с трендом веса (adaptive v3). Когда adaptive v3 доступен, он УЖЕ содержит
// фактический расход — надбавка не применяется, иначе это двойной счёт.
export const PONTZER_FORMULA_NOTE =
  'формула BEE×PAL — оценка: реальный расход может быть выше на ~30% (Pontzer & Trexler 2026)';
export const TDEE_ALREADY_ADAPTED_NOTE =
  'TDEE уже адаптирован по тренду веса (adaptive v3) — надбавку Pontzer не применяем, иначе двойной счёт';

/** E1.3 — TyG и HOMA-IR ОБА называют себя маркерами инсулинорезистентности, но делят один
 *  вход — глюкозу натощак:
 *    TyG     = ln(TG × глюкоза / 2)      → нужны ТГ + глюкоза
 *    HOMA-IR = (глюкоза/18.018 × инсулин) / 22.5 → нужны глюкоза + инсулин
 *  Одна высокая глюкоза натощак поднимает ОБА показателя, поэтому два «⚠» рядом — это не
 *  два независимых подтверждения, а один и тот же сигнал, посчитанный дважды. Плюс HOMA-IR
 *  без анализа на инсулин не считается вовсе (возвращает null) — то есть у большинства
 *  людей из лаборатории его просто нет. */
export const IR_MARKERS_SHARED_INPUT_NOTE =
  'TyG и HOMA-IR делят вход «глюкоза натощак» — это один сигнал, посчитанный дважды, а не два независимых подтверждения. HOMA-IR требует анализа на инсулин (без него показателя нет)';

// ——— Шаги ——— (MET-модель + персональный TEF + PRO NEAT — Levine 2002)
export function calcSteps(input: MetabolicInput) {
  const { bmr } = computeEffectiveBmr(input);
  const { palEff, palBase, trainAdd, cardioAdd } = getEffectivePal(input);
  const pregAdd = pregnancyAdd(input);
  const tdeeNat = Math.round(bmr * palEff) + pregAdd;
  const mult = aasMult(input, 0.08);
  const tdeeAAS = Math.round(tdeeNat * mult);
  const cutDelta = Math.round(-Math.min(750, Math.max(400, tdeeNat * 0.18)));
  const bulkDelta = Math.round(Math.min(450, Math.max(250, tdeeNat * 0.1)));
  const goalDelta = input.goal === 'cut' ? cutDelta : input.goal === 'bulk' ? bulkDelta : 0;
  const targetNat = tdeeNat + goalDelta;
  const targetAAS = tdeeAAS + goalDelta;
  // MET шаги: ~0.04 ккал/шаг при 70 кг и длине шага 0.73 м (без двойного умножения на рост)
  const strideM = input.height > 0 ? 0.415 * (input.height / 100) : 0.73;
  const kcalPerStep = 0.04 * (input.weight / 70) * (strideM / 0.73);
  const kcalPerStepClamped = clamp(kcalPerStep, 0.025, 0.07);
  const sedentKcal = Math.round(bmr * 1.2);
  // Сушка требует большего NEAT (компенсация метаболической адаптации); набор — без лишних шагов сверх поддержания.
  const baseStepsKcal = Math.max(80, tdeeNat - sedentKcal);
  const neatGoalKcal =
    input.goal === 'cut'
      ? baseStepsKcal + Math.round(Math.min(180, Math.abs(cutDelta) * 0.2))
      : input.goal === 'bulk'
        ? Math.round(baseStepsKcal * 0.9)
        : baseStepsKcal;
  const stepsNat = Math.round(clamp(neatGoalKcal / kcalPerStepClamped, 3000, 22000));
  const stepsAAS = Math.round(clamp(stepsNat * (input.onAAS ? 0.92 : 1), 3000, 22000));
  // TEF персональный если есть макросы (ноль — валидное значение), иначе 10% fallback
  let tefNat: number, tefAAS: number;
  const macrosKnown =
    typeof input.proteinG === 'number' &&
    Number.isFinite(input.proteinG) &&
    typeof input.carbsG === 'number' &&
    Number.isFinite(input.carbsG) &&
    typeof input.fatG === 'number' &&
    Number.isFinite(input.fatG);
  if (macrosKnown) {
    tefNat = calcTEF(input.proteinG as number, input.carbsG as number, input.fatG as number, input.alcoholG);
    tefAAS = Math.round(tefNat * mult);
  } else {
    tefNat = Math.round(tdeeNat * 0.1);
    tefAAS = Math.round(tdeeAAS * 0.1);
  }
  const neatBase = Math.round(bmr * (palBase - 1));
  const neat =
    neatBase +
    Math.round((input.standingHours ?? 0) * 18) +
    (input.fidgetLevel === 3 ? 90 : input.fidgetLevel === 1 ? -40 : 0);
  const eat = Math.round(bmr * (trainAdd + cardioAdd));
  let adaptive: { trend: number; r2: number; adjustment: number; tdee: number; suggest: string } | null = null;
  if (input.weightHistory && input.weightHistory.length >= 3) {
    const trend = calcTrendFromHistory(input.weightHistory);
    const conf = calcTrendWithConfidence(input.weightHistory);
    const { adjustment, suggest } = calcAdaptiveAdjustment(trend, input.goal, tdeeNat);
    adaptive = { trend: Math.round(trend * 100) / 100, r2: conf.r2, adjustment, tdee: tdeeNat + adjustment, suggest };
  }
  // DLW validation band ±12% (Westerterp DLW 1999)
  const dlwBand = { low: Math.round(tdeeNat * 0.88), high: Math.round(tdeeNat * 1.12) };
  return {
    tdeeNat,
    tdeeAAS,
    targetNat,
    targetAAS,
    stepsNat: Math.min(22000, stepsNat),
    stepsAAS: Math.min(22000, stepsAAS),
    delta: stepsAAS - stepsNat,
    pal: Math.round(palEff * 100) / 100,
    kcalPerStep: Math.round(kcalPerStepClamped * 1000) / 1000,
    sedentKcal,
    tefNat,
    tefAAS,
    neat,
    eat,
    bmr: Math.round(bmr),
    adaptive,
    dlwBand,
    note: input.onAAS
      ? `ААС EXP +${Math.round((mult - 1) * 100)}% ${AAS_EXPERIMENTAL_NOTE} → шагов −8%`
      : `Натурал: PAL ${palEff.toFixed(2)} (бытовая ${palBase}+train ${trainAdd.toFixed(2)}+cardio ${cardioAdd.toFixed(2)}${input.weeklyVolumeTons ? ` tons ${input.weeklyVolumeTons}` : ''}· DLW ±12% ${dlwBand.low}-${dlwBand.high}) · NEAT Levine 2002 · ${PONTZER_FORMULA_NOTE}`,
  };
}

// ——— КБЖУ ——— (Helms/ISSN + персональный TEF + train/rest periodization + thyroid)
/**
 * Потолок углеводов (5 г/кг нат / 6 ААС) не должен молча съедать цель по калориям.
 *
 * Было: `c = clamp(c, 90, weight*5)` и всё — при TDEE 3659 ккал угли упирались в 415 г,
 * и «сушка 3000», «поддержание 3659» и «масса 4025» выдавали почти одинаковые ~3000 ккал.
 * Теперь недобор закрывается жиром до потолка (1.5 г/кг), а остаток честно возвращается
 * как `gapKcal` + подпись: цель недостижима на этих макросах, и почему.
 */
export function balanceCarbsAndFat(p: {
  targetKcal: number;
  protG: number;
  carbG: number;
  fatG: number;
  carbFloorG: number;
  carbCeilG: number;
  fatMinG: number;
  fatCeilG: number;
}): { carbG: number; fatG: number; kcal: number; gapKcal: number; note: string | null } {
  const protKcal = p.protG * 4;
  const fatMinG = Math.max(1, Math.round(p.fatMinG));
  const fatCeilG = Math.max(fatMinG, Math.round(p.fatCeilG));
  let carbG = clamp(Math.round(p.carbG), p.carbFloorG, p.carbCeilG);
  let fatG = clamp(Math.round(p.fatG), fatMinG, fatCeilG);
  let kcal = protKcal + carbG * 4 + fatG * 9;
  const gap0 = p.targetKcal - kcal;
  if (Math.abs(gap0) >= 9) {
    fatG = clamp(fatG + Math.trunc(gap0 / 9), fatMinG, fatCeilG);
    kcal = protKcal + carbG * 4 + fatG * 9;
  }
  const gapKcal = p.targetKcal - kcal;
  let note: string | null = null;
  if (Math.abs(gapKcal) > 60) {
    const carbCapped = carbG >= p.carbCeilG;
    const where = carbCapped
      ? `угли на потолке ${p.carbCeilG} г, жир на потолке ${fatCeilG} г`
      : `угли ${carbG} г, жир ${fatG} г`;
    note =
      gapKcal > 0
        ? `Цель ${p.targetKcal} ккал недостижима на этих макросах: план ${kcal} ккал (−${gapKcal}), ${where}. Подними PAL/кардио или возьми меньшую цель.`
        : `Макросы дают ${kcal} ккал — на ${-gapKcal} больше цели ${p.targetKcal} (${where}).`;
  }
  return { carbG, fatG, kcal, gapKcal, note };
}

// TEF информативный: PAL уже включает ~10% TEF (FAO) — не суммируем повторно к TDEE, показываем для breakdown
export function calcKBJU(input: MetabolicInput) {
  const { bmr, lean, method, allMethods, thyroidMult } = computeEffectiveBmr(input);
  const { palEff, palBase, trainAdd, cardioAdd } = getEffectivePal(input);
  let tdeeNat = Math.round(bmr * palEff);
  const tdeeMaintBase = tdeeNat;
  const mult = aasMult(input, 0.1);
  let tdeeAAS = Math.round(tdeeNat * mult);
  // лютеиновая фаза +150-300ккал (Benton 2021)
  const lutealAdd = input.menstrualPhase === 'luteal' ? clamp(Math.round(input.weight * 3.2), 150, 320) : 0;
  tdeeNat += lutealAdd;
  tdeeAAS += lutealAdd;
  // беременность/лактация IOM 2025: +340 Q2 / +452 Q3 / +500 лактация
  const pregAddKB = pregnancyAdd(input);
  tdeeNat += pregAddKB;
  tdeeAAS += pregAddKB;
  const cutDelta = Math.round(-Math.min(750, Math.max(400, tdeeNat * 0.18)));
  const bulkDelta = Math.round(Math.min(450, Math.max(250, tdeeNat * 0.1)));
  const goalDelta = input.goal === 'cut' ? cutDelta : input.goal === 'bulk' ? bulkDelta : 0;
  tdeeNat += goalDelta;
  tdeeAAS += goalDelta;
  // Белок: по LBM + активность, ISSN 2017
  const bf = input.bodyFat ?? (input.sex === 'male' ? 15 : 22);
  const lbmForProt = lean;
  let protNat: number;
  if (input.goal === 'cut') {
    const leanFactor = bf < 12 ? 2.8 : bf < 18 ? 2.6 : 2.4;
    const actFactor = (input.trainingDays ?? 3) >= 5 ? 0.15 : 0;
    protNat = leanFactor + actFactor;
  } else if (input.goal === 'bulk') {
    protNat = 2.0 + ((input.trainingDays ?? 3) >= 5 ? 0.1 : 0);
  } else if (input.goal === 'health') {
    protNat = 1.8;
  } else {
    protNat = 2.1;
  }
  // коррекция по возрасту >45л +0.15г (саркопения — Morton/ISSN)
  if ((input.age ?? 30) > 45) protNat += 0.15;
  // DIAAS PRO (FAO 2013): низкокачественный белок требует надбавки; mixed 0.95 → ×1.0 (дефолт неизменен),
  // whey/мясо ≥1.0 → без снижения (не урезаем животный), горох 0.58 → ×1.3 кап
  const diaasSrc = (DIAAS_TABLE as any)[(input as any).proteinSource] ?? (DIAAS_TABLE as any).mixed;
  const diaasMult = clamp(0.95 / diaasSrc.diaas, 1, 1.3);
  protNat = Math.round(protNat * diaasMult * 10) / 10;
  // AAS: антикатаболик — Helms 2014/ISSN Позволяет *не* повышать белок, но на практике +0.3г/кг для безопасности MPS при дефиците
  // Ранее +0.4-1.2 было завышено (Bhasin: AAS улучшает N-баланс). Снижено до +0.2-0.5 и помечено EXP
  const aasProtAdd = input.onAAS ? 0.2 + clamp((input.aasDose ?? 500) / 1500, 0, 0.3) : 0;
  const protAAS = +(protNat + aasProtAdd).toFixed(1);
  // белок считаем по весу, но кап по LBM 3.1г/кг LBM (Morton 2018 cap 3.1 lean-cut, ISSN)
  const pNatRaw = Math.round(input.weight * protNat);
  const pNat = Math.min(pNatRaw, Math.round(lbmForProt * 3.1));
  const pAASRaw = Math.round(input.weight * protAAS);
  const pAAS = Math.min(pAASRaw, Math.round(lbmForProt * 3.4));
  // Жиры: с учетом пола и здоровья
  const isFemale = input.sex === 'female';
  const fMinNat = input.goal === 'cut' ? (isFemale ? 0.85 : 0.8) : isFemale ? 0.95 : 0.9;
  const fNatPlanned = Math.round(Math.max(isFemale ? 45 : 50, input.weight * fMinNat));
  const fAASPlanned = Math.round(Math.max(isFemale ? 50 : 55, input.weight * (isFemale ? 1.0 : 1.0)));
  // Углеводы — остаток
  const kcalProtNat = pNat * 4,
    kcalFatNat = fNatPlanned * 9;
  const cNatRaw = Math.max(80, Math.round((tdeeNat - kcalProtNat - kcalFatNat) / 4));
  const kcalProtAAS = pAAS * 4,
    kcalFatAAS = fAASPlanned * 9;
  const cAASRaw = Math.max(100, Math.round((tdeeAAS - kcalProtAAS - kcalFatAAS) / 4));
  // Потолок У — санитарный предел, а не способ урезать цель: 7г/кг нат, 8 AAS,
  // 8/9 если high-volume (>20ч/нед). Раньше было 5/6 — цель на 44 ккал/кг была
  // физически недостижима, и «сушка»/«масса» выдавали почти одинаковые ккал.
  const isHighVol = (input.trainingDays ?? 0) >= 6 && (input.cardioMin ?? 0) > 120;
  const carbCeilNat = Math.round(input.weight * (isHighVol ? 8 : 7));
  const carbCeilAAS = Math.round(input.weight * (isHighVol ? 9 : 8));
  const carbFloor = 90;
  // Потолок углей не съедает цель: недобор уходит в жир (до 1.5 г/кг), остаток — в подпись.
  const fatCeilNat = Math.round(input.weight * 1.5);
  const fatMinBalNat = Math.round(input.weight * 0.7);
  const fatMinBalAAS = Math.round(input.weight * 0.8);
  const balNat = balanceCarbsAndFat({
    targetKcal: tdeeNat,
    protG: pNat,
    carbG: cNatRaw,
    fatG: fNatPlanned,
    carbFloorG: carbFloor,
    carbCeilG: carbCeilNat,
    fatMinG: fatMinBalNat,
    fatCeilG: fatCeilNat,
  });
  const balAAS = balanceCarbsAndFat({
    targetKcal: tdeeAAS,
    protG: pAAS,
    carbG: cAASRaw,
    fatG: fAASPlanned,
    carbFloorG: 110,
    carbCeilG: carbCeilAAS,
    fatMinG: fatMinBalAAS,
    fatCeilG: fatCeilNat,
  });
  const cNat = balNat.carbG,
    fNat = balNat.fatG;
  const cAAS = balAAS.carbG,
    fAAS = balAAS.fatG;
  const kcalNatFinal = balNat.kcal;
  const kcalAASFinal = balAAS.kcal;
  // TEF персональный
  const tefNat = calcTEF(pNat, cNat, fNat, input.alcoholG);
  const tefAAS = calcTEF(pAAS, cAAS, fAAS, input.alcoholG);
  const neat =
    Math.round(bmr * (palBase - 1)) +
    Math.round((input.standingHours ?? 0) * 18) +
    (input.fidgetLevel === 3 ? 90 : input.fidgetLevel === 1 ? -40 : 0);
  const eat = Math.round(bmr * (trainAdd + cardioAdd));
  // клетчатка 14г/1000ккал
  const fiberNat = Math.round((kcalNatFinal / 1000) * 14);
  const fiberAAS = Math.round((kcalAASFinal / 1000) * 14);
  // train/rest periodization (макросы строго сходятся к суточной калорийности дня; в тренировочный день углеводов больше)
  const periCarbG = Math.round(cNat * 0.55);
  const trainKcal = Math.round(kcalNatFinal * 1.06);
  const restKcal = Math.round(kcalNatFinal * 0.92);
  const trainFat = Math.max(45, fNat - 8);
  const restFat = fNat + 5;
  const trainC = Math.max(60, Math.round((trainKcal - pNat * 4 - trainFat * 9) / 4));
  const restC = Math.max(50, Math.round((restKcal - pNat * 4 - restFat * 9) / 4));
  const carbTiming =
    input.trainingDays && input.trainingDays >= 4
      ? `${periCarbG}г вокруг тренировки (~55%) · Train ${trainC}г / Rest ${restC}г · Утро 25% · Вечер 20%`
      : `50% вокруг тренировки, 30% утро, 20% вечер — Train ${trainC}г / Rest ${restC}г`;
  let adaptive: { trend: number; r2: number; adjustment: number; tdee: number; suggest: string } | null = null;
  if (input.weightHistory && input.weightHistory.length >= 3) {
    const trend = calcTrendFromHistory(input.weightHistory);
    const conf = calcTrendWithConfidence(input.weightHistory);
    const { adjustment, suggest } = calcAdaptiveAdjustment(trend, input.goal, tdeeMaintBase);
    adaptive = {
      trend: Math.round(trend * 100) / 100,
      r2: conf.r2,
      adjustment,
      tdee: tdeeMaintBase + adjustment,
      suggest,
    };
  }
  const periodization = {
    trainDay: { kcal: trainKcal, p: pNat, f: trainFat, c: trainC },
    restDay: { kcal: restKcal, p: pNat, f: restFat, c: restC },
  };
  const thyroidNote =
    thyroidMult !== 1
      ? ` · щитовидка ×${thyroidMult.toFixed(2)}${input.ft4 ? ` FT4 ${input.ft4}` : ` TSH ${input.tsh}`}`
      : '';
  return {
    nat: {
      kcal: kcalNatFinal,
      p: pNat,
      f: fNat,
      c: cNat,
      protPerKg: protNat,
      tdee: tdeeNat,
      bmr,
      lean: Math.round(lean),
      method,
      pal: Math.round(palEff * 100) / 100,
    },
    aas: {
      kcal: kcalAASFinal,
      p: pAAS,
      f: fAAS,
      c: cAAS,
      protPerKg: protAAS,
      tdee: tdeeAAS,
      bmr,
      lean: Math.round(lean),
      method,
      pal: Math.round(palEff * 100) / 100,
    },
    delta: { kcal: Math.round(kcalAASFinal - kcalNatFinal), p: pAAS - pNat, c: cAAS - cNat },
    carbTiming,
    fiber: { nat: fiberNat, aas: fiberAAS },
    tefNat,
    tefAAS,
    neat,
    eat,
    bmr: Math.round(bmr),
    adaptive,
    periodization,
    lutealAdd,
    thyroidMult,
    // Цель vs фактические макросы: угли/жир упираются в потолки — подпись обязательна,
    // иначе «сушка» и «масса» показывают почти одинаковые ккал и это выглядит нормой.
    macroGap: {
      nat: { gapKcal: balNat.gapKcal, note: balNat.note, targetKcal: tdeeNat },
      aas: { gapKcal: balAAS.gapKcal, note: balAAS.note, targetKcal: tdeeAAS },
    },
    bmrSpread: bmrMethodSpread(allMethods),
    note: input.onAAS
      ? `ААС EXP +${Math.round((mult - 1) * 100)}% белок ${protAAS}г/кг (+${aasProtAdd.toFixed(1)} EXP)${AAS_EXPERIMENTAL_NOTE}${lutealAdd ? `, лютеин +${lutealAdd}` : ''}${thyroidNote}${diaasMult > 1 ? ` · DIAAS ×${diaasMult.toFixed(2)} (${diaasSrc.label})` : ''} · TEF ${tefNat}ккал (инфо, в PAL уже)`
      : `Натурал: белок ${protNat}г/кг (LBM ${Math.round(lbmForProt)}кг)${diaasMult > 1 ? ` · DIAAS ×${diaasMult.toFixed(2)} ${diaasSrc.label}` : ''}, TEF ${tefNat}ккал (инфо), PAL ${palEff.toFixed(2)}${lutealAdd ? `, лютеин +${lutealAdd}` : ''}${thyroidNote} · ${PONTZER_FORMULA_NOTE}`,
  };
}

// ——— Жир ——— (Navy Hodgdon + JP3/JP7 + Durnin-Womersley + BIA Kyle + Deurenberg fallback)
export function calcBodyFat(input: MetabolicInput) {
  let navy: number | null = null;
  const hIn = input.height ? toIn(input.height) : null;
  const waistIn = input.waist ? toIn(input.waist) : null;
  const neckIn = input.neck ? toIn(input.neck) : null;
  const hipIn = input.hip ? toIn(input.hip) : null;
  if (hIn && waistIn && neckIn) {
    if (input.sex === 'male' && waistIn > neckIn) {
      navy = 86.01 * log10(waistIn - neckIn) - 70.041 * log10(hIn) + 36.76;
    } else if (input.sex === 'female' && hipIn && waistIn && neckIn) {
      const sum = waistIn + hipIn - neckIn;
      if (sum > 0) navy = 163.205 * log10(sum) - 97.684 * log10(hIn) - 78.387;
    }
    if (navy != null && !isFinite(navy)) navy = null;
    if (navy != null) navy = clamp(navy, 3, 65);
  }
  // JP3 / Durnin / BIA — если есть skinfold/BIA данные, точнее Navy (NaN/Infinity не должны побеждать)
  const finitePos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const ageSafe = finitePos(input.age) ? input.age : 30;
  const weightSafe = finitePos(input.weight) ? input.weight : 0;
  const heightSafe = finitePos(input.height) ? input.height : 0;
  const jpRaw = Number.isFinite(input.skinfoldSum3)
    ? calcJPBodyFat(input.skinfoldSum3 as number, ageSafe, input.sex)
    : null;
  const durninRaw = Number.isFinite(input.skinfoldSum4)
    ? calcDurninBodyFat(input.skinfoldSum4 as number, ageSafe, input.sex)
    : null;
  const biaRaw =
    Number.isFinite(input.biaResistanceOhm) && weightSafe > 0 && heightSafe > 0
      ? calcBIAKyle(weightSafe, heightSafe, ageSafe, input.sex, input.biaResistanceOhm)
      : null;
  const jp = jpRaw != null && Number.isFinite(jpRaw) ? jpRaw : null;
  const durnin = durninRaw != null && Number.isFinite(durninRaw) ? durninRaw : null;
  const bia = biaRaw != null && Number.isFinite(biaRaw) ? biaRaw : null;
  // Army body fat (Hodgdon, AR600-9) — та же формула Navy; не считаем независимым подтверждением
  const army = navy != null ? Math.round(navy * 10) / 10 : null;
  // Deurenberg (BMI+age) — точен для населения, FAIL для атлетов BMI>27 завышает +8% (Deurenberg 1991)
  const bmiFinite = weightSafe > 0 && heightSafe > 0;
  const bmi = bmiFinite ? weightSafe / (heightSafe / 100) ** 2 : NaN;
  const deurenbergRawFinite =
    bmiFinite && Number.isFinite(input.age)
      ? clamp(1.2 * bmi + 0.23 * (input.age || 30) - 10.8 * (input.sex === 'male' ? 1 : 0) - 5.4, 3, 60)
      : NaN;
  const deurenbergFallback = input.sex === 'female' ? 22 : 15;
  const deurenbergRaw = Number.isFinite(deurenbergRawFinite) ? deurenbergRawFinite : deurenbergFallback;
  const deurenberg = Math.round(deurenbergRaw * 10) / 10;
  const deurenbergWarn = Number.isFinite(bmi) && bmi > 27 ? '⚠️ Deurenberg завышает у атлетов BMI>27' : '';
  // Приоритет: JP/Durnin/BIA (если есть) > Navy > ручной bodyFat > Deurenberg > дефолт
  // JP ±3% best field при обученном калипере, Durnin ±4%, BIA ±3.5% Kyle
  const measured = jp ?? durnin ?? bia;
  // Аудит 2026-11: если `bodyFat` — уже решённый ручной/пресет-ввод, калипер его не перебивает:
  // иначе плитка показывала замер (35.5%), а BMR/TDEE считались от введённых 26% — два разных жира.
  const authBf =
    input.bodyFatAuthoritative &&
    typeof input.bodyFat === 'number' &&
    Number.isFinite(input.bodyFat) &&
    input.bodyFat > 3
      ? input.bodyFat
      : null;
  const manualBf =
    typeof input.bodyFat === 'number' && Number.isFinite(input.bodyFat) && input.bodyFat > 3 ? input.bodyFat : null;
  const currRaw = authBf ?? measured ?? navy ?? manualBf ?? deurenbergRaw ?? deurenbergFallback;
  const curr = clamp(Math.round(currRaw * 10) / 10, 3, 65);
  const ffm = weightSafe * (1 - curr / 100);
  const hM = (heightSafe || 180) / 100;
  const ffmi = ffm / (hM * hM);
  const ffmiNorm = ffmi + 6.1 * (1.8 - hM);
  const aasAdd = input.onAAS ? clamp(0.6 + (input.aasDose ?? 500) / 1500, 0.6, 1.8) : 0; // снижено: 2.2→1.8, glycogen/water реально +0.3-1.0 FFMI
  const ffmiAdj = ffmi + aasAdd;
  const ffmiNormAdj = ffmiNorm + aasAdd;
  const natLimit = 26.2; // Helms 2023 обновленный лимит natty (Kouri 25 устарел)
  const crossCheckParts: string[] = [];
  if (jp != null) crossCheckParts.push(`JP3 ${jp.toFixed(1)}%`);
  if (durnin != null) crossCheckParts.push(`Durnin ${durnin.toFixed(1)}%`);
  if (bia != null) crossCheckParts.push(`BIA ${bia.toFixed(1)}%`);
  if (navy != null) crossCheckParts.push(`Navy ${navy.toFixed(1)}%`);
  crossCheckParts.push(`Deur ${deurenberg.toFixed(1)}%${deurenbergWarn ? '*' : ''}`);
  const crossCheck = crossCheckParts.join(' · ');
  // Осевой объём сетов не вводится — не выдумываем его из числа тренировок.
  const axialInfo =
    'Осевая нагрузка (приседания/тяги) не оценивается автоматически: нет ввода сетов; талию меряй натощак без пампа';
  return {
    navy: navy != null ? Math.round(navy * 10) / 10 : null,
    jp,
    durnin,
    bia,
    army,
    deurenberg,
    deurenbergWarn,
    crossCheck,
    current: curr,
    measured, // лучший измеренный (JP/Durnin/BIA) если есть
    ffm: Math.round(ffm * 10) / 10,
    ffmi: Math.round(ffmi * 10) / 10,
    ffmiNorm: Math.round(ffmiNorm * 10) / 10,
    ffmiAdj: Math.round(ffmiAdj * 10) / 10,
    ffmiNormAdj: Math.round(ffmiNormAdj * 10) / 10,
    natLimit,
    isOverNatLimit: ffmiNorm > natLimit,
    isOverNatLimitAAS: ffmiNormAdj > natLimit,
    note: axialInfo,
    aasNote: input.onAAS
      ? `ААС EXP +${aasAdd.toFixed(1)} (вода/гликоген) ${AAS_EXPERIMENTAL_NOTE} · Helms 26.2`
      : `Натурал: лимит 26.2, у вас ${ffmiNorm.toFixed(1)} · ${crossCheck}`,
    accuracy:
      'JP3 ±3% (3 складки, калипер) > Navy ±3.5% > Deurenberg ±4-8% (BMI>27 fail). JP7 не поддерживается (нужны 7 складок); BIA Kyle ±3.5% при R 400–900 Ом. Для трека — одни условия + 3 замера/утро.',
    // legacy для совместимости
    navyAdj: null,
    waistAdj: null,
    axialAdd: 0,
  };
}

// ——— Stress Load Index (бывш. HPA/кортизол) — screening, НЕ лаба! ───
// ВАЖНО: кортизол слюны 0.5-25 nmol/L циркадно (Clow 2004), PSS r=0.2, сон −1ч ↑кортизол 10-15% (Wright 2015).
// Веса 4.5/5.5/28 — эвристика, не PubMed. Шкала 0-100 invented. Дисклеймер обязателен.
export function calcCortisol(input: MetabolicInput) {
  return calcStressLoad(input);
}
export function calcStressLoad(input: MetabolicInput) {
  const stress = clamp(input.stress ?? 5, 1, 10);
  const sleep = clamp(input.sleepHours ?? 7, 3, 11);
  const sleepQ = clamp(input.sleepQuality ?? 3, 1, 5);
  const acwr = clamp(input.acwr ?? 1, 0, 3);
  const caffeine = clamp(input.caffeineMg ?? 0, 0, 1200);
  const alcohol = clamp(input.alcoholG ?? 0, 0, 200);
  let score = 50;
  score += (stress - 5) * 4.5;
  score += (7 - sleep) * 5.5;
  score += (3 - sleepQ) * 4;
  score += Math.max(0, acwr - 1.15) * 28;
  if (acwr < 0.75) score += (0.75 - acwr) * 10;
  if (caffeine > 600) score += 8;
  else if (caffeine > 300) score += 4;
  if (alcohol > 60) score += 9;
  else if (alcohol > 30) score += 5;
  if (typeof input.tsh === 'number' && input.tsh > 4.5) score += 6;
  if (typeof input.ft4 === 'number' && input.ft4 < 12) score += 4; // гипо
  if (input.menstrualPhase === 'luteal') score += 3;
  score = clamp(Math.round(score), 8, 96);
  const aasScore = clamp(Math.round(score * (input.onAAS ? 0.86 : 1)), 5, 96); // EXP −14% Heber 1985 10-30%
  const zone = (v: number) => (v < 38 ? 'low' : v <= 62 ? 'norm' : v <= 78 ? 'high' : 'very_high');
  const zoneNat = zone(score);
  const zoneAAS = zone(aasScore);
  const zoneLabel: Record<string, string> = {
    low: 'Низкий (риск детрена/гипо)',
    norm: 'Норма',
    high: 'Повышен',
    very_high: 'Высокий — делод/сон',
  };
  const whatIf = (dSleep: number, dStress: number, dAcwr: number) => {
    let v = score + dStress * 4.5 + dSleep * -5.5 + dAcwr * 28;
    return clamp(Math.round(v), 5, 96);
  };
  const caffeineNote =
    caffeine > 400 ? `Кофеин ${caffeine}мг — SLI +${caffeine > 600 ? 8 : 4}, half-life 5ч (Dulloo 1989 +3% TEF)` : '';
  const alcoholNote = alcohol > 30 ? `Алкоголь ${alcohol}г — SLI +${alcohol > 60 ? 9 : 5}, сон −` : '';
  return {
    nat: score,
    aas: aasScore,
    delta: aasScore - score,
    natIdx: score,
    aasIdx: aasScore,
    // алиасы для совместимости
    natIndex: score,
    aasIndex: aasScore,
    zoneNat,
    zoneAAS,
    zoneLabelNat: zoneLabel[zoneNat],
    zoneLabelAAS: zoneLabel[zoneAAS],
    diurnal: input.onAAS
      ? `ААС EXP: супрессия HPA, пик сглажен. Откат 2-12 нед (Heber 1985) ${AAS_EXPERIMENTAL_NOTE}`
      : `Физиология: пик 06:00-08:00, минимум 22:00-02:00. ${caffeineNote} ${alcoholNote}`.trim() ||
        'Свет/кофеин сдвигают',
    whatIf,
    acwrZone: acwr < 0.8 ? 'undertrained' : acwr <= 1.3 ? 'optimal' : acwr <= 1.5 ? 'caution' : ('dangerous' as const),
    caffeineAdj: caffeine > 300 ? (caffeine > 600 ? 8 : 4) : 0,
    alcoholAdj: alcohol > 30 ? (alcohol > 60 ? 9 : 5) : 0,
    note: '⚠️ Stress Load Index — эвристика (не кортизол!). Веса invented. Для диагноза — PSS-10 + PSQI + слюна 4 точки (Clow 2004).',
    scaleNote: 'Шкала 0-100 invented: <38 низкий, 38-62 норма, 63-78 повышен, >78 высокий — эвристика',
  };
}

// ——— Гематокрит / эритроцитоз — 6-й калькулятор (ESC/ASA, Kouri, Remer-Manz) ———
// Источники: ESC 2023 эритроцитоз HCT>52% (м) /48% (ж), ASA флеботомия >54%,
// Kouri FFMI, Remer-Manz PRAL, lab-tier-recommendations tier1-3, PROCEDURE_DB k0.30/0.45
export interface HematologyInput {
  weight: number;
  hct?: number; // % 36-62
  hgb?: number; // г/л 110-200
  ferritin?: number; // нг/мл
  gfr?: number; // мл/мин
  waterL?: number; // факт л/сут
  sodiumG?: number;
  potassiumG?: number;
  proteinPerKg?: number;
  fiberG?: number;
  omega3G?: number;
  ironIntakeMg?: number;
  onAAS?: boolean;
  aasDose?: number;
  sex?: 'male' | 'female';
}
export interface HematologyResult {
  hct: number | null; // входной или null если нет данных
  zone: 'unknown' | 'normal' | 'attention' | 'phlebotomy' | 'stop' | 'critical';
  zoneLabel: string;
  color: string;
  waterAdjMl: number;
  waterTargetMl: number;
  mlPerKg: number;
  ironRec: 'normal' | 'cap_15' | 'zero' | 'unknown';
  ironRecLabel: string;
  ironRecShort: string;
  donation: { needed: boolean; urgency: 'none' | 'elective' | 'soon' | 'urgent'; text: string; k: number };
  viscosityFlag: boolean;
  hgbEstimated: number | null;
  gfrFlag: boolean;
  ferritinFlag: boolean;
  recommendations: string[];
  pralNote: string;
  nutritionMult: number; // как в risk-engine 1.0-1.25 (для плашки)
}
export function calcHematology(input: HematologyInput): HematologyResult {
  const hct = typeof input.hct === 'number' && input.hct > 20 && input.hct < 70 ? input.hct : null;
  const hgb = typeof input.hgb === 'number' && input.hgb > 80 && input.hgb < 250 ? input.hgb : null;
  const weight =
    typeof input.weight === 'number' && Number.isFinite(input.weight) && input.weight > 0 ? input.weight : 80;
  // Аудит 2026-11: неизвестная вода была «фактом 2.5 л» — движок подставлял её молча,
  // и вязкость/nutritionMult считались по выдуманному числу. Теперь null = «не задано».
  const waterL = typeof input.waterL === 'number' && isFinite(input.waterL) ? input.waterL : null;
  const gfr = input.gfr;
  const ferritin = input.ferritin;
  // hgb estimate: HCT*3.4 (если нет лаба)
  const hgbEstimated = hgb ?? (hct != null ? Math.round(hct * 3.4) : null);
  // Проход 94: шкала HCT половая. `HematologyInput.sex` был объявлен с самого начала
  // и пробрасывался из `MetabolicHub.tsx`, но движок его не читал — женщина видела
  // мужскую лестницу: флеботомия с 52% вместо 49%, стоп с 55% вместо 53%.
  // Числа — из резолвера: `HCT_STEPS` = [эритроцитоз, блок, гипервязкость]
  // (♂ 51/54/58, ♀ 48/52/56), «зона внимания» — на `HCT_CORRECTION_MARGIN` ниже
  // верхней нормы (♂ 48, ♀ 44). Без sex — прежний мужской ряд байт-в-байт.
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const [hctErythrocytosis, hctBlock, hctCritical] = HCT_STEPS[sex];
  const hctAttention = (getLabNorm('HCT', sex)?.uln ?? hctBlock) - HCT_CORRECTION_MARGIN;

  // zone по ESC/ASA + clinicalFloorsForLabs (risk-engine:200)
  let zone: HematologyResult['zone'] = 'unknown';
  let zoneLabel = 'Нет данных HCT — сдайте ОАК';
  let color = 'rgba(255,255,255,0.35)';
  if (hct != null) {
    if (hct > hctCritical) {
      zone = 'critical';
      zoneLabel = 'Критический — госпитализация, СТОП ААС';
      color = '#7f1d1d';
    } else if (hct > hctBlock) {
      zone = 'stop';
      zoneLabel = 'СТОП ААС — флеботомия 450мл обязательна';
      color = '#ef4444';
    } else if (hct > hctErythrocytosis) {
      zone = 'phlebotomy';
      zoneLabel = 'Порог флеботомии — донация 300-450мл';
      color = '#f59e0b';
    } else if (hct >= hctAttention) {
      zone = 'attention';
      zoneLabel = 'Внимание — контроль, +вода, стоп железо';
      color = '#eab308';
    } else {
      zone = 'normal';
      zoneLabel = 'Норма';
      color = '#22c55e';
    }
  }
  // waterAdj + target (lab-tier-recommendations:266)
  let waterAdj = 0;
  if (hct != null) {
    if (hct > hctBlock) waterAdj = 750;
    else if (hct > hctErythrocytosis) waterAdj = 500;
    else if (hct >= hctAttention) waterAdj = 300;
  }
  // target 35мл/кг база + adj, но выше порога эритроцитоза цель 40-45мл/кг
  const baseNeed = Math.round(weight * 35);
  const hctTargetPerKg = hct != null && hct > hctErythrocytosis ? 42 : hct != null && hct >= hctAttention ? 40 : 35;
  const waterTargetMl = Math.round(Math.max(baseNeed + waterAdj, weight * hctTargetPerKg));
  const mlPerKg = Math.round((waterTargetMl / weight) * 10) / 10;
  // iron
  let ironRec: HematologyResult['ironRec'] = 'unknown';
  let ironRecLabel = 'Железо — нет данных HCT';
  if (hct != null) {
    if (hct > hctErythrocytosis) {
      ironRec = 'zero';
      ironRecLabel = `⛔ Стоп железо — ZERO (печень/говядина), HCT>${hctErythrocytosis}`;
    } else if (hct >= hctAttention) {
      ironRec = 'cap_15';
      ironRecLabel = `⚠ Кап железо ≤15мг/сут (HCT ${hctAttention}-${hctErythrocytosis})`;
    } else {
      ironRec = 'normal';
      ironRecLabel = 'Железо — норма (15-18мг/сут)';
    }
  }
  if (ferritin != null && ferritin < 30 && ironRec === 'zero') {
    ironRecLabel += ' · ферритин <30 — дефицит, но HCT приоритет (консультация гематолога)';
  }
  // Аудит 2026-11: `ironIntakeMg` был объявлен в HematologyInput, но нигде не читался —
  // поле «сколько железа реально принимаю» не влияло ни на что. Теперь это факт, с которым
  // сверяется совет (ZERO/кап/RDA), а не только порог HCT.
  const ironMg =
    typeof input.ironIntakeMg === 'number' && isFinite(input.ironIntakeMg) && input.ironIntakeMg >= 0
      ? Math.round(input.ironIntakeMg * 10) / 10
      : null;
  if (ironMg != null) {
    if (ironRec === 'zero' && ironMg > 0)
      ironRecLabel += ` · сейчас ${ironMg}мг/сут — отменить (HCT>${hctErythrocytosis})`;
    else if (ironRec === 'cap_15' && ironMg > 15) ironRecLabel += ` · сейчас ${ironMg}мг/сут — выше капа 15`;
    else if (ironRec === 'normal' && ironMg > 18 && !(ferritin != null && ferritin < 30))
      ironRecLabel += ` · сейчас ${ironMg}мг/сут — больше RDA 15-18, пользы нет без дефицита`;
    else if (ironRec === 'normal' && ferritin != null && ferritin < 30 && ironMg < 15)
      ironRecLabel += ` · сейчас ${ironMg}мг/сут — ниже RDA 15-18 при ферритине <30`;
  }
  // donation
  let donation: HematologyResult['donation'] = { needed: false, urgency: 'none', text: 'Донация не требуется', k: 0 };
  if (hct != null) {
    if (hct > hctBlock)
      donation = {
        needed: true,
        urgency: 'urgent',
        text: 'Срочная флеботомия 450мл / эритроцитаферез k0.45 (1-я линия)',
        k: 0.45,
      };
    else if (hct > hctBlock - 2)
      donation = { needed: true, urgency: 'soon', text: 'Флеботомия 300-450мл в ближайшие дни', k: 0.3 };
    else if (hct > hctErythrocytosis)
      donation = { needed: true, urgency: 'elective', text: 'Плановая донация 300-450мл', k: 0.3 };
  }
  // viscosity: выше порога эритроцитоза при суточной воде <1.8 л или почти блок
  const viscosityFlag =
    hct != null && ((hct > hctErythrocytosis && waterL != null && waterL < 1.8) || hct > hctBlock - 1);
  const gfrFlag = typeof gfr === 'number' && gfr < 60;
  const ferritinFlag = typeof ferritin === 'number' && ferritin < 30;
  // nutritionMult как в risk-engine:663-672 (1.0-1.25) — синхронизировано с TZ-spec
  let nutritionMult = 1.0;
  if (typeof input.proteinPerKg === 'number' && input.proteinPerKg < 1.5) nutritionMult += 0.05;
  if (typeof input.fiberG === 'number' && input.fiberG < 20) nutritionMult += 0.05;
  if (typeof input.omega3G === 'number' && input.omega3G < 1.0) nutritionMult += 0.05;
  if (typeof input.sodiumG === 'number' && input.sodiumG > 4) nutritionMult += 0.03;
  if (typeof input.potassiumG === 'number' && input.potassiumG < 2.5) nutritionMult += 0.03;
  if (waterL != null && waterL < 1.5) nutritionMult += 0.04;
  nutritionMult = Math.min(1.25, Math.round(nutritionMult * 100) / 100);
  // якорные floors из риск-движка (единый источник порогов)
  const floors =
    hct != null
      ? clinicalFloorsForLabs({ HCT: hct, HGB: hgb ?? undefined } as any, sex).filter(
          (f) => f.organId === 'hematologic',
        )
      : [];
  const recommendations: string[] = [];
  if (floors.length > 0) {
    // floors уже содержат текст порога — добавим для прозрачности
    // но zona уже покрывает, поэтому только если very_high
    if (floors.some((f) => f.level >= 50))
      recommendations.push(`Якорный порог: ${floors.map((f) => f.label).join('; ')}`);
  }
  if (hct == null) {
    recommendations.push('Сдайте ОАК (HCT, HGB, ферритин, GFR) — без HCT инструмент слепой');
  } else {
    if (zone === 'normal') recommendations.push('Гидратация 35мл/кг + кардио 3×/нед достаточно');
    if (zone === 'attention')
      recommendations.push('Вода 40мл/кг, стоп железо 15мг, омега-3 2г, контроль HCT через 2-4 нед');
    if (zone === 'phlebotomy')
      recommendations.push(
        'Донация 300-450мл, вода 42мл/кг, ZERO железо, омега-3 + аспирин только при ≥2 факторов риска',
      );
    if (zone === 'stop' || zone === 'critical')
      recommendations.push(`СТОП ААС, эритроцитаферез k0.45 — 1-я линия, госпитализация при HCT>${hctCritical}`);
    if (viscosityFlag)
      recommendations.push('Гипервязкость: увеличьте воду до ' + waterTargetMl + 'мл (' + mlPerKg + 'мл/кг)');
    if (gfrFlag) recommendations.push('GFR <60 — белок и PRAL под контролем (почки)');
    if (ferritinFlag && ironRec !== 'zero')
      recommendations.push('Ферритин <30 — гемовое железо (говядина/печень) + vit C');
    if (ironMg != null && ironRec === 'zero' && ironMg > 0)
      recommendations.push(`Железо ${ironMg}мг/сут при HCT ${hct}% — отменить: добавка поддерживает эритроцитоз`);
  }
  if (input.onAAS) recommendations.push('ААС гонит HCT (болденон ×5, тест ×3) — контроль каждые 4 нед');
  const pralNote = ironRec === 'zero' ? 'PRAL цель −5..+5 · защелачивание (овощи/фрукты 400г)' : 'PRAL <100 mEq/сут';
  const ironRecShort =
    ironRec === 'zero'
      ? 'ZERO железо'
      : ironRec === 'cap_15'
        ? 'кап ≤15 мг'
        : ironRec === 'normal'
          ? 'норма 15–18 мг'
          : 'нет данных HCT';
  return {
    hct,
    zone,
    zoneLabel,
    color,
    waterAdjMl: waterAdj,
    waterTargetMl,
    mlPerKg,
    ironRec,
    ironRecLabel,
    ironRecShort,
    donation,
    viscosityFlag,
    hgbEstimated,
    gfrFlag,
    ferritinFlag,
    recommendations,
    pralNote,
    nutritionMult,
  };
}

// ——— Energy Availability (IOC 2014 RED-S) ———
export interface EAResult {
  ea: number | null; // ккал/кг FFM/сут
  zone: 'unknown' | 'low' | 'reduced' | 'optimal';
  zoneLabel: string;
  color: string;
  ffm: number;
  eee: number; // exercise energy expenditure
  note: string;
}
/**
 * Энергия упражнений (EEE) за неделю — одна точка правды для EA.
 *
 * Было: `weeklyVolumeTons * 380`, где 380 — стоимость ОДНОЙ тренировки, а не тонны.
 * При 20 т/нед это давало 7600 ккал/нед (1086 ккал/сут) вместо реальных ~1600 ккал/нед,
 * и EA уходила в «LEA red» почти у всех, кто вводил тоннаж.
 * Физика: 1 кг на ~0.5 м ≈ 0.05 ккал механической работы, КПД ~25% → ~0.1 ккал/кг,
 * то есть 5-тонная тренировка ≈ 60 мин силовой ≈ 400 ккал (ACSM 6-7 ккал/мин) ≈ 80 ккал/т.
 */
export function weeklyExerciseEnergy(input: { weeklyVolumeTons?: number; trainingDays?: number; cardioMin?: number }): {
  kcalPerWeek: number;
  source: 'tonnage' | 'sessions' | 'none';
  note: string;
} {
  const tons = Math.max(0, input.weeklyVolumeTons ?? 0);
  const days = Math.max(0, input.trainingDays ?? 0);
  const cardio = Math.max(0, input.cardioMin ?? 0);
  if (tons > 0) {
    const kcalPerWeek = Math.round(tons * 80);
    return { kcalPerWeek, source: 'tonnage', note: `тоннаж ${tons} т × 80 ккал/т (5-тонная тренировка ≈ 400 ккал)` };
  }
  const kcalPerWeek = Math.round(days * 380 + cardio * 7);
  return {
    kcalPerWeek,
    source: days || cardio ? 'sessions' : 'none',
    note:
      days || cardio ? `${ruCount(days, RU_TRAININGS)} × 380 ккал + ${cardio} мин кардио × 7 ккал/мин` : 'EEE не задан',
  };
}
export function calcEnergyAvailability(input: {
  weight: number;
  bodyFat?: number;
  height: number;
  lean?: number;
  intakeKcal?: number;
  eeeKcal?: number;
  trainingDays?: number;
  heightCm?: number;
  sex?: 'male' | 'female';
}): EAResult {
  const bf = input.bodyFat ?? 15;
  const lean = input.lean ?? input.weight * (1 - bf / 100);
  const ffm = lean;
  const intake = Number.isFinite(input.intakeKcal) ? (input.intakeKcal as number) : 0;
  // EEE Loucks: gross − RMR_во_время_упражнения (≈15% gross при 6 MET). fallback: (sessions/нед × 380) / 7 × 0.85
  const rawEee = input.eeeKcal ?? ((input.trainingDays ?? 3) * 380) / 7;
  const eeeGross = typeof rawEee === 'number' && Number.isFinite(rawEee) && rawEee >= 0 ? rawEee : NaN;
  const eee = Number.isFinite(eeeGross) ? Math.round(eeeGross * 0.85) : 0; // net ≈85% gross
  let ea: number | null = null;
  let zone: EAResult['zone'] = 'unknown';
  let zoneLabel = 'Нет данных — введи ккал и EEE';
  let color = 'rgba(255,255,255,0.35)';
  // Mountjoy 2018 update: Female LEA <30, Male LEA <25; optimal F≥45 M≥40
  const sex = (input as any).sex ?? 'male';
  const leaCut = sex === 'female' ? 30 : 25;
  const optCut = sex === 'female' ? 45 : 40;
  if (intake > 0 && ffm > 30 && Number.isFinite(eeeGross)) {
    const eaRaw = Math.round(((intake - eee) / ffm) * 10) / 10;
    if (Number.isFinite(eaRaw)) {
      ea = eaRaw;
      if (ea < leaCut) {
        zone = 'low';
        zoneLabel = `LEA <${leaCut} — RED-S риск (${sex === 'female' ? 'гормоны/кости' : 'тесто/кости'})`;
        color = '#ef4444';
      } else if (ea < optCut) {
        zone = 'reduced';
        zoneLabel = `Сниженная EA ${leaCut}-${optCut} — внимание`;
        color = '#f59e0b';
      } else {
        zone = 'optimal';
        zoneLabel = `В целевом диапазоне ≥${optCut}`;
        color = '#22c55e';
      }
    }
  }
  const note =
    zone === 'low'
      ? `LEA <${leaCut}: риск ${sex === 'female' ? 'аменорея/остеопения' : 'гипогонадизм'}, +300-500ккал или −EEE (Loucks/IOC)`
      : zone === 'reduced'
        ? `EA ${leaCut}-${optCut}: граница, +150ккал (Mountjoy 2018)`
        : zone === 'optimal'
          ? 'EA в целевом диапазоне — скрининг, не диагноз (IOC 2014/2018)'
          : 'Введи факт ккал из дневника и EEE (тоннаж/кардио) · net EEE = gross×0.85 (Loucks)';
  return { ea, zone, zoneLabel, color, ffm: Math.round(ffm * 10) / 10, eee, note };
}

// ——— Алкоголь ——— (Atwater 7.1, Suter 1992)
export interface AlcoholResult {
  kcal: number;
  tef: number;
  fatOxidationBlockedPct: number;
  stepsEq: number;
  note: string;
  suterNote: string;
}
export function calcAlcohol(alcoholG?: number, weightKg = 80): AlcoholResult {
  const g = clamp(alcoholG ?? 0, 0, 300);
  const kcal = Math.round(g * 7.1);
  // Suter 1992 TEF alcohol 15% среднее (10-22%), ранее 18% завышено
  const tef = Math.round(kcal * 0.15);
  // Suter PM 1992: 24г → жирокисл ↓73% 3ч via acetate, доза-линеен ≈1.2%/г, не ступени — оставляем ступени как иллюстрацию с пометкой
  const blockedExact = clamp(Math.round(g * 1.2), 0, 80); // линейная аппрокс
  const blocked = g > 0 ? clamp(Math.round(g > 60 ? 73 : g > 30 ? 45 : 22), 0, 80) : 0;
  const stepsEq = Math.round(kcal / 0.04 / (weightKg / 70));
  const note =
    g === 0
      ? 'Без алкоголя — окисление жира в норме'
      : g > 40
        ? `Этанол ${g}г = ${kcal}ккал, TEF ${tef} (Suter 15%), жир блок illustration ${blocked}% (exact ~${blockedExact}%) ~3ч, +${stepsEq} шагов`
        : `Этанол ${g}г = ${kcal}ккал, блок жира illustration ${blocked}% (exact ~${blockedExact}%) 2ч`;
  return {
    kcal,
    tef,
    fatOxidationBlockedPct: blocked,
    fatOxidationExactPct: blockedExact,
    stepsEq,
    note,
    suterNote: 'Suter 1992 Fig2 — illustration, точный ~g×1.2%',
  } as any;
}

// ——— Protein Timing (Morton 2018, Schoenfeld/Aragon 2018, Res 2012) ———
// 0.40г/кг/прием ×4 (≈32г/80кг) + 2-3г leuc, ceiling 0.55г/кг waste, pre-sleep 30-40г казеин +0.22кг LBM, plant DIAAS 0.07 vs 0.11
export interface ProteinTimingResult {
  perMeal: number;
  meals: number;
  leucinePerMeal: number;
  perMealGPerKg: number;
  ceiling: number;
  preSleepG: number;
  note: string;
  plantNote: string;
}
/**
 * Порог лейцина для запуска MPS, г/приём.
 *
 * 26 сен 2026 (E0.5): БЫЛО ДВА РАЗНЫХ ЧИСЛА в одной функции —
 *   `leucineThreshold = 2.5` (используется в расчёте числа приёмов) и
 *   `leucinePerMeal >= 2.2` (используется в вердикте «MPS ок»).
 * То есть приём с 2.2–2.49 г лейцина объявлялся «ок», хотя математика требовала 2.5 —
 * и юзеру не говорилось, что надо добавить приём. В литературе встречается диапазон
 * 2.2–2.5 г; мы выбрали ВЕРХНЮЮ границу (2.5) как единый канон: оценка должна быть
 * неoptimistic. Один констант — один вердикт.
 */
const LEUCINE_MPS_G = 2.5;
export function calcProteinTiming(
  totalProteinG: number,
  weightKg: number,
  mealsPerDay = 4,
  isPlantHeavy?: boolean,
): ProteinTimingResult {
  const leucineThreshold = LEUCINE_MPS_G; // г лейцина для MPS (Morton 2018)
  const leucinePerGProtein = isPlantHeavy ? 0.07 : 0.11; // DIAAS-adjusted: plant 6-8% vs whey 11%
  const mealsN = Number.isFinite(mealsPerDay) && mealsPerDay >= 1 ? Math.round(mealsPerDay) : 4;
  const totalG = Number.isFinite(totalProteinG) && totalProteinG > 0 ? totalProteinG : 0;
  const weightN = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0;
  const protPerMeal = totalG > 0 ? Math.round(totalG / mealsN) : 0;
  const perMealGPerKg = weightN > 0 ? Math.round((protPerMeal / weightN) * 100) / 100 : 0;
  const ceiling = 0.55; // Schoenfeld/Aragon waste >0.55г/кг/прием
  const leucinePerMeal = Math.round(protPerMeal * leucinePerGProtein * 10) / 10;
  const mealsNeeded = leucineThreshold > 0 ? Math.ceil(totalG / (leucineThreshold / leucinePerGProtein)) : mealsN;
  const optimalMeals = clamp(mealsNeeded, 3, 6);
  const preSleepG = 35; // Res 2012 30-40г казеин
  const overCeiling = perMealGPerKg > ceiling;
  const soyDiaas = (DIAAS_TABLE as any).soy?.diaas ?? 0.9;
  const wheyDiaas = (DIAAS_TABLE as any).whey?.diaas ?? 1.09;
  const plantNote = isPlantHeavy
    ? `Растительный белок — DIAAS ${soyDiaas} (соя, FAO 2013) vs ${wheyDiaas} whey, leuc 0.07`
    : 'Животный/whey leuc 0.11';
  let note = '';
  // Вердикт и расчёт используют ОДИН порог (LEUCINE_MPS_G) — рассинхрон 2.2/2.5 устранён.
  if (leucinePerMeal >= leucineThreshold && !overCeiling)
    note = `MPS ок (${leucinePerMeal}г leuc ≥${leucineThreshold}г, ${perMealGPerKg}г/кг <0.55) — ${mealsN} приема ок. Pre-sleep ${preSleepG}г казеин (Res 2012)`;
  else if (overCeiling) {
    const neededMeals = weightN > 0 && totalG > 0 ? Math.ceil(totalG / (ceiling * weightN)) : mealsN;
    note =
      neededMeals > 6
        ? `Перебор ${perMealGPerKg}г/кг >0.55 waste — даже 6 приёмов не уберут перебор (нужно ~${neededMeals} приёмов); уменьшите порцию или добавьте приёмы <0.55 г/кг. ${plantNote}`
        : `Перебор ${perMealGPerKg}г/кг >0.55 waste — увеличь приемы до ${Math.max(optimalMeals, neededMeals)} по ~${Math.round(totalG / Math.max(optimalMeals, neededMeals))}г. ${plantNote}`;
  } else
    note = `Мало leuc ${leucinePerMeal}г <${leucineThreshold}г (нужный порог MPS; в литературе 2.2–2.5 г) — нужно ${ruCount(optimalMeals, RU_MEALS)} по ~${Math.round(totalG / optimalMeals)}г. ${plantNote}`;
  return {
    perMeal: protPerMeal,
    meals: mealsN,
    leucinePerMeal,
    perMealGPerKg,
    ceiling,
    preSleepG,
    note,
    plantNote,
  };
}

// ——— Maintenance Finder (14д) + Goal Timeline (Hall) ———
// Hall: плотность потери зависит от состава (p*9400+(1-p)*1800), не 7700 фикс — lean ошибка 45%
export interface MaintenanceFinderResult {
  tdee: number;
  confidence: 'low' | 'medium' | 'high';
  r2: number;
  days: number;
  note: string;
  density: number;
  atKcal: number;
}
export function calcMaintenanceFinder(
  weightHistory: WeightPoint[],
  avgIntakeKcal?: number,
  bodyFatPct?: number,
): MaintenanceFinderResult | null {
  if (!Array.isArray(weightHistory)) return null;
  const validHistory = weightHistory.filter(
    (p) =>
      p &&
      typeof p.date === 'string' &&
      typeof p.kg === 'number' &&
      Number.isFinite(p.kg) &&
      p.kg > 20 &&
      p.kg < 400 &&
      Number.isFinite(Date.parse(p.date)),
  );
  if (validHistory.length < 7) return null;
  const pts = validHistory.slice(-14);
  const conf = calcTrendWithConfidence(pts);
  // Дубли дат / пустой размах: «7 записей за один день» — не измеренный тренд.
  if (conf.n < 3 || conf.days < 3) return null;
  const trend = conf.trend; // кг/нед
  const density = energyDensityPerKg(Number.isFinite(bodyFatPct) ? bodyFatPct : undefined, undefined);
  const intake = Number.isFinite(avgIntakeKcal) && (avgIntakeKcal as number) > 0 ? (avgIntakeKcal as number) : 0;
  // Adaptive thermogenesis: Trexler 2014 — при дефиците часть TDEE подавлена сверх FFM
  const atKcal =
    trend < -0.2
      ? estimateAdaptiveThermogenesis({
          deficitKcal: Math.round((Math.abs(trend) * density) / 7),
          weeksInDeficit: Math.round(conf.days / 7),
        })
      : 0;
  let tdee = 0;
  let confidence: MaintenanceFinderResult['confidence'] = 'low';
  // Аудит 2026-11: R² считается по 7 точкам за 6 дней так же уверенно, как по 14 точкам за 3 недели,
  // хотя тренд на коротком окне — шум воды/гликогена. Уверенность теперь требует и длины окна.
  const spanDays = conf.days;
  if (conf.r2 > 0.6 && spanDays >= 14) confidence = 'high';
  else if (conf.r2 > 0.35 && spanDays >= 10) confidence = 'medium';
  if (intake > 0) tdee = Math.round(intake - (trend * density) / 7 - atKcal * 0.3);
  else tdee = 0;
  const spanNote = spanDays < 14 ? ` · ⚠ окно ${spanDays}д <14 — тренд шумный (вода/гликоген)` : '';
  const note = tdee
    ? `Тренд ${trend}кг/нед (R2 ${conf.r2}, плотность ${density} Hall) → TDEE ~${tdee}ккал (+AT ${atKcal}) intake ${intake}${spanNote}`
    : `Тренд ${trend}кг/нед — введи средний ккал из дневника для TDEE`;
  return { tdee, confidence, r2: conf.r2, days: conf.days, note, density, atKcal };
}
export interface GoalTimelineResult {
  days: number;
  kcalDiff: number;
  note: string;
  model: string;
}
export function calcGoalTimeline(input: {
  weight: number;
  targetWeight: number;
  tdee: number;
  bodyFat?: number;
}): GoalTimelineResult | null {
  const diff = input.targetWeight - input.weight;
  if (Math.abs(diff) < 0.2) return { days: 0, kcalDiff: 0, note: 'Цель достигнута', model: 'done' };
  const density = energyDensityPerKg(input.bodyFat, input.weight);
  const totalKcal = diff * density;
  // Hall адаптация непрерывна exp(-t/90), не flat 15% — используем интегральную оценку ~15% за 90д плавно
  // days решается итеративно: days = |totalKcal| / |kcalDiff| * adaptFactor(days)
  // Упрощаем непрерывной: adapt≈1.15 при 60д → exp модель 1/(0.92) ≈1.08 реально, но оставим 1.15 как верх
  const adapt = hallAdaptationFactor(60); // 0.85→1/0.85=1.17 верх
  const dailyDef = diff < 0 ? 500 : 300;
  const days = Math.round((Math.abs(totalKcal) / dailyDef) * (1 / adapt));
  const kcalDiff = diff < 0 ? -500 : 300;
  const note =
    diff < 0
      ? `Сушка ${Math.abs(diff).toFixed(1)}кг (пл ${density} Hall) → ~${days}д при −500ккал (AT ${adapt.toFixed(2)})`
      : `Масса +${diff.toFixed(1)}кг → ~${days}д при +300ккал`;
  return { days, kcalDiff, note, model: `Hall density ${density} + adapt ${adapt.toFixed(2)}` };
}

// ——— Adaptive Thermogenesis + Reverse Diet (Trexler 2014, Byrne MATADOR 2017) ———
export interface AdaptiveThermogenesisResult {
  atKcal: number;
  rmrPred: number;
  rmrMeasEst: number;
  tier: 'none' | 'mild' | 'moderate' | 'severe';
  tierLabel: string;
  known: boolean;
  note: string;
}
export function calcAdaptiveThermogenesis(input: {
  weight: number;
  height: number;
  age: number;
  sex: 'male' | 'female';
  bodyFat?: number;
  deficitKcal?: number;
  weeksInDeficit?: number;
  weightLostKg?: number;
}): AdaptiveThermogenesisResult {
  const rmrPred = computeBMRBase(input as any).bmr;
  const atKcal = estimateAdaptiveThermogenesis({
    deficitKcal: input.deficitKcal,
    weeksInDeficit: input.weeksInDeficit,
    weightLostKg: input.weightLostKg,
  });
  const rmrMeasEst = Math.max(800, rmrPred - atKcal);
  const tier = atKcal > 150 ? 'severe' : atKcal > 80 ? 'moderate' : atKcal > 30 ? 'mild' : 'none';
  const tierLabel = { none: 'Нет', mild: 'Лёгкая', moderate: 'Умеренная', severe: 'Выраженная' }[tier];
  // Аудит 2026-11: без недель дефицита/потерянных кг оценка всегда 0, и «AT none · −0ккал» читалось
  // как вердикт «адаптации нет», хотя данных для неё просто нет. Теперь это разные состояния.
  const known =
    (typeof input.weeksInDeficit === 'number' && input.weeksInDeficit > 0) ||
    (typeof input.weightLostKg === 'number' && input.weightLostKg > 0);
  const note = !known
    ? 'Нет данных: укажи недели в дефиците или потерянные кг — без них адаптацию не оценить'
    : atKcal > 30
      ? `${tierLabel} адаптация −${atKcal}ккал к RMR (Trexler). Reverse +100/7д (MATADOR).`
      : 'Адаптации нет — дефицит <2нед или <300ккал';
  return { atKcal, rmrPred, rmrMeasEst, tier, tierLabel, known, note };
}
export function calcReverseDiet(
  currentKcal: number,
  targetKcal: number,
): Array<{ week: number; kcal: number; note: string }> {
  return reverseDietPlan(currentKcal, targetKcal, 100, 7);
}

// ——— NEAT breakdown — Levine 2002 ———
export interface NEATResult {
  sitting: number;
  standing: number;
  fidget: number;
  walking: number;
  total: number;
  note: string;
}
export function calcNEAT(input: {
  weight: number;
  standingHours?: number;
  fidgetLevel?: 1 | 2 | 3;
  steps?: number;
  height?: number;
}): NEATResult {
  // Levine 1999/2002: sitting 80ккал/ч, standing 120 (+40), fidget +90/−40, walking 250ккал/ч 4км/ч
  const standing = Math.round((input.standingHours ?? 0) * 40); // +40 vs sitting per Levine Table 1
  const fidget = input.fidgetLevel === 3 ? 90 : input.fidgetLevel === 1 ? -40 : 0;
  const walking = input.steps ? Math.round(input.steps * 0.04 * (input.weight / 70)) : 0; // 0.04 из шагов
  const sittingBase = 120; // 80×1.5ч? условно 10ч сидя
  const total = Math.max(80, sittingBase + standing + fidget + walking);
  const note = `Levine 2002: NEAT ${total} = сидячая база ${sittingBase} + стоя +${standing} + fidget ${fidget > 0 ? '+' : ''}${fidget} + ходьба ${walking} (шаги×0.04)`;
  return { sitting: sittingBase, standing, fidget, walking, total, note };
}

// ——— Thyroid — Kim 2014 ———
export function calcThyroidImpact(ft4?: number, tsh?: number): { mult: number; note: string; known: boolean } {
  return thyroidLab(ft4, tsh);
}

// ——— HOMA-IR — Wallace 2004 ———
export function calcHomaIRWrap(
  glucoseMgDl?: number,
  insulinMuMl?: number,
): { homa: number | null; zone: 'unknown' | 'optimal' | 'attention' | 'ir'; note: string } {
  // экспортируем также Mensink/FLI/PSMF/menstrual для хаба
  return _calcHomaIRWrap(glucoseMgDl, insulinMuMl);
}
function _calcHomaIRWrap(
  glucoseMgDl?: number,
  insulinMuMl?: number,
): { homa: number | null; zone: 'unknown' | 'optimal' | 'attention' | 'ir'; note: string } {
  const homa = calcHomaIR(glucoseMgDl, insulinMuMl);
  if (homa == null) return { homa: null, zone: 'unknown', note: 'Введи глюкозу (мг/дл) + инсулин (мкЕд/мл) натощак' };
  let zone: 'optimal' | 'attention' | 'ir' = 'optimal';
  let note = '';
  if (homa < 1.4) {
    zone = 'optimal';
    note = 'HOMA-IR <1.4 — оптимально (чувствительность)';
  } else if (homa < 2.5) {
    zone = 'attention';
    note = 'HOMA-IR 1.4-2.5 — погранично, угли 3-4г/кг, HIIT';
  } else {
    zone = 'ir';
    note = 'HOMA-IR ≥2.5 — инсулинорезистентность, угли ≤3г/кг, метформин к врачу';
  }
  return { homa, zone, note };
}
export const calcLipid = estimateLipidImpact;
export const calcFLIWrap = calcFLI;
export const checkPSMFWrap = checkPSMF;
export const calcMenstrualWater = menstrualWaterRetention;
export const calcFiberSplit = fiberSplit;
export const calcLBMPreservation = lbmPreservationScore;
// Re-export new constants helpers for UI
export {
  MET_CATALOG,
  calcWHtR,
  calcABSI,
  calcBAI,
  calcTyG,
  calcFIB4,
  calcAPRI,
  calcQUICKI,
  calcSweatRate,
  buildHydrationPlan,
  calcCaffeineCurve,
};
export function calcMetSWrapper(p: {
  waistCm: number;
  tgMgDl?: number;
  hdlMgDl?: number;
  systolic?: number;
  diastolic?: number;
  glucoseMgDl?: number;
  sex: 'male' | 'female';
}) {
  return calcMetS_ATP3(p as any);
}
// calcWHtRWrapper/calcABSIWrapper удалены (E1.9): UI импортирует calcWHtR/calcABSI напрямую.

// ——— Adaptive TDEE v2 (MacroFactor-стиль) — Hall density + trend R² ———
export interface AdaptiveTDEEResult {
  tdee: number;
  tdeeNoAT: number;
  trend: number;
  r2: number;
  days: number;
  n: number;
  density: number;
  atKcal: number;
  confidence: 'low' | 'medium' | 'high';
  plateau: boolean;
  targets: { maintain: number; cut: number; bulk: number };
  note: string;
  weeklySeries: Array<{ days: number; trend: number; r2: number }>;
}
export function calcAdaptiveTDEE(params: {
  weightHistory: WeightPoint[];
  avgIntakeKcal: number;
  bodyFatPct?: number;
  goal?: 'cut' | 'maintain' | 'bulk' | 'health';
  intakeHistory?: Array<{ date: string; kcal: number }>;
}): AdaptiveTDEEResult | null {
  const wh = params.weightHistory;
  if (!wh || wh.length < 7) return null;
  const density = energyDensityPerKg(params.bodyFatPct, undefined);
  const win = (n: number) => {
    const pts = wh.slice(-n);
    if (pts.length < 3) return null;
    const c = calcTrendWithConfidence(pts);
    return { ...c, pts };
  };
  const w7 = win(7),
    w14 = win(14),
    w21 = wh.length >= 21 ? win(21) : null;
  // выбираем окно с лучшим R² где n>=7
  let best = w14;
  const candidates = [w7, w14, w21].filter(Boolean) as any[];
  // prefer R²>0.35 maximal days with R²>0.35 else 14
  const good = candidates.filter((c) => c.r2 > 0.35).sort((a, b) => b.days - a.days);
  if (good.length) best = good[0];
  else if (w7 && w7.r2 > 0.5) best = w7;
  if (!best || best.days < 3 || best.n < 3) return null;
  // date-join: если есть intakeHistory, берём среднее за окно best.days, фильтруя по датам wh
  let intake = params.avgIntakeKcal;
  if (Array.isArray(params.intakeHistory) && params.intakeHistory.length >= 5) {
    const needDays = best.days || 7;
    let lastN = (params.intakeHistory as any[]).slice(-needDays);
    if (lastN[0] && typeof (lastN[0] as any).date === 'string' && wh[0]?.date) {
      const whStart = wh[0].date,
        whEnd = wh[wh.length - 1].date;
      const filtered = lastN.filter((p: any) => typeof p.date === 'string' && p.date >= whStart && p.date <= whEnd);
      if (filtered.length >= 3) lastN = filtered;
    }
    const filt = lastN.filter((p: any) => typeof p.kcal === 'number' && p.kcal > 500 && p.kcal < 8000);
    if (filt.length >= Math.min(5, needDays - 1))
      intake = Math.round(filt.reduce((s: number, p: any) => s + p.kcal, 0) / filt.length);
  }
  if (!Number.isFinite(intake) || intake <= 0) return null;
  const trend = best.trend;
  const r2 = best.r2;
  const days = best.days;
  const n = best.n;
  const atKcal =
    trend < -0.15
      ? estimateAdaptiveThermogenesis({
          deficitKcal: Math.round((Math.abs(trend) * density) / 7),
          weeksInDeficit: Math.round(days / 7),
        })
      : 0;
  const tdeeNoAT = Math.round(intake - (trend * density) / 7);
  const tdee = Math.round(intake - (trend * density) / 7 - atKcal * 0.3);
  let confidence: AdaptiveTDEEResult['confidence'] = 'low';
  if (r2 > 0.6 && n >= 10) confidence = 'high';
  else if (r2 > 0.35) confidence = 'medium';
  const plateau = params.goal === 'cut' && trend > -0.12;
  const targets = { maintain: tdee, cut: Math.round(tdee - 500), bulk: Math.round(tdee + 300) };
  const weeklySeries = candidates.map((c) => ({ days: c.days, trend: c.trend, r2: c.r2 }));
  const note = plateau
    ? `Плато сушки: тренд ${trend}кг/нед при дефиците — адаптация ${atKcal}ккал (Trexler)`
    : `TDEE ~${tdee} (без AT ${tdeeNoAT}) тренд ${trend} R²${r2} плотность ${density} · цели: cut ${targets.cut}/ bulk ${targets.bulk}`;
  return { tdee, tdeeNoAT, trend, r2, days, n, density, atKcal, confidence, plateau, targets, note, weeklySeries };
}

// ——— MET-builder — честный PAL ———
// calcMETPal удалён (E1.9): 0 потребителей. Канон — computePalFromMet в metabolic-constants
// (её держит metabolic-hub.test.ts) и computePalFromActivity для UI.
export function buildMetHours(schedule: Array<{ key: string; hours: number }>): number {
  let sum = 0;
  for (const s of schedule) {
    if (!s || !Number.isFinite(s.hours)) continue;
    const m = (MET_CATALOG as any)[s.key]?.met ?? 6;
    if (!Number.isFinite(m)) continue;
    sum += m * s.hours;
  }
  return Math.round(sum * 10) / 10;
}
export function parseWeeklyScheduleText(text: string): Array<{ key: string; hours: number }> | null {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  const out: Array<{ key: string; hours: number }> = [];
  const add = (kw: string[], key: string) => {
    for (const k of kw) {
      if (lower.includes(k)) {
        // улучшено: 45мин → 0.75ч, 1.5ч, 30м, 2×
        let h = 1;
        const mMin = lower.match(new RegExp(k + '.*?([0-9]+[\\.,]?[0-9]*)\\s*(мин|м\\b)', 'i'));
        const mHour = lower.match(new RegExp(k + '.*?([0-9]+[\\.,]?[0-9]*)\\s*(ч|час)', 'i'));
        const mMult = lower.match(new RegExp('([0-9]+)\\s*[×x]\\s*' + k, 'i'));
        if (mMin) {
          h = Number(mMin[1].replace(',', '.')) / 60;
        } else if (mHour) {
          h = Number(mHour[1].replace(',', '.'));
        } else if (mMult) {
          h = Number(mMult[1]) * 1;
        } else {
          const mAny = lower.match(new RegExp(k + '.*?([0-9]+[\\.,]?[0-9]*)', 'i'));
          if (mAny) h = Number(mAny[1].replace(',', '.'));
          if (h > 10) h /= 60; // 45 → 0.75ч если без единицы
        }
        if (!Number.isFinite(h)) h = 1;
        out.push({ key, hours: clamp(h, 0.25, 15) });
        break;
      }
    }
  };
  add(['силов', 'кач', 'бб', 'жим', 'тяг'], 'strength');
  add(['кроссфит', 'crossfit'], 'crossfit');
  add(['hiit', 'табата'], 'hiit');
  add(['бег', 'run'], 'running_moderate');
  add(['вело', 'cycling', 'байк'], 'cycling');
  add(['плав', 'swim'], 'swimming');
  add(['ходьб', 'walk'], 'walking');
  add(['йога', 'yoga'], 'yoga');
  add(['пилates', 'пилат'], 'pilates');
  return out.length ? out : null;
}

// ——— RED-S CAT2-lite — screening ———
export interface RedsScreeningInput {
  ea: number | null;
  sex: 'male' | 'female';
  leafScore?: number;
  rmrRatio?: number;
  boneFlag?: boolean;
  menstrualFlag?: boolean;
  hgb?: number;
}
export interface RedsScreeningResult {
  risk: 'low' | 'moderate' | 'high' | 'unknown';
  color: string;
  score: number;
  flags: string[];
  note: string;
}
export function calcRedsScreening(input: RedsScreeningInput): RedsScreeningResult {
  const yes = (v?: number | null): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!yes(input.ea)) {
    const hasFlags = Boolean(input.leafScore || input.rmrRatio || input.boneFlag || input.menstrualFlag);
    if (!hasFlags) {
      return {
        risk: 'unknown',
        color: '#94a3b8',
        score: 0,
        flags: [],
        note: 'Нет данных EA/опросников — RED-S скрининг неполный, это не «низкий риск»',
      };
    }
  }
  let score = 0;
  const flags: string[] = [];
  if (input.ea != null) {
    const leaCut = input.sex === 'female' ? 30 : 25;
    const optCut = input.sex === 'female' ? 45 : 40;
    if (input.ea < leaCut) {
      score += 3;
      flags.push(`LEA <${leaCut}`);
    } else if (input.ea < optCut) {
      score += 1;
      flags.push(`EA ${leaCut}-${optCut}`);
    }
  }
  if (input.sex === 'female' && typeof input.leafScore === 'number') {
    if (input.leafScore >= 8) {
      score += 2;
      flags.push(`LEAF ${input.leafScore} ≥8`);
    } else if (input.leafScore >= 4) {
      score += 1;
      flags.push(`LEAF ${input.leafScore} 4-7`);
    }
  }
  if (typeof input.rmrRatio === 'number' && input.rmrRatio < 0.9) {
    score += 2;
    flags.push(`RMR ratio ${input.rmrRatio.toFixed(2)} <0.90`);
  }
  if (input.boneFlag) {
    score += 2;
    flags.push('Стресс-перелом');
  }
  if (input.menstrualFlag && input.sex === 'female') {
    score += 2;
    flags.push('Аменорея');
  }
  let risk: RedsScreeningResult['risk'] = 'low';
  let color = '#22c55e';
  if (score >= 4) {
    risk = 'high';
    color = '#ef4444';
  } else if (score >= 2) {
    risk = 'moderate';
    color = '#f59e0b';
  }
  const note =
    risk === 'high'
      ? 'Высокий RED-S — к спортивному врачу (IOC CAT2)'
      : risk === 'moderate'
        ? 'Умеренный RED-S — +150-300ккал/ −EEE, контроль 2-4нед'
        : 'Низкий RED-S — мониторинг EA/LEEP';
  return { risk, color, score, flags, note };
}

// ——— Sweat Lab wrappers ———
export interface SweatTestInput {
  preKg: number;
  postKg: number;
  fluidL: number;
  hours: number;
  sodiumMgPerL?: number;
  weightKg?: number;
}
export function calcSweatTest(input: SweatTestInput) {
  const rate = calcSweatRate(input.preKg, input.postKg, input.fluidL, input.hours);
  if (rate == null) return null;
  const sodium = input.sodiumMgPerL ?? 900;
  const elect = calcSweatElectrolytes(rate * 1000 * input.hours, sodium);
  const plan = buildHydrationPlan(rate, input.hours, sodium, input.weightKg ?? 80);
  return { rateLPerH: rate, totalLossMl: Math.round(rate * 1000 * input.hours), elect, plan };
}

// ——— Diet break / MATADOR ———
/**
 * Календарь диеты: `deficitWeeks` недель дефицита, между блоками — diet break.
 *
 * Было: `buildDietBreakPlan(totalWeeks, deficitWeeks, …)` молча обрезал план до `totalWeeks`, а
 * параметр `deficitWeeks` работал только как «выйти из цикла, если он ≥ totalWeeks». В хабе это
 * давало план, длина которого не совпадала с обещанным сроком цели, и брейки не удлиняли срок.
 *
 * Теперь аргумент один — сколько недель дефицита реально нужно. Брейки вставляются ПОСЛЕ каждых
 * `breakEvery` недель дефицита (по умолчанию 6 нед → 2 нед maintenance, Trexler/Helms), поэтому
 * длина плана = deficitWeeks + breaks × breakWeeks, и это ровно то, что печатает срок цели.
 */
export function buildDietBreakPlan(
  deficitWeeks: number,
  opts?: { breakEvery?: number; breakWeeks?: number; deficitKcalDelta?: number },
): Array<{ week: number; phase: 'deficit' | 'maintenance'; kcalDelta: number; note: string }> {
  const every = Math.max(2, Math.round(opts?.breakEvery ?? 6));
  const breakWeeks = Math.max(1, Math.round(opts?.breakWeeks ?? 2));
  const delta = Math.round(opts?.deficitKcalDelta ?? -500);
  const total = Math.max(0, Math.round(deficitWeeks));
  const plan: Array<{ week: number; phase: 'deficit' | 'maintenance'; kcalDelta: number; note: string }> = [];
  let placed = 0;
  while (placed < total) {
    const block = Math.min(every, total - placed);
    for (let i = 0; i < block; i++) {
      placed++;
      plan.push({
        week: plan.length + 1,
        phase: 'deficit',
        kcalDelta: delta,
        note: `Дефицит ${delta > 0 ? '+' : ''}${delta} ккал`,
      });
    }
    // брейк нужен только если после него ещё остаётся дефицит
    if (placed < total) {
      for (let i = 0; i < breakWeeks; i++) {
        plan.push({
          week: plan.length + 1,
          phase: 'maintenance',
          kcalDelta: 0,
          note: 'Diet break: maintenance 2 нед (Trexler/Helms; MATADOR Byrne 2018)',
        });
      }
    }
  }
  return plan;
}
/** Сколько брейков попадёт в план (нужно сроку цели, чтобы совпасть с календарём). */
export function countDietBreaks(deficitWeeks: number, breakEvery = 6): number {
  const total = Math.max(0, Math.round(deficitWeeks));
  return total > 1 ? Math.floor((total - 1) / Math.max(2, Math.round(breakEvery))) : 0;
}
/**
 * Нужен ли refeed (1×/нед +25 % углей). Порог «низкого жира» разный для полов:
 * мужчины ~15 %, женщины ~24 % (Trexler/Helms). Неизвестные недели дефицита — это НЕ «не нужен».
 */
export function calcRefeedNeed(
  weeksInDeficit?: number,
  bodyFat?: number,
  ea?: number | null,
  sex: 'male' | 'female' = 'male',
): { needed: boolean; carbBoostPct: number; known: boolean; note: string } {
  const lowEA = ea != null && Number.isFinite(ea) && ea < 30;
  const known = typeof weeksInDeficit === 'number' && Number.isFinite(weeksInDeficit) && weeksInDeficit > 0;
  const weeks = known ? Math.round(weeksInDeficit as number) : null;
  const bf = typeof bodyFat === 'number' && Number.isFinite(bodyFat) ? bodyFat : null;
  const leanCutoff = sex === 'female' ? 24 : 15;
  const lean = bf != null && bf < leanCutoff;
  const longDeficit = weeks != null && weeks >= 6 && lean;
  const needed = longDeficit || lowEA;
  const boost = needed ? 25 : 0;
  let note: string;
  if (needed && longDeficit) {
    note = `Refeed 1×/нед +${boost}% углей: ${weeks} нед дефицита при жире ${bf}% <${leanCutoff}% (лептин/T3, Trexler)`;
  } else if (needed && lowEA) {
    note = `Refeed 1×/нед +${boost}% углей: EA ${ea} ккал/кг LBM <30 (низкая доступность энергии, RED-S)`;
  } else if (!known) {
    note = 'Недели в дефиците не указаны — refeed считается от ≥6 нед подряд при низком жире (м <15 %, ж <24 %)';
  } else if (bf == null) {
    note = 'Жир не известен — порог рефида не проверить (нужен % жира)';
  } else {
    note = `Refeed не нужен: ${weeks} нед дефицита, жир ${bf}% ≥${leanCutoff}%`;
  }
  return { needed, carbBoostPct: boost, known, note };
}

// ——— Carb / Sodium loading (Breno Melo / peak week) ———
// Аудит 2026-11: хаб печатал `note.split('—')[1]`, а в note нет «—» → оговорка молча исчезала.
// Предупреждение «проверь АД» (и атрибуция Breno Melo) считались и терялись. Теперь это отдельное
// поле `caveat`, которое UI обязан показать.
export function calcCarbLoading(
  weightKg: number,
  days: number,
  gPerKg?: number,
): { totalCarbG: number; dailyG: number; note: string; caveat: string } {
  const d = clamp(Number.isFinite(days) ? Math.round(days) : 1, 1, 3);
  const gpk = clamp(gPerKg ?? (d === 3 ? 10 : d === 2 ? 8 : 6), 5, 12);
  const w = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 80;
  const dailyG = Math.round(w * gpk);
  const totalCarbG = dailyG * d;
  const note = `${d}д × ${gpk}г/кг → ${dailyG}г/сут, всего ${totalCarbG}г (Breno Melo 10-12г/кг 1-3д taper)`;
  const caveat =
    'Пиковая неделя перед соревнованием, не повседневное питание: избыток углей сверх расхода откладывается жиром, «загрузка» работает только на фоне предшествующего истощения гликогена.';
  return { totalCarbG, dailyG, note, caveat };
}
export function calcSodiumLoading(
  weightKg: number,
  days: number,
  sodiumGPerDay?: number,
): { totalSodiumG: number; dailyG: number; note: string; caveat: string } {
  const d = clamp(Number.isFinite(days) ? Math.round(days) : 1, 1, 3);
  const dailyG = clamp(Number.isFinite(sodiumGPerDay) ? (sodiumGPerDay as number) : 5, 0, 10);
  const totalSodiumG = Math.round(dailyG * d * 10) / 10;
  return {
    totalSodiumG,
    dailyG,
    note: `Na ${dailyG}г/сут ×${d}д = ${totalSodiumG}г`,
    caveat:
      'Проверь АД: при гипертонии не >6 г/сут. Загрузка Na имеет смысл только как часть пиковой недели (с последующим сливом воды), а не как ежедневная норма.',
  };
}
// ——— Body comp projection + sensitivity (theontho) ———
export function calcBodyCompProjection(input: {
  weight: number;
  height: number;
  bodyFat: number;
  years: number;
  mode: 'hold_bf' | 'hold_weight' | 'hold_ffmi';
}): Array<{ year: number; weight: number; bodyFat: number; ffmi: number }> {
  const safeHeight = input.height > 0 && Number.isFinite(input.height) ? input.height : 175;
  const safeWeight = input.weight > 0 && Number.isFinite(input.weight) ? input.weight : 80;
  const safeBf = clamp(Number.isFinite(input.bodyFat) ? input.bodyFat : 15, 3, 60);
  const mode: 'hold_bf' | 'hold_weight' | 'hold_ffmi' =
    input.mode === 'hold_weight' || input.mode === 'hold_ffmi' ? input.mode : 'hold_bf';
  const years = Number.isFinite(input.years) ? clamp(Math.round(input.years), 0, 10) : 0;
  const hM = safeHeight / 100;
  const ffm0 = safeWeight * (1 - safeBf / 100);
  const ffmiFromFfm = (ffm: number) => ffm / (hM * hM) + 6.1 * (1.8 - hM);
  const ffmi0 = ffmiFromFfm(ffm0);
  const out: Array<{ year: number; weight: number; bodyFat: number; ffmi: number }> = [];
  for (let y = 0; y <= years; y++) {
    if (mode === 'hold_ffmi') {
      const ffmi = ffmi0;
      const ffm = (ffmi - 6.1 * (1.8 - hM)) * hM * hM;
      // Год 0 — текущий % жира как есть (даже 3–5%), далее пол 5% (не ниже)
      const bf = y === 0 ? safeBf : Math.max(5, Math.round((safeBf - y * 0.5) * 10) / 10);
      const weight = ffm / (1 - bf / 100);
      const wLow = Math.round(weight * 0.95 * 10) / 10,
        wHigh = Math.round(weight * 1.05 * 10) / 10;
      out.push({
        year: y,
        weight: Math.round(weight * 10) / 10,
        bodyFat: Math.round(bf * 10) / 10,
        ffmi: Math.round(ffmi * 10) / 10,
        weightLow: wLow,
        weightHigh: wHigh,
        ffmiLow: Math.round((ffmi - 0.6) * 10) / 10,
        ffmiHigh: Math.round((ffmi + 0.6) * 10) / 10,
      } as any);
      continue;
    }
    const prog = y <= 2 ? y * 0.4 : 0.8 + (y - 2) * 0.15;
    // Текущую композицию (y=0) не срезаем потолком 26.2 — иначе «сейчас» ≠ «год 0».
    let ffmi = y === 0 ? ffmi0 : Math.max(ffmi0, Math.min(ffmi0 + prog, 26.2));
    let ffm = (ffmi - 6.1 * (1.8 - hM)) * hM * hM;
    let weight: number, bf: number;
    if (mode === 'hold_bf') {
      bf = safeBf;
      weight = ffm / (1 - bf / 100);
    } else {
      weight = safeWeight;
      // hold_weight: фиксированный вес не позволяет FFMI вырасти так, чтобы жир упал ниже 5%;
      // подрезаем ffm и пересчитываем ffmi, чтобы ffmi оставался согласован с weight/bodyFat.
      const maxFfm = weight * 0.95;
      if (ffm > maxFfm) {
        ffm = maxFfm;
        ffmi = ffmiFromFfm(ffm);
      }
      bf = Math.max(5, (1 - ffm / weight) * 100);
    }
    const wLow = Math.round(weight * 0.9 * 10) / 10,
      wHigh = Math.round(weight * 1.1 * 10) / 10;
    out.push({
      year: y,
      weight: Math.round(weight * 10) / 10,
      bodyFat: Math.round(bf * 10) / 10,
      ffmi: Math.round(ffmi * 10) / 10,
      weightLow: wLow,
      weightHigh: wHigh,
      ffmiLow: Math.round((ffmi - 0.6) * 10) / 10,
      ffmiHigh: Math.round((ffmi + 0.6) * 10) / 10,
    } as any);
  }
  return out as any;
}
export function calcBeverageRank(
  totalLossMl: number,
  sodiumLossMg: number,
): Array<{ name: string; score: number; note: string }> {
  // rank by hydration index Maughan 2016 + Na
  const lossL = totalLossMl / 1000;
  const list = [
    { name: 'Вода', score: 1.0, note: `${Math.round(lossL * 1000)}мл, Na 0 — BHI 1.0 <60мин` },
    {
      name: 'Изотоник 500мг/л',
      score: lossL > 1 ? 1.3 : 1.1,
      note: `Na ${Math.round(sodiumLossMg)}мг, 500мг/л — BHI 1.1`,
    },
    { name: 'Изотоник 700мг/л', score: lossL > 1.5 ? 1.5 : 1.2, note: '700мг/л — BHI 1.3 жарко`' },
    { name: 'ORS 900мг/л', score: lossL > 2 ? 1.6 : 1.0, note: '900мг/л — BHI 1.5 риск' },
    { name: 'Молоко', score: 1.5, note: 'BHI 1.5 — казеин + Na' },
    { name: 'Кола', score: 0.9, note: 'BHI 0.9 — кофеин диурез' },
  ];
  return list.sort((a, b) => b.score - a.score);
}
export function calcLeafScore(answers: boolean[]): { score: number; risk: 'low' | 'moderate' | 'high'; note: string } {
  const score = answers.filter(Boolean).length * 2;
  const risk = score >= 8 ? 'high' : score >= 4 ? 'moderate' : 'low';
  const note =
    risk === 'high'
      ? 'LEAF ≥8 — высокий RED-S (Mountjoy)'
      : risk === 'moderate'
        ? 'LEAF 4-7 — умеренный'
        : 'LEAF <4 — низкий';
  return { score, risk, note };
}
// ——— TyG / FIB-4 wrappers already via calcTyG etc — exported above ———

// ═══════════ PRO v4 — Adaptive v3, CAT2, Sweat V2, MetS-добивка, DIAAS, NEAT/AT-range, One-answer ═══════════
// Источники: MacroFactor rolling-28д EMA, IOC REDs CAT2 2023, ACSM/Periard, Maughan BHI 2016,
// Kahn LAP 2005, Amato VAI 2010, FAO DIAAS 2013, Fothergill Biggest Loser 2016, IOM 2025.

/** Re-export PRO-каталога для UI без прямых импортов */
export {
  ACTIVITY_CATALOG_60,
  PROFESSION_PAL,
  DIAAS_TABLE,
  computePalFromActivity,
  parseWeeklyScheduleTextV2,
  estimateSweatRatePopulation,
  rankBeveragesV2,
};
export type { ProfessionKind };

/** V2-парсер расписания (RU+EN, км, ×) — обёртка для UI */
export function parseWeeklyScheduleTextPro(text: string): Array<{ key: string; hours: number }> | null {
  return parseWeeklyScheduleTextV2(text) ?? parseWeeklyScheduleText(text);
}

/** Честные MET-часы по PRO-каталогу 60 */
export function buildMetHoursPro(schedule: Array<{ key: string; hours: number }>): number {
  let sum = 0;
  for (const s of schedule) {
    if (!s || !Number.isFinite(s.hours)) continue;
    const m = (ACTIVITY_CATALOG_60 as any)[s.key]?.met ?? (MET_CATALOG as any)[s.key]?.met ?? 6;
    if (!Number.isFinite(m)) continue;
    sum += m * s.hours;
  }
  return Math.round(sum * 10) / 10;
}

// ——— Adaptive TDEE v3: rolling-28д EMA + требование плотности логов + range + rate-caps ———
export interface AdaptiveTDEEv3Result {
  tdee: number;
  tdeeNoAT: number;
  low: number;
  high: number;
  trend: number;
  r2: number;
  days: number;
  n: number;
  density: number;
  atKcal: number;
  confidence: 'low' | 'medium' | 'high';
  plateau: boolean;
  adherence: { logDays: number; weighIns: number; sufficient: boolean; note: string };
  targets: { maintain: number; mildCut: number; cut: number; bulk: number; leanBulk: number };
  emaSeries: Array<{ date: string; emaKg: number }>;
  note: string;
}
function emaOfWeights(pts: WeightPoint[], alpha = 0.25): Array<{ date: string; emaKg: number }> {
  const out: Array<{ date: string; emaKg: number }> = [];
  let ema = pts[0]?.kg ?? 0;
  for (let i = 0; i < pts.length; i++) {
    ema = i === 0 ? pts[i].kg : alpha * pts[i].kg + (1 - alpha) * ema;
    out.push({ date: pts[i].date, emaKg: Math.round(ema * 100) / 100 });
  }
  return out;
}
export function calcAdaptiveTDEEv3(params: {
  weightHistory: WeightPoint[];
  avgIntakeKcal: number;
  bodyFatPct?: number;
  goal?: 'cut' | 'maintain' | 'bulk' | 'health';
  intakeHistory?: Array<{ date: string; kcal: number }>;
  logDays?: number; // дней с логом питания в окне (MacroFactor требует ≥5/нед)
}): AdaptiveTDEEv3Result | null {
  const wh = (params.weightHistory || [])
    .filter(
      (p) =>
        p &&
        typeof p.date === 'string' &&
        Number.isFinite(Date.parse(p.date)) &&
        typeof p.kg === 'number' &&
        isFinite(p.kg) &&
        p.kg > 20 &&
        p.kg < 400,
    )
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (!wh || wh.length < 7) return null;
  const density = energyDensityPerKg(params.bodyFatPct, undefined);
  // rolling-28д окно (MacroFactor): берём до 28 точек, EMA-сглаживание воды
  const pts = wh.slice(-28);
  const emaSeries = emaOfWeights(pts);
  const emaPts = emaSeries.map((e) => ({ date: e.date, kg: e.emaKg }));
  const win = (n: number): { trend: number; r2: number; n: number; days: number } | null => {
    const s = emaPts.slice(-n);
    if (s.length < 3) return null;
    return calcTrendWithConfidence(s as any);
  };
  const cands = [win(7), win(14), win(21), win(28)].filter(Boolean) as Array<{
    trend: number;
    r2: number;
    n: number;
    days: number;
  }>;
  if (!cands.length) return null;
  const good = cands.filter((c) => c.r2 > 0.35).sort((a, b) => b.days - a.days);
  const best = good.length ? good[0] : cands.sort((a, b) => b.r2 - a.r2)[0];
  if (!best || best.days < 3 || best.n < 3) return null;
  let intake = params.avgIntakeKcal;
  if (Array.isArray(params.intakeHistory) && params.intakeHistory.length >= 5) {
    const needDays = best.days || 14;
    const winPts = pts.slice(-needDays);
    const whStart = winPts[0]?.date;
    const whEnd = winPts[winPts.length - 1]?.date;
    const inWindow = (params.intakeHistory as any[]).filter(
      (p: any) =>
        p &&
        typeof p.kcal === 'number' &&
        p.kcal > 500 &&
        p.kcal < 8000 &&
        (!whStart || !whEnd || !p.date || (p.date >= whStart && p.date <= whEnd)),
    );
    // Никакого fallback на intake вне окна веса: устаревшая еда не должна давать «текущий» TDEE.
    const sample = inWindow;
    if (sample.length >= Math.min(5, needDays - 1)) {
      intake = Math.round(sample.reduce((s: number, p: any) => s + p.kcal, 0) / sample.length);
    }
  }
  if (!Number.isFinite(intake) || intake <= 0) return null;
  const atKcal =
    best.trend < -0.15
      ? estimateAdaptiveThermogenesis({
          deficitKcal: Math.round((Math.abs(best.trend) * density) / 7),
          weeksInDeficit: Math.round(best.days / 7),
        })
      : 0;
  const tdeeNoAT = Math.round(intake - (best.trend * density) / 7);
  const tdee = Math.round(intake - (best.trend * density) / 7 - atKcal * 0.3);
  const low = Math.round(tdee * 0.88);
  const high = Math.round(tdee * 1.12); // DLW Westerterp
  let confidence: AdaptiveTDEEv3Result['confidence'] = 'low';
  if (best.r2 > 0.6 && best.n >= 10 && best.days >= 14) confidence = 'high';
  else if (best.r2 > 0.35) confidence = 'medium';
  const logDays = params.logDays ?? params.intakeHistory?.length ?? 0;
  // Взвешивания считаем по уникальным ДАТАМ и требуем календарный размах: 10 записей за 2 дня — не 10 дней.
  const weighIns = new Set(pts.map((p) => String(p.date).slice(0, 10))).size;
  const sufficient = logDays >= 10 && weighIns >= 10 && best.days >= 10 && best.r2 > 0.35;
  if (!sufficient && confidence === 'high') confidence = 'medium'; // MacroFactor: без плотности логов high нельзя
  const plateau = params.goal === 'cut' && best.trend > -0.12;
  // Rate-caps Helms: cut 0.5–1%/нед уже в целях; цели диапазоном
  const targets = {
    maintain: tdee,
    mildCut: Math.round(tdee - 250),
    cut: Math.round(tdee - 500),
    bulk: Math.round(tdee + 300),
    leanBulk: Math.round(tdee + 250),
  };
  const adherence = {
    logDays,
    weighIns,
    sufficient,
    note: sufficient
      ? `Логов достаточно (${logDays}д питания, ${weighIns} взвешиваний)`
      : `Нужно ≥10 логов питания + ≥10 взвешиваний за 28д (сейчас ${logDays}/${weighIns}) — иначе формула, не адаптив`,
  };
  const note = plateau
    ? `Плато сушки v3: тренд ${best.trend}кг/нед (EMA ${ruCount(pts.length, RU_POINTS)}, R²${best.r2}) — AT ${atKcal}ккал · ${adherence.note}`
    : `Adaptive v3: TDEE ~${tdee} [${low}–${high} DLW] тренд ${best.trend} R²${best.r2} EMA ${ruCount(pts.length, RU_POINTS)} · cut ${targets.cut}/ bulk ${targets.bulk} · ${adherence.note}`;
  return {
    tdee,
    tdeeNoAT,
    low,
    high,
    trend: best.trend,
    r2: best.r2,
    days: best.days,
    n: best.n,
    density,
    atKcal,
    confidence,
    plateau,
    adherence,
    targets,
    emaSeries,
    note,
  };
}

// ——— RED-S CAT2 PRO: Step1 LEAM-Q + EDE-Q, Step2 severity traffic-light, Step3 return-to-play ———
export function calcLeamScore(answers: boolean[]): { score: number; risk: 'low' | 'moderate' | 'high'; note: string } {
  const score = answers.filter(Boolean).length * 2; // 6 вопросов ×2 = 0–12 (Lundy LEAM-Q lite)
  const risk = score >= 8 ? 'high' : score >= 4 ? 'moderate' : 'low';
  return {
    score,
    risk,
    note:
      risk === 'high'
        ? 'LEAM ≥8 — высокий RED-S у мужчин (Lundy 2022)'
        : risk === 'moderate'
          ? 'LEAM 4–7 — умеренный'
          : 'LEAM <4 — низкий',
  };
}
export interface RedsCAT2Input {
  ea: number | null;
  sex: 'male' | 'female';
  leafScore?: number;
  leamScore?: number;
  edeScore?: number; // EDE-Q 0–6
  rmrRatio?: number;
  boneFlag?: boolean;
  menstrualFlag?: boolean;
  lowTestosterone?: boolean;
  lowBMD?: boolean;
  ferritinLow?: boolean;
  t3Low?: boolean;
}
export interface RedsCAT2Result {
  light: 'green' | 'yellow' | 'orange' | 'red';
  color: string;
  primary: number;
  secondary: number;
  flags: string[];
  note: string;
  returnToPlay: string;
}
export function calcRedsCAT2(input: RedsCAT2Input): RedsCAT2Result {
  let primary = 0;
  let secondary = 0;
  const flags: string[] = [];
  const leaCut = input.sex === 'female' ? 30 : 25;
  if (input.ea != null) {
    if (input.ea < leaCut) {
      primary += 1;
      flags.push(`LEA ${input.ea}<${leaCut} (primary)`);
    } else if (input.ea < (input.sex === 'female' ? 45 : 40)) {
      secondary += 1;
      flags.push('EA снижена (secondary)');
    }
  }
  // LEAF-Q — женский инструмент, LEAM-Q — мужской (Lundy 2022): не считаем чужой пол.
  if (input.sex === 'female' && typeof input.leafScore === 'number' && input.leafScore >= 8) {
    primary += 1;
    flags.push(`LEAF ${input.leafScore}≥8 (primary)`);
  } else if (input.sex === 'female' && typeof input.leafScore === 'number' && input.leafScore >= 4) {
    secondary += 1;
    flags.push('LEAF 4–7 (secondary)');
  }
  if (input.sex === 'male' && typeof input.leamScore === 'number' && input.leamScore >= 8) {
    primary += 1;
    flags.push(`LEAM ${input.leamScore}≥8 (primary)`);
  } else if (input.sex === 'male' && typeof input.leamScore === 'number' && input.leamScore >= 4) {
    secondary += 1;
    flags.push('LEAM 4–7 (secondary)');
  }
  if (typeof input.edeScore === 'number' && input.edeScore >= 4) {
    primary += 1;
    flags.push(`EDE-Q ${input.edeScore}≥4 (primary)`);
  } else if (typeof input.edeScore === 'number' && input.edeScore >= 2) {
    secondary += 1;
    flags.push('EDE-Q 2–4 (secondary)');
  }
  if (typeof input.rmrRatio === 'number' && input.rmrRatio < 0.9) {
    primary += 1;
    flags.push(`RMR ratio ${input.rmrRatio.toFixed(2)}<0.90 (primary)`);
  }
  if (input.menstrualFlag && input.sex === 'female') {
    primary += 1;
    flags.push('Аменорея >3мес (primary)');
  }
  // (LEAF-Q/LEAM-Q уже отфильтрованы по полу выше.)
  if (input.boneFlag) {
    primary += 1;
    flags.push('Стресс-перелом (primary)');
  }
  if (input.lowBMD) {
    primary += 1;
    flags.push('BMD T<−1 (primary)');
  }
  if (input.lowTestosterone && input.sex === 'male') {
    primary += 1;
    flags.push('Тесто низкое (primary M)');
  }
  if (input.ferritinLow) {
    secondary += 1;
    flags.push('Ферритин <30 (secondary)');
  }
  if (input.t3Low) {
    secondary += 1;
    flags.push('T3 низ (secondary)');
  }
  const score = primary * 2 + secondary;
  let light: RedsCAT2Result['light'] = 'green';
  if (primary >= 2 || score >= 6) light = 'red';
  else if (primary >= 1 || score >= 3) light = 'orange';
  else if (score >= 1) light = 'yellow';
  const color =
    light === 'red' ? '#ef4444' : light === 'orange' ? '#f97316' : light === 'yellow' ? '#f59e0b' : '#22c55e';
  const note =
    light === 'red'
      ? `🔴 CAT2 red: primary ${primary}, secondary ${secondary} — стоп спорт, к врачу (IOC CAT2)`
      : light === 'orange'
        ? `🟠 CAT2 orange: primary ${primary} — +300–500ккал/−EEE, контроль 2–4нед, врач`
        : light === 'yellow'
          ? `🟡 CAT2 yellow: мониторинг EA/LEAF, повтор через 4нед`
          : '🟢 CAT2 green — мониторинг';
  const returnToPlay =
    light === 'red'
      ? 'Отстранение до заключения врача (CAT2 Step3)'
      : light === 'orange'
        ? 'Ограничение объёма −30%, еженедельный вес/LEAF'
        : light === 'yellow'
          ? 'Полный допуск + мониторинг'
          : 'Полный допуск';
  return { light, color, primary, secondary, flags, note, returnToPlay };
}

// ——— Sweat V2: популяция + акклиматизация + BHI ———
export function calcSweatTestV2(input: {
  preKg?: number;
  postKg?: number;
  fluidL?: number;
  hours: number;
  sodiumMgPerL?: number;
  weightKg?: number;
  intensity?: 'easy' | 'moderate' | 'hard';
  environment?: 'cool' | 'temperate' | 'hot' | 'hot_humid';
  acclimated?: boolean;
}): {
  rateLPerH: number;
  measured: boolean;
  totalLossMl: number;
  elect: { sodiumMg: number; chlorideMg: number; potassiumMg: number; magnesiumMg: number };
  plan: ReturnType<typeof buildHydrationPlan>;
  rangeNote: string;
} | null {
  const sodium = input.sodiumMgPerL ?? 900;
  const accl = input.acclimated ? 0.6 : 1; // Periard: [Na] −40% при акклиматизации
  const sodiumAdj = Math.round(sodium * accl);
  if (typeof input.preKg === 'number' && typeof input.postKg === 'number' && typeof input.fluidL === 'number') {
    const r = calcSweatTest({
      preKg: input.preKg,
      postKg: input.postKg,
      fluidL: input.fluidL,
      hours: input.hours,
      sodiumMgPerL: sodiumAdj,
      weightKg: input.weightKg ?? 80,
    });
    if (!r) return null;
    return {
      ...r,
      measured: true as const,
      elect: { ...r.elect },
      rangeNote: `Измеренный (Baker): ${r.rateLPerH} л/ч · Na ${sodiumAdj}мг/л${input.acclimated ? ' (акклиматизация −40% Na)' : ''}`,
    };
  }
  const est = estimateSweatRatePopulation({
    intensity: input.intensity ?? 'moderate',
    environment: input.environment ?? 'temperate',
    weightKg: input.weightKg ?? 80,
    acclimated: input.acclimated,
  });
  const elect = calcSweatElectrolytes(est.rateLPerH * 1000 * input.hours, sodiumAdj);
  const plan = buildHydrationPlan(est.rateLPerH, input.hours, sodiumAdj, input.weightKg ?? 80);
  return {
    rateLPerH: est.rateLPerH,
    measured: false,
    totalLossMl: Math.round(est.rateLPerH * 1000 * input.hours),
    elect,
    plan,
    rangeNote: `${est.note} · Na ${sodiumAdj}мг/л`,
  };
}
export function calcBeverageRankV2(
  totalLossMl: number,
  sodiumLossMg: number,
  durationH = 1,
): Array<{ name: string; bhi: number; score: number; note: string }> {
  return rankBeveragesV2(
    totalLossMl / 1000,
    durationH,
    Math.round(sodiumLossMg / Math.max(0.2, totalLossMl / 1000)),
  ).map((b) => ({ name: b.name, bhi: b.bhi, score: b.score, note: b.note }));
}

// ——— MetS-добивка PRO ———
export const calcTGHDLWrap = calcTG_HDL;
export function calcLAPWrap(waistCm: number, tgMgDl?: number, sex: 'male' | 'female' = 'male'): number | null {
  return calcLAP(waistCm, tgMgDl, sex);
}
export function calcVAIWrap(p: {
  waistCm: number;
  bmi: number;
  tgMgDl?: number;
  hdlMgDl?: number;
  sex: 'male' | 'female';
}): number | null {
  return calcVAI(p as any);
}
export function calcFMIWrap(weight: number, bodyFat: number, height: number): number | null {
  const fatMass = weight * (bodyFat / 100);
  return calcFMI(fatMass, height);
}
/** Алко-хроника: units/нед → FLI/EA/HOMA-связка (WHO порог 14 units/нед) */
export function calcAlcoholChronic(
  alcoholGPerDay?: number,
  daysPerWeek?: number,
): { unitsPerWeek: number; risk: 'low' | 'moderate' | 'high' | 'unknown'; note: string; known: boolean } {
  const g = Number.isFinite(alcoholGPerDay) ? Math.max(0, alcoholGPerDay as number) : 0;
  // Аудит 2026-11: при g>0 и днях=0 движок печатал «0 units/нед — хроника низкая», хотя
  // человек только что ввёл дозу. Теперь «дни не указаны» — это отсутствие данных, а не «низко».
  const daysKnown = typeof daysPerWeek === 'number' && Number.isFinite(daysPerWeek) && daysPerWeek > 0;
  const d = Math.max(0, Math.min(7, daysKnown ? (daysPerWeek as number) : 0));
  const gramsPerWeek = Math.round(g * d);
  const units = Math.round((gramsPerWeek / 8) * 10) / 10; // UK unit 8г
  if (g > 0 && !daysKnown) {
    return {
      unitsPerWeek: 0,
      risk: 'unknown',
      known: false,
      note: `Укажи «Дней/нед с алко» — без них хроника не считается (units = г × дни / 8)`,
    };
  }
  const risk = units >= 14 ? 'high' : units >= 7 ? 'moderate' : 'low';
  const note =
    risk === 'high'
      ? `Алко-хроника ${units} units/нед (${gramsPerWeek}г этанола) ≥14 units — UK CMO 2016: FLI↑, MPS↓, сон↓, EA↓ (Suter + Bedogni)`
      : risk === 'moderate'
        ? `Алко ${units} units/нед (${gramsPerWeek}г) — граница (UK CMO ≤14/нед), ≤1б/нед без трени`
        : `Алко-хроника низкая: ${units} units/нед (${gramsPerWeek}г)`;
  return { unitsPerWeek: units, risk, note, known: true };
}

// ——— Белок DIAAS PRO + возраст 60+ ———
export function calcProteinTimingPro(
  totalProteinG: number,
  weightKg: number,
  mealsPerDay = 4,
  proteinSource: string = 'mixed',
  age = 30,
): {
  perMeal: number;
  perMealGPerKg: number;
  leucinePerMeal: number;
  leucThreshold: number;
  ceiling: number;
  preSleepG: number;
  diaas: number;
  note: string;
} {
  const totalG = Number.isFinite(totalProteinG) && totalProteinG > 0 ? totalProteinG : 0;
  const weightN = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0;
  const mealsN = Number.isFinite(mealsPerDay) ? clamp(Math.round(mealsPerDay), 1, 10) : 4;
  const ageN = Number.isFinite(age) ? age : 30;
  const srcCandidate =
    typeof proteinSource === 'string' && Object.prototype.hasOwnProperty.call(DIAAS_TABLE, proteinSource)
      ? (DIAAS_TABLE as any)[proteinSource]
      : undefined;
  const src = srcCandidate ?? (DIAAS_TABLE as any).mixed;
  const aged = ageN >= 60; // анаболическая резистентность: 0.60г/кг/приём (Moore 2015)
  const perMeal = totalG > 0 ? Math.round(totalG / mealsN) : 0;
  const perMealRaw = weightN > 0 ? Math.round((perMeal / weightN) * 100) / 100 : 0;
  const perMealGPerKg = Number.isFinite(perMealRaw) ? perMealRaw : 0;
  const leucineRaw = Math.round(perMeal * src.leucPerG * 10) / 10;
  const leucinePerMeal = Number.isFinite(leucineRaw) ? leucineRaw : 0;
  const leucThreshold = 2.5;
  const ceiling = aged ? 0.6 : 0.55;
  const preSleepG = weightN >= 90 ? 40 : 35;
  const over = perMealGPerKg > ceiling;
  const note =
    leucinePerMeal >= leucThreshold && !over
      ? `MPS ок PRO (${leucinePerMeal}г leuc DIAAS ${src.diaas}, ${perMealGPerKg}г/кг ≤${ceiling}) — ${src.label}`
      : over
        ? `Перебор ${perMealGPerKg}г/кг >${ceiling} waste — ${mealsN + 1} приёмов по ~${Math.round(totalG / (mealsN + 1))}г · ${src.label}`
        : `Мало leuc ${leucinePerMeal}г <${leucThreshold}г — ${src.label}, бленд/сыворотка`;
  return { perMeal, perMealGPerKg, leucinePerMeal, leucThreshold, ceiling, preSleepG, diaas: src.diaas, note };
}

// ——— NEAT V2 (профессия) + AT-range + reverse-auto ———
export function calcNEATPro(input: {
  weight: number;
  profession?: ProfessionKind;
  standingHours?: number;
  fidgetLevel?: 1 | 2 | 3;
  steps?: number;
  height?: number;
}): {
  sitting: number;
  standing: number;
  fidget: number;
  walking: number;
  profession: number;
  total: number;
  note: string;
} {
  const prof =
    input.profession && PROFESSION_PAL[input.profession]
      ? Math.round((PROFESSION_PAL[input.profession] - 1.4) * 1800)
      : 120;
  const standing = Math.round((input.standingHours ?? 0) * 40);
  const fidget = input.fidgetLevel === 3 ? 90 : input.fidgetLevel === 1 ? -40 : 0;
  const walking = input.steps ? Math.round(input.steps * 0.04 * (input.weight / 70)) : 0;
  const sitting = Math.max(80, prof);
  const total = Math.max(80, sitting + standing + fidget + walking);
  return {
    sitting,
    standing,
    fidget,
    walking,
    profession: prof,
    total,
    note: `NEAT PRO Levine+FAO: профессия ${prof} + стоя +${standing} + fidget ${fidget} + ходьба ${walking} = ${total}ккал`,
  };
}
/**
 * AT диапазоном 5–15% (MacroBalanceLab) с явным выходом за полосу.
 *
 * 26 сен 2026 (E0.5): БЫЛО
 *   const mid = Math.max(base, Math.round((low + high) / 2 * 0.4));
 *   return { ..., mid: Math.min(high, mid) ... }
 * Два дефекта:
 *   1) `/2 * 0.4` — середина полосы 5–15% TDEE равна 10% TDEE, а не 4%. При base = 0
 *      точечная оценка (4%) оказывалась НИЖЕ собственной нижней границы полосы (5%) —
 *      визуальный блок показывал «оценка AT» вне диапазона, который сам же объявил.
 *   2) `Math.min(high, mid)` МОЛЧА обрезал реальную адаптацию, если она выше 15%
 *      (голодная диета/ACWR выше нормы). Сигнал «AT выше полосы» — самый ценный
 *      для пользователя, и он исчезал.
 * СТАЛО: точка = середина полосы (10% TDEE) или база, если она выше; выход за полосу
 * помечается флагом `aboveBand` и попадает в текст заметки.
 */
export function calcATRange(input: {
  tdee: number;
  deficitKcal?: number;
  weeksInDeficit?: number;
  weightLostKg?: number;
}): { low: number; mid: number; high: number; persistent: number; aboveBand: boolean; note: string } {
  const base = estimateAdaptiveThermogenesis({
    deficitKcal: input.deficitKcal,
    weeksInDeficit: input.weeksInDeficit,
    weightLostKg: input.weightLostKg,
  });
  const low = Math.round(Math.max(0, input.tdee * 0.05));
  const high = Math.round(input.tdee * 0.15);
  const bandMid = Math.round((low + high) / 2); // 10% TDEE — середина ПОЛОСЫ
  const est = Math.max(base, bandMid);
  const aboveBand = base > high;
  const mid = Math.min(est, high); // для отрисовки ВНУТРИ полосы
  const persistent = (input.weeksInDeficit ?? 0) >= 12 ? Math.round(mid * 0.6) : 0; // Fothergill: часть держится годами
  const note =
    `AT диапазон 5–15% TDEE: ${low}–${high}ккал, оценка ${mid}` +
    (aboveBand ? ` (адаптация по факту ${base}ккал ВЫШЕ полосы — не обрезаем)` : ` (середина полосы ${bandMid}ккал)`) +
    // 26 сен 2026 (E0.9): «Biggest Loser» — это прозвище ИССЛЕДОВАНИЯ (Fothergill,
    // Metabolic Adaptation to Weight Loss, 2016), а не название настройки или ключа
    // хранилища. Пользователю прозвище ничего не сообщает, поэтому в UI оставляем
    // фамилию и год; в коде ссылка на конкретную работу сохранена.
    `${persistent ? ` · персистентная часть ~${persistent}ккал (Fothergill, 2016)` : ''} (Trexler)`;
  return { low, mid, high, persistent, aboveBand, note };
}
/** Reverse-auto: шаг по trend (а не фикс +100) */
export function calcReverseDietAuto(
  currentKcal: number,
  targetKcal: number,
  trendKgPerWeek = 0,
): Array<{ week: number; kcal: number; note: string }> {
  const step = trendKgPerWeek < -0.3 ? 150 : trendKgPerWeek > 0.2 ? 60 : 100; // быстрый набор — медленнее
  return reverseDietPlan(currentKcal, targetKcal, step, 7);
}

// ——— Goal timeline V2: rate-caps Helms + diet-break вставка ———
/**
 * Срок цели. С diet-break считается по той же схеме, что и календарь `buildDietBreakPlan`:
 * 2 нед maintenance каждые 6 нед дефицита, и эти недели **полностью** добавляются к сроку.
 * Было: `withDietBreaks` брал брейк каждые 8 нед и «стоил» 35 % своей длины — срок цели и
 * напечатанный план диеты не сходились, и человек планировал недели, которых в плане нет.
 */
export function calcGoalTimelineV2(input: {
  weight: number;
  targetWeight: number;
  tdee: number;
  bodyFat?: number;
  withDietBreaks?: boolean;
}): {
  days: number;
  kcalDiff: number;
  weeks: number;
  rateNote: string;
  note: string;
  model: string;
  deficitWeeks: number;
  breakWeeks: number;
  breaks: number;
} | null {
  const base = calcGoalTimeline(input as any);
  if (!base) return null;
  if (base.days <= 0 || base.model === 'done') {
    return {
      days: 0,
      kcalDiff: base.kcalDiff,
      weeks: 0,
      rateNote: 'Цель достигнута (±0.2 кг)',
      note: `${base.note} · Цель достигнута (±0.2 кг)`,
      model: `${(base as any).model} + Helms caps`,
      deficitWeeks: 0,
      breakWeeks: 2,
      breaks: 0,
    };
  }
  const diff = input.targetWeight - input.weight;
  const pctPerWeek = (Math.abs(diff) / input.weight / (base.days / 7)) * 100;
  const capNote =
    diff < 0
      ? pctPerWeek > 1
        ? '⚠ >1%/нед — агрессивно, LBM-риск (Helms: 0.5–1%)'
        : 'Темп 0.5–1%/нед ок (Helms)'
      : pctPerWeek > 0.5
        ? '⚠ >0.5%/нед — жир-набор (Helms: 0.25–0.5%)'
        : 'Темп 0.25–0.5%/нед ок (Helms)';
  const deficitWeeks = Math.max(0, Math.round(base.days / 7));
  const breakWeeks = 2;
  let days = base.days;
  let extra = '';
  let breaks = 0;
  if (input.withDietBreaks) {
    breaks = countDietBreaks(deficitWeeks, 6);
    if (breaks > 0) {
      days += breaks * breakWeeks * 7;
      extra = ` · diet-break +${breaks * breakWeeks}нед (${breaks}×${breakWeeks}нед каждые 6нед дефицита)`;
    }
  }
  return {
    days: Math.round(days),
    kcalDiff: base.kcalDiff,
    weeks: Math.round(days / 7),
    rateNote: capNote,
    note: `${base.note}${extra} · ${capNote}`,
    model: `${(base as any).model} + Helms caps`,
    deficitWeeks,
    breakWeeks,
    breaks,
  };
}

// ——— One-answer PRO + diff сценариев + беременность ———
/**
 * Срок до цели — это ВВОД, а не украшение.
 *
 * Было: поле «Недель до цели» сохранялось в снапшот и не участвовало ни в одном расчёте.
 * Теперь срок сравнивается с темпом, который даёт план ккал: пользователь видит, реально ли
 * успеть, сколько ккал не хватает и какой срок соответствует плану.
 */
export function calcDeadlineFeasibility(input: {
  weight: number;
  targetWeight: number;
  weeks: number;
  tdee: number;
  plannedKcal: number;
  bodyFat?: number;
}): {
  diffKg: number;
  needRate: number;
  needDeficitKcal: number;
  plannedRate: number;
  plannedDeficitKcal: number;
  verdict: 'met' | 'on-track' | 'too-slow' | 'too-fast' | 'wrong-direction';
  note: string;
} | null {
  const weeks = Math.round(input.weeks);
  if (!Number.isFinite(weeks) || weeks <= 0) return null;
  if (
    ![input.weight, input.targetWeight, input.tdee, input.plannedKcal].every(
      (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
    )
  ) {
    return null;
  }
  const diffKg = Math.round((input.weight - input.targetWeight) * 10) / 10; // + = худеть
  const density = energyDensityPerKg(input.bodyFat, input.weight);
  const needRate = diffKg / weeks; // кг/нед, + = похудение
  const needDeficitKcal = Math.round((needRate * density) / 7); // ккал/сут, + = дефицит
  const plannedDeficitKcal = Math.round(input.tdee - input.plannedKcal); // + = дефицит
  const plannedRate = Math.round(((plannedDeficitKcal * 7) / density) * 100) / 100;
  const fmtKcal = (v: number) => `${v >= 0 ? '−' : '+'}${Math.abs(v)} ккал/сут`;
  const r2 = (v: number) => Math.abs(v).toFixed(2);
  const base = { diffKg, needRate, needDeficitKcal, plannedRate, plannedDeficitKcal };
  if (Math.abs(diffKg) < 0.5) {
    return {
      ...base,
      verdict: 'met',
      note: `Вес уже на цели (±0.5 кг): срок не нужен, держи поддержание ${input.tdee} ккал.`,
    };
  }
  const pctPerWeek = (Math.abs(needRate) / input.weight) * 100;
  const capNote =
    pctPerWeek > (diffKg > 0 ? 1 : 0.5)
      ? ` ⚠️ ${pctPerWeek.toFixed(2)}%/нед выше нормы (${diffKg > 0 ? '0.5–1' : '0.25–0.5'}%/нед, Helms) — так теряется мышца/набирается жир.`
      : '';
  if (diffKg * plannedDeficitKcal <= 0) {
    const planState =
      Math.abs(plannedDeficitKcal) < 1
        ? 'на поддержании (0 ккал/сут)'
        : plannedDeficitKcal > 0
          ? `в дефиците ${Math.abs(plannedDeficitKcal)} ккал/сут`
          : `в профиците ${Math.abs(plannedDeficitKcal)} ккал/сут`;
    return {
      ...base,
      verdict: 'wrong-direction',
      note: `Цель — ${diffKg > 0 ? 'похудеть' : 'набрать'} ${r2(Math.abs(diffKg))} кг, а план ${planState}: срок так не выполнить. Переключи цель.`,
    };
  }
  const ratio = Math.abs(needRate) / Math.max(1e-6, Math.abs(plannedRate));
  if (ratio > 1.15) {
    const suggestWeeks = Math.max(1, Math.ceil(Math.abs(diffKg) / Math.max(0.05, Math.abs(plannedRate))));
    return {
      ...base,
      verdict: 'too-slow',
      note: `До ${diffKg > 0 ? '−' : '+'}${r2(diffKg)} кг за ${weeks} нед нужно ${fmtKcal(needDeficitKcal)} (${r2(needRate)} кг/нед), а план даёт ${fmtKcal(plannedDeficitKcal)} (${r2(plannedRate)} кг/нед). Не успеешь: сдвинь срок до ~${suggestWeeks} нед или добавь ~${Math.abs(needDeficitKcal - plannedDeficitKcal)} ккал к ${plannedDeficitKcal > 0 ? 'дефициту' : 'профициту'}.${capNote}`,
    };
  }
  if (ratio < 0.85) {
    return {
      ...base,
      verdict: 'too-fast',
      note: `План быстрее срока: ${fmtKcal(plannedDeficitKcal)} (${r2(plannedRate)} кг/нед) дойдёшь за ~${Math.max(1, Math.ceil(Math.abs(diffKg) / Math.max(0.05, Math.abs(plannedRate))))} нед, а не за ${weeks}. Если срок жёсткий — ослабь план до ${fmtKcal(needDeficitKcal)}.${capNote}`,
    };
  }
  return {
    ...base,
    verdict: 'on-track',
    note: `Срок реальный: план ${fmtKcal(plannedDeficitKcal)} (${r2(plannedRate)} кг/нед) ≈ нужные ${fmtKcal(needDeficitKcal)} (${r2(needRate)} кг/нед).${capNote}`,
  };
}

export function pregnancyAdd(input: MetabolicInput): number {
  // Беременность/лактация — только женский профиль; мужской пол или битый trimester дают 0.
  if (input.sex !== 'female') return 0;
  const tri = (input as any).trimester;
  const trimester = tri === 1 || tri === 2 || tri === 3 ? tri : undefined;
  const lac = (input as any).lactating;
  const lactating = lac === 'exclusive' || lac === 'mixed' ? lac : null;
  return pregnancyTDEEAdd({ trimester, lactating });
}
export interface OneAnswerPro {
  tdee: number;
  low: number;
  high: number;
  water: number;
  ea: number | null;
  tdeeSource: 'adaptive-v3' | 'formula';
  targets: { maintain: number; mildCut: number; cut: number; bulk: number };
  note: string;
}
export function buildOneAnswerPro(params: {
  formulaTDEE: number;
  adaptiveV3?: AdaptiveTDEEv3Result | null;
  waterMl: number;
  ea: number | null;
  pregnancyAddKcal?: number;
}): OneAnswerPro {
  const tdeeBase = params.adaptiveV3?.tdee ?? params.formulaTDEE;
  // Беременность/лактация добавляются только к формуле: adaptive-v3 — это ИЗМЕРЕННЫЙ TDEE
  // по весу и фактическому приёму, там добавка уже «внутри» (иначе +340 считались дважды).
  const pregAdd = params.adaptiveV3 ? 0 : (params.pregnancyAddKcal ?? 0);
  const tdee = tdeeBase + pregAdd;
  const low = Math.round(tdee * 0.88);
  const high = Math.round(tdee * 1.12);
  const targets = {
    maintain: tdee,
    mildCut: Math.round(tdee - 250),
    cut: Math.round(tdee - 500),
    bulk: Math.round(tdee + 300),
  };
  return {
    tdee,
    low,
    high,
    water: params.waterMl,
    ea: params.ea,
    tdeeSource: params.adaptiveV3 ? 'adaptive-v3' : 'formula',
    targets,
    note: `TDEE ${tdee} [${low}–${high} DLW] via ${params.adaptiveV3 ? `adaptive-v3 R²${params.adaptiveV3.r2} ${params.adaptiveV3.confidence} · ${TDEE_ALREADY_ADAPTED_NOTE}` : `формула${pregAdd ? ` + ${pregAdd} ккал (беременность/лактация, IOM)` : ''} · ${PONTZER_FORMULA_NOTE}`} · cut ${targets.cut} / bulk ${targets.bulk}`,
  };
}
export function diffMetabolicSnapshots(
  a: Record<string, any>,
  b: Record<string, any>,
): Array<{ key: string; a: any; b: any; delta: number | null }> {
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
  const out: Array<{ key: string; a: any; b: any; delta: number | null }> = [];
  const scalar = (v: unknown) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
  for (const k of keys) {
    if (typeof a[k] === 'number' && typeof b[k] === 'number') {
      const d = Math.round((b[k] - a[k]) * 100) / 100;
      if (d !== 0) out.push({ key: k, a: a[k], b: b[k], delta: d });
    } else if (JSON.stringify(a[k]) !== JSON.stringify(b[k]) && (scalar(a[k]) || scalar(b[k]))) {
      // Аудит 2026-11: булевы переключатели (ААС, креатин, акклиматизация, пот-режим)
      // раньше не попадали в diff вовсе — сравнение «до/после» их молча пропускало.
      // Объекты (анкеты LEAF/LEAM, список сценариев) по-прежнему не мусорят diff.
      out.push({ key: k, a: a[k], b: b[k], delta: null });
    }
  }
  // Аудит 2026-11: раньше здесь стоял `.slice(0, 24)` — при >24 изменениях сравнение молча
  // обрезалось, а заголовок «Δ (24 полей)» выдавал обрезанное число за полное. Теперь движок
  // отдаёт ВСЁ, а ограничение рендера (24 строки + «ещё N») живёт в UI и подписано.
  return out;
}
