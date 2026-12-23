import React, { useState, useMemo, useEffect } from 'react';
import { FOOD_DB, findFoodById, type FoodItem } from '../../../core/nutrition-database';
import { useDataLink } from '../../../core/data-link';
import { getProfile } from '../../../core/profile-manager';
import {
  scoreAllProducts,
  compareProducts,
  calcMealScore,
  getUsefulnessCatalogFoods,
  CATEGORY_LABELS,
  GOAL_MAP_RU,
} from '../../../engines/product-usefulness.engine';
import type { MealProduct, SavedMeal, MealScore } from '../../../engines/product-usefulness.engine';
import {
  scoreAllProductsV2,
  compareProductsV2,
  calcMealScoreV2,
  calcDIAAS,
  analyzeDailyDiet,
  deriveV2ProfileFromDataLink,
  type UserDietProfile,
  type V2ScoreResult,
  type MealScoreV2,
} from '../../../engines/product-usefulness-v2.engine';
import { PopupBool, PopupNumber, PopupSelect } from '../../components/PopupXxx';
import { ModernHero, ModernPill, modernCardBg } from './nutrition-modern-kit';
import { analyzeNutrientGaps, NUTRIENT_CATEGORIES, findBestCombo, type NutrientGap, type NutrientGapResult } from '../../../engines/nutrient-gap-filler.engine';
import { readDiaryV2, addMealEntryV2 } from './diary-storage-v2';
import { readUserRecipes } from './diary/user-recipes';
import { customRecipeToRecipe, recipeComponents } from './diary/recipe-to-diary';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

type PlannerTab = 'dashboard' | 'settings' | 'catalog' | 'compare' | 'meal' | 'swap' | 'targeting';
type SortKey = 'score' | 'name' | 'protein' | 'kcal';
type CompareNorm = '100g' | '100kcal' | '30p';

const V2_PROFILE_STORAGE_KEY = 'he_usefulness_profile_v2';
const LAB_SETTINGS_FIELDS: { label: string; key: keyof UserDietProfile['labs'] }[] = [
  { label: 'HCT %', key: 'hematocrit' },
  { label: 'HGB г/л', key: 'hemoglobin' },
  { label: 'LDL', key: 'ldl' },
  { label: 'HDL', key: 'hdl' },
  { label: 'ALT', key: 'alt' },
  { label: 'AST', key: 'ast' },
  { label: 'CRP', key: 'crp' },
];
type NormalizedMealScore = {
  compositeScore: number;
  maxPossible: number;
  totalKcal: number;
  totalProtein: number;
  totalFat: number;
  totalCarbs: number;
  totalFiber: number;
  totalWeight: number;
  kcalPerGram: number;
  pfcRatio: { proteinPct: number; fatPct: number; carbsPct: number };
  productScores: { foodId: string; name: string; weight: number; score: number; contribution: number }[];
  weakLink: { foodId: string; name: string; reason: string } | null;
  weakLinks: string[];
  microCoverage: { key: string; name: string; current: number; rda: number; percent: number }[];
  label: string;
  color: string;
  timingNote?: string;
};

const normalizeAmount = (item: any): number => {
  const raw = item?.weightGrams ?? item?.amount ?? item?.qty ?? item?.grams ?? 100;
  const parsed = typeof raw === 'string' ? parseFloat(raw.replace(',', '.')) : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 100;
};

const findFoodByAnyId = (id?: string): FoodItem | undefined => {
  if (!id) return undefined;
  return findFoodById(id) || getUsefulnessCatalogFoods().find((f) => f.id === id);
};

const findFoodByDiaryItem = (item: any) => {
  const directId = item?.id || item?.foodId;
  if (directId) {
    const byId = findFoodByAnyId(directId);
    if (byId) return byId;
  }
  const q = (item?.name || '').toLowerCase().trim();
  if (!q) return null;
  const pool = getUsefulnessCatalogFoods();
  return pool.find(f => f.name.toLowerCase() === q)
    || pool.find(f => f.name.toLowerCase().includes(q) || q.includes(f.name.toLowerCase()))
    || null;
};

const getDiaryProductsForDate = (date: string): MealProduct[] => {
  try {
    const diary = readDiaryV2();
    const sourceItems: any[] = [];
    if (Array.isArray(diary)) {
      sourceItems.push(...diary.filter((d: any) => (d.date || d.createdAt || '').startsWith(date)));
    } else {
      const dayData = diary?.[date]?.meals || {};
      Object.values(dayData).forEach((meal: any) => {
        if (Array.isArray(meal)) sourceItems.push(...meal);
      });
    }
    return sourceItems.flatMap(item => {
      const food = findFoodByDiaryItem(item);
      return food ? [{ foodId: food.id, weightGrams: normalizeAmount(item) }] : [];
    });
  } catch {
    return [];
  }
};

const toV2Timing = (timing: 'any' | 'pre' | 'post') => (
  timing === 'pre' ? 'pre_workout' : timing === 'post' ? 'post_workout' : undefined
);

const normalizeMealScore = (result: MealScore | MealScoreV2, timingNote?: string): NormalizedMealScore => {
  if ('macros' in result) {
    const totalWeight = result.productScores.reduce((s, p) => s + p.weightG, 0);
    const totalKcal = result.macros.kcal || 0;
    const pfcRatio = {
      proteinPct: totalKcal > 0 ? Math.round(result.macros.protein * 4 / totalKcal * 100) : 0,
      fatPct: totalKcal > 0 ? Math.round(result.macros.fat * 9 / totalKcal * 100) : 0,
      carbsPct: totalKcal > 0 ? Math.round(result.macros.carbs * 4 / totalKcal * 100) : 0,
    };
    const weakName = result.weakLinks[0];
    const weakProduct = weakName ? result.productScores.find(p => p.name === weakName) : undefined;
    return {
      compositeScore: result.compositeScore,
      maxPossible: result.maxPossible,
      totalKcal,
      totalProtein: result.macros.protein,
      totalFat: result.macros.fat,
      totalCarbs: result.macros.carbs,
      totalFiber: result.macros.fiber,
      totalWeight,
      kcalPerGram: totalWeight > 0 ? Math.round(totalKcal / totalWeight * 10) / 10 : 0,
      pfcRatio,
      productScores: result.productScores.map(p => ({
        foodId: p.id,
        name: p.name,
        weight: p.weightG,
        score: p.score,
        contribution: totalWeight > 0 ? Math.round(p.weightG / totalWeight * 100) : 0,
      })),
      weakLink: weakProduct ? { foodId: weakProduct.id, name: weakProduct.name, reason: `Скор ${weakProduct.score}/10 ниже среднего по приёму` } : null,
      weakLinks: result.weakLinks,
      microCoverage: [],
      label: result.label,
      color: result.color,
      timingNote,
    };
  }
  return { ...result, weakLinks: result.weakLink ? [result.weakLink.name] : [], timingNote };
};

