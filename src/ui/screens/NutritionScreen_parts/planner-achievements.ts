/**
 * planner-achievements.ts — прогресс «Достижений» из данных, которые уже есть.
 *
 * До этого модуля `he_achievements` читался панелью, но нигде в репозитории не
 * писался: все 12 достижений навсегда оставались 0, а фильтр «В процессе» был
 * пуст. Здесь считаем только реальные следы пользователя в localStorage и не
 * выдумываем числа: если условие достижения нигде не сохраняется, прогресс 0.
 *
 * Источники:
 *  • дневник питания (`readDiaryV2`) — дни с записями, серия подряд, продукты;
 *  • квесты (`he_quests_completed`, `he_quest_score`);
 *  • сохранённые планы (`he_saved_nutrition_plans`);
 *  • журнал веса (`he_weight_log`).
 */

import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { getProfile } from '../../../core/profile-manager';
import { getMicro, getOmega3Grams } from '../../../core/nutrition-micros';
import { type FoodItem } from '../../../core/nutrition-database';
import { getUsefulnessCatalogFoods } from '../../../engines/product-usefulness.engine';
import { loadCustomTargets } from '../../../engines/meal-custom-food';
import { readPlanTargets } from './IndividualPlan/plan-targets-bridge';
import { readDiaryV2 } from './diary-storage-v2';

export interface AchievementProgress {
  progress: number;
  unlocked: boolean;
}

const ACHIEVEMENTS_KEY = 'he_achievements';

/**
 * Цели синхронизированы с ACHIEVEMENTS в `Achievements.tsx` (id → target).
 * Дублирование осознанное: UI-массив остаётся в UI, а модуль расчёта не должен
 * тянуть React-компонент (иначе циклический импорт).
 */
const TARGETS: Readonly<Record<string, number>> = {
  iron_will: 7,
  biochemist: 3,
  mtor_master: 5,
  peak_form: 7,
  gourmet: 50,
  detox_master: 14,
  omega_balance: 30,
  clean_kidneys: 30,
  anti_ammonia: 7,
  insulin_control: 30,
  vitamin_balance: 30,
  omega_check: 30,
};

interface AchievementCounters {
  streak: number;
  diaryDays: number;
  diaryEntries: number;
  uniqueFoods: number;
  questsCompleted: number;
  questScore: number;
  savedPlans: number;
  weightEntries: number;
  /** Дни, где ≥3 приёма содержат ≥25 г белка (MPS-триггер по факту дневника). */
  mtorDays: number;
  /** Дни с клетчаткой ≥25 г по факту дневника. */
  fiberDays: number;
  /** Дни с попаданием в целевые Ккал (±15%) и белок (≥85%). */
  peakFormDays: number;
  /** Дни с достаточной калорийностью без аммиачного риска (белок/LBM > 2.5 при низк. клетчатке). */
  antiAmmoniaDays: number;
  /** Дни с Омега-3 ≥ 1.2 г и балансом Омега-6/Омега-3 ≤ 4.5:1. */
  omegaBalanceDays: number;
  /** Дни с достаточной гидратацией (≥ max(2000, weight*28) мл) и умеренным белком. */
  cleanKidneysDays: number;
  /** Дни с гликемической нагрузкой ≤ 120 и без резких углеводных скачков. */
  insulinControlDays: number;
  /** Дни без критических дефицитов ключевых микронутриентов. */
  vitaminBalanceDays: number;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readJsonArray(key: string): unknown[] {
  const parsed = readJson(key);
  return Array.isArray(parsed) ? parsed : [];
}

function readWaterMap(): Map<string, number> {
  const map = new Map<string, number>();
  const raw = readJson('he_water_log');
  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const date = typeof r['date'] === 'string' ? r['date'] : '';
      const ml = Number(r['amountMl']);
      if (date && Number.isFinite(ml) && ml > 0) {
        map.set(date, (map.get(date) || 0) + ml);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [date, val] of Object.entries(raw as Record<string, unknown>)) {
      const ml = Number(val);
      if (date && Number.isFinite(ml) && ml > 0) map.set(date, ml);
    }
  }
  return map;
}

const MICRO_ITEM_ALIASES: Record<string, string[]> = {
  Ca: ['Ca', 'calcium_mg'],
  Fe: ['Fe', 'iron_mg'],
  Mg: ['Mg', 'magnesium_mg'],
  K: ['K', 'potassium_mg'],
  Zn: ['Zn', 'zinc_mg'],
  VitC: ['VitC', 'vit_c_mg', 'vitC_mg'],
  VitD: ['VitD', 'vit_d_mcg', 'vitD_mcg'],
};

