/**
 * planner-targets.ts — чистая функция расчёта КБЖУ-целей планировщика.
 *
 * Bug-4 fix: вынесено из IndividualPlanContext.calcTargets (useMemo с мутационной
 * цепочкой из 10+ веток) в тестируемую чистую функцию. Контракт: чистая, детерминированная,
 * один источник истины для целей. Порядок правил зафиксирован и задокументирован.
 *
 * Порядок применения правил (каждое последующее видит результат предыдущего):
 *   1. PAL + BMR/TDEE через calcNutritionV2 (fallback calcNutrition)
 *   2. Bulk surplus % (если не дефолт 10%)
 *   3. (Эпик 2) Фаза — фарма-контекст, ккал не меняет; только warning при конфликте
 *      цель-масса + фаза ПКТ/мост. Направление ккал задаёт ТОЛЬКО goal.
 *   4. AAS: +0.3 г/кг белка (правило инъекций)
 *   5. Короткий инсулин: минимум углеводов по дозе, потолок жира
 *   6. Любой инсулин: потолок жира 0.5 г/кг
 *   7. GLP-1: потолок жира 0.4 г/кг, +0.2 г/кг белка
 *   8. Weight-adapt (по логу веса): масштаб kcal/Б/Ж/У
 *   9. Metabolic adaptation %: масштаб всего
 *  10. Ручные г/кг (перезаписывают Б/Ж/У и пересчитывают kcal)
 *
 * Возвращает { bmr, tdee, kcal, protein, fats, carbs, adjustment, warnings? }.
 */

import { calcNutrition } from '../../../../engines/nutrition.engine';
import { calcNutritionV2 } from '../../../../engines/nutrition-v2.engine';
import { computePalFull, pregnancyTDEEAdd } from '../../../../core/metabolic-constants';
import { reconcileDayTargets } from './planner-target-reconciler';
import { computeEA, minSafeKcalForEA } from './planner-ea.engine';
import { perimenopauseProteinFloorG } from './planner-female-cycle';

export interface PlannerTargetInput {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: 'male' | 'female' | '';
  goal: string; // mass/strength/fat_loss/cutting/post_cut/maintenance/recomposition/rehab
  phase: string; // course/bridge/pct/recovery/cutting/maintenance/recomp/fat_loss/post_cut
  bodyFatPct: number;
  workoutsPerWeek: number;
  avgWorkoutMinutes: number;
  dailySteps: number;
  householdActivity: 'light' | 'moderate' | 'active' | '' | string;
  trainType: 'hiit' | 'cardio' | 'mixed' | '' | string;
  trainIntensity: 'low' | 'medium' | 'high' | '' | string;
  surplusPct: number;
  injections: { type: string; dose: number; esterType?: string }[];
  weightAdaptMode: boolean;
  weightLogWeek: number[];
  /** P1-фикс: период лога веса (daily/every2/every3/weekly) — иначе rate завышается ×7. */
  weightLogPeriod?: string;
  expectedLossKgWeek: number;
  metabolicAdaptEnabled: boolean;
  metabolicAdaptPct: number;
  manualGPerKg: { protein: number; fat: number; carbs: number };
  /** P0-фикс: режим КБЖУ. manualGPerKg применяется ТОЛЬКО при 'manual' (иначе загрязнял auto-калории). */
  kbjuMode?: string;
  /** Жизненный этап (аудит PLN-01): беременность/лактация/перименопауза/менопауза. */
  lifeStage?: string;
  isEnhanced?: boolean;
  trimester?: 1 | 2 | 3;
  lactatingType?: 'exclusive' | 'mixed' | null;
  /** Клинический режим GLP-1 (семаглутид/тирзепатид/ретатрутид/рибелсус/саксенда). */
  glp1Mode?: boolean;
  /** Снимает предохранитель RED-S при осознанном предсоревновательном пике (Peak Week). */
  contestPrepPeakOverride?: boolean;
  /** Нерегулярный цикл / СПКЯ / КОК — отключает жёсткий модульный расчёт фазы. */
  irregularCycleOrOcp?: boolean;
}

export interface PlannerTargets {
  bmr: number;
  tdee: number;
  kcal: number;
  protein: number;
  fats: number;
  carbs: number;
  adjustment: number;
  /** Эпик 2: предупреждения согласованности (напр. цель-масса + фаза ПКТ). */
  warnings?: string[];
}

