/** metabolic-what-if.engine.ts — R-08: what-if для «Метаболики» (16 режимов).
 *
 * Чистый пересчёт ТЕХ ЖЕ формул `metabolic-hub.engine.ts` с изменёнными входами:
 * новых порогов и формул здесь нет — только вызовы существующих функций движка.
 * Без UI-импортов, Date и Math.random; вход не мутируется; нет данных → null
 * (честный прочерк в UI), а не выдуманное число.
 */
import {
  calcBodyFat,
  calcEnergyAvailability,
  calcHematology,
  calcKBJU,
  calcLBMPreservation,
  calcSteps,
  calcStressLoad,
  calcWater,
  weeklyExerciseEnergy,
  type MetabolicInput,
} from '../metabolic-hub.engine';

/** Рычаги сценария «что если». Все поля опциональны; undefined = не менять вход. */
export interface MetabolicWhatIfOverrides {
  /** Δ веса в кг (например, +5 = «если бы я весил на 5 кг больше»). */
  weightDeltaKg?: number;
  /** Сон, ч/сут (движок Stress Load ждёт 3–11, санитизация 0–14). */
  sleepHours?: number;
  /** Субъективный стресс 1–10 (санитизация 0–10). */
  stress?: number;
  /** Шаги в сутки (влияет на PAL-надбавку 7500/10000/15000). */
  steps?: number;
  /** Этанол, г/сут (Stress Load: >30 г +5, >60 г +9). */
  alcoholG?: number;
  /** Кофеин, мг/сут (Stress Load: >300 мг +4, >600 мг +8). */
  caffeineMg?: number;
  /** Дефицит, ккал/сут (влияет на сохранение LBM по Helms; санитизация −1000…1000). */
  deficitKcal?: number;
  /** Тренировок в неделю (PAL trainAdd 0.04/день и EEE сессий). */
  trainingDays?: number;
}

/** Диапазоны рычагов для UI-степперов (совпадают с санитизацией движка, кроме UI-рамок). */
export const METABOLIC_WHAT_IF_RANGES = {
  sleepHours: { min: 4, max: 12, step: 0.5 },
  stress: { min: 0, max: 10, step: 1 },
  steps: { min: 0, max: 30000, step: 500 },
  deficitKcal: { min: -1000, max: 1000, step: 50 },
  alcoholG: { min: 0, max: 200, step: 5 },
  caffeineMg: { min: 0, max: 800, step: 25 },
  weightDeltaKg: { min: -10, max: 10, step: 0.5 },
} as const;

export type MetabolicWhatIfMetricKey =
  'tdeeKcal' | 'waterMl' | 'kcal' | 'proteinG' | 'ea' | 'stressLoad' | 'bodyFatPct' | 'lbmPreservePct' | 'hctPct';

/** Ключевые выходы существующих функций движка для одного набора входов. */
export interface WhatIfMetrics {
  /** TDEE по формуле: calcSteps(input).tdeeNat (BMR × PAL + беременность). */
  tdeeKcal: number | null;
  /** Суточная вода: calcWater(input).nat | .aas (мл/сут). */
  waterMl: number | null;
  /** Целевые калории КБЖУ: calcKBJU(input).nat | .aas .kcal. */
  kcal: number | null;
  /** Целевой белок КБЖУ, г: calcKBJU(input).nat | .aas .p. */
  proteinG: number | null;
  /** Энергодоступность EA, ккал/кг FFM: calcEnergyAvailability (приём — opts.intakeKcal ?? цель КБЖУ; null без FFM/приёма). */
  ea: number | null;
  /** Stress Load Index 0–100: calcStressLoad(input).nat | .aas. */
  stressLoad: number | null;
  /** % жира: calcBodyFat(input).current. */
  bodyFatPct: number | null;
  /** Сохранение LBM по Helms: calcLBMPreservation(...).pct (дефицит/белок/EA от того же приёма/тренировки). */
  lbmPreservePct: number | null;
  /** HCT, %: calcHematology(input).hct; без HCT в инпуте — null. */
  hctPct: number | null;
}

export interface MetabolicWhatIfItem {
  key: MetabolicWhatIfMetricKey;
  label: string;
  unit?: string;
  base: number | null;
  next: number | null;
  delta: number | null;
}

export interface MetabolicWhatIfResult {
  base: WhatIfMetrics;
  next: WhatIfMetrics;
  items: MetabolicWhatIfItem[];
}

/** Опции расчёта what-if. */
export interface MetabolicWhatIfOptions {
  /**
   * Фактический приём ккал/сут (дневник 7д) — как в хабе: `diaryAvgKcal ?? macro.kcal`.
   * undefined / null / ≤0 / нечисло → цель КБЖУ (`macro.kcal`), как до появления опции.
   */
  intakeKcal?: number | null;
}