const MICRO_HALF_RDA: Readonly<Record<string, number>> = {
  Ca: 500,
  Fe: 7,
  Mg: 200,
  K: 1750,
  Zn: 5.5,
  VitC: 45,
  VitD: 7.5,
};

function resolveItemMicroVal(
  microObj: Record<string, unknown> | null,
  dbFood: FoodItem | undefined,
  key: string,
  ratio: number,
): number {
  if (microObj) {
    for (const alias of MICRO_ITEM_ALIASES[key] || [key]) {
      const v = Number(microObj[alias]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  }
  if (!dbFood) return 0;
  const fromDb = getMicro(dbFood, key);
  return Number.isFinite(fromDb) && fromDb > 0 ? fromDb * ratio : 0;
}

function readDiaryCounters(
  now: Date,
): Pick<
  AchievementCounters,
  | 'streak'
  | 'diaryDays'
  | 'diaryEntries'
  | 'uniqueFoods'
  | 'mtorDays'
  | 'fiberDays'
  | 'peakFormDays'
  | 'antiAmmoniaDays'
  | 'omegaBalanceDays'
  | 'cleanKidneysDays'
  | 'insulinControlDays'
  | 'vitaminBalanceDays'
> {
  const diary = readDiaryV2();
  const loggedDays = new Set<string>();
  const foods = new Set<string>();
  let diaryEntries = 0;
  let mtorDays = 0;
  let fiberDays = 0;
  let peakFormDays = 0;
  let antiAmmoniaDays = 0;
  let omegaBalanceDays = 0;
  let cleanKidneysDays = 0;
  let insulinControlDays = 0;
  let vitaminBalanceDays = 0;

  // Каталог продуктов для дообогащения микронутриентов, ГИ и омега-3 из FOOD_DB / RF-сетей.
  const catalog = getUsefulnessCatalogFoods();
  const foodById = new Map<string, FoodItem>();
  const foodByName = new Map<string, FoodItem>();
  for (const f of catalog) {
    if (f.id && !foodById.has(f.id)) foodById.set(f.id, f);
    const key = f.name?.trim().toLowerCase();
    if (key && !foodByName.has(key)) foodByName.set(key, f);
  }

  const prof = getProfile();
  const rawWeight = Number((prof?.settings as any)?.personal?.weight ?? (prof?.settings as any)?.weight);
  const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 80;
  const lbm = weightKg * 0.85;
  const planT = readPlanTargets();
  const customT = loadCustomTargets();
  const kcalTarget = Number(planT?.kcal || customT?.kcal) || 0;
  const proteinTarget = Number(planT?.protein || customT?.protein) || 0;
  const waterGoalMl = Math.max(2000, Math.round(weightKg * 28));
  const waterMap = readWaterMap();

  for (const [date, day] of Object.entries(diary)) {
    const meals = day?.meals;
    if (!meals || typeof meals !== 'object') continue;
    let dayEntries = 0;
    let highProteinMeals = 0;
    let dayKcal = 0;
    let dayProteinG = 0;
    let dayFiberG = 0;
    let dayOmega3Mg = 0;
    let dayOmega6Mg = 0;
    let dayGiLoad = 0;
    let hasHighCarbLowFiberSpike = false;
    const dayMicros: Record<string, number> = {};
    const dayFoods = new Set<string>();

    for (const items of Object.values(meals)) {
      if (!Array.isArray(items)) continue;
      let mealProteinG = 0;
      let mealCarbsG = 0;
      let mealFiberG = 0;
      for (const rawItem of items as unknown[]) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        dayEntries++;
        diaryEntries++;

        const foodId = item['foodId'] ?? item['id'];
        const name = typeof item['name'] === 'string' ? item['name'].trim().toLowerCase() : '';
        const dbFood =
          (typeof foodId === 'string' && foodById.get(foodId.trim())) ||
          (typeof foodId === 'number' && foodById.get(String(foodId))) ||
          (name ? foodByName.get(name) : undefined);

        if (typeof foodId === 'string' && foodId.trim()) {
          foods.add(`id:${foodId.trim()}`);
          dayFoods.add(`id:${foodId.trim()}`);
        } else if (typeof foodId === 'number' && Number.isFinite(foodId)) {
          foods.add(`id:${foodId}`);
          dayFoods.add(`id:${foodId}`);
        } else if (name) {
          foods.add(`name:${name}`);
          dayFoods.add(`name:${name}`);
        }

        const rawQty = Number(item['qty'] ?? item['amount']);
        const grams = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 100;
        const ratio = grams / 100;

        const kcalVal = Number(item['kcal']);
        if (Number.isFinite(kcalVal) && kcalVal > 0) dayKcal += kcalVal;
        const pVal = Number(item['p']);
        if (Number.isFinite(pVal) && pVal > 0) {
          mealProteinG += pVal;
          dayProteinG += pVal;
        }
        const cVal = Number(item['c']);
        const itemCarbsG = Number.isFinite(cVal) && cVal >= 0 ? cVal : dbFood ? (dbFood.carbs || 0) * ratio : 0;
        mealCarbsG += itemCarbsG;

        const microsRaw = item['micros'];
        const microsObj =
          microsRaw && typeof microsRaw === 'object' ? (microsRaw as Record<string, unknown>) : null;
        const microFiber = microsObj ? Number(microsObj['fiber_g']) : NaN;
        const fiberVal = Number(item['fiber']);
        let itemFiberG = 0;
        if (Number.isFinite(microFiber) && microFiber > 0) {
          itemFiberG = microFiber;
        } else if (Number.isFinite(fiberVal) && fiberVal > 0) {
          itemFiberG = (fiberVal * grams) / 100;
        } else if (dbFood && Number.isFinite(dbFood.fiber) && dbFood.fiber > 0) {
          itemFiberG = (dbFood.fiber * grams) / 100;
        }
        mealFiberG += itemFiberG;

        // Омега-3 и Омега-6 (мг)
        const itemO3 = microsObj ? Number(microsObj['omega3_mg'] ?? microsObj['Omega3']) : NaN;
        if (Number.isFinite(itemO3) && itemO3 > 0) {
          dayOmega3Mg += itemO3;
        } else if (dbFood) {
          const g = getOmega3Grams(dbFood);
          if (Number.isFinite(g) && g > 0) dayOmega3Mg += g * 1000 * ratio;
        }
        const itemO6 = microsObj ? Number(microsObj['omega6_mg'] ?? microsObj['Omega6']) : NaN;
        if (Number.isFinite(itemO6) && itemO6 > 0) {
          dayOmega6Mg += itemO6;
        } else if (dbFood?.macro_100g?.omega_6_mg) {
          dayOmega6Mg += dbFood.macro_100g.omega_6_mg * ratio;
        }

        // Гликемическая нагрузка
        const gi = Number(item['gi']) || dbFood?.gi || 0;
        if (gi > 0 && itemCarbsG > 0) {
          const availCarbs = Math.max(0, itemCarbsG - itemFiberG);
          dayGiLoad += (availCarbs * gi) / 100;
        }

        // Ключевые микронутриенты для «Витаминный Баланс»
        for (const mKey of Object.keys(MICRO_HALF_RDA)) {
          const v = resolveItemMicroVal(microsObj, dbFood, mKey, ratio);
          if (v > 0) dayMicros[mKey] = (dayMicros[mKey] || 0) + v;
        }
      }
      if (mealProteinG >= 25) highProteinMeals++;
      if (mealCarbsG >= 100 && mealFiberG < 4) hasHighCarbLowFiberSpike = true;
      dayFiberG += mealFiberG;
    }

    if (highProteinMeals >= 3) mtorDays++;
    if (dayFiberG >= 25) fiberDays++;
    if (dayEntries > 0) {
      loggedDays.add(date);
      if (dayKcal >= 500) {
        if (
          kcalTarget > 0 &&
          proteinTarget > 0 &&
          dayKcal >= kcalTarget * 0.85 &&
          dayKcal <= kcalTarget * 1.15 &&
          dayProteinG >= proteinTarget * 0.85
        ) {
          peakFormDays++;
        }
        const ammoniaOverload = lbm > 0 && dayProteinG / lbm > 2.5 && dayFiberG < 20;
        if (!ammoniaOverload) antiAmmoniaDays++;

        const waterMl = waterMap.get(date) || 0;
        if (waterMl >= waterGoalMl && dayProteinG <= weightKg * 3.0) {
          cleanKidneysDays++;
        }
        if (dayGiLoad <= 120 && !hasHighCarbLowFiberSpike) {
          insulinControlDays++;
        }
      }
      if (dayOmega3Mg >= 1200 && (dayOmega6Mg <= 0 || dayOmega6Mg / dayOmega3Mg <= 4.5)) {
        omegaBalanceDays++;
      }
      if (dayKcal >= 800) {
        let microMetCount = 0;
        for (const [mKey, thr] of Object.entries(MICRO_HALF_RDA)) {
          if ((dayMicros[mKey] || 0) >= thr) microMetCount++;
        }
        if (microMetCount >= 4 || (dayFiberG >= 20 && dayFoods.size >= 4 && microMetCount >= 2)) {
          vitaminBalanceDays++;
        }
      }
    }
  }

  // Серия — строго назад от сегодняшнего локального дня.
  let streak = 0;
  let cursor = localIsoDate(now);
  while (loggedDays.has(cursor)) {
    streak++;
    cursor = shiftIsoDate(cursor, -1);
  }

  return {
    streak,
    diaryDays: loggedDays.size,
    diaryEntries,
    uniqueFoods: foods.size,
    mtorDays,
    fiberDays,
    peakFormDays,
    antiAmmoniaDays,
    omegaBalanceDays,
    cleanKidneysDays,
    insulinControlDays,
    vitaminBalanceDays,
  };
}

function readQuestCounters(): Pick<AchievementCounters, 'questsCompleted' | 'questScore'> {
  let questsCompleted = 0;
  const raw = readJson('he_quests_completed');
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const ids of Object.values(raw as Record<string, unknown>)) {
      if (!Array.isArray(ids)) continue;
      const unique = new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0));
      questsCompleted += unique.size;
    }
  }

  const scoreRaw = readJson('he_quest_score');
  const scoreNum = typeof scoreRaw === 'number' ? scoreRaw : Number(scoreRaw);
  const questScore = Number.isFinite(scoreNum) && scoreNum > 0 ? Math.floor(scoreNum) : 0;
  return { questsCompleted, questScore };
}