// ─── Диетологический потолок углеводов (П.4/П.1, Aug 22 2026; контекст Aug 28 2026) ──
// Цель углеводов НЕ должна раздуваться множителями уровня/циклинга до абсурда
// (жалоба «120 кг на курсе → 900/814 г углеводов»).
// Aug 28 2026 (жалоба «110 кг атлет — цель срезана»): потолок 5 г/кг для ВСЕХ целей
// срезал bulk-план крупного атлета до ~4000 ккал при TDEE+профицит ~4800. Теперь потолок
// КОНТЕКСТНЫЙ (если передан goalPhase): cut/дефицит → 5 г/кг (как раньше), recomp/health/
// maintenance/strength → 6, bulk → по тренировочному объёму: ≥600 мин/нед → 8, ≥400 → 7,
// иначе 6 (Helms 2014, Slater 2019: межсезонье 4-8 г/кг при высоком объёме). Без goalPhase
// поведение прежнее (5 г/кг) — обратно-совместимо. Ручной режим (manual) капа не имеет
// по определению ( Context передаёт manualC напрямую ).
// При инсулине потолок НЕ ниже инсулин-флора (~10 г/1 ЕД, но не более 8 г/кг) —
// иначе высокие дозы не были бы обеспечены углеводами. Чистая функция: тестируемая.
// Aug 30 2026 (задача «карб потолок убираем в некоторых случаях и по 10г/кг бывает»):
// bulk + экстремальный объём ≥800 мин/нед ИЛИ бюджет max/enhanced + bulk → 10 г/кг
// (Slater 2011 up to 12g/kg glycogen supercomp, Helms 10g/kg peak load day). При
// carbGPerKg === 0 потолок снят полностью (явный запрос пользователя/budget enhanced).
export function contextualCarbCapGPerKg(
  goalPhase?: string,
  trainingVolumeMinPerWeek?: number,
  budget?: string,
): number {
  if (!goalPhase) return 5;
  if (goalPhase === 'cut') return 5;
  if (goalPhase === 'bulk') {
    const vol = Math.max(0, Number(trainingVolumeMinPerWeek) || 0);
    const isHighBudget = budget === 'max' || budget === 'enhanced';
    if (vol >= 800 || (isHighBudget && vol >= 500)) return 10;
    if (vol >= 600) return 8;
    if (vol >= 400) return 7;
    return 6;
  }
  // recomp / health / maintenance / strength — умеренный потолок
  return 6;
}

export function computeDieteticCarbTarget(opts: {
  weightKg: number;
  rawCarbsG: number;
  insulinTotalUnits?: number;
  carbGPerKg?: number; // потолок г/кг (по умолчанию: контекст goalPhase или 5); 0 = без потолка
  maxCarbGPerKg?: number; // верхний предел при инсулине (по умолчанию 8, для bulk/high vol 10)
  minCarbG?: number; // нижний этаж (по умолчанию 50)
  goalPhase?: string; // 'bulk' | 'cut' | 'maintenance' | 'recomp' | 'health' | 'strength'
  trainingVolumeMinPerWeek?: number; // минуты тренировок в неделю (для bulk 7-8 г/кг)
  budget?: string; // 'low'|'medium'|'max'|'enhanced' — влияет на потолок
}): number {
  const w = Math.max(1, opts.weightKg || 0);
  // 0 = явный запрос «без потолка» (бодибилдер на 10г/кг) — не каппим
  if (opts.carbGPerKg === 0 || opts.maxCarbGPerKg === 0) return Math.max(opts.minCarbG ?? 50, opts.rawCarbsG || 0);
  const carbGPerKg =
    opts.carbGPerKg ?? contextualCarbCapGPerKg(opts.goalPhase, opts.trainingVolumeMinPerWeek, opts.budget);
  // bulk + high vol → 10 г/кг absolute max
  const defaultMax = opts.goalPhase === 'bulk' && (opts.trainingVolumeMinPerWeek || 0) >= 600 ? 10 : 8;
  const maxCarbGPerKg = opts.maxCarbGPerKg ?? defaultMax;
  const minCarbG = opts.minCarbG ?? 50;
  const insulinTotal = Math.max(0, opts.insulinTotalUnits || 0);
  const insulinFloor = Math.round(insulinTotal * 10); // ~10 г на 1 ЕД
  // Итерация C: под инсулином абсолютный потолок уступает гликемической безопасности —
  // окно требует insulinFloor (≈10 г/ЕД), иначе гипогликемия. 1500У на курсе — реально.
  const ceilingAbs =
    insulinTotal > 0
      ? Math.max(Math.round(w * maxCarbGPerKg), Math.round(insulinFloor * 1.2))
      : Math.round(w * maxCarbGPerKg);
  const floorCapped = Math.min(insulinFloor, ceilingAbs);
  const ceiling = Math.max(Math.round(w * carbGPerKg), floorCapped, minCarbG);
  const val = Math.max(floorCapped, Math.min(Math.max(opts.rawCarbsG || 0, minCarbG), ceiling));
  return Math.min(val, ceilingAbs);
}

// Категория цели для контекстных капов (GOAL_MAP вне computePlannerTargets).
export function plannerGoalCategory(goal: string): string {
  return GOAL_MAP[goal] || 'maintenance';
}

