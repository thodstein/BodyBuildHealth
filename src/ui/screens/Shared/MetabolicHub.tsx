/** MetabolicHub.tsx — единый хаб Метаболики PRO v5.
 *
 *  Структура (аудит 2026-11): режим → сводка → «чего не хватает» → мастер из
 *  4 шагов → сгруппированные калькуляторы → действия. Ввод больше не перемешан
 *  с результатами: все поля живут в мастере, все ответы — под селектором.
 *
 *  Вода · Шаги · КБЖУ · Жир · StressLoad · Кровь · EA · Алко · Белок · Поиск ·
 *  NEAT · AT · Thyroid/HOMA · Пот · MetS · Diet break — один снапшот, натурал/ААС.
 *  PRO: Adaptive v3 rolling-28д EMA + MET-60 + профессия + CAT2 + LEAM/EDE-Q +
 *  BHI + TG/HDL/LAP/VAI/FMI + DIAAS + AT-range + reverse-auto + IOM беременность.
 *  Evidence A/B/C/E бейджи + DLW band ±12% Westerterp.
 *  Канон — Питание, алиас — Тренировки/Интеллект.
 */
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  calcWater,
  calcSteps,
  calcKBJU,
  calcBodyFat,
  calcStressLoad,
  calcHematology,
  calcEnergyAvailability,
  calcAlcohol,
  calcMaintenanceFinder,
  calcAdaptiveThermogenesis,
  calcThyroidImpact,
  calcHomaIRWrap,
  IR_MARKERS_SHARED_INPUT_NOTE,
  calcLipid,
  calcFLIWrap,
  checkPSMFWrap,
  calcMenstrualWater,
  calcFiberSplit,
  calcLBMPreservation,
  calcTyG,
  calcMetSWrapper,
  calcFIB4,
  calcAPRI,
  calcQUICKI,
  calcWHtR,
  calcABSI,
  calcBAI,
  calcCaffeineCurve,
  buildDietBreakPlan,
  calcRefeedNeed,
  calcCarbLoading,
  calcSodiumLoading,
  calcBodyCompProjection,
  calcLeafScore,
  calcAdaptiveTDEEv3,
  calcLeamScore,
  calcRedsCAT2,
  calcSweatTestV2,
  calcBeverageRankV2,
  calcTGHDLWrap,
  calcLAPWrap,
  calcVAIWrap,
  calcFMIWrap,
  calcAlcoholChronic,
  calcProteinTimingPro,
  calcNEATPro,
  calcATRange,
  calcReverseDietAuto,
  calcGoalTimelineV2,
  calcDeadlineFeasibility,
  weeklyExerciseEnergy,
  buildOneAnswerPro,
  diffMetabolicSnapshots,
  parseWeeklyScheduleTextPro,
  buildMetHoursPro,
  pregnancyAdd,
  calcPALPro,
  AAS_EXPERIMENTAL_NOTE,
  type MetabolicInput,
} from '../../../engines/metabolic-hub.engine';
import { boerLeanBodyMass, bmrMethodLabel } from '../../../core/metabolic-constants';
import { ACTIVITY_CATALOG_60, PROFESSION_PAL } from '../../../core/activity-catalog';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { db } from '../../../core/db';
import { getWeightLog } from '../../../engines/profile-store';
import { getNutritionV2Data } from '../../../core/nutrition-v2-data';
import { readDiaryV2, onDiaryChangeV2 } from '../NutritionScreen_parts/diary-storage-v2';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { ruCount, RU_OBSERVATIONS, RU_FORECASTS } from '../../../engines/ru-plural';
import { toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { mhAlpha, mhColor } from './metabolic-palette';
import { PopupSelect, PopupNumber } from '../SRCBBScreen_parts/TrainingPopups';
import {
  printPlanHtml,
  shareOrCopyText,
  downloadCoachFile,
} from '../NutritionScreen_parts/IndividualPlan/planner-day-print';
import {
  MH_CARD,
  MhSection,
  MhGrid,
  MhNum,
  MhToggle,
  MhTile,
  MhBar,
  MhEmaChart,
  MhRename,
} from './metabolic-hub.parts';
import { ExplainButton } from '../TrainingScreen_parts/StudioExplainSheet';
import { StudioMetabolicWhatIfCard } from '../TrainingScreen_parts/StudioMetabolicWhatIfCard';

const CARD: React.CSSProperties = MH_CARD;

type Mode =
  | 'water'
  | 'steps'
  | 'kbju'
  | 'fat'
  | 'cortisol'
  | 'hematology'
  | 'ea'
  | 'alcohol'
  | 'protein'
  | 'maintenance'
  | 'neat'
  | 'at'
  | 'thyroid'
  | 'sweat'
  | 'mets'
  | 'break';
const MODE_DEFS: Array<{
  m: Mode;
  label: string;
  icon: string;
  desc: string;
  accent: string;
  hint: string;
  evidence: string;
}> = [
  {
    m: 'water',
    label: 'Вода',
    icon: '💧',
    desc: 'Суточная норма',
    accent: 'var(--mh-sky, #38bdf8)',
    hint: 'IOM 35/33/30 + Baker Na/Cl/K/Mg',
    evidence: 'A (EFSA/IOM) + B (Baker)',
  },
  {
    m: 'steps',
    label: 'Шаги',
    icon: '👟',
    desc: 'Сколько шагов до цели',
    accent: 'var(--mh-success, #22c55e)',
    hint: 'FAO PAL 1.40-1.95 + MET → TDEE DLW ±12%',
    evidence: 'B (FAO/Levine) + C (DLW)',
  },
  {
    m: 'kbju',
    label: 'КБЖУ',
    icon: '🍽',
    desc: 'Калории и макро',
    accent: 'var(--mh-warning, #f59e0b)',
    hint: 'Helms/ISSN + TEF инфо + лютеин + thyroid',
    evidence: 'A (Helms/ISSN) B (Westerterp)',
  },
  {
    m: 'fat',
    label: 'Жир',
    icon: '🧬',
    desc: '% жира, FFMI',
    accent: 'var(--mh-violet, #a78bfa)',
    hint: 'Navy/JP/Durnin/BIA + FFMI 26.2 Helms',
    evidence: 'B (Hodgdon/JP)',
  },
  {
    m: 'cortisol',
    label: 'Stress',
    icon: '🧠',
    desc: 'Stress Load',
    accent: 'var(--mh-rose, #f43f5e)',
    hint: 'Screening SLI 0-100 (не кортизол)',
    evidence: 'E (эвристика) ⚠️',
  },
  {
    m: 'hematology',
    label: 'Кровь',
    icon: '🩸',
    desc: 'Гематокрит',
    accent: 'var(--mh-danger, #ef4444)',
    hint: 'ESC 48/51/54 + донация',
    evidence: 'B (ESC/ASA)',
  },
  {
    m: 'ea',
    label: 'EA',
    icon: '🔋',
    desc: 'Energy Avail.',
    accent: 'var(--mh-cyan, #06b6d4)',
    hint: 'IOC RED-S: (EI-EEE)/FFM net',
    evidence: 'A (Loucks/Mountjoy)',
  },
  {
    m: 'alcohol',
    label: 'Алко',
    icon: '🍺',
    desc: 'Этанол',
    accent: 'var(--mh-orange, #f97316)',
    hint: 'Suter 15% TEF + блок жира',
    evidence: 'C (Suter)',
  },
  {
    m: 'protein',
    label: 'Белок',
    icon: '🥚',
    desc: 'Лейцин и приёмы',
    accent: 'var(--mh-lime, #84cc16)',
    hint: 'Morton 0.40г/кг + pre-sleep 35г',
    evidence: 'A (Morton/Res)',
  },
  {
    m: 'maintenance',
    label: 'Поиск нормы',
    icon: '🎯',
    desc: 'TDEE по факту',
    accent: 'var(--mh-yellow, #eab308)',
    hint: 'Hall density + AT Trexler → TDEE',
    evidence: 'A (Hall) B (Trexler)',
  },
  {
    m: 'neat',
    label: 'NEAT',
    icon: '🪑',
    desc: 'Бытовая активность',
    accent: 'var(--mh-teal, #14b8a6)',
    hint: 'Levine 2002: стоя/fidget/ходьба',
    evidence: 'B (Levine)',
  },
  {
    m: 'at',
    label: 'AT',
    icon: '🔥',
    desc: 'Адаптация',
    accent: 'var(--mh-orange, #f97316)',
    hint: 'Trexler AT + MATADOR reverse',
    evidence: 'B (Trexler/Byrne)',
  },
  {
    m: 'thyroid',
    label: 'Щитовидка',
    icon: '🦋',
    desc: 'Thyroid/HOMA',
    accent: 'var(--mh-violet-strong, #8b5cf6)',
    hint: 'Kim FT4 + HOMA-IR Wallace',
    evidence: 'B (Kim/Wallace)',
  },
  {
    m: 'sweat',
    label: 'Пот',
    icon: '💦',
    desc: 'Пот-тест',
    accent: 'var(--mh-cyan, #06b6d4)',
    hint: 'Baker sweat rate + электролиты + бутылки',
    evidence: 'B (Baker/ACSM)',
  },
  {
    m: 'mets',
    label: 'MetS',
    icon: '🧪',
    desc: 'Метабол. синдром',
    accent: 'var(--mh-rose, #f43f5e)',
    hint: 'TyG + MetS ATP3 + FIB-4 + QUICKI',
    evidence: 'B (Bedogni)',
  },
  {
    m: 'break',
    label: 'Diet break',
    icon: '🔄',
    desc: 'Refeed / MATADOR',
    accent: 'var(--mh-violet-strong, #8b5cf6)',
    hint: 'MATADOR + refeed',
    evidence: 'B (Byrne/Trexler)',
  },
];

/** Группы калькуляторов — чтобы 16 режимов не были одной стеной пилюль. */
const MODE_GROUPS: Array<{ id: string; title: string; icon: string; accent: string; modes: Mode[] }> = [
  {
    id: 'energy',
    title: 'Энергия',
    icon: '⚡',
    accent: 'var(--mh-success, #22c55e)',
    modes: ['maintenance', 'steps', 'neat', 'at', 'break'],
  },
  {
    id: 'body',
    title: 'Тело и вода',
    icon: '💧',
    accent: 'var(--mh-sky, #38bdf8)',
    modes: ['water', 'fat', 'sweat', 'hematology'],
  },
  {
    id: 'food',
    title: 'Питание',
    icon: '🍽',
    accent: 'var(--mh-warning, #f59e0b)',
    modes: ['kbju', 'protein', 'alcohol'],
  },
  {
    id: 'health',
    title: 'Здоровье',
    icon: '🩺',
    accent: 'var(--mh-rose, #f43f5e)',
    modes: ['ea', 'cortisol', 'thyroid', 'mets'],
  },
];
const GROUP_OF: Record<Mode, string> = MODE_GROUPS.reduce(
  (acc, g) => {
    for (const m of g.modes) acc[m] = g.id;
    return acc;
  },
  {} as Record<Mode, string>,
);
const GOAL_LABEL: Record<'cut' | 'maintain' | 'bulk' | 'health', string> = {
  cut: 'Сушка',
  maintain: 'Поддержание',
  bulk: 'Масса',
  health: 'Здоровье',
};
/**
 * Человеческие подписи для diff сценариев.
 * Аудит 2026-11: список покрывал 29 из ~90 ключей снапшота, поэтому сравнение
 * показывало сырые camelCase (`glucoseMgDl`, `useMeasuredSweat`, `hct`).
 * Guard: `metabolic-hub-structure.test.tsx` проверяет, что подпись есть у КАЖДОГО
 * ключа снапшота.
 */
const SNAP_LABEL: Record<string, string> = {
  weight: 'вес',
  height: 'рост',
  age: 'возраст',
  sex: 'пол',
  bodyFat: '% жира',
  neck: 'шея',
  waist: 'талия',
  hip: 'бёдра',
  steps: 'шаги',
  cardioMin: 'кардио мин/нед',
  trainingDays: 'трен/нед',
  activityLevel: 'бытовая активность',
  profession: 'профессия',
  goal: 'цель',
  stress: 'стресс 1–10',
  sleepHours: 'сон, ч',
  sleepQuality: 'качество сна',
  onAAS: 'ААС',
  aasDose: 'доза ААС',
  climate: 'климат',
  humidity: 'влажность, %',
  standingHours: 'стоя, ч/сут',
  fidgetLevel: 'непоседливость',
  sweatRate: 'пот, мл/ч',
  sweatSodium: 'Na пота, мг/л',
  alcoholG: 'алкоголь, г/сут',
  alcoholDays: 'дней с алкоголем',
  caffeineMg: 'кофеин, мг',
  tsh: 'ТТГ',
  ft4: 'св. Т4',
  glucoseMgDl: 'глюкоза, мг/дл',
  insulinMuMl: 'инсулин, мкЕд/мл',
  skinfoldSum3: 'сумма 3 складок',
  skinfoldSum4: 'сумма 4 складок',
  biaResistance: 'BIA, Ом',
  deficitKcal: 'дефицит, ккал',
  weeksInDeficit: 'нед в дефиците',
  weightLostKg: 'потеряно кг',
  creatineUse: 'креатин',
  weeklyVolumeTons: 'тоннаж, т/нед',
  targetWeight: 'цель вес',
  weeksToGoal: 'срок, нед',
  menstrualPhase: 'фаза цикла',
  sfaG: 'насыщ. жиры, г',
  tgMgDl2: 'ТГ, мг/дл',
  ggt: 'ГГТ',
  hct: 'гематокрит, %',
  hgb: 'гемоглобин, г/л',
  ferritin: 'ферритин, нг/мл',
  ironIntakeMg: 'железо в еде, мг/сут',
  gfr: 'СКФ, мл/мин',
  waterL: 'вода, л/сут',
  waterOrigin: 'источник воды',
  sodiumG: 'натрий, г',
  potassiumG: 'калий, г',
  metHoursPerWeek: 'MET-ч/нед',
  leafScore: 'LEAF (0–3)',
  leafAnswers: 'ответы LEAF',
  leamAnswers: 'ответы LEAM',
  measuredRMR: 'измеренный RMR, ккал',
  boneFlag: 'стресс-перелом',
  menstrualFlag: 'нарушение цикла',
  preKg: 'вес до, кг',
  postKg: 'вес после, кг',
  fluidL: 'выпито, л',
  sweatHours: 'длит. теста, ч',
  hdlMgDl: 'ЛПВП, мг/дл',
  systolic: 'САД',
  diastolic: 'ДАД',
  ast: 'АСТ',
  alt: 'АЛТ',
  plt: 'тромбоциты, тыс',
  caffeineHoursSince: 'кофеин, ч назад',
  trimester: 'триместр',
  lactating: 'лактация',
  ethnicity: 'этничность',
  postBariatric: 'бариатрия',
  untreatedHypo: 'нелеч. гипотиреоз',
  acclimated: 'акклиматизация',
  proteinSource: 'источник белка',
  proteinMeals: 'приёмов белка',
  edeScore: 'EDE-Q',
  lowT: 'низкий тестостерон',
  lowBMD: 'низкая МПК',
  t3Low: 'низкий Т3',
  sweatIntensity: 'интенсивность пота',
  sweatEnv: 'среда для пота',
  compareIds: 'выбранные сценарии',
  fiberG: 'клетчатка, г',
  omega3G: 'омега-3, г',
  scheduleText: 'расписание тренировок',
  carbLoadDays: 'дней углеводной загрузки',
  carbGPerKg: 'угли, г/кг',
  sodiumLoadDays: 'дней Na-загрузки',
  sodiumGPerDay: 'Na, г/сут',
  projectionYears: 'горизонт, лет',
  projectionMode: 'режим прогноза',
  useMeasuredSweat: 'пот-тест',
  bodyFatSource: 'источник % жира',
  manualLabs: 'лабы введены руками',
};

/** Значения-перечисления → по-русски (иначе diff печатал `cut → bulk`). */
const SNAP_ENUM: Record<string, Record<string, string>> = {
  sex: { male: 'муж', female: 'жен' },
  goal: GOAL_LABEL,
  activityLevel: { low: 'низкая', medium: 'средняя', high: 'высокая' },
  profession: { auto: 'по бытовой', sedentary: 'сидячая 1.40', standing: 'на ногах 1.55', physical: 'физическая' },
  climate: { temperate: 'умеренный', hot: 'жара', cold: 'холод' },
  sweatIntensity: { easy: 'лёгкая', moderate: 'средняя', hard: 'тяжёлая' },
  sweatEnv: { cool: 'прохладно', temperate: 'умеренно', hot: 'жара', hot_humid: 'жара + влажно' },
  menstrualPhase: { none: 'нет', follicular: 'фолликулярная', luteal: 'лютеиновая' },
  lactating: { none: 'нет', exclusive: 'исключительная', mixed: 'смешанная' },
  ethnicity: { european: 'европейская', african: 'африканская', east_asian: 'восточноазиатская' },
  proteinSource: {
    mixed: 'смешанный',
    whey: 'whey',
    milk: 'молочный',
    egg: 'яйцо',
    beef: 'говядина',
    chicken: 'курица',
    fish: 'рыба',
    casein: 'казеин',
    soy: 'соя',
    pea: 'горох',
    rice: 'рис',
    blend_plant: 'растительный бленд',
    plant: 'растительный',
  },
  waterOrigin: { profile: 'профиль', user: 'ручной ввод' },
  bodyFatSource: { none: 'профиль/оценка', user: 'ручной ввод', preset: 'пресет' },
  projectionMode: { hold_bf: 'BF const', hold_weight: 'вес const', hold_ffmi: 'FFMI const' },
};

/** Булевы поля diff: «вкл/выкл» мало что говорит, даём смысл по ключу. */
const SNAP_BOOL: Record<string, [string, string]> = {
  useMeasuredSweat: ['взвешивание', 'оценка'],
  onAAS: ['да', 'нет'],
  creatineUse: ['да', 'нет'],
  acclimated: ['да', 'нет'],
  postBariatric: ['да', 'нет'],
  untreatedHypo: ['да', 'нет'],
  boneFlag: ['есть', 'нет'],
  menstrualFlag: ['есть', 'нет'],
  lowT: ['низкий', 'норма'],
  lowBMD: ['низкая', 'норма'],
  t3Low: ['низкий', 'норма'],
};

/** Все лабы, которые хаб умеет подтягивать/помечать как ручные (ключи valuesRef и apply). */
const LAB_KEYS = [
  'hct',
  'hgb',
  'ferritin',
  'gfr',
  'hdlMgDl',
  'ast',
  'alt',
  'plt',
  'tgMgDl2',
  'glucoseMgDl',
  'insulinMuMl',
  'tsh',
  'ft4',
] as const;
const SNAP_TO_LAB_KEY: Record<string, string> = {
  hdlMgDl: 'hdl',
  tgMgDl2: 'tg',
  glucoseMgDl: 'glucose',
  insulinMuMl: 'insulin',
};
function normalizeLabKey(k: string): string {
  return SNAP_TO_LAB_KEY[k] || k;
}
function isMmolUnit(unit?: string): boolean {
  const u = (unit || '').toLowerCase();
  return u.includes('mmol') || u.includes('ммоль');
}
function toMgDl(code: 'glucose' | 'tg' | 'hdl', val: number, unit?: string): number {
  const factor = code === 'glucose' ? 18.016 : code === 'tg' ? 88.57 : 38.67;
  const threshold = code === 'glucose' ? 28 : code === 'tg' ? 22 : 8;
  const shouldConvert = isMmolUnit(unit) || (!unit && val > 0 && val < threshold);
  return shouldConvert ? Math.round(val * factor * 10) / 10 : val;
}
/** Ручной ввод липидов/глюкозы: значение ниже порога считаем ммоль/л и переводим в мг/дл. */
function manualMgDl(code: 'glucose' | 'tg' | 'hdl', val: number | undefined): number | undefined {
  if (val == null || !Number.isFinite(val)) return undefined;
  return toMgDl(code, val, undefined);
}

/**
 * Типовые профили для быстрого старта. Только данные — применение в `applyPreset`,
 * чтобы пресет мог помечать `% жира` как введённый (иначе калипер/BIA его перебивал).
 */
const MH_PRESETS: Array<{
  label: string;
  weight: number;
  height: number;
  age: number;
  activityLevel: 'low' | 'medium' | 'high';
  trainingDays: number;
  cardioMin?: number;
  bodyFat?: number;
  sex?: 'male' | 'female';
}> = [
  { label: 'Офис 70кг', weight: 70, height: 175, age: 30, activityLevel: 'low', trainingDays: 3, cardioMin: 60 },
  {
    label: 'Атлет 90кг',
    weight: 90,
    height: 185,
    age: 28,
    activityLevel: 'medium',
    trainingDays: 5,
    cardioMin: 120,
    bodyFat: 12,
  },
  {
    label: 'Тяж 110кг',
    weight: 110,
    height: 190,
    age: 32,
    activityLevel: 'high',
    trainingDays: 6,
    cardioMin: 150,
    bodyFat: 18,
  },
  {
    label: 'Бикини 55кг',
    weight: 55,
    height: 165,
    age: 26,
    activityLevel: 'medium',
    trainingDays: 4,
    bodyFat: 18,
    sex: 'female',
  },
];

/** Значение поля снапшота для показа в diff. */
function snapValue(key: string, v: unknown): string {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') {
    const pair = SNAP_BOOL[key] ?? ['вкл', 'выкл'];
    return v ? pair[0] : pair[1];
  }
  if (typeof v === 'string') {
    const map = SNAP_ENUM[key];
    if (map && map[v]) return map[v];
  }
  return String(v);
}

const SNAP_KEY = 'he_metabolic_snapshot_v6';
const SNAP_LEGACY_KEYS = [
  'he_metabolic_snapshot_v5',
  'he_metabolic_snapshot_v4',
  'he_metabolic_snapshot_v3',
  'he_metabolic_snapshot_v1',
];
const SCENARIOS_KEY = 'he_metabolic_scenarios_v1';
const HCT_HIST_KEY = 'he_hct_history_v1';
const DONATION_LOG_KEY = 'he_donation_log_v1';
const SWEAT_PROFILES_KEY = 'he_sweat_profiles_v1';

type HctPoint = { date: string; hct: number; est?: boolean };