function readAchievementCounters(now: Date): AchievementCounters {
  const diary = readDiaryCounters(now);
  const quests = readQuestCounters();
  const savedPlans = readJsonArray('he_saved_nutrition_plans').filter(
    (p) => p !== null && typeof p === 'object',
  ).length;
  const weightEntries = readJsonArray('he_weight_log').filter((e) => e !== null && typeof e === 'object').length;
  return { ...diary, ...quests, savedPlans, weightEntries };
}

/**
 * id → реальный счётчик по факту дневника, воды, целей, квестов и анализов.
 */
function progressFromCounters(c: AchievementCounters): Record<string, number> {
  return {
    iron_will: c.streak,
    gourmet: c.uniqueFoods,
    // Основной источник — карта выполнений; баллы/10 — резерв на случай,
    // если карту чистили, а накопленный score остался.
    omega_check: Math.max(c.questsCompleted, Math.floor(c.questScore / 10)),
    mtor_master: c.mtorDays,
    detox_master: c.fiberDays,
    peak_form: c.peakFormDays,
    anti_ammonia: c.antiAmmoniaDays,
    omega_balance: c.omegaBalanceDays,
    clean_kidneys: c.cleanKidneysDays,
    insulin_control: c.insulinControlDays,
    vitamin_balance: c.vitaminBalanceDays,
  };
}