/**
 * B11 (аудит 2026-10): «клинический потолок» и «потолок волны» — РАЗНЫЕ вещи.
 *
 * `carbCapGPerKg` (5–10 г/кг) ограничивает БАЗОВУЮ цель дня. Карб-периодизация
 * сознательно поднимает базовую цель на тренировочных днях (`dayCarbMod` до ×1.25,
 * рефид ×2.2) — это волна, а не превышение клинического потолка. Проблема была в
 * том, что волна ничем не ограничивалась сверху: на большом bulk база 10 г/кг × 1.25
 * давала 12.5 г/кг и выше, а вся защита от перебора (инсулин, HV) живёт в потолке.
 *
 * Решение: у волны свой абсолютный предел — 12 г/кг (Slater: гликогенная
 * суперкомпенсация; выше не встречается даже у соревнующихся). Явные дни
 * суперкомпенсации (рефид/карб-лоад) от предела освобождены — там превышение
 * базы и есть цель, и оно видно пользователю отдельной заметкой.
 */
export const CARB_WAVE_HARD_CAP_G_PER_KG = 12;

export function applyCarbWave(
  baseCarbsG: number,
  waveMod: number,
  weightKg: number,
  opts?: { allowSupercompensation?: boolean; minCarbG?: number },
): { carbsG: number; waveClipped: boolean } {
  const w = Math.max(1, Number(weightKg) || 0);
  const mod = Number.isFinite(waveMod) && waveMod > 0 ? waveMod : 1;
  const minC = Math.max(0, opts?.minCarbG ?? 50);
  const planned = Math.max(minC, Math.round((Number(baseCarbsG) || 0) * mod));
  if (opts?.allowSupercompensation) return { carbsG: planned, waveClipped: false };
  const ceil = Math.max(minC, Math.round(w * CARB_WAVE_HARD_CAP_G_PER_KG));
  if (planned <= ceil) return { carbsG: planned, waveClipped: false };
  return { carbsG: ceil, waveClipped: true };
}

// ─── П2 (Роунд-2, Aug 28): совет автокоррекции калорий по темпу веса ──────
// Единый контур «план → факт → коррекция»: недельный темп из лога веса vs
// целевой темп цели → ±150-250 ккал ОДНОЙ переменной (калории), без стэкинга.
export interface PlannerWeightAdviceInput {
  weightLog: number[]; // веса по дням (ASC или DESC — сортируется внутри)
  goal: string; // mass/strength/fat_loss/cutting/maintenance/...
  sex: 'male' | 'female' | '';
  kcalTarget: number;
  expectedLossKgWeek?: number; // ожидаемый темп потери (если задан пользователем)
}
export interface PlannerWeightAdvice {
  status: 'no_data' | 'ok' | 'too_fast_loss' | 'too_slow_loss' | 'too_fast_gain' | 'too_slow_gain';
  weeklyKg: number;
  targetWeeklyKg: number;
  kcalDelta: number; // применение: manualKcal += kcalDelta (совет, не авто)
  reason: string;
}
export function plannerWeightAdjustAdvice(input: PlannerWeightAdviceInput): PlannerWeightAdvice {
  const noData: PlannerWeightAdvice = {
    status: 'no_data',
    weeklyKg: 0,
    targetWeeklyKg: 0,
    kcalDelta: 0,
    reason: 'Записывайте вес в дневник ежедневно — совет появится через ~7 дней замеров.',
  };
  const valid = [...(input.weightLog || [])].filter((w) => Number.isFinite(w) && w > 0);
  if (valid.length < 4) return noData;
  const first = valid[0];
  const last = valid[valid.length - 1];
  const intervals = Math.max(1, valid.length - 1);
  const weeklyKg = Math.round(((last - first) / intervals) * 7 * 100) / 100; // + = набор
  const isCut = ['cut', 'fat_loss', 'cutting'].includes(input.goal);
  const isBulk = ['bulk', 'mass'].includes(input.goal);
  if (!isCut && !isBulk)
    return { ...noData, reason: 'Совет коррекции — для целей набора/сушки (maintenance не корректируется по весу).' };
  const female = input.sex === 'female';
  const targetWeeklyKg = isCut
    ? -(input.expectedLossKgWeek && input.expectedLossKgWeek > 0
        ? input.expectedLossKgWeek
        : (female ? 0.004 : 0.005) * (valid.length > 0 ? Math.max(...valid) : 80))
    : (female ? 0.0015 : 0.002) * Math.max(...valid);
  const diff = weeklyKg - targetWeeklyKg; // >0 = быстрее цели (для cut: медленнее теряет)
  // Порог значимости: ±0.1 кг/нед — меньше = шум воды
  if (Math.abs(diff) < 0.1) {
    return {
      status: 'ok',
      weeklyKg,
      targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
      kcalDelta: 0,
      reason: `Темп в норме: ${weeklyKg > 0 ? '+' : ''}${weeklyKg} кг/нед при цели ${Math.round(targetWeeklyKg * 100) / 100} кг/нед. Ничего не меняем.`,
    };
  }
  // Сушка: теряет медленнее цели → ↓ккал; теряет быстрее → ↑ккал (защита мышц)
  const step = female ? 125 : 150;
  if (isCut) {
    if (weeklyKg > targetWeeklyKg * 0.5) {
      return {
        status: 'too_slow_loss',
        weeklyKg,
        targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
        kcalDelta: -step,
        reason: `Сушка stalled: ${weeklyKg} кг/нед вместо ${Math.round(targetWeeklyKg * 100) / 100}. Снизьте калории на ${step} и оцените через 2 недели.`,
      };
    }
    if (weeklyKg < targetWeeklyKg * 1.5) {
      return {
        status: 'too_fast_loss',
        weeklyKg,
        targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
        kcalDelta: step,
        reason: `Потеря слишком быстрая (${weeklyKg} кг/нед) — риск мышц. Добавьте ${step} ккал.`,
      };
    }
  } else {
    if (weeklyKg < targetWeeklyKg * 0.5) {
      return {
        status: 'too_slow_gain',
        weeklyKg,
        targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
        kcalDelta: step,
        reason: `Набор медленнее цели: ${weeklyKg > 0 ? '+' : ''}${weeklyKg} кг/нед. Добавьте ${step} ккал.`,
      };
    }
    if (weeklyKg > targetWeeklyKg * 2) {
      return {
        status: 'too_fast_gain',
        weeklyKg,
        targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
        kcalDelta: -step,
        reason: `Набор слишком быстрый (${weeklyKg > 0 ? '+' : ''}${weeklyKg} кг/нед) — много жира. Снизьте на ${step} ккал.`,
      };
    }
  }
  return {
    status: 'ok',
    weeklyKg,
    targetWeeklyKg: Math.round(targetWeeklyKg * 100) / 100,
    kcalDelta: 0,
    reason: 'Темп в допустимом коридоре.',
  };
}