const PILL = (active: boolean, color = '#00e68a') => ({
  padding: '8px 12px', minHeight: 44, borderRadius: 999, cursor: 'pointer', fontSize: 11, fontWeight: active ? 700 : 500, whiteSpace:'nowrap' as const,
  background: active ? `${color}18` : 'var(--surface-2, #181d26)',
  border: active ? `1px solid ${color}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: active ? color : 'rgba(255,255,255,0.8)', transition: 'all 0.15s', boxShadow: active ? `0 2px 8px ${color}20` : 'none',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
} as React.CSSProperties);

const INPUT = (w = '80px') => ({
  padding: '8px 10px', minHeight: 44, borderRadius: 8, fontSize: 12, background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: '#fff', outline: 'none', width: w, boxSizing: 'border-box' as const,
});

const ScoreBadge: React.FC<{ score: number; max: number; color: string; label: string }> = ({ score, max, color, label }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
    <div style={{ width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: `${color}18`, border: `2px solid ${color}`, fontSize: 12, fontWeight: 800, color }}>
      {score}
    </div>
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, color }}>{label}</div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>из {max}</div>
    </div>
  </div>
);

const ScoreBar: React.FC<{ label: string; value: number; max: number; color: string }> = ({ label, value, max, color }) => {
  const pct = Math.min(100, Math.round(value / max * 100));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', minWidth: 68 }}>{label}</span>
      <div style={{ flex: 1, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.3s' }} />
      </div>
      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', minWidth: 24, textAlign: 'right' }}>{value}</span>
    </div>
  );
};

const MODULE_LABELS: Record<string, { label: string; color: string }> = {
  A: { label: '🅰 Питат. плотность', color: '#22c55e' },
  B: { label: '🅱 Контекст', color: '#3b82f6' },
  C: { label: '🅲 Цена/эффект.', color: '#f59e0b' },
};

export const ProductUsefulnessPlanner: React.FC = () => {
  const linked = useDataLink();
  const fullProfile = useMemo(() => getProfile(), [linked.profile]);
  const sRoot = (fullProfile?.settings || linked.profile?.settings || {}) as any;
  const profileGoal = sRoot?.goals?.primaryGoal || sRoot?.primaryGoal || sRoot?.goal;
  const profileWeight = Number(sRoot?.personal?.weight ?? sRoot?.weight) || 80;
  const profileWorkouts = Number(sRoot?.training?.workoutsPerWeek ?? sRoot?.workoutsPerWeek) || 0;
  const courseEntries = linked.course ?? [];
  const profileAAS = Boolean(sRoot?.pharma?.hasAAS) || (Array.isArray(courseEntries) && courseEntries.some((e: any) => e.type === 'ААС' || e.class === 'aas'));

  const [plannerTab, setPlannerTab] = useState<PlannerTab>(() => { try { return (localStorage.getItem('he_pup_tab') as PlannerTab) || 'catalog'; } catch { return 'catalog'; } });
  useEffect(() => { try { localStorage.setItem('he_pup_tab', plannerTab); } catch {} }, [plannerTab]);
  const [enableA, setEnableA] = useState(true);
  const [enableB, setEnableB] = useState(true);
  const [enableC, setEnableC] = useState(true);

  const [manualGoal, setManualGoal] = useState(profileGoal || '');
  const [manualWeight, setManualWeight] = useState(profileWeight.toString());
  const [manualWorkouts, setManualWorkouts] = useState(profileWorkouts.toString());
  const [manualAAS, setManualAAS] = useState(profileAAS);
  const [manualInsulin, setManualInsulin] = useState(Boolean(sRoot?.pharma?.hasInsulin));
  const [manualPrice, setManualPrice] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareNorm, setCompareNorm] = useState<CompareNorm>('100g');
  const [comparePickerSearch, setComparePickerSearch] = useState('');
  const [compareExpanded, setCompareExpanded] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);

  const [mealProducts, setMealProducts] = useState<MealProduct[]>([]);
  const [mealSearch, setMealSearch] = useState('');
  const [mealResult, setMealResult] = useState<NormalizedMealScore | null>(null);
  const [mealName, setMealName] = useState('');
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>(() => {
    try { return JSON.parse(localStorage.getItem('he_saved_meals') || '[]'); }
    catch { return []; }
  });
  const [mealTab, setMealTab] = useState<'compose' | 'saved'>('compose');
  const [sourcePicker, setSourcePicker] = useState<{ source: string; title: string; items: Array<{ id: string; name: string; label?: string }> } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [swapFrom, setSwapFrom] = useState('');
  const [swapResults, setSwapResults] = useState<{ food: any; score: any; improvement: number }[]>([]);
  const [mealTiming, setMealTiming] = useState<'any' | 'pre' | 'post'>('any');

  // Targeting tab hooks
  const [targetExpanded, setTargetExpanded] = useState<string | null>(null);
  const [targetFilter, setTargetFilter] = useState<'all' | 'deficit' | 'marginal' | 'ok'>('deficit');
  const [targetCatExpanded, setTargetCatExpanded] = useState<string | null>('electrolytes');
  const [showAllMap, setShowAllMap] = useState<Record<string, boolean>>({});
  const [showCombos, setShowCombos] = useState(false);

  const [useV2, setUseV2] = useState(true);
  const [v2Profile, setV2Profile] = useState<UserDietProfile>(() => {
    const derived = deriveV2ProfileFromDataLink(getProfile(), courseEntries);
    try {
      const saved = localStorage.getItem(V2_PROFILE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...derived,
            ...parsed,
            labs: { ...derived.labs, ...(parsed.labs || {}) },
            pharma: { ...derived.pharma, ...(parsed.pharma || {}) },
          };
        }
      }
    } catch {}
    return derived;
  });

  useEffect(() => {
    try {
      localStorage.setItem(V2_PROFILE_STORAGE_KEY, JSON.stringify(v2Profile));
    } catch {}
  }, [v2Profile]);

  // Targeting helpers
  const getCatGaps = (catKey: string, gaps: NutrientGap[]) => {
    const cat = NUTRIENT_CATEGORIES[catKey];
    if (!cat) return [];
    return gaps.filter(g => cat.nutrients.includes(g.nutrient));
  };

  const getCatDeficitCount = (catKey: string, gaps: NutrientGap[]) => {
    return getCatGaps(catKey, gaps).filter(g => g.percentCovered < 50).length;
  };

  const getCatMarginalCount = (catKey: string, gaps: NutrientGap[]) => {
    return getCatGaps(catKey, gaps).filter(g => g.percentCovered >= 50 && g.percentCovered < 80).length;
  };

  const addFillerToMeal = (foodId: string, grams: number) => {
    const existing = mealProducts.find(p => p.foodId === foodId);
    if (existing) {
      setMealProducts(mealProducts.map(p => p.foodId === foodId ? { ...p, weightGrams: p.weightGrams + grams } : p));
    } else {
      setMealProducts([...mealProducts, { foodId, weightGrams: grams }]);
    }
    showToast(`✅ Добавлено в приём`);
  };

  const gapResult: NutrientGapResult = useMemo(() => {
    const gapOpts = { sex: v2Profile.sex };
    if (mealProducts.length === 0) {
      try {
        const today = localIsoDate();
        const diaryProds = getDiaryProductsForDate(today);
        if (diaryProds.length > 0) return analyzeNutrientGaps(diaryProds, gapOpts);
      } catch {}
      return { gaps: [], suggestions: {}, summary: { totalNutrients: 0, deficits: 0, marginal: 0, ok: 0 } };
    }
    return analyzeNutrientGaps(mealProducts, gapOpts);
  }, [mealProducts, v2Profile.sex]);

  const combos = useMemo(() => {
    if (mealProducts.length === 0) return [];
    return findBestCombo(mealProducts, 3);
  }, [mealProducts]);

  const filteredGaps = useMemo(() => {
    if (targetFilter === 'all') return gapResult.gaps;
    if (targetFilter === 'deficit') return gapResult.gaps.filter(g => g.percentCovered < 50);
    if (targetFilter === 'marginal') return gapResult.gaps.filter(g => g.percentCovered >= 50 && g.percentCovered < 80);
    return gapResult.gaps.filter(g => g.percentCovered >= 80);
  }, [gapResult.gaps, targetFilter]);

  const opts = useMemo(() => ({
    goal: manualGoal || profileGoal,
    weightKg: parseInt(manualWeight) || profileWeight,
    workoutsPerWeek: parseInt(manualWorkouts) || profileWorkouts,
    hasAAS: manualAAS,
    hasInsulin: manualInsulin,
    pricePerKg: manualPrice ? parseInt(manualPrice) : undefined,
    enableA, enableB, enableC,
  }), [manualGoal, profileGoal, manualWeight, profileWeight, manualWorkouts, profileWorkouts, manualAAS, manualInsulin, manualPrice, enableA, enableB, enableC]);

  // Нефильтрованный скоринг для Дашборда, Сравнения и Замен
  const allScored = useMemo(() => scoreAllProducts(opts), [opts]);
  const scored = useMemo(() => {
    if (category === 'all') return allScored;
    return allScored.filter(s => s.food.category === category);
  }, [allScored, category]);

  const allV2Scored = useMemo(() => {
    if (!useV2) return new Map<string, V2ScoreResult>();
    const results = scoreAllProductsV2(v2Profile);
    return new Map(results.map(r => [r.food.id, r.score]));
  }, [useV2, v2Profile]);

  const fillFromProfile = () => {
    const derived = deriveV2ProfileFromDataLink(getProfile(), courseEntries);
    setManualGoal(profileGoal || '');
    setManualWeight(profileWeight.toString());
    setManualWorkouts(profileWorkouts.toString());
    setManualAAS(profileAAS);
    setManualInsulin(derived.pharma.INSULIN_USE);
    setManualPrice('');
    setV2Profile(derived);
    showToast('✅ Подтянуто из профиля, анализов и курса');
  };

  const showToast = (msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(null), 2200); };

  const addProductToDiary = (food: FoodItem, grams = 100) => {
    try {
      const h = new Date().getHours();
      const mealSlot = h < 11 ? 'Завтрак' : h < 16 ? 'Обед' : h < 20 ? 'Ужин' : 'Перекус';
      addMealEntryV2(localIsoDate(), mealSlot, {
        name: food.name,
        kcal: Math.round((food.kcal || 0) * grams / 100),
        p: Math.round(((food.protein || 0) * grams / 100) * 10) / 10,
        f: Math.round(((food.fat || 0) * grams / 100) * 10) / 10,
        c: Math.round(((food.carbs || 0) * grams / 100) * 10) / 10,
        qty: grams,
        category: food.category,
        foodId: food.id,
      });
      try { window.dispatchEvent(new Event('he-diary-updated')); } catch {}
      showToast(`📓 ${food.name} (${grams}г) добавлен в «${mealSlot}»`);
    } catch {
      showToast('⚠️ Не удалось добавить в дневник');
    }
  };

  const runSwapForFood = (foodName: string) => {
    const searchQ = foodName.toLowerCase().trim();
    if (!searchQ) { setSwapResults([]); return; }
    const found = allScored.filter(({ food }) => food.name.toLowerCase().includes(searchQ));
    if (found.length === 0) { setSwapResults([]); return; }
    const target = found[0];
    const effScore = (item: { food: FoodItem; score: any }) => useV2 ? (allV2Scored.get(item.food.id)?.total ?? 0) : item.score.total;
    const targetScore = effScore(target);
    const sameCat = allScored.filter(({ food }) => food.category === target.food.category && food.id !== target.food.id);
    const withImprovement = sameCat
      .filter(item => effScore(item) > targetScore)
      .sort((a, b) => effScore(b) - effScore(a))
      .slice(0, 8)
      .map(item => {
        const vs = useV2 ? allV2Scored.get(item.food.id) : null;
        return {
          food: item.food,
          score: vs ?? item.score,
          improvement: targetScore > 0 ? Math.round((effScore(item) - targetScore) / targetScore * 100) : 0,
        };
      });
    setSwapResults(withImprovement);
    if (withImprovement.length === 0) showToast('Нет продуктов с более высоким скором в этой категории');
  };

  const filtered = useMemo(() => {
    if (!search) return scored;
    const q = search.toLowerCase();
    return scored.filter(s => (s.food.name || '').toLowerCase().includes(q) || (s.food.id || '').toLowerCase().includes(q));
  }, [scored, search]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    switch (sortKey) {
      case 'score':
        if (useV2) {
          arr.sort((a, b) => (allV2Scored.get(b.food.id)?.total ?? 0) - (allV2Scored.get(a.food.id)?.total ?? 0));
        } else {
          arr.sort((a, b) => b.score.total - a.score.total);
        }
        break;
      case 'name': arr.sort((a, b) => a.food.name.localeCompare(b.food.name)); break;
      case 'protein': arr.sort((a, b) => (b.food.protein || 0) - (a.food.protein || 0)); break;
      case 'kcal': arr.sort((a, b) => (a.food.kcal || 0) - (b.food.kcal || 0)); break;
    }
    return arr;
  }, [filtered, sortKey, useV2, allV2Scored]);

  const displayed = useMemo(() => showAll ? sorted : sorted.slice(0, 50), [sorted, showAll]);

  // Реальный 7-дневный тренд качества дневника (0-100)
  const diaryTrend = useMemo(() => {
    if (plannerTab !== 'dashboard') return [];
    const today = localIsoDate();
    const out: { date: string; avg: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const ds = shiftIsoDate(today, -i);
      const prods = getDiaryProductsForDate(ds);
      if (prods.length === 0) continue;
      const avg100 = useV2
        ? Math.round(calcMealScoreV2(prods, v2Profile).compositeScore * 10)
        : calcMealScore(prods, opts).compositeScore;
      out.push({ date: ds.slice(5), avg: avg100 });
    }
    return out;
  }, [plannerTab, useV2, v2Profile, opts]);

  const compareData = useMemo(() => {
    if (compareIds.length === 0) return [];
    return useV2 ? compareProductsV2(compareIds, v2Profile) : compareProducts(compareIds, opts);
  }, [compareIds, opts, useV2, v2Profile]);

  const comparePickerMatches = useMemo(() => {
    const q = comparePickerSearch.trim().toLowerCase();
    if (!q) return [];
    return getUsefulnessCatalogFoods()
      .filter(f => !compareIds.includes(f.id) && ((f.name || '').toLowerCase().includes(q) || (f.id || '').toLowerCase().includes(q)))
      .slice(0, 8);
  }, [comparePickerSearch, compareIds]);

  const toggleCompare = (id: string) => {
    if (compareIds.includes(id)) {
      setCompareIds(compareIds.filter(x => x !== id));
    } else {
      if (compareIds.length >= 3) setCompareIds([...compareIds.slice(1), id]);
      else setCompareIds([...compareIds, id]);
    }
  };

  const openSourcePicker = (source: string) => {
    try {
      if (source === 'plan') {
        const quick = JSON.parse(localStorage.getItem('he_quick_plan_items') || '[]');
        const legacy = JSON.parse(localStorage.getItem('he_daily_plan') || '[]');
        const list = quick.length > 0 ? quick : legacy;
        if (list.length === 0) { showToast('Список пуст — добавь продукты кнопкой «В список полезности»'); return; }
        const items = list.map((i: any) => ({ foodId: i.id || i.foodId, weightGrams: normalizeAmount(i) }));
        setMealProducts(prev => [...prev, ...items]);
        showToast(`✅ Добавлено ${items.length} продуктов из списка полезности`);
        return;
      }
      if (source === 'recipe') {
        const recipes = readUserRecipes();
        if (recipes.length === 0) { showToast('Нет рецептов'); return; }
        setSourcePicker({ source: 'recipe', title: '📝 Выберите рецепт', items: recipes.map((r: any) => ({ id: r.id, name: r.name, label: `${r.kcal || 0} ккал · Б${r.protein || 0} Ж${r.fat || 0} У${r.carbs || 0}` })) });
        return;
      }
      if (source === 'saved') {
        if (savedMeals.length === 0) { showToast('Нет сохранённых приёмов'); return; }
        setSourcePicker({ source: 'saved', title: '💾 Выберите приём', items: savedMeals.map(m => ({ id: m.id, name: m.name, label: `${m.products.length} продуктов` })) });
        return;
      }
      if (source === 'diary') {
        const today = localIsoDate();
        const entries = getDiaryProductsForDate(today);
        if (entries.length === 0) { showToast('Нет записей в дневнике за сегодня'); return; }
        setMealProducts(prev => [...prev, ...entries]);
        showToast(`✅ Добавлено ${entries.length} продуктов из дневника`);
        return;
      }
    } catch (e) { console.warn('openSourcePicker error:', e); showToast('Ошибка загрузки'); }
  };

  const handlePickerSelect = (id: string) => {
    if (!sourcePicker) return;
    try {
      if (sourcePicker.source === 'saved') {
        const meal = savedMeals.find(m => m.id === id);
        if (meal) { setMealProducts(prev => [...prev, ...meal.products]); showToast(`✅ Загружен «${meal.name}»`); }
      }
      if (sourcePicker.source === 'recipe') {
        const allRecipes = readUserRecipes();
        const recipe = allRecipes.find((r: any) => r.id === id);
        if (recipe) {
          const mapped: MealProduct[] = recipeComponents(customRecipeToRecipe(recipe))
            .filter(component => component.foodId)
            .map(component => ({ foodId: component.foodId as string, weightGrams: component.qty }));
          if (mapped.length > 0) { setMealProducts(prev => [...prev, ...mapped]); showToast(`✅ Добавлено ${mapped.length} продуктов из «${recipe.name}»`); }
          else showToast('Не удалось сопоставить ингредиенты с базой');
        }
      }
    } catch { showToast('Ошибка'); }
    setSourcePicker(null);
  };

  const activeModules = [
    ...(enableA ? [MODULE_LABELS.A] : []),
    ...(enableB ? [MODULE_LABELS.B] : []),
    ...(enableC ? [MODULE_LABELS.C] : []),
  ];

  const modulesDesc = [
    ...(enableA ? ['🅰 Питательная плотность (белок, микро, клетчатка, категория)'] : []),
    ...(enableB ? ['🅱 Контекст (цель, время, фарма-синергия)'] : []),
    ...(enableC ? ['🅲 Цена/эффективность (стоимость белка)'] : []),
  ];

  const heroAvgScore = allScored.length > 0
    ? Math.round(allScored.reduce((s, x) => s + (useV2 ? (allV2Scored.get(x.food.id)?.total ?? 5) * 10 : x.score.total), 0) / allScored.length)
    : 0;

  return (
    <div className="nut-usefulness" style={{ display:'flex', flexDirection:'column', gap:10 }}>
      <ModernHero icon="🧮" title="Полезность продуктов" subtitle="Оценка базы продуктов, магазинов РФ, кафе и ваших продуктов — нутриенты, контекст, цена. Сравнение, замены и сборка приёма." count={allScored.length} stats={[
        { k:'Продуктов', v: allScored.length, sub:'в каталоге', col:'#00e68a', bg:'rgba(0,230,138,0.08)' },
        { k:'Ср. скор', v: heroAvgScore, sub:'из 100', col:'#60a5fa', bg:'rgba(96,165,250,0.08)' },
        { k:'Категорий', v: Object.keys(CATEGORY_LABELS).length, sub:'групп', col:'#a78bfa', bg:'rgba(167,139,250,0.08)' },
      ]} />
      <div style={{ display: 'flex', gap: 6, marginBottom: 2, flexWrap:'wrap' as const }}>
        <button onClick={() => setPlannerTab('dashboard')} style={PILL(plannerTab === 'dashboard', '#00e68a')}>📊 Дашборд</button>
        <button onClick={() => setPlannerTab('settings')} style={PILL(plannerTab === 'settings', '#f59e0b')}>⚙️ Профиль</button>
        <button onClick={() => setPlannerTab('catalog')} style={PILL(plannerTab === 'catalog', '#3b82f6')}>📦 Каталог {filtered.length > 0 && `(${filtered.length})`}</button>
        <button onClick={() => setPlannerTab('compare')} style={PILL(plannerTab === 'compare', '#8b5cf6')}>⚖️ Сравнение {compareIds.length > 0 && `(${compareIds.length})`}</button>
        <button onClick={() => setPlannerTab('meal')} style={PILL(plannerTab === 'meal', '#f97316')}>🍽️ Приём</button>
        <button onClick={() => setPlannerTab('swap')} style={PILL(plannerTab === 'swap', '#ec4899')}>🔄 Замена</button>
        <button onClick={() => setPlannerTab('targeting')} style={PILL(plannerTab === 'targeting', '#06b6d4')}>🎯 Таргетинг</button>
      </div>

      {toastMsg && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(0,230,138,0.12)', border: '1px solid rgba(0,230,138,0.3)', fontSize: 12, fontWeight: 600, color: '#00e68a', textAlign: 'center' }}>
          {toastMsg}
        </div>
      )}

      {plannerTab === 'dashboard' && (() => {
        const scoredItems = useV2 ? allScored.map(({ food }) => {
          const v = allV2Scored.get(food.id);
          return { food, score: { total: Math.round((v?.total ?? 5) * 10), label: v?.label ?? '—', color: v?.color ?? '#888' } as any };
        }) : allScored;
        const dashSorted = [...scoredItems].sort((a, b) => b.score.total - a.score.total);
        const top5 = dashSorted.slice(0, 5);
        const worst5 = dashSorted.slice(-5).reverse();
        const catAvg: Record<string, { total: number; count: number }> = {};
        scoredItems.forEach(({ food, score }) => {
          const cat = CATEGORY_LABELS[food.category] || food.category;
          if (!catAvg[cat]) catAvg[cat] = { total: 0, count: 0 };
          catAvg[cat].total += score.total; catAvg[cat].count++;
        });
        const avgByCat = Object.entries(catAvg).map(([cat, d]) => ({ cat, avg: Math.round(d.total / d.count), count: d.count }));
        avgByCat.sort((a, b) => b.avg - a.avg);
        const phaseRecs: Record<string, { title: string; tips: string[] }> = {
          mass: { title: '🏋️ Набор массы', tips: ['Высокий белок (≥20г/100г)','Высокая калорийная плотность','Быстрые углеводы вокруг тренировки','Красное мясо, яйца, рис, картофель','Молочные продукты для доп. калорий'] },
          cut: { title: '🔥 Сушка', tips: ['Низкая калорийная плотность','Высокий белок (≥25г/100г)','Много клетчатки (≥3г/100г)','Овощи, куриная грудка, рыба','Минимум насыщенных жиров'] },
          strength: { title: '💪 Сила', tips: ['Белок 2.0-2.5 г/кг','Углеводы для энергии','Креатин-богатые продукты','Калий для нервно-мышечной','Достаточно калорий для восстановления'] },
          maintenance: { title: '⚖️ Поддержка', tips: ['Сбалансированные макросы','Разнообразие продуктов','Контроль порций','Минимум переработанного','Омега-3 ежедневно'] },
        };
        const goal = manualGoal || profileGoal || 'maintenance';
        const rec = phaseRecs[goal] || phaseRecs.maintenance;
        const avgScore = scoredItems.length > 0 ? Math.round(scoredItems.reduce((s, x) => s + x.score.total, 0) / scoredItems.length) : 0;

        return <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <div style={{ borderRadius:12, padding:14, background:'rgba(0,230,138,0.05)', border:'1px solid rgba(0,230,138,0.1)', textAlign:'center' }}>
            <div style={{ fontSize:28, fontWeight:800, color:'#00e68a' }}>{avgScore}</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.9)' }}>средний скор по {scoredItems.length} продуктам</div>
            <div style={{ marginTop:8, display:'flex', justifyContent:'center', gap:12 }}>
              <div style={{ textAlign:'center' }}><div style={{ fontSize:18, fontWeight:800, color:'#22c55e' }}>{top5.length}</div><div style={{ fontSize:10, color:'rgba(255,255,255,0.65)' }}>топ-5</div></div>
              <div style={{ textAlign:'center' }}><div style={{ fontSize:18, fontWeight:800, color:'#ef4444' }}>{worst5.length}</div><div style={{ fontSize:10, color:'rgba(255,255,255,0.65)' }}>худшие-5</div></div>
              <div style={{ textAlign:'center' }}><div style={{ fontSize:18, fontWeight:800, color:'#8b5cf6' }}>{Object.keys(catAvg).length}</div><div style={{ fontSize:10, color:'rgba(255,255,255,0.65)' }}>категорий</div></div>
            </div>
            {diaryTrend.length >= 2 && (
              <div style={{ marginTop:10, padding:'8px 10px', borderRadius:8, background:'rgba(0,0,0,0.14)' }}>
                <div style={{ fontSize:10, color:'rgba(255,255,255,0.8)', marginBottom:4 }}>📈 Тренд дневника за {diaryTrend.length} дн. (0–100)</div>
                <div style={{ display:'flex', gap:4, alignItems:'flex-end', justifyContent:'center', height:38 }}>
                  {diaryTrend.map((h, i) => {
                    const maxH = Math.max(...diaryTrend.map(x => x.avg), 1);
                    const hPct = Math.round(h.avg / maxH * 100);
                    const barCol = h.avg >= 70 ? '#22c55e' : h.avg >= 50 ? '#f59e0b' : '#ef4444';
                    return <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center' }}>
                      <div style={{ width:'80%', height:Math.max(4,Math.round(hPct/100*24)), borderRadius:3, background:barCol }} />
                      <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)', marginTop:2 }}>{h.avg}</div>
                    </div>;
                  })}
                </div>
                <div style={{ fontSize:10, color:'rgba(255,255,255,0.65)', marginTop:2 }}>
                  {diaryTrend[0]?.date} — {diaryTrend[diaryTrend.length-1]?.date}
                  <span style={{marginLeft:6,fontWeight:700,color:diaryTrend[diaryTrend.length-1].avg>=diaryTrend[0].avg?'#22c55e':'#ef4444'}}>
                    {diaryTrend[diaryTrend.length-1].avg>=diaryTrend[0].avg?'↑':'↓'} {Math.abs(diaryTrend[diaryTrend.length-1].avg-diaryTrend[0].avg)} п.
                  </span>
                </div>
              </div>
            )}
          </div>

          <div style={{ borderRadius:12, padding:12, background:'rgba(34,197,94,0.05)', border:'1px solid rgba(34,197,94,0.1)' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#22c55e', marginBottom:8 }}>🏆 Топ-5 продуктов (из 100)</div>
            {top5.map(({ food, score }) => (
              <div key={food.id} style={{ display:'flex',alignItems:'center',gap:8,padding:'6px 8px',borderRadius:8,marginBottom:4,background:'rgba(34,197,94,0.04)',border:'1px solid rgba(34,197,94,0.08)' }}>
                <div style={{ width:32,height:32,borderRadius:8,display:'flex',alignItems:'center',justifyContent:'center',background:'#22c55e20',fontSize:13,fontWeight:800,color:'#22c55e',flexShrink:0 }}>{score.total}</div>
                <div style={{ flex:1,minWidth:0 }}>
                  <div style={{ fontSize:11,fontWeight:600,color:'#fff',whiteSpace:'normal',overflowWrap:'anywhere',lineHeight:1.25 }}>{food.name}</div>
                  <div style={{ fontSize:10,color:'rgba(255,255,255,0.8)' }}>{food.kcal}ккал · Б{food.protein} Ж{food.fat} У{food.carbs}</div>
                </div>
                <span style={{ fontSize:10,color:'#22c55e',fontWeight:700 }}>{score.label}</span>
              </div>
            ))}
          </div>

          <div style={{ borderRadius:12, padding:12, background:'rgba(239,68,68,0.05)', border:'1px solid rgba(239,68,68,0.1)' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#ef4444', marginBottom:8 }}>⚠️ Требуют улучшения</div>
            {worst5.map(({ food, score }) => (
              <div key={food.id} style={{ display:'flex',alignItems:'center',gap:8,padding:'6px 8px',borderRadius:8,marginBottom:4,background:'rgba(239,68,68,0.04)',border:'1px solid rgba(239,68,68,0.08)' }}>
                <div style={{ width:32,height:32,borderRadius:8,display:'flex',alignItems:'center',justifyContent:'center',background:'#ef444420',fontSize:13,fontWeight:800,color:'#ef4444',flexShrink:0 }}>{score.total}</div>
                <div style={{ flex:1,minWidth:0 }}>
                  <div style={{ fontSize:11,fontWeight:600,color:'#fff',whiteSpace:'normal',overflowWrap:'anywhere',lineHeight:1.25 }}>{food.name}</div>
                  <div style={{ fontSize:10,color:'rgba(255,255,255,0.8)' }}>{food.kcal}ккал · Б{food.protein} Ж{food.fat} У{food.carbs}</div>
                </div>
                <span style={{ fontSize:10,color:'#ef4444',fontWeight:700 }}>{score.label}</span>
              </div>
            ))}
          </div>

          <div style={{ borderRadius:12, padding:12, background:'rgba(139,92,246,0.05)', border:'1px solid rgba(139,92,246,0.1)' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#8b5cf6', marginBottom:8 }}>📊 Средний скор по категориям</div>
            {avgByCat.map(({ cat, avg, count }) => (
              <div key={cat} style={{ display:'flex',alignItems:'center',gap:6,marginBottom:5 }}>
                <span style={{ fontSize:10,color:'rgba(255,255,255,0.85)',minWidth:96 }}>{cat}</span>
                <div style={{ flex:1,height:6,borderRadius:3,background:'rgba(255,255,255,0.06)',overflow:'hidden' }}>
                  <div style={{ width:`${Math.min(100,avg)}%`,height:'100%',borderRadius:3,background:avg>=70?'#22c55e':avg>=50?'#f59e0b':'#ef4444',transition:'width 0.3s' }}/>
                </div>
                <span style={{ fontSize:10,fontWeight:700,color:avg>=70?'#22c55e':avg>=50?'#f59e0b':'#ef4444',minWidth:26,textAlign:'right' }}>{avg}</span>
                <span style={{ fontSize:10,color:'rgba(255,255,255,0.55)',minWidth:28 }}>({count})</span>
              </div>
            ))}
          </div>

          <div style={{ borderRadius:12, padding:12, background:'rgba(245,158,11,0.05)', border:'1px solid rgba(245,158,11,0.1)' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#f59e0b', marginBottom:6 }}>{rec.title}</div>
            {rec.tips.map((tip, i) => (
              <div key={i} style={{ fontSize:10, color:'rgba(255,255,255,0.85)', padding:'4px 0', borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                • {tip}
              </div>
            ))}
            <div style={{ marginTop:6, fontSize:10, color:'rgba(255,255,255,0.65)', lineHeight:1.45 }}>
              💡 Используйте фильтры в каталоге и сортировку по скору, чтобы найти лучшие продукты под вашу цель.
              Включите модули A (нутриенты), B (контекст) и C (цена) для полной оценки.
            </div>
          </div>
        </div>;
      })()}

      {plannerTab === 'settings' && (
        <div style={{ borderRadius: 12, padding: 12, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b', marginBottom: 8 }}>⚙️ Параметры расчёта</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <PopupSelect label="🎯 Цель" value={manualGoal} options={[{id:'',label:`Авто (${profileGoal?GOAL_MAP_RU[profileGoal]||profileGoal:'не указана'})`},...Object.entries(GOAL_MAP_RU).map(([k,v])=>({id:k,label:v}))]} onChange={setManualGoal} />
            <PopupNumber label="⚖️ Вес (кг)" value={parseInt(manualWeight)||0} min={40} max={200} suffix="кг" onChange={v=>setManualWeight(String(v))} />
            <PopupNumber label="🏋️ Тренировок/нед" value={parseInt(manualWorkouts)||0} min={0} max={14} suffix="раз" onChange={v=>setManualWorkouts(String(v))} />
            <PopupNumber label="💰 Цена за кг (₽)" value={manualPrice?parseInt(manualPrice):0} min={0} max={5000} step={50} suffix="₽" onChange={v=>setManualPrice(v?String(v):'')} />
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.9)', marginBottom: 6, lineHeight: 1.4 }}>
            🧬 <b>ААС</b> — штраф −4.5 продуктам с атерогенными жирами.&nbsp;
            💉 <b>Инсулин</b> — штраф продуктам с высоким ГИ/ИИ.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6, marginBottom: 8 }}>
            <PopupBool label={manualAAS?'💉 ААС активен':'💉 ААС выключен'} value={manualAAS} onChange={setManualAAS} />
            <PopupBool label={manualInsulin?'💉 Инсулин активен':'💉 Инсулин выключен'} value={manualInsulin} onChange={setManualInsulin} />
            <button onClick={fillFromProfile} style={{ padding:'8px 12px', minHeight: 44, borderRadius:10, cursor:'pointer', background:'rgba(0,230,138,0.1)', border:'1px solid rgba(0,230,138,0.25)', color:'#00e68a', fontWeight:700, fontSize:11 }}>📋 Авто</button>
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 8, lineHeight: 1.45, padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
            ℹ️ Цель/вес/тренировки/ААС/инсулин задают классический режим оценки. При включённом «🧬 v2 Скоринг» используется профиль фазы, фармакологии и анализов ниже («📋 Авто» подтягивает оба режима из UnifiedSettings).
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: 8, marginTop: 4 }}>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginBottom: 6 }}>Модули классической оценки:</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4, marginBottom: 6 }}>
              <PopupBool label={`${enableA?'✓':'○'} ${MODULE_LABELS.A.label}`} value={enableA} onChange={v=>{setEnableA(v);setShowAll(false)}} />
              <PopupBool label={`${enableB?'✓':'○'} ${MODULE_LABELS.B.label}`} value={enableB} onChange={v=>{setEnableB(v);setShowAll(false)}} />
              <PopupBool label={`${enableC?'✓':'○'} ${MODULE_LABELS.C.label}`} value={enableC} onChange={v=>{setEnableC(v);setShowAll(false)}} />
            </div>
            {modulesDesc.length > 0 && (
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', lineHeight: 1.4 }}>
                Активны: {modulesDesc.join(' · ')}
              </div>
            )}
          </div>
          <div style={{ borderTop: '1px solid rgba(0,230,138,0.1)', paddingTop: 8, marginTop: 8 }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, marginBottom:6 }}>
              <PopupBool label={useV2?'🧬 v2 Скоринг ✅ Включён':'🧬 v2 Скоринг ○ Выключен'} value={useV2} onChange={setUseV2} />
              {useV2 && (
                <PopupSelect label="📋 Фаза" value={v2Profile.phase} options={[
                  {id:'LEAN_MASS',label:'💪 Набор'},{id:'EXTREME_CUT',label:'🔥 Сушка'},{id:'PEAK_WEEK',label:'⚡ Пик'},{id:'POST_CYCLE',label:'🔄 ПКТ'},{id:'MOST',label:'🌉 Мост'},{id:'HEALTH',label:'💚 Здоровье'}
                ]} onChange={v=>setV2Profile(prev=>({...prev,phase:v as any}))} />
              )}
            </div>
            {useV2 && (
              <div style={{ display:'flex', gap:6, marginBottom:8 }}>
                {(['male', 'female'] as const).map(sx => (
                  <button type="button" key={sx} onClick={() => setV2Profile(prev => ({ ...prev, sex: sx }))} style={PILL(v2Profile.sex === sx, '#06b6d4')}>
                    {sx === 'male' ? '♂ Мужчина (RDA M)' : '♀ Женщина (RDA Ж)'}
                  </button>
                ))}
              </div>
            )}
            {useV2 && (
              <div style={{ marginTop:6 }}>
                <div style={{ fontSize:10, color:'rgba(255,255,255,0.85)', marginBottom:4, fontWeight:600 }}>💊 Фармакология (v2)</div>
                <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                  {[
                    { id:'AAS_ORAL', label:'Орал.ААС', color:'#ef4444' },
                    { id:'AAS_INJECTABLE', label:'Инъекц.ААС', color:'#ef4444' },
                    { id:'HGH', label:'HGH', color:'#8b5cf6' },
                    { id:'DIURETICS', label:'Диуретики', color:'#f59e0b' },
                    { id:'STIMULATORS', label:'Стимуляторы', color:'#f97316' },
                    { id:'INSULIN_USE', label:'Инсулин', color:'#8b5cf6' },
                    { id:'LIVER_SUPPORT', label:'Гепато', color:'#22c55e' },
                    { id:'GUT_SUPPORT', label:'ЖКТ', color:'#22c55e' },
                  ].map(p => (
                    <button key={p.id} onClick={() => setV2Profile(prev => ({ ...prev, pharma: { ...prev.pharma, [p.id]: !prev.pharma[p.id as keyof typeof prev.pharma] } }))} style={{
                      padding:'8px 10px', minHeight: 44, borderRadius:8, fontSize:10, fontWeight:600, cursor:'pointer',
                      background: v2Profile.pharma[p.id as keyof typeof v2Profile.pharma] ? `${p.color}18` : 'var(--surface-2, #181d26)',
                      border: v2Profile.pharma[p.id as keyof typeof v2Profile.pharma] ? `1px solid ${p.color}50` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: v2Profile.pharma[p.id as keyof typeof v2Profile.pharma] ? p.color : 'rgba(255,255,255,0.8)',
                    }}>{p.label}</button>
                  ))}
                </div>
              </div>
            )}
            {useV2 && (
              <div style={{ marginTop:8 }}>
                <div style={{ fontSize:10, color:'rgba(255,255,255,0.85)', marginBottom:4, fontWeight:600 }}>🩸 Анализы (v2)</div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(110px, 1fr))', gap:6 }}>
                  {LAB_SETTINGS_FIELDS.map(fld => (
                    <label key={fld.key} style={{ display:'flex', flexDirection:'column', gap:3 }}>
                      <span style={{ fontSize:10, color:'rgba(255,255,255,0.75)' }}>{fld.label}</span>
                      <input
                        type="number"
                        value={v2Profile.labs[fld.key] ?? ''}
                        onChange={e => setV2Profile(prev => ({
                          ...prev,
                          labs: { ...prev.labs, [fld.key]: e.target.value ? parseFloat(e.target.value) : undefined },
                        }))}
                        placeholder="—"
                        style={INPUT('100%')}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          {useV2 && (
            <div style={{ borderTop:'1px solid rgba(255,255,255,0.04)', paddingTop:8, marginTop:8 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#8b5cf6', marginBottom:6 }}>🧬 Как считается скор (v2)</div>
              <div style={{ display:'flex',flexDirection:'column',gap:4 }}>
                {[
                  { label:'🥩 Белок/калории', desc:'Белок (г) × 4 / ккал. Идеал >0.35. Базовый фактор качества.', max:'40%' },
                  { label:'🧬 Аминокислоты', desc:'Лейцин (мг/100г) + EAA баланс. Критично для mTOR.', max:'15%' },
                  { label:'🌾 Клетчатка', desc:'г/100г. Сытость, микробиом, гликемический контроль.', max:'10%' },
                  { label:'📊 ГИ/ИИ', desc:'Гликемический и инсулиновый индекс. Ниже = лучше (кроме pre-workout).', max:'10%' },
                  { label:'🧈 Жиры', desc:'Насыщенные vs омега-3. Штраф при ААС/курсе.', max:'10%' },
                  { label:'⚡ Микронутриенты', desc:'Плотность витаминов и минералов на 100 ккал.', max:'15%' },
                ].map((f,i) => (
                  <div key={i} style={{ display:'flex',alignItems:'center',gap:6,padding:'5px 8px',borderRadius:6,background:'rgba(255,255,255,0.02)' }}>
                    <span style={{ fontSize:10,color:'rgba(255,255,255,0.85)',minWidth:96 }}>{f.label}</span>
                    <span style={{ fontSize:10,color:'rgba(255,255,255,0.65)',flex:1 }}>{f.desc}</span>
                    <span style={{ fontSize:10,fontWeight:700,color:'#8b5cf6' }}>{f.max}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop:6,fontSize:10,color:'rgba(255,255,255,0.65)',lineHeight:1.45 }}>
                Базовый BB Score (1–10) + модификаторы фазы, фармакологии, анализов и тайминга (шкала v2: 1–10, в Дашборде нормирована к 0–100).
              </div>
            </div>
          )}
        </div>
      )}

      {plannerTab === 'catalog' && (
        <>
          <div style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Поиск продуктов..." style={{
                width: '100%', padding: '10px 48px 10px 12px', minHeight: 44, borderRadius: 10, fontSize: 13, background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: '#fff', outline: 'none', boxSizing: 'border-box',
              }} />
              {search && (
                <button type="button" onClick={() => setSearch('')} aria-label="Очистить поиск" style={{
                  position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)',
                  minWidth: 44, minHeight: 44, background: 'transparent', border: 'none',
                  color: 'rgba(255,255,255,0.9)', cursor: 'pointer', fontSize: 14, fontWeight: 700,
                }}>✕</button>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <button key={key} onClick={() => { setCategory(key); setShowAll(false); }} style={PILL(category === key, '#3b82f6')}>{label}</button>
            ))}
          </div>
          {category !== 'all' && (
            <div style={{ fontSize:10, fontWeight:700, color:'#3b82f6', background:'rgba(59,130,246,0.12)', padding:'6px 10px', borderRadius:6, marginBottom:6, border:'1px solid rgba(59,130,246,0.3)' }}>
              🔍 Фильтр: {CATEGORY_LABELS[category]} — {filtered.length} из {allScored.length}
            </div>
          )}
          <div style={{ display: 'flex', gap: 4, marginBottom: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {(['score', 'name', 'protein', 'kcal'] as SortKey[]).map(k => (
              <button key={k} onClick={() => setSortKey(k)} style={PILL(sortKey === k, '#f59e0b')}>
                {k === 'score' ? '⭐ По скору' : k === 'name' ? '📝 По имени' : k === 'protein' ? '🥩 По белку' : '🔥 По калориям'}
              </button>
            ))}
          </div>
          {activeModules.length > 0 && (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
              {activeModules.map(m => (
                <span key={m.label} style={{ fontSize: 10, padding: '3px 7px', borderRadius: 6, background: `${m.color}12`, color: m.color, border: `1px solid ${m.color}25` }}>
                  {m.label}
                </span>
              ))}
              {(manualGoal || manualAAS || manualInsulin) && (
                <span style={{ fontSize: 10, padding: '3px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.9)' }}>
                  {manualGoal ? `${GOAL_MAP_RU[manualGoal] || manualGoal}` : ''}
                  {manualAAS ? ' · ААС' : ''}
                  {manualInsulin ? ' · Инсулин' : ''}
                </span>
              )}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {displayed.map(({ food, score }) => {
              const exp = expandedId === food.id;
              const isCompared = compareIds.includes(food.id);
              const vs = useV2 ? allV2Scored.get(food.id) : null;
              const dsTotal = vs ? vs.total : score.total;
              const dsColor = vs ? vs.color : score.color;
              return (
                <div key={food.id} style={{
                  borderRadius: 12, padding: 10, background: exp ? `${dsColor}08` : 'rgba(255,255,255,0.02)',
                  border: exp ? `1px solid ${dsColor}30` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  transition: 'all 0.15s',
                }}>
                  <div onClick={() => setExpandedId(exp ? null : food.id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, cursor: 'pointer', minHeight: 44 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                      {vs ? (
                        <div style={{
                          width: 42, height: 42, borderRadius: 10, display: 'flex', flexDirection: 'column',
                          alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                          background: `${dsColor}18`, border: `1px solid ${dsColor}30`,
                        }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: dsColor, lineHeight: 1 }}>{dsTotal.toFixed(1)}</span>
                          <span style={{ fontSize: 10, color: dsColor + 'cc', lineHeight: 1.1 }}>v2</span>
                        </div>
                      ) : (
                        <ScoreBadge score={score.total} max={score.maxPossible} color={score.color} label={score.label} />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#fff', whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.25 }}>{food.name}</div>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', marginTop: 2 }}>
                          {CATEGORY_LABELS[food.category] || food.category}
                          {food.tier && <span style={{ marginLeft: 4 }}>· {food.tier === 'max' ? '🔸' : food.tier === 'mid' ? '🔹' : '⚪'} {food.tier}</span>}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#22c55e' }}>{food.protein}г б</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>{food.kcal} ккал</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                    <button type="button" onClick={() => addProductToDiary(food, 100)} style={{
                      padding: '6px 10px', minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                      background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.3)', color: '#60a5fa',
                    }}>📓 В дневник</button>
                    <button type="button" onClick={() => { setSwapFrom(food.name); runSwapForFood(food.name); setPlannerTab('swap'); }} style={{
                      padding: '6px 10px', minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                      background: 'rgba(236,72,153,0.1)', border: '1px solid rgba(236,72,153,0.25)', color: '#f472b6',
                    }}>🔄 Заменить</button>
                    <button type="button" onClick={() => toggleCompare(food.id)} style={{
                      padding: '6px 10px', minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700, marginLeft: 'auto',
                      background: isCompared ? 'rgba(0,230,138,0.18)' : 'rgba(0,230,138,0.08)',
                      border: isCompared ? '1px solid #00e68a' : '1px solid rgba(0,230,138,0.2)',
                      color: isCompared ? '#00e68a' : 'rgba(0,230,138,0.9)',
                    }}>{isCompared ? '✓ В сравнении' : '⚖ Сравнить'}</button>
                  </div>
                  {exp && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${dsColor}20` }}>
                      {vs ? (
  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 6 }}>
      <div style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(0,230,138,0.05)', border: '1px solid rgba(0,230,138,0.1)' }}>
        <span style={{ color: '#a78bfa' }}>BB Score</span>
        <span style={{ float: 'right', fontWeight: 700, color: '#00e68a' }}>{vs.bbScore.toFixed(1)}</span>
      </div>
      <div style={{ padding: '4px 8px', borderRadius: 6, background: vs.phaseMod !== 0 ? 'rgba(249,115,22,0.05)' : 'rgba(255,255,255,0.03)', border: `1px solid ${vs.phaseMod < 0 ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)'}` }}>
        <span style={{ color: '#a78bfa' }}>Фаза</span>
        <span style={{ float: 'right', fontWeight: 700, color: vs.phaseMod < 0 ? '#ef4444' : '#22c55e' }}>{vs.phaseMod > 0 ? '+' : ''}{vs.phaseMod.toFixed(1)}</span>
      </div>
      <div style={{ padding: '4px 8px', borderRadius: 6, background: vs.pharmaMod !== 0 ? 'rgba(239,68,68,0.05)' : 'rgba(255,255,255,0.03)', border: `1px solid ${vs.pharmaMod < 0 ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)'}` }}>
        <span style={{ color: '#a78bfa' }}>Фарма</span>
        <span style={{ float: 'right', fontWeight: 700, color: vs.pharmaMod < 0 ? '#ef4444' : '#22c55e' }}>{vs.pharmaMod > 0 ? '+' : ''}{vs.pharmaMod.toFixed(1)}</span>
      </div>
      <div style={{ padding: '4px 8px', borderRadius: 6, background: vs.labMod !== 0 ? 'rgba(239,68,68,0.05)' : 'rgba(255,255,255,0.03)', border: `1px solid ${vs.labMod < 0 ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)'}` }}>
        <span style={{ color: '#a78bfa' }}>Анализы</span>
        <span style={{ float: 'right', fontWeight: 700, color: vs.labMod < 0 ? '#ef4444' : '#22c55e' }}>{vs.labMod > 0 ? '+' : ''}{vs.labMod.toFixed(1)}</span>
      </div>
      {vs.timingMod !== 0 && (
        <div style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(249,115,22,0.05)', border: '1px solid rgba(249,115,22,0.12)' }}>
          <span style={{ color: '#a78bfa' }}>Тайминг</span>
          <span style={{ float: 'right', fontWeight: 700, color: vs.timingMod < 0 ? '#ef4444' : '#22c55e' }}>{vs.timingMod > 0 ? '+' : ''}{vs.timingMod.toFixed(1)}</span>
        </div>
      )}
    </div>
    {vs.factors.length > 0 ? (
      <div>
        <div style={{ fontSize: 10, fontWeight: 600, color: '#00e68a', marginBottom: 4 }}>🧬 Почему такой рейтинг:</div>
        {vs.factors.map((f, i) => (
          <div key={i} style={{ padding: '4px 8px', marginBottom: 2, borderRadius: 6, background: f.impact > 0 ? 'rgba(0,230,138,0.05)' : 'rgba(239,68,68,0.05)', border: `1px solid ${f.impact > 0 ? 'rgba(0,230,138,0.1)' : 'rgba(239,68,68,0.1)'}`, fontSize: 10, color: f.impact > 0 ? '#22c55e' : '#ef4444', lineHeight: 1.4 }}>
            {f.icon} {f.text} <b>({f.impact > 0 ? '+' : ''}{f.impact.toFixed(1)})</b>
          </div>
        ))}
      </div>
    ) : (
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>Нет дополнительных факторов</div>
    )}
    {(() => {
      const diaas = calcDIAAS(food);
      return diaas.diaas > 0 ? (
        <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:10, marginTop:4, padding:'4px 8px', borderRadius:6, background: diaas.diaas >= 1 ? 'rgba(0,230,138,0.05)' : diaas.diaas >= 0.75 ? 'rgba(245,158,11,0.05)' : 'rgba(239,68,68,0.05)', border:`1px solid ${diaas.diaas >= 1 ? 'rgba(0,230,138,0.15)' : diaas.diaas >= 0.75 ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)'}` }}>
          <span style={{ color: '#a78bfa', fontWeight:600 }}>💪 DIAAS</span>
          <span style={{ fontWeight:700, color: diaas.diaas >= 1 ? '#22c55e' : diaas.diaas >= 0.75 ? '#f59e0b' : '#ef4444' }}>{diaas.diaas.toFixed(2)}</span>
          <span style={{ color:'rgba(255,255,255,0.8)' }}>• лимит: {diaas.limitingAA}</span>
        </div>
      ) : null;
    })()}
    {enableC && score.costEfficiency && score.costEfficiency.leucineCostRub > 0 && (
      <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:10, marginTop:4, padding:'4px 8px', borderRadius:6, background:'rgba(34,197,94,0.05)', border:'1px solid rgba(34,197,94,0.12)' }}>
        <span style={{ color:'#22c55e', fontWeight:600 }}>🧬 Leu-стоимость</span>
        <span style={{ fontWeight:700, color:'#22c55e' }}>{score.costEfficiency.leucineCostRub} ₽/г</span>
        <span style={{ color:'rgba(255,255,255,0.8)' }}>· {score.costEfficiency.proteinCostRub}₽/10г белка</span>
      </div>
    )}
    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 4 }}>Настройте фазу и фармакологию в ⚙️ Профиль</div>
  </div>
) : (
<><div style={{ fontSize: 10, color: score.color, fontWeight: 600, marginBottom: 4 }}>📊 Разбивка скора</div>
  {enableA && <>
  <ScoreBar label="Белок" value={score.breakdown.proteinDensity} max={30} color="#3b82f6" />
  <ScoreBar label="Микро" value={score.breakdown.microDensity} max={30} color="#22c55e" />
  <ScoreBar label="Клетчатка" value={score.breakdown.fiberQuality} max={20} color="#f97316" />
  <ScoreBar label="Аминокислоты" value={score.breakdown.aminoScore} max={25} color="#ec4899" />
  <ScoreBar label="Категория" value={score.breakdown.tierScore} max={20} color="#f59e0b" /></>}
  {enableB && <div style={{ marginTop: 4, fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
    {score.contextBonus.goalMatch > 0 && <span style={{ color: '#22c55e' }}>✓ Цель совпадает </span>}
    {score.contextBonus.timingMatch > 0 && <span style={{ color: '#60a5fa' }}>✓ Время подходит </span>}
    {score.contextBonus.pharmaMatch > 0 && <span style={{ color: '#8b5cf6' }}>✓ Фарма-синергия </span>}
    {score.contextBonus.pharmaMatch < 0 && <span style={{ color: '#ef4444' }}>⚠️ Фарма-конфликт </span>}
    {(score.contextBonus.goalMatch === 0 && score.contextBonus.timingMatch === 0 && score.contextBonus.pharmaMatch === 0) && (<span style={{ color: 'rgba(255,255,255,0.4)' }}>—</span>)}
  </div>}
  {enableC && score.costEfficiency && (
    <div style={{ marginTop: 4, fontSize: 10, color: 'rgba(255,255,255,0.75)', display: 'flex', gap: 8 }}>
      <span>💰 {score.costEfficiency.proteinCostRub} ₽/10г белка</span><span>🧬 {score.costEfficiency.leucineCostRub} ₽/г лейцина</span>
      <span>💳 <span style={{ color: score.costEfficiency.efficiencyScore >= 50 ? '#22c55e' : '#f59e0b' }}>{score.costEfficiency.efficiencyScore}/100</span></span>
    </div>
  )}
  </>)
}
                      {food.bestFor && food.bestFor.length > 0 && (
                        <div style={{ marginTop: 4, fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>
                          🎯 Для: {food.bestFor.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {sorted.length === 0 && (
              <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
                {search ? 'Ничего не найдено' : 'Нет продуктов в этой категории'}
              </div>
            )}
            {sorted.length > 50 && !showAll && (
              <button onClick={() => setShowAll(true)} style={{
                padding: '10px 14px', minHeight: 44, borderRadius: 10, fontSize: 11, fontWeight: 700, border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.04)', color: '#60a5fa', cursor: 'pointer',
              }}>
                📄 Показать все ({sorted.length})
              </button>
            )}
          </div>
        </>
      )}

      {plannerTab === 'compare' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Встроенный поиск-добавление без нативного select */}
          <div style={{ ...modernCardBg, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa', marginBottom: 6 }}>⚖️ Добавить продукт в сравнение (до 3)</div>
            <input
              value={comparePickerSearch}
              onChange={e => setComparePickerSearch(e.target.value)}
              placeholder="🔍 Поиск продукта для сравнения..."
              style={{
                width: '100%', minHeight: 44, padding: '10px 12px', borderRadius: 10, fontSize: 12,
                background: 'var(--surface-2, #181d26)', border: '1px solid rgba(139,92,246,0.25)', color: '#fff', outline: 'none', boxSizing: 'border-box',
              }}
            />
            {comparePickerMatches.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {comparePickerMatches.map(f => (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => { toggleCompare(f.id); setComparePickerSearch(''); }}
                    style={{
                      padding: '8px 10px', minHeight: 44, borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 600,
                      background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.3)', color: '#e9d5ff',
                    }}
                  >
                    ＋ {f.name} ({f.kcal} ккал)
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)' }}>Нормировка:</span>
              {([
                { id: '100g' as const, label: 'на 100 г' },
                { id: '100kcal' as const, label: 'на 100 ккал' },
                { id: '30p' as const, label: 'на 30 г белка' },
              ]).map(m => (
                <button type="button" key={m.id} onClick={() => setCompareNorm(m.id)} style={PILL(compareNorm === m.id, '#a78bfa')}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {compareIds.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
              Найдите продукты выше или нажмите «⚖ Сравнить» в каталоге (до 3 позиций)
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa' }}>Выбрано ({compareIds.length}/3):</span>
                {compareIds.map(id => {
                  const f = findFoodByAnyId(id);
                  return (
                    <button
                      type="button"
                      key={id}
                      onClick={() => toggleCompare(id)}
                      style={{
                        padding: '6px 10px', minHeight: 44, borderRadius: 10, fontSize: 11, cursor: 'pointer',
                        background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.3)', color: '#e9d5ff',
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                      }}
                    >
                      <span>{f?.name || id}</span>
                      <span style={{ fontWeight: 800, color: '#ef4444' }}>✕</span>
                    </button>
                  );
                })}
                <button onClick={() => setCompareIds([])} style={{ padding: '6px 12px', minHeight: 44, borderRadius: 10, fontSize: 11, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', fontWeight: 600 }}>Очистить</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, Math.min(compareData.length, 3))}, 1fr)`, gap: 6 }}>
                {compareData.map(({ food, score }: any) => {
                  const f = findFoodByAnyId(food.id) || food;
                  const scale =
                    compareNorm === '100kcal'
                      ? (f.kcal > 0 ? 100 / f.kcal : 0)
                      : compareNorm === '30p'
                        ? (f.protein > 0 ? 30 / f.protein : 0)
                        : 1;
                  const sf = (v: number) => Math.round(v * scale * 10) / 10;
                  const isDetOpen = !!compareExpanded[food.id];
                  const diaas = calcDIAAS(f);
                  const leu = f.amino_acid_profile_100g?.leucine_mg;
                  const ile = f.amino_acid_profile_100g?.isoleucine_mg;
                  const val = f.amino_acid_profile_100g?.valine_mg;
                  const na = f.electrolytes_100g?.sodium_mg;
                  const kk = f.electrolytes_100g?.potassium_mg;
                  const mg = f.electrolytes_100g?.magnesium_mg;
                  const fodmap = f.gastro_tags?.fodmap_group;
                  const enz = f.gastro_tags?.enzyme_demand_score;
                  const emptySpd = f.gastro_tags?.gastric_emptying_speed;
                  return (
                  <div key={food.id} style={{ borderRadius: 12, padding: 10, background: 'rgba(255,255,255,0.02)', border: `1px solid ${score.color}25` }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 6, textAlign: 'center' }}>{food.name}</div>
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                      <ScoreBadge score={score.total} max={score.maxPossible || 10} color={score.color} label={score.label} />
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', marginBottom: 6, textAlign: 'center' }}>
                      {sf(food.kcal || 0)} ккал · {sf(food.protein || 0)}г б · {sf(food.fat || 0)}г ж · {sf(food.carbs || 0)}г у
                    </div>
                    {score.breakdown && enableA && <>
                      <ScoreBar label="Белок" value={score.breakdown.proteinDensity} max={30} color="#3b82f6" />
                      <ScoreBar label="Микро" value={score.breakdown.microDensity} max={30} color="#22c55e" />
                      <ScoreBar label="Клетчатка" value={score.breakdown.fiberQuality} max={20} color="#f97316" />
                      <ScoreBar label="АК" value={score.breakdown.aminoScore} max={25} color="#ec4899" />
                      <ScoreBar label="Категория" value={score.breakdown.tierScore} max={20} color="#f59e0b" />
                    </>}
                    {score.factors && useV2 && (
                      <div style={{ marginTop: 4 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, fontSize: 10, marginBottom: 4 }}>
                          <div style={{ color: '#22c55e' }}>🟢 База {score.bbScore?.toFixed(1)||'—'}</div>
                          <div style={{ color: '#a78bfa' }}>🟣 Фаза {score.phaseMod?.toFixed(1)||'—'}</div>
                          {score.pharmaMod !== undefined && <div style={{ color: score.pharmaMod >= 0 ? '#22c55e' : '#ef4444' }}>{score.pharmaMod >= 0 ? '🟢' : '🔴'} Фарма {score.pharmaMod.toFixed(1)}</div>}
                          {score.labMod !== undefined && <div style={{ color: score.labMod >= 0 ? '#22c55e' : '#ef4444' }}>{score.labMod >= 0 ? '🟢' : '🔴'} Лабы {score.labMod.toFixed(1)}</div>}
                          {score.timingMod !== undefined && <div style={{ color: score.timingMod >= 0 ? '#22c55e' : '#ef4444' }}>{score.timingMod >= 0 ? '🟢' : '🔴'} Тайминг {score.timingMod.toFixed(1)}</div>}
                        </div>
                        {score.factors.length > 0 && (
                          <div style={{ maxHeight: 84, overflowY: 'auto', fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                            {score.factors.map((fc: any, i: number) => (
                              <div key={i} style={{ color: fc.impact > 0 ? '#22c55e' : '#ef4444', marginBottom: 2 }}>{fc.icon} {fc.text}</div>
                            ))}
                          </div>
                        )}
                        {diaas.diaas > 0 && (
                          <div style={{ marginTop: 4, fontSize: 10, color: diaas.diaas >= 1 ? '#22c55e' : diaas.diaas >= 0.75 ? '#f59e0b' : '#ef4444' }}>
                            💪 DIAAS {diaas.diaas.toFixed(2)} · {diaas.limitingAA}
                          </div>
                        )}
                      </div>
                    )}
                    {enableC && score.costEfficiency && (
                      <div style={{ marginTop: 4, fontSize: 10, color: 'rgba(255,255,255,0.9)', textAlign: 'center' }}>
                        💰 {score.costEfficiency.proteinCostRub} ₽/10г б · 💳 {score.costEfficiency.efficiencyScore}/100
                      </div>
                    )}
                    <div style={{ marginTop: 6, borderTop: `1px solid ${score.color}15`, paddingTop: 4 }}>
                      <button
                        type="button"
                        onClick={() => setCompareExpanded(prev => ({ ...prev, [food.id]: !prev[food.id] }))}
                        style={{ width: '100%', minHeight: 44, fontSize: 10, fontWeight: 700, color: '#a78bfa', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                      >
                        📊 Полный профиль {isDetOpen ? '▴' : '▾'}
                      </button>
                      {isDetOpen && (
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, marginBottom: 4, padding: '4px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.03)' }}>
                            <div>🔥 Ккал: <b>{sf(f.kcal || 0)}</b></div>
                            <div>🥩 Белок: <b>{sf(f.protein || 0)}г</b></div>
                            <div>🧈 Жиры: <b>{sf(f.fat || 0)}г</b></div>
                            <div>🍚 Углеводы: <b>{sf(f.carbs || 0)}г</b></div>
                            <div>🌾 Клетчатка: <b>{sf(f.fiber || 0)}г</b></div>
                          </div>
                          {(leu || ile || val) && (
                            <div style={{ marginBottom: 4, padding: '4px 6px', borderRadius: 6, background: 'rgba(0,230,138,0.04)' }}>
                              🧬 АК (мг): Лейцин <b>{leu ? Math.round(leu * scale) : '—'}</b> · Илей <b>{ile ? Math.round(ile * scale) : '—'}</b> · Валин <b>{val ? Math.round(val * scale) : '—'}</b>
                            </div>
                          )}
                          {(na || kk || mg) && (
                            <div style={{ marginBottom: 4, padding: '4px 6px', borderRadius: 6, background: 'rgba(59,130,246,0.04)' }}>
                              ⚡ Электролиты (мг): Na <b>{na ? Math.round(na * scale) : '—'}</b> · K <b>{kk ? Math.round(kk * scale) : '—'}</b> · Mg <b>{mg ? Math.round(mg * scale) : '—'}</b>
                            </div>
                          )}
                          {fodmap && (
                            <div style={{ marginBottom: 4, padding: '4px 6px', borderRadius: 6, background: 'rgba(245,158,11,0.04)' }}>
                              🏷️ FODMAP: <b style={{ color: fodmap === 'LOW' ? '#22c55e' : '#ef4444' }}>{fodmap}</b>
                              {enz ? <span> · Ферм.: <b>{enz}/10</b></span> : null}
                              {emptySpd ? <span> · Опорожн.: <b>{emptySpd}</b></span> : null}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );})}
              </div>
              {compareData.length >= 2 && (() => {
                const catKeys = ['kcal','protein','fat','carbs','fiber','leucine_mg','isoleucine_mg','valine_mg','sodium_mg','potassium_mg','magnesium_mg'] as const;
                const catLabels: Record<string,string> = {kcal:'🔥 Ккал', protein:'🥩 Белок', fat:'🧈 Жиры', carbs:'🍚 Углев.', fiber:'🌾 Клетч.', leucine_mg:'🧬 Лейцин', isoleucine_mg:'🧬 Илей', valine_mg:'🧬 Валин', sodium_mg:'⚡ Na', potassium_mg:'⚡ K', magnesium_mg:'⚡ Mg'};
                const getVal = (ff: any, key: string): number | null => {
                  if (!ff) return null;
                  const scale =
                    compareNorm === '100kcal'
                      ? (ff.kcal > 0 ? 100 / ff.kcal : 0)
                      : compareNorm === '30p'
                        ? (ff.protein > 0 ? 30 / ff.protein : 0)
                        : 1;
                  let rawVal: number | null = null;
                  if (['kcal','protein','fat','carbs','fiber'].includes(key)) rawVal = ff[key] ?? null;
                  else if (['leucine_mg','isoleucine_mg','valine_mg'].includes(key)) rawVal = ff.amino_acid_profile_100g?.[key] ?? null;
                  else if (['sodium_mg','potassium_mg','magnesium_mg'].includes(key)) rawVal = ff.electrolytes_100g?.[key] ?? null;
                  return rawVal !== null && typeof rawVal === 'number' ? rawVal * scale : null;
                };
                const rows = catKeys.map(key => {
                  const vals = compareData.map((c:any) => { const ff = findFoodByAnyId(c.food.id); return { id: c.food.id, v: getVal(ff, key) }; });
                  const numeric = vals.filter(v => v.v !== null && typeof v.v === 'number');
                  if (numeric.length < 2) return null;
                  const best = key === 'kcal' ? Math.min(...numeric.map(v=>v.v as number)) : Math.max(...numeric.map(v=>v.v as number));
                  return { label: catLabels[key] || key, vals: vals.map(v => ({ id: v.id, v: v.v, win: v.v !== null && typeof v.v === 'number' && v.v === best })) };
                }).filter(Boolean);
                return (
                  <div style={{ marginTop:6, borderRadius:12, padding:10, background:'rgba(139,92,246,0.04)', border:'1px solid rgba(139,92,246,0.12)' }}>
                    <div style={{ fontSize:11, fontWeight:700, color:'#a78bfa', marginBottom:6 }}>
                      🏆 Сравнение метрик ({compareNorm === '100g' ? 'на 100 г' : compareNorm === '100kcal' ? 'на 100 ккал' : 'на 30 г белка'})
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:`82px repeat(${compareData.length}, 1fr)`, gap:3, fontSize:10 }}>
                      <div style={{ fontWeight:600, color:'rgba(255,255,255,0.6)', padding:'3px 4px' }}>Метрика</div>
                      {compareData.map((c:any) => <div key={c.food.id} style={{ fontWeight:600, color:'#fff', textAlign:'center', padding:'3px 4px', overflowWrap:'anywhere', whiteSpace:'normal', lineHeight:1.2, fontSize:10 }}>{c.food.name}</div>)}
                      {(rows as any[]).map((row:any, ri:number) => (
                        <React.Fragment key={ri}>
                          <div style={{ padding:'3px 4px', color:'rgba(255,255,255,0.75)' }}>{row.label}</div>
                          {row.vals.map((v:any) => (
                            <div key={v.id} style={{ textAlign:'center', padding:'3px 4px', borderRadius:4, background:v.win ? 'rgba(0,230,138,0.1)' : 'transparent' }}>
                              {v.v !== null && v.v !== undefined ? <span style={{ color: v.win ? '#00e68a' : 'rgba(255,255,255,0.75)', fontWeight: v.win ? 700 : 400 }}>{typeof v.v === 'number' ? v.v.toFixed(1) : v.v}</span> : <span style={{ color:'rgba(255,255,255,0.3)' }}>—</span>}
                              {v.win && <span style={{ marginLeft:2 }}>✅</span>}
                            </div>
                          ))}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {plannerTab === 'meal' && (
        <div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button onClick={() => setMealTab('compose')} style={PILL(mealTab === 'compose', '#f97316')}>🍽️ Состав приёма</button>
            <button onClick={() => setMealTab('saved')} style={PILL(mealTab === 'saved', '#a855f7')}>💾 Сохранённые ({savedMeals.length})</button>
          </div>

          {mealTab === 'compose' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                {[
                  { key: 'plan', icon: '📋', label: 'Из плана' },
                  { key: 'recipe', icon: '📝', label: 'Из рецептов' },
                  { key: 'saved', icon: '💾', label: 'Из сохранённых' },
                  { key: 'diary', icon: '📓', label: 'Из дневника' },
                ].map(btn => (
                  <button key={btn.key} onClick={() => openSourcePicker(btn.key)} style={{
                    padding: '10px', minHeight: 44, borderRadius: 12, cursor: 'pointer', fontSize: 11, fontWeight: 600,
                    background: 'rgba(0,230,138,0.1)', border: '1px solid rgba(0,230,138,0.2)', color: '#fff',
                  }}>
                    {btn.icon} {btn.label}
                  </button>
                ))}
              </div>
              {sourcePicker && (
                <div style={{ marginBottom: 8, borderRadius: 10, padding: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>{sourcePicker.title}</span>
                    <button type="button" onClick={() => setSourcePicker(null)} aria-label="Закрыть список" style={{ minWidth: 44, minHeight: 44, background: 'transparent', border: 'none', cursor: 'pointer', color: '#fff', fontSize: 14, fontWeight: 700 }}>✕</button>
                  </div>
                  <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                    {sourcePicker.items.map(item => (
                      <button type="button" key={item.id} onClick={() => handlePickerSelect(item.id)} style={{
                        width: '100%', textAlign: 'left', minHeight: 44, padding: '8px 10px', borderRadius: 8, cursor: 'pointer', marginBottom: 4,
                        background: 'rgba(0,230,138,0.05)', border: '1px solid rgba(0,230,138,0.12)',
                      }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>{item.name}</div>
                        {item.label && <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>{item.label}</div>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {([
                  { key: 'any', label: '🕐 Любое время' },
                  { key: 'pre', label: '🔥 Пред-тренировка' },
                  { key: 'post', label: '🍗 Пост-тренировка' },
                ] as const).map(t => (
                  <button key={t.key} onClick={() => setMealTiming(t.key)} style={{
                    flex:1, minHeight: 44, padding:'8px 6px', borderRadius:10, cursor:'pointer', fontSize:10, fontWeight:600,
                    background: mealTiming===t.key?'rgba(249,115,22,0.14)':'rgba(255,255,255,0.03)',
                    border: mealTiming===t.key?'1px solid rgba(249,115,22,0.35)':'1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: mealTiming===t.key?'#f97316':'rgba(255,255,255,0.8)',
                  }}>{t.label}</button>
                ))}
              </div>
              <div style={{ position: 'relative', marginBottom: 8 }}>
                <input value={mealSearch} onChange={e => setMealSearch(e.target.value)} placeholder="🔍 Добавить продукт к приёму..." style={{
                  width: '100%', minHeight: 44, padding: '10px 12px', borderRadius: 10, fontSize: 12, background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: '#fff', outline: 'none', boxSizing: 'border-box',
                }} />
              </div>
              {mealSearch && (
                <div style={{ maxHeight: 180, overflowY: 'auto', marginBottom: 8, borderRadius: 8, border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                  {getUsefulnessCatalogFoods().filter(f => (f.name || '').toLowerCase().includes(mealSearch.toLowerCase()) || (f.id || '').toLowerCase().includes(mealSearch.toLowerCase())).slice(0, 8).map(food => (
                    <button type="button" key={food.id} onClick={() => {
                      const existing = mealProducts.find(p => p.foodId === food.id);
                      if (existing) {
                        setMealProducts(mealProducts.map(p => p.foodId === food.id ? { ...p, weightGrams: p.weightGrams + 100 } : p));
                      } else {
                        setMealProducts([...mealProducts, { foodId: food.id, weightGrams: 100 }]);
                      }
                      setMealSearch('');
                    }} style={{
                      width: '100%', minHeight: 44, padding: '8px 10px', cursor: 'pointer', fontSize: 11, color: '#fff',
                      background: 'transparent', border: 'none', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', textAlign: 'left',
                    }}>
                      <span>{food.name}</span>
                      <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10 }}>{food.kcal} ккал · {food.protein}г б</span>
                    </button>
                  ))}
                </div>
              )}
              {mealProducts.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>Продукты в приёме:</div>
                  {mealProducts.map((mp, idx) => {
                    const food = findFoodByAnyId(mp.foodId);
                    return (
                      <div key={mp.foodId} style={{
                        display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', borderRadius: 8,
                        background: 'rgba(255,255,255,0.02)', marginBottom: 4, fontSize: 10,
                      }}>
                        <span style={{ flex: 1, color: '#fff' }}>{food?.name || mp.foodId}</span>
                        <input type="number" value={mp.weightGrams} onChange={e => {
                          const w = parseInt(e.target.value) || 0;
                          const updated = [...mealProducts];
                          updated[idx] = { ...mp, weightGrams: w };
                          setMealProducts(updated);
                        }} style={{
                          width: 60, minHeight: 44, padding: '6px 6px', borderRadius: 6, fontSize: 11, background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: '#fff', outline: 'none', textAlign: 'center',
                        }} />
                        <span style={{ color: 'rgba(255,255,255,0.8)' }}>г</span>
                        <span style={{ color: '#22c55e', minWidth: 34, textAlign: 'right', fontWeight: 700 }}>
                          {food ? Math.round((food.protein || 0) * mp.weightGrams / 100) : 0}г
                        </span>
                        <button type="button" onClick={() => setMealProducts(mealProducts.filter((_, i) => i !== idx))} aria-label="Удалить продукт" style={{
                          minWidth: 44, minHeight: 44, background: 'transparent', border: 'none', cursor: 'pointer', color: '#ef4444', fontWeight: 700, fontSize: 13,
                        }}>✕</button>
                      </div>
                    );
                  })}
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px',
                    marginTop: 4, borderRadius: 8, background: 'rgba(255,255,255,0.04)', fontSize: 10, color: 'rgba(255,255,255,0.9)', fontWeight: 600,
                  }}>
                    <span>∑ {mealProducts.reduce((s, mp) => {
                      const f = findFoodByAnyId(mp.foodId);
                      return s + ((f?.kcal || 0) * mp.weightGrams / 100);
                    }, 0).toFixed(0)} ккал</span>
                    <span>🥩 {mealProducts.reduce((s, mp) => {
                      const f = findFoodByAnyId(mp.foodId);
                      return s + ((f?.protein || 0) * mp.weightGrams / 100);
                    }, 0).toFixed(1)}г</span>
                    <span>🧈 {mealProducts.reduce((s, mp) => {
                      const f = findFoodByAnyId(mp.foodId);
                      return s + ((f?.fat || 0) * mp.weightGrams / 100);
                    }, 0).toFixed(1)}г</span>
                    <span>🍚 {mealProducts.reduce((s, mp) => {
                      const f = findFoodByAnyId(mp.foodId);
                      return s + ((f?.carbs || 0) * mp.weightGrams / 100);
                    }, 0).toFixed(1)}г</span>
                    <span>⚖️ {mealProducts.reduce((s, mp) => s + mp.weightGrams, 0).toFixed(0)}г</span>
                  </div>
                </div>
              )}
              {mealProducts.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  <button onClick={() => {
                    const result = useV2 ? calcMealScoreV2(mealProducts, v2Profile, toV2Timing(mealTiming)) : calcMealScore(mealProducts, opts);
                    let timingNote: string | undefined;
                    if (!useV2 && result && mealTiming !== 'any') {
                      const timingMod = mealTiming === 'pre' ? 1.05 : 1.08;
                      (result as any).compositeScore = Math.min(100, Math.round((result as any).compositeScore * timingMod));
                      (result as any).label = (result as any).compositeScore >= 85 ? '💎 Элитный' : (result as any).compositeScore >= 70 ? '⭐ Отличный' : (result as any).compositeScore >= 50 ? '👍 Хороший' : (result as any).compositeScore >= 30 ? '⚡ Базовый' : '⚠️ Слабый';
                      timingNote = mealTiming === 'pre' ? '🔥 Pre-workout: +5% за быстрые углеводы, кофеин' : '🍗 Post-workout: +8% за белок и восстановление';
                    } else if (useV2 && mealTiming !== 'any') {
                      timingNote = mealTiming === 'pre' ? '🔥 Pre-workout: учтён тайминг перед тренировкой' : '🍗 Post-workout: учтено окно восстановления';
                    }
                    setMealResult(normalizeMealScore(result, timingNote));
                  }} style={{
                    padding: '10px 14px', minHeight: 44, borderRadius: 10, fontSize: 11, border: 'none',
                    background: 'var(--warning, #ffa502)', color: '#fff', cursor: 'pointer', fontWeight: 700,
                  }}>
                    🧮 Рассчитать полезность
                  </button>
                  <button onClick={() => { setMealProducts([]); setMealResult(null); }} style={{
                    padding: '10px 14px', minHeight: 44, borderRadius: 10, fontSize: 11, border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontWeight: 600,
                  }}>Очистить</button>
                  {mealResult && (
                    <button onClick={() => {
                      const name = mealName.trim() || `Приём от ${new Date().toLocaleDateString('ru-RU')}`;
                      const meal: SavedMeal = {
                        id: Date.now().toString(36),
                        name,
                        products: mealProducts,
                        createdAt: new Date().toISOString(),
                      };
                      const updated = [...savedMeals, meal];
                      setSavedMeals(updated);
                      localStorage.setItem('he_saved_meals', JSON.stringify(updated));
                      setMealName('');
                      showToast(`💾 Приём «${name}» сохранён`);
                    }} style={{
                      padding: '10px 14px', minHeight: 44, borderRadius: 10, fontSize: 11, border: '1px solid rgba(168,85,247,0.3)',
                      background: 'rgba(168,85,247,0.1)', color: '#c4b5fd', cursor: 'pointer', fontWeight: 600,
                    }}>💾 Сохранить приём</button>
                  )}
                </div>
              )}
              {mealResult && (
                <div style={{ borderRadius: 12, padding: 12, background: `${mealResult.color}06`, border: `1px solid ${mealResult.color}20`, marginTop: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: mealResult.color }}>🍽️ Композитный скор</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>средневзвешенный по граммовке</div>
                    </div>
                    <ScoreBadge score={mealResult.compositeScore} max={mealResult.maxPossible} color={mealResult.color} label={mealResult.label} />
                  </div>
                  {mealResult.timingNote && (
                    <div style={{ fontSize:10, color:'#f97316', marginBottom:8, padding:'6px 8px', borderRadius:6, background:'rgba(249,115,22,0.08)', border:'1px solid rgba(249,115,22,0.15)' }}>
                      {mealResult.timingNote}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 8 }}>
                    {[
                      ['🔥', 'Калории', `${mealResult.totalKcal} ккал`],
                      ['🥩', 'Белок', `${mealResult.totalProtein}г`],
                      ['🧈', 'Жиры', `${mealResult.totalFat}г`],
                      ['🍚', 'Углеводы', `${mealResult.totalCarbs}г`],
                      ['🌾', 'Клетчатка', `${mealResult.totalFiber}г`],
                      ['⚖️', 'Вес', `${mealResult.totalWeight}г`],
                      ['📊', 'Ккал/г', `${mealResult.kcalPerGram}`],
                    ].map(([icon, label, val]) => (
                      <div key={label} style={{ padding: '6px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.03)' }}>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>{icon} {label}</div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: label === 'Белок' ? '#22c55e' : label === 'Жиры' ? '#f59e0b' : label === 'Углеводы' ? '#3b82f6' : '#fff' }}>{val}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>БЖУ %</div>
                    <div style={{ display: 'flex', gap: 4, height: 6, borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ flex: mealResult.pfcRatio.proteinPct, background: '#22c55e' }} />
                      <div style={{ flex: mealResult.pfcRatio.fatPct, background: '#f59e0b' }} />
                      <div style={{ flex: mealResult.pfcRatio.carbsPct, background: '#3b82f6' }} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 4, fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>
                      <span>🥩 {mealResult.pfcRatio.proteinPct}%</span>
                      <span>🧈 {mealResult.pfcRatio.fatPct}%</span>
                      <span>🍚 {mealResult.pfcRatio.carbsPct}%</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 10, color: mealResult.color, fontWeight: 700, marginBottom: 4 }}>📊 Продукты</div>
                  {mealResult.productScores.map(ps => (
                    <div key={ps.foodId} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 10, fontWeight: 800, border: `2px solid ${ps.score >= (mealResult.maxPossible <= 10 ? 7 : 55) ? '#22c55e' : ps.score >= (mealResult.maxPossible <= 10 ? 4 : 40) ? '#f59e0b' : '#ef4444'}`,
                        color: ps.score >= (mealResult.maxPossible <= 10 ? 7 : 55) ? '#22c55e' : ps.score >= (mealResult.maxPossible <= 10 ? 4 : 40) ? '#f59e0b' : '#ef4444',
                      }}>{ps.score}</div>
                      <span style={{ flex: 1, fontSize: 10, color: '#fff' }}>{ps.name}</span>
                      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>{ps.weight}г</span>
                      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)' }}>вклад {ps.contribution}%</span>
                      <button type="button" onClick={() => { try { const favs = JSON.parse(localStorage.getItem('he_food_favs') || '[]'); const updated = [ps.foodId, ...favs.filter((f: string) => f !== ps.foodId)].slice(0, 100); localStorage.setItem('he_food_favs', JSON.stringify(updated)); showToast(`✅ ${ps.name} в избранном`); } catch {} }} style={{
                        minWidth: 44, minHeight: 44, padding:'6px 10px', borderRadius:8, fontSize:11, cursor:'pointer', background:'rgba(139,92,246,0.1)', border:'1px solid rgba(139,92,246,0.25)', color:'#a78bfa'
                      }}>⭐</button>
                    </div>
                  ))}
                  {mealResult.weakLink && (
                    <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)' }}>
                      <div style={{ fontSize: 10, color: '#ef4444', fontWeight: 700 }}>⚠️ Слабый продукт: {mealResult.weakLink.name}</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>{mealResult.weakLink.reason}</div>
                    </div>
                  )}
                  {mealResult.productScores.some(ps => ps.score < (mealResult.maxPossible <= 10 ? 5 : 50)) && (
                    <div style={{ marginTop:8, padding:'8px 10px', borderRadius:8, background:'rgba(0,230,138,0.04)', border:'1px solid rgba(0,230,138,0.12)' }}>
                      <div style={{ fontSize:10, fontWeight:700, color:'#00e68a', marginBottom:6 }}>🔄 Точечные замены (улучшение скора)</div>
                       {mealResult.productScores.filter(ps => ps.score < (mealResult.maxPossible <= 10 ? 5 : 50)).slice(0,3).map(ps=>{
                         const food = findFoodByAnyId(ps.foodId);
                         if(!food) return null;
                         const sameCat = allScored.filter((p:any)=>p.food.category===food.category&&p.food.id!==food.id);
                         const best = sameCat.sort((a,b)=>(useV2 ? (allV2Scored.get(b.food.id)?.total ?? 0) : b.score.total) - (useV2 ? (allV2Scored.get(a.food.id)?.total ?? 0) : a.score.total))[0];
                         if(!best) return null;
                         const bestScore = useV2 ? (allV2Scored.get(best.food.id)?.total ?? best.score.total / 10) : best.score.total;
                         if(bestScore<=ps.score) return null;
                         const improvement = Math.round((bestScore-ps.score)/Math.max(1, ps.score)*100);
                        return (
                          <div key={ps.foodId} style={{display:'flex',alignItems:'center',gap:6,padding:'4px 0',fontSize:10}}>
                            <span style={{color:'#ef4444',textDecoration:'line-through'}}>{ps.name} ({ps.score})</span>
                            <span style={{color:'rgba(255,255,255,0.4)'}}>→</span>
                             <span style={{color:'#22c55e',fontWeight:600}}>{best.food.name} ({bestScore})</span>
                            <span style={{color:'#22c55e',fontWeight:700,marginLeft:'auto'}}>+{improvement}%</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {mealResult.microCoverage.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>Микронутриенты (% от суточной нормы)</div>
                      {mealResult.microCoverage.slice(0, 10).map(m => (
                        <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', minWidth: 52 }}>{m.name}</span>
                          <div style={{ flex: 1, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, m.percent)}%`, height: '100%',
                              background: m.percent >= 50 ? '#22c55e' : m.percent >= 20 ? '#f59e0b' : '#ef4444',
                              borderRadius: 3 }} />
                          </div>
                          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.9)', minWidth: 54, textAlign: 'right' }}>
                            {m.percent}% · {m.current}{m.key.startsWith('Vit') ? 'мкг' : 'мг'}
                          </span>
                        </div>
                      ))}
                      {mealResult.microCoverage.length > 10 && (
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>
                          + ещё {mealResult.microCoverage.length - 10}
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:8 }}>
                    <button onClick={() => {
                      try {
                        const plan = JSON.parse(localStorage.getItem('he_quick_plan_items') || '[]');
                        let added = 0;
                        mealProducts.forEach(mp => {
                          const food = findFoodByAnyId(mp.foodId);
                          if (!food) return;
                          plan.push({ name: food.name, id: food.id, amount: mp.weightGrams, kcal: (food.kcal || 0) * mp.weightGrams / 100, p: (food.protein || 0) * mp.weightGrams / 100, f: (food.fat || 0) * mp.weightGrams / 100, c: (food.carbs || 0) * mp.weightGrams / 100 });
                          added++;
                        });
                        localStorage.setItem('he_quick_plan_items', JSON.stringify(plan));
                        showToast(added > 0 ? `✅ Рацион (${added} продуктов) → список полезности` : '⚠️ Нет продуктов из каталога');
                      } catch { showToast('❌ Не удалось сохранить список'); }
                    }} style={{
                      padding:'8px 12px', minHeight: 44, borderRadius:8, fontSize:10, cursor:'pointer', background:'rgba(0,230,138,0.1)', border:'1px solid rgba(0,230,138,0.25)', color:'#00e68a', fontWeight:600
                    }}>📋 Рацион в список полезности</button>
                    <button type="button" onClick={() => { mealProducts.forEach(mp => { const f = findFoodByAnyId(mp.foodId); if (f) addProductToDiary(f, mp.weightGrams); }); }} style={{
                      padding:'8px 12px', minHeight: 44, borderRadius:8, fontSize:10, cursor:'pointer', background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.3)', color:'#60a5fa', fontWeight:700
                    }}>📓 Весь приём в дневник</button>
                  </div>
                </div>
              )}
              {mealResult && mealProducts.length > 0 && (() => {
                const diets = analyzeDailyDiet(
                  [{ products: mealProducts.map(mp => ({ foodId: mp.foodId, weightGrams: mp.weightGrams })) }],
                  v2Profile
                );
                if (!diets) return null;
                const bars = [
                  { label:'🥩 mTOR-активация', value:diets.mtorDeficitMg>0?Math.max(0,100-Math.round(diets.mtorDeficitMg/30*100)):100, max:100, color:'#22c55e' },
                  { label:'🧬 Гликемическая нагрузка', value:Math.max(0, Math.min(100, Math.round(100 - diets.giLoad / 120 * 100))), max:100, color:diets.giLoadWarning?'#f59e0b':'#22c55e', hint:diets.giLoad.toFixed(0)+' GL' },
                  { label:'⚖️ PRAL (кислотность)', value:Math.max(0,Math.min(100,50-diets.pralTotal*2)), max:100, color:diets.pralWarning?'#ef4444':'#8b5cf6', hint:diets.pralTotal.toFixed(1) },
                  { label:'🩸 Аммиак-риск', value:Math.max(0, Math.round(100-diets.ammoniaScore*10)), max:100, color:diets.ammoniaRisk?'#ef4444':'#22c55e' },
                  { label:'🐟 Омега-баланс', value:diets.omegaRatio <= 0 ? 100 : Math.min(100,Math.round((1/Math.max(0.1,diets.omegaRatio))*100)), max:100, color:diets.omegaWarning?'#ef4444':'#3b82f6', hint:diets.omegaRatio > 0 ? diets.omegaRatio.toFixed(1)+':1' : '—' },
                  { label:'⚡ Электролиты', value:diets.electrolyteRisk?40:80, max:100, color:diets.electrolyteRisk?'#f59e0b':'#06b6d4', hint:'K:'+diets.potassiumMg.toFixed(0)+' Mg:'+diets.magnesiumMg.toFixed(0) },
                  { label:'🍬 Инсулин-риск', value:diets.insulinRicohet?30:85, max:100, color:diets.insulinRicohet?'#f97316':'#22c55e' },
                ];
                return (
                  <div style={{ borderRadius:12, padding:12, background:'rgba(139,92,246,0.05)', border:'1px solid rgba(139,92,246,0.1)', marginTop:8 }}>
                    <div style={{ fontSize:11, fontWeight:700, color:'#a78bfa', marginBottom:8 }}>📊 Анализ дневного рациона</div>
                    <div style={{ display:'flex',flexDirection:'column',gap:5 }}>
                      {bars.map(b => (
                        <div key={b.label} style={{ display:'flex',alignItems:'center',gap:6 }}>
                          <span style={{ fontSize:10,color:'rgba(255,255,255,0.85)',minWidth:124 }}>{b.label}</span>
                          <div style={{ flex:1,height:5,borderRadius:3,background:'rgba(255,255,255,0.06)',overflow:'hidden' }}>
                            <div style={{ width:`${Math.min(100,b.value)}%`,height:'100%',borderRadius:3,background:b.color,transition:'width 0.5s' }}/>
                          </div>
                          <span style={{ fontSize:10,fontWeight:700,color:b.color,minWidth:28,textAlign:'right' }}>{b.value}</span>
                          {(b as any).hint && <span style={{ fontSize:10,color:'rgba(255,255,255,0.6)',minWidth:42,textAlign:'right' }}>{(b as any).hint}</span>}
                        </div>
                      ))}
                    </div>
                    {(diets.pralWarning || diets.omegaWarning || diets.diaasWarning || diets.antinutrientWarning || diets.glutathioneWarning || diets.histamineWarning) && (
                      <div style={{ marginTop:8,fontSize:10,color:'#ef4444',lineHeight:1.45 }}>
                        {[diets.pralWarning,diets.omegaWarning,diets.diaasWarning,diets.antinutrientWarning,diets.glutathioneWarning,diets.histamineWarning].filter(Boolean).map((w,i)=><div key={i}>⚠️ {w}</div>)}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {mealTab === 'saved' && (
            <div>
              {savedMeals.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
                  Нет сохранённых приёмов. Соберите приём на вкладке «Состав» и нажмите 💾
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[...savedMeals].reverse().map(meal => (
                    <div key={meal.id} style={{
                      borderRadius: 12, padding: 10, background: 'rgba(255,255,255,0.02)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>{meal.name}</span>
                        <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                          {new Date(meal.createdAt).toLocaleDateString('ru-RU')}
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', marginBottom: 6 }}>
                        {meal.products.map(p => {
                          const f = findFoodByAnyId(p.foodId);
                          return `${f?.name || p.foodId} (${p.weightGrams}г)`;
                        }).join(', ')}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => {
                          setMealProducts(meal.products);
                          setPlannerTab('meal');
                          setMealTab('compose');
                        }} style={{
                          padding: '8px 12px', minHeight: 44, borderRadius: 8, fontSize: 10, border: '1px solid rgba(59,130,246,0.3)',
                          background: 'rgba(59,130,246,0.1)', color: '#60a5fa', cursor: 'pointer', fontWeight: 600,
                        }}>📂 Загрузить</button>
                        <button onClick={() => {
                          const updated = savedMeals.filter(m => m.id !== meal.id);
                          setSavedMeals(updated);
                          localStorage.setItem('he_saved_meals', JSON.stringify(updated));
                        }} style={{
                          padding: '8px 12px', minHeight: 44, borderRadius: 8, fontSize: 10, border: '1px solid rgba(239,68,68,0.3)',
                          background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', fontWeight: 600,
                        }}>🗑️ Удалить</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {plannerTab === 'swap' && (
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <div style={{ borderRadius:12, padding:12, background:'rgba(236,72,153,0.05)', border:'1px solid rgba(236,72,153,0.12)' }}>
            <div style={{ fontSize:12, fontWeight:700, color:'#ec4899', marginBottom:6 }}>🔄 Найти лучшую замену</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.85)', marginBottom:8, lineHeight:1.45 }}>
              Выберите продукт — алгоритм найдёт лучшие альтернативы в той же категории с более высоким скором полезности.
            </div>
            <div style={{ position:'relative', marginBottom:10 }}>
              <input value={swapFrom} onChange={e => setSwapFrom(e.target.value)} placeholder="🔍 Название продукта..." style={{
                width:'100%', minHeight: 44, padding:'10px 46px 10px 12px', borderRadius:10, fontSize:12, background:'var(--surface-2, #181d26)',
                border:'1px solid rgba(236,72,153,0.25)', color:'#fff', outline:'none', boxSizing:'border-box',
              }} />
              {swapFrom && <button type="button" onClick={()=>{setSwapFrom('');setSwapResults([]);}} aria-label="Очистить" style={{position:'absolute',right:2,top:'50%',transform:'translateY(-50%)',minWidth:44,minHeight:44,background:'transparent',border:'none',color:'#fff',cursor:'pointer',fontSize:14}}>✕</button>}
            </div>
            <button onClick={() => runSwapForFood(swapFrom)} style={{
              width:'100%', minHeight: 44, padding:'10px', borderRadius:10, cursor:'pointer', fontSize:12, fontWeight:700,
              background:'var(--accent-pink, #f472b6)', border:'none', color:'#fff',
            }}>🔍 Найти замену</button>
          </div>

          {swapResults.length > 0 && (
            <div style={{ borderRadius:12, padding:12, background:'rgba(34,197,94,0.05)', border:'1px solid rgba(34,197,94,0.12)' }}>
              <div style={{ fontSize:12, fontWeight:700, color:'#22c55e', marginBottom:8 }}>
                ✅ Найдено {swapResults.length} улучшений для «{swapFrom}»
              </div>
              {swapResults.map(({ food, score, improvement }) => (
                <div key={food.id} style={{ display:'flex', flexDirection:'column', gap:6, padding:'8px 10px', borderRadius:10, marginBottom:6, background:'rgba(34,197,94,0.04)', border:'1px solid rgba(34,197,94,0.1)' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <div style={{ width:38,height:38,borderRadius:10,display:'flex',alignItems:'center',justifyContent:'center',background:'#22c55e18',fontSize:12,fontWeight:800,color:'#22c55e',flexShrink:0 }}>
                      +{improvement}%
                    </div>
                    <div style={{ flex:1,minWidth:0 }}>
                      <div style={{ fontSize:11,fontWeight:600,color:'#fff' }}>{food.name}</div>
                      <div style={{ fontSize:10,color:'rgba(255,255,255,0.85)' }}>
                        Скор {useV2 ? `${score.total}/10` : `${score.total}/100`} · {food.kcal}ккал · Б{food.protein} Ж{food.fat} У{food.carbs} · {CATEGORY_LABELS[food.category]||food.category}
                      </div>
                    </div>
                  </div>
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                    <button onClick={() => addProductToDiary(food, 100)} style={{
                      padding:'6px 10px', minHeight: 44, borderRadius:8, fontSize:10, fontWeight:700, cursor:'pointer', background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.3)', color:'#60a5fa'
                    }}>📓 В дневник</button>
                    <button onClick={() => { try { const favs = JSON.parse(localStorage.getItem('he_food_favs') || '[]'); const updated = [food.id, ...favs.filter((f: string) => f !== food.id)].slice(0, 100); localStorage.setItem('he_food_favs', JSON.stringify(updated)); showToast(`✅ ${food.name} добавлен в избранное`); } catch {} }} style={{
                      padding:'6px 10px', minHeight: 44, borderRadius:8, fontSize:10, cursor:'pointer', background:'rgba(139,92,246,0.1)', border:'1px solid rgba(139,92,246,0.25)', color:'#a78bfa'
                    }}>⭐ В избранное</button>
                    <button onClick={() => { try { const plan = JSON.parse(localStorage.getItem('he_quick_plan_items') || '[]'); plan.push({ name: food.name, id: food.id, amount: 100, kcal: food.kcal, p: food.protein, f: food.fat, c: food.carbs }); localStorage.setItem('he_quick_plan_items', JSON.stringify(plan)); showToast(`✅ ${food.name} → список полезности`); } catch { showToast('❌ Не удалось сохранить список'); } }} style={{
                      padding:'6px 10px', minHeight: 44, borderRadius:8, fontSize:10, cursor:'pointer', background:'rgba(0,230,138,0.1)', border:'1px solid rgba(0,230,138,0.25)', color:'#00e68a'
                    }}>📋 В список</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {swapResults.length === 0 && swapFrom && (
            <div style={{ borderRadius:12, padding:20, textAlign:'center', background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.04)' }}>
              <div style={{ fontSize:36, marginBottom:8 }}>🔍</div>
              <div style={{ fontSize:11, color:'rgba(255,255,255,0.85)', marginBottom:4 }}>
                Введите название продукта и нажмите «Найти замену»
              </div>
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.65)', lineHeight:1.45 }}>
                Алгоритм найдёт продукты той же категории с более высоким скором полезности и покажет % улучшения.
              </div>
            </div>
          )}
        </div>
      )}

      {plannerTab === 'targeting' && (gapResult.summary.totalNutrients === 0 ? (
        <div style={{ borderRadius: 12, padding: 16, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)', textAlign: 'center' }}>
          <div style={{ fontSize: 36, marginBottom: 8 }}>🎯</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#06b6d4', marginBottom: 6 }}>Таргетинг нутриентов</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', marginBottom: 8, lineHeight: 1.5 }}>
            Соберите приём пищи на вкладке «🍽️ Приём» или добавьте записи в дневник —<br/>
            алгоритм покажет дефициты (с учётом пола: {v2Profile.sex === 'female' ? 'Ж' : 'М'}) и предложит продукты для их закрытия.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
            <button onClick={() => { setPlannerTab('meal'); setMealTab('compose'); }} style={{
              padding: '10px', minHeight: 44, borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 600,
              background: 'rgba(249,115,22,0.12)', border: '1px solid rgba(249,115,22,0.25)', color: '#f97316',
            }}>🍽️ Собрать приём</button>
            <button onClick={() => setPlannerTab('catalog')} style={{
              padding: '10px', minHeight: 44, borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 600,
              background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.25)', color: '#60a5fa',
            }}>📦 Каталог продуктов</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ borderRadius: 12, padding: 10, background: 'rgba(6,182,212,0.05)', border: '1px solid rgba(6,182,212,0.1)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#06b6d4' }}>📊 Охват нутриентов ({v2Profile.sex === 'female' ? 'RDA Ж' : 'RDA М'})</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>
                {mealProducts.length > 0 ? `Приём: ${mealProducts.length} продуктов · ${mealProducts.reduce((s,mp)=>s+mp.weightGrams,0)}г` : 'Из дневника (сегодня)'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, fontSize: 10 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 800, color: '#ef4444', fontSize: 14 }}>{gapResult.summary.deficits}</div>
                <div style={{ color: 'rgba(255,255,255,0.75)' }}>дефицит</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 800, color: '#f59e0b', fontSize: 14 }}>{gapResult.summary.marginal}</div>
                <div style={{ color: 'rgba(255,255,255,0.75)' }}>мало</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 800, color: '#22c55e', fontSize: 14 }}>{gapResult.summary.ok}</div>
                <div style={{ color: 'rgba(255,255,255,0.75)' }}>норма</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {[
              { key: 'deficit' as const, label: '🔴 Дефицит (<50%)', color: '#ef4444' },
              { key: 'marginal' as const, label: '🟡 Недостаточно (50-80%)', color: '#f59e0b' },
              { key: 'ok' as const, label: '🟢 Норма (≥80%)', color: '#22c55e' },
              { key: 'all' as const, label: '📋 Все', color: '#06b6d4' },
            ].map(f => (
              <button key={f.key} onClick={() => setTargetFilter(f.key)} style={PILL(targetFilter === f.key, f.color)}>
                {f.label}
              </button>
            ))}
          </div>

          {combos.length > 0 && (
            <div style={{ borderRadius: 12, padding: 10, background: 'rgba(0,230,138,0.05)', border: '1px solid rgba(0,230,138,0.12)' }}>
              <button type="button" onClick={() => setShowCombos(!showCombos)} style={{ width: '100%', minHeight: 44, background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>🧩 Умный подбор комбинаций</span>
                <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(0,230,138,0.12)', color: '#00e68a', fontWeight: 600 }}>{combos.length} вариантов</span>
                <span style={{ marginLeft: 'auto', color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>{showCombos ? '▴' : '▾'}</span>
              </button>
              {showCombos && (
                <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                    Комбинации 1-3 продуктов, закрывающие максимум дефицитов за минимум калорий:
                  </div>
                  {combos.slice(0, 5).map((combo, ci) => (
                    <div key={ci} style={{
                      display: 'flex', flexDirection: 'column', gap: 4, padding: '8px',
                      borderRadius: 8, background: ci === 0 ? 'rgba(0,230,138,0.06)' : 'rgba(255,255,255,0.02)',
                      border: ci === 0 ? '1px solid rgba(0,230,138,0.2)' : '1px solid rgba(255,255,255,0.05)',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10 }}>
                        <span style={{ fontWeight: 700, color: '#00e68a' }}>#{ci + 1}</span>
                        <span style={{ color: 'rgba(255,255,255,0.85)' }}>Покрывает {combo.coveredNutrients.length} дефицитов</span>
                        <span style={{ color: '#f59e0b' }}>🔥 {combo.totalKcal}ккал</span>
                        <span style={{ color: 'rgba(255,255,255,0.65)' }}>⚖️ {combo.totalGrams}г</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {combo.items.map((item, ii) => (
                          <span key={ii} style={{
                            padding: '3px 7px', borderRadius: 6, fontSize: 10, fontWeight: 600,
                            background: 'rgba(0,230,138,0.08)', border: '1px solid rgba(0,230,138,0.18)', color: '#00e68a',
                          }}>
                            {item.name} {item.grams}г
                          </span>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {combo.items.map(item =>
                          <button key={item.foodId} onClick={(e) => { e.stopPropagation(); addFillerToMeal(item.foodId, Math.max(10, Math.round(item.grams / 2))); }} style={{
                            padding: '6px 10px', minHeight: 44, borderRadius: 8, fontSize: 10, fontWeight: 600, cursor: 'pointer',
                            background: 'rgba(0,230,138,0.1)', border: '1px solid rgba(0,230,138,0.25)', color: '#00e68a',
                          }}>＋ {item.name}</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mealProducts.length === 0 && gapResult.summary.totalNutrients > 0 && (
            <div style={{ fontSize: 10, color: '#06b6d4', padding: '6px 10px', borderRadius: 8, background: 'rgba(6,182,212,0.08)', border: '1px solid rgba(6,182,212,0.15)' }}>
              📓 Данные из дневника за сегодня. Добавьте продукты в «🍽️ Приём» для точного таргетинга.
            </div>
          )}

          {Object.entries(NUTRIENT_CATEGORIES).map(([catKey, cat]) => {
            const catGaps = getCatGaps(catKey, gapResult.gaps);
            const filteredCatGaps = catGaps.filter(g => {
              if (targetFilter === 'deficit') return g.percentCovered < 50;
              if (targetFilter === 'marginal') return g.percentCovered >= 50 && g.percentCovered < 80;
              if (targetFilter === 'ok') return g.percentCovered >= 80;
              return true;
            });
            if (filteredCatGaps.length === 0) return null;
            const deficitCount = getCatDeficitCount(catKey, gapResult.gaps);
            const marginalCount = getCatMarginalCount(catKey, gapResult.gaps);
            const isExpanded = targetCatExpanded === catKey;

            return (
              <div key={catKey} style={{ borderRadius: 12, padding: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                <button type="button" onClick={() => setTargetCatExpanded(isExpanded ? null : catKey)} style={{
                  width: '100%', minHeight: 44, background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
                  padding: '2px 0', marginBottom: isExpanded ? 6 : 0, textAlign: 'left',
                }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{cat.label}</span>
                  {deficitCount > 0 && <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 6, background: 'rgba(239,68,68,0.12)', color: '#ef4444', fontWeight: 600 }}>{deficitCount} дефицит</span>}
                  {marginalCount > 0 && <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 6, background: 'rgba(245,158,11,0.12)', color: '#f59e0b', fontWeight: 600 }}>{marginalCount} мало</span>}
                  <span style={{ marginLeft: 'auto', color: 'rgba(255,255,255,0.65)', fontSize: 11 }}>{isExpanded ? '▴' : '▾'}</span>
                </button>

                {isExpanded && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {filteredCatGaps.map(gap => {
                      const barColor = gap.percentCovered < 50 ? '#ef4444' : gap.percentCovered < 80 ? '#f59e0b' : '#22c55e';
                      const isGapExpanded = targetExpanded === gap.nutrient;
                      const fillers = gapResult.suggestions[gap.nutrient] || [];

                      return (
                        <div key={gap.nutrient}>
                          <button type="button" onClick={() => setTargetExpanded(isGapExpanded ? null : gap.nutrient)} style={{
                            width: '100%', minHeight: 44, textAlign: 'left', cursor: 'pointer', padding: '6px 8px', borderRadius: 8,
                            background: isGapExpanded ? `${barColor}0d` : 'transparent',
                            border: isGapExpanded ? `1px solid ${barColor}25` : '1px solid transparent',
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 10, color: '#fff', minWidth: 80, fontWeight: 600 }}>{gap.label}</span>
                              <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                                <div style={{ width: `${gap.percentCovered}%`, height: '100%', background: barColor, borderRadius: 3, transition: 'width 0.3s' }} />
                              </div>
                              <span style={{ fontSize: 10, fontWeight: 700, color: barColor, minWidth: 32, textAlign: 'right' }}>{gap.percentCovered}%</span>
                              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', minWidth: 94, textAlign: 'right' }}>
                                {gap.current}/{gap.target}{gap.unit}
                              </span>
                            </div>
                            {gap.deficit > 0 && (
                              <div style={{ fontSize: 10, color: '#ef4444', marginTop: 2, paddingLeft: 2 }}>
                                Не хватает {gap.deficit}{gap.unit}
                              </div>
                            )}
                          </button>

                          {isGapExpanded && gap.deficit > 0 && fillers.length > 0 && (
                            <div style={{ marginTop: 4, marginLeft: 8, borderLeft: `1px solid ${barColor}25`, paddingLeft: 8 }}>
                              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>
                                Топ-10 продуктов для {gap.label.toLowerCase()} (по эффективности на ккал):
                              </div>
                              {(showAllMap[gap.nutrient] ? fillers : fillers.slice(0, 10)).map((f, idx) => (
                                <div key={f.foodId} style={{
                                  display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px',
                                  borderRadius: 8, marginBottom: 3, fontSize: 10,
                                  background: idx === 0 ? 'rgba(6,182,212,0.06)' : 'rgba(255,255,255,0.02)',
                                  border: idx === 0 ? '1px solid rgba(6,182,212,0.15)' : '1px solid rgba(255,255,255,0.04)',
                                }}>
                                  <span style={{
                                    width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center',
                                    justifyContent: 'center', fontSize: 10, fontWeight: 800, flexShrink: 0,
                                    background: idx < 2 ? 'rgba(6,182,212,0.12)' : 'rgba(255,255,255,0.05)',
                                    color: idx < 2 ? '#06b6d4' : 'rgba(255,255,255,0.75)',
                                  }}>{idx + 1}</span>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ color: '#fff', fontWeight: 600, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.25 }}>
                                      {f.name}
                                    </div>
                                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                      <span>📦 {f.nutrientPer100g}{gap.unit}/100г</span>
                                      <span>⚖️ {f.gramsToFill}г закроет</span>
                                      <span>🔥 {f.kcalCost}ккал</span>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                                    <span style={{ fontSize: 10, color: '#06b6d4', fontWeight: 700 }}>эфф. {f.efficiencyScore}</span>
                                    <button onClick={(e) => { e.stopPropagation(); addFillerToMeal(f.foodId, Math.max(10, Math.round(f.gramsToFill / 2))); }} style={{
                                      padding: '6px 10px', minHeight: 44, borderRadius: 8, fontSize: 10, fontWeight: 600, cursor: 'pointer',
                                      background: 'rgba(0,230,138,0.1)', border: '1px solid rgba(0,230,138,0.25)', color: '#00e68a',
                                      whiteSpace: 'nowrap',
                                    }}>＋ В приём</button>
                                  </div>
                                </div>
                              ))}
                              {fillers.length > 10 && (
                                <button onClick={() => setShowAllMap(m => ({ ...m, [gap.nutrient]: !m[gap.nutrient] }))} style={{
                                  padding: '8px 12px', minHeight: 44, borderRadius: 8, fontSize: 10, fontWeight: 600, cursor: 'pointer',
                                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.85)',
                                  marginTop: 4,
                                }}>
                                  {showAllMap[gap.nutrient] ? '🔼 Скрыть' : `📋 Показать все (${fillers.length})`}
                                </button>
                              )}
                            </div>
                          )}

                          {isGapExpanded && gap.deficit > 0 && fillers.length === 0 && (
                            <div style={{ marginTop: 4, marginLeft: 8, padding: '6px 8px', borderRadius: 6, fontSize: 10, color: 'rgba(255,255,255,0.65)', background: 'rgba(255,255,255,0.02)' }}>
                              Нет продуктов в базе, богатых этим нутриентом на 100ккал. Рассмотрите БАДы.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', textAlign: 'center', padding: '6px 0' }}>
            🎯 Продукты отсортированы по эффективности: нутриент (на 100г) / ккал.
            Кликните «＋ В приём», чтобы добавить продукт на вкладку «🍽️ Приём».
          </div>
        </div>
      ))}
    </div>
  );
};