export function computeAchievements(now: Date = new Date()): Record<string, AchievementProgress> {
  // FIX button-audit: «биохимик» больше не мёртвое достижение — считаем записи дневника анализов.
  const _labEntries = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_lab_diary') || '[]');
      if (Array.isArray(raw)) return raw.length;
      if (raw && typeof raw === 'object') return Object.keys(raw).length;
      return 0;
    } catch {
      return 0;
    }
  })();
  const counters = readAchievementCounters(now);
  const sources = progressFromCounters(counters);
  // FIX (аудит NUT-14): счётчик анализов считался, но не попадал в прогресс.
  sources.biochemist = _labEntries;
  const result: Record<string, AchievementProgress> = {};
  for (const [id, target] of Object.entries(TARGETS)) {
    const raw = sources[id];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    const progress = Math.min(target, Math.max(0, Math.floor(value)));
    result[id] = { progress, unlocked: progress >= target };
  }
  return result;
}

/** Считает прогресс и сохраняет его в `he_achievements` для следующих запусков. */
export function syncAchievements(now: Date = new Date()): Record<string, AchievementProgress> {
  const progress = computeAchievements(now);
  try {
    const payload = JSON.stringify(progress);
    // Сравнение не даёт двум вкладкам бесконечно переписывать ключ и слать
    // друг другу storage-события.
    if (localStorage.getItem(ACHIEVEMENTS_KEY) !== payload) {
      localStorage.setItem(ACHIEVEMENTS_KEY, payload);
    }
  } catch {
    /* quota/private mode: UI всё равно получает посчитанный прогресс */
  }
  return progress;
}