const ISO_DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
/** Битые записи журналов HCT/донаций не должны ронять рендер (p.date.slice / арифметика). */
function parseHctPoints(raw: string | null, max: number): HctPoint[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (p: any) =>
          p &&
          typeof p === 'object' &&
          typeof p.date === 'string' &&
          ISO_DATE_RX.test(p.date) &&
          typeof p.hct === 'number' &&
          Number.isFinite(p.hct) &&
          p.hct > 20 &&
          p.hct < 70,
      )
      .map((p: any) => (p.est ? { date: p.date, hct: p.hct, est: true } : { date: p.date, hct: p.hct }))
      .slice(-max);
  } catch {
    return [];
  }
}
function parseSweatProfiles(raw: string | null): Record<string, { rate: number; sodium: number }> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out: Record<string, { rate: number; sodium: number }> = {};
    for (const k of ['cool', 'warm', 'hot']) {
      const p = (obj as any)[k];
      if (
        p &&
        typeof p === 'object' &&
        Number.isFinite(p.rate) &&
        p.rate > 0 &&
        Number.isFinite(p.sodium) &&
        p.sodium >= 0
      ) {
        out[k] = { rate: Number(p.rate), sodium: Number(p.sodium) };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Локальная дата `YYYY-MM-DD`.
 * `new Date().toISOString().slice(0,10)` — это UTC: в Москве (UTC+3) любое действие до 03:00
 * записывалось «вчерашним» числом, вплоть до замеров HCT и донаций.
 */
function localISODate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 4 шага мастера ввода: одно место для полей, результаты — под селектором. */
const STEP_DEFS: Array<{ n: 1 | 2 | 3 | 4; title: string; icon: string; hint: string }> = [
  { n: 1, title: 'Тело', icon: '🧍', hint: 'вес · рост · % жира · замеры' },
  { n: 2, title: 'Активность', icon: '🏃', hint: 'шаги · тренировки · пот · сон' },
  { n: 3, title: 'Лабы', icon: '🩸', hint: 'HCT · глюкоза · липиды · АД' },
  { n: 4, title: 'Цель', icon: '🎯', hint: 'дефицит · RED-S · refeed' },
];

export const MetabolicHub: React.FC = () => {
  const [mode, setMode] = useState<Mode>('water');
  const [onAAS, setOnAAS] = useState(false);
  const [aasDose, setAasDose] = useState(500);
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [weight, setWeight] = useState(83);
  const [height, setHeight] = useState(180);
  const [age, setAge] = useState(30);
  const [bodyFat, setBodyFat] = useState<number | undefined>(undefined);
  const [neck, setNeck] = useState(39);
  const [waist, setWaist] = useState(84);
  const [hip, setHip] = useState(96);
  const [steps, setSteps] = useState(7000);
  const [cardioMin, setCardioMin] = useState(90);
  const [trainingDays, setTrainingDays] = useState(4);
  const [activityLevel, setActivityLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [goal, setGoal] = useState<'cut' | 'maintain' | 'bulk' | 'health'>('maintain');
  const [stress, setStress] = useState(5);
  const [sleepHours, setSleepHours] = useState(7);
  const [sleepQuality, setSleepQuality] = useState(3);
  const [climate, setClimate] = useState<'temperate' | 'hot' | 'cold'>('temperate');
  // Аудит 2026-11: влажность 55% была «введённым» значением по умолчанию. Сама по себе она ни на
  // что не влияет (движок добавляет мл только >60%), но поле выглядело заполненным. Пусто = «не задано».
  const [humidity, setHumidity] = useState<number | undefined>(undefined);
  const [standingHours, setStandingHours] = useState(2);
  const [fidgetLevel, setFidgetLevel] = useState<1 | 2 | 3>(2);
  const [sweatRate, setSweatRate] = useState(600);
  const [sweatSodium, setSweatSodium] = useState(900);
  // Аудит 2026-11: `alcoholG` стартовал с 0 → режим «Алко» печатал «Без алкоголя — окисление
  // жира в норме» как вердикт, хотя человек ничего не вводил. Теперь пусто = «не задано»
  // (в формулы идёт 0, числа не меняются).
  const [alcoholG, setAlcoholG] = useState<number | undefined>(undefined);
  // Аудит 2026-11: 150 мг и «2 ч назад» были выдуманной дозой — HPA-строка печатала кривую кофеина
  // и cut-off как факт, хотя человек мог не пить кофе. Пусто = «не задано» (в формулы идёт 0).
  const [caffeineMg, setCaffeineMg] = useState<number | undefined>(undefined);
  const [fiberG, setFiberG] = useState<number | undefined>(undefined);
  const [omega3G, setOmega3G] = useState<number | undefined>(undefined);
  const [sfaG, setSfaG] = useState<number | undefined>(undefined);
  const [tgMgDl2, setTgMgDl2] = useState<number | undefined>(undefined);
  const [ggt, setGgt] = useState<number | undefined>(undefined);
  const [targetWeight, setTargetWeight] = useState<number | undefined>(undefined);
  const [weeksToGoal, setWeeksToGoal] = useState<number | undefined>(undefined);
  const [menstrualPhase, setMenstrualPhase] = useState<'follicular' | 'luteal' | 'none'>('none');
  const [tsh, setTsh] = useState<number | undefined>(undefined);
  const [ft4, setFt4] = useState<number | undefined>(undefined);
  const [glucoseMgDl, setGlucoseMgDl] = useState<number | undefined>(undefined);
  const [insulinMuMl, setInsulinMuMl] = useState<number | undefined>(undefined);
  const [skinfoldSum3, setSkinfoldSum3] = useState<number | undefined>(undefined);
  const [skinfoldSum4, setSkinfoldSum4] = useState<number | undefined>(undefined);
  const [biaResistance, setBiaResistance] = useState<number | undefined>(undefined);
  // isPlantHeavy удалён (дедуп v4-3): источник белка задаётся DIAAS-селектом proteinSource
  const [deficitKcal, setDeficitKcal] = useState<number | undefined>(undefined);
  const [weeksInDeficit, setWeeksInDeficit] = useState<number | undefined>(undefined);
  const [weightLostKg, setWeightLostKg] = useState<number | undefined>(undefined);
  const [creatineUse, setCreatineUse] = useState(false);
  const [weeklyVolumeTons, setWeeklyVolumeTons] = useState<number | undefined>(undefined);
  const [hct, setHct] = useState<number | undefined>(undefined);
  const [hgb, setHgb] = useState<number | undefined>(undefined);
  const [ferritin, setFerritin] = useState<number | undefined>(undefined);
  // железо из еды/добавок, мг/сут — единственный вход hematology, который раньше был «мёртвым»
  const [ironIntakeMg, setIronIntakeMg] = useState<number | undefined>(undefined);
  const [gfr, setGfr] = useState<number | undefined>(undefined);
  const [waterL, setWaterL] = useState<number | undefined>(undefined);
  // Аудит 2026-11: 3.5 г Na и 3.0 г K были выдуманным «фактом» (и K вообще нельзя было изменить,
  // хотя он влиял на nutritionMult). Теперь пусто = «не задано», движок такие значения пропускает.
  const [sodiumG, setSodiumG] = useState<number | undefined>(undefined);
  const [potassiumG, setPotassiumG] = useState<number | undefined>(undefined);
  // P0-2 MET
  const [metHoursPerWeek, setMetHoursPerWeek] = useState<number | undefined>(undefined);
  // P0-3 RED-S
  const [leafScore, setLeafScore] = useState<number | undefined>(undefined);
  const [measuredRMR, setMeasuredRMR] = useState<number | undefined>(undefined);
  const [boneFlag, setBoneFlag] = useState(false);
  const [menstrualFlag, setMenstrualFlag] = useState(false);
  // P1-1 sweat lab
  // Аудит 2026-11: дефолты были 83 → 82.2 кг + 0.5 л, и карточка показывала «измеренный
  // 1.30 л/ч», хотя пользователь ничего не измерял. Теперь измерения пустые (потери 0 →
  // движок даёт оценку ACSM), а «измеренный» появляется только после реального ввода.
  const [preKg, setPreKg] = useState(83);
  const [postKg, setPostKg] = useState(83);
  const [fluidL, setFluidL] = useState(0);
  const [sweatHours, setSweatHours] = useState(1);
  // P1-3 metabolic health extra
  const [hdlMgDl, setHdlMgDl] = useState<number | undefined>(undefined);
  const [systolic, setSystolic] = useState<number | undefined>(undefined);
  const [diastolic, setDiastolic] = useState<number | undefined>(undefined);
  const [ast, setAst] = useState<number | undefined>(undefined);
  const [alt, setAlt] = useState<number | undefined>(undefined);
  const [plt, setPlt] = useState<number | undefined>(undefined);
  const [caffeineHoursSince, setCaffeineHoursSince] = useState(2);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [group, setGroup] = useState<string>(() => GROUP_OF.water ?? 'energy');
  const [scheduleText, setScheduleText] = useState('');
  const [carbLoadDays, setCarbLoadDays] = useState(2);
  const [carbGPerKg, setCarbGPerKg] = useState(10);
  const [sodiumLoadDays, setSodiumLoadDays] = useState(2);
  const [sodiumGPerDay, setSodiumGPerDay] = useState(5);
  const [projectionYears, setProjectionYears] = useState(3);
  const [projectionMode, setProjectionMode] = useState<'hold_bf' | 'hold_weight' | 'hold_ffmi'>('hold_bf');
  const [leafAnswers, setLeafAnswers] = useState<boolean[]>(Array(8).fill(false));
  const [sweatProfiles, setSweatProfiles] = useState<Record<string, { rate: number; sodium: number }>>({});
  const [hctHistory, setHctHistory] = useState<HctPoint[]>([]);
  const [donationLog, setDonationLog] = useState<HctPoint[]>([]);
  const [weightHistory, setWeightHistory] = useState<{ date: string; kg: number }[]>([]);
  const [diaryAvgKcal, setDiaryAvgKcal] = useState<number | undefined>(undefined);
  const [diaryDays, setDiaryDays] = useState(0);
  const [intakeSeries, setIntakeSeries] = useState<Array<{ date: string; kcal: number }>>([]);
  const [proteinMeals, setProteinMeals] = useState<3 | 4 | 5 | 6>(4);
  // PRO v4 — профессия/беременность/этника/бариатрия/акклиматизация/хроника/DIAAS/CAT2/пот-оценка
  const [profession, setProfession] = useState<'sedentary' | 'standing' | 'physical' | 'auto'>('sedentary');
  const [trimester, setTrimester] = useState<1 | 2 | 3 | 0>(0);
  const [lactating, setLactating] = useState<'none' | 'exclusive' | 'mixed'>('none');
  const [ethnicity, setEthnicity] = useState<'european' | 'african' | 'east_asian'>('european');
  const [postBariatric, setPostBariatric] = useState(false);
  const [acclimated, setAcclimated] = useState(false);
  const [alcoholDays, setAlcoholDays] = useState(0);
  const [proteinSource, setProteinSource] = useState('mixed');
  const [leamAnswers, setLeamAnswers] = useState<boolean[]>(Array(6).fill(false));
  const [edeScore, setEdeScore] = useState<number | undefined>(undefined);
  const [lowT, setLowT] = useState(false);
  const [lowBMD, setLowBMD] = useState(false);
  const [t3Low, setT3Low] = useState(false);
  const [untreatedHypo, setUntreatedHypo] = useState(false);
  const [sweatIntensity, setSweatIntensity] = useState<'easy' | 'moderate' | 'hard'>('moderate');
  const [sweatEnv, setSweatEnv] = useState<'cool' | 'temperate' | 'hot' | 'hot_humid'>('temperate');
  const [useMeasuredSweat, setUseMeasuredSweat] = useState(true);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  // Аудит 2026-11: сценарии назывались только автоматически («Сценарий 3 · 05.11 · 80кг Сушка»),
  // переименовать было нельзя — а две похожие конфигурации иначе не различить при сравнении.
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  const wizardRef = useRef<HTMLDivElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  /** Текущие значения лабораторных полей — читаем из ref, чтобы refreshLabs не держал устаревшие замыкания. */
  const valuesRef = useRef<Record<string, number | undefined>>({});
  /** Поля, которые пользователь ввёл руками: их 8-секундный авто-refresh из профиля не перезаписывает. */
  const manualLabsRef = useRef<Record<string, boolean>>({});
  /** Пользователь уже трогал вес «до/после» в пот-тесте — тогда не подставляем текущий вес. */
  const sweatTouchedRef = useRef(false);
  /** `% жира` введён вручную в этом хабе — он главнее калипера; иначе главнее замер. */
  const bodyFatTouchedRef = useRef(false);
  /** `% жира` пришёл из пресета (не замер) — подпись источника иначе врёт «профиль». */
  const bfPresetRef = useRef(false);
  /** Откуда взялась «вода факт»: профиль (там дефолт 2 л) или ручной ввод в хабе. */
  const waterOriginRef = useRef<'profile' | 'user' | null>(null);

  // ACWR live — слушаем srpe-store + polling
  // Аудит 2026-11: `acwr` стартовал с 1 — в сводке печаталось «ACWR 1.00 · optimal», хотя журнала
  // sRPE могло не быть вовсе. Теперь нет ≥2 сессий → undefined = «нет данных», а не «идеально».
  const [acwr, setAcwr] = useState<number | undefined>(undefined);
  const refreshAcwr = useCallback(() => {
    try {
      const s = loadSRPESessions();
      // <2 сессий — отношения острая/хроническая нагрузка не существует: «нет данных», не 1.0
      setAcwr(s.length >= 2 ? acuteChronicRatio(toDailyLoads(s as any)).ratio : undefined);
    } catch {
      setAcwr(undefined);
    }
  }, []);
  useEffect(() => {
    refreshAcwr();
    const id = setInterval(refreshAcwr, 8000);
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.includes('srpe')) refreshAcwr();
    };
    const onFocus = () => refreshAcwr();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshAcwr]);

  // weightHistory для адаптивного TDEE — канон he_weight_log (с фоллбэком на nutrition-v2)
  const refreshWeightHistory = useCallback(() => {
    try {
      const log = getWeightLog() || [];
      const wh = log
        .filter((e: any) => e && typeof e.weight === 'number' && Number.isFinite(e.weight) && e.date)
        .slice()
        .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)))
        .map((e: any) => ({ date: String(e.date).slice(0, 10), kg: Number(e.weight) }));
      const resolved = wh.length > 0 ? wh : getNutritionV2Data().weightHistory || [];
      setWeightHistory(resolved.slice(-30));
    } catch {
      setWeightHistory([]);
    }
  }, []);
  useEffect(() => {
    refreshWeightHistory();
    const id = setInterval(refreshWeightHistory, 8000);
    const onStorage = (e: StorageEvent) => {
      if (e.key && (e.key.includes('he_weight_log') || e.key.includes('he_nutrition_v2'))) refreshWeightHistory();
    };
    const onWeight = () => {
      refreshWeightHistory();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('he-weight-updated', onWeight);
    window.addEventListener('focus', refreshWeightHistory);
    return () => {
      clearInterval(id);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('he-weight-updated', onWeight);
      window.removeEventListener('focus', refreshWeightHistory);
    };
  }, [refreshWeightHistory]);

  // diary avg kcal 7д + intake-серия 28д — live из diary-storage-v2 (для Adaptive v3 и графика)
  const refreshDiaryAvg = useCallback(() => {
    try {
      const data = readDiaryV2();
      const allDates = Object.keys(data).sort();
      const series: Array<{ date: string; kcal: number }> = [];
      for (const d of allDates.slice(-28)) {
        const day = data[d];
        if (!day?.meals) continue;
        let dayKcal = 0;
        for (const items of Object.values(day.meals) as any[])
          for (const it of items as any[]) dayKcal += Number(it.kcal) || 0;
        if (dayKcal > 300 && dayKcal < 12000) series.push({ date: d, kcal: Math.round(dayKcal) });
      }
      setIntakeSeries(series);
      const dates = allDates.slice(-7);
      if (dates.length === 0) {
        setDiaryAvgKcal(undefined);
        setDiaryDays(0);
        return;
      }
      let sum = 0,
        cnt = 0;
      for (const d of dates) {
        const day = data[d];
        if (!day?.meals) continue;
        let dayKcal = 0;
        for (const items of Object.values(day.meals) as any[])
          for (const it of items as any[]) dayKcal += Number(it.kcal) || 0;
        if (dayKcal > 300) {
          sum += dayKcal;
          cnt++;
        }
      }
      if (cnt > 0) {
        setDiaryAvgKcal(Math.round(sum / cnt));
        setDiaryDays(cnt);
      } else {
        setDiaryAvgKcal(undefined);
        setDiaryDays(0);
      }
    } catch {
      setDiaryAvgKcal(undefined);
      setDiaryDays(0);
      setIntakeSeries([]);
    }
  }, []);
  useEffect(() => {
    refreshDiaryAvg();
    const off = onDiaryChangeV2(() => refreshDiaryAvg());
    const id = setInterval(refreshDiaryAvg, 10000);
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.includes('nutrition_diary')) refreshDiaryAvg();
    };
    const onFocus = () => refreshDiaryAvg();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      off();
      clearInterval(id);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshDiaryAvg]);

  // HCT history + donation log
  const loadHctHistory = useCallback(() => {
    try {
      setHctHistory(parseHctPoints(localStorage.getItem(HCT_HIST_KEY), 30));
    } catch {}
    try {
      setDonationLog(parseHctPoints(localStorage.getItem(DONATION_LOG_KEY), 20));
    } catch {}
  }, []);
  useEffect(() => {
    loadHctHistory();
    const onStorage = (e: StorageEvent) => {
      if (e.key && (e.key.includes('he_hct') || e.key.includes('he_donation'))) loadHctHistory();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', loadHctHistory);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', loadHctHistory);
    };
  }, [loadHctHistory]);
  const pushHct = useCallback(
    (points: HctPoint[]) => {
      try {
        const arr = parseHctPoints(localStorage.getItem(HCT_HIST_KEY), 30);
        const next = [...arr, ...points].slice(-30);
        localStorage.setItem(HCT_HIST_KEY, JSON.stringify(next));
        setHctHistory(next);
        return next;
      } catch {
        return null;
      }
    },
    [setHctHistory],
  );
  /** Сбросить сохранённую сводку по гематокриту в план питания (если она была). */
  const clearSavedHematologyAdvice = useCallback(() => {
    try {
      localStorage.removeItem('he_hematology_advice');
      window.dispatchEvent(new CustomEvent('he-hematology-advice'));
    } catch {
      /* хранилище недоступно — сбрасывать нечего */
    }
  }, []);
  const recordHct = useCallback(() => {
    if (hct == null || hct < 30 || hct > 70) {
      showToast('HCT не задан');
      return;
    }
    const entry: HctPoint = { date: localISODate(), hct };
    const saved = pushHct([entry]);
    if (!saved) {
      showToast('Не удалось сохранить HCT — хранилище недоступно');
      return;
    }
    clearSavedHematologyAdvice();
    showToast(`HCT ${hct}% записан на ${entry.date}`);
  }, [hct, showToast, pushHct, clearSavedHematologyAdvice]);
  const recordDonation = useCallback(() => {
    if (hct == null || hct < 30 || hct > 70) {
      showToast('HCT должен быть в диапазоне 30–70%');
      return;
    }
    const today = localISODate();
    const entry: HctPoint = { date: today, hct };
    try {
      const arr = parseHctPoints(localStorage.getItem(DONATION_LOG_KEY), 20);
      const next = [...arr, entry].slice(-20);
      localStorage.setItem(DONATION_LOG_KEY, JSON.stringify(next));
      setDonationLog(next);
      // Флеботомия 450 мл (ASA): HCT падает ~4 пп, восстанавливается 3-4 нед.
      // Пишем прогноз отдельной точкой с est:true — это не измерение.
      const d = new Date(`${today}T12:00:00`);
      d.setDate(d.getDate() + 7);
      const est: HctPoint = { date: localISODate(d), hct: Math.max(30, Math.round((hct - 4) * 10) / 10), est: true };
      const pushed = pushHct([entry, est]);
      if (!pushed) {
        showToast('Донация сохранена, но история HCT не обновилась (хранилище недоступно)');
        return;
      }
      clearSavedHematologyAdvice();
      showToast(`Донация ${today} записана · HCT ${hct}% → прогноз ~${est.hct}% через 7д`);
    } catch {
      showToast('Не удалось записать донацию — хранилище недоступно');
    }
  }, [hct, showToast, pushHct, clearSavedHematologyAdvice]);
  /**
   * Аудит 2026-11: журнал HCT и донаций только дописывался — опечатку (HCT 5.6 вместо 56, донацию
   * не в тот день) нельзя было убрать вообще, а она продолжала двигать прогноз HCT и запрет
   * флеботомии. Даём явную отмену последней записи (не «сброс всего»: остальные точки остаются).
   */
  const removeLastHct = useCallback(() => {
    try {
      const arr = parseHctPoints(localStorage.getItem(HCT_HIST_KEY), 30);
      if (!arr.length) {
        showToast('История HCT пуста — удалять нечего');
        return;
      }
      const removed = arr[arr.length - 1]!;
      const next = arr.slice(0, -1);
      localStorage.setItem(HCT_HIST_KEY, JSON.stringify(next));
      setHctHistory(next);
      clearSavedHematologyAdvice();
      showToast(`Удалена ${removed.est ? 'прогнозная точка' : 'точка'} HCT ${removed.date} (${removed.hct}%)`);
    } catch {
      showToast('Не удалось удалить точку HCT');
    }
  }, [showToast, clearSavedHematologyAdvice]);
  const removeLastDonation = useCallback(() => {
    let arr: HctPoint[];
    try {
      arr = parseHctPoints(localStorage.getItem(DONATION_LOG_KEY), 20);
    } catch {
      showToast('Не удалось прочитать журнал донаций — хранилище недоступно');
      return;
    }
    if (!arr.length) {
      showToast('Журнал донаций пуст — удалять нечего');
      return;
    }
    const last = arr[arr.length - 1]!;
    const next = arr.slice(0, -1);
    try {
      localStorage.setItem(DONATION_LOG_KEY, JSON.stringify(next));
    } catch {
      showToast('Не удалось удалить донацию — хранилище недоступно');
      return;
    }
    setDonationLog(next);
    // Парная точка донации: recordDonation пишет в историю HCT [entry(донация), est(+7д)].
    let hctProblem: string | null = null;
    try {
      const h = parseHctPoints(localStorage.getItem(HCT_HIST_KEY), 30);
      const d = new Date(`${last.date}T12:00:00`);
      if (!Number.isFinite(d.getTime())) {
        hctProblem = 'дата донации не разобрана';
      } else {
        d.setDate(d.getDate() + 7);
        const estDate = localISODate(d);
        const nextH = [...h];
        let removedAny = false;
        const estIdx = nextH.findIndex((p) => p.est && p.date === estDate);
        if (estIdx >= 0) {
          nextH.splice(estIdx, 1);
          const prevIdx = estIdx - 1;
          const prev = prevIdx >= 0 ? nextH[prevIdx] : undefined;
          if (prev && !prev.est && prev.date === last.date && Math.abs(prev.hct - last.hct) < 0.05) {
            nextH.splice(prevIdx, 1);
          }
          removedAny = true;
        } else {
          // Прогноз уже убрали вручную — снимаем хотя бы парную «измеренную» точку донации.
          for (let i = nextH.length - 1; i >= 0; i--) {
            const p = nextH[i]!;
            if (!p.est && p.date === last.date && Math.abs(p.hct - last.hct) < 0.05) {
              nextH.splice(i, 1);
              removedAny = true;
              break;
            }
          }
        }
        if (removedAny) {
          localStorage.setItem(HCT_HIST_KEY, JSON.stringify(nextH));
          setHctHistory(nextH);
        }
      }
    } catch {
      hctProblem = 'хранилище недоступно';
    }
    showToast(
      hctProblem
        ? `Донация ${last.date} удалена, но история HCT не очищена (${hctProblem})`
        : `Донация ${last.date} удалена · осталось ${next.length}`,
    );
    clearSavedHematologyAdvice();
  }, [showToast, clearSavedHematologyAdvice]);

  useEffect(() => {
    try {
      setSweatProfiles(parseSweatProfiles(localStorage.getItem(SWEAT_PROFILES_KEY)));
    } catch {}
  }, []);

  // labs live refresh — только те поля, которые пользователь не правил руками.
  // Было: зависимости [hct,hgb,ferritin,gfr], а HDL/AST/ALT/PLT/ТГ/глюкоза читались
  // из устаревшего замыкания — каждые 8 секунд интервал откатывал ручной ввод.
  // Ключи должны совпадать с ключами apply(...) ниже — иначе защита «не затираем»
  // не видит уже показанное значение (hdl/tg/glucose/insulin названы коротко).
  useEffect(() => {
    valuesRef.current = {
      hct,
      hgb,
      ferritin,
      gfr,
      hdl: hdlMgDl,
      ast,
      alt,
      plt,
      tg: tgMgDl2,
      glucose: glucoseMgDl,
      insulin: insulinMuMl,
      tsh,
      ft4,
    };
  }, [hct, hgb, ferritin, gfr, hdlMgDl, ast, alt, plt, tgMgDl2, glucoseMgDl, insulinMuMl, tsh, ft4]);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const refreshLabs = useCallback(() => {
    const apply = (key: string, setter: (v: number) => void, val?: number) => {
      if (val == null || !Number.isFinite(val)) return;
      if (manualLabsRef.current[key]) return; // ручной ввод важнее профиля
      // Авто-подтянутое значение ОБНОВЛЯЕМ (раньше guard `== null` замораживал старую лабу).
      if (valuesRef.current[key] !== val) setter(val);
    };
    const pickFinite = (item: any): { value: number; unit?: string; date?: string } | undefined => {
      const v = item?.value;
      if (v == null || v === '' || typeof v === 'boolean') return undefined;
      const n = Number(v);
      if (!Number.isFinite(n)) return undefined;
      return { value: n, unit: item?.unit, date: typeof item?.date === 'string' ? item.date : '' };
    };
    const applyFromMap = (labs: Record<string, any>) => {
      const pick = (...keys: string[]): { value: number; unit?: string; date?: string } | undefined => {
        for (const k of keys) {
          const hit = pickFinite(labs[k]);
          if (hit) return hit;
        }
        return undefined;
      };
      const pickNum = (...keys: string[]): number | undefined => pick(...keys)?.value;
      const pickConverted = (code: 'glucose' | 'tg' | 'hdl', ...keys: string[]): number | undefined => {
        const hit = pick(...keys);
        return hit ? toMgDl(code, hit.value, hit.unit) : undefined;
      };
      apply('hct', setHct, pickNum('HCT', 'Hct', 'hematocrit', 'Гематокрит'));
      apply('hgb', setHgb, pickNum('HGB', 'Hgb', 'hemoglobin', 'Гемоглобин'));
      apply('ferritin', setFerritin, pickNum('FERRITIN', 'Ferritin', 'ферритин'));
      apply('gfr', setGfr, pickNum('EGFR', 'eGFR', 'GFR', 'gfr'));
      apply('hdl', setHdlMgDl, pickConverted('hdl', 'HDL', 'hdl', 'HDLc', 'ЛПВП'));
      apply('ast', setAst, pickNum('AST', 'ast', 'АСТ'));
      apply('alt', setAlt, pickNum('ALT', 'alt', 'АЛТ'));
      apply('plt', setPlt, pickNum('PLT', 'plt', 'platelets', 'Тромбоциты'));
      apply('tg', setTgMgDl2, pickConverted('tg', 'TG', 'triglycerides', 'ТГ'));
      apply('glucose', setGlucoseMgDl, pickConverted('glucose', 'GLUCOSE', 'glucose', 'Глюкоза'));
      apply('insulin', setInsulinMuMl, pickNum('INSULIN', 'insulin', 'Инсулин'));
      apply('tsh', setTsh, pickNum('TSH', 'tsh'));
      apply('ft4', setFt4, pickNum('FT4', 'ft4', 'Т4 свободный'));
    };
    let profileSummary: Record<string, any> = {};
    try {
      const p: any = getProfile()?.settings || {};
      profileSummary = p.labs?.summary || {};
      applyFromMap(profileSummary);
    } catch {}
    void db
      .getAll<any>('labs_log')
      .then((rows) => {
        if (!Array.isArray(rows) || rows.length === 0) return;
        let patientId = 'current-user';
        try {
          patientId = getProfile()?.id || 'current-user';
        } catch {}
        const latest: Record<string, { value: number; unit?: string; ts: number; date: string }> = {};
        for (const r of rows) {
          if (!r || typeof r.code !== 'string') continue;
          if (r.patientId && r.patientId !== patientId) continue; // чужие результаты не смешиваем
          const hit = pickFinite(r);
          if (!hit) continue;
          const ts = Date.parse(r.date || r.createdAt || '') || 0;
          const prev = latest[r.code];
          if (!prev || ts >= prev.ts) latest[r.code] = { value: hit.value, unit: hit.unit, ts, date: hit.date || '' };
        }
        // Старый labs_log не должен перетирать более свежую сводку профиля.
        const fresh: Record<string, any> = {};
        for (const [code, row] of Object.entries(latest)) {
          const upper = code.toUpperCase();
          const profEntry = Object.entries(profileSummary).find(([k]) => k.toUpperCase() === upper)?.[1] as any;
          const profDate = typeof profEntry?.date === 'string' ? profEntry.date : '';
          if (profDate && row.date && row.date < profDate) continue;
          fresh[code] = { value: row.value, unit: row.unit, date: row.date };
        }
        if (aliveRef.current && Object.keys(fresh).length > 0) applyFromMap(fresh);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    refreshLabs();
    const id = setInterval(refreshLabs, 8000);
    const onStorage = (e: StorageEvent) => {
      if (e.key && (e.key.includes('he_profile') || e.key.includes('he_labs') || e.key.includes('profile')))
        refreshLabs();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refreshLabs);
    return () => {
      clearInterval(id);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refreshLabs);
    };
  }, [refreshLabs]);
  /** Пользователь ввёл лабораторное значение руками — помечаем и больше не перезаписываем. */
  const markManualLab = useCallback((key: string, setter: (v: number | undefined) => void) => {
    return (v: number | undefined) => {
      manualLabsRef.current[key] = true;
      setter(v);
    };
  }, []);
  /** «Сброс лаб» — снимаем пометки, поля снова подтягиваются из профиля. */
  const resetLabs = useCallback(() => {
    manualLabsRef.current = {};
    setHct(undefined);
    setHgb(undefined);
    setFerritin(undefined);
    setGfr(undefined);
    setHdlMgDl(undefined);
    setAst(undefined);
    setAlt(undefined);
    setPlt(undefined);
    setTgMgDl2(undefined);
    setGlucoseMgDl(undefined);
    setInsulinMuMl(undefined);
    setTsh(undefined);
    setFt4(undefined);
    setIronIntakeMg(undefined);
    clearSavedHematologyAdvice();
    showToast('Лабы сброшены — подтянутся из Профиля → Лабы');
  }, [showToast, clearSavedHematologyAdvice]);

  /**
   * Применить снапшот: одно место правды и для автосохранения (v6), и для загрузки сценария.
   * Аудит 2026-11: сценарий хранил 22 поля из ~90 и восстанавливал столько же, поэтому
   * лабы/сон/стресс/пот/климат/клетчатка в сценарии терялись, а diff их не показывал.
   */
  const applySnapshot = useCallback((s: any, opts?: { markLabs?: boolean }) => {
    if (!s || typeof s !== 'object') return;
    const n = (v: unknown, def: number | undefined): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) ? v : def;
    const b = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
    const pick = <T extends string | number>(v: unknown, allowed: readonly T[], def: T): T =>
      allowed.includes(v as T) ? (v as T) : def;
    // Сценарий/снапшот — полная замена состояния: поля, которых в нём нет (JSON отбрасывает
    // undefined), возвращаются к дефолтам, иначе старые лабы/вода/% жира «прилипали» к сценарию.
    setWeight(n(s.weight, 83)!);
    setHeight(n(s.height, 180)!);
    setAge(n(s.age, 30)!);
    setSex(pick(s.sex, ['male', 'female'] as const, 'male'));
    setBodyFat(n(s.bodyFat, undefined));
    setNeck(n(s.neck, 39)!);
    setWaist(n(s.waist, 84)!);
    setHip(n(s.hip, 96)!);
    setSteps(n(s.steps, 7000)!);
    setCardioMin(n(s.cardioMin, 90)!);
    setTrainingDays(n(s.trainingDays, 4)!);
    setActivityLevel(pick(s.activityLevel, ['low', 'medium', 'high'] as const, 'medium'));
    setProfession(pick(s.profession, ['sedentary', 'standing', 'physical', 'auto'] as const, 'sedentary'));
    setGoal(pick(s.goal, ['cut', 'maintain', 'bulk', 'health'] as const, 'maintain'));
    setStress(n(s.stress, 5)!);
    setSleepHours(n(s.sleepHours, 7)!);
    setSleepQuality(Math.min(5, Math.max(1, Math.round(n(s.sleepQuality, 3)!))));
    setOnAAS(b(s.onAAS, false));
    setAasDose(n(s.aasDose, 500)!);
    setClimate(pick(s.climate, ['temperate', 'hot', 'cold'] as const, 'temperate'));
    setHumidity(n(s.humidity, undefined));
    setStandingHours(n(s.standingHours, 2)!);
    setFidgetLevel(pick(s.fidgetLevel, [1, 2, 3] as const, 2));
    setSweatRate(n(s.sweatRate, 600)!);
    setSweatSodium(n(s.sweatSodium, 900)!);
    setAlcoholG(n(s.alcoholG, undefined));
    setAlcoholDays(n(s.alcoholDays, 0)!);
    setCaffeineMg(n(s.caffeineMg, undefined));
    setCaffeineHoursSince(n(s.caffeineHoursSince, 2)!);
    setTsh(n(s.tsh, undefined));
    setFt4(n(s.ft4, undefined));
    setGlucoseMgDl(n(s.glucoseMgDl, undefined));
    setInsulinMuMl(n(s.insulinMuMl, undefined));
    setSkinfoldSum3(n(s.skinfoldSum3, undefined));
    setSkinfoldSum4(n(s.skinfoldSum4, undefined));
    setBiaResistance(n(s.biaResistance, undefined));
    setDeficitKcal(n(s.deficitKcal, undefined));
    setWeeksInDeficit(n(s.weeksInDeficit, undefined));
    setWeightLostKg(n(s.weightLostKg, undefined));
    setCreatineUse(b(s.creatineUse, false));
    setWeeklyVolumeTons(n(s.weeklyVolumeTons, undefined));
    setTargetWeight(n(s.targetWeight, undefined));
    setWeeksToGoal(n(s.weeksToGoal, undefined));
    setMenstrualPhase(pick(s.menstrualPhase, ['follicular', 'luteal', 'none'] as const, 'none'));
    setSfaG(n(s.sfaG, undefined));
    setTgMgDl2(n(s.tgMgDl2, undefined));
    setGgt(n(s.ggt, undefined));
    setHct(n(s.hct, undefined));
    setHgb(n(s.hgb, undefined));
    setFerritin(n(s.ferritin, undefined));
    setIronIntakeMg(n(s.ironIntakeMg, undefined));
    setGfr(n(s.gfr, undefined));
    setWaterL(n(s.waterL, undefined));
    // Источник воды едет вместе со снапшотом: иначе после загрузки сценария подпись
    // «(профиль)» оставалась от профиля и врала про происхождение числа.
    waterOriginRef.current = s.waterOrigin === 'profile' || s.waterOrigin === 'user' ? s.waterOrigin : null;
    setSodiumG(n(s.sodiumG, undefined));
    setPotassiumG(n(s.potassiumG, undefined));
    setMetHoursPerWeek(n(s.metHoursPerWeek, undefined));
    setLeafScore(n(s.leafScore, undefined));
    setMeasuredRMR(n(s.measuredRMR, undefined));
    setBoneFlag(b(s.boneFlag, false));
    setMenstrualFlag(b(s.menstrualFlag, false));
    setPreKg(n(s.preKg, 83)!);
    setPostKg(n(s.postKg, 83)!);
    setFluidL(n(s.fluidL, 0)!);
    setSweatHours(n(s.sweatHours, 1)!);
    setHdlMgDl(n(s.hdlMgDl, undefined));
    setSystolic(n(s.systolic, undefined));
    setDiastolic(n(s.diastolic, undefined));
    setAst(n(s.ast, undefined));
    setAlt(n(s.alt, undefined));
    setPlt(n(s.plt, undefined));
    setTrimester(pick(s.trimester, [0, 1, 2, 3] as const, 0));
    setLactating(pick(s.lactating, ['none', 'exclusive', 'mixed'] as const, 'none'));
    setEthnicity(pick(s.ethnicity, ['european', 'african', 'east_asian'] as const, 'european'));
    setPostBariatric(b(s.postBariatric, false));
    setAcclimated(b(s.acclimated, false));
    setProteinSource(typeof s.proteinSource === 'string' ? s.proteinSource : 'mixed');
    setProteinMeals(pick(s.proteinMeals, [3, 4, 5, 6] as const, 4));
    setEdeScore(n(s.edeScore, undefined));
    setLowT(b(s.lowT, false));
    setLowBMD(b(s.lowBMD, false));
    setT3Low(b(s.t3Low, false));
    setUntreatedHypo(b(s.untreatedHypo, false));
    setSweatIntensity(pick(s.sweatIntensity, ['easy', 'moderate', 'hard'] as const, 'moderate'));
    setSweatEnv(pick(s.sweatEnv, ['cool', 'temperate', 'hot', 'hot_humid'] as const, 'temperate'));
    setUseMeasuredSweat(b(s.useMeasuredSweat, true));
    setFiberG(n(s.fiberG, undefined));
    setOmega3G(n(s.omega3G, undefined));
    setScheduleText(typeof s.scheduleText === 'string' ? s.scheduleText : '');
    setCarbLoadDays(n(s.carbLoadDays, 2)!);
    setCarbGPerKg(n(s.carbGPerKg, 10)!);
    setSodiumLoadDays(n(s.sodiumLoadDays, 2)!);
    setSodiumGPerDay(n(s.sodiumGPerDay, 5)!);
    setProjectionYears(n(s.projectionYears, 3)!);
    setProjectionMode(pick(s.projectionMode, ['hold_bf', 'hold_weight', 'hold_ffmi'] as const, 'hold_bf'));
    if (Array.isArray(s.leafAnswers) && s.leafAnswers.length === 8) {
      const arr = s.leafAnswers.map(Boolean);
      setLeafAnswers(arr);
      setLeafScore(arr.filter(Boolean).length * 2);
    } else {
      setLeafAnswers(Array(8).fill(false));
    }
    if (Array.isArray(s.leamAnswers) && s.leamAnswers.length === 6) setLeamAnswers(s.leamAnswers.map(Boolean));
    else setLeamAnswers(Array(6).fill(false));
    setCompareIds(Array.isArray(s.compareIds) ? s.compareIds.filter((x: any) => typeof x === 'string').slice(-2) : []);
    if (s.bodyFatSource === 'user' || s.bodyFatSource === 'preset') {
      bodyFatTouchedRef.current = true;
      bfPresetRef.current = s.bodyFatSource === 'preset';
    } else {
      // Старые снапшоты без источника: не выдаём дефолтные 15% профиля за «ручной ввод».
      bodyFatTouchedRef.current = false;
      bfPresetRef.current = false;
    }
    // Пометки «введено руками» — часть сценария: строим заново, а не поверх старых.
    const manual: Record<string, boolean> = {};
    if (Array.isArray(s.manualLabs))
      for (const k of s.manualLabs) if (typeof k === 'string') manual[normalizeLabKey(k)] = true;
    if (opts?.markLabs) for (const k of LAB_KEYS) if (typeof s[k] === 'number') manual[normalizeLabKey(k)] = true;
    manualLabsRef.current = manual;
    sweatTouchedRef.current = typeof s.preKg === 'number' || typeof s.postKg === 'number';
    // Сценарий загружается как новая точка входа: мастер возвращается к шагу 1,
    // иначе пользователь остаётся на шаге от прошлого состояния.
    setWizardStep(1);
  }, []);
  // init: актуальный снапшот v6 → legacy v5/v4/v3/v1 → профиль
  useEffect(() => {
    let loaded = false;
    try {
      let raw: string | null = null;
      for (const k of [SNAP_KEY, ...SNAP_LEGACY_KEYS]) {
        raw = localStorage.getItem(k);
        if (raw) break;
      }
      if (raw) {
        const s = JSON.parse(raw);
        applySnapshot(s);
        loaded = true;
      }
    } catch {}
    if (loaded) return;
    try {
      const p: any = getProfile()?.settings || {};
      const pers = p.personal || {};
      const life = p.lifestyle || {};
      const train = p.training || {};
      const labs = p.labs?.summary || {};
      const pharma = p.pharma || {};
      if (pers.weight) setWeight(Number(pers.weight));
      if (pers.height) setHeight(Number(pers.height));
      if (pers.age) setAge(Number(pers.age));
      if (pers.sex) setSex(pers.sex === 'female' ? 'female' : 'male');
      if (pers.bodyFat) setBodyFat(Number(pers.bodyFat));
      if (pers.neckCm) setNeck(Number(pers.neckCm));
      if (pers.waistCm) setWaist(Number(pers.waistCm));
      if (pers.hipCm) setHip(Number(pers.hipCm));
      if (life.dailySteps) setSteps(Number(life.dailySteps));
      if (life.activityLevel) {
        const al = Number(life.activityLevel);
        setActivityLevel(al >= 7 ? 'high' : al >= 4 ? 'medium' : 'low');
      }
      if (train.daysPerWeek) setTrainingDays(Number(train.daysPerWeek));
      if (typeof life.sleepHours === 'number') setSleepHours(Number(life.sleepHours));
      if (typeof life.stressLevel === 'number') setStress(Math.round(Number(life.stressLevel)));
      const sleepQMap: Record<string, number> = { good: 5, fair: 3, poor: 1 };
      if (life.sleepQuality && sleepQMap[life.sleepQuality]) setSleepQuality(sleepQMap[life.sleepQuality]);
      if (typeof life.caffeineMg === 'number') setCaffeineMg(Number(life.caffeineMg));
      if (typeof life.alcoholG === 'number') {
        setAlcoholG(Number(life.alcoholG));
      } else if (typeof p.nutrition?.alcoholPerWeek === 'number' && Number(p.nutrition.alcoholPerWeek) > 0) {
        setAlcoholG(Math.round((Number(p.nutrition.alcoholPerWeek) * 14) / 7));
      }
      if (life.lastPeriodStart && pers.sex === 'female') {
        const startMs = Date.parse(life.lastPeriodStart);
        if (Number.isFinite(startMs)) {
          const cycleLen = Math.max(21, Math.min(35, Number(life.cycleLengthDays) || 28));
          const dayInCycle = ((Math.floor((Date.now() - startMs) / 86400000) % cycleLen) + cycleLen) % cycleLen;
          setMenstrualPhase(dayInCycle < Math.round(cycleLen / 2) ? 'follicular' : 'luteal');
        }
      } else if (pers.menstrualPhase) {
        setMenstrualPhase(pers.menstrualPhase);
      }
      const hctLab = labs['HCT'] || labs['Hct'] || labs['hematocrit'] || labs['Гематокрит'];
      if (hctLab?.value) setHct(Number(hctLab.value));
      const hgbLab = labs['HGB'] || labs['Hgb'] || labs['hemoglobin'];
      if (hgbLab?.value) setHgb(Number(hgbLab.value));
      const ferrLab = labs['FERRITIN'] || labs['Ferritin'] || labs['ферритин'];
      if (ferrLab?.value) setFerritin(Number(ferrLab.value));
      const gfrLab = labs['EGFR'] || labs['eGFR'] || labs['GFR'] || labs['gfr'];
      if (gfrLab?.value) setGfr(Number(gfrLab.value));
      const tshLab = labs['TSH'] || labs['tsh'];
      if (tshLab?.value) setTsh(Number(tshLab.value));
      const tgLab = labs['TG'] || labs['triglycerides'] || labs['ТГ'];
      if (tgLab?.value != null && Number.isFinite(Number(tgLab.value)))
        setTgMgDl2(toMgDl('tg', Number(tgLab.value), tgLab.unit));
      const hdlLab = labs['HDL'] || labs['hdl'] || labs['HDLc'] || labs['ЛПВП'];
      if (hdlLab?.value != null && Number.isFinite(Number(hdlLab.value)))
        setHdlMgDl(toMgDl('hdl', Number(hdlLab.value), hdlLab.unit));
      const glucLab = labs['GLUCOSE'] || labs['glucose'] || labs['Глюкоза'];
      if (glucLab?.value != null && Number.isFinite(Number(glucLab.value)))
        setGlucoseMgDl(toMgDl('glucose', Number(glucLab.value), glucLab.unit));
      if (typeof life.dailyWaterLiters === 'number') {
        waterOriginRef.current = 'profile';
        setWaterL(Number(life.dailyWaterLiters));
      }
      if (typeof p.nutrition?.sodiumG === 'number') setSodiumG(Number(p.nutrition.sodiumG));
      if (typeof p.nutrition?.potassiumG === 'number') setPotassiumG(Number(p.nutrition.potassiumG));
      if (typeof p.goals?.targetWeight === 'number') setTargetWeight(Number(p.goals.targetWeight));
      if (Array.isArray(pharma.currentSubstances) && pharma.currentSubstances.length > 0) {
        setOnAAS(true);
        const sumDose = pharma.currentSubstances.reduce(
          (s: any, sub: any) => s + (Number(sub.doseMg) || Number(sub.doseValue) || 0),
          0,
        );
        if (sumDose > 0) setAasDose(Math.min(3000, Math.round(sumDose)));
      }
    } catch {}
  }, []);
  const snapshot = useMemo(
    () => ({
      weight,
      height,
      age,
      sex,
      bodyFat,
      bodyFatSource: bfPresetRef.current ? 'preset' : bodyFatTouchedRef.current ? 'user' : 'none',
      neck,
      waist,
      hip,
      steps,
      cardioMin,
      trainingDays,
      activityLevel,
      profession,
      goal,
      stress,
      sleepHours,
      sleepQuality,
      onAAS,
      aasDose,
      climate,
      humidity,
      standingHours,
      fidgetLevel,
      sweatRate,
      sweatSodium,
      alcoholG,
      alcoholDays,
      caffeineMg,
      tsh,
      ft4,
      glucoseMgDl,
      insulinMuMl,
      skinfoldSum3,
      skinfoldSum4,
      biaResistance,
      deficitKcal,
      weeksInDeficit,
      weightLostKg,
      creatineUse,
      weeklyVolumeTons,
      targetWeight,
      weeksToGoal,
      menstrualPhase,
      sfaG,
      tgMgDl2,
      ggt,
      hct,
      hgb,
      ferritin,
      gfr,
      waterL,
      waterOrigin: waterOriginRef.current,
      sodiumG,
      potassiumG,
      metHoursPerWeek,
      leafScore,
      leafAnswers,
      leamAnswers,
      measuredRMR,
      boneFlag,
      menstrualFlag,
      preKg,
      postKg,
      fluidL,
      sweatHours,
      hdlMgDl,
      systolic,
      diastolic,
      ast,
      alt,
      plt,
      caffeineHoursSince,
      ironIntakeMg,
      trimester,
      lactating,
      ethnicity,
      postBariatric,
      untreatedHypo,
      acclimated,
      proteinSource,
      proteinMeals,
      edeScore,
      lowT,
      lowBMD,
      t3Low,
      sweatIntensity,
      sweatEnv,
      compareIds,
      fiberG,
      omega3G,
      scheduleText,
      carbLoadDays,
      carbGPerKg,
      sodiumLoadDays,
      sodiumGPerDay,
      projectionYears,
      projectionMode,
      useMeasuredSweat,
      manualLabs: Object.keys(manualLabsRef.current),
    }),
    [
      weight,
      height,
      age,
      sex,
      bodyFat,
      neck,
      waist,
      hip,
      steps,
      cardioMin,
      trainingDays,
      activityLevel,
      profession,
      goal,
      stress,
      sleepHours,
      sleepQuality,
      onAAS,
      aasDose,
      climate,
      humidity,
      standingHours,
      fidgetLevel,
      sweatRate,
      sweatSodium,
      alcoholG,
      alcoholDays,
      caffeineMg,
      tsh,
      ft4,
      glucoseMgDl,
      insulinMuMl,
      skinfoldSum3,
      skinfoldSum4,
      biaResistance,
      deficitKcal,
      weeksInDeficit,
      weightLostKg,
      creatineUse,
      weeklyVolumeTons,
      targetWeight,
      weeksToGoal,
      menstrualPhase,
      sfaG,
      tgMgDl2,
      ggt,
      hct,
      hgb,
      ferritin,
      gfr,
      waterL,
      sodiumG,
      potassiumG,
      metHoursPerWeek,
      leafScore,
      leafAnswers,
      leamAnswers,
      measuredRMR,
      boneFlag,
      menstrualFlag,
      preKg,
      postKg,
      fluidL,
      sweatHours,
      hdlMgDl,
      systolic,
      diastolic,
      ast,
      alt,
      plt,
      caffeineHoursSince,
      ironIntakeMg,
      trimester,
      lactating,
      ethnicity,
      postBariatric,
      untreatedHypo,
      acclimated,
      proteinSource,
      proteinMeals,
      edeScore,
      lowT,
      lowBMD,
      t3Low,
      sweatIntensity,
      sweatEnv,
      compareIds,
      fiberG,
      omega3G,
      scheduleText,
      carbLoadDays,
      carbGPerKg,
      sodiumLoadDays,
      sodiumGPerDay,
      projectionYears,
      projectionMode,
      useMeasuredSweat,
    ],
  );
  const snapReadyRef = useRef(false);
  useEffect(() => {
    if (!snapReadyRef.current) {
      snapReadyRef.current = true;
      return;
    }
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(snapshot));
    } catch {}
  }, [snapshot]);

  // Пот-тест считается ДО общего input: измеренный пот обязан попадать в воду, а не жить
  // только в карточке «Пот-тест» (было: тест показал 1.30 л/ч, а вода считалась по 600).
  // Пот-тест: пока вес «до/после» не вводили руками, держим их равными текущему весу.
  // Иначе при весе 95 кг в полях висело бы 83 из дефолта и замер считался бы по чужой массе.
  useEffect(() => {
    if (sweatTouchedRef.current) return;
    setPreKg(weight);
    setPostKg(weight);
  }, [weight]);
  const sweatV2 = useMemo(
    () =>
      calcSweatTestV2(
        useMeasuredSweat
          ? { preKg, postKg, fluidL, hours: sweatHours, sodiumMgPerL: sweatSodium, weightKg: weight, acclimated }
          : {
              hours: sweatHours,
              sodiumMgPerL: sweatSodium,
              weightKg: weight,
              intensity: sweatIntensity,
              environment: sweatEnv,
              acclimated,
            },
      ),
    [useMeasuredSweat, preKg, postKg, fluidL, sweatHours, sweatSodium, weight, acclimated, sweatIntensity, sweatEnv],
  );
  /** Измеренный пот (мл/ч) или null, если режим «Оценка»/данных нет. */
  const measuredSweatMlPerH = useMeasuredSweat && sweatV2?.measured ? Math.round(sweatV2.rateLPerH * 1000) : null;
  const effectiveSweatMlPerH = measuredSweatMlPerH ?? sweatRate;
  /** Periard: акклиматизация снижает [Na] пота на ~40% — считаем одинаково в воде и в пот-тесте. */
  const effectiveSweatNaMgPerL = Math.round(sweatSodium * (acclimated ? 0.6 : 1));
  /** Единая точка EEE (тоннаж ИЛИ сессии+кардио) — в EA уходит суточная доля. */
  const weeklyEee = useMemo(
    () => weeklyExerciseEnergy({ weeklyVolumeTons, trainingDays, cardioMin }),
    [weeklyVolumeTons, trainingDays, cardioMin],
  );

  /**
   * Аудит 2026-11: замеры % жира (JP3/JP7/Durnin/BIA/Navy) считались и показывались в плитке,
   * а в BMR/TDEE/EA уходил только РУЧНОЙ `% жира`. Без него движок оценивал LBM по Deurenberg —
   * плитка говорила 18%, а Katch-McArdle считался от ~24%: расклад TDEE не соответствовал цифре
   * на экране, и замер калипером «не работал».
   * `measuredBf` считается ДО `input` (без цикла input → fat → input) и содержит только измерения.
   */
  const measuredBf = useMemo(() => {
    try {
      const r = calcBodyFat({
        weight,
        height,
        age,
        sex,
        neck,
        waist,
        hip,
        skinfoldSum3,
        skinfoldSum4,
        biaResistanceOhm: biaResistance,
      } as any);
      return { direct: r.measured ?? undefined, navy: r.navy ?? undefined };
    } catch {
      return { direct: undefined as number | undefined, navy: undefined as number | undefined };
    }
  }, [weight, height, age, sex, neck, waist, hip, skinfoldSum3, skinfoldSum4, biaResistance]);
  /**
   * Приоритет % жира: ручной ввод в хабе (DEXA — точнее калипера) → калипер/Durnin/BIA →
   * значение из профиля → Navy (обхваты, оценка) → Deurenberg (в движке).
   * Раньше дефолтные 15 % из профиля молча перебивали калипер, и Katch считался не от той цифры.
   */
  const bfForCalc = bodyFatTouchedRef.current
    ? (bodyFat ?? measuredBf.direct ?? measuredBf.navy)
    : (measuredBf.direct ?? bodyFat ?? measuredBf.navy);
  const bfSource =
    bodyFatTouchedRef.current && bodyFat != null
      ? bfPresetRef.current
        ? 'пресет'
        : 'ручной ввод'
      : measuredBf.direct != null
        ? `замер ${Number(measuredBf.direct.toFixed(1))}%`
        : bodyFat != null
          ? 'профиль'
          : measuredBf.navy != null
            ? `Navy ${Number(measuredBf.navy.toFixed(1))}%`
            : 'Deurenberg';

  // Скрытые поля беременности/цикла не должны влиять на мужской расчёт (и после смены пола).
  const effTrimester = sex === 'female' ? trimester : 0;
  const effLactating = sex === 'female' ? lactating : 'none';
  const effMenstrualPhase = sex === 'female' ? menstrualPhase : 'none';

  const input: MetabolicInput = useMemo(
    () =>
      ({
        weight,
        height,
        age,
        sex,
        bodyFat: bfForCalc,
        // Хаба-решение о % жира главнее: плитка и BMR считают от ОДНОГО числа.
        bodyFatAuthoritative: bfForCalc != null,
        neck,
        waist,
        hip,
        steps,
        cardioMin,
        trainingDays,
        trainingHours: trainingDays * 1.15,
        activityLevel: activityLevel as any,
        profession,
        goal,
        onAAS,
        aasDose,
        stress,
        sleepHours,
        sleepQuality,
        acwr,
        climate,
        humidity,
        standingHours,
        fidgetLevel,
        sweatRate: effectiveSweatMlPerH,
        sweatSodiumMgPerL: effectiveSweatNaMgPerL,
        weightHistory: weightHistory.length >= 3 ? weightHistory : undefined,
        hct,
        hgb,
        ferritin,
        gfr,
        waterL,
        ironIntakeMg,
        alcoholG,
        alcoholDaysPerWeek: alcoholDays,
        caffeineMg,
        tsh,
        ft4,
        creatineUse,
        weeklyVolumeTons,
        menstrualPhase: effMenstrualPhase,
        targetWeight,
        fiberG,
        omega3G,
        skinfoldSum3,
        skinfoldSum4,
        biaResistanceOhm: biaResistance,
        glucoseMgDl,
        insulinMuMl,
        deficitKcal,
        weeksInDeficit,
        metHoursPerWeek,
        measuredRMR,
        leafScore,
        boneFlag,
        menstrualFlag,
        hdlMgDl,
        systolic,
        diastolic,
        ast,
        alt,
        plt,
        caffeineHoursSince,
        trimester: effTrimester || undefined,
        lactating: effLactating === 'none' ? undefined : effLactating,
        ethnicity,
        postBariatric,
        untreatedHypothyroid: untreatedHypo || undefined,
        acclimated,
        proteinSource,
      }) as any,
    [
      weight,
      height,
      age,
      sex,
      bfForCalc,
      neck,
      waist,
      hip,
      steps,
      cardioMin,
      trainingDays,
      activityLevel,
      profession,
      goal,
      onAAS,
      aasDose,
      stress,
      sleepHours,
      sleepQuality,
      acwr,
      climate,
      humidity,
      standingHours,
      fidgetLevel,
      effectiveSweatMlPerH,
      effectiveSweatNaMgPerL,
      weightHistory,
      hct,
      hgb,
      ferritin,
      gfr,
      waterL,
      ironIntakeMg,
      alcoholG,
      alcoholDays,
      caffeineMg,
      tsh,
      ft4,
      glucoseMgDl,
      insulinMuMl,
      skinfoldSum3,
      skinfoldSum4,
      biaResistance,
      deficitKcal,
      weeksInDeficit,
      creatineUse,
      weeklyVolumeTons,
      effMenstrualPhase,
      targetWeight,
      fiberG,
      omega3G,
      metHoursPerWeek,
      measuredRMR,
      leafScore,
      boneFlag,
      menstrualFlag,
      hdlMgDl,
      systolic,
      diastolic,
      ast,
      alt,
      plt,
      caffeineHoursSince,
      effTrimester,
      effLactating,
      ethnicity,
      postBariatric,
      untreatedHypo,
      acclimated,
      proteinSource,
    ],
  );

  const water = useMemo(() => calcWater(input), [input]);
  const stepsCalc = useMemo(() => calcSteps(input), [input]);
  const kbju = useMemo(() => calcKBJU(input), [input]);
  const fat = useMemo(() => calcBodyFat(input), [input]);
  const cortisol = useMemo(() => calcStressLoad(input), [input]);
  // Единый дефицит для AT/AT-range: если пользователь не ввёл — берём реальную разницу
  // TDEE (calcSteps, без цели) − итоговые ккал КБЖУ. Раньше AT считался от введённого
  // «дефицита», а при пустом поле — ни от чего, и полоса адаптации не совпадала с целью.
  const effectiveDeficit = useMemo(
    () => deficitKcal ?? Math.max(0, stepsCalc.tdeeNat - kbju.nat.kcal),
    [deficitKcal, stepsCalc, kbju],
  );
  // NEAT — единая точка PRO: neatPro (профессия), v1 calcNEAT удалён из UI
  const at = useMemo(
    () =>
      calcAdaptiveThermogenesis({
        weight,
        height,
        age,
        sex,
        bodyFat: bfForCalc,
        deficitKcal: effectiveDeficit,
        weeksInDeficit,
        weightLostKg,
      }),
    [weight, height, age, sex, bfForCalc, effectiveDeficit, weeksInDeficit, weightLostKg],
  );
  // reverse — единая точка PRO: reverseAuto (шаг по trend), v1 calcReverseDiet удалён из UI (движок оставлен для совместимости)
  const thyroid = useMemo(() => {
    const lab = calcThyroidImpact(ft4, tsh);
    // Нелеченый гипотиреоз снижает BMR на 12% (уже в computeBMR) даже без FT4/TSH —
    // не пишем «поправка не применяется», иначе подпись противоречит расчёту.
    if (!lab.known && untreatedHypo) {
      return { ...lab, known: true, mult: 0.88, note: 'Нелеченый гипотиреоз → BMR ×0.88 (FT4/TSH не заданы)' };
    }
    return lab;
  }, [ft4, tsh, untreatedHypo]);
  const homa = useMemo(() => calcHomaIRWrap(glucoseMgDl, insulinMuMl), [glucoseMgDl, insulinMuMl]);
  const lipid = useMemo(() => calcLipid(sfaG, fiberG, undefined), [sfaG, fiberG]);
  const fli = useMemo(() => {
    const bmi = weight / ((height || 180) / 100) ** 2;
    return calcFLIWrap({ bmi, waistCm: waist || 84, tgMgDl: tgMgDl2, ggt });
  }, [weight, height, waist, tgMgDl2, ggt]);
  const fiberSplit = useMemo(() => calcFiberSplit(kbju.fiber.nat), [kbju]);
  const hematology = useMemo(() => {
    let proteinPerKg: number | undefined;
    let fiberGV: number | undefined;
    let omega3GV: number | undefined;
    try {
      const p: any = getProfile()?.settings || {};
      proteinPerKg = p.nutrition?.proteinPerKg;
      fiberGV = fiberG ?? p.nutrition?.fiberG;
      omega3GV = omega3G ?? p.nutrition?.omega3G;
    } catch {}
    if (proteinPerKg == null) proteinPerKg = kbju?.nat?.protPerKg;
    if (fiberGV == null) fiberGV = kbju?.fiber?.nat;
    return calcHematology({
      weight,
      hct,
      hgb,
      ferritin,
      gfr,
      waterL,
      sodiumG,
      potassiumG,
      proteinPerKg,
      fiberG: fiberGV,
      omega3G: omega3GV,
      ironIntakeMg,
      onAAS,
      aasDose,
      sex,
    });
  }, [
    weight,
    hct,
    hgb,
    ferritin,
    gfr,
    waterL,
    sodiumG,
    potassiumG,
    onAAS,
    aasDose,
    sex,
    kbju,
    fiberG,
    omega3G,
    ironIntakeMg,
  ]);
  // Аудит 2026-11: журнал донаций был только «мёртвой» историей — совет «флеботомия» печатался
  // и через 3 дня после сдачи. Интервал между сдачами цельной крови ≥8 недель (ASA 2023,
  // донорские правила), поэтому свежая дата блокирует повтор и называется дата «не раньше».
  const donationGuard = useMemo(() => {
    if (!hematology.donation.needed) return null;
    const dates = donationLog
      .map((d) => d?.date)
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    if (!dates.length) return null;
    const lastDate = dates[dates.length - 1];
    const lastT = Date.parse(`${lastDate}T00:00:00`);
    if (!isFinite(lastT)) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((today.getTime() - lastT) / 86400000);
    if (days < 0) return null; // дата из будущего — не считаем
    const MIN_DAYS = 56;
    // local-дата: toISOString() в зонах восточнее UTC даёт вчерашний день
    const ready = new Date(lastT);
    ready.setDate(ready.getDate() + MIN_DAYS);
    const readyOn = localISODate(ready);
    return { lastDate, days, minDays: MIN_DAYS, readyOn, blocked: days < MIN_DAYS };
  }, [hematology, donationLog]);
  // Аудит 2026-11: при HCT>51 флаг вязкости зависит от воды, а вода теперь может быть «не задано».
  // Печатать «вязкость OK» без данных — неправда, поэтому честная подпись просит воду.
  const viscosityNeedsWater = hct != null && hct > 51 && waterL == null && !hematology.viscosityFlag;
  const viscosityShort = hematology.viscosityFlag
    ? '⚠ вязкость'
    : viscosityNeedsWater
      ? 'вязкость: вода?'
      : 'вязкость OK';
  const viscosityLong = hematology.viscosityFlag
    ? '⚠ гипервязкость'
    : viscosityNeedsWater
      ? 'вязкость: введи воду'
      : 'вязкость OK';
  // Аудит 2026-11: точка «прогноз через 7 дней» (est:true после донации) рисовалась как измерение
  // и попадала в Δ за период. Считаем Δ/шаг только по лабораторным точкам, прогноз подписываем.
  const hctStats = useMemo(() => {
    const measured = hctHistory.filter((p) => !p.est);
    const round1 = (n: number) => Math.round(n * 10) / 10;
    return {
      measured: measured.length,
      forecast: hctHistory.length - measured.length,
      delta: measured.length >= 2 ? round1(measured[measured.length - 1].hct - measured[0].hct) : null,
      lastStep:
        measured.length >= 3 ? round1(measured[measured.length - 1].hct - measured[measured.length - 2].hct) : null,
    };
  }, [hctHistory]);
  // Аудит 2026-11: EA считалась от `diaryAvgKcal ?? kbju.nat.kcal`, но подпись всегда печатала
  // план (`kbju.nat.kcal`) — при заполненном дневнике число EA было от дневника, а подпись от плана.
  const eaIntakeKcal = useMemo(
    () => diaryAvgKcal ?? (onAAS ? kbju.aas.kcal : kbju.nat.kcal),
    [diaryAvgKcal, onAAS, kbju],
  );
  const ea = useMemo(() => {
    const intake = eaIntakeKcal;
    // EEE — энергия упражнений В СУТКИ (движок сам делает ×0.85 net, Loucks).
    // Недельный объём (тоннаж ИЛИ сессии+кардио) считается одной функцией и делится на 7.
    const eeeDaily = Math.max(0, Math.round(weeklyEee.kcalPerWeek / 7));
    return calcEnergyAvailability({
      weight,
      bodyFat: bfForCalc,
      height: height || 180,
      heightCm: height,
      lean: kbju.nat.lean,
      intakeKcal: intake,
      eeeKcal: eeeDaily,
      trainingDays,
      sex,
    } as any);
  }, [weight, bfForCalc, height, kbju, trainingDays, weeklyVolumeTons, cardioMin, eaIntakeKcal, sex, weeklyEee]);
  const eeeDailyKcal = useMemo(() => Math.max(0, Math.round(weeklyEee.kcalPerWeek / 7)), [weeklyEee]);
  const lbmPres = useMemo(() => {
    // Аудит 2026-11 §1.61: пороги Helms (2.6+ г/кг) — на кг СУХОЙ массы, а kbju.nat.protPerKg —
    // на кг веса тела. На 35–40% жира оценка сохранения LBM завышалась (2.1 г/кг веса читалось
    // как «высокое сохранение» при 3+ г/кг lean). Считаем честно по lean.
    const perLeanG = kbju.nat.lean > 0 ? kbju.nat.p / kbju.nat.lean : kbju.nat.protPerKg;
    return calcLBMPreservation({ proteinGPerKg: perLeanG, deficitKcal: effectiveDeficit, trainingDays, ea: ea?.ea });
  }, [kbju, trainingDays, ea, effectiveDeficit]);
  const psmf = useMemo(() => checkPSMFWrap(ea.ea), [ea.ea]);
  const menstrual = useMemo(() => calcMenstrualWater(effMenstrualPhase), [effMenstrualPhase]);
  const alcohol = useMemo(() => calcAlcohol(alcoholG ?? 0, weight), [alcoholG, weight]);
  // белок — единая точка PRO: proteinPro (DIAAS + 60+), v1 calcProteinTiming удалён из UI
  const maintenance = useMemo(() => {
    // Аудит 2026-11: раньше при пустом дневнике сюда подставлялась цель КБЖУ (`kbju.nat.kcal`)
    // и finder печатал «intake 2450» как измеренный факт. Вес знает, сколько съедено, только из
    // дневника — без него карточка должна просить данные, а не считать TDEE по собственному плану.
    return calcMaintenanceFinder(weightHistory, diaryAvgKcal, bfForCalc);
  }, [weightHistory, diaryAvgKcal, bfForCalc]);
  // цель — единая точка PRO: goalV2 (Helms caps + diet-break), v1 calcGoalTimeline удалён из UI
  const leafCalc = useMemo(() => calcLeafScore(leafAnswers), [leafAnswers]);
  // адаптив — единая точка PRO: adaptiveV3 (EMA-28д), v1 calcAdaptiveTDEE удалён из UI
  // пот — единая точка PRO: sweatV2 (измеренный/оценка + BHI v2), v1 calcSweatTest удалён из UI
  // RED-S — единая точка PRO: cat2 (traffic-light), v1 calcRedsScreening удалён из UI
  const whtr = useMemo(() => calcWHtR(waist, height), [waist, height]);
  const absi = useMemo(() => calcABSI(waist, height, weight), [waist, height, weight]);
  // BAI считается по обхвату бёдер; у мужчин поле скрыто, поэтому дефолтные 96 см не выдаём за BAI.
  const bai = useMemo(() => (sex === 'female' && hip ? calcBAI(hip, height) : null), [sex, hip, height]);
  const tyg = useMemo(() => calcTyG(tgMgDl2, glucoseMgDl), [tgMgDl2, glucoseMgDl]);
  const mets = useMemo(
    () => calcMetSWrapper({ waistCm: waist, tgMgDl: tgMgDl2, hdlMgDl, systolic, diastolic, glucoseMgDl, sex }),
    [waist, tgMgDl2, hdlMgDl, systolic, diastolic, glucoseMgDl, sex],
  );
  const fib4 = useMemo(() => calcFIB4(age, ast, alt, plt), [age, ast, alt, plt]);
  const apri = useMemo(() => calcAPRI(ast, plt), [ast, plt]);
  const quicki = useMemo(() => calcQUICKI(glucoseMgDl, insulinMuMl), [glucoseMgDl, insulinMuMl]);
  const caffeineCurve = useMemo(
    () => calcCaffeineCurve(caffeineMg ?? 0, caffeineHoursSince, weight),
    [caffeineMg, caffeineHoursSince, weight],
  );
  const caffeineKnown = caffeineMg != null;
  const refeedNeed = useMemo(
    () => calcRefeedNeed(weeksInDeficit, bfForCalc, ea?.ea ?? null, sex),
    [weeksInDeficit, bfForCalc, ea, sex],
  );
  const carbLoad = useMemo(() => calcCarbLoading(weight, carbLoadDays, carbGPerKg), [weight, carbLoadDays, carbGPerKg]);
  const sodiumLoad = useMemo(
    () => calcSodiumLoading(weight, sodiumLoadDays, sodiumGPerDay),
    [weight, sodiumLoadDays, sodiumGPerDay],
  );
  const bodyCompProj = useMemo(
    () =>
      calcBodyCompProjection({
        weight,
        height,
        bodyFat: bfForCalc ?? fat.current,
        years: projectionYears,
        mode: projectionMode,
      }),
    [weight, height, bfForCalc, fat, projectionYears, projectionMode],
  );
  const parsedSchedule = useMemo(() => parseWeeklyScheduleTextPro(scheduleText), [scheduleText]);
  const scheduleMetHours = useMemo(() => (parsedSchedule ? buildMetHoursPro(parsedSchedule) : 0), [parsedSchedule]);
  // напитки — единая точка PRO: beverageV2 (BHI Maughan), v1 удалён
  // PRO v4 memos
  const adaptiveV3 = useMemo(() => {
    if (!weightHistory || weightHistory.length < 7 || !diaryAvgKcal) return null;
    // intakeHistory 28д — date-join внутри движка; гейт плотности по длине серии (окно v3), не по 7д
    return calcAdaptiveTDEEv3({
      weightHistory,
      avgIntakeKcal: diaryAvgKcal,
      bodyFatPct: bfForCalc,
      goal,
      logDays: intakeSeries.length,
      intakeHistory: intakeSeries.length >= 5 ? intakeSeries : undefined,
    });
  }, [weightHistory, diaryAvgKcal, bfForCalc, goal, intakeSeries]);
  const leamCalc = useMemo(() => calcLeamScore(leamAnswers), [leamAnswers]);
  const leafAnswered = useMemo(() => (sex === 'female' ? leafAnswers.filter(Boolean).length : 0), [leafAnswers, sex]);
  const leamAnswered = useMemo(() => (sex === 'male' ? leamAnswers.filter(Boolean).length : 0), [leamAnswers, sex]);
  const ferritinLow = ferritin != null && ferritin < 30;
  const cat2HasData =
    ea?.ea != null ||
    leafAnswered > 0 ||
    leamAnswered > 0 ||
    edeScore != null ||
    measuredRMR != null ||
    boneFlag ||
    (sex === 'female' && menstrualFlag) ||
    (sex === 'male' && lowT) ||
    lowBMD ||
    t3Low ||
    ferritinLow;
  const metsChecked =
    (waist != null ? 1 : 0) +
    (tgMgDl2 != null ? 1 : 0) +
    (hdlMgDl != null ? 1 : 0) +
    (systolic != null && diastolic != null ? 1 : 0) +
    (glucoseMgDl != null ? 1 : 0);

  const cat2 = useMemo(() => {
    const rmrRatio = measuredRMR != null && kbju.nat.bmr ? measuredRMR / kbju.nat.bmr : undefined;
    const ls = leafCalc ? leafCalc.score : leafScore;
    return calcRedsCAT2({
      ea: ea?.ea ?? null,
      sex,
      leafScore: leafAnswered > 0 ? ls : undefined,
      leamScore: leamAnswered > 0 ? leamCalc.score : undefined,
      edeScore: edeScore ?? undefined,
      rmrRatio,
      boneFlag,
      menstrualFlag,
      lowTestosterone: lowT,
      lowBMD: lowBMD,
      ferritinLow: ferritin != null && ferritin < 30,
      t3Low,
    });
  }, [
    ea,
    sex,
    leafScore,
    leafCalc,
    leafAnswered,
    leamCalc,
    leamAnswered,
    edeScore,
    measuredRMR,
    kbju,
    boneFlag,
    menstrualFlag,
    lowT,
    lowBMD,
    ferritin,
    t3Low,
  ]);
  const beverageV2 = useMemo(
    () => (sweatV2 ? calcBeverageRankV2(sweatV2.totalLossMl, sweatV2.elect.sodiumMg, sweatHours) : []),
    [sweatV2, sweatHours],
  );
  const tgHdl = useMemo(() => calcTGHDLWrap(tgMgDl2, hdlMgDl), [tgMgDl2, hdlMgDl]);
  const bmiNow = useMemo(() => weight / ((height || 180) / 100) ** 2, [weight, height]);
  const lapV = useMemo(() => calcLAPWrap(waist, tgMgDl2, sex), [waist, tgMgDl2, sex]);
  const vaiV = useMemo(
    () => calcVAIWrap({ waistCm: waist, bmi: bmiNow, tgMgDl: tgMgDl2, hdlMgDl, sex }),
    [waist, bmiNow, tgMgDl2, hdlMgDl, sex],
  );
  const fmiV = useMemo(() => calcFMIWrap(weight, bfForCalc ?? fat.current, height), [weight, bfForCalc, fat, height]);
  const boerLBM = useMemo(() => boerLeanBodyMass(weight, height, sex), [weight, height, sex]);
  const alcoholChronic = useMemo(() => calcAlcoholChronic(alcoholG ?? 0, alcoholDays), [alcoholG, alcoholDays]);
  const proteinPro = useMemo(
    () => calcProteinTimingPro(onAAS ? kbju.aas.p : kbju.nat.p, weight, proteinMeals, proteinSource, age),
    [kbju, weight, onAAS, proteinMeals, proteinSource, age],
  );
  const neatPro = useMemo(
    () =>
      calcNEATPro({
        weight,
        profession: profession === 'auto' ? undefined : profession,
        standingHours,
        fidgetLevel,
        steps,
        height,
      }),
    [weight, profession, standingHours, fidgetLevel, steps, height],
  );
  const atRange = useMemo(
    () => calcATRange({ tdee: stepsCalc.tdeeNat, deficitKcal: effectiveDeficit, weeksInDeficit, weightLostKg }),
    [stepsCalc, effectiveDeficit, weeksInDeficit, weightLostKg],
  );
  const reverseAuto = useMemo(() => {
    const curKcal = diaryAvgKcal ?? (onAAS ? kbju.aas.kcal : kbju.nat.kcal);
    const targetKcal = (onAAS ? stepsCalc.tdeeAAS : stepsCalc.tdeeNat) || curKcal + 400;
    const trend = adaptiveV3?.trend ?? 0;
    return calcReverseDietAuto(curKcal, targetKcal, trend);
  }, [diaryAvgKcal, kbju, onAAS, adaptiveV3, stepsCalc]);
  const goalV2 = useMemo(
    () =>
      targetWeight
        ? calcGoalTimelineV2({
            weight,
            targetWeight,
            tdee: stepsCalc.tdeeNat,
            bodyFat: bfForCalc,
            withDietBreaks: true,
          })
        : null,
    [weight, targetWeight, stepsCalc, bfForCalc],
  );
  const dietBreakPlan = useMemo(() => {
    // Аудит 2026-11: план строился от «всех недель × 0.75» — догадка, из-за которой длина
    // плана не совпадала со сроком цели. Теперь берём реальные недели дефицита из goalV2,
    // и длина плана = недели дефицита + брейки, ровно как в сроке.
    if (!goalV2 || goalV2.deficitWeeks <= 0) return null;
    return buildDietBreakPlan(goalV2.deficitWeeks, {
      breakEvery: 6,
      breakWeeks: goalV2.breakWeeks,
      deficitKcalDelta: Math.round(kbju.nat.kcal - stepsCalc.tdeeNat),
    });
  }, [goalV2, kbju, stepsCalc]);
  const pregAdd = useMemo(
    () =>
      pregnancyAdd({
        weight,
        height,
        age,
        sex,
        trimester: effTrimester || undefined,
        lactating: effLactating === 'none' ? null : effLactating,
      } as any),
    [weight, height, age, sex, effTrimester, effLactating],
  );
  const palPro = useMemo(
    () =>
      calcPALPro({
        weight,
        height,
        age,
        sex,
        activityLevel: activityLevel as any,
        profession,
        metHoursPerWeek,
        standingHours,
        fidgetLevel,
        steps,
        trainingDays,
        cardioMin,
        weeklyVolumeTons,
      } as any),
    [
      weight,
      height,
      age,
      sex,
      activityLevel,
      profession,
      metHoursPerWeek,
      standingHours,
      fidgetLevel,
      steps,
      trainingDays,
      cardioMin,
      weeklyVolumeTons,
    ],
  );
  const oneAnswer = useMemo(() => {
    // Аудит 2026-11: `calcSteps.tdeeNat` УЖЕ содержит беременность/лактацию (pregAdd),
    // поэтому в `buildOneAnswerPro` уходит база БЕЗ неё — иначе +340/+452 считались
    // дважды (плитка TDEE и её cut/bulk-цели были завышены на 340–452 ккал).
    const baseTdee = stepsCalc.tdeeNat - pregAdd;
    // Аудит 2026-11: adaptive-v3 с 2 днями дневника и 7 взвешиваниями — это «ориентир», а не
    // TDEE (движок сам помечает adherence.sufficient=false). Такой оценкой нельзя подменять
    // главное число и все цели: она остаётся в блоке AT как ориентир, а плитка считает по формуле.
    const adaptiveTrusted = adaptiveV3 && adaptiveV3.adherence?.sufficient ? adaptiveV3 : null;
    const pro = buildOneAnswerPro({
      formulaTDEE: baseTdee,
      adaptiveV3: adaptiveTrusted,
      waterMl: onAAS ? water.aas : water.nat,
      ea: ea?.ea ?? null,
      pregnancyAddKcal: pregAdd,
    });
    return { ...pro, eaZone: ea?.zone, metsScore: mets.score, tdeeFromAdaptive: !!adaptiveTrusted };
  }, [adaptiveV3, stepsCalc, water, onAAS, ea, mets, pregAdd]);
  // модель графика v3: сырой вес (тот же фильтр, что в движке) + EMA + intake по датам
  const emaChartModel = useMemo(() => {
    if (!adaptiveV3 || adaptiveV3.emaSeries.length < 2) return null;
    const raw = weightHistory
      .filter((p) => typeof p.kg === 'number' && isFinite(p.kg) && p.kg > 20 && p.kg < 400)
      .slice(-28)
      .map((p) => p.kg)
      .slice(-adaptiveV3.emaSeries.length);
    if (raw.length < 2) return null;
    const byDate: Record<string, number> = {};
    for (const p of intakeSeries) byDate[p.date] = p.kcal;
    return { ema: adaptiveV3.emaSeries, raw, byDate, tdee: adaptiveV3.tdee };
  }, [adaptiveV3, weightHistory, intakeSeries]);

  // Срок до цели: поле «Целевых недель» раньше ни на что не влияло.
  const deadline = useMemo(() => {
    if (!targetWeight || !weeksToGoal) return null;
    return calcDeadlineFeasibility({
      weight,
      targetWeight,
      weeks: weeksToGoal,
      tdee: stepsCalc.tdeeNat,
      plannedKcal: onAAS ? kbju.aas.kcal : kbju.nat.kcal,
      bodyFat: bfForCalc,
    });
  }, [targetWeight, weeksToGoal, weight, stepsCalc, onAAS, kbju, bfForCalc]);

  // сценарии
  const [scenarios, setScenarios] = useState<Array<{ id: string; name: string; snapshot: any }>>(() => {
    try {
      const raw = localStorage.getItem(SCENARIOS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(
        (s: any) =>
          s &&
          typeof s === 'object' &&
          typeof s.id === 'string' &&
          typeof s.name === 'string' &&
          s.snapshot &&
          typeof s.snapshot === 'object',
      );
    } catch {
      return [];
    }
  });
  const saveScenario = useCallback(() => {
    // Монотонный номер (max+1): после 6-го сценария и после удаления не плодим дубли имён.
    const maxNum = scenarios.reduce((m, s) => {
      const hit = /^Сценарий\s+(\d+)/.exec(String(s.name || ''));
      return hit ? Math.max(m, Number(hit[1])) : m;
    }, 0);
    const name = `Сценарий ${maxNum + 1} · ${new Date().toLocaleDateString('ru-RU')} · ${weight}кг ${GOAL_LABEL[goal]}`;
    // Полный снапшот, а не 22 поля: иначе сценарий терял лабы, сон/стресс, пот, климат,
    // клетчатку/омега-3 — и сравнение сценариев физически не могло их показать.
    const next = [...scenarios, { id: Date.now().toString(), name, snapshot }].slice(-6);
    try {
      localStorage.setItem(SCENARIOS_KEY, JSON.stringify(next));
    } catch {
      showToast('Не удалось сохранить сценарий — хранилище недоступно');
      return;
    }
    setScenarios(next);
    showToast(
      scenarios.length >= 6
        ? `Сценарий сохранён; хранится до 6 — самый старый вытеснен`
        : `Сценарий "${name}" сохранён`,
    );
  }, [scenarios, snapshot, weight, goal, showToast]);
  const loadScenario = useCallback(
    (id: string) => {
      const sc = scenarios.find((s) => s.id === id);
      if (!sc) return;
      // Та же логика, что и для автосохранения v6: одно место правды, ничего не забыто.
      applySnapshot(sc.snapshot, { markLabs: true });
      clearSavedHematologyAdvice();
      showToast(`Сценарий "${sc.name}" загружен`);
    },
    [scenarios, applySnapshot, showToast, clearSavedHematologyAdvice],
  );
  const scenarioDiff = useMemo(() => {
    if (compareIds.length !== 2) return null;
    const a = scenarios.find((s) => s.id === compareIds[0])?.snapshot;
    const b = scenarios.find((s) => s.id === compareIds[1])?.snapshot;
    if (!a || !b) return null;
    return diffMetabolicSnapshots(a, b);
  }, [compareIds, scenarios]);
  const renameScenario = useCallback(() => {
    if (!renameId) return;
    const name = renameDraft.trim();
    if (!name) {
      showToast('Имя пустое — не переименовал');
      return;
    }
    const next = scenarios.map((s) => (s.id === renameId ? { ...s, name } : s));
    try {
      localStorage.setItem(SCENARIOS_KEY, JSON.stringify(next));
    } catch {
      showToast('Не удалось переименовать сценарий — хранилище недоступно');
      return;
    }
    setScenarios(next);
    setRenameId(null);
    showToast(`Сценарий переименован: ${name}`);
  }, [renameId, renameDraft, scenarios, showToast]);
  const deleteScenario = useCallback(
    (id: string) => {
      const next = scenarios.filter((s) => s.id !== id);
      try {
        localStorage.setItem(SCENARIOS_KEY, JSON.stringify(next));
      } catch {
        showToast('Не удалось удалить сценарий — хранилище недоступно');
        return;
      }
      setScenarios(next);
      // Аудит 2026-11: удалённый сценарий оставался в compareIds — сравнение молча ломалось
      // (diff = null), а следующая отметка давала пару [удалённый, новый].
      setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev));
    },
    [scenarios, showToast],
  );
  /** Записать профили пота: true только при реальной записи (иначе UI не врёт «сохранено»). */
  const persistSweatProfiles = useCallback((next: Record<string, { rate: number; sodium: number }>): boolean => {
    try {
      localStorage.setItem(SWEAT_PROFILES_KEY, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }, []);

  /** Перейти к калькулятору: режим + его группа + прокрутка к результатам. */
  const go = useCallback((m: Mode, step?: 1 | 2 | 3 | 4) => {
    setMode(m);
    setGroup(GROUP_OF[m]);
    if (step) setWizardStep(step);
    requestAnimationFrame(() => {
      // Шаг мастера выше результатов: ведём к полям шага, а не вниз к селектору.
      const el = step ? wizardRef.current : resultsRef.current;
      try {
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch {}
    });
  }, []);
  /** Перейти к шагу мастера (с подсветкой). */
  const goStep = useCallback((n: 1 | 2 | 3 | 4) => {
    setWizardStep(n);
    requestAnimationFrame(() => {
      try {
        const el = wizardRef.current;
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch {}
    });
  }, []);
  /** Полный сброс ввода: снапшот + опциональные поля. Профиль и история не трогаются. */
  const resetAll = useCallback(() => {
    try {
      localStorage.removeItem(SNAP_KEY);
    } catch {}
    clearSavedHematologyAdvice();
    manualLabsRef.current = {};
    sweatTouchedRef.current = false;
    bodyFatTouchedRef.current = false;
    bfPresetRef.current = false;
    // Лабы и замеры
    setBodyFat(undefined);
    setHct(undefined);
    setHgb(undefined);
    setFerritin(undefined);
    setGfr(undefined);
    setHdlMgDl(undefined);
    setAst(undefined);
    setAlt(undefined);
    setPlt(undefined);
    setTgMgDl2(undefined);
    setGlucoseMgDl(undefined);
    setInsulinMuMl(undefined);
    setTsh(undefined);
    setFt4(undefined);
    setSfaG(undefined);
    setGgt(undefined);
    setFiberG(undefined);
    setOmega3G(undefined);
    setSkinfoldSum3(undefined);
    setSkinfoldSum4(undefined);
    setBiaResistance(undefined);
    setSystolic(undefined);
    setDiastolic(undefined);
    setIronIntakeMg(undefined);
    // Цель, дефицит, объём
    setDeficitKcal(undefined);
    setWeeksInDeficit(undefined);
    setWeightLostKg(undefined);
    setTargetWeight(undefined);
    setWeeksToGoal(undefined);
    setMetHoursPerWeek(undefined);
    setMeasuredRMR(undefined);
    setEdeScore(undefined);
    setWeeklyVolumeTons(undefined);
    // Анкеты и флаги
    setLeafAnswers(Array(8).fill(false));
    setLeafScore(undefined);
    setLeamAnswers(Array(6).fill(false));
    setBoneFlag(false);
    setMenstrualFlag(false);
    setLowT(false);
    setLowBMD(false);
    setT3Low(false);
    setPostBariatric(false);
    setAcclimated(false);
    setUntreatedHypo(false);
    setCreatineUse(false);
    // Аудит 2026-11: «Сброс» обещал «поля снова пустые», но оставлял климат, пот, сон/стресс,
    // тест пота, расписание, загрузки, горизонт прогноза, профессию и ААС — значения
    // продолжали влиять на расчёт после сброса.
    setStress(5);
    setSleepHours(7);
    setSleepQuality(3);
    setClimate('temperate');
    setHumidity(undefined);
    setStandingHours(2);
    setFidgetLevel(2);
    setSweatRate(600);
    setSweatSodium(900);
    setSweatIntensity('moderate');
    setSweatEnv('temperate');
    setUseMeasuredSweat(true);
    setPreKg(weight);
    setPostKg(weight);
    setFluidL(0);
    setSweatHours(1);
    setAlcoholG(undefined);
    setAlcoholDays(0);
    setCaffeineMg(undefined);
    setCaffeineHoursSince(2);
    setWaterL(undefined);
    waterOriginRef.current = null;
    setSodiumG(undefined);
    setPotassiumG(undefined);
    setScheduleText('');
    setCarbLoadDays(2);
    setCarbGPerKg(10);
    setSodiumLoadDays(2);
    setSodiumGPerDay(5);
    setProjectionYears(3);
    setProjectionMode('hold_bf');
    setProteinMeals(4);
    setProfession('sedentary');
    setTrimester(0);
    setLactating('none');
    setEthnicity('european');
    setMenstrualPhase('none');
    setProteinSource('mixed');
    setGoal('maintain');
    try {
      const p: any = getProfile()?.settings || {};
      const life = p.lifestyle || {};
      const al = Number(life.activityLevel);
      setActivityLevel(life.activityLevel ? (al >= 7 ? 'high' : al >= 4 ? 'medium' : 'low') : 'medium');
    } catch {
      setActivityLevel('medium');
    }
    setOnAAS(false);
    setAasDose(500);
    setCompareIds([]);
    setWizardStep(1);
    showToast(
      'Ввод сброшен: лабы, замеры, железо, пот, климат, сон — пусто; цель — поддержание. Вес/рост/активность из профиля не тронуты; журнал HCT/донаций и профили пота сохранены (убрать — кнопками ↺)',
    );
  }, [showToast, weight, clearSavedHematologyAdvice]);

  /**
   * Пресет — это «пример профиля», а не замер. `% жира` из пресета обязан победить
   * старый калипер/BIA (иначе «Бикини 55кг» давала TDEE от прошлых обхватов),
   * поэтому ставим `bodyFatTouchedRef` и запоминаем источник «пресет».
   */
  const applyPreset = useCallback(
    (p: (typeof MH_PRESETS)[number]) => {
      setWeight(p.weight);
      setHeight(p.height);
      setAge(p.age);
      if (p.sex) setSex(p.sex);
      setActivityLevel(p.activityLevel);
      setTrainingDays(p.trainingDays);
      if (p.cardioMin != null) setCardioMin(p.cardioMin);
      if (p.bodyFat != null) {
        bodyFatTouchedRef.current = true;
        bfPresetRef.current = true;
        setBodyFat(p.bodyFat);
      } else if (bfPresetRef.current) {
        // Предыдущий пресет оставил свой % жира — снимаем его, иначе он «прилипает» к другому телу.
        bodyFatTouchedRef.current = false;
        bfPresetRef.current = false;
        setBodyFat(undefined);
      }
      showToast(
        `Пресет «${p.label}»: вес ${p.weight}кг, рост ${p.height}см${p.bodyFat != null ? `, жир ${p.bodyFat}%` : ''} — замеры и лабы не тронуты`,
      );
    },
    [showToast],
  );

  /** Цвет столбика HCT по полу (те же пороги, что в движке: м 48/51/54, ж 44/48/52). */
  const hctZoneColor = (v: number): string => {
    const [ery, block] = sex === 'female' ? [48, 52] : [51, 54];
    const attention = sex === 'female' ? 44 : 48;
    return v > block
      ? 'var(--mh-danger, #ef4444)'
      : v > ery
        ? 'var(--mh-warning, #f59e0b)'
        : v >= attention
          ? 'var(--mh-yellow, #eab308)'
          : 'var(--mh-success, #22c55e)';
  };

  /** Подтянуть профиль в хаб (ручные лабы и вручную заданный % жира не трогаем). */
  const syncFromProfile = useCallback(() => {
    try {
      const p: any = getProfile()?.settings || {};
      const pers = p.personal || {};
      const life = p.lifestyle || {};
      const train = p.training || {};
      if (typeof pers.weight === 'number' && pers.weight > 20) setWeight(Number(pers.weight));
      if (typeof pers.height === 'number' && pers.height > 100) setHeight(Number(pers.height));
      if (typeof pers.age === 'number' && pers.age > 10) setAge(Number(pers.age));
      if (pers.sex) setSex(pers.sex === 'female' ? 'female' : 'male');
      if (typeof pers.bodyFat === 'number' && pers.bodyFat > 3 && !bodyFatTouchedRef.current) {
        bfPresetRef.current = false;
        setBodyFat(Number(pers.bodyFat));
      }
      if (typeof pers.neckCm === 'number') setNeck(Number(pers.neckCm));
      if (typeof pers.waistCm === 'number') setWaist(Number(pers.waistCm));
      if (typeof pers.hipCm === 'number') setHip(Number(pers.hipCm));
      if (typeof life.dailySteps === 'number') setSteps(Number(life.dailySteps));
      if (life.activityLevel) {
        const al = Number(life.activityLevel);
        setActivityLevel(al >= 7 ? 'high' : al >= 4 ? 'medium' : 'low');
      }
      if (train.daysPerWeek) setTrainingDays(Number(train.daysPerWeek));
      if (typeof life.sleepHours === 'number') setSleepHours(Number(life.sleepHours));
      if (typeof life.stressLevel === 'number') setStress(Math.round(Number(life.stressLevel)));
      const sqMap: Record<string, number> = { good: 5, fair: 3, poor: 1 };
      if (life.sleepQuality && sqMap[life.sleepQuality]) setSleepQuality(sqMap[life.sleepQuality]);
      if (typeof life.dailyWaterLiters === 'number' && life.dailyWaterLiters > 0 && waterOriginRef.current !== 'user') {
        waterOriginRef.current = 'profile';
        setWaterL(Number(life.dailyWaterLiters));
      }
      if (typeof p.nutrition?.sodiumG === 'number') setSodiumG(Number(p.nutrition.sodiumG));
      if (typeof p.nutrition?.potassiumG === 'number') setPotassiumG(Number(p.nutrition.potassiumG));
      if (typeof p.goals?.targetWeight === 'number') setTargetWeight(Number(p.goals.targetWeight));
      if (Array.isArray(p.pharma?.currentSubstances) && p.pharma.currentSubstances.length > 0) {
        setOnAAS(true);
        const sumDose = p.pharma.currentSubstances.reduce(
          (s: number, sub: any) => s + (Number(sub.doseMg) || Number(sub.doseValue) || 0),
          0,
        );
        if (sumDose > 0) setAasDose(Math.min(3000, Math.round(sumDose)));
      }
      refreshLabs();
      showToast('Данные из профиля подтянуты; ручные лабы и ручной % жира не тронуты');
    } catch {
      showToast('Не удалось прочитать профиль');
    }
  }, [refreshLabs, showToast]);

  const active = MODE_DEFS.find((d) => d.m === mode)!;
  const waistErr = waist && neck && waist <= neck ? 'Талия ≤ шеи — Navy невалиден' : null;
  const hipWarn = sex === 'female' && (!hip || hip < 80) ? 'Для женщин нужен обхват бёдер' : null;

  /** «Чего не хватает» — честный список того, без чего часть калькуляторов слепая. */
  const missing = useMemo(() => {
    const out: Array<{ id: string; label: string; step: 1 | 2 | 3 | 4; mode: Mode }> = [];
    if (bodyFat == null && fat.measured == null && fat.navy == null)
      out.push({ id: 'bf', label: '% жира или замеры Navy (шея/талия)', step: 1, mode: 'fat' });
    if (targetWeight == null)
      out.push({ id: 'target', label: 'целевой вес — без него нет срока цели', step: 1, mode: 'maintenance' });
    if (metHoursPerWeek == null && !scheduleMetHours)
      out.push({ id: 'met', label: 'MET-часы/нед — честный PAL вместо догадки', step: 2, mode: 'steps' });
    if (weightHistory.length < 7)
      out.push({
        id: 'weights',
        label: `взвешивания: ${weightHistory.length}/7 для adaptive TDEE`,
        step: 1,
        mode: 'maintenance',
      });
    if (diaryDays < 7) out.push({ id: 'diary', label: `дневник питания: ${diaryDays}/7 дней`, step: 2, mode: 'ea' });
    if (hct == null)
      out.push({ id: 'hct', label: 'гематокрит (ОАК) — шкала крови слепая', step: 3, mode: 'hematology' });
    if (ft4 == null && tsh == null)
      out.push({ id: 'thyroid', label: 'FT4 или TSH — поправка BMR', step: 3, mode: 'thyroid' });
    if (glucoseMgDl == null || insulinMuMl == null)
      out.push({ id: 'homa', label: 'глюкоза + инсулин — HOMA-IR', step: 3, mode: 'thyroid' });
    if (tgMgDl2 == null || hdlMgDl == null)
      out.push({ id: 'lipids', label: 'ТГ + HDL — TG/HDL, LAP, VAI', step: 3, mode: 'mets' });
    if (skinfoldSum3 == null && biaResistance == null)
      out.push({ id: 'skinfold', label: 'калипер (JP3) или BIA — точнее Navy', step: 1, mode: 'fat' });
    if (!sweatV2 || !sweatV2.measured)
      out.push({ id: 'sweat', label: 'пот-тест: вес до/после — иначе только оценка ±30%', step: 2, mode: 'sweat' });
    return out;
  }, [
    bodyFat,
    fat,
    targetWeight,
    metHoursPerWeek,
    scheduleMetHours,
    weightHistory,
    diaryDays,
    hct,
    ft4,
    tsh,
    glucoseMgDl,
    insulinMuMl,
    tgMgDl2,
    hdlMgDl,
    skinfoldSum3,
    biaResistance,
    sweatV2,
  ]);

  const applyKBJU = () => {
    try {
      const tgt = onAAS ? kbju.aas : kbju.nat;
      // A1-fix (2026-10-18): удалены write-only ключи he_planner_kbju_suggestion /
      // he_metabolic_last_kbju и мёртвое событие he-kbju-suggestion — никто их не
      // читал (аудит §2 A1, HUBS-PRO-MASTER-PLAN.md:128,152). Реальный мост — запись
      // в профиль (ниже): IndividualPlanContext читает manualTargets + kbjuMode.
      // Мост в планировщик: пишем в профиль `nutrition.manualTargets` + `kbjuMode='manual'` —
      // единственный канал, который Планировщик читает на живую (IndividualPlanContext).
      let profileWritten = false;
      try {
        const cur = getProfile();
        const next = { ...(cur?.settings || {}) } as any;
        const nut = { ...(next.nutrition || {}) } as any;
        nut.manualTargets = { kcal: tgt.kcal, protein: tgt.p, fat: tgt.f, carbs: tgt.c };
        // Ручные цели записаны → включаем ручной режим КБЖУ, иначе планировщик
        // игнорирует manualTargets (читает их только при kbjuMode='manual').
        nut.kbjuMode = 'manual';
        next.nutrition = nut;
        updateProfile({ settings: next } as any);
        profileWritten = true;
      } catch (e) {
        console.warn('[metabolic] не записал manualTargets в профиль', e);
      }
      const txt = `КБЖУ ${tgt.kcal}ккал Б${tgt.p} Ж${tgt.f} У${tgt.c} → ${
        profileWritten
          ? 'записано в профиль (Планировщик подхватит в режиме «КБЖУ — Ручной»)'
          : 'скопировано. Вставь в Планировщике (КБЖУ → Ручной)'
      }.`;
      void shareOrCopyText('КБЖУ — Метаболика', `${tgt.kcal} ${tgt.p} ${tgt.f} ${tgt.c}`);
      showToast(txt);
    } catch {
      showToast('⚠ Не удалось сохранить КБЖУ — скопируй вручную');
    }
  };

  return (
    <div
      className="nut-metabolic ath-scope tstudio"
      data-studio="recovery"
      style={{ padding: '4px 0 18px', color: 'var(--ts-text, var(--mh-text))', maxWidth: 880, margin: '0 auto' }}
    >
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 18,
            transform: 'translateX(-50%)',
            zIndex: 60,
            maxWidth: 520,
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--mh-popup, #18181b)',
            border: '1px solid rgba(var(--mh-text-rgb), 0.10)',
            boxShadow: '0 8px 24px rgba(var(--mh-black-rgb), 0.35)',
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--mh-text, #fff)',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Метаболика Pro — {MODE_DEFS.length} калькуляторов
        </h2>
        <p className="tstudio-stage-sub">
          PRO v4 · Adaptive v3 rolling-28д EMA · MET-60 · CAT2 traffic-light · Пот estimated/BHI · TG/HDL/LAP/VAI ·
          DIAAS · NEAT-профессия · AT-range · DLW ±12%
        </p>
      </header>
      <div
        style={{
          ...CARD,
          padding: '14px 14px 12px',
          background: 'var(--surface-2, var(--mh-popup, #181d26))',
          border: '1px solid var(--border-subtle, rgba(var(--mh-text-rgb, 255, 255, 255), 0.08))',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--mh-info, #60a5fa)',
              color: 'var(--mh-on-accent, #000)',
              fontWeight: 900,
              fontSize: 16,
            }}
          >
            ⚖️
          </div>
          <div style={{ flex: 1 }}>
            {/* 26 сен 2026 (E0.9): число берётся из `MODE_DEFS.length`, а не из
                литерала — раньше подпись завышала число режимов на единицу, и
                расхождение могло вернуться в любом следующем режиме. Рядом в
                подзаголовке имя модели веса приводило к устаревшей версии v2,
                тогда как в коде реализована только v3 (см. `calcAdaptiveTDEEv3`). */}
            <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--mh-text, #fff)', lineHeight: 1 }}>
              Метаболика Pro — {MODE_DEFS.length} калькуляторов
            </div>
            <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)', lineHeight: 1.3 }}>
              IOM + Baker · FAO PAL MET-часы · 7 BMR · Navy/JP/BIA · FFMI 26.2 · SLI · Hall adaptive v3 · Levine ·
              Trexler MATADOR · RED-S CAT2 · Пот-тест · TyG/FIB-4 · ACWR {acwr != null ? acwr.toFixed(2) : '—'} · HCT{' '}
              {hematology.hct ?? '—'}% · WHtR {whtr ? whtr.toFixed(2) : '—'}
            </div>
          </div>
          <span
            style={{
              fontSize: 10,
              padding: '4px 8px',
              borderRadius: 20,
              background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.12)' : 'rgba(var(--mh-success-rgb), 0.12)',
              border: `1px solid ${onAAS ? 'rgba(var(--mh-danger-rgb), 0.22)' : 'rgba(var(--mh-success-rgb), 0.22)'}`,
              color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-success, #22c55e)',
              fontWeight: 800,
              whiteSpace: 'nowrap',
            }}
          >
            {onAAS ? `💉 ${aasDose}мг/нед EXP` : '🌿 Натурал'}
          </span>
        </div>
        <div
          style={{
            fontSize: 10,
            color: 'var(--mh-text, #fff)',
            background: 'rgba(var(--mh-text-rgb), 0.04)',
            border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
            borderRadius: 10,
            padding: '8px 10px',
            lineHeight: 1.5,
          }}
        >
          <b style={{ color: 'var(--mh-text, #fff)' }}>Evidence:</b>{' '}
          <span style={{ color: 'var(--mh-success, #22c55e)' }}>A</span> Helms/ISSN/Morton/Loucks/Hall ·{' '}
          <span style={{ color: 'var(--mh-sky, #38bdf8)' }}>B</span> Westerterp/FAO/Hodgdon/JP/Baker/Levine/Trexler ·{' '}
          <span style={{ color: 'var(--mh-warning, #f59e0b)' }}>C</span> Suter ·{' '}
          <span style={{ color: 'var(--mh-rose, #f43f5e)' }}>E</span> SLI/AAS (эвристика) ⚠️ · DLW ±12% (Westerterp) ·{' '}
          <span style={{ color: 'var(--mh-danger-bright, #f87171)' }}>{AAS_EXPERIMENTAL_NOTE}</span>
        </div>
        {onAAS && (
          <div
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(var(--mh-danger-rgb), 0.08)',
              border: '1px solid rgba(var(--mh-danger-rgb), 0.18)',
              fontSize: 10,
              color: 'var(--mh-danger-bright, #f87171)',
              lineHeight: 1.4,
            }}
          >
            ⚠️ AAS-модель экспериментальна (Bhasin 600мг → +2кг воды ~3%, не +12%). TDEE точнее через FFM: введи BF% →
            Cunningham/Katch, не ×%. Белок +0.2-0.5 EXP (Helms — AAS антикатаболик).
          </div>
        )}
      </div>
      {/* Сводка — 6 плиток, каждая ведёт в свой калькулятор */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 6, marginBottom: 6 }}>
        <MhTile
          label="TDEE · DLW ±12%"
          accent="var(--mh-success, #22c55e)"
          value={
            <>
              {oneAnswer.tdee} <span style={{ fontSize: 10 }}>ккал</span>
            </>
          }
          sub={
            <>
              {oneAnswer.low}–{oneAnswer.high} ·{' '}
              {oneAnswer.tdeeFromAdaptive && adaptiveV3
                ? `адаптив R²${adaptiveV3.r2} ${adaptiveV3.confidence}`
                : adaptiveV3
                  ? `формула (адаптив ${adaptiveV3.adherence.logDays}/${adaptiveV3.adherence.weighIns} — мало)`
                  : 'по формуле'}{' '}
              · cut {oneAnswer.targets.cut}
            </>
          }
          active={mode === 'maintenance'}
          onClick={() => go('maintenance')}
        />
        <MhTile
          label="Вода"
          accent="var(--mh-sky, #38bdf8)"
          value={
            <>
              {onAAS ? water.aas : water.nat} <span style={{ fontSize: 10 }}>мл</span>
            </>
          }
          sub={
            <>
              {onAAS ? water.perHourAAS : water.perHour}мл/ч · IOM {water.iomPerKg}мл/кг
              {water.delta > 0 ? ` · ААС +${water.delta}` : ''}
            </>
          }
          active={mode === 'water'}
          onClick={() => go('water')}
        />
        <MhTile
          label="КБЖУ"
          accent="var(--mh-warning, #f59e0b)"
          value={
            <>
              {onAAS ? kbju.aas.kcal : kbju.nat.kcal} <span style={{ fontSize: 10 }}>ккал</span>
            </>
          }
          sub={
            <>
              Б{onAAS ? kbju.aas.p : kbju.nat.p} · Ж{onAAS ? kbju.aas.f : kbju.nat.f} · У
              {onAAS ? kbju.aas.c : kbju.nat.c}
              {kbju.thyroidMult !== 1 ? ` · щит ×${kbju.thyroidMult.toFixed(2)}` : ''}
              {(onAAS ? kbju.macroGap.aas : kbju.macroGap.nat).gapKcal > 60
                ? ` · ⚖️ цель −${(onAAS ? kbju.macroGap.aas : kbju.macroGap.nat).gapKcal}`
                : ''}
            </>
          }
          active={mode === 'kbju'}
          onClick={() => go('kbju')}
        />
        <MhTile
          label="EA · RED-S"
          accent={mhColor(ea.color)}
          value={
            <>
              {ea.ea ?? '—'} <span style={{ fontSize: 10 }}>ккал/кгFFM</span>
            </>
          }
          sub={
            <>
              {ea.zoneLabel} · EEE {ea.eee}ккал/сут net
            </>
          }
          active={mode === 'ea'}
          onClick={() => go('ea')}
        />
        <MhTile
          label="Кровь · HCT"
          accent={mhColor(hematology.color)}
          value={
            <>
              {hematology.hct != null ? `${hematology.hct}%` : '—'}{' '}
              <span style={{ fontSize: 10 }}>{hematology.zoneLabel}</span>
            </>
          }
          sub={
            hematology.hct == null ? 'введи HCT из ОАК' : `${hematology.waterTargetMl}мл · ${hematology.ironRecShort}`
          }
          active={mode === 'hematology'}
          onClick={() => go('hematology')}
        />
        <MhTile
          label="Жир · FFMI"
          accent="var(--mh-violet, #a78bfa)"
          value={
            <>
              {fat.current}% <span style={{ fontSize: 10 }}>FFMI {onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}</span>
            </>
          }
          sub={
            <>
              {bfSource} · лимит 26.2 {(onAAS ? fat.isOverNatLimitAAS : fat.isOverNatLimit) ? '⚠' : '✓'}
            </>
          }
          active={mode === 'fat'}
          onClick={() => go('fat')}
        />
      </div>
      <div style={{ ...CARD, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {adaptiveV3 ? (
          <div
            style={{
              fontSize: 10,
              color:
                adaptiveV3.confidence === 'high'
                  ? 'var(--mh-success, #22c55e)'
                  : adaptiveV3.confidence === 'medium'
                    ? 'var(--mh-warning, #f59e0b)'
                    : 'var(--mh-danger-bright, #f87171)',
            }}
          >
            Adaptive v3 (28д EMA): {adaptiveV3.tdee}ккал [{adaptiveV3.low}–{adaptiveV3.high}] ·{' '}
            {oneAnswer.tdeeFromAdaptive ? 'в TDEE' : 'ориентир, в TDEE — формула'} · {adaptiveV3.adherence.note} ·
            PALpro {palPro.toFixed(2)}
          </div>
        ) : (
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
            TDEE по формуле — adaptive v3 включится после 7 взвешиваний и дневника (сейчас {weightHistory.length}/
            {diaryDays}).
          </div>
        )}
        {adaptiveV3?.plateau && (
          <div style={{ fontSize: 10, color: 'var(--mh-warning-bright, #fbbf24)' }}>
            ⏸ Плато: тренд {adaptiveV3.trend}кг/нед · AT {adaptiveV3.atKcal}ккал — проверь дефицит и шаги
          </div>
        )}
        {(!cat2HasData || cat2.light !== 'green') && (
          <div style={{ fontSize: 10, color: cat2HasData ? mhColor(cat2.color) : 'var(--mh-slate, #94a3b8)' }}>
            {cat2HasData
              ? `CAT2 ${cat2.light.toUpperCase()}: ${cat2.note}`
              : 'CAT2: данных мало — заполни EA (дневник/EEE), опросники или флаги'}
          </div>
        )}
        {alcoholG != null && alcoholG > 0 && (
          <div
            style={{
              fontSize: 10,
              color:
                alcoholChronic.risk === 'high'
                  ? 'var(--mh-danger, #ef4444)'
                  : alcoholChronic.risk === 'moderate'
                    ? 'var(--mh-warning, #f59e0b)'
                    : alcoholChronic.risk === 'unknown'
                      ? 'var(--mh-slate, #94a3b8)'
                      : 'var(--mh-yellow-bright, #facc15)',
            }}
          >
            {alcoholChronic.note}
          </div>
        )}
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)' }}>
          TG/HDL {tgHdl ?? '—'}
          {tgHdl && tgHdl >= 3.5 ? ' ⚠ IR' : ''} · LAP {lapV ?? '—'} · VAI {vaiV ?? '—'} · FMI {fmiV ?? '—'} · NEAT{' '}
          {neatPro.total} · AT {atRange.low}–{atRange.high} · DIAAS {proteinPro.diaas}
          {pregAdd ? ` · 🤰 +${pregAdd}ккал` : ''}
        </div>
      </div>

      {/* Чего не хватает — честный список слепых зон с быстрым переходом */}
      <MhSection
        icon="🧩"
        accent={missing.length === 0 ? 'var(--mh-success, #22c55e)' : 'var(--mh-warning, #f59e0b)'}
        title="Чего не хватает"
        hint={
          missing.length === 0
            ? 'Все ключевые входы заполнены — расчёты полные'
            : `${ruCount(missing.length, ['вход не задан', 'входа не задано', 'входов не задано'])} — эти калькуляторы работают вслепую`
        }
      >
        {missing.length === 0 ? (
          <div style={{ fontSize: 10, color: 'var(--mh-success, #22c55e)' }}>
            ✓ Замеры, лабы и цель на месте. Дальше — только обновлять по мере новых данных.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {missing.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => go(m.mode, m.step)}
                className="mh-missing"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  minHeight: 44,
                  padding: '7px 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
                  color: 'var(--mh-text, #fff)',
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--mh-warning-bright, #fbbf24)' }}>•</span>
                <span style={{ flex: 1, fontSize: 10, lineHeight: 1.3 }}>{m.label}</span>
                <span style={{ fontSize: 10, color: 'var(--mh-warning-bright, #fbbf24)', whiteSpace: 'nowrap' }}>
                  Шаг {m.step} →
                </span>
              </button>
            ))}
          </div>
        )}
      </MhSection>
      {/* Мастер: 4 шага — всё, что нужно ввести, в одном месте */}
      <div
        ref={wizardRef}
        id="mh-wizard"
        style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6 }}>
          {STEP_DEFS.map((s) => (
            <button
              type="button"
              key={s.n}
              onClick={() => goStep(s.n)}
              aria-current={wizardStep === s.n}
              aria-label={`Шаг ${s.n}: ${s.title}`}
              className="mh-seg"
              style={{
                minHeight: 52,
                borderRadius: 12,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                padding: '6px 4px',
                border:
                  wizardStep === s.n ? '1px solid var(--mh-info, #60a5fa)' : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                background: wizardStep === s.n ? 'rgba(var(--mh-info-rgb), 0.14)' : 'rgba(var(--mh-text-rgb), 0.02)',
                color: wizardStep === s.n ? 'var(--mh-info, #60a5fa)' : 'var(--mh-text, #fff)',
              }}
            >
              <span style={{ fontSize: 13 }}>{s.icon}</span>
              <span style={{ fontSize: 10, fontWeight: 800 }}>
                {s.n}. {s.title}
              </span>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => goStep((wizardStep > 1 ? wizardStep - 1 : 1) as 1 | 2 | 3 | 4)}
            disabled={wizardStep === 1}
            className="mh-act"
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              color: wizardStep === 1 ? 'rgba(var(--mh-text-rgb), 0.35)' : 'var(--mh-text, #fff)',
              fontSize: 10,
              fontWeight: 700,
              cursor: wizardStep === 1 ? 'default' : 'pointer',
            }}
          >
            ← Назад
          </button>
          <div style={{ flex: 1, fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', lineHeight: 1.3 }}>
            Шаг {wizardStep} из {STEP_DEFS.length} · {STEP_DEFS[wizardStep - 1].hint}
          </div>
          <button
            type="button"
            onClick={() => goStep((wizardStep < 4 ? wizardStep + 1 : 4) as 1 | 2 | 3 | 4)}
            disabled={wizardStep === 4}
            className="mh-act"
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-info-rgb), 0.22)',
              background: 'rgba(var(--mh-info-rgb), 0.12)',
              color: wizardStep === 4 ? 'rgba(var(--mh-text-rgb), 0.35)' : 'var(--mh-info, #60a5fa)',
              fontSize: 10,
              fontWeight: 800,
              cursor: wizardStep === 4 ? 'default' : 'pointer',
            }}
          >
            Далее →
          </button>
        </div>
      </div>

      {/* Натурал / ААС — один переключатель на весь хаб */}
      <div style={{ ...CARD, border: '1px solid rgba(var(--mh-text-rgb), 0.07)', padding: 10 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => setOnAAS(false)}
            aria-pressed={!onAAS}
            className="mh-seg"
            style={{
              flex: 1,
              minHeight: 48,
              borderRadius: 12,
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 800,
              border: !onAAS ? '1px solid var(--mh-success, #22c55e)' : '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: !onAAS ? 'rgba(var(--mh-success-rgb), 0.14)' : 'rgba(var(--mh-text-rgb), 0.02)',
              color: !onAAS ? 'var(--mh-success, #22c55e)' : 'var(--mh-text, #fff)',
            }}
          >
            🌿 Без ААС
          </button>
          <button
            type="button"
            onClick={() => setOnAAS(true)}
            aria-pressed={onAAS}
            className="mh-seg"
            style={{
              flex: 1,
              minHeight: 48,
              borderRadius: 12,
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 800,
              border: onAAS ? '1px solid var(--mh-danger, #ef4444)' : '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.12)' : 'rgba(var(--mh-text-rgb), 0.02)',
              color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
            }}
          >
            💉 С ААС
          </button>
        </div>
        {onAAS && (
          <div style={{ marginTop: 8 }}>
            <MhGrid>
              <PopupNumber
                label="Доза ААС, мг/нед"
                value={aasDose}
                min={0}
                max={3000}
                step={25}
                onChange={setAasDose}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  background: 'rgba(var(--mh-danger-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-danger-rgb), 0.14)',
                  borderRadius: 10,
                  padding: '8px 10px',
                }}
              >
                Вода, белок, FFMI и TDEE считаются в двух колонках — сравнивай справа.
              </div>
            </MhGrid>
          </div>
        )}
      </div>

      {/* ── Шаг 1. Тело ─────────────────────────────────────────────── */}
      <div
        style={{
          ...CARD,
          border: '1px solid rgba(var(--mh-text-rgb), 0.07)',
          padding: 10,
          display: wizardStep === 1 ? 'block' : 'none',
        }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            color: 'var(--mh-info, #60a5fa)',
            marginBottom: 8,
          }}
        >
          🧍 1. Тело — кто мы считаем
        </div>
        <MhGrid>
          <PopupNumber label="Вес, кг" value={weight} min={30} max={200} onChange={setWeight} />
          <PopupNumber label="Рост, см" value={height} min={140} max={220} onChange={setHeight} />
          <PopupNumber label="Возраст" value={age} min={14} max={80} onChange={setAge} />
          <PopupSelect
            label="Пол"
            value={sex}
            options={[
              { id: 'male', label: '♂ Мужчина' },
              { id: 'female', label: '♀ Женщина' },
            ]}
            onChange={(v) => setSex(v as any)}
          />
          <MhNum
            label="Жир, % (если измерен)"
            value={bodyFat}
            min={3}
            max={55}
            suffix=" %"
            optional
            hint="Введённое вручную главнее замеров (DEXA). Пусто — берётся калипер/Navy/BIA, иначе Deurenberg (подписано)."
            onChange={(v) => {
              bodyFatTouchedRef.current = true;
              bfPresetRef.current = false;
              setBodyFat(v);
            }}
          />
          <PopupSelect
            label="Белок DIAAS"
            value={proteinSource}
            options={[
              { id: 'mixed', label: 'Смешанный 0.95' },
              { id: 'whey', label: 'Whey 1.09' },
              { id: 'milk', label: 'Молоко 1.14' },
              { id: 'egg', label: 'Яйцо 1.13' },
              { id: 'beef', label: 'Говядина 1.10' },
              { id: 'chicken', label: 'Курица 1.08' },
              { id: 'fish', label: 'Рыба 1.05' },
              { id: 'casein', label: 'Казеин 1.12' },
              { id: 'soy', label: 'Соя 0.90' },
              { id: 'pea', label: 'Горох 0.58' },
              { id: 'rice', label: 'Рис 0.59' },
              { id: 'blend_plant', label: 'Бленд 0.75' },
            ]}
            onChange={setProteinSource}
          />
          <MhNum
            label="Цель вес, кг"
            value={targetWeight}
            min={35}
            max={200}
            suffix=" кг"
            optional
            hint="Нужен для срока цели, diet-break и проекции. Без него эти блоки честно пустые."
            onChange={setTargetWeight}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, gridColumn: '1 / -1' }}>
            <MhToggle
              checked={creatineUse}
              onChange={setCreatineUse}
              icon="💊"
              title="Креатин 5 г/сут"
              desc="сила · масса · вода в мышцах (1-я нед)"
              accent="var(--mh-lime, #84cc16)"
            />
          </div>
        </MhGrid>
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)', marginTop: 8, lineHeight: 1.4 }}>
          BMR: {bmrMethodLabel(kbju.nat.method)} · {kbju.nat.bmr}ккал · PAL {kbju.nat.pal.toFixed(2)} (pro{' '}
          {palPro.toFixed(2)}) · TDEE {stepsCalc.tdeeNat} · TEF {kbju.tefNat}ккал · DIAAS {proteinPro.diaas} · лейцин{' '}
          {proteinPro.leucinePerMeal}г/приём
          {kbju.bmrSpread && (
            <span>
              {' '}
              · по другим формулам {kbju.bmrSpread.min}–{kbju.bmrSpread.max} ({kbju.bmrSpread.spreadPct}%) — часть
              формул к вам неприменима, это не точность расчёта
            </span>
          )}
        </div>
        {sex === 'female' && (
          <div style={{ marginTop: 8 }}>
            <MhGrid>
              <PopupSelect
                label="Фаза цикла"
                value={menstrualPhase}
                options={[
                  { id: 'none', label: '—' },
                  { id: 'follicular', label: 'Фолликулярная' },
                  { id: 'luteal', label: 'Лютеиновая (+3.2 ккал/кг, +1–2 кг воды)' },
                ]}
                onChange={(v) => setMenstrualPhase(v as any)}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.5)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 10,
                  padding: '8px 10px',
                }}
              >
                {kbju.lutealAdd ? `+${kbju.lutealAdd}ккал и +1.2кг воды (Benton 2021)` : '— фолликулярная фаза'}
              </div>
            </MhGrid>
          </div>
        )}

        {/* Пресеты — быстрый старт по типовым профилям */}
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(var(--mh-text-rgb), 0.07)' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: 'rgba(var(--mh-text-rgb), 0.55)',
                textTransform: 'uppercase',
              }}
            >
              ⚡ Пресеты
            </span>
            {MH_PRESETS.map((p) => (
              <button
                type="button"
                key={p.label}
                onClick={() => applyPreset(p)}
                className="mh-preset"
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 20,
                  border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                  background: 'rgba(var(--mh-text-rgb), 0.04)',
                  color: 'var(--mh-text, #fff)',
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Шаг 2. Активность ───────────────────────────────────────── */}
      <div style={{ display: wizardStep === 2 ? 'block' : 'none' }}>
        <MhSection
          icon="🏃"
          accent="var(--mh-success, #22c55e)"
          title="2. Активность"
          hint="NEAT + EAT: шаги, тренировки и профессия двигают PAL и TDEE. Пот и климат — воду."
        >
          <MhGrid>
            <PopupSelect
              label="Бытовая"
              value={activityLevel}
              options={[
                { id: 'low', label: 'Низкая (офис)' },
                { id: 'medium', label: 'Средняя' },
                { id: 'high', label: 'Высокая (на ногах)' },
              ]}
              onChange={(v) => setActivityLevel(v as any)}
            />
            <PopupSelect
              label="Профессия (FAO PAL)"
              value={profession}
              options={[
                { id: 'auto', label: 'Не указана → по бытовой' },
                { id: 'sedentary', label: 'Офис 1.40' },
                { id: 'standing', label: 'На ногах 1.55' },
                { id: 'physical', label: 'Физическая 1.75' },
              ]}
              onChange={(v) => setProfession(v as any)}
            />
            <PopupNumber label="Тренировок/нед" value={trainingDays} min={0} max={7} onChange={setTrainingDays} />
            <PopupNumber label="Кардио мин/нед" value={cardioMin} min={0} max={600} onChange={setCardioMin} />
            <PopupNumber label="Шаги/сут факт" value={steps} min={0} max={32000} onChange={setSteps} />
            <PopupNumber
              label="Стоя, ч/сут"
              value={standingHours}
              min={0}
              max={12}
              step={0.5}
              onChange={setStandingHours}
            />
            <PopupSelect
              label="Fidget"
              value={String(fidgetLevel)}
              options={[
                { id: '1', label: 'Низкий' },
                { id: '2', label: 'Средний' },
                { id: '3', label: 'Высокий (+90ккал)' },
              ]}
              onChange={(v) => setFidgetLevel(Number(v) as any)}
            />
            <MhNum
              label="Тоннаж, т/нед"
              value={weeklyVolumeTons}
              min={0}
              max={80}
              suffix=" т"
              optional
              hint="Тоннаж влияет на PAL (когда MET-часы пустые) и на EEE/EA; заменяет MET-часы, если их нет."
              onChange={setWeeklyVolumeTons}
            />
            <MhNum
              label="MET-часы/нед"
              value={metHoursPerWeek}
              min={0}
              max={120}
              suffix=" MET·ч"
              optional
              hint="Честный PAL по Ainsworth: 3 силовые × 6 MET × 1ч = 18 MET·ч/нед → +0.12 PAL. Пусто = оценка по шагам/тренировкам."
              onChange={setMetHoursPerWeek}
            />
            <MhNum
              label="Пот, мл/ч"
              value={sweatRate}
              min={200}
              max={2000}
              suffix=" мл/ч"
              hint="Baker 2017: 400–800 мл/ч в среднем, до 2000 в жару. 600 — среднее по умолчанию, это не замер. Идёт в воду, когда пот-тест стоит в режиме «Оценка» — измеренный пот подставляется сам."
              onChange={(v) => setSweatRate(v ?? 600)}
            />
            <MhNum
              label="Na пота, мг/л"
              value={sweatSodium}
              min={200}
              max={2000}
              suffix=" мг/л"
              hint="Индивидуально 200–1800 мг/л; 900 — среднее по умолчанию (не замер). Точное значение — полоской пота."
              onChange={(v) => setSweatSodium(v ?? 900)}
            />
            <PopupSelect
              label="Климат"
              value={climate}
              options={[
                { id: 'temperate', label: 'Умеренный' },
                { id: 'hot', label: 'Жара +0.6л' },
                { id: 'cold', label: 'Холод −0.15л' },
              ]}
              onChange={(v) => setClimate(v as any)}
            />
            <MhNum
              label="Влажность, %"
              value={humidity}
              min={0}
              max={100}
              suffix=" %"
              optional
              hint="Учитывается только в жаре: каждая точка выше 60% добавляет ~8 мл/сут испарением."
              onChange={setHumidity}
            />
          </MhGrid>
          <div style={{ fontSize: 10, color: 'var(--mh-cyan, #06b6d4)', marginTop: 6, lineHeight: 1.4 }}>
            💧 В воду идёт {effectiveSweatMlPerH} мл/ч
            {measuredSweatMlPerH != null
              ? ` — измерено пот-тестом (${sweatV2?.rateLPerH.toFixed(2)} л/ч); ручное ${sweatRate} вернётся в режиме «Оценка»`
              : ` — среднее по умолчанию, не замер; своё значение — поле «Пот, мл/ч», измеренный пот подставится после взвешивания до/после`}
            {' · '}Na {effectiveSweatNaMgPerL} мг/л{acclimated ? ' (акклиматизация −40%, Periard)' : ''}
          </div>
          <div style={{ marginTop: 6 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(var(--mh-text-rgb), 0.55)', marginBottom: 4 }}>
              Расписание (plain-English):
            </div>
            <textarea
              value={scheduleText}
              onChange={(e) => setScheduleText(e.target.value)}
              placeholder="пн: силовая 1ч, вт: бег 0.5ч, чт: силовая 1ч, сб: ходьба 1ч"
              aria-label="Расписание тренировок текстом"
              style={{
                width: '100%',
                minHeight: 48,
                borderRadius: 8,
                background: 'rgba(var(--mh-text-rgb), 0.04)',
                border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                color: 'var(--mh-text, #fff)',
                fontSize: 10,
                padding: '8px 10px',
                resize: 'vertical',
              }}
            />
            {parsedSchedule && (
              <div style={{ fontSize: 10, color: 'var(--mh-success, #22c55e)', marginTop: 4 }}>
                Распознано: {parsedSchedule.map((s) => `${s.key} ${s.hours}ч`).join(', ')} → {scheduleMetHours}{' '}
                MET-ч/нед → PAL +{(scheduleMetHours * 0.0067).toFixed(2)}{' '}
                <button
                  type="button"
                  onClick={() => setMetHoursPerWeek(scheduleMetHours)}
                  className="mh-mini"
                  style={{
                    marginLeft: 6,
                    padding: '8px 10px',
                    minHeight: 44,
                    borderRadius: 8,
                    border: '1px solid rgba(var(--mh-success-rgb), 0.18)',
                    background: 'rgba(var(--mh-success-rgb), 0.10)',
                    color: 'var(--mh-success, #22c55e)',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  → Применить
                </button>
              </div>
            )}
          </div>
          <div
            style={{
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              marginTop: 6,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 8,
              padding: '6px 8px',
            }}
          >
            {metHoursPerWeek
              ? `MET ${metHoursPerWeek}ч/нед → честный PAL ${stepsCalc.pal.toFixed(2)} (Ainsworth) · PALpro ${palPro.toFixed(2)} (${profession === 'auto' ? `база из бытовой «${activityLevel}»` : `профессия ${profession} ${PROFESSION_PAL[profession]}`})`
              : 'Подсказка: 3× силовая 6 MET ×1ч =18 MET-ч/нед → +0.12 PAL. Парсер v2 понимает км и 2×, EN+RU, 60 активностей.'}
          </div>
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.35)', marginTop: 4 }}>
            База PAL: {profession === 'auto' ? `бытовая «${activityLevel}»` : `профессия ${PROFESSION_PAL[profession]}`}{' '}
            — профессия и «бытовая» описывают один и тот же день, поэтому считается только одна: профессия перекрывает
            «бытовую». Выбери «Не указана», чтобы работать по бытовой.
          </div>
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 6 }}>
            TDEE {stepsCalc.tdeeNat} → цель {stepsCalc.targetNat}ккал · {stepsCalc.kcalPerStep}ккал/шаг · NEAT{' '}
            {stepsCalc.neat} (pro {neatPro.total}) · EAT {stepsCalc.eat} · ACWR {acwr != null ? acwr.toFixed(2) : '—'}
            {pregAdd ? ` · 🤰 +${pregAdd}` : ''}
          </div>
          {adaptiveV3 && (
            <div
              style={{
                fontSize: 10,
                color: adaptiveV3.confidence === 'high' ? 'var(--mh-success, #22c55e)' : 'var(--mh-warning, #f59e0b)',
                background: 'rgba(var(--mh-success-rgb), 0.06)',
                border: '1px solid rgba(var(--mh-success-rgb), 0.14)',
                borderRadius: 8,
                padding: '6px 8px',
                marginTop: 4,
              }}
            >
              Adaptive v3 EMA-28д: {adaptiveV3.tdee} [{adaptiveV3.low}–{adaptiveV3.high}] R²{adaptiveV3.r2}{' '}
              {adaptiveV3.confidence} · {adaptiveV3.adherence.note} · reverse-auto шаг {reverseAuto[0]?.kcal ?? '—'}
            </div>
          )}
          {!adaptiveV3 && weightHistory.length >= 1 && weightHistory.length < 7 && (
            <div
              style={{
                marginTop: 4,
                padding: '7px 10px',
                borderRadius: 8,
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                fontSize: 10,
                color: 'rgba(var(--mh-text-rgb), 0.55)',
              }}
            >
              Адаптивный TDEE v3: нужно ≥7 взвешиваний + логи питания (сейчас {weightHistory.length}/{diaryDays}) —
              данные из he_nutrition_v2.
            </div>
          )}
        </MhSection>
      </div>

      {/* ── Шаг 1. Замеры и состав тела ─────────────────────────────── */}
      <div style={{ display: wizardStep === 1 ? 'block' : 'none' }}>
        <MhSection
          icon="📏"
          accent="var(--mh-violet, #a78bfa)"
          title="Замеры и состав тела"
          hint="Navy по умолчанию; калипер и BIA уточняют. Пустое поле — честно «не задано», движок берёт оценку и это подписывает."
        >
          <MhGrid>
            <PopupNumber label="Шея, см" value={neck} min={28} max={60} onChange={setNeck} />
            <PopupNumber label="Талия, см" value={waist} min={55} max={150} onChange={setWaist} />
            {sex === 'female' && <PopupNumber label="Бёдра, см (Ж)" value={hip} min={75} max={145} onChange={setHip} />}
            {sex === 'male' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                }}
              >
                Бёдра — только для ♀ формулы
              </div>
            )}
            <MhNum
              label="JP3 сумма, мм"
              value={skinfoldSum3}
              min={8}
              max={150}
              suffix=" мм"
              optional
              hint="Jackson-Pollock 3: грудь+живот+бедро (М) / трицепс+надвздошный+бедро (Ж). Точность ±3% (Siri)."
              onChange={setSkinfoldSum3}
            />
            <MhNum
              label="Durnin 4, мм"
              value={skinfoldSum4}
              min={10}
              max={200}
              suffix=" мм"
              optional
              hint="Durnin-Womersley 1974: бицепс+трицепс+лопатка+подвздошный. Точность ±4%."
              onChange={setSkinfoldSum4}
            />
            <MhNum
              label="BIA, Ом"
              value={biaResistance}
              min={350}
              max={900}
              suffix=" Ом"
              optional
              hint="Kyle 2004: валидно 400–900 Ом, вне диапазона значение не используется."
              onChange={setBiaResistance}
            />
            <MhNum
              label="SFA, г/сут"
              value={sfaG}
              min={5}
              max={80}
              suffix=" г"
              optional
              hint="Насыщенные жиры для Mensink 2003: +10 г SFA ≈ +12 мг/дл LDL."
              onChange={setSfaG}
            />
            <MhNum
              label="Клетчатка, г/сут"
              value={fiberG}
              min={5}
              max={80}
              suffix=" г"
              optional
              hint="Mensink: +10 г клетчатки ≈ −5 мг/дл LDL. Пусто — берётся цель из КБЖУ."
              onChange={setFiberG}
            />
            <MhNum
              label="Омега-3, г/сут"
              value={omega3G}
              min={0}
              max={10}
              step={0.5}
              suffix=" г"
              optional
              hint="EPA+DHA; для профиля «Здоровье» цель ≥2 г."
              onChange={setOmega3G}
            />
            <MhNum
              label="ТГ, мг/дл"
              value={tgMgDl2}
              min={0.3}
              max={400}
              suffix=" мг/дл"
              optional
              hint="Триглицериды: TG/HDL, LAP, VAI и TyG. Можно ммоль/л (<22) — переведём в мг/дл."
              onChange={markManualLab('tg', (v) => setTgMgDl2(manualMgDl('tg', v)))}
            />
            <MhNum
              label="GGT, Ед/л"
              value={ggt}
              min={8}
              max={150}
              suffix=" Ед/л"
              optional
              hint="FLI Bedogni: BMI + талия + ТГ + GGT."
              onChange={setGgt}
            />
            <MhToggle
              checked={untreatedHypo}
              onChange={setUntreatedHypo}
              icon="🦋"
              title="Нелечёный гипотиреоз"
              desc="BMR −12% (Kim 2014)"
              accent="var(--mh-warning, #f59e0b)"
              span
            />
          </MhGrid>
          {(waistErr || hipWarn) && (
            <div
              style={{
                marginTop: 8,
                padding: '7px 10px',
                borderRadius: 8,
                background: 'rgba(var(--mh-warning-rgb), 0.08)',
                border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
                fontSize: 10,
                color: 'var(--mh-warning-bright, #fbbf24)',
              }}
            >
              {waistErr || hipWarn}
            </div>
          )}
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 6 }}>
            {fat.accuracy} · {fat.note}
          </div>
          {fat.deurenbergWarn && (
            <div
              style={{
                marginTop: 6,
                fontSize: 10,
                color: 'var(--mh-warning, #f59e0b)',
                background: 'rgba(var(--mh-warning-rgb), 0.08)',
                border: '1px solid rgba(var(--mh-warning-rgb), 0.12)',
                borderRadius: 8,
                padding: '6px 8px',
              }}
            >
              {fat.deurenbergWarn}
            </div>
          )}
          <div
            style={{
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              marginTop: 6,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 8,
              padding: '6px 8px',
            }}
          >
            Сравнение методов: Navy {fat.navy ?? '—'}% · JP {fat.jp ?? '—'}% · Durnin {fat.durnin ?? '—'}% · BIA{' '}
            {fat.bia ?? '—'}% · BAI {bai ?? '—'}% · WHtR {whtr?.toFixed(2) ?? '—'} · Boer LBM ~{boerLBM}кг (только
            вес/рост/пол) · Deur {fat.deurenberg}% {fat.deurenbergWarn ? '⚠' : ''} — Δ{' '}
            {fat.jp != null && fat.navy != null ? Math.abs(fat.jp - fat.navy).toFixed(1) : '—'}пп между Navy/JP.
          </div>
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 6 }}>
            JP3 ±3% Siri · Durnin ±4% · BIA Kyle 400-900 Ом · Mensink 10г SFA +12 LDL / 10г клетчатки −5 · FLI Bedogni
            &lt;30 исключает стеатоз, &gt;60 подтверждает.
          </div>
          <div
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(var(--mh-violet-rgb), 0.06)',
              border: '1px solid rgba(var(--mh-violet-rgb), 0.12)',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--mh-violet, #a78bfa)', marginBottom: 6 }}>
              📈 Проекция тела на {projectionYears}г ·{' '}
              {projectionMode === 'hold_bf' ? 'hold BF' : projectionMode === 'hold_weight' ? 'hold Вес' : 'hold FFMI'}
            </div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              <PopupSelect
                label="Лет"
                value={String(projectionYears)}
                options={[
                  { id: '1', label: '1г' },
                  { id: '2', label: '2г' },
                  { id: '3', label: '3г' },
                  { id: '5', label: '5г' },
                ]}
                onChange={(v) => setProjectionYears(Number(v) as any)}
              />
              <PopupSelect
                label="Режим"
                value={projectionMode}
                options={[
                  { id: 'hold_bf', label: 'BF const' },
                  { id: 'hold_weight', label: 'Вес const' },
                  { id: 'hold_ffmi', label: 'FFMI const' },
                ]}
                onChange={(v) => setProjectionMode(v as any)}
              />
            </div>
            <div style={{ display: 'flex', gap: 3, alignItems: 'end', height: 44 }}>
              {bodyCompProj.map((p, i) => (
                <div
                  key={i}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: Math.max(6, Math.min(40, (p.ffmi - 16) * 6)),
                      borderRadius: 3,
                      background:
                        p.ffmi > 25
                          ? 'var(--mh-danger, #ef4444)'
                          : p.ffmi > 22
                            ? 'var(--mh-warning, #f59e0b)'
                            : 'var(--mh-violet, #a78bfa)',
                      border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                    }}
                    title={`Год ${p.year}: ${p.weight}кг BF ${p.bodyFat}% FFMI ${p.ffmi}`}
                  />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.35)' }}>{p.year}г</span>
                </div>
              ))}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                color: 'rgba(var(--mh-text-rgb), 0.35)',
                marginTop: 4,
              }}
            >
              <span>
                {bodyCompProj[0]?.weight}кг → {bodyCompProj[bodyCompProj.length - 1]?.weight}кг
              </span>
              <span>
                FFMI {bodyCompProj[0]?.ffmi} → {bodyCompProj[bodyCompProj.length - 1]?.ffmi}
              </span>
            </div>
            <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 4 }}>
              {projectionMode === 'hold_bf'
                ? 'Модель: FFMI +0.4/г 2 года, затем +0.15 (Morton) до 26.2 cap; % жира держим — вес растёт вместе с LBM, а жир пропорционально (это не рекомпозиция).'
                : projectionMode === 'hold_weight'
                  ? 'Модель: вес держим; FFMI +0.4/г 2 года, затем +0.15 (Morton) до 26.2 cap — значит % жира падает за счёт роста LBM.'
                  : 'Сценарий: FFMI держим, жир −0.5 пп/год до 5 % — это гипотетическая скорость, не измерение; модель не обещает, что так и будет.'}{' '}
              sensitivity ±3% BF → ±0.6 FFMI · ±10% TEE envelope.
            </div>
          </div>
        </MhSection>
      </div>

      <div
        style={{
          ...CARD,
          border: '1px solid rgba(var(--mh-text-rgb), 0.07)',
          padding: 10,
          display: wizardStep === 2 ? 'block' : 'none',
        }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            color: 'rgba(var(--mh-text-rgb), 0.55)',
            marginBottom: 8,
          }}
        >
          💦 Пот-тест PRO — ② Активность
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button
            type="button"
            onClick={() => setUseMeasuredSweat(true)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 8,
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 800,
              border: useMeasuredSweat
                ? '1px solid var(--mh-cyan, #06b6d4)'
                : '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: useMeasuredSweat ? 'rgba(var(--mh-cyan-rgb), 0.12)' : 'rgba(var(--mh-text-rgb), 0.02)',
              color: useMeasuredSweat ? 'var(--mh-cyan, #06b6d4)' : 'var(--mh-text, #fff)',
            }}
          >
            ⚖️ Взвешивание (точно)
          </button>
          <button
            type="button"
            onClick={() => setUseMeasuredSweat(false)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 8,
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 800,
              border: !useMeasuredSweat
                ? '1px solid var(--mh-cyan, #06b6d4)'
                : '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: !useMeasuredSweat ? 'rgba(var(--mh-cyan-rgb), 0.12)' : 'rgba(var(--mh-text-rgb), 0.02)',
              color: !useMeasuredSweat ? 'var(--mh-cyan, #06b6d4)' : 'var(--mh-text, #fff)',
            }}
          >
            📊 Оценка (ACSM ±30%)
          </button>
        </div>
        {useMeasuredSweat ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <PopupNumber
              label="Вес до, кг"
              value={preKg}
              min={40}
              max={150}
              step={0.1}
              onChange={(v) => {
                sweatTouchedRef.current = true;
                setPreKg(v);
              }}
            />
            <PopupNumber
              label="Вес после, кг"
              value={postKg}
              min={40}
              max={150}
              step={0.1}
              onChange={(v) => {
                sweatTouchedRef.current = true;
                setPostKg(v);
              }}
            />
            <PopupNumber label="Выпито, л" value={fluidL} min={0} max={5} step={0.1} onChange={setFluidL} />
            <PopupNumber
              label="Длительность, ч"
              value={sweatHours}
              min={0.3}
              max={6}
              step={0.25}
              onChange={setSweatHours}
            />
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <PopupSelect
              label="Интенсивность"
              value={sweatIntensity}
              options={[
                { id: 'easy', label: 'Легко 0.7 л/ч' },
                { id: 'moderate', label: 'Средне 1.0' },
                { id: 'hard', label: 'Тяжело 1.4' },
              ]}
              onChange={(v) => setSweatIntensity(v as any)}
            />
            <PopupSelect
              label="Среда"
              value={sweatEnv}
              options={[
                { id: 'cool', label: 'Прохладно ×0.75' },
                { id: 'temperate', label: 'Умеренно ×1' },
                { id: 'hot', label: 'Жара ×1.5' },
                { id: 'hot_humid', label: 'Жара+влажн ×1.9' },
              ]}
              onChange={(v) => setSweatEnv(v as any)}
            />
            <PopupNumber
              label="Длительность, ч"
              value={sweatHours}
              min={0.3}
              max={6}
              step={0.25}
              onChange={setSweatHours}
            />
            <div
              style={{
                fontSize: 10,
                color: 'rgba(var(--mh-text-rgb), 0.45)',
                display: 'flex',
                alignItems: 'center',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                borderRadius: 10,
                padding: '8px 10px',
              }}
            >
              Оценка ±30% — для точности взвесься до/после
            </div>
          </div>
        )}
        {sweatV2 ? (
          <div
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(var(--mh-cyan-rgb), 0.08)',
              border: '1px solid rgba(var(--mh-cyan-rgb), 0.18)',
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
              lineHeight: 1.4,
            }}
          >
            <b style={{ color: 'var(--mh-cyan, #06b6d4)' }}>
              Пот {sweatV2.rateLPerH.toFixed(2)}л/ч{sweatV2.measured ? '' : ' (оценка)'} · потеря {sweatV2.totalLossMl}
              мл за {sweatHours}ч · Na {Math.round(sweatV2.elect.sodiumMg)}мг Cl {sweatV2.elect.chlorideMg} ·{' '}
              {sweatV2.plan.note}
            </b>
            {sweatV2.plan.hyponatremiaRisk && (
              <span style={{ display: 'block', color: 'var(--mh-danger, #ef4444)', marginTop: 4 }}>
                ⚠ Гипонатриемия риск (Hew-Butler) — не пей &gt;1л/ч plain water на 4ч+ без Na
              </span>
            )}
            <span style={{ display: 'block', fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.65)', marginTop: 4 }}>
              Pre {sweatV2.plan.preMl}мл + During {sweatV2.plan.duringMlPerH}мл/ч + Post {sweatV2.plan.postMl}мл ·
              бутылок 0.5л: {sweatV2.plan.bottles05} · {sweatV2.rangeNote}
            </span>
            <div
              style={{
                marginTop: 6,
                fontSize: 10,
                color: 'var(--mh-cyan, #06b6d4)',
                background: 'rgba(var(--mh-cyan-rgb), 0.06)',
                border: '1px solid rgba(var(--mh-cyan-rgb), 0.12)',
                borderRadius: 8,
                padding: '6px 8px',
              }}
            >
              PRO v2 {sweatV2.measured ? 'измеренный' : 'оценка ACSM'}: {sweatV2.rateLPerH.toFixed(2)} л/ч ·{' '}
              {sweatV2.rangeNote} · BHI-топ:{' '}
              {beverageV2
                .slice(0, 3)
                .map((b) => `${b.name} BHI ${b.bhi ?? b.score}`)
                .join(' · ')}
            </div>
          </div>
        ) : (
          <div
            style={{
              marginTop: 8,
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 8,
              padding: '7px 10px',
            }}
          >
            Формула: (до − после + выпито)/часы. 1кг =1л пота. Тестируй в условиях гонки. Пока измерения нет, в воду
            идёт {effectiveSweatMlPerH} мл/ч (поле «Пот, мл/ч» из шага ② — по умолчанию среднее, это не замер).
          </div>
        )}
        {/* Профили пота — вне карточки результата: без замера их тоже надо видеть/применять.
            Аудит 2026-11: профиль только сохранялся и никуда не применялся («cool 1.10 л/ч»
            в списке не влиял ни на воду, ни на электролиты). */}
        <div style={{ marginTop: 8, display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>Профили (нажми — применить):</span>
          {(['cool', 'warm', 'hot'] as const).map((k) => (
            <span key={k} style={{ display: 'inline-flex', gap: 0 }}>
              <button
                key={k}
                type="button"
                disabled={!sweatProfiles[k]}
                aria-label={`Применить профиль пота ${k}${sweatProfiles[k] ? `: ${sweatProfiles[k].rate.toFixed(2)} л/ч, Na ${Math.round(sweatProfiles[k].sodium)}` : ' — не сохранён'}`}
                onClick={() => {
                  const prof = sweatProfiles[k];
                  if (!prof) return;
                  setSweatRate(Math.round(prof.rate * 1000));
                  setSweatSodium(Math.round(prof.sodium));
                  setUseMeasuredSweat(false);
                  showToast(
                    `Профиль ${k} применён: ${prof.rate.toFixed(2)} л/ч, Na ${Math.round(prof.sodium)} → режим «Оценка»`,
                  );
                }}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: sweatProfiles[k] ? '8px 0 0 8px' : 8,
                  border: '1px solid rgba(var(--mh-cyan-rgb), 0.18)',
                  borderRight: sweatProfiles[k] ? 'none' : '1px solid rgba(var(--mh-cyan-rgb), 0.18)',
                  background: sweatProfiles[k] ? 'rgba(var(--mh-cyan-rgb), 0.14)' : 'rgba(var(--mh-text-rgb), 0.03)',
                  color: sweatProfiles[k] ? 'var(--mh-cyan, #06b6d4)' : 'rgba(var(--mh-text-rgb), 0.35)',
                  fontSize: 10,
                  cursor: sweatProfiles[k] ? 'pointer' : 'not-allowed',
                }}
              >
                {k} {sweatProfiles[k] ? `${sweatProfiles[k].rate.toFixed(2)}л/ч` : '—'}
              </button>
              {/* Аудит 2026-11: сохранённый профиль нельзя было удалить — «cool 1.10 л/ч» остаётся
                  навсегда и подставляется одним нажатием. ✕ убирает только этот профиль. */}
              {sweatProfiles[k] && (
                <button
                  type="button"
                  aria-label={`Удалить профиль пота ${k}`}
                  title={`Удалить профиль ${k}`}
                  onClick={() => {
                    const next = { ...sweatProfiles };
                    delete next[k];
                    if (!persistSweatProfiles(next)) {
                      showToast('Не удалось удалить профиль пота — хранилище недоступно');
                      return;
                    }
                    setSweatProfiles(next);
                    showToast(`Профиль ${k} удалён`);
                  }}
                  style={{
                    padding: '6px 8px',
                    minHeight: 44,
                    borderRadius: '0 8px 8px 0',
                    border: '1px solid rgba(var(--mh-danger-rgb), 0.22)',
                    background: 'rgba(var(--mh-danger-rgb), 0.08)',
                    color: 'var(--mh-danger-bright, #f87171)',
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
        <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)' }}>Сохранить текущий как:</span>
          {(['cool', 'warm', 'hot'] as const).map((k) => (
            <button
              key={k}
              type="button"
              disabled={!sweatV2}
              aria-label={`Сохранить текущий пот как профиль ${k}`}
              onClick={() => {
                if (!sweatV2) return;
                const prof = { rate: sweatV2.rateLPerH, sodium: sweatSodium };
                const next = { ...sweatProfiles, [k]: prof };
                if (!persistSweatProfiles(next)) {
                  showToast('Не удалось сохранить профиль пота — хранилище недоступно');
                  return;
                }
                setSweatProfiles(next);
                showToast(`Профиль ${k} сохранён: ${prof.rate.toFixed(2)}л/ч Na ${prof.sodium}`);
              }}
              style={{
                padding: '6px 10px',
                minHeight: 44,
                borderRadius: 8,
                border: '1px solid rgba(var(--mh-text-rgb), 0.10)',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                color: sweatV2 ? 'var(--mh-text, #fff)' : 'rgba(var(--mh-text-rgb), 0.35)',
                fontSize: 10,
                cursor: sweatV2 ? 'pointer' : 'not-allowed',
              }}
            >
              💾 {k}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <MhToggle
            checked={acclimated}
            onChange={setAcclimated}
            icon="🌡"
            title="Акклиматизация 10–14 дней"
            desc="объём +10–20%, Na −40% (Periard)"
            accent="var(--mh-cyan, #06b6d4)"
          />
        </div>
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 6 }}>
          Акклиматизация 10-14д: объём +10-20%, Na −40% (Periard) — тогл выше. 3 профиля — cool/warm/hot. Оценка ACSM
          ±30% по интенсивности/среде/весу.
        </div>
      </div>

      <div
        style={{
          ...CARD,
          border: '1px solid rgba(var(--mh-text-rgb), 0.07)',
          padding: 10,
          display: wizardStep === 3 ? 'block' : 'none',
        }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            color: 'rgba(var(--mh-text-rgb), 0.55)',
            marginBottom: 8,
          }}
        >
          🧪 Метаболический синдром · ATP III — ③ Лабы
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <MhNum
            label="HDL, мг/дл"
            value={hdlMgDl}
            min={0.3}
            max={120}
            suffix=" мг/дл"
            optional
            hint="ATP III: <40 (М) / <50 (Ж). Можно ммоль/л (<8) — переведём в мг/дл."
            onChange={markManualLab('hdl', (v) => setHdlMgDl(manualMgDl('hdl', v)))}
          />
          <MhNum
            label="Сис. АД"
            value={systolic}
            min={80}
            max={200}
            suffix=" мм"
            optional
            hint="ATP III: ≥130/85 — критерий MetS."
            onChange={setSystolic}
          />
          <MhNum
            label="Диас. АД"
            value={diastolic}
            min={50}
            max={130}
            suffix=" мм"
            optional
            hint="ATP III: ≥85 — критерий MetS."
            onChange={setDiastolic}
          />
          <MhNum
            label="AST, Ед/л"
            value={ast}
            min={10}
            max={200}
            suffix=" Ед/л"
            optional
            hint="FIB-4 и APRI (вместе с ALT и тромбоцитами)."
            onChange={markManualLab('ast', setAst)}
          />
          <MhNum
            label="ALT, Ед/л"
            value={alt}
            min={10}
            max={300}
            suffix=" Ед/л"
            optional
            hint="FIB-4 и APRI."
            onChange={markManualLab('alt', setAlt)}
          />
          <MhNum
            label="Тромбоциты, 10⁹/л"
            value={plt}
            min={100}
            max={500}
            suffix=" 10⁹/л"
            optional
            hint="FIB-4: числитель — возраст × AST / (тромбоциты × √ALT)."
            onChange={markManualLab('plt', setPlt)}
          />
        </div>
        <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: mets.hasMetS
                ? 'rgba(var(--mh-danger-rgb), 0.10)'
                : metsChecked < 5
                  ? 'rgba(var(--mh-text-rgb), 0.03)'
                  : 'rgba(var(--mh-success-rgb), 0.08)',
              border: `1px solid ${mets.hasMetS ? 'rgba(var(--mh-danger-rgb), 0.18)' : metsChecked < 5 ? 'rgba(var(--mh-text-rgb), 0.06)' : 'rgba(var(--mh-success-rgb), 0.18)'}`,
              fontSize: 10,
              color: mets.hasMetS
                ? 'var(--mh-danger-bright, #f87171)'
                : metsChecked < 5
                  ? 'var(--mh-slate, #94a3b8)'
                  : 'var(--mh-success, #22c55e)',
              textAlign: 'center',
            }}
          >
            {metsChecked < 5 && !mets.hasMetS
              ? `Проверено ${metsChecked}/5 критериев — нужны ТГ, ЛПВП, АД и глюкоза`
              : `${mets.note} · ${mets.criteria.join(', ') || 'критериев 0'}`}
          </div>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
              textAlign: 'center',
            }}
          >
            WHtR {whtr ? whtr.toFixed(3) : '—'} {whtr && whtr >= 0.5 ? '⚠ &gt;0.5' : ''} · ABSI{' '}
            {absi ? absi.toFixed(3) : '—'} · BAI {bai ?? '—'} · TyG {tyg ?? '—'} {tyg && tyg >= 8.8 ? '⚠' : ''} · FIB-4{' '}
            {fib4 ?? '—'} {fib4 && fib4 > 1.3 ? '⚠' : ''} · QUICKI {quicki ?? '—'}
          </div>
        </div>
        <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              textAlign: 'center',
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
            }}
          >
            TG/HDL
            <br />
            <b style={{ color: tgHdl && tgHdl >= 3.5 ? 'var(--mh-danger, #ef4444)' : 'var(--mh-success, #22c55e)' }}>
              {tgHdl ?? '—'}
            </b>
            {tgHdl && tgHdl >= 3.5 ? ' ⚠ IR' : ''}
          </div>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              textAlign: 'center',
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
            }}
          >
            LAP
            <br />
            <b style={{ color: 'var(--mh-text, #fff)' }}>{lapV ?? '—'}</b>
          </div>
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              textAlign: 'center',
              fontSize: 10,
              color: 'var(--mh-text, #fff)',
            }}
          >
            VAI / FMI
            <br />
            <b style={{ color: vaiV && vaiV > 2 ? 'var(--mh-warning, #f59e0b)' : 'var(--mh-text, #fff)' }}>
              {vaiV ?? '—'}
            </b>{' '}
            / {fmiV ?? '—'}
          </div>
        </div>
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 6 }}>
          WHtR ≥0.5 риск, ABSI &gt;0.083 риск, TyG ≥8.8 IR, TG/HDL ≥3.5 IR (McLaughlin), LAP Kahn, VAI Amato &gt;2 риск,
          FMI Kelly, FIB-4 &lt;1.30 низкий &gt;2.67 высокий, QUICKI &lt;0.33 IR. ATP III ≥3/5 = MetS.
        </div>
      </div>

      {/* ── Шаг 3. Щитовидка и HOMA-IR ───────────────────────────────── */}
      <div style={{ display: wizardStep === 3 ? 'block' : 'none' }}>
        <MhSection
          icon="🦋"
          accent="var(--mh-violet-strong, #8b5cf6)"
          title="Щитовидка и HOMA-IR"
          hint="FT4 (Kim 2014: +1 пмоль ≈ +2.2% BMR), глюкоза и инсулин для HOMA-IR (Wallace 2004). Без них поправок нет."
        >
          <MhGrid>
            <MhNum
              label="FT4, пмоль/л"
              value={ft4}
              min={5}
              max={30}
              step={0.5}
              suffix=" пмоль/л"
              optional
              hint="Свободный T4, норма 12–22 пмоль/л. Поправка BMR линейная и мала."
              onChange={markManualLab('ft4', setFt4)}
            />
            <MhNum
              label="TSH, мкМЕ/мл"
              value={tsh}
              min={0.1}
              max={10}
              step={0.1}
              suffix=" мкМЕ/мл"
              optional
              hint="TSH >4.5 — повод к эндокринологу; сам по себе BMR не пересчитывает."
              onChange={markManualLab('tsh', setTsh)}
            />
            <MhNum
              label="Глюкоза натощак"
              value={glucoseMgDl}
              min={1}
              max={180}
              suffix=" мг/дл"
              optional
              hint="Общий вход HOMA-IR, TyG и QUICKI. Можно ммоль/л (<28) — переведём в мг/дл."
              onChange={markManualLab('glucose', (v) => setGlucoseMgDl(manualMgDl('glucose', v)))}
            />
            <MhNum
              label="Инсулин"
              value={insulinMuMl}
              min={2}
              max={40}
              step={0.5}
              suffix=" мкЕд/мл"
              optional
              hint="HOMA-IR = глюкоза(ммоль) × инсулин / 22.5."
              onChange={markManualLab('insulin', setInsulinMuMl)}
            />
          </MhGrid>
          <div
            style={{
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 10,
              padding: '8px 10px',
              marginTop: 6,
            }}
          >
            Thyroid: {thyroid.known ? thyroid.note : 'FT4/TSH не заданы — поправка не применяется'} · HOMA{' '}
            {homa.homa ?? '—'} {homa.zone !== 'unknown' && `— ${homa.note}`} · глюкоза — общий вход HOMA-IR, TyG и
            QUICKI (см. MetS ниже)
          </div>
        </MhSection>
      </div>

      {/* ── Шаг 2. Восстановление ───────────────────────────────────── */}
      <div style={{ display: wizardStep === 2 ? 'block' : 'none' }}>
        <MhSection
          icon="🛌"
          accent="var(--mh-rose, #f43f5e)"
          title="Восстановление"
          hint="Сон, стресс, кофеин и алкоголь: вход для Stress Load (эвристика E, не кортизол) и кривой кофеина."
        >
          <MhGrid>
            <PopupNumber label="Стресс 1-10" value={stress} min={1} max={10} onChange={setStress} />
            <PopupNumber label="Сон, ч" value={sleepHours} min={3} max={11} step={0.5} onChange={setSleepHours} />
            <PopupNumber label="Качество сна 1-5" value={sleepQuality} min={1} max={5} onChange={setSleepQuality} />
            <PopupNumber
              label="Кофеин, мг/сут"
              value={caffeineMg}
              min={0}
              max={800}
              onChange={setCaffeineMg}
              zeroIsValue
            />
            <PopupNumber
              label="Алкоголь, г/сут"
              value={alcoholG}
              min={0}
              max={120}
              onChange={setAlcoholG}
              zeroIsValue
            />
            <PopupNumber label="Дней/нед с алко" value={alcoholDays} min={0} max={7} onChange={setAlcoholDays} />
            <PopupNumber
              label="Ч/после кофе, ч"
              value={caffeineHoursSince}
              min={0}
              max={24}
              step={0.5}
              onChange={setCaffeineHoursSince}
            />
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  textTransform: 'uppercase',
                  letterSpacing: 0.3,
                }}
              >
                ACWR live
              </div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 900,
                  color:
                    acwr == null
                      ? 'var(--mh-text, #fff)'
                      : cortisol.acwrZone === 'dangerous'
                        ? 'var(--mh-danger, #ef4444)'
                        : cortisol.acwrZone === 'caution'
                          ? 'var(--mh-warning, #f59e0b)'
                          : 'var(--mh-success, #22c55e)',
                }}
              >
                {acwr != null ? `${acwr.toFixed(2)} · ${cortisol.acwrZone}` : 'нет данных'}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)' }}>
                {acwr != null ? 'из sRPE' : 'нужны ≥2 сессии в журнале sRPE'} ·{' '}
                {cortisol.caffeineAdj ? `коф +${cortisol.caffeineAdj}` : ''}{' '}
                {cortisol.alcoholAdj ? `алк +${cortisol.alcoholAdj}` : ''}
              </div>
            </div>
          </MhGrid>
          <div
            style={{
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 10,
              padding: '8px 10px',
              marginTop: 6,
            }}
          >
            {alcoholG == null
              ? 'алкоголь не задан'
              : alcohol.kcal > 0
                ? `${alcohol.kcal}ккал алко · блок жира ${alcohol.fatOxidationBlockedPct}%`
                : 'Без алкоголя'}{' '}
            · хроника:{' '}
            {alcoholG != null
              ? alcoholChronic.known
                ? `${alcoholChronic.unitsPerWeek} units/нед`
                : 'дни не указаны'
              : '—'}
            {alcoholG != null && alcoholG > 0 ? ` · ${alcoholChronic.note}` : ''} ·{' '}
            {(caffeineMg ?? 0) > 0
              ? `${caffeineCurve.note} · сон cut-off ${caffeineCurve.sleepCutoffH}ч`
              : caffeineKnown
                ? 'кофеин 0 мг — кофеина нет (не «не задано»)'
                : 'кофеин не задан (пусто ≠ «не пью кофе»)'}
          </div>
        </MhSection>
      </div>
      <div
        style={{
          ...CARD,
          border: '1px solid rgba(var(--mh-cyan-rgb), 0.12)',
          padding: 10,
          background: 'rgba(var(--mh-cyan-rgb), 0.04)',
          display: wizardStep === 3 ? 'block' : 'none',
        }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 0.4,
            textTransform: 'uppercase',
            color: 'var(--mh-cyan, #06b6d4)',
            marginBottom: 8,
          }}
        >
          🔋 RED-S CAT2 PRO — ③ Лабы
        </div>
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginBottom: 6 }}>
          Step1 — LEAF-Q (Ж) + LEAM-Q (М) + EDE-Q · Step2 — severity primary×2/secondary · Step3 — return-to-play (IOC
          CAT2 2023, скрининг — не диагноз)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            {[
              'Травмы (частые)',
              'Болезни (частые)',
              'ЖКТ вздутие',
              'ЖКТ газы',
              'Менстр. нарушения',
              'Усталость',
              'Настроение',
              'Сон',
            ].map((q, i) => (
              <MhToggle
                key={i}
                compact
                checked={leafAnswers[i]}
                accent="var(--mh-cyan, #06b6d4)"
                title={q}
                onChange={(v) => {
                  const next = [...leafAnswers];
                  next[i] = v;
                  setLeafAnswers(next);
                  setLeafScore(next.filter(Boolean).length * 2);
                }}
              />
            ))}
            <div
              style={{
                gridColumn: '1 / -1',
                fontSize: 10,
                color:
                  leafCalc.risk === 'high'
                    ? 'var(--mh-danger, #ef4444)'
                    : leafCalc.risk === 'moderate'
                      ? 'var(--mh-warning, #f59e0b)'
                      : 'var(--mh-success, #22c55e)',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                borderRadius: 8,
                padding: '6px 8px',
                textAlign: 'center',
              }}
            >
              {leafAnswered > 0
                ? `LEAF ${leafCalc.score}/16 — ${leafCalc.note} (чекбоксы ×2 балла)`
                : 'LEAF-Q не заполнялась (0 ответов) — это не «низкий риск»'}
            </div>
          </div>
          <MhNum
            label="RMR измер., ккал"
            value={measuredRMR}
            min={800}
            max={3500}
            suffix=" ккал"
            optional
            hint="Непрямая калориметрия. RMR ratio <0.90 (измеренный / предсказанный) — primary-флаг RED-S."
            onChange={setMeasuredRMR}
          />
          <MhNum
            label="EDE-Q, 0–6"
            value={edeScore}
            min={0}
            max={6}
            step={0.5}
            optional
            hint="Скрининг РПП: ≥4 — primary, 2–4 — secondary. Это не диагноз."
            onChange={setEdeScore}
          />
          <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <div
              style={{ fontSize: 10, fontWeight: 800, color: 'rgba(var(--mh-text-rgb), 0.55)', gridColumn: '1 / -1' }}
            >
              LEAM-Q lite (М, Lundy 2022):
            </div>
            {['Либидо ↓', 'Утр. эрекция нет', 'Усталость', 'Переломы', 'Вес ↓', 'Настроение ↓'].map((q, i) => (
              <MhToggle
                key={i}
                compact
                checked={leamAnswers[i]}
                accent="var(--mh-orange, #f97316)"
                title={q}
                onChange={(v) => {
                  const next = [...leamAnswers];
                  next[i] = v;
                  setLeamAnswers(next);
                }}
              />
            ))}
            <div
              style={{
                gridColumn: '1 / -1',
                fontSize: 10,
                color:
                  leamCalc.risk === 'high'
                    ? 'var(--mh-danger, #ef4444)'
                    : leamCalc.risk === 'moderate'
                      ? 'var(--mh-warning, #f59e0b)'
                      : 'var(--mh-success, #22c55e)',
                textAlign: 'center',
              }}
            >
              {leamAnswered > 0 ? `LEAM ${leamCalc.score}/12 — ${leamCalc.note}` : 'LEAM-Q не заполнялась (0 ответов)'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <MhToggle
              checked={boneFlag}
              onChange={setBoneFlag}
              icon="🦴"
              title="Стресс-перелом"
              accent="var(--mh-danger, #ef4444)"
            />
            <MhToggle
              checked={menstrualFlag}
              onChange={setMenstrualFlag}
              icon="🌸"
              title="Аменорея"
              accent="var(--mh-pink, #f472b6)"
            />
            <MhToggle
              checked={lowT}
              onChange={setLowT}
              icon="📉"
              title="Тесто низкое (М)"
              accent="var(--mh-warning, #f59e0b)"
            />
            <MhToggle
              checked={lowBMD}
              onChange={setLowBMD}
              icon="🦷"
              title="BMD T<−1"
              accent="var(--mh-violet, #a78bfa)"
            />
            <MhToggle
              checked={t3Low}
              onChange={setT3Low}
              icon="🦋"
              title="T3 низкий"
              desc="secondary"
              accent="var(--mh-sky, #38bdf8)"
            />
          </div>
        </div>
        <div style={{ marginTop: 6, fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)' }}>
          EA {ea?.ea ?? '—'} · RMR ratio {measuredRMR && kbju.nat.bmr ? (measuredRMR / kbju.nat.bmr).toFixed(2) : '—'}{' '}
          (&lt;0.90 = primary-флаг) · скрининг, не диагноз.
        </div>
        <div
          style={{
            marginTop: 6,
            padding: '8px 10px',
            borderRadius: 8,
            background: `${mhAlpha(mhColor(cat2.color), '14')}`,
            border: `1px solid ${mhAlpha(mhColor(cat2.color), '33')}`,
            fontSize: 10,
            color: mhColor(cat2.color),
            lineHeight: 1.4,
          }}
        >
          {cat2HasData ? (
            <>
              <b>
                CAT2 {cat2.light.toUpperCase()} PRO — primary {cat2.primary} / secondary {cat2.secondary} ·{' '}
                {cat2.flags.join(', ') || 'флагов нет'}
              </b>{' '}
              · {cat2.note}
              <span style={{ display: 'block', fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginTop: 4 }}>
                {cat2.returnToPlay} · LEAM{' '}
                {leamAnswered > 0 ? `${leamCalc.score}/12 ${leamCalc.note}` : '— (не заполнялась)'} · EDE-Q{' '}
                {edeScore ?? '—'} (≥4 primary, 2–4 secondary)
              </span>
            </>
          ) : (
            <b>
              CAT2: данных мало — заполни EA (дневник/EEE), LEAF/LEAM, EDE-Q или флаги. Пустые опросники — не «зелёный»
              скрининг.
            </b>
          )}
        </div>
        {refeedNeed.needed && (
          <div
            style={{
              marginTop: 6,
              padding: '7px 10px',
              borderRadius: 8,
              background: 'rgba(var(--mh-warning-rgb), 0.10)',
              border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
              fontSize: 10,
              color: 'var(--mh-warning-bright, #fbbf24)',
            }}
          >
            Refeed нужен: +{refeedNeed.carbBoostPct}% углей 1×/нед — лептин/T3 (Trexler). {refeedNeed.note}
          </div>
        )}
        {dietBreakPlan && (
          <div
            style={{
              marginTop: 6,
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.45)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 8,
              padding: '6px 8px',
            }}
          >
            Diet break:{' '}
            {dietBreakPlan
              .slice(0, 8)
              .map((p) => (p.phase === 'deficit' ? '−' : '○'))
              .join('')}
            {dietBreakPlan.length > 8 ? '…' : ''} · {dietBreakPlan.length}нед = {goalV2?.deficitWeeks ?? '—'}нед
            дефицита + {goalV2?.breaks ?? 0}×{goalV2?.breakWeeks ?? 2}нед maintenance
          </div>
        )}
      </div>

      <div
        style={{
          ...CARD,
          border: '1px solid rgba(var(--mh-danger-rgb), 0.12)',
          padding: 10,
          background: 'rgba(var(--mh-danger-rgb), 0.04)',
          display: wizardStep === 3 ? 'block' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ fontSize: 14 }}>🩸</span>
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: 0.4,
                textTransform: 'uppercase',
                color: 'var(--mh-danger-bright, #f87171)',
              }}
            >
              Гематокрит — ③ Лабы
            </div>
            <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', lineHeight: 1.35 }}>
              HCT — главный маркер на ААС. &gt;52% → донация. Подтянется из Профиля → Лабы.
            </div>
          </div>
          <span
            style={{
              fontSize: 10,
              padding: '3px 7px',
              borderRadius: 20,
              background:
                hematology.zone === 'unknown'
                  ? 'rgba(var(--mh-text-rgb), 0.06)'
                  : `${mhAlpha(mhColor(hematology.color), '18')}`,
              border: `1px solid ${mhAlpha(mhColor(hematology.color), '33')}`,
              color: hematology.zone === 'unknown' ? 'rgba(var(--mh-text-rgb), 0.55)' : mhColor(hematology.color),
              fontWeight: 800,
            }}
          >
            {hematology.zone === 'unknown' ? 'нет HCT' : hematology.zoneLabel}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <MhNum
            label="HCT, %"
            value={hct}
            min={36}
            max={62}
            suffix=" %"
            optional
            hint="Гематокрит из ОАК. Без него шкала крови, вода под HCT и рекомендации по железу слепые."
            onChange={markManualLab('hct', setHct)}
          />
          <MhNum
            label="HGB, г/л"
            value={hgb}
            min={110}
            max={200}
            suffix=" г/л"
            optional
            hint="Если пусто — оценивается как HCT × 3.4 и подписывается как оценка."
            onChange={markManualLab('hgb', setHgb)}
          />
          <MhNum
            label="Ферритин, нг/мл"
            value={ferritin}
            min={5}
            max={800}
            suffix=" нг/мл"
            optional
            hint="<30 — дефицит запасов железа; на ААС железо не назначают при HCT>51."
            onChange={markManualLab('ferritin', setFerritin)}
          />
          <MhNum
            label="Железо, мг/сут"
            value={ironIntakeMg}
            min={0}
            max={60}
            suffix=" мг"
            optional
            hint="Из еды + добавок. Сверяется с советом: ZERO при HCT>51, кап 15 при 48-51, RDA 15-18."
            onChange={setIronIntakeMg}
          />
          <MhNum
            label="GFR, мл/мин"
            value={gfr}
            min={15}
            max={130}
            suffix=" мл/мин"
            optional
            hint="<60 — вода и белок считаются консервативнее."
            onChange={markManualLab('gfr', setGfr)}
          />
          <MhNum
            label="Вода факт, л/сут"
            value={waterL}
            min={0.5}
            max={6}
            step={0.1}
            suffix=" л/сут"
            optional
            onChange={(v) => {
              waterOriginRef.current = v == null ? null : 'user';
              setWaterL(v);
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <MhNum
              label="Na, г/сут"
              value={sodiumG}
              min={0}
              max={8}
              step={0.1}
              suffix=" г/сут"
              optional
              onChange={setSodiumG}
            />
            <MhNum
              label="K, г/сут"
              value={potassiumG}
              min={0}
              max={7}
              step={0.1}
              suffix=" г/сут"
              optional
              onChange={setPotassiumG}
            />
            <div style={{ display: 'flex', gap: 4 }}>
              <span
                style={{
                  flex: 1,
                  fontSize: 10,
                  color: hematology.viscosityFlag ? 'var(--mh-danger, #ef4444)' : 'rgba(var(--mh-text-rgb), 0.45)',
                  background: hematology.viscosityFlag
                    ? 'rgba(var(--mh-danger-rgb), 0.10)'
                    : 'rgba(var(--mh-text-rgb), 0.03)',
                  border: `1px solid ${hematology.viscosityFlag ? 'rgba(var(--mh-danger-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                  borderRadius: 8,
                  padding: '5px 6px',
                  textAlign: 'center',
                }}
              >
                {viscosityShort}
              </span>
              <span
                style={{
                  flex: 1,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '5px 6px',
                  textAlign: 'center',
                }}
              >
                K {potassiumG != null ? `${potassiumG}г` : 'не задано'}
              </span>
            </div>
          </div>
        </div>
        <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={resetLabs}
            className="mh-act"
            style={{
              padding: '10px 12px',
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              color: 'rgba(var(--mh-text-rgb), 0.65)',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            ⟲ Сброс лаб
          </button>
          <button
            type="button"
            onClick={recordHct}
            className="mh-act"
            style={{
              padding: '10px 12px',
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-sky-alt-rgb), 0.18)',
              background: 'rgba(var(--mh-sky-alt-rgb), 0.10)',
              color: 'var(--mh-sky, #38bdf8)',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📌 Записать HCT
          </button>
          <button
            type="button"
            onClick={recordDonation}
            className="mh-act"
            style={{
              padding: '10px 12px',
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-danger-rgb), 0.18)',
              background: 'rgba(var(--mh-danger-rgb), 0.10)',
              color: 'var(--mh-danger, #ef4444)',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🩸 Донация сегодня
          </button>
          {hctHistory.length > 0 && (
            <button
              type="button"
              onClick={removeLastHct}
              className="mh-act"
              aria-label="Удалить последнюю запись HCT"
              style={{
                padding: '10px 12px',
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                color: 'rgba(var(--mh-text-rgb), 0.6)',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ↺ HCT
            </button>
          )}
          {donationLog.length > 0 && (
            <button
              type="button"
              onClick={removeLastDonation}
              className="mh-act"
              aria-label="Удалить последнюю донацию"
              style={{
                padding: '10px 12px',
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                color: 'rgba(var(--mh-text-rgb), 0.6)',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ↺ Донация
            </button>
          )}
          <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', alignSelf: 'center' }}>
            ESC &gt;52% (м)/48% (ж), флеботомия &gt;54%. ↺ убирает последнюю запись журнала.
          </span>
        </div>
        {hctHistory.length > 0 && (
          <div style={{ marginTop: 6, display: 'flex', gap: 4, alignItems: 'end', flexWrap: 'wrap' }}>
            {hctHistory.slice(-12).map((p, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <div
                  style={{
                    width: 22,
                    height: Math.max(6, Math.min(42, (p.hct - 36) * 1.6)),
                    borderRadius: 4,
                    opacity: p.est ? 0.45 : 1,
                    background: hctZoneColor(p.hct),
                    border: p.est
                      ? '1px dashed rgba(var(--mh-text-rgb), 0.55)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                    boxSizing: 'border-box',
                  }}
                  title={`${p.date} ${p.hct}%${p.est ? ' — прогноз, не измерение' : ''}`}
                />
                <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.35)' }}>
                  {p.est ? '~' : ''}
                  {p.date.slice(5)}
                </span>
              </div>
            ))}
            <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginLeft: 4 }}>
              {ruCount(hctStats.measured, RU_OBSERVATIONS)}
              {hctStats.forecast > 0 ? ` + ${ruCount(hctStats.forecast, RU_FORECASTS)}` : ''}
              {hctStats.delta != null ? ` · Δ ${hctStats.delta > 0 ? '+' : ''}${hctStats.delta}%` : ''}
            </span>
            {donationLog.length > 0 && (
              <span
                style={{
                  fontSize: 10,
                  color: 'var(--mh-danger, #ef4444)',
                  background: 'rgba(var(--mh-danger-rgb), 0.08)',
                  border: '1px solid rgba(var(--mh-danger-rgb), 0.12)',
                  borderRadius: 6,
                  padding: '2px 6px',
                }}
              >
                🩸 донаций {donationLog.length} · посл. {donationLog[donationLog.length - 1].date}
              </span>
            )}
          </div>
        )}
        {hct == null && (
          <div
            style={{
              marginTop: 6,
              fontSize: 10,
              color: 'rgba(var(--mh-text-rgb), 0.55)',
              background: 'rgba(var(--mh-text-rgb), 0.03)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
              borderRadius: 8,
              padding: '7px 10px',
            }}
          >
            💡 Введи HCT из ОАК — инструмент покажет воду, железо, донацию и вязкость. Без HCT шкала слепая.
          </div>
        )}
      </div>

      {/* ── Шаг 4. Цель и особые состояния ─────────────────────────── */}
      <div style={{ display: wizardStep === 4 ? 'block' : 'none' }}>
        <MhSection
          icon="🎯"
          accent="var(--mh-yellow, #eab308)"
          title="4. Цель и особые состояния"
          hint="Цель задаёт дефицит и срок. AT, RED-S и вода реагируют на недели в дефиците и беременность."
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6, marginBottom: 8 }}>
            {(['cut', 'maintain', 'bulk', 'health'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGoal(g)}
                aria-pressed={goal === g}
                className="mh-goal"
                style={{
                  minHeight: 48,
                  borderRadius: 12,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '6px 4px',
                  border:
                    goal === g ? '1px solid var(--mh-yellow, #eab308)' : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                  background: goal === g ? 'rgba(var(--mh-yellow-rgb), 0.14)' : 'rgba(var(--mh-text-rgb), 0.02)',
                  color: goal === g ? 'var(--mh-yellow, #eab308)' : 'var(--mh-text, #fff)',
                }}
              >
                {GOAL_LABEL[g]}
              </button>
            ))}
          </div>
          <MhGrid>
            <MhNum
              label="Дефицит, ккал/сут"
              value={deficitKcal}
              min={0}
              max={1200}
              step={50}
              suffix=" ккал"
              optional
              hint="Нужен для адаптивного термогенеза (Trexler): >3 недель дефицита → RMR ниже прогноза."
              onChange={setDeficitKcal}
            />
            <MhNum
              label="Недель в дефиците"
              value={weeksInDeficit}
              min={0}
              max={24}
              suffix=" нед"
              optional
              hint="Дольше 3 недель — AT начинает учитываться, reverse-auto растягивается."
              onChange={setWeeksInDeficit}
            />
            <MhNum
              label="Потеряно, кг"
              value={weightLostKg}
              min={0}
              max={30}
              step={0.5}
              suffix=" кг"
              optional
              hint="Для оценки AT: сколько веса уже ушло на текущем дефиците."
              onChange={setWeightLostKg}
            />
            <MhNum
              label="Целевых недель"
              value={weeksToGoal}
              min={2}
              max={104}
              suffix=" нед"
              optional
              hint="Свой срок вместо расчётного: покажем, какой дефицит для него нужен."
              onChange={setWeeksToGoal}
            />
            <PopupSelect
              label="Этничность (FFMI/жир)"
              value={ethnicity}
              options={[
                { id: 'european', label: 'Европейская' },
                { id: 'african', label: 'Африканская' },
                { id: 'east_asian', label: 'Восточноазиатская' },
              ]}
              onChange={(v) => setEthnicity(v as any)}
            />
            <MhToggle
              checked={postBariatric}
              onChange={setPostBariatric}
              icon="🩺"
              title="После бариатрии"
              desc="белок и усвоение — консервативнее"
              accent="var(--mh-warning, #f59e0b)"
            />
          </MhGrid>
          {deadline && (
            <div
              style={{
                marginTop: 6,
                padding: '8px 10px',
                borderRadius: 10,
                fontSize: 10,
                lineHeight: 1.45,
                background:
                  deadline.verdict === 'on-track' || deadline.verdict === 'met'
                    ? 'rgba(var(--mh-success-rgb), 0.08)'
                    : deadline.verdict === 'too-fast'
                      ? 'rgba(var(--mh-warning-rgb), 0.08)'
                      : 'rgba(var(--mh-danger-rgb), 0.08)',
                border: `1px solid ${deadline.verdict === 'on-track' || deadline.verdict === 'met' ? 'rgba(var(--mh-success-rgb), 0.18)' : deadline.verdict === 'too-fast' ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-danger-rgb), 0.18)'}`,
                color:
                  deadline.verdict === 'on-track' || deadline.verdict === 'met'
                    ? 'var(--mh-success, #22c55e)'
                    : deadline.verdict === 'too-fast'
                      ? 'var(--mh-warning, #f59e0b)'
                      : 'var(--mh-danger-bright, #f87171)',
              }}
            >
              🗓{' '}
              {deadline.verdict === 'met'
                ? 'цель достигнута'
                : deadline.verdict === 'on-track'
                  ? 'срок выполним'
                  : deadline.verdict === 'too-fast'
                    ? 'план быстрее срока'
                    : deadline.verdict === 'too-slow'
                      ? 'в срок не успеть'
                      : 'цель и план в разные стороны'}{' '}
              · {deadline.note}
              {goalV2 && goalV2.breaks > 0 && (
                <div style={{ marginTop: 4, fontSize: 10, opacity: 0.8 }}>
                  Проверка выше — без брейков (непрерывный дефицит). Календарь с брейками: {goalV2.deficitWeeks} нед
                  дефицита + {goalV2.breaks}×{goalV2.breakWeeks} нед maintenance = {goalV2.weeks} нед, на неделях брейка
                  дефицита нет.
                </div>
              )}
            </div>
          )}
          <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)', marginTop: 6, lineHeight: 1.4 }}>
            {at.note} · RMR pred {at.rmrPred} · Телосложение: {fat.current}% жира, FFMI{' '}
            {onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}{' '}
            {goalV2
              ? `· цель ${goalV2.days}д (${goalV2.weeks}нед) при ${goalV2.kcalDiff > 0 ? '+' : ''}${goalV2.kcalDiff}ккал/сут`
              : '· целевой вес не задан'}
          </div>
          {sex === 'female' && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(var(--mh-text-rgb), 0.07)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--mh-pink, #f472b6)', marginBottom: 6 }}>
                🤰 Беременность и лактация (IOM 2005)
              </div>
              <MhGrid>
                <PopupSelect
                  label="Триместр"
                  value={String(trimester)}
                  options={[
                    { id: '0', label: 'нет' },
                    { id: '1', label: '1-й (+0ккал)' },
                    { id: '2', label: '2-й (+340)' },
                    { id: '3', label: '3-й (+452)' },
                  ]}
                  onChange={(v) => setTrimester(Number(v) as any)}
                />
                <PopupSelect
                  label="Лактация"
                  value={lactating}
                  options={[
                    { id: 'none', label: 'нет' },
                    { id: 'exclusive', label: 'исключительная (+500)' },
                    { id: 'mixed', label: 'смешанная (+400)' },
                  ]}
                  onChange={(v) => setLactating(v as any)}
                />
              </MhGrid>
              <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 4 }}>
                {pregAdd
                  ? `Надбавка к калориям +${pregAdd}ккал/сут (IOM 2005) — уже учтена в КБЖУ; вода беременной/кормящей корректируется на вкладке «Вода».`
                  : 'Без беременности/лактации надбавок нет.'}
              </div>
            </div>
          )}
          <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={resetAll}
              className="mh-act"
              style={{
                flex: 1,
                minHeight: 44,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(var(--mh-danger-rgb), 0.22)',
                background: 'rgba(var(--mh-danger-rgb), 0.08)',
                color: 'var(--mh-danger-bright, #f87171)',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ⟲ Сбросить весь ввод
            </button>
            <button
              type="button"
              onClick={() => goStep(1)}
              className="mh-act"
              style={{
                flex: 1,
                minHeight: 44,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(var(--mh-info-rgb), 0.22)',
                background: 'rgba(var(--mh-info-rgb), 0.10)',
                color: 'var(--mh-info, #60a5fa)',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ← Вернуться к телу
            </button>
          </div>
        </MhSection>
      </div>

      {/* Дополнительные метрики — без дублей верхней сводки, каждая ведёт в свой калькулятор */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 6, marginBottom: 10 }}>
        <MhTile
          label="Шаги"
          accent="var(--mh-success, #22c55e)"
          value={
            <>
              {onAAS ? stepsCalc.stepsAAS : stepsCalc.stepsNat} <span style={{ fontSize: 10 }}>шагов</span>
            </>
          }
          sub={
            <>
              PAL {stepsCalc.pal} · DLW {stepsCalc.dlwBand.low}–{stepsCalc.dlwBand.high}
            </>
          }
          active={mode === 'steps'}
          onClick={() => go('steps')}
        />
        <MhTile
          label="Stress Load ⚠️ E"
          accent="var(--mh-rose, #f43f5e)"
          value={
            <>
              {onAAS ? cortisol.aas : cortisol.nat}{' '}
              <span style={{ fontSize: 10 }}>/100 · {onAAS ? cortisol.zoneLabelAAS : cortisol.zoneLabelNat}</span>
            </>
          }
          sub={<>эвристика, не кортизол · ACWR {acwr != null ? acwr.toFixed(2) : 'нет данных'}</>}
          active={mode === 'cortisol'}
          onClick={() => go('cortisol')}
        />
        <MhTile
          label="Алко · TEF"
          accent="var(--mh-orange, #f97316)"
          value={
            alcoholG == null ? (
              '—'
            ) : (
              <>
                {alcohol.kcal} <span style={{ fontSize: 10 }}>ккал</span>
              </>
            )
          }
          sub={
            alcoholG == null ? (
              'алкоголь не задан'
            ) : alcohol.kcal > 0 ? (
              <>
                блок жира {alcohol.fatOxidationBlockedPct}% · {alcohol.stepsEq} шагов
              </>
            ) : (
              '0 г этанола'
            )
          }
          active={mode === 'alcohol'}
          onClick={() => go('alcohol')}
        />
        <MhTile
          label="Белок · DIAAS"
          accent="var(--mh-lime, #84cc16)"
          value={
            <>
              {proteinPro.perMeal} <span style={{ fontSize: 10 }}>г/приём · {proteinPro.leucinePerMeal}г leuc</span>
            </>
          }
          sub={
            <>
              {proteinPro.leucinePerMeal >= 2.5 ? '✓ порог MPS' : '⚠ ниже порога MPS'} · DIAAS {proteinPro.diaas}
            </>
          }
          active={mode === 'protein'}
          onClick={() => go('protein')}
        />
        <MhTile
          label="Цель · Hall"
          accent="var(--mh-yellow, #eab308)"
          value={
            <>
              {goalV2 ? `${goalV2.days} д` : '—'}{' '}
              <span style={{ fontSize: 10 }}>{targetWeight ? `→ ${targetWeight}кг` : ''}</span>
            </>
          }
          sub={<>{goalV2 ? goalV2.rateNote : 'задай целевой вес в шаге 1'}</>}
          active={mode === 'maintenance'}
          onClick={() => go('maintenance')}
        />
        <MhTile
          label="MetS · ATP III"
          accent="var(--mh-rose, #f43f5e)"
          value={
            <>
              {!mets.hasMetS && metsChecked < 5 ? '—' : mets.score} <span style={{ fontSize: 10 }}>/5</span>
            </>
          }
          sub={
            <>
              {mets.hasMetS
                ? 'критерии MetS'
                : metsChecked < 5
                  ? `мало данных: ${metsChecked}/5 критериев`
                  : 'критериев для MetS нет'}{' '}
              · TyG {tyg ?? '—'}
            </>
          }
          active={mode === 'mets'}
          onClick={() => go('mets')}
        />
      </div>

      {diaryAvgKcal != null && (
        <div
          style={{
            ...CARD,
            padding: '10px 12px',
            background:
              Math.abs(diaryAvgKcal - stepsCalc.tdeeNat) < 150
                ? 'rgba(var(--mh-success-rgb), 0.08)'
                : diaryAvgKcal < stepsCalc.tdeeNat
                  ? 'rgba(var(--mh-warning-rgb), 0.08)'
                  : 'rgba(var(--mh-danger-rgb), 0.06)',
            border: `1px solid ${Math.abs(diaryAvgKcal - stepsCalc.tdeeNat) < 150 ? 'rgba(var(--mh-success-rgb), 0.18)' : diaryAvgKcal < stepsCalc.tdeeNat ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-danger-rgb), 0.12)'}`,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 18 }}>📓</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--mh-text, #fff)' }}>
              Дневник 7д: {diaryAvgKcal}ккал/сут · {diaryDays}д · факт vs TDEE {stepsCalc.tdeeNat} →{' '}
              {diaryAvgKcal - stepsCalc.tdeeNat > 0 ? '+' : ''}
              {diaryAvgKcal - stepsCalc.tdeeNat}ккал/сут
            </div>
            <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
              {diaryAvgKcal < stepsCalc.tdeeNat - 150
                ? 'Дефицит — тренд должен −0.3…−0.6кг/нед'
                : diaryAvgKcal > stepsCalc.tdeeNat + 150
                  ? 'Профицит — набор +0.2кг/нед, проверь EA'
                  : 'Баланс — вес стабилен'}{' '}
              · EA {ea.ea ?? '—'} · TDEE finder R2 {maintenance?.r2 ?? '—'}
            </div>
          </div>
          <span
            style={{
              fontSize: 10,
              padding: '4px 8px',
              borderRadius: 20,
              background: 'rgba(var(--mh-text-rgb), 0.06)',
              border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
              color: 'var(--mh-text, #fff)',
              fontWeight: 700,
            }}
          >
            {ea.zoneLabel}
          </span>
        </div>
      )}
      {diaryAvgKcal == null && (
        <div
          style={{
            ...CARD,
            padding: '8px 12px',
            background: 'rgba(var(--mh-text-rgb), 0.03)',
            border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
            fontSize: 10,
            color: 'rgba(var(--mh-text-rgb), 0.55)',
            textAlign: 'center',
          }}
        >
          📓 Нет данных дневника 7д — веди дневник питания, появится факт vs TDEE + EA live
        </div>
      )}

      {/* Сценарии — сохранить конфигурацию и сравнить две */}
      <MhSection
        icon="🗂"
        accent="var(--mh-violet-strong, #8b5cf6)"
        title="Сценарии"
        hint="Сохрани текущий набор входов и отметь два сценария для сравнения — разница подписывается человеческими полями."
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={saveScenario}
            className="mh-act"
            style={{
              flex: 1,
              minHeight: 44,
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid rgba(var(--mh-violet-strong-rgb), 0.22)',
              background: 'rgba(var(--mh-violet-strong-rgb), 0.10)',
              color: 'var(--mh-violet, #a78bfa)',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            💾 Сохранить сценарий
          </button>
          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="mh-act"
              style={{
                minHeight: 44,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                background: 'rgba(var(--mh-text-rgb), 0.03)',
                color: 'rgba(var(--mh-text-rgb), 0.7)',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Снять выбор
            </button>
          )}
        </div>
        {scenarios.length === 0 ? (
          <div style={{ marginTop: 8, fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)' }}>
            Сценариев пока нет. Сохрани «сейчас» и поменяй вес/цель/дефицит — получишь сравнение двух конфигураций.
          </div>
        ) : (
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {scenarios.map((s) => {
              const sel = compareIds.includes(s.id);
              return (
                <div key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="mh-compare"
                    style={{
                      width: 44,
                      height: 44,
                      minHeight: 44,
                      flexShrink: 0,
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-pressed={sel}
                    aria-label={`Сравнить: ${s.name}`}
                    onClick={() =>
                      setCompareIds((prev) =>
                        prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id].slice(-2),
                      )
                    }
                  >
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        display: 'block',
                        border: sel
                          ? '2px solid var(--mh-violet, #a78bfa)'
                          : '1px solid rgba(var(--mh-text-rgb), 0.25)',
                        background: sel ? 'rgba(var(--mh-violet-rgb), 0.35)' : 'transparent',
                      }}
                    />
                  </button>
                  <button
                    type="button"
                    className="mh-mini"
                    style={{
                      flex: 1,
                      minHeight: 44,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                      background: 'rgba(var(--mh-text-rgb), 0.03)',
                      color: 'var(--mh-text, #fff)',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => loadScenario(s.id)}
                  >
                    ↺ {s.name}
                  </button>
                  <button
                    type="button"
                    className="mh-mini"
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(var(--mh-violet-rgb), 0.20)',
                      background: 'rgba(var(--mh-violet-rgb), 0.08)',
                      color: 'var(--mh-violet, #a78bfa)',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                    aria-label={`Переименовать сценарий: ${s.name}`}
                    onClick={() => {
                      setRenameId(s.id);
                      setRenameDraft(s.name);
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="mh-mini"
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(var(--mh-danger-rgb), 0.18)',
                      background: 'rgba(var(--mh-danger-rgb), 0.08)',
                      color: 'var(--mh-danger-bright, #f87171)',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                    aria-label={`Удалить сценарий: ${s.name}`}
                    onClick={() => deleteScenario(s.id)}
                  >
                    🗑
                  </button>
                </div>
              );
            })}
            {scenarioDiff && scenarioDiff.length > 0 && (
              <div
                style={{
                  marginTop: 4,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(var(--mh-violet-strong-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-violet-strong-rgb), 0.16)',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--mh-violet, #a78bfa)', marginBottom: 4 }}>
                  Δ между сценариями ({scenarioDiff.length} {scenarioDiff.length === 1 ? 'поле' : 'полей'})
                </div>
                {scenarioDiff.slice(0, 24).map((d) => (
                  <div
                    key={d.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 10,
                      color: 'var(--mh-text, #fff)',
                      lineHeight: 1.5,
                    }}
                  >
                    <span style={{ color: 'rgba(var(--mh-text-rgb), 0.62)' }}>{SNAP_LABEL[d.key] ?? d.key}</span>
                    <span>
                      {snapValue(d.key, d.a)} → <b>{snapValue(d.key, d.b)}</b>
                      {d.delta != null ? ` (${d.delta > 0 ? '+' : ''}${d.delta})` : ''}
                    </span>
                  </div>
                ))}
                {scenarioDiff.length > 24 && (
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)', marginTop: 3 }}>
                    Показаны первые 24 из {scenarioDiff.length} — остальные {scenarioDiff.length - 24} не выведены
                    (счётчик выше полный).
                  </div>
                )}
              </div>
            )}
            {compareIds.length === 1 && (
              <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)' }}>
                Отметь второй сценарий — покажу разницу по полям.
              </div>
            )}
            <MhRename
              open={renameId != null}
              title="Переименовать сценарий"
              value={renameDraft}
              onChange={setRenameDraft}
              onSubmit={renameScenario}
              onCancel={() => setRenameId(null)}
            />
          </div>
        )}
      </MhSection>

      {/* R-08: what-if — те же формулы движка с изменёнными входами и Δ; база EA/LBM — от дневника, как в хабе */}
      <StudioMetabolicWhatIfCard input={input} intakeKcal={diaryAvgKcal} />

      {/* Селектор калькуляторов: в потоке (Athletic Precision — без плавающих шапок) */}
      <div
        ref={resultsRef}
        id="mh-results"
        style={{
          position: 'static',
          margin: '0 0 10px',
          padding: '8px',
          background: 'var(--surface-2, var(--mh-popup, #181d26))',
          border: '1px solid var(--border-subtle, rgba(var(--mh-text-rgb, 255, 255, 255), 0.08))',
          borderRadius: 'var(--ath-radius-sm, 10px)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6, marginBottom: 6 }}>
          {MODE_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setGroup(g.id);
                if (group !== g.id && g.modes.length > 0) setMode(g.modes[0]);
              }}
              aria-pressed={group === g.id}
              className="mh-group"
              style={{
                minHeight: 44,
                borderRadius: 10,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                padding: '5px 2px',
                border: group === g.id ? `1px solid ${g.accent}` : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                background: group === g.id ? `${mhAlpha(g.accent, '1c')}` : 'rgba(var(--mh-text-rgb), 0.02)',
                color: group === g.id ? g.accent : 'var(--mh-text, #fff)',
                fontSize: 10,
                fontWeight: 800,
              }}
            >
              <span style={{ fontSize: 12 }}>{g.icon}</span>
              {g.title}
            </button>
          ))}
        </div>
        {MODE_GROUPS.map((g) => (
          <div
            key={g.id}
            style={{ display: group === g.id ? 'flex' : 'none', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}
          >
            {MODE_DEFS.filter((d) => GROUP_OF[d.m] === g.id).map(({ m, label, icon, desc, accent, evidence }) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                title={`${desc} · ${evidence}`}
                aria-pressed={mode === m}
                className="mh-mode"
                style={{
                  flex: '0 0 auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '7px 10px',
                  borderRadius: 20,
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  minHeight: 44,
                  border: mode === m ? `1px solid ${accent}` : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                  background: mode === m ? `${mhAlpha(accent, '18')}` : 'rgba(var(--mh-text-rgb), 0.04)',
                  color: mode === m ? accent : 'var(--mh-text, #fff)',
                  transition: 'all 0.16s',
                }}
              >
                <span>{icon}</span> {label}
                <span style={{ fontSize: 10, opacity: 0.7 }}>{evidence.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      <div style={{ ...CARD, padding: 0, overflow: 'hidden', background: 'rgba(var(--mh-card-rgb), 0.30)' }}>
        <div
          style={{
            padding: '8px 10px',
            borderBottom: '1px solid rgba(var(--mh-text-rgb), 0.06)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: `${mhAlpha(active.accent, '18')}`,
              border: `1px solid ${mhAlpha(active.accent, '33')}`,
              fontSize: 14,
            }}
          >
            {active.icon}
          </span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 900, color: active.accent }}>
              {active.label} · {active.desc}
            </div>
            <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>{active.hint}</div>
          </div>
          <div style={{ marginLeft: 'auto', flexShrink: 0 }}>
            <ExplainButton topic={`metabolic_${active.m}`} />
          </div>
        </div>
        <div id="mh-mode-body" style={{ padding: 12 }}>
          {mode === 'water' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-sky-alt-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-sky-alt-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>Без ААС</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--mh-sky, #38bdf8)' }}>
                    {water.nat} <span style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>мл</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {water.perHour}мл/ч · база {water.breakdown.base}+пот {water.breakdown.training}
                    {water.breakdown.climate
                      ? ` ${water.breakdown.climate > 0 ? '+' : ''}${water.breakdown.climate}`
                      : ''}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: onAAS
                      ? '1px solid rgba(var(--mh-danger-rgb), 0.18)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{ fontSize: 10, color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)' }}
                  >
                    С ААС
                  </div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 900,
                      color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {water.aas} <span style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>мл</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {water.perHourAAS}мл/ч · Δ +{water.delta} ({Math.round((water.aas / water.nat - 1) * 100)}%)
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
                <MhBar
                  v={water.breakdown.base}
                  max={water.nat}
                  color="var(--mh-sky, #38bdf8)"
                  label={`база ${water.breakdown.base}`}
                />
                <MhBar
                  v={water.breakdown.training}
                  max={water.nat}
                  color="var(--mh-warning, #f59e0b)"
                  label={`пот ${water.breakdown.training}`}
                />
                {water.breakdown.climate !== 0 && (
                  <MhBar
                    v={Math.abs(water.breakdown.climate)}
                    max={water.nat}
                    color="var(--mh-success, #22c55e)"
                    label={`${water.breakdown.climate > 0 ? '+' : ''}${water.breakdown.climate} климат`}
                  />
                )}
                {(water.breakdown.pregnancy ?? 0) > 0 && (
                  <MhBar
                    v={water.breakdown.pregnancy}
                    max={water.nat}
                    color="var(--mh-pink-light, #f9a8d4)"
                    label={`+${water.breakdown.pregnancy} 🤰 IOM`}
                  />
                )}
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  background: 'rgba(var(--mh-text-rgb), 0.04)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  lineHeight: 1.45,
                }}
              >
                {water.note} · LBM {water.breakdown.lean}кг / жир {water.breakdown.fatMass}кг
              </div>
              {hematology.hct != null && hematology.waterAdjMl > 0 && (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 10,
                    color: 'var(--mh-sky, #38bdf8)',
                    background: 'rgba(var(--mh-sky-alt-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-sky-alt-rgb), 0.18)',
                    borderRadius: 8,
                    padding: '7px 10px',
                  }}
                >
                  🩸 HCT {hematology.hct}% → вода с гематокритом {hematology.waterTargetMl}мл ({hematology.mlPerKg}
                  мл/кг) +{hematology.waterAdjMl} к базе — см. вкладку Кровь
                </div>
              )}
            </div>
          )}
          {mode === 'steps' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-success-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-success-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>Без ААС</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--mh-success, #22c55e)' }}>
                    {stepsCalc.stepsNat.toLocaleString()} <span style={{ fontSize: 10 }}>шагов</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    TDEE {stepsCalc.tdeeNat} → цель {stepsCalc.targetNat}ккал
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: onAAS
                      ? '1px solid rgba(var(--mh-danger-rgb), 0.18)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{ fontSize: 10, color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)' }}
                  >
                    С ААС
                  </div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {stepsCalc.stepsAAS.toLocaleString()} <span style={{ fontSize: 10 }}>шагов</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    TDEE {stepsCalc.tdeeAAS} → {stepsCalc.targetAAS}ккал · Δ {stepsCalc.delta}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  PAL <b style={{ color: 'var(--mh-success, #22c55e)' }}>{stepsCalc.pal}</b>
                </div>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  сидяч <b>{stepsCalc.sedentKcal}ккал</b>
                </div>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  {stepsCalc.kcalPerStep}ккал/шаг
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: 'rgba(var(--mh-text-rgb), 0.6)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.3,
                    marginBottom: 6,
                  }}
                >
                  Waterfall TDEE · BMR + NEAT + EAT + TEF 10%
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                  <MhBar
                    v={stepsCalc.bmr}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-info, #60a5fa)"
                    label={`BMR ${stepsCalc.bmr}`}
                  />
                  <MhBar
                    v={stepsCalc.neat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-success, #22c55e)"
                    label={`NEAT ${stepsCalc.neat}`}
                  />
                  <MhBar
                    v={stepsCalc.eat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-warning, #f59e0b)"
                    label={`EAT ${stepsCalc.eat}`}
                  />
                  <MhBar
                    v={stepsCalc.tefNat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-violet, #a78bfa)"
                    label={`TEF ${stepsCalc.tefNat}`}
                  />
                </div>
                <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 4, lineHeight: 1.3 }}>
                  TDEE {stepsCalc.tdeeNat} ≈ BMR {stepsCalc.bmr} + NEAT {stepsCalc.neat} + EAT {stepsCalc.eat} ={' '}
                  {stepsCalc.bmr + stepsCalc.neat + stepsCalc.eat} (Δ
                  {stepsCalc.bmr + stepsCalc.neat + stepsCalc.eat - stepsCalc.tdeeNat} — округление NEAT) · EAT =
                  train+cardio · TEF {stepsCalc.tefNat} ~10% уже внутри PAL и в сумму не входит
                </div>
              </div>
              {adaptiveV3 ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-success-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-success-rgb), 0.18)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.4,
                  }}
                >
                  <b style={{ color: 'var(--mh-success, #22c55e)' }}>Адаптив v3 EMA-28д:</b> {adaptiveV3.tdee} [
                  {adaptiveV3.low}–{adaptiveV3.high}] R²{adaptiveV3.r2} {adaptiveV3.confidence} ·{' '}
                  {adaptiveV3.adherence.note}
                </div>
              ) : weightHistory.length >= 1 && weightHistory.length < 7 ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'rgba(var(--mh-text-rgb), 0.55)',
                  }}
                >
                  Адаптив v3: нужно ≥7 взвешиваний + логи (сейчас {weightHistory.length}/{diaryDays}) — данные из
                  he_nutrition_v2.
                </div>
              ) : null}
              <div
                style={{
                  marginTop: 8,
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  background: 'rgba(var(--mh-text-rgb), 0.04)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '8px 10px',
                }}
              >
                {stepsCalc.note}
              </div>
            </div>
          )}
          {mode === 'kbju' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-warning-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    Без ААС — {kbju.nat.protPerKg}г/кг · PAL {kbju.nat.pal}
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--mh-warning, #f59e0b)' }}>
                    {kbju.nat.kcal} ккал
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--mh-text, #fff)' }}>
                    Б{kbju.nat.p} Ж{kbju.nat.f} У{kbju.nat.c}
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      height: 6,
                      borderRadius: 20,
                      background: 'rgba(var(--mh-text-rgb), 0.06)',
                      display: 'flex',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(((kbju.nat.p * 4) / kbju.nat.kcal) * 100)}%`,
                        background: 'var(--mh-info, #60a5fa)',
                      }}
                    />
                    <div
                      style={{
                        width: `${Math.round(((kbju.nat.f * 9) / kbju.nat.kcal) * 100)}%`,
                        background: 'var(--mh-warning-bright, #fbbf24)',
                      }}
                    />
                    <div style={{ flex: 1, background: 'var(--mh-orange-light, #fb923c)' }} />
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginTop: 3 }}>
                    Б {Math.round(((kbju.nat.p * 4) / kbju.nat.kcal) * 100)}% · Ж{' '}
                    {Math.round(((kbju.nat.f * 9) / kbju.nat.kcal) * 100)}% · У{' '}
                    {Math.round(((kbju.nat.c * 4) / kbju.nat.kcal) * 100)}%
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: onAAS
                      ? '1px solid rgba(var(--mh-danger-rgb), 0.18)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{ fontSize: 10, color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)' }}
                  >
                    С ААС — {kbju.aas.protPerKg}г/кг · PAL {kbju.aas.pal}
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 900,
                      color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {kbju.aas.kcal} ккал
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--mh-text, #fff)' }}>
                    Б{kbju.aas.p} Ж{kbju.aas.f} У{kbju.aas.c}
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      height: 6,
                      borderRadius: 20,
                      background: 'rgba(var(--mh-text-rgb), 0.06)',
                      display: 'flex',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(((kbju.aas.p * 4) / kbju.aas.kcal) * 100)}%`,
                        background: 'var(--mh-info, #60a5fa)',
                      }}
                    />
                    <div
                      style={{
                        width: `${Math.round(((kbju.aas.f * 9) / kbju.aas.kcal) * 100)}%`,
                        background: 'var(--mh-warning-bright, #fbbf24)',
                      }}
                    />
                    <div style={{ flex: 1, background: 'var(--mh-orange-light, #fb923c)' }} />
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginTop: 3 }}>
                    Б {Math.round(((kbju.aas.p * 4) / kbju.aas.kcal) * 100)}% · Ж{' '}
                    {Math.round(((kbju.aas.f * 9) / kbju.aas.kcal) * 100)}% · У{' '}
                    {Math.round(((kbju.aas.c * 4) / kbju.aas.kcal) * 100)}%
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Δ ккал{' '}
                  <b
                    style={{
                      color: kbju.delta.kcal > 0 ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {kbju.delta.kcal > 0 ? '+' : ''}
                    {kbju.delta.kcal}
                  </b>
                </div>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Δ белок <b style={{ color: 'var(--mh-danger-bright, #f87171)' }}>+{kbju.delta.p}г</b>
                </div>
                <div
                  style={{
                    flex: 1,
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  клетчатка {onAAS ? kbju.fiber.aas : kbju.fiber.nat}г
                </div>
              </div>
              {(onAAS ? kbju.macroGap.aas : kbju.macroGap.nat).note && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-warning-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
                    fontSize: 10,
                    color: 'var(--mh-warning-bright, #fbbf24)',
                    lineHeight: 1.4,
                  }}
                >
                  ⚖️ {(onAAS ? kbju.macroGap.aas : kbju.macroGap.nat).note}
                </div>
              )}
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: 'rgba(var(--mh-text-rgb), 0.6)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.3,
                    marginBottom: 6,
                  }}
                >
                  Waterfall TDEE · BMR + NEAT + EAT (TEF внутри PAL)
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                  <MhBar
                    v={kbju.bmr}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-info, #60a5fa)"
                    label={`BMR ${kbju.bmr}`}
                  />
                  <MhBar
                    v={kbju.neat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-success, #22c55e)"
                    label={`NEAT ${kbju.neat}`}
                  />
                  <MhBar
                    v={kbju.eat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-warning, #f59e0b)"
                    label={`EAT ${kbju.eat}`}
                  />
                  <MhBar
                    v={kbju.tefNat}
                    max={stepsCalc.tdeeNat}
                    color="var(--mh-violet, #a78bfa)"
                    label={`TEF ${kbju.tefNat}`}
                  />
                  {caffeineCurve.tefBoostKcal > 0 && (
                    <MhBar
                      v={caffeineCurve.tefBoostKcal}
                      max={stepsCalc.tdeeNat}
                      color="var(--mh-rose, #f43f5e)"
                      label={`Caf ${caffeineCurve.tefBoostKcal}`}
                    />
                  )}
                </div>
                {/* Шкала — расход БЕЗ цели: kbju.nat.tdee уже содержит дельту цели,
                    и сумма BMR+NEAT+EAT не могла её дать (сушка выглядела «недобором»). */}
                <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', marginTop: 4 }}>
                  TDEE {stepsCalc.tdeeNat} = BMR {kbju.bmr} + NEAT {kbju.neat} + EAT {kbju.eat} · план на цель{' '}
                  {kbju.nat.kcal} ккал ({kbju.nat.kcal < stepsCalc.tdeeNat ? '−' : '+'}
                  {Math.abs(stepsCalc.tdeeNat - kbju.nat.kcal)})
                </div>
                <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.35)', marginTop: 3 }}>
                  FAO 2004: BEE=BMR×1.10 (TEF), TEE=BEE×PAL. У нас TDEE=BMR×PAL — PAL FAO уже включает TEF; TEF{' '}
                  {kbju.tefNat}ккал показан отдельно и в сумму выше не входит, BEE≈{kbju.bmr + kbju.tefNat}ккал
                </div>
              </div>
              {adaptiveV3 ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-success-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-success-rgb), 0.18)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.4,
                  }}
                >
                  <b style={{ color: 'var(--mh-success, #22c55e)' }}>Адаптив v3 EMA-28д:</b> {adaptiveV3.tdee} [
                  {adaptiveV3.low}–{adaptiveV3.high}] R²{adaptiveV3.r2} {adaptiveV3.confidence} · {adaptiveV3.note}
                </div>
              ) : weightHistory.length >= 1 && weightHistory.length < 7 ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'rgba(var(--mh-text-rgb), 0.55)',
                  }}
                >
                  Адаптив v3: нужно ≥7 взвешиваний + логи (сейчас {weightHistory.length}/{diaryDays}).
                </div>
              ) : null}
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  background: 'rgba(var(--mh-text-rgb), 0.04)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '8px 10px',
                }}
              >
                {kbju.note} · {kbju.carbTiming}
              </div>
              {goal === 'health' && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-danger-rgb), 0.06)',
                    border: '1px solid rgba(var(--mh-danger-rgb), 0.12)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.4,
                  }}
                >
                  <b style={{ color: 'var(--mh-danger-bright, #f87171)' }}>🎯 Здоровье-профиль:</b> белок 1.8г/кг ·
                  клетчатка ≥30г (муж 34г) · PRAL −5..+5 · omega-3 ≥2г · вода {hematology.waterTargetMl}мл (
                  {hematology.mlPerKg}мл/кг) · Na 2.3-3.5г · железо {hematology.ironRecShort} · {hematology.pralNote}
                  <span
                    style={{ display: 'block', fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)', marginTop: 3 }}
                  >
                    Цель «Здоровье» — maintenance с акцентом на сосуды/вязкость/почки. При HCT&gt;51 — ZERO железо,
                    42мл/кг воды.
                  </span>
                </div>
              )}
              <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={applyKBJU}
                  className="mh-act"
                  style={{
                    flex: 1,
                    padding: '12px 10px',
                    minHeight: 48,
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    background: 'var(--mh-warning, #f59e0b)',
                    color: 'var(--mh-on-accent, #000)',
                    fontWeight: 800,
                    fontSize: 12,
                  }}
                >
                  🍽 Применить к плану питания
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = onAAS ? kbju.aas : kbju.nat;
                    const t = `КБЖУ ${s.kcal} Б${s.p} Ж${s.f} У${s.c} (P${s.protPerKg})`;
                    void shareOrCopyText('КБЖУ из Метаболики', t).then((ok) => showToast(ok ? 'Скопировано: ' + t : t));
                  }}
                  className="mh-act"
                  style={{
                    padding: '12px',
                    minHeight: 48,
                    minWidth: 48,
                    borderRadius: 12,
                    border: '1px solid rgba(var(--mh-text-rgb), 0.10)',
                    background: 'rgba(var(--mh-text-rgb), 0.04)',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  ⎘ Копировать
                </button>
              </div>
              <div style={{ marginTop: 6, fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', lineHeight: 1.35 }}>
                «Применить» пишет цели в{' '}
                <code
                  style={{
                    background: 'rgba(var(--mh-text-rgb), 0.06)',
                    padding: '1px 5px',
                    borderRadius: 5,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Профиль → Питание → Ручные цели
                </code>{' '}
                — Планировщик читает их на живую и включает режим «КБЖУ — Ручной» (иначе manualTargets игнорируются
                планировщиком). В ручном режиме значения переносятся как есть — Планировщик их не пересчитывает и не
                урезает. Кнопка «⎘ Копировать» дублирует значения в буфер обмена. Санитарный потолок У здесь — 7 г/кг (8
                при высоком объёме, +1 г/кг на ААС); если он упёрся, а ккал не добираются, в блоке КБЖУ будет честная
                пометка о недоборе.
              </div>
            </div>
          )}
          {mode === 'fat' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-violet-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-violet-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>Текущий</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--mh-violet, #a78bfa)' }}>
                    {fat.current}%
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    Navy {fat.navy ?? '—'}
                    {fat.navyAdj ? ` → ${fat.navyAdj}` : ''} · FFM {fat.ffm}кг
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: fat.isOverNatLimit
                      ? 'rgba(var(--mh-danger-rgb), 0.08)'
                      : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: fat.isOverNatLimit
                      ? '1px solid rgba(var(--mh-danger-rgb), 0.18)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: fat.isOverNatLimit ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    FFMI_norm {onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}{' '}
                    {(onAAS ? fat.isOverNatLimitAAS : fat.isOverNatLimit) ? '⚠' : '✓'}
                  </div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color: (onAAS ? fat.isOverNatLimitAAS : fat.isOverNatLimit)
                        ? 'var(--mh-danger-bright, #f87171)'
                        : 'var(--mh-text, #fff)',
                    }}
                  >
                    {onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>{fat.aasNote}</div>
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  height: 8,
                  borderRadius: 20,
                  background: 'rgba(var(--mh-text-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: `${Math.min(100, Math.max(0, ((onAAS ? fat.ffmiNormAdj : fat.ffmiNorm) / 29) * 100))}%`,
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: 'var(--mh-text, #fff)',
                    opacity: 0.9,
                  }}
                />
                <div
                  style={{
                    width: `${Math.min(100, (26.2 / 29) * 100)}%`,
                    height: '100%',
                    background: 'var(--mh-success, #22c55e)',
                    opacity: 0.55,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: `${(26.2 / 29) * 100}%`,
                    top: 0,
                    bottom: 0,
                    width: 1,
                    background: 'rgba(var(--mh-text-rgb), 0.35)',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  marginTop: 2,
                }}
              >
                <span>18</span>
                <span>26.2 лимит нат (Helms)</span>
                <span>29</span>
              </div>
              {fat.waistAdj && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-warning-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-warning-rgb), 0.18)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Талия с осевой: {fat.waistAdj}см (коррекция +{fat.axialAdd}см) · {fat.note}
                </div>
              )}
              <div style={{ marginTop: 6, display: 'flex', gap: 6, fontSize: 10 }}>
                <span
                  style={{
                    flex: 1,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: 'var(--mh-text, #fff)',
                    textAlign: 'center',
                  }}
                >
                  FFMI {fat.ffmi} → norm {fat.ffmiNorm}
                </span>
                <span
                  style={{
                    flex: 1,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: 'var(--mh-text, #fff)',
                    textAlign: 'center',
                  }}
                >
                  FFM {fat.ffm}кг
                </span>
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '7px 10px',
                }}
              >
                {fat.accuracy}
              </div>
            </div>
          )}
          {mode === 'cortisol' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-rose-rgb), 0.06)',
                    border: '1px solid rgba(var(--mh-rose-rgb), 0.15)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>Без ААС — {cortisol.zoneLabelNat}</div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color:
                        cortisol.zoneNat === 'high' || cortisol.zoneNat === 'very_high'
                          ? 'var(--mh-danger, #ef4444)'
                          : cortisol.zoneNat === 'low'
                            ? 'var(--mh-info, #60a5fa)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {cortisol.nat} <span style={{ fontSize: 10 }}>/100</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>{cortisol.note}</div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: onAAS ? 'rgba(var(--mh-danger-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: onAAS
                      ? '1px solid rgba(var(--mh-danger-rgb), 0.18)'
                      : '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{ fontSize: 10, color: onAAS ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)' }}
                  >
                    С ААС — {cortisol.zoneLabelAAS}
                  </div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color:
                        cortisol.zoneAAS === 'high' || cortisol.zoneAAS === 'very_high'
                          ? 'var(--mh-danger, #ef4444)'
                          : cortisol.zoneAAS === 'low'
                            ? 'var(--mh-info, #60a5fa)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {cortisol.aas} <span style={{ fontSize: 10 }}>/100</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    Δ {cortisol.delta > 0 ? '+' : ''}
                    {cortisol.delta} · {acwr != null ? cortisol.acwrZone : 'ACWR нет данных'}
                  </div>
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  height: 10,
                  borderRadius: 20,
                  background: 'rgba(var(--mh-text-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  overflow: 'hidden',
                  display: 'flex',
                }}
              >
                <div style={{ width: '38%', background: 'rgba(var(--mh-info-rgb), 0.45)' }} />
                <div style={{ width: '24%', background: 'rgba(var(--mh-success-rgb), 0.55)' }} />
                <div style={{ width: '16%', background: 'rgba(var(--mh-warning-rgb), 0.55)' }} />
                <div style={{ flex: 1, background: 'rgba(var(--mh-danger-rgb), 0.55)' }} />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  marginTop: 2,
                }}
              >
                <span>0 low</span>
                <span>38</span>
                <span>62 norm</span>
                <span>78 high</span>
                <span>100</span>
              </div>
              <div
                style={{
                  marginTop: 6,
                  position: 'relative',
                  height: 6,
                  borderRadius: 20,
                  background: 'rgba(var(--mh-text-rgb), 0.06)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${onAAS ? cortisol.aas : cortisol.nat}%`,
                    background: 'var(--mh-info, #60a5fa)',
                    borderRadius: 20,
                    transition: 'width 0.35s',
                  }}
                />
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-text-rgb), 0.04)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  lineHeight: 1.4,
                }}
              >
                {cortisol.diurnal}
              </div>
              <div
                style={{
                  marginTop: 6,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                }}
              >
                Что-если: попробуй +1ч сна → {cortisol.whatIf(1, 0, 0)}, −2 стресса → {cortisol.whatIf(0, -2, 0)}, ACWR
                1.5→1.0 → {cortisol.whatIf(0, 0, -0.5)}. Меняй сон/стресс в шаге 2 — индекс пересчитается live.
              </div>
            </div>
          )}
          {mode === 'hematology' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background:
                      hematology.zone === 'unknown'
                        ? 'rgba(var(--mh-text-rgb), 0.03)'
                        : `${mhAlpha(mhColor(hematology.color), '14')}`,
                    border: `1px solid ${hematology.zone === 'unknown' ? 'rgba(var(--mh-text-rgb), 0.06)' : mhAlpha(mhColor(hematology.color), '33')}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color:
                        hematology.zone === 'unknown' ? 'rgba(var(--mh-text-rgb), 0.55)' : mhColor(hematology.color),
                    }}
                  >
                    HCT {hematology.hct ?? '—'}% — {hematology.zoneLabel}
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: hematology.zone === 'unknown' ? 'var(--mh-text, #fff)' : mhColor(hematology.color),
                    }}
                  >
                    {hematology.hct ?? '—'}
                    <span style={{ fontSize: 11, color: 'var(--mh-text, #fff)' }}>%</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {hgb != null
                      ? `HGB ${hgb} г/л`
                      : hematology.hgbEstimated
                        ? `HGB ~${hematology.hgbEstimated} г/л (оценка)`
                        : 'введи HCT/HGB'}{' '}
                    · {viscosityLong} · GFR {gfr ?? '—'}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-danger-rgb), 0.06)',
                    border: '1px solid rgba(var(--mh-danger-rgb), 0.12)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-danger-bright, #f87171)' }}>Вода с HCT</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--mh-sky, #38bdf8)' }}>
                    {hematology.waterTargetMl}
                    <span style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>мл</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {hematology.mlPerKg}мл/кг ·{' '}
                    {hematology.waterAdjMl > 0 ? `+${hematology.waterAdjMl} к базе` : 'база 35мл/кг'} · факт{' '}
                    {waterL != null
                      ? `${waterL}л${waterOriginRef.current === 'profile' ? ' (профиль)' : ''}`
                      : 'не задано'}
                  </div>
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  height: 10,
                  borderRadius: 20,
                  background: 'rgba(var(--mh-text-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  overflow: 'hidden',
                  position: 'relative',
                  display: 'flex',
                }}
              >
                <div style={{ width: '40%', background: 'rgba(var(--mh-success-rgb), 0.45)' }} />
                <div style={{ width: '15%', background: 'rgba(var(--mh-yellow-rgb), 0.55)' }} />
                <div style={{ width: '15%', background: 'rgba(var(--mh-warning-rgb), 0.55)' }} />
                <div style={{ flex: 1, background: 'rgba(var(--mh-danger-rgb), 0.55)' }} />
                {hematology.hct != null && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${Math.min(100, Math.max(0, ((hematology.hct - 36) / (62 - 36)) * 100))}%`,
                      top: 0,
                      bottom: 0,
                      width: 2,
                      background: 'var(--mh-text, #fff)',
                      boxShadow: '0 0 6px rgba(var(--mh-text-rgb), 0.8)',
                    }}
                  />
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  marginTop: 2,
                }}
              >
                <span>{sex === 'female' ? '36' : '36'}</span>
                <span>{sex === 'female' ? '44' : '48 норма'}</span>
                <span>{sex === 'female' ? '48 ESC (ж)' : '51 вним'}</span>
                <span>54 стоп</span>
                <span>62</span>
              </div>
              {(hctHistory.length > 0 || donationLog.length > 0) && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'rgba(var(--mh-text-rgb), 0.55)',
                      textTransform: 'uppercase',
                      letterSpacing: 0.3,
                      marginBottom: 6,
                    }}
                  >
                    История HCT · {ruCount(hctStats.measured, RU_OBSERVATIONS)}
                    {hctStats.forecast > 0 ? ` + ${ruCount(hctStats.forecast, RU_FORECASTS)}` : ''}
                    {hctStats.delta != null ? ` · Δ ${hctStats.delta > 0 ? '+' : ''}${hctStats.delta}%` : ''}
                    {hctStats.lastStep != null
                      ? ` · посл. шаг ${hctStats.lastStep > 0 ? '+' : ''}${hctStats.lastStep}%`
                      : ''}
                  </div>
                  <div style={{ display: 'flex', gap: 3, alignItems: 'end', height: 36 }}>
                    {hctHistory.slice(-14).map((p, i) => (
                      <div
                        key={i}
                        style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: Math.max(4, Math.min(32, (p.hct - 36) * 1.25)),
                            borderRadius: 3,
                            opacity: p.est ? 0.45 : 1,
                            border: p.est ? '1px dashed rgba(var(--mh-text-rgb), 0.55)' : 'none',
                            boxSizing: 'border-box',
                            background: hctZoneColor(p.hct),
                          }}
                          title={`${p.date} ${p.hct}%${p.est ? ' — прогноз, не измерение' : ''}`}
                        />
                        <span style={{ fontSize: 6, color: 'rgba(var(--mh-text-rgb), 0.35)' }}>
                          {p.est ? '~' : ''}
                          {p.date.slice(5).replace('-', '/')}
                        </span>
                      </div>
                    ))}
                  </div>
                  {donationLog.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 10, color: 'var(--mh-danger, #ef4444)' }}>
                      🩸 Донации: {donationLog.map((d) => `${d.date} (${d.hct}%)`).join(' · ')}
                    </div>
                  )}
                </div>
              )}
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  {hematology.ironRecLabel}
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: hematology.donation.needed
                      ? 'rgba(var(--mh-danger-rgb), 0.08)'
                      : 'rgba(var(--mh-success-rgb), 0.08)',
                    border: `1px solid ${hematology.donation.needed ? 'rgba(var(--mh-danger-rgb), 0.18)' : 'rgba(var(--mh-success-rgb), 0.18)'}`,
                    textAlign: 'center',
                    fontSize: 10,
                    color: hematology.donation.needed
                      ? 'var(--mh-danger-bright, #f87171)'
                      : 'var(--mh-success, #22c55e)',
                  }}
                >
                  {hematology.donation.text}
                  {hematology.donation.needed ? ` k=${hematology.donation.k}` : ''}
                </div>
              </div>
              {donationGuard && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 10,
                    lineHeight: 1.4,
                    background: donationGuard.blocked
                      ? 'rgba(var(--mh-danger-rgb), 0.10)'
                      : 'rgba(var(--mh-success-rgb), 0.06)',
                    border: `1px solid ${donationGuard.blocked ? 'rgba(var(--mh-danger-rgb), 0.20)' : 'rgba(var(--mh-success-rgb), 0.14)'}`,
                    color: donationGuard.blocked ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-success, #22c55e)',
                  }}
                >
                  🩸 Последняя донация {donationGuard.lastDate} — прошло {donationGuard.days} дн.{' '}
                  {donationGuard.blocked ? (
                    <>
                      Повторная флеботомия <b>не раньше {donationGuard.readyOn}</b> (интервал {donationGuard.minDays} дн
                      ≈ 8 нед). Сейчас — только гидратация и контроль HCT.
                    </>
                  ) : (
                    <>
                      Интервал {donationGuard.minDays} дн выдержан — повторная сдача допустима с {donationGuard.readyOn}{' '}
                      (решение — с гематологом).
                    </>
                  )}
                </div>
              )}
              <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 10,
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: hematology.ferritinFlag
                      ? 'rgba(var(--mh-warning-rgb), 0.10)'
                      : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: hematology.ferritinFlag ? 'var(--mh-warning-bright, #fbbf24)' : 'var(--mh-text, #fff)',
                  }}
                >
                  ферритин {ferritin ?? '—'} {ferritin == null ? '' : hematology.ferritinFlag ? '⚠ <30' : 'OK'}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: hematology.gfrFlag
                      ? 'rgba(var(--mh-danger-rgb), 0.10)'
                      : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: hematology.gfrFlag ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-text, #fff)',
                  }}
                >
                  GFR {gfr ?? '—'} {hematology.gfrFlag ? '⚠ &lt;60' : ''}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  PRAL {hematology.pralNote}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '5px 8px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  питание × гематология ×{hematology.nutritionMult}
                </span>
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-danger-rgb), 0.04)',
                  border: '1px solid rgba(var(--mh-danger-rgb), 0.08)',
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  lineHeight: 1.4,
                }}
              >
                <b style={{ color: mhColor(hematology.color) }}>Рекомендации:</b>
                <br />
                {hematology.recommendations.map((r, i) => (
                  <span key={i}>
                    • {r}
                    <br />
                  </span>
                ))}
              </div>
              <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    const txt = `HCT ${hematology.hct}% — ${hematology.zoneLabel}. Вода ${hematology.waterTargetMl}мл (${hematology.mlPerKg}мл/кг), ${hematology.ironRecLabel}, ${hematology.donation.text}${donationGuard?.blocked ? ` — повторная сдача не раньше ${donationGuard.readyOn} (прошло ${donationGuard.days} из ${donationGuard.minDays} дн)` : ''}`;
                    void shareOrCopyText('HCT-сводка', txt).then((ok) => showToast(ok ? 'Скопировано: ' + txt : txt));
                  }}
                  className="mh-act"
                  style={{
                    flex: 1,
                    padding: '10px',
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                    background: 'rgba(var(--mh-text-rgb), 0.04)',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  ⎘ Копировать сводку
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const payload = {
                      hct: hematology.hct,
                      waterTargetMl: hematology.waterTargetMl,
                      ironRec: hematology.ironRec,
                      donation: hematology.donation,
                      donationReadyOn: donationGuard?.blocked ? donationGuard.readyOn : null,
                      ts: Date.now(),
                      source: 'metabolic-hub-hematology',
                    };
                    try {
                      localStorage.setItem('he_hematology_advice', JSON.stringify(payload));
                      window.dispatchEvent(new CustomEvent('he-hematology-advice', { detail: payload }));
                      showToast(`Сохранено he_hematology_advice: HCT ${hematology.hct}% → ${hematology.zoneLabel}`);
                    } catch {
                      showToast('Не удалось сохранить сводку — хранилище недоступно');
                    }
                  }}
                  className="mh-act"
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'var(--mh-danger, #ef4444)',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 800,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  💾 В планировщик
                </button>
              </div>
              <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Гематология — ${hematology.hct ?? '—'}%</title><style>body{font-family:system-ui;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:6px 8px;font-size:12px}th{background:#f5f5f5;text-align:left}.badge{padding:2px 6px;border-radius:6px;color:#fff;font-weight:700;font-size:11px}</style></head><body><h1>🩸 Гематокрит — сводка PRO</h1><p>Дата: ${new Date().toLocaleString('ru-RU')} · Вес ${weight}кг · Пол ${sex} · ААС ${onAAS ? aasDose + 'мг' : 'нет'}</p><table><tr><th>Показатель</th><th>Значение</th></tr><tr><td>HCT</td><td><span class="badge" style="background:${hematology.color}">${hematology.hct ?? '—'}% — ${hematology.zoneLabel}</span></td></tr><tr><td>HGB (оценка)</td><td>${hematology.hgbEstimated ?? '—'} г/л</td></tr><tr><td>Вода цель</td><td>${hematology.waterTargetMl} мл (${hematology.mlPerKg} мл/кг) ${hematology.waterAdjMl ? `+${hematology.waterAdjMl} к базе` : ''} · факт ${waterL != null ? `${waterL}л${waterOriginRef.current === 'profile' ? ' (профиль)' : ''}` : 'не задано'}</td></tr><tr><td>Железо</td><td>${hematology.ironRecLabel}</td></tr><tr><td>Донация</td><td>${hematology.donation.text} k=${hematology.donation.k}</td></tr><tr><td>Вязкость</td><td>${hematology.viscosityFlag ? '⚠ гипервязкость' : viscosityNeedsWater ? 'нужна вода (HCT>51)' : 'OK'} · GFR ${gfr ?? '—'} ${hematology.gfrFlag ? '⚠ &lt;60' : ''} · ферритин ${ferritin ?? '—'} ${hematology.ferritinFlag ? '⚠ &lt;30' : ''}</td></tr><tr><td>Питание×гематология</td><td>×${hematology.nutritionMult} · PRAL ${hematology.pralNote}</td></tr></table><h3>Рекомендации</h3><ul>${hematology.recommendations.map((r) => `<li>${r}</li>`).join('')}</ul><p style="font-size:10px;color:#666">Источники: ESC 2023 эритроцитоз &gt;52% (м)/48% (ж), ASA флеботомия &gt;54%, lab-tier-recommendations, PROCEDURE_DB k0.30/0.45. Дисклеймер: не назначение — к гематологу + JAK2 при HCT&gt;52%.</p></body></html>`;
                      void printPlanHtml('Гематокрит — сводка PRO', html)
                        .then((ok) => {
                          if (!ok) showToast('Печать недоступна в этом окне');
                        })
                        .catch(() => showToast('Печать недоступна в этом окне'));
                    } catch {
                      showToast('Печать: открой HCT вкладку');
                    }
                  }}
                  className="mh-act"
                  style={{
                    flex: 1,
                    padding: '10px',
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  🖨 Печать / PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const data = {
                        date: localISODate(),
                        weight,
                        sex,
                        onAAS,
                        aasDose,
                        hct: hematology.hct,
                        hgb: hematology.hgbEstimated,
                        gfr,
                        ferritin,
                        ironIntakeMg,
                        waterTargetMl: hematology.waterTargetMl,
                        ironRec: hematology.ironRec,
                        donation: hematology.donation,
                        zone: hematology.zone,
                        recommendations: hematology.recommendations,
                        nutritionMult: hematology.nutritionMult,
                      };
                      void downloadCoachFile(JSON.stringify(data, null, 2), `hematology-${data.date}.json`)
                        .then((ok) => showToast(ok ? 'JSON экспортирован' : 'Экспорт недоступен в этом окне'))
                        .catch(() => showToast('Экспорт недоступен в этом окне'));
                    } catch {
                      showToast('Экспорт');
                    }
                  }}
                  className="mh-act"
                  style={{
                    padding: '10px',
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid rgba(var(--mh-text-rgb), 0.08)',
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    color: 'var(--mh-text, #fff)',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  ⬇ JSON
                </button>
              </div>
              <div style={{ marginTop: 6, fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', lineHeight: 1.35 }}>
                Зоны: &lt;48 норма · 48-51 внимание · 51-54 донация · &gt;54 стоп ААС · &gt;60 критично. Источник: ESC
                2023, ASA флеботомия, lab-tier-recommendations. Дисклеймер: не назначение — к гематологу + JAK2 при
                HCT&gt;52%.
              </div>
            </div>
          )}
          {mode === 'ea' && (
            <div>
              {(() => {
                const isF = sex === 'female';
                const leaT = isF ? 30 : 25;
                const optT = isF ? 45 : 35;
                const redPct = (leaT / 60) * 100;
                const warnPct = ((optT - leaT) / 60) * 100;
                return (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: `${mhAlpha(mhColor(ea.color), '14')}`,
                          border: `1px solid ${mhAlpha(mhColor(ea.color), '33')}`,
                          textAlign: 'center',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 10,
                            color: ea.zone === 'unknown' ? 'rgba(var(--mh-text-rgb), 0.55)' : mhColor(ea.color),
                          }}
                        >
                          EA {ea.ea ?? '—'} ккал/кг FFM · {ea.zoneLabel}
                        </div>
                        <div
                          style={{
                            fontSize: 26,
                            fontWeight: 900,
                            color: ea.ea != null ? mhColor(ea.color) : 'var(--mh-text, #fff)',
                          }}
                        >
                          {ea.ea ?? '—'}
                          <span style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}> ккал/кгFFM</span>
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                          FFM {ea.ffm}кг · EEE {ea.eee}ккал · пороги {leaT}/{optT} (IOC RED-S)
                        </div>
                      </div>
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'rgba(var(--mh-text-rgb), 0.03)',
                          border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                          fontSize: 10,
                          color: 'var(--mh-text, #fff)',
                          lineHeight: 1.5,
                        }}
                      >
                        <b style={{ color: mhColor(ea.color) }}>
                          {ea.zone === 'low'
                            ? '🔴 LEA — риск RED-S'
                            : ea.zone === 'reduced'
                              ? '🟡 Граница'
                              : ea.zone === 'optimal'
                                ? '🟢 Оптимально'
                                : '—'}
                        </b>
                        <br />
                        {ea.note}
                        <br />
                        <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.65)' }}>
                          Формула: (EI − EEE)/FFM. EI{' '}
                          {diaryAvgKcal
                            ? `— дневник ${eaIntakeKcal}ккал (${diaryDays} дн)`
                            : `— план ${eaIntakeKcal}ккал (дневника нет)`}
                          , EEE = {weeklyEee.note} → {eeeDailyKcal}ккал/сут × 0.85 net (Loucks).{' '}
                          {isF
                            ? 'Женщинам <30 — аменорея/кость, <45 — внимание.'
                            : 'Мужчинам <25 — риск LEA/гормоны, <35 — граница.'}
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        marginTop: 8,
                        height: 10,
                        borderRadius: 20,
                        background: 'rgba(var(--mh-text-rgb), 0.06)',
                        border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                        overflow: 'hidden',
                        display: 'flex',
                        position: 'relative',
                      }}
                    >
                      <div style={{ width: `${redPct.toFixed(1)}%`, background: 'rgba(var(--mh-danger-rgb), 0.55)' }} />
                      <div
                        style={{ width: `${warnPct.toFixed(1)}%`, background: 'rgba(var(--mh-warning-rgb), 0.55)' }}
                      />
                      <div style={{ flex: 1, background: 'rgba(var(--mh-success-rgb), 0.55)' }} />
                      {ea.ea != null && (
                        <div
                          style={{
                            position: 'absolute',
                            left: `${Math.min(100, Math.max(0, (ea.ea / 60) * 100))}%`,
                            top: 0,
                            bottom: 0,
                            width: 2,
                            background: 'var(--mh-text, #fff)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        color: 'rgba(var(--mh-text-rgb), 0.55)',
                        marginTop: 2,
                      }}
                    >
                      <span>0 LEA</span>
                      <span>{leaT}</span>
                      <span>{optT} opt</span>
                      <span>60</span>
                    </div>
                    {goal === 'health' && ea.zone === 'low' && (
                      <div
                        style={{
                          marginTop: 8,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(var(--mh-danger-rgb), 0.08)',
                          border: '1px solid rgba(var(--mh-danger-rgb), 0.18)',
                          fontSize: 10,
                          color: 'var(--mh-danger-bright, #f87171)',
                        }}
                      >
                        ⚠ Цель Здоровье + LEA &lt;{leaT} — повысь ккал +300 или снизь EEE (убери 1 трен/кардио). Проверь
                        ферритин/витамин D.
                      </div>
                    )}
                    {ea.ea != null && ea.ea < 20 && (
                      <div
                        style={{
                          marginTop: 6,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(var(--mh-danger-rgb), 0.10)',
                          border: '1px solid rgba(var(--mh-danger-rgb), 0.18)',
                          fontSize: 10,
                          color: 'var(--mh-danger-bright, #f87171)',
                        }}
                      >
                        🚨 PSMF: EA &lt;20 (Blackburn) → FFM loss неизбежен даже с 2.8г/кг белка. EA {ea.ea} — срочно
                        +300ккал. {ea.ea < 15 && 'EA <15 — критично!'}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
          {mode === 'alcohol' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      alcohol.kcal > 0 ? 'rgba(var(--mh-orange-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${alcohol.kcal > 0 ? 'rgba(var(--mh-orange-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: alcohol.kcal > 0 ? 'var(--mh-orange, #f97316)' : 'rgba(var(--mh-text-rgb), 0.55)',
                    }}
                  >
                    {alcoholG != null ? `${alcoholG}г этанола` : 'алкоголь не указан'}
                  </div>
                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 900,
                      color: alcohol.kcal > 0 ? 'var(--mh-orange, #f97316)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {alcoholG != null ? (
                      <>
                        {alcohol.kcal}
                        <span style={{ fontSize: 10 }}> ккал</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {alcoholG != null
                      ? `7.1ккал/г · TEF ${alcohol.tef}ккал · блок жира ${alcohol.fatOxidationBlockedPct}%`
                      : 'Г/сут этанола — пусто значит «не задано», а не «не пью»'}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  {alcoholG != null
                    ? alcohol.note
                    : 'Введи дозу этанола (г/сут), чтобы увидеть ккал, TEF и блок окисления жира. Пока доза не введена, совет по алкоголю не выдаётся.'}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    {alcoholG != null ? `~${alcohol.stepsEq} шагов компенсируют. ` : ''}Алкоголь подавляет MPS и сон.
                    Введи дозу здесь или в HPA-блоке.
                  </span>
                  <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                    <PopupNumber
                      label="Алкоголь, г"
                      value={alcoholG}
                      min={0}
                      max={200}
                      onChange={setAlcoholG}
                      zeroIsValue
                    />
                  </div>
                </div>
              </div>
              {alcohol.kcal > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-orange-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-orange-rgb), 0.18)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  🥃 {alcohol.kcal} ккал спирта — это <b>приём сверх плана</b>, а не расход: в КБЖУ дневная цель их не
                  содержит (в TEF учтён только расход на переваривание ~{alcohol.tef} ккал). Пьёшь — добавь{' '}
                  {alcohol.kcal} ккал к дню или убери ~{Math.round(alcohol.kcal / 4)}г углеводов. Жир блок{' '}
                  {alcohol.fatOxidationBlockedPct}% ~3ч — не планируй тренировку сразу после.
                </div>
              )}
              {alcoholG != null && alcoholG > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 10,
                    lineHeight: 1.45,
                    background:
                      alcoholChronic.risk === 'high'
                        ? 'rgba(var(--mh-danger-rgb), 0.08)'
                        : 'rgba(var(--mh-warning-rgb), 0.06)',
                    border: `1px solid ${alcoholChronic.risk === 'high' ? 'rgba(var(--mh-danger-rgb), 0.18)' : 'rgba(var(--mh-warning-rgb), 0.16)'}`,
                    color:
                      alcoholChronic.risk === 'high'
                        ? 'var(--mh-danger-bright, #f87171)'
                        : 'var(--mh-warning-bright, #fbbf24)',
                  }}
                >
                  📅{' '}
                  {alcoholChronic.known
                    ? `Хроника: ${alcoholChronic.unitsPerWeek} units/нед (${Math.round(alcoholG * alcoholDays)}г за неделю) · ${alcoholChronic.note}`
                    : `Хроника: — · ${alcoholChronic.note}`}
                  {alcoholDays <= 0 && (
                    <div style={{ marginTop: 4, color: 'var(--mh-text, #fff)' }}>
                      Укажи «Дней/нед с алко» в HPA-блоке — иначе недельная доза и риск не считаются.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {mode === 'protein' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'rgba(var(--mh-lime-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-lime-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-lime, #84cc16)' }}>
                    {proteinMeals} приема · {proteinPro.perMeal}г/приём · DIAAS {proteinPro.diaas}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--mh-lime, #84cc16)' }}>
                    {proteinPro.leucinePerMeal}
                    <span style={{ fontSize: 10 }}>г leuc</span>
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color:
                        proteinPro.leucinePerMeal >= 2.5 ? 'var(--mh-success, #22c55e)' : 'var(--mh-warning, #f59e0b)',
                    }}
                  >
                    {proteinPro.leucinePerMeal >= 2.5 ? '✓ MPS порог 2.5г достигнут' : '⚠ <2.5г — добавь прием'}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  <b style={{ color: 'var(--mh-lime, #84cc16)' }}>
                    Morton 2018 · Schoenfeld/Aragon · Res 2012 · DIAAS FAO:
                  </b>{' '}
                  {proteinPro.note}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.65)' }}>
                    Всего {onAAS ? kbju.aas.p : kbju.nat.p}г → {proteinMeals}×{proteinPro.perMeal}г (
                    {proteinPro.perMealGPerKg}г/кг{' '}
                    {proteinPro.perMealGPerKg > proteinPro.ceiling ? `⚠>${proteinPro.ceiling}` : ''} · pre-sleep{' '}
                    {proteinPro.preSleepG}г казеин +0.22кг LBM · Креатин {creatineUse ? 'да (1я нед +300мл)' : 'нет'}.
                  </span>
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {([3, 4, 5, 6] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setProteinMeals(n)}
                        style={{
                          padding: '8px 12px',
                          minHeight: 44,
                          borderRadius: 10,
                          border:
                            proteinMeals === n
                              ? '1px solid var(--mh-lime, #84cc16)'
                              : '1px solid rgba(var(--mh-text-rgb), 0.08)',
                          background:
                            proteinMeals === n ? 'rgba(var(--mh-lime-rgb), 0.12)' : 'rgba(var(--mh-text-rgb), 0.03)',
                          color: proteinMeals === n ? 'var(--mh-lime, #84cc16)' : 'var(--mh-text, #fff)',
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {n}×{Math.round((onAAS ? kbju.aas.p : kbju.nat.p) / n)}г
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Train day: {kbju.periodization.trainDay.kcal}ккал Б{kbju.periodization.trainDay.p} Ж
                  {kbju.periodization.trainDay.f} У{kbju.periodization.trainDay.c}
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Rest day: {kbju.periodization.restDay.kcal}ккал Б{kbju.periodization.restDay.p} Ж
                  {kbju.periodization.restDay.f} У{kbju.periodization.restDay.c}
                </div>
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '7px 10px',
                }}
              >
                💡 {kbju.carbTiming} · Клетчатка {kbju.fiber.nat}г (soluble {fiberSplit.soluble} + insoluble{' '}
                {fiberSplit.insoluble} IoM) · TEF {kbju.tefNat}ккал перс. (P25% C7% F3%) · LBM save {lbmPres.pct}%
                (белок {(kbju.nat.lean > 0 ? kbju.nat.p / kbju.nat.lean : kbju.nat.protPerKg).toFixed(1)}г/кг lean){' '}
                {lbmPres.note}
              </div>
            </div>
          )}
          {mode === 'maintenance' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      maintenance?.confidence === 'high'
                        ? 'rgba(var(--mh-success-rgb), 0.08)'
                        : maintenance?.confidence === 'medium'
                          ? 'rgba(var(--mh-yellow-rgb), 0.08)'
                          : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${maintenance?.confidence === 'high' ? 'rgba(var(--mh-success-rgb), 0.18)' : maintenance?.confidence === 'medium' ? 'rgba(var(--mh-yellow-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    TDEE finder: окно {maintenance?.days ?? '—'}д · R2 {maintenance?.r2 ?? '—'} ·{' '}
                    {maintenance?.confidence ?? 'нет данных'}
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: maintenance?.tdee ? 'var(--mh-yellow, #eab308)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {maintenance?.tdee || '—'}
                    <span style={{ fontSize: 10 }}>ккал</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {maintenance?.note ??
                      (diaryAvgKcal
                        ? 'Нужно ≥7 взвешиваний'
                        : 'Нужен дневник питания: без факта ккал TDEE из веса не выводится')}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  <b style={{ color: 'var(--mh-yellow, #eab308)' }}>Цель Hall 2011 density + AT + Helms caps:</b>{' '}
                  {goalV2?.note ?? 'Введи цель вес в антропометрии'}
                  <br />
                  {goalV2 && (
                    <span>
                      Дней ~{goalV2.days} ({goalV2.weeks}нед) при {goalV2.kcalDiff > 0 ? '+' : ''}
                      {goalV2.kcalDiff}ккал/сут · {goalV2.model} ·{' '}
                      {maintenance ? `AT −${maintenance.atKcal}ккал` : 'AT — (нужен finder: ≥7 взвешиваний + дневник)'}.
                    </span>
                  )}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    История {weightHistory.length} точек · {weightHistory.length >= 7 ? 'достаточно' : 'нужно ≥7'} ·
                    плотность {maintenance?.density ?? '—'}ккал/кг · DLW ±12% {stepsCalc.dlwBand.low}-
                    {stepsCalc.dlwBand.high}
                  </span>
                  <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                    <MhNum
                      label="Цель вес"
                      value={targetWeight}
                      min={35}
                      max={250}
                      suffix=" кг"
                      optional
                      onChange={setTargetWeight}
                    />
                  </div>
                </div>
              </div>
              {!diaryAvgKcal && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-yellow-rgb), 0.06)',
                    border: '1px solid rgba(var(--mh-yellow-rgb), 0.16)',
                    fontSize: 10,
                    color: 'var(--mh-yellow, #eab308)',
                    lineHeight: 1.45,
                  }}
                >
                  📓 Finder = вес + <b>факт</b> еды. Дневник пуст (0 дней), поэтому число не считается: цель из плана —
                  это не «сколько вы ели», и подставлять её значило бы выдать план за измерение. Заполни ≥7 дней в
                  «Дневнике питания» — и TDEE посчитается от реального тренда веса.
                </div>
              )}
              {emaChartModel ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'rgba(var(--mh-text-rgb), 0.55)',
                      textTransform: 'uppercase',
                      marginBottom: 6,
                    }}
                  >
                    📈 Динамика 28д · вес + EMA + ккал vs TDEE
                  </div>
                  <MhEmaChart
                    ema={emaChartModel.ema}
                    raw={emaChartModel.raw}
                    intakeByDate={emaChartModel.byDate}
                    tdee={emaChartModel.tdee}
                  />
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10,
                      color: 'rgba(var(--mh-text-rgb), 0.35)',
                      marginTop: 4,
                    }}
                  >
                    <span>● факт · — EMA</span>
                    <span>бары — ккал (зелёные ±10% TDEE)</span>
                  </div>
                </div>
              ) : (
                weightHistory.length >= 3 && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(var(--mh-text-rgb), 0.03)',
                      border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: 'rgba(var(--mh-text-rgb), 0.55)',
                        textTransform: 'uppercase',
                        marginBottom: 6,
                      }}
                    >
                      Вес 14д · {weightHistory.length} точек
                    </div>
                    <div style={{ display: 'flex', gap: 3, alignItems: 'end', height: 38 }}>
                      {weightHistory.slice(-14).map((p, i) => {
                        const min = Math.min(...weightHistory.slice(-14).map((x) => x.kg)),
                          max = Math.max(...weightHistory.slice(-14).map((x) => x.kg)),
                          range = Math.max(1, max - min);
                        const h = 6 + ((p.kg - min) / range) * 30;
                        return (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              height: h,
                              borderRadius: 3,
                              background:
                                i === weightHistory.slice(-14).length - 1
                                  ? 'var(--mh-yellow, #eab308)'
                                  : 'rgba(var(--mh-yellow-rgb), 0.45)',
                              border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                            }}
                            title={`${p.date} ${p.kg}кг`}
                          />
                        );
                      })}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        color: 'rgba(var(--mh-text-rgb), 0.35)',
                        marginTop: 4,
                      }}
                    >
                      <span>{weightHistory[0]?.date.slice(5)}</span>
                      <span>{weightHistory[weightHistory.length - 1]?.date.slice(5)}</span>
                    </div>
                  </div>
                )
              )}
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '7px 10px',
                }}
              >
                💡 Hall density p*9400+(1-p)*1800 (Forbes p via BF) — 7700 фикс ошибка 45% у сухих. AT Trexler −10-15%
                при {'>'}3нед дефиците. DLW Westerterp ±12%.
              </div>
            </div>
          )}
          {mode === 'neat' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'rgba(var(--mh-teal-rgb), 0.08)',
                    border: '1px solid rgba(var(--mh-teal-rgb), 0.18)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-teal, #14b8a6)' }}>
                    NEATpro сегодня · Levine 2002 +{' '}
                    {profession === 'auto'
                      ? `база «бытовая ${activityLevel}»`
                      : `профессия ${profession} ${PROFESSION_PAL[profession]}`}
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--mh-teal, #14b8a6)' }}>
                    {neatPro.total}
                    <span style={{ fontSize: 10 }}>ккал</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    база {neatPro.profession} +{neatPro.standing} стоя +{neatPro.fidget >= 0 ? '+' : ''}
                    {neatPro.fidget} fidget +{neatPro.walking} ходьба
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  {neatPro.note}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    NEAT объясняет плато сушки: +2ч стоя = +80ккал, +2000 шагов +80ккал. PAL 1.40-1.95 включает.
                  </span>
                  <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                    <div
                      style={{
                        flex: 1,
                        padding: 6,
                        borderRadius: 8,
                        background: 'rgba(var(--mh-text-rgb), 0.03)',
                        border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                        textAlign: 'center',
                        fontSize: 10,
                        color: 'var(--mh-text, #fff)',
                      }}
                    >
                      стоя
                      <br />
                      <b style={{ color: 'var(--mh-teal, #14b8a6)' }}>{neatPro.standing}</b>
                    </div>
                    <div
                      style={{
                        flex: 1,
                        padding: 6,
                        borderRadius: 8,
                        background: 'rgba(var(--mh-text-rgb), 0.03)',
                        border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                        textAlign: 'center',
                        fontSize: 10,
                        color: 'var(--mh-text, #fff)',
                      }}
                    >
                      fidget
                      <br />
                      <b style={{ color: 'var(--mh-teal, #14b8a6)' }}>{neatPro.fidget}</b>
                    </div>
                    <div
                      style={{
                        flex: 1,
                        padding: 6,
                        borderRadius: 8,
                        background: 'rgba(var(--mh-text-rgb), 0.03)',
                        border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                        textAlign: 'center',
                        fontSize: 10,
                        color: 'var(--mh-text, #fff)',
                      }}
                    >
                      ходьба
                      <br />
                      <b style={{ color: 'var(--mh-teal, #14b8a6)' }}>{neatPro.walking}</b>
                    </div>
                  </div>
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-teal-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-teal-rgb), 0.12)',
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                }}
              >
                Levine NEAT 350-700ккал диапазон — главный скрытый фактор TDEE. Добавь 1ч стоя + 3000 шагов = +160ккал
                без кардио.
              </div>
            </div>
          )}
          {mode === 'at' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      at.tier === 'severe'
                        ? 'rgba(var(--mh-danger-rgb), 0.08)'
                        : at.tier === 'moderate'
                          ? 'rgba(var(--mh-warning-rgb), 0.08)'
                          : at.tier === 'mild'
                            ? 'rgba(var(--mh-yellow-rgb), 0.08)'
                            : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${at.tier === 'severe' ? 'rgba(var(--mh-danger-rgb), 0.18)' : at.tier === 'moderate' ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color:
                        !at.known || at.tier === 'none'
                          ? 'rgba(var(--mh-text-rgb), 0.55)'
                          : at.tier === 'severe'
                            ? 'var(--mh-danger, #ef4444)'
                            : 'var(--mh-warning, #f59e0b)',
                    }}
                  >
                    AT {at.known ? at.tierLabel : '—'} · Trexler 2014
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color:
                        at.tier === 'severe'
                          ? 'var(--mh-danger, #ef4444)'
                          : at.tier === 'moderate'
                            ? 'var(--mh-warning, #f59e0b)'
                            : at.tier === 'mild'
                              ? 'var(--mh-yellow, #eab308)'
                              : 'var(--mh-text, #fff)',
                    }}
                  >
                    {at.known ? (
                      <>
                        −{at.atKcal}
                        <span style={{ fontSize: 10 }}>ккал</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    RMR pred {at.rmrPred}
                    {at.known ? ` → meas ~${at.rmrMeasEst}` : ''} · {at.note}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  <b style={{ color: 'var(--mh-orange, #f97316)' }}>Reverse-auto — MATADOR Byrne 2017</b>
                  <br />
                  старт {diaryAvgKcal ?? kbju.nat.kcal}ккал ({diaryAvgKcal ? 'дневник' : 'цель плана'}) · шаг по trend (
                  {adaptiveV3 ? `тренд ${adaptiveV3.trend}кг/нед` : 'нет trend'}) до{' '}
                  {reverseAuto[reverseAuto.length - 1]?.kcal ?? stepsCalc.tdeeNat}ккал
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    После дефицита TDEE подавлен 10-15% 4-8нед. Резкий +500 = откат жира.
                  </span>
                  <div style={{ marginTop: 6, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {reverseAuto.slice(0, 6).map((s) => (
                      <span
                        key={s.week}
                        style={{
                          padding: '4px 8px',
                          borderRadius: 8,
                          background: 'rgba(var(--mh-orange-rgb), 0.08)',
                          border: '1px solid rgba(var(--mh-orange-rgb), 0.18)',
                          fontSize: 10,
                          color: 'var(--mh-orange, #f97316)',
                        }}
                      >
                        нед {s.week}: {s.kcal}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                }}
              >
                AT = RMR_измер − RMR_предск. Дефицит 500ккал {'>'}3нед → −80-120ккал (Trexler). Byrne MATADOR:
                интервальность сохраняет RMR лучше continuous.
              </div>
            </div>
          )}
          {mode === 'thyroid' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      thyroid.mult !== 1 ? 'rgba(var(--mh-violet-strong-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${thyroid.mult !== 1 ? 'rgba(var(--mh-violet-strong-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-violet-strong, #8b5cf6)' }}>
                    Thyroid · Kim 2014 · FT4 12-22{thyroid.known ? '' : ' · нет данных'}
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: !thyroid.known
                        ? 'rgba(var(--mh-text-rgb), 0.45)'
                        : thyroid.mult === 1
                          ? 'var(--mh-text, #fff)'
                          : thyroid.mult < 1
                            ? 'var(--mh-warning, #f59e0b)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {thyroid.known ? `×${thyroid.mult.toFixed(2)}` : '—'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {thyroid.note} · BMR {kbju.bmr} ({bmrMethodLabel(kbju.nat.method)})
                  </div>
                </div>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background:
                      homa.zone === 'ir'
                        ? 'rgba(var(--mh-danger-rgb), 0.08)'
                        : homa.zone === 'attention'
                          ? 'rgba(var(--mh-warning-rgb), 0.08)'
                          : homa.zone === 'optimal'
                            ? 'rgba(var(--mh-success-rgb), 0.08)'
                            : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${homa.zone === 'ir' ? 'rgba(var(--mh-danger-rgb), 0.18)' : homa.zone === 'attention' ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color:
                        homa.zone === 'ir'
                          ? 'var(--mh-danger, #ef4444)'
                          : homa.zone === 'attention'
                            ? 'var(--mh-warning, #f59e0b)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    HOMA-IR · Wallace 2004
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color:
                        homa.zone === 'ir'
                          ? 'var(--mh-danger, #ef4444)'
                          : homa.zone === 'attention'
                            ? 'var(--mh-warning, #f59e0b)'
                            : homa.zone === 'optimal'
                              ? 'var(--mh-success, #22c55e)'
                              : 'var(--mh-text, #fff)',
                    }}
                  >
                    {homa.homa ?? '—'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>{homa.note}</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background:
                      lipid && lipid.ldlDelta > 10
                        ? 'rgba(var(--mh-danger-rgb), 0.08)'
                        : lipid
                          ? 'rgba(var(--mh-success-rgb), 0.06)'
                          : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${lipid && lipid.ldlDelta > 10 ? 'rgba(var(--mh-danger-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: lipid && lipid.ldlDelta > 10 ? 'var(--mh-danger, #ef4444)' : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    Lipid · Mensink 2003
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 900,
                      color: lipid && lipid.ldlDelta > 10 ? 'var(--mh-danger, #ef4444)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {lipid ? `${lipid.ldlDelta > 0 ? '+' : ''}${lipid.ldlDelta} LDL` : '—'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    Введи SFA и клетчатку в шаге 1 → «Замеры и состав тела»
                  </div>
                </div>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background:
                      fli != null && fli >= 60
                        ? 'rgba(var(--mh-danger-rgb), 0.08)'
                        : fli != null && fli >= 30
                          ? 'rgba(var(--mh-warning-rgb), 0.08)'
                          : fli != null
                            ? 'rgba(var(--mh-success-rgb), 0.06)'
                            : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${fli != null && fli >= 60 ? 'rgba(var(--mh-danger-rgb), 0.18)' : fli != null && fli >= 30 ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color:
                        fli != null && fli >= 60
                          ? 'var(--mh-danger, #ef4444)'
                          : fli != null && fli >= 30
                            ? 'var(--mh-warning, #f59e0b)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    FLI · Bedogni 2006 · {fli != null ? `${fli}%` : '—'}
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 900,
                      color:
                        fli == null
                          ? 'var(--mh-text, #fff)'
                          : fli >= 60
                            ? 'var(--mh-danger, #ef4444)'
                            : fli >= 30
                              ? 'var(--mh-warning, #f59e0b)'
                              : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {fli == null ? '—' : fli < 30 ? 'Нет стеатоза' : fli >= 60 ? 'Стеатоз' : 'Серая зона'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {fli == null
                      ? 'Введи waist/TG/GGT'
                      : fli < 30
                        ? 'Исключает NAFLD (&lt;30)'
                        : fli >= 60
                          ? 'Подтверждает ≥60'
                          : '30-60 серая зона'}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 10,
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: psmf.risk
                      ? 'rgba(var(--mh-danger-rgb), 0.10)'
                      : psmf.known
                        ? 'rgba(var(--mh-success-rgb), 0.08)'
                        : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: psmf.risk
                      ? 'var(--mh-danger, #ef4444)'
                      : psmf.known
                        ? 'var(--mh-success, #22c55e)'
                        : 'rgba(var(--mh-text-rgb), 0.6)',
                  }}
                >
                  {psmf.note}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    color: menstrual.known ? 'var(--mh-text, #fff)' : 'rgba(var(--mh-text-rgb), 0.6)',
                  }}
                >
                  Menstrual: {menstrual.note}
                </span>
              </div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(var(--mh-violet-strong-rgb), 0.06)',
                  border: '1px solid rgba(var(--mh-violet-strong-rgb), 0.12)',
                  fontSize: 10,
                  color: 'var(--mh-text, #fff)',
                  lineHeight: 1.4,
                }}
              >
                Thyroid Kim 1 pmol FT4 ≈ +2.2% BMR. HOMA-IR &lt;1.4 оптимально · Mensink 10г SFA +12 LDL / 10г fiber −5
                · FLI Bedogni &lt;30 нет стеатоза &gt;60 стеатоз · PSMF Blackburn EA&lt;15 · Mens+ FLI требуют лабы.
              </div>
            </div>
          )}
          {mode === 'sweat' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: sweatV2 ? 'rgba(var(--mh-cyan-rgb), 0.08)' : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${sweatV2 ? 'rgba(var(--mh-cyan-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--mh-cyan, #06b6d4)' }}>
                    Пот-тест V2 — rate{sweatV2 && !sweatV2.measured ? ' (оценка)' : ''}
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: sweatV2 ? 'var(--mh-cyan, #06b6d4)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {sweatV2 ? `${sweatV2.rateLPerH.toFixed(2)} л/ч` : '—'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {sweatV2
                      ? `${sweatV2.totalLossMl}мл за ${sweatHours}ч · Na ${sweatV2.elect.sodiumMg}мг`
                      : '(до-после+выпито)/часы'}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.5,
                  }}
                >
                  {sweatV2
                    ? sweatV2.plan.note
                    : 'Введи вес до/после + выпито. 1кг =1л пота. Тестируй в условиях гонки.'}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    {sweatV2?.rangeNote ?? 'Baker avg Na 900мг/л (200-1800 индивид.)'} · BHI-топ:{' '}
                    {beverageV2
                      .slice(0, 2)
                      .map((b) => b.name)
                      .join(', ')}
                  </span>
                  {sweatV2?.plan.hyponatremiaRisk && (
                    <span style={{ display: 'block', color: 'var(--mh-danger, #ef4444)', marginTop: 4 }}>
                      ⚠ Гипонатриемия — добавь Na 500-700мг/л
                    </span>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Pre
                  <br />
                  <b style={{ color: 'var(--mh-cyan, #06b6d4)' }}>{sweatV2?.plan.preMl ?? '—'}мл</b>
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  During
                  <br />
                  <b style={{ color: 'var(--mh-cyan, #06b6d4)' }}>{sweatV2?.plan.duringMlPerH ?? '—'}мл/ч</b>
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Post
                  <br />
                  <b style={{ color: 'var(--mh-cyan, #06b6d4)' }}>{sweatV2?.plan.postMl ?? '—'}мл</b> ·{' '}
                  {sweatV2?.plan.bottles05 ?? '—'}
                  ×0.5л
                </div>
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.55)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '7px 10px',
                }}
              >
                💡 Baker 2017 — главный источник потерь Na. Введи свой Na 900мг/л (измерь полоской). Влажность и жара
                уже учтены в воде выше.
              </div>
            </div>
          )}
          {mode === 'mets' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: mets.hasMetS
                      ? 'rgba(var(--mh-danger-rgb), 0.08)'
                      : metsChecked < 5
                        ? 'rgba(var(--mh-text-rgb), 0.03)'
                        : 'rgba(var(--mh-success-rgb), 0.08)',
                    border: `1px solid ${mets.hasMetS ? 'rgba(var(--mh-danger-rgb), 0.18)' : metsChecked < 5 ? 'rgba(var(--mh-text-rgb), 0.06)' : 'rgba(var(--mh-success-rgb), 0.18)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: mets.hasMetS
                        ? 'var(--mh-danger, #ef4444)'
                        : metsChecked < 5
                          ? 'var(--mh-slate, #94a3b8)'
                          : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    MetS ATP III · {mets.hasMetS ? `${mets.score}/5` : `проверено ${metsChecked}/5`}
                  </div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color: mets.hasMetS
                        ? 'var(--mh-danger, #ef4444)'
                        : metsChecked < 5
                          ? 'var(--mh-text, #fff)'
                          : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {mets.hasMetS ? 'MetS' : metsChecked < 5 ? 'Мало данных' : 'Нет MetS'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>
                    {mets.criteria.join(', ') || 'критериев 0'} ·{' '}
                    {metsChecked < 5 ? 'нужны талия, ТГ, ЛПВП, АД и глюкоза — пустые не считаются «нормой»' : mets.note}
                  </div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.35,
                  }}
                >
                  WHtR {whtr ? whtr.toFixed(3) : '—'} {whtr && whtr >= 0.5 ? '⚠ ≥0.5' : ''} · ABSI{' '}
                  {absi ? absi.toFixed(3) : '—'} · BAI {bai ?? '—'}
                  <br />
                  TyG {tyg ?? '—'} {tyg && tyg >= 8.8 ? '⚠ IR' : ''} · FIB-4 {fib4 ?? '—'}{' '}
                  {fib4 && fib4 >= 1.3 ? (fib4 > 2.67 ? '⚠ высок' : '⚠') : ''} · QUICKI {quicki ?? '—'}{' '}
                  {quicki && quicki < 0.33 ? '⚠' : ''}
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    ATP III ≥3/5 = MetS. TyG =ln(TG×Gluc/2) ≥8.8 IR. FIB-4 &lt;1.30 низкий &gt;2.67 высокий.
                  </span>
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    {IR_MARKERS_SHARED_INPUT_NOTE}.
                  </span>
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  TyG
                  <br />
                  <b style={{ color: tyg && tyg >= 8.8 ? 'var(--mh-danger, #ef4444)' : 'var(--mh-success, #22c55e)' }}>
                    {tyg ?? '—'}
                  </b>
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  FIB-4
                  <br />
                  <b
                    style={{
                      color:
                        fib4 && fib4 > 2
                          ? 'var(--mh-danger, #ef4444)'
                          : fib4 && fib4 > 1.3
                            ? 'var(--mh-warning, #f59e0b)'
                            : 'var(--mh-success, #22c55e)',
                    }}
                  >
                    {fib4 ?? '—'}
                  </b>{' '}
                  · APRI {apri ?? '—'}
                </div>
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '7px 10px',
                }}
              >
                Введи waist/TG/HDL/АД/глюкозу — автоматический MetS. Для FIB-4 нужны AST/ALT/тромбоциты (из лаб). Связан
                с FLI выше.
              </div>
            </div>
          )}
          {mode === 'break' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: refeedNeed.needed
                      ? 'rgba(var(--mh-warning-rgb), 0.08)'
                      : 'rgba(var(--mh-text-rgb), 0.03)',
                    border: `1px solid ${refeedNeed.needed ? 'rgba(var(--mh-warning-rgb), 0.18)' : 'rgba(var(--mh-text-rgb), 0.06)'}`,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: refeedNeed.needed ? 'var(--mh-warning, #f59e0b)' : 'rgba(var(--mh-text-rgb), 0.55)',
                    }}
                  >
                    Refeed — лептин/T3
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 900,
                      color: refeedNeed.needed ? 'var(--mh-warning, #f59e0b)' : 'var(--mh-text, #fff)',
                    }}
                  >
                    {refeedNeed.needed
                      ? `+${refeedNeed.carbBoostPct}% углей`
                      : refeedNeed.known
                        ? 'Не нужен'
                        : 'Нужны данные'}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-text, #fff)' }}>{refeedNeed.note}</div>
                </div>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                    lineHeight: 1.4,
                  }}
                >
                  Diet break (Trexler/Helms): 2 нед на поддержании каждые 6 нед дефицита — лептин/T3 и соблюдение;
                  MATADOR (Byrne 2018) показал, что брейки не мешают результату (RMR сохраняется лучше continuous).
                  <br />
                  <span style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.55)' }}>
                    {dietBreakPlan && goalV2
                      ? `Цель ${targetWeight}кг → ${goalV2.deficitWeeks} нед дефицита + ${goalV2.breaks}×${goalV2.breakWeeks} нед брейка = ${dietBreakPlan.length} нед (срок цели ${goalV2.weeks} нед).`
                      : goalV2 && goalV2.deficitWeeks > 0
                        ? `Цель ${targetWeight}кг → ${goalV2.deficitWeeks} нед дефицита; срок короче 6 нед — брейк не нужен (${goalV2.weeks} нед).`
                        : 'Введи цель вес в антропометрии — посчитаю календарь.'}
                  </span>
                  {dietBreakPlan && (
                    <div style={{ marginTop: 6, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {dietBreakPlan.slice(0, 12).map((p, i) => (
                        <span
                          key={i}
                          style={{
                            padding: '3px 6px',
                            borderRadius: 6,
                            background:
                              p.phase === 'deficit'
                                ? 'rgba(var(--mh-danger-rgb), 0.10)'
                                : 'rgba(var(--mh-success-rgb), 0.10)',
                            border: `1px solid ${p.phase === 'deficit' ? 'rgba(var(--mh-danger-rgb), 0.18)' : 'rgba(var(--mh-success-rgb), 0.18)'}`,
                            fontSize: 10,
                            color:
                              p.phase === 'deficit' ? 'var(--mh-danger-bright, #f87171)' : 'var(--mh-success, #22c55e)',
                          }}
                        >
                          {p.week}:{p.phase === 'deficit' ? '−' : '○'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Недель в дефиците
                  <br />
                  <b style={{ color: 'var(--mh-violet-strong, #8b5cf6)' }}>{weeksInDeficit ?? '—'}</b>
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                    textAlign: 'center',
                    fontSize: 10,
                    color: 'var(--mh-text, #fff)',
                  }}
                >
                  Caffeine curve
                  <br />
                  {caffeineKnown ? (
                    (caffeineMg ?? 0) > 0 ? (
                      <>
                        <b style={{ color: 'var(--mh-violet-strong, #8b5cf6)' }}>{caffeineCurve.remainingMg}мг</b> · HL
                        5ч · cut-off {caffeineCurve.sleepCutoffH}ч
                      </>
                    ) : (
                      <>
                        <b style={{ color: 'var(--mh-violet-strong, #8b5cf6)' }}>0мг</b> · кофеина нет
                      </>
                    )
                  ) : (
                    <>
                      <b style={{ color: 'var(--mh-violet-strong, #8b5cf6)' }}>—</b> · введи мг/сут
                    </>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: 'rgba(var(--mh-text-rgb), 0.55)',
                      textTransform: 'uppercase',
                      marginBottom: 4,
                    }}
                  >
                    Carb-load (Breno 10-12г/кг)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <PopupNumber label="Дней" value={carbLoadDays} min={1} max={3} onChange={setCarbLoadDays} />
                    <PopupNumber label="г/кг" value={carbGPerKg} min={6} max={12} step={0.5} onChange={setCarbGPerKg} />
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-success, #22c55e)', marginTop: 4 }}>
                    {carbLoad.dailyG}г/сут · всего {carbLoad.totalCarbG}г
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)', marginTop: 2, lineHeight: 1.35 }}>
                    {carbLoad.caveat}
                  </div>
                </div>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(var(--mh-text-rgb), 0.03)',
                    border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: 'rgba(var(--mh-text-rgb), 0.55)',
                      textTransform: 'uppercase',
                      marginBottom: 4,
                    }}
                  >
                    Sodium-load
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <PopupNumber label="Дней" value={sodiumLoadDays} min={1} max={3} onChange={setSodiumLoadDays} />
                    <PopupNumber
                      label="Na г/сут"
                      value={sodiumGPerDay}
                      min={3}
                      max={7}
                      step={0.5}
                      onChange={setSodiumGPerDay}
                    />
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--mh-warning, #f59e0b)', marginTop: 4 }}>
                    {sodiumLoad.dailyG}г/сут · всего {sodiumLoad.totalSodiumG}г
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.5)', marginTop: 2, lineHeight: 1.35 }}>
                    {sodiumLoad.caveat}
                  </div>
                  {/* персональный флаг: общая оговорка + известные АД/HCT этого человека */}
                  {((systolic != null && systolic >= 140) || (diastolic != null && diastolic >= 90)) && (
                    <div style={{ fontSize: 10, color: 'var(--mh-danger, #ef4444)', marginTop: 3, lineHeight: 1.35 }}>
                      ⚠ Твоё АД {systolic ?? '—'}/{diastolic ?? '—'} — Na-загрузка не для тебя (ESC: ≥140/90), сначала
                      врач.
                    </div>
                  )}
                  {hematology.hct != null && hematology.hct > 51 && (
                    <div style={{ fontSize: 10, color: 'var(--mh-danger, #ef4444)', marginTop: 3, lineHeight: 1.35 }}>
                      ⚠ Твой HCT {hematology.hct}% — при сгущении Na-загрузка добавляет риск тромбоза, не делай.
                    </div>
                  )}
                </div>
              </div>
              <div style={{ marginTop: 6, display: 'flex', gap: 4, alignItems: 'center', height: 18 }}>
                {[0, 2, 4, 6, 8, 10, 12, 16, 20, 24].map((h) => {
                  const mg = caffeineMg ?? 0;
                  const c = Math.round(mg * Math.pow(0.5, h / 5));
                  const hh = mg > 0 ? Math.max(4, Math.min(24, (c / Math.max(1, mg)) * 24)) : 4;
                  return (
                    <div
                      key={h}
                      style={{
                        flex: 1,
                        height: hh,
                        borderRadius: 3,
                        background:
                          mg > 0
                            ? h <= caffeineHoursSince
                              ? 'var(--mh-violet-strong, #8b5cf6)'
                              : 'rgba(var(--mh-violet-strong-rgb), 0.25)'
                            : 'rgba(var(--mh-text-rgb), 0.06)',
                        border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                      }}
                      title={mg > 0 ? `${h}ч: ${c}мг` : `${h}ч: кофеин не задан`}
                    />
                  );
                })}
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.35)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>0ч</span>
                <span>{caffeineKnown ? `${caffeineHoursSince}ч сейчас` : '—'}</span>
                <span>24ч</span>
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 10,
                  color: 'rgba(var(--mh-text-rgb), 0.45)',
                  background: 'rgba(var(--mh-text-rgb), 0.03)',
                  border: '1px solid rgba(var(--mh-text-rgb), 0.06)',
                  borderRadius: 8,
                  padding: '6px 8px',
                }}
              >
                {caffeineKnown
                  ? (caffeineMg ?? 0) > 0
                    ? `${caffeineCurve.note} · Dulloo +3% TEF.`
                    : 'Кофеин 0 мг/сут — остаток/кривая не строятся, TEF 0.'
                  : 'Введи кофеин, мг/сут — покажу остаток, TEF и cut-off. Без дозы кривая не строится.'}{' '}
                Резкий +500 после дефицита = откат жира — reverse +100/7д.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Действия — выгрузить сводку одним нажатием или начать заново */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        <button
          type="button"
          className="mh-act"
          onClick={syncFromProfile}
          style={{
            minHeight: 44,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(var(--mh-success-rgb), 0.22)',
            background: 'rgba(var(--mh-success-rgb), 0.08)',
            color: 'var(--mh-success-bright, #4ade80)',
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ↻ Из профиля
        </button>
        <button
          type="button"
          className="mh-act"
          onClick={() => {
            const txt = `Метаболика Pro — ${MODE_DEFS.length} калькуляторов\nTDEE ${oneAnswer.tdee} ккал [${oneAnswer.low}–${oneAnswer.high}]\nВода ${onAAS ? water.aas : water.nat} мл\nКБЖУ ${onAAS ? kbju.aas.kcal : kbju.nat.kcal} ккал (Б${onAAS ? kbju.aas.p : kbju.nat.p} Ж${onAAS ? kbju.aas.f : kbju.nat.f} У${onAAS ? kbju.aas.c : kbju.nat.c})\nEA ${ea.ea ?? '—'} ккал/кгFFM · ${ea.zoneLabel}\nHCT ${hematology.hct ?? '—'}% · жир ${fat.current}% · FFMI ${onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}`;
            void shareOrCopyText('Метаболика Pro — сводка', txt).then((ok) =>
              showToast(ok ? 'Сводка скопирована' : txt),
            );
          }}
          style={{
            flex: 1,
            minHeight: 44,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(var(--mh-text-rgb), 0.10)',
            background: 'rgba(var(--mh-text-rgb), 0.04)',
            color: 'var(--mh-text, #fff)',
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ⎘ Копировать сводку
        </button>
        <button
          type="button"
          className="mh-act"
          onClick={() => {
            try {
              const rows: Array<[string, string]> = [
                ['TDEE', `${oneAnswer.tdee} ккал [${oneAnswer.low}–${oneAnswer.high}]`],
                ['Вода', `${onAAS ? water.aas : water.nat} мл`],
                [
                  'КБЖУ',
                  `${onAAS ? kbju.aas.kcal : kbju.nat.kcal} ккал · Б${onAAS ? kbju.aas.p : kbju.nat.p} Ж${onAAS ? kbju.aas.f : kbju.nat.f} У${onAAS ? kbju.aas.c : kbju.nat.c}`,
                ],
                ['EA', `${ea.ea ?? '—'} ккал/кгFFM · ${ea.zoneLabel}`],
                ['HCT', `${hematology.hct ?? '—'}% · ${hematology.zoneLabel}`],
                ['Состав', `${fat.current}% жира · FFMI ${onAAS ? fat.ffmiNormAdj : fat.ffmiNorm}`],
                [
                  'Stress Load',
                  `${onAAS ? cortisol.aas : cortisol.nat}/100 · ${onAAS ? cortisol.zoneLabelAAS : cortisol.zoneLabelNat}`,
                ],
                [
                  'MetS',
                  `${!mets.hasMetS && metsChecked < 5 ? 'мало данных' : `${mets.score}/5 · ${mets.hasMetS ? 'MetS' : 'норма'}`}`,
                ],
              ];
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Метаболика Pro</title><style>body{font-family:system-ui;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:6px 8px;font-size:12px}th{background:#f5f5f5;text-align:left}</style></head><body><h1>⚖️ Метаболика Pro — сводка</h1><p>Дата: ${new Date().toLocaleString('ru-RU')} · вес ${weight}кг · ${sex === 'male' ? 'муж' : 'жен'} · ${onAAS ? `ААС ${aasDose}мг/нед (EXP)` : 'натурал'}</p><table><tr><th>Показатель</th><th>Значение</th></tr>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table><p style="font-size:10px;color:#666">Формульные оценки TDEE имеют разброс и не заменяют измерение. Stress Load — эвристика. Не назначение.</p></body></html>`;
              void printPlanHtml('Метаболика Pro — сводка', html)
                .then((ok) => {
                  if (!ok) showToast('Печать недоступна в этом окне');
                })
                .catch(() => showToast('Печать недоступна в этом окне'));
            } catch {
              showToast('Печать недоступна в этом окне');
            }
          }}
          style={{
            flex: 1,
            minHeight: 44,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(var(--mh-info-rgb), 0.22)',
            background: 'rgba(var(--mh-info-rgb), 0.10)',
            color: 'var(--mh-info, #60a5fa)',
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🖨 PDF сводки
        </button>
        <button
          type="button"
          className="mh-act"
          onClick={() => {
            // Аудит 2026-11: выгрузить весь набор одной кнопкой было нельзя — JSON существовал
            // только в блоке гематокрита. Здесь уходят и входы (снапшот), и результаты, с явной
            // пометкой, что формулы — оценки. Ошибки печати больше не проглатываются.
            const payload = {
              app: 'Метаболика Pro',
              version: 'v4',
              date: localISODate(),
              exportedAt: new Date().toISOString(),
              disclaimer:
                'TDEE/BF по формулам — оценки с разбросом, не измерение. Stress Load — эвристика (не кортизол). AAS-модель экспериментальная. Не назначение.',
              inputs: snapshot,
              results: {
                tdee: {
                  kcal: oneAnswer.tdee,
                  low: oneAnswer.low,
                  high: oneAnswer.high,
                  source: oneAnswer.tdeeFromAdaptive ? 'adaptive-v3' : 'formula',
                  adaptive: adaptiveV3
                    ? {
                        tdee: adaptiveV3.tdee,
                        r2: adaptiveV3.r2,
                        confidence: adaptiveV3.confidence,
                        trendKgPerWeek: adaptiveV3.trend,
                        logDays: adaptiveV3.adherence.logDays,
                        weighIns: adaptiveV3.adherence.weighIns,
                      }
                    : null,
                },
                water: {
                  ml: onAAS ? water.aas : water.nat,
                  mlPerKg: water.iomPerKg,
                  sweatMlPerH: effectiveSweatMlPerH,
                  sweatSource: measuredSweatMlPerH != null ? 'пот-тест (измерено)' : 'среднее/поле — не замер',
                },
                macros: {
                  kcal: onAAS ? kbju.aas.kcal : kbju.nat.kcal,
                  proteinG: onAAS ? kbju.aas.p : kbju.nat.p,
                  fatG: onAAS ? kbju.aas.f : kbju.nat.f,
                  carbsG: onAAS ? kbju.aas.c : kbju.nat.c,
                },
                energyAvailability: { kcalPerKgFfm: ea.ea, zone: ea.zoneLabel, eeeKcalPerDay: ea.eee },
                bodyComposition: {
                  bodyFatPct: fat.current,
                  source: bfSource,
                  ffmiNormalized: onAAS ? fat.ffmiNormAdj : fat.ffmiNorm,
                },
                hematology: {
                  hctPct: hematology.hct,
                  zone: hematology.zoneLabel,
                  waterTargetMl: hematology.waterTargetMl,
                  iron: hematology.ironRecLabel,
                },
                stressLoad: {
                  score: onAAS ? cortisol.aas : cortisol.nat,
                  zone: onAAS ? cortisol.zoneLabelAAS : cortisol.zoneLabelNat,
                },
                metS: { score: mets.score, hasMetS: mets.hasMetS, criteria: mets.criteria },
                atRangeKcal: { low: atRange.low, high: atRange.high },
                protein: { perMealG: proteinPro.perMeal, diaas: proteinPro.diaas },
              },
              missingInputs: missing.map((m) => m.label),
              scenarios,
              hctHistory,
              donationLog,
              sweatProfiles,
              weightHistory,
              intakeSeries,
            };
            void downloadCoachFile(JSON.stringify(payload, null, 2), `metabolika-${localISODate()}.json`)
              .then((ok) => showToast(ok ? 'JSON сводки экспортирован' : 'Экспорт недоступен в этом окне'))
              .catch(() => showToast('Экспорт недоступен в этом окне'));
          }}
          style={{
            minHeight: 44,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(var(--mh-violet-rgb), 0.22)',
            background: 'rgba(var(--mh-violet-rgb), 0.10)',
            color: 'var(--mh-violet, #a78bfa)',
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ⤓ JSON
        </button>
        <button
          type="button"
          className="mh-act"
          onClick={resetAll}
          style={{
            minHeight: 44,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(var(--mh-danger-rgb), 0.22)',
            background: 'rgba(var(--mh-danger-rgb), 0.08)',
            color: 'var(--mh-danger-bright, #f87171)',
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ⟲ Сброс
        </button>
      </div>

      <details style={{ ...CARD, marginTop: 10, padding: '10px 12px' }}>
        <summary
          style={{
            fontSize: 10,
            fontWeight: 800,
            color: 'rgba(var(--mh-text-rgb), 0.78)',
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          📚 Источники и дисклеймер
        </summary>
        <div style={{ fontSize: 10, color: 'rgba(var(--mh-text-rgb), 0.45)', lineHeight: 1.5, marginTop: 6 }}>
          Источники: Mifflin-St Jeor 1990 · Cunningham 1991 · Katch-McArdle · Owen 1986 · Ten Haaf 2014 ·
          Harris-Benedict R 1984 · Henry Oxford 2005 · Livingston 2005 Frankfield · EFSA 2010 · IOM 2004 · Baker 2017
          sweat · ISSN Helms 2014 · Morton 2018 · Schoenfeld/Aragon 2018 · Res 2012 pre-sleep · Navy Hodgdon 1984 ·
          Jackson-Pollock 1978 · Durnin-Womersley 1974 · Kyle BIA 2004 · Kouri FFMI 1995 · Helms 2023 FFMI 26.2 ·
          Gabbett ACWR 2016 · Hall 2011 density · Trexler 2014 AT · Byrne MATADOR 2017 · Levine NEAT 2002 · Kim thyroid
          2014 · Loucks/Mountjoy EA 2014/2018 · Suter 1992 alcohol · ESC 2023 · ASA флеботомия · Westerterp TEF/DLW
          2004/1999 · Pontzer 2021.
          <br />
          Stress Load — эвристика E (не кортизол). AAS — experimental ⚠️ (Bhasin/Heber). EA &lt;30/25 — к врачу + DEXA.
          Не назначение.
        </div>
      </details>
    </div>
  );
};
