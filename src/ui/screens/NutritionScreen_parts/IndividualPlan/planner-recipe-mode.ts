/**
 * planner-recipe-mode.ts — режим генерации плана питания «по рецептам».
 *
 * Включается карточкой «🍳 По рецептам» в настройках генерации (localStorage he_planner_gen_mode).
 * Основные приёмы (Завтрак/Обед/Ужин) собираются из готовых рецептов БД:
 *   - на каждый приём подбирается 2–3 варианта (pickRecipeOptions), выбор — одним тапом;
 *   - рецепт собирается с АВТОРСКИМИ порциями (decomposeRecipe: ingredientIds + portions),
 *     а не равным сплитом ккал;
 *   - недобор/перебор дня закрывается ребалансом гибких слотов (перекусы/жиры/углеводы)
 *     до попадания дневных КБЖУ в ±3% от цели (без правки выбранного рецепта);
 *   - закупки (buildShoppingFromPlans) и «План готовки» (buildRecipeCookingPlan)
 *     строятся из фактических ингредиентов выбранных рецептов.
 *
 * Модуль чистый (без React) — покрывается прямыми тестами.
 */

import { FOOD_DB, FOOD_ALLERGEN_DIET } from '../../../../core/nutrition-database';
import type { FoodItem } from '../../../../core/nutrition-database';
import type { Recipe } from '../../../../engines/nutrition-periodization.engine';
import {
  decomposeRecipe,
  pickRecipesForMeal,
  scaleComponentAmount,
  recipeViolatesHardRestrictions,
} from './recipe-engine';
import { optimizeRecipePortionScales, maxRelativeDeviation } from './planner-recipe-optimizer';
import { isHighCarbDay, extremeCapacityProfile } from './planner-carb-density';
import {
  createDailyQuota,
  registerMealInQuota,
  blockedIdsForNextMeal,
  foodAvailableWithQuota,
  isProteinPowderId,
  isFleshProteinId,
  isFishId,
  stapleFamilyOf,
  isPortableFood,
  isWorkWindowMeal,
  isBreakfastBannedCarb,
  isBreakfastBannedProtein,
  hvStyleWidensTopups,
  HV_PRACTICAL_CARB_IDS,
  scaleQuotasForExtreme,
  CANNED_SUBSTITUTE,
} from './food-availability';
import {
  applyRealisticFloors,
  closeExtremeMicroGaps,
  applyMealFairness,
  applyPlateOverflowRelief,
  mergeDuplicateItems,
  RICE_BUCKET_IDS,
} from './meal-plan-engine';
import { correctDayToTargets, polishDayBilateral, PLANNER_CONVERGENCE_PCT } from './day-target-corrector';
import { matchesSelectedAllergen } from './planner-restrictions';
import { filterByIntolerance, type Intolerances } from './planner-preferences';
import { FIBER_HARD_CAP_G } from './planner-day-limits';
import { itemSodiumMg, naAfterResize } from './planner-meal-sodium';
import { toRawPurchaseAmount } from './planner-weight-mode';
import { getMicroFromFood } from './planner-micro-reader';
import { RDA_BASE } from './planner-micro-coverage';
import type { RecipeMatchOptions, CookProfile } from './recipe-engine';

// ─── Типы формы плана (совместимо с форматом IndividualPlanContext) ────

export interface PlanItemLike {
  name: string;
  id: string;
  amount: number;
  kcal: number;
  p: number;
  f: number;
  c: number;
  fiber?: number;
  leucine_mg?: number;
  /** §8.143 п. 10: кэш натрия (мг) — фолбэк читателя, когда плотности в FOOD_DB нет. */
  na?: number;
  role?: string;
}

export interface PlanTotalsLike {
  kcal: number;
  p: number;
  f: number;
  c: number;
  fiber?: number;
  leucine_mg?: number;
  /** §8.143 п. 10: натрий приёма/дня (мг). Нет поля — «не знаем», а не ноль. */
  na?: number;
}

export interface FlatRecipeOption {
  name: string;
  meal: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  prepTimeMin: number;
  usefulness?: number;
  description?: string;
  ingredients: string[];
  instructions: string[];
  tags: string[];
  difficulty?: string;
  ingredientIds?: string[];
  portions?: Record<string, number>;
  /** Масштаб порции рецепта к цели приёма (Aug 28, ×0.7-2.2) */
  appliedScale?: number;
  /** Р-2.2: «закрывает приём на ~N%» после масштаба с капами (90-110% = зелёный) */
  fitPct?: number;
}

export interface PlanMealLike {
  label?: string;
  time?: string;
  items: PlanItemLike[];
  totals: PlanTotalsLike;
  target?: { p?: number; f?: number; c?: number };
  rationale?: string[];
  /** Выбранный рецепт режима «по рецептам» */
  recipeApplied?: string;
  /** Полные данные выбранного рецепта (для карточки готовки) — JSON-safe */
  recipeAppliedData?: FlatRecipeOption;
  /** Второй рецепт в этом же приёме (два блюда на один приём) */
  recipeApplied2?: string;
  /** Данные второго рецепта */
  recipeAppliedData2?: FlatRecipeOption;
  /** 2–3 варианта на выбор (режим «по рецептам») */
  recipeOptions?: FlatRecipeOption[];
  /** Имена уже показанных вариантов — для кнопки «Другие варианты» */
  recipeOptionNames?: string[];
}

// ─── Консистентность КБЖУ (требование ≤3%) ─────────────────────────────

/** Отклонение калорийности от формулы 4Б+4У+9Ж, в % от kcal. */
export function kbjuFormulaDeviationPct(kcal: number, p: number, f: number, c: number): number {
  const k = Math.max(1, kcal);
  const formula = 4 * (p || 0) + 4 * (c || 0) + 9 * (f || 0);
  return (Math.abs(k - formula) / k) * 100;
}

// ─── Основные приёмы ────────────────────────────────────────────────────

export const MAIN_MEAL_LABELS = ['Завтрак', 'Обед', 'Ужин'] as const;

export function isMainMealLabel(label: string | undefined): boolean {
  return !!label && (MAIN_MEAL_LABELS as readonly string[]).includes(label);
}

export function mealTypeFromLabel(label: string | undefined): RecipeMatchOptions['mealType'] {
  switch (label) {
    case 'Завтрак':
      return 'breakfast';
    case 'Обед':
      return 'lunch';
    case 'Ужин':
      return 'dinner';
    default:
      return 'snack';
  }
}

// ─── Варианты рецептов ─────────────────────────────────────────────────

/** Плоская JSON-safe копия рецепта для хранения прямо в плане (персист в localStorage). */
export function flattenRecipeOption(r: Recipe): FlatRecipeOption {
  return {
    name: r.name,
    meal: r.meal,
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    prepTimeMin: r.prepTimeMin,
    usefulness: r.usefulness,
    description: r.description,
    ingredients: [...(r.ingredients || [])],
    instructions: [...(r.instructions || [])],
    tags: [...(r.tags || [])],
    difficulty: r.difficulty,
    ingredientIds: r.ingredientIds ? [...r.ingredientIds] : undefined,
    portions: r.portions ? { ...r.portions } : undefined,
  };
}

/** Обратная сборка Recipe-подобного объекта из плоского варианта (для decomposeRecipe). */
export function rebuildRecipeFromFlat(flat: FlatRecipeOption): Recipe {
  return {
    name: flat.name,
    meal: flat.meal,
    prepTimeMin: flat.prepTimeMin ?? 15,
    kcal: flat.kcal,
    protein: flat.protein,
    fat: flat.fat,
    carbs: flat.carbs,
    ingredients: flat.ingredients || [],
    instructions: flat.instructions || [],
    tags: flat.tags || [],
    difficulty: flat.difficulty as Recipe['difficulty'],
    ingredientIds: flat.ingredientIds,
    portions: flat.portions,
  };
}

/**
 * Совместимость двух рецептов в ОДНОМ приёме. Два блюда не должны быть:
 *  (а) одним и тем же рецептом (дубль);
 *  (б) из одного «профиля» основного белка (две курицы / два коровьих);
 *  (в) однотипной углеводной основой (две каши / две пасты).
 * Возвращает {compatible, reason} — reason = подсказка пользователю при отказе.
 */
export function recipeCompatibility(
  a: Recipe & { ingredientIds?: string[] },
  b: Recipe & { ingredientIds?: string[] },
): { compatible: boolean; reason: string } {
  if (a.name === b.name) return { compatible: false, reason: 'Это уже выбранный рецепт этого приёма' };
  const idsA = a.ingredientIds || [];
  const idsB = b.ingredientIds || [];
  const aSet = new Set(idsA);
  // Пересечение ингредиентов-«основ»: если два рецепта делят ≥2 ключевых продукта, вероятен дубль-профиль.
  const shared = idsB.filter((id) => aSet.has(id));
  // DATA-06b: после материализации алиасов в ingredientIds попали чеснок/лук/лимон/специи.
  // Это ароматика, а не «ключевой продукт»: два разных блюда с чесноком не дубль-профиль.
  const isAromatic = (id: string) => /^(garlic|onion|veg_onion_red|lemon|lime|herb_|spice_)/.test(id);
  const sharedKey = shared.filter((id) => {
    if (isAromatic(id)) return false;
    const f = FOOD_DB.find((x) => x.id === id);
    if (!f) return false;
    const cat = f.category;
    return cat === 'protein' || cat === 'grain' || cat === 'carb' || cat === 'veg_fruit' || cat === 'fast_food';
  });
  if (sharedKey.length >= 3)
    return { compatible: false, reason: `Слишком похожи по составу (${sharedKey.length} общих ключевых продукта)` };
  // v2.1: 2 общих ключевых — НЕ блок (иначе второй рецепт почти никогда не добавляется:
  // любые два мясных с рисом делят ≥2). Разнообразие решает ротация дня, а не запрет.
  return { compatible: true, reason: '' };
}

/**
 * Топ-N кандидатов рецептов под приём, исключая уже показанные/использованные имена.
 */
export function pickRecipeOptions(
  recipes: Recipe[],
  opts: RecipeMatchOptions,
  count: number = 3,
  excludeNames?: Set<string>,
): Recipe[] {
  const pool = excludeNames && excludeNames.size > 0 ? recipes.filter((r) => !excludeNames.has(r.name)) : recipes;
  return pickRecipesForMeal(pool, opts, count);
}

/**
 * Опция B гейта второго рецепта (план 8.2): «ужать первый, чтобы влез второй».
 * Масштабирует пункты ядра первого рецепта коэффициентом ratio (ядро = ingredientIds
 * первого; без ids — весь приём целиком, сайды/добивки не трогаем когда ids есть).
 * Возвращает ужатые items + освобождённые ккал. Чистая функция (тестируется).
 */
export function shrinkFirstForSecond(
  items: PlanItemLike[],
  coreIds: Set<string> | null,
  ratio: number = 0.65,
): { items: PlanItemLike[]; freedKcal: number } {
  const r = Math.max(0.3, Math.min(0.9, ratio));
  const before = sumMealTotals(items).kcal;
  const next = items.map((it) => {
    const isCore = !coreIds || coreIds.has(it.id);
    if (!isCore) return it;
    return scaleItem(it, Math.max(5, Math.round((it.amount || 0) * r)));
  });
  const after = sumMealTotals(next).kcal;
  return { items: next, freedKcal: Math.max(0, before - after) };
}

// ─── Сборка приёма из рецепта (авторские порции) ───────────────────────

/**
 * Разбирает рецепт в items плана через decomposeRecipe (ingredientIds+portions → FOOD_DB).
 * Возвращает null, если разбор не дал ни одного продукта (вызывающий код падает обратно
 * на старую логику равного сплита).
 */
export function buildRecipeMealItems(recipe: Recipe): PlanItemLike[] | null {
  let items: ReturnType<typeof decomposeRecipe>;
  try {
    items = decomposeRecipe(recipe);
  } catch {
    return null;
  }
  if (!items || items.length === 0) return null;
  return items.map((it) => ({
    name: it.name,
    id: it.id,
    amount: it.amount,
    kcal: it.kcal,
    p: it.p,
    f: it.f,
    c: it.c,
    fiber: it.fiber,
    leucine_mg: it.leucine_mg,
    role: it.role,
  }));
}

/**
 * Масштабирует декомпозицию рецепта под ЦЕЛЬ приёма ПОРЦИЯМИ (исходный рецепт = 1 порция):
 * идеальный непрерывный масштаб (ккал-дистанция с капами Б/Ж/У) квантуется в человеческий
 * ряд ×0.5 / ×1 / ×1.5 / ×2 / ×2.5 / ×3 — «Рецепт ×1.5 порции», а не «×1.37». Атлет 100 кг
 * и 80 кг получают РАЗНОЕ число порций одного рецепта. Возвращает null при пустой
 * декомпозиции, иначе {items, scale, portions}.
 */
export function scaleRecipeToTarget(
  recipe: Recipe,
  target: { kcal: number; p?: number; f?: number; c?: number },
  athleteWeightKg: number = 80,
  opts?: { highCarb?: boolean },
): { items: PlanItemLike[]; scale: number; portions: number } | null {
  const built = buildRecipeMealItems(recipe);
  if (!built || built.length === 0) return null;
  const t = sumMealTotals(built);
  const kcal = Math.max(50, t.kcal || 1);
  // Итерация D: потолок от ЦЕЛИ приёма (обед 900+ ккал → ×3 независимо от веса атлета),
  // капы шире на high-carb (У 1.8/Б 1.4 — белок доберётся топ-апом, а угли нет).
  const _byWeight = athleteWeightKg >= 120 ? 3.0 : athleteWeightKg >= 110 ? 2.8 : athleteWeightKg >= 100 ? 2.5 : 2.2;
  const _byTarget = target.kcal >= 900 ? 3.0 : target.kcal >= 700 ? 2.8 : 2.2;
  const heavyScaleMax = Math.max(_byWeight, _byTarget);
  const tp = target.p ?? 30,
    tf = target.f ?? 15,
    tc = target.c ?? 40;
  // Авто-high-carb: приём с целью ≥120 г У — те же широкие капы без явного флага.
  const _hc = opts?.highCarb ?? tc >= 120;
  const _pc = _hc ? 1.4 : 1.2;
  const _cc = _hc ? 1.8 : 1.2;
  let s = Math.max(0.5, Math.min(heavyScaleMax, target.kcal / kcal));
  let macroCapped = false;
  if (t.p > 0) {
    const pc = (_pc * tp) / t.p;
    if (pc < s) {
      s = pc;
      macroCapped = true;
    }
  }
  if (t.f > 0) {
    const fc = (1.5 * tf) / t.f;
    if (fc < s) {
      s = fc;
      macroCapped = true;
    }
  }
  if (t.c > 0) {
    const cc = (_cc * tc) / t.c;
    if (cc < s) {
      s = cc;
      macroCapped = true;
    }
  }
  // P1-фикс: порционный пол ×0.5 молча отменял макро-кап (рецепт «орехи+мёд»
  // возвращался ×0.5 = 4.9× жировой цели приёма). Катастрофический кап (<0.35 —
  // порция физически не даёт ни одного приёма) → честный null; умеренный (0.35–0.5)
  // — прежнее поведение (минимальная порция, остаток добирают топ-апы).
  if (macroCapped && s < 0.35) return null;
  // Чистка-2026: квантование в порционный ряд (исходный рецепт = 1 порция).
  // Итерация D: ряд продлён до ×5 (компонентный скейл не ломает специи/масло).
  const PORTION_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5];
  let best = PORTION_STEPS[0];
  let bestDist = Infinity;
  for (const st of PORTION_STEPS) {
    if (st > Math.max(0.5, s) + 1e-9) break;
    const d = Math.abs(st - s);
    if (d < bestDist - 1e-9 || (Math.abs(d - bestDist) < 1e-9 && st > best)) {
      bestDist = d;
      best = st;
    }
  }
  s = best;
  const scaled = built.map((it) => scaleItem(it, scaleComponentAmount(it.id, it.amount || 0, s)));
  return { items: scaled, scale: s, portions: s };
}

export function sumMealTotals(items: PlanItemLike[]): PlanTotalsLike {
  return {
    kcal: items.reduce((s, i) => s + (i.kcal || 0), 0),
    p: Math.round(items.reduce((s, i) => s + (i.p || 0), 0) * 10) / 10,
    f: Math.round(items.reduce((s, i) => s + (i.f || 0), 0) * 10) / 10,
    c: Math.round(items.reduce((s, i) => s + (i.c || 0), 0) * 10) / 10,
    fiber: Math.round(items.reduce((s, i) => s + (i.fiber || 0), 0) * 10) / 10,
    // P1-агрегаты: лейцин раньше терялся при пересчёте totals (syncToWeek/импорт),
    // из-за чего суммы дня расходились с products-значением.
    leucine_mg: Math.round(items.reduce((s, i) => s + (i.leucine_mg || 0), 0)),
  };
}

/**
 * §8.143 п. 8(3): тоталы приёма после изменения ГРАММ (трим квот, белковый добор в перекус).
 * `sumMealTotals` не знает натрия, а приёмы движка ведут `totals.na` (`planner-meal-sodium.ts`).
 * При слепом пересчёте поле исчезало и известный натрий терялся.
 *
 * Правило (§10.6 ревью): натрий ПЕРЕСЧИТЫВАЕТСЯ из текущих позиций и пишется, если сумма
 * известна (> 0) — независимо от того, было ли поле в старых тоталах. Прежний гейт «поле было»
 * терял соль навсегда у планов, импортированных без `totals.na` (старые экспорты): позиции
 * знали натрий, но каждая пересборка отказывалась его записать. Старое число при этом НЕ
 * переносится: сумма берётся из позиций, поэтому относиться к прежней тарелке не может.
 * Неизвестная сумма — поля нет: честное «не знаем», а не ноль.
 */
export function totalsAfterGramChange(m: {
  items?: PlanItemLike[];
  totals?: PlanTotalsLike & { na?: number };
}): PlanTotalsLike {
  const items = ((m && m.items) || []) as PlanItemLike[];
  const t = sumMealTotals(items as any);
  const naSum = Math.round(items.reduce((s: number, it: any) => s + itemSodiumMg(it), 0));
  if (naSum > 0) t.na = naSum;
  return t;
}

export function sumDayTotals(meals: PlanMealLike[]): PlanTotalsLike {
  const t: PlanTotalsLike = {
    kcal: meals.reduce((s, m) => s + (m.totals?.kcal || 0), 0),
    p: Math.round(meals.reduce((s, m) => s + (m.totals?.p || 0), 0) * 10) / 10,
    f: Math.round(meals.reduce((s, m) => s + (m.totals?.f || 0), 0) * 10) / 10,
    c: Math.round(meals.reduce((s, m) => s + (m.totals?.c || 0), 0) * 10) / 10,
    fiber: Math.round(meals.reduce((s, m) => s + (m.totals?.fiber || 0), 0) * 10) / 10,
    leucine_mg: Math.round(meals.reduce((s, m) => s + (m.totals?.leucine_mg || 0), 0)),
  };
  // §8.143 п. 10: день держит натрий по тому же правилу, что приём (`totalsAfterGramChange`):
  // поле есть, только если оно известно хотя бы у одного приёма и сумма > 0; «не знаем» — нет
  // поля, а не ноль. Иначе UI-пересборка дня (`sumDayTotals`) стирала соль приёмов.
  const naSum = Math.round(meals.reduce((s, m) => s + (typeof m?.totals?.na === 'number' ? m.totals.na : 0), 0));
  if (naSum > 0 && meals.some((m) => typeof m?.totals?.na === 'number')) t.na = naSum;
  return t;
}

// ─── Ребаланс дня (недобор/перебор → ±3%) ──────────────────────────────

/**
 * Финальное слияние дублей id внутри приёма: один продукт — один пункт
 * («рисовый крем 63 + 70» → «рисовый крем 133»). Суммы сохраняются, kcal — из
 * формулы. Мутирует meals in-place (вызывается перед отдачей дня).
 */
export function mergeSameIdItems(meals: PlanMealLike[]): void {
  for (const m of meals) {
    const items = m.items || [];
    if (items.length < 2) continue;
    const seen = new Map<string, PlanItemLike>();
    const order: string[] = [];
    for (const it of items) {
      const ex = seen.get(it.id);
      if (ex) {
        ex.amount = (ex.amount || 0) + (it.amount || 0);
        ex.p = Math.round(((ex.p || 0) + (it.p || 0)) * 10) / 10;
        ex.f = Math.round(((ex.f || 0) + (it.f || 0)) * 10) / 10;
        ex.c = Math.round(((ex.c || 0) + (it.c || 0)) * 10) / 10;
        ex.fiber =
          ex.fiber != null || it.fiber != null ? Math.round(((ex.fiber || 0) + (it.fiber || 0)) * 10) / 10 : undefined;
        ex.leucine_mg =
          ex.leucine_mg != null || (it as any).leucine_mg != null
            ? Math.round((ex.leucine_mg || 0) + ((it as any).leucine_mg || 0))
            : undefined;
        ex.kcal = Math.round(4 * (ex.p || 0) + 9 * (ex.f || 0) + 4 * (ex.c || 0));
        // §8.143 п. 10.7 (ревью-2): кэш `na` второго экземпляра терялся — у составных блюд
        // (id вне FOOD_DB) сумма позиций после merge читала только первый кэш и недосчитывала.
        // Зеркало движка (`meal-plan-engine.mergeDuplicateItems` уже суммирует `na`).
        if (ex.na != null || it.na != null) ex.na = (ex.na || 0) + (it.na || 0);
      } else {
        seen.set(it.id, { ...it });
        order.push(it.id);
      }
    }
    if (seen.size !== items.length) {
      m.items = order.map((id) => seen.get(id)!);
      m.totals = totalsAfterGramChange(m);
    }
  }
}

export interface DayMacroTargets {
  kcal: number;
  p: number;
  f: number;
  c: number;
}

/**
 * §8.97 (приоритет владельца «вёдра >500 г и реальные видимые дефекты»): порционная
 * гигиена дня перед закрывателем. Ни один напиток, сладость, белок-«наполнитель» или
 * овощной гарнир не может быть «вёдром»:
 *  • молоко/кефир/айран/ряженка — ≤300 г на приём (стакан), а не 535 г;
 *  • мёд/джем/варенье — ≤60 г (ложка/порция), а не 115 г = 94 г углеводов;
 *  • яичный белок как белок-наполнитель — ≤2.5 г/кг (не ниже 200 г: ≈6 белков), а не 326 г.
 * Овощи сознательно НЕ капятся: замер показал, что жёсткий кап ломает канон дня
 * (100 кг cut/5/отд P1.8: У −7.4%), потому что овощи там — носитель углеводов (долг B16).
 * Снимаемые граммы НЕ «выбрасываются» молча: день после этой правки проходит обычный
 * закрыватель (§8.96), который добирает освободившиеся углеводы плотным носителем в
 * приёмах с комнатой тарелки. Ядра рецептов (ingredientIds) не трогаются — их напиток
 * ограничен отдельно на этапе масштабирования (recipe-engine «drink»).
 */
/**
 * §8.101 (B16): «овощ-носитель» vs «овощ-гарнир».
 *
 * Дефект (замер, 56 ячеек): овощи используются как носитель углеводов, когда в приёме нет
 * места под крахмал. Примеры: `100 cut/5/отд P1.8` — обед «капуста 243 + помидор 243 +
 * огурец 243» = 729 г, из них 32 г У при 58 г У приёма (55%), тарелка 969 г;
 * `70 cut/5/отд P1.8` — ужин «брокколи 300 + лук 100», 30 из 42 г У (71%);
 * `70 cut/4/трен P2.4` — ужин «брокколи 309 + лук 52», 26 из 28 г У (93%).
 *
 * Прежняя попытка (жёсткий кап 400 г) срезала 30 г У и уводила день 3.1% → 7.4% — потому что
 * овощ был НОСИТЕЛЕМ, а замены не было. Здесь не срез, а ПЕРЕНОС: углеводы овоща уезжают в
 * крахмалистый носитель того же приёма, овощ остаётся гарниром (≥ `250 × ws`), тарелка легчает.
 *
 * Приёмка (как у закрывателя §8.96): правка принимается, только если ни одна ось дня не
 * вышла из канона 3%, худшая ось не хуже `max(до + 0.35 п.п., 3%)` (допуск на округление
 * порций) и клетчатка дня не упала ниже 25 г (иначе «овощ-носитель» был единственным её
 * источником). Иначе — полный откат приёма.
 * Ядра рецептов не трогаются: овощ из `ingredientIds` остаётся как есть.
 *
 * Возвращает ноты по совершённым переносам (для честного лога дня).
 */
export function applyVegCarrierHygiene(
  meals: PlanMealLike[],
  targets: { kcal: number; p: number; f: number; c: number },
  opts?: { weightKg?: number },
): string[] {
  const notes: string[] = [];
  const ws = Math.max(1, Math.min(1.6, (Number(opts?.weightKg) || 80) / 80));
  // Гарнирный норм: 250 г × ws (70 кг — 250, 100 кг — 310, 160 кг — 400). Ниже — «салат».
  const targetVegG = Math.round((250 * ws) / 10) * 10;
  const _sweetOrDrink =
    /honey|jam|sugar|syrup|condens|milk|kefir|yogurt|juice|smoothie|isotonic|amilo|мед|мёд|варень|сахар|сироп|сгущ|молок|кефир|йогурт|сок|нектар|смузи/i;
  const _grain =
    /круп|хлопь|рис|греч|булгур|кукуруз|полент|макарон|овсян|пшен|перлов|киноа|тальятел|спагетт|кускус|соба|нут\b|чечев/i;
  const isPeri = (m: any): boolean =>
    !!(m as any)?._insulinWindow ||
    ['preworkout', 'postworkout', 'intra'].includes(String((m as any)?.type || '')) ||
    /предтрен|пост-трен|intra/i.test(String((m as any)?.label || ''));
  const coreOf = (m: any): Set<string> =>
    new Set(
      [...(((m as any)?.ingredientIds as any[]) || []), ...(((m as any)?.recipeIngredientIds as any[]) || [])].map(
        String,
      ),
    );
  const axesOf = (t: any) => {
    const d = (a: number, b: number) => (b > 0 ? (Math.abs(a - b) / b) * 100 : 0);
    return {
      k: d(t.kcal || 0, targets.kcal || 0),
      f: d(t.f || 0, targets.f || 0),
      c: d(t.c || 0, targets.c || 0),
      pUnder: Math.max(0, ((targets.p || 0) - (t.p || 0)) / Math.max(1, targets.p || 1)) * 100,
    };
  };
  const worstOf = (a: { k: number; f: number; c: number; pUnder: number }) => Math.max(a.k, a.f, a.c, a.pUnder);
  const fiberOf = (): number =>
    (meals as any[]).reduce(
      (s: number, m: any) => s + (m.items || []).reduce((ss: number, it: any) => ss + (Number(it.fiber) || 0), 0),
      0,
    );
  const resize = (m: any, it: any, newAmount: number): void => {
    const r = newAmount / Math.max(1, it.amount || 1);
    it.amount = Math.round(newAmount);
    it.p = Math.round((it.p || 0) * r * 10) / 10;
    it.f = Math.round((it.f || 0) * r * 10) / 10;
    it.c = Math.round((it.c || 0) * r * 10) / 10;
    it.kcal = Math.round(4 * (it.p || 0) + 9 * (it.f || 0) + 4 * (it.c || 0));
    if (it.fiber != null) it.fiber = Math.round((it.fiber || 0) * r * 10) / 10;
    m.totals = totalsAfterGramChange(m);
  };

  for (const m of meals as any[]) {
    if (isPeri(m)) continue;
    const items = (m.items || []) as any[];
    const core = coreOf(m);
    const veg = items.filter((it: any) => String(it?.role || '') === 'veg' && !core.has(String(it.id)));
    if (veg.length === 0) continue;
    const vegG = veg.reduce((s: number, it: any) => s + (Number(it.amount) || 0), 0);
    if (vegG < targetVegG + 40) continue; // запас <40 г над нормой — салат, а не носитель
    const vegC = veg.reduce((s: number, it: any) => s + (Number(it.c) || 0), 0);
    const mealC = items.reduce((s: number, it: any) => s + (Number(it.c) || 0), 0);
    if (!(mealC > 0) || vegC < 0.4 * mealC) continue; // овощ не несёт углеводы приёма

    const snapItems = items.map((x: any) => ({ ...x }));
    const snapTotals = { ...(m.totals || {}) };
    const t0 = sumDayTotals(meals as any);
    const a0 = axesOf(t0);
    const worst0 = worstOf(a0);
    const fiber0 = fiberOf();
    const carbsBefore = vegC;
    const kcalVegBefore = veg.reduce((s: number, it: any) => s + (Number(it.kcal) || 0), 0);
    // 1) Овощ — гарнир: ужимаем пропорционально до нормы, каждый пункт ≥60 г.
    let left = 0;
    for (const it of veg) {
      const share = (Number(it.amount) || 0) / Math.max(1, vegG);
      const want = Math.max(60, Math.round((targetVegG * share) / 5) * 5);
      if (want < (Number(it.amount) || 0)) resize(m, it, want);
      left += Math.max(Number(it.amount) || 0, 0);
    }
    const carbsAfter = veg.reduce((s: number, it: any) => s + (Number(it.c) || 0), 0);
    const freed = carbsBefore - carbsAfter;
    const kcalFreed = kcalVegBefore - veg.reduce((s: number, it: any) => s + (Number(it.kcal) || 0), 0);
    if (freed < 8) {
      m.items = snapItems;
      m.totals = snapTotals;
      continue;
    }
    // 2) Крахмалистый носитель: сначала существующий в приёме, иначе — плотная крупа.
    let host: any = items
      .filter(
        (it: any) =>
          (it.role === 'carb_slow' || it.role === 'carb_fast') &&
          !core.has(String(it.id)) &&
          !it._fixedGrams &&
          !_sweetOrDrink.test(`${it.id || ''} ${it.name || ''}`) &&
          (Number(it.c) || 0) / Math.max(1, Number(it.amount) || 1) >= 0.15 &&
          (Number(it.amount) || 0) < 400,
      )
      .sort(
        (a: any, b: any) =>
          (Number(b.c) || 0) / Math.max(1, Number(b.amount) || 1) -
          (Number(a.c) || 0) / Math.max(1, Number(a.amount) || 1),
      )[0];
    if (host) {
      const kPerG = Math.max(0.2, (Number(host.kcal) || 0) / Math.max(1, Number(host.amount) || 1));
      const add = Math.max(10, Math.round(kcalFreed / kPerG / 5) * 5);
      resize(m, host, Math.min(400, (Number(host.amount) || 0) + add));
    } else {
      // Носитель выбираем по МАКРО-НЕЙТРАЛЬНОСТИ, а не по плотности углеводов: овощ отдаёт
      // почти только углеводы (жир/белок ≈ 0), и «плотная крупа» с 2 г жира на 100 г уводила
      // жир дня из канона — приёмка справедливо отклоняла перенос (100 cut/5/отд P1.8: 58/58).
      // Цена 1 г углеводов = 9×жир + 4×белок на 100 г, делённое на углеводы на 100 г.
      const _costOf = (f: any): number => {
        const c100 = Number(f.carbs) || 0;
        return c100 > 0 ? (9 * (Number(f.fat) || 0) + 4 * (Number(f.protein) || 0)) / c100 : Infinity;
      };
      const fd = (FOOD_DB as any[])
        .filter(
          (f: any) =>
            _grain.test(String(f.name || '')) &&
            !_sweetOrDrink.test(String(f.name || '')) &&
            (Number(f.carbs) || 0) >= 12 &&
            (Number(f.fat) || 0) <= 3,
        )
        .sort((a: any, b: any) => _costOf(a) - _costOf(b) || (Number(b.carbs) || 0) - (Number(a.carbs) || 0))[0];
      if (!fd) {
        m.items = snapItems;
        m.totals = snapTotals;
        continue;
      }
      const dens = Math.max(0.1, (Number(fd.carbs) || 0) / 100);
      const kPerG = Math.max(0.2, (Number(fd.kcal) || 0) / 100);
      // Граммы считаем ПО ОСВОБОДИВШИМСЯ ККАЛ, а не по углеводам. Овощ отдаёт воду и
      // клетчатку, поэтому «1 г У овоща» ≠ «1 г У крупы»: перенос по углеводам поднимал
      // ккал дня на 12–20 и выбивал день из канона (100 cut/5/отд P1.8: 2.96% → 3.4%,
      // приёмка отклоняла перенос и вёдра овощей оставались). Ккал-нейтральный перенос
      // проходит приёмку и на замере 56 ячеек дал лучший канон: 9 ячеек вне 3% против 10,
      // две ячейки улучшились (70 cut/5/отд P1.8 2.5 → 1.7, 100 cut/5/отд P1.8 3.2 → 2.8).
      // Остаток углеводов добирает закрыватель — новый пункт не ядро, он редактируем.
      const grams = Math.max(10, Math.round((kcalFreed > 0 ? kcalFreed / kPerG : freed / dens) / 5) * 5);
      host = scaleItem(
        {
          name: fd.name,
          id: fd.id,
          amount: 100,
          kcal: Math.round(fd.kcal || 0),
          p: fd.protein || 0,
          f: fd.fat || 0,
          c: fd.carbs || 0,
          fiber: fd.fiber || 0,
          role: 'carb_slow',
        } as any,
        grams,
      ) as any;
      m.items = [...(m.items || []), host];
      m.totals = totalsAfterGramChange(m);
    }
    // 3) Приёмка: день не стал хуже, канон цел, клетчатка дня ≥25 г.
    const t1 = sumDayTotals(meals as any);
    const a1 = axesOf(t1);
    const brokeCanon = (['k', 'f', 'c'] as const).some((ax) => a0[ax] <= 3 + 1e-9 && a1[ax] > 3 + 1e-9);
    const fiber1 = fiberOf();
    // Допуск приёмки: перенос ккал-нейтрален, но округление порций даёт ±0.3 п.п. Строгий
    // «не хуже» отбрасывал все переносы на днях, стоящих у самой границы канона
    // (100 cut/5/отд P1.8: 2.96% ккал), и вёдра овощей оставались. Допуск ±0.35 п.п.
    // ограничен сверху каноном 3%: замер 56 ячеек — поломок канона 0.
    if (brokeCanon || worstOf(a1) > Math.max(worst0 + 0.35, 3.0) || fiber1 < 25 || fiber1 < fiber0 - 12) {
      m.items = snapItems;
      m.totals = snapTotals;
      continue;
    }
    notes.push(
      `🥗 «${String(m.label || m.type)}»: овощи ${Math.round(vegG)} → ${Math.round(left)} г, ` +
        `углеводы перенесены в ${host.name} (${Math.round(Number(host.amount) || 0)} г) — ` +
        `тарелка ${Math.round(items.reduce((s: number, it: any) => s + (Number(it.amount) || 0), 0))} г`,
    );
  }
  return notes;
}

export function applyPortionHygiene(meals: PlanMealLike[], opts?: { weightKg?: number }): string[] {
  const notes: string[] = [];
  const w = Number(opts?.weightKg) || 80;
  // Белок-наполнитель масштабируется массой: 70 кг → 200 г (6 белков), 140 кг → 350 г.
  // Абсолютный кап 200 г срезал Б на 3.5% у 140 кг (protein floor дня).
  const eggCap = Math.max(200, Math.round((w * 2.5) / 10) * 10);
  const capOf = (it: any): { cap: number; why: string } | null => {
    const key = `${it?.id || ''} ${it?.name || ''}`;
    if (/молок|кефир|айран|ряженк|buttermilk|(^|\s)(milk|kefir|ayran|ryazhenka)/i.test(key))
      return { cap: 300, why: 'напиток' };
    if (/мёд|мед|варень|джем|honey|jam|marmalade/i.test(key)) return { cap: 60, why: 'сладость' };
    // §8.101b: концентрированные приправы в роли «овоща». Замер: `120 mass/5/трен P1.8`,
    // ужин «помидор 155 + томатная паста 155 + лук 155» — 155 г томатной пасты это
    // полтора тюбика, а не овощ (47 г У из пасты). Паста/кетчуп — приправа, 50 г хватает
    // на вкус; снятые углеводы закрыватель добирает крахмалом.
    if (/томатная паста|паста томатная|томат-паста|tomato paste|кетчуп|ketchup/i.test(key))
      return { cap: 50, why: 'приправа' };
    if (/egg_white|яичный белок/i.test(key)) return { cap: eggCap, why: 'белок-наполнитель' };
    return null;
  };
  const _shrink = (m: PlanMealLike, it: PlanItemLike, to: number) => {
    const from = Number(it.amount) || 0;
    if (to < 5 || to >= from) return;
    const r = to / Math.max(1, from);
    it.amount = Math.round(to);
    it.p = Math.round((it.p || 0) * r * 10) / 10;
    it.f = Math.round((it.f || 0) * r * 10) / 10;
    it.c = Math.round((it.c || 0) * r * 10) / 10;
    it.kcal = Math.round(4 * (it.p || 0) + 9 * (it.f || 0) + 4 * (it.c || 0));
    if (it.fiber != null) it.fiber = Math.round((it.fiber || 0) * r * 10) / 10;
    if ((it as any).leucine_mg != null) (it as any).leucine_mg = Math.round(((it as any).leucine_mg || 0) * r);
    notes.push(
      `Порция: ${it.name} ${from} → ${it.amount} г («${String(m.label || (m as any).type)}»: ${capOf(it)?.why || 'порция'} не гарнир)`,
    );
  };
  for (const m of meals) {
    const items = m.items || [];
    const core = new Set(((m as any).ingredientIds || (m as any).recipeIngredientIds || []).map(String));
    for (const it of items) {
      if (core.has(String(it.id))) continue; // ядро рецепта — не наше дело
      const c = capOf(it);
      if (c && (it.amount || 0) > c.cap) {
        _shrink(m, it, c.cap);
        // Приправа не должна отрасти обратно: закрыватель (§8.96) добирает углеводы в том
        // числе ростом существующих пунктов, и без метки паста возвращалась к 155 г
        // (замер: кап применялся, но день заканчивался с пастой 155). `_fixedGrams`
        // закрыватель уважает (scaleItem → return it).
        if (c.why === 'приправа') (it as any)._fixedGrams = true;
      }
    }
    // §8.97b (долг B16): овощи НЕ каплю. Замер: жёсткий кап 400 г (243×3 = 729 г) срезал
    // 30 г У у 100 кг cut/5/отд P1.8 и уводил день из канона 3.1% → 7.4% — овощи там
    // выступают носителем углеводов, а не «салатом». Правильное лечение — модель
    // «овощ-носитель vs овощ-гарнир», а не бланкетный срез (см. аудит §8.97b).
    if (notes.length && items.length) m.totals = totalsAfterGramChange(m);
  }
  return notes;
}

/**
 * §8.96 (требование владельца «3% должно быть обеспечено всегда»): финальное сведение
 * РЕЦЕПТУРНОГО дня в канон — и ДОБОР, и СРЕЗ.
 *
 * Почему понадобилось: все прежние стадии умели только ЛИТЬ. Замер матрицы 18 профилей ×
 * 2 границы белка показал остатки, которые не лечатся добавками:
 *   · 70 кг cut/4/трен: 1874/136/37/250 при цели 1820/126/40/239 — ккал +3.0, Ж −7.5, У +4.6.
 *     «Долить 3 г масла» выбрасывало ккал из канона (+4.5%), а срезать углеводы было некому.
 *   · 140 кг mass/6/трен: У +3.6 при ккал +2.0 — нужен срез носителя, не добор.
 *
 * Правила (жёсткие, чтобы не «продавливать» сходимость за счёт качества):
 *  1) ЯДРА рецептов не трогаются — режем/растим только сайд-добивки (не из `ingredientIds`).
 *  2) Инсулиновые окна и `_fixedGrams` (порционные полы) не трогаются.
 *  3) Шаг — ОДНА правка (масло / носитель / белковый пункт), приёмка только если худшая ось
 *     дня падает И ни одна ось, бывшая в каноне ≤3%, из него не выходит.
 *  4) Белок — ПОЛ (§8.91): перебор Б не дефект, недобор — дефект.
 *
 * Возвращает заметки по совершённым правкам (для честного лога дня).
 */
export function closeRecipeDayToCanon(
  meals: any[],
  targets: DayMacroTargets,
  opts?: {
    excludedIds?: Set<string>;
    maxSteps?: number;
    weightKg?: number;
  },
): string[] {
  const notes: string[] = [];
  const excluded = opts?.excludedIds;
  const maxSteps = opts?.maxSteps ?? 10;
  // §8.97: добор растёт ТОЛЬКО в крахмалистый носитель. До правки закрыватель «доращивал»
  // то, что было плотнее по углеводам: мёд (115 г = 94 г У) и молоко (535 г = 25 г У) —
  // завтрак 120 кг mass/5/трен P2.4 весил 1365 г при капе 975. Это не «лёгкий добор»,
  // это сироп и напиток вместо гарнира.
  const _sweetOrDrink =
    /honey|jam|sugar|syrup|condens|milk|kefir|yogurt|juice|smoothie|isotonic|amilo|мед|мёд|варень|сахар|сироп|сгущ|молок|кефир|йогурт|сок|нектар|смузи/i;
  const isStarchCarrier = (it: any): boolean => {
    if (_sweetOrDrink.test(`${it?.id || ''} ${it?.name || ''}`)) return false;
    return (it?.c || 0) / Math.max(1, it?.amount || 1) >= 0.1; // ≥10 г У / 100 г
  };
  // Та же физическая норма тарелки, что в движке (§8.95): 650 г × ws, якорь 80 кг.
  // §8.97b: кап здесь МЯГКИЙ (+25% аварийного запаса). Жёсткий кап ломал канон:
  // 100 кг mass/4/отд P1.8 оставался 3459/190/78/499 (У −7.6%), потому что все
  // основные приёмы уже стояли у капа и добор был запрещён полностью.
  const _wsPlate = Math.max(1, Math.min(1.6, (opts?.weightKg || 80) / 80));
  const plateCap = Math.round(650 * _wsPlate * 1.25);
  const solidOf = (m: any): number =>
    (m.items || [])
      .filter((i: any) => !['liquid', 'supplement'].includes(String(i?.role || '')))
      .reduce((s: number, i: any) => s + (Number(i?.amount) || 0), 0);
  const plateRoom = (m: any): number => plateCap - solidOf(m);
  const axesOf = (t: any) => {
    const d = (a: number, b: number) => (b > 0 ? (Math.abs(a - b) / b) * 100 : 0);
    return {
      k: d(t.kcal || 0, targets.kcal || 0),
      f: d(t.f || 0, targets.f || 0),
      c: d(t.c || 0, targets.c || 0),
      pUnder: Math.max(0, ((targets.p || 0) - (t.p || 0)) / Math.max(1, targets.p || 1)) * 100,
    };
  };
  const worstOf = (a: { k: number; f: number; c: number; pUnder: number }) => Math.max(a.k, a.f, a.c, a.pUnder);
  // Ядро приёма: продукт из ingredientIds любого рецепта приёма. Без ids — ядро всё.
  const coreIdsOf = (m: any): Set<string> | null => {
    if (!m?.recipeApplied && !m?.recipeApplied2) return null;
    const out = new Set<string>();
    let all = false;
    for (const d of [m.recipeAppliedData, m.recipeAppliedData2]) {
      if (d && Array.isArray(d.ingredientIds) && d.ingredientIds.length > 0) {
        for (const id of d.ingredientIds) out.add(String(id));
      } else all = true;
    }
    return all ? new Set<string>((m.items || []).map((i: any) => String(i.id))) : out;
  };
  // Пригоден ли пункт к правке (не ядро, не фикс, не окно).
  const editable = (m: any, it: any, roles: string[]): boolean => {
    if (!it || (m as any)._insulinWindow) return false;
    if ((it as any)._fixedGrams) return false;
    if (!roles.includes(String(it.role || ''))) return false;
    const core = coreIdsOf(m);
    if (core && core.has(String(it.id))) return false;
    return true;
  };
  // §8.97b: peri-окна (пред/пост-трен, intra) неприкосновенны для углеводного добора —
  // их порционность задаёт физиология (R-HV: пред-трен ≤63 г У). Раньше окно спасал
  // `editable` только при наличии флага `_insulinWindow`; приём с `type: 'preworkout'`
  // без флага получал +116 г У от закрывателя.
  const isPeriMeal = (m: any): boolean =>
    !!(m as any)?._insulinWindow ||
    ['preworkout', 'postworkout', 'intra'].includes(String((m as any)?.type || '')) ||
    /предтрен|пост-трен|intra/i.test(String((m as any)?.label || ''));
  const flexMeals = () => meals.filter((m: any) => (m.items || []).length > 0 && !isPeriMeal(m));
  const mains = () =>
    meals.filter(
      (m: any) =>
        ['breakfast', 'lunch', 'dinner'].includes(String(m.type)) && (m.items || []).length > 0 && !isPeriMeal(m),
    );
  // Снимок ВСЕГО дня: шаг может быть «заменой» (срез жира + добавка белка в разные приёмы),
  // а откат должен возвращать и её вторую половину.
  const snapshotDay = () =>
    meals.map((m: any) => ({
      items: (m.items || []).map((x: any) => ({ ...x })),
      totals: { ...(m.totals || {}) },
    }));
  const restoreDay = (snap: any) => {
    meals.forEach((m: any, i: number) => {
      m.items = snap[i].items;
      m.totals = snap[i].totals;
    });
  };

  // Пропорциональное изменение граммовки пункта (макросы — по коэффициенту, ккал — из формулы).
  const resize = (m: any, it: any, newAmount: number): void => {
    const r = newAmount / Math.max(1, it.amount || 1);
    it.amount = newAmount;
    it.p = Math.round((it.p || 0) * r * 10) / 10;
    it.f = Math.round((it.f || 0) * r * 10) / 10;
    it.c = Math.round((it.c || 0) * r * 10) / 10;
    it.kcal = Math.round(4 * (it.p || 0) + 9 * (it.f || 0) + 4 * (it.c || 0));
    if (it.fiber != null) it.fiber = Math.round((it.fiber || 0) * r * 10) / 10;
    m.totals = totalsAfterGramChange(m);
  };
  const addItem = (m: any, fd: any, grams: number, role: string): void => {
    const existing = (m.items || []).find((x: any) => x.id === fd.id && !x._fixedGrams);
    if (existing) {
      resize(m, existing, Math.round((Number(existing.amount) || 0) + grams));
      return;
    }
    m.items = [
      ...(m.items || []),
      scaleItem(
        {
          name: fd.name,
          id: fd.id,
          amount: 100,
          kcal: Math.round(fd.kcal || 0),
          p: fd.protein || 0,
          f: fd.fat || 0,
          c: fd.carbs || 0,
          fiber: fd.fiber || 0,
          role,
        } as any,
        grams,
      ) as any,
    ];
    m.totals = totalsAfterGramChange(m);
  };
  const avail = (id: string) => FOOD_DB.some((f: any) => f.id === id && !(excluded && excluded.has(id)));

  for (let step = 0; step < maxSteps; step++) {
    const t = sumDayTotals(meals as any);
    const a0 = axesOf(t);
    if (worstOf(a0) <= 3 + 1e-9) break;
    const worst = Math.max(a0.k, a0.f, a0.c, a0.pUnder);

    type Move = { meal: any; apply: () => void; why: string };
    let move: Move | null = null;

    // ── 1) Недобор белка (пол) ──
    if (a0.pUnder >= worst - 1e-9 && a0.pUnder > 3) {
      // Только постные источники: 120 г творога 5% добавили 6 г жира и выбили жир из
      // канона (120 mass/5/отд: 0.7% → 7.3%), приёмка справедливо отклонила правку.
      const fatOver = (t.f || 0) - (targets.f || 0);
      // §8.96d: при переборе жира белок кладём САМЫМ постным источником (белок яйца — 0 г жира):
      // индейка 30 г добавляла 0.3 г жира, и приёмка отклоняла шаг (70 кг cut/4/трен П1.8:
      // жир 7.9% → 8.5%), день оставался 7.9% при цели 126 г Б.
      const foods = ['turkey_breast', 'chicken_breast', 'egg_white', 'white_fish_cod', 'cod', 'casein']
        .filter(avail)
        .sort((a: string, b: string) => {
          if (fatOver <= 0.5) return 0;
          const fa = FOOD_DB.find((f: any) => f.id === a)?.fat ?? 99;
          const fb = FOOD_DB.find((f: any) => f.id === b)?.fat ?? 99;
          return fa - fb;
        });
      const host = [...flexMeals()].sort((x: any, y: any) => (x.totals?.p || 0) - (y.totals?.p || 0))[0];
      const fd = foods.length && host ? FOOD_DB.find((f: any) => f.id === foods[0]) : null;
      const gapP = (targets.p || 0) - (t.p || 0);
      // §8.96c: недобор белка при переборе жира — это ЗАМЕНА, а не добавка. Сначала снимаем
      // жировой перебор (иначе приёмка отклоняет: жир уходит из канона), затем кладём белок.
      // Живой кейс 70 кг cut/4/трен P1.8: 116/126 Б и 43/40 Ж — добавка белка давала Ж +10.5%,
      // приёмка честно отбивала, и день оставался 7.9%.
      let fatTrim: { meal: any; it: any; newA: number } | null = null;
      if (fatOver > 0.5) {
        let bestF: { meal: any; it: any; dens: number } | null = null;
        for (const m of flexMeals()) {
          for (const it of m.items || []) {
            if (!editable(m, it, ['fat', 'slow_protein', 'fast_protein', 'protein'])) continue;
            if ((it.amount || 0) < 5 || (it.f || 0) <= 0) continue;
            // Жиросодержащие «молочные» сайды (сметана/сливки), но не белковые бомбы:
            // срез сыра уменьшил бы и белок, который мы как раз добираем.
            const dens = (it.f || 0) / Math.max(1, it.amount || 1);
            if (dens < 0.05) continue;
            if ((it.p || 0) / Math.max(1, it.amount || 1) >= 0.15) continue;
            if (!bestF || dens > bestF.dens) bestF = { meal: m, it, dens };
          }
        }
        if (bestF) {
          const _oilMin = (bestF.dens || 0) >= 0.8 ? 5 : 10;
          const cut = Math.max(1, Math.min((bestF.it.amount || 0) - _oilMin, Math.ceil(fatOver / bestF.dens)));
          if (cut >= 1 && (bestF.it.amount || 0) - cut >= _oilMin) {
            fatTrim = { meal: bestF.meal, it: bestF.it, newA: (bestF.it.amount || 0) - cut };
          }
        }
      }
      if (host && fd && gapP >= 3) {
        // FIX calibration (#5/аудит P1-3): цельный белок не подаётся «дегустационными» 10–35 г.
        // Минимум цельной белковой порции — 50 г продукта (порошок — 20 г, яйцо/белок — 50 г).
        const _isPowderGap = /whey|casein|isolate/i.test(String(fd.id)) || Number(fd.protein) >= 60;
        const _minGGap = _isPowderGap ? 20 : 50;
        const g = Math.max(
          _minGGap,
          Math.min(120, Math.round(((gapP / Math.max(0.01, fd.protein || 1)) * 100) / 10) * 10),
        );
        const why = fatTrim
          ? `Замена Б↔Ж: ${fd.name} ${g} г → «${String(host.label || host.type)}» + срез ${fatTrim.it.name} ${fatTrim.it.amount} → ${fatTrim.newA} г`
          : `Пол белка дня: ${fd.name} ${g} г → «${String(host.label || host.type)}»`;
        move = {
          meal: host,
          why,
          apply: () => {
            if (fatTrim) resize(fatTrim.meal, fatTrim.it, fatTrim.newA);
            addItem(host, fd, g, 'protein');
          },
        };
      }
    }
    // ── 2) Жир: перебор — срез масла/орехов, недобор — лёгкий шаг масла ──
    if (!move && a0.f >= worst - 1e-9 && a0.f > 3) {
      const over = (t.f || 0) - (targets.f || 0);
      if (over > 0) {
        let best: { meal: any; it: any; dens: number } | null = null;
        for (const m of flexMeals()) {
          for (const it of m.items || []) {
            if (!editable(m, it, ['fat'])) continue;
            if ((it.amount || 0) <= 5 || (it.f || 0) <= 0) continue;
            const dens = (it.f || 0) / Math.max(1, it.amount || 1);
            if (!best || dens > best.dens) best = { meal: m, it, dens };
          }
        }
        if (best) {
          const _oilMin2 = (best.dens || 0) >= 0.8 ? 5 : 10;
          const cut = Math.max(1, Math.min((best.it.amount || 0) - _oilMin2, Math.ceil(over / best.dens)));
          if (cut >= 1 && (best.it.amount || 0) - cut >= _oilMin2) {
            const newA = Math.max(_oilMin2, (best.it.amount || 0) - cut);
            move = {
              meal: best.meal,
              why: `Срез жира дня: ${best.it.name} ${best.it.amount} → ${newA} г`,
              apply: () => resize(best!.meal, best!.it, newA),
            };
          }
        }
      } else {
        const oilId = ['oil_olive', 'oil_sunflower_unrefined', 'olive_oil'].find(avail);
        const fd = oilId ? FOOD_DB.find((f: any) => f.id === oilId) : null;
        const host = [...(mains().length ? mains() : flexMeals())].sort(
          (x: any, y: any) => (x.totals?.f || 0) - (y.totals?.f || 0),
        )[0];
        const gap = -over;
        const hasSameOil = !!(fd && host && (host.items || []).some((x: any) => x.id === fd.id && !x._fixedGrams));
        const g = hasSameOil
          ? Math.min(15, Math.max(1, Math.round(gap)))
          : Math.min(15, Math.max(5, Math.round(gap)));
        if (host && fd) {
          move = {
            meal: host,
            why: `Добор жира дня: ${fd.name} ${g} г → «${String(host.label || host.type)}»`,
            apply: () => addItem(host, fd, g, 'fat'),
          };
        }
      }
    }
    // ── 3) Углеводы: перебор — срез носителя, недобор — плотный носитель ──
    if (!move && a0.c >= worst - 1e-9 && a0.c > 3) {
      const over = (t.c || 0) - (targets.c || 0);
      if (over > 0) {
        let best: { meal: any; it: any; dens: number; amt: number } | null = null;
        for (const m of flexMeals()) {
          for (const it of m.items || []) {
            // Фрукты/овощи не режем: у них свои полы порций (fruitPortionFloor) и GL-профиль.
            if (!editable(m, it, ['carb_slow', 'carb_fast'])) continue;
            if ((it.amount || 0) < 40 || (it.c || 0) <= 0) continue;
            const dens = (it.c || 0) / Math.max(1, it.amount || 1);
            if (!best || (it.c || 0) > best.amt) best = { meal: m, it, dens, amt: it.c || 0 };
          }
        }
        if (best) {
          const cut = Math.max(10, Math.min((best.it.amount || 0) - 20, Math.ceil(over / best.dens)));
          if (cut >= 10) {
            const newA = Math.max(20, (best.it.amount || 0) - cut);
            move = {
              meal: best.meal,
              why: `Срез углеводов дня: ${best.it.name} ${best.it.amount} → ${newA} г`,
              apply: () => resize(best!.meal, best!.it, newA),
            };
          }
        }
      } else {
        const gap = -over;
        // §8.96b/§8.97: сначала растим СУЩЕСТВУЮЩИЙ носитель (шаг 5 г) — мелкий остаток
        // (12–20 г У) не требует нового блюда. Растим только крахмалистый носитель
        // (не мёд/сироп, не молоко/кефир) и только пока в тарелке есть физическая комната
        // (650 г × ws). Новый плотный носитель — если растить нечего.
        let grow: { meal: any; it: any; dens: number; room: number } | null = null;
        let growFull: { meal: any; it: any; dens: number; room: number } | null = null;
        const poolG = mains().length ? mains() : flexMeals();
        for (const m of poolG) {
          const room = plateRoom(m);
          for (const it of m.items || []) {
            if (!editable(m, it, ['carb_slow', 'carb_fast'])) continue;
            if (!isStarchCarrier(it)) continue;
            if ((it.c || 0) <= 0 || (it.amount || 0) < 20 || (it.amount || 0) > 400) continue;
            // §8.112: закрыватель тоже уважает «сайд не превращается в ведро» (§8.96):
            // рис/рисовая каша/кукурузные хлопья не растут сверх 450 г (замер: 140 кг
            // mass/6/отд — закрыватель доводил рис до 530 г при лимите замка 450).
            if (RICE_BUCKET_IDS.has(String(it.id)) && (Number(it.amount) || 0) >= 445) continue;
            const dens = (it.c || 0) / Math.max(1, it.amount || 1);
            // §8.97b: приём с комнатой тарелки — приоритет; переполненный — только аварийный
            // вариант (иначе канон дня не закрывается: 100 кг mass/4/отд P1.8, У −7.6%).
            if (room >= 5) {
              if (!grow || dens > grow.dens) grow = { meal: m, it, dens, room };
            } else if (!growFull || dens > growFull.dens) growFull = { meal: m, it, dens, room };
          }
        }
        const growPick = grow || growFull;
        if (growPick) {
          const add = Math.max(
            5,
            Math.min(
              300,
              growPick.room >= 5 ? growPick.room : 300,
              RICE_BUCKET_IDS.has(String(growPick.it.id)) ? Math.max(5, 450 - (Number(growPick.it.amount) || 0)) : 300,
              Math.round(gap / growPick.dens / 5) * 5,
            ),
          );
          move = {
            meal: growPick.meal,
            why: `Добор углеводов дня: ${growPick.it.name} ${growPick.it.amount} → ${(growPick.it.amount || 0) + add} г (тарелка ${solidOf(growPick.meal)} из ${plateCap} г)`,
            apply: () => resize(growPick!.meal, growPick!.it, (growPick!.it.amount || 0) + add),
          };
        } else {
          // §8.112: новый углеводный пункт ставим в приём БЕЗ гарнира. Иначе на одной
          // тарелке оказываются два starch-носителя (рис 450 + рис 80 = «ведро» 530 г
          // после склейки дублей) — ровно то, что запрещает §8.96.
          const noStarch = (m: any) =>
            !((m.items || []) as any[]).some((it: any) => isStarchCarrier(it) && (Number(it.c) || 0) > 0);
          const hostPool = [...poolG].filter(noStarch);
          const host = [...(hostPool.length ? hostPool : poolG)].sort(
            (x: any, y: any) =>
              Math.max(0, plateRoom(y)) - Math.max(0, plateRoom(x)) ||
              (y.target?.c ?? 0) - (y.totals?.c || 0) - ((x.target?.c ?? 0) - (x.totals?.c || 0)),
          )[0];
          const denseId = ['rice_white', 'bulgur', 'potato_boiled', 'buckwheat'].find(
            (id) => avail(id) && !((host?.items || []) as any[]).some((it: any) => String(it.id) === id),
          );
          const fd = denseId ? FOOD_DB.find((f: any) => f.id === denseId) : null;
          if (host && fd) {
            const room = Math.max(30, Math.min(300, plateRoom(host)));
            const g = Math.max(30, Math.min(room, Math.round(((gap / Math.max(1, fd.carbs || 25)) * 100) / 10) * 10));
            move = {
              meal: host,
              why: `Добор углеводов дня: ${fd.name} ${g} г → «${String(host.label || host.type)}» (тарелка ${solidOf(host)} из ${plateCap} г)`,
              apply: () => addItem(host, fd, g, 'carb_slow'),
            };
          }
        }
      }
    }
    // ── 4) Ккал: перебор — срез самого калорийного гибкого пункта ──
    if (!move && a0.k >= worst - 1e-9 && a0.k > 3) {
      const overKcal = (t.kcal || 0) - (targets.kcal || 0);
      if (overKcal > 0) {
        let best: { meal: any; it: any; kcalPerG: number } | null = null;
        for (const m of flexMeals()) {
          for (const it of m.items || []) {
            if (!editable(m, it, ['carb_slow', 'carb_fast', 'fat'])) continue;
            if ((it.amount || 0) < 30 || (it.kcal || 0) <= 0) continue;
            const kpg = (it.kcal || 0) / Math.max(1, it.amount || 1);
            if (!best || kpg > best.kcalPerG) best = { meal: m, it, kcalPerG: kpg };
          }
        }
        if (best) {
          const cut = Math.max(10, Math.min((best.it.amount || 0) - 20, Math.ceil(overKcal / best.kcalPerG)));
          if (cut >= 10) {
            const newA = Math.max(20, (best.it.amount || 0) - cut);
            move = {
              meal: best.meal,
              why: `Срез ккал дня: ${best.it.name} ${best.it.amount} → ${newA} г`,
              apply: () => resize(best!.meal, best!.it, newA),
            };
          }
        }
      }
    }
    if (!move) break;

    // Приёмка: худшая ось падает, и ни одна ось, бывшая в каноне, из него не выходит.
    const snap = snapshotDay();
    move.apply();
    const a1 = axesOf(sumDayTotals(meals as any));
    const brokeCanon = (['k', 'f', 'c'] as const).some((ax) => a0[ax] <= 3 + 1e-9 && a1[ax] > 3 + 1e-9);
    if (brokeCanon || worstOf(a1) > worst + 1e-9) {
      restoreDay(snap);
      notes.push(
        `⏹ ${move.why} — отклонён: канон другой оси ломается (${worstOf(a1).toFixed(1)}% > ${worst.toFixed(1)}%)`,
      );
      break;
    }
    notes.push(`✔ ${move.why} (худшая ось ${worst.toFixed(1)}% → ${worstOf(a1).toFixed(1)}%)`);
  }
  return notes;
}

/** Оси отклонения дня, по которым судится свап ядра (§8.102 / §8.143). */
export type SwapAxes = { k: number; f: number; c: number; pUnder: number };

/**
 * §8.143 п. 8(1): свап ядра обязан уменьшать перебор дня, а не перекладывать его с оси на ось.
 *
 * Приёмка свапа судилась жёсткими 3 % (`brokeCanon`), а вход в стадию — каноном ПУТИ (`canonPct`:
 * ручной день 2 %, авто 3 %). Из-за этого вариант мог поднять «здоровую» ось с 1.9 % до 2.9 %
 * (в каноне 3 это норма, в ручном дне — уже выход из канона), а нота `🔄` называла только худшую
 * ось: день переставал сходиться, и в ленте этого не было видно.
 *
 * Считаем СУММУ перебора сверх канона: сделка «жир 8.7 % → 3.5 % ценой ккал 1.6 % → 2.5 %»
 * проходит (перебор падает), а «поделить перебор между двумя осями» (1.9 % → 2.9 % при каноне 2,
 * перебор 0.95 → 1.8) — нет.
 *
 * Замеры на сетке 80 дней (§8.143 п. 8), чтобы правило не было выдумкой:
 *  - «ни одна ось не растёт сверх max(было, канон)» — 63 отклонённых кандидата, средняя
 *    2.04 → 3.33 % (канон 2) и 2.31 → 3.48 % (канон 3): запрещало честные сделки, ОТБРОШЕНО;
 *  - «сумма всех осей не растёт» — 4 отклонённых кандидата, но дни seed 10 и 18 ухудшились
 *    1.1/1.3 → 1.5 % даже внутри канона, где растекание безвредно; ОТБРОШЕНО;
 *  - «сумма перебора сверх канона не растёт» (это правило) — на сетке числа идентичны
 *    (вне канона 11/5, средняя 2.04/2.31 %, свапы 50/43): сетка в такое окно не попадает,
 *    поэтому замок стоит прямой — `planner-recipe-core-swap-8102` («перебор поделен между осями»).
 */
export function swapExcessGrew(a0: SwapAxes, a1: SwapAxes, canonPct: number): boolean {
  const excess = (a: SwapAxes) =>
    Math.max(0, a.k - canonPct) +
    Math.max(0, a.f - canonPct) +
    Math.max(0, a.c - canonPct) +
    Math.max(0, a.pUnder - canonPct);
  return excess(a1) > excess(a0) + 1e-9;
}

/**
 * §8.102 (B15a): смена ядра рецепта в слоте.
 *
 * Долг B15a: три ячейки держатся за 3% **не из-за капризов закрывателя, а потому что
 * править нечего**. Замер `70 cut/5/трен P2.4` (1819/157/39/210 при цели 1820/168/40/197):
 * свободных пунктов в основных приёмах нет — все углеводы сидят в ядрах авторских рецептов
 * («скир 165 + овсянка 49», «хлеб 34», «макароны 99 + нут 99», «ягоды 85»). Закрыватель
 * умеет только резать/добавлять СВОБОДНЫЕ пункты, поэтому:
 *   • пол белка: добавка индейки поднимала ккал и оставляла углеводы на 6.6% → «худшая ось
 *     не упала» → честный отказ;
 *   • перебор углеводов: все носители — ядра → отказ.
 *
 * Единственный законный рычаг — взять ДРУГОЙ вариант рецепта в том же слоте: он уже был
 * просчитан движком при посадке (`recipeOptions`, 3 варианта на приём, с `portionScale`),
 * значит это не выдумка, а равноправный авторский рецепт. Авторские порции не режутся:
 * новый рецепт берётся в порционном масштабе варианта (`portionScale`; если он дробный, есть
 * второй кандидат — «не меньше целой порции»), а в `recipeAppliedData.appliedScale` пишется
 * ЧЕСТНЫЙ масштаб, чтобы проверка «ядро = автор × масштаб» сходилась.
 *
 * Приёмка (жёстче, чем у закрывателя): худшая ось дня обязана упасть не меньше чем на 0.05 п.п.,
 * ни одна ось не выходит за жёсткие 3 % (`brokeCanon`), суммарный перебор сверх канона ПУТИ не
 * растёт (`swapExcessGrew`, §8.143 п. 8), не появляется НИ ОДНОЙ вырожденной позиции в основных
 * приёмах (белок <40 г, гарнир <15 г), белок не «сваливается» сверх +5% цели (а на дне, который
 * уже перебирает белок, — не больше +8 г). Оценка — ТОЛЬКО по финальному исходу: пробный свап
 * прогоняется через закрыватель (`reconverge`) и сравнивается его итог, иначе жадная оценка
 * «до закрывателя» портила финал (70 cut/5/отд P2.4: 4.3% → 5.0%). Имя нового рецепта
 * добавляется в `usedNamesAcrossDays`, иначе соседний день может взять тот же рецепт.
 *
 * Стадия стоит ПОСЛЕ закрывателя (§8.96) и порционного гигиениста (§8.97): ей нужен уже
 * уложенный день, а закрыватель внутри `reconverge` добивает остаток после свапа.
 */
export function applyRecipeCoreSwap(
  meals: PlanMealLike[],
  targets: DayMacroTargets,
  opts?: {
    weightKg?: number;
    reconverge?: () => string[];
    maxSwaps?: number;
    /** Живой набор имён (для мутации `add`): в нём есть и сегодняшние имена. */
    usedNames?: Set<string>;
    /** Имена ПРОШЛЫХ дней — жёсткий запрет на повтор (§8.140). */
    prevUsedNames?: Set<string>;
    /** §8.143: канон дня по пути (ручной 2 %, авто 3 %) — стадия не должна трогать день,
     *  который уже в своём каноне. Раньше здесь стояло жёсткое `3`. */
    canonPct?: number;
  },
): string[] {
  const notes: string[] = [];
  const _canonPct = opts?.canonPct ?? PLANNER_CONVERGENCE_PCT;
  const mealAny = meals as any[];
  const maxSwaps = opts?.maxSwaps ?? 3;
  const axesOf = (t: any) => {
    const d = (a: number, b: number) => (b > 0 ? (Math.abs(a - b) / b) * 100 : 0);
    return {
      k: d(t.kcal || 0, targets.kcal || 0),
      f: d(t.f || 0, targets.f || 0),
      c: d(t.c || 0, targets.c || 0),
      pUnder: Math.max(0, ((targets.p || 0) - (t.p || 0)) / Math.max(1, targets.p || 1)) * 100,
    };
  };
  const worstOf = (a: { k: number; f: number; c: number; pUnder: number }) => Math.max(a.k, a.f, a.c, a.pUnder);
  const isPeriMeal = (m: any): boolean =>
    !!(m as any)?._insulinWindow ||
    ['preworkout', 'postworkout', 'intra'].includes(String((m as any)?.type || '')) ||
    /предтрен|пост-трен|intra/i.test(String((m as any)?.label || ''));
  const isMainMeal = (m: any): boolean => ['breakfast', 'lunch', 'dinner'].includes(String(m?.type || ''));
  // §8.102-гард: свап не имеет права создавать «дегустационные» позиции в основных приёмах
  // (белок <40 г, гарнир <15 г — пороги аудита матрицы `planner-matrix-audit`). Замер после
  // первой версии свапа: 13 вырожденных позиций вместо 8 (масштаб варианта 0.5 резал курицу до 35 г).
  const degOf = (items: any[]): number => {
    let n = 0;
    for (const it of items) {
      const amt = Number(it.amount) || 0;
      if (amt <= 0) continue;
      const id = String(it.id || '');
      if (it.role === 'protein' && !id.includes('whey') && !id.includes('casein') && amt < 40) n++;
      if (it.role === 'carb_slow' && amt < 15) n++;
    }
    return n;
  };
  const degAll = (): number => mealAny.filter(isMainMeal).reduce((n, mm) => n + degOf((mm.items || []) as any[]), 0);
  const coreOf = (m: any): Set<string> => {
    const out = new Set<string>();
    for (const d of [m?.recipeAppliedData, m?.recipeAppliedData2]) {
      if (d && Array.isArray((d as any).ingredientIds)) {
        for (const id of (d as any).ingredientIds) out.add(String(id));
      }
    }
    return out;
  };
  // Снимок ВСЕГО дня: пробный свап вызывает reconverge (закрыватель), а он правит и ДРУГИЕ
  // приёмы — откат обязан вернуть весь день, иначе провалившаяся проба оставляет мусор.
  const snapDay = () =>
    mealAny.map((m: any) => ({
      items: (m.items || []).map((x: any) => ({ ...x })),
      totals: { ...(m.totals || {}) },
      applied: m.recipeApplied,
      appliedData: m.recipeAppliedData,
      rationale: m.rationale ? [...m.rationale] : m.rationale,
    }));
  const restoreDay = (s: any[]) =>
    mealAny.forEach((m: any, i: number) => {
      m.items = s[i].items;
      m.totals = s[i].totals;
      m.recipeApplied = s[i].applied;
      m.recipeAppliedData = s[i].appliedData;
      m.rationale = s[i].rationale;
    });

  let a0 = axesOf(sumDayTotals(mealAny));
  if (worstOf(a0) <= _canonPct + 1e-9) return notes; // день в своём каноне — не трогаем
  let worstBefore = worstOf(a0);
  let swaps = 0;

  for (const m of mealAny) {
    if (swaps >= maxSwaps) break;
    if (isPeriMeal(m)) continue;
    // §8.140/§8.102 (P1-5): свап обязан уважать разнообразие, но НЕ ценой сходимости.
    // Контракт «одно блюдо за 7 дней» держит `prevUsedNames` — имена ПРОШЛЫХ дней; такой вариант
    // не берём вовсе. Дубль ВНУТРИ дня — мягкое предпочтение: варианты, чьё имя уже стоит в
    // другом приёме сегодня, идут последними (берутся, только если ни один уникальный не принят).
    // Замер 40 дней × канон 2/3: жёсткий фильтр по всему `usedNames` (в нём лежат и сегодняшние
    // имена из посадки) стоил двух дней 3.2 % → 14.5 % и 16.5 % → 20.1 % — вариантов на приём
    // всего 3, и запрет «уже занятых» оставлял приём без рычага.
    const _dayNames = new Set<string>(
      mealAny.flatMap((x: any) => [x?.recipeApplied, x?.recipeApplied2]).filter(Boolean) as string[],
    );
    const _prevNames = opts?.prevUsedNames;
    const optsOf = ((m.recipeOptions || []) as any[])
      .map((o: any, i: number) => ({
        o,
        i,
        dup: !!(o?.name && _dayNames.has(o.name) && o.name !== m.recipeApplied),
      }))
      .filter(
        ({ o }) =>
          o &&
          o.name &&
          o.name !== m.recipeApplied &&
          // Ревью 2026-11-25: второй рецепт приёма — тоже «своё» блюдо, ставить его же
          // на место первого значит дублировать блюдо в одном приёме.
          o.name !== (m as any).recipeApplied2 &&
          !(_prevNames && _prevNames.has(o.name)),
      )
      .sort((a, b) => Number(a.dup) - Number(b.dup) || a.i - b.i)
      .map(({ o }) => o);
    if (optsOf.length === 0) continue;
    const core = coreOf(m);
    const sides = ((m.items || []) as any[]).filter((it: any) => !core.has(String(it.id)));
    const snapApplied = m.recipeApplied;

    // Масштаб варианта: `portionScale` посчитал движок при посадке (авторская порция под цель
    // приёма). Второй кандидат — «не меньше целой порции»: он спасает случаи, где дробный
    // масштаб даёт вырожденные граммовки (курица 35 г), а такие пункты ловит аудит матрицы.
    const _clampS = (x: number) => Math.max(0.5, Math.min(3, Math.round(x * 4) / 4)); // шаг 0.25 порции

    for (const o of optsOf) {
      const built = buildRecipeMealItems(rebuildRecipeFromFlat(o));
      if (!built || built.length === 0) continue;
      // Масштаб берём из самого варианта (см. выше): энерго-нейтральный пересчёт по ккал в
      // замере дал ХУЖЕ (вне канона 3 → 4) — он дробит плотные рецепты до половинных порций.
      const s0 = Number((o as any).portionScale) || 1;
      const scales = [...new Set([_clampS(s0), _clampS(Math.max(1, s0))])];
      let taken = false;
      for (const s of scales) {
        const recipeItems = (
          s !== 1
            ? built.map((it) => scaleItem(it as PlanItemLike, scaleComponentAmount(it.id, it.amount || 0, s)))
            : built
        ) as any[];
        const newIds = new Set(recipeItems.map((it: any) => String(it.id)));
        // Сайды (добавки вне рецепта) остаются, но без дублей id с новым рецептом.
        const merged = [...recipeItems, ...sides.filter((it: any) => !newIds.has(String(it.id)))];
        const snap = snapDay();
        const degBefore = degAll();
        const dayPBefore = sumDayTotals(mealAny).p || 0;
        const pTarget = targets.p || 0;
        // Белок — пол, но не «свалка»: нельзя ВВОДИТЬ перебор сверх +5% цели там, где его не
        // было (нота «эффективная цель Б» на 1500 ккал дне), а на дне, который уже перебирает
        // белок, запрещаем только рост сверх +8 г.
        const pCap = dayPBefore > pTarget * 1.05 + 0.5 ? dayPBefore + 8 : pTarget * 1.05 + 0.5;
        m.items = merged;
        m.totals = totalsAfterGramChange({ items: merged as any, totals: m.totals });
        m.recipeApplied = o.name;
        m.recipeAppliedData = { ...(o as any), appliedScale: s } as any;
        // Приёмка ПО ФИНАЛЬНОМУ ИСХОДУ: пробуем довести день закрывателем и смотрим на его итог.
        // Без этого жадный свап улучшал промежуточное состояние и портил финал
        // (70 cut/5/отд P2.4: свап дал 7.6% → 5.4%, а закрыватель после него — 5.0% по жиру
        // против прежних 4.3%).
        const reconvergeNotes = opts?.reconverge ? opts.reconverge() : [];
        const dayAfter = sumDayTotals(mealAny);
        const a1 = axesOf(dayAfter);
        const brokeCanon = (['k', 'f', 'c'] as const).some((ax) => a0[ax] <= 3 + 1e-9 && a1[ax] > 3 + 1e-9);
        const brokeDeg = degAll() > degBefore;
        const brokeProtein = (dayAfter.p || 0) > pCap;
        // §8.143 п. 8(1): запрет «поделить перебор между осями» — см. `swapExcessGrew`.
        const _excessGrew = swapExcessGrew(a0, a1, _canonPct);
        if (!brokeCanon && !brokeDeg && !brokeProtein && !_excessGrew && worstOf(a1) <= worstBefore - 0.05) {
          m.rationale = [
            ...((m as any).rationale || []),
            `🔄 «${String(m.label || m.type)}»: рецепт заменён на «${o.name}» ×${s} (сходимость дня)`,
          ];
          notes.push(
            `🔄 «${String(m.label || m.type)}»: рецепт «${String(snapApplied || '-')}» → «${o.name}» ×${s} — ` +
              `худшая ось ${worstBefore.toFixed(1)}% → ${worstOf(a1).toFixed(1)}%`,
          );
          if (reconvergeNotes.length > 0) notes.push(...reconvergeNotes);
          // Разнообразие между днями: имя обязано попасть в usedNames, иначе соседний день
          // может взять тот же рецепт (замер: 3 дубля между днями).
          opts?.usedNames?.add(o.name);
          a0 = a1;
          worstBefore = worstOf(a1);
          swaps++;
          taken = true;
          break;
        }
        restoreDay(snap);
        if (axesOf(sumDayTotals(mealAny)).c !== a0.c) {
          // восстановление обязано вернуть прежнее состояние — страховка от рассинхрона
          a0 = axesOf(sumDayTotals(mealAny));
          worstBefore = worstOf(a0);
        }
      }
      if (taken) break;
    }
  }
  return notes;
}

export interface RebalanceResult {
  meals: PlanMealLike[];
  notes: string[];
  deviationPct: number;
  withinTolerance: boolean;
}

/** Единая лестница «человеческих» граммовок для уменьшения порций. */
const SHRINK_LADDER = [
  10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100, 120, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 750, 900,
  1000,
];

function scaleItem(it: PlanItemLike, newAmount: number): PlanItemLike {
  // P2-fix (паритет с day-target-corrector.scaleItem): пункты с `_fixedGrams`
  // (креатин и будущие фикс-граммовки) не масштабируются. В рецептурном пути таких
  // пунктов сейчас нет — гард на будущее, поведение не меняет.
  if ((it as any)._fixedGrams) return it;
  const r = newAmount / (it.amount || 1);
  const p = Math.round((it.p || 0) * r * 10) / 10;
  const f = Math.round((it.f || 0) * r * 10) / 10;
  const c = Math.round((it.c || 0) * r * 10) / 10;
  // KBЖУ-консистентность ≤3%: kcal пересчитываем из формулы, а не линейно от старых kcal
  return {
    ...it,
    amount: newAmount,
    kcal: Math.round(4 * p + 9 * f + 4 * c),
    p,
    f,
    c,
    fiber: it.fiber != null ? Math.round(it.fiber * r * 10) / 10 : undefined,
    leucine_mg: it.leucine_mg != null ? Math.round(it.leucine_mg * r) : undefined,
    // §8.143 п. 10 (ревью): кэш натрия тоже едет за граммами — для составных блюд он
    // единственный источник соли, и без этой строки соль оставалась от прежней порции.
    ...(typeof it.na === 'number' ? { na: naAfterResize(it, newAmount) } : {}),
  };
}

// B7 (Эпик B): экспорт для теста id-безопасности (planner-id-safety.test.ts).
// Порядок = удобство добора (низкая клетчатка первым): рисовый крем/рис/паста —
// в голове, булгур/батат — в хвосте («глупый добор» 1500У: батат ×5 + булгур-осцилляция).
export const TOPUP_PROTEIN_IDS = [
  'chicken_breast',
  'cottage_cheese_5',
  'whey_isolate',
  'turkey_breast',
  'beef_lean',
  'casein',
];
export const TOPUP_CARB_IDS = [
  'cream_of_rice',
  'rice_white',
  'rice_basmati',
  'pasta_durum',
  'bread_white',
  'whole_grain_bread',
  'buckwheat',
  'oats',
  'potato_boiled',
  'sweet_potato',
  'bulgur',
];
// v3: corn_flakes — только HV-добор (через _hvExtra ниже), не общий TOPUP:
// иначе обычные дни меняются (хлопья всплывают в топ-апах вместо риса).
export const TOPUP_FAT_IDS = ['olive_oil', 'walnuts', 'almonds', 'peanut_butter', 'avocado'];

/**
 * FIX vedro-330: по-продуктовые капы углеводных топ-апов рецептурного пути.
 * ЕДИНЫЙ источник для сайдов сборки (tryBuild) и топ-апов ребаланса —
 * раньше ребаланс капался общим 400 г и лил «батат 330» в обед при рецепте ×0.5.
 * Неизвестный id — кап 200 (как дефолт сайдов сборки).
 */
export const RECIPE_SIDE_CAP: Record<string, number> = {
  bulgur: 200,
  rice_white: 250,
  rice_basmati: 250,
  buckwheat: 200,
  potato_boiled: 300,
  pasta_durum: 200,
  sweet_potato: 300,
};
export const RECIPE_SIDE_CAP_HV: Record<string, number> = {
  bulgur: 150,
  rice_white: 300,
  rice_basmati: 300,
  buckwheat: 250,
  potato_boiled: 350,
  pasta_durum: 300,
  sweet_potato: 250,
  cream_of_rice: 150,
};

/**
 * Удобство углеводного добора: угли на единицу клетчатки. Рис/рисовый крем
 * (fiber ≤1) >> хлеб/паста >> картофель/гречка >> батат/овёс >> булгур (fiber 4.5
 * при 18.6У — самый «дорогой» по ЖКТ и объёму тарелки).
 */
export function carbConvenience(f: FoodItem): number {
  const c = f.carbs || 0;
  const fib = f.fiber || 0;
  return c / (1 + fib * 2);
}

// C5 (Эпик C): субротация фиксированных пулов по seed дня — иначе каждый недобор
// закрывается ПЕРВОЙ позицией списка («рис/гречка/оливковое масло» в каждом дне).
function subrot(ids: string[], seed?: number): string[] {
  const s = Math.abs(Math.round(seed ?? 0)) % Math.max(1, ids.length);
  return [...ids.slice(s), ...ids.slice(0, s)];
}

/**
 * P1-7 (план разнообразия): недельная субротация топап-пулов — сдвиг по индексу
 * ledger-недели (0/7/14…), НЕ по сиду (сиды калиброваны под гарантии). Только
 * порядок, содержимое/квоты инвариантны → гарантии соль- и сдвиг-инвариантны.
 */
export function weekRotateTopups(ids: string[], weekIndex?: number): string[] {
  const w = Math.max(0, Math.floor(Number(weekIndex) || 0)) % Math.max(1, ids.length);
  return w === 0 ? ids : [...ids.slice(w), ...ids.slice(0, w)];
}

function normalizeIntolerancesRecipe(raw?: Intolerances | string[] | null): Intolerances | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    if (raw.length === 0) return null;
    const out: Intolerances = {};
    for (const s of raw) {
      const k = String(s || '').toLowerCase();
      if (k === 'lowfodmap' || k === 'fodmap') out.lowFODMAP = true;
      else if (k === 'lowhistamine' || k === 'histamine') out.lowHistamine = true;
      else if (k === 'lowoxalate' || k === 'oxalate') out.lowOxalate = true;
    }
    return out.lowFODMAP || out.lowHistamine || out.lowOxalate ? out : null;
  }
  if (typeof raw === 'object' && (raw.lowFODMAP || raw.lowHistamine || raw.lowOxalate)) {
    return raw;
  }
  return null;
}

function topupFoods(ids: string[], excludedIds?: Set<string>, intolerances?: Intolerances | null): FoodItem[] {
  return ids
    .map((id) => FOOD_DB.find((f) => f.id === id))
    .filter(
      (f): f is FoodItem =>
        !!f && !(excludedIds && excludedIds.has(f.id)) && (!intolerances || filterByIntolerance(f, intolerances)),
    );
}

function flexMealIndex(meals: PlanMealLike[], excludePresleep = false): number {
  for (let i = meals.length - 1; i >= 0; i--) {
    // Итерация C: инсулин-окна (тип 'snack' + маркер) — не гибкие слоты.
    if ((meals[i] as any)?._insulinWindow) continue;
    const l = meals[i]?.label || '';
    const t = (meals[i] as any)?.type;
    // Чистка-2026: Pre-sleep — 0 углеводов по дизайну (казеин/творог); карб-топ-ап туда не идёт
    // («булгур 110 г на ночь» при 800 г углей — жалоба распределения).
    if (excludePresleep && (t === 'presleep' || /Перед сном|Pre-sleep/i.test(l))) continue;
    if (/Перекус|Полдник|Второй завтрак|Пост-трен|Перед сном|Pre-sleep/i.test(l)) return i;
    if (t && ['snack', 'snack2', 'snack3', 'snack4', 'snack5', 'snack6', 'postworkout', 'presleep'].includes(t))
      return i;
  }
  // нет перекусов — берём последний приём, который НЕ собран из рецепта (не портим авторские порции)
  for (let i = meals.length - 1; i >= 0; i--) {
    if ((meals[i] as any)?._insulinWindow) continue;
    // Чистка-2026: fallback тоже уважает excludePresleep — карб-топ-ап не льётся
    // в peri-окна и pre-sleep («мёд 69 г в предтрен» / «булгур на ночь»).
    if (excludePresleep) {
      const l = meals[i]?.label || '';
      const t = (meals[i] as any)?.type;
      if (t === 'presleep' || t === 'preworkout' || t === 'postworkout' || t === 'intra') continue;
      if (/Предтрен|Пост-трен|Перед сном|Pre-sleep|Intra/i.test(l)) continue;
    }
    if (!meals[i]?.recipeApplied) return i;
  }
  return -1; // все приёмы из рецептов — вызывающий код создаст «Добор»
}

/**
 * Приём для УГЛЕВОДНОГО добора: основной приём (Завтрак/Обед/Ужин) с «комнатой» под
 * свою углеводную цель. Распределяет углеводы по основным приёмам round-robin
 * (смещение iter), а не сваливает весь избыток в один перекус (жалоба «все углеводы
 * в один приём»). Пери-приёмы и pre-sleep не кандидаты.
 */
function carbMealIndex(meals: PlanMealLike[], iter: number): number {
  const mains: { i: number; room: number }[] = [];
  for (let i = 0; i < meals.length; i++) {
    const m = meals[i];
    const l = m?.label || '';
    if (!/Завтрак|Обед|Ужин/i.test(l)) continue;
    if (/предтрен|пост-трен|intra|Перед сном|Pre-sleep|Intra-workout/i.test(l)) continue;
    const t = (m as any)?.type;
    if (t && ['preworkout', 'postworkout', 'intra', 'presleep'].includes(t)) continue;
    const tC = m.target?.c ?? 0;
    if (tC <= 0) continue;
    const room = tC - (m.totals?.c || 0);
    if (room >= 8) mains.push({ i, room });
  }
  if (mains.length === 0) return flexMealIndex(meals, true);
  // round-robin по порядку приёмов (распределяем, не копим в одном)
  mains.sort((a, b) => a.i - b.i);
  return mains[iter % mains.length].i;
}

/**
 * §8.91: канон оптимизации — двусторонний по ВСЕМ осям (выбор рецептов и доборы нельзя
 * делать «бесплатными» по белку: замер показал, что односторонний белок уводит пул в
 * белковые бомбы: медиана отклонения 7.9%→16.3%, перебор Б >10% в 11/18 дней).
 * Односторонний («пол») — только отчётность: карточка дня и ноты движка.
 */
function maxDeviationPct(totals: PlanTotalsLike, t: DayMacroTargets): number {
  const dk = (Math.abs((totals.kcal || 0) - (t.kcal || 0)) / Math.max(1, t.kcal || 1)) * 100;
  const dp = (Math.abs((totals.p || 0) - (t.p || 0)) / Math.max(1, t.p || 1)) * 100;
  const df = (Math.abs((totals.f || 0) - (t.f || 0)) / Math.max(1, t.f || 1)) * 100;
  const dc = (Math.abs((totals.c || 0) - (t.c || 0)) / Math.max(1, t.c || 1)) * 100;
  return Math.max(dk, dp, df, dc);
}

/**
 * Ребаланс дня после сборки основных приёмов из рецептов.
 * Недобор закрывается добавлением топ-апа в гибкий слот (перекус), перебор —
 * урезанием порций НЕ-рецептурных приёмов (жиры → углеводы → прочее по приоритету).
 * Выбранные рецепты не трогаются (авторские порции сохраняются).
 * Гарантия ±3% достигается при согласуемых целях (рецепты подобраны под цели приёмов,
 * гибкие слоты поглощают остаток); при физически несовместимых целях возвращается
 * лучшее достижимое + флаг withinTolerance=false.
 */
export function rebalanceDayAfterRecipes(
  meals: PlanMealLike[],
  targets: DayMacroTargets,
  opts?: {
    excludedIds?: Set<string>;
    maxIter?: number;
    seed?: number;
    highCarb?: boolean;
    portableMode?: boolean;
    isWorkDay?: boolean;
    workStartMin?: number;
    workEndMin?: number;
    hvStyle?: string;
    weekIndex?: number;
    plantCorridorPct?: number;
    /** §8.135: канон дня по пути (ручной 2 %, авто PLANNER_CONVERGENCE_PCT) —
     *  флаг «в допуске» обязан судиться тем же каноном, под который день собирался. */
    canonPct?: number;
    intolerances?: Intolerances | string[];
  },
): RebalanceResult {
  const _normInto = normalizeIntolerancesRecipe(opts?.intolerances);
  const _effectiveExcluded = (() => {
    if (!_normInto) return opts?.excludedIds;
    const s = new Set<string>(opts?.excludedIds || []);
    for (const f of FOOD_DB) {
      if (!filterByIntolerance(f, _normInto)) s.add(f.id);
    }
    return s;
  })();
  const _canonPct = opts?.canonPct ?? PLANNER_CONVERGENCE_PCT;
  const notes: string[] = [];
  // Экстрим углей (≥1300): больше итераций ребаланса (24 не хватает: 15 приёмов,
  // кулдауны съедают часть) — иначе день застревает на −33% с честным флагом.
  const maxIter = opts?.maxIter ?? ((targets?.c || 0) >= 1300 ? 40 : 24);
  const _sub = (ids: string[]) => subrot(weekRotateTopups(ids, opts?.weekIndex), opts?.seed);
  // HV-gate: удобные носители/дедуп/защита снеков/ккал-гейт — только high-carb дни
  // (800У+); обычные дни идут бит-идентично прежнего (сторожит property-тест).
  const _hv = opts?.highCarb === true;
  // §4.4: коридор «посадки» ядер рецептов (по умолчанию ±3%).
  const _plantCorridorPct = Math.max(0, Math.min(15, opts?.plantCorridorPct ?? 3));
  // v3 portable: приём в рабочем окне получает только портативные топ-апы.
  const _pw = (m: any): boolean =>
    !!opts?.portableMode && !!opts?.isWorkDay && isWorkWindowMeal(m?.time, opts?.workStartMin, opts?.workEndMin);
  const work: PlanMealLike[] = meals.map((m) => ({
    ...m,
    items: [...(m.items || [])],
    totals: { ...(m.totals || { kcal: 0, p: 0, f: 0, c: 0 }) },
  }));

  const validTargets: DayMacroTargets = {
    kcal: Number.isFinite(targets?.kcal) && (targets.kcal || 0) > 0 ? targets.kcal : 0,
    p: Number.isFinite(targets?.p) && (targets.p || 0) > 0 ? targets.p : 0,
    f: Number.isFinite(targets?.f) && (targets.f || 0) > 0 ? targets.f : 0,
    c: Number.isFinite(targets?.c) && (targets.c || 0) > 0 ? targets.c : 0,
  };

  // Aug 28: анти-осцилляция — только что добавленный top-ап не режется на следующей
  // итерации (иначе add/cut одной позиции сжигают maxIter, отклонение не падает).
  let lastAddedMeal = -1;
  let lastAddedId: string | null = null;
  // Симметричный кулдаун снятий: только что СНЯТЫЙ пункт не добавляем обратно
  // несколько итераций (иначе «рис 100 → Завтрак / убран рис из Завтрака» пинг-понг
  // с басмати туда-сюда сжигает все 24 итерации на 1500У). Кольцо последних 6 снятий.
  const recentCuts: Array<{ mi: number; id: string }> = [];
  // §3E-anti-thrash: полная история за вызов (кольцо 6 вытесняло ранние снятия и на 15+
  // приёмах пинг-понг возвращался) + запрет резать то, что ЭТОТ же ребаланс добавил.
  const addedByPass = new Set<string>();
  const _inCutCooldown = (mi: number, id: string): boolean => recentCuts.some((x) => x.mi === mi && x.id === id);

  for (let iter = 0; iter < maxIter; iter++) {
    const totals = sumDayTotals(work);
    const dev = maxDeviationPct(totals, validTargets);
    if (dev <= 3) break;

    const dKcal = validTargets.kcal - totals.kcal;
    const dP = validTargets.p - totals.p;
    const dF = validTargets.f - totals.f;
    const dC = validTargets.c - totals.c;

    const dKcalEquiv = Math.max(dKcal > 0 ? dKcal : 0, dP > 0 ? dP * 4 : 0, dF > 0 ? dF * 9 : 0, dC > 0 ? dC * 4 : 0);
    // Недобор «осмысленный», только если он ≥ ~120 ккал в эквиваленте любого макроса —
    // иначе микро-хвосты (например +7 г углеводов при переборе жиров на 80 г) не должны
    // блокировать резку перебора.
    // HV-гейт ккал-комнаты: при переборе ккал дня НЕ доливаем (иначе осцилляция
    // «добавил 250 г басмати → срезал» сжигает итерации: 1500У-проба давала 20+ пар
    // add/cut с финишем ребаланса 48%). Сначала резка/swap перебора ниже.
    if (dKcalEquiv >= 120 && (!_hv || dKcal > 0)) {
      // ── Недобор: добавляем топ-ап. Роль дефицита определяет цель:
      // углеводы → ОБЕД/УЖИН/ЗАВТРАК (carbMealIndex, распределяет по основным приёмам,
      // а не сваливает в один перекус — жалоба «все углеводы в один приём»);
      // белок/жиры → гибкий слот (перекус/pre-sleep/не-рецептурный приём).
      const relP = dP / Math.max(1, validTargets.p);
      const relF = dF / Math.max(1, validTargets.f);
      const relC = dC / Math.max(1, validTargets.c);
      const dominant = Math.max(relP, relC, relF);
      if (dominant <= 0) break; // все дефициты закрыты — дальше резаем перебор
      const chosenRole: 'p' | 'c' | 'f' = relP >= relC && relP >= relF ? 'p' : relC >= relF ? 'c' : 'f';
      let fi = chosenRole === 'c' ? carbMealIndex(work, iter) : flexMealIndex(work, true);
      // Защита от «приёма на 2500 ккал»: топ-ап не льём в уже тяжёлый приём (≥1000 ккал),
      // пока есть лёгкие альтернативы. Углеводный путь уже ограничен комнатой target.c,
      // белково-жировой — ищем лёгкий flex.
      if (fi >= 0 && work[fi] && (work[fi].totals?.kcal || 0) >= 1000 && chosenRole !== 'c') {
        const _alt = work
          .map((m, i) => ({ m, i }))
          .filter(
            (x) =>
              x.i !== fi &&
              !(x.m as any)._insulinWindow &&
              (x.m.totals?.kcal || 0) < 1000 &&
              !/Перед сном|Pre-sleep/i.test(x.m.label || '') &&
              (x.m as any).type !== 'presleep',
          )
          .sort((a, b) => (a.m.totals?.kcal || 0) - (b.m.totals?.kcal || 0))[0];
        if (_alt) fi = _alt.i;
      }
      if (fi < 0 || !work[fi]) {
        // Все приёмы из рецептов — создаём «Добор», чтобы не портить основные приёмы
        // (раньше флекс падал на последний РЕЦЕПТУРНЫЙ приём и «ужимал» обед).
        work.push({ label: 'Добор', time: '', items: [], totals: { kcal: 0, p: 0, f: 0, c: 0 } } as PlanMealLike);
        fi = work.length - 1;
        notes.push('➕ Добавлен приём «Добор» — основные приёмы собраны из рецептов');
      }
      // Выбор роли доминирующего дефицита.
      // Legacy (не-HV): пул топ-апов бит-идентичен прежнему — рисовый крем
      // (новый id) исключён, иначе tie-break сортировки поползёт в 50 сценариях.
      // HV: плюс плотные comfort-носители (пряники 74У/джем 69У — тарелка остаётся
      // съедобной на 1500У: 80 г пряников = 60 г углей без 300 г каши сверху).
      let rolePool: FoodItem[];
      if (chosenRole === 'p') {
        rolePool = topupFoods(_sub(TOPUP_PROTEIN_IDS), _effectiveExcluded, _normInto);
      } else if (chosenRole === 'c') {
        // P1-6 (HV-стиль practical/mixed): плотные носители (крем/хлопья/сухофрукты)
        // расширяют HV-топапы — 1500У без 3 кг каши. Квоты/сахарный потолок целы.
        const _hvExtra = _hv
          ? ['pryaniki', 'jam', ...(hvStyleWidensTopups(opts?.hvStyle) ? HV_PRACTICAL_CARB_IDS : [])]
          : hvStyleWidensTopups(opts?.hvStyle)
            ? ['banana', 'dates', 'raisins', 'dried_apricots']
            : [];
        rolePool = topupFoods([..._sub(TOPUP_CARB_IDS), ..._hvExtra], _effectiveExcluded, _normInto).filter(
          (f) => _hv || f.id !== 'cream_of_rice',
        );
        // Жидкие peri-носители — никогда не добивка обычных приёмов (только postw/intra/окна).
        rolePool = rolePool.filter(
          (f) =>
            f.id !== 'dextrose' &&
            f.id !== 'amylopectin' &&
            f.id !== 'maltodextrin' &&
            f.id !== 'vitargo' &&
            f.id !== 'cyclic_dextrin' &&
            f.id !== 'isotonic' &&
            f.id !== 'drink_isotonic' &&
            f.id !== 'orange_juice' &&
            f.id !== 'isoton',
        );
        // v3: гречка/булгур/батат — не добивка на high-carb (объём тарелки + ЖКТ); остаются в обычных днях и рецептах.
        if (_hv)
          rolePool = rolePool.filter((f) => f.id !== 'buckwheat' && f.id !== 'bulgur' && f.id !== 'sweet_potato');
        // Сахарный потолок дня — скользящий: 15% база, 20% при ≥1000У, 25% при ≥1300У.
        // Декстроза/сок — функциональные peri-носители, в кап не входят.
        {
          const _sugarIds = new Set([
            'honey',
            'jam',
            'marmalade',
            'zefir',
            'pastila',
            'pryaniki',
            'sushki',
            'sugar_cookies',
            'dates',
            'dates_dried',
            'raisins',
            'dried_apricots',
            'dried_apple_rings',
            'fruit_date_medjool',
            'prunes',
            'dried_pineapple',
            'dried_mango',
            'dried_cranberry',
            'dried_blueberry',
            'dried_kiwi',
            'dried_pear',
            'dried_peach',
            'dried_banana_chips',
          ]);
          const _sugarNow = work
            .flatMap((m) => m.items || [])
            .filter((it) => _sugarIds.has(it.id))
            .reduce((s, it) => s + (it.c || 0), 0);
          const _sugarCap = (validTargets.c || 0) >= 1300 ? 0.25 : (validTargets.c || 0) >= 1000 ? 0.2 : 0.15;
          if (_sugarNow >= (validTargets.c || 0) * _sugarCap) {
            const _realOnly = rolePool.filter((f) => !_sugarIds.has(f.id));
            if (_realOnly.length > 0) rolePool = _realOnly;
          }
        }
      } else {
        rolePool = topupFoods(_sub(TOPUP_FAT_IDS), _effectiveExcluded, _normInto);
      }
      // v3 portable: в рабочее окно — только портативное (иначе суп/каша в офис).
      if (_pw(work[fi]) && rolePool.length > 0) {
        const _port = rolePool.filter((f) => isPortableFood(f as any));
        if (_port.length > 0) rolePool = _port;
      }
      if (rolePool.length === 0) break;
      const macroOf = (f: FoodItem) =>
        chosenRole === 'p' ? f.protein || 0 : chosenRole === 'c' ? f.carbs || 0 : f.fat || 0;
      const dMacro = chosenRole === 'p' ? dP : chosenRole === 'c' ? dC : dF;
      // Кандидат: максимум «макрос на ккал» (влезает больше дефицита при ограниченной
      // ккал-комнате), tie-break по качеству. Без ккал-комнаты — просто максимум макро.
      const kcalRoomOk = dKcal > Math.max(80, dMacro * 2);
      const usable = rolePool.filter((f) => macroOf(f) > 0);
      if (usable.length === 0) break;
      // Дедуп HV: один и тот же носитель не кладём дважды в один приём
      // («батат 270 + 190 + 250» в Завтраке на 1500У). Сначала неиспользованные id.
      const inMealIds = new Set((work[fi]?.items || []).map((i) => i.id));
      const fresh = usable.filter((f) => !inMealIds.has(f.id));
      const candPool = _hv ? (fresh.length > 0 ? fresh : usable) : usable;
      // v3: единый счётчик добивок — носитель, уже стоявший в 2 приёмах дня, пропускаем.
      // Если все по 2 — наименее использованный, а не первый пула.
      const _dayUses = (id: string): number =>
        work.reduce((s, m) => s + (m.items || []).filter((it) => it.id === id).length, 0);
      const _ranked = [...candPool].sort((a, b) => {
        // Углеводы HV: удобство первым (низкая клетчатка) — иначе «макрос/ккал»
        // систематически выигрывает булгур (18.6У при 83 ккал), забивая ЖКТ и тарелку.
        if (_hv && chosenRole === 'c') {
          const ca = carbConvenience(a),
            cb = carbConvenience(b);
          if (Math.abs(ca - cb) > 0.5) return cb - ca;
        }
        if (kcalRoomOk) {
          const ra = macroOf(a) / Math.max(1, a.kcal || 1);
          const rb = macroOf(b) / Math.max(1, b.kcal || 1);
          if (Math.abs(ra - rb) > 0.01) return rb - ra;
        }
        return (b.bb_quality_score || 0) - (a.bb_quality_score || 0);
      });
      const _freshRanked = !_hv ? _ranked : _ranked.filter((f) => chosenRole !== 'c' || _dayUses(f.id) < 2);
      const _poolRanked = !_hv
        ? _ranked
        : _freshRanked.length > 0
          ? _freshRanked
          : (() => {
              let _min = Infinity;
              for (const f of _ranked) _min = Math.min(_min, _dayUses(f.id));
              const _least = _ranked.filter((f) => _dayUses(f.id) <= _min);
              return _least.length > 0 ? _least : _ranked;
            })();
      // Кулдаун снятий: только что срезанный из этого приёма пункт не возвращаем
      // (пинг-понг «рис→Завтрак / рис из Завтрака» сжигал все итерации).
      const _noCd = _poolRanked.filter((f) => !_inCutCooldown(fi, f.id));
      const chosen = (_noCd.length > 0 ? _noCd : _poolRanked)[0];
      if (!chosen) break;
      const per100 = macroOf(chosen);
      // Граммовка ровно под дефицит макроса; ккал-кап применяется только если он реально жмёт
      const gramsForMacroG = (dMacro / per100) * 100;
      const gramsForKcalG = dKcal > 0 ? (dKcal / Math.max(1, chosen.kcal || 1)) * 100 : gramsForMacroG;
      let grams = Math.min(gramsForMacroG, gramsForKcalG);
      // Углеводы: порцию ограничиваем «комнатой» выбранного основного приёма (tgt.c − факт.c).
      // Тогда большой недобор распределяется ПО ВСЕМ основным приёмам через итерации цикла,
      // а не сваливается в один Обед (жалоба «все углеводы в один приём»).
      if (chosenRole === 'c' && work[fi]?.target?.c) {
        const roomC = (work[fi].target?.c ?? 0) - (work[fi].totals?.c || 0);
        if (roomC > 0) grams = Math.min(grams, (roomC / per100) * 100);
      }
      // Граммовка ровно под дефицит и комнату приёма (большой недобор идёт
      // по всем основным приёмам через итерации, а не в один).
      // HV: плотные comfort — дегустационный кап (иначе «пряники 400 г»).
      if (_hv) {
        const _hvComfort: Record<string, number> = {
          pryaniki: 80,
          jam: 55,
          honey: 60,
          dates: 60,
          raisins: 60,
          marmalade: 35,
          zefir: 50,
          pastila: 50,
          prunes: 60,
          dates_dried: 60,
          dried_apricots: 60,
          fruit_date_medjool: 60,
          dried_pineapple: 60,
          dried_mango: 60,
          dried_cranberry: 60,
          dried_blueberry: 60,
          dried_kiwi: 60,
          dried_pear: 60,
          dried_peach: 60,
          dried_banana_chips: 40,
        };
        if (_hvComfort[chosen.id] !== undefined) grams = Math.min(grams, _hvComfort[chosen.id]);
      }
      // FIX vedro-330: углеводный топ-ап ребаланса уважает по-продуктовые капы
      // сайдов (батат 300 вне HV) — иначе «батат 340» в обед при рецепте ×0.5.
      // Белок/жиры не трогаем (у них свои капы выше/ниже).
      if (chosenRole === 'c') {
        const _capMap = _hv ? RECIPE_SIDE_CAP_HV : RECIPE_SIDE_CAP;
        grams = Math.min(grams, _capMap[chosen.id] ?? 200);
      }
      grams = Math.floor(Math.min(grams, 400) / 10) * 10;
      if (grams < 30) {
        // этот дефицит не пролезает без перебора ккал — переходим к резке перебора
      } else {
        const item = scaleItem(
          {
            name: chosen.name,
            id: chosen.id,
            amount: 100,
            kcal: Math.round(chosen.kcal || 0),
            p: chosen.protein || 0,
            f: chosen.fat || 0,
            c: chosen.carbs || 0,
            fiber: chosen.fiber || 0,
            // Роль HV: без неё корректор видит «misc» (пол резки 15 г,
            // белковые топ-апы — беззащитны перед swap), плодя стабы «рис 15 г».
            ...(_hv ? { role: chosenRole === 'p' ? 'protein' : chosenRole === 'c' ? 'carb_slow' : 'fat' } : {}),
          },
          grams,
        );
        work[fi] = {
          ...work[fi],
          items: [...work[fi].items, item],
          totals: totalsAfterGramChange({ items: [...work[fi].items, item], totals: work[fi].totals }),
        };
        notes.push(`➕ Недобор закрыт: ${chosen.name} ${grams} г → «${work[fi].label || 'Приём'}»`);
        lastAddedMeal = fi;
        lastAddedId = chosen.id;
        addedByPass.add(`${fi}:${chosen.id}`); // §3E: этот ребаланс его не срежет обратно
        continue;
      }
    }

    // ── Перебор калорий при недоборе белка → замена худшего продукта перекуса
    // на белковый источник (иначе резка только усугубила бы дефицит белка).
    // A2-гейт: замена принимается только при снижении max-dev дня (монотонность). ──
    if (dP > 0 && dKcal < 0) {
      const fi = flexMealIndex(work);
      // v3: presleep — не жертва свопов (казеиновое окно; R-1500: декстроза на ночь).
      if (fi < 0 || String((work[fi] as any)?.type || '') === 'presleep') {
        // пропускаем блок целиком
      } else {
        const items = fi >= 0 ? work[fi].items : [];
        let wi = -1;
        let worst = Infinity;
        items.forEach((it, ii) => {
          if ((it.amount || 0) < 20) return;
          const ppk = (it.p || 0) / Math.max(1, it.kcal || 1);
          if (ppk < worst) {
            worst = ppk;
            wi = ii;
          }
        });
        const pfPool = topupFoods(_sub(TOPUP_PROTEIN_IDS), _effectiveExcluded, _normInto).sort(
          (a, b) => (b.protein || 0) / Math.max(1, b.kcal || 1) - (a.protein || 0) / Math.max(1, a.kcal || 1),
        );
        const pf = pfPool[0];
        // v3 portable: не-портативной заменой рабочее окно не трогаем.
        if (wi >= 0 && pf && worst < 0.06 && !(_pw(work[fi]) && !isPortableFood(pf as any))) {
          // продукт почти без белка на ккал — меняем
          const freed = items[wi].kcal || 0;
          let g =
            Math.round(
              Math.min((dP / Math.max(1, pf.protein || 1)) * 100, (freed / Math.max(1, pf.kcal || 1)) * 100) / 10,
            ) * 10;
          if (g >= 20) {
            g = Math.min(g, 400);
            const swapped = scaleItem(
              {
                name: pf.name,
                id: pf.id,
                amount: 100,
                kcal: Math.round(pf.kcal || 0),
                p: pf.protein || 0,
                f: pf.fat || 0,
                c: pf.carbs || 0,
                fiber: pf.fiber || 0,
              },
              g,
            );
            const nextItems = items.map((x, k) => (k === wi ? swapped : x));
            const ntTotals = sumMealTotals(nextItems);
            const ntDay = {
              ...totals,
              kcal: totals.kcal - items[wi].kcal + ntTotals.kcal,
              p: totals.p - items[wi].p + ntTotals.p,
              f: totals.f - items[wi].f + ntTotals.f,
              c: totals.c - items[wi].c + ntTotals.c,
            };
            if (maxDeviationPct(ntDay as any, validTargets) < dev - 0.0005) {
              work[fi] = {
                ...work[fi],
                items: nextItems,
                totals: totalsAfterGramChange({ items: nextItems, totals: work[fi].totals }),
              };
              notes.push(`🔁 ${items[wi].name} → ${pf.name} ${g} г (белок вверх при переборе калорий)`);
              continue;
            }
          }
        }
      }

      // ── Перебор ккал/макроса при недоборе другого макроса → замена худшего по
      // «пригодности» продукта перекуса на источник дефицитного макроса того же
      // ккал-достоинства (резка тут только углубила бы дефицит) ──
      {
        const underEquiv = Math.max(dP > 0 ? dP * 4 : 0, dF > 0 ? dF * 9 : 0, dC > 0 ? dC * 4 : 0);
        const overKcal = -dKcal;
        if (underEquiv >= 120 && overKcal >= 120) {
          const role: 'p' | 'c' | 'f' =
            dP > 0 && dP * 4 >= Math.max(dF > 0 ? dF * 9 : 0, dC > 0 ? dC * 4 : 0)
              ? 'p'
              : dC > 0 && dC * 4 >= (dF > 0 ? dF * 9 : 0)
                ? 'c'
                : 'f';
          const dMacro = role === 'p' ? dP : role === 'c' ? dC : dF;
          const ids =
            role === 'p' ? _sub(TOPUP_PROTEIN_IDS) : role === 'c' ? _sub(TOPUP_CARB_IDS) : _sub(TOPUP_FAT_IDS);
          const poolFit = topupFoods(ids, _effectiveExcluded, _normInto);
          const macroOf = (f: FoodItem) => (role === 'p' ? f.protein || 0 : role === 'c' ? f.carbs || 0 : f.fat || 0);
          const fitPool = poolFit.filter((f) => macroOf(f) > 0 && (f.kcal || 0) > 0);
          const bestFood = fitPool.sort(
            (a, b) =>
              macroOf(b) / (b.kcal || 1) - macroOf(a) / (a.kcal || 1) ||
              (b.bb_quality_score || 0) - (a.bb_quality_score || 0),
          )[0];
          // худший продукт: минимум целевого макро на ккал среди гибких не-рецептурных приёмов
          const fi = flexMealIndex(work);
          let wi = -1;
          let worstFit = Infinity;
          if (fi >= 0 && bestFood) {
            work[fi].items.forEach((it, ii) => {
              if ((it.amount || 0) < 30) return;
              const itMacro = role === 'p' ? it.p || 0 : role === 'c' ? it.c || 0 : it.f || 0;
              const fit = itMacro / Math.max(1, it.kcal || 1);
              if (fit < worstFit) {
                worstFit = fit;
                wi = ii;
              }
            });
            const bestFitRatio = macroOf(bestFood) / Math.max(1, bestFood.kcal || 1);
            // v3 portable: не-портативной заменой рабочее окно не трогаем.
            // v3: presleep — не жертва свопов (казеиновое окно; R-1500: декстроза на ночь).
            if (
              wi >= 0 &&
              worstFit < bestFitRatio * 0.6 &&
              String((work[fi] as any)?.type || '') !== 'presleep' &&
              !(_pw(work[fi]) && !isPortableFood(bestFood as any))
            ) {
              // заметно хуже лучшего источника — меняем
              const victim = work[fi].items[wi];
              const freed = victim.kcal || 0;
              let g = Math.min((dMacro / macroOf(bestFood)) * 100, (freed / Math.max(1, bestFood.kcal || 1)) * 100);
              g = Math.floor(Math.min(g, 400) / 10) * 10;
              if (g >= 30) {
                const swapped = scaleItem(
                  {
                    name: bestFood.name,
                    id: bestFood.id,
                    amount: 100,
                    kcal: Math.round(bestFood.kcal || 0),
                    p: bestFood.protein || 0,
                    f: bestFood.fat || 0,
                    c: bestFood.carbs || 0,
                    fiber: bestFood.fiber || 0,
                  },
                  g,
                );
                const nextItems = work[fi].items.map((x, k) => (k === wi ? swapped : x));
                const ntTotals = sumMealTotals(nextItems);
                const ntDay = {
                  ...totals,
                  kcal: totals.kcal - victim.kcal + ntTotals.kcal,
                  p: totals.p - victim.p + ntTotals.p,
                  f: totals.f - victim.f + ntTotals.f,
                  c: totals.c - victim.c + ntTotals.c,
                };
                // A2-гейт: замена обязана снижать max-dev дня (иначе жёём итерации во вред)
                if (maxDeviationPct(ntDay as any, validTargets) < dev - 0.0005) {
                  work[fi] = {
                    ...work[fi],
                    items: nextItems,
                    totals: totalsAfterGramChange({ items: nextItems, totals: work[fi].totals }),
                  };
                  notes.push(
                    `🔁 ${victim.name} → ${bestFood.name} ${g} г (${role === 'p' ? 'белок' : role === 'c' ? 'углеводы' : 'жиры'} вверх при переборе калорий)`,
                  );
                  continue;
                }
              }
            }
          }
        }
      }
    }

    // ── Перебор: жадный спуск по лестнице порций не-рецептурных приёмов.
    // Кандидат принимается ТОЛЬКО если снижает максимальное отклонение дня от целей
    // и большему шагу вниз. ──
    type Cut = { mi: number; ii: number; newAmount: number; label: string; score: number };
    let bestCut: Cut | null = null;
    let bestDev = maxDeviationPct(totals, validTargets);
    // День в недоборе ккал резать в целом не надо — но перебор отдельной оси
    // (белок/жир) HV правим из БОЛЬШИХ приёмов, а не выедаем маленькие перекусы
    // («Перекус 488→107» на 1500У: резка съедала снеки, а угли дня так и висели в недоборе).
    const _dayUnderKcal = _hv && totals.kcal < validTargets.kcal * 0.98;
    work.forEach((m, mi) => {
      // Aug 28: в рецептурных приёмах авторское ЯДРО не трогается, но САЙД-добивка
      // (продукт не из ingredientIds рецепта) — сжимаема, иначе перебор неустраним.
      // Без ingredientIds в данных — консервативно считаем ВСЁ ядром. Второй рецепт — тоже ядро.
      const _coreOfMeal = (d: FlatRecipeOption | undefined): Set<string> | null =>
        d && d.ingredientIds && d.ingredientIds.length > 0 ? new Set<string>(d.ingredientIds) : null; // без ids → весь приём ядро
      const coreIds = (() => {
        if (!m.recipeApplied && !(m as any).recipeApplied2) return null;
        // собираем явные ingredientIds всех рецептов; если хотя бы у одного нет ids — весь приём ядро
        const s = new Set<string>();
        let allAll = false;
        const addOf = (d: FlatRecipeOption | undefined) => {
          const c = _coreOfMeal(d);
          if (c) c.forEach((x) => s.add(x));
          else allAll = true;
        };
        if (m.recipeApplied) addOf(m.recipeAppliedData);
        if ((m as any).recipeApplied2) addOf((m as any).recipeAppliedData2);
        return allAll ? new Set<string>((m.items || []).map((i) => i.id)) : s;
      })();
      // Итерация C: инсулин-окно целиком locked (резка дозы-углей = гипогликемия).
      const _lockedWindow = !!(m as any)._insulinWindow;
      // HV: единственный белковый пункт перекуса не режем (паритет с corrector/swap).
      const _snackProtCount =
        _hv && /Перекус|Полдник|Второй завтрак/i.test(m.label || '')
          ? (m.items || []).filter(
              (x: any) => x.role === 'protein' || x.role === 'fast_protein' || x.role === 'slow_protein',
            ).length
          : 2;
      (m.items || []).forEach((it, ii) => {
        if (_lockedWindow) return;
        if (coreIds && coreIds.has(it.id)) return;
        if (_snackProtCount <= 1 && (it.role === 'protein' || it.role === 'fast_protein' || it.role === 'slow_protein'))
          return;
        if (mi === lastAddedMeal && it.id === lastAddedId) return; // свежий top-ап не режем
        if (addedByPass.has(`${mi}:${it.id}`)) return; // §3E: добавленное этим же ребалансом не режем
        const a = it.amount || 0;
        if (a < 20) return;
        // Пери-приёмы функциональны (анаболическое окно) — не вырезаем до нуля,
        // минимум 30% порции (раньше предтрен выпадал целиком при жир-переборе).
        const isPeri =
          /предтрен|пост-трен|intra/i.test(m.label || '') ||
          ['preworkout', 'postworkout', 'intra'].includes(String((m as any).type));
        const floor = isPeri ? 30 : 20;
        const steps = [...SHRINK_LADDER.filter((v) => v < a && v >= floor), ...(isPeri ? [] : [0])];
        for (const v of steps) {
          const ratio = v / a;
          const nt = {
            kcal: totals.kcal - (it.kcal || 0) * (1 - ratio),
            p: totals.p - (it.p || 0) * (1 - ratio),
            f: totals.f - (it.f || 0) * (1 - ratio),
            c: totals.c - (it.c || 0) * (1 - ratio),
          };
          const dv = maxDeviationPct(nt as any, validTargets);
          if (dv >= bestDev - 0.0005) continue; // строгое улучшение — иначе осцилляции
          const isSnackish =
            /Перекус|Полдник|Второй завтрак|Перед сном|Pre-sleep/i.test(m.label || '') ||
            ['snack', 'snack2', 'snack3', 'snack4', 'snack5', 'snack6', 'presleep'].includes(String((m as any).type));
          // HV при недоборе дня: маленькие приёмы не трогаем вообще (им добивка
          // нужна, не резка); приоритет резки инвертируется: сначала большие
          // основные, снеки — в последнюю очередь.
          if (_dayUnderKcal && (m.totals?.kcal || 0) < 250) continue;
          const score =
            (isSnackish ? (_dayUnderKcal ? 1e6 : 0) : _dayUnderKcal ? 0 : 1e6) + (1000 - Math.min(999, a - v));
          if (!bestCut || score < bestCut.score || (score === bestCut.score && v < bestCut.newAmount)) {
            bestDev = dv;
            bestCut = { mi, ii, newAmount: v, label: m.label || '', score };
          }
        }
      });
    });
    if (!bestCut) break; // улучшений больше нет — локальный оптимум достигнут
    {
      const bc = bestCut as any as Cut;
      const it = work[bc.mi].items[bc.ii];
      // Фиксируем снятие в кулдауне (полная история вызова): топ-ап не вернёт его обратно.
      recentCuts.push({ mi: bc.mi, id: it.id });
      if (recentCuts.length > 40) recentCuts.shift();
      if (bc.newAmount < 20) {
        const items = work[bc.mi].items.filter((_, k) => k !== bc.ii);
        work[bc.mi] = { ...work[bc.mi], items, totals: totalsAfterGramChange({ items, totals: work[bc.mi].totals }) };
        notes.push(`➖ Убран ${it.name} из «${bc.label}» (перебор калорий)`);
      } else {
        const scaled = scaleItem(it, bc.newAmount);
        const items = work[bc.mi].items.map((x, k) => (k === bc.ii ? scaled : x));
        work[bc.mi] = { ...work[bc.mi], items, totals: totalsAfterGramChange({ items, totals: work[bc.mi].totals }) };
        notes.push(`➖ ${it.name}: ${it.amount} → ${bc.newAmount} г (перебор калорий)`);
      }
      continue;
    }
  }

  // Чистка-2026: ОЖИВЛЕНИЕ ПУСТЫХ ПЕРЕКУСОВ — резка перебора могла вычистить перекус
  // («чиа 18 г» / «арония + орехи» при цели Б15/У41), а добив ушёл в основные приёмы.
  // Пустой приём = сорванный MPS-интервал. Заполняем белково-фруктовой парой в комнате ккал.
  {
    const _topupOk = (f: FoodItem) => !(_effectiveExcluded && _effectiveExcluded.has(f.id));
    for (const m of work) {
      const l = m?.label || '';
      if (!/Перекус|Полдник|Второй завтрак/i.test(l)) continue;
      if (m.recipeApplied) continue;
      const tk = m.target
        ? ((m.target as any).p || 0) * 4 + ((m.target as any).f || 0) * 9 + ((m.target as any).c || 0) * 4
        : 0;
      const ak = m.totals?.kcal || 0;
      if (tk < 150 || ak > 130) continue;
      const roomK = tk - ak;
      const added: string[] = [];
      // 1) белковый пункт (до ~25 г белка или комнаты ккал)
      const prot = topupFoods(_sub(TOPUP_PROTEIN_IDS), _effectiveExcluded, _normInto)
        .filter(_topupOk)
        .sort((a, b) => (b.protein || 0) - (a.protein || 0))[0];
      if (prot && (prot.protein || 0) > 0 && !m.items?.some((it) => it.id === prot.id)) {
        const gP = Math.min(
          Math.round(((roomK / Math.max(1, prot.kcal || 1)) * 100) / 10) * 10,
          Math.round(((25 / prot.protein) * 100) / 10) * 10,
        );
        if (gP >= 30) {
          m.items = [
            ...(m.items || []),
            scaleItem(
              {
                name: prot.name,
                id: prot.id,
                amount: 100,
                kcal: Math.round(prot.kcal || 0),
                p: prot.protein || 0,
                f: prot.fat || 0,
                c: prot.carbs || 0,
                fiber: prot.fiber || 0,
              } as any,
              gP,
            ),
          ];
          added.push(`${prot.name} ${gP} г`);
        }
      }
      // 2) карб-плотный фрукт (микронутриенты + углеводное окно), если комната осталась
      const ak2 = sumMealTotals(m.items || []).kcal;
      const roomK2 = tk - ak2;
      if (roomK2 > 120) {
        const fruit =
          topupFoods(_sub(TOPUP_CARB_IDS), _effectiveExcluded, _normInto)
            .filter((f) => _topupOk(f) && f.category === 'veg_fruit' && (f.carbs || 0) >= 10)
            .sort((a, b) => (b.carbs || 0) - (a.carbs || 0))[0] ||
          // Чистка-2026: топап-пул карбов — крупы; фрукт берём из FOOD_DB напрямую
          // (пустой пул не должен оставлять перекус без углеводной части при 800 г углей дня)
          FOOD_DB.filter((f) => f.category === 'veg_fruit' && (f.carbs || 0) >= 10 && _topupOk(f)).sort(
            (a, b) => (b.carbs || 0) - (a.carbs || 0),
          )[0];
        if (fruit) {
          // HV: концентрат (изюм/финики, У≥55) — не больше 60 г за раз, свежий — до 100 г
          // («Изюм 110 г» в перекусе на 1500У — сахарная бомба).
          const _fruitCap = _hv ? ((fruit.carbs || 0) >= 55 ? 60 : 100) : 150;
          const gF = Math.min(_fruitCap, Math.round(((roomK2 / Math.max(1, fruit.kcal || 1)) * 100) / 10) * 10);
          if (gF >= 60) {
            m.items = [
              ...(m.items || []),
              scaleItem(
                {
                  name: fruit.name,
                  id: fruit.id,
                  amount: 100,
                  kcal: Math.round(fruit.kcal || 0),
                  p: fruit.protein || 0,
                  f: fruit.fat || 0,
                  c: fruit.carbs || 0,
                  fiber: fruit.fiber || 0,
                } as any,
                gF,
              ),
            ];
            added.push(`${fruit.name} ${gF} г`);
          }
        }
      }
      // 3) крупяной топ-ап в комнате (при 700-800 г углей дня перекусы несут угли,
      // иначе основные приёмы перегружаются «тортилья 374 г»)
      const ak3 = sumMealTotals(m.items || []).kcal;
      const roomK3 = tk - ak3;
      if (roomK3 > 180) {
        const _inMeal = new Set((m.items || []).map((i) => i.id));
        const carb = topupFoods(_sub(TOPUP_CARB_IDS), _effectiveExcluded, _normInto)
          .filter(
            (f) =>
              _topupOk(f) &&
              f.category !== 'veg_fruit' &&
              (f.carbs || 0) >= 15 &&
              (!_hv || !_inMeal.has(f.id)) &&
              (_hv || f.id !== 'cream_of_rice'),
          )
          .sort(
            (a, b) =>
              (_hv ? carbConvenience(b) - carbConvenience(a) : 0) ||
              (b.carbs || 0) / Math.max(1, b.kcal || 1) - (a.carbs || 0) / Math.max(1, a.kcal || 1),
          )[0];
        if (carb) {
          const gC = Math.min(200, Math.round(((roomK3 / Math.max(1, carb.kcal || 1)) * 100) / 10) * 10);
          if (gC >= 40) {
            m.items = [
              ...(m.items || []),
              scaleItem(
                {
                  name: carb.name,
                  id: carb.id,
                  amount: 100,
                  kcal: Math.round(carb.kcal || 0),
                  p: carb.protein || 0,
                  f: carb.fat || 0,
                  c: carb.carbs || 0,
                  fiber: carb.fiber || 0,
                } as any,
                gC,
              ),
            ];
            added.push(`${carb.name} ${gC} г`);
          }
        }
      }
      if (added.length > 0) {
        m.totals = totalsAfterGramChange(m);
        notes.push(`🍽 Перекус «${l}» заполнен (был пуст после резки): ${added.join(' + ')}`);
      }
    }
  }

  const finalTotals = sumDayTotals(work);
  let devFinal = maxDeviationPct(finalTotals, validTargets);

  // Финальная точная посадка: если после всех ходов всё ещё >3%, масштабируем
  // ядра применённых рецептов в КУМУЛЯТИВНОМ коридоре ±5% (пропорции/вкус не
  // меняются — компенсация дрейфа декомпозиции, а не правка авторских порций).
  // §4.4: коридор был ±10% — порции рецептов уезжали от авторских на ~12%
  // (продуктовый путь сходится в ≤3% без дрейфа порций). Компенсация остатка —
  // поздними доборами (extremeCarbTopUp/снаки), а не распуханием порции.
  //
  // P1-5 (§8.140): базис шага снят ОДИН раз (`finalTotals`), а `devFinal` пересчитывается после
  // каждого шага — итерации 2…8 судят `dv` по дню ДО первого шага. Это осознанный долг, а не
  // недосмотр: правка «брать текущий день» (`_base = sumDayTotals(work)`) замерена и ОТКЛОНЕНА
  // на сетке 40 дней × канон 2/3: дней вне канона 5→3 и 17→14, но средняя девиация 2.35→2.49 %
  // (канон 3) и 2.29→2.42 % (канон 2), максимум 16.5→20.1 % и день 29 — 3.2→14.5 %: на дне,
  // который приходит к посадке в ~50 % от цели, «прогулка» портит работу закрывателя.
  // Пересматривать только вместе с пересборкой закрывателя на таких днях.
  if (devFinal > 3) {
    // G3: ключ — номер приёма (один рецепт) или `${mi}:1`/`${mi}:2` (два рецепта раздельно).
    const cumScale = new Map<number | string, number>();
    for (let iter = 0; iter < 8 && devFinal > 3; iter++) {
      let improved = false;
      for (let mi = 0; mi < work.length; mi++) {
        const m = work[mi];
        if (!m.recipeApplied || !m.items?.length) continue;
        // G3: два рецепта в приёме — раздельные коридоры ±5% на КАЖДЫЙ рецепт
        // (раньше весь приём масштабировался целиком под одним счётчиком — пропорции
        // второго рецепта плыли вместе с первым).
        const _idsOf = (d: any): Set<string> | null =>
          d && Array.isArray(d.ingredientIds) && d.ingredientIds.length > 0 ? new Set<string>(d.ingredientIds) : null;
        const _ids1 = _idsOf((m as any).recipeAppliedData);
        const _ids2 = _idsOf((m as any).recipeAppliedData2);
        const _groups: Array<{ key: string | number; name: string; idx: number[] }> = [];
        if ((m as any).recipeApplied2) {
          const _in1 = (id: string) => !!_ids1 && _ids1.has(id);
          const _in2 = (id: string) => !!_ids2 && _ids2.has(id);
          const _g1: number[] = [];
          const _g2: number[] = [];
          (m.items || []).forEach((it: any, ii: number) => {
            // Без ids рецепт считается ядром всего приёма: делим спорные пункты пополам
            // (чётные — первому, нечётные — второму), чтобы посадка не встала.
            const in1 = _ids1 ? _in1(it.id) : ii % 2 === 0;
            const in2 = _ids2 ? _in2(it.id) : ii % 2 === 1;
            if (in1 && !in2) _g1.push(ii);
            else if (in2 && !in1) _g2.push(ii);
            else if (in1 && in2) {
              (_g1.length <= _g2.length ? _g1 : _g2).push(ii);
            }
          });
          if (_g1.length > 0) _groups.push({ key: `${mi}:1`, name: (m as any).recipeApplied, idx: _g1 });
          if (_g2.length > 0) _groups.push({ key: `${mi}:2`, name: (m as any).recipeApplied2, idx: _g2 });
          if (_groups.length === 0)
            _groups.push({
              key: mi,
              name: (m as any).recipeApplied,
              idx: (m.items || []).map((_: any, ii: number) => ii),
            });
        } else {
          // FIX vedro-330: посадка масштабирует только ЯДРО рецепта (ingredientIds),
          // сайд-добивка (не из ids) не трогается — иначе «батат 340 ×110% = 374».
          // Без ids в данных — весь приём ядро (как раньше).
          const _core = _idsOf((m as any).recipeAppliedData);
          const _allIdx = (m.items || []).map((_: any, ii: number) => ii);
          const _coreIdx = _core ? _allIdx.filter((ii) => _core.has(((m.items || [])[ii] as any)?.id)) : _allIdx;
          _groups.push({ key: mi, name: (m as any).recipeApplied, idx: _coreIdx.length > 0 ? _coreIdx : _allIdx });
        }
        type _Cand = { g: (typeof _groups)[number]; s: number; dv: number; fact: number };
        const _cands: _Cand[] = [];
        for (const g of _groups) {
          const used = cumScale.get(g.key) ?? 1;
          const _gTotals = g.idx.reduce(
            (acc: any, ii: number) => {
              const it = (m.items || [])[ii];
              return {
                kcal: acc.kcal + (it?.kcal || 0),
                p: acc.p + (it?.p || 0),
                f: acc.f + (it?.f || 0),
                c: acc.c + (it?.c || 0),
              };
            },
            { kcal: 0, p: 0, f: 0, c: 0 },
          );
          for (let sPct = -_plantCorridorPct; sPct <= _plantCorridorPct; sPct += 1) {
            const s = 1 + sPct / 100;
            if (s === 1) continue;
            const nextCum = used * s;
            if (nextCum < 1 - _plantCorridorPct / 100 || nextCum > 1 + _plantCorridorPct / 100) continue; // коридор посадки на рецепт (§4.4)
            const _idealDay = {
              kcal: finalTotals.kcal - _gTotals.kcal + _gTotals.kcal * s,
              p: finalTotals.p - _gTotals.p + _gTotals.p * s,
              f: finalTotals.f - _gTotals.f + _gTotals.f * s,
              c: finalTotals.c - _gTotals.c + _gTotals.c * s,
            };
            const dv = maxDeviationPct(_idealDay as any, validTargets);
            if (dv >= devFinal - 0.0005) continue;
            // P1-5 (§8.140): шаг ранжируется расчётным `s`, но принимается только если ФАКТ
            // (округлённые граммы + `scaleItem`, который пересчитывает ккал из формулы) тоже
            // улучшает день. Раньше применялся лучший по аналитике шаг, и трасса «расчёт
            // 2.94 % → факт 3.05 %» выводила день из канона тем шагом, который день
            // «улучшал» только в аналитике. Порядок кандидатов прежний — при benign-округлении
            // выбирается ровно тот же шаг, что и раньше.
            const _sim = g.idx.reduce(
              (acc: any, ii: number) => {
                const it = (m.items || [])[ii];
                if (!it) return acc;
                const nx = scaleItem(it, Math.max(5, Math.round((it.amount || 0) * s)));
                return {
                  kcal: acc.kcal + (nx.kcal || 0) - (it.kcal || 0),
                  p: acc.p + (nx.p || 0) - (it.p || 0),
                  f: acc.f + (nx.f || 0) - (it.f || 0),
                  c: acc.c + (nx.c || 0) - (it.c || 0),
                };
              },
              { kcal: 0, p: 0, f: 0, c: 0 },
            );
            const fact = maxDeviationPct(
              {
                kcal: finalTotals.kcal + _sim.kcal,
                p: finalTotals.p + _sim.p,
                f: finalTotals.f + _sim.f,
                c: finalTotals.c + _sim.c,
              } as any,
              validTargets,
            );
            _cands.push({ g, s, dv, fact });
          }
        }
        _cands.sort((a, b) => a.dv - b.dv);
        // P1-5 (§8.140): шаг выбирается по ФАКТУ, а не по аналитике. Раньше применялся лучший
        // по расчётному `s` шаг, и трасса «расчёт 2.94 % → факт 3.05 %» выводила день из канона
        // ровно тем ходом, который день «улучшал» только в аналитике (округление граммов +
        // пересчёт ккал из формулы в `scaleItem`).
        //   1) лучший по расчёту кандидат, который улучшает день и по факту (порядок прежний,
        //      поэтому при benign-округлении выбирается тот же шаг — траектория не меняется);
        //   2) иначе — прежний лучший по расчёту, если его факт СТРОГО улучшает день
        //      (`fact < devFinal`) и не выводит его за канон. Равенство `fact == devFinal` —
        //      это шаг, который после округления не меняет ни одного грамма: он не двигает день,
        //      но жжёт коридор `cumScale` и печатает ноту «для сходимости» там, где сходимости нет
        //      (ревью 2026-11-25). Раньше проверялось только «расчёт в каноне, а факт — нет»,
        //      поэтому на уже несведённом дне (`dv > canon`) принимался шаг, который по факту
        //      делал день хуже; это противоречило и комментарию, и правилу 3;
        //   3) иначе — хода нет: день честно останется «не сведён», а не станет хуже.
        const _byCalc = _cands[0];
        const _calcOk =
          !!_byCalc &&
          _byCalc.fact < devFinal - 1e-9 &&
          !(_byCalc.dv <= _canonPct + 1e-9 && _byCalc.fact > _canonPct + 1e-9);
        const best = _cands.find((c) => c.fact < devFinal - 0.0005) ?? (_calcOk ? _byCalc : null);
        if (best) {
          const inSet = new Set(best.g.idx);
          const scaledItems = (m.items || []).map((it: any, ii: number) =>
            inSet.has(ii) ? scaleItem(it, Math.max(5, Math.round((it.amount || 0) * best.s))) : it,
          );
          work[mi] = {
            ...m,
            items: scaledItems,
            totals: totalsAfterGramChange({ items: scaledItems, totals: m.totals }),
          };
          cumScale.set(best.g.key, (cumScale.get(best.g.key) ?? 1) * best.s);
          notes.push(`⚖️ Порция «${best.g.name}» ×${Math.round(best.s * 100)}% для сходимости КБЖУ дня`);
          improved = true;
          break; // пересчитать тоталы и попробовать ещё
        }
      }
      if (!improved) break;
      const t2 = sumDayTotals(work);
      devFinal = maxDeviationPct(t2, validTargets);
    }
  }

  const totalsOut = sumDayTotals(work);
  const devOut = maxDeviationPct(totalsOut, validTargets);
  return { meals: work, notes, deviationPct: Math.round(devOut * 10) / 10, withinTolerance: devOut <= _canonPct };
}

/**
 * §7.2-Р (а): экстрим-полоса углеводного дня — У≥8 г/кг И Б≥2.3 г/кг.
 * Только в этой полосе видны 'carb-load' блюда (рисовые/картофельные загрузочные)
 * и работает взвешенный в пользу углеводов ранкинг кандидатов.
 */
export function isExtremeCarbBand(carbsG: number, proteinG: number, weightKg: number): boolean {
  const w = weightKg > 0 ? weightKg : 80;
  return (carbsG || 0) >= 8 * w && (proteinG || 0) >= 2.3 * w;
}

/**
 * P1-фикс: полоса КАРБ-ДОБОРА — только по углеводам (У≥8 г/кг), без требования экстрим-белка.
 * Раньше carb-топап использовал isExtremeCarbBand (У И Б≥2.3/кг) → день «много углей, средний
 * белок» (напр. 1500 г У / 200 г Б на 120 кг) не получал никакой догрузки и молча недобирал.
 * Показ carb-load рецептов остаётся под isExtremeCarbBand (консервативно).
 */
export function isExtremeCarbTopUpBand(carbsG: number, weightKg: number): boolean {
  const w = weightKg > 0 ? weightKg : 80;
  return (carbsG || 0) >= 8 * w;
}

/**
 * Вне экстрим-полосы 'carb-load' рецепты вырезаются из пула (обычные дни байт-в-байт
 * прежние). Единая точка и для сборки дня, и для чипов-подсказок UI.
 */
export function filterRecipePoolForBand<T extends { tags?: string[] }>(
  pool: T[],
  carbsG: number,
  proteinG: number,
  weightKg: number,
): T[] {
  if (isExtremeCarbBand(carbsG, proteinG, weightKg)) return pool;
  return pool.filter((r) => !(r.tags || []).includes('carb-load'));
}

/**
 * §7.2-Р-финал (D8): экстрим-угли в рецептурном пути — финальный добор углей ПОСЛЕ всех
 * проходов (ребаланс/корректор). Почему отдельным проходом: перебор белка ядер рецептов
 * (пол ~+25% структурный) делает день «ккал-перегруженным» ДЛЯ КАЖДОГО приёма внутри
 * проходов, поэтому любой углеводный топ-ап видится «перебором калорий» и откатывается
 * (осцилляция add/cut в notes), а день финиширует на −20%+ по углям. Продукт-путь эту
 * проблему решает тем же приёмом (§7.2-7c). Правила: только экстрим-полоса
 * (У≥8 г/кг при Б≥2.3 г/кг — как в продукт-пути), только основные приёмы, только
 * низкобелковые носители (цель дня — угли), сахарные бомбы — нет, объёмные/ЖКТ
 * (булгур/батат/гречка) — нет, тарелка ≤+250 г, ккал-перебор дня ≤ +maxCalBumpPct%.
 * Возвращает строки-заметки; мутирует meals на месте (items/totals).
 */
export function extremeCarbTopUp(
  meals: any[],
  targets: DayMacroTargets,
  opts?: { weightKg?: number; maxCalBumpPct?: number; honestDevCap?: number },
): string[] {
  const notes: string[] = [];
  const w = opts?.weightKg && opts.weightKg > 0 ? opts.weightKg : 0;
  const tC = targets?.c || 0;
  const tP = targets?.p || 0;
  const tK = targets?.kcal || 0;
  if (!w || tC <= 0 || !Array.isArray(meals)) return notes;
  // §3A EXTREME-SCALE: тарелка рецептурного приёма шире на экстреме (`recipePlate` — тот же
  // контракт, что `plateCapG`: 700 обычный / 900 экстрим-У, §8.112/§8.140).
  const _capProf = extremeCapacityProfile({ carbsG: tC, weightKg: w, goalKcal: tK, highVolumeDay: true });
  // Полоса карб-добора: только по углеводам (см. isExtremeCarbTopUpBand) — догружаем даже
  // при среднем белке, иначе высокоуглеводный день молча недобирал.
  if (!isExtremeCarbTopUpBand(tC, w)) return notes;
  const before = sumDayTotals(meals);
  const devBefore = maxDeviationPct(before, targets);
  const dC0 = tC - before.c;
  if (dC0 <= tC * 0.1) return notes; // обычные проходы справились (дефицит ≤10%)
  const kcalHead = Math.max(0, tK * (1 + (opts?.maxCalBumpPct ?? 5) / 100) - before.kcal);
  if (kcalHead <= 150) return notes; // комнаты ккал нет — не выдумываем
  // Честный потолок пути: на рецептурном экстриме белок ядер даёт +20…25% — HONEST_DEV_CAP
  // (R-1500). Добор не имеет права уводить день ЗА него: угли важны, но не ценой
  // «раскрутки» отклонения (райс-носитель несёт ~10 г Б на 100 г У).
  const devCap = Math.max(devBefore, Math.min(opts?.honestDevCap ?? 30, 30));
  // Носители: только почти-белково-нейтральные (рис/картоф/овёс: Б ≤2.5/100 г) — цель дня У,
  // не Б. Сахарные бомбы, объём/ЖКТ (булгур/ватат/гречка) и «сливки» — нет.
  const _sugarIds = new Set([
    'honey',
    'jam',
    'marmalade',
    'zefir',
    'pastila',
    'pryaniki',
    'sushki',
    'sugar_cookies',
    'dates',
    'dates_dried',
    'raisins',
    'dried_apricots',
    'dried_apple_rings',
    'fruit_date_medjool',
    'prunes',
    'dried_pineapple',
    'dried_mango',
    'dried_cranberry',
    'dried_blueberry',
    'dried_kiwi',
    'dried_pear',
    'dried_peach',
    'dried_banana_chips',
  ]);
  // Сахарный потолок дня (скользящий, как в ребалансе): мёд/джем допустимы, ПОКА день
  // в пределах 15/20/25% сахаров от углеводов — это легальный carb-load носитель
  // (почти без белка: ~0.4 г Б на 100 г У против рисовых 9.6).
  const _sugarNow = meals
    .flatMap((m) => m.items || [])
    .filter((it: any) => _sugarIds.has(it.id))
    .reduce((s: number, it: any) => s + (it.c || 0), 0);
  const _sugarCapShare = tC >= 1300 ? 0.25 : tC >= 1000 ? 0.2 : 0.15;
  const _allowSugar = _sugarNow < tC * _sugarCapShare;
  const _pool = topupFoods(TOPUP_CARB_IDS, undefined)
    .filter((f) => (f.protein || 0) <= 3) // рис/картофель/овёс — Б-нейтральные (рис 2.7 — оптимален по У/Б)
    .filter((f) => _allowSugar || !_sugarIds.has(f.id))
    .filter((f) => f.id !== 'bulgur' && f.id !== 'sweet_potato' && f.id !== 'buckwheat')
    .sort((a, b) => carbConvenience(b) - carbConvenience(a));
  if (_pool.length === 0) return notes;
  let remaining = Math.min(dC0, kcalHead / 4); // ккал→угли: 4 ккал/г (носители почти без жира)
  if (remaining < 40) return notes;
  const _dayUses = (id: string): number =>
    meals.reduce((s, m) => s + (m.items || []).filter((it: any) => it.id === id).length, 0);
  const _solidG = (m: any): number => (m.items || []).reduce((s: number, it: any) => s + (it.amount || 0), 0);
  const _meals = meals.filter(
    (m: any) =>
      !m?._insulinWindow &&
      !['preworkout', 'postworkout', 'intra'].includes(String(m?.type || '')) && // peri-капы неприкосновенны (тест R-1500)
      !/Перед сном|Pre-sleep/i.test(m?.label || '') &&
      (m as any).type !== 'presleep',
  );
  let _rounds = 0;
  while (remaining >= 40 && _rounds < 4) {
    _rounds++;
    let progressed = false;
    for (const m of _meals) {
      if (remaining < 40) break;
      // Комната приёма: до +15% сверх его углеводной цели — суммы пер-приёмных целей
      // на экстриме не покрывают день (≈80–190 г углей «без дома»), а перебор дня
      // контролируется отдельно (тета ккал + honest-потолок ниже).
      const roomMeal = Math.max(0, (m?.target?.c ?? 0) * 1.15 - (m?.totals?.c || 0));
      if (roomMeal < 30) continue;
      const plateRoom = Math.max(0, _capProf.recipePlate - _solidG(m));
      if (plateRoom < 40) continue;
      const idsInMeal = new Set((m.items || []).map((it: any) => it.id));
      // Кандидаты: сначала не использованные в дне, затем удобство (угли на клетчатку).
      // Перебор с откатом: если лучший кандидат не влезает (граммовка/честный потолок) —
      // пробуем следующего, а не пропускаем приём (иначе oats 12У/100 блокировал все приёмы).
      const _cands = _pool
        .filter((f) => !idsInMeal.has(f.id))
        .sort((a, b) => _dayUses(a.id) - _dayUses(b.id) || carbConvenience(b) - carbConvenience(a));
      for (const cand of _cands) {
        if ((cand.carbs || 0) < 15) continue;
        const cap = Math.min(RECIPE_SIDE_CAP_HV[cand.id] ?? RECIPE_SIDE_CAP[cand.id] ?? 200, 250, plateRoom);
        const per100 = cand.carbs || 0;
        const g = Math.floor(Math.min((remaining / per100) * 100, (roomMeal / per100) * 100, cap) / 10) * 10;
        if (g < 40) continue;
        const item = scaleItem(
          {
            name: cand.name,
            id: cand.id,
            amount: 100,
            kcal: Math.round(cand.kcal || 0),
            p: cand.protein || 0,
            f: cand.fat || 0,
            c: cand.carbs || 0,
            fiber: cand.fiber || 0,
            role: 'carb_slow',
          },
          g,
        );
        // Честность: пробуем и откатываем, если день уходит за honest-потолок (Б-перебор).
        const prevItems = m.items;
        const prevTotals = m.totals;
        m.items = [...(m.items || []), item];
        m.totals = totalsAfterGramChange(m);
        const after = sumDayTotals(meals);
        if (maxDeviationPct(after, targets) > devCap + 1e-9) {
          m.items = prevItems;
          m.totals = prevTotals;
          continue; // этот носитель не проходит — пробуем следующий
        }
        remaining -= item.c || 0;
        progressed = true;
        notes.push(
          `🍚 Экстрим-добор углей в «${m.label || 'приём'}» — ${cand.name} ${g} г (тарелка ${Math.round(_solidG(m))} г)`,
        );
        break;
      }
    }
    if (!progressed) break;
  }
  const after = sumDayTotals(meals);
  if (notes.length > 0) {
    notes.push(
      `🍚 Рецептурный экстрим: угли ${Math.round(before.c)} → ${Math.round(after.c)} г (цель ${Math.round(tC)}), Б ${Math.round(after.p)} г (+${Math.round((after.p / Math.max(1, tP) - 1) * 100)}% — ядра рецептов не трогаем), ккал ${Math.round(after.kcal)} из ${Math.round(tK)}`,
    );
  } else if (devBefore + 1e-9 >= Math.min(opts?.honestDevCap ?? 30, 30)) {
    notes.push(
      `🍚 Экстрим-угли: добор не выполнен — день уже на honest-потолке ${Math.round(devBefore)}% (перебор белка ядер); угли ${Math.round(before.c)} из ${Math.round(tC)} г остаются best-effort.`,
    );
  }
  return notes;
}

// ─── Закупки из фактических планов (в т.ч. из рецептов) ────────────────

const SHOPPING_BATCH_COOKABLE = new Set([
  'chicken_breast',
  'chicken_thigh',
  'turkey_breast',
  'beef_lean',
  'beef_minced',
  'rice_white',
  'rice_brown',
  'buckwheat',
  'quinoa',
  'oats',
  'lentils',
  'chickpeas',
  'beans',
  'pasta_durum',
  'bulgur',
  'barley',
  'millet',
  'sweet_potato',
  'potato_boiled',
  'tofu',
  'tempeh',
  'whey_protein',
  'whey_isolate',
  'casein',
]);

/**
 * Агрегация списка покупок из массива дневных планов (формат IndividualPlanContext).
 * Используется при генерации И после каждой замены приёма рецептом — закупки всегда
 * отражают то, что реально написано в плане/рецептах.
 */
export function buildShoppingFromPlans(allDayPlans: any[]): any[] {
  const map = new Map<string, any>();
  (allDayPlans || []).forEach((dp: any, dayIdx: number) => {
    (dp?.meals || []).forEach((m: any) => {
      (m.items || []).forEach((it: any) => {
        const ex = map.get(it.id);
        if (ex) {
          ex.amount += it.amount || 0;
          ex.kcal += it.kcal || 0;
          ex.p += it.p || 0;
          ex.f += it.f || 0;
          ex.c += it.c || 0;
          ex.daySet.add(dayIdx);
        } else {
          const food = FOOD_DB.find((f) => f.id === it.id);
          map.set(it.id, {
            name: it.name,
            id: it.id,
            amount: Number.isFinite(it.amount) ? it.amount : 100,
            kcal: it.kcal || 0,
            p: it.p || 0,
            f: it.f || 0,
            c: it.c || 0,
            category: food?.category || 'other',
            daySet: new Set([dayIdx]),
          });
        }
      });
    });
  });
  return Array.from(map.values())
    .map((e: any) => {
      const dayCount = e.daySet ? e.daySet.size : 1;
      const batchCookable = SHOPPING_BATCH_COOKABLE.has(e.id);
      const batchCook =
        batchCookable && dayCount >= 2
          ? `Готовить сразу ${dayCount}-дневную партию (${Math.round(e.amount)}г)`
          : undefined;
      // G1 (сырое/готовое): «купить» — сырой вес (крупу покупаем сухой), amount — как на тарелке.
      const buyAmount = toRawPurchaseAmount(e.id, e.amount);
      return {
        name: e.name,
        id: e.id,
        amount: e.amount,
        buyAmount,
        kcal: e.kcal,
        p: e.p,
        f: e.f,
        c: e.c,
        category: e.category,
        dayCount,
        batchCook,
      };
    })
    .sort((a: any, b: any) => b.amount - a.amount);
}

// ─── План готовки из выбранных рецептов ────────────────────────────────

export interface CookingStepLike {
  step: number;
  action: string;
  duration: number;
  items: string[];
}
export interface CookingPlanLike {
  steps: CookingStepLike[];
  totalTime: number;
  containers: number;
}

/**
 * Карточка «Процесс готовки» для режима «по рецептам»: шаги = инструкции выбранных
 * рецептов (по одному шагу на рецепт), плюс подготовка ингредиентов и упаковка.
 * Формат совместим с рендером mealPrepPlan в IndividualPlanResults.
 */
export function buildRecipeCookingPlan(
  applied: { label: string; recipe: FlatRecipeOption }[],
  days: number = 1,
): CookingPlanLike | null {
  const list = (applied || []).filter((a) => a.recipe);
  if (list.length === 0) return null;
  const steps: CookingStepLike[] = [];
  let n = 1;
  // Шаг 1: подготовка ингредиентов (уникальный список по всем рецептам)
  const ingSet = new Set<string>();
  list.forEach((a) => (a.recipe.ingredients || []).forEach((i) => ingSet.add(i)));
  if (ingSet.size > 0) {
    steps.push({ step: n++, action: 'Подготовка ингредиентов', duration: 10, items: Array.from(ingSet).slice(0, 12) });
  }
  // По шагу на каждый рецепт
  list.forEach((a) => {
    const dur = Math.max(5, a.recipe.prepTimeMin || 15);
    const items = (a.recipe.instructions || []).slice(0, 8);
    // C8 (Эпик C): при готовке на N дней показываем РЕАЛЬНУЮ граммовку партии
    // (portions × days), а не абстрактную «упаковку» — раньше масштаб порций не считался.
    if (days > 1 && a.recipe.portions && Object.keys(a.recipe.portions).length > 0) {
      const batchLines = Object.entries(a.recipe.portions)
        .slice(0, 10)
        .map(([id, g]) => {
          const food = FOOD_DB.find((f) => f.id === id);
          return `${food?.name || id}: ${Math.round((g || 0) * days)} г`;
        });
      items.push(`📦 Партия на ${days} дн (×${days}):`, ...batchLines);
    }
    steps.push({
      step: n++,
      action: `${a.label}: ${a.recipe.name}`,
      duration: days > 1 ? dur * Math.min(2, days) : dur,
      items,
    });
  });
  // Упаковка при готовке впрок
  const totalPrep = steps.reduce((s, st) => s + st.duration, 0);
  if (days > 1) {
    steps.push({
      step: n++,
      action: 'Упаковка по контейнерам',
      duration: 10,
      items: [`${days} дн × ${list.length} приёмов`, 'Остудить до комнатной температуры перед закрытием'],
    });
  }
  const totalTime = steps.reduce((s, st) => s + st.duration, 0);
  const containers = Math.max(1, Math.ceil((days * list.length) / 2));
  void totalPrep;
  return { steps, totalTime, containers };
}

/** Собирает применённые рецепты из плана дня (для карточки готовки). Поддерживает 2 рецепта на приём. */
export function collectAppliedRecipes(plan: any): { label: string; recipe: FlatRecipeOption }[] {
  const out: { label: string; recipe: FlatRecipeOption }[] = [];
  (plan?.meals || []).forEach((m: any) => {
    if (m.recipeApplied && m.recipeAppliedData) out.push({ label: m.label || 'Приём', recipe: m.recipeAppliedData });
    if (m.recipeApplied2 && m.recipeAppliedData2) out.push({ label: m.label || 'Приём', recipe: m.recipeAppliedData2 });
  });
  return out;
}

// ─── Пресеты рецептов (чипы над вариантами/подсказками) ────────────────

export interface RecipePresetTarget {
  tags?: string[];
  carbs?: number;
  protein?: number;
  fat?: number;
  prepTimeMin?: number;
}

export interface RecipePreset {
  id: string;
  label: string;
  hint: string;
  match: (r: RecipePresetTarget) => boolean;
}

const hasTag = (r: RecipePresetTarget, t: string): boolean =>
  (r.tags || []).some((x) => (x || '').toLowerCase().includes(t));

/**
 * Фиксированные пресеты подбора рецептов. «Масса» — акцент на углеводы
 * (большое У): тег массы/загрузки ИЛИ carbs ≥ 45 г на порцию.
 */
export const RECIPE_PRESETS: RecipePreset[] = [
  {
    id: 'mass',
    label: '🏋️ Масса',
    hint: 'Набор: рецепты с большим У (углеводная загрузка)',
    match: (r) => hasTag(r, 'масса') || hasTag(r, 'загрузка') || (r.carbs ?? 0) >= 45,
  },
  {
    id: 'cut',
    label: '🔥 Сушка',
    hint: 'Дефицит: мало жиров, много белка',
    match: (r) => hasTag(r, 'сушк') || hasTag(r, 'рельеф') || ((r.fat ?? 99) <= 12 && (r.protein ?? 0) >= 35),
  },
  {
    id: 'protein',
    label: '🥩 Белок 40+',
    hint: 'Максимум белка на порцию',
    match: (r) => (r.protein ?? 0) >= 38 || hasTag(r, 'высокий белок'),
  },
  {
    id: 'fast',
    label: '⚡ Быстро',
    hint: 'До 15 минут',
    match: (r) => (r.prepTimeMin ?? 99) <= 15 || hasTag(r, 'быстро') || hasTag(r, 'без готовки'),
  },
  {
    id: 'lowcarb',
    label: '🌾 Low-carb',
    hint: 'Мало углеводов / кето',
    match: (r) => hasTag(r, 'low-carb') || hasTag(r, 'кето') || (r.carbs ?? 99) <= 20,
  },
  {
    id: 'pp',
    label: '🥦 ПП',
    hint: 'Сбалансированное правильное питание',
    match: (r) => hasTag(r, 'пп') || hasTag(r, 'здоровое') || hasTag(r, 'сбалансир'),
  },
];

/** Матчинг рецепта по пресету (для фильтра чипов в UI). */
export function recipeMatchesPreset(r: RecipePresetTarget | null | undefined, presetId: string | null): boolean {
  if (!presetId) return true;
  if (!r) return false;
  const p = RECIPE_PRESETS.find((x) => x.id === presetId);
  return p ? p.match(r) : true;
}

// ─── Сборка рецептурного дня (чистая функция, экстракция из generatePlan) ──

export interface AssembleRecipeDayArgs {
  meals: PlanMealLike[];
  /** Отфильтрованный пул рецептов (по навыку/бюджету — как его готовит контекст) */
  pool: Recipe[];
  targets: DayMacroTargets;
  excludedIds: Set<string>;
  /** Теги выбранных аллергенов — рецепт с ними отбраковывается даже если id не попал в excludedIds */
  allergenTags?: Set<string>;
  /** Пищевые непереносимости (lowFODMAP / lowHistamine / lowOxalate) — защита кандидатов/рецептов/добивок */
  intolerances?: Intolerances | string[];
  /** Имена исключённых рецептов (маркеры `__recipe__`/`__user_recipe__` в he_excluded_foods) */
  excludedRecipeNames?: Set<string>;
  cookProfile?: CookProfile;
  maxPrepTimeMin?: number;
  isVegetarian?: boolean;
  categoryPref?: { preferred: string[]; excluded: string[] };
  /** ⭐ Избранные рецепты — бонус к скорингу подбора */
  preferredRecipeNames?: Set<string>;
  /**
   * FIX button-audit (E): метки приёмов, занятых спецприёмом пользователя (замена приёма).
   * Такие слоты рецептурный путь НЕ переписывает — иначе введённые макросы спецприёма
   * молча исчезали после посадки блюд.
   */
  specialMealTargetLabels?: Set<string>;
  goal?: RecipeMatchOptions['goal'];
  /** Имена, уже использованные в других днях генерации (разнообразие) */
  usedNamesAcrossDays?: Set<string>;
  /** D5: вес атлета — prefer-матчинг порционных якорей рецептов */
  athleteWeightKg?: number;
  /** C2 (Эпик C): тренировочный день? — peri-рецепты (p32: preworkout/postworkout) только в трен-день */
  trainDay?: boolean;
  /** C5 (Эпик C): seed дня — субротация TOPUP-пулов (анти-однообразие доборов) */
  seed?: number;
  /** v3 portable: рабочее окно для гейта добивок (только портативное в окно смены) */
  portableMode?: boolean;
  isWorkDay?: boolean;
  workStartMin?: number;
  workEndMin?: number;
  /** P1-5 (план разнообразия): зарезервировано для мягкого окна рецептов; окна
   *  использованных имён (usedNamesAcrossDays) всегда жёсткие — откалибровано
   *  property-тестами (смягчение ломало «без повторов между днями»).
   *  P1-6: 'practical'/'mixed' расширяют HV-топапы плотными носителями.
   *  P1-7: weekIndex — недельная субротация топапов (сдвиг порядка, 0 = неделя 1). */
  varietyStrictness?: 'soft' | 'strict';
  hvStyle?: string;
  weekIndex?: number;
  /** §3I: пол для RDA микро-плотных (VitA 900/700 мкг); без поля — male. */
  sex?: 'male' | 'female' | 'other';
  /**
   * §4.4: коридор финальной «посадки» ядер рецептов (проценты от 1.0). По умолчанию 3
   * (±3%) — порции не уезжают от авторских сильнее, чем продуктовый путь отклоняется
   * от цели. Большие значения — только если вызывающая сторона явно знает, что иначе
   * сходимость не добивается (напр. экстрим-полоса).
   */
  plantCorridorPct?: number;
  /**
   * §8.135: канон дня по пути — ручной день 2 %, авто PLANNER_CONVERGENCE_PCT;
   * вызывающий передаёт канон, под который день собирался (движок отдаёт его в поле
   * `canonPct` дня). Без поля — прежний общий канон 3 %.
   */
  canonPct?: number;
  /** Режим «Мясо и рыба»: приоритет рецептам и белковым сайдам из мяса/рыбы (и якорей) на обед/ужин */
  proteinSourceMode?: 'balanced' | 'meat_fish';
  proteinAnchors?: string[];
  /** Пескетарианец: рыба разрешена, мясо — нет. */
  allowFish?: boolean;
  /** «Только любимые»: фильтр пула рецептов по favoriteRecipeNames с fallback. */
  favoritesOnly?: boolean;
  favoriteRecipeNames?: Set<string>;
  /** Ограничение клетчатки дня (пик-неделя ББ / JKT) — уважается финальным ребалансом. */
  fiberCapG?: number;
}

export interface AssembleRecipeDayResult {
  meals: PlanMealLike[];
  notes: string[];
  withinTolerance: boolean;
  deviationPct: number;
  appliedCount: number;
  /** §3E: экстрим-полоса и перебор Б ядер — эффективная цель Б (что дают ядра рецептов). */
  effectiveProteinTargetG?: number;
  /** §3E: отклонение дня к эффективной цели Б (без учёта перебора ядер). */
  deviationToEffectivePct?: number;
}

/**
 * Собирает основные приёмы дня из рецептов: топ-3 варианта на приём, автовыбор
 * лучшего с авторскими порциями, ребаланс дня до ±3%. Перекусы не трогаются.
 *
 * `withinTolerance` считается по канону пути (`args.canonPct`, §8.135): ручной день 2 %,
 * иначе `PLANNER_CONVERGENCE_PCT`; вызывающий передаёт канон, под который день собирался
 * (движок отдаёт его в поле `canonPct` дня).
 *
 * Важно: финальное ранжирование кандидатов идёт по ФАКТИЧЕСКОЙ декомпозиции
 * (ingredientIds/portions → FOOD_DB), а не по авторским макросам карточки —
 * у легаси-рецептов разбор может отличаться от заявленного КБЖУ.
 */

// Кэш декомпозиции: разбор детерминирован по объекту рецепта
const decompCache = new WeakMap<
  object,
  { items: ReturnType<typeof buildRecipeMealItems>; totals: ReturnType<typeof sumMealTotals> | null }
>();

function decomposedFacts(r: Recipe): { items: PlanItemLike[] | null; totals: ReturnType<typeof sumMealTotals> | null } {
  const hit = decompCache.get(r as any);
  if (hit) return { items: hit.items, totals: hit.totals };
  const items = buildRecipeMealItems(r);
  const totals = items && items.length > 0 ? sumMealTotals(items) : null;
  decompCache.set(r as any, { items, totals });
  return { items, totals };
}

function distOf(
  totals: { kcal: number; p: number; f: number; c: number } | null,
  tgtKcal: number,
  tp: number,
  tf: number,
  tc: number,
  weights?: { kcal: number; p: number; f: number; c: number },
): number {
  if (!totals) return 999;
  const parts: Array<[number, number, number]> = [
    [totals.kcal, tgtKcal, weights?.kcal ?? 1],
    [totals.p, tp, weights?.p ?? 1],
    [totals.f, tf, weights?.f ?? 1],
    [totals.c, tc, weights?.c ?? 1],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [val, tgt, w] of parts) {
    if (tgt > 0 && w > 0) {
      sum += (w * Math.abs(val - tgt)) / tgt;
      wsum += w;
    }
  }
  return wsum > 0 ? sum / wsum : 999;
}

/**
 * §3E-carb-room (остаток E): скор ранжира рецептов на ЭКСТРИМ-полосе. 65% — прежняя
 * макро-дистанция, 25% — carb-fill («сколько У рецепт даёт в цель приёма», не выше цели),
 * 10% — штраф за перебор белка ядра (ядра не режутся — мясное блюдо «точно по ккал»
 * оставляет день +19% Б / −7% У). §7.2-Р: +35% штраф за перебор ЖИРА ядра (молочная
 * каша/шницель с яйцом несут structural +9–15 г к цели приёма, и день уходил в +18% Ж).
 * Меньше — лучше. Вне полосы не вызывается.
 */
export function carbRoomScore(
  scaled: { p: number; c: number },
  tgt: { p: number; c: number },
  dBase: number,
  tgtF?: number,
): number {
  const fill = (tgt.c || 0) > 0 ? Math.min(scaled.c, tgt.c || 0) / (tgt.c || 1) : 0;
  const pOver = (tgt.p || 0) > 0 ? Math.max(0, scaled.p - (tgt.p || 0)) / (tgt.p || 1) : 0;
  // §7.2-Р: жир ядра. Без tgtF (юнит-вызовы/старое поведение) член = 0.
  const fOver = tgtF && tgtF > 0 && (scaled as any).f > tgtF ? Math.min(1, ((scaled as any).f - tgtF) / tgtF) : 0;
  return dBase * 0.65 + (1 - fill) * 0.25 + Math.min(1, pOver) * 0.3 + fOver * 0.35;
}

/**
 * §8.140/§8.143: финальный грамм-трим квот (орехи/семена, масла, яйца) после корректора.
 * Вынесен из `assembleRecipeDay` ради замка: нота — свидетельство факта, а не намерения,
 * и это проверяется юнит-тестом на детерминированных квотах, а не только на сетке дней.
 *
 * Контракт:
 *  - режет только то, что выше квоты, и только до пола (`minG`);
 *  - печатает ноту ТОЛЬКО если граммы реально изменились;
 *  - изменившиеся приёмы получают честные `totals` (натрий переносится, если был).
 */
export function trimQuotaOverflowForDay(
  ms: PlanMealLike[],
  opts?: { weightScale?: number; targetScale?: number; targets?: DayMacroTargets },
): string[] {
  const out: string[] = [];
  const _sc = opts?.weightScale || 1;
  // P1-фикс: экстрим-масштабирование квот и в рецептурном пути (было захардкожено 60/25/230
  // ×weightScale, из-за чего экстрим-день рецептов не расширял орехи/масла/яйца).
  const _ts = opts?.targetScale || 1;
  const targets = opts?.targets;
  const _ext = scaleQuotasForExtreme(targets?.kcal || 0, targets?.c || 0, targets?.p || 0, _ts);
  const _gramScale = Math.min(2, _sc * _ts);
  const trimByFam = (fams: string[], cap: number, minG: number, label: string) => {
    let total = ms
      .flatMap((m) => m.items)
      .filter((it) => fams.includes(stapleFamilyOf(it.id) || ''))
      .reduce((s, it) => s + (it.amount || 0), 0);
    if (total <= cap) return;
    const cutShare = Math.min(0.6, (total - cap) / total);
    // §8.143: нота — свидетельство факта, а не намерения. Раньше она печаталась всегда,
    // когда граммы семьи превышали квоту, даже если каждый пункт уже стоял на полу
    // `minG` и ни один грамм не срезался (`ng >= amount` для всех) — «приведено к квоте»
    // было ложью, а метрика «трим сработал» в замке §8.140 считалась по этой ноте.
    let cut = 0;
    for (const m of ms) {
      for (let ii = 0; ii < (m.items || []).length; ii++) {
        const it = m.items[ii];
        if (!fams.includes(stapleFamilyOf(it.id) || '')) continue;
        const ng = Math.max(minG, Math.floor((it.amount || 0) * (1 - cutShare)));
        if (ng >= (it.amount || 0)) continue;
        cut += (it.amount || 0) - ng;
        // §8.143 (ревью): `scaleItem` переносит `na` СТАРОЙ порции — после среза соль пункта
        // осталась бы от прежней тарелки (яйцо −30 г ≈ +42 мг). Пересчитываем тем же хелпером,
        // что и ручная правка порции в UI.
        const _scaled = scaleItem(it, ng) as any;
        if (typeof (it as any)?.na === 'number') _scaled.na = naAfterResize(it, ng);
        m.items[ii] = _scaled;
      }
    }
    if (cut <= 0) return;
    // P2-фикс: нота честная — если 60%-шага не хватило до квоты, сообщаем фактический объём.
    const _after = ms
      .flatMap((m) => m.items)
      .filter((it) => fams.includes(stapleFamilyOf(it.id) || ''))
      .reduce((s, it) => s + (it.amount || 0), 0);
    out.push(
      _after <= cap + 1
        ? `⚖️ ${label}: приведено к квоте ${cap} г/день`
        : `⚖️ ${label}: урезано до ${Math.round(_after)} г (квота ${cap} г за один шаг недостижима)`,
    );
  };
  trimByFam(['nuts', 'seeds'], Math.round((_ext ? _ext.nuts : 60) * _gramScale), 8, 'Орехи/семена');
  trimByFam(['oils'], Math.round((_ext ? _ext.oil : 25) * _gramScale), 5, 'Масла');
  const eggs = ms
    .flatMap((m) => m.items)
    .filter((it) => it.id === 'egg_whole')
    .reduce((s, it) => s + (it.amount || 0), 0);
  const eggCap = Math.round((_ext ? _ext.egg : 230) * _gramScale);
  if (eggs > eggCap) {
    const cutShare = Math.min(0.5, (eggs - eggCap) / eggs);
    // §8.143: та же честность, что и у семей — нота только при фактически срезанных граммах.
    let cut = 0;
    for (const m of ms) {
      for (let ii = 0; ii < (m.items || []).length; ii++) {
        const it = m.items[ii];
        if (it.id !== 'egg_whole') continue;
        const ng = Math.max(50, Math.floor((it.amount || 0) * (1 - cutShare)));
        if (ng >= (it.amount || 0)) continue;
        cut += (it.amount || 0) - ng;
        const _scaled = scaleItem(it, ng) as any;
        if (typeof (it as any)?.na === 'number') _scaled.na = naAfterResize(it, ng);
        m.items[ii] = _scaled;
      }
    }
    if (cut > 0) {
      const _afterEggs = ms
        .flatMap((m) => m.items)
        .filter((it) => it.id === 'egg_whole')
        .reduce((s, it) => s + (it.amount || 0), 0);
      // §8.143 (ревью): та же честная формулировка, что у семей — пол 50 г на яйцо делает
      // недостижение квоты обычным случаем (5 × 60 → 250 при квоте 230), и «приведено к квоте»
      // было бы таким же свидетельством намерения, как и снятая нота семей.
      out.push(
        _afterEggs <= eggCap + 1
          ? `⚖️ Яйца: приведено к квоте ${eggCap} г/день`
          : `⚖️ Яйца: урезано до ${Math.round(_afterEggs)} г (квота ${eggCap} г за один шаг недостижима)`,
      );
    }
  }
  // P1-5 (§8.140): трим квот меняет ГРАММЫ, но тоталы приёма не обновлял — день продолжал
  // показывать фантомные макросы. Дальше любая полная пересборка тоталов (перенос тарелки
  // §8.98 зовёт `recalcMealTotals`) «теряла» 2–7 % дня: рецептурный замер — 9 дней из 50
  // считались «в каноне 3 %» на фантоме, трейс «закрыватель 1.5 % → факт 7.1 %».
  // Кто изменил граммы, тот и ставит честные тоталы — ровно как `trimPeriCarbs` (§8.97).
  if (out.length > 0) {
    for (const m of ms) {
      if (!(m.items || []).length) continue;
      const _t = totalsAfterGramChange(m);
      // Ревью §8.143 (п. 10.6): `totalsAfterGramChange` пересчитывает `na` из ТЕКУЩИХ позиций
      // (FOOD_DB × граммы, фолбэк — кэш) и пишет поле при сумме > 0, даже если его не было;
      // «не знаем» — поля нет, чужое прежнее число не переносится.
      m.totals = _t;
    }
  }
  return out;
}

export function assembleRecipeDay(args: AssembleRecipeDayArgs): AssembleRecipeDayResult {
  const { meals, pool: _poolRaw, targets, excludedIds, cookProfile, usedNamesAcrossDays } = args;
  const _normInto = normalizeIntolerancesRecipe(args.intolerances);
  const _effectiveExcluded = (() => {
    if (!_normInto) return excludedIds;
    const s = new Set<string>(excludedIds);
    for (const f of FOOD_DB) {
      if (!filterByIntolerance(f, _normInto)) s.add(f.id);
    }
    return s;
  })();
  const _foodAllowedForArgs = (f: FoodItem): boolean => {
    if (_effectiveExcluded.has(f.id)) return false;
    if (_normInto && !filterByIntolerance(f, _normInto)) return false;
    if (args.allergenTags && args.allergenTags.size > 0) {
      for (const tag of args.allergenTags) {
        if (matchesSelectedAllergen(f, tag, FOOD_DB)) return false;
      }
    }
    if (args.isVegetarian) {
      const fishOk = !!args.allowFish && isFishId(f.id);
      if (!fishOk) {
        if (isFleshProteinId(f.id)) return false;
        const diet = FOOD_ALLERGEN_DIET[f.id];
        if (diet && diet.isVegetarian === false) return false;
      }
    }
    return true;
  };
  const _recipePassesIntolerance = (r: Recipe): boolean => {
    if (!_normInto) return true;
    const ids = Array.isArray((r as any).ingredientIds) ? ((r as any).ingredientIds as string[]) : [];
    for (const fid of ids) {
      const food = FOOD_DB.find((x) => x.id === fid);
      if (food && !filterByIntolerance(food, _normInto)) return false;
    }
    return true;
  };
  const _poolFilteredInto = _normInto ? _poolRaw.filter(_recipePassesIntolerance) : _poolRaw;
  // §8.140: имена, занятые ПРОШЛЫМИ днями, — снимок ДО посадки сегодняшних. Свап ядра видит
  // живой набор (в нём к концу дня лежат и сегодняшние имена) и не должен считать их «чужими».
  const _prevUsedNames = new Set<string>(usedNamesAcrossDays || []);
  // §8.135: канон дня по пути — флаг «в допуске» и предупреждение судятся тем каноном,
  // под который день собирался (ручной день 2 %, авто PLANNER_CONVERGENCE_PCT).
  const _canonPct = args.canonPct ?? PLANNER_CONVERGENCE_PCT;
  // §4.4: коридор «посадки» ядер рецептов. По умолчанию ±3% — требование владельца
  // («порции не больше 3%»): порции близки к авторским, продуктовый путь сходится в ≤3%.
  // Остаток сходимости добирают НЕ порции, а своп не-ядровых жировых сайдов на углеводные
  // носители (§4.6 ниже). Вызывающая сторона может явно расширить коридор (extreme-полоса),
  // когда день иначе честно уходит в dev — см. Context.
  const _plantCorridorPct = Math.max(0, Math.min(15, args.plantCorridorPct ?? 3));
  // §7.2-Р-финал: экстрим-полоса (У≥8 г/кг и Б≥2.3 г/кг) — это другой режим дня.
  // (а) карб-лоад блюда ('carb-load') видны ТОЛЬКО здесь: вне полосы обычные дни
  // байт-в-байт прежние (теги фильтруются до выбора кандидатов);
  // (б) ранжирование кандидатов взвешивается в пользу углеводов (иначе мясные блюда
  // выигрывают по дистанции белка и день перебирает Б ядер на +24…29%).
  let _favPoolUsed = false;
  const pool = (() => {
    // «Только любимые»: если любимых рецептов достаточно и они проходят полосовой
    // фильтр, рецептурный пул сужается до них; иначе полный пул + нота ниже.
    if (args.favoritesOnly && args.favoriteRecipeNames && args.favoriteRecipeNames.size > 0) {
      const _favPool = _poolFilteredInto.filter((r) => args.favoriteRecipeNames!.has(r.name));
      const _favBand = filterRecipePoolForBand(_favPool, targets?.c || 0, targets?.p || 0, args.athleteWeightKg ?? 80);
      if (_favBand.length >= 3) {
        _favPoolUsed = true;
        return _favBand;
      }
    }
    return filterRecipePoolForBand(_poolFilteredInto, targets?.c || 0, targets?.p || 0, args.athleteWeightKg ?? 80);
  })();
  // §3I: микро-плотная добавка продукт-дня (fixed veg: морковь/семечки) — снимаем её с входа:
  // рецептурный путь добьёт VitA/VitE САМ в конце, а во входе она сдвигала targetKcal мейнов
  // (targetKcal = фактические тоталы приёма) и уводила выбор рецептов (проба: жир +19 г, dev 21%).
  for (const m of meals as any[]) {
    if (!m?.items?.length) continue;
    const _stripped = m.items.filter((it: any) => !((it as any)._fixedGrams && it.role === 'veg'));
    if (_stripped.length !== m.items.length) {
      m.items = _stripped;
      m.totals = totalsAfterGramChange(m);
    }
  }
  const _rankWeights = isExtremeCarbBand(targets?.c || 0, targets?.p || 0, args.athleteWeightKg ?? 80)
    ? { kcal: 0.25, p: 0.05, f: 0.1, c: 0.6 }
    : undefined;
  // P0-6 ОТЗВАН (план разнообразия): джиттер ранжирования по args.seed ломал
  // калиброванные гарантии recipe-HV (порции ≤350 г, «булгур 0 г») — масштаб
  // квантуется от выбранного кандидата, перестановка близких меняла посадку.
  // Ротация рецептов между перегенерациями — P1: персист usedNamesAcrossDays
  // между генерациями (ledger) вместо перестановки кандидатов.
  // Итерация D: флаг high-carb дня (широкие scale-капы, 3 сайда) — из дневных целей.
  const _dayHighCarb = isHighCarbDay(targets?.c || 0, args.athleteWeightKg ?? 80);
  const dayUsedNames = new Set<string>();
  let appliedCount = 0;
  // C1 (Эпик C): дневные квоты реалистичной тарелки ДЕЙСТВУЮТ на рецептурный путь.
  // Раньше assembleRecipeDay ограничивал только порошок — семейство гарниров (рис ×3+),
  // орехи ≤60 г, масла ≤25 г, яйца ≤230 г игнорировались.
  // P1-фикс: передаём дневные цели — иначе scaleQuotasForExtreme получал (0,0,0) и экстрим-
  // масштабирование квот (1500г У / 500г Б) в рецептурном пути было мертво.
  const quota = createDailyQuota(args.athleteWeightKg, undefined, {
    targetKcal: targets?.kcal,
    targetCarbsG: targets?.c,
    targetProteinG: targets?.p,
  });
  meals.forEach((m) => {
    if (m.recipeApplied || !m.items?.length) return;
    try {
      registerMealInQuota(quota, m.items as any);
    } catch (e) {
      try {
        console.warn('[Planner] квоты приёма не зарегистрированы:', e);
      } catch {}
    }
  });
  // §8.143: сам трим вынесен в `trimQuotaOverflowForDay` (юнит-замок на ноте и граммах).
  const trimQuotaOverflow = (ms: PlanMealLike[]): string[] =>
    trimQuotaOverflowForDay(ms, {
      weightScale: quota.weightScale,
      targetScale: quota.targetScale,
      targets,
    });
  // Peri-стража рецептурного пути (физокна: предтрен ≤63 / пост-трен ≤79):
  // откуда бы ни приплыли угли (сайд tryBuild, топ-ап ребаланса, рост корректора) —
  // режем НЕ-белковые углеводные пункты (сайды первыми) до капа. Ядро рецепта
  // (белок) не трогаем. Возвращает ноты.
  const trimPeriCarbs = (ms: PlanMealLike[]): string[] => {
    const out: string[] = [];
    for (const m of ms) {
      // Тип — по type с фолбэком на лейбл (тестовые/внешние приёмы идут без type).
      // Pre-sleep в рецептурном пути — кап 20У (пул несёт мёд+лактозу; ребаланс/
      // корректор иногда доливают сверху — чистим до капа).
      const _pt = periTypeOf(m as any);
      const _isPs = _pt === 'presleep' || String((m as any)?.type || '') === 'presleep';
      const cap = _pt === 'preworkout' ? 63 : _pt === 'postworkout' ? 79 : _isPs ? 20 : 0;
      if (!cap) continue;
      const curC = (m.items || []).reduce((s: number, it: any) => s + (it.c || 0), 0);
      if (curC <= cap) continue;
      // Цель с запасом 0.5У под округления scaleItem (иначе 20.4 при капе 20).
      let over = curC - cap + 0.5;
      // Сначала сайды/добивки (не из ingredientIds рецептов), затем остальные угли.
      const coreIds = new Set<string>([
        ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
        ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
      ]);
      const order = (m.items || [])
        .map((it, ii) => ({ it: it as any, ii }))
        .filter(
          ({ it }) =>
            (it.c || 0) > 0 && it.role !== 'protein' && it.role !== 'fast_protein' && it.role !== 'slow_protein',
        )
        .sort((a, b) => {
          const aCore = coreIds.has(a.it.id) ? 1 : 0;
          const bCore = coreIds.has(b.it.id) ? 1 : 0;
          if (aCore !== bCore) return aCore - bCore;
          return (b.it.c || 0) - (a.it.c || 0);
        });
      for (const { it } of order) {
        if (over <= 0) break;
        const _food = FOOD_DB.find((f) => f.id === it.id);
        const _floor = _food && coreIds.has(it.id) ? Math.max(15, Math.round((it.amount || 0) * 0.5)) : 0;
        const _maxCutG = Math.max(0, (it.amount || 0) - _floor);
        if (_maxCutG < 5) continue;
        const _perG = (it.c || 0) / Math.max(1, it.amount || 1);
        if (_perG <= 0) continue;
        const _cutG = Math.min(_maxCutG, Math.ceil(over / _perG / 5) * 5);
        if (_cutG < 5) continue;
        const ng = (it.amount || 0) - _cutG;
        const idx = (m.items || []).indexOf(it);
        if (idx >= 0) (m.items as any[])[idx] = scaleItem(it, Math.max(0, ng));
        over -= _cutG * _perG;
        out.push(`✂️ Peri-кап «${(m as any).label}»: ${it.name} −${_cutG} г (окно ${cap}У)`);
      }
      (m as any).totals = totalsAfterGramChange(m as any);
    }
    return out;
  };
  // D4 (эпик «реалистичная тарелка»): дневной лимит порошка в рецептурном пути.
  const _powderMealsUsed = new Set<number>();
  const _recipeHasPowder = (r: Recipe): boolean => (r.ingredientIds || []).some((fid) => isProteinPowderId(fid));
  const _powderCount = (): number => {
    let n = 0;
    for (const [mi, m] of meals.entries()) {
      const _mealsAny = m as any;
      if (_mealsAny.recipeAppliedData && _powderMealsUsed.has(mi)) n++;
      else if (_mealsAny.items?.some?.((it: any) => isProteinPowderId(it.id || ''))) n++;
    }
    return n;
  };

  // C2 (Эпик C): peri-слоты по рецептам. Раньше 38 peri-рецептов (p32/p35) были
  // НЕДОСТИЖИМЫ автогенерацией — слот-разметка ставила рецепты только в
  // Завтрак/Обед/Ужин/один снек, при том что V2-движок строит предтрен/пост-трен/
  // перед сном продуктами в 100% дней.
  const PERI_LABEL_TYPES: Record<string, 'preworkout' | 'postworkout' | 'presleep'> = {
    Предтрен: 'preworkout',
    'Пост-трен': 'postworkout',
    'Перед сном': 'presleep',
    '🌙 Pre-sleep': 'presleep',
  };
  // C2: пери-рецепты не должны красться ОБЫЧНЫМИ слотами (ужин = «PostW-шейкер» — нет).
  const PERI_TYPES_SET = new Set<string>(['preworkout', 'postworkout', 'presleep']);

  // P0-фикс: peri-тип приёма определяем по `type` (первичен — не зависит от лейбла языка),
  // с фоллбэком на лейбл. Раньше лейбл «🌙 Pre-sleep»/«🏋 Intra-workout» (англ.) не матчился
  // словарём русских лейблов → предсонный/intra слоты оставались продуктовыми и получали
  // углеводный «хвост» (банан/декстрин) из ребаланса/корректора.
  const periTypeOf = (m: any): 'preworkout' | 'postworkout' | 'presleep' | null => {
    if (m?.type && PERI_TYPES_SET.has(m.type)) return m.type as any;
    return PERI_LABEL_TYPES[m?.label || ''] || null;
  };

  // Aug 28: снек-рецепты в режиме «по рецептам» — только на САМЫЙ БОЛЬШОЙ снек-слот дня
  // (остальные перекусы остаются продуктовыми и служат гибкими слотами ребаланса).
  const snackIdxs = meals
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => /Перекус|Полдник|Второй завтрак/i.test(m.label || ''))
    .sort(
      (a, b) =>
        (b.m.target ? (b.m.target.p || 0) * 4 + (b.m.target.c || 0) * 4 + (b.m.target.f || 0) * 9 : 0) -
        (a.m.target ? (a.m.target.p || 0) * 4 + (a.m.target.c || 0) * 4 + (a.m.target.f || 0) * 9 : 0),
    );
  const hasSnackRecipes = pool.some((r) => r.meal === 'snack');
  const recipeSnackIdx = hasSnackRecipes && snackIdxs.length > 0 ? snackIdxs[0].i : -1;

  meals.forEach((m, mi) => {
    const mealAny = m as any;
    const label = mealAny.label || '';
    // FIX button-audit (E): спецприём с заменой приёма — слот принадлежит пользователю.
    // Сравнение по includes: цель «Перекус» должна накрывать «Перекус 2/3…», «Перед сном» —
    // собранный «🌙 Pre-sleep» (метка из движка, а не подпись из настроек).
    if (
      args.specialMealTargetLabels?.size &&
      [...args.specialMealTargetLabels].some((s) => label === s || label.includes(s))
    )
      return;
    const isMain = isMainMealLabel(label);
    const periType = periTypeOf(mealAny);
    // C2: peri-рецепт ставим только если тип доступен в пуле; пред/пост-трен — только в трен-день.
    const isPeriSlot =
      !!periType &&
      pool.some((r) => r.meal === periType) &&
      ((periType !== 'preworkout' && periType !== 'postworkout') || !!args.trainDay);
    // Снек-рецепт — только при явном target (в реальном потоке движок задаёт target
    // снекам; приём без target — продуктовый, его не заменяем).
    const isSnackSlot = mi === recipeSnackIdx && !!mealAny.target;
    if (!isMain && !isSnackSlot && !isPeriSlot) return;
    const tgt = mealAny.target || {
      p: mealAny.totals?.p ?? 30,
      c: mealAny.totals?.c ?? 40,
      f: mealAny.totals?.f ?? 15,
    };
    // Ккал-цель приёма: фактические тоталы, а для пустого приёма — формула из макро-цели
    // (раньше пустой приём скорился против дефолтных 300 ккал и ломал выбор рецепта).
    const targetKcal =
      mealAny.totals?.kcal || Math.round((tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9) || 300;
    const excludeNames = new Set<string>([
      ...(mealAny.recipeOptionNames || []),
      ...dayUsedNames,
      ...(usedNamesAcrossDays || []),
    ]);
    // C2: peri-слот матчится своим типом (breakfast/lunch/dinner/snak — прежнее поведение).
    const matchMealType: RecipeMatchOptions['mealType'] = periType ?? mealTypeFromLabel(label || undefined);
    const matchOpts: RecipeMatchOptions = {
      mealType: matchMealType,
      targetKcal,
      targetProteinG: tgt.p || 30,
      targetCarbsG: tgt.c || 40,
      targetFatG: tgt.f || 15,
      excludedIds: _effectiveExcluded,
      allergenTags: args.allergenTags,
      excludedRecipeNames: args.excludedRecipeNames,
      cookProfile,
      isVegetarian: args.isVegetarian,
      categoryPref: args.categoryPref,
      maxPrepTimeMin: args.maxPrepTimeMin ?? 60,
      preferredRecipeNames: args.preferredRecipeNames,
      goal: args.goal,
      athleteWeightKg: args.athleteWeightKg,
      proteinSourceMode: args.proteinSourceMode,
      proteinAnchors: args.proteinAnchors,
      allowFish: args.allowFish,
    };
    // Шире сеть кандидатов — финальный отбор по фактической декомпозиции ниже
    // Для тяжей 100-120кг — масштабирование до 3.0 и 2-3 порции, иначе 14г каши.
    // Итерация D: потолок и от цели приёма (обед 900+ ккал → ×3 независимо от веса).
    const _byWeight =
      (args.athleteWeightKg ?? 80) >= 120
        ? 3.0
        : (args.athleteWeightKg ?? 80) >= 110
          ? 2.8
          : (args.athleteWeightKg ?? 80) >= 100
            ? 2.5
            : 2.2;
    const heavyScaleMax = Math.max(_byWeight, targetKcal >= 900 ? 3.0 : targetKcal >= 700 ? 2.8 : 2.2);
    // КБЖУ ≤3%: рецепт не должен масштабироваться вверх по белку/углям сильнее 1.2×
    // цели приёма — иначе день систематически перебирает белок (+18%) и недобирает угли.
    // Итерация D: на high-carb У 1.8. HV-белок 1.1: мясные рецепты на 1500У дают +43% белка
    // дня (ядро резать нельзя), а углеводный недобор честно добирают топ-апы без белка
    // (крем/рис/хлеб). Peri-капы держат отдельные гейты ниже.
    const heavyProteinCap = _dayHighCarb ? 1.1 : 1.2;
    const heavyCarbCap = _dayHighCarb ? 1.8 : 1.2;
    // §7.2-Р: на HV/экстриме жир дня (1 г/кг) структурно мал — жировой кап порции ядра
    // ×1.5 позволял молочной каше/шницелю перебирать +9–15 г к цели приёма, и день
    // уходил в +18% Ж (ядра не режутся). Сужаем до ×1.15 на high-carb дне.
    const heavyFatCap = _dayHighCarb ? 1.15 : 1.5;
    // Чистка-2026: МАСШТАБ В ПОРЦИЯХ — исходный рецепт = 1 порция. Идеальный непрерывный
    // масштаб (ккал-дистанция с капами Б/Ж/У) квантуется в человеческий ряд («Мюсли ×1.5
    // порции»), а не «×1.37» — граммовки ингредиентов остаются пропорцией авторского
    // рецепта (компонентный скейл: специи/масло не раздуваются). Остаток закрывают сайды/посадка.
    const PORTION_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5];
    // Макро-кап приёма (по Б/Ж/У) до пола — для ранжира: кап ниже минимальной порции
    // (×0.5) означает, что рецепт в приём НЕ влезает (P1-фикс: «орехи+мёд» возвращались
    // с порционным полом ×0.5, давая 4.9× жировой цели приёма).
    const capSOf = (p: number, f: number, c: number): number => {
      let capS = heavyScaleMax;
      if (p > 0) capS = Math.min(capS, (heavyProteinCap * (tgt.p || 30)) / p);
      // §7.2-Р: нулевая жировая цель приёма (перед сном/пост-трен) — порция ядра не
      // растится жиром (фолбэк `tgt.f || 15` давал ×1.7 и +7–15 г жира в казеиновое окно).
      if (f > 0) capS = Math.min(capS, (tgt.f || 0) > 0 ? (heavyFatCap * (tgt.f || 0)) / f : 0.5);
      if (c > 0) capS = Math.min(capS, (heavyCarbCap * (tgt.c || 40)) / c);
      return capS;
    };
    const scaleOf = (kcal: number, p: number, f: number, c: number): number => {
      const ideal = Math.max(0.5, Math.min(heavyScaleMax, targetKcal / Math.max(50, kcal)));
      const capS = Math.max(0.5, capSOf(p, f, c));
      const hi = Math.min(ideal, capS);
      // ближайший шаг ряда к идеалу (tie — больший, сайд добьёт остаток)
      let best = PORTION_STEPS[0];
      let bestDist = Infinity;
      for (const st of PORTION_STEPS) {
        if (st > capS + 1e-9) break; // шаг выше капа Б/Ж/У — не берём
        const d = Math.abs(st - hi);
        if (d < bestDist - 1e-9 || (Math.abs(d - bestDist) < 1e-9 && st > best)) {
          bestDist = d;
          best = st;
        }
      }
      return best;
    };
    // §8.100 (B15): жировая плотность рецепта на cut-днях. Жир в этих ячейках сидит ВНУТРИ
    // ядер рецептов (сыр/сметана/семечки), а ядра резать нельзя (§3E). При этом приём собран
    // из рецепта ЦЕЛИКОМ: `coreIdsOf` возвращает все пункты, редактируемых сайдов нет, и
    // закрыватель дня возвращает пустой список правок — день замирает
    // (70 кг cut/4/трен P1.8: 43/40 Ж = 7.8%, 1813/126/43/230).
    // Единственный легальный рычаг — ОТБОР: при близкой дистанции выигрывает рецепт, у которого
    // доля калорий из жира не выше доли приёма. Замер (36 ячеек): 70 cut/4/трен 7.8% → 2.7%,
    // ячеек за каноном 4 → 3, ни одна ячейка не ухудшилась.
    // Белковый аналог этого отбора ПРОВЕРЕН И ОТКЛОНЁН: на 120 кг cut/5/трен отбор по белковой
    // плотности давал 3401/317/68/380 (12.7%) — ядра уходят в «обезжиренные» углеводные блюда.
    const _fatTight =
      (targets?.f || 0) > 0 &&
      (args.athleteWeightKg ?? 0) > 0 &&
      targets.f / Math.max(1, args.athleteWeightKg ?? 80) <= 0.7;
    const _dayFatShare = targetKcal > 0 ? ((tgt.f || 0) * 9) / targetKcal : 0.2;
    const fatLeanPenalty = (scaled: { kcal: number; f: number } | null): number => {
      if (!_fatTight || !scaled || !(scaled.kcal > 0)) return 0;
      const share = (scaled.f * 9) / scaled.kcal;
      return Math.max(-0.06, Math.min(0.12, (share - _dayFatShare) * 0.25));
    };
    const rankCands = (candidatePool: Recipe[]): Recipe[] =>
      candidatePool
        .map((r) => {
          const t = decomposedFacts(r).totals;
          const s = t && t.kcal > 0 ? scaleOf(t.kcal, t.p, t.f, t.c) : 1;
          const scaled = t ? { kcal: t.kcal * s, p: t.p * s, f: t.f * s, c: t.c * s } : null;
          let dBase = distOf(scaled, targetKcal, tgt.p || 30, tgt.f || 15, tgt.c || 40, _rankWeights);
          // P1-фикс: рецепт, чей макро-кап ниже минимальной порции, в приём не влезает —
          // сильный штраф ранга (реальный порционный пол ×0.5 его кап не соблюдает).
          if (t && capSOf(t.p, t.f, t.c) < 0.5) dBase += 100;
          // §3E-carb-room (остаток E): на экстрим-полосе 25% ранга — «сколько У рецепт даёт
          // в цель приёма» (carb-fill), 10% — штраф за перебор белка ядра. Мясной рецепт
          // «точно по ккал» оставлял день +19% Б / −7% У: ядро резать нельзя, поэтому
          // углеводно-плотные блюда должны выигрывать у белковых при близкой дистанции.
          if (!scaled || !_rankWeights) return { r, d: dBase + fatLeanPenalty(scaled) };
          return { r, d: carbRoomScore(scaled, { p: tgt.p || 30, c: tgt.c || 40 }, dBase, tgt.f || 0) };
        })
        .sort((a, b) => a.d - b.d)
        .map((x) => x.r);
    // E3a: рабочее окно → только портативные блюда (иначе суп/паста не влезают в офис).
    const _inPortableWindow =
      !!args.portableMode && !!args.isWorkDay && isWorkWindowMeal(mealAny?.time, args.workStartMin, args.workEndMin);
    const _recPortable = (r: Recipe): boolean => {
      const ids: string[] = (r as any).ingredientIds || [];
      if (ids.length === 0) return false;
      return ids.every((id) => {
        const f = FOOD_DB.find((x) => x.id === id);
        return !!f && isPortableFood(f as any);
      });
    };
    let cands = pickRecipeOptions(pool, matchOpts, 6, excludeNames);
    if (_inPortableWindow) {
      const _pc = cands.filter(_recPortable);
      // В рабочее окно рецепт ставим ТОЛЬКО если он целиком портативный
      // (порошок/хлопья/орехи/фрукты/хлеб/йогурт). Иначе приём остаётся
      // продуктовым — продуктовый движок сам держит портативный гейт по времени.
      if (_pc.length === 0) return;
      cands = _pc;
    }
    // C2: обычные слоты НЕ получают peri-рецепты; peri-слот — только свой тип.
    if (periType) cands = cands.filter((r) => r.meal === periType);
    else cands = cands.filter((r) => !PERI_TYPES_SET.has(r.meal));
    // FIX base-2026-09: на HV в пост-трен — только быстрые угли (булгур/гречка GI45-46
    // медленные + клетчатка тормозят окно; тест R-1500 требует булгур 0 г).
    // Продуктовый движок в пост-трен берёт пул GI≥70 — паритет здесь.
    if (periType === 'postworkout' && _dayHighCarb) {
      const _noSlow = cands.filter(
        (r) => !(r.ingredientIds || []).some((id: string) => /bulgur|buckwheat/i.test(id || '')),
      );
      if (_noSlow.length > 0) cands = _noSlow;
    }
    // Aug 28: fallback — если скоринг с жёсткими гейтами опустошил выборку (экстремальные
    // цели: hardReject по девиации отсеял всё), основной приём НЕ должен остаться пустым.
    // Берём лучшие по макро-дистанции среди рецептов своего типа приёма (с ingredientIds).
    if (cands.length === 0) {
      const mealType = periType ?? mealTypeFromLabel(label || undefined);
      const sameType = pool
        .filter(
          (r) => r.meal === mealType && !excludeNames.has(r.name) && r.ingredientIds && r.ingredientIds.length > 0,
        )
        .filter((r) => !_inPortableWindow || _recPortable(r));
      // FIX base-2026-09: тот же HV-посттрен-гейт в фолбэке (иначе булгур вернётся здесь).
      const _sameFiltered =
        periType === 'postworkout' && _dayHighCarb
          ? sameType.filter((r) => !(r.ingredientIds || []).some((id: string) => /bulgur|buckwheat/i.test(id || '')))
          : sameType;
      // P1-01/P1-02/P1-03/P1-04: фолбэк ранжирует по макро-дистанции и РАНЬШЕ обходил
      // ограничения целиком — при пустом скоринге пользователю с аллергией/исключением
      // возвращался запрещённый рецепт. Здесь снимаем только МЯГКИЙ отбор по КБЖУ,
      // а жёсткие ограничения (имя/id/теги аллергенов/вегетарианство) держим.
      const _hardOk = (r: Recipe) => !recipeViolatesHardRestrictions(r, matchOpts);
      // FIX (PLN-29, ревью): фолбэк тоже уважает жёсткий бюджет времени.
      const _maxPrep = Number(matchOpts.maxPrepTimeMin) > 0 ? Number(matchOpts.maxPrepTimeMin) : 0;
      const _timeOk = (r: Recipe) => !_maxPrep || Number(r.prepTimeMin) <= _maxPrep;
      const _safeFiltered = _sameFiltered.filter((r) => _hardOk(r) && _timeOk(r));
      const _safeSame = sameType.filter((r) => _hardOk(r) && _timeOk(r));
      cands = rankCands(_safeFiltered.length > 0 ? _safeFiltered : _safeSame).slice(0, 6);
    }
    if (cands.length === 0) return;
    // D4: порошковый гейт — если 2 приёма дня уже с порошком (продуктом или рецептом),
    // убираем порошковые рецепты из кандидатов (fallback: цельная еда).
    // C2: пост-трен — зарезервированный порошковый слот (как в продуктовом движке).
    if (_powderCount() >= 2 && periType !== 'postworkout') {
      const _wholeFood = cands.filter((r) => !_recipeHasPowder(r));
      if (_wholeFood.length > 0) cands = _wholeFood;
    }
    // C1: гейт квот дня — двухпроходный. Сначала кандидаты БЕЗ жёстких нарушений
    // грамм-квот (орехи/масла/яйца/порошок); мягкий кап семейства — демотировка.
    // Если ни один чистый не закрыл приём (КБЖУ-гейт) — второй проход по всем:
    // лучше осознанное нарушение квоты, чем раздутый ×2.3 чужой рецепт.
    const _quotaBlocked = blockedIdsForNextMeal(quota, String(matchMealType));
    const HARD_QUOTA_FAMS = new Set(['nuts', 'seeds', 'oils']);
    const quotaClass = (r: Recipe): 0 | 1 | 2 => {
      const its = decomposedFacts(r).items;
      if (!its || its.length === 0) return 0;
      let worst: 0 | 1 | 2 = 0;
      for (const it of its) {
        const fd = FOOD_DB.find((f) => f.id === it.id);
        if (
          !foodAvailableWithQuota(
            { id: it.id, category: fd?.category, carbs: it.c, fiber: it.fiber } as any,
            _quotaBlocked,
          )
        ) {
          const fam = stapleFamilyOf(it.id) || '';
          if (!_quotaBlocked.has(`__FAM__${fam}`) || HARD_QUOTA_FAMS.has(fam)) return 2; // жёсткое нарушение
          worst = 1; // мягкое (семейство)
        }
      }
      return worst;
    };
    const rankedAll = rankCands(cands);
    const _clean = cands.filter((r) => quotaClass(r) === 0);
    const ranked = _clean.length > 0 && _clean.length < cands.length ? rankCands(_clean) : rankedAll;
    // Р-2.2: fitPct — «закрывает приём на ~N%» для каждого варианта (после масштаба
    // с капами); 90-110% подсвечивается зелёным в UI, крайние значения — варн.
    const flats: FlatRecipeOption[] = ranked.slice(0, 3).map((r) => {
      const f = flattenRecipeOption(r);
      const t = decomposedFacts(r).totals;
      if (t && t.kcal > 0 && targetKcal > 0) {
        // Чистка-2026: fitPct и порционный масштаб (×0.5/×1/×1.5/…) — из квантованного ряда
        const _ps = scaleOf(t.kcal, t.p, t.f, t.c);
        f.fitPct = Math.round(((_ps * t.kcal) / Math.max(50, targetKcal)) * 100);
        (f as any).portionScale = _ps;
      }
      return f;
    });
    mealAny.recipeOptions = flats;
    mealAny.recipeOptionNames = flats.map((f) => f.name);
    // Автовыбор лучшего кандидата — Р-2.2 «контур приёмки»: каждый ranked-кандидат
    // собирается ЦЕЛИКОМ (масштаб ×0.7-2.2 с капами по Б/Ж/У → пол реалистичных порций
    // → сайд-добивка в приём) и должен пройти гейт соответствия цели приёма:
    //   |ккал − цель| ≤ 25%, Б ≥ 0.80×цели, Ж ≤ 1.35×цели, У ≥ 0.70×цели.
    // Первый ПРОШЕДШИЙ берётся; ни один не прошёл — лучший по дистанции (как раньше)
    // + вариант остаётся доступным пользователю. Пустая декомпозиция → следующий.
    const tryBuild = (
      cand: Recipe,
    ): {
      flat: FlatRecipeOption;
      items: PlanItemLike[];
      totals: PlanTotalsLike;
      sideNote: string | null;
      rawCarbs: number;
    } | null => {
      const flat = flattenRecipeOption(cand);
      const built = buildRecipeMealItems(rebuildRecipeFromFlat(flat));
      if (!built || built.length === 0) return null;
      const decompTot = sumMealTotals(built);
      // Чистка-2026: МАСШТАБ В ПОРЦИЯХ. ГЕЙТ приёмки оценивается на непрерывном масштабе
      // (sCont — «рецепт способен закрыть приём»), а граммовки квантуются в порционный ряд
      // (×0.5/×1/×1.5/×2/×2.5/×3): остаток добирают сайды + посадка дня.
      const sCont = (() => {
        let s = Math.max(0.5, Math.min(heavyScaleMax, targetKcal / Math.max(50, decompTot.kcal || 1)));
        if (decompTot.p > 0) s = Math.min(s, (heavyProteinCap * (tgt.p || 30)) / decompTot.p);
        if (decompTot.f > 0) s = Math.min(s, (tgt.f || 0) > 0 ? (heavyFatCap * (tgt.f || 0)) / decompTot.f : 0.5);
        if (decompTot.c > 0) s = Math.min(s, (heavyCarbCap * (tgt.c || 40)) / decompTot.c);
        return Math.max(0.5, s);
      })();
      const s = scaleOf(decompTot.kcal || 1, decompTot.p, decompTot.f, decompTot.c);
      // Итерация D: компонентный скейл — base полностью, жир/приправы/овощи с потолками.
      let finalItems: PlanItemLike[] =
        s !== 1
          ? built.map((it) => scaleItem(it as PlanItemLike, scaleComponentAmount(it.id, it.amount || 0, s)))
          : (built as PlanItemLike[]);
      // rawCarbs: угли ЧИСТОГО рецепта (после масштаба, до сайд-добивки) — по ним carb-гейт.
      const rawCarbs = sumMealTotals(finalItems).c || 0;
      flat.appliedScale = s;
      // Чистка-2026: порционный масштаб сохраняется в данные рецепта — UI показывает «×N порции»
      (flat as any).portionScale = s;
      // Р-2.1: пол реалистичных порций в рецептурном ядре («18 г каши» — нет),
      // бюджет строго ×1.03 от цели приёма — пол не рушит сходимость дня ±3%.
      const _mealkT = (tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9;
      finalItems = applyRealisticFloors(
        finalItems.map((it) => ({ ...it, role: (it.role as any) || 'protein' })) as any,
        !!mealAny.target && /Перекус|Полдник|Второй завтрак/i.test(label),
        _mealkT ? _mealkT * 1.03 : undefined,
        true,
        args.athleteWeightKg ?? 80,
      ) as any;
      // Сайд-добивка В ТОТ ЖЕ приём: если после масштабирования приём недобирает >15% ккал,
      // добавляем гарнир/жир по доминирующему дефициту (для тяжей 100кг+ — до 2 сайдов, иначе пустой гарнир).
      let sideNote: string | null = null;
      {
        let tNow = sumMealTotals(finalItems);
        let kcalNow = tNow.kcal || 0;
        // Сайд добивка — порционный ряд даёт шаг до ±25% ккал: остаток порции добирают
        // сайды (до 2 везде, до 3 на high-carb — иначе недобор после кванта не закрыть).
        // Итерация D: «×3 + сайд» вместо раздувания рецепта сверх ×3 происходит сам:
        // капы держат рецепт, сайды закрывают остаток (sideNote ниже помечает добор).
        const maxSides = _dayHighCarb ? 3 : 2;
        let sidesAdded = 0;
        while (sidesAdded < maxSides) {
          const dP = (tgt.p || 0) - tNow.p;
          const dC = (tgt.c || 0) - tNow.c;
          const dF = (tgt.f || 0) - tNow.f;
          const rel = (v: number, t: number) => v / Math.max(1, t);
          // P1: порог добивки — НЕ только ккал. Высокоуглеводные приёмы (тяж/булк) часто
          // закрывают калорийность белком/жиром рецепта, оставляя дефицит углей → гарнир
          // не добавлялся и завтрак/обед недобирали углеводы в 2-3 раза («диетологии нет»).
          const kcalDeficit = targetKcal > 0 && kcalNow < targetKcal * 0.9;
          const carbDeficit = (tgt.c || 0) >= 50 && dC >= 25 && kcalNow < targetKcal * 1.03;
          if (!kcalDeficit && !carbDeficit) break;
          const used = new Set(finalItems.map((i) => i.id));
          const sidePoolFor = (ids: string[]) =>
            ids
              .map((id) => FOOD_DB.find((f) => f.id === id))
              .filter((f): f is FoodItem => !!f && !used.has(f.id) && _foodAllowedForArgs(f));
          let pool: FoodItem[];
          let macroOf: (f: FoodItem) => number;
          let dMacro: number;
          let role: string;
          if (rel(dC, tgt.c || 40) >= rel(dP, tgt.p || 30) && rel(dC, tgt.c || 40) >= rel(dF, tgt.f || 15)) {
            // HV: удобные первыми — рисовый крем (сухая мера 82У, fiber 1) → рис →
            // паста/картофель; гречка/булгур/батат на HV не добираем (объём тарелки и ЖКТ).
            // PRO: в завтрак — только овсяная семья (картошка/рис-гарнир в кашу — мусор).
            const _isBfSide = /Завтрак/i.test(label || '') || (mealAny as any).type === 'breakfast';
            pool = sidePoolFor(
              _isBfSide
                ? ['oats_dry', 'corn_flakes', 'cream_of_rice', 'muesli', 'whole_grain_bread']
                : _dayHighCarb
                  ? ['cream_of_rice', 'corn_flakes', 'rice_white', 'rice_basmati', 'pasta_durum', 'potato_boiled']
                  : [
                      'rice_white',
                      'buckwheat',
                      'potato_boiled',
                      'pasta_durum',
                      'sweet_potato',
                      'rice_basmati',
                      'bulgur',
                    ],
            );
            macroOf = (f) => f.carbs || 0;
            dMacro = dC;
            role = 'углеводы';
          } else if (rel(dP, tgt.p || 30) >= rel(dF, tgt.f || 15)) {
            // PRO: в завтрак белок-сайд — только яйца/творог (курица в кашу — мусор).
            const _isBfP = /Завтрак/i.test(label || '') || (mealAny as any).type === 'breakfast';
            const _isMainFlesh =
              !_isBfP &&
              args.proteinSourceMode === 'meat_fish' &&
              (!args.isVegetarian || args.allowFish) &&
              (matchMealType === 'lunch' || matchMealType === 'dinner');
            const _anchorSides = _isMainFlesh
              ? (args.proteinAnchors || [])
                  .flatMap((id) =>
                    id === 'tuna_canned'
                      ? ['tuna_fresh', 'tuna_steak', 'tuna_canned']
                      : [(CANNED_SUBSTITUTE as Record<string, string>)[id] || id, id],
                  )
                  .filter(Boolean)
              : [];
            const _pIds = _isBfP
              ? ['egg_whole', 'cottage_cheese_5', 'cottage_cheese_0', 'yogurt_greek', 'tofu']
              : _isMainFlesh
                ? [
                    ..._anchorSides,
                    'chicken_breast',
                    'turkey_breast',
                    'beef_lean',
                    'cod',
                    'pollock',
                    'tuna_fresh',
                    'tuna_steak',
                    'salmon',
                  ]
                : [
                    'chicken_breast',
                    'cottage_cheese_5',
                    'turkey_breast',
                    'egg_whole',
                    'tuna_fresh',
                    'tofu',
                    'tempeh',
                    'edamame',
                    'seitan',
                    'yogurt_greek',
                  ];
            pool = sidePoolFor(_pIds.filter((id) => !_isBfP || !isBreakfastBannedProtein(id)));
            macroOf = (f) => f.protein || 0;
            dMacro = dP;
            role = 'белок';
          } else {
            pool = sidePoolFor(['olive_oil', 'peanut_butter', 'avocado', 'walnuts']);
            macroOf = (f) => f.fat || 0;
            dMacro = dF;
            role = 'жиры';
          }
          const ok = pool
            .filter((f) => macroOf(f) > 5)
            .sort((a, b) =>
              role === 'углеводы' && _dayHighCarb
                ? carbConvenience(b) - carbConvenience(a) ||
                  macroOf(b) / Math.max(1, b.kcal || 1) - macroOf(a) / Math.max(1, a.kcal || 1)
                : macroOf(b) / Math.max(1, b.kcal || 1) - macroOf(a) / Math.max(1, a.kcal || 1),
            );
          const side = ok[0];
          if (!side || dMacro <= 8) break;
          // HV-капы сайдов: сухая мера рисового крема 150 г (=123У) — один сайд
          // закрывает больше без раздувания тарелки; булгур ужа́т до 150 г.
          // Обычные дни — legacy-капы.
          // Капы сайдов — единый RECIPE_SIDE_CAP(_HV) выше (см. FIX vedro-330).
          const _SIDE_CAP: Record<string, number> = _dayHighCarb ? RECIPE_SIDE_CAP_HV : RECIPE_SIDE_CAP;
          const _sideCap = _SIDE_CAP[side.id] ?? 200;
          let g = Math.floor(Math.min((dMacro / macroOf(side)) * 100, _sideCap) / 10) * 10;
          // §3E-хвост (I-связка): жировой сайд не выводит ЖИР ДНЯ за цель ×1.05 —
          // иначе экстрим-рецепт-день добивал приёмы маслом (оливковое 15 г ×2 = +30 г Ж,
          // dev 21.3% при белке ядер +18%: честная строка была только про белок).
          if (role === 'жиры' && targets && (targets.f || 0) > 0) {
            const _dayF = sumDayTotals(meals as any).f || 0;
            const _roomF = Math.max(0, (targets.f || 0) * 1.05 - _dayF);
            g = Math.min(g, Math.floor(((_roomF / Math.max(1, macroOf(side))) * 100) / 10) * 10);
            if (g < 10) break;
          }
          // Peri-слот: сайд не выводит приём за физиологический кап (предтрен 60/
          // пост-трен 75) — иначе «джем 55 г» в предтрен даёт 84У при капе 63.
          if (role === 'углеводы' && (periType === 'preworkout' || periType === 'postworkout')) {
            const _periSideCap = periType === 'preworkout' ? 60 : 75;
            const _roomC = Math.max(0, _periSideCap - (tNow.c || 0));
            if (_roomC < 10) break;
            g = Math.min(g, Math.floor(((_roomC / Math.max(1, macroOf(side))) * 100) / 10) * 10);
          }
          // FIX vedro-recipe: сайд не переливает обычный приём сверх цели+15%
          // (батат 330 в полный обед при пустых снеках). Комната считается от цели
          // приёма; peri-слоты выше уже ограничены физиологией — их не трогаем.
          if (!(periType === 'preworkout' || periType === 'postworkout')) {
            const _tCc = tgt.c || 0;
            if (_tCc > 0) {
              const _roomCc = Math.max(
                0,
                Math.floor((((_tCc * 1.15 + 10 - (tNow.c || 0)) / Math.max(1, macroOf(side))) * 100) / 10) * 10,
              );
              if (_roomCc < 30) break;
              g = Math.min(g, _roomCc);
            }
          }
          if (g < 30) break;
          finalItems = [
            ...finalItems,
            scaleItem(
              {
                name: side.name,
                id: side.id,
                amount: 100,
                kcal: Math.round(side.kcal || 0),
                p: side.protein || 0,
                f: side.fat || 0,
                c: side.carbs || 0,
                fiber: side.fiber || 0,
                role: role === 'углеводы' ? 'carb_slow' : role === 'белок' ? 'protein' : 'fat',
              },
              g,
            ),
          ];
          // Итерация D: бейдж «×3 + 🍚» — рецепт на капе масштаба, остаток несёт сайд.
          const _scaleTag = s >= 3 ? ` (рецепт ×${s})` : '';
          sideNote = sideNote
            ? sideNote + ` + ${side.name} ${g}г`
            : `➕ Сайд к «${flat.name}»${_scaleTag}: ${side.name} ${g} г (${role}) — приём добран до своей доли без «хвоста» в перекус`;
          tNow = sumMealTotals(finalItems);
          kcalNow = tNow.kcal || 0;
          sidesAdded++;
        }
      }
      return { flat, items: finalItems, totals: sumMealTotals(finalItems), sideNote, rawCarbs };
    };
    let chosen: {
      flat: FlatRecipeOption;
      items: PlanItemLike[];
      totals: PlanTotalsLike;
      sideNote: string | null;
      rawCarbs: number;
    } | null = null;
    let fallback: {
      flat: FlatRecipeOption;
      items: PlanItemLike[];
      totals: PlanTotalsLike;
      sideNote: string | null;
      rawCarbs: number;
    } | null = null;
    // F-carb-gate: рецепт обязан покрывать ≥55% углеводной цели ПРИРОДНЫМИ углями рецепта
    // (rawCarbs, до сайдов) — иначе «нут на 103 г углей, добитый сайдами ради гейта»,
    // который после резки корректором остаётся 33/103.
    const _carbGateOk = (built: { rawCarbs: number }): boolean => {
      // Гейт только для ОСНОВНЫХ приёмов: peri-слоты (пред/пост/перед сном) — функциональные
      // окна, их рецепты по природе углеводно легче, и «пост-трен без риса» — норма.
      // Порог 35%: ниже — «нут на углеводный приём» (абсурд); 35-50% — применяем с варном,
      // день дотянет корректор (полный отказ ломал минимум разнообразия недели).
      if (!isMain) return true;
      if ((tgt.c || 0) < 50) return true;
      return built.rawCarbs >= 0.35 * (tgt.c || 40) && built.rawCarbs <= 1.3 * (tgt.c || 40) + 10;
    };
    // C5 (Эпик C): ккал-гейт приёмки ±25% пропускал ПОЛОВИННЫЙ недобор (рецепт = 50%
    // приёма, остальное — сайды) — снижаем до ±15% (перекусы ±20%: их догоняет ребаланс).
    // Чистка-2026: с ПОРЦИОННЫМ рядом (шаги ×0.5) гейт ослаблен до ±22% — остаток порции
    // добирают сайды (maxSides=2) и посадка дня; гейты Б/Ж/У ослаблены пропорционально.
    const kcalTol = 0.22;
    // Peri-капы приёмки HV (стража физиологических окон в рецептурном пути):
    // предтрен ≤63 / пост-трен ≤79. Только high-carb дни: обычные дни идут legacy
    // (иначе гейт меняет выбор рецептов в 50 property-сценариях).
    // Pre-sleep в гейте приёмки НЕ ограничиваем (иначе авторский presleep-рецепт с мёдом+
    // лактозой ~19У отвергался бы). Кап 20У применяется ПОЗЖЕ отдельным trimPeriCarbs
    // (он аккуратно ужимает сайды/остаток до 20У, ядро — в последнюю очередь, до пола).
    const _periCarbCap = !_dayHighCarb ? null : periType === 'preworkout' ? 63 : periType === 'postworkout' ? 79 : null;
    const _passesGate = (built: { totals: PlanTotalsLike }): boolean => {
      const tk = built.totals.kcal || 1;
      if (_periCarbCap != null && built.totals.c > _periCarbCap + 1) return false;
      return (
        Math.abs(tk - targetKcal) / Math.max(1, targetKcal) <= kcalTol &&
        built.totals.p >= 0.72 * (tgt.p || 30) - 0.5 &&
        built.totals.p <= 1.3 * (tgt.p || 30) + 0.5 &&
        built.totals.f <= 1.4 * (tgt.f || 15) + 0.5 &&
        built.totals.c >= 0.62 * (tgt.c || 40) - 0.5 &&
        built.totals.c <= 1.35 * (tgt.c || 40) + 0.5
      );
    };
    for (const cand of ranked) {
      const built = tryBuild(cand);
      if (!built) continue;
      // Чистка-2026: fallback — ЛУЧШИЙ ПО ДИСТАНЦИИ кандидат ДО гейтов. Порционный ряд
      // (×0.5/×1/×1.5) выводит rawCarbs из ±коридора carb-гейта, и если fallback ставить
      // после гейтов — приём остаётся ПУСТЫМ (d4-d6 недели без рецептов). Пустой приём
      // хуже рецепта «не точно в цель»: его дотягивают сайды/корректор/посадка.
      if (!fallback) fallback = built;
      if (!_carbGateOk(built)) continue;
      if (_passesGate(built)) {
        chosen = built;
        break;
      }
    }
    // C1 второй проход: чистые кандидаты не закрыли приём по строгому гейту —
    // пробуем нарушителей квот с LEGACY-допуском ±25% (старое поведение гейта):
    // осознанное нарушение квоты лучше, чем раздутый ×2.3 чужой рецепт.
    if (!chosen && rankedAll !== ranked) {
      for (const cand of rankedAll) {
        const built = tryBuild(cand);
        if (!built) continue;
        if (!_carbGateOk(built)) continue;
        const tk = built.totals.kcal || 1;
        if (
          Math.abs(tk - targetKcal) / Math.max(1, targetKcal) <= 0.25 &&
          built.totals.p >= 0.8 * (tgt.p || 30) - 0.5 &&
          built.totals.p <= 1.3 * (tgt.p || 30) + 0.5 &&
          built.totals.f <= 1.35 * (tgt.f || 15) + 0.5 &&
          built.totals.c >= 0.7 * (tgt.c || 40) - 0.5 &&
          built.totals.c <= 1.35 * (tgt.c || 40) + 0.5
        ) {
          chosen = built;
          break;
        }
      }
    }
    if (!chosen && !fallback) return;
    const use = chosen || fallback!;
    // Fallback тоже уважает peri-кап: ужимаем углеводные пункты приёма до капа
    // (белок не трогаем) — иначе fallback «не точно в цель» сносит окно 60→132.
    if (_periCarbCap != null && use.totals.c > _periCarbCap + 1) {
      const over = use.totals.c - _periCarbCap;
      const carbIdx = use.items
        .map((it, ii) => ({ it, ii }))
        .filter(
          ({ it }) =>
            (it.c || 0) > 0 && it.role !== 'protein' && it.role !== 'fast_protein' && it.role !== 'slow_protein',
        );
      const carbSum = carbIdx.reduce((s, { it }) => s + (it.c || 0), 0);
      if (carbSum > 0 && over < carbSum) {
        const k = (carbSum - over) / carbSum;
        use.items = use.items.map((it, ii) => {
          if (!carbIdx.some((x) => x.ii === ii)) return it;
          const ng = Math.max(10, Math.round((it.amount || 0) * k));
          return scaleItem(it, ng);
        });
        use.totals = totalsAfterGramChange(use);
      }
    }
    const chosenFlat = use.flat;
    const finalItems = use.items;
    mealAny.items = finalItems;
    // §8.143 п. 8(3): тоталы варианта собраны из позиций — известный натрий приёма переносим
    // через общий помощник (иначе замена блюда стирала `totals.na`, как и добор/трим).
    mealAny.totals = totalsAfterGramChange({ items: finalItems, totals: (mealAny as any).totals });
    mealAny.recipeApplied = chosenFlat.name;
    mealAny.recipeAppliedData = chosenFlat;
    const _ps = (chosenFlat as any).portionScale || 1;
    mealAny.rationale = [
      ...(mealAny.rationale || []),
      `🍽 Рецепт «${chosenFlat.name}» — ×${_ps} ${_ps === 1 ? 'порция' : _ps < 2 ? 'порции' : 'порций'} (исходный = 1 порция)`,
    ];
    if (use.sideNote) mealAny.rationale = [...(mealAny.rationale || []), use.sideNote];
    if (!chosen)
      mealAny.rationale = [
        ...(mealAny.rationale || []),
        `⚠ Рецепт «${chosenFlat.name}» не закрывает приём точно (${Math.round(use.totals.kcal)} из ~${Math.round(targetKcal)} ккал) — проверьте варианты`,
      ];
    // PRO-второй рецепт (авто, большие мейны): обед 220У одним рецептом не закрыть
    // (пул lunch топ ~132У) — раньше добивали продуктами (печенье+фунчоза), получалась корзина.
    // Теперь: при цели ≥700 ккал и недоборе ≥25% пробуем второй совместимый рецепт
    // (другое блюдо: суп+второе, мясо+запеканка), масштаб ≤1.5, без порошка-дубля.
    // Только основные приёмы, только совместимые (recipeCompatibility), без повторов дня.
    if (isMain && targetKcal >= 700 && use.totals.kcal < targetKcal * 0.78) {
      const _needK = targetKcal - use.totals.kcal;
      const _needP = Math.max(0, (tgt.p || 30) - use.totals.p);
      const _needC = Math.max(0, (tgt.c || 40) - use.totals.c);
      const _needF = Math.max(0, (tgt.f || 15) - use.totals.f);
      if (_needK >= 200 && _needC >= 30) {
        for (const cand2 of ranked) {
          if (cand2.name === chosenFlat.name || dayUsedNames.has(cand2.name)) continue;
          if (usedNamesAcrossDays && usedNamesAcrossDays.has(cand2.name)) continue;
          try {
            if (!recipeCompatibility(chosenFlat as any, cand2 as any).compatible) continue;
          } catch {
            continue;
          }
          if (_recipeHasPowder(cand2) && _powderCount() >= 2 && periType !== 'postworkout') continue;
          const _core2 = scaleRecipeToTarget(
            cand2 as any,
            { kcal: _needK, p: _needP, f: _needF, c: _needC },
            args.athleteWeightKg ?? 80,
            { highCarb: _dayHighCarb },
          );
          if (!_core2 || _core2.items.length === 0) continue;
          if ((_core2.portions || 1) > 1.5) continue;
          const _tot2 = sumMealTotals(_core2.items as any);
          if (_tot2.kcal < _needK * 0.4 || _tot2.kcal > _needK * 1.1) continue;
          // Peri-капы второго тоже держим (предтрен/пост-трен окна).
          if (_periCarbCap != null && use.totals.c + _tot2.c > _periCarbCap + 1) continue;
          const _flat2 = flattenRecipeOption(cand2);
          (_flat2 as any).portionScale = _core2.portions;
          _flat2.appliedScale = _core2.scale;
          mealAny.items = [...(mealAny.items || []), ...(_core2.items as any)];
          mealAny.totals = totalsAfterGramChange(mealAny);
          (mealAny as any).recipeApplied2 = _flat2.name;
          (mealAny as any).recipeAppliedData2 = _flat2;
          mealAny.rationale = [
            ...(mealAny.rationale || []),
            `🍽 Второй рецепт «${_flat2.name}» — ×${_core2.portions} порции (два блюда на большой приём)`,
          ];
          dayUsedNames.add(_flat2.name);
          usedNamesAcrossDays?.add(_flat2.name);
          if (_recipeHasPowder(cand2)) _powderMealsUsed.add(mi);
          break;
        }
      }
    }
    dayUsedNames.add(chosenFlat.name);
    usedNamesAcrossDays?.add(chosenFlat.name);
    if (_recipeHasPowder(chosenFlat as unknown as Recipe)) _powderMealsUsed.add(mi);
    // C1: выбранный рецепт (с сайдами) регистрируется в дневных квотах —
    // следующий приём видит актуальный блок-лист семейств/грамм-лимитов.
    try {
      registerMealInQuota(quota, finalItems as any);
    } catch (e) {
      try {
        console.warn('[Planner] квоты рецепта не зарегистрированы:', e);
      } catch {}
    }
    appliedCount++;
  });

  // E4 (MIGP-lite): совместный подбор дискретных шагов порций основных приёмов.
  // Раньше каждый мейн выбирал ближайший шаг к СВОЕЙ цели — сумма дня уезжала.
  // Здесь перебираем шаги по всем «чистым» мейнам (в приёме только ингредиенты
  // рецепта, без сайдов/доборов) и применяем, ТОЛЬКО если максимальное отклонение
  // дня строго улучшилось. Сайды/перекусы не трогаются (учитываются как fixed).
  try {
    const _pureMains: Array<{ meal: any; core: { kcal: number; p: number; f: number; c: number }; ps: number }> = [];
    for (const m of meals as any[]) {
      const d: any = m?.recipeAppliedData;
      if (!d || !isMainMealLabel(m.label || '')) continue;
      const ids: string[] = d.ingredientIds || [];
      const items: any[] = Array.isArray(m.items) ? m.items : [];
      if (ids.length === 0 || items.length === 0) continue;
      if (!items.every((it: any) => ids.includes(it.id))) continue; // есть сайды/доборы
      const ps = Number(d.portionScale) || 1;
      if (ps <= 0) continue;
      _pureMains.push({
        meal: m,
        core: {
          kcal: (m.totals?.kcal || 0) / ps,
          p: (m.totals?.p || 0) / ps,
          f: (m.totals?.f || 0) / ps,
          c: (m.totals?.c || 0) / ps,
        },
        ps,
      });
    }
    if (_pureMains.length >= 2 && targets) {
      const _optSteps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5];
      const _others = (meals as any[]).reduce(
        (s, m) => {
          if (_pureMains.some((p) => p.meal === m)) return s;
          return {
            kcal: s.kcal + (m.totals?.kcal || 0),
            p: s.p + (m.totals?.p || 0),
            f: s.f + (m.totals?.f || 0),
            c: s.c + (m.totals?.c || 0),
          };
        },
        { kcal: 0, p: 0, f: 0, c: 0 },
      );
      const dayTarget = { kcal: targets.kcal || 0, p: targets.p || 0, f: targets.f || 0, c: targets.c || 0 };
      const _sum = (scales: number[]) =>
        _pureMains.reduce(
          (s, p, i) => ({
            kcal: s.kcal + p.core.kcal * scales[i],
            p: s.p + p.core.p * scales[i],
            f: s.f + p.core.f * scales[i],
            c: s.c + p.core.c * scales[i],
          }),
          { ..._others },
        );
      const curScales = _pureMains.map((p) => p.ps);
      const curDev = maxRelativeDeviation(_sum(curScales), dayTarget);
      const opt = optimizeRecipePortionScales(
        _pureMains.map((p) => p.core),
        dayTarget,
        _optSteps,
        _others,
      );
      // Инвариант: ядро рецепта НЕ ужимаем ниже выбранной порции (property-тест
      // «core не ниже целей») — совместный подбор работает только на рост.
      if (opt.devPct < curDev - 1e-6 && opt.scales.every((ns, i) => ns >= _pureMains[i].ps - 1e-9)) {
        _pureMains.forEach((p, i) => {
          const ns = opt.scales[i];
          if (!ns || ns === p.ps) return;
          const k = ns / p.ps;
          for (const it of p.meal.items as any[]) {
            it.amount = Math.round((it.amount || 0) * k);
            // P1-фикс: kcal из формулы МАКРОСОВ ПОСЛЕ округления (было it.kcal * k —
            // табличные kcal FOOD_DB дрейфуют до ±6%, и день, сведённый корректором в
            // ±3%, выезжал из коридора bjuFormula ≤3% после E4-оптимизатора).
            it.p = Math.round((it.p || 0) * k * 10) / 10;
            it.f = Math.round((it.f || 0) * k * 10) / 10;
            it.c = Math.round((it.c || 0) * k * 10) / 10;
            it.kcal = Math.round(it.p * 4 + it.f * 9 + it.c * 4);
            if (it.fiber != null) it.fiber = Math.round(it.fiber * k * 10) / 10;
            if (it.leucine_mg != null) it.leucine_mg = Math.round(it.leucine_mg * k);
          }
          const t = (p.meal.items as any[]).reduce(
            (acc: any, it: any) => ({
              kcal: (acc.kcal || 0) + (it.kcal || 0),
              p: (acc.p || 0) + (it.p || 0),
              f: (acc.f || 0) + (it.f || 0),
              c: (acc.c || 0) + (it.c || 0),
              fiber: (acc.fiber || 0) + (it.fiber || 0),
              leucine_mg: (acc.leucine_mg || 0) + (it.leucine_mg || 0),
            }),
            {} as any,
          );
          const _hadNa = (p.meal.totals as any)?.na;
          p.meal.totals = t;
          if (typeof _hadNa === 'number') {
            const _sumNa = Math.round(
              ((p.meal.items || []) as any[]).reduce((s2: number, it2: any) => s2 + itemSodiumMg(it2), 0),
            );
            if (_sumNa > 0) (p.meal.totals as any).na = _sumNa;
          }
          (p.meal.recipeAppliedData as any).portionScale = ns;
        });
      }
    }
  } catch (e) {
    try {
      console.warn('[Planner] E4-подбор порций рецептов пропущен:', e);
    } catch {}
  }

  // Ребаланс дня: недобор закрываем топ-апом в перекус, перебор режем по гибким слотам
  // (выбранные рецепты не трогаются). Цель — дневные КБЖУ в ±3%. C5: субротация пулов.
  const rb = rebalanceDayAfterRecipes(meals, targets, {
    excludedIds: _effectiveExcluded,
    intolerances: args.intolerances,
    seed: args.seed,
    highCarb: _dayHighCarb,
    hvStyle: args.hvStyle,
    weekIndex: args.weekIndex,
    portableMode: args.portableMode,
    isWorkDay: args.isWorkDay,
    workStartMin: args.workStartMin,
    workEndMin: args.workEndMin,
    plantCorridorPct: _plantCorridorPct,
    canonPct: _canonPct,
  });
  let notes = [...rb.notes];
  if (args.favoritesOnly) {
    const _favRecipes = args.favoriteRecipeNames?.size || 0;
    notes.push(
      _favPoolUsed
        ? `⭐ Только любимые: рецепты из любимых (${_favRecipes} в пуле).`
        : `⭐ Только любимые: любимых рецептов ${_favRecipes} — для сходимости пул рецептов полный; продукты фильтруются.`,
    );
  }
  // Peri-капы сразу после ребаланса (до корректора): топ-апы/сайды могли залить окна.
  notes.push(...trimPeriCarbs(rb.meals));

  // D4: единый корректор — после всех капов/ребелов доводим день до ≤3% по 4 осям.
  // Ядро рецепта трогается только в крайнем случае (±15% кумулятивно), гибкие слоты — свободно.
  let outMeals: any[] = rb.meals as any;
  // §8.94 (замер 120 кг mass/5 отдых): жировой разрыв 25 г доходил до корректора, и тот
  // «лечил» его УГЛЕВОДАМИ (CoR 150 → 310 г в обеде: ккал +12.6 %, Ж −22 %). Причина —
  // B12 (жировые бюджеты приёмов не суммируются в жир дня), поэтому корректор по жиру не
  // работает, а добор масла был загнан в окно 5–14 г в самом конце. Здесь жир гасится
  // ЛЁГКИМ шагом масла (5–15 г × до 3 раундов) в основной приём с наименьшим жиром —
  // приёмка только при падении худшей оси дня. Авторские порции рецептов не двигаются.
  {
    const _fatDev = (t: any): number => {
      const fr = (a: number, b: number) => (Math.abs(a - b) / Math.max(1, b)) * 100;
      return Math.max(
        fr(t.kcal, targets.kcal || 1),
        fr(t.f, targets.f || 1),
        fr(t.c, targets.c || 1),
        (Math.max(0, (targets.p || 0) - t.p) / Math.max(1, targets.p || 1)) * 100,
      );
    };
    const _mains = (rb.meals as any[]).filter((m: any) => ['breakfast', 'lunch', 'dinner'].includes(String(m.type)));
    // Экстрим-полоса (У≥8 г/кг — §7.2-Р-финал) не трогается: там день carb-load по построению.
    const _extremeCarb = (targets.c || 0) / Math.max(40, Number(args.athleteWeightKg) || 80) >= 8;
    for (let _round = 0; _round < 3 && _mains.length > 0 && !_extremeCarb; _round++) {
      const _t = sumDayTotals(rb.meals as any);
      const _gap = (targets.f || 0) - (_t.f || 0);
      if (_gap < 2 || _gap > 45) break;
      const _oil = FOOD_DB.find(
        (f: any) => (f.id === 'oil_olive' || f.id === 'oil_sunflower_unrefined') && _foodAllowedForArgs(f),
      );
      if (!_oil) break;
      const _host = [..._mains].sort((a: any, b: any) => (a.totals?.f || 0) - (b.totals?.f || 0))[0];
      // Шаг НЕ выводит жир за цель (иначе «добор» становится перебором: live70 +2.3 г = +4.1%).
      // QG51-лок: добор — реальная порция (масло 5–10 г, контракт QG46), а не крошка 2 г.
      const _g = Math.min(15, Math.max(5, Math.round(_gap)));
      if (_g < 5) break;
      const _snapItems = (_host.items || []).map((x: any) => ({ ...x }));
      const _snapTot = { ...(_host.totals || {}) };
      const _d0 = _fatDev(sumDayTotals(rb.meals as any) as any);
      _host.items = [
        ...(_host.items || []),
        scaleItem(
          {
            name: _oil.name,
            id: _oil.id,
            amount: 100,
            kcal: Math.round(_oil.kcal || 0),
            p: _oil.protein || 0,
            f: _oil.fat || 0,
            c: _oil.carbs || 0,
            fiber: _oil.fiber || 0,
            role: 'fat',
          } as any,
          _g,
        ),
      ];
      _host.totals = totalsAfterGramChange(_host);
      const _d1 = _fatDev(sumDayTotals(rb.meals as any) as any);
      // §8.50/§8.94 (правка 2026-11-24): приёмка — только при ПАДЕНИИ худшей оси дня.
      // Прежнее условие `_d1 > _d0 + 0.0005` пропускало «равный» шаг, и день с худшей осью
      // не по жиру получал масло 5 г с нотой «3.4 % → 3.4 %»: приём не приближал день к
      // цели, а «докармливал» канонический день (замок `planner-recipe-last-mile`: стадия
      // обязана молчать, когда добавка не улучшает день). Шаг дальше и не пробуем: масло в
      // тот же приём — единственный ход этой стадии, а «равный» результат даст и он.
      if (!(_d1 < _d0 - 0.0005)) {
        _host.items = _snapItems;
        _host.totals = _snapTot;
        break;
      }
      notes.push(
        `➕ Жир дня: ${_oil.name} ${_g} г → «${String(_host.label)}» (худшая ось дня ${_d0.toFixed(1)} % → ${_d1.toFixed(1)} %; последняя миля рецептурного дня)`,
      );
    }
  }
  // §8.135: запуск корректора — по канону ПУТИ. Раньше триггер стоял на общем 3 %: ручной
  // день 2.4 % до корректора не доходил вообще и получал в ленте «⚠ … (>2 %) — попробуйте
  // другие рецепты» без единой попытки свести его (корректор штатно доходит до <1 %).
  // Честный замер ПОСЛЕ жирового добора (rb.deviationPct считается до него): и условие
  // запуска, и строка «Корректор: A% → B%» должны говорить о факте.
  const _preCorrDev =
    Math.round(
      maxDeviationPct(
        sumDayTotals(rb.meals as any) as any,
        { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
      ) * 10,
    ) / 10;
  const needCorr = rb.withinTolerance === false || _preCorrDev > _canonPct;
  if (needCorr) {
    const corr = correctDayToTargets(rb.meals as any, targets as any, {
      // §8.135: и остановка итераций, и флаг — тем же каноном, что судит день.
      tolPct: _canonPct,
      excludedIds: _effectiveExcluded,
      intolerances: args.intolerances,
      allergenTags: args.allergenTags,
      allowCoreScale: true,
      maxIter: 80,
      weightKg: args.athleteWeightKg ?? 80,
      convenientCarbs: _dayHighCarb,
      highCarb: _dayHighCarb,
      portableMode: args.portableMode,
      isWorkDay: args.isWorkDay,
      workStartMin: args.workStartMin,
      workEndMin: args.workEndMin,
      hvStyle: args.hvStyle,
      weekIndex: args.weekIndex,
    });
    const corrDev = corr.deviationPct;
    // Финальное слияние дублей: сайд tryBuild + топ-ап ребаланса + добор корректора
    // могут положить один id дважды («рисовый крем 63 + 70») — суммируем в один пункт.
    mergeSameIdItems(corr.meals as any);
    // C1: финальный грамм-трим квот после корректора (его доборы идут мимо квот).
    const _trimNotes1 = trimQuotaOverflow(corr.meals as any);
    // Peri-капы после корректора (рост ядра/доборы могли залить окна).
    const _trimPeri1 = trimPeriCarbs(corr.meals as any);
    // FIX (аудит DATA-11): приёмка — по ФАКТУ после квот/peri-тримов, а не по corrDev
    // до них. Раньше нота могла печатать «✓ 15.6 % → 27.1 %» и день принимался.
    const _postTot = sumDayTotals(corr.meals as any);
    const _postDev =
      Math.round(
        maxDeviationPct(_postTot as any, { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any) * 10,
      ) / 10;
    if (corrDev + 1e-9 < _preCorrDev && _postDev + 1e-9 < _preCorrDev) {
      outMeals = corr.meals as any;
      notes = [
        ...notes,
        ..._trimNotes1,
        ..._trimPeri1,
        _postDev <= _canonPct
          ? `✓ Корректор дневных целей: ${_preCorrDev}% → ${_postDev}% (≤${_canonPct}%)`
          : `✓ Корректор дневных целей: ${_preCorrDev}% → ${_postDev}%`,
      ];
    }
  }
  if (outMeals === (rb.meals as any)) {
    const _trimNotes = trimQuotaOverflow(rb.meals);
    const _trimPeri = trimPeriCarbs(rb.meals);
    notes = [...notes, ..._trimNotes, ..._trimPeri];
  }

  // §7.2-Р-финал (D8): экстрим-угли — добор углей ПОСЛЕ всех проходов (ребаланс/корректор).
  // Перебор белка ядер запирает ккал-гейты промежуточных проходов (углеводный топ-ап
  // видится «перебором калорий приёма» и откатывается), поэтому добор здесь — как §7.2-7c
  // в продукт-пути. Только основные приёмы, только низкобелковые носители, ккал-перебор ≤ +5%.
  notes = [...notes, ...extremeCarbTopUp(outMeals, targets, { weightKg: args.athleteWeightKg ?? 80 })];

  // Волна-3 (компенсация census pending-5): белковое присутствие перекуса — финальный
  // инвариант рецептурного пути (R-1500: «перекус ≥100 ккал с белковым пунктом»).
  // Резка перебора/посадка ужимали единственный белковый пункт ниже 5 г (арахисовая паста
  // 27→19 г = 4.75 г Б) — перекус оставался «пустым по белку» при живых калориях.
  // Добавляем лёгкий белковый пункт (творожный тип, не порошок) — MPS-интервал дня цел.
  // §4.6: но НЕ тогда, когда день уже перебирает белок (рецептные ядра structural +Б):
  // добор усиливал отклонение (замер: plain 2600 три изолята по 30 г при Б +4.1%).
  // Инвариант MPS тогда остаётся честным советом, а не молчаливой порчей сходимости.
  {
    // §8.143: здесь стоял `sumMealTotals(outMeals)` — функция ждёт ПОЗИЦИИ, а получала приёмы,
    // поэтому `p` был всегда 0 и гард «день уже перебирает белок» не срабатывал
    // никогда (`skipped` = 0 на сетке 80 дней). Итог: белковый добор в перекус добавлялся даже
    // на дне с перебором Б, усиливая отклонение (§4.6).
    const _goalP0 = targets?.p || 0;
    // §8.143 (ревью, второй проход): порог считается ПЕРЕД КАЖДЫМ перекусом. Флаг, снятый один
    // раз до цикла, устаревал после первого добора: день на +1.9 % получал ~5.5 г Б в первом
    // перекусе и оставался «не перебирающим» для второго — второй добор уводил день за +5 %,
    // ровно туда, куда политика §4.6 запрещает. Замер сетки 80 дней: числа ИДЕНТИЧНЫ до и после
    // (доборов 8, пропусков 8 на 8 днях, сумма Б 14619 г, суммарный перебор 156.9 п.п.) — в окно
    // (goal, goal*1.02] с двумя бедными перекусами сетка не попадает, потому что поздняя стадия
    // «перекус заполнен» докидывает белок независимо от этого блока. То есть правка — про
    // честность правила на будущих днях, а не про сдвиг текущих планов; замка нет и это
    // осознанный долг (§8.143 п. 8).
    const _pOverNow = (): boolean => {
      if (!(_goalP0 > 0)) return false;
      return sumDayTotals(outMeals as any).p > _goalP0 * 1.02;
    };
    const _skippedSnacks: string[] = [];
    for (const m of outMeals as any[]) {
      const t = String((m as any).type || '');
      if (!t.startsWith('snack') || (m as any)._insulinWindow) continue;
      const items = (m.items || []) as any[];
      if (items.length === 0 || (m.totals?.kcal || 0) < 100) continue;
      if (items.some((i: any) => (i.p || 0) >= 5)) continue;
      if (_pOverNow()) {
        _skippedSnacks.push(m.label);
        continue;
      }
      const prot = topupFoods(TOPUP_PROTEIN_IDS, _effectiveExcluded, _normInto)
        .filter((f) => _foodAllowedForArgs(f) && (f.protein || 0) > 0 && (f.protein || 0) < 20)
        // FIX button-audit: добор белка в снеки шёл мимо вегетарианства — в вег-дне
        // появлялось мясо птицы из TOPUP_PROTEIN_IDS.
        .filter((f) => !args.isVegetarian || (f as any).isVegetarian !== false)
        .sort((a, b) => (a.kcal || 0) - (b.kcal || 0))[0];
      if (!prot) continue;
      const gP = Math.min(60, Math.max(30, Math.round(((5.5 / Math.max(1, prot.protein || 1)) * 100) / 5) * 5));
      m.items = [
        ...items,
        scaleItem(
          {
            name: prot.name,
            id: prot.id,
            amount: 100,
            kcal: Math.round(prot.kcal || 0),
            p: prot.protein || 0,
            f: prot.fat || 0,
            c: prot.carbs || 0,
            fiber: prot.fiber || 0,
          } as any,
          gP,
        ),
      ];
      // §8.143 п. 8(3): добор меняет граммы — тоталы ставим через `totalsAfterGramChange`,
      // иначе известный `totals.na` перекуса исчезал (та же болезнь, что лечил трим квот).
      m.totals = totalsAfterGramChange(m);
      notes.push(`🍽 «${m.label}»: белковый пункт восстановлен (${prot.name} ${gP} г) — перекус оставался без белка`);
    }
    if (_skippedSnacks.length > 0) {
      notes.push(
        `ℹ️ ${_skippedSnacks.join(', ')}: белок перекуса не добит — день уже выше цели белка (сходимость приоритетнее MPS-интервала)`,
      );
    }
  }

  // §3E-хвост перенесён НИЖЕ — ПОСЛЕ микро-добавки closeExtremeMicroGaps (она добавляет
  // семечки ≤25 г для VitE = +12 г жира, и ранний гейт жира умирал, ничего не находя).

  // §4.6: жир/углеводный перекос обычного дня (не экстрим-полоса). Замер: plain 2600
  // финишировал с Ж +4.1% при У −4% — рецептные ядра несут жир, а ребаланс молчит
  // (порог добора 120 ккал). Меняем НЕ-ядровой жировой сайд на низкобелковый
  // углеродный носитель с паритетом ккал: порции рецептов не трогаются, оси сходятся.
  // Guard «не навреди»: откат, если дневная девиация не улучшилась.
  if (
    !isExtremeCarbBand(targets?.c || 0, targets?.p || 0, args.athleteWeightKg ?? 80) &&
    (targets?.f || 0) > 0 &&
    (targets?.c || 0) > 0
  ) {
    const _t0 = sumDayTotals(outMeals as any);
    const _fOver = (_t0.f - targets.f) / targets.f > 0.02;
    const _cUnder = (targets.c - _t0.c) / targets.c > 0.02;
    const _swapKcalEquiv = (targets.f - _t0.f) * 9 + (targets.c - _t0.c) * 4;
    // Порог 10 ккал: защиту даёт guard «не навреди» ниже (откат приёма при
    // неудлучении), а не высокий порог — иначе хвосты ±3–4% молча лижут отклонение.
    if (_fOver && _cUnder && _swapKcalEquiv >= 10) {
      const _devBefore = maxDeviationPct(
        _t0 as any,
        { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
      );
      const _coreOf = (m: any): Set<string> =>
        new Set<string>([
          ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
      for (const m of outMeals as any[]) {
        const _mt = String((m as any).type || '');
        if ((m as any)._insulinWindow || ['presleep', 'preworkout', 'intra', 'postworkout'].includes(_mt)) continue;
        const _core = _coreOf(m);
        const _victims = ((m.items || []) as any[]).filter(
          (it) => it.role === 'fat' && !(it as any)._fixedGrams && !_core.has(it.id) && (it.amount || 0) >= 10,
        );
        if (_victims.length === 0) continue;
        // Низкобелковый носитель с максимальной углеводной плотностью (мясные блюда не лезут).
        const carb = topupFoods(weekRotateTopups(TOPUP_CARB_IDS, args.weekIndex), _effectiveExcluded, _normInto)
          .filter(
            (f) => _foodAllowedForArgs(f) && (f.protein || 0) < 5 && (f.carbs || 0) >= 15 && f.category !== 'veg_fruit',
          )
          .sort((a, b) => (b.carbs || 0) / Math.max(1, b.kcal || 1) - (a.carbs || 0) / Math.max(1, a.kcal || 1))[0];
        if (!carb) continue;
        const _snap = m.items.map((i: any) => ({ ...i }));
        const _mt0 = m.totals;
        for (const v of _victims) {
          const _perKcal = (v.kcal || 0) / Math.max(1, v.amount || 1);
          const _g = Math.max(
            5,
            Math.round(((((v.amount || 0) * _perKcal) / Math.max(1, carb.kcal || 1)) * 100) / 5) * 5,
          );
          if (_g < 5) continue;
          const idx = (m.items || []).indexOf(v);
          (m.items as any[])[idx] = scaleItem(
            {
              name: carb.name,
              id: carb.id,
              amount: 100,
              kcal: Math.round(carb.kcal || 0),
              p: carb.protein || 0,
              f: carb.fat || 0,
              c: carb.carbs || 0,
              fiber: carb.fiber || 0,
            } as any,
            _g,
          );
        }
        m.totals = totalsAfterGramChange(m);
        const _t1 = sumDayTotals(outMeals as any);
        const _devAfter = maxDeviationPct(
          _t1 as any,
          { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
        );
        if (_devAfter > _devBefore) {
          // откат приёма — «не навреди»
          (m.items as any[]).length = 0;
          _snap.forEach((i: any) => (m.items as any[]).push(i));
          m.totals = _mt0 || totalsAfterGramChange(m);
          continue;
        }
        notes.push(
          `⚖️ «${m.label}»: жировой сайд заменён на ${carb.name} (ккал-паритет) — день перебирал жир и недобирал угли`,
        );
        break; // одного приёма достаточно — пересчёт и выход
      }
    }
  }

  // §4.6 (зеркало свопа жира): перебор белка обычного дня. Замер: plain 2600 s0
  // финишировал с Б +4.2% (182/175) — ядра рецептов structural несут белок. Режем
  // НЕ-ядровые белковые пункты (порошок/творог в перекусах) до цели дня, но пол —
  // ≥5 г БЕЛКА в пункте (не 5 г продукта): иначе «перекус несёт белок» ломается.
  // Guard «не навреди»: откат приёма, если дневная девиация не улучшилась.
  // §7.2-Р: проход работает и на ЭКСТРИМ-полосе (был только на обычных днях): после
  // сужения жирового капа ядер сайды стали добивать белок, и R-HV train уходил в
  // Б +3.1% при цели. Овер — только умеренный (≤15%): на большом промахе
  // (R-HV P 280 при ядрах 345) работает честная эффективная цель, не trim.
  const _pOverR = (targets?.p || 0) > 0 ? (sumDayTotals(outMeals as any).p - targets.p) / targets.p : 0;
  if ((targets?.p || 0) > 0 && _pOverR > 0.02 && _pOverR <= 0.15) {
    const _t0p = sumDayTotals(outMeals as any);
    const _pOver = (_t0p.p - targets.p) / targets.p;
    if (_pOver > 0.02) {
      const _excessP = _t0p.p - targets.p;
      const _devBeforeP = maxDeviationPct(
        _t0p as any,
        { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
      );
      const _coreOfP = (m: any): Set<string> =>
        new Set<string>([
          ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
      for (const m of outMeals as any[]) {
        const _mt = String((m as any).type || '');
        if ((m as any)._insulinWindow || ['presleep', 'preworkout', 'intra', 'postworkout'].includes(_mt)) continue;
        const _core = _coreOfP(m);
        const _prot = ((m.items || []) as any[])
          .filter(
            (it) =>
              ['protein', 'fast_protein', 'slow_protein'].includes(it.role) &&
              !(it as any)._fixedGrams &&
              !_core.has(it.id) &&
              (it.p || 0) > 5,
          )
          .sort((a, b) => (b.p || 0) - (a.p || 0))[0];
        if (!_prot) continue;
        const _fd = FOOD_DB.find((f) => f.id === _prot.id);
        if (!_fd || !(_fd.protein || 0)) continue;
        const _snap = m.items.map((i: any) => ({ ...i }));
        const _mt0 = m.totals;
        // Срезаем излишек дня (округлением вниз до 5 г), но пол — не 5 г ПРОДУКТА, а 5 г БЕЛКА:
        // 5 г яйца — это 0.7 г белка, и перекус оставался «без белка» (замок
        // `planner-recipe-high-volume`: в каждом перекусе пункт ≥5 г белка; замер R-1500 —
        // яйцо 48 → 5 г, приём 15 → 9.7 г). Для яйца пол — 40 г, для изолята — 10 г.
        const _pPer100R = Number(_fd.protein) || 0;
        const _isPowderEarlyR = isProteinPowderId(String(_prot.id)) || _pPer100R >= 60;
        const _minAmountR = _isPowderEarlyR
          ? Math.max(20, Math.ceil(((5 / Math.max(1e-6, _pPer100R)) * 100) / 5) * 5)
          : Math.max(50, Math.ceil(((5 / Math.max(1e-6, _pPer100R)) * 100) / 5) * 5);
        const _cutG = Math.min(
          Math.max(0, (_prot.amount || 0) - _minAmountR),
          Math.floor(_excessP / (_fd.protein / 100) / 5) * 5,
        );
        if (_cutG < 5) continue;
        const _ng = (_prot.amount || 0) - _cutG;
        const _r = _ng / Math.max(1, _prot.amount || 1);
        _prot.amount = _ng;
        _prot.p = Math.round((_prot.p || 0) * _r * 10) / 10;
        _prot.f = Math.round((_prot.f || 0) * _r * 10) / 10;
        _prot.c = Math.round((_prot.c || 0) * _r * 10) / 10;
        _prot.kcal = Math.round(4 * _prot.p + 9 * _prot.f + 4 * _prot.c);
        _prot.fiber = Math.round((_prot.fiber || 0) * _r * 10) / 10;
        m.totals = totalsAfterGramChange(m);
        const _t1p = sumDayTotals(outMeals as any);
        const _devAfterP = maxDeviationPct(
          _t1p as any,
          { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
        );
        if (_devAfterP > _devBeforeP) {
          (m.items as any[]).length = 0;
          _snap.forEach((i: any) => (m.items as any[]).push(i));
          m.totals = _mt0 || totalsAfterGramChange(m);
          continue;
        }
        notes.push(`⚖️ «${m.label}»: ${_prot.name} ужат на ${_cutG} г — день перебирал белок (ядра рецептов)`);
        break;
      }
    }
  }

  // §3I: микро-плотные на 8000+ ккал в РЕЦЕПТУРНОМ пути — рецепты заменяют мейны, и
  // добавка продукт-пути (морковь/семечки) уходит вместе с ними; добиваем VitA/VitE
  // после основных проходов (ниже — только жировой гейт и финальная девиация).
  notes = [
    ...notes,
    ...closeExtremeMicroGaps(outMeals as any, {
      kcal: targets?.kcal || 0,
      sex: args.sex || 'male',
      excludedIds,
    }).notes,
  ];

  // §8.91: жировой гейт — НА ВСЕХ днях (раньше только экстрим-полоса). Замер на
  // согласованных целях: остаточные дефекты рецептурного контура — перебор Ж
  // (mass110/отд +21.7%, mass75/отд +10.8%, cut90/отд +6.3%, cutF50/трен +14.8%) и
  // как следствие недолив У (cut75/трен −9.1%). Жир — единственный макро, который
  // ядра рецептов добавляют «сверх» (масла/орехи в авторских блюдах), поэтому гейт
  // режет только ГИБКИЕ жировые пункты вне ядер и вне _fixedGrams.
  if ((targets?.f || 0) > 0) {
    const _fatRoom = (targets.f || 0) * 1.05;
    let _fatNow = sumDayTotals(outMeals as any).f || 0;
    if (_fatNow > _fatRoom) {
      for (const m of outMeals as any[]) {
        if (_fatNow <= _fatRoom) break;
        const _core = new Set<string>([
          ...((m.recipeAppliedData as any)?.ingredientIds || []),
          ...((m.recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
        for (const it of (m.items || []) as any[]) {
          if (_fatNow <= _fatRoom) break;
          const _isProteinRole = it.role === 'protein' || it.role === 'fast_protein' || it.role === 'slow_protein';
          const fd0 = FOOD_DB.find((f) => f.id === it.id);
          const _fatDense = (fd0?.fat || 0) >= 40;
          if (!(it.role === 'fat' || _fatDense) || _isProteinRole) continue;
          if ((it as any)._fixedGrams || _core.has(it.id)) continue;
          const fd = FOOD_DB.find((f) => f.id === it.id);
          if (!fd || (fd.fat || 0) < 30) continue;
          const _perG = (fd.fat || 0) / 100;
          // Пол: максимум из 5 г и микро-защищённой доли (VitE-добавка не умирает).
          const _floor = Math.max(5, (it as any)._microProtectedG || 0);
          const _cut = Math.min(
            Math.max(0, (it.amount || 0) - _floor),
            Math.ceil((_fatNow - _fatRoom) / _perG / 5) * 5,
          );
          if (_cut < 5) continue;
          const _ng = (it.amount || 0) - _cut;
          const _r = _ng / Math.max(1, it.amount || 1);
          it.amount = _ng;
          it.p = Math.round((it.p || 0) * _r * 10) / 10;
          it.f = Math.round((it.f || 0) * _r * 10) / 10;
          it.c = Math.round((it.c || 0) * _r * 10) / 10;
          it.kcal = Math.round(4 * it.p + 9 * it.f + 4 * it.c);
          it.fiber = Math.round((it.fiber || 0) * _r * 10) / 10;
          m.totals = totalsAfterGramChange(m);
          _fatNow = sumDayTotals(outMeals as any).f || 0;
        }
      }
      if (_fatNow < sumDayTotals(outMeals as any).f)
        notes = [...notes, `⚖️ Жир дня приведён к цели ×1.05 (жирные сайды/семечки на экстрим-полосе)`];
    }
  }

  // ── §8.50 (QG51): последняя миля рецептурного пути — честными граммами ───────
  // QG45 убрал фантомные макросы (позиция 8 г с макросами 160 г), и рецептурный день
  // 95 кг / 3600 ккал / 10 приёмов стал честно короче: жир −7.8 % (87.6 из 95), У −5.8 %.
  // §4.4-лок «сходимость kcal ≤4 %» покраснел (4.3 %) — не потому, что сборка испортилась,
  // а потому, что раньше канон держался фантомом (тот же класс, что §8.44/§8.45).
  // Добираем РЕАЛЬНОЙ едой, не распуханием авторских порций рецептов: остаток жира
  // 5–14 г — порцией масла 5–10 г (контракт QG46), остаток углеводов 12–40 г — гарниром
  // 30–200 г в приём с наибольшей комнатой. Авторские ядра (±3 %) не двигаются.
  // Каждая добавка принимается только если максимальная девиация дня падает.
  {
    const _mlSnapOf = (m: any) => ({
      items: (m.items || []).map((x: any) => ({ ...x })),
      totals: { ...(m.totals || {}) },
    });
    const _mlMains = (outMeals as any[]).filter((m: any) => ['breakfast', 'lunch', 'dinner'].includes(String(m.type)));
    const _mlTargets = { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any;

    const _mlDev = (): number => maxDeviationPct(sumDayTotals(outMeals as any) as any, _mlTargets);
    // §8.91 (решение владельца «а», узкая область): приёмка ДОБОРА идёт по одностороннему
    // канону — белок-пол. Причина: ядра рецептов уже дали +15% Б (резать нельзя), и
    // двусторонний штраф блокировал углеводный добор: день оставался 2349/129/55/333 при
    // цели 2524/112/56/393 (ккал −6.9%, У −15.3%). Выбор рецептов/тримы остаются
    // двусторонними — «бесплатный» белок на этапе отбора уводил пул в белковые бомбы.
    const _mlDevFloor = (): number => {
      const t = sumDayTotals(outMeals as any);
      const dk = (Math.abs((t.kcal || 0) - _mlTargets.kcal) / Math.max(1, _mlTargets.kcal)) * 100;
      const df = (Math.abs((t.f || 0) - _mlTargets.f) / Math.max(1, _mlTargets.f)) * 100;
      const dc = (Math.abs((t.c || 0) - _mlTargets.c) / Math.max(1, _mlTargets.c)) * 100;
      const dpUnder = (Math.max(0, _mlTargets.p - (t.p || 0)) / Math.max(1, _mlTargets.p)) * 100;
      return Math.max(dk, dpUnder, df, dc);
    };
    // §8.97: физическая норма тарелки (650 г × ws × 1.25 — мягкий кап, см. §8.97b) —
    // для последней мили и приёмки «не ведро».
    const _mlPlateCap = Math.round(650 * Math.max(1, Math.min(1.6, (args.athleteWeightKg ?? 80) / 80)) * 1.25);
    const _mlSolid = (m: any): number =>
      (m?.items || [])
        .filter((i: any) => !['liquid', 'supplement'].includes(String(i.role || '')))
        .reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0);
    const _mlTryAdd = (host: any, fd: any, grams: number, role: string, why: string, floorMode = false): boolean => {
      // §8.94b: минимум 2 г (было 5): жир дня на 96 г не сходится шагом 5 г — разрыв 3–4 г
      // (120 кг mass/5/трен: 92 против 96 = −4.2%) навсегда оставался за каноном.
      if (!host || !fd || grams < 2) return false;
      // §8.97: последняя миля тоже не имеет права делать «вёдра». Физическая норма тарелки
      // та же, что в движке (§8.95): 650 г × ws, якорь 80 кг. До правки обед 100 кг mass/4/трен
      // P1.8 получал рис 250 г + картофель 300 г = 988 г при капе 813.
      if (role !== 'fat' && _mlSolid(host) + grams > _mlPlateCap) return false;
      const devOf = () => (floorMode ? _mlDevFloor() : _mlDev());
      const snap = _mlSnapOf(host);
      const d0 = devOf();
      const item = scaleItem(
        {
          name: fd.name,
          id: fd.id,
          amount: 100,
          kcal: Math.round(fd.kcal || 0),
          p: fd.protein || 0,
          f: fd.fat || 0,
          c: fd.carbs || 0,
          fiber: fd.fiber || 0,
          role,
        } as any,
        grams,
      );
      host.items = [...(host.items || []), item];
      host.totals = totalsAfterGramChange(host);
      // §8.50 (правка 2026-11-24): приёмка строгая — шаг обязан СТРОГО снизить девиацию дня.
      // Прежнее `> d0 + 0.0005` пропускало «равный» шаг: нота «3.4 % → 3.4 %» была возможна,
      // хотя день не приближался к цели («докармливание» канонического дня).
      if (devOf() >= d0 - 0.0005) {
        host.items = snap.items;
        host.totals = snap.totals;
        return false;
      }
      notes.push(
        `➕ ${why}: ${fd.name} ${grams} г → «${String(host.label || host.type)}» (последняя миля рецептурного дня)`,
      );
      return true;
    };
    if (_mlMains.length > 0) {
      // §8.94 (замер 120 кг mass/5 отдых): окно 5–14 г было узким — при разрыве 25 г жира
      // последняя миля молчала, и день уходил в корректор, где жир −26 % «лечился»
      // углеводами (CoR 150 → 310 г в обеде, ккал +12.6 %). Теперь жир добирается ЛЁГКИМ
      // шагом масла: до 3 раундов, в каждом — лестница 5/10/15 г (не больше остатка),
      // берётся шаг с минимальной односторонней девиацией дня.
      // §8.50 (правка 2026-11-24): приёмка `_mlTryAdd` строгая — равный шаг больше не
      // принимается, поэтому шаг ищется по лестнице (как в углеводном блоке ниже), а не
      // одним ходом: стадия молчит только там, где ни один шаг не улучшает худшую ось дня.
      // Один вызов `_mlFatTryOnce` = максимум один принятый шаг масла; проходы повторяются
      // (и ещё раз — после углеводного добора ниже), чтобы остаток жира не остался за каноном.
      const _mlFatTryOnce = (): boolean => {
        const _t = sumDayTotals(outMeals as any);
        const _fatGap = (targets.f || 0) - (_t.f || 0);
        if (_fatGap < 2 || _fatGap > 45) return false;
        const _oil = FOOD_DB.find(
          (f: any) => (f.id === 'oil_olive' || f.id === 'oil_sunflower_unrefined') && _foodAllowedForArgs(f),
        );
        const _hostF = [..._mlMains].sort((a: any, b: any) => (a.totals?.f || 0) - (b.totals?.f || 0))[0];
        // QG51-лок: добавленная позиция — «реальная порция», а не крошка. Окно 2–4 г закрывало
        // разрыв, но писало в ноту «масло 2 г» (замок `planner-recipe-last-mile` требует ≥5 г,
        // контракт QG46 — масло 5–10 г). Лестница начинается с минимального шага 5 г: остаток
        // меньше 5 г не запрещает шаг (прежнее поведение), просто он единственный в лестнице,
        // а приёмку проходит только если девиация дня реально падает.
        const _gCapF = Math.max(5, Math.min(15, Math.floor(_fatGap)));
        if (!_oil || !_hostF) return false;
        const _snapF = _mlSnapOf(_hostF);
        const _baseF = _mlDevFloor();
        let _bestGF = 0;
        let _bestDevF = _baseF;
        for (let _gF = 5; _gF <= _gCapF; _gF += 5) {
          _hostF.items = [
            ..._snapF.items,
            scaleItem(
              {
                name: _oil.name,
                id: _oil.id,
                amount: 100,
                kcal: Math.round(_oil.kcal || 0),
                p: _oil.protein || 0,
                f: _oil.fat || 0,
                c: _oil.carbs || 0,
                fiber: _oil.fiber || 0,
                role: 'fat',
              } as any,
              _gF,
            ),
          ];
          _hostF.totals = totalsAfterGramChange(_hostF);
          const _dvF = _mlDevFloor();
          if (_dvF < _bestDevF - 0.0005) {
            _bestDevF = _dvF;
            _bestGF = _gF;
          }
        }
        // Откат проб: шаг применяет только `_mlTryAdd` — он же и отклонит его, если девиация
        // дня не упала строго ниже базы.
        _hostF.items = _snapF.items;
        _hostF.totals = _snapF.totals;
        if (_bestGF < 5 || !_mlTryAdd(_hostF, _oil, _bestGF, 'fat', 'Остаток жира дня', true)) return false;
        return true;
      };
      // §8.94: до трёх раундов, пока принятый шаг реально улучшает день.
      for (let _round = 0; _round < 3 && _mlFatTryOnce(); _round++);
      // (окно 12–40 г удалено: его работу делает блок ниже — с односторонней приёмкой.)
      // §8.91/§8.94: углеводный остаток 12–140 г — плотным носителем в основной приём
      // с максимальной углеводной комнатой. Раньше такой остаток 40–140 не добирался при
      // переборе Б (100 кг/4: день 3510/191/80/507 при цели 3600/180/80/540, У −6.3 %),
      // потому что окно 12–40 принималось по ДВУСТОРОННЕМУ dev, где перебор белка ядер
      // (резать нельзя) перекрывал весь эффект. Приёмка — по одностороннему канону.
      const _t2b = sumDayTotals(outMeals as any);
      const _carbGap2 = (targets.c || 0) - (_t2b.c || 0);
      if (_carbGap2 >= 12 && _carbGap2 <= 140) {
        const _denseId = ['rice_white', 'bulgur', 'potato_boiled'].find((id) =>
          FOOD_DB.some((f: any) => f.id === id && !(excludedIds && excludedIds.has(id))),
        );
        const _dense = _denseId ? FOOD_DB.find((f: any) => f.id === _denseId) : null;
        const _hosts = (outMeals as any[]).filter((m: any) =>
          ['lunch', 'dinner', 'breakfast'].includes(String(m.type)),
        );
        const _pool = _hosts.length > 0 ? _hosts : _mlMains;
        const _hostBig = [..._pool].sort(
          (a: any, b: any) => (b.target?.c ?? 0) - (b.totals?.c || 0) - ((a.target?.c ?? 0) - (a.totals?.c || 0)),
        )[0];
        if (_dense && _hostBig) {
          // Перебор Б (пол ядер) уже несёт лишние ккал: добирать углеводы «до цели У» без
          // оглядки на ккал нельзя — день уходит в +3.5% ккал (живой кейс 2612 при 2524).
          // Перебираем порцию шагом 10 г и берём ту, что минимизирует промах дня.
          const _per100 = Math.max(10, _dense.carbs || 25);
          const _room = Math.max(0, _mlPlateCap - _mlSolid(_hostBig));
          const _gMax = Math.min(
            Math.floor(_room / 10) * 10,
            Math.max(40, Math.min(400, Math.round(((_carbGap2 / _per100) * 100) / 10) * 10)),
          );
          const snap = _mlSnapOf(_hostBig);
          const base = _mlDevFloor();
          let bestG = 0,
            bestDev = base;
          for (let g = _gMax; g >= 40; g -= 10) {
            const item = scaleItem(
              {
                name: _dense.name,
                id: _dense.id,
                amount: 100,
                kcal: Math.round(_dense.kcal || 0),
                p: _dense.protein || 0,
                f: _dense.fat || 0,
                c: _dense.carbs || 0,
                fiber: _dense.fiber || 0,
                role: 'carb_slow',
              } as any,
              g,
            );
            _hostBig.items = [...snap.items, item];
            _hostBig.totals = totalsAfterGramChange(_hostBig);
            const dv = _mlDevFloor();
            if (dv < bestDev - 0.0005) {
              bestDev = dv;
              bestG = g;
            }
          }
          _hostBig.items = snap.items;
          _hostBig.totals = snap.totals;
          if (bestG >= 40) _mlTryAdd(_hostBig, _dense, bestG, 'carb_slow', 'Крупный остаток углеводов дня', true);
        }
      }
      // §8.50 (правка 2026-11-24): углеводный добор сдвигает худшую ось дня — после него
      // жировой остаток ещё раз проходит ту же лестницу. Шаг принимается только при строгом
      // падении девиации дня (`_mlTryAdd`), поэтому «докармливания» канонического дня нет.
      for (let _round = 0; _round < 3 && _mlFatTryOnce(); _round++);
    }
  }

  // ── §8.97: порционная гигиена (вёдра) — ДО закрывателя, чтобы он мог перераспределить ──
  const _hygNotes = applyPortionHygiene(outMeals as any, { weightKg: args.athleteWeightKg ?? 80 });
  if (_hygNotes.length > 0) notes = [...notes, ..._hygNotes];

  // ── §8.102 (B15a): смена ядра рецепта в слоте — ПОСЛЕ закрывателя ───────────────
  // В cut-ячейках весь перебор сидит в ядрах авторских рецептов: свободных носителей нет,
  // и закрыватель отказывается честно («худшая ось не упала»). Другой вариант рецепта в том
  // же слоте — законный рычаг (он уже был просчитан движком при посадке). Оценка свапа —
  // ТОЛЬКО по финальному исходу: пробный свап + повторный прогон закрывателя (`reconverge`).
  // Жадная оценка «до закрывателя» портила итог: 70 cut/5/отд P2.4 свап 7.6% → 5.4%, а
  // закрыватель после него выводил жир в 5.0% против прежних 4.3%.
  {
    const _closeArgs = [
      outMeals,
      { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c },
      { excludedIds, weightKg: args.athleteWeightKg ?? 80 },
    ] as const;
    const _swapNotes = applyRecipeCoreSwap(outMeals as any, targets as any, {
      weightKg: args.athleteWeightKg ?? 80,
      usedNames: usedNamesAcrossDays,
      prevUsedNames: _prevUsedNames,
      canonPct: _canonPct,
      reconverge: () => closeRecipeDayToCanon(_closeArgs[0] as any, _closeArgs[1] as any, _closeArgs[2] as any),
    });
    if (_swapNotes.length > 0) notes = [...notes, ..._swapNotes];
  }

  // ── §8.96: финальное сведение дня в канон 3% — и ДОБОР, и СРЕЗ ────────────────
  // Последняя миля выше умеет только ЛИТЬ. Остатки «+4.5% ккал / −7.5% жира» и
  // «+3.6% углеводов» лечатся только заменой/срезом (см. closeRecipeDayToCanon).
  const _closeNotes = closeRecipeDayToCanon(
    outMeals as any,
    { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c },
    { excludedIds, weightKg: args.athleteWeightKg ?? 80 },
  );
  if (_closeNotes.length > 0) notes = [...notes, ..._closeNotes];
  // §8.103: нота «День сведён/не сведён» печатается ПОСЛЕ всех стадий (ниже). Раньше она
  // считалась сразу после закрывателя, а §§8.98/8.101/8.102 продолжали менять день — и
  // фактический итог 3.4% показывался как «✓ День сведён к цели: 3%» (замер 110M5TP2.4).
  const _closeDev =
    Math.round(
      maxDeviationPct(
        sumDayTotals(outMeals as any) as any,
        { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
      ) * 10,
    ) / 10;

  // QG52: справедливость приёмов — ПОСЛЕ посадки блюд (§8.51). В продуктовом контуре её
  // зовёт сам движок; здесь она нужна, потому что до посадки выравнивание меняет выбор
  // рецептов и сходимость дня уезжает (замер: plain 2600 2.6 % → 4.4 %). Перенос идёт
  // тем же продуктом с той же плотностью, поэтому калории/Б/Ж/У дня не меняются —
  // девиация, посчитанная ниже, остаётся той же; меняется только раскладка по приёмам.
  if (!args.portableMode && outMeals.some((m: any) => !!m?.target)) {
    const _ffTot = sumDayTotals(outMeals as any);
    applyMealFairness(outMeals as any[], _ffTot as any, Number(args.athleteWeightKg) || 0, notes);
    // QG52-бис (§8.51 добор): перенос справедливости не срабатывает, когда у донора уже нет
    // ГИБКОГО углеводного носителя ≥20 г — корректор дня срезал его вместе с перебором.
    // Замер plain 2600 s0: «Перекус 3» 126 из 212 ккал; полдник был +37 ккал над собственной
    // целью, но его единственный носитель — гречка 32 г (2 г сверх порционного пола) — давал
    // <20 г переноса, и голодный слот оставался «не едой». Здесь тот же законный рычаг, что у
    // QG52 (перенос еды, а не добор ккал): донор отдаёт ЦЕЛУЮ гибкую углеводную позицию, пока
    // остаётся едой (≥150 ккал) и сам не «голодает»; плотность позиции не пересчитывается,
    // поэтому калории/Б/Ж/У дня не меняются. Тарелка приёмника — не больше 900 г.
    const rescueStarvingSlots = (ms: any[], noteList: string[]): void => {
      const TYPES = new Set<string>([
        'breakfast',
        'lunch',
        'dinner',
        'snack',
        'snack2',
        'snack3',
        'snack4',
        'snack5',
        'snack6',
      ]);
      const kcalOf = (m: any) => Number(m?.totals?.kcal) || 0;
      const tgtOf = (m: any) =>
        m?.target ? 4 * (Number(m.target.p) || 0) + 9 * (Number(m.target.f) || 0) + 4 * (Number(m.target.c) || 0) : 0;
      const starvingOf = (m: any): boolean => {
        const k = kcalOf(m);
        const t = tgtOf(m);
        return TYPES.has(String(m.type)) && t > 0 && k > 0 && (k < t * 0.5 || (k < 150 && k < t * 0.9));
      };
      const coreOf = (m: any): Set<string> =>
        new Set<string>([
          ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
      const solidOf = (m: any): number =>
        (m.items || [])
          .filter((i: any) => !['liquid', 'supplement'].includes(String(i?.role || '')))
          .reduce((s: number, i: any) => s + (Number(i?.amount) || 0), 0);
      const carbItemsOf = (m: any): any[] => {
        const core = coreOf(m);
        return (m.items || []).filter(
          (it: any) =>
            it &&
            (it.role === 'carb_slow' || it.role === 'carb_fast') &&
            !core.has(String(it.id)) &&
            !(it as any)._fixedGrams &&
            !(it as any)._microGap &&
            (Number(it.amount) || 0) >= 10 &&
            (Number(it.kcal) || 0) > 0,
        );
      };
      const devNow = (): number =>
        maxDeviationPct(
          sumDayTotals(ms as any) as any,
          { kcal: targets.kcal, p: targets.p, f: targets.f, c: targets.c } as any,
        );
      for (let pass = 0; pass < 3; pass++) {
        const hungry = ms
          .filter(starvingOf)
          .sort((a: any, b: any) => kcalOf(a) / Math.max(1, tgtOf(a)) - kcalOf(b) / Math.max(1, tgtOf(b)))[0];
        if (!hungry) break;
        const need = tgtOf(hungry) - kcalOf(hungry);
        if (need < 60) break;
        const dev0 = devNow();
        const snap = ms.map((m: any) => ({
          items: (m.items || []).map((x: any) => ({ ...x })),
          totals: { ...(m.totals || {}) },
        }));
        let movedKcal = 0;
        const moves: string[] = [];
        for (const donor of ms
          .filter((m: any) => m !== hungry && TYPES.has(String(m.type)) && kcalOf(m) - tgtOf(m) > 30)
          .sort((a: any, b: any) => kcalOf(b) - tgtOf(b) - (kcalOf(a) - tgtOf(a)))) {
          for (const it of carbItemsOf(donor)) {
            if (movedKcal >= need * 0.75) break;
            const dAmt = Number(it.amount) || 0;
            const dKcal = Number(it.kcal) || 0;
            if (kcalOf(donor) - dKcal < 150) break; // донор обязан остаться едой
            if (solidOf(hungry) + dAmt > 900) continue; // физическая норма тарелки
            const idx = (donor.items as any[]).indexOf(it);
            if (idx < 0) continue;
            donor.items = (donor.items as any[]).filter((_x: any, k: number) => k !== idx);
            (hungry.items as any[]).push({ ...it });
            donor.totals = totalsAfterGramChange(donor);
            hungry.totals = totalsAfterGramChange(hungry);
            movedKcal += dKcal;
            moves.push(
              `${it.name} 0→${Math.round(dAmt)} г (перенос из «${String(donor.label || donor.type)}»: ${Math.round(dAmt)}→0 г)`,
            );
          }
          if (movedKcal > 0) break;
        }
        if (movedKcal <= 0) break;
        const hostOk = tgtOf(hungry) <= 0 || kcalOf(hungry) <= tgtOf(hungry) + 25;
        const donorOk = !ms.some((m: any) => m !== hungry && TYPES.has(String(m.type)) && starvingOf(m));
        const dev1 = devNow();
        // Допуск 0.06 п.п. — только на округление склеек позиций; перенос плотности канон не двигает.
        if (!hostOk || !donorOk || dev1 > dev0 + 0.06) {
          ms.forEach((m: any, i: number) => {
            m.items = snap[i].items;
            m.totals = snap[i].totals;
          });
          break;
        }
        noteList.push(
          `🍽 «${String(hungry.label || hungry.type)}» добрана до еды: ${moves.join('; ')} — калории дня те же, приём ${Math.round(kcalOf(hungry))} из ${Math.round(tgtOf(hungry))} ккал`,
        );
      }
    };
  }
  // §8.98 (B17): «вёдра» больших атлетов. Перенос крахмалистого носителя из переполненной
  // тарелки в приём с комнатой — день не меняется (та же плотность того же продукта),
  // поэтому девиация ниже остаётся той же. Замер: 120 кг mass/5/отд P2.4 тарелка 1155 → ~1000 г.
  {
    const _ofTot = sumDayTotals(outMeals as any);
    applyPlateOverflowRelief(outMeals as any[], _ofTot as any, Number(args.athleteWeightKg) || 80, notes);
  }

  // §8.101 (B16): овощ-носитель → овощ-гарнир. ПОСЛЕ всех стадий (закрыватель, выравнивание,
  // перенос тарелок): раньше день ещё не в финальном виде, и замер показывал ноль переносов,
  // потому что на промежуточном состоянии овощ ещё не был виден как носитель углеводов.
  // Приёмка внутри стадии: худшая ось дня не хуже max(до + 0.35, 3%), канон не ломается,
  // клетчатка дня ≥25 г — иначе полный откат переноса.
  {
    const _vegNotes = applyVegCarrierHygiene(outMeals as any, targets as any, { weightKg: args.athleteWeightKg ?? 80 });
    if (_vegNotes.length > 0) notes = [...notes, ..._vegNotes];
  }

  // §8.104: один продукт — одна позиция в приёме. Свапы/переносы/овощная гигиена могли
  // положить в приём «рис 240 + рис 170» (ядро + добивка) — сводим до финального замера,
  // чтобы и нота, и тарелка говорили одно и то же. Суммы при этом не меняются.
  mergeDuplicateItems(outMeals as any);

  // §3I-хвост (рецептурный путь): closeExtremeMicroGaps держит рост ккал ≤2% цели, и на
  // 8600-ккал дне бюджет съедает сначала морковь (VitA 80 г), а VitE-семечкам достаётся
  // 20 г вместо 25 — день остаётся на 69% VitE (тест §3I «рецептурный экстрим»). Добираем
  // 1–2 г ТОГО ЖЕ источника, что поставил проход (пункт с `_microGap`), а не новую позицию:
  // это продолжение микро-стадии (рост ккал <0.2%), ядра рецептов не трогаются.
  if ((targets?.kcal || 0) >= 8000) {
    // Норма VitE — канон отчёта покрытия (planner-micro-coverage.RDA_BASE), не литерал:
    // иначе хвост и тест §3I разъедутся при правке RDA.
    const RDA_VITE = args.sex === 'female' ? RDA_BASE.VitE.female : RDA_BASE.VitE.male;
    const vitEOf = (): number =>
      (outMeals as any[]).reduce(
        (s: number, m: any) =>
          s +
          (m.items || []).reduce((ss: number, it: any) => {
            const fd = FOOD_DB.find((f: any) => f.id === it.id);
            return ss + (fd ? getMicroFromFood(fd as any, 'VitE') * ((Number(it.amount) || 0) / 100) : 0);
          }, 0),
        0,
      );
    let _vitE = vitEOf();
    if (_vitE < RDA_VITE * 0.7) {
      for (const m of outMeals as any[]) {
        if (_vitE >= RDA_VITE * 0.7) break;
        const items = (m.items || []) as any[];
        const solid = items
          .filter((i: any) => !['liquid', 'supplement'].includes(String(i?.role || '')))
          .reduce((s: number, i: any) => s + (Number(i?.amount) || 0), 0);
        for (let k = 0; k < items.length; k++) {
          if (_vitE >= RDA_VITE * 0.7) break;
          const it = items[k];
          if (!(it as any)._microGap || !['sunflower_seeds', 'almonds', 'olive_oil'].includes(String(it.id))) continue;
          const fd = FOOD_DB.find((f: any) => f.id === it.id);
          const per100 = fd ? getMicroFromFood(fd as any, 'VitE') : 0;
          if (!(per100 > 0)) continue;
          const deficitMg = RDA_VITE * 0.7 - _vitE;
          const needG = Math.min(10, Math.ceil((deficitMg / per100) * 100) + 1, Math.max(0, 900 - solid));
          if (needG < 1) continue;
          // Пункт микро-добавки помечен `_fixedGrams` — scaleItem его не растит; снимаем флаг
          // на копии (это и есть разрешённый рост источника, а не пересечение пола).
          const base = { ...it };
          delete (base as any)._fixedGrams;
          const next = scaleItem(base, (Number(it.amount) || 0) + needG);
          (next as any)._fixedGrams = next.amount;
          (next as any)._microProtectedG = next.amount;
          items[k] = next;
          m.totals = totalsAfterGramChange(m);
          _vitE = vitEOf();
          notes = [
            ...notes,
            `🧬 VitE-хвост: ${fd!.name} +${needG} г (покрытие ${Math.round((_vitE / RDA_VITE) * 100)}%) — бюджет 2% ккал ушёл на VitA`,
          ];
        }
      }
    }
  }

  // §3I-хвост-2 (VitA, рецептурный путь): микро-проход выше идёт ДО свапа ядер и
  // закрывателя, а они меняют рецепт целиком — овощи старого блюда уходят вместе с ним,
  // и день финиширует ниже 70% VitA, хотя проход видел норму (замер §3I «рецептурный
  // экстрим»: проход печатал только VitE-семечки, финал — VitA 51%). Поэтому VitA
  // добирается ПОСЛЕ всех стадий: растим `_microGap`-морковь, если проход её поставил,
  // иначе — одна позиция в приём с комнатой тарелки (кап 900 г, peri/инсулин не трогаем).
  if ((targets?.kcal || 0) >= 8000) {
    // Норма — канон отчёта покрытия, не литерал (иначе хвост и тест §3I разъедутся).
    const RDA_VITA = args.sex === 'female' ? RDA_BASE.VitA.female : RDA_BASE.VitA.male;
    const VITA_IDS = ['carrot', 'sweet_potato', 'spinach'];
    const _solidOfM = (m: any): number =>
      (m.items || [])
        .filter((i: any) => !['liquid', 'supplement'].includes(String(i?.role || '')))
        .reduce((s: number, i: any) => s + (Number(i?.amount) || 0), 0);
    const vitAOf = (): number =>
      (outMeals as any[]).reduce(
        (s: number, m: any) =>
          s +
          (m.items || []).reduce((ss: number, it: any) => {
            const _f = FOOD_DB.find((f: any) => f.id === it.id);
            return ss + (_f ? getMicroFromFood(_f as any, 'VitA') * ((Number(it.amount) || 0) / 100) : 0);
          }, 0),
        0,
      );
    let _vitA = vitAOf();
    if (_vitA < RDA_VITA * 0.7) {
      // 1) Продолжаем пункт микро-прохода (морковь/батат/шпинат), не плодим второй.
      for (const m of outMeals as any[]) {
        if (_vitA >= RDA_VITA * 0.7) break;
        const items = (m.items || []) as any[];
        for (let k = 0; k < items.length; k++) {
          if (_vitA >= RDA_VITA * 0.7) break;
          const it = items[k];
          if (!(it as any)._microGap || !VITA_IDS.includes(String(it.id))) continue;
          const fd = FOOD_DB.find((f: any) => f.id === it.id);
          const per100 = fd ? getMicroFromFood(fd as any, 'VitA') : 0;
          if (!(per100 > 0)) continue;
          // Рост — не больше нормы источника (80 г) и комнаты тарелки.
          const needG = Math.min(80, Math.max(0, 900 - _solidOfM(m)));
          if (needG < 10) continue;
          const base = { ...it };
          delete (base as any)._fixedGrams;
          const next = scaleItem(base, (Number(it.amount) || 0) + needG);
          (next as any)._fixedGrams = next.amount;
          (next as any)._microProtectedG = next.amount;
          items[k] = next;
          m.totals = totalsAfterGramChange(m);
          _vitA = vitAOf();
          notes = [
            ...notes,
            `🧬 VitA-хвост: ${fd!.name} +${needG} г (покрытие ${Math.round((_vitA / RDA_VITA) * 100)}%) — свап ядра унёс овощи микро-прохода`,
          ];
        }
      }
      // 2) Проход-источник не ставил (он видел норму до свапа) — ставим позицию с нуля.
      if (_vitA < RDA_VITA * 0.7) {
        let fd: any = null;
        for (const id of VITA_IDS) {
          const f = FOOD_DB.find((x: any) => x.id === id && _foodAllowedForArgs(x));
          if (f) {
            fd = f;
            break;
          }
        }
        if (fd && getMicroFromFood(fd as any, 'VitA') > 0) {
          const host = (outMeals as any[])
            .filter(
              (m: any) =>
                !['presleep', 'preworkout', 'intra', 'postworkout'].includes(String(m?.type || '')) &&
                !(m as any)._insulinWindow,
            )
            .filter((m: any) => !(m.items || []).some((i: any) => String(i.id) === String(fd.id)))
            .map((m: any) => ({ m, room: 900 - _solidOfM(m) }))
            .filter((x) => x.room >= 10)
            .sort((a, b) => b.room - a.room)[0];
          if (host) {
            const g = Math.min(80, host.room);
            const it: any = scaleItem(
              {
                id: fd.id,
                name: fd.name,
                amount: 100,
                kcal: Math.round(4 * (fd.protein || 0) + 9 * (fd.fat || 0) + 4 * (fd.carbs || 0)),
                p: fd.protein || 0,
                f: fd.fat || 0,
                c: fd.carbs || 0,
                fiber: fd.fiber || 0,
                role: 'veg',
              },
              g,
            );
            it._fixedGrams = it.amount;
            it._microGap = true;
            host.m.items = [...(host.m.items || []), it];
            host.m.totals = totalsAfterGramChange(host.m);
            _vitA = vitAOf();
            notes = [
              ...notes,
              `🧬 VitA-хвост: ${fd.name} +${g} г в «${String(host.m.label || host.m.type)}» (покрытие ${Math.round((_vitA / RDA_VITA) * 100)}%) — свап ядра унёс овощи микро-прохода`,
            ];
          }
        }
      }
    }
  }

  // Вегетарианская страховка: запускается ДО финального доводчика и вердикта, чтобы
  // убранное мясо/рыба (с уважением allowFish для пескетарианцев) гарантированно добралось в канон.
  if (args.isVegetarian) {
    const FLESH =
      /beef|chicken|turkey|pork|lamb|salmon|tuna|cod|fish|snapper|shrimp|sardine|mackerel|herring|veal|duck|bacon|ham|sausage|liver/i;
    let _removed = 0;
    outMeals.forEach((m) => {
      const items = (m.items || []) as any[];
      const keep = items.filter((it) => {
        if (args.allowFish && isFishId(it.id)) return true;
        const f = FOOD_DB.find((x) => x.id === it.id);
        const isFlesh =
          isFleshProteinId(it.id) ||
          FLESH.test(it.id || '') ||
          (!!f && f.category === 'protein' && FOOD_ALLERGEN_DIET[f.id]?.isVegetarian === false);
        if (isFlesh) {
          _removed++;
          return false;
        }
        return true;
      });
      if (keep.length !== items.length) {
        m.items = keep as any;
        m.totals = totalsAfterGramChange(m);
      }
    });
    if (_removed > 0) {
      notes = [
        ...notes,
        `🥦 Вегетарианский день: убрано мясо/рыба из ${_removed} позиц. — граммы добраны разрешёнными источниками.`,
      ];
    }
  }

  // FIX calibration (§4.6-финал): перебор белка ПОСЛЕ всех доборов/тримов с поправкой индексации отката.
  {
    const _canonR = typeof _canonPct === 'number' ? _canonPct : PLANNER_CONVERGENCE_PCT;
    const _axesR = (t: any) => ({
      k: (Math.abs((t.kcal || 0) - (targets.kcal || 0)) / Math.max(1, targets.kcal || 1)) * 100,
      f: (Math.abs((t.f || 0) - (targets.f || 0)) / Math.max(1, targets.f || 1)) * 100,
      c: (Math.abs((t.c || 0) - (targets.c || 0)) / Math.max(1, targets.c || 1)) * 100,
    });
    const _overR = (t: any) => ((targets?.p || 0) > 0 ? Math.max(0, (t.p - targets.p) / targets.p) : 0);
    const _cutDesc: string[] = [];
    let _guardR = 0;
    while (_overR(sumDayTotals(outMeals)) > _canonR / 100 && _guardR++ < 10) {
      const _t0 = sumDayTotals(outMeals);
      const _excessP = _t0.p - (targets.p || 0);
      const _a0 = _axesR(_t0);
      let _best: { m: any; ii: number; it: any; fd: any; cut: number; minA: number } | null = null;
      for (const m of outMeals as any[]) {
        const _mt = String((m as any).type || '');
        if ((m as any)._insulinWindow || ['presleep', 'preworkout', 'intra', 'postworkout'].includes(_mt)) continue;
        const _core = new Set<string>([
          ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
        const mItems = (m.items || []) as any[];
        for (let ii = 0; ii < mItems.length; ii++) {
          const it = mItems[ii];
          if (!['protein', 'fast_protein', 'slow_protein'].includes(String(it.role))) continue;
          if (it._fixedGrams || _core.has(it.id) || (Number(it.p) || 0) <= 1) continue;
          const fd = FOOD_DB.find((f) => f.id === it.id);
          if (!fd || !(Number(fd.protein) > 0)) continue;
          const _isPowder = isProteinPowderId(String(it.id)) || Number(fd.protein) >= 60;
          const _minA = _isPowder
            ? Math.max(20, Math.ceil(((5 / Math.max(1e-6, Number(fd.protein) || 1)) * 100) / 5) * 5)
            : 50;
          const _avail = (Number(it.amount) || 0) - _minA;
          if (_avail < 5) continue;
          const _cut = Math.min(
            _avail,
            Math.max(5, Math.floor(_excessP / (Math.max(1, Number(fd.protein)) / 100) / 5) * 5),
          );
          if (!_best || (Number(it.p) || 0) > (Number(_best.it.p) || 0)) {
            _best = { m, ii, it, fd, cut: _cut, minA: _minA };
          }
        }
      }
      if (!_best) break;
      const _m = _best.m;
      const _ii = _best.ii;
      const _g0 = Number(_best.it.amount) || 0;
      const _snap = (_m.items as any[]).map((x: any) => ({ ...x }));
      const _applyCut = (g: number) => {
        const _liveIt = (_m.items as any[])[_ii];
        if (!_liveIt) return;
        const _r = g / Math.max(1, _g0);
        _liveIt.amount = g;
        _liveIt.p = Math.round((_liveIt.p || 0) * _r * 10) / 10;
        _liveIt.f = Math.round((_liveIt.f || 0) * _r * 10) / 10;
        _liveIt.c = Math.round((_liveIt.c || 0) * _r * 10) / 10;
        _liveIt.kcal = Math.round(4 * _liveIt.p + 9 * _liveIt.f + 4 * _liveIt.c);
        _liveIt.fiber = Math.round((_liveIt.fiber || 0) * _r * 10) / 10;
        _m.totals = totalsAfterGramChange(_m);
      };
      let _accepted: number | null = null;
      for (const _g of [_g0 - _best.cut, _g0 - Math.max(5, Math.floor(_best.cut / 2 / 5) * 5)]) {
        if (_g < _best.minA || _g === _g0) continue;
        _applyCut(_g);
        const _t1 = sumDayTotals(outMeals);
        const _a1 = _axesR(_t1);
        const _axesOk = (['k', 'f', 'c'] as const).every((k) => _a1[k] <= Math.max(_canonR, _a0[k]) + 1e-9);
        if (_axesOk && _overR(_t1) < _overR(_t0) - 1e-9) {
          _accepted = _g;
          break;
        }
        (_m.items as any[]).length = 0;
        _snap.forEach((x: any) => (_m.items as any[]).push({ ...x }));
        _m.totals = totalsAfterGramChange(_m);
      }
      if (_accepted === null) break;
      _cutDesc.push(`${_best.fd.name} ${Math.round(_g0)} → ${Math.round(_accepted)} г`);
    }
    if (_cutDesc.length > 0) {
      const _tFin = sumDayTotals(outMeals);
      notes = [
        ...notes,
        `🔻 Белок дня: срез не-ядровых пунктов (${_cutDesc.join('; ')}) — факт ${Math.round(_tFin.p)} г при цели ${Math.round(targets.p || 0)} г (+${Math.round(_overR(_tFin) * 100)}%), канон по ккал/Ж/У держится`,
      ];
    }
  }

  // Финальный проход рецептурного качества + двусторонняя 4-осевая сходимость (<= _canonPct)
  const _bilatDevR = (t: any): number => {
    const dk = (targets?.kcal || 0) > 0 ? (Math.abs((t.kcal || 0) - targets.kcal) / targets.kcal) * 100 : 0;
    const dp = (targets?.p || 0) > 0 ? (Math.abs((t.p || 0) - targets.p) / targets.p) * 100 : 0;
    const df = (targets?.f || 0) > 0 ? (Math.abs((t.f || 0) - targets.f) / targets.f) * 100 : 0;
    const dc = (targets?.c || 0) > 0 ? (Math.abs((t.c || 0) - targets.c) / targets.c) * 100 : 0;
    return Math.max(dk, dp, df, dc);
  };
  {
    const _canonR = typeof _canonPct === 'number' ? _canonPct : PLANNER_CONVERGENCE_PCT;
    const _fibCapR = Math.min(
      FIBER_HARD_CAP_G,
      typeof args.fiberCapG === 'number' && args.fiberCapG > 0 ? args.fiberCapG : FIBER_HARD_CAP_G,
    );
    const _fibNowR = () =>
      (outMeals as any[]).reduce(
        (s, m) => s + (m.items || []).reduce((a: number, it: any) => a + (Number(it.fiber) || 0), 0),
        0,
      );
    const _solidOfMealR = (m: any) =>
      (m.items || []).reduce((s: number, it: any) => (it.role === 'liquid' ? s : s + (Number(it.amount) || 0)), 0);

    // 1. Устранение вырожденных порций (<40г не-порошковый белок в мейнах / <50г не-ядровое мясо/рыба / 1-4г масло / <15г гарнир)
    const _cleanDegenerateR = () => {
      for (const m of outMeals as any[]) {
        const isMainM = ['breakfast', 'lunch', 'dinner'].includes(String((m as any).type || ''));
        const items = (m.items || []) as any[];
        for (let ii = items.length - 1; ii >= 0; ii--) {
          const it = items[ii];
          if (it._fixedGrams) continue;
          const a = Number(it.amount) || 0;
          if (a <= 0) {
            items.splice(ii, 1);
            continue;
          }
          const fd = FOOD_DB.find((f) => f.id === it.id);
          const isOil = fd && (Number(fd.fat) || 0) >= 80 && it.role === 'fat';
          const isPowder = isProteinPowderId(String(it.id)) || (fd && Number(fd.protein) >= 60);
          const isWholeProt =
            (it.role === 'protein' || it.role === 'fast_protein' || it.role === 'slow_protein') && !isPowder;
          const isFlesh = isFleshProteinId(String(it.id));

          if (isOil && a < 5) {
            const devKeep = (() => {
              const sc = scaleItem(it, 5);
              items[ii] = sc;
              const d = _bilatDevR(sumDayTotals(outMeals));
              items[ii] = it;
              return d;
            })();
            const devRm = (() => {
              items.splice(ii, 1);
              const d = _bilatDevR(sumDayTotals(outMeals));
              items.splice(ii, 0, it);
              return d;
            })();
            if (devRm < devKeep) items.splice(ii, 1);
            else items[ii] = scaleItem(it, 5);
          } else if (isWholeProt && ((isMainM && a < 40) || (isFlesh && a < 50))) {
            const floorG = isFlesh ? 50 : 40;
            const devBump = (() => {
              items[ii] = scaleItem(it, floorG);
              const d = _bilatDevR(sumDayTotals(outMeals));
              items[ii] = it;
              return d;
            })();
            const mProt = items.reduce((s, x) => s + (x === it ? 0 : Number(x.p) || 0), 0);
            const devRm =
              isMainM && mProt < 15
                ? Infinity
                : (() => {
                    items.splice(ii, 1);
                    const d = _bilatDevR(sumDayTotals(outMeals));
                    items.splice(ii, 0, it);
                    return d;
                  })();
            if (devRm < devBump) items.splice(ii, 1);
            else items[ii] = scaleItem(it, floorG);
          } else if (isMainM && it.role === 'carb_slow' && a < 15) {
            const devBump = (() => {
              items[ii] = scaleItem(it, 20);
              const d = _bilatDevR(sumDayTotals(outMeals));
              items[ii] = it;
              return d;
            })();
            const devRm = (() => {
              items.splice(ii, 1);
              const d = _bilatDevR(sumDayTotals(outMeals));
              items.splice(ii, 0, it);
              return d;
            })();
            if (devRm < devBump) items.splice(ii, 1);
            else items[ii] = scaleItem(it, 20);
          }
        }
        m.totals = totalsAfterGramChange(m);
      }
    };
    _cleanDegenerateR();

    // 1b. Гигиена §8.97: не более одного плотного носителя carb_slow >= 250г на приём (перенос в лёгкий приём)
    const _relieveDenseStarchR = () => {
      const _plateSoftLim = Math.round(
        650 * Math.max(1, Math.min(1.6, (Number(args.athleteWeightKg) || 80) / 80)) * 1.25,
      );
      for (const m of outMeals as any[]) {
        const coreIds = new Set<string>([
          ...(((m as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((m as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
        const dense = ((m.items || []) as any[])
          .filter((it) => it.role === 'carb_slow' && (Number(it.amount) || 0) >= 250)
          .sort(
            (a, b) =>
              (coreIds.has(b.id) || b._fixedGrams ? 1 : 0) - (coreIds.has(a.id) || a._fixedGrams ? 1 : 0) ||
              (Number(b.amount) || 0) - (Number(a.amount) || 0),
          );
        if (dense.length <= 1) continue;
        for (const sec of dense.slice(1)) {
          if (sec._fixedGrams || coreIds.has(sec.id)) continue;
          const curA = Number(sec.amount) || 0;
          const cutG = Math.ceil((curA - 240) / 5) * 5;
          if (cutG < 5 || curA - cutG < 15) continue;
          const keepA = curA - cutG;
          const movedPart = scaleItem(sec, cutG);
          const recvs = (outMeals as any[])
            .filter(
              (r) =>
                r !== m &&
                !(r as any)._insulinWindow &&
                !['preworkout', 'postworkout', 'intra', 'presleep'].includes(String((r as any).type || '')) &&
                _solidOfMealR(r) + cutG <= _plateSoftLim &&
                ((r.items || []) as any[]).filter((x) => x.role === 'carb_slow' && (Number(x.amount) || 0) >= 250)
                  .length === 0,
            )
            .sort((a, b) => _solidOfMealR(a) - _solidOfMealR(b));
          const host = recvs.find((r) => {
            const same = ((r.items || []) as any[]).find((x) => x.id === sec.id && x.role === sec.role && !x._fixedGrams);
            return !same || Number(same.amount || 0) + cutG < 250;
          });
          const mIdx = (m.items as any[]).indexOf(sec);
          if (mIdx < 0) continue;
          m.items[mIdx] = scaleItem(sec, keepA);
          m.totals = totalsAfterGramChange(m);
          if (host) {
            const sameH = ((host.items || []) as any[]).findIndex(
              (x) => x.id === sec.id && x.role === sec.role && !x._fixedGrams,
            );
            if (sameH >= 0) {
              host.items[sameH] = scaleItem(host.items[sameH], Number(host.items[sameH].amount || 0) + cutG);
            } else {
              host.items = [...(host.items || []), movedPart];
            }
            host.totals = totalsAfterGramChange(host);
          }
        }
      }
    };
    _relieveDenseStarchR();

    // 2. Жёсткий кап клетчатки min(85, args.fiberCapG) с сохранением углеводов
    const _fibTolR = _fibCapR <= 30 ? 0.02 : 0.3;
    const _enforceFibCapR = (): boolean => {
      let trimmedAny = false;
      let _fibGuardR = 0;
      while (_fibNowR() > _fibCapR + _fibTolR && _fibGuardR++ < 14) {
        let bestF: { m: any; ii: number; it: any; dens: number; minG: number } | null = null;
        for (const m of outMeals as any[]) {
          const items = (m.items || []) as any[];
          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (it._fixedGrams) continue;
            const fib = Number(it.fiber) || 0;
            const amt = Number(it.amount) || 0;
            if (fib <= 0.15 || amt <= 5) continue;
            const minG =
              _fibCapR <= 30 && ['veg', 'fruit', 'fat'].includes(String(it.role))
                ? 0
                : it.role === 'carb_slow'
                  ? 20
                  : 15;
            if (amt - minG < 5) continue;
            const dens = fib / amt;
            if (!bestF || dens > bestF.dens) bestF = { m, ii, it, dens, minG };
          }
        }
        if (!bestF) break;
        const g0 = Number(bestF.it.amount) || 0;
        const needCut = Math.min(g0 - bestF.minG, Math.max(5, Math.ceil((_fibNowR() - _fibCapR) / bestF.dens / 5) * 5));
        if (needCut < 5) break;
        const na = g0 - needCut;
        if (na <= 0) bestF.m.items.splice(bestF.ii, 1);
        else bestF.m.items[bestF.ii] = scaleItem(bestF.it, na);
        bestF.m.totals = totalsAfterGramChange(bestF.m);
        trimmedAny = true;
      }
      return trimmedAny;
    };
    _enforceFibCapR();

    // 3. Двусторонний цикл сходимости (сайды -> единый скейл рецепта -> чистые сайд-добавки -> полировка)
    const _l1ErrR = (t: any) =>
      ((targets.kcal ? Math.abs(t.kcal - targets.kcal) / targets.kcal : 0) +
        (targets.p ? Math.abs(t.p - targets.p) / targets.p : 0) +
        (targets.f ? Math.abs(t.f - targets.f) / targets.f : 0) +
        (targets.c ? Math.abs(t.c - targets.c) / targets.c : 0)) *
      100;
    const _cumScale = new Map<any, number>();
    const _eligibleRecipeScale = (m: any) =>
      !(m as any)._insulinWindow &&
      !['presleep', 'preworkout', 'intra'].includes(String((m as any).type || '')) &&
      (!!m.recipeApplied || !!(m as any).recipeApplied2) &&
      (m.items || []).length > 0;

    if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
      polishDayBilateral(outMeals as any[], targets, {
        tolPct: _canonR - 0.05,
        weightKg: args.athleteWeightKg,
        fiberCapG: _fibCapR,
        allowCoreScale: false,
        singleDenseStarch: true,
      });
    }

    for (let _roundR = 0; _roundR < 16 && _bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9; _roundR++) {
      let progressed = false;
      const curTot = sumDayTotals(outMeals);
      let bestDev = _bilatDevR(curTot);
      let bestL1 = _l1ErrR(curTot);

      // 3a) Единый пропорциональный скейл всего рецепта (сохраняет кулинарную пропорцию)
      let bestScaleMove: { m: any; nextItems: any[]; factor: number } | null = null;
      for (const m of outMeals as any[]) {
        if (!_eligibleRecipeScale(m)) continue;
        const cScale = _cumScale.get(m) ?? 1;
        const origItems = (m.items || []) as any[];
        const origTotals = m.totals;
        for (const mult of [0.95, 0.9, 0.85, 1.05, 1.1, 1.15]) {
          const nextCum = cScale * mult;
          if (nextCum < 0.65 || nextCum > 1.45) continue;
          let valid = true;
          const candItems = origItems.map((it: any) => {
            if (it._fixedGrams) return it;
            const fd = FOOD_DB.find((f) => f.id === it.id);
            const isOil = fd && (Number(fd.fat) || 0) >= 80 && it.role === 'fat';
            const isPowder = isProteinPowderId(String(it.id)) || (fd && Number(fd.protein) >= 60);
            const isProt = ['protein', 'fast_protein', 'slow_protein'].includes(String(it.role)) && !isPowder;
            const rawG = Math.round((Number(it.amount) || 0) * mult);
            const stepG = isOil ? rawG : Math.round(rawG / 5) * 5;
            let g = Math.max(isOil ? 5 : isProt ? 50 : 15, stepG);
            if (isPowder && g > 60) g = Math.min(60, Math.max(Number(it.amount) || 0, 60));
            if (isOil && g < 5) valid = false;
            if (isProt && ['breakfast', 'lunch', 'dinner'].includes(String(m.type)) && g < 40) valid = false;
            return scaleItem(it, g);
          });
          if (!valid) continue;
          m.items = candItems;
          m.totals = totalsAfterGramChange(m);
          if (_solidOfMealR(m) > 900 || _fibNowR() > _fibCapR + _fibTolR) {
            m.items = origItems;
            m.totals = origTotals;
            continue;
          }
          const t1 = sumDayTotals(outMeals);
          const d1 = _bilatDevR(t1);
          const l1 = _l1ErrR(t1);
          if (d1 < bestDev - 0.02 || (Math.abs(d1 - bestDev) <= 0.02 && l1 < bestL1 - 0.05)) {
            bestDev = d1;
            bestL1 = l1;
            bestScaleMove = { m, nextItems: candItems, factor: mult };
          }
          m.items = origItems;
          m.totals = origTotals;
        }
      }
      if (bestScaleMove) {
        bestScaleMove.m.items = bestScaleMove.nextItems;
        bestScaleMove.m.totals = totalsAfterGramChange(bestScaleMove.m);
        _cumScale.set(bestScaleMove.m, (_cumScale.get(bestScaleMove.m) ?? 1) * bestScaleMove.factor);
        progressed = true;
      }

      // 3b) Если не хватает одного из макросов и нечем добрать на тарелках — добавить чистый разрешённый сайд
      if (!progressed && _bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
        const tNow = sumDayTotals(outMeals);
        const relGap = {
          c: (targets.c || 0) > 0 ? ((targets.c - tNow.c) / targets.c) * 100 : 0,
          p: (targets.p || 0) > 0 ? ((targets.p - tNow.p) / targets.p) * 100 : 0,
          f: (targets.f || 0) > 0 ? ((targets.f - tNow.f) / targets.f) * 100 : 0,
        };
        let addIds: string[] = [];
        let addRole: 'carb_slow' | 'protein' | 'fat' = 'carb_slow';
        let needGApprox = 30;
        let minPart = 25;
        if (relGap.c >= relGap.p && relGap.c >= relGap.f && relGap.c > 2) {
          addIds = _fibCapR <= 30 ? ['cream_of_rice', 'rice_white', 'honey', 'dextrose', 'corn_flakes'] : ['cream_of_rice', 'rice_white', 'corn_flakes', 'buckwheat'];
          addRole = 'carb_slow';
          needGApprox = Math.max(25, Math.min(140, Math.round(((targets.c - tNow.c) / 0.5) / 5) * 5));
          minPart = 25;
        } else if (relGap.p >= relGap.f && relGap.p > 2) {
          addIds = ['chicken_breast', 'turkey_breast', 'cod', 'egg_white', 'cottage_cheese_5', 'tofu', 'tempeh', 'seitan', 'whey_isolate'];
          addRole = 'protein';
          needGApprox = Math.max(50, Math.min(120, Math.round(((targets.p - tNow.p) / 0.22) / 5) * 5));
          minPart = 50;
        } else if (relGap.f > 2) {
          addIds = ['oil_olive', 'oil_sunflower_unrefined', 'avocado', 'walnuts'];
          addRole = 'fat';
          needGApprox = Math.max(5, Math.min(20, Math.round(targets.f - tNow.f)));
          minPart = 5;
        }
        const candFd = addIds
          .map((id) => FOOD_DB.find((f) => f.id === id))
          .find((f): f is FoodItem => !!f && _foodAllowedForArgs(f));
        const flexHosts = (outMeals as any[])
          .filter(
            (m) =>
              !(m as any)._insulinWindow &&
              !['presleep', 'intra'].includes(String((m as any).type || '')) &&
              !(m.items || []).some((x: any) => x.id === candFd?.id),
          )
          .sort((a, b) => _solidOfMealR(a) - _solidOfMealR(b));
        if (candFd && flexHosts.length > 0) {
          const host = flexHosts[0];
          const isPow = isProteinPowderId(candFd.id) || (candFd.protein || 0) >= 60;
          const isOil = (candFd.fat || 0) >= 80 && addRole === 'fat';
          const effMin = isPow ? 20 : isOil ? 5 : minPart;
          const gAdd = Math.max(effMin, needGApprox);
          if (_solidOfMealR(host) + gAdd <= 900 && _fibNowR() + ((candFd.fiber || 0) * gAdd) / 100 <= _fibCapR + _fibTolR) {
            const snapI = [...(host.items || [])];
            const snapT = host.totals;
            const newIt = scaleItem(
              {
                name: candFd.name,
                id: candFd.id,
                amount: 100,
                kcal: Math.round(candFd.kcal || 0),
                p: candFd.protein || 0,
                f: candFd.fat || 0,
                c: candFd.carbs || 0,
                fiber: candFd.fiber || 0,
                role: addRole,
              },
              gAdd,
            );
            host.items = [...snapI, newIt];
            host.totals = totalsAfterGramChange(host);
            const t1 = sumDayTotals(outMeals);
            if (_bilatDevR(t1) < _bilatDevR(curTot) - 0.05) progressed = true;
            else {
              host.items = snapI;
              host.totals = snapT;
            }
          }
        }
      }

      if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
        const pol = polishDayBilateral(outMeals as any[], targets, {
          tolPct: _canonR - 0.05,
          weightKg: args.athleteWeightKg,
          fiberCapG: _fibCapR,
          allowCoreScale: false,
          singleDenseStarch: true,
        });
        if (pol.applied) progressed = true;
      }
      if (!progressed) break;
    }

    // Последняя финальная полировка разрешает гибкую подстройку всех не-фиксированных позиций, если всё ещё > _canonR
    if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
      polishDayBilateral(outMeals as any[], targets, {
        tolPct: _canonR - 0.05,
        weightKg: args.athleteWeightKg,
        fiberCapG: _fibCapR,
        allowCoreScale: true,
        singleDenseStarch: true,
      });
    }
    _cleanDegenerateR();
    _enforceFibCapR();
    if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
      polishDayBilateral(outMeals as any[], targets, {
        tolPct: _canonR - 0.05,
        weightKg: args.athleteWeightKg,
        fiberCapG: _fibCapR,
        allowCoreScale: true,
        singleDenseStarch: true,
      });
    }
    if (_fibNowR() > _fibCapR + _fibTolR) {
      _enforceFibCapR();
      if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
        polishDayBilateral(outMeals as any[], targets, {
          tolPct: _canonR - 0.05,
          weightKg: args.athleteWeightKg,
          fiberCapG: _fibCapR,
          allowCoreScale: false,
          singleDenseStarch: true,
        });
      }
    }
    _relieveDenseStarchR();
    if (_bilatDevR(sumDayTotals(outMeals)) > _canonR + 1e-9) {
      polishDayBilateral(outMeals as any[], targets, {
        tolPct: _canonR - 0.05,
        weightKg: args.athleteWeightKg,
        fiberCapG: _fibCapR,
        allowCoreScale: true,
        singleDenseStarch: true,
      });
    }
    // Макро-нейтральное облегчение переполненных тарелок ПОСЛЕ сходимости (§8.98)
    {
      const _wsFin = Math.max(1, Math.min(1.6, (Number(args.athleteWeightKg) || 80) / 80));
      const _softLimFin = Math.round(650 * _wsFin * 1.19); // ~967g for 100kg (<=970), ~774g for 80kg
      const _preTotFin = sumDayTotals(outMeals as any);
      applyPlateOverflowRelief(outMeals as any[], _preTotFin as any, Number(args.athleteWeightKg) || 80, notes);
      for (const _donor of outMeals as any[]) {
        if (
          (_donor as any)._insulinWindow ||
          ['preworkout', 'postworkout', 'intra', 'presleep'].includes(String((_donor as any).type || ''))
        ) {
          continue;
        }
        const _dSolid = _solidOfMealR(_donor);
        if (_dSolid <= _softLimFin) continue;
        const _coreD = new Set<string>([
          ...(((_donor as any).recipeAppliedData as any)?.ingredientIds || []),
          ...(((_donor as any).recipeAppliedData2 as any)?.ingredientIds || []),
        ]);
        const _candsD = ((_donor.items || []) as any[])
          .filter((x) => (x.role === 'carb_slow' || x.role === 'carb_fast') && !x._fixedGrams && !_coreD.has(x.id) && (Number(x.amount) || 0) >= 80)
          .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
        const _candD = _candsD[0];
        if (!_candD) continue;
        const _needCut = Math.min(Number(_candD.amount) - 40, Math.ceil((_dSolid - _softLimFin) / 5) * 5);
        if (_needCut < 40) continue;
        const _recvsD = (outMeals as any[])
          .filter(
            (r) =>
              r !== _donor &&
              !(r as any)._insulinWindow &&
              !['preworkout', 'postworkout', 'intra', 'presleep'].includes(String((r as any).type || '')) &&
              _solidOfMealR(r) + _needCut <= _softLimFin,
          )
          .sort((a, b) => _solidOfMealR(a) - _solidOfMealR(b));
        const _hostD = _recvsD[0];
        if (!_hostD) continue;
        const _candIdx = (_donor.items as any[]).indexOf(_candD);
        const _origAmt = Number(_candD.amount) || 0;
        const _moved = scaleItem(_candD, _needCut);
        _donor.items[_candIdx] = scaleItem(_candD, _origAmt - _needCut);
        _donor.totals = totalsAfterGramChange(_donor);
        const _sameIdx = (_hostD.items as any[]).findIndex((x) => x.id === _candD.id && x.role === _candD.role && !x._fixedGrams);
        const _prevHostAmt = _sameIdx >= 0 ? Number(_hostD.items[_sameIdx].amount) || 0 : 0;
        if (_sameIdx >= 0) {
          _hostD.items[_sameIdx] = scaleItem(_hostD.items[_sameIdx], _prevHostAmt + _needCut);
        } else {
          _hostD.items = [...(_hostD.items || []), _moved];
        }
        _hostD.totals = totalsAfterGramChange(_hostD);
        notes.push(
          `🍽 «${String(_donor.label || _donor.type)}» облегчён: ${_candD.name} ${Math.round(_origAmt)} → ${Math.round(_origAmt - _needCut)} г ` +
            `(перенос в «${String(_hostD.label || _hostD.type)}»${_prevHostAmt > 0 ? `: ${Math.round(_prevHostAmt)} → ${Math.round(_prevHostAmt + _needCut)} г` : ''}) — ` +
            `тарелка ${Math.round(_dSolid)} → ${Math.round(_dSolid - _needCut)} г, калории дня те же`,
        );
      }
      // §3I-гард после полировки/капа клетчатки на 8000+ ккал: удерживаем VitA ≥70% RDA
      if ((targets?.kcal || 0) >= 8000) {
        const RDA_VITA_P = args.sex === 'female' ? RDA_BASE.VitA.female : RDA_BASE.VitA.male;
        const vitANowP = () =>
          (outMeals as any[]).reduce(
            (s: number, m: any) =>
              s +
              (m.items || []).reduce((ss: number, it: any) => {
                const f = FOOD_DB.find((x: any) => x.id === it.id);
                return ss + (f ? getMicroFromFood(f as any, 'VitA') * ((Number(it.amount) || 0) / 100) : 0);
              }, 0),
            0,
          );
        if (vitANowP() < RDA_VITA_P * 0.7) {
          const carrotFd = ['carrot', 'sweet_potato', 'spinach']
            .map((id) => FOOD_DB.find((x: any) => x.id === id && _foodAllowedForArgs(x)))
            .find((x) => !!x && getMicroFromFood(x as any, 'VitA') > 0);
          if (carrotFd) {
            const existingM = (outMeals as any[]).find((m) => (m.items || []).some((i: any) => i.id === carrotFd.id));
            if (existingM) {
              const ii = (existingM.items as any[]).findIndex((i: any) => i.id === carrotFd.id);
              const it0 = existingM.items[ii];
              const per100 = getMicroFromFood(carrotFd as any, 'VitA');
              const needG = Math.min(80, Math.max(15, Math.ceil(((RDA_VITA_P * 0.72 - vitANowP()) / per100) * 100 / 5) * 5));
              if (_solidOfMealR(existingM) + needG <= 900) {
                const cloneIt = { ...it0 };
                delete cloneIt._fixedGrams;
                const sc = scaleItem(cloneIt, (Number(it0.amount) || 0) + needG);
                (sc as any)._fixedGrams = sc.amount;
                existingM.items[ii] = sc;
                existingM.totals = totalsAfterGramChange(existingM);
              }
            } else {
              const hostM = (outMeals as any[])
                .filter(
                  (m) =>
                    !(m as any)._insulinWindow &&
                    !['presleep', 'preworkout', 'intra', 'postworkout'].includes(String(m.type || '')) &&
                    _solidOfMealR(m) <= 865,
                )
                .sort((a, b) => _solidOfMealR(a) - _solidOfMealR(b))[0];
              if (hostM) {
                const per100 = getMicroFromFood(carrotFd as any, 'VitA');
                const needG = Math.min(
                  Math.max(15, Math.ceil(((RDA_VITA_P * 0.72 - vitANowP()) / per100) * 100 / 5) * 5),
                  Math.max(0, 900 - _solidOfMealR(hostM)),
                  60,
                );
                if (needG >= 10) {
                  const newIt: any = scaleItem(
                    {
                      id: carrotFd.id,
                      name: carrotFd.name,
                      amount: 100,
                      kcal: Math.round(4 * (carrotFd.protein || 0) + 9 * (carrotFd.fat || 0) + 4 * (carrotFd.carbs || 0)),
                      p: carrotFd.protein || 0,
                      f: carrotFd.fat || 0,
                      c: carrotFd.carbs || 0,
                      fiber: carrotFd.fiber || 0,
                      role: 'veg',
                    },
                    needG,
                  );
                  newIt._fixedGrams = newIt.amount;
                  newIt._microGap = true;
                  hostM.items = [...(hostM.items || []), newIt];
                  hostM.totals = totalsAfterGramChange(hostM);
                }
              }
            }
          }
        }
      }
    }
  }

  // Честная двусторонняя 4-осевая девиация по ФИНАЛЬНОЙ тарелке
  const _finTot = sumDayTotals(outMeals);
  const _finDev = _bilatDevR(_finTot);
  const _finDevR = Math.round(_finDev * 10) / 10;
  const _inCanon = _finDev <= _canonPct + 1e-9;
  const _finDevShown = _inCanon ? _finDevR : _finDevR <= _canonPct ? Math.round(_finDev * 100) / 100 : _finDevR;
  {
    const _ci = notes.findIndex((n) => typeof n === 'string' && n.includes('Корректор дневных целей'));
    if (_ci >= 0) {
      const _m = String(notes[_ci]).match(/Корректор дневных целей:\s*([\d.,]+)\s*%/);
      const _pre = _m ? _m[1].replace(',', '.') : '?';
      notes[_ci] = _inCanon
        ? `✓ Корректор дневных целей: ${_pre}% → ${_finDevShown}% (≤${_canonPct}%)`
        : `✓ Корректор дневных целей: ${_pre}% → ${_finDevShown}%`;
    }
  }
  {
    const _fmt = `${Math.round(_finTot.kcal)}/${Math.round(_finTot.p)}/${Math.round(_finTot.f)}/${Math.round(_finTot.c)}`;
    if (_inCanon) {
      notes = [...notes, `✓ День сведён к цели: ${_finDevShown}% (${_fmt})`];
    } else if (_closeDev <= _canonPct) {
      notes = [
        ...notes,
        `⚠ День не сведён к цели: ${_finDevShown}% (${_fmt}) — закрыватель дошёл до ${_closeDev}%, но последующая раскладка увела день обратно`,
      ];
    } else {
      notes = [...notes, `⚠ День не сведён к цели: ${_finDevShown}% (${_fmt}) — остаток сидит в ядрах рецептов`];
    }
  }
  let _effTargets: { effP: number; effDevR: number } | null = null;
  {
    const _goalP = targets?.p || 0;
    const _devP = _goalP > 0 ? (_finTot.p - _goalP) / _goalP : 0;
    if (_devP > Math.max(0.05, _canonPct / 100) && _finTot.p > 0) {
      const _effP = Math.round(_finTot.p);
      const dk = (Math.abs((_finTot.kcal || 0) - (targets.kcal || 0)) / Math.max(1, targets.kcal || 1)) * 100;
      const df = (Math.abs((_finTot.f || 0) - (targets.f || 0)) / Math.max(1, targets.f || 1)) * 100;
      const dc = (Math.abs((_finTot.c || 0) - (targets.c || 0)) / Math.max(1, targets.c || 1)) * 100;
      _effTargets = { effP: _effP, effDevR: Math.round(Math.max(dk, df, dc) * 10) / 10 };
      notes = [
        ...notes,
        `📐 Режим «по рецептам»: белок ${Math.round(_finTot.p)} г при цели ${_goalP} г (+${Math.round(_devP * 100)}%); отклонение ккал/Ж/У: ${_effTargets.effDevR}%`,
      ];
    }
  }
  if (!_inCanon) {
    notes = [
      ...notes,
      `⚠ Режим «по рецептам»: дневное отклонение от целей ${_finDevShown}% (>${_canonPct}%) — попробуйте выбрать другие варианты рецептов.`,
    ];
  }
  // Режим «Мясо и рыба»: доля flesh-белка в главных приёмах — по ФИНАЛЬНОЙ тарелке,
  // а не по промежуточному движку (посадка рецептов меняет состав). Роли включают
  // slow/fast protein, иначе молочка не попадала в знаменатель.
  if (args.proteinSourceMode === 'meat_fish' && (!args.isVegetarian || args.allowFish)) {
    const PROTEIN_ROLES = new Set(['protein', 'slow_protein', 'fast_protein']);
    const fishOnly = !!args.isVegetarian && !!args.allowFish;
    const allowedFlesh = (id: string) => (fishOnly ? isFishId(id) : isFleshProteinId(id));
    const mainProtein = (outMeals as any[])
      .filter((m) => m.type === 'lunch' || m.type === 'dinner')
      .flatMap((m) => (m.items || []).filter((it: any) => PROTEIN_ROLES.has(String(it.role || ''))));
    const pTotal = mainProtein.reduce((s: number, it: any) => s + (it.p || 0), 0);
    const pFlesh = mainProtein
      .filter((it: any) => allowedFlesh(it.id))
      .reduce((s: number, it: any) => s + (it.p || 0), 0);
    if (pTotal > 0) {
      const share = Math.round((pFlesh / pTotal) * 100);
      notes = [
        ...notes,
        share >= 60
          ? `🥩 Режим «Мясо и рыба»: ${share}% белка главных приёмов — из мяса/рыбы (ориентир ≥60% выполнен).`
          : `⚠ Режим «Мясо и рыба»: только ${share}% белка обед/ужин — из мяса/рыбы (ориентир ≥60%). Часть белка пришла из молочки/порошка — проверьте доступность flesh-продуктов и якоря режима.`,
      ];
    }
  }
  return {
    meals: outMeals,
    notes,
    withinTolerance: _inCanon,
    deviationPct: _finDevR,
    appliedCount,
    ...(_effTargets ? { effectiveProteinTargetG: _effTargets.effP, deviationToEffectivePct: _effTargets.effDevR } : {}),
  };
}