const LIMITS = {
  weightKg: { min: 30, max: 300 },
  weightDeltaKg: { min: -10, max: 10 },
  sleepHours: { min: 0, max: 14 },
  stress: { min: 0, max: 10 },
  steps: { min: 0, max: 60000 },
  alcoholG: { min: 0, max: 300 },
  caffeineMg: { min: 0, max: 1200 },
  deficitKcal: { min: -1000, max: 1000 },
  trainingDays: { min: 0, max: 14 },
} as const;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clampNumber(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function finiteOrNull(v: number | null | undefined): number | null {
  if (!isFiniteNumber(v)) return null;
  return Math.round(v * 100) / 100;
}

function deltaOf(base: number | null, next: number | null): number | null {
  if (base == null || next == null) return null;
  const d = Math.round((next - base) * 100) / 100;
  return Number.isFinite(d) ? d : null;
}

/** Копия входа с заменёнными и санитизированными полями. Неизвестные/NaN-значения игнорируются. */
export function applyMetabolicWhatIf(input: MetabolicInput, overrides: MetabolicWhatIfOverrides = {}): MetabolicInput {
  const next: MetabolicInput = { ...input };
  const o = overrides ?? {};
  if (isFiniteNumber(o.weightDeltaKg)) {
    const delta = clampNumber(o.weightDeltaKg, LIMITS.weightDeltaKg.min, LIMITS.weightDeltaKg.max);
    const baseKg = isFiniteNumber(input.weight) && input.weight > 0 ? input.weight : 70;
    next.weight = clampNumber(baseKg + delta, LIMITS.weightKg.min, LIMITS.weightKg.max);
  }
  if (isFiniteNumber(o.sleepHours))
    next.sleepHours = clampNumber(o.sleepHours, LIMITS.sleepHours.min, LIMITS.sleepHours.max);
  if (isFiniteNumber(o.stress)) next.stress = clampNumber(o.stress, LIMITS.stress.min, LIMITS.stress.max);
  if (isFiniteNumber(o.steps)) next.steps = clampNumber(o.steps, LIMITS.steps.min, LIMITS.steps.max);
  if (isFiniteNumber(o.alcoholG)) next.alcoholG = clampNumber(o.alcoholG, LIMITS.alcoholG.min, LIMITS.alcoholG.max);
  if (isFiniteNumber(o.caffeineMg))
    next.caffeineMg = clampNumber(o.caffeineMg, LIMITS.caffeineMg.min, LIMITS.caffeineMg.max);
  if (isFiniteNumber(o.deficitKcal))
    next.deficitKcal = clampNumber(o.deficitKcal, LIMITS.deficitKcal.min, LIMITS.deficitKcal.max);
  if (isFiniteNumber(o.trainingDays)) {
    const days = clampNumber(o.trainingDays, LIMITS.trainingDays.min, LIMITS.trainingDays.max);
    next.trainingDays = days;
    // Хаб выводит trainingHours = trainingDays × 1.15 (MetabolicHub input memo): держим ту же
    // связь, иначе вода считала бы недельный пот по старым часам тренировок.
    if (isFiniteNumber(input.trainingHours)) next.trainingHours = days * 1.15;
  }
  return next;
}

/** Тот же эффективный дефицит, что в хабе: явный deficitKcal ?? max(0, TDEE − ккал КБЖУ). */
export function metabolicEffectiveDeficit(input: MetabolicInput): number {
  if (isFiniteNumber(input.deficitKcal)) return input.deficitKcal;
  const tdee = calcSteps(input).tdeeNat;
  const kcal = calcKBJU(input).nat.kcal;
  const diff = tdee - kcal;
  return isFiniteNumber(diff) && diff > 0 ? diff : 0;
}

function computeMetrics(input: MetabolicInput, intakeKcal: number | null | undefined): WhatIfMetrics {
  const steps = calcSteps(input);
  const water = calcWater(input);
  const kbju = calcKBJU(input);
  const stress = calcStressLoad(input);
  const fat = calcBodyFat(input);
  const macro = input.onAAS ? kbju.aas : kbju.nat;
  // Приём для EA/LBM — как в хабе: фактический дневник (opts.intakeKcal) ?? цель КБЖУ (macro.kcal).
  const intake = isFiniteNumber(intakeKcal) && intakeKcal > 0 ? intakeKcal : macro.kcal;
  // EEE — как в хабе: недельная энергия упражнений / 7 (calcEnergyAvailability сам ×0.85 net).
  const weekly = weeklyExerciseEnergy({
    weeklyVolumeTons: input.weeklyVolumeTons,
    trainingDays: input.trainingDays,
    cardioMin: input.cardioMin,
  });
  const eeeDaily = Math.max(0, Math.round(weekly.kcalPerWeek / 7));
  const ea = calcEnergyAvailability({
    weight: input.weight,
    bodyFat: input.bodyFat,
    height: input.height,
    lean: kbju.nat.lean,
    intakeKcal: intake,
    eeeKcal: eeeDaily,
    trainingDays: input.trainingDays,
    sex: input.sex,
  });
  const explicitDeficit = isFiniteNumber(input.deficitKcal) ? input.deficitKcal : undefined;
  const diff = steps.tdeeNat - kbju.nat.kcal;
  const effectiveDeficit = explicitDeficit ?? (isFiniteNumber(diff) && diff > 0 ? diff : 0);
  // Как в хабе: LBM-сохранение считается от белка на кг сухой массы.
  const perLeanG = kbju.nat.lean > 0 ? kbju.nat.p / kbju.nat.lean : kbju.nat.protPerKg;
  const lbm = calcLBMPreservation({
    proteinGPerKg: perLeanG,
    deficitKcal: effectiveDeficit,
    trainingDays: isFiniteNumber(input.trainingDays) ? input.trainingDays : 0,
    ea: ea.ea,
  });
  const hematology = calcHematology({
    weight: input.weight,
    hct: input.hct,
    hgb: input.hgb,
    ferritin: input.ferritin,
    gfr: input.gfr,
    waterL: input.waterL,
    ironIntakeMg: input.ironIntakeMg,
    onAAS: input.onAAS,
    aasDose: input.aasDose,
    sex: input.sex,
  });
  return {
    tdeeKcal: finiteOrNull(steps.tdeeNat),
    waterMl: finiteOrNull(input.onAAS ? water.aas : water.nat),
    kcal: finiteOrNull(macro.kcal),
    proteinG: finiteOrNull(macro.p),
    ea: finiteOrNull(ea.ea),
    stressLoad: finiteOrNull(input.onAAS ? stress.aas : stress.nat),
    bodyFatPct: finiteOrNull(fat.current),
    lbmPreservePct: finiteOrNull(lbm.pct),
    hctPct: finiteOrNull(hematology.hct),
  };
}

const ITEM_DEFS: Array<{
  key: MetabolicWhatIfMetricKey;
  label: string;
  unit: string;
  include?: (base: WhatIfMetrics, next: WhatIfMetrics) => boolean;
}> = [
  { key: 'tdeeKcal', label: 'TDEE (формула)', unit: 'ккал' },
  { key: 'waterMl', label: 'Вода', unit: 'мл' },
  { key: 'kcal', label: 'Калории цели', unit: 'ккал' },
  { key: 'proteinG', label: 'Белок цели', unit: 'г' },
  { key: 'ea', label: 'EA', unit: 'ккал/кг FFM' },
  { key: 'stressLoad', label: 'Stress Load', unit: '0–100' },
  { key: 'bodyFatPct', label: '% жира', unit: '%' },
  { key: 'lbmPreservePct', label: 'Сохранение LBM', unit: '%' },
  // HCT — входная лаба (не меняется от рычагов): показываем строку только когда HCT задан.
  { key: 'hctPct', label: 'HCT', unit: '%', include: (base, next) => base.hctPct != null || next.hctPct != null },
];

/**
 * Пересчёт метрик с изменёнными входами и Δ = next − base (null, если метрика не считается).
 * `opts.intakeKcal` — фактический приём из дневника (как в хабе); база и сценарий считаются
 * от ОДНОГО и того же приёма, потому что дневник не зависит от рычагов what-if.
 */
export function computeMetabolicWhatIf(
  input: MetabolicInput,
  overrides: MetabolicWhatIfOverrides = {},
  opts: MetabolicWhatIfOptions = {},
): MetabolicWhatIfResult {
  const intakeKcal = opts?.intakeKcal;
  const base = computeMetrics(input, intakeKcal);
  const nextInput = applyMetabolicWhatIf(input, overrides);
  const next = computeMetrics(nextInput, intakeKcal);
  const items: MetabolicWhatIfItem[] = ITEM_DEFS.filter((d) => !d.include || d.include(base, next)).map((d) => {
    const b = base[d.key];
    const n = next[d.key];
    return { key: d.key, label: d.label, unit: d.unit, base: b, next: n, delta: deltaOf(b, n) };
  });
  return { base, next, items };
}