const GOAL_MAP: Record<string, string> = {
  mass: 'bulk',
  strength: 'strength',
  fat_loss: 'cut',
  cutting: 'cut',
  post_cut: 'maintenance',
  maintenance: 'maintenance',
  recomposition: 'recomp',
  rehab: 'rehab',
  health: 'health',
};

/**
 * B17 (аудит 2026-10): веса для адаптации калорийности.
 *
 * В «Адаптации веса» есть записи, созданные автогенерацией (сид текущего веса при
 * первом открытии), они помечены `synthetic: true`. Раньше в `weightLogWeek` уходили
 * ВСЕ записи, поэтому тренд считался по фейковым замерам и молча менял калораж
 * (3 одинаковых сида = «вес не падает» → урезание дефицита).
 *
 * Теперь в адаптацию попадают только записи, сделанные пользователем, в порядке дат.
 */
export function realWeightSeries(
  entries: Array<{ date?: string; weight?: number; synthetic?: boolean }> | null | undefined,
): number[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((e) => e && !e.synthetic)
    .map((e) => ({ date: String(e.date || ''), weight: Number(e.weight) }))
    .filter((e) => Number.isFinite(e.weight) && e.weight > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => e.weight);
}

export function computePlannerTargets(input: PlannerTargetInput): PlannerTargets {
  const {
    weightKg: _weight,
    heightCm: height,
    age,
    sex,
    goal,
    phase,
    bodyFatPct,
    workoutsPerWeek: _wpw,
    avgWorkoutMinutes: _awm,
    dailySteps,
    householdActivity,
    trainType,
    trainIntensity,
    surplusPct,
    injections: _injections,
    weightAdaptMode,
    weightLogWeek,
    weightLogPeriod,
    expectedLossKgWeek,
    metabolicAdaptEnabled,
    metabolicAdaptPct: _metabolicAdaptPct,
    manualGPerKg: _manualGPerKg,
    kbjuMode,
    lifeStage,
    isEnhanced,
    trimester,
    lactatingType,
  } = input;
  const weight = Math.max(40, Math.min(300, Number(_weight) || 80));
  const wpw = Math.max(0, Number(_wpw) || 0);
  const awm = Math.max(0, Number(_awm) || 0);
  const injections = Array.isArray(_injections) ? _injections : [];
  const metabolicAdaptPct = Math.max(0, Math.min(50, Number(_metabolicAdaptPct) || 0));
  const manualGPerKg =
    _manualGPerKg && typeof _manualGPerKg === 'object' ? _manualGPerKg : { protein: 0, fat: 0, carbs: 0 };

  // 1. PAL + TDEE — via centralized computePalFull (унификация с хабом)
  const pal = computePalFull({
    workoutsPerWeek: wpw,
    avgWorkoutMinutes: awm,
    dailySteps: Number(dailySteps) || 0,
    householdActivity: String(householdActivity || ''),
    trainType: String(trainType || ''),
    trainIntensity: String(trainIntensity || ''),
  });

  const engineGoal = GOAL_MAP[goal] || 'maintenance';

  const targetsV2 = (() => {
    try {
      return calcNutritionV2({
        weightKg: weight,
        heightCm: height,
        age,
        sex: sex || 'male',
        pal,
        goal: engineGoal as any,
        bodyFatPercent: bodyFatPct,
        trainingDaysPerWeek: wpw,
        avgTrainingMinutes: awm,
        isEnhanced: Boolean(
          isEnhanced ||
            injections.some((i) =>
              /аас|aas|тестостер|тренбол|нандролон|болденон|примоболан|мастерон|оксандролон|станозолол|турик/i.test(
                String(i.type || ''),
              ),
            ),
        ),
      });
    } catch {
      return null;
    }
  })();

  // Prevent triple-stacking: if calcNutritionV2 already applied its own weight-trend adjustment
  // or metabolic adaptation on top of baseTDEE, skip the duplicate planner-level modifiers.
  const v2AppliedWeightTrend = Boolean(
    targetsV2 && (targetsV2.adjustment !== 0 || targetsV2.weightTrendApplied),
  );
  const v2AppliedMetaAdapt = Boolean(
    targetsV2 && (targetsV2.metabolicAdaptation > 0 || (targetsV2.metaKcal ?? 0) > 0),
  );

  // weight-adapt factor (computed from weight log — fallback when V2 did not apply weight trend)
  // P0-fix: weeklyAvgLoss = total_loss / days_span * 7 (single division).
  let weightAdj = 1.0;
  // P2-фикс: loss-коррекция веса применяется только к дефицит-целям (cut/recomp) — на масс/
  // поддержании «недобор потери» ложно резал калораж набора.
  const _lossGoal = engineGoal === 'cut' || engineGoal === 'recomp';
  if (!v2AppliedWeightTrend && weightAdaptMode && _lossGoal && weightLogWeek.length >= 2) {
    // FIX input-audit: фильтруем 0/отрицательные записи — они давали ложный «сброс веса»
    // (80 → 0 = «потеря 80кг») и молча поднимали калораж до +20%
    const validW = weightLogWeek.filter((w) => Number.isFinite(w) && w > 0);
    if (validW.length >= 2) {
      const actualLoss = validW[0] - validW[validW.length - 1];
      // P1-фикс: период лога. Раньше интервал всегда = 1 день → недельный лог (2 точки)
      // давал rate ×7 и уводил weightAdj в кламп ±20%. Теперь daysPerPoint из weightLogPeriod.
      const daysPerPoint =
        weightLogPeriod === 'weekly' ? 7 : weightLogPeriod === 'every3' ? 3 : weightLogPeriod === 'every2' ? 2 : 1;
      const intervals = Math.max(1, (validW.length - 1) * daysPerPoint);
      // kg per week = (total loss / intervals) * 7
      const weeklyAvgLoss = actualLoss > 0 ? (actualLoss / intervals) * 7 : 0;
      if (expectedLossKgWeek > 0 && weeklyAvgLoss < expectedLossKgWeek * 0.7) {
        weightAdj = 1 - ((expectedLossKgWeek - Math.max(0, weeklyAvgLoss)) * 2) / Math.max(1, weight);
      } else if (weeklyAvgLoss > expectedLossKgWeek * 1.3) {
        weightAdj = 1 + ((weeklyAvgLoss - expectedLossKgWeek) * 2) / Math.max(1, weight);
      }
      weightAdj = Math.max(0.8, Math.min(1.2, weightAdj));
    }
  }

  const baseTdeeV2 = targetsV2?.baseTdee || 0;
  const adjV2 = targetsV2?.adjustment || 0;

  let targets: any;
  if (targetsV2) {
    targets = {
      bmr: baseTdeeV2 > 0 ? Math.round(baseTdeeV2 / (pal || 1.2)) : 0,
      tdee: baseTdeeV2 || Math.round(targetsV2.kcal - adjV2),
      kcal: targetsV2.kcal,
      protein: targetsV2.proteinG,
      fats: targetsV2.fatG,
      carbs: targetsV2.carbsG,
      adjustment: adjV2,
    };
  } else {
    try {
      const r = calcNutrition({ weightKg: weight, heightCm: height, age, sex: sex || 'male', pal, goal: engineGoal });
      targets = {
        bmr: r.bmr,
        tdee: r.tdee,
        kcal: r.kcal,
        protein: r.protein,
        fats: r.fats,
        carbs: r.carbs,
        adjustment: r.kcal - r.tdee,
      };
    } catch {
      targets = { bmr: 0, tdee: 0, kcal: 2500, protein: 160, fats: 70, carbs: 300, adjustment: 0 };
    }
  }

  // ─── Эпик 2 (NUTRITION-PROFESSIONAL-PLAN): цель vs фаза ─────────────────────
  // Фаза — ФАРМА-контекст (курс/мост/ПКТ/восстановление), а НЕ источник калорий:
  // направление ккал задаёт ТОЛЬКО goal. Прежние kcalMod/pAdd фазы удалены —
  // они дублировали goal и правила инъекций (ААС +0.3 г/кг, GLP +0.2, инсулин-капы).
  // Белок задаёт пресет пользователя; фарма-гейты жиров/углей — только через инъекции.
  const warnings: string[] = [];
  const _phaseGoalCat = plannerGoalCategory(goal || '');
  if ((phase === 'pct' || phase === 'bridge') && _phaseGoalCat === 'bulk') {
    warnings.push(
      `⚠ Фаза «${phase}» + цель «${goal}»: калории считаются по цели (профицит), фарма-фаза их не снижает. На ПКТ/мосте обычно держат поддержание/дефицит — проверьте цель.`,
    );
  }
  // ─── 2. Bulk surplus ─────────────────────────────────────────────────────────
  // P0-фикс: профицит считается от ПОДДЕРЖИВАЮЩЕГО TDEE (maintenance), а не от базового
  // BMR×PAL — иначе терялась вес-трендовая коррекция и метаболическая адаптация V2.
  // Убран магический сентинел «10» (он делал «+10%» фактически +8%, а «11%» — скачком +11%):
  // 0 = профицит не задан (используется дефолт V2 для mass); >0 = явный процент, кламп 0–30.
  if (engineGoal === 'bulk' && surplusPct > 0) {
    const pct = Math.max(0, Math.min(30, surplusPct));
    const maintenanceTdee = targetsV2 && targetsV2.tdee > 0 ? targetsV2.tdee : targets.tdee || targets.kcal;
    targets.kcal = Math.round(maintenanceTdee * (1 + pct / 100));
    targets.carbs = Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4);
  }

  // 4-7. Pharma adjustments
  // P1-фикс: единый детектор инсулина (был `=== 'инсулин'` — не ловил «Инсулин»/«insulin»,
  // расходясь с Context, который считает lowercased includes). esterType 'none' (дефолт формы)
  // больше НЕ считается коротким инсулином — иначе ложно включался инсулин-флор углеводов.
  const isInsulin = (t: string) =>
    String(t || '')
      .toLowerCase()
      .includes('инсулин') || String(t || '').toLowerCase() === 'insulin';
  const hasAAS = injections.some((i) =>
    /аас|aas|тестостер|тренбол|нандролон|болденон|примоболан|мастерон|оксандролон|станозолол|турик/i.test(
      String(i.type || ''),
    ),
  );
  const hasShortInsulin = injections.some(
    (i) => isInsulin(i.type) && !!i.esterType && i.esterType !== 'long' && i.esterType !== 'none',
  );
  const hasInsulin = injections.some((i) => isInsulin(i.type));
  const hasGLP =
    Boolean(input.glp1Mode) ||
    injections.some((i) =>
      /семаглутид|тирзепатид|ретатрутид|рибелсус|саксенда|лираглутид|rybelsus|saxenda|ozempic|wegovy|mounjaro|glp/i.test(
        String(i.type || ''),
      ),
    );

  if (hasAAS) {
    targets.protein = Math.round(targets.protein + weight * 0.3);
    targets.kcal = targets.protein * 4 + targets.fats * 9 + targets.carbs * 4;
  }
  if (hasShortInsulin) {
    const totalInsulinDose = injections
      .filter((i) => isInsulin(i.type) && !!i.esterType && i.esterType !== 'long' && i.esterType !== 'none')
      .reduce((s, i) => s + (Number(i.dose) || 0), 0);
    const minInsulinCarbs = totalInsulinDose * 10;
    if (targets.carbs < minInsulinCarbs) targets.carbs = Math.round(minInsulinCarbs * 1.2);
    const maxFat = Math.round(weight * 0.5);
    if (targets.fats > maxFat) targets.fats = maxFat;
    targets.kcal = targets.protein * 4 + targets.fats * 9 + targets.carbs * 4;
  } else if (hasInsulin) {
    const maxFat = Math.round(weight * 0.5);
    if (targets.fats > maxFat) targets.fats = maxFat;
    targets.kcal = targets.protein * 4 + targets.fats * 9 + targets.carbs * 4;
  }
  if (hasGLP) {
    const glp1FatCap = Math.round(weight * 0.4);
    const hormonalMinFat = Math.min(glp1FatCap, sex === 'female' ? 30 : 33);
    targets.fats = Math.max(hormonalMinFat, Math.min(targets.fats, glp1FatCap));
    // Белок считаем от LBM / скорректированной массы при высоком % жира (не завышая на ожирении)
    const lbmOrAdjBw =
      bodyFatPct > 3 && bodyFatPct < 60
        ? bodyFatPct >= 28
          ? weight * (1 - bodyFatPct / 100) * 1.15
          : weight * (1 - bodyFatPct / 100)
        : weight * 0.8;
    targets.protein = Math.round(Math.max(targets.protein, lbmOrAdjBw * 2.0) + lbmOrAdjBw * 0.2);
    targets.kcal = targets.protein * 4 + targets.fats * 9 + targets.carbs * 4;
    warnings.push(
      '💉 GLP-1 терапия: приоритет малых объёмов с высокой плотностью белка (от LBM/скорректированного веса) и гормональным полом жиров ≥30–35 г; контролируйте гидратацию и клетчатку.',
    );
  }

  // 8. Weight adapt (пропорционально по ккал/жирам/углям; белок не режем в дефиците)
  const _glpCapF = Math.round(weight * 0.4);
  const _glpMinF = hasGLP ? Math.min(_glpCapF, sex === 'female' ? 30 : 33) : 0;
  const _glpMaxF = hasGLP ? _glpCapF : hasInsulin ? Math.round(weight * 0.5) : undefined;
  const _safeMinF = _glpMaxF !== undefined ? Math.max(_glpMinF, Math.min(_glpCapF, _glpMaxF)) : Math.round(weight * 0.5);
  if (!v2AppliedWeightTrend && weightAdj !== 1.0) {
    const scaleRem = weightAdj < 1 ? Math.max(0.5, weightAdj) : weightAdj;
    targets.kcal = Math.round(targets.kcal * weightAdj);
    targets.fats = Math.max(_safeMinF, Math.round(targets.fats * scaleRem));
    if (_glpMaxF !== undefined) targets.fats = Math.min(_glpMaxF, targets.fats);
    const recW = reconcileDayTargets({
      kcal: targets.kcal,
      p: targets.protein,
      f: targets.fats,
      c: Math.max(0, Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4)),
      priority: 'kcal',
      minFatG: _safeMinF,
      maxFatG: _glpMaxF,
    });
    targets.kcal = recW.kcal;
    targets.fats = recW.f;
    targets.carbs = recW.c;
  }

  // 9. Metabolic adaptation
  // P2-фикс: адаптация метаболизма применяется к дефицит-целям/поддержанию, но не к набору
  // (на массе снижение калорий противоречит цели). Белок в дефиците не урезаем.
  // Не дублируем адаптацию, если calcNutritionV2 уже применил её через metaKcal.
  if (!v2AppliedMetaAdapt && metabolicAdaptEnabled && metabolicAdaptPct > 0 && engineGoal !== 'bulk') {
    const adaptFactor = 1 - metabolicAdaptPct / 100;
    targets.kcal = Math.round(targets.kcal * adaptFactor);
    targets.fats = Math.max(_safeMinF, Math.round(targets.fats * adaptFactor));
    if (_glpMaxF !== undefined) targets.fats = Math.min(_glpMaxF, targets.fats);
    const recM = reconcileDayTargets({
      kcal: targets.kcal,
      p: targets.protein,
      f: targets.fats,
      c: Math.max(0, Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4)),
      priority: 'kcal',
      minFatG: _safeMinF,
      maxFatG: _glpMaxF,
    });
    targets.kcal = recM.kcal;
    targets.fats = recM.f;
    targets.carbs = recM.c;
  }
  // Safety: never negative macros
  targets.protein = Math.max(0, targets.protein);
  targets.fats = Math.max(0, targets.fats);
  targets.carbs = Math.max(0, targets.carbs);
  targets.kcal = Math.max(0, targets.kcal);

  // Ж2 (Роунд-2, Aug 28): женский гейт сушки — дефицит ≤22% ккал (муж ≤25%):
  // RED-S/гормональный контур женщин чувствительнее к агрессивному дефициту
  // (Helms 2022, Iraki 2019). Цели ниже TDEE×0.78 у женщин поднимаются до 0.78.
  if (sex === 'female' && engineGoal === 'cut') {
    const tdeeRef = targets.tdee || 0;
    if (tdeeRef > 0 && targets.kcal > 0 && targets.kcal < tdeeRef * 0.78) {
      targets.kcal = Math.round(tdeeRef * 0.78);
      // Углеводы пересчитываются из остатка (белок/жир защищены)
      targets.carbs = Math.max(0, Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4));
    }
  }

  // 10. Manual г/кг (перезаписывают Б/Ж/У и пересчитывают kcal).
  // P0-фикс: применяется ТОЛЬКО в ручном режиме. Раньше выполнялось безусловно, и
  // пользователь, когда-либо вводивший г/кг, получал в AUTO-режиме калории, посчитанные
  // от устаревших ручных макросов (наука-калораж молча подменялась).
  if (kbjuMode === 'manual') {
    if (manualGPerKg.protein > 0) targets.protein = Math.round(weight * manualGPerKg.protein);
    if (manualGPerKg.fat > 0) targets.fats = Math.round(weight * manualGPerKg.fat);
    if (manualGPerKg.carbs > 0) targets.carbs = Math.round(weight * manualGPerKg.carbs);
    if (manualGPerKg.protein > 0 || manualGPerKg.fat > 0 || manualGPerKg.carbs > 0) {
      targets.kcal = targets.protein * 4 + targets.fats * 9 + targets.carbs * 4;
    }
  }

  // ─── 11. Жизненный этап (аудит PLN-01): цели, а не только нота ─────────────
  // Источник: Kominiarek & Rajan, Med Clin North Am 2016;100(6):1199–1215 (PMID 27745590,
  // PMC5104202), со ссылкой на IOM DRI 2002/2005: беременность — 0 ккал в I триместре,
  // +340 ккал/сут во II и +452 в III, белок 1.1 г/кг; лактация — ~+500 ккал/сут и +25 г белка.
  // Сушка/дефицит на этих этапах запрещены валидацией; здесь база — поддержание (TDEE),
  // чтобы профицит набора не складывался с беременными добавками.
  if (sex === 'female' && (lifeStage === 'pregnancy' || lifeStage === 'lactation')) {
    const _isPregnant = lifeStage === 'pregnancy';
    const _baseKcal = targets.tdee > 0 ? targets.tdee : targets.kcal;
    const _add = pregnancyTDEEAdd({
      trimester: _isPregnant ? trimester || 2 : undefined,
      lactating: !_isPregnant ? lactatingType || 'exclusive' : null,
    });
    targets.kcal = Math.round(_baseKcal + _add);
    targets.protein = Math.max(targets.protein, Math.round(weight * (_isPregnant ? 1.1 : 1.3)));
    targets.fats = Math.max(targets.fats, Math.round(weight * 0.8));
    targets.carbs = Math.max(0, Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4));
    warnings.push(
      _isPregnant
        ? `🤰 Беременность: цели — поддержание +${_add} ккал (триместр ${trimester || 2}) и белок ≥1.1 г/кг. Источник: IOM DRI 2002/2005; Kominiarek & Rajan 2016 (PMID 27745590). Дефицит/сушка недоступны.`
        : `🤱 Лактация: цели — поддержание +${_add} ккал и белок ≥1.3 г/кг. Источник: Kominiarek & Rajan 2016 (PMID 27745590). Дефицит/сушка недоступны.`,
    );
  }

  if (sex === 'female' && (lifeStage === 'perimenopause' || lifeStage === 'menopause')) {
    const _lbmMeno = bodyFatPct > 3 && bodyFatPct < 60 ? weight * (1 - bodyFatPct / 100) : weight * 0.72;
    const _mealProtMin = perimenopauseProteinFloorG(weight, lifeStage);
    targets.protein = Math.max(targets.protein, Math.round(_lbmMeno * 1.8));
    warnings.push(
      `🌿 ${lifeStage === 'perimenopause' ? 'Перименопауза' : 'Менопауза'}: повышенный порог лейцина — ориентир ≥${_mealProtMin} г белка за основной приём, кальций ≥1200 мг + VitD/K2 и силовой тренинг.`,
    );
  }

  // Активный предохранитель RED-S (IOC 2023): не опускаем калораж в критическую EA-зону (<15 M / <20 F),
  // кроме ручного режима или явного пикового протокола contestPrepPeakOverride.
  if (kbjuMode !== 'manual' && !input.contestPrepPeakOverride && targets.kcal > 0) {
    const _lbmEa = bodyFatPct > 3 && bodyFatPct < 60 ? weight * (1 - bodyFatPct / 100) : weight * 0.85;
    const _dailyTrainMin = (wpw * Math.max(20, awm)) / 7;
    const _eaCheck = computeEA({
      intakeKcal: targets.kcal,
      weightKg: weight,
      lbmKg: _lbmEa,
      isTrainingDay: wpw > 0,
      trainDurationMin: _dailyTrainMin,
      trainIntensity: (trainIntensity as any) || 'medium',
      sex: sex || 'female',
    });
    if (_eaCheck.status === 'severe') {
      const _safeFloorKcal = minSafeKcalForEA(_lbmEa, _eaCheck.eee, sex || 'female');
      if (targets.kcal < _safeFloorKcal) {
        targets.kcal = _safeFloorKcal;
        targets.carbs = Math.max(0, Math.round((targets.kcal - targets.protein * 4 - targets.fats * 9) / 4));
        warnings.push(
          `⛔ RED-S предохранитель: доступность энергии опускалась до ${_eaCheck.ea} ккал/кг FFM — цель поднята до безопасного минимума ${_safeFloorKcal} ккал.`,
        );
      }
    }
  }

  // Финальная синхронизация Atwater (инвариант |kcal - (4P+9F+4C)|/kcal ≤ 0.5%)
  const _recFinal = reconcileDayTargets({
    kcal: targets.kcal,
    p: targets.protein,
    f: targets.fats,
    c: targets.carbs,
    priority: kbjuMode === 'manual' ? 'macros' : 'kcal',
    minFatG: _safeMinF,
    maxFatG: _glpMaxF,
  });
  targets.kcal = _recFinal.kcal;
  targets.protein = _recFinal.p;
  targets.fats = _recFinal.f;
  targets.carbs = _recFinal.c;

  if (warnings.length > 0) targets.warnings = warnings;

  return targets as PlannerTargets;
}
